import { FeeDiagnosticError, type FeeRpc, type TransactionEstimate } from './fee-estimate.js';
import { probeProvider } from './provider-diagnostics.js';
export function localCompatibilityEnabled(chainId:number,rpcUrl:string,webOrigin:string,host:string) {
  try {
    const rpc=new URL(rpcUrl),web=new URL(webOrigin);
    const loopback=(value:string)=>['127.0.0.1','localhost','[::1]','::1'].includes(value);
    return chainId===31337&&loopback(host)&&loopback(rpc.hostname)&&loopback(web.hostname)&&
      ['http:','https:'].includes(rpc.protocol)&&['http:','https:'].includes(web.protocol)&&!rpc.username&&!rpc.password;
  } catch { return false; }
}
export async function localCompatibilityQuote(rpc: FeeRpc, initial: TransactionEstimate) {
  if (initial.transaction.chainId !== '0x7a69') throw new FeeDiagnosticError('Local compatibility','Hardhat chain 31337 required');
  let quote = structuredClone(initial);
  const version=await rpc.request('web3_clientVersion',[]);
  const identity=await rpc.request('hardhat_metadata',[]) as {chainId?:unknown;instanceId?:unknown;forkedNetwork?:unknown;latestBlockHash?:unknown;latestBlockNumber?:unknown}|null;
  if(typeof version!=='string'||!version.startsWith('HardhatNetwork/')||!identity||identity.chainId!==31337||identity.forkedNetwork!==undefined||
    typeof identity.instanceId!=='string'||!/^0x[0-9a-f]{64}$/i.test(identity.instanceId)||identity.latestBlockHash!==quote.blockHash||
    identity.latestBlockNumber!==Number(quote.blockNumber))throw new FeeDiagnosticError('Local compatibility','Verified non-forked Hardhat instance required');
  const anchor = '0x'+BigInt(quote.blockNumber).toString(16);
  // Re-estimate the final envelope after buffering the highest estimate. Fail closed if it never stabilizes.
  for (let pass=0;pass<8;pass++) {
    const backend = await probeProvider(rpc,quote.transaction,anchor);
    let highest = BigInt(quote.gasEstimate);
    let finalGas = 0n;
    for (const name of ['full','minimal','complete']) {
      const estimate = backend[`${name}.estimate`] as {ok?:boolean;value?:unknown};
      const call = backend[`${name}.call`] as {ok?:boolean;value?:unknown};
      if (!estimate.ok || typeof estimate.value!=='string' || !/^0x[0-9a-f]{1,64}$/i.test(estimate.value) || BigInt(estimate.value)<=0n || !call.ok || call.value!=='0x (successful void return)') throw new FeeDiagnosticError('Local compatibility','Backend simulation or estimation failed');
      const gas=BigInt(estimate.value); if(gas>highest)highest=gas; if(name==='complete')finalGas=gas;
    }
    const limit=(highest*120n+99n)/100n;
    if(limit>BigInt(quote.blockGasLimit))throw new FeeDiagnosticError('Local compatibility','Buffered highest estimate exceeds block gas limit');
    if(limit===BigInt(quote.gasLimit)) {
      const after=await rpc.request('hardhat_metadata',[]) as typeof identity;
      if(!after||after.instanceId!==identity.instanceId||after.chainId!==31337||after.forkedNetwork!==undefined||after.latestBlockHash!==quote.blockHash||after.latestBlockNumber!==Number(quote.blockNumber))throw new FeeDiagnosticError('Local compatibility','Hardhat state changed');
      return {quote:{...quote,finalGasEstimate:finalGas.toString()},anchor,backend,collectedAt:Date.now()};
    }
    const tx={...quote.transaction,gas:'0x'+limit.toString(16)};
    const cap=BigInt(tx.maxFeePerGas??tx.gasPrice!);
    const effective=tx.type==='0x2'?BigInt(quote.baseFeePerGas!)+BigInt(tx.maxPriorityFeePerGas!):cap;
    const required=limit*cap+BigInt(tx.value);
    quote={...quote,transaction:tx,gasEstimate:highest.toString(),gasLimit:limit.toString(),finalGasEstimate:finalGas.toString(),
      estimatedFeeWei:(highest*effective).toString(),maximumFeeWei:(limit*cap).toString(),requiredWei:required.toString(),
      sufficient:BigInt(quote.balanceWei)>=required&&BigInt(quote.pendingBalanceWei)>=required};
  }
  throw new FeeDiagnosticError('Local compatibility','Gas estimate did not stabilize');
}
