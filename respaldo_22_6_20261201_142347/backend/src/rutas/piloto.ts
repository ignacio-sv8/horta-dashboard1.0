import { z } from 'zod';
import { ErrorApp } from '../errores';
import { definir, type Ruta } from '../http/nucleo';
import { auditar } from '../servicios/auditoria';
import { reclamar, registrarResultado } from '../servicios/notificaciones';
import { planDrive, planSheets } from '../servicios/planIntegraciones';
export const rutasPiloto:Ruta[]=[
  definir({metodo:'GET',ruta:'/piloto/plan-drive',etiqueta:'Piloto',resumen:'Previsualizar organización de respaldos; no mueve archivos',permiso:'respaldo.ver',manejar:async p=>{
    if(!p.app.config.pilotoEscritura||p.ctx.actor.rol==='JEFE_AREA')throw new ErrorApp('SIN_PERMISO','Plan disponible únicamente para el piloto autorizado.');
    return {json:planDrive(await p.app.almacen.leer())};
  }}),
  definir({metodo:'GET',ruta:'/piloto/plan-sheets',etiqueta:'Piloto',resumen:'Previsualizar estados financieros que se sincronizarían',permiso:'informes.exportar',manejar:async p=>{
    if(!p.app.config.pilotoEscritura||p.ctx.actor.rol==='JEFE_AREA')throw new ErrorApp('SIN_PERMISO','Plan disponible únicamente para el piloto autorizado.');
    return {json:planSheets(await p.app.almacen.leer())};
  }}),
  definir({metodo:'POST',ruta:'/integraciones/n8n/piloto/ciclo',etiqueta:'Piloto',resumen:'Simular avisos y obtener conteos de planes, nunca envía WhatsApp',acceso:'integracion',permiso:null,escritura:true,cuerpo:z.object({simularFalla:z.boolean().default(false)}).strict(),manejar:async p=>{
    if(!p.app.config.pilotoEscritura)throw new ErrorApp('SIN_PERMISO','Disponible solo en el piloto.');
    return {json:await p.app.almacen.transaccion(e=>{
      const lote=reclamar(e,p.ctx,20,'n8n-piloto');
      for(const m of lote)registrarResultado(e,p.ctx,m.id,p.cuerpo.simularFalla?{token:m.token,resultado:'ERROR_TEMPORAL',error:'Simulación de fallo'}:{token:m.token,resultado:'ENVIADO',idMensaje:`simulado-${m.id}`});
      if(lote.length)auditar(e,p.ctx,{accion:'CICLO_SIMULADO',entidad:'notificacion',entidadId:'-',nuevo:{cantidad:lote.length}});
      const d=planDrive(e),s=planSheets(e);
      return {modo:'SIMULACION',avisos:lote.length,carpetasTrabajador:d.carpetas.length,archivosPlanificados:d.archivos.length,archivosOmitidos:d.omitidos.length,filasSheets:s.filas.length};
    })};
  }}),
];
