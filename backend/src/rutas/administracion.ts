import { z } from 'zod';
import {
  LISTA_PERMISOS,
  NOMBRE_ROL,
  PERMISOS,
  PERMISOS_POR_ROL,
  ROLES,
  type Permiso,
} from '../../../shared/permisos';
import { ZONA } from '../../../shared/formato';
import { noEncontrado, regla } from '../errores';
import { definir, type Ruta } from '../http/nucleo';
import { publico } from '../seguridad/usuarios';
import { entradaDe, verificarCadena } from '../servicios/auditoria';
import { leer, textoCorto, version } from './comun';

const permisos = z.array(z.enum(LISTA_PERMISOS as [Permiso, ...Permiso[]])).max(LISTA_PERMISOS.length);
const datos = {
  nombre: textoCorto,
  rol: z.enum(ROLES),
  areaId: z.string().max(60).nullable().optional(),
  permisosAdicionales: permisos.default([]),
  permisosRevocados: permisos.default([]),
};

export const rutasAdministracion: Ruta[] = [
  definir({
    metodo: 'GET',
    ruta: '/configuracion',
    etiqueta: 'Configuración',
    resumen: 'Estado del sistema e integraciones (sin credenciales)',
    permiso: 'configuracion.ver',
    manejar: async (p) => {
      const { app } = p;
      const salud = await app.almacen.salud();
      const { completo } = await leer(p);
      const demo = app.config.modo === 'demo';
      return {
        json: {
          modo: app.config.modo,
          soloLectura: app.almacen.soloLectura,
          finanzas: app.almacen.finanzasDisponibles,
          datosGenerados: completo.meta.generadoEn,
          zonaHoraria: ZONA,
          almacenamiento: salud,
          seguridad: {
            cookieSegura: app.config.cookieSegura,
            minutosInactividad: app.config.inactividadMs / 60000,
            horasMaximas: app.config.sesionMaximaMs / 3600000,
            origenes: app.config.origenes,
            escucha: app.config.host,
          },
          auditoria: { ...verificarCadena(completo.auditoria), registros: completo.auditoria.length },
          integraciones: [
            {
              nombre: 'PostgreSQL (HORTA IA)',
              estado: demo
                ? 'No conectado (modo DEMO)'
                : salud.disponible
                  ? (app.config.pilotoEscritura ? 'Escritura en copia de prueba' : 'Lectura mediante vistas de contrato')
                  : 'Sin conexión',
            },
            {
              nombre: 'n8n · notificaciones',
              estado: app.config.pilotoEscritura ? 'Simulación, sin WhatsApp real' : app.config.tokenIntegracion && !demo ? 'Contrato habilitado' : 'No habilitada',
            },
            { nombre: 'WhatsApp Cloud API', estado: 'El dashboard no envía mensajes: lo hará n8n' },
            { nombre: 'Google Sheets', estado: 'Sin conexión directa: la sincronización sigue en n8n' },
            {
              nombre: 'Google Drive',
              estado: demo ? 'Documentos ficticios' : 'Enlaces autorizados desde la base de datos',
            },
          ],
        },
      };
    },
  }),
  definir({
    metodo: 'GET',
    ruta: '/usuarios',
    etiqueta: 'Usuarios',
    resumen: 'Usuarios, roles y catálogo de permisos',
    permiso: 'usuarios.gestionar',
    manejar: (p) => ({
      json: {
        datos: p.app.usuarios.listar().map(publico),
        roles: ROLES.map((r) => ({ id: r, nombre: NOMBRE_ROL[r], permisos: PERMISOS_POR_ROL[r] })),
        permisos: PERMISOS,
      },
    }),
  }),
  definir({
    metodo: 'POST',
    ruta: '/usuarios',
    etiqueta: 'Usuarios',
    resumen: 'Crear usuario con contraseña temporal',
    permiso: 'usuarios.gestionar',
    cuerpo: z
      .object({ usuario: z.string().min(3).max(40), clave: z.string().min(1).max(200), ...datos })
      .strict(),
    manejar: async (p) => {
      const { clave, ...d } = p.cuerpo;
      const u = await p.app.usuarios.crear(d, clave, p.ctx.ahora, true);
      await p.app.almacen.registrarAuditoria(
        entradaDe(p.ctx, { accion: 'CREAR_USUARIO', entidad: 'usuario', entidadId: u.id, nuevo: publico(u) }),
      );
      return { estado: 201, json: publico(u) };
    },
  }),
  definir({
    metodo: 'PATCH',
    ruta: '/usuarios/:id',
    etiqueta: 'Usuarios',
    resumen: 'Modificar rol, permisos o estado',
    permiso: 'usuarios.gestionar',
    cuerpo: z.object({ ...datos, activo: z.boolean(), versionEsperada: version }).strict(),
    manejar: async (p) => {
      if (p.params.id === p.usuario.id) throw regla('No puede modificar su propio rol, permisos o estado.');
      const { versionEsperada, ...cambios } = p.cuerpo;
      const { antes, despues } = await p.app.usuarios.actualizar(p.params.id!, versionEsperada, cambios);
      p.app.sesiones.cerrarDeUsuario(despues.id);
      await p.app.almacen.registrarAuditoria(
        entradaDe(p.ctx, {
          accion: 'MODIFICAR_USUARIO',
          entidad: 'usuario',
          entidadId: despues.id,
          anterior: publico(antes),
          nuevo: publico(despues),
        }),
      );
      return { json: publico(despues) };
    },
  }),
  definir({
    metodo: 'POST',
    ruta: '/usuarios/:id/clave',
    etiqueta: 'Usuarios',
    resumen: 'Restablecer contraseña (temporal)',
    permiso: 'usuarios.gestionar',
    cuerpo: z.object({ clave: z.string().min(1).max(200) }).strict(),
    manejar: async (p) => {
      if (p.params.id === p.usuario.id) throw regla('Use "Cambiar contraseña" en su perfil.');
      if (!p.app.usuarios.porId(p.params.id!)) throw noEncontrado('El usuario');
      const u = await p.app.usuarios.cambiarClave(p.params.id!, p.cuerpo.clave, true);
      p.app.sesiones.cerrarDeUsuario(u.id);
      await p.app.almacen.registrarAuditoria(
        entradaDe(p.ctx, { accion: 'RESTABLECER_CLAVE', entidad: 'usuario', entidadId: u.id }),
      );
      return { json: { ok: true } };
    },
  }),
];
