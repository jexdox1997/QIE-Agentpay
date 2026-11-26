import {FetchRequest,JsonRpcProvider} from 'ethers';
import {cloudApiEnvironment,verifyPersistentMount} from './cloud-profile.js';
import {selectVerifiedTestnetRpc} from './testnet-profile.js';
import {existsSync} from 'node:fs';
import {inspectDatabase} from './storage.js';
async function main(){
  process.umask(0o077);
  const env=cloudApiEnvironment(process.env);verifyPersistentMount(env);
  if(env.CLOUD_MAINTENANCE==='true'){Object.assign(process.env,env);await import('./server.js');return;}
  if(existsSync(env.INVOICE_DB_PATH!))inspectDatabase(env.INVOICE_DB_PATH!,{chainId:1983,contractAddress:env.CONTRACT_ADDRESS!});
  const url=await selectVerifiedTestnetRpc(url=>{const request=new FetchRequest(url);request.timeout=3000;return new JsonRpcProvider(request,1983,{staticNetwork:true,batchMaxCount:1,cacheTimeout:-1});},env.QIE_RPC_URL);
  Object.assign(process.env,env,{QIE_RPC_URL:url});
  await import('./server.js');
}
void main().catch(()=>{console.error('Cloud API startup blocked: validate Testnet identity, required settings and persistent storage. Details withheld.');process.exitCode=1;});
