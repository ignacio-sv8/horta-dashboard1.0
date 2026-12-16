export const ZONA = 'America/Santiago';
export const MONTO_MAXIMO = 999_999_999;

const fmtNumero = new Intl.NumberFormat('es-CL', { maximumFractionDigits: 0, useGrouping: true });

/** Pesos chilenos sin decimales: $25.000 / -$1.500 */
export function clp(valor: number | null | undefined): string {
  if (valor === null || valor === undefined) return '—';
  return `${valor < 0 ? '-' : ''}$${fmtNumero.format(Math.abs(valor))}`;
}

export function numero(valor: number): string {
  return fmtNumero.format(valor);
}

/** AAAA-MM-DD -> DD-MM-AAAA (sin conversiones de zona horaria). */
export function fecha(iso: string | null | undefined): string {
  if (!iso) return '—';
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) {
    const [a, m, d] = iso.split('-');
    return `${d}-${m}-${a}`;
  }
  return fecha(fechaLocal(iso));
}

const fmtPartes = new Intl.DateTimeFormat('en-CA', {
  timeZone: ZONA,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

function partes(instante: Date): Record<string, string> {
  return Object.fromEntries(fmtPartes.formatToParts(instante).map((p) => [p.type, p.value]));
}

/** Fecha calendario en Chile (AAAA-MM-DD) de un instante UTC. */
export function fechaLocal(instante: string | Date): string {
  const p = partes(typeof instante === 'string' ? new Date(instante) : instante);
  return `${p.year}-${p.month}-${p.day}`;
}

/** Instante UTC -> DD-MM-AAAA HH:MM en hora de Chile. */
export function fechaHora(iso: string | null | undefined): string {
  if (!iso) return '—';
  const p = partes(new Date(iso));
  return `${p.day}-${p.month}-${p.year} ${p.hour}:${p.minute}`;
}

export const mesDe = (fechaIso: string): string => fechaIso.slice(0, 7);

const MESES = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];

export function nombreMes(periodo: string, corto = false): string {
  const [a, m] = periodo.split('-');
  const nombre = MESES[Number(m) - 1] ?? periodo;
  if (corto) return `${nombre.slice(0, 3)} ${a!.slice(2)}`;
  return `${nombre.charAt(0).toUpperCase()}${nombre.slice(1)} ${a}`;
}

export function enmascararTelefono(telefono: string): string {
  const limpio = telefono.replace(/\D/g, '');
  if (limpio.length < 4) return '••••';
  return `+•• • •••• ${limpio.slice(-4)}`;
}

export function fechaValida(iso: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  const d = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso;
}
