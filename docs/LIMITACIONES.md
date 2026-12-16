# Limitaciones conocidas

## Integración
- El modo PostgreSQL es de **solo lectura**; el módulo financiero funciona únicamente en DEMO.
- No existe todavía el adaptador de escritura sobre `horta_fin`; las migraciones son una propuesta.
- No hay integración activa con n8n, WhatsApp, Sheets ni Drive. Las plantillas de Meta no existen.
- `admin_maestros_21` no se llama; en DEMO se imitan sus reglas.
- Las incidencias leídas de PostgreSQL aparecen siempre abiertas; las boletas antiguas sin lote muestran el respaldo pendiente; no se muestra `admin_auditoria_21`.

## Funcionales
- Sin pagos parciales ni compensación automática entre anticipos y reembolsos.
- Un gasto no puede dividirse entre anticipos ni superar el saldo del elegido.
- No se editan datos del comprobante (monto, fecha, comercio): la corrección sigue en HORTA IA.
- En DEMO los documentos originales son imágenes ficticias.
- Los campos de fecha usan el control del navegador: su formato visual depende del idioma del navegador.

## Técnicas
- Sesiones en memoria: reiniciar cierra todas. Una sola instancia del backend.
- DEMO guarda un archivo JSON; no es una base de datos de producción.
- El adaptador PostgreSQL carga las vistas completas por consulta (caché de 5 s) y filtra en memoria.
- En modo PostgreSQL, la auditoría del dashboard se guarda en un archivo local.
- Pila distinta a la sugerida (sin Express, Vite, Tailwind, TanStack, Recharts ni Argon2) por no poder instalar paquetes al construir. El archivo `package-lock.json` refleja las dependencias usadas; verifíquelo con `npm ci`.
- Ver además los límites de seguridad en `SEGURIDAD_Y_RESPALDO.md` y las pruebas pendientes en `RESULTADOS_PRUEBAS.md`.
