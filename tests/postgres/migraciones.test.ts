/**
 * Prueba las migraciones propuestas (horta_fin) contra SU estructura real, en una base desechable.
 * Requiere:  HORTA_ESTRUCTURA_SQL=<volcado de SOLO ESTRUCTURA de horta_demo>
 */
import assert from 'node:assert/strict';
import { existsSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { setTimeout as esperar } from 'node:timers/promises';
import {
  iniciarServidor,
  motivoNoDisponible,
  prepararEstructura,
  type ServidorTemporal,
} from './servidorTemporal';

const estructura = process.env.HORTA_ESTRUCTURA_SQL;
const omitir =
  !estructura || !existsSync(estructura)
    ? 'Defina HORTA_ESTRUCTURA_SQL con el volcado de solo estructura.'
    : (motivoNoDisponible() ?? false);
const carpeta = resolve(import.meta.dirname, '../../database/migrations');
const migraciones = existsSync(carpeta)
  ? readdirSync(carpeta)
      .filter((f) => f.endsWith('.sql'))
      .sort()
  : [];
const reversa = (f: string) => join(carpeta, 'reversion', f.replace('.sql', '_reversa.sql'));

describe('migraciones horta_fin sobre PostgreSQL', { skip: omitir }, () => {
  let pg: ServidorTemporal;
  const huella = () =>
    pg.sql(`SELECT md5(string_agg(x, '|' ORDER BY x)) FROM (
      SELECT row_to_json(b)::text x FROM horta_demo.boletas b
      UNION ALL SELECT row_to_json(t)::text FROM horta_demo.maestro_trabajadores t
      UNION ALL SELECT row_to_json(s)::text FROM horta_demo.salida_wa s) q;`);
  const objetosDemo = () =>
    pg.sql(`SELECT string_agg(x, ',' ORDER BY x) FROM (
      SELECT 'r:' || relname AS x FROM pg_class WHERE relnamespace = 'horta_demo'::regnamespace
      UNION ALL SELECT 'p:' || proname FROM pg_proc WHERE pronamespace = 'horta_demo'::regnamespace
      UNION ALL SELECT 't:' || t.tgname || '@' || c.relname FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid
        WHERE c.relnamespace = 'horta_demo'::regnamespace) q;`);
  const falla = (sql: string, codigo: RegExp) => assert.throws(() => pg.sql(sql), codigo, sql);
  const uno = (sql: string) => pg.sql(sql);

  const revisar = (boleta: number, estado: string, periodo = '2026-11', motivo: string | null = null) =>
    `INSERT INTO horta_fin.revision_gastos (boleta_id, estado, periodo, motivo, usuario)
     VALUES (${boleta}, '${estado}', '${periodo}', ${motivo ? `'${motivo}'` : 'NULL'}, 'prueba');`;
  const anticipo = (monto: number, ref: string, trabajador = 1, fecha = '2026-11-02') =>
    `INSERT INTO horta_fin.anticipos (trabajador_id, evento_id, fecha_entrega, monto, motivo, medio, referencia, responsable)
     VALUES (${trabajador}, 1, '${fecha}', ${monto}, 'Anticipo ficticio', 'TRANSFERENCIA', '${ref}', 'prueba') RETURNING id;`;
  const imputar = (a: number, boleta: number, monto: number) =>
    `INSERT INTO horta_fin.imputaciones (anticipo_id, boleta_id, monto, periodo, usuario) VALUES (${a}, ${boleta}, ${monto}, '2026-11', 'prueba');`;
  const devolver = (a: number, monto: number, ref: string) =>
    `INSERT INTO horta_fin.devoluciones (anticipo_id, fecha, monto, medio, referencia, usuario) VALUES (${a}, '2026-11-20', ${monto}, 'EFECTIVO', '${ref}', 'prueba');`;
  const saldo = (a: number) => Number(uno(`SELECT horta_fin.saldo_anticipo(${a});`));
  let demoAntes = '';
  let huellaAntes = '';

  before(async () => {
    pg = await iniciarServidor();
    pg.archivo(prepararEstructura(estructura!));
    pg.archivo(resolve(import.meta.dirname, 'datos_ficticios.sql'));
    // Gastos ficticios adicionales: 11-14 con anticipo (11000..14000) y 21-22 propios.
    pg.sql(`INSERT INTO horta_demo.boletas (id, sesion_id, colaborador_codigo, colaborador_nombre, evento_nombre, medio_pago, motivo, comercio,
        monto_total_clp, archivo_drive_id, respaldo_referencia, maestro_trabajador_id, maestro_evento_id)
      OVERRIDING SYSTEM VALUE
      SELECT n, 's', 'DEMO001', 'Persona Ficticia Uno', 'Evento de Prueba 2026', CASE WHEN n < 20 THEN 'anticipo' ELSE 'propio' END,
        'Motivo ficticio', 'Comercio ' || n, n * 1000, 'archivoPrueba000000' || n, 'gdrive:archivoPrueba000000' || n, 1, 1
      FROM unnest(ARRAY[11,12,13,14,21,22]) n;`);
    demoAntes = objetosDemo();
    huellaAntes = huella();
  });
  after(() => pg?.detener());

  it('no se pueden aplicar fuera de orden y se instalan en secuencia', () => {
    assert.equal(migraciones.length, 6);
    assert.throws(() => pg.archivo(join(carpeta, migraciones[1]!)), /horta_fin|HFIN_FALTA/);
    for (const m of migraciones) pg.archivo(join(carpeta, m));
    assert.equal(uno('SELECT count(*) FROM horta_fin.migraciones;'), '6');
  });

  it('repetir una migración se rechaza sin cambios', () => {
    for (const m of migraciones) assert.throws(() => pg.archivo(join(carpeta, m)), /HFIN_YA_APLICADA/, m);
  });

  it('sin datos, la reversa completa deja la base como estaba y permite reinstalar', () => {
    for (const m of [...migraciones].reverse()) pg.archivo(reversa(m));
    assert.equal(uno("SELECT to_regnamespace('horta_fin') IS NULL;"), 't');
    assert.equal(objetosDemo(), demoAntes);
    for (const m of migraciones) pg.archivo(join(carpeta, m));
  });

  it('revisión: exige gasto existente, motivo, versión y reversa explícita; guarda historial', () => {
    falla(revisar(999, 'APROBADO'), /HFIN_GASTO_NO_REGISTRADO/);
    falla(revisar(1, 'RECHAZADO'), /violates check constraint/);
    for (const b of [1, 11, 12, 13, 21]) pg.sql(revisar(b, 'APROBADO'));
    pg.sql(revisar(14, 'PENDIENTE'));
    falla(
      "UPDATE horta_fin.revision_gastos SET estado = 'RECHAZADO', motivo = 'Motivo largo', version = 2 WHERE boleta_id = 1;",
      /HFIN_REVERSA_REQUERIDA/,
    );
    falla(
      "UPDATE horta_fin.revision_gastos SET estado = 'PENDIENTE', motivo = 'Motivo largo' WHERE boleta_id = 1;",
      /HFIN_CONFLICTO_VERSION/,
    );
    assert.equal(uno('SELECT count(*) FROM horta_fin.movimientos_revision;'), '6');
    falla('DELETE FROM horta_fin.movimientos_revision;', /HFIN_HISTORIAL_INMUTABLE/);
    falla('DELETE FROM horta_fin.revision_gastos;', /HFIN_HISTORIAL_INMUTABLE|foreign key/);
  });

  it('anticipos: saldo, correspondencia, unicidad y cierre', () => {
    const a = Number(uno(anticipo(30000, 'ANT-1')));
    falla(anticipo(1000, ' ant-1 '), /anticipos_referencia_uq/);
    falla(anticipo(1000, 'ANT-X', 2), /HFIN_TRABAJADOR_O_EVENTO_INVALIDO/);
    falla(imputar(a, 14, 14000), /HFIN_GASTO_NO_APROBADO/);
    falla(imputar(a, 21, 21000), /HFIN_ORIGEN_NO_ES_ANTICIPO/);
    falla(imputar(a, 11, 5000), /HFIN_MONTO_DISTINTO_AL_GASTO/);
    pg.sql(imputar(a, 11, 11000));
    falla(imputar(a, 11, 11000), /imputaciones_gasto_uq/);
    pg.sql(imputar(a, 12, 12000));
    assert.equal(saldo(a), 7000);
    falla(imputar(a, 13, 13000), /HFIN_SALDO_INSUFICIENTE/);
    falla(devolver(a, 7001, 'DEV-1'), /HFIN_SALDO_INSUFICIENTE/);
    falla(`UPDATE horta_fin.anticipos SET estado = 'CERRADO' WHERE id = ${a};`, /HFIN_ANTICIPO_CON_SALDO/);
    falla(
      `UPDATE horta_fin.anticipos SET estado = 'ANULADO' WHERE id = ${a};`,
      /HFIN_ANTICIPO_CON_MOVIMIENTOS/,
    );
    falla(`UPDATE horta_fin.anticipos SET monto = 99000 WHERE id = ${a};`, /HFIN_DATOS_INMUTABLES/);
    falla(
      "UPDATE horta_fin.revision_gastos SET estado = 'PENDIENTE', motivo = 'Revertir prueba', version = version + 1 WHERE boleta_id = 11;",
      /HFIN_ANULE_PRIMERO_LA_IMPUTACION/,
    );
    falla(`UPDATE horta_fin.imputaciones SET monto = 1 WHERE boleta_id = 11;`, /HFIN_SOLO_ANULACION/);
    pg.sql(
      "UPDATE horta_fin.imputaciones SET anulada_el = now(), anulada_por = 'prueba', anulada_motivo = 'Prueba' WHERE boleta_id = 12;",
    );
    assert.equal(saldo(a), 19000);
    pg.sql(devolver(a, 19000, 'DEV-2'));
    pg.sql(`UPDATE horta_fin.anticipos SET estado = 'CERRADO' WHERE id = ${a};`);
    falla(devolver(a, 1, 'DEV-3'), /HFIN_ANTICIPO_NO_VIGENTE/);
    falla('DELETE FROM horta_fin.devoluciones;', /HFIN_HISTORIAL_INMUTABLE/);
  });

  it('dos devoluciones simultáneas no dejan el saldo negativo', async () => {
    const a = Number(uno(anticipo(10000, 'ANT-CONC')));
    const primera = pg.sqlParalelo(`BEGIN; ${devolver(a, 8000, 'CONC-1')} SELECT pg_sleep(1.5); COMMIT;`);
    await esperar(500);
    const segunda = await pg.sqlParalelo(devolver(a, 8000, 'CONC-2'));
    assert.ok((await primera).ok);
    assert.ok(!segunda.ok);
    assert.match(segunda.salida, /HFIN_SALDO_INSUFICIENTE/);
    assert.equal(saldo(a), 2000);
  });

  it('reembolsos: solo gasto propio aprobado, sin duplicados ni pagos parciales', () => {
    const crear = (b: number, monto: number) =>
      `INSERT INTO horta_fin.reembolsos (boleta_id, trabajador_id, monto, usuario) VALUES (${b}, 1, ${monto}, 'prueba') RETURNING id;`;
    const pagar = (r: number, monto: number, ref: string) =>
      `INSERT INTO horta_fin.pagos (reembolso_id, fecha, monto, medio, referencia, usuario) VALUES (${r}, '2026-11-25', ${monto}, 'TRANSFERENCIA', '${ref}', 'prueba');`;
    falla(crear(13, 13000), /HFIN_SOLO_DINERO_PROPIO/);
    falla(crear(21, 1), /HFIN_REEMBOLSO_NO_CORRESPONDE/);
    const r = Number(uno(crear(21, 21000)));
    const estado = () => uno(`SELECT estado FROM horta_fin.reembolsos WHERE id = ${r};`);
    falla(crear(21, 21000), /reembolsos_vigente_uq/);
    falla(pagar(r, 21000, 'PAGO-1'), /HFIN_REEMBOLSO_NO_AUTORIZADO/);
    falla(`UPDATE horta_fin.reembolsos SET estado = 'PAGADO' WHERE id = ${r};`, /HFIN_TRANSICION_INVALIDA/);
    pg.sql(`UPDATE horta_fin.reembolsos SET estado = 'AUTORIZADO' WHERE id = ${r};`);
    falla(
      `UPDATE horta_fin.reembolsos SET estado = 'PAGADO' WHERE id = ${r};`,
      /HFIN_ESTADO_SIN_PAGO_COHERENTE/,
    );
    falla(pagar(r, 20000, 'PAGO-1'), /HFIN_PAGO_PARCIAL_NO_PERMITIDO/);
    pg.sql(pagar(r, 21000, 'PAGO-1'));
    assert.equal(estado(), 'PAGADO');
    falla(pagar(r, 21000, 'PAGO-2'), /HFIN_REEMBOLSO_NO_AUTORIZADO/);
    falla(
      "UPDATE horta_fin.revision_gastos SET estado = 'PENDIENTE', motivo = 'Revertir prueba', version = version + 1 WHERE boleta_id = 21;",
      /HFIN_ANULE_PRIMERO_EL_REEMBOLSO/,
    );
    pg.sql(
      "UPDATE horta_fin.pagos SET reversado_el = now(), reversado_por = 'prueba', reversado_motivo = 'Prueba';",
    );
    assert.equal(estado(), 'AUTORIZADO');
    pg.sql(pagar(r, 21000, 'PAGO-1'));
    assert.equal(uno('SELECT count(*) FROM horta_fin.pagos;'), '2');
  });

  it('períodos: no se cierra un mes en curso y el cerrado queda protegido', () => {
    falla(
      "INSERT INTO horta_fin.periodos (periodo, cerrado) VALUES ('2999-01', true);",
      /HFIN_MES_NO_TERMINADO/,
    );
    pg.sql("INSERT INTO horta_fin.periodos (periodo, cerrado) VALUES ('2026-09', true);");
    falla(revisar(22, 'APROBADO', '2026-09'), /HFIN_PERIODO_CERRADO/);
    falla(anticipo(1000, 'ANT-CERR', 1, '2026-09-10'), /HFIN_PERIODO_CERRADO/);
    pg.sql("UPDATE horta_fin.periodos SET cerrado = false WHERE periodo = '2026-09';");
    pg.sql(revisar(22, 'APROBADO', '2026-09'));
  });

  it('una decisión simultánea a un cierre espera y es rechazada', async () => {
    const cierre = pg.sqlParalelo(
      "BEGIN; INSERT INTO horta_fin.periodos (periodo, cerrado) VALUES ('2026-08', true); SELECT pg_sleep(1.5); COMMIT;",
    );
    await esperar(500);
    const decision = await pg.sqlParalelo(revisar(2, 'APROBADO', '2026-08'));
    assert.ok((await cierre).ok);
    assert.match(decision.salida, /HFIN_PERIODO_CERRADO/);
  });

  it('avisos: reclamo exclusivo, reintentos con espera y vencidos sin reenvío', () => {
    pg.sql(`INSERT INTO horta_fin.notificaciones (clave, tipo, trabajador_id, entidad, entidad_id, mensaje)
      SELECT 'c' || n, 'PRUEBA', 1, 'gasto', n::text, 'Mensaje ficticio' FROM generate_series(1,3) n;`);
    falla(
      "INSERT INTO horta_fin.notificaciones (clave, tipo, trabajador_id, entidad, entidad_id, mensaje) VALUES ('c1','P',1,'g','1','x');",
      /duplicate key/,
    );
    const reclamar = (n: number, t: string) =>
      uno(
        `SELECT string_agg(id::text, ',' ORDER BY id) FROM horta_fin.reclamar_notificaciones(${n}, '${t}');`,
      );
    const resultado = (id: number, t: string, r: string) =>
      uno(`SELECT horta_fin.resultado_notificacion(${id}, '${t}', '${r}', NULL, 'detalle');`);
    const A = 'token-ficticio-aaaa';
    const B = 'token-ficticio-bbbb';
    assert.equal(reclamar(2, A), '1,2');
    assert.equal(reclamar(2, B), '3');
    falla(`SELECT horta_fin.resultado_notificacion(1, '${B}', 'ENVIADO', NULL, NULL);`, /HFIN_RECLAMO_AJENO/);
    assert.equal(resultado(1, A, 'ENVIADO'), 'ENVIADO');
    assert.equal(resultado(1, A, 'ENVIADO'), 'ENVIADO');
    assert.equal(resultado(2, A, 'ERROR_TEMPORAL'), 'PENDIENTE');
    assert.equal(reclamar(5, A), '', 'respeta la espera antes de reintentar');
    pg.sql("UPDATE horta_fin.notificaciones SET reclamo_expira = now() - interval '1 second' WHERE id = 3;");
    assert.equal(reclamar(5, A), '');
    assert.equal(uno('SELECT estado FROM horta_fin.notificaciones WHERE id = 3;'), 'POR_VERIFICAR');
    assert.equal(uno('SELECT count(*) FROM horta_fin.notificaciones_intentos;'), '2');
  });

  it('auditoría inmutable; con datos, la reversa se niega', () => {
    pg.sql(`INSERT INTO horta_fin.auditoria (usuario_id, usuario, rol, accion, entidad, entidad_id, resultado, correlacion_id)
      VALUES ('1','prueba','FINANZAS','PRUEBA','x','1','OK','c');`);
    for (const s of [
      "UPDATE horta_fin.auditoria SET usuario = 'otro';",
      'DELETE FROM horta_fin.auditoria;',
      'TRUNCATE horta_fin.auditoria;',
    ]) {
      falla(s, /HFIN_HISTORIAL_INMUTABLE/);
    }
    assert.throws(() => pg.archivo(reversa(migraciones[5]!)), /HFIN_REVERSA_CON_DATOS/);
    assert.throws(() => pg.archivo(reversa(migraciones[0]!)), /HFIN_REVIERTA_PRIMERO/);
  });

  it('en ningún momento cambian los objetos ni los datos de horta_demo', () => {
    assert.equal(objetosDemo(), demoAntes);
    assert.equal(huella(), huellaAntes);
  });
});
