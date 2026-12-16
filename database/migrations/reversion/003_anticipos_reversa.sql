-- Reversa de la migración 003. Solo actúa si las tablas están vacías. Sin CASCADE.
SET client_encoding TO 'UTF8';
BEGIN;
SET LOCAL lock_timeout = '3s';
DO $g$
BEGIN
  IF current_database() <> 'horta_rendiciones' THEN RAISE EXCEPTION 'HFIN_BD_INCORRECTA'; END IF;
  IF NOT EXISTS (SELECT 1 FROM horta_fin.migraciones WHERE numero = 3) THEN RAISE EXCEPTION 'HFIN_NO_APLICADA_003'; END IF;
  IF EXISTS (SELECT 1 FROM horta_fin.migraciones WHERE numero > 3) THEN RAISE EXCEPTION 'HFIN_REVIERTA_PRIMERO_LAS_POSTERIORES'; END IF;
  IF EXISTS (SELECT 1 FROM horta_fin.devoluciones) THEN
    RAISE EXCEPTION 'HFIN_REVERSA_CON_DATOS: horta_fin.devoluciones tiene registros. No se elimina historial.';
  END IF;
  IF EXISTS (SELECT 1 FROM horta_fin.imputaciones) THEN
    RAISE EXCEPTION 'HFIN_REVERSA_CON_DATOS: horta_fin.imputaciones tiene registros. No se elimina historial.';
  END IF;
  IF EXISTS (SELECT 1 FROM horta_fin.anticipos) THEN
    RAISE EXCEPTION 'HFIN_REVERSA_CON_DATOS: horta_fin.anticipos tiene registros. No se elimina historial.';
  END IF;
END
$g$;

DROP TRIGGER revision_reversa_imputacion ON horta_fin.revision_gastos;
DROP FUNCTION horta_fin.reversa_sin_imputacion();
DROP TABLE horta_fin.devoluciones;
DROP TABLE horta_fin.imputaciones;
DROP FUNCTION horta_fin.saldo_anticipo(bigint);
DROP TABLE horta_fin.anticipos;
DROP FUNCTION horta_fin.controlar_movimiento_anticipo();
DROP FUNCTION horta_fin.controlar_anticipo();

DELETE FROM horta_fin.migraciones WHERE numero = 3;
COMMIT;
