import { mesDe } from '../../../shared/formato';
import type { Comprobante, Estado, Periodo, TotalesPeriodo } from '../../../shared/tipos';
import { regla } from '../errores';
import { auditar } from './auditoria';
import { exigirMotivo, exigirVersion, hoy, periodoDe } from './comun';
import { exigir, type Contexto } from './contexto';
import { indices } from './presentacion';

const sumar = <T>(l: T[], f: (x: T) => number): number => l.reduce((s, x) => s + f(x), 0);
const montoDe = (l: Comprobante[]) => sumar(l, (c) => c.monto ?? 0);

export function totalesPeriodo(estado: Readonly<Estado>, periodo: string): TotalesPeriodo {
  const delPeriodo = estado.comprobantes.filter((c) => periodoDe(c) === periodo);
  const registrados = delPeriodo.filter((c) => c.estadoTecnico === 'REGISTRADO');
  const por = (...e: string[]) => montoDe(registrados.filter((c) => e.includes(c.estadoFinanciero)));
  const anticipos = estado.anticipos.filter((a) => a.estado !== 'ANULADO');
  const imputaciones = estado.imputaciones.filter((i) => !i.anulada);
  const devoluciones = estado.devoluciones.filter((d) => !d.anulada);
  const hasta = <T>(l: T[], mes: (x: T) => string, monto: (x: T) => number) =>
    sumar(
      l.filter((x) => mes(x) <= periodo),
      monto,
    );
  const ix = indices(estado);
  const aprobadosHasta = (id: string) => {
    const p = ix.comprobantes.get(id)?.periodoContable;
    return p !== null && p !== undefined && p <= periodo;
  };
  const reembolsos = estado.reembolsos.filter((r) => r.estado !== 'ANULADO' && r.estado !== 'RECHAZADO');
  return {
    gastos: montoDe(registrados),
    aprobados: por('APROBADO'),
    pendientes: por('PENDIENTE', 'EN_REVISION'),
    observados: por('OBSERVADO'),
    rechazados: por('RECHAZADO'),
    anticiposEntregados: sumar(
      anticipos.filter((a) => mesDe(a.fechaEntrega) === periodo),
      (a) => a.monto,
    ),
    anticiposRendidos: sumar(
      imputaciones.filter((i) => i.periodo === periodo),
      (i) => i.monto,
    ),
    devoluciones: sumar(
      devoluciones.filter((d) => mesDe(d.fecha) === periodo),
      (d) => d.monto,
    ),
    saldoAnticipos:
      hasta(
        anticipos,
        (a) => mesDe(a.fechaEntrega),
        (a) => a.monto,
      ) -
      hasta(
        imputaciones,
        (i) => i.periodo,
        (i) => i.monto,
      ) -
      hasta(
        devoluciones,
        (d) => mesDe(d.fecha),
        (d) => d.monto,
      ),
    reembolsosGenerados: sumar(
      reembolsos.filter((r) => ix.comprobantes.get(r.comprobanteId)?.periodoContable === periodo),
      (r) => r.monto,
    ),
    reembolsosPagados: sumar(
      estado.reembolsos.flatMap((r) => r.pagos).filter((p) => !p.reversado && mesDe(p.fecha) === periodo),
      (p) => p.monto,
    ),
    reembolsosPendientes: sumar(
      reembolsos.filter((r) => r.estado !== 'PAGADO' && aprobadosHasta(r.comprobanteId)),
      (r) => r.monto,
    ),
    documentosFaltantes: delPeriodo.filter(
      (c) => c.duplicado !== 'FUERTE' && (c.estadoDrive !== 'VERIFICADO' || c.estadoTecnico !== 'REGISTRADO'),
    ).length,
    incidenciasAbiertas: estado.incidencias.filter((i) => {
      if (i.estado === 'RESUELTA') return false;
      const c = i.comprobanteId ? ix.comprobantes.get(i.comprobanteId) : undefined;
      return c ? periodoDe(c) === periodo : mesDe(i.fecha) === periodo;
    }).length,
  };
}

