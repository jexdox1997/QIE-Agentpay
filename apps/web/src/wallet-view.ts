import type { WalletKind } from './providers.js';
import { walletName } from './providers.js';
import type { ConnectionState } from './connection.js';

// Connection presentation only: wallet authorization is distinct from signing readiness.
export function walletView(kind:WalletKind|undefined,state:ConnectionState|undefined,expectedChain?:number){
  const connected=!!(kind&&state?.address);
  const network=state?.chainId==='1990'?'QIE Mainnet (1990)':state?.chainId==='1983'?'QIE Testnet (1983)':state?.chainId==='31337'?'Hardhat Local (31337)':
    state?.chainId?`Chain ${state.chainId}`:state?.pending?'Checking network':'Network unavailable';
  const wrongNetwork=!!(state?.chainId&&expectedChain&&state.chainId!==String(expectedChain));
  const shortAddress=state?.address?`${state.address.slice(0,6)}\u2026${state.address.slice(-4)}`:'';
  const button=(wallet:WalletKind)=>({active:connected&&kind===wallet,label:connected&&kind===wallet?`\u2713 ${walletName(wallet)} Connected`:`Connect ${walletName(wallet)}`});
  return{connected,qie:button('qie'),metamask:button('metamask'),indicator:connected?
    `${walletName(kind!)} connected | ${shortAddress} | ${network}${wrongNetwork?' - wrong network':''}`:'No wallet connected',
    preference:connected?'Only the highlighted wallet is connected to this app.':'Preferred option: QIE Wallet. Choose a wallet to connect.'};
}
