# Inventario de endpoints

> Archivo generado con `npm run docs:generar`. Esquemas de entrada completos en `openapi.json`.

Base: `/api/v1` · 78 endpoints.

Convenciones: sesión por cookie `horta_sid`; toda petición que no sea GET exige `X-CSRF-Token`; las operaciones marcadas **I** exigen `Idempotency-Key`; **E** = modifica datos (bloqueada en solo lectura); **F** = requiere módulo financiero.

Listados: `pagina`, `porPagina` (máx. 200), `orden`, `dir`, `q`; respuesta `{ datos, total, pagina, porPagina, suma? }`. Errores: `{ error: { codigo, mensaje, detalles, correlacionId } }`.

## Autenticación

| Método | Ruta | Descripción | Permiso | Marcas |
|---|---|---|---|---|
| POST | `/auth/login` | Iniciar sesión | público |  |
| GET | `/auth/sesion` | Sesión actual y token CSRF | sesión iniciada |  |
| POST | `/auth/logout` | Cerrar sesión | sesión iniciada |  |
| POST | `/auth/clave` | Cambiar la propia contraseña | sesión iniciada |  |

## Perfil

| Método | Ruta | Descripción | Permiso | Marcas |
|---|---|---|---|---|
| GET | `/perfil` | Datos y permisos del usuario autenticado | sesión iniciada |  |

## Sistema

| Método | Ruta | Descripción | Permiso | Marcas |
|---|---|---|---|---|
| GET | `/salud` | Estado del servicio | público |  |
| GET | `/catalogos` | Opciones para filtros y formularios (según alcance del usuario) | sesión iniciada |  |
| GET | `/alertas` | Contadores para la campana de avisos | sesión iniciada |  |
| GET | `/busqueda` | Búsqueda global (trabajadores, eventos y comprobantes) | sesión iniciada |  |

## Dashboard

| Método | Ruta | Descripción | Permiso | Marcas |
|---|---|---|---|---|
| GET | `/dashboard` | Indicadores y series de gráficos según filtros | dashboard.ver |  |

## Rendiciones

| Método | Ruta | Descripción | Permiso | Marcas |
|---|---|---|---|---|
| GET | `/rendiciones` | Listado de rendiciones | comprobantes.ver |  |
| GET | `/rendiciones/:id` | Detalle de una rendición | comprobantes.ver |  |

## Comprobantes

| Método | Ruta | Descripción | Permiso | Marcas |
|---|---|---|---|---|
| GET | `/comprobantes` | Listado con filtros, orden y paginación | comprobantes.ver |  |
| GET | `/comprobantes/:id` | Detalle completo de un comprobante | comprobantes.ver |  |
| GET | `/comprobantes/:id/respaldo` | Documento original (imagen ficticia en DEMO; enlace de Drive en PostgreSQL) | respaldo.ver |  |
| POST | `/comprobantes/:id/aprobar` | Aprobar un gasto | comprobantes.aprobar | I E F |
| POST | `/comprobantes/:id/rechazar` | Rechazar un gasto (requiere motivo) | comprobantes.aprobar | I E F |
| POST | `/comprobantes/:id/observar` | Observar un gasto (requiere motivo) | comprobantes.revisar | I E F |
| POST | `/comprobantes/:id/aclaracion` | Solicitar aclaración al trabajador | comprobantes.revisar | I E F |
| POST | `/comprobantes/:id/revision` | Registrar revisión sin decidir | comprobantes.revisar | I E F |
| POST | `/comprobantes/:id/comentarios` | Agregar comentario | comprobantes.revisar | I E F |
| POST | `/comprobantes/:id/revertir` | Revertir una decisión (operación auditada) | comprobantes.revertir | I E F |
| POST | `/comprobantes/masivo/previsualizar` | Resumen y elegibilidad antes de una aprobación masiva | comprobantes.aprobar | F |
| POST | `/comprobantes/masivo/aprobar` | Aprobar varios gastos elegibles (todo o nada) | comprobantes.aprobar | I E F |

## Trabajadores

| Método | Ruta | Descripción | Permiso | Marcas |
|---|---|---|---|---|
| GET | `/trabajadores` | Listado de trabajadores | trabajadores.ver |  |
| GET | `/trabajadores/:id` | Ficha del trabajador: rendiciones, anticipos, reembolsos, saldo e historial | trabajadores.ver |  |
| POST | `/trabajadores/:id/telefono` | Ver el teléfono completo (queda auditado) | telefono.ver |  |
| POST | `/trabajadores/:id/estado` | Autorizar, rechazar, suspender o reactivar | trabajadores.gestionar | I E |
| POST | `/trabajadores/:id/area` | Cambiar área | trabajadores.gestionar | I E |
| POST | `/trabajadores/:id/nombre` | Corregir nombre | trabajadores.gestionar | I E |

## Áreas

| Método | Ruta | Descripción | Permiso | Marcas |
|---|---|---|---|---|
| GET | `/areas` | Listado de áreas con sus indicadores | areas.ver |  |
| POST | `/areas` | Crear área (nace inactiva) | areas.gestionar | I E |
| POST | `/areas/:id/estado` | Activar o desactivar área | areas.gestionar | I E |

## Eventos

| Método | Ruta | Descripción | Permiso | Marcas |
|---|---|---|---|---|
| GET | `/eventos` | Listado de eventos con sus indicadores | eventos.ver |  |
| GET | `/eventos/:id` | Detalle del evento | eventos.ver |  |
| POST | `/eventos` | Crear evento (nace cerrado) | eventos.gestionar | I E |
| POST | `/eventos/:id/estado` | Abrir o cerrar rendiciones | eventos.gestionar | I E |
| POST | `/eventos/:id/fechas` | Configurar fechas | eventos.gestionar | I E |

