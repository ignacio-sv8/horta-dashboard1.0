import { createHash } from 'node:crypto';
import type { Estado } from '../../../shared/tipos';
import { ErrorApp } from '../errores';
import type { Peticion, Respuesta } from '../http/nucleo';
import { vistaPara } from '../servicios/alcance';
import { estable } from '../servicios/auditoria';
import { z } from 'zod';

export async function leer(p: Peticion): Promise<{ completo: Estado; vista: Estado }> {
  const completo = (await p.app.almacen.leer()) as Estado;
  return { completo, vista: vistaPara(p.ctx, completo) };
}

/**
 * Ejecuta una operación de negocio en una transacción. Si la petición trae Idempotency-Key,
 * la clave se registra en la MISMA transacción: un doble clic o un reintento devuelve la
 * respuesta original sin repetir el efecto.
 */
export async function operar(
  p: Peticion,
  fn: (estado: Estado) => Record<string, unknown>,
): Promise<Respuesta> {
  const clave = String(p.req.headers['idempotency-key'] ?? '');
  const huella = createHash('sha256')
    .update(estable({ m: p.req.method, u: (p.req.url ?? '').split('?')[0], c: p.cuerpo ?? null }))
    .digest('hex');
  const json = await p.app.almacen.transaccion((estado) => {
    if (clave) {
      const previa = estado.idempotencia.find((x) => x.clave === clave && x.usuarioId === p.ctx.actor.id);
      if (previa) {
        if (previa.huella !== huella) {
          throw new ErrorApp('CONFLICTO_IDEMPOTENCIA', 'Esta clave de operación ya se usó con otros datos.');
        }
        return { ...(previa.respuesta as Record<string, unknown>), repetida: true };
      }
    }
    const respuesta = { ok: true, ...fn(estado) };
    if (clave) {
      estado.idempotencia.push({
        clave,
        usuarioId: p.ctx.actor.id,
        huella,
        respuesta,
        fecha: p.ctx.ahora.toISOString(),
      });
      if (!p.app.config.pilotoEscritura && estado.idempotencia.length > 5000) estado.idempotencia.splice(0, estado.idempotencia.length - 5000);
    }
    return respuesta;
  });
  return { json };
}

export const resumen = (x: { id: string; version?: number }): Record<string, unknown> => ({
  id: x.id,
  version: x.version,
});

export const version = z.number().int().min(0);
export const motivo = z.string().trim().min(5, 'Indique un motivo de al menos 5 caracteres.').max(500);
/** Maestros: mismo mínimo que admin_maestros_21. */
export const motivoMaestro = z.string().trim().min(8, 'Explique el motivo (mínimo 8 caracteres).').max(500);
export const textoCorto = z.string().trim().min(1, 'Campo obligatorio.').max(150);
export const identificador = z.string().trim().min(1, 'Campo obligatorio.').max(60);
export const monto = z
  .number({ invalid_type_error: 'Ingrese un monto en pesos.' })
  .int('El monto no admite decimales.')
  .positive('El monto debe ser mayor que cero.')
  .max(999_999_999, 'Monto fuera de rango.');
export const cambio = z.object({ motivo, versionEsperada: version }).strict();
