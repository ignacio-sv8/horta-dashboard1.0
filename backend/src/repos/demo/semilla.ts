/**
 * Datos FICTICIOS para el modo DEMO. La historia se construye ejecutando los mismos servicios
 * que usa la API (con un reloj simulado), por lo que saldos, avisos y auditoría son coherentes.
 */
import { fechaLocal, mesDe } from '../../../../shared/formato';
import { PERMISOS_POR_ROL } from '../../../../shared/permisos';
import type { Comprobante, Estado, Incidencia, OrigenFondos } from '../../../../shared/tipos';
import { siguienteId } from '../../servicios/auditoria';
import * as anticipos from '../../servicios/anticipos';
import { saldoAnticipo } from '../../servicios/comun';
import * as comprobantes from '../../servicios/comprobantes';
import type { Actor, Contexto } from '../../servicios/contexto';
import * as maestros from '../../servicios/maestros';
import { reclamar, registrarResultado, vencerReclamos } from '../../servicios/notificaciones';
import { cerrarPeriodo } from '../../servicios/periodos';
import * as reembolsos from '../../servicios/reembolsos';

const DIA = 86_400_000;

const actor = (id: string, nombre: string, rol: 'FINANZAS' | 'ADMINISTRACION'): Actor => ({
  id,
  nombre,
  rol,
  areaId: null,
  permisos: PERMISOS_POR_ROL[rol],
});
const FINANZAS = actor('DEMO-FIN', 'Finanzas (historia demo)', 'FINANZAS');
const ADMIN = actor('DEMO-ADM', 'Administración (historia demo)', 'ADMINISTRACION');

