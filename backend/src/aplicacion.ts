import { randomUUID } from 'node:crypto';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { permisosEfectivos } from '../../shared/permisos';
import type { Config } from './config';
import { ErrorApp } from './errores';
import { estatico } from './http/estaticos';
import {
  cookies,
  enviar,
  leerCuerpo,
  validar,
  type Peticion,
  type Respuesta,
  type Ruta,
} from './http/nucleo';
import type { Almacen } from './repos/almacen';
import { rutas } from './rutas';
import { Limitador } from './seguridad/limitador';
import { iguales, Sesiones } from './seguridad/sesiones';
import type { AlmacenUsuarios, Usuario } from './seguridad/usuarios';
import { entradaDe } from './servicios/auditoria';
import type { Contexto } from './servicios/contexto';

export const PREFIJO = '/api/v1';
export const COOKIE = 'horta_sid';

export interface Aplicacion {
  config: Config;
  almacen: Almacen;
  usuarios: AlmacenUsuarios;
  sesiones: Sesiones;
  limitadorCuenta: Limitador;
  limitadorOrigen: Limitador;
  reloj: () => Date;
  carpetaWeb: string | null;
  registrar: (linea: string) => void;
}

export interface Opciones {
  config: Config;
  almacen: Almacen;
  usuarios: AlmacenUsuarios;
  reloj?: () => Date;
  carpetaWeb?: string | null;
  registrar?: (linea: string) => void;
}

const compilar = () =>
  rutas
    .map((r) => ({
      ruta: r,
      patron: new RegExp(`^${r.ruta.replace(/:[a-zA-Z]+/g, (m) => `(?<${m.slice(1)}>[^/]{1,80})`)}$`),
      // Las rutas literales tienen prioridad sobre las que llevan parámetros.
      parametros: (r.ruta.match(/:/g) ?? []).length,
    }))
    .sort((a, b) => a.parametros - b.parametros);
// Se compila al primer uso: así el orden de importación de los módulos no importa.
let compiladas: ReturnType<typeof compilar> | null = null;

export const ocultarSensibles = (s: string): string =>
  s
    .replace(/(bearer\s+)\S+/gi, '$1[oculto]')
    .replace(/(password|clave|token|secret)(["']?\s*[:=]\s*["']?)[^\s"',}]+/gi, '$1$2[oculto]')
    .replace(/\+?\d{8,}/g, '[número oculto]');

export function contextoDe(app: Aplicacion, u: Usuario, correlacionId: string): Contexto {
  return {
    actor: {
      id: u.id,
      nombre: u.nombre,
      rol: u.rol,
      areaId: u.areaId,
      permisos: permisosEfectivos(u.rol, u.permisosAdicionales, u.permisosRevocados),
    },
    ahora: app.reloj(),
    correlacionId,
  };
}

const AUDITAR_RECHAZO = new Set([
  'SIN_PERMISO',
  'CSRF',
  'REGLA_NEGOCIO',
  'PERIODO_CERRADO',
  'DUPLICADO',
  'CONFLICTO_VERSION',
  'CONFLICTO_IDEMPOTENCIA',
]);

