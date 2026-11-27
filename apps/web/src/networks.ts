import { walletRead } from './connection.js';
import { WalletError } from './wallet.js';
import type { Eip1193Provider } from 'ethers';
import type { WalletKind } from './providers.js';
const codeOf = (e: unknown) => e && typeof e === 'object' && 'code' in e ? e.code : undefined;
// Only this explicit user-invoked operation may ask a wallet to switch/add a network.
// Success is determined from eth_chainId, not a null switch/add response.
export async function requestConfiguredNetwork(provider: Eip1193Provider, kind: WalletKind, chainId: number) {
  if (chainId !== 31337 && chainId !== 1983 && chainId !== 1990) throw new WalletError('Only Hardhat 31337, QIE Testnet 1983 and QIE Mainnet 1990 are supported.');
  const expected = BigInt(chainId), hex = '0x' + expected.toString(16);
  const read = async () => {
    const value = await walletRead(provider, 'eth_chainId');
    if (typeof value !== 'string' || !/^0x[0-9a-f]+$/i.test(value)) throw new WalletError('Wallet returned an invalid chain ID.');
    return BigInt(value);
  };
  try {
    if (await read() === expected) return;
    try { await provider.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: hex }] }); }
    catch (error) {
      if (codeOf(error) !== 4902) throw error;
      if (kind === 'qie' && chainId === 1983) throw new WalletError('QIE Testnet may be hidden. Enable the testnet toggle in QIE Wallet yourself, then retry. Adding the chain will not reveal it.');
      const params = chainId === 31337
        ? { chainId: hex, chainName: 'Hardhat Local', nativeCurrency: { name: 'Local Ether', symbol: 'ETH', decimals: 18 }, rpcUrls: ['http://127.0.0.1:8545'] }
        : chainId===1990?{chainId:hex,chainName:'QIE Mainnet',nativeCurrency:{name:'QIE',symbol:'QIE',decimals:18},rpcUrls:['https://rpc1mainnet.qie.digital/','https://rpc5mainnet.qie.digital/'],blockExplorerUrls:['https://mainnet.qie.digital/']}: { chainId: hex, chainName: 'QIE Testnet', nativeCurrency: { name: 'QIE', symbol: 'QIE', decimals: 18 }, rpcUrls: ['https://rpc4testnet.qie.digital/','https://rpc5testnet.qie.digital/'], blockExplorerUrls: ['https://testnet.qie.digital/'] };
      await provider.request({ method: 'wallet_addEthereumChain', params: [params] });
      await provider.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: hex }] });
    }
    if (await read() !== expected) throw new WalletError('The wallet did not select the requested chain. Custom-network support has not been established.');
  } catch (error) {
    if (error instanceof WalletError) throw error;
    const code = codeOf(error);
    if (code === 4001 || code === 'ACTION_REJECTED') throw new WalletError('Network request rejected. No transaction was requested; network support remains unverified.');
    if (code === -32601 || code === 4200) throw new WalletError('This wallet version does not expose the requested network-management method. Use MetaMask for the local demo if needed.');
    throw new WalletError('Wallet network request failed. Hardhat support is not assumed; inspect the selected chain and retry or use MetaMask locally.');
  }
}
export function networkSupportText(kind: WalletKind, reportedChain: string | null, configuredChain?: number) {
  if (kind === 'qie' && configuredChain === 31337) return reportedChain === '31337'
    ? 'QIE Wallet currently reports Hardhat 31337. RPC/contract checks still apply; real signing compatibility is not yet verified.'
    : 'QIE Wallet custom Hardhat support is unverified. The optional network button tests switch/add support with your approval. MetaMask remains available for local work.';
  if(configuredChain===1990)return 'QIE Mainnet 1990 uses REAL QIE. Verify the merchant, exact amount, contract and fees before explicit wallet approval. Local/Testnet estimation exceptions are disabled.';
  if (kind === 'qie') return 'QIE Testnet 1983 requires the wallet testnet toggle. A connected account is not proof the wallet is unlocked. Mainnet transactions are disabled.';
  return 'MetaMask uses its own selected provider. Only the configured chain may sign invoice transactions. Mainnet uses real QIE.';
}
