// Métodos de pago aceptados por el servidor (cobros, movimientos manuales y pagos al personal).
// Es la única lista: el cliente la usa para los selectores y el servidor para validar.
export const PAYMENT_METHODS=['Efectivo','Tarjeta','Transferencia','Yape','Plin'] as const;
export type PaymentMethod=typeof PAYMENT_METHODS[number];
export const isPaymentMethod=(value:unknown):value is PaymentMethod=>typeof value==='string'&&(PAYMENT_METHODS as readonly string[]).includes(value);
/** Clave normalizada de un método al leerlo: "YAPE " → "YAPE", "Efectivo" → "EFECTIVO", "transferencia" → "TRANSFERENCIA". */
export function normalizeMethod(value:unknown){
 const key=String(value??'').normalize('NFD').replace(/[̀-ͯ]/g,'').trim().replace(/\s+/g,' ').toUpperCase();
 return key||'SIN MÉTODO';
}
/** Orden de presentación de las claves normalizadas (las desconocidas van al final, en orden alfabético). */
export const METHOD_ORDER=['YAPE','EFECTIVO','TARJETA','TRANSFERENCIA','PLIN'];
export const sortMethods=(keys:Iterable<string>)=>[...new Set(keys)].sort((a,b)=>{const ia=METHOD_ORDER.indexOf(a),ib=METHOD_ORDER.indexOf(b);return (ia<0?99:ia)-(ib<0?99:ib)||a.localeCompare(b);});
