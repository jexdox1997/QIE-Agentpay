import assert from 'node:assert/strict';
import {test} from 'node:test';
import request from 'supertest';
import {keccak256,Wallet} from 'ethers';
import {ApiSecurity,OperationBudget,RpcLimiter,proxyCidrs,clientKey,type SecurityOptions} from '../src/security.js';
import {ApiError} from '../src/errors.js';
import {createApp} from '../src/app.js';
import {BlockchainService} from '../src/blockchain/service.js';
import {ReadRpcClient} from '../src/blockchain/rpc.js';
import {InvoiceChain,invoiceInterface,type ChainInvoice,type InvoiceProvider} from '../src/invoices/chain.js';
import {InvoiceStore} from '../src/invoices/store.js';
import {InvoiceService} from '../src/invoices/service.js';
import {loadConfig} from '../src/config.js';

const merchant='0x0000000000000000000000000000000000000001',contract='0x0000000000000000000000000000000000000002';
const hash='0x'+'ab'.repeat(32),token='t'.repeat(32);
class FakeChain extends InvoiceChain{
  current:ChainInvoice={status:'missing'};
  constructor(){super({} as InvoiceProvider,31337,contract,0);}
  override async verify(){}
  override async snapshot(){return this.current;}
}
function fixture(options:SecurityOptions={},policy={globalLimit:10000,merchantLimit:100,retentionSeconds:7*86400}){
 const chain=new FakeChain(),store=new InvoiceStore(':memory:');const service=new InvoiceService(chain,store,'http://127.0.0.1:3000',false,policy);
 const blockchain=new BlockchainService(new ReadRpcClient('http://invalid'),100);
 return{chain,store,service,app:createApp(blockchain,service,token,options),body:{merchant,amount:'0.001',description:'Demo',expiresAt:Math.floor(Date.now()/1000)+3600}};
}
test('route-specific budgets reject before work, reset, share read aliases and ignore spoofed forwarded IPs',async()=>{
 let now=100000;const f=fixture({rates:{prepare:1,read:2},now:()=>now,windowMs:1000});
 const a=await request(f.app).post('/api/invoices/prepare').send(f.body).expect(201);
 const limited=await request(f.app).post('/api/invoices/prepare').set('X-Forwarded-For','203.0.113.2').send(f.body).expect(429);
 assert.equal(limited.body.error.code,'RATE_LIMITED');assert.equal(limited.headers['retry-after'],'1');assert.equal(f.store.all().length,1);
 await request(f.app).get(`/api/invoices/${a.body.invoiceId}`).expect(200);
 await request(f.app).get(`/api/invoices/${a.body.invoiceId}/status`).expect(200);
 await request(f.app).get(`/api/invoices/${a.body.invoiceId}/payment`).expect(429);
 now+=1001;await request(f.app).post('/api/invoices/prepare').send(f.body).expect(201);f.store.close();
});
for(const [category,suffix]of [['tracking','transactions'],['estimate','estimate'],['diagnostics','provider-diagnostics'],['authorization','authorize-notifications']]as const)test(`${category} has its own rate budget, including failed requests`,async()=>{
 const f=fixture({rates:{[category]:1}});const invoice=await f.service.prepare(f.body,false);
 // Invalid input consumes an abuse budget but cannot store hints or initiate RPC work.
 await request(f.app).post(`/api/invoices/${invoice.invoiceId}/${suffix}`).send({unexpected:true}).expect(400);
 await request(f.app).post(`/api/invoices/${invoice.invoiceId}/${suffix}`).send({unexpected:true}).expect(429);
 assert.equal(f.store.transactions(invoice.invoiceId).length,0);f.store.close();
});
test('rate key storage is bounded and fails closed for new clients',()=>{
 const security=new ApiSecurity({maxRateKeys:1,rates:{global:100},now:()=>100000});
 // The limiter's HTTP middleware must not grow storage by evicting live clients.
 const f=fixture({maxRateKeys:1});return request(f.app).get('/api/network').expect(429).then(()=>{f.store.close();assert.ok(security);});
});
test('proxy configuration rejects blanket trust and explicit trusted ingress distinguishes clients',async()=>{
 for(const bad of ['true','1','0.0.0.0/0','::/0','127.0.0.1/99','127.0.0.1/32/1'])assert.throws(()=>proxyCidrs(bad));
 assert.deepEqual(proxyCidrs(''),[]);assert.equal(clientKey('2001:db8:abcd:1234::1'),clientKey('2001:db8:abcd:1234::ffff'));
 assert.equal(clientKey('::ffff:127.0.0.1'),'127.0.0.1');
 assert.equal(clientKey('0:0:0:0:0:FFFF:7f00:1'),'127.0.0.1');
 const f=fixture({trustProxyCidrs:'127.0.0.1/32,::1/128',rates:{prepare:1}});
 for(const ip of ['203.0.113.1','203.0.113.2'])await request(f.app).post('/api/invoices/prepare').set('X-Forwarded-For',ip).send(f.body).expect(201);
 await request(f.app).post('/api/invoices/prepare').set('X-Forwarded-For','203.0.113.1').send(f.body).expect(429);f.store.close();
});
test('security headers, same-origin POST and no permissive CORS remain compatible with local signing',async()=>{
 const f=fixture();const page=await request(f.app).get('/health').expect(200);
 assert.equal(page.headers['x-content-type-options'],'nosniff');assert.equal(page.headers['referrer-policy'],'no-referrer');assert.match(String(page.headers['content-security-policy']),/form-action 'self'/);
 assert.equal(page.headers['strict-transport-security'],undefined);
 await request(f.app).post('/api/invoices/prepare').set('Origin','null').send(f.body).expect(403);
 const ok=await request(f.app).post('/api/invoices/prepare').set('Origin','http://127.0.0.1:3000').send(f.body).expect(201);
 assert.equal(ok.headers['access-control-allow-origin'],undefined);f.store.close();
 assert.throws(()=>loadConfig({NODE_ENV:'production',WEB_ORIGIN:'http://localhost:3000'}));
});
test('production HTTPS requires a trusted TLS proxy, not arbitrary forwarded headers',async()=>{
 const a=fixture({httpsOnly:true});await request(a.app).get('/api/invoice-config').set('X-Forwarded-Proto','https').expect(400);a.store.close();
 const b=fixture({httpsOnly:true,trustProxyCidrs:'127.0.0.1/32,::1/128'});const ok=await request(b.app).get('/health').set('X-Forwarded-Proto','https').expect(200);assert.match(String(ok.headers['strict-transport-security']),/31536000/);b.store.close();
});
test('RPC concurrency slots remain occupied until uncooperative upstream work settles',async()=>{
 const limiter=new RpcLimiter(1);let release!:(value:number)=>void;
 const first=limiter.run(()=>new Promise<number>(resolve=>{release=resolve;}));
 await assert.rejects(()=>limiter.run(async()=>2),(e:unknown)=>e instanceof ApiError&&e.code==='RPC_BUSY');
 release(1);assert.equal(await first,1);assert.equal(await limiter.run(async()=>2),2);
});
test('operation deadlines stop later reads and database mutations without freeing uncompleted slots',async()=>{
 const budget=new OperationBudget(20,1);const rpc=new RpcLimiter(1);const store=new InvoiceStore(':memory:');let release!:()=>void;
 const first=budget.run(async()=>{await rpc.run(()=>new Promise<void>(resolve=>{release=resolve;}));store.ack('never');});
 await assert.rejects(first,(e:unknown)=>e instanceof ApiError&&e.code==='OPERATION_TIMEOUT');
 await assert.rejects(()=>budget.run(async()=>0),(e:unknown)=>e instanceof ApiError&&e.code==='SERVICE_BUSY');
 await assert.rejects(()=>rpc.run(async()=>0),(e:unknown)=>e instanceof ApiError&&e.code==='RPC_BUSY');
 release();await new Promise(resolve=>setImmediate(resolve));assert.equal(await budget.run(async()=>1),1);store.close();
});
test('RPC-call work budget prevents unbounded sequential historical scans',async()=>{
 const budget=new OperationBudget(1000,1,2),rpc=new RpcLimiter(2);let calls=0;
 await assert.rejects(()=>budget.run(async()=>{for(let i=0;i<3;i++)await rpc.run(async()=>++calls);}),(e:unknown)=>e instanceof ApiError&&e.code==='RPC_BUDGET_EXCEEDED');assert.equal(calls,2);
});
test('absolute deadline rejects late success even if synchronous work delayed the timer callback',async()=>{
 const budget=new OperationBudget(10,1);
 await assert.rejects(()=>budget.run(async()=>{const end=Date.now()+20;while(Date.now()<end){/* simulate bounded synchronous database work */}return 'late success';}),
   (error:unknown)=>error instanceof ApiError&&error.code==='OPERATION_TIMEOUT');
});
test('HTTP operation timeout returns sanitized 504 and cannot create a preparation afterward',async()=>{
 const f=fixture({operationTimeoutMs:20});let release!:()=>void;
 f.chain.verify=()=>new Promise<void>(resolve=>{release=resolve;});
 const response=await request(f.app).post('/api/invoices/prepare').send(f.body).expect(504);assert.equal(response.body.error.code,'OPERATION_TIMEOUT');
 release();await new Promise(resolve=>setImmediate(resolve));assert.equal(f.store.all().length,0);f.store.close();
});
test('HTTP operation admission is bounded and healthy preparation resumes after completion',async()=>{
 const f=fixture({maxOperations:1});let release!:()=>void;let started!:()=>void;
 const began=new Promise<void>(resolve=>{started=resolve;});
 f.chain.verify=()=>{started();return new Promise<void>(resolve=>{release=resolve;});};
 const first=request(f.app).post('/api/invoices/prepare').send(f.body).then(res=>res);
 await began;const busy=await request(f.app).post('/api/invoices/prepare').send(f.body).expect(503);
 assert.equal(busy.body.error.code,'SERVICE_BUSY');assert.equal(busy.headers['retry-after'],'2');
 release();assert.equal((await first).status,201);assert.equal(f.store.all().length,1);f.store.close();
});
test('deadline blocks new RPC work and writes even when abandoned code resumes after a timer',async()=>{
 const budget=new OperationBudget(10,1),rpc=new RpcLimiter(1);const f=fixture();let resumed!:()=>void;
 const done=new Promise<void>(resolve=>{resumed=resolve;});let calls=0;
 await assert.rejects(()=>budget.run(async()=>{await new Promise(resolve=>setTimeout(resolve,30));
   await assert.rejects(()=>rpc.run(async()=>++calls),/timed out/);
   assert.throws(()=>f.store.save({invoiceId:'',merchant,amountWei:'1',description:'',expiresAt:0,chainId:31337,contractAddress:contract,chatId:null,subscription:'',notificationAuthorized:false}),/timed out/);resumed();
 }),/timed out/);await done;assert.equal(calls,0);f.store.close();
});

