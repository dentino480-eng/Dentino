import {requireAdminApproval} from './admin-approval.js';
import {egresoLimit} from './settings.js';
import {Router} from 'express';
import {rows,exec,transaction} from './db.js';
import {fail,positiveId,audit} from './resources.js';
import {paymentsRouter} from './payments.js';
import {automaticCash} from './automatic-cash.js';
import {calcularResumenCaja} from './cash-summary.js';
import {isPaymentMethod} from '../shared/payment-methods.js';
import {staffPaymentsRouter} from './staff-payments.js';
export const financeRouter=Router();
// Administrador: toda la caja. Recepcionista: caja del día, movimientos manuales, cierre de caja, estado de cuenta y pagos de pacientes
// (anular pagos, dar descuentos y egresos sobre el límite piden el PIN de un administrador; no ve el historial ni el detalle de cajas anteriores).
const cashierPath=(req:import('express').Request)=>(req.method==='GET'&&req.path==='/')||(req.method==='POST'&&['/movimiento','/cerrar'].includes(req.path))||/^\/pacientes\/\d+\/(cuenta|pagos)\/?$/.test(req.path)||(req.method==='POST'&&/^\/pacientes\/\d+\/pagos\/\d+\/anular\/?$/.test(req.path));
financeRouter.use((req,_res,next)=>{const rol=req.session.user!.rol;if(rol!=='Administrador'&&!(rol==='Recepcionista'&&cashierPath(req)))fail(403,'Tu rol no tiene acceso a esta operación de caja');next();});
financeRouter.use('/pacientes',paymentsRouter);
financeRouter.use('/personal',staffPaymentsRouter);
export function money(value:unknown){const n=Number(value);if(!Number.isFinite(n)||n<0||n>99999999.99)fail(400,'Monto inválido');return Math.round(n*100)/100;}
financeRouter.get('/:id/detalle',async(req,res)=>{
 const id=positiveId(req.params.id);
 const detail=await transaction(async db=>{
  const caja=(await rows('SELECT c.*,CONCAT(u.nombre," ",u.apellido) responsable FROM caja_cierres c LEFT JOIN usuarios u ON u.id_usuario=c.id_usuario_caja WHERE c.id_cierre=? FOR SHARE OF c',[id],db))[0]||fail(404,'Caja no encontrada');
  const movements=await rows('SELECT m.*,cat.nombre_categoria categoria,CONCAT(p.nombre," ",p.apellido) paciente FROM caja_movimientos m LEFT JOIN categorias_movimientos cat ON cat.id_categoria=m.id_categoria_mov LEFT JOIN pacientes p ON p.id_paciente=m.id_paciente WHERE m.id_cierre=? ORDER BY m.fecha_movimiento,m.id_movimiento',[id],db);
  const resumen=await calcularResumenCaja({id_cierre:id},db);
  return {caja,movements,ingresos:resumen.ingresos,egresos:resumen.egresos,saldo:resumen.saldo,resumen:{...resumen,movimientos:undefined}};
 });
 res.json(detail);
});
financeRouter.get('/',async(req,res)=>{const active=await transaction(db=>automaticCash(req.session.user!.id_usuario,db));const resumen=active?await calcularResumenCaja({id_cierre:active.id_cierre}):null;res.json({active,movements:active?await rows('SELECT m.*,CONCAT(p.nombre," ",p.apellido) paciente FROM caja_movimientos m LEFT JOIN pacientes p ON p.id_paciente=m.id_paciente WHERE m.id_cierre=? ORDER BY m.id_movimiento DESC',[active.id_cierre]):[],balance:resumen?resumen.saldo:0,resumen:resumen?{...resumen,movimientos:undefined}:null,history:req.session.user!.rol==='Administrador'?await rows('SELECT * FROM caja_cierres ORDER BY id_cierre DESC LIMIT 20'):[]});});
// Movimiento manual (sin paciente). La clave de operación evita registrarlo dos veces por un doble clic o un reintento, como en los pagos.
financeRouter.post('/movimiento',async(req,res)=>{const {tipo_movimiento,metodo_pago,descripcion,descuento_tipo,clave_pago}=req.body;const subtotal=money(req.body.subtotal);if(subtotal<=0||!['Ingreso','Egreso'].includes(tipo_movimiento)||!isPaymentMethod(metodo_pago)||typeof descripcion!=='string'||descripcion.length>5000)fail(400,'Completa correctamente el movimiento');if(typeof clave_pago!=='string'||!/^[0-9a-f-]{36}$/i.test(clave_pago))fail(400,'Identificador de operación inválido. Recarga la página.');const value=money(req.body.descuento_valor||0);const discount=money(descuento_tipo==='porcentaje'?subtotal*Math.min(value,100)/100:descuento_tipo==='fijo'?Math.min(value,subtotal):0);const net=money(subtotal-discount);if(net<=0)fail(400,'El importe neto debe ser mayor que cero');const category=req.body.id_categoria_mov?positiveId(req.body.id_categoria_mov):null;
 // Recepción necesita el PIN de un administrador para dar un descuento o registrar un egreso por encima del límite.
 const limit=await egresoLimit();const reasons=[discount>0?`descuento de S/ ${discount.toFixed(2)}`:'',tipo_movimiento==='Egreso'&&net>limit?`egreso de S/ ${net.toFixed(2)} (límite S/ ${limit.toFixed(2)})`:''].filter(Boolean);
 if(reasons.length)await requireAdminApproval(req,'caja_movimiento',reasons.join(' y '));
 const repeated=await transaction(async db=>{const caja=await automaticCash(req.session.user!.id_usuario,db);
  // automaticCash serializa los movimientos; la lectura con bloqueo ve un envío idéntico ya confirmado.
  const previous=(await rows('SELECT tipo_movimiento,id_categoria_mov,monto,descuento,metodo_pago,descripcion,id_plan FROM caja_movimientos WHERE clave_pago=? FOR UPDATE',[clave_pago],db))[0];
  if(previous){if(previous.id_plan!=null||previous.tipo_movimiento!==tipo_movimiento||Number(previous.monto)!==net||Number(previous.descuento)!==discount||previous.metodo_pago!==metodo_pago||previous.descripcion!==descripcion.trim()||(previous.id_categoria_mov??null)!==category)fail(409,'La operación ya se utilizó para un movimiento diferente');return true;}
  // Un egreso en efectivo no puede dejar el cajón en negativo (la misma regla que ya cumplen los pagos al personal).
  if(tipo_movimiento==='Egreso'&&metodo_pago==='Efectivo'){const {efectivo_disponible}=await calcularResumenCaja({id_cierre:caja.id_cierre},db,{bloquear:true});
   if(Math.round(net*100)>Math.round(efectivo_disponible*100))fail(409,`El egreso en efectivo (S/ ${net.toFixed(2)}) supera el efectivo disponible en caja (S/ ${efectivo_disponible.toFixed(2)}).`);}
  const result=await exec('INSERT INTO caja_movimientos(id_cierre,tipo_movimiento,id_categoria_mov,monto,descuento,metodo_pago,descripcion,clave_pago) VALUES (?,?,?,?,?,?,?,?)',[caja.id_cierre,tipo_movimiento,category,net,discount,metodo_pago,descripcion.trim(),clave_pago],db);await audit(req,'caja',result.insertId,'movimiento',db);return false;});
 res.status(repeated?200:201).json({ok:true,repetido:repeated});});
