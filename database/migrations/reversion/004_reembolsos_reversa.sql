-- Reversa de la migración 004. Solo actúa si las tablas están vacías. Sin CASCADE.
SET client_encoding TO 'UTF8';
BEGIN;
SET LOCAL lock_timeout = '3s';
DO $g$
BEGIN
  IF current_database() <> 'horta_rendiciones' THEN RAISE EXCEPTION 'HFIN_BD_INCORRECTA'; END IF;
  IF NOT EXISTS (SELECT 1 FROM horta_fin.migraciones WHERE numero = 4) THEN RAISE EXCEPTION 'HFIN_NO_APLICADA_004'; END IF;
  IF EXISTS (SELECT 1 FROM horta_fin.migraciones WHERE numero > 4) THEN RAISE EXCEPTION 'HFIN_REVIERTA_PRIMERO_LAS_POSTERIORES'; END IF;
  IF EXISTS (SELECT 1 FROM horta_fin.pagos) THEN
    RAISE EXCEPTION 'HFIN_REVERSA_CON_DATOS: horta_fin.pagos tiene registros. No se elimina historial.';
  END IF;
  IF EXISTS (SELECT 1 FROM horta_fin.reembolsos) THEN
    RAISE EXCEPTION 'HFIN_REVERSA_CON_DATOS: horta_fin.reembolsos tiene registros. No se elimina historial.';
  END IF;
END
$g$;

DROP TRIGGER revision_reversa_reembolso ON horta_fin.revision_gastos;
DROP FUNCTION horta_fin.reversa_sin_reembolso();
DROP TABLE horta_fin.pagos;
DROP TABLE horta_fin.reembolsos;
DROP FUNCTION horta_fin.reflejar_pago();
DROP FUNCTION horta_fin.controlar_pago();
DROP FUNCTION horta_fin.controlar_reembolso();

DELETE FROM horta_fin.migraciones WHERE numero = 4;
COMMIT;
