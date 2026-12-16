import { z } from 'zod';
import {
  ESTADOS_DRIVE,
  ESTADOS_INCIDENCIA,
  ESTADOS_NOTIFICACION,
  ESTADOS_SHEETS,
  ESTADOS_TECNICOS,
  ESTADOS_TRABAJADOR,
  NATURALEZAS_INCIDENCIA,
  NIVELES_DUPLICADO,
  ORIGENES_FONDOS,
  SEVERIDADES,
  TIPOS_DOCUMENTO,
  type Estado,
} from '../../../../shared/tipos';
import { ErrorApp } from '../../errores';
import type { Filas, NombreConsulta } from './consultas';

const id = z.union([z.string(), z.number()]).transform(String);
const idNulo = id.nullable();
const textoNulo = z.string().nullable();
const montoNulo = z
  .string()
  .regex(/^-?\d+$/, 'el monto debe ser un entero en pesos')
  .transform(Number)
  .refine(Number.isSafeInteger, 'monto fuera del rango seguro')
  .nullable();

export const ESQUEMAS = {
  areas: z.object({ id, nombre: z.string(), activa: z.boolean() }),
  trabajadores: z.object({
    id,
    nombre: z.string(),
    telefono: z.string(),
    area_id: id,
    estado: z.enum(ESTADOS_TRABAJADOR),
    fecha_solicitud: textoNulo,
    ultima_interaccion: textoNulo,
  }),
  eventos: z.object({
    id,
    codigo: z.string(),
    nombre: z.string(),
    fecha_inicio: textoNulo,
    fecha_termino: textoNulo,
    abierto: z.boolean(),
  }),
  comprobantes: z.object({
    id,
    rendicion_id: id,
    trabajador_id: id,
    area_id: id,
    evento_id: idNulo,
    fecha_documento: textoNulo,
    fecha_recepcion: z.string(),
    fecha_registro: textoNulo,
    tipo_documento: z.enum(TIPOS_DOCUMENTO),
    comercio: z.string(),
    rut_emisor: textoNulo,
    folio: textoNulo,
    categoria: z.string(),
    motivo: textoNulo,
    origen_fondos: z.enum(ORIGENES_FONDOS),
    monto: montoNulo,
    estado_tecnico: z.enum(ESTADOS_TECNICOS),
    estado_drive: z.enum(ESTADOS_DRIVE),
    estado_sheets: z.enum(ESTADOS_SHEETS),
    duplicado: z.enum(NIVELES_DUPLICADO),
    duplicado_de: idNulo,
    confirmacion_trabajador: textoNulo,
    observaciones: textoNulo,
    drive_url: textoNulo,
  }),
  incidencias: z.object({
    id,
    tipo: z.string(),
    severidad: z.enum(SEVERIDADES),
    naturaleza: z.enum(NATURALEZAS_INCIDENCIA),
    fecha: z.string(),
    trabajador_id: idNulo,
    evento_id: idNulo,
    comprobante_id: idNulo,
    estado: z.enum(ESTADOS_INCIDENCIA),
    intentos: z.number().int(),
    bloquea_aprobacion: z.boolean(),
    descripcion: z.string(),
  }),
  notificaciones: z.object({
    id,
    tipo: z.string(),
    trabajador_id: id,
    mensaje: z.string(),
    estado: z.enum(ESTADOS_NOTIFICACION),
    creado_en: z.string(),
    enviado_en: textoNulo,
    intentos: z.number().int(),
    error: textoNulo,
  }),
} satisfies Record<NombreConsulta, z.ZodTypeAny>;

/** Una fila que no cumple el contrato detiene la lectura: nunca se omiten datos en silencio. */
function filas<N extends NombreConsulta>(nombre: N, datos: Filas): z.output<(typeof ESQUEMAS)[N]>[] {
  const vistos = new Set<string>();
  return datos[nombre].map((fila, n) => {
    const r = ESQUEMAS[nombre].safeParse(fila);
    if (!r.success) {
      const problema = r.error.issues[0]!;
      throw new ErrorApp(
        'SERVICIO_NO_DISPONIBLE',
        `La vista v_${nombre} no cumple el contrato (fila ${n + 1}, campo ${problema.path.join('.')}: ${problema.message}).`,
      );
    }
    const valor = r.data as { id: string };
    if (vistos.has(valor.id)) {
      throw new ErrorApp(
        'SERVICIO_NO_DISPONIBLE',
        `La vista v_${nombre} entrega el identificador ${valor.id} más de una vez.`,
      );
    }
    vistos.add(valor.id);
    return r.data;
  }) as z.output<(typeof ESQUEMAS)[N]>[];
}

