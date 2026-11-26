import {FetchRequest,JsonRpcProvider,getCreateAddress,keccak256,formatEther} from 'ethers';
import {readFileSync,writeFileSync,existsSync} from 'node:fs';
const hash=process.argv[2];
const deployer='0x3B22D5dE9Dcc8fcD7d88123AA99B1D3420FF4A72';
const endpoints=['https://rpc4testnet.qie.digital/','https://rpc5testnet.qie.digital/'];
const allowed=new Set(['eth_chainId','eth_getTransactionReceipt','eth_getTransactionByHash','eth_getBlockByNumber','eth_getCode','eth_getBalance','eth_getTransactionCount']);
async function main(){
 if(!/^0x[0-9a-f]{64}$/i.test(hash??''))throw Error();
 const artifact=JSON.parse(readFileSync(new URL('../artifacts/contracts/QIEInvoicePayments.sol/QIEInvoicePayments.json',import.meta.url),'utf8'));
 const runtimeHash=keccak256(artifact.deployedBytecode),creationHash=keccak256(artifact.bytecode);
 const providers=endpoints.map(url=>{const request=new FetchRequest(url);request.timeout=10000;return new JsonRpcProvider(request,1983,{staticNetwork:true,batchMaxCount:1,cacheTimeout:-1});});
 const read=(p,method,params)=>{if(!allowed.has(method))throw Error();return p.send(method,params);};
 try{
  const snapshots=[];
  for(let i=0;i<providers.length;i++){
   const p=providers[i];if(BigInt(await read(p,'eth_chainId',[]))!==1983n)throw Error();
   const receipt=await read(p,'eth_getTransactionReceipt',[hash]);
   const tx=await read(p,'eth_getTransactionByHash',[hash]);
   if(!receipt||!tx||receipt.transactionHash.toLowerCase()!==hash.toLowerCase()||tx.hash.toLowerCase()!==hash.toLowerCase()||receipt.status!=='0x1'||
    receipt.from.toLowerCase()!==deployer.toLowerCase()||tx.from.toLowerCase()!==deployer.toLowerCase()||receipt.to!==null||tx.to!==null||
    BigInt(tx.chainId)!==1983n||BigInt(tx.nonce)!==0n||BigInt(tx.value)!==0n||keccak256(tx.input)!==creationHash||
    receipt.contractAddress?.toLowerCase()!==getCreateAddress({from:deployer,nonce:0}).toLowerCase()||tx.blockHash!==receipt.blockHash||tx.blockNumber!==receipt.blockNumber)throw Error();
   const [block,latest,code,latestCode,balance,pendingBalance,nonce,pendingNonce]=await Promise.all([
    read(p,'eth_getBlockByNumber',[receipt.blockNumber,false]),read(p,'eth_getBlockByNumber',['latest',false]),
    read(p,'eth_getCode',[receipt.contractAddress,receipt.blockNumber]),read(p,'eth_getCode',[receipt.contractAddress,'latest']),
    read(p,'eth_getBalance',[deployer,'latest']),read(p,'eth_getBalance',[deployer,'pending']),
    read(p,'eth_getTransactionCount',[deployer,'latest']),read(p,'eth_getTransactionCount',[deployer,'pending'])]);
   if(!block||block.hash!==receipt.blockHash||!block.transactions.some(value=>value.toLowerCase()===hash.toLowerCase())||
    keccak256(code)!==runtimeHash||keccak256(latestCode)!==runtimeHash||BigInt(latest.number)<BigInt(receipt.blockNumber)||BigInt(nonce)<1n||BigInt(pendingNonce)<BigInt(nonce))throw Error();
   const gasUsed=BigInt(receipt.gasUsed),effectiveGasPrice=BigInt(receipt.effectiveGasPrice),fee=gasUsed*effectiveGasPrice;
   snapshots.push({rpc:endpoints[i],chainId:1983,contractAddress:receipt.contractAddress,transactionHash:hash,startBlock:Number(BigInt(receipt.blockNumber)),blockHash:receipt.blockHash,
    confirmations:Number(BigInt(latest.number)-BigInt(receipt.blockNumber)+1n),gasUsed:gasUsed.toString(),effectiveGasPriceWei:effectiveGasPrice.toString(),actualFeeWei:fee.toString(),actualFeeQIE:formatEther(fee),
    remainingBalanceWei:BigInt(balance).toString(),remainingBalanceQIE:formatEther(BigInt(balance)),pendingBalanceWei:BigInt(pendingBalance).toString(),confirmedNonce:Number(BigInt(nonce)),pendingNonce:Number(BigInt(pendingNonce)),runtimeHash});
  }
  for(const key of ['chainId','transactionHash','startBlock','blockHash','gasUsed','effectiveGasPriceWei','actualFeeWei','runtimeHash'])if(snapshots[0][key]!==snapshots[1][key])throw Error();
  if(snapshots[0].contractAddress.toLowerCase()!==snapshots[1].contractAddress.toLowerCase())throw Error();
  const path=new URL('../deployments/testnet.json',import.meta.url);
  if(existsSync(path)){const existing=JSON.parse(readFileSync(path,'utf8'));if(existing.transactionHash?.toLowerCase()!==hash.toLowerCase())throw Error();}
  const record={contractName:'QIEInvoicePayments',chainId:1983,deployer,nonce:0,contractAddress:snapshots[0].contractAddress,startBlock:snapshots[0].startBlock,
   transactionHash:hash,blockHash:snapshots[0].blockHash,runtimeHash,creationBytecodeHash:creationHash,gasUsed:snapshots[0].gasUsed,effectiveGasPriceWei:snapshots[0].effectiveGasPriceWei,
   actualFeeWei:snapshots[0].actualFeeWei,actualFeeQIE:snapshots[0].actualFeeQIE,verifiedAt:new Date().toISOString(),rpcVerifications:snapshots};
  writeFileSync(path,JSON.stringify(record,null,2)+'\n',{mode:0o600});
  console.log(JSON.stringify({verified:true,record:'deployments/testnet.json',...record},null,2));
 }finally{for(const provider of providers)provider.destroy();}
}
void main().catch(()=>{console.error('Independent read-only Testnet verification did not pass; no deployment record was created or overwritten. Check the public transaction status before any retry.');process.exitCode=1;});
