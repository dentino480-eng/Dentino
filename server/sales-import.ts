import ExcelJS from 'exceljs';
import {createHash} from 'node:crypto';
import {rows,exec,transaction,pool,type DB} from './db.js';
import {fail} from './resources.js';
import {calcularResumenCaja,validDate} from './cash-summary.js';
import {normalizeMethod,sortMethods,type PaymentMethod} from '../shared/payment-methods.js';
// Importación de ventas desde el Excel «Informe de ventas diario» (hoja «Datos de ventas»).
// Las filas pasan a ser cobros (ingresos) del sistema; desde ahí el sistema es la fuente de verdad.
// Siempre en dos pasos: vista previa (no escribe nada) y confirmación (una sola transacción).
// Cada fila tiene una clave estable (XLS-…): importar dos veces el mismo archivo no duplica cobros.

export type Ajustes={excluir?:number[];fechas?:Record<string,string>;metodos?:Record<string,string>;desde?:string;hasta?:string};
export type FilaIgnorada={fila:number;texto:string};
export type FilaVenta={
 fila:number;fecha:string|null;fecha_excel:string|null;hora:string|null;metodo:PaymentMethod|null;metodo_excel:string;
 paciente:string;monto:number|null;notas:string[];avisos:string[];errores:string[];
 /** Fecha mencionada en una nota (p. ej. «DEL VIERNES 16/10»). */
 fecha_nota:string|null;
 /** La fecha final no es la del Excel (por conciliación con su subtotal o por ajuste manual). */
 movida:boolean;clave:string;
 estado:'nueva'|'importada'|'error'|'excluida'|'fuera de rango';
 paciente_existente:{id_paciente:number;nombre:string}|null;
};
export type DiaVenta={fecha:string;filas:number;subtotales:Record<string,number>;subtotales_excel:Record<string,number>|null;coincide:boolean|null;cobros_sistema:number;total:number};
export type VistaPrevia={hoja:string;filas:FilaVenta[];dias:DiaVenta[];ignoradas:FilaIgnorada[];resumen:{filas:number;nuevas:number;importadas:number;con_error:number;excluidas:number;fuera_de_rango:number;total_nuevas:number;pacientes_nuevos:number;metodos:string[]}};

const CANONICAL:Record<string,PaymentMethod>={YAPE:'Yape',EFECTIVO:'Efectivo',TARJETA:'Tarjeta',TRANSFERENCIA:'Transferencia',PLIN:'Plin'};
const cents=(n:number)=>Math.round(n*100);
const soles=(n:number)=>n/100;
const header=(v:unknown)=>normalizeMethod(v);// mayúsculas, sin tildes ni espacios sobrantes
const cleanName=(v:unknown)=>String(v??'').replace(/\s+/g,' ').trim();
const nameKey=(v:string)=>v.normalize('NFD').replace(/[̀-ͯ]/g,'').toUpperCase();
const dmy=(iso:string)=>iso.split('-').reverse().join('/');