export function construirEstado(datos: Filas, ahora: Date): Estado {
  const comprobantes = filas('comprobantes', datos);
  const rendiciones = new Map<string, Estado['rendiciones'][number]>();
  for (const c of comprobantes) {
    const r = rendiciones.get(c.rendicion_id);
    if (!r || c.fecha_recepcion < r.fechaRecepcion) {
      rendiciones.set(c.rendicion_id, {
        id: c.rendicion_id,
        trabajadorId: c.trabajador_id,
        eventoId: c.evento_id,
        fechaRecepcion: c.fecha_recepcion,
      });
    }
  }
  return {
    meta: { formato: 1, modo: 'postgres', generadoEn: ahora.toISOString(), secuencias: {} },
    areas: filas('areas', datos).map((a) => ({ ...a, version: 0 })),
    trabajadores: filas('trabajadores', datos).map((t) => ({
      id: t.id,
      nombre: t.nombre,
      telefono: t.telefono,
      areaId: t.area_id,
      estado: t.estado,
      fechaSolicitud: t.fecha_solicitud ?? '',
      ultimaInteraccion: t.ultima_interaccion,
      version: 0,
    })),
    eventos: filas('eventos', datos).map((e) => ({
      id: e.id,
      codigo: e.codigo,
      nombre: e.nombre,
      fechaInicio: e.fecha_inicio,
      fechaTermino: e.fecha_termino,
      abierto: e.abierto,
      version: 0,
    })),
    rendiciones: [...rendiciones.values()],
    comprobantes: comprobantes.map((c) => ({
      id: c.id,
      rendicionId: c.rendicion_id,
      trabajadorId: c.trabajador_id,
      areaId: c.area_id,
      eventoId: c.evento_id,
      fechaDocumento: c.fecha_documento,
      fechaRecepcion: c.fecha_recepcion,
      fechaRegistro: c.fecha_registro,
      tipoDocumento: c.tipo_documento,
      comercio: c.comercio,
      rutEmisor: c.rut_emisor,
      folio: c.folio,
      categoria: c.categoria,
      motivo: c.motivo,
      origenFondos: c.origen_fondos,
      monto: c.monto,
      estadoTecnico: c.estado_tecnico,
      estadoDrive: c.estado_drive,
      estadoSheets: c.estado_sheets,
      duplicado: c.duplicado,
      duplicadoDe: c.duplicado_de,
      confirmacionTrabajador: c.confirmacion_trabajador,
      observaciones: c.observaciones ? [c.observaciones] : [],
      ocr: null,
      correcciones: [],
      items: [],
      driveUrl: c.drive_url,
      estadoFinanciero: 'PENDIENTE',
      aclaracionSolicitada: false,
      fechaAprobacion: null,
      periodoContable: null,
      historialFinanciero: [],
      comentarios: [],
      version: 0,
    })),
    anticipos: [],
    imputaciones: [],
    devoluciones: [],
    reembolsos: [],
    periodos: [],
    incidencias: filas('incidencias', datos).map((i) => ({
      id: i.id,
      tipo: i.tipo,
      severidad: i.severidad,
      naturaleza: i.naturaleza,
      fecha: i.fecha,
      trabajadorId: i.trabajador_id,
      eventoId: i.evento_id,
      comprobanteId: i.comprobante_id,
      estado: i.estado,
      intentos: i.intentos,
      responsable: null,
      descripcion: i.descripcion,
      bloqueaAprobacion: i.bloquea_aprobacion,
      observaciones: [],
      version: 0,
    })),
    notificaciones: filas('notificaciones', datos).map((n) => ({
      id: n.id,
      clave: n.id,
      tipo: n.tipo,
      trabajadorId: n.trabajador_id,
      mensaje: n.mensaje,
      variables: {},
      estado: n.estado,
      creadoEn: n.creado_en,
      enviadoEn: n.enviado_en,
      proximoIntentoEn: null,
      intentos: Array.from({ length: Math.min(n.intentos, 100) }, (_, k) => ({
        numero: k + 1,
        fecha: n.creado_en,
        resultado: 'Registrado por el sistema',
        error: null,
      })),
      error: n.error,
      entidad: 'sistema',
      entidadId: '-',
      correlacionId: '-',
      reclamo: null,
      idMensajeProveedor: null,
      simulada: false,
      version: 0,
    })),
    auditoria: [],
    idempotencia: [],
  };
}
