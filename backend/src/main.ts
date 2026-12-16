import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crearAplicacion } from './aplicacion';
import { cargarEnv, leerConfig } from './config';
import type { Almacen } from './repos/almacen';
import { AlmacenDemo } from './repos/demo/almacenDemo';
import { crearSemilla } from './repos/demo/semilla';
import { AlmacenUsuarios } from './seguridad/usuarios';

async function iniciar(): Promise<void> {
  cargarEnv();
  const config = leerConfig();
  let almacen: Almacen;
  if (config.modo === 'demo') {
    almacen = new AlmacenDemo(join(config.carpetaDatos, 'datos.json'), () => crearSemilla());
  } else if (config.pilotoEscritura) {
    const { crearAlmacenPiloto } = await import('./repos/postgres/almacenPiloto');
    almacen = await crearAlmacenPiloto(config.postgres!);
  } else {
    // Carga diferida: en modo DEMO no se importa nada relacionado con PostgreSQL.
    const { AlmacenPostgres } = await import('./repos/postgres/almacenPostgres');
    const { crearEjecutorPg } = await import('./repos/postgres/ejecutorPg');
    almacen = new AlmacenPostgres(
      await crearEjecutorPg(config.postgres!),
      join(config.carpetaDatos, 'auditoria.jsonl'),
    );
  }
  const usuarios = new AlmacenUsuarios(join(config.carpetaDatos, 'usuarios.json'));
  const aqui = dirname(fileURLToPath(import.meta.url));
  const web = [resolve(aqui, '../web'), resolve(process.cwd(), 'dist/web')].find((c) =>
    existsSync(join(c, 'index.html')),
  );
  const compilado = import.meta.url.endsWith('.mjs');
  const { servidor } = crearAplicacion({
    config,
    almacen,
    usuarios,
    carpetaWeb: compilado ? (web ?? null) : null,
  });
  servidor.on('error', (e: NodeJS.ErrnoException) => {
    console.error(
      e.code === 'EADDRINUSE' ? `El puerto ${config.puerto} está ocupado. Cambie BACKEND_PORT.` : e.message,
    );
    process.exit(1);
  });
  servidor.listen(config.puerto, config.host, () => {
    console.log(
      `HORTA IA · modo ${config.modo.toUpperCase()}${almacen.soloLectura ? ' (SOLO LECTURA)' : config.pilotoEscritura ? ' (PILOTO - ESCRITURA EN COPIA)' : ''}`,
    );
    console.log(`API: http://${config.host}:${config.puerto}/api/v1/salud`);
    if (compilado) console.log(`Dashboard: http://${config.host}:${config.puerto}`);
    if (config.host !== '127.0.0.1' && config.host !== 'localhost') {
      console.warn('ADVERTENCIA: el servidor escucha fuera de este equipo. Use HTTPS y revise la seguridad.');
    }
    if (!usuarios.listar().length) {
      console.log(
        config.modo === 'demo'
          ? 'No hay usuarios. En otra terminal ejecute: npm run demo:usuarios'
          : 'No hay usuarios. En otra terminal ejecute: npm run usuario:crear',
      );
    }
  });
  const detener = () => {
    servidor.close();
    void almacen.cerrar().finally(() => process.exit(0));
  };
  process.once('SIGINT', detener);
  process.once('SIGTERM', detener);
}

iniciar().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
