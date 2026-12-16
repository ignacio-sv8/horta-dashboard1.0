-- Reversa de la migración 006. Solo actúa si las tablas están vacías. Sin CASCADE.
SET client_encoding TO 'UTF8';
BEGIN;
SET LOCAL lock_timeout = '3s';
DO $g$
BEGIN
  IF current_database() <> 'horta_rendiciones' THEN RAISE EXCEPTION 'HFIN_BD_INCORRECTA'; END IF;
  IF NOT EXISTS (SELECT 1 FROM horta_fin.migraciones WHERE numero = 6) THEN RAISE EXCEPTION 'HFIN_NO_APLICADA_006'; END IF;
  IF EXISTS (SELECT 1 FROM horta_fin.migraciones WHERE numero > 6) THEN RAISE EXCEPTION 'HFIN_REVIERTA_PRIMERO_LAS_POSTERIORES'; END IF;
  IF EXISTS (SELECT 1 FROM horta_fin.notificaciones_intentos) THEN
    RAISE EXCEPTION 'HFIN_REVERSA_CON_DATOS: horta_fin.notificaciones_intentos tiene registros. No se elimina historial.';
  END IF;
  IF EXISTS (SELECT 1 FROM horta_fin.notificaciones) THEN
    RAISE EXCEPTION 'HFIN_REVERSA_CON_DATOS: horta_fin.notificaciones tiene registros. No se elimina historial.';
  END IF;
END
$g$;

DROP FUNCTION horta_fin.resultado_notificacion(bigint, text, text, text, text);
DROP FUNCTION horta_fin.reclamar_notificaciones(integer, text);
DROP TABLE horta_fin.notificaciones_intentos;
DROP TABLE horta_fin.notificaciones;

DELETE FROM horta_fin.migraciones WHERE numero = 6;
COMMIT;
