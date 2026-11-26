import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PaymentNotifier } from '../src/notifications.js';
test('one claimed payment sends once; overlapping ticks do not duplicate it', async () => {
  let claims=0; let sends=0; let acks=0;
  const notifier=new PaymentNotifier({claimNotifications:async()=>({notifications:++claims===1 ? [{invoiceId:'id',chatId:'1',text:'Verified payment'}] : []}),
    ackNotification:async()=>{acks++; return {acknowledged:true as const};}},async()=>{sends++;});
  await Promise.all([notifier.tick(),notifier.tick()]); await notifier.tick();
  assert.equal(sends,1); assert.equal(acks,1);
});
test('ambiguous Telegram failure is not acknowledged or retried locally', async () => {
  let claims=0; let sends=0; let acks=0;
  const notifier=new PaymentNotifier({claimNotifications:async()=>({notifications:++claims===1 ? [{invoiceId:'id',chatId:'1',text:'Verified payment'}] : []}),
    ackNotification:async()=>{acks++;return {acknowledged:true as const};}},async()=>{sends++;throw new Error('credential-bearing error withheld');});
  await notifier.tick(); await notifier.tick(); assert.equal(sends,1); assert.equal(acks,0);
});
