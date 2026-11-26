import type { InjectedWallet } from './connection.js';
export type WalletKind = 'qie' | 'metamask';
export const walletName = (kind: WalletKind) => kind === 'qie' ? 'QIE Wallet' : 'MetaMask';
export interface WalletHost {
  qie?: InjectedWallet;
  ethereum?: InjectedWallet;
  addEventListener(type: string, callback: EventListener): void;
  removeEventListener(type: string, callback: EventListener): void;
  dispatchEvent(event: Event): boolean;
}
export interface WalletChoice { kind: WalletKind; provider: InjectedWallet; source: 'EIP-6963' | 'window.qie' }
function isProvider(value: unknown): value is InjectedWallet {
  return !!value && typeof value === 'object' && 'request' in value && typeof value.request === 'function';
}
// Deliberately never use isMetaMask: QIE Wallet documents that it sets that flag too.
export class WalletRegistry {
  private readonly announced = new Map<InjectedWallet, WalletKind>();
  private readonly announce: EventListener = event => {
    const detail: unknown = (event as CustomEvent).detail;
    if (!detail || typeof detail !== 'object' || !('provider' in detail) || !('info' in detail) || !isProvider(detail.provider)) return;
    const info = detail.info;
    if (!info || typeof info !== 'object' || !('rdns' in info)) return;
    const kind = info.rdns === 'me.qiewallet' ? 'qie' : info.rdns === 'io.metamask' ? 'metamask' : null;
    if (!kind || (this.announced.has(detail.provider) && this.announced.get(detail.provider) !== kind)) return;
    if (this.announced.size >= 32 && !this.announced.has(detail.provider)) return;
    this.announced.set(detail.provider, kind); this.changed();
  };
  constructor(private readonly host: WalletHost, private readonly changed: () => void) {
    host.addEventListener('eip6963:announceProvider', this.announce);
  }
  discover() { this.host.dispatchEvent(new Event('eip6963:requestProvider')); this.changed(); }
  get(kind: WalletKind): WalletChoice | undefined {
    // A known QIE provider must never be selected through the MetaMask button.
    const qie = new Set([...this.announced].filter(([, k]) => k === 'qie').map(([p]) => p));
    if (isProvider(this.host.qie)) qie.add(this.host.qie);
    for (const [provider, brand] of this.announced) {
      if (brand === kind && (kind === 'qie' || !qie.has(provider))) return { kind, provider, source: 'EIP-6963' };
    }
    if (kind === 'qie' && isProvider(this.host.qie)) return { kind, provider: this.host.qie, source: 'window.qie' };
    return undefined;
  }
  dispose() { this.host.removeEventListener('eip6963:announceProvider', this.announce); this.announced.clear(); }
}
