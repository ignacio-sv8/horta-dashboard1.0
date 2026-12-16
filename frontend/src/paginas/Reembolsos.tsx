import { clp, fecha, fechaHora, nombreMes } from '../../../shared/formato';
import { texto } from '../../../shared/etiquetas';
import { useConsulta } from '../app/datos';
import { conParametros, Enlace, navegar, useRuta } from '../app/ruta';
import { useSesion } from '../app/sesion';
import { useDialogo, type Campo } from '../componentes/Dialogo';
import { filtrosComunes, opciones } from '../componentes/filtrosComunes';
import { ListaRemota, Tabla } from '../componentes/Tabla';
import { Aviso, Boton, Cargado, Datos, Encabezado, Insignia, Pestanas, Tarjeta } from '../componentes/ui';
import { colEstado, colFecha, colMonto, volver } from './comunes';

const MOTIVO: Campo = { nombre: 'motivo', etiqueta: 'Motivo', tipo: 'area', requerido: true };

function useAcciones() {
  const { puedeOperar, catalogos } = useSesion();
  const dialogo = useDialogo();
  return (r: any, chico = false) => {
    const resumen = `${r.trabajador} · ${r.comercio} · ${clp(r.monto)}`;
    const cambiar = (ruta: string, titulo: string, peligro: boolean) =>
      dialogo.abrir({
        titulo,
        confirmar: titulo,
        peligro,
        descripcion: resumen,
        campos: ruta === 'autorizar' ? [] : [MOTIVO],
        enviar: (v) => ({
          ruta: `/reembolsos/${r.id}/${ruta}`,
          cuerpo: { versionEsperada: r.version, ...(v.motivo ? { motivo: v.motivo } : {}) },
        }),
      });
    const boton = (
      texto: string,
      onClick: () => void,
      variante: 'primario' | 'secundario' | 'peligro' = 'secundario',
    ) => (
      <Boton
        key={texto}
        chico={chico}
        variante={variante}
        onClick={(e) => {
          e.stopPropagation();
          onClick();
        }}
      >
        {texto}
      </Boton>
    );
    const lista: React.ReactNode[] = [];
    const e = r.estado;
    if (puedeOperar('reembolsos.autorizar')) {
      if (e === 'PENDIENTE_AUTORIZACION' || e === 'OBSERVADO')
        lista.push(boton('Autorizar', () => cambiar('autorizar', 'Autorizar reembolso', false), 'primario'));
    }
    if (e === 'AUTORIZADO' && puedeOperar('reembolsos.pagar')) {
      lista.push(
        boton(
          'Registrar pago',
          () =>
            dialogo.abrir({
              titulo: 'Registrar pago realizado',
              descripcion: (
                <>
                  {resumen}
                  <Aviso tono="amarillo">
                    Este formulario no transfiere dinero. Registre un pago que ya se ejecutó en el banco o en
                    caja.
                  </Aviso>
                </>
              ),
              confirmar: 'Registrar pago',
              exito: 'Pago registrado.',
              campos: [
                {
                  nombre: 'fecha',
                  etiqueta: 'Fecha del pago',
                  tipo: 'fecha',
                  requerido: true,
                  inicial: catalogos.hoy,
                },
                {
                  nombre: 'monto',
                  etiqueta: 'Monto pagado',
                  tipo: 'monto',
                  requerido: true,
                  ayuda: `Debe ser exactamente ${clp(r.monto)}; no se admiten pagos parciales.`,
                },
                {
                  nombre: 'medio',
                  etiqueta: 'Medio',
                  tipo: 'select',
                  requerido: true,
                  opciones: opciones('medio'),
                },
                { nombre: 'referencia', etiqueta: 'Referencia del pago', requerido: true },
                {
                  nombre: 'confirmacion',
                  etiqueta: 'Confirmo que el pago ya fue ejecutado.',
                  tipo: 'casilla',
                  requerido: true,
                },
              ],
              enviar: ({ confirmacion: _c, ...v }) => ({
                ruta: `/reembolsos/${r.id}/pagar`,
                cuerpo: { ...v, monto: Number(v.monto), versionEsperada: r.version },
              }),
            }),
          'primario',
        ),
      );
    }
    if (
      puedeOperar('reembolsos.autorizar') &&
      ['PENDIENTE_AUTORIZACION', 'AUTORIZADO', 'OBSERVADO'].includes(e)
    ) {
      if (e !== 'OBSERVADO')
        lista.push(boton('Observar', () => cambiar('observar', 'Observar reembolso', false)));
      lista.push(boton('Rechazar', () => cambiar('rechazar', 'Rechazar reembolso', true), 'peligro'));
      if (!chico) lista.push(boton('Anular', () => cambiar('anular', 'Anular reembolso', true), 'peligro'));
    }
    if (e === 'PAGADO' && puedeOperar('reembolsos.pagar') && !chico) {
      lista.push(
        boton(
          'Reversar registro de pago',
          () =>
            dialogo.abrir({
              titulo: 'Reversar registro de pago',
              confirmar: 'Reversar',
              peligro: true,
              descripcion: (
                <>
                  {resumen}
                  <p>
                    Solo deja sin efecto el registro (por ejemplo, un error de digitación). No recupera
                    dinero. El historial se conserva.
                  </p>
                </>
              ),
              campos: [MOTIVO],
              enviar: (v) => ({
                ruta: `/reembolsos/${r.id}/reversar-pago`,
                cuerpo: { motivo: v.motivo, versionEsperada: r.version },
              }),
            }),
          'peligro',
        ),
      );
    }
    return lista;
  };
}

