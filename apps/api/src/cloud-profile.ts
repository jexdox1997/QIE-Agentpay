import {posix} from 'node:path';
import {accessSync,constants,existsSync,lstatSync,readFileSync,realpathSync} from 'node:fs';
import {loadConfig} from './config.js';
import {testnetProfile} from './testnet-profile.js';
import {isIP} from 'node:net';

export function publicOrigin(value:string|undefined){
  if(!value)throw Error('PUBLIC_WEB_ORIGIN is required.');
  const u=new URL(value);
  if(u.protocol!=='https:'||u.username||u.password||u.search||u.hash||u.pathname!=='/'||isIP(u.hostname.replace(/^\[|\]$/g,''))||!u.hostname.includes('.')||/\.(?:local|localhost|internal)$/.test(u.hostname))throw Error('Public signing origin must be a public HTTPS origin.');
  return u.origin;
}
export function rejectCloudSecrets(env:NodeJS.ProcessEnv){
  if(Object.entries(env).some(([key,value])=>value&&(/PRIVATE.?KEY|MNEMONIC|SEED.?PHRASE/i.test(key)||(/CONFIRM_QIE_.*(?:DEPLOYMENT|FUNDING)|COMPATIBILITY/i.test(key)&&value==='true'))))throw Error('Cloud applications must not contain signing keys or enabled deployment/compatibility flags.');
}
export function cloudApiEnvironment(env:NodeJS.ProcessEnv):NodeJS.ProcessEnv{
  rejectCloudSecrets(env);
  if(env.TELEGRAM_BOT_TOKEN)throw Error('The API must not receive Telegram credentials.');
  const origin=publicOrigin(env.PUBLIC_WEB_ORIGIN);
  for(const key of ['CLOUD_MAINTENANCE','CLOUD_ALLOW_EMPTY_DATABASE'])if(env[key]!==undefined&&!['true','false'].includes(env[key]!))throw Error('Cloud safety flags must be explicit booleans.');
  for(const [key,expected]of Object.entries({CHAIN_ID:'1983',CONTRACT_ADDRESS:testnetProfile.contractAddress,CONTRACT_START_BLOCK:String(testnetProfile.startBlock),NODE_ENV:'production',HOST:'0.0.0.0'}))if(env[key]!==undefined&&env[key]!.toLowerCase()!==expected.toLowerCase())throw Error('Conflicting cloud Testnet configuration.');
  if(!env.PORT||!env.BOT_API_TOKEN||!env.TRUST_PROXY_CIDRS?.trim())throw Error('Cloud PORT, service authentication and verified proxy ranges are required.');
  const mount=env.PERSISTENT_DATA_DIR,path=env.INVOICE_DB_PATH;
  if(!mount||!path||!posix.isAbsolute(mount)||!posix.isAbsolute(path)||mount==='/'||posix.normalize(mount)!==mount||posix.normalize(path)!==path||!path.startsWith(mount+'/')||!path.endsWith('.sqlite'))throw Error('Database must be an absolute SQLite path inside the persistent mount.');
  const rpc=env.QIE_RPC_URL??testnetProfile.rpcUrls[0];
  if(!testnetProfile.rpcUrls.some(x=>x===rpc))throw Error('Only verified official Testnet RPC 4/5 are supported.');
  const result={...env,NODE_ENV:'production',HOST:'0.0.0.0',CHAIN_ID:'1983',CONTRACT_ADDRESS:testnetProfile.contractAddress,
    CONTRACT_START_BLOCK:String(testnetProfile.startBlock),INVOICE_CONFIRMATIONS:env.INVOICE_CONFIRMATIONS??'2',WEB_ORIGIN:origin,QIE_RPC_URL:rpc,
    CLOUD_MODE:'qie-testnet',CLOUD_MAINTENANCE:env.CLOUD_MAINTENANCE??'true',CLOUD_ALLOW_EMPTY_DATABASE:env.CLOUD_ALLOW_EMPTY_DATABASE??'false',RPC_TIMEOUT_MS:env.RPC_TIMEOUT_MS??'3000'};
  const parsed=loadConfig(result);
  if(parsed.INVOICE_CONFIRMATIONS<2||parsed.RPC_TIMEOUT_MS>5000)throw Error('Cloud confirmation/transport limits are unsafe.');
  if(env.WEB_ORIGIN&&publicOrigin(env.WEB_ORIGIN)!==origin)throw Error('Cloud public origins must agree.');
  return result;
}
export function verifyPersistentMount(env:NodeJS.ProcessEnv,platform=process.platform,mountInfo?:string){
  const mount=env.PERSISTENT_DATA_DIR!,path=env.INVOICE_DB_PATH!;
  if(platform!=='linux')throw Error('Cloud storage verification requires Linux.');
  const info=mountInfo??readFileSync('/proc/self/mountinfo','utf8');
  const mounted=info.split('\n').some(line=>line.split(' ')[4]?.replace(/\\([0-7]{3})/g,(_,octal)=>String.fromCharCode(parseInt(octal,8)))===mount);
  if(!mounted||!existsSync(mount)||!lstatSync(mount).isDirectory()||realpathSync(mount)!==mount)throw Error('Verified persistent disk mount required.');
  accessSync(mount,constants.R_OK|constants.W_OK);
  // Missing parent directories are not silently created on an ephemeral filesystem.
  const parent=posix.dirname(path);if(!existsSync(parent)||realpathSync(parent)!==parent)throw Error('Provision a real database directory inside the disk.');
  if(existsSync(path)){if(lstatSync(path).isSymbolicLink()||!lstatSync(path).isFile())throw Error('Database must be a regular file.');}
  else if(env.CLOUD_ALLOW_EMPTY_DATABASE!=='true'&&env.CLOUD_MAINTENANCE!=='true')throw Error('Restore the existing Testnet database before cloud startup.');
}
