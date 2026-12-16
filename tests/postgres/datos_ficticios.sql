-- Datos COMPLETAMENTE FICTICIOS para probar las vistas en una base temporal. Nunca en la base real.
SET client_encoding TO 'UTF8';
BEGIN;
INSERT INTO horta_demo.maestro_areas(id,nombre,activo) OVERRIDING SYSTEM VALUE VALUES (1,'Área Prueba Uno',true),(2,'Área Prueba Dos',false);
INSERT INTO horta_demo.maestro_trabajadores(id,nombre_completo,telefono_whatsapp,area_id,estado,registrado_el,autorizado_el,autorizado_por)
OVERRIDING SYSTEM VALUE VALUES
 (1,'Persona Ficticia Uno','56900000001',1,'AUTORIZADO','2026-10-01T12:00:00Z','2026-10-02T12:00:00Z','prueba'),
 (2,'Persona Ficticia Dos','56900000002',1,'PENDIENTE','2026-11-01T12:00:00Z',NULL,NULL);
INSERT INTO horta_demo.maestro_eventos(id,codigo,nombre,fecha_inicio,fecha_termino,rendiciones_abiertas) OVERRIDING SYSTEM VALUE VALUES
 (1,'PRUEBA_26','Evento de Prueba 2026','2026-11-01','2026-11-30',true),(2,'PRUEBA_27','Evento sin estado',NULL,NULL,NULL);
INSERT INTO horta_demo.entrada_wa(id,mensaje_id,session_id,payload,estado,creado_el) OVERRIDING SYSTEM VALUE
 SELECT n,'msg-'||n,'wa:000:56900000001:maestros-v1','{}'::jsonb,'COMPLETADO','2026-11-10T10:00:00Z'::timestamptz + n * interval '1 minute' FROM generate_series(1,8) n;
INSERT INTO horta_demo.archivos_pendientes(session_id,media_id,mime,sha256,contenido,nombre)
 SELECT 'wa:000:56900000001:maestros-v1', n::text, 'image/jpeg', repeat(n::text,64), decode('ffd8ffe000104a46','hex'), 'ficticio.jpg' FROM generate_series(1,8) n;
INSERT INTO horta_demo.lotes_rendiciones(id,session_id,maestro_trabajador_id,estado,cerrado_el) OVERRIDING SYSTEM VALUE VALUES
 (1,'wa:000:56900000001:maestros-v1',1,'EN_REVISION',NULL),(2,'wa:000:56900000001:maestros-v1',1,'CANCELADO',now());

-- 1 registrado · 2 por completar · 3 posible duplicado · 4 bloqueado · 5 intervención · 6 retirado · 7 en lote cancelado · 8 recibido
INSERT INTO horta_demo.lote_comprobantes(id,lote_id,session_id,maestro_trabajador_id,numero,entrada_id,media_id_original,media_id_resguardo,estado,
  maestro_evento_id,medio_pago,motivo,categoria,ocr,ocr_original,validacion,coincidencias,foto_sha256,archivo_drive_id,respaldo_verificado_el,respaldo_sha256,respaldo_ultimo_error,creado_el)
OVERRIDING SYSTEM VALUE
SELECT n, CASE WHEN n = 7 THEN 2 ELSE 1 END, 'wa:000:56900000001:maestros-v1', 1, n, n, n::text, n::text, estado,
  1, 'propio', 'Motivo ficticio', 'alimentacion', ocr, ocr, validacion, coincidencias, repeat(n::text,64),
  CASE WHEN n IN (1,2) THEN 'archivoFicticio0000' || n END,
  CASE WHEN n IN (1,2) THEN '2026-11-10T11:00:00Z'::timestamptz END,
  CASE WHEN n IN (1,2) THEN repeat(n::text,64) END,
  CASE WHEN n = 5 THEN 'ERROR_FICTICIO' END,
  '2026-11-10T10:00:00Z'::timestamptz + n * interval '1 minute'
