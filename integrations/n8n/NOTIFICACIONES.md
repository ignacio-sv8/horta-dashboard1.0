# Avisos de WhatsApp mediante n8n (contrato propuesto)

**No probado con n8n ni con Meta.** En DEMO la integración está desactivada y no se envía nada. En el modo PostgreSQL actual (solo lectura) tampoco está disponible: requiere el adaptador de escritura (fase 2). La API del contrato sí está probada con datos ficticios en pruebas automatizadas.

El dashboard nunca usa tokens de Meta. Solo deja avisos en una cola; n8n los reclama, envía e informa el resultado. **No modifique los workflows existentes**: cree uno nuevo y déjelo desactivado hasta probarlo.

## Autenticación

`Authorization: Bearer <N8N_API_TOKEN>` (mínimo 32 caracteres). Guárdelo como credencial de n8n, no dentro del workflow.

## 1. Reclamar

`POST http://127.0.0.1:3001/api/v1/integraciones/n8n/notificaciones/reclamar`

```json
{ "limite": 10, "consumidor": "n8n-avisos" }
```

Respuesta:

```json
{ "mensajes": [ { "id": "...", "clave": "...", "token": "...", "telefono": "...", "tipo": "GASTO_APROBADO",
  "modo": "TEXTO | PLANTILLA", "texto": "...", "plantilla": { "nombre": "horta_gasto_aprobado", "variables": {} } } ] }
```

La respuesta contiene el teléfono: no lo escriba en registros y limite la retención de ejecuciones en n8n.

## 2. Enviar

- `TEXTO`: el trabajador escribió en las últimas 24 horas.
- `PLANTILLA`: fuera de la ventana. Requiere plantillas **aprobadas por Meta** (`horta_<tipo en minúsculas>`), que aún no existen. Sin plantilla, informe `ERROR_PERMANENTE`.
- Vuelva a comprobar la ventana inmediatamente antes de enviar.

## 3. Informar

`POST .../notificaciones/{id}/resultado`

```json
{ "token": "<el recibido>", "resultado": "ENVIADO | ERROR_TEMPORAL | ERROR_PERMANENTE", "idMensaje": "wamid…", "error": "texto breve" }
```

- `ENVIADO` significa **aceptado por la API de WhatsApp**, no entregado ni leído.
- `ERROR_TEMPORAL`: reintento con espera 2ⁿ minutos (máx. 60), hasta 5 intentos. Úselo solo si es seguro que no se envió.
- Si no se informa en 5 minutos, el aviso queda **Por verificar** y no se reenvía solo.
- Ante un tiempo de espera agotado sin certeza, no informe error temporal: déjelo vencer.

## Alternativa directa en base de datos

Con la migración 006: `SELECT * FROM horta_fin.reclamar_notificaciones(10, '<token aleatorio ≥16>')` y `SELECT horta_fin.resultado_notificacion(id, token, resultado, id_mensaje, error)`, concediendo `EXECUTE` y permisos mínimos a una cuenta propia de n8n. El teléfono se obtendría de `maestro_trabajadores`.

## Avisos generados

Gasto aprobado, rechazado u observado; aclaración solicitada; decisión revertida; anticipo registrado o anulado; reembolso pagado o reversado; inscripción autorizada o rechazada.
