import { computeAddress, type TransactionRequest } from 'ethers';
import { verifyQieChain, type ChainReader } from './testnet-guard.ts';

export class DeploymentFailure extends Error {
  constructor(public readonly stage: string, public readonly category: string) {
    super(`Testnet operation stopped at ${stage}: ${category}.`);
  }
}

// Only constant labels leave this boundary. Never retain or print upstream errors.
export async function stage<T>(name: string, action: () => Promise<T> | T): Promise<T> {
  try { return await action(); }
  catch (error) {
    const code = error && typeof error === 'object' && 'code' in error ? error.code : undefined;
    // RPC errors may be wrapped by ethers. Inspect only to choose fixed labels.
    const wrapped = error as { error?: { code?: unknown; message?: unknown }; info?: { error?: { code?: unknown; message?: unknown } } } | null;
    const rpc = wrapped?.error ?? wrapped?.info?.error;
    const message = typeof rpc?.message === 'string' ? rpc.message : '';
    if (rpc?.code === -32601 || code === -32601) throw new DeploymentFailure(name, 'RPC method unavailable');
    if (rpc?.code === -32602 || code === -32602) throw new DeploymentFailure(name, 'RPC rejected request parameters');
    if (/unsupported transaction type|transaction type not supported|only replay-protected/i.test(message)) {
      throw new DeploymentFailure(name, 'RPC rejected transaction type or chain protection');
    }
    if (/insufficient funds/i.test(message)) throw new DeploymentFailure(name, 'insufficient funds');
    if (/nonce too low/i.test(message)) throw new DeploymentFailure(name, 'nonce already used');
    if (/underpriced|fee cap less than block base fee/i.test(message)) throw new DeploymentFailure(name, 'fee too low for node policy');
    const categories: Record<string, string> = {
      QIE_CHAIN_TIMEOUT: 'RPC chain check timed out', QIE_CHAIN_MISMATCH: 'expected QIE Testnet chain ID 1983',
      INSUFFICIENT_FUNDS: 'insufficient funds', NONCE_EXPIRED: 'nonce already used',
      REPLACEMENT_UNDERPRICED: 'replacement fee too low', TIMEOUT: 'RPC or confirmation timeout',
      NETWORK_ERROR: 'RPC network failure', SERVER_ERROR: 'RPC server failure',
      UNSUPPORTED_OPERATION: 'unsupported RPC operation or transaction type',
      CALL_EXCEPTION: 'execution reverted or gas estimation rejected',
      TRANSACTION_REPLACED: 'transaction replaced; inspect wallet history',
      INVALID_ARGUMENT: 'invalid input or RPC response', UNKNOWN_ERROR: 'RPC rejected request; reason withheld',
    };
    throw new DeploymentFailure(name, typeof code === 'string' && Object.hasOwn(categories, code)
      ? categories[code] : 'check failed; details withheld');
  }
}

export interface ReadinessProvider extends ChainReader {
  getBalance(address: string): Promise<bigint>;
  getTransactionCount(address: string, tag: string): Promise<number>;
  getBlock(tag: string): Promise<{ gasLimit: bigint; baseFeePerGas: bigint | null } | null>;
  getFeeData(): Promise<{ gasPrice: bigint | null; maxFeePerGas: bigint | null; maxPriorityFeePerGas: bigint | null }>;
  estimateGas(tx: TransactionRequest): Promise<bigint>;
}

