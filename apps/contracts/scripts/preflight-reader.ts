import { computeAddress } from 'ethers';
import { verifyQieChain, type ChainReader } from './testnet-guard.ts';

export interface PreflightReader extends ChainReader {
  getBalance(address: string): Promise<bigint>;
  estimateGas(tx: { from: string; data: string; value: bigint }): Promise<bigint>;
  getFeeData(): Promise<{ gasPrice: bigint | null; maxFeePerGas: bigint | null }>;
}

export async function readPreflight(provider: PreflightReader, readKey: () => string | undefined, bytecode: string) {
  await verifyQieChain(provider);
  const key = readKey();
  if (!key || !/^0x[0-9a-fA-F]{64}$/.test(key)) throw new Error('Invalid deployment key.');
  const address = computeAddress(key);
  if (!/^0x(?:[0-9a-fA-F]{2})+$/.test(bytecode)) throw new Error('Invalid compiled bytecode.');
  const balance = await provider.getBalance(address);
  const gas = await provider.estimateGas({ from: address, data: bytecode, value: 0n });
  const fees = await provider.getFeeData();
  const feePerGas = fees.maxFeePerGas ?? fees.gasPrice;
  if (gas <= 0n || feePerGas === null || feePerGas <= 0n) throw new Error('Deployment estimate unavailable.');
  // Round up a 20% gas buffer; use the EIP-1559 fee cap when available.
  const bufferedGas = (gas * 120n + 99n) / 100n;
  const estimatedCost = gas * feePerGas;
  const requiredBalance = bufferedGas * feePerGas;
  return { address, balance, gas, bufferedGas, feePerGas, estimatedCost, requiredBalance,
    sufficient: balance >= requiredBalance, feeMode: fees.maxFeePerGas !== null ? 'maxFeePerGas' : 'gasPrice' };
}
