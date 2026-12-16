import { LuArrowLeft } from 'react-icons/lu';
import { clp, fecha } from '../../../shared/formato';
import { Enlace } from '../app/ruta';
import type { Columna } from '../componentes/Tabla';
import { Insignia } from '../componentes/ui';

export const volver = (a: string, texto: string) => (
  <Enlace a={a} className="volver">
    <LuArrowLeft aria-hidden /> {texto}
  </Enlace>
);

export const colMonto = <T,>(id: string, titulo: string): Columna<T> => ({
  id,
  titulo,
  num: true,
  celda: (f: any) => clp(f[id]),
});
export const colFecha = <T,>(id: string, titulo: string): Columna<T> => ({
  id,
  titulo,
  celda: (f: any) => fecha(f[id]),
  fijo: true,
});
export const colEstado = <T,>(id: string, titulo: string, grupo: string): Columna<T> => ({
  id,
  titulo,
  celda: (f: any) => <Insignia grupo={grupo} valor={f[id]} />,
});

export function columnasComprobante(finanzas: boolean): Columna<any>[] {
  return [
    { id: 'id', titulo: 'Identificador', celda: (f) => <Enlace a={`/comprobantes/${f.id}`}>{f.id}</Enlace> },
    colFecha('fechaDocumento', 'Fecha doc.'),
    { id: 'trabajador', titulo: 'Trabajador' },
    { id: 'comercio', titulo: 'Comercio' },
    colMonto('monto', 'Monto'),
    {
      id: 'estadoFinanciero',
      titulo: 'Estado financiero',
      celda: (f) => <Insignia grupo="financiero" valor={finanzas ? f.estadoFinanciero : 'NO_DISPONIBLE'} />,
    },
    colEstado('estadoTecnico', 'Estado técnico', 'tecnico'),
    {
      id: 'duplicado',
      titulo: 'Alertas',
      celda: (f) =>
        f.duplicado !== 'NINGUNO' ? (
          <Insignia grupo="duplicado" valor={f.duplicado} />
        ) : finanzas && f.bloqueos && f.estadoFinanciero !== 'APROBADO' ? (
          <span className="insignia rojo">Bloqueado</span>
        ) : (
          '—'
        ),
    },
    { id: 'evento', titulo: 'Evento' },
    colEstado('origenFondos', 'Origen de fondos', 'origen'),
    { id: 'area', titulo: 'Área', opcional: true },
    colFecha('fechaRecepcion', 'Recepción'),
    { ...colEstado('tipoDocumento', 'Tipo', 'documento'), opcional: true },
    { id: 'rutEmisor', titulo: 'RUT emisor', opcional: true },
    { id: 'folio', titulo: 'Folio', opcional: true },
    { id: 'categoria', titulo: 'Categoría', opcional: true },
    { id: 'motivo', titulo: 'Motivo', opcional: true },
    { ...colEstado('estadoDrive', 'Respaldo Drive', 'drive'), opcional: true },
    { ...colEstado('estadoSheets', 'Google Sheets', 'sheets'), opcional: true },
    { id: 'observaciones', titulo: 'Observaciones', opcional: true },
  ];
}
