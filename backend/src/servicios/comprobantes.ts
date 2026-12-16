import { mesDe } from '../../../shared/formato';
import type { Comprobante, Estado, EstadoFinanciero, Reembolso } from '../../../shared/tipos';
import { ErrorApp, noEncontrado, regla } from '../errores';
import { areaRestringida } from './alcance';
import { auditar, siguienteId } from './auditoria';
import {
  buscar,
  exigirMotivo,
  exigirPeriodoAbierto,
  exigirVersion,
  hoy,
  montoTexto,
  pagoVigente,
  periodoCerrado,
  periodoDe,
  reembolsoVigente,
  saldoAnticipo,
} from './comun';
import { exigir, type Contexto } from './contexto';
import { anularAvisos, encolar, variablesGasto } from './notificaciones';

const DECIDIBLES: EstadoFinanciero[] = ['PENDIENTE', 'EN_REVISION', 'OBSERVADO'];

export function obtenerVisible(estado: Estado, ctx: Contexto, id: string): Comprobante {
  const c = estado.comprobantes.find((x) => x.id === id);
  const area = areaRestringida(ctx);
  // Misma respuesta para "no existe" y "es de otra área": no se revela su existencia.
  if (!c || (area && c.areaId !== area)) throw noEncontrado('El comprobante');
  return c;
}

/** Razones por las que un comprobante NO puede aprobarse. Lista vacía = aprobable. */
export function bloqueosAprobacion(estado: Readonly<Estado>, c: Comprobante, fechaHoy: string): string[] {
  const b: string[] = [];
  if (c.estadoTecnico !== 'REGISTRADO') b.push('El comprobante aún no está registrado por HORTA IA.');
  if (!c.confirmacionTrabajador) b.push('Falta la confirmación del trabajador.');
  if (c.estadoDrive !== 'VERIFICADO') b.push('El respaldo del documento no está verificado.');
  if (c.monto === null || !Number.isSafeInteger(c.monto) || c.monto <= 0) b.push('No tiene un monto válido.');
  if (!c.fechaDocumento) b.push('Falta la fecha del documento.');
  else if (c.fechaDocumento > fechaHoy) b.push('La fecha del documento es futura.');
  if (!c.eventoId) b.push('No tiene un evento asociado.');
  if (c.origenFondos === 'SIN_DEFINIR') b.push('No se ha definido el origen de los fondos.');
  if (c.duplicado === 'FUERTE') b.push(`Es un duplicado${c.duplicadoDe ? ` de ${c.duplicadoDe}` : ''}.`);
  for (const i of estado.incidencias) {
    if (i.comprobanteId === c.id && i.bloqueaAprobacion && i.estado !== 'RESUELTA') {
      b.push(`Incidencia pendiente: ${i.tipo} (${i.id}).`);
    }
  }
  return b;
}

/** Período contable de una decisión. Nunca se asigna silenciosamente a un mes cerrado. */
function resolverPeriodo(estado: Estado, ctx: Contexto, c: Comprobante, solicitado?: string): string {
  const documento = periodoDe(c);
  const actual = mesDe(hoy(ctx));
  const destino = solicitado ?? documento;
  if (destino < documento) throw regla('El período contable no puede ser anterior al del documento.');
  if (destino > actual) throw regla('El período contable no puede ser futuro.');
  if (periodoCerrado(estado, destino)) {
    throw new ErrorApp(
      'PERIODO_CERRADO',
      `El período ${destino} está cerrado. Seleccione un período contable abierto.`,
      { periodo: destino, periodosAbiertos: periodosAbiertos(estado, documento, actual) },
    );
  }
  return destino;
}

export function periodosAbiertos(estado: Readonly<Estado>, desde: string, hasta: string): string[] {
  const salida: string[] = [];
  let [a, m] = desde.split('-').map(Number) as [number, number];
  for (let i = 0; i < 120; i++) {
    const p = `${a}-${String(m).padStart(2, '0')}`;
    if (p > hasta) break;
    if (!periodoCerrado(estado, p)) salida.push(p);
    if (++m > 12) {
      m = 1;
      a++;
    }
  }
  return salida;
}

function registrarMovimiento(
  estado: Estado,
  ctx: Contexto,
  c: Comprobante,
  accion: string,
  nuevo: EstadoFinanciero,
  motivo: string | null,
): void {
  const anterior = c.estadoFinanciero;
  c.estadoFinanciero = nuevo;
  c.version++;
  c.historialFinanciero.push({
    fecha: ctx.ahora.toISOString(),
    usuarioId: ctx.actor.id,
    usuario: ctx.actor.nombre,
    accion,
    estadoAnterior: anterior,
    estadoNuevo: nuevo,
    motivo,
  });
  auditar(estado, ctx, {
    accion,
    entidad: 'comprobante',
    entidadId: c.id,
    anterior: { estadoFinanciero: anterior },
    nuevo: { estadoFinanciero: nuevo, periodoContable: c.periodoContable },
    motivo,
  });
}

