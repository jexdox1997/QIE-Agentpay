import { probeProvider } from '../../api/src/invoices/provider-diagnostics.js';
import type { RpcTransaction } from '../../api/src/invoices/fee-estimate.js';
import type { Eip1193Provider } from 'ethers';
export async function compareProviders(tx: RpcTransaction, anchor: string, announced?: Eip1193Provider, dedicated?: Eip1193Provider) {
  const probe = (provider: Eip1193Provider) => probeProvider({request:(method,params)=>provider.request({method,params})},tx,anchor);
  return { sameProviderObject: !!announced && announced === dedicated,
    eip6963: announced ? await probe(announced) : 'Not available',
    windowQie: dedicated ? await probe(dedicated) : 'Not available',
    warning: 'Read-only evidence only. Matching chain IDs do not prove matching RPC routing. Compare anchor hashes, bytecode hashes, balances and call results. This report never authorizes fallback or signing.' };
}
