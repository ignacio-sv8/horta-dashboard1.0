-- Diagnóstico de SOLO LECTURA antes de instalar: no modifica nada ni muestra datos personales.
SET client_encoding TO 'UTF8';
BEGIN TRANSACTION READ ONLY;
SELECT current_database() AS base, version() AS servidor;
SELECT nspname AS esquema_existente FROM pg_namespace WHERE nspname IN ('horta_demo', 'horta_dash', 'horta_fin') ORDER BY 1;
SELECT table_name, count(*) AS columnas FROM information_schema.columns WHERE table_schema = 'horta_demo' GROUP BY 1 ORDER BY 1;
SELECT estado, count(*) FROM horta_demo.lote_comprobantes GROUP BY 1 ORDER BY 1;
SELECT estado, count(*) FROM horta_demo.boletas GROUP BY 1 ORDER BY 1;
SELECT estado, count(*) AS mensajes, min(creado_el) AS mas_antiguo FROM horta_demo.salida_wa GROUP BY 1 ORDER BY 1;
ROLLBACK;
