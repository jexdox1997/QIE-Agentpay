import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mkdtempSync,existsSync,readFileSync,writeFileSync,statSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import request from 'supertest';
import {cloudApiEnvironment,verifyPersistentMount} from '../src/cloud-profile.js';
import {ReadinessProbe} from '../src/readiness.js';
import {backupDatabase,restoreDatabase,verifyBackup,inspectDatabase} from '../src/storage.js';
import {InvoiceStore,type PreparedInvoice} from '../src/invoices/store.js';
import {InvoiceService} from '../src/invoices/service.js';
import {InvoiceChain,type InvoiceProvider} from '../src/invoices/chain.js';
import {createApp} from '../src/app.js';
import {ReadRpcClient} from '../src/blockchain/rpc.js';
import {BlockchainService} from '../src/blockchain/service.js';
const token='f'.repeat(32);
const env={PUBLIC_WEB_ORIGIN:'https://agentpay.example.com',PORT:'10000',PERSISTENT_DATA_DIR:'/var/data',INVOICE_DB_PATH:'/var/data/invoices-testnet.sqlite',BOT_API_TOKEN:token,TRUST_PROXY_CIDRS:'10.2.0.0/24'};
test('cloud profile honors Render port and security controls without changing Testnet identity',()=>{
 const c=cloudApiEnvironment({...env,MAX_RPC_CONCURRENCY:'3'});assert.equal(c.PORT,'10000');assert.equal(c.HOST,'0.0.0.0');assert.equal(c.CHAIN_ID,'1983');assert.equal(c.MAX_RPC_CONCURRENCY,'3');assert.equal(c.WEB_ORIGIN,env.PUBLIC_WEB_ORIGIN);assert.equal(c.INVOICE_CONFIRMATIONS,'2');
});
for(const [key,value]of Object.entries({PORT:'0',CHAIN_ID:'1990',HOST:'localhost',PUBLIC_WEB_ORIGIN:'http://localhost:3000',CONTRACT_START_BLOCK:'0',CONTRACT_ADDRESS:'0x'+'0'.repeat(40),INVOICE_DB_PATH:'/tmp/test.sqlite',TRUST_PROXY_CIDRS:'true',INVOICE_CONFIRMATIONS:'1',RPC_TIMEOUT_MS:'10000',QIE_RPC_URL:'https://unknown.example/',TELEGRAM_BOT_TOKEN:'fixture'}))test(`cloud profile rejects unsafe ${key}`,()=>assert.throws(()=>cloudApiEnvironment({...env,[key]:value})));
test('cloud profile refuses key material, authorization and compatibility flags without logging values',()=>{
 for(const values of [{PRIVATE_KEY:'fixture'}, {QIE_TESTNET_PRIVATE_KEY:'fixture'}, {CONFIRM_QIE_TESTNET_DEPLOYMENT:'true'},{EXPERIMENTAL_COMPATIBILITY:'true'}])assert.throws(()=>cloudApiEnvironment({...env,...values}),e=>e instanceof Error&&!e.message.includes('fixture'));
});
test('persistent mount validation refuses Windows, unmounted paths, and accidental empty databases',()=>{
 const dir=mkdtempSync(join(tmpdir(),'qie-mount-test-'));const local={PERSISTENT_DATA_DIR:dir,INVOICE_DB_PATH:dir+'/test.sqlite'};
 assert.throws(()=>verifyPersistentMount(local,'win32',''));
 assert.throws(()=>verifyPersistentMount(local,'linux',''));
 const info=`1 2 3:4 / ${dir} rw - ext4 /dev/test rw`;
 assert.throws(()=>verifyPersistentMount(local,'linux',info));
 verifyPersistentMount({...local,CLOUD_MAINTENANCE:'true'},'linux',info);
 verifyPersistentMount({...local,CLOUD_ALLOW_EMPTY_DATABASE:'true'},'linux',info);
});
const record:PreparedInvoice={invoiceId:'0x'+'01'.repeat(32),merchant:'0x0000000000000000000000000000000000000001',amountWei:'1000',description:'Disposable backup test',expiresAt:2000000000,chainId:1983,contractAddress:'0x68347F43AAAD7C11fd4fc1b4226c0a166162C1f4',chatId:'123',subscription:'fixture',notificationAuthorized:true};
test('SQLite backup includes committed WAL records and restore preserves grants, hints, markers and notifications',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'qie-backup-test-')),source=join(dir,'source.sqlite'),copy=join(dir,'copy.sqlite'),restored=join(dir,'restored.sqlite');
 const store=new InvoiceStore(source);try{
  store.db.exec('PRAGMA wal_autocheckpoint=0');store.insert(record);store.submit(record.invoiceId,'0x'+'02'.repeat(32),'pay');store.claim(record.invoiceId,'0x'+'02'.repeat(32));store.ack(record.invoiceId);store.markVerified(record.invoiceId);store.lease('fixture-owner','acquire');
  assert.ok(statSync(source+'-wal').size>0);const before=inspectDatabase(source);
  await backupDatabase(source,copy);assert.deepEqual(verifyBackup(copy),before);
  await restoreDatabase(copy,restored);assert.deepEqual(inspectDatabase(restored),before);
  const target=new InvoiceStore(restored);try{assert.equal(target.get(record.invoiceId)?.notificationAuthorized,true);assert.equal(target.get(record.invoiceId)?.subscription,'fixture');assert.equal(target.claim(record.invoiceId,'new'),false);assert.equal(target.transactions(record.invoiceId).length,1);}finally{target.close();}
  assert.deepEqual(store.get(record.invoiceId),record);
 }finally{store.close();}
});
test('restore refuses existing targets/sidecars and corrupted or missing manifests',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'qie-restore-test-')),source=join(dir,'source.sqlite'),copy=join(dir,'copy.sqlite');
 const store=new InvoiceStore(source);store.insert(record);store.close();await backupDatabase(source,copy);
 const bytes=readFileSync(source);await assert.rejects(()=>restoreDatabase(copy,source),/already exists/);assert.deepEqual(readFileSync(source),bytes);
 const stale=join(dir,'stale.sqlite');writeFileSync(stale+'-wal','fixture');await assert.rejects(()=>restoreDatabase(copy,stale),/already exists/);assert.equal(existsSync(stale),false);
 const corrupted=readFileSync(copy);corrupted[100]=corrupted[100]!^1;writeFileSync(copy,corrupted);assert.throws(()=>verifyBackup(copy),/checksum/);
 await assert.rejects(()=>restoreDatabase(copy,join(dir,'refused.sqlite')));assert.equal(existsSync(join(dir,'refused.sqlite')),false);
});
test('backup refuses corrupt databases and unsupported schemas without publishing a target',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'qie-invalid-backup-')),bad=join(dir,'bad.sqlite'),target=join(dir,'target.sqlite');writeFileSync(bad,'not a database');
 await assert.rejects(()=>backupDatabase(bad,target));assert.equal(existsSync(target),false);
 const versioned=join(dir,'versioned.sqlite');const store=new InvoiceStore(versioned);store.db.exec('PRAGMA user_version=999');store.close();assert.throws(()=>inspectDatabase(versioned),/Unsupported/);
});
test('legacy invoice database backups remain compatible with additive schema initialization',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'qie-legacy-backup-')),source=join(dir,'old.sqlite'),copy=join(dir,'copy.sqlite');
 const db=new DatabaseSync(source);db.exec('CREATE TABLE invoices(id TEXT PRIMARY KEY,body TEXT NOT NULL);CREATE TABLE submitted(invoice TEXT,hash TEXT,kind TEXT,PRIMARY KEY(invoice,hash));CREATE TABLE notifications(id TEXT PRIMARY KEY,hash TEXT,state TEXT)');db.prepare('INSERT INTO invoices VALUES (?,?)').run(record.invoiceId,JSON.stringify(record));db.close();
 await backupDatabase(source,copy);const store=new InvoiceStore(copy);try{assert.equal(store.get(record.invoiceId)?.notificationAuthorized,true);assert.equal(store.lease('owner','acquire'),true);}finally{store.close();}
});
test('cloud data verification rejects accidentally migrated Hardhat or different-contract records',()=>{
 const dir=mkdtempSync(join(tmpdir(),'qie-database-identity-')),path=join(dir,'db.sqlite');const store=new InvoiceStore(path);
 try{store.insert(record);inspectDatabase(path,{chainId:1983,contractAddress:record.contractAddress});
  assert.throws(()=>inspectDatabase(path,{chainId:31337,contractAddress:record.contractAddress}),/another deployment/);
  assert.throws(()=>inspectDatabase(path,{chainId:1983,contractAddress:record.merchant}),/another deployment/);
 }finally{store.close();}
});
test('readiness checks coalesce/cache upstream work and fail closed within their deadline',async()=>{
 let reads=0;const ok=new ReadinessProbe(async()=>{reads++;},100,1000);assert.deepEqual(await Promise.all(Array.from({length:10},()=>ok.ready())),Array(10).fill(true));assert.equal(reads,1);
 let hung=0;const bad=new ReadinessProbe(()=>{hung++;return new Promise(()=>{});},10,0);assert.equal(await bad.ready(),false);assert.equal(await bad.ready(),false);assert.equal(hung,1);
});
function appFixture(options:Parameters<typeof createApp>[3]={},probe?:ReadinessProbe){const store=new InvoiceStore(':memory:');const chain=new InvoiceChain({} as InvoiceProvider,1983,record.contractAddress,9943672,2);const service=new InvoiceService(chain,store,'https://agentpay.example.com');return{store,app:createApp(new BlockchainService(new ReadRpcClient('http://invalid'),100),service,token,options,probe)};}
test('HTTP health works for Render plaintext probes; readiness is sanitized and maintenance blocks public work',async()=>{
 const f=appFixture({httpsOnly:true,maintenance:true},new ReadinessProbe(async()=>{throw Error('private endpoint secret');},10));
 await request(f.app).get('/health').expect(200);const r=await request(f.app).get('/ready').expect(503);assert.equal(r.body.error.code,'NOT_READY');assert.ok(!JSON.stringify(r.body).includes('secret'));
 await request(f.app).post('/api/invoices/prepare').send({}).expect(503);f.store.close();
});
test('private HTTP requires both authenticated service credentials and the actual peer allowlist',async()=>{
 const f=appFixture({httpsOnly:true,internalApiCidrs:'127.0.0.1/32',internalToken:token});
 await request(f.app).get('/api/invoice-config').expect(400);
 await request(f.app).get('/api/invoice-config').set('Authorization','Bearer '+token).expect(200);f.store.close();
 const other=appFixture({httpsOnly:true,internalApiCidrs:'203.0.113.0/24',internalToken:token});await request(other.app).get('/api/invoice-config').set('Authorization','Bearer '+token).set('X-Forwarded-For','203.0.113.1').expect(400);other.store.close();
});
test('authenticated polling leases fence concurrent owners and survive backend restarts',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'qie-lease-test-')),path=join(dir,'db.sqlite');let store=new InvoiceStore(path);
 assert.equal(store.lease('one','acquire',1000),true);assert.equal(store.lease('two','acquire',1001),false);store.close();store=new InvoiceStore(path);
 assert.equal(store.lease('two','renew',1002),false);store.lease('two','release',1003);assert.equal(store.lease('one','renew',1004),true);
 assert.equal(store.lease('one','renew',121005),false);assert.equal(store.lease('two','acquire',121005),true);store.close();
});
test('polling lease HTTP endpoint requires BOT_API_TOKEN and strict owner input',async()=>{
 const f=appFixture(),owner='11111111-1111-4111-8111-111111111111';await request(f.app).post('/internal/bot-lease/acquire').send({owner}).expect(403);
 await request(f.app).post('/internal/bot-lease/acquire').set('Authorization','Bearer '+token).send({owner:'invalid'}).expect(400);
 await request(f.app).post('/internal/bot-lease/acquire').set('Authorization','Bearer '+token).send({owner}).expect(200);
 await request(f.app).post('/internal/bot-lease/acquire').set('Authorization','Bearer '+token).send({owner:'22222222-2222-4222-8222-222222222222'}).expect(409);f.store.close();
});
test('prepared Render blueprint has isolated credentials, persistent storage, disabled polling and no auto-deploy',()=>{
 const blueprint=JSON.parse(readFileSync(new URL('../../../render.yaml',import.meta.url),'utf8'));
 assert.equal(blueprint.services.length,2);const [api,bot]=blueprint.services;
 assert.equal(api.type,'web');assert.equal(bot.type,'worker');assert.equal(api.disk.mountPath,'/var/data');assert.equal(api.disk.sizeGB,1);
 for(const svc of [api,bot]){assert.equal(svc.numInstances,1);assert.equal(svc.autoDeployTrigger,'off');assert.equal(svc.plan,'starter');assert.ok(!svc.envVars.some((entry:{key:string})=>/PRIVATE_KEY|MNEMONIC|SEED_PHRASE/.test(entry.key)));}
 assert.ok(!api.envVars.some((entry:{key:string})=>entry.key==='TELEGRAM_BOT_TOKEN'));
 assert.equal(api.envVars.find((x:{key:string})=>x.key==='CLOUD_MAINTENANCE').value,'true');
 assert.equal(bot.envVars.find((x:{key:string})=>x.key==='CLOUD_POLLING_ENABLED').value,'false');
 assert.equal(bot.envVars.find((x:{key:string})=>x.key==='BOT_API_TOKEN').fromService.envVarKey,'BOT_API_TOKEN');
});
