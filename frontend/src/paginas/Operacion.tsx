import { useState } from 'react';
import { LuSend, LuShieldCheck } from 'react-icons/lu';
import { fechaHora } from '../../../shared/formato';
import { texto } from '../../../shared/etiquetas';
import { api, ErrorApi } from '../app/api';
import { useConsulta } from '../app/datos';
import { Enlace, navegar } from '../app/ruta';
import { useSesion } from '../app/sesion';
import { useDialogo } from '../componentes/Dialogo';
import { opciones } from '../componentes/filtrosComunes';
import { ListaRemota } from '../componentes/Tabla';
import { Aviso, Boton, Cargado, Datos, Encabezado, Insignia, Tarjeta } from '../componentes/ui';
import { colEstado, volver } from './comunes';

export function Incidencias() {
  return (
    <>
      <Encabezado
        titulo="Incidencias"
        descripcion="Problemas técnicos, documentales y administrativos. Gestionarlas no reenvía mensajes ni modifica gastos."
      />
      <ListaRemota
        endpoint="/incidencias"
        nombre="incidencias"
        buscar="Buscar por tipo, trabajador o comprobante"
        filtros={[
          { nombre: 'vista', etiqueta: 'Vigencia', opciones: [['ABIERTAS', 'Sin resolver']] },
          { nombre: 'estado', etiqueta: 'Estado', opciones: opciones('incidencia') },
          { nombre: 'severidad', etiqueta: 'Severidad', opciones: opciones('severidad') },
          { nombre: 'naturaleza', etiqueta: 'Naturaleza', opciones: opciones('naturaleza') },
        ]}
        columnas={[
          { id: 'id', titulo: 'Incidencia' },
          { id: 'fecha', titulo: 'Fecha', celda: (f: any) => fechaHora(f.fecha) },
          { id: 'tipo', titulo: 'Tipo' },
          {
            id: 'peso',
            titulo: 'Severidad',
            celda: (f: any) => <Insignia grupo="severidad" valor={f.severidad} />,
          },
          { id: 'naturaleza', titulo: 'Naturaleza', celda: (f: any) => texto('naturaleza', f.naturaleza) },
          { id: 'trabajador', titulo: 'Trabajador' },
          {
            id: 'comprobanteId',
            titulo: 'Comprobante',
            celda: (f: any) =>
              f.comprobanteId ? (
                <Enlace a={`/comprobantes/${f.comprobanteId}`}>{f.comprobanteId}</Enlace>
              ) : (
                '—'
              ),
          },
          colEstado('estado', 'Estado', 'incidencia'),
          { id: 'responsable', titulo: 'Responsable' },
          { id: 'evento', titulo: 'Evento', opcional: true },
          { id: 'intentos', titulo: 'Intentos', num: true, opcional: true },
        ]}
        alAbrir={(f: any) => navegar(`/incidencias/${f.id}`)}
      />
    </>
  );
}

