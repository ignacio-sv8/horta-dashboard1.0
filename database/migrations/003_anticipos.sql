-- ============================================================================
-- HORTA Dashboard · Migración 003 · anticipos
-- ESTADO ......: PROPUESTA. No se ejecuta automáticamente ni la usa todavía el dashboard.
-- Objetivo ....: anticipos, imputaciones y devoluciones con saldo nunca negativo.
-- Requisitos ..: migración 002.
-- Objetos .....: tablas anticipos, imputaciones, devoluciones; función saldo_anticipo y controles.
-- Impacto .....: solo lectura de horta_demo.
-- Repetición ..: se detiene si ya fue aplicada.
-- Reversa .....: reversion/003_anticipos_reversa.sql (se niega si ya hay datos).
-- Prueba ......: tests/postgres/migraciones.test.ts (base temporal con datos ficticios).
-- Aplicar .....: psql -v ON_ERROR_STOP=1 -f este_archivo   (previo respaldo)
-- ============================================================================
SET client_encoding TO 'UTF8';
BEGIN;
SET LOCAL lock_timeout = '3s';
DO $g$
BEGIN
  IF current_database() <> 'horta_rendiciones' THEN RAISE EXCEPTION 'HFIN_BD_INCORRECTA'; END IF;
  IF NOT EXISTS (SELECT 1 FROM horta_fin.migraciones WHERE numero = 2) THEN
    RAISE EXCEPTION 'HFIN_FALTA_MIGRACION_002';
  END IF;
  IF EXISTS (SELECT 1 FROM horta_fin.migraciones WHERE numero = 3) THEN
    RAISE EXCEPTION 'HFIN_YA_APLICADA_003';
  END IF;
END
$g$;

