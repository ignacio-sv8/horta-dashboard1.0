import type { Estado } from '../../../shared/tipos';
import { puede, type Contexto } from './contexto';

export function areaRestringida(ctx: Contexto): string | null {
  return ctx.actor.rol === 'JEFE_AREA' ? (ctx.actor.areaId ?? '__sin_area__') : null;
}

/**
 * Único punto de filtrado de datos por usuario. Todas las consultas, indicadores e informes
 * operan sobre esta vista, de modo que no pueden "olvidar" una restricción de área o permiso.
 */
export function vistaPara(ctx: Contexto, estado: Readonly<Estado>): Estado {
  const area = areaRestringida(ctx);
  const comprobantes = area ? estado.comprobantes.filter((c) => c.areaId === area) : estado.comprobantes;
  const trabajadores = area ? estado.trabajadores.filter((t) => t.areaId === area) : estado.trabajadores;
  const rendiciones = area
    ? estado.rendiciones.filter((r) => comprobantes.some((c) => c.rendicionId === r.id))
    : estado.rendiciones;
  const si = <T>(permitido: boolean, datos: T[]): T[] => (permitido && !area ? datos : []);
  const verAnticipos = puede(ctx, 'anticipos.ver') || puede(ctx, 'saldos.ver');
  return {
    meta: estado.meta,
    areas: area ? estado.areas.filter((a) => a.id === area) : estado.areas,
    trabajadores,
    eventos: estado.eventos,
    rendiciones,
    comprobantes,
    anticipos: si(verAnticipos, estado.anticipos),
    imputaciones: si(verAnticipos, estado.imputaciones),
    devoluciones: si(verAnticipos, estado.devoluciones),
    reembolsos: si(puede(ctx, 'reembolsos.ver') || puede(ctx, 'saldos.ver'), estado.reembolsos),
    periodos: si(puede(ctx, 'periodos.ver'), estado.periodos),
    incidencias: si(puede(ctx, 'incidencias.ver'), estado.incidencias),
    notificaciones: si(puede(ctx, 'notificaciones.ver'), estado.notificaciones),
    auditoria: si(puede(ctx, 'auditoria.ver'), estado.auditoria),
    idempotencia: [],
  };
}
