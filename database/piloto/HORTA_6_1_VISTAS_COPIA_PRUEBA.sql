-- HORTA etapa 6.1: instalar SOLO en copia horta_dashboard_prueba.
-- Vistas originales de Claude 1.0.0. No modifica horta_demo ni la base operativa.
-- Rol dedicado queda NOLOGIN hasta configurar su clave localmente.
ROLLBACK;
-- ============================================================================
-- HORTA Dashboard · Vistas de contrato de SOLO LECTURA sobre horta_demo
--
-- Objetivo .......: exponer al dashboard los datos que ya produce HORTA IA, con
--                   nombres estables, sin que la aplicación lea las tablas.
-- Basado en ......: volcado de estructura de horta_demo del 27-11-2026.
-- Requisitos .....: base horta_dashboard_prueba con el esquema horta_demo; ejecutar con
--                   un administrador (psql -v ON_ERROR_STOP=1 -f este_archivo).
-- Objetos nuevos .: esquema horta_dash y 6 vistas. Nada más.
-- Impacto ........: ninguno sobre horta_demo (no altera tablas, funciones ni datos).
--                   Las vistas se evalúan con los permisos de su propietario.
-- Repetición .....: se detiene si horta_dash ya existe.
-- Reversa ........: 09_reversa_vistas.sql
-- Prueba aislada .: tests/postgres/ (base local con datos ficticios).
-- NO se ejecuta automáticamente. Revise y respalde antes de aplicarlo.
-- ============================================================================
SET client_encoding TO 'UTF8';
BEGIN;
SET LOCAL lock_timeout = '3s';

DO $guardia$
BEGIN
  IF current_database() <> 'horta_dashboard_prueba' THEN
    RAISE EXCEPTION 'HDASH_BD_INCORRECTA: base actual %', current_database();
  END IF;
  IF to_regclass('horta_demo.boletas') IS NULL OR to_regclass('horta_demo.lote_comprobantes') IS NULL
     OR to_regclass('horta_demo.salida_wa') IS NULL OR to_regclass('horta_demo.incidencias_finanzas') IS NULL THEN
    RAISE EXCEPTION 'HDASH_ESQUEMA_INCOMPLETO: faltan tablas de horta_demo';
  END IF;
  IF to_regnamespace('horta_dash') IS NOT NULL THEN
    RAISE EXCEPTION 'HDASH_YA_INSTALADO: el esquema horta_dash ya existe';
  END IF;
END
$guardia$;

CREATE SCHEMA horta_dash;
COMMENT ON SCHEMA horta_dash IS 'Contrato de solo lectura del dashboard HORTA';

CREATE VIEW horta_dash.v_areas AS
SELECT a.id::text AS id, a.nombre, COALESCE(a.activo, false) AS activa
  FROM horta_demo.maestro_areas a;

CREATE VIEW horta_dash.v_trabajadores AS
SELECT w.id::text AS id,
       w.nombre_completo AS nombre,
       w.telefono_whatsapp AS telefono,
       w.area_id::text AS area_id,
       w.estado,
       COALESCE(w.registrado_el, w.autorizado_el) AS fecha_solicitud,
       u.ultima AS ultima_interaccion
  FROM horta_demo.maestro_trabajadores w
  LEFT JOIN (SELECT split_part(e.session_id, ':', 3) AS telefono, max(e.creado_el) AS ultima
               FROM horta_demo.entrada_wa e
              GROUP BY 1) u ON u.telefono = w.telefono_whatsapp;

CREATE VIEW horta_dash.v_eventos AS
SELECT e.id::text AS id, e.codigo, e.nombre, e.fecha_inicio, e.fecha_termino,
       COALESCE(e.rendiciones_abiertas, false) AS abierto
  FROM horta_demo.maestro_eventos e;

