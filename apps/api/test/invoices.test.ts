import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Interface, Wallet, keccak256 } from 'ethers';
import request from 'supertest';
import { InvoiceChain, type ChainInvoice, type InvoiceProvider } from '../src/invoices/chain.js';
import { InvoiceService } from '../src/invoices/service.js';
import { InvoiceStore } from '../src/invoices/store.js';
import { contractAbi } from '../src/invoices/abi.js';
import { createApp } from '../src/app.js';
import { BlockchainService } from '../src/blockchain/service.js';
import { ReadRpcClient } from '../src/blockchain/rpc.js';

const merchant = '0x0000000000000000000000000000000000000001';
const contract = '0x0000000000000000000000000000000000000002';
const token = 'x'.repeat(32);
class FakeChain extends InvoiceChain {
  current: ChainInvoice = { status:'missing' };
  constructor() { super({} as InvoiceProvider,31337,contract,0); }
  override async verify() {}
  override async snapshot() { return this.current; }
}
function fixture() {
  const chain = new FakeChain(); const store = new InvoiceStore(':memory:');
  const service = new InvoiceService(chain,store,'http://127.0.0.1:3000');
  const app = createApp(new BlockchainService(new ReadRpcClient('http://invalid'),100), service,token);
  const body = {merchant,amount:'1.000000000000000001',description:'Design work',expiresAt:Math.floor(Date.now()/1000)+3600};
  return {chain,store,service,app,body};
}
test('prepare preserves decimal precision, random bytes32 IDs and unsigned calldata; remains off chain', async () => {
  const f=fixture();
  const first=await request(f.app).post('/api/invoices/prepare').send(f.body).expect(201);
  const second=await request(f.app).post('/api/invoices/prepare').send(f.body).expect(201);
  assert.notEqual(first.body.invoiceId,second.body.invoiceId);
  assert.match(first.body.invoiceId,/^0x[0-9a-f]{64}$/);
  assert.equal(first.body.amountWei,'1000000000000000001'); assert.equal(first.body.confirmed,false);
  const parsed=new Interface(contractAbi).parseTransaction(first.body.transaction)!;
  assert.equal(parsed.name,'createInvoice'); assert.equal(String(parsed.args[2]),'1000000000000000001');
  const read=await request(f.app).get(`/api/invoices/${first.body.invoiceId}`).expect(200);
  assert.equal(read.body.status,'prepared'); assert.equal(read.body.creation,undefined);
  const pay=await request(f.app).get(`/api/invoices/${first.body.invoiceId}/payment`).expect(200);
  assert.equal(pay.body.payable,false); assert.equal(pay.body.transaction,null); f.store.close();
});
test('invalid values, private-key fields, expired preparations and untrusted subscriptions are rejected', async () => {
  const f=fixture();
  for(const amount of ['1e-18','0','-1','0.0000000000000000001','01','1.',1,Number.MAX_VALUE,'9'.repeat(79)]) {
    await request(f.app).post('/api/invoices/prepare').send({...f.body,amount}).expect(400);
  }
  for(const extra of [{merchant:'alice.eth'},{merchant:'0x'+'0'.repeat(40)},{privateKey:'do-not-store'},
    {expiresAt:0},{description:''},{description:'x'.repeat(241)},{expiresAt:Math.floor(Date.now()/1000)-1}]) {
    await request(f.app).post('/api/invoices/prepare').send({...f.body,...extra}).expect(400);
  }
  await request(f.app).post('/api/invoices/prepare').send({...f.body,notificationChatId:'123'}).expect(403);
  await request(f.app).post('/api/invoices/prepare').set('Origin','https://malicious.invalid').send(f.body).expect(403);
  await request(f.app).post('/api/invoices/prepare').set('Content-Type','application/json').send('{').expect(400);
  assert.equal(f.store.all().length,0); f.store.close();
});
test('missing invoices, submitted hashes and prepared expiry never become confirmed payments', async () => {
  const f=fixture(); const created=await f.service.prepare(f.body,false);
  f.chain.provider.getTransaction=async()=>null;
  const hash='0x'+'ab'.repeat(32);
  const response=await request(f.app).post(`/api/invoices/${created.invoiceId}/transactions`).send({hash,kind:'pay'}).expect(202);
  assert.equal(response.body.confirmed,false);
  await request(f.app).get('/api/invoices/0x'+'cd'.repeat(32)).expect(404);
  assert.equal(f.store.get(created.invoiceId)?.notificationAuthorized,false); f.store.close();
});
test('merchant authorization binds subscription to invoice, chain and contract', async () => {
  const f=fixture(); const owner=Wallet.createRandom(); const attacker=Wallet.createRandom();
  const prepared=await f.service.prepare({...f.body,merchant:owner.address,notificationChatId:'123'},true);
  const message=f.service.message(f.store.get(prepared.invoiceId)!);
  await assert.rejects(()=>f.service.authorize(prepared.invoiceId,{signature:attacker.signMessageSync(message)}),/merchant/i);
  await f.service.authorize(prepared.invoiceId,{signature:owner.signMessageSync(message)});
  assert.equal(f.store.get(prepared.invoiceId)?.notificationAuthorized,true);
  const other=await f.service.prepare({...f.body,merchant:owner.address,notificationChatId:'123'},true);
  await assert.rejects(()=>f.service.authorize(other.invoiceId,{signature:owner.signMessageSync(message)}),/merchant/i);
  await request(f.app).post('/internal/notifications/claim').send({}).expect(403); f.store.close();
});
test('wrong chain and wrong deployed bytecode fail closed', async () => {
  const provider={send:async()=> '0x1', getCode:async()=> '0x6000'} as unknown as InvoiceProvider;
  const chain=new InvoiceChain(provider,31337,contract,0,1,keccak256('0x6000'));
  await assert.rejects(()=>chain.verify(),/wrong chain/);
  provider.send=async()=> '0x7a69'; provider.getCode=async()=> '0x';
  await assert.rejects(()=>chain.verify(),/bytecode/);
});

