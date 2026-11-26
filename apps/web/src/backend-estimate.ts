import { getAddress, type Eip1193Provider } from 'ethers';
import { buildAction, WalletError, type Invoice, type WalletConfig } from './wallet.js';
import { walletRead } from './connection.js';
import { estimatedRequest, type PreviewEstimate } from './transaction.js';
import type { TransactionEstimate } from '../../api/src/invoices/fee-estimate.js';
function fail(): never { throw new WalletError('Backend estimate failed independent wallet validation. Refresh the API and wallet preview; signing is stopped.'); }
function decimal(value: unknown): bigint {
  if (typeof value !== 'string' || !/^(0|[1-9][0-9]{0,77})$/.test(value) || BigInt(value)>=2n**256n) return fail();
  return BigInt(value);
}
function quantity(value: unknown): bigint {
  if (typeof value !== 'string' || !/^0x(?:0|[1-9a-f][0-9a-f]*)$/i.test(value) || value.length>66) return fail();
  return BigInt(value);
}
export async function validateBackendEstimate(provider: Eip1193Provider, config: WalletConfig, invoice: Invoice, kind: 'create'|'pay', address: string,
  candidate: unknown, source: 'backend-fallback'|'wallet-compatible-minimal'|'experimental-local', attempts: string[]): Promise<PreviewEstimate> {
  if(config.chainId!==31337)return fail(); // All compatibility estimates are local-development-only.
  if (!candidate || typeof candidate !== 'object') return fail();
  const q=candidate as TransactionEstimate, tx=q.transaction;
  if(q.finalGasEstimate===undefined||q.blockGasLimit===undefined||q.blockHash===undefined||typeof q.estimatedAt!=='number') {
    throw new WalletError('Backend quote lacks validation metadata. Restart only the updated API and preview again; no transaction was requested.');
  }
  if (!tx || typeof tx!=='object' || Object.keys(tx).some(k=>!['from','to','data','value','chainId','type','gas','gasPrice','maxFeePerGas','maxPriorityFeePerGas'].includes(k))) return fail();
  const action = await buildAction(provider,config,invoice,kind,address); // Rebuild intent from independent wallet contract reads.
  try {
    if (typeof tx.from!=='string'||typeof tx.to!=='string'||typeof tx.data!=='string' ||
      getAddress(tx.from)!==getAddress(address)||getAddress(tx.to)!==getAddress(action.tx.to)||tx.data!==action.tx.data||quantity(tx.value)!==action.tx.value||quantity(tx.chainId)!==BigInt(config.chainId)) return fail();
    const gas=decimal(q.gasEstimate), finalGas=decimal(q.finalGasEstimate), limit=decimal(q.gasLimit), blockNumber=decimal(q.blockNumber), blockLimit=decimal(q.blockGasLimit);
    if(gas<=0n||finalGas<=0n||finalGas>limit||limit!==(gas*120n+99n)/100n||quantity(tx.gas)!==limit||limit>blockLimit) return fail();
    if(!Number.isSafeInteger(q.estimatedAt)||Date.now()-q.estimatedAt>60000||q.estimatedAt-Date.now()>30000||typeof q.blockHash!=='string'||!/^0x[0-9a-f]{64}$/i.test(q.blockHash)) return fail();
    const anchor=await walletRead(provider,'eth_getBlockByNumber',['0x'+blockNumber.toString(16),false]) as {hash?:unknown;gasLimit?:unknown;baseFeePerGas?:unknown;number?:unknown}|null;
    const latest=await walletRead(provider,'eth_getBlockByNumber',['latest',false]) as typeof anchor;
    if(!anchor||!latest||anchor.hash!==q.blockHash||quantity(anchor.number)!==blockNumber||quantity(anchor.gasLimit)!==blockLimit||
      quantity(latest.number)<blockNumber||quantity(latest.number)>blockNumber+2n||limit>quantity(latest.gasLimit)) return fail();
    estimatedRequest(q); // Reject conflicting or missing fee fields before simulation.
    let ceiling:bigint,effective:bigint;
    if(tx.type==='0x2'){
      if(anchor.baseFeePerGas==null||latest.baseFeePerGas==null||q.baseFeePerGas===null||q.feeMode!=='eip1559')return fail();
      const base=decimal(q.baseFeePerGas),tip=quantity(tx.maxPriorityFeePerGas);ceiling=quantity(tx.maxFeePerGas);effective=base+tip;
      let walletTip:bigint;
      try{walletTip=quantity(await walletRead(provider,'eth_maxPriorityFeePerGas'));}
      catch{const reportedGasPrice=quantity(await walletRead(provider,'eth_gasPrice'));if(reportedGasPrice<=base)return fail();walletTip=reportedGasPrice-base;}
      if(base!==quantity(anchor.baseFeePerGas)||tip!==walletTip||ceiling!==2n*base+tip||ceiling<quantity(latest.baseFeePerGas)+tip||ceiling<=0n)return fail();
    }else{
      if(anchor.baseFeePerGas!=null||latest.baseFeePerGas!=null||q.baseFeePerGas!==null||q.feeMode!=='legacy')return fail();
      const reportedGasPrice=quantity(await walletRead(provider,'eth_gasPrice'));
      ceiling=quantity(tx.gasPrice);effective=ceiling;if(ceiling!==reportedGasPrice||ceiling<=0n)return fail();
    }
    const balance=quantity(await walletRead(provider,'eth_getBalance',[address,'latest']));
    const pending=quantity(await walletRead(provider,'eth_getBalance',[address,'pending']));
    const required=action.tx.value+limit*ceiling;
    if(balance!==decimal(q.balanceWei)||pending!==decimal(q.pendingBalanceWei)||decimal(q.maximumFeeWei)!==limit*ceiling||
      decimal(q.estimatedFeeWei)!==gas*effective||decimal(q.requiredWei)!==required||q.sufficient!==(balance>=required&&pending>=required))return fail();
    // eth_call executes the actual action hypothetically; it does not persist any writes.
    const result=await walletRead(provider,'eth_call',[{from:tx.from,to:tx.to,data:tx.data,value:tx.value,gas:tx.gas},'latest']);
    if(result!=='0x')return fail();
    const chain=await walletRead(provider,'eth_chainId');const accounts=await walletRead(provider,'eth_accounts');
    if(quantity(chain)!==BigInt(config.chainId)||!Array.isArray(accounts)||!accounts.some(a=>typeof a==='string'&&getAddress(a)===getAddress(address)))return fail();
    return {...q,estimationSource:source,estimationAttempts:attempts,
      warnings:[source==='experimental-local'?'EXPERIMENTAL LOCAL QIE COMPATIBILITY: additional matching evidence is required before use.':source==='backend-fallback'?'BACKEND FALLBACK: wallet gas estimation unavailable; independent wallet validation and eth_call passed. Wallet approval is still required.':'Wallet accepted a minimal estimate format; the full backend envelope was independently validated.']};
  } catch(error) {
    if(error instanceof WalletError)throw error;
    throw new WalletError('Independent wallet execution or RPC validation failed. Backend estimation cannot authorize a transaction.');
  } finally{action.signer.provider.destroy();}
}
