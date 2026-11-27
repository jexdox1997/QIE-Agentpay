import { z } from 'zod';
import {isIP} from 'node:net';
import {fileURLToPath} from 'node:url';
import {isAbsolute} from 'node:path';
import {geminiEndpoint,geminiModel,geminiFreeModels} from './gemini-free.js';

const schema = z.object({
  AI_ENABLED:z.enum(['true','false']).default('false'),
  AI_USAGE_DB_PATH:z.string().refine(v=>isAbsolute(v)&&v.endsWith('.sqlite')).default(fileURLToPath(new URL('../data/ai-usage.sqlite',import.meta.url))),
  AI_PROVIDER:z.enum(['openai-compatible','gemini-free']).default('openai-compatible'),
  AI_GEMINI_FREE_TIER_CONFIRMED:z.enum(['true','false']).default('false'),
  AI_GEMINI_QUOTA_RPM:z.coerce.number().int().min(0).max(1000000000).default(0),
  AI_GEMINI_QUOTA_RPD:z.coerce.number().int().min(0).max(1000000000).default(0),
  AI_GEMINI_QUOTA_TPM:z.coerce.number().int().min(0).max(1000000000).default(0),
  AI_GEMINI_PRIOR_REQUEST_AT:z.coerce.number().int().min(0).max(Number.MAX_SAFE_INTEGER).default(0),
  AI_PROVIDER_URL:z.url().refine(v=>{const u=new URL(v);return u.protocol==='https:'&&!u.username&&!u.password&&!u.search&&!u.hash&&!isIP(u.hostname.replace(/^\[|\]$/g,''))&&u.hostname.includes('.')&&!/\.(local|localhost|internal)$/.test(u.hostname)&&u.pathname.endsWith('/chat/completions');}).default('https://api.openai.com/v1/chat/completions'),
  AI_MODEL:z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._:/-]{0,99}$/).optional(),
  AI_API_KEY:z.string().min(10).max(512).regex(/^[\x21-\x7e]+$/).optional(),
  AI_TIMEOUT_MS:z.coerce.number().int().min(100).max(10000).default(8000),
  AI_MAX_OUTPUT_TOKENS:z.coerce.number().int().min(128).max(1024).default(512),
  AI_MAX_RETRIES:z.coerce.number().int().min(0).max(1).default(0),
  AI_USER_PER_MINUTE:z.coerce.number().int().min(1).max(10).default(4),
  AI_USER_PER_DAY:z.coerce.number().int().min(1).max(100).default(20),
  AI_GLOBAL_PER_DAY:z.coerce.number().int().min(1).max(1000).default(200),
  PUBLIC_WEB_ORIGIN:z.url().refine(v=>{const u=new URL(v);return u.protocol==='https:'&&!u.username&&!u.password&&!u.search&&!u.hash&&u.pathname==='/'&&u.hostname.includes('.')&&!isIP(u.hostname.replace(/^\[|\]$/g,''))&&!/\.(?:local|localhost|internal)$/.test(u.hostname);}).optional(),
  TELEGRAM_BOT_TOKEN: z.string().regex(/^\d+:[A-Za-z0-9_-]+$/),
  API_BASE_URL: z.url().refine((value) => {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password &&
      !url.search && !url.hash && url.pathname === '/';
  }).default('http://127.0.0.1:3000'),
  API_TIMEOUT_MS: z.coerce.number().int().min(100).max(30000).default(7000),
  BOT_API_TOKEN: z.string().min(32).optional(),
  EXPECTED_CHAIN_ID:z.enum(['31337','1983','1990']).optional().transform(value=>value===undefined?undefined:Number(value) as 31337|1983|1990),
}).refine(v=>v.AI_ENABLED!=='true'||!!v.AI_API_KEY&&!!v.AI_MODEL,{path:['AI_ENABLED'],message:'Provider credentials and model required.'})
 .refine(v=>new URL(v.AI_PROVIDER_URL).hostname!=='generativelanguage.googleapis.com'||v.AI_PROVIDER==='gemini-free',{path:['AI_PROVIDER']})
 .refine(v=>v.AI_PROVIDER!=='gemini-free'||v.AI_PROVIDER_URL===geminiEndpoint&&geminiFreeModels.some(m=>m===v.AI_MODEL)&&v.AI_MAX_RETRIES===0&&v.AI_MAX_OUTPUT_TOKENS<=512&&v.AI_USER_PER_MINUTE<=1&&v.AI_USER_PER_DAY<=5&&v.AI_GLOBAL_PER_DAY<=10,{path:['AI_PROVIDER']})
 .refine(v=>v.AI_PROVIDER!=='gemini-free'||v.AI_ENABLED!=='true'||v.AI_GEMINI_FREE_TIER_CONFIRMED==='true'&&v.AI_GEMINI_QUOTA_RPM>=1&&v.AI_GEMINI_QUOTA_RPD>=v.AI_GLOBAL_PER_DAY&&v.AI_GEMINI_QUOTA_TPM>=32768,{path:['AI_GEMINI_FREE_TIER_CONFIRMED']});

export function loadConfig(env: NodeJS.ProcessEnv = process.env) {
  const defaults=env.AI_PROVIDER==='gemini-free'?{AI_PROVIDER_URL:geminiEndpoint,AI_MODEL:geminiModel,AI_USER_PER_MINUTE:'1',AI_USER_PER_DAY:'5',AI_GLOBAL_PER_DAY:'10'}:{};
  const parsed = schema.safeParse({...defaults,...env});
  if (!parsed.success) {
    // Never include environment values or Zod's original error object.
    throw new Error(`Invalid bot configuration: ${[...new Set(parsed.error.issues.map((issue) => issue.path.join('.')))].join(', ')}`);
  }
  return parsed.data;
}
