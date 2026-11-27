import { formatEther, getAddress } from 'ethers';
import { buildAction, checkedWallet, WalletError, type Invoice, type WalletConfig } from './wallet.js';
import { WalletConnection, walletFailure, type InjectedWallet } from './connection.js';
import { formatUnits } from 'ethers';
import { previewTransaction, estimatedRequest, FeeDiagnosticError, WalletGasEstimateError, compatibleEstimateFailure, type PreviewEstimate } from './transaction.js';
import { validateBackendEstimate } from './backend-estimate.js';
import type { TransactionEstimate } from '../../api/src/invoices/fee-estimate.js';
import { WalletRegistry, walletName, type WalletKind } from './providers.js';
import { requestConfiguredNetwork, networkSupportText } from './networks.js';
import { compareProviders } from './provider-diagnostics.js';
import { validateLocalCompatibility, type LocalEvidence } from './local-compatibility.js';
import { walletView } from './wallet-view.js';
import { inspectWalletFees } from './fee-diagnostics.js';
declare global { interface Window { ethereum?: InjectedWallet; qie?: InjectedWallet } }
const $ = (id: string) => document.getElementById(id)!;
const button = (id: string) => $(id) as HTMLButtonElement;
const feedback = (text: string) => { $('feedback').textContent = text; };
class PageError extends Error {}
type DisplayInvoice = Invoice & { status: string; description: string | null; amount: string; confirmed: boolean;
  notificationMessage?: string | null; transactions?: Array<{hash: string; kind: string; status: string}>;
  notificationAuthorization?:{available:boolean;authorized:boolean};
  creation?: { transactionHash: string; confirmations: number }; payment?: { transactionHash: string; confirmations: number } };
