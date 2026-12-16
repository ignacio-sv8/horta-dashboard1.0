import type { Estado } from '../../../shared/tipos';
import { saldoAnticipo } from './comun';
import { indices } from './presentacion';

/** Situación por trabajador. Los conceptos se muestran por separado: no existe compensación automática. */
export function calcularSaldos(vista: Estado, completo: Estado) {
  const ix = indices(completo);
  return vista.trabajadores
    .map((t) => {
      const gastos = vista.comprobantes.filter(
        (c) => c.trabajadorId === t.id && c.estadoTecnico === 'REGISTRADO',
      );
      const suma = (f: (c: (typeof gastos)[number]) => boolean) =>
        gastos.filter(f).reduce((s, c) => s + (c.monto ?? 0), 0);
      let anticiposRecibidos = 0;
      let anticipoAprobado = 0;
      let devoluciones = 0;
      let saldoPendiente = 0;
      for (const a of vista.anticipos) {
        if (a.trabajadorId !== t.id) continue;
        const s = saldoAnticipo(completo, a);
        anticiposRecibidos += s.monto;
        anticipoAprobado += s.rendido;
        devoluciones += s.devuelto;
        saldoPendiente += s.saldo;
      }
      const reembolsos = vista.reembolsos.filter((r) => r.trabajadorId === t.id);
      const total = (estados: string[]) =>
        reembolsos.filter((r) => estados.includes(r.estado)).reduce((s, r) => s + r.monto, 0);
      return {
        id: t.id,
        trabajador: t.nombre,
        areaId: t.areaId,
        area: ix.areas.get(t.areaId)?.nombre ?? '—',
        anticiposRecibidos,
        gastosAnticipoInformados: suma(
          (c) => c.origenFondos === 'ANTICIPO' && c.estadoFinanciero !== 'RECHAZADO',
        ),
        gastosAnticipoAprobados: anticipoAprobado,
        devoluciones,
        saldoAnticipos: saldoPendiente,
        gastosPropiosAprobados: suma((c) => c.origenFondos === 'PROPIO' && c.estadoFinanciero === 'APROBADO'),
        reembolsosPendientes: total(['PENDIENTE_AUTORIZACION', 'AUTORIZADO', 'OBSERVADO']),
        reembolsosPagados: total(['PAGADO']),
        gastosEmpresa: suma((c) => c.origenFondos === 'EMPRESA' && c.estadoFinanciero !== 'RECHAZADO'),
      };
    })
    .filter((f) =>
      [
        f.anticiposRecibidos,
        f.gastosAnticipoInformados,
        f.gastosPropiosAprobados,
        f.reembolsosPendientes,
        f.reembolsosPagados,
        f.gastosEmpresa,
      ].some((v) => v !== 0),
    );
}
