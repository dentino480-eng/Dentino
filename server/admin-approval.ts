import type {Request} from 'express';
import bcrypt from 'bcryptjs';
import {rows,pool} from './db.js';
import {fail} from './resources.js';
import {auditEvent} from './audit.js';
/**
 * Autorización del administrador con su PIN de firma para pasos sensibles que hace otro rol
 * (anular un pago, dar un descuento en caja, un egreso alto, archivar un paciente).
 * El cliente envía el PIN en la cabecera X-Admin-Pin. Sin ella responde 428 y la interfaz pide el PIN.
 * Cada autorización y cada intento fallido quedan en la auditoría con el administrador que autorizó.
 * Los intentos fallidos se cuentan en la base (no en memoria) para que el límite valga también en Vercel.
 */
const MAX_FALLOS=5,VENTANA_MIN=15;
export const ADMIN_PIN_REQUIRED=428;
export async function requireAdminApproval(req:Request,accion:string,detalle:string):Promise<number|null>{
 const user=req.session.user!;
 if(user.rol==='Administrador')return null;
 const pin=req.get('X-Admin-Pin');
 if(!pin)fail(ADMIN_PIN_REQUIRED,'Este paso necesita la autorización de un administrador: '+detalle);
 const recent=(await rows(`SELECT COUNT(*) n FROM dentino_audit WHERE usuario=? AND accion='autorizacion_fallida' AND fecha>NOW()-INTERVAL '${VENTANA_MIN} minutes'`,[user.id_usuario]))[0].n;
 if(recent>=MAX_FALLOS)fail(429,`Demasiados intentos con PIN incorrecto. Espera ${VENTANA_MIN} minutos.`);
 const admins=/^\d{4,8}$/.test(pin!)?await rows("SELECT id_usuario,pin_autorizacion FROM usuarios WHERE rol='Administrador' AND estado='Activo' AND pin_autorizacion IS NOT NULL ORDER BY id_usuario",[],pool):[];
 for(const admin of admins)if(await bcrypt.compare(pin!,admin.pin_autorizacion)){
  await auditEvent(req,{usuario:user.id_usuario,modulo:'autorizacion',registro:admin.id_usuario,accion:'autorizado',detalle:accion+' · '+detalle});
  return admin.id_usuario;
 }
 await auditEvent(req,{usuario:user.id_usuario,modulo:'autorizacion',registro:0,accion:'autorizacion_fallida',detalle:accion});
 if(!(await rows("SELECT 1 FROM usuarios WHERE rol='Administrador' AND estado='Activo' AND pin_autorizacion IS NOT NULL LIMIT 1")).length)fail(409,'Ningún administrador tiene PIN configurado. El administrador debe crearlo en «Mi PIN de firma».');
 return fail(403,'PIN del administrador incorrecto');
}
