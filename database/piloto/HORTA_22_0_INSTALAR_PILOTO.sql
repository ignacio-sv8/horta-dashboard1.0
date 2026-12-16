-- HORTA 22.0: piloto de escritura EXCLUSIVO de la copia local.
-- No ejecutar en horta_rendiciones. No modifica ni sustituye funciones existentes.
ROLLBACK;
BEGIN;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='60s';
DO $guard$
BEGIN
 IF current_database() <> 'horta_dashboard_prueba' THEN RAISE EXCEPTION 'PILOTO_BD_INCORRECTA'; END IF;
 IF to_regnamespace('horta_piloto') IS NOT NULL THEN RAISE EXCEPTION 'PILOTO_YA_INSTALADO; no borre el esquema'; END IF;
 IF to_regprocedure('horta_demo.admin_maestros_21(text,jsonb,text)') IS NULL OR to_regclass('horta_demo.admin_auditoria_21') IS NULL OR to_regclass('horta_dash.v_comprobantes') IS NULL THEN RAISE EXCEPTION 'PILOTO_FALTAN_MAESTROS_O_VISTAS'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='horta_dash_prueba_lectura' AND rolcanlogin AND NOT (rolsuper OR rolcreaterole OR rolcreatedb OR rolbypassrls)) THEN RAISE EXCEPTION 'PILOTO_ROL_INVALIDO'; END IF;
 IF has_schema_privilege('horta_dash_prueba_lectura','horta_demo','USAGE') THEN RAISE EXCEPTION 'PILOTO_ROL_TIENE_ACCESO_DIRECTO'; END IF;