-- Un comprobante aparece UNA sola vez:
--   a) cada gasto registrado (boletas), y
--   b) cada comprobante de lote que todavía no tiene boleta (excluye los retirados y
--      los de lotes cancelados).
-- Identificador: C-<lote_comprobantes.id> (se mantiene al registrarse) o B-<boletas.id>
-- para registros anteriores al flujo por lotes.
CREATE VIEW horta_dash.v_comprobantes AS
WITH origen AS (
  SELECT COALESCE('C-' || b.lote_comprobante_id::text, 'B-' || b.id::text) AS id,
         true AS registrado,
         b.id AS boleta_id,
         b.lote_id,
         b.maestro_trabajador_id AS trabajador,
         b.area AS area_nombre,
         b.maestro_evento_id AS evento,
         to_char(b.fecha_documento, 'YYYY-MM-DD') AS fecha_texto,
         COALESCE(c.creado_el, b.creado_el) AS recibido,
         b.creado_el AS registrado_el,
         b.tipo_documento AS tipo_texto,
         b.comercio,
         b.rut_emisor,
         b.folio,
         c.categoria,
         b.motivo,
         b.medio_pago,
         b.monto_total_clp AS monto,
         'REGISTRADO'::text AS estado_lote,
         c.respaldo_verificado_el IS NOT NULL AND c.respaldo_sha256 = c.foto_sha256 AS respaldo_ok,
         c.respaldo_ultimo_error,
         b.sheets_pendiente,
         b.sheets_sincronizado_el,
         b.sheets_intentos,
         b.alerta_duplicado AS coincidencias,
         b.validacion,
         b.archivo_drive_id
    FROM horta_demo.boletas b
    LEFT JOIN horta_demo.lote_comprobantes c ON c.id = b.lote_comprobante_id
  UNION ALL
  SELECT 'C-' || c.id::text,
         false,
         NULL::bigint,
         c.lote_id,
         c.maestro_trabajador_id,
         NULL::text,
         c.maestro_evento_id,
         c.ocr ->> 'fecha_documento',
         c.creado_el,
         NULL::timestamptz,
         c.ocr ->> 'tipo_documento',
         c.ocr ->> 'comercio',
         c.ocr ->> 'rut_emisor',
         c.ocr ->> 'folio',
         c.categoria,
         c.motivo,
         c.medio_pago,
         CASE WHEN c.ocr ->> 'monto_total_clp' ~ '^[1-9][0-9]{0,14}$'
              THEN (c.ocr ->> 'monto_total_clp')::bigint END,
         c.estado,
         c.respaldo_verificado_el IS NOT NULL AND c.respaldo_sha256 = c.foto_sha256,
         c.respaldo_ultimo_error,
         NULL::boolean,
         NULL::timestamptz,
         0,
         c.coincidencias,
         c.validacion,
         c.archivo_drive_id
    FROM horta_demo.lote_comprobantes c
    JOIN horta_demo.lotes_rendiciones l ON l.id = c.lote_id
   WHERE c.estado <> 'RETIRADO'
     AND (l.estado <> 'CANCELADO' OR c.estado = 'REGISTRADO')
     AND NOT EXISTS (SELECT 1 FROM horta_demo.boletas b WHERE b.lote_comprobante_id = c.id)
)
SELECT o.id,
       CASE WHEN o.lote_id IS NOT NULL THEN 'L-' || o.lote_id::text ELSE 'SL-' || o.boleta_id::text END AS rendicion_id,
       COALESCE(o.trabajador::text, '0') AS trabajador_id,
       COALESCE(ah.id::text, w.area_id::text, '0') AS area_id,
       o.evento::text AS evento_id,
       -- Una fecha de OCR imposible se entrega vacía en vez de romper la consulta.
       CASE WHEN o.fecha_texto ~ '^(19|20)[0-9]{2}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$' THEN
         CASE WHEN substr(o.fecha_texto, 9, 2)::int <= extract(day FROM
                (make_date(substr(o.fecha_texto, 1, 4)::int, substr(o.fecha_texto, 6, 2)::int, 1)
                 + interval '1 month' - interval '1 day'))
              THEN make_date(substr(o.fecha_texto, 1, 4)::int, substr(o.fecha_texto, 6, 2)::int,
                             substr(o.fecha_texto, 9, 2)::int) END
       END AS fecha_documento,
       o.recibido AS fecha_recepcion,
       o.registrado_el AS fecha_registro,
       CASE WHEN o.tipo_texto ILIKE '%peaje%' THEN 'PEAJE'
            WHEN o.tipo_texto ILIKE '%factura%' THEN 'FACTURA'
            WHEN o.tipo_texto ILIKE '%boleta%' THEN 'BOLETA'
            ELSE 'OTRO' END AS tipo_documento,
       COALESCE(NULLIF(btrim(o.comercio), ''), 'Sin identificar') AS comercio,
       NULLIF(btrim(o.rut_emisor), '') AS rut_emisor,
       NULLIF(btrim(o.folio), '') AS folio,
       CASE o.categoria
            WHEN 'combustible' THEN 'Combustible' WHEN 'alimentacion' THEN 'Alimentación'
            WHEN 'peajes' THEN 'Peajes' WHEN 'traslados' THEN 'Traslados'
            WHEN 'estacionamiento' THEN 'Estacionamiento' WHEN 'ferreteria' THEN 'Ferretería'
            WHEN 'alojamiento' THEN 'Alojamiento' WHEN 'insumos' THEN 'Insumos'
            WHEN 'servicios' THEN 'Servicios' WHEN 'otros' THEN 'Otros'
            ELSE 'Sin categoría' END AS categoria,
       o.motivo,
       CASE WHEN o.medio_pago ILIKE '%propio%' THEN 'PROPIO'
            WHEN o.medio_pago ILIKE '%anticipo%' THEN 'ANTICIPO'
            WHEN o.medio_pago ILIKE '%empresa%' THEN 'EMPRESA'
            ELSE 'SIN_DEFINIR' END AS origen_fondos,
       o.monto,
       CASE WHEN o.registrado THEN 'REGISTRADO'
            WHEN o.estado_lote = 'RECIBIDO' THEN 'RECIBIDO'
            WHEN o.estado_lote IN ('RESGUARDADO', 'PROCESANDO', 'REINTENTO') THEN 'PENDIENTE_LECTURA'
            WHEN o.estado_lote IN ('PENDIENTE_DATOS', 'LISTO_REVISION') THEN 'PENDIENTE_INFORMACION'
            ELSE 'CON_PROBLEMAS' END AS estado_tecnico,
       CASE WHEN o.respaldo_ok THEN 'VERIFICADO'
            WHEN o.estado_lote = 'INTERVENCION' AND o.respaldo_ultimo_error IS NOT NULL THEN 'NO_DISPONIBLE'
            ELSE 'PENDIENTE' END AS estado_drive,
       CASE WHEN o.registrado AND o.sheets_pendiente IS FALSE AND o.sheets_sincronizado_el IS NOT NULL THEN 'SINCRONIZADO'
            WHEN o.registrado AND o.sheets_pendiente AND o.sheets_intentos >= 5 THEN 'ERROR'
            ELSE 'PENDIENTE' END AS estado_sheets,
       CASE WHEN o.estado_lote = 'BLOQUEADO' THEN 'FUERTE'
            WHEN o.estado_lote = 'DUPLICADO_POSIBLE' THEN 'POSIBLE'
            WHEN o.registrado AND jsonb_typeof(o.coincidencias) = 'array' AND o.coincidencias <> '[]'::jsonb THEN 'POSIBLE'
            ELSE 'NINGUNO' END AS duplicado,
       CASE
         WHEN o.coincidencias -> 0 ->> 'lote_comprobante_id' ~ '^[0-9]{1,18}$'
           THEN 'C-' || (o.coincidencias -> 0 ->> 'lote_comprobante_id')
         ELSE (SELECT COALESCE('C-' || d.lote_comprobante_id::text, 'B-' || d.id::text)
                 FROM horta_demo.boletas d
                WHERE d.id = CASE WHEN o.coincidencias -> 0 ->> 'boleta_id' ~ '^[0-9]{1,18}$'
                                  THEN (o.coincidencias -> 0 ->> 'boleta_id')::bigint END)
       END AS duplicado_de,
       (SELECT max(f.confirmado_el) FROM horta_demo.confirmaciones_lote_15 f
         WHERE 'C-' || f.comprobante_id::text = o.id) AS confirmacion_trabajador,
       NULLIF(concat_ws(' · ',
         CASE WHEN o.estado_lote = 'INTERVENCION' THEN 'Requiere intervención de Administración.' END,
         CASE WHEN o.estado_lote = 'REGISTRADO' AND NOT o.registrado
              THEN 'Marcado como registrado, pero sin gasto asociado: requiere conciliación.' END,
         (SELECT string_agg(left(x.v ->> 'detalle', 200), ' · ' ORDER BY x.n)
            FROM jsonb_array_elements(CASE WHEN jsonb_typeof(o.validacion -> 'observaciones') = 'array'
                                           THEN o.validacion -> 'observaciones' ELSE '[]'::jsonb END)
                 WITH ORDINALITY AS x(v, n)
           WHERE x.n <= 8)
       ), '') AS observaciones,
       CASE WHEN o.archivo_drive_id ~ '^[A-Za-z0-9_-]{10,}$'
            THEN 'https://drive.google.com/file/d/' || o.archivo_drive_id || '/view' END AS drive_url
  FROM origen o
  LEFT JOIN horta_demo.maestro_trabajadores w ON w.id = o.trabajador
  -- boletas guarda el nombre del área vigente al registrar el gasto.
  LEFT JOIN horta_demo.maestro_areas ah ON ah.nombre = o.area_nombre;

