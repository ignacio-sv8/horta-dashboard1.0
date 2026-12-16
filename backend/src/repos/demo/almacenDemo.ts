import { existsSync, readFileSync, statSync } from 'node:fs';
import type { EntradaAuditoria, Estado } from '../../../../shared/tipos';
import { ErrorApp } from '../../errores';
import { agregarAuditoria, type NuevaAuditoria } from '../../servicios/auditoria';
import type { Almacen } from '../almacen';
import { escribirAtomico } from '../archivos';

/**
 * Adaptador DEMO: un único archivo JSON local, aislado de cualquier servicio real.
 * Las transacciones se serializan y se escriben de forma atómica.
 */
export class AlmacenDemo implements Almacen {
  readonly modo = 'demo' as const;
  readonly soloLectura = false;
  readonly finanzasDisponibles = true;
  private estado: Estado;
  private marca = 0;
  private cola: Promise<unknown> = Promise.resolve();
  /** Solo para pruebas: simula una caída del almacenamiento. */
  fallaSimulada: 'lectura' | 'escritura' | null = null;

  constructor(
    private readonly ruta: string | null,
    semilla: () => Estado,
  ) {
    if (ruta && existsSync(ruta)) {
      this.estado = this.cargar(ruta);
      this.marca = statSync(ruta).mtimeMs;
    } else {
      this.estado = semilla();
      this.persistir(this.estado);
    }
  }

  private cargar(ruta: string): Estado {
    const datos = JSON.parse(readFileSync(ruta, 'utf8')) as Estado;
    if (datos?.meta?.formato !== 1 || datos.meta.modo !== 'demo') {
      throw new Error(`El archivo ${ruta} no es un almacén DEMO válido. No se utilizará.`);
    }
    return datos;
  }

  private persistir(estado: Estado): void {
    if (!this.ruta) return;
    escribirAtomico(this.ruta, JSON.stringify(estado));
    this.marca = statSync(this.ruta).mtimeMs;
  }

  /** Recarga si otro proceso (p. ej. demo:reiniciar) cambió el archivo. */
  private refrescar(): void {
    if (!this.ruta || !existsSync(this.ruta)) return;
    if (statSync(this.ruta).mtimeMs !== this.marca) {
      this.estado = this.cargar(this.ruta);
      this.marca = statSync(this.ruta).mtimeMs;
    }
  }

  async leer(): Promise<Readonly<Estado>> {
    if (this.fallaSimulada === 'lectura') {
      throw new ErrorApp('SERVICIO_NO_DISPONIBLE', 'No fue posible leer los datos. Intente nuevamente.');
    }
    this.refrescar();
    return this.estado;
  }

  transaccion<T>(fn: (estado: Estado) => T): Promise<T> {
    const ejecutar = (): T => {
      this.refrescar();
      const copia = structuredClone(this.estado);
      const resultado = fn(copia);
      if (this.fallaSimulada === 'escritura') {
        throw new ErrorApp(
          'SERVICIO_NO_DISPONIBLE',
          'No fue posible guardar los cambios. No se modificó nada.',
        );
      }
      try {
        this.persistir(copia);
      } catch {
        throw new ErrorApp(
          'SERVICIO_NO_DISPONIBLE',
          'No fue posible guardar los cambios. No se modificó nada.',
        );
      }
      this.estado = copia;
      return structuredClone(resultado);
    };
    const promesa = this.cola.then(ejecutar);
    this.cola = promesa.catch(() => undefined);
    return promesa;
  }

  registrarAuditoria(entrada: NuevaAuditoria): Promise<EntradaAuditoria> {
    return this.transaccion((estado) => agregarAuditoria(estado, entrada));
  }

  async salud(): Promise<{ disponible: boolean; detalle: string }> {
    return { disponible: this.fallaSimulada === null, detalle: 'Almacenamiento local de demostración' };
  }

  async cerrar(): Promise<void> {
    await this.cola;
  }
}
