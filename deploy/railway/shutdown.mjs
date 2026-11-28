// Direct children only: the runtime never launches shells or detached descendants.
export function createShutdown({children,closeGateway=()=>{},exit=code=>process.exit(code),drainMs=35000,killWaitMs=2000}){
 let promise;
 return function shutdown(code=1){
  if(promise)return promise;
  promise=Promise.resolve().then(async()=>{
   closeGateway();
   const alive=c=>c&&c.pid!==undefined&&c.exitCode===null&&c.signalCode===null;
   const wait=c=>new Promise(resolve=>{if(!alive(c))return resolve();const done=()=>{c.removeListener('exit',done);c.removeListener('close',done);resolve();};c.once('exit',done);c.once('close',done);if(!alive(c))done();});
   const signal=(c,name)=>{if(alive(c))try{c.kill(name);}catch{ /* Exit may race the signal. */ }};
   let timer;
   const graceful=(async()=>{const [api,bot]=children;signal(bot,'SIGTERM');await wait(bot);signal(api,'SIGTERM');await Promise.all(children.map(wait));})();
   const timedOut=await Promise.race([graceful.then(()=>false),new Promise(resolve=>{timer=setTimeout(()=>resolve(true),drainMs);})]);clearTimeout(timer);
   if(timedOut){for(const c of children)signal(c,'SIGKILL');let killTimer;await Promise.race([Promise.all(children.map(wait)),new Promise(resolve=>{killTimer=setTimeout(resolve,killWaitMs);})]);clearTimeout(killTimer);}
   // Never report a clean shutdown if forced termination was needed.
   const result=timedOut?1:code;exit(result);return result;
  });
  return promise;
 };
}