// Cierre manual (Administrador y Recepcionista, que cierra su turno): se cuenta el efectivo y la caja queda cerrada; el siguiente movimiento abre otra.
// La diferencia compara lo contado con el efectivo esperado, no con el saldo total (tarjeta y transferencia no están en el cajón).
financeRouter.post('/cerrar',async(req,res)=>{const real=money(req.body.monto_cierre_real),nota=req.body.nota??'';if(typeof nota!=='string'||nota.trim().length>500)fail(400,'La nota no puede superar 500 caracteres');
 res.json(await transaction(async db=>{
  const caja=(await rows("SELECT id_cierre FROM caja_cierres WHERE estado='Abierta' ORDER BY id_cierre DESC LIMIT 1 FOR UPDATE",[],db))[0]||fail(409,'No hay ninguna caja abierta para cerrar');
  const resumen=await calcularResumenCaja({id_cierre:caja.id_cierre},db,{bloquear:true});
  const diferencia=Math.round((real-resumen.efectivo_disponible)*100)/100;
  await exec("UPDATE caja_cierres SET estado='Cerrada',fecha_cierre=CURRENT_TIMESTAMP,monto_cierre_calculado=?,monto_cierre_real=?,diferencia=?,nota=?,cierre_automatico=0 WHERE id_cierre=?",[resumen.saldo,real,diferencia,nota.trim()||null,caja.id_cierre],db);
  await audit(req,'caja',caja.id_cierre,'cierre',db);
  return {id_cierre:caja.id_cierre,saldo:resumen.saldo,efectivo_esperado:resumen.efectivo_disponible,monto_cierre_real:real,diferencia};
 }));});
