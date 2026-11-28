import { formatEther, getAddress, isAddress } from 'ethers';
import { z } from 'zod';

export const addressSchema = z.string().regex(/^0x[0-9a-fA-F]{40}$/).refine(isAddress);
// These contracts mirror apps/api/src/blockchain/service.ts and src/app.ts.
const networkSchema = z.object({ name: z.enum(['QIE Testnet', 'Hardhat Local', 'QIE Mainnet']), chainId: z.union([z.literal(1983), z.literal(31337), z.literal(1990)]), currency: z.literal('QIE') }).refine(v=>v.name===(v.chainId===1990?'QIE Mainnet':v.chainId===1983?'QIE Testnet':'Hardhat Local'));
const balanceSchema = z.object({
  address: addressSchema,
  chainId: z.union([z.literal(1983), z.literal(31337), z.literal(1990)]),
  symbol: z.literal('QIE'),
  decimals: z.literal(18),
  balanceWei: z.string().max(78).regex(/^(0|[1-9][0-9]*)$/).refine((v) => /^(0|[1-9][0-9]*)$/.test(v) && v.length <= 78 && BigInt(v) < 2n ** 256n),
  balance: z.string().max(80).regex(/^(0|[1-9][0-9]*)\.[0-9]{1,18}$/),
}).refine((v) => {
  if (!/^(0|[1-9][0-9]*)$/.test(v.balanceWei) || v.balanceWei.length > 78) return false;
  return v.balance === formatEther(BigInt(v.balanceWei));
});
const errorSchema = z.object({ error: z.object({ code: z.string(), message: z.string() }) });

export class UserError extends Error {}
export class PollingLeaseBusyError extends UserError {}
const unavailable = 'The QIE service is unavailable right now. Please try again shortly.';
const timeout = 'The QIE service took too long to respond. Please try again.';
const invalidResponse = 'The QIE service returned an unexpected response. Please try again later.';

export class ApiClient {
  constructor(private readonly baseUrl: string, private readonly timeoutMs = 7000, private readonly fetcher: typeof fetch = fetch, private readonly botToken?: string,private readonly expectedChainId?:31337|1983|1990,private readonly publicWebOrigin?:string) {}

