import {Router} from 'express';
import {randomUUID} from 'node:crypto';
import {rows,exec,transaction,pool,type DB} from './db.js';
import {fail,positiveId} from './resources.js';
import {closeExpiredCashes} from './automatic-cash.js';
import {CASH_HOURS} from '../shared/cash-core.js';
import {calcularResumenCaja,validDate} from './cash-summary.js';
import {emitirComprobante} from './receipts.js';
import {loadSettings} from './settings.js';
import {isPaymentMethod} from '../shared/payment-methods.js';
export const STAFF_CATEGORY='Pago al personal';
export const STAFF_RECEIPT={tipo:'Recibo de pago',serie:'PER'} as const;
// Pagos al personal: cada pago es un egreso de la caja abierta con su recibo numerado (serie PER).
// La anulación no borra nada: marca el pago y su egreso como anulados; el recibo conserva su número.

export const CONCEPTOS=['Sueldo','Adelanto','Bono','Comisión','Otro'] as const;
export type Actor={id_usuario:number;ip?:string|null};
export type NuevoPagoPersonal={id_empleado:unknown;concepto:unknown;monto:unknown;metodo_pago:unknown;observaciones?:unknown;clave?:unknown};
const cents=(value:unknown)=>Math.round(Number(value)*100);
const soles=(value:number)=>value/100;
const money=(value:number)=>'S/ '+value.toFixed(2);
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function auditar(db:DB,actor:Actor,registro:number,accion:string,detalle?:string){
 await exec('INSERT INTO dentino_audit(usuario,modulo,registro,accion,ip,detalle) VALUES (?,?,?,?,?,?)',[actor.id_usuario,'pagos_personal',registro,accion,actor.ip?String(actor.ip).slice(0,64):null,detalle?detalle.slice(0,255):null],db);
}

/** Valida y normaliza los datos de un pago (no consulta la base de datos). */
export function validarPago(input:NuevoPagoPersonal){
 const id_empleado=positiveId(input.id_empleado);
 if(!CONCEPTOS.includes(input.concepto as any))fail(400,'Elige un concepto válido: '+CONCEPTOS.join(', '));
 const raw=Number(input.monto),amount=cents(raw);
 if(input.monto===null||input.monto===''||!Number.isFinite(raw)||raw<=0||raw>99999999.99||Math.abs(raw*100-amount)>0.000001)fail(400,'El monto debe ser mayor que cero y tener hasta dos decimales');
 if(!isPaymentMethod(input.metodo_pago))fail(400,'Método de pago inválido');
 const notes=input.observaciones===undefined||input.observaciones===null?'':input.observaciones;
 if(typeof notes!=='string'||notes.length>2000)fail(400,'Las observaciones no pueden superar 2000 caracteres');
 if(input.clave!==undefined&&input.clave!==null&&(typeof input.clave!=='string'||!uuid.test(input.clave)))fail(400,'Identificador de operación inválido. Recarga la página.');
 return {id_empleado,concepto:input.concepto as typeof CONCEPTOS[number],cents:amount,metodo_pago:input.metodo_pago as string,observaciones:(notes as string).trim()||null,clave:'PERSONAL-'+(typeof input.clave==='string'?input.clave.toLowerCase():randomUUID())};
}

/**
 * Registra un pago al personal en una sola transacción: egreso en la caja abierta, fila en pagos_personal
 * y recibo con el siguiente correlativo de la serie PER. Con la misma clave, un reintento no duplica el pago.
 */
