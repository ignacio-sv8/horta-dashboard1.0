import { clp, fechaLocal, mesDe } from '../../../shared/formato';
import type { Anticipo, Comprobante, Estado, Reembolso } from '../../../shared/tipos';
import { ErrorApp, noEncontrado, regla } from '../errores';
import type { Contexto } from './contexto';

export const hoy = (ctx: Contexto): string => fechaLocal(ctx.ahora);

export function buscar<T extends { id: string }>(lista: T[], id: string, que: string): T {
  const encontrado = lista.find((x) => x.id === id);
  if (!encontrado) throw noEncontrado(que);
  return encontrado;
}

export function exigirVersion(actual: number, esperada: number): void {
  if (actual !== esperada) {
    throw new ErrorApp(
      'CONFLICTO_VERSION',
      'Otra persona modificó este registro. Actualice la pantalla, revise los cambios y vuelva a intentarlo.',
      { versionActual: actual },
    );
  }
}

export function exigirMotivo(motivo: string | undefined | null): string {
  const limpio = (motivo ?? '').trim();
  if (limpio.length < 5) throw new ErrorApp('VALIDACION', 'Indique un motivo de al menos 5 caracteres.');
  return limpio;
}

export const periodoCerrado = (estado: Readonly<Estado>, periodo: string): boolean =>
  estado.periodos.some((p) => p.id === periodo && p.cerrado);

export function exigirPeriodoAbierto(estado: Readonly<Estado>, periodo: string): void {
  if (periodoCerrado(estado, periodo)) {
    throw new ErrorApp(
      'PERIODO_CERRADO',
      `El período ${periodo} está cerrado. No admite modificaciones ordinarias.`,
      { periodo },
    );
  }
}

/** Fecha de un movimiento de dinero: válida, no futura y dentro de un período abierto. */
export function exigirFechaMovimiento(estado: Readonly<Estado>, ctx: Contexto, fecha: string): void {
  if (fecha > hoy(ctx)) throw regla('La fecha no puede ser futura.');
  exigirPeriodoAbierto(estado, mesDe(fecha));
}

export const fechaDeGasto = (c: Comprobante): string => c.fechaDocumento ?? fechaLocal(c.fechaRecepcion);
export const periodoDe = (c: Comprobante): string => c.periodoContable ?? mesDe(fechaDeGasto(c));

export interface SaldoAnticipo {
  monto: number;
  rendido: number;
  devuelto: number;
  saldo: number;
}

/** Saldo = entregado - gastos aprobados imputados - devoluciones registradas. */
export function saldoAnticipo(estado: Readonly<Estado>, anticipo: Anticipo): SaldoAnticipo {
  if (anticipo.estado === 'ANULADO') return { monto: 0, rendido: 0, devuelto: 0, saldo: 0 };
  let rendido = 0;
  let devuelto = 0;
  for (const i of estado.imputaciones) if (i.anticipoId === anticipo.id && !i.anulada) rendido += i.monto;
  for (const d of estado.devoluciones) if (d.anticipoId === anticipo.id && !d.anulada) devuelto += d.monto;
  return { monto: anticipo.monto, rendido, devuelto, saldo: anticipo.monto - rendido - devuelto };
}

export const reembolsoVigente = (estado: Readonly<Estado>, comprobanteId: string): Reembolso | undefined =>
  estado.reembolsos.find(
    (r) => r.comprobanteId === comprobanteId && r.estado !== 'ANULADO' && r.estado !== 'RECHAZADO',
  );

export const pagoVigente = (r: Reembolso) => r.pagos.find((p) => !p.reversado);

export const normalizarReferencia = (r: string): string => r.trim().replace(/\s+/g, ' ').toUpperCase();

export const montoTexto = clp;
