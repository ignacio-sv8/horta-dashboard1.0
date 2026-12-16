import { Marca } from '../componentes/Marca';
import { useState } from 'react';
import { api, ErrorApi, fijarCsrf } from '../app/api';
import type { Sesion } from '../app/sesion';
import { Aviso, Boton } from '../componentes/ui';

export function Acceso({ alEntrar, mensaje }: { alEntrar: (s: Sesion) => void; mensaje?: string }) {
  const [usuario, setUsuario] = useState('');
  const [clave, setClave] = useState('');
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);
  return (
    <div className="acceso">
      <form
        onSubmit={async (e: any) => {
          e.preventDefault();
          if (!usuario.trim() || !clave) return setError('Ingrese su usuario y contraseña.');
          setOcupado(true);
          setError('');
          try {
            const s = await api<Sesion>('/auth/login', {
              metodo: 'POST',
              cuerpo: { usuario: usuario.trim(), clave },
            });
            fijarCsrf(s.csrf);
            alEntrar(s);
          } catch (x) {
            setError((x as ErrorApi).message);
            setOcupado(false);
          }
        }}
      >
        <Marca />
        <h1>Iniciar sesión</h1>
        <p className="tenue">Sistema Inteligente de Rendiciones y Gestión Financiera</p>
        {mensaje ? <Aviso tono="amarillo">{mensaje}</Aviso> : null}
        <div className="campo">
          <label htmlFor="usuario">Usuario</label>
          <input
            id="usuario"
            autoComplete="username"
            autoFocus
            value={usuario}
            onChange={(e: any) => setUsuario(e.target.value)}
          />
        </div>
        <div className="campo">
          <label htmlFor="clave">Contraseña</label>
          <input
            id="clave"
            type="password"
            autoComplete="current-password"
            value={clave}
            onChange={(e: any) => setClave(e.target.value)}
          />
        </div>
        {error ? <Aviso tono="rojo">{error}</Aviso> : null}
        <Boton type="submit" variante="primario" ocupado={ocupado}>
          Ingresar
        </Boton>
        <p className="tenue pie">Felipe Horta Producciones Ltda.</p>
      </form>
    </div>
  );
}

export function CambioClave({
  obligatorio,
  alCambiar,
  alCancelar,
}: {
  obligatorio: boolean;
  alCambiar: (s: Sesion) => void;
  alCancelar: () => void;
}) {
  const [v, setV] = useState({ actual: '', nueva: '', repetida: '' });
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const campo = (id: keyof typeof v, etiqueta: string, autocompletar: string) => (
    <div className="campo">
      <label htmlFor={id}>{etiqueta}</label>
      <input
        id={id}
        type="password"
        autoComplete={autocompletar}
        value={v[id]}
        onChange={(e: any) => setV({ ...v, [id]: e.target.value })}
      />
    </div>
  );
  return (
    <div className="acceso">
      <form
        onSubmit={async (e: any) => {
          e.preventDefault();
          if (v.nueva.length < 12) return setError('La contraseña nueva debe tener al menos 12 caracteres.');
          if (v.nueva !== v.repetida) return setError('Las contraseñas nuevas no coinciden.');
          setOcupado(true);
          setError('');
          try {
            const s = await api<Sesion>('/auth/clave', {
              metodo: 'POST',
              cuerpo: { actual: v.actual, nueva: v.nueva },
            });
            fijarCsrf(s.csrf);
            alCambiar(s);
          } catch (x) {
            setError((x as ErrorApi).message);
            setOcupado(false);
          }
        }}
      >
        <h1>Cambiar contraseña</h1>
        {obligatorio ? (
          <Aviso tono="amarillo">Su contraseña es temporal. Defina una propia para continuar.</Aviso>
        ) : null}
        {campo('actual', 'Contraseña actual', 'current-password')}
        {campo('nueva', 'Contraseña nueva (mínimo 12 caracteres)', 'new-password')}
        {campo('repetida', 'Repetir contraseña nueva', 'new-password')}
        {error ? <Aviso tono="rojo">{error}</Aviso> : null}
        <Boton type="submit" variante="primario" ocupado={ocupado}>
          Guardar contraseña
        </Boton>
        <Boton variante="texto" onClick={alCancelar}>
          {obligatorio ? 'Cerrar sesión' : 'Cancelar'}
        </Boton>
      </form>
    </div>
  );
}