export async function registrarPagoPersonal(input:NuevoPagoPersonal,actor:Actor){
 const data=validarPago(input);
 return transaction(async db=>{
  // Mismo orden de bloqueo que los cobros (automaticCash): serializa los movimientos de caja.
  await rows("SELECT id_usuario FROM usuarios WHERE rol='Administrador' ORDER BY id_usuario LIMIT 1 FOR UPDATE",[],db);
  await closeExpiredCashes(db,false);
  const previous=(await rows('SELECT m.id_movimiento,p.id_pago_personal,p.id_empleado,p.concepto,p.monto,p.metodo_pago FROM caja_movimientos m LEFT JOIN pagos_personal p ON p.id_movimiento=m.id_movimiento WHERE m.clave_pago=? FOR UPDATE OF m',[data.clave],db))[0];
  if(previous){
   if(!previous.id_pago_personal||previous.id_empleado!==data.id_empleado||previous.concepto!==data.concepto||cents(previous.monto)!==data.cents||previous.metodo_pago!==data.metodo_pago)fail(409,'La operación ya se utilizó para un pago diferente');
   return {id_pago_personal:previous.id_pago_personal as number,repetido:true};
  }
  const caja=(await rows("SELECT id_cierre FROM caja_cierres WHERE estado='Abierta' ORDER BY id_cierre DESC LIMIT 1 FOR UPDATE",[],db))[0];
  if(!caja)fail(409,'No hay una caja abierta. Registra o abre la caja del día antes de pagar al personal.');
  const employee=(await rows('SELECT id_usuario,nombre,apellido,estado FROM usuarios WHERE id_usuario=? FOR SHARE',[data.id_empleado],db))[0]||fail(404,'Empleado no encontrado');
  if(employee.estado!=='Activo')fail(409,'El empleado no está activo');
  const category=(await rows("SELECT id_categoria FROM categorias_movimientos WHERE nombre_categoria=? AND tipo_movimiento='Egreso' ORDER BY id_categoria LIMIT 1",[STAFF_CATEGORY],db))[0]||fail(500,`Falta la categoría de egreso «${STAFF_CATEGORY}». Ejecuta las migraciones.`);
  if(data.metodo_pago==='Efectivo'){
   const resumen=await calcularResumenCaja({id_cierre:caja.id_cierre},db,{bloquear:true});
   if(data.cents>cents(resumen.efectivo_disponible))fail(409,`El pago en efectivo (${money(soles(data.cents))}) supera el efectivo disponible en caja (${money(resumen.efectivo_disponible)}).`);
  }
  const name=`${employee.nombre} ${employee.apellido}`.trim();
  const movement=await exec('INSERT INTO caja_movimientos(id_cierre,tipo_movimiento,id_categoria_mov,monto,descuento,metodo_pago,descripcion,id_usuario_pago,clave_pago) VALUES (?,"Egreso",?,?,0,?,?,?,?)',[caja.id_cierre,category.id_categoria,soles(data.cents),data.metodo_pago,`Pago al personal: ${data.concepto} - ${name}`,actor.id_usuario,data.clave],db);
  const stamp=(await rows('SELECT fecha_movimiento FROM caja_movimientos WHERE id_movimiento=?',[movement.insertId],db))[0].fecha_movimiento;
  const payment=await exec('INSERT INTO pagos_personal(id_empleado,fecha_pago,concepto,monto,metodo_pago,observaciones,id_movimiento) VALUES (?,?,?,?,?,?,?)',[data.id_empleado,stamp,data.concepto,soles(data.cents),data.metodo_pago,data.observaciones,movement.insertId],db);
  const receipt=await emitirComprobante(movement.insertId,STAFF_RECEIPT.tipo,STAFF_RECEIPT.serie,db);
  await auditar(db,actor,payment.insertId,'registrar',`${data.concepto} ${money(soles(data.cents))} · ${STAFF_RECEIPT.serie}-${receipt.correlativo}`);
  return {id_pago_personal:payment.insertId,repetido:false};
 });
}

/** Anula un pago al personal: marca el pago y su egreso; el recibo conserva su número. */
export async function anularPagoPersonal(id:number,motivo:unknown,actor:Actor){
 const reason=typeof motivo==='string'?motivo.trim():'';
 if(reason.length<5||reason.length>500)fail(400,'Indica el motivo de la anulación (entre 5 y 500 caracteres)');
 return transaction(async db=>{
  const payment=(await rows('SELECT * FROM pagos_personal WHERE id_pago_personal=? FOR UPDATE',[id],db))[0]||fail(404,'Pago no encontrado');
  if(payment.anulado)fail(409,'El pago ya fue anulado');
  const movement=(await rows('SELECT id_movimiento,id_cierre,anulado FROM caja_movimientos WHERE id_movimiento=? FOR UPDATE',[payment.id_movimiento],db))[0]||fail(404,'Egreso de caja no encontrado');
  await exec('UPDATE pagos_personal SET anulado=1,motivo_anulacion=?,anulado_por=?,fecha_anulacion=CURRENT_TIMESTAMP WHERE id_pago_personal=?',[reason,actor.id_usuario,id],db);
  await exec('UPDATE caja_movimientos SET anulado=1,motivo_anulacion=?,anulado_por=?,fecha_anulacion=CURRENT_TIMESTAMP WHERE id_movimiento=?',[reason,actor.id_usuario,movement.id_movimiento],db);
  // Igual que en la anulación de cobros: si la caja ya cerró, su saldo calculado se recalcula con el servicio único.
  const cash=(await rows('SELECT estado FROM caja_cierres WHERE id_cierre=? FOR UPDATE',[movement.id_cierre],db))[0];
  if(cash&&cash.estado==='Cerrada')await exec('UPDATE caja_cierres SET monto_cierre_calculado=? WHERE id_cierre=?',[(await calcularResumenCaja({id_cierre:movement.id_cierre},db)).saldo,movement.id_cierre],db);
  await auditar(db,actor,id,'anular',reason);
  return {id_pago_personal:id,anulado:true};
 });
}

