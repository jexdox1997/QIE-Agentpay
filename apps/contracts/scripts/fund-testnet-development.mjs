import {config} from 'dotenv';
import {Wallet,computeAddress,getAddress,getCreateAddress,parseEther,formatEther,keccak256} from 'ethers';
import {existsSync,writeFileSync,renameSync,readFileSync} from 'node:fs';
const sender=getAddress('0x3B22D5dE9Dcc8fcD7d88123AA99B1D3420FF4A72');
const transfers=[{name:'merchant',to:getAddress('0x745DEC0F5766fe154EFDeD735FC628023BF20863'),amount:'0.01'},
 {name:'customer',to:getAddress('0x0DcaC27019D47108b5Cc143c00dD67D135f76C1F'),amount:'0.05'}];
const urls=['https://rpc4testnet.qie.digital/','https://rpc5testnet.qie.digital/'];
const path=new URL('../deployments/funding-testnet-2026-11-24.json',import.meta.url);
const methods=new Set(['eth_chainId','eth_getBlockByNumber','eth_getBalance','eth_getTransactionCount','eth_getCode','eth_gasPrice','eth_maxPriorityFeePerGas','eth_estimateGas','eth_getTransactionReceipt','eth_getTransactionByHash']);
let requestId=0,stage='read-only preflight',record;
class FundingStop extends Error {}
const stop=message=>{throw new FundingStop(message);};
const hex=value=>'0x'+value.toString(16);
async function rpc(index,method,params){
 if(!methods.has(method))stop('Non-read method blocked outside the single submission boundary.');
 return transport(index,method,params);
}
async function transport(index,method,params){
 // No transport retries or redirects, especially for transaction submission.
 const response=await fetch(urls[index],{method:'POST',redirect:'error',headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:++requestId,method,params}),signal:AbortSignal.timeout(15000)});
 if(!response.ok)throw Error();const body=await response.json();if(body.error||body.jsonrpc!=='2.0'||body.id!==requestId)throw Error();return body.result;
}
async function chains(){for(let index=0;index<2;index++)if(BigInt(await rpc(index,'eth_chainId',[]))!==1983n)stop('Wrong chain: funding is restricted to QIE Testnet 1983.');}
async function snapshot(){
 await chains();const result=[];
 for(let index=0;index<2;index++){
  const head=await rpc(index,'eth_getBlockByNumber',['latest',false]);
  const balances={};for(const account of [{name:'sender',to:sender},...transfers]){
   const balance=BigInt(await rpc(index,'eth_getBalance',[account.to,'latest']));
   const pending=BigInt(await rpc(index,'eth_getBalance',[account.to,'pending']));
   balances[account.name]={balanceWei:balance.toString(),balanceQIE:formatEther(balance),pendingWei:pending.toString()};
  }
  result.push({rpc:urls[index],block:Number(BigInt(head.number)),nonce:Number(BigInt(await rpc(index,'eth_getTransactionCount',[sender,'latest']))),
   pendingNonce:Number(BigInt(await rpc(index,'eth_getTransactionCount',[sender,'pending']))),gasPriceWei:BigInt(await rpc(index,'eth_gasPrice',[])).toString(),balances});
 }
 const anchor=hex(BigInt(Math.min(result[0].block,result[1].block)));
 const a=await rpc(0,'eth_getBlockByNumber',[anchor,false]),b=await rpc(1,'eth_getBlockByNumber',[anchor,false]);
 if(a.hash!==b.hash)stop('RPC blockchain evidence differs.');
 if(result[0].nonce!==result[1].nonce||result[0].pendingNonce!==result[1].pendingNonce||JSON.stringify(result[0].balances)!==JSON.stringify(result[1].balances))stop('RPC nonce or balance evidence differs.');
 return result;
}
async function quote(transfer,nonce){
 await chains();for(let index=0;index<2;index++)if(await rpc(index,'eth_getCode',[transfer.to,'latest'])!=='0x')stop('Recipient is not the authorized plain development wallet.');
 const block=await rpc(0,'eth_getBlockByNumber',['latest',false]);
 const price=BigInt(await rpc(0,'eth_gasPrice',[]));
 const tx={from:sender,to:transfer.to,value:hex(parseEther(transfer.amount)),data:'0x',chainId:'0x7bf',nonce:hex(BigInt(nonce))};
 let cap;
 if(block.baseFeePerGas!==undefined&&block.baseFeePerGas!==null){
  const tip=BigInt(await rpc(0,'eth_maxPriorityFeePerGas',[]));cap=BigInt(block.baseFeePerGas)*2n+tip;
  Object.assign(tx,{type:'0x2',maxFeePerGas:hex(cap),maxPriorityFeePerGas:hex(tip)});
 }else{cap=price;Object.assign(tx,{type:'0x0',gasPrice:hex(cap)});}
 if(cap<=0n||cap>1000000000n)stop('Fee cap outside the conservative funding safety bound.');
 const estimate=BigInt(await rpc(0,'eth_estimateGas',[tx]));const gas=(estimate*120n+99n)/100n;
 if(estimate!==21000n||gas>100000n||gas>BigInt(block.gasLimit))stop('Unexpected native-transfer gas requirement.');
 tx.gas=hex(gas);if(BigInt(await rpc(0,'eth_estimateGas',[tx]))>gas)stop('Complete transfer envelope exceeds gas limit.');
 return{tx,gasEstimate:estimate.toString(),gasLimit:gas.toString(),feeCapWei:cap.toString(),maximumFeeWei:(gas*cap).toString()};
}
function save(){const temp=new URL(path.href+'.tmp');writeFileSync(temp,JSON.stringify(record,null,2)+'\n',{mode:0o600});renameSync(temp,path);}
async function investigate(hash){
 const findings=[];for(let index=0;index<2;index++){
  try{const receipt=await rpc(index,'eth_getTransactionReceipt',[hash]),tx=await rpc(index,'eth_getTransactionByHash',[hash]);
   findings.push({rpc:urls[index],receiptStatus:receipt?.status??null,transactionPresent:!!tx,confirmedNonce:Number(BigInt(await rpc(index,'eth_getTransactionCount',[sender,'latest']))),pendingNonce:Number(BigInt(await rpc(index,'eth_getTransactionCount',[sender,'pending'])))});
  }catch{findings.push({rpc:urls[index],available:false});}
 }
 console.log(JSON.stringify({transactionHash:hash,readOnlyInvestigation:findings,noRetry:true}));return findings;
}
async function verify(transfer,nonce,hash,initialBalance){
 let receipts;
 for(let attempt=0;attempt<24;attempt++){
  receipts=[];for(let index=0;index<2;index++)receipts.push(await rpc(index,'eth_getTransactionReceipt',[hash]));
  if(receipts.every(Boolean))break;
  await new Promise(resolve=>setTimeout(resolve,5000));
 }
 if(!receipts?.every(Boolean))stop('Confirmation uncertain; no retry is permitted.');
 const evidence=[];
 for(let index=0;index<2;index++){
  await chains();const r=receipts[index],tx=await rpc(index,'eth_getTransactionByHash',[hash]);
  if(!tx||r.status!=='0x1'||r.transactionHash.toLowerCase()!==hash.toLowerCase()||tx.hash.toLowerCase()!==hash.toLowerCase()||BigInt(tx.chainId)!==1983n||
   tx.from.toLowerCase()!==sender.toLowerCase()||r.from.toLowerCase()!==sender.toLowerCase()||tx.to?.toLowerCase()!==transfer.to.toLowerCase()||r.to?.toLowerCase()!==transfer.to.toLowerCase()||
   BigInt(tx.value)!==parseEther(transfer.amount)||BigInt(tx.nonce)!==BigInt(nonce)||tx.input!=='0x'||r.contractAddress!==null||tx.blockHash!==r.blockHash||tx.blockNumber!==r.blockNumber)stop('Funding receipt or transaction verification failed.');
  const block=await rpc(index,'eth_getBlockByNumber',[r.blockNumber,false]);
  if(block.hash!==r.blockHash||!block.transactions.some(value=>value.toLowerCase()===hash.toLowerCase()))stop('Funding receipt is not canonical.');
  const balance=BigInt(await rpc(index,'eth_getBalance',[transfer.to,r.blockNumber]));
  if(balance!==initialBalance+parseEther(transfer.amount))stop('Recipient balance differs from confirmed funding amount.');
  const gas=BigInt(r.gasUsed),price=BigInt(r.effectiveGasPrice);if(gas!==21000n)stop('Unexpected confirmed native-transfer gas used.');
  evidence.push({rpc:urls[index],receiptStatus:1,blockNumber:Number(BigInt(r.blockNumber)),blockHash:r.blockHash,gasUsed:gas.toString(),effectiveGasPriceWei:price.toString(),actualFeeWei:(gas*price).toString(),actualFeeQIE:formatEther(gas*price),recipientBalanceQIE:formatEther(balance)});
 }
 if(evidence[0].blockHash!==evidence[1].blockHash||evidence[0].actualFeeWei!==evidence[1].actualFeeWei)stop('Independent receipt evidence differs.');
 return evidence;
}
async function main(){
 await chains();config({path:new URL('../.env',import.meta.url),quiet:true});
 if(process.env.CONFIRM_QIE_TESTNET_DEPLOYMENT!=='false')stop('Deployment authorization must remain disabled.');
 if(computeAddress(process.env.QIE_TESTNET_PRIVATE_KEY??'')!==sender)stop('Dedicated Testnet sender configuration mismatch.');
 if(new Set(transfers.map(t=>t.to)).size!==2||transfers.some(t=>t.to===sender))stop('Recipient validation failed.');
 const before=await snapshot();const first=await quote(transfers[0],before[0].pendingNonce),second=await quote(transfers[1],before[0].pendingNonce+1);
 const maximumTotal=parseEther('0.06')+BigInt(first.maximumFeeWei)+BigInt(second.maximumFeeWei);
 if(before[0].nonce!==before[0].pendingNonce||BigInt(before[0].balances.sender.balanceWei)<maximumTotal||BigInt(before[0].balances.sender.pendingWei)<maximumTotal)stop('Sender funds or nonce are not ready.');
 console.log(JSON.stringify({readOnlyPreflight:true,chainId:1983,sender,recipients:transfers,snapshots:before,quotes:[first,second].map((q,index)=>({recipient:transfers[index].name,gasEstimate:q.gasEstimate,gasLimit:q.gasLimit,feeCapWei:q.feeCapWei,maximumFeeQIE:formatEther(BigInt(q.maximumFeeWei))})),maximumTotalQIE:formatEther(maximumTotal),recordAlreadyExists:existsSync(path)},null,2));
 if(process.env.CONFIRM_QIE_TESTNET_FUNDING!=='true'){console.log('Read-only preflight completed; no signer created and no broadcast.');return;}
 if(existsSync(path))stop('A funding record already exists; investigate it instead of repeating transfers.');
 if(before[0].nonce!==1)stop('Expected dedicated wallet nonce 1; investigate history before funding.');
 record={chainId:1983,sender,authorizedTotalQIE:'0.06',createdAt:new Date().toISOString(),initialSnapshots:before,transfers:[],status:'started'};
 writeFileSync(path,JSON.stringify(record,null,2)+'\n',{flag:'wx',mode:0o600});
 const wallet=new Wallet(process.env.QIE_TESTNET_PRIVATE_KEY);
 for(let index=0;index<transfers.length;index++){
  const transfer=transfers[index];stage=`${transfer.name} pre-broadcast checks`;
  const current=await snapshot(),nonce=1+index;
  if(current[0].nonce!==nonce||current[0].pendingNonce!==nonce)stop('Nonce changed or pending transaction exists; no transfer submitted.');
  const q=await quote(transfer,nonce),tx=q.tx;
  if(BigInt(current[0].balances.sender.balanceWei)<parseEther(transfer.amount)+BigInt(q.maximumFeeWei))stop('Balance no longer covers transfer and maximum fee.');
  await chains();
  // ethers accepts gasLimit, not the RPC field gas. All amounts/fees are explicit.
  const request={chainId:1983,nonce,from:sender,to:transfer.to,value:parseEther(transfer.amount),data:'0x',gasLimit:BigInt(tx.gas),type:Number(BigInt(tx.type)),
   ...(tx.type==='0x2'?{maxFeePerGas:BigInt(tx.maxFeePerGas),maxPriorityFeePerGas:BigInt(tx.maxPriorityFeePerGas)}:{gasPrice:BigInt(tx.gasPrice)})};
  const signed=await wallet.signTransaction(request),hash=keccak256(signed);
  const entry={...transfer,nonce,transactionHash:hash,status:'signed-not-submitted',quote:{gasLimit:q.gasLimit,feeCapWei:q.feeCapWei,maximumFeeWei:q.maximumFeeWei}};
  record.transfers.push(entry);save();entry.status='submission-started';save();stage=`${transfer.name} submission or confirmation`;
  console.log(`QIE Testnet ${transfer.name} funding submission: ${hash}`);
  try{
   const returned=await transport(0,'eth_sendRawTransaction',[signed]);if(typeof returned!=='string'||returned.toLowerCase()!==hash.toLowerCase())throw Error();
   entry.status='submitted';save();entry.verifications=await verify(transfer,nonce,hash,BigInt(current[0].balances[transfer.name].balanceWei));
   entry.status='confirmed';save();
   console.log(JSON.stringify({confirmed:transfer.name,transactionHash:hash,amountQIE:transfer.amount,actualFeeQIE:entry.verifications[0].actualFeeQIE,verifiedByBothRpcs:true}));
  }catch{entry.status='investigation-required';entry.investigation=await investigate(hash);save();stop('Submission/confirmation outcome requires investigation. No retry or later transfer was attempted.');}
 }
 record.finalSnapshots=await snapshot();record.status='complete';record.completedAt=new Date().toISOString();
 record.totalActualFeeWei=record.transfers.reduce((sum,t)=>sum+BigInt(t.verifications[0].actualFeeWei),0n).toString();save();
 console.log(JSON.stringify({completed:true,totalActualFeeQIE:formatEther(BigInt(record.totalActualFeeWei)),finalSnapshots:record.finalSnapshots,record:'deployments/funding-testnet-2026-11-24.json'},null,2));
}
void main().catch(error=>{console.error(error instanceof FundingStop?error.message:`Funding stopped at ${stage}; upstream details withheld. Investigate any recorded hash before retrying.`);process.exitCode=1;});
