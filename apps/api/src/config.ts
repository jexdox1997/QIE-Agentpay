import { z } from 'zod';

export const QIE_CHAIN_ID = 1983;
export const QIE_RPC_URL = 'https://rpc4testnet.qie.digital/';

const environmentSchema = z.object({
  HOST: z.string().min(1).default('127.0.0.1'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  QIE_RPC_URL: z.url().refine((value) => {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password;
  }, 'Must be an HTTP(S) URL without credentials').default(QIE_RPC_URL),
  RPC_TIMEOUT_MS: z.coerce.number().int().min(100).max(30000).default(5000),
  CHAIN_ID: z.enum(['31337', '1983']).default('31337').transform(v => Number(v) as 31337 | 1983),
  CONTRACT_ADDRESS: z.string().regex(/^0x[0-9a-fA-F]{40}$/).optional(),
  CONTRACT_START_BLOCK: z.coerce.number().int().min(0).default(0),
  INVOICE_CONFIRMATIONS: z.coerce.number().int().min(1).max(100).default(1),
  INVOICE_DB_PATH: z.string().default('./data/invoices.sqlite'),
  WEB_ORIGIN: z.url().refine(v => { const u = new URL(v); return ['http:', 'https:'].includes(u.protocol) && !u.username && !u.password && !u.search && !u.hash && u.pathname === '/'; }).default('http://127.0.0.1:3000'),
  BOT_API_TOKEN: z.string().min(32).optional(),
});

export function loadConfig(env: NodeJS.ProcessEnv = process.env) {
  const parsed = environmentSchema.safeParse(env);
  if (!parsed.success) {
    // Report field names only; never echo environment values.
    throw new Error(`Invalid configuration: ${parsed.error.issues.map((issue) => issue.path.join('.')).join(', ')}`);
  }
  return { ...parsed.data, QIE_RPC_URL: env.QIE_RPC_URL ?? (parsed.data.CHAIN_ID === 31337 ? 'http://127.0.0.1:8545' : QIE_RPC_URL) };
}
