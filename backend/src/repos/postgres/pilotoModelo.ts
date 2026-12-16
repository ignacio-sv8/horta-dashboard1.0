import { createHash } from 'node:crypto';
import type { Comprobante, EntradaAuditoria, Estado } from '../../../../shared/tipos';
import { ErrorApp } from '../../errores';
import { estable, HASH_INICIAL, sellar, verificarCadena } from '../../servicios/auditoria';

/** Base de prueba congelada: cualquier cambio externo invalida la instantánea. */
export interface InstantaneaPiloto { huella: string; estado: Estado }
export function huellaFuente(fuente: Estado): string {
  const { meta: _meta, ...datos } = fuente;
  return createHash('sha256').update(estable(Object.fromEntries(Object.entries(datos).map(([k, v]) => [k, [...v].sort((a, b) => String((a as {id?:string}).id ?? '').localeCompare(String((b as {id?:string}).id ?? '')))])))).digest('hex');
}
export function abrirEstado(fuente: Estado, guardado: InstantaneaPiloto | null): Estado {
  if (!guardado) return structuredClone(fuente);
  if (guardado.estado?.meta?.modo !== 'postgres' || guardado.estado.meta.formato !== 1 || !verificarCadena(guardado.estado.auditoria).integra)
    throw new ErrorApp('SERVICIO_NO_DISPONIBLE', 'El registro del piloto requiere revisión de integridad.');
  if (guardado.huella !== huellaFuente(fuente))
    throw new ErrorApp('CONFLICTO_VERSION', 'La copia PostgreSQL cambió fuera del dashboard. No se aplicarán movimientos hasta conciliarla.');
  return structuredClone(guardado.estado);
}
const acciones = new Set(['CREAR_AREA','ESTADO_AREA','CREAR_EVENTO','ESTADO_EVENTO','FECHAS_EVENTO','ESTADO_TRABAJADOR','CAMBIAR_AREA','CORREGIR_NOMBRE']);
export function comandoMaestro(a: EntradaAuditoria): { accion: string; datos: Record<string,unknown>; motivo: string } | null {
  if (!acciones.has(a.accion) || a.resultado !== 'OK') return null;
  const antes = (a.anterior ?? {}) as Record<string,unknown>;
  const nuevo = (a.nuevo ?? {}) as Record<string,unknown>;
  const id = a.entidadId;
  let datos: Record<string,unknown>;
  switch (a.accion) {
    case 'CREAR_AREA': datos = {nombre:nuevo.nombre}; break;
    case 'ESTADO_AREA': datos = {id,activo:nuevo.activa,esperado:antes.activa}; break;
    case 'CREAR_EVENTO': datos = {codigo:nuevo.codigo,nombre:nuevo.nombre,fecha_inicio:nuevo.fechaInicio,fecha_fin:nuevo.fechaTermino}; break;
    case 'ESTADO_EVENTO': datos = {id,abierto:nuevo.abierto,esperado:antes.abierto}; break;
    case 'FECHAS_EVENTO': datos = {id,fecha_inicio:nuevo.fechaInicio,fecha_fin:nuevo.fechaTermino,esperado_inicio:antes.fechaInicio,esperado_fin:antes.fechaTermino}; break;
    case 'ESTADO_TRABAJADOR': datos = {id,estado:nuevo.estado,esperado:antes.estado}; break;
    case 'CAMBIAR_AREA': datos = {id,area_id:nuevo.areaId,esperado_area_id:antes.areaId}; break;
    case 'CORREGIR_NOMBRE': datos = {id,nombre:nuevo.nombre,esperado:antes.nombre}; break;
    default: throw new Error('Acción no soportada');
  }
  if (Object.values(datos).some(x => x === undefined) || !a.motivo) throw new ErrorApp('VALIDACION','Contrato administrativo incompleto.');
  return {accion:a.accion,datos,motivo:a.motivo};
}
/** Sólo las entradas nuevas pueden cambiar por la traducción ID temporal -> ID de PostgreSQL. */
export function traducirCreacion<T>(estado: Estado, resultado: T, auditDesde: number, idemDesde: number, temporal: string, real: string): T {
  const remap = (x: unknown): unknown => {
    if (typeof x === 'string') return x === temporal ? real : x;
    if (Array.isArray(x)) return x.map(remap);
    if (x && typeof x === 'object') return Object.fromEntries(Object.entries(x).map(([k,v])=>[k,remap(v)]));
    return x;
  };
  for (const entidad of [...estado.areas,...estado.eventos]) if (entidad.id === temporal) entidad.id = real;
  for (let i = idemDesde; i < estado.idempotencia.length; i++) estado.idempotencia[i]!.respuesta = remap(estado.idempotencia[i]!.respuesta);
  let previo = estado.auditoria[auditDesde-1]?.hash ?? HASH_INICIAL;
  for (let i = auditDesde; i < estado.auditoria.length; i++) {
    const {id,hash:_hash,hashPrevio:_previo,...e} = estado.auditoria[i]!;
    const nueva = sellar(remap(e) as typeof e,id,previo);
    estado.auditoria[i] = nueva; previo = nueva.hash;
  }
  return remap(resultado) as T;
}
function finanzasDe(c: Comprobante) {
  return { estadoFinanciero:c.estadoFinanciero, aclaracionSolicitada:c.aclaracionSolicitada,
    fechaAprobacion:c.fechaAprobacion, periodoContable:c.periodoContable, historialFinanciero:c.historialFinanciero,
    comentarios:c.comentarios,version:c.version };
}
/** Sólo se llama tras una acción de maestro confirmada en SQL, con las tablas fuente bloqueadas. */
export function refrescarFuente(estado: Estado, fuente: Estado): Estado {
  const versiones = <T extends {id:string;version:number}>(nuevos:T[], antiguos:T[]) => nuevos.map(n=>({...n,version:antiguos.find(a=>a.id===n.id)?.version??n.version}));
  const anteriores = new Map(estado.comprobantes.map(c=>[c.id,c]));
  if (fuente.comprobantes.length!==anteriores.size || fuente.comprobantes.some(c=>!anteriores.has(c.id)))
    throw new ErrorApp('CONFLICTO_VERSION','Los comprobantes cambiaron durante la operación administrativa.');
  for (const c of fuente.comprobantes) {
    const a = anteriores.get(c.id)!;
    if (a.monto!==c.monto || a.trabajadorId!==c.trabajadorId || a.eventoId!==c.eventoId || a.origenFondos!==c.origenFondos || a.estadoTecnico!==c.estadoTecnico || a.driveUrl!==c.driveUrl)
      throw new ErrorApp('CONFLICTO_VERSION','La identidad financiera de un comprobante cambió.');
  }
  return {...estado,areas:versiones(fuente.areas,estado.areas),trabajadores:versiones(fuente.trabajadores,estado.trabajadores),eventos:versiones(fuente.eventos,estado.eventos),rendiciones:fuente.rendiciones,
    comprobantes:fuente.comprobantes.map(c=>({...c,...finanzasDe(anteriores.get(c.id)!)}))};
}
