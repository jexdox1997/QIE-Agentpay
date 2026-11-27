import { FeeDiagnosticError, type FeeRpc } from '../../api/src/invoices/fee-estimate.js';
import { errorEvidence } from '../../api/src/invoices/provider-diagnostics.js';
const quantity=(value:unknown)=>{
  if(typeof value!=='string'||!/^0x[0-9a-f]{1,64}$/i.test(value))throw new FeeDiagnosticError('Fee diagnostics','Invalid RPC quantity');
  return{hex:value,wei:BigInt(value).toString()};
};
export async function inspectWalletFees(rpc:FeeRpc,expectedChain:number){
  if(![1983,31337,1990].includes(expectedChain))throw new FeeDiagnosticError('Fee diagnostics','Unsupported chain');
  const results:Record<string,unknown>={};
  const read=async(method:string,params:unknown[],filter:(value:unknown)=>unknown,label=method)=>{
    let timer:ReturnType<typeof setTimeout>|undefined;
    try{const value=await Promise.race([rpc.request(method,params),new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject({code:'TIMEOUT'}),10000);})]);
      results[label]={ok:true,value:filter(value)};return value;
    }catch(error){results[label]={ok:false,error:errorEvidence(error,'0x')};return undefined;}
    finally{clearTimeout(timer);}
  };
  const chainDisplay=(value:unknown)=>({hex:quantity(value).hex,decimal:BigInt(value as string).toString()});
  const chain=await read('eth_chainId',[],chainDisplay);
  if(typeof chain!=='string'||BigInt(chain)!==BigInt(expectedChain))throw new FeeDiagnosticError('Fee diagnostics','Wallet chain could not be verified');
  await read('eth_getBlockByNumber',['latest',false],value=>{
    const block=value as {number?:unknown;baseFeePerGas?:unknown}|null;
    if(!block)throw Error();return{number:quantity(block.number).hex,baseFeePerGas:block.baseFeePerGas==null?null:quantity(block.baseFeePerGas)};
  });
  await read('eth_gasPrice',[],quantity);
  await read('eth_maxPriorityFeePerGas',[],quantity);
  await read('eth_feeHistory',['0x4','latest',[50]],value=>{
    const history=value as {oldestBlock?:unknown;baseFeePerGas?:unknown;reward?:unknown}|null;
    if(!history||!Array.isArray(history.baseFeePerGas)||history.baseFeePerGas.length<2||history.baseFeePerGas.length>5)throw Error();
    const rewards=history.reward;
    if(rewards!==undefined&&(!Array.isArray(rewards)||rewards.length>4))throw Error();
    return{oldestBlock:quantity(history.oldestBlock).hex,baseFeePerGas:history.baseFeePerGas.map(quantity),
      reward:rewards===undefined?null:(rewards as unknown[]).map(row=>{if(!Array.isArray(row)||row.length!==1)throw Error();return row.map(quantity);})};
  });
  const finalChain=await read('eth_chainId',[],chainDisplay,'chainRecheck');
  if(typeof finalChain!=='string'||BigInt(finalChain)!==BigInt(expectedChain))throw new FeeDiagnosticError('Fee diagnostics','Wallet chain changed during fee reads');
  return{chainId:expectedChain,results,notice:'Read-only provider values; all fee quantities are wei/gas. Zero is preserved. No estimate, signature or transaction request was made.'};
}
