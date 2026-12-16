import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { api, ErrorApi } from './api';

let revision = 0;
const oyentes = new Set<() => void>();
/** Tras una operación, todas las consultas visibles se vuelven a pedir. */
export function invalidar(): void {
  revision++;
  oyentes.forEach((f) => f());
}
const suscribir = (f: () => void) => {
  oyentes.add(f);
  return () => {
    oyentes.delete(f);
  };
};

export interface Consulta<T> {
  datos: T | undefined;
  error: ErrorApi | null;
  cargando: boolean;
  actualizando: boolean;
  recargar: () => void;
}

export function useConsulta<T = any>(ruta: string | null): Consulta<T> {
  const global = useSyncExternalStore(suscribir, () => revision);
  const [local, setLocal] = useState(0);
  const [estado, setEstado] = useState<{
    ruta: string | null;
    datos?: T;
    error: ErrorApi | null;
    listo: string;
  }>({
    ruta: null,
    error: null,
    listo: '',
  });
  const marca = `${ruta}#${global}#${local}`;
  useEffect(() => {
    if (!ruta) return;
    let vigente = true;
    api<T>(ruta)
      .then((datos) => vigente && setEstado({ ruta, datos, error: null, listo: marca }))
      .catch((error: ErrorApi) => vigente && setEstado({ ruta, error, listo: marca }));
    return () => {
      vigente = false;
    };
  }, [marca]);
  // Al cambiar filtros se conservan los datos anteriores; al cambiar de recurso, no.
  const mismoRecurso =
    estado.ruta !== null && ruta !== null && estado.ruta.split('?')[0] === ruta.split('?')[0];
  const datos = mismoRecurso ? estado.datos : undefined;
  const pendiente = ruta !== null && estado.listo !== marca;
  return {
    datos,
    error: pendiente ? null : estado.error,
    cargando: pendiente && datos === undefined,
    actualizando: pendiente && datos !== undefined,
    recargar: useCallback(() => setLocal((n) => n + 1), []),
  };
}

export const guardado = {
  leer(clave: string, sesion = false): string | null {
    try {
      return (sesion ? sessionStorage : localStorage).getItem(clave);
    } catch {
      return null;
    }
  },
  escribir(clave: string, valor: string, sesion = false): void {
    try {
      (sesion ? sessionStorage : localStorage).setItem(clave, valor);
    } catch {
      /* preferencia no persistida */
    }
  },
};
