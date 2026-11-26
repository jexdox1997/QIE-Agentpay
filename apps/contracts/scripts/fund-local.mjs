import { isAddress, getAddress } from 'ethers';
const address = process.argv[2];
if (!address || !isAddress(address) || !/^0x[0-9a-fA-F]{40}$/.test(address)) throw new Error('Provide a public local-demo wallet address.');
async function rpc(method, params) {
  const response = await fetch('http://127.0.0.1:8545', { method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify({jsonrpc:'2.0',id:1,method,params}), signal:AbortSignal.timeout(5000) });
  const result = await response.json(); if (result.error) throw new Error('Local RPC request failed.'); return result.result;
}
if (await rpc('eth_chainId', []) !== '0x7a69') throw new Error('Expected local chain 31337.');
await rpc('hardhat_setBalance', [getAddress(address), '0x56bc75e2d63100000']);
console.log('Assigned 100 local-only demo units to the public address. No private key needed.');
