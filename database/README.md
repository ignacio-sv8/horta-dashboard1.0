# Migraciones propuestas · esquema `horta_fin`

**No se ejecutan automáticamente. El dashboard todavía no las usa.** Instalarlas no habilita aprobaciones sobre PostgreSQL.

- Probar primero en una copia restaurada de la base. Respaldar antes.
- Orden: 001 → 006. Cada una es una transacción, verifica la anterior y se niega a repetirse.
- Reversa: `migrations/reversion/`, de 006 → 001. Se niega si hay registros; nunca usa `CASCADE`.
- No modifican `horta_demo`.

```powershell
psql -U postgres -d horta_rendiciones -v ON_ERROR_STOP=1 -f database/migrations/001_base_auditoria.sql
```

Cada archivo documenta objetivo, requisitos, objetos, impacto, repetición, reversa y prueba. Pruebas: `tests/postgres/migraciones.test.ts`. Consideraciones antes de habilitar: `docs/GUIA_INTEGRACION_HORTA.md`.
