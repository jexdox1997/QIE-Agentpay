// Mounted by CI only; excluded from the image. No production test-mode switch.
import {readFileSync,writeFileSync,appendFileSync,existsSync} from 'node:fs';import {createRequire} from 'node:module';import {setTimeout as delay} from 'node:timers/promises';
import {ethers} from './paths.mjs';import {mockChain} from './model.mjs';
if(process.env.QIE_CI_ISOLATED!=='true'||!existsSync('/ci/runtime.json'))throw Error('Isolated CI mount required.');
const manifest=JSON.parse(readFileSync('/app/apps/contracts/deployments/mainnet.json','utf8'));
const {contractAbi}=await import('/app/apps/api/dist/invoices/abi.js');
const {runtime}=JSON.parse(readFileSync('/ci/runtime.json','utf8'));
if(ethers.keccak256(runtime)!==manifest.runtimeHash)throw Error('Fixture bytecode does not match production.');
const chain=mockChain({manifest,runtime,iface:new ethers.Interface(contractAbi)});
const label=process.env.QIE_CI_LABEL??'main';if(!/^[a-z]+$/.test(label))throw Error('Invalid CI label.');
const audit=(kind,method)=>appendFileSync('/data/ci-audit-'+label+'-'+process.pid+'.jsonl',JSON.stringify({kind,method,pid:process.pid,at:Date.now()})+'\n',{mode:0o600});
ethers.FetchRequest.registerGetUrl(async request=>{
 const u=new URL(request.url);if(!['https://rpc1mainnet.qie.digital/','https://rpc5mainnet.qie.digital/'].includes(u.href))throw Error('CI transport denied.');
 const input=JSON.parse(Buffer.from(request.body).toString());
 const one=q=>{audit('rpc',q.method);return{jsonrpc:'2.0',id:q.id,result:chain.rpc(q.method,q.params)};};
 return{statusCode:200,statusMessage:'OK',headers:{'content-type':'application/json'},body:Buffer.from(JSON.stringify(Array.isArray(input)?input.map(one):one(input)))};
});
const nativeFetch=globalThis.fetch;
globalThis.fetch=async(input,options)=>{const url=new URL(typeof input==='string'||input instanceof URL?input:input.url);
 if(url.origin==='http://127.0.0.1:3001')return nativeFetch(input,options);
 audit('denied-fetch',url.hostname);throw Error('External fetch forbidden by isolated CI.');
};
const require=createRequire('/app/apps/bot/package.json');const {Telegram}=require('telegraf');let updateId=0;
Telegram.prototype.callApi=async function(method,payload={},options={}){
 audit('telegram',method);
 if(method==='getMe')return{id:123,is_bot:true,first_name:'CI',username:'qie_ci_bot'};
 if(method==='deleteWebhook')return true;
 if(method==='getWebhookInfo')return{url:'',pending_update_count:0};
 if(method==='getUpdates'){
  // Avoid turning the synthetic long poll into a rate-limit-amplifying tight loop.
  await delay(2000,undefined,options.signal?{signal:options.signal}:{});
  const control=JSON.parse(readFileSync('/data/ci-control.json','utf8'));
  if(control.telegramWorkload&&updateId<5){const text=['/help','/network','/ai_usage','/balance 0x1000000000000000000000000000000000000001','/help'][updateId++];return[{update_id:updateId,message:{message_id:updateId,date:Math.floor(Date.now()/1000),chat:{id:123,type:'private'},from:{id:123,is_bot:false,first_name:'Synthetic'},text,entities:[{type:'bot_command',offset:0,length:text.split(' ')[0].length}]}}];}
  return[];
 }
 if(method==='sendMessage'){audit('message',String(payload.text).includes('Verified QIE payment')?'payment':'deterministic');return{message_id:100+updateId,date:Math.floor(Date.now()/1000),chat:{id:123,type:'private'},text:'Synthetic acknowledgement'};}
 throw Error('Telegram method not supported in CI.');
};
if(process.argv[1]?.endsWith('/start.mjs')){
 const samples={phases:{},peakBytes:0,oom:0,oomKill:0,memoryMax:0,swapMax:0,cpuMax:''};
 setInterval(()=>{try{
  const phase=JSON.parse(readFileSync('/data/ci-control.json','utf8')).phase;
  const current=Number(readFileSync('/sys/fs/cgroup/memory.current','utf8'));
  const events=Object.fromEntries(readFileSync('/sys/fs/cgroup/memory.events','utf8').trim().split('\n').map(l=>l.split(' ')));
  samples.peakBytes=Number(readFileSync('/sys/fs/cgroup/memory.peak','utf8'));samples.memoryMax=Number(readFileSync('/sys/fs/cgroup/memory.max','utf8'));samples.swapMax=Number(readFileSync('/sys/fs/cgroup/memory.swap.max','utf8'));samples.cpuMax=readFileSync('/sys/fs/cgroup/cpu.max','utf8').trim();samples.oom=Number(events.oom);samples.oomKill=Number(events.oom_kill);
  const prior=samples.phases[phase]??{count:0,totalBytes:0,peakBytes:0};prior.count++;prior.totalBytes+=current;prior.peakBytes=Math.max(prior.peakBytes,current);samples.phases[phase]=prior;
  writeFileSync('/data/ci-metrics-'+label+'.json',JSON.stringify(samples),{mode:0o600});
 }catch{ /* Controller requires valid samples; missing instrumentation fails acceptance. */ }},250).unref();
}
