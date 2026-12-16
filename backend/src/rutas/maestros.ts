import { z } from 'zod';
import { enmascararTelefono } from '../../../shared/formato';
import { ESTADOS_TRABAJADOR } from '../../../shared/tipos';
import { noEncontrado } from '../errores';
import { definir, type Ruta } from '../http/nucleo';
import { entradaDe } from '../servicios/auditoria';
import { hoy } from '../servicios/comun';
import { puede } from '../servicios/contexto';
import { esquemaFiltros, fechaIso, gastoCumple } from '../servicios/filtros';
import { esquemaLista, paginar } from '../servicios/listas';
import * as svc from '../servicios/maestros';
import {
  filasAnticipos,
  filasComprobantes,
  filasReembolsos,
  filasTrabajadores,
} from '../servicios/presentacion';
import { calcularSaldos } from '../servicios/saldos';
import type { Estado } from '../../../shared/tipos';
import { identificador, leer, motivoMaestro, operar, resumen, textoCorto, version } from './comun';

const fechaOpcional = z.preprocess((v) => (v === '' ? null : v), fechaIso.nullable());

function resumenGastos(vista: Estado, filtro: (c: Estado['comprobantes'][number]) => boolean) {
  const l = vista.comprobantes.filter((c) => filtro(c) && c.estadoTecnico === 'REGISTRADO');
  const s = (...e: string[]) =>
    l.filter((c) => e.includes(c.estadoFinanciero)).reduce((t, c) => t + (c.monto ?? 0), 0);
  return {
    registrado: l.reduce((t, c) => t + (c.monto ?? 0), 0),
    aprobado: s('APROBADO'),
    pendiente: s('PENDIENTE', 'EN_REVISION'),
    observado: s('OBSERVADO'),
    rechazado: s('RECHAZADO'),
  };
}

function filasAreas(vista: Estado) {
  return vista.areas.map((a) => {
    const t = vista.trabajadores.filter((x) => x.areaId === a.id);
    return {
      id: a.id,
      nombre: a.nombre,
      activa: a.activa,
      trabajadores: t.length,
      autorizados: t.filter((x) => x.estado === 'AUTORIZADO').length,
      solicitudes: t.filter((x) => x.estado === 'PENDIENTE').length,
      ...resumenGastos(vista, (c) => c.areaId === a.id),
      version: a.version,
    };
  });
}

function filasEventos(vista: Estado) {
  return vista.eventos.map((e) => {
    const gastos = vista.comprobantes.filter((c) => c.eventoId === e.id);
    const ids = new Set(gastos.map((c) => c.id));
    return {
      id: e.id,
      codigo: e.codigo,
      nombre: e.nombre,
      fechaInicio: e.fechaInicio,
      fechaTermino: e.fechaTermino,
      abierto: e.abierto,
      trabajadores: new Set([
        ...gastos.map((c) => c.trabajadorId),
        ...vista.anticipos.filter((a) => a.eventoId === e.id).map((a) => a.trabajadorId),
      ]).size,
      comprobantes: gastos.length,
      conIncidencias: new Set(
        vista.incidencias
          .filter((i) => i.estado !== 'RESUELTA' && i.comprobanteId && ids.has(i.comprobanteId))
          .map((i) => i.comprobanteId),
      ).size,
      sinRegistrar: gastos.filter((c) => c.estadoTecnico !== 'REGISTRADO').length,
      anticipos: vista.anticipos
        .filter((a) => a.eventoId === e.id && a.estado !== 'ANULADO')
        .reduce((s, a) => s + a.monto, 0),
      reembolsos: vista.reembolsos
        .filter((r) => ids.has(r.comprobanteId) && r.estado !== 'ANULADO' && r.estado !== 'RECHAZADO')
        .reduce((s, r) => s + r.monto, 0),
      ...resumenGastos(vista, (c) => c.eventoId === e.id),
      version: e.version,
    };
  });
}

