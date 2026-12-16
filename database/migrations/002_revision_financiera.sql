-- ============================================================================
-- HORTA Dashboard · Migración 002 · revision_financiera
-- ESTADO ......: PROPUESTA. No se ejecuta automáticamente ni la usa todavía el dashboard.
-- Objetivo ....: decisión de Finanzas separada del estado técnico del gasto.
-- Requisitos ..: migración 001.
-- Objetos .....: tablas revision_gastos y movimientos_revision y sus controles.
-- Impacto .....: no altera horta_demo.boletas (sin claves foráneas hacia ella; se verifica la existencia al insertar).
-- Repetición ..: se detiene si ya fue aplicada.
-- Reversa .....: reversion/002_revision_financiera_reversa.sql (se niega si ya hay datos).
-- Prueba ......: tests/postgres/migraciones.test.ts (base temporal con datos ficticios).
-- Aplicar .....: psql -v ON_ERROR_STOP=1 -f este_archivo   (previo respaldo)
-- ============================================================================
SET client_encoding TO 'UTF8';
BEGIN;
SET LOCAL lock_timeout = '3s';
DO $g$
BEGIN
  IF current_database() <> 'horta_rendiciones' THEN RAISE EXCEPTION 'HFIN_BD_INCORRECTA'; END IF;
  IF NOT EXISTS (SELECT 1 FROM horta_fin.migraciones WHERE numero = 1) THEN
    RAISE EXCEPTION 'HFIN_FALTA_MIGRACION_001';
  END IF;
  IF EXISTS (SELECT 1 FROM horta_fin.migraciones WHERE numero = 2) THEN
    RAISE EXCEPTION 'HFIN_YA_APLICADA_002';
  END IF;
END
$g$;

CREATE TABLE horta_fin.revision_gastos (
  boleta_id bigint PRIMARY KEY,
  estado text NOT NULL DEFAULT 'PENDIENTE'
    CHECK (estado IN ('PENDIENTE', 'EN_REVISION', 'OBSERVADO', 'APROBADO', 'RECHAZADO')),
  periodo text CHECK (periodo ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  motivo text CHECK (char_length(btrim(motivo)) BETWEEN 5 AND 500),
  usuario text NOT NULL,
  actualizado_el timestamptz NOT NULL DEFAULT now(),
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  CHECK (estado NOT IN ('APROBADO', 'RECHAZADO') OR periodo IS NOT NULL),
  CHECK (estado NOT IN ('OBSERVADO', 'RECHAZADO') OR motivo IS NOT NULL)
);
CREATE INDEX revision_estado_ix ON horta_fin.revision_gastos (estado, periodo);
CREATE TABLE horta_fin.movimientos_revision (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  boleta_id bigint NOT NULL REFERENCES horta_fin.revision_gastos (boleta_id),
  estado_anterior text,
  estado_nuevo text NOT NULL,
  periodo text,
  motivo text,
  usuario text NOT NULL,
  fecha timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER movimientos_inmutables BEFORE UPDATE OR DELETE OR TRUNCATE ON horta_fin.movimientos_revision
  FOR EACH STATEMENT EXECUTE FUNCTION horta_fin.solo_anexar();
CREATE TRIGGER revision_sin_borrado BEFORE DELETE OR TRUNCATE ON horta_fin.revision_gastos
  FOR EACH STATEMENT EXECUTE FUNCTION horta_fin.solo_anexar();

CREATE FUNCTION horta_fin.controlar_revision() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NOT EXISTS (SELECT 1 FROM horta_demo.boletas b WHERE b.id = NEW.boleta_id) THEN
      RAISE EXCEPTION 'HFIN_GASTO_NO_REGISTRADO';
    END IF;
    NEW.version := 1;
  ELSE
    IF NEW.boleta_id <> OLD.boleta_id THEN RAISE EXCEPTION 'HFIN_IDENTIDAD_INMUTABLE'; END IF;
    IF NEW.version <> OLD.version + 1 THEN RAISE EXCEPTION 'HFIN_CONFLICTO_VERSION'; END IF;
    IF OLD.estado IN ('APROBADO', 'RECHAZADO') THEN
      -- Una decisión solo se deshace volviendo a PENDIENTE, con motivo.
      IF NEW.estado <> 'PENDIENTE' OR NEW.motivo IS NULL THEN RAISE EXCEPTION 'HFIN_REVERSA_REQUERIDA'; END IF;
    END IF;
  END IF;
  NEW.actualizado_el := now();
  RETURN NEW;
END
$f$;
CREATE TRIGGER revision_controles BEFORE INSERT OR UPDATE ON horta_fin.revision_gastos
  FOR EACH ROW EXECUTE FUNCTION horta_fin.controlar_revision();

CREATE FUNCTION horta_fin.historiar_revision() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
  INSERT INTO horta_fin.movimientos_revision (boleta_id, estado_anterior, estado_nuevo, periodo, motivo, usuario)
  VALUES (NEW.boleta_id, CASE WHEN TG_OP = 'UPDATE' THEN OLD.estado END, NEW.estado, NEW.periodo, NEW.motivo, NEW.usuario);
  RETURN NULL;
END
$f$;
CREATE TRIGGER revision_historial AFTER INSERT OR UPDATE ON horta_fin.revision_gastos
  FOR EACH ROW EXECUTE FUNCTION horta_fin.historiar_revision();

INSERT INTO horta_fin.migraciones(numero, nombre) VALUES (2, 'revision_financiera');
COMMIT;
