# HORTA IA · Gestión de Rendiciones

Dashboard administrativo y financiero para Felipe Horta Producciones Ltda. Complementa HORTA IA (n8n + PostgreSQL + WhatsApp); no lo reemplaza.

| Modo | Qué hace |
|---|---|
| **DEMO** (por defecto) | Todas las funciones con datos ficticios persistentes. No usa servicios externos. |
| **PostgreSQL** | Solo lectura sobre su base, mediante vistas que usted decide instalar. Conexión real aún sin probar. |

## Inicio rápido (Node 22.12+)

```bash
npm ci
npm run demo:usuarios   # muestra las contraseñas una sola vez
npm run build
npm start               # http://127.0.0.1:3001
```

## Documentación

- [Traspaso del proyecto](TRASPASO_HORTA_DASHBOARD.md)
- [Instalación en Windows](docs/INSTALACION_WINDOWS.md)
- [Arquitectura](docs/ARQUITECTURA.md)
- [Roles y permisos](docs/MATRIZ_ROLES.md)
- [Endpoints](docs/API.md) y [OpenAPI](docs/openapi.json)
- [Cálculos financieros](docs/CALCULOS_FINANCIEROS.md)
- [Integración con HORTA IA](docs/GUIA_INTEGRACION_HORTA.md) y [avisos con n8n](integrations/n8n/NOTIFICACIONES.md)
- [Seguridad, respaldo y reversa](docs/SEGURIDAD_Y_RESPALDO.md)
- [Pruebas](docs/RESULTADOS_PRUEBAS.md) y [limitaciones](docs/LIMITACIONES.md)

## Comandos

`dev` · `build` · `start` · `demo:usuarios` · `demo:reiniciar` · `usuario:crear` · `typecheck` · `format` · `test` · `test:e2e` · `test:postgres` · `docs:generar` · `verificar` (todos con `npm run`).

**Logotipo:** copie el oficial como `frontend/public/logo-horta.png` y recompile.
