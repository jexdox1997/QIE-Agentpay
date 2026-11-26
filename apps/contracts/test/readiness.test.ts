import assert from 'node:assert/strict';
import { it } from 'node:test';
import { deploymentReadiness, DeploymentFailure, stage, submitDeployment, executeDeploymentMode,
  type ReadinessProvider, type DeploymentActions } from '../scripts/deployment-readiness.ts';

// Public fixture; no local key, signing or network access in this suite.
const key = '0x' + '01'.repeat(32);
const hash = '0x' + 'ab'.repeat(32);
const address = '0x' + 'ab'.repeat(20);
const bytecode = async () => '0x6000';
function reader(): ReadinessProvider {
  return {
    send: async (method, params) => { assert.equal(method, 'eth_chainId'); assert.deepEqual(params, []); return '0x7bf'; },
    getBalance: async () => 2n * 10n ** 18n,
    getTransactionCount: async (_, tag) => { assert.equal(tag, 'pending'); return 0; },
    getBlock: async () => ({ gasLimit: 30000000n, baseFeePerGas: 1n }),
    getFeeData: async () => ({ gasPrice: 2n, maxFeePerGas: 3n, maxPriorityFeePerGas: 1n }),
    estimateGas: async tx => { assert.equal(tx.chainId, 1983); assert.equal(tx.type, 2); return 540290n; },
  };
}
function actions(calls: string[]): DeploymentActions {
  return {
    sign: async () => { calls.push('sign mock'); return 'not a signed transaction'; },
    broadcast: async () => { calls.push('broadcast mock'); return { hash,
      wait: async (count, timeout) => { assert.equal(count, 1); assert.equal(timeout, 120000);
        return { status: 1, contractAddress: address }; } }; },
  };
}
async function failure(action: () => Promise<unknown>, name: string) {
  await assert.rejects(action, error => error instanceof DeploymentFailure && error.stage === name);
}

it('read-only readiness prepares explicit type-2 fees, pending nonce and a 20% gas buffer', async () => {
  const result = await deploymentReadiness(reader(), () => key, bytecode);
  assert.equal(result.gasLimit, 648348n);
  assert.equal(result.requiredBalance, 1945044n);
  assert.equal(result.sufficient, true);
  assert.equal(result.tx.nonce, 0);
  assert.equal(result.tx.maxFeePerGas, 3n);
  assert.equal(result.tx.maxPriorityFeePerGas, 1n);
  assert.equal(result.tx.gasPrice, undefined);
});

it('legacy blocks select an explicit type-0 envelope for estimation', async () => {
  const provider = reader();
  provider.getBlock = async () => ({ gasLimit: 30000000n, baseFeePerGas: null });
  provider.estimateGas = async tx => {
    assert.equal(tx.type, 0); assert.equal(tx.gasPrice, 2n); assert.equal(tx.maxFeePerGas, undefined); return 1n;
  };
  const result = await deploymentReadiness(provider, () => key, bytecode);
  assert.equal(result.gasLimit, 2n);
});

it('zero-base-fee blocks work with the legacy fee data returned by ethers', async () => {
  const provider = reader();
  provider.getBlock = async () => ({ gasLimit: 30000000n, baseFeePerGas: 0n });
  provider.getFeeData = async () => ({ gasPrice: 2n, maxFeePerGas: null, maxPriorityFeePerGas: null });
  provider.estimateGas = async tx => { assert.equal(tx.type, 0); return 540290n; };
  assert.equal((await deploymentReadiness(provider, () => key, bytecode)).sufficient, true);
});

it('wrong chain cannot access keys or deployment artifacts', async () => {
  const provider = reader(); provider.send = async () => '0x1';
  await failure(() => deploymentReadiness(provider, () => assert.fail('key accessed'),
    async () => assert.fail('artifact accessed')), 'chain verification');
});

for (const [method, expected] of [
  ['getBalance', 'balance read'], ['getTransactionCount', 'pending nonce'], ['getBlock', 'latest block'],
  ['getFeeData', 'fee discovery'], ['estimateGas', 'gas estimation'],
] as const) {
  it(`readiness labels ${method} failures without upstream details`, async () => {
    const provider = reader(); provider[method] = async () => { throw new Error('SECRET upstream payload'); };
    await failure(() => deploymentReadiness(provider, () => key, bytecode), expected);
  });
}

it('invalid key and missing compiled bytecode have distinct stages', async () => {
  await failure(() => deploymentReadiness(reader(), () => undefined, bytecode), 'wallet configuration');
  await failure(() => deploymentReadiness(reader(), () => key, async () => '0x'), 'compiled artifact');
});

