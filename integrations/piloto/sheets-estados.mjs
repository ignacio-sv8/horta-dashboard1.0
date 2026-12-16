/** Adaptador propuesto para una pestaña financiera separada. No altera la hoja de gastos existente.
 * El plan de la copia está bloqueado. Un consumidor serial debe leer un plan operativo actualizado.
 */
export const CABECERA=['comprobante_id','estado_financiero','periodo_contable','fecha_aprobacion','version_gasto','estado_reembolso'];
export const PESTANA='Estados_Financieros_HORTA';
export function clienteSheets(token,spreadsheetId,request=fetch){
 if(!token||!/^[A-Za-z0-9_-]{20,}$/.test(spreadsheetId))throw Error('CONFIGURACION_SHEETS_INVALIDA');
 const base=`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values`;
 const api=async(method,rango,body)=>{const url=new URL(`${base}${rango}`);const r=await request(url,{method,headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(20000)});if(!r.ok)throw Error(`SHEETS_HTTP_${r.status}`);return r.json();};
 return {leer:async()=>((await api('GET','/'+encodeURIComponent(`'${PESTANA}'!A:F`))).values??[]),escribir:async cambios=>api('POST',':batchUpdate',{valueInputOption:'RAW',data:cambios.map(x=>({range:`'${PESTANA}'!A${x.fila}:F${x.fila}`,majorDimension:'ROWS',values:[x.valores]}))})};
}
export async function sincronizarEstados(plan,{habilitado=false}={},sheets){
 if(plan?.modo!=='OPERATIVO'||!habilitado)throw Error('PLAN_NO_OPERATIVO');
 const existentes=await sheets.leer();if(JSON.stringify(existentes[0])!==JSON.stringify(CABECERA))throw Error('CABECERA_NO_COINCIDE');
 const mapa=new Map();for(let i=1;i<existentes.length;i++){const id=existentes[i]?.[0];if(typeof id!=='string'||! /^(C|B)-[1-9]\d*$/.test(id)||mapa.has(id))throw Error('IDENTIFICADOR_AMBIGUO_EN_SHEETS');mapa.set(id,i+1);}
 const vistos=new Set(),cambios=[];let fila=existentes.length+1;
 for(const f of plan.filas??[]){if(!/^(C|B)-[1-9]\d*$/.test(f.id)||vistos.has(f.id)||!['PENDIENTE','EN_REVISION','OBSERVADO','APROBADO','RECHAZADO'].includes(f.estadoFinanciero)||!Number.isSafeInteger(f.version)||f.version<0)throw Error('FILA_PLAN_INVALIDA');vistos.add(f.id);const n=mapa.get(f.id)??fila++;const antes=existentes[n-1];if(antes&&Number(antes[4])>f.version)throw Error('PLAN_DESACTUALIZADO');const valores=[f.id,f.estadoFinanciero,f.periodo??'',f.aprobacion??'',String(f.version),f.reembolso??''];if(JSON.stringify(antes??[])!==JSON.stringify(valores))cambios.push({fila:n,valores});}
 if(cambios.length)await sheets.escribir(cambios);return {actualizadas:cambios.length};
}
