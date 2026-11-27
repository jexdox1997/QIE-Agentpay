import { BrowserProvider, Interface, getAddress, keccak256, type Eip1193Provider, type InterfaceAbi } from 'ethers';
export class WalletError extends Error {}
export interface WalletConfig { chainId: 31337 | 1983 | 1990; contractAddress: string; runtimeHash: string; abi: InterfaceAbi; confirmations: number; experimentalLocalCompatibility?:boolean }
export interface Invoice { invoiceId: string; merchant: string; amountWei: string; expiresAt: number; chainId: number; contractAddress: string }
export async function checkedWallet(injected: Eip1193Provider, config: WalletConfig) {
  if (![31337, 1983, 1990].includes(config.chainId)) throw new WalletError('Unsupported chain.');
  if(config.chainId===1990&&(config.confirmations<3||config.experimentalLocalCompatibility===true||config.contractAddress.toLowerCase()==='0x68347f43aaad7c11fd4fc1b4226c0a166162c1f4'))throw new WalletError('Unsafe Mainnet configuration. Verified Mainnet deployment, three confirmations and disabled local compatibility required.');
  const chain: unknown = await injected.request({ method: 'eth_chainId' });
  if (typeof chain !== 'string' || !/^0x[0-9a-f]+$/i.test(chain) || BigInt(chain) !== BigInt(config.chainId)) {
    throw new WalletError(`Wrong wallet chain. Select chain ${config.chainId} before signing.`);
  }
  // Do not retain cached chain/balance results across local account or network changes.
  const provider = new BrowserProvider(injected, undefined, { cacheTimeout: -1 });
  try {
    if (keccak256(await provider.getCode(config.contractAddress)) !== config.runtimeHash) throw new WalletError('Contract bytecode verification failed.');
    return provider;
  } catch (error) { provider.destroy(); throw error; }
}
export async function buildAction(injected: Eip1193Provider, config: WalletConfig, invoice: Invoice, kind: 'create' | 'pay', selectedAddress?: string) {
  if (invoice.chainId !== config.chainId || getAddress(invoice.contractAddress) !== getAddress(config.contractAddress)) throw new WalletError('Deployment mismatch.');
  const provider = await checkedWallet(injected, config);
  if (selectedAddress) {
    const available: unknown = await injected.request({ method: 'eth_accounts' });
    if (!Array.isArray(available) || !available.some(value => typeof value === 'string' && value.toLowerCase() === selectedAddress.toLowerCase())) {
      throw new WalletError('Selected account is no longer authorized. Reconnect your wallet.');
    }
  }
  const signer = await provider.getSigner(selectedAddress);
  const abi = new Interface(config.abi);
  const statusData = await provider.call({ to: config.contractAddress, data: abi.encodeFunctionData('getInvoiceStatus', [invoice.invoiceId]) });
  const [status] = abi.decodeFunctionResult('getInvoiceStatus', statusData);
  const latest = await provider.getBlock('latest');
  if (!latest) throw new WalletError('Latest block unavailable.');
  if (kind === 'create') {
    if (getAddress(await signer.getAddress()) !== getAddress(invoice.merchant)) throw new WalletError('Only the merchant wallet can create this invoice.');
    if (status !== 0n || invoice.expiresAt <= latest.timestamp) throw new WalletError('Invoice already exists or preparation expired.');
    return { signer, tx: { from: await signer.getAddress(), to: config.contractAddress, chainId: config.chainId, value: 0n,
      data: abi.encodeFunctionData('createInvoice', [invoice.invoiceId, invoice.merchant, invoice.amountWei, invoice.expiresAt]) } };
  }
  if (status !== 1n) throw new WalletError('Invoice is missing, paid or expired. Refresh its status.');
  const [current] = abi.decodeFunctionResult('getInvoice', await provider.call({ to: config.contractAddress,
    data: abi.encodeFunctionData('getInvoice', [invoice.invoiceId]) }));
  if (getAddress(String(current.merchant)) !== getAddress(invoice.merchant) || String(current.amountWei) !== invoice.amountWei ||
    Number(current.expiresAt) !== invoice.expiresAt || latest.timestamp >= Number(current.expiresAt)) throw new WalletError('Invoice details changed or expired.');
  return { signer, tx: { from: await signer.getAddress(), to: config.contractAddress, chainId: config.chainId, value: BigInt(current.amountWei),
    data: abi.encodeFunctionData('payInvoice', [invoice.invoiceId]) } };
}