export function Reembolsos() {
  const { catalogos } = useSesion();
  const ruta = useRuta();
  const acciones = useAcciones();
  const actual = ruta.consulta.get('pestana') || ruta.consulta.get('vista') || 'TODOS';
  const filtros = filtrosComunes(catalogos, [
    'anio',
    'mes',
    'desde',
    'hasta',
    'eventoId',
    'areaId',
    'trabajadorId',
  ]);
  return (
    <>
      <Encabezado
        titulo="Reembolsos"
        descripcion="Solo los gastos aprobados pagados con dinero propio generan una obligación. El dashboard no realiza transferencias."
      />
      <Pestanas
        activa={actual}
        opciones={[
          ['TODOS', 'Todos'],
          ['PENDIENTES', 'Pendientes de pago'],
          ['PAGADOS', 'Pagados'],
          ['POR_REVISAR', 'Gastos propios sin decisión'],
        ]}
        alCambiar={(id) =>
          navegar(
            conParametros(
              '/reembolsos',
              id === 'POR_REVISAR' ? { pestana: id } : id === 'TODOS' ? { pestana: 'TODOS' } : { vista: id },
            ),
          )
        }
      />
      {actual === 'POR_REVISAR' ? <PorRevisar /> : <ListaReembolsos filtros={filtros} acciones={acciones} />}
    </>
  );
}

function ListaReembolsos({
  filtros,
  acciones,
}: {
  filtros: any[];
  acciones: ReturnType<typeof useAcciones>;
}) {
  return (
    <ListaRemota
      endpoint="/reembolsos"
      ignorar={['pestana']}
      nombre="reembolsos"
      buscar="Buscar por trabajador, comercio o referencia"
      filtros={[...filtros, { nombre: 'estado', etiqueta: 'Estado', opciones: opciones('reembolso') }]}
      columnas={[
        { id: 'id', titulo: 'Reembolso' },
        { id: 'trabajador', titulo: 'Trabajador' },
        { id: 'comercio', titulo: 'Gasto' },
        colFecha('fechaDocumento', 'Fecha gasto'),
        colMonto('monto', 'Monto'),
        colEstado('estado', 'Estado', 'reembolso'),
        colFecha('fechaPago', 'Pagado'),
        {
          id: 'acciones',
          titulo: 'Acciones',
          orden: false,
          celda: (f: any) => <span className="acciones">{acciones(f, true)}</span>,
        },
        { id: 'evento', titulo: 'Evento', opcional: true },
        { id: 'area', titulo: 'Área', opcional: true },
        { id: 'periodo', titulo: 'Período contable', opcional: true },
        { ...colFecha('fechaAutorizacion', 'Autorizado'), opcional: true },
        { id: 'referencia', titulo: 'Referencia', opcional: true },
      ]}
      alAbrir={(f: any) => navegar(`/reembolsos/${f.id}`)}
      resumen={(d) => (
        <>
          {d.total} reembolso(s) · <strong>{clp(d.suma)}</strong>
        </>
      )}
    />
  );
}

