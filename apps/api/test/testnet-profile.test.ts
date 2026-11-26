import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {selectVerifiedTestnetRpc,testnetProfile} from '../src/testnet-profile.js';
const artifact=JSON.parse(readFileSync(new URL('../../contracts/artifacts/contracts/QIEInvoicePayments.sol/QIEInvoicePayments.json',import.meta.url),'utf8'));
function reader(change=''){
 const methods:string[]=[];let closed=false;
 const receipt:{status:string;contractAddress:string;blockNumber:string;blockHash:string}={status:'0x1',contractAddress:testnetProfile.contractAddress,blockNumber:'0x'+testnetProfile.startBlock.toString(16),blockHash:testnetProfile.blockHash};
 if(change==='receipt')receipt.status='0x0';if(change==='address')receipt.contractAddress='0x'+'11'.repeat(20);if(change==='block')receipt.blockNumber='0x1';
 return{methods,get closed(){return closed;},destroy:()=>{closed=true;},getCode:async()=>change==='code'?'0x6000':artifact.deployedBytecode as string,
 send:async(method:string)=>{methods.push(method);if(change==='offline')throw Error('SECRET');if(method==='eth_chainId')return change==='chain'?'0x1':'0x7bf';if(method==='eth_getTransactionReceipt')return receipt;if(method==='eth_getBlockByNumber')return{hash:change==='canonical'?'0x'+'11'.repeat(32):testnetProfile.blockHash};assert.fail('No write or signing RPC permitted');}};
}
test('Testnet profile binds exact public deployment and verifies reads before startup',async()=>{
 const p=reader();assert.equal(await selectVerifiedTestnetRpc(()=>p),testnetProfile.rpcUrls[0]);assert.equal(p.closed,true);
 assert.deepEqual(p.methods,['eth_chainId','eth_getTransactionReceipt','eth_getBlockByNumber']);
});
test('startup-only availability failover selects RPC5 and closes both readers',async()=>{
 const primary=reader('offline'),backup=reader();const urls:string[]=[];
 assert.equal(await selectVerifiedTestnetRpc(url=>{urls.push(url);return url===testnetProfile.rpcUrls[0]?primary:backup;}),testnetProfile.rpcUrls[1]);
 assert.deepEqual(urls,[...testnetProfile.rpcUrls]);assert.ok(primary.closed&&backup.closed);
});
for(const kind of ['chain','code','receipt','address','block','canonical'])test(`wrong Testnet ${kind} fails closed instead of hiding behind backup`,async()=>{
 let calls=0;await assert.rejects(()=>selectVerifiedTestnetRpc(()=>{calls++;return reader(kind);}));assert.equal(calls,1);
});
test('explicit RPC override is restricted to official 4/5 and exhausted errors stay sanitized',async()=>{
 await assert.rejects(()=>selectVerifiedTestnetRpc(()=>assert.fail('No RPC'), 'https://rpc1mainnet.qie.digital/'));
 await assert.rejects(()=>selectVerifiedTestnetRpc(()=>reader('offline')),e=>e instanceof Error&&!e.message.includes('SECRET'));
 assert.equal(await selectVerifiedTestnetRpc(()=>reader(),testnetProfile.rpcUrls[1]),testnetProfile.rpcUrls[1]);
});
