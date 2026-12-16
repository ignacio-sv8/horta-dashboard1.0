import { useState } from 'react';
import { LuLock, LuLockOpen } from 'react-icons/lu';
import { clp, fechaHora, nombreMes } from '../../../shared/formato';
import { useConsulta } from '../app/datos';
import { navegar } from '../app/ruta';
import { useSesion } from '../app/sesion';
import { useDialogo } from '../componentes/Dialogo';
import { Tabla } from '../componentes/Tabla';
import { Aviso, Boton, Cargado, Cifras, Encabezado, Pestanas, Tarjeta } from '../componentes/ui';
import { colMonto, volver } from './comunes';

const estadoCierre = (cerrado: boolean) => (
  <span className={`insignia ${cerrado ? 'azul' : 'amarillo'}`}>{cerrado ? 'Cerrado' : 'Abierto'}</span>
);

export function Cierres() {
  const consulta = useConsulta('/periodos');
  return (
    <>
      <Encabezado
        titulo="Cierres mensuales"
        descripcion="Un mes cerrado no admite nuevas decisiones ni imputaciones contables. La reapertura es excepcional y queda auditada."
      />
      <Tarjeta>
        <Cargado consulta={consulta}>
          {(d: any) => (
            <Tabla
              nombre="Períodos"
              filas={d.datos.map((p: any) => ({ ...p, id: p.periodo }))}
              alAbrir={(p: any) => navegar(`/cierres/${p.periodo}`)}
              columnas={[
                { id: 'periodo', titulo: 'Período', celda: (f: any) => nombreMes(f.periodo) },
                { id: 'cerrado', titulo: 'Estado', celda: (f: any) => estadoCierre(f.cerrado) },
                colMonto('gastos', 'Gastos registrados'),
                colMonto('aprobados', 'Aprobados'),
                colMonto('pendientes', 'Pendientes'),
                { id: 'incidencias', titulo: 'Incidencias abiertas', num: true },
              ]}
            />
          )}
        </Cargado>
      </Tarjeta>
    </>
  );
}

const TOTALES: [string, [string, string][]][] = [
  [
    'Gastos del período',
    [
      ['gastos', 'Registrados'],
      ['aprobados', 'Aprobados'],
      ['pendientes', 'Pendientes'],
      ['observados', 'Observados'],
      ['rechazados', 'Rechazados'],
    ],
  ],
  [
    'Anticipos',
    [
      ['anticiposEntregados', 'Entregados'],
      ['anticiposRendidos', 'Rendidos (imputados)'],
      ['devoluciones', 'Devoluciones'],
      ['saldoAnticipos', 'Saldo acumulado al cierre'],
    ],
  ],
  [
    'Reembolsos',
    [
      ['reembolsosGenerados', 'Generados'],
      ['reembolsosPagados', 'Pagados en el mes'],
      ['reembolsosPendientes', 'Pendientes acumulados'],
    ],
  ],
];

