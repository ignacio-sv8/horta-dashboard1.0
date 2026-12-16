import { existsSync, readFileSync } from 'node:fs';
import { permisosEfectivos, type Permiso, type Rol } from '../../../shared/permisos';
import { ErrorApp, noEncontrado, regla } from '../errores';
import { escribirAtomico } from '../repos/archivos';
import { crearHash, exigirClaveRobusta } from './password';

export interface Usuario {
  id: string;
  usuario: string;
  nombre: string;
  rol: Rol;
  areaId: string | null;
  permisosAdicionales: Permiso[];
  permisosRevocados: Permiso[];
  activo: boolean;
  debeCambiarClave: boolean;
  hash: string;
  creadoEn: string;
  ultimoAcceso: string | null;
  version: number;
}

export type UsuarioPublico = Omit<Usuario, 'hash'> & { permisos: Permiso[] };

export const publico = ({ hash: _hash, ...u }: Usuario): UsuarioPublico => ({
  ...u,
  permisos: permisosEfectivos(u.rol, u.permisosAdicionales, u.permisosRevocados),
});

export const normalizarUsuario = (u: string): string => u.trim().toLowerCase();

export interface DatosUsuario {
  usuario: string;
  nombre: string;
  rol: Rol;
  areaId?: string | null;
  permisosAdicionales?: Permiso[];
  permisosRevocados?: Permiso[];
}

/** Cuentas del dashboard, separadas de los datos de negocio y de las cuentas de base de datos. */
export class AlmacenUsuarios {
  private memoria: Usuario[] = [];
  private cola: Promise<unknown> = Promise.resolve();

  constructor(private readonly ruta: string | null) {}

  listar(): Usuario[] {
    if (!this.ruta) return this.memoria;
    if (!existsSync(this.ruta)) return [];
    return (JSON.parse(readFileSync(this.ruta, 'utf8')) as { usuarios: Usuario[] }).usuarios;
  }

  porId(id: string): Usuario | undefined {
    return this.listar().find((u) => u.id === id);
  }

  porNombre(usuario: string): Usuario | undefined {
    const n = normalizarUsuario(usuario);
    return this.listar().find((u) => u.usuario === n);
  }

  /** `fn` es síncrona: lectura, cambio y escritura quedan serializados. */
  modificar<T>(fn: (usuarios: Usuario[]) => T): Promise<T> {
    const promesa = this.cola.then(() => {
      const copia = structuredClone(this.listar());
      const resultado = fn(copia);
      if (this.ruta) escribirAtomico(this.ruta, JSON.stringify({ usuarios: copia }, null, 2));
      else this.memoria = copia;
      return resultado;
    });
    this.cola = promesa.catch(() => undefined);
    return promesa;
  }

  async crear(datos: DatosUsuario, clave: string, ahora: Date, debeCambiarClave: boolean): Promise<Usuario> {
    const usuario = normalizarUsuario(datos.usuario);
    if (!/^[a-z0-9._-]{3,40}$/.test(usuario)) {
      throw new ErrorApp(
        'VALIDACION',
        'El usuario admite de 3 a 40 letras, números, punto, guion o guion bajo.',
      );
    }
    if (datos.rol === 'JEFE_AREA' && !datos.areaId) throw regla('Un jefe de área necesita un área asignada.');
    exigirClaveRobusta(clave, usuario);
    const hash = await crearHash(clave);
    return this.modificar((usuarios) => {
      if (usuarios.some((u) => u.usuario === usuario))
        throw new ErrorApp('DUPLICADO', 'Ese usuario ya existe.');
      const siguiente = Math.max(0, ...usuarios.map((u) => Number(u.id.slice(4)))) + 1;
      const nuevo: Usuario = {
        id: `USR-${String(siguiente).padStart(4, '0')}`,
        usuario,
        nombre: datos.nombre.trim(),
        rol: datos.rol,
        areaId: datos.rol === 'JEFE_AREA' ? (datos.areaId ?? null) : null,
        permisosAdicionales: datos.permisosAdicionales ?? [],
        permisosRevocados: datos.permisosRevocados ?? [],
        activo: true,
        debeCambiarClave,
        hash,
        creadoEn: ahora.toISOString(),
        ultimoAcceso: null,
        version: 1,
      };
      usuarios.push(nuevo);
      return nuevo;
    });
  }

  actualizar(
    id: string,
    versionEsperada: number,
    cambios: Partial<
      Pick<Usuario, 'nombre' | 'rol' | 'areaId' | 'permisosAdicionales' | 'permisosRevocados' | 'activo'>
    >,
  ): Promise<{ antes: Usuario; despues: Usuario }> {
    return this.modificar((usuarios) => {
      const u = usuarios.find((x) => x.id === id);
      if (!u) throw noEncontrado('El usuario');
      if (u.version !== versionEsperada) {
        throw new ErrorApp(
          'CONFLICTO_VERSION',
          'El usuario fue modificado por otra persona. Actualice la pantalla.',
        );
      }
      const antes = structuredClone(u);
      Object.assign(u, cambios);
      if (u.rol !== 'JEFE_AREA') u.areaId = null;
      else if (!u.areaId) throw regla('Un jefe de área necesita un área asignada.');
      if (!usuarios.some((x) => x.activo && x.rol === 'SUPERADMIN')) {
        throw regla('Debe quedar al menos un superadministrador activo.');
      }
      u.version++;
      return { antes, despues: structuredClone(u) };
    });
  }

  async cambiarClave(id: string, clave: string, debeCambiarClave: boolean): Promise<Usuario> {
    const actual = this.porId(id);
    if (!actual) throw noEncontrado('El usuario');
    exigirClaveRobusta(clave, actual.usuario);
    const hash = await crearHash(clave);
    return this.modificar((usuarios) => {
      const u = usuarios.find((x) => x.id === id);
      if (!u) throw noEncontrado('El usuario');
      u.hash = hash;
      u.debeCambiarClave = debeCambiarClave;
      u.version++;
      return structuredClone(u);
    });
  }

  marcarAcceso(id: string, ahora: Date): Promise<void> {
    return this.modificar((usuarios) => {
      const u = usuarios.find((x) => x.id === id);
      if (u) u.ultimoAcceso = ahora.toISOString();
    });
  }
}
