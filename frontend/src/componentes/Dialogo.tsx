import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { LuCircleCheck, LuCircleX, LuX } from 'react-icons/lu';
import { api, ErrorApi, nuevaClave } from '../app/api';
import { invalidar } from '../app/datos';
import { Aviso, Boton } from './ui';

export interface Campo {
  nombre: string;
  etiqueta: string;
  tipo?: 'texto' | 'area' | 'monto' | 'fecha' | 'select' | 'casilla' | 'clave' | 'multiple';
  opciones?: [string, string][];
  requerido?: boolean;
  minimo?: number;
  ayuda?: string;
  inicial?: string | boolean | string[];
}

export type Valores = Record<string, any>;

export interface ConfigDialogo {
  titulo: string;
  descripcion?: React.ReactNode;
  campos?: Campo[];
  confirmar: string;
  peligro?: boolean;
  ancho?: boolean;
  sinEnvio?: boolean;
  /** Construye la solicitud. Si devuelve void, se asume que la función ya hizo todo. */
  enviar?: (v: Valores) => {
    ruta: string;
    metodo?: 'POST' | 'PATCH';
    cuerpo: unknown;
    idempotente?: boolean;
  };
  exito?: string;
  alTerminar?: (respuesta: any) => void;
}

interface Mensaje {
  id: number;
  tono: 'ok' | 'error';
  texto: string;
}

export const ContextoDialogo = createContext<{
  abrir: (c: ConfigDialogo) => void;
  notificar: (tono: Mensaje['tono'], texto: string) => void;
}>(null as never);
export const useDialogo = () => useContext(ContextoDialogo);

function valoresIniciales(campos: Campo[] = []): Valores {
  return Object.fromEntries(
    campos.map((c) => [
      c.nombre,
      c.inicial ?? (c.tipo === 'casilla' ? false : c.tipo === 'multiple' ? [] : ''),
    ]),
  );
}

