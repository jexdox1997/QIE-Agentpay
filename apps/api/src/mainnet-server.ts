import {mainnetEnvironment} from './mainnet-profile.js';
process.umask(0o077);
// No implicit environment-file loading and no Testnet fallback.
try{Object.assign(process.env,mainnetEnvironment(process.env));await import('./server.js');}catch{console.error('Mainnet startup blocked: explicit activation, verified deployment identity, separate storage and approved HTTPS origin are required.');process.exitCode=1;}