function exigirDecidible(c: Comprobante): void {
  if (!DECIDIBLES.includes(c.estadoFinanciero)) {
    throw regla('El gasto ya tiene una decisión. Para cambiarla debe revertirla primero.');
  }
  if (c.estadoTecnico !== 'REGISTRADO') {
    throw regla('Solo se pueden revisar comprobantes registrados por HORTA IA.');
  }
}

export interface DatosAprobacion {
  versionEsperada: number;
  anticipoId?: string;
  periodo?: string;
  confirmaPosibleDuplicado?: boolean;
  comentario?: string;
}

export function aprobar(estado: Estado, ctx: Contexto, id: string, datos: DatosAprobacion): Comprobante {
  exigir(ctx, 'comprobantes.aprobar');
  const c = obtenerVisible(estado, ctx, id);
  exigirVersion(c.version, datos.versionEsperada);
  exigirDecidible(c);
  const bloqueos = bloqueosAprobacion(estado, c, hoy(ctx));
  if (bloqueos.length)
    throw regla('El comprobante tiene problemas pendientes y no puede aprobarse.', { bloqueos });
  const comentario = datos.comentario?.trim() || null;
  if (
    c.duplicado === 'POSIBLE' &&
    (!datos.confirmaPosibleDuplicado || !comentario || comentario.length < 5)
  ) {
    throw regla(
      'Es un posible duplicado. Compare ambos documentos, confirme la revisión y explique por qué corresponde aprobarlo.',
    );
  }
  const periodo = resolverPeriodo(estado, ctx, c, datos.periodo);
  const monto = c.monto as number;
  const fecha = ctx.ahora.toISOString();

  if (c.origenFondos === 'ANTICIPO') {
    if (!datos.anticipoId) throw regla('Seleccione el anticipo al que corresponde este gasto.');
    const a = estado.anticipos.find((x) => x.id === datos.anticipoId);
    if (!a || a.trabajadorId !== c.trabajadorId) throw regla('El anticipo no pertenece a este trabajador.');
    if (a.eventoId !== c.eventoId) throw regla('El anticipo corresponde a otro evento.');
    if (a.estado !== 'ENTREGADO') throw regla('El anticipo no está vigente.');
    const { saldo } = saldoAnticipo(estado, a);
    if (monto > saldo) {
      throw regla(
        `El gasto (${montoTexto(monto)}) supera el saldo disponible del anticipo (${montoTexto(saldo)}).`,
      );
    }
    if (estado.imputaciones.some((i) => i.comprobanteId === c.id && !i.anulada)) {
      throw new ErrorApp('DUPLICADO', 'Este gasto ya está imputado a un anticipo.');
    }
    estado.imputaciones.push({
      id: siguienteId(estado, 'IMP'),
      anticipoId: a.id,
      comprobanteId: c.id,
      monto,
      periodo,
      fecha,
      usuario: ctx.actor.nombre,
      anulada: null,
    });
    a.version++;
    a.historial.push({
      fecha,
      usuario: ctx.actor.nombre,
      accion: 'Gasto imputado',
      detalle: `${c.id} · ${montoTexto(monto)}`,
    });
  } else if (datos.anticipoId) {
    throw regla('Solo los gastos financiados con anticipo pueden imputarse a un anticipo.');
  }

  c.periodoContable = periodo;
  c.fechaAprobacion = fecha;
  c.aclaracionSolicitada = false;
  if (comentario) c.comentarios.push({ fecha, usuario: ctx.actor.nombre, texto: comentario });
  registrarMovimiento(estado, ctx, c, 'APROBAR_GASTO', 'APROBADO', comentario);

  if (c.origenFondos === 'PROPIO') {
    if (reembolsoVigente(estado, c.id))
      throw new ErrorApp('DUPLICADO', 'Este gasto ya tiene un reembolso vigente.');
    const r: Reembolso = {
      id: siguienteId(estado, 'REE'),
      comprobanteId: c.id,
      trabajadorId: c.trabajadorId,
      monto,
      estado: 'PENDIENTE_AUTORIZACION',
      fechaCreacion: fecha,
      autorizacion: null,
      pagos: [],
      historial: [
        { fecha, usuario: ctx.actor.nombre, accion: 'Obligación generada al aprobar el gasto', motivo: null },
      ],
      version: 1,
    };
    estado.reembolsos.push(r);
    auditar(estado, ctx, {
      accion: 'GENERAR_REEMBOLSO',
      entidad: 'reembolso',
      entidadId: r.id,
      nuevo: { comprobanteId: c.id, monto, estado: r.estado },
    });
  }

  encolar(estado, ctx, {
    tipo: 'GASTO_APROBADO',
    trabajadorId: c.trabajadorId,
    entidad: 'comprobante',
    entidadId: c.id,
    ocurrencia: c.version,
    variables: variablesGasto(estado, c),
  });
  return c;
}

