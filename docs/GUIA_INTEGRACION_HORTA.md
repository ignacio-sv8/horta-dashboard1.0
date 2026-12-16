# Guía de integración con HORTA IA

**Estado:** nada de esta guía se ha ejecutado en su instalación. Las vistas y migraciones se probaron en PostgreSQL 16 temporal con su volcado de **solo estructura** (27-11-2026) y datos ficticios.

## Fase 1 · Lectura (disponible)

Hágalo primero sobre una **copia** restaurada de su base (debe llamarse `horta_rendiciones`, en otro servidor o puerto, porque los scripts verifican el nombre).

1. Respalde (`SEGURIDAD_Y_RESPALDO.md`).
2. Inspeccione (no modifica nada):
   `psql -U postgres -d horta_rendiciones -v ON_ERROR_STOP=1 -f integrations/postgres/00_inspeccion.sql`
3. Cree las vistas: `... -f integrations/postgres/01_vistas_contrato.sql`
4. Cree la cuenta: `... -f integrations/postgres/02_rol_lectura.sql` y luego, en psql, `\password horta_dash_lectura`.
5. En la carpeta del dashboard: `npm install pg@8`.
6. En `.env`: `APP_MODE=postgres`, `PGUSER=horta_dash_lectura`, `PGPASSWORD=...`.
7. `npm run usuario:crear` (los usuarios de este modo son distintos de los DEMO) y `npm start`.

La conexión real mediante `pg` **no se ha probado**. Verifique cifras contra consultas suyas antes de confiar en ellas.

### Qué se ve en este modo

Trabajadores, áreas, eventos, rendiciones, comprobantes, incidencias, avisos e informes no financieros. Aprobaciones, anticipos, reembolsos, saldos y cierres quedan deshabilitados porque esas tablas no existen en su esquema. No se puede modificar nada.

### Tablas existentes que se leen

`maestro_areas`, `maestro_trabajadores`, `maestro_eventos`, `boletas`, `lotes_rendiciones`, `lote_comprobantes`, `confirmaciones_lote_15`, `entrada_wa`, `salida_wa`, `incidencias_finanzas` (a través de las vistas; las definiciones exactas están en `01_vistas_contrato.sql`).

### Interpretaciones que debe confirmar

| Tema | Criterio usado |
|---|---|
| Comprobante | Une `boletas` con los `lote_comprobantes` sin boleta; excluye retirados y lotes cancelados. |
| Estado financiero | No existe en su esquema (`boletas.estado = DEMO_PENDIENTE_REVISION`). |
| Respaldo verificado | `respaldo_verificado_el` con la misma huella. Boletas antiguas sin lote aparecen pendientes. |
| Planilla | Sincronizada, o error desde 5 intentos, o pendiente. |
| Incidencias | `incidencias_finanzas` no guarda resolución: se muestran abiertas. |
| Avisos | `salida_wa` en `INTERVENCION` se muestra como "por verificar". El número de destino no se expone. |
| Auditoría 21.0 | `admin_auditoria_21` todavía no se muestra. |

## Fase 2 · Escritura (propuesta, requiere desarrollo)

Instalar las migraciones **no** habilita nada: falta un adaptador de escritura en el backend que use estas tablas dentro de transacciones, y una cuenta de servicio con permisos mínimos.

### Migraciones (`database/migrations/`)

| N.º | Objetos nuevos en `horta_fin` | Controles en la base |
|---|---|---|
| 001 | `migraciones`, `auditoria` | Solo anexado |
| 002 | `revision_gastos`, `movimientos_revision` | Gasto existente, motivo, versión, reversa explícita |
| 003 | `anticipos`, `imputaciones`, `devoluciones`, `saldo_anticipo()` | Saldo nunca negativo con bloqueo de fila, correspondencia, unicidad |
| 004 | `reembolsos`, `pagos` | Un reembolso y un pago vigente, sin parciales |
| 005 | `periodos`, `periodos_eventos` | Período cerrado protegido, también ante simultaneidad |
| 006 | `notificaciones`, `notificaciones_intentos`, `reclamar_notificaciones()`, `resultado_notificacion()` | Entrega única, reintentos, vencidos sin reenvío |

No crean claves foráneas hacia `horta_demo` (agregarían disparadores a sus tablas); la existencia se verifica al insertar.

**Pendiente de decidir antes de habilitar:** las boletas no impiden que n8n corrija o elimine un gasto ya aprobado en `horta_fin`. Hay que acordar si un gasto decidido queda congelado en el flujo existente. Tampoco la base limita quién cambia cada estado: eso lo controlará el backend y los permisos de la cuenta de servicio.

### Funciones a llamar

- **Maestros:** `horta_demo.admin_maestros_21(accion, datos, motivo)`. Sus reglas se replicaron en DEMO, pero el dashboard **no la llama**. Propuesta: una función envolvente `SECURITY DEFINER` en `horta_fin`, con `search_path` fijo, que reciba el usuario del dashboard (hoy `admin_auditoria_21` registra la cuenta de base de datos) y se conceda solo a la cuenta de servicio. No se incluye para no alterar permisos sin su aprobación.
- **Avisos:** ver `integrations/n8n/NOTIFICACIONES.md`.

## Google Sheets y Drive

- n8n sigue siendo el único que escribe en Sheets y Drive. El dashboard no los llama ni tiene sus credenciales.
- Sheets es un reflejo: no se importan cambios hechos en la planilla. El estado financiero futuro debería enviarse a columnas nuevas, identificando la fila por el ID de boleta (actualizar, no duplicar).
- Drive: el dashboard solo entrega a usuarios autorizados el enlace HTTPS ya guardado; Drive mantiene sus permisos. No haga públicas las carpetas, no duplique ni elimine originales.

## Problemas observados en el sistema existente (no se modificaron)

1. `tomar_salida` toma siempre el mensaje pendiente más antiguo: un mensaje que falla retiene a los siguientes hasta 8 intentos. Un aviso del dashboard fuera de la ventana de 24 horas podría bloquear las respuestas del asistente si se insertara en esa cola. Por eso se propone una cola separada.
2. `incidencias_finanzas` no tiene estado de resolución.
3. `boletas.colaborador_codigo` está restringido a `DEMO001` y `boletas.estado` usa un valor `DEMO_…`: conviene definir el paso a producción.
