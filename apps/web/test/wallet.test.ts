import assert from 'node:assert/strict';
import { test } from 'node:test';
import { keccak256, Interface, type Eip1193Provider } from 'ethers';
import { checkedWallet, buildAction, type WalletConfig } from '../src/wallet.js';
const address='0x0000000000000000000000000000000000000001';
const config:WalletConfig={chainId:31337,contractAddress:address,runtimeHash:keccak256('0x6000'),abi:[
  'function getInvoiceStatus(bytes32) view returns (uint8)',
  'function createInvoice(bytes32,address,uint256,uint256)',
],confirmations:1};
test('wrong-chain wallet is rejected before accounts, signing or contract calls',async()=>{
  const calls:string[]=[];
  const provider:Eip1193Provider={request:async args=>{calls.push(args.method);return '0x1';}};
  await assert.rejects(()=>checkedWallet(provider,config),/Wrong wallet chain/);
  assert.deepEqual(calls,['eth_chainId']);
});
test('wallet verification makes only chain/code reads; rejects wrong bytecode',async()=>{
  const calls:string[]=[];
  const provider:Eip1193Provider={request:async args=>{
    calls.push(args.method); if(args.method==='eth_chainId')return '0x7a69';
    if(args.method==='eth_getCode') return '0x6001'; throw new Error('Unexpected request');
  }};
  await assert.rejects(()=>checkedWallet(provider,config),/bytecode/);
  assert.ok(calls.every(method=>['eth_chainId','eth_getCode'].includes(method)));
});
test('deployment mismatch cannot request wallet signing',async()=>{
  const provider:Eip1193Provider={request:async()=>assert.fail('must not access wallet')};
  await assert.rejects(()=>buildAction(provider,config,{invoiceId:'0x'+'ab'.repeat(32),merchant:address,amountWei:'1',expiresAt:9999999999,chainId:1983,contractAddress:address},'pay'),/mismatch/);
});
test('a different connected merchant is rejected before constructing a create transaction',async()=>{
  const abi=new Interface(config.abi);
  const provider:Eip1193Provider={request:async args=>{
    switch(args.method){
      case 'eth_chainId':return '0x7a69';
      case 'eth_getCode':return '0x6000';
      case 'eth_accounts':return ['0x0000000000000000000000000000000000000002'];
      case 'eth_call':return abi.encodeFunctionResult('getInvoiceStatus',[0]);
      case 'eth_getBlockByNumber':return {number:'0x1',hash:'0x'+'11'.repeat(32),parentHash:'0x'+'22'.repeat(32),timestamp:'0x1',nonce:'0x0000000000000000',difficulty:'0x0',gasLimit:'0x1c9c380',gasUsed:'0x0',miner:address,extraData:'0x',transactions:[]};
      default:assert.fail('Unexpected wallet request: '+args.method);
    }
  }};
  await assert.rejects(()=>buildAction(provider,config,{invoiceId:'0x'+'ab'.repeat(32),merchant:address,amountWei:'1',expiresAt:9999999999,chainId:31337,contractAddress:address},'create'),/Only the merchant/);
});
test('an explicitly selected account that lost permission cannot trigger new authorization or signing',async()=>{
  const calls:string[]=[];
  const provider:Eip1193Provider={request:async args=>{
    calls.push(args.method);
    if(args.method==='eth_chainId')return '0x7a69';
    if(args.method==='eth_getCode')return '0x6000';
    if(args.method==='eth_accounts')return [];
    assert.fail('Must not request authorization or sign: '+args.method);
  }};
  await assert.rejects(()=>buildAction(provider,config,{invoiceId:'0x'+'ab'.repeat(32),merchant:address,amountWei:'1',expiresAt:9999999999,chainId:31337,contractAddress:address},'create',address),/no longer authorized/);
  assert.ok(calls.every(method=>['eth_chainId','eth_getCode','eth_accounts'].includes(method)));
});
