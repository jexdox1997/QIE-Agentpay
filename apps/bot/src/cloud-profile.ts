import {loadConfig} from './config.js';
import {verifyTestnetApi} from './testnet-profile.js';
import {isIP} from 'node:net';
export function cloudBotEnvironment(env:NodeJS.ProcessEnv):NodeJS.ProcessEnv{
 if(Object.entries(env).some(([key,value])=>value&&(/PRIVATE.?KEY|MNEMONIC|SEED.?PHRASE/i.test(key)||(/CONFIRM_QIE_.*(?:DEPLOYMENT|FUNDING)|COMPATIBILITY/i.test(key)&&value==='true'))))throw Error('Signing/deployment material is forbidden in the cloud bot.');
 if(env.CLOUD_POLLING_ENABLED!=='true')throw Error('Cloud polling requires an explicitly approved singleton handover.');
 if(!env.PUBLIC_WEB_ORIGIN||!env.API_BASE_URL||!env.BOT_API_TOKEN)throw Error('Cloud API URL, public signing origin and service authentication are required.');
 const config=loadConfig({...env,EXPECTED_CHAIN_ID:'1983'});const u=new URL(config.API_BASE_URL),publicUrl=new URL(config.PUBLIC_WEB_ORIGIN!);
 if(isIP(u.hostname.replace(/^\[|\]$/g,''))||/\.(?:localhost|local)$/.test(u.hostname))throw Error('Cloud API must use a verified service DNS hostname.');
 if(env.EXPECTED_CHAIN_ID&&env.EXPECTED_CHAIN_ID!=='1983')throw Error('Cloud bot is Testnet-only.');
 if(env.NODE_ENV&&env.NODE_ENV!=='production')throw Error('Cloud bot requires production mode.');
 if(['localhost','127.0.0.1','[::1]'].includes(u.hostname)||['localhost','127.0.0.1','[::1]'].includes(publicUrl.hostname))throw Error('Loopback cloud URLs are forbidden.');
 if(u.protocol!=='https:'&&(env.CLOUD_PRIVATE_API_HTTP!=='true'||u.protocol!=='http:'||u.hostname.includes('.')&&!u.hostname.endsWith('.internal')))throw Error('API must use HTTPS or explicitly approved Render private HTTP.');
 return{...env,NODE_ENV:'production',EXPECTED_CHAIN_ID:'1983',PUBLIC_WEB_ORIGIN:publicUrl.origin,CLOUD_MODE:'qie-testnet',API_TIMEOUT_MS:env.API_TIMEOUT_MS??'25000'};
}
export async function verifyCloudApi(env:NodeJS.ProcessEnv,fetcher:typeof fetch=fetch){
 const read=async(path:string)=>{const response=await fetcher(new URL(path,env.API_BASE_URL),{headers:{authorization:'Bearer '+env.BOT_API_TOKEN},signal:AbortSignal.timeout(5000),redirect:'error'});if(!response.ok)throw Error('Cloud API verification failed.');return response.json();};
 const [network,config,ready]=await Promise.all([read('/api/network'),read('/api/invoice-config'),read('/ready')]);
 verifyTestnetApi(network,config);
 if((config as {publicWebOrigin?:unknown}).publicWebOrigin!==env.PUBLIC_WEB_ORIGIN||(ready as {status?:unknown}).status!=='ready')throw Error('API readiness/public signing origin mismatch.');
}
