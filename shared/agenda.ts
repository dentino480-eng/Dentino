// Reparte en carriles las citas que se cruzan (por ejemplo, una cancelada y la que ocupó su hora) para que ninguna tape a otra.
export function repartirCarriles<T extends {inicio:number;fin:number}>(citas:T[]):(T&{carril:number;carriles:number})[]{
 const out:(T&{carril:number;carriles:number})[]=[];let grupo:typeof out=[],fines:number[]=[];
 const cerrar=()=>{for(const c of grupo)c.carriles=fines.length;out.push(...grupo);grupo=[];fines=[];};
 for(const c of [...citas].sort((a,b)=>a.inicio-b.inicio||b.fin-a.fin)){
  if(fines.every(f=>f<=c.inicio))cerrar();
  const libre=fines.findIndex(f=>f<=c.inicio),carril=libre<0?fines.length:libre;
  fines[carril]=c.fin;grupo.push({...c,carril,carriles:1});
 }
 cerrar();return out;
}
