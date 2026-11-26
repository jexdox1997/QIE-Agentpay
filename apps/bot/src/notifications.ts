import type { ApiClient } from './api.js';
export class PaymentNotifier {
  private busy = false;
  constructor(private readonly api: Pick<ApiClient, 'claimNotifications' | 'ackNotification'>,
    private readonly send: (chatId: string, text: string) => Promise<unknown>) {}
  async tick() {
    if (this.busy) return;
    this.busy = true;
    try {
      const { notifications } = await this.api.claimNotifications();
      for (const item of notifications) {
        try { await this.send(item.chatId, item.text); await this.api.ackNotification(item.invoiceId); }
        catch { /* Ambiguous sends remain durably claimed, avoiding duplicate notifications. */ }
      }
    } finally { this.busy = false; }
  }
}
