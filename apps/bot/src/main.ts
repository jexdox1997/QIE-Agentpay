import {config as dotenv} from 'dotenv';
import {fileURLToPath} from 'node:url';
import {runBot} from './worker.js';
if(process.env.EXPECTED_CHAIN_ID!=='1990')dotenv({path:fileURLToPath(new URL('../.env',import.meta.url)),quiet:true});
void runBot().catch(()=>{console.error('Bot startup or polling failed. Check local configuration, Telegram connectivity and singleton ownership. Details withheld.');process.exitCode=1;});
