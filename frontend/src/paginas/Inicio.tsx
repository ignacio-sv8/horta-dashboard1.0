import { LuInfo } from 'react-icons/lu';
import { clp, numero } from '../../../shared/formato';
import { useConsulta } from '../app/datos';
import { conParametros, Enlace, navegar, useRuta } from '../app/ruta';
import { useSesion } from '../app/sesion';
import { filtrosComunes, FILTROS_GLOBALES } from '../componentes/filtrosComunes';
import {
  Barras,
  Distribucion,
  GraficoMensual,
  SERIES_ESTADO,
  TarjetaGrafico,
  type SerieDef,
} from '../componentes/Graficos';
import { Filtros, useFiltrosPersistentes } from '../componentes/Tabla';
import { Cargado, Encabezado } from '../componentes/ui';

const REGISTRADO: SerieDef[] = [{ clave: 'registrado', nombre: 'Gasto registrado', color: 'c-1' }];

export function Inicio() {
  const { catalogos, sesion, puede } = useSesion();
  const ruta = useRuta();
  useFiltrosPersistentes(ruta);
  const consulta = useConsulta(`/dashboard${ruta.busqueda}`);
  const filtros = Object.fromEntries(ruta.consulta);
  const finanzas = sesion.capacidades.finanzas;
  const series = finanzas ? SERIES_ESTADO : REGISTRADO;
  const detalle = (clave: string) => (d: any) =>
    navegar(conParametros('/comprobantes', { ...filtros, estadoTecnico: 'REGISTRADO', [clave]: d.id }));
  return (
    <>
      <Encabezado
        titulo="Inicio"
        descripcion="Los montos de gasto consideran solo comprobantes registrados. Seleccione un indicador para ver su detalle."
      />
      {sesion.modo === 'postgres' && sesion.capacidades.escritura && (
        <p className="banda-demo real">Planes de prueba (sin escrituras externas): {puede('respaldo.ver') && <a href="/api/v1/piloto/plan-drive" target="_blank" rel="noreferrer">Google Drive</a>} {' · '} {puede('informes.exportar') && <a href="/api/v1/piloto/plan-sheets" target="_blank" rel="noreferrer">Google Sheets</a>}</p>
      )}
      <Filtros
        filtros={filtrosComunes(
          catalogos,
          finanzas ? FILTROS_GLOBALES : FILTROS_GLOBALES.filter((f) => f !== 'estadoFinanciero'),
        )}
        ruta={ruta}
      />
      <Cargado consulta={consulta} lineas={12}>
        {(d: any) => (
          <>
            {(['financiero', 'operativo'] as const).map((grupo) => (
              <section key={grupo} aria-label={`Indicadores ${grupo}s`}>
                <h2 className="titulo-seccion">
                  {grupo === 'financiero' ? 'Indicadores financieros' : 'Indicadores operativos'}
                </h2>
                <div className={`indicadores ${grupo}`}>
                  {d.indicadores
                    .filter((i: any) => i.grupo === grupo)
                    .map((i: any) => {
                      const ayuda =
                        i.definicion +
                        (i.filtrosNoAplicados.length
                          ? ` No aplica: ${i.filtrosNoAplicados.join(', ')}.`
                          : '');
                      const contenido = (
                        <>
                          <span className="titulo">
                            {i.titulo}
                            <LuInfo aria-hidden />
                          </span>
                          <strong>{i.formato === 'clp' ? clp(i.valor) : numero(i.valor)}</strong>
                          {i.filtrosNoAplicados.length ? (
                            <small>No aplica filtro de {i.filtrosNoAplicados.join(', ')}</small>
                          ) : null}
                        </>
                      );
                      return (
                        <div
                          key={i.clave}
                          className={`indicador ${i.tono}`}
                          data-indicador={i.clave}
                          title={ayuda}
                        >
                          {i.enlace ? (
                            <Enlace a={conParametros(i.enlace.ruta, i.enlace.params)}>{contenido}</Enlace>
                          ) : (
                            <div>{contenido}</div>
                          )}
                        </div>
                      );
                    })}
                </div>
              </section>
            ))}
            <details className="definiciones">
              <summary>Definiciones de los indicadores</summary>
              <dl>
                {d.indicadores.map((i: any) => (
                  <div key={i.clave}>
                    <dt>{i.titulo}</dt>
                    <dd>{i.definicion}</dd>
                  </div>
                ))}
              </dl>
            </details>
            <h2 className="titulo-seccion">Gráficos</h2>
            <div className="graficos">
              <TarjetaGrafico
                titulo="Gastos por mes"
                datos={d.graficos.porMes}
                series={REGISTRADO}
                nota="Mes de la fecha del documento. Hasta 12 meses con movimientos."
              >
                <GraficoMensual datos={d.graficos.porMes} series={REGISTRADO} tipo="columnas" />
              </TarjetaGrafico>
              {finanzas ? (
                <TarjetaGrafico
                  titulo="Aprobados frente a pendientes"
                  datos={d.graficos.porMes}
                  series={SERIES_ESTADO}
                >
                  <GraficoMensual datos={d.graficos.porMes} series={SERIES_ESTADO} tipo="columnas" />
                </TarjetaGrafico>
              ) : null}
              <TarjetaGrafico
                titulo="Comparación entre eventos"
                datos={d.graficos.porEvento}
                series={series}
                className="doble"
              >
                <Barras datos={d.graficos.porEvento} series={series} alElegir={detalle('eventoId')} />
              </TarjetaGrafico>
              {(
                [
                  ['Gastos por evento', 'porEvento', 'eventoId'],
                  ['Gastos por área', 'porArea', 'areaId'],
                  ['Gastos por categoría', 'porCategoria', 'categoria'],
                  ['Gastos por trabajador (10 mayores)', 'porTrabajador', 'trabajadorId'],
                ] as const
              ).map(([titulo, clave, filtro]) => (
                <TarjetaGrafico key={clave} titulo={titulo} datos={d.graficos[clave]} series={REGISTRADO}>
                  <Barras
                    datos={d.graficos[clave]}
                    series={REGISTRADO}
                    alElegir={detalle(filtro)}
                    maximo={10}
                  />
                </TarjetaGrafico>
              ))}
              <TarjetaGrafico
                titulo="Distribución por origen de fondos"
                datos={d.graficos.porOrigen}
                series={REGISTRADO}
              >
                <Distribucion
                  alElegir={(id) => detalle('origen')({ id })}
                  partes={[
                    ['PROPIO', 'c-1'],
                    ['ANTICIPO', 'c-2'],
                    ['EMPRESA', 'c-3'],
                    ['SIN_DEFINIR', 'c-neutro'],
                  ]
                    .map(([id, color]) => {
                      const g = d.graficos.porOrigen.find((x: any) => x.id === id);
                      return { id: id!, color: color!, nombre: g?.nombre ?? '', valor: g?.registrado ?? 0 };
                    })
                    .filter((p) => p.valor > 0)}
                />
              </TarjetaGrafico>
              {d.graficos.evolucion.length ? (
                <TarjetaGrafico
                  titulo="Evolución de anticipos y reembolsos"
                  datos={d.graficos.evolucion}
                  series={EVOLUCION}
                  nota="Anticipos por fecha de entrega; reembolsos por fecha de pago."
                >
                  <GraficoMensual datos={d.graficos.evolucion} series={EVOLUCION} tipo="lineas" />
                </TarjetaGrafico>
              ) : null}
            </div>
          </>
        )}
      </Cargado>
    </>
  );
}

const EVOLUCION: SerieDef[] = [
  { clave: 'anticipos', nombre: 'Anticipos entregados', color: 'c-1' },
  { clave: 'reembolsos', nombre: 'Reembolsos pagados', color: 'c-2' },
];