export async function deploymentReadiness(provider: ReadinessProvider, readKey: () => string | undefined,
  readBytecode: () => Promise<string>) {
  await stage('chain verification', () => verifyQieChain(provider));
  const address = await stage('wallet configuration', () => {
    const key = readKey();
    if (!key || !/^0x[0-9a-fA-F]{64}$/.test(key)) throw new Error();
    return computeAddress(key);
  });
  const data = await stage('compiled artifact', async () => {
    const bytecode = await readBytecode();
    if (!/^0x(?:[0-9a-fA-F]{2})+$/.test(bytecode)) throw new Error();
    return bytecode;
  });
  const balance = await stage('balance read', () => provider.getBalance(address));
  const nonce = await stage('pending nonce', () => provider.getTransactionCount(address, 'pending'));
  const block = await stage('latest block', async () => {
    const value = await provider.getBlock('latest');
    if (!value || value.gasLimit <= 0n) throw new Error();
    return value;
  });
  const fees = await stage('fee discovery', () => provider.getFeeData());
  const tx: TransactionRequest = { from: address, data, value: 0n, chainId: 1983, nonce };
  const feePerGas = await stage('fee selection', () => {
    // ethers returns legacy fee data for zero-base-fee blocks as well as pre-1559 blocks.
    if (block.baseFeePerGas !== null && block.baseFeePerGas > 0n) {
      if (fees.maxFeePerGas === null || fees.maxPriorityFeePerGas === null ||
        fees.maxPriorityFeePerGas < 0n || fees.maxFeePerGas < block.baseFeePerGas + fees.maxPriorityFeePerGas ||
        fees.maxFeePerGas <= 0n) throw new Error();
      Object.assign(tx, { type: 2, maxFeePerGas: fees.maxFeePerGas, maxPriorityFeePerGas: fees.maxPriorityFeePerGas });
      return fees.maxFeePerGas;
    }
    if (fees.gasPrice === null || fees.gasPrice <= 0n) throw new Error();
    Object.assign(tx, { type: 0, gasPrice: fees.gasPrice });
    return fees.gasPrice;
  });
  // Estimate the same explicit envelope that deployment will sign, not just bare bytecode.
  const gas = await stage('gas estimation', () => provider.estimateGas(tx));
  const gasLimit = await stage('gas buffer', () => {
    const buffered = (gas * 120n + 99n) / 100n;
    if (gas <= 0n || buffered > block.gasLimit) throw new Error();
    return buffered;
  });
  tx.gasLimit = gasLimit;
  const requiredBalance = gasLimit * feePerGas;
  return { address, balance, nonce, gas, gasLimit, feePerGas, requiredBalance,
    sufficient: balance >= requiredBalance, tx };
}

export interface DeploymentActions {
  sign(tx: TransactionRequest): Promise<string>;
  broadcast(signed: string): Promise<{ hash: string; wait(confirmations: number, timeout: number): Promise<{
    status: number | null; contractAddress: string | null;
  } | null> }>;
}

export async function submitDeployment(provider: ReadinessProvider, ready: Awaited<ReturnType<typeof deploymentReadiness>>,
  authorized: () => boolean, actions: DeploymentActions, log: (line: string) => void) {
  await stage('deployment authorization', () => { if (!authorized()) throw new Error(); });
  await stage('final chain verification', () => verifyQieChain(provider));
  await stage('final balance check', async () => {
    if (await provider.getBalance(ready.address) < ready.requiredBalance) throw new Error();
  });
  const signed = await stage('transaction signing', () => actions.sign(ready.tx));
  const transaction = await stage('transaction submission', () => actions.broadcast(signed));
  if (!/^0x[0-9a-fA-F]{64}$/.test(transaction.hash)) throw new DeploymentFailure('transaction submission', 'invalid transaction hash; submission outcome unknown');
  log(`QIE Testnet deployment submitted: ${transaction.hash}`);
  const receipt = await stage('receipt confirmation', () => transaction.wait(1, 120000));
  if (!receipt) throw new DeploymentFailure('receipt confirmation', 'no receipt; inspect submitted hash before retrying');
  if (receipt.status !== 1) throw new DeploymentFailure('receipt execution', 'transaction failed on chain');
  if (!receipt.contractAddress || !/^0x[0-9a-fA-F]{40}$/.test(receipt.contractAddress)) {
    throw new DeploymentFailure('receipt confirmation', 'missing contract address');
  }
  log(`QIEInvoicePayments: ${receipt.contractAddress} (chain 1983)`);
}

export async function executeDeploymentMode(diagnostic: boolean, provider: ReadinessProvider,
  ready: Awaited<ReturnType<typeof deploymentReadiness>>, authorized: () => boolean,
  createActions: () => DeploymentActions, log: (line: string) => void): Promise<void> {
  if (diagnostic) {
    log('Diagnostic completed: no signer created, no transaction signed or broadcast. Submission compatibility remains unproven.');
    return;
  }
  if (!ready.sufficient) throw new DeploymentFailure('funding readiness', 'insufficient funds including gas buffer');
  // Action construction stays behind the diagnostic boundary.
  await submitDeployment(provider, ready, authorized, createActions(), log);
}
