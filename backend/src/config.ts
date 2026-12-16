import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { z } from 'zod';

export interface Config {
  modo: 'demo' | 'postgres';
  host: string;
  puerto: number;
  origenes: string[];
  hostsPermitidos: string[];
  cookieSegura: boolean;
  inactividadMs: number;
  sesionMaximaMs: number;
  carpetaDatos: string;
  tokenIntegracion: string | null;
  /** Solo para pruebas automatizadas. No existe variable de entorno que lo active. */
  integracionEnDemo: boolean;
  pilotoEscritura?: boolean;
  postgres: { host: string; puerto: number; base: string; usuario: string; clave: string } | null;
}

const puerto = z.coerce
  .number()
  .int()
  .min(1)
  .max(65535)
  .refine((p) => p !== 5678, 'El puerto 5678 está reservado para n8n.');
const booleano = z.enum(['true', 'false']).transform((v) => v === 'true');

const esquema = z.object({
  APP_MODE: z.enum(['demo', 'postgres']).default('demo'),
  HORTA_PILOTO_ESCRITURA: booleano.default('false'),
  HOST: z.string().default('127.0.0.1'),
  BACKEND_PORT: puerto.default(3001),
  FRONTEND_PORT: puerto.default(5173),
  ALLOWED_ORIGINS: z.string().default(''),
  COOKIE_SECURE: booleano.default('false'),
  SESSION_IDLE_MINUTES: z.coerce.number().int().min(5).max(480).default(30),
  SESSION_MAX_HOURS: z.coerce.number().int().min(1).max(24).default(8),
  DATA_DIR: z.string().default('./data'),
  N8N_API_TOKEN: z
    .string()
    .default('')
    .refine((t) => t === '' || t.length >= 32, 'N8N_API_TOKEN debe tener al menos 32 caracteres.'),
});

const esquemaPostgres = z.object({
  PGHOST: z.string().default('127.0.0.1'),
  PGPORT: z.coerce.number().int().default(5432),
  PGDATABASE: z.string().default('horta_rendiciones'),
  PGUSER: z
    .string({ required_error: 'Falta PGUSER.' })
    .min(1, 'Falta PGUSER.')
    .refine(
      (u) => u.toLowerCase() !== 'postgres',
      'No use la cuenta "postgres": cree una cuenta de solo lectura.',
    ),
  PGPASSWORD: z.string({ required_error: 'Falta PGPASSWORD.' }).min(1, 'Falta PGPASSWORD.'),
});

export function cargarEnv(): void {
  const ruta = resolve(process.cwd(), '.env');
  if (existsSync(ruta)) process.loadEnvFile(ruta);
}

export function leerConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const fallar = (e: z.ZodError): never => {
    throw new Error(
      `Configuración inválida:\n${e.issues.map((i) => ` - ${i.path.join('.')}: ${i.message}`).join('\n')}`,
    );
  };
  const r = esquema.safeParse(env);
  if (!r.success) return fallar(r.error);
  const c = r.data;
  let postgres: Config['postgres'] = null;
  // En modo DEMO las variables de PostgreSQL ni siquiera se leen.
  if (c.APP_MODE === 'postgres') {
    const p = esquemaPostgres.safeParse(env);
    if (!p.success) return fallar(p.error);
    postgres = {
      host: p.data.PGHOST,
      puerto: p.data.PGPORT,
      base: p.data.PGDATABASE,
      usuario: p.data.PGUSER,
      clave: p.data.PGPASSWORD,
    };
  }
  if (c.HORTA_PILOTO_ESCRITURA && (c.APP_MODE !== 'postgres' || postgres?.base !== 'horta_dashboard_prueba' || postgres.usuario !== 'horta_dash_prueba_lectura' || !['127.0.0.1','localhost','::1'].includes(postgres.host) || !['127.0.0.1','localhost'].includes(c.HOST))) {
    throw new Error('El modo piloto de escritura solo está permitido en la copia local.');
  }
  const locales = ['127.0.0.1', 'localhost'];
  const origenes = c.ALLOWED_ORIGINS
    ? c.ALLOWED_ORIGINS.split(',')
        .map((o) => o.trim().replace(/\/$/, ''))
        .filter(Boolean)
    : locales.flatMap((h) => [`http://${h}:${c.FRONTEND_PORT}`, `http://${h}:${c.BACKEND_PORT}`]);
  return {
    modo: c.APP_MODE,
    host: c.HOST,
    puerto: c.BACKEND_PORT,
    origenes,
    hostsPermitidos: [...new Set(origenes.map((o) => new URL(o).host))],
    cookieSegura: c.COOKIE_SECURE,
    inactividadMs: c.SESSION_IDLE_MINUTES * 60_000,
    sesionMaximaMs: c.SESSION_MAX_HOURS * 3_600_000,
    // Los datos de cada modo viven en carpetas distintas: nunca se mezclan.
    carpetaDatos: resolve(process.cwd(), c.DATA_DIR, c.APP_MODE),
    tokenIntegracion: c.N8N_API_TOKEN || null,
    integracionEnDemo: false,
    pilotoEscritura: c.HORTA_PILOTO_ESCRITURA,
    postgres,
  };
}
