import { z } from 'zod';
import { enmascararTelefono } from '../../../shared/formato';
import { ESTADOS_TECNICOS, NIVELES_DUPLICADO, type Comprobante } from '../../../shared/tipos';
import { ErrorApp, noEncontrado } from '../errores';
import { definir, type Ruta } from '../http/nucleo';
import { hoy, reembolsoVigente, saldoAnticipo } from '../servicios/comun';
import * as svc from '../servicios/comprobantes';
import { puede } from '../servicios/contexto';
import { esquemaFiltros, gastoCumple } from '../servicios/filtros';
import { esquemaLista, paginar } from '../servicios/listas';
import { filasComprobantes, filasRendiciones } from '../servicios/presentacion';
import { documentoFicticio } from './documentoDemo';
import { identificador, leer, motivo, operar, resumen, version } from './comun';

const consultaComprobantes = esquemaLista.merge(esquemaFiltros).extend({
  estadoTecnico: z.enum(ESTADOS_TECNICOS).optional(),
  estadoDrive: z.string().max(30).optional(),
  estadoSheets: z.string().max(30).optional(),
  duplicado: z.enum([...NIVELES_DUPLICADO, 'TODOS']).optional(),
  excluirRechazados: z.enum(['1']).optional(),
  rendicionId: z.string().max(60).optional(),
});

const periodo = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Período inválido (AAAA-MM).');
const conMotivo = z.object({ versionEsperada: version, motivo }).strict();

const accion = <T extends z.ZodTypeAny>(
  nombre: string,
  texto: string,
  permiso: 'comprobantes.aprobar' | 'comprobantes.revisar' | 'comprobantes.revertir',
  cuerpo: T,
  fn: (estado: any, ctx: any, id: string, datos: z.output<T>) => Comprobante,
): Ruta =>
  definir({
    metodo: 'POST',
    ruta: `/comprobantes/:id/${nombre}`,
    etiqueta: 'Comprobantes',
    resumen: texto,
    permiso,
    cuerpo,
    idempotente: true,
    escritura: true,
    finanzas: true,
    manejar: (p) => operar(p, (e) => resumen(fn(e, p.ctx, p.params.id!, p.cuerpo))),
  });

