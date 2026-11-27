import {randomUUID} from 'node:crypto';
import type {ApiClient} from './api.js';
export type Outcome={outcome:'retry'|'failed'|'ambiguous';retryAfter?:number};
export function telegramFailure(error:unknown):Outcome{
 const response=(error as {response?:{ok?:unknown;error_code?:unknown;parameters?:{retry_after?:unknown}}}|null)?.response;
 if(response?.ok===false&&response.error_code===429){const delay=Number(response.parameters?.retry_after);return{outcome:'retry',retryAfter:Number.isSafeInteger(delay)&&delay>0?Math.min(delay,3600):30};}
 if(response?.ok===false&&[400,401,403,404].includes(Number(response.error_code)))return{outcome:'failed'};
 return{outcome:'ambiguous'};
}
export class PaymentNotifier {
  private busy=false;
  private generation=0;
  readonly owner=randomUUID();
  constructor(private readonly api:Pick<ApiClient,'claimNotifications'|'beginNotification'|'notificationResult'>,
    private readonly send:(chatId:string,text:string)=>Promise<unknown>,private readonly timeoutMs=15000){}
  async tick(){
    if(this.busy)return;this.busy=true;const generation=++this.generation;const release=()=>{if(this.generation===generation)this.busy=false;};let pending=false;
    try{
      let batch=await this.api.claimNotifications(this.owner);
      if(!batch.notifications.length&&batch.ready)batch=await this.api.claimNotifications(this.owner);
      const {notifications}=batch;
      for(const item of notifications){
        // Never dispatch from a cached claim payload; begin re-verifies proof and merchant consent.
        let fresh;try{fresh=await this.api.beginNotification(item.invoiceId,this.owner,item.lease);}catch{continue;}
        let settled=false;let timedOut=false;let timer:ReturnType<typeof setTimeout>|undefined;
        const result=async(value:unknown,error?:unknown)=>{
          const message=(value as {message_id?:unknown}|null)?.message_id;
          if(error===undefined&&Number.isSafeInteger(message)&&Number(message)>0){await this.api.notificationResult(item.invoiceId,this.owner,item.lease,'sent',Number(message));}
          else{const outcome=error===undefined?{outcome:'ambiguous' as const}:telegramFailure(error);await this.api.notificationResult(item.invoiceId,this.owner,item.lease,outcome.outcome,undefined,outcome.retryAfter);}
        };
        const delivery=Promise.resolve().then(()=>this.send(fresh.chatId,fresh.text)).then(value=>({value}),error=>({error})).then(async outcome=>{
          settled=true;try{await result('value'in outcome?outcome.value:undefined,'error'in outcome?outcome.error:undefined);}catch{/* An uncertain acknowledgement is never a reason to send again. */}
        }).finally(()=>{if(timedOut)release();});
        try{await Promise.race([delivery,new Promise<void>(resolve=>{timer=setTimeout(()=>{timedOut=true;resolve();},this.timeoutMs);})]);}
        finally{clearTimeout(timer);}
        if(timedOut){await this.api.notificationResult(item.invoiceId,this.owner,item.lease,'ambiguous').catch(()=>{});pending=!settled;if(pending)break;}
      }
    }finally{if(!pending)release();}
  }
}
