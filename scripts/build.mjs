// Compila el frontend (dist/web) y el backend (dist/backend/main.mjs) con esbuild.
import { cp, mkdir, rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';
import { opcionesWeb } from './opciones-web.mjs';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
await rm(join(raiz, 'dist'), { recursive: true, force: true });
await mkdir(join(raiz, 'dist/web'), { recursive: true });

await esbuild.build(opcionesWeb(raiz, join(raiz, 'dist/web'), true));
await cp(join(raiz, 'frontend/index.html'), join(raiz, 'dist/web/index.html'));

await esbuild.build({
  absWorkingDir: raiz,
  entryPoints: ['backend/src/main.ts'],
  outfile: 'dist/backend/main.mjs',
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  packages: 'external',
  logLevel: 'info',
});
console.log('Compilación completa en dist/.');
