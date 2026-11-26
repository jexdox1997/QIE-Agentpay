import assert from 'node:assert/strict';
import {test} from 'node:test';
import {previewTransaction,compatibleEstimateFailure,WalletGasEstimateError} from '../src/transaction.js';
import {validateBackendEstimate} from '../src/backend-estimate.js';
import {safeFeeError,type TransactionEstimate} from '../../api/src/invoices/fee-estimate.js';
import {estimationFixture} from './estimate-support.js';
test('QIE retries only a read-only minimal envelope and keeps full gas/fees for later wallet approval',async()=>{
  const f=estimationFixture('minimal');const q=await previewTransaction(f.provider,f.config,f.invoice,'create',f.account,'qie');
  assert.equal(q.estimationSource,'wallet-compatible-minimal');assert.ok(q.transaction.maxFeePerGas);assert.ok(q.transaction.gas);assert.equal(q.transaction.chainId,'0x7a69');
  const attempts=f.calls.filter(c=>c.method==='eth_estimateGas');assert.equal(attempts.length,3);
  assert.deepEqual(Object.keys((attempts[1]!.params as unknown[])[0] as object).sort(),['data','from','to','value']);
});
test('MetaMask receives no QIE compatibility retry',async()=>{
  const f=estimationFixture('generic');await assert.rejects(()=>previewTransaction(f.provider,f.config,f.invoice,'create',f.account,'metamask'));
  assert.equal(f.calls.filter(c=>c.method==='eth_estimateGas').length,1);
});
for(const mode of ['revert','funds','rejected'])test(`${mode} prevents compatibility retries and backend eligibility`,async()=>{
  const f=estimationFixture(mode);await assert.rejects(()=>previewTransaction(f.provider,f.config,f.invoice,'create',f.account,'qie'),e=>!compatibleEstimateFailure(e));
  assert.equal(f.calls.filter(c=>c.method==='eth_estimateGas').length,1);
});
for(const kind of ['create','pay']as const)test(`validated backend ${kind} fallback independently simulates through wallet without signing`,async()=>{
  const f=estimationFixture('unsupported',kind);let error:unknown;
  try{await previewTransaction(f.provider,f.config,f.invoice,kind,f.account,'qie');}catch(e){error=e;}
  assert.ok(error instanceof WalletGasEstimateError&&compatibleEstimateFailure(error));
  const result=await validateBackendEstimate(f.provider,f.config,f.invoice,kind,f.account,await f.backend(),'backend-fallback',error.attempts);
  assert.equal(result.estimationSource,'backend-fallback');assert.equal(result.sufficient,true);assert.match(result.warnings[0]!,/BACKEND FALLBACK/);
  assert.ok(f.calls.some(c=>c.method==='eth_call'&&Array.isArray(c.params)&&(c.params[0]as{gas?:unknown}).gas));
});
test('a generic wallet error stays classified as unavailable, not falsely proven unsupported',async()=>{
  const f=estimationFixture('generic');await assert.rejects(()=>previewTransaction(f.provider,f.config,f.invoice,'create',f.account,'qie'),e=>e instanceof WalletGasEstimateError&&e.reason==='rpc'&&!e.message.includes('SECRET'));
});
test('wrapped revert and funds errors are classified before generic or unsupported errors',()=>{
  assert.equal(safeFeeError('eth_estimateGas',{code:-32603,info:{error:{code:-32000,message:'SECRET execution reverted'}}}).reason,'revert');
  assert.equal(safeFeeError('eth_estimateGas',{code:-32603,data:{originalError:{message:'insufficient funds SECRET'}}}).reason,'funds');
});
test('older backend versions lacking validation metadata fail closed with a restart instruction',async()=>{
  const f=estimationFixture();const q=await f.backend();Reflect.deleteProperty(q,'estimatedAt');
  await assert.rejects(()=>validateBackendEstimate(f.provider,f.config,f.invoice,'create',f.account,q,'backend-fallback',[]),/Restart only the updated API/);
});
const tampers:Record<string,(q:TransactionEstimate)=>void>={
  sender:q=>{q.transaction.from='0x'+'03'.repeat(20);},recipient:q=>{q.transaction.to='0x'+'03'.repeat(20);},
  calldata:q=>{q.transaction.data='0x12345678';},value:q=>{q.transaction.value='0x1';},chain:q=>{q.transaction.chainId='0x7bf';},
  gas:q=>{q.transaction.gas='0x1';},buffer:q=>{q.gasLimit='1';},finalEstimate:q=>{q.finalGasEstimate='999999999';},
  feeConflict:q=>{q.transaction.gasPrice='0x1';},feeCap:q=>{q.transaction.maxFeePerGas='0x1';},tip:q=>{q.transaction.maxPriorityFeePerGas='0x1';},
  feeTotal:q=>{q.maximumFeeWei='1';},required:q=>{q.requiredWei='1';},estimateFee:q=>{q.estimatedFeeWei='1';},
  balance:q=>{q.balanceWei='0';},pending:q=>{q.pendingBalanceWei='0';},fundedFlag:q=>{q.sufficient=false;},
  oldQuote:q=>{q.estimatedAt=Date.now()-61000;},missingAnchor:q=>{q.blockHash=null;},differentBlock:q=>{q.blockHash='0x'+'22'.repeat(32);},
  blockLimit:q=>{q.blockGasLimit='1';},nonce:q=>{Object.assign(q.transaction,{nonce:'0x0'});},
};
for(const[name,tamper]of Object.entries(tampers))test(`fallback rejects tampered ${name}`,async()=>{
  const f=estimationFixture();const q=await f.backend();tamper(q);
  await assert.rejects(()=>validateBackendEstimate(f.provider,f.config,f.invoice,'create',f.account,q,'backend-fallback',[]));
});
for(const change of ['code','chain','accounts','balance','execution']as const)test(`independent wallet ${change} failure blocks backend fallback`,async()=>{
  const f=estimationFixture();const q=await f.backend();
  if(change==='code')f.state.code='0x';if(change==='chain')f.state.chain='0x1';if(change==='accounts')f.state.authorized=false;
  if(change==='balance')f.state.pending='0x0';if(change==='execution')f.state.revertCall=true;
  await assert.rejects(()=>validateBackendEstimate(f.provider,f.config,f.invoice,'create',f.account,q,'backend-fallback',[]));
});

test('all estimation compatibility sources are rejected on Testnet before RPC access',async()=>{
 const f=estimationFixture();f.config.chainId=1983;f.invoice.chainId=1983;const q=await f.backend();
 for(const source of ['backend-fallback','wallet-compatible-minimal','experimental-local']as const){
  await assert.rejects(()=>validateBackendEstimate({request:async()=>assert.fail('No Testnet compatibility RPC')},f.config,f.invoice,'create',f.account,q,source,[]));
 }
});
test('Testnet QIE estimation failure cannot trigger a stripped minimal-envelope retry',async()=>{
 const f=estimationFixture('unsupported');f.config.chainId=1983;f.invoice.chainId=1983;f.state.chain='0x7bf';
 await assert.rejects(()=>previewTransaction(f.provider,f.config,f.invoice,'create',f.account,'qie'));
 assert.equal(f.calls.filter(call=>call.method==='eth_estimateGas').length,1);
});
