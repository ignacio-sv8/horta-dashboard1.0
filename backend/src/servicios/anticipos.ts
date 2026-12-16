import { mesDe } from '../../../shared/formato';
import { MONTO_MAXIMO } from '../../../shared/formato';
import type { Anticipo, Devolucion, Estado, MedioPago } from '../../../shared/tipos';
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
  saldoAnticipo,
} from './comun';
import { exigir, type Contexto } from './contexto';
import { anularAvisos, encolar } from './notificaciones';

function exigirMonto(monto: number): void {
  if (!Number.isSafeInteger(monto) || monto <= 0 || monto > MONTO_MAXIMO) {
    throw new ErrorApp('VALIDACION', 'El monto debe ser un número entero de pesos mayor que cero.');
  }
}

export interface DatosAnticipo {
  trabajadorId: string;
  eventoId: string;
  fechaEntrega: string;
  monto: number;
  motivo: string;
  medio: MedioPago;
  referencia: string;
  observaciones?: string;
}

export function registrarAnticipo(estado: Estado, ctx: Contexto, d: DatosAnticipo): Anticipo {
  exigir(ctx, 'anticipos.registrar');
  exigirMonto(d.monto);
  const t = buscar(estado.trabajadores, d.trabajadorId, 'El trabajador');
  if (t.estado !== 'AUTORIZADO') throw regla('Solo se pueden entregar anticipos a trabajadores autorizados.');
  const evento = buscar(estado.eventos, d.eventoId, 'El evento');
  exigirFechaMovimiento(estado, ctx, d.fechaEntrega);
  const motivo = exigirMotivo(d.motivo);
  const referencia = normalizarReferencia(d.referencia);
  if (referencia.length < 3)
    throw new ErrorApp('VALIDACION', 'Indique la referencia de la transferencia o documento.');
  const repetido = estado.anticipos.find(
    (a) => a.estado !== 'ANULADO' && a.medio === d.medio && a.referencia === referencia,
  );
  if (repetido) {
    throw new ErrorApp(
      'DUPLICADO',
      `La referencia ${referencia} ya está registrada en el anticipo ${repetido.id}.`,
    );
  }
  const fecha = ctx.ahora.toISOString();
  const a: Anticipo = {
    id: siguienteId(estado, 'ANT'),
    trabajadorId: t.id,
    areaId: t.areaId,
    eventoId: evento.id,
    fechaEntrega: d.fechaEntrega,
    monto: d.monto,
    motivo,
    medio: d.medio,
    referencia,
    responsableId: ctx.actor.id,
    responsable: ctx.actor.nombre,
    observaciones: d.observaciones?.trim() ?? '',
    estado: 'ENTREGADO',
    fechaRegistro: fecha,
    historial: [
      { fecha, usuario: ctx.actor.nombre, accion: 'Anticipo registrado', detalle: montoTexto(d.monto) },
    ],
    version: 1,
  };
  estado.anticipos.push(a);
  auditar(estado, ctx, {
    accion: 'REGISTRAR_ANTICIPO',
    entidad: 'anticipo',
    entidadId: a.id,
    nuevo: a,
    motivo,
  });
  encolar(estado, ctx, {
    tipo: 'ANTICIPO_REGISTRADO',
    trabajadorId: t.id,
    entidad: 'anticipo',
    entidadId: a.id,
    ocurrencia: 1,
    variables: { monto: montoTexto(a.monto), evento: evento.nombre },
  });
  return a;
}

function cambiarEstado(
  estado: Estado,
  ctx: Contexto,
  a: Anticipo,
  nuevo: Anticipo['estado'],
  accion: string,
  texto: string,
  motivo: string,
): Anticipo {
  const anterior = a.estado;
  a.estado = nuevo;
  a.version++;
  a.historial.push({
    fecha: ctx.ahora.toISOString(),
    usuario: ctx.actor.nombre,
    accion: texto,
    detalle: motivo,
  });
  auditar(estado, ctx, {
    accion,
    entidad: 'anticipo',
    entidadId: a.id,
    anterior: { estado: anterior },
    nuevo: { estado: nuevo },
    motivo,
  });
  return a;
}

type Cambio = { motivo: string; versionEsperada: number };

export function anularAnticipo(estado: Estado, ctx: Contexto, id: string, d: Cambio): Anticipo {
  exigir(ctx, 'anticipos.registrar');
  const a = buscar(estado.anticipos, id, 'El anticipo');
  exigirVersion(a.version, d.versionEsperada);
  const motivo = exigirMotivo(d.motivo);
  if (a.estado !== 'ENTREGADO') throw regla('Solo se puede anular un anticipo vigente.');
  const { rendido, devuelto } = saldoAnticipo(estado, a);
  if (rendido || devuelto) throw regla('Tiene gastos imputados o devoluciones. No se puede anular.');
  exigirPeriodoAbierto(estado, mesDe(a.fechaEntrega));
  cambiarEstado(estado, ctx, a, 'ANULADO', 'ANULAR_ANTICIPO', 'Anticipo anulado', motivo);
  if (anularAvisos(estado, a.id, ['ANTICIPO_REGISTRADO'])) {
    const evento = buscar(estado.eventos, a.eventoId, 'El evento');
    encolar(estado, ctx, {
      tipo: 'ANTICIPO_ANULADO',
      trabajadorId: a.trabajadorId,
      entidad: 'anticipo',
      entidadId: a.id,
      ocurrencia: a.version,
      variables: { monto: montoTexto(a.monto), evento: evento.nombre },
    });
  }
  return a;
}

