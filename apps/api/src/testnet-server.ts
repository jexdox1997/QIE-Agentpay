import {config} from 'dotenv';
import {fileURLToPath} from 'node:url';
import {FetchRequest,JsonRpcProvider} from 'ethers';
import {selectVerifiedTestnetRpc,testnetProfile} from './testnet-profile.js';
async function main(){
  config({path:new URL('../.env.local',import.meta.url),quiet:true});
  config({path:new URL('../.env',import.meta.url),quiet:true});
  const url=await selectVerifiedTestnetRpc(url=>{const request=new FetchRequest(url);request.timeout=10000;return new JsonRpcProvider(request,1983,{staticNetwork:true,batchMaxCount:1,cacheTimeout:-1});},process.env.QIE_TESTNET_API_RPC_URL);
  Object.assign(process.env,{CHAIN_ID:'1983',QIE_RPC_URL:url,RPC_TIMEOUT_MS:'10000',
    CONTRACT_ADDRESS:testnetProfile.contractAddress,CONTRACT_START_BLOCK:String(testnetProfile.startBlock),INVOICE_CONFIRMATIONS:'2',
    INVOICE_DB_PATH:fileURLToPath(new URL('../data/invoices-testnet.sqlite',import.meta.url)),HOST:'127.0.0.1',PORT:'3000',WEB_ORIGIN:'http://127.0.0.1:3000'});
  console.log('Verified QIE Testnet 1983 deployment; using separate persistent Testnet database. Hardhat compatibility disabled.');
  await import('./server.js');
}
void main().catch(()=>{console.error('Testnet API startup verification failed. Check official RPC connectivity and deployed contract; details withheld.');process.exitCode=1;});
