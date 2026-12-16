import { LuPlus, LuUndo2 } from 'react-icons/lu';
import { clp, fecha, fechaHora } from '../../../shared/formato';
import { texto } from '../../../shared/etiquetas';
import { useConsulta } from '../app/datos';
import { Enlace, navegar } from '../app/ruta';
import { useSesion } from '../app/sesion';
import { useDialogo, type Campo } from '../componentes/Dialogo';
import { filtrosComunes, opciones } from '../componentes/filtrosComunes';
import { ListaRemota, Tabla } from '../componentes/Tabla';
import { Aviso, Boton, Cargado, Cifras, Datos, Encabezado, Insignia, Tarjeta } from '../componentes/ui';
import { colEstado, colFecha, colMonto, columnasComprobante, volver } from './comunes';

const MOTIVO: Campo = { nombre: 'motivo', etiqueta: 'Motivo', tipo: 'area', requerido: true };
const movimiento = (): Campo[] => [
  { nombre: 'monto', etiqueta: 'Monto (pesos)', tipo: 'monto', requerido: true },
  { nombre: 'medio', etiqueta: 'Medio', tipo: 'select', requerido: true, opciones: opciones('medio') },
  {
    nombre: 'referencia',
    etiqueta: 'Referencia del comprobante de entrega',
    requerido: true,
    ayuda: 'Número de transferencia, recibo u otro respaldo.',
  },
];

export function Anticipos() {
  const { catalogos, puedeOperar } = useSesion();
  const dialogo = useDialogo();
  const registrar = () =>
    dialogo.abrir({
      titulo: 'Registrar anticipo entregado',
      descripcion: 'Registre solo dinero que ya fue entregado. El sistema no realiza transferencias.',
      confirmar: 'Registrar anticipo',
      exito: 'Anticipo registrado.',
      campos: [
        {
          nombre: 'trabajadorId',
          etiqueta: 'Trabajador',
          tipo: 'select',
          requerido: true,
          opciones: catalogos.trabajadores
            .filter((t) => t.estado === 'AUTORIZADO')
            .map((t) => [t.id, t.nombre]),
        },
        {
          nombre: 'eventoId',
          etiqueta: 'Evento',
          tipo: 'select',
          requerido: true,
          opciones: catalogos.eventos.map((e) => [e.id, e.nombre]),
        },
        {
          nombre: 'fechaEntrega',
          etiqueta: 'Fecha de entrega',
          tipo: 'fecha',
          requerido: true,
          inicial: catalogos.hoy,
        },
        ...movimiento(),
        MOTIVO,
        { nombre: 'observaciones', etiqueta: 'Observaciones (opcional)', tipo: 'area' },
      ],
      enviar: (v) => ({ ruta: '/anticipos', cuerpo: { ...v, monto: Number(v.monto) } }),
      alTerminar: (r) => navegar(`/anticipos/${r.id}`),
    });
  return (
    <>
      <Encabezado
        titulo="Anticipos"
        descripcion="Saldo = entregado − gastos aprobados e imputados − devoluciones efectivas."
        acciones={
          puedeOperar('anticipos.registrar') ? (
            <Boton variante="primario" icono={<LuPlus aria-hidden />} onClick={registrar}>
              Registrar anticipo
            </Boton>
          ) : null
        }
      />
      <ListaRemota
        endpoint="/anticipos"
        nombre="anticipos"
        buscar="Buscar por trabajador, evento o referencia"
        filtros={[
          ...filtrosComunes(catalogos, [
            'anio',
            'mes',
            'desde',
            'hasta',
            'eventoId',
            'areaId',
            'trabajadorId',
          ]),
          { nombre: 'estado', etiqueta: 'Estado', opciones: opciones('anticipo') },
        ]}
        columnas={[
          { id: 'id', titulo: 'Anticipo' },
          colFecha('fechaEntrega', 'Entrega'),
          { id: 'trabajador', titulo: 'Trabajador' },
          { id: 'evento', titulo: 'Evento' },
          colMonto('monto', 'Entregado'),
          colMonto('rendido', 'Rendido'),
          colMonto('devuelto', 'Devuelto'),
          colMonto('saldo', 'Saldo'),
          colEstado('estado', 'Estado', 'anticipo'),
          { id: 'area', titulo: 'Área', opcional: true },
          { id: 'medio', titulo: 'Medio', opcional: true, celda: (f: any) => texto('medio', f.medio) },
          { id: 'referencia', titulo: 'Referencia', opcional: true },
          { id: 'motivo', titulo: 'Motivo', opcional: true },
          { id: 'responsable', titulo: 'Responsable', opcional: true },
        ]}
        alAbrir={(f: any) => navegar(`/anticipos/${f.id}`)}
        resumen={(d) => (
          <>
            Entregado <strong>{clp(d.totales.monto)}</strong> · saldo <strong>{clp(d.totales.saldo)}</strong>{' '}
            (sin anulados)
          </>
        )}
      />
    </>
  );
}

