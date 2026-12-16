/**
 * Contratos de datos compartidos entre backend y frontend.
 *
 * IMPORTANTE: estos nombres son el contrato del dashboard. NO describen las columnas
 * reales del esquema horta_demo; la traducción se hace en las vistas de contrato
 * (integrations/postgres/01_vistas_contrato.sql).
 */

export const ESTADOS_TRABAJADOR = ['PENDIENTE', 'AUTORIZADO', 'RECHAZADO', 'INACTIVO'] as const;
export type EstadoTrabajador = (typeof ESTADOS_TRABAJADOR)[number];

export const ESTADOS_TECNICOS = [
  'RECIBIDO',
  'PENDIENTE_LECTURA',
  'PENDIENTE_INFORMACION',
  'CON_PROBLEMAS',
  'REGISTRADO',
] as const;
export type EstadoTecnico = (typeof ESTADOS_TECNICOS)[number];

export const ESTADOS_FINANCIEROS = [
  'PENDIENTE',
  'EN_REVISION',
  'OBSERVADO',
  'APROBADO',
  'RECHAZADO',
] as const;
export type EstadoFinanciero = (typeof ESTADOS_FINANCIEROS)[number];

export const ESTADOS_DRIVE = ['VERIFICADO', 'PENDIENTE', 'NO_DISPONIBLE'] as const;
export type EstadoDrive = (typeof ESTADOS_DRIVE)[number];

export const ESTADOS_SHEETS = ['SINCRONIZADO', 'PENDIENTE', 'ERROR'] as const;
export type EstadoSheets = (typeof ESTADOS_SHEETS)[number];

export const ORIGENES_FONDOS = ['PROPIO', 'ANTICIPO', 'EMPRESA', 'SIN_DEFINIR'] as const;
export type OrigenFondos = (typeof ORIGENES_FONDOS)[number];

export const NIVELES_DUPLICADO = ['NINGUNO', 'POSIBLE', 'FUERTE'] as const;
export type NivelDuplicado = (typeof NIVELES_DUPLICADO)[number];

export const TIPOS_DOCUMENTO = ['BOLETA', 'FACTURA', 'PEAJE', 'OTRO'] as const;
export type TipoDocumento = (typeof TIPOS_DOCUMENTO)[number];

export const CATEGORIAS = [
  'Combustible',
  'Alimentación',
  'Alojamiento',
  'Ferretería',
  'Peajes',
  'Traslados',
  'Estacionamiento',
  'Insumos',
  'Servicios',
  'Otros',
  'Sin categoría',
] as const;

export const ESTADOS_ANTICIPO = ['ENTREGADO', 'CERRADO', 'ANULADO'] as const;
export type EstadoAnticipo = (typeof ESTADOS_ANTICIPO)[number];

export const MEDIOS_PAGO = ['TRANSFERENCIA', 'EFECTIVO', 'VALE_VISTA', 'OTRO'] as const;
export type MedioPago = (typeof MEDIOS_PAGO)[number];

export const ESTADOS_REEMBOLSO = [
  'PENDIENTE_AUTORIZACION',
  'AUTORIZADO',
  'PAGADO',
  'OBSERVADO',
  'RECHAZADO',
  'ANULADO',
] as const;
export type EstadoReembolso = (typeof ESTADOS_REEMBOLSO)[number];

export const ESTADOS_NOTIFICACION = [
  'PENDIENTE',
  'EN_PROCESO',
  'ENVIADO',
  'FALLIDO',
  'POR_VERIFICAR',
  'CANCELADO',
] as const;
export type EstadoNotificacion = (typeof ESTADOS_NOTIFICACION)[number];

export const TIPOS_NOTIFICACION = [
  'INSCRIPCION_AUTORIZADA',
  'INSCRIPCION_RECHAZADA',
  'GASTO_APROBADO',
  'GASTO_RECHAZADO',
  'GASTO_OBSERVADO',
  'ACLARACION_SOLICITADA',
  'DECISION_REVERTIDA',
  'ANTICIPO_REGISTRADO',
  'ANTICIPO_ANULADO',
  'REEMBOLSO_PAGADO',
  'PAGO_REVERSADO',
] as const;
export type TipoNotificacion = (typeof TIPOS_NOTIFICACION)[number];

