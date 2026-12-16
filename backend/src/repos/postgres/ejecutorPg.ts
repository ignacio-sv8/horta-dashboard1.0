/**
 * Conexión real mediante el paquete "pg". Se instala aparte: npm install pg@8
 * ESTADO: pendiente de prueba contra un servidor real (ver docs/RESULTADOS_PRUEBAS.md).
 */
import type { Config } from '../../config';
import { CONSULTAS, type Filas, type NombreConsulta } from './consultas';
import type { EjecutorSql } from './ejecutor';

interface Cliente {
  query(sql: string): Promise<{ rows: Record<string, unknown>[] }>;
  release(destruir?: boolean): void;
}
interface Pool {
  connect(): Promise<Cliente>;
  end(): Promise<void>;
  on(evento: 'error', manejador: (e: Error) => void): void;
}

export async function crearEjecutorPg(c: NonNullable<Config['postgres']>): Promise<EjecutorSql> {
  const nombre = 'pg'; // nombre en variable: dependencia opcional, no requerida para el modo DEMO
  let modulo: { default?: { Pool: new (o: object) => Pool }; Pool?: new (o: object) => Pool };
  try {
    modulo = await import(nombre);
  } catch {
    throw new Error('Falta el paquete "pg". Ejecute: npm install pg@8');
  }
  const Constructor = modulo.default?.Pool ?? modulo.Pool!;
  const pool = new Constructor({
    host: c.host,
    port: c.puerto,
    database: c.base,
    user: c.usuario,
    password: c.clave,
    max: 4,
    connectionTimeoutMillis: 5000,
    idleTimeoutMillis: 30000,
    statement_timeout: 15000,
    application_name: 'horta-dashboard',
    options: '-c default_transaction_read_only=on',
  });
  pool.on('error', () => console.error('Conexión PostgreSQL interrumpida.'));

  async function enTransaccion<T>(fn: (cliente: Cliente) => Promise<T>): Promise<T> {
    const cliente = await pool.connect();
    let roto = false;
    try {
      await cliente.query('BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
      const r = await fn(cliente);
      await cliente.query('COMMIT');
      return r;
    } catch (e) {
      await cliente.query('ROLLBACK').catch(() => (roto = true));
      throw e;
    } finally {
      cliente.release(roto);
    }
  }

  const ejecutor: EjecutorSql = {
    verificar: () =>
      enTransaccion(async (cl) => {
        const { rows } = await cl.query(
          `SELECT rolsuper OR rolcreaterole OR rolcreatedb OR rolbypassrls AS excesivo,
                  current_setting('transaction_read_only') AS lectura
             FROM pg_roles WHERE rolname = current_user`,
        );
        if (rows[0]?.excesivo)
          throw new Error('La cuenta de base de datos tiene privilegios excesivos. Use una de solo lectura.');
        if (rows[0]?.lectura !== 'on') throw new Error('No fue posible establecer el modo de solo lectura.');
      }),
    leerVistas: () =>
      enTransaccion(async (cl) => {
        const filas = {} as Filas;
        for (const n of Object.keys(CONSULTAS) as NombreConsulta[])
          filas[n] = (await cl.query(CONSULTAS[n])).rows;
        return filas;
      }),
    cerrar: () => pool.end(),
  };
  await ejecutor.verificar();
  return ejecutor;
}
