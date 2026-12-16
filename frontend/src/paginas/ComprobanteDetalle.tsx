import { useEffect, useState } from 'react';
import {
  LuCheck,
  LuMessageCircleQuestion,
  LuMessageSquarePlus,
  LuSearchCheck,
  LuTriangleAlert,
  LuUndo2,
  LuX,
} from 'react-icons/lu';
import { clp, fecha, fechaHora, nombreMes } from '../../../shared/formato';
import { texto } from '../../../shared/etiquetas';
import { api } from '../app/api';
import { useConsulta } from '../app/datos';
import { Enlace } from '../app/ruta';
import { useSesion } from '../app/sesion';
import { useDialogo, type Campo } from '../componentes/Dialogo';
import { Aviso, Boton, Cargado, Datos, Encabezado, Insignia, Tarjeta } from '../componentes/ui';
import { volver } from './comunes';

function Respaldo({ id, disponible }: { id: string; disponible: boolean }) {
  const { puede, sesion } = useSesion();
  const [error, setError] = useState(false);
  const [vista, setVista] = useState<{ url: string; vistaUrl: string | null } | null>(null);
  const esDemo = sesion.modo === 'demo';
  const verRespaldo = puede('respaldo.ver');
  useEffect(() => {
    if (esDemo || !disponible || !verRespaldo) return;
    let activo = true;
    api(`/comprobantes/${encodeURIComponent(id)}/respaldo`)
      .then((r: { url: string; vistaUrl: string | null }) => activo && setVista(r))
      .catch(() => activo && setError(true));
    return () => {
      activo = false;
    };
  }, [id, esDemo, disponible, verRespaldo]);
  if (!verRespaldo) return <p className="tenue">Su rol no tiene acceso al documento original.</p>;
  if (!disponible || error) {
    return (
      <Aviso tono="amarillo">
        El respaldo no está disponible. Consulte las incidencias de este comprobante; el registro se conserva.
      </Aviso>
    );
  }
  if (esDemo) {
    return (
      <figure className="documento">
        <img
          src={`/api/v1/comprobantes/${encodeURIComponent(id)}/respaldo`}
          alt={`Documento ficticio del comprobante ${id}`}
          onError={() => setError(true)}
        />
        <figcaption className="tenue">Imagen ficticia generada para la demostración.</figcaption>
      </figure>
    );
  }
  if (!vista) return <p className="tenue">Cargando documento…</p>;
  return (
    <figure className="documento">
      {vista.vistaUrl && (
        <iframe
          className="visor-drive"
          src={vista.vistaUrl}
          title={`Documento original del comprobante ${id}`}
          loading="lazy"
          referrerPolicy="no-referrer"
        />
      )}
      <figcaption>
        <a href={vista.url} target="_blank" rel="noopener noreferrer">
          Abrir en Google Drive
        </a>
      </figcaption>
    </figure>
  );
}

