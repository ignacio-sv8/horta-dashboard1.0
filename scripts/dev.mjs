// Inicia backend y frontend de desarrollo en una sola consola. Ctrl+C detiene ambos.
import { spawn } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
const procesos = [['--import', 'tsx', '--watch', 'backend/src/main.ts'], ['scripts/dev-frontend.mjs']].map(
  (args) => spawn(process.execPath, args, { cwd: raiz, stdio: 'inherit' }),
);

let cerrando = false;
function cerrar(codigo = 0) {
  if (cerrando) return;
  cerrando = true;
  for (const p of procesos) p.kill();
  process.exitCode = codigo;
}
for (const p of procesos) p.on('exit', (c) => cerrar(c ?? 0));
process.on('SIGINT', () => cerrar());
process.on('SIGTERM', () => cerrar());