function Formulario({
  config,
  cerrar,
  notificar,
}: {
  config: ConfigDialogo;
  cerrar: () => void;
  notificar: (t: Mensaje['tono'], x: string) => void;
}) {
  const [valores, setValores] = useState<Valores>(() => valoresIniciales(config.campos));
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [error, setError] = useState<ErrorApi | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const clave = useRef(nuevaClave());
  const enCurso = useRef(false);
  const ref = useRef<any>(null);

  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);

  const cambiar = (nombre: string, valor: unknown) => {
    setValores((v) => ({ ...v, [nombre]: valor }));
    setErrores((e) => ({ ...e, [nombre]: '' }));
  };

  async function enviar(evento: React.FormEvent) {
    evento.preventDefault();
    if (enCurso.current || !config.enviar) return;
    const faltan: Record<string, string> = {};
    for (const c of config.campos ?? []) {
      const v = valores[c.nombre];
      if (c.requerido && (v === '' || v === false || v === undefined))
        faltan[c.nombre] = 'Campo obligatorio.';
      const minimo = c.minimo ?? (c.nombre === 'motivo' ? 5 : 0);
      if (c.requerido && String(v).trim().length < minimo)
        faltan[c.nombre] = `Escriba al menos ${minimo} caracteres.`;
      if (c.tipo === 'monto' && v !== '' && !/^[1-9]\d{0,8}$/.test(String(v)))
        faltan[c.nombre] = 'Ingrese pesos enteros, sin puntos ni decimales.';
    }
    if (Object.keys(faltan).length) return setErrores(faltan);
    enCurso.current = true;
    setOcupado(true);
    setError(null);
    try {
      const s = config.enviar(valores);
      const respuesta = await api(s.ruta, {
        metodo: s.metodo ?? 'POST',
        cuerpo: s.cuerpo,
        ...(s.idempotente === false ? {} : { idempotencia: clave.current }),
      });
      notificar('ok', config.exito ?? 'Operación registrada.');
      cerrar();
      invalidar();
      config.alTerminar?.(respuesta);
    } catch (e) {
      const err = e as ErrorApi;
      if (err.codigo === 'CONFLICTO_IDEMPOTENCIA') {
        notificar('error', 'La operación anterior ya se había registrado. Revise antes de repetirla.');
        cerrar();
        invalidar();
        return;
      }
      // Sin respuesta (o falla del servidor) se conserva la clave: reintentar no duplica.
      if (err.estado > 0 && err.estado < 500) clave.current = nuevaClave();
      if (err.codigo === 'CONFLICTO_VERSION') invalidar();
      setError(err);
      setErrores(err.detalles?.campos ?? {});
    } finally {
      enCurso.current = false;
      setOcupado(false);
    }
  }

  return (
    <dialog
      ref={ref}
      className={config.ancho ? 'dialogo ancho' : 'dialogo'}
      onClose={cerrar}
      onCancel={(e: any) => ocupado && e.preventDefault()}
      aria-labelledby="titulo-dialogo"
    >
      <form onSubmit={enviar} noValidate>
        <div className="dialogo-cabecera">
          <h2 id="titulo-dialogo">{config.titulo}</h2>
          <Boton
            variante="texto"
            icono={<LuX aria-hidden />}
            etiquetaAccesible="Cerrar"
            onClick={cerrar}
            disabled={ocupado}
          />
        </div>
        <div className="dialogo-cuerpo">
          {config.descripcion ? <div className="dialogo-descripcion">{config.descripcion}</div> : null}
          {(config.campos ?? []).map((c) => {
            const id = `campo-${c.nombre}`;
            const comun = {
              id,
              'aria-invalid': Boolean(errores[c.nombre]),
              'aria-describedby': `${id}-ayuda`,
            };
            const valor = valores[c.nombre];
            return (
              <div className={`campo ${c.tipo === 'casilla' ? 'en-linea' : ''}`} key={c.nombre}>
                {c.tipo === 'casilla' ? (
                  <label>
                    <input
                      {...comun}
                      type="checkbox"
                      checked={valor}
                      onChange={(e: any) => cambiar(c.nombre, e.target.checked)}
                    />{' '}
                    {c.etiqueta}
                  </label>
                ) : (
                  <>
                    <label htmlFor={id}>
                      {c.etiqueta}
                      {c.requerido ? <span aria-hidden> *</span> : null}
                    </label>
                    {c.tipo === 'area' ? (
                      <textarea
                        {...comun}
                        rows={3}
                        maxLength={500}
                        value={valor}
                        onChange={(e: any) => cambiar(c.nombre, e.target.value)}
                      />
                    ) : c.tipo === 'select' ? (
                      <select
                        {...comun}
                        value={valor}
                        onChange={(e: any) => cambiar(c.nombre, e.target.value)}
                      >
                        <option value="">Seleccione…</option>
                        {c.opciones?.map(([v, t]) => (
                          <option key={v} value={v}>
                            {t}
                          </option>
                        ))}
                      </select>
                    ) : c.tipo === 'multiple' ? (
                      <div className="lista-casillas" id={id}>
                        {c.opciones?.map(([v, t]) => (
                          <label key={v}>
                            <input
                              type="checkbox"
                              checked={valor.includes(v)}
                              onChange={(e: any) =>
                                cambiar(
                                  c.nombre,
                                  e.target.checked ? [...valor, v] : valor.filter((x: string) => x !== v),
                                )
                              }
                            />{' '}
                            {t}
                          </label>
                        ))}
                      </div>
                    ) : (
                      <input
                        {...comun}
                        type={c.tipo === 'fecha' ? 'date' : c.tipo === 'clave' ? 'password' : 'text'}
                        inputMode={c.tipo === 'monto' ? 'numeric' : undefined}
                        autoComplete={c.tipo === 'clave' ? 'new-password' : 'off'}
                        value={valor}
                        onChange={(e: any) => cambiar(c.nombre, e.target.value)}
                      />
                    )}
                  </>
                )}
                <small id={`${id}-ayuda`} className={errores[c.nombre] ? 'error' : 'tenue'}>
                  {errores[c.nombre] ||
                    (c.tipo === 'monto' && /^\d+$/.test(valor)
                      ? `$${Number(valor).toLocaleString('es-CL')}`
                      : c.ayuda)}
                </small>
              </div>
            );
          })}
          {error ? (
            <Aviso tono="rojo">
              {error.message}
              {error.detalles?.bloqueos ? (
                <ul>
                  {error.detalles.bloqueos.map((b: string) => (
                    <li key={b}>{b}</li>
                  ))}
                </ul>
              ) : null}
              {error.detalles?.periodosAbiertos ? (
                <div>Períodos abiertos: {error.detalles.periodosAbiertos.join(', ')}</div>
              ) : null}
            </Aviso>
          ) : null}
        </div>
        <div className="dialogo-pie">
          <Boton onClick={cerrar} disabled={ocupado}>
            {config.sinEnvio ? 'Cerrar' : 'Cancelar'}
          </Boton>
          {config.sinEnvio ? null : (
            <Boton type="submit" variante={config.peligro ? 'peligro' : 'primario'} ocupado={ocupado}>
              {config.confirmar}
            </Boton>
          )}
        </div>
      </form>
    </dialog>
  );
}

export function ProveedorDialogo({ children }: { children?: React.ReactNode }) {
  const [config, setConfig] = useState<{ n: number; c: ConfigDialogo } | null>(null);
  const [mensajes, setMensajes] = useState<Mensaje[]>([]);
  const contador = useRef(0);
  const notificar = (tono: Mensaje['tono'], texto: string) => {
    const id = ++contador.current;
    setMensajes((m) => [...m.slice(-3), { id, tono, texto }]);
    setTimeout(() => setMensajes((m) => m.filter((x) => x.id !== id)), tono === 'ok' ? 4500 : 9000);
  };
  return (
    <ContextoDialogo.Provider value={{ abrir: (c) => setConfig({ n: ++contador.current, c }), notificar }}>
      {children}
      {config ? (
        <Formulario key={config.n} config={config.c} cerrar={() => setConfig(null)} notificar={notificar} />
      ) : null}
      <div className="mensajes" aria-live="polite">
        {mensajes.map((m) => (
          <div key={m.id} className={`mensaje ${m.tono}`}>
            {m.tono === 'ok' ? <LuCircleCheck aria-hidden /> : <LuCircleX aria-hidden />}
            <span>{m.texto}</span>
          </div>
        ))}
      </div>
    </ContextoDialogo.Provider>
  );
}
