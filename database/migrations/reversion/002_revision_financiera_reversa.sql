-- Reversa de la migración 002. Solo actúa si las tablas están vacías. Sin CASCADE.
SET client_encoding TO 'UTF8';
BEGIN;
SET LOCAL lock_timeout = '3s';
DO $g$
BEGIN
  IF current_database() <> 'horta_rendiciones' THEN RAISE EXCEPTION 'HFIN_BD_INCORRECTA'; END IF;
  IF NOT EXISTS (SELECT 1 FROM horta_fin.migraciones WHERE numero = 2) THEN RAISE EXCEPTION 'HFIN_NO_APLICADA_002'; END IF;
  IF EXISTS (SELECT 1 FROM horta_fin.migraciones WHERE numero > 2) THEN RAISE EXCEPTION 'HFIN_REVIERTA_PRIMERO_LAS_POSTERIORES'; END IF;
  IF EXISTS (SELECT 1 FROM horta_fin.revision_gastos) THEN
    RAISE EXCEPTION 'HFIN_REVERSA_CON_DATOS: horta_fin.revision_gastos tiene registros. No se elimina historial.';
  END IF;
  IF EXISTS (SELECT 1 FROM horta_fin.movimientos_revision) THEN
    RAISE EXCEPTION 'HFIN_REVERSA_CON_DATOS: horta_fin.movimientos_revision tiene registros. No se elimina historial.';
  END IF;
END
$g$;

DROP TABLE horta_fin.movimientos_revision;
DROP TABLE horta_fin.revision_gastos;
DROP FUNCTION horta_fin.historiar_revision();
DROP FUNCTION horta_fin.controlar_revision();

DELETE FROM horta_fin.migraciones WHERE numero = 2;
COMMIT;
