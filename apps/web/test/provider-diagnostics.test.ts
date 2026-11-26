import assert from 'node:assert/strict';
import test from 'node:test';
import { errorEvidence, probeProvider } from '../../api/src/invoices/provider-diagnostics.js';
import { compareProviders } from '../src/provider-diagnostics.js';
const tx = {from:'0x'+'11'.repeat(20),to:'0x'+'22'.repeat(20),data:'0x12345678',value:'0x0',chainId:'0x7a69',type:'0x2',gas:'0x2b79c',maxFeePerGas:'0xa3e9ab80',maxPriorityFeePerGas:'0x3b9aca00'};
test('captures nested codes and distinguishes echoed data without exposing secrets',()=>{
 const evidence=errorEvidence({code:-32603,message:'secret token https://secret.example execution reverted',data:tx.data,error:{code:-32602,message:'private key '+ 'ab'.repeat(32),data:'0x08c379a0'}},tx.data);
 assert.equal(evidence.classification,'revert'); // Existing fail-closed guard preserved.
 assert.equal(evidence.details[0]!.dataMatchesCalldata,true);
 assert.equal(evidence.details[1]!.standardRevertSelector,true);
 assert.equal(evidence.details[1]!.code,-32602);
 assert.doesNotMatch(JSON.stringify(evidence),/secret|private key|ababab/);
});
test('cycles and unknown error fields are bounded and withheld',()=>{
 const e:Record<string,unknown>={message:'seed phrase credentials',payload:{rawTransaction:'secret'}};e.cause=e;
 assert.doesNotMatch(JSON.stringify(errorEvidence(e,tx.data)),/seed phrase|credentials|rawTransaction|secret/);
});
test('probes full minimal complete estimates and identical calls even after revert',async()=>{
 const calls:Array<{method:string;params:unknown[]}>=[];
 const rpc={request:async(method:string,params:unknown[])=>{calls.push({method,params});if(method==='eth_estimateGas')throw{code:-32000,message:'execution reverted',data:tx.data};if(method==='eth_call')return'0x';if(method==='eth_getCode')return'0x6000';if(method==='eth_getBlockByNumber')return{number:'0x1',hash:'0x'+'11'.repeat(32)};return'0x7a69';}};
 const result=await probeProvider(rpc,tx,'0x1');
 assert.equal(calls.filter(x=>x.method==='eth_estimateGas').length,3);
 const estimates=calls.filter(x=>x.method==='eth_estimateGas');
 const simulations=calls.filter(x=>x.method==='eth_call');
 assert.deepEqual(estimates.map(x=>x.params[0]),simulations.map(x=>x.params[0]));
 assert.deepEqual(Object.keys(estimates[1]!.params[0] as object),['from','to','data','value']);
 assert.equal((result['minimal.call'] as {ok:boolean}).ok,true);
 assert.ok(calls.every(x=>['eth_chainId','eth_getBlockByNumber','eth_getCode','eth_getBalance','eth_estimateGas','eth_call'].includes(x.method)));
 const provider={request:({method,params}: {method:string;params?:unknown[]|Record<string,unknown>})=>rpc.request(method,params as unknown[])};
 const comparison=await compareProviders(tx,'0x1',provider,provider);assert.equal(comparison.sameProviderObject,true);
});


test('distinct providers preserve routing differences and rejected/revert evidence without authorization',async()=>{
 const methods:string[]=[];
 const make=(chain:string,fail:boolean)=>({request:async({method}:{method:string})=>{
  methods.push(method);
  if(method==='eth_chainId')return chain;
  if(method==='eth_call')throw{code:fail?4001:-32000,error:{message:'execution reverted',data:'0x08c379a0'}};
  if(method==='eth_estimateGas')throw{code:-32603,data:tx.data,message:'RPC request failed sensitive payload'};
  if(method==='eth_getCode')return'0x6000';
  if(method==='eth_getBlockByNumber')return{number:'0x1',hash:'0x'+(fail?'aa':'bb').repeat(32)};
  return'0x0';
 }});
 const result=await compareProviders(tx,'0x1',make('0x7a69',true),make('0x7bf',false));
 assert.equal(result.sameProviderObject,false);
 const a=result.eip6963 as Record<string,any>, b=result.windowQie as Record<string,any>;
 assert.notDeepEqual(a.chainBefore,b.chainBefore);assert.notDeepEqual(a.anchor,b.anchor);
 assert.equal(a['minimal.call'].error.classification,'rejected');
 assert.equal(b['minimal.call'].error.classification,'revert');
 assert.doesNotMatch(JSON.stringify(result),/sensitive payload/);
 assert.ok(methods.every(x=>! /sign|send|requestAccounts|switch|addEthereum/i.test(x)));
});
