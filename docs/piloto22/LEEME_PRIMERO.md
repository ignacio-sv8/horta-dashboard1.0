# HORTA IA · Etapa 6 · Paquete piloto 22.0

## Qué hace

Actualización acumulativa del dashboard 1.0.0 que ya está instalado en Windows. Conserva React, la UI y las reglas de negocio de Claude. Añade escritura persistente a PostgreSQL **únicamente en horta_dashboard_prueba**. Los datos del motor financiero se guardan en una instantánea JSONB transaccional, con auditoría, idempotencia y bloqueos. Esta decisión permite reutilizar los servicios existentes sin instalar un segundo motor financiero no integrado. No es todavía el esquema normalizado definitivo de producción. Los maestros sí se escriben en las tablas de la copia mediante una función clonada de 21.0, con los mismos controles. No modifica la función original ni la base horta_rendiciones.

## Instalación (no reinstale Node ni npm)

1. En pgAdmin, confirme que la pestaña superior dice `horta_dashboard_prueba/postgres`. Ejecute **HORTA_22_0_INSTALAR_PILOTO.sql** completo (F5). Debe terminar con COMMIT y `22.0 PILOTO INSTALADO`. Si falla, no continúe; envíe el error original. El SQL no autoriza trabajadores ni altera comprobantes existentes. No ejecute las migraciones 001–006 de Claude.
2. Detenga solo el servidor del dashboard en VS Code con Ctrl+C, no n8n ni ngrok. Descomprima todo el paquete. Abra `ACTUALIZAR.cmd`, indique la ruta de la carpeta del dashboard existente si se solicita. Se comprueban hashes del código original, se respaldan archivos modificados y se ejecutan typecheck, 22 pruebas y build. El instalador no toca .env, data, usuarios, node_modules ni dependencias instaladas. Si hay error, revierte los archivos y trata de reconstruir la versión anterior. No copie código manualmente.
3. En la misma terminal de VS Code (dentro de horta-dashboard, con PGPASSWORD cargada), ejecute:

```powershell
$env:HORTA_PILOTO_ESCRITURA = 'true'
npm start
```

Si perdió la variable de contraseña, cárguela localmente con `$env:PGPASSWORD = [System.Net.NetworkCredential]::new('', (Read-Host "Clave PostgreSQL" -AsSecureString)).Password`. No la envíe por chat. Deje APP_MODE=postgres, PGDATABASE=horta_dashboard_prueba, PGUSER=horta_dash_prueba_lectura. Abra http://127.0.0.1:3001 y entre con finanzas. La barra debe decir PILOTO. No cambie a horta_rendiciones: el backend y SQL rechazan esa base.

## Qué comprobar en el piloto

* Los 36 registros por $1.274.392 se mantienen (según la copia conciliada). Si hay un gasto propio confirmado, con respaldo verificado y sin bloqueos, aprobarlo genera una obligación de reembolso. La aprobación NO ejecuta pagos. Registrar pagos en el piloto es una simulación administrativa, no una transferencia. No use información bancaria real.
* Anticipos se imputan explícitamente; no se compensan con reembolsos. Estados e historial quedan en PostgreSQL tras reiniciar. No se elimina la información original del gasto.
* Notificaciones: el botón Simular envío procesa solo los nuevos avisos, nunca los mensajes históricos de WhatsApp. Se muestran como SIMULADO. La etiqueta ENVIADO en esos registros no implica entrega real.
* Inicio muestra enlaces a planes de Google Drive y Sheets. Son JSON de previsualización, no cambios externos. Drive: trabajador [ID] / evento [ID] / AAAA-MM / AAAA-MM-DD / fecha_comercio_monto_ID.ext. Si falta respaldo verificado, fecha o identidad, se omite. Las carpetas de trabajadores autorizados están en el plan aunque no tengan gastos.
* Para administrar maestros, use un usuario con rol Administración; Finanzas no tiene ese permiso. No es necesario cambiar el usuario finanzas ni su contraseña para las pruebas financieras. Las acciones de maestros se ejecutan en las tablas de la copia. Una modificación externa a la copia (por ejemplo, restaurar datos mientras el piloto está funcionando) se bloquea hasta conciliación; no conecte n8n operativo a la copia.

## Integraciones incluidas y límites

`09_HORTA_PILOTO_SIMULADO.json`: workflow nuevo, inactivo, separado. Opcional. Para probarlo, configure un token aleatorio de 32+ caracteres como N8N_API_TOKEN en la terminal del dashboard y reinícielo. En el nodo HTTP configure Header Auth Authorization = Bearer <el mismo token>. Use credencial de n8n, no pegue el token en el JSON. Este endpoint solo devuelve conteos y simula resultados; no recibe números de teléfono ni llama a Meta. No hace falta importarlo para probar el dashboard. El envío real queda deshabilitado; se requiere integración separada con plantillas aprobadas, destinatario y política de reintentos.

`integrations/piloto/drive-organizador.mjs`: motor de organización con cliente Drive v3 y prueba de servicio simulado. Busca carpeta por ID lógico y padre, no adopta carpetas ambiguas, conserva archivo original y comprueba hash después del movimiento; rechaza archivos fuera de la raíz y permisos públicos/de dominio. No está conectado a n8n ni activado. El plan SIMULACION no puede ejecutarse con este motor. Antes de activarlo en la base operativa se requiere un consumidor serial, credencial de Drive autorizada, raíz privada verificada, revisión de permisos heredados y persistencia del resultado del movimiento para recuperar fallas inciertas. No se han movido archivos.

`integrations/piloto/sheets-estados.mjs`: adaptador propuesto para actualizar una pestaña separada Estados_Financieros_HORTA por comprobante_id, con cabeceras verificadas y valores RAW. No modifica la hoja de gastos actual. No está conectado ni activado. Se requiere revisar el workflow 02 y el mapeo de identificadores, aprobar la pestaña y el consumidor serial, y definir versiones de reembolsos, antes de utilizarlo con datos operativos.

No existe todavía conexión en tiempo real entre la copia y WhatsApp. No se han instalado las migraciones normalizadas de Claude. La copia está congelada: el adaptador rechaza cambios externos de la fuente para evitar aplicar decisiones financieras a montos cambiados. No se deben transportar movimientos de prueba a la base operativa. No use para dinero real ni aprobación real de Finanzas. Antes de pasar a producción, completar la escritura normalizada, revisar permisos de servicio y auditoría, idempotencia duradera y cierre contable, integración de notificaciones reales, Drive y Sheets, y validar PostgreSQL 18 y ejecución de API/GUI.

## Pruebas y recuperación

Se ejecutaron 22 pruebas locales de servicios/modelo, planificador y adaptadores simulados. Se transpilaron 89 archivos TS/TSX sin errores de sintaxis y se verificaron los tipos del modelo y pruebas puras con TypeScript local. Ver RESULTADOS_PRUEBAS.txt. No estaba disponible el servidor PostgreSQL 18 ni las dependencias completas de npm: el instalador ejecuta typecheck, pruebas y compilación en Windows. El SQL contiene guardia, conciliación y prueba de permisos, aún no ejecutadas aquí. No se afirma que el dashboard integrado se haya probado en navegador.

Para volver a consultar en solo lectura, detenga el dashboard y ejecute `$env:HORTA_PILOTO_ESCRITURA = 'false'; npm start`. No se borran las decisiones de prueba. Los archivos originales quedan en `%LOCALAPPDATA%\HORTA_IA\Respaldo_22_0_*`. No restaure una copia sobre datos existentes ni ejecute DROP SCHEMA para solucionar errores. No toque horta_rendiciones ni workflows 01–08.
