-- ============================================================================
-- HORTA Dashboard · Cuenta de servicio de SOLO LECTURA
-- Objetivo ....: que el dashboard consulte únicamente las vistas de horta_dash.
-- Requisitos ..: 01_vistas_contrato.sql aplicado; ejecutar con un administrador.
-- Objetos .....: rol horta_dash_lectura (sin contraseña: no puede ingresar hasta asignarla).
-- Impacto .....: no concede acceso a las tablas de horta_demo.
-- Repetición ..: se detiene si el rol ya existe.
-- Reversa .....: 09_reversa_vistas.sql
-- Después .....: en psql ejecute  \password horta_dash_lectura
--                y guarde esa contraseña solo en el archivo .env local.
-- ============================================================================
SET client_encoding TO 'UTF8';
BEGIN;
DO $g$
BEGIN
  IF current_database() <> 'horta_rendiciones' THEN RAISE EXCEPTION 'HDASH_BD_INCORRECTA'; END IF;
  IF to_regnamespace('horta_dash') IS NULL THEN RAISE EXCEPTION 'HDASH_FALTAN_VISTAS'; END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'horta_dash_lectura') THEN RAISE EXCEPTION 'HDASH_ROL_YA_EXISTE'; END IF;
END
$g$;

CREATE ROLE horta_dash_lectura LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS
  CONNECTION LIMIT 5;
ALTER ROLE horta_dash_lectura SET default_transaction_read_only = on;
ALTER ROLE horta_dash_lectura SET statement_timeout = '15s';
GRANT CONNECT ON DATABASE horta_rendiciones TO horta_dash_lectura;
GRANT USAGE ON SCHEMA horta_dash TO horta_dash_lectura;
GRANT SELECT ON horta_dash.v_areas, horta_dash.v_trabajadores, horta_dash.v_eventos,
  horta_dash.v_comprobantes, horta_dash.v_incidencias, horta_dash.v_notificaciones TO horta_dash_lectura;
COMMIT;
