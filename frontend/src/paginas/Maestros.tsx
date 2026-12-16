import { useState } from 'react';
import { LuPlus } from 'react-icons/lu';
import { clp, fecha } from '../../../shared/formato';
import { useConsulta } from '../app/datos';
import { conParametros, Enlace, navegar, useRuta } from '../app/ruta';
import { useSesion } from '../app/sesion';
import { useDialogo, type Campo } from '../componentes/Dialogo';
import { filtrosComunes } from '../componentes/filtrosComunes';
import { Barras, Distribucion, SERIES_ESTADO, TarjetaGrafico } from '../componentes/Graficos';
import { Filtros, ListaRemota, Tabla } from '../componentes/Tabla';
import { Boton, Cargado, Cifras, Encabezado, Pestanas, Tarjeta } from '../componentes/ui';
import { colEstado, colFecha, colMonto, columnasComprobante, volver } from './comunes';

const MOTIVO: Campo = { nombre: 'motivo', etiqueta: 'Motivo', tipo: 'area', requerido: true, minimo: 8 };

export function Areas() {
  const { puedeOperar, sesion } = useSesion();
  const { abrir } = useDialogo();
  const gestiona = puedeOperar('areas.gestionar');
  return (
    <>
      <Encabezado
        titulo="Áreas"
        descripcion="Las áreas nuevas se crean inactivas. No se puede desactivar un área con trabajadores autorizados."
        acciones={
          gestiona ? (
            <Boton
              variante="primario"
              icono={<LuPlus aria-hidden />}
              onClick={() =>
                abrir({
                  titulo: 'Crear área',
                  confirmar: 'Crear área',
                  campos: [{ nombre: 'nombre', etiqueta: 'Nombre del área', requerido: true }, MOTIVO],
                  exito: 'Área creada (inactiva).',
                  enviar: (v) => ({ ruta: '/areas', cuerpo: v }),
                })
              }
            >
              Nueva área
            </Boton>
          ) : null
        }
      />
      <ListaRemota
        endpoint="/areas"
        nombre="areas"
        buscar="Buscar área"
        columnas={[
          { id: 'nombre', titulo: 'Área' },
          {
            id: 'activa',
            titulo: 'Estado',
            celda: (f: any) => (
              <span className={`insignia ${f.activa ? 'verde' : 'gris'}`}>
                {f.activa ? 'Activa' : 'Inactiva'}
              </span>
            ),
          },
          {
            id: 'trabajadores',
            titulo: 'Trabajadores',
            num: true,
            celda: (f: any) => <Enlace a={`/trabajadores?areaId=${f.id}`}>{f.trabajadores}</Enlace>,
          },
          {
            id: 'solicitudes',
            titulo: 'Solicitudes',
            num: true,
            celda: (f: any) => (
              <Enlace a={`/trabajadores?areaId=${f.id}&estado=PENDIENTE`}>{f.solicitudes}</Enlace>
            ),
          },
          {
            id: 'registrado',
            titulo: 'Gasto registrado',
            num: true,
            celda: (f: any) => (
              <Enlace a={`/comprobantes?areaId=${f.id}&estadoTecnico=REGISTRADO`}>{clp(f.registrado)}</Enlace>
            ),
          },
          ...(sesion.capacidades.finanzas
            ? [colMonto<any>('aprobado', 'Aprobado'), colMonto<any>('pendiente', 'Pendiente')]
            : []),
          ...(gestiona
            ? [
                {
                  id: 'acciones',
                  titulo: 'Acciones',
                  orden: false,
                  celda: (f: any) => (
                    <Boton
                      chico
                      onClick={() =>
                        abrir({
                          titulo: `${f.activa ? 'Desactivar' : 'Activar'} ${f.nombre}`,
                          confirmar: f.activa ? 'Desactivar' : 'Activar',
                          peligro: f.activa,
                          campos: [MOTIVO],
                          enviar: (v) => ({
                            ruta: `/areas/${f.id}/estado`,
                            cuerpo: { activa: !f.activa, motivo: v.motivo, versionEsperada: f.version },
                          }),
                        })
                      }
                    >
                      {f.activa ? 'Desactivar' : 'Activar'}
                    </Boton>
                  ),
                },
              ]
            : []),
        ]}
      />
    </>
  );
}

