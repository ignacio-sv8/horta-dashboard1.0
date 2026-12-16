import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, beforeEach, afterEach, describe, it } from 'node:test';
import { AlmacenDemo } from '../../backend/src/repos/demo/almacenDemo';
import { crearSemilla } from '../../backend/src/repos/demo/semilla';
import { bloqueosAprobacion, evaluarMasivo } from '../../backend/src/servicios/comprobantes';
import type { Comprobante, Estado } from '../../shared/tipos';
import { AHORA, levantar, type Cliente, type Entorno } from '../ayudas';

const HOY = '2026-11-30';
let e: Entorno;
let fz: Cliente;
const estado = () => e.almacen.leer() as Promise<Estado>;
const gasto = async (id: string) => (await estado()).comprobantes.find((c) => c.id === id)!;
/** Primer gasto de noviembre aprobable que cumpla la condición. */
async function aprobable(f: (c: Comprobante, s: Estado) => boolean = () => true): Promise<Comprobante> {
  const s = await estado();
  const c = s.comprobantes.find(
    (x) =>
      x.estadoFinanciero === 'PENDIENTE' &&
      x.duplicado === 'NINGUNO' &&
      !bloqueosAprobacion(s, x, HOY).length &&
      f(x, s),
  );
  assert.ok(c, 'la semilla debe contener un gasto que cumpla la condición');
  return c;
}
const aprobar = (c: Comprobante, extra: Record<string, unknown> = {}, clave?: string) =>
  fz.post(
    `/comprobantes/${c.id}/aprobar`,
    { versionEsperada: c.version, periodo: '2026-11', ...extra },
    { clave },
  );
const ok = (r: { estado: number; datos: any }) => assert.equal(r.estado, 200, JSON.stringify(r.datos));
const conFondos = (origen: string) => (c: Comprobante, s: Estado) =>
  c.origenFondos === origen && s.trabajadores.find((t) => t.id === c.trabajadorId)!.estado === 'AUTORIZADO';

