/** Flujos principales en un navegador real. Requiere `npm run build` y Chrome o Edge instalado. */
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { after, before, describe, it } from 'node:test';
import { chromium, type Browser, type Page } from 'playwright';
import { bloqueosAprobacion } from '../../backend/src/servicios/comprobantes';
import { AHORA, levantar, type Entorno, type Nombre } from '../ayudas';

describe('flujos en el navegador', () => {
  let e: Entorno;
  let navegador: Browser;
  const abiertas: { pagina: Page; errores: string[] }[] = [];
  before(async () => {
    e = await levantar({ web: true });
    navegador = await chromium.launch({ channel: process.env.HORTA_NAVEGADOR ?? 'chrome' });
  });
  after(async () => {
    await navegador?.close();
    await e?.cerrar();
  });

  async function entrar(usuario: Nombre) {
    const contexto = await navegador.newContext({
      viewport: { width: 1440, height: 900 },
      acceptDownloads: true,
    });
    const pagina = await contexto.newPage();
    pagina.setDefaultTimeout(10_000);
    const errores: string[] = [];
    pagina.on('pageerror', (x) => errores.push(x.message));
    abiertas.push({ pagina, errores });
    await pagina.goto(e.base);
    await pagina.fill('#usuario', usuario);
    await pagina.fill('#clave', e.claves[usuario]);
    await pagina.click('button[type=submit]');
    await pagina.waitForSelector('main h1');
    return { pagina, errores };
  }
  const ir = async (pagina: Page, ruta: string) => {
    await pagina.evaluate((r) => {
      history.pushState({}, '', r);
      dispatchEvent(new PopStateEvent('popstate'));
    }, ruta);
    await pagina.waitForSelector('main h1');
    await pagina.waitForLoadState('networkidle');
  };
  const elegibles = async () => {
    const s = await e.almacen.leer();
    return s.comprobantes.filter(
      (c) =>
        c.origenFondos === 'PROPIO' &&
        c.duplicado === 'NINGUNO' &&
        c.estadoFinanciero === 'PENDIENTE' &&
        c.fechaDocumento?.startsWith('2026-11') &&
        bloqueosAprobacion(s, c, AHORA.toISOString().slice(0, 10)).length === 0,
    );
  };
  const dialogo = (p: Page) => p.locator('dialog[open]');
  const confirmar = async (p: Page) => {
    await dialogo(p).locator('button[type=submit]').click();
    await dialogo(p)
      .waitFor({ state: 'detached' })
      .catch(async (x) => {
        throw new Error(`El diálogo no se cerró: ${await dialogo(p).innerText()}`, { cause: x });
      });
  };

  it('rechaza una contraseña incorrecta con un mensaje genérico', async () => {
    const pagina = await (await navegador.newContext()).newPage();
    await pagina.goto(e.base);
    await pagina.fill('#usuario', 'finanzas');
    await pagina.fill('#clave', 'incorrecta-123456');
    await pagina.click('button[type=submit]');
    await pagina.getByText('Usuario o contraseña incorrectos.').waitFor();
    assert.equal(await pagina.locator('nav').count(), 0);
  });

  it('Finanzas aprueba un gasto: crea el reembolso, el aviso y la auditoría', async () => {
    const { pagina, errores } = await entrar('finanzas');
    const c = (await elegibles())[0]!;
    await ir(pagina, `/comprobantes/${c.id}`);
    await pagina.getByRole('button', { name: 'Aprobar', exact: true }).click();
    await confirmar(pagina);
    await pagina.getByText('Aprobado', { exact: true }).first().waitFor();
    const s = await e.almacen.leer();
    assert.equal(s.comprobantes.find((x) => x.id === c.id)!.estadoFinanciero, 'APROBADO');
    assert.equal(s.reembolsos.filter((r) => r.comprobanteId === c.id).length, 1);
    assert.ok(s.notificaciones.some((n) => n.entidadId === c.id && n.estado === 'PENDIENTE'));
    assert.ok(s.auditoria.some((a) => a.entidadId === c.id && a.usuario === 'Usuario finanzas'));
    assert.deepEqual(errores, []);
  });

  it('rechazar exige un motivo', async () => {
    const { pagina } = await entrar('finanzas');
    const c = (await elegibles())[0]!;
    await ir(pagina, `/comprobantes/${c.id}`);
    await pagina.getByRole('button', { name: 'Rechazar', exact: true }).click();
    await dialogo(pagina).locator('button[type=submit]').click();
    await dialogo(pagina)
      .getByText('Campo obligatorio.')
      .or(dialogo(pagina).getByText('Escriba al menos'))
      .first()
      .waitFor();
    assert.equal(
      (await e.almacen.leer()).comprobantes.find((x) => x.id === c.id)!.estadoFinanciero,
      'PENDIENTE',
    );
    await pagina.fill('#campo-motivo', 'El documento no corresponde al evento');
    await confirmar(pagina);
    assert.equal(
      (await e.almacen.leer()).comprobantes.find((x) => x.id === c.id)!.estadoFinanciero,
      'RECHAZADO',
    );
  });

  it('la aprobación de varios muestra resumen y exige confirmación', async () => {
    const { pagina } = await entrar('finanzas');
    const [a, b] = await elegibles();
    await ir(pagina, '/comprobantes?estadoFinanciero=POR_REVISAR&origen=PROPIO');
    for (const c of [a!, b!]) {
      await pagina.fill('main input[type=search]', c.id);
      await pagina.getByRole('checkbox', { name: `Seleccionar ${c.id}` }).check();
    }
    await pagina.getByRole('button', { name: 'Revisar y aprobar' }).click();
    await dialogo(pagina).getByText('pueden aprobarse').waitFor();
    await dialogo(pagina).locator('button[type=submit]').click();
    assert.equal(
      (await e.almacen.leer()).comprobantes.find((x) => x.id === a!.id)!.estadoFinanciero,
      'PENDIENTE',
    );
    await pagina.check('#campo-confirmacion');
    await confirmar(pagina);
    const s = await e.almacen.leer();
    for (const c of [a!, b!])
      assert.equal(s.comprobantes.find((x) => x.id === c.id)!.estadoFinanciero, 'APROBADO');
  });

  it('Administración autoriza una solicitud y no ve módulos financieros', async () => {
    const { pagina, errores } = await entrar('admin');
    assert.equal(await pagina.getByRole('link', { name: 'Anticipos' }).count(), 0);
    const s = await e.almacen.leer();
    const t = s.trabajadores.find(
      (x) => x.estado === 'PENDIENTE' && s.areas.find((a) => a.id === x.areaId)!.activa,
    )!;
    await ir(pagina, `/trabajadores/${t.id}`);
    await pagina.getByRole('button', { name: 'Autorizar', exact: true }).click();
    await pagina.fill('#campo-motivo', 'corto');
    await dialogo(pagina).locator('button[type=submit]').click();
    await dialogo(pagina).getByText('Escriba al menos 8 caracteres.').waitFor();
    await pagina.fill('#campo-motivo', 'Identidad confirmada con jefatura');
    await confirmar(pagina);
    assert.equal((await e.almacen.leer()).trabajadores.find((x) => x.id === t.id)!.estado, 'AUTORIZADO');
    assert.deepEqual(errores, []);
  });

  it('descarga el informe en los tres formatos', async () => {
    const { pagina } = await entrar('finanzas');
    await ir(pagina, '/informes');
    for (const [formato, firma] of [
      ['XLSX', 'PK'],
      ['CSV', ''],
      ['PDF', '%PDF'],
    ] as const) {
      const [descarga] = await Promise.all([
        pagina.waitForEvent('download'),
        pagina.getByRole('button', { name: formato, exact: true }).click(),
      ]);
      const ruta = await descarga.path();
      assert.ok(descarga.suggestedFilename().toLowerCase().endsWith(formato.toLowerCase()));
      assert.ok(statSync(ruta).size > 200);
      assert.ok(readFileSync(ruta).subarray(0, 4).toString('latin1').startsWith(firma));
    }
  });

  it('el auditor y el jefe de área no tienen botones de modificación', async () => {
    const c = (await elegibles())[0]!;
    const auditor = await entrar('auditor');
    await ir(auditor.pagina, `/comprobantes/${c.id}`);
    assert.equal(
      await auditor.pagina.getByRole('button', { name: /^(Aprobar|Rechazar|Observar|Comentar)$/ }).count(),
      0,
    );
    const jefe = await entrar('jefe');
    for (const nombre of ['Anticipos', 'Reembolsos', 'Saldos', 'Auditoría', 'Usuarios y permisos']) {
      assert.equal(await jefe.pagina.getByRole('link', { name: nombre }).count(), 0, nombre);
    }
    await ir(jefe.pagina, '/auditoria');
    await jefe.pagina.getByText('No tiene permiso para ver esta sección').waitFor();
    assert.deepEqual([...auditor.errores, ...jefe.errores], []);
  });

  it('cambia de tema, busca con Ctrl+K y cierra la sesión', async () => {
    const { pagina, errores } = await entrar('finanzas');
    await pagina.getByRole('button', { name: /Activar modo/ }).click();
    assert.ok(await pagina.evaluate(() => document.documentElement.dataset.tema));
    await pagina.keyboard.press('Control+k');
    await pagina.keyboard.type('CMP-00001');
    await pagina
      .getByRole('option')
      .or(pagina.locator('.resultados a, .resultados button'))
      .first()
      .waitFor();
    await pagina.getByRole('button', { name: 'Menú de perfil' }).click();
    await pagina
      .getByRole('button', { name: /Cerrar sesión/ })
      .or(pagina.getByRole('menuitem', { name: /Cerrar sesión/ }))
      .first()
      .click();
    await pagina.waitForSelector('#usuario');
    assert.deepEqual(errores, []);
  });
});
