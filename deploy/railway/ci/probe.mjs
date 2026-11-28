import assert from 'node:assert/strict';import {readFileSync,writeFileSync,renameSync,lstatSync,readdirSync} from 'node:fs';import {DatabaseSync} from 'node:sqlite';import {createHash,randomUUID} from 'node:crypto';
import {paidId,preparedId,merchant} from './model.mjs';
if(process.env.QIE_CI_ISOLATED!=='true')throw Error('CI only.');
const [operation]=process.argv.slice(2);
const headers={host:'ci.example.com','x-forwarded-proto':'https'};
const request=async(path,options={})=>{const r=await fetch('http://127.0.0.1:8080'+path,{...options,headers:{...headers,...options.headers},signal:AbortSignal.timeout(26000),redirect:'manual'});let body;try{body=await r.json();}catch{}return{status:r.status,body};};
function control(data){writeFileSync('/data/ci-control.tmp',JSON.stringify(data),{mode:0o666});renameSync('/data/ci-control.tmp','/data/ci-control.json');}
function snapshot(){const result={};for(const [file,tables]of [['invoices-mainnet.sqlite',['invoices','notifications','notification_outbox','delivery_attempts','invoice_security']],['ai-usage.sqlite',['ai_meta','ai_admissions','ai_attempts']]]){const db=new DatabaseSync('/data/'+file,{readOnly:true});try{assert.equal(Object.values(db.prepare('PRAGMA integrity_check').get())[0],'ok');const hash=createHash('sha256');for(const table of tables)hash.update(JSON.stringify(db.prepare('SELECT * FROM '+table+' ORDER BY 1').all()));result[file]=hash.digest('hex');}finally{db.close();}}return result;}
if(operation==='ready'){assert.equal((await request('/ready')).status,200);}
else if(operation==='maintenance'){
 const r=await fetch('http://127.0.0.1:8080/health',{headers:{host:'healthcheck.railway.app'}});assert.equal(r.status,200);assert.equal((await r.json()).status,'maintenance');
 assert.equal((await request('/ready')).status,503);assert.equal((await request('/wallet/')).status,503);assert.equal((await request('/internal/notifications')).status,404);
 assert.equal(readdirSync('/proc').filter(n=>/^\d+$/.test(n)).filter(n=>{try{return /apps\/(?:api|bot)\/dist\//.test(readFileSync('/proc/'+n+'/cmdline','utf8'));}catch{return false;}}).length,0);
}
else if(operation==='isolation'){
 for(const host of ['api.telegram.org','generativelanguage.googleapis.com','rpc1mainnet.qie.digital','rpc5mainnet.qie.digital'])await assert.rejects(()=>fetch('https://'+host+'/',{signal:AbortSignal.timeout(1000)}));
 console.log(JSON.stringify({externalNetworkingBlocked:true}));
}
else if(operation==='smoke'){
 assert.equal((await request('/health')).status,200);assert.equal((await request('/ready')).status,200);
 const wallet=await fetch('http://127.0.0.1:8080/wallet/',{headers});assert.equal(wallet.status,200);assert.match(await wallet.text(),/QIE/);
 assert.equal((await request('/api/network')).body.chainId,1990);
 const paid=(await request('/api/invoices/'+paidId+'/status')).body;assert.equal(paid.status,'paid');assert.equal(paid.confirmed,true);assert.ok(paid.payment?.transactionHash);
 assert.equal((await request('/api/invoices/'+preparedId+'/status')).body.status,'prepared');
 for(const path of ['/internal/notifications','/.env','/data/invoices-mainnet.sqlite','/.checkpoint/state','/unknown','/wallet/%2e%2e/internal'])assert.equal((await request(path)).status,404,path);
 assert.equal((await request('/health',{headers:{host:'evil.example.com'}})).status,400);
 assert.equal((await request('/api/network',{headers:{'x-forwarded-proto':'http'}})).status,400);
 assert.equal((await request('/api/invoices/prepare',{method:'POST',headers:{origin:'https://evil.example.com','content-type':'application/json'},body:'{}'})).status,403);
 assert.equal((await request('/internal/notifications',{headers:{authorization:'Bearer '+'ci'.repeat(16)}})).status,404);
 for(const name of ['invoices-mainnet.sqlite','ai-usage.sqlite']){const st=lstatSync('/data/'+name);assert.equal(st.uid,1000);assert.equal(st.mode&0o777,0o600);}
 assert.equal(lstatSync('/data').uid,1000);assert.equal(lstatSync('/data').mode&0o777,0o700);
 const children=readdirSync('/proc').filter(n=>/^\d+$/.test(n)).flatMap(pid=>{try{const s=readFileSync('/proc/'+pid+'/status','utf8');if(!s.includes('PPid:\t1\n'))return[];return[readFileSync('/proc/'+pid+'/cmdline','utf8')];}catch{return[];}});
 assert.equal(children.filter(c=>c.includes('mainnet-server.js')).length,1);assert.equal(children.filter(c=>c.includes('railway-main.js')).length,1);
 console.log(JSON.stringify({smoke:true,permissions:true,singleton:true}));
}
else if(operation==='snapshot')console.log(JSON.stringify(snapshot()));
else if(operation==='workload'){
 control({phase:'idle'});await new Promise(r=>setTimeout(r,10000));control({phase:'workload',telegramWorkload:true});
 const run=async(index)=>{for(let i=0;i<12;i++){const path=i%3===0?'/api/wallet/'+merchant+'/balance':i%3===1?'/api/invoices/'+paidId+'/status':'/api/invoices/'+preparedId+'/status';const r=await request(path);assert.equal(r.status,200,'bounded synthetic read '+index+':'+i);}};
 await Promise.all([run(0),run(1),run(2),run(3)]);
 for(let i=0;i<6;i++){const r=await request('/api/invoices/'+preparedId+'/estimate',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({kind:'create',from:merchant})});assert.equal(r.status,200,'fee preview');}
 await new Promise(r=>setTimeout(r,7000));
 const db=new DatabaseSync('/data/invoices-mainnet.sqlite',{readOnly:true});try{assert.equal(db.prepare("SELECT count(*) AS n FROM worker_leases WHERE name='telegram-poller' AND expires>?").get(Date.now()).n,1);}finally{db.close();}
 const audits=readdirSync('/data').filter(n=>/^ci-audit-main-\d+\.jsonl$/.test(n)).flatMap(n=>readFileSync('/data/'+n,'utf8').trim().split('\n').map(line=>JSON.parse(line)));
 assert.ok(audits.some(a=>a.kind==='message'&&a.method==='deterministic'));assert.ok(!audits.some(a=>a.kind==='message'&&a.method==='payment'));assert.ok(!audits.some(a=>a.kind==='denied-fetch'));control({phase:'recovery'});console.log(JSON.stringify({syntheticReads:48,feePreviews:6,telegramDeterministic:true,duplicatePaymentAlerts:0}));
}
else if(operation==='stale'){
 const db=new DatabaseSync('/data/invoices-mainnet.sqlite');try{db.prepare("INSERT OR REPLACE INTO worker_leases VALUES ('telegram-poller',?,?)").run(randomUUID(),Date.now()+120000);}finally{db.close();}control({phase:'startup'});
}
else if(operation==='kill-worker'){
 const pids=readdirSync('/proc').filter(n=>/^\d+$/.test(n));const pid=pids.find(n=>{try{return readFileSync('/proc/'+n+'/cmdline','utf8').includes('apps/bot/dist/railway-main.js');}catch{return false;}});assert.ok(pid);process.kill(Number(pid),'SIGKILL');
}
else if(operation==='metrics'){const m=JSON.parse(readFileSync('/data/ci-metrics-main.json','utf8'));assert.equal(m.memoryMax,512*1024*1024);const [quota,period]=m.cpuMax.split(' ').map(Number);assert.equal(quota,period);assert.equal(m.oom,0);assert.equal(m.oomKill,0);assert.ok(m.peakBytes<448*1024*1024,'peak must retain 64 MiB safety margin');assert.ok(m.phases.startup?.count>0);assert.ok(m.phases.idle?.count>=20);assert.ok(m.phases.workload?.count>0);assert.ok(m.phases.idle.totalBytes/m.phases.idle.count<320*1024*1024,'idle memory budget');console.log(JSON.stringify(m));}
else if(operation==='waiting'){
 assert.equal((await request('/ready')).status,503);
 const r=await fetch('http://127.0.0.1:3001/ready');assert.equal(r.status,200);
 const prefix='ci-audit-'+(process.env.QIE_CI_LABEL??'main')+'-';
 const audits=readdirSync('/data').filter(n=>n.startsWith(prefix)).flatMap(n=>readFileSync('/data/'+n,'utf8').trim().split('\n').map(line=>JSON.parse(line)));
 assert.ok(!audits.some(a=>a.kind==='telegram'&&a.method==='getUpdates'));
 console.log(JSON.stringify({leaseWaiting:true,noPolling:true}));
}
else if(operation==='lease-clear'){const db=new DatabaseSync('/data/invoices-mainnet.sqlite',{readOnly:true});try{assert.equal(db.prepare("SELECT count(*) AS n FROM worker_leases WHERE name='telegram-poller'").get().n,0);}finally{db.close();}}
else if(operation==='resources'){const m=JSON.parse(readFileSync('/data/ci-metrics-'+(process.env.QIE_CI_LABEL??'main')+'.json','utf8'));assert.equal(m.memoryMax,536870912);assert.equal(m.swapMax,0);assert.equal(m.oom,0);assert.equal(m.oomKill,0);assert.ok(m.peakBytes<448*1024*1024);console.log(JSON.stringify(m));}
else throw Error('Unknown CI operation.');
