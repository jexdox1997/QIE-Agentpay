import { randomBytes } from 'node:crypto';
import { formatEther, parseEther, verifyMessage } from 'ethers';
import { z } from 'zod';
import { ApiError } from '../errors.js';
import { InvoiceChain, invoiceInterface } from './chain.js';
import { InvoiceStore, type PreparedInvoice } from './store.js';
import { address, hash, invoiceId, preparation, valid } from './validation.js';
import { estimateTransaction, FeeDiagnosticError } from './fee-estimate.js';
import { contractAbi, contractRuntimeHash } from './abi.js';
import { probeProvider } from './provider-diagnostics.js';
import { localCompatibilityQuote } from './local-compatibility.js';
import {ReliabilityStore} from './reliability-store.js';
import {EventScanner} from './event-scanner.js';
import {OperationBudget} from '../security.js';

export class InvoiceService {
  readonly reliability:ReliabilityStore;
  readonly scanner:EventScanner;
  private readonly monitorBudget:OperationBudget;
  async localCompatibility(id: unknown, input: unknown) {
    if(this.chain.chainId!==31337||!this.experimentalLocalCompatibility)throw new ApiError(403,'LOCAL_ONLY','Experimental compatibility is restricted to loopback local Hardhat chain 31337.');
    const quote=await this.estimate(id,input);
    try { return await localCompatibilityQuote({request:(method,params)=>this.chain.provider.send(method,params)},quote); }
    catch { throw new ApiError(502,'LOCAL_SIMULATION_FAILED','Local backend simulation or gas validation failed. No transaction requested.'); }
  }
  async providerDiagnostics(id: unknown, input: unknown) {
    const quote = await this.estimate(id, input); // Reuses authorization, chain, code and invoice validation.
    const anchor = '0x' + BigInt(quote.blockNumber).toString(16);
    return { quote, anchor, backend: await probeProvider({request:(method, params)=>this.chain.provider.send(method,params)}, quote.transaction, anchor) };
  }
  constructor(readonly chain: InvoiceChain, readonly store: InvoiceStore, readonly webOrigin: string, readonly experimentalLocalCompatibility=false,
    readonly preparationPolicy={globalLimit:10000,merchantLimit:100,retentionSeconds:7*86400},readonly reliabilityPolicy={monitorTimeoutMs:15000,scanBlocks:25}) {
      this.monitorBudget=new OperationBudget(reliabilityPolicy.monitorTimeoutMs,4,60);
      this.reliability=new ReliabilityStore(store);this.scanner=new EventScanner(chain,this.reliability,reliabilityPolicy.scanBlocks);
      chain.hintSource=id=>this.reliability.hints(this.scanner.key,id);
    }
  config() { return { chainId: this.chain.chainId, contractAddress: this.chain.contractAddress,
    publicWebOrigin:this.webOrigin,
    runtimeHash: contractRuntimeHash, confirmations: this.chain.confirmations, startBlock:this.chain.startBlock, abi: contractAbi,
    experimentalLocalCompatibility:this.chain.chainId===31337&&this.experimentalLocalCompatibility }; }
  message(invoice: PreparedInvoice) {
    return `QIE AgentPay: authorize verified payment notifications to the Telegram conversation that prepared this invoice.\nChain: ${invoice.chainId}\nContract: ${invoice.contractAddress}\nInvoice: ${invoice.invoiceId}\nSubscription: ${invoice.subscription}`;
  }
  notificationAuthorization(invoice:PreparedInvoice|undefined){return{available:!!invoice?.chatId,authorized:!!invoice?.chatId&&invoice.notificationAuthorized===true};}
  async prepare(input: unknown, trustedBot: boolean) {
    const value = valid(preparation, input);
    if (value.expiresAt <= Math.floor(Date.now() / 1000) || value.expiresAt > Math.floor(Date.now() / 1000) + 365 * 86400) {
      throw new ApiError(400, 'INVALID_EXPIRY', 'Expiry must be in the future and within one year.');
    }
    if (value.notificationChatId && !trustedBot) throw new ApiError(403, 'BOT_AUTH_REQUIRED', 'Notification subscriptions require the trusted bot.');
    await this.chain.verify();
    const invoice: PreparedInvoice = { invoiceId: '0x' + randomBytes(32).toString('hex'), merchant: value.merchant,
      amountWei: parseEther(value.amount).toString(), description: value.description, expiresAt: value.expiresAt,
      chainId: this.chain.chainId, contractAddress: this.chain.contractAddress, chatId: value.notificationChatId ?? null,
      subscription: randomBytes(32).toString('hex'), notificationAuthorized: false };
    this.store.insertLimited(invoice,this.preparationPolicy.globalLimit,this.preparationPolicy.merchantLimit);
    return this.prepared(invoice);
  }
  prepared(invoice: PreparedInvoice) {
    return { invoiceId: invoice.invoiceId, merchant: invoice.merchant, amountWei: invoice.amountWei,
      amount: formatEther(BigInt(invoice.amountWei)), description: invoice.description, expiresAt: invoice.expiresAt,
      chainId: invoice.chainId, contractAddress: invoice.contractAddress, status: 'prepared', confirmed: false,
      signingUrl: `${this.webOrigin}/wallet/#${invoice.invoiceId}`, paymentUrl: `${this.webOrigin}/wallet/#${invoice.invoiceId}`,
      notificationMessage: invoice.chatId && !invoice.notificationAuthorized ? this.message(invoice) : null,
      notificationAuthorization:this.notificationAuthorization(invoice),
      transaction: { chainId: invoice.chainId, from: invoice.merchant, to: invoice.contractAddress, value: '0',
        data: invoiceInterface.encodeFunctionData('createInvoice', [invoice.invoiceId, invoice.merchant, invoice.amountWei, invoice.expiresAt]) } };
  }
  async read(input: unknown,includeAttempts=true) {
    const id = valid(invoiceId, input);
    const prepared = this.store.get(id);
    if (prepared && (prepared.chainId !== this.chain.chainId || prepared.contractAddress !== this.chain.contractAddress)) {
      throw new ApiError(409, 'DEPLOYMENT_CHANGED', 'This preparation belongs to a different deployment. Prepare a new invoice.');
    }
    const current = await this.chain.snapshot(id,prepared?this.store.transactions(id).map(tx=>tx.hash):[]);
    if (current.status === 'missing') {
      if (!prepared) throw new ApiError(404, 'INVOICE_NOT_FOUND', 'Invoice does not exist on chain or in local preparations.');
      return { ...this.prepared(prepared), preparationExpired: prepared.expiresAt <= Math.floor(Date.now() / 1000),
        transactions: includeAttempts?await this.transactions(prepared):[] };
    }
    if (prepared && (current.merchant !== prepared.merchant || current.amountWei !== prepared.amountWei || current.expiresAt !== prepared.expiresAt)) {
      throw new ApiError(409, 'INVOICE_MISMATCH', 'On-chain invoice does not match the local preparation.');
    }
    if(prepared){this.store.markVerified(id);this.reliability.monitorResult(id,true);}
    return { invoiceId: id, ...current, amount: formatEther(BigInt(current.amountWei!)),
      description: prepared?.description ?? null, chainId: this.chain.chainId, contractAddress: this.chain.contractAddress,
      confirmed: true, notificationMessage: prepared?.chatId && !prepared.notificationAuthorized ? this.message(prepared) : null,
      notificationAuthorization:this.notificationAuthorization(prepared),
      paymentUrl: `${this.webOrigin}/wallet/#${id}`, transactions: prepared&&includeAttempts ? await this.transactions(prepared, current) : [] };
  }
  async transactions(prepared: PreparedInvoice, current?: Awaited<ReturnType<InvoiceChain['snapshot']>>) {
    const result=[];
    // Do not fan out all stored hints against the shared RPC concurrency budget.
    for(const tx of this.store.transactions(prepared.invoiceId)){
      const proof = tx.kind === 'create' ? current?.creation : current?.payment;
      result.push(proof?.transactionHash.toLowerCase()===tx.hash?{...tx,status:'confirmed',...proof}:
        await this.chain.transaction(prepared.invoiceId,prepared.merchant,prepared.amountWei,tx.hash,tx.kind));
    }
    return result;
  }
  async payment(id: unknown) {
    const invoice = await this.read(id);
    if (invoice.status !== 'unpaid' || !invoice.confirmed) return { ...invoice, payable: false, transaction: null };
    return { ...invoice, payable: true, transaction: { chainId: this.chain.chainId, to: this.chain.contractAddress,
      value: invoice.amountWei, data: invoiceInterface.encodeFunctionData('payInvoice', [invoice.invoiceId]) } };
  }
  async submit(idInput: unknown, input: unknown) {
    const id = valid(invoiceId, idInput);
    const value = valid(z.object({ hash, kind: z.enum(['create', 'pay']) }).strict(), input);
    const prepared=this.store.get(id);
    if (!prepared) throw new ApiError(404, 'INVOICE_NOT_FOUND', 'Prepare this invoice before tracking a submitted transaction.');
    if(prepared.chainId!==this.chain.chainId||prepared.contractAddress!==this.chain.contractAddress)throw new ApiError(409,'DEPLOYMENT_CHANGED','Preparation belongs to another deployment.');
    if(!await this.chain.validateHint(id,prepared.merchant,prepared.amountWei,prepared.expiresAt,value.hash,value.kind))return{status:'submitted_unverified',confirmed:false,tracked:false};
    this.store.submit(id, value.hash, value.kind);
    return { status: 'submitted_unverified', confirmed: false,tracked:true };
  }
  async cleanup(input:unknown){
    const {after}=valid(z.object({after:invoiceId.optional()}).strict(),input);
    const before=Math.floor(Date.now()/1000)-this.preparationPolicy.retentionSeconds;
    const candidates=this.store.cleanupCandidates(before,after??'',10);let removed=0;
    for(const item of candidates){
      if(item.chainId!==this.chain.chainId||item.contractAddress!==this.chain.contractAddress)continue;
      if(await this.chain.absentForCleanup(item.invoiceId,item.expiresAt)&&this.store.deleteAbandoned(item.invoiceId,before))removed++;
    }
    return{examined:candidates.length,removed,nextCursor:candidates.at(-1)?.invoiceId??null};
  }
  async estimate(id: unknown, input: unknown) {
    const { kind, from } = valid(z.object({ kind: z.enum(['create','pay']), from: address }).strict(), input);
    const invoice = await this.read(id);
    if (kind === 'create' && (invoice.status !== 'prepared' || from !== invoice.merchant || invoice.expiresAt! <= Math.floor(Date.now()/1000))) {
      throw new ApiError(409, 'TRANSACTION_NOT_READY', 'Creation requires the merchant and an unexpired prepared invoice.');
    }
    if (kind === 'pay' && (invoice.status !== 'unpaid' || !invoice.confirmed)) throw new ApiError(409, 'TRANSACTION_NOT_READY', 'Payment requires a confirmed unpaid invoice.');
    const data = kind === 'create' ? invoiceInterface.encodeFunctionData('createInvoice', [invoice.invoiceId, invoice.merchant, invoice.amountWei, invoice.expiresAt])
      : invoiceInterface.encodeFunctionData('payInvoice', [invoice.invoiceId]);
    try {
      return await estimateTransaction({ request: (method, params) => this.chain.provider.send(method, params) }, {
        from, to: this.chain.contractAddress, chainId: this.chain.chainId, data, value: kind === 'create' ? '0' : invoice.amountWei!,
      });
    } catch (error) {
      if(error instanceof ApiError)throw error;
      if (error instanceof FeeDiagnosticError) throw new ApiError(502, 'TRANSACTION_ESTIMATE_FAILED', error.message);
      throw new ApiError(502, 'TRANSACTION_ESTIMATE_FAILED', 'Read-only transaction estimation failed; details withheld.');
    }
  }
  async authorize(idInput: unknown, input: unknown) {
    const id = valid(invoiceId, idInput);
    const { signature } = valid(z.object({ signature: z.string().regex(/^0x[0-9a-fA-F]{130}$/) }).strict(), input);
    const invoice = this.store.get(id);
    if (!invoice?.chatId) throw new ApiError(404, 'NO_SUBSCRIPTION', 'No Telegram subscription exists.');
    if(invoice.chainId!==this.chain.chainId||invoice.contractAddress!==this.chain.contractAddress)throw new ApiError(409,'DEPLOYMENT_CHANGED','Notification subscription belongs to another deployment.');
    let signer: string;
    try { signer = verifyMessage(this.message(invoice), signature); } catch { throw new ApiError(403, 'INVALID_SIGNATURE', 'Merchant signature required.'); }
    if (signer !== invoice.merchant) throw new ApiError(403, 'UNAUTHORIZED_MERCHANT', 'Only the merchant wallet can authorize notifications.');
    invoice.notificationAuthorized = true; this.store.save(invoice);
    return { authorized: true };
  }
  async monitor(){
    let failed=0,examined=0;
    // Advance a bounded persistent page before network work, so a timeout cannot pin the cursor.
    for(const local of this.reliability.page(this.scanner.key,1)){
      if(local.chainId!==this.chain.chainId||local.contractAddress!==this.chain.contractAddress)continue;
      examined++;
      try{await this.monitorBudget.run(async()=>{const current=await this.read(local.invoiceId,false);if(current.status==='paid'&&'payment'in current&&current.payment)this.reliability.enqueue(local.invoiceId,current.payment);});}
      catch{failed++;this.reliability.monitorResult(local.invoiceId,false);}
    }return{examined,failed};
  }
  async scanEvents(){return this.monitorBudget.run(()=>this.scanner.tick());}
  private notification(local:PreparedInvoice,hash:string,confirmations:number){return{invoiceId:local.invoiceId,chatId:local.chatId!,text:`Verified QIE payment\n${local.chainId===1990?'Network: QIE Mainnet (1990) - real QIE\n':''}Invoice: ${local.invoiceId}\nAmount: ${formatEther(BigInt(local.amountWei))} QIE\nTransaction: ${hash}\nConfirmations: ${confirmations}`};}
  async claimNotifications(owner='00000000-0000-4000-8000-000000000001'){
    const row=this.reliability.reserve(owner);
    if(!row){await this.monitor();return{notifications:[],ready:this.reliability.ready()};}
    const local=this.store.get(row.id);
    if(!local?.chatId||!local.notificationAuthorized||local.chainId!==this.chain.chainId||local.contractAddress!==this.chain.contractAddress){this.reliability.cancel(row.id,owner,row.token!);return{notifications:[]};}
    return{notifications:[{invoiceId:local.invoiceId,chatId:local.chatId,text:'Fresh payment verification is required before dispatch.',lease:row.token!}]};
  }
  async beginDelivery(id:string,owner:string,lease:string){
    this.reliability.owned(id,owner,lease);const local=this.store.get(id);
    if(!local?.chatId||!local.notificationAuthorized||local.chainId!==this.chain.chainId||local.contractAddress!==this.chain.contractAddress){this.reliability.cancel(id,owner,lease);throw new ApiError(409,'DELIVERY_NOT_READY','Authorized verified payment required.');}
    const current=await this.read(id,false);
    const latest=this.store.get(id);
    if(current.status!=='paid'||!('payment'in current)||!current.payment||!latest?.notificationAuthorized||latest.chatId!==local.chatId||latest.subscription!==local.subscription){this.reliability.cancel(id,owner,lease);throw new ApiError(409,'DELIVERY_NOT_READY','Authorized verified payment required.');}
    this.reliability.begin(id,owner,lease,current.payment);return this.notification(local,current.payment.transactionHash,current.payment.confirmations);
  }
}
