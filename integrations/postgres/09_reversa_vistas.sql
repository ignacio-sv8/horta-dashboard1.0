-- ============================================================================
-- HORTA Dashboard · Reversa de 01 y 02
-- Elimina SOLO las vistas, el esquema horta_dash y el rol de lectura. No toca datos.
-- Sin CASCADE: si alguien creó objetos que dependen de estas vistas, se detiene.
-- ============================================================================
BEGIN;
DO $g$ BEGIN
  IF current_database() <> 'horta_rendiciones' THEN RAISE EXCEPTION 'HDASH_BD_INCORRECTA'; END IF;
END $g$;
DROP VIEW IF EXISTS horta_dash.v_incidencias;
DROP VIEW IF EXISTS horta_dash.v_comprobantes, horta_dash.v_areas, horta_dash.v_trabajadores,
  horta_dash.v_eventos, horta_dash.v_notificaciones;
DROP SCHEMA IF EXISTS horta_dash;
DO $r$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'horta_dash_lectura') THEN
    REVOKE CONNECT ON DATABASE horta_rendiciones FROM horta_dash_lectura;
    DROP ROLE horta_dash_lectura;
  END IF;
END $r$;
COMMIT;
