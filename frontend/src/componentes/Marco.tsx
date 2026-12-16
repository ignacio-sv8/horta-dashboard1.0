import { Marca } from './Marca';
import { useEffect, useRef, useState } from 'react';
import {
  LuBell,
  LuBuilding2,
  LuCalendarCheck,
  LuCalendarDays,
  LuChartColumn,
  LuFileText,
  LuFlag,
  LuHandCoins,
  LuHistory,
  LuLayoutDashboard,
  LuLogOut,
  LuMenu,
  LuMessageSquare,
  LuMoon,
  LuReceipt,
  LuSearch,
  LuSettings,
  LuShieldCheck,
  LuSun,
  LuUser,
  LuUsers,
  LuWallet,
  LuBanknote,
  LuFolderOpen,
} from 'react-icons/lu';
import { NOMBRE_ROL, type Permiso } from '../../../shared/permisos';
import { guardado, useConsulta } from '../app/datos';
import { conParametros, Enlace, navegar, useRuta } from '../app/ruta';
import { useSesion } from '../app/sesion';
import { Boton } from './ui';

export const MENU: { ruta: string; texto: string; icono: any; permiso: Permiso }[] = [
  { ruta: '/', texto: 'Inicio', icono: LuLayoutDashboard, permiso: 'dashboard.ver' },
  { ruta: '/rendiciones', texto: 'Rendiciones', icono: LuFolderOpen, permiso: 'comprobantes.ver' },
  { ruta: '/comprobantes', texto: 'Comprobantes', icono: LuReceipt, permiso: 'comprobantes.ver' },
  { ruta: '/trabajadores', texto: 'Trabajadores', icono: LuUsers, permiso: 'trabajadores.ver' },
  { ruta: '/areas', texto: 'Áreas', icono: LuBuilding2, permiso: 'areas.ver' },
  { ruta: '/eventos', texto: 'Eventos', icono: LuCalendarDays, permiso: 'eventos.ver' },
  { ruta: '/anticipos', texto: 'Anticipos', icono: LuHandCoins, permiso: 'anticipos.ver' },
  { ruta: '/reembolsos', texto: 'Reembolsos', icono: LuBanknote, permiso: 'reembolsos.ver' },
  { ruta: '/saldos', texto: 'Saldos', icono: LuWallet, permiso: 'saldos.ver' },
  { ruta: '/cierres', texto: 'Cierres mensuales', icono: LuCalendarCheck, permiso: 'periodos.ver' },
  { ruta: '/informes', texto: 'Informes', icono: LuChartColumn, permiso: 'informes.ver' },
  { ruta: '/incidencias', texto: 'Incidencias', icono: LuFlag, permiso: 'incidencias.ver' },
  { ruta: '/notificaciones', texto: 'Notificaciones', icono: LuMessageSquare, permiso: 'notificaciones.ver' },
  { ruta: '/auditoria', texto: 'Auditoría', icono: LuHistory, permiso: 'auditoria.ver' },
  { ruta: '/configuracion', texto: 'Configuración', icono: LuSettings, permiso: 'configuracion.ver' },
  { ruta: '/usuarios', texto: 'Usuarios y permisos', icono: LuShieldCheck, permiso: 'usuarios.gestionar' },
];

function Desplegable(props: {
  boton: React.ReactNode;
  etiqueta: string;
  children: (cerrar: () => void) => React.ReactNode;
}) {
  const [abierto, setAbierto] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!abierto) return;
    const fuera = (e: Event) => !ref.current?.contains(e.target as Node) && setAbierto(false);
    const tecla = (e: KeyboardEvent) => e.key === 'Escape' && setAbierto(false);
    document.addEventListener('pointerdown', fuera);
    document.addEventListener('keydown', tecla);
    return () => {
      document.removeEventListener('pointerdown', fuera);
      document.removeEventListener('keydown', tecla);
    };
  }, [abierto]);
  return (
    <div className="desplegable" ref={ref}>
      <button
        type="button"
        className="boton texto"
        aria-expanded={abierto}
        aria-label={props.etiqueta}
        onClick={() => setAbierto(!abierto)}
      >
        {props.boton}
      </button>
      {abierto ? <div className="desplegable-panel">{props.children(() => setAbierto(false))}</div> : null}
    </div>
  );
}

function Buscador() {
  const [texto, setTexto] = useState('');
  const [termino, setTermino] = useState('');
  const [foco, setFoco] = useState(false);
  const input = useRef<HTMLInputElement | null>(null);
  useEffect(() => {
    const t = setTimeout(() => setTermino(texto.trim()), 300);
    return () => clearTimeout(t);
  }, [texto]);
  useEffect(() => {
    const atajo = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        input.current?.focus();
      }
    };
    document.addEventListener('keydown', atajo);
    return () => document.removeEventListener('keydown', atajo);
  }, []);
  const consulta = useConsulta<{ resultados: any[] }>(
    termino.length >= 2 ? `/busqueda?q=${encodeURIComponent(termino)}` : null,
  );
  const abrir = foco && termino.length >= 2;
  return (
    <div
      className="busqueda-global"
      onBlur={(e: any) => !e.currentTarget.contains(e.relatedTarget) && setFoco(false)}
      onKeyDown={(e: any) => e.key === 'Escape' && setFoco(false)}
    >
      <LuSearch aria-hidden />
      <input
        ref={input}
        type="search"
        value={texto}
        maxLength={80}
        placeholder="Buscar comprobante, trabajador o evento (Ctrl+K)"
        aria-label="Búsqueda global"
        onFocus={() => setFoco(true)}
        onChange={(e: any) => {
          setTexto(e.target.value);
          setFoco(true);
        }}
      />
      {abrir ? (
        <ul className="resultados">
          {consulta.datos?.resultados.map((r) => (
            <li key={r.ruta}>
              <Enlace
                a={r.ruta}
                alNavegar={() => {
                  setTexto('');
                  setFoco(false);
                }}
              >
                <small>{r.tipo}</small>
                <span>{r.titulo}</span>
                <small>{r.detalle}</small>
              </Enlace>
            </li>
          ))}
          {consulta.datos && !consulta.datos.resultados.length ? (
            <li className="tenue">Sin coincidencias</li>
          ) : null}
          {!consulta.datos ? <li className="tenue">Buscando…</li> : null}
        </ul>
      ) : null}
    </div>
  );
}

