import { randomBytes } from 'node:crypto';
import { clp } from '../../../shared/formato';
import type { Comprobante, Estado, Notificacion, TipoNotificacion } from '../../../shared/tipos';
import { ErrorApp, regla } from '../errores';
import { auditar, siguienteId } from './auditoria';
import { buscar, exigirVersion } from './comun';
import { exigir, type Contexto } from './contexto';

export const MAXIMO_INTENTOS = 5;
const DURACION_RECLAMO_MS = 5 * 60_000;
const VENTANA_META_MS = 24 * 60 * 60_000;

function redactar(tipo: TipoNotificacion, v: Record<string, string>): string {
  const evento = v.evento ? `, correspondiente a ${v.evento}` : '';
  switch (tipo) {
    case 'GASTO_APROBADO':
      return `Hola. Finanzas ha aprobado tu comprobante de ${v.comercio} por ${v.monto}${evento}.\n\nSi necesitas más información, contacta a Administración.`;
    case 'GASTO_RECHAZADO':
      return `Tu comprobante de ${v.monto} fue rechazado por Finanzas.\n\nMotivo: ${v.motivo}\n\nSi necesitas aclararlo, puedes comunicarte con Administración.`;
    case 'GASTO_OBSERVADO':
      return `Finanzas dejó una observación en tu comprobante de ${v.monto}.\n\nObservación: ${v.motivo}`;
    case 'ACLARACION_SOLICITADA':
      return `Finanzas necesita revisar información adicional de tu comprobante de ${v.monto}.\n\nObservación: ${v.motivo}`;
    case 'DECISION_REVERTIDA':
      return `Finanzas dejó sin efecto la decisión anterior sobre tu comprobante de ${v.monto}. Volverá a ser revisado.`;
    case 'ANTICIPO_REGISTRADO':
      return `Se ha registrado un anticipo de ${v.monto} a tu nombre para ${v.evento}.`;
    case 'ANTICIPO_ANULADO':
      return `El registro del anticipo de ${v.monto} para ${v.evento} fue anulado por Finanzas.`;
    case 'REEMBOLSO_PAGADO':
      return `Tu reembolso de ${v.monto} ha sido registrado como pagado por Finanzas.`;
    case 'PAGO_REVERSADO':
      return `El registro de pago de tu reembolso de ${v.monto} fue dejado sin efecto por Finanzas. Será revisado.`;
    case 'INSCRIPCION_AUTORIZADA':
      return 'Tu inscripción en HORTA IA fue autorizada. Ya puedes enviar tus comprobantes.';
    case 'INSCRIPCION_RECHAZADA':
      return 'Tu solicitud de inscripción en HORTA IA no fue aprobada. Comunícate con Administración si necesitas más información.';
  }
}

export interface DatosNotificacion {
  tipo: TipoNotificacion;
  trabajadorId: string;
  entidad: string;
  entidadId: string;
  /** Distingue ocurrencias del mismo hecho (normalmente la versión de la entidad). */
  ocurrencia: string | number;
  variables?: Record<string, string>;
}

/**
 * Outbox transaccional: debe llamarse DENTRO de la misma transacción que la operación de negocio.
 * La clave única hace que repetir la llamada no genere un segundo aviso.
 */
export function encolar(estado: Estado, ctx: Contexto, d: DatosNotificacion): Notificacion {
  const clave = `${d.tipo}:${d.entidadId}:${d.ocurrencia}`;
  const existente = estado.notificaciones.find((n) => n.clave === clave);
  if (existente) return existente;
  buscar(estado.trabajadores, d.trabajadorId, 'El destinatario');
  const variables = d.variables ?? {};
  const n: Notificacion = {
    id: siguienteId(estado, 'NOT'),
    clave,
    tipo: d.tipo,
    trabajadorId: d.trabajadorId,
    mensaje: redactar(d.tipo, variables),
    variables,
    estado: 'PENDIENTE',
    creadoEn: ctx.ahora.toISOString(),
    enviadoEn: null,
    proximoIntentoEn: null,
    intentos: [],
    error: null,
    entidad: d.entidad,
    entidadId: d.entidadId,
    correlacionId: ctx.correlacionId,
    reclamo: null,
    idMensajeProveedor: null,
    simulada: estado.meta.modo === 'demo',
    version: 1,
  };
  estado.notificaciones.push(n);
  return n;
}

