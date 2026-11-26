import {artifacts} from 'hardhat';
import {FetchRequest,JsonRpcProvider,formatEther,formatUnits,getCreateAddress,keccak256} from 'ethers';
import {readdirSync,readFileSync} from 'node:fs';
import {TESTNET_PRIMARY_RPC,TESTNET_BACKUP_RPC} from './testnet-rpc.ts';
import {verifyQieChain} from './testnet-guard.ts';
const wallet='0x3B22D5dE9Dcc8fcD7d88123AA99B1D3420FF4A72';
const allowed=new Set(['eth_chainId','eth_getBlockByNumber','eth_getBalance','eth_getTransactionCount','eth_gasPrice','eth_maxPriorityFeePerGas','eth_getCode']);
async function main(){
 const providers=[TESTNET_PRIMARY_RPC,TESTNET_BACKUP_RPC].map(url=>{const request=new FetchRequest(url);request.timeout=10000;return new JsonRpcProvider(request,1983,{staticNetwork:true,batchMaxCount:1,cacheTimeout:-1});});
 const read=async(p:JsonRpcProvider,method:string,params:unknown[])=>{if(!allowed.has(method))throw Error();return p.send(method,params);};
 try{
  for(const p of providers)await verifyQieChain(p);
  const initial=await Promise.all(providers.map(p=>read(p,'eth_getBlockByNumber',['latest',false])));
  const anchor=BigInt(initial[0].number)<BigInt(initial[1].number)?initial[0].number:initial[1].number;
  const predicted=getCreateAddress({from:wallet,nonce:0});
  const records=readdirSync(new URL('../deployments/',import.meta.url)).filter(name=>name.endsWith('.json')).map(name=>{
   const value=JSON.parse(readFileSync(new URL('../deployments/'+name,import.meta.url),'utf8'));
   return{file:name,chainId:Number(value.chainId),contractAddress:/^0x[0-9a-f]{40}$/i.test(value.contractAddress)?value.contractAddress:'invalid',startBlock:Number(value.startBlock)};
  });
  const snapshots=await Promise.all(providers.map(async(p,index)=>{
   const [genesis,block,balance,pendingBalance,nonce,pendingNonce,gasPrice,priority,code]=await Promise.all([
    read(p,'eth_getBlockByNumber',['0x0',false]),read(p,'eth_getBlockByNumber',[anchor,false]),read(p,'eth_getBalance',[wallet,'latest']),read(p,'eth_getBalance',[wallet,'pending']),
    read(p,'eth_getTransactionCount',[wallet,'latest']),read(p,'eth_getTransactionCount',[wallet,'pending']),read(p,'eth_gasPrice',[]),read(p,'eth_maxPriorityFeePerGas',[]),read(p,'eth_getCode',[predicted,'latest'])]);
   return{endpoint:index===0?'RPC4 primary':'RPC5 backup',chainId:1983,initialBlock:Number(BigInt(initial[index].number)),initialTimestamp:Number(BigInt(initial[index].timestamp)),
    genesisHash:genesis.hash,anchorBlock:Number(BigInt(anchor)),anchorHash:block.hash,baseFeeWei:block.baseFeePerGas??null,blockGasLimit:BigInt(block.gasLimit).toString(),
    wallet,balanceQIE:formatEther(BigInt(balance)),pendingBalanceQIE:formatEther(BigInt(pendingBalance)),latestNonce:Number(BigInt(nonce)),pendingNonce:Number(BigInt(pendingNonce)),
    gasPriceWei:BigInt(gasPrice).toString(),gasPriceGwei:formatUnits(BigInt(gasPrice),'gwei'),priorityFeeWei:BigInt(priority).toString(),nonceZeroCreationAddress:predicted,nonceZeroCreationCodePresent:code!=='0x'};
  }));
  await new Promise(resolve=>setTimeout(resolve,10000));
  for(let i=0;i<providers.length;i++){
   const end=await read(providers[i],'eth_getBlockByNumber',['latest',false]);
   Object.assign(snapshots[i]!,{finalBlock:Number(BigInt(end.number)),blocksAdvanced:Number(BigInt(end.number))-snapshots[i]!.initialBlock,finalTimestamp:Number(BigInt(end.timestamp))});
   await verifyQieChain(providers[i]!);
  }
  const artifact=await artifacts.readArtifact('QIEInvoicePayments');
  console.log(JSON.stringify({readOnly:true,checkedAt:new Date().toISOString(),snapshots,matchingGenesis:snapshots[0]!.genesisHash===snapshots[1]!.genesisHash,matchingAnchor:snapshots[0]!.anchorHash===snapshots[1]!.anchorHash,
   deploymentRecords:records,compiledRuntimeHash:keccak256(artifact.deployedBytecode)},null,2));
 }finally{for(const p of providers)p.destroy();}
}
void main().catch(()=>{console.error('Read-only Testnet audit failed; upstream details withheld. No signing or submission is implemented.');process.exitCode=1;});
