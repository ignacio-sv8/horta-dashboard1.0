-- ============================================================================
-- HORTA Dashboard · Migración 005 · cierres_mensuales
-- ESTADO ......: PROPUESTA. No se ejecuta automáticamente ni la usa todavía el dashboard.
-- Objetivo ....: períodos contables protegidos, con cierre y reapertura historiados.
-- Requisitos ..: migración 004.
-- Objetos .....: tablas periodos y periodos_eventos y controles de período cerrado.
-- Impacto .....: solo sobre horta_fin.
-- Repetición ..: se detiene si ya fue aplicada.
-- Reversa .....: reversion/005_cierres_mensuales_reversa.sql (se niega si ya hay datos).
-- Prueba ......: tests/postgres/migraciones.test.ts (base temporal con datos ficticios).
-- Aplicar .....: psql -v ON_ERROR_STOP=1 -f este_archivo   (previo respaldo)
-- ============================================================================
SET client_encoding TO 'UTF8';
BEGIN;
SET LOCAL lock_timeout = '3s';
DO $g$
BEGIN
  IF current_database() <> 'horta_rendiciones' THEN RAISE EXCEPTION 'HFIN_BD_INCORRECTA'; END IF;
  IF NOT EXISTS (SELECT 1 FROM horta_fin.migraciones WHERE numero = 4) THEN
    RAISE EXCEPTION 'HFIN_FALTA_MIGRACION_004';
  END IF;
  IF EXISTS (SELECT 1 FROM horta_fin.migraciones WHERE numero = 5) THEN
    RAISE EXCEPTION 'HFIN_YA_APLICADA_005';
  END IF;
END
$g$;

CREATE TABLE horta_fin.periodos (
  periodo text PRIMARY KEY CHECK (periodo ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  cerrado boolean NOT NULL,
  actualizado_el timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE horta_fin.periodos_eventos (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  periodo text NOT NULL REFERENCES horta_fin.periodos (periodo),
  accion text NOT NULL CHECK (accion IN ('CIERRE', 'REAPERTURA')),
  motivo text NOT NULL CHECK (char_length(btrim(motivo)) >= 5),
  totales jsonb NOT NULL,
  usuario text NOT NULL,
  fecha timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER periodos_eventos_inmutables BEFORE UPDATE OR DELETE OR TRUNCATE ON horta_fin.periodos_eventos
  FOR EACH STATEMENT EXECUTE FUNCTION horta_fin.solo_anexar();
CREATE TRIGGER periodos_sin_borrado BEFORE DELETE OR TRUNCATE ON horta_fin.periodos
  FOR EACH STATEMENT EXECUTE FUNCTION horta_fin.solo_anexar();

CREATE FUNCTION horta_fin.controlar_cierre() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
  -- Excluye escrituras financieras simultáneas mientras cambia el estado de un mes.
  PERFORM pg_advisory_xact_lock(hashtext('horta_fin.periodo:' || NEW.periodo));
  IF NEW.cerrado AND NEW.periodo >= to_char(now() AT TIME ZONE 'America/Santiago', 'YYYY-MM') THEN
    RAISE EXCEPTION 'HFIN_MES_NO_TERMINADO';
  END IF;
  NEW.actualizado_el := now();
  RETURN NEW;
END
$f$;
CREATE TRIGGER periodos_controles BEFORE INSERT OR UPDATE ON horta_fin.periodos
  FOR EACH ROW EXECUTE FUNCTION horta_fin.controlar_cierre();

CREATE FUNCTION horta_fin.exigir_periodo_abierto(p text) RETURNS void LANGUAGE plpgsql AS $f$
BEGIN
  IF p IS NULL THEN RETURN; END IF;
  PERFORM pg_advisory_xact_lock_shared(hashtext('horta_fin.periodo:' || p));
  IF EXISTS (SELECT 1 FROM horta_fin.periodos WHERE periodo = p AND cerrado) THEN
    RAISE EXCEPTION 'HFIN_PERIODO_CERRADO: %', p;
  END IF;
END
$f$;

CREATE FUNCTION horta_fin.proteger_periodo() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE n jsonb := to_jsonb(NEW); o jsonb;
BEGIN
  IF TG_OP = 'UPDATE' THEN o := to_jsonb(OLD); END IF;
  IF TG_TABLE_NAME IN ('revision_gastos', 'imputaciones') THEN
    PERFORM horta_fin.exigir_periodo_abierto(n ->> 'periodo');
    PERFORM horta_fin.exigir_periodo_abierto(o ->> 'periodo');
  ELSIF TG_TABLE_NAME = 'anticipos' THEN
    -- Cerrar o reabrir un anticipo no mueve dinero; registrar o anular sí.
    IF TG_OP = 'INSERT' OR n ->> 'estado' = 'ANULADO' THEN
      PERFORM horta_fin.exigir_periodo_abierto(left(n ->> 'fecha_entrega', 7));
    END IF;
  ELSE
    PERFORM horta_fin.exigir_periodo_abierto(left(n ->> 'fecha', 7));
  END IF;
  RETURN NEW;
END
$f$;
CREATE TRIGGER revision_periodo BEFORE INSERT OR UPDATE ON horta_fin.revision_gastos FOR EACH ROW EXECUTE FUNCTION horta_fin.proteger_periodo();
CREATE TRIGGER imputaciones_periodo BEFORE INSERT OR UPDATE ON horta_fin.imputaciones FOR EACH ROW EXECUTE FUNCTION horta_fin.proteger_periodo();
CREATE TRIGGER anticipos_periodo BEFORE INSERT OR UPDATE ON horta_fin.anticipos FOR EACH ROW EXECUTE FUNCTION horta_fin.proteger_periodo();
CREATE TRIGGER devoluciones_periodo BEFORE INSERT OR UPDATE ON horta_fin.devoluciones FOR EACH ROW EXECUTE FUNCTION horta_fin.proteger_periodo();
CREATE TRIGGER pagos_periodo BEFORE INSERT OR UPDATE ON horta_fin.pagos FOR EACH ROW EXECUTE FUNCTION horta_fin.proteger_periodo();

INSERT INTO horta_fin.migraciones(numero, nombre) VALUES (5, 'cierres_mensuales');
COMMIT;
