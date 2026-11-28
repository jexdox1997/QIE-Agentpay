// Synthetic read-only chain. No network transport and no signing implementation.
export const paidId='0x'+'11'.repeat(32),preparedId='0x'+'22'.repeat(32);
export const merchant='0x1000000000000000000000000000000000000001',customer='0x2000000000000000000000000000000000000002';
export const hash=n=>'0x'+BigInt(n).toString(16).padStart(64,'0');
export function mockChain({manifest,runtime,iface}){
 const start=manifest.startBlock,head=start+20,expires=2000003600,paidAt=2000000000,amount='100000000000000';
 const blockHash=n=>n===0?manifest.genesisHash:n===start?manifest.blockHash:hash(n);
 const block=n=>({number:'0x'+n.toString(16),hash:blockHash(n),parentHash:blockHash(Math.max(0,n-1)),timestamp:'0x77359400',nonce:'0x0000000000000000',difficulty:'0x0',gasLimit:'0x1c9c380',gasUsed:'0x100000',miner:merchant,extraData:'0x',baseFeePerGas:'0x3b9aca00',transactions:[]});
 const event=(name,number,tx,args)=>{const log=iface.encodeEventLog(iface.getEvent(name),args);return{...log,address:manifest.contractAddress,blockNumber:'0x'+number.toString(16),blockHash:blockHash(number),transactionHash:tx,transactionIndex:'0x0',logIndex:'0x0',removed:false};};
 const logs=[event('InvoiceCreated',start+2,hash(301),[paidId,merchant,amount,expires,paidAt-1]),event('InvoicePaid',start+3,hash(302),[paidId,merchant,customer,amount,paidAt])];
 const receipt=(tx,n,items,creation=false)=>({transactionHash:tx,transactionIndex:'0x0',blockNumber:'0x'+n.toString(16),blockHash:blockHash(n),from:creation?merchant:customer,to:creation?null:manifest.contractAddress,contractAddress:creation?manifest.contractAddress:null,cumulativeGasUsed:'0x25000',gasUsed:'0x25000',effectiveGasPrice:'0x3b9aca00',status:'0x1',type:'0x2',logs:items,logsBloom:'0x'+'00'.repeat(256)});
 const number=tag=>tag==='latest'||tag==='pending'?head:Number(BigInt(tag));
 function rpc(method,params=[]){switch(method){
 case 'eth_chainId':return '0x7c6';
 case 'eth_blockNumber':return '0x'+head.toString(16);
 case 'eth_getCode':if(params[0]?.toLowerCase()!==manifest.contractAddress.toLowerCase())throw Error('Unexpected contract.');return runtime;
 case 'eth_getBlockByNumber':return block(number(params[0]));
 case 'eth_getTransactionReceipt':return params[0]===manifest.transactionHash?receipt(manifest.transactionHash,start,[],true):params[0]===hash(301)?receipt(hash(301),start+2,[logs[0]]):params[0]===hash(302)?receipt(hash(302),start+3,[logs[1]]):null;
 case 'eth_getLogs':{const f=params[0];return logs.filter(l=>Number(BigInt(l.blockNumber))>=number(f.fromBlock)&&Number(BigInt(l.blockNumber))<=number(f.toBlock)&&(!f.topics?.[1]||f.topics[1]===paidId));}
 case 'eth_getBalance':return '0x56bc75e2d63100000';
 case 'eth_call':{const parsed=iface.parseTransaction({data:params[0].data});if(!parsed)throw Error('Unexpected calldata.');if(parsed.name==='getInvoiceStatus')return iface.encodeFunctionResult(parsed.name,[parsed.args[0]===paidId?2:0]);if(parsed.name==='getInvoice')return iface.encodeFunctionResult(parsed.name,[[paidId,merchant,amount,expires,customer,paidAt,2]]);throw Error('Unexpected simulation.');}
 case 'eth_gasPrice':return '0x3b9aca00';
 case 'eth_maxPriorityFeePerGas':return '0x0';
 case 'eth_feeHistory':return{oldestBlock:'0x'+(head-4).toString(16),baseFeePerGas:Array(5).fill('0x3b9aca00'),gasUsedRatio:[0.1,0.1,0.1,0.1],reward:Array(4).fill(['0x0'])};
 case 'eth_estimateGas':return '0x243ac';
 default:throw Error('CI forbids unrecognized or mutating RPC methods.');
 }}
 return{rpc,logs,blockHash,head,expires,paidAt,amount};
}
