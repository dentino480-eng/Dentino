export type Periodo<T>={clave:string;filas:T[]};
const DIA=86400000;
/** Agrupa filas por día (hasta 31 días, con los días vacíos en cero) o por mes (rangos más largos, del primer al último mes con datos). */
export function porPeriodo<T>(filas:T[],fecha:(f:T)=>string,desde:string,hasta:string):{unidad:'día'|'mes';grupos:Periodo<T>[]}{
 const ini=Date.parse(desde),fin=Date.parse(hasta);if(!(ini<=fin))return {unidad:'día',grupos:[]};
 const porDia=(fin-ini)/DIA<31,largo=porDia?10:7,mapa=new Map<string,T[]>();
 for(const f of filas){const k=String(fecha(f)).slice(0,largo);mapa.set(k,[...(mapa.get(k)||[]),f]);}
 const claves:string[]=[];
 if(porDia)for(let t=ini;t<=fin;t+=DIA)claves.push(new Date(t).toISOString().slice(0,10));
 else{const con=[...mapa.keys()].sort();if(con.length){let [a,m]=con[0].split('-').map(Number);for(;;){const k=String(a).padStart(4,'0')+'-'+String(m).padStart(2,'0');claves.push(k);if(k>=con[con.length-1])break;m++;if(m>12){m=1;a++;}}}}
 return {unidad:porDia?'día':'mes',grupos:claves.map(clave=>({clave,filas:mapa.get(clave)||[]}))};
}