FROM (VALUES
 (1,'REGISTRADO','{"comercio":"Comercio Ficticio","fecha_documento":"2026-11-09","monto_total_clp":"12500","tipo_documento":"boleta electronica","rut_emisor":"11111111-1","folio":"101"}'::jsonb,'{"semaforo":"VERDE","faltantes":[]}'::jsonb,'[]'::jsonb),
 (2,'PENDIENTE_DATOS','{"comercio":"Comercio Ficticio","fecha_documento":"2026-02-30","monto_total_clp":"abc"}'::jsonb,'{"semaforo":"ROJO","faltantes":["monto_total_clp"],"observaciones":[{"codigo":"X","detalle":"Observacion ficticia."}]}'::jsonb,'[]'::jsonb),
 (3,'DUPLICADO_POSIBLE','{"comercio":"Comercio Ficticio","fecha_documento":"2026-11-09","monto_total_clp":"12500","tipo_documento":"factura"}'::jsonb,'{"semaforo":"AMARILLO"}'::jsonb,'[{"lote_comprobante_id":1}]'::jsonb),
 (4,'BLOQUEADO',NULL,'{}'::jsonb,'[{"boleta_id":1}]'::jsonb),
 (5,'INTERVENCION',NULL,'{}'::jsonb,'[]'::jsonb),
 (6,'RETIRADO',NULL,'{}'::jsonb,'[]'::jsonb),
 (7,'PENDIENTE_DATOS',NULL,'{}'::jsonb,'[]'::jsonb),
 (8,'RECIBIDO',NULL,'{}'::jsonb,'[]'::jsonb)
) AS d(n,estado,ocr,validacion,coincidencias);

INSERT INTO horta_demo.confirmaciones_lote_15(lote_id,comprobante_id,session_id,maestro_trabajador_id,version_comprobante,alcance,datos_confirmados,confirmado_el)
VALUES (1,1,'wa:000:56900000001:maestros-v1',1,1,'INDIVIDUAL','{}','2026-11-10T12:00:00Z');

INSERT INTO horta_demo.boletas(id,sesion_id,colaborador_codigo,colaborador_nombre,area,evento_nombre,medio_pago,motivo,fecha_documento,tipo_documento,comercio,rut_emisor,folio,
  monto_total_clp,archivo_drive_id,respaldo_referencia,creado_el,maestro_trabajador_id,maestro_evento_id,alerta_duplicado,sheets_pendiente,sheets_sincronizado_el,sheets_intentos,lote_id,lote_comprobante_id)
OVERRIDING SYSTEM VALUE VALUES
 (1,'wa:000:56900000001:maestros-v1','DEMO001','Persona Ficticia Uno','Área Prueba Uno','Evento de Prueba 2026','propio','Motivo ficticio','2026-11-09','boleta electronica','Comercio Ficticio','11111111-1','101',12500,'archivoFicticio00001','gdrive:archivoFicticio00001','2026-11-10T12:05:00Z',1,1,'[]',false,'2026-11-10T12:10:00Z',1,1,1),
 (2,'sesion-antigua','DEMO001','Registro Antiguo',NULL,'Evento antiguo','empresa','Motivo antiguo',NULL,NULL,'Comercio Antiguo',NULL,NULL,3000,'archivoFicticio00099','gdrive:archivoFicticio00099','2026-09-01T12:00:00Z',NULL,NULL,'[{"boleta_id":1}]',true,NULL,6,NULL,NULL);

-- Los disparadores existentes generan las incidencias.
INSERT INTO horta_demo.errores_tecnicos(origen,codigo,ejecucion,entrada_id) VALUES ('05 HORTA OCR LOTES','LIMITE_REINTENTOS','prueba',5);
INSERT INTO horta_demo.incidencias_finanzas(clave,origen,codigo,semaforo,detalle) VALUES ('lote-ocr:3','DOCUMENTOS','POSIBLE_DUPLICADO_LOTE_OCR','AMARILLO','Detalle ficticio'),
 ('lote-sha:6','DOCUMENTOS','DUPLICADO_LOTE_SHA256','ROJO','Sobre un comprobante retirado');

INSERT INTO horta_demo.salida_wa(clave,session_id,destinatario,mensaje,estado,intentos,enviado_el) VALUES
 ('entrada:1:acuse','wa:000:56900000001:maestros-v1','56900000001','Mensaje ficticio','ENVIADO',1,now()),
 ('aviso183:prueba','wa:000:56900000001:maestros-v1','56900000001','Aviso ficticio','INTERVENCION',8,NULL),
 ('otra:1','wa:000:56999999999:maestros-v1','56999999999','Sin trabajador','REINTENTO',2,NULL);
COMMIT;
