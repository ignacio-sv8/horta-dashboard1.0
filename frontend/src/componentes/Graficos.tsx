/** Gráficos SVG/HTML propios. Cada uno ofrece leyenda, detalle al pasar o enfocar, y vista de tabla. */
import { useEffect, useRef, useState } from 'react';
import { LuChartColumn, LuTable } from 'react-icons/lu';
import { clp } from '../../../shared/formato';
import { Boton, Tarjeta, Vacio } from './ui';

export interface SerieDef {
  clave: string;
  nombre: string;
  color: string; // clase CSS de color
}
type Dato = Record<string, any> & { nombre: string };

export const SERIES_ESTADO: SerieDef[] = [
  { clave: 'aprobado', nombre: 'Aprobado', color: 'c-bien' },
  { clave: 'pendiente', nombre: 'Pendiente', color: 'c-alerta' },
  { clave: 'observado', nombre: 'Observado', color: 'c-serio' },
  { clave: 'rechazado', nombre: 'Rechazado', color: 'c-critico' },
];

const compacto = new Intl.NumberFormat('es-CL', { notation: 'compact', maximumFractionDigits: 2 });

function useAncho<T extends HTMLElement>() {
  const ref = useRef<T | null>(null);
  const [ancho, setAncho] = useState(600);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const medir = () => el.clientWidth && setAncho(el.clientWidth);
    medir();
    const o = new ResizeObserver(medir);
    o.observe(el);
    return () => o.disconnect();
  }, []);
  return { ref, ancho };
}

function Leyenda({ series }: { series: SerieDef[] }) {
  return series.length < 2 ? null : (
    <ul className="leyenda">
      {series.map((s) => (
        <li key={s.clave}>
          <span className={`punto ${s.color}`} />
          {s.nombre}
        </li>
      ))}
    </ul>
  );
}

