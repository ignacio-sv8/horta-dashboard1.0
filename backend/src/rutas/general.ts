import { z } from 'zod';
import { fechaLocal } from '../../../shared/formato';
import { CATEGORIAS } from '../../../shared/tipos';
import { definir, type Ruta } from '../http/nucleo';
import { panel } from '../servicios/analitica';
import { hoy } from '../servicios/comun';
import { puede } from '../servicios/contexto';
import { esquemaFiltros } from '../servicios/filtros';
import { plano } from '../servicios/listas';
import { filasComprobantes } from '../servicios/presentacion';
import { leer } from './comun';

export const rutasGenerales: Ruta[] = [
  definir({
    metodo: 'GET',
    ruta: '/salud',
    etiqueta: 'Sistema',
    resumen: 'Estado del servicio',
    permiso: null,
    acceso: 'publico',
    manejar: async ({ app }) => {
      const s = await app.almacen.salud();
      return {
        estado: s.disponible ? 200 : 503,
        json: { estado: s.disponible ? 'ok' : 'degradado', modo: app.config.modo },
      };
    },
  }),
  definir({
    metodo: 'GET',
    ruta: '/catalogos',
    etiqueta: 'Sistema',
    resumen: 'Opciones para filtros y formularios (según alcance del usuario)',
    permiso: null,
    manejar: async (p) => {
      const { vista } = await leer(p);
      return {
        json: {
          areas: vista.areas.map((a) => ({ id: a.id, nombre: a.nombre, activa: a.activa })),
          eventos: vista.eventos.map((e) => ({ id: e.id, nombre: e.nombre, abierto: e.abierto })),
          trabajadores: puede(p.ctx, 'trabajadores.ver')
            ? vista.trabajadores
                .map((t) => ({ id: t.id, nombre: t.nombre, estado: t.estado, areaId: t.areaId }))
                .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))
            : [],
          categorias: [...new Set([...CATEGORIAS, ...vista.comprobantes.map((c) => c.categoria)])],
          anios: [
            ...new Set([
              hoy(p.ctx).slice(0, 4),
              ...vista.comprobantes.map((c) =>
                (c.fechaDocumento ?? fechaLocal(c.fechaRecepcion)).slice(0, 4),
              ),
            ]),
          ]
            .sort()
            .reverse(),
          hoy: hoy(p.ctx),
        },
      };
    },
  }),
  definir({
    metodo: 'GET',
    ruta: '/dashboard',
    etiqueta: 'Dashboard',
    resumen: 'Indicadores y series de gráficos según filtros',
    permiso: 'dashboard.ver',
    consulta: esquemaFiltros,
    manejar: async (p) => {
      const { completo, vista } = await leer(p);
      return { json: panel(vista, completo, p.ctx, p.consulta, p.app.almacen.finanzasDisponibles) };
    },
  }),
  definir({
    metodo: 'GET',
    ruta: '/alertas',
    etiqueta: 'Sistema',
    resumen: 'Contadores para la campana de avisos',
    permiso: null,
    manejar: async (p) => {
      const { vista } = await leer(p);
      const alertas: { texto: string; cantidad: number; ruta: string }[] = [];
      const agregar = (cantidad: number, texto: string, ruta: string) =>
        cantidad && alertas.push({ cantidad, texto, ruta });
      if (puede(p.ctx, 'trabajadores.gestionar'))
        agregar(
          vista.trabajadores.filter((t) => t.estado === 'PENDIENTE').length,
          'Solicitudes de inscripción',
          '/trabajadores?estado=PENDIENTE',
        );
      if (puede(p.ctx, 'comprobantes.aprobar') && p.app.almacen.finanzasDisponibles)
        agregar(
          vista.comprobantes.filter(
            (c) => c.estadoTecnico === 'REGISTRADO' && c.estadoFinanciero === 'PENDIENTE',
          ).length,
          'Gastos por revisar',
          '/comprobantes?estadoTecnico=REGISTRADO&estadoFinanciero=PENDIENTE',
        );
      if (puede(p.ctx, 'reembolsos.autorizar'))
        agregar(
          vista.reembolsos.filter((r) => r.estado === 'PENDIENTE_AUTORIZACION').length,
          'Reembolsos por autorizar',
          '/reembolsos?estado=PENDIENTE_AUTORIZACION',
        );
      agregar(
        vista.incidencias.filter((i) => i.estado !== 'RESUELTA').length,
        'Incidencias abiertas',
        '/incidencias?vista=ABIERTAS',
      );
      agregar(
        vista.notificaciones.filter((n) => n.estado === 'FALLIDO' || n.estado === 'POR_VERIFICAR').length,
        'Avisos con problemas',
        '/notificaciones?vista=PROBLEMAS',
      );
      return { json: { alertas } };
    },
  }),
  definir({
    metodo: 'GET',
    ruta: '/busqueda',
    etiqueta: 'Sistema',
    resumen: 'Búsqueda global (trabajadores, eventos y comprobantes)',
    permiso: null,
    consulta: z.object({ q: z.string().trim().min(2).max(80) }),
    manejar: async (p) => {
      const { completo, vista } = await leer(p);
      const q = plano(p.consulta.q);
      const coincide = (...s: (string | null)[]) => plano(s.filter(Boolean).join(' ')).includes(q);
      const resultados: { tipo: string; titulo: string; detalle: string; ruta: string }[] = [];
      if (puede(p.ctx, 'trabajadores.ver'))
        for (const t of vista.trabajadores.filter((t) => coincide(t.nombre, t.id)).slice(0, 5))
          resultados.push({
            tipo: 'Trabajador',
            titulo: t.nombre,
            detalle: t.id,
            ruta: `/trabajadores/${t.id}`,
          });
      if (puede(p.ctx, 'eventos.ver'))
        for (const e of vista.eventos.filter((e) => coincide(e.nombre, e.codigo)).slice(0, 5))
          resultados.push({ tipo: 'Evento', titulo: e.nombre, detalle: e.codigo, ruta: `/eventos/${e.id}` });
      if (puede(p.ctx, 'comprobantes.ver'))
        for (const c of filasComprobantes(vista, completo, hoy(p.ctx))
          .filter((c) => coincide(c.id, c.comercio, c.folio, c.rutEmisor, String(c.monto ?? '')))
          .slice(0, 8))
          resultados.push({
            tipo: 'Comprobante',
            titulo: `${c.comercio} · ${c.id}`,
            detalle: c.trabajador,
            ruta: `/comprobantes/${c.id}`,
          });
      return { json: { resultados } };
    },
  }),
];
