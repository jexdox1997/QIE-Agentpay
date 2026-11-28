import { ApiClient } from './api.js';
import { createBot } from './bot.js';
import { loadConfig } from './config.js';
import { PaymentNotifier } from './notifications.js';
import {PollingLease} from './polling-lease.js';
import {OpenAiCompatibleProvider} from './ai-provider.js';
import {PaymentAssistant,defaultLimits} from './ai-assistant.js';
import {AiUsageLedger} from './ai-usage.js';
import {consoleDiagnostics} from './ai-diagnostics.js';

export async function runBot(env:NodeJS.ProcessEnv=process.env,cloud=false,onReady?:()=>void,recoverLease=false) {
  const config = loadConfig(env);
  const ledger=config.AI_ENABLED==='true'&&config.AI_PROVIDER==='gemini-free'?new AiUsageLedger(config.AI_USAGE_DB_PATH):undefined;
  const api = new ApiClient(config.API_BASE_URL, config.API_TIMEOUT_MS, fetch, config.BOT_API_TOKEN,config.EXPECTED_CHAIN_ID,config.PUBLIC_WEB_ORIGIN);
  const lease=cloud?new PollingLease(api):undefined;
  if(lease){
    const acquiring=new AbortController();const cancel=()=>acquiring.abort();
    process.once('SIGINT',cancel);process.once('SIGTERM',cancel);
    try{if(recoverLease)await lease.acquireWhenAvailable({signal:acquiring.signal});else await lease.acquire(acquiring.signal);}
    catch(error){ledger?.close();if(acquiring.signal.aborted)return;throw error;}
    finally{process.removeListener('SIGINT',cancel);process.removeListener('SIGTERM',cancel);}
  }
  const provider=config.AI_ENABLED==='true'?new OpenAiCompatibleProvider({url:config.AI_PROVIDER_URL,key:config.AI_API_KEY!,model:config.AI_MODEL!,timeoutMs:config.AI_TIMEOUT_MS,maxTokens:config.AI_MAX_OUTPUT_TOKENS,retries:config.AI_MAX_RETRIES,...(ledger?{ledger}:{}),diagnostics:consoleDiagnostics,profile:config.AI_PROVIDER,freeTierConfirmed:config.AI_GEMINI_FREE_TIER_CONFIRMED==='true',quota:{rpm:config.AI_GEMINI_QUOTA_RPM,rpd:config.AI_GEMINI_QUOTA_RPD,tpm:config.AI_GEMINI_QUOTA_TPM,dailyLimit:config.AI_GLOBAL_PER_DAY,priorRequestAt:config.AI_GEMINI_PRIOR_REQUEST_AT}}):undefined;
  console.info(JSON.stringify({event:'ai_configuration',enabled:config.AI_ENABLED==='true',provider:config.AI_PROVIDER,model:['gemini-2.5-flash-lite','gemini-3.5-flash-lite'].includes(config.AI_MODEL??'')?config.AI_MODEL:'other',timeoutMs:config.AI_TIMEOUT_MS,maxOutputTokens:config.AI_MAX_OUTPUT_TOKENS,retries:config.AI_MAX_RETRIES,durableUsage:!!ledger,userPerMinute:config.AI_USER_PER_MINUTE,userPerDay:config.AI_USER_PER_DAY,globalPerDay:config.AI_GLOBAL_PER_DAY}));
  const assistant=new PaymentAssistant(api,provider,{...defaultLimits,perMinute:config.AI_USER_PER_MINUTE,perDay:config.AI_USER_PER_DAY,globalPerDay:config.AI_GLOBAL_PER_DAY},Date.now,{...(ledger?{ledger}:{}),diagnostics:consoleDiagnostics});
  const bot = createBot(config.TELEGRAM_BOT_TOKEN, api,config.EXPECTED_CHAIN_ID,assistant);
  if(lease){const original=bot.telegram.callApi.bind(bot.telegram);bot.telegram.callApi=(async(...args:Parameters<typeof original>)=>{if(args[0]==='getUpdates')await lease.renew();const result=await original(...args);if(args[0]==='getUpdates')await lease.renew();return result;}) as typeof bot.telegram.callApi;}
  const notifier = new PaymentNotifier(api, (chatId, text) => bot.telegram.sendMessage(chatId, text));
  const notificationTimer = config.BOT_API_TOKEN ? setInterval(() => { void notifier.tick().catch(() => {
    console.error('Payment notification check unavailable; no unverified payment was announced.');
  }); }, 5000) : undefined;
  let stopping = false;
  let indexing=false;
  const indexTimer=config.BOT_API_TOKEN?setInterval(()=>{if(indexing||stopping)return;indexing=true;void api.scanEvents().catch(()=>{console.error('Event indexing unavailable; persisted cursor retained.');}).finally(()=>{indexing=false;});},30000):undefined;
  let retry: ReturnType<typeof setInterval> | undefined;
  let deadline: ReturnType<typeof setTimeout> | undefined;
  const stop = () => {
    if (stopping) return;
    stopping = true;
    clearInterval(notificationTimer);
    clearInterval(indexTimer);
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
      if (!stopping) { console.log('QIE AgentPay bot starting long polling.'); onReady?.(); }
    });
  } finally {
    clearInterval(notificationTimer);
    clearInterval(indexTimer);
    clearInterval(leaseTimer);
    clearInterval(retry);
    clearTimeout(deadline);
    process.removeListener('SIGINT', stop);
    process.removeListener('SIGTERM', stop);
    if(lease)await lease.release().catch(()=>{});
    ledger?.close();
  }
}