export const rutasMaestros: Ruta[] = [
  definir({
    metodo: 'GET',
    ruta: '/trabajadores',
    etiqueta: 'Trabajadores',
    resumen: 'Listado de trabajadores',
    permiso: 'trabajadores.ver',
    consulta: esquemaLista.extend({
      estado: z.enum(ESTADOS_TRABAJADOR).optional(),
      areaId: z.string().max(60).optional(),
    }),
    manejar: async (p) => {
      const { completo, vista } = await leer(p);
      const q = p.consulta;
      const filas = filasTrabajadores(vista, completo).filter(
        (t) => (!q.estado || t.estado === q.estado) && (!q.areaId || t.areaId === q.areaId),
      );
      return {
        json: paginar(
          filas,
          { ...q, dir: q.orden ? q.dir : 'asc' },
          { buscarEn: ['nombre', 'area', 'id'], ordenPorDefecto: 'nombre' },
        ),
      };
    },
  }),
  definir({
    metodo: 'GET',
    ruta: '/trabajadores/:id',
    etiqueta: 'Trabajadores',
    resumen: 'Ficha del trabajador: rendiciones, anticipos, reembolsos, saldo e historial',
    permiso: 'trabajadores.ver',
    manejar: async (p) => {
      const { completo, vista } = await leer(p);
      const t = filasTrabajadores(vista, completo).find((x) => x.id === p.params.id);
      if (!t) throw noEncontrado('El trabajador');
      return {
        json: {
          trabajador: t,
          comprobantes: filasComprobantes(vista, completo, hoy(p.ctx))
            .filter((c) => c.trabajadorId === t.id)
            .sort((a, b) => b.fechaOrden.localeCompare(a.fechaOrden)),
          anticipos: puede(p.ctx, 'anticipos.ver')
            ? filasAnticipos(vista, completo).filter((a) => a.trabajadorId === t.id)
            : null,
          reembolsos: puede(p.ctx, 'reembolsos.ver')
            ? filasReembolsos(vista, completo).filter((r) => r.trabajadorId === t.id)
            : null,
          saldo: puede(p.ctx, 'saldos.ver')
            ? (calcularSaldos(vista, completo).find((s) => s.id === t.id) ?? null)
            : null,
          historial:
            puede(p.ctx, 'trabajadores.gestionar') || puede(p.ctx, 'auditoria.ver')
              ? completo.auditoria.filter((a) => a.entidad === 'trabajador' && a.entidadId === t.id).reverse()
              : null,
        },
      };
    },
  }),
  definir({
    metodo: 'POST',
    ruta: '/trabajadores/:id/telefono',
    etiqueta: 'Trabajadores',
    resumen: 'Ver el teléfono completo (queda auditado)',
    permiso: 'telefono.ver',
    manejar: async (p) => {
      const { vista } = await leer(p);
      const t = vista.trabajadores.find((x) => x.id === p.params.id);
      if (!t) throw noEncontrado('El trabajador');
      await p.app.almacen.registrarAuditoria(
        entradaDe(p.ctx, { accion: 'VER_TELEFONO', entidad: 'trabajador', entidadId: t.id }),
      );
      return { json: { telefono: t.telefono, enmascarado: enmascararTelefono(t.telefono) } };
    },
  }),
  definir({
    metodo: 'POST',
    ruta: '/trabajadores/:id/estado',
    etiqueta: 'Trabajadores',
    resumen: 'Autorizar, rechazar, suspender o reactivar',
    permiso: 'trabajadores.gestionar',
    escritura: true,
    idempotente: true,
    cuerpo: z
      .object({ estado: z.enum(ESTADOS_TRABAJADOR), motivo: motivoMaestro, versionEsperada: version })
      .strict(),
    manejar: (p) => operar(p, (e) => resumen(svc.cambiarEstadoTrabajador(e, p.ctx, p.params.id!, p.cuerpo))),
  }),
  definir({
    metodo: 'POST',
    ruta: '/trabajadores/:id/area',
    etiqueta: 'Trabajadores',
    resumen: 'Cambiar área',
    permiso: 'trabajadores.gestionar',
    escritura: true,
    idempotente: true,
    cuerpo: z.object({ areaId: identificador, motivo: motivoMaestro, versionEsperada: version }).strict(),
    manejar: (p) => operar(p, (e) => resumen(svc.cambiarArea(e, p.ctx, p.params.id!, p.cuerpo))),
  }),
  definir({
    metodo: 'POST',
    ruta: '/trabajadores/:id/nombre',
    etiqueta: 'Trabajadores',
    resumen: 'Corregir nombre',
    permiso: 'trabajadores.gestionar',
    escritura: true,
    idempotente: true,
    cuerpo: z.object({ nombre: textoCorto, motivo: motivoMaestro, versionEsperada: version }).strict(),
    manejar: (p) => operar(p, (e) => resumen(svc.corregirNombre(e, p.ctx, p.params.id!, p.cuerpo))),
  }),
  definir({
    metodo: 'GET',
    ruta: '/areas',
    etiqueta: 'Áreas',
    resumen: 'Listado de áreas con sus indicadores',
    permiso: 'areas.ver',
    consulta: esquemaLista,
    manejar: async (p) => {
      const { vista } = await leer(p);
      return {
        json: paginar(
          filasAreas(vista),
          { ...p.consulta, dir: p.consulta.orden ? p.consulta.dir : 'asc' },
          { buscarEn: ['nombre'], ordenPorDefecto: 'nombre' },
        ),
      };
    },
  }),
  definir({
    metodo: 'POST',
    ruta: '/areas',
    etiqueta: 'Áreas',
    resumen: 'Crear área (nace inactiva)',
    permiso: 'areas.gestionar',
    escritura: true,
    idempotente: true,
    cuerpo: z.object({ nombre: textoCorto, motivo: motivoMaestro }).strict(),
    manejar: (p) => operar(p, (e) => resumen(svc.crearArea(e, p.ctx, p.cuerpo))),
  }),
  definir({
    metodo: 'POST',
    ruta: '/areas/:id/estado',
    etiqueta: 'Áreas',
    resumen: 'Activar o desactivar área',
    permiso: 'areas.gestionar',
    escritura: true,
    idempotente: true,
    cuerpo: z.object({ activa: z.boolean(), motivo: motivoMaestro, versionEsperada: version }).strict(),
    manejar: (p) => operar(p, (e) => resumen(svc.cambiarEstadoArea(e, p.ctx, p.params.id!, p.cuerpo))),
  }),
  definir({
    metodo: 'GET',
    ruta: '/eventos',
    etiqueta: 'Eventos',
    resumen: 'Listado de eventos con sus indicadores',
    permiso: 'eventos.ver',
    consulta: esquemaLista,
    manejar: async (p) => {
      const { vista } = await leer(p);
      return {
        json: paginar(filasEventos(vista), p.consulta, {
          buscarEn: ['nombre', 'codigo'],
          ordenPorDefecto: 'fechaInicio',
        }),
      };
    },
  }),
  definir({
    metodo: 'GET',
    ruta: '/eventos/:id',
    etiqueta: 'Eventos',
    resumen: 'Detalle del evento',
    permiso: 'eventos.ver',
    consulta: esquemaFiltros,
    manejar: async (p) => {
      const { completo, vista } = await leer(p);
      const evento = filasEventos(vista).find((x) => x.id === p.params.id);
      if (!evento) throw noEncontrado('El evento');
      const ids = new Set(
        vista.comprobantes
          .filter((c) => c.eventoId === evento.id && gastoCumple(c, p.consulta))
          .map((c) => c.id),
      );
      const comprobantes = filasComprobantes(vista, completo, hoy(p.ctx))
        .filter((c) => ids.has(c.id))
        .sort((a, b) => b.fechaOrden.localeCompare(a.fechaOrden));
      return {
        json: {
          evento,
          comprobantes,
          trabajadores: filasTrabajadores(vista, completo).filter((t) =>
            comprobantes.some((c) => c.trabajadorId === t.id),
          ),
          anticipos: puede(p.ctx, 'anticipos.ver')
            ? filasAnticipos(vista, completo).filter((a) => a.eventoId === evento.id)
            : null,
          reembolsos: puede(p.ctx, 'reembolsos.ver')
            ? filasReembolsos(vista, completo).filter((r) => ids.has(r.comprobanteId))
            : null,
        },
      };
    },
  }),
  definir({
    metodo: 'POST',
    ruta: '/eventos',
    etiqueta: 'Eventos',
    resumen: 'Crear evento (nace cerrado)',
    permiso: 'eventos.gestionar',
    escritura: true,
    idempotente: true,
    cuerpo: z
      .object({
        codigo: z
          .string()
          .trim()
          .min(3)
          .max(40)
          .regex(/^[A-Za-z0-9][A-Za-z0-9_-]*$/, 'Use letras sin tilde, números, guion o guion bajo.'),
        nombre: textoCorto,
        fechaInicio: fechaOpcional,
        fechaTermino: fechaOpcional,
        motivo: motivoMaestro,
      })
      .strict(),
    manejar: (p) => operar(p, (e) => resumen(svc.crearEvento(e, p.ctx, p.cuerpo))),
  }),
  definir({
    metodo: 'POST',
    ruta: '/eventos/:id/estado',
    etiqueta: 'Eventos',
    resumen: 'Abrir o cerrar rendiciones',
    permiso: 'eventos.gestionar',
    escritura: true,
    idempotente: true,
    cuerpo: z.object({ abierto: z.boolean(), motivo: motivoMaestro, versionEsperada: version }).strict(),
    manejar: (p) => operar(p, (e) => resumen(svc.cambiarEstadoEvento(e, p.ctx, p.params.id!, p.cuerpo))),
  }),
  definir({
    metodo: 'POST',
    ruta: '/eventos/:id/fechas',
    etiqueta: 'Eventos',
    resumen: 'Configurar fechas',
    permiso: 'eventos.gestionar',
    escritura: true,
    idempotente: true,
    cuerpo: z
      .object({
        fechaInicio: fechaOpcional,
        fechaTermino: fechaOpcional,
        motivo: motivoMaestro,
        versionEsperada: version,
      })
      .strict(),
    manejar: (p) => operar(p, (e) => resumen(svc.cambiarFechasEvento(e, p.ctx, p.params.id!, p.cuerpo))),
  }),
];
