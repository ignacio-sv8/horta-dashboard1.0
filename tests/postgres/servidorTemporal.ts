/**
 * Levanta un clúster PostgreSQL DESECHABLE (initdb en una carpeta temporal) para las pruebas.
 * Nunca se conecta a un servidor existente, de modo que no puede tocar la base real.
 */
import { spawn, spawnSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const windows = process.platform === 'win32';
const esRoot = !windows && process.getuid?.() === 0;

function carpetaBinarios(): string | null {
  const candidatas = [process.env.PG_BIN];
  for (const raiz of ['/usr/lib/postgresql', 'C:\\Program Files\\PostgreSQL']) {
    if (existsSync(raiz)) {
      for (const v of readdirSync(raiz).sort((a, b) => Number(b) - Number(a)))
        candidatas.push(join(raiz, v, 'bin'));
    }
  }
  return candidatas.find((c) => c && existsSync(join(c, windows ? 'initdb.exe' : 'initdb'))) ?? null;
}

const puertoLibre = (): Promise<number> =>
  new Promise((ok) => {
    const s = createServer().listen(0, '127.0.0.1', () => {
      const { port } = s.address() as { port: number };
      s.close(() => ok(port));
    });
  });

export interface ServidorTemporal {
  version: string;
  /** Ejecuta SQL como el usuario indicado. Lanza si psql falla. */
  sql(texto: string, usuario?: string): string;
  /** Igual que `sql`, pero sin bloquear: permite probar sesiones simultáneas. */
  sqlParalelo(texto: string): Promise<{ ok: boolean; salida: string }>;
  archivo(ruta: string): void;
  detener(): void;
}

export function motivoNoDisponible(): string | null {
  return carpetaBinarios() ? null : 'No se encontraron los binarios de PostgreSQL (defina PG_BIN).';
}

export async function iniciarServidor(): Promise<ServidorTemporal> {
  const bin = carpetaBinarios()!;
  const base = mkdtempSync(join(tmpdir(), 'horta-pg-'));
  const datos = join(base, 'datos');
  const puerto = await puertoLibre();
  // Las variables PG* del equipo se descartan para que nada apunte a otro servidor.
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('PG')));
  if (esRoot) chmodSync(base, 0o777);

  function correr(programa: string, args: string[], entrada?: string): string {
    const ruta = join(bin, programa);
    const [cmd, argv] = esRoot ? ['runuser', ['-u', 'nobody', '--', ruta, ...args]] : [ruta, args];
    const r = spawnSync(cmd as string, argv as string[], {
      input: entrada,
      encoding: 'utf8',
      env: { ...env, PGCLIENTENCODING: 'UTF8' },
      maxBuffer: 64 * 1024 * 1024,
      // En Windows pg_ctl deja el servidor heredando las salidas: no se capturan.
      stdio: programa === 'pg_ctl' ? 'ignore' : 'pipe',
    });
    if (r.status !== 0) throw new Error(`${programa} falló: ${r.stderr || r.error || r.status}`);
    return r.stdout ?? '';
  }

  correr('initdb', ['-D', datos, '-U', 'postgres', '-A', 'trust', '-E', 'UTF8', '--locale=C']);
  const escucha = windows
    ? '-c listen_addresses=127.0.0.1'
    : `-c listen_addresses=127.0.0.1 -c unix_socket_directories=''`;
  correr('pg_ctl', [
    '-D',
    datos,
    '-o',
    `-p ${puerto} ${escucha}`,
    '-l',
    join(base, 'servidor.log'),
    '-w',
    'start',
  ]);

  const psql = (database: string, usuario: string, entrada: string) =>
    correr(
      'psql',
      [
        '-X',
        '-q',
        '-A',
        '-t',
        '-h',
        '127.0.0.1',
        '-p',
        String(puerto),
        '-U',
        usuario,
        '-d',
        database,
        '-v',
        'ON_ERROR_STOP=1',
        '-f',
        '-',
      ],
      entrada,
    );
  psql('postgres', 'postgres', 'CREATE DATABASE horta_rendiciones;');

  return {
    version: correr('psql', ['--version']).trim(),
    sql: (texto, usuario = 'postgres') => psql('horta_rendiciones', usuario, texto).trim(),
    sqlParalelo: (texto) =>
      new Promise((ok) => {
        const argv = [
          '-X',
          '-q',
          '-A',
          '-t',
          '-h',
          '127.0.0.1',
          '-p',
          String(puerto),
          '-U',
          'postgres',
          '-d',
          'horta_rendiciones',
          '-v',
          'ON_ERROR_STOP=1',
          '-f',
          '-',
        ];
        const ruta = join(bin, 'psql');
        const hijo = esRoot
          ? spawn('runuser', ['-u', 'nobody', '--', ruta, ...argv], { env })
          : spawn(ruta, argv, { env });
        let salida = '';
        hijo.stdout.on('data', (d) => (salida += d));
        hijo.stderr.on('data', (d) => (salida += d));
        hijo.on('close', (codigo) => ok({ ok: codigo === 0, salida: salida.trim() }));
        hijo.stdin.end(texto);
      }),
    archivo: (ruta) => {
      // Se envía por la entrada estándar: el usuario del servidor no necesita leer la carpeta.
      psql('horta_rendiciones', 'postgres', readFileSync(ruta, 'utf8'));
    },
    detener: () => {
      try {
        correr('pg_ctl', ['-D', datos, '-m', 'immediate', '-w', 'stop']);
      } finally {
        rmSync(base, { recursive: true, force: true });
      }
    },
  };
}

/** Carga un volcado de solo estructura, retirando ajustes propios de versiones nuevas. */
export function prepararEstructura(ruta: string): string {
  const texto = readFileSync(ruta, 'utf8')
    .replace(/^SET transaction_timeout.*$/m, '')
    .replace(/^\\(un)?restrict .*$/gm, '');
  const destino = join(mkdtempSync(join(tmpdir(), 'horta-estructura-')), 'estructura.sql');
  writeFileSync(destino, texto, 'utf8');
  return destino;
}