async function atender(app: Aplicacion, req: IncomingMessage, res: ServerResponse): Promise<void> {
  const correlacionId = randomUUID();
  const extra: Record<string, string> = { 'X-Correlation-Id': correlacionId };
  if (app.config.cookieSegura) extra['Strict-Transport-Security'] = 'max-age=31536000';
  let ruta: Ruta | undefined;
  let ctx: Contexto | undefined;
  let params: Record<string, string> = {};
  try {
    // Protección contra DNS rebinding: solo se responde a los nombres configurados.
    if (!app.config.hostsPermitidos.includes(String(req.headers.host ?? ''))) {
      throw new ErrorApp('ORIGEN_NO_PERMITIDO', 'Dirección de acceso no autorizada. Revise ALLOWED_ORIGINS.');
    }
    const url = new URL(req.url ?? '/', 'http://interno');
    const origen = req.headers.origin;
    if (origen) {
      if (!app.config.origenes.includes(origen)) {
        throw new ErrorApp('ORIGEN_NO_PERMITIDO', 'Origen no autorizado.');
      }
      Object.assign(extra, {
        'Access-Control-Allow-Origin': origen,
        'Access-Control-Allow-Credentials': 'true',
        'Access-Control-Expose-Headers': 'X-Correlation-Id, Content-Disposition',
        Vary: 'Origin',
      });
    }
    if (!url.pathname.startsWith(`${PREFIJO}/`)) {
      const r = req.method === 'GET' && app.carpetaWeb ? estatico(app.carpetaWeb, url.pathname) : null;
      if (!r) throw new ErrorApp('NO_ENCONTRADO', 'No existe.');
      enviar(res, r, extra);
      return;
    }
    if (req.method === 'OPTIONS') {
      enviar(
        res,
        { estado: 204 },
        {
          ...extra,
          'Access-Control-Allow-Methods': 'GET, POST, PATCH',
          'Access-Control-Allow-Headers': 'Content-Type, X-CSRF-Token, Idempotency-Key',
        },
      );
      return;
    }
    const camino = url.pathname.slice(PREFIJO.length);
    let coincidencia: RegExpExecArray | null = null;
    compiladas ??= compilar();
    for (const c of compiladas) {
      if (c.ruta.metodo !== req.method) continue;
      coincidencia = c.patron.exec(camino);
      if (coincidencia) {
        ruta = c.ruta;
        break;
      }
    }
    if (!ruta || !coincidencia) throw new ErrorApp('NO_ENCONTRADO', 'El recurso solicitado no existe.');
    try {
      params = Object.fromEntries(
        Object.entries(coincidencia.groups ?? {}).map(([k, v]) => [k, decodeURIComponent(v)]),
      );
    } catch {
      throw new ErrorApp('VALIDACION', 'Dirección mal formada.');
    }

    const ip = req.socket.remoteAddress ?? 'desconocida';
    let usuario: Usuario | undefined;
    let tokenSesion = '';
    let csrf = '';
    const acceso = ruta.acceso ?? 'sesion';
    if (acceso === 'integracion') {
      const habilitada =
        app.config.tokenIntegracion !== null && (app.config.modo !== 'demo' || app.config.integracionEnDemo);
      if (app.config.pilotoEscritura && !['/integraciones/n8n/piloto/ciclo','/integraciones/n8n/piloto/sincronizar-comprobantes'].includes(camino)) throw new ErrorApp('NO_ENCONTRADO', 'Solo se permite la integración simulada del piloto.');
      if (!habilitada) throw new ErrorApp('NO_ENCONTRADO', 'La integración no está habilitada.');
      const enviado = /^Bearer (.+)$/.exec(String(req.headers.authorization ?? ''))?.[1] ?? '';
      const clave = `integracion:${ip}`;
      if (app.limitadorOrigen.espera(clave, app.reloj().getTime())) {
        throw new ErrorApp('DEMASIADOS_INTENTOS', 'Demasiados intentos.');
      }
      if (!iguales(enviado, app.config.tokenIntegracion!)) {
        app.limitadorOrigen.registrarFallo(clave, app.reloj().getTime());
        throw new ErrorApp('NO_AUTENTICADO', 'Credencial de integración inválida.');
      }
      ctx = {
        actor: { id: 'n8n', nombre: 'Integración n8n', rol: 'SISTEMA', areaId: null, permisos: [] },
        ahora: app.reloj(),
        correlacionId,
      };
    } else if (acceso === 'sesion') {
      tokenSesion = cookies(req)[COOKIE] ?? '';
      const automatica = req.headers['x-consulta-automatica'] === '1';
      const sesion = tokenSesion
        ? app.sesiones.obtener(tokenSesion, app.reloj().getTime(), !automatica)
        : null;
      usuario = sesion ? app.usuarios.porId(sesion.usuarioId) : undefined;
      if (!sesion || !usuario || !usuario.activo || usuario.version !== sesion.versionUsuario) {
        throw new ErrorApp('NO_AUTENTICADO', 'La sesión no es válida o expiró. Vuelva a ingresar.');
      }
      csrf = sesion.csrf;
      ctx = contextoDe(app, usuario, correlacionId);
      if (req.method !== 'GET' && !iguales(String(req.headers['x-csrf-token'] ?? ''), csrf)) {
        throw new ErrorApp('CSRF', 'No fue posible verificar la solicitud. Recargue la página.');
      }
      if (usuario.debeCambiarClave && !ruta.sinCambioClave) {
        throw new ErrorApp('CAMBIO_CLAVE_REQUERIDO', 'Debe cambiar su contraseña antes de continuar.');
      }
      if (ruta.permiso && !ctx.actor.permisos.includes(ruta.permiso)) {
        throw new ErrorApp('SIN_PERMISO', 'No tiene permiso para realizar esta acción.');
      }
    }
    if (ruta.finanzas && !app.almacen.finanzasDisponibles) {
      throw new ErrorApp('SOLO_LECTURA', 'El módulo financiero aún no está habilitado sobre PostgreSQL.');
    }
    if (ruta.escritura && app.almacen.soloLectura) {
      throw new ErrorApp(
        'SOLO_LECTURA',
        'El sistema está en modo de solo lectura. No se realizaron cambios.',
      );
    }
    if (ruta.idempotente && !/^[A-Za-z0-9_-]{8,100}$/.test(String(req.headers['idempotency-key'] ?? ''))) {
      throw new ErrorApp('VALIDACION', 'Falta la cabecera Idempotency-Key.');
    }
    const consulta = ruta.consulta ? validar(ruta.consulta, Object.fromEntries(url.searchParams)) : undefined;
    const crudo = req.method === 'GET' ? undefined : await leerCuerpo(req);
    const cuerpo = ruta.cuerpo ? validar(ruta.cuerpo, crudo) : undefined;
    const peticion: Peticion = {
      app,
      ctx: ctx as Contexto,
      usuario: usuario as Usuario,
      params,
      cuerpo,
      consulta,
      req,
      ip,
      tokenSesion,
      csrf,
    };
    const respuesta: Respuesta = await ruta.manejar(peticion);
    enviar(res, respuesta, extra);
  } catch (error) {
    const e =
      error instanceof ErrorApp ? error : new ErrorApp('ERROR_INTERNO', 'Ocurrió un error inesperado.');
    if (!(error instanceof ErrorApp)) {
      app.registrar(`[${correlacionId}] ${ocultarSensibles(String((error as Error)?.stack ?? error))}`);
    }
    if (ctx && ruta && AUDITAR_RECHAZO.has(e.codigo) && req.method !== 'GET') {
      await app.almacen
        .registrarAuditoria(
          entradaDe(
            ctx,
            {
              accion: `${req.method} ${ruta.ruta}`,
              entidad: ruta.etiqueta,
              entidadId: Object.values(params)[0] ?? '-',
              motivo: `${e.codigo}: ${e.message}`,
            },
            'RECHAZADO',
          ),
        )
        .catch(() => app.registrar(`[${correlacionId}] No fue posible auditar el rechazo.`));
    }
    if (!res.headersSent) {
      enviar(
        res,
        {
          estado: e.estadoHttp,
          json: { error: { codigo: e.codigo, mensaje: e.message, detalles: e.detalles, correlacionId } },
        },
        extra,
      );
    } else res.end();
  }
}

export function crearAplicacion(o: Opciones): { app: Aplicacion; servidor: Server } {
  const app: Aplicacion = {
    config: o.config,
    almacen: o.almacen,
    usuarios: o.usuarios,
    sesiones: new Sesiones(o.config.inactividadMs, o.config.sesionMaximaMs),
    limitadorCuenta: new Limitador(5, 15 * 60_000),
    limitadorOrigen: new Limitador(30, 15 * 60_000),
    reloj: o.reloj ?? (() => new Date()),
    carpetaWeb: o.carpetaWeb ?? null,
    registrar: o.registrar ?? ((l) => console.error(l)),
  };
  const servidor = createServer((req, res) => void atender(app, req, res));
  servidor.requestTimeout = 30_000;
  servidor.headersTimeout = 15_000;
  return { app, servidor };
}
