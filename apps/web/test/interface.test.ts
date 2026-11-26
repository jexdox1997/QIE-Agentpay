import {localCompatibilityQuote} from '../../api/src/invoices/local-compatibility.js';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { keccak256, Interface } from 'ethers';
import { estimateTransaction } from '../../api/src/invoices/fee-estimate.js';
import type { WalletKind } from '../src/providers.js';
const address='0x0000000000000000000000000000000000000001', id='0x'+'ab'.repeat(32);
class Element {
  textContent='';value='';disabled=false;checked=false;hidden=false;className='';children:Element[]=[];
  attributes=new Map<string,string>();
  setAttribute(name:string,value:string){this.attributes.set(name,value);}
  listeners=new Map<string,()=>unknown>();
  addEventListener(name:string,fn:()=>unknown){this.listeners.set(name,fn);}
  replaceChildren(...children:Element[]){this.children=children;}
}
async function until(check:()=>boolean){for(let i=0;i<150&&!check();i++)await new Promise(r=>setTimeout(r,2));assert.ok(check());}
async function uiTest(options:{invoice?:boolean;contractFailure?:boolean;reject?:boolean;wrongChain?:boolean;walletZero?:boolean;apiFailure?:boolean;wrongAccount?:boolean;balanceFailure?:boolean;estimateFailure?:boolean;wallets?:'qie'|'both'|'none';qieCapturesGlobal?:boolean;network?:31337|1983;qieEstimate?:'code3'|'unsupported'|'generic'|'minimal'|'revert'|'funds'|'rejected';fallbackCallRevert?:boolean;lowTestnetFees?:boolean;priorityUnavailable?:boolean;historyUnavailable?:boolean;telegram?:boolean;alertsAlreadyEnabled?:boolean;invoiceReadFailureOnAuthorization?:boolean;signatureRejected?:boolean;authorizationApiFailure?:boolean;authorizationVerificationFailure?:boolean},check:(nodes:Map<string,Element>,click:(kind?:WalletKind)=>Promise<void>,calls:Record<WalletKind,string[]>,emit:(kind:WalletKind,event:string,value?:unknown)=>void)=>Promise<void>){
  const nodes=new Map<string,Element>();const node=(name:string)=>{if(!nodes.has(name))nodes.set(name,new Element());return nodes.get(name)!;};
  const events=new Map<string,(event?:unknown)=>void>();const authorized={qie:false,metamask:false};const calls:Record<WalletKind,string[]>={qie:[],metamask:[]};
  const saved=new Map<string,PropertyDescriptor|undefined>();
  const install=(key:string,value:unknown)=>{saved.set(key,Object.getOwnPropertyDescriptor(globalThis,key));Object.defineProperty(globalThis,key,{value,writable:true,configurable:true});};
  install('document',{getElementById:node,createElement:()=>new Element()});install('location',{hash:options.invoice?'#'+id:''});
  install('sessionStorage',{getItem:()=>null,removeItem:()=>{},setItem:()=>assert.fail('No transactions allowed')});
  const expiresAt=Math.floor(Date.now()/1000)+3600;
  const abi=['function getInvoiceStatus(bytes32) view returns(uint8)','function createInvoice(bytes32,address,uint256,uint256)'];
  const contractInterface=new Interface(abi);
  const chainId=options.network??31337;
  let notificationAuthorized=!!options.alertsAlreadyEnabled,invoiceReads=0;
  const notificationMessage=`QIE AgentPay: authorize verified payment notifications to the Telegram conversation that prepared this invoice.\nChain: ${chainId}\nContract: ${address}\nInvoice: ${id}\nSubscription: ${'11'.repeat(32)}`;
  const providerAccounts:Record<WalletKind,string[]>={qie:[options.wrongAccount?'0x0000000000000000000000000000000000000002':address],metamask:[options.wrongAccount?'0x0000000000000000000000000000000000000002':address]};
  const providerChains:Record<WalletKind,string>={qie:options.wrongChain?'0x1':'0x'+chainId.toString(16),metamask:options.wrongChain?'0x1':'0x'+chainId.toString(16)};
  const providerEvents={qie:new Map<string,Set<(...args:unknown[])=>void>>(),metamask:new Map<string,Set<(...args:unknown[])=>void>>()};
  const emit=(kind:WalletKind,event:string,value?:unknown)=>{
    if(event==='accountsChanged'&&Array.isArray(value)){providerAccounts[kind]=value;authorized[kind]=value.length>0;}
    if(event==='chainChanged'&&typeof value==='string')providerChains[kind]=value;
    if(event==='disconnect')authorized[kind]=false;
    for(const listener of providerEvents[kind].get(event)??[])listener(value);
  };
  const handle=async(kind:WalletKind,{method,params}:{method:string;params?:unknown[]|Record<string,unknown>})=>{
      switch(method){
        case 'eth_requestAccounts':if(options.reject)throw{code:4001,message:'SECRET'};authorized[kind]=true;return providerAccounts[kind];
        case 'eth_accounts':return authorized[kind]?providerAccounts[kind]:[];
        case 'web3_clientVersion':return'HardhatNetwork/3.22.0';
        case 'hardhat_metadata':return{chainId:31337,instanceId:'0x'+'ab'.repeat(32),latestBlockHash:'0x'+'11'.repeat(32),latestBlockNumber:1};
        case 'eth_chainId':return providerChains[kind];
        case 'personal_sign':
          assert.equal(options.telegram,true);assert.match(node('notification-status').textContent,/Waiting for MetaMask message signature/);
          if(options.signatureRejected)throw{code:4001,message:'SECRET rejected'};
          return'0x'+'11'.repeat(65);
        case 'eth_getCode':if(options.contractFailure)throw{code:-32603,message:'SECRET'};return'0x6000';
        case 'eth_getBalance':if(options.balanceFailure)throw{code:-32603,message:'SECRET'};return options.walletZero?'0x0':'0x56bc75e2d63100000';
        case 'eth_getBlockByNumber':return{number:(params as unknown[])?.[0]==='0x0'?'0x0':'0x1',hash:'0x'+'11'.repeat(32),parentHash:'0x'+'22'.repeat(32),timestamp:'0x1',nonce:'0x0000000000000000',difficulty:'0x0',gasLimit:'0x3938700',gasUsed:'0x0',miner:address,extraData:'0x',transactions:[],baseFeePerGas:options.lowTestnetFees?'0x7':'0x342770c0'};
        case 'eth_call':{
          const tx=(params as Array<{data:string}>)[0]!;const parsed=contractInterface.parseTransaction({data:tx.data});
          if(parsed?.name==='getInvoiceStatus')return contractInterface.encodeFunctionResult('getInvoiceStatus',[0]);
          if(options.fallbackCallRevert)throw{code:'CALL_EXCEPTION',message:'SECRET execution reverted'};
          return'0x';
        }
        case 'eth_gasPrice':return options.lowTestnetFees?'0x7':'0x695b5d36';
        case 'eth_maxPriorityFeePerGas':if(options.priorityUnavailable)throw{code:-32601,message:'SECRET'};return options.lowTestnetFees?'0x0':'0x3b9aca00';
        case 'eth_feeHistory':if(options.historyUnavailable)throw{code:-32601};return options.lowTestnetFees?{oldestBlock:'0x0',baseFeePerGas:['0x7','0x7'],reward:[['0x0']]}:{baseFeePerGas:['0x1','0x2']};
        case 'eth_estimateGas':{
          if(options.estimateFailure)throw{code:'CALL_EXCEPTION',message:'SECRET'};
          if(kind==='qie'){
            const mode=options.qieEstimate;
            if(mode==='code3')throw{code:3,message:'SECRET estimation failure'};
            if(mode==='unsupported')throw{code:-32601,message:'SECRET'};
            if(mode==='generic')throw{code:-32603,message:'SECRET'};
            if(mode==='revert')throw{code:'CALL_EXCEPTION',message:'SECRET'};
            if(mode==='funds')throw{code:'INSUFFICIENT_FUNDS',message:'SECRET'};
            if(mode==='rejected')throw{code:4001,message:'SECRET'};
            if(mode==='minimal'&&Object.keys((params as unknown[])[0]as object).some(k=>!['from','to','data','value'].includes(k)))throw{code:-32602,message:'SECRET'};
          }
          return'0x243ac';
        }
        default:assert.fail('Unexpected signing or settings request: '+method);
      }
    };
  const makeProvider=(kind:WalletKind)=>({isMetaMask:true,on:(event:string,fn:(...args:unknown[])=>void)=>{if(!providerEvents[kind].has(event))providerEvents[kind].set(event,new Set());providerEvents[kind].get(event)!.add(fn);},removeListener:(event:string,fn:(...args:unknown[])=>void)=>{providerEvents[kind].get(event)?.delete(fn);},request:async(args:{method:string;params?:unknown[]|Record<string,unknown>})=>{calls[kind].push(args.method);return handle(kind,args);}});
  const provider=makeProvider('metamask'),qie=makeProvider('qie');
  install('window',{addEventListener:(name:string,fn:(event?:unknown)=>void)=>events.set(name,fn),removeEventListener:(name:string)=>events.delete(name),
    qie:options.wallets==='qie'||options.wallets==='both'?qie:undefined,
    ethereum:options.wallets==='none'?undefined:options.wallets==='qie'||options.qieCapturesGlobal?qie:provider,
    dispatchEvent:(event:Event)=>{
      if(event.type==='eip6963:requestProvider') {
        if(options.wallets==='qie'||options.wallets==='both')events.get('eip6963:announceProvider')?.(new CustomEvent('eip6963:announceProvider',{detail:{info:{rdns:'me.qiewallet'},provider:qie}}));
        if(options.wallets!=='qie'&&options.wallets!=='none')events.get('eip6963:announceProvider')?.(new CustomEvent('eip6963:announceProvider',{detail:{info:{rdns:'io.metamask'},provider}}));
      }return true;
    }});
  install('fetch',async(input:unknown,init?:RequestInit)=>{
    if(options.apiFailure)throw new Error('SECRET API detail');const path=String(input);
    if(path==='/api/invoice-config')return Response.json({experimentalLocalCompatibility:chainId===31337,chainId,contractAddress:address,runtimeHash:keccak256('0x6000'),abi,confirmations:1});
    if(path.includes('/api/wallet/'))return Response.json({address,chainId,balanceWei:'100000000000000000000'});
    if(path==='/api/invoices/'+id){
      invoiceReads++;
      if(options.invoiceReadFailureOnAuthorization&&invoiceReads===2||options.authorizationVerificationFailure&&invoiceReads===3)return Response.json({error:{code:'INVOICE_RPC_READ_FAILED'}},{status:503});
      return Response.json({invoiceId:id,merchant:address,contractAddress:address,chainId,expiresAt,status:options.telegram?'unpaid':'prepared',confirmed:!!options.telegram,amount:'1.0',amountWei:'1000000000000000000',description:'Local test',
        ...(options.telegram?{notificationAuthorization:{available:true,authorized:notificationAuthorized},notificationMessage:notificationAuthorized?null:notificationMessage,creation:{transactionHash:'0x'+'22'.repeat(32),confirmations:2}}:{})});
    }
    if(path===`/api/invoices/${id}/authorize-notifications`){
      assert.equal(JSON.parse(String(init?.body)).signature,'0x'+'11'.repeat(65));
      assert.match(node('notification-status').textContent,/Verifying merchant signature/);
      if(options.authorizationApiFailure)return Response.json({error:{code:'INTERNAL_ERROR'}},{status:500});
      notificationAuthorized=true;return Response.json({authorized:true});
    }
    if(path===`/api/invoices/${id}/estimate`)return Response.json(await estimateTransaction({request:(method,params)=>handle('metamask',{method,params})},{from:address,to:address,chainId,value:'0',data:contractInterface.encodeFunctionData('createInvoice',[id,address,10n**18n,expiresAt])}));
    if(path===`/api/invoices/${id}/local-compatibility`){
      const rpc={request:(method:string,params:unknown[])=>handle('metamask',{method,params})};
      const q=await estimateTransaction(rpc,{from:address,to:address,chainId,value:'0',data:contractInterface.encodeFunctionData('createInvoice',[id,address,10n**18n,expiresAt])});
      return Response.json(await localCompatibilityQuote(rpc,q));
    }
    assert.fail('Unexpected request '+path);
  });
  try{
    const path='../src/main.js?case='+crypto.randomUUID();const module=await import(path) as {initialized:Promise<void>};await module.initialized;
    await check(nodes,async(kind='metamask')=>{await node(kind==='qie'?'connect-qie':'connect').listeners.get('click')!();},calls,emit);
  }finally{events.get('pagehide')?.();for(const[key,descriptor]of saved){if(descriptor)Object.defineProperty(globalThis,key,descriptor);else Reflect.deleteProperty(globalThis,key);}}
}
test('bare /wallet/ connects and shows address without requiring an invoice hash',async()=>{
  await uiTest({},async(n,click)=>{await click();await until(()=>n.get('wallet-readiness')!.textContent.includes('full invoice link'));
    assert.equal(n.get('account')!.textContent,address);assert.ok(n.get('wallet-balance')!.textContent.includes('100.0'));assert.equal(n.get('create')!.disabled,true);
  });
});
test('prepared merchant invoice enables create after connection and contract verification without sending',async()=>{
  await uiTest({invoice:true},async(n,click)=>{await click();await until(()=>!n.get('create')!.disabled);assert.equal(n.get('account')!.textContent,address);assert.equal(n.get('pay')!.disabled,true);});
});
test('contract read failure keeps authorized address visible and reports verification error',async()=>{
  await uiTest({invoice:true,contractFailure:true},async(n,click)=>{await click();await until(()=>n.get('wallet-readiness')!.textContent.includes('Contract verification:'));
    assert.equal(n.get('account')!.textContent,address);assert.equal(n.get('create')!.disabled,true);assert.ok(!n.get('wallet-readiness')!.textContent.includes('SECRET'));
  });
});
test('rejected authorization is displayed and creation stays disabled',async()=>{
  await uiTest({invoice:true,reject:true},async(n,click)=>{await click();assert.match(n.get('wallet-status')!.textContent,/Authorization was rejected/);assert.equal(n.get('create')!.disabled,true);});
});
test('wrong-chain UI keeps authorized address but rejects signing readiness',async()=>{
  await uiTest({invoice:true,wrongChain:true},async(n,click)=>{await click();await until(()=>n.get('wallet-readiness')!.textContent.includes('Wrong wallet chain'));
    assert.equal(n.get('wallet-chain')!.textContent,'1');assert.equal(n.get('account')!.textContent,address);assert.equal(n.get('create')!.disabled,true);
  });
});
test('balance mismatch is visible instead of substituting the API balance for the wallet response',async()=>{
  await uiTest({walletZero:true},async(n,click)=>{await click();await until(()=>n.get('balance-comparison')!.textContent.includes('balances differ'));
    assert.match(n.get('wallet-balance')!.textContent,/^0.0 native/);assert.match(n.get('api-balance')!.textContent,/^100.0 native/);
  });
});
test('API failure does not discard successful wallet authorization',async()=>{
  await uiTest({apiFailure:true},async(n,click)=>{await click();assert.equal(n.get('account')!.textContent,address);assert.match(n.get('wallet-readiness')!.textContent,/configuration is unavailable/);assert.equal(n.get('create')!.disabled,true);});
});
test('wrong merchant has an explicit disabled-action explanation',async()=>{
  await uiTest({invoice:true,wrongAccount:true},async(n,click)=>{await click();await until(()=>n.get('action-readiness')!.textContent.includes('differs from the invoice merchant'));
    assert.equal(n.get('create')!.disabled,true);
  });
});
test('balance RPC failure remains visible alongside the authorized account',async()=>{
  await uiTest({invoice:true,balanceFailure:true},async(n,click)=>{await click();assert.equal(n.get('account')!.textContent,address);
    assert.match(n.get('wallet-status')!.textContent,/Wallet balance read/);assert.match(n.get('wallet-balance')!.textContent,/not assumed to be zero/);assert.equal(n.get('create')!.disabled,true);
  });
});
test('transaction preview renders the exact zero-value request and matching gas/fee comparisons without sending',async()=>{
  await uiTest({invoice:true},async(n,click)=>{
    await click();await until(()=>!n.get('transaction-preview')!.disabled);
    await n.get('transaction-preview')!.listeners.get('click')!();
    assert.match(n.get('tx-status')!.textContent,/balances\/gas\/fee estimates agree/);
    const payload=JSON.parse(n.get('tx-payload')!.textContent);assert.equal(payload.from,address);assert.equal(payload.to,address);assert.equal(payload.value,'0x0');assert.equal(payload.chainId,'0x7a69');
    assert.equal(payload.type,'0x2');assert.ok(payload.gas);assert.ok(payload.maxFeePerGas);assert.equal(payload.gasPrice,undefined);
    assert.match(n.get('tx-wallet')!.textContent,/Sufficient funds: YES/);assert.match(n.get('tx-api')!.textContent,/Sufficient funds: YES/);
  });
});
test('preview estimation rejection is visible and cannot initiate a transaction',async()=>{
  await uiTest({invoice:true,estimateFailure:true},async(n,click)=>{
    await click();await until(()=>!n.get('transaction-preview')!.disabled);
    await n.get('transaction-preview')!.listeners.get('click')!();
    assert.match(n.get('tx-status')!.textContent,/estimation failed/);assert.match(n.get('tx-wallet')!.textContent,/eth_estimateGas/);
    assert.ok(!n.get('tx-wallet')!.textContent.includes('SECRET'));assert.equal(n.get('tx-payload')!.textContent,'');
  });
});
test('QIE Wallet connects separately and previews using only its selected provider',async()=>{
  await uiTest({invoice:true,wallets:'qie'},async(n,click,calls)=>{
    assert.equal(calls.qie.includes('eth_requestAccounts'),false);await click('qie');
    await until(()=>!n.get('transaction-preview')!.disabled);assert.match(n.get('selected-wallet')!.textContent,/QIE Wallet/);
    await n.get('transaction-preview')!.listeners.get('click')!();assert.match(n.get('tx-status')!.textContent,/estimates agree/);
    assert.equal(calls.metamask.length,0);assert.match(n.get('wallet-network-support')!.textContent,/signing compatibility is not yet verified/);
  });
});
test('with both extensions, each connection button authorizes its provider even if QIE owns window.ethereum',async()=>{
  await uiTest({invoice:true,wallets:'both',qieCapturesGlobal:true},async(n,click,calls)=>{
    await click('qie');await until(()=>n.get('wallet-readiness')!.textContent.includes('verified'));
    assert.match(n.get('selected-wallet')!.textContent,/QIE Wallet/);assert.equal(calls.metamask.includes('eth_requestAccounts'),false);
    await click('metamask');await until(()=>n.get('wallet-readiness')!.textContent.includes('verified'));
    assert.match(n.get('selected-wallet')!.textContent,/MetaMask/);assert.equal(calls.qie.filter(m=>m==='eth_requestAccounts').length,1);assert.equal(calls.metamask.filter(m=>m==='eth_requestAccounts').length,1);
  });
});
test('missing QIE extension never silently requests MetaMask authorization',async()=>{
  await uiTest({},async(n,click,calls)=>{await click('qie');assert.match(n.get('feedback')!.textContent,/QIE Wallet was not detected/);assert.equal(calls.metamask.includes('eth_requestAccounts'),false);});
});
test('choosing a missing wallet clears the previous selection instead of retaining its signing authority',async()=>{
  await uiTest({invoice:true},async(n,click)=>{
    await click('metamask');await until(()=>!n.get('create')!.disabled);
    await click('qie');assert.equal(n.get('selected-wallet')!.textContent,'None');assert.equal(n.get('create')!.disabled,true);
    assert.match(n.get('feedback')!.textContent,/No other wallet was substituted/);
  });
});
test('missing extensions give a visible message and disabled signing controls',async()=>{
  await uiTest({wallets:'none'},async(n,click)=>{await click('qie');assert.match(n.get('wallet-status')!.textContent,/not detected/);assert.equal(n.get('create')!.disabled,true);});
});
test('rejected QIE request is actionable without falling back to another wallet',async()=>{
  await uiTest({invoice:true,wallets:'both',reject:true},async(n,click,calls)=>{await click('qie');assert.match(n.get('wallet-status')!.textContent,/Authorization was rejected/);assert.equal(calls.metamask.length,0);});
});
test('QIE Testnet configuration uses numeric chain validation and testnet guidance without network changes',async()=>{
  await uiTest({invoice:true,wallets:'qie',network:1983},async(n,click,calls)=>{
    await click('qie');await until(()=>!n.get('create')!.disabled);assert.equal(n.get('wallet-chain')!.textContent,'1983');assert.match(n.get('wallet-network-support')!.textContent,/testnet toggle/);
    assert.ok(calls.qie.every(method=>!method.startsWith('wallet_')));
  });
});
test('QIE backend fallback stays off until explicitly enabled and then displays its source without sending',async()=>{
  await uiTest({invoice:true,wallets:'qie',qieEstimate:'unsupported'},async(n,click)=>{
    await click('qie');await until(()=>!n.get('transaction-preview')!.disabled);
    assert.equal(n.get('allow-backend-estimate')!.checked,false);
    await n.get('transaction-preview')!.listeners.get('click')!();assert.match(n.get('tx-status')!.textContent,/NOT selected/);
    n.get('allow-backend-estimate')!.checked=true;
    await n.get('transaction-preview')!.listeners.get('click')!();assert.match(n.get('tx-status')!.textContent,/BACKEND FALLBACK/);
    assert.match(n.get('tx-status')!.textContent,/Wallet approval is still required/);assert.match(n.get('tx-wallet')!.textContent,/eth_estimateGas/);
    assert.match(n.get('tx-status')!.textContent,/No wallet gas estimate is claimed/);assert.ok(!n.get('tx-status')!.textContent.includes('Wallet and API balances/gas/fee estimates agree'));
    assert.equal(JSON.parse(n.get('tx-payload')!.textContent).value,'0x0');
  });
});
test('QIE minimal parameter compatibility is labeled and checked against the full backend envelope',async()=>{
  await uiTest({invoice:true,wallets:'qie',qieEstimate:'minimal'},async(n,click)=>{
    await click('qie');await until(()=>!n.get('transaction-preview')!.disabled);
    await n.get('transaction-preview')!.listeners.get('click')!();assert.match(n.get('tx-status')!.textContent,/WALLET COMPATIBLE MINIMAL/);
    assert.equal(n.get('allow-backend-estimate')!.checked,false);
  });
});
for(const mode of ['revert','funds','rejected']as const)test(`QIE ${mode} cannot be bypassed by opting into backend estimation`,async()=>{
  await uiTest({invoice:true,wallets:'qie',qieEstimate:mode},async(n,click)=>{
    await click('qie');await until(()=>!n.get('transaction-preview')!.disabled);n.get('allow-backend-estimate')!.checked=true;
    await n.get('transaction-preview')!.listeners.get('click')!();assert.match(n.get('tx-status')!.textContent,/estimation failed/);assert.ok(!n.get('tx-status')!.textContent.includes('BACKEND FALLBACK'));
  });
});
test('wallet execution failure blocks an otherwise funded backend fallback quote',async()=>{
  await uiTest({invoice:true,wallets:'qie',qieEstimate:'unsupported',fallbackCallRevert:true},async(n,click)=>{
    await click('qie');await until(()=>!n.get('transaction-preview')!.disabled);n.get('allow-backend-estimate')!.checked=true;
    await n.get('transaction-preview')!.listeners.get('click')!();assert.match(n.get('tx-status')!.textContent,/fallback rejected/);assert.equal(n.get('tx-payload')!.textContent,'');
  });
});


