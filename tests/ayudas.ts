/** Utilidades de prueba: aplicación real en memoria, con usuarios de contraseña aleatoria. */
import { resolve } from 'node:path';
import { crearAplicacion } from '../backend/src/aplicacion';
import { leerConfig, type Config } from '../backend/src/config';
import { AlmacenDemo } from '../backend/src/repos/demo/almacenDemo';
import { crearSemilla } from '../backend/src/repos/demo/semilla';
import { claveAleatoria } from '../backend/src/seguridad/password';
import { AlmacenUsuarios } from '../backend/src/seguridad/usuarios';
import type { Rol } from '../shared/permisos';

export const AHORA = new Date('2026-11-30T15:00:00Z');
export const NOMBRES = ['superadmin', 'admin', 'finanzas', 'jefe', 'auditor'] as const;
export type Nombre = (typeof NOMBRES)[number];
const ROL: Record<Nombre, Rol> = {
  superadmin: 'SUPERADMIN',
  admin: 'ADMINISTRACION',
  finanzas: 'FINANZAS',
  jefe: 'JEFE_AREA',
  auditor: 'AUDITOR',
};

export interface Cliente {
  get(ruta: string): Promise<Contestacion>;
  post(
    ruta: string,
    cuerpo?: unknown,
    opciones?: { clave?: string; cabeceras?: Record<string, string> },
  ): Promise<Contestacion>;
  csrf: string;
  cookie: string;
}
export interface Contestacion {
  estado: number;
  datos: any;
  cabeceras: Headers;
  bytes: Buffer;
}

export async function levantar(
  o: { reloj?: () => Date; web?: boolean; config?: Partial<Config>; puerto?: number } = {},
) {
  const reloj = o.reloj ?? (() => AHORA);
  const almacen = new AlmacenDemo(null, () => crearSemilla(reloj()));
  const usuarios = new AlmacenUsuarios(null);
  const claves = {} as Record<Nombre, string>;
  const areaJefe = (await almacen.leer()).areas[0]!.id;
  for (const n of NOMBRES) {
    claves[n] = claveAleatoria();
    await usuarios.crear(
      { usuario: n, nombre: `Usuario ${n}`, rol: ROL[n], areaId: n === 'jefe' ? areaJefe : null },
      claves[n],
      reloj(),
      false,
    );
  }
  const config: Config = { ...leerConfig({}), ...o.config };
  const registro: string[] = [];
  const { app, servidor } = crearAplicacion({
    config,
    almacen,
    usuarios,
    reloj,
    registrar: (l) => registro.push(l),
    carpetaWeb: o.web ? resolve(import.meta.dirname, '../dist/web') : null,
  });
  await new Promise<void>((ok) => servidor.listen(0, '127.0.0.1', ok));
  const puerto = (servidor.address() as { port: number }).port;
  const base = `http://127.0.0.1:${puerto}`;
  config.origenes.push(base);
  config.hostsPermitidos.push(`127.0.0.1:${puerto}`);

  function cliente(): Cliente {
    const c: Cliente = {
      csrf: '',
      cookie: '',
      get: (ruta) => pedir('GET', ruta),
      post: (ruta, cuerpo = {}, op = {}) => pedir('POST', ruta, cuerpo, op),
    };
    async function pedir(
      metodo: string,
      ruta: string,
      cuerpo?: unknown,
      op: { clave?: string; cabeceras?: Record<string, string> } = {},
    ) {
      const cabeceras: Record<string, string> = {};
      if (c.cookie) cabeceras.Cookie = c.cookie;
      if (metodo !== 'GET') {
        cabeceras['Content-Type'] = 'application/json';
        if (c.csrf) cabeceras['X-CSRF-Token'] = c.csrf;
        cabeceras['Idempotency-Key'] = op.clave ?? crypto.randomUUID();
      }
      const r = await fetch(`${base}/api/v1${ruta}`, {
        method: metodo,
        headers: { ...cabeceras, ...op.cabeceras },
        body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
      });
      const bytes = Buffer.from(await r.arrayBuffer());
      const json = r.headers.get('content-type')?.includes('json');
      const nueva = r.headers.get('set-cookie');
      if (nueva) c.cookie = nueva.split(';')[0]!;
      const datos = json ? JSON.parse(bytes.toString('utf8')) : null;
      if (datos?.csrf) c.csrf = datos.csrf;
      return { estado: r.status, datos, cabeceras: r.headers, bytes };
    }
    return c;
  }

  async function como(n: Nombre): Promise<Cliente> {
    const c = cliente();
    const r = await c.post('/auth/login', { usuario: n, clave: claves[n] });
    if (r.estado !== 200) throw new Error(`No fue posible iniciar sesión como ${n}: ${r.estado}`);
    return c;
  }

  return {
    app,
    almacen,
    usuarios,
    claves,
    base,
    registro,
    cliente,
    como,
    cerrar: () =>
      new Promise<void>((ok) => {
        servidor.closeAllConnections();
        servidor.close(() => ok());
      }),
  };
}
export type Entorno = Awaited<ReturnType<typeof levantar>>;
