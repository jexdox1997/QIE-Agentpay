import {DatabaseSync} from 'node:sqlite';
import {createHmac,randomBytes} from 'node:crypto';
import {existsSync,mkdirSync,openSync,closeSync,lstatSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import type {Admission} from './ai-diagnostics.js';
export type UserLimits={perMinute:number;perDay:number;globalPerDay:number;maxSessions:number};
export type WireLimits={rpm:number;rpd:number;tpm:number;dailyLimit:number};
const day=86400000,minute=60000;
export class AiUsageLedger {
 readonly db:DatabaseSync;private readonly salt:string;
 constructor(path:string,private readonly clock:()=>number=Date.now,allowCreate=false){
  let created=path===':memory:';
  if(path!==':memory:'){
   path=resolve(path);if(!path.endsWith('.sqlite'))throw Error('AI ledger requires a dedicated SQLite file.');
   mkdirSync(dirname(path),{recursive:true});if(lstatSync(dirname(path)).isSymbolicLink())throw Error('AI ledger symlinks refused.');
   if(!existsSync(path)){if(!allowCreate)throw Error('Initialize the dedicated AI ledger explicitly before activation.');const fd=openSync(path,'wx',0o600);closeSync(fd);created=true;}else if(lstatSync(path).isSymbolicLink()||!lstatSync(path).isFile())throw Error('AI ledger path refused.');
  }
  this.db=new DatabaseSync(path,{timeout:1000});
  try{
   const names=this.db.prepare("SELECT name FROM sqlite_schema WHERE name NOT LIKE 'sqlite_%' AND type IN ('table','view','trigger')").all().map(r=>String(r.name));
   if(names.some(n=>!['ai_meta','ai_admissions','ai_attempts'].includes(n)))throw Error('Unrelated database refused.');
   const version=Number(this.db.prepare('PRAGMA user_version').get()!.user_version);if(version!==0&&version!==1||version===0&&(!created||names.length))throw Error('Unknown AI ledger schema.');
   if(version===1){const expected:Record<string,string[]>={ai_meta:['key','value'],ai_admissions:['id','user_key','at'],ai_attempts:['id','at','tokens','state','code']};if(names.length!==3)throw Error('Incomplete AI ledger.');for(const[name,columns]of Object.entries(expected)){const fields=this.db.prepare(`PRAGMA table_info(${name})`).all();if(JSON.stringify(fields.map(r=>r.name))!==JSON.stringify(columns)||Number(fields[0]?.pk)!==1)throw Error('Invalid AI ledger schema.');}if(!this.db.prepare("SELECT value FROM ai_meta WHERE key='salt'").get())throw Error('Missing AI identity salt.');}
   if(this.db.prepare('PRAGMA integrity_check').all().some(r=>Object.values(r)[0]!=='ok'))throw Error('AI ledger integrity failed.');
   this.db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=1000;
    CREATE TABLE IF NOT EXISTS ai_meta(key TEXT PRIMARY KEY,value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS ai_admissions(id INTEGER PRIMARY KEY,user_key TEXT,at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS ai_attempts(id TEXT PRIMARY KEY,at INTEGER NOT NULL,tokens INTEGER NOT NULL,state TEXT NOT NULL,code TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS ai_admission_time ON ai_admissions(at,user_key);
    CREATE INDEX IF NOT EXISTS ai_attempt_time ON ai_attempts(at);
    PRAGMA user_version=1;`);
   this.db.prepare('INSERT OR IGNORE INTO ai_meta VALUES (?,?)').run('salt',randomBytes(32).toString('hex'));
   this.salt=String(this.db.prepare("SELECT value FROM ai_meta WHERE key='salt'").get()!.value);
   if(!/^[a-f0-9]{64}$/.test(this.salt)||this.db.prepare("SELECT 1 FROM ai_attempts WHERE at<=0 OR tokens<0 OR state NOT IN ('started','succeeded','failed','ambiguous') LIMIT 1").get()||this.db.prepare('SELECT 1 FROM ai_admissions WHERE at<=0 OR (user_key IS NOT NULL AND length(user_key)<>64) LIMIT 1').get())throw Error('Invalid AI usage records.');
  }catch(error){this.db.close();throw error;}
 }
 private number(key:string){const value=Number(this.db.prepare('SELECT value FROM ai_meta WHERE key=?').get(key)?.value??0);if(!Number.isSafeInteger(value)||value<0)throw Error('Invalid AI usage clock.');return value;}
 private time(){return Math.max(this.clock(),this.number('clock'));}
 private put(key:string,value:number){this.db.prepare('INSERT INTO ai_meta VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(key,String(value));}
 private atomic<T>(work:(now:number)=>T):T{this.db.exec('BEGIN IMMEDIATE');try{const now=this.time();this.put('clock',now);const result=work(now);this.db.exec('COMMIT');return result;}catch(error){this.db.exec('ROLLBACK');throw error;}}
 private user(user:string){return createHmac('sha256',this.salt).update(user).digest('hex');}
 private rows(now:number){return this.db.prepare('SELECT at,tokens FROM ai_attempts WHERE at>? ORDER BY at').all(now-day) as {at:number;tokens:number}[];}
 private wireDecision(now:number,tokens:number,q:WireLimits):Admission{
  const blocked=this.number('blocked');if(now<blocked)return{allowed:false,reason:'PROVIDER_COOLDOWN',retryAfter:Math.ceil((blocked-now)/1000)};
  const rows=this.rows(now),cap=Math.min(10,q.rpd,q.dailyLimit);if(rows.length>=cap)return{allowed:false,reason:'PROVIDER_DAY',retryAfter:Math.ceil((Number(rows[0]!.at)+day-now)/1000)};
  const recent=rows.filter(r=>now-Number(r.at)<minute);if(recent.length>=Math.min(1,q.rpm))return{allowed:false,reason:'PROVIDER_MINUTE',retryAfter:Math.ceil((Number(recent[0]!.at)+minute-now)/1000)};
  if(recent.reduce((sum,r)=>sum+Number(r.tokens),0)+tokens>q.tpm)return{allowed:false,reason:'PROVIDER_TOKENS',retryAfter:60};return{allowed:true};
 }
 reserve(id:string,tokens:number,q:WireLimits):Admission{return this.atomic(now=>{
  const result=this.wireDecision(now,tokens,q);if(!result.allowed)return result;
  if(!/^[a-f0-9-]{36}$/.test(id)||!Number.isSafeInteger(tokens)||tokens<0)throw Error('Invalid attempt.');
  this.db.prepare("INSERT INTO ai_attempts VALUES (?,?,?,'started','PENDING')").run(id,now,tokens);return result;
 });}
 finish(id:string,state:'succeeded'|'failed'|'ambiguous',code:string){
  if(!/^[A-Z_]{1,32}$/.test(code))throw Error('Invalid outcome.');
  this.db.prepare("UPDATE ai_attempts SET state=?,code=? WHERE id=? AND state='started'").run(state,code,id);
 }
 cooldown(){this.atomic(now=>{this.put('blocked',now+day);});}
 admit(user:string,limits:UserLimits):Admission{return this.atomic(now=>{
  const key=this.user(user),start=Math.floor(now/day)*day;
  const count=(sql:string,...args:(string|number)[])=>Number(this.db.prepare(sql).get(...args)!.n);
  const recent=this.db.prepare('SELECT at FROM ai_admissions WHERE user_key=? AND at>? ORDER BY at').all(key,now-minute);
  if(recent.length>=limits.perMinute)return{allowed:false,reason:'USER_MINUTE',retryAfter:Math.ceil((Number(recent[0]!.at)+minute-now)/1000)};
  if(count('SELECT count(*) AS n FROM ai_admissions WHERE (user_key=? OR user_key IS NULL) AND at>=?',key,start)>=limits.perDay)return{allowed:false,reason:'USER_DAY',retryAfter:Math.ceil((start+day-now)/1000)};
  if(count('SELECT count(*) AS n FROM ai_admissions WHERE at>=?',start)>=limits.globalPerDay)return{allowed:false,reason:'GLOBAL_DAY',retryAfter:Math.ceil((start+day-now)/1000)};
  if(count('SELECT count(DISTINCT user_key) AS n FROM ai_admissions WHERE at>=?',start)>=limits.maxSessions&&!count('SELECT count(*) AS n FROM ai_admissions WHERE user_key=? AND at>=?',key,start))return{allowed:false,reason:'USER_CAPACITY',retryAfter:60};
  this.db.prepare('INSERT INTO ai_admissions(user_key,at) VALUES (?,?)').run(key,now);
  // This dedicated ledger retains seven days, not invoice/payment records.
  this.db.prepare('DELETE FROM ai_admissions WHERE at<?').run(now-7*day);this.db.prepare('DELETE FROM ai_attempts WHERE at<?').run(now-7*day);return{allowed:true};
 });}
 seed(id:'activation-probe'|'ambiguous-acceptance',at:number){return this.atomic(now=>{
  if(!Number.isSafeInteger(at)||at<=0||at>now)throw Error('Invalid seed.');
  const changed=this.db.prepare("INSERT OR IGNORE INTO ai_attempts VALUES (?,?,32768,'ambiguous','HISTORICAL_RESERVATION')").run(id,at).changes;
  if(changed&&id==='ambiguous-acceptance')this.db.prepare('INSERT INTO ai_admissions(user_key,at) VALUES (NULL,?)').run(at);
 });}
 status(user:string,limits:UserLimits,q:WireLimits){
  const now=this.time(),start=Math.floor(now/day)*day,key=this.user(user),wire=this.rows(now);
  const used=Number(this.db.prepare('SELECT count(*) AS n FROM ai_admissions WHERE (user_key=? OR user_key IS NULL) AND at>=?').get(key,start)!.n);
  const recent=this.db.prepare('SELECT min(at) AS at,count(*) AS n FROM ai_admissions WHERE user_key=? AND at>?').get(key,now-minute)!;
  const next=this.wireDecision(now,0,q),globalUsed=Number(this.db.prepare('SELECT count(*) AS n FROM ai_admissions WHERE at>=?').get(start)!.n);
  return{userDailyRemaining:Math.max(0,limits.perDay-used),userRetryAfterSeconds:Number(recent.n)>=limits.perMinute?Math.max(0,Math.ceil((Number(recent.at)+minute-now)/1000)):0,globalAdmissionsRemaining:Math.max(0,limits.globalPerDay-globalUsed),globalWireRemaining:Math.max(0,Math.min(10,q.dailyLimit,q.rpd)-wire.length),providerReadyInSeconds:next.allowed?0:next.retryAfter,providerPauseSeconds:Math.max(0,Math.ceil((this.number('blocked')-now)/1000)),uncertainAttempts:Number(this.db.prepare("SELECT count(*) AS n FROM ai_attempts WHERE at>? AND state IN ('started','ambiguous')").get(now-day)!.n)};
 }
 close(){this.db.close();}
}
export function initializeUsage(path:string,probeAt:number,ambiguousAt:number,clock:()=>number=Date.now){
 if(existsSync(path))throw Error('Refusing to overwrite an existing ledger.');
 const now=clock();if(!Number.isSafeInteger(probeAt)||!Number.isSafeInteger(ambiguousAt)||probeAt<=0||ambiguousAt<probeAt||ambiguousAt>now)throw Error('Invalid historical reservations.');
 const ledger=new AiUsageLedger(path,clock,true);try{ledger.seed('activation-probe',probeAt);ledger.seed('ambiguous-acceptance',ambiguousAt);return ledger.status('unattributed',{perMinute:1,perDay:5,globalPerDay:10,maxSessions:1000},{rpm:15,rpd:500,tpm:250000,dailyLimit:10});}finally{ledger.close();}
}