function aleatorio(semilla: number): () => number {
  let a = semilla >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** RUT sintético en un rango alto, con dígito verificador correcto. */
function rutFicticio(n: number): string {
  const cuerpo = String(99_100_000 + n);
  let suma = 0;
  let factor = 2;
  for (let i = cuerpo.length - 1; i >= 0; i--) {
    suma += Number(cuerpo[i]) * factor;
    factor = factor === 7 ? 2 : factor + 1;
  }
  const r = 11 - (suma % 11);
  const dv = r === 11 ? '0' : r === 10 ? 'K' : String(r);
  return `${cuerpo.slice(0, 2)}.${cuerpo.slice(2, 5)}.${cuerpo.slice(5)}-${dv}`;
}

const AREAS = [
  'Producción',
  'Televisión',
  'Logística',
  'Comunicaciones',
  'Operaciones',
  'Administración',
  'Seguridad en ruta',
  'Hospitalidad',
];

const PERSONAS: [string, number][] = [
  ['Camila Rojas Prueba', 0],
  ['Matías Fuentes Prueba', 0],
  ['Javiera Soto Prueba', 1],
  ['Benjamín Araya Prueba', 1],
  ['Valentina Muñoz Prueba', 2],
  ['Joaquín Pizarro Prueba', 2],
  ['Fernanda Lagos Prueba', 2],
  ['Tomás Herrera Prueba', 3],
  ['Antonia Vergara Prueba', 3],
  ['Vicente Cárdenas Prueba', 4],
  ['Isidora Salinas Prueba', 4],
  ['Agustín Bravo Prueba', 4],
  ['Constanza Tapia Prueba', 5],
  ['Cristóbal Núñez Prueba', 0],
  ['Martina Oyarzún Prueba', 6],
  ['Sebastián Carrasco Prueba', 1],
  ['Catalina Espinoza Prueba', 2],
  ['Ignacio Valdés Prueba', 3],
  ['Daniela Contreras Prueba', 4],
  ['Felipe Ahumada Prueba', 0],
];

const RUBROS: {
  categoria: string;
  comercios: string[];
  min: number;
  max: number;
  item: string;
  motivo: string;
}[] = [
  {
    categoria: 'Combustible',
    comercios: ['Combustibles Demo Norte', 'Estación Ficticia Sur'],
    min: 15000,
    max: 65000,
    item: 'Petróleo diésel',
    motivo: 'Traslado de equipo al circuito',
  },
  {
    categoria: 'Alimentación',
    comercios: ['Restaurante El Ejemplo', 'Cafetería La Muestra'],
    min: 5000,
    max: 42000,
    item: 'Colaciones de equipo',
    motivo: 'Alimentación del equipo en terreno',
  },
  {
    categoria: 'Alojamiento',
    comercios: ['Hostal Ficticio Central', 'Cabañas Demo'],
    min: 35000,
    max: 120000,
    item: 'Noche de alojamiento',
    motivo: 'Alojamiento durante el evento',
  },
  {
    categoria: 'Ferretería',
    comercios: ['Ferretería Modelo', 'Maderas de Prueba'],
    min: 4000,
    max: 58000,
    item: 'Materiales varios',
    motivo: 'Materiales para señalética y vallas',
  },
  {
    categoria: 'Peajes',
    comercios: ['Peaje Demo Ruta 5'],
    min: 1800,
    max: 9200,
    item: 'Peaje',
    motivo: 'Peaje en ruta al evento',
  },
  {
    categoria: 'Traslados',
    comercios: ['Transportes Ficticios', 'Radiotaxi Demo'],
    min: 4500,
    max: 38000,
    item: 'Servicio de traslado',
    motivo: 'Traslado desde el aeropuerto',
  },
  {
    categoria: 'Estacionamiento',
    comercios: ['Estacionamiento Plaza Demo'],
    min: 1500,
    max: 8000,
    item: 'Estacionamiento',
    motivo: 'Estacionamiento en el centro',
  },
  {
    categoria: 'Insumos',
    comercios: ['Distribuidora Muestra', 'Librería Ejemplo'],
    min: 3500,
    max: 45000,
    item: 'Insumos de producción',
    motivo: 'Insumos para la sala de prensa',
  },
  {
    categoria: 'Servicios',
    comercios: ['Arriendos de Prueba', 'Imprenta Ficticia'],
    min: 12000,
    max: 95000,
    item: 'Servicio contratado',
    motivo: 'Servicio para la ceremonia',
  },
];

export function crearSemilla(ahora: Date = new Date()): Estado {
  const azar = aleatorio(20260101);
  const entre = (a: number, b: number) => a + Math.floor(azar() * (b - a + 1));
  const uno = <T>(l: T[]): T => l[Math.floor(azar() * l.length)]!;
  const base = Date.parse(`${fechaLocal(ahora)}T15:00:00Z`);
  const dia = (desplazamiento: number) => new Date(base + desplazamiento * DIA).toISOString().slice(0, 10);
  const instante = (desplazamiento: number, minutos = 0) =>
    new Date(Math.min(base + desplazamiento * DIA + minutos * 60_000, ahora.getTime())).toISOString();
  let correlacion = 0;
  const ctx = (a: Actor, cuando: Date): Contexto => ({
    actor: a,
    ahora: cuando,
    correlacionId: `demo-${++correlacion}`,
  });

  const estado: Estado = {
    meta: { formato: 1, modo: 'demo', generadoEn: ahora.toISOString(), secuencias: {} },
    areas: [],
    trabajadores: [],
    eventos: [],
    rendiciones: [],
    comprobantes: [],
    anticipos: [],
    imputaciones: [],
    devoluciones: [],
    reembolsos: [],
    periodos: [],
    incidencias: [],
    notificaciones: [],
    auditoria: [],
    idempotencia: [],
  };
  for (const [i, nombre] of AREAS.entries()) {
    estado.areas.push({ id: siguienteId(estado, 'ARE', 3), nombre, activa: i !== 7, version: 1 });
  }
  for (const [i, [nombre, area]] of PERSONAS.entries()) {
    estado.trabajadores.push({
      id: siguienteId(estado, 'TRA', 3),
      nombre,
      telefono: `+5690000${String(1000 + i)}`,
      areaId: estado.areas[area]!.id,
      estado: 'PENDIENTE',
      fechaSolicitud: i >= 17 ? instante(-2, i) : instante(-200, i),
      ultimaInteraccion: i % 4 === 0 ? new Date(ahora.getTime() - 3_600_000).toISOString() : instante(-6, i),
      version: 1,
    });
  }
  const eventos: [string, string, number | null, number | null, boolean][] = [
    ['RM-COP-26', 'RallyMobil Copiapó 2026', -165, -162, false],
    ['RM-QUI-26', 'RallyMobil Quirihue 2026', -105, -102, false],
    ['RM-COY-26', 'RallyMobil Coyhaique 2026', -48, -45, true],
    ['RM-CCP-26', 'RallyMobil Concepción 2026 (demo)', -8, 3, true],
    ['ADM', 'Gastos administrativos', null, null, true],
    ['RM-FIN-27', 'RallyMobil Final 2027 (demo)', 60, 63, false],
  ];
  for (const [codigo, nombre, a, b, abierto] of eventos) {
    estado.eventos.push({
      id: siguienteId(estado, 'EVE', 3),
      codigo,
      nombre,
      fechaInicio: a === null ? null : dia(a),
      fechaTermino: b === null ? null : dia(b),
      abierto,
      version: 1,
    });
  }
  const autorizados = estado.trabajadores.slice(0, 17);
  /** Trabajadores con anticipo por evento (índices). */
  const conAnticipo = [
    [0, 4, 9, 12],
    [1, 5, 10, 13],
    [0, 2, 6, 11, 15],
    [1, 4, 9],
  ];

  const nuevoComprobante = (eventoIdx: number, desde: number, hasta: number, adm = false): Comprobante => {
    const holders = adm ? [] : conAnticipo[eventoIdx]!;
    const esAnticipo = holders.length > 0 && azar() < 0.34;
    const t = esAnticipo
      ? autorizados[uno(holders)]!
      : adm
        ? uno([autorizados[12]!, autorizados[3]!, autorizados[7]!])
        : uno(autorizados.slice(0, 16));
    const origen: OrigenFondos = esAnticipo ? 'ANTICIPO' : azar() < 0.68 ? 'PROPIO' : 'EMPRESA';
    const rubro = adm
      ? uno(RUBROS.filter((r) => ['Insumos', 'Servicios', 'Traslados'].includes(r.categoria)))
      : uno(RUBROS);
    const doc = entre(desde, hasta);
    const montoValor = Math.round(entre(rubro.min, rubro.max) / 10) * 10;
    const recepcion = instante(Math.min(doc + entre(0, 2), 0), entre(0, 240));
    const comercio = uno(rubro.comercios);
    const comercioIdx = RUBROS.flatMap((r) => r.comercios).indexOf(comercio);
    const folio = String(entre(1000, 999999));
    const id = siguienteId(estado, 'CMP');
    return {
      id,
      rendicionId: '',
      trabajadorId: t.id,
      areaId: t.areaId,
      eventoId: estado.eventos[eventoIdx]!.id,
      fechaDocumento: dia(doc),
      fechaRecepcion: recepcion,
      fechaRegistro: recepcion,
      tipoDocumento: rubro.categoria === 'Peajes' ? 'PEAJE' : azar() < 0.25 ? 'FACTURA' : 'BOLETA',
      comercio,
      rutEmisor: rutFicticio(comercioIdx * 37 + 11),
      folio,
      categoria: rubro.categoria,
      motivo: rubro.motivo,
      origenFondos: origen,
      monto: montoValor,
      estadoTecnico: 'REGISTRADO',
      estadoDrive: 'VERIFICADO',
      estadoSheets: 'SINCRONIZADO',
      duplicado: 'NINGUNO',
      duplicadoDe: null,
      confirmacionTrabajador: recepcion,
      observaciones: [],
      ocr: {
        comercio: comercio.toUpperCase(),
        rutEmisor: rutFicticio(comercioIdx * 37 + 11),
        folio,
        fecha: dia(doc),
        monto: montoValor,
      },
      correcciones: [],
      items: [{ descripcion: rubro.item, cantidad: 1, monto: montoValor }],
      driveUrl: null,
      estadoFinanciero: 'PENDIENTE',
      aclaracionSolicitada: false,
      fechaAprobacion: null,
      periodoContable: null,
      historialFinanciero: [],
      comentarios: [],
      version: 1,
    };
  };
  for (let i = 0; i < 52; i++) estado.comprobantes.push(nuevoComprobante(0, -166, -161));
  for (let i = 0; i < 58; i++) estado.comprobantes.push(nuevoComprobante(1, -106, -101));
  for (let i = 0; i < 62; i++) estado.comprobantes.push(nuevoComprobante(2, -49, -44));
  for (let i = 0; i < 38; i++) estado.comprobantes.push(nuevoComprobante(3, -9, -1));
  for (let i = 0; i < 28; i++) estado.comprobantes.push(nuevoComprobante(4, -170, -3, true));

  const incidencia = (
    datos: Partial<Incidencia> & Pick<Incidencia, 'tipo' | 'severidad' | 'naturaleza' | 'descripcion'>,
    c?: Comprobante,
  ) => {
    estado.incidencias.push({
      id: siguienteId(estado, 'INC'),
      fecha: c?.fechaRecepcion ?? instante(-3),
      trabajadorId: c?.trabajadorId ?? null,
      eventoId: c?.eventoId ?? null,
      comprobanteId: c?.id ?? null,
      estado: 'ABIERTA',
      intentos: 0,
      responsable: null,
      bloqueaAprobacion: false,
      observaciones: [],
      version: 1,
      ...datos,
    });
  };
  const sinRegistrar = (c: Comprobante, tecnico: Comprobante['estadoTecnico']) => {
    c.estadoTecnico = tecnico;
    c.fechaRegistro = null;
    c.confirmacionTrabajador = null;
    c.estadoSheets = 'PENDIENTE';
  };

  // Casos especiales del evento en curso y del anterior.
  const recientes = estado.comprobantes.filter((c) => c.eventoId === estado.eventos[3]!.id);
  for (const c of recientes.slice(0, 3)) {
    sinRegistrar(c, 'PENDIENTE_LECTURA');
    Object.assign(c, {
      estadoDrive: 'PENDIENTE',
      monto: null,
      ocr: null,
      fechaDocumento: null,
      folio: null,
      rutEmisor: null,
      motivo: null,
      origenFondos: 'SIN_DEFINIR',
      comercio: 'Documento sin leer',
      categoria: 'Sin categoría',
      items: [],
    });
  }
  for (const c of recientes.slice(3, 7)) {
    sinRegistrar(c, 'PENDIENTE_INFORMACION');
    Object.assign(c, { motivo: null, origenFondos: 'SIN_DEFINIR' });
    c.observaciones.push('Falta que el trabajador indique el origen de los fondos y el motivo.');
    incidencia(
      {
        tipo: 'Datos pendientes',
        severidad: 'BAJA',
        naturaleza: 'DOCUMENTAL',
        descripcion: 'La conversación aún no completa el motivo y el origen.',
      },
      c,
    );
  }
  const ilegible = recientes[7]!;
  sinRegistrar(ilegible, 'CON_PROBLEMAS');
  Object.assign(ilegible, {
    monto: null,
    folio: null,
    ocr: { comercio: ilegible.comercio, rutEmisor: null, folio: null, fecha: null, monto: null },
  });
  ilegible.observaciones.push('La imagen no permite leer el total.');
  incidencia(
    {
      tipo: 'Imagen ilegible',
      severidad: 'MEDIA',
      naturaleza: 'DOCUMENTAL',
      descripcion: 'Se pidió al trabajador una nueva fotografía.',
      bloqueaAprobacion: true,
      intentos: 2,
    },
    ilegible,
  );
  sinRegistrar(recientes[8]!, 'RECIBIDO');
  recientes[8]!.estadoDrive = 'PENDIENTE';
  incidencia(
    {
      tipo: 'Falla de Google Drive',
      severidad: 'ALTA',
      naturaleza: 'TECNICA',
      descripcion: 'No se pudo resguardar el archivo; se reintentará. No es una falta del trabajador.',
      intentos: 3,
      bloqueaAprobacion: true,
    },
    recientes[8],
  );

  const registradosE3 = estado.comprobantes.filter((c) => c.eventoId === estado.eventos[2]!.id);
  const duplicar = (origen: Comprobante, copia: Comprobante) => {
    Object.assign(copia, {
      comercio: origen.comercio,
      rutEmisor: origen.rutEmisor,
      folio: origen.folio,
      monto: origen.monto,
      fechaDocumento: origen.fechaDocumento,
      categoria: origen.categoria,
      items: structuredClone(origen.items),
      ocr: structuredClone(origen.ocr),
      duplicadoDe: origen.id,
    });
  };
  for (const [a, b] of [
    [1, 2],
    [3, 4],
  ] as const) {
    const copia = registradosE3[b]!;
    duplicar(registradosE3[a]!, copia);
    sinRegistrar(copia, 'CON_PROBLEMAS');
    copia.duplicado = 'FUERTE';
    incidencia(
      {
        tipo: 'Duplicado fuerte',
        severidad: 'ALTA',
        naturaleza: 'DOCUMENTAL',
        descripcion: `Coincide en emisor, folio y monto con ${registradosE3[a]!.id}.`,
        bloqueaAprobacion: true,
      },
      copia,
    );
  }
  for (const [a, b] of [
    [5, 6],
    [7, 8],
    [9, 10],
  ] as const) {
    const copia = registradosE3[b]!;
    duplicar(registradosE3[a]!, copia);
    copia.folio = String(Number(copia.folio) + 1);
    copia.duplicado = 'POSIBLE';
    copia.observaciones.push('Mismo comercio y monto que otro comprobante.');
    incidencia(
      {
        tipo: 'Posible duplicado',
        severidad: 'MEDIA',
        naturaleza: 'DOCUMENTAL',
        descripcion: `Revisar contra ${registradosE3[a]!.id}.`,
      },
      copia,
    );
  }
  for (const c of registradosE3.slice(11, 14)) {
    c.estadoDrive = 'NO_DISPONIBLE';
    incidencia(
      {
        tipo: 'Respaldo no disponible',
        severidad: 'ALTA',
        naturaleza: 'TECNICA',
        descripcion: 'El archivo no responde en Google Drive. El comprobante se conserva.',
        bloqueaAprobacion: true,
        intentos: 4,
      },
      c,
    );
  }
  for (const [i, c] of registradosE3.slice(14, 19).entries()) {
    c.estadoSheets = i < 2 ? 'ERROR' : 'PENDIENTE';
    if (i < 2)
      incidencia(
        {
          tipo: 'Falla de Google Sheets',
          severidad: 'MEDIA',
          naturaleza: 'TECNICA',
          descripcion: 'Reintentos agotados al sincronizar. El registro principal está guardado.',
          intentos: 5,
        },
        c,
      );
  }
  const sinFolio = registradosE3[20]!;
  sinFolio.folio = null;
  incidencia(
    {
      tipo: 'Folio faltante',
      severidad: 'BAJA',
      naturaleza: 'DOCUMENTAL',
      descripcion: 'El documento no muestra folio.',
    },
    sinFolio,
  );
  const fuera = registradosE3[21]!;
  fuera.fechaDocumento = dia(-60);
  incidencia(
    {
      tipo: 'Fecha fuera del evento',
      severidad: 'MEDIA',
      naturaleza: 'DOCUMENTAL',
      descripcion: 'La fecha del documento es anterior al evento.',
    },
    fuera,
  );
  const corregido = registradosE3[22]!;
  corregido.correcciones.push({
    fecha: corregido.fechaRecepcion,
    campo: 'Comercio',
    valorAnterior: corregido.ocr?.comercio ?? '',
    valorNuevo: corregido.comercio,
    origen: 'Confirmado por el trabajador en WhatsApp',
  });

  // Rendiciones: agrupadas por trabajador, evento y día de recepción.
  const grupos = new Map<string, string>();
  for (const c of [...estado.comprobantes].sort((a, b) => a.fechaRecepcion.localeCompare(b.fechaRecepcion))) {
    const clave = `${c.trabajadorId}|${c.eventoId}|${c.fechaRecepcion.slice(0, 10)}`;
    let id = grupos.get(clave);
    if (!id) {
      id = siguienteId(estado, 'REN');
      grupos.set(clave, id);
      estado.rendiciones.push({
        id,
        trabajadorId: c.trabajadorId,
        eventoId: c.eventoId,
        fechaRecepcion: c.fechaRecepcion,
      });
    }
    c.rendicionId = id;
  }

  // ----- Historia ejecutada con los servicios, en orden cronológico -----
  const agenda: { cuando: number; hacer: (c: Date) => void }[] = [];
  const programar = (desplazamiento: number, hacer: (c: Date) => void, minutos = 0) => {
    const cuando = base + desplazamiento * DIA + minutos * 60_000;
    if (cuando <= ahora.getTime()) agenda.push({ cuando, hacer });
  };
  const enDias = (fechaIso: string) => Math.round((Date.parse(`${fechaIso}T15:00:00Z`) - base) / DIA);

  for (const [i, t] of estado.trabajadores.slice(0, 17).entries()) {
    programar(
      -195,
      (cuando) =>
        maestros.cambiarEstadoTrabajador(estado, ctx(ADMIN, cuando), t.id, {
          estado: 'AUTORIZADO',
          motivo: 'Inscripción verificada con jefatura',
          versionEsperada: t.version,
        }),
      i,
    );
  }
  const rechazado = estado.trabajadores[18]!;
  programar(-1, (cuando) =>
    maestros.cambiarEstadoTrabajador(estado, ctx(ADMIN, cuando), rechazado.id, {
      estado: 'RECHAZADO',
      motivo: 'No pertenece al equipo del evento',
      versionEsperada: rechazado.version,
    }),
  );
  const suspendido = estado.trabajadores[16]!;
  programar(-20, (cuando) =>
    maestros.cambiarEstadoTrabajador(estado, ctx(ADMIN, cuando), suspendido.id, {
      estado: 'INACTIVO',
      motivo: 'Término de colaboración temporal',
      versionEsperada: suspendido.version,
    }),
  );

  const inicios = [-165, -105, -48, -8];
  conAnticipo.forEach((holders, e) => {
    holders.forEach((idx, n) => {
      const t = autorizados[idx]!;
      const evento = estado.eventos[e]!;
      const gastado = estado.comprobantes
        .filter((c) => c.trabajadorId === t.id && c.eventoId === evento.id && c.origenFondos === 'ANTICIPO')
        .reduce((s, c) => s + (c.monto ?? 0), 0);
      // La mayoría cubre el gasto; algunos quedan cortos para mostrar el control de saldo.
      const objetivo =
        e === 2 && n === 0 ? Math.max(gastado * 0.55, 50_000) : gastado + entre(20_000, 70_000);
      const montoAnticipo = Math.max(Math.ceil(objetivo / 10_000) * 10_000, 60_000);
      programar(
        inicios[e]! - 5,
        (cuando) =>
          anticipos.registrarAnticipo(estado, ctx(FINANZAS, cuando), {
            trabajadorId: t.id,
            eventoId: evento.id,
            fechaEntrega: fechaLocal(cuando),
            monto: montoAnticipo,
            motivo: `Anticipo para gastos de ${evento.nombre}`,
            medio: 'TRANSFERENCIA',
            referencia: `TRX-DEMO-${e + 1}${String(n + 1).padStart(3, '0')}`,
          }),
        idx,
      );
    });
  });

  const dado = new Map(estado.comprobantes.map((c) => [c.id, azar()]));
  for (const c of estado.comprobantes) {
    if (c.estadoTecnico !== 'REGISTRADO' || c.estadoDrive !== 'VERIFICADO' || c.duplicado !== 'NINGUNO')
      continue;
    const recibido = enDias(c.fechaRecepcion.slice(0, 10));
    const revision = recibido + 6;
    const antiguo = revision < -55;
    const medio = !antiguo && recibido < -20;
    if (!antiguo && !medio) continue;
    const x = dado.get(c.id)!;
    // Algunas decisiones de ayer, para mostrar avisos aún en cola.
    if (medio && x >= 0.6 && x < 0.68 && c.origenFondos !== 'ANTICIPO') {
      programar(
        -1,
        (cuando) => comprobantes.aprobar(estado, ctx(FINANZAS, cuando), c.id, { versionEsperada: c.version }),
        entre(0, 120),
      );
    }
    programar(
      revision,
      (cuando) => {
        const f = ctx(FINANZAS, cuando);
        const d = { versionEsperada: c.version };
        if (x < (antiguo ? 0.85 : 0.42)) {
          if (c.origenFondos === 'ANTICIPO') {
            const a = estado.anticipos.find(
              (a) =>
                a.trabajadorId === c.trabajadorId &&
                a.eventoId === c.eventoId &&
                saldoAnticipo(estado, a).saldo >= c.monto!,
            );
            if (a) comprobantes.aprobar(estado, f, c.id, { ...d, anticipoId: a.id });
          } else comprobantes.aprobar(estado, f, c.id, d);
        } else if (x < (antiguo ? 0.9 : 0.47))
          comprobantes.rechazar(estado, f, c.id, {
            ...d,
            motivo: 'El gasto no corresponde al evento informado',
          });
        else if (x < (antiguo ? 0.93 : 0.55))
          comprobantes.observar(
            estado,
            f,
            c.id,
            { ...d, motivo: 'Necesitamos confirmar el motivo del gasto' },
            x > (antiguo ? 0.915 : 0.52),
          );
        else if (x < (antiguo ? 0.94 : 0.6))
          comprobantes.registrarRevision(estado, f, c.id, {
            ...d,
            comentario: 'Pendiente de contrastar con producción',
          });
      },
      entre(0, 200),
    );
    // Reembolsos de gastos propios
    const y = azar();
    programar(
      revision + 3,
      (cuando) => {
        const r = estado.reembolsos.find((r) => r.comprobanteId === c.id);
        if (r && y < (antiguo ? 0.93 : 0.35))
          reembolsos.cambiarReembolso(estado, ctx(FINANZAS, cuando), r.id, 'AUTORIZAR', {
            versionEsperada: r.version,
          });
      },
      220,
    );
    programar(revision + 5, (cuando) => {
      const r = estado.reembolsos.find((r) => r.comprobanteId === c.id);
      if (
        r?.estado === 'AUTORIZADO' &&
        y < (antiguo ? (enDias(c.fechaDocumento!) < -130 ? 0.93 : 0.65) : 0.1)
      ) {
        reembolsos.registrarPago(estado, ctx(FINANZAS, cuando), r.id, {
          versionEsperada: r.version,
          fecha: fechaLocal(cuando),
          monto: r.monto,
          medio: 'TRANSFERENCIA',
          referencia: `PAGO-${r.id}`,
        });
      }
    });
  }
  // Devoluciones y cierre de anticipos del primer y segundo evento.
  [0, 1].forEach((e) => {
    programar(inicios[e]! + 22, (cuando) => {
      const del = estado.anticipos.filter((a) => a.eventoId === estado.eventos[e]!.id);
      del.forEach((a, n) => {
        const { saldo } = saldoAnticipo(estado, a);
        const completa = e === 0 ? n < 3 : n < 1;
        const parcial = Math.floor(saldo / 2000) * 1000;
        const valor = completa ? saldo : e === 1 && n === 1 ? parcial : 0;
        if (valor > 0)
          anticipos.registrarDevolucion(estado, ctx(FINANZAS, cuando), a.id, {
            fecha: fechaLocal(cuando),
            monto: valor,
            medio: 'TRANSFERENCIA',
            referencia: `DEV-DEMO-${a.id}`,
            versionEsperada: a.version,
          });
        if (completa && saldoAnticipo(estado, a).saldo === 0)
          anticipos.cerrarAnticipo(estado, ctx(FINANZAS, cuando), a.id, {
            motivo: 'Rendición completa y saldo en cero',
            versionEsperada: a.version,
          });
      });
    });
  });
  // Cierres de los meses antiguos (20 días después de terminar cada mes).
  const meses = [...new Set(estado.comprobantes.map((c) => mesDe(c.fechaDocumento ?? dia(0))))].sort();
  for (const m of meses) {
    const [a, n] = m.split('-').map(Number) as [number, number];
    const cierre = enDias(new Date(Date.UTC(a, n, 20)).toISOString().slice(0, 10));
    if (cierre > -60) continue;
    programar(
      cierre,
      (cuando) =>
        cerrarPeriodo(estado, ctx(FINANZAS, cuando), m, {
          motivo: 'Cierre mensual revisado',
          confirmaAdvertencias: true,
          versionEsperada: 0,
        }),
      600,
    );
  }

  agenda.sort((a, b) => a.cuando - b.cuando);
  for (const paso of agenda) paso.hacer(new Date(paso.cuando));

  // ----- Envíos SIMULADOS de la historia (nunca se contacta a WhatsApp) -----
  let n = 0;
  for (const aviso of [...estado.notificaciones].sort((a, b) => a.creadoEn.localeCompare(b.creadoEn))) {
    const creado = new Date(aviso.creadoEn);
    if (ahora.getTime() - creado.getTime() < 2 * DIA || aviso.estado !== 'PENDIENTE') continue;
    const cuando = new Date(creado.getTime() + 60_000);
    const [m] = reclamar(estado, ctx(ADMIN, cuando), 1, 'simulador-demo');
    if (!m) continue;
    n++;
    if (n % 61 === 0) continue; // quedará "por verificar"
    registrarResultado(
      estado,
      ctx(ADMIN, cuando),
      m.id,
      n % 29 === 0
        ? {
            token: m.token,
            resultado: 'ERROR_PERMANENTE',
            error: 'Plantilla de WhatsApp no aprobada (simulado)',
          }
        : { token: m.token, resultado: 'ENVIADO', idMensaje: `demo-${m.id}` },
    );
  }
  vencerReclamos(estado, ahora);
  for (const aviso of estado.notificaciones.filter((x) => x.estado === 'FALLIDO').slice(0, 3)) {
    incidencia({
      tipo: 'Falla de WhatsApp',
      severidad: 'MEDIA',
      naturaleza: 'TECNICA',
      descripcion: `No se pudo enviar el aviso ${aviso.id}. La decisión financiera se mantiene.`,
      intentos: aviso.intentos.length,
      trabajadorId: aviso.trabajadorId,
      fecha: aviso.creadoEn,
    });
  }
  for (const i of estado.incidencias.filter((i) => !i.bloqueaAprobacion).slice(0, 3)) {
    i.estado = 'EN_GESTION';
    i.responsable = ADMIN.nombre;
  }
  return estado;
}
