/** Crea un usuario por rol para el modo DEMO, con contraseñas aleatorias que se muestran UNA sola vez. */
import { join } from 'node:path';
import { cargarEnv, leerConfig } from '../backend/src/config';
import { crearSemilla } from '../backend/src/repos/demo/semilla';
import { AlmacenDemo } from '../backend/src/repos/demo/almacenDemo';
import { claveAleatoria } from '../backend/src/seguridad/password';
import { AlmacenUsuarios, type DatosUsuario } from '../backend/src/seguridad/usuarios';

cargarEnv();
const config = leerConfig();
if (config.modo !== 'demo') {
  console.error('Este comando solo funciona con APP_MODE=demo. Use "npm run usuario:crear".');
  process.exit(1);
}
const datos = new AlmacenDemo(join(config.carpetaDatos, 'datos.json'), () => crearSemilla());
const areaJefe = (await datos.leer()).areas[0]!;
const usuarios = new AlmacenUsuarios(join(config.carpetaDatos, 'usuarios.json'));
const lista: DatosUsuario[] = [
  { usuario: 'superadmin', nombre: 'Superadministrador Demo', rol: 'SUPERADMIN' },
  { usuario: 'admin', nombre: 'Administración Demo', rol: 'ADMINISTRACION' },
  { usuario: 'finanzas', nombre: 'Finanzas Demo', rol: 'FINANZAS' },
  { usuario: 'jefe', nombre: `Jefatura ${areaJefe.nombre} Demo`, rol: 'JEFE_AREA', areaId: areaJefe.id },
  { usuario: 'auditor', nombre: 'Auditoría Demo', rol: 'AUDITOR' },
];
const restablecer = process.argv.includes('--restablecer');
const filas: Record<string, string>[] = [];
for (const d of lista) {
  const existente = usuarios.porNombre(d.usuario);
  const clave = claveAleatoria();
  if (!existente) await usuarios.crear(d, clave, new Date(), false);
  else if (restablecer) await usuarios.cambiarClave(existente.id, clave, false);
  filas.push({
    usuario: d.usuario,
    rol: d.rol,
    contraseña: existente && !restablecer ? '(sin cambios)' : clave,
  });
}
console.table(filas);
console.log('Anote las contraseñas ahora: no se guardan en texto y no volverán a mostrarse.');
console.log('Para generar nuevas: npm run demo:usuarios -- --restablecer');
