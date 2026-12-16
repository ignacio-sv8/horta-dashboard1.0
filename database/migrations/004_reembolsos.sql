-- ============================================================================
-- HORTA Dashboard · Migración 004 · reembolsos
-- ESTADO ......: PROPUESTA. No se ejecuta automáticamente ni la usa todavía el dashboard.
-- Objetivo ....: obligaciones de reembolso y registro de pagos sin duplicidad. No transfiere dinero.
-- Requisitos ..: migración 003.
-- Objetos .....: tablas reembolsos y pagos y sus controles.
-- Impacto .....: solo lectura de horta_demo.
-- Repetición ..: se detiene si ya fue aplicada.
-- Reversa .....: reversion/004_reembolsos_reversa.sql (se niega si ya hay datos).
-- Prueba ......: tests/postgres/migraciones.test.ts (base temporal con datos ficticios).
-- Aplicar .....: psql -v ON_ERROR_STOP=1 -f este_archivo   (previo respaldo)
-- ============================================================================
SET client_encoding TO 'UTF8';
BEGIN;
SET LOCAL lock_timeout = '3s';
DO $g$
BEGIN
  IF current_database() <> 'horta_rendiciones' THEN RAISE EXCEPTION 'HFIN_BD_INCORRECTA'; END IF;
  IF NOT EXISTS (SELECT 1 FROM horta_fin.migraciones WHERE numero = 3) THEN
    RAISE EXCEPTION 'HFIN_FALTA_MIGRACION_003';
  END IF;
  IF EXISTS (SELECT 1 FROM horta_fin.migraciones WHERE numero = 4) THEN
    RAISE EXCEPTION 'HFIN_YA_APLICADA_004';
  END IF;
END
$g$;

