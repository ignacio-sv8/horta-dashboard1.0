import { ETIQUETAS } from '../../../shared/etiquetas';
import { nombreMes } from '../../../shared/formato';
import type { Catalogos } from '../app/sesion';
import type { FiltroLista } from './Tabla';

export const opciones = (grupo: string): [string, string][] =>
  Object.entries(ETIQUETAS[grupo] ?? {}).map(([k, [t]]) => [k, t]);

export function filtrosComunes(c: Catalogos, incluir: string[]): FiltroLista[] {
  const todos: FiltroLista[] = [
    { nombre: 'anio', etiqueta: 'Año', opciones: c.anios.map((a) => [a, a]) },
    {
      nombre: 'mes',
      etiqueta: 'Mes',
      opciones: Array.from({ length: 12 }, (_, i) => {
        const m = String(i + 1).padStart(2, '0');
        return [m, nombreMes(`2000-${m}`).split(' ')[0]!];
      }),
    },
    { nombre: 'desde', etiqueta: 'Desde', tipo: 'fecha' },
    { nombre: 'hasta', etiqueta: 'Hasta', tipo: 'fecha' },
    { nombre: 'eventoId', etiqueta: 'Evento', opciones: c.eventos.map((e) => [e.id, e.nombre]) },
    { nombre: 'areaId', etiqueta: 'Área', opciones: c.areas.map((a) => [a.id, a.nombre]) },
    { nombre: 'trabajadorId', etiqueta: 'Trabajador', opciones: c.trabajadores.map((t) => [t.id, t.nombre]) },
    { nombre: 'categoria', etiqueta: 'Categoría', opciones: c.categorias.map((x) => [x, x]) },
    {
      nombre: 'estadoFinanciero',
      etiqueta: 'Estado financiero',
      opciones: [
        ['POR_REVISAR', 'Por revisar (todos)'],
        ...opciones('financiero').filter(([k]) => k !== 'NO_DISPONIBLE'),
      ],
    },
    { nombre: 'origen', etiqueta: 'Origen de fondos', opciones: opciones('origen') },
  ];
  return todos.filter((f) => incluir.includes(f.nombre));
}

export const FILTROS_GLOBALES = [
  'anio',
  'mes',
  'desde',
  'hasta',
  'eventoId',
  'areaId',
  'trabajadorId',
  'categoria',
  'estadoFinanciero',
  'origen',
];
