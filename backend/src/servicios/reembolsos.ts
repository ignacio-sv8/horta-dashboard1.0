import { fechaLocal, mesDe } from '../../../shared/formato';
import type { Estado, EstadoReembolso, MedioPago, Reembolso } from '../../../shared/tipos';
import { ErrorApp, regla } from '../errores';
import { auditar, siguienteId } from './auditoria';
import {
  buscar,
  exigirFechaMovimiento,
  exigirMotivo,
  exigirPeriodoAbierto,
  exigirVersion,
  montoTexto,
  normalizarReferencia,
  pagoVigente,
} from './comun';
import { exigir, type Contexto } from './contexto';
import { anularAvisos, encolar } from './notificaciones';

export type AccionReembolso = 'AUTORIZAR' | 'OBSERVAR' | 'RECHAZAR' | 'ANULAR';

const REGLAS: Record<AccionReembolso, { desde: EstadoReembolso[]; hacia: EstadoReembolso; texto: string }> = {
  AUTORIZAR: {
    desde: ['PENDIENTE_AUTORIZACION', 'OBSERVADO'],
    hacia: 'AUTORIZADO',
    texto: 'Autorizado para pago',
  },
  OBSERVAR: { desde: ['PENDIENTE_AUTORIZACION', 'AUTORIZADO'], hacia: 'OBSERVADO', texto: 'Observado' },
  RECHAZAR: {
    desde: ['PENDIENTE_AUTORIZACION', 'AUTORIZADO', 'OBSERVADO'],
    hacia: 'RECHAZADO',
    texto: 'Rechazado',
  },
  ANULAR: {
    desde: ['PENDIENTE_AUTORIZACION', 'AUTORIZADO', 'OBSERVADO'],
    hacia: 'ANULADO',
    texto: 'Anulado',
  },
};

function exigirOrigenValido(estado: Estado, r: Reembolso): void {
  const c = buscar(estado.comprobantes, r.comprobanteId, 'El comprobante');
  if (c.estadoFinanciero !== 'APROBADO' || c.origenFondos !== 'PROPIO' || c.monto !== r.monto) {
    throw regla('El reembolso ya no corresponde a un gasto propio aprobado por el mismo monto.');
  }
}

export function cambiarReembolso(
  estado: Estado,
  ctx: Contexto,
  id: string,
  accion: AccionReembolso,
  d: { versionEsperada: number; motivo?: string },
): Reembolso {
  exigir(ctx, 'reembolsos.autorizar');
  const r = buscar(estado.reembolsos, id, 'El reembolso');
  exigirVersion(r.version, d.versionEsperada);
  const reglaAccion = REGLAS[accion];
  if (!reglaAccion.desde.includes(r.estado))
    throw regla('El estado actual del reembolso no permite esta acción.');
  const motivo = accion === 'AUTORIZAR' ? d.motivo?.trim() || null : exigirMotivo(d.motivo);
  if (accion === 'AUTORIZAR') exigirOrigenValido(estado, r);
  const anterior = r.estado;
  const fecha = ctx.ahora.toISOString();
  r.estado = reglaAccion.hacia;
  r.autorizacion =
    accion === 'AUTORIZAR' ? { fecha, usuarioId: ctx.actor.id, usuario: ctx.actor.nombre } : null;
  r.version++;
  r.historial.push({ fecha, usuario: ctx.actor.nombre, accion: reglaAccion.texto, motivo });
  auditar(estado, ctx, {
    accion: `${accion}_REEMBOLSO`,
    entidad: 'reembolso',
    entidadId: r.id,
    anterior: { estado: anterior },
    nuevo: { estado: r.estado },
    motivo,
  });
  return r;
}

export interface DatosPago {
  versionEsperada: number;
  fecha: string;
  monto: number;
  medio: MedioPago;
  referencia: string;
}

