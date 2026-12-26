import {sortMethods} from './payment-methods.js';
// Parte pura del cálculo de caja (sin base de datos): la usan el servicio del servidor y las pruebas.
/** Horas que dura una caja abierta antes de cerrarse sola. */
export const CASH_HOURS=12;
export type FiltroCaja={id_cierre:number}|{desde:string;hasta:string};
export type MovimientoCaja={id_movimiento:number;id_cierre:number;tipo:'Ingreso'|'Egreso';fecha:string;hora:string;metodo:string;metodo_original:string;monto:number;descuento:number;paciente:string|null;categoria:string|null;descripcion:string|null;servicio:string|null};
export type PorMetodo=Record<string,number>;
export type DiaCaja={fecha:string;ingresos:number;egresos:number;saldo:number;ingresos_por_metodo:PorMetodo;egresos_por_metodo:PorMetodo;cobros:number};
export type ResumenCaja={
 filtro:FiltroCaja;
 /** Monto de apertura (solo cuando se resume una caja por id_cierre; en un rango de fechas es 0). */
 apertura:number;
 ingresos:number;egresos:number;
 /** apertura + ingresos − egresos. */
 saldo:number;
 /** Efectivo físico esperado: apertura + ingresos en EFECTIVO − egresos en EFECTIVO. */
 efectivo_disponible:number;
 ingresos_por_metodo:PorMetodo;egresos_por_metodo:PorMetodo;
 /** Métodos con al menos un ingreso o egreso, en orden de presentación. */
 metodos:string[];
 dias:DiaCaja[];
 movimientos:MovimientoCaja[];
};

const cents=(value:unknown)=>Math.round(Number(value||0)*100);
const soles=(value:number)=>value/100;
export const isoDate=/^\d{4}-\d{2}-\d{2}$/;
export function validDate(value:unknown){if(typeof value!=='string'||!isoDate.test(value))return false;const d=new Date(value+'T00:00:00Z');return !Number.isNaN(d.getTime())&&d.toISOString().slice(0,10)===value;}
export const nextDay=(value:string)=>{const d=new Date(value+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+1);return d.toISOString().slice(0,10);};

/** Agrupa movimientos vigentes en totales, totales por método y por día. Función pura (sin base de datos). */
export function resumir(movimientos:MovimientoCaja[],apertura=0,filtro:FiltroCaja={desde:'',hasta:''}):ResumenCaja{
 const add=(map:Record<string,number>,key:string,value:number)=>{map[key]=(map[key]||0)+value;};
 const totals={ingresos:0,egresos:0},inByMethod:PorMetodo={},outByMethod:PorMetodo={};
 const days=new Map<string,{ingresos:number;egresos:number;inM:PorMetodo;outM:PorMetodo;cobros:number}>();
 for(const m of movimientos){
  const amount=cents(m.monto);
  const day=days.get(m.fecha)??days.set(m.fecha,{ingresos:0,egresos:0,inM:{},outM:{},cobros:0}).get(m.fecha)!;
  if(m.tipo==='Ingreso'){totals.ingresos+=amount;add(inByMethod,m.metodo,amount);day.ingresos+=amount;add(day.inM,m.metodo,amount);day.cobros++;}
  else{totals.egresos+=amount;add(outByMethod,m.metodo,amount);day.egresos+=amount;add(day.outM,m.metodo,amount);}
 }
 const toSoles=(map:PorMetodo)=>Object.fromEntries(sortMethods(Object.keys(map)).map(k=>[k,soles(map[k])]));
 const open=cents(apertura);
 return {
  filtro,apertura:soles(open),
  ingresos:soles(totals.ingresos),egresos:soles(totals.egresos),saldo:soles(open+totals.ingresos-totals.egresos),
  efectivo_disponible:soles(open+(inByMethod.EFECTIVO||0)-(outByMethod.EFECTIVO||0)),
  ingresos_por_metodo:toSoles(inByMethod),egresos_por_metodo:toSoles(outByMethod),
  metodos:sortMethods([...Object.keys(inByMethod),...Object.keys(outByMethod)]),
  dias:[...days.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([fecha,d])=>({fecha,ingresos:soles(d.ingresos),egresos:soles(d.egresos),saldo:soles(d.ingresos-d.egresos),ingresos_por_metodo:toSoles(d.inM),egresos_por_metodo:toSoles(d.outM),cobros:d.cobros})),
  movimientos
 };
}


/** Suma del cajón al cerrar: cantidad de billetes de cada valor más las monedas en soles. */
export const contarEfectivo=(billetes:Record<string,number>,monedas:number)=>soles(Object.entries(billetes).reduce((sum,[valor,n])=>sum+Number(valor)*100*n,cents(monedas)));
