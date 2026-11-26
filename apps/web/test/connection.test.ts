import assert from 'node:assert/strict';
import { test } from 'node:test';
import { WalletConnection, type InjectedWallet, type ConnectionState } from '../src/connection.js';
const first='0x0000000000000000000000000000000000000001', second='0x0000000000000000000000000000000000000002';
function fixture() {
  let exposed: string[]=[]; let chain='0x7a69'; let balance='0x56bc75e2d63100000';
  const calls: Array<{method:string;params?:unknown}> = [], states: ConnectionState[]=[];
  const listeners=new Map<string,(...args:unknown[])=>void>();
  const provider:InjectedWallet={request:async args=>{
    calls.push(args);
    switch(args.method) {
      case 'eth_requestAccounts': exposed=[first];return exposed;
      case 'eth_accounts':return exposed;
      case 'eth_chainId':return chain;
      case 'eth_getBalance':return balance;
      default:assert.fail('A connection diagnostic must not sign, send or change settings: '+args.method);
    }
  }, on:(name,fn)=>listeners.set(name,fn),removeListener:(name)=>listeners.delete(name)};
  const connection=new WalletConnection(provider,state=>states.push(state),20);
  return {provider,connection,calls,states,listeners,setAccounts:(value:string[])=>{exposed=value;},setChain:(value:string)=>{chain=value;},setBalance:(value:string)=>{balance=value;}};
}
async function until(test:()=>boolean) { for(let i=0;i<100&&!test();i++)await new Promise(resolve=>setTimeout(resolve,2));assert.ok(test()); }
test('successful authorization publishes account before subsequent reads and reports exact native balance',async()=>{
  const f=fixture();await f.connection.connect();
  assert.equal(f.connection.state.address,first);assert.equal(f.connection.state.chainId,'31337');assert.equal(f.connection.state.balance,'100.0');
  assert.equal(f.connection.state.balanceWei,'100000000000000000000');assert.equal(f.connection.state.error,null);
  assert.ok(f.states.some(s=>s.address===first&&s.pending&&s.balance===null));
  assert.equal(f.calls.filter(c=>c.method==='eth_requestAccounts').length,1);
  assert.deepEqual(f.calls.find(c=>c.method==='eth_getBalance')?.params,[first,'latest']);f.connection.dispose();
});
test('page-load restore never requests authorization',async()=>{
  const f=fixture();await f.connection.refresh();assert.equal(f.connection.state.address,null);
  assert.deepEqual(f.calls.map(c=>c.method),['eth_accounts']);f.connection.dispose();
});
test('rejected authorization is shown with a safe actionable error',async()=>{
  const f=fixture();f.provider.request=async()=>{throw {code:4001,message:'SECRET provider detail'};};
  await f.connection.connect();assert.match(f.connection.state.error!,/Authorization was rejected/);
  assert.ok(!f.connection.state.error!.includes('SECRET'));assert.equal(f.connection.state.authorizing,false);f.connection.dispose();
});
test('failed balance RPC keeps connected account and chain; never substitutes zero',async()=>{
  const f=fixture();const request=f.provider.request.bind(f.provider);
  f.provider.request=async args=>{if(args.method==='eth_getBalance')throw new Error('SECRET');return request(args);};
  await f.connection.connect();assert.equal(f.connection.state.address,first);assert.equal(f.connection.state.chainId,'31337');
  assert.equal(f.connection.state.balance,null);assert.match(f.connection.state.error!,/Wallet balance read/);assert.ok(!f.connection.state.error!.includes('SECRET'));f.connection.dispose();
});
test('wrong chain remains visible as an authorized account without switching network',async()=>{
  const f=fixture();f.setChain('0x1');await f.connection.connect();assert.equal(f.connection.state.address,first);assert.equal(f.connection.state.chainId,'1');
  assert.ok(f.calls.every(c=>!c.method.startsWith('wallet_')));f.connection.dispose();
});
test('accountsChanged refreshes address and balance; empty accounts clears stale state',async()=>{
  const f=fixture();await f.connection.connect();f.setAccounts([second]);f.setBalance('0x0');f.listeners.get('accountsChanged')!([second]);
  await until(()=>!f.connection.state.pending&&f.connection.state.address===second);assert.equal(f.connection.state.balance,'0.0');
  f.setAccounts([]);f.listeners.get('accountsChanged')!([]);await until(()=>!f.connection.state.pending);
  assert.equal(f.connection.state.address,null);assert.equal(f.connection.state.balance,null);f.connection.dispose();assert.equal(f.listeners.size,0);
});
test('chainChanged clears cached reads and reports the new chain without prompting',async()=>{
  const f=fixture();await f.connection.connect();f.setChain('0x7bf');f.listeners.get('chainChanged')!('0x7bf');
  assert.equal(f.connection.state.balance,null);await until(()=>!f.connection.state.pending);assert.equal(f.connection.state.chainId,'1983');
  assert.equal(f.calls.filter(c=>c.method==='eth_requestAccounts').length,1);f.connection.dispose();
});
test('explicit account selection reads that authorized account instead of always using accounts[0]',async()=>{
  const f=fixture();f.setAccounts([first,second]);await f.connection.refresh();await f.connection.select(second);
  assert.equal(f.connection.state.address,second);assert.deepEqual(f.calls.filter(c=>c.method==='eth_getBalance').at(-1)?.params,[second,'latest']);f.connection.dispose();
});
test('stale balance completion cannot overwrite a newer account selection',async()=>{
  const f=fixture();await f.connection.connect();let finish!:(value:string)=>void;const request=f.provider.request.bind(f.provider);
  f.provider.request=async args=>args.method==='eth_getBalance'&&Array.isArray(args.params)&&args.params[0]===first?new Promise(resolve=>{finish=resolve;}):request(args);
  const stale=f.connection.refresh();await until(()=>!!finish);
  f.setAccounts([second]);f.listeners.get('accountsChanged')!([second]);await until(()=>!f.connection.state.pending&&f.connection.state.address===second);
  finish('0x0');await stale;assert.equal(f.connection.state.address,second);assert.equal(f.connection.state.balance,'100.0');f.connection.dispose();
});
test('timed out read reports a deadline error and retains no balance',async()=>{
  const f=fixture();f.setAccounts([first]);const request=f.provider.request.bind(f.provider);
  f.provider.request=async args=>args.method==='eth_getBalance'?new Promise(()=>{}):request(args);
  await f.connection.refresh();assert.match(f.connection.state.error!,/deadline/);assert.equal(f.connection.state.balance,null);f.connection.dispose();
});
