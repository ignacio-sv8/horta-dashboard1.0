import type { Ruta } from '../http/nucleo';
import { rutasAdministracion } from './administracion';
import { rutasAuth } from './auth';
import { rutasComprobantes } from './comprobantes';
import { rutasFinanzas } from './finanzas';
import { rutasGenerales } from './general';
import { rutasMaestros } from './maestros';
import { rutasOperacion } from './operacion';
import { rutasPiloto } from './piloto';

/** Registro único de endpoints: de aquí se generan la documentación OpenAPI y el inventario. */
export const rutas: Ruta[] = [
  ...rutasAuth,
  ...rutasGenerales,
  ...rutasComprobantes,
  ...rutasMaestros,
  ...rutasFinanzas,
  ...rutasOperacion,
  ...rutasAdministracion,
  ...rutasPiloto,
];
