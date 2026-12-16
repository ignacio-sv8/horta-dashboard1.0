export type CodigoError =
  | 'NO_AUTENTICADO'
  | 'SIN_PERMISO'
  | 'CSRF'
  | 'ORIGEN_NO_PERMITIDO'
  | 'NO_ENCONTRADO'
  | 'VALIDACION'
  | 'REGLA_NEGOCIO'
  | 'CONFLICTO_VERSION'
  | 'CONFLICTO_IDEMPOTENCIA'
  | 'DUPLICADO'
  | 'PERIODO_CERRADO'
  | 'SOLO_LECTURA'
  | 'DEMASIADOS_INTENTOS'
  | 'CAMBIO_CLAVE_REQUERIDO'
  | 'CARGA_EXCESIVA'
  | 'SERVICIO_NO_DISPONIBLE'
  | 'ERROR_INTERNO';

const ESTADO_HTTP: Record<CodigoError, number> = {
  NO_AUTENTICADO: 401,
  SIN_PERMISO: 403,
  CSRF: 403,
  ORIGEN_NO_PERMITIDO: 403,
  NO_ENCONTRADO: 404,
  VALIDACION: 400,
  REGLA_NEGOCIO: 422,
  CONFLICTO_VERSION: 409,
  CONFLICTO_IDEMPOTENCIA: 409,
  DUPLICADO: 409,
  PERIODO_CERRADO: 409,
  SOLO_LECTURA: 409,
  DEMASIADOS_INTENTOS: 429,
  CAMBIO_CLAVE_REQUERIDO: 403,
  CARGA_EXCESIVA: 413,
  SERVICIO_NO_DISPONIBLE: 503,
  ERROR_INTERNO: 500,
};

export class ErrorApp extends Error {
  readonly codigo: CodigoError;
  readonly detalles: unknown;
  constructor(codigo: CodigoError, mensaje: string, detalles?: unknown) {
    super(mensaje);
    this.name = 'ErrorApp';
    this.codigo = codigo;
    this.detalles = detalles;
  }
  get estadoHttp(): number {
    return ESTADO_HTTP[this.codigo];
  }
}

export const regla = (mensaje: string, detalles?: unknown): ErrorApp =>
  new ErrorApp('REGLA_NEGOCIO', mensaje, detalles);
export const noEncontrado = (que = 'El registro'): ErrorApp =>
  new ErrorApp('NO_ENCONTRADO', `${que} no existe o no tiene acceso.`);
