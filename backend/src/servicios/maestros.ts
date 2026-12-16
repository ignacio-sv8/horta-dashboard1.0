/**
 * Maestros (trabajadores, áreas, eventos). En DEMO reproduce las reglas de
 * horta_demo.admin_maestros_21 (motivo de 8 a 500, nombres, códigos, transiciones y
 * bloqueos por pendientes). En PostgreSQL el dashboard NO la invoca: es de solo lectura.
 */
import type { Area, Estado, EstadoTrabajador, Evento, Trabajador } from '../../../shared/tipos';
import { ErrorApp, noEncontrado, regla } from '../errores';
import { areaRestringida } from './alcance';
import { auditar, siguienteId } from './auditoria';
import { buscar, exigirMotivo, exigirVersion } from './comun';
import { exigir, type Contexto } from './contexto';
import { encolar } from './notificaciones';

const TRANSICIONES: Record<EstadoTrabajador, EstadoTrabajador[]> = {
  PENDIENTE: ['AUTORIZADO', 'RECHAZADO'],
  AUTORIZADO: ['INACTIVO'],
  INACTIVO: ['AUTORIZADO'],
  RECHAZADO: ['AUTORIZADO'],
};

const normalizar = (s: string): string => s.trim().replace(/\s+/g, ' ');
/** Misma comparación que horta_demo.normalizar_lote_15: sin mayúsculas, tildes ni puntuación final. */
export const clave = (s: string): string =>
  normalizar(s)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/^[¿¡]+|[.!?]+$/g, '')
    .trim();

/** Formas cortas con que el bot reconoce un evento abierto. */
const alias = (nombre: string): string[] => {
  const n = clave(nombre);
  const sinMarca = n.replace(/^rallymobil +/, '');
  return [n, sinMarca, n.replace(/ +20\d{2}$/, ''), sinMarca.replace(/ +20\d{2}$/, '')];
};

function exigirMotivoMaestro(motivo: string): string {
  const m = exigirMotivo(motivo);
  if (m.length < 8) throw new ErrorApp('VALIDACION', 'El motivo debe tener al menos 8 caracteres.');
  return m;
}

function exigirNombre(valor: string, minimo = 3): string {
  const nombre = valor.trim();
  if (nombre.length < minimo || nombre.length > 100 || /\p{Cc}/u.test(nombre)) {
    throw new ErrorApp(
      'VALIDACION',
      `El nombre debe tener entre ${minimo} y 100 caracteres, sin saltos de línea.`,
    );
  }
  return nombre;
}

/** Comprobantes aún en curso: sin registrar y no descartados como duplicado. */
const enCurso = (estado: Estado, filtro: (c: Estado['comprobantes'][number]) => boolean): number =>
  estado.comprobantes.filter((c) => filtro(c) && c.estadoTecnico !== 'REGISTRADO' && c.duplicado !== 'FUERTE')
    .length;

function exigirSinPendientes(estado: Estado, trabajadorId: string): void {
  const n = enCurso(estado, (c) => c.trabajadorId === trabajadorId);
  if (n)
    throw regla(
      `El trabajador tiene ${n} comprobante(s) en curso. Deben registrarse o descartarse antes del cambio.`,
    );
}

function trabajadorVisible(estado: Estado, ctx: Contexto, id: string): Trabajador {
  const t = estado.trabajadores.find((x) => x.id === id);
  const area = areaRestringida(ctx);
  if (!t || (area && t.areaId !== area)) throw noEncontrado('El trabajador');
  return t;
}

export function cambiarEstadoTrabajador(
  estado: Estado,
  ctx: Contexto,
  id: string,
  d: { estado: EstadoTrabajador; motivo: string; versionEsperada: number },
): Trabajador {
  exigir(ctx, 'trabajadores.gestionar');
  const t = trabajadorVisible(estado, ctx, id);
  exigirVersion(t.version, d.versionEsperada);
  const motivo = exigirMotivoMaestro(d.motivo);
  if (!TRANSICIONES[t.estado].includes(d.estado)) {
    throw regla(`No se permite pasar de ${t.estado} a ${d.estado}.`);
  }
  if (d.estado === 'AUTORIZADO' && !buscar(estado.areas, t.areaId, 'El área').activa) {
    throw regla('El área del trabajador está inactiva. Actívela o cambie al trabajador de área.');
  }
  const anterior = t.estado;
  t.estado = d.estado;
  t.version++;
  auditar(estado, ctx, {
    accion: 'ESTADO_TRABAJADOR',
    entidad: 'trabajador',
    entidadId: t.id,
    anterior: { estado: anterior },
    nuevo: { estado: t.estado },
    motivo,
  });
  if (anterior === 'PENDIENTE' || anterior === 'RECHAZADO') {
    encolar(estado, ctx, {
      tipo: d.estado === 'AUTORIZADO' ? 'INSCRIPCION_AUTORIZADA' : 'INSCRIPCION_RECHAZADA',
      trabajadorId: t.id,
      entidad: 'trabajador',
      entidadId: t.id,
      ocurrencia: t.version,
    });
  }
  return t;
}