export function Marco({
  children,
  alCambiarClave,
}: {
  children?: React.ReactNode;
  alCambiarClave: () => void;
}) {
  const { sesion, salir, puede } = useSesion();
  const { camino } = useRuta();
  const [contraido, setContraido] = useState(() => guardado.leer('menu') === 'contraido');
  const [movil, setMovil] = useState(false);
  const [tema, setTema] = useState(
    () => guardado.leer('tema') ?? (matchMedia('(prefers-color-scheme: dark)').matches ? 'oscuro' : 'claro'),
  );
  const alertas = useConsulta<{ alertas: { texto: string; cantidad: number; ruta: string }[] }>('/alertas');
  useEffect(() => {
    document.documentElement.dataset.tema = tema;
    guardado.escribir('tema', tema);
  }, [tema]);
  useEffect(() => setMovil(false), [camino]);
  const total = alertas.datos?.alertas.length ?? 0;
  return (
    <div className={`marco${contraido ? ' contraido' : ''}${movil ? ' abierto' : ''}`}>
      <a href="#contenido" className="saltar">
        Saltar al contenido
      </a>
      <aside className="lateral">
        <Marca />
        <nav aria-label="Menú principal">
          {MENU.filter((m) => puede(m.permiso)).map((m) => {
            const activo = m.ruta === '/' ? camino === '/' : camino.startsWith(m.ruta);
            return (
              <Enlace
                key={m.ruta}
                a={m.ruta}
                actual={activo}
                title={m.texto}
                alNavegar={() => setMovil(false)}
              >
                <m.icono aria-hidden size={18} />
                <span>{m.texto}</span>
              </Enlace>
            );
          })}
        </nav>
      </aside>
      <div className="velo" onClick={() => setMovil(false)} />
      <div className="principal">
        <header className="superior">
          <Boton
            variante="texto"
            icono={<LuMenu size={20} aria-hidden />}
            etiquetaAccesible="Mostrar u ocultar el menú"
            onClick={() => {
              if (matchMedia('(max-width: 900px)').matches) setMovil(!movil);
              else {
                setContraido(!contraido);
                guardado.escribir('menu', contraido ? 'amplio' : 'contraido');
              }
            }}
          />
          <Buscador />
          <div className="espacio" />
          {sesion.modo === 'demo' ? (
            <span
              className="sello-demo"
              title="Todos los datos son ficticios. No se envía ningún mensaje real."
            >
              MODO DEMO
            </span>
          ) : (
            <span className="sello-demo real">{sesion.capacidades.escritura ? "PILOTO" : "SOLO LECTURA"}</span>
          )}
          <Boton
            variante="texto"
            icono={tema === 'claro' ? <LuMoon size={18} aria-hidden /> : <LuSun size={18} aria-hidden />}
            etiquetaAccesible={tema === 'claro' ? 'Activar modo oscuro' : 'Activar modo claro'}
            onClick={() => setTema(tema === 'claro' ? 'oscuro' : 'claro')}
          />
          <Desplegable
            etiqueta={`Avisos: ${total}`}
            boton={
              <span className="campana">
                <LuBell size={18} aria-hidden />
                {total ? <i>{total}</i> : null}
              </span>
            }
          >
            {(cerrar) => (
              <ul>
                {alertas.datos?.alertas.map((a) => (
                  <li key={a.texto}>
                    <Enlace a={a.ruta} alNavegar={cerrar}>
                      <span>{a.texto}</span>
                      <b>{a.cantidad}</b>
                    </Enlace>
                  </li>
                ))}
                {!total ? <li className="tenue">Sin pendientes</li> : null}
              </ul>
            )}
          </Desplegable>
          <Desplegable
            etiqueta="Menú de perfil"
            boton={
              <>
                <LuUser size={18} aria-hidden />
                <span className="nombre-usuario">{sesion.usuario.nombre}</span>
              </>
            }
          >
            {(cerrar) => (
              <ul>
                <li className="tenue">
                  {sesion.usuario.usuario} · {NOMBRE_ROL[sesion.usuario.rol]}
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => {
                      cerrar();
                      navegar(conParametros('/perfil', {}));
                    }}
                  >
                    Mi perfil y permisos
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => {
                      cerrar();
                      alCambiarClave();
                    }}
                  >
                    Cambiar contraseña
                  </button>
                </li>
                <li>
                  <button type="button" onClick={salir}>
                    <LuLogOut aria-hidden /> Cerrar sesión
                  </button>
                </li>
              </ul>
            )}
          </Desplegable>
        </header>
        {sesion.modo === 'demo' ? (
          <div className="banda-demo">
            <LuFileText aria-hidden /> Modo de demostración: personas, montos y documentos son ficticios.
          </div>
        ) : (
          <div className="banda-demo real">
            {sesion.capacidades.escritura ? "PILOTO: cambios solo en la copia de prueba. Sin pagos ni avisos externos reales." : "Conectado a PostgreSQL en solo lectura. El módulo financiero aún no está habilitado."}
          </div>
        )}
        <main id="contenido" tabIndex={-1}>
          {children}
        </main>
      </div>
    </div>
  );
}
