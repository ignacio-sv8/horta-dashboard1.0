import { z } from 'zod';
import { ESTADOS_ANTICIPO, ESTADOS_REEMBOLSO, MEDIOS_PAGO } from '../../../shared/tipos';
import { noEncontrado } from '../errores';
import { definir, type Ruta } from '../http/nucleo';
import * as anticipos from '../servicios/anticipos';
import { fechaDeGasto, hoy } from '../servicios/comun';
import { enPeriodo, esquemaFiltros, fechaIso, gastoCumple } from '../servicios/filtros';
import { esquemaLista, paginar } from '../servicios/listas';
import * as periodos from '../servicios/periodos';
import { filasAnticipos, filasComprobantes, filasReembolsos } from '../servicios/presentacion';
import * as reembolsos from '../servicios/reembolsos';
import { calcularSaldos } from '../servicios/saldos';
import { cambio, identificador, leer, monto, motivo, operar, resumen, textoCorto, version } from './comun';

const movimiento = {
  monto,
  medio: z.enum(MEDIOS_PAGO),
  referencia: textoCorto,
};
const periodoParam = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Período inválido.');

const cambioAnticipo = (nombre: string, texto: string, fn: typeof anticipos.anularAnticipo): Ruta =>
  definir({
    metodo: 'POST',
    ruta: `/anticipos/:id/${nombre}`,
    etiqueta: 'Anticipos',
    resumen: texto,
    permiso: 'anticipos.registrar',
    cuerpo: cambio,
    escritura: true,
    idempotente: true,
    finanzas: true,
    manejar: (p) => operar(p, (e) => resumen(fn(e, p.ctx, p.params.id!, p.cuerpo))),
  });

const accionReembolso = (nombre: string, accion: reembolsos.AccionReembolso, texto: string): Ruta =>
  definir({
    metodo: 'POST',
    ruta: `/reembolsos/:id/${nombre}`,
    etiqueta: 'Reembolsos',
    resumen: texto,
    permiso: 'reembolsos.autorizar',
    cuerpo: z.object({ versionEsperada: version, motivo: z.string().max(500).optional() }).strict(),
    escritura: true,
    idempotente: true,
    finanzas: true,
    manejar: (p) =>
      operar(p, (e) => resumen(reembolsos.cambiarReembolso(e, p.ctx, p.params.id!, accion, p.cuerpo))),
  });

