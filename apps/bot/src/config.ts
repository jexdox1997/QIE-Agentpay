import { z } from 'zod';
import {isIP} from 'node:net';

const schema = z.object({
  PUBLIC_WEB_ORIGIN:z.url().refine(v=>{const u=new URL(v);return u.protocol==='https:'&&!u.username&&!u.password&&!u.search&&!u.hash&&u.pathname==='/'&&u.hostname.includes('.')&&!isIP(u.hostname.replace(/^\[|\]$/g,''))&&!/\.(?:local|localhost|internal)$/.test(u.hostname);}).optional(),
  TELEGRAM_BOT_TOKEN: z.string().regex(/^\d+:[A-Za-z0-9_-]+$/),
  API_BASE_URL: z.url().refine((value) => {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password &&
      !url.search && !url.hash && url.pathname === '/';
  }).default('http://127.0.0.1:3000'),
  API_TIMEOUT_MS: z.coerce.number().int().min(100).max(30000).default(7000),
  BOT_API_TOKEN: z.string().min(32).optional(),
  EXPECTED_CHAIN_ID:z.enum(['31337','1983']).optional().transform(value=>value===undefined?undefined:Number(value) as 31337|1983),
});

export function loadConfig(env: NodeJS.ProcessEnv = process.env) {
  const parsed = schema.safeParse(env);
  if (!parsed.success) {
    // Never include environment values or Zod's original error object.
    throw new Error(`Invalid bot configuration: ${[...new Set(parsed.error.issues.map((issue) => issue.path.join('.')))].join(', ')}`);
  }
  return parsed.data;
}