export function TarjetaGrafico(props: {
  titulo: string;
  nota?: string;
  datos: Dato[];
  series: SerieDef[];
  children?: React.ReactNode;
  className?: string;
}) {
  const [tabla, setTabla] = useState(false);
  const hay = props.datos.some((d) => props.series.some((s) => d[s.clave]));
  return (
    <Tarjeta
      className={`grafico ${props.className ?? ''}`}
      titulo={props.titulo}
      acciones={
        <Boton
          chico
          variante="texto"
          icono={tabla ? <LuChartColumn aria-hidden /> : <LuTable aria-hidden />}
          onClick={() => setTabla(!tabla)}
          etiquetaAccesible={`${tabla ? 'Ver gráfico' : 'Ver tabla'}: ${props.titulo}`}
        >
          {tabla ? 'Gráfico' : 'Tabla'}
        </Boton>
      }
    >
      {!hay ? (
        <Vacio titulo="Sin datos para estos filtros" />
      ) : tabla ? (
        <div className="tabla-marco compacta" tabIndex={0}>
          <table>
            <thead>
              <tr>
                <th>Concepto</th>
                {props.series.map((s) => (
                  <th key={s.clave} className="num">
                    {s.nombre}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {props.datos.map((d) => (
                <tr key={d.nombre}>
                  <td>{d.nombre}</td>
                  {props.series.map((s) => (
                    <td key={s.clave} className="num">
                      {clp(d[s.clave] ?? 0)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <>
          <Leyenda series={props.series} />
          {props.children}
        </>
      )}
      {props.nota ? <p className="nota">{props.nota}</p> : null}
    </Tarjeta>
  );
}

function techo(v: number): number {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  return ([1, 2, 2.5, 4, 5, 10].find((m) => m * p >= v) ?? 10) * p;
}

/** Columnas simples o apiladas, o líneas, sobre categorías (meses). */
export function GraficoMensual({
  datos,
  series,
  tipo,
}: {
  datos: Dato[];
  series: SerieDef[];
  tipo: 'columnas' | 'lineas';
}) {
  const { ref, ancho } = useAncho<HTMLDivElement>();
  const [activo, setActivo] = useState<number | null>(null);
  const alto = 230;
  const m = { i: 48, d: 12, a: 12, b: 26 };
  const w = Math.max(ancho - m.i - m.d, 100);
  const h = alto - m.a - m.b;
  const totalDe = (d: Dato) => series.reduce((s, x) => s + (d[x.clave] ?? 0), 0);
  // Cuatro divisiones de tamaño "redondo", para que cada rótulo del eje sea exacto.
  const max =
    4 *
    techo(
      Math.max(
        ...datos.map((d) =>
          tipo === 'columnas' ? totalDe(d) : Math.max(...series.map((s) => d[s.clave] ?? 0)),
        ),
      ) / 4,
    );
  const paso = w / Math.max(datos.length, 1);
  const x = (i: number) => m.i + paso * i + paso / 2;
  const y = (v: number) => m.a + h - (v / max) * h;
  const barra = Math.min(24, paso * 0.6);
  const cadaEtiqueta = Math.ceil(52 / paso);
  const rect = (bx: number, by: number, bw: number, bh: number, redondo: boolean) => {
    const r = redondo ? Math.min(4, bh, bw / 2) : 0;
    return `M${bx},${by + bh}V${by + r}q0,${-r} ${r},${-r}H${bx + bw - r}q${r},0 ${r},${r}V${by + bh}Z`;
  };
  return (
    <div ref={ref} className="lienzo">
      <svg
        width={ancho}
        height={alto}
        role="img"
        aria-label={`Gráfico mensual: ${series.map((s) => s.nombre).join(', ')}. Use el botón Tabla para ver los valores.`}
        onMouseLeave={() => setActivo(null)}
      >
        {[0, 0.25, 0.5, 0.75, 1].map((f) => (
          <g key={f}>
            <line
              x1={m.i}
              x2={ancho - m.d}
              y1={y(max * f)}
              y2={y(max * f)}
              className={f === 0 ? 'eje' : 'rejilla'}
            />
            <text x={m.i - 8} y={y(max * f) + 3} textAnchor="end" className="marca">
              {compacto.format(max * f)}
            </text>
          </g>
        ))}
        {activo !== null && tipo === 'lineas' ? (
          <line x1={x(activo)} x2={x(activo)} y1={m.a} y2={m.a + h} className="eje" />
        ) : null}
        {tipo === 'columnas'
          ? datos.map((d, i) => {
              let base = 0;
              const visibles = series.filter((s) => d[s.clave] > 0);
              return visibles.map((s, k) => {
                const y1 = y(base + d[s.clave]);
                const alturaTramo = Math.max(y(base) - y1 - (k ? 2 : 0), 1);
                base += d[s.clave];
                return (
                  <path
                    key={s.clave}
                    d={rect(x(i) - barra / 2, y1, barra, alturaTramo, k === visibles.length - 1)}
                    className={`relleno ${s.color}`}
                  />
                );
              });
            })
          : series.map((s) => (
              <g key={s.clave}>
                <polyline
                  className={`linea ${s.color}`}
                  points={datos.map((d, i) => `${x(i)},${y(d[s.clave] ?? 0)}`).join(' ')}
                />
                {datos.map((d, i) => (
                  <circle
                    key={i}
                    cx={x(i)}
                    cy={y(d[s.clave] ?? 0)}
                    r={activo === i ? 5 : 4}
                    className={`marcador ${s.color}`}
                  />
                ))}
              </g>
            ))}
        {datos.map((d, i) => (
          <g key={d.nombre}>
            {i % cadaEtiqueta === 0 ? (
              <text x={x(i)} y={alto - 8} textAnchor="middle" className="marca">
                {d.nombre}
              </text>
            ) : null}
            <rect
              x={m.i + paso * i}
              y={m.a}
              width={paso}
              height={h}
              fill="transparent"
              tabIndex={0}
              aria-label={`${d.nombre}: ${series.map((s) => `${s.nombre} ${clp(d[s.clave] ?? 0)}`).join(', ')}`}
              onMouseEnter={() => setActivo(i)}
              onFocus={() => setActivo(i)}
              onBlur={() => setActivo(null)}
            />
          </g>
        ))}
      </svg>
      {activo !== null && datos[activo] ? (
        <Globo izquierda={Math.min(Math.max(x(activo) - 90, 0), Math.max(ancho - 190, 0))}>
          <strong>{datos[activo].nombre}</strong>
          {series.map((s) => (
            <span key={s.clave}>
              <span className={`punto ${s.color}`} />
              {s.nombre}
              <b>{clp(datos[activo]![s.clave] ?? 0)}</b>
            </span>
          ))}
          {series.length > 1 && tipo === 'columnas' ? (
            <span>
              Total<b>{clp(totalDe(datos[activo]))}</b>
            </span>
          ) : null}
        </Globo>
      ) : null}
    </div>
  );
}

function Globo({ izquierda, children }: { izquierda: number; children?: React.ReactNode }) {
  return (
    <div className="globo" style={{ left: izquierda }}>
      {children}
    </div>
  );
}

/** Barras horizontales (una serie o apiladas). Al hacer clic abre el detalle. */
export function Barras({
  datos,
  series,
  alElegir,
  maximo = 8,
}: {
  datos: Dato[];
  series: SerieDef[];
  alElegir?: (d: Dato) => void;
  maximo?: number;
}) {
  const total = (d: Dato) => series.reduce((s, x) => s + (d[x.clave] ?? 0), 0);
  const [todo, setTodo] = useState(false);
  const mayor = Math.max(...datos.map(total), 1);
  const visibles = todo ? datos : datos.slice(0, maximo);
  return (
    <div className="barras">
      {visibles.map((d) => {
        const detalle = series.map((s) => `${s.nombre}: ${clp(d[s.clave] ?? 0)}`).join(' · ');
        const contenido = (
          <>
            <span className="barra-nombre">{d.nombre}</span>
            <span className="barra-pista">
              {series.map((s) =>
                d[s.clave] > 0 ? (
                  <span
                    key={s.clave}
                    className={`barra-tramo ${s.color}`}
                    style={{ width: `${(d[s.clave] / mayor) * 100}%` }}
                  />
                ) : null,
              )}
            </span>
            <span className="barra-valor">{clp(total(d))}</span>
          </>
        );
        return alElegir ? (
          <button type="button" key={d.nombre} title={detalle} onClick={() => alElegir(d)}>
            {contenido}
          </button>
        ) : (
          <div key={d.nombre} title={detalle}>
            {contenido}
          </div>
        );
      })}
      {datos.length > maximo ? (
        <Boton chico variante="texto" onClick={() => setTodo(!todo)}>
          {todo ? 'Ver menos' : `Ver los ${datos.length}`}
        </Boton>
      ) : null}
    </div>
  );
}

/** Un total dividido en partes, con valores y porcentajes siempre visibles. */
export function Distribucion({
  partes,
  alElegir,
}: {
  partes: { id: string; nombre: string; valor: number; color: string }[];
  alElegir?: (id: string) => void;
}) {
  const total = partes.reduce((s, p) => s + p.valor, 0) || 1;
  return (
    <div className="distribucion">
      <div className="distribucion-barra" aria-hidden>
        {partes
          .filter((p) => p.valor > 0)
          .map((p) => (
            <span
              key={p.id}
              className={p.color}
              style={{ flexGrow: p.valor }}
              title={`${p.nombre}: ${clp(p.valor)}`}
            />
          ))}
      </div>
      <ul>
        {partes.map((p) => (
          <li key={p.id}>
            <button type="button" onClick={() => alElegir?.(p.id)}>
              <span className={`punto ${p.color}`} />
              <span>{p.nombre}</span>
              <b>{clp(p.valor)}</b>
              <span className="tenue">{Math.round((p.valor / total) * 100)} %</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
