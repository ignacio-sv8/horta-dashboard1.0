# Cálculos y reglas financieras

Montos en pesos chilenos **enteros** (1 a 999.999.999). Fechas de negocio según America/Santiago.

## Fecha que se usa en cada cosa

| Concepto | Fecha |
|---|---|
| Filtro de gastos | Fecha del documento; si aún no se leyó, la de recepción |
| Período contable de un gasto | El elegido al aprobar o rechazar (por defecto el del documento). Sin decisión: el del documento |
| Anticipos | Fecha de entrega |
| Devoluciones | Fecha de la devolución |
| Reembolsos pendientes | Fecha del documento |
| Reembolsos pagados | Fecha de pago |

## Gastos

Solo cuentan los comprobantes **registrados** por HORTA IA, una vez cada uno.

`Registrado = Aprobado + Pendiente (incluye en revisión) + Observado + Rechazado`

- *Fondos de empresa*: registrados con origen empresa, sin los rechazados (incluye los no aprobados).
- Un gasto no es "aprobado" hasta que una persona de Finanzas lo aprueba. La lectura automática nunca aprueba.

## Condiciones para aprobar

Registrado, confirmado por el trabajador, respaldo verificado, monto y fecha válidos (no futura), evento y origen de fondos definidos, no ser duplicado fuerte y sin incidencias que bloqueen.

- *Posible duplicado*: aprobación individual con confirmación y comentario.
- *Masiva* (máx. 100, todo o nada): excluye observados, posibles duplicados, gastos con anticipo, períodos cerrados y cualquier bloqueado.
- Observar, rechazar, solicitar aclaración y revertir exigen motivo.

## Anticipos

`Saldo = Entregado − Gastos aprobados imputados − Devoluciones vigentes`

- Un gasto informado pero no aprobado **no** descuenta saldo.
- La imputación es explícita: Finanzas elige el anticipo (mismo trabajador y evento). No hay asignación automática.
- El gasto completo debe caber en el saldo; no se divide entre anticipos. Si lo supera, no se puede aprobar contra ese anticipo.
- El saldo nunca es negativo.
- Cerrar exige saldo cero. Anular exige no tener movimientos. Nada se borra: se anula con motivo.
- Referencia única por medio de pago.

## Reembolsos

1. Se crea **uno** al aprobar un gasto pagado con dinero propio: `Pendiente de autorización`.
2. Autorizar → registrar pago (exacto, sin parciales, referencia única, fecha no anterior a la autorización). El sistema **no transfiere dinero**.
3. Estados alternativos: Observado, Rechazado, Anulado.
4. Revertir un gasto con pago vigente exige reversar primero el registro del pago; el reembolso se anula y el historial se conserva.

## Saldos por trabajador

Anticipos pendientes y reembolsos pendientes se muestran **por separado**. No existe compensación automática entre ellos.

## Cierre mensual

| Total | Definición |
|---|---|
| Gastos, aprobados, pendientes, observados, rechazados | Registrados cuyo período contable es el mes |
| Anticipos entregados / rendidos / devoluciones | Movimientos del mes |
| Saldo de anticipos | Acumulado hasta el mes: entregado − imputado − devuelto |
| Reembolsos generados | De gastos aprobados en el mes (sin anulados ni rechazados) |
| Reembolsos pagados | Pagos vigentes con fecha en el mes |
| Reembolsos pendientes | Estado **actual** sin pagar de gastos aprobados hasta ese mes |

- Solo se cierra un mes terminado, tras revisar el resumen y confirmar las advertencias.
- Con el mes cerrado se bloquean decisiones, imputaciones, anticipos, devoluciones y pagos fechados en él. Los cambios de estado de un reembolso que no mueven dinero siguen permitidos.
- Un documento de un mes cerrado puede decidirse en un período abierto posterior, elegido expresamente.
- Reabrir exige permiso propio y motivo. Cada cierre guarda sus totales.

## Indicadores del inicio

Cada indicador muestra su definición y, cuando corresponde, enlaza a un listado cuya suma coincide (verificado en `tests/api/finanzas.test.ts`). Los indicadores de anticipos muestran la situación **actual** de los anticipos entregados en el período y avisan qué filtros no se les aplican.
