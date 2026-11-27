import { build } from 'esbuild';
import { mkdirSync, copyFileSync } from 'node:fs';
import {resolve,sep} from 'node:path';
const out=resolve(process.env.QIE_WEB_BUILD_DIR??'dist');
if(!out.startsWith(resolve('../..')+sep))throw Error('Build output must stay inside the project workspace.');
mkdirSync(out, {recursive:true});
await build({entryPoints:['src/main.ts'],bundle:true,format:'esm',outfile:resolve(out,'main.js'),minify:true,target:'es2023'});
copyFileSync('index.html',resolve(out,'index.html')); copyFileSync('style.css',resolve(out,'style.css'));