let config: WalletConfig | undefined;
let invoice: DisplayInvoice | undefined;
let connection: WalletConnection | undefined;
let registry: WalletRegistry;
let selectedWallet: WalletKind | undefined;
let requestedWallet: WalletKind | undefined;
let booted = false;
let appDisconnected=false;
let invoiceReady = false, contractReady = false, busy = false, diagnosticGeneration = 0;
let transactionGeneration = 0;
let notificationProgress:string|undefined;
function invalidateTransaction() { transactionGeneration++; $('tx-status').textContent = 'Preview is not current. Run the read-only gas and fee check for this account and invoice.'; }
const id = location.hash.slice(1).toLowerCase();
const hasInvoice = /^0x[0-9a-f]{64}$/.test(id);
const pendingKey = () => `qie-pending:${config!.chainId}:${config!.contractAddress}:${id}`;
async function api(path: string, body?: unknown) {
  const invoiceRead=body===undefined&&/^\/api\/invoices\/0x[0-9a-f]{64}(?:\/(?:status|payment))?$/.test(path);
  const response = await fetch(path, { ...(body === undefined ? {} : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }), signal: AbortSignal.timeout(invoiceRead?30000:20000), cache: 'no-store' });
  if (!response.ok){
    if(response.status>=500)throw new PageError('Invoice/API verification is temporarily unavailable. Refresh status before signing; the on-chain invoice has not been changed.');
    if(response.status===403)throw new PageError('Merchant signature authorization was rejected. Check the connected merchant and retry.');
    throw new PageError('API request failed. Check the invoice subscription and configuration.');
  }
  return response.json();
}
function renderActions() {
  const state = connection?.state;
  const view=walletView(selectedWallet,state,config?.chainId);
  for(const [id,entry] of [['connect-qie',view.qie],['connect',view.metamask]] as const){
    button(id).textContent=entry.label;
    button(id).className=entry.active?'wallet-connected':'secondary';
    button(id).setAttribute('aria-pressed',String(entry.active));
  }
  $('wallet-connection-indicator').textContent=view.indicator;
  $('wallet-preference').textContent=view.preference;
  button('wallet-disconnect').hidden=!view.connected;
  button('wallet-disconnect').disabled=busy||!!state?.authorizing||!view.connected;
  const ready = !!(config && invoiceReady && invoice && contractReady && state?.address && !state.error && !state.pending && !state.authorizing && state.chainId === String(config.chainId));
  const merchant = ready && getAddress(state!.address!) === getAddress(invoice!.merchant);
  const pending = config && hasInvoice ? sessionStorage.getItem(pendingKey()) : null;
  button('connect').disabled = busy || !!state?.authorizing;
  button('connect-qie').disabled = busy || !!state?.authorizing;
  button('discover-wallets').disabled = busy || !!state?.authorizing;
  button('wallet-network').disabled = busy || !!state?.authorizing || !connection || !config;
  button('wallet-refresh').disabled = busy || !connection || !!state?.pending || !!state?.authorizing;
  button('fee-rpc-inspect').disabled=busy||!connection||!config||!state?.address||!!state?.pending||!!state?.authorizing;
  ($('account-select') as HTMLSelectElement).disabled = busy || !!state?.pending || !!state?.authorizing || (state?.accounts.length ?? 0) < 2;
  button('create').disabled = busy || !ready || !merchant || invoice!.status !== 'prepared' || invoice!.expiresAt <= Math.floor(Date.now()/1000) || !!pending;
  button('pay').disabled = busy || !ready || !invoice!.confirmed || invoice!.status !== 'unpaid' || !!pending;
  button('authorize').disabled = busy || !ready || !merchant || !invoice!.notificationMessage || !!invoice?.notificationAuthorization?.authorized;
  const alerts=invoice?.notificationAuthorization;
  button('authorize').textContent=invoiceReady&&alerts?.authorized?'Telegram payment alerts enabled':'Optional: authorize Telegram payment alerts';
  $('notification-status').textContent=notificationProgress??(!invoiceReady?'Verify current invoice details before authorizing Telegram alerts.':
    alerts?.authorized?'Telegram payment alerts enabled':alerts?.available?'Telegram payment alerts are not enabled. The merchant must approve a message signature; no transaction fee is required.':
    alerts?'No Telegram subscription is associated with this invoice.':'Telegram authorization status unavailable. Refresh the updated API to verify it.');
  button('unlock').disabled = busy || !pending;
  button('transaction-preview').disabled = busy || !ready || !!pending || (invoice!.status !== 'prepared' && invoice!.status !== 'unpaid');
  ($('allow-backend-estimate') as HTMLInputElement).disabled = busy || selectedWallet !== 'qie' || config?.chainId!==31337;
  ($('local-qie-compatibility') as HTMLInputElement).disabled = busy || selectedWallet !== 'qie' || config?.chainId!==31337 || config.experimentalLocalCompatibility!==true || state?.chainId!=='31337';
  $('action-readiness').textContent = !hasInvoice ? 'Open a full invoice link to enable creation or payment.'
    : !invoiceReady ? 'Invoice details must be verified before signing.'
    : !state?.address ? 'Authorize a wallet account before signing.'
    : pending ? 'A submitted transaction is locked pending verification.'
    : !ready ? 'Signing is disabled until the wallet chain, diagnostics and contract checks pass.'
    : invoice!.status === 'prepared' && !merchant ? 'Connected account differs from the invoice merchant. Select the merchant account to enable creation.'
    : invoice!.status === 'prepared' && invoice!.expiresAt <= Math.floor(Date.now()/1000) ? 'This preparation has expired.'
    : invoice!.status === 'prepared' ? 'Merchant account matches. Creation requires an explicit button click and wallet approval.'
    : invoice!.status === 'unpaid' && invoice!.confirmed ? 'Confirmed unpaid invoice. Payment requires an explicit button click and wallet approval.'
    : 'This invoice is already paid or expired; payment is disabled.';
}
function renderWallet() {
  $('fee-rpc-report').textContent='';
  ($('allow-backend-estimate') as HTMLInputElement).checked = false;
  ($('local-qie-compatibility') as HTMLInputElement).checked = false;
  invalidateTransaction();
  diagnosticGeneration++; contractReady = false;
  const state = connection!.state;
  $('wallet-network-support').textContent = selectedWallet ? networkSupportText(selectedWallet, state.chainId, config?.chainId) : '';
  $('account').textContent = state.address ?? (state.authorizing ? 'Awaiting wallet authorization...' : 'No authorized wallet account');
  $('wallet-address').textContent = state.address ?? 'Not connected';
  $('wallet-chain').textContent = state.chainId ?? 'Unavailable';
  $('wallet-balance').textContent = state.balance === null ? 'Unavailable (not assumed to be zero)' : `${state.balance} native units (${state.balanceWei} wei)`;
  $('wallet-status').textContent = state.error ?? (state.authorizing ? 'Approve or reject the pending request in your wallet.' : state.pending ? 'Reading wallet diagnostics...' : state.address ? 'Account authorized. Wallet diagnostics are read-only.' : 'Click Connect wallet to authorize an account.');
  $('account-select').replaceChildren(...state.accounts.map(address => {
    const option = document.createElement('option'); option.value = address; option.textContent = address; return option;
  }));
  if (state.address) ($('account-select') as HTMLSelectElement).value = state.address;
  ($('account-select') as HTMLSelectElement).disabled = busy || state.pending || state.authorizing || state.accounts.length < 2;
  $('api-balance').textContent = 'Not checked for the current wallet state';
  $('balance-comparison').textContent = '';
  $('wallet-readiness').textContent = state.pending || state.authorizing ? 'Wallet verification pending.' : 'Signing not ready.';
  renderActions();
  if (!state.pending && !state.authorizing) void diagnoseWallet();
}
async function diagnoseWallet() {
  const generation = ++diagnosticGeneration, state = connection?.state;
  const current = () => generation === diagnosticGeneration;
  if (selectedWallet) $('wallet-network-support').textContent = networkSupportText(selectedWallet, state?.chainId ?? null, config?.chainId);
  if (!state?.address) { $('wallet-readiness').textContent = 'Connect a wallet to check signing readiness.'; return; }
  if (!config) { $('wallet-readiness').textContent = 'Wallet account is authorized; API configuration is unavailable. Refresh status to retry.'; return; }
  if (state.chainId !== String(config.chainId)) {
    $('wallet-readiness').textContent = `Wrong wallet chain: ${state.chainId ?? 'unavailable'}. Select chain ${config.chainId} in your wallet. No network change was requested.`; return;
  }
  $('wallet-readiness').textContent = 'Checking configured contract bytecode...';
  const contractCheck = async () => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([(async () => { const provider = await checkedWallet(connection!.provider, config!); provider.destroy(); })(),
        new Promise<never>((_, reject) => { timer = setTimeout(() => reject({code:'WALLET_TIMEOUT'}),10000); })]);
      if (!current()) return;
      contractReady = true;
      $('wallet-readiness').textContent = state.error ? 'Contract verified; resolve the wallet diagnostic error before signing.' : hasInvoice ? 'Wallet chain and contract bytecode verified.' : 'Wallet chain and contract verified. Open a full invoice link to enable merchant creation or payment.';
    } catch (error) {
      if (!current()) return;
      $('wallet-readiness').textContent = error instanceof WalletError ? error.message : walletFailure('Contract verification', error);
    } finally { clearTimeout(timer); if(current()) renderActions(); }
  };
  const comparison = async () => {
    try {
      const result = await api(`/api/wallet/${state.address}/balance`);
      if (!current()) return;
      if (result.chainId !== config!.chainId || getAddress(result.address) !== state.address || typeof result.balanceWei !== 'string' || !/^(0|[1-9][0-9]{0,77})$/.test(result.balanceWei) || BigInt(result.balanceWei) >= 2n**256n) throw new PageError('Invalid balance response.');
      $('api-balance').textContent = `${formatEther(BigInt(result.balanceWei))} native units (${result.balanceWei} wei), chain ${result.chainId}`;
      $('balance-comparison').textContent = state.balanceWei === null ? 'Wallet balance read unavailable; no balance comparison was made.' : state.balanceWei === result.balanceWei ? 'Wallet RPC and API RPC balances agree. If the wallet popup shows another value for this same account and chain, its display may be stale.' : 'Wallet RPC and API RPC balances differ. A cached response or different RPC instance is possible even with the same chain ID. No wallet settings were changed.';
    } catch {
      if(current()) $('api-balance').textContent = 'API comparison unavailable; the wallet-reported balance above is unchanged.';
    }
  };
  await Promise.allSettled([contractCheck(), comparison()]);
}
async function loadConfig() {
  invalidateTransaction();
  config = undefined; contractReady = false; diagnosticGeneration++; renderActions();
  try {
    const value = await api('/api/invoice-config');
    if (![31337,1983,1990].includes(value.chainId) || !/^0x[0-9a-fA-F]{40}$/.test(value.contractAddress) || !/^0x[0-9a-fA-F]{64}$/.test(value.runtimeHash) || !Array.isArray(value.abi)) throw new PageError('Invalid API configuration.');
    config = value;
    $('network').textContent = `${config!.chainId === 31337 ? 'Hardhat Local' : config!.chainId===1990?'QIE Mainnet - REAL QIE':'QIE Testnet'} - chain ${config!.chainId}`;
    if(config!.chainId===1990){const notice=document.querySelector('.intro .notice');if(notice)notice.textContent=networkSupportText('metamask',null,1990);}
    $('contract').textContent = config!.contractAddress;
  } catch { $('wallet-readiness').textContent = 'API configuration unavailable. Wallet authorization and diagnostics still work.'; }
}
async function refreshInvoice() {
  invalidateTransaction();
  invoiceReady = false; renderActions();
  if (!hasInvoice) { $('state').textContent = 'No invoice selected. Open the full /wallet/#0x... link from Telegram.'; return; }
  if (!config) return;
  try {
    const value: DisplayInvoice = await api(`/api/invoices/${id}`);
    if (value.invoiceId !== id || value.chainId !== config.chainId || getAddress(value.contractAddress) !== getAddress(config.contractAddress)) throw new PageError('Invoice deployment mismatch.');
    if(value.notificationAuthorization&&(typeof value.notificationAuthorization.available!=='boolean'||typeof value.notificationAuthorization.authorized!=='boolean'||value.notificationAuthorization.authorized&&!value.notificationAuthorization.available))throw new PageError('Invalid Telegram authorization status.');
    invoice = value; invoiceReady = true;
    $('invoice-id').textContent = id; $('merchant').textContent = invoice.merchant;
    $('amount').textContent = `${invoice.amount} QIE`; $('description').textContent = invoice.description ?? 'No local description';
    $('expiry').textContent = new Date(invoice.expiresAt * 1000).toLocaleString();
    $('state').textContent = invoice.status === 'prepared' ? 'Prepared - awaiting merchant signature and confirmation' : `${invoice.status} - verified on chain`;
    $('proof').textContent = invoice.payment ? `Payment: ${invoice.payment.transactionHash}\nVerified confirmations: ${invoice.payment.confirmations}` : invoice.creation ? `Creation: ${invoice.creation.transactionHash}\nVerified confirmations: ${invoice.creation.confirmations}` : 'No confirmed creation or payment.';
    const pending = sessionStorage.getItem(pendingKey());
    if (pending && (pending === invoice.creation?.transactionHash || pending === invoice.payment?.transactionHash || invoice.transactions?.some(tx => tx.hash === pending && tx.status === 'failed'))) sessionStorage.removeItem(pendingKey());
    $('attempts').textContent = invoice.transactions?.map(tx => `${tx.kind}: ${tx.status}\n${tx.hash}`).join('\n') ?? '';
    $('pending').textContent = sessionStorage.getItem(pendingKey()) ? `Submitted transaction (not confirmed): ${sessionStorage.getItem(pendingKey())}` : '';
  } catch {
    $('state').textContent = 'Invoice verification unavailable. Refresh status to retry; wallet authorization and the on-chain invoice are unchanged.';
    $('proof').textContent='Current invoice verification unavailable. Signing is disabled until a fresh verified read succeeds.';
  }
  renderActions();
}
function wallet() { if (!connection) throw new WalletError('No injected wallet found. Open this page in your wallet-enabled desktop browser.'); return connection; }
function showDiscovery() {
  $('wallet-detection').textContent = `QIE Wallet: ${registry.get('qie') ? 'detected' : 'not detected'}. MetaMask: ${registry.get('metamask') ? 'detected' : 'not identified by EIP-6963'}.`;
  if (booted && !appDisconnected && !connection && !busy) {
    const kind = requestedWallet ? registry.get(requestedWallet) ? requestedWallet : undefined : registry.get('qie') ? 'qie' : registry.get('metamask') ? 'metamask' : undefined;
    if (kind) void selectWallet(kind, false);
  }
}
async function selectWallet(kind: WalletKind, authorize: boolean) {
  $('fee-rpc-report').textContent='';
  if(authorize)appDisconnected=false;
  ($('allow-backend-estimate') as HTMLInputElement).checked = false;
  requestedWallet = kind;
  const choice = registry.get(kind);
  if (!choice) {
    connection?.dispose(); connection = undefined; selectedWallet = undefined;
    diagnosticGeneration++; contractReady = false; invalidateTransaction();
    $('selected-wallet').textContent = 'None'; $('account').textContent = 'No authorized wallet account';
    $('wallet-address').textContent = 'Not connected'; $('wallet-chain').textContent = 'Unavailable';
    $('wallet-balance').textContent = 'Unavailable (not assumed to be zero)'; $('api-balance').textContent = 'Not checked';
    $('balance-comparison').textContent = ''; $('account-select').replaceChildren();
    $('wallet-readiness').textContent = 'Choose an available wallet before signing.';
    $('wallet-network-support').textContent = '';
    $('tx-payload').textContent = ''; $('tx-wallet').textContent = ''; $('tx-api').textContent = '';
    const text = `${walletName(kind)} was not detected. Install/enable that extension and refresh detection. No other wallet was substituted.`;
    feedback(text); $('wallet-status').textContent = text; renderActions();
    return;
  }
  if (connection?.provider !== choice.provider || selectedWallet !== kind) {
    connection?.dispose(); connection = undefined;
    diagnosticGeneration++; contractReady = false; invalidateTransaction();
    $('tx-payload').textContent = ''; $('tx-wallet').textContent = ''; $('tx-api').textContent = '';
    selectedWallet = kind;
    $('selected-wallet').textContent = `${walletName(kind)} (${choice.source})`;
    const next = new WalletConnection(choice.provider, () => { if (connection === next) renderWallet(); });
    connection = next;
  }
  if (authorize) await connection.connect(); else await connection.refresh();
}
function quoteSummary(quote: TransactionEstimate) {
  return `Gas estimate: ${quote.gasEstimate}\nGas limit (20% buffer): ${quote.gasLimit}\nFee mode: ${quote.feeMode}\nBase fee: ${quote.baseFeePerGas ?? 'not advertised'} wei/gas\nFee ceiling: ${formatUnits(BigInt(quote.transaction.maxFeePerGas ?? quote.transaction.gasPrice!), 'gwei')} gwei/gas\nEstimated fee: ${formatEther(BigInt(quote.estimatedFeeWei))} native units\nMaximum buffered fee: ${formatEther(BigInt(quote.maximumFeeWei))} native units\nTotal required including value: ${formatEther(BigInt(quote.requiredWei))} native units\nLatest balance: ${formatEther(BigInt(quote.balanceWei))}\nPending balance: ${formatEther(BigInt(quote.pendingBalanceWei))}\nSufficient funds: ${quote.sufficient ? 'YES' : 'NO'}\nBlock: ${quote.blockNumber}\neth_feeHistory: ${quote.feeHistorySupported ? 'supported' : 'unavailable'}\n${quote.warnings.join('\n')}`;
}
async function diagnoseTransaction(kind: 'create' | 'pay'): Promise<PreviewEstimate> {
  if (!config || !invoiceReady || !invoice || !contractReady || !wallet().state.address || wallet().state.error) throw new WalletError('Invoice and connected wallet must be verified before estimation.');
  const address = wallet().state.address!, version = transactionGeneration;
  const current = () => version === transactionGeneration && address === wallet().state.address && wallet().state.chainId === String(config!.chainId);
  $('tx-status').textContent = 'Reading estimates only. No wallet transaction or signature request is made.';
  $('tx-payload').textContent = ''; $('tx-wallet').textContent = 'Checking wallet RPC...'; $('tx-api').textContent = 'Checking API RPC...';
  let quote: PreviewEstimate | undefined;
  let walletError: unknown;
  const walletCheck = async () => {
    try {
      const result = await previewTransaction(wallet().provider, config!, invoice!, kind, address, selectedWallet);
      if (!current()) return;
      quote = result; $('tx-wallet').textContent = quoteSummary(result)+`\n${result.estimationAttempts.join('\n')}`;
      $('tx-payload').textContent = JSON.stringify(result.transaction, null, 2);
    } catch (error) {
      if (!current()) return;
      walletError = error;
      $('tx-wallet').textContent = (error instanceof FeeDiagnosticError || error instanceof WalletError ? error.message : walletFailure('Wallet transaction estimation', error)) +
        (error instanceof WalletGasEstimateError ? `\n${error.attempts.join('\n')}` : '');
    }
  };
  let apiQuote: TransactionEstimate | undefined;
  const apiCheck = async () => {
    try {
      const response = await fetch(`/api/invoices/${id}/estimate`, { method:'POST', headers:{'content-type':'application/json'},
        body:JSON.stringify({kind,from:address}), cache:'no-store', signal:AbortSignal.timeout(30000) });
      if (!response.ok) throw new PageError('API estimate unavailable. Restart the updated local API if this endpoint returns 404.');
      const result = await response.json() as TransactionEstimate;
      if (!current()) return;
      $('tx-api').textContent = quoteSummary(result); apiQuote = result;
    } catch { if(current()) $('tx-api').textContent = 'API estimate unavailable. Check or restart only the API; do not reset Hardhat or redeploy.'; }
  };
  await Promise.allSettled([walletCheck(), apiCheck()]);
  if (!current()) throw new WalletError('Account, chain or invoice changed during estimation. Run the preview again.');
  if (quote?.estimationSource === 'wallet-compatible-minimal') {
    if (!apiQuote || JSON.stringify(estimatedRequest(apiQuote),(_,value)=>typeof value==='bigint'?value.toString():value) !== JSON.stringify(estimatedRequest(quote),(_,value)=>typeof value==='bigint'?value.toString():value)) {
      $('tx-status').textContent = 'QIE accepted a minimal estimate format, but a matching full API simulation is required. Signing is stopped.';
      throw new WalletError('Minimal wallet estimate requires a matching full backend envelope. Refresh the API and preview again.');
    }
    try { quote = await validateBackendEstimate(wallet().provider,config!,invoice!,kind,address,apiQuote,'wallet-compatible-minimal',quote.estimationAttempts); }
    catch(error){$('tx-status').textContent='Full-envelope validation failed after minimal wallet estimation. No transaction requested.';throw error;}
  }
  if (!quote && selectedWallet==='qie' && config.chainId===31337 && ($('local-qie-compatibility') as HTMLInputElement).checked &&
      walletError instanceof FeeDiagnosticError && walletError.stage==='eth_estimateGas' && walletError.reason==='rpc') {
    const evidence=await api(`/api/invoices/${id}/local-compatibility`,{kind,from:address}) as LocalEvidence;
    quote=await validateLocalCompatibility(wallet().provider,config,invoice,kind,address,selectedWallet,true,evidence);
    apiQuote=evidence.quote;
    $('tx-api').textContent=quoteSummary(evidence.quote);
    $('tx-wallet').textContent='Wallet gas estimation still failed. Fresh full/minimal/complete wallet simulations and matching anchored evidence passed. No wallet gas estimate is claimed.';
  }
  if (!quote && config.chainId===31337 && selectedWallet === 'qie' && walletError instanceof WalletGasEstimateError && compatibleEstimateFailure(walletError) && apiQuote) {
    if (!($('allow-backend-estimate') as HTMLInputElement).checked) {
      $('tx-status').textContent = 'Wallet gas estimation unavailable. Backend quote is available but NOT selected. Enable the explicit fallback checkbox and preview again to validate it.';
      throw new WalletError('Backend estimation requires explicit opt-in and independent wallet validation. No transaction requested.');
    }
    try { quote = await validateBackendEstimate(wallet().provider,config!,invoice!,kind,address,apiQuote,'backend-fallback',walletError.attempts); }
    catch(error){$('tx-status').textContent='Backend fallback rejected by independent wallet validation. No transaction requested.';throw error;}
  }
  if (!current()) throw new WalletError('Wallet state changed while validating the estimate. Preview again.');
  if (!quote) { $('tx-status').textContent = 'Wallet transaction validation or estimation failed. No transaction was requested.'; throw new WalletError('Read-only estimation failed. See the wallet transaction diagnostic.'); }
  $('tx-payload').textContent = JSON.stringify(quote.transaction,null,2);
  if (apiQuote && (apiQuote.transaction.from.toLowerCase() !== quote.transaction.from.toLowerCase() || apiQuote.transaction.to.toLowerCase() !== quote.transaction.to.toLowerCase() ||
    apiQuote.transaction.data !== quote.transaction.data || apiQuote.transaction.value !== quote.transaction.value || apiQuote.transaction.chainId !== quote.transaction.chainId)) {
    throw new WalletError('Wallet and API transaction intent differ. Signing is stopped.');
  }
  const agrees = apiQuote && apiQuote.balanceWei === quote.balanceWei && apiQuote.pendingBalanceWei === quote.pendingBalanceWei && apiQuote.gasEstimate === quote.gasEstimate &&
    apiQuote.maximumFeeWei === quote.maximumFeeWei && apiQuote.transaction.type === quote.transaction.type;
  const source = quote.estimationSource === 'experimental-local' ? 'EXPERIMENTAL LOCAL QIE COMPATIBILITY (31337, explicit opt-in): highest backend estimate with 20% buffer; matching anchored state and fresh wallet/backend simulations passed. Wallet approval is required.'
    : quote.estimationSource === 'backend-fallback' ? 'BACKEND FALLBACK (explicit opt-in): backend gas estimate; independent wallet checks and eth_call passed. Wallet approval is still required.'
    : quote.estimationSource === 'wallet-compatible-minimal' ? 'WALLET COMPATIBLE MINIMAL estimate: full backend envelope and independent wallet eth_call also validated.' : 'WALLET gas estimate.';
  const comparison = quote.estimationSource === 'backend-fallback'||quote.estimationSource === 'experimental-local' ? 'No wallet gas estimate is claimed; independent wallet state, balance, fee and execution checks passed.'
    : apiQuote ? agrees ? 'Wallet and API balances/gas/fee estimates agree.' : 'Wallet and API estimates differ; compare the two panels and block heights.' : 'API comparison was unavailable.';
  $('tx-status').textContent = `${source} Unsigned wallet request validated. ${comparison} No transaction has been requested. Fees can change; a user-initiated send re-estimates.`;
  return quote;
}
async function run(action: () => Promise<void>) {
  if (busy) return;
  busy = true; renderActions();
  try { await action(); }
  catch (error) { feedback(error instanceof WalletError || error instanceof PageError || error instanceof FeeDiagnosticError ? error.message : walletFailure('Wallet action', error)); }
  finally { busy = false; renderActions(); }
}
$('connect-qie').addEventListener('click', async () => { await run(async () => { registry.discover(); await selectWallet('qie', true); }); });
$('connect').addEventListener('click', async () => { await run(async () => { registry.discover(); await selectWallet('metamask', true); }); });
$('wallet-disconnect').addEventListener('click',()=>{
  if(busy)return;
  appDisconnected=true;connection?.dispose();connection=undefined;selectedWallet=undefined;requestedWallet=undefined;
  diagnosticGeneration++;contractReady=false;invalidateTransaction();
  $('selected-wallet').textContent='None';$('account').textContent='No authorized wallet account';
  $('wallet-address').textContent='Not connected';$('wallet-chain').textContent='Unavailable';
  $('wallet-balance').textContent='Unavailable (not assumed to be zero)';$('api-balance').textContent='Not checked';
  $('balance-comparison').textContent='';$('account-select').replaceChildren();
  $('wallet-network-support').textContent='';$('wallet-readiness').textContent='Connect a wallet to check signing readiness.';
  for(const id of ['tx-payload','tx-wallet','tx-api','provider-report','fee-rpc-report'])$(id).textContent='';
  ($('allow-backend-estimate') as HTMLInputElement).checked=false;($('local-qie-compatibility') as HTMLInputElement).checked=false;
  const message='Disconnected from this app. Extension permissions remain unchanged. Connect again to resume.';
  $('wallet-status').textContent=message;feedback(message);renderActions();
});
$('discover-wallets').addEventListener('click', () => registry.discover());
$('fee-rpc-inspect').addEventListener('click',async()=>{await run(async()=>{
  if(!connection||!config||!selectedWallet)throw new WalletError('Connect a wallet before inspecting its fee RPCs.');
  const provider=connection.provider,version=transactionGeneration,name=walletName(selectedWallet);
  $('fee-rpc-report').textContent='Reading selected wallet fee RPCs only...';
  const report=await inspectWalletFees({request:(method,params)=>provider.request({method,params})},config.chainId);
  if(version!==transactionGeneration||provider!==connection?.provider)return;
  $('fee-rpc-report').textContent=JSON.stringify({provider:name,...report},null,2);
});});
$('wallet-network').addEventListener('click', async () => { await run(async () => {
  if (!config || !selectedWallet) throw new WalletError('Select a wallet and load the invoice configuration first.');
  await requestConfiguredNetwork(wallet().provider, selectedWallet, config.chainId);
  await wallet().refresh(); feedback('The selected wallet reports the configured chain. No transaction was requested.');
}); });
$('wallet-refresh').addEventListener('click', async () => { await run(async () => { await wallet().refresh(); }); });
$('account-select').addEventListener('change', async () => { await run(async () => { await wallet().select(($('account-select') as HTMLSelectElement).value); }); });
$('transaction-preview').addEventListener('click', async () => { await run(async () => {
  await refreshInvoice(); await diagnoseTransaction(invoice?.status === 'prepared' ? 'create' : 'pay');
}); });
$('allow-backend-estimate').addEventListener('change', invalidateTransaction);
$('local-qie-compatibility').addEventListener('change', invalidateTransaction);
for (const kind of ['create', 'pay'] as const) $(kind).addEventListener('click', async () => { await run(async () => {
  await refreshInvoice();
  if (!invoiceReady || !config || !invoice || !contractReady || wallet().state.error || wallet().state.chainId !== String(config.chainId)) throw new WalletError('Invoice or wallet is not ready. Refresh wallet diagnostics and invoice status.');
  if (sessionStorage.getItem(pendingKey())) throw new WalletError('Invoice has a submitted transaction. Inspect its outcome before retrying.');
  const quote = await diagnoseTransaction(kind);
  if (!quote.sufficient) throw new WalletError('RPC balances do not cover value plus the buffered maximum fee. No transaction requested.');
  const version = transactionGeneration;
  const { signer, tx } = await buildAction(wallet().provider, config, invoice, kind, wallet().state.address ?? undefined);
  if (tx.data !== quote.transaction.data || tx.from.toLowerCase() !== quote.transaction.from.toLowerCase() || tx.value !== BigInt(quote.transaction.value)) throw new WalletError('Transaction changed after estimation. Preview again.');
  const verified = await checkedWallet(wallet().provider, config); verified.destroy();
  if (version !== transactionGeneration) throw new WalletError('Wallet state changed before submission. Preview again.');
  const transaction = await signer.sendTransaction(estimatedRequest(quote));
  sessionStorage.setItem(pendingKey(), transaction.hash);
  feedback(`Submitted ${transaction.hash}. Awaiting receipt verification; this is not confirmed payment.`);
  await api(`/api/invoices/${id}/transactions`, { hash: transaction.hash, kind });
  try { await transaction.wait(config.confirmations, 120000); } catch { /* Retain pending lock. */ }
  await refreshInvoice();
  feedback(invoice.payment ? 'Payment receipt and event verified by the backend.' : 'Refresh to inspect verified creation or payment status.');
}); });
$('authorize').addEventListener('click', async () => { await run(async () => {
  const progress=(text:string)=>{notificationProgress=text;renderActions();};
  let saved=false,submitted=false;
  let authorizationStage:'invoice'|'wallet'|'signature'='invoice';
  try{
    progress('Verifying current invoice details before requesting a message signature...');
    await refreshInvoice();
    if (!invoiceReady || !invoice || !config) throw new WalletError('Invoice verification is unavailable. Refresh status and retry authorization. No signature was requested.');
    if(invoice.notificationAuthorization?.authorized){notificationProgress=undefined;feedback('Telegram payment alerts enabled. No new signature is needed.');return;}
    const message = invoice.notificationMessage;
    const prefix = `QIE AgentPay: authorize verified payment notifications to the Telegram conversation that prepared this invoice.\nChain: ${config.chainId}\nContract: ${config.contractAddress}\nInvoice: ${id}\nSubscription: `;
    if (!message || !message.startsWith(prefix) || !/^[0-9a-f]{64}$/.test(message.slice(prefix.length))) throw new WalletError('No valid Telegram subscription authorization is available for this invoice.');
    const injected=wallet().provider,version=transactionGeneration;
    authorizationStage='wallet';progress('Verifying merchant wallet, chain and deployed contract before requesting a signature...');
    const provider = await checkedWallet(injected, config);
    try{
      const signer = await provider.getSigner(wallet().state.address ?? undefined);
      if (getAddress(await signer.getAddress()) !== getAddress(invoice.merchant)) throw new WalletError('Only the merchant can authorize notifications.');
      authorizationStage='signature';progress(`Waiting for ${walletName(selectedWallet!)} message signature approval. No blockchain transaction or gas fee is required.`);
      const signature=await signer.signMessage(message);
      if(version!==transactionGeneration||injected!==connection?.provider)throw new WalletError('Wallet state changed during authorization. Nothing was submitted; refresh and retry.');
      progress('Verifying merchant signature and saving Telegram authorization...');
      submitted=true;
      const result=await api(`/api/invoices/${id}/authorize-notifications`, {signature});
      if(result.authorized!==true)throw new WalletError('Telegram authorization was not verified by the API.');
      saved=true;progress('Merchant signature verified. Refreshing saved Telegram authorization status...');
      await refreshInvoice();
      if(!invoiceReady||!invoice.notificationAuthorization?.authorized){progress('Authorization saved, but current status verification is unavailable. Refresh status to confirm; do not sign again.');return;}
      notificationProgress=undefined;feedback('Telegram payment alerts enabled.');
    }finally{provider.destroy();}
  }catch(error){
    const text=saved?'Authorization was saved, but verification is unavailable. Refresh status; do not sign again.':
      submitted?'Authorization request outcome is unverified. Refresh status before signing again.':
      error instanceof WalletError||error instanceof PageError?error.message:authorizationStage==='wallet'?'Wallet verification failed. Check the selected wallet RPC and chain, then retry. No message signature was requested.':'Telegram authorization failed or the message signature was rejected. Alerts were not enabled by this attempt.';
    progress(text);feedback(text);
  }
}); });
$('refresh').addEventListener('click', async () => { await run(async () => { notificationProgress=undefined;await loadConfig(); await refreshInvoice(); await connection?.refresh(); feedback(invoiceReady?'Read-only status refreshed.':'Invoice verification is still unavailable; signing remains disabled.'); }); });
$('unlock').addEventListener('click', () => {
  if (config && confirm('Only clear this lock after checking that the submitted transaction failed or was dropped. Duplicate sends may cost gas.')) { sessionStorage.removeItem(pendingKey()); void run(refreshInvoice); }
});
async function init() {
  registry = new WalletRegistry(window, showDiscovery);
  registry.discover();
  const initial = registry.get('qie') ? 'qie' : registry.get('metamask') ? 'metamask' : undefined;
  const restore = initial ? selectWallet(initial, false) : undefined; // eth_accounts only; no permission popup.
  if (!initial) $('wallet-status').textContent = 'No identified wallet provider. Use Connect QIE Wallet or Connect MetaMask; unidentified window.ethereum is not treated as either wallet.';
  await loadConfig(); await refreshInvoice(); await restore;
  await diagnoseWallet(); renderActions(); booted = true;
}
window.addEventListener('pagehide', () => { diagnosticGeneration++; connection?.dispose(); registry?.dispose(); });
export const initialized = init();
void initialized.catch(() => feedback('Interface initialization failed. Reload and inspect the read-only diagnostic panel.'));

