import { LuKeyRound, LuPlus } from 'react-icons/lu';
import { fechaHora } from '../../../shared/formato';
import { NOMBRE_ROL, PERMISOS, type Permiso } from '../../../shared/permisos';
import { useConsulta } from '../app/datos';
import { useSesion } from '../app/sesion';
import { useDialogo, type Campo, type Valores } from '../componentes/Dialogo';
import { Tabla } from '../componentes/Tabla';
import { Aviso, Boton, Cargado, Datos, Encabezado, Tarjeta } from '../componentes/ui';

export function Configuracion() {
  const { sesion, puede } = useSesion();
  const consulta = useConsulta('/configuracion');
  return (
    <>
      <Encabezado
        titulo="Configuración"
        descripcion="Estado del sistema. Las credenciales y variables se administran en el servidor y no se muestran aquí."
      />
      <Cargado consulta={consulta}>
        {(c: any) => (
          <div className="dos-columnas">
            <Tarjeta titulo="Sistema">
              <Datos
                items={[
                  ['Modo', c.modo === 'demo' ? 'DEMOSTRACIÓN (datos ficticios)' : 'PostgreSQL'],
                  ['Escritura', c.soloLectura ? 'Solo lectura' : 'Habilitada'],
                  ['Módulo financiero', c.finanzas ? 'Disponible' : 'No habilitado'],
                  ['Zona horaria', c.zonaHoraria],
                  ['Moneda', 'Peso chileno (CLP), sin decimales'],
                  ['Datos generados', fechaHora(c.datosGenerados)],
                  [
                    'Almacenamiento',
                    c.almacenamiento.detalle ??
                      (c.almacenamiento.disponible ? 'Disponible' : 'No disponible'),
                  ],
                ]}
              />
            </Tarjeta>
            <Tarjeta titulo="Integraciones">
              <Datos items={c.integraciones.map((i: any) => [i.nombre, i.estado])} />
              {sesion.modo === 'postgres' && sesion.capacidades.escritura && (
                <><Aviso tono="amarillo">Planes de prueba: no se modificará ningún archivo ni hoja de Google.</Aviso>
                {puede('respaldo.ver') && <a href="/api/v1/piloto/plan-drive" target="_blank" rel="noreferrer">Consultar plan de organización Drive</a>}
                <br />{puede('informes.exportar') && <a href="/api/v1/piloto/plan-sheets" target="_blank" rel="noreferrer">Consultar plan de estados financieros Sheets</a>}</>
              )}
            </Tarjeta>
            <Tarjeta titulo="Seguridad">
              <Datos
                items={[
                  ['Sesión inactiva', `${c.seguridad.minutosInactividad} minutos`],
                  ['Duración máxima', `${c.seguridad.horasMaximas} horas`],
                  [
                    'Cookie Secure (HTTPS)',
                    c.seguridad.cookieSegura ? 'Activada' : 'Desactivada (solo uso local)',
                  ],
                  ['Escucha en', c.seguridad.escucha],
                  ['Orígenes permitidos', c.seguridad.origenes.join(', ')],
                ]}
              />
            </Tarjeta>
            <Tarjeta titulo="Integridad de la auditoría">
              <Aviso tono={c.auditoria.integra ? 'verde' : 'rojo'}>
                {c.auditoria.integra
                  ? `Cadena íntegra (${c.auditoria.registros} registros).`
                  : `Falla a partir de ${c.auditoria.primeraFalla}.`}
              </Aviso>
            </Tarjeta>
          </div>
        )}
      </Cargado>
    </>
  );
}

