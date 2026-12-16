import type { Permiso, Rol } from '../../../shared/permisos';
import { ErrorApp } from '../errores';

export interface Actor {
  id: string;
  nombre: string;
  rol: Rol | 'SISTEMA';
  areaId: string | null;
  permisos: readonly Permiso[];
}

export interface Contexto {
  actor: Actor;
  ahora: Date;
  correlacionId: string;
}

export const puede = (ctx: Contexto, permiso: Permiso): boolean => ctx.actor.permisos.includes(permiso);

/** Segunda barrera de autorización (la primera está en el enrutador). */
export function exigir(ctx: Contexto, permiso: Permiso): void {
  if (!puede(ctx, permiso)) throw new ErrorApp('SIN_PERMISO', 'No tiene permiso para realizar esta acción.');
}
