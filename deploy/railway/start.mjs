import http from 'node:http';
import {spawn} from 'node:child_process';
import {readFileSync,lstatSync,chownSync,chmodSync,statfsSync} from 'node:fs';
import {profile,allowed,proxyHeaders} from './profile.mjs';
import {createShutdown} from './shutdown.mjs';
const children=[];let stopping=false,ready=false;
let server;
const drain=createShutdown({children,closeGateway:()=>{stopping=true;ready=false;server?.close();server?.closeAllConnections();}});
function halt(code=1){stopping=true;ready=false;void drain(code);}
process.once('SIGTERM',()=>halt(0));process.once('SIGINT',()=>halt(0));
try{
 process.umask(0o077);const p=profile(process.env);
 if(process.platform!=='linux'||!readFileSync('/proc/self/mountinfo','utf8').split('\n').some(l=>l.split(' ')[4]==='/data')||lstatSync('/data').isSymbolicLink())throw Error();
 // Only named storage files are adjusted; never traverse uploaded directories.
 const names=['/data',...['invoices-mainnet.sqlite','ai-usage.sqlite'].flatMap(n=>['','-wal','-shm'].map(s=>'/data/'+n+s))];
 for(const name of names){let st;try{st=lstatSync(name);}catch(e){if(e.code==='ENOENT')continue;throw e;}if(st.isSymbolicLink()||(name!=='/data'&&!st.isFile()))throw Error();if(process.getuid()===0)chownSync(name,1000,1000);chmodSync(name,name==='/data'?0o700:0o600);}
 if(process.getuid()===0){process.setgid(1000);process.setuid(1000);}
 const space=statfsSync('/data');if(space.bavail*space.bsize<32*1024*1024)throw Error();
 server=http.createServer((req,res)=>{
 const send=(status,code)=>{res.writeHead(status,{'content-type':'application/json','cache-control':'no-store','x-content-type-options':'nosniff'});res.end(JSON.stringify({status:code}));};
 const health=req.method==='GET'&&req.url==='/health';
 if(health&&req.headers.host==='healthcheck.railway.app')return send(p.maintenance||ready?200:503,p.maintenance?'maintenance':ready?'ready':'starting');
 if(req.headers.host!==p.host||req.headers['x-forwarded-proto']!=='https')return send(400,'invalid_origin');
 if(!allowed(req.method,req.url))return send(404,'not_found');
 if(p.maintenance)return send(health?200:503,'maintenance');
 if(!ready)return send(503,'not_ready');
 const upstream=http.request({host:'127.0.0.1',port:3001,path:req.url,method:req.method,headers:proxyHeaders(req.headers),timeout:26000},response=>{res.writeHead(response.statusCode,response.headers);response.pipe(res);});
 upstream.on('timeout',()=>upstream.destroy());upstream.on('error',()=>{if(!res.headersSent)send(502,'upstream_unavailable');else res.destroy();});req.on('aborted',()=>upstream.destroy());req.pipe(upstream);
 });server.requestTimeout=30000;server.headersTimeout=10000;server.maxConnections=64;server.listen(p.port,'0.0.0.0');server.on('error',()=>halt());
 if(!p.maintenance){
 const common={...process.env,NODE_ENV:'production',CHAIN_ID:'1990',EXPECTED_CHAIN_ID:'1990',INVOICE_DB_PATH:'/data/invoices-mainnet.sqlite',AI_USAGE_DB_PATH:'/data/ai-usage.sqlite',QIE_MAINNET_DEPLOYMENT_FILE:'/app/apps/contracts/deployments/mainnet.json',HOST:'127.0.0.1',PORT:'3001',WEB_ORIGIN:p.origin,PUBLIC_WEB_ORIGIN:p.origin,API_BASE_URL:'http://127.0.0.1:3001',TRUST_PROXY_CIDRS:'127.0.0.1/32',INTERNAL_API_CIDRS:'127.0.0.1/32',QIE_MAINNET_ALLOW_EMPTY_DATABASE:'false'};
 for(const path of [common.INVOICE_DB_PATH,common.AI_USAGE_DB_PATH])if(!lstatSync(path).isFile())throw Error();
 const apiEnv={...common};delete apiEnv.TELEGRAM_BOT_TOKEN;delete apiEnv.AI_API_KEY;
 const launch=(entry,env,heap)=>{const c=spawn(process.execPath,['--max-old-space-size='+heap,entry],{env,stdio:['ignore','inherit','inherit','ipc']});children.push(c);c.on('error',()=>halt());c.on('exit',()=>{if(!stopping)halt();});return c;};
 launch('apps/api/dist/mainnet-server.js',apiEnv,128);
 const deadline=Date.now()+90000;let apiReady=false;
 while(Date.now()<deadline&&!stopping){try{const r=await fetch('http://127.0.0.1:3001/ready',{signal:AbortSignal.timeout(3000)});if(r.ok){apiReady=true;break;}}catch{}await new Promise(r=>setTimeout(r,1000));}
 if(!apiReady||stopping)throw Error();
 const bot=launch('apps/bot/dist/railway-main.js',common,96);bot.on('message',m=>{if(m?.type==='polling-ready')ready=true;});
 setTimeout(()=>{if(!ready)halt();},240000).unref();
 }
}catch{console.error('Railway startup refused; verify mount, migration, identity and safety configuration. Details withheld.');halt();}