// Independent evidence collection: never changes the selected provider or fallback consent.
$('provider-probe').addEventListener('click', () => { void run(async () => {
  if (!config || !invoice || !connection?.state.address) throw new WalletError('Connect an account and open an invoice first.');
  const from = connection.state.address;
  const kind = invoice.status === 'prepared' ? 'create' : 'pay';
  const action = await buildAction(wallet().provider, config, invoice, kind, from);
  try {
    $('provider-report').textContent = 'Running read-only comparison; each RPC request has a 10-second timeout.';
    const result = await api(`/api/invoices/${id}/provider-diagnostics`, {kind,from});
    const tx = result.quote.transaction;
    if (tx.from.toLowerCase() !== from.toLowerCase() || tx.to.toLowerCase() !== action.tx.to.toLowerCase() || tx.data.toLowerCase() !== action.tx.data.toLowerCase() || BigInt(tx.value) !== action.tx.value || BigInt(tx.chainId) !== BigInt(config.chainId)) throw new WalletError('Backend diagnostic intent mismatch.');
    const choice = registry.get('qie');
    const comparison = await compareProviders(tx, result.anchor, choice?.source === 'EIP-6963' ? choice.provider : undefined, window.qie);
    $('provider-report').textContent = JSON.stringify({transaction:tx,anchor:result.anchor,backend:result.backend,...comparison},null,2);
  } catch (error) {
    $('provider-report').textContent = 'Comparison could not finish. Check the action feedback below; restart the API if the diagnostic endpoint is unavailable. No result authorizes signing or fallback.';
    throw error;
  } finally { action.signer.provider.destroy(); }
}); });
