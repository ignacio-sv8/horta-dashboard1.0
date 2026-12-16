/** Filas "planas" con nombres ya resueltos para tablas e informes. */
import { enmascararTelefono } from '../../../shared/formato';
import type { Estado } from '../../../shared/tipos';
import { fechaDeGasto, pagoVigente, saldoAnticipo } from './comun';
import { bloqueosAprobacion } from './comprobantes';

export function indices(estado: Readonly<Estado>) {
  const mapa = <T extends { id: string }>(l: readonly T[]) => new Map(l.map((x) => [x.id, x]));
  return {
    trabajadores: mapa(estado.trabajadores),
    areas: mapa(estado.areas),
    eventos: mapa(estado.eventos),
    comprobantes: mapa(estado.comprobantes),
  };
}

export function filasComprobantes(vista: Estado, completo: Estado, fechaHoy: string) {
  const ix = indices(completo);
  return vista.comprobantes.map((c) => ({
    id: c.id,
    rendicionId: c.rendicionId,
    trabajadorId: c.trabajadorId,
    trabajador: ix.trabajadores.get(c.trabajadorId)?.nombre ?? 'Sin identificar',
    areaId: c.areaId,
    area: ix.areas.get(c.areaId)?.nombre ?? '—',
    eventoId: c.eventoId,
    evento: c.eventoId ? (ix.eventos.get(c.eventoId)?.nombre ?? '—') : null,
    fechaDocumento: c.fechaDocumento,
    fechaOrden: fechaDeGasto(c),
    fechaRecepcion: c.fechaRecepcion,
    tipoDocumento: c.tipoDocumento,
    comercio: c.comercio,
    rutEmisor: c.rutEmisor,
    folio: c.folio,
    categoria: c.categoria,
    motivo: c.motivo,
    origenFondos: c.origenFondos,
    monto: c.monto,
    estadoTecnico: c.estadoTecnico,
    estadoFinanciero: c.estadoFinanciero,
    estadoDrive: c.estadoDrive,
    estadoSheets: c.estadoSheets,
    duplicado: c.duplicado,
    observaciones: c.observaciones.join(' · '),
    bloqueos: bloqueosAprobacion(completo, c, fechaHoy).length,
    version: c.version,
  }));
}
export type FilaComprobante = ReturnType<typeof filasComprobantes>[number];

export function filasRendiciones(vista: Estado, completo: Estado) {
  const ix = indices(completo);
  return vista.rendiciones.map((r) => {
    const items = vista.comprobantes.filter((c) => c.rendicionId === r.id);
    const cuenta = (e: string) => items.filter((c) => c.estadoFinanciero === e).length;
    return {
      id: r.id,
      trabajadorId: r.trabajadorId,
      trabajador: ix.trabajadores.get(r.trabajadorId)?.nombre ?? '—',
      eventoId: r.eventoId,
      evento: r.eventoId ? (ix.eventos.get(r.eventoId)?.nombre ?? '—') : null,
      fechaRecepcion: r.fechaRecepcion,
      documentos: items.length,
      monto: items.filter((c) => c.estadoTecnico === 'REGISTRADO').reduce((t, c) => t + (c.monto ?? 0), 0),
      aprobados: cuenta('APROBADO'),
      pendientes: cuenta('PENDIENTE') + cuenta('EN_REVISION'),
      observados: cuenta('OBSERVADO'),
      rechazados: cuenta('RECHAZADO'),
      sinRegistrar: items.filter((c) => c.estadoTecnico !== 'REGISTRADO').length,
    };
  });
}

export function filasTrabajadores(vista: Estado, completo: Estado) {
  const ix = indices(completo);
  return vista.trabajadores.map((t) => {
    const gastos = vista.comprobantes.filter((c) => c.trabajadorId === t.id);
    return {
      id: t.id,
      nombre: t.nombre,
      telefono: enmascararTelefono(t.telefono),
      areaId: t.areaId,
      area: ix.areas.get(t.areaId)?.nombre ?? '—',
      estado: t.estado,
      fechaSolicitud: t.fechaSolicitud,
      comprobantes: gastos.length,
      registrado: gastos
        .filter((c) => c.estadoTecnico === 'REGISTRADO')
        .reduce((s, c) => s + (c.monto ?? 0), 0),
      version: t.version,
    };
  });
}

export function filasAnticipos(vista: Estado, completo: Estado) {
  const ix = indices(completo);
  return vista.anticipos.map((a) => {
    const s = saldoAnticipo(completo, a);
    return {
      id: a.id,
      trabajadorId: a.trabajadorId,
      trabajador: ix.trabajadores.get(a.trabajadorId)?.nombre ?? '—',
      areaId: a.areaId,
      area: ix.areas.get(a.areaId)?.nombre ?? '—',
      eventoId: a.eventoId,
      evento: ix.eventos.get(a.eventoId)?.nombre ?? '—',
      fechaEntrega: a.fechaEntrega,
      monto: a.monto,
      rendido: s.rendido,
      devuelto: s.devuelto,
      saldo: s.saldo,
      motivo: a.motivo,
      medio: a.medio,
      referencia: a.referencia,
      responsable: a.responsable,
      estado: a.estado,
      fechaRegistro: a.fechaRegistro,
      version: a.version,
    };
  });
}

export function filasReembolsos(vista: Estado, completo: Estado) {
  const ix = indices(completo);
  return vista.reembolsos.map((r) => {
    const c = ix.comprobantes.get(r.comprobanteId);
    const pago = pagoVigente(r);
    return {
      id: r.id,
      comprobanteId: r.comprobanteId,
      trabajadorId: r.trabajadorId,
      trabajador: ix.trabajadores.get(r.trabajadorId)?.nombre ?? '—',
      areaId: c?.areaId ?? '',
      evento: c?.eventoId ? (ix.eventos.get(c.eventoId)?.nombre ?? '—') : '—',
      comercio: c?.comercio ?? '—',
      fechaDocumento: c?.fechaDocumento ?? null,
      periodo: c?.periodoContable ?? null,
      fechaCreacion: r.fechaCreacion,
      fechaAutorizacion: r.autorizacion?.fecha ?? null,
      fechaPago: pago?.fecha ?? null,
      referencia: pago?.referencia ?? null,
      monto: r.monto,
      estado: r.estado,
      version: r.version,
    };
  });
}