function hintFixture(){const f=fixture();let tx:unknown=null;f.chain.provider.getTransaction=async()=>tx as never;return{...f,setTx:(value:unknown)=>{tx=value;}};}
for(const variant of ['wrong chain','recipient','sender','calldata','value','hash','expiry','extra calldata']as const)test(`invalid transaction hint cannot consume capacity: ${variant}`,async()=>{
 const f=hintFixture(),p=await f.service.prepare(f.body,false);
 const tx={hash,chainId:31337n,from:merchant,to:contract,value:0n,data:p.transaction.data};
 if(variant==='wrong chain')tx.chainId=1983n;if(variant==='recipient')tx.to=merchant;if(variant==='sender')tx.from=contract;
 if(variant==='calldata')tx.data=invoiceInterface.encodeFunctionData('payInvoice',[p.invoiceId]);if(variant==='value')tx.value=1n;
 if(variant==='hash')tx.hash='0x'+'cd'.repeat(32);
 if(variant==='expiry')tx.data=invoiceInterface.encodeFunctionData('createInvoice',[p.invoiceId,merchant,p.amountWei,p.expiresAt+1]);
 if(variant==='extra calldata')tx.data+='00';f.setTx(tx);
 await request(f.app).post(`/api/invoices/${p.invoiceId}/transactions`).send({hash,kind:'create'}).expect(422);
 assert.equal(f.store.transactions(p.invoiceId).length,0);f.store.close();
});
test('unknown hints are not stored; valid observed hints are idempotent and never payment proof',async()=>{
 const f=hintFixture(),p=await f.service.prepare(f.body,false);
 const unknown=await request(f.app).post(`/api/invoices/${p.invoiceId}/transactions`).send({hash,kind:'create'}).expect(202);assert.equal(unknown.body.tracked,false);
 f.setTx({hash,chainId:31337n,from:merchant,to:contract,value:0n,data:p.transaction.data});
 for(let i=0;i<2;i++){const ok=await request(f.app).post(`/api/invoices/${p.invoiceId}/transactions`).send({hash,kind:'create'}).expect(202);assert.equal(ok.body.tracked,true);assert.equal(ok.body.confirmed,false);}
 assert.equal(f.store.transactions(p.invoiceId).length,1);f.store.close();
});
test('real chain guard verifies code/identity for hints and exact-value customer calldata',async()=>{
 const id='0x'+'12'.repeat(32);const provider={send:async()=> '0x7a69',getCode:async()=> '0x6000',getTransaction:async()=>({hash,chainId:31337n,from:contract,to:contract,value:1000n,data:invoiceInterface.encodeFunctionData('payInvoice',[id])})};
 const chain=new InvoiceChain(provider as unknown as InvoiceProvider,31337,contract,0,1,keccak256('0x6000'));
 assert.equal(await chain.validateHint(id,merchant,'1000',10000,hash,'pay'),true);
 await assert.rejects(()=>chain.validateHint(id,merchant,'1001',10000,hash,'pay'),/does not match/);
 provider.send=async()=> '0x7bf';await assert.rejects(()=>chain.validateHint(id,merchant,'1000',10000,hash,'pay'),/wrong chain/);
});