-- incidencias_finanzas no registra resolución: todas se entregan como ABIERTA.
CREATE VIEW horta_dash.v_incidencias AS
WITH base AS (
  SELECT i.*,
         split_part(i.clave, ':', 1) AS prefijo,
         CASE WHEN split_part(i.clave, ':', 2) ~ '^[0-9]{1,18}$'
              THEN split_part(i.clave, ':', 2)::bigint END AS referencia
    FROM horta_demo.incidencias_finanzas i
), vinculo AS (
  SELECT b.*,
         COALESCE(
           CASE WHEN b.prefijo LIKE 'lote-%' THEN b.referencia END,
           (SELECT c.id FROM horta_demo.errores_tecnicos e
              JOIN horta_demo.lote_comprobantes c ON c.entrada_id = e.entrada_id
             WHERE b.prefijo = 'err' AND e.id = b.referencia),
           (SELECT c.id FROM horta_demo.duplicados_preventivos d
              JOIN horta_demo.lote_comprobantes c ON c.entrada_id = d.entrada_id
             WHERE b.prefijo = 'sha' AND d.id = b.referencia)
         ) AS lote_comprobante,
         (SELECT d.maestro_trabajador_id FROM horta_demo.intentos_duplicados d
           WHERE b.prefijo = 'dup' AND d.id = b.referencia) AS trabajador_dup
    FROM base b
)
SELECT 'I-' || v.id::text AS id,
       initcap(lower(replace(v.codigo, '_', ' '))) AS tipo,
       CASE v.semaforo WHEN 'ROJO' THEN 'ALTA' ELSE 'MEDIA' END AS severidad,
       CASE WHEN v.origen = 'DOCUMENTOS' THEN 'DOCUMENTAL' ELSE 'TECNICA' END AS naturaleza,
       v.creado_el AS fecha,
       COALESCE(c.maestro_trabajador_id, v.trabajador_dup)::text AS trabajador_id,
       c.maestro_evento_id::text AS evento_id,
       cv.id AS comprobante_id,
       'ABIERTA'::text AS estado,
       0 AS intentos,
       false AS bloquea_aprobacion,
       v.detalle AS descripcion
  FROM vinculo v
  LEFT JOIN horta_demo.lote_comprobantes c ON c.id = v.lote_comprobante
  LEFT JOIN horta_dash.v_comprobantes cv ON cv.id = 'C-' || c.id::text;

