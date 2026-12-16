import type { Estado, Incidencia } from '../../../shared/tipos';
import { ErrorApp, regla } from '../errores';
import { auditar } from './auditoria';
import { buscar, exigirMotivo, exigirVersion } from './comun';
import { exigir, type Contexto } from './contexto';

export type AccionIncidencia = 'ASIGNARME' | 'COMENTAR' | 'RESOLVER';

export function gestionarIncidencia(
  estado: Estado,
  ctx: Contexto,
  id: string,
  d: { accion: AccionIncidencia; texto?: string; versionEsperada: number },
): Incidencia {
  exigir(ctx, 'incidencias.gestionar');
  const i = buscar(estado.incidencias, id, 'La incidencia');
  exigirVersion(i.version, d.versionEsperada);
  if (i.estado === 'RESUELTA') throw regla('La incidencia ya está resuelta.');
  const fecha = ctx.ahora.toISOString();
  const anterior = { estado: i.estado, responsable: i.responsable };
  let texto: string | null = null;
  if (d.accion === 'ASIGNARME') {
    i.responsable = ctx.actor.nombre;
    i.estado = 'EN_GESTION';
  } else if (d.accion === 'COMENTAR') {
    texto = d.texto?.trim() || null;
    if (!texto) throw new ErrorApp('VALIDACION', 'El comentario está vacío.');
    i.observaciones.push({ fecha, usuario: ctx.actor.nombre, texto });
  } else {
    texto = exigirMotivo(d.texto);
    i.estado = 'RESUELTA';
    i.responsable = ctx.actor.nombre;
    i.observaciones.push({ fecha, usuario: ctx.actor.nombre, texto: `Resuelta: ${texto}` });
  }
  i.version++;
  auditar(estado, ctx, {
    accion: `${d.accion}_INCIDENCIA`,
    entidad: 'incidencia',
    entidadId: i.id,
    anterior,
    nuevo: { estado: i.estado, responsable: i.responsable },
    motivo: texto,
  });
  return i;
}
