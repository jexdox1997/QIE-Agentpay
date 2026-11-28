import {loadConfig} from './config.js';
import {runBot} from './worker.js';
async function main(){
 if(process.env.RAILWAY_POLLING_ENABLED!=='true'||process.env.RAILWAY_HANDOVER_CONFIRMED!=='true'||process.env.QIE_MAINNET_RUNTIME_ENABLED!=='true')throw Error();
 const c=loadConfig(process.env);
 if(c.EXPECTED_CHAIN_ID!==1990||c.API_BASE_URL!=='http://127.0.0.1:3001'||!c.PUBLIC_WEB_ORIGIN||!c.BOT_API_TOKEN)throw Error();
 const read=async(path:string)=>{const r=await fetch(new URL(path,c.API_BASE_URL),{headers:{authorization:'Bearer '+c.BOT_API_TOKEN},signal:AbortSignal.timeout(25000),redirect:'error'});if(!r.ok)throw Error();return r.json();};
 const n=await read('/api/network'),v=await read('/api/invoice-config');
 if(n.chainId!==1990||n.name!=='QIE Mainnet'||n.currency!=='QIE'||v.contractAddress?.toLowerCase()!=='0xd3be17242db474b165e493a33f61cd4ffb674d92'||v.confirmations<3||v.experimentalLocalCompatibility!==false||v.publicWebOrigin!==c.PUBLIC_WEB_ORIGIN)throw Error();
 await runBot(process.env,true,()=>process.send?.({type:'polling-ready'}),true);
}
void main().catch(()=>{console.error('Railway worker blocked: check verified Mainnet API, persistent ledger and singleton handover.');process.exitCode=1;});