test('read-only fee endpoint derives createInvoice intent and rejects sender mismatch or raw RPC input',async()=>{
  const f=fixture();const prepared=await f.service.prepare(f.body,false);const methods:string[]=[];
  f.chain.provider.send=async(method,params)=>{
    methods.push(method);
    switch(method){
      case 'eth_chainId':return'0x7a69';
      case 'eth_getBlockByNumber':return{number:'0x1',hash:'0x'+'11'.repeat(32),gasLimit:'0x3938700',baseFeePerGas:'0x342770c0'};
      case 'eth_getBalance':return'0x56bc75e2d63100000';
      case 'eth_feeHistory':return{baseFeePerGas:['0x1','0x2']};
      case 'eth_gasPrice':return'0x695b5d36';
      case 'eth_maxPriorityFeePerGas':return'0x3b9aca00';
      case 'eth_getCode':return'0x6000';
      case 'eth_call':return'0x';
      case 'eth_estimateGas':{const tx=params[0] as {from:string;to:string;data:string;value:string};assert.equal(tx.from,merchant);assert.equal(tx.to,contract);assert.equal(tx.value,'0x0');assert.equal(new Interface(contractAbi).parseTransaction(tx)!.args[0],prepared.invoiceId);return'0x243ac';}
      default:assert.fail('No write RPC permitted: '+method);
    }
  };
  const response=await request(f.app).post(`/api/invoices/${prepared.invoiceId}/estimate`).send({kind:'create',from:merchant}).expect(200);
  assert.equal(response.body.sufficient,true);assert.equal(response.body.transaction.gasPrice,undefined);assert.equal(response.body.transaction.value,'0x0');
  assert.equal(response.body.finalGasEstimate,'148396');assert.equal(response.body.blockHash,'0x'+'11'.repeat(32));
  assert.equal(response.body.blockGasLimit,'60000000');assert.ok(Date.now()-response.body.estimatedAt<10000);
  const diagnostic=await request(f.app).post(`/api/invoices/${prepared.invoiceId}/provider-diagnostics`).send({kind:'create',from:merchant}).expect(200);
  assert.equal(diagnostic.body.backend['full.estimate'].value,'0x243ac');
  assert.equal(diagnostic.body.backend['minimal.call'].ok,true);
  await request(f.app).post(`/api/invoices/${prepared.invoiceId}/provider-diagnostics`).send({kind:'create',from:contract}).expect(409);
  await request(f.app).post(`/api/invoices/${prepared.invoiceId}/provider-diagnostics`).send({kind:'create',from:merchant,method:'eth_sendTransaction'}).expect(400);
  await request(f.app).post(`/api/invoices/${prepared.invoiceId}/estimate`).send({kind:'create',from:contract}).expect(409);
  await request(f.app).post(`/api/invoices/${prepared.invoiceId}/estimate`).send({kind:'create',from:merchant,data:'0x12345678'}).expect(400);
  await request(f.app).post(`/api/invoices/${prepared.invoiceId}/estimate`).send({kind:'pay',from:merchant}).expect(409);
  f.chain.provider.send=async()=>{throw{code:'CALL_EXCEPTION',message:'SECRET'};};
  const failed=await request(f.app).post(`/api/invoices/${prepared.invoiceId}/estimate`).send({kind:'create',from:merchant}).expect(502);assert.ok(!failed.text.includes('SECRET'));
  assert.ok(!methods.includes('eth_sendTransaction'));f.store.close();
});