export function IncidenciaDetalle({ id }: { id: string }) {
  const { puedeOperar } = useSesion();
  const dialogo = useDialogo();
  const consulta = useConsulta(`/incidencias/${encodeURIComponent(id)}`);
  return (
    <Cargado consulta={consulta}>
      {(i: any) => {
        const gestionar = (accion: string, titulo: string, campo?: string) =>
          dialogo.abrir({
            titulo,
            confirmar: titulo,
            campos: campo ? [{ nombre: 'texto', etiqueta: campo, tipo: 'area', requerido: true }] : [],
            enviar: (v) => ({
              ruta: `/incidencias/${i.id}/gestion`,
              cuerpo: { accion, versionEsperada: i.version, ...(v.texto ? { texto: v.texto } : {}) },
            }),
          });
        return (
          <>
            <Encabezado
              volver={volver('/incidencias', 'Incidencias')}
              titulo={`${i.id} · ${i.tipo}`}
              descripcion={
                <>
                  <Insignia grupo="severidad" valor={i.severidad} />{' '}
                  <Insignia grupo="incidencia" valor={i.estado} />
                </>
              }
              acciones={
                i.estado !== 'RESUELTA' && puedeOperar('incidencias.gestionar') ? (
                  <>
                    <Boton onClick={() => gestionar('ASIGNARME', 'Asignarme')}>Asignarme</Boton>
                    <Boton onClick={() => gestionar('COMENTAR', 'Comentar', 'Comentario')}>Comentar</Boton>
                    <Boton
                      variante="primario"
                      onClick={() => gestionar('RESOLVER', 'Resolver', 'Cómo se resolvió')}
                    >
                      Resolver
                    </Boton>
                  </>
                ) : null
              }
            />
            {i.bloqueaAprobacion && i.estado !== 'RESUELTA' ? (
              <Aviso tono="rojo">
                Mientras esté abierta, bloquea la aprobación del comprobante relacionado.
              </Aviso>
            ) : null}
            <Tarjeta titulo="Detalle">
              <p>{i.descripcion}</p>
              <Datos
                items={[
                  ['Fecha', fechaHora(i.fecha)],
                  ['Naturaleza', texto('naturaleza', i.naturaleza)],
                  ['Trabajador', i.trabajador],
                  ['Evento', i.evento],
                  [
                    'Comprobante',
                    i.comprobanteId ? (
                      <Enlace a={`/comprobantes/${i.comprobanteId}`}>{i.comprobanteId}</Enlace>
                    ) : null,
                  ],
                  ['Intentos', i.intentos],
                  ['Responsable', i.responsable],
                ]}
              />
            </Tarjeta>
            <Tarjeta titulo="Seguimiento">
              {i.observaciones.length ? (
                <ul className="cronologia">
                  {i.observaciones.map((o: any, n: number) => (
                    <li key={n}>
                      <time>{fechaHora(o.fecha)}</time>
                      <strong>{o.usuario}</strong>
                      <p>{o.texto}</p>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="tenue">Sin anotaciones.</p>
              )}
            </Tarjeta>
          </>
        );
      }}
    </Cargado>
  );
}

export function Notificaciones() {
  const { sesion, puedeOperar } = useSesion();
  const dialogo = useDialogo();
  const reintenta = puedeOperar('notificaciones.reintentar');
  const simular = () =>
    dialogo.abrir({
      titulo: 'Simular envío (DEMO)',
      confirmar: 'Procesar cola',
      exito: 'Cola procesada. No se envió ningún mensaje real.',
      descripcion: 'Imita lo que hará n8n con los avisos pendientes. No se conecta a WhatsApp.',
      campos: [{ nombre: 'simularFalla', etiqueta: 'Simular una falla temporal de envío', tipo: 'casilla' }],
      enviar: (v) => ({ ruta: '/notificaciones/simular-envio', cuerpo: { simularFalla: v.simularFalla } }),
    });
  return (
    <>
      <Encabezado
        titulo="Notificaciones"
        descripcion="Avisos de WhatsApp en cola. El dashboard no envía mensajes: n8n los toma y informa el resultado. “Enviado” significa aceptado por el proveedor, no leído."
        acciones={
          (sesion.modo === 'demo' || sesion.capacidades.escritura) && reintenta ? (
            <Boton icono={<LuSend aria-hidden />} onClick={simular}>
              Simular envío
            </Boton>
          ) : null
        }
      />
      <ListaRemota
        endpoint="/notificaciones"
        nombre="notificaciones"
        buscar="Buscar por trabajador o texto"
        filtros={[
          {
            nombre: 'vista',
            etiqueta: 'Vista',
            opciones: [
              ['ABIERTAS', 'Sin completar'],
              ['PROBLEMAS', 'Con problemas'],
            ],
          },
          { nombre: 'estado', etiqueta: 'Estado', opciones: opciones('notificacion') },
        ]}
        columnas={[
          { id: 'creadoEn', titulo: 'Creado', celda: (f: any) => fechaHora(f.creadoEn) },
          { id: 'trabajador', titulo: 'Trabajador' },
          { id: 'telefono', titulo: 'Teléfono', orden: false },
          colEstado('tipo', 'Tipo', 'tipoNotificacion'),
          {
            id: 'mensaje',
            titulo: 'Mensaje',
            celda: (f: any) => <span className="mensaje-wa">{f.mensaje}</span>,
          },
          colEstado('estado', 'Estado', 'notificacion'),
          { id: 'simulada', titulo: 'Origen', celda: (f: any) => f.simulada ? 'SIMULADO' : f.entidad === 'sistema' ? 'Histórico WhatsApp' : 'Operativo' },
          { id: 'numeroIntentos', titulo: 'Intentos', num: true },
          { id: 'error', titulo: 'Último error' },
          ...(reintenta
            ? [
                {
                  id: 'acciones',
                  titulo: 'Acciones',
                  orden: false,
                  celda: (f: any) =>
                    (f.estado === 'FALLIDO' || f.estado === 'POR_VERIFICAR') && !(sesion.modo === 'postgres' && f.entidad === 'sistema') ? (
                      <Boton
                        chico
                        onClick={() =>
                          dialogo.abrir({
                            titulo: 'Reintentar aviso',
                            confirmar: 'Volver a encolar',
                            descripcion: <p className="mensaje-wa">{f.mensaje}</p>,
                            campos:
                              f.estado === 'POR_VERIFICAR'
                                ? [
                                    {
                                      nombre: 'confirmaPosibleDuplicado',
                                      etiqueta: 'Verifiqué que no llegó. Entiendo que podría duplicarse.',
                                      tipo: 'casilla',
                                      requerido: true,
                                    },
                                  ]
                                : [],
                            enviar: (v) => ({
                              ruta: `/notificaciones/${f.id}/reintentar`,
                              cuerpo: {
                                versionEsperada: f.version,
                                ...(v.confirmaPosibleDuplicado ? { confirmaPosibleDuplicado: true } : {}),
                              },
                            }),
                          })
                        }
                      >
                        Reintentar
                      </Boton>
                    ) : (
                      '—'
                    ),
                },
              ]
            : []),
          { id: 'enviadoEn', titulo: 'Enviado', opcional: true, celda: (f: any) => fechaHora(f.enviadoEn) },
          {
            id: 'proximoIntentoEn',
            titulo: 'Próximo intento',
            opcional: true,
            celda: (f: any) => fechaHora(f.proximoIntentoEn),
          },
          { id: 'entidadId', titulo: 'Referencia', opcional: true },
        ]}
        resumen={(d) => (
          <>
            {d.total} aviso(s) · máximo {d.maximoIntentos} intentos
          </>
        )}
      />
    </>
  );
}

const resumido = (v: unknown) => (v === null || v === undefined ? '—' : JSON.stringify(v, null, 2));

export function Auditoria() {
  const dialogo = useDialogo();
  const consulta = useConsulta('/auditoria?porPagina=1');
  const [verificando, setVerificando] = useState(false);
  return (
    <>
      <Encabezado
        titulo="Auditoría"
        descripcion="Registro de solo lectura de las acciones realizadas en el dashboard."
        acciones={
          <Boton
            icono={<LuShieldCheck aria-hidden />}
            ocupado={verificando}
            onClick={async () => {
              setVerificando(true);
              try {
                const r = await api('/auditoria/integridad');
                dialogo.notificar(
                  r.integra ? 'ok' : 'error',
                  r.integra
                    ? `Cadena íntegra: ${r.registros} registros verificados.`
                    : `Integridad alterada a partir de ${r.primeraFalla}.`,
                );
              } catch (e) {
                dialogo.notificar('error', (e as ErrorApi).message);
              } finally {
                setVerificando(false);
              }
            }}
          >
            Verificar integridad
          </Boton>
        }
      />
      <ListaRemota
        endpoint="/auditoria"
        nombre="auditoria"
        buscar="Buscar usuario, acción, identificador o correlación"
        filtros={[
          { nombre: 'desde', etiqueta: 'Desde', tipo: 'fecha' },
          { nombre: 'hasta', etiqueta: 'Hasta', tipo: 'fecha' },
          {
            nombre: 'entidad',
            etiqueta: 'Entidad',
            opciones: (consulta.datos?.entidades ?? []).map((e: string) => [e, e]),
          },
          { nombre: 'resultado', etiqueta: 'Resultado', opciones: opciones('resultado') },
        ]}
        columnas={[
          { id: 'id', titulo: 'Registro' },
          { id: 'fecha', titulo: 'Fecha', celda: (f: any) => fechaHora(f.fecha) },
          { id: 'usuario', titulo: 'Usuario' },
          { id: 'accion', titulo: 'Acción', celda: (f: any) => f.accion.replaceAll('_', ' ').toLowerCase() },
          { id: 'entidad', titulo: 'Entidad' },
          { id: 'entidadId', titulo: 'Identificador' },
          colEstado('resultado', 'Resultado', 'resultado'),
          { id: 'motivo', titulo: 'Motivo' },
          { id: 'correlacionId', titulo: 'Correlación', opcional: true },
        ]}
        alAbrir={(f: any) =>
          dialogo.abrir({
            titulo: `${f.id} · ${f.accion.replaceAll('_', ' ').toLowerCase()}`,
            confirmar: '',
            sinEnvio: true,
            ancho: true,
            descripcion: (
              <>
                <Datos
                  items={[
                    ['Fecha', fechaHora(f.fecha)],
                    ['Usuario', `${f.usuario} (${f.rol})`],
                    ['Entidad', `${f.entidad} ${f.entidadId}`],
                    ['Motivo', f.motivo],
                    ['Correlación', f.correlacionId],
                  ]}
                />
                <div className="comparacion">
                  <div>
                    <h3>Valor anterior</h3>
                    <pre>{resumido(f.anterior)}</pre>
                  </div>
                  <div>
                    <h3>Valor nuevo</h3>
                    <pre>{resumido(f.nuevo)}</pre>
                  </div>
                </div>
              </>
            ),
          })
        }
      />
    </>
  );
}