export function variablesGasto(estado: Estado, c: Comprobante, motivo?: string): Record<string, string> {
  const v: Record<string, string> = { comercio: c.comercio, monto: clp(c.monto) };
  const evento = estado.eventos.find((e) => e.id === c.eventoId);
  if (evento) v.evento = evento.nombre;
  if (motivo) v.motivo = motivo;
  return v;
}

/**
 * Cancela avisos aún no enviados de una decisión que se deja sin efecto.
 * Devuelve true si alguno pudo haber llegado al trabajador (corresponde avisar la corrección).
 */
export function anularAvisos(estado: Estado, entidadId: string, tipos: TipoNotificacion[]): boolean {
  let pudoLlegar = false;
  for (const n of estado.notificaciones) {
    if (n.entidadId !== entidadId || !tipos.includes(n.tipo as TipoNotificacion)) continue;
    if (n.estado === 'PENDIENTE' || n.estado === 'FALLIDO') {
      n.estado = 'CANCELADO';
      n.error = 'Cancelada: la operación que la originó fue dejada sin efecto.';
      n.version++;
    } else if (n.estado !== 'CANCELADO') {
      pudoLlegar = true;
    }
  }
  return pudoLlegar;
}

export interface MensajeParaEnvio {
  id: string;
  clave: string;
  token: string;
  telefono: string;
  tipo: string;
  modo: 'TEXTO' | 'PLANTILLA';
  texto: string;
  plantilla: { nombre: string; variables: Record<string, string> };
}

/** Reclamos vencidos sin resultado: no se reenvían solos, porque podrían haberse enviado. */
export function vencerReclamos(estado: Estado, ahora: Date): number {
  let total = 0;
  for (const n of estado.notificaciones) {
    if (n.estado === 'EN_PROCESO' && n.reclamo && new Date(n.reclamo.expira) <= ahora) {
      n.estado = 'POR_VERIFICAR';
      n.error = 'No se recibió el resultado del envío. Verifique antes de reintentar.';
      n.version++;
      total++;
    }
  }
  return total;
}

/** Entrega mensajes pendientes a un único consumidor (n8n). */
export function reclamar(
  estado: Estado,
  ctx: Contexto,
  limite: number,
  consumidor: string,
): MensajeParaEnvio[] {
  vencerReclamos(estado, ctx.ahora);
  const salida: MensajeParaEnvio[] = [];
  for (const n of estado.notificaciones) {
    if (salida.length >= limite) break;
    if (n.estado !== 'PENDIENTE' || (estado.meta.modo === 'postgres' && n.entidad === 'sistema')) continue;
    if (n.proximoIntentoEn && new Date(n.proximoIntentoEn) > ctx.ahora) continue;
    const t = estado.trabajadores.find((x) => x.id === n.trabajadorId);
    if (!t) continue;
    const token = randomBytes(16).toString('hex');
    n.estado = 'EN_PROCESO';
    n.reclamo = {
      token,
      trabajador: consumidor,
      expira: new Date(ctx.ahora.getTime() + DURACION_RECLAMO_MS).toISOString(),
    };
    n.version++;
    const dentroVentana =
      t.ultimaInteraccion !== null &&
      ctx.ahora.getTime() - new Date(t.ultimaInteraccion).getTime() < VENTANA_META_MS;
    salida.push({
      id: n.id,
      clave: n.clave,
      token,
      telefono: t.telefono,
      tipo: n.tipo,
      modo: dentroVentana ? 'TEXTO' : 'PLANTILLA',
      texto: n.mensaje,
      plantilla: { nombre: `horta_${n.tipo.toLowerCase()}`, variables: n.variables },
    });
  }
  return salida;
}

