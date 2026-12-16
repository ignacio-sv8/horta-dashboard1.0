import { useState } from 'react';
import { LuDownload } from 'react-icons/lu';
import { clp, fecha, numero } from '../../../shared/formato';
import { descargar, ErrorApi } from '../app/api';
import { useConsulta } from '../app/datos';
import { conParametros, navegar, useRuta } from '../app/ruta';
import { useSesion } from '../app/sesion';
import { useDialogo } from '../componentes/Dialogo';
import { filtrosComunes, FILTROS_GLOBALES } from '../componentes/filtrosComunes';
import { Filtros } from '../componentes/Tabla';
import { Aviso, Boton, Cargado, Encabezado, Tarjeta, Vacio } from '../componentes/ui';

const mostrar = (v: any, tipo: string) =>
  v === null || v === undefined || v === ''
    ? '—'
    : tipo === 'clp'
      ? clp(v)
      : tipo === 'fecha'
        ? fecha(v)
        : tipo === 'numero'
          ? numero(v)
          : v;

export function Informes() {
  const { catalogos, sesion } = useSesion();
  const dialogo = useDialogo();
  const ruta = useRuta();
  const lista = useConsulta('/informes');
  const tipo = ruta.consulta.get('tipo') ?? lista.datos?.datos[0]?.tipo ?? null;
  const filtros = Object.fromEntries(ruta.consulta);
  delete filtros.tipo;
  const consulta = useConsulta(tipo ? conParametros(`/informes/${tipo}`, filtros) : null);
  const [ocupado, setOcupado] = useState('');
  const definicion = lista.datos?.datos.find((i: any) => i.tipo === tipo);

  async function exportar(formato: string) {
    setOcupado(formato);
    try {
      await descargar(`/informes/${tipo}/exportar`, { formato, filtros });
      dialogo.notificar('ok', 'Informe generado. La exportación quedó registrada.');
    } catch (e) {
      dialogo.notificar('error', (e as ErrorApi).message);
    } finally {
      setOcupado('');
    }
  }

  return (
    <>
      <Encabezado
        titulo="Informes"
        descripcion="Cada archivo incluye fecha de generación, período, filtros y totales."
      />
      <Cargado consulta={lista}>
        {(l: any) =>
          !l.datos.length ? (
            <Vacio titulo="Su rol no tiene informes disponibles" />
          ) : (
            <>
              <div className="filtros">
                <label className="activo">
                  <span>Informe</span>
                  <select
                    value={tipo ?? ''}
                    onChange={(e: any) =>
                      navegar(conParametros('/informes', { ...filtros, tipo: e.target.value }), {
                        reemplazar: true,
                      })
                    }
                  >
                    {l.datos.map((i: any) => (
                      <option key={i.tipo} value={i.tipo}>
                        {i.titulo}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <Filtros
                ruta={ruta}
                filtros={filtrosComunes(
                  catalogos,
                  FILTROS_GLOBALES.filter((f) => sesion.capacidades.finanzas || f !== 'estadoFinanciero'),
                )}
              />
              <Tarjeta
                titulo={consulta.datos?.titulo ?? definicion?.titulo}
                acciones={
                  definicion?.exportable ? (
                    <>
                      {(['xlsx', 'csv', 'pdf'] as const).map((f) => (
                        <Boton
                          key={f}
                          chico
                          icono={<LuDownload aria-hidden />}
                          ocupado={ocupado === f}
                          disabled={!consulta.datos}
                          onClick={() => exportar(f)}
                        >
                          {f.toUpperCase()}
                        </Boton>
                      ))}
                    </>
                  ) : (
                    <span className="tenue">Sin permiso para exportar este informe</span>
                  )
                }
              >
                {definicion?.datosPersonales ? (
                  <Aviso tono="amarillo">
                    Contiene datos de personas. Compártalo solo con quienes estén autorizados.
                  </Aviso>
                ) : null}
                <Cargado consulta={consulta}>
                  {(d: any) => (
                    <>
                      {d.notas.map((n: string) => (
                        <p key={n} className="nota">
                          {n}
                        </p>
                      ))}
                      {!d.filas.length ? (
                        <Vacio titulo="Sin datos para estos filtros" />
                      ) : (
                        <div className="tabla-marco" tabIndex={0}>
                          <table>
                            <thead>
                              <tr>
                                {d.columnas.map((c: any) => (
                                  <th
                                    key={c.clave}
                                    className={c.tipo === 'clp' || c.tipo === 'numero' ? 'num' : undefined}
                                  >
                                    {c.titulo}
                                  </th>
                                ))}
                              </tr>
                            </thead>
                            <tbody>
                              {d.filas.map((f: any, i: number) => (
                                <tr key={i}>
                                  {d.columnas.map((c: any) => (
                                    <td
                                      key={c.clave}
                                      className={c.tipo === 'clp' || c.tipo === 'numero' ? 'num' : undefined}
                                    >
                                      {mostrar(f[c.clave], c.tipo)}
                                    </td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                            {Object.keys(d.totales).length ? (
                              <tfoot>
                                <tr>
                                  {d.columnas.map((c: any, i: number) => (
                                    <td key={c.clave} className={c.clave in d.totales ? 'num' : undefined}>
                                      {c.clave in d.totales
                                        ? mostrar(d.totales[c.clave], c.tipo)
                                        : i === 0
                                          ? 'Totales'
                                          : ''}
                                    </td>
                                  ))}
                                </tr>
                              </tfoot>
                            ) : null}
                          </table>
                        </div>
                      )}
                      {d.totalFilas > d.filas.length ? (
                        <p className="tenue">
                          Vista previa de {d.filas.length} de {d.totalFilas} filas. El archivo exportado
                          incluye todas.
                        </p>
                      ) : null}
                    </>
                  )}
                </Cargado>
              </Tarjeta>
            </>
          )
        }
      </Cargado>
    </>
  );
}