export function cambiarArea(
  estado: Estado,
  ctx: Contexto,
  id: string,
  d: { areaId: string; motivo: string; versionEsperada: number },
): Trabajador {
  exigir(ctx, 'trabajadores.gestionar');
  const t = trabajadorVisible(estado, ctx, id);
  exigirVersion(t.version, d.versionEsperada);
  const motivo = exigirMotivoMaestro(d.motivo);
  const area = buscar(estado.areas, d.areaId, 'El área');
  if (!area.activa) throw regla('El área de destino está inactiva.');
  if (area.id === t.areaId) throw regla('El trabajador ya pertenece a esa área.');
  exigirSinPendientes(estado, t.id);
  const anterior = t.areaId;
  t.areaId = area.id;
  t.version++;
  auditar(estado, ctx, {
    accion: 'CAMBIAR_AREA',
    entidad: 'trabajador',
    entidadId: t.id,
    anterior: { areaId: anterior },
    nuevo: { areaId: area.id },
    motivo,
  });
  return t;
}

export function corregirNombre(
  estado: Estado,
  ctx: Contexto,
  id: string,
  d: { nombre: string; motivo: string; versionEsperada: number },
): Trabajador {
  exigir(ctx, 'trabajadores.gestionar');
  const t = trabajadorVisible(estado, ctx, id);
  exigirVersion(t.version, d.versionEsperada);
  const motivo = exigirMotivoMaestro(d.motivo);
  const nombre = exigirNombre(d.nombre, 5);
  if (nombre === t.nombre) throw regla('El nombre no cambia.');
  exigirSinPendientes(estado, t.id);
  const anterior = t.nombre;
  t.nombre = nombre;
  t.version++;
  auditar(estado, ctx, {
    accion: 'CORREGIR_NOMBRE',
    entidad: 'trabajador',
    entidadId: t.id,
    anterior: { nombre: anterior },
    nuevo: { nombre },
    motivo,
  });
  return t;
}

export function crearArea(estado: Estado, ctx: Contexto, d: { nombre: string; motivo: string }): Area {
  exigir(ctx, 'areas.gestionar');
  const motivo = exigirMotivoMaestro(d.motivo);
  const nombre = exigirNombre(d.nombre);
  if (estado.areas.some((a) => clave(a.nombre) === clave(nombre))) {
    throw new ErrorApp('DUPLICADO', 'Ya existe un área con ese nombre.');
  }
  const area: Area = { id: siguienteId(estado, 'ARE', 3), nombre, activa: false, version: 1 };
  estado.areas.push(area);
  auditar(estado, ctx, { accion: 'CREAR_AREA', entidad: 'area', entidadId: area.id, nuevo: area, motivo });
  return area;
}

export function cambiarEstadoArea(
  estado: Estado,
  ctx: Contexto,
  id: string,
  d: { activa: boolean; motivo: string; versionEsperada: number },
): Area {
  exigir(ctx, 'areas.gestionar');
  const area = buscar(estado.areas, id, 'El área');
  exigirVersion(area.version, d.versionEsperada);
  const motivo = exigirMotivoMaestro(d.motivo);
  if (area.activa === d.activa) throw regla('El área ya está en ese estado.');
  if (!d.activa) {
    const autorizados = estado.trabajadores.filter(
      (t) => t.areaId === id && t.estado === 'AUTORIZADO',
    ).length;
    if (autorizados) {
      throw regla(
        `El área tiene ${autorizados} trabajador(es) autorizado(s). Reasígnelos o suspéndalos primero.`,
      );
    }
  }
  area.activa = d.activa;
  area.version++;
  auditar(estado, ctx, {
    accion: 'ESTADO_AREA',
    entidad: 'area',
    entidadId: area.id,
    anterior: { activa: !d.activa },
    nuevo: { activa: d.activa },
    motivo,
  });
  return area;
}