test('experimental local QIE mode is separately opted in, labeled and uses no signing RPC',async()=>{
 await uiTest({invoice:true,wallets:'qie',qieEstimate:'code3'},async(n,click,calls)=>{
  await click('qie');await until(()=>!n.get('transaction-preview')!.disabled);
  assert.equal(n.get('local-qie-compatibility')!.checked,false);assert.equal(n.get('local-qie-compatibility')!.disabled,false);
  await n.get('transaction-preview')!.listeners.get('click')!();assert.doesNotMatch(n.get('tx-status')!.textContent,/EXPERIMENTAL LOCAL/);
  n.get('local-qie-compatibility')!.checked=true;
  await n.get('transaction-preview')!.listeners.get('click')!();assert.match(n.get('tx-status')!.textContent,/EXPERIMENTAL LOCAL QIE COMPATIBILITY/);
  assert.match(n.get('tx-status')!.textContent,/Wallet approval is required/);assert.match(n.get('tx-wallet')!.textContent,/still failed/);
  assert.ok(calls.qie.every(method=>!/sign|send|reset|switch/i.test(method)));
 });
});
for(const network of [31337,1983]as const)test(`experimental checkbox is disabled for MetaMask or public chain ${network}`,async()=>{
 await uiTest({invoice:true,wallets:'both',network},async(n,click)=>{
  await click('metamask');await until(()=>!n.get('transaction-preview')!.disabled);assert.equal(n.get('local-qie-compatibility')!.disabled,true);
  if(network===1983){await click('qie');await until(()=>!n.get('transaction-preview')!.disabled);assert.equal(n.get('local-qie-compatibility')!.disabled,true);}
 });
});

