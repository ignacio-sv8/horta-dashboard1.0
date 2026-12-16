import { LuCircleAlert, LuInbox, LuLoaderCircle, LuRefreshCw } from 'react-icons/lu';
import { etiqueta } from '../../../shared/etiquetas';
import type { Consulta } from '../app/datos';

export function Boton(props: {
  children?: React.ReactNode;
  variante?: 'primario' | 'secundario' | 'peligro' | 'texto';
  icono?: React.ReactNode;
  ocupado?: boolean;
  disabled?: boolean;
  onClick?: (e: any) => void;
  type?: 'button' | 'submit';
  title?: string;
  chico?: boolean;
  etiquetaAccesible?: string;
}) {
  return (
    <button
      type={props.type ?? 'button'}
      className={`boton ${props.variante ?? 'secundario'}${props.chico ? ' chico' : ''}`}
      disabled={props.disabled || props.ocupado}
      onClick={props.onClick}
      title={props.title}
      aria-label={props.etiquetaAccesible}
      aria-busy={props.ocupado || undefined}
    >
      {props.ocupado ? <LuLoaderCircle className="girando" aria-hidden /> : props.icono}
      {props.children}
    </button>
  );
}

export function Insignia({ grupo, valor }: { grupo: string; valor: string }) {
  const [texto, tono] = etiqueta(grupo, valor);
  return <span className={`insignia ${tono}`}>{texto}</span>;
}

export function Encabezado(props: {
  titulo: string;
  descripcion?: React.ReactNode;
  acciones?: React.ReactNode;
  volver?: React.ReactNode;
}) {
  return (
    <header className="encabezado">
      <div>
        {props.volver}
        <h1>{props.titulo}</h1>
        {props.descripcion ? <p className="tenue">{props.descripcion}</p> : null}
      </div>
      {props.acciones ? <div className="acciones">{props.acciones}</div> : null}
    </header>
  );
}

export function Tarjeta(props: {
  titulo?: React.ReactNode;
  acciones?: React.ReactNode;
  children?: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={`tarjeta ${props.className ?? ''}`}>
      {props.titulo || props.acciones ? (
        <div className="tarjeta-cabecera">
          <h2>{props.titulo}</h2>
          <div className="acciones">{props.acciones}</div>
        </div>
      ) : null}
      {props.children}
    </section>
  );
}

export function Vacio({ titulo, detalle }: { titulo: string; detalle?: string }) {
  return (
    <div className="vacio">
      <LuInbox size={28} aria-hidden />
      <strong>{titulo}</strong>
      {detalle ? <span className="tenue">{detalle}</span> : null}
    </div>
  );
}

export function Esqueleto({ lineas = 6 }: { lineas?: number }) {
  return (
    <div className="esqueleto" role="status" aria-label="Cargando">
      {Array.from({ length: lineas }, (_, i) => (
        <div key={i} />
      ))}
    </div>
  );
}

export function Aviso({
  tono = 'azul',
  children,
}: {
  tono?: 'azul' | 'amarillo' | 'rojo' | 'verde';
  children?: React.ReactNode;
}) {
  return (
    <div className={`aviso ${tono}`} role={tono === 'rojo' ? 'alert' : 'note'}>
      <LuCircleAlert aria-hidden />
      <div>{children}</div>
    </div>
  );
}

/** Estados de carga y error comunes. */
export function Cargado<T>({
  consulta,
  children,
  lineas,
}: {
  consulta: Consulta<T>;
  children: (datos: T) => React.ReactNode;
  lineas?: number;
}) {
  if (consulta.error) {
    return (
      <div className="vacio" role="alert">
        <LuCircleAlert size={28} aria-hidden />
        <strong>{consulta.error.message}</strong>
        {consulta.error.correlacionId ? (
          <span className="tenue">Referencia: {consulta.error.correlacionId}</span>
        ) : null}
        <Boton icono={<LuRefreshCw aria-hidden />} onClick={consulta.recargar}>
          Reintentar
        </Boton>
      </div>
    );
  }
  if (consulta.datos === undefined) return <Esqueleto lineas={lineas} />;
  return <div className={consulta.actualizando ? 'actualizando' : undefined}>{children(consulta.datos)}</div>;
}

export function Datos({ items }: { items: [string, React.ReactNode][] }) {
  return (
    <dl className="datos">
      {items.map(([k, v]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd>{v === null || v === undefined || v === '' ? '—' : v}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Cifras({
  items,
}: {
  items: { titulo: string; valor: React.ReactNode; ayuda?: string; tono?: string }[];
}) {
  return (
    <div className="cifras">
      {items.map((i) => (
        <div key={i.titulo} className={`cifra ${i.tono ?? ''}`} title={i.ayuda}>
          <span>{i.titulo}</span>
          <strong>{i.valor}</strong>
        </div>
      ))}
    </div>
  );
}

export function Pestanas({
  opciones,
  activa,
  alCambiar,
}: {
  opciones: [string, string][];
  activa: string;
  alCambiar: (id: string) => void;
}) {
  return (
    <div className="pestanas" role="tablist">
      {opciones.map(([id, texto]) => (
        <button key={id} role="tab" type="button" aria-selected={id === activa} onClick={() => alCambiar(id)}>
          {texto}
        </button>
      ))}
    </div>
  );
}