CREATE TABLE horta_fin.anticipos (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  trabajador_id bigint NOT NULL,
  evento_id bigint NOT NULL,
  fecha_entrega date NOT NULL,
  monto bigint NOT NULL CHECK (monto BETWEEN 1 AND 999999999),
  motivo text NOT NULL CHECK (char_length(btrim(motivo)) >= 5),
  medio text NOT NULL CHECK (medio IN ('TRANSFERENCIA', 'EFECTIVO', 'VALE_VISTA', 'OTRO')),
  referencia text NOT NULL CHECK (char_length(btrim(referencia)) >= 3),
  responsable text NOT NULL,
  estado text NOT NULL DEFAULT 'ENTREGADO' CHECK (estado IN ('ENTREGADO', 'CERRADO', 'ANULADO')),
  registrado_el timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX anticipos_referencia_uq ON horta_fin.anticipos (medio, upper(btrim(referencia))) WHERE estado <> 'ANULADO';
CREATE TABLE horta_fin.imputaciones (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  anticipo_id bigint NOT NULL REFERENCES horta_fin.anticipos (id),
  boleta_id bigint NOT NULL REFERENCES horta_fin.revision_gastos (boleta_id),
  monto bigint NOT NULL CHECK (monto > 0),
  periodo text NOT NULL CHECK (periodo ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  usuario text NOT NULL,
  fecha timestamptz NOT NULL DEFAULT now(),
  anulada_el timestamptz,
  anulada_por text,
  anulada_motivo text,
  CHECK ((anulada_el IS NULL AND anulada_por IS NULL AND anulada_motivo IS NULL)
      OR (anulada_el IS NOT NULL AND anulada_por IS NOT NULL AND anulada_motivo IS NOT NULL))
);
-- Un gasto solo puede estar imputado una vez (las anuladas no cuentan).
CREATE UNIQUE INDEX imputaciones_gasto_uq ON horta_fin.imputaciones (boleta_id) WHERE anulada_el IS NULL;
CREATE TABLE horta_fin.devoluciones (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  anticipo_id bigint NOT NULL REFERENCES horta_fin.anticipos (id),
  fecha date NOT NULL,
  monto bigint NOT NULL CHECK (monto > 0),
  medio text NOT NULL CHECK (medio IN ('TRANSFERENCIA', 'EFECTIVO', 'VALE_VISTA', 'OTRO')),
  referencia text NOT NULL CHECK (char_length(btrim(referencia)) >= 3),
  usuario text NOT NULL,
  registrada_el timestamptz NOT NULL DEFAULT now(),
  anulada_el timestamptz,
  anulada_por text,
  anulada_motivo text,
  CHECK ((anulada_el IS NULL AND anulada_por IS NULL AND anulada_motivo IS NULL)
      OR (anulada_el IS NOT NULL AND anulada_por IS NOT NULL AND anulada_motivo IS NOT NULL))
);
CREATE UNIQUE INDEX devoluciones_referencia_uq ON horta_fin.devoluciones (medio, upper(btrim(referencia))) WHERE anulada_el IS NULL;

CREATE FUNCTION horta_fin.saldo_anticipo(p_id bigint) RETURNS bigint LANGUAGE sql STABLE AS $f$
  SELECT a.monto
       - COALESCE((SELECT sum(monto) FROM horta_fin.imputaciones WHERE anticipo_id = a.id AND anulada_el IS NULL), 0)
       - COALESCE((SELECT sum(monto) FROM horta_fin.devoluciones WHERE anticipo_id = a.id AND anulada_el IS NULL), 0)
    FROM horta_fin.anticipos a WHERE a.id = p_id
$f$;

CREATE FUNCTION horta_fin.controlar_anticipo() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.estado <> 'ENTREGADO' THEN RAISE EXCEPTION 'HFIN_ESTADO_INICIAL'; END IF;
    IF NOT EXISTS (SELECT 1 FROM horta_demo.maestro_trabajadores WHERE id = NEW.trabajador_id AND estado = 'AUTORIZADO')
       OR NOT EXISTS (SELECT 1 FROM horta_demo.maestro_eventos WHERE id = NEW.evento_id) THEN
      RAISE EXCEPTION 'HFIN_TRABAJADOR_O_EVENTO_INVALIDO';
    END IF;
    RETURN NEW;
  END IF;
  -- Después de registrado solo cambia el estado.
  IF to_jsonb(NEW) - 'estado' <> to_jsonb(OLD) - 'estado' THEN RAISE EXCEPTION 'HFIN_DATOS_INMUTABLES'; END IF;
  IF NEW.estado = 'ANULADO' AND (OLD.estado <> 'ENTREGADO' OR horta_fin.saldo_anticipo(OLD.id) <> OLD.monto) THEN
    RAISE EXCEPTION 'HFIN_ANTICIPO_CON_MOVIMIENTOS';
  END IF;
  IF NEW.estado = 'CERRADO' AND (OLD.estado <> 'ENTREGADO' OR horta_fin.saldo_anticipo(OLD.id) <> 0) THEN
    RAISE EXCEPTION 'HFIN_ANTICIPO_CON_SALDO';
  END IF;
  IF OLD.estado = 'ANULADO' THEN RAISE EXCEPTION 'HFIN_ANTICIPO_ANULADO'; END IF;
  RETURN NEW;
END
$f$;
CREATE TRIGGER anticipos_controles BEFORE INSERT OR UPDATE ON horta_fin.anticipos
  FOR EACH ROW EXECUTE FUNCTION horta_fin.controlar_anticipo();

CREATE FUNCTION horta_fin.controlar_movimiento_anticipo() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE a horta_fin.anticipos%ROWTYPE; g record;
BEGIN
  -- El bloqueo de la fila del anticipo serializa movimientos simultáneos.
  SELECT * INTO a FROM horta_fin.anticipos WHERE id = NEW.anticipo_id FOR UPDATE;
  IF a.estado IS DISTINCT FROM 'ENTREGADO' THEN RAISE EXCEPTION 'HFIN_ANTICIPO_NO_VIGENTE'; END IF;
  IF TG_OP = 'UPDATE' THEN
    IF OLD.anulada_el IS NOT NULL OR NEW.anulada_el IS NULL
       OR to_jsonb(NEW) - ARRAY['anulada_el', 'anulada_por', 'anulada_motivo']
          <> to_jsonb(OLD) - ARRAY['anulada_el', 'anulada_por', 'anulada_motivo'] THEN
      RAISE EXCEPTION 'HFIN_SOLO_ANULACION';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.anulada_el IS NOT NULL THEN RAISE EXCEPTION 'HFIN_SOLO_ANULACION'; END IF;
  IF NEW.monto > horta_fin.saldo_anticipo(a.id) THEN RAISE EXCEPTION 'HFIN_SALDO_INSUFICIENTE'; END IF;
  IF TG_TABLE_NAME = 'imputaciones' THEN
    SELECT b.maestro_trabajador_id, b.maestro_evento_id, b.monto_total_clp, b.medio_pago, r.estado INTO g
      FROM horta_demo.boletas b JOIN horta_fin.revision_gastos r ON r.boleta_id = b.id
     WHERE b.id = NEW.boleta_id FOR UPDATE OF r;
    IF g.estado IS DISTINCT FROM 'APROBADO' THEN RAISE EXCEPTION 'HFIN_GASTO_NO_APROBADO'; END IF;
    IF g.medio_pago NOT ILIKE '%anticipo%' THEN RAISE EXCEPTION 'HFIN_ORIGEN_NO_ES_ANTICIPO'; END IF;
    IF g.maestro_trabajador_id IS DISTINCT FROM a.trabajador_id OR g.maestro_evento_id IS DISTINCT FROM a.evento_id THEN
      RAISE EXCEPTION 'HFIN_ANTICIPO_NO_CORRESPONDE';
    END IF;
    IF NEW.monto <> g.monto_total_clp THEN RAISE EXCEPTION 'HFIN_MONTO_DISTINTO_AL_GASTO'; END IF;
  ELSIF NEW.fecha < a.fecha_entrega THEN
    RAISE EXCEPTION 'HFIN_DEVOLUCION_ANTERIOR';
  END IF;
  RETURN NEW;
END
$f$;
CREATE TRIGGER imputaciones_controles BEFORE INSERT OR UPDATE ON horta_fin.imputaciones
  FOR EACH ROW EXECUTE FUNCTION horta_fin.controlar_movimiento_anticipo();
CREATE TRIGGER devoluciones_controles BEFORE INSERT OR UPDATE ON horta_fin.devoluciones
  FOR EACH ROW EXECUTE FUNCTION horta_fin.controlar_movimiento_anticipo();
CREATE TRIGGER anticipos_sin_borrado BEFORE DELETE OR TRUNCATE ON horta_fin.anticipos
  FOR EACH STATEMENT EXECUTE FUNCTION horta_fin.solo_anexar();
CREATE TRIGGER imputaciones_sin_borrado BEFORE DELETE OR TRUNCATE ON horta_fin.imputaciones
  FOR EACH STATEMENT EXECUTE FUNCTION horta_fin.solo_anexar();
CREATE TRIGGER devoluciones_sin_borrado BEFORE DELETE OR TRUNCATE ON horta_fin.devoluciones
  FOR EACH STATEMENT EXECUTE FUNCTION horta_fin.solo_anexar();

CREATE FUNCTION horta_fin.reversa_sin_imputacion() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
  IF OLD.estado = 'APROBADO' AND NEW.estado <> 'APROBADO'
     AND EXISTS (SELECT 1 FROM horta_fin.imputaciones WHERE boleta_id = OLD.boleta_id AND anulada_el IS NULL) THEN
    RAISE EXCEPTION 'HFIN_ANULE_PRIMERO_LA_IMPUTACION';
  END IF;
  RETURN NEW;
END
$f$;
CREATE TRIGGER revision_reversa_imputacion BEFORE UPDATE ON horta_fin.revision_gastos
  FOR EACH ROW EXECUTE FUNCTION horta_fin.reversa_sin_imputacion();

INSERT INTO horta_fin.migraciones(numero, nombre) VALUES (3, 'anticipos');
COMMIT;
