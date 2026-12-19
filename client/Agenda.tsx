import {Fragment,useState} from 'react';
import {ChevronLeft,ChevronRight,MessageCircle,Plus} from 'lucide-react';
import type {Row} from '../shared/modules';
import {type Option,go,useLoad,Notice,Empty,Loading,Header} from './ui';
// Agenda en calendario: día, semana (lunes a domingo) o mes, filtrable por doctor (RF-16).
export const iso=(d:Date)=>d.toLocaleDateString('en-CA');
export const addDays=(d:Date,n:number)=>{const x=new Date(d);x.setDate(x.getDate()+n);return x;};
export const weekStart=(d:Date)=>addDays(d,-((d.getDay()+6)%7));
export const weekDays=['Lun','Mar','Mié','Jue','Vie','Sáb','Dom'];
export function Agenda({canCreate,clinical,doctorView}:{canCreate:boolean;clinical:boolean;doctorView:boolean}){
 const [day,setDay]=useState(()=>new Date(iso(new Date())+'T12:00:00')),[doctor,setDoctor]=useState(''),[categoria,setCategoria]=useState(''),[mode,setMode]=useState<'dia'|'semana'|'mes'>(()=>window.innerWidth<760?'dia':'semana');
 const {data:doctors}=useLoad<Option[]>(doctorView?'':'/opciones/usuarios'),{data:categorias}=useLoad<Option[]>('/opciones/categorias-citas');
 // Horario de atención de la clínica (minutos desde medianoche), para pintar el día hora por hora.
 const {data:horario}=useLoad<{abre:number;cierra:number;almuerzo:number[];cerrados:string[]}>('/clinica/agenda/horario');
 const first=mode==='dia'?day:mode==='semana'?weekStart(day):weekStart(new Date(day.getFullYear(),day.getMonth(),1,12));
 const last=mode==='dia'?day:mode==='semana'?addDays(first,6):addDays(weekStart(new Date(day.getFullYear(),day.getMonth()+1,0,12)),6);
 const {data,error,loading}=useLoad<Row[]>('/clinica/agenda?'+new URLSearchParams({inicio:iso(first),fin:iso(last),...(doctor?{doctor}:{}),...(categoria?{categoria}:{})}));
 const byDay=new Map<string,Row[]>();for(const c of data||[])byDay.set(c.fecha,[...(byDay.get(c.fecha)||[]),c]);
 const move=(n:number)=>setDay(d=>mode==='dia'?addDays(d,n):mode==='semana'?addDays(d,7*n):new Date(d.getFullYear(),d.getMonth()+n,1,12));
 const open=(c:Row)=>go(clinical?'historial?id='+c.id_paciente:canCreate?'citas?editar='+c.id_cita:'citas?id_paciente='+c.id_paciente);
 const today=iso(new Date());
 const label=mode==='dia'?day.toLocaleDateString('es-PE',{weekday:'long',day:'numeric',month:'long',year:'numeric'}):mode==='semana'?first.toLocaleDateString('es-PE',{day:'numeric',month:'short'})+' – '+last.toLocaleDateString('es-PE',{day:'numeric',month:'short',year:'numeric'}):day.toLocaleDateString('es-PE',{month:'long',year:'numeric'});
 const title=label.charAt(0).toUpperCase()+label.slice(1);
 const chip=(c:Row,full=false)=><button type="button" key={c.id_cita} className={'agenda-chip state-'+String(c.estado).toLowerCase().replace(/[^a-z]/g,'')} style={c.color?{borderLeftColor:c.color}:undefined} onClick={()=>open(c)} title={[c.hora,c.paciente,c.doctor,c.motivo,c.estado].filter(Boolean).join(' · ')}><strong>{String(c.hora).slice(0,5)}{full&&'–'+hhmm(asMinutes(c.hora)+Number(c.duracion||30))}</strong> {c.paciente}{full&&<small>{doctorView?'':c.doctor+' · '}{c.motivo||'Consulta'} · {c.estado}</small>}</button>;
 // Recordatorio por WhatsApp: abre el chat con el mensaje ya escrito; lo envía la persona. Solo si el paciente tiene teléfono y la cita sigue en pie.
 const waLink=(c:Row)=>{const phone=String(c.telefono||'').replace(/\D/g,'');if(!phone||/Cancelada|No asisti|Atendida/.test(String(c.estado)))return'';
  const cuando=new Date(c.fecha+'T12:00:00').toLocaleDateString('es-PE',{weekday:'long',day:'numeric',month:'long'});
  return 'https://wa.me/'+(phone.length===9?'51'+phone:phone)+'?text='+encodeURIComponent('Hola '+c.paciente+', te recordamos tu cita del '+cuando+' a las '+String(c.hora).slice(0,5)+' con '+c.doctor+'.');};
 const hhmm=(n:number)=>String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0');
 const asMinutes=(hora:unknown)=>Number(String(hora).slice(0,2))*60+Number(String(hora).slice(3,5));
 const dayRow=(c:Row)=>{const wa=waLink(c);return <div className="agenda-day-row" key={c.id_cita}>{chip(c,true)}{wa&&<a className="button small" href={wa} target="_blank" rel="noreferrer" title="Recordar la cita por WhatsApp"><MessageCircle size={15}/>Recordar</a>}</div>;};
 // Vista de día hora por hora: cada media hora muestra sus citas, el almuerzo o un hueco libre para agendar.
 const hourGrid=(list:Row[])=>{
  const {abre,cierra,almuerzo,cerrados}=horario!;const rows=[];
  // Día cerrado (feriado o vacaciones): no se ofrece agendar, pero las citas que ya existan se siguen viendo.
  if(cerrados.includes(iso(day)))return <><p className="muted">La clínica no atiende este día.</p>{list.map(dayRow)}</>;
  for(let n=abre;n<cierra;n+=30){
   const here=list.filter(c=>{const m=asMinutes(c.hora);return m>=n&&m<n+30;}),lunch=n<almuerzo[1]&&n+30>almuerzo[0];
   // Una cita larga ocupa también las franjas siguientes: ahí no se ofrece agendar.
   const ocupado=list.some(c=>{const m=asMinutes(c.hora);return m<n+30&&m+Number(c.duracion||30)>n;});
   rows.push(<Fragment key={n}><div className="agenda-hour">{hhmm(n)}</div><div className={'agenda-slot'+(lunch?' lunch':'')}>
    {here.length?here.map(dayRow):ocupado?<span className="muted">(continúa)</span>:lunch?<span className="muted">Almuerzo</span>:canCreate?<button type="button" className="agenda-free" onClick={()=>go('citas?crear=1&fecha='+iso(day)+'&hora='+hhmm(n))}>Libre · agendar</button>:null}
   </div></Fragment>);
  }
  // Citas que quedaron fuera del horario actual de la clínica: se muestran igual para no esconderlas.
  const fuera=list.filter(c=>asMinutes(c.hora)<abre||asMinutes(c.hora)>=cierra);
  return <><div className="agenda-hours">{rows}</div>{fuera.length>0&&<div className="agenda-outside"><h3>Fuera del horario de atención</h3>{fuera.map(dayRow)}</div>}</>;
 };
 const days:Date[]=[];for(let d=first;iso(d)<=iso(last);d=addDays(d,1))days.push(d);
 return <><Header heading="Agenda clínica" description="Citas por día, semana o mes.">{canCreate&&<button className="button primary" onClick={()=>go('citas?crear=1')}><Plus size={16}/>Nueva cita</button>}</Header>
  <section className="card">
   <div className="agenda-toolbar">
    <div className="agenda-nav"><button type="button" className="icon-btn" aria-label="Anterior" onClick={()=>move(-1)}><ChevronLeft size={18}/></button><button type="button" className="button small" onClick={()=>setDay(new Date(today+'T12:00:00'))}>Hoy</button><button type="button" className="icon-btn" aria-label="Siguiente" onClick={()=>move(1)}><ChevronRight size={18}/></button><h2>{title}</h2></div>
    <div className="agenda-filters"><div className="segmented" role="group" aria-label="Vista">{([['dia','Día'],['semana','Semana'],['mes','Mes']] as const).map(([k,t])=><button type="button" key={k} className={mode===k?'active':''} aria-pressed={mode===k} onClick={()=>setMode(k)}>{t}</button>)}</div>
     {!doctorView&&<select aria-label="Doctor" value={doctor} onChange={e=>setDoctor(e.target.value)}><option value="">Todos los doctores</option>{doctors?.map(d=><option key={d.id} value={d.id}>{d.label}</option>)}</select>}
     <select aria-label="Categoría" value={categoria} onChange={e=>setCategoria(e.target.value)}><option value="">Todas las categorías</option>{categorias?.map(c=><option key={c.id} value={c.id}>{c.label}</option>)}</select></div>
   </div>
   <Notice error={error}/>
   {loading&&!data?<Loading/>:mode==='dia'?(horario?hourGrid(byDay.get(iso(day))||[]):!(byDay.get(iso(day))||[]).length?<Empty>No hay citas este día.</Empty>:<div className="agenda-day">{(byDay.get(iso(day))||[]).map(dayRow)}</div>)
   :<div className={'agenda-grid '+mode}>{weekDays.map(w=><div key={w} className="agenda-weekday">{w}</div>)}{days.map(d=>{const key=iso(d),list=byDay.get(key)||[],outside=mode==='mes'&&d.getMonth()!==day.getMonth(),max=mode==='mes'?3:20;return <div key={key} className={'agenda-cell'+(key===today?' today':'')+(outside?' outside':'')+(list.length?'':' empty')}>
     <button type="button" className="agenda-date" onClick={()=>{setDay(new Date(key+'T12:00:00'));setMode('dia');}} aria-label={'Ver el '+d.toLocaleDateString('es-PE',{day:'numeric',month:'long'})}><span className="agenda-wd">{weekDays[(d.getDay()+6)%7]}</span>{d.getDate()}</button>
     {list.slice(0,max).map(c=>chip(c))}{list.length>max&&<button type="button" className="agenda-more" onClick={()=>{setDay(new Date(key+'T12:00:00'));setMode('dia');}}>+{list.length-max} más</button>}
    </div>;})}</div>}
   {data&&<p className="muted agenda-count">{data.length} cita{data.length===1?'':'s'} en este periodo</p>}
  </section></>;
}
