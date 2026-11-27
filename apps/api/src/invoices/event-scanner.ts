import {ApiError} from '../errors.js';
import {invoiceInterface,type InvoiceChain} from './chain.js';
import type {ReliabilityStore} from './reliability-store.js';
export class EventScanner{
 readonly key:string;
 constructor(private readonly chain:InvoiceChain,private readonly state:ReliabilityStore,private readonly pageBlocks=25){this.key=chain.chainId+':'+chain.contractAddress.toLowerCase();}
 async tick(){
  await this.chain.verify();const provider=this.chain.provider;
  const head=await provider.getBlockNumber(),confirmed=head-this.chain.confirmations+1;
  const cursor=this.state.cursor(this.key);
  if(cursor){const prior=await provider.getBlock(cursor.block);if(!prior)throw new ApiError(503,'SCAN_UNAVAILABLE','Canonical event cursor is unavailable.');if(prior.hash!==cursor.hash){this.state.rewind(this.key);return{rewound:true};}}
  const previous=cursor?.block??this.chain.startBlock-1,from=previous+1,to=Math.min(from+this.pageBlocks-1,confirmed);
  if(to<from)return{scanned:0};const before=await provider.getBlock(to);if(!before?.hash)throw new ApiError(503,'SCAN_UNAVAILABLE','Event range is unavailable.');
  const logs=await provider.getLogs({address:this.chain.contractAddress,fromBlock:from,toBlock:to,topics:[[invoiceInterface.getEvent('InvoiceCreated')!.topicHash,invoiceInterface.getEvent('InvoicePaid')!.topicHash]]});
  if(logs.length>128)throw new ApiError(503,'SCAN_WORK_LIMIT','Event page exceeds its work limit.');
  const events=[];const blocks=new Map<number,string>();
  for(const log of logs){
   if(log.removed||log.address.toLowerCase()!==this.chain.contractAddress.toLowerCase()||log.blockNumber<from||log.blockNumber>to)throw new ApiError(503,'SCAN_UNVERIFIED','Event page could not be verified.');
   const event=invoiceInterface.parseLog(log);if(!event||!['InvoiceCreated','InvoicePaid'].includes(event.name))throw new ApiError(503,'SCAN_UNVERIFIED','Event page could not be verified.');
   const block=blocks.get(log.blockNumber)??(await provider.getBlock(log.blockNumber))?.hash;if(!block||block!==log.blockHash)throw new ApiError(503,'SCAN_UNVERIFIED','Event block is not canonical.');blocks.set(log.blockNumber,block);
   events.push({invoice:String(event.args.invoiceId).toLowerCase(),hash:log.transactionHash.toLowerCase(),block:log.blockNumber,blockHash:log.blockHash,kind:event.name});
  }
  const after=await provider.getBlock(to);if(after?.hash!==before.hash)throw new ApiError(503,'SCAN_UNVERIFIED','Event range changed during verification.');
  this.state.saveScan(this.key,previous,to,before.hash,events,cursor?.hash);return{scanned:to-from+1};
 }
}
