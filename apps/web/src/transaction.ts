import { getAddress, type Eip1193Provider, type TransactionRequest } from 'ethers';
import { estimateTransaction, FeeDiagnosticError, safeFeeError, type TransactionEstimate } from '../../api/src/invoices/fee-estimate.js';
import { buildAction, WalletError, type Invoice, type WalletConfig } from './wallet.js';
import type { WalletKind } from './providers.js';
export type PreviewEstimate = TransactionEstimate & { estimationSource: 'wallet'|'wallet-compatible-minimal'|'backend-fallback'|'experimental-local'; estimationAttempts: string[] };
export class WalletGasEstimateError extends FeeDiagnosticError {
  constructor(error: FeeDiagnosticError, readonly attempts: string[]) { super(error.stage,error.category,error.reason); }
}
export function compatibleEstimateFailure(error: unknown): error is FeeDiagnosticError {
  return error instanceof FeeDiagnosticError && error.stage === 'eth_estimateGas' && ['unsupported','parameters','rpc'].includes(error.reason);
}
export { FeeDiagnosticError, safeFeeError } from '../../api/src/invoices/fee-estimate.js';
export async function previewTransaction(provider: Eip1193Provider, config: WalletConfig, invoice: Invoice, kind: 'create' | 'pay', selectedAddress: string, walletKind: WalletKind = 'metamask'): Promise<PreviewEstimate> {
  const action = await buildAction(provider, config, invoice, kind, selectedAddress);
  const attempts: string[] = []; let minimal = false;
  const request = async (method: string, params: unknown[]) => {
    if (method !== 'eth_estimateGas') return provider.request({method,params});
    if (!minimal) {
      try { const value = await provider.request({method,params}); attempts.push('Full envelope accepted'); return value; }
      catch (error) {
        const safe = safeFeeError(method,error); attempts.push(`Full envelope: ${safe.category}`);
        if (walletKind !== 'qie' || config.chainId!==31337 || !compatibleEstimateFailure(safe)) throw safe;
        minimal = true;
      }
    }
    // Compatibility applies only to the read-only estimate, never the submitted request.
    const tx = params[0] as Record<string,unknown>;
    const stripped = {from:tx.from,to:tx.to,data:tx.data,value:tx.value};
    try { const value = await provider.request({method,params:[stripped]}); attempts.push('Minimal envelope accepted (no chain/type/fee/gas fields)'); return value; }
    catch (error) { const safe = safeFeeError(method,error); attempts.push(`Minimal envelope: ${safe.category}`); throw new WalletGasEstimateError(safe, attempts); }
  };
  try {
    const estimate = await estimateTransaction({ request }, {
      from: getAddress(selectedAddress), to: action.tx.to, data: action.tx.data, value: action.tx.value.toString(), chainId: config.chainId,
    });
    return {...estimate, estimationSource:minimal?'wallet-compatible-minimal':'wallet', estimationAttempts:attempts};
  } finally { action.signer.provider.destroy(); }
}
// This conversion is the single source for the later user-requested sendTransaction call.
export function estimatedRequest(quote: TransactionEstimate): TransactionRequest {
  const tx = quote.transaction;
  if (tx.gasPrice !== undefined && (tx.maxFeePerGas !== undefined || tx.maxPriorityFeePerGas !== undefined)) throw new WalletError('Conflicting transaction fee fields.');
  if (tx.type === '0x2' && (tx.gasPrice !== undefined || tx.maxFeePerGas === undefined || tx.maxPriorityFeePerGas === undefined || BigInt(tx.maxPriorityFeePerGas) > BigInt(tx.maxFeePerGas))) throw new WalletError('Invalid EIP-1559 fee fields.');
  if (tx.type === '0x0' && (tx.gasPrice === undefined || tx.maxFeePerGas !== undefined || tx.maxPriorityFeePerGas !== undefined)) throw new WalletError('Invalid legacy fee fields.');
  if (tx.type !== '0x0' && tx.type !== '0x2') throw new WalletError('Unsupported transaction type.');
  return { from: tx.from, to: tx.to, data: tx.data, value: BigInt(tx.value), chainId: BigInt(tx.chainId),
    gasLimit: BigInt(tx.gas), type: Number(BigInt(tx.type)),
    ...(tx.type === '0x2' ? { maxFeePerGas: BigInt(tx.maxFeePerGas!), maxPriorityFeePerGas: BigInt(tx.maxPriorityFeePerGas!) } : { gasPrice: BigInt(tx.gasPrice!) }) };
}
