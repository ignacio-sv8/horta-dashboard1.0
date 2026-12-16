import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { rutas } from '../../backend/src/rutas';
import { levantar, type Cliente, type Entorno } from '../ayudas';

const concreta = (r: string) =>
  r
    .replace(':periodo', '2026-10')
    .replace(':tipo', 'gastos_evento')
    .replace(/:[a-zA-Z]+/g, '1');

describe('autenticación y sesiones', () => {
  let e: Entorno;
  let ahora = new Date('2026-11-30T15:00:00Z');
  before(async () => {
    e = await levantar({ reloj: () => ahora });
  });
  after(() => e.cerrar());

  it('todo endpoint con sesión rechaza al anónimo', async () => {
    const anonimo = e.cliente();
    let revisados = 0;
    for (const r of rutas.filter((x) => (x.acceso ?? 'sesion') === 'sesion')) {
      const ruta = concreta(r.ruta);
      const res = r.metodo === 'GET' ? await anonimo.get(ruta) : await anonimo.post(ruta, {}, {});
      if (r.metodo === 'PATCH') continue;
      assert.equal(res.estado, 401, `${r.metodo} ${r.ruta}`);
      revisados++;
    }
    assert.ok(revisados > 50);
  });

  it('cookie HttpOnly + SameSite, sin token en el cuerpo, cabeceras de seguridad', async () => {
    const c = e.cliente();
    const r = await c.post('/auth/login', { usuario: 'finanzas', clave: e.claves.finanzas });
    const cookie = r.cabeceras.get('set-cookie')!;
    assert.match(cookie, /HttpOnly/);
    assert.match(cookie, /SameSite=Strict/);
    assert.ok(!JSON.stringify(r.datos).includes(cookie.split('=')[1]!.split(';')[0]!));
    assert.ok(!JSON.stringify(r.datos).includes('scrypt'));
    assert.match(r.cabeceras.get('content-security-policy')!, /default-src 'self'/);
    assert.equal(r.cabeceras.get('x-content-type-options'), 'nosniff');
    assert.equal(r.cabeceras.get('cache-control'), 'no-store');
  });

  it('el mensaje de error no revela si el usuario existe y se limita la fuerza bruta', async () => {
    const c = e.cliente();
    const a = await c.post('/auth/login', { usuario: 'auditor', clave: 'mala' });
    const b = await c.post('/auth/login', { usuario: 'noexiste', clave: 'mala' });
    assert.equal(a.datos.error.mensaje, b.datos.error.mensaje);
    for (let i = 0; i < 4; i++) await c.post('/auth/login', { usuario: 'auditor', clave: 'mala' });
    const bloqueado = await c.post('/auth/login', { usuario: 'auditor', clave: e.claves.auditor });
    assert.equal(bloqueado.estado, 429);
    ahora = new Date(ahora.getTime() + 16 * 60_000);
    assert.equal((await c.post('/auth/login', { usuario: 'auditor', clave: e.claves.auditor })).estado, 200);
  });

  it('la sesión expira por inactividad y por duración máxima; logout la invalida', async () => {
    const c = await e.como('finanzas');
    ahora = new Date(ahora.getTime() + 29 * 60_000);
    assert.equal((await c.get('/perfil')).estado, 200);
    ahora = new Date(ahora.getTime() + 31 * 60_000);
    assert.equal((await c.get('/perfil')).estado, 401);
    const d = await e.como('finanzas');
    for (let i = 0; i < 18; i++) {
      ahora = new Date(ahora.getTime() + 28 * 60_000);
      await d.get('/perfil');
    }
    assert.equal((await d.get('/perfil')).estado, 401, 'duración máxima de 8 horas');
    const f = await e.como('finanzas');
    const cookie = f.cookie;
    await f.post('/auth/logout');
    f.cookie = cookie;
    assert.equal((await f.get('/perfil')).estado, 401);
  });
});