export function resumenPeriodo(estado: Estado, ctx: Contexto, periodo: string) {
  const totales = totalesPeriodo(estado, periodo);
  const registro = estado.periodos.find((p) => p.id === periodo);
  const ix = indices(estado);
  const registrados = estado.comprobantes.filter(
    (c) => periodoDe(c) === periodo && c.estadoTecnico === 'REGISTRADO',
  );
  const desglose = (clave: (c: Comprobante) => string) => {
    const grupos = new Map<string, Comprobante[]>();
    for (const c of registrados) grupos.set(clave(c), [...(grupos.get(clave(c)) ?? []), c]);
    return [...grupos]
      .map(([nombre, l]) => ({
        nombre,
        documentos: l.length,
        total: montoDe(l),
        aprobado: montoDe(l.filter((c) => c.estadoFinanciero === 'APROBADO')),
        pendiente: montoDe(
          l.filter((c) => c.estadoFinanciero === 'PENDIENTE' || c.estadoFinanciero === 'EN_REVISION'),
        ),
        observado: montoDe(l.filter((c) => c.estadoFinanciero === 'OBSERVADO')),
        rechazado: montoDe(l.filter((c) => c.estadoFinanciero === 'RECHAZADO')),
      }))
      .sort((a, b) => b.total - a.total);
  };
  const impedimentos: string[] = [];
  if (periodo >= mesDe(hoy(ctx))) impedimentos.push('El mes aún no termina.');
  if (registro?.cerrado) impedimentos.push('El período ya está cerrado.');
  const advertencias: string[] = [];
  const cuenta = (...e: string[]) => registrados.filter((c) => e.includes(c.estadoFinanciero)).length;
  const pendientes = cuenta('PENDIENTE', 'EN_REVISION');
  const observados = cuenta('OBSERVADO');
  if (pendientes) advertencias.push(`${pendientes} gasto(s) pendiente(s) de revisión.`);
  if (observados) advertencias.push(`${observados} gasto(s) observado(s).`);
  if (totales.documentosFaltantes)
    advertencias.push(`${totales.documentosFaltantes} documento(s) incompletos o sin respaldo.`);
  if (totales.incidenciasAbiertas)
    advertencias.push(`${totales.incidenciasAbiertas} incidencia(s) abiertas.`);
  if (totales.saldoAnticipos) advertencias.push('Existen saldos de anticipos sin rendir o devolver.');
  if (totales.reembolsosPendientes) advertencias.push('Existen reembolsos sin pagar.');
  return {
    periodo,
    cerrado: registro?.cerrado ?? false,
    version: registro?.version ?? 0,
    totales,
    porEvento: desglose((c) => (c.eventoId ? (ix.eventos.get(c.eventoId)?.nombre ?? '—') : 'Sin evento')),
    porArea: desglose((c) => ix.areas.get(c.areaId)?.nombre ?? '—'),
    porTrabajador: desglose((c) => ix.trabajadores.get(c.trabajadorId)?.nombre ?? '—'),
    impedimentos,
    advertencias,
    historial: registro?.historial ?? [],
  };
}

export function cerrarPeriodo(
  estado: Estado,
  ctx: Contexto,
  periodo: string,
  d: { motivo: string; confirmaAdvertencias: boolean; versionEsperada: number },
): Periodo {
  exigir(ctx, 'periodos.cerrar');
  const resumen = resumenPeriodo(estado, ctx, periodo);
  exigirVersion(resumen.version, d.versionEsperada);
  if (resumen.impedimentos.length) throw regla(resumen.impedimentos.join(' '));
  const motivo = exigirMotivo(d.motivo);
  if (resumen.advertencias.length && !d.confirmaAdvertencias) {
    throw regla('Debe confirmar que revisó las advertencias antes de cerrar.', {
      advertencias: resumen.advertencias,
    });
  }
  let p = estado.periodos.find((x) => x.id === periodo);
  if (!p) {
    p = { id: periodo, cerrado: false, historial: [], version: 0 };
    estado.periodos.push(p);
  }
  p.cerrado = true;
  p.version++;
  p.historial.push({
    fecha: ctx.ahora.toISOString(),
    usuario: ctx.actor.nombre,
    accion: 'CIERRE',
    motivo,
    totales: resumen.totales,
  });
  auditar(estado, ctx, {
    accion: 'CERRAR_PERIODO',
    entidad: 'periodo',
    entidadId: periodo,
    anterior: { cerrado: false },
    nuevo: { cerrado: true, totales: resumen.totales },
    motivo,
  });
  return p;
}

export function reabrirPeriodo(
  estado: Estado,
  ctx: Contexto,
  periodo: string,
  d: { motivo: string; versionEsperada: number },
): Periodo {
  exigir(ctx, 'periodos.reabrir');
  const p = estado.periodos.find((x) => x.id === periodo);
  if (!p?.cerrado) throw regla('El período no está cerrado.');
  exigirVersion(p.version, d.versionEsperada);
  const motivo = exigirMotivo(d.motivo);
  p.cerrado = false;
  p.version++;
  p.historial.push({
    fecha: ctx.ahora.toISOString(),
    usuario: ctx.actor.nombre,
    accion: 'REAPERTURA',
    motivo,
    totales: totalesPeriodo(estado, periodo),
  });
  auditar(estado, ctx, {
    accion: 'REABRIR_PERIODO',
    entidad: 'periodo',
    entidadId: periodo,
    anterior: { cerrado: true },
    nuevo: { cerrado: false },
    motivo,
  });
  return p;
}