export function ComprobanteDetalle({ id }: { id: string }) {
  const { sesion, puedeOperar } = useSesion();
  const dialogo = useDialogo();
  const consulta = useConsulta(`/comprobantes/${encodeURIComponent(id)}`);
  const finanzas = sesion.capacidades.finanzas;

  return (
    <Cargado consulta={consulta} lineas={14}>
      {(d: any) => {
        const c = d.comprobante;
        const decidible =
          c.estadoTecnico === 'REGISTRADO' && !['APROBADO', 'RECHAZADO'].includes(c.estadoFinanciero);
        const resumen = (
          <p>
            <strong>{c.comercio}</strong> · {clp(c.monto)} · {d.trabajador?.nombre}
          </p>
        );
        const motivo: Campo = {
          nombre: 'motivo',
          etiqueta: 'Motivo (se envía al trabajador)',
          tipo: 'area',
          requerido: true,
        };
        const periodo: Campo[] = d.periodoDocumentoCerrado
          ? [
              {
                nombre: 'periodo',
                etiqueta: 'Período contable',
                tipo: 'select',
                requerido: true,
                ayuda: 'El mes del documento está cerrado.',
                opciones: d.periodosAbiertos.map((p: string) => [p, nombreMes(p)]),
              },
            ]
          : [];
        const accion = (
          ruta: string,
          titulo: string,
          confirmar: string,
          campos: Campo[],
          exito: string,
          peligro = false,
          descripcion: React.ReactNode = resumen,
          extra: Record<string, unknown> = {},
        ) =>
          dialogo.abrir({
            titulo,
            confirmar,
            campos,
            exito,
            peligro,
            descripcion,
            enviar: (v) => ({
              ruta: `/comprobantes/${encodeURIComponent(c.id)}/${ruta}`,
              cuerpo: {
                ...(ruta === 'comentarios' ? {} : { versionEsperada: c.version }),
                ...Object.fromEntries(Object.entries(v).filter(([, x]) => x !== '' && x !== false)),
                ...extra,
              },
            }),
          });
        const aprobar = () =>
          accion(
            'aprobar',
            'Aprobar gasto',
            'Aprobar gasto',
            [
              ...(c.origenFondos === 'ANTICIPO'
                ? [
                    {
                      nombre: 'anticipoId',
                      etiqueta: 'Anticipo al que se imputa',
                      tipo: 'select',
                      requerido: true,
                      opciones: d.anticiposDisponibles.map((a: any) => [
                        a.id,
                        `${a.id} · ${fecha(a.fechaEntrega)} · saldo ${clp(a.saldo)}`,
                      ]),
                      ayuda: d.anticiposDisponibles.length
                        ? 'El sistema no elige el anticipo por usted.'
                        : 'No hay anticipos vigentes de este trabajador para este evento.',
                    } as Campo,
                  ]
                : []),
              ...periodo,
              ...(c.duplicado === 'POSIBLE'
                ? [
                    {
                      nombre: 'confirmaPosibleDuplicado',
                      etiqueta: 'Comparé ambos documentos y no es un duplicado',
                      tipo: 'casilla',
                      requerido: true,
                    } as Campo,
                  ]
                : []),
              {
                nombre: 'comentario',
                etiqueta: c.duplicado === 'POSIBLE' ? 'Justificación' : 'Comentario (opcional)',
                tipo: 'area',
                requerido: c.duplicado === 'POSIBLE',
              },
            ],
            'Gasto aprobado. El aviso quedó en cola.',
            false,
            <>
              {resumen}
              <p className="tenue">
                Aprobar no paga ningún reembolso.
                {c.origenFondos === 'PROPIO' ? ' Se creará una obligación pendiente de autorización.' : ''}
              </p>
            </>,
          );
        return (
          <>
            <Encabezado
              volver={volver('/comprobantes', 'Comprobantes')}
              titulo={`${c.comercio} · ${clp(c.monto)}`}
              descripcion={
                <>
                  {c.id} · Rendición <Enlace a={`/rendiciones/${c.rendicionId}`}>{c.rendicionId}</Enlace>
                </>
              }
              acciones={
                finanzas ? (
                  <>
                    {decidible && puedeOperar('comprobantes.aprobar') ? (
                      <>
                        <Boton
                          variante="primario"
                          icono={<LuCheck aria-hidden />}
                          disabled={d.bloqueos.length > 0}
                          title={d.bloqueos.join(' ') || undefined}
                          onClick={aprobar}
                        >
                          Aprobar
                        </Boton>
                        <Boton
                          variante="peligro"
                          icono={<LuX aria-hidden />}
                          onClick={() =>
                            accion(
                              'rechazar',
                              'Rechazar gasto',
                              'Rechazar gasto',
                              [motivo, ...periodo],
                              'Gasto rechazado.',
                              true,
                            )
                          }
                        >
                          Rechazar
                        </Boton>
                      </>
                    ) : null}
                    {decidible && puedeOperar('comprobantes.revisar') ? (
                      <>
                        <Boton
                          icono={<LuTriangleAlert aria-hidden />}
                          onClick={() =>
                            accion('observar', 'Observar gasto', 'Observar', [motivo], 'Gasto observado.')
                          }
                        >
                          Observar
                        </Boton>
                        <Boton
                          icono={<LuMessageCircleQuestion aria-hidden />}
                          onClick={() =>
                            accion(
                              'aclaracion',
                              'Solicitar aclaración',
                              'Solicitar',
                              [motivo],
                              'Aclaración solicitada.',
                            )
                          }
                        >
                          Pedir aclaración
                        </Boton>
                        <Boton
                          icono={<LuSearchCheck aria-hidden />}
                          onClick={() =>
                            accion(
                              'revision',
                              'Registrar revisión',
                              'Registrar',
                              [{ nombre: 'comentario', etiqueta: 'Comentario (opcional)', tipo: 'area' }],
                              'Revisión registrada.',
                            )
                          }
                        >
                          Registrar revisión
                        </Boton>
                      </>
                    ) : null}
                    {puedeOperar('comprobantes.revisar') ? (
                      <Boton
                        icono={<LuMessageSquarePlus aria-hidden />}
                        onClick={() =>
                          accion(
                            'comentarios',
                            'Agregar comentario',
                            'Guardar',
                            [
                              {
                                nombre: 'texto',
                                etiqueta: 'Comentario interno',
                                tipo: 'area',
                                requerido: true,
                              },
                            ],
                            'Comentario agregado.',
                          )
                        }
                      >
                        Comentar
                      </Boton>
                    ) : null}
                    {['APROBADO', 'RECHAZADO'].includes(c.estadoFinanciero) &&
                    puedeOperar('comprobantes.revertir') ? (
                      <Boton
                        icono={<LuUndo2 aria-hidden />}
                        onClick={() =>
                          accion(
                            'revertir',
                            'Revertir decisión',
                            'Revertir',
                            [{ ...motivo, etiqueta: 'Motivo de la reversión' }],
                            'Decisión revertida.',
                            true,
                            <>
                              {resumen}
                              <p>
                                Se conserva todo el historial. Un reembolso sin pagar se anulará y la
                                imputación a un anticipo quedará sin efecto.
                              </p>
                            </>,
                          )
                        }
                      >
                        Revertir decisión
                      </Boton>
                    ) : null}
                  </>
                ) : null
              }
            />
            <div className="franja-estados">
              <div>
                <span>Estado técnico</span>
                <Insignia grupo="tecnico" valor={c.estadoTecnico} />
              </div>
              <div>
                <span>Respaldo</span>
                <Insignia grupo="drive" valor={c.estadoDrive} />
              </div>
              <div>
                <span>Google Sheets</span>
                <Insignia grupo="sheets" valor={c.estadoSheets} />
              </div>
              <div>
                <span>Decisión financiera</span>
                <Insignia grupo="financiero" valor={finanzas ? c.estadoFinanciero : 'NO_DISPONIBLE'} />
              </div>
              <div>
                <span>Reembolso</span>
                {d.reembolso ? (
                  <Insignia grupo="reembolso" valor={d.reembolso.estado} />
                ) : (
                  <span className="insignia gris">
                    {c.origenFondos === 'PROPIO' ? 'Sin obligación' : 'No corresponde'}
                  </span>
                )}
              </div>
            </div>
            {decidible && d.bloqueos.length ? (
              <Aviso tono="rojo">
                <strong>No puede aprobarse todavía:</strong>
                <ul>
                  {d.bloqueos.map((b: string) => (
                    <li key={b}>{b}</li>
                  ))}
                </ul>
              </Aviso>
            ) : null}
            {c.duplicado !== 'NINGUNO' ? (
              <Aviso tono="amarillo">
                <Insignia grupo="duplicado" valor={c.duplicado} />{' '}
                {d.duplicadoDe ? (
                  <>
                    Comparar con <Enlace a={`/comprobantes/${d.duplicadoDe}`}>{d.duplicadoDe}</Enlace>.
                  </>
                ) : (
                  'Revise el documento de referencia.'
                )}
              </Aviso>
            ) : null}
            {c.aclaracionSolicitada ? (
              <Aviso tono="amarillo">Hay una aclaración solicitada al trabajador.</Aviso>
            ) : null}
            <div className="dos-columnas">
              <div>
                <Tarjeta titulo="Documento original">
                  <Respaldo id={c.id} disponible={c.tieneRespaldo} />
                </Tarjeta>
              </div>
              <div>
                <Tarjeta titulo="Datos del gasto">
                  <Datos
                    items={[
                      [
                        'Trabajador',
                        d.trabajador ? (
                          <Enlace a={`/trabajadores/${d.trabajador.id}`}>{d.trabajador.nombre}</Enlace>
                        ) : null,
                      ],
                      ['Teléfono', d.trabajador?.telefono],
                      ['Área', d.area],
                      [
                        'Evento',
                        d.evento ? <Enlace a={`/eventos/${d.evento.id}`}>{d.evento.nombre}</Enlace> : null,
                      ],
                      ['Tipo de documento', texto('documento', c.tipoDocumento)],
                      ['Fecha del documento', fecha(c.fechaDocumento)],
                      ['RUT emisor', c.rutEmisor],
                      ['Folio', c.folio],
                      ['Categoría', c.categoria],
                      ['Motivo', c.motivo],
                      ['Origen de fondos', texto('origen', c.origenFondos)],
                      ['Monto total', clp(c.monto)],
                    ]}
                  />
                </Tarjeta>
                <Tarjeta titulo="Registro y trazabilidad">
                  <Datos
                    items={[
                      ['Recibido', fechaHora(c.fechaRecepcion)],
                      [
                        'Confirmación del trabajador',
                        c.confirmacionTrabajador
                          ? fechaHora(c.confirmacionTrabajador)
                          : 'Pendiente (no equivale a aprobación)',
                      ],
                      [
                        'Registrado en base de datos',
                        c.fechaRegistro ? fechaHora(c.fechaRegistro) : 'Sin registrar',
                      ],
                      ['Aprobado por Finanzas', c.fechaAprobacion ? fechaHora(c.fechaAprobacion) : '—'],
                      ['Período contable', c.periodoContable ? nombreMes(c.periodoContable) : 'Sin asignar'],
                      [
                        'Imputación a anticipo',
                        d.imputaciones
                          .filter((i: any) => !i.anulada)
                          .map((i: any) => (
                            <Enlace key={i.id} a={`/anticipos/${i.anticipoId}`}>
                              {i.anticipoId}
                            </Enlace>
                          ))[0] ?? '—',
                      ],
                      [
                        'Reembolso',
                        d.reembolso ? (
                          <Enlace a={`/reembolsos/${d.reembolso.id}`}>{d.reembolso.id}</Enlace>
                        ) : (
                          '—'
                        ),
                      ],
                    ]}
                  />
                </Tarjeta>
              </div>
            </div>
            <div className="dos-columnas">
              <Tarjeta titulo="Lectura original (OCR) y valores vigentes">
                {c.ocr ? (
                  <div className="tabla-marco compacta" tabIndex={0}>
                    <table>
                      <thead>
                        <tr>
                          <th>Campo</th>
                          <th>Lectura original</th>
                          <th>Valor vigente</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(
                          [
                            ['Comercio', c.ocr.comercio, c.comercio],
                            ['RUT', c.ocr.rutEmisor, c.rutEmisor],
                            ['Folio', c.ocr.folio, c.folio],
                            ['Fecha', fecha(c.ocr.fecha), fecha(c.fechaDocumento)],
                            ['Monto', clp(c.ocr.monto), clp(c.monto)],
                          ] as const
                        ).map(([k, a, b]) => (
                          <tr key={k}>
                            <td>{k}</td>
                            <td>{a ?? '—'}</td>
                            <td className={a !== b ? 'distinto' : undefined}>{b ?? '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="tenue">No hay lectura disponible desde esta fuente.</p>
                )}
                <h3>Historial de correcciones</h3>
                {c.correcciones.length ? (
                  <ul className="cronologia">
                    {c.correcciones.map((x: any, i: number) => (
                      <li key={i}>
                        <time>{fechaHora(x.fecha)}</time>
                        <strong>{x.campo}</strong>: “{x.valorAnterior}” → “{x.valorNuevo}”{' '}
                        <small>{x.origen}</small>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="tenue">Sin correcciones.</p>
                )}
              </Tarjeta>
              <Tarjeta titulo="Productos o servicios y validaciones">
                {c.items.length ? (
                  <div className="tabla-marco compacta">
                    <table>
                      <thead>
                        <tr>
                          <th>Descripción</th>
                          <th className="num">Cant.</th>
                          <th className="num">Monto</th>
                        </tr>
                      </thead>
                      <tbody>
                        {c.items.map((i: any, n: number) => (
                          <tr key={n}>
                            <td>{i.descripcion}</td>
                            <td className="num">{i.cantidad}</td>
                            <td className="num">{clp(i.monto)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="tenue">Sin detalle extraído.</p>
                )}
                <h3>Observaciones de validación</h3>
                {c.observaciones.length ? (
                  <ul>
                    {c.observaciones.map((o: string) => (
                      <li key={o}>{o}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="tenue">Sin observaciones.</p>
                )}
                <h3>Incidencias</h3>
                {d.incidencias.length ? (
                  <ul className="cronologia">
                    {d.incidencias.map((i: any) => (
                      <li key={i.id}>
                        <Enlace a={`/incidencias/${i.id}`}>
                          {i.id} · {i.tipo}
                        </Enlace>{' '}
                        <Insignia grupo="incidencia" valor={i.estado} />
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="tenue">Sin incidencias visibles.</p>
                )}
              </Tarjeta>
            </div>
            <div className="dos-columnas">
              <Tarjeta titulo="Historial financiero">
                {c.historialFinanciero.length ? (
                  <ul className="cronologia">
                    {[...c.historialFinanciero].reverse().map((h: any, i: number) => (
                      <li key={i}>
                        <time>{fechaHora(h.fecha)}</time>
                        <strong>{h.usuario}</strong> <Insignia grupo="financiero" valor={h.estadoAnterior} />{' '}
                        → <Insignia grupo="financiero" valor={h.estadoNuevo} />
                        {h.motivo ? <p>{h.motivo}</p> : null}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="tenue">Sin movimientos.</p>
                )}
                {c.comentarios.length ? (
                  <>
                    <h3>Comentarios</h3>
                    <ul className="cronologia">
                      {c.comentarios.map((x: any, i: number) => (
                        <li key={i}>
                          <time>{fechaHora(x.fecha)}</time>
                          <strong>{x.usuario}</strong>
                          <p>{x.texto}</p>
                        </li>
                      ))}
                    </ul>
                  </>
                ) : null}
              </Tarjeta>
              <Tarjeta titulo="Avisos al trabajador">
                {d.notificaciones.length ? (
                  <ul className="cronologia">
                    {d.notificaciones.map((n: any) => (
                      <li key={n.id}>
                        <time>{fechaHora(n.creadoEn)}</time>
                        <Insignia grupo="tipoNotificacion" valor={n.tipo} />{' '}
                        <Insignia grupo="notificacion" valor={n.estado} />
                        <p className="mensaje-wa">{n.mensaje}</p>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="tenue">Sin avisos visibles.</p>
                )}
              </Tarjeta>
            </div>
          </>
        );
      }}
    </Cargado>
  );
}