import { z } from 'zod';
import { enmascararTelefono, fecha, fechaHora, fechaLocal } from '../../../shared/formato';
import { texto } from '../../../shared/etiquetas';
import {
  ESTADOS_INCIDENCIA,
  ESTADOS_NOTIFICACION,
  NATURALEZAS_INCIDENCIA,
  SEVERIDADES,
} from '../../../shared/tipos';
import { ErrorApp, noEncontrado } from '../errores';
import { definir, type Ruta } from '../http/nucleo';
import { auditar, entradaDe, verificarCadena } from '../servicios/auditoria';
import { enPeriodo, esquemaFiltros, fechaIso, type Filtros } from '../servicios/filtros';
import { generarCsv } from '../servicios/exportar/csv';
import { generarPdf } from '../servicios/exportar/pdf';
import { generarXlsx } from '../servicios/exportar/xlsx';
import { gestionarIncidencia } from '../servicios/incidencias';
import { exigirExportacion, generarInforme, informesDisponibles } from '../servicios/informes';
import { esquemaLista, paginar } from '../servicios/listas';
import { MAXIMO_INTENTOS, reclamar, registrarResultado, reintentar } from '../servicios/notificaciones';
import { indices } from '../servicios/presentacion';
import { identificador, leer, operar, resumen, version } from './comun';

function describirFiltros(f: Filtros, e: Awaited<ReturnType<typeof leer>>['completo']) {
  const ix = indices(e);
  const periodo =
    [
      f.anio ? `año ${f.anio}` : '',
      f.mes ? `mes ${f.mes}` : '',
      f.desde ? `desde ${fecha(f.desde)}` : '',
      f.hasta ? `hasta ${fecha(f.hasta)}` : '',
    ]
      .filter(Boolean)
      .join(', ') || 'Todo el historial';
  const filtros =
    [
      f.eventoId ? `Evento: ${ix.eventos.get(f.eventoId)?.nombre ?? f.eventoId}` : '',
      f.areaId ? `Área: ${ix.areas.get(f.areaId)?.nombre ?? f.areaId}` : '',
      f.trabajadorId ? `Trabajador: ${ix.trabajadores.get(f.trabajadorId)?.nombre ?? f.trabajadorId}` : '',
      f.categoria ? `Categoría: ${f.categoria}` : '',
      f.estadoFinanciero
        ? `Estado: ${f.estadoFinanciero === 'POR_REVISAR' ? 'Por revisar' : texto('financiero', f.estadoFinanciero)}`
        : '',
      f.origen ? `Origen: ${texto('origen', f.origen)}` : '',
    ]
      .filter(Boolean)
      .join(' · ') || 'Sin filtros adicionales';
  return { periodo, filtros };
}