export function rechazar(
  estado: Estado,
  ctx: Contexto,
  id: string,
  datos: { versionEsperada: number; motivo: string; periodo?: string },
): Comprobante {
  exigir(ctx, 'comprobantes.aprobar');
  const c = obtenerVisible(estado, ctx, id);
  exigirVersion(c.version, datos.versionEsperada);
  exigirDecidible(c);
  const motivo = exigirMotivo(datos.motivo);
  c.periodoContable = resolverPeriodo(estado, ctx, c, datos.periodo);
  c.aclaracionSolicitada = false;
  registrarMovimiento(estado, ctx, c, 'RECHAZAR_GASTO', 'RECHAZADO', motivo);
  encolar(estado, ctx, {
    tipo: 'GASTO_RECHAZADO',
    trabajadorId: c.trabajadorId,
    entidad: 'comprobante',
    entidadId: c.id,
    ocurrencia: c.version,
    variables: variablesGasto(estado, c, motivo),
  });
  return c;
}

export function observar(
  estado: Estado,
  ctx: Contexto,
  id: string,
  datos: { versionEsperada: number; motivo: string },
  pideAclaracion = false,
): Comprobante {
  exigir(ctx, 'comprobantes.revisar');
  const c = obtenerVisible(estado, ctx, id);
  exigirVersion(c.version, datos.versionEsperada);
  exigirDecidible(c);
  const motivo = exigirMotivo(datos.motivo);
  c.aclaracionSolicitada = pideAclaracion;
  registrarMovimiento(
    estado,
    ctx,
    c,
    pideAclaracion ? 'SOLICITAR_ACLARACION' : 'OBSERVAR_GASTO',
    'OBSERVADO',
    motivo,
  );
  encolar(estado, ctx, {
    tipo: pideAclaracion ? 'ACLARACION_SOLICITADA' : 'GASTO_OBSERVADO',
    trabajadorId: c.trabajadorId,
    entidad: 'comprobante',
    entidadId: c.id,
    ocurrencia: c.version,
    variables: variablesGasto(estado, c, motivo),
  });
  return c;
}

export function registrarRevision(
  estado: Estado,
  ctx: Contexto,
  id: string,
  datos: { versionEsperada: number; comentario?: string },
): Comprobante {
  exigir(ctx, 'comprobantes.revisar');
  const c = obtenerVisible(estado, ctx, id);
  exigirVersion(c.version, datos.versionEsperada);
  exigirDecidible(c);
  const comentario = datos.comentario?.trim() || null;
  if (comentario)
    c.comentarios.push({ fecha: ctx.ahora.toISOString(), usuario: ctx.actor.nombre, texto: comentario });
  registrarMovimiento(estado, ctx, c, 'REGISTRAR_REVISION', 'EN_REVISION', comentario);
  return c;
}

export function comentar(estado: Estado, ctx: Contexto, id: string, datos: { texto: string }): Comprobante {
  exigir(ctx, 'comprobantes.revisar');
  const c = obtenerVisible(estado, ctx, id);
  const texto = datos.texto.trim();
  if (!texto) throw new ErrorApp('VALIDACION', 'El comentario está vacío.');
  c.comentarios.push({ fecha: ctx.ahora.toISOString(), usuario: ctx.actor.nombre, texto });
  c.version++;
  auditar(estado, ctx, {
    accion: 'COMENTAR_GASTO',
    entidad: 'comprobante',
    entidadId: c.id,
    nuevo: { comentario: texto },
  });
  return c;
}