export interface ResultadoEnvio {
  token: string;
  resultado: 'ENVIADO' | 'ERROR_TEMPORAL' | 'ERROR_PERMANENTE';
  idMensaje?: string;
  error?: string;
}

export function registrarResultado(
  estado: Estado,
  ctx: Contexto,
  id: string,
  r: ResultadoEnvio,
): Notificacion {
  const n = buscar(estado.notificaciones, id, 'La notificación');
  if (!n.reclamo || n.reclamo.token !== r.token) {
    throw new ErrorApp(
      'CONFLICTO_VERSION',
      'El reclamo de esta notificación no corresponde o ya no es válido.',
    );
  }
  if (n.estado === 'ENVIADO' && r.resultado === 'ENVIADO') return n;
  if (n.estado !== 'EN_PROCESO' && n.estado !== 'POR_VERIFICAR') {
    throw regla('La notificación no está a la espera de un resultado.');
  }
  // Los mensajes de error se recortan y se limpian de posibles tokens o teléfonos.
  const error = r.error
    ? r.error
        .replace(/(bearer\s+)\S+/gi, '$1[oculto]')
        .replace(/EAA[A-Za-z0-9]+/g, '[token oculto]')
        .replace(/\d{8,}/g, '[número oculto]')
        .slice(0, 300)
    : null;
  n.intentos.push({
    numero: n.intentos.length + 1,
    fecha: ctx.ahora.toISOString(),
    resultado: r.resultado,
    error,
  });
  n.version++;
  if (r.resultado === 'ENVIADO') {
    n.estado = 'ENVIADO';
    n.enviadoEn = ctx.ahora.toISOString();
    n.idMensajeProveedor = r.idMensaje ?? null;
    n.error = null;
    n.proximoIntentoEn = null;
  } else {
    n.error = error ?? 'Error no especificado';
    if (r.resultado === 'ERROR_TEMPORAL' && n.intentos.length < MAXIMO_INTENTOS) {
      n.estado = 'PENDIENTE';
      const espera = Math.min(2 ** n.intentos.length, 60) * 60_000;
      n.proximoIntentoEn = new Date(ctx.ahora.getTime() + espera).toISOString();
    } else {
      n.estado = 'FALLIDO';
      n.proximoIntentoEn = null;
    }
  }
  return n;
}

export function reintentar(
  estado: Estado,
  ctx: Contexto,
  id: string,
  datos: { versionEsperada: number; confirmaPosibleDuplicado?: boolean },
): Notificacion {
  exigir(ctx, 'notificaciones.reintentar');
  const n = buscar(estado.notificaciones, id, 'La notificación');
  if (estado.meta.modo === 'postgres' && n.entidad === 'sistema') throw new ErrorApp('SOLO_LECTURA','Los avisos históricos se gestionan en el sistema original.');
  exigirVersion(n.version, datos.versionEsperada);
  if (n.estado !== 'FALLIDO' && n.estado !== 'POR_VERIFICAR') {
    throw regla('Solo se pueden reintentar notificaciones fallidas o por verificar.');
  }
  if (n.estado === 'POR_VERIFICAR' && !datos.confirmaPosibleDuplicado) {
    throw regla('El mensaje pudo haberse enviado. Confirme que lo verificó antes de reintentar.');
  }
  const anterior = n.estado;
  n.estado = 'PENDIENTE';
  n.proximoIntentoEn = null;
  n.reclamo = null;
  n.version++;
  auditar(estado, ctx, {
    accion: 'REINTENTAR_NOTIFICACION',
    entidad: 'notificacion',
    entidadId: n.id,
    anterior: { estado: anterior },
    nuevo: { estado: n.estado },
  });
  return n;
}
