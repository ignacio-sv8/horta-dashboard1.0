-- ============================================================================
-- HORTA Dashboard · Migración 006 · notificaciones
-- ESTADO ......: PROPUESTA. No se ejecuta automáticamente ni la usa todavía el dashboard.
-- Objetivo ....: cola transaccional de avisos del dashboard, separada de horta_demo.salida_wa.
-- Requisitos ..: migración 005.
-- Objetos .....: tabla notificaciones, intentos y funciones reclamar_notificaciones y resultado_notificacion.
-- Impacto .....: no toca la cola existente ni envía mensajes.
-- Repetición ..: se detiene si ya fue aplicada.
-- Reversa .....: reversion/006_notificaciones_reversa.sql (se niega si ya hay datos).
-- Prueba ......: tests/postgres/migraciones.test.ts (base temporal con datos ficticios).
-- Aplicar .....: psql -v ON_ERROR_STOP=1 -f este_archivo   (previo respaldo)
-- ============================================================================
SET client_encoding TO 'UTF8';
BEGIN;
SET LOCAL lock_timeout = '3s';
DO $g$
BEGIN
  IF current_database() <> 'horta_rendiciones' THEN RAISE EXCEPTION 'HFIN_BD_INCORRECTA'; END IF;
  IF NOT EXISTS (SELECT 1 FROM horta_fin.migraciones WHERE numero = 5) THEN
    RAISE EXCEPTION 'HFIN_FALTA_MIGRACION_005';
  END IF;
  IF EXISTS (SELECT 1 FROM horta_fin.migraciones WHERE numero = 6) THEN
    RAISE EXCEPTION 'HFIN_YA_APLICADA_006';
  END IF;
END
$g$;

CREATE TABLE horta_fin.notificaciones (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  clave text NOT NULL UNIQUE,
  tipo text NOT NULL,
  trabajador_id bigint NOT NULL,
  entidad text NOT NULL,
  entidad_id text NOT NULL,
  mensaje text NOT NULL CHECK (char_length(mensaje) BETWEEN 1 AND 4000),
  variables jsonb NOT NULL DEFAULT '{}',
  estado text NOT NULL DEFAULT 'PENDIENTE'
    CHECK (estado IN ('PENDIENTE', 'EN_PROCESO', 'ENVIADO', 'FALLIDO', 'POR_VERIFICAR', 'CANCELADO')),
  intentos integer NOT NULL DEFAULT 0,
  proximo_intento timestamptz NOT NULL DEFAULT now(),
  reclamo_token text,
  reclamo_expira timestamptz,
  id_mensaje_proveedor text,
  error text,
  creado_el timestamptz NOT NULL DEFAULT now(),
  enviado_el timestamptz
);
CREATE INDEX notificaciones_pendientes_ix ON horta_fin.notificaciones (proximo_intento, id) WHERE estado = 'PENDIENTE';
CREATE TABLE horta_fin.notificaciones_intentos (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  notificacion_id bigint NOT NULL REFERENCES horta_fin.notificaciones (id),
  resultado text NOT NULL CHECK (resultado IN ('ENVIADO', 'ERROR_TEMPORAL', 'ERROR_PERMANENTE')),
  error text,
  fecha timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER intentos_inmutables BEFORE UPDATE OR DELETE OR TRUNCATE ON horta_fin.notificaciones_intentos
  FOR EACH STATEMENT EXECUTE FUNCTION horta_fin.solo_anexar();

CREATE FUNCTION horta_fin.reclamar_notificaciones(p_limite integer, p_token text) RETURNS SETOF horta_fin.notificaciones
LANGUAGE plpgsql AS $f$
BEGIN
  IF char_length(COALESCE(p_token, '')) < 16 OR p_limite NOT BETWEEN 1 AND 50 THEN RAISE EXCEPTION 'HFIN_RECLAMO_INVALIDO'; END IF;
  -- Un reclamo vencido no se reenvía solo: el mensaje pudo haber salido.
  UPDATE horta_fin.notificaciones SET estado = 'POR_VERIFICAR', error = 'Sin resultado del envío. Verificar antes de reintentar.'
   WHERE estado = 'EN_PROCESO' AND reclamo_expira <= now();
  RETURN QUERY
  UPDATE horta_fin.notificaciones n
     SET estado = 'EN_PROCESO', reclamo_token = p_token, reclamo_expira = now() + interval '5 minutes'
   WHERE n.id IN (SELECT c.id FROM horta_fin.notificaciones c
                   WHERE c.estado = 'PENDIENTE' AND c.proximo_intento <= now()
                   ORDER BY c.id LIMIT p_limite FOR UPDATE SKIP LOCKED)
  RETURNING n.*;
END
$f$;

CREATE FUNCTION horta_fin.resultado_notificacion(p_id bigint, p_token text, p_resultado text, p_id_mensaje text, p_error text)
RETURNS text LANGUAGE plpgsql AS $f$
DECLARE n horta_fin.notificaciones%ROWTYPE; v_estado text;
BEGIN
  SELECT * INTO n FROM horta_fin.notificaciones WHERE id = p_id FOR UPDATE;
  IF NOT FOUND OR n.reclamo_token IS DISTINCT FROM p_token THEN RAISE EXCEPTION 'HFIN_RECLAMO_AJENO'; END IF;
  IF n.estado = 'ENVIADO' AND p_resultado = 'ENVIADO' THEN RETURN n.estado; END IF;
  IF n.estado NOT IN ('EN_PROCESO', 'POR_VERIFICAR') THEN RAISE EXCEPTION 'HFIN_SIN_ENVIO_PENDIENTE'; END IF;
  INSERT INTO horta_fin.notificaciones_intentos (notificacion_id, resultado, error) VALUES (p_id, p_resultado, left(p_error, 300));
  v_estado := CASE WHEN p_resultado = 'ENVIADO' THEN 'ENVIADO'
                   WHEN p_resultado = 'ERROR_TEMPORAL' AND n.intentos + 1 < 5 THEN 'PENDIENTE'
                   ELSE 'FALLIDO' END;
  UPDATE horta_fin.notificaciones SET estado = v_estado, intentos = n.intentos + 1,
    enviado_el = CASE WHEN v_estado = 'ENVIADO' THEN now() END,
    id_mensaje_proveedor = p_id_mensaje,
    error = CASE WHEN v_estado <> 'ENVIADO' THEN left(p_error, 300) END,
    proximo_intento = now() + make_interval(mins => LEAST(60, power(2, n.intentos + 1)::integer))
  WHERE id = p_id;
  RETURN v_estado;
END
$f$;
REVOKE ALL ON FUNCTION horta_fin.reclamar_notificaciones(integer, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION horta_fin.resultado_notificacion(bigint, text, text, text, text) FROM PUBLIC;

INSERT INTO horta_fin.migraciones(numero, nombre) VALUES (6, 'notificaciones');
COMMIT;
