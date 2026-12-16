import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import type { EntradaAuditoria, Estado } from '../../../../shared/tipos';
import { ErrorApp } from '../../errores';
import { HASH_INICIAL, sellar, type NuevaAuditoria } from '../../servicios/auditoria';
import type { Almacen } from '../almacen';
import type { EjecutorSql } from './ejecutor';
import { construirEstado } from './mapeo';

/**
 * Adaptador PostgreSQL de SOLO LECTURA. La auditoría propia del dashboard (accesos,
 * exportaciones) se guarda en un archivo local de solo anexado mientras no exista horta_fin.
 */
export class AlmacenPostgres implements Almacen {
  readonly modo = 'postgres' as const;
  readonly soloLectura = true;
  readonly finanzasDisponibles = false;
  private cache: { hasta: number; estado: Estado } | null = null;
  private auditoria: EntradaAuditoria[];

  constructor(
    private readonly ejecutor: EjecutorSql,
    private readonly rutaAuditoria: string,
    private readonly vigenciaMs = 5000,
  ) {
    this.auditoria = existsSync(rutaAuditoria)
      ? readFileSync(rutaAuditoria, 'utf8')
          .split('\n')
          .filter(Boolean)
          .map((l) => JSON.parse(l) as EntradaAuditoria)
      : [];
  }

  async leer(): Promise<Readonly<Estado>> {
    if (!this.cache || Date.now() > this.cache.hasta) {
      let filas;
      try {
        filas = await this.ejecutor.leerVistas();
      } catch (e) {
        if (e instanceof ErrorApp) throw e;
        const codigo = (e as { code?: string }).code ?? 'sin código';
        console.error(`Error de PostgreSQL (${codigo}).`);
        throw new ErrorApp(
          'SERVICIO_NO_DISPONIBLE',
          'No fue posible consultar la base de datos. Intente nuevamente.',
        );
      }
      this.cache = { hasta: Date.now() + this.vigenciaMs, estado: construirEstado(filas, new Date()) };
    }
    return { ...this.cache.estado, auditoria: this.auditoria };
  }

  transaccion<T>(_fn: (estado: Estado) => T): Promise<T> {
    return Promise.reject(new ErrorApp('SOLO_LECTURA', 'El adaptador PostgreSQL es de solo lectura.'));
  }

  async registrarAuditoria(entrada: NuevaAuditoria): Promise<EntradaAuditoria> {
    const previo = this.auditoria.at(-1)?.hash ?? HASH_INICIAL;
    const sellada = sellar(entrada, `AUD-${String(this.auditoria.length + 1).padStart(6, '0')}`, previo);
    mkdirSync(dirname(this.rutaAuditoria), { recursive: true });
    appendFileSync(this.rutaAuditoria, `${JSON.stringify(sellada)}\n`, { encoding: 'utf8', mode: 0o600 });
    this.auditoria = [...this.auditoria, sellada];
    return sellada;
  }

  async salud(): Promise<{ disponible: boolean; detalle: string }> {
    try {
      await this.ejecutor.verificar();
      return { disponible: true, detalle: 'PostgreSQL en solo lectura' };
    } catch {
      return { disponible: false, detalle: 'PostgreSQL sin conexión' };
    }
  }

  cerrar(): Promise<void> {
    return this.ejecutor.cerrar();
  }
}
