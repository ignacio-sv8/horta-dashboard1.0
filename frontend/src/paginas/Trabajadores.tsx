import { useState } from 'react';
import { LuEye } from 'react-icons/lu';
import { clp, fechaHora } from '../../../shared/formato';
import { api, ErrorApi } from '../app/api';
import { useConsulta } from '../app/datos';
import { navegar } from '../app/ruta';
import { useSesion } from '../app/sesion';
import { useDialogo, type Campo, type ConfigDialogo } from '../componentes/Dialogo';
import { filtrosComunes, opciones } from '../componentes/filtrosComunes';
import { ListaRemota, Tabla } from '../componentes/Tabla';
import { Boton, Cargado, Cifras, Datos, Encabezado, Insignia, Pestanas, Tarjeta } from '../componentes/ui';
import { colEstado, colFecha, colMonto, columnasComprobante, volver } from './comunes';

const MOTIVO: Campo = { nombre: 'motivo', etiqueta: 'Motivo', tipo: 'area', requerido: true, minimo: 8 };

function acciones(t: any, abrir: (c: ConfigDialogo) => void) {
  const estado = (nuevo: string, titulo: string, peligro = false) => (
    <Boton
      key={nuevo + titulo}
      chico
      variante={peligro ? 'peligro' : 'primario'}
      onClick={(e) => {
        e.stopPropagation();
        abrir({
          titulo: `${titulo}: ${t.nombre}`,
          confirmar: titulo,
          peligro,
          campos: [MOTIVO],
          exito: 'Estado actualizado.',
          descripcion:
            t.estado === 'PENDIENTE'
              ? 'El trabajador recibirá un aviso por WhatsApp.'
              : 'Los comprobantes y registros históricos se conservan.',
          enviar: (v) => ({
            ruta: `/trabajadores/${t.id}/estado`,
            cuerpo: { estado: nuevo, motivo: v.motivo, versionEsperada: t.version },
          }),
        });
      }}
    >
      {titulo}
    </Boton>
  );
  if (t.estado === 'PENDIENTE')
    return [estado('AUTORIZADO', 'Autorizar'), estado('RECHAZADO', 'Rechazar', true)];
  if (t.estado === 'AUTORIZADO') return [estado('INACTIVO', 'Suspender', true)];
  if (t.estado === 'INACTIVO') return [estado('AUTORIZADO', 'Reactivar')];
  if (t.estado === 'RECHAZADO') return [estado('AUTORIZADO', 'Autorizar')];
  return [];
}

export function Trabajadores() {
  const { catalogos, puedeOperar } = useSesion();
  const { abrir } = useDialogo();
  const gestiona = puedeOperar('trabajadores.gestionar');
  return (
    <>
      <Encabezado
        titulo="Trabajadores"
        descripcion="La inscripción se inicia por WhatsApp. Cada solicitud se autoriza individualmente."
      />
      <ListaRemota
        endpoint="/trabajadores"
        nombre="trabajadores"
        buscar="Buscar por nombre"
        filtros={[
          ...filtrosComunes(catalogos, ['areaId']),
          { nombre: 'estado', etiqueta: 'Estado', opciones: opciones('trabajador') },
        ]}
        columnas={[
          { id: 'nombre', titulo: 'Nombre' },
          { id: 'area', titulo: 'Área' },
          colEstado('estado', 'Estado', 'trabajador'),
          { id: 'telefono', titulo: 'Teléfono', orden: false },
          colFecha('fechaSolicitud', 'Solicitud'),
          { id: 'comprobantes', titulo: 'Comprobantes', num: true },
          colMonto('registrado', 'Registrado'),
          ...(gestiona
            ? [
                {
                  id: 'acciones',
                  titulo: 'Acciones',
                  orden: false,
                  celda: (f: any) => <span className="acciones">{acciones(f, abrir)}</span>,
                },
              ]
            : []),
        ]}
        alAbrir={(f: any) => navegar(`/trabajadores/${f.id}`)}
      />
    </>
  );
}

