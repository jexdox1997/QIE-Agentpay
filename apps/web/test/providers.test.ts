import assert from 'node:assert/strict';
import { test } from 'node:test';
import { WalletRegistry, type WalletHost, type WalletKind } from '../src/providers.js';
import { requestConfiguredNetwork, networkSupportText } from '../src/networks.js';
import { WalletConnection } from '../src/connection.js';
import { buildAction, type WalletConfig } from '../src/wallet.js';
import { Interface, keccak256 } from 'ethers';
class Host extends EventTarget implements WalletHost { qie?: WalletHost['qie']; ethereum?: WalletHost['ethereum'] }
const announce=(host:Host,rdns:string,provider:unknown)=>host.dispatchEvent(new CustomEvent('eip6963:announceProvider',{detail:{info:{rdns},provider}}));
test('EIP-6963 independently selects QIE and MetaMask even when QIE spoofs isMetaMask',()=>{
  const host=new Host(),qie={isMetaMask:true,request:async()=>assert.fail('Discovery must not access wallet')},mm={request:async()=>assert.fail('Discovery must not access wallet')};
  host.qie=qie;host.ethereum=qie;const registry=new WalletRegistry(host,()=>{});
  announce(host,'me.qiewallet',qie);announce(host,'io.metamask',mm);
  assert.equal(registry.get('qie')?.provider,qie);assert.equal(registry.get('metamask')?.provider,mm);registry.dispose();
});
test('window.qie fallback does not capture a distinct MetaMask provider',()=>{
  const host=new Host(),qie={request:async()=>[]},mm={request:async()=>[]};host.qie=qie;host.ethereum=mm;
  const registry=new WalletRegistry(host,()=>{});assert.equal(registry.get('qie')?.provider,qie);assert.equal(registry.get('metamask'),undefined);
  announce(host,'io.metamask',mm);assert.equal(registry.get('metamask')?.provider,mm);registry.dispose();
});
test('an unidentified ethereum provider is never silently branded as QIE or MetaMask',()=>{
  const host=new Host();host.ethereum={request:async()=>assert.fail('No RPC')};const registry=new WalletRegistry(host,()=>{});
  registry.discover();assert.equal(registry.get('qie'),undefined);assert.equal(registry.get('metamask'),undefined);registry.dispose();
});
test('late announcements, duplicate announcements and cleanup are handled without prompting',()=>{
  const host=new Host(),qie={request:async()=>assert.fail('No RPC')};let changes=0;
  const registry=new WalletRegistry(host,()=>{changes++;});assert.equal(registry.get('qie'),undefined);
  announce(host,'me.qiewallet',qie);announce(host,'me.qiewallet',qie);assert.equal(registry.get('qie')?.provider,qie);
  registry.dispose();const before=changes;announce(host,'me.qiewallet',qie);assert.equal(changes,before);
});
test('QIE identity cannot be reselected through an announcement claiming MetaMask for the same object',()=>{
  const host=new Host(),qie={request:async()=>[]};host.qie=qie;
  const registry=new WalletRegistry(host,()=>{});announce(host,'io.metamask',qie);
  assert.equal(registry.get('metamask'),undefined);assert.equal(registry.get('qie')?.provider,qie);registry.dispose();
});
test('QIE empty account event disconnects immediately even if eth_accounts has a stale grant',async()=>{
  const handlers=new Map<string,(...args:unknown[])=>void>();let reads=0;
  const account='0x0000000000000000000000000000000000000001';
  const session=new WalletConnection({on:(event,fn)=>handlers.set(event,fn),removeListener:(event)=>handlers.delete(event),request:async({method})=>{
    reads++;if(method==='eth_accounts')return[account];if(method==='eth_chainId')return'0x7bf';if(method==='eth_getBalance')return'0x1';assert.fail(method);
  }},()=>{});
  await session.refresh();const before=reads;handlers.get('accountsChanged')!([]);
  assert.equal(session.state.address,null);assert.equal(session.state.balance,null);assert.equal(reads,before);session.dispose();assert.equal(handlers.size,0);
});
test('events from a disposed provider cannot read or overwrite the selected wallet even with broken listener removal',async()=>{
  const handlers=new Map<string,(...args:unknown[])=>void>();let reads=0;
  const session=new WalletConnection({on:(event,fn)=>handlers.set(event,fn),removeListener:()=>{},request:async({method})=>{
    reads++;if(method==='eth_accounts')return[];assert.fail(method);
  }},()=>{});
  await session.refresh();session.dispose();const before=reads;handlers.get('chainChanged')!('0x1');handlers.get('connect')!({chainId:'0x7bf'});handlers.get('accountsChanged')!(['0x0000000000000000000000000000000000000001']);
  await new Promise(resolve=>setImmediate(resolve));assert.equal(reads,before);
});
test('QIE Testnet hidden-chain error gives toggle guidance without attempting add-chain',async()=>{
  const methods:string[]=[];await assert.rejects(()=>requestConfiguredNetwork({request:async({method})=>{
    methods.push(method);if(method==='eth_chainId')return'0x7c6';throw{code:4902,message:'SECRET'};
  }},'qie',1983),/testnet toggle/);assert.deepEqual(methods,['eth_chainId','wallet_switchEthereumChain']);
});
test('network setup is unnecessary when reported chain already matches numerically',async()=>{
  const methods:string[]=[];await requestConfiguredNetwork({request:async({method})=>{methods.push(method);return'0x7BF';}},'qie',1983);
  assert.deepEqual(methods,['eth_chainId']);
});
test('Hardhat is not presumed supported; only an explicit request may try add and verify it',async()=>{
  const methods:string[]=[];let chain='0x7bf',added=false;
  await requestConfiguredNetwork({request:async({method,params})=>{
    methods.push(method);if(method==='eth_chainId')return chain;
    if(method==='wallet_addEthereumChain'){assert.equal((params as Array<{rpcUrls:string[]}>)[0]!.rpcUrls[0],'http://127.0.0.1:8545');added=true;return null;}
    if(method==='wallet_switchEthereumChain'){if(!added)throw{code:4902};chain='0x7a69';return null;}assert.fail(method);
  }},'qie',31337);
  assert.deepEqual(methods,['eth_chainId','wallet_switchEthereumChain','wallet_addEthereumChain','wallet_switchEthereumChain','eth_chainId']);
  assert.match(networkSupportText('qie','1983',31337),/unverified/);
});
test('unsupported custom-network methods and rejected requests never imply Hardhat support',async()=>{
  for(const code of [-32601,4001])await assert.rejects(()=>requestConfiguredNetwork({request:async({method})=>{
    if(method==='eth_chainId')return'0x7bf';throw{code,message:'SECRET'};
  }},'qie',31337),error=>error instanceof Error&&!error.message.includes('SECRET')&&/not expose|unverified/.test(error.message));
});
test('a successful-looking switch response is not accepted unless eth_chainId actually changed',async()=>{
  await assert.rejects(()=>requestConfiguredNetwork({request:async({method})=>method==='eth_chainId'?'0x7bf':null},'qie',31337),/did not select/);
});
test('network helper refuses unsupported chains without any provider request',async()=>{
  await assert.rejects(()=>requestConfiguredNetwork({request:async()=>assert.fail('No wallet request')},'qie',1),/Only Hardhat/);
});
for(const kind of ['qie','metamask'] as WalletKind[])for(const chainId of [31337,1983] as const)for(const operation of ['create','pay'] as const){
  test(`${kind} ${chainId} ${operation} uses only its selected provider and authorized signer without submission`,async()=>{
    const host=new Host(),account='0x0000000000000000000000000000000000000001',contract='0x0000000000000000000000000000000000000002',id='0x'+'ab'.repeat(32);
    const abi=new Interface(['function getInvoiceStatus(bytes32) view returns(uint8)','function getInvoice(bytes32) view returns(tuple(bytes32 invoiceId,address merchant,uint256 amountWei,uint256 expiresAt,address payer,uint256 paidAt,uint8 status))','function createInvoice(bytes32,address,uint256,uint256)','function payInvoice(bytes32) payable']);
    const selected={request:async({method,params}:{method:string;params?:unknown[]|Record<string,unknown>})=>{
      if(method==='eth_chainId')return'0x'+chainId.toString(16);
      if(method==='eth_accounts')return[account];if(method==='eth_getCode')return'0x6000';
      if(method==='eth_getBlockByNumber')return{number:'0x1',hash:'0x'+'11'.repeat(32),parentHash:'0x'+'22'.repeat(32),timestamp:'0x1',nonce:'0x0000000000000000',difficulty:'0x0',gasLimit:'0x3938700',gasUsed:'0x0',miner:account,extraData:'0x',transactions:[]};
      if(method==='eth_call'){const data=(params as Array<{data:string}>)[0]!.data;return abi.parseTransaction({data})!.name==='getInvoiceStatus'?abi.encodeFunctionResult('getInvoiceStatus',[operation==='create'?0:1]):abi.encodeFunctionResult('getInvoice',[[id,account,1001n,9999999999n,'0x'+'0'.repeat(40),0,1]]);}
      assert.fail('Signing/submission forbidden in this read-only test: '+method);
    }};
    const other={request:async()=>assert.fail('Unselected wallet must not be accessed')};const registry=new WalletRegistry(host,()=>{});
    announce(host,'me.qiewallet',kind==='qie'?selected:other);announce(host,'io.metamask',kind==='metamask'?selected:other);
    const config:WalletConfig={chainId,contractAddress:contract,runtimeHash:keccak256('0x6000'),abi:abi.fragments,confirmations:1};
    const result=await buildAction(registry.get(kind)!.provider,config,{invoiceId:id,merchant:account,amountWei:'1001',expiresAt:9999999999,chainId,contractAddress:contract},operation,account);
    try{assert.equal(await result.signer.getAddress(),account);assert.equal(result.tx.from,account);assert.equal(result.tx.chainId,chainId);assert.equal(result.tx.value,operation==='create'?0n:1001n);assert.equal(abi.parseTransaction(result.tx)!.name,operation==='create'?'createInvoice':'payInvoice');}finally{result.signer.provider.destroy();registry.dispose();}
  });
}

test('MetaMask Testnet add request lists verified RPC4 primary and RPC5 backup',async()=>{
 let chain='0x1';let added=false;
 const provider={request:async({method,params}:{method:string;params?:unknown[]|Record<string,unknown>})=>{
  if(method==='eth_chainId')return chain;
  if(method==='wallet_switchEthereumChain'){if(!added)throw{code:4902};chain='0x7bf';return null;}
  if(method==='wallet_addEthereumChain'){
   const network=(params as Array<{chainId:string;rpcUrls:string[]}>)[0]!;
   assert.equal(network.chainId,'0x7bf');assert.deepEqual(network.rpcUrls,['https://rpc4testnet.qie.digital/','https://rpc5testnet.qie.digital/']);added=true;return null;
  }assert.fail('No transaction or signing method permitted: '+method);
 }};
 await requestConfiguredNetwork(provider,'metamask',1983);assert.equal(chain,'0x7bf');
});
