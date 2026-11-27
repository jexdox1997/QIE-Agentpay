import {randomUUID} from 'node:crypto';
import {assertOperationActive} from '../security.js';
import {ApiError} from '../errors.js';
import type {InvoiceStore,PreparedInvoice} from './store.js';
import type {VerifiedEvent} from './chain.js';
export interface Delivery {id:string;hash:string;block:number;block_hash:string;state:string;owner:string|null;token:string|null;lease_until:number;next_at:number;attempts:number;message_id:number|null;review:number}
export class ReliabilityStore{
 constructor(readonly store:InvoiceStore){store.db.exec(`
  CREATE TABLE IF NOT EXISTS notification_outbox(id TEXT PRIMARY KEY,hash TEXT NOT NULL,block INTEGER NOT NULL,block_hash TEXT NOT NULL,state TEXT NOT NULL,owner TEXT,token TEXT,lease_until INTEGER NOT NULL DEFAULT 0,next_at INTEGER NOT NULL DEFAULT 0,attempts INTEGER NOT NULL DEFAULT 0,message_id INTEGER,review INTEGER NOT NULL DEFAULT 0);
  CREATE INDEX IF NOT EXISTS outbox_due ON notification_outbox(state,next_at,lease_until);
  CREATE TABLE IF NOT EXISTS delivery_attempts(id TEXT PRIMARY KEY,invoice TEXT NOT NULL,owner TEXT NOT NULL,outcome TEXT NOT NULL,at INTEGER NOT NULL,message_id INTEGER);
  CREATE TABLE IF NOT EXISTS scan_cursors(id TEXT PRIMARY KEY,block INTEGER NOT NULL,hash TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS event_hints(id TEXT PRIMARY KEY,deployment TEXT NOT NULL,invoice TEXT NOT NULL,hash TEXT NOT NULL,block INTEGER NOT NULL,block_hash TEXT NOT NULL,kind TEXT NOT NULL);
  CREATE INDEX IF NOT EXISTS event_invoice ON event_hints(deployment,invoice,block);
  CREATE TABLE IF NOT EXISTS monitor_cursors(id TEXT PRIMARY KEY,after_id TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS monitor_failures(id TEXT PRIMARY KEY,next_at INTEGER NOT NULL,failures INTEGER NOT NULL);
  INSERT OR IGNORE INTO notification_outbox(id,hash,block,block_hash,state,review) SELECT notifications.id,notifications.hash,0,'',CASE WHEN notifications.state='sent' THEN 'sent' ELSE 'ambiguous' END,1 FROM notifications JOIN invoices ON invoices.id=notifications.id;
 `);}
 get(id:string){return this.store.db.prepare('SELECT * FROM notification_outbox WHERE id=?').get(id) as unknown as Delivery|undefined;}
 ready(now=Date.now()){return!!this.store.db.prepare("SELECT 1 FROM notification_outbox WHERE state IN ('pending','retry') AND next_at<=? LIMIT 1").get(now);}
 enqueue(id:string,proof:VerifiedEvent){assertOperationActive();
  this.store.db.exec('BEGIN IMMEDIATE');try{assertOperationActive();
   const legacy=this.store.db.prepare('SELECT state,hash FROM notifications WHERE id=?').get(id);
   if(legacy&&!this.get(id))this.store.db.prepare('INSERT OR IGNORE INTO notification_outbox(id,hash,block,block_hash,state,review) VALUES (?,?,0,?, ?,1)').run(id,legacy.hash!,'',legacy.state==='sent'?'sent':'ambiguous');
   this.store.db.prepare("INSERT INTO notification_outbox(id,hash,block,block_hash,state) VALUES (?,?,?,?,'pending') ON CONFLICT(id) DO UPDATE SET hash=excluded.hash,block=excluded.block,block_hash=excluded.block_hash,state='pending',review=0 WHERE notification_outbox.state='cancelled' AND notification_outbox.attempts=0").run(id,proof.transactionHash,proof.blockNumber,proof.blockHash);
   // Conservative rollback fence: an older API must not re-send a newer outbox job.
   this.store.db.prepare("INSERT OR IGNORE INTO notifications VALUES (?,?,'sending')").run(id,proof.transactionHash);
   assertOperationActive();this.store.db.exec('COMMIT');
  }catch(error){this.store.db.exec('ROLLBACK');throw error;}
 }
 recover(now=Date.now()){assertOperationActive();this.store.db.prepare("UPDATE notification_outbox SET state='pending',owner=NULL,token=NULL WHERE state='leased' AND lease_until<=?").run(now);this.store.db.prepare("UPDATE notification_outbox SET state='ambiguous' WHERE state='sending' AND lease_until<=?").run(now);}
 reserve(owner:string,now=Date.now()){
  assertOperationActive();this.recover(now);this.store.db.exec('BEGIN IMMEDIATE');try{assertOperationActive();
   const row=this.store.db.prepare("SELECT id FROM notification_outbox WHERE state IN ('pending','retry') AND next_at<=? ORDER BY next_at,id LIMIT 1").get(now);
   if(!row){assertOperationActive();this.store.db.exec('COMMIT');return undefined;}
   this.store.db.prepare("UPDATE notification_outbox SET state='leased',owner=?,token=?,lease_until=? WHERE id=?").run(owner,randomUUID(),now+120000,row.id!);assertOperationActive();this.store.db.exec('COMMIT');return this.get(String(row.id));
  }catch(error){this.store.db.exec('ROLLBACK');throw error;}
 }
 owned(id:string,owner:string,token:string,now=Date.now()){const row=this.get(id);if(!row||row.state!=='leased'||row.owner!==owner||row.token!==token||row.lease_until<=now)throw new ApiError(409,'DELIVERY_OWNERSHIP','Delivery ownership is unavailable.');return row;}
 begin(id:string,owner:string,token:string,proof:VerifiedEvent,now=Date.now()){
  assertOperationActive();this.owned(id,owner,token,now);this.store.db.exec('BEGIN IMMEDIATE');try{assertOperationActive();
   const changed=this.store.db.prepare("UPDATE notification_outbox SET state='sending',hash=?,block=?,block_hash=?,review=0,attempts=attempts+1,lease_until=? WHERE id=? AND state='leased' AND owner=? AND token=? AND lease_until>?").run(proof.transactionHash,proof.blockNumber,proof.blockHash,now+120000,id,owner,token,now).changes;
   if(changed!==1)throw new ApiError(409,'DELIVERY_OWNERSHIP','Delivery ownership is unavailable.');
   this.store.db.prepare('INSERT INTO delivery_attempts VALUES (?,?,?,?,?,NULL)').run(token,id,owner,'started',now);assertOperationActive();this.store.db.exec('COMMIT');
  }catch(error){this.store.db.exec('ROLLBACK');throw error;}
 }
 result(id:string,owner:string,token:string,outcome:'sent'|'retry'|'failed'|'ambiguous',messageId?:number,retryAfter=30,now=Date.now()){
  assertOperationActive();this.store.db.exec('BEGIN IMMEDIATE');try{assertOperationActive();const row=this.get(id);
  if(row?.owner===owner&&row.token===token&&row.state==='sent'&&outcome==='sent'){assertOperationActive();this.store.db.exec('COMMIT');return;}
  if(!row||row.owner!==owner||row.token!==token||!['sending','ambiguous'].includes(row.state))throw new ApiError(409,'DELIVERY_OWNERSHIP','Delivery outcome cannot be applied.');
  if(outcome==='sent'&&!messageId)throw new ApiError(400,'DELIVERY_RESULT','A Telegram message identifier is required.');
  const state=outcome==='retry'&&row.attempts>=5?'failed':outcome;
   this.store.db.prepare('UPDATE notification_outbox SET state=?,message_id=?,next_at=? WHERE id=?').run(state,messageId??null,now+Math.min(3600,Math.max(1,retryAfter,30*2**Math.min(row.attempts-1,6)))*1000,id);
   this.store.db.prepare('UPDATE delivery_attempts SET outcome=?,message_id=? WHERE id=? AND owner=?').run(outcome,messageId??null,token,owner);
   if(outcome==='sent')this.store.db.prepare("UPDATE notifications SET state='sent' WHERE id=?").run(id);
   assertOperationActive();this.store.db.exec('COMMIT');
  }catch(error){this.store.db.exec('ROLLBACK');throw error;}
 }
 cancel(id:string,owner:string,token:string){assertOperationActive();if(this.store.db.prepare("UPDATE notification_outbox SET state='cancelled',review=1 WHERE id=? AND owner=? AND token=? AND state='leased' AND lease_until>?").run(id,owner,token,Date.now()).changes!==1)throw new ApiError(409,'DELIVERY_OWNERSHIP','Delivery ownership is unavailable.');}
 review(after='',limit=10){return this.store.db.prepare("SELECT id,state,attempts,message_id,review FROM notification_outbox WHERE id>? AND (state IN ('ambiguous','failed','cancelled') OR review=1) ORDER BY id LIMIT ?").all(after,limit);}
 reconcile(id:string,decision:'mark_sent'|'retry'|'cancel'|'acknowledge_reorg',risk:boolean,messageId?:number){
  assertOperationActive();this.store.db.exec('BEGIN IMMEDIATE');try{assertOperationActive();
  const row=this.get(id);
  if(decision==='acknowledge_reorg'){if(!row?.review)throw new ApiError(409,'RECONCILIATION_NOT_READY','No reorg review is pending.');this.store.db.prepare('UPDATE notification_outbox SET review=0 WHERE id=?').run(id);this.store.db.prepare('INSERT INTO delivery_attempts VALUES (?,?,?,?,?,NULL)').run(randomUUID(),id,'operator','manual_acknowledge_reorg',Date.now());assertOperationActive();this.store.db.exec('COMMIT');return;}
  if(!row||!['ambiguous','failed','cancelled'].includes(row.state))throw new ApiError(409,'RECONCILIATION_NOT_READY','Delivery does not require manual reconciliation.');
  if(decision==='retry'&&!risk)throw new ApiError(400,'DUPLICATE_RISK_ACK_REQUIRED','Manual retry requires explicit acceptance of duplicate-delivery risk.');
  if(decision==='mark_sent'&&!messageId)throw new ApiError(400,'DELIVERY_RESULT','An observed Telegram message identifier is required.');
   this.store.db.prepare('UPDATE notification_outbox SET state=?,owner=NULL,token=NULL,lease_until=0,next_at=0,message_id=? WHERE id=?').run(decision==='retry'?'pending':decision==='mark_sent'?'sent':'cancelled',messageId??null,id);
   this.store.db.prepare('INSERT INTO delivery_attempts VALUES (?,?,?,?,?,?)').run(randomUUID(),id,'operator','manual_'+decision,Date.now(),messageId??null);
   if(decision==='mark_sent')this.store.db.prepare("UPDATE notifications SET state='sent' WHERE id=?").run(id);
   assertOperationActive();this.store.db.exec('COMMIT');
  }catch(error){this.store.db.exec('ROLLBACK');throw error;}
 }
 page(key:string,limit=3,now=Date.now()){
  assertOperationActive();this.store.db.exec('BEGIN IMMEDIATE');try{assertOperationActive();
   const cursor=String(this.store.db.prepare('SELECT after_id FROM monitor_cursors WHERE id=?').get(key)?.after_id??'');
   const sql="SELECT invoices.body FROM invoices LEFT JOIN monitor_failures ON monitor_failures.id=invoices.id LEFT JOIN notification_outbox ON notification_outbox.id=invoices.id WHERE json_extract(invoices.body,'$.chatId') IS NOT NULL AND json_extract(invoices.body,'$.notificationAuthorized')=1 AND (notification_outbox.id IS NULL OR (notification_outbox.state='cancelled' AND notification_outbox.attempts=0)) AND coalesce(monitor_failures.next_at,0)<=? AND invoices.id>? ORDER BY invoices.id LIMIT ?";
   let rows=this.store.db.prepare(sql).all(now,cursor,limit);if(!rows.length)rows=this.store.db.prepare(sql).all(now,'',limit);
   const items=rows.map(row=>JSON.parse(String(row.body)) as PreparedInvoice);
   this.store.db.prepare('INSERT INTO monitor_cursors VALUES (?,?) ON CONFLICT(id) DO UPDATE SET after_id=excluded.after_id').run(key,items.at(-1)?.invoiceId??'');
   assertOperationActive();this.store.db.exec('COMMIT');return items;
  }catch(error){this.store.db.exec('ROLLBACK');throw error;}
 }
 monitorResult(id:string,ok:boolean,now=Date.now()){assertOperationActive();if(ok)this.store.db.prepare('DELETE FROM monitor_failures WHERE id=?').run(id);else this.store.db.prepare('INSERT INTO monitor_failures VALUES (?,?,1) ON CONFLICT(id) DO UPDATE SET failures=failures+1,next_at=excluded.next_at').run(id,now+30000);}
 hints(key:string,id:string){return this.store.db.prepare('SELECT hash FROM event_hints WHERE deployment=? AND invoice=? ORDER BY block DESC LIMIT 4').all(key,id).map(row=>String(row.hash));}
 cursor(key:string){return this.store.db.prepare('SELECT block,hash FROM scan_cursors WHERE id=?').get(key) as {block:number;hash:string}|undefined;}
 saveScan(key:string,previous:number,block:number,hash:string,events:Array<{invoice:string;hash:string;block:number;blockHash:string;kind:string}>,expectedHash?:string){
  assertOperationActive();this.store.db.exec('BEGIN IMMEDIATE');try{assertOperationActive();
   const current=this.cursor(key);
   if(expectedHash?current?.block!==previous||current.hash!==expectedHash:!!current)throw new ApiError(409,'SCAN_MOVED','Event scan ownership changed. Retry later.');
   for(const e of events)this.store.db.prepare('INSERT OR IGNORE INTO event_hints VALUES (?,?,?,?,?,?,?)').run(key+':'+e.invoice+':'+e.hash,key,e.invoice,e.hash,e.block,e.blockHash,e.kind);
   this.store.db.prepare('INSERT INTO scan_cursors VALUES (?,?,?) ON CONFLICT(id) DO UPDATE SET block=excluded.block,hash=excluded.hash').run(key,block,hash);assertOperationActive();this.store.db.exec('COMMIT');
  }catch(error){this.store.db.exec('ROLLBACK');throw error;}
 }
 rewind(key:string){assertOperationActive();this.store.db.exec('BEGIN IMMEDIATE');try{assertOperationActive();this.store.db.prepare('DELETE FROM event_hints WHERE deployment=?').run(key);this.store.db.prepare('DELETE FROM scan_cursors WHERE id=?').run(key);this.store.db.exec("UPDATE notification_outbox SET review=1,state=CASE WHEN state='sending' THEN 'ambiguous' WHEN state='leased' THEN 'pending' ELSE state END");assertOperationActive();this.store.db.exec('COMMIT');}catch(error){this.store.db.exec('ROLLBACK');throw error;}}
}
