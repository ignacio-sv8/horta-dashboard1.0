import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, resolve, sep } from 'node:path';
import type { Respuesta } from './nucleo';

const TIPOS: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.map': 'application/json',
};

/** Sirve el frontend compilado; cualquier ruta desconocida entrega index.html (SPA). */
export function estatico(carpeta: string, ruta: string): Respuesta | null {
  const base = resolve(carpeta);
  const indice = join(base, 'index.html');
  if (!existsSync(indice)) return null;
  let destino: string;
  try {
    destino = resolve(base, `.${decodeURIComponent(ruta)}`);
  } catch {
    return null;
  }
  const dentro = destino === base || destino.startsWith(base + sep);
  if (!dentro || !existsSync(destino) || !statSync(destino).isFile()) {
    if (extname(ruta))
      return { estado: 404, json: { error: { codigo: 'NO_ENCONTRADO', mensaje: 'No existe.' } } };
    destino = indice;
  }
  return {
    archivo: {
      contenido: readFileSync(destino),
      tipo: TIPOS[extname(destino)] ?? 'application/octet-stream',
    },
    cabeceras: { 'Cache-Control': 'no-cache' },
  };
}
