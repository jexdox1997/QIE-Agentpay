import type { Eip1193Provider } from 'ethers';
import type { TransactionEstimate } from '../../api/src/invoices/fee-estimate.js';
import { probeProvider } from '../../api/src/invoices/provider-diagnostics.js';
import { validateBackendEstimate } from './backend-estimate.js';
import { WalletError, type Invoice, type WalletConfig } from './wallet.js';
import type { WalletKind } from './providers.js';
import { walletRead } from './connection.js';
type Result={ok?:boolean;value?:unknown;error?:{classification?:string;details?:Array<Record<string,unknown>>}};
type Report=Record<string,Result>;
export interface LocalEvidence {quote:TransactionEstimate;anchor:string;backend:Record<string,unknown>;collectedAt:number}
const stop=():never=>{throw new WalletError('Experimental local compatibility validation failed. No transaction requested.');};
export async function validateLocalCompatibility(provider:Eip1193Provider, config:WalletConfig, invoice:Invoice, kind:'create'|'pay', address:string,
  walletKind:WalletKind, optedIn:boolean, evidence:LocalEvidence) {
  if(!optedIn||walletKind!=='qie'||config.chainId!==31337||invoice.chainId!==31337||config.experimentalLocalCompatibility!==true) return stop();
  const started=Date.now();
  const fresh=()=>Number.isSafeInteger(evidence.collectedAt)&&Date.now()-evidence.collectedAt>=0&&Date.now()-evidence.collectedAt<=30000&&
    Date.now()-evidence.quote.estimatedAt<=30000&&evidence.quote.estimatedAt<=Date.now();
  if(!fresh()||evidence.quote.transaction.chainId!=='0x7a69'||evidence.anchor!=='0x'+BigInt(evidence.quote.blockNumber).toString(16))return stop();
  // Existing strict intent, fee, balance, code, account and execution validation stays mandatory.
  const quote=await validateBackendEstimate(provider,config,invoice,kind,address,evidence.quote,'experimental-local',[]);
  const wallet=await probeProvider({request:(method,params)=>provider.request({method,params})},quote.transaction,evidence.anchor) as Report;
  const backend=evidence.backend as Report;
  const success=(report:Report,key:string)=>{const result=report[key];if(!result||result.ok!==true)return stop();return result.value;};
  for(const key of ['chainBefore','chainAfter']) {
    if(success(wallet,key)!=='0x7a69'||success(backend,key)!=='0x7a69')return stop();
  }
  for(const key of ['genesis','anchor','latest','headAfter']) {
    const a=success(wallet,key) as {number?:unknown;hash?:unknown}|null;
    const b=success(backend,key) as typeof a;
    if(!a||!b||typeof a.hash!=='string'||!/^0x[0-9a-f]{64}$/i.test(a.hash)||a.hash!==b.hash||a.number!==b.number)return stop();
    if(key==='genesis' ? a.number!=='0x0' : a.number!==evidence.anchor||a.hash!==quote.blockHash)return stop();
  }
  if(success(wallet,'codeHash')!==config.runtimeHash||success(backend,'codeHash')!==config.runtimeHash)return stop();
  for(const [key,expected] of [['balance',quote.balanceWei],['pendingBalance',quote.pendingBalanceWei]] as const){
    const a=success(wallet,key),b=success(backend,key);
    if(typeof a!=='string'||!/^0x[0-9a-f]{1,64}$/i.test(a)||a!==b||BigInt(a)!==BigInt(expected))return stop();
  }
  let highest=0n;
  for(const name of ['full','minimal','complete']) {
    if(success(wallet,`${name}.call`)!=='0x (successful void return)'||success(backend,`${name}.call`)!=='0x (successful void return)')return stop();
    const gas=success(backend,`${name}.estimate`);
    if(typeof gas!=='string'||!/^0x[0-9a-f]{1,64}$/i.test(gas)||BigInt(gas)<=0n)return stop();
    if(BigInt(gas)>highest)highest=BigInt(gas);
    const failure=wallet[`${name}.estimate`];
    // Code 3 alone is never a global exemption. Reject any revert/funds/rejection evidence, including hex data.
    const details=failure?.error?.details;
    if(failure?.ok!==false||failure.error?.classification!=='rpc'||!Array.isArray(details)||!details.some(d=>d.code===3)||
      details.some(d=>(d.code!==undefined&&d.code!==3)||(typeof d.dataBytes==='number'&&d.dataBytes>0)||d.standardRevertSelector===true))return stop();
  }
  if(BigInt(quote.gasEstimate)<highest||BigInt(quote.gasLimit)<(highest*120n+99n)/100n||!quote.sufficient||!fresh()||Date.now()-started>30000)return stop();
  // Recheck code/account/chain/fees/balances and execute the exact action again after the probes.
  const final=await validateBackendEstimate(provider,config,invoice,kind,address,quote,'experimental-local',[]);
  const head=await walletRead(provider,'eth_getBlockByNumber',['latest',false]) as {hash?:unknown;number?:unknown}|null;
  if(!fresh()||!head||head.hash!==quote.blockHash||head.number!==evidence.anchor)return stop();
  return {...final,warnings:['EXPERIMENTAL LOCAL QIE COMPATIBILITY: backend gas estimate; independent matching local state and simulations passed. Wallet estimation still failed with code 3. Explicit wallet approval remains required.']};
}