export function TrabajadorDetalle({ id }: { id: string }) {
  const { catalogos, puede, puedeOperar, sesion } = useSesion();
  const dialogo = useDialogo();
  const consulta = useConsulta(`/trabajadores/${encodeURIComponent(id)}`);
  const [pestana, setPestana] = useState('comprobantes');
  const [telefono, setTelefono] = useState<string | null>(null);
  return (
    <Cargado consulta={consulta}>
      {(d: any) => {
        const t = d.trabajador;
        const gestiona = puedeOperar('trabajadores.gestionar');
        const pestanas: [string, string][] = [['comprobantes', 'Rendiciones']];
        if (d.anticipos && sesion.capacidades.finanzas) pestanas.push(['anticipos', 'Anticipos']);
        if (d.reembolsos && sesion.capacidades.finanzas) pestanas.push(['reembolsos', 'Reembolsos']);
        if (d.historial) pestanas.push(['historial', 'Historial administrativo']);
        return (
          <>
            <Encabezado
              volver={volver('/trabajadores', 'Trabajadores')}
              titulo={t.nombre}
              descripcion={
                <>
                  {t.area} · <Insignia grupo="trabajador" valor={t.estado} />
                </>
              }
              acciones={
                gestiona ? (
                  <>
                    {acciones(t, dialogo.abrir)}
                    <Boton
                      chico
                      onClick={() =>
                        dialogo.abrir({
                          titulo: 'Cambiar área',
                          confirmar: 'Cambiar',
                          campos: [
                            {
                              nombre: 'areaId',
                              etiqueta: 'Nueva área',
                              tipo: 'select',
                              requerido: true,
                              opciones: catalogos.areas
                                .filter((a) => a.activa && a.id !== t.areaId)
                                .map((a) => [a.id, a.nombre]),
                            },
                            MOTIVO,
                          ],
                          enviar: (v) => ({
                            ruta: `/trabajadores/${t.id}/area`,
                            cuerpo: { ...v, versionEsperada: t.version },
                          }),
                        })
                      }
                    >
                      Cambiar área
                    </Boton>
                    <Boton
                      chico
                      onClick={() =>
                        dialogo.abrir({
                          titulo: 'Corregir nombre',
                          confirmar: 'Guardar',
                          campos: [
                            {
                              nombre: 'nombre',
                              etiqueta: 'Nombre correcto',
                              requerido: true,
                              inicial: t.nombre,
                            },
                            MOTIVO,
                          ],
                          enviar: (v) => ({
                            ruta: `/trabajadores/${t.id}/nombre`,
                            cuerpo: { ...v, versionEsperada: t.version },
                          }),
                        })
                      }
                    >
                      Corregir nombre
                    </Boton>
                  </>
                ) : null
              }
            />
            <Tarjeta>
              <Datos
                items={[
                  ['Identificador', t.id],
                  ['Solicitud de inscripción', fechaHora(t.fechaSolicitud)],
                  [
                    'Teléfono',
                    <>
                      {telefono ?? t.telefono}{' '}
                      {puede('telefono.ver') && !telefono ? (
                        <Boton
                          chico
                          variante="texto"
                          icono={<LuEye aria-hidden />}
                          title="La consulta queda registrada en auditoría"
                          onClick={async () => {
                            try {
                              setTelefono(
                                (await api(`/trabajadores/${t.id}/telefono`, { metodo: 'POST' })).telefono,
                              );
                            } catch (e) {
                              dialogo.notificar('error', (e as ErrorApi).message);
                            }
                          }}
                        >
                          Ver completo
                        </Boton>
                      ) : null}
                    </>,
                  ],
                ]}
              />
            </Tarjeta>
            {d.saldo && sesion.capacidades.finanzas ? (
              <Cifras
                items={[
                  { titulo: 'Anticipos recibidos', valor: clp(d.saldo.anticiposRecibidos) },
                  { titulo: 'Aprobado con anticipo', valor: clp(d.saldo.gastosAnticipoAprobados) },
                  { titulo: 'Devoluciones', valor: clp(d.saldo.devoluciones) },
                  {
                    titulo: 'Saldo de anticipos',
                    valor: clp(d.saldo.saldoAnticipos),
                    tono: d.saldo.saldoAnticipos ? 'amarillo' : '',
                  },
                  { titulo: 'Reembolsos pendientes', valor: clp(d.saldo.reembolsosPendientes) },
                  { titulo: 'Reembolsos pagados', valor: clp(d.saldo.reembolsosPagados) },
                ]}
              />
            ) : null}
            <Pestanas opciones={pestanas} activa={pestana} alCambiar={setPestana} />
            <Tarjeta>
              {pestana === 'comprobantes' ? (
                <Tabla
                  nombre="Comprobantes"
                  columnas={columnasComprobante(sesion.capacidades.finanzas).filter(
                    (c) => !c.opcional && c.id !== 'trabajador',
                  )}
                  filas={d.comprobantes}
                  alAbrir={(f: any) => navegar(`/comprobantes/${f.id}`)}
                />
              ) : null}
              {pestana === 'anticipos' ? (
                <Tabla
                  nombre="Anticipos"
                  filas={d.anticipos}
                  alAbrir={(f: any) => navegar(`/anticipos/${f.id}`)}
                  columnas={[
                    { id: 'id', titulo: 'Anticipo' },
                    colFecha('fechaEntrega', 'Entrega'),
                    { id: 'evento', titulo: 'Evento' },
                    colMonto('monto', 'Entregado'),
                    colMonto('rendido', 'Rendido'),
                    colMonto('devuelto', 'Devuelto'),
                    colMonto('saldo', 'Saldo'),
                    colEstado('estado', 'Estado', 'anticipo'),
                  ]}
                />
              ) : null}
              {pestana === 'reembolsos' ? (
                <Tabla
                  nombre="Reembolsos"
                  filas={d.reembolsos}
                  alAbrir={(f: any) => navegar(`/reembolsos/${f.id}`)}
                  columnas={[
                    { id: 'id', titulo: 'Reembolso' },
                    { id: 'comercio', titulo: 'Gasto' },
                    colMonto('monto', 'Monto'),
                    colEstado('estado', 'Estado', 'reembolso'),
                    colFecha('fechaPago', 'Pagado'),
                  ]}
                />
              ) : null}
              {pestana === 'historial' ? (
                d.historial.length ? (
                  <ul className="cronologia">
                    {d.historial.map((h: any) => (
                      <li key={h.id}>
                        <time>{fechaHora(h.fecha)}</time>
                        <strong>{h.usuario}</strong> · {h.accion.replaceAll('_', ' ').toLowerCase()}{' '}
                        <Insignia grupo="resultado" valor={h.resultado} />
                        {h.motivo ? <p>{h.motivo}</p> : null}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="tenue">Sin cambios administrativos.</p>
                )
              ) : null}
            </Tarjeta>
          </>
        );
      }}
    </Cargado>
  );
}
