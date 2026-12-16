import { randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from 'node:crypto';
import { ErrorApp } from '../errores';

/** scrypt (incluido en Node) con los parámetros recomendados por OWASP: N=2^17, r=8, p=1. */
const N = 2 ** 17;
const R = 8;
const P = 1;
const LARGO = 32;

const derivar = (clave: string, sal: Buffer, n: number, r: number, p: number): Promise<Buffer> =>
  new Promise((resolver, rechazar) => {
    const opciones: ScryptOptions = { N: n, r, p, maxmem: 256 * n * r };
    scrypt(clave.normalize('NFKC'), sal, LARGO, opciones, (e, d) => (e ? rechazar(e) : resolver(d)));
  });

export async function crearHash(clave: string): Promise<string> {
  const sal = randomBytes(16);
  const derivada = await derivar(clave, sal, N, R, P);
  return `scrypt$${N}$${R}$${P}$${sal.toString('base64')}$${derivada.toString('base64')}`;
}

export async function verificarClave(clave: string, hash: string): Promise<boolean> {
  const [algoritmo, n, r, p, sal, esperado] = hash.split('$');
  if (algoritmo !== 'scrypt' || !sal || !esperado) return false;
  const derivada = await derivar(clave, Buffer.from(sal, 'base64'), Number(n), Number(r), Number(p));
  const referencia = Buffer.from(esperado, 'base64');
  return referencia.length === derivada.length && timingSafeEqual(referencia, derivada);
}

export function exigirClaveRobusta(clave: string, usuario: string): void {
  const problemas: string[] = [];
  if (clave.length < 12) problemas.push('Debe tener al menos 12 caracteres.');
  if (clave.length > 128) problemas.push('Es demasiado larga.');
  if (new Set(clave).size < 6) problemas.push('Usa muy pocos caracteres distintos.');
  if (usuario && clave.toLowerCase().includes(usuario.toLowerCase()))
    problemas.push('No puede contener el nombre de usuario.');
  if (problemas.length)
    throw new ErrorApp('VALIDACION', problemas.join(' '), { campos: { clave: problemas.join(' ') } });
}

export function claveAleatoria(): string {
  const alfabeto = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let salida = '';
  while (salida.length < 18) {
    for (const byte of randomBytes(32)) {
      // Rechazo de bytes fuera del múltiplo para no sesgar la distribución.
      if (byte < 256 - (256 % alfabeto.length) && salida.length < 18)
        salida += alfabeto[byte % alfabeto.length];
    }
  }
  return salida;
}