END $guard$;
CREATE SCHEMA horta_piloto;
REVOKE ALL ON SCHEMA horta_piloto FROM PUBLIC;
CREATE TABLE horta_piloto.estado (
 id smallint PRIMARY KEY CHECK(id=1),
 huella text CHECK(huella ~ '^[a-f0-9]{64}$'),
 estado jsonb,
 actualizado_el timestamptz NOT NULL DEFAULT now(),
 CHECK((huella IS NULL)=(estado IS NULL)),
 CHECK(estado IS NULL OR (jsonb_typeof(estado)='object' AND estado#>>'{meta,modo}'='postgres' AND jsonb_typeof(estado->'auditoria')='array'))
);
INSERT INTO horta_piloto.estado(id) VALUES(1);
-- Serializa una transaccion corta sobre la copia. Nunca bloquear la base operativa.
CREATE FUNCTION horta_piloto.bloquear_fuente() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $lock$
BEGIN
 IF current_database() <> 'horta_dashboard_prueba' THEN RAISE EXCEPTION 'PILOTO_BD_INCORRECTA'; END IF;
 LOCK TABLE horta_demo.maestro_areas,horta_demo.maestro_trabajadores,horta_demo.maestro_eventos,
 horta_demo.control_fechas_eventos,horta_demo.lotes_rendiciones,horta_demo.lote_comprobantes,
 horta_demo.boletas,horta_demo.confirmaciones_lote_15,horta_demo.entrada_wa,horta_demo.salida_wa,
 horta_demo.incidencias_finanzas,horta_demo.errores_tecnicos,horta_demo.duplicados_preventivos,
 horta_demo.intentos_duplicados IN SHARE ROW EXCLUSIVE MODE NOWAIT;
END $lock$;
-- Copia de la funcion 21.0, mismos controles, con guardia de base y permisos del piloto.
CREATE FUNCTION horta_piloto.admin_maestros(p_accion text,p_datos jsonb,p_motivo text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
SET lock_timeout = '2s'
AS $admin21$
DECLARE
 v_acc text := upper(btrim(coalesce(p_accion,'')));
 v_mot text := btrim(coalesce(p_motivo,''));
 v_keys text[]; v_id bigint; v_area bigint; v_nombre text; v_codigo text;
 v_estado text; v_activo boolean; v_inicio date; v_fin date;
 v_old jsonb; v_new jsonb; v_entidad text; v_expected text;
BEGIN
 IF current_database() <> 'horta_dashboard_prueba' THEN RAISE EXCEPTION 'ADMIN21_BD_INCORRECTA'; END IF;
 IF jsonb_typeof(p_datos) IS DISTINCT FROM 'object' OR char_length(v_mot) NOT BETWEEN 8 AND 500 THEN RAISE EXCEPTION 'ADMIN21_DATOS_INVALIDOS'; END IF;
 CASE v_acc
  WHEN 'CREAR_AREA' THEN v_keys:=ARRAY['nombre'];
  WHEN 'ESTADO_AREA' THEN v_keys:=ARRAY['id','activo','esperado'];
  WHEN 'CREAR_EVENTO' THEN v_keys:=ARRAY['codigo','nombre','fecha_inicio','fecha_fin'];
  WHEN 'ESTADO_EVENTO' THEN v_keys:=ARRAY['id','abierto','esperado'];
  WHEN 'FECHAS_EVENTO' THEN v_keys:=ARRAY['id','fecha_inicio','fecha_fin','esperado_inicio','esperado_fin'];
  WHEN 'ESTADO_TRABAJADOR' THEN v_keys:=ARRAY['id','estado','esperado'];
  WHEN 'CAMBIAR_AREA' THEN v_keys:=ARRAY['id','area_id','esperado_area_id'];
  WHEN 'CORREGIR_NOMBRE' THEN v_keys:=ARRAY['id','nombre','esperado'];
  ELSE RAISE EXCEPTION 'ADMIN21_ACCION_INVALIDA';
 END CASE;
 IF NOT (p_datos ?& v_keys) OR EXISTS(SELECT 1 FROM jsonb_object_keys(p_datos) k WHERE NOT (k=ANY(v_keys))) THEN RAISE EXCEPTION 'ADMIN21_CAMPOS_INVALIDOS'; END IF;
 IF p_datos ? 'id' THEN
  IF coalesce(p_datos->>'id','') !~ '^[1-9][0-9]{0,17}$' THEN RAISE EXCEPTION 'ADMIN21_ID_INVALIDO'; END IF;
  v_id:=(p_datos->>'id')::bigint;
 END IF;
 IF p_datos ? 'nombre' THEN
  v_nombre:=btrim(p_datos->>'nombre');
  IF v_nombre IS NULL OR char_length(v_nombre) NOT BETWEEN 3 AND 100 OR v_nombre ~ '[[:cntrl:]]' THEN RAISE EXCEPTION 'ADMIN21_NOMBRE_INVALIDO'; END IF;
 END IF;
 IF v_acc IN ('CREAR_EVENTO','FECHAS_EVENTO') THEN
  IF (p_datos->>'fecha_inicio' IS NOT NULL AND p_datos->>'fecha_inicio' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$') OR
     (p_datos->>'fecha_fin' IS NOT NULL AND p_datos->>'fecha_fin' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$') THEN RAISE EXCEPTION 'ADMIN21_FECHAS_INVALIDAS'; END IF;
  v_inicio:=(p_datos->>'fecha_inicio')::date; v_fin:=(p_datos->>'fecha_fin')::date;
  IF (v_inicio IS NULL)<>(v_fin IS NULL) OR v_fin<v_inicio THEN RAISE EXCEPTION 'ADMIN21_FECHAS_INVALIDAS'; END IF;
 END IF;
 -- Short administrative transaction: exclude concurrent master/receipt writes while checking impact.
 -- NOWAIT avoids blocking the active bot. A busy database returns an error without changing anything.
 LOCK TABLE horta_demo.maestro_areas,horta_demo.maestro_trabajadores,horta_demo.maestro_eventos,
 horta_demo.control_fechas_eventos,horta_demo.lotes_rendiciones,horta_demo.lote_comprobantes
 IN SHARE ROW EXCLUSIVE MODE NOWAIT;
 IF v_acc IN ('CREAR_AREA','ESTADO_AREA') THEN
  v_entidad:='AREA';
  IF v_acc='CREAR_AREA' THEN
   IF EXISTS(SELECT 1 FROM horta_demo.maestro_areas a WHERE horta_demo.normalizar_lote_15(a.nombre)=horta_demo.normalizar_lote_15(v_nombre)) THEN RAISE EXCEPTION 'ADMIN21_AREA_DUPLICADA'; END IF;
   INSERT INTO horta_demo.maestro_areas(nombre,activo) VALUES(v_nombre,false) RETURNING id INTO v_id;
  ELSE
   SELECT to_jsonb(a) INTO v_old FROM horta_demo.maestro_areas a WHERE a.id=v_id FOR UPDATE;
   IF NOT FOUND THEN RAISE EXCEPTION 'ADMIN21_NO_EXISTE'; END IF;
   IF jsonb_typeof(p_datos->'activo') IS DISTINCT FROM 'boolean' OR jsonb_typeof(p_datos->'esperado') IS DISTINCT FROM 'boolean' THEN RAISE EXCEPTION 'ADMIN21_BOOLEANO_INVALIDO'; END IF;
   v_activo:=(p_datos->>'activo')::boolean;
   IF v_old->'activo' IS DISTINCT FROM p_datos->'esperado' THEN RAISE EXCEPTION 'ADMIN21_ESTADO_CAMBIO'; END IF;
   IF NOT v_activo AND EXISTS(SELECT 1 FROM horta_demo.maestro_trabajadores w WHERE w.area_id=v_id AND w.estado='AUTORIZADO') THEN RAISE EXCEPTION 'ADMIN21_AREA_CON_AUTORIZADOS'; END IF;
   UPDATE horta_demo.maestro_areas SET activo=v_activo WHERE id=v_id;
  END IF;
  SELECT to_jsonb(a) INTO v_new FROM horta_demo.maestro_areas a WHERE a.id=v_id;
 ELSIF v_acc IN ('CREAR_EVENTO','ESTADO_EVENTO','FECHAS_EVENTO') THEN
  v_entidad:='EVENTO';
  IF v_acc='CREAR_EVENTO' THEN
   v_codigo:=upper(btrim(p_datos->>'codigo'));
   IF coalesce(v_codigo,'') !~ '^[A-Z0-9][A-Z0-9_-]{2,39}$' THEN RAISE EXCEPTION 'ADMIN21_CODIGO_INVALIDO'; END IF;
   IF EXISTS(SELECT 1 FROM horta_demo.maestro_eventos e WHERE upper(e.codigo)=v_codigo OR horta_demo.normalizar_lote_15(e.nombre)=horta_demo.normalizar_lote_15(v_nombre)) THEN RAISE EXCEPTION 'ADMIN21_EVENTO_DUPLICADO'; END IF;
   INSERT INTO horta_demo.maestro_eventos(codigo,nombre,fecha_inicio,fecha_termino,rendiciones_abiertas) VALUES(v_codigo,v_nombre,v_inicio,v_fin,false) RETURNING id INTO v_id;
   INSERT INTO horta_demo.control_fechas_eventos(evento_id,fecha_inicio,fecha_fin) VALUES(v_id,v_inicio,v_fin);
  ELSE
   SELECT to_jsonb(e)||jsonb_build_object('control_inicio',f.fecha_inicio,'control_fin',f.fecha_fin) INTO v_old FROM horta_demo.maestro_eventos e LEFT JOIN horta_demo.control_fechas_eventos f ON f.evento_id=e.id WHERE e.id=v_id FOR UPDATE OF e;
   IF NOT FOUND THEN RAISE EXCEPTION 'ADMIN21_NO_EXISTE'; END IF;
   IF v_acc='ESTADO_EVENTO' THEN
    IF jsonb_typeof(p_datos->'abierto') IS DISTINCT FROM 'boolean' OR jsonb_typeof(p_datos->'esperado') IS DISTINCT FROM 'boolean' THEN RAISE EXCEPTION 'ADMIN21_BOOLEANO_INVALIDO'; END IF;
    v_activo:=(p_datos->>'abierto')::boolean;
    IF coalesce((v_old->>'rendiciones_abiertas')::boolean,false) IS DISTINCT FROM (p_datos->>'esperado')::boolean THEN RAISE EXCEPTION 'ADMIN21_ESTADO_CAMBIO'; END IF;
    -- The current engine uses open-event aliases. Reject an exact/short alias collision.
    IF v_activo AND EXISTS(
     SELECT 1 FROM horta_demo.maestro_eventos e
     CROSS JOIN LATERAL (SELECT horta_demo.normalizar_lote_15(e.nombre) n) x
     CROSS JOIN LATERAL (SELECT horta_demo.normalizar_lote_15(v_old->>'nombre') n) y
     WHERE e.id<>v_id AND e.rendiciones_abiertas IS TRUE AND
       ARRAY[x.n,regexp_replace(x.n,'^rallymobil +',''),regexp_replace(x.n,' +20[0-9]{2}$',''),regexp_replace(regexp_replace(x.n,'^rallymobil +',''),' +20[0-9]{2}$','')]
       && ARRAY[y.n,regexp_replace(y.n,'^rallymobil +',''),regexp_replace(y.n,' +20[0-9]{2}$',''),regexp_replace(regexp_replace(y.n,'^rallymobil +',''),' +20[0-9]{2}$','')]
    ) THEN RAISE EXCEPTION 'ADMIN21_ALIAS_EVENTO_AMBIGUO'; END IF;
   ELSE
    IF v_old->'control_inicio' IS DISTINCT FROM p_datos->'esperado_inicio' OR v_old->'control_fin' IS DISTINCT FROM p_datos->'esperado_fin' THEN RAISE EXCEPTION 'ADMIN21_ESTADO_CAMBIO'; END IF;
   END IF;
   IF (v_acc='FECHAS_EVENTO' OR NOT v_activo) AND (
    EXISTS(SELECT 1 FROM horta_demo.lotes_rendiciones l WHERE l.estado IN ('ABIERTO','EN_REVISION') AND l.evento_predeterminado_id=v_id)
    OR EXISTS(SELECT 1 FROM horta_demo.lote_comprobantes c JOIN horta_demo.lotes_rendiciones l ON l.id=c.lote_id WHERE c.maestro_evento_id=v_id AND l.estado IN ('ABIERTO','EN_REVISION') AND c.estado NOT IN ('REGISTRADO','RETIRADO','BLOQUEADO'))
   ) THEN RAISE EXCEPTION 'ADMIN21_EVENTO_CON_PENDIENTES'; END IF;
   IF v_acc='ESTADO_EVENTO' THEN
    UPDATE horta_demo.maestro_eventos SET rendiciones_abiertas=v_activo WHERE id=v_id;
   ELSE
    UPDATE horta_demo.maestro_eventos SET fecha_inicio=v_inicio,fecha_termino=v_fin WHERE id=v_id;
    INSERT INTO horta_demo.control_fechas_eventos(evento_id,fecha_inicio,fecha_fin) VALUES(v_id,v_inicio,v_fin)
    ON CONFLICT(evento_id) DO UPDATE SET fecha_inicio=excluded.fecha_inicio,fecha_fin=excluded.fecha_fin;
   END IF;
  END IF;
  SELECT to_jsonb(e)||jsonb_build_object('control_inicio',f.fecha_inicio,'control_fin',f.fecha_fin) INTO v_new FROM horta_demo.maestro_eventos e LEFT JOIN horta_demo.control_fechas_eventos f ON f.evento_id=e.id WHERE e.id=v_id;
 ELSE
  v_entidad:='TRABAJADOR';
  SELECT to_jsonb(w)-'telefono_whatsapp' INTO v_old FROM horta_demo.maestro_trabajadores w WHERE w.id=v_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ADMIN21_NO_EXISTE'; END IF;
  IF v_acc='ESTADO_TRABAJADOR' THEN
   v_estado:=upper(btrim(p_datos->>'estado'));
   v_expected:=p_datos->>'esperado';
   IF v_estado IS NULL OR v_estado NOT IN ('AUTORIZADO','RECHAZADO','INACTIVO') THEN RAISE EXCEPTION 'ADMIN21_ESTADO_INVALIDO'; END IF;
   IF v_old->>'estado' IS DISTINCT FROM v_expected THEN RAISE EXCEPTION 'ADMIN21_ESTADO_CAMBIO'; END IF;
   IF NOT ((v_expected='PENDIENTE' AND v_estado IN ('AUTORIZADO','RECHAZADO')) OR (v_expected='AUTORIZADO' AND v_estado='INACTIVO') OR (v_expected IN ('INACTIVO','RECHAZADO') AND v_estado='AUTORIZADO')) THEN RAISE EXCEPTION 'ADMIN21_TRANSICION_INVALIDA'; END IF;
   IF v_estado='AUTORIZADO' AND NOT EXISTS(SELECT 1 FROM horta_demo.maestro_areas a WHERE a.id=(v_old->>'area_id')::bigint AND a.activo IS TRUE) THEN RAISE EXCEPTION 'ADMIN21_AREA_INACTIVA'; END IF;
   -- Suspension is explicit and does not delete work. Reauthorization resumes previous work.
   UPDATE horta_demo.maestro_trabajadores SET estado=v_estado,
    autorizado_el=CASE WHEN v_estado='AUTORIZADO' THEN clock_timestamp() ELSE autorizado_el END,
    autorizado_por=CASE WHEN v_estado='AUTORIZADO' THEN session_user ELSE autorizado_por END WHERE id=v_id;
  ELSE
   IF EXISTS(SELECT 1 FROM horta_demo.lotes_rendiciones l WHERE l.maestro_trabajador_id=v_id AND l.estado IN ('ABIERTO','EN_REVISION')) THEN RAISE EXCEPTION 'ADMIN21_TRABAJADOR_CON_PENDIENTES'; END IF;
   IF v_acc='CAMBIAR_AREA' THEN
    IF coalesce(p_datos->>'area_id','') !~ '^[1-9][0-9]{0,17}$' OR coalesce(p_datos->>'esperado_area_id','') !~ '^[1-9][0-9]{0,17}$' THEN RAISE EXCEPTION 'ADMIN21_ID_INVALIDO'; END IF;
    IF v_old->>'area_id' IS DISTINCT FROM p_datos->>'esperado_area_id' THEN RAISE EXCEPTION 'ADMIN21_ESTADO_CAMBIO'; END IF;
    v_area:=(p_datos->>'area_id')::bigint;
    IF NOT EXISTS(SELECT 1 FROM horta_demo.maestro_areas a WHERE a.id=v_area AND a.activo IS TRUE) THEN RAISE EXCEPTION 'ADMIN21_AREA_INACTIVA'; END IF;
    UPDATE horta_demo.maestro_trabajadores SET area_id=v_area WHERE id=v_id;
   ELSE
    IF v_old->>'nombre_completo' IS DISTINCT FROM p_datos->>'esperado' THEN RAISE EXCEPTION 'ADMIN21_ESTADO_CAMBIO'; END IF;
    IF char_length(v_nombre)<5 THEN RAISE EXCEPTION 'ADMIN21_NOMBRE_INVALIDO'; END IF;
    UPDATE horta_demo.maestro_trabajadores SET nombre_completo=v_nombre WHERE id=v_id;
   END IF;
  END IF;
  SELECT to_jsonb(w)-'telefono_whatsapp' INTO v_new FROM horta_demo.maestro_trabajadores w WHERE w.id=v_id;
 END IF;
 IF v_new IS NOT DISTINCT FROM v_old THEN RETURN jsonb_build_object('resultado','SIN_CAMBIOS','entidad',v_entidad,'id',v_id); END IF;
 INSERT INTO horta_demo.admin_auditoria_21(operador,accion,entidad,entidad_id,motivo,anterior,nuevo)
 VALUES(session_user,v_acc,v_entidad,v_id,v_mot,v_old,v_new);
 RETURN jsonb_build_object('resultado','OK','entidad',v_entidad,'id',v_id,'anterior',v_old,'nuevo',v_new);
END;
$admin21$;

REVOKE ALL ON FUNCTION horta_piloto.admin_maestros(text,jsonb,text),horta_piloto.bloquear_fuente() FROM PUBLIC;
GRANT USAGE ON SCHEMA horta_piloto TO horta_dash_prueba_lectura;
GRANT SELECT,UPDATE(huella,estado,actualizado_el) ON horta_piloto.estado TO horta_dash_prueba_lectura;
GRANT EXECUTE ON FUNCTION horta_piloto.admin_maestros(text,jsonb,text),horta_piloto.bloquear_fuente() TO horta_dash_prueba_lectura;
DO $verify$
DECLARE n bigint; v bigint; t numeric; vt numeric;
BEGIN
 SELECT count(*),coalesce(sum(monto_total_clp),0) INTO n,t FROM horta_demo.boletas;
 SELECT count(*),coalesce(sum(monto),0) INTO v,vt FROM horta_dash.v_comprobantes WHERE estado_tecnico='REGISTRADO';
 IF (n,t) IS DISTINCT FROM (v,vt) THEN RAISE EXCEPTION 'PILOTO_CONCILIACION_FALLIDA'; END IF;
 IF EXISTS(SELECT 1 FROM horta_piloto.estado WHERE estado IS NOT NULL) THEN RAISE EXCEPTION 'PILOTO_ESTADO_INICIAL_INVALIDO'; END IF;
 RAISE NOTICE 'PILOTO 22.0: % comprobantes registrados, % CLP; datos fuente intactos.',n,t;
END $verify$;
SET LOCAL ROLE horta_dash_prueba_lectura;
SELECT horta_piloto.bloquear_fuente();
DO $test$
BEGIN
 BEGIN
  PERFORM horta_piloto.admin_maestros('NO_EXISTE','{}'::jsonb,'Prueba de guardia del piloto');
  RAISE EXCEPTION 'PILOTO_PRUEBA_FALLIDA';
 EXCEPTION WHEN OTHERS THEN
  IF SQLERRM <> 'ADMIN21_ACCION_INVALIDA' THEN RAISE; END IF;
 END;
 IF NOT EXISTS(SELECT 1 FROM horta_piloto.estado WHERE id=1 AND estado IS NULL) THEN RAISE EXCEPTION 'PILOTO_ESTADO_INVALIDO'; END IF;
 UPDATE horta_piloto.estado SET actualizado_el=now() WHERE id=1;
 RAISE NOTICE 'PILOTO: permisos de lectura/escritura aislada y guardia de acciones OK.';
END $test$;
RESET ROLE;
COMMIT;
SELECT current_database() AS base, '22.0 PILOTO INSTALADO' AS estado;
