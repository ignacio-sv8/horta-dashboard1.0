import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

export interface Sesion {
  usuarioId: string;
  versionUsuario: number;
  csrf: string;
  creada: number;
  vista: number;
}

const huella = (token: string): string => createHash('sha256').update(token).digest('hex');

/**
 * Sesiones en memoria: el navegador solo conserva una cookie opaca HttpOnly; en el servidor
 * se guarda su hash. Reiniciar el backend cierra todas las sesiones.
 */
export class Sesiones {
  private readonly mapa = new Map<string, Sesion>();

  constructor(
    private readonly inactividadMs: number,
    private readonly maximaMs: number,
  ) {}

  crear(usuarioId: string, versionUsuario: number, ahora: number): { token: string; sesion: Sesion } {
    for (const [k, s] of this.mapa) if (this.vencida(s, ahora)) this.mapa.delete(k);
    const token = randomBytes(32).toString('base64url');
    const sesion = {
      usuarioId,
      versionUsuario,
      csrf: randomBytes(24).toString('base64url'),
      creada: ahora,
      vista: ahora,
    };
    this.mapa.set(huella(token), sesion);
    return { token, sesion };
  }

  private vencida(s: Sesion, ahora: number): boolean {
    return ahora - s.vista > this.inactividadMs || ahora - s.creada > this.maximaMs;
  }

  /** `renovar=false` para consultas automáticas que no deben prolongar la sesión. */
  obtener(token: string, ahora: number, renovar = true): Sesion | null {
    const k = huella(token);
    const s = this.mapa.get(k);
    if (!s) return null;
    if (this.vencida(s, ahora)) {
      this.mapa.delete(k);
      return null;
    }
    if (renovar) s.vista = ahora;
    return s;
  }

  cerrar(token: string): void {
    this.mapa.delete(huella(token));
  }

  cerrarDeUsuario(usuarioId: string): void {
    for (const [k, s] of this.mapa) if (s.usuarioId === usuarioId) this.mapa.delete(k);
  }
}

export function iguales(a: string, b: string): boolean {
  return timingSafeEqual(Buffer.from(huella(a)), Buffer.from(huella(b)));
}
