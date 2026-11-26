import assert from 'node:assert/strict';
import {test} from 'node:test';
import type { Eip1193Provider } from 'ethers';
import {estimationFixture} from './estimate-support.js';
import {localCompatibilityQuote} from '../../api/src/invoices/local-compatibility.js';
import {validateLocalCompatibility} from '../src/local-compatibility.js';
import type {LocalEvidence} from '../src/local-compatibility.js';
async function fixture(kind:'create'|'pay'='create') {
 const f=estimationFixture('normal',kind); f.config.experimentalLocalCompatibility=true;
 let walletRevert=false,backendRevert=false,error:unknown={code:3,message:'unrecognized internal estimate failure'};
 const read=async(method:string,params:unknown[],wallet:boolean):Promise<unknown>=>{
  if(method==='web3_clientVersion')return'HardhatNetwork/3.22.0';
  if(method==='hardhat_metadata')return{chainId:31337,instanceId:'0x'+'ab'.repeat(32),latestBlockHash:f.block.hash,latestBlockNumber:1};
  if(method==='eth_estimateGas'){
   if(wallet){f.calls.push({method,params});throw error;}
   return 'gas' in (params[0] as object)?'0x2452d':'0x243ac';
  }
  if(method==='eth_call' && (params[0] as {data:string}).data===q.transaction.data && (wallet?walletRevert:backendRevert))throw{code:3,message:'execution reverted',data:'0x08c379a0'};
  if(method==='eth_getBlockByNumber'&&params[0]==='0x0')return{...f.block,number:'0x0',hash:'0x'+'22'.repeat(32)};
  return f.provider.request({method,params});
 };
 const q=await f.backend();
 const rpc={request:(method:string,params:unknown[])=>read(method,params,false)};
 const provider:Eip1193Provider={request:({method,params})=>read(method,(params??[])as unknown[],true)};
 const evidence=await localCompatibilityQuote(rpc,q);
 return{...f,provider,rpc,evidence,setWalletRevert:()=>walletRevert=true,setBackendRevert:()=>backendRevert=true,setError:(value:unknown)=>error=value,
   validate:(e:LocalEvidence=evidence,opted=true,brand:'qie'|'metamask'='qie')=>validateLocalCompatibility(provider,f.config,f.invoice,kind,f.account,brand,opted,e)};
}
for(const kind of ['create','pay']as const)test(`experimental local ${kind} is explicitly opted-in, simulated and never signed`,async()=>{
 const f=await fixture(kind);const result=await f.validate();
 assert.equal(result.estimationSource,'experimental-local');assert.equal(result.gasEstimate,'148781');assert.equal(result.gasLimit,'178538');
 assert.equal(result.transaction.gas,'0x2b96a');assert.equal(result.finalGasEstimate,'148781');
 assert.match(result.warnings[0]!,/EXPERIMENTAL LOCAL/);
 assert.ok(f.calls.every(c=>! /send|sign|requestAccounts|switch|addEthereum/i.test(c.method)));
});
test('requires opt-in and QIE identity; public chains are refused before RPC',async()=>{
 const f=await fixture();await assert.rejects(()=>f.validate(f.evidence,false));await assert.rejects(()=>f.validate(f.evidence,true,'metamask'));
 f.config.chainId=1983;f.invoice.chainId=1983;const before=f.calls.length;await assert.rejects(()=>f.validate());assert.equal(f.calls.length,before);
 const initial={...f.evidence.quote,transaction:{...f.evidence.quote.transaction,chainId:'0x7bf'}};
 await assert.rejects(()=>localCompatibilityQuote({request:async()=>assert.fail('No public-network RPC')},initial));
});
for(const error of [{code:3,message:'execution reverted'},{code:3,data:'0x08c379a0'},{code:3,data:'0xdeadbeef'},{code:3,error:{code:'CALL_EXCEPTION'}},{code:3,error:{code:4001}},{code:3,error:{message:'insufficient funds'}},{code:-32603},{code:3,error:{code:-32602}}])test(`rejects genuine or ambiguous error evidence ${JSON.stringify(error)}`,async()=>{
 const f=await fixture();f.setError(error);await assert.rejects(()=>f.validate());
});
for(const transport of ['wallet','backend']as const)test(`${transport} contract simulation revert is never suppressed`,async()=>{
 const f=await fixture();if(transport==='wallet'){f.setWalletRevert();await assert.rejects(()=>f.validate());}
 else{f.setBackendRevert();await assert.rejects(()=>localCompatibilityQuote(f.rpc,f.evidence.quote));}
});
const mutations:Record<string,(e:LocalEvidence)=>void>={
 stale:e=>e.collectedAt=Date.now()-31000,oldQuote:e=>e.quote.estimatedAt=Date.now()-31000,
 genesis:e=>(e.backend.genesis as any).value.hash='0x'+'ff'.repeat(32),
 anchor:e=>(e.backend.anchor as any).value.hash='0x'+'ff'.repeat(32),
 latest:e=>(e.backend.latest as any).value.hash='0x'+'ff'.repeat(32),
 headAfter:e=>(e.backend.headAfter as any).value.hash='0x'+'ff'.repeat(32),
 code:e=>(e.backend.codeHash as any).value='0x'+'ff'.repeat(32),
 balance:e=>(e.backend.balance as any).value='0x1',pendingBalance:e=>(e.backend.pendingBalance as any).value='0x1',
 chain:e=>(e.backend.chainAfter as any).value='0x7bf',
 simulation:e=>(e.backend['full.call'] as any).ok=false,
 minimalSimulation:e=>(e.backend['minimal.call'] as any).value='unexpected',
 estimate:e=>(e.backend['minimal.estimate'] as any).ok=false,
 higherEstimate:e=>(e.backend['complete.estimate'] as any).value='0xffffff',
 sender:e=>e.quote.transaction.from='0x'+'33'.repeat(20),recipient:e=>e.quote.transaction.to='0x'+'33'.repeat(20),
 calldata:e=>e.quote.transaction.data='0x12345678',value:e=>e.quote.transaction.value='0x1',gas:e=>e.quote.transaction.gas='0x1',
};
for(const[name,mutate]of Object.entries(mutations))test(`local exception rejects ${name} evidence mismatch`,async()=>{
 const f=await fixture();mutate(f.evidence);await assert.rejects(()=>f.validate());
});


