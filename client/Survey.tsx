import {useEffect,useRef,useState} from 'react';
import {Check} from 'lucide-react';
import {api} from './api';
import {BrandMark} from './BrandMark';
import {PREGUNTAS as P,ATENCION,LOCAL,NOTAS,TEXTO_MAX,type Pregunta,type Respuestas,type Tabla} from '../shared/survey';
import type {User} from './ui';
const keyName='dentino_encuesta';
const savedKey=()=>{try{return localStorage.getItem(keyName)||'';}catch{return '';}};
const faces=['M14 36c3-9 17-9 20 0','M17 33c3-3 11-3 14 0','M16 31h16','M16 29c4 4 12 4 16 0','M14 28c3 9 17 9 20 0'];
const blank=()=>({answers:{} as Respuestas,doctor:null as number|null|undefined,gusto:'',idea:'',local:''});
const IDLE=4*60000,THANKS=12000;
/** Encuesta anónima que se le da al paciente en una tablet. Funciona sin cuenta: basta el enlace que crea la administración. */
export function Survey({clave,user,onLogout}:{clave:string;user:User|null;onLogout:()=>Promise<void>}){
 const [key]=useState(()=>clave||savedKey()),[doctors,setDoctors]=useState<{id:number;nombre:string}[]|null>(null),[problem,setProblem]=useState('');
 const [step,setStep]=useState(0),[only,setOnly]=useState(false),[data,setData]=useState(blank),[hint,setHint]=useState(''),[busy,setBusy]=useState(false),sendId=useRef(''),heading=useRef<HTMLHeadingElement>(null);
 const load=()=>{setProblem('');api<{doctores:{id:number;nombre:string}[]}>('/publico/encuesta/abrir','POST',{clave:key}).then(r=>{setDoctors(r.doctores);try{localStorage.setItem(keyName,key);}catch{}}).catch(e=>setProblem(e.status===403?e.message:'No hay conexión. Revisa el wifi de la tablet.'));};
 useEffect(load,[]);
 const reset=()=>{setData(blank());setStep(0);setOnly(false);setHint('');sendId.current='';};
 // Lo que escribió una persona no se queda a la vista de la siguiente.
 useEffect(()=>{if(step===0||busy)return;let timer=0;const wait=()=>{clearTimeout(timer);timer=window.setTimeout(reset,step===6?THANKS:IDLE);};wait();if(step===6)return()=>clearTimeout(timer);const events=['pointerdown','keydown','input','scroll'];events.forEach(e=>window.addEventListener(e,wait,true));return()=>{clearTimeout(timer);events.forEach(e=>window.removeEventListener(e,wait,true));};},[step,busy]);
 useEffect(()=>{window.scrollTo(0,0);if(step)heading.current?.focus({preventScroll:true});},[step]);
 const move=(n:number)=>{setHint('');setStep(n);};
 const put=(k:string,v:Respuestas[string]|undefined)=>{setHint('');setData(d=>{const answers={...d.answers};if(v===undefined)delete answers[k];else answers[k]=v;return {...d,answers};});};
 async function send(){if(busy)return;if(only&&!data.idea.trim()&&!data.gusto.trim()){setHint('Escribe tu idea para enviarla.');return;}
  setBusy(true);setHint('');sendId.current||=crypto.randomUUID();
  // La sesión de formulario caduca si la tablet pasa horas quieta: se renueva antes de cada envío.
  try{await api('/auth/me');await api('/publico/encuesta','POST',{clave:key,envio:sendId.current,solo_idea:only,respuestas:only?{}:data.answers,id_doctor:data.doctor||null,gusto:data.gusto,idea:data.idea,local:data.local});reset();setStep(6);}
  catch(e){const status=(e as any).status;setHint(status>=400&&status<500?(e as Error).message:'No se pudo enviar por la conexión. Lo que escribiste sigue aquí: toca Enviar otra vez.');}finally{setBusy(false);}}
 const pill=(text:string,on:boolean,pick:()=>void)=><button type="button" key={text} aria-pressed={on} onClick={pick}>{text}</button>;
 const ask=(p:Pregunta,note='')=>{const v=data.answers[p.clave],list=Array.isArray(v)?v:[];return <section><h2 id={'q-'+p.clave}>{p.texto}</h2>{note&&<p>{note}</p>}<div className="survey-options" role="group" aria-labelledby={'q-'+p.clave}>{p.opciones.map(o=>p.varias?pill(o,list.includes(o),()=>{const next=list.includes(o)?list.filter(x=>x!==o):[...list,o];put(p.clave,next.length?next:undefined);}):pill(o,v===o,()=>put(p.clave,v===o?undefined:o)))}</div></section>;};
 const table=(t:Tabla)=>{const v=(data.answers[t.clave]||{}) as Record<string,string>;return <div className="survey-table">{t.partes.map(part=><div key={part}><span>{part}</span><div className="survey-options" role="group" aria-label={part}>{t.opciones.map(o=>pill(o,v[part]===o,()=>{const next={...v};if(v[part]===o)delete next[part];else next[part]=o;put(t.clave,Object.keys(next).length?next:undefined);}))}</div></div>)}</div>;};
 const write=(k:'gusto'|'idea'|'local',text:string,rows:number)=><label className="survey-write">{text}<textarea rows={rows} maxLength={TEXTO_MAX} autoComplete="off" value={data[k]} onChange={e=>{setHint('');setData({...data,[k]:e.target.value});}}/></label>;
 const title=(text:string)=><h1 ref={heading} tabIndex={-1}>{text}</h1>;
 if(step===0)return <main className="survey-start"><img src="/images/clinica-6.jpg" alt=""/><div><h1>¿Cómo te fue hoy?</h1>
  {user&&<div className="survey-staff"><p>Hay una sesión abierta de {user.nombre}. Ciérrala antes de entregar la tablet.</p><button type="button" className="button" onClick={()=>void onLogout()}>Cerrar la sesión</button></div>}
  {problem?<><p role="alert">{problem}</p><button type="button" className="button on-deep" onClick={load}>Intentar de nuevo</button></>:<><p>Son 5 pasos cortos y casi todo se responde con un toque. Puedes saltar lo que no quieras contestar.</p>
   <div className="survey-begin"><button type="button" className="button mint" disabled={!doctors} onClick={()=>{setOnly(false);move(1);}}>Empezar la encuesta</button><button type="button" className="button on-deep" disabled={!doctors} onClick={()=>{setOnly(true);move(5);}}>Solo quiero dejar una idea</button></div>
   <p><strong>Es anónima.</strong> No pedimos tu nombre, tu DNI ni tu teléfono.</p></>}</div></main>;
 if(step===6)return <main className="survey-thanks" role="status"><span><Check size={64} strokeWidth={3}/></span>{title('Gracias por contarnos')}<p>Ya puedes devolver la tablet en recepción.</p><button type="button" className="button primary" onClick={reset}>Terminar</button><small>La pantalla vuelve sola al inicio y tus respuestas ya no se ven aquí.</small></main>;
 return <main className="survey"><header><span className="survey-brand"><BrandMark size={40}/>Dentino</span><p>{only?'Tu idea':'Paso '+step+' de 5'}</p><div aria-hidden="true"><i style={{width:only?'100%':step*20+'%'}}/></div></header>
  <div className="survey-body" key={step}>
  {step===1&&<>{title('Cuéntanos cómo llegaste')}{ask(P.conocio)}{ask(P.primera)}{ask(P.eligio,'Marca todas las que quieras.')}{ask(P.cita)}</>}
  {step===2&&<>{title(P.nota.texto)}<div className="survey-faces" role="group" aria-label="Tu calificación">{NOTAS.map((n,i)=><button type="button" key={n} aria-pressed={data.answers.nota===n} onClick={()=>put('nota',data.answers.nota===n?undefined:n)}><svg viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden="true"><circle cx="24" cy="24" r="21"/><path d="M17 18v2M31 18v2"/><path d={faces[i]}/></svg>{n}</button>)}</div>
   <section><h2>Ahora por partes</h2>{table(ATENCION)}</section>
   {doctors&&doctors.length>0&&<section><h2 id="q-doctor">¿Quién te atendió?</h2><div className="survey-options" role="group" aria-labelledby="q-doctor">{doctors.map(d=>pill(d.nombre,data.doctor===d.id,()=>setData({...data,doctor:data.doctor===d.id?null:d.id})))}{pill('Prefiero no decirlo',data.doctor===undefined,()=>setData({...data,doctor:data.doctor===undefined?null:undefined}))}</div></section>}</>}
  {step===3&&<>{title('¿Qué te parecen las instalaciones?')}{table(LOCAL)}{write('local','¿Qué agregarías o cambiarías del local? Escribe tu idea',3)}{ask(P.llegar)}</>}
  {step===4&&<>{title('Sobre tu visita')}{ask(P.espera)}{ask(P.precio)}{ask(P.volveria)}{ask(P.recomienda)}</>}
  {step===5&&<>{title(only?'Cuéntanos tu idea':'Con tus palabras')}{!only&&write('gusto','¿Qué fue lo que más te gustó?',4)}{write('idea',only?'Puede ser del local, de la atención o de lo que quieras':'¿Qué mejorarías? También puedes dejar cualquier otra idea',6)}<p className="survey-note">Para que siga siendo anónima, no escribas tu nombre ni tu teléfono.</p></>}
  </div>
  <footer>{hint&&<p role="alert">{hint}</p>}<button type="button" className="button" disabled={busy} onClick={()=>move(only?0:step-1)}>Atrás</button>{step<5?<button type="button" className="button primary" onClick={()=>step===2&&!data.answers.nota?setHint('Toca una carita para seguir. Lo demás puedes saltarlo.'):move(step+1)}>Seguir</button>:<button type="button" className="button primary" disabled={busy} onClick={()=>void send()}>{busy?'Enviando…':'Enviar'}</button>}</footer></main>;
}
