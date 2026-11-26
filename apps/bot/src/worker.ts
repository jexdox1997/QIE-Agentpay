import { ApiClient } from './api.js';
import { createBot } from './bot.js';
import { loadConfig } from './config.js';
import { PaymentNotifier } from './notifications.js';
import {PollingLease} from './polling-lease.js';

export async function runBot(env:NodeJS.ProcessEnv=process.env,cloud=false) {
  const config = loadConfig(env);
  const api = new ApiClient(config.API_BASE_URL, config.API_TIMEOUT_MS, fetch, config.BOT_API_TOKEN,config.EXPECTED_CHAIN_ID,config.PUBLIC_WEB_ORIGIN);
  const lease=cloud?new PollingLease(api):undefined;
  if(lease)await lease.acquire();
  const bot = createBot(config.TELEGRAM_BOT_TOKEN, api,config.EXPECTED_CHAIN_ID);
  if(lease){const original=bot.telegram.callApi.bind(bot.telegram);bot.telegram.callApi=(async(...args:Parameters<typeof original>)=>{if(args[0]==='getUpdates')await lease.renew();const result=await original(...args);if(args[0]==='getUpdates')await lease.renew();return result;}) as typeof bot.telegram.callApi;}
  const notifier = new PaymentNotifier(api, (chatId, text) => bot.telegram.sendMessage(chatId, text));
  const notificationTimer = config.BOT_API_TOKEN ? setInterval(() => { void notifier.tick().catch(() => {
    console.error('Payment notification check unavailable; no unverified payment was announced.');
  }); }, 5000) : undefined;
  let stopping = false;
  let retry: ReturnType<typeof setInterval> | undefined;
  let deadline: ReturnType<typeof setTimeout> | undefined;
  const stop = () => {
    if (stopping) return;
    stopping = true;
    clearInterval(notificationTimer);
    console.log('Stopping QIE AgentPay bot.');
    // Also handles a signal during getMe/deleteWebhook before polling is initialized.
    const tryStop = () => {
      try { bot.stop('shutdown'); clearInterval(retry); }
      catch { /* Launch has not initialized polling yet; retry until the deadline. */ }
    };
    retry = setInterval(tryStop, 100);
    deadline = setTimeout(() => process.exit(0), cloud?25000:15000);
    tryStop();
  };
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
  let renewing=false;
  const leaseTimer=lease?setInterval(()=>{if(renewing||stopping)return;renewing=true;void lease.renew().catch(()=>{console.error('Cloud polling ownership lost; stopping worker.');stop();}).finally(()=>{renewing=false;});},10000):undefined;
  try {
    // No webhook configuration: Telegraf uses long polling. Only process new messages.
    await bot.launch({ allowedUpdates: ['message'], dropPendingUpdates: !cloud }, () => {
      if (!stopping) console.log('QIE AgentPay bot starting long polling.');
    });
  } finally {
    clearInterval(notificationTimer);
    clearInterval(leaseTimer);
    clearInterval(retry);
    clearTimeout(deadline);
    process.removeListener('SIGINT', stop);
    process.removeListener('SIGTERM', stop);
    if(lease)await lease.release().catch(()=>{});
  }
}

