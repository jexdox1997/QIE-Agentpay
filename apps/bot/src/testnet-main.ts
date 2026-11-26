import {config} from 'dotenv';
import {verifyTestnetApi} from './testnet-profile.js';
async function main(){
  config({path:new URL('../.env.local',import.meta.url),quiet:true});
  config({path:new URL('../.env',import.meta.url),quiet:true});
  process.env.API_BASE_URL='http://127.0.0.1:3000';process.env.API_TIMEOUT_MS='25000';process.env.EXPECTED_CHAIN_ID='1983';
  const read=async(path:string)=>{const response=await fetch(new URL(path,process.env.API_BASE_URL),{signal:AbortSignal.timeout(30000),cache:'no-store',redirect:'error'});if(!response.ok)throw Error();return response.json();};
  const [network,invoiceConfig]=await Promise.all([read('/api/network'),read('/api/invoice-config')]);
  verifyTestnetApi(network,invoiceConfig);
  console.log('Verified Testnet API, contract and QIE labels; starting existing bot with preserved credentials.');
  await import('./main.js');
}
void main().catch(()=>{console.error('Testnet bot startup blocked: verify Testnet API and contract before polling. Details withheld.');process.exitCode=1;});
