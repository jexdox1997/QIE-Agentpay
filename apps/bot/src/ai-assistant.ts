import {randomBytes,randomUUID} from 'node:crypto';
import {getAddress,parseEther} from 'ethers';
import {ApiClient,addressSchema,UserError} from './api.js';
import {type IntentProvider,intentSchema,AiQuotaUnavailable,AiUnavailable} from './ai-provider.js';
import {emitDiagnostic,limitMessage,type Admission,type DiagnosticSink} from './ai-diagnostics.js';
import type {AiUsageLedger} from './ai-usage.js';
import {fallback,redactInvoiceIds,secretWarning,sensitive} from './ai-safety.js';

type Draft={merchant?:string;amount?:string;description?:string;expiration?:string};
type Session={until:number;last:number;busy:boolean;draft:Draft;nonce?:string;expiresAt?:number;chainId?:number;timer?:ReturnType<typeof setTimeout>};
type Usage={day:number;count:number;window:number;recent:number};
export type AssistantLimits={perMinute:number;perDay:number;globalPerDay:number;sessionMs:number;maxSessions:number};
export const defaultLimits:AssistantLimits={perMinute:4,perDay:20,globalPerDay:200,sessionMs:900000,maxSessions:1000};
const assistance='Prepare an invoice here, then the merchant connects their own wallet and explicitly approves createInvoice in the signing interface. Customers use /payment <invoiceId> and approve the exact QIE value plus gas. Preparation and submitted transactions are not confirmed payments. Only verified API receipts determine status. Telegram alerts require separate scoped merchant authorization. Never send keys or seed phrases.';