## Anticipos

| Método | Ruta | Descripción | Permiso | Marcas |
|---|---|---|---|---|
| GET | `/anticipos` | Listado de anticipos con saldo | anticipos.ver | F |
| GET | `/anticipos/:id` | Detalle: imputaciones, devoluciones, pendientes e historial | anticipos.ver | F |
| POST | `/anticipos` | Registrar un anticipo efectivamente entregado | anticipos.registrar | I E F |
| POST | `/anticipos/:id/anular` | Anular un anticipo sin movimientos | anticipos.registrar | I E F |
| POST | `/anticipos/:id/cerrar` | Cerrar un anticipo con saldo cero | anticipos.registrar | I E F |
| POST | `/anticipos/:id/reabrir` | Reabrir un anticipo cerrado | anticipos.registrar | I E F |
| POST | `/anticipos/:id/devoluciones` | Registrar devolución efectiva | devoluciones.registrar | I E F |
| POST | `/devoluciones/:id/anular` | Anular una devolución (versionEsperada = versión del anticipo) | devoluciones.registrar | I E F |

## Reembolsos

| Método | Ruta | Descripción | Permiso | Marcas |
|---|---|---|---|---|
| GET | `/reembolsos` | Listado de reembolsos | reembolsos.ver | F |
| GET | `/reembolsos-por-revisar` | Gastos con dinero propio aún sin decisión (todavía no hay obligación) | reembolsos.ver | F |
| GET | `/reembolsos/:id` | Detalle con pagos e historial | reembolsos.ver | F |
| POST | `/reembolsos/:id/autorizar` | Autorizar para pago | reembolsos.autorizar | I E F |
| POST | `/reembolsos/:id/observar` | Observar (requiere motivo) | reembolsos.autorizar | I E F |
| POST | `/reembolsos/:id/rechazar` | Rechazar (requiere motivo) | reembolsos.autorizar | I E F |
| POST | `/reembolsos/:id/anular` | Anular (requiere motivo) | reembolsos.autorizar | I E F |
| POST | `/reembolsos/:id/pagar` | Registrar un pago ya ejecutado (no transfiere dinero) | reembolsos.pagar | I E F |
| POST | `/reembolsos/:id/reversar-pago` | Dejar sin efecto un registro de pago | reembolsos.pagar | I E F |

## Saldos

| Método | Ruta | Descripción | Permiso | Marcas |
|---|---|---|---|---|
| GET | `/saldos` | Situación financiera por trabajador | saldos.ver | F |

## Cierres mensuales

| Método | Ruta | Descripción | Permiso | Marcas |
|---|---|---|---|---|
| GET | `/periodos` | Meses con actividad y su estado | periodos.ver | F |
| GET | `/periodos/:periodo` | Resumen preliminar, desgloses, advertencias e historial | periodos.ver | F |
| POST | `/periodos/:periodo/cerrar` | Cierre definitivo | periodos.cerrar | I E F |
| POST | `/periodos/:periodo/reabrir` | Reapertura excepcional | periodos.reabrir | I E F |

## Incidencias

| Método | Ruta | Descripción | Permiso | Marcas |
|---|---|---|---|---|
| GET | `/incidencias` | Listado de incidencias | incidencias.ver |  |
| GET | `/incidencias/:id` | Detalle de una incidencia | incidencias.ver |  |
| POST | `/incidencias/:id/gestion` | Asignarse, comentar o resolver | incidencias.gestionar | I E |

## Notificaciones

| Método | Ruta | Descripción | Permiso | Marcas |
|---|---|---|---|---|
| GET | `/notificaciones` | Cola de avisos de WhatsApp | notificaciones.ver |  |
| POST | `/notificaciones/:id/reintentar` | Volver a encolar un aviso fallido o por verificar | notificaciones.reintentar | I E |
| POST | `/notificaciones/simular-envio` | SOLO DEMO: procesa la cola sin enviar nada | notificaciones.reintentar | I E |

## Auditoría

| Método | Ruta | Descripción | Permiso | Marcas |
|---|---|---|---|---|
| GET | `/auditoria` | Registro de acciones (solo lectura) | auditoria.ver |  |
| GET | `/auditoria/integridad` | Verificar la cadena de integridad | auditoria.ver |  |

## Informes

| Método | Ruta | Descripción | Permiso | Marcas |
|---|---|---|---|---|
| GET | `/informes` | Informes disponibles para el usuario | informes.ver |  |
| GET | `/informes/:tipo` | Vista previa de un informe | informes.ver |  |
| POST | `/informes/:tipo/exportar` | Exportar a XLSX, CSV o PDF (queda auditado) | informes.exportar |  |

## Integración n8n

| Método | Ruta | Descripción | Permiso | Marcas |
|---|---|---|---|---|
| POST | `/integraciones/n8n/notificaciones/reclamar` | Reclamar avisos pendientes (token de servicio) | token de servicio | E |
| POST | `/integraciones/n8n/notificaciones/:id/resultado` | Informar el resultado de un envío | token de servicio | E |

## Configuración

| Método | Ruta | Descripción | Permiso | Marcas |
|---|---|---|---|---|
| GET | `/configuracion` | Estado del sistema e integraciones (sin credenciales) | configuracion.ver |  |

## Usuarios

| Método | Ruta | Descripción | Permiso | Marcas |
|---|---|---|---|---|
| GET | `/usuarios` | Usuarios, roles y catálogo de permisos | usuarios.gestionar |  |
| POST | `/usuarios` | Crear usuario con contraseña temporal | usuarios.gestionar |  |
| PATCH | `/usuarios/:id` | Modificar rol, permisos o estado | usuarios.gestionar |  |
| POST | `/usuarios/:id/clave` | Restablecer contraseña (temporal) | usuarios.gestionar |  |