const detailSql=`SELECT pp.id_pago_personal,pp.id_empleado,pp.fecha_pago,pp.concepto,pp.monto,pp.metodo_pago,pp.observaciones,pp.id_movimiento,pp.anulado,pp.motivo_anulacion,pp.fecha_anulacion,pp.created_at,
 CONCAT(e.nombre,' ',e.apellido) empleado,e.rol empleado_rol,e.dni empleado_dni,e.estado empleado_estado,
 m.id_cierre,m.descripcion movimiento_descripcion,m.anulado movimiento_anulado,
 c.id_comprobante,c.tipo_comprobante,c.serie,c.correlativo,c.fecha_emision,
 CONCAT(r.nombre,' ',r.apellido) registrado_por,CONCAT(a.nombre,' ',a.apellido) anulado_por
 FROM pagos_personal pp JOIN usuarios e ON e.id_usuario=pp.id_empleado JOIN caja_movimientos m ON m.id_movimiento=pp.id_movimiento
 LEFT JOIN comprobantes c ON c.id_movimiento=pp.id_movimiento LEFT JOIN usuarios r ON r.id_usuario=m.id_usuario_pago LEFT JOIN usuarios a ON a.id_usuario=pp.anulado_por`;
const shape=(r:any)=>({...r,monto:Number(r.monto),anulado:Boolean(r.anulado),estado:r.anulado?'Anulado':'Vigente',comprobante:r.correlativo==null?null:`${r.serie}-${String(r.correlativo).padStart(8,'0')}`});

export async function detallePagoPersonal(id:number,db:DB=pool){
 const row=(await rows(detailSql+' WHERE pp.id_pago_personal=?',[id],db))[0]||fail(404,'Pago no encontrado');
 return shape(row);
}

/** Historial filtrado (por fechas y/o empleado) con totales del período sobre los pagos vigentes. */
export async function listarPagosPersonal({desde,hasta,id_empleado}:{desde?:string;hasta?:string;id_empleado?:number},db:DB=pool){
 const where:string[]=[],params:unknown[]=[];
 if(desde){if(!validDate(desde))fail(400,'Fecha inicial inválida');where.push('pp.fecha_pago>=?');params.push(desde);}
 if(hasta){if(!validDate(hasta))fail(400,'Fecha final inválida');where.push('pp.fecha_pago<DATE_ADD(?,INTERVAL 1 DAY)');params.push(hasta);}
 if(desde&&hasta&&desde>hasta)fail(400,'Rango de fechas inválido');
 if(id_empleado){where.push('pp.id_empleado=?');params.push(id_empleado);}
 const pagos=(await rows(detailSql+(where.length?' WHERE '+where.join(' AND '):'')+' ORDER BY pp.fecha_pago DESC,pp.id_pago_personal DESC LIMIT 1000',params,db)).map(shape);
 const vigentes=pagos.filter(p=>!p.anulado);
 const group=(key:(p:any)=>string)=>{const map:Record<string,number>={};for(const p of vigentes)map[key(p)]=(map[key(p)]||0)+cents(p.monto);return Object.fromEntries(Object.entries(map).map(([k,v])=>[k,soles(v)]));};
 return {pagos,totales:{total:soles(vigentes.reduce((s,p)=>s+cents(p.monto),0)),cantidad:vigentes.length,anulados:pagos.length-vigentes.length,por_concepto:group(p=>p.concepto),por_metodo:group(p=>p.metodo_pago),por_empleado:group(p=>p.empleado)}};
}

export const staffPaymentsRouter=Router();
const actorOf=(req:import('express').Request):Actor=>({id_usuario:req.session.user!.id_usuario,ip:req.ip||null});
staffPaymentsRouter.get('/empleados',async(_req,res)=>{res.json(await rows("SELECT id_usuario,nombre,apellido,rol,estado FROM usuarios ORDER BY estado='Activo' DESC,nombre,apellido"));});
staffPaymentsRouter.get('/caja',async(_req,res)=>{
 const caja=(await rows(`SELECT id_cierre,fecha_apertura FROM caja_cierres WHERE estado='Abierta' AND DATE_ADD(fecha_apertura,INTERVAL ${CASH_HOURS} HOUR)>CURRENT_TIMESTAMP(3) ORDER BY id_cierre DESC LIMIT 1`))[0];
 if(!caja){res.json({caja:null});return;}
 const resumen=await calcularResumenCaja({id_cierre:caja.id_cierre});
 res.json({caja,saldo:resumen.saldo,efectivo_disponible:resumen.efectivo_disponible});
});
staffPaymentsRouter.get('/',async(req,res)=>{
 const one=(v:unknown)=>typeof v==='string'&&v?v:undefined;
 res.json(await listarPagosPersonal({desde:one(req.query.desde),hasta:one(req.query.hasta),id_empleado:one(req.query.empleado)?positiveId(req.query.empleado):undefined}));
});
staffPaymentsRouter.get('/:id',async(req,res)=>{const id=positiveId(req.params.id);res.json({...await detallePagoPersonal(id),empresa:await loadSettings().catch(()=>({}))});});
staffPaymentsRouter.post('/',async(req,res)=>{const result=await registrarPagoPersonal(req.body??{},actorOf(req));res.status(result.repetido?200:201).json({...result,pago:await detallePagoPersonal(result.id_pago_personal)});});
staffPaymentsRouter.post('/:id/anular',async(req,res)=>{const id=positiveId(req.params.id);await anularPagoPersonal(id,req.body?.motivo,actorOf(req));res.json({ok:true,pago:await detallePagoPersonal(id)});});
