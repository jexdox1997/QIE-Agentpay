import { Interface, getAddress, keccak256, type JsonRpcProvider, type TransactionReceipt, type Log } from 'ethers';
import { contractAbi, contractRuntimeHash } from './abi.js';
import { ApiError } from '../errors.js';
import {guardInvoiceReads} from './read-errors.js';
import {limitProvider,defaultRpcLimiter,type RpcLimiter} from '../security.js';

export const invoiceInterface = new Interface(contractAbi);
export type InvoiceProvider = Pick<JsonRpcProvider, 'getCode' | 'getBlockNumber' | 'getBlock' | 'call' | 'getLogs' | 'getTransactionReceipt' | 'getTransaction'> & {
  send(method: string, params: unknown[]): Promise<unknown>;
};
export interface VerifiedEvent { transactionHash: string; blockNumber: number; blockHash: string; confirmations: number }
export interface ChainInvoice {
  status: 'missing' | 'unpaid' | 'paid' | 'expired'; merchant?: string; amountWei?: string; expiresAt?: number;
  payer?: string; paidAt?: number; creation?: VerifiedEvent; payment?: VerifiedEvent;
}
export class InvoiceChain {
  hintSource:((id:string)=>string[])|undefined;
  private readonly receiptHints=new Map<string,string[]>();
  readonly contractAddress: string;
  constructor(readonly provider: InvoiceProvider, readonly chainId: 31337 | 1983 | 1990, contractAddress: string,
    readonly startBlock: number, readonly confirmations = 1, readonly runtimeHash = contractRuntimeHash,limiter:RpcLimiter=defaultRpcLimiter) {
    this.contractAddress = getAddress(contractAddress);
    this.provider=guardInvoiceReads(limitProvider(provider,limiter));
    if (confirmations < 1 || !Number.isSafeInteger(startBlock) || startBlock < 0) throw new Error('Invalid invoice chain configuration');
  }
  async verify() {
    const actual: unknown = await this.provider.send('eth_chainId', []);
    if (typeof actual !== 'string' || !/^0x[0-9a-f]+$/i.test(actual) || BigInt(actual) !== BigInt(this.chainId)) {
      throw new ApiError(502, 'RPC_CHAIN_MISMATCH', 'Invoice RPC is connected to the wrong chain.');
    }
    if (keccak256(await this.provider.getCode(this.contractAddress)) !== this.runtimeHash) {
      throw new ApiError(502, 'CONTRACT_MISMATCH', 'Configured contract bytecode could not be verified.');
    }
  }
  async canonical(receipt: TransactionReceipt, head: number) {
    const block = await this.provider.getBlock(receipt.blockNumber);
    return block?.hash === receipt.blockHash && head - receipt.blockNumber + 1 >= this.confirmations;
  }
  async snapshot(id: string, hashes: string[]=[]): Promise<ChainInvoice> {
    await this.verify();
    const head = await this.provider.getBlockNumber();
    const confirmedBlock = head - this.confirmations + 1;
    if (confirmedBlock < this.startBlock) return { status: 'missing' };
    const call = async (method: string) => invoiceInterface.decodeFunctionResult(method,
      await this.provider.call({ to: this.contractAddress, data: invoiceInterface.encodeFunctionData(method, [id]), blockTag: confirmedBlock }));
    const [status] = await call('getInvoiceStatus');
    if (status === 0n) return { status: 'missing' };
    const [raw] = await call('getInvoice');
    const merchant = getAddress(String(raw.merchant));
    const amountWei = String(raw.amountWei);
    const expiresAt = Number(raw.expiresAt);
    const latest = await this.provider.getBlock('latest');
    if (!latest) throw new Error('Missing latest block');
    const result: ChainInvoice = { status: status === 2n ? 'paid' : latest.timestamp >= expiresAt ? 'expired' : 'unpaid', merchant, amountWei, expiresAt };
    const acceptLog=async(log:Log,knownReceipt?:TransactionReceipt|null)=>{
        if (log.removed || getAddress(log.address) !== this.contractAddress || log.blockNumber<this.startBlock || log.blockNumber>confirmedBlock) return;
        let event;try{event=invoiceInterface.parseLog(log);}catch{return;}
        if (!event || String(event.args.invoiceId).toLowerCase() !== id.toLowerCase() ||
          getAddress(String(event.args.merchant)) !== merchant || String(event.args.amountWei) !== amountWei) return;
        const receipt = knownReceipt??await this.provider.getTransactionReceipt(log.transactionHash);
        if (!receipt || receipt.hash.toLowerCase() !== log.transactionHash.toLowerCase() || receipt.status !== 1 || receipt.blockHash !== log.blockHash ||
          receipt.blockNumber !== log.blockNumber || !(await this.canonical(receipt, head)) ||
          !receipt.logs.some(item => item.index === log.index && item.address.toLowerCase() === this.contractAddress.toLowerCase() &&
            item.data === log.data && JSON.stringify(item.topics) === JSON.stringify(log.topics))) return;
        const proof = { transactionHash: receipt.hash, blockNumber: receipt.blockNumber,
          blockHash: receipt.blockHash, confirmations: head - receipt.blockNumber + 1 };
        if (event.name === 'InvoiceCreated' && Number(event.args.expiresAt) === expiresAt) result.creation = proof;
        if (event.name === 'InvoicePaid' && status === 2n &&
          getAddress(String(event.args.payer)) === getAddress(String(raw.payer)) && BigInt(event.args.paidAt) === raw.paidAt) {
          result.payment = proof; result.payer = getAddress(String(raw.payer)); result.paidAt = Number(raw.paidAt);
        }
    };
    // Hashes are hints only. Re-read state, receipt, canonical block and code on every read.
    for(const hash of [...new Set([...(this.receiptHints.get(id)??[]),...(this.hintSource?.(id)??[]),...hashes])].filter(hash=>/^0x[0-9a-f]{64}$/i.test(hash)).slice(0,20)){
      const receipt=await this.provider.getTransactionReceipt(hash);
      if(receipt&&receipt.hash.toLowerCase()===hash.toLowerCase())for(const log of receipt.logs)await acceptLog(log,receipt);
      if(result.creation&&(result.status!=='paid'||result.payment))break;
    }
    // Range-bounded scans; the deployment block must be configured for the deployed instance.
    if(!result.creation||(result.status==='paid'&&!result.payment))
    for (let from = this.startBlock; from <= confirmedBlock; from += 1000) {
      const logs = await this.provider.getLogs({ address: this.contractAddress, fromBlock: from,
        toBlock: Math.min(from + 999, confirmedBlock), topics: [[
          invoiceInterface.getEvent('InvoiceCreated')!.topicHash, invoiceInterface.getEvent('InvoicePaid')!.topicHash,
        ], id] });
      for (const log of logs) await acceptLog(log);
    }
    await this.verify();
    if (!result.creation || (result.status === 'paid' && !result.payment)) {
      throw new ApiError(502, 'UNVERIFIED_EVENT', 'Contract state exists but its confirmed event receipt could not be verified.');
    }
    if(this.receiptHints.size>=256&&!this.receiptHints.has(id))this.receiptHints.delete(this.receiptHints.keys().next().value!);
    this.receiptHints.set(id,[result.creation.transactionHash,...(result.payment?[result.payment.transactionHash]:[])]);
    return result;
  }
  async transaction(id: string, merchant: string, amountWei: string, hash: string, kind: string) {
    await this.verify();
    const tx = await this.provider.getTransaction(hash);
    if (!tx) return { hash, kind, status: 'submitted_unverified' };
    let parsed;
    try { parsed = invoiceInterface.parseTransaction({ data: tx.data, value: tx.value }); }
    catch { return { hash, kind, status: 'unrelated' }; }
    if (tx.chainId !== BigInt(this.chainId) || tx.to?.toLowerCase() !== this.contractAddress.toLowerCase() ||
      !parsed || String(parsed.args[0]).toLowerCase() !== id ||
      (kind === 'create' ? parsed.name !== 'createInvoice' || getAddress(tx.from) !== getAddress(merchant) ||
        getAddress(String(parsed.args[1])) !== getAddress(merchant) || String(parsed.args[2]) !== amountWei || tx.value !== 0n
        : parsed.name !== 'payInvoice' || tx.value.toString() !== amountWei)) {
      return { hash, kind, status: 'unrelated' };
    }
    const receipt = await this.provider.getTransactionReceipt(hash);
    if (!receipt) return { hash, kind, status: 'pending' };
    if (!(await this.canonical(receipt, await this.provider.getBlockNumber()))) return { hash, kind, status: 'confirming' };
    return { hash, kind, status: receipt.status === 0 ? 'failed' : 'mined_unverified' };
  }
  async validateHint(id:string,merchant:string,amountWei:string,expiresAt:number,hash:string,kind:'create'|'pay'){
    await this.verify();
    const tx=await this.provider.getTransaction(hash);
    if(!tx)return false; // Wallet propagation lag: never consume a slot for an unknown hash.
    const expected=invoiceInterface.encodeFunctionData(kind==='create'?'createInvoice':'payInvoice',kind==='create'?[id,merchant,amountWei,expiresAt]:[id]);
    if(tx.hash?.toLowerCase()!==hash||tx.chainId!==BigInt(this.chainId)||tx.to?.toLowerCase()!==this.contractAddress.toLowerCase()||
      tx.data.toLowerCase()!==expected.toLowerCase()||tx.value!==(kind==='create'?0n:BigInt(amountWei))||
      (kind==='create'&&getAddress(tx.from)!==merchant))throw new ApiError(422,'INVALID_TRANSACTION_HINT','Transaction does not match the configured invoice.');
    await this.verify();return true;
  }
  async absentForCleanup(id:string,expiresAt:number){
    await this.verify();const latest=await this.provider.getBlock('latest');
    if(!latest||latest.timestamp<=expiresAt)return false;
    for(const blockTag of ['latest','pending']){
      const [status]=invoiceInterface.decodeFunctionResult('getInvoiceStatus',await this.provider.call({to:this.contractAddress,data:invoiceInterface.encodeFunctionData('getInvoiceStatus',[id]),blockTag}));
      if(status!==0n)return false;
    }
    await this.verify();return true;
  }
}
