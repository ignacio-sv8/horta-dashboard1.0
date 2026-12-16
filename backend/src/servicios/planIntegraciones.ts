import type { Estado } from '../../../shared/tipos';
/** Plan sin efectos externos. Identidad por ID, no por nombre visible. */
export function nombreSeguro(v:string):string {
  return v.normalize('NFC').replace(/[\u0000-\u001f\u007f/\\:*?"<>|]/g,' ').replace(/\s+/g,' ').trim().replace(/\.+$/,'').slice(0,100)||'Sin nombre';
}
export interface CarpetaPlan { clave:string; nombre:string }
export interface ArchivoPlan { comprobanteId:string; archivoId:string; carpetas:CarpetaPlan[]; nombreBase:string }
export function planDrive(estado:Readonly<Estado>){
  const carpetasTrabajador = new Map(estado.trabajadores.map(t=>[t.id,{clave:`trabajador:${t.id}`,nombre:`${nombreSeguro(t.nombre)} [${t.id}]`}]));
  const carpetas = estado.trabajadores.filter(t=>t.estado==='AUTORIZADO').map(t=>carpetasTrabajador.get(t.id)!);
  const archivos:ArchivoPlan[]=[]; const omitidos:{id:string;motivo:string}[]=[];
  const ids=new Map<string,number>();
  for(const c of estado.comprobantes.filter(c=>c.estadoTecnico==='REGISTRADO')) {const id=/^https:\/\/drive\.google\.com\/file\/d\/([A-Za-z0-9_-]{10,})\/view$/.exec(c.driveUrl??'')?.[1];if(id)ids.set(id,(ids.get(id)??0)+1);}
  for(const c of estado.comprobantes.filter(c=>c.estadoTecnico==='REGISTRADO')){
    const w=carpetasTrabajador.get(c.trabajadorId), e=estado.eventos.find(x=>x.id===c.eventoId);
    const f=c.fechaDocumento, id=/^https:\/\/drive\.google\.com\/file\/d\/([A-Za-z0-9_-]{10,})\/view$/.exec(c.driveUrl??'')?.[1];
    if(!w||!e||!f||!/^\d{4}-\d{2}-\d{2}$/.test(f)||!id||c.estadoDrive!=='VERIFICADO'||!Number.isSafeInteger(c.monto)||!c.monto||c.monto<0){omitidos.push({id:c.id,motivo:'Falta identidad, fecha, monto o respaldo verificado'});continue;}
    if(ids.get(id)!==1){omitidos.push({id:c.id,motivo:'ID de Drive repetido; revisar antes de mover'});continue;}
    archivos.push({comprobanteId:c.id,archivoId:id,carpetas:[w,{clave:`evento:${e.id}`,nombre:`${nombreSeguro(e.nombre)} [${e.id}]`},{clave:`mes:${f.slice(0,7)}`,nombre:f.slice(0,7)},{clave:`dia:${f}`,nombre:f}],nombreBase:`${f}_${nombreSeguro(c.comercio)}_${c.monto}_${c.id}`});
  }
  return {modo:'SIMULACION' as const,carpetas,archivos,omitidos};
}
export function planSheets(estado:Readonly<Estado>){
  return {modo:'SIMULACION' as const, filas:estado.comprobantes.filter(c=>c.estadoTecnico==='REGISTRADO'&&c.version>0).map(c=>({id:c.id,estadoFinanciero:c.estadoFinanciero,periodo:c.periodoContable,aprobacion:c.fechaAprobacion,version:c.version,reembolso:estado.reembolsos.find(r=>r.comprobanteId===c.id&&r.estado!=='ANULADO')?.estado??null}))};
}
