import assert from 'node:assert/strict';
import {test} from 'node:test';
import {keccak256} from 'ethers';
import {mkdtempSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {ReliableRpc,boundedRpcRequest} from '../src/rpc-reliability.js';
import {createServer} from 'node:http';
import {RpcLimiter,OperationBudget} from '../src/security.js';
import {ApiError} from '../src/errors.js';
import {testnetProfile} from '../src/testnet-profile.js';
import {InvoiceStore,type PreparedInvoice} from '../src/invoices/store.js';
import {ReliabilityStore} from '../src/invoices/reliability-store.js';
import {EventScanner} from '../src/invoices/event-scanner.js';
import {InvoiceChain,invoiceInterface,type InvoiceProvider,type ChainInvoice} from '../src/invoices/chain.js';
import {InvoiceService} from '../src/invoices/service.js';
import {backupDatabase,restoreDatabase} from '../src/storage.js';
import {BlockchainService} from '../src/blockchain/service.js';
import {ReadinessProbe} from '../src/readiness.js';
const hash=(n:number)=>'0x'+n.toString(16).padStart(64,'0'),start=testnetProfile.startBlock;
function endpoint(){
 const state={fail:false,branch:0,chain:'0x7bf',code:'0x6000',anchor:testnetProfile.blockHash as string,genesis:hash(0),calls:[] as string[]};
 const call=(name:string)=>{state.calls.push(name);if(state.fail)throw{code:'NETWORK_ERROR',message:'sensitive upstream withheld'};};
 const reader={send:async()=>{call('send');return state.chain;},getCode:async()=>{call('code');return state.code;},getBlockNumber:async()=>{call('head');return start+5;},
  getBlock:async(n:number|string)=>{call('block');const number=typeof n==='number'?n:start+5;return{number,hash:number===0?state.genesis:number===start?state.anchor:hash(number+state.branch),timestamp:2000000000};},
  getTransactionReceipt:async()=>{call('receipt');return{hash:testnetProfile.transactionHash,status:1,contractAddress:testnetProfile.contractAddress,blockNumber:start,blockHash:state.anchor};},
  getTransaction:async()=>{call('transaction');return null;},getLogs:async()=>[],call:async()=>{call('call');return'0x';}};
 return{state,reader:reader as unknown as InvoiceProvider};
}
function poolFixture(){const a=endpoint(),b=endpoint();let now=100000;return{a,b,pool:new ReliableRpc([a.reader,b.reader],new RpcLimiter(8),()=>now,10000,keccak256('0x6000')),advance:()=>{now+=10001;}};}

test('cold readiness requires nine proof calls and cannot use the former eight-call allowance',async()=>{
 const make=()=>{const f=poolFixture();f.pool.restoreCheckpoint(start+2,hash(start+2));const chain=new InvoiceChain(f.pool.provider,1983,testnetProfile.contractAddress,start,2,keccak256('0x6000'));return{...f,chain};};
 const old=make();assert.equal(await new ReadinessProbe(()=>old.pool.run(()=>old.chain.verify()),1000,0).ready(),false);
 const fixed=make();assert.equal(await new ReadinessProbe(()=>fixed.pool.run(()=>fixed.chain.verify()),1000,0,32).ready(),true);
 assert.equal(fixed.a.state.calls.length,9);assert.ok(fixed.a.state.calls.includes('receipt'));assert.ok(fixed.a.state.calls.includes('code'));
});
test('identity preparation can exceed the short business timer while remaining inside the parent operation',async()=>{
 const f=poolFixture(),original=f.a.reader.getCode.bind(f.a.reader);f.a.reader.getCode=async(...args)=>{await new Promise(resolve=>setTimeout(resolve,30));return original(...args);};
 const service=new BlockchainService({prepare:()=>f.pool.prepare(),request:async(method,params)=>f.pool.provider.send(method,[...params])},10,1983);
 assert.equal((await new OperationBudget(500,1,32).run(()=>f.pool.run(()=>service.network()))).chainId,1983);
 assert.ok(f.a.state.calls.includes('receipt'));assert.equal(f.b.state.calls.length,0);
});
test('slow business reads retain their own deadline after successful identity preparation',async()=>{
 const f=poolFixture();let requests=0;
 const service=new BlockchainService({prepare:()=>f.pool.prepare(),request:async(method,params)=>{requests++;await new Promise(resolve=>setTimeout(resolve,30));return f.pool.provider.send(method,[...params]);}},10,1983);
 await assert.rejects(()=>new OperationBudget(500,1,32).run(()=>f.pool.run(()=>service.network())),e=>e instanceof ApiError&&e.code==='RPC_TIMEOUT');
 await new Promise(resolve=>setTimeout(resolve,40));assert.equal(requests,1);assert.equal(f.b.state.calls.length,0);
});
test('preparation cannot escape the parent deadline or begin business work after expiry',async()=>{
 const f=poolFixture(),original=f.a.reader.getCode.bind(f.a.reader);let business=0;f.a.reader.getCode=async(...args)=>{await new Promise(resolve=>setTimeout(resolve,40));return original(...args);};
 const service=new BlockchainService({prepare:()=>f.pool.prepare(),request:async(method,params)=>{business++;return f.pool.provider.send(method,[...params]);}},10,1983);
 await assert.rejects(()=>new OperationBudget(10,1,32).run(()=>f.pool.run(()=>service.network())),e=>e instanceof ApiError&&e.code==='OPERATION_TIMEOUT');
 await new Promise(resolve=>setTimeout(resolve,60));assert.equal(business,0);assert.equal(f.b.state.calls.length,0);
});
test('readiness preparation still rejects mismatched deployment evidence',async()=>{
 const f=poolFixture();f.a.state.anchor=hash(50);const chain=new InvoiceChain(f.pool.provider,1983,testnetProfile.contractAddress,start,2,keccak256('0x6000'));
 assert.equal(await new ReadinessProbe(()=>f.pool.run(()=>chain.verify()),1000,0,32).ready(),false);assert.equal(f.b.state.calls.length,0);
});
test('hot reads do not indefinitely renew the sixty-second identity-validation cache',async()=>{
 const f=poolFixture();await f.pool.run(()=>f.pool.provider.getBlockNumber());
 for(let i=0;i<7;i++){f.advance();await f.pool.run(()=>f.pool.provider.getBlockNumber());}
 assert.equal(f.a.state.calls.filter(v=>v==='receipt').length,2);
});
test('ethers HTTP throttling cannot multiply the explicit runtime retry budget',async()=>{
 let requests=0;const server=createServer((_req,res)=>{requests++;res.writeHead(429,{'content-type':'application/json'});res.end('{}');});
 await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));
 try{const port=(server.address() as {port:number}).port;const response=await boundedRpcRequest('http://127.0.0.1:'+port,1000).send();assert.equal(response.statusCode,429);assert.equal(requests,1);}
 finally{server.closeAllConnections();await new Promise<void>((resolve,reject)=>server.close(error=>error?reject(error):resolve()));}
});
test('runtime failover validates replacement anchors/code and never replays business work',async()=>{
 const f=poolFixture();await f.pool.run(()=>f.pool.provider.getBlock(start+2));f.a.state.fail=true;let executions=0;
 assert.equal(await f.pool.run(async()=>{executions++;return f.pool.provider.getBlockNumber();}),start+5);
 assert.equal(executions,1);assert.ok(f.b.state.calls.includes('receipt'));assert.ok(f.b.state.calls.includes('code'));
 const attempts=f.a.state.calls.length;await f.pool.run(()=>f.pool.provider.getBlockNumber());assert.equal(f.a.state.calls.length,attempts);
});
test('mid-operation transport failure retries once on the pinned node, then fails without mixing endpoints',async()=>{
 const f=poolFixture();await f.pool.run(()=>f.pool.provider.getBlock(start+2));const before=f.b.state.calls.length;
 await assert.rejects(()=>f.pool.run(async()=>{await f.pool.provider.getBlock(start+2);f.a.state.fail=true;await f.pool.provider.getTransaction(hash(9));}),e=>e instanceof ApiError&&e.code==='RPC_UNAVAILABLE');
 assert.equal(f.a.state.calls.filter(c=>c==='transaction').length,2);assert.equal(f.b.state.calls.length,before);
 await f.pool.run(()=>f.pool.provider.getBlockNumber());assert.ok(f.b.state.calls.length>before);
});
for(const variant of ['chain','code','deployment','genesis']as const)test(`replacement identity disagreement fails closed: ${variant}`,async()=>{
 const f=poolFixture();await f.pool.run(()=>f.pool.provider.getBlock(start+2));f.a.state.fail=true;
 if(variant==='chain')f.b.state.chain='0x1';if(variant==='code')f.b.state.code='0x6001';if(variant==='deployment')f.b.state.anchor=hash(50);if(variant==='genesis')f.b.state.genesis=hash(1);
 await assert.rejects(()=>f.pool.run(()=>f.pool.provider.getBlockNumber()),e=>e instanceof ApiError&&e.code==='RPC_IDENTITY_MISMATCH');
});
test('conflicting canonical checkpoints freeze acceptance until both endpoints agree on the reorg',async()=>{
 const f=poolFixture();await f.pool.run(()=>f.pool.provider.getBlock(start+2));f.a.state.fail=true;f.b.state.branch=10;
 await assert.rejects(()=>f.pool.run(()=>f.pool.provider.getBlockNumber()));f.a.state.fail=false;f.advance();
 await assert.rejects(()=>f.pool.run(()=>f.pool.provider.getBlockNumber()),e=>e instanceof ApiError&&e.code==='RPC_DISAGREEMENT');
 f.a.state.branch=10;assert.equal(await f.pool.run(()=>f.pool.provider.getBlockNumber()),start+5);
});
test('EVM reverts and unsupported methods are not converted into transport retries or endpoint switches',async()=>{
 const f=poolFixture();let calls=0;f.a.reader.call=async()=>{calls++;throw{code:'CALL_EXCEPTION',error:{code:3}};};
 await assert.rejects(()=>f.pool.run(()=>f.pool.provider.call({to:testnetProfile.contractAddress,data:'0x'})));assert.equal(calls,1);assert.equal(f.b.state.calls.length,0);
 await assert.rejects(()=>f.pool.run(()=>f.pool.provider.send('eth_sendRawTransaction',[])),e=>e instanceof ApiError&&e.code==='RPC_METHOD_FORBIDDEN');
});
test('post-read canonical change rejects the result rather than caching confirmation',async()=>{
 const f=poolFixture();await assert.rejects(()=>f.pool.run(async()=>{const block=await f.pool.provider.getBlock(start+2);f.a.state.branch=1;return block;}),e=>e instanceof ApiError&&e.code==='RPC_DISAGREEMENT');
});
test('nested monitor budgets charge the parent RPC budget and cannot expand its allowance',async()=>{
 const parent=new OperationBudget(1000,1,2),child=new OperationBudget(500,1,10),rpc=new RpcLimiter(2);let reads=0;
 await assert.rejects(()=>parent.run(async()=>{await child.run(async()=>{await rpc.run(async()=>reads++);await rpc.run(async()=>reads++);});await rpc.run(async()=>reads++);}),e=>e instanceof ApiError&&e.code==='RPC_BUDGET_EXCEEDED');assert.equal(reads,2);
});
test('an absorbed transport error cannot amplify RPC retries within the same operation',async()=>{
 const f=poolFixture();await f.pool.run(()=>f.pool.provider.getBlock(start+2));
 await assert.rejects(()=>f.pool.run(async()=>{await f.pool.provider.getBlock(start+2);f.a.state.fail=true;for(let i=0;i<5;i++)try{await f.pool.provider.getTransaction(hash(9));}catch{}}));
 assert.equal(f.a.state.calls.filter(x=>x==='transaction').length,2);
});
test('half-open recovery revalidates identity and preserves the shared concurrency deadline',async()=>{
 const f=poolFixture();await f.pool.run(()=>f.pool.provider.getBlock(start+2));f.a.state.fail=true;await f.pool.run(()=>f.pool.provider.getBlockNumber());
 const before=f.a.state.calls.filter(x=>x==='receipt').length;f.a.state.fail=false;f.b.state.fail=true;f.advance();await f.pool.run(()=>f.pool.provider.getBlockNumber());assert.ok(f.a.state.calls.filter(x=>x==='receipt').length>before);
});
test('RPC operation deadlines reject hanging upstream reads and do not publish a late result',async()=>{
 const f=poolFixture();await f.pool.run(()=>f.pool.provider.getBlock(start+2));let release!:(value:number)=>void;
 f.a.reader.getBlockNumber=()=>new Promise<number>(resolve=>{release=resolve;});
 await assert.rejects(()=>new OperationBudget(10,1).run(()=>f.pool.run(()=>f.pool.provider.getBlockNumber())),e=>e instanceof ApiError&&e.code==='OPERATION_TIMEOUT');release(start+5);await new Promise(resolve=>setImmediate(resolve));
});
test('replacement validation respects a one-slot RPC configuration and a persisted canonical checkpoint',async()=>{
 const a=endpoint(),b=endpoint();const pool=new ReliableRpc([a.reader,b.reader],new RpcLimiter(1),Date.now,10000,keccak256('0x6000'));
 pool.restoreCheckpoint(start+2,hash(start+2));assert.equal(await pool.run(()=>pool.provider.getBlockNumber()),start+5);
 assert.throws(()=>pool.restoreCheckpoint(start+2,hash(start+2)));a.state.fail=true;assert.equal(await pool.run(()=>pool.provider.getBlockNumber()),start+5);
});
const id=hash(1),tx=hash(2),proof={transactionHash:tx,blockNumber:10,blockHash:hash(10),confirmations:2};
const invoice:PreparedInvoice={invoiceId:id,merchant:'0x0000000000000000000000000000000000000001',amountWei:'1000',description:'Disposable recovery test',expiresAt:2000000000,chainId:31337,contractAddress:'0x0000000000000000000000000000000000000002',chatId:'123',subscription:'fixture',notificationAuthorized:true};
function outbox(path=':memory:'){const store=new InvoiceStore(path);if(!store.get(id))store.insert(invoice);return{store,state:new ReliabilityStore(store)};}
test('leased-but-undispatched crashes recover; competing/stale workers cannot begin the same attempt',()=>{
 const f=outbox();f.state.enqueue(id,proof);const a=f.state.reserve('one',1000)!;assert.equal(f.state.reserve('two',1001),undefined);
 const b=f.state.reserve('two',121001)!;assert.notEqual(a.token,b.token);assert.throws(()=>f.state.begin(id,'one',a.token!,proof,121002));
 f.state.begin(id,'two',b.token!,proof,121002);assert.throws(()=>f.state.begin(id,'two',b.token!,proof,121003));f.store.close();
});
test('dispatch crashes become ambiguous across restart and cannot automatically be retried',()=>{
 const dir=mkdtempSync(join(tmpdir(),'qie-outbox-crash-')),path=join(dir,'db.sqlite');let f=outbox(path);f.state.enqueue(id,proof);const a=f.state.reserve('one',1000)!;f.state.begin(id,'one',a.token!,proof,1001);f.store.close();
 f=outbox(path);assert.equal(f.state.reserve('two',121002),undefined);assert.equal(f.state.get(id)?.state,'ambiguous');
 f.state.result(id,'one',a.token!,'sent',7,30,121003);assert.equal(f.state.get(id)?.state,'sent');assert.equal(f.state.reserve('two',122000),undefined);f.store.close();
});
test('definitive rejection retries with backoff; accepted messages and stale acknowledgements are fenced',()=>{
 const f=outbox();f.state.enqueue(id,proof);const a=f.state.reserve('one',1000)!;f.state.begin(id,'one',a.token!,proof,1001);f.state.result(id,'one',a.token!,'retry',undefined,60,1002);
 assert.equal(f.state.reserve('two',60000),undefined);const b=f.state.reserve('two',62000)!;f.state.begin(id,'two',b.token!,proof,62001);
 assert.throws(()=>f.state.result(id,'one',a.token!,'sent',1));f.state.result(id,'two',b.token!,'sent',2);f.state.result(id,'two',b.token!,'sent',2);assert.equal(f.state.get(id)?.state,'sent');f.store.close();
});
test('manual ambiguous retry requires duplicate-risk acceptance and records operator action',()=>{
 const f=outbox();f.state.enqueue(id,proof);const a=f.state.reserve('one',1000)!;f.state.begin(id,'one',a.token!,proof,1001);f.state.result(id,'one',a.token!,'ambiguous');
 assert.throws(()=>f.state.reconcile(id,'retry',false));f.state.reconcile(id,'retry',true);assert.ok(f.state.reserve('two'));assert.ok(f.store.db.prepare("SELECT 1 FROM delivery_attempts WHERE outcome='manual_retry'").get());f.store.close();
});
test('five explicit retryable rejections exhaust automatic delivery attempts',()=>{
 const f=outbox();f.state.enqueue(id,proof);let now=1000;
 for(let i=0;i<5;i++){const row=f.state.reserve('worker',now)!;assert.ok(row);f.state.begin(id,'worker',row.token!,proof,now+1);f.state.result(id,'worker',row.token!,'retry',undefined,1,now+2);now=f.state.get(id)!.next_at+1;}
 assert.equal(f.state.get(id)?.state,'failed');assert.equal(f.state.reserve('other',now),undefined);f.store.close();
});
test('reorg invalidation preserves sent/ambiguous history and never automatically repeats a delivered alert',()=>{
 const f=outbox();f.state.enqueue(id,proof);const a=f.state.reserve('one',1000)!;f.state.begin(id,'one',a.token!,proof,1001);f.state.result(id,'one',a.token!,'sent',1);f.state.rewind('fixture');
 assert.equal(f.state.get(id)?.state,'sent');assert.equal(f.state.get(id)?.review,1);assert.equal(f.state.reserve('two'),undefined);f.state.enqueue(id,{...proof,transactionHash:hash(9),blockHash:hash(11)});assert.equal(f.state.reserve('two'),undefined);f.store.close();
});
test('legacy claims made after startup still fence new outbox enqueue',()=>{
 const f=outbox();f.store.claim(id,tx);f.state.enqueue(id,proof);assert.equal(f.state.get(id)?.state,'ambiguous');assert.equal(f.state.reserve('new'),undefined);f.store.close();
});
test('legacy sent/sending claims migrate conservatively without duplicate notifications',()=>{
 const store=new InvoiceStore(':memory:');store.insert(invoice);store.claim(id,tx);const state=new ReliabilityStore(store);assert.equal(state.get(id)?.state,'ambiguous');assert.equal(state.reserve('new'),undefined);store.close();
});
test('backup/restore preserves outbox attempts, ambiguous states, grants and scan cursors',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'qie-outbox-backup-')),path=join(dir,'source.sqlite'),copy=join(dir,'copy.sqlite'),restored=join(dir,'restore.sqlite');let f=outbox(path);
 f.state.enqueue(id,proof);const a=f.state.reserve('one',1000)!;f.state.begin(id,'one',a.token!,proof,1001);f.state.saveScan('fixture',0,10,hash(10),[]);f.store.close();
 await backupDatabase(path,copy);await restoreDatabase(copy,restored);f=outbox(restored);f.state.recover(121002);assert.equal(f.state.get(id)?.state,'ambiguous');assert.equal(f.state.cursor('fixture')?.block,10);assert.equal(f.store.get(id)?.notificationAuthorized,true);f.store.close();
});
test('event scan cursor resumes, refuses interrupted pages, and rewinds stale canonical hints after reorg',async()=>{
 const f=outbox();let branch=0,fail=false;
 const encoded=invoiceInterface.encodeEventLog(invoiceInterface.getEvent('InvoiceCreated')!,[id,invoice.merchant,1000n,invoice.expiresAt,1]);
 const provider={send:async()=> '0x7a69',getCode:async()=> '0x6000',getBlockNumber:async()=>50,getBlock:async(n:number)=>({number:n,hash:hash(n+branch),timestamp:1}),getLogs:async()=>{if(fail)throw new ApiError(503,'RPC_UNAVAILABLE','Unavailable.');return[{...encoded,address:invoice.contractAddress,index:0,transactionHash:tx,blockHash:hash(10+branch),blockNumber:10,removed:false}];}};
 const chain=new InvoiceChain(provider as unknown as InvoiceProvider,31337,invoice.contractAddress,1,1,keccak256('0x6000')),scanner=new EventScanner(chain,f.state,25);
 await scanner.tick();assert.equal(f.state.cursor(scanner.key)?.block,25);assert.deepEqual(f.state.hints(scanner.key,id),[tx]);
 fail=true;await assert.rejects(()=>scanner.tick());assert.equal(f.state.cursor(scanner.key)?.block,25);fail=false;branch=100;
 assert.deepEqual(await scanner.tick(),{rewound:true});assert.equal(f.state.cursor(scanner.key),undefined);assert.deepEqual(f.state.hints(scanner.key,id),[]);f.store.close();
});
test('an in-flight old scan cannot resurrect a cursor after a concurrent reorg rewind',()=>{
 const f=outbox();f.state.saveScan('fixture',0,10,hash(10),[]);f.state.rewind('fixture');
 assert.throws(()=>f.state.saveScan('fixture',10,20,hash(20),[],hash(10)),e=>e instanceof ApiError&&e.code==='SCAN_MOVED');assert.equal(f.state.cursor('fixture'),undefined);f.store.close();
});
test('one failed monitored invoice does not block a later authorized paid invoice or advance payment truth',async()=>{
 const f=outbox();const other={...invoice,invoiceId:hash(3)};f.store.insert(other);
 class Fake extends InvoiceChain{override async verify(){} override async snapshot(requested:string):Promise<ChainInvoice>{if(requested===id)throw new ApiError(503,'RPC_UNAVAILABLE','Unavailable.');return{status:'paid',merchant:invoice.merchant,amountWei:'1000',expiresAt:invoice.expiresAt,payer:invoice.merchant,paidAt:1,creation:proof,payment:proof};}}
 const chain=new Fake({} as InvoiceProvider,31337,invoice.contractAddress,0);const service=new InvoiceService(chain,f.store,'http://localhost:3000');
 const monitored=await service.monitor();assert.ok(monitored.failed>=1);await service.monitor();const claimed=await service.claimNotifications('worker');assert.equal(claimed.notifications[0]?.invoiceId,other.invoiceId);assert.equal(service.reliability.get(id),undefined);f.store.close();
});
test('fresh begin rejects revoked authorization and reorged paid state before any send',async()=>{
 const f=outbox();class Fake extends InvoiceChain{override async verify(){}override async snapshot():Promise<ChainInvoice>{return{status:'missing'};}}
 const chain=new Fake({} as InvoiceProvider,31337,invoice.contractAddress,0),service=new InvoiceService(chain,f.store,'http://localhost:3000');service.reliability.enqueue(id,proof);const a=service.reliability.reserve('worker')!;
 await assert.rejects(()=>service.beginDelivery(id,'worker',a.token!),e=>e instanceof ApiError&&e.code==='DELIVERY_NOT_READY');assert.equal(service.reliability.get(id)?.state,'cancelled');f.store.close();
});
test('a queued job cannot begin after merchant consent is revoked in the authoritative record',async()=>{
 const f=outbox();const service=new InvoiceService(new InvoiceChain({} as InvoiceProvider,31337,invoice.contractAddress,0),f.store,'http://localhost:3000');service.reliability.enqueue(id,proof);const a=service.reliability.reserve('worker')!;
 f.store.save({...invoice,notificationAuthorized:false});await assert.rejects(()=>service.beginDelivery(id,'worker',a.token!),e=>e instanceof ApiError&&e.code==='DELIVERY_NOT_READY');assert.equal(service.reliability.get(id)?.state,'cancelled');f.store.close();
});
test('operator reorg acknowledgement preserves sent history without reopening delivery',()=>{
 const f=outbox();f.state.enqueue(id,proof);const a=f.state.reserve('worker',1000)!;f.state.begin(id,'worker',a.token!,proof,1001);f.state.result(id,'worker',a.token!,'sent',1);f.state.rewind('fixture');
 assert.equal(f.state.review().length,1);f.state.reconcile(id,'acknowledge_reorg',false);assert.equal(f.state.review().length,0);assert.equal(f.state.reserve('new'),undefined);f.store.close();
});
test('monitoring advances beyond a failed page and isolates reservation from RPC work',async()=>{
 const f=outbox();for(let n=3;n<=9;n++)f.store.insert({...invoice,invoiceId:hash(n)});
 class Fake extends InvoiceChain{override async verify(){}override async snapshot(requested:string):Promise<ChainInvoice>{if(requested!==hash(9))throw new ApiError(503,'RPC_UNAVAILABLE','Unavailable.');return{status:'paid',merchant:invoice.merchant,amountWei:'1000',expiresAt:invoice.expiresAt,creation:proof,payment:proof,payer:invoice.merchant,paidAt:1};}}
 const service=new InvoiceService(new Fake({} as InvoiceProvider,31337,invoice.contractAddress,0),f.store,'http://localhost:3000');
 for(let i=0;i<8;i++)await service.monitor();const claim=await service.claimNotifications('worker');assert.equal(claim.notifications[0]?.invoiceId,hash(9));f.store.close();
});
test('delivery proof checks do not fan out unrelated historical transaction-attempt reads',async()=>{
 const f=outbox();class Fake extends InvoiceChain{override async verify(){}override async snapshot():Promise<ChainInvoice>{return{status:'paid',merchant:invoice.merchant,amountWei:'1000',expiresAt:invoice.expiresAt,creation:proof,payment:proof,payer:invoice.merchant,paidAt:1};}}
 const service=new InvoiceService(new Fake({} as InvoiceProvider,31337,invoice.contractAddress,0),f.store,'http://localhost:3000');
 service.transactions=async()=>{throw Error('Unrelated attempt history must not block delivery proof');};
 assert.equal((await service.monitor()).failed,0);const lease=(await service.claimNotifications('worker')).notifications[0]!;
 assert.ok((await service.beginDelivery(id,'worker',lease.lease)).text.includes(tx));f.store.close();
});

test('SQLite lock waits cannot commit an outbox enqueue after its operation deadline',async()=>{
 const f=outbox(),original=f.store.db.exec.bind(f.store.db);
 f.store.db.exec=(sql:string)=>{const result=original(sql);if(sql==='BEGIN IMMEDIATE'){const until=Date.now()+25;while(Date.now()<until){/* simulate synchronous lock acquisition */}}return result;};
 await assert.rejects(()=>new OperationBudget(10,1).run(async()=>{f.state.enqueue(id,proof);}),e=>e instanceof ApiError&&e.code==='OPERATION_TIMEOUT');
 assert.equal(f.state.get(id),undefined);assert.equal(f.store.db.prepare('SELECT COUNT(*) AS n FROM notifications').get()?.n,0);f.store.close();
});
