# Instalación y uso en Windows

No requiere Docker. No toca n8n, PostgreSQL ni sus datos: el modo DEMO funciona solo con Node.

## 1. Requisitos

- **Node.js 22.12 o superior** (`node -v`).
  - Su n8n también usa Node. **No actualice a ciegas el Node de n8n**: revise antes qué versiones admite su versión de n8n. Si hay conflicto, use una copia portátil de Node (ZIP) solo para el dashboard, o un gestor como `nvm-windows`.
- Internet la primera vez, para `npm ci`.

## 2. Instalar

1. Descomprima el ZIP, por ejemplo en `C:\horta-dashboard` (fuera de la carpeta de n8n).
2. En PowerShell:

```powershell
cd C:\horta-dashboard
npm ci
Copy-Item .env.example .env
```

Si PowerShell bloquea `npm`, use `npm.cmd` o el Símbolo del sistema (cmd).

`npm ci` descarga también Playwright (solo para pruebas); no instala navegadores.

## 3. Variables de entorno

Para DEMO no es necesario cambiar nada en `.env`. Cada variable está comentada en `.env.example`. Nunca comparta ni suba el archivo `.env`.

## 4. Crear los usuarios DEMO

```powershell
npm run demo:usuarios
```

Crea `superadmin`, `admin`, `finanzas`, `jefe` y `auditor` con contraseñas aleatorias **que se muestran una sola vez**. Para generar otras: `npm run demo:usuarios -- --restablecer`.

## 5. Iniciar

**Uso normal** (compilado, una sola dirección):

```powershell
npm run build
npm start
```

Abra <http://127.0.0.1:3001>.

**Desarrollo** (recarga al guardar):

```powershell
npm run dev
```

Abra <http://127.0.0.1:5173> (la API queda en el puerto 3001). Si ya está abierto, recargue la página tras cada cambio.

Detener: `Ctrl + C`. Reiniciar: `Ctrl + C` y volver a ejecutar el comando. Al reiniciar se cierran las sesiones; los datos DEMO se conservan.

Restaurar los datos ficticios (con el servidor detenido): `npm run demo:reiniciar`.

## 6. Pruebas

```powershell
npm test                 # reglas y API (no requiere nada más)
npx playwright install chromium
npm run test:e2e         # recorrido en navegador
```

Pruebas sobre PostgreSQL: usan un servidor **temporal** creado con los programas de su instalación; no se conectan a su servidor ni a su base.

```powershell
$env:PG_BIN = "C:\Program Files\PostgreSQL\18\bin"
$env:HORTA_ESTRUCTURA_SQL = "C:\ruta\HORTA_SOLO_ESTRUCTURA.sql"   # volcado de SOLO estructura
npm run test:postgres
```

Estas pruebas no se han ejecutado en Windows ni con PostgreSQL 18 (ver `RESULTADOS_PRUEBAS.md`). Use una consola sin privilegios de administrador.

## 7. Conectar con PostgreSQL (opcional, solo lectura)

Siga `GUIA_INTEGRACION_HORTA.md`. Resumen: respaldo → inspección → vistas → cuenta de lectura → `npm install pg@8` → editar `.env` → `npm run usuario:crear` → `npm start`.

## 8. Problemas frecuentes

| Mensaje | Solución |
|---|---|
| `El puerto 3001 está ocupado` | Cambie `BACKEND_PORT` en `.env` (nunca 5678). |
| `Dirección de acceso no autorizada` | Entre por `127.0.0.1` o `localhost`, o agregue su dirección a `ALLOWED_ORIGINS`. |
| `No hay usuarios` | Ejecute `npm run demo:usuarios`. |
| `Falta el paquete "pg"` | `npm install pg@8` (solo modo PostgreSQL). |
| Olvidó una contraseña DEMO | `npm run demo:usuarios -- --restablecer`. |

## Exposición a la red

Por defecto solo responde en su equipo. No cambie `HOST` ni lo publique con ngrok: para acceso remoto se necesita HTTPS, `COOKIE_SECURE=true`, `ALLOWED_ORIGINS` correcto y una revisión de seguridad.