function PorRevisar() {
  return (
    <>
      <Aviso>
        Estos gastos todavía no son una deuda: primero debe decidirlos Finanzas en el detalle del comprobante.
      </Aviso>
      <ListaRemota
        endpoint="/reembolsos-por-revisar"
        ignorar={['pestana']}
        nombre="reembolsos-por-revisar"
        buscar="Buscar por trabajador o comercio"
        columnas={[
          { id: 'id', titulo: 'Comprobante' },
          colFecha('fechaDocumento', 'Fecha'),
          { id: 'trabajador', titulo: 'Trabajador' },
          { id: 'comercio', titulo: 'Comercio' },
          colMonto('monto', 'Monto'),
          colEstado('estadoFinanciero', 'Estado financiero', 'financiero'),
        ]}
        alAbrir={(f: any) => navegar(`/comprobantes/${f.id}`)}
        resumen={(d) => (
          <>
            {d.total} gasto(s) · <strong>{clp(d.suma)}</strong>
          </>
        )}
      />
    </>
  );
}

export function ReembolsoDetalle({ id }: { id: string }) {
  const consulta = useConsulta(`/reembolsos/${encodeURIComponent(id)}`);
  const acciones = useAcciones();
  return (
    <Cargado consulta={consulta}>
      {(r: any) => (
        <>
          <Encabezado
            volver={volver('/reembolsos', 'Reembolsos')}
            titulo={`Reembolso ${r.id} · ${clp(r.monto)}`}
            descripcion={
              <>
                <Enlace a={`/trabajadores/${r.trabajadorId}`}>{r.trabajador}</Enlace>{' '}
                <Insignia grupo="reembolso" valor={r.estado} />
              </>
            }
            acciones={acciones(r)}
          />
          <Tarjeta titulo="Obligación">
            <Datos
              items={[
                [
                  'Gasto de origen',
                  <Enlace a={`/comprobantes/${r.comprobanteId}`}>
                    {r.comprobanteId} · {r.comercio}
                  </Enlace>,
                ],
                ['Evento', r.evento],
                ['Área', r.area],
                ['Fecha del gasto', fecha(r.fechaDocumento)],
                ['Período contable', r.periodo ? nombreMes(r.periodo) : null],
                ['Generado', fechaHora(r.fechaCreacion)],
                ['Autorizado', r.fechaAutorizacion ? fechaHora(r.fechaAutorizacion) : null],
                ['Pagado', r.fechaPago ? fecha(r.fechaPago) : null],
              ]}
            />
          </Tarjeta>
          <Tarjeta titulo="Registros de pago">
            <Tabla
              nombre="Pagos"
              vacio="Sin pagos registrados"
              filas={r.pagos}
              columnas={[
                colFecha('fecha', 'Fecha'),
                colMonto('monto', 'Monto'),
                { id: 'medio', titulo: 'Medio', celda: (f: any) => texto('medio', f.medio) },
                { id: 'referencia', titulo: 'Referencia' },
                { id: 'usuario', titulo: 'Registró' },
                {
                  id: 'reversado',
                  titulo: 'Vigencia',
                  celda: (f: any) =>
                    f.reversado ? (
                      <span className="insignia gris" title={f.reversado.motivo}>
                        Reversado: {f.reversado.motivo}
                      </span>
                    ) : (
                      <span className="insignia verde">Vigente</span>
                    ),
                },
              ]}
            />
          </Tarjeta>
          <Tarjeta titulo="Historial">
            <ul className="cronologia">
              {[...r.historial].reverse().map((h: any, i: number) => (
                <li key={i}>
                  <time>{fechaHora(h.fecha)}</time>
                  <strong>{h.usuario}</strong> · {h.accion}
                  {h.motivo ? <p>{h.motivo}</p> : null}
                </li>
              ))}
            </ul>
          </Tarjeta>
        </>
      )}
    </Cargado>
  );
}