test('local compatibility endpoint is closed by default and on public chains',async()=>{
 const f=fixture();f.chain.provider.send=async()=>assert.fail('No RPC on disabled endpoint');
 await request(f.app).post('/api/invoices/0x'+'ab'.repeat(32)+'/local-compatibility').send({kind:'create',from:merchant}).expect(403);
 const publicChain=new InvoiceChain({send:async()=>assert.fail('No public RPC')} as unknown as InvoiceProvider,1983,contract,0);
 const publicService=new InvoiceService(publicChain,f.store,'http://127.0.0.1:3000',true);
 await assert.rejects(()=>publicService.localCompatibility('invalid',{}),/local Hardhat/);f.store.close();
});
test('local compatibility route derives intent and buffers highest estimate including complete envelope',async()=>{
 const f=fixture();const service=new InvoiceService(f.chain,f.store,'http://127.0.0.1:3000',true);
 const app=createApp(new BlockchainService(new ReadRpcClient('http://invalid'),100),service,token);
 const prepared=await service.prepare(f.body,false);const methods:string[]=[];
 f.chain.provider.send=async(method,params)=>{
  methods.push(method);
  switch(method){
   case'web3_clientVersion':return'HardhatNetwork/3.22.0';
   case'hardhat_metadata':return{chainId:31337,instanceId:'0x'+'ab'.repeat(32),latestBlockHash:'0x'+'11'.repeat(32),latestBlockNumber:1};
   case'eth_chainId':return'0x7a69';
   case'eth_getBlockByNumber':return{number:params[0]==='0x0'?'0x0':'0x1',hash:'0x'+'11'.repeat(32),gasLimit:'0x3938700',baseFeePerGas:'0x342770c0'};
   case'eth_getBalance':return'0x56bc75e2d63100000';
   case'eth_getCode':return'0x6000';case'eth_call':return'0x';
   case'eth_feeHistory':return{baseFeePerGas:['0x1','0x2']};
   case'eth_gasPrice':return'0x695b5d36';case'eth_maxPriorityFeePerGas':return'0x3b9aca00';
   case'eth_estimateGas':return'gas' in (params[0] as object)?'0x2452d':'0x243ac';
   default:assert.fail('Unexpected non-read RPC '+method);
  }
 };
 const path=`/api/invoices/${prepared.invoiceId}/local-compatibility`;
 const result=await request(app).post(path).send({kind:'create',from:merchant}).expect(200);
 assert.equal(result.body.quote.gasEstimate,'148781');assert.equal(result.body.quote.gasLimit,'178538');
 assert.equal(result.body.quote.transaction.value,'0x0');assert.equal(result.body.backend['complete.call'].ok,true);
 await request(app).post(path).send({kind:'create',from:contract}).expect(409);
 await request(app).post(path).send({kind:'create',from:merchant,method:'eth_sendTransaction'}).expect(400);
 assert.ok(methods.every(method=>! /send|sign|reset|deploy/i.test(method)));f.store.close();
});

test('verified Telegram authorization state survives reads and cannot leak subscription/chat details',async()=>{
 const f=fixture(),owner=Wallet.createRandom();const prepared=await f.service.prepare({...f.body,merchant:owner.address,notificationChatId:'123'},true);
 const before=await f.service.read(prepared.invoiceId);assert.deepEqual(before.notificationAuthorization,{available:true,authorized:false});
 const signed=owner.signMessageSync(f.service.message(f.store.get(prepared.invoiceId)!));
 await request(f.app).post(`/api/invoices/${prepared.invoiceId}/authorize-notifications`).send({signature:signed}).expect(200);
 const result=await request(f.app).get(`/api/invoices/${prepared.invoiceId}`).expect(200);
 assert.deepEqual(result.body.notificationAuthorization,{available:true,authorized:true});assert.equal(result.body.notificationMessage,null);assert.equal(result.body.chatId,undefined);assert.equal(result.body.subscription,undefined);
 await request(f.app).post(`/api/invoices/${prepared.invoiceId}/authorize-notifications`).send({signature:'0x'+'00'.repeat(65)}).expect(403);assert.equal(f.store.get(prepared.invoiceId)!.notificationAuthorized,true);
 f.store.close();
});
test('notification signatures from another deployment cannot grant authorization',async()=>{
 const f=fixture(),owner=Wallet.createRandom();const prepared=await f.service.prepare({...f.body,merchant:owner.address,notificationChatId:'123'},true);
 const local=f.store.get(prepared.invoiceId)!;local.contractAddress=merchant;f.store.save(local);
 await request(f.app).post(`/api/invoices/${prepared.invoiceId}/authorize-notifications`).send({signature:owner.signMessageSync(f.service.message(local))}).expect(409);
 assert.equal(f.store.get(prepared.invoiceId)!.notificationAuthorized,false);f.store.close();
});
