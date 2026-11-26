import { spawn } from 'node:child_process';
// Hardhat's standard banner prints development private keys. Suppress all child output.
const child = spawn(process.execPath, ['node_modules/hardhat/dist/src/cli.js', 'node', '--hostname', '127.0.0.1', '--network', 'hardhatMainnet'], { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
let ready = false;
child.stdout.on('data', chunk => { if (!ready && String(chunk).includes('Started HTTP')) { ready = true; console.log('Local Hardhat RPC ready: http://127.0.0.1:8545 (31337). Development key banner suppressed.'); } });
child.stderr.on('data', () => {});
child.on('error', () => { console.error('Local Hardhat node could not start.'); process.exitCode = 1; });
child.on('exit', code => { process.exitCode = code ?? 1; });
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill());
console.log('Starting local Hardhat node on 127.0.0.1:8545.');
