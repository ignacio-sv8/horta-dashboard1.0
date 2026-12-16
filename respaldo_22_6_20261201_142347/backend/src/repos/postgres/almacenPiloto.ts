import type { Config } from '../../config';
import type { EntradaAuditoria, Estado } from '../../../../shared/tipos';
import { ErrorApp } from '../../errores';
import { agregarAuditoria, estable, type NuevaAuditoria } from '../../servicios/auditoria';
import type { Almacen } from '../almacen';
import { CONSULTAS, type Filas, type NombreConsulta } from './consultas';
import { construirEstado } from './mapeo';
import { abrirEstado, comandoMaestro, huellaFuente, refrescarFuente, traducirCreacion, type InstantaneaPiloto } from './pilotoModelo';

interface Cliente { query(sql:string, params?:unknown[]):Promise<{rows:Record<string,unknown>[]}>; release(destruir?:boolean):void }
interface Pool { connect():Promise<Cliente>; end():Promise<void>; on(evento:'error',fn:()=>void):void }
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
