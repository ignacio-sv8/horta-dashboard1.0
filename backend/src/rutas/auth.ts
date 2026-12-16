import { z } from 'zod';
import { COOKIE, contextoDe, type Aplicacion } from '../aplicacion';
import { ErrorApp } from '../errores';
import { definir, type Respuesta, type Ruta } from '../http/nucleo';
import { crearHash, verificarClave } from '../seguridad/password';
import { normalizarUsuario, publico, type Usuario } from '../seguridad/usuarios';
import { entradaDe } from '../servicios/auditoria';

let hashSenuelo: Promise<string> | null = null;

function cookie(app: Aplicacion, valor: string, maximo: number): string {
  return `${COOKIE}=${valor}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maximo}${app.config.cookieSegura ? '; Secure' : ''}`;
}

export function datosSesion(app: Aplicacion, u: Usuario, csrf: string) {
  return {
    usuario: publico(u),
    csrf,
    modo: app.config.modo,
    capacidades: { escritura: !app.almacen.soloLectura, finanzas: app.almacen.finanzasDisponibles },
  };
}

function iniciar(app: Aplicacion, u: Usuario): Respuesta {
  const { token, sesion } = app.sesiones.crear(u.id, u.version, app.reloj().getTime());
  return {
    json: datosSesion(app, u, sesion.csrf),
    cabeceras: { 'Set-Cookie': cookie(app, token, Math.floor(app.config.sesionMaximaMs / 1000)) },
  };
}

export const rutasAuth: Ruta[] = [
  definir({
    metodo: 'POST',
    ruta: '/auth/login',
    etiqueta: 'Autenticación',
    resumen: 'Iniciar sesión',
    permiso: null,
    acceso: 'publico',
    cuerpo: z.object({ usuario: z.string().min(1).max(60), clave: z.string().min(1).max(200) }).strict(),
    manejar: async ({ app, cuerpo, ip, ctx: _ctx, req }) => {
      // Exigir JSON impide que un formulario de otro sitio inicie sesión (CSRF de login).
      if (!String(req.headers['content-type'] ?? '').startsWith('application/json')) {
        throw new ErrorApp('VALIDACION', 'El contenido debe enviarse como application/json.');
      }
      const ahora = app.reloj().getTime();
      const nombre = normalizarUsuario(cuerpo.usuario);
      const cuenta = `${ip}|${nombre}`;
      const espera = Math.max(
        app.limitadorCuenta.espera(cuenta, ahora),
        app.limitadorOrigen.espera(ip, ahora),
      );
      if (espera) {
        throw new ErrorApp(
          'DEMASIADOS_INTENTOS',
          `Demasiados intentos. Espere ${Math.ceil(espera / 60)} minuto(s).`,
          {
            segundos: espera,
          },
        );
      }
      // El intento se cuenta ANTES de verificar, para que no se eviten límites con peticiones simultáneas.
      app.limitadorCuenta.registrarFallo(cuenta, ahora);
      app.limitadorOrigen.registrarFallo(ip, ahora);
      const u = app.usuarios.porNombre(nombre);
      hashSenuelo ??= crearHash('clave-inexistente-de-relleno');
      const correcta = await verificarClave(cuerpo.clave, u?.hash ?? (await hashSenuelo));
      const valido = correcta && u !== undefined && u.activo;
      await app.almacen
        .registrarAuditoria({
          fecha: app.reloj().toISOString(),
          usuarioId: u?.id ?? '-',
          usuario: u?.nombre ?? 'Desconocido',
          rol: u?.rol ?? '-',
          accion: valido ? 'INICIO_SESION' : 'INICIO_SESION_FALLIDO',
          entidad: 'sesion',
          entidadId: u?.id ?? '-',
          anterior: null,
          nuevo: null,
          motivo: null,
          resultado: valido ? 'OK' : 'RECHAZADO',
          correlacionId: crypto.randomUUID(),
        })
        .catch(() => app.registrar('No fue posible auditar el inicio de sesión.'));
      if (!valido) throw new ErrorApp('NO_AUTENTICADO', 'Usuario o contraseña incorrectos.');
      app.limitadorCuenta.limpiar(cuenta);
      app.limitadorOrigen.limpiar(ip);
      await app.usuarios.marcarAcceso(u.id, app.reloj());
      return iniciar(app, app.usuarios.porId(u.id)!);
    },
  }),
  definir({
    metodo: 'GET',
    ruta: '/auth/sesion',
    etiqueta: 'Autenticación',
    resumen: 'Sesión actual y token CSRF',
    permiso: null,
    sinCambioClave: true,
    manejar: ({ app, usuario, csrf }) => ({ json: datosSesion(app, usuario, csrf) }),
  }),
  definir({
    metodo: 'POST',
    ruta: '/auth/logout',
    etiqueta: 'Autenticación',
    resumen: 'Cerrar sesión',
    permiso: null,
    sinCambioClave: true,
    manejar: async ({ app, tokenSesion, ctx }) => {
      app.sesiones.cerrar(tokenSesion);
      await app.almacen
        .registrarAuditoria(
          entradaDe(ctx, { accion: 'CIERRE_SESION', entidad: 'sesion', entidadId: ctx.actor.id }),
        )
        .catch(() => app.registrar('No fue posible auditar el cierre de sesión.'));
      return { json: { ok: true }, cabeceras: { 'Set-Cookie': cookie(app, '', 0) } };
    },
  }),
  definir({
    metodo: 'POST',
    ruta: '/auth/clave',
    etiqueta: 'Autenticación',
    resumen: 'Cambiar la propia contraseña',
    permiso: null,
    sinCambioClave: true,
    cuerpo: z.object({ actual: z.string().min(1).max(200), nueva: z.string().min(1).max(200) }).strict(),
    manejar: async ({ app, usuario, cuerpo }) => {
      const ahora = app.reloj().getTime();
      const limite = `clave|${usuario.id}`;
      if (app.limitadorCuenta.espera(limite, ahora))
        throw new ErrorApp('DEMASIADOS_INTENTOS', 'Demasiados intentos.');
      if (!(await verificarClave(cuerpo.actual, usuario.hash))) {
        app.limitadorCuenta.registrarFallo(limite, ahora);
        throw new ErrorApp('VALIDACION', 'La contraseña actual no es correcta.', {
          campos: { actual: 'Incorrecta.' },
        });
      }
      if (cuerpo.actual === cuerpo.nueva)
        throw new ErrorApp('VALIDACION', 'La contraseña nueva debe ser distinta.');
      const u = await app.usuarios.cambiarClave(usuario.id, cuerpo.nueva, false);
      app.sesiones.cerrarDeUsuario(u.id);
      await app.almacen
        .registrarAuditoria(
          entradaDe(contextoDe(app, u, crypto.randomUUID()), {
            accion: 'CAMBIAR_CLAVE',
            entidad: 'usuario',
            entidadId: u.id,
          }),
        )
        .catch(() => app.registrar('No fue posible auditar el cambio de contraseña.'));
      return iniciar(app, u);
    },
  }),
  definir({
    metodo: 'GET',
    ruta: '/perfil',
    etiqueta: 'Perfil',
    resumen: 'Datos y permisos del usuario autenticado',
    permiso: null,
    manejar: ({ usuario }) => ({ json: publico(usuario) }),
  }),
];
