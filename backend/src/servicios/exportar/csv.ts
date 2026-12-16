import { fecha } from '../../../../shared/formato';
import type { Informe } from '../informes';
import { pareceFormula } from './seguro';
import type { Encabezado } from './tipos';

/** Separador ";" y BOM: apertura directa en Excel con configuración regional de Chile. */
export function celdaCsv(valor: string | number | null | undefined): string {
  if (valor === null || valor === undefined) return '';
  if (typeof valor === 'number') return String(valor);
  const seguro = pareceFormula(valor) ? `'${valor}` : valor;
  return /[";\r\n]/.test(seguro) || seguro !== valor ? `"${seguro.replaceAll('"', '""')}"` : seguro;
}

export function generarCsv(informe: Informe, encabezado: Encabezado): Buffer {
  const lineas: (string | number | null)[][] = [
    [encabezado.titulo],
    ['Generado', encabezado.generado],
    ['Generado por', encabezado.usuario],
    ['Período', encabezado.periodo],
    ['Filtros', encabezado.filtros],
    ...informe.notas.map((n) => ['Nota', n]),
    [],
    informe.columnas.map((c) => c.titulo),
    ...informe.filas.map((f) =>
      informe.columnas.map((c) =>
        c.tipo === 'fecha' && f[c.clave] ? fecha(String(f[c.clave])) : (f[c.clave] ?? null),
      ),
    ),
    informe.columnas.map((c, i) => informe.totales[c.clave] ?? (i === 0 ? 'TOTALES' : null)),
  ];
  return Buffer.from('﻿' + lineas.map((l) => l.map(celdaCsv).join(';')).join('\r\n') + '\r\n', 'utf8');
}