/** Operación excepcional y auditada: nunca borra historial. */
export function revertir(
  estado: Estado,
  ctx: Contexto,
  id: string,
  datos: { versionEsperada: number; motivo: string },
): Comprobante {
  exigir(ctx, 'comprobantes.revertir');
  const c = obtenerVisible(estado, ctx, id);
  exigirVersion(c.version, datos.versionEsperada);
  if (c.estadoFinanciero !== 'APROBADO' && c.estadoFinanciero !== 'RECHAZADO') {
    throw regla('Solo se pueden revertir gastos aprobados o rechazados.');
  }
  const motivo = exigirMotivo(datos.motivo);
  if (c.periodoContable) exigirPeriodoAbierto(estado, c.periodoContable);
  const fecha = ctx.ahora.toISOString();

  const reembolso = reembolsoVigente(estado, c.id);
  if (reembolso) {
    if (pagoVigente(reembolso)) {
      throw regla(`El reembolso ${reembolso.id} está pagado. Reverse primero el registro de pago.`);
    }
    const anterior = reembolso.estado;
    reembolso.estado = 'ANULADO';
    reembolso.version++;
    reembolso.historial.push({
      fecha,
      usuario: ctx.actor.nombre,
      accion: 'Anulado por reversión del gasto',
      motivo,
    });
    auditar(estado, ctx, {
      accion: 'ANULAR_REEMBOLSO',
      entidad: 'reembolso',
      entidadId: reembolso.id,
      anterior: { estado: anterior },
      nuevo: { estado: 'ANULADO' },
      motivo,
    });
  }
  const imputacion = estado.imputaciones.find((i) => i.comprobanteId === c.id && !i.anulada);
  if (imputacion) {
    const a = buscar(estado.anticipos, imputacion.anticipoId, 'El anticipo');
    if (a.estado !== 'ENTREGADO')
      throw regla(`El anticipo ${a.id} está cerrado. Reábralo antes de revertir.`);
    imputacion.anulada = { fecha, usuario: ctx.actor.nombre, motivo };
    a.version++;
    a.historial.push({
      fecha,
      usuario: ctx.actor.nombre,
      accion: 'Imputación anulada',
      detalle: `${c.id}: ${motivo}`,
    });
  }
  const previo = c.estadoFinanciero;
  c.periodoContable = null;
  c.fechaAprobacion = null;
  registrarMovimiento(estado, ctx, c, 'REVERTIR_DECISION', 'PENDIENTE', motivo);
  const pudoLlegar = anularAvisos(estado, c.id, [
    previo === 'APROBADO' ? 'GASTO_APROBADO' : 'GASTO_RECHAZADO',
  ]);
  if (pudoLlegar) {
    encolar(estado, ctx, {
      tipo: 'DECISION_REVERTIDA',
      trabajadorId: c.trabajadorId,
      entidad: 'comprobante',
      entidadId: c.id,
      ocurrencia: c.version,
      variables: variablesGasto(estado, c),
    });
  }
  return c;
}

export const MAXIMO_MASIVO = 100;

/** Criterio de aprobación masiva: más estricto que la aprobación individual. */
export function evaluarMasivo(estado: Readonly<Estado>, c: Comprobante, fechaHoy: string): string[] {
  const motivos = bloqueosAprobacion(estado, c, fechaHoy);
  if (c.estadoFinanciero === 'APROBADO' || c.estadoFinanciero === 'RECHAZADO')
    motivos.push('Ya tiene una decisión.');
  if (c.estadoFinanciero === 'OBSERVADO') motivos.push('Está observado: debe revisarse individualmente.');
  if (c.duplicado === 'POSIBLE') motivos.push('Posible duplicado: requiere revisión individual.');
  if (c.origenFondos === 'ANTICIPO') motivos.push('Requiere elegir el anticipo: apruébelo individualmente.');
  if (c.fechaDocumento && periodoCerrado(estado, periodoDe(c))) {
    motivos.push('Su período está cerrado: apruébelo individualmente.');
  }
  return motivos;
}

export function aprobarMasivo(
  estado: Estado,
  ctx: Contexto,
  datos: { items: { id: string; versionEsperada: number }[] },
): { aprobados: number; monto: number } {
  exigir(ctx, 'comprobantes.aprobar');
  if (!datos.items.length || datos.items.length > MAXIMO_MASIVO) {
    throw new ErrorApp('VALIDACION', `Seleccione entre 1 y ${MAXIMO_MASIVO} comprobantes.`);
  }
  if (new Set(datos.items.map((i) => i.id)).size !== datos.items.length) {
    throw new ErrorApp('VALIDACION', 'La selección contiene comprobantes repetidos.');
  }
  const rechazados: { id: string; motivos: string[] }[] = [];
  for (const item of datos.items) {
    const c = obtenerVisible(estado, ctx, item.id);
    exigirVersion(c.version, item.versionEsperada);
    const motivos = evaluarMasivo(estado, c, hoy(ctx));
    if (motivos.length) rechazados.push({ id: c.id, motivos });
  }
  // Todo o nada: la transacción completa se descarta si un documento no es elegible.
  if (rechazados.length) {
    throw regla('La selección incluye comprobantes que no admiten aprobación masiva.', { rechazados });
  }
  let monto = 0;
  for (const item of datos.items) monto += aprobar(estado, ctx, item.id, item).monto as number;
  return { aprobados: datos.items.length, monto };
}
