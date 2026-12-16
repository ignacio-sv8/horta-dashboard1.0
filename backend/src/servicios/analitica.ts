import { texto } from '../../../shared/etiquetas';
import { mesDe, nombreMes } from '../../../shared/formato';
import type { Comprobante, Estado } from '../../../shared/tipos';
import { fechaDeGasto, pagoVigente, saldoAnticipo } from './comun';
import { puede, type Contexto } from './contexto';
import { enPeriodo, gastoCumple, type Filtros } from './filtros';
import { indices } from './presentacion';

export interface Indicador {
  clave: string;
  grupo: 'financiero' | 'operativo';
  titulo: string;
  valor: number;
  formato: 'clp' | 'numero';
  definicion: string;
  tono: 'neutro' | 'verde' | 'amarillo' | 'naranja' | 'rojo';
  enlace: { ruta: string; params: Record<string, string> } | null;
  filtrosNoAplicados: string[];
}

const suma = <T>(l: T[], f: (x: T) => number) => l.reduce((s, x) => s + f(x), 0);
const montos = (l: Comprobante[]) => suma(l, (c) => c.monto ?? 0);

export function panel(vista: Estado, completo: Estado, ctx: Contexto, f: Filtros, finanzas: boolean) {
  const ix = indices(completo);
  const filtrados = vista.comprobantes.filter((c) => gastoCumple(c, f));
  const registrados = filtrados.filter((c) => c.estadoTecnico === 'REGISTRADO');
  const estadoEs = (...e: string[]) => registrados.filter((c) => e.includes(c.estadoFinanciero));
  const params = Object.fromEntries(Object.entries(f).filter(([, v]) => v)) as Record<string, string>;
  const indicadores: Indicador[] = [];
  const agregar = (i: Omit<Indicador, 'filtrosNoAplicados'> & { filtrosNoAplicados?: string[] }) =>
    indicadores.push({ filtrosNoAplicados: [], ...i });
  const gasto = (
    clave: string,
    titulo: string,
    lista: Comprobante[],
    extra: Record<string, string>,
    definicion: string,
    tono: Indicador['tono'] = 'neutro',
  ) =>
    agregar({
      clave,
      grupo: 'financiero',
      titulo,
      valor: montos(lista),
      formato: 'clp',
      definicion,
      tono,
      enlace: { ruta: '/comprobantes', params: { ...params, estadoTecnico: 'REGISTRADO', ...extra } },
    });

  gasto(
    'gastoRegistrado',
    'Gastos registrados',
    registrados,
    {},
    'Suma de comprobantes registrados por HORTA IA, en cualquier estado financiero. Cada comprobante se cuenta una sola vez.',
  );
  if (finanzas) {
    // Si el usuario ya filtró por estado, el indicador es la intersección; sin intersección no hay detalle.
    const porEstado = (
      clave: string,
      titulo: string,
      estados: string[],
      codigo: string,
      definicion: string,
      tono: Indicador['tono'],
    ) => {
      const filtro = f.estadoFinanciero;
      const compatible = !filtro || filtro === codigo || estados.includes(filtro);
      gasto(
        clave,
        titulo,
        estadoEs(...estados),
        filtro ? {} : { estadoFinanciero: codigo },
        definicion,
        tono,
      );
      if (!compatible) indicadores.at(-1)!.enlace = null;
    };
    porEstado(
      'gastoAprobado',
      'Aprobado por Finanzas',
      ['APROBADO'],
      'APROBADO',
      'Gastos registrados con aprobación financiera explícita.',
      'verde',
    );
    porEstado(
      'gastoPendiente',
      'Pendiente de revisión',
      ['PENDIENTE', 'EN_REVISION'],
      'POR_REVISAR',
      'Gastos registrados sin decisión, incluidos los que están en revisión.',
      'amarillo',
    );
    porEstado(
      'gastoObservado',
      'Observado',
      ['OBSERVADO'],
      'OBSERVADO',
      'Gastos con observación o aclaración pendiente.',
      'naranja',
    );
    porEstado(
      'gastoRechazado',
      'Rechazado',
      ['RECHAZADO'],
      'RECHAZADO',
      'Gastos rechazados por Finanzas.',
      'rojo',
    );
  }
  gasto(
    'fondosEmpresa',
    'Fondos de empresa utilizados',
    registrados.filter((c) => c.origenFondos === 'EMPRESA' && c.estadoFinanciero !== 'RECHAZADO'),
    { origen: f.origen && f.origen !== 'EMPRESA' ? f.origen : 'EMPRESA', excluirRechazados: '1' },
    'Gastos registrados pagados con fondos o tarjetas de la empresa, excluidos los rechazados. Incluye los aún no aprobados.',
  );
  // El filtro de origen del usuario prevalece: si pide otro origen, este indicador es cero.
  if (f.origen && f.origen !== 'EMPRESA') indicadores.at(-1)!.enlace = null;

  // Anticipos: se filtran por fecha de entrega, evento, área y trabajador.
  const ignorados = [
    f.categoria ? 'categoría' : '',
    f.estadoFinanciero ? 'estado financiero' : '',
    f.origen ? 'origen de fondos' : '',
  ].filter(Boolean);
  const anticipos = vista.anticipos.filter(
    (a) =>
      a.estado !== 'ANULADO' &&
      enPeriodo(a.fechaEntrega, f) &&
      (!f.eventoId || a.eventoId === f.eventoId) &&
      (!f.areaId || a.areaId === f.areaId) &&
      (!f.trabajadorId || a.trabajadorId === f.trabajadorId),
  );
  if (finanzas && puede(ctx, 'anticipos.ver')) {
    const s = anticipos.map((a) => saldoAnticipo(completo, a));
    const paramsAnt = Object.fromEntries(
      Object.entries(params).filter(([k]) => !['categoria', 'estadoFinanciero', 'origen'].includes(k)),
    );
    const anticipo = (clave: string, titulo: string, valor: number, definicion: string) =>
      agregar({
        clave,
        grupo: 'financiero',
        titulo,
        valor,
        formato: 'clp',
        definicion,
        tono: 'neutro',
        enlace: { ruta: '/anticipos', params: paramsAnt },
        filtrosNoAplicados: ignorados,
      });
    anticipo(
      'anticipoEntregado',
      'Anticipos entregados',
      suma(s, (x) => x.monto),
      'Anticipos no anulados cuya entrega cae en el período. No son gasto hasta que se rinden.',
    );
    anticipo(
      'anticipoRendido',
      'Anticipos rendidos y aceptados',
      suma(s, (x) => x.rendido),
      'Gastos aprobados imputados a esos mismos anticipos, a la fecha.',
    );
    anticipo(
      'devoluciones',
      'Devoluciones',
      suma(s, (x) => x.devuelto),
      'Dinero devuelto y registrado sobre esos mismos anticipos.',
    );
    anticipo(
      'anticipoSaldo',
      'Saldo de anticipos pendiente',
      suma(s, (x) => x.saldo),
      'Entregado − rendido y aceptado − devuelto, a la fecha. No se compensa con reembolsos.',
    );
  }
  const reembolsos = vista.reembolsos.filter((r) => {
    const c = ix.comprobantes.get(r.comprobanteId);
    return (
      c !== undefined &&
      gastoCumple(c, { ...f, anio: undefined, mes: undefined, desde: undefined, hasta: undefined })
    );
  });
  if (finanzas && puede(ctx, 'reembolsos.ver')) {
    const pendientes = reembolsos.filter((r) => {
      const c = ix.comprobantes.get(r.comprobanteId)!;
      return (
        ['PENDIENTE_AUTORIZACION', 'AUTORIZADO', 'OBSERVADO'].includes(r.estado) &&
        enPeriodo(fechaDeGasto(c), f)
      );
    });
    const pagados = reembolsos.filter((r) => {
      const p = pagoVigente(r);
      return p !== undefined && enPeriodo(p.fecha, f);
    });
    agregar({
      clave: 'reembolsoPendiente',
      grupo: 'financiero',
      titulo: 'Reembolsos pendientes',
      valor: suma(pendientes, (r) => r.monto),
      formato: 'clp',
      definicion: 'Reembolsos sin pagar (por autorizar, autorizados u observados) de gastos del período.',
      tono: 'amarillo',
      enlace: { ruta: '/reembolsos', params: { ...params, vista: 'PENDIENTES' } },
    });
    agregar({
      clave: 'reembolsoPagado',
      grupo: 'financiero',
      titulo: 'Reembolsos pagados',
      valor: suma(pagados, (r) => r.monto),
      formato: 'clp',
      definicion: 'Pagos registrados y no reversados cuya FECHA DE PAGO cae en el período.',
      tono: 'verde',
      enlace: { ruta: '/reembolsos', params: { ...params, vista: 'PAGADOS' } },
    });
  }

  const operativo = (
    clave: string,
    titulo: string,
    valor: number,
    definicion: string,
    ruta: string | null,
    p: Record<string, string> = {},
    tono: Indicador['tono'] = 'neutro',
  ) =>
    agregar({
      clave,
      grupo: 'operativo',
      titulo,
      valor,
      formato: 'numero',
      definicion,
      tono: valor ? tono : 'neutro',
      enlace: ruta ? { ruta, params: p } : null,
    });
  const trabajadores = vista.trabajadores.filter(
    (t) => (!f.areaId || t.areaId === f.areaId) && (!f.trabajadorId || t.id === f.trabajadorId),
  );
  operativo(
    'trabajadoresAutorizados',
    'Trabajadores autorizados',
    trabajadores.filter((t) => t.estado === 'AUTORIZADO').length,
    'Estado actual (sin filtro de fechas).',
    '/trabajadores',
    { estado: 'AUTORIZADO' },
  );
  operativo(
    'solicitudes',
    'Solicitudes por autorizar',
    trabajadores.filter((t) => t.estado === 'PENDIENTE').length,
    'Inscripciones pendientes (estado actual).',
    '/trabajadores',
    { estado: 'PENDIENTE' },
    'amarillo',
  );
  operativo(
    'eventosAbiertos',
    'Eventos abiertos',
    vista.eventos.filter((e) => e.abierto).length,
    'Eventos que reciben rendiciones (estado actual).',
    '/eventos',
  );
  const conteo = (
    clave: string,
    titulo: string,
    lista: Comprobante[],
    p: Record<string, string>,
    definicion: string,
    tono: Indicador['tono'] = 'neutro',
  ) => operativo(clave, titulo, lista.length, definicion, '/comprobantes', { ...params, ...p }, tono);
  conteo(
    'recibidos',
    'Comprobantes recibidos',
    filtrados,
    {},
    'Todos los documentos recibidos, registrados o no.',
  );
  conteo(
    'porLeer',
    'Pendientes de lectura',
    filtrados.filter((c) => c.estadoTecnico === 'PENDIENTE_LECTURA'),
    { estadoTecnico: 'PENDIENTE_LECTURA' },
    'Aún sin lectura automática.',
    'amarillo',
  );
  conteo(
    'faltaInfo',
    'Por completar o confirmar',
    filtrados.filter((c) => c.estadoTecnico === 'PENDIENTE_INFORMACION'),
    { estadoTecnico: 'PENDIENTE_INFORMACION' },
    'Esperan datos del trabajador.',
    'amarillo',
  );
  conteo(
    'problemas',
    'Documentos con problemas',
    filtrados.filter((c) => c.estadoTecnico === 'CON_PROBLEMAS'),
    { estadoTecnico: 'CON_PROBLEMAS' },
    'Ilegibles, duplicados o con fallas.',
    'rojo',
  );
  conteo(
    'duplicados',
    'Posibles duplicados',
    filtrados.filter((c) => c.duplicado !== 'NINGUNO'),
    { duplicado: 'TODOS' },
    'Alertas de duplicidad, posibles o confirmadas.',
    'naranja',
  );
  conteo(
    'porSincronizar',
    'Pendientes de sincronización',
    registrados.filter((c) => c.estadoSheets !== 'SINCRONIZADO'),
    { estadoTecnico: 'REGISTRADO', estadoSheets: 'NO_SINCRONIZADO' },
    'Registrados que aún no se reflejan en Google Sheets.',
    'amarillo',
  );
  if (puede(ctx, 'notificaciones.ver')) {
    operativo(
      'notificaciones',
      'Avisos pendientes o fallidos',
      vista.notificaciones.filter((n) =>
        ['PENDIENTE', 'EN_PROCESO', 'FALLIDO', 'POR_VERIFICAR'].includes(n.estado),
      ).length,
      'Estado actual de la cola de WhatsApp.',
      '/notificaciones',
      { vista: 'ABIERTAS' },
      'amarillo',
    );
  }

  // ----- Gráficos (solo gastos registrados) -----
  type Serie = {
    nombre: string;
    registrado: number;
    aprobado: number;
    pendiente: number;
    observado: number;
    rechazado: number;
    id: string;
  };
  const agrupar = (clave: (c: Comprobante) => [string, string]): Serie[] => {
    const grupos = new Map<string, Serie>();
    for (const c of registrados) {
      const [id, nombre] = clave(c);
      const g = grupos.get(id) ?? {
        id,
        nombre,
        registrado: 0,
        aprobado: 0,
        pendiente: 0,
        observado: 0,
        rechazado: 0,
      };
      const m = c.monto ?? 0;
      g.registrado += m;
      if (c.estadoFinanciero === 'APROBADO') g.aprobado += m;
      else if (c.estadoFinanciero === 'RECHAZADO') g.rechazado += m;
      else if (c.estadoFinanciero === 'OBSERVADO') g.observado += m;
      else g.pendiente += m;
      grupos.set(id, g);
    }
    return [...grupos.values()];
  };
  const mayor = (l: Serie[]) => l.sort((a, b) => b.registrado - a.registrado);
  const meses = new Set<string>(registrados.map((c) => mesDe(fechaDeGasto(c))));
  const conFinanzas = finanzas && puede(ctx, 'anticipos.ver');
  if (conFinanzas) for (const a of anticipos) meses.add(mesDe(a.fechaEntrega));
  const listaMeses = [...meses].sort().slice(-12);
  const porMesMapa = new Map(agrupar((c) => [mesDe(fechaDeGasto(c)), '']).map((g) => [g.id, g]));
  const porMes = listaMeses.map((m) => ({
    ...(porMesMapa.get(m) ?? { id: m, registrado: 0, aprobado: 0, pendiente: 0, observado: 0, rechazado: 0 }),
    nombre: nombreMes(m, true),
  }));
  const pagos = reembolsos.flatMap((r) => r.pagos).filter((p) => !p.reversado);
  const evolucion = conFinanzas
    ? listaMeses.map((m) => ({
        nombre: nombreMes(m, true),
        anticipos: suma(
          anticipos.filter((a) => mesDe(a.fechaEntrega) === m),
          (a) => a.monto,
        ),
        reembolsos: suma(
          pagos.filter((p) => mesDe(p.fecha) === m && enPeriodo(p.fecha, f)),
          (p) => p.monto,
        ),
      }))
    : [];
  return {
    indicadores,
    graficos: {
      porMes,
      porEvento: mayor(
        agrupar((c) => [
          c.eventoId ?? '',
          c.eventoId ? (ix.eventos.get(c.eventoId)?.nombre ?? '—') : 'Sin evento',
        ]),
      ),
      porArea: mayor(agrupar((c) => [c.areaId, ix.areas.get(c.areaId)?.nombre ?? '—'])),
      porCategoria: mayor(agrupar((c) => [c.categoria, c.categoria])),
      porTrabajador: mayor(
        agrupar((c) => [c.trabajadorId, ix.trabajadores.get(c.trabajadorId)?.nombre ?? '—']),
      ).slice(0, 10),
      porOrigen: mayor(agrupar((c) => [c.origenFondos, texto('origen', c.origenFondos)])),
      evolucion,
    },
  };
}
