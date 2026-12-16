import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { leerConfig } from '../../backend/src/config';
import { celdaCsv } from '../../backend/src/servicios/exportar/csv';
import { pareceFormula } from '../../backend/src/servicios/exportar/seguro';
import { crearHash, verificarClave } from '../../backend/src/seguridad/password';
import { clp, enmascararTelefono, fecha, fechaHora, fechaLocal, fechaValida } from '../../shared/formato';
import { permisosEfectivos, PERMISOS_DE_ESCRITURA, PERMISOS_POR_ROL } from '../../shared/permisos';

describe('formatos chilenos', () => {
  it('montos en pesos sin decimales', () => {
    assert.match(clp(1234567), /^\$\s?1\.234\.567$/);
    assert.match(clp(0), /^\$\s?0$/);
  });
  it('fechas DD-MM-AAAA sin desfase por zona horaria', () => {
    assert.equal(fecha('2026-01-01'), '01-01-2026');
    assert.equal(fechaValida('2026-02-29'), false);
    assert.equal(fechaValida('2028-02-29'), true);
  });
  it('America/Santiago respeta horario de verano e invierno', () => {
    assert.equal(fechaLocal('2026-01-01T02:30:00Z'), '2025-12-31');
    assert.equal(fechaHora('2026-07-01T12:00:00Z'), '01-07-2026 08:00'); // UTC-4
    assert.equal(fechaHora('2026-12-01T12:00:00Z'), '01-12-2026 09:00'); // UTC-3
  });
  it('enmascara teléfonos', () => {
    const m = enmascararTelefono('56912345678');
    assert.ok(!m.includes('12345'));
    assert.ok(m.endsWith('678') || m.endsWith('5678'));
  });
});

describe('seguridad básica', () => {
  it('neutraliza fórmulas en CSV', () => {
    for (const v of ['=1+1', '+SUM(A1)', '-2+3', '@cmd', '  =HYPERLINK("x")', '\t=1', '＝1']) {
      assert.ok(pareceFormula(v), v);
      assert.ok(celdaCsv(v).startsWith('"\''), v);
    }
    assert.equal(celdaCsv('Comercio normal'), 'Comercio normal');
    assert.equal(celdaCsv(-500), '-500');
  });
  it('las contraseñas se guardan con scrypt y sal distinta', async () => {
    const a = await crearHash('Una-clave-de-prueba-123');
    const b = await crearHash('Una-clave-de-prueba-123');
    assert.notEqual(a, b);
    assert.match(a, /^scrypt/);
    assert.ok(!a.includes('Una-clave'));
    assert.equal(await verificarClave('Una-clave-de-prueba-123', a), true);
    assert.equal(await verificarClave('otra', a), false);
  });
  it('la configuración rechaza el puerto de n8n y la cuenta postgres', () => {
    assert.throws(() => leerConfig({ BACKEND_PORT: '5678' }), /5678/);
    assert.throws(
      () => leerConfig({ APP_MODE: 'postgres', PGUSER: 'postgres', PGPASSWORD: 'x' }),
      /postgres/,
    );
    assert.throws(() => leerConfig({ N8N_API_TOKEN: 'corto' }), /32/);
    assert.equal(
      leerConfig({ PGPASSWORD: 'x', PGUSER: 'postgres' }).postgres,
      null,
      'DEMO no lee variables PG',
    );
    assert.notEqual(
      leerConfig({}).carpetaDatos,
      leerConfig({ APP_MODE: 'postgres', PGUSER: 'lectura', PGPASSWORD: 'x' }).carpetaDatos,
    );
  });
});

describe('matriz de permisos', () => {
  it('separación de funciones', () => {
    for (const p of ['comprobantes.aprobar', 'comprobantes.revertir', 'reembolsos.pagar'] as const) {
      assert.ok(!PERMISOS_POR_ROL.SUPERADMIN.includes(p), p);
      assert.ok(!PERMISOS_POR_ROL.ADMINISTRACION.includes(p), p);
    }
    assert.ok(!PERMISOS_POR_ROL.JEFE_AREA.includes('comprobantes.aprobar'));
    assert.ok(PERMISOS_POR_ROL.AUDITOR.every((p) => !PERMISOS_DE_ESCRITURA.includes(p)));
  });
  it('no permite escalar a un auditor ni dar vistas consolidadas a un jefe de área', () => {
    assert.ok(!permisosEfectivos('AUDITOR', ['comprobantes.aprobar']).includes('comprobantes.aprobar'));
    assert.ok(
      !permisosEfectivos('JEFE_AREA', ['saldos.ver', 'reembolsos.pagar']).some(
        (p) => p === 'saldos.ver' || p === 'reembolsos.pagar',
      ),
    );
    assert.ok(!permisosEfectivos('FINANZAS', [], ['reembolsos.pagar']).includes('reembolsos.pagar'));
  });
});
