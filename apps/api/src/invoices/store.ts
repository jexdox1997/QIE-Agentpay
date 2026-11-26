import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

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
      CREATE TABLE IF NOT EXISTS notifications (id TEXT PRIMARY KEY, hash TEXT NOT NULL, state TEXT NOT NULL);`);
  }
  insert(invoice: PreparedInvoice) { this.db.prepare('INSERT INTO invoices VALUES (?, ?)').run(invoice.invoiceId, JSON.stringify(invoice)); }
  get(id: string): PreparedInvoice | undefined {
    const row = this.db.prepare('SELECT body FROM invoices WHERE id=?').get(id);
    return row ? JSON.parse(String(row.body)) as PreparedInvoice : undefined;
  }
  save(invoice: PreparedInvoice) { this.db.prepare('UPDATE invoices SET body=? WHERE id=?').run(JSON.stringify(invoice), invoice.invoiceId); }
  all(): PreparedInvoice[] { return this.db.prepare('SELECT body FROM invoices').all().map(row => JSON.parse(String(row.body)) as PreparedInvoice); }
  submit(id: string, hash: string, kind: string) {
    if (this.transactions(id).length >= 20) throw new Error('Submission limit');
    this.db.prepare('INSERT OR IGNORE INTO submitted VALUES (?, ?, ?)').run(id, hash, kind);
  }
  transactions(id: string) { return this.db.prepare('SELECT hash,kind FROM submitted WHERE invoice=?').all(id) as Array<{hash: string; kind: string}>; }
  claim(id: string, hash: string) {
    // Durable at-most-once delivery. Ambiguous sends are never retried automatically.
    return this.db.prepare("INSERT OR IGNORE INTO notifications VALUES (?, ?, 'sending')").run(id, hash).changes === 1;
  }
  ack(id: string) { this.db.prepare("UPDATE notifications SET state='sent' WHERE id=? AND state='sending'").run(id); }
  close() { this.db.close(); }
}
