/** Consultas fijas sobre las vistas de contrato (esquema horta_dash). Sin parámetros ni SQL dinámico. */
const ts = (c: string) => `to_char(${c} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS ${c}`;
const f = (c: string) => `to_char(${c}, 'YYYY-MM-DD') AS ${c}`;

export const CONSULTAS = {
  areas: 'SELECT id, nombre, activa FROM horta_dash.v_areas',
  trabajadores: `SELECT id, nombre, telefono, area_id, estado, ${ts('fecha_solicitud')}, ${ts('ultima_interaccion')} FROM horta_dash.v_trabajadores`,
  eventos: `SELECT id, codigo, nombre, ${f('fecha_inicio')}, ${f('fecha_termino')}, abierto FROM horta_dash.v_eventos`,
  comprobantes: `SELECT id, rendicion_id, trabajador_id, area_id, evento_id, ${f('fecha_documento')}, ${ts('fecha_recepcion')}, ${ts('fecha_registro')}, tipo_documento, comercio, rut_emisor, folio, categoria, motivo, origen_fondos, monto::text AS monto, estado_tecnico, estado_drive, estado_sheets, duplicado, duplicado_de, ${ts('confirmacion_trabajador')}, observaciones, drive_url FROM horta_dash.v_comprobantes`,
  incidencias: `SELECT id, tipo, severidad, naturaleza, ${ts('fecha')}, trabajador_id, evento_id, comprobante_id, estado, intentos, bloquea_aprobacion, descripcion FROM horta_dash.v_incidencias`,
  notificaciones: `SELECT id, tipo, trabajador_id, mensaje, estado, ${ts('creado_en')}, ${ts('enviado_en')}, intentos, error FROM horta_dash.v_notificaciones`,
} as const;

export type NombreConsulta = keyof typeof CONSULTAS;
export type Filas = Record<NombreConsulta, Record<string, unknown>[]>;
