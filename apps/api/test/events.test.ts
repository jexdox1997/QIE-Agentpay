import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Interface, keccak256 } from 'ethers';
import { contractAbi } from '../src/invoices/abi.js';
import { InvoiceChain, type InvoiceProvider } from '../src/invoices/chain.js';
const abi=new Interface(contractAbi), id='0x'+'ab'.repeat(32), hash='0x'+'cd'.repeat(32), blockHash='0x'+'ef'.repeat(32);
const merchant='0x0000000000000000000000000000000000000001', address='0x0000000000000000000000000000000000000002';
function fixture() {
  const encoded=abi.encodeEventLog(abi.getEvent('InvoiceCreated')!,[id,merchant,1000n,10000n,1n]);
  const log={...encoded,address,index:0,transactionHash:hash,blockHash,blockNumber:9,removed:false};
  const receipt={hash,blockHash,blockNumber:9,status:1,logs:[log]};
  const tx={chainId:31337n,to:address,from:merchant,value:0n,data:abi.encodeFunctionData('createInvoice',[id,merchant,1000n,10000n])};
  const provider={send:async()=> '0x7a69',getCode:async()=> '0x6000',getBlockNumber:async()=>10,
    getBlock:async()=>({hash:blockHash,timestamp:1}),getLogs:async()=>[log],getTransactionReceipt:async()=>receipt,getTransaction:async()=>tx,
    call:async({data}:{data:string})=>abi.parseTransaction({data})!.name==='getInvoiceStatus' ? abi.encodeFunctionResult('getInvoiceStatus',[1]) :
      abi.encodeFunctionResult('getInvoice',[[id,merchant,1000n,10000n,'0x'+'0'.repeat(40),0n,1]]),
  };
  const chain=new InvoiceChain(provider as unknown as InvoiceProvider,31337,address,0,1,keccak256('0x6000'));
  return {provider,chain,log,receipt,tx};
}
test('matching event, successful canonical receipt and contract state verify creation',async()=>{
  const {chain}=fixture();const invoice=await chain.snapshot(id);assert.equal(invoice.status,'unpaid');assert.equal(invoice.creation?.transactionHash,hash);
});
for(const variant of ['wrong contract','failed receipt','receipt mismatch','wrong transaction hash','reorg','removed log','wrong amount','insufficient confirmations'] as const) {
  test(`event verification rejects ${variant}`,async()=>{
    const f=fixture();
    if(variant==='wrong contract')f.provider.getLogs=async()=>[{...f.log,address:merchant}];
    if(variant==='failed receipt')f.provider.getTransactionReceipt=async()=>({...f.receipt,status:0});
    if(variant==='receipt mismatch')f.provider.getTransactionReceipt=async()=>({...f.receipt,logs:[]});
    if(variant==='wrong transaction hash')f.provider.getTransactionReceipt=async()=>({...f.receipt,hash:'0x'+'12'.repeat(32)});
    if(variant==='reorg')f.provider.getBlock=async()=>({hash:'0x'+'11'.repeat(32),timestamp:1});
    if(variant==='removed log')f.provider.getLogs=async()=>[{...f.log,removed:true}];
    if(variant==='wrong amount')f.provider.getLogs=async()=>[{...f.log,...abi.encodeEventLog(abi.getEvent('InvoiceCreated')!,[id,merchant,999n,10000n,1n])}];
    if(variant==='insufficient confirmations')f.provider.getBlockNumber=async()=>8;
    await assert.rejects(()=>f.chain.snapshot(id),/receipt/);
  });
}
test('transaction tracking distinguishes pending, failed, unverified and unrelated transactions',async()=>{
  const f=fixture();
  f.provider.getTransactionReceipt=async()=>null as unknown as typeof f.receipt;
  assert.equal((await f.chain.transaction(id,merchant,'1000',hash,'create')).status,'pending');
  f.provider.getTransactionReceipt=async()=>({...f.receipt,status:0});
  assert.equal((await f.chain.transaction(id,merchant,'1000',hash,'create')).status,'failed');
  f.provider.getTransactionReceipt=async()=>f.receipt;
  assert.equal((await f.chain.transaction(id,merchant,'1000',hash,'create')).status,'mined_unverified');
  f.provider.getTransaction=async()=>({...f.tx,data:'0x'});
  assert.equal((await f.chain.transaction(id,merchant,'1000',hash,'create')).status,'unrelated');
  f.provider.getTransaction=async()=>null as unknown as typeof f.tx;
  assert.equal((await f.chain.transaction(id,merchant,'1000',hash,'create')).status,'submitted_unverified');
});

