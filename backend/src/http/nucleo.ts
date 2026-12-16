import type { IncomingMessage, ServerResponse } from 'node:http';
import type { z } from 'zod';
import type { Permiso } from '../../../shared/permisos';
import type { Aplicacion } from '../aplicacion';
import { ErrorApp } from '../errores';
import type { Usuario } from '../seguridad/usuarios';
import type { Contexto } from '../servicios/contexto';

export interface Respuesta {
  estado?: number;
  json?: unknown;
  archivo?: { contenido: Buffer; tipo: string; nombre?: string; enLinea?: boolean };
  cabeceras?: Record<string, string | string[]>;
}

export interface Peticion<C = unknown, Q = unknown> {
  app: Aplicacion;
  ctx: Contexto;
  usuario: Usuario;
  params: Record<string, string>;
  cuerpo: C;
  consulta: Q;
  req: IncomingMessage;
  ip: string;
  tokenSesion: string;
  csrf: string;
}

export interface Ruta {
  metodo: 'GET' | 'POST' | 'PATCH';
  ruta: string;
  etiqueta: string;
  resumen: string;
  /** null = basta con estar autenticado. */
  permiso: Permiso | null;
  acceso?: 'publico' | 'sesion' | 'integracion';
  cuerpo?: z.ZodTypeAny;
  consulta?: z.ZodTypeAny;
  /** Exige cabecera Idempotency-Key y repite la misma respuesta ante reintentos. */
  idempotente?: boolean;
  /** Modifica datos de negocio: bloqueada en modo de solo lectura. */
  escritura?: boolean;
  /** Requiere el módulo financiero (no disponible en PostgreSQL de solo lectura). */
  finanzas?: boolean;
  /** Permitida aunque el usuario deba cambiar su contraseña. */
  sinCambioClave?: boolean;
  manejar: (p: Peticion<any, any>) => Promise<Respuesta> | Respuesta;
}

export function definir<C extends z.ZodTypeAny = z.ZodUndefined, Q extends z.ZodTypeAny = z.ZodUndefined>(
  r: Omit<Ruta, 'manejar' | 'cuerpo' | 'consulta'> & {
    cuerpo?: C;
    consulta?: Q;
    manejar: (p: Peticion<z.output<C>, z.output<Q>>) => Promise<Respuesta> | Respuesta;
  },
): Ruta {
  return r as unknown as Ruta;
}

export function validar<T extends z.ZodTypeAny>(esquema: T, valor: unknown): z.output<T> {
  const r = esquema.safeParse(valor);
  if (r.success) return r.data;
  const campos: Record<string, string> = {};
  for (const i of r.error.issues) campos[i.path.join('.') || '_'] ??= i.message;
  const detalle = Object.entries(campos)
    .map(([k, v]) => (k === '_' ? v : `${k}: ${v}`))
    .join(' · ');
  throw new ErrorApp('VALIDACION', `Revise los datos ingresados. ${detalle}`, { campos });
}

export const LIMITE_CUERPO = 64 * 1024;

export async function leerCuerpo(req: IncomingMessage): Promise<unknown> {
  const trozos: Buffer[] = [];
  let total = 0;
  let excedido = false;
  for await (const trozo of req) {
    total += (trozo as Buffer).length;
    if (total > LIMITE_CUERPO) excedido = true;
    else trozos.push(trozo as Buffer);
    if (total > LIMITE_CUERPO * 16) break;
  }
  if (excedido) throw new ErrorApp('CARGA_EXCESIVA', 'La solicitud es demasiado grande.');
  if (!total) return {};
  if (
    !String(req.headers['content-type'] ?? '')
      .toLowerCase()
      .startsWith('application/json')
  ) {
    throw new ErrorApp('VALIDACION', 'El contenido debe enviarse como application/json.');
  }
  try {
    return JSON.parse(Buffer.concat(trozos).toString('utf8'));
  } catch {
    throw new ErrorApp('VALIDACION', 'El contenido no es un JSON válido.');
  }
}

export function cookies(req: IncomingMessage): Record<string, string> {
  const salida: Record<string, string> = {};
  for (const parte of (req.headers.cookie ?? '').split(';')) {
    const i = parte.indexOf('=');
    if (i > 0) salida[parte.slice(0, i).trim()] = parte.slice(i + 1).trim();
  }
  return salida;
}

export const CABECERAS_SEGURIDAD: Record<string, string> = {
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; connect-src 'self'; frame-src https://drive.google.com; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'",
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
};

export function enviar(res: ServerResponse, r: Respuesta, extra: Record<string, string>): void {
  const cabeceras: Record<string, string | string[]> = {
    ...CABECERAS_SEGURIDAD,
    'Cache-Control': 'no-store',
    ...extra,
    ...r.cabeceras,
  };
  let cuerpo: Buffer;
  if (r.archivo) {
    cuerpo = r.archivo.contenido;
    cabeceras['Content-Type'] = r.archivo.tipo;
    if (r.archivo.nombre) {
      cabeceras['Content-Disposition'] =
        `${r.archivo.enLinea ? 'inline' : 'attachment'}; filename="${r.archivo.nombre.replace(/[^\w.-]/g, '_')}"`;
    }
  } else {
    cuerpo = Buffer.from(JSON.stringify(r.json ?? {}), 'utf8');
    cabeceras['Content-Type'] = 'application/json; charset=utf-8';
  }
  res.writeHead(r.estado ?? 200, { ...cabeceras, 'Content-Length': String(cuerpo.length) });
  res.end(cuerpo);
}