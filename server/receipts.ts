import {rows,exec,type DB} from './db.js';
// Numeración de comprobantes por tipo y serie (boletas y facturas de pacientes, recibos de pago al personal).
// Debe llamarse dentro de una transacción: bloquea la fila del contador hasta el commit, así dos emisiones
// simultáneas nunca obtienen el mismo número. El contador nunca retrocede: borrar el último comprobante
// no hace que su número se vuelva a emitir.
export async function nextCorrelativo(tipo:string,serie:string,db:DB){
 await exec('INSERT IGNORE INTO comprobantes_correlativos(tipo_comprobante,serie,ultimo) VALUES (?,?,0)',[tipo,serie],db);
 const counter=(await rows('SELECT ultimo FROM comprobantes_correlativos WHERE tipo_comprobante=? AND serie=? FOR UPDATE',[tipo,serie],db))[0];
 const highest=(await rows('SELECT COALESCE(MAX(correlativo),0) n FROM comprobantes WHERE tipo_comprobante=? AND serie=?',[tipo,serie],db))[0].n;
 const next=Math.max(Number(counter.ultimo),Number(highest))+1;
 await exec('UPDATE comprobantes_correlativos SET ultimo=? WHERE tipo_comprobante=? AND serie=?',[next,tipo,serie],db);
 return next;
}
/** Emite un comprobante para un movimiento de caja con el siguiente número de su serie. */
export async function emitirComprobante(idMovimiento:number,tipo:string,serie:string,db:DB){
 const correlativo=await nextCorrelativo(tipo,serie,db);
 const result=await exec('INSERT INTO comprobantes(id_movimiento,tipo_comprobante,serie,correlativo) VALUES (?,?,?,?)',[idMovimiento,tipo,serie,correlativo],db);
 return {id_comprobante:result.insertId,tipo_comprobante:tipo,serie,correlativo};
}