describe('reglas financieras', () => {
  beforeEach(async () => {
    e = await levantar();
    fz = await e.como('finanzas');
  });
  afterEach(() => e.cerrar());

  it('aprobar un gasto propio genera una sola obligación aunque se repita la petición', async () => {
    const c = await aprobable(conFondos('PROPIO'));
    const primera = await aprobar(c, {}, 'clave-aprobacion-1');
    ok(primera);
    const repetida = await aprobar(c, {}, 'clave-aprobacion-1');
    ok(repetida);
    assert.equal(repetida.datos.repetida, true);
    assert.equal((await aprobar(c, { comentario: 'otros datos' }, 'clave-aprobacion-1')).estado, 409);
    assert.equal((await aprobar(c)).estado, 409, 'versión antigua');
    const s = await estado();
    assert.equal(s.reembolsos.filter((r) => r.comprobanteId === c.id).length, 1);
    assert.equal(
      s.notificaciones.filter((n) => n.entidadId === c.id && n.tipo === 'GASTO_APROBADO').length,
      1,
    );
    assert.equal(s.imputaciones.filter((i) => i.comprobanteId === c.id).length, 0);
  });

  it('diez aprobaciones simultáneas producen un único efecto', async () => {
    const c = await aprobable(conFondos('PROPIO'));
    const r = await Promise.all(Array.from({ length: 10 }, () => aprobar(c)));
    assert.equal(r.filter((x) => x.estado === 200).length, 1);
    assert.ok(r.filter((x) => x.estado !== 200).every((x) => x.estado === 409));
    assert.equal((await estado()).reembolsos.filter((x) => x.comprobanteId === c.id).length, 1);
  });

  it('rechazar y observar exigen motivo; un duplicado fuerte no se puede aprobar', async () => {
    const c = await aprobable();
    for (const a of ['rechazar', 'observar', 'aclaracion']) {
      assert.equal(
        (await fz.post(`/comprobantes/${c.id}/${a}`, { versionEsperada: c.version })).estado,
        400,
        a,
      );
    }
    const s = await estado();
    const fuerte = s.comprobantes.find((x) => x.duplicado === 'FUERTE')!;
    assert.equal((await aprobar(fuerte)).estado, 422);
    const posible = s.comprobantes.find(
      (x) =>
        x.duplicado === 'POSIBLE' &&
        x.estadoFinanciero === 'PENDIENTE' &&
        !bloqueosAprobacion(s, x, HOY).length,
    );
    if (posible) assert.equal((await aprobar(posible)).estado, 422);
  });

  it('anticipo: saldo = entregado − rendido aprobado − devuelto, nunca negativo', async () => {
    const c = await aprobable(conFondos('ANTICIPO'));
    const nuevo = {
      trabajadorId: c.trabajadorId,
      eventoId: c.eventoId,
      fechaEntrega: '2026-11-02',
      monto: c.monto! + 5000,
      motivo: 'Anticipo de prueba',
      medio: 'TRANSFERENCIA',
      referencia: 'PRUEBA-0001',
    };
    const creado = await fz.post('/anticipos', nuevo);
    ok(creado);
    const id = creado.datos.id as string;
    assert.equal((await fz.post('/anticipos', { ...nuevo, referencia: ' prueba-0001 ' })).estado, 409);
    for (const monto of [0, -1, 10.5, 1e12, '5000']) {
      assert.equal(
        (await fz.post('/anticipos', { ...nuevo, referencia: 'PRUEBA-X', monto })).estado,
        400,
        String(monto),
      );
    }
    const detalle = async () => (await fz.get(`/anticipos/${id}`)).datos.anticipo;
    assert.equal((await detalle()).saldo, c.monto! + 5000, 'un gasto sin aprobar no descuenta');
    assert.equal((await aprobar(c)).estado, 422, 'exige elegir anticipo');
    const chico = (await fz.post('/anticipos', { ...nuevo, monto: 1, referencia: 'PRUEBA-CHICO' })).datos.id;
    assert.equal((await aprobar(c, { anticipoId: chico })).estado, 422, 'saldo insuficiente');
    ok(await aprobar(c, { anticipoId: id }));
    let a = await detalle();
    assert.equal(a.saldo, 5000);
    assert.equal((await estado()).reembolsos.filter((r) => r.comprobanteId === c.id).length, 0);
    const cambio = (accion: string, version: number) =>
      fz.post(`/anticipos/${id}/${accion}`, { versionEsperada: version, motivo: 'Motivo de prueba' });
    assert.equal((await cambio('cerrar', a.version)).estado, 422);
    assert.equal((await cambio('anular', a.version)).estado, 422);
    const devolver = (monto: number, referencia: string) =>
      fz.post(`/anticipos/${id}/devoluciones`, {
        versionEsperada: a.version,
        fecha: '2026-11-20',
        monto,
        medio: 'EFECTIVO',
        referencia,
      });
    assert.equal((await devolver(5001, 'DEV-1')).estado, 422);
    const dobles = await Promise.all([devolver(5000, 'DEV-A'), devolver(5000, 'DEV-B')]);
    assert.equal(dobles.filter((r) => r.estado === 200).length, 1);
    a = await detalle();
    assert.equal(a.saldo, 0);
    ok(await cambio('cerrar', a.version));
    const revertir = async () =>
      fz.post(`/comprobantes/${c.id}/revertir`, {
        versionEsperada: (await gasto(c.id)).version,
        motivo: 'Reversión de prueba',
      });
    assert.equal((await revertir()).estado, 422, 'anticipo cerrado');
    ok(await cambio('reabrir', (await detalle()).version));
    ok(await revertir());
    assert.equal((await detalle()).saldo, c.monto!);
    const s = await estado();
    assert.equal(s.imputaciones.filter((i) => i.comprobanteId === c.id).length, 1, 'se anula, no se borra');
    assert.ok(s.imputaciones.find((i) => i.comprobanteId === c.id)!.anulada);
  });

  it('reembolso: autorizar, pagar completo una sola vez, reversar y revertir', async () => {
    const c = await aprobable(conFondos('PROPIO'));
    ok(await aprobar(c));
    const actual = async () => (await estado()).reembolsos.find((r) => r.comprobanteId === c.id)!;
    let r = await actual();
    const pagar = (monto: number, referencia: string) =>
      fz.post(`/reembolsos/${r.id}/pagar`, {
        versionEsperada: r.version,
        fecha: HOY,
        monto,
        medio: 'TRANSFERENCIA',
        referencia,
      });
    assert.equal((await pagar(r.monto, 'PAGO-1')).estado, 422, 'sin autorización');
    ok(await fz.post(`/reembolsos/${r.id}/autorizar`, { versionEsperada: r.version }));
    r = await actual();
    assert.equal((await pagar(r.monto - 1, 'PAGO-1')).estado, 422, 'parcial');
    const dobles = await Promise.all([pagar(r.monto, 'PAGO-1'), pagar(r.monto, 'PAGO-2')]);
    assert.equal(dobles.filter((x) => x.estado === 200).length, 1);
    r = await actual();
    assert.equal(r.estado, 'PAGADO');
    assert.equal(r.pagos.length, 1);
    const revertir = async () =>
      fz.post(`/comprobantes/${c.id}/revertir`, {
        versionEsperada: (await gasto(c.id)).version,
        motivo: 'Reversión de prueba',
      });
    assert.equal((await revertir()).estado, 422, 'pagado');
    ok(
      await fz.post(`/reembolsos/${r.id}/reversar-pago`, {
        versionEsperada: r.version,
        motivo: 'Pago mal registrado',
      }),
    );
    ok(await revertir());
    r = await actual();
    assert.equal(r.estado, 'ANULADO');
    assert.equal(r.pagos.length, 1, 'el historial de pagos se conserva');
    assert.ok(r.pagos[0]!.reversado);
  });

  it('cierre mensual: explícito, protegido y con reapertura restringida', async () => {
    const lista = (await fz.get('/periodos')).datos;
    const periodos = (Array.isArray(lista) ? lista : lista.datos) as {
      periodo?: string;
      id?: string;
      cerrado: boolean;
    }[];
    const abierto = periodos
      .map((p) => ({ ...p, periodo: p.periodo ?? p.id! }))
      .find((p) => !p.cerrado && p.periodo < '2026-11')!;
    const resumen = (await fz.get(`/periodos/${abierto.periodo}`)).datos;
    const cerrar = (periodo: string, version: number, confirma: boolean) =>
      fz.post(`/periodos/${periodo}/cerrar`, {
        versionEsperada: version,
        motivo: 'Cierre de prueba',
        confirmaAdvertencias: confirma,
      });
    const enCurso = (await fz.get('/periodos/2026-11')).datos;
    assert.equal((await cerrar('2026-11', enCurso.version, true)).estado, 422);
    if (resumen.advertencias.length)
      assert.equal((await cerrar(abierto.periodo, resumen.version, false)).estado, 422);
    ok(await cerrar(abierto.periodo, resumen.version, true));
    const mov = await fz.post('/anticipos', {
      trabajadorId: (await estado()).trabajadores.find((t) => t.estado === 'AUTORIZADO')!.id,
      eventoId: (await estado()).eventos[0]!.id,
      fechaEntrega: `${abierto.periodo}-10`,
      monto: 1000,
      motivo: 'Anticipo de prueba',
      medio: 'EFECTIVO',
      referencia: 'CERRADO-1',
    });
    assert.equal(mov.estado, 409);
    assert.equal(mov.datos.error.codigo, 'PERIODO_CERRADO');
    const cerrado = (await fz.get(`/periodos/${abierto.periodo}`)).datos;
    const reabrir = { versionEsperada: cerrado.version, motivo: 'Reapertura de prueba' };
    assert.equal((await fz.post(`/periodos/${abierto.periodo}/reabrir`, reabrir)).estado, 403);
    ok(await (await e.como('superadmin')).post(`/periodos/${abierto.periodo}/reabrir`, reabrir));
    const final = (await fz.get(`/periodos/${abierto.periodo}`)).datos;
    assert.equal(final.cerrado, false);
    assert.equal(final.historial.length, cerrado.historial.length + 1);
  });

  it('aprobación masiva: requiere confirmación y es todo o nada', async () => {
    const s = await estado();
    const elegibles = s.comprobantes.filter((c) => !evaluarMasivo(s, c, HOY).length).slice(0, 3);
    assert.ok(elegibles.length >= 2);
    const malo = s.comprobantes.find((c) => c.duplicado === 'FUERTE')!;
    const items = elegibles.map((c) => ({ id: c.id, versionEsperada: c.version }));
    const url = '/comprobantes/masivo/aprobar';
    assert.equal((await fz.post(url, { items })).estado, 400);
    const mezcla = await fz.post(url, {
      confirmacion: true,
      items: [...items, { id: malo.id, versionEsperada: malo.version }],
    });
    assert.ok(mezcla.estado >= 400);
    assert.ok(
      (await estado()).comprobantes
        .filter((c) => items.some((i) => i.id === c.id))
        .every((c) => c.estadoFinanciero !== 'APROBADO'),
    );
    ok(await fz.post(url, { confirmacion: true, items }));
    assert.ok(
      (await estado()).comprobantes
        .filter((c) => items.some((i) => i.id === c.id))
        .every((c) => c.estadoFinanciero === 'APROBADO'),
    );
  });

  it('si falla el guardado no queda ningún cambio parcial', async () => {
    const c = await aprobable(conFondos('PROPIO'));
    const antes = JSON.stringify(await estado());
    e.almacen.fallaSimulada = 'escritura';
    const r = await aprobar(c);
    e.almacen.fallaSimulada = null;
    assert.equal(r.estado, 503);
    assert.equal(JSON.stringify(await estado()), antes);
  });
});

