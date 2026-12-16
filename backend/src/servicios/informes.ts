import { texto } from '../../../shared/etiquetas';
import { fechaLocal, mesDe } from '../../../shared/formato';
import type { Permiso } from '../../../shared/permisos';
import type { Estado } from '../../../shared/tipos';
import { ErrorApp, noEncontrado } from '../errores';
import { fechaDeGasto } from './comun';
import { exigir, puede, type Contexto } from './contexto';
import { enPeriodo, gastoCumple, type Filtros } from './filtros';
import { filasAnticipos, filasComprobantes, filasReembolsos, indices } from './presentacion';
import { calcularSaldos } from './saldos';

export type TipoColumna = 'texto' | 'clp' | 'numero' | 'fecha';
export interface Columna {
  clave: string;
  titulo: string;
  tipo: TipoColumna;
}
export interface Informe {
  tipo: string;
  titulo: string;
  columnas: Columna[];
  filas: Record<string, string | number | null>[];
  totales: Record<string, number>;
  notas: string[];
}

interface Definicion {
  titulo: string;
  permiso: Permiso | null;
  datosPersonales: boolean;
  requiereFinanzas: boolean;
}

export const INFORMES = {
  gastos_evento: {
    titulo: 'Gastos por evento',
    permiso: 'comprobantes.ver',
    datosPersonales: false,
    requiereFinanzas: false,
  },
  gastos_area: {
    titulo: 'Gastos por área',
    permiso: 'comprobantes.ver',
    datosPersonales: false,
    requiereFinanzas: false,
  },
  gastos_categoria: {
    titulo: 'Gastos por categoría',
    permiso: 'comprobantes.ver',
    datosPersonales: false,
    requiereFinanzas: false,
  },
  gastos_trabajador: {
    titulo: 'Gastos por trabajador',
    permiso: 'comprobantes.ver',
    datosPersonales: true,
    requiereFinanzas: false,
  },
  rendiciones_mensuales: {
    titulo: 'Rendiciones (detalle)',
    permiso: 'comprobantes.ver',
    datosPersonales: true,
    requiereFinanzas: false,
  },
  gastos_rechazados: {
    titulo: 'Gastos rechazados',
    permiso: 'comprobantes.ver',
    datosPersonales: true,
    requiereFinanzas: true,
  },
  anticipos: { titulo: 'Anticipos', permiso: 'anticipos.ver', datosPersonales: true, requiereFinanzas: true },
  reembolsos: {
    titulo: 'Reembolsos',
    permiso: 'reembolsos.ver',
    datosPersonales: true,
    requiereFinanzas: true,
  },
  saldos: {
    titulo: 'Saldos por trabajador',
    permiso: 'saldos.ver',
    datosPersonales: true,
    requiereFinanzas: true,
  },
  incidencias: {
    titulo: 'Incidencias',
    permiso: 'incidencias.ver',
    datosPersonales: true,
    requiereFinanzas: false,
  },
  auditoria: {
    titulo: 'Auditoría administrativa',
    permiso: 'auditoria.ver',
    datosPersonales: true,
    requiereFinanzas: false,
  },
} satisfies Record<string, Definicion>;

export type TipoInforme = keyof typeof INFORMES;

export function informesDisponibles(ctx: Contexto, finanzas: boolean) {
  return (Object.entries(INFORMES) as [TipoInforme, Definicion][])
    .filter(([, d]) => (!d.permiso || puede(ctx, d.permiso)) && (finanzas || !d.requiereFinanzas))
    .map(([tipo, d]) => ({
      tipo,
      titulo: d.titulo,
      datosPersonales: d.datosPersonales,
      exportable:
        puede(ctx, 'informes.exportar') && (!d.datosPersonales || puede(ctx, 'informes.datos_personales')),
    }));
}

const col = (clave: string, titulo: string, tipo: TipoColumna = 'texto'): Columna => ({
  clave,
  titulo,
  tipo,
});

function totalizar(
  columnas: Columna[],
  filas: Informe['filas'],
  excluir: string[] = [],
): Record<string, number> {
  const totales: Record<string, number> = {};
  for (const c of columnas) {
    if ((c.tipo === 'clp' || c.tipo === 'numero') && !excluir.includes(c.clave)) {
      totales[c.clave] = filas.reduce(
        (s, f) => s + (typeof f[c.clave] === 'number' ? (f[c.clave] as number) : 0),
        0,
      );
    }
  }
  return totales;
}