export function CierreDetalle({ periodo }: { periodo: string }) {
  const { puedeOperar } = useSesion();
  const dialogo = useDialogo();
  const consulta = useConsulta(`/periodos/${encodeURIComponent(periodo)}`);
  const [pestana, setPestana] = useState('porEvento');
  return (
    <Cargado consulta={consulta}>
      {(d: any) => (
        <>
          <Encabezado
            volver={volver('/cierres', 'Cierres mensuales')}
            titulo={`${nombreMes(d.periodo)}`}
            descripcion={
              <>
                {estadoCierre(d.cerrado)}{' '}
                {d.cerrado
                  ? 'Resumen del período cerrado.'
                  : 'Resumen preliminar: puede cambiar mientras el mes esté abierto.'}
              </>
            }
            acciones={
              <>
                {!d.cerrado && puedeOperar('periodos.cerrar') ? (
                  <Boton
                    variante="primario"
                    icono={<LuLock aria-hidden />}
                    disabled={d.impedimentos.length > 0}
                    title={d.impedimentos.join(' ') || undefined}
                    onClick={() =>
                      dialogo.abrir({
                        titulo: `Cerrar ${nombreMes(d.periodo)}`,
                        confirmar: 'Cerrar período',
                        exito: 'Período cerrado.',
                        ancho: true,
                        descripcion: (
                          <>
                            <p>
                              Se guardará una copia de los totales: {clp(d.totales.gastos)} registrados,{' '}
                              {clp(d.totales.aprobados)} aprobados.
                            </p>
                            {d.advertencias.length ? (
                              <Aviso tono="amarillo">
                                <strong>Advertencias:</strong>
                                <ul>
                                  {d.advertencias.map((a: string) => (
                                    <li key={a}>{a}</li>
                                  ))}
                                </ul>
                              </Aviso>
                            ) : null}
                          </>
                        ),
                        campos: [
                          {
                            nombre: 'motivo',
                            etiqueta: 'Observación del cierre',
                            tipo: 'area',
                            requerido: true,
                          },
                          ...(d.advertencias.length
                            ? [
                                {
                                  nombre: 'confirmaAdvertencias',
                                  etiqueta: 'Revisé las advertencias y quiero cerrar de todas formas.',
                                  tipo: 'casilla' as const,
                                  requerido: true,
                                },
                              ]
                            : []),
                        ],
                        enviar: (v) => ({
                          ruta: `/periodos/${d.periodo}/cerrar`,
                          cuerpo: {
                            motivo: v.motivo,
                            confirmaAdvertencias: Boolean(v.confirmaAdvertencias),
                            versionEsperada: d.version,
                          },
                        }),
                      })
                    }
                  >
                    Cerrar período
                  </Boton>
                ) : null}
                {d.cerrado && puedeOperar('periodos.reabrir') ? (
                  <Boton
                    variante="peligro"
                    icono={<LuLockOpen aria-hidden />}
                    onClick={() =>
                      dialogo.abrir({
                        titulo: `Reabrir ${nombreMes(d.periodo)}`,
                        confirmar: 'Reabrir período',
                        peligro: true,
                        descripcion:
                          'La reapertura permite modificar un período ya cerrado y queda registrada.',
                        campos: [
                          {
                            nombre: 'motivo',
                            etiqueta: 'Motivo de la reapertura',
                            tipo: 'area',
                            requerido: true,
                          },
                        ],
                        enviar: (v) => ({
                          ruta: `/periodos/${d.periodo}/reabrir`,
                          cuerpo: { motivo: v.motivo, versionEsperada: d.version },
                        }),
                      })
                    }
                  >
                    Reabrir período
                  </Boton>
                ) : null}
              </>
            }
          />
          {!d.cerrado && d.impedimentos.length ? <Aviso>{d.impedimentos.join(' ')}</Aviso> : null}
          {!d.cerrado && d.advertencias.length ? (
            <Aviso tono="amarillo">
              <ul>
                {d.advertencias.map((a: string) => (
                  <li key={a}>{a}</li>
                ))}
              </ul>
            </Aviso>
          ) : null}
          {TOTALES.map(([titulo, claves]) => (
            <section key={titulo}>
              <h2 className="titulo-seccion">{titulo}</h2>
              <Cifras items={claves.map(([k, t]) => ({ titulo: t, valor: clp(d.totales[k]) }))} />
            </section>
          ))}
          <Cifras
            items={[
              {
                titulo: 'Documentos incompletos o sin respaldo',
                valor: d.totales.documentosFaltantes,
                tono: d.totales.documentosFaltantes ? 'amarillo' : '',
              },
              {
                titulo: 'Incidencias abiertas',
                valor: d.totales.incidenciasAbiertas,
                tono: d.totales.incidenciasAbiertas ? 'rojo' : '',
              },
            ]}
          />
          <Pestanas
            activa={pestana}
            alCambiar={setPestana}
            opciones={[
              ['porEvento', 'Por evento'],
              ['porArea', 'Por área'],
              ['porTrabajador', 'Por trabajador'],
            ]}
          />
          <Tarjeta>
            <Tabla
              key={pestana}
              nombre="Desglose"
              vacio="Sin gastos registrados en el período"
              filas={d[pestana].map((f: any) => ({ ...f, id: f.nombre }))}
              columnas={[
                { id: 'nombre', titulo: 'Concepto' },
                { id: 'documentos', titulo: 'Documentos', num: true },
                colMonto('total', 'Total'),
                colMonto('aprobado', 'Aprobado'),
                colMonto('pendiente', 'Pendiente'),
                colMonto('observado', 'Observado'),
                colMonto('rechazado', 'Rechazado'),
              ]}
            />
          </Tarjeta>
          <Tarjeta titulo="Historial de cierres y reaperturas">
            {d.historial.length ? (
              <ul className="cronologia">
                {[...d.historial].reverse().map((h: any, i: number) => (
                  <li key={i}>
                    <time>{fechaHora(h.fecha)}</time>
                    <strong>{h.usuario}</strong> · {h.accion === 'CIERRE' ? 'Cierre' : 'Reapertura'}
                    <p>{h.motivo}</p>
                    <small>
                      Registrado {clp(h.totales.gastos)} · aprobado {clp(h.totales.aprobados)} · saldo
                      anticipos {clp(h.totales.saldoAnticipos)}
                    </small>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="tenue">Este período nunca se ha cerrado.</p>
            )}
          </Tarjeta>
        </>
      )}
    </Cargado>
  );
}
