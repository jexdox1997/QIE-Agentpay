import assert from 'node:assert/strict';
import {it} from 'node:test';
import {selectTestnetRpc,TESTNET_PRIMARY_RPC,TESTNET_BACKUP_RPC} from '../scripts/testnet-rpc.ts';
it('primary is chain-verified and pinned without touching backup or credentials',async()=>{
 const urls:string[]=[];const result=await selectTestnetRpc({},url=>{urls.push(url);return{send:async()=> '0x7bf',destroy:()=>assert.fail('Selected provider must stay pinned')};});
 assert.equal(result.slot,'primary');assert.deepEqual(urls,[TESTNET_PRIMARY_RPC]);
});
it('initial transport failure selects a chain-verified backup and destroys the failed provider',async()=>{
 const urls:string[]=[],destroyed:string[]=[];
 const result=await selectTestnetRpc({},url=>{urls.push(url);return{send:async()=>{if(url===TESTNET_PRIMARY_RPC)throw Error('PRIVATE provider details');return'0x7bf';},destroy:()=>{destroyed.push(url);}};});
 assert.equal(result.slot,'backup');assert.deepEqual(urls,[TESTNET_PRIMARY_RPC,TESTNET_BACKUP_RPC]);assert.deepEqual(destroyed,[TESTNET_PRIMARY_RPC]);
});
it('wrong chain fails closed without attempting backup',async()=>{
 let calls=0;await assert.rejects(()=>selectTestnetRpc({},()=>({send:async()=>{calls++;return'0x7c6';},destroy:()=>{}})),/1983/);assert.equal(calls,1);
});
it('exhausted RPCs report a fixed safe error',async()=>{
 await assert.rejects(()=>selectTestnetRpc({},()=>({send:async()=>{throw Error('SECRET');},destroy:()=>{}})),error=>error instanceof Error&&!error.message.includes('SECRET'));
});
for(const url of ['http://rpc4testnet.qie.digital','https://user:secret@rpc4testnet.qie.digital','https://rpc4testnet.qie.digital/?token=secret'])it('unsafe RPC URLs rejected before any reads '+url.split(':')[0],async()=>{
 await assert.rejects(()=>selectTestnetRpc({QIE_TESTNET_RPC_URL:url},()=>assert.fail('No RPC permitted')));
});