export function generarInforme(
  vista: Estado,
  completo: Estado,
  ctx: Contexto,
  tipo: string,
  f: Filtros,
  finanzas: boolean,
): Informe {
  exigir(ctx, 'informes.ver');
  if (!Object.hasOwn(INFORMES, tipo)) throw noEncontrado('El informe');
  const def: Definicion = INFORMES[tipo as TipoInforme];
  if (def.permiso) exigir(ctx, def.permiso);
  if (def.requiereFinanzas && !finanzas) {
    throw new ErrorApp('SOLO_LECTURA', 'Este informe requiere el módulo financiero, aún no habilitado.');
  }
  const ix = indices(completo);
  const notas: string[] = [];
  const hoyLocal = fechaLocal(ctx.ahora);
  let columnas: Columna[] = [];
  let filas: Informe['filas'] = [];
  let sinTotal: string[] = [];
  const gastos = vista.comprobantes.filter((c) => gastoCumple(c, f));
  const ids = new Set(
    gastos.filter((c) => tipo !== 'gastos_rechazados' || c.estadoFinanciero === 'RECHAZADO').map((c) => c.id),
  );
  const deMovimiento = (fecha: string, eventoId: string, areaId: string, trabajadorId: string) =>
    enPeriodo(fecha, f) &&
    (!f.eventoId || eventoId === f.eventoId) &&
    (!f.areaId || areaId === f.areaId) &&
    (!f.trabajadorId || trabajadorId === f.trabajadorId);

  if (
    tipo === 'gastos_evento' ||
    tipo === 'gastos_area' ||
    tipo === 'gastos_categoria' ||
    tipo === 'gastos_trabajador'
  ) {
    const nombre = {
      gastos_evento: [
        'Evento',
        (c: Estado['comprobantes'][number]) =>
          (c.eventoId ? ix.eventos.get(c.eventoId)?.nombre : null) ?? 'Sin evento',
      ],
      gastos_area: ['Área', (c: Estado['comprobantes'][number]) => ix.areas.get(c.areaId)?.nombre ?? '—'],
      gastos_categoria: ['Categoría', (c: Estado['comprobantes'][number]) => c.categoria],
      gastos_trabajador: [
        'Trabajador',
        (c: Estado['comprobantes'][number]) => ix.trabajadores.get(c.trabajadorId)?.nombre ?? '—',
      ],
    }[tipo] as [string, (c: Estado['comprobantes'][number]) => string];
    columnas = [
      col('grupo', nombre[0]),
      col('documentos', 'Documentos', 'numero'),
      col('registrado', 'Registrado', 'clp'),
    ];
    if (finanzas) {
      columnas.push(
        col('aprobado', 'Aprobado', 'clp'),
        col('pendiente', 'Pendiente', 'clp'),
        col('observado', 'Observado', 'clp'),
        col('rechazado', 'Rechazado', 'clp'),
      );
    }
    const grupos = new Map<string, Record<string, string | number>>();
    for (const c of gastos.filter((x) => x.estadoTecnico === 'REGISTRADO')) {
      const g = nombre[1](c);
      const fila = grupos.get(g) ?? {
        grupo: g,
        documentos: 0,
        registrado: 0,
        aprobado: 0,
        pendiente: 0,
        observado: 0,
        rechazado: 0,
      };
      const m = c.monto ?? 0;
      const campo = {
        APROBADO: 'aprobado',
        OBSERVADO: 'observado',
        RECHAZADO: 'rechazado',
        PENDIENTE: 'pendiente',
        EN_REVISION: 'pendiente',
      }[c.estadoFinanciero];
      fila.documentos = (fila.documentos as number) + 1;
      fila.registrado = (fila.registrado as number) + m;
      fila[campo] = (fila[campo] as number) + m;
      grupos.set(g, fila);
    }
    filas = [...grupos.values()].sort((a, b) => (b.registrado as number) - (a.registrado as number));
    notas.push('Solo incluye comprobantes registrados. Filtro de fechas según fecha del documento.');
  } else if (tipo === 'rendiciones_mensuales' || tipo === 'gastos_rechazados') {
    columnas = [
      col('id', 'Comprobante'),
      col('fechaDocumento', 'Fecha documento', 'fecha'),
      col('periodo', 'Período contable'),
      col('trabajador', 'Trabajador'),
      col('area', 'Área'),
      col('evento', 'Evento'),
      col('comercio', 'Comercio'),
      col('rutEmisor', 'RUT emisor'),
      col('folio', 'Folio'),
      col('categoria', 'Categoría'),
      col('origen', 'Origen de fondos'),
      col('estadoTecnico', 'Estado técnico'),
      col('estadoFinanciero', 'Estado financiero'),
      col('monto', 'Monto', 'clp'),
    ];
    if (tipo === 'gastos_rechazados') columnas.splice(13, 0, col('motivoRechazo', 'Motivo del rechazo'));
    filas = filasComprobantes(vista, completo, hoyLocal)
      .filter((x) => ids.has(x.id))
      .sort((a, b) => a.fechaOrden.localeCompare(b.fechaOrden))
      .map((x) => {
        const c = ix.comprobantes.get(x.id)!;
        return {
          id: x.id,
          fechaDocumento: x.fechaDocumento,
          periodo: c.periodoContable,
          trabajador: x.trabajador,
          area: x.area,
          evento: x.evento,
          comercio: x.comercio,
          rutEmisor: x.rutEmisor,
          folio: x.folio,
          categoria: x.categoria,
          origen: texto('origen', x.origenFondos),
          estadoTecnico: texto('tecnico', x.estadoTecnico),
          estadoFinanciero: texto('financiero', finanzas ? x.estadoFinanciero : 'NO_DISPONIBLE'),
          motivoRechazo: c.historialFinanciero.findLast((h) => h.estadoNuevo === 'RECHAZADO')?.motivo ?? null,
          monto: x.monto,
        };
      });
    notas.push(
      'El total suma todas las filas listadas, incluidas las no registradas o rechazadas; revise la columna de estado.',
    );
  } else if (tipo === 'anticipos') {
    columnas = [
      col('id', 'Anticipo'),
      col('fechaEntrega', 'Entrega', 'fecha'),
      col('trabajador', 'Trabajador'),
      col('evento', 'Evento'),
      col('referencia', 'Referencia'),
      col('estado', 'Estado'),
      col('monto', 'Entregado', 'clp'),
      col('rendido', 'Rendido y aceptado', 'clp'),
      col('devuelto', 'Devuelto', 'clp'),
      col('saldo', 'Saldo', 'clp'),
    ];
    filas = filasAnticipos(vista, completo)
      .filter((a) => deMovimiento(a.fechaEntrega, a.eventoId, a.areaId, a.trabajadorId))
      .map((a) => ({
        id: a.id,
        fechaEntrega: a.fechaEntrega,
        trabajador: a.trabajador,
        evento: a.evento,
        referencia: a.referencia,
        estado: texto('anticipo', a.estado),
        monto: a.estado === 'ANULADO' ? 0 : a.monto,
        rendido: a.rendido,
        devuelto: a.devuelto,
        saldo: a.saldo,
      }));
    notas.push('Período según fecha de entrega. Los anticipos anulados figuran en cero.');
  } else if (tipo === 'reembolsos') {
    columnas = [
      col('id', 'Reembolso'),
      col('comprobanteId', 'Comprobante'),
      col('trabajador', 'Trabajador'),
      col('evento', 'Evento'),
      col('fechaDocumento', 'Fecha documento', 'fecha'),
      col('fechaPago', 'Fecha de pago', 'fecha'),
      col('referencia', 'Referencia'),
      col('estado', 'Estado'),
      col('monto', 'Monto', 'clp'),
      col('vigente', 'Monto vigente', 'clp'),
    ];
    filas = filasReembolsos(vista, completo)
      .filter((r) => ids.has(r.comprobanteId))
      .map((r) => ({
        id: r.id,
        comprobanteId: r.comprobanteId,
        trabajador: r.trabajador,
        evento: r.evento,
        fechaDocumento: r.fechaDocumento,
        fechaPago: r.fechaPago,
        referencia: r.referencia,
        estado: texto('reembolso', r.estado),
        monto: r.monto,
        vigente: r.estado === 'ANULADO' || r.estado === 'RECHAZADO' ? 0 : r.monto,
      }));
    sinTotal = ['monto'];
    notas.push('Período según fecha del documento. "Monto vigente" excluye anulados y rechazados.');
  } else if (tipo === 'saldos') {
    columnas = [
      col('trabajador', 'Trabajador'),
      col('area', 'Área'),
      col('anticiposRecibidos', 'Anticipos', 'clp'),
      col('gastosAnticipoInformados', 'Informado c/anticipo', 'clp'),
      col('gastosAnticipoAprobados', 'Aprobado c/anticipo', 'clp'),
      col('devoluciones', 'Devoluciones', 'clp'),
      col('saldoAnticipos', 'Saldo anticipos', 'clp'),
      col('gastosPropiosAprobados', 'Propios aprobados', 'clp'),
      col('reembolsosPendientes', 'Reemb. pendientes', 'clp'),
      col('reembolsosPagados', 'Reemb. pagados', 'clp'),
      col('gastosEmpresa', 'Fondos empresa', 'clp'),
    ];
    filas = calcularSaldos(vista, completo).filter(
      (s) => (!f.areaId || s.areaId === f.areaId) && (!f.trabajadorId || s.id === f.trabajadorId),
    );
    notas.push(
      'Situación acumulada a la fecha de generación: no se aplican filtros de período, evento ni categoría.',
    );
  } else if (tipo === 'incidencias') {
    columnas = [
      col('id', 'Incidencia'),
      col('fecha', 'Fecha', 'fecha'),
      col('tipo', 'Tipo'),
      col('naturaleza', 'Naturaleza'),
      col('severidad', 'Severidad'),
      col('estado', 'Estado'),
      col('trabajador', 'Trabajador'),
      col('evento', 'Evento'),
      col('comprobante', 'Comprobante'),
      col('intentos', 'Intentos', 'numero'),
      col('responsable', 'Responsable'),
    ];
    filas = vista.incidencias
      .filter((i) => {
        const t = i.trabajadorId ? ix.trabajadores.get(i.trabajadorId) : undefined;
        return deMovimiento(fechaLocal(i.fecha), i.eventoId ?? '', t?.areaId ?? '', i.trabajadorId ?? '');
      })
      .map((i) => ({
        id: i.id,
        fecha: fechaLocal(i.fecha),
        tipo: i.tipo,
        naturaleza: texto('naturaleza', i.naturaleza),
        severidad: texto('severidad', i.severidad),
        estado: texto('incidencia', i.estado),
        trabajador: i.trabajadorId ? (ix.trabajadores.get(i.trabajadorId)?.nombre ?? '—') : null,
        evento: i.eventoId ? (ix.eventos.get(i.eventoId)?.nombre ?? '—') : null,
        comprobante: i.comprobanteId,
        intentos: i.intentos,
        responsable: i.responsable,
      }));
    sinTotal = ['intentos'];
    notas.push('Período según fecha de la incidencia.');
  } else {
    columnas = [
      col('fecha', 'Fecha', 'fecha'),
      col('hora', 'Fecha y hora (UTC)'),
      col('usuario', 'Usuario'),
      col('rol', 'Rol'),
      col('accion', 'Acción'),
      col('entidad', 'Entidad'),
      col('entidadId', 'Identificador'),
      col('resultado', 'Resultado'),
      col('motivo', 'Motivo'),
      col('correlacionId', 'Correlación'),
    ];
    filas = vista.auditoria
      .filter((a) => enPeriodo(fechaLocal(a.fecha), f))
      .map((a) => ({
        fecha: fechaLocal(a.fecha),
        hora: a.fecha,
        usuario: a.usuario,
        rol: a.rol,
        accion: a.accion,
        entidad: a.entidad,
        entidadId: a.entidadId,
        resultado: a.resultado,
        motivo: a.motivo,
        correlacionId: a.correlacionId,
      }));
    notas.push('Período según fecha del evento. Filtros de gasto no aplican.');
  }
  if (completo.meta.modo === 'demo') notas.unshift('MODO DEMO: DATOS FICTICIOS.');
  else notas.unshift('POSTGRESQL: verifique si corresponde a una copia de prueba antes de utilizar este informe.');
  if (columnas.some((c) => c.clave === 'fechaDocumento')) {
    notas.push(
      `Meses incluidos: ${[...new Set(gastos.map((c) => mesDe(fechaDeGasto(c))))].sort().join(', ') || 'ninguno'}.`,
    );
  }
  return { tipo, titulo: def.titulo, columnas, filas, totales: totalizar(columnas, filas, sinTotal), notas };
}

export function exigirExportacion(ctx: Contexto, tipo: string): void {
  exigir(ctx, 'informes.exportar');
  if (Object.hasOwn(INFORMES, tipo) && INFORMES[tipo as TipoInforme].datosPersonales) {
    exigir(ctx, 'informes.datos_personales');
  }
}
