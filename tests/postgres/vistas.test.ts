/**
 * Prueba las vistas de contrato contra SU estructura real, en una base desechable.
 * Requiere:  HORTA_ESTRUCTURA_SQL=<volcado de SOLO ESTRUCTURA de horta_demo>
 */
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { AlmacenPostgres } from '../../backend/src/repos/postgres/almacenPostgres';
import { CONSULTAS, type Filas, type NombreConsulta } from '../../backend/src/repos/postgres/consultas';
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
const sqlDir = resolve(import.meta.dirname, '../../integrations/postgres');
const ROL = 'horta_dash_lectura';

describe('vistas de contrato sobre PostgreSQL', { skip: omitir }, () => {
  let pg: ServidorTemporal;
  let huella: string;
  const leer = () => {
    const filas = {} as Filas;
    for (const n of Object.keys(CONSULTAS) as NombreConsulta[]) {
      filas[n] = JSON.parse(pg.sql(`SELECT COALESCE(json_agg(t), '[]') FROM (${CONSULTAS[n]}) t;`, ROL));
    }
    return filas;
  };
  const estado = () =>
    new AlmacenPostgres(
      { leerVistas: async () => leer(), verificar: async () => {}, cerrar: async () => {} },
      join(mkdtempSync(join(tmpdir(), 'horta-aud-')), 'auditoria.jsonl'),
    ).leer();
  const resumenDatos = () =>
    pg.sql(`SELECT md5(string_agg(x, '|' ORDER BY x)) FROM (
      SELECT row_to_json(b)::text x FROM horta_demo.boletas b
      UNION ALL SELECT row_to_json(c)::text FROM horta_demo.lote_comprobantes c
      UNION ALL SELECT row_to_json(s)::text FROM horta_demo.salida_wa s) q;`);

  before(async () => {
    pg = await iniciarServidor();
    pg.archivo(prepararEstructura(estructura!));
    pg.archivo(resolve(import.meta.dirname, 'datos_ficticios.sql'));
    huella = resumenDatos();
    pg.archivo(join(sqlDir, '00_inspeccion.sql'));
    pg.archivo(join(sqlDir, '01_vistas_contrato.sql'));
    pg.archivo(join(sqlDir, '02_rol_lectura.sql'));
  });
  after(() => pg?.detener());

  it('cada comprobante aparece una sola vez y se excluyen retirados y cancelados', async () => {
    const e = await estado();
    assert.deepEqual(e.comprobantes.map((c) => c.id).sort(), [
      'B-2',
      'C-1',
      'C-2',
      'C-3',
      'C-4',
      'C-5',
      'C-8',
    ]);
    const registrados = e.comprobantes.filter((c) => c.estadoTecnico === 'REGISTRADO');
    assert.equal(
      registrados.reduce((s, c) => s + c.monto!, 0),
      15500,
    );
  });

  it('traduce estados, respaldos, planillas y duplicados', async () => {
    const e = await estado();
    const c = Object.fromEntries(e.comprobantes.map((x) => [x.id, x]));
    assert.deepEqual(
      [
        c['C-1']!.estadoDrive,
        c['C-1']!.estadoSheets,
        c['C-1']!.duplicado,
        c['C-1']!.categoria,
        c['C-1']!.origenFondos,
      ],
      ['VERIFICADO', 'SINCRONIZADO', 'NINGUNO', 'Alimentación', 'PROPIO'],
    );
    assert.ok(c['C-1']!.confirmacionTrabajador);
    assert.equal(c['C-2']!.fechaDocumento, null, 'una fecha imposible queda vacía');
    assert.equal(c['C-2']!.monto, null, 'un monto ilegible queda vacío');
    assert.deepEqual([c['C-3']!.duplicado, c['C-3']!.duplicadoDe], ['POSIBLE', 'C-1']);
    assert.deepEqual([c['C-4']!.duplicado, c['C-4']!.duplicadoDe], ['FUERTE', 'C-1']);
    assert.equal(c['C-5']!.estadoDrive, 'NO_DISPONIBLE');
    assert.deepEqual(
      [c['B-2']!.estadoSheets, c['B-2']!.trabajadorId, c['B-2']!.estadoDrive],
      ['ERROR', '0', 'PENDIENTE'],
    );
  });

  it('vincula incidencias y no expone el número de destino en los avisos', async () => {
    const e = await estado();
    assert.deepEqual(e.incidencias.map((i) => i.comprobanteId).sort(), ['C-3', 'C-5', null].sort());
    assert.deepEqual(e.notificaciones.map((n) => n.estado).sort(), ['ENVIADO', 'PENDIENTE', 'POR_VERIFICAR']);
    assert.ok(!JSON.stringify(e.notificaciones).includes('56900000001'));
    assert.ok(e.eventos.some((x) => x.id === '2' && x.abierto === false));
  });

  it('la cuenta de lectura no accede a las tablas ni puede escribir', () => {
    for (const sentencia of [
      'SELECT * FROM horta_demo.boletas;',
      'SELECT contenido FROM horta_demo.archivos_pendientes;',
      "UPDATE horta_dash.v_areas SET nombre = 'x';",
      'SET default_transaction_read_only = off; DELETE FROM horta_dash.v_areas;',
      'SET default_transaction_read_only = off; CREATE TABLE horta_dash.x(i int);',
      'SET default_transaction_read_only = off; CREATE TABLE public.x(i int);',
    ]) {
      assert.throws(() => pg.sql(sentencia, ROL), /permission denied|read-only/i, sentencia);
    }
  });

  it('no se reinstala, se puede revertir y no modifica datos', () => {
    assert.throws(() => pg.archivo(join(sqlDir, '01_vistas_contrato.sql')), /HDASH_YA_INSTALADO/);
    pg.archivo(join(sqlDir, '09_reversa_vistas.sql'));
    assert.equal(pg.sql("SELECT to_regnamespace('horta_dash') IS NULL;"), 't');
    assert.equal(pg.sql(`SELECT count(*) FROM pg_roles WHERE rolname = '${ROL}';`), '0');
    assert.equal(resumenDatos(), huella);
  });
});
