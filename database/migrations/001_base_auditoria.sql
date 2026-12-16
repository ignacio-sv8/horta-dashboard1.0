-- ============================================================================
-- HORTA Dashboard · Migración 001 · base_auditoria
-- ESTADO ......: PROPUESTA. No se ejecuta automáticamente ni la usa todavía el dashboard.
-- Objetivo ....: esquema propio, registro de migraciones y auditoría de solo anexado.
-- Requisitos ..: base horta_rendiciones con horta_demo.
-- Objetos .....: esquema horta_fin, tablas migraciones y auditoria, función solo_anexar.
-- Impacto .....: ninguno sobre horta_demo.
-- Repetición ..: se detiene si ya fue aplicada.
-- Reversa .....: reversion/001_base_auditoria_reversa.sql (se niega si ya hay datos).
-- Prueba ......: tests/postgres/migraciones.test.ts (base temporal con datos ficticios).
-- Aplicar .....: psql -v ON_ERROR_STOP=1 -f este_archivo   (previo respaldo)
-- ============================================================================
SET client_encoding TO 'UTF8';
BEGIN;
SET LOCAL lock_timeout = '3s';
DO $g$
BEGIN
  IF current_database() <> 'horta_rendiciones' THEN RAISE EXCEPTION 'HFIN_BD_INCORRECTA'; END IF;
  IF to_regnamespace('horta_fin') IS NOT NULL THEN
    RAISE EXCEPTION 'HFIN_YA_APLICADA_001';
  END IF;
  IF to_regclass('horta_demo.boletas') IS NULL THEN
    RAISE EXCEPTION 'HFIN_FALTA_HORTA_DEMO';
  END IF;
END
$g$;

CREATE SCHEMA horta_fin;
REVOKE ALL ON SCHEMA horta_fin FROM PUBLIC;
CREATE TABLE horta_fin.migraciones (
  numero integer PRIMARY KEY,
  nombre text NOT NULL,
  aplicada_el timestamptz NOT NULL DEFAULT now(),
  aplicada_por text NOT NULL DEFAULT session_user
);
CREATE FUNCTION horta_fin.solo_anexar() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
  RAISE EXCEPTION 'HFIN_HISTORIAL_INMUTABLE: % no admite %', TG_TABLE_NAME, TG_OP;
END
$f$;
CREATE TABLE horta_fin.auditoria (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  fecha timestamptz NOT NULL DEFAULT now(),
  usuario_id text NOT NULL,
  usuario text NOT NULL,
  rol text NOT NULL,
  accion text NOT NULL,
  entidad text NOT NULL,
  entidad_id text NOT NULL,
  anterior jsonb,
  nuevo jsonb,
  motivo text,
  resultado text NOT NULL CHECK (resultado IN ('OK', 'RECHAZADO')),
  correlacion_id text NOT NULL
);
CREATE INDEX auditoria_entidad_ix ON horta_fin.auditoria (entidad, entidad_id, id);
CREATE TRIGGER auditoria_inmutable BEFORE UPDATE OR DELETE OR TRUNCATE ON horta_fin.auditoria
  FOR EACH STATEMENT EXECUTE FUNCTION horta_fin.solo_anexar();

INSERT INTO horta_fin.migraciones(numero, nombre) VALUES (1, 'base_auditoria');
COMMIT;
