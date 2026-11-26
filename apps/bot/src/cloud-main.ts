import {cloudBotEnvironment,verifyCloudApi} from './cloud-profile.js';
import {runBot} from './worker.js';
async function main(){const env=cloudBotEnvironment(process.env);await verifyCloudApi(env);await runBot(env,true);}
void main().catch(()=>{console.error('Cloud bot blocked: verify Testnet API, secrets and approved singleton handover. Details withheld.');process.exitCode=1;});
