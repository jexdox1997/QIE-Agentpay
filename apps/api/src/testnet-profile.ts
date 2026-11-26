import { keccak256 } from 'ethers';
import { contractRuntimeHash } from './invoices/abi.js';
export const testnetProfile = {
  chainId:1983,contractAddress:'0x68347F43AAAD7C11fd4fc1b4226c0a166162C1f4',startBlock:9943672,
  transactionHash:'0x3ea800f826c7e13b7c4fa340f9a5dd86f89a11f24dae47a45d8c48428e0ecb12',
  blockHash:'0x56ff6a28d36f43bfc98ed9899d809a2e87036d22578616897e5a5a5574ef6316',
  rpcUrls:['https://rpc4testnet.qie.digital/','https://rpc5testnet.qie.digital/'],
} as const;
export class TestnetInvariantError extends Error {}
interface Reader {send(method:string,params:unknown[]):Promise<unknown>;getCode(address:string):Promise<string>;destroy():void}
// Startup-only read failover. No transaction methods or runtime transaction retries.
export async function selectVerifiedTestnetRpc(factory:(url:string)=>Reader, preferred?:string) {
  if(preferred!==undefined&&!testnetProfile.rpcUrls.some(url=>url===preferred))throw new TestnetInvariantError('Only official Testnet RPC 4/5 are permitted.');
  const urls=preferred?[preferred,...testnetProfile.rpcUrls.filter(url=>url!==preferred)]:testnetProfile.rpcUrls;
  for(const url of urls){
    const provider=factory(url);
    try{
      if(BigInt(String(await provider.send('eth_chainId',[])))!==1983n)throw new TestnetInvariantError('Testnet chain verification failed.');
      if(keccak256(await provider.getCode(testnetProfile.contractAddress))!==contractRuntimeHash)throw new TestnetInvariantError('Deployed Testnet bytecode verification failed.');
      const receipt=await provider.send('eth_getTransactionReceipt',[testnetProfile.transactionHash]) as {status?:unknown;contractAddress?:unknown;blockNumber?:unknown;blockHash?:unknown}|null;
      const block=await provider.send('eth_getBlockByNumber',['0x'+testnetProfile.startBlock.toString(16),false]) as {hash?:unknown}|null;
      if(!receipt||receipt.status!=='0x1'||typeof receipt.contractAddress!=='string'||receipt.contractAddress.toLowerCase()!==testnetProfile.contractAddress.toLowerCase()||
        BigInt(String(receipt.blockNumber))!==BigInt(testnetProfile.startBlock)||receipt.blockHash!==testnetProfile.blockHash||block?.hash!==receipt.blockHash)throw new TestnetInvariantError('Testnet deployment receipt verification failed.');
      return url;
    }catch(error){if(error instanceof TestnetInvariantError)throw error;}
    finally{provider.destroy();}
  }
  throw new Error('Neither Testnet RPC passed read-only startup verification.');
}
