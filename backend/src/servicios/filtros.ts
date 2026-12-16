import { z } from 'zod';
import { fechaValida } from '../../../shared/formato';
import { ESTADOS_FINANCIEROS, ORIGENES_FONDOS, type Comprobante } from '../../../shared/tipos';
import { fechaDeGasto } from './comun';

const opcional = <T extends z.ZodTypeAny>(esquema: T) =>
  z.preprocess((v) => (v === '' ? undefined : v), esquema.optional());
export const fechaIso = z.string().refine(fechaValida, 'Fecha inválida (use AAAA-MM-DD).');

export const esquemaFiltros = z.object({
  anio: opcional(z.string().regex(/^\d{4}$/)),
  mes: opcional(z.string().regex(/^(0[1-9]|1[0-2])$/)),
  desde: opcional(fechaIso),
  hasta: opcional(fechaIso),
  eventoId: opcional(z.string().max(60)),
  areaId: opcional(z.string().max(60)),
  trabajadorId: opcional(z.string().max(60)),
  categoria: opcional(z.string().max(60)),
  estadoFinanciero: opcional(z.enum([...ESTADOS_FINANCIEROS, 'POR_REVISAR'])),
  origen: opcional(z.enum(ORIGENES_FONDOS)),
});
export type Filtros = z.infer<typeof esquemaFiltros>;

/** Año, mes y rango se combinan (intersección). */
export function enPeriodo(fecha: string, f: Filtros): boolean {
  if (f.anio && fecha.slice(0, 4) !== f.anio) return false;
  if (f.mes && fecha.slice(5, 7) !== f.mes) return false;
  if (f.desde && fecha < f.desde) return false;
  if (f.hasta && fecha > f.hasta) return false;
  return true;
}

/** Los gastos se filtran por fecha del documento (o de recepción si aún no se ha leído). */
export function gastoCumple(c: Comprobante, f: Filtros): boolean {
  if (!enPeriodo(fechaDeGasto(c), f)) return false;
  if (f.eventoId && c.eventoId !== f.eventoId) return false;
  if (f.areaId && c.areaId !== f.areaId) return false;
  if (f.trabajadorId && c.trabajadorId !== f.trabajadorId) return false;
  if (f.categoria && c.categoria !== f.categoria) return false;
  if (f.origen && c.origenFondos !== f.origen) return false;
  if (f.estadoFinanciero) {
    if (f.estadoFinanciero === 'POR_REVISAR') {
      if (c.estadoFinanciero !== 'PENDIENTE' && c.estadoFinanciero !== 'EN_REVISION') return false;
    } else if (c.estadoFinanciero !== f.estadoFinanciero) return false;
  }
  return true;
}
