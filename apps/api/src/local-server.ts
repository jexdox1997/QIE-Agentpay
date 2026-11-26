import { config } from 'dotenv';
import { readFileSync } from 'node:fs';
config({ path: new URL('../.env.local', import.meta.url), quiet: true });
const deployment = JSON.parse(readFileSync(new URL('../../contracts/deployments/local.json', import.meta.url), 'utf8'));
if (deployment.chainId !== 31337) throw new Error('Local deployment metadata required.');
process.env.CHAIN_ID = '31337'; process.env.QIE_RPC_URL = 'http://127.0.0.1:8545';
process.env.CONTRACT_ADDRESS = deployment.contractAddress; process.env.CONTRACT_START_BLOCK = String(deployment.startBlock);
process.env.HOST = '127.0.0.1'; process.env.PORT = '3000'; process.env.WEB_ORIGIN = 'http://127.0.0.1:3000';
await import('./server.js');
