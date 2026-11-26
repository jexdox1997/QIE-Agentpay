import { config } from 'dotenv';
import { fileURLToPath } from 'node:url';
import { artifacts } from 'hardhat';
import { Wallet, formatEther } from 'ethers';
import { DeploymentFailure, deploymentReadiness, stage, executeDeploymentMode } from './deployment-readiness.ts';
import { selectTestnetRpc } from './testnet-rpc.ts';

config({ path: fileURLToPath(new URL('../.env', import.meta.url)), quiet: true });

async function main() {
  const diagnostic = await stage('mode selection', () => {
    const mode = process.env.QIE_TESTNET_DIAGNOSTIC;
    if (mode !== undefined && mode !== 'true' && mode !== 'false') throw new Error();
    return mode === 'true';
  });
  if (!diagnostic) await stage('deployment authorization', () => {
    if (process.env.CONFIRM_QIE_TESTNET_DEPLOYMENT !== 'true') throw new Error();
  });
  const {provider,slot}=await stage('RPC configuration',()=>selectTestnetRpc());
  try {
    const ready = await deploymentReadiness(provider, () => process.env.QIE_TESTNET_PRIVATE_KEY,
      async () => (await artifacts.readArtifact('QIEInvoicePayments')).bytecode);
    console.log(`QIE Testnet ${diagnostic ? 'read-only diagnostic' : 'deployment readiness'} (chain 1983)`);
    console.log(`Verified RPC selection: ${slot} (pinned; no automatic submission retries)`);
    console.log(`Wallet: ${ready.address}; balance: ${formatEther(ready.balance)} QIE; pending nonce: ${ready.nonce}`);
    console.log(`Transaction type: ${ready.tx.type}; estimated gas: ${ready.gas}; buffered gas: ${ready.gasLimit}`);
    console.log(`Fee ceiling: ${ready.feePerGas} wei/gas; required with 20% gas buffer: ${formatEther(ready.requiredBalance)} QIE`);
    console.log(`Sufficient funds: ${ready.sufficient ? 'YES' : 'NO'}`);
    await executeDeploymentMode(diagnostic, provider, ready, () => process.env.CONFIRM_QIE_TESTNET_DEPLOYMENT === 'true', () => ({
      sign: tx => new Wallet(process.env.QIE_TESTNET_PRIVATE_KEY!).signTransaction(tx),
      broadcast: signed => provider.broadcastTransaction(signed),
    }), line => console.log(line));
    if (!ready.sufficient) process.exitCode = 1;
  } finally { provider.destroy(); }
}

void main().catch(error => {
  console.error(error instanceof DeploymentFailure ? error.message : 'Testnet operation stopped: unexpected local failure; details withheld.');
  console.error('No automatic retry. If failure occurred during submission or confirmation, inspect wallet history and any submitted hash before retrying.');
  process.exitCode = 1;
});
