# HORTA IA — Proyecto completo, piloto 22.0

Este ZIP contiene el proyecto original de Claude 1.0.0 y los 22 archivos de actualización 22.0 ya integrados. No se necesita ACTUALIZAR.cmd ni el ZIP anterior. Se conservaron frontend, backend, archivos de dependencias y documentación. Se añadió un ejemplo de configuración del piloto y el comando npm run test:piloto. No incluye node_modules, dist, usuarios, claves ni bases de datos.

## Recuperar la aplicación en Windows

1. Detener solamente el dashboard antiguo. Descomprimir el ZIP en una carpeta nueva, preferentemente fuera de OneDrive (por ejemplo C:\HORTA), sin borrar ninguna carpeta recuperable. Abrir la carpeta horta-dashboard en VS Code y abrir una terminal PowerShell.
2. Ejecutar `npm ci`, luego `npm install pg@8`. No actualizar Node ni n8n.
3. En esta carpeta nueva ejecutar `Copy-Item .env.piloto.example .env`. Esta configuración utiliza únicamente horta_dashboard_prueba. Dejar intacta la base operativa horta_rendiciones. Si se utiliza otro puerto PostgreSQL, ajustar PGPORT localmente.
4. En la misma terminal cargar la contraseña existente de horta_dash_prueba_lectura de manera oculta:

```powershell
$env:PGPASSWORD = [System.Net.NetworkCredential]::new('', (Read-Host "Clave PostgreSQL" -AsSecureString)).Password
```

5. Si se perdió la carpeta data/postgres, volver a crear el usuario local del dashboard con `npm run usuario:crear`. Usuario finanzas, nombre Finanzas HORTA, rol 3, contraseña nueva de 12 caracteres o más. No utilizar la clave de PostgreSQL para entrar al dashboard. Si existe un respaldo de data/postgres/usuarios.json, puede recuperarse desde una copia de confianza en lugar de crear otro usuario. No compartir el archivo ni las contraseñas.
6. Ejecutar `npm run typecheck`, `npm run test:piloto`, `npm run build` y, solo si todo termina correctamente, `npm start`. Abrir http://127.0.0.1:3001. Si falla un paso, detenerse y conservar el mensaje de error; no borrar la carpeta ni la base de datos.

## Base de datos

La instalación SQL 22.0 ya fue confirmada en la copia horta_dashboard_prueba. **No volver a ejecutar los SQL.** Se incluyen database/piloto/HORTA_6_1_VISTAS_COPIA_PRUEBA.sql y HORTA_22_0_INSTALAR_PILOTO.sql solo como referencia y recuperación futura revisada. No ejecutar las migraciones 001-006 originales de Claude.

## Alcance

El piloto guarda sus decisiones financieras de prueba en PostgreSQL y permite operar los maestros de la copia. La integración real con n8n, WhatsApp, Google Drive y Google Sheets no está habilitada. El workflow 09 es opcional y simulado: no importar ni activar para esta recuperación. No enviar dinero ni notificaciones reales. No cambiar la conexión a la base operativa.

Para volver a solo lectura, detener el servidor y ejecutar `$env:HORTA_PILOTO_ESCRITURA = 'false'; npm start` en la misma terminal, con la clave cargada. La copia no recibe automáticamente nuevos comprobantes de WhatsApp.

Los documentos originales de Claude describen la versión 1.0.0. Para el estado 22.0 consultar docs/piloto22/LEEME_PRIMERO.md (omitir el procedimiento ACTUALIZAR.cmd: ya se integró el parche), RESULTADOS_PRUEBAS.txt y PRUEBAS_PROYECTO_COMPLETO.txt. No se incluye información personal, claves ni archivos de gastos de la base.