  private async get<T>(path: string, schema: z.ZodType<T>, body?: unknown, signal?:AbortSignal): Promise<T> {
    const controller = new AbortController();
    let rejectAbort:((error:UserError)=>void)|undefined;
    const cancelled=new Promise<never>((_resolve,reject)=>{rejectAbort=reject;});
    const abort=()=>{controller.abort();rejectAbort?.(new UserError(timeout));};signal?.addEventListener('abort',abort,{once:true});if(signal?.aborted)abort();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const deadline = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        controller.abort();
        reject(new UserError(timeout));
      }, this.timeoutMs);
    });
    const operation = async () => {
      const response = await this.fetcher(new URL(path, this.baseUrl), {
        method: body === undefined ? 'GET' : 'POST', signal: controller.signal, redirect: 'error',
        headers: { accept: 'application/json', ...(body === undefined ? {} : { 'content-type': 'application/json' }),
          ...(this.botToken ? { authorization: `Bearer ${this.botToken}` } : {}) },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      let responseBody: unknown;
      try { responseBody = await response.json(); }
      catch { throw new UserError(response.ok ? invalidResponse : unavailable); }
      if (!response.ok) {
        const parsed = errorSchema.safeParse(responseBody);
        const code = parsed.success ? parsed.data.error.code : '';
        if(path==='/internal/bot-lease/acquire'&&response.status===409&&code==='POLLER_LEASE_BUSY')throw new PollingLeaseBusyError('Polling ownership is temporarily unavailable.');
        if (response.status === 504 || code === 'RPC_TIMEOUT') throw new UserError(timeout);
        if (code === 'RPC_CHAIN_MISMATCH') throw new UserError('The QIE service is connected to the wrong network. Please try again later.');
        if (code === 'INVALID_ADDRESS') throw new UserError('That wallet address is invalid. Use /balance followed by a public EVM address.');
        if (['INVALID_INVOICE_INPUT', 'INVALID_EXPIRY'].includes(code)) throw new UserError('Invalid invoice input. Check the merchant address, decimal QIE amount, description and future expiry.');
        if (code === 'INVOICE_NOT_FOUND') throw new UserError('Invoice not found. It may not have been created on chain yet.');
        throw new UserError(unavailable);
      }
      const parsed = schema.safeParse(responseBody);
      if (!parsed.success) throw new UserError(invalidResponse);
      if(this.expectedChainId!==undefined&&parsed.data&&typeof parsed.data==='object'&&'chainId'in parsed.data&&parsed.data.chainId!==this.expectedChainId)throw new UserError('The QIE service is connected to the wrong network. Please try again later.');
      return parsed.data;
    };
    try { return await Promise.race([operation(), deadline,cancelled]); }
    catch (error) {
      if (controller.signal.aborted) throw new UserError(timeout);
      if (error instanceof UserError) throw error;
      throw new UserError(unavailable);
    } finally { clearTimeout(timer); signal?.removeEventListener('abort',abort); }
  }

  network() { return this.get('/api/network', networkSchema); }

  async balance(input: string) {
    if (!addressSchema.safeParse(input).success) throw new UserError('Invalid wallet address. Use a public 0x address with 40 hex characters and a valid checksum if mixed case.');
    const address = getAddress(input);
    const result = await this.get(`/api/wallet/${address}/balance`, balanceSchema);
    if (getAddress(result.address) !== address) throw new UserError(invalidResponse);
    return result;
  }

  async prepareInvoice(merchant: string, amount: string, minutes: string, description: string, chatId: string, absoluteExpiry?:number) {
    if (!addressSchema.safeParse(merchant).success || /^0x0{40}$/i.test(merchant) || !/^(0|[1-9][0-9]*)(\.[0-9]{1,18})?$/.test(amount) ||
      amount.length > 80 || !/[1-9]/.test(amount) || !/^[1-9][0-9]{0,5}$/.test(minutes) || Number(minutes) > 525600 ||
      !description.trim() || description.length > 240 || /[\x00-\x1f\x7f]/.test(description)) throw new UserError('Invalid invoice input. Use /invoice <merchantAddress> <amountQIE> <expiryMinutes> <description>.');
    const expiresAt=absoluteExpiry??Math.floor(Date.now()/1000)+Number(minutes)*60;
    if(!Number.isSafeInteger(expiresAt)||expiresAt<=Math.floor(Date.now()/1000)||expiresAt>Math.floor(Date.now()/1000)+31536000)throw new UserError('Invalid invoice expiry.');
    const result = await this.get('/api/invoices/prepare', invoiceSchema, { merchant: getAddress(merchant), amount,
      description, expiresAt,
      ...(this.botToken ? { notificationChatId: chatId } : {}) });
    if (getAddress(result.merchant) !== getAddress(merchant) || result.status !== 'prepared' || result.confirmed) throw new UserError(invalidResponse);
    return result;
  }
  async invoice(input: string, payment = false) {
    if (!/^0x[0-9a-fA-F]{64}$/.test(input) || /^0x0{64}$/i.test(input)) throw new UserError('Use a valid bytes32 invoice ID. Never send private keys.');
    const value = await this.get(`/api/invoices/${input.toLowerCase()}/${payment ? 'payment' : 'status'}`, invoiceSchema);
    if (value.invoiceId !== input.toLowerCase()) throw new UserError(invalidResponse);
    return value;
  }
  signingLink(id: string) { if(!/^0x[0-9a-f]{64}$/.test(id))throw new UserError('Invalid invoice link.');return new URL(`/wallet/#${id}`, this.publicWebOrigin??this.baseUrl).href; }
  pollingLease(action:'acquire'|'renew'|'release',owner:string,signal?:AbortSignal){return this.get('/internal/bot-lease/'+action,z.object({owned:z.boolean(),ttlMs:z.literal(120000)}),{owner},signal);}
  scanEvents(){return this.get('/internal/events/tick',z.object({scanned:z.number().int().optional(),rewound:z.boolean().optional()}),{});}
  claimNotifications(owner:string) { return this.get('/internal/notifications/claim', z.object({ notifications: z.array(z.object({
    invoiceId: z.string().regex(/^0x[0-9a-f]{64}$/), chatId: z.string().regex(/^[1-9][0-9]{0,19}$/), text: z.string().max(2000),lease:z.uuid(),
  })),ready:z.boolean().optional() }), {owner}); }
  beginNotification(id:string,owner:string,lease:string){return this.get(`/internal/notifications/${id}/begin`,z.object({invoiceId:z.string(),chatId:z.string(),text:z.string().max(2000)}),{owner,lease});}
  notificationResult(id:string,owner:string,lease:string,outcome:'sent'|'retry'|'failed'|'ambiguous',messageId?:number,retryAfter?:number){return this.get(`/internal/notifications/${id}/result`,z.object({acknowledged:z.literal(true)}),{owner,lease,outcome,...(messageId?{messageId}:{}),...(retryAfter?{retryAfter}:{})});}
}

const proof = z.object({ transactionHash: z.string().regex(/^0x[0-9a-fA-F]{64}$/), confirmations: z.number().int().min(1) });
const invoiceSchema = z.object({
  invoiceId: z.string().regex(/^0x[0-9a-f]{64}$/), merchant: addressSchema,
  amount: z.string().regex(/^(0|[1-9][0-9]*)(\.[0-9]{1,18})?$/), amountWei: z.string().regex(/^[1-9][0-9]*$/).max(78),
  description: z.string().max(240).nullable(), expiresAt: z.number().int().positive(),
  chainId: z.union([z.literal(31337), z.literal(1983), z.literal(1990)]), contractAddress: addressSchema,
  status: z.enum(['prepared', 'unpaid', 'paid', 'expired']), confirmed: z.boolean(),
  creation: proof.optional(), payment: proof.optional(),
  transactions: z.array(z.object({ hash: z.string().regex(/^0x[0-9a-fA-F]{64}$/), kind: z.enum(['create','pay']),
    status: z.enum(['submitted_unverified','pending','confirming','failed','mined_unverified','unrelated','confirmed']) })).optional(),
}).refine(v => v.amount === formatEther(BigInt(v.amountWei)) &&
  (v.status === 'prepared' ? !v.confirmed && !v.payment : v.confirmed && !!v.creation && (v.status !== 'paid' || !!v.payment)));
