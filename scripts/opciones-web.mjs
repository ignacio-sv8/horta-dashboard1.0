import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

function logotipo(raiz) {
  const ruta = join(raiz, 'frontend/public/logo-horta.png');
  return existsSync(ruta) ? `data:image/png;base64,${readFileSync(ruta, 'base64')}` : '';
}

export const opcionesWeb = (raiz, destino, produccion) => ({
  absWorkingDir: raiz,
  entryPoints: [
    { in: join(raiz, 'frontend/src/main.tsx'), out: 'app' },
    { in: join(raiz, 'frontend/src/estilos.css'), out: 'app' },
  ],
  outdir: destino,
  bundle: true,
  format: 'esm',
  target: ['es2022', 'chrome111', 'edge111', 'firefox115', 'safari16.4'],
  jsx: 'automatic',
  minify: produccion,
  sourcemap: produccion ? false : 'inline',
  define: {
    'process.env.NODE_ENV': JSON.stringify(produccion ? 'production' : 'development'),
    __HORTA_LOGO__: JSON.stringify(logotipo(raiz)),
  },
  legalComments: 'linked',
  logLevel: 'info',
});
