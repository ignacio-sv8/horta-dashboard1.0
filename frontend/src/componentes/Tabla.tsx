import { useEffect, useState } from 'react';
import { LuArrowDown, LuArrowUp, LuChevronLeft, LuChevronRight, LuColumns3, LuSearch } from 'react-icons/lu';
import { guardado, useConsulta } from '../app/datos';
import { conParametros, navegar, useRuta } from '../app/ruta';
import { Boton, Cargado, Vacio } from './ui';

export interface Columna<T> {
  id: string;
  titulo: string;
  celda?: (fila: T) => React.ReactNode;
  /** false = no ordenable */
  orden?: boolean;
  num?: boolean;
  /** El contenido no se parte en varias líneas. */
  fijo?: boolean;
  /** Oculta por defecto; el usuario puede mostrarla. */
  opcional?: boolean;
}

export interface PropsTabla<T> {
  columnas: Columna<T>[];
  filas: T[];
  nombre: string;
  orden?: string;
  dir?: string;
  alOrdenar?: (orden: string, dir: 'asc' | 'desc') => void;
  alAbrir?: (fila: T) => void;
  seleccion?: { ids: string[]; cambiar: (ids: string[]) => void };
  vacio?: string;
  pie?: Record<string, React.ReactNode>;
}

export function Tabla<T extends { id: string }>(p: PropsTabla<T>) {
  // Para listas locales (sin servidor) se ordena en el navegador.
  const [local, setLocal] = useState<{ orden: string; dir: 'asc' | 'desc' } | null>(null);
  const orden = p.alOrdenar ? p.orden : local?.orden;
  const dir = p.alOrdenar ? p.dir : local?.dir;
  const filas =
    !p.alOrdenar && local
      ? [...p.filas].sort((a: any, b: any) => {
          const x = a[local.orden] ?? '';
          const y = b[local.orden] ?? '';
          const r =
            typeof x === 'number' && typeof y === 'number'
              ? x - y
              : String(x).localeCompare(String(y), 'es', { numeric: true });
          return local.dir === 'asc' ? r : -r;
        })
      : p.filas;
  if (!p.filas.length)
    return <Vacio titulo={p.vacio ?? 'No hay registros'} detalle="Pruebe con otros filtros." />;
  const todos = p.seleccion && filas.every((f) => p.seleccion!.ids.includes(f.id));
  return (
    <div className="tabla-marco" tabIndex={0} role="region" aria-label={p.nombre}>
      <table>
        <thead>
          <tr>
            {p.seleccion ? (
              <th className="casilla">
                <input
                  type="checkbox"
                  aria-label="Seleccionar la página"
                  checked={todos}
                  onChange={() => {
                    const pagina = filas.map((f) => f.id);
                    p.seleccion!.cambiar(
                      todos
                        ? p.seleccion!.ids.filter((i) => !pagina.includes(i))
                        : [...new Set([...p.seleccion!.ids, ...pagina])],
                    );
                  }}
                />
              </th>
            ) : null}
            {p.columnas.map((c) => (
              <th
                key={c.id}
                className={c.num ? 'num' : undefined}
                aria-sort={orden === c.id ? (dir === 'asc' ? 'ascending' : 'descending') : undefined}
              >
                {c.orden === false ? (
                  c.titulo
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      const nuevo = orden === c.id && dir === 'asc' ? 'desc' : 'asc';
                      if (p.alOrdenar) p.alOrdenar(c.id, nuevo);
                      else setLocal({ orden: c.id, dir: nuevo });
                    }}
                  >
                    {c.titulo}
                    {orden === c.id ? (
                      dir === 'asc' ? (
                        <LuArrowUp aria-hidden />
                      ) : (
                        <LuArrowDown aria-hidden />
                      )
                    ) : null}
                  </button>
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {filas.map((f: any) => (
            <tr
              key={f.id}
              className={p.alAbrir ? 'abrible' : undefined}
              tabIndex={p.alAbrir ? 0 : undefined}
              onClick={p.alAbrir ? () => p.alAbrir!(f) : undefined}
              onKeyDown={
                p.alAbrir
                  ? (e: any) => e.key === 'Enter' && e.target === e.currentTarget && p.alAbrir!(f)
                  : undefined
              }
            >
              {p.seleccion ? (
                <td className="casilla" onClick={(e: any) => e.stopPropagation()}>
                  <input
                    type="checkbox"
                    aria-label={`Seleccionar ${f.id}`}
                    checked={p.seleccion.ids.includes(f.id)}
                    onChange={(e: any) =>
                      p.seleccion!.cambiar(
                        e.target.checked
                          ? [...p.seleccion!.ids, f.id]
                          : p.seleccion!.ids.filter((i) => i !== f.id),
                      )
                    }
                  />
                </td>
              ) : null}
              {p.columnas.map((c) => (
                <td key={c.id} className={c.num ? 'num' : c.fijo ? 'fijo' : undefined}>
                  {c.celda ? c.celda(f) : (f[c.id] ?? '—')}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
        {p.pie ? (
          <tfoot>
            <tr>
              {p.seleccion ? <td /> : null}
              {p.columnas.map((c, i) => (
                <td key={c.id} className={c.num ? 'num' : undefined}>
                  {p.pie![c.id] ?? (i === 0 ? 'Totales' : '')}
                </td>
              ))}
            </tr>
          </tfoot>
        ) : null}
      </table>
    </div>
  );
}

export interface FiltroLista {
  nombre: string;
  etiqueta: string;
  opciones?: [string, string][];
  tipo?: 'fecha';
}

export function Filtros({ filtros, ruta }: { filtros: FiltroLista[]; ruta: ReturnType<typeof useRuta> }) {
  const cambiar = (nombre: string, valor: string) => {
    const q: Record<string, string> = Object.fromEntries(ruta.consulta);
    if (valor) q[nombre] = valor;
    else delete q[nombre];
    delete q.pagina;
    guardado.escribir(`filtros:${ruta.camino}`, new URLSearchParams(q).toString(), true);
    navegar(conParametros(ruta.camino, q), { reemplazar: true, conservarPosicion: true });
  };
  const activos = filtros.filter((f) => ruta.consulta.get(f.nombre)).length;
  const [abierto, setAbierto] = useState(false);
  return (
    <div className={`filtros ${abierto ? 'abiertos' : ''}`}>
      <button
        type="button"
        className="boton alternar-filtros"
        aria-expanded={abierto}
        onClick={() => setAbierto(!abierto)}
      >
        {abierto
          ? 'Ocultar filtros'
          : `Filtros${activos ? ` (${activos} activo${activos > 1 ? 's' : ''})` : ''}`}
      </button>
      {filtros.map((f) => (
        <label key={f.nombre} className={ruta.consulta.get(f.nombre) ? 'activo' : undefined}>
          <span>{f.etiqueta}</span>
          {f.tipo === 'fecha' ? (
            <input
              type="date"
              value={ruta.consulta.get(f.nombre) ?? ''}
              onChange={(e: any) => cambiar(f.nombre, e.target.value)}
            />
          ) : (
            <select
              value={ruta.consulta.get(f.nombre) ?? ''}
              onChange={(e: any) => cambiar(f.nombre, e.target.value)}
            >
              <option value="">Todos</option>
              {f.opciones?.map(([v, t]) => (
                <option key={v} value={v}>
                  {t}
                </option>
              ))}
            </select>
          )}
        </label>
      ))}
      {activos || ruta.busqueda ? (
        <Boton
          variante="texto"
          onClick={() => {
            guardado.escribir(`filtros:${ruta.camino}`, '', true);
            navegar(ruta.camino, { reemplazar: true, conservarPosicion: true });
          }}
        >
          Limpiar filtros
        </Boton>
      ) : null}
    </div>
  );
}

/** Restaura los últimos filtros usados en una pantalla cuando se vuelve a ella sin parámetros. */
export function useFiltrosPersistentes(ruta: ReturnType<typeof useRuta>): void {
  useEffect(() => {
    if (ruta.busqueda) {
      guardado.escribir(`filtros:${ruta.camino}`, ruta.busqueda.slice(1), true);
    } else {
      const previo = guardado.leer(`filtros:${ruta.camino}`, true);
      if (previo) navegar(`${ruta.camino}?${previo}`, { reemplazar: true });
    }
  }, [ruta.camino]);
}

/** Listado con búsqueda, filtros, orden y paginación en el servidor. El estado vive en la URL. */
export function ListaRemota<T extends { id: string }>(p: {
  endpoint: string;
  nombre: string;
  columnas: Columna<T>[];
  filtros?: FiltroLista[];
  buscar?: string;
  /** Parámetros de la URL propios de la pantalla que no se envían al servidor. */
  ignorar?: string[];
  alAbrir?: (f: T) => void;
  seleccion?: PropsTabla<T>['seleccion'];
  resumen?: (datos: any) => React.ReactNode;
  pie?: (datos: any) => Record<string, React.ReactNode>;
}) {
  const ruta = useRuta();
  useFiltrosPersistentes(ruta);
  const parametros = new URLSearchParams(ruta.consulta);
  p.ignorar?.forEach((k) => parametros.delete(k));
  const consulta = useConsulta(`${p.endpoint}${parametros.size ? `?${parametros}` : ''}`);
  const q: Record<string, string> = Object.fromEntries(ruta.consulta);
  const [texto, setTexto] = useState(q.q ?? '');
  useEffect(() => setTexto(q.q ?? ''), [q.q]);
  const poner = (cambios: Record<string, string>) => {
    const nuevo: Record<string, string> = { ...q, ...cambios };
    guardado.escribir(
      `filtros:${ruta.camino}`,
      new URLSearchParams(Object.entries(nuevo).filter(([, v]) => v)).toString(),
      true,
    );
    navegar(conParametros(ruta.camino, nuevo), { reemplazar: true, conservarPosicion: true });
  };
  useEffect(() => {
    if (texto === (q.q ?? '')) return;
    const t = setTimeout(() => poner({ q: texto, pagina: '' }), 350);
    return () => clearTimeout(t);
  }, [texto]);
  const claveColumnas = `columnas:${p.nombre}`;
  const [visibles, setVisibles] = useState<string[]>(() => {
    const previo = guardado.leer(claveColumnas);
    return previo ? previo.split(',') : p.columnas.filter((c) => !c.opcional).map((c) => c.id);
  });
  const hayOpcionales = p.columnas.some((c) => c.opcional);
  const columnas = hayOpcionales ? p.columnas.filter((c) => visibles.includes(c.id)) : p.columnas;
  return (
    <div className="lista">
      {p.filtros ? <Filtros filtros={p.filtros} ruta={ruta} /> : null}
      <div className="tarjeta">
        <div className="lista-barra">
          {p.buscar ? (
            <div className="buscador">
              <LuSearch aria-hidden />
              <input
                type="search"
                value={texto}
                maxLength={100}
                placeholder={p.buscar}
                aria-label={p.buscar}
                onChange={(e: any) => setTexto(e.target.value)}
              />
            </div>
          ) : (
            <span />
          )}
          {consulta.datos && p.resumen ? <div className="resumen">{p.resumen(consulta.datos)}</div> : null}
          {hayOpcionales ? (
            <details className="menu-columnas">
              <summary className="boton secundario chico">
                <LuColumns3 aria-hidden /> Columnas
              </summary>
              <div>
                {p.columnas.map((c) => (
                  <label key={c.id}>
                    <input
                      type="checkbox"
                      checked={visibles.includes(c.id)}
                      onChange={(e: any) => {
                        const v = e.target.checked ? [...visibles, c.id] : visibles.filter((x) => x !== c.id);
                        setVisibles(v);
                        guardado.escribir(claveColumnas, v.join(','));
                      }}
                    />{' '}
                    {c.titulo}
                  </label>
                ))}
              </div>
            </details>
          ) : null}
        </div>
        <Cargado consulta={consulta}>
          {(d: any) => (
            <>
              <Tabla<T>
                nombre={p.nombre}
                columnas={columnas}
                filas={d.datos}
                orden={q.orden}
                dir={q.dir}
                alOrdenar={(orden, dir) => poner({ orden, dir, pagina: '' })}
                alAbrir={p.alAbrir}
                seleccion={p.seleccion}
                pie={d.total && p.pie ? p.pie(d) : undefined}
              />
              {d.total ? (
                <nav className="paginacion" aria-label="Paginación">
                  <span className="tenue">
                    {(d.pagina - 1) * d.porPagina + 1}–{Math.min(d.pagina * d.porPagina, d.total)} de{' '}
                    {d.total}
                  </span>
                  <label>
                    Filas{' '}
                    <select
                      value={d.porPagina}
                      onChange={(e: any) => poner({ porPagina: e.target.value, pagina: '' })}
                    >
                      {[25, 50, 100].map((n) => (
                        <option key={n} value={n}>
                          {n}
                        </option>
                      ))}
                    </select>
                  </label>
                  <Boton
                    chico
                    icono={<LuChevronLeft aria-hidden />}
                    etiquetaAccesible="Página anterior"
                    disabled={d.pagina <= 1}
                    onClick={() => poner({ pagina: String(d.pagina - 1) })}
                  />
                  <Boton
                    chico
                    icono={<LuChevronRight aria-hidden />}
                    etiquetaAccesible="Página siguiente"
                    disabled={d.pagina * d.porPagina >= d.total}
                    onClick={() => poner({ pagina: String(d.pagina + 1) })}
                  />
                </nav>
              ) : null}
            </>
          )}
        </Cargado>
      </div>
    </div>
  );
}
