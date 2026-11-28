import {existsSync} from 'node:fs';import {fileURLToPath,pathToFileURL} from 'node:url';
export const appRoot=existsSync('/app/apps/api/package.json')?'/app':fileURLToPath(new URL('../../../',import.meta.url));
export const ethers=await import(pathToFileURL(appRoot+'/apps/api/node_modules/ethers/lib.esm/index.js').href);
