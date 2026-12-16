# Matriz de roles y permisos

> Archivo generado con `npm run docs:generar` desde `shared/permisos.ts`.

● incluido por rol · ○ asignable de forma individual · — no asignable

| Permiso | Superadministrador | Administración | Finanzas | Jefe de área | Auditor |
|---|:-:|:-:|:-:|:-:|:-:|
| Ver el panel de inicio (`dashboard.ver`) | ● | ● | ● | ● | ● |
| Consultar rendiciones y comprobantes (`comprobantes.ver`) | ● | ● | ● | ● | ● |
| Ver el documento original (`respaldo.ver`) | ● | ● | ● | ○ | ● |
| Revisar, observar y pedir aclaraciones (`comprobantes.revisar`) | ○ | ○ | ● | ○ | — |
| Aprobar o rechazar gastos (`comprobantes.aprobar`) | ○ | ○ | ● | ○ | — |
| Revertir una decisión financiera (`comprobantes.revertir`) | ○ | ○ | ● | — | — |
| Consultar trabajadores (`trabajadores.ver`) | ● | ● | ● | ● | ● |
| Autorizar, suspender y modificar trabajadores (`trabajadores.gestionar`) | ● | ● | ○ | — | — |
| Ver teléfonos completos (`telefono.ver`) | ● | ● | ○ | — | ○ |
| Consultar áreas (`areas.ver`) | ● | ● | ● | ● | ● |
| Crear, activar y desactivar áreas (`areas.gestionar`) | ● | ● | ○ | — | — |
| Consultar eventos (`eventos.ver`) | ● | ● | ● | ● | ● |
| Crear, abrir, cerrar y fechar eventos (`eventos.gestionar`) | ● | ● | ○ | — | — |
| Consultar anticipos (`anticipos.ver`) | ● | ○ | ● | — | ● |
| Registrar, cerrar y anular anticipos (`anticipos.registrar`) | ○ | ○ | ● | — | — |
| Registrar y anular devoluciones (`devoluciones.registrar`) | ○ | ○ | ● | — | — |
| Consultar reembolsos (`reembolsos.ver`) | ● | ○ | ● | — | ● |
| Autorizar, observar, rechazar y anular reembolsos (`reembolsos.autorizar`) | ○ | ○ | ● | — | — |
| Registrar y reversar pagos (`reembolsos.pagar`) | ○ | ○ | ● | — | — |
| Consultar saldos por trabajador (`saldos.ver`) | ● | ○ | ● | — | ● |
| Consultar cierres mensuales (`periodos.ver`) | ● | ○ | ● | — | ● |
| Cerrar períodos (`periodos.cerrar`) | ○ | ○ | ● | — | — |
| Reabrir períodos (`periodos.reabrir`) | ● | ○ | ○ | — | — |
| Consultar informes (`informes.ver`) | ● | ● | ● | ● | ● |
| Exportar informes (`informes.exportar`) | ● | ● | ● | ○ | ● |
| Exportar informes con datos personales (`informes.datos_personales`) | ● | ○ | ● | — | ○ |
| Consultar incidencias (`incidencias.ver`) | ● | ● | ● | — | ● |
| Gestionar incidencias (`incidencias.gestionar`) | ● | ● | ● | — | — |
| Consultar notificaciones (`notificaciones.ver`) | ● | ● | ● | — | ● |
| Reintentar notificaciones (`notificaciones.reintentar`) | ● | ○ | ● | — | — |
| Consultar auditoría (`auditoria.ver`) | ● | ○ | ○ | — | ● |
| Consultar configuración del sistema (`configuracion.ver`) | ● | ● | ○ | — | ● |
| Gestionar usuarios y permisos (`usuarios.gestionar`) | ● | ○ | ○ | — | — |

## Reglas

- El backend verifica cada permiso; ocultar un botón es solo comodidad de la interfaz.
- Jefe de área: únicamente datos de su área, sin módulos financieros consolidados y sin aprobar gastos salvo asignación expresa.
- Auditor: nunca recibe permisos que modifiquen información.
- Superadministrador: por separación de funciones no aprueba gastos ni registra pagos salvo asignación individual.
