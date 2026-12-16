/**
 * Recorre cada pantalla en un navegador real. Requiere `npm run build` y Chrome o Edge instalado
 * (HORTA_NAVEGADOR=chrome|msedge). Con HORTA_CAPTURAS=<carpeta> guarda capturas.
 */
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { chromium, type Browser, type Page } from 'playwright';
import { levantar, type Entorno, type Nombre } from '../ayudas';

const capturas = process.env.HORTA_CAPTURAS;

describe('recorrido en el navegador', () => {
  let e: Entorno;
  let navegador: Browser;
  before(async () => {
    e = await levantar({ web: true });
    navegador = await chromium.launch({ channel: process.env.HORTA_NAVEGADOR ?? 'chrome' });
    if (capturas) mkdirSync(capturas, { recursive: true });
  });
  after(async () => {
    await navegador?.close();
    await e?.cerrar();
  });

  async function entrar(
    usuario: Nombre,
    vista = { width: 1440, height: 900 },
    esquema: 'light' | 'dark' = 'light',
  ) {
    const contexto = await navegador.newContext({
      viewport: vista,
      locale: 'es-CL',
      timezoneId: 'America/Santiago',
      colorScheme: esquema,
    });
    const pagina = await contexto.newPage();
    const errores: string[] = [];
    pagina.on('pageerror', (x) => errores.push(`excepción: ${x.message}`));
    pagina.on('console', (m) => {
      // El 401 inicial (sin sesión) es esperado.
      if (m.type() === 'error' && !m.text().includes('401')) errores.push(m.text());
    });
    pagina.on('response', (r) => {
      if (r.status() >= 400 && r.status() !== 401) errores.push(`${r.status()} ${r.url()}`);
    });
    await pagina.goto(e.base);
    await pagina.fill('#usuario', usuario);
    await pagina.fill('#clave', e.claves[usuario]);
    await pagina.click('button[type=submit]');
    await pagina.waitForSelector('main h1');
    return { pagina, errores, contexto };
  }

  async function ir(pagina: Page, ruta: string) {
    await pagina.evaluate((r) => {
      history.pushState({}, '', r);
      dispatchEvent(new PopStateEvent('popstate'));
    }, ruta);
    await pagina.waitForSelector('main h1');
    await pagina.waitForLoadState('networkidle');
    await pagina.waitForTimeout(150);
  }

  async function revisar(pagina: Page, nombre: string) {
    const r = await pagina.evaluate(() => ({
      desborde: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      texto: document.querySelector('main')!.innerText,
      sinNombre: [...document.querySelectorAll('button, a[href], input, select, textarea')]
        .filter((x) => {
          const el = x as HTMLInputElement;
          if (!el.offsetParent) return false;
          return !(
            el.innerText?.trim() ||
            el.getAttribute('aria-label') ||
            el.getAttribute('title') ||
            el.labels?.length
          );
        })
        .map((x) => x.outerHTML.slice(0, 120)),
    }));
    if (capturas) await pagina.screenshot({ path: join(capturas, `${nombre}.png`), fullPage: true });
    assert.ok(r.desborde <= 1, `${nombre}: desborde horizontal de ${r.desborde}px`);
    assert.doesNotMatch(r.texto, /undefined|NaN|\[object/, `${nombre}: texto defectuoso`);
    assert.deepEqual(r.sinNombre, [], `${nombre}: controles sin nombre accesible`);
  }

  async function rutasDe(): Promise<string[]> {
    const s = await e.almacen.leer();
    return [
      '/',
      '/rendiciones',
      `/rendiciones/${s.rendiciones[0]!.id}`,
      '/comprobantes',
      `/comprobantes/${s.comprobantes[0]!.id}`,
      '/trabajadores',
      `/trabajadores/${s.trabajadores[0]!.id}`,
      '/areas',
      '/eventos',
      `/eventos/${s.eventos[2]!.id}`,
      '/anticipos',
      `/anticipos/${s.anticipos[0]!.id}`,
      '/reembolsos',
      `/reembolsos/${s.reembolsos[0]!.id}`,
      '/saldos',
      '/cierres',
      `/cierres/${s.periodos[0]!.id}`,
      '/informes',
      '/incidencias',
      `/incidencias/${s.incidencias[0]!.id}`,
      '/notificaciones',
      '/auditoria',
      '/configuracion',
      '/usuarios',
      '/perfil',
    ];
  }
  const nombreDe = (r: string) => (r === '/' ? 'inicio' : r.slice(1).replaceAll('/', '_'));

  for (const [etiqueta, vista, esquema] of [
    ['escritorio', { width: 1440, height: 900 }, 'light'],
    ['oscuro', { width: 1280, height: 800 }, 'dark'],
    ['movil', { width: 390, height: 844 }, 'light'],
  ] as const) {
    it(`todas las pantallas cargan sin errores (${etiqueta})`, async () => {
      const { pagina, errores, contexto } = await entrar('superadmin', vista, esquema);
      const fallos: string[] = [];
      for (const ruta of await rutasDe()) {
        try {
          await ir(pagina, ruta);
          await revisar(pagina, `${etiqueta}-${nombreDe(ruta)}`);
        } catch (x) {
          fallos.push(`${ruta}: ${(x as Error).message.split('\n').slice(0, 4).join(' ')}`);
        }
        fallos.push(...errores.splice(0).map((m) => `${ruta}: ${m}`));
      }
      await contexto.close();
      assert.deepEqual(fallos, []);
    });
  }
});
