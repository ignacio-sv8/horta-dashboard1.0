/** Crea un usuario del dashboard pidiendo la contraseña sin mostrarla en pantalla. */
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { Writable } from 'node:stream';
import { NOMBRE_ROL, ROLES, type Rol } from '../shared/permisos';
import { cargarEnv, leerConfig } from '../backend/src/config';
import { AlmacenUsuarios } from '../backend/src/seguridad/usuarios';

cargarEnv();
const config = leerConfig();
let oculto = false;
const salida = new Writable({
  write(trozo, _codificacion, listo) {
    if (!oculto) process.stdout.write(trozo);
    listo();
  },
});
const rl = createInterface({ input: process.stdin, output: salida, terminal: Boolean(process.stdin.isTTY) });
const lineas = rl[Symbol.asyncIterator]();
async function preguntar(texto: string, secreto = false): Promise<string> {
  process.stdout.write(texto);
  oculto = secreto;
  const r = await lineas.next();
  oculto = false;
  if (secreto) process.stdout.write('\n');
  return String(r.value ?? '').trim();
}

try {
  console.log(`Crear usuario (modo ${config.modo})`);
  const usuario = await preguntar('Usuario: ');
  const nombre = await preguntar('Nombre completo: ');
  console.log(ROLES.map((r, i) => `  ${i + 1}) ${NOMBRE_ROL[r]}`).join('\n'));
  const rol = ROLES[Number(await preguntar('Rol (número): ')) - 1] as Rol | undefined;
  if (!rol || !nombre) throw new Error('Debe indicar nombre y un rol válido.');
  const areaId = rol === 'JEFE_AREA' ? await preguntar('Identificador del área: ') : null;
  const clave = await preguntar('Contraseña (mínimo 12 caracteres): ', true);
  if (clave !== (await preguntar('Repita la contraseña: ', true)))
    throw new Error('Las contraseñas no coinciden.');
  const almacen = new AlmacenUsuarios(join(config.carpetaDatos, 'usuarios.json'));
  await almacen.crear({ usuario, nombre, rol, areaId }, clave, new Date(), false);
  console.log('Usuario creado.');
} catch (e) {
  console.error(e instanceof Error ? e.message : e);
  process.exitCode = 1;
} finally {
  rl.close();
}
