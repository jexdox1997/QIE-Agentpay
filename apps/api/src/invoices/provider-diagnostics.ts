import { keccak256 } from 'ethers';
import { safeFeeError, type FeeRpc, type RpcTransaction } from './fee-estimate.js';

// Deliberately extract known message fragments, never serialize arbitrary provider errors.
export function errorEvidence(error: unknown, calldata: string) {
  const details: Array<Record<string, unknown>> = [];
  const seen = new Set<object>();
  function visit(value: unknown, path: string, depth: number) {
    if (!value || typeof value !== 'object' || depth > 5 || seen.has(value)) return;
    seen.add(value);
    const e = value as Record<string, unknown>;
    const item: Record<string, unknown> = { path };
    if (typeof e.code === 'number' && Number.isSafeInteger(e.code)) item.code = e.code;
    else if (typeof e.code === 'string' && /^(CALL_EXCEPTION|ACTION_REJECTED|INSUFFICIENT_FUNDS|UNSUPPORTED_OPERATION|INVALID_ARGUMENT|NETWORK_ERROR|TIMEOUT)$/.test(e.code)) item.code = e.code;
    if (typeof e.message === 'string') {
      item.messageFragments = e.message.match(/execution reverted|invalid opcode|insufficient funds|method not found|not supported|unsupported|invalid params|internal (?:JSON-RPC|RPC) error|RPC request failed|user rejected|network error|estimateGas/gi) ?? [];
      item.otherMessageText = 'withheld';
    }
    if (typeof e.data === 'string' && /^0x(?:[a-f0-9]{2})*$/i.test(e.data)) {
      item.dataBytes = (e.data.length - 2) / 2;
      item.dataMatchesCalldata = e.data.toLowerCase() === calldata.toLowerCase();
      item.standardRevertSelector = /^(0x08c379a0|0x4e487b71)/i.test(e.data);
      // Even a selector is not proof of execution on the intended network.
    }
    details.push(item);
    for (const key of ['error','info','data','originalError','cause']) visit(e[key], `${path}.${key}`, depth + 1);
  }
  visit(error, 'error', 0);
  return { classification: safeFeeError('diagnostic', error).reason, details,
    caution: 'Classification is conservative, not proof of an EVM revert. Hex error data may be echoed calldata. Signing and fallback policy are unchanged.' };
}
export async function probeProvider(rpc: FeeRpc, tx: RpcTransaction, anchor: string) {
  const results: Record<string, unknown> = {};
  async function read(label: string, method: string, params: unknown[], filter: (x: unknown) => unknown) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const value = await Promise.race([rpc.request(method, params), new Promise<never>((_, reject) => { timer = setTimeout(() => reject({code:'TIMEOUT'}), 10000); })]);
      results[label] = { ok: true, value: filter(value) };
    } catch (error) { results[label] = { ok: false, error: errorEvidence(error, tx.data) }; }
    finally { clearTimeout(timer); }
  }
  const quantity = (x: unknown) => typeof x === 'string' && /^0x[0-9a-f]{1,64}$/i.test(x) ? x : 'invalid quantity';
  const block = (x: unknown) => {
    const b = x as Record<string, unknown> | null;
    return b ? {number:quantity(b.number),hash: typeof b.hash === 'string' && /^0x[0-9a-f]{64}$/i.test(b.hash) ? b.hash : null} : null;
  };
  const minimal = {from:tx.from,to:tx.to,data:tx.data,value:tx.value};
  const {gas: _gas, ...full} = tx;
  await read('chainBefore','eth_chainId',[],quantity);
  await read('genesis','eth_getBlockByNumber',['0x0',false],block);
  await read('anchor','eth_getBlockByNumber',[anchor,false],block);
  await read('latest','eth_getBlockByNumber',['latest',false],block);
  await read('codeHash','eth_getCode',[tx.to,anchor], x => typeof x === 'string' && /^0x(?:[0-9a-f]{2})*$/i.test(x) ? keccak256(x) : 'invalid code');
  await read('balance','eth_getBalance',[tx.from,anchor],quantity);
  await read('pendingBalance','eth_getBalance',[tx.from,'pending'],quantity);
  for (const [name, envelope] of Object.entries({full,minimal,complete:tx})) {
    await read(`${name}.estimate`, 'eth_estimateGas', [envelope], quantity);
    await read(`${name}.call`, 'eth_call', [envelope,'latest'], x => x === '0x' ? '0x (successful void return)' : 'unexpected return data withheld');
  }
  await read('chainAfter','eth_chainId',[],quantity);
  await read('headAfter','eth_getBlockByNumber',['latest',false],block);
  return results;
}