export const rutasComprobantes: Ruta[] = [
  definir({
    metodo: 'GET',
    ruta: '/rendiciones',
    etiqueta: 'Rendiciones',
    resumen: 'Listado de rendiciones',
    permiso: 'comprobantes.ver',
    consulta: esquemaLista.merge(esquemaFiltros),
    manejar: async (p) => {
      const { completo, vista } = await leer(p);
      const f = p.consulta;
      const ids = new Set(vista.comprobantes.filter((c) => gastoCumple(c, f)).map((c) => c.rendicionId));
      const filas = filasRendiciones(vista, completo).filter((r) => ids.has(r.id));
      return {
        json: paginar(filas, f, {
          buscarEn: ['id', 'trabajador', 'evento'],
          ordenPorDefecto: 'fechaRecepcion',
          suma: 'monto',
        }),
      };
    },
  }),
  definir({
    metodo: 'GET',
    ruta: '/rendiciones/:id',
    etiqueta: 'Rendiciones',
    resumen: 'Detalle de una rendición',
    permiso: 'comprobantes.ver',
    manejar: async (p) => {
      const { completo, vista } = await leer(p);
      const rendicion = filasRendiciones(vista, completo).find((r) => r.id === p.params.id);
      if (!rendicion) throw noEncontrado('La rendición');
      const comprobantes = filasComprobantes(vista, completo, hoy(p.ctx)).filter(
        (c) => c.rendicionId === rendicion.id,
      );
      return { json: { rendicion, comprobantes } };
    },
  }),
  definir({
    metodo: 'GET',
    ruta: '/comprobantes',
    etiqueta: 'Comprobantes',
    resumen: 'Listado con filtros, orden y paginación',
    permiso: 'comprobantes.ver',
    consulta: consultaComprobantes,
    manejar: async (p) => {
      const { completo, vista } = await leer(p);
      const f = p.consulta;
      const incluidos = new Set(
        vista.comprobantes
          .filter(
            (c) =>
              gastoCumple(c, f) &&
              (!f.estadoTecnico || c.estadoTecnico === f.estadoTecnico) &&
              (!f.estadoDrive || c.estadoDrive === f.estadoDrive) &&
              (!f.estadoSheets ||
                (f.estadoSheets === 'NO_SINCRONIZADO'
                  ? c.estadoSheets !== 'SINCRONIZADO'
                  : c.estadoSheets === f.estadoSheets)) &&
              (!f.duplicado ||
                (f.duplicado === 'TODOS' ? c.duplicado !== 'NINGUNO' : c.duplicado === f.duplicado)) &&
              (!f.excluirRechazados || c.estadoFinanciero !== 'RECHAZADO') &&
              (!f.rendicionId || c.rendicionId === f.rendicionId),
          )
          .map((c) => c.id),
      );
      const filas = filasComprobantes(vista, completo, hoy(p.ctx)).filter((c) => incluidos.has(c.id));
      return {
        json: paginar(filas, f, {
          buscarEn: ['id', 'trabajador', 'comercio', 'rutEmisor', 'folio', 'evento', 'motivo', 'monto'],
          ordenPorDefecto: 'fechaOrden',
          suma: 'monto',
        }),
      };
    },
  }),
  definir({
    metodo: 'GET',
    ruta: '/comprobantes/:id',
    etiqueta: 'Comprobantes',
    resumen: 'Detalle completo de un comprobante',
    permiso: 'comprobantes.ver',
    manejar: async (p) => {
      const { completo, vista } = await leer(p);
      const c = svc.obtenerVisible(completo, p.ctx, p.params.id!);
      const t = completo.trabajadores.find((x) => x.id === c.trabajadorId);
      const reembolso = vista.reembolsos.filter((r) => r.comprobanteId === c.id).at(-1) ?? null;
      const anticipos =
        c.origenFondos === 'ANTICIPO' && puede(p.ctx, 'comprobantes.aprobar')
          ? completo.anticipos
              .filter(
                (a) =>
                  a.trabajadorId === c.trabajadorId && a.eventoId === c.eventoId && a.estado === 'ENTREGADO',
              )
              .map((a) => ({
                id: a.id,
                fechaEntrega: a.fechaEntrega,
                monto: a.monto,
                saldo: saldoAnticipo(completo, a).saldo,
                referencia: a.referencia,
              }))
          : [];
      const { driveUrl, ...datos } = c;
      const documento = c.fechaDocumento?.slice(0, 7);
      const actual = hoy(p.ctx).slice(0, 7);
      return {
        json: {
          comprobante: {
            ...datos,
            tieneRespaldo: completo.meta.modo === 'demo' ? c.estadoDrive === 'VERIFICADO' : Boolean(driveUrl),
          },
          trabajador: t
            ? { id: t.id, nombre: t.nombre, estado: t.estado, telefono: enmascararTelefono(t.telefono) }
            : null,
          area: completo.areas.find((a) => a.id === c.areaId)?.nombre ?? '—',
          evento: completo.eventos.find((e) => e.id === c.eventoId) ?? null,
          bloqueos: p.app.almacen.finanzasDisponibles ? svc.bloqueosAprobacion(completo, c, hoy(p.ctx)) : [],
          periodoDocumentoCerrado: documento
            ? completo.periodos.some((x) => x.id === documento && x.cerrado)
            : false,
          periodosAbiertos: svc.periodosAbiertos(
            completo,
            documento && documento <= actual ? documento : actual,
            actual,
          ),
          // El duplicado de referencia solo se menciona si el usuario puede verlo.
          duplicadoDe: vista.comprobantes.some((x) => x.id === c.duplicadoDe) ? c.duplicadoDe : null,
          incidencias: vista.incidencias.filter((i) => i.comprobanteId === c.id),
          notificaciones: vista.notificaciones
            .filter((n) => n.entidadId === c.id || (reembolso && n.entidadId === reembolso.id))
            .map(({ reclamo: _reclamo, ...n }) => n),
          reembolso,
          imputaciones: vista.imputaciones.filter((i) => i.comprobanteId === c.id),
          anticiposDisponibles: anticipos,
        },
      };
    },
  }),
  definir({
    metodo: 'GET',
    ruta: '/comprobantes/:id/respaldo',
    etiqueta: 'Comprobantes',
    resumen: 'Documento original (imagen ficticia en DEMO; enlace de Drive en PostgreSQL)',
    permiso: 'respaldo.ver',
    manejar: async (p) => {
      const { completo } = await leer(p);
      const c = svc.obtenerVisible(completo, p.ctx, p.params.id!);
      const sinArchivo = () =>
        new ErrorApp(
          'NO_ENCONTRADO',
          'El respaldo no está disponible. Revise las incidencias del comprobante.',
        );
      if (completo.meta.modo === 'demo') {
        if (c.estadoDrive !== 'VERIFICADO') throw sinArchivo();
        return {
          archivo: {
            contenido: documentoFicticio(c),
            tipo: 'image/svg+xml',
            nombre: `${c.id}.svg`,
            enLinea: true,
          },
          cabeceras: { 'Content-Security-Policy': "default-src 'none'; sandbox" },
        };
      }
      // Solo se entregan enlaces HTTPS de Google. Drive mantiene además sus propios permisos.
      if (!c.driveUrl || !/^https:\/\/(drive|docs)\.google\.com\//.test(c.driveUrl)) throw sinArchivo();
      const idDrive = /^https:\/\/drive\.google\.com\/file\/d\/([A-Za-z0-9_-]{10,})\//.exec(c.driveUrl)?.[1];
      return {
        json: {
          url: c.driveUrl,
          vistaUrl: idDrive ? `https://drive.google.com/file/d/${idDrive}/preview` : null,
        },
      };
    },
  }),
  accion(
    'aprobar',
    'Aprobar un gasto',
    'comprobantes.aprobar',
    z
      .object({
        versionEsperada: version,
        anticipoId: identificador.optional(),
        periodo: periodo.optional(),
        confirmaPosibleDuplicado: z.boolean().optional(),
        comentario: z.string().max(500).optional(),
      })
      .strict(),
    svc.aprobar,
  ),
  accion(
    'rechazar',
    'Rechazar un gasto (requiere motivo)',
    'comprobantes.aprobar',
    z.object({ versionEsperada: version, motivo, periodo: periodo.optional() }).strict(),
    svc.rechazar,
  ),
  accion(
    'observar',
    'Observar un gasto (requiere motivo)',
    'comprobantes.revisar',
    conMotivo,
    (e, c, id, d) => svc.observar(e, c, id, d),
  ),
  accion(
    'aclaracion',
    'Solicitar aclaración al trabajador',
    'comprobantes.revisar',
    conMotivo,
    (e, c, id, d) => svc.observar(e, c, id, d, true),
  ),
  accion(
    'revision',
    'Registrar revisión sin decidir',
    'comprobantes.revisar',
    z.object({ versionEsperada: version, comentario: z.string().max(500).optional() }).strict(),
    svc.registrarRevision,
  ),
  accion(
    'comentarios',
    'Agregar comentario',
    'comprobantes.revisar',
    z.object({ texto: z.string().trim().min(1).max(500) }).strict(),
    svc.comentar,
  ),
  accion(
    'revertir',
    'Revertir una decisión (operación auditada)',
    'comprobantes.revertir',
    conMotivo,
    svc.revertir,
  ),
  definir({
    metodo: 'POST',
    ruta: '/comprobantes/masivo/previsualizar',
    etiqueta: 'Comprobantes',
    resumen: 'Resumen y elegibilidad antes de una aprobación masiva',
    permiso: 'comprobantes.aprobar',
    finanzas: true,
    cuerpo: z.object({ ids: z.array(identificador).min(1).max(svc.MAXIMO_MASIVO) }).strict(),
    manejar: async (p) => {
      const { completo, vista } = await leer(p);
      const filas = new Map(filasComprobantes(vista, completo, hoy(p.ctx)).map((f) => [f.id, f]));
      const items = [...new Set(p.cuerpo.ids)].map((id) => {
        const c = svc.obtenerVisible(completo, p.ctx, id);
        const f = filas.get(id)!;
        return {
          id,
          version: c.version,
          trabajador: f.trabajador,
          comercio: c.comercio,
          monto: c.monto,
          motivos: svc.evaluarMasivo(completo, c, hoy(p.ctx)),
          reembolso: c.origenFondos === 'PROPIO',
          reembolsoVigente: Boolean(reembolsoVigente(completo, id)),
        };
      });
      const elegibles = items.filter((i) => !i.motivos.length);
      return {
        json: {
          items,
          elegibles: elegibles.length,
          montoElegible: elegibles.reduce((s, i) => s + (i.monto ?? 0), 0),
        },
      };
    },
  }),
  definir({
    metodo: 'POST',
    ruta: '/comprobantes/masivo/aprobar',
    etiqueta: 'Comprobantes',
    resumen: 'Aprobar varios gastos elegibles (todo o nada)',
    permiso: 'comprobantes.aprobar',
    idempotente: true,
    escritura: true,
    finanzas: true,
    cuerpo: z
      .object({
        confirmacion: z.literal(true, { errorMap: () => ({ message: 'Debe confirmar la operación.' }) }),
        items: z
          .array(z.object({ id: identificador, versionEsperada: version }).strict())
          .min(1)
          .max(svc.MAXIMO_MASIVO),
      })
      .strict(),
    manejar: (p) => operar(p, (e) => svc.aprobarMasivo(e, p.ctx, p.cuerpo)),
  }),
];