import {loadConfig} from './config.js';
async function main(){
 if(process.env.QIE_MAINNET_RUNTIME_ENABLED!=='true')throw Error();
 const c=loadConfig(process.env);if(c.EXPECTED_CHAIN_ID!==1990||!c.PUBLIC_WEB_ORIGIN||!process.env.API_BASE_URL||!c.BOT_API_TOKEN)throw Error();
 const read=async(path:string)=>{const r=await fetch(new URL(path,c.API_BASE_URL),{headers:{authorization:'Bearer '+c.BOT_API_TOKEN},signal:AbortSignal.timeout(25000),redirect:'error'});if(!r.ok)throw Error();return r.json();};
 const n=await read('/api/network'),v=await read('/api/invoice-config');
 if(n.chainId!==1990||n.name!=='QIE Mainnet'||n.currency!=='QIE'||v.chainId!==1990||!/^0x[0-9a-fA-F]{40}$/.test(v.contractAddress)||v.contractAddress.toLowerCase()==='0x68347f43aaad7c11fd4fc1b4226c0a166162c1f4'||v.confirmations<3||v.experimentalLocalCompatibility!==false||v.publicWebOrigin!==c.PUBLIC_WEB_ORIGIN)throw Error();
 // The existing worker preserves Gemini quotas and takes facts only from the verified API.
 await import('./main.js');
}
void main().catch(()=>{console.error('Mainnet bot startup blocked: explicit activation and verified Mainnet API/public origin required.');process.exitCode=1;});
