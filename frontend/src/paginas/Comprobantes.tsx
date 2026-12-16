import { useState } from 'react';
import { LuCheckCheck, LuEye } from 'react-icons/lu';
import { clp } from '../../../shared/formato';
import { api, ErrorApi } from '../app/api';
import { navegar } from '../app/ruta';
import { useSesion } from '../app/sesion';
import { useDialogo } from '../componentes/Dialogo';
import { filtrosComunes, FILTROS_GLOBALES, opciones } from '../componentes/filtrosComunes';
import { ListaRemota } from '../componentes/Tabla';
import { Boton, Encabezado } from '../componentes/ui';
import { columnasComprobante } from './comunes';

export function Comprobantes() {
  const { catalogos, sesion, puedeOperar } = useSesion();
  const dialogo = useDialogo();
  const [seleccion, setSeleccion] = useState<string[]>([]);
  const [revisando, setRevisando] = useState(false);
  const finanzas = sesion.capacidades.finanzas;
  const masivo = finanzas && puedeOperar('comprobantes.aprobar');

  async function revisarSeleccion(ids: string[]) {
    setRevisando(true);
    try {
      const p = await api('/comprobantes/masivo/previsualizar', { metodo: 'POST', cuerpo: { ids } });
      const elegibles = p.items.filter((i: any) => !i.motivos.length);
      const excluidos = p.items.length - elegibles.length;
      dialogo.abrir({
        titulo: 'Aprobación de varios gastos',
        ancho: true,
        confirmar: `Aprobar ${elegibles.length} gasto(s)`,
        sinEnvio: !elegibles.length,
        descripcion: (
          <>
            <p>
              <strong>{elegibles.length}</strong> de {p.items.length} seleccionados pueden aprobarse, por{' '}
              <strong>{clp(p.montoElegible)}</strong>.
              {excluidos ? ` ${excluidos} quedan fuera y no se modificarán.` : ''}
            </p>
            <div className="tabla-marco compacta" tabIndex={0}>
              <table>
                <thead>
                  <tr>
                    <th>Comprobante</th>
                    <th>Trabajador</th>
                    <th>Comercio</th>
                    <th className="num">Monto</th>
                    <th>Resultado</th>
                  </tr>
                </thead>
                <tbody>
                  {p.items.map((i: any) => (
                    <tr key={i.id}>
                      <td>{i.id}</td>
                      <td>{i.trabajador}</td>
                      <td>{i.comercio}</td>
                      <td className="num">{clp(i.monto)}</td>
                      <td>
                        {i.motivos.length ? (
                          <span className="error">Excluido: {i.motivos.join(' ')}</span>
                        ) : i.reembolso ? (
                          'Se aprueba y genera reembolso'
                        ) : (
                          'Se aprueba'
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        ),
        campos: elegibles.length
          ? [
              {
                nombre: 'confirmacion',
                etiqueta: `Revisé los documentos y confirmo la aprobación de ${elegibles.length} gasto(s).`,
                tipo: 'casilla',
                requerido: true,
              },
            ]
          : [],
        enviar: () => ({
          ruta: '/comprobantes/masivo/aprobar',
          cuerpo: {
            confirmacion: true,
            items: elegibles.map((i: any) => ({ id: i.id, versionEsperada: i.version })),
          },
        }),
        exito: 'Gastos aprobados.',
        alTerminar: () => setSeleccion([]),
      });
    } catch (e) {
      dialogo.notificar('error', (e as ErrorApi).message);
    } finally {
      setRevisando(false);
    }
  }

  return (
    <>
      <Encabezado
        titulo="Comprobantes"
        descripcion="El estado técnico (registro y respaldo) es independiente de la decisión de Finanzas y del pago de un reembolso."
        acciones={
          masivo && seleccion.length ? (
            <>
              <span className="tenue">{seleccion.length} seleccionado(s)</span>
              <Boton variante="texto" onClick={() => setSeleccion([])}>
                Quitar selección
              </Boton>
              <Boton
                variante="primario"
                ocupado={revisando}
                icono={<LuCheckCheck aria-hidden />}
                onClick={() => revisarSeleccion(seleccion.slice(0, 100))}
              >
                Revisar y aprobar
              </Boton>
            </>
          ) : null
        }
      />
      <ListaRemota
        endpoint="/comprobantes"
        nombre="comprobantes"
        buscar="Buscar por comercio, trabajador, RUT, folio o monto"
        columnas={[
          ...columnasComprobante(finanzas),
          {
            id: 'acciones',
            titulo: 'Acciones',
            orden: false,
            celda: (f: any) => (
              <Boton
                chico
                icono={<LuEye aria-hidden />}
                onClick={(e) => {
                  e.stopPropagation();
                  navegar(`/comprobantes/${f.id}`);
                }}
              >
                Ver
              </Boton>
            ),
          },
        ]}
        filtros={[
          ...filtrosComunes(
            catalogos,
            FILTROS_GLOBALES.filter((f) => finanzas || f !== 'estadoFinanciero'),
          ),
          { nombre: 'estadoTecnico', etiqueta: 'Estado técnico', opciones: opciones('tecnico') },
          {
            nombre: 'duplicado',
            etiqueta: 'Duplicidad',
            opciones: [['TODOS', 'Con alerta'], ...opciones('duplicado')],
          },
          { nombre: 'estadoDrive', etiqueta: 'Respaldo', opciones: opciones('drive') },
          {
            nombre: 'estadoSheets',
            etiqueta: 'Sheets',
            opciones: [['NO_SINCRONIZADO', 'Sin sincronizar'], ...opciones('sheets')],
          },
          { nombre: 'excluirRechazados', etiqueta: 'Rechazados', opciones: [['1', 'Excluir rechazados']] },
        ]}
        alAbrir={(f) => navegar(`/comprobantes/${f.id}`)}
        seleccion={masivo ? { ids: seleccion, cambiar: setSeleccion } : undefined}
        resumen={(d) => (
          <>
            {d.total} documento(s) · suma <strong>{clp(d.suma)}</strong>
          </>
        )}
      />
    </>
  );
}
