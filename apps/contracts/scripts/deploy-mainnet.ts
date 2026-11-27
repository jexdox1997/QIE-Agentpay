import {existsSync,writeFileSync,mkdirSync} from 'node:fs';
import {artifacts} from 'hardhat';
import {Wallet,FetchRequest,JsonRpcProvider,keccak256} from 'ethers';
import {mainnetRpcUrls,MAINNET_GENESIS,requireMainnetAuthorization,prepareMainnetDeployment,verifyMainnet} from './mainnet-deployment.ts';
async function main(){
 const auth=requireMainnetAuthorization(process.env),dir=new URL('../deployments/',import.meta.url),record=new URL('mainnet.json',dir),attempt=new URL('mainnet-attempt.json',dir);if(existsSync(record)||existsSync(attempt))throw Error('Existing deployment or attempt must be reconciled; no retry.');
 const key=process.env.QIE_MAINNET_PRIVATE_KEY,publicAddress=process.env.QIE_MAINNET_DEPLOYER_ADDRESS;if(!key||!/^0x[0-9a-f]{64}$/i.test(key)||!publicAddress)throw Error('Dedicated Mainnet key and public address required.');const wallet=new Wallet(key);if(wallet.address.toLowerCase()!==publicAddress.toLowerCase())throw Error('Dedicated sender mismatch.');
 const a=await artifacts.readArtifact('QIEInvoicePayments'),runtimeHash=keccak256(a.deployedBytecode);const providers=mainnetRpcUrls(process.env.QIE_MAINNET_RPC_URL).map(url=>{const q=new FetchRequest(url);q.timeout=10000;q.retryFunc=async()=>false;return new JsonRpcProvider(q,1990,{staticNetwork:true,batchMaxCount:1,cacheTimeout:-1});});
 let journal:Record<string,unknown>|undefined;const save=()=>writeFileSync(attempt,JSON.stringify(journal,null,2),{mode:0o600});
 try{
  // Both official endpoints must agree before signing. No automatic submission retry/failover.
  const independent=await prepareMainnetDeployment(providers[1]!,publicAddress,a.bytecode,runtimeHash),ready=await prepareMainnetDeployment(providers[0]!,publicAddress,a.bytecode,runtimeHash);
  if(!ready.sufficient||!independent.sufficient||!ready.simulationVerified||!independent.simulationVerified||ready.nonce!==auth.nonce||independent.nonce!==auth.nonce||ready.predicted!==independent.predicted||ready.predicted.toLowerCase()==='0x68347f43aaad7c11fd4fc1b4226c0a166162c1f4'||ready.required>auth.cap||independent.required>auth.cap)throw Error('Nonce, deployment isolation, funding, simulation or explicit spend cap failed.');requireMainnetAuthorization(process.env);
  mkdirSync(dir,{recursive:true});journal={chainId:1990,from:ready.from,nonce:ready.nonce.toString(),predictedAddress:ready.predicted,state:'signing'};writeFileSync(attempt,JSON.stringify(journal,null,2),{flag:'wx',mode:0o600});
  const signed=await wallet.signTransaction(ready.tx),hash=keccak256(signed);journal={...journal,transactionHash:hash,state:'submission-uncertain'};save();
  console.log(`Mainnet deployment submission hash: ${hash}`);const sent=await providers[0]!.broadcastTransaction(signed);if(sent.hash!==hash)throw Error('Submission hash mismatch.');
  const receipt=await providers[0]!.waitForTransaction(hash,3,120000);if(!receipt||receipt.status!==1)throw Error('Receipt failed or uncertain.');
  for(const provider of providers){await verifyMainnet(provider);const r=await provider.getTransactionReceipt(hash),block=await provider.getBlock(receipt.blockNumber),head=await provider.getBlockNumber();if(!r||r.status!==1||r.from.toLowerCase()!==ready.from.toLowerCase()||r.contractAddress?.toLowerCase()!==ready.predicted.toLowerCase()||r.blockHash!==receipt.blockHash||block?.hash!==r.blockHash||head-r.blockNumber+1<3||keccak256(await provider.getCode(ready.predicted))!==runtimeHash)throw Error('Independent deployment proof failed.');}
  const verified={chainId:1990,contractAddress:ready.predicted,startBlock:receipt.blockNumber,transactionHash:hash,blockHash:receipt.blockHash,runtimeHash,genesisHash:MAINNET_GENESIS};writeFileSync(record,JSON.stringify(verified,null,2),{flag:'wx',mode:0o600});journal={...journal,state:'verified',actualFeeWei:receipt.fee.toString()};save();console.log(`Verified QIE Mainnet contract: ${ready.predicted}`);
 }finally{providers.forEach(p=>p.destroy());}
}
void main().catch(()=>{console.error('Mainnet deployment stopped; details withheld. No automatic retry. Reconcile the attempt hash, sender nonce and predicted address through both official RPCs before another action.');process.exitCode=1;}).finally(()=>{process.env.CONFIRM_QIE_MAINNET_DEPLOYMENT='false';});
