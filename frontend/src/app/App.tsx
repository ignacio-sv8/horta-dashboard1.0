import { useCallback, useEffect, useState } from 'react';
import type { Permiso } from '../../../shared/permisos';
import { ProveedorDialogo } from '../componentes/Dialogo';
import { Marco } from '../componentes/Marco';
import { Aviso, Cargado, Esqueleto, Vacio } from '../componentes/ui';
import { Acceso, CambioClave } from '../paginas/Acceso';
import { Auditoria, IncidenciaDetalle, Incidencias, Notificaciones } from '../paginas/Operacion';
import { AnticipoDetalle, Anticipos } from '../paginas/Anticipos';
import { CierreDetalle, Cierres } from '../paginas/Cierres';
import { ComprobanteDetalle } from '../paginas/ComprobanteDetalle';
import { Comprobantes } from '../paginas/Comprobantes';
import { Configuracion, Perfil, Usuarios } from '../paginas/Administracion';
import { Informes } from '../paginas/Informes';
import { Inicio } from '../paginas/Inicio';
import { Areas, EventoDetalle, Eventos } from '../paginas/Maestros';
import { ReembolsoDetalle, Reembolsos } from '../paginas/Reembolsos';
import { RendicionDetalle, Rendiciones } from '../paginas/Rendiciones';
import { Saldos } from '../paginas/Saldos';
import { TrabajadorDetalle, Trabajadores } from '../paginas/Trabajadores';
import { api, ErrorApi, fijarCsrf } from './api';
import { useConsulta } from './datos';
import { coincide, Enlace, navegar, useRuta } from './ruta';
import { ContextoSesion, useSesion, type Catalogos, type Sesion } from './sesion';

interface Pantalla {
  patron: string;
  permiso: Permiso | null;
  finanzas?: boolean;
  ver: (params: Record<string, string>, alCambiarClave: () => void) => React.ReactNode;
}

const PANTALLAS: Pantalla[] = [
  { patron: '/', permiso: 'dashboard.ver', ver: () => <Inicio /> },
  { patron: '/rendiciones', permiso: 'comprobantes.ver', ver: () => <Rendiciones /> },
  { patron: '/rendiciones/:id', permiso: 'comprobantes.ver', ver: (p) => <RendicionDetalle id={p.id!} /> },
  { patron: '/comprobantes', permiso: 'comprobantes.ver', ver: () => <Comprobantes /> },
  { patron: '/comprobantes/:id', permiso: 'comprobantes.ver', ver: (p) => <ComprobanteDetalle id={p.id!} /> },
  { patron: '/trabajadores', permiso: 'trabajadores.ver', ver: () => <Trabajadores /> },
  { patron: '/trabajadores/:id', permiso: 'trabajadores.ver', ver: (p) => <TrabajadorDetalle id={p.id!} /> },
  { patron: '/areas', permiso: 'areas.ver', ver: () => <Areas /> },
  { patron: '/eventos', permiso: 'eventos.ver', ver: () => <Eventos /> },
  { patron: '/eventos/:id', permiso: 'eventos.ver', ver: (p) => <EventoDetalle id={p.id!} /> },
  { patron: '/anticipos', permiso: 'anticipos.ver', finanzas: true, ver: () => <Anticipos /> },
  {
    patron: '/anticipos/:id',
    permiso: 'anticipos.ver',
    finanzas: true,
    ver: (p) => <AnticipoDetalle id={p.id!} />,
  },
  { patron: '/reembolsos', permiso: 'reembolsos.ver', finanzas: true, ver: () => <Reembolsos /> },
  {
    patron: '/reembolsos/:id',
    permiso: 'reembolsos.ver',
    finanzas: true,
    ver: (p) => <ReembolsoDetalle id={p.id!} />,
  },
  { patron: '/saldos', permiso: 'saldos.ver', finanzas: true, ver: () => <Saldos /> },
  { patron: '/cierres', permiso: 'periodos.ver', finanzas: true, ver: () => <Cierres /> },
  {
    patron: '/cierres/:periodo',
    permiso: 'periodos.ver',
    finanzas: true,
    ver: (p) => <CierreDetalle periodo={p.periodo!} />,
  },
  { patron: '/informes', permiso: 'informes.ver', ver: () => <Informes /> },
  { patron: '/incidencias', permiso: 'incidencias.ver', ver: () => <Incidencias /> },
  { patron: '/incidencias/:id', permiso: 'incidencias.ver', ver: (p) => <IncidenciaDetalle id={p.id!} /> },
  { patron: '/notificaciones', permiso: 'notificaciones.ver', ver: () => <Notificaciones /> },
  { patron: '/auditoria', permiso: 'auditoria.ver', ver: () => <Auditoria /> },
  { patron: '/configuracion', permiso: 'configuracion.ver', ver: () => <Configuracion /> },
  { patron: '/usuarios', permiso: 'usuarios.gestionar', ver: () => <Usuarios /> },
  { patron: '/perfil', permiso: null, ver: (_p, cambiar) => <Perfil alCambiarClave={cambiar} /> },
];

