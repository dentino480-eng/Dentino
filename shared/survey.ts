// Encuesta anónima de la tablet: las preguntas, cómo se validan y cómo se resumen. La usan la tablet, el servidor y Opiniones.
export const NOTAS=['Muy mala','Mala','Regular','Buena','Muy buena'] as const;
const PARTES=['Mala','Regular','Buena','Muy buena'],SINO=['Sí','Más o menos','No'],TALVEZ=['Sí','Tal vez','No'];
export type Pregunta={clave:string;texto:string;opciones:readonly string[];varias?:boolean};
export type Tabla={clave:string;partes:readonly string[];opciones:readonly string[]};
export const PREGUNTAS={
 conocio:{clave:'conocio',texto:'¿Cómo nos conociste?',opciones:['Me recomendaron','Facebook','Instagram','TikTok','Google','Pasé por el local','Otro']},
 primera:{clave:'primera',texto:'¿Es tu primera visita?',opciones:['Sí, es la primera','Ya vine antes']},
 eligio:{clave:'eligio',texto:'¿Por qué nos elegiste?',opciones:['Está cerca','Buenos precios','Los doctores','El horario','Me lo recomendaron'],varias:true},
 cita:{clave:'cita',texto:'¿Cómo pediste tu cita?',opciones:['WhatsApp','Llamada','Página web','En el local']},
 nota:{clave:'nota',texto:'¿Cómo fue tu atención?',opciones:NOTAS},
 llegar:{clave:'llegar',texto:'¿Te fue fácil llegar?',opciones:SINO},
 espera:{clave:'espera',texto:'¿Cuánto esperaste para entrar?',opciones:['Casi nada','Menos de 15 min','De 15 a 30 min','Más de 30 min']},
 precio:{clave:'precio',texto:'¿Te quedó claro el precio antes de empezar?',opciones:SINO},
 volveria:{clave:'volveria',texto:'¿Volverías a atenderte aquí?',opciones:TALVEZ},
 recomienda:{clave:'recomienda',texto:'¿Nos recomendarías a un familiar?',opciones:TALVEZ}
} satisfies Record<string,Pregunta>;
export const ATENCION:Tabla={clave:'atencion',partes:['Trato en recepción','Trato del doctor','Explicación del tratamiento','Cuidado con el dolor'],opciones:PARTES};
export const LOCAL:Tabla={clave:'local',partes:['Fachada y entrada','Sala de espera','Consultorio','Limpieza','Baño','Ruido y temperatura'],opciones:PARTES};
export const TEXTO_MAX=1000;
export type Respuestas=Record<string,string|string[]|Record<string,string>>;
/** Deja solo respuestas conocidas. Devuelve null si algo no es una opción de la encuesta. */
export function limpiar(entrada:unknown):Respuestas|null{
 if(!entrada||typeof entrada!=='object'||Array.isArray(entrada))return null;
 const datos=entrada as Record<string,unknown>,limpio:Respuestas={};
 for(const clave of Object.keys(datos)){
  const valor=datos[clave],pregunta:Pregunta|undefined=Object.hasOwn(PREGUNTAS,clave)?PREGUNTAS[clave as keyof typeof PREGUNTAS]:undefined,tabla=[ATENCION,LOCAL].find(t=>t.clave===clave);
  if(pregunta?.varias){if(!Array.isArray(valor)||valor.some(v=>!pregunta.opciones.includes(v)))return null;if(valor.length)limpio[clave]=[...new Set(valor as string[])];}
  else if(pregunta){if(typeof valor!=='string'||!pregunta.opciones.includes(valor))return null;limpio[clave]=valor;}
  else if(tabla){if(!valor||typeof valor!=='object'||Array.isArray(valor))return null;const partes=Object.entries(valor);if(partes.some(([k,v])=>!tabla.partes.includes(k)||!tabla.opciones.includes(v)))return null;if(partes.length)limpio[clave]=Object.fromEntries(partes);}
  else return null;
 }
 return limpio;
}
/** Una barra: cuántos de los que contestaron esa parte. */
export type Barra={texto:string;n:number;de:number};
export type Grafico={clave:string;titulo:string;detalle:string;barras:Barra[]};
const n=(k:number,uno:string,varios:string)=>k+' '+(k===1?uno:varios);
const porMedio:Record<string,string>={'Me recomendaron':'por recomendación','Pasé por el local':'porque pasaron por el local','Otro':'por otro medio'};
const porCita:Record<string,string>={Llamada:'por llamada','Página web':'por la página web','En el local':'en el local'};
const enBarra:Record<string,string>={'Me recomendaron':'Recomendación','Me lo recomendaron':'Recomendación','Pasé por el local':'Pasó por el local','Sí, es la primera':'Primera visita','Ya vine antes':'Ya vino antes'};
const sujeto:Record<string,string>={'Trato en recepción':'El trato en recepción','Trato del doctor':'El trato del doctor','Explicación del tratamiento':'La explicación del tratamiento','Cuidado con el dolor':'El cuidado con el dolor','Fachada y entrada':'La entrada','Sala de espera':'La sala de espera',Consultorio:'El consultorio',Limpieza:'La limpieza','Baño':'El baño','Ruido y temperatura':'El ruido y la temperatura'};
const bueno=(v:string)=>v==='Buena'||v==='Muy buena';
/** Los resultados con un titular que dice lo que pasó. Quien saltó una pregunta no cuenta en ella. */
export function resumir(encuestas:Respuestas[]):Grafico[]{
 const contar=(p:Pregunta,ordenar=false)=>{const con=encuestas.map(e=>e[p.clave]).filter(v=>v!==undefined).map(v=>([] as string[]).concat(v as string|string[]));
  const barras=p.opciones.map(o=>({texto:enBarra[o]||o,opcion:o,n:con.filter(v=>v.includes(o)).length,de:con.length}));if(ordenar)barras.sort((a,b)=>b.n-a.n);
  return {barras,total:con.length,cuenta:(...o:string[])=>barras.filter(b=>o.includes(b.opcion)).reduce((s,b)=>s+b.n,0),primero:barras.reduce((a,b)=>b.n>a.n?b:a)};};
 const partes=(t:Tabla)=>t.partes.map(texto=>{const v=encuestas.map(e=>(e[t.clave] as Record<string,string>|undefined)?.[texto]).filter(Boolean) as string[];return {texto,n:v.filter(bueno).length,de:v.length};}).filter(b=>b.de>0).sort((a,b)=>b.n/b.de-a.n/a.de);
 const lista:Grafico[]=[],poner=(clave:string,titulo:string,detalle:string,barras:Barra[])=>{if(barras.some(b=>b.de>0))lista.push({clave,titulo,detalle,barras:barras.map(({texto,n,de})=>({texto,n,de}))});};
 const P=PREGUNTAS,nota=contar(P.nota),contentos=nota.cuenta('Buena','Muy buena');
 poner('nota',contentos+' de '+nota.total+(contentos===1?' salió contento':' salieron contentos'),'Cómo califican la atención en general',[...nota.barras].reverse());
 const conocio=contar(P.conocio,true),c=conocio.primero;poner('conocio',n(c.n,'llegó','llegaron')+' '+(porMedio[c.opcion]||'por '+c.opcion),'Cómo nos conocieron',conocio.barras);
 const local=partes(LOCAL),flojo=local.at(-1),igual=(b:Barra[])=>b.length<2||b[0].n/b[0].de===b.at(-1)!.n/b.at(-1)!.de;
 poner('local',igual(local)?'Cómo ven el local':sujeto[flojo!.texto]+(flojo!.texto==='Ruido y temperatura'?' son':' es')+' lo más flojo del local','Cuántos lo ven bueno o muy bueno',local);
 const atencion=partes(ATENCION);poner('atencion',igual(atencion)?'Cómo ven la atención por partes':sujeto[atencion[0].texto]+' es lo mejor','Cuántos la ven buena o muy buena',atencion);
 const espera=contar(P.espera);poner('espera',n(espera.cuenta('De 15 a 30 min','Más de 30 min'),'esperó','esperaron')+' más de 15 minutos','Tiempo hasta que los atendieron',espera.barras);
 const recomienda=contar(P.recomienda);poner('recomienda',n(recomienda.cuenta('Sí'),'nos recomendaría','nos recomendarían'),'Si un familiar necesita dentista',recomienda.barras);
 const precio=contar(P.precio);poner('precio',n(precio.cuenta('Sí'),'entendió','entendieron')+' el precio','Si quedó claro antes de empezar',precio.barras);
 poner('eligio','Por qué nos eligieron','Podían marcar varias',contar(P.eligio,true).barras);
 const primera=contar(P.primera);poner('primera',n(primera.cuenta('Sí, es la primera'),'vino','vinieron')+' por primera vez','Si es su primera visita',primera.barras);
 const cita=contar(P.cita,true),q=cita.primero;poner('cita',n(q.n,'pidió su cita','pidieron su cita')+' '+(porCita[q.opcion]||'por '+q.opcion),'Cómo pidieron su cita',cita.barras);
 const volveria=contar(P.volveria);poner('volveria',n(volveria.cuenta('Sí'),'volvería','volverían'),'Si se atenderían otra vez aquí',volveria.barras);
 const llegar=contar(P.llegar);poner('llegar',n(llegar.cuenta('Sí'),'llegó','llegaron')+' sin problema','Si fue fácil llegar al local',llegar.barras);
 return lista;
}