describe('maestros', () => {
  let admin: Cliente;
  before(async () => {
    e = await levantar();
    admin = await e.como('admin');
  });
  after(() => e.cerrar());

  it('áreas nacen inactivas y no se desactivan con trabajadores autorizados', async () => {
    assert.equal((await admin.post('/areas', { nombre: 'Área Nueva', motivo: 'corto' })).estado, 400);
    const r = await admin.post('/areas', { nombre: 'Área Nueva', motivo: 'Creación de prueba' });
    ok(r);
    let s = await estado();
    assert.equal(s.areas.find((a) => a.id === r.datos.id)!.activa, false);
    assert.equal(
      (await admin.post('/areas', { nombre: '  area nueva ', motivo: 'Creación de prueba' })).estado,
      409,
    );
    s = await estado();
    const conGente = s.areas.find(
      (a) => a.activa && s.trabajadores.some((t) => t.areaId === a.id && t.estado === 'AUTORIZADO'),
    )!;
    const baja = await admin.post(`/areas/${conGente.id}/estado`, {
      activa: false,
      versionEsperada: conGente.version,
      motivo: 'Prueba de baja',
    });
    assert.equal(baja.estado, 422, JSON.stringify(baja.datos));
  });

  it('los eventos nacen cerrados', async () => {
    const r = await admin.post('/eventos', {
      codigo: 'PRUEBA_2027',
      nombre: 'Evento de Prueba 2027',
      fechaInicio: '2027-03-01',
      fechaTermino: '2027-03-04',
      motivo: 'Creación de prueba',
    });
    ok(r);
    assert.equal((await estado()).eventos.find((x) => x.id === r.datos.id)!.abierto, false);
  });

  it('autorizar a un trabajador pendiente queda auditado y notificado', async () => {
    const s = await estado();
    const t = s.trabajadores.find(
      (x) => x.estado === 'PENDIENTE' && s.areas.find((a) => a.id === x.areaId)!.activa,
    )!;
    const r = await admin.post(`/trabajadores/${t.id}/estado`, {
      estado: 'AUTORIZADO',
      versionEsperada: t.version,
      motivo: 'Alta verificada en prueba',
    });
    ok(r);
    const d = await estado();
    assert.equal(d.trabajadores.find((x) => x.id === t.id)!.estado, 'AUTORIZADO');
    assert.ok(d.notificaciones.some((n) => n.trabajadorId === t.id && n.simulada));
    assert.ok(d.auditoria.some((a) => a.entidadId === t.id && a.resultado === 'OK'));
  });
});