-- Cola de salida existente, solo para consulta. No expone el número de destino.
-- INTERVENCION se muestra como "por verificar": no consta si el mensaje salió.
CREATE VIEW horta_dash.v_notificaciones AS
SELECT 'W-' || s.id::text AS id,
       CASE WHEN s.clave LIKE 'aviso183:%' THEN 'AVISO_AUTOMATICO'
            WHEN s.clave LIKE 'entrada:%' THEN 'RESPUESTA_ASISTENTE'
            ELSE 'MENSAJE_WHATSAPP' END AS tipo,
       COALESCE(w.id::text, '0') AS trabajador_id,
       s.mensaje,
       CASE s.estado WHEN 'PROCESANDO' THEN 'EN_PROCESO' WHEN 'ENVIADO' THEN 'ENVIADO'
                     WHEN 'INTERVENCION' THEN 'POR_VERIFICAR' ELSE 'PENDIENTE' END AS estado,
       s.creado_el AS creado_en,
       s.enviado_el AS enviado_en,
       s.intentos,
       CASE WHEN s.estado = 'INTERVENCION' THEN 'Requiere intervención: se agotaron los intentos.'
            WHEN s.estado = 'REINTENTO' THEN 'En espera de un nuevo intento.' END AS error
  FROM horta_demo.salida_wa s
  LEFT JOIN horta_demo.maestro_trabajadores w ON w.telefono_whatsapp = s.destinatario;


