import {AsyncLocalStorage} from 'node:async_hooks';
import {isIP,BlockList} from 'node:net';
import {timingSafeEqual} from 'node:crypto';
import type {Request,RequestHandler} from 'express';
import {ApiError} from './errors.js';

interface Scope {expires:number;cancelled:boolean;calls:number;maxCalls:number;parent?:Scope}
const scopes=new AsyncLocalStorage<Scope>();
export function assertOperationActive(){for(let scope=scopes.getStore();scope;scope=scope.parent)if(scope.cancelled||Date.now()>=scope.expires)throw new ApiError(504,'OPERATION_TIMEOUT','The operation timed out. Refresh verified status before retrying.');}
export class OperationBudget {
  private active=0;
  constructor(readonly timeoutMs=20000,readonly maxActive=16,readonly maxCalls=120){}
  async run<T>(work:()=>Promise<T>):Promise<T>{
    if(this.active>=this.maxActive)throw new ApiError(503,'SERVICE_BUSY','Service capacity is temporarily unavailable. Retry later.');
    this.active++;
    const parent=scopes.getStore();const scope:Scope={expires:Math.min(Date.now()+this.timeoutMs,parent?.expires??Infinity),cancelled:false,calls:0,maxCalls:this.maxCalls,...(parent?{parent}:{})};
    let timer:ReturnType<typeof setTimeout>|undefined;
    const task=scopes.run(scope,async()=>{try{const result=await work();assertOperationActive();return result;}finally{this.active--;}});
    const timeout=new Promise<never>((_,reject)=>{timer=setTimeout(()=>{scope.cancelled=true;reject(new ApiError(504,'OPERATION_TIMEOUT','The operation timed out. Refresh verified status before retrying.'));},this.timeoutMs);});
    try{return await Promise.race([task,timeout]);}finally{clearTimeout(timer);}
  }
}
export class RpcLimiter {
  private active=0;
  constructor(readonly maxActive=8){}
  async run<T>(work:()=>Promise<T>):Promise<T>{
    assertOperationActive();const scope=scopes.getStore();
    for(let current=scope;current;current=current.parent)if(++current.calls>current.maxCalls)throw new ApiError(503,'RPC_BUDGET_EXCEEDED','Verification work limit reached. Retry later.');
    if(this.active>=this.maxActive)throw new ApiError(503,'RPC_BUSY','Verification capacity is temporarily unavailable. Retry later.');
    this.active++;
    try{const result=await work();assertOperationActive();return result;}finally{this.active--;}
  }
}
export const defaultRpcLimiter=new RpcLimiter();
const reads=new Set(['send','getCode','getBlockNumber','getBlock','call','getLogs','getTransactionReceipt','getTransaction']);
export const RPC_MANAGED=Symbol('managed-rpc');
export function limitProvider<T extends object>(provider:T,limiter=defaultRpcLimiter):T{if(Reflect.get(provider,RPC_MANAGED)===true)return provider;return new Proxy(provider,{get(target,key){const value=Reflect.get(target,key,target);return typeof key==='string'&&reads.has(key)&&typeof value==='function'?(...args:unknown[])=>limiter.run(()=>value.apply(target,args)):value;}});}