function useAccionesEvento() {
  const { abrir } = useDialogo();
  return (e: any) => [
    <Boton
      key="estado"
      chico
      onClick={(x) => {
        x.stopPropagation();
        abrir({
          titulo: `${e.abierto ? 'Cerrar' : 'Abrir'} rendiciones: ${e.nombre}`,
          confirmar: e.abierto ? 'Cerrar rendiciones' : 'Abrir rendiciones',
          peligro: e.abierto,
          campos: [MOTIVO],
          enviar: (v) => ({
            ruta: `/eventos/${e.id}/estado`,
            cuerpo: { abierto: !e.abierto, motivo: v.motivo, versionEsperada: e.version },
          }),
        });
      }}
    >
      {e.abierto ? 'Cerrar' : 'Abrir'}
    </Boton>,
    <Boton
      key="fechas"
      chico
      onClick={(x) => {
        x.stopPropagation();
        abrir({
          titulo: `Fechas de ${e.nombre}`,
          confirmar: 'Guardar fechas',
          campos: [
            { nombre: 'fechaInicio', etiqueta: 'Inicio', tipo: 'fecha', inicial: e.fechaInicio ?? '' },
            { nombre: 'fechaTermino', etiqueta: 'Término', tipo: 'fecha', inicial: e.fechaTermino ?? '' },
            MOTIVO,
          ],
          enviar: (v) => ({
            ruta: `/eventos/${e.id}/fechas`,
            cuerpo: {
              fechaInicio: v.fechaInicio || null,
              fechaTermino: v.fechaTermino || null,
              motivo: v.motivo,
              versionEsperada: e.version,
            },
          }),
        });
      }}
    >
      Fechas
    </Boton>,
  ];
}

export function Eventos() {
  const { puedeOperar, sesion } = useSesion();
  const { abrir } = useDialogo();
  const accionesDe = useAccionesEvento();
  const gestiona = puedeOperar('eventos.gestionar');
  return (
    <>
      <Encabezado
        titulo="Eventos"
        descripcion="Los eventos nuevos nacen cerrados."
        acciones={
          gestiona ? (
            <Boton
              variante="primario"
              icono={<LuPlus aria-hidden />}
              onClick={() =>
                abrir({
                  titulo: 'Crear evento',
                  confirmar: 'Crear evento',
                  exito: 'Evento creado (cerrado).',
                  campos: [
                    { nombre: 'codigo', etiqueta: 'Código', requerido: true, ayuda: 'Ejemplo: RM-LOA-27' },
                    { nombre: 'nombre', etiqueta: 'Nombre', requerido: true },
                    { nombre: 'fechaInicio', etiqueta: 'Fecha de inicio', tipo: 'fecha' },
                    { nombre: 'fechaTermino', etiqueta: 'Fecha de término', tipo: 'fecha' },
                    MOTIVO,
                  ],
                  enviar: (v) => ({
                    ruta: '/eventos',
                    cuerpo: {
                      ...v,
                      fechaInicio: v.fechaInicio || null,
                      fechaTermino: v.fechaTermino || null,
                    },
                  }),
                })
              }
            >
              Nuevo evento
            </Boton>
          ) : null
        }
      />
      <ListaRemota
        endpoint="/eventos"
        nombre="eventos"
        buscar="Buscar evento o código"
        columnas={[
          { id: 'codigo', titulo: 'Código' },
          { id: 'nombre', titulo: 'Evento' },
          colFecha('fechaInicio', 'Inicio'),
          colFecha('fechaTermino', 'Término'),
          {
            id: 'abierto',
            titulo: 'Rendiciones',
            celda: (f: any) => (
              <span className={`insignia ${f.abierto ? 'verde' : 'gris'}`}>
                {f.abierto ? 'Abiertas' : 'Cerradas'}
              </span>
            ),
          },
          { id: 'trabajadores', titulo: 'Trabajadores', num: true },
          colMonto('registrado', 'Registrado'),
          ...(sesion.capacidades.finanzas
            ? [colMonto<any>('aprobado', 'Aprobado'), colMonto<any>('pendiente', 'Pendiente')]
            : []),
          { id: 'conIncidencias', titulo: 'Con incidencias', num: true },
          ...(gestiona
            ? [
                {
                  id: 'acciones',
                  titulo: 'Acciones',
                  orden: false,
                  celda: (f: any) => <span className="acciones">{accionesDe(f)}</span>,
                },
              ]
            : []),
        ]}
        alAbrir={(f: any) => navegar(`/eventos/${f.id}`)}
      />
    </>
  );
}