function exigirFechas(inicio: string | null, termino: string | null): void {
  if ((inicio === null) !== (termino === null))
    throw regla('Indique fecha de inicio y de término, o ninguna.');
  if (inicio && termino && inicio > termino)
    throw regla('La fecha de término no puede ser anterior al inicio.');
}

export function crearEvento(
  estado: Estado,
  ctx: Contexto,
  d: {
    codigo: string;
    nombre: string;
    fechaInicio: string | null;
    fechaTermino: string | null;
    motivo: string;
  },
): Evento {
  exigir(ctx, 'eventos.gestionar');
  const motivo = exigirMotivoMaestro(d.motivo);
  const codigo = d.codigo.trim().toUpperCase();
  if (!/^[A-Z0-9][A-Z0-9_-]{2,39}$/.test(codigo)) {
    throw new ErrorApp(
      'VALIDACION',
      'El código usa de 3 a 40 letras sin tilde, números, guion o guion bajo.',
    );
  }
  const nombre = exigirNombre(d.nombre);
  if (estado.eventos.some((e) => e.codigo.toUpperCase() === codigo || clave(e.nombre) === clave(nombre))) {
    throw new ErrorApp('DUPLICADO', 'Ya existe un evento con ese código o nombre.');
  }
  exigirFechas(d.fechaInicio, d.fechaTermino);
  const evento: Evento = {
    id: siguienteId(estado, 'EVE', 3),
    codigo,
    nombre,
    fechaInicio: d.fechaInicio,
    fechaTermino: d.fechaTermino,
    abierto: false,
    version: 1,
  };
  estado.eventos.push(evento);
  auditar(estado, ctx, {
    accion: 'CREAR_EVENTO',
    entidad: 'evento',
    entidadId: evento.id,
    nuevo: evento,
    motivo,
  });
  return evento;
}

export function cambiarEstadoEvento(
  estado: Estado,
  ctx: Contexto,
  id: string,
  d: { abierto: boolean; motivo: string; versionEsperada: number },
): Evento {
  exigir(ctx, 'eventos.gestionar');
  const e = buscar(estado.eventos, id, 'El evento');
  exigirVersion(e.version, d.versionEsperada);
  const motivo = exigirMotivoMaestro(d.motivo);
  if (e.abierto === d.abierto) throw regla('El evento ya está en ese estado.');
  if (d.abierto) {
    const mios = alias(e.nombre);
    const choque = estado.eventos.find(
      (o) => o.id !== id && o.abierto && alias(o.nombre).some((a) => mios.includes(a)),
    );
    if (choque)
      throw regla(
        `El nombre se confunde con el evento abierto «${choque.nombre}». Ciérrelo antes de abrir este.`,
      );
  } else {
    const pendientes = enCurso(estado, (c) => c.eventoId === id);
    if (pendientes)
      throw regla(`No se puede cerrar: hay ${pendientes} comprobante(s) sin completar su registro.`);
  }
  e.abierto = d.abierto;
  e.version++;
  auditar(estado, ctx, {
    accion: 'ESTADO_EVENTO',
    entidad: 'evento',
    entidadId: e.id,
    anterior: { abierto: !d.abierto },
    nuevo: { abierto: d.abierto },
    motivo,
  });
  return e;
}

export function cambiarFechasEvento(
  estado: Estado,
  ctx: Contexto,
  id: string,
  d: { fechaInicio: string | null; fechaTermino: string | null; motivo: string; versionEsperada: number },
): Evento {
  exigir(ctx, 'eventos.gestionar');
  const e = buscar(estado.eventos, id, 'El evento');
  exigirVersion(e.version, d.versionEsperada);
  const motivo = exigirMotivoMaestro(d.motivo);
  exigirFechas(d.fechaInicio, d.fechaTermino);
  const pendientes = enCurso(estado, (c) => c.eventoId === id);
  if (pendientes)
    throw regla(
      `No se pueden cambiar las fechas: hay ${pendientes} comprobante(s) sin completar su registro.`,
    );
  const anterior = { fechaInicio: e.fechaInicio, fechaTermino: e.fechaTermino };
  e.fechaInicio = d.fechaInicio;
  e.fechaTermino = d.fechaTermino;
  e.version++;
  auditar(estado, ctx, {
    accion: 'FECHAS_EVENTO',
    entidad: 'evento',
    entidadId: e.id,
    anterior,
    nuevo: { fechaInicio: e.fechaInicio, fechaTermino: e.fechaTermino },
    motivo,
  });
  return e;
}
