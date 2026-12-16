/** Textos visibles. Los códigos internos nunca se muestran a Administración ni a Finanzas. */
export type Tono = 'verde' | 'amarillo' | 'rojo' | 'azul' | 'gris' | 'naranja';

export const ETIQUETAS: Record<string, Record<string, [string, Tono]>> = {
  tecnico: {
    RECIBIDO: ['Recibido', 'azul'],
    PENDIENTE_LECTURA: ['Pendiente de lectura', 'amarillo'],
    PENDIENTE_INFORMACION: ['Por completar o confirmar', 'amarillo'],
    CON_PROBLEMAS: ['Con problemas', 'rojo'],
    REGISTRADO: ['Registrado', 'azul'],
  },
  financiero: {
    PENDIENTE: ['Pendiente de revisión', 'amarillo'],
    EN_REVISION: ['En revisión', 'azul'],
    OBSERVADO: ['Observado', 'naranja'],
    APROBADO: ['Aprobado', 'verde'],
    RECHAZADO: ['Rechazado', 'rojo'],
    NO_DISPONIBLE: ['Sin módulo financiero', 'gris'],
  },
  drive: {
    VERIFICADO: ['Respaldo verificado', 'verde'],
    PENDIENTE: ['Respaldo pendiente', 'amarillo'],
    NO_DISPONIBLE: ['Respaldo no disponible', 'rojo'],
  },
  sheets: {
    SINCRONIZADO: ['Sincronizado', 'verde'],
    PENDIENTE: ['Por sincronizar', 'amarillo'],
    ERROR: ['Error de sincronización', 'rojo'],
  },
  origen: {
    PROPIO: ['Dinero propio', 'azul'],
    ANTICIPO: ['Anticipo', 'azul'],
    EMPRESA: ['Fondos de la empresa', 'azul'],
    SIN_DEFINIR: ['Sin definir', 'gris'],
  },
  duplicado: {
    NINGUNO: ['Sin alerta', 'gris'],
    POSIBLE: ['Posible duplicado', 'naranja'],
    FUERTE: ['Duplicado', 'rojo'],
  },
  documento: {
    BOLETA: ['Boleta', 'gris'],
    FACTURA: ['Factura', 'gris'],
    PEAJE: ['Peaje', 'gris'],
    OTRO: ['Otro', 'gris'],
  },
  trabajador: {
    PENDIENTE: ['Pendiente', 'amarillo'],
    AUTORIZADO: ['Autorizado', 'verde'],
    RECHAZADO: ['Rechazado', 'rojo'],
    INACTIVO: ['Inactivo', 'gris'],
  },
  anticipo: { ENTREGADO: ['Entregado', 'azul'], CERRADO: ['Cerrado', 'verde'], ANULADO: ['Anulado', 'gris'] },
  reembolso: {
    PENDIENTE_AUTORIZACION: ['Pendiente de autorización', 'amarillo'],
    AUTORIZADO: ['Autorizado para pago', 'azul'],
    PAGADO: ['Pagado', 'verde'],
    OBSERVADO: ['Observado', 'naranja'],
    RECHAZADO: ['Rechazado', 'rojo'],
    ANULADO: ['Anulado', 'gris'],
  },
  medio: {
    TRANSFERENCIA: ['Transferencia', 'gris'],
    EFECTIVO: ['Efectivo', 'gris'],
    VALE_VISTA: ['Vale vista', 'gris'],
    OTRO: ['Otro', 'gris'],
  },
  notificacion: {
    PENDIENTE: ['Pendiente de envío', 'amarillo'],
    EN_PROCESO: ['En proceso', 'azul'],
    ENVIADO: ['Enviado (entrega no confirmada)', 'verde'],
    FALLIDO: ['Fallido', 'rojo'],
    POR_VERIFICAR: ['Por verificar', 'naranja'],
    CANCELADO: ['Cancelado', 'gris'],
  },
  tipoNotificacion: {
    AVISO_AUTOMATICO: ['Aviso automático', 'gris'],
    RESPUESTA_ASISTENTE: ['Respuesta del asistente', 'gris'],
    MENSAJE_WHATSAPP: ['Mensaje de WhatsApp', 'gris'],
    INSCRIPCION_AUTORIZADA: ['Inscripción autorizada', 'verde'],
    INSCRIPCION_RECHAZADA: ['Inscripción rechazada', 'rojo'],
    GASTO_APROBADO: ['Gasto aprobado', 'verde'],
    GASTO_RECHAZADO: ['Gasto rechazado', 'rojo'],
    GASTO_OBSERVADO: ['Gasto observado', 'naranja'],
    ACLARACION_SOLICITADA: ['Aclaración solicitada', 'naranja'],
    DECISION_REVERTIDA: ['Decisión revertida', 'gris'],
    ANTICIPO_REGISTRADO: ['Anticipo registrado', 'azul'],
    ANTICIPO_ANULADO: ['Anticipo anulado', 'gris'],
    REEMBOLSO_PAGADO: ['Reembolso pagado', 'verde'],
    PAGO_REVERSADO: ['Pago reversado', 'gris'],
  },
  severidad: {
    BAJA: ['Baja', 'gris'],
    MEDIA: ['Media', 'amarillo'],
    ALTA: ['Alta', 'naranja'],
    CRITICA: ['Crítica', 'rojo'],
  },
  incidencia: {
    ABIERTA: ['Abierta', 'rojo'],
    EN_GESTION: ['En gestión', 'amarillo'],
    RESUELTA: ['Resuelta', 'verde'],
  },
  naturaleza: {
    TECNICA: ['Falla técnica', 'azul'],
    DOCUMENTAL: ['Documento', 'amarillo'],
    ADMINISTRATIVA: ['Administrativa', 'gris'],
  },
  resultado: { OK: ['Correcto', 'verde'], RECHAZADO: ['Rechazado', 'naranja'], ERROR: ['Error', 'rojo'] },
};

export function etiqueta(grupo: string, codigo: string): [string, Tono] {
  return ETIQUETAS[grupo]?.[codigo] ?? [codigo, 'gris'];
}
export const texto = (grupo: string, codigo: string): string => etiqueta(grupo, codigo)[0];
