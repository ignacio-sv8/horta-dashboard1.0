/** Motor Google Drive v3, sin credenciales incorporadas. NO aplicar planes de la copia.
 * Requiere raíz privada, un consumidor serial y autorización operativa posterior.
 * No borra ni copia archivos, ni modifica permisos. Los errores inciertos no se reintentan aquí.
 */
const folderMime='application/vnd.google-apps.folder';
const idValido=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{10,}$/.test(v);
const literal=v=>`'${String(v).replace(/\\/g,'\\\\').replace(/'/g,"\\'")}'`;
const fields='id,name,mimeType,parents,md5Checksum,trashed,driveId,appProperties';
export function clienteDrive(token,request=fetch){
 if(typeof token!=='string'||!token)throw Error('Credencial Drive ausente');
 const api=async(method,path,params={},body)=>{
  const url=new URL('https://www.googleapis.com/drive/v3/'+path);
  for(const [k,v] of Object.entries(params))url.searchParams.set(k,String(v));
  const r=await request(url,{method,headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(20000)});
  if(!r.ok)throw Error(`DRIVE_HTTP_${r.status}`);return r.json();
 };
 return {
  get:id=>api('GET',`files/${encodeURIComponent(id)}`,{fields,supportsAllDrives:true}),
  async permisos(id){const all=[];let pageToken;do{const r=await api('GET',`files/${encodeURIComponent(id)}/permissions`,{fields:'nextPageToken,permissions(type,role)',pageSize:100,supportsAllDrives:true,...(pageToken?{pageToken}:{})});all.push(...(r.permissions??[]));pageToken=r.nextPageToken;}while(pageToken);return all;},
  async buscar(parent,key,nombre){const all=[];let pageToken;do{const q=`${literal(parent)} in parents and trashed = false and mimeType = '${folderMime}' and (appProperties has { key='horta_key' and value=${literal(key)} } or name = ${literal(nombre)})`;const r=await api('GET','files',{q,fields:`nextPageToken,files(${fields})`,pageSize:100,supportsAllDrives:true,includeItemsFromAllDrives:true,...(pageToken?{pageToken}:{})});all.push(...(r.files??[]));pageToken=r.nextPageToken;}while(pageToken);return all;},
  crear:(parent,key,nombre)=>api('POST','files',{fields,supportsAllDrives:true},{name:nombre,mimeType:folderMime,parents:[parent],appProperties:{horta_key:key}}),
  mover:(id,parent,destino,nombre)=>api('PATCH',`files/${encodeURIComponent(id)}`,{fields,supportsAllDrives:true,...(parent===destino?{}:{addParents:destino,removeParents:parent})},{name:nombre})
 };
}
export async function organizarDrive(plan,opciones,drive){
 if(plan?.modo!=='OPERATIVO'||opciones?.habilitado!==true)throw Error('PLAN_NO_OPERATIVO: la copia nunca puede mover archivos');
 const raiz=opciones.raiz;
 if(!idValido(raiz))throw Error('RAIZ_INVALIDA');
 const r=await drive.get(raiz);
 if(r.trashed||r.mimeType!==folderMime)throw Error('RAIZ_NO_DISPONIBLE');
 const privada=async id=>{if((await drive.permisos(id)).some(p=>p.type==='anyone'||p.type==='domain'))throw Error('ACCESO_AMPLIO: revisar permisos antes de ordenar');};
 await privada(raiz);
 const cache=new Map(), resultados=[];
 const carpeta=async(parent,d)=>{
  if(!d||!/^([a-z]+):[A-Za-z0-9_-]+$/.test(d.clave)||typeof d.nombre!=='string'||!d.nombre.trim()||d.nombre.length>180)throw Error('CARPETA_INVALIDA');
  const k=`${parent}:${d.clave}`;if(cache.has(k))return cache.get(k);
  const lista=await drive.buscar(parent,d.clave,d.nombre);
  if(lista.length>1||lista.some(x=>x.appProperties?.horta_key!==d.clave))throw Error('CARPETA_AMBIGUA: no se adopta una carpeta existente solo por nombre');
  const f=lista[0]??await drive.crear(parent,d.clave,d.nombre);
  if(!idValido(f.id)||f.trashed||f.mimeType!==folderMime||f.parents?.length!==1||f.parents[0]!==parent||f.driveId!==r.driveId||f.appProperties?.horta_key!==d.clave)throw Error('CARPETA_NO_VERIFICADA');
  await privada(f.id);cache.set(k,f.id);return f.id;
 };
 const dentro=async(id)=>{let p=id;const vistos=new Set();for(let i=0;i<6;i++){if(p===raiz)return true;if(!idValido(p)||vistos.has(p))return false;vistos.add(p);const x=await drive.get(p);if(x.mimeType!==folderMime||x.trashed||x.parents?.length!==1||x.driveId!==r.driveId||!x.appProperties?.horta_key)return false;p=x.parents[0];}return false;};
 for(const w of plan.carpetas??[])await carpeta(raiz,w);
 const counts=new Map();for(const a of plan.archivos??[])counts.set(a.archivoId,(counts.get(a.archivoId)??0)+1);
 for(const a of plan.archivos??[]){
  try{
   if(!idValido(a.archivoId)||counts.get(a.archivoId)!==1||!Array.isArray(a.carpetas)||a.carpetas.length!==4||!/^\d{4}-\d{2}-\d{2}_/.test(a.nombreBase)||/[\u0000-\u001f/\\]/.test(a.nombreBase))throw Error('ARCHIVO_PLAN_INVALIDO');
   const anterior=await drive.get(a.archivoId);
   if(anterior.trashed||anterior.parents?.length!==1||anterior.driveId!==r.driveId||!anterior.md5Checksum)throw Error('ARCHIVO_NO_VERIFICADO');
   if(!await dentro(anterior.parents[0]))throw Error('ORIGEN_FUERA_DE_RAIZ');
   await privada(a.archivoId);
   const ext=({'image/jpeg':'jpg','image/png':'png','application/pdf':'pdf'})[anterior.mimeType];if(!ext)throw Error('FORMATO_NO_ADMITIDO');
   let destino=raiz;for(const d of a.carpetas)destino=await carpeta(destino,d);
   const nombre=a.nombreBase+'.'+ext;
   if(anterior.parents[0]===destino&&anterior.name===nombre){resultados.push({id:a.comprobanteId,resultado:'SIN_CAMBIOS',archivoId:a.archivoId});continue;}
   await drive.mover(a.archivoId,anterior.parents[0],destino,nombre);
   const actual=await drive.get(a.archivoId);
   if(actual.id!==anterior.id||actual.md5Checksum!==anterior.md5Checksum||actual.parents?.length!==1||actual.parents[0]!==destino||actual.name!==nombre)throw Error('MOVIMIENTO_POR_VERIFICAR');
   resultados.push({id:a.comprobanteId,resultado:'ORGANIZADO',archivoId:actual.id,parentAnterior:anterior.parents[0],nombreAnterior:anterior.name,parentNuevo:destino,nombreNuevo:nombre});
  }catch(e){resultados.push({id:a.comprobanteId,resultado:'POR_REVISAR',error:String(e.message).slice(0,200)});}
 }
 return resultados;
}