test('global and merchant preparation quotas are enforced without deleting existing records',async()=>{
 const f=fixture({}, {globalLimit:2,merchantLimit:1,retentionSeconds:604800});
 await f.service.prepare(f.body,false);
 await assert.rejects(()=>f.service.prepare(f.body,false),(e:unknown)=>e instanceof ApiError&&e.code==='PREPARATION_QUOTA');
 await f.service.prepare({...f.body,merchant:contract},false);
 await assert.rejects(()=>f.service.prepare({...f.body,merchant:'0x0000000000000000000000000000000000000003'},false),/quota/);
 assert.equal(f.store.all().length,2);f.store.close();
});
test('cleanup protects active, granted, subscribed, submitted and verified records and requires bot authentication',async()=>{
 const f=fixture();const p=await f.service.prepare(f.body,false);const base=f.store.get(p.invoiceId)!;
 const old=Math.floor(Date.now()/1000)-8*86400;
 const records=Array.from({length:7},(_,i)=>({...base,invoiceId:'0x'+(i+1).toString(16).padStart(64,'0'),expiresAt:old}));
 records[1]!.notificationAuthorized=true;records[2]!.chatId='123';records[3]!.expiresAt=f.body.expiresAt;
 for(const row of records)f.store.insert(row);
 f.store.submit(records[4]!.invoiceId,hash,'create');f.store.markVerified(records[5]!.invoiceId);
 f.chain.absentForCleanup=async id=>id!==records[6]!.invoiceId;
 await request(f.app).post('/internal/preparations/cleanup').send({}).expect(403);
 const result=await request(f.app).post('/internal/preparations/cleanup').set('Authorization','Bearer '+token).send({}).expect(200);
 assert.equal(result.body.removed,1);assert.equal(f.store.get(records[0]!.invoiceId),undefined);
 for(const row of records.slice(1))assert.ok(f.store.get(row.invoiceId));assert.ok(f.store.get(p.invoiceId));f.store.close();
});
test('cleanup needs successful latest/pending chain reads and preserves records on RPC failure',async()=>{
 const id='0x'+'11'.repeat(32);let status=1n;
 const provider={send:async()=> '0x7a69',getCode:async()=> '0x6000',getBlock:async()=>({timestamp:1000}),call:async()=>invoiceInterface.encodeFunctionResult('getInvoiceStatus',[status])};
 const chain=new InvoiceChain(provider as unknown as InvoiceProvider,31337,contract,0,1,keccak256('0x6000'));
 for(const existing of [1n,2n,3n]){status=existing;assert.equal(await chain.absentForCleanup(id,900),false);}
 status=0n;assert.equal(await chain.absentForCleanup(id,900),true);
 provider.call=async(tx?:{blockTag?:string})=>invoiceInterface.encodeFunctionResult('getInvoiceStatus',[tx?.blockTag==='pending'?1n:0n]);
 assert.equal(await chain.absentForCleanup(id,900),false);
 provider.call=async()=>{throw new ApiError(503,'RPC_UNAVAILABLE','Verification unavailable.');};await assert.rejects(()=>chain.absentForCleanup(id,900));
});
test('cleanup refuses deletion on unavailable proof, inside retention and after previously verified state',async()=>{
 const f=fixture(),p=await f.service.prepare(f.body,false);const row=f.store.get(p.invoiceId)!;
 row.expiresAt=Math.floor(Date.now()/1000)-8*86400;f.store.save(row);
 f.chain.absentForCleanup=async()=>{throw new ApiError(503,'RPC_UNAVAILABLE','Verification unavailable.');};
 await assert.rejects(()=>f.service.cleanup({}),/unavailable/);assert.ok(f.store.get(row.invoiceId));
 f.chain.absentForCleanup=async()=>true;row.expiresAt=Math.floor(Date.now()/1000)-6*86400;f.store.save(row);
 assert.equal((await f.service.cleanup({})).removed,0);
 row.expiresAt=Math.floor(Date.now()/1000)-8*86400;f.store.save(row);f.store.markVerified(row.invoiceId);
 assert.equal((await f.service.cleanup({})).removed,0);assert.ok(f.store.get(row.invoiceId));f.store.close();
});
test('accepted hint validation finishing after HTTP deadline cannot consume tracking capacity',async()=>{
 const f=fixture({operationTimeoutMs:20}),p=await f.service.prepare(f.body,false);let release!:(value:boolean)=>void;
 f.chain.validateHint=()=>new Promise<boolean>(resolve=>{release=resolve;});
 await request(f.app).post(`/api/invoices/${p.invoiceId}/transactions`).send({hash,kind:'create'}).expect(504);
 release(true);await new Promise(resolve=>setImmediate(resolve));assert.equal(f.store.transactions(p.invoiceId).length,0);f.store.close();
});
test('merchant/customer HTTP flow retains consent, exact payment intent, proof-based status and alert deduplication',async()=>{
 const f=fixture(),owner=Wallet.createRandom();
 const prepared=await request(f.app).post('/api/invoices/prepare').set('Authorization','Bearer '+token).set('Origin','http://127.0.0.1:3000').send({...f.body,merchant:owner.address,notificationChatId:'123'}).expect(201);
 const p=prepared.body;assert.equal(p.confirmed,false);
 await request(f.app).post(`/api/invoices/${p.invoiceId}/authorize-notifications`).send({signature:await owner.signMessage(f.service.message(f.store.get(p.invoiceId)!))}).expect(200);
 f.chain.provider.getTransaction=async()=>({hash,chainId:31337n,from:owner.address,to:contract,value:0n,data:p.transaction.data}) as never;
 const submitted=await request(f.app).post(`/api/invoices/${p.invoiceId}/transactions`).send({hash,kind:'create'}).expect(202);assert.equal(submitted.body.confirmed,false);
 const proof={transactionHash:hash,blockNumber:1,blockHash:'0x'+'11'.repeat(32),confirmations:2};
 f.chain.current={status:'unpaid',merchant:owner.address,amountWei:p.amountWei,expiresAt:p.expiresAt,creation:proof};
 const payment=await request(f.app).get(`/api/invoices/${p.invoiceId}/payment`).expect(200);assert.equal(payment.body.payable,true);assert.equal(payment.body.transaction.value,'1000000000000000');
 const paidHash='0x'+'cd'.repeat(32);const payTx={hash:paidHash,chainId:31337n,from:contract,to:contract,value:BigInt(p.amountWei)-1n,data:payment.body.transaction.data};
 f.chain.provider.getTransaction=async()=>payTx as never;
 await request(f.app).post(`/api/invoices/${p.invoiceId}/transactions`).send({hash:paidHash,kind:'pay'}).expect(422);
 payTx.value=BigInt(p.amountWei);await request(f.app).post(`/api/invoices/${p.invoiceId}/transactions`).send({hash:paidHash,kind:'pay'}).expect(202);
 f.chain.current={...f.chain.current,status:'paid',payer:contract,paidAt:1,payment:{...proof,transactionHash:paidHash}};
 const paid=await request(f.app).get(`/api/invoices/${p.invoiceId}/payment`).expect(200);assert.equal(paid.body.payable,false);assert.equal(paid.body.status,'paid');
 const workerOwner='11111111-1111-4111-8111-111111111111';
 await request(f.app).post('/internal/monitor/tick').set('Authorization','Bearer '+token).send({}).expect(200);
 const first=await request(f.app).post('/internal/notifications/claim').set('Authorization','Bearer '+token).send({owner:workerOwner}).expect(200);assert.equal(first.body.notifications.length,1);
 const lease=first.body.notifications[0].lease;
 await request(f.app).post(`/internal/notifications/${p.invoiceId}/begin`).set('Authorization','Bearer '+token).send({owner:workerOwner,lease}).expect(200);
 await request(f.app).post(`/internal/notifications/${p.invoiceId}/result`).set('Authorization','Bearer '+token).send({owner:workerOwner,lease,outcome:'sent',messageId:1}).expect(200);
 const again=await request(f.app).post('/internal/notifications/claim').set('Authorization','Bearer '+token).send({owner:workerOwner}).expect(200);assert.equal(again.body.notifications.length,0);f.store.close();
});
