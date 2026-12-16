import { clp } from '../../../shared/formato';
import { navegar } from '../app/ruta';
import { useSesion } from '../app/sesion';
import { filtrosComunes } from '../componentes/filtrosComunes';
import { ListaRemota } from '../componentes/Tabla';
import { Aviso, Encabezado } from '../componentes/ui';
import { colMonto } from './comunes';

const MONTOS: [string, string, boolean?][] = [
  ['anticiposRecibidos', 'Anticipos recibidos'],
  ['gastosAnticipoAprobados', 'Aprobado con anticipo'],
  ['devoluciones', 'Devoluciones'],
  ['saldoAnticipos', 'Saldo de anticipos'],
  ['gastosPropiosAprobados', 'Propios aprobados'],
  ['reembolsosPendientes', 'Reembolsos pendientes'],
  ['reembolsosPagados', 'Reembolsos pagados'],
  ['gastosAnticipoInformados', 'Informado con anticipo', true],
  ['gastosEmpresa', 'Fondos de la empresa', true],
];

export function Saldos() {
  const { catalogos } = useSesion();
  return (
    <>
      <Encabezado
        titulo="Saldos"
        descripcion="Situación vigente por trabajador, considerando todo el historial."
      />
      <Aviso>
        El saldo de anticipos (dinero que el trabajador debe rendir o devolver) y los reembolsos pendientes
        (dinero que la empresa le debe) se muestran por separado. El sistema no los compensa entre sí.
      </Aviso>
      <ListaRemota
        endpoint="/saldos"
        nombre="saldos"
        buscar="Buscar trabajador o área"
        filtros={filtrosComunes(catalogos, ['areaId', 'trabajadorId'])}
        columnas={[
          { id: 'trabajador', titulo: 'Trabajador' },
          { id: 'area', titulo: 'Área' },
          ...MONTOS.map(([id, titulo, opcional]) => ({ ...colMonto<any>(id, titulo), opcional })),
        ]}
        alAbrir={(f: any) => navegar(`/trabajadores/${f.id}`)}
        resumen={(d) => (
          <>
            Saldo de anticipos <strong>{clp(d.totales.saldoAnticipos)}</strong> · reembolsos pendientes{' '}
            <strong>{clp(d.totales.reembolsosPendientes)}</strong>
          </>
        )}
        pie={(d) => Object.fromEntries(MONTOS.map(([k]) => [k, clp(d.totales[k])]))}
      />
    </>
  );
}
