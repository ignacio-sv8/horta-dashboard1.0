import { createHash } from 'node:crypto';
import type { EntradaAuditoria, Estado } from '../../../shared/tipos';
import type { Contexto } from './contexto';

export type NuevaAuditoria = Omit<EntradaAuditoria, 'id' | 'hashPrevio' | 'hash'>;

export const HASH_INICIAL = '0'.repeat(64);

/** Serialización estable (claves ordenadas) para que el hash no dependa del orden. */
export function estable(valor: unknown): string {
  if (valor === undefined) return 'null';
  if (valor === null || typeof valor !== 'object') return JSON.stringify(valor);
  if (Array.isArray(valor)) return `[${valor.map(estable).join(',')}]`;
  const objeto = valor as Record<string, unknown>;
  return `{${Object.keys(objeto)
    .filter((k) => objeto[k] !== undefined)
    .sort()
    .map((k) => `${JSON.stringify(k)}:${estable(objeto[k])}`)
    .join(',')}}`;
}

export function sellar(entrada: NuevaAuditoria, id: string, hashPrevio: string): EntradaAuditoria {
  // Copia profunda: la auditoría guarda el valor del momento, no una referencia que luego cambie.
  const base = JSON.parse(JSON.stringify({ ...entrada, id, hashPrevio })) as Omit<EntradaAuditoria, 'hash'>;
  const hash = createHash('sha256').update(estable(base)).digest('hex');
  return { ...base, hash };
}

/** Verifica la cadena de hashes: detecta ediciones o borrados intermedios. */
export function verificarCadena(entradas: readonly EntradaAuditoria[]): {
  integra: boolean;
  primeraFalla: string | null;
} {
  let previo = HASH_INICIAL;
  for (const e of entradas) {
    const { hash, ...resto } = e;
    const calculado = createHash('sha256').update(estable(resto)).digest('hex');
    if (e.hashPrevio !== previo || calculado !== hash) return { integra: false, primeraFalla: e.id };
    previo = hash;
  }
  return { integra: true, primeraFalla: null };
}

export function agregarAuditoria(estado: Estado, entrada: NuevaAuditoria): EntradaAuditoria {
  const previo = estado.auditoria.at(-1)?.hash ?? HASH_INICIAL;
  const sellada = sellar(entrada, siguienteId(estado, 'AUD', 6), previo);
  estado.auditoria.push(sellada);
  return sellada;
}

export interface Hecho {
  accion: string;
  entidad: string;
  entidadId: string;
  anterior?: unknown;
  nuevo?: unknown;
  motivo?: string | null;
}

export function entradaDe(
  ctx: Contexto,
  hecho: Hecho,
  resultado: EntradaAuditoria['resultado'] = 'OK',
): NuevaAuditoria {
  return {
    fecha: ctx.ahora.toISOString(),
    usuarioId: ctx.actor.id,
    usuario: ctx.actor.nombre,
    rol: ctx.actor.rol,
    accion: hecho.accion,
    entidad: hecho.entidad,
    entidadId: hecho.entidadId,
    anterior: hecho.anterior ?? null,
    nuevo: hecho.nuevo ?? null,
    motivo: hecho.motivo ?? null,
    resultado,
    correlacionId: ctx.correlacionId,
  };
}

export function auditar(estado: Estado, ctx: Contexto, hecho: Hecho): void {
  agregarAuditoria(estado, entradaDe(ctx, hecho));
}

export function siguienteId(estado: Estado, prefijo: string, ancho = 5): string {
  const n = (estado.meta.secuencias[prefijo] ?? 0) + 1;
  estado.meta.secuencias[prefijo] = n;
  return `${prefijo}-${String(n).padStart(ancho, '0')}`;
}
