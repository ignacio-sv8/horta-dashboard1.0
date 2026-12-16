import { z } from 'zod';
import type { Pagina } from '../../../shared/tipos';

export const esquemaLista = z.object({
  pagina: z.coerce.number().int().min(1).max(100000).default(1),
  porPagina: z.coerce.number().int().min(1).max(200).default(25),
  orden: z.string().max(40).optional(),
  dir: z.enum(['asc', 'desc']).default('desc'),
  q: z.string().max(100).optional(),
});
export type ParamsLista = z.infer<typeof esquemaLista>;

export const plano = (s: string): string => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

const comparar = new Intl.Collator('es-CL', { numeric: true, sensitivity: 'base' }).compare;

/** Búsqueda, orden y paginación. El orden solo admite las claves declaradas por cada listado. */
export function paginar<T extends object>(
  filas: T[],
  p: ParamsLista,
  opciones: { buscarEn: (keyof T)[]; ordenPorDefecto: keyof T; suma?: keyof T },
): Pagina<T> {
  let datos = filas;
  if (p.q?.trim()) {
    const terminos = plano(p.q.trim()).split(/\s+/);
    datos = datos.filter((fila) => {
      const texto = plano(opciones.buscarEn.map((k) => String(fila[k] ?? '')).join(' '));
      return terminos.every((t) => texto.includes(t));
    });
  }
  const primera = datos[0] ?? filas[0];
  const clave = (
    p.orden && primera && Object.hasOwn(primera, p.orden) ? p.orden : opciones.ordenPorDefecto
  ) as keyof T;
  const signo = p.dir === 'asc' ? 1 : -1;
  datos = [...datos].sort((a, b) => {
    const x = a[clave];
    const y = b[clave];
    if (x === y) return 0;
    if (x === null || x === undefined) return 1;
    if (y === null || y === undefined) return -1;
    if (typeof x === 'number' && typeof y === 'number') return (x - y) * signo;
    return comparar(String(x), String(y)) * signo;
  });
  const suma = opciones.suma
    ? datos.reduce((t, f) => t + ((f[opciones.suma as keyof T] as number | null) ?? 0), 0)
    : undefined;
  const inicio = (p.pagina - 1) * p.porPagina;
  return {
    datos: datos.slice(inicio, inicio + p.porPagina),
    total: datos.length,
    pagina: p.pagina,
    porPagina: p.porPagina,
    ...(suma === undefined ? {} : { suma }),
  };
}
