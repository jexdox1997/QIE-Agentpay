import { config } from 'dotenv';
import { fileURLToPath } from 'node:url';
import { artifacts } from 'hardhat';
import { formatEther, formatUnits } from 'ethers';
import { readPreflight } from './preflight-reader.ts';
import { selectTestnetRpc } from './testnet-rpc.ts';

config({ path: fileURLToPath(new URL('../.env', import.meta.url)), quiet: true });

async function main() {
  if (process.env.CONFIRM_QIE_TESTNET_DEPLOYMENT !== 'false') throw new Error('Deployment must remain disabled.');
  const {provider,slot}=await selectTestnetRpc();
  try {
    const artifact = await artifacts.readArtifact('QIEInvoicePayments');
    const result = await readPreflight(provider, () => process.env.QIE_TESTNET_PRIVATE_KEY, artifact.bytecode);
    console.log('QIE Testnet read-only preflight (chain 1983)');
    console.log(`Verified RPC selection: ${slot} (pinned; no automatic submission retries)`);
    console.log(`Deployment wallet: ${result.address}`);
    console.log(`Balance: ${formatEther(result.balance)} QIE`);
    console.log(`Estimated deployment gas: ${result.gas}`);
    console.log(`Fee (${result.feeMode}): ${formatUnits(result.feePerGas, 'gwei')} gwei`);
    console.log(`Estimated deployment cost: ${formatEther(result.estimatedCost)} QIE`);
    console.log(`Required with 20% gas buffer (${result.bufferedGas} gas): ${formatEther(result.requiredBalance)} QIE`);
    console.log(`Sufficient funds: ${result.sufficient ? 'YES' : 'NO'}`);
    console.log('Estimate only; network fees and gas usage may change. No transaction signed or broadcast.');
    if (!result.sufficient) process.exitCode = 1;
  } finally { provider.destroy(); }
}

void main().catch(() => {
  // Provider errors can contain configuration or transaction data; never log them.
  console.error('Read-only preflight failed. Check deployment is disabled, RPC chain 1983, local key, compiled artifact, funds and fee availability.');
  process.exitCode = 1;
});
