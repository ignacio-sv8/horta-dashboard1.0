-- Reversa de la migración 001. Solo actúa si las tablas están vacías. Sin CASCADE.
SET client_encoding TO 'UTF8';
BEGIN;
SET LOCAL lock_timeout = '3s';
DO $g$
BEGIN
  IF current_database() <> 'horta_rendiciones' THEN RAISE EXCEPTION 'HFIN_BD_INCORRECTA'; END IF;
  IF NOT EXISTS (SELECT 1 FROM horta_fin.migraciones WHERE numero = 1) THEN RAISE EXCEPTION 'HFIN_NO_APLICADA_001'; END IF;
  IF EXISTS (SELECT 1 FROM horta_fin.migraciones WHERE numero > 1) THEN RAISE EXCEPTION 'HFIN_REVIERTA_PRIMERO_LAS_POSTERIORES'; END IF;
  IF EXISTS (SELECT 1 FROM horta_fin.auditoria) THEN
    RAISE EXCEPTION 'HFIN_REVERSA_CON_DATOS: horta_fin.auditoria tiene registros. No se elimina historial.';
  END IF;
END
$g$;

DROP TABLE horta_fin.auditoria;
DROP FUNCTION horta_fin.solo_anexar();
DROP TABLE horta_fin.migraciones;
DROP SCHEMA horta_fin;
COMMIT;
