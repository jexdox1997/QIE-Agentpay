import {backupDatabase,restoreDatabase,verifyBackup,inspectDatabase} from './storage.js';
async function main(){
 const [command,...args]=process.argv.slice(2);const values:Record<string,string>={};
 for(let i=0;i<args.length;i+=2){const key=args[i],value=args[i+1];if(!key||!['--source','--destination'].includes(key)||!value||values[key])throw Error();values[key]=value;}
 const source=values['--source'];if(!source)throw Error();
 if(command==='backup'||command==='restore'){if(!values['--destination'])throw Error();await(command==='backup'?backupDatabase:restoreDatabase)(source,values['--destination']);}
 else if(command==='verify')verifyBackup(source);else if(command==='inspect')inspectDatabase(source);else throw Error();
 console.log('SQLite operation completed with integrity verification. No record contents were printed.');
}
void main().catch(()=>{console.error('SQLite operation refused or verification failed. Check offline/new-path requirements and protected backup artifacts; details withheld.');process.exitCode=1;});