export const SEVERIDADES = ['BAJA', 'MEDIA', 'ALTA', 'CRITICA'] as const;
export type Severidad = (typeof SEVERIDADES)[number];
export const ESTADOS_INCIDENCIA = ['ABIERTA', 'EN_GESTION', 'RESUELTA'] as const;
export type EstadoIncidencia = (typeof ESTADOS_INCIDENCIA)[number];
export const NATURALEZAS_INCIDENCIA = ['TECNICA', 'DOCUMENTAL', 'ADMINISTRATIVA'] as const;
export type NaturalezaIncidencia = (typeof NATURALEZAS_INCIDENCIA)[number];

export interface Area {
  id: string;
  nombre: string;
  activa: boolean;
  version: number;
}

export interface Trabajador {
  id: string;
  nombre: string;
  /** Teléfono completo. La API solo lo entrega enmascarado, salvo consulta autorizada y auditada. */
  telefono: string;
  areaId: string;
  estado: EstadoTrabajador;
  fechaSolicitud: string;
  ultimaInteraccion: string | null;
  version: number;
}

export interface Evento {
  id: string;
  codigo: string;
  nombre: string;
  fechaInicio: string | null;
  fechaTermino: string | null;
  abierto: boolean;
  version: number;
}

export interface MovimientoFinanciero {
  fecha: string;
  usuarioId: string;
  usuario: string;
  accion: string;
  estadoAnterior: EstadoFinanciero;
  estadoNuevo: EstadoFinanciero;
  motivo: string | null;
}

export interface Correccion {
  fecha: string;
  campo: string;
  valorAnterior: string;
  valorNuevo: string;
  origen: string;
}

export interface Comprobante {
  id: string;
  rendicionId: string;
  trabajadorId: string;
  areaId: string;
  eventoId: string | null;
  fechaDocumento: string | null;
  fechaRecepcion: string;
  fechaRegistro: string | null;
  tipoDocumento: TipoDocumento;
  comercio: string;
  rutEmisor: string | null;
  folio: string | null;
  categoria: string;
  motivo: string | null;
  origenFondos: OrigenFondos;
  monto: number | null;
  estadoTecnico: EstadoTecnico;
  estadoDrive: EstadoDrive;
  estadoSheets: EstadoSheets;
  duplicado: NivelDuplicado;
  duplicadoDe: string | null;
  confirmacionTrabajador: string | null;
  observaciones: string[];
  /** Lectura original del OCR. Nunca se modifica desde el dashboard. */
  ocr: {
    comercio: string | null;
    rutEmisor: string | null;
    folio: string | null;
    fecha: string | null;
    monto: number | null;
  } | null;
  correcciones: Correccion[];
  items: { descripcion: string; cantidad: number; monto: number }[];
  driveUrl: string | null;
  estadoFinanciero: EstadoFinanciero;
  aclaracionSolicitada: boolean;
  fechaAprobacion: string | null;
  /** Período contable AAAA-MM, asignado al aprobar o rechazar. */
  periodoContable: string | null;
  historialFinanciero: MovimientoFinanciero[];
  comentarios: { fecha: string; usuario: string; texto: string }[];
  version: number;
}

export interface Anticipo {
  id: string;
  trabajadorId: string;
  areaId: string;
  eventoId: string;
  fechaEntrega: string;
  monto: number;
  motivo: string;
  medio: MedioPago;
  referencia: string;
  responsableId: string;
  responsable: string;
  observaciones: string;
  estado: EstadoAnticipo;
  fechaRegistro: string;
  historial: { fecha: string; usuario: string; accion: string; detalle: string }[];
  version: number;
}

export interface Imputacion {
  id: string;
  anticipoId: string;
  comprobanteId: string;
  monto: number;
  periodo: string;
  fecha: string;
  usuario: string;
  anulada: { fecha: string; usuario: string; motivo: string } | null;
}

export interface Devolucion {
  id: string;
  anticipoId: string;
  trabajadorId: string;
  fecha: string;
  monto: number;
  medio: MedioPago;
  referencia: string;
  observaciones: string;
  usuario: string;
  fechaRegistro: string;
  anulada: { fecha: string; usuario: string; motivo: string } | null;
}

