// Dependency-free read-only estimator shared with the browser bundle.
export interface FeeRpc { request(method: string, params: unknown[]): Promise<unknown> }
export interface BaseTransaction { from: string; to: string; data: string; value: string; chainId: number }
export interface RpcTransaction { from: string; to: string; data: string; value: string; chainId: string;
  type: string; gas: string; gasPrice?: string; maxFeePerGas?: string; maxPriorityFeePerGas?: string }
export class FeeDiagnosticError extends Error {
  constructor(readonly stage: string, readonly category: string, readonly reason: 'unsupported'|'parameters'|'revert'|'funds'|'rejected'|'timeout'|'network'|'rpc'|'invalid' = 'invalid') { super(`${stage}: ${category}`); }
}
export function safeFeeError(stage: string, error: unknown): FeeDiagnosticError {
  if (error instanceof FeeDiagnosticError) return error;
  const codes: unknown[] = [], messages: string[] = []; let revertData = false;
  const visit = (value: unknown, depth: number) => {
    if (!value || typeof value !== 'object' || depth > 4) return;
    const e = value as Record<string,unknown>; codes.push(e.code);
    if (typeof e.message === 'string') messages.push(e.message);
    if (typeof e.data === 'string' && /^0x[0-9a-fA-F]{8,}$/.test(e.data)) revertData = true;
    for (const key of ['error','info','data','originalError','cause']) visit(e[key], depth+1);
  };
  visit(error,0); const text = messages.join(' '); // Inspected for classification only; never returned or logged.
  if (codes.some(c=>c===4001||c==='ACTION_REJECTED')) return new FeeDiagnosticError(stage,'wallet request rejected','rejected');
  if (codes.includes('INSUFFICIENT_FUNDS') || /insufficient funds/i.test(text)) return new FeeDiagnosticError(stage,'insufficient funds reported by RPC','funds');
  if (codes.includes('CALL_EXCEPTION') || revertData || /\brevert(?:ed)?\b|invalid opcode/i.test(text)) return new FeeDiagnosticError(stage,'execution reverted or estimation rejected','revert');
  if (codes.some(c=>c===-32601||c===4200||c==='UNSUPPORTED_OPERATION') || /method.*(?:not supported|not found|unsupported)/i.test(text)) return new FeeDiagnosticError(stage,'RPC method unavailable','unsupported');
  if (codes.some(c=>c===-32602||c==='INVALID_ARGUMENT')) return new FeeDiagnosticError(stage,'RPC rejected parameters or invalid response','parameters');
  if (codes.some(c=>c==='TIMEOUT'||c==='WALLET_TIMEOUT')) return new FeeDiagnosticError(stage,'read request timed out','timeout');
  if (codes.some(c=>c===4900||c===4901||c==='NETWORK_ERROR')) return new FeeDiagnosticError(stage,'wallet RPC disconnected','network');
  return new FeeDiagnosticError(stage,'RPC request failed; upstream details withheld','rpc');
}
function quantity(value: unknown): bigint {
  if (typeof value !== 'string' || !/^0x[0-9a-fA-F]+$/.test(value) || value.length > 66) throw new FeeDiagnosticError('RPC validation', 'invalid quantity');
  return BigInt(value);
}
const hex = (value: bigint) => '0x' + value.toString(16);
export async function estimateTransaction(rpc: FeeRpc, input: BaseTransaction) {
  const read = async (method: string, params: unknown[]) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try { return await Promise.race([rpc.request(method, params), new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject({ code: 'TIMEOUT' }), 10000);
    })]); }
    catch (error) { throw safeFeeError(method, error); }
    finally { clearTimeout(timer); }
  };
  if (![31337,1983,1990].includes(input.chainId) || !/^0x[0-9a-fA-F]{40}$/.test(input.from) || !/^0x[0-9a-fA-F]{40}$/.test(input.to) ||
    !/^0x(?:[0-9a-fA-F]{2}){4,}$/.test(input.data) || !/^(0|[1-9][0-9]{0,77})$/.test(input.value) || BigInt(input.value) >= 2n**256n) {
    throw new FeeDiagnosticError('Transaction validation', 'invalid unsigned contract request');
  }
  if (quantity(await read('eth_chainId', [])) !== BigInt(input.chainId)) throw new FeeDiagnosticError('Chain validation', 'wrong RPC chain');
  const block = await read('eth_getBlockByNumber', ['latest', false]) as { number?: unknown; gasLimit?: unknown; baseFeePerGas?: unknown; hash?: unknown } | null;
  if (!block) throw new FeeDiagnosticError('Block validation', 'latest block unavailable');
  const blockNumber = quantity(block.number), blockGas = quantity(block.gasLimit);
  const baseFee = block.baseFeePerGas === null || block.baseFeePerGas === undefined ? null : quantity(block.baseFeePerGas);
  const balance = quantity(await read('eth_getBalance', [input.from, 'latest']));
  const pendingBalance = quantity(await read('eth_getBalance', [input.from, 'pending']));
  const warnings: string[] = [];
  let historySupported = false;
  try {
    const history = await read('eth_feeHistory', ['0x4', 'latest', [50]]) as { baseFeePerGas?: unknown } | null;
    if (!history || !Array.isArray(history.baseFeePerGas) || history.baseFeePerGas.length < 2) throw new Error();
    history.baseFeePerGas.forEach(quantity); historySupported = true;
  } catch { warnings.push('eth_feeHistory unavailable or invalid; explicit fees use latest block and direct fee RPCs.'); }
  let gasPrice: bigint | null = null;
  try { gasPrice = quantity(await read('eth_gasPrice', [])); } catch { warnings.push('eth_gasPrice unavailable.'); }
  // Match ethers' JSON-RPC serializer so the displayed preview is the outgoing envelope.
  const base = { from: input.from.toLowerCase(), to: input.to.toLowerCase(), data: input.data.toLowerCase(), value: hex(BigInt(input.value)), chainId: hex(BigInt(input.chainId)) };
  let fees: { type: string; gasPrice?: string; maxFeePerGas?: string; maxPriorityFeePerGas?: string };
  let feeCeiling: bigint, effectivePrice: bigint;
  if (baseFee !== null) {
    let priority: bigint;
    try { priority = quantity(await read('eth_maxPriorityFeePerGas', [])); }
    catch (error) {
      // QIE Testnet currently quotes gasPrice == positive baseFee and mines type-2
      // transactions with zero tips. A wallet may omit the priority-fee RPC.
      // Equality is evidence for a zero tip, not missing data. Do not generalize
      // this to other chains, malformed responses, rejections or revert errors.
      const qieZeroTip=input.chainId===1983&&baseFee>0n&&gasPrice===baseFee&&
        error instanceof FeeDiagnosticError&&['unsupported','rpc'].includes(error.reason);
      if (gasPrice === null || gasPrice < baseFee || (gasPrice === baseFee&&!qieZeroTip)) throw new FeeDiagnosticError('Fee selection', 'priority fee unavailable and no usable gas-price fallback');
      priority = gasPrice - baseFee;
      warnings.push(qieZeroTip?'QIE Testnet: priority fee RPC unavailable; gasPrice equals the positive base fee, so using a zero tip with a 2x base-fee cap.':'Priority fee RPC unavailable; using gasPrice minus base fee as tip.');
    }
    feeCeiling = baseFee * 2n + priority; effectivePrice = baseFee + priority;
    if (feeCeiling <= 0n || feeCeiling >= 2n**256n) throw new FeeDiagnosticError('Fee selection', 'invalid EIP-1559 fee cap');
    fees = { type: '0x2', maxFeePerGas: hex(feeCeiling), maxPriorityFeePerGas: hex(priority) };
  } else {
    if (gasPrice === null || gasPrice <= 0n) throw new FeeDiagnosticError('Fee selection', 'legacy gas price unavailable');
    feeCeiling = gasPrice; effectivePrice = gasPrice; fees = { type: '0x0', gasPrice: hex(gasPrice) };
  }
  const gasEstimate = quantity(await read('eth_estimateGas', [{ ...base, ...fees }]));
  const gasLimit = (gasEstimate * 120n + 99n) / 100n;
  if (gasEstimate <= 0n || gasLimit > blockGas) throw new FeeDiagnosticError('Gas validation', 'buffered gas exceeds the block limit or estimate is zero');
  const transaction: RpcTransaction = { ...base, ...fees, gas: hex(gasLimit) };
  // Re-simulate the complete envelope that will be passed to the wallet.
  const finalEstimate = quantity(await read('eth_estimateGas', [transaction]));
  if (finalEstimate > gasLimit || finalEstimate <= 0n) throw new FeeDiagnosticError('Gas validation', 'final envelope estimate exceeds the buffered limit');
  if (quantity(await read('eth_chainId', [])) !== BigInt(input.chainId)) throw new FeeDiagnosticError('Chain validation', 'RPC chain changed during estimation');
  const maximumFee = gasLimit * feeCeiling, required = maximumFee + BigInt(input.value);
  return { transaction, gasEstimate: gasEstimate.toString(), finalGasEstimate: finalEstimate.toString(), gasLimit: gasLimit.toString(), blockNumber: blockNumber.toString(),
    blockHash: typeof block.hash === 'string' && /^0x[0-9a-fA-F]{64}$/.test(block.hash) ? block.hash : null,
    blockGasLimit: blockGas.toString(), estimatedAt: Date.now(),
    baseFeePerGas: baseFee?.toString() ?? null, gasPrice: gasPrice?.toString() ?? null,
    feeMode: baseFee === null ? 'legacy' : 'eip1559', balanceWei: balance.toString(), pendingBalanceWei: pendingBalance.toString(),
    estimatedFeeWei: (gasEstimate * effectivePrice).toString(), maximumFeeWei: maximumFee.toString(), requiredWei: required.toString(),
    sufficient: balance >= required && pendingBalance >= required, feeHistorySupported: historySupported, warnings };
}
export type TransactionEstimate = Awaited<ReturnType<typeof estimateTransaction>>;
