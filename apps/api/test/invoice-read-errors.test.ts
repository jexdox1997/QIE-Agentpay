import assert from 'node:assert/strict';
import {test} from 'node:test';
import {guardInvoiceReads} from '../src/invoices/read-errors.js';
test('invoice RPC error logging preserves only whitelisted stage/codes',async()=>{
 const logs:string[]=[];const p=guardInvoiceReads({getLogs:async()=>{throw{code:'UNKNOWN_ERROR',message:'SECRET',info:{error:{code:-32005,message:'token PRIVATE'}}};}},line=>logs.push(line));
 await assert.rejects(()=>p.getLogs(),e=>e instanceof Error&&'status'in e&&e.status===503);
 assert.equal(JSON.parse(logs[0]!).method,'eth_getLogs');assert.equal(JSON.parse(logs[0]!).rpcCode,-32005);assert.doesNotMatch(logs.join(),/SECRET|PRIVATE|token/);
});
