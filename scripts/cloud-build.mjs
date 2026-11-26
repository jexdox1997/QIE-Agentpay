import {spawnSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {dirname,join} from 'node:path';
const role=process.argv[2];if(!['api','bot','all'].includes(role))throw Error('Use cloud-build.mjs api|bot|all');
const windows=process.platform==='win32';const npm=windows?process.execPath:'npm';
const prefix=windows?[join(dirname(process.execPath),'node_modules/npm/bin/npm-cli.js')]:[];
function run(args){const env={...process.env,NODE_ENV:'development'};for(const key of Object.keys(env))if(/TOKEN|SECRET|PASSWORD|PRIVATE.?KEY|MNEMONIC|SEED.?PHRASE/i.test(key))delete env[key];const r=spawnSync(npm,[...prefix,...args],{stdio:'inherit',env});if(r.status!==0)process.exit(r.status??1);}
for(const app of role==='api'?['api','web']:role==='bot'?['bot']:['api','web','bot']){run(['ci','--prefix','apps/'+app,'--include=dev','--no-audit','--no-fund']);run(['--prefix','apps/'+app,'run','typecheck']);run(['--prefix','apps/'+app,'run','build']);}
if(role!=='bot'){
 const bundle=readFileSync('apps/web/dist/main.js','utf8');
 for(const key of ['BOT_API_TOKEN','TELEGRAM_BOT_TOKEN','QIE_TESTNET_PRIVATE_KEY'])if(process.env[key]&&process.env[key].length>=16&&bundle.includes(process.env[key]))throw Error('Secret content detected in web build.');
}