export function Usuarios() {
  const { catalogos, sesion } = useSesion();
  const dialogo = useDialogo();
  const consulta = useConsulta('/usuarios');
  return (
    <Cargado consulta={consulta}>
      {(d: any) => {
        const permisos = Object.entries(d.permisos) as [string, string][];
        const comunes = (u?: any): Campo[] => [
          { nombre: 'nombre', etiqueta: 'Nombre de la persona', requerido: true, inicial: u?.nombre ?? '' },
          {
            nombre: 'rol',
            etiqueta: 'Rol',
            tipo: 'select',
            requerido: true,
            inicial: u?.rol ?? '',
            opciones: d.roles.map((r: any) => [r.id, r.nombre]),
          },
          {
            nombre: 'areaId',
            etiqueta: 'Área (obligatoria para Jefe de área)',
            tipo: 'select',
            inicial: u?.areaId ?? '',
            opciones: catalogos.areas.map((a) => [a.id, a.nombre]),
          },
          {
            nombre: 'permisosAdicionales',
            etiqueta: 'Permisos adicionales al rol',
            tipo: 'multiple',
            inicial: u?.permisosAdicionales ?? [],
            opciones: permisos,
            ayuda: 'El servidor descarta los incompatibles con el rol.',
          },
          {
            nombre: 'permisosRevocados',
            etiqueta: 'Permisos retirados del rol',
            tipo: 'multiple',
            inicial: u?.permisosRevocados ?? [],
            opciones: permisos,
          },
        ];
        const cuerpo = (v: Valores) => ({
          nombre: v.nombre,
          rol: v.rol,
          areaId: v.areaId || null,
          permisosAdicionales: v.permisosAdicionales,
          permisosRevocados: v.permisosRevocados,
        });
        const temporal: Campo = {
          nombre: 'clave',
          etiqueta: 'Contraseña temporal',
          tipo: 'clave',
          requerido: true,
          ayuda: 'Mínimo 12 caracteres. Deberá cambiarla al ingresar.',
        };
        return (
          <>
            <Encabezado
              titulo="Usuarios y permisos"
              descripcion="Cada persona usa su propia cuenta. Los cambios cierran sus sesiones abiertas."
              acciones={
                <Boton
                  variante="primario"
                  icono={<LuPlus aria-hidden />}
                  onClick={() =>
                    dialogo.abrir({
                      titulo: 'Crear usuario',
                      confirmar: 'Crear usuario',
                      ancho: true,
                      exito: 'Usuario creado.',
                      campos: [
                        { nombre: 'usuario', etiqueta: 'Nombre de usuario', requerido: true },
                        temporal,
                        ...comunes(),
                      ],
                      enviar: (v) => ({
                        ruta: '/usuarios',
                        cuerpo: { usuario: v.usuario, clave: v.clave, ...cuerpo(v) },
                        idempotente: false,
                      }),
                    })
                  }
                >
                  Nuevo usuario
                </Boton>
              }
            />
            <Tarjeta>
              <Tabla
                nombre="Usuarios"
                filas={d.datos}
                columnas={[
                  { id: 'usuario', titulo: 'Usuario' },
                  { id: 'nombre', titulo: 'Nombre' },
                  {
                    id: 'rol',
                    titulo: 'Rol',
                    celda: (u: any) => NOMBRE_ROL[u.rol as keyof typeof NOMBRE_ROL],
                  },
                  {
                    id: 'areaId',
                    titulo: 'Área',
                    celda: (u: any) => catalogos.areas.find((a) => a.id === u.areaId)?.nombre ?? '—',
                  },
                  {
                    id: 'activo',
                    titulo: 'Estado',
                    celda: (u: any) => (
                      <span className={`insignia ${u.activo ? 'verde' : 'gris'}`}>
                        {u.activo ? 'Activo' : 'Desactivado'}
                      </span>
                    ),
                  },
                  {
                    id: 'ultimoAcceso',
                    titulo: 'Último acceso',
                    celda: (u: any) => fechaHora(u.ultimoAcceso),
                  },
                  {
                    id: 'acciones',
                    titulo: 'Acciones',
                    orden: false,
                    celda: (u: any) =>
                      u.id === sesion.usuario.id ? (
                        <span className="tenue">Su cuenta</span>
                      ) : (
                        <span className="acciones">
                          <Boton
                            chico
                            onClick={() =>
                              dialogo.abrir({
                                titulo: `Editar ${u.usuario}`,
                                confirmar: 'Guardar',
                                ancho: true,
                                campos: [
                                  ...comunes(u),
                                  {
                                    nombre: 'activo',
                                    etiqueta: 'Cuenta activa',
                                    tipo: 'casilla',
                                    inicial: u.activo,
                                  },
                                ],
                                enviar: (v) => ({
                                  ruta: `/usuarios/${u.id}`,
                                  metodo: 'PATCH',
                                  cuerpo: { ...cuerpo(v), activo: v.activo, versionEsperada: u.version },
                                  idempotente: false,
                                }),
                              })
                            }
                          >
                            Editar
                          </Boton>
                          <Boton
                            chico
                            icono={<LuKeyRound aria-hidden />}
                            onClick={() =>
                              dialogo.abrir({
                                titulo: `Restablecer contraseña de ${u.usuario}`,
                                confirmar: 'Restablecer',
                                campos: [temporal],
                                enviar: (v) => ({
                                  ruta: `/usuarios/${u.id}/clave`,
                                  cuerpo: { clave: v.clave },
                                  idempotente: false,
                                }),
                              })
                            }
                          >
                            Clave
                          </Boton>
                        </span>
                      ),
                  },
                ]}
              />
            </Tarjeta>
            <Tarjeta titulo="Matriz de roles">
              <div className="tabla-marco" tabIndex={0}>
                <table className="matriz">
                  <thead>
                    <tr>
                      <th>Permiso</th>
                      {d.roles.map((r: any) => (
                        <th key={r.id}>{r.nombre}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {permisos.map(([id, nombre]) => (
                      <tr key={id}>
                        <td>{nombre}</td>
                        {d.roles.map((r: any) => (
                          <td key={r.id}>
                            {r.permisos.includes(id) ? (
                              <span aria-label="Sí" className="si">
                                ●
                              </span>
                            ) : (
                              <span aria-label="No" className="no">
                                –
                              </span>
                            )}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Tarjeta>
          </>
        );
      }}
    </Cargado>
  );
}

export function Perfil({ alCambiarClave }: { alCambiarClave: () => void }) {
  const { sesion } = useSesion();
  const u = sesion.usuario;
  return (
    <>
      <Encabezado
        titulo="Mi perfil"
        acciones={
          <Boton icono={<LuKeyRound aria-hidden />} onClick={alCambiarClave}>
            Cambiar contraseña
          </Boton>
        }
      />
      <Tarjeta>
        <Datos
          items={[
            ['Nombre', u.nombre],
            ['Usuario', u.usuario],
            ['Rol', NOMBRE_ROL[u.rol]],
          ]}
        />
      </Tarjeta>
      <Tarjeta titulo="Mis permisos">
        <ul className="permisos">
          {u.permisos.map((p: Permiso) => (
            <li key={p}>{PERMISOS[p]}</li>
          ))}
        </ul>
      </Tarjeta>
    </>
  );
}
