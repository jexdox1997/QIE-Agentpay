import { readFileSync, writeFileSync } from 'node:fs';
import { keccak256 } from 'ethers';
const artifact = JSON.parse(readFileSync(new URL('../artifacts/contracts/QIEInvoicePayments.sol/QIEInvoicePayments.json', import.meta.url), 'utf8'));
writeFileSync(new URL('../../api/src/invoices/abi.ts', import.meta.url),
  '// Generated from the compiled QIEInvoicePayments artifact. Run contracts build to refresh.\n' +
  `export const contractAbi = ${JSON.stringify(artifact.abi, null, 2)} as const;\n` +
  `export const contractRuntimeHash = '${keccak256(artifact.deployedBytecode)}';\n`);
