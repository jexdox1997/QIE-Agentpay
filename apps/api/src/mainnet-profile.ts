import {readFileSync,existsSync,lstatSync} from 'node:fs';
import {resolve,basename} from 'node:path';
import {getAddress} from 'ethers';
import {z} from 'zod';
import {contractRuntimeHash} from './invoices/abi.js';
export const mainnetNetwork={chainId:1990 as const,name:'QIE Mainnet',symbol:'QIE',decimals:18,explorer:'https://mainnet.qie.digital/',rpcUrls:['https://rpc1mainnet.qie.digital/','https://rpc5mainnet.qie.digital/'] as const,genesisHash:'0x29201b5e521f8560719588ff56835ba0565702dcc2f407f9ae6dfe38cd268afa'};
export interface DeploymentIdentity {chainId:1983|1990;contractAddress:string;startBlock:number;transactionHash:string;blockHash:string;rpcUrls:readonly string[];genesisHash?:string}
const hash=z.string().regex(/^0x[0-9a-f]{64}$/i).refine(v=>!/^0x0+$/i.test(v));
const record=z.object({chainId:z.literal(1990),contractAddress:z.string().refine(v=>{try{return getAddress(v)!=='0x0000000000000000000000000000000000000000'&&getAddress(v)!=='0x68347F43AAAD7C11fd4fc1b4226c0a166162C1f4';}catch{return false;}}),startBlock:z.number().int().positive(),transactionHash:hash,blockHash:hash,runtimeHash:z.literal(contractRuntimeHash),genesisHash:z.literal(mainnetNetwork.genesisHash)}).strict();
export function parseMainnetDeployment(input:unknown):DeploymentIdentity&{runtimeHash:string}{const v=record.safeParse(input);if(!v.success)throw Error('Verified Mainnet deployment record required; Testnet identity cannot be reused.');return{...v.data,contractAddress:getAddress(v.data.contractAddress),rpcUrls:mainnetNetwork.rpcUrls};}
export function readMainnetDeployment(path:string|undefined){if(!path||!existsSync(path))throw Error('Mainnet deployment record missing; no database activated.');try{return parseMainnetDeployment(JSON.parse(readFileSync(path,'utf8')));}catch{throw Error('Mainnet deployment record invalid; no database activated.');}}
export function mainnetEnvironment(env:NodeJS.ProcessEnv){
 if(env.QIE_MAINNET_RUNTIME_ENABLED!=='true')throw Error('Mainnet runtime requires explicit activation; live Testnet is unchanged.');
 if(env.NODE_ENV!==undefined&&env.NODE_ENV!=='production')throw Error('Mainnet requires production security controls.');
 if(env.HOST!==undefined&&env.HOST!=='127.0.0.1')throw Error('Mainnet demo must remain behind the loopback gateway.');
 const deployment=readMainnetDeployment(env.QIE_MAINNET_DEPLOYMENT_FILE);
 if(!env.BOT_API_TOKEN||env.BOT_API_TOKEN.length<32)throw Error('Strong server-side bot authentication required on Mainnet.');
 const path=resolve(env.INVOICE_DB_PATH??'data/invoices-mainnet.sqlite');if(!/^invoices-mainnet(?:-[a-z0-9-]+)?\.sqlite$/.test(basename(path)))throw Error('Dedicated Mainnet invoice database path required.');
 if(!existsSync(path)&&env.QIE_MAINNET_ALLOW_EMPTY_DATABASE!=='true')throw Error('Mainnet database creation requires explicit first-start approval.');
 if(existsSync(path)&&(!lstatSync(path).isFile()||lstatSync(path).isSymbolicLink()))throw Error('Regular dedicated Mainnet storage required.');
 for(const[key,value]of Object.entries({CHAIN_ID:'1990',CONTRACT_ADDRESS:deployment.contractAddress,CONTRACT_START_BLOCK:String(deployment.startBlock)}))if(env[key]!==undefined&&env[key]!.toLowerCase()!==value.toLowerCase())throw Error('Conflicting Mainnet deployment settings.');
 const rpc=env.QIE_RPC_URL??mainnetNetwork.rpcUrls[0];if(!mainnetNetwork.rpcUrls.some(v=>v===rpc))throw Error('Verified official Mainnet RPC1/5 required.');
 const confirmations=Number(env.INVOICE_CONFIRMATIONS??3);if(!Number.isSafeInteger(confirmations)||confirmations<3)throw Error('Mainnet requires at least three confirmations.');
 return{...env,CHAIN_ID:'1990',CONTRACT_ADDRESS:deployment.contractAddress,CONTRACT_START_BLOCK:String(deployment.startBlock),INVOICE_CONFIRMATIONS:String(confirmations),INVOICE_DB_PATH:path,QIE_RPC_URL:rpc,HOST:env.HOST??'127.0.0.1',PORT:env.PORT??'3001',NODE_ENV:env.NODE_ENV??'production'};
}