DO $g$
BEGIN
  IF current_database() <> 'horta_dashboard_prueba' THEN RAISE EXCEPTION 'HDASH_BD_INCORRECTA'; END IF;
  IF to_regnamespace('horta_dash') IS NULL THEN RAISE EXCEPTION 'HDASH_FALTAN_VISTAS'; END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'horta_dash_prueba_lectura') THEN RAISE EXCEPTION 'HDASH_ROL_YA_EXISTE'; END IF;
END
$g$;

CREATE ROLE horta_dash_prueba_lectura NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS
  CONNECTION LIMIT 5;
ALTER ROLE horta_dash_prueba_lectura SET default_transaction_read_only = on;
ALTER ROLE horta_dash_prueba_lectura SET statement_timeout = '15s';
GRANT CONNECT ON DATABASE horta_dashboard_prueba TO horta_dash_prueba_lectura;
GRANT USAGE ON SCHEMA horta_dash TO horta_dash_prueba_lectura;
GRANT SELECT ON horta_dash.v_areas, horta_dash.v_trabajadores, horta_dash.v_eventos,
  horta_dash.v_comprobantes, horta_dash.v_incidencias, horta_dash.v_notificaciones TO horta_dash_prueba_lectura;


REVOKE ALL ON SCHEMA horta_dash FROM PUBLIC;
DO $verificar$
DECLARE n_base bigint; n_vista bigint; total_base numeric; total_vista numeric;
BEGIN
 SELECT count(*),coalesce(sum(monto_total_clp),0) INTO n_base,total_base FROM horta_demo.boletas;
 SELECT count(*),coalesce(sum(monto),0) INTO n_vista,total_vista FROM horta_dash.v_comprobantes WHERE estado_tecnico='REGISTRADO';
 IF n_base IS DISTINCT FROM n_vista OR total_base IS DISTINCT FROM total_vista THEN
   RAISE EXCEPTION 'HDASH_NO_CUADRAN_GASTOS: base % / %, vista % / %', n_base,total_base,n_vista,total_vista;
 END IF;
 IF EXISTS (SELECT id FROM horta_dash.v_comprobantes GROUP BY id HAVING count(*)>1) THEN RAISE EXCEPTION 'HDASH_ID_DUPLICADO'; END IF;
 IF has_schema_privilege('horta_dash_prueba_lectura','horta_demo','USAGE') OR has_schema_privilege('horta_dash_prueba_lectura','horta_dash','CREATE') THEN RAISE EXCEPTION 'HDASH_PERMISOS_EXCESIVOS'; END IF;
 RAISE NOTICE 'CONCILIACION OK: % gastos por % CLP',n_base,total_base;
END $verificar$;
-- Comprobar todas las consultas de lectura con el rol de servicio, sin activar su login.
SET LOCAL ROLE horta_dash_prueba_lectura;
SELECT 'areas' AS vista,count(to_jsonb(v)) AS filas FROM horta_dash.v_areas v
UNION ALL SELECT 'trabajadores',count(to_jsonb(v)) FROM horta_dash.v_trabajadores v
UNION ALL SELECT 'eventos',count(to_jsonb(v)) FROM horta_dash.v_eventos v
UNION ALL SELECT 'comprobantes',count(to_jsonb(v)) FROM horta_dash.v_comprobantes v
UNION ALL SELECT 'incidencias',count(to_jsonb(v)) FROM horta_dash.v_incidencias v
UNION ALL SELECT 'notificaciones',count(to_jsonb(v)) FROM horta_dash.v_notificaciones v;
RESET ROLE;
COMMIT;
SELECT current_database() AS base_prueba, count(*) AS registrados,coalesce(sum(monto),0) AS total_clp
FROM horta_dash.v_comprobantes WHERE estado_tecnico='REGISTRADO';
