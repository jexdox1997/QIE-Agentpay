import assert from 'node:assert/strict';
import {test} from 'node:test';
import {randomUUID} from 'node:crypto';
import {mkdtempSync,readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {DatabaseSync} from 'node:sqlite';
import {AiUsageLedger,initializeUsage} from '../src/ai-usage.js';
import {OpenAiCompatibleProvider,AiUnavailable,type ProviderOptions} from '../src/ai-provider.js';
import {PaymentAssistant,defaultLimits} from '../src/ai-assistant.js';
import {emitDiagnostic,type Diagnostic} from '../src/ai-diagnostics.js';
import {UserError} from '../src/api.js';

const quota={rpm:15,rpd:500,tpm:250000,dailyLimit:10};
const limits={...defaultLimits,perMinute:1,perDay:5,globalPerDay:10};
const options:ProviderOptions={url:'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',key:'fixture-key',model:'gemini-3.5-flash-lite',profile:'gemini-free',timeoutMs:1000,maxTokens:512,retries:0,freeTierConfirmed:true,quota};
const value=(intent='HELP')=>({intent,merchant:null,amount:null,description:null,expiration:null,address:null});
const response=(content=JSON.stringify(value()),reason='stop')=>Response.json({choices:[{finish_reason:reason,message:{content,tool_calls:null}}],usage:{prompt_tokens:100,completion_tokens:512,completion_tokens_details:{reasoning_tokens:400}}});
const path=()=>join(mkdtempSync(join(tmpdir(),'agentpay-ai-')),'usage.sqlite');
const api={network:async()=>({name:'QIE Testnet' as const,chainId:1983 as const,currency:'QIE' as const})} as ConstructorParameters<typeof PaymentAssistant>[0];

test('historical bootstrap preserves eight requests and idempotently survives multiple reopenings',()=>{
 const p=path(),now=1000000000;assert.equal(initializeUsage(p,now-1000000,now-600000,()=>now).globalWireRemaining,8);
 for(let i=0;i<3;i++){const ledger=new AiUsageLedger(p,()=>now);ledger.seed('activation-probe',now-1000000);ledger.seed('ambiguous-acceptance',now-600000);assert.equal(ledger.status('fixture',limits,quota).globalWireRemaining,8);assert.equal(ledger.status('fixture',limits,quota).userDailyRemaining,4);ledger.close();}
 assert.throws(()=>initializeUsage(p,now-1000000,now-600000,()=>now));
});
test('wire reservations remain spent across crash/restart, including uncertain started attempts',()=>{
 const p=path();let now=1000000000;initializeUsage(p,now-1000000,now-600000,()=>now);let ledger=new AiUsageLedger(p,()=>now);
 const id=randomUUID();assert.ok(ledger.reserve(id,2000,quota).allowed);ledger.close();ledger=new AiUsageLedger(p,()=>now);
 assert.equal(ledger.status('fixture',limits,quota).globalWireRemaining,7);assert.equal(ledger.status('fixture',limits,quota).uncertainAttempts,3);
 assert.equal(ledger.reserve(randomUUID(),2000,quota).allowed,false);now+=60000;assert.ok(ledger.reserve(randomUUID(),2000,quota).allowed);ledger.close();
});
test('two independent database handles cannot consume the same minute capacity',()=>{
 const p=path(),now=1000000000;initializeUsage(p,now-1000000,now-600000,()=>now);const a=new AiUsageLedger(p,()=>now),b=new AiUsageLedger(p,()=>now);
 assert.ok(a.reserve(randomUUID(),2000,quota).allowed);assert.deepEqual(b.reserve(randomUUID(),2000,quota),{allowed:false,reason:'PROVIDER_MINUTE',retryAfter:60});a.close();b.close();
});
test('daily wire allowance cannot be recreated by reopening or clock rollback',()=>{
 const p=path();let now=1000000000;initializeUsage(p,now-1000000,now-600000,()=>now);let ledger=new AiUsageLedger(p,()=>now);
 for(let i=0;i<8;i++){assert.ok(ledger.reserve(randomUUID(),2000,quota).allowed);now+=60000;}
 ledger.close();ledger=new AiUsageLedger(p,()=>now);const exhausted=ledger.reserve(randomUUID(),2000,quota);assert.equal(exhausted.allowed,false);if(!exhausted.allowed)assert.equal(exhausted.reason,'PROVIDER_DAY');
 now-=86400000;assert.equal(ledger.reserve(randomUUID(),2000,quota).allowed,false);ledger.close();
});
test('usage status is read-only and original reservation timestamps expire normally',()=>{
 let now=1000000000;const ledger=new AiUsageLedger(':memory:',()=>now);ledger.seed('activation-probe',now-86400000+1);ledger.seed('ambiguous-acceptance',now-1000000);
 const before=ledger.db.prepare('SELECT total_changes() AS n').get()!.n;for(let i=0;i<5;i++)ledger.status('fixture',limits,quota);assert.equal(ledger.db.prepare('SELECT total_changes() AS n').get()!.n,before);
 assert.equal(ledger.status('fixture',limits,quota).globalWireRemaining,8);now+=2;assert.equal(ledger.status('fixture',limits,quota).globalWireRemaining,9);ledger.close();
});
test('user minute and daily limits persist, distinguish reasons and protect cross-chat identity',()=>{
 const p=path();let now=1000000000;initializeUsage(p,now-1000000,now-600000,()=>now);let ledger=new AiUsageLedger(p,()=>now);
 assert.ok(ledger.admit('same-user',limits).allowed);ledger.close();ledger=new AiUsageLedger(p,()=>now);now+=59000;
 assert.deepEqual(ledger.admit('same-user',limits),{allowed:false,reason:'USER_MINUTE',retryAfter:1});now+=1000;
 for(let i=0;i<3;i++){assert.ok(ledger.admit('same-user',limits).allowed);now+=60000;}
 const exhausted=ledger.admit('same-user',limits);assert.equal(exhausted.allowed,false);if(!exhausted.allowed)assert.equal(exhausted.reason,'USER_DAY');
 const dump=ledger.db.prepare('SELECT user_key FROM ai_admissions').all();assert.ok(!JSON.stringify(dump).includes('same-user'));ledger.close();
});
test('provider cooldown survives restart and cannot be reset through a different handle',()=>{
 const p=path(),now=1000000000;initializeUsage(p,now-1000000,now-600000,()=>now);let ledger=new AiUsageLedger(p,()=>now);ledger.cooldown();ledger.close();ledger=new AiUsageLedger(p,()=>now);
 assert.deepEqual(ledger.reserve(randomUUID(),1000,quota),{allowed:false,reason:'PROVIDER_COOLDOWN',retryAfter:86400});ledger.close();
});
test('missing, truncated, corrupt and unrelated databases fail closed without overwriting them',()=>{
 assert.throws(()=>new AiUsageLedger(path()));
 const empty=path();writeFileSync(empty,'');assert.throws(()=>new AiUsageLedger(empty));assert.equal(readFileSync(empty).length,0);
 const corrupt=path();writeFileSync(corrupt,'not a database');const bytes=readFileSync(corrupt);assert.throws(()=>new AiUsageLedger(corrupt));assert.deepEqual(readFileSync(corrupt),bytes);
 const unrelated=path(),db=new DatabaseSync(unrelated);db.exec('CREATE TABLE invoices(id TEXT PRIMARY KEY)');db.close();const before=readFileSync(unrelated);assert.throws(()=>new AiUsageLedger(unrelated));assert.deepEqual(readFileSync(unrelated),before);
});
test('damaged AI schemas and missing salt do not silently recreate usage counters',()=>{
 const p=path(),now=1000000000;initializeUsage(p,now-1000000,now-600000,()=>now);const db=new DatabaseSync(p);db.exec('DROP TABLE ai_attempts');db.close();assert.throws(()=>new AiUsageLedger(p));
});
test('specific provider failures emit sanitized stage codes, finish reasons and numeric usage',async()=>{
 const cases:[string,()=>Response][]=[['HTTP_ERROR',()=>new Response('sensitive provider body',{status:503})],['TRUNCATED',()=>response('{','length')],['ENVELOPE_INVALID',()=>new Response('not JSON')],['JSON_INVALID',()=>response('not JSON')],['SCHEMA_INVALID',()=>response('{"intent":"NETWORK"}')],['REFUSAL',()=>Response.json({choices:[{finish_reason:'stop',message:{refusal:'sensitive refusal'}}]})],['TOOLS_REJECTED',()=>Response.json({choices:[{finish_reason:'stop',message:{tool_calls:[{function:{name:'secret'}}]}}]})]];
 for(const [code,make]of cases){const events:Diagnostic[]=[];const provider=new OpenAiCompatibleProvider({...options,diagnostics:event=>events.push(event)},async()=>make());
  await assert.rejects(()=>provider.classify('Which network is this?',{}),e=>e instanceof AiUnavailable&&e.code===code);assert.equal(events.length,1);assert.equal(events[0]!.code,code);assert.equal(events[0]!.responseReceived,true);assert.ok(!JSON.stringify(events).includes('sensitive'));if(code==='TRUNCATED'){assert.equal(events[0]!.finishReason,'length');assert.equal(events[0]!.reasoningTokens,400);}
 }
});
test('timeout/transport outcomes are durable, counted once and never followed by automatic retry',async()=>{
 for(const timeout of [true,false]){const now=1000000000,ledger=new AiUsageLedger(':memory:',()=>now),events:Diagnostic[]=[];let calls=0;
  const p=new OpenAiCompatibleProvider({...options,timeoutMs:15,ledger,diagnostics:e=>events.push(e)},async(_url,init)=>{calls++;if(!timeout)throw Error('secret transport');return new Promise((_resolve,reject)=>{init?.signal?.addEventListener('abort',()=>reject(Error('aborted')),{once:true});});},()=>now);
  await assert.rejects(()=>p.classify('help',{}));assert.equal(calls,1);assert.equal(events[0]!.code,timeout?'TIMEOUT':'TRANSPORT');assert.equal(ledger.status('fixture',limits,quota).globalWireRemaining,9);assert.equal(ledger.db.prepare('SELECT state FROM ai_attempts').get()!.state,'ambiguous');ledger.close();
 }
});
test('late provider response cannot overwrite a timed-out attempt or emit a second diagnostic',async()=>{
 const ledger=new AiUsageLedger(':memory:'),events:Diagnostic[]=[];let finish!:(r:Response)=>void;
 const p=new OpenAiCompatibleProvider({...options,timeoutMs:15,ledger,diagnostics:e=>events.push(e)},async()=>new Promise(resolve=>{finish=resolve;}));await assert.rejects(()=>p.classify('help',{}));finish(response());await new Promise(r=>setTimeout(r,25));
 assert.equal(events.length,1);assert.equal(ledger.db.prepare('SELECT state FROM ai_attempts').get()!.state,'ambiguous');ledger.close();
});
test('rate-limited assistant makes no second provider call and reports the retry interval',async()=>{
 let now=1000000000,calls=0;const ledger=new AiUsageLedger(':memory:',()=>now);const assistant=new PaymentAssistant(api,{classify:async()=>{calls++;return value('UNKNOWN')as never;}},limits,()=>now,{ledger});
 await assistant.handle('fixture','chat-a',1,'hello');now+=59000;const text=await assistant.handle('fixture','chat-b',2,'invoice');assert.match(text,/60-second request limit/);assert.match(text,/1 seconds/);assert.equal(calls,1);ledger.close();
});
test('unknown intent and backend failure have distinct diagnostics without model data in logs',async()=>{
 for(const backend of [false,true]){const events:Diagnostic[]=[];const a=new PaymentAssistant(backend?{network:async()=>{throw new UserError('The QIE service is unavailable.');}}as never:api,{classify:async()=>value(backend?'GET_NETWORK_INFORMATION':'UNKNOWN')as never},limits,Date.now,{diagnostics:e=>events.push(e)});
  const text=await a.handle('fixture','fixture',1,'Which network is this?');assert.equal(events[0]!.code,backend?'BACKEND_ERROR':'UNKNOWN_INTENT');assert.match(text,backend?/QIE service/:/couldn't recognize/);
 }
});
test('diagnostic whitelist discards credentials, payloads, IDs and malicious metadata',()=>{
 let output='';emitDiagnostic(e=>{output=JSON.stringify(e);},{requestId:randomUUID(),stage:'secret-url' as never,code:'secret-provider-message' as never,elapsedMs:1,finishReason:'secret-finish' as never,reason:'secret-reason' as never,body:'secret body',apiKey:'secret credential',userId:'secret user'}as never);
 assert.ok(!output.includes('secret'));assert.ok(!output.includes('apiKey'));assert.doesNotThrow(()=>emitDiagnostic(()=>{throw Error('logger failed');},{requestId:randomUUID(),stage:'done',code:'OK',elapsedMs:1}));
});
test('usage command never calls the model and survives context clearing',async()=>{
 const ledger=new AiUsageLedger(':memory:');ledger.seed('activation-probe',Date.now()-600000);ledger.seed('ambiguous-acceptance',Date.now()-300000);let calls=0;
 const ai=new PaymentAssistant(api,{classify:async()=>{calls++;return value()as never;}},limits,Date.now,{ledger});assert.match(ai.usageStatus('fixture'),/remaining: 8/);ai.clear('fixture','fixture');assert.match(ai.usageStatus('fixture'),/remaining: 8/);assert.equal(calls,0);ledger.close();
});
test('ledger failure blocks the wire request with a specific diagnostic and no quota refund',async()=>{
 const ledger=new AiUsageLedger(':memory:'),events:Diagnostic[]=[];let calls=0;const p=new OpenAiCompatibleProvider({...options,ledger,diagnostics:e=>events.push(e)},async()=>{calls++;return response();});ledger.close();
 await assert.rejects(()=>p.classify('help',{}),e=>e instanceof AiUnavailable&&e.code==='LEDGER_UNAVAILABLE');assert.equal(calls,0);assert.equal(events[0]!.wireAttempted,false);
});
test('lost outcome write never causes a second HTTP request or an uncounted attempt',async()=>{
 const ledger=new AiUsageLedger(':memory:'),events:Diagnostic[]=[];let calls=0;ledger.finish=()=>{throw Error('sensitive database detail');};
 const p=new OpenAiCompatibleProvider({...options,ledger,diagnostics:e=>events.push(e)},async()=>{calls++;return response();});await assert.rejects(()=>p.classify('help',{}),e=>e instanceof AiUnavailable&&e.code==='LEDGER_UNAVAILABLE');
 assert.equal(calls,1);assert.equal(ledger.status('fixture',limits,quota).globalWireRemaining,9);assert.equal(events[0]!.code,'LEDGER_UNAVAILABLE');assert.ok(!JSON.stringify(events).includes('sensitive'));ledger.close();
});
test('crossing a displayed calendar minute does not bypass the full sixty-second user window',()=>{
 let now=60000*100+59000;const ledger=new AiUsageLedger(':memory:',()=>now);assert.ok(ledger.admit('fixture',limits).allowed);now+=1000;
 assert.deepEqual(ledger.admit('fixture',limits),{allowed:false,reason:'USER_MINUTE',retryAfter:59});ledger.close();
});
test('UTC day rollover does not release the rolling provider budget early',()=>{
 let now=86400000*100+86400000-1000;const ledger=new AiUsageLedger(':memory:',()=>now);ledger.seed('activation-probe',now-1000000);ledger.seed('ambiguous-acceptance',now-600000);
 assert.equal(ledger.status('fixture',limits,quota).globalWireRemaining,8);now+=1001;assert.equal(ledger.status('fixture',limits,quota).globalWireRemaining,8);assert.equal(ledger.status('fixture',limits,quota).userDailyRemaining,5);ledger.close();
});
test('wire payload keeps the approved timeout/token policy and no paid fallback fields',async()=>{
 const p=new OpenAiCompatibleProvider(options,async(url,init)=>{const body=JSON.parse(String(init?.body));assert.equal(String(url),options.url);assert.equal(body.max_completion_tokens,512);assert.equal(body.model,'gemini-3.5-flash-lite');assert.equal(body.reasoning_effort,undefined);assert.equal(body.tools,undefined);return response();});await p.classify('help',{});assert.equal(options.timeoutMs,1000); // fixture deadline; production default remains 8000
});
