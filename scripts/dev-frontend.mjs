// Servidor de desarrollo: recompila el frontend al guardar y reenvía /api al backend.
import { existsSync } from 'node:fs';
import { mkdir, readFile } from 'node:fs/promises';
import { createServer, request } from 'node:http';
import { dirname, extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';
import { opcionesWeb } from './opciones-web.mjs';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
if (existsSync(join(raiz, '.env'))) process.loadEnvFile(join(raiz, '.env'));
const puerto = Number(process.env.FRONTEND_PORT || 5173);
const backend = Number(process.env.BACKEND_PORT || 3001);
if (puerto === 5678 || backend === 5678) throw new Error('El puerto 5678 está reservado para n8n.');

const salida = join(raiz, '.dev/web');
await mkdir(salida, { recursive: true });
const contexto = await esbuild.context(opcionesWeb(raiz, salida, false));
await contexto.rebuild();
await contexto.watch();

const tipos = {
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
};

createServer(async (req, res) => {
  if (req.url?.startsWith('/api/')) {
    // Se conserva la cabecera Host: el backend la valida contra los orígenes permitidos.
    const proxy = request(
      { host: '127.0.0.1', port: backend, method: req.method, path: req.url, headers: req.headers },
      (r) => {
        res.writeHead(r.statusCode ?? 502, r.headers);
        r.pipe(res);
      },
    );
    proxy.on('error', () => {
      res.writeHead(502, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: { codigo: 'SIN_BACKEND', mensaje: 'El backend no responde.' } }));
    });
    req.pipe(proxy);
    return;
  }
  const camino = normalize(new URL(req.url ?? '/', 'http://local').pathname);
  let archivo = join(salida, camino);
  if (!archivo.startsWith(salida + sep) || !['.js', '.css'].includes(extname(archivo))) {
    archivo = join(raiz, 'frontend/index.html');
  }
  try {
    const contenido = await readFile(archivo);
    res.writeHead(200, { 'Content-Type': tipos[extname(archivo)], 'Cache-Control': 'no-store' });
    res.end(contenido);
  } catch {
    res.writeHead(404).end();
  }
}).listen(puerto, '127.0.0.1', () => console.log(`Frontend de desarrollo en http://127.0.0.1:${puerto}`));
