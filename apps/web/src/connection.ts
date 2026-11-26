import { formatEther, getAddress, type Eip1193Provider } from 'ethers';
import { WalletError } from './wallet.js';

export interface InjectedWallet extends Eip1193Provider {
  on?(event: string, listener: (...args: unknown[]) => void): unknown;
  removeListener?(event: string, listener: (...args: unknown[]) => void): unknown;
}
export interface ConnectionState {
  accounts: string[]; address: string | null; chainId: string | null;
  balanceWei: string | null; balance: string | null; error: string | null;
  pending: boolean; authorizing: boolean;
}
export function walletFailure(stage: string, error: unknown): string {
  const code = error && typeof error === 'object' && 'code' in error ? error.code : undefined;
  const reason = code === 4001 || code === 'ACTION_REJECTED' ? 'Authorization was rejected. Click Connect wallet to try again.'
    : code === -32002 ? 'An authorization request is already pending in your wallet.'
    : code === 4100 ? 'This account is not authorized for the page. Click Connect wallet.'
    : code === 4900 || code === 4901 ? 'The wallet RPC is disconnected.'
    : code === -32601 || code === 4200 ? 'The wallet does not support this read request.'
    : code === 'WALLET_TIMEOUT' ? 'The wallet did not respond before the deadline.'
    : 'The wallet RPC request failed or returned invalid data.';
  return `${stage}: ${reason}`;
}
export async function walletRead(provider: Eip1193Provider, method: string, params: unknown[] = [], timeoutMs = 10000): Promise<unknown> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([provider.request({ method, params }), new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject({ code: 'WALLET_TIMEOUT' }), timeoutMs);
    })]);
  } finally { clearTimeout(timer); }
}
function accounts(value: unknown): string[] {
  if (!Array.isArray(value) || !value.every(v => typeof v === 'string' && /^0x[0-9a-fA-F]{40}$/.test(v))) throw new Error();
  return [...new Set(value.map(v => getAddress(v as string)))];
}
function quantity(value: unknown): bigint {
  if (typeof value !== 'string' || !/^0x[0-9a-fA-F]+$/.test(value)) throw new Error();
  return BigInt(value);
}

// Account authorization is independent of invoice loading and contract verification.
// Reads never request authorization, sign, switch networks, or send transactions.
export class WalletConnection {
  state: ConnectionState = { accounts: [], address: null, chainId: null, balanceWei: null, balance: null, error: null, pending: false, authorizing: false };
  private revision = 0;
  private disposed = false;
  private readonly changedAccounts = (...args: unknown[]) => {
    let preferred: string | undefined;
    try {
      const emitted = accounts(args[0]);
      // QIE Wallet signals site disconnection with an empty account event.
      if (emitted.length === 0) {
        this.revision++;
        this.publish({ accounts: [], address: null, chainId: null, balanceWei: null, balance: null, pending: false, error: null });
        return;
      }
      preferred = emitted[0];
    } catch { /* Re-read authorized accounts. */ }
    void this.load(false, preferred, true);
  };
  private readonly changedChain = () => { void this.load(false); };
  private readonly disconnected = () => {
    this.revision++;
    this.publish({ accounts: [], address: null, chainId: null, balanceWei: null, balance: null,
      pending: false, error: 'Wallet disconnected. Reconnect or reload the page.' });
  };
  constructor(readonly provider: InjectedWallet, private readonly changed: (state: ConnectionState) => void, private readonly timeoutMs = 10000) {
    provider.on?.('accountsChanged', this.changedAccounts);
    provider.on?.('chainChanged', this.changedChain);
    provider.on?.('disconnect', this.disconnected);
    provider.on?.('connect', this.changedChain);
  }
  private publish(update: Partial<ConnectionState>) {
    if (this.disposed) return;
    this.state = { ...this.state, ...update }; this.changed(this.state);
  }
  async connect() {
    if (this.state.authorizing) return;
    this.publish({ authorizing: true });
    try { await this.load(true); }
    finally { this.publish({ authorizing: false }); }
  }
  async refresh() { await this.load(false); }
  async select(address: string) {
    if (!this.state.accounts.includes(address)) throw new WalletError('Select an authorized account.');
    await this.load(false, address);
  }
  private async load(authorize: boolean, preferred?: string, clearAccount = false) {
    if (this.disposed) return;
    const revision = ++this.revision;
    const current = () => revision === this.revision && !this.disposed;
    let stage = authorize ? 'Wallet authorization' : 'Authorized account read';
    this.publish({ pending: true, error: null, balance: null, balanceWei: null, chainId: null,
      ...(clearAccount ? { accounts: [], address: null } : {}) });
    try {
      const available = accounts(await walletRead(this.provider, authorize ? 'eth_requestAccounts' : 'eth_accounts', [], authorize ? Math.max(this.timeoutMs, 120000) : this.timeoutMs));
      if (!current()) return;
      const selected = preferred ?? (authorize || clearAccount ? available[0] : this.state.address);
      const address = selected && available.includes(selected) ? selected : available[0] ?? null;
      this.publish({ accounts: available, address });
      if (!address) { this.publish({ pending: false }); return; }
      stage = 'Wallet chain read';
      const chain = quantity(await walletRead(this.provider, 'eth_chainId', [], this.timeoutMs));
      if (!current()) return;
      this.publish({ chainId: chain.toString() });
      stage = 'Wallet balance read';
      const balance = quantity(await walletRead(this.provider, 'eth_getBalance', [address, 'latest'], this.timeoutMs));
      if (balance >= 2n ** 256n) throw new Error();
      // Guard a chain/account change while requests were in flight, even without events.
      stage = 'Wallet state recheck';
      const finalChain = quantity(await walletRead(this.provider, 'eth_chainId', [], this.timeoutMs));
      const finalAccounts = accounts(await walletRead(this.provider, 'eth_accounts', [], this.timeoutMs));
      if (!current()) return;
      if (chain !== finalChain || !finalAccounts.includes(address)) {
        this.publish({ address: null, accounts: finalAccounts, chainId: finalChain.toString(), pending: false,
          error: 'Wallet account or chain changed during diagnostics. Refresh wallet diagnostics.' }); return;
      }
      this.publish({ balanceWei: balance.toString(), balance: formatEther(balance), pending: false });
    } catch (error) {
      if (current()) this.publish({ pending: false, error: walletFailure(stage, error) });
    }
  }
  dispose() {
    this.disposed = true; this.revision++;
    this.provider.removeListener?.('accountsChanged', this.changedAccounts);
    this.provider.removeListener?.('chainChanged', this.changedChain);
    this.provider.removeListener?.('disconnect', this.disconnected);
    this.provider.removeListener?.('connect', this.changedChain);
  }
}