export function AnticipoDetalle({ id }: { id: string }) {
  const { puedeOperar, catalogos, sesion } = useSesion();
  const dialogo = useDialogo();
  const consulta = useConsulta(`/anticipos/${encodeURIComponent(id)}`);
  return (
    <Cargado consulta={consulta}>
      {(d: any) => {
        const a = d.anticipo;
        const cambio = (accion: string, titulo: string, peligro = false, descripcion?: string) =>
          dialogo.abrir({
            titulo,
            confirmar: titulo,
            peligro,
            descripcion,
            campos: [MOTIVO],
            enviar: (v) => ({
              ruta: `/anticipos/${a.id}/${accion}`,
              cuerpo: { motivo: v.motivo, versionEsperada: a.version },
            }),
          });
        return (
          <>
            <Encabezado
              volver={volver('/anticipos', 'Anticipos')}
              titulo={`Anticipo ${a.id} · ${clp(a.monto)}`}
              descripcion={
                <>
                  <Enlace a={`/trabajadores/${a.trabajadorId}`}>{a.trabajador}</Enlace> ·{' '}
                  <Enlace a={`/eventos/${a.eventoId}`}>{a.evento}</Enlace>{' '}
                  <Insignia grupo="anticipo" valor={a.estado} />
                </>
              }
              acciones={
                <>
                  {a.estado === 'ENTREGADO' && a.saldo > 0 && puedeOperar('devoluciones.registrar') ? (
                    <Boton
                      variante="primario"
                      icono={<LuUndo2 aria-hidden />}
                      onClick={() =>
                        dialogo.abrir({
                          titulo: 'Registrar devolución',
                          descripcion: `Saldo disponible: ${clp(a.saldo)}. Registre solo dinero efectivamente devuelto.`,
                          confirmar: 'Registrar devolución',
                          exito: 'Devolución registrada.',
                          campos: [
                            {
                              nombre: 'fecha',
                              etiqueta: 'Fecha',
                              tipo: 'fecha',
                              requerido: true,
                              inicial: catalogos.hoy,
                            },
                            ...movimiento(),
                            { nombre: 'observaciones', etiqueta: 'Observaciones (opcional)', tipo: 'area' },
                          ],
                          enviar: (v) => ({
                            ruta: `/anticipos/${a.id}/devoluciones`,
                            cuerpo: { ...v, monto: Number(v.monto), versionEsperada: a.version },
                          }),
                        })
                      }
                    >
                      Registrar devolución
                    </Boton>
                  ) : null}
                  {puedeOperar('anticipos.registrar') && a.estado === 'ENTREGADO' && a.saldo === 0 ? (
                    <Boton onClick={() => cambio('cerrar', 'Cerrar anticipo')}>Cerrar anticipo</Boton>
                  ) : null}
                  {puedeOperar('anticipos.registrar') && a.estado === 'CERRADO' ? (
                    <Boton onClick={() => cambio('reabrir', 'Reabrir anticipo')}>Reabrir</Boton>
                  ) : null}
                  {puedeOperar('anticipos.registrar') &&
                  a.estado === 'ENTREGADO' &&
                  !a.rendido &&
                  !a.devuelto ? (
                    <Boton
                      variante="peligro"
                      onClick={() =>
                        cambio('anular', 'Anular anticipo', true, 'El registro se conserva como anulado.')
                      }
                    >
                      Anular
                    </Boton>
                  ) : null}
                </>
              }
            />
            <Cifras
              items={[
                { titulo: 'Entregado', valor: clp(a.monto) },
                { titulo: '− Gastos aprobados imputados', valor: clp(a.rendido) },
                { titulo: '− Devoluciones', valor: clp(a.devuelto) },
                {
                  titulo: '= Saldo por rendir o devolver',
                  valor: clp(a.saldo),
                  tono: a.saldo ? 'amarillo' : 'verde',
                },
              ]}
            />
            {a.estado === 'ANULADO' ? (
              <Aviso tono="rojo">Anticipo anulado: no participa en saldos ni indicadores.</Aviso>
            ) : null}
            <Tarjeta titulo="Datos de la entrega">
              <Datos
                items={[
                  ['Fecha de entrega', fecha(a.fechaEntrega)],
                  ['Área', a.area],
                  ['Medio', texto('medio', a.medio)],
                  ['Referencia', a.referencia],
                  ['Motivo', a.motivo],
                  ['Observaciones', a.observaciones],
                  ['Responsable', a.responsable],
                  ['Registrado', fechaHora(a.fechaRegistro)],
                ]}
              />
            </Tarjeta>
            <Tarjeta titulo="Gastos imputados">
              <Tabla
                nombre="Imputaciones"
                vacio="Aún no hay gastos aprobados imputados"
                filas={d.imputaciones}
                alAbrir={(f: any) => navegar(`/comprobantes/${f.comprobanteId}`)}
                columnas={[
                  { id: 'comprobanteId', titulo: 'Comprobante' },
                  { id: 'comercio', titulo: 'Comercio' },
                  colFecha('fecha', 'Imputado'),
                  { id: 'periodo', titulo: 'Período' },
                  colMonto('monto', 'Monto'),
                  { id: 'usuario', titulo: 'Por' },
                  {
                    id: 'anulada',
                    titulo: 'Vigencia',
                    celda: (f: any) =>
                      f.anulada ? (
                        <span className="insignia gris" title={f.anulada.motivo}>
                          Sin efecto
                        </span>
                      ) : (
                        <span className="insignia verde">Vigente</span>
                      ),
                  },
                ]}
              />
            </Tarjeta>
            <Tarjeta titulo="Gastos informados con anticipo sin aprobar">
              <p className="tenue">
                No descuentan el saldo hasta que Finanzas los apruebe y elija este anticipo.
              </p>
              <Tabla
                nombre="Gastos pendientes"
                vacio="No hay gastos pendientes"
                filas={d.pendientes}
                alAbrir={(f: any) => navegar(`/comprobantes/${f.id}`)}
                columnas={columnasComprobante(sesion.capacidades.finanzas).filter((c) =>
                  ['id', 'fechaDocumento', 'comercio', 'monto', 'estadoFinanciero', 'estadoTecnico'].includes(
                    c.id,
                  ),
                )}
              />
            </Tarjeta>
            <Tarjeta titulo="Devoluciones">
              <Tabla
                nombre="Devoluciones"
                vacio="Sin devoluciones registradas"
                filas={d.devoluciones}
                columnas={[
                  colFecha('fecha', 'Fecha'),
                  colMonto('monto', 'Monto'),
                  { id: 'medio', titulo: 'Medio', celda: (f: any) => texto('medio', f.medio) },
                  { id: 'referencia', titulo: 'Referencia' },
                  { id: 'usuario', titulo: 'Registró' },
                  {
                    id: 'anulada',
                    titulo: 'Vigencia',
                    orden: false,
                    celda: (f: any) =>
                      f.anulada ? (
                        <span className="insignia gris" title={f.anulada.motivo}>
                          Anulada
                        </span>
                      ) : puedeOperar('devoluciones.registrar') && a.estado === 'ENTREGADO' ? (
                        <Boton
                          chico
                          variante="peligro"
                          onClick={() =>
                            dialogo.abrir({
                              titulo: 'Anular devolución',
                              descripcion: `${clp(f.monto)} del ${fecha(f.fecha)}`,
                              confirmar: 'Anular devolución',
                              peligro: true,
                              campos: [MOTIVO],
                              enviar: (v) => ({
                                ruta: `/devoluciones/${f.id}/anular`,
                                cuerpo: { motivo: v.motivo, versionEsperada: a.version },
                              }),
                            })
                          }
                        >
                          Anular
                        </Boton>
                      ) : (
                        <span className="insignia verde">Vigente</span>
                      ),
                  },
                ]}
              />
            </Tarjeta>
            <Tarjeta titulo="Historial">
              <ul className="cronologia">
                {[...a.historial].reverse().map((h: any, i: number) => (
                  <li key={i}>
                    <time>{fechaHora(h.fecha)}</time>
                    <strong>{h.usuario}</strong> · {h.accion}
                    <p>{h.detalle}</p>
                  </li>
                ))}
              </ul>
            </Tarjeta>
          </>
        );
      }}
    </Cargado>
  );
}