describe('cuadratura de indicadores, listados e informes', () => {
  before(async () => {
    e = await levantar();
    fz = await e.como('finanzas');
  });
  after(() => e.cerrar());

  it('cada indicador coincide con la suma de su detalle, con distintos filtros', async () => {
    const s = await estado();
    const combinaciones = [
      '',
      'anio=2026&mes=11',
      'anio=2026&mes=10',
      `eventoId=${s.eventos[0]!.id}`,
      `areaId=${s.areas[0]!.id}`,
      `trabajadorId=${s.trabajadores[0]!.id}`,
      'categoria=Combustible',
      'origen=PROPIO',
      'origen=EMPRESA',
      'estadoFinanciero=APROBADO',
      'desde=2026-09-15&hasta=2026-10-20',
    ];
    let comparados = 0;
    for (const q of combinaciones) {
      const r = await fz.get(`/dashboard?${q}`);
      ok(r);
      for (const i of r.datos.indicadores) {
        if (!i.enlace || i.formato !== 'clp') continue;
        const detalle = await fz.get(
          `${i.enlace.ruta}?${new URLSearchParams({ ...i.enlace.params, porPagina: '1' })}`,
        );
        ok(detalle);
        const campo = (
          {
            anticipoEntregado: 'monto',
            anticipoRendido: 'rendido',
            devoluciones: 'devuelto',
            anticipoSaldo: 'saldo',
          } as Record<string, string>
        )[i.clave];
        assert.equal(
          campo ? detalle.datos.totales[campo] : detalle.datos.suma,
          i.valor,
          `${i.clave} con "${q}"`,
        );
        comparados++;
      }
    }
    assert.ok(comparados > 60, String(comparados));
  });

  it('registrado = aprobado + pendiente + observado + rechazado', async () => {
    const v = Object.fromEntries(
      (await fz.get('/dashboard')).datos.indicadores.map((i: any) => [i.clave, i.valor]),
    );
    assert.equal(v.gastoRegistrado, v.gastoAprobado + v.gastoPendiente + v.gastoObservado + v.gastoRechazado);
    assert.equal(v.anticipoSaldo, v.anticipoEntregado - v.anticipoRendido - v.devoluciones);
  });

  it('exporta XLSX, CSV y PDF válidos, con totales, y queda auditado', async () => {
    const carpeta = mkdtempSync(join(tmpdir(), 'horta-exp-'));
    const previa = (await fz.get('/informes/gastos_evento')).datos;
    const registrado = (await fz.get('/dashboard')).datos.indicadores.find(
      (i: any) => i.clave === 'gastoRegistrado',
    ).valor;
    assert.equal(previa.totales.registrado, registrado);
    const archivos: Record<string, Buffer> = {};
    for (const formato of ['xlsx', 'csv', 'pdf']) {
      const r = await fz.post('/informes/gastos_evento/exportar', { formato, filtros: {} });
      assert.equal(r.estado, 200);
      assert.match(
        r.cabeceras.get('content-disposition')!,
        new RegExp(`attachment; filename=".+\\.${formato}"`),
      );
      archivos[formato] = r.bytes;
    }
    assert.equal(archivos.pdf!.subarray(0, 5).toString(), '%PDF-');
    const csv = archivos.csv!.toString('utf8');
    assert.ok(csv.startsWith('﻿'));
    assert.ok(csv.includes(String(registrado)));
    assert.equal((await estado()).auditoria.filter((a) => a.accion === 'EXPORTAR_INFORME').length, 3);
    // Lectura independiente del XLSX (solo si hay Python con openpyxl).
    const python = ['python3', 'python'].find(
      (p) => spawnSync(p, ['-I', '-c', 'import openpyxl']).status === 0,
    );
    if (python) {
      const ruta = join(carpeta, 'informe.xlsx');
      writeFileSync(ruta, archivos.xlsx!);
      const salida = execFileSync(
        python,
        [
          '-I',
          '-c',
          'import openpyxl,sys,json; wb=openpyxl.load_workbook(sys.argv[1]); print(json.dumps([c for ws in wb for r in ws.iter_rows(values_only=True) for c in r if isinstance(c,(int,float))]))',
          ruta,
        ],
        { encoding: 'utf8' },
      );
      assert.ok((JSON.parse(salida) as number[]).includes(registrado));
    }
  });

  it('todos los informes disponibles se generan', async () => {
    const lista = (await fz.get('/informes')).datos.datos as { tipo: string }[];
    assert.ok(lista.length >= 9);
    for (const { tipo } of lista) {
      ok(await fz.get(`/informes/${tipo}`));
      for (const formato of ['xlsx', 'pdf']) {
        assert.equal(
          (await fz.post(`/informes/${tipo}/exportar`, { formato, filtros: {} })).estado,
          200,
          `${tipo} ${formato}`,
        );
      }
    }
  });
});

describe('persistencia del modo DEMO', () => {
  it('conserva los cambios al reiniciar y mantiene la semilla coherente', async () => {
    const ruta = join(mkdtempSync(join(tmpdir(), 'horta-demo-')), 'demo.json');
    const a = new AlmacenDemo(ruta, () => crearSemilla(AHORA));
    await a.transaccion((s) => {
      s.areas[0]!.nombre = 'Nombre persistido';
    });
    const b = new AlmacenDemo(ruta, () => crearSemilla(AHORA));
    const s = await b.leer();
    assert.equal(s.areas[0]!.nombre, 'Nombre persistido');
    assert.equal(s.meta.modo, 'demo');
    for (const x of s.anticipos) {
      const usado =
        s.imputaciones.filter((i) => i.anticipoId === x.id && !i.anulada).reduce((t, i) => t + i.monto, 0) +
        s.devoluciones.filter((d) => d.anticipoId === x.id && !d.anulada).reduce((t, d) => t + d.monto, 0);
      assert.ok(usado <= x.monto, x.id);
    }
    assert.ok(s.notificaciones.every((n) => n.simulada));
  });
});
