import {randomUUID} from 'node:crypto';
import type {AiUsageLedger} from './ai-usage.js';
import type {Admission} from './ai-diagnostics.js';
// Exact endpoint/model allowlist: no discovery, proxy, model alias or paid fallback.
export const geminiEndpoint='https://generativelanguage.googleapis.com/v1beta/openai/chat/completions';
export const geminiModel='gemini-2.5-flash-lite';
export const geminiFreeModels=[geminiModel,'gemini-3.5-flash-lite'] as const;
export type GeminiQuota={rpm:number;rpd:number;tpm:number;dailyLimit:number;priorRequestAt?:number};

/** Counts attempted wire requests, including rejected/ambiguous ones; durable when a ledger is supplied. */
export class GeminiFreeBudget {
 private attempts:{at:number;tokens:number}[]=[];private blockedUntil=0;private last=0;
 constructor(private readonly quota:GeminiQuota,private readonly clock:()=>number=Date.now,private readonly ledger?:AiUsageLedger){
  // Carry the single approved activation probe into the worker's fresh budget.
  const prior=quota.priorRequestAt??0,now=this.now();
  if(!Number.isSafeInteger(prior)||prior<0||prior>now)throw Error('Invalid prior request timestamp.');
  if(prior>0&&now-prior<86400000){if(ledger)ledger.seed('activation-probe',prior);else this.attempts.push({at:prior,tokens:32768});}
 }
 private now(){return this.last=Math.max(this.last,this.clock());}
 reserve(bytes:number,output:number){return this.admit(bytes,output,randomUUID()).allowed;}
 admit(bytes:number,output:number,id:string):Admission{
  const now=this.now();this.attempts=this.attempts.filter(a=>now-a.at<86400000);
  // Conservative planning allowance, not an authoritative Gemini tokenizer.
  const tokens=bytes*2+output+256,minute=this.attempts.filter(a=>now-a.at<60000);
  if(this.ledger)return this.ledger.reserve(id,tokens,this.quota);
  if(now<this.blockedUntil)return{allowed:false,reason:'PROVIDER_COOLDOWN',retryAfter:Math.ceil((this.blockedUntil-now)/1000)};
  if(this.attempts.length>=Math.min(10,this.quota.dailyLimit,this.quota.rpd))return{allowed:false,reason:'PROVIDER_DAY',retryAfter:Math.ceil((this.attempts[0]!.at+86400000-now)/1000)};
  if(minute.length>=Math.min(1,this.quota.rpm))return{allowed:false,reason:'PROVIDER_MINUTE',retryAfter:Math.ceil((minute[0]!.at+60000-now)/1000)};
  if(minute.reduce((sum,a)=>sum+a.tokens,0)+tokens>this.quota.tpm)return{allowed:false,reason:'PROVIDER_TOKENS',retryAfter:60};
  this.attempts.push({at:now,tokens});return{allowed:true};
 }
 exhausted(){if(this.ledger)this.ledger.cooldown();else this.blockedUntil=this.now()+86400000;}
}
