import {useEffect,useState} from 'react';
import {ChevronLeft,ChevronRight,MessageCircle,Plus} from 'lucide-react';
import {repartirCarriles} from '../shared/agenda';
import type {Row} from '../shared/modules';
import {api} from './api';
import {type Option,go,useLoad,Notice,Loading,Header} from './ui';
// Agenda en calendario: día (una columna por doctor), semana (lunes a domingo) o mes, filtrable por doctor (RF-16).
export const iso=(d:Date)=>d.toLocaleDateString('en-CA');
export const addDays=(d:Date,n:number)=>{const x=new Date(d);x.setDate(x.getDate()+n);return x;};
export const weekStart=(d:Date)=>addDays(d,-((d.getDay()+6)%7));
export const weekDays=['Lun','Mar','Mié','Jue','Vie','Sáb','Dom'];
type Horario={abre:number;cierra:number;almuerzo:number[];cerrados:string[]};
const hhmm=(n:number)=>String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0');
const asMinutes=(hora:unknown)=>Number(String(hora).slice(0,2))*60+Number(String(hora).slice(3,5));
const capital=(s:string)=>s.charAt(0).toUpperCase()+s.slice(1);
const citas=(n:number)=>n+(n===1?' cita':' citas');
const vigentes=(list:Row[]=[])=>list.filter(c=>c.estado!=='Cancelada').length;
const stateClass=(c:Row)=>'agenda-chip state-'+String(c.estado).toLowerCase().replace(/[^a-z]/g,'');
const chipTitle=(c:Row)=>[String(c.hora).slice(0,5),c.paciente,c.doctor,c.motivo,c.estado,c.invitado&&'Invitado'].filter(Boolean).join(' · ');
// Recordatorio por WhatsApp: abre el chat con el mensaje ya escrito; lo envía la persona. Solo si el paciente tiene teléfono y la cita sigue en pie.
function waLink(c:Row){
 const phone=String(c.telefono||'').replace(/\D/g,'');if(!phone||/Cancelada|No asisti|Atendida/.test(String(c.estado)))return '';
 const cuando=new Date(c.fecha+'T12:00:00').toLocaleDateString('es-PE',{weekday:'long',day:'numeric',month:'long'});
 return 'https://wa.me/'+(phone.length===9?'51'+phone:phone)+'?text='+encodeURIComponent('Hola '+c.paciente+', te recordamos tu cita del '+cuando+' a las '+String(c.hora).slice(0,5)+' con '+c.doctor+'.');
}
export function Agenda({canCreate,clinical,doctorView,userId}:{canCreate:boolean;clinical:boolean;doctorView:boolean;userId?:number}){
 const [day,setDay]=useState(()=>new Date(iso(new Date())+'T12:00:00')),[doctor,setDoctor]=useState(''),[categoria,setCategoria]=useState(''),[mode,setMode]=useState<'dia'|'semana'|'mes'>('dia');
 const {data:doctors}=useLoad<Option[]>(doctorView?'':'/opciones/usuarios'),{data:categorias}=useLoad<Option[]>('/opciones/categorias-citas');
 // Horario de atención de la clínica (minutos desde medianoche).
 const {data:horario,error:horarioError,retry:retryHorario}=useLoad<Horario>('/clinica/agenda/horario');
 // El día también carga su semana, para la tira de días con sus citas.
 const first=mode==='mes'?weekStart(new Date(day.getFullYear(),day.getMonth(),1,12)):weekStart(day);
 const last=mode==='mes'?addDays(weekStart(new Date(day.getFullYear(),day.getMonth()+1,0,12)),6):addDays(first,6);
 const {data,error,loading,retry}=useLoad<Row[]>('/clinica/agenda?'+new URLSearchParams({inicio:iso(first),fin:iso(last),...(doctor?{doctor}:{}),...(categoria?{categoria}:{})}));
 const byDay=new Map<string,Row[]>();for(const c of data||[])byDay.set(c.fecha,[...(byDay.get(c.fecha)||[]),c]);
 const move=(n:number)=>setDay(d=>mode==='dia'?addDays(d,n):mode==='semana'?addDays(d,7*n):new Date(d.getFullYear(),d.getMonth()+n,1,12));
 const open=(c:Row)=>go(clinical?'historial?id='+c.id_paciente:canCreate?'citas?editar='+c.id_cita:'citas?id_paciente='+c.id_paciente);
 const showDay=(key:string)=>{setDay(new Date(key+'T12:00:00'));setMode('dia');};
 const today=iso(new Date()),sameMonth=first.getMonth()===last.getMonth();
 const title=mode==='dia'?capital(day.toLocaleDateString('es-PE',{weekday:'long',day:'numeric',month:'long'}).replace(',',''))
  :mode==='semana'?'Del '+first.toLocaleDateString('es-PE',sameMonth?{day:'numeric'}:{day:'numeric',month:'long'})+' al '+last.toLocaleDateString('es-PE',{day:'numeric',month:'long'})
  :capital(day.toLocaleDateString('es-PE',{month:'long',year:'numeric'}));
 const days:Date[]=[];for(let d=first;iso(d)<=iso(last);d=addDays(d,1))days.push(d);
 const long=(d:Date)=>d.toLocaleDateString('es-PE',{weekday:'long',day:'numeric',month:'long'});
 return <><Header heading={title} description="">{canCreate&&<button className="button primary" onClick={()=>go('citas?crear=1')}><Plus size={16}/>Nueva cita</button>}</Header>
  <div className="agenda-toolbar">
   <div className="segmented" role="group" aria-label="Vista">{([['dia','Día'],['semana','Semana'],['mes','Mes']] as const).map(([k,t])=><button type="button" key={k} className={mode===k?'active':''} aria-pressed={mode===k} onClick={()=>setMode(k)}>{t}</button>)}</div>
   <div className="agenda-nav"><button type="button" className="icon-btn" aria-label="Anterior" onClick={()=>move(-1)}><ChevronLeft size={20}/></button><button type="button" className="button small" onClick={()=>setDay(new Date(today+'T12:00:00'))}>Hoy</button><button type="button" className="icon-btn" aria-label="Siguiente" onClick={()=>move(1)}><ChevronRight size={20}/></button></div>
   <div className="agenda-filters">
    {!doctorView&&<select aria-label="Doctor" value={doctor} onChange={e=>setDoctor(e.target.value)}><option value="">Todos los doctores</option>{doctors?.map(d=><option key={d.id} value={d.id}>{d.label}</option>)}</select>}
    <select aria-label="Categoría" value={categoria} onChange={e=>setCategoria(e.target.value)}><option value="">Todas las categorías</option>{categorias?.map(c=><option key={c.id} value={c.id}>{c.label}</option>)}</select>
   </div>
  </div>
  <Notice error={error||horarioError} retry={()=>{if(error)retry();if(horarioError)retryHorario();}}/>
  {loading&&!data?<Loading text={mode==='dia'?'Abriendo la agenda del '+day.toLocaleDateString('es-PE',{day:'numeric',month:'long'}):'Abriendo la agenda'} shape="agenda"/>:!data?null:mode==='dia'?<>
   <div className="day-strip" role="group" aria-label="Días de la semana">{days.map(d=>{const key=iso(d),n=vigentes(byDay.get(key));return <button type="button" key={key} className={key===iso(day)?'active':''} aria-pressed={key===iso(day)} aria-label={long(d)+', '+citas(n)} onClick={()=>showDay(key)}><span>{weekDays[(d.getDay()+6)%7]}</span><strong>{d.getDate()}</strong><small>{horario?.cerrados.includes(key)?'Cerrado':<>{n}<i> {n===1?'cita':'citas'}</i></>}</small></button>;})}</div>
   {horario&&<DayView key={iso(day)} fecha={iso(day)} list={byDay.get(iso(day))||[]} horario={horario} canCreate={canCreate} open={open} stamp={data}
    doctors={doctorView?(userId?[{id:userId,label:'Mis citas'}]:[]):(doctors||[]).filter(d=>!doctor||String(d.id)===doctor)} ready={doctorView||Boolean(doctors)} single={doctorView}/>}
  </>:mode==='semana'?<div className="agenda-grid semana">{days.map(d=>{const key=iso(d),list=byDay.get(key)||[];return <div key={key} className={'agenda-cell'+(key===today?' today':'')}>
    <button type="button" className="agenda-date" onClick={()=>showDay(key)} aria-label={'Ver el '+long(d)}>{weekDays[(d.getDay()+6)%7]} {d.getDate()}</button>
    {list.map(c=><button type="button" key={c.id_cita} className={stateClass(c)} style={c.color?{borderLeftColor:c.color}:undefined} onClick={()=>open(c)} title={chipTitle(c)}><span><strong>{String(c.hora).slice(0,5)}</strong> {c.paciente}</span></button>)}
    {!list.length&&<span className="muted">{horario?.cerrados.includes(key)?'Cerrado':'Sin citas'}</span>}
   </div>;})}</div>
  :<div className="month-grid">{weekDays.map(w=><div key={w} className="agenda-weekday" aria-hidden="true">{w}</div>)}{days.map(d=>{const key=iso(d);if(d.getMonth()!==day.getMonth())return <span key={key} aria-hidden="true"/>;
    const n=vigentes(byDay.get(key)),text=horario?.cerrados.includes(key)?'Cerrado':n?citas(n):key<today?'Sin citas':'Libre';
    return <button type="button" key={key} className={'month-day load-'+Math.min(4,Math.ceil(n/2))+(key===today?' today':'')} aria-label={long(d)+', '+text} onClick={()=>showDay(key)}><strong>{d.getDate()}</strong><small>{text}</small>{n>0&&<b aria-hidden="true">{n}</b>}</button>;})}</div>}
 </>;
}
const SLOT=52; // alto en píxeles de media hora
/** Día hora por hora, con una columna por doctor, la hora actual y al lado lo que falta confirmar y los espacios libres. */
function DayView({fecha,list,horario,doctors,ready,single,canCreate,open,stamp}:{fecha:string;list:Row[];horario:Horario;doctors:Option[];ready:boolean;single:boolean;canCreate:boolean;open:(c:Row)=>void;stamp:unknown}){
 const [free,setFree]=useState<Record<string,string[]>|null>(null),[,tick]=useState(0);
 useEffect(()=>{const t=setInterval(()=>tick(n=>n+1),60000);return()=>clearInterval(t);},[]);
 const ids=doctors.map(d=>d.id).join(',');
 // Los espacios libres los decide el servidor: respeta el turno de cada doctor, el almuerzo y los días cerrados.
 useEffect(()=>{if(!ready)return;let active=true;
  Promise.all(ids.split(',').filter(Boolean).map(async id=>[id,await api<{hora:string;disponible:boolean}[]>('/clinica/citas/horarios?'+new URLSearchParams({doctor:id,fecha})).then(r=>r.filter(s=>s.disponible).map(s=>s.hora)).catch(()=>[] as string[])] as const))
   .then(r=>{if(active)setFree(Object.fromEntries(r));});
  return()=>{active=false;};},[ids,fecha,ready,stamp]);
 if(!free)return <Loading text="Buscando las horas libres" shape="columns"/>;
 const closed=horario.cerrados.includes(fecha);
 const columns=[...doctors];for(const c of list)if(!columns.some(d=>Number(d.id)===Number(c.id_doctor)))columns.push({id:c.id_doctor,label:c.doctor});
 // Quien no atiende ese día no ocupa una columna.
 const shown=columns.filter(d=>free[d.id]?.length||list.some(c=>Number(c.id_doctor)===Number(d.id)));
 const span=list.map(c=>{const inicio=asMinutes(c.hora);return {c,inicio,fin:inicio+Number(c.duracion||30)};});
 // El día se estira si hay citas fuera del horario actual, para no esconderlas.
 const from=Math.floor(Math.min(horario.abre,...span.map(s=>s.inicio))/60)*60,to=Math.ceil(Math.max(horario.cierra,...span.map(s=>s.fin))/60)*60;
 const y=(n:number)=>(n-from)/30*SLOT,now=new Date(),minute=now.getHours()*60+now.getMinutes(),isToday=fecha===iso(now),past=fecha<iso(now);
 const hours:number[]=[];for(let n=from;n<to;n+=60)hours.push(n);
 const pending=list.filter(c=>c.estado==='Pendiente'),confirmed=list.filter(c=>c.estado==='Confirmada'&&waLink(c));
 const reminder=(c:Row)=>{const wa=waLink(c);return <li key={c.id_cita}><strong>{c.paciente}</strong><small>A las {String(c.hora).slice(0,5)}{single?'':' con '+c.doctor}</small>{wa?!past&&<a className="button small" href={wa} target="_blank" rel="noreferrer"><MessageCircle size={15}/>Recordar por WhatsApp</a>:<small>Sin teléfono registrado</small>}</li>;};
 const next=past?[]:shown.map(d=>({d,horas:(free[d.id]||[]).filter(h=>/:(00|30)$/.test(h)&&(!isToday||asMinutes(h)>minute)).slice(0,3)})).filter(x=>x.horas.length);
 const book=(d:Option,hora:string)=>go('citas?crear=1&fecha='+fecha+'&hora='+hora+'&id_doctor='+d.id);
 return <div className="day-layout">
  <div>{closed&&<p className="agenda-closed">La clínica no atiende este día.</p>}
  {!shown.length?!closed&&<p className="agenda-closed">Ningún doctor atiende este día.</p>:<div className="day-board" tabIndex={0} role="region" aria-label="Citas del día hora por hora"><div className="day-columns" style={{gridTemplateColumns:`56px repeat(${shown.length},minmax(148px,1fr))`}}>
   <span className="day-corner"/>{shown.map(d=><h2 key={d.id} className="day-doctor">{d.label}</h2>)}
   <div className="day-hours" style={{height:y(to)}}>{hours.map(n=><span key={n} style={{top:y(n)}}>{hhmm(n)}</span>)}{isToday&&minute>=from&&minute<to&&<b style={{top:y(minute)}}>{hhmm(minute)}</b>}</div>
   {shown.map(d=><div key={d.id} className="day-column" style={{height:y(to),backgroundSize:`100% ${SLOT*2}px`}}>
    {!closed&&horario.almuerzo[1]>horario.almuerzo[0]&&<div className="day-lunch" style={{top:y(horario.almuerzo[0]),height:y(horario.almuerzo[1])-y(horario.almuerzo[0])}}>Almuerzo</div>}
    {canCreate&&(free[d.id]||[]).filter(h=>/:(00|30)$/.test(h)).map(h=><button type="button" key={h} className="day-free" style={{top:y(asMinutes(h)),height:SLOT}} aria-label={'Agendar a las '+h+(single?'':' con '+d.label)} onClick={()=>book(d,h)}><Plus size={14}/>{h}</button>)}
    {isToday&&minute>=from&&minute<to&&<div className="day-now" style={{top:y(minute)}}/>}
    {repartirCarriles(span.filter(s=>Number(s.c.id_doctor)===Number(d.id))).map(({c,inicio,fin,carril,carriles})=><button type="button" key={c.id_cita} className={stateClass(c)+(fin-inicio<30?' short':'')} title={chipTitle(c)} onClick={()=>open(c)}
     style={{top:y(inicio)+1,height:Math.max(24,y(fin)-y(inicio)-2),left:`calc(${carril/carriles*100}% + 4px)`,width:`calc(${100/carriles}% - 8px)`,...(c.color?{borderLeftColor:c.color}:{})}}><strong>{String(c.hora).slice(0,5)} {c.paciente}</strong><small>{c.invitado?'Invitado, ':''}{c.motivo||'Consulta'}, {String(c.estado).toLowerCase()}</small></button>)}
   </div>)}
  </div></div>}</div>
  <aside className="day-side">
   <section><h2>Sin confirmar</h2>{pending.length?<><p className="muted">El mensaje se abre escrito en WhatsApp. Tú lo envías.</p><ul className="day-reminders">{pending.map(reminder)}</ul></>:<p className="muted">No hay citas por confirmar este día.</p>}
    {!past&&confirmed.length>0&&<details><summary>Recordar a los confirmados ({confirmed.length})</summary><ul className="day-reminders">{confirmed.map(reminder)}</ul></details>}</section>
   {next.length>0&&<section className="day-next"><h2>Próximos espacios libres</h2>{next.map(({d,horas})=><div key={d.id}>{!single&&<strong>{d.label}</strong>}<div>{horas.map(h=>canCreate?<button type="button" className="button small" key={h} onClick={()=>book(d,h)} aria-label={'Agendar a las '+h+' con '+d.label}>{h}</button>:<span key={h}>{h}</span>)}</div></div>)}</section>}
  </aside>
 </div>;
}
