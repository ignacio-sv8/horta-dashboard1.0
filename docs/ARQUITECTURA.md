# Arquitectura

```mermaid
flowchart LR
  subgraph existente["HORTA IA (existente, no se modifica)"]
    WA["WhatsApp Cloud API"] --> N8N["n8n :5678 + Gemini"]
    N8N --> PG[("PostgreSQL<br/>horta_demo")]
    N8N --> GS["Google Sheets"]
    N8N --> GD["Google Drive"]
  end
  subgraph dash["Dashboard (esta entrega)"]
    UI["Navegador<br/>React"] -->|"cookie HttpOnly + CSRF"| API["API /api/v1 :3001"]
    API --> SVC["Servicios<br/>permisos y reglas"]
    SVC --> DEMO[("DEMO<br/>archivo local")]
    SVC --> RO["Adaptador PostgreSQL<br/>solo lectura"]
  end
  RO -->|"horta_dash_lectura"| VIS["Vistas horta_dash<br/>(script opcional)"]
  VIS --> PG
  SVC -. "propuesto, no activo" .-> FIN[("horta_fin<br/>migraciones")]
  N8N -. "propuesto, no activo" .-> API
```

Las líneas punteadas son integraciones **diseñadas pero no activas**.

## Capas

| Carpeta | Contenido |
|---|---|
| `frontend/` | Interfaz React + TypeScript, CSS propio y gráficos SVG propios. No accede a bases de datos ni tiene credenciales. |
| `backend/src/http`, `rutas/` | Servidor HTTP de Node, validación Zod, sesiones, CSRF, idempotencia. |
| `backend/src/servicios/` | Reglas de negocio, permisos por área, auditoría, informes y exportaciones. |
| `backend/src/repos/` | Almacenamiento intercambiable: `demo/` (archivo) y `postgres/` (solo lectura). |
| `shared/` | Tipos, permisos, formatos y etiquetas comunes. |
| `database/` | Migraciones propuestas del módulo financiero (`horta_fin`). |
| `integrations/` | Vistas de lectura y guía para n8n. |

## Decisiones principales

- **Un solo punto de reglas.** Toda operación pasa por un servicio que verifica permiso, versión del registro, período contable y escribe auditoría y aviso dentro de la misma transacción.
- **Un solo punto de visibilidad.** `servicios/alcance.ts` filtra los datos según el usuario; listados, indicadores e informes parten de esa vista.
- **Concurrencia.** Cada entidad modificable tiene `version`; las operaciones sensibles exigen `Idempotency-Key`.
- **Estados separados.** El estado técnico (lo que hizo HORTA IA) y el financiero (lo que decidió Finanzas) son independientes.
- **Dependencias mínimas.** Se usó `node:http`, Zod, scrypt, esbuild y `pdf-lib`. No se usaron Express, Vite, Tailwind ni librerías de gráficos porque no era posible instalarlas en el entorno de construcción.
- **Escalabilidad.** El adaptador actual carga las vistas completas (caché de 5 s) y filtra en memoria. Es adecuado para miles de comprobantes; para volúmenes mayores habrá que filtrar y paginar en SQL.
