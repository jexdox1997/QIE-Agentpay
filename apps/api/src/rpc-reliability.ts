import {AsyncLocalStorage} from 'node:async_hooks';
import {keccak256,FetchRequest} from 'ethers';
import {ApiError} from './errors.js';
import {assertOperationActive,RpcLimiter,RPC_MANAGED} from './security.js';
import {testnetProfile} from './testnet-profile.js';
import type {DeploymentIdentity} from './mainnet-profile.js';
import {contractRuntimeHash} from './invoices/abi.js';
import type {InvoiceProvider} from './invoices/chain.js';
interface Endpoint{reader:InvoiceProvider;until:number;checked:number;quarantined:boolean;probing:boolean}
interface Session{endpoint?:Endpoint;epoch:number;retries:number;anchors:Map<number,string>;failed?:boolean}
const unavailable=()=>new ApiError(503,'RPC_UNAVAILABLE','Verified blockchain reads are temporarily unavailable.');
const disagreement=()=>new ApiError(503,'RPC_DISAGREEMENT','Blockchain evidence disagrees. No current verification is claimed.');
export function boundedRpcRequest(url:string,timeoutMs:number){const request=new FetchRequest(url);request.timeout=timeoutMs;request.retryFunc=async()=>false;return request;}
function transient(error:unknown){const e=error as {code?:unknown;error?:{code?:unknown};info?:{error?:{code?:unknown}}}|null;const rpc=e?.error?.code??e?.info?.error?.code;if(rpc!==undefined)return false;return ['TIMEOUT','NETWORK_ERROR','SERVER_ERROR','ECONNRESET','ECONNREFUSED','ETIMEDOUT'].includes(String(e?.code));}
export class ReliableRpc{
 readonly provider:InvoiceProvider;
 private readonly sessions=new AsyncLocalStorage<Session>();
 private readonly endpoints:Endpoint[];
 private checkpoint:{number:number;hash:string}|undefined;
 private genesis:string|undefined;
 private epoch=0;
 private selected=0;
 private disputed=false;
 restoreCheckpoint(number:number,hash:string){if(this.checkpoint||!Number.isSafeInteger(number)||number<this.deployment.startBlock||!/^0x[0-9a-f]{64}$/i.test(hash))throw Error('Invalid persisted RPC checkpoint.');this.checkpoint={number,hash:hash.toLowerCase()};}
 constructor(readers:InvoiceProvider[],private readonly limiter:RpcLimiter,private readonly now=Date.now,private readonly cooldownMs=10000,private readonly runtimeHash=contractRuntimeHash,private readonly deployment:DeploymentIdentity=testnetProfile){
  if(readers.length!==2)throw Error('Exactly two configured-network readers required.');
  this.endpoints=readers.map(reader=>({reader,until:0,checked:0,quarantined:false,probing:false}));
  const methods=new Set(['send','getCode','getBlockNumber','getBlock','call','getLogs','getTransactionReceipt','getTransaction']);
  this.provider=new Proxy({} as InvoiceProvider,{get:(_target,key)=>key===RPC_MANAGED?true:typeof key==='string'&&methods.has(key)?(...args:unknown[])=>this.read(key,args):undefined});
 }
 private async call(endpoint:Endpoint,method:string,args:unknown[]){
  assertOperationActive();const fn=Reflect.get(endpoint.reader,method);
  if(typeof fn!=='function')throw unavailable();
  return this.limiter.run(()=>fn.apply(endpoint.reader,args)) as Promise<unknown>;
 }
 private block(value:unknown){const b=value as {number?:unknown;hash?:unknown}|null;if(!b||!Number.isSafeInteger(b.number)||typeof b.hash!=='string'||!/^0x[0-9a-f]{64}$/i.test(b.hash))throw disagreement();return{number:Number(b.number),hash:b.hash.toLowerCase()};}
 private async identity(endpoint:Endpoint){
  if(BigInt(String(await this.call(endpoint,'send',['eth_chainId',[]])))!==BigInt(this.deployment.chainId))throw new ApiError(502,'RPC_IDENTITY_MISMATCH','RPC identity could not be verified.');
  // Sequential probes also work with MAX_RPC_CONCURRENCY=1 and do not burst on failover.
  const code=await this.call(endpoint,'getCode',[this.deployment.contractAddress]);
  const receipt=await this.call(endpoint,'getTransactionReceipt',[this.deployment.transactionHash]);
  const anchor=await this.call(endpoint,'getBlock',[this.deployment.startBlock]);
  const genesis=await this.call(endpoint,'getBlock',[0]);
  const r=receipt as {status?:unknown;contractAddress?:unknown;blockNumber?:unknown;blockHash?:unknown;hash?:unknown}|null;
  if(typeof code!=='string'||keccak256(code)!==this.runtimeHash||!r||r.status!==1||r.hash!==this.deployment.transactionHash||typeof r.contractAddress!=='string'||r.contractAddress.toLowerCase()!==this.deployment.contractAddress.toLowerCase()||r.blockNumber!==this.deployment.startBlock||r.blockHash!==this.deployment.blockHash||this.block(anchor).hash!==this.deployment.blockHash)throw new ApiError(502,'RPC_IDENTITY_MISMATCH','RPC deployment identity could not be verified.');
  const g=this.block(genesis).hash;if(this.deployment.genesisHash&&g!==this.deployment.genesisHash)throw new ApiError(502,'RPC_IDENTITY_MISMATCH','RPC genesis identity could not be verified.');if(this.genesis&&this.genesis!==g)throw new ApiError(502,'RPC_IDENTITY_MISMATCH','RPC genesis identity could not be verified.');this.genesis??=g;
 }
 private async select(session:Session){
  for(const index of [this.selected,1-this.selected]){
   const endpoint=this.endpoints[index]!;
   const validating=index!==this.selected||endpoint.until>0||!endpoint.checked||this.now()-endpoint.checked>60000||this.disputed;
   if(endpoint.quarantined||endpoint.until>this.now()||endpoint.probing)continue;
   if(validating)endpoint.probing=true;
   try{
    if(validating)await this.identity(endpoint);
    if(!this.checkpoint){const height=Number(await this.call(endpoint,'getBlockNumber',[]));if(!Number.isSafeInteger(height)||height<this.deployment.startBlock)throw unavailable();this.checkpoint=this.block(await this.call(endpoint,'getBlock',[Math.max(this.deployment.startBlock,height-1)]));}
    if(this.checkpoint){const old=this.block(await this.call(endpoint,'getBlock',[this.checkpoint.number]));if(old.hash!==this.checkpoint.hash||this.disputed){
      this.disputed=true;
      const peer=this.endpoints[1-index]!;await this.identity(peer);
      const agreed=this.block(await this.call(peer,'getBlock',[old.number]));if(agreed.hash!==old.hash)throw disagreement();
      // A changed accepted anchor needs agreement, and invalidates older in-flight sessions.
      this.checkpoint=old;this.epoch++;session.epoch=this.epoch;this.disputed=false;
    }}
    if(validating)endpoint.checked=this.now();endpoint.until=0;session.endpoint=endpoint;this.selected=index;return;
   }catch(error){
    if(error instanceof ApiError&&['RPC_IDENTITY_MISMATCH','RPC_DISAGREEMENT'].includes(error.code)){if(error.code==='RPC_IDENTITY_MISMATCH')endpoint.quarantined=true;throw error;}
    if(error instanceof ApiError)throw error;
    endpoint.until=this.now()+this.cooldownMs;
   }finally{endpoint.probing=false;}
  }
  throw unavailable();
 }
 // Identity selection belongs to the enclosing API operation, before a short
 // business-read timer. It never creates a second scope or replays work.
 async prepare(){
  const session=this.sessions.getStore();if(!session)throw new ApiError(500,'RPC_SESSION_REQUIRED','Verified RPC preparation requires an operation session.');
  assertOperationActive();if(session.failed)throw unavailable();if(session.epoch!==this.epoch)throw disagreement();
  if(!session.endpoint)await this.select(session);
 }
 private record(session:Session,method:string,args:unknown[],value:unknown){
  const add=(number:unknown,hash:unknown)=>{if(typeof number==='string'&&/^0x[0-9a-f]+$/i.test(number))number=Number(BigInt(number));if(!Number.isSafeInteger(number)||typeof hash!=='string'||!/^0x[0-9a-f]{64}$/i.test(hash))return;const n=Number(number),h=hash.toLowerCase();if(session.anchors.has(n)&&session.anchors.get(n)!==h){this.disputed=true;this.epoch++;throw disagreement();}if(!session.anchors.has(n)&&session.anchors.size>=32)throw new ApiError(503,'RPC_EVIDENCE_LIMIT','Verification work limit reached.');session.anchors.set(n,h);};
  if(method==='getBlock'||method==='send'&&args[0]==='eth_getBlockByNumber'){const b=value as {number?:unknown;hash?:unknown}|null;if(b)add(b.number,b.hash);}
  if(method==='getTransactionReceipt'){const r=value as {blockNumber?:unknown;blockHash?:unknown}|null;if(r)add(r.blockNumber,r.blockHash);}
  if(method==='getLogs'){if(!Array.isArray(value)||value.length>128)throw new ApiError(503,'RPC_EVIDENCE_LIMIT','Verification work limit reached.');for(const log of value)add(log.blockNumber,log.blockHash);}
 }
 private async read(method:string,args:unknown[]):Promise<unknown>{
  const allowed=['send','getCode','getBlockNumber','getBlock','call','getLogs','getTransactionReceipt','getTransaction'];if(!allowed.includes(method))throw unavailable();
  if(method==='send'&&!['eth_chainId','eth_getBalance','eth_getBlockByNumber','eth_feeHistory','eth_gasPrice','eth_maxPriorityFeePerGas','eth_call','eth_estimateGas','eth_getCode'].includes(String(args[0])))throw new ApiError(500,'RPC_METHOD_FORBIDDEN','RPC method is not permitted.');
  const session=this.sessions.getStore();if(!session)return this.run(()=>this.read(method,args));
  if(session.failed)throw unavailable();
  if(session.epoch!==this.epoch)throw disagreement();
  if(!session.endpoint)await this.select(session);const endpoint=session.endpoint!;
  for(let attempt=0;attempt<2;attempt++){
   try{const result=await this.call(endpoint,method,args);if(session.epoch!==this.epoch)throw disagreement();this.record(session,method,args,result);return result;}
    catch(error){if(error instanceof ApiError)throw error;if(!transient(error))throw error;endpoint.until=this.now()+this.cooldownMs;if(attempt===0&&session.retries-- >0)continue;session.failed=true;throw unavailable();}
  }throw unavailable();
 }
 async run<T>(work:()=>Promise<T>):Promise<T>{
  if(this.sessions.getStore())return work();
  const session:Session={epoch:this.epoch,retries:1,anchors:new Map()};
  return this.sessions.run(session,async()=>{
   let result:T;
   try{result=await work();}catch(error){if(session.endpoint&&error instanceof ApiError&&['RPC_CHAIN_MISMATCH','CONTRACT_MISMATCH'].includes(error.code))session.endpoint.quarantined=true;throw error;}
   assertOperationActive();if(session.epoch!==this.epoch)throw disagreement();
   if(session.failed)throw unavailable();
   if(session.endpoint){
    try{for(const[number,hash]of session.anchors){const fresh=this.block(await this.call(session.endpoint,'getBlock',[number]));if(fresh.hash!==hash){this.disputed=true;this.epoch++;throw disagreement();}}
     if(this.checkpoint){const current=this.block(await this.call(session.endpoint,'getBlock',[this.checkpoint.number]));if(current.hash!==this.checkpoint.hash){this.disputed=true;this.epoch++;throw disagreement();}}
    }catch(error){if(transient(error)){session.endpoint.until=this.now()+this.cooldownMs;throw unavailable();}throw error;}
    if(session.epoch!==this.epoch)throw disagreement();
    const highest=[...session.anchors].sort((a,b)=>b[0]-a[0])[0];
    if(highest&&(!this.checkpoint||highest[0]>=this.checkpoint.number))this.checkpoint={number:highest[0],hash:highest[1]};
   }return result;
  });
 }
 destroy(){for(const e of this.endpoints){const destroy=Reflect.get(e.reader,'destroy');if(typeof destroy==='function')destroy.call(e.reader);}}
}
