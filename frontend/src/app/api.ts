let csrf = '';
export const fijarCsrf = (t: string): void => {
  csrf = t;
};

export class ErrorApi extends Error {
  constructor(
    mensaje: string,
    readonly codigo: string,
    readonly estado: number,
    readonly detalles?: any,
    readonly correlacionId?: string,
  ) {
    super(mensaje);
  }
}

/** randomUUID solo existe en contextos seguros (HTTPS o localhost). */
export function nuevaClave(): string {
  const b = crypto.getRandomValues(new Uint8Array(18));
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
}

export interface Opciones {
  metodo?: 'GET' | 'POST' | 'PATCH';
  cuerpo?: unknown;
  idempotencia?: string;
  automatica?: boolean;
}

async function solicitar(ruta: string, o: Opciones): Promise<Response> {
  const cabeceras: Record<string, string> = {};
  const metodo = o.metodo ?? 'GET';
  if (metodo !== 'GET') {
    cabeceras['Content-Type'] = 'application/json';
    cabeceras['X-CSRF-Token'] = csrf;
  }
  if (o.idempotencia) cabeceras['Idempotency-Key'] = o.idempotencia;
  if (o.automatica) cabeceras['X-Consulta-Automatica'] = '1';
  let respuesta: Response;
  try {
    respuesta = await fetch(`/api/v1${ruta}`, {
      method: metodo,
      headers: cabeceras,
      credentials: 'same-origin',
      ...(metodo === 'GET' ? {} : { body: JSON.stringify(o.cuerpo ?? {}) }),
    });
  } catch {
    throw new ErrorApi(
      'No hay conexión con el servidor. Verifique que el backend esté iniciado.',
      'SIN_CONEXION',
      0,
    );
  }
  if (!respuesta.ok) {
    const json = await respuesta.json().catch(() => null);
    const e = json?.error;
    if (respuesta.status === 401 && ruta !== '/auth/login')
      window.dispatchEvent(new Event('sesion-expirada'));
    throw new ErrorApi(
      e?.mensaje ?? `No fue posible completar la solicitud (${respuesta.status}).`,
      e?.codigo ?? 'ERROR',
      respuesta.status,
      e?.detalles,
      e?.correlacionId,
    );
  }
  return respuesta;
}

export async function api<T = any>(ruta: string, o: Opciones = {}): Promise<T> {
  return (await solicitar(ruta, o)).json() as Promise<T>;
}

export async function descargar(ruta: string, cuerpo: unknown): Promise<void> {
  const r = await solicitar(ruta, { metodo: 'POST', cuerpo });
  const nombre = /filename="([^"]+)"/.exec(r.headers.get('Content-Disposition') ?? '')?.[1] ?? 'informe';
  const url = URL.createObjectURL(await r.blob());
  const a = document.createElement('a');
  a.href = url;
  a.download = nombre;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
