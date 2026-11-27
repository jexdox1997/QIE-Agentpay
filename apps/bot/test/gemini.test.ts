import assert from 'node:assert/strict';
import {test} from 'node:test';
import {loadConfig} from '../src/config.js';
import {OpenAiCompatibleProvider,AiQuotaUnavailable,intentSchema,type ProviderOptions} from '../src/ai-provider.js';
import {GeminiFreeBudget,geminiEndpoint,geminiModel} from '../src/gemini-free.js';
import {PaymentAssistant} from '../src/ai-assistant.js';
import {ApiClient} from '../src/api.js';
import {sensitive} from '../src/ai-safety.js';
const quota={rpm:1,rpd:10,tpm:32768,dailyLimit:10};
const options:ProviderOptions={profile:'gemini-free',url:geminiEndpoint,model:geminiModel,key:'fixture-key',timeoutMs:1000,maxTokens:512,retries:0,freeTierConfirmed:true,quota};
const intent={intent:'HELP',merchant:null,amount:null,description:null,expiration:null,address:null};
const response=(tool_calls:unknown=null,content:unknown=intent)=>Response.json({id:'fixture',object:'chat.completion',model:geminiModel,choices:[{index:0,finish_reason:'stop',message:{role:'assistant',content:JSON.stringify(content),tool_calls}}]});
const env={TELEGRAM_BOT_TOKEN:'123:fixture',AI_PROVIDER:'gemini-free'};
test('Gemini free profile defaults disabled with pinned model and conservative limits',()=>{
 const c=loadConfig(env);assert.equal(c.AI_ENABLED,'false');assert.equal(c.AI_MODEL,geminiModel);assert.equal(c.AI_PROVIDER_URL,geminiEndpoint);
 assert.equal(c.AI_USER_PER_MINUTE,1);assert.equal(c.AI_USER_PER_DAY,5);assert.equal(c.AI_GLOBAL_PER_DAY,10);assert.equal(c.AI_GEMINI_FREE_TIER_CONFIRMED,'false');
});
test('Gemini activation requires manual free-project and active-quota attestation',()=>{
 const enabled={...env,AI_ENABLED:'true',AI_API_KEY:'fixture-key'};assert.throws(()=>loadConfig(enabled));
 assert.throws(()=>loadConfig({...enabled,AI_GEMINI_FREE_TIER_CONFIRMED:'true'}));
 const ready={...enabled,AI_GEMINI_FREE_TIER_CONFIRMED:'true',AI_GEMINI_QUOTA_RPM:'1',AI_GEMINI_QUOTA_RPD:'10',AI_GEMINI_QUOTA_TPM:'32768'};
 assert.equal(loadConfig(ready).AI_ENABLED,'true');assert.throws(()=>loadConfig({...ready,AI_GEMINI_QUOTA_RPD:'9'}));assert.throws(()=>loadConfig({...ready,AI_GEMINI_QUOTA_TPM:'32000'}));
});
test('Gemini profile rejects alternate models/URLs/retries and larger request caps',()=>{
 for(const patch of [{AI_MODEL:'gemini-2.5-pro'},{AI_PROVIDER_URL:'https://api.openai.com/v1/chat/completions'},{AI_MAX_RETRIES:'1'},{AI_USER_PER_MINUTE:'2'},{AI_USER_PER_DAY:'6'},{AI_GLOBAL_PER_DAY:'11'},{AI_MAX_OUTPUT_TOKENS:'513'}])assert.throws(()=>loadConfig({...env,...patch}));
 assert.throws(()=>loadConfig({TELEGRAM_BOT_TOKEN:'123:fixture',AI_PROVIDER_URL:geminiEndpoint}));
});
test('Gemini wire format uses bearer auth, strict output, disabled thinking and no unsupported store field/tools',async()=>{
 for(const toolCalls of [null,[]]){
  const provider=new OpenAiCompatibleProvider(options,async(url,init)=>{
   assert.equal(String(url),geminiEndpoint);assert.equal((init?.headers as Record<string,string>).authorization,'Bearer fixture-key');assert.equal(init?.redirect,'error');
   const body=JSON.parse(String(init?.body));assert.equal(body.model,geminiModel);assert.equal(body.reasoning_effort,'none');assert.equal(body.store,undefined);assert.equal(body.max_completion_tokens,512);assert.equal(body.response_format.type,'json_schema');assert.equal(body.response_format.json_schema.strict,true);assert.equal(body.tools,undefined);assert.equal(body.extra_body,undefined);return response(toolCalls);
  });assert.deepEqual(await provider.classify('help',{}),intent);
 }
});
test('Gemini actual tool calls, extra fields, long fields and safety refusals still fail closed',async()=>{
 for(const value of [()=>response([{type:'function',function:{name:'sendTransaction'}}]),()=>response(null,{...intent,send:true}),()=>response(null,{...intent,description:'x'.repeat(241)}),()=>Response.json({choices:[{finish_reason:'content_filter',message:{content:null}}]})]){
  const p=new OpenAiCompatibleProvider(options,async()=>value());await assert.rejects(()=>p.classify('help',{}));
 }
 assert.equal(intentSchema.safeParse(intent).success,true);
});
test('new-project free model requires explicit selection and never receives unsupported thinking-off',async()=>{
 const c=loadConfig({...env,AI_MODEL:'gemini-3.5-flash-lite'});assert.equal(c.AI_MODEL,'gemini-3.5-flash-lite');
 const p=new OpenAiCompatibleProvider({...options,model:c.AI_MODEL!},async(_url,init)=>{const body=JSON.parse(String(init?.body));assert.equal(body.model,'gemini-3.5-flash-lite');assert.equal(body.reasoning_effort,undefined);assert.equal(body.max_completion_tokens,512);return response();});assert.deepEqual(await p.classify('help',{}),intent);
});
test('Gemini rolling minute and 24-hour caps count wire attempts across users without boundary bursts',()=>{
 let now=0;const budget=new GeminiFreeBudget(quota,()=>now);assert.equal(budget.reserve(100,512),true);assert.equal(budget.reserve(100,512),false);
 now=59999;assert.equal(budget.reserve(100,512),false);now=60000;assert.equal(budget.reserve(100,512),true);
 for(let i=2;i<10;i++){now=i*60000;assert.equal(budget.reserve(100,512),true);}now=3600000;assert.equal(budget.reserve(100,512),false);now=86400000;assert.equal(budget.reserve(100,512),true);
});
test('Gemini conservative token budget and clock rollback fail closed',()=>{
 let now=100000;const budget=new GeminiFreeBudget(quota,()=>now);assert.equal(budget.reserve(20000,512),false);assert.equal(budget.reserve(100,512),true);now=0;assert.equal(budget.reserve(100,512),false);
});
test('activation probe seed leaves nine requests and expires at its original 24-hour boundary',()=>{
 let now=100000;const budget=new GeminiFreeBudget({...quota,priorRequestAt:100000},()=>now);
 assert.equal(budget.reserve(100,512),false);
 for(let i=1;i<=9;i++){now=100000+i*60000;assert.equal(budget.reserve(100,512),true);}
 now=100000+600000;assert.equal(budget.reserve(100,512),false);
 now=100000+86400000;assert.equal(budget.reserve(100,512),true);
});
test('expired probe seeds are ignored and future/invalid timestamps fail closed',()=>{
 const expired=new GeminiFreeBudget({...quota,priorRequestAt:1},()=>86400002);assert.equal(expired.reserve(100,512),true);
 for(const priorRequestAt of [NaN,-1,101])assert.throws(()=>new GeminiFreeBudget({...quota,priorRequestAt},()=>100));
});
test('Gemini 429 opens a 24-hour circuit without retrying or switching providers',async()=>{
 let calls=0,now=0;const p=new OpenAiCompatibleProvider(options,async()=>{calls++;return Response.json({error:{message:'sensitive upstream',status:'RESOURCE_EXHAUSTED'}},{status:429});},()=>now);
 await assert.rejects(()=>p.classify('help',{}),AiQuotaUnavailable);now=60001;await assert.rejects(()=>p.classify('help',{}),AiQuotaUnavailable);assert.equal(calls,1);
 now=86400001;await assert.rejects(()=>p.classify('help',{}),AiQuotaUnavailable);assert.equal(calls,2);
});
test('Gemini 401/403/404/503 fail once without paid fallback and count against the wire cap',async()=>{
 for(const status of [401,403,404,503]){let calls=0;const p=new OpenAiCompatibleProvider(options,async()=>{calls++;return new Response('upstream',{status});});await assert.rejects(()=>p.classify('help',{}));await assert.rejects(()=>p.classify('help',{}),AiQuotaUnavailable);assert.equal(calls,1);}
});
test('Gemini cannot be selected through the generic profile or bypass direct-constructor restrictions',()=>{
 for(const patch of [{profile:'openai-compatible' as const},{model:'gemini-2.5-pro'},{freeTierConfirmed:false},{retries:1},{url:'https://proxy.example.com/chat/completions'},{quota:{...quota,dailyLimit:11}}])assert.throws(()=>new OpenAiCompatibleProvider({...options,...patch}));
});
test('Gemini keys in chat are rejected before model forwarding',async()=>{
 const text='AIza'+'x'.repeat(35);assert.equal(sensitive(text),true);let calls=0;
 const ai=new PaymentAssistant(new ApiClient('https://api.example.com'),{classify:async()=>{calls++;return intent as ReturnType<typeof intentSchema.parse>;}});
 assert.match(await ai.handle('1','1',1,text),/Sensitive-looking/);assert.equal(calls,0);
});
test('Gemini quota failures offer deterministic commands without exposing upstream details',async()=>{
 const p=new OpenAiCompatibleProvider(options,async()=>new Response('',{status:429}));const ai=new PaymentAssistant(new ApiClient('https://api.example.com'),p);
 const result=await ai.handle('1','1',1,'help');assert.match(result,/Free AI quota is unavailable/);assert.match(result,/\/network/);assert.ok(!result.includes('RESOURCE_EXHAUSTED'));
});