it('missing fee data, excessive gas and insufficient funds fail safely', async () => {
  const provider = reader();
  provider.getFeeData = async () => ({ gasPrice: null, maxFeePerGas: null, maxPriorityFeePerGas: null });
  await failure(() => deploymentReadiness(provider, () => key, bytecode), 'fee selection');
  const excessive = reader(); excessive.estimateGas = async () => 30000000n;
  await failure(() => deploymentReadiness(excessive, () => key, bytecode), 'gas buffer');
  const empty = reader(); empty.getBalance = async () => 0n;
  assert.equal((await deploymentReadiness(empty, () => key, bytecode)).sufficient, false);
});

for (const mode of ['authorization', 'chain switch', 'balance drop'] as const) {
  it(`final ${mode} check prevents even mock signing or submission`, async () => {
    const provider = reader(); const ready = await deploymentReadiness(provider, () => key, bytecode);
    const calls: string[] = [];
    if (mode === 'chain switch') provider.send = async () => '0x1';
    if (mode === 'balance drop') provider.getBalance = async () => 0n;
    await failure(() => submitDeployment(provider, ready, () => mode !== 'authorization', actions(calls), () => {}),
      mode === 'authorization' ? 'deployment authorization' : mode === 'chain switch' ? 'final chain verification' : 'final balance check');
    assert.deepEqual(calls, []);
  });
}

for (const scenario of ['sign', 'submit', 'timeout', 'null receipt', 'revert'] as const) {
  it(`reports ${scenario} at the correct stage using mocks only`, async () => {
    const provider = reader(); const ready = await deploymentReadiness(provider, () => key, bytecode);
    const mocked = actions([]); const logs: string[] = [];
    if (scenario === 'sign') mocked.sign = async () => { throw new Error('SECRET'); };
    if (scenario === 'submit') mocked.broadcast = async () => { throw { code: 'UNKNOWN_ERROR', info: {
      error: { message: 'unsupported transaction type SECRET', code: -32000 } } }; };
    if (['timeout', 'null receipt', 'revert'].includes(scenario)) mocked.broadcast = async () => ({ hash,
      wait: async () => {
        if (scenario === 'timeout') throw { code: 'TIMEOUT', message: 'SECRET' };
        return scenario === 'null receipt' ? null : { status: 0, contractAddress: null };
      } });
    await failure(() => submitDeployment(provider, ready, () => true, mocked, line => logs.push(line)),
      scenario === 'sign' ? 'transaction signing' : scenario === 'submit' ? 'transaction submission' :
        scenario === 'revert' ? 'receipt execution' : 'receipt confirmation');
    assert.equal(logs.some(line => line.includes('SECRET') || line.includes('not a signed')), false);
    assert.equal(logs.length, ['timeout', 'null receipt', 'revert'].includes(scenario) ? 1 : 0);
  });
}

it('safe error categories never echo messages, secrets, nested payloads or arbitrary codes', async () => {
  for (const error of [new Error('SECRET'), { code: 'SECRET', transaction: 'SECRET' },
    { code: 'INSUFFICIENT_FUNDS', message: 'SECRET' }, { info: { error: { code: -32601, message: 'SECRET' } } },
    { info: { error: { message: 'nonce too low SECRET' } } }]) {
    await assert.rejects(() => stage('test', () => { throw error; }), err =>
      err instanceof DeploymentFailure && !err.message.includes('SECRET') && !('cause' in err));
  }
});

it('successful mocked submission prints only validated public hash and contract address', async () => {
  const provider = reader(); const ready = await deploymentReadiness(provider, () => key, bytecode);
  const logs: string[] = []; const calls: string[] = [];
  await submitDeployment(provider, ready, () => true, actions(calls), line => logs.push(line));
  assert.deepEqual(calls, ['sign mock', 'broadcast mock']);
  assert.equal(logs.length, 2); assert.ok(logs[0].includes(hash)); assert.ok(logs[1].includes(address));
});

it('malformed RPC identifiers cannot inject sensitive output', async () => {
  const provider = reader(); const ready = await deploymentReadiness(provider, () => key, bytecode);
  const logs: string[] = [];
  const mocked = actions([]);
  mocked.broadcast = async () => ({ hash: 'SECRET', wait: async () => assert.fail('must not wait') });
  await failure(() => submitDeployment(provider, ready, () => true, mocked, line => logs.push(line)), 'transaction submission');
  assert.deepEqual(logs, []);
});

for (const authorized of [true, false]) {
  it(`diagnostic mode cannot construct deployment actions even with opt-in ${authorized}`, async () => {
    const provider = reader(); const ready = await deploymentReadiness(provider, () => key, bytecode);
    await executeDeploymentMode(true, provider, ready, () => authorized,
      () => assert.fail('diagnostic must never create signing or broadcasting actions'), () => {});
  });
}

it('unfunded readiness prevents deployment action construction', async () => {
  const provider = reader(); provider.getBalance = async () => 0n;
  const ready = await deploymentReadiness(provider, () => key, bytecode);
  await failure(() => executeDeploymentMode(false, provider, ready, () => true,
    () => assert.fail('unfunded deployment actions'), () => {}), 'funding readiness');
});
