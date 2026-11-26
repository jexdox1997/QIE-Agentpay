import { build } from 'esbuild';
import { mkdirSync, copyFileSync } from 'node:fs';
mkdirSync('dist', {recursive:true});
await build({entryPoints:['src/main.ts'],bundle:true,format:'esm',outfile:'dist/main.js',minify:true,target:'es2023'});
copyFileSync('index.html','dist/index.html'); copyFileSync('style.css','dist/style.css');