export const rutasFinanzas: Ruta[] = [
  definir({
    metodo: 'GET',
    ruta: '/anticipos',
    etiqueta: 'Anticipos',
    resumen: 'Listado de anticipos con saldo',
    permiso: 'anticipos.ver',
    finanzas: true,
    consulta: esquemaLista.merge(esquemaFiltros).extend({ estado: z.enum(ESTADOS_ANTICIPO).optional() }),
    manejar: async (p) => {
      const { completo, vista } = await leer(p);
      const f = p.consulta;
      const filas = filasAnticipos(vista, completo).filter(
        (a) =>
          enPeriodo(a.fechaEntrega, f) &&
          (!f.eventoId || a.eventoId === f.eventoId) &&
          (!f.areaId || a.areaId === f.areaId) &&
          (!f.trabajadorId || a.trabajadorId === f.trabajadorId) &&
          (!f.estado || a.estado === f.estado),
      );
      const pagina = paginar(filas, f, {
        buscarEn: ['id', 'trabajador', 'evento', 'referencia', 'motivo'],
        ordenPorDefecto: 'fechaEntrega',
        suma: 'saldo',
      });
      const vigentes = filas.filter((a) => a.estado !== 'ANULADO');
      const s = (k: 'monto' | 'rendido' | 'devuelto' | 'saldo') => vigentes.reduce((t, a) => t + a[k], 0);
      return {
        json: {
          ...pagina,
          totales: { monto: s('monto'), rendido: s('rendido'), devuelto: s('devuelto'), saldo: s('saldo') },
        },
      };
    },
  }),
  definir({
    metodo: 'GET',
    ruta: '/anticipos/:id',
    etiqueta: 'Anticipos',
    resumen: 'Detalle: imputaciones, devoluciones, pendientes e historial',
    permiso: 'anticipos.ver',
    finanzas: true,
    manejar: async (p) => {
      const { completo, vista } = await leer(p);
      const a = vista.anticipos.find((x) => x.id === p.params.id);
      if (!a) throw noEncontrado('El anticipo');
      const fila = filasAnticipos(vista, completo).find((x) => x.id === a.id)!;
      const gastos = filasComprobantes(vista, completo, hoy(p.ctx));
      const imputaciones = vista.imputaciones
        .filter((i) => i.anticipoId === a.id)
        .map((i) => ({ ...i, comercio: gastos.find((c) => c.id === i.comprobanteId)?.comercio ?? '—' }));
      const imputados = new Set(vista.imputaciones.filter((i) => !i.anulada).map((i) => i.comprobanteId));
      return {
        json: {
          anticipo: { ...fila, observaciones: a.observaciones, historial: a.historial },
          imputaciones,
          devoluciones: vista.devoluciones.filter((d) => d.anticipoId === a.id),
          // Informados con anticipo y aún sin aprobar: NO descuentan el saldo.
          pendientes: gastos.filter(
            (c) =>
              c.trabajadorId === a.trabajadorId &&
              c.eventoId === a.eventoId &&
              c.origenFondos === 'ANTICIPO' &&
              !imputados.has(c.id) &&
              c.estadoFinanciero !== 'RECHAZADO',
          ),
        },
      };
    },
  }),
  definir({
    metodo: 'POST',
    ruta: '/anticipos',
    etiqueta: 'Anticipos',
    resumen: 'Registrar un anticipo efectivamente entregado',
    permiso: 'anticipos.registrar',
    escritura: true,
    idempotente: true,
    finanzas: true,
    cuerpo: z
      .object({
        trabajadorId: identificador,
        eventoId: identificador,
        fechaEntrega: fechaIso,
        motivo,
        observaciones: z.string().max(500).optional(),
        ...movimiento,
      })
      .strict(),
    manejar: (p) => operar(p, (e) => resumen(anticipos.registrarAnticipo(e, p.ctx, p.cuerpo))),
  }),
  cambioAnticipo('anular', 'Anular un anticipo sin movimientos', anticipos.anularAnticipo),
  cambioAnticipo('cerrar', 'Cerrar un anticipo con saldo cero', anticipos.cerrarAnticipo),
  cambioAnticipo('reabrir', 'Reabrir un anticipo cerrado', anticipos.reabrirAnticipo),
  definir({
    metodo: 'POST',
    ruta: '/anticipos/:id/devoluciones',
    etiqueta: 'Anticipos',
    resumen: 'Registrar devolución efectiva',
    permiso: 'devoluciones.registrar',
    escritura: true,
    idempotente: true,
    finanzas: true,
    cuerpo: z
      .object({
        fecha: fechaIso,
        observaciones: z.string().max(500).optional(),
        versionEsperada: version,
        ...movimiento,
      })
      .strict(),
    manejar: (p) =>
      operar(p, (e) => resumen(anticipos.registrarDevolucion(e, p.ctx, p.params.id!, p.cuerpo))),
  }),
  definir({
    metodo: 'POST',
    ruta: '/devoluciones/:id/anular',
    etiqueta: 'Anticipos',
    resumen: 'Anular una devolución (versionEsperada = versión del anticipo)',
    permiso: 'devoluciones.registrar',
    escritura: true,
    idempotente: true,
    finanzas: true,
    cuerpo: cambio,
    manejar: (p) => operar(p, (e) => resumen(anticipos.anularDevolucion(e, p.ctx, p.params.id!, p.cuerpo))),
  }),
  definir({
    metodo: 'GET',
    ruta: '/reembolsos',
    etiqueta: 'Reembolsos',
    resumen: 'Listado de reembolsos',
    permiso: 'reembolsos.ver',
    finanzas: true,
    consulta: esquemaLista.merge(esquemaFiltros).extend({
      estado: z.enum(ESTADOS_REEMBOLSO).optional(),
      vista: z.enum(['PENDIENTES', 'PAGADOS']).optional(),
    }),
    manejar: async (p) => {
      const { completo, vista } = await leer(p);
      const f = p.consulta;
      const sinFechas = { ...f, anio: undefined, mes: undefined, desde: undefined, hasta: undefined };
      const gastos = new Map(vista.comprobantes.map((c) => [c.id, c]));
      const filas = filasReembolsos(vista, completo).filter((r) => {
        const c = gastos.get(r.comprobanteId);
        if (!c || !gastoCumple(c, sinFechas) || (f.estado && r.estado !== f.estado)) return false;
        if (f.vista === 'PAGADOS') return r.fechaPago !== null && enPeriodo(r.fechaPago, f);
        if (
          f.vista === 'PENDIENTES' &&
          !['PENDIENTE_AUTORIZACION', 'AUTORIZADO', 'OBSERVADO'].includes(r.estado)
        )
          return false;
        return enPeriodo(fechaDeGasto(c), f);
      });
      return {
        json: paginar(filas, f, {
          buscarEn: ['id', 'comprobanteId', 'trabajador', 'comercio', 'referencia', 'evento'],
          ordenPorDefecto: 'fechaCreacion',
          suma: 'monto',
        }),
      };
    },
  }),
  definir({
    metodo: 'GET',
    ruta: '/reembolsos-por-revisar',
    etiqueta: 'Reembolsos',
    resumen: 'Gastos con dinero propio aún sin decisión (todavía no hay obligación)',
    permiso: 'reembolsos.ver',
    finanzas: true,
    consulta: esquemaLista,
    manejar: async (p) => {
      const { completo, vista } = await leer(p);
      const filas = filasComprobantes(vista, completo, hoy(p.ctx)).filter(
        (c) =>
          c.origenFondos === 'PROPIO' &&
          c.estadoTecnico === 'REGISTRADO' &&
          !['APROBADO', 'RECHAZADO'].includes(c.estadoFinanciero),
      );
      return {
        json: paginar(filas, p.consulta, {
          buscarEn: ['id', 'trabajador', 'comercio'],
          ordenPorDefecto: 'fechaOrden',
          suma: 'monto',
        }),
      };
    },
  }),
  definir({
    metodo: 'GET',
    ruta: '/reembolsos/:id',
    etiqueta: 'Reembolsos',
    resumen: 'Detalle con pagos e historial',
    permiso: 'reembolsos.ver',
    finanzas: true,
    manejar: async (p) => {
      const { completo, vista } = await leer(p);
      const r = vista.reembolsos.find((x) => x.id === p.params.id);
      if (!r) throw noEncontrado('El reembolso');
      return {
        json: {
          ...filasReembolsos(vista, completo).find((x) => x.id === r.id)!,
          pagos: r.pagos,
          historial: r.historial,
        },
      };
    },
  }),
  accionReembolso('autorizar', 'AUTORIZAR', 'Autorizar para pago'),
  accionReembolso('observar', 'OBSERVAR', 'Observar (requiere motivo)'),
  accionReembolso('rechazar', 'RECHAZAR', 'Rechazar (requiere motivo)'),
  accionReembolso('anular', 'ANULAR', 'Anular (requiere motivo)'),
  definir({
    metodo: 'POST',
    ruta: '/reembolsos/:id/pagar',
    etiqueta: 'Reembolsos',
    resumen: 'Registrar un pago ya ejecutado (no transfiere dinero)',
    permiso: 'reembolsos.pagar',
    escritura: true,
    idempotente: true,
    finanzas: true,
    cuerpo: z.object({ versionEsperada: version, fecha: fechaIso, ...movimiento }).strict(),
    manejar: (p) => operar(p, (e) => resumen(reembolsos.registrarPago(e, p.ctx, p.params.id!, p.cuerpo))),
  }),
  definir({
    metodo: 'POST',
    ruta: '/reembolsos/:id/reversar-pago',
    etiqueta: 'Reembolsos',
    resumen: 'Dejar sin efecto un registro de pago',
    permiso: 'reembolsos.pagar',
    escritura: true,
    idempotente: true,
    finanzas: true,
    cuerpo: z.object({ versionEsperada: version, motivo }).strict(),
    manejar: (p) => operar(p, (e) => resumen(reembolsos.reversarPago(e, p.ctx, p.params.id!, p.cuerpo))),
  }),
  definir({
    metodo: 'GET',
    ruta: '/saldos',
    etiqueta: 'Saldos',
    resumen: 'Situación financiera por trabajador',
    permiso: 'saldos.ver',
    finanzas: true,
    consulta: esquemaLista.extend({
      areaId: z.string().max(60).optional(),
      trabajadorId: z.string().max(60).optional(),
    }),
    manejar: async (p) => {
      const { completo, vista } = await leer(p);
      const q = p.consulta;
      const filas = calcularSaldos(vista, completo).filter(
        (s) => (!q.areaId || s.areaId === q.areaId) && (!q.trabajadorId || s.id === q.trabajadorId),
      );
      const pagina = paginar(
        filas,
        { ...q, dir: q.orden ? q.dir : 'asc' },
        { buscarEn: ['trabajador', 'area'], ordenPorDefecto: 'trabajador' },
      );
      const claves = [
        'anticiposRecibidos',
        'gastosAnticipoInformados',
        'gastosAnticipoAprobados',
        'devoluciones',
        'saldoAnticipos',
        'gastosPropiosAprobados',
        'reembolsosPendientes',
        'reembolsosPagados',
        'gastosEmpresa',
      ] as const;
      return {
        json: {
          ...pagina,
          totales: Object.fromEntries(claves.map((k) => [k, filas.reduce((t, f) => t + f[k], 0)])),
        },
      };
    },
  }),
  definir({
    metodo: 'GET',
    ruta: '/periodos',
    etiqueta: 'Cierres mensuales',
    resumen: 'Meses con actividad y su estado',
    permiso: 'periodos.ver',
    finanzas: true,
    manejar: async (p) => {
      const { completo } = await leer(p);
      const actual = hoy(p.ctx).slice(0, 7);
      const meses = new Set<string>([
        actual,
        ...completo.periodos.map((x) => x.id),
        ...completo.comprobantes.map((c) => (c.periodoContable ?? c.fechaDocumento?.slice(0, 7)) || actual),
        ...completo.anticipos.map((a) => a.fechaEntrega.slice(0, 7)),
      ]);
      return {
        json: {
          datos: [...meses]
            .filter((m) => m <= actual)
            .sort()
            .reverse()
            .map((m) => {
              const t = periodos.totalesPeriodo(completo, m);
              return {
                periodo: m,
                cerrado: completo.periodos.some((x) => x.id === m && x.cerrado),
                gastos: t.gastos,
                aprobados: t.aprobados,
                pendientes: t.pendientes,
                incidencias: t.incidenciasAbiertas,
              };
            }),
        },
      };
    },
  }),
  definir({
    metodo: 'GET',
    ruta: '/periodos/:periodo',
    etiqueta: 'Cierres mensuales',
    resumen: 'Resumen preliminar, desgloses, advertencias e historial',
    permiso: 'periodos.ver',
    finanzas: true,
    manejar: async (p) => {
      const periodo = periodoParam.safeParse(p.params.periodo);
      if (!periodo.success) throw noEncontrado('El período');
      const { completo } = await leer(p);
      return { json: periodos.resumenPeriodo(completo, p.ctx, periodo.data) };
    },
  }),
  definir({
    metodo: 'POST',
    ruta: '/periodos/:periodo/cerrar',
    etiqueta: 'Cierres mensuales',
    resumen: 'Cierre definitivo',
    permiso: 'periodos.cerrar',
    escritura: true,
    idempotente: true,
    finanzas: true,
    cuerpo: z.object({ motivo, confirmaAdvertencias: z.boolean(), versionEsperada: version }).strict(),
    manejar: (p) =>
      operar(p, (e) =>
        resumen(periodos.cerrarPeriodo(e, p.ctx, periodoParam.parse(p.params.periodo), p.cuerpo)),
      ),
  }),
  definir({
    metodo: 'POST',
    ruta: '/periodos/:periodo/reabrir',
    etiqueta: 'Cierres mensuales',
    resumen: 'Reapertura excepcional',
    permiso: 'periodos.reabrir',
    escritura: true,
    idempotente: true,
    finanzas: true,
    cuerpo: cambio,
    manejar: (p) => operar(p, (e) => resumen(periodos.reabrirPeriodo(e, p.ctx, p.params.periodo!, p.cuerpo))),
  }),
];
