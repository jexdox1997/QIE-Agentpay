// GitHub-hosted Linux orchestrator. Never reads host application envs or databases.
import assert from 'node:assert/strict';import {execFileSync,spawnSync} from 'node:child_process';import {mkdirSync,writeFileSync,appendFileSync} from 'node:fs';import {resolve} from 'node:path';
import {randomUUID} from 'node:crypto';
import {commandFailure,sanitizeFailure} from './failure.mjs';
if(process.platform!=='linux')throw Error('Linux Docker runner required.');
const image='qie-railway-ci:local',prefix='qie-ci-'+randomUUID(),volume=prefix+'-data',ci=resolve('deploy/railway/ci'),results={image,commit:process.env.GITHUB_SHA??'local',imageId:null,checks:[],metrics:null,memoryMiB:null,resources:[]};const names=[];
const docker=(...args)=>execFileSync('docker',args,{encoding:'utf8',timeout:240000,maxBuffer:4*1024*1024}).trim();
const pause=ms=>new Promise(r=>setTimeout(r,ms));
const common=['--network','none','--memory','512m','--memory-swap','512m','--cpus','1','--pids-limit','128','--mount','type=volume,source='+volume+',target=/data','--mount','type=bind,source='+ci+',target=/ci,readonly','-e','QIE_CI_ISOLATED=true'];
function probe(name,op){try{return docker('exec','-e','NODE_OPTIONS=',name,'node','/ci/probe.mjs',op);}catch(error){const failure=new Error('Container probe failed.');failure.detail=commandFailure(error,op);throw failure;}}
function helper(op){return docker('run','--rm',...common,'--entrypoint','node',image,'/ci/probe.mjs',op);}
function start(label){const name=prefix+'-'+label;names.push(name);docker('run','-d','--name',name,...common,
 '-e','QIE_CI_LABEL='+label,'-e','NODE_OPTIONS=--import=/ci/preload.mjs','-e','PORT=8080','-e','PUBLIC_WEB_ORIGIN=https://ci.example.com',
 '-e','RAILWAY_MAINTENANCE=false','-e','RAILWAY_POLLING_ENABLED=true','-e','RAILWAY_HANDOVER_CONFIRMED=true','-e','QIE_MAINNET_RUNTIME_ENABLED=true',
 '-e','TELEGRAM_BOT_TOKEN=123:ci','-e','BOT_API_TOKEN='+'ci'.repeat(16),'-e','AI_ENABLED=true','-e','AI_PROVIDER=gemini-free','-e','AI_API_KEY=ci-synthetic-key',
 '-e','AI_MODEL=gemini-3.5-flash-lite','-e','AI_GEMINI_FREE_TIER_CONFIRMED=true','-e','AI_GEMINI_QUOTA_RPM=15','-e','AI_GEMINI_QUOTA_RPD=500','-e','AI_GEMINI_QUOTA_TPM=250000',image);return name;}
async function ready(name,timeout=60000){const end=Date.now()+timeout;let last;while(Date.now()<end){const state=JSON.parse(docker('inspect','--format','{{json .State}}',name));assert.ok(state.Running,'container exited before readiness');try{probe(name,'ready');return;}catch(error){last=error;}await pause(1000);}throw last??Error('Readiness deadline exceeded.');}
function stopped(name,expected){const state=JSON.parse(docker('inspect','--format','{{json .State}}',name));assert.equal(state.Running,false);assert.equal(state.OOMKilled,false);assert.equal(state.ExitCode,expected);}
async function failureExit(name){for(let i=0;i<45;i++){const state=JSON.parse(docker('inspect','--format','{{json .State}}',name));if(!state.Running){stopped(name,1);return;}await pause(1000);}throw Error('Failed container left running.');}
try{
 results.imageId=docker('image','inspect','--format','{{.Id}}',image);
 docker('volume','create',volume);
 docker('run','--rm',...common,'--entrypoint','node',image,'/ci/seed.mjs');
 docker('run','--rm','--network','none','--memory','512m','--memory-swap','512m','--cpus','1','--entrypoint','node',image,'-e',"const f=require('fs');if(f.existsSync('/app/deploy/railway/ci')||f.existsSync('/app/.env'))process.exit(1)");
 const noMountName=prefix+'-nomount';names.push(noMountName);const noMount=spawnSync('docker',['run','--rm','--name',noMountName,'--network','none','--memory','512m','--memory-swap','512m','--cpus','1','-e','PORT=8080','-e','PUBLIC_WEB_ORIGIN=https://ci.example.com',image],{timeout:45000,encoding:'utf8'});assert.equal(noMount.status,1,'missing volume must block startup');results.checks.push('missing-volume-fails-closed');
 const maintenance=prefix+'-maintenance';names.push(maintenance);docker('run','-d','--name',maintenance,...common,'-e','PORT=8080','-e','PUBLIC_WEB_ORIGIN=https://ci.example.com',image);await pause(3000);probe(maintenance,'maintenance');docker('stop','--time','45',maintenance);stopped(maintenance,0);results.checks.push('default-maintenance-no-worker');
 let main=start('main');await ready(main);const config=JSON.parse(docker('inspect','--format','{{json .HostConfig}}',main));assert.equal(config.NetworkMode,'none');assert.equal(config.Memory,536870912);assert.equal(config.MemorySwap,536870912);assert.equal(config.NanoCpus,1000000000);assert.equal(Object.keys(config.PortBindings??{}).length,0);
 probe(main,'isolation');probe(main,'smoke');results.checks.push('active-smoke-permissions-routes-singleton-network-isolation');
 probe(main,'workload');results.metrics=JSON.parse(probe(main,'metrics'));const m=results.metrics;results.memoryMiB={startupPeak:m.phases.startup.peakBytes/1048576,idleMean:m.phases.idle.totalBytes/m.phases.idle.count/1048576,workloadPeak:m.phases.workload.peakBytes/1048576,kernelPeak:m.peakBytes/1048576};results.checks.push('synthetic-workload-memory-no-oom');
 const baseline=JSON.parse(probe(main,'snapshot'));
 const contender=start('contender');await pause(7000);probe(contender,'waiting');results.resources.push(JSON.parse(probe(contender,'resources')));const before=Date.now();docker('stop','--time','45',contender);assert.ok(Date.now()-before<37000);stopped(contender,0);probe(main,'ready');results.checks.push('concurrent-startup-and-cancelled-acquisition');
 const drainStart=Date.now();docker('stop','--time','45',main);assert.ok(Date.now()-drainStart<37000);stopped(main,0);helper('lease-clear');assert.deepEqual(JSON.parse(helper('snapshot')),baseline);docker('rm',main);results.checks.push('graceful-drain-records-preserved');
 helper('stale');const staleAt=Date.now();main=start('recovery');await pause(7000);probe(main,'waiting');await ready(main,170000);assert.ok(Date.now()-staleAt>=100000,'stale lease was bypassed');assert.deepEqual(JSON.parse(probe(main,'snapshot')),baseline);results.resources.push(JSON.parse(probe(main,'resources')));results.checks.push('real-120-second-stale-lease-expiry');
 probe(main,'kill-worker');await failureExit(main);assert.deepEqual(JSON.parse(helper('snapshot')),baseline);results.checks.push('unexpected-worker-exit-stops-container');
 // The killed worker cannot release its lease: restart must wait, never reset it.
 const restartAt=Date.now();docker('start',main);await ready(main,180000);assert.ok(Date.now()-restartAt>=90000,'crash lease was bypassed');probe(main,'smoke');assert.deepEqual(JSON.parse(probe(main,'snapshot')),baseline);results.resources.push(JSON.parse(probe(main,'resources')));results.checks.push('crash-restart-preserves-records-and-leases');
 docker('stop','--time','45',main);stopped(main,0);docker('rm',main);main=start('recreated');await ready(main);probe(main,'smoke');assert.deepEqual(JSON.parse(probe(main,'snapshot')),baseline);results.checks.push('container-recreation-persistence');
 results.resources.push(JSON.parse(probe(main,'resources')));docker('stop','--time','45',main);stopped(main,0);helper('lease-clear');
 results.passed=true;
}catch(error){results.passed=false;results.failure=error.detail?sanitizeFailure(error.detail):commandFailure(error,'orchestrator');throw Error('Isolated acceptance failed: '+JSON.stringify(results.failure));}
finally{
 mkdirSync('.ci-results',{recursive:true});writeFileSync('.ci-results/railway-linux.json',JSON.stringify(results,null,2)+'\n');
 if(process.env.GITHUB_STEP_SUMMARY)appendFileSync(process.env.GITHUB_STEP_SUMMARY,'## Railway isolated container validation\n\n'+(results.passed?'PASS':'FAIL')+' — '+results.checks.length+' scenarios completed.\n\n```json\n'+JSON.stringify({failure:results.failure??'none',metrics:results.metrics??'not_reached'},null,2)+'\n```\n');
 for(const name of names)try{docker('rm','-f',name);}catch{}
 try{docker('volume','rm',volume);}catch{}
}
