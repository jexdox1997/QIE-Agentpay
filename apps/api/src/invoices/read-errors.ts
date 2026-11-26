import {ApiError} from '../errors.js';
const methods:Record<string,string>={getCode:'eth_getCode',getBlockNumber:'eth_blockNumber',getBlock:'eth_getBlockByNumber',call:'eth_call',getLogs:'eth_getLogs',getTransactionReceipt:'eth_getTransactionReceipt',getTransaction:'eth_getTransactionByHash'};
// Never log upstream messages, payloads, signatures, headers or configuration.
export function guardInvoiceReads<T extends object>(provider:T,log:(line:string)=>void=line=>console.error(line)):T{
  return new Proxy(provider,{get(target,key){
    const original=Reflect.get(target,key,target);
    if(typeof key!=='string'||typeof original!=='function'||!(key==='send'||key in methods))return original;
    return async(...args:unknown[])=>{
      const method=key==='send'?(typeof args[0]==='string'&&/^eth_[a-zA-Z]+$/.test(args[0])?args[0]:'rpc_read'):methods[key];
      try{return await original.apply(target,args);}
      catch(error){
        if(error instanceof ApiError)throw error;
        const e=error as {code?:unknown;info?:{error?:{code?:unknown}};error?:{code?:unknown}}|null;
        const code=typeof e?.code==='string'&&['TIMEOUT','NETWORK_ERROR','SERVER_ERROR','BAD_DATA','CALL_EXCEPTION','UNKNOWN_ERROR'].includes(e.code)?e.code:'RPC_ERROR';
        const rpcCode=e?.info?.error?.code??e?.error?.code??e?.code;
        log(JSON.stringify({event:'invoice_rpc_read_failed',method,code,...(typeof rpcCode==='number'&&Number.isSafeInteger(rpcCode)?{rpcCode}:{}),at:new Date().toISOString()}));
        const timeout=code==='TIMEOUT';
        throw new ApiError(timeout?504:code==='CALL_EXCEPTION'||code==='BAD_DATA'?502:503,timeout?'INVOICE_RPC_TIMEOUT':'INVOICE_RPC_READ_FAILED',
          `Invoice verification read failed (${method}). Refresh status before signing; no current invoice verification is claimed.`);
      }
    };
  }});
}
