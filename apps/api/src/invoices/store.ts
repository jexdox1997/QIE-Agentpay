import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import {assertOperationActive} from '../security.js';
import {ApiError} from '../errors.js';

export interface PreparedInvoice {
  invoiceId: string; merchant: string; amountWei: string; description: string; expiresAt: number;
  chainId: number; contractAddress: string; chatId: string | null; subscription: string;
  notificationAuthorized: boolean;
}
export class InvoiceStore {
  readonly db: DatabaseSync;
  constructor(path: string) {
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
    this.db = new DatabaseSync(path);
    this.db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;
      CREATE TABLE IF NOT EXISTS invoices (id TEXT PRIMARY KEY, body TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS submitted (invoice TEXT NOT NULL, hash TEXT NOT NULL, kind TEXT NOT NULL, PRIMARY KEY(invoice, hash));
      CREATE TABLE IF NOT EXISTS notifications (id TEXT PRIMARY KEY, hash TEXT NOT NULL, state TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS invoice_security (id TEXT PRIMARY KEY);
      CREATE TABLE IF NOT EXISTS worker_leases (name TEXT PRIMARY KEY, owner TEXT NOT NULL, expires INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS preparations_expiry ON invoices(json_extract(body,'$.expiresAt'));
      CREATE INDEX IF NOT EXISTS submitted_invoice ON submitted(invoice);`);
  }
  insert(invoice: PreparedInvoice) { assertOperationActive();this.db.prepare('INSERT INTO invoices VALUES (?, ?)').run(invoice.invoiceId, JSON.stringify(invoice)); }
  insertLimited(invoice:PreparedInvoice,globalLimit:number,merchantLimit:number){
    assertOperationActive();this.db.exec('BEGIN IMMEDIATE');
    try{
      const rows=this.db.prepare("SELECT count(*) AS total,coalesce(sum(CASE WHEN json_extract(body,'$.merchant')=? THEN 1 ELSE 0 END),0) AS merchant FROM invoices WHERE NOT EXISTS(SELECT 1 FROM invoice_security WHERE invoice_security.id=invoices.id)").get(invoice.merchant)!;
      if(Number(rows.total)>=globalLimit||Number(rows.merchant)>=merchantLimit)throw new ApiError(429,'PREPARATION_QUOTA','Preparation quota reached. Existing invoices remain available.');
      this.insert(invoice);this.db.exec('COMMIT');
    }catch(error){this.db.exec('ROLLBACK');throw error;}
  }
  markVerified(id:string){assertOperationActive();this.db.prepare('INSERT OR IGNORE INTO invoice_security VALUES (?)').run(id);}
  private eligible="json_extract(body,'$.chatId') IS NULL AND coalesce(json_extract(body,'$.notificationAuthorized'),0)=0 AND NOT EXISTS(SELECT 1 FROM submitted WHERE submitted.invoice=invoices.id) AND NOT EXISTS(SELECT 1 FROM notifications WHERE notifications.id=invoices.id) AND NOT EXISTS(SELECT 1 FROM invoice_security WHERE invoice_security.id=invoices.id)";
  cleanupCandidates(before:number,after:string,limit:number){return this.db.prepare(`SELECT body FROM invoices WHERE ${this.eligible} AND json_extract(body,'$.expiresAt')<? AND id>? ORDER BY id LIMIT ?`).all(before,after,limit).map(row=>JSON.parse(String(row.body)) as PreparedInvoice);}
  deleteAbandoned(id:string,before:number){assertOperationActive();return this.db.prepare(`DELETE FROM invoices WHERE id=? AND ${this.eligible} AND json_extract(body,'$.expiresAt')<?`).run(id,before).changes===1;}
  get(id: string): PreparedInvoice | undefined {
    const row = this.db.prepare('SELECT body FROM invoices WHERE id=?').get(id);
    return row ? JSON.parse(String(row.body)) as PreparedInvoice : undefined;
  }
  save(invoice: PreparedInvoice) { assertOperationActive();this.db.prepare('UPDATE invoices SET body=? WHERE id=?').run(JSON.stringify(invoice), invoice.invoiceId); }
  all(): PreparedInvoice[] { return this.db.prepare('SELECT body FROM invoices').all().map(row => JSON.parse(String(row.body)) as PreparedInvoice); }
  submit(id: string, hash: string, kind: string) {
    assertOperationActive();
    if(this.transactions(id).some(tx=>tx.hash===hash))return;
    if (this.transactions(id).length >= 20) throw new ApiError(409,'TRACKING_CAPACITY','Invoice tracking capacity reached. Verified chain status remains authoritative.');
    this.db.prepare('INSERT OR IGNORE INTO submitted VALUES (?, ?, ?)').run(id, hash, kind);
  }
  transactions(id: string) { return this.db.prepare('SELECT hash,kind FROM submitted WHERE invoice=?').all(id) as Array<{hash: string; kind: string}>; }
  claim(id: string, hash: string) {
    assertOperationActive();
    // Durable at-most-once delivery. Ambiguous sends are never retried automatically.
    return this.db.prepare("INSERT OR IGNORE INTO notifications VALUES (?, ?, 'sending')").run(id, hash).changes === 1;
  }
  ack(id: string) { assertOperationActive();this.db.prepare("UPDATE notifications SET state='sent' WHERE id=? AND state='sending'").run(id); }
  close() { this.db.close(); }
  lease(owner:string,action:'acquire'|'renew'|'release',now=Date.now()){
    assertOperationActive();const name='telegram-poller';
    if(action==='release'){this.db.prepare('DELETE FROM worker_leases WHERE name=? AND owner=?').run(name,owner);return true;}
    if(action==='renew')return this.db.prepare('UPDATE worker_leases SET expires=? WHERE name=? AND owner=? AND expires>?').run(now+120000,name,owner,now).changes===1;
    return this.db.prepare('INSERT INTO worker_leases VALUES (?,?,?) ON CONFLICT(name) DO UPDATE SET owner=excluded.owner,expires=excluded.expires WHERE worker_leases.expires<=? OR worker_leases.owner=excluded.owner').run(name,owner,now+120000,now).changes===1;
  }
}