test('local capability requires loopback RPC, web origin and listener, not just chain ID',async()=>{
 const {localCompatibilityEnabled:enabled}=await import('../../api/src/invoices/local-compatibility.js');
 assert.equal(enabled(31337,'http://127.0.0.1:8545','http://127.0.0.1:3000','127.0.0.1'),true);
 for(const args of [
  [1983,'http://127.0.0.1:8545','http://localhost:3000','127.0.0.1'],
  [31337,'https://rpc.example','http://localhost:3000','127.0.0.1'],
  [31337,'http://127.0.0.1:8545','https://app.example','127.0.0.1'],
  [31337,'http://127.0.0.1:8545','http://localhost:3000','0.0.0.0'],
  [31337,'http://localhost.evil:8545','http://localhost:3000','127.0.0.1'],
  [31337,'http://user:password@localhost:8545','http://localhost:3000','127.0.0.1'],
 ]as const)assert.equal(enabled(args[0],args[1],args[2],args[3]),false);
});
for(const change of ['client','fork','instance','chain','head']as const)test(`non-Hardhat or changed ${change} blocks backend compatibility`,async()=>{
 const f=await fixture();let reads=0;
 const rpc={request:async(method:string,params:unknown[])=>{
  if(method==='web3_clientVersion'&&change==='client')return'Geth/1.0';
  const value=await f.rpc.request(method,params);
  if(method==='hardhat_metadata'){
   reads++;const metadata=value as Record<string,unknown>;
   if(change==='fork')metadata.forkedNetwork={chainId:1};
   if(change==='chain')metadata.chainId=1983;
   if(change==='instance'&&reads>1)metadata.instanceId='0x'+'ff'.repeat(32);
   if(change==='head'&&reads>1)metadata.latestBlockHash='0x'+'ff'.repeat(32);
  }return value;
 }};
 await assert.rejects(()=>localCompatibilityQuote(rpc,f.evidence.quote));
});


test('backend re-estimates after changing gas until the buffered complete envelope stabilizes',async()=>{
 const f=await fixture();const values=[148781n,148853n,148867n,148870n,148870n];let index=0;
 const rpc={request:async(method:string,params:unknown[])=>{
  if(method==='eth_estimateGas'&&'gas' in (params[0]as object))return'0x'+values[index++]!.toString(16);
  return f.rpc.request(method,params);
 }};
 const evidence=await localCompatibilityQuote(rpc,await f.backend());
 assert.equal(index,5);assert.equal(evidence.quote.gasEstimate,'148870');assert.equal(evidence.quote.gasLimit,'178644');
 assert.equal(evidence.quote.finalGasEstimate,'148870');
});
test('unbounded growth of complete-envelope estimate fails closed after eight passes',async()=>{
 const f=await fixture();let count=0;
 const rpc={request:async(method:string,params:unknown[])=>{
  if(method==='eth_estimateGas'&&'gas' in (params[0]as object)){count++;return'0x'+(BigInt((params[0]as{gas:string}).gas)+1000n).toString(16);}
  return f.rpc.request(method,params);
 }};
 const initial=await f.backend();
 await assert.rejects(()=>localCompatibilityQuote(rpc,initial),/did not stabilize/);
 assert.equal(count,8);
});

