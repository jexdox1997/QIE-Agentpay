import assert from 'node:assert/strict';
import { Interface,keccak256,type Eip1193Provider } from 'ethers';
import { estimateTransaction } from '../../api/src/invoices/fee-estimate.js';
import type { Invoice,WalletConfig } from '../src/wallet.js';
export function estimationFixture(mode='unsupported',kind:'create'|'pay'='create'){
  const account='0x0000000000000000000000000000000000000001',contract='0x0000000000000000000000000000000000000002',id='0x'+'ab'.repeat(32);
  const abi=new Interface(['function getInvoiceStatus(bytes32) view returns(uint8)','function getInvoice(bytes32) view returns(tuple(bytes32 invoiceId,address merchant,uint256 amountWei,uint256 expiresAt,address payer,uint256 paidAt,uint8 status))','function createInvoice(bytes32,address,uint256,uint256)','function payInvoice(bytes32) payable']);
  const config:WalletConfig={chainId:31337,contractAddress:contract,runtimeHash:keccak256('0x6000'),abi:abi.fragments,confirmations:1};
  const invoice:Invoice={invoiceId:id,merchant:account,amountWei:'1001',expiresAt:9999999999,chainId:31337,contractAddress:contract};
  const calls:Array<{method:string;params?:unknown}>=[];
  const state={chain:'0x7a69',code:'0x6000',balance:'0x56bc75e2d63100000',pending:'0x56bc75e2d63100000',revertCall:false,authorized:true};
  const block={number:'0x1',hash:'0x'+'11'.repeat(32),parentHash:'0x'+'22'.repeat(32),timestamp:'0x1',nonce:'0x0000000000000000',difficulty:'0x0',gasLimit:'0x3938700',gasUsed:'0x0',miner:account,extraData:'0x',transactions:[],baseFeePerGas:'0x342770c0'};
  const request=async(method:string,params:unknown[],wallet:boolean):Promise<unknown>=>{
    if(wallet)calls.push({method,params});
    switch(method){
      case'eth_chainId':return wallet?state.chain:'0x7a69';
      case'eth_accounts':return state.authorized?[account]:[];
      case'eth_getCode':return state.code;
      case'eth_getBlockByNumber':return block;
      case'eth_getBalance':return wallet?(params[1]==='pending'?state.pending:state.balance):'0x56bc75e2d63100000';
      case'eth_gasPrice':return'0x695b5d36';case'eth_maxPriorityFeePerGas':return'0x3b9aca00';
      case'eth_feeHistory':return{baseFeePerGas:['0x1','0x2']};
      case'eth_call':{
        const tx=params[0] as {data:string};const parsed=abi.parseTransaction({data:tx.data});
        if(parsed?.name==='getInvoiceStatus')return abi.encodeFunctionResult('getInvoiceStatus',[kind==='create'?0:1]);
        if(parsed?.name==='getInvoice')return abi.encodeFunctionResult('getInvoice',[[id,account,1001n,9999999999n,'0x'+'0'.repeat(40),0,1]]);
        if(state.revertCall)throw{code:'CALL_EXCEPTION',message:'SECRET execution reverted'};
        assert.equal(parsed?.name,kind==='create'?'createInvoice':'payInvoice');return'0x';
      }
      case'eth_estimateGas':{
        if(wallet){
          if(mode==='unsupported')throw{code:-32601,message:'SECRET'};
          if(mode==='generic')throw{code:-32603,message:'SECRET wallet estimation failure'};
          if(mode==='revert')throw{code:'CALL_EXCEPTION',message:'SECRET'};
          if(mode==='funds')throw{code:'INSUFFICIENT_FUNDS',message:'SECRET'};
          if(mode==='rejected')throw{code:4001,message:'SECRET'};
          if(mode==='minimal'&&Object.keys(params[0] as object).some(key=>!['from','to','data','value'].includes(key)))throw{code:-32602,message:'SECRET'};
        }
        return'0x243ac';
      }
      default:assert.fail('No authorization, signing, network changes or broadcast permitted: '+method);
    }
  };
  const provider:Eip1193Provider={request:({method,params})=>request(method,(params??[])as unknown[],true)};
  const backend=()=>estimateTransaction({request:(method,params)=>request(method,params,false)}, {from:account,to:contract,chainId:31337,value:kind==='create'?'0':'1001',data:abi.encodeFunctionData(kind==='create'?'createInvoice':'payInvoice',kind==='create'?[id,account,1001n,9999999999n]:[id])});
  return{provider,config,invoice,account,calls,state,block,backend};
}
