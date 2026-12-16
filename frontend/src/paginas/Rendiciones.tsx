import { clp, fechaHora } from '../../../shared/formato';
import { useConsulta } from '../app/datos';
import { navegar } from '../app/ruta';
import { useSesion } from '../app/sesion';
import { filtrosComunes } from '../componentes/filtrosComunes';
import { ListaRemota, Tabla } from '../componentes/Tabla';
import { Cargado, Cifras, Encabezado, Tarjeta } from '../componentes/ui';
import { colFecha, colMonto, columnasComprobante, volver } from './comunes';

export function Rendiciones() {
  const { catalogos, sesion } = useSesion();
  return (
    <>
      <Encabezado
        titulo="Rendiciones"
        descripcion="Conjunto de documentos enviados por un trabajador para un evento en un mismo envío."
      />
      <ListaRemota
        endpoint="/rendiciones"
        nombre="rendiciones"
        buscar="Buscar por trabajador, evento o identificador"
        filtros={filtrosComunes(catalogos, [
          'anio',
          'mes',
          'desde',
          'hasta',
          'eventoId',
          'areaId',
          'trabajadorId',
        ])}
        columnas={[
          { id: 'id', titulo: 'Rendición' },
          colFecha('fechaRecepcion', 'Recepción'),
          { id: 'trabajador', titulo: 'Trabajador' },
          { id: 'evento', titulo: 'Evento' },
          { id: 'documentos', titulo: 'Documentos', num: true },
          colMonto('monto', 'Registrado'),
          ...(sesion.capacidades.finanzas
            ? [
                { id: 'aprobados', titulo: 'Aprobados', num: true },
                { id: 'pendientes', titulo: 'Pendientes', num: true },
                { id: 'observados', titulo: 'Observados', num: true },
                { id: 'rechazados', titulo: 'Rechazados', num: true },
              ]
            : []),
          { id: 'sinRegistrar', titulo: 'Sin registrar', num: true },
        ]}
        alAbrir={(f) => navegar(`/rendiciones/${f.id}`)}
        resumen={(d) => (
          <>
            {d.total} rendición(es) · registrado <strong>{clp(d.suma)}</strong>
          </>
        )}
      />
    </>
  );
}

export function RendicionDetalle({ id }: { id: string }) {
  const { sesion } = useSesion();
  const consulta = useConsulta(`/rendiciones/${encodeURIComponent(id)}`);
  return (
    <Cargado consulta={consulta}>
      {(d: any) => (
        <>
          <Encabezado
            volver={volver('/rendiciones', 'Rendiciones')}
            titulo={`Rendición ${d.rendicion.id}`}
            descripcion={`${d.rendicion.trabajador} · ${d.rendicion.evento ?? 'Sin evento'} · ${fechaHora(d.rendicion.fechaRecepcion)}`}
          />
          <Cifras
            items={[
              { titulo: 'Documentos', valor: d.rendicion.documentos },
              { titulo: 'Monto registrado', valor: clp(d.rendicion.monto) },
              {
                titulo: 'Sin registrar',
                valor: d.rendicion.sinRegistrar,
                tono: d.rendicion.sinRegistrar ? 'amarillo' : '',
              },
            ]}
          />
          <Tarjeta titulo="Comprobantes">
            <Tabla
              nombre="Comprobantes de la rendición"
              columnas={columnasComprobante(sesion.capacidades.finanzas).filter((c) => !c.opcional)}
              filas={d.comprobantes}
              alAbrir={(f: any) => navegar(`/comprobantes/${f.id}`)}
            />
          </Tarjeta>
        </>
      )}
    </Cargado>
  );
}
