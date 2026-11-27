import assert from 'node:assert/strict';
import {test} from 'node:test';
import {PaymentNotifier,telegramFailure} from '../src/notifications.js';
const item={invoiceId:'id',chatId:'1',text:'stale claim payload',lease:'11111111-1111-4111-8111-111111111111'};
function fixture(send:(chat:string,text:string)=>Promise<unknown>,timeout=100){let claims=0,begins=0;const outcomes:string[]=[];
 const api={claimNotifications:async()=>({notifications:++claims===1?[item]:[]}),beginNotification:async()=>{begins++;return{invoiceId:'id',chatId:'2',text:'fresh verified payload'};},notificationResult:async(_id:string,_owner:string,_lease:string,outcome:string)=>{outcomes.push(outcome);return{acknowledged:true as const};}};
 return{api,outcomes,notifier:new PaymentNotifier(api,send,timeout),begins:()=>begins};}
test('one reserved payment sends once from fresh begin proof; overlapping ticks do not duplicate it',async()=>{
 let sends=0;const f=fixture(async(chat,text)=>{assert.equal(chat,'2');assert.equal(text,'fresh verified payload');sends++;return{message_id:1};});
 await Promise.all([f.notifier.tick(),f.notifier.tick()]);await f.notifier.tick();assert.equal(sends,1);assert.equal(f.begins(),1);assert.deepEqual(f.outcomes,['sent']);
});
test('ambiguous Telegram failure is reported without resending or printing upstream details',async()=>{
 const f=fixture(async()=>{throw Error('credential-bearing error withheld');});await f.notifier.tick();await f.notifier.tick();assert.deepEqual(f.outcomes,['ambiguous']);
});
test('explicit Telegram 429 rejection is retryable; other definitive 4xx are permanent; 5xx/transport are ambiguous',()=>{
 assert.deepEqual(telegramFailure({response:{ok:false,error_code:429,parameters:{retry_after:60}}}),{outcome:'retry',retryAfter:60});
 for(const code of [400,401,403,404])assert.equal(telegramFailure({response:{ok:false,error_code:code}}).outcome,'failed');
 for(const error of [{response:{ok:false,error_code:500}},{code:'ETIMEDOUT'},new Error('network')])assert.equal(telegramFailure(error).outcome,'ambiguous');
});
test('lost begin response never initiates Telegram send',async()=>{
 let sends=0;const f=fixture(async()=>{sends++;return{message_id:1};});f.api.beginNotification=async()=>{throw Error('ambiguous begin response');};await f.notifier.tick();assert.equal(sends,0);assert.deepEqual(f.outcomes,[]);
});
test('send timeout becomes ambiguous, holds the send slot, and a late accepted response can reconcile sent',async()=>{
 let resolve!:(value:unknown)=>void;let sends=0;const f=fixture(()=>{sends++;return new Promise(r=>{resolve=r;});},10);
 await f.notifier.tick();assert.deepEqual(f.outcomes,['ambiguous']);await f.notifier.tick();assert.equal(sends,1);
 resolve({message_id:7});await new Promise(r=>setImmediate(r));assert.deepEqual(f.outcomes,['ambiguous','sent']);
});
test('successful send with lost acknowledgement does not cause a duplicate dispatch',async()=>{
 let sends=0;const f=fixture(async()=>{sends++;return{message_id:1};});f.api.notificationResult=async()=>{throw Error('lost ack');};await f.notifier.tick();await f.notifier.tick();assert.equal(sends,1);
});
test('late completion of an older tick cannot release a newer unsettled send slot',async()=>{
 let sends=0,claims=0,ambiguous=0;const responses:Array<(value:unknown)=>void>=[];let finishOldAck!:(value:{acknowledged:true})=>void;
 const api={claimNotifications:async()=>({notifications:[{...item,invoiceId:'job-'+(++claims)}]}),beginNotification:async()=>({invoiceId:'id',chatId:'1',text:'fresh'}),
  notificationResult:async(_id:string,_owner:string,_lease:string,outcome:string)=>{if(outcome==='ambiguous'&&++ambiguous===1)return new Promise<{acknowledged:true}>(resolve=>{finishOldAck=resolve;});return{acknowledged:true as const};}};
 const notifier=new PaymentNotifier(api,()=>{sends++;return new Promise(resolve=>responses.push(resolve));},10);
 const old=notifier.tick();await new Promise(resolve=>setTimeout(resolve,25));responses[0]!({message_id:1});await new Promise(resolve=>setImmediate(resolve));
 const current=notifier.tick();await new Promise(resolve=>setImmediate(resolve));finishOldAck({acknowledged:true});await old;
 await notifier.tick();assert.equal(sends,2);responses[1]!({message_id:2});await current;await new Promise(resolve=>setImmediate(resolve));
});