test('Testnet UI disables both compatibility consents and refuses experimental fallback',async()=>{
 await uiTest({invoice:true,wallets:'qie',network:1983,qieEstimate:'code3'},async(n,click)=>{
  await click('qie');await until(()=>!n.get('transaction-preview')!.disabled);
  assert.equal(n.get('allow-backend-estimate')!.disabled,true);assert.equal(n.get('local-qie-compatibility')!.disabled,true);
  n.get('allow-backend-estimate')!.checked=true;n.get('local-qie-compatibility')!.checked=true;
  await n.get('transaction-preview')!.listeners.get('click')!();assert.match(n.get('tx-status')!.textContent,/estimation failed/);assert.equal(n.get('tx-payload')!.textContent,'');
 });
});

test('disconnected wallet choices are outlined; QIE is preferred without a connected label',async()=>{
 await uiTest({wallets:'both'},async(n)=>{
  for(const key of ['connect-qie','connect']){assert.equal(n.get(key)!.className,'secondary');assert.equal(n.get(key)!.attributes.get('aria-pressed'),'false');}
  assert.equal(n.get('wallet-connection-indicator')!.textContent,'No wallet connected');
  assert.match(n.get('wallet-preference')!.textContent,/Preferred option: QIE Wallet/);assert.equal(n.get('wallet-disconnect')!.hidden,true);
 });
});
test('only the connected MetaMask or QIE choice is highlighted when switching providers',async()=>{
 await uiTest({wallets:'both',network:1983},async(n,click)=>{
  await click('metamask');assert.equal(n.get('connect')!.textContent,'\u2713 MetaMask Connected');
  assert.equal(n.get('connect')!.className,'wallet-connected');assert.equal(n.get('connect-qie')!.className,'secondary');assert.equal(n.get('connect-qie')!.textContent,'Connect QIE Wallet');
  assert.match(n.get('wallet-connection-indicator')!.textContent,/MetaMask connected.*0x0000\u20260001.*QIE Testnet \(1983\)/);assert.equal(n.get('wallet-disconnect')!.hidden,false);
  await click('qie');assert.equal(n.get('connect-qie')!.textContent,'\u2713 QIE Wallet Connected');assert.equal(n.get('connect')!.className,'secondary');assert.equal(n.get('connect')!.attributes.get('aria-pressed'),'false');
 });
});
test('rejected authorization never displays a connected highlight',async()=>{
 await uiTest({wallets:'both',reject:true},async(n,click)=>{
  await click('metamask');assert.equal(n.get('connect')!.className,'secondary');assert.equal(n.get('wallet-connection-indicator')!.textContent,'No wallet connected');assert.equal(n.get('wallet-disconnect')!.hidden,true);
 });
});
test('connected indicator follows account/network events and ignores events from the old provider',async()=>{
 await uiTest({wallets:'both',network:1983},async(n,click,_calls,emit)=>{
  await click('metamask');emit('metamask','accountsChanged',['0x0000000000000000000000000000000000000002']);
  await until(()=>n.get('wallet-connection-indicator')!.textContent.includes('0002')&&n.get('wallet-connection-indicator')!.textContent.includes('1983'));
  emit('metamask','chainChanged','0x1');await until(()=>n.get('wallet-connection-indicator')!.textContent.includes('Chain 1 - wrong network'));
  assert.equal(n.get('connect')!.className,'wallet-connected');
  emit('metamask','chainChanged','0x7bf');await until(()=>n.get('wallet-connection-indicator')!.textContent.includes('QIE Testnet (1983)'));
  await click('qie');emit('metamask','accountsChanged',[]);
  assert.equal(n.get('connect-qie')!.className,'wallet-connected');assert.match(n.get('wallet-connection-indicator')!.textContent,/QIE Wallet connected/);
 });
});
test('extension disconnect/empty accounts remove highlights',async()=>{
 await uiTest({wallets:'both'},async(n,click,_calls,emit)=>{
  await click('qie');emit('qie','accountsChanged',[]);assert.equal(n.get('connect-qie')!.className,'secondary');assert.equal(n.get('wallet-connection-indicator')!.textContent,'No wallet connected');
  await click('metamask');emit('metamask','disconnect');assert.equal(n.get('connect')!.className,'secondary');assert.equal(n.get('wallet-disconnect')!.hidden,true);
 });
});
test('app disconnect clears previews/listeners without revoking permissions or auto reconnecting',async()=>{
 await uiTest({wallets:'both',invoice:true,network:1983},async(n,click,calls,emit)=>{
  await click('metamask');await until(()=>!n.get('transaction-preview')!.disabled);
  await n.get('transaction-preview')!.listeners.get('click')!();assert.ok(n.get('tx-payload')!.textContent);
  const before=calls.metamask.length;
  await n.get('wallet-disconnect')!.listeners.get('click')!();assert.equal(calls.metamask.length,before);
  assert.equal(n.get('wallet-connection-indicator')!.textContent,'No wallet connected');assert.equal(n.get('tx-payload')!.textContent,'');assert.equal(n.get('create')!.disabled,true);
  assert.match(n.get('wallet-status')!.textContent,/Extension permissions remain unchanged/);
  await n.get('discover-wallets')!.listeners.get('click')!();emit('metamask','accountsChanged',[address]);
  assert.equal(n.get('wallet-connection-indicator')!.textContent,'No wallet connected');assert.equal(n.get('connect')!.className,'secondary');
  await click('metamask');assert.equal(n.get('connect')!.textContent,'\u2713 MetaMask Connected');
  assert.ok([...calls.metamask,...calls.qie].every(method=>!/revoke|send|sign|switch/i.test(method)));
 });
});