export function proxyCidrs(value:string):string[]{
  if(!value.trim())return[];
  const entries=value.split(',').map(x=>x.trim());
  if(entries.length>16||entries.some(entry=>{const [ip,bits,...rest]=entry.split('/');const family=isIP(ip??'');return !family||rest.length>0||(bits!==undefined&&(!/^\d+$/.test(bits)||Number(bits)<1||Number(bits)>(family===4?32:128)));}))throw new Error('Invalid TRUST_PROXY_CIDRS: use explicit IP addresses or nonzero CIDR ranges.');
  return entries;
}
// Bucket IPv6 clients by /64; normalize mapped IPv4 before bucketing.
export function clientKey(ip:string){
  ip=ip.toLowerCase();
  if(ip.startsWith('::ffff:')&&isIP(ip.slice(7))===4)return ip.slice(7);
  if(isIP(ip)!==6)return ip;
  ip=ip.replace(/(\d+)\.(\d+)\.(\d+)\.(\d+)$/,(_,a,b,c,d)=>(Number(a)*256+Number(b)).toString(16)+':'+(Number(c)*256+Number(d)).toString(16));
  const [left,right]=ip.split('::');const a=(left??'').split(':').filter(Boolean);const b=(right??'').split(':').filter(Boolean);
  const words=right===undefined?a:[...a,...Array(Math.max(0,8-a.length-b.length)).fill('0'),...b];
  if(words.length===8&&words.slice(0,5).every(x=>parseInt(x,16)===0)&&parseInt(words[5]!,16)===65535){const high=parseInt(words[6]!,16),low=parseInt(words[7]!,16);return[high>>8,high&255,low>>8,low&255].join('.');}
  return words.slice(0,4).map(x=>parseInt(x,16).toString(16)).join(':')+'::/64';
}
export type RateCategory='global'|'prepare'|'read'|'tracking'|'estimate'|'diagnostics'|'authorization'|'internal';
export const defaultRates:Record<RateCategory,number>={global:300,prepare:40,read:120,tracking:30,estimate:12,diagnostics:4,authorization:20,internal:120};
export interface SecurityOptions {maintenance?:boolean;trustProxyCidrs?:string;internalApiCidrs?:string;internalToken?:string;httpsOnly?:boolean;operationTimeoutMs?:number;maxOperations?:number;maxRpcCalls?:number;rates?:Partial<Record<RateCategory,number>>;windowMs?:number;maxRateKeys?:number;now?:()=>number}
export class ApiSecurity {
  rpcSession:undefined|(<T>(work:()=>Promise<T>)=>Promise<T>);
  readonly budget:OperationBudget;
  readonly trust:string[];
  private readonly buckets=new Map<string,{count:number;expires:number}>();
  private lastSweep=0;
  private readonly internalPeers=new BlockList();
  constructor(readonly options:SecurityOptions={}){this.budget=new OperationBudget(options.operationTimeoutMs,options.maxOperations,options.maxRpcCalls);this.trust=proxyCidrs(options.trustProxyCidrs??'');
    for(const entry of proxyCidrs(options.internalApiCidrs??'')){const[ip,bits]=entry.split('/');const family=isIP(ip!)===4?'ipv4':'ipv6';if(bits===undefined)this.internalPeers.addAddress(ip!,family);else this.internalPeers.addSubnet(ip!,Number(bits),family);}
  }
  private internal(req:Request){
    const expected=this.options.internalToken;if(!expected)return false;
    const peer=(req.socket.remoteAddress??'').replace(/^::ffff:(?=\d+\.)/,'');const family=isIP(peer);if(!family||!this.internalPeers.check(peer,family===4?'ipv4':'ipv6'))return false;
    const actual=Buffer.from(req.headers.authorization??''),wanted=Buffer.from('Bearer '+expected);return actual.length===wanted.length&&timingSafeEqual(actual,wanted);
  }
  private consume(key:string,max:number){
    const now=(this.options.now??Date.now)();const window=this.options.windowMs??60000;
    let bucket=this.buckets.get(key);
    if(!bucket||bucket.expires<=now){
      if(this.buckets.size>=(this.options.maxRateKeys??10000)&&now-this.lastSweep>=window){for(const[k,v]of this.buckets)if(v.expires<=now)this.buckets.delete(k);this.lastSweep=now;}
      if(!bucket&&this.buckets.size>=(this.options.maxRateKeys??10000))throw new ApiError(429,'RATE_LIMITED','Request limit reached. Retry later.');
      bucket={count:0,expires:now+window};this.buckets.set(key,bucket);
    }
    if(++bucket.count>max)throw new ApiError(429,'RATE_LIMITED','Request limit reached. Retry later.');
  }
  middleware:RequestHandler=(req,res,next)=>{try{
    res.setHeader('Cache-Control','no-store');res.setHeader('X-Frame-Options','DENY');
    res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('Permissions-Policy','camera=(), microphone=(), geolocation=()');
    res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
    const health=req.method==='GET'&&['/health','/ready'].includes(req.path);
    if(this.options.maintenance&&!health)throw new ApiError(503,'MAINTENANCE','Service is in maintenance.');
    if(this.options.httpsOnly){if(!req.secure&&!health&&!this.internal(req))throw new ApiError(400,'HTTPS_REQUIRED','HTTPS is required.');if(req.secure)res.setHeader('Strict-Transport-Security','max-age=31536000');}
    if(health||req.path.startsWith('/wallet'))return next();
    const key=clientKey(req.ip??req.socket.remoteAddress??'unknown');
    const category:RateCategory=req.path.startsWith('/internal/')?'internal':req.method==='GET'?'read':req.path==='/api/invoices/prepare'?'prepare':req.path.endsWith('/transactions')?'tracking':req.path.endsWith('/estimate')?'estimate':/\/(?:provider-diagnostics|local-compatibility)$/.test(req.path)?'diagnostics':'authorization';
    this.consume(key+':global',this.options.rates?.global??defaultRates.global);
    this.consume(key+':'+category,this.options.rates?.[category]??defaultRates[category]);next();
  }catch(error){if(error instanceof ApiError&&error.status===429)res.setHeader('Retry-After',String(Math.ceil((this.options.windowMs??60000)/1000)));next(error);}};
  endpoint(work:(req:Request)=>Promise<unknown>|unknown,status=200):RequestHandler{return async(req,res)=>{const data=await this.budget.run(()=>this.rpcSession?this.rpcSession(async()=>work(req)):Promise.resolve(work(req)));res.status(status).json(data);};}
}
