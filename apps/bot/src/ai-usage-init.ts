import {initializeUsage} from './ai-usage.js';
import {isAbsolute} from 'node:path';
try{
 const [path,probe,ambiguous,...extra]=process.argv.slice(2);
 if(!path||!isAbsolute(path)||!probe||!ambiguous||extra.length)throw Error();
 const status=initializeUsage(path,Number(probe),Number(ambiguous));
 console.log(JSON.stringify({event:'ai_usage_initialized',globalWireRemaining:status.globalWireRemaining,uncertainAttempts:status.uncertainAttempts}));
}catch{console.error('AI ledger initialization refused. Use a new absolute .sqlite path and verified historical timestamps; no existing ledger is replaced.');process.exitCode=1;}
