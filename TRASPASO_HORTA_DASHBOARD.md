# Traspaso · Dashboard HORTA IA

Fecha: 30-11-2026 · Versión 1.0.0 · Etapa 6 de 8.

## 1. Qué se construyó

Aplicación web con 16 secciones: Inicio, Rendiciones, Comprobantes, Trabajadores, Áreas, Eventos, Anticipos, Reembolsos, Saldos, Cierres mensuales, Informes, Incidencias, Notificaciones, Auditoría, Configuración, Usuarios y permisos. API REST `/api/v1`, vistas de lectura y migraciones propuestas.

## 2. Estado por componente

| Componente | Estado |
|---|---|
| Modo DEMO (todas las secciones) | Funcionando y probado |
| Autenticación, permisos, auditoría | Funcionando y probado |
| Exportación XLSX, CSV, PDF | Funcionando y probado |
| Vistas de lectura `horta_dash` | Probadas en PostgreSQL 16 con su estructura y datos ficticios |
| Conexión real a PostgreSQL (`pg`) | Escrita, **sin probar** |
| Migraciones `horta_fin` | Probadas en base temporal; **no aplicadas ni usadas por el dashboard** |
| Escritura sobre PostgreSQL | **Pendiente de desarrollo** |
| n8n / WhatsApp | Contrato definido; **sin integrar** |
| Google Sheets / Drive | Sin conexión directa; solo estados y enlaces guardados |

## 3. Tecnología

Node 22 + TypeScript · API con `node:http` y Zod · React 19, CSS propio, gráficos SVG propios · esbuild · scrypt · pdf-lib · generador XLSX propio · pruebas con `node:test` y Playwright · `pg` opcional (`npm install pg@8`).

La especificación sugería otra pila (no obligatoria). No fue posible instalar paquetes durante la construcción.

## 4. Estructura

```
backend/       API, servicios, almacenamiento
frontend/      interfaz
shared/        tipos, permisos, formatos
database/      migraciones propuestas y reversas
integrations/  vistas PostgreSQL y guía n8n
tests/         dominio, API, navegador, PostgreSQL
docs/          documentación
scripts/       desarrollo, compilación, usuarios
```

## 5. Instalación y modo DEMO

`docs/INSTALACION_WINDOWS.md`. Puertos: 3001 (backend y aplicación compilada) y 5173 (desarrollo). 5678 se rechaza. No hay contraseñas predeterminadas: `npm run demo:usuarios`.

## 6. Tablas existentes usadas

`maestro_areas`, `maestro_trabajadores`, `maestro_eventos`, `boletas`, `lotes_rendiciones`, `lote_comprobantes`, `confirmaciones_lote_15`, `entrada_wa`, `salida_wa`, `incidencias_finanzas`. Solo lectura, a través de `horta_dash`. No se encontraron tablas de anticipos, reembolsos, devoluciones, cierres ni aprobación financiera.

## 7. Objetos nuevos propuestos (ninguno aplicado)

- `horta_dash`: 6 vistas y rol `horta_dash_lectura`.
- `horta_fin`: auditoría, revisión financiera, anticipos, imputaciones, devoluciones, reembolsos, pagos, períodos y cola de avisos (migraciones 001–006).

Orden, controles y asuntos por decidir: `docs/GUIA_INTEGRACION_HORTA.md`.

## 8. Funciones a llamar

| Función | Para qué | Estado |
|---|---|---|
| `horta_demo.admin_maestros_21` | Cambios en trabajadores, áreas y eventos | No se llama; requiere envoltura con permisos |
| `horta_fin.reclamar_notificaciones` / `resultado_notificacion` | Envío por n8n | Propuestas |

No se modificó ni reemplazó ninguna función existente.

## 9. Cambios necesarios en n8n

1. Ninguno para la fase de lectura.
2. Fase de escritura: nuevo workflow de avisos (`integrations/n8n/NOTIFICACIONES.md`), plantillas aprobadas por Meta, y acordar si un gasto decidido por Finanzas queda protegido de correcciones posteriores del flujo.
3. No insertar avisos del dashboard en `salida_wa` sin resolver el bloqueo en orden descrito en la guía.

## 10. Notificaciones

Cola transaccional: el aviso se crea junto con la operación; clave única; reclamo con vencimiento; hasta 5 intentos con espera creciente; vencidos quedan "por verificar"; ventana de 24 h distingue texto o plantilla. En DEMO son simuladas.

## 11. Cálculos de anticipos, saldos y reembolsos

`Saldo anticipo = entregado − gastos aprobados imputados − devoluciones`. Imputación manual, sin saldo negativo. Un reembolso por gasto propio aprobado; pago completo registrado (no se transfiere). Sin compensación automática. Detalle: `docs/CALCULOS_FINANCIEROS.md`.

## 12. Seguridad

Resumen y límites en `docs/SEGURIDAD_Y_RESPALDO.md`; matriz en `docs/MATRIZ_ROLES.md`.

## 13. Pruebas

Ejecutadas: 41 de reglas y API, 11 en navegador, 17 sobre PostgreSQL 16. Pendientes: Windows, PostgreSQL 18, datos reales, `pg`, integraciones externas. Detalle: `docs/RESULTADOS_PRUEBAS.md`.

## 14. Errores y limitaciones

`docs/LIMITACIONES.md`. No quedan pruebas automatizadas fallando.

## 15. Decisiones tomadas sin autorización expresa (revíselas)

| # | Decisión |
|---|---|
| 1 | Sin compensación automática entre anticipos y reembolsos. |
| 2 | Se bloquea aprobar un gasto mayor que el saldo del anticipo. |
| 3 | La imputación exige mismo trabajador y evento, elegida a mano. |
| 4 | Sin pagos parciales. |
| 5 | Superadministrador no aprueba, revierte ni paga por defecto. |
| 6 | Jefe de área: solo su área, sin módulos financieros. |
| 7 | Posible duplicado: aprobación individual con confirmación y comentario; duplicado fuerte bloqueado. |
| 8 | Aprobación masiva: máximo 100, todo o nada, con exclusiones. |
| 9 | El período contable se fija al aprobar o rechazar. |
| 10 | Un reembolso puede cambiar de estado aunque el mes del gasto esté cerrado; los movimientos de dinero respetan el cierre. |
| 11 | Solo se cierra un mes terminado. |
| 12 | Se agregaron reapertura de anticipos, reversas, sus avisos y los estados En proceso, Por verificar y Cancelado. |
| 13 | No se editan datos de comprobantes desde el dashboard. |
| 14 | Reglas de maestros alineadas con `admin_maestros_21` (motivo ≥ 8, rechazado puede autorizarse, bloqueos por comprobantes en curso). |
| 15 | Esquemas nuevos separados (`horta_dash`, `horta_fin`) sin claves foráneas hacia `horta_demo`. |
| 16 | scrypt en lugar de Argon2id o bcrypt. |
| 17 | Categoría adicional "Otros" y estado "Por completar o confirmar" para estados del flujo existente. |

## 16. Siguientes pasos sugeridos

1. Instalar en Windows y revisar el modo DEMO con Finanzas.
2. Confirmar las decisiones de la sección 15 y las interpretaciones de la guía.
3. Probar la fase de lectura en una copia de la base y conciliar cifras.
4. Aprobar el diseño de `horta_fin` y desarrollar el adaptador de escritura.
5. Integrar avisos en un workflow nuevo, con números de prueba.
