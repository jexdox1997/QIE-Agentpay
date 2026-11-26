import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BrowserProvider } from 'ethers';
import { estimateTransaction, FeeDiagnosticError, type BaseTransaction } from '../../api/src/invoices/fee-estimate.js';
import { estimatedRequest } from '../src/transaction.js';
const from='0x0000000000000000000000000000000000000001',to='0x0000000000000000000000000000000000000002';
const input:BaseTransaction={from,to,data:'0x12345678'+'00'.repeat(32),value:'0',chainId:31337};
export function feeFixture() {
  const calls:Array<{method:string;params:unknown[]}>=[];
  const state={chain:'0x7a69',baseFee:'0x342770c0' as string|null,balance:'0x56bc75e2d63100000',pending:'0x56bc75e2d63100000',gas:'0x243ac',history:true,tip:true};
  const request=async(method:string,params:unknown[]):Promise<unknown>=>{
    calls.push({method,params});
    switch(method){
      case 'eth_chainId':return state.chain;
      case 'eth_getBlockByNumber':return {number:'0x1',gasLimit:'0x3938700',baseFeePerGas:state.baseFee};
      case 'eth_getBalance':return params[1]==='pending'?state.pending:state.balance;
      case 'eth_feeHistory':if(!state.history)throw{code:-32601,message:'SECRET'};return{baseFeePerGas:['0x1','0x2']};
      case 'eth_gasPrice':return'0x695b5d36';
      case 'eth_maxPriorityFeePerGas':if(!state.tip)throw{code:-32601,message:'SECRET'};return'0x3b9aca00';
      case 'eth_estimateGas':return state.gas;
      default:assert.fail('Must never sign, send or change state: '+method);
    }
  };
  return {state,request,calls};
}
test('EIP-1559 request contains explicit sender, zero value, gas buffer and nonconflicting fees',async()=>{
  const f=feeFixture(),q=await estimateTransaction(f,input),tx=q.transaction;
  assert.equal(tx.from,from);assert.equal(tx.to,to);assert.equal(tx.data,input.data);assert.equal(tx.value,'0x0');assert.equal(tx.chainId,'0x7a69');
  assert.equal(tx.type,'0x2');assert.equal(tx.gasPrice,undefined);assert.equal(BigInt(tx.maxFeePerGas!),2750000000n);assert.equal(BigInt(tx.maxPriorityFeePerGas!),1000000000n);
  assert.equal(q.gasEstimate,'148396');assert.equal(q.gasLimit,'178076');assert.equal(q.requiredWei,(178076n*2750000000n).toString());assert.equal(q.sufficient,true);
  assert.equal(f.calls.filter(c=>c.method==='eth_estimateGas').length,2);assert.deepEqual(f.calls.filter(c=>c.method==='eth_estimateGas')[1]!.params,[tx]);
});
test('ethers serializes the same exact request shown in the preview without contacting a wallet',async()=>{
  const q=await estimateTransaction(feeFixture(),input);
  const provider=new BrowserProvider({request:async()=>assert.fail('Serialization must not contact wallet')});
  try{assert.deepEqual(provider.getRpcTransaction(estimatedRequest(q)),q.transaction);}finally{provider.destroy();}
});
test('mixed-case public addresses normalize exactly as the outgoing ethers JSON-RPC request',async()=>{
  const q=await estimateTransaction(feeFixture(),{...input,from:'0x745DEC0F5766fe154EFDeD735FC628023BF20863',to:'0x5FbDB2315678afecb367f032d93F642f64180aa3'});
  const provider=new BrowserProvider({request:async()=>assert.fail('No RPC during serialization')});
  try{assert.deepEqual(provider.getRpcTransaction(estimatedRequest(q)),q.transaction);}finally{provider.destroy();}
});
test('legacy fee mode excludes both EIP-1559 fields',async()=>{
  const f=feeFixture();f.state.baseFee=null;const q=await estimateTransaction(f,input);
  assert.equal(q.transaction.type,'0x0');assert.ok(q.transaction.gasPrice);assert.equal(q.transaction.maxFeePerGas,undefined);assert.equal(q.transaction.maxPriorityFeePerGas,undefined);
});
test('feeHistory absence is a warning, not an unavailable-fee failure',async()=>{
  const f=feeFixture();f.state.history=false;const q=await estimateTransaction(f,input);
  assert.equal(q.feeHistorySupported,false);assert.ok(q.transaction.maxFeePerGas);assert.ok(!q.warnings.join().includes('SECRET'));
});
test('missing tip RPC falls back explicitly to gasPrice minus baseFee',async()=>{
  const f=feeFixture();f.state.tip=false;const q=await estimateTransaction(f,input);
  assert.equal(BigInt(q.transaction.maxPriorityFeePerGas!),BigInt('0x695b5d36')-875000000n);assert.ok(q.warnings.length>0);
});
test('zero base fee is valid for a type-2 request when a positive tip is available',async()=>{
  const f=feeFixture();f.state.baseFee='0x0';const q=await estimateTransaction(f,input);assert.equal(q.transaction.type,'0x2');assert.equal(BigInt(q.transaction.maxFeePerGas!),1000000000n);
});
test('funding includes both transaction value and maximum fee, considering pending balance',async()=>{
  const f=feeFixture();f.state.pending='0x0';const q=await estimateTransaction(f,{...input,value:'1000'});
  assert.equal(q.requiredWei,(BigInt(q.maximumFeeWei)+1000n).toString());assert.equal(q.sufficient,false);
});
test('wrong chain fails before balance reads or estimates',async()=>{
  const f=feeFixture();f.state.chain='0x1';await assert.rejects(()=>estimateTransaction(f,input),/wrong RPC chain/);assert.deepEqual(f.calls.map(c=>c.method),['eth_chainId']);
});
test('estimation failures retain the RPC stage and withhold arbitrary upstream data',async()=>{
  const f=feeFixture();const request=async(method:string,params:unknown[])=>{if(method==='eth_estimateGas')throw{code:'CALL_EXCEPTION',message:'SECRET signed payload'};return f.request(method,params);};
  await assert.rejects(()=>estimateTransaction({request},input),e=>e instanceof FeeDiagnosticError&&e.stage==='eth_estimateGas'&&!e.message.includes('SECRET'));
});
test('oversized gas and conflicting fee fields cannot reach submission',async()=>{
  const f=feeFixture();f.state.gas='0x3938700';await assert.rejects(()=>estimateTransaction(f,input),/buffered gas/);
  const q=await estimateTransaction(feeFixture(),input);q.transaction.gasPrice='0x1';assert.throws(()=>estimatedRequest(q),/Conflicting/);
});
test('RPC chain changes during reads invalidate the quote',async()=>{
  const f=feeFixture();let chains=0;await assert.rejects(()=>estimateTransaction({request:async(m,p)=>m==='eth_chainId'&&++chains>1?'0x1':f.request(m,p)},input),/changed during/);
});