export const rutasOperacion: Ruta[] = [
  definir({
    metodo: 'GET',
    ruta: '/incidencias',
    etiqueta: 'Incidencias',
    resumen: 'Listado de incidencias',
    permiso: 'incidencias.ver',
    consulta: esquemaLista.extend({
      estado: z.enum(ESTADOS_INCIDENCIA).optional(),
      severidad: z.enum(SEVERIDADES).optional(),
      naturaleza: z.enum(NATURALEZAS_INCIDENCIA).optional(),
      vista: z.enum(['ABIERTAS']).optional(),
    }),
    manejar: async (p) => {
      const { completo, vista } = await leer(p);
      const q = p.consulta;
      const ix = indices(completo);
      const peso = { BAJA: 1, MEDIA: 2, ALTA: 3, CRITICA: 4 };
      const filas = vista.incidencias
        .filter(
          (i) =>
            (!q.estado || i.estado === q.estado) &&
            (!q.severidad || i.severidad === q.severidad) &&
            (!q.naturaleza || i.naturaleza === q.naturaleza) &&
            (!q.vista || i.estado !== 'RESUELTA'),
        )
        .map((i) => ({
          ...i,
          peso: peso[i.severidad],
          trabajador: i.trabajadorId ? (ix.trabajadores.get(i.trabajadorId)?.nombre ?? '—') : null,
          evento: i.eventoId ? (ix.eventos.get(i.eventoId)?.nombre ?? '—') : null,
        }));
      return {
        json: paginar(filas, q, {
          buscarEn: ['id', 'tipo', 'trabajador', 'evento', 'comprobanteId', 'responsable'],
          ordenPorDefecto: 'fecha',
        }),
      };
    },
  }),
  definir({
    metodo: 'GET',
    ruta: '/incidencias/:id',
    etiqueta: 'Incidencias',
    resumen: 'Detalle de una incidencia',
    permiso: 'incidencias.ver',
    manejar: async (p) => {
      const { completo, vista } = await leer(p);
      const i = vista.incidencias.find((x) => x.id === p.params.id);
      if (!i) throw noEncontrado('La incidencia');
      const ix = indices(completo);
      return {
        json: {
          ...i,
          trabajador: i.trabajadorId ? (ix.trabajadores.get(i.trabajadorId)?.nombre ?? '—') : null,
          evento: i.eventoId ? (ix.eventos.get(i.eventoId)?.nombre ?? '—') : null,
        },
      };
    },
  }),
  definir({
    metodo: 'POST',
    ruta: '/incidencias/:id/gestion',
    etiqueta: 'Incidencias',
    resumen: 'Asignarse, comentar o resolver',
    permiso: 'incidencias.gestionar',
    escritura: true,
    idempotente: true,
    cuerpo: z
      .object({
        accion: z.enum(['ASIGNARME', 'COMENTAR', 'RESOLVER']),
        texto: z.string().max(500).optional(),
        versionEsperada: version,
      })
      .strict(),
    manejar: (p) => operar(p, (e) => resumen(gestionarIncidencia(e, p.ctx, p.params.id!, p.cuerpo))),
  }),
  definir({
    metodo: 'GET',
    ruta: '/notificaciones',
    etiqueta: 'Notificaciones',
    resumen: 'Cola de avisos de WhatsApp',
    permiso: 'notificaciones.ver',
    consulta: esquemaLista.extend({
      estado: z.enum(ESTADOS_NOTIFICACION).optional(),
      vista: z.enum(['ABIERTAS', 'PROBLEMAS']).optional(),
    }),
    manejar: async (p) => {
      const { completo, vista } = await leer(p);
      const q = p.consulta;
      const ix = indices(completo);
      const filas = vista.notificaciones
        .filter(
          (n) =>
            (!q.estado || n.estado === q.estado) &&
            (q.vista !== 'ABIERTAS' ||
              ['PENDIENTE', 'EN_PROCESO', 'FALLIDO', 'POR_VERIFICAR'].includes(n.estado)) &&
            (q.vista !== 'PROBLEMAS' || n.estado === 'FALLIDO' || n.estado === 'POR_VERIFICAR'),
        )
        .map(({ reclamo: _reclamo, clave: _clave, ...n }) => {
          const t = ix.trabajadores.get(n.trabajadorId);
          return {
            ...n,
            trabajador: t?.nombre ?? '—',
            telefono: t ? enmascararTelefono(t.telefono) : '—',
            numeroIntentos: n.intentos.length,
          };
        });
      return {
        json: {
          ...paginar(filas, q, {
            buscarEn: ['id', 'trabajador', 'mensaje', 'entidadId'],
            ordenPorDefecto: 'creadoEn',
          }),
          maximoIntentos: MAXIMO_INTENTOS,
        },
      };
    },
  }),
  definir({
    metodo: 'POST',
    ruta: '/notificaciones/:id/reintentar',
    etiqueta: 'Notificaciones',
    resumen: 'Volver a encolar un aviso fallido o por verificar',
    permiso: 'notificaciones.reintentar',
    escritura: true,
    idempotente: true,
    cuerpo: z.object({ versionEsperada: version, confirmaPosibleDuplicado: z.boolean().optional() }).strict(),
    manejar: (p) => operar(p, (e) => resumen(reintentar(e, p.ctx, p.params.id!, p.cuerpo))),
  }),
  definir({
    metodo: 'POST',
    ruta: '/notificaciones/simular-envio',
    etiqueta: 'Notificaciones',
    resumen: 'SOLO DEMO: procesa la cola sin enviar nada',
    permiso: 'notificaciones.reintentar',
    escritura: true,
    idempotente: true,
    cuerpo: z.object({ simularFalla: z.boolean() }).strict(),
    manejar: (p) => {
      if (p.app.config.modo !== 'demo' && !p.app.config.pilotoEscritura)
        throw new ErrorApp('NO_ENCONTRADO', 'Disponible únicamente en modo DEMO.');
      return operar(p, (e) => {
        const lote = reclamar(e, p.ctx, 50, 'simulador-demo');
        for (const m of lote) {
          registrarResultado(
            e,
            p.ctx,
            m.id,
            p.cuerpo.simularFalla
              ? { token: m.token, resultado: 'ERROR_TEMPORAL', error: 'Falla simulada de WhatsApp (DEMO)' }
              : { token: m.token, resultado: 'ENVIADO', idMensaje: `demo-${m.id}` },
          );
        }
        auditar(e, p.ctx, {
          accion: 'SIMULAR_ENVIO_DEMO',
          entidad: 'notificacion',
          entidadId: '-',
          nuevo: { procesadas: lote.length, falla: p.cuerpo.simularFalla },
        });
        return { procesadas: lote.length };
      });
    },
  }),
  definir({
    metodo: 'GET',
    ruta: '/auditoria',
    etiqueta: 'Auditoría',
    resumen: 'Registro de acciones (solo lectura)',
    permiso: 'auditoria.ver',
    consulta: esquemaLista.extend({
      desde: fechaIso.optional(),
      hasta: fechaIso.optional(),
      entidad: z.string().max(60).optional(),
      resultado: z.enum(['OK', 'RECHAZADO', 'ERROR']).optional(),
      usuarioId: z.string().max(60).optional(),
    }),
    manejar: async (p) => {
      const { vista } = await leer(p);
      const q = p.consulta;
      const filas = vista.auditoria.filter(
        (a) =>
          enPeriodo(fechaLocal(a.fecha), q) &&
          (!q.entidad || a.entidad === q.entidad) &&
          (!q.resultado || a.resultado === q.resultado) &&
          (!q.usuarioId || a.usuarioId === q.usuarioId),
      );
      const pagina = paginar(filas, q, {
        buscarEn: ['id', 'usuario', 'accion', 'entidad', 'entidadId', 'motivo', 'correlacionId'],
        ordenPorDefecto: 'id',
      });
      return { json: { ...pagina, entidades: [...new Set(vista.auditoria.map((a) => a.entidad))].sort() } };
    },
  }),
  definir({
    metodo: 'GET',
    ruta: '/auditoria/integridad',
    etiqueta: 'Auditoría',
    resumen: 'Verificar la cadena de integridad',
    permiso: 'auditoria.ver',
    manejar: async (p) => {
      const { vista } = await leer(p);
      return { json: { ...verificarCadena(vista.auditoria), registros: vista.auditoria.length } };
    },
  }),
  definir({
    metodo: 'GET',
    ruta: '/informes',
    etiqueta: 'Informes',
    resumen: 'Informes disponibles para el usuario',
    permiso: 'informes.ver',
    manejar: (p) => ({ json: { datos: informesDisponibles(p.ctx, p.app.almacen.finanzasDisponibles) } }),
  }),
  definir({
    metodo: 'GET',
    ruta: '/informes/:tipo',
    etiqueta: 'Informes',
    resumen: 'Vista previa de un informe',
    permiso: 'informes.ver',
    consulta: esquemaFiltros,
    manejar: async (p) => {
      const { completo, vista } = await leer(p);
      const informe = generarInforme(
        vista,
        completo,
        p.ctx,
        p.params.tipo!,
        p.consulta,
        p.app.almacen.finanzasDisponibles,
      );
      return { json: { ...informe, totalFilas: informe.filas.length, filas: informe.filas.slice(0, 200) } };
    },
  }),
  definir({
    metodo: 'POST',
    ruta: '/informes/:tipo/exportar',
    etiqueta: 'Informes',
    resumen: 'Exportar a XLSX, CSV o PDF (queda auditado)',
    permiso: 'informes.exportar',
    cuerpo: z
      .object({ formato: z.enum(['xlsx', 'csv', 'pdf']), filtros: esquemaFiltros.default({}) })
      .strict(),
    manejar: async (p) => {
      exigirExportacion(p.ctx, p.params.tipo!);
      const { completo, vista } = await leer(p);
      const { formato, filtros } = p.cuerpo;
      const informe = generarInforme(
        vista,
        completo,
        p.ctx,
        p.params.tipo!,
        filtros,
        p.app.almacen.finanzasDisponibles,
      );
      const encabezado = {
        titulo: informe.titulo,
        generado: fechaHora(p.ctx.ahora.toISOString()),
        usuario: p.ctx.actor.nombre,
        ...describirFiltros(filtros, completo),
      };
      const contenido =
        formato === 'csv'
          ? generarCsv(informe, encabezado)
          : formato === 'xlsx'
            ? generarXlsx(informe, encabezado)
            : await generarPdf(informe, encabezado);
      // Si no se puede auditar, no se entrega el archivo.
      await p.app.almacen.registrarAuditoria(
        entradaDe(p.ctx, {
          accion: 'EXPORTAR_INFORME',
          entidad: 'informe',
          entidadId: informe.tipo,
          nuevo: { formato, filtros, filas: informe.filas.length },
        }),
      );
      const tipos = {
        csv: 'text/csv; charset=utf-8',
        xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        pdf: 'application/pdf',
      };
      return {
        archivo: {
          contenido,
          tipo: tipos[formato],
          nombre: `horta_${informe.tipo}_${fechaLocal(p.ctx.ahora)}.${formato}`,
        },
      };
    },
  }),
  definir({
    metodo: 'POST',
    ruta: '/integraciones/n8n/notificaciones/reclamar',
    etiqueta: 'Integración n8n',
    resumen: 'Reclamar avisos pendientes (token de servicio)',
    permiso: null,
    acceso: 'integracion',
    escritura: true,
    cuerpo: z
      .object({ limite: z.number().int().min(1).max(50).default(10), consumidor: identificador })
      .strict(),
    manejar: async (p) => ({
      json: {
        mensajes: await p.app.almacen.transaccion((e) =>
          reclamar(e, p.ctx, p.cuerpo.limite, p.cuerpo.consumidor),
        ),
      },
    }),
  }),
  definir({
    metodo: 'POST',
    ruta: '/integraciones/n8n/notificaciones/:id/resultado',
    etiqueta: 'Integración n8n',
    resumen: 'Informar el resultado de un envío',
    permiso: null,
    acceso: 'integracion',
    escritura: true,
    cuerpo: z
      .object({
        token: z.string().min(16).max(64),
        resultado: z.enum(['ENVIADO', 'ERROR_TEMPORAL', 'ERROR_PERMANENTE']),
        idMensaje: z.string().max(200).optional(),
        error: z.string().max(1000).optional(),
      })
      .strict(),
    manejar: async (p) => ({
      json: await p.app.almacen.transaccion((e) => {
        const n = registrarResultado(e, p.ctx, p.params.id!, p.cuerpo);
        return { id: n.id, estado: n.estado };
      }),
    }),
  }),
];