export interface Pago {
  id: string;
  fecha: string;
  monto: number;
  medio: MedioPago;
  referencia: string;
  usuario: string;
  fechaRegistro: string;
  reversado: { fecha: string; usuario: string; motivo: string } | null;
}

export interface Reembolso {
  id: string;
  comprobanteId: string;
  trabajadorId: string;
  monto: number;
  estado: EstadoReembolso;
  fechaCreacion: string;
  autorizacion: { fecha: string; usuarioId: string; usuario: string } | null;
  pagos: Pago[];
  historial: { fecha: string; usuario: string; accion: string; motivo: string | null }[];
  version: number;
}

export interface TotalesPeriodo {
  gastos: number;
  aprobados: number;
  pendientes: number;
  observados: number;
  rechazados: number;
  anticiposEntregados: number;
  anticiposRendidos: number;
  devoluciones: number;
  saldoAnticipos: number;
  reembolsosGenerados: number;
  reembolsosPagados: number;
  reembolsosPendientes: number;
  documentosFaltantes: number;
  incidenciasAbiertas: number;
}

export interface Periodo {
  /** AAAA-MM */
  id: string;
  cerrado: boolean;
  historial: {
    fecha: string;
    usuario: string;
    accion: 'CIERRE' | 'REAPERTURA';
    motivo: string;
    totales: TotalesPeriodo;
  }[];
  version: number;
}

export interface Rendicion {
  id: string;
  trabajadorId: string;
  eventoId: string | null;
  fechaRecepcion: string;
}

export interface Incidencia {
  id: string;
  tipo: string;
  severidad: Severidad;
  naturaleza: NaturalezaIncidencia;
  fecha: string;
  trabajadorId: string | null;
  eventoId: string | null;
  comprobanteId: string | null;
  estado: EstadoIncidencia;
  intentos: number;
  responsable: string | null;
  descripcion: string;
  bloqueaAprobacion: boolean;
  observaciones: { fecha: string; usuario: string; texto: string }[];
  version: number;
}

export interface Notificacion {
  id: string;
  /** Clave única del evento de negocio: impide duplicados. */
  clave: string;
  tipo: string;
  trabajadorId: string;
  mensaje: string;
  variables: Record<string, string>;
  estado: EstadoNotificacion;
  creadoEn: string;
  enviadoEn: string | null;
  proximoIntentoEn: string | null;
  intentos: { numero: number; fecha: string; resultado: string; error: string | null }[];
  error: string | null;
  entidad: string;
  entidadId: string;
  correlacionId: string;
  reclamo: { token: string; trabajador: string; expira: string } | null;
  idMensajeProveedor: string | null;
  simulada: boolean;
  version: number;
}

export interface EntradaAuditoria {
  id: string;
  fecha: string;
  usuarioId: string;
  usuario: string;
  rol: string;
  accion: string;
  entidad: string;
  entidadId: string;
  anterior: unknown;
  nuevo: unknown;
  motivo: string | null;
  resultado: 'OK' | 'RECHAZADO' | 'ERROR';
  correlacionId: string;
  hashPrevio: string;
  hash: string;
}

export interface RegistroIdempotencia {
  clave: string;
  usuarioId: string;
  huella: string;
  respuesta: unknown;
  fecha: string;
}

export interface Estado {
  meta: { formato: 1; modo: 'demo' | 'postgres'; generadoEn: string; secuencias: Record<string, number> };
  areas: Area[];
  trabajadores: Trabajador[];
  eventos: Evento[];
  rendiciones: Rendicion[];
  comprobantes: Comprobante[];
  anticipos: Anticipo[];
  imputaciones: Imputacion[];
  devoluciones: Devolucion[];
  reembolsos: Reembolso[];
  periodos: Periodo[];
  incidencias: Incidencia[];
  notificaciones: Notificacion[];
  auditoria: EntradaAuditoria[];
  idempotencia: RegistroIdempotencia[];
}

export interface Pagina<T> {
  datos: T[];
  total: number;
  pagina: number;
  porPagina: number;
  suma?: number;
}
