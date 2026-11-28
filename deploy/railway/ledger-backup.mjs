import {DatabaseSync,backup} from 'node:sqlite';
import {existsSync,writeFileSync,readFileSync,chmodSync,unlinkSync,lstatSync,linkSync} from 'node:fs';
import {createHash,randomUUID} from 'node:crypto';
import {resolve} from 'node:path';
export async function backupLedger(source,destination){
 source=resolve(source);destination=resolve(destination);
 if(!existsSync(source)||!lstatSync(source).isFile()||lstatSync(source).isSymbolicLink()||['','-wal','-shm','.sha256'].some(s=>existsSync(destination+s)))throw Error('Existing source and new destination required.');
 const temporary=destination+'.partial-'+randomUUID();
 const db=new DatabaseSync(source,{readOnly:true});
 try{
 if(db.prepare('PRAGMA integrity_check').all().some(r=>Object.values(r)[0]!=='ok')||Number(db.prepare('PRAGMA user_version').get().user_version)!==1)throw Error();
 const tables=db.prepare("SELECT name FROM sqlite_schema WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all().map(r=>r.name);
 if(JSON.stringify(tables)!==JSON.stringify(['ai_admissions','ai_attempts','ai_meta']))throw Error();
 await backup(db,temporary);chmodSync(temporary,0o600);
 const copy=new DatabaseSync(temporary,{readOnly:true});try{if(copy.prepare('PRAGMA integrity_check').all().some(r=>Object.values(r)[0]!=='ok'))throw Error();}finally{copy.close();}
 linkSync(temporary,destination);
 writeFileSync(destination+'.sha256',createHash('sha256').update(readFileSync(destination)).digest('hex')+'\n',{flag:'wx',mode:0o600});
 }catch{throw Error('Ledger backup refused.');}finally{db.close();if(existsSync(temporary))unlinkSync(temporary);}
}
if(process.argv[1]&&(await import('node:url')).pathToFileURL(process.argv[1]).href===import.meta.url){try{if(process.argv.length!==4)throw Error();await backupLedger(process.argv[2],process.argv[3]);console.log('Ledger copied consistently; integrity and checksum verified.');}catch{console.error('Ledger copy refused; use an existing ledger and a new private destination.');process.exitCode=1;}}