function Contenido({ alCambiarClave }: { alCambiarClave: () => void }) {
  const { puede, sesion } = useSesion();
  const { camino } = useRuta();
  for (const p of PANTALLAS) {
    const params = coincide(p.patron, camino);
    if (!params) continue;
    // Solo presentación: el servidor vuelve a comprobar cada permiso.
    if (p.permiso && !puede(p.permiso))
      return (
        <>
          <h1>Acceso restringido</h1>
          <Vacio
            titulo="No tiene permiso para ver esta sección"
            detalle="Si lo necesita, solicítelo a quien administra los usuarios."
          />
        </>
      );
    if (p.finanzas && !sesion.capacidades.finanzas) {
      return (
        <Aviso tono="amarillo">
          El módulo financiero aún no está habilitado para la base de datos real. Está disponible en modo
          DEMO. Vea la guía de integración para habilitarlo.
        </Aviso>
      );
    }
    return <div key={camino}>{p.ver(params, alCambiarClave)}</div>;
  }
  return (
    <>
      <h1>Página no encontrada</h1>
      <Vacio titulo="La dirección no corresponde a ninguna sección" />
      <p className="centrado">
        <Enlace a="/">Volver al inicio</Enlace>
      </p>
    </>
  );
}

function Interior({
  sesion,
  salir,
  alCambiarClave,
}: {
  sesion: Sesion;
  salir: () => void;
  alCambiarClave: () => void;
}) {
  const catalogos = useConsulta<Catalogos>('/catalogos');
  if (!catalogos.datos) {
    return (
      <div className="cargando-inicial">
        <Cargado consulta={catalogos}>{() => <Esqueleto />}</Cargado>
      </div>
    );
  }
  return (
    <ContextoSesion.Provider value={{ sesion, catalogos: catalogos.datos, salir }}>
      <ProveedorDialogo>
        <Marco alCambiarClave={alCambiarClave}>
          <Contenido alCambiarClave={alCambiarClave} />
        </Marco>
      </ProveedorDialogo>
    </ContextoSesion.Provider>
  );
}

export function App() {
  const [sesion, setSesion] = useState<Sesion | null | undefined>(undefined);
  const [mensaje, setMensaje] = useState('');
  const [cambiando, setCambiando] = useState(false);

  useEffect(() => {
    api<Sesion>('/auth/sesion')
      .then((s) => {
        fijarCsrf(s.csrf);
        setSesion(s);
      })
      .catch((e: ErrorApi) => {
        if (e.estado !== 401) setMensaje(e.message);
        setSesion(null);
      });
    const expirada = () => {
      setSesion((s) => {
        if (s) setMensaje('Su sesión terminó. Ingrese nuevamente.');
        return null;
      });
    };
    window.addEventListener('sesion-expirada', expirada);
    return () => window.removeEventListener('sesion-expirada', expirada);
  }, []);

  const salir = useCallback(() => {
    api('/auth/logout', { metodo: 'POST' })
      .catch(() => undefined)
      .finally(() => {
        try {
          sessionStorage.clear();
        } catch {
          /* sin almacenamiento */
        }
        fijarCsrf('');
        setMensaje('');
        setCambiando(false);
        setSesion(null);
        navegar('/', { reemplazar: true });
      });
  }, []);

  if (sesion === undefined)
    return (
      <div className="cargando-inicial">
        <Esqueleto />
      </div>
    );
  if (!sesion) {
    return (
      <Acceso
        mensaje={mensaje}
        alEntrar={(s) => {
          setMensaje('');
          setSesion(s);
        }}
      />
    );
  }
  if (sesion.usuario.debeCambiarClave || cambiando) {
    return (
      <CambioClave
        obligatorio={sesion.usuario.debeCambiarClave}
        alCambiar={(s) => {
          setSesion(s);
          setCambiando(false);
        }}
        alCancelar={() => (sesion.usuario.debeCambiarClave ? salir() : setCambiando(false))}
      />
    );
  }
  return (
    <Interior
      key={sesion.usuario.id}
      sesion={sesion}
      salir={salir}
      alCambiarClave={() => setCambiando(true)}
    />
  );
}