CREATE TABLE horta_fin.reembolsos (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  boleta_id bigint NOT NULL REFERENCES horta_fin.revision_gastos (boleta_id),
  trabajador_id bigint NOT NULL,
  monto bigint NOT NULL CHECK (monto > 0),
  estado text NOT NULL DEFAULT 'PENDIENTE_AUTORIZACION'
    CHECK (estado IN ('PENDIENTE_AUTORIZACION', 'AUTORIZADO', 'PAGADO', 'OBSERVADO', 'RECHAZADO', 'ANULADO')),
  usuario text NOT NULL,
  creado_el timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX reembolsos_vigente_uq ON horta_fin.reembolsos (boleta_id) WHERE estado NOT IN ('RECHAZADO', 'ANULADO');
CREATE TABLE horta_fin.pagos (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  reembolso_id bigint NOT NULL REFERENCES horta_fin.reembolsos (id),
  fecha date NOT NULL,
  monto bigint NOT NULL CHECK (monto > 0),
  medio text NOT NULL CHECK (medio IN ('TRANSFERENCIA', 'EFECTIVO', 'VALE_VISTA', 'OTRO')),
  referencia text NOT NULL CHECK (char_length(btrim(referencia)) >= 3),
  usuario text NOT NULL,
  registrado_el timestamptz NOT NULL DEFAULT now(),
  reversado_el timestamptz,
  reversado_por text,
  reversado_motivo text,
  CHECK ((reversado_el IS NULL AND reversado_por IS NULL AND reversado_motivo IS NULL)
      OR (reversado_el IS NOT NULL AND reversado_por IS NOT NULL AND reversado_motivo IS NOT NULL))
);
CREATE UNIQUE INDEX pagos_vigente_uq ON horta_fin.pagos (reembolso_id) WHERE reversado_el IS NULL;
CREATE UNIQUE INDEX pagos_referencia_uq ON horta_fin.pagos (medio, upper(btrim(referencia))) WHERE reversado_el IS NULL;

CREATE FUNCTION horta_fin.controlar_reembolso() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE g record;
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT b.maestro_trabajador_id, b.monto_total_clp, b.medio_pago, r.estado INTO g
      FROM horta_demo.boletas b JOIN horta_fin.revision_gastos r ON r.boleta_id = b.id
     WHERE b.id = NEW.boleta_id FOR UPDATE OF r;
    IF g.estado IS DISTINCT FROM 'APROBADO' THEN RAISE EXCEPTION 'HFIN_GASTO_NO_APROBADO'; END IF;
    IF g.medio_pago NOT ILIKE '%propio%' THEN RAISE EXCEPTION 'HFIN_SOLO_DINERO_PROPIO'; END IF;
    IF NEW.monto <> g.monto_total_clp OR NEW.trabajador_id IS DISTINCT FROM g.maestro_trabajador_id THEN
      RAISE EXCEPTION 'HFIN_REEMBOLSO_NO_CORRESPONDE';
    END IF;
    IF NEW.estado <> 'PENDIENTE_AUTORIZACION' THEN RAISE EXCEPTION 'HFIN_ESTADO_INICIAL'; END IF;
    RETURN NEW;
  END IF;
  IF to_jsonb(NEW) - 'estado' <> to_jsonb(OLD) - 'estado' THEN RAISE EXCEPTION 'HFIN_DATOS_INMUTABLES'; END IF;
  IF NOT (
       (OLD.estado = 'PENDIENTE_AUTORIZACION' AND NEW.estado IN ('AUTORIZADO', 'OBSERVADO', 'RECHAZADO', 'ANULADO'))
    OR (OLD.estado = 'OBSERVADO' AND NEW.estado IN ('AUTORIZADO', 'RECHAZADO', 'ANULADO'))
    OR (OLD.estado = 'AUTORIZADO' AND NEW.estado IN ('PAGADO', 'OBSERVADO', 'RECHAZADO', 'ANULADO'))
    OR (OLD.estado = 'PAGADO' AND NEW.estado = 'AUTORIZADO')) THEN
    RAISE EXCEPTION 'HFIN_TRANSICION_INVALIDA: % -> %', OLD.estado, NEW.estado;
  END IF;
  IF (NEW.estado = 'PAGADO') <> EXISTS (SELECT 1 FROM horta_fin.pagos WHERE reembolso_id = OLD.id AND reversado_el IS NULL) THEN
    RAISE EXCEPTION 'HFIN_ESTADO_SIN_PAGO_COHERENTE';
  END IF;
  RETURN NEW;
END
$f$;
CREATE TRIGGER reembolsos_controles BEFORE INSERT OR UPDATE ON horta_fin.reembolsos
  FOR EACH ROW EXECUTE FUNCTION horta_fin.controlar_reembolso();

CREATE FUNCTION horta_fin.controlar_pago() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE r horta_fin.reembolsos%ROWTYPE;
BEGIN
  SELECT * INTO r FROM horta_fin.reembolsos WHERE id = NEW.reembolso_id FOR UPDATE;
  IF TG_OP = 'UPDATE' THEN
    IF OLD.reversado_el IS NOT NULL OR NEW.reversado_el IS NULL
       OR to_jsonb(NEW) - ARRAY['reversado_el', 'reversado_por', 'reversado_motivo']
          <> to_jsonb(OLD) - ARRAY['reversado_el', 'reversado_por', 'reversado_motivo'] THEN
      RAISE EXCEPTION 'HFIN_SOLO_REVERSA';
    END IF;
    RETURN NEW;
  END IF;
  IF r.estado IS DISTINCT FROM 'AUTORIZADO' THEN RAISE EXCEPTION 'HFIN_REEMBOLSO_NO_AUTORIZADO'; END IF;
  IF NEW.monto <> r.monto THEN RAISE EXCEPTION 'HFIN_PAGO_PARCIAL_NO_PERMITIDO'; END IF;
  IF NEW.reversado_el IS NOT NULL THEN RAISE EXCEPTION 'HFIN_SOLO_REVERSA'; END IF;
  RETURN NEW;
END
$f$;
CREATE TRIGGER pagos_controles BEFORE INSERT OR UPDATE ON horta_fin.pagos
  FOR EACH ROW EXECUTE FUNCTION horta_fin.controlar_pago();
-- El estado del reembolso sigue al pago dentro de la misma transacción.
CREATE FUNCTION horta_fin.reflejar_pago() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
  UPDATE horta_fin.reembolsos SET estado = CASE WHEN NEW.reversado_el IS NULL THEN 'PAGADO' ELSE 'AUTORIZADO' END
   WHERE id = NEW.reembolso_id;
  RETURN NULL;
END
$f$;
CREATE TRIGGER pagos_reflejo AFTER INSERT OR UPDATE ON horta_fin.pagos
  FOR EACH ROW EXECUTE FUNCTION horta_fin.reflejar_pago();
CREATE TRIGGER reembolsos_sin_borrado BEFORE DELETE OR TRUNCATE ON horta_fin.reembolsos
  FOR EACH STATEMENT EXECUTE FUNCTION horta_fin.solo_anexar();
CREATE TRIGGER pagos_sin_borrado BEFORE DELETE OR TRUNCATE ON horta_fin.pagos
  FOR EACH STATEMENT EXECUTE FUNCTION horta_fin.solo_anexar();

CREATE FUNCTION horta_fin.reversa_sin_reembolso() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
  IF OLD.estado = 'APROBADO' AND NEW.estado <> 'APROBADO'
     AND EXISTS (SELECT 1 FROM horta_fin.reembolsos WHERE boleta_id = OLD.boleta_id AND estado NOT IN ('RECHAZADO', 'ANULADO')) THEN
    RAISE EXCEPTION 'HFIN_ANULE_PRIMERO_EL_REEMBOLSO';
  END IF;
  RETURN NEW;
END
$f$;
CREATE TRIGGER revision_reversa_reembolso BEFORE UPDATE ON horta_fin.revision_gastos
  FOR EACH ROW EXECUTE FUNCTION horta_fin.reversa_sin_reembolso();

INSERT INTO horta_fin.migraciones(numero, nombre) VALUES (4, 'reembolsos');
COMMIT;
