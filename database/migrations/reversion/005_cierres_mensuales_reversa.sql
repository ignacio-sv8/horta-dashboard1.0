-- Reversa de la migración 005. Solo actúa si las tablas están vacías. Sin CASCADE.
SET client_encoding TO 'UTF8';
BEGIN;
SET LOCAL lock_timeout = '3s';
DO $g$
BEGIN
  IF current_database() <> 'horta_rendiciones' THEN RAISE EXCEPTION 'HFIN_BD_INCORRECTA'; END IF;
  IF NOT EXISTS (SELECT 1 FROM horta_fin.migraciones WHERE numero = 5) THEN RAISE EXCEPTION 'HFIN_NO_APLICADA_005'; END IF;
  IF EXISTS (SELECT 1 FROM horta_fin.migraciones WHERE numero > 5) THEN RAISE EXCEPTION 'HFIN_REVIERTA_PRIMERO_LAS_POSTERIORES'; END IF;
  IF EXISTS (SELECT 1 FROM horta_fin.periodos_eventos) THEN
    RAISE EXCEPTION 'HFIN_REVERSA_CON_DATOS: horta_fin.periodos_eventos tiene registros. No se elimina historial.';
  END IF;
  IF EXISTS (SELECT 1 FROM horta_fin.periodos) THEN
    RAISE EXCEPTION 'HFIN_REVERSA_CON_DATOS: horta_fin.periodos tiene registros. No se elimina historial.';
  END IF;
END
$g$;

DROP TRIGGER revision_periodo ON horta_fin.revision_gastos;
DROP TRIGGER imputaciones_periodo ON horta_fin.imputaciones;
DROP TRIGGER anticipos_periodo ON horta_fin.anticipos;
DROP TRIGGER devoluciones_periodo ON horta_fin.devoluciones;
DROP TRIGGER pagos_periodo ON horta_fin.pagos;
DROP FUNCTION horta_fin.proteger_periodo();
DROP FUNCTION horta_fin.exigir_periodo_abierto(text);
DROP TABLE horta_fin.periodos_eventos;
DROP TABLE horta_fin.periodos;
DROP FUNCTION horta_fin.controlar_cierre();

DELETE FROM horta_fin.migraciones WHERE numero = 5;
COMMIT;