export function cerrarAnticipo(estado: Estado, ctx: Contexto, id: string, d: Cambio): Anticipo {
  exigir(ctx, 'anticipos.registrar');
  const a = buscar(estado.anticipos, id, 'El anticipo');
  exigirVersion(a.version, d.versionEsperada);
  const motivo = exigirMotivo(d.motivo);
  if (a.estado !== 'ENTREGADO') throw regla('El anticipo no está vigente.');
  const { saldo } = saldoAnticipo(estado, a);
  if (saldo !== 0) throw regla(`Aún tiene un saldo pendiente de ${montoTexto(saldo)}.`);
  return cambiarEstado(estado, ctx, a, 'CERRADO', 'CERRAR_ANTICIPO', 'Anticipo cerrado', motivo);
}

export function reabrirAnticipo(estado: Estado, ctx: Contexto, id: string, d: Cambio): Anticipo {
  exigir(ctx, 'anticipos.registrar');
  const a = buscar(estado.anticipos, id, 'El anticipo');
  exigirVersion(a.version, d.versionEsperada);
  const motivo = exigirMotivo(d.motivo);
  if (a.estado !== 'CERRADO') throw regla('Solo se puede reabrir un anticipo cerrado.');
  return cambiarEstado(estado, ctx, a, 'ENTREGADO', 'REABRIR_ANTICIPO', 'Anticipo reabierto', motivo);
}

export interface DatosDevolucion {
  fecha: string;
  monto: number;
  medio: MedioPago;
  referencia: string;
  observaciones?: string;
  versionEsperada: number;
}

export function registrarDevolucion(
  estado: Estado,
  ctx: Contexto,
  anticipoId: string,
  d: DatosDevolucion,
): Devolucion {
  exigir(ctx, 'devoluciones.registrar');
  const a = buscar(estado.anticipos, anticipoId, 'El anticipo');
  exigirVersion(a.version, d.versionEsperada);
  if (a.estado !== 'ENTREGADO') throw regla('El anticipo no está vigente.');
  exigirMonto(d.monto);
  exigirFechaMovimiento(estado, ctx, d.fecha);
  if (d.fecha < a.fechaEntrega) throw regla('La devolución no puede ser anterior a la entrega del anticipo.');
  const { saldo } = saldoAnticipo(estado, a);
  if (d.monto > saldo) throw regla(`La devolución supera el saldo pendiente (${montoTexto(saldo)}).`);
  const referencia = normalizarReferencia(d.referencia);
  if (referencia.length < 3) throw new ErrorApp('VALIDACION', 'Indique la referencia de la devolución.');
  if (estado.devoluciones.some((x) => !x.anulada && x.medio === d.medio && x.referencia === referencia)) {
    throw new ErrorApp('DUPLICADO', `Ya existe una devolución con la referencia ${referencia}.`);
  }
  const fecha = ctx.ahora.toISOString();
  const dev: Devolucion = {
    id: siguienteId(estado, 'DEV'),
    anticipoId: a.id,
    trabajadorId: a.trabajadorId,
    fecha: d.fecha,
    monto: d.monto,
    medio: d.medio,
    referencia,
    observaciones: d.observaciones?.trim() ?? '',
    usuario: ctx.actor.nombre,
    fechaRegistro: fecha,
    anulada: null,
  };
  estado.devoluciones.push(dev);
  a.version++;
  a.historial.push({
    fecha,
    usuario: ctx.actor.nombre,
    accion: 'Devolución registrada',
    detalle: `${dev.id} · ${montoTexto(dev.monto)}`,
  });
  auditar(estado, ctx, {
    accion: 'REGISTRAR_DEVOLUCION',
    entidad: 'devolucion',
    entidadId: dev.id,
    nuevo: dev,
  });
  return dev;
}

export function anularDevolucion(estado: Estado, ctx: Contexto, id: string, d: Cambio): Devolucion {
  exigir(ctx, 'devoluciones.registrar');
  const dev = buscar(estado.devoluciones, id, 'La devolución');
  const a = buscar(estado.anticipos, dev.anticipoId, 'El anticipo');
  exigirVersion(a.version, d.versionEsperada);
  const motivo = exigirMotivo(d.motivo);
  if (dev.anulada) throw regla('La devolución ya está anulada.');
  if (a.estado !== 'ENTREGADO') throw regla('Reabra el anticipo antes de anular la devolución.');
  exigirPeriodoAbierto(estado, mesDe(dev.fecha));
  const fecha = ctx.ahora.toISOString();
  dev.anulada = { fecha, usuario: ctx.actor.nombre, motivo };
  a.version++;
  a.historial.push({
    fecha,
    usuario: ctx.actor.nombre,
    accion: 'Devolución anulada',
    detalle: `${dev.id}: ${motivo}`,
  });
  auditar(estado, ctx, {
    accion: 'ANULAR_DEVOLUCION',
    entidad: 'devolucion',
    entidadId: dev.id,
    anterior: { anulada: false },
    nuevo: { anulada: true },
    motivo,
  });
  return dev;
}