test('MetaMask Testnet preview infers zero tip without enabling compatibility paths',async()=>{
 await uiTest({invoice:true,network:1983,lowTestnetFees:true,priorityUnavailable:true,historyUnavailable:true},async(n,click,calls)=>{
  await click('metamask');await until(()=>!n.get('transaction-preview')!.disabled);
  await n.get('transaction-preview')!.listeners.get('click')!();
  const tx=JSON.parse(n.get('tx-payload')!.textContent);
  assert.equal(tx.type,'0x2');assert.equal(tx.maxPriorityFeePerGas,'0x0');assert.equal(tx.maxFeePerGas,'0xe');assert.equal(tx.gasPrice,undefined);
  assert.match(n.get('tx-wallet')!.textContent,/using a zero tip/);assert.match(n.get('tx-status')!.textContent,/WALLET gas estimate/);
  assert.equal(n.get('allow-backend-estimate')!.disabled,true);assert.equal(n.get('local-qie-compatibility')!.disabled,true);
  await n.get('fee-rpc-inspect')!.listeners.get('click')!();assert.match(n.get('fee-rpc-report')!.textContent,/-32601/);assert.doesNotMatch(n.get('fee-rpc-report')!.textContent,/SECRET/);
  assert.ok(calls.metamask.every(method=>!/send|sign|switch/i.test(method)));
 });
});

