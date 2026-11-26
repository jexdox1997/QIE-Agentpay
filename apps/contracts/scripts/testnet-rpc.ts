import { FetchRequest, JsonRpcProvider } from 'ethers';
import { verifyQieChain, type ChainReader } from './testnet-guard.ts';
export const TESTNET_PRIMARY_RPC='https://rpc4testnet.qie.digital/';
export const TESTNET_BACKUP_RPC='https://rpc5testnet.qie.digital/';
type Rpc=ChainReader&{destroy():void};
function endpoint(input:string) {
  const url=new URL(input);
  if(url.protocol!=='https:'||url.username||url.password||url.search||url.hash)throw new Error('Invalid Testnet RPC configuration.');
  return url.href;
}
const makeProvider=(url:string)=>{
  const request=new FetchRequest(url);request.timeout=10000;
  return new JsonRpcProvider(request,1983,{batchMaxCount:1,cacheTimeout:-1,staticNetwork:true});
};
// Failover is ONLY for initial read-only chain verification. The selected provider is
// pinned for the entire operation; never retry signing, submission or receipts on another RPC.
type RpcEnvironment={QIE_TESTNET_RPC_URL?:string;QIE_TESTNET_RPC_BACKUP_URL?:string};
export function selectTestnetRpc(env?:RpcEnvironment):Promise<{provider:JsonRpcProvider;slot:string}>;
export function selectTestnetRpc<T extends Rpc>(env:RpcEnvironment,factory:(url:string)=>T):Promise<{provider:T;slot:string}>;
export async function selectTestnetRpc(
  env:RpcEnvironment=process.env,
  factory:(url:string)=>Rpc=makeProvider,
) {
  const urls=[endpoint(env.QIE_TESTNET_RPC_URL??TESTNET_PRIMARY_RPC),endpoint(env.QIE_TESTNET_RPC_BACKUP_URL??TESTNET_BACKUP_RPC)];
  for(let i=0;i<urls.length;i++) {
    if(i===1&&urls[1]===urls[0])break;
    const provider=factory(urls[i]!);
    try { await verifyQieChain(provider);return {provider,slot:i===0?'primary':'backup'}; }
    catch(error) {
      provider.destroy();
      if(error&&typeof error==='object'&&'code'in error&&error.code==='QIE_CHAIN_MISMATCH')throw error;
    }
  }
  throw new Error('Neither configured Testnet RPC passed read-only chain verification.');
}
