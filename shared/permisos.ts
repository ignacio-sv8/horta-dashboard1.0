export const PERMISOS = {
  'dashboard.ver': 'Ver el panel de inicio',
  'comprobantes.ver': 'Consultar rendiciones y comprobantes',
  'respaldo.ver': 'Ver el documento original',
  'comprobantes.revisar': 'Revisar, observar y pedir aclaraciones',
  'comprobantes.aprobar': 'Aprobar o rechazar gastos',
  'comprobantes.revertir': 'Revertir una decisión financiera',
  'trabajadores.ver': 'Consultar trabajadores',
  'trabajadores.gestionar': 'Autorizar, suspender y modificar trabajadores',
  'telefono.ver': 'Ver teléfonos completos',
  'areas.ver': 'Consultar áreas',
  'areas.gestionar': 'Crear, activar y desactivar áreas',
  'eventos.ver': 'Consultar eventos',
  'eventos.gestionar': 'Crear, abrir, cerrar y fechar eventos',
  'anticipos.ver': 'Consultar anticipos',
  'anticipos.registrar': 'Registrar, cerrar y anular anticipos',
  'devoluciones.registrar': 'Registrar y anular devoluciones',
  'reembolsos.ver': 'Consultar reembolsos',
  'reembolsos.autorizar': 'Autorizar, observar, rechazar y anular reembolsos',
  'reembolsos.pagar': 'Registrar y reversar pagos',
  'saldos.ver': 'Consultar saldos por trabajador',
  'periodos.ver': 'Consultar cierres mensuales',
  'periodos.cerrar': 'Cerrar períodos',
  'periodos.reabrir': 'Reabrir períodos',
  'informes.ver': 'Consultar informes',
  'informes.exportar': 'Exportar informes',
  'informes.datos_personales': 'Exportar informes con datos personales',
  'incidencias.ver': 'Consultar incidencias',
  'incidencias.gestionar': 'Gestionar incidencias',
  'notificaciones.ver': 'Consultar notificaciones',
  'notificaciones.reintentar': 'Reintentar notificaciones',
  'auditoria.ver': 'Consultar auditoría',
  'configuracion.ver': 'Consultar configuración del sistema',
  'usuarios.gestionar': 'Gestionar usuarios y permisos',
} as const;

export type Permiso = keyof typeof PERMISOS;
export const LISTA_PERMISOS = Object.keys(PERMISOS) as Permiso[];

export const ROLES = ['SUPERADMIN', 'ADMINISTRACION', 'FINANZAS', 'JEFE_AREA', 'AUDITOR'] as const;
export type Rol = (typeof ROLES)[number];

export const NOMBRE_ROL: Record<Rol, string> = {
  SUPERADMIN: 'Superadministrador',
  ADMINISTRACION: 'Administración',
  FINANZAS: 'Finanzas',
  JEFE_AREA: 'Jefe de área',
  AUDITOR: 'Auditor',
};

const LECTURA: Permiso[] = [
  'dashboard.ver',
  'comprobantes.ver',
  'trabajadores.ver',
  'areas.ver',
  'eventos.ver',
];

export const PERMISOS_POR_ROL: Record<Rol, readonly Permiso[]> = {
  // Separación de funciones: el superadministrador NO aprueba gastos ni registra pagos por defecto.
  SUPERADMIN: [
    ...LECTURA,
    'respaldo.ver',
    'trabajadores.gestionar',
    'telefono.ver',
    'areas.gestionar',
    'eventos.gestionar',
    'anticipos.ver',
    'reembolsos.ver',
    'saldos.ver',
    'periodos.ver',
    'periodos.reabrir',
    'informes.ver',
    'informes.exportar',
    'informes.datos_personales',
    'incidencias.ver',
    'incidencias.gestionar',
    'notificaciones.ver',
    'notificaciones.reintentar',
    'auditoria.ver',
    'configuracion.ver',
    'usuarios.gestionar',
  ],
  ADMINISTRACION: [
    ...LECTURA,
    'respaldo.ver',
    'trabajadores.gestionar',
    'telefono.ver',
    'areas.gestionar',
    'eventos.gestionar',
    'informes.ver',
    'informes.exportar',
    'incidencias.ver',
    'incidencias.gestionar',
    'notificaciones.ver',
    'configuracion.ver',
  ],
  FINANZAS: [
    ...LECTURA,
    'respaldo.ver',
    'comprobantes.revisar',
    'comprobantes.aprobar',
    'comprobantes.revertir',
    'anticipos.ver',
    'anticipos.registrar',
    'devoluciones.registrar',
    'reembolsos.ver',
    'reembolsos.autorizar',
    'reembolsos.pagar',
    'saldos.ver',
    'periodos.ver',
    'periodos.cerrar',
    'informes.ver',
    'informes.exportar',
    'informes.datos_personales',
    'incidencias.ver',
    'incidencias.gestionar',
    'notificaciones.ver',
    'notificaciones.reintentar',
  ],
  JEFE_AREA: [...LECTURA, 'informes.ver'],
  AUDITOR: [
    ...LECTURA,
    'respaldo.ver',
    'anticipos.ver',
    'reembolsos.ver',
    'saldos.ver',
    'periodos.ver',
    'informes.ver',
    'informes.exportar',
    'incidencias.ver',
    'notificaciones.ver',
    'auditoria.ver',
    'configuracion.ver',
  ],
};

/** Permisos que modifican información. Nunca se pueden asignar a un Auditor. */
export const PERMISOS_DE_ESCRITURA: readonly Permiso[] = [
  'comprobantes.revisar',
  'comprobantes.aprobar',
  'comprobantes.revertir',
  'trabajadores.gestionar',
  'areas.gestionar',
  'eventos.gestionar',
  'anticipos.registrar',
  'devoluciones.registrar',
  'reembolsos.autorizar',
  'reembolsos.pagar',
  'periodos.cerrar',
  'periodos.reabrir',
  'incidencias.gestionar',
  'notificaciones.reintentar',
  'usuarios.gestionar',
];

/**
 * Permisos que un jefe de área puede recibir. Se limitan a los que el backend sabe
 * restringir por área; las vistas consolidadas quedan excluidas.
 */
export const PERMISOS_JEFE_AREA: readonly Permiso[] = [
  ...LECTURA,
  'respaldo.ver',
  'informes.ver',
  'informes.exportar',
  'comprobantes.revisar',
  'comprobantes.aprobar',
];

export function permisosEfectivos(
  rol: Rol,
  adicionales: readonly Permiso[] = [],
  revocados: readonly Permiso[] = [],
): Permiso[] {
  const set = new Set<Permiso>(PERMISOS_POR_ROL[rol]);
  for (const p of adicionales) {
    if (rol === 'AUDITOR' && PERMISOS_DE_ESCRITURA.includes(p)) continue;
    if (rol === 'JEFE_AREA' && !PERMISOS_JEFE_AREA.includes(p)) continue;
    set.add(p);
  }
  for (const p of revocados) set.delete(p);
  return LISTA_PERMISOS.filter((p) => set.has(p));
}
