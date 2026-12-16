/** Limitador de intentos fallidos en memoria (ventana deslizante). */
export class Limitador {
  private readonly fallos = new Map<string, number[]>();

  constructor(
    private readonly maximo: number,
    private readonly ventanaMs: number,
  ) {}

  private vigentes(clave: string, ahora: number): number[] {
    const l = (this.fallos.get(clave) ?? []).filter((t) => ahora - t < this.ventanaMs);
    if (l.length) this.fallos.set(clave, l);
    else this.fallos.delete(clave);
    return l;
  }

  /** Segundos que faltan para permitir otro intento; 0 si está permitido. */
  espera(clave: string, ahora: number): number {
    const l = this.vigentes(clave, ahora);
    if (l.length < this.maximo) return 0;
    return Math.ceil((this.ventanaMs - (ahora - l[l.length - this.maximo]!)) / 1000);
  }

  registrarFallo(clave: string, ahora: number): void {
    this.fallos.set(clave, [...this.vigentes(clave, ahora), ahora]);
  }

  limpiar(clave: string): void {
    this.fallos.delete(clave);
  }
}
