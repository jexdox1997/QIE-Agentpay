import {DatabaseSync,backup} from 'node:sqlite';
import {createHash,randomUUID} from 'node:crypto';
import {closeSync,existsSync,fsyncSync,linkSync,lstatSync,openSync,readFileSync,realpathSync,unlinkSync,writeFileSync} from 'node:fs';
import {dirname,resolve} from 'node:path';
const columns:Record<string,string[]>={invoices:['id','body'],submitted:['invoice','hash','kind'],notifications:['id','hash','state'],invoice_security:['id'],worker_leases:['name','owner','expires']};
Object.assign(columns,{notification_outbox:['id','hash','block','block_hash','state','owner','token','lease_until','next_at','attempts','message_id','review'],delivery_attempts:['id','invoice','owner','outcome','at','message_id'],scan_cursors:['id','block','hash'],event_hints:['id','deployment','invoice','hash','block','block_hash','kind'],monitor_cursors:['id','after_id'],monitor_failures:['id','next_at','failures']});
function present(path:string){try{lstatSync(path);return true;}catch(error){if((error as NodeJS.ErrnoException).code==='ENOENT')return false;throw error;}}
function regular(path:string){if(!lstatSync(path).isFile()||lstatSync(path).isSymbolicLink())throw Error('Regular database file required.');}
function fresh(path:string){for(const suffix of ['', '-wal','-shm','-journal','.manifest.json'])if(present(path+suffix))throw Error('Destination or sidecar already exists; restore only to a new path.');if(realpathSync(dirname(path))!==dirname(path))throw Error('Destination directory must not use symlinks.');}
const digest=(data:string|Buffer)=>createHash('sha256').update(data).digest('hex');
export function inspectDatabase(path:string,expected?:{chainId:number;contractAddress:string}){
 regular(path);const db=new DatabaseSync(path,{readOnly:true,timeout:5000});
 try{
  if(db.prepare('PRAGMA integrity_check').all().some(row=>Object.values(row)[0]!=='ok'))throw Error('SQLite integrity verification failed.');
  const version=Number(db.prepare('PRAGMA user_version').get()!.user_version);if(version!==0)throw Error('Unsupported database version.');
  const objects=db.prepare("SELECT name,type FROM sqlite_schema WHERE name NOT LIKE 'sqlite_%' AND type IN ('table','trigger','view') ORDER BY name").all();
  if(objects.some(row=>row.type!=='table'||!columns[String(row.name)]))throw Error('Unsupported database objects.');
  const tables=objects.map(row=>String(row.name));for(const required of ['invoices','submitted','notifications'])if(!tables.includes(required))throw Error('Required invoice tables are missing.');
  const hash=createHash('sha256');
  for(const table of tables){
    const fields=db.prepare(`PRAGMA table_info(${table})`).all();const actual=fields.map(row=>String(row.name));
    if(JSON.stringify(actual)!==JSON.stringify(columns[table]))throw Error('Unsupported database columns.');
    const keys=fields.filter(row=>Number(row.pk)>0).sort((a,b)=>Number(a.pk)-Number(b.pk)).map(row=>String(row.name));
    if(JSON.stringify(keys)!==JSON.stringify(table==='submitted'?['invoice','hash']:[columns[table]![0]]))throw Error('Required deduplication constraints are missing.');
    const rows=db.prepare(`SELECT * FROM ${table} ORDER BY ${columns[table]!.join(',')}`).all();
    if(table==='invoices')for(const row of rows){const body=JSON.parse(String(row.body));if(body.invoiceId!==row.id||!/^0x[0-9a-f]{64}$/.test(body.invoiceId)||typeof body.notificationAuthorized!=='boolean'||!['1983','31337','1990'].includes(String(body.chainId)))throw Error('Invalid invoice records.');
      if(expected&&(body.chainId!==expected.chainId||typeof body.contractAddress!=='string'||body.contractAddress.toLowerCase()!==expected.contractAddress.toLowerCase()))throw Error('Database contains another deployment. Do not activate it.');}
    hash.update(table);for(const row of rows)hash.update(JSON.stringify(row));
  }
  for(const table of ['submitted','notifications','invoice_security','notification_outbox','delivery_attempts','monitor_failures'])if(tables.includes(table)){
    const key=table==='submitted'||table==='delivery_attempts'?'invoice':'id';if(db.prepare(`SELECT 1 FROM ${table} LEFT JOIN invoices ON invoices.id=${table}.${key} WHERE invoices.id IS NULL LIMIT 1`).get())throw Error('Orphaned invoice records.');
  }
  return{logicalDigest:hash.digest('hex'),version};
 }finally{db.close();}
}
export function verifyBackup(path:string){
 regular(path);regular(path+'.manifest.json');const manifest=JSON.parse(readFileSync(path+'.manifest.json','utf8'));
 if(manifest.format!==1||manifest.sha256!==digest(readFileSync(path)))throw Error('Backup checksum mismatch.');
 const inspected=inspectDatabase(path);if(inspected.logicalDigest!==manifest.logicalDigest)throw Error('Backup content verification failed.');return inspected;
}
export async function backupDatabase(source:string,destination:string){
 source=resolve(source);destination=resolve(destination);regular(source);fresh(destination);
 if(!destination.endsWith('.sqlite'))throw Error('Use a new .sqlite destination.');
 if(realpathSync(source)===destination)throw Error('Source and destination must differ.');
 const temporary=destination+'.partial-'+randomUUID();let created=false;
 try{
  closeSync(openSync(temporary,'wx',0o600));created=true;
  const db=new DatabaseSync(source,{readOnly:true,timeout:5000});
  try{await backup(db,temporary);}finally{db.close();}
  const copied=new DatabaseSync(temporary,{timeout:5000});try{copied.exec('PRAGMA wal_checkpoint(TRUNCATE); PRAGMA journal_mode=DELETE;');}finally{copied.close();}
  const inspected=inspectDatabase(temporary);
  const manifest=JSON.stringify({format:1,sha256:digest(readFileSync(temporary)),logicalDigest:inspected.logicalDigest});
  const fd=openSync(temporary,'r+');try{fsyncSync(fd);}finally{closeSync(fd);}
  // Atomic no-clobber publication; an existing target is never replaced.
  linkSync(temporary,destination);
  writeFileSync(destination+'.manifest.json',manifest,{flag:'wx',mode:0o600});
  const mf=openSync(destination+'.manifest.json','r+');try{fsyncSync(mf);}finally{closeSync(mf);}
  return inspected;
 }finally{if(created&&existsSync(temporary))unlinkSync(temporary);}
}
export async function restoreDatabase(source:string,destination:string){
 const expected=verifyBackup(source);const actual=await backupDatabase(source,destination);
 if(actual.logicalDigest!==expected.logicalDigest)throw Error('Restored content differs. Do not activate it.');
 return actual;
}
