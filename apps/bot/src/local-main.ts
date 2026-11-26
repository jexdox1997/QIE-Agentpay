import { config } from 'dotenv';
config({ path: new URL('../.env.local', import.meta.url), quiet: true });
process.env.API_BASE_URL = 'http://127.0.0.1:3000';
await import('./main.js');
