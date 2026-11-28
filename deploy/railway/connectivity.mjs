// Explicit operator diagnostic; never calls getUpdates or a generation endpoint.
export async function connectivity(env,request=fetch){
 const check=async(url,options={})=>{const r=await request(url,{...options,signal:AbortSignal.timeout(8000),redirect:'error'});if(!r.ok)throw Error('Connectivity check failed.');return r.json();};
 const results={};
 if(env.TELEGRAM_BOT_TOKEN){for(const method of ['getMe','getWebhookInfo']){const r=await check('https://api.telegram.org/bot'+env.TELEGRAM_BOT_TOKEN+'/'+method);if(r.ok!==true||method==='getWebhookInfo'&&r.result?.url)throw Error('Telegram readiness failed.');}results.telegram=true;}
 if(env.AI_API_KEY){await check('https://generativelanguage.googleapis.com/v1beta/models',{headers:{'x-goog-api-key':env.AI_API_KEY}});results.geminiMetadata=true;}
 const manifest=JSON.parse((await import('node:fs')).readFileSync(new URL('../../apps/contracts/deployments/mainnet.json',import.meta.url),'utf8'));
 const {keccak256}=await import('../../apps/api/node_modules/ethers/lib.esm/index.js');
 const heads=[];
 for(const url of ['https://rpc1mainnet.qie.digital/','https://rpc5mainnet.qie.digital/']){
 const rpc=async(method,params)=>{const r=await check(url,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})});if(r.error||r.result==null)throw Error('RPC check failed.');return r.result;};
 if(BigInt(await rpc('eth_chainId',[]))!==1990n||(await rpc('eth_getBlockByNumber',['0x0',false])).hash!==manifest.genesisHash)throw Error('RPC identity mismatch.');
 const receipt=await rpc('eth_getTransactionReceipt',[manifest.transactionHash]);const block=await rpc('eth_getBlockByNumber',['0x'+manifest.startBlock.toString(16),false]);
 if(receipt.status!=='0x1'||receipt.contractAddress?.toLowerCase()!==manifest.contractAddress.toLowerCase()||receipt.blockHash!==manifest.blockHash||block.hash!==manifest.blockHash||keccak256(await rpc('eth_getCode',[manifest.contractAddress,'latest']))!==manifest.runtimeHash)throw Error('Deployment proof mismatch.');
 heads.push(BigInt(await rpc('eth_blockNumber',[])));
 }
 results.mainnet=true;results.generationRequests=0;return results;
}
if(process.argv[1]&&(await import('node:url')).pathToFileURL(process.argv[1]).href===import.meta.url){try{console.log(JSON.stringify(await connectivity(process.env)));}catch{console.error('Read-only connectivity verification failed; details withheld.');process.exitCode=1;}}
