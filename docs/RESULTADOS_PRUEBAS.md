# Resultados de pruebas

Ejecución del 30-11-2026 en Linux, Node 22.23.5, PostgreSQL 16.15, Chromium 153.

## Ejecutadas y aprobadas

| Comando | Resultado | Cubre |
|---|---|---|
| `npm run typecheck` | sin errores | tipos |
| `npm run format:check` | sin diferencias | formato |
| `npm run build` | compila | frontend y backend |
| `npm test` | 41 / 41 | formatos y zona horaria, permisos, sesiones, CSRF, origen, fuerza bruta, acceso por área, entradas hostiles, reglas financieras, idempotencia, concurrencia en DEMO, falla de guardado, maestros, cuadratura indicadores–listados, XLSX/CSV/PDF, persistencia, contrato n8n con datos ficticios |
| `npm run test:e2e` | 11 / 11 | 25 pantallas en escritorio, oscuro y móvil (sin errores de consola ni desbordes) y flujos principales |
| `npm run test:postgres` | 17 / 17 | vistas y cuenta de lectura (5) y migraciones, reversas y concurrencia (12), sobre su volcado de estructura con datos ficticios |
| Humo de `npm run dev` | correcto | puertos 5173 y 3001, ingreso a través del proxy |

La lectura independiente del XLSX usa Python con openpyxl; si no está disponible, esa comprobación puntual se omite.

## Pendientes (no ejecutadas)

- Instalación y pruebas en **Windows**.
- **PostgreSQL 18** (se usó 16; al cargar su volcado en 16 se retiraron `transaction_timeout` y `\restrict`).
- Conexión real con el paquete `pg` (`repos/postgres/ejecutorPg.ts`): el paquete no pudo instalarse. Las vistas se probaron mediante `psql`.
- Vistas contra sus **datos reales** y conciliación de cifras.
- Integración con **n8n, WhatsApp, Google Sheets y Google Drive**.
- `npm ci` desde cero en un equipo limpio.
- Firefox, Safari y Edge; lector de pantalla y auditoría formal de accesibilidad.
- Carga y rendimiento con volúmenes grandes.
- Prueba de penetración.
- ESLint (no incluido).
