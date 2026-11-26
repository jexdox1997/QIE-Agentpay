import assert from 'node:assert/strict';
import {test} from 'node:test';
import {inspectWalletFees} from '../src/fee-diagnostics.js';
test('wallet fee diagnostics preserve zero fees/rewards and make only read calls',async()=>{
 const methods:string[]=[];
 const report=await inspectWalletFees({request:async(method,params)=>{
  methods.push(method);
  switch(method){
   case'eth_chainId':return'0x7bf';
   case'eth_getBlockByNumber':return{number:'0x1',baseFeePerGas:'0x7'};
   case'eth_gasPrice':return'0x7';case'eth_maxPriorityFeePerGas':return'0x0';
   case'eth_feeHistory':assert.deepEqual(params,['0x4','latest',[50]]);return{oldestBlock:'0x0',baseFeePerGas:['0x7','0x7'],reward:[['0x0']]};
   default:assert.fail('No account, signature or transaction methods allowed');
  }
 }},1983);
 assert.deepEqual((report.results.eth_maxPriorityFeePerGas as any).value,{hex:'0x0',wei:'0'});
 assert.deepEqual((report.results.eth_feeHistory as any).value.reward,[[{hex:'0x0',wei:'0'}]]);
 assert.equal(methods.filter(method=>method==='eth_chainId').length,2);
});
test('wallet diagnostic exposes sanitized method codes without unknown messages or credentials',async()=>{
 const report=await inspectWalletFees({request:async(method)=>{if(method==='eth_chainId')return'0x7bf';throw{code:-32601,message:'SECRET https://token:private@example.com',error:{code:4200}};}},1983);
 assert.equal((report.results.eth_maxPriorityFeePerGas as any).error.details[0].code,-32601);
 assert.doesNotMatch(JSON.stringify(report),/SECRET|token:|private@example/);
});
test('wrong or changing chains abort wallet fee diagnostics',async()=>{
 await assert.rejects(()=>inspectWalletFees({request:async()=> '0x1'},1983),/chain could not be verified/);
 let chains=0;await assert.rejects(()=>inspectWalletFees({request:async(method)=>method==='eth_chainId'?(++chains===1?'0x7bf':'0x1'):null},1983),/chain changed/);
});
