import { Telegraf } from 'telegraf';
import { message } from 'telegraf/filters';
import { ApiClient, UserError } from './api.js';
import {PaymentAssistant} from './ai-assistant.js';
import {redactInvoiceIds,sensitive,secretWarning} from './ai-safety.js';

const help = [
  'QIE AgentPay commands:',
  '/start - Welcome and introduction',
  '/help - Show available commands',
  '/network - Show configured network information',
  '/balance <walletAddress> - Check a public wallet balance',
  '/invoice <merchantAddress> <amountQIE> <expiryMinutes> <description> - Prepare an unsigned invoice',
  '/invoice_status <invoiceId> - Check verified creation and payment status',
  '/payment <invoiceId> - Show customer payment instructions',
  '/ai_usage - Show persisted AI allowance without contacting the model',
  '/cancel or /reset - Clear the AI conversation and unconfirmed draft',
  '/confirm <code> - Confirm the current AI invoice summary only',
  'When AI is enabled, describe an invoice or ask about a balance, invoice, payment link or network in a private chat. AI use sends screened public text to the configured provider. Never include personal or sensitive data. Deterministic commands work without AI.',
  '',
  'Never send private keys or seed phrases. This bot cannot sign transactions or move funds.',
].join('\n');

export function createBot(token: string, api: ApiClient, expectedChainId?:31337|1983|1990,assistant=new PaymentAssistant(api,undefined)) {
  const bot = new Telegraf(token, { handlerTimeout: 40000 });
  bot.use(async(ctx,next)=>{
    if(ctx.message&&'text'in ctx.message){const text=ctx.message.text;
      // Invoice IDs have the same shape as keys. Never forward any bytes32 to AI.
      const publicId=/^\/(?:invoice_status|payment)(?:@\w+)?\s+0x[a-f0-9]{64}\s*$/i.test(text)||!text.startsWith('/')&&/\binvoice\b|\bpayment\b|\bstatus\b/i.test(text);
      if(sensitive(publicId?redactInvoiceIds(text):text)){if(ctx.from&&ctx.chat)assistant.clear(String(ctx.from.id),String(ctx.chat.id));return ctx.reply(secretWarning);}
    }
    return next();
  });
  // Only predefined safe messages reach Telegram; no raw API errors or input echoes.
  const read = async (operation: () => Promise<string>) => {
    try { return await operation(); }
    catch (error) { return error instanceof UserError ? error.message : 'Something went wrong. Please try again later.'; }
  };
  const mode=expectedChainId===1990?'QIE Mainnet - chain 1990 - REAL QIE funds\n\n':expectedChainId===1983?'QIE Testnet - chain 1983 - test QIE only\n\n':'';
  bot.start((ctx) => ctx.reply(mode+'Welcome to QIE AgentPay! Your non-custodial QIE payment assistant.\n\nPrepare invoices here, then connect your own wallet in the signing interface. An invoice exists on chain only after the merchant transaction is confirmed. Payment is confirmed only after receipt and event verification.\n\nNever send private keys or seed phrases. We cannot sign transactions or move funds.\n\nUse /help to see all commands.'));
  bot.help((ctx) => ctx.reply(mode+help));
  bot.command('ai_usage',ctx=>ctx.reply(ctx.chat.type==='private'?assistant.usageStatus(String(ctx.from.id)):'Check AI usage in a private conversation.'));
  for(const command of ['confirm','cancel','reset'])bot.command(command,async(ctx)=>ctx.reply(await assistant.handle(String(ctx.from.id),String(ctx.chat.id),ctx.message.message_id,ctx.message.text,ctx.chat.type==='private')));
  bot.command('network', async (ctx) => ctx.reply(await read(async () => {
    const network = await api.network();
    return `${network.name}\nChain ID: ${network.chainId}\nNative currency: ${network.currency}`;
  })));
  bot.command('balance', async (ctx) => {
    const args = ctx.message.text.trim().split(/\s+/).slice(1);
    if (args.length !== 1 || !args[0]) {
      return ctx.reply('Usage: /balance <walletAddress>\nProvide exactly one public EVM address. Never send private keys or seed phrases.');
    }
    const address = args[0];
    return ctx.reply(await read(async () => {
      const result = await api.balance(address);
      return `${result.chainId === 31337 ? 'Hardhat Local' : result.chainId===1990?'QIE Mainnet':'QIE Testnet'} balance\nAddress: ${result.address}\nBalance: ${result.balance} ${result.symbol}\nChain ID: ${result.chainId}`;
    }));
  });
  bot.command('invoice', async (ctx) => {
    if (ctx.chat.type !== 'private') return ctx.reply('Prepare invoices in a private conversation with this bot.');
    const args = ctx.message.text.trim().split(/\s+/).slice(1);
    if (args.length < 4) return ctx.reply('Usage: /invoice <merchantAddress> <amountQIE> <expiryMinutes> <description>\nExample: /invoice 0x... 0.25 60 Design work\nNo invoice has been created. Never send private keys.');
    return ctx.reply(await read(async () => {
      const value = await api.prepareInvoice(args[0]!, args[1]!, args[2]!, args.slice(3).join(' '), String(ctx.chat.id));
      return `Invoice prepared - NOT created on chain\nID: ${value.invoiceId}\nMerchant: ${value.merchant}\nAmount: ${value.amount} QIE\nDescription: ${value.description}\nExpires: ${new Date(value.expiresAt * 1000).toISOString()}\nChain ID: ${value.chainId}\n\nMerchant: connect your wallet and explicitly sign createInvoice:\n${api.signingLink(value.invoiceId)}\n\nFor verified payment alerts, the merchant must also authorize notifications in the interface. Preparing an invoice is not proof of wallet ownership.`;
    }));
  });
  for (const command of ['invoice_status', 'payment'] as const) bot.command(command, async (ctx) => {
    const args = ctx.message.text.trim().split(/\s+/).slice(1);
    if (args.length !== 1) return ctx.reply(`Usage: /${command} <invoiceId>`);
    return ctx.reply(await read(async () => {
      const invoice = await api.invoice(args[0]!, command === 'payment');
      const attempts = invoice.transactions?.map(tx => `${tx.kind}: ${tx.status}`).join(', ');
      const summary = `Invoice: ${invoice.invoiceId}\nStatus: ${invoice.status}${invoice.confirmed ? ' (verified on chain)' : ' (not on chain)'}\nAmount: ${invoice.amount} QIE\nMerchant: ${invoice.merchant}\nChain ID: ${invoice.chainId}${attempts ? `\nTransaction attempts: ${attempts}` : ''}`;
      if (invoice.status === 'paid') return `${summary}\nVerified payment: ${invoice.payment!.transactionHash}\nConfirmations: ${invoice.payment!.confirmations}\nDo not pay again.`;
      if (command === 'invoice_status') return summary;
      if (invoice.status !== 'unpaid' || !invoice.confirmed) return `${summary}\nPayment is unavailable until creation is confirmed, and after expiry or payment.`;
      return `${summary}\nConnect your customer wallet on chain ${invoice.chainId} and explicitly approve payInvoice with exactly ${invoice.amount} QIE:\n${api.signingLink(invoice.invoiceId)}\nDo not transfer directly to the contract or merchant. A submitted transaction is not confirmed payment.`;
    }));
  });
  bot.on(message('text'), async (ctx) => {
    // Ignore commands explicitly addressed to another bot in a group.
    if (/^\/\w+@\w+/.test(ctx.message.text)) return;
    return ctx.reply(await assistant.handle(String(ctx.from.id),String(ctx.chat.id),ctx.message.message_id,ctx.message.text,ctx.chat.type==='private'));
  });
  bot.catch(() => {
    // Telegram errors may contain credential-bearing URLs. Never log the error/update.
    console.error('A Telegram update could not be completed. Check connectivity and bot permissions.');
  });
  return bot;
}