export function validateDraft(d:Draft,now:number){
 if(d.merchant&&(!addressSchema.safeParse(d.merchant).success||/^0x0{40}$/i.test(d.merchant)))throw new Error('merchant');
 if(d.amount){if(!/^(0|[1-9][0-9]*)(\.[0-9]{1,18})?$/.test(d.amount)||d.amount.length>80)throw new Error('amount');const wei=parseEther(d.amount);if(wei<=0n||wei>=2n**256n)throw new Error('amount');}
 if(d.description&&(!d.description.trim()||d.description.length>240||/[\x00-\x1f\x7f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/.test(d.description)||sensitive(d.description)))throw new Error('description');
 let expiresAt:number|undefined;
 if(d.expiration){const duration=/^([1-9][0-9]{0,6})\s*(minutes?|hours?|days?)$/i.exec(d.expiration);
  if(duration){const scale=/^minute/i.test(duration[2]!)?60:/^hour/i.test(duration[2]!)?3600:86400;expiresAt=Math.floor(now/1000)+Number(duration[1])*scale;}
  else if(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(d.expiration)){expiresAt=Date.parse(d.expiration)/1000;if(!Number.isFinite(expiresAt)||new Date(expiresAt*1000).toISOString().replace('.000Z','Z')!==d.expiration)throw new Error('expiration');}
  else throw new Error('expiration');
  if(expiresAt<=Math.floor(now/1000)||expiresAt>Math.floor(now/1000)+31536000)throw new Error('expiration');
 }
 return expiresAt;
}

export class PaymentAssistant {
 private readonly sessions=new Map<string,Session>();
 private readonly usage=new Map<string,Usage>();
 private global={day:-1,count:0};private active=0;
 constructor(private readonly api:Pick<ApiClient,'network'|'balance'|'invoice'|'prepareInvoice'|'signingLink'>,private readonly provider:IntentProvider|undefined,
  private readonly limits:AssistantLimits=defaultLimits,private readonly now:()=>number=Date.now,private readonly options:{ledger?:AiUsageLedger;diagnostics?:DiagnosticSink}={}){}
 private drop(key:string){const session=this.sessions.get(key);if(session){clearTimeout(session.timer);session.draft={};delete session.nonce;}this.sessions.delete(key);}
 clear(user:string,chat:string){this.drop(`${user}:${chat}`);}
 private charge(user:string):Admission{
  if(this.active>=2)return{allowed:false,reason:'CAPACITY',retryAfter:2};
  if(this.options.ledger)return this.options.ledger.admit(user,this.limits);
  const now=this.now(),day=Math.floor(now/86400000);for(const [key,value]of this.usage)if(value.day!==day)this.usage.delete(key);
  if(this.global.day!==day)this.global={day,count:0};
  const value=this.usage.get(user)??{day,count:0,window:now,recent:0};if(now-value.window>=60000){value.window=now;value.recent=0;}
  if(value.recent>=this.limits.perMinute)return{allowed:false,reason:'USER_MINUTE',retryAfter:Math.ceil((value.window+60000-now)/1000)};
  if(value.count>=this.limits.perDay)return{allowed:false,reason:'USER_DAY',retryAfter:Math.ceil(((day+1)*86400000-now)/1000)};
  if(this.global.count>=this.limits.globalPerDay)return{allowed:false,reason:'GLOBAL_DAY',retryAfter:Math.ceil(((day+1)*86400000-now)/1000)};
  if(!this.usage.has(user)&&this.usage.size>=this.limits.maxSessions)return{allowed:false,reason:'USER_CAPACITY',retryAfter:60};
  value.count++;value.recent++;this.global.count++;this.usage.set(user,value);return{allowed:true};
 }
 usageStatus(user:string){
  if(!this.provider)return 'AI is disabled. Deterministic commands remain available.';
  if(!this.options.ledger)return 'Durable AI usage reporting is not configured. No model request was made.';
  try{const s=this.options.ledger.status(user,this.limits,{rpm:1,rpd:10,tpm:250000,dailyLimit:Math.min(10,this.limits.globalPerDay)});return `AI usage (local persisted accounting)\nYour daily admissions remaining: ${s.userDailyRemaining}\nYour minute wait: ${s.userRetryAfterSeconds} seconds\nGlobal admissions remaining today: ${s.globalAdmissionsRemaining}\nGlobal rolling 24-hour requests remaining: ${s.globalWireRemaining}\nProvider wait: ${s.providerReadyInSeconds} seconds\nConservative/uncertain reservations: ${s.uncertainAttempts}\nProvider pause remaining: ${s.providerPauseSeconds} seconds\nNo Google request was made. Failed or uncertain attempts remain counted.`;}catch{return 'AI usage storage is unavailable. Do not reset counters; use deterministic commands.';}
 }
 async handle(user:string,chat:string,messageId:number,text:string,privateChat=true):Promise<string>{
  if(!privateChat)return 'Use a private conversation with this bot for AI assistance. '+fallback;
  const key=`${user}:${chat}`,now=this.now();for(const [id,s]of this.sessions)if(s.until<=now)this.drop(id);
  let session=this.sessions.get(key);
  if(/^\/(?:cancel|reset)(?:@\w+)?$/i.test(text.trim())){this.drop(key);return 'Conversation cleared. Unconfirmed drafts were cancelled. Already submitted API preparations or wallet transactions cannot be undone.';}
  if(!this.provider)return 'AI is disabled. '+fallback;
  if(!session){if(this.sessions.size>=this.limits.maxSessions)return 'Assistant capacity reached. '+fallback;session={until:now+this.limits.sessionMs,last:0,busy:false,draft:{}};this.sessions.set(key,session);session.timer=setTimeout(()=>{this.drop(key);},this.limits.sessionMs);session.timer.unref();}
  if(!Number.isSafeInteger(messageId)||messageId<=session.last)return 'Duplicate or stale message ignored. No new invoice was prepared.';
  session.last=messageId;
  const valid=()=>this.sessions.get(key)===session&&session.until>this.now();
  // Confirmation is parsed deterministically and can never come from model output.
  const confirm=/^\/confirm(?:@\w+)? ([a-f0-9]{16})$/.exec(text.trim());
  if(confirm){
   if(session.busy)return 'A request is already in progress. Do not repeat confirmation.';
   if(this.active>=2)return 'Assistant capacity reached. Please wait before confirming.';
   if(!session.nonce||confirm[1]!==session.nonce||!session.expiresAt)return 'Confirmation is stale or invalid. Start a new invoice draft.';
   const d=session.draft,expiresAt=session.expiresAt;delete session.nonce;session.draft={};delete session.expiresAt;session.busy=true;this.active++;
   try{
    validateDraft({...d,expiration:new Date(expiresAt*1000).toISOString().replace('.000Z','Z')},this.now());
    const network=await this.api.network();
    if(!valid())return 'Draft expired. Start again.';
    if(network.chainId!==session.chainId)throw Error('Network changed');
    const value=await this.api.prepareInvoice(d.merchant!,d.amount!,'1',d.description!,chat,expiresAt);
    if(getAddress(value.merchant)!==getAddress(d.merchant!)||value.amountWei!==parseEther(d.amount!).toString()||value.description!==d.description||value.expiresAt!==expiresAt||value.chainId!==session.chainId||value.status!=='prepared'||value.confirmed)throw Error('Preparation mismatch');
    return `Invoice prepared - NOT created on chain\nID: ${value.invoiceId}\nMerchant: ${value.merchant}\nAmount: ${value.amount} QIE\nDescription: ${value.description}\nExpires: ${new Date(value.expiresAt*1000).toISOString()}\nChain ID: ${value.chainId}\nMerchant must connect their wallet and explicitly approve createInvoice:\n${this.api.signingLink(value.invoiceId)}\nPreparing is not wallet ownership proof. Payment alerts require separate merchant authorization.`;
   }catch{return 'Preparation was not confirmed. Do not repeat confirmation: a lost API response can leave a prepared invoice. Check existing invoice records before intentionally starting another draft. '+fallback;}
   finally{session.busy=false;this.active--;}
  }
  if(/^\//.test(text))return fallback;
  if(session.busy)return 'A request is already in progress. Please wait or /cancel.';
  // Even a rejected edit must invalidate the previous reviewed summary.
  delete session.nonce;delete session.expiresAt;
  const ids=text.match(/0x[a-f0-9]{64}\b/gi)??[];
  const sanitized=redactInvoiceIds(text);
  if(text.length>1200||/[\x00-\x08\x0b-\x1f\x7f]/.test(text))return 'Message too long or contains unsupported characters. '+fallback;
  if(sensitive(sanitized)||(ids.length>0&&!/\binvoice\b|\bpayment\b|\bstatus\b/i.test(text))){this.drop(key);return secretWarning;}
  const requestId=randomUUID(),started=this.now();
  let admission:Admission;try{admission=this.charge(user);}catch{emitDiagnostic(this.options.diagnostics??(()=>{}),{requestId,stage:'admission',code:'LEDGER_UNAVAILABLE',elapsedMs:0});return 'AI usage storage is unavailable. No model request was made. Use deterministic commands.';}
  if(!admission.allowed){emitDiagnostic(this.options.diagnostics??(()=>{}),{requestId,stage:'admission',code:'USAGE_LIMIT',reason:admission.reason,elapsedMs:0});return limitMessage(admission.reason,admission.retryAfter);}
  session.busy=true;this.active++;
  try{
   const value=intentSchema.parse(await this.provider.classify(sanitized,{...session.draft},requestId));
   if(!valid())return 'Conversation expired or was cleared. No action was taken.';
   if(Object.values(value).some(v=>v!==null&&sensitive(v)))return secretWarning;
   switch(value.intent){
    case 'CREATE_INVOICE':{
     const next={...session.draft};for(const field of ['merchant','amount','description','expiration']as const)if(value[field]!==null)next[field]=value[field];
     if(next.description!==undefined)next.description=next.description.trim();
     // Addresses must originate in user input or a previously validated draft.
     if(next.merchant&&next.merchant!==session.draft.merchant&&!text.toLowerCase().includes(next.merchant.toLowerCase()))return 'Please supply the public merchant address explicitly. '+fallback;
     let expiry:number|undefined;try{expiry=validateDraft(next,this.now());}catch{return 'Invalid invoice details. Supply a valid nonzero public merchant address, positive decimal QIE amount (up to 18 decimals), description (1-240 characters), and expiry such as 60 minutes or an ISO UTC date. No invoice was prepared.';}
     session.draft=next;
     const missing=(['merchant','amount','description','expiration']as const).filter(field=>!next[field]);
     if(missing.length)return `Invoice draft only. Please provide: ${missing.join(', ')}. Use /cancel to discard. No invoice was prepared.`;
     const network=await this.api.network();if(!valid())return 'Conversation expired or was cleared. No action was taken.';
     session.chainId=network.chainId;session.expiresAt=expiry!;session.nonce=randomBytes(8).toString('hex');
     return `Review invoice draft - NOT prepared or created on chain\nNetwork: ${network.name} (chain ${network.chainId})\nMerchant: ${getAddress(next.merchant!)}\nAmount: ${next.amount} QIE\nDescription: ${next.description}\nExpires (UTC): ${new Date(expiry!*1000).toISOString()}\nConfirm only these details using /confirm ${session.nonce}\nUse /cancel to discard or describe edits. Confirmation expires with this session. Wallet approval is still required; I cannot sign or send funds.`;
    }
    case 'CHECK_WALLET_BALANCE':{
     if(!value.address||!text.toLowerCase().includes(value.address.toLowerCase()))return 'Provide the public wallet address to check. '+fallback;
     const b=await this.api.balance(value.address);return `${b.chainId===1990?'QIE Mainnet':b.chainId===1983?'QIE Testnet':'Hardhat Local'}\nAddress: ${b.address}\nBalance: ${b.balance} ${b.symbol}\nChain ID: ${b.chainId}`;
    }
    case 'GET_NETWORK_INFORMATION':{const n=await this.api.network();return `${n.name}\nChain ID: ${n.chainId}\nNative currency: ${n.currency}`;}
    case 'CHECK_INVOICE_STATUS':case 'GET_PAYMENT_LINK':{
     if(ids.length!==1)return 'Supply exactly one public bytes32 invoice ID (0x plus 64 hex characters). Do not send private keys.';
     const i=await this.api.invoice(ids[0]!,value.intent==='GET_PAYMENT_LINK');
     const summary=`Invoice: ${i.invoiceId}\nStatus: ${i.status}${i.confirmed?' (verified on chain)':' (not on chain)'}\nAmount: ${i.amount} QIE\nMerchant: ${i.merchant}\nChain ID: ${i.chainId}`;
     if(i.status==='paid')return `${summary}\nVerified payment: ${i.payment!.transactionHash}\nConfirmations: ${i.payment!.confirmations}\nDo not pay again.`;
     if(value.intent==='CHECK_INVOICE_STATUS')return summary;
     if(i.status!=='unpaid'||!i.confirmed)return `${summary}\nPayment is unavailable until creation is confirmed, and after expiry or payment.`;
     return `${summary}\nPay exactly ${i.amount} QIE plus gas with your own wallet:\n${this.api.signingLink(i.invoiceId)}\nReview chain, contract and invoice before explicitly approving. A submitted transaction is not confirmed payment.`;
    }
    case 'PAYMENT_ASSISTANCE':return assistance;
    case 'HELP':return 'AI can draft invoices and check public balances, invoice status, payment links and network information. Provide only public data. Use /cancel or /reset to clear context. '+assistance;
    default:emitDiagnostic(this.options.diagnostics??(()=>{}),{requestId,stage:'route',code:'UNKNOWN_INTENT',elapsedMs:this.now()-started});return "I couldn't recognize that payment request. No invoice was prepared. "+fallback;
   }
  }catch(error){
   if(error instanceof AiQuotaUnavailable)return 'Free AI quota is unavailable: '+limitMessage(error.reason,error.retryAfter);
   if(error instanceof AiUnavailable){const text=error.code==='TIMEOUT'?'The AI request timed out':error.code==='TRUNCATED'?'The AI response was incomplete':error.code==='HTTP_ERROR'?'The AI provider rejected the request':error.code==='LEDGER_UNAVAILABLE'?'AI usage storage is unavailable':error.code==='TRANSPORT'?'The AI provider could not be reached':'The AI response could not be safely validated';return `${text} (reference ${error.requestId??requestId}). No invoice was prepared. `+fallback;}
   emitDiagnostic(this.options.diagnostics??(()=>{}),{requestId,stage:error instanceof UserError?'backend':'validate',code:error instanceof UserError?'BACKEND_ERROR':'SCHEMA_INVALID',elapsedMs:this.now()-started});return error instanceof UserError?error.message:fallback;
  }
  finally{session.busy=false;this.active--;}
 }
}
