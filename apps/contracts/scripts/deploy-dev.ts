import { network } from 'hardhat';
import { mkdirSync, writeFileSync } from 'node:fs';
const connection = await network.create('localhost');
try {
  if (await connection.provider.request({ method: 'eth_chainId' }) !== '0x7a69') throw new Error('Local chain 31337 required.');
  const contract = await connection.ethers.deployContract('QIEInvoicePayments');
  const receipt = await contract.deploymentTransaction()!.wait();
  if (!receipt || receipt.status !== 1) throw new Error('Local deployment failed.');
  const directory = new URL('../deployments/', import.meta.url); mkdirSync(directory, { recursive: true });
  writeFileSync(new URL('local.json', directory), JSON.stringify({ chainId: 31337, contractAddress: await contract.getAddress(), startBlock: receipt.blockNumber }, null, 2));
  console.log(`Local contract: ${await contract.getAddress()} (31337), block ${receipt.blockNumber}`);
} finally { await connection.close(); }