/** Registra un pago YA EJECUTADO fuera del sistema. El dashboard nunca transfiere dinero. */
export function registrarPago(estado: Estado, ctx: Contexto, id: string, d: DatosPago): Reembolso {
  exigir(ctx, 'reembolsos.pagar');
  const r = buscar(estado.reembolsos, id, 'El reembolso');
  exigirVersion(r.version, d.versionEsperada);
  if (pagoVigente(r) || r.estado === 'PAGADO')
    throw new ErrorApp('DUPLICADO', 'Este reembolso ya tiene un pago.');
  if (r.estado !== 'AUTORIZADO' || !r.autorizacion) {
    throw regla('El pago solo puede registrarse cuando el reembolso está autorizado.');
  }
  exigirOrigenValido(estado, r);
  if (d.monto !== r.monto) {
    throw regla(
      `El monto pagado debe ser exactamente ${montoTexto(r.monto)} (no se admiten pagos parciales).`,
    );
  }
  exigirFechaMovimiento(estado, ctx, d.fecha);
  if (d.fecha < fechaLocal(r.autorizacion.fecha))
    throw regla('El pago no puede ser anterior a su autorización.');
  const referencia = normalizarReferencia(d.referencia);
  if (referencia.length < 3) throw new ErrorApp('VALIDACION', 'Indique la referencia del pago.');
  const usado = estado.reembolsos.find((x) =>
    x.pagos.some((p) => !p.reversado && p.medio === d.medio && p.referencia === referencia),
  );
  if (usado)
    throw new ErrorApp('DUPLICADO', `La referencia ${referencia} ya se usó en el reembolso ${usado.id}.`);
  const fecha = ctx.ahora.toISOString();
  const pago = {
    id: siguienteId(estado, 'PAG'),
    fecha: d.fecha,
    monto: d.monto,
    medio: d.medio,
    referencia,
    usuario: ctx.actor.nombre,
    fechaRegistro: fecha,
    reversado: null,
  };
  r.pagos.push(pago);
  r.estado = 'PAGADO';
  r.version++;
  r.historial.push({ fecha, usuario: ctx.actor.nombre, accion: 'Pago registrado', motivo: referencia });
  auditar(estado, ctx, {
    accion: 'REGISTRAR_PAGO',
    entidad: 'reembolso',
    entidadId: r.id,
    anterior: { estado: 'AUTORIZADO' },
    nuevo: { estado: 'PAGADO', pago },
  });
  encolar(estado, ctx, {
    tipo: 'REEMBOLSO_PAGADO',
    trabajadorId: r.trabajadorId,
    entidad: 'reembolso',
    entidadId: r.id,
    ocurrencia: pago.id,
    variables: { monto: montoTexto(r.monto) },
  });
  return r;
}

export function reversarPago(
  estado: Estado,
  ctx: Contexto,
  id: string,
  d: { versionEsperada: number; motivo: string },
): Reembolso {
  exigir(ctx, 'reembolsos.pagar');
  const r = buscar(estado.reembolsos, id, 'El reembolso');
  exigirVersion(r.version, d.versionEsperada);
  const pago = pagoVigente(r);
  if (!pago) throw regla('No hay un pago vigente que reversar.');
  const motivo = exigirMotivo(d.motivo);
  exigirPeriodoAbierto(estado, mesDe(pago.fecha));
  const fecha = ctx.ahora.toISOString();
  pago.reversado = { fecha, usuario: ctx.actor.nombre, motivo };
  r.estado = 'AUTORIZADO';
  r.version++;
  r.historial.push({ fecha, usuario: ctx.actor.nombre, accion: 'Registro de pago reversado', motivo });
  auditar(estado, ctx, {
    accion: 'REVERSAR_PAGO',
    entidad: 'reembolso',
    entidadId: r.id,
    anterior: { estado: 'PAGADO', pagoId: pago.id },
    nuevo: { estado: 'AUTORIZADO' },
    motivo,
  });
  if (anularAvisos(estado, r.id, ['REEMBOLSO_PAGADO'])) {
    encolar(estado, ctx, {
      tipo: 'PAGO_REVERSADO',
      trabajadorId: r.trabajadorId,
      entidad: 'reembolso',
      entidadId: r.id,
      ocurrencia: r.version,
      variables: { monto: montoTexto(r.monto) },
    });
  }
  return r;
}
