import assert from 'node:assert/strict';
import { it } from 'node:test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { network } from 'hardhat';
import { InvoiceChain } from '../../api/src/invoices/chain.ts';
import { InvoiceService } from '../../api/src/invoices/service.ts';
import { InvoiceStore } from '../../api/src/invoices/store.ts';
import { buildAction } from '../../web/src/wallet.ts';
import { PaymentNotifier } from '../../bot/src/notifications.ts';

it('Phase 8 isolated chain-1990 invoice-to-payment: receipt proofs, exact settlement and restart-safe alerts',async()=>{
  const connection=await network.create('qieMainnetSimulation');
  const path=join(mkdtempSync(join(tmpdir(),'qie-phase8-')),'invoices.sqlite');
  let store=new InvoiceStore(path);
  try{
    const [merchant,customer]=await connection.ethers.getSigners();
    const contract=await connection.ethers.deployContract('QIEInvoicePayments');
    const deployment=await contract.deploymentTransaction()!.wait();
    const chain=new InvoiceChain(connection.ethers.provider,1990,await contract.getAddress(),deployment!.blockNumber,3);
    const wallet = (account: string) => ({ request: async ({method,params}: {method:string;params?:readonly unknown[] | object}) => {
      if (method === 'eth_accounts' || method === 'eth_requestAccounts') return [account];
      assert.notEqual(method, 'eth_sendRawTransaction');
      return connection.provider.request({method,params:params as unknown[]});
    } });
    let service=new InvoiceService(chain,store,'http://127.0.0.1:3000');
    const prepared=await service.prepare({merchant:merchant.address,amount:'0.000000000000001001',description:'Local integration',
      expiresAt:Math.floor(Date.now()/1000)+3600,notificationChatId:'123'},true);
    assert.equal((await service.read(prepared.invoiceId)).status,'prepared');
    assert.equal((await service.payment(prepared.invoiceId)).payable,false);
    assert.deepEqual((await service.claimNotifications()).notifications,[]);
    const proof=await merchant.signMessage(service.message(store.get(prepared.invoiceId)!));
    await service.authorize(prepared.invoiceId,{signature:proof});
    await assert.rejects(()=>contract.connect(customer).getFunction('createInvoice')(prepared.invoiceId,merchant.address,1001n,prepared.expiresAt));
    await assert.rejects(()=>buildAction(wallet(customer.address),service.config(),prepared,'create'),/Only the merchant/);
    const merchantAction=await buildAction(wallet(merchant.address),service.config(),prepared,'create');
    const create=await merchantAction.signer.sendTransaction(merchantAction.tx); const createReceipt=await create.wait(); await connection.provider.request({method:'hardhat_mine',params:['0x2']});
    await service.submit(prepared.invoiceId,{hash:create.hash,kind:'create'});
    assert.equal((await service.read(prepared.invoiceId)).status,'unpaid');
    const payment=await service.payment(prepared.invoiceId); assert.equal(payment.payable,true);
    assert.equal(payment.transaction!.value,'1001');
    await assert.rejects(()=>contract.connect(customer).getFunction('payInvoice')(prepared.invoiceId,{value:1000n}));
    assert.equal((await service.read(prepared.invoiceId)).status,'unpaid');
    const customerAction=await buildAction(wallet(customer.address),service.config(),prepared,'pay');
    assert.equal(customerAction.tx.value,1001n);
    const tx=await customerAction.signer.sendTransaction(customerAction.tx); await service.submit(prepared.invoiceId,{hash:tx.hash,kind:'pay'}); const paymentReceipt=await tx.wait(); await connection.provider.request({method:'hardhat_mine',params:['0x2']}); console.log(JSON.stringify({simulationChain:1990,deploymentGas:deployment!.gasUsed.toString(),createGas:createReceipt!.gasUsed.toString(),payGas:paymentReceipt!.gasUsed.toString()}));
    const paid=await service.read(prepared.invoiceId);
    assert.equal(paid.status,'paid'); assert.ok('payment' in paid && paid.payment?.transactionHash===tx.hash);
    assert.equal((await service.payment(prepared.invoiceId)).payable,false);
    await assert.rejects(()=>contract.connect(customer).getFunction('payInvoice')(prepared.invoiceId,{value:1001n}));
    await assert.rejects(()=>buildAction(wallet(customer.address),service.config(),prepared,'pay'),/paid or expired/);
    const original=chain.provider.getTransactionReceipt.bind(chain.provider);
    chain.provider.getTransactionReceipt=async()=>null;
    assert.deepEqual((await service.claimNotifications()).notifications,[]);
    chain.provider.getTransactionReceipt=original;
    await service.read(prepared.invoiceId);
    store.close(); store=new InvoiceStore(path); service=new InvoiceService(chain,store,'http://127.0.0.1:3000');
    const sent: string[]=[];
    const notifier=new PaymentNotifier({claimNotifications:owner=>service.claimNotifications(owner),beginNotification:(id,owner,lease)=>service.beginDelivery(id,owner,lease),notificationResult:async()=>{
      // Simulate a lost acknowledgement after Telegram accepted the message.
      throw new Error('Simulated acknowledgement failure');
    }},async(_chat,text)=>{sent.push(text);return{message_id:1};});
    await notifier.tick(); assert.equal(sent.length,1); assert.ok(sent[0]!.includes(tx.hash));assert.ok(sent[0]!.includes('QIE Mainnet (1990) - real QIE'));
    assert.deepEqual((await service.claimNotifications()).notifications,[]);
    const restartedNotifier=new PaymentNotifier({claimNotifications:owner=>service.claimNotifications(owner),beginNotification:(id,owner,lease)=>service.beginDelivery(id,owner,lease),notificationResult:async()=>({acknowledged:true as const})},async(_chat,text)=>{sent.push(text);return{message_id:2};});
    await restartedNotifier.tick(); assert.equal(sent.length,1);
    // Restart during the ambiguous sending window: do not issue a duplicate.
    store.close(); store=new InvoiceStore(path); service=new InvoiceService(chain,store,'http://127.0.0.1:3000');
    assert.deepEqual((await service.claimNotifications()).notifications,[]);
    const next=await service.prepare({merchant:merchant.address,amount:'1',description:'Expiry test',expiresAt:Math.floor(Date.now()/1000)+120},false);
    await (await merchant.sendTransaction(next.transaction)).wait(); await connection.provider.request({method:'hardhat_mine',params:['0x2']});
    await connection.provider.request({method:'evm_increaseTime',params:[3600]}); await connection.provider.request({method:'evm_mine'});
    assert.equal((await service.read(next.invoiceId)).status,'expired');
    assert.equal((await service.payment(next.invoiceId)).payable,false);
    await assert.rejects(()=>contract.connect(customer).getFunction('payInvoice')(next.invoiceId,{value:10n**18n}));
  }finally{store.close();await connection.close();}
});
