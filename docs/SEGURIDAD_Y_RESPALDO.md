# Seguridad, respaldo y reversa

## Controles implementados

| Área | Control |
|---|---|
| Contraseñas | scrypt (N=2¹⁷, r=8, p=1) con sal aleatoria; mínimo 12 caracteres; sin contraseñas predeterminadas. Se eligió scrypt porque Argon2id y bcrypt no estaban disponibles al construir. |
| Sesiones | Token opaco en cookie `HttpOnly`, `SameSite=Strict`, `Secure` con `COOKIE_SECURE=true`; expiración por inactividad (30 min) y máxima (8 h); en memoria. Nada en localStorage salvo preferencias visuales y de filtros. |
| CSRF y origen | Cabecera `X-CSRF-Token`, lista de orígenes y validación de `Host`. |
| Fuerza bruta | 5 intentos por cuenta y origen, 30 por origen, en 15 minutos. |
| Autorización | Verificada en el backend por permiso y por área. |
| Entradas | Validación estricta (se rechazan campos no previstos), límite de 64 KiB. |
| XSS | React escapa el contenido; política CSP sin scripts externos. |
| SQL | No hay SQL construido con datos del usuario: las consultas de lectura son fijas. No existe endpoint de SQL libre. |
| Exportaciones | Neutralización de fórmulas en CSV y XLSX; exportación auditada. |
| Errores y registros | Mensajes sin detalles internos; se ocultan tokens y números largos. |
| Auditoría | Solo anexado, con cadena de hash verificable; no hay endpoints para editarla. |
| PostgreSQL | Cuenta de solo lectura sobre vistas; se rechaza `postgres` y cuentas con privilegios altos. |
| DEMO | Datos ficticios, archivo separado, sin conexión a servicios reales; avisos simulados. |

## Límites que debe conocer

- La cadena de hash **detecta** cambios accidentales o parciales; quien tenga acceso al archivo puede reescribirla completa. Para auditoría fuerte se requiere la base de datos (migración 001) y respaldos externos.
- Los archivos de `data/` no están cifrados. Proteja la carpeta con los permisos de Windows.
- No hay segundo factor ni recuperación de contraseña por correo.
- Sin HTTPS propio: para acceso remoto use un proxy con TLS.
- No se ha hecho una prueba de penetración ni una revisión externa.

## Respaldo

**Dashboard** (con el servidor detenido):

```powershell
Compress-Archive -Path data, .env -DestinationPath "D:\respaldos\horta-dashboard-$(Get-Date -Format yyyyMMdd-HHmm).zip"
```

El respaldo contiene credenciales y datos: guárdelo cifrado o en un lugar restringido.

**PostgreSQL**, obligatorio antes de ejecutar cualquier script:

```powershell
& "C:\Program Files\PostgreSQL\18\bin\pg_dump.exe" -U postgres -d horta_rendiciones -Fc -f "D:\respaldos\horta_AAAAMMDD.dump"
```

Compruebe la restauración en una base **nueva** (`createdb horta_prueba` y `pg_restore -d horta_prueba archivo.dump`). Nunca restaure sobre la base en uso para "probar".

## Reversa

| Cambio | Cómo revertir |
|---|---|
| Nueva versión del dashboard | Detener, volver a la carpeta anterior, restaurar `data/`. |
| Vistas de lectura | `integrations/postgres/09_reversa_vistas.sql` |
| Migraciones `horta_fin` | `database/migrations/reversion/`, de 006 a 001. Se niegan si hay datos: en ese caso no se borra historial. |

## Si sospecha un acceso indebido

Detenga el dashboard (cierra todas las sesiones), restablezca contraseñas, cambie la contraseña de `horta_dash_lectura` y el token de integración, y conserve los archivos de auditoría.