test('Telegram consent refreshes verification, requests only a merchant message signature and shows enabled state',async()=>{
 await uiTest({invoice:true,telegram:true,network:1983},async(n,click,calls)=>{
  await click('metamask');await until(()=>!n.get('authorize')!.disabled);
  await n.get('authorize')!.listeners.get('click')!();
  assert.equal(calls.metamask.filter(method=>method==='personal_sign').length,1);
  assert.equal(n.get('notification-status')!.textContent,'Telegram payment alerts enabled');assert.equal(n.get('authorize')!.textContent,'Telegram payment alerts enabled');assert.equal(n.get('authorize')!.disabled,true);
  assert.ok(calls.metamask.every(method=>!/sendTransaction|sendRawTransaction|estimateGas|maxPriorityFee/i.test(method)));
 });
});
test('already-authorized Telegram alerts are visible without any new signature request',async()=>{
 await uiTest({invoice:true,telegram:true,alertsAlreadyEnabled:true,network:1983},async(n,click,calls)=>{
  await click('metamask');await until(()=>n.get('notification-status')!.textContent==='Telegram payment alerts enabled');
  assert.equal(n.get('authorize')!.disabled,true);await n.get('authorize')!.listeners.get('click')!();assert.ok(!calls.metamask.includes('personal_sign'));
 });
});
test('failed fresh invoice read prevents signing and visible refresh recovery permits consent',async()=>{
 await uiTest({invoice:true,telegram:true,invoiceReadFailureOnAuthorization:true,network:1983},async(n,click,calls)=>{
  await click('metamask');await until(()=>!n.get('authorize')!.disabled);
  await n.get('authorize')!.listeners.get('click')!();assert.ok(!calls.metamask.includes('personal_sign'));assert.match(n.get('notification-status')!.textContent,/verification is unavailable/);assert.equal(n.get('authorize')!.disabled,true);
  await n.get('refresh')!.listeners.get('click')!();await until(()=>!n.get('authorize')!.disabled);
  await n.get('authorize')!.listeners.get('click')!();assert.equal(n.get('notification-status')!.textContent,'Telegram payment alerts enabled');
 });
});
for(const option of ['signatureRejected','authorizationApiFailure','authorizationVerificationFailure','wrongAccount']as const)test(`Telegram authorization reports ${option} without false success`,async()=>{
 await uiTest({invoice:true,telegram:true,network:1983,[option]:true},async(n,click,calls)=>{
  await click('metamask');await until(()=>!n.get('wallet-refresh')!.disabled);
  await n.get('authorize')!.listeners.get('click')!();assert.notEqual(n.get('notification-status')!.textContent,'Telegram payment alerts enabled');
  assert.doesNotMatch(n.get('notification-status')!.textContent,/SECRET/);
  if(option==='wrongAccount')assert.ok(!calls.metamask.includes('personal_sign'));
  if(option==='authorizationApiFailure')assert.match(n.get('notification-status')!.textContent,/outcome is unverified/);
  if(option==='authorizationVerificationFailure')assert.match(n.get('notification-status')!.textContent,/saved.*verification is unavailable/);
 });
});