describe('protecciones de la API', () => {
  let e: Entorno;
  let finanzas: Cliente, auditor: Cliente, jefe: Cliente, admin: Cliente;
  before(async () => {
    e = await levantar();
    [finanzas, auditor, jefe, admin] = await Promise.all([
      e.como('finanzas'),
      e.como('auditor'),
      e.como('jefe'),
      e.como('admin'),
    ]);
  });
  after(() => e.cerrar());

  it('exige CSRF y origen permitido', async () => {
    const sin = await finanzas.post('/auth/logout', {}, { cabeceras: { 'X-CSRF-Token': 'falso' } });
    assert.equal(sin.estado, 403);
    assert.equal(sin.datos.error.codigo, 'CSRF');
    const origen = await finanzas.post(
      '/auth/logout',
      {},
      { cabeceras: { Origin: 'http://malicioso.example' } },
    );
    assert.equal(origen.estado, 403);
    assert.equal(origen.cabeceras.get('access-control-allow-origin'), null);
    assert.equal((await finanzas.get('/perfil')).estado, 200);
  });

  it('el auditor no puede ejecutar ninguna acción de negocio', async () => {
    for (const r of rutas.filter(
      (x) => x.metodo !== 'GET' && x.escritura && (x.acceso ?? 'sesion') === 'sesion',
    )) {
      const res = await auditor.post(concreta(r.ruta), {});
      if (r.metodo === 'POST') assert.equal(res.estado, 403, r.ruta);
    }
  });

  it('cada rol queda limitado a sus funciones', async () => {
    assert.equal((await admin.get('/anticipos')).estado, 403);
    assert.equal((await admin.get('/saldos')).estado, 403);
    assert.equal((await finanzas.get('/usuarios')).estado, 403);
    assert.equal((await finanzas.get('/auditoria')).estado, 403);
    assert.equal((await jefe.get('/reembolsos')).estado, 403);
    assert.equal((await jefe.post('/informes/gastos_evento/exportar', { formato: 'csv' })).estado, 403);
    assert.equal((await admin.post('/trabajadores/1/estado', {})).estado, 400);
    assert.equal((await finanzas.post('/trabajadores/1/estado', {})).estado, 403);
  });

  it('el jefe de área no ve datos de otras áreas ni cambiando identificadores o filtros', async () => {
    const estado = await e.almacen.leer();
    const area = estado.areas[0]!.id;
    const ajeno = estado.comprobantes.find((c) => c.areaId !== area)!;
    const otro = estado.trabajadores.find((t) => t.areaId !== area)!;
    for (const ruta of [
      `/comprobantes/${ajeno.id}`,
      `/trabajadores/${otro.id}`,
      `/rendiciones/${ajeno.rendicionId}`,
    ]) {
      assert.equal((await jefe.get(ruta)).estado, 404, ruta);
    }
    const filtrado = await jefe.get(`/comprobantes?areaId=${otro.areaId}&porPagina=200`);
    assert.equal(filtrado.datos.total, 0);
    const propios = await jefe.get('/comprobantes?porPagina=200');
    assert.ok(propios.datos.total > 0);
    assert.ok(propios.datos.datos.every((c: any) => c.areaId === area));
    const busqueda = JSON.stringify((await jefe.get(`/busqueda?q=${encodeURIComponent(otro.nombre)}`)).datos);
    assert.ok(!busqueda.includes(otro.nombre));
    const informe = JSON.stringify((await jefe.get('/informes/gastos_trabajador')).datos);
    assert.ok(!informe.includes(otro.nombre));
  });

  it('los teléfonos se entregan enmascarados y verlos completos queda auditado', async () => {
    const t = (await e.almacen.leer()).trabajadores[0]!;
    for (const ruta of ['/trabajadores?porPagina=200', `/trabajadores/${t.id}`]) {
      assert.ok(!JSON.stringify((await admin.get(ruta)).datos).includes(t.telefono), ruta);
    }
    assert.equal((await auditor.post(`/trabajadores/${t.id}/telefono`)).estado, 403);
    assert.equal((await admin.post(`/trabajadores/${t.id}/telefono`)).estado, 200);
    const log = (await e.almacen.leer()).auditoria.at(-1)!;
    assert.match(log.accion, /TELEFONO/);
    assert.ok(!JSON.stringify(log).includes(t.telefono));
  });

  it('entradas hostiles: inyección, rutas, orden arbitrario, campos extra y cuerpos enormes', async () => {
    const inyeccion = await finanzas.get(
      `/comprobantes?q=${encodeURIComponent("' OR 1=1; DROP TABLE x;--")}`,
    );
    assert.equal(inyeccion.estado, 200);
    assert.equal(inyeccion.datos.total, 0);
    assert.equal((await finanzas.get('/comprobantes?orden=__proto__')).estado, 200);
    assert.equal((await finanzas.get('/comprobantes?porPagina=100000')).estado, 400);
    assert.equal((await finanzas.get('/comprobantes/%2e%2e%2f%2e%2e%2f.env')).estado, 404);
    assert.equal((await finanzas.get('/comprobantes/%E0%A4%A')).estado, 400);
    const extra = await finanzas.post('/comprobantes/1/aprobar', {
      versionEsperada: 0,
      estadoFinanciero: 'APROBADO',
    });
    assert.equal(extra.estado, 400);
    const enorme = await finanzas.post('/comprobantes/1/comentarios', { texto: 'x'.repeat(100_000) });
    assert.equal(enorme.estado, 413);
    assert.equal((await finanzas.get('/sql')).estado, 404);
  });

  it('un comentario con HTML se guarda como texto y la respuesta es JSON', async () => {
    const c = (await e.almacen.leer()).comprobantes.find((x) => x.estadoTecnico === 'REGISTRADO')!;
    const texto = '<script>alert(1)</script>';
    assert.equal((await finanzas.post(`/comprobantes/${c.id}/comentarios`, { texto })).estado, 200);
    const r = await finanzas.get(`/comprobantes/${c.id}`);
    assert.match(r.cabeceras.get('content-type')!, /application\/json/);
    assert.ok(JSON.stringify(r.datos).includes('<script>'));
  });

  it('los rechazos quedan auditados y la cadena se mantiene íntegra', async () => {
    const antes = (await e.almacen.leer()).auditoria.length;
    await auditor.post('/periodos/2026-10/cerrar', {});
    const log = (await e.almacen.leer()).auditoria;
    assert.equal(log.length, antes + 1);
    assert.equal(log.at(-1)!.resultado, 'RECHAZADO');
    assert.equal((await auditor.get('/auditoria/integridad')).datos.integra, true);
  });

  it('ninguna ruta permite editar o borrar la auditoría', () => {
    assert.ok(rutas.filter((r) => r.ruta.startsWith('/auditoria')).every((r) => r.metodo === 'GET'));
    assert.ok(rutas.every((r) => ['GET', 'POST', 'PATCH'].includes(r.metodo)));
  });

  it('la integración n8n está deshabilitada en DEMO y el registro no expone secretos', async () => {
    assert.equal(
      (await e.cliente().post('/integraciones/n8n/notificaciones/reclamar', { consumidor: 'x' })).estado,
      404,
    );
    const todo = e.registro.join('\n');
    for (const clave of Object.values(e.claves)) assert.ok(!todo.includes(clave));
  });

  it('un error inesperado responde sin detalles internos', async () => {
    e.almacen.fallaSimulada = 'lectura';
    const r = await finanzas.get('/comprobantes');
    e.almacen.fallaSimulada = null;
    assert.ok(r.estado >= 500);
    assert.ok(!/at |\.ts|stack/.test(JSON.stringify(r.datos)));
  });
});

