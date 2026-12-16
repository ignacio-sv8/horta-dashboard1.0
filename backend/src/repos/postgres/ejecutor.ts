import type { Filas } from './consultas';

/** Lee todas las vistas dentro de UNA transacción de solo lectura (instantánea coherente). */
export interface EjecutorSql {
  leerVistas(): Promise<Filas>;
  verificar(): Promise<void>;
  cerrar(): Promise<void>;
}
