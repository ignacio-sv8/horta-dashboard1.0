import { createContext, useContext } from 'react';
import type { Permiso, Rol } from '../../../shared/permisos';

export interface Sesion {
  usuario: {
    id: string;
    usuario: string;
    nombre: string;
    rol: Rol;
    permisos: Permiso[];
    debeCambiarClave: boolean;
  };
  csrf: string;
  modo: 'demo' | 'postgres';
  capacidades: { escritura: boolean; finanzas: boolean };
}

export interface Catalogos {
  areas: { id: string; nombre: string; activa: boolean }[];
  eventos: { id: string; nombre: string; abierto: boolean }[];
  trabajadores: { id: string; nombre: string; estado: string; areaId: string }[];
  categorias: string[];
  anios: string[];
  hoy: string;
}

export const ContextoSesion = createContext<{ sesion: Sesion; catalogos: Catalogos; salir: () => void }>(
  null as never,
);

export function useSesion() {
  const c = useContext(ContextoSesion);
  const permisos = c.sesion.usuario.permisos;
  return {
    ...c,
    puede: (p: Permiso) => permisos.includes(p),
    /** Permiso de escritura Y sistema habilitado para escribir. */
    puedeOperar: (p: Permiso) => permisos.includes(p) && c.sesion.capacidades.escritura,
  };
}
