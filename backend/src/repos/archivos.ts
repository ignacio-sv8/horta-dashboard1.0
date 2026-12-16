import { randomBytes } from 'node:crypto';
import { closeSync, fsyncSync, mkdirSync, openSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

const pausa = (ms: number): void => {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
};

/**
 * Escritura atómica: archivo temporal + fsync + rename. En Windows el rename puede fallar
 * momentáneamente (antivirus, indexador); se reintenta antes de informar el error.
 */
export function escribirAtomico(ruta: string, contenido: string): void {
  mkdirSync(dirname(ruta), { recursive: true });
  const temporal = `${ruta}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`;
  const descriptor = openSync(temporal, 'wx', 0o600);
  try {
    writeFileSync(descriptor, contenido, 'utf8');
    fsyncSync(descriptor);
  } finally {
    closeSync(descriptor);
  }
  for (let intento = 1; ; intento++) {
    try {
      renameSync(temporal, ruta);
      return;
    } catch (error) {
      const codigo = (error as NodeJS.ErrnoException).code;
      if (intento >= 6 || (codigo !== 'EPERM' && codigo !== 'EACCES' && codigo !== 'EBUSY')) {
        rmSync(temporal, { force: true });
        throw error;
      }
      pausa(25 * intento);
    }
  }
}
