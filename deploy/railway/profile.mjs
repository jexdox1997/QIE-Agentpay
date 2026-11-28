export function profile(env){
 for(const[k,v]of Object.entries(env))if(v&&(/PRIVATE.?KEY|MNEMONIC|SEED.?PHRASE/i.test(k)||(/CONFIRM_QIE_.*(?:DEPLOYMENT|FUNDING)|COMPATIBILITY/i.test(k)&&v==='true')))throw Error('Unsafe cloud configuration.');
 for(const key of ['RAILWAY_MAINTENANCE','RAILWAY_POLLING_ENABLED','RAILWAY_HANDOVER_CONFIRMED'])if(env[key]!==undefined&&!['true','false'].includes(env[key]))throw Error('Invalid safety flag.');
 const port=Number(env.PORT);if(!Number.isInteger(port)||port<1024||port>65535||port===3001)throw Error('Invalid gateway PORT.');
 const u=new URL(env.PUBLIC_WEB_ORIGIN??'');
 if(u.protocol!=='https:'||u.username||u.password||u.pathname!=='/'||u.search||u.hash||!u.hostname.includes('.')||/localhost|\.internal$/.test(u.hostname)||/^\d+\.\d+\.\d+\.\d+$/.test(u.hostname))throw Error('Public HTTPS origin required.');
 const maintenance=env.RAILWAY_MAINTENANCE!=='false';
 if(!maintenance&&(env.RAILWAY_POLLING_ENABLED!=='true'||env.RAILWAY_HANDOVER_CONFIRMED!=='true'||env.QIE_MAINNET_RUNTIME_ENABLED!=='true'))throw Error('Approved singleton handover required.');
 if(!maintenance&&(!env.BOT_API_TOKEN||env.BOT_API_TOKEN.length<32||!env.TELEGRAM_BOT_TOKEN))throw Error('Server credentials required.');
 for(const[k,v]of Object.entries({CHAIN_ID:'1990',EXPECTED_CHAIN_ID:'1990',INVOICE_DB_PATH:'/data/invoices-mainnet.sqlite',AI_USAGE_DB_PATH:'/data/ai-usage.sqlite'}))if(env[k]!==undefined&&env[k]!==v)throw Error('Conflicting Railway identity/storage.');
 return{port,origin:u.origin,host:u.host,maintenance};
}
export function allowed(method,url){
 if(!['GET','POST','OPTIONS','HEAD'].includes(method)||!url||url.length>4096)return false;
 const path=url.split('?')[0];
 if(/%|\\|\/\/|(?:^|\/)\.{1,2}(?:\/|$)/.test(path))return false;
 return /^\/(?:health|ready)$/.test(path)||/^\/wallet\/(?:[a-zA-Z0-9._/-]*)$/.test(path)||path==='/wallet'||/^\/api\/(?:network|invoice-config|wallet\/0x[0-9a-fA-F]{40}\/balance|invoices(?:\/[a-zA-Z0-9-]+){0,3})$/.test(path);
}
export function proxyHeaders(headers){
 const safe={};for(const key of ['accept','content-type','content-length','origin','user-agent','access-control-request-method','access-control-request-headers'])if(headers[key]!==undefined)safe[key]=headers[key];
 return{...safe,host:'127.0.0.1:3001','x-forwarded-proto':'https'};
}