function plain(cell:ExcelJS.CellValue):unknown{
 if(cell===null||cell===undefined)return null;
 if(cell instanceof Date)return cell;
 if(typeof cell==='object'){
  const o=cell as any;
  if('result' in o)return plain(o.result);
  if('richText' in o)return (o.richText as {text:string}[]).map(t=>t.text).join('');
  if('text' in o)return o.text;
  if('error' in o)return null;
 }
 return cell;
}
const text=(v:unknown)=>v===null||v===undefined?'':v instanceof Date?v.toISOString():String(v).trim();
function toIsoDate(v:unknown):string|null{
 if(v instanceof Date&&!Number.isNaN(v.getTime()))return v.toISOString().slice(0,10);
 if(typeof v==='number'&&v>20000&&v<80000){const d=new Date(Date.UTC(1899,11,30)+Math.round(v)*86400000);return d.toISOString().slice(0,10);}// número de serie de Excel
 const s=text(v);let m=/^(\d{4})-(\d{2})-(\d{2})/.exec(s);if(m&&validDate(m[0]))return m[0];
 m=/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/.exec(s);if(m){const y=m[3].length===2?'20'+m[3]:m[3];const iso=`${y}-${m[2].padStart(2,'0')}-${m[1].padStart(2,'0')}`;return validDate(iso)?iso:null;}
 return null;
}
function toTime(v:unknown):string|null{
 if(v instanceof Date&&!Number.isNaN(v.getTime()))return v.toISOString().slice(11,16);
 if(typeof v==='number'&&v>=0&&v<1){const minutes=Math.round(v*1440);return `${String(Math.floor(minutes/60)%24).padStart(2,'0')}:${String(minutes%60).padStart(2,'0')}`;}
 const m=/^(\d{1,2}):(\d{2})/.exec(text(v));return m&&Number(m[1])<24&&Number(m[2])<60?`${m[1].padStart(2,'0')}:${m[2]}`:null;
}
/** Medio de pago del Excel → método del sistema. Tolera un error de tipeo («TARJERA» → Tarjeta). */
function matchMethod(raw:string):{metodo:PaymentMethod|null;aproximado:boolean}{
 const key=normalizeMethod(raw);if(CANONICAL[key])return {metodo:CANONICAL[key],aproximado:false};
 const distance=(a:string,b:string)=>{const d=Array.from({length:a.length+1},(_,i)=>[i,...Array(b.length).fill(0)]);for(let j=1;j<=b.length;j++)d[0][j]=j;for(let i=1;i<=a.length;i++)for(let j=1;j<=b.length;j++)d[i][j]=Math.min(d[i-1][j]+1,d[i][j-1]+1,d[i-1][j-1]+(a[i-1]===b[j-1]?0:1));return d[a.length][b.length];};
 const close=Object.keys(CANONICAL).filter(k=>key.length>=4&&distance(key,k)<=1);
 return close.length===1?{metodo:CANONICAL[close[0]],aproximado:true}:{metodo:null,aproximado:false};
}
/** 20, "20", "s/20.00", "S/. 1,030.50" → número; texto sin importe → null. */
export function parseAmount(v:unknown):number|null{
 if(typeof v==='number')return Number.isFinite(v)?v:null;
 let s=text(v).toUpperCase().replace(/S\s*\/\s*\.?/g,'').replace(/\s/g,'');
 if(!s)return null;
 if(/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(s))s=s.replace(/,/g,'');else if(/^\d+,\d{1,2}$/.test(s))s=s.replace(',','.');
 return /^\d+(\.\d+)?$/.test(s)?Number(s):null;
}
/** Primera fecha dd/mm(/aa) de una nota, con el año de la fila. */
function dateInNote(note:string,rowDate:string):string|null{
 for(const m of note.matchAll(/(?<!\d)(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?(?!\d)/g)){
  const year=m[3]?(m[3].length===2?'20'+m[3]:m[3]):rowDate.slice(0,4);
  const iso=`${year}-${m[2].padStart(2,'0')}-${m[1].padStart(2,'0')}`;
  if(validDate(iso))return iso;
 }
 return null;
}

/** Lee el archivo y arma las filas con sus avisos (sin consultar la base). */
export async function leerExcelVentas(buffer:Buffer):Promise<{hoja:string;filas:FilaVenta[];subtotalesExcel:Map<string,Record<string,number>>;ignoradas:FilaIgnorada[]}>{
 const wb=new ExcelJS.Workbook();
 try{await wb.xlsx.load(buffer as any);}catch{fail(400,'No se pudo leer el archivo. Debe ser un Excel .xlsx.');}
 const ws=wb.getWorksheet('Datos de ventas')??wb.worksheets.find(w=>w.state!=='hidden')??fail(400,'El archivo no tiene hojas');
 // Cabecera: la primera fila con FECHA y MEDIO DE PAGO.
 let headerRow=0;const columns=new Map<string,number>();
 ws.eachRow((row,n)=>{if(headerRow)return;const found=new Map<string,number>();row.eachCell((c,col)=>{const h=header(plain(c.value));if(h!=='SIN MÉTODO'&&!found.has(h))found.set(h,col);});if(found.has('FECHA')&&found.has('MEDIO DE PAGO')){headerRow=n;for(const [k,v] of found)columns.set(k,v);}});
 if(!headerRow)fail(400,'No se encontró la cabecera (FECHA, MEDIO DE PAGO, PACIENTE, MONTO, TOTAL) en la hoja «'+ws.name+'».');
 for(const required of ['PACIENTE'])if(!columns.has(required))fail(400,`Falta la columna ${required}`);
 if(!columns.has('TOTAL')&&!columns.has('MONTO'))fail(400,'Falta la columna MONTO o TOTAL');
 const core=new Set(['FECHA','HORA','MEDIO DE PAGO','PACIENTE','MONTO','TOTAL']);
 // Columnas de subtotal («TOTAL YAPE», «TOTAL EN EFECTIVO», «TOTAL TARJETA»…) y columnas de notas (el resto).
 const subtotalCols=new Map<number,string>(),noteCols:number[]=[];
 for(const [h,col] of columns){if(core.has(h))continue;const m=/^TOTAL (?:EN )?([A-Z ]+)$/.exec(h);const key=m?normalizeMethod(m[1]):'';if(m&&CANONICAL[key])subtotalCols.set(col,key);else noteCols.push(col);}
 const filas:FilaVenta[]=[],subtotalesExcel=new Map<string,Record<string,number>>(),ignoradas:FilaIgnorada[]=[];
 let lastDate:string|null=null;
 const get=(row:ExcelJS.Row,name:string)=>columns.has(name)?plain(row.getCell(columns.get(name)!).value):null;
 ws.eachRow({includeEmpty:false},(row,n)=>{
  if(n<=headerRow)return;
  const rawDate=get(row,'FECHA'),rawMethod=text(get(row,'MEDIO DE PAGO')),patient=cleanName(get(row,'PACIENTE'));
  const rawTotal=get(row,'TOTAL'),rawAmount=get(row,'MONTO');
  const notes:string[]=[];const subtotals:Record<string,number>={};
  for(const col of noteCols){const t=text(plain(row.getCell(col).value));if(t&&parseAmount(t)===null)notes.push(t);}
  for(const [col,key] of subtotalCols){const v=plain(row.getCell(col).value);const amount=parseAmount(v);if(amount!==null)subtotals[key]=amount;else if(text(v))notes.push(text(v));}
  const fecha=toIsoDate(rawDate);
  const coreEmpty=!text(rawDate)&&!rawMethod&&!patient&&!text(rawAmount)&&!text(rawTotal);
  // Fila de subtotales: solo números en las columnas TOTAL YAPE / TOTAL EN EFECTIVO… y nada en las columnas principales.
  if(coreEmpty&&Object.keys(subtotals).length&&lastDate){subtotalesExcel.set(lastDate,{...subtotalesExcel.get(lastDate),...subtotals});return;}
  // Filas sin cobro: plantilla con solo la fecha, etiquetas («LUNES») o notas sueltas («CAJA CHICA 33.70»).
  if(!rawMethod&&!patient&&parseAmount(rawTotal)===null&&parseAmount(rawAmount)===null){
   const values:string[]=[];row.eachCell(c=>{const v=plain(c.value);if(v!==null&&!(v instanceof Date)&&text(v))values.push(text(v));});
   if(values.length)ignoradas.push({fila:n,texto:values.join(' · ').slice(0,200)});
   return;
  }
  if(fecha)lastDate=fecha;
  const errores:string[]=[],avisos:string[]=[];
  if(!fecha)errores.push(text(rawDate)?`Fecha no reconocida: «${text(rawDate)}»`:'Sin fecha');
  const {metodo,aproximado}=matchMethod(rawMethod);
  if(!metodo)errores.push(rawMethod?`Medio de pago no reconocido: «${rawMethod}»`:'Sin medio de pago');
  else if(aproximado)avisos.push(`Medio de pago «${rawMethod}» interpretado como ${metodo}`);
  const total=parseAmount(rawTotal),amount=parseAmount(rawAmount);
  const monto=total??amount;
  if(monto===null||monto<=0)errores.push('Sin monto válido');
  else if(cents(monto)!==cents(Math.round(monto*100)/100))errores.push('El monto tiene más de dos decimales');
  if(total!==null&&amount!==null&&cents(total)!==cents(amount))avisos.push(`MONTO (${amount}) y TOTAL (${total}) no coinciden: se usa TOTAL`);
  if(amount===null&&text(rawAmount)&&total!==null)avisos.push(`MONTO escrito como texto («${text(rawAmount)}»): se usa TOTAL`);
  if(!patient)avisos.push('Sin nombre de paciente: se guarda sin paciente');
  const fecha_nota=fecha?notes.map(t=>dateInNote(t,fecha)).find(d=>d&&d!==fecha)??null:null;
  filas.push({fila:n,fecha,fecha_excel:fecha,hora:toTime(get(row,'HORA')),metodo,metodo_excel:rawMethod,paciente:patient,monto:monto!==null&&monto>0?Math.round(monto*100)/100:null,notas:notes,avisos,errores,fecha_nota,movida:false,clave:'',estado:errores.length?'error':'nueva',paciente_existente:null});
 });
 // Clave estable por fila: fecha y datos originales + número de aparición (dos cobros idénticos el mismo día son dos filas).
 const seen=new Map<string,number>();
 for(const f of filas){const base=[f.fecha_excel,f.metodo,nameKey(f.paciente),f.monto===null?'':cents(f.monto)].join('|');const k=(seen.get(base)||0)+1;seen.set(base,k);f.clave='XLS-'+createHash('sha256').update(base+'|'+k).digest('hex').slice(0,40);}
 return {hoja:ws.name,filas,subtotalesExcel,ignoradas};
}

const sumBy=(list:FilaVenta[],fecha:string,metodo:string)=>list.filter(f=>f.fecha===fecha&&normalizeMethod(f.metodo)===metodo).reduce((s,f)=>s+cents(f.monto!),0);

/**
 * Concilia con los subtotales del propio Excel: si un día suma más que su subtotal y la diferencia es exactamente
 * la de filas cuya nota menciona otra fecha, esas filas pasan a la fecha de la nota (caso «DEL VIERNES 16/10»).
 */
function conciliar(filas:FilaVenta[],subtotalesExcel:Map<string,Record<string,number>>){
 const valid=filas.filter(f=>f.estado!=='error');
 for(const [fecha,subtotales] of subtotalesExcel)for(const [metodo,excel] of Object.entries(subtotales)){
  const diff=sumBy(valid,fecha,metodo)-cents(excel);if(diff<=0)continue;
  const candidates=valid.filter(f=>f.fecha===fecha&&normalizeMethod(f.metodo)===metodo&&f.fecha_nota);
  if(candidates.length&&candidates.reduce((s,f)=>s+cents(f.monto!),0)===diff)
   for(const f of candidates){f.fecha=f.fecha_nota;f.movida=true;f.avisos.push(`Se registra el ${dmy(f.fecha!)} según la nota; el subtotal del Excel del ${dmy(fecha)} no lo incluye`);}
 }
 for(const f of valid)if(f.fecha_nota&&!f.movida)f.avisos.push(subtotalesExcel.has(f.fecha!)?`La nota menciona el ${dmy(f.fecha_nota)}; se mantiene el ${dmy(f.fecha!)} porque así cuadra el subtotal del Excel`:`La nota menciona el ${dmy(f.fecha_nota)}; el Excel no tiene subtotal del ${dmy(f.fecha!)} para confirmarlo: cambia la fecha si el cobro corresponde a otro día`);
}

async function findPatient(name:string,db:DB){
 if(!name)return null;
 const [first,...rest]=name.split(' ');
 const found=await rows("SELECT id_paciente,CONCAT(nombre,' ',apellido) nombre FROM pacientes WHERE lower(TRIM(CONCAT(nombre,' ',apellido)))=lower(?) OR (lower(nombre)=lower(?) AND lower(apellido)=lower(?)) OR (?='' AND lower(nombre)=lower(?) AND TRIM(apellido) IN ('','-','.')) ORDER BY archivado,id_paciente LIMIT 2",[name,first,rest.join(' '),rest.join(' '),first],db);
 return found[0]?{id_paciente:found[0].id_paciente as number,nombre:String(found[0].nombre).trim(),ambiguo:found.length>1}:null;
}

/** Vista previa: no escribe nada. Aplica los ajustes manuales (excluir filas, cambiar fechas, rango). */
export async function vistaPreviaVentas(buffer:Buffer,ajustes:Ajustes={},db:DB=pool):Promise<VistaPrevia>{
 const {hoja,filas,subtotalesExcel,ignoradas}=await leerExcelVentas(buffer);
 if(!filas.length)fail(400,'La hoja no tiene filas de ventas');
 // Corrección manual del medio de pago (resuelve filas con error de medio de pago). Va antes de conciliar.
 for(const [row,method] of Object.entries(ajustes.metodos||{})){
  const f=filas.find(x=>x.fila===Number(row));if(!f)continue;
  if(!(Object.values(CANONICAL) as string[]).includes(method))fail(400,`Medio de pago inválido para la fila ${row}`);
  if(method!==f.metodo){f.metodo=method as PaymentMethod;f.errores=f.errores.filter(e=>!e.startsWith('Medio de pago')&&e!=='Sin medio de pago');f.avisos=f.avisos.filter(a=>!a.startsWith('Medio de pago'));f.avisos.push(`Medio de pago corregido a ${method}`);if(!f.errores.length)f.estado='nueva';}
 }
 conciliar(filas,subtotalesExcel);
 const excluded=new Set((ajustes.excluir||[]).map(Number));
 for(const [row,date] of Object.entries(ajustes.fechas||{})){
  const f=filas.find(x=>x.fila===Number(row));if(!f||f.estado==='error')continue;
  if(!validDate(date))fail(400,`Fecha inválida para la fila ${row}`);
  if(date!==f.fecha){f.fecha=date;f.movida=date!==f.fecha_excel;f.avisos.push(`Fecha ajustada manualmente al ${dmy(date)}`);}
 }
 if(ajustes.desde&&!validDate(ajustes.desde)||ajustes.hasta&&!validDate(ajustes.hasta))fail(400,'Rango de fechas inválido');
 const existing=new Set((await rows('SELECT clave_pago FROM caja_movimientos WHERE clave_pago IN (?)',[filas.map(f=>f.clave)],db)).map(r=>r.clave_pago));
 const patients=new Map<string,Awaited<ReturnType<typeof findPatient>>>();
 for(const f of filas){
  if(f.estado!=='error'&&existing.has(f.clave))f.estado='importada';
  else if(excluded.has(f.fila))f.estado='excluida';// también una fila con error que se decide no importar
  else if(f.estado!=='error'&&(ajustes.desde&&f.fecha!<ajustes.desde||ajustes.hasta&&f.fecha!>ajustes.hasta))f.estado='fuera de rango';
  const key=nameKey(f.paciente);
  if(f.paciente&&!patients.has(key))patients.set(key,await findPatient(f.paciente,db));
  const p=patients.get(key);if(p){f.paciente_existente={id_paciente:p.id_paciente,nombre:p.nombre};if(p.ambiguo)f.avisos.push('Hay más de un paciente con ese nombre: se usa el más antiguo');}
 }
 const nuevas=filas.filter(f=>f.estado==='nueva');
 const days=[...new Set(filas.filter(f=>f.estado!=='error').map(f=>f.fecha!))].sort();
 const systemCounts=new Map<string,number>();
 if(days.length)for(const r of await rows("SELECT DATE_FORMAT(fecha_movimiento,'%Y-%m-%d') d,COUNT(*) n FROM caja_movimientos WHERE tipo_movimiento='Ingreso' AND anulado=0 AND (clave_pago IS NULL OR clave_pago NOT LIKE 'XLS-%') AND fecha_movimiento>=? AND fecha_movimiento<DATE_ADD(?,INTERVAL 1 DAY) GROUP BY d",[days[0],days.at(-1)],db))systemCounts.set(r.d,Number(r.n));
 const counted=filas.filter(f=>f.estado==='nueva'||f.estado==='importada');
 const dias:DiaVenta[]=days.map(fecha=>{
  const del=counted.filter(f=>f.fecha===fecha);
  const subtotales=Object.fromEntries(sortMethods(del.map(f=>normalizeMethod(f.metodo))).map(k=>[k,soles(sumBy(del,fecha,k))]));
  const excel=subtotalesExcel.get(fecha)??null;
  const coincide=excel?Object.entries(excel).every(([k,v])=>cents(subtotales[k]??0)===cents(v)):null;
  return {fecha,filas:del.length,subtotales,subtotales_excel:excel,coincide,cobros_sistema:systemCounts.get(fecha)||0,total:soles(del.reduce((s,f)=>s+cents(f.monto!),0))};
 }).filter(d=>d.filas>0||filas.some(f=>f.fecha===d.fecha&&f.estado!=='fuera de rango'));
 for(const d of dias)if(d.cobros_sistema)for(const f of nuevas.filter(x=>x.fecha===d.fecha))if(!f.avisos.some(a=>a.startsWith('Ese día')))f.avisos.push(`Ese día ya tiene ${d.cobros_sistema} cobro(s) registrados en el sistema: revisa que no estén repetidos`);
 const newPatients=new Set(nuevas.filter(f=>f.paciente&&!f.paciente_existente).map(f=>nameKey(f.paciente)));
 return {hoja,filas,dias,ignoradas,resumen:{filas:filas.length,nuevas:nuevas.length,importadas:filas.filter(f=>f.estado==='importada').length,con_error:filas.filter(f=>f.estado==='error').length,excluidas:filas.filter(f=>f.estado==='excluida').length,fuera_de_rango:filas.filter(f=>f.estado==='fuera de rango').length,total_nuevas:soles(nuevas.reduce((s,f)=>s+cents(f.monto!),0)),pacientes_nuevos:newPatients.size,metodos:sortMethods(nuevas.map(f=>normalizeMethod(f.metodo)))}};
}

const titleCase=(s:string)=>s.toLocaleLowerCase('es').replace(/(^|[\s(\-])(\p{L})/gu,(_,a,b)=>a+b.toLocaleUpperCase('es'));

/**
 * Importa las filas nuevas en una sola transacción: una caja cerrada por día importado, un cobro por fila y,
 * si el paciente no existe, una ficha con el nombre y datos provisionales (DNI SIN-DNI-#####) para completar luego.
 */
export async function importarVentas(buffer:Buffer,ajustes:Ajustes,actor:{id_usuario:number;ip?:string|null}){
 return transaction(async db=>{
  // Mismo bloqueo que los cobros: serializa con la caja y con otra importación simultánea.
  await rows("SELECT id_usuario FROM usuarios WHERE rol='Administrador' ORDER BY id_usuario LIMIT 1 FOR UPDATE",[],db);
  const preview=await vistaPreviaVentas(buffer,ajustes,db);
  const nuevas=preview.filas.filter(f=>f.estado==='nueva');
  if(!nuevas.length)return {importadas:0,pacientes_creados:0,cajas:0,omitidas:preview.filas.length,resumen:preview.resumen};
  const cajas=new Map<string,number>(),patients=new Map<string,number|null>();let created=0;
  await rows("SELECT pg_advisory_xact_lock(hashtext('dentino_sin_dni'))",[],db);// evita números SIN-DNI repetidos entre importaciones simultáneas
  let nextDni=Number((await rows("SELECT COALESCE(MAX(CAST(SUBSTRING(dni,9) AS UNSIGNED)),0) n FROM pacientes WHERE dni LIKE 'SIN-DNI-%'",[],db))[0].n)+1;
  for(const f of nuevas){
   const day=f.fecha!;
   if(!cajas.has(day)){
    const prior=(await rows("SELECT c.id_cierre FROM caja_cierres c JOIN caja_movimientos m ON m.id_cierre=c.id_cierre WHERE m.clave_pago LIKE 'XLS-%' AND c.fecha_apertura>=? AND c.fecha_apertura<DATE_ADD(?,INTERVAL 1 DAY) ORDER BY c.id_cierre LIMIT 1 FOR UPDATE",[day,day],db))[0];
    cajas.set(day,prior?prior.id_cierre:(await exec("INSERT INTO caja_cierres(id_usuario_caja,fecha_apertura,fecha_cierre,monto_apertura,estado,cierre_automatico) VALUES (?,?,?,0,'Cerrada',0)",[actor.id_usuario,day+' 00:00:00',day+' 23:59:59'],db)).insertId);
   }
   let patient:number|null=null;
   if(f.paciente){
    const key=nameKey(f.paciente);
    if(!patients.has(key)){
     const found=await findPatient(f.paciente,db);
     if(found)patients.set(key,found.id_paciente);
     else{
      const [first,...rest]=titleCase(f.paciente).split(' ');
      const r=await exec("INSERT INTO pacientes(nombre,apellido,dni,fecha_nacimiento,sexo,telefono,direccion) VALUES (?,?,?,'1900-01-01','Otro','0','Por completar (importado de Excel)')",[first.slice(0,100),rest.join(' ').slice(0,100),'SIN-DNI-'+String(nextDni++).padStart(5,'0')],db);
      patients.set(key,r.insertId);created++;
     }
    }
    patient=patients.get(key)??null;
   }
   const detail=[`Venta importada de Excel (fila ${f.fila})`,f.movida?`fecha en el Excel: ${dmy(f.fecha_excel!)}`:'',!f.paciente?'sin paciente':'',...f.notas].filter(Boolean).join(' · ');
   await exec("INSERT INTO caja_movimientos(id_cierre,tipo_movimiento,monto,descuento,metodo_pago,descripcion,fecha_movimiento,id_paciente,id_usuario_pago,clave_pago) VALUES (?,'Ingreso',?,0,?,?,?,?,?,?)",[cajas.get(day),f.monto,f.metodo,detail.slice(0,5000),`${day} ${f.hora??'12:00'}:00`,patient,actor.id_usuario,f.clave],db);
  }
  // Saldo de cierre de cada caja tocada, con el servicio único de caja.
  for(const id of new Set(cajas.values()))await exec('UPDATE caja_cierres SET monto_cierre_calculado=? WHERE id_cierre=?',[(await calcularResumenCaja({id_cierre:id},db)).saldo,id],db);
  await exec('INSERT INTO dentino_audit(usuario,modulo,registro,accion,ip,detalle) VALUES (?,?,?,?,?,?)',[actor.id_usuario,'importacion_ventas',nuevas.length,'importar',actor.ip?String(actor.ip).slice(0,64):null,`${nuevas.length} cobros, S/ ${preview.resumen.total_nuevas.toFixed(2)}, ${created} pacientes nuevos, ${preview.dias[0]?.fecha}..${preview.dias.at(-1)?.fecha}`.slice(0,255)],db);
  return {importadas:nuevas.length,pacientes_creados:created,cajas:new Set(cajas.values()).size,omitidas:preview.filas.length-nuevas.length,resumen:preview.resumen};
 });
}
