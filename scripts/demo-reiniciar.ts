/** Regenera los datos ficticios (conserva los usuarios). Detenga el backend antes de ejecutarlo. */
import { existsSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import { cargarEnv, leerConfig } from '../backend/src/config';
import { AlmacenDemo } from '../backend/src/repos/demo/almacenDemo';
import { crearSemilla } from '../backend/src/repos/demo/semilla';

cargarEnv();
const config = leerConfig();
if (config.modo !== 'demo') {
  console.error('Operación disponible solo en modo DEMO.');
  process.exit(1);
}
const ruta = join(config.carpetaDatos, 'datos.json');
if (existsSync(ruta)) {
  const copia = `${ruta}.anterior`;
  renameSync(ruta, copia);
  console.log(`Los datos anteriores se guardaron en ${copia}`);
}
new AlmacenDemo(ruta, () => crearSemilla());
console.log('Datos DEMO regenerados.');
