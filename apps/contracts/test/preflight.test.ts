import assert from 'node:assert/strict';
import { it } from 'node:test';
import { artifacts } from 'hardhat';
import { computeAddress } from 'ethers';
import { readPreflight, type PreflightReader } from '../scripts/preflight-reader.ts';

// Public test fixture only; never uses local configuration.
const key = '0x' + '01'.repeat(32);
function reader(balance = 2424n, maxFeePerGas: bigint | null = 2n): PreflightReader {
  return {
    send: async (method, params) => {
      assert.equal(method, 'eth_chainId'); assert.deepEqual(params, []); return '0x7bf';
    },
    getBalance: async address => { assert.equal(address, computeAddress(key)); return balance; },
    estimateGas: async tx => {
      assert.deepEqual(tx, { from: computeAddress(key), data: '0x6000', value: 0n }); return 1010n;
    },
    getFeeData: async () => ({ gasPrice: 1n, maxFeePerGas }),
  };
}

it('preflight calculates fee-cap cost, 20% buffer and exact sufficient balance using only reads', async () => {
  const result = await readPreflight(reader(), () => key, '0x6000');
  assert.equal(result.gas, 1010n);
  assert.equal(result.bufferedGas, 1212n);
  assert.equal(result.estimatedCost, 2020n);
  assert.equal(result.requiredBalance, 2424n);
  assert.equal(result.feeMode, 'maxFeePerGas');
  assert.equal(result.sufficient, true);
  assert.equal((await readPreflight(reader(2423n), () => key, '0x6000')).sufficient, false);
  assert.equal((await readPreflight(reader(0n), () => key, '0x6000')).sufficient, false);
});

it('preflight supports legacy fees and rounds the buffer upward', async () => {
  const provider = reader(2n, null);
  provider.estimateGas = async () => 1n;
  const result = await readPreflight(provider, () => key, '0x6000');
  assert.equal(result.bufferedGas, 2n);
  assert.equal(result.requiredBalance, 2n);
  assert.equal(result.feeMode, 'gasPrice');
});

it('preflight refuses wrong chains before reading a key or estimating', async () => {
  const provider = reader();
  provider.send = async () => '0x1';
  await assert.rejects(() => readPreflight(provider, () => { assert.fail('key accessed'); }, '0x6000'), /1983/);
});

it('preflight rejects invalid keys, bytecode, missing fees and failed estimates', async () => {
  for (const invalid of [undefined, '', 'secret', '0x' + '00'.repeat(32)]) {
    await assert.rejects(() => readPreflight(reader(), () => invalid, '0x6000'));
  }
  for (const invalid of ['0x', '0x123', '0x__unlinked__']) {
    await assert.rejects(() => readPreflight(reader(), () => key, invalid), /bytecode/);
  }
  const provider = reader();
  provider.getFeeData = async () => ({ gasPrice: null, maxFeePerGas: null });
  await assert.rejects(() => readPreflight(provider, () => key, '0x6000'), /unavailable/);
  provider.estimateGas = async () => { throw new Error('estimate failed'); };
  await assert.rejects(() => readPreflight(provider, () => key, '0x6000'), /estimate failed/);
});

it('preflight estimates the compiled QIEInvoicePayments creation bytecode', async () => {
  const { network } = await import('hardhat');
  const connection = await network.connect();
  try {
    const [wallet] = await connection.ethers.getSigners();
    const artifact = await artifacts.readArtifact('QIEInvoicePayments');
    const gas = await connection.ethers.provider.estimateGas({ from: wallet.address, data: artifact.bytecode, value: 0n });
    assert.ok(gas > 21000n);
    const code = await connection.ethers.provider.getCode(wallet.address);
    assert.equal(code, '0x');
    assert.equal(await connection.ethers.provider.getTransactionCount(wallet.address), 0);
  } finally { await connection.close(); }
});
