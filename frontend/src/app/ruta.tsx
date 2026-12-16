import { useMemo, useSyncExternalStore } from 'react';

const oyentes = new Set<() => void>();
const avisar = () => oyentes.forEach((f) => f());
window.addEventListener('popstate', avisar);

const suscribir = (f: () => void) => {
  oyentes.add(f);
  return () => {
    oyentes.delete(f);
  };
};

export function navegar(
  url: string,
  opciones: { reemplazar?: boolean; conservarPosicion?: boolean } = {},
): void {
  if (opciones.reemplazar) history.replaceState(null, '', url);
  else history.pushState(null, '', url);
  if (!opciones.conservarPosicion) window.scrollTo(0, 0);
  avisar();
}

export function useRuta(): { camino: string; consulta: URLSearchParams; busqueda: string } {
  const url = useSyncExternalStore(suscribir, () => location.pathname + location.search);
  return useMemo(() => {
    const u = new URL(url, location.origin);
    return { camino: u.pathname, consulta: u.searchParams, busqueda: u.search };
  }, [url]);
}

/** Compara un patrón como "/eventos/:id" con la ruta actual. */
export function coincide(patron: string, camino: string): Record<string, string> | null {
  const a = patron.split('/');
  const b = camino.replace(/\/$/, '').split('/');
  if (patron === '/') return camino === '/' ? {} : null;
  if (a.length !== b.length) return null;
  const params: Record<string, string> = {};
  for (let i = 0; i < a.length; i++) {
    if (a[i]!.startsWith(':')) params[a[i]!.slice(1)] = decodeURIComponent(b[i]!);
    else if (a[i] !== b[i]) return null;
  }
  return params;
}

export function conParametros(base: string, params: Record<string, string | undefined | null>): string {
  const q = new URLSearchParams(Object.entries(params).filter(([, v]) => v) as [string, string][]).toString();
  return q ? `${base}?${q}` : base;
}

export function Enlace(props: {
  a: string;
  children?: React.ReactNode;
  className?: string;
  title?: string;
  actual?: boolean;
  alNavegar?: () => void;
}) {
  return (
    <a
      href={props.a}
      className={props.className}
      title={props.title}
      aria-current={props.actual ? 'page' : undefined}
      onClick={(e: any) => {
        e.stopPropagation();
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
        e.preventDefault();
        navegar(props.a);
        props.alNavegar?.();
      }}
    >
      {props.children}
    </a>
  );
}