export function EventoDetalle({ id }: { id: string }) {
  const { catalogos, puede, puedeOperar, sesion } = useSesion();
  const ruta = useRuta();
  const accionesDe = useAccionesEvento();
  const consulta = useConsulta(`/eventos/${encodeURIComponent(id)}${ruta.busqueda}`);
  const [pestana, setPestana] = useState('comprobantes');
  const finanzas = sesion.capacidades.finanzas;
  return (
    <>
      <Filtros
        ruta={ruta}
        filtros={filtrosComunes(catalogos, [
          'desde',
          'hasta',
          'areaId',
          'trabajadorId',
          'categoria',
          'origen',
        ])}
      />
      <Cargado consulta={consulta}>
        {(d: any) => {
          const e = d.evento;
          const registrados = d.comprobantes.filter((c: any) => c.estadoTecnico === 'REGISTRADO');
          const agrupar = (clave: string) => {
            const m = new Map<string, any>();
            for (const c of registrados) {
              const g = m.get(c[clave]) ?? {
                nombre: c[clave],
                registrado: 0,
                aprobado: 0,
                pendiente: 0,
                observado: 0,
                rechazado: 0,
              };
              g.registrado += c.monto;
              g[c.estadoFinanciero === 'EN_REVISION' ? 'pendiente' : c.estadoFinanciero.toLowerCase()] +=
                c.monto;
              m.set(c[clave], g);
            }
            return [...m.values()].sort((a, b) => b.registrado - a.registrado);
          };
          const total = (...s: string[]) =>
            registrados
              .filter((c: any) => !s.length || s.includes(c.estadoFinanciero))
              .reduce((t: number, c: any) => t + c.monto, 0);
          const series = finanzas
            ? SERIES_ESTADO
            : [{ clave: 'registrado', nombre: 'Registrado', color: 'c-1' }];
          const pestanas: [string, string][] = [
            ['comprobantes', 'Comprobantes'],
            ['trabajadores', 'Trabajadores'],
          ];
          if (d.anticipos && finanzas) pestanas.push(['anticipos', 'Anticipos']);
          if (d.reembolsos && finanzas) pestanas.push(['reembolsos', 'Reembolsos']);
          return (
            <>
              <Encabezado
                volver={volver('/eventos', 'Eventos')}
                titulo={e.nombre}
                descripcion={`${e.codigo} · ${fecha(e.fechaInicio)} a ${fecha(e.fechaTermino)} · Rendiciones ${e.abierto ? 'abiertas' : 'cerradas'}`}
                acciones={
                  <>
                    {puedeOperar('eventos.gestionar') ? accionesDe(e) : null}
                    {puede('comprobantes.ver') ? (
                      <Enlace
                        a={conParametros('/comprobantes', { eventoId: e.id })}
                        className="boton secundario chico"
                      >
                        Ver en Comprobantes
                      </Enlace>
                    ) : null}
                  </>
                }
              />
              <Cifras
                items={[
                  { titulo: 'Gastos registrados', valor: clp(total()) },
                  ...(finanzas
                    ? [
                        { titulo: 'Aprobados', valor: clp(total('APROBADO')), tono: 'verde' },
                        {
                          titulo: 'Pendientes',
                          valor: clp(total('PENDIENTE', 'EN_REVISION')),
                          tono: 'amarillo',
                        },
                      ]
                    : []),
                  ...(d.anticipos && finanzas
                    ? [
                        {
                          titulo: 'Anticipos',
                          valor: clp(e.anticipos),
                          ayuda: 'Total del evento, sin filtros',
                        },
                      ]
                    : []),
                  ...(d.reembolsos && finanzas
                    ? [
                        {
                          titulo: 'Reembolsos',
                          valor: clp(
                            d.reembolsos
                              .filter((r: any) => !['ANULADO', 'RECHAZADO'].includes(r.estado))
                              .reduce((s: number, r: any) => s + r.monto, 0),
                          ),
                        },
                      ]
                    : []),
                  {
                    titulo: 'Comprobantes con incidencias',
                    valor: e.conIncidencias,
                    tono: e.conIncidencias ? 'rojo' : '',
                  },
                ]}
              />
              <div className="graficos">
                <TarjetaGrafico titulo="Gastos por área" datos={agrupar('area')} series={series}>
                  <Barras datos={agrupar('area')} series={series} />
                </TarjetaGrafico>
                <TarjetaGrafico titulo="Gastos por categoría" datos={agrupar('categoria')} series={series}>
                  <Barras datos={agrupar('categoria')} series={series} />
                </TarjetaGrafico>
                <TarjetaGrafico
                  titulo="Origen de fondos"
                  datos={agrupar('origenFondos')}
                  series={[{ clave: 'registrado', nombre: 'Registrado', color: 'c-1' }]}
                >
                  <Distribucion
                    partes={(
                      [
                        ['PROPIO', 'Dinero propio', 'c-1'],
                        ['ANTICIPO', 'Anticipo', 'c-2'],
                        ['EMPRESA', 'Fondos de la empresa', 'c-3'],
                      ] as const
                    ).map(([k, nombre, color]) => ({
                      id: k,
                      nombre,
                      color,
                      valor: registrados
                        .filter((c: any) => c.origenFondos === k)
                        .reduce((s: number, c: any) => s + c.monto, 0),
                    }))}
                  />
                </TarjetaGrafico>
              </div>
              <Pestanas opciones={pestanas} activa={pestana} alCambiar={setPestana} />
              <Tarjeta>
                {pestana === 'comprobantes' ? (
                  <Tabla
                    nombre="Comprobantes del evento"
                    columnas={columnasComprobante(finanzas).filter((c) => !c.opcional && c.id !== 'evento')}
                    filas={d.comprobantes}
                    alAbrir={(f: any) => navegar(`/comprobantes/${f.id}`)}
                  />
                ) : null}
                {pestana === 'trabajadores' ? (
                  <Tabla
                    nombre="Trabajadores del evento"
                    filas={d.trabajadores}
                    alAbrir={(f: any) => navegar(`/trabajadores/${f.id}`)}
                    columnas={[
                      { id: 'nombre', titulo: 'Nombre' },
                      { id: 'area', titulo: 'Área' },
                      colEstado('estado', 'Estado', 'trabajador'),
                    ]}
                  />
                ) : null}
                {pestana === 'anticipos' ? (
                  <Tabla
                    nombre="Anticipos del evento"
                    filas={d.anticipos}
                    alAbrir={(f: any) => navegar(`/anticipos/${f.id}`)}
                    columnas={[
                      { id: 'id', titulo: 'Anticipo' },
                      { id: 'trabajador', titulo: 'Trabajador' },
                      colMonto('monto', 'Entregado'),
                      colMonto('rendido', 'Rendido'),
                      colMonto('saldo', 'Saldo'),
                      colEstado('estado', 'Estado', 'anticipo'),
                    ]}
                  />
                ) : null}
                {pestana === 'reembolsos' ? (
                  <Tabla
                    nombre="Reembolsos del evento"
                    filas={d.reembolsos}
                    alAbrir={(f: any) => navegar(`/reembolsos/${f.id}`)}
                    columnas={[
                      { id: 'id', titulo: 'Reembolso' },
                      { id: 'trabajador', titulo: 'Trabajador' },
                      colMonto('monto', 'Monto'),
                      colEstado('estado', 'Estado', 'reembolso'),
                    ]}
                  />
                ) : null}
              </Tarjeta>
            </>
          );
        }}
      </Cargado>
    </>
  );
}
