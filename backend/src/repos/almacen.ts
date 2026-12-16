import type { EntradaAuditoria, Estado } from '../../../shared/tipos';
import type { NuevaAuditoria } from '../servicios/auditoria';

/**
 * Contrato de persistencia. Los servicios de negocio solo conocen esta interfaz.
 */
export interface Almacen {
  readonly modo: 'demo' | 'postgres';
  readonly soloLectura: boolean;
  /** Indica si existen datos de revisión financiera, anticipos, reembolsos y períodos. */
  readonly finanzasDisponibles: boolean;
  /** Instantánea consistente. Quien la recibe NO debe modificarla. */
  leer(): Promise<Readonly<Estado>>;
  /**
   * Operación atómica: `fn` trabaja sobre una copia y es síncrona. Si lanza un error,
   * no se persiste nada; si termina, todos sus cambios (incluida auditoría y outbox) se guardan juntos.
   */
  transaccion<T>(fn: (estado: Estado) => T): Promise<T>;
  /** Auditoría fuera de una transacción de negocio (accesos, intentos rechazados, exportaciones). */
  registrarAuditoria(entrada: NuevaAuditoria): Promise<EntradaAuditoria>;
  salud(): Promise<{ disponible: boolean; detalle: string }>;
  cerrar(): Promise<void>;
}