test('submitted creation hash is only a hint and avoids history scans after full independent verification',async()=>{
 const f=fixture();f.provider.getLogs=async()=>assert.fail('Verified receipt hint should avoid history scan');
 const current=await f.chain.snapshot(id,[hash]);assert.equal(current.status,'unpaid');assert.equal(current.creation?.transactionHash,hash);
 f.provider.getTransactionReceipt=async()=>({...f.receipt,status:0});f.provider.getLogs=async()=>[];
 await assert.rejects(()=>f.chain.snapshot(id),/receipt/); // Cached hash is reverified, not cached success.
});
for(const variant of ['amount','merchant','receipt','canonical','confirmations','missing']as const)test(`bad receipt hint cannot confirm invoice: ${variant}`,async()=>{
 const f=fixture();f.provider.getLogs=async()=>[];
 if(variant==='amount')f.receipt.logs=[{...f.log,...abi.encodeEventLog(abi.getEvent('InvoiceCreated')!,[id,merchant,999n,10000n,1n])}];
 if(variant==='merchant')f.receipt.logs=[{...f.log,...abi.encodeEventLog(abi.getEvent('InvoiceCreated')!,[id,address,1000n,10000n,1n])}];
 if(variant==='receipt')f.provider.getTransactionReceipt=async()=>({...f.receipt,status:0});
 if(variant==='canonical')f.provider.getBlock=async()=>({hash:'0x'+'12'.repeat(32),timestamp:1});
 if(variant==='confirmations')f.provider.getBlockNumber=async()=>8;
 if(variant==='missing')f.provider.getTransactionReceipt=async()=>null as unknown as typeof f.receipt;
 await assert.rejects(()=>f.chain.snapshot(id,[hash]),/receipt/);
});
test('RPC log failures are sanitized, stage-specific HTTP errors rather than generic 500s',async()=>{
 const f=fixture();f.provider.getLogs=async()=>{throw{code:'TIMEOUT',message:'SECRET rpc credentials'};};
 await assert.rejects(()=>f.chain.snapshot(id),e=>e instanceof Error&&'status'in e&&e.status===504&&'code'in e&&e.code==='INVOICE_RPC_TIMEOUT'&&e.message.includes('eth_getLogs')&&!e.message.includes('SECRET'));
});

for(const variant of ['valid','payer','amount','timestamp','failed','missing']as const)test(`paid invoice receipt hints retain full payment verification: ${variant}`,async()=>{
 const f=fixture(),paidHash='0x'+'34'.repeat(32),payer='0x'+'03'.repeat(20);
 const paymentEvent=abi.encodeEventLog(abi.getEvent('InvoicePaid')!,[id,merchant,variant==='payer'?merchant:payer,variant==='amount'?999n:1000n,variant==='timestamp'?6n:5n]);
 const paymentLog={...f.log,...paymentEvent,index:1,transactionHash:paidHash};
 const paymentReceipt={...f.receipt,hash:paidHash,status:variant==='failed'?0:1,logs:[paymentLog]};
 f.provider.call=async({data})=>abi.parseTransaction({data})!.name==='getInvoiceStatus'?abi.encodeFunctionResult('getInvoiceStatus',[2]):abi.encodeFunctionResult('getInvoice',[[id,merchant,1000n,10000n,payer,5n,2]]);
 f.provider.getTransactionReceipt=async (requested?:string)=>requested===paidHash?(variant==='missing'?null as unknown as typeof f.receipt:paymentReceipt):f.receipt;
 f.provider.getLogs=async()=>[];
 if(variant==='valid'){
  const result=await f.chain.snapshot(id,[hash,paidHash]);assert.equal(result.status,'paid');assert.equal(result.payment?.transactionHash,paidHash);assert.equal(result.payer,payer);
 }else await assert.rejects(()=>f.chain.snapshot(id,[hash,paidHash]),/receipt/);
});
