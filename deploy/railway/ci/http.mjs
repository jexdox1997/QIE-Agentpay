import http from 'node:http';
// fetch() may discard Host overrides. Core HTTP preserves the simulated edge host.
export function requestReply(path,options={},base='http://127.0.0.1:8080'){
 const url=new URL(base);if(url.protocol!=='http:'||url.hostname!=='127.0.0.1'||!path.startsWith('/'))throw Error('CI probes require loopback HTTP.');
 return new Promise((resolve,reject)=>{
  let timer;const req=http.request({hostname:url.hostname,port:url.port,path,method:options.method??'GET',headers:options.headers??{}},res=>{
   const chunks=[];let bytes=0;res.on('data',chunk=>{bytes+=chunk.length;if(bytes>1048576){req.destroy(Error('CI response exceeds limit.'));return;}chunks.push(chunk);});
   res.on('error',reject);res.on('end',()=>{clearTimeout(timer);const text=Buffer.concat(chunks).toString('utf8');let body;try{body=JSON.parse(text);}catch{}resolve({status:res.statusCode,body,text,path,method:options.method??'GET'});});
  });
  timer=setTimeout(()=>req.destroy(Error('CI HTTP deadline exceeded.')),26000);req.on('error',e=>{clearTimeout(timer);reject(e);});
  if(options.body!==undefined)req.write(options.body);req.end();
 });
}
