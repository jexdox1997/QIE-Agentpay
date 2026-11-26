import { randomBytes } from 'node:crypto';
import { existsSync, writeFileSync } from 'node:fs';
const api = new URL('../apps/api/.env.local', import.meta.url);
const bot = new URL('../apps/bot/.env.local', import.meta.url);
if (existsSync(api) || existsSync(bot)) throw new Error('Local configuration already exists. Keep the shared BOT_API_TOKEN consistent; existing files were not changed.');
const token = randomBytes(32).toString('hex');
writeFileSync(api, `BOT_API_TOKEN=${token}\nINVOICE_DB_PATH=./data/invoices.sqlite\nINVOICE_CONFIRMATIONS=1\n`, { mode: 0o600 });
writeFileSync(bot, `BOT_API_TOKEN=${token}\nAPI_BASE_URL=http://127.0.0.1:3000\n`, { mode: 0o600 });
console.log('Created ignored local API/bot configuration with a shared token. No credentials printed. Existing Telegram credentials can remain in apps/bot/.env.');
