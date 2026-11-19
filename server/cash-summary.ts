import {rows,pool,type DB} from './db.js';
import {normalizeMethod} from '../shared/payment-methods.js';
import {resumir,validDate,nextDay,type FiltroCaja,type MovimientoCaja,type ResumenCaja} from '../shared/cash-core.js';
export {resumir,validDate,type FiltroCaja,type MovimientoCaja,type ResumenCaja,type DiaCaja,type PorMetodo} from '../shared/cash-core.js';
// Cálculo único de caja. La pantalla de caja, el cierre automático, la anulación de pagos, el Excel de ventas
// y la regla del efectivo en pagos al personal llaman a esta función: no existe otro cálculo de saldos.
// Solo cuentan los movimientos vigentes (anulado = 0); la fecha de cada movimiento es fecha_movimiento.

/**
 * Resumen de caja por id_cierre o por rango de fechas (ambos extremos incluidos).
 * Con `bloquear`, la lectura usa FOR SHARE: dentro de una transacción ve lo último confirmado y
 * evita que otro proceso anule o agregue movimientos de esa caja hasta el commit (regla del efectivo).
 */
export async function calcularResumenCaja(filtro:FiltroCaja,db:DB=pool,{bloquear=false}:{bloquear?:boolean}={}):Promise<ResumenCaja>{
 let where:string,params:unknown[],apertura=0;
 if('id_cierre' in filtro){
  if(!Number.isSafeInteger(filtro.id_cierre)||filtro.id_cierre<1)throw new RangeError('id_cierre inválido');
  const caja=(await rows('SELECT monto_apertura FROM caja_cierres WHERE id_cierre=?'+(bloquear?' FOR SHARE':''),[filtro.id_cierre],db))[0];
  if(!caja)throw new RangeError('Caja no encontrada');
  apertura=Number(caja.monto_apertura);where='m.id_cierre=?';params=[filtro.id_cierre];
 }else{
  if(!validDate(filtro.desde)||!validDate(filtro.hasta)||filtro.desde>filtro.hasta)throw new RangeError('Rango de fechas inválido');
  // Rango semiabierto sobre la columna (usa el índice idx_movimientos_fecha).
  where='m.fecha_movimiento>=? AND m.fecha_movimiento<?';params=[filtro.desde,nextDay(filtro.hasta)];
 }
 const data=await rows(`SELECT m.id_movimiento,m.id_cierre,m.tipo_movimiento,m.monto,m.descuento,m.metodo_pago,m.fecha_movimiento,m.descripcion,m.servicio_pago,
  CONCAT(p.nombre,' ',p.apellido) paciente,cat.nombre_categoria categoria
  FROM caja_movimientos m LEFT JOIN pacientes p ON p.id_paciente=m.id_paciente LEFT JOIN categorias_movimientos cat ON cat.id_categoria=m.id_categoria_mov
  WHERE ${where} AND m.anulado=0 AND m.tipo_movimiento IN ('Ingreso','Egreso')
  ORDER BY m.fecha_movimiento,m.id_movimiento${bloquear?' FOR SHARE OF m':''}`,params,db);
 const movimientos:MovimientoCaja[]=data.map(r=>{const stamp=String(r.fecha_movimiento).replace('T',' ');return {
  id_movimiento:r.id_movimiento,id_cierre:r.id_cierre,tipo:r.tipo_movimiento,fecha:stamp.slice(0,10),hora:stamp.slice(11,16),
  metodo:normalizeMethod(r.metodo_pago),metodo_original:r.metodo_pago,monto:Math.round(Number(r.monto||0)*100)/100,descuento:Math.round(Number(r.descuento||0)*100)/100,
  paciente:r.paciente??null,categoria:r.categoria??null,descripcion:r.descripcion??null,servicio:r.servicio_pago??null};});
 return resumir(movimientos,apertura,filtro);
}
