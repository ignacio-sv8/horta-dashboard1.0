import { createHash } from 'node:crypto';
import type { Config } from '../../config';
import type { EntradaAuditoria, Estado } from '../../../../shared/tipos';
import { ErrorApp } from '../../errores';
import { agregarAuditoria, auditar, estable, verificarCadena, type NuevaAuditoria } from '../../servicios/auditoria';
import type { Almacen } from '../almacen';
import { CONSULTAS, type Filas, type NombreConsulta } from './consultas';
import { construirEstado, ESQUEMAS } from './mapeo';
import type { Contexto } from '../../servicios/contexto';
import { abrirEstado, comandoMaestro, huellaFuente, refrescarFuente, traducirCreacion, type InstantaneaPiloto } from './pilotoModelo';

interface Cliente { query(sql:string, params?:unknown[]):Promise<{rows:Record<string,unknown>[]}>; release(destruir?:boolean):void }
interface Pool { connect():Promise<Cliente>; end():Promise<void>; on(evento:'error',fn:()=>void):void }
export interface Paquete226 { boletaId:string; telefonoSha256:string; eventoCodigo:string; fila:Record<string,unknown>; incidencias:Record<string,unknown>[] }
const BASE='horta_dashboard_prueba', ROL='horta_dash_prueba_lectura';
/** Adaptador de escritura exclusivo para la copia. No mueve dinero ni llama a servicios externos. */
export class AlmacenPiloto implements Almacen {
  readonly modo='postgres' as const;
  readonly soloLectura=false;
  readonly finanzasDisponibles=true;
  constructor(private readonly pool:Pool) {}
  private async tx<T>(escribe:boolean,fn:(cl:Cliente)=>Promise<T>):Promise<T>{
    const cl=await this.pool.connect(); let roto=false;
    try {
      await cl.query(escribe?'BEGIN ISOLATION LEVEL READ COMMITTED READ WRITE':'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
      await cl.query("SET LOCAL lock_timeout='3s'");
      const {rows}=await cl.query("SELECT current_database() AS base,current_user AS rol, rolsuper OR rolcreaterole OR rolcreatedb OR rolbypassrls AS excesivo FROM pg_roles WHERE rolname=current_user");
      if (rows[0]?.base!==BASE || rows[0]?.rol!==ROL || rows[0]?.excesivo!==false) throw new ErrorApp('SIN_PERMISO','Conexión no permitida para el piloto.');
      const resultado=await fn(cl); await cl.query('COMMIT'); return resultado;
    } catch (e) {
      await cl.query('ROLLBACK').catch(()=>{roto=true;});
      if (e instanceof ErrorApp) throw e;
      const error=e as {code?:string;message?:string};
      if (error.code==='55P03'||error.code==='40001'||error.code==='40P01') throw new ErrorApp('CONFLICTO_VERSION','La base está ocupada. Actualice la pantalla e inténtelo de nuevo.');
      const codigo=/^ADMIN21_[A-Z_]+/.exec(error.message??'')?.[0];
      if(codigo) throw new ErrorApp('REGLA_NEGOCIO',`Administración rechazó la operación (${codigo}). No se guardaron cambios.`);
      console.error(`Piloto PostgreSQL: ${error.code??'ERROR'}`);
      throw new ErrorApp('SERVICIO_NO_DISPONIBLE','No se pudo completar la transacción del piloto.');
    } finally {cl.release(roto);}
  }
  private async fuente(cl:Cliente):Promise<Estado>{
    const filas={} as Filas;
    for(const n of Object.keys(CONSULTAS) as NombreConsulta[]) filas[n]=(await cl.query(CONSULTAS[n]+' ORDER BY id')).rows;
    // Capa de entrada incremental. Las vistas originales permanecen intactas.
    const {rows}=await cl.query('SELECT fila,incidencias FROM horta_sync_226.importaciones ORDER BY boleta_id');
    for(const r of rows){
      filas.comprobantes.push(r.fila as Record<string,unknown>);
      if(!Array.isArray(r.incidencias)) throw new Error('S226_INCIDENCIAS_INVALIDAS');
      filas.incidencias.push(...r.incidencias as Record<string,unknown>[]);
    }
    return construirEstado(filas,new Date());
  }
  private async cargar(cl:Cliente,escribe:boolean){
    const {rows}=await cl.query('SELECT huella,estado FROM horta_piloto.estado WHERE id=1'+(escribe?' FOR UPDATE':''));
    if(rows.length!==1) throw new ErrorApp('SERVICIO_NO_DISPONIBLE','Falta instalar el SQL del piloto.');
    if(escribe) await cl.query('SELECT horta_piloto.bloquear_fuente()');
    const fuente=await this.fuente(cl);
    const guardado=rows[0]!.estado===null?null:rows[0] as unknown as InstantaneaPiloto;
    return {fuente,estado:abrirEstado(fuente,guardado)};
  }
  leer():Promise<Readonly<Estado>>{return this.tx(false,async cl=>(await this.cargar(cl,false)).estado);}
  transaccion<T>(fn:(estado:Estado)=>T):Promise<T>{
    return this.tx(true,async cl=>{
      const inicial=await this.cargar(cl,true); let {fuente,estado}=inicial;
      const auditDesde=estado.auditoria.length, idemDesde=estado.idempotencia.length;
      const maestrosAntes=estable([estado.areas,estado.trabajadores,estado.eventos]);
      const avisosPrevios=new Map(estado.notificaciones.filter(n=>n.entidad==='sistema').map(n=>[n.id,estable(n)]));
      let resultado=fn(estado);
      if(resultado && typeof (resultado as {then?:unknown}).then==='function') throw new Error('Transacción de negocio asíncrona no admitida');
      const maestros=estado.auditoria.slice(auditDesde).map(a=>({a,c:comandoMaestro(a)})).filter(x=>x.c!==null);
      if(maestros.length>1) throw new ErrorApp('REGLA_NEGOCIO','Solo se admite una operación de maestro por transacción.');
      if(maestros.length){
        const {a,c}=maestros[0]!;
        const {rows}=await cl.query('SELECT horta_piloto.admin_maestros($1,$2::jsonb,$3) AS resultado',[c!.accion,JSON.stringify(c!.datos),c!.motivo]);
        const r=rows[0]?.resultado as {resultado?:string;id?:unknown}|undefined;
        if(r?.resultado!=='OK'||!/^\d+$/.test(String(r.id))) throw new ErrorApp('CONFLICTO_VERSION','El maestro no se modificó; recargue la pantalla.');
        if(a.accion==='CREAR_AREA'||a.accion==='CREAR_EVENTO') resultado=traducirCreacion(estado,resultado,auditDesde,idemDesde,a.entidadId,String(r.id));
        else if(String(r.id)!==a.entidadId) throw new Error('ID de maestro inesperado');
        fuente=await this.fuente(cl); estado=refrescarFuente(estado,fuente);
      } else if(maestrosAntes!==estable([estado.areas,estado.trabajadores,estado.eventos])) throw new Error('Mutación de maestro sin auditoría');
      for(const n of estado.notificaciones){
        if(n.entidad==='sistema') {if(avisosPrevios.get(n.id)!==estable(n)) throw new ErrorApp('SOLO_LECTURA','Los mensajes históricos de WhatsApp no se pueden modificar en el piloto.');}
        else n.simulada=true;
      }
      estado.meta.generadoEn=new Date().toISOString();
      await cl.query('UPDATE horta_piloto.estado SET huella=$1,estado=$2::jsonb,actualizado_el=now() WHERE id=1',[huellaFuente(fuente),JSON.stringify(estado)]);
      return structuredClone(resultado);
    });
  }
  /** Lista exclusiva de IDs de origen ya importados. No devuelve información de trabajadores. */
  estadoImportaciones226(){
    return this.tx(false,async cl=>{
      await this.cargar(cl,false);
      const {rows}=await cl.query('SELECT boleta_id::text AS id FROM horta_sync_226.importaciones ORDER BY boleta_id');
      return {resultado:'OK',ambiente:'DEMO',modo:'SOLO_IMPORTACION',importados:rows.map(r=>String(r.id))};
    });
  }
  /** Inserción + estado financiero + auditoría + huella en la misma transacción. */
  importar226(p:Paquete226,ctx:Contexto){
    return this.tx(true,async cl=>{
      const {fuente,estado}=await this.cargar(cl,true);
      const rechazo=(codigo:string):never=>{throw new ErrorApp('REGLA_NEGOCIO',codigo);};
      if(ctx.actor.id!=='n8n'||ctx.actor.rol!=='SISTEMA'||!/^\d{1,16}$/.test(p.boletaId)||!Number.isSafeInteger(Number(p.boletaId))||Number(p.boletaId)<=36) rechazo('S226_ORIGEN_INVALIDO');
      const c=ESQUEMAS.comprobantes.strict().safeParse(p.fila);
      if(!c.success) throw new ErrorApp('VALIDACION','S226_CONTRATO_COMPROBANTE_INVALIDO');
      const v=c.data;
      const idDrive=/^https:\/\/drive\.google\.com\/file\/d\/([A-Za-z0-9_-]{10,})\/view$/.exec(v.drive_url??'')?.[1];
      if(!/^[BC]-[1-9]\d*$/.test(v.id)||!idDrive||v.estado_tecnico!=='REGISTRADO'||v.estado_drive!=='VERIFICADO'||v.estado_sheets!=='SINCRONIZADO'||!v.confirmacion_trabajador||!v.fecha_registro||!v.fecha_documento||v.monto===null||v.monto<=0||v.origen_fondos==='SIN_DEFINIR'||v.duplicado==='FUERTE') rechazo('S226_COMPROBANTE_NO_LISTO');
      const previa=await cl.query('SELECT comprobante_id,fila,incidencias FROM horta_sync_226.importaciones WHERE boleta_id=$1',[p.boletaId]);
      if(previa.rows.length){
        const r=previa.rows[0]!;
        if(r.comprobante_id!==v.id||estable(r.fila)!==estable(p.fila)||estable(r.incidencias)!==estable(p.incidencias)) rechazo('S226_ORIGEN_YA_IMPORTADO_DIFERENTE');
        return {resultado:'OK',ambiente:'DEMO',modo:'SOLO_IMPORTACION',accion:'YA_IMPORTADO',boletaId:p.boletaId,comprobanteId:v.id,insertados:0};
      }
      const w=estado.trabajadores.filter(x=>x.id===v.trabajador_id);
      const e=estado.eventos.filter(x=>x.id===v.evento_id);
      const a=estado.areas.filter(x=>x.id===v.area_id);
      if(w.length!==1||w[0]!.estado!=='AUTORIZADO'||w[0]!.areaId!==v.area_id||a.length!==1||!a[0]!.activa||e.length!==1||e[0]!.codigo!==p.eventoCodigo) rechazo('S226_MAESTROS_NO_COINCIDEN');
      const telefono=w[0]!.telefono.replace(/[^0-9]/g,'');
      if(!/^[1-9][0-9]{7,14}$/.test(telefono)||estado.trabajadores.filter(x=>x.telefono.replace(/[^0-9]/g,'')===telefono).length!==1||createHash('sha256').update(telefono).digest('hex')!==p.telefonoSha256) rechazo('S226_IDENTIDAD_NO_COINCIDE');
      if([...fuente.comprobantes,...estado.comprobantes].some(x=>x.id===v.id||x.driveUrl===v.drive_url)) rechazo('S226_ID_O_RESPALDO_YA_EXISTE');
      if(estado.rendiciones.some(r=>r.id===v.rendicion_id&&(r.trabajadorId!==v.trabajador_id||r.eventoId!==v.evento_id))) rechazo('S226_RENDICION_NO_COINCIDE');
      const idsInc=new Set([...fuente.incidencias,...estado.incidencias].map(i=>i.id));
      for(const raw of p.incidencias){
        const i=ESQUEMAS.incidencias.strict().safeParse(raw);
        if(!i.success) throw new ErrorApp('VALIDACION','S226_CONTRATO_INCIDENCIA_INVALIDO');
        if(i.data.comprobante_id!==v.id||idsInc.has(i.data.id)||(i.data.trabajador_id!==null&&i.data.trabajador_id!==v.trabajador_id)||(i.data.evento_id!==null&&i.data.evento_id!==v.evento_id)) rechazo('S226_INCIDENCIA_NO_COINCIDE');
        idsInc.add(i.data.id);
      }
      // No se toca la copia congelada ni se actualiza una fila preexistente.
      await cl.query('INSERT INTO horta_sync_226.importaciones(boleta_id,comprobante_id,fila,incidencias) VALUES($1,$2,$3::jsonb,$4::jsonb)',[p.boletaId,v.id,JSON.stringify(p.fila),JSON.stringify(p.incidencias)]);
      const nuevaFuente=await this.fuente(cl);
      const nuevo=nuevaFuente.comprobantes.find(x=>x.id===v.id);
      if(!nuevo||nuevaFuente.comprobantes.length!==fuente.comprobantes.length+1) throw new Error('S226_INCREMENTO_INVALIDO');
      // La única modificación financiera es añadir un gasto PENDIENTE; no se aprueba ni encola avisos.
      estado.comprobantes.push(nuevo);
      estado.rendiciones=nuevaFuente.rendiciones;
      const anterioresInc=new Set(fuente.incidencias.map(i=>i.id));
      estado.incidencias.push(...nuevaFuente.incidencias.filter(i=>!anterioresInc.has(i.id)));
      auditar(estado,ctx,{accion:'IMPORTAR_COMPROBANTE_DEMO',entidad:'comprobante',entidadId:v.id,nuevo:{origen:'horta_rendiciones',boletaId:p.boletaId,monto:v.monto,estadoFinanciero:'PENDIENTE'}});
      if(!verificarCadena(estado.auditoria).integra) throw new Error('S226_AUDITORIA_INVALIDA');
      estado.meta.generadoEn=new Date().toISOString();
      await cl.query('UPDATE horta_piloto.estado SET huella=$1,estado=$2::jsonb,actualizado_el=now() WHERE id=1',[huellaFuente(nuevaFuente),JSON.stringify(estado)]);
      return {resultado:'OK',ambiente:'DEMO',modo:'SOLO_IMPORTACION',accion:'IMPORTADO',boletaId:p.boletaId,comprobanteId:v.id,insertados:1};
    });
  }
  registrarAuditoria(entrada:NuevaAuditoria):Promise<EntradaAuditoria>{return this.transaccion(e=>agregarAuditoria(e,entrada));}
  async salud(){try{await this.leer();return {disponible:true,detalle:'PostgreSQL · escritura en copia de prueba; integraciones simuladas'};}catch{return {disponible:false,detalle:'Piloto no disponible: revise conexión, SQL e integridad de la copia'};}}
  cerrar(){return this.pool.end();}
}
export async function crearAlmacenPiloto(c:NonNullable<Config['postgres']>):Promise<AlmacenPiloto>{
  if(c.base!==BASE || c.usuario!==ROL || !['127.0.0.1','localhost','::1'].includes(c.host)) throw new Error('El piloto solo acepta la base de prueba local y su rol dedicado.');
  const nombre='pg'; const mod=await import(nombre); const Constructor=mod.default?.Pool??mod.Pool;
  const pool=new Constructor({host:c.host,port:c.puerto,database:c.base,user:c.usuario,password:c.clave,max:3,connectionTimeoutMillis:5000,statement_timeout:20000,idleTimeoutMillis:30000,application_name:'horta-dashboard-piloto'} ) as Pool;
  pool.on('error',()=>console.error('Conexión del piloto interrumpida.'));
  const a=new AlmacenPiloto(pool);
  try{await a.leer();return a;}catch(e){await a.cerrar();throw e;}
}