describe('integración n8n (solo pruebas automatizadas)', () => {
  const token = 'token-de-prueba-completamente-ficticio-000000';
  let e: Entorno;
  before(async () => {
    e = await levantar({ config: { tokenIntegracion: token, integracionEnDemo: true } });
  });
  after(() => e.cerrar());

  it('exige el token y entrega cada aviso una sola vez', async () => {
    const c = e.cliente();
    const url = '/integraciones/n8n/notificaciones/reclamar';
    assert.equal((await c.post(url, { consumidor: 'n8n' })).estado, 401);
    await e.almacen.transaccion((s) => {
      s.notificaciones[0]!.estado = 'PENDIENTE';
      s.notificaciones[0]!.proximoIntentoEn = null;
      s.notificaciones[0]!.reclamo = null;
    });
    const auth = { cabeceras: { Authorization: `Bearer ${token}` } };
    const [a, b] = await Promise.all([
      c.post(url, { consumidor: 'n8n', limite: 50 }, auth),
      c.post(url, { consumidor: 'n8n', limite: 50 }, auth),
    ]);
    const ids = [...a.datos.mensajes, ...b.datos.mensajes].map((m: any) => m.id);
    assert.ok(ids.length > 0);
    assert.equal(new Set(ids).size, ids.length);
    const m = [...a.datos.mensajes, ...b.datos.mensajes][0];
    const res = `/integraciones/n8n/notificaciones/${m.id}/resultado`;
    assert.equal((await c.post(res, { token: 'x'.repeat(20), resultado: 'ENVIADO' }, auth)).estado, 409);
    assert.equal(
      (await c.post(res, { token: m.token, resultado: 'ENVIADO', idMensaje: 'ficticio' }, auth)).datos.estado,
      'ENVIADO',
    );
    assert.equal((await c.post(res, { token: m.token, resultado: 'ENVIADO' }, auth)).datos.estado, 'ENVIADO');
  });
});