function lowFeeQie(tip:unknown='0x0',price:unknown='0x7'){
 const f=feeFixture();f.state.chain='0x7bf';f.state.baseFee='0x7';
 return{...f,request:async(method:string,params:unknown[])=>{
  if(method==='eth_gasPrice'){if(price instanceof Error)throw{code:-32601};return price;}
  if(method==='eth_maxPriorityFeePerGas'){if(tip&&typeof tip==='object')throw tip;return tip;}
  return f.request(method,params);
 }};
}
const qieInput={...input,chainId:1983};
test('QIE Testnet accepts explicit zero priority at 7 wei base/gas price without fee inflation',async()=>{
 const q=await estimateTransaction(lowFeeQie(),qieInput);
 assert.equal(q.transaction.type,'0x2');assert.equal(q.transaction.maxPriorityFeePerGas,'0x0');assert.equal(q.transaction.maxFeePerGas,'0xe');assert.equal(q.transaction.gasPrice,undefined);
 assert.equal(q.maximumFeeWei,(BigInt(q.gasLimit)*14n).toString());assert.equal(q.estimatedFeeWei,(BigInt(q.gasEstimate)*7n).toString());
});
for(const error of [{code:-32601},{code:4200},{code:-32603}])test(`QIE Testnet unavailable tip method ${error.code} can infer zero from equal positive gas/base fees`,async()=>{
 const q=await estimateTransaction(lowFeeQie(error),qieInput);
 assert.equal(q.transaction.maxPriorityFeePerGas,'0x0');assert.equal(q.transaction.maxFeePerGas,'0xe');assert.match(q.warnings.join('\n'),/using a zero tip/);
});
test('equal-fee fallback works without feeHistory but never invents a tip if gas price is unavailable',async()=>{
 const f=lowFeeQie({code:-32601});f.state.history=false;
 const q=await estimateTransaction(f,qieInput);assert.equal(q.feeHistorySupported,false);assert.equal(q.transaction.maxPriorityFeePerGas,'0x0');
 await assert.rejects(()=>estimateTransaction(lowFeeQie({code:-32601},new Error()),qieInput),/Fee selection/);
 const direct=await estimateTransaction(lowFeeQie('0x0',new Error()),qieInput);assert.equal(direct.transaction.maxPriorityFeePerGas,'0x0');
});
for(const price of ['0x0','0x6',null])test(`missing priority with gas price ${price} below base or missing stays blocked`,async()=>{
 await assert.rejects(()=>estimateTransaction(lowFeeQie({code:-32601},price),qieInput),/Fee selection/);
});
for(const error of [{code:4001},{code:'CALL_EXCEPTION'},{code:4900},{code:'TIMEOUT'},{code:-32603,error:{message:'execution reverted'}}])test(`zero-tip fallback cannot suppress rejection/revert/disconnect/timeout ${error.code}`,async()=>{
 await assert.rejects(()=>estimateTransaction(lowFeeQie(error),qieInput),/Fee selection/);
});
for(const tip of [null,0,'0x','-1'])test(`malformed priority ${tip} is not silently treated as zero`,async()=>{
 await assert.rejects(()=>estimateTransaction(lowFeeQie(tip),qieInput),/Fee selection/);
});
test('equal-fee exception is not enabled on Hardhat or for zero base/gas fees',async()=>{
 const f=lowFeeQie({code:-32601});f.state.chain='0x7a69';
 await assert.rejects(()=>estimateTransaction(f,input),/Fee selection/);
 const zero=lowFeeQie({code:-32601},'0x0');zero.state.baseFee='0x0';await assert.rejects(()=>estimateTransaction(zero,qieInput),/Fee selection/);
});
test('a genuine contract simulation revert after zero-tip selection is still blocking',async()=>{
 const f=lowFeeQie({code:-32601});
 await assert.rejects(()=>estimateTransaction({request:async(method,params)=>{if(method==='eth_estimateGas')throw{code:'CALL_EXCEPTION'};return f.request(method,params);}},qieInput),e=>e instanceof FeeDiagnosticError&&e.stage==='eth_estimateGas'&&e.reason==='revert');
});
