import {config as dotenv} from 'dotenv';
import { createApp } from './app.js';
import { ReadRpcClient } from './blockchain/rpc.js';
import { BlockchainService } from './blockchain/service.js';
import { loadConfig } from './config.js';
import { JsonRpcProvider } from 'ethers';
import { InvoiceChain } from './invoices/chain.js';
import { InvoiceStore } from './invoices/store.js';
import { InvoiceService } from './invoices/service.js';
import { localCompatibilityEnabled } from './invoices/local-compatibility.js';
import {RpcLimiter,OperationBudget} from './security.js';
import {ReadinessProbe} from './readiness.js';
import {ReliableRpc,boundedRpcRequest} from './rpc-reliability.js';
import {testnetProfile} from './testnet-profile.js';
import {readMainnetDeployment,mainnetEnvironment} from './mainnet-profile.js';
import {inspectDatabase} from './storage.js';
import {existsSync} from 'node:fs';
import {ApiError} from './errors.js';

if(process.env.CLOUD_MODE!=='qie-testnet'&&process.env.CHAIN_ID!=='1990')dotenv({quiet:true});

if(process.env.CHAIN_ID==='1990')Object.assign(process.env,mainnetEnvironment(process.env));
const config = loadConfig();
const deployment=config.CHAIN_ID===1990?readMainnetDeployment(process.env.QIE_MAINNET_DEPLOYMENT_FILE):testnetProfile;
if(config.CONTRACT_ADDRESS&&existsSync(config.INVOICE_DB_PATH))inspectDatabase(config.INVOICE_DB_PATH,{chainId:config.CHAIN_ID,contractAddress:config.CONTRACT_ADDRESS});
const maintenance=process.env.CLOUD_MODE==='qie-testnet'&&process.env.CLOUD_MAINTENANCE==='true';
const limiter=new RpcLimiter(config.MAX_RPC_CONCURRENCY);
const rpc=boundedRpcRequest(config.QIE_RPC_URL,config.RPC_TIMEOUT_MS);
const primary = new JsonRpcProvider(rpc, config.CHAIN_ID, { staticNetwork: true, batchMaxCount: 1, cacheTimeout: -1 });
if(config.CHAIN_ID!==31337&&!deployment.rpcUrls.some(url=>url===config.QIE_RPC_URL))throw Error('Only official configured-network RPC endpoints are supported.');
const backupUrl=deployment.rpcUrls.find(url=>url!==config.QIE_RPC_URL)!;
const backupRequest=boundedRpcRequest(backupUrl,config.RPC_TIMEOUT_MS);
const reliable=config.CHAIN_ID!==31337?new ReliableRpc([primary,new JsonRpcProvider(backupRequest,config.CHAIN_ID,{staticNetwork:true,batchMaxCount:1,cacheTimeout:-1})],limiter,undefined,undefined,undefined,deployment):undefined;
const provider=reliable?.provider??primary;
const blockchain = new BlockchainService(reliable?{prepare:()=>reliable.prepare(),request:async(method,params,signal)=>{if(signal.aborted)throw new ApiError(504,'RPC_TIMEOUT','Blockchain read timed out.');const value=await provider.send(method,[...params]);if(signal.aborted)throw new ApiError(504,'RPC_TIMEOUT','Blockchain read timed out.');return value;}}:new ReadRpcClient(config.QIE_RPC_URL,fetch,limiter),config.RPC_TIMEOUT_MS,config.CHAIN_ID);
const store = config.CONTRACT_ADDRESS&&!maintenance ? new InvoiceStore(config.INVOICE_DB_PATH) : undefined;
const invoices = config.CONTRACT_ADDRESS && store ? new InvoiceService(new InvoiceChain(provider, config.CHAIN_ID,
  config.CONTRACT_ADDRESS, config.CONTRACT_START_BLOCK, config.INVOICE_CONFIRMATIONS,undefined,limiter), store, new URL(config.WEB_ORIGIN).origin,
  localCompatibilityEnabled(config.CHAIN_ID,config.QIE_RPC_URL,config.WEB_ORIGIN,config.HOST),{globalLimit:config.PREPARATION_GLOBAL_QUOTA,merchantLimit:config.PREPARATION_MERCHANT_QUOTA,retentionSeconds:config.PREPARATION_RETENTION_DAYS*86400},{monitorTimeoutMs:config.MONITOR_TIMEOUT_MS,scanBlocks:config.EVENT_SCAN_BLOCKS}) : undefined;
const verificationCalls=Math.min(32,config.MAX_RPC_CALLS_PER_OPERATION);
if(reliable&&!maintenance){const saved=invoices?.reliability.cursor(invoices.scanner.key);if(saved)reliable.restoreCheckpoint(saved.block,saved.hash);await new OperationBudget(config.OPERATION_TIMEOUT_MS,1,verificationCalls).run(()=>reliable.run(()=>provider.getBlockNumber()));}
const readiness=new ReadinessProbe(async()=>{if(!invoices||!store)throw Error();store.db.prepare('SELECT 1').get();if(reliable)await reliable.run(()=>invoices.chain.verify());else await invoices.chain.verify();},reliable?config.OPERATION_TIMEOUT_MS:4000,5000,reliable?verificationCalls:8);
const server = createApp(blockchain, invoices, config.BOT_API_TOKEN,{maintenance,trustProxyCidrs:config.TRUST_PROXY_CIDRS,internalApiCidrs:config.INTERNAL_API_CIDRS,...(config.BOT_API_TOKEN?{internalToken:config.BOT_API_TOKEN}:{}),httpsOnly:config.NODE_ENV==='production',operationTimeoutMs:config.OPERATION_TIMEOUT_MS,maxOperations:config.MAX_ACTIVE_OPERATIONS,maxRpcCalls:config.MAX_RPC_CALLS_PER_OPERATION},readiness,reliable?work=>reliable.run(work):undefined).listen(config.PORT, config.HOST, () => {
  console.log(`QIE AgentPay API listening on http://${config.HOST}:${config.PORT}`);
});
server.requestTimeout = 10000;
server.headersTimeout = 10000;
server.on('error', () => {
  console.error('API failed to listen. Check HOST, PORT, and whether the port is available.');
  process.exitCode = 1;
});
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    server.close(() => { if(reliable)reliable.destroy();else primary.destroy();store?.close(); });
    const deadline = setTimeout(() => server.closeAllConnections(), config.RPC_TIMEOUT_MS + 1000);
    deadline.unref();
  });
}
