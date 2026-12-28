import {useEffect,useState,type FormEvent} from 'react';
import {Check,Search} from 'lucide-react';
import {api} from './api';
import type {Row} from '../shared/modules';
import {enumValues} from '../shared/modules';
import type {EstadoInvitado} from '../shared/guests';
import {type Option,type User,go,useLoad,Notice,Empty,Loading,Header,backToFile,capital,localIso} from './ui';
// La pestaña muestra cuántos quedan: se le avisa cuando la lista cambia.
const changed=()=>window.dispatchEvent(new Event('invitados'));
const digits=(v:unknown)=>String(v||'').replace(/\D/g,'');
const fullName=(p:Row)=>[p.nombre,p.apellido].filter(Boolean).join(' ');
const longDay=(f:unknown)=>new Date(String(f).slice(0,10)+'T12:00:00').toLocaleDateString('es-PE',{weekday:'long',day:'numeric',month:'long'}).replace(',','');
const join=(list:string[])=>list.length<2?list.join(''):list.slice(0,-1).join(', ')+' y '+list[list.length-1];
type Horario={cerrados:string[]};
type Props={user:User;filter:URLSearchParams};
/** Nueva cita en una sola página, para un paciente registrado o para alguien que solo dejó su nombre y teléfono. */
export function NewAppointment(props:Props){const [round,setRound]=useState(0);return <AppointmentForm key={round} {...props} filter={round?new URLSearchParams():props.filter} again={()=>setRound(n=>n+1)}/>;}
function AppointmentForm({user,filter,again}:Props&{again:()=>void}){
 const own=user.rol==='Doctor',back=filter.get('volver'),returning=back&&backToFile.test(back)?back:'',known=filter.get('id_paciente')||'',request=filter.get('solicitud')||'';
 const [guest,setGuest]=useState(Boolean(request||filter.get('invitado'))),[patient,setPatient]=useState<Row|null>(null),[query,setQuery]=useState(''),[results,setResults]=useState<{term:string;rows:Row[]}|null>(null),[name,setName]=useState(''),[phone,setPhone]=useState(''),[owners,setOwners]=useState<Row[]>([]);
 const [doctor,setDoctor]=useState(own?String(user.id_usuario):filter.get('id_doctor')||''),[reason,setReason]=useState(''),[category,setCategory]=useState('');
 const [day,setDay]=useState(filter.get('fecha')||''),[hour,setHour]=useState(filter.get('hora')||''),[slots,setSlots]=useState<{hora:string;disponible:boolean}[]|null>(null),[every15,setEvery15]=useState(false),[version,setVersion]=useState(0);
 const [months,setMonths]=useState(''),[times,setTimes]=useState('6'),[error,setError]=useState(''),[busy,setBusy]=useState(false),[done,setDone]=useState<{id_paciente:number;omitidas:string[]}|null>(null);
 const {data:doctors,error:doctorsError,retry:retryDoctors}=useLoad<Option[]>(own?'':'/opciones/usuarios'),{data:categories}=useLoad<Option[]>('/opciones/categorias-citas'),{data:horario}=useLoad<Horario>('/clinica/agenda/horario');
 useEffect(()=>{if(known)api<Row>('/recursos/pacientes/'+encodeURIComponent(known)).then(setPatient).catch(e=>setError(e.message));
  if(request)api<Row>('/recursos/solicitudes/'+encodeURIComponent(request)).then(r=>{setName(r.nombre);setPhone(digits(r.telefono));setReason(r.mensaje||'');}).catch(e=>setError(e.message));},[]);
 const term=query.trim();
 useEffect(()=>{if(guest||patient||term.length<2)return;let alive=true;const timer=setTimeout(()=>{api<{data:Row[]}>('/recursos/pacientes?'+new URLSearchParams({q:term,size:'6',invitados:'1'})).then(r=>{if(alive)setResults({term,rows:r.data});}).catch(e=>{if(alive)setError(e.message);});},250);return()=>{alive=false;clearTimeout(timer);};},[term,guest,patient]);
 // Si el teléfono ya es de alguien, se ofrece usar a esa persona antes de crear otra.
 useEffect(()=>{setOwners([]);if(!guest||phone.length<9)return;let alive=true;const timer=setTimeout(()=>{api<{data:Row[]}>('/recursos/pacientes?'+new URLSearchParams({q:phone.slice(-9),size:'5',invitados:'1'})).then(r=>{if(alive)setOwners(r.data.filter(p=>digits(p.telefono).slice(-9)===phone.slice(-9)));}).catch(()=>{});},300);return()=>{alive=false;clearTimeout(timer);};},[phone,guest]);
 useEffect(()=>{setSlots(null);if(!doctor||!day)return;let alive=true;api('/clinica/citas/horarios?'+new URLSearchParams({doctor,fecha:day,...(category?{categoria:category}:{})})).then(r=>{if(alive)setSlots(r);}).catch(e=>{if(alive)setError(e.message);});return()=>{alive=false;};},[doctor,day,category,version]);
 const today=localIso(),now=new Date().toTimeString().slice(0,5);
 const free=(slots||[]).filter(s=>s.disponible&&(day!==today||s.hora>=now)).map(s=>s.hora),picked=free.includes(hour)?hour:'';
 const shown=every15?free:free.filter(h=>/:(00|30)$/.test(h)||h===picked);
 const days:string[]=[];for(let n=0;days.length<6&&n<30;n++){const d=new Date();d.setDate(d.getDate()+n);const key=localIso(d);if(!horario?.cerrados.includes(key))days.push(key);}
 const who=guest?name.trim():patient?fullName(patient):'',doctorName=own?'contigo':doctors?.find(d=>String(d.id)===doctor)?.label;
 const missing=[!who&&(guest?'su nombre':'el paciente'),guest&&phone.length<6&&'su teléfono',!doctor&&'el doctor',!day?'el día':!picked&&'la hora'].filter(Boolean) as string[];
 const use=(p:Row)=>{setPatient(p);setGuest(false);setQuery('');setResults(null);setError('');};
 async function submit(e:FormEvent){e.preventDefault();if(busy||missing.length)return;setBusy(true);setError('');
  const cita={id_doctor:Number(doctor),fecha:day,hora:picked,motivo:reason.trim(),id_categoria_cita:category||null,estado:'Pendiente',...(months?{repetir_meses:months,repetir_veces:times}:{})};
  try{const r=guest?await api('/invitados','POST',{...cita,nombre:name,telefono:phone}):await api('/recursos/citas','POST',{...cita,id_paciente:patient!.id_paciente});
   if(returning&&!r.omitidas?.length)go(returning);else{setDone({id_paciente:guest?r.id_paciente:patient!.id_paciente,omitidas:r.omitidas||[]});window.scrollTo(0,0);}}
  catch(err){setError((err as Error).message);setVersion(v=>v+1);}finally{setBusy(false);}}
 const summary=<><strong>{capital(longDay(day))} a las {picked}</strong>{doctorName?', '+(own?doctorName:'con '+doctorName):''}</>;
 if(done)return <><Header heading="Cita guardada" description=""/><section className="soft-panel guest-done" role="status"><h2><Check size={20}/>{who} ya tiene su cita</h2><p>{summary}.</p>
  {guest&&<p>Quedó en la lista de invitados. Cuando venga pueden atenderlo así, y registrar sus datos después.</p>}
  {done.omitidas.length>0&&<p>Estas repeticiones no se agendaron porque el horario está ocupado o el doctor no atiende: {join(done.omitidas.map(longDay))}. Agéndalas a mano.</p>}
  <div className="guest-actions">{returning?<button type="button" className="button primary" onClick={()=>go(returning)}>Volver a su ficha</button>:<a className="button primary" href="#agenda">Ver la agenda</a>}{guest&&<a className="button" href="#invitados">Ver invitados</a>}<button type="button" className="button" onClick={again}>Crear otra cita</button></div></section></>;
 const pill=(on:boolean,text:React.ReactNode,pick:()=>void,key:string|number)=><button type="button" key={key} aria-pressed={on} onClick={pick}>{text}</button>;
 return <><Header heading="Nueva cita" description=""/><Notice error={doctorsError} retry={retryDoctors}/><form className="file-grid new-visit" onSubmit={submit}><div className="file-main">
  <section><h2>¿Para quién?</h2><div className="list-pills" role="group" aria-label="Para quién es la cita">{pill(!guest,'Ya es paciente',()=>setGuest(false),'p')}{pill(guest,'Invitado',()=>setGuest(true),'i')}</div>
   {guest?<><div className="form-grid"><label>Nombre y apellido<input required maxLength={120} autoComplete="off" value={name} onChange={e=>setName(e.target.value)}/></label><label>Teléfono o WhatsApp<input required inputMode="tel" minLength={6} maxLength={15} autoComplete="off" value={phone} onChange={e=>setPhone(digits(e.target.value))}/></label></div>
     {owners.map(p=><div className="guest-match" key={p.id_paciente} role="status"><p>Ese teléfono es de {fullName(p)}, que ya {p.invitado?'está en la lista de invitados':'es paciente'}.</p><button type="button" className="button" onClick={()=>use(p)}>Usar a {p.nombre}</button></div>)}
     <p className="muted">Con esto basta para darle la cita. El resto de sus datos se pide cuando venga.</p></>
   :patient?<div className="guest-match"><p><strong>{fullName(patient)}</strong>{patient.invitado?', invitado':patient.dni?', DNI '+patient.dni:''}</p><button type="button" className="button" onClick={()=>setPatient(null)}>Cambiar</button></div>
   :known&&!error?<p className="muted" role="status">Buscando sus datos…</p>
   :<><div className="search-box"><Search size={18}/><input type="search" aria-label="Buscar al paciente por nombre, DNI o teléfono" placeholder="Nombre, DNI o teléfono" value={query} onChange={e=>setQuery(e.target.value)} onKeyDown={e=>{if(e.key==='Enter')e.preventDefault();}}/></div>
     {term.length>=2&&(results?.term!==term?<p className="muted" role="status">Buscando…</p>:!results.rows.length?<div className="guest-match"><p>Nadie coincide con «{term}».</p><button type="button" className="button" onClick={()=>{if(/^\d+$/.test(term))setPhone(term);else setName(term);setGuest(true);}}>Darle cita como invitado</button></div>
      :<div className="found-list">{results.rows.map(p=><button type="button" className="button" key={p.id_paciente} onClick={()=>use(p)}>{fullName(p)}<small>{p.invitado?'Invitado, '+p.telefono:'DNI '+(p.dni||'pendiente')}</small></button>)}</div>)}</>}</section>
  <section><h2>{own?'¿Para qué?':'¿Con quién y para qué?'}</h2>{own?<p className="muted">La cita queda contigo. Si es con otro doctor, la agenda Recepción.</p>:doctors&&<div className="list-pills" role="group" aria-label="Doctor">{doctors.map(d=>pill(String(d.id)===doctor,d.label,()=>setDoctor(String(d.id)),d.id))}</div>}
   <div className="form-grid"><label>Motivo<input maxLength={500} autoComplete="off" value={reason} onChange={e=>setReason(e.target.value)}/></label><label>Tipo de cita<select value={category} onChange={e=>setCategory(e.target.value)}><option value="">Sin elegir (30 minutos)</option>{categories?.filter(c=>!c.oculta).map(c=><option key={c.id} value={c.id}>{c.label}</option>)}</select></label></div></section>
  <section><h2>¿Cuándo?</h2><div className="list-pills" role="group" aria-label="Día">{days.map(d=>pill(d===day,d===today?'Hoy':capital(new Date(d+'T12:00:00').toLocaleDateString('es-PE',{weekday:'short',day:'numeric'})),()=>setDay(d),d))}</div>
   <label className="other-day">Otro día<input type="date" value={day} onChange={e=>setDay(e.target.value)}/></label>
   {!doctor||!day?<p className="muted">Elige {!doctor?'el doctor':'el día'} para ver las horas libres.</p>:!slots?(!error&&<p className="muted" role="status">Buscando las horas libres…</p>):!free.length?<p>{horario?.cerrados.includes(day)?'La clínica no atiende ese día.':'No quedan horas libres ese día. Prueba con otro.'}</p>
   :<><h3 className="free-title">Horas libres del {longDay(day)}</h3><div className="list-pills hours" role="group" aria-label="Hora">{shown.map(h=>pill(h===picked,h,()=>setHour(h),h))}</div>{free.length>shown.length&&<button type="button" className="text-link" onClick={()=>setEvery15(true)}>Ver cada 15 minutos</button>}</>}</section>
  <section><h2>¿Se repite?</h2><div className="list-pills" role="group" aria-label="Repetición">{[['','No'],['semana','Cada semana'],['1','Cada mes'],['3','Cada 3 meses'],['6','Cada 6 meses']].map(([v,t])=>pill(months===v,t,()=>setMonths(v),v))}</div>{months&&<label className="other-day">Total de citas<input type="number" min={2} max={12} required value={times} onChange={e=>setTimes(e.target.value)}/></label>}</section>
 </div><aside className="file-side"><section className="soft-panel"><h2>{who||(guest?'Invitado':'Tu cita nueva')}</h2>
  {day&&picked&&<p>{summary}.</p>}{reason.trim()&&<p>{reason.trim()}</p>}{months&&<p>{times} citas, una cada {months==='semana'?'semana':months==='1'?'mes':months+' meses'}.</p>}{missing.length>0&&<p>Falta {join(missing)}.</p>}
  <Notice error={error}/><button className="button primary" disabled={busy||missing.length>0}>{busy?'Guardando…':'Guardar cita'}</button></section></aside></form></>;
}
const states:Record<EstadoInvitado,[string,string]>={registrar:['Falta registrar',''],por_venir:['Por venir','good'],no_vino:['No vino','bad']};
export function Guests({own,clinical}:{own:boolean;clinical:boolean}){
 const [version,setVersion]=useState(0),[success,setSuccess]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(0);
 const {data,error:loadError,loading,retry}=useLoad<Row[]>('/invitados',[version]);
 const visit=(g:Row)=>!g.fecha?'Sin cita':(g.situacion==='registrar'?'Vino el ':g.estado_cita==='Cancelada'?'Canceló la del ':g.situacion==='no_vino'?'No vino el ':'Viene el ')+longDay(g.fecha)+' a las '+String(g.hora).slice(0,5);
 async function remove(g:Row){setBusy(g.id_paciente);setError('');setSuccess('');try{await api('/invitados/'+g.id_paciente,'DELETE');setSuccess(fullName(g)+' ya no está en la lista. Sus citas se conservan.');changed();setVersion(v=>v+1);}catch(e){setError((e as Error).message);}finally{setBusy(0);}}
 return <><Header heading="Invitados" description=""><button type="button" className="button primary" onClick={()=>go('citas?crear=1&invitado=1')}>Dar cita a un invitado</button></Header>
  <p className="muted guests-intro">Tienen una cita{own?' contigo':''}, pero solo dejaron su nombre y teléfono. Ya pueden atenderse; registra sus datos cuando vengan.</p>
  <Notice error={error||loadError} retry={error?undefined:retry}/>{success&&<div className="success" role="status"><Check size={16}/>{success}</div>}
  {loading&&!data?<Loading text="Buscando a los invitados"/>:data&&(!data.length?<Empty>No hay invitados. Aparecen aquí cuando das una cita a alguien que todavía no es paciente.</Empty>:<><table className="plan-table settings-table"><thead><tr><th>Invitado</th><th>Su cita</th><th>Estado</th><th>Acciones</th></tr></thead><tbody>{data.map(g=>{const [text,tone]=states[g.situacion as EstadoInvitado];return <tr key={g.id_paciente}>
   <td><strong><a href={(clinical?'#historial?id=':'#datos-paciente?id=')+g.id_paciente}>{fullName(g)}</a></strong><small><a href={'tel:'+g.telefono}>{g.telefono}</a></small></td><td data-label="Su cita">{visit(g)}{(!own&&g.doctor||g.motivo)&&<small>{[!own&&g.doctor&&'Con '+g.doctor,g.motivo].filter(Boolean).join('. ')}</small>}</td><td data-label="Estado"><span className={'badge '+tone}>{text}</span></td>
   <td><div className="stock-actions">{g.situacion==='no_vino'?<button type="button" className="text-link" aria-label={'Quitar a '+fullName(g)} disabled={busy===g.id_paciente} onClick={()=>remove(g)}>Quitar</button>:<a className={'button'+(g.situacion==='registrar'?' primary':'')} aria-label={'Registrar a '+fullName(g)} href={'#invitados?id='+g.id_paciente}>Registrar</a>}</div></td></tr>;})}</tbody></table><p className="muted">{data.length===1?'1 invitado':data.length+' invitados'}.</p></>)}</>;
}
/** Completa los datos de un invitado para que quede como paciente. */
export function RegisterGuest({id,clinical}:{id:string;clinical:boolean}){
 const {data:g,error:loadError,loading,retry}=useLoad<Row>('/invitados/'+encodeURIComponent(id));
 const [form,setForm]=useState<Record<string,string>|null>(null),[error,setError]=useState(''),[owner,setOwner]=useState<Row|null>(null),[busy,setBusy]=useState(false),[done,setDone]=useState<{id:number;nombre:string;joined:boolean}|null>(null);
 useEffect(()=>{if(g)setForm({nombre:g.nombre,apellido:g.apellido,dni:'',telefono:g.telefono,fecha_nacimiento:'',sexo:'',direccion:'',correo:''});},[g]);
 if(done)return <><Header heading={done.joined?'Todo quedó en una sola ficha':done.nombre+' ya es paciente'} description=""/><section className="soft-panel guest-done" role="status"><p>{done.joined?'Sus citas y lo que se le hizo pasaron a la ficha de '+done.nombre+', que ya era paciente.':'Sus citas y su ficha siguen ahí. No hay que volver a escribir nada.'}</p><div className="guest-actions">{clinical&&<button type="button" className="button primary" onClick={()=>go('historial?id='+done.id)}>Ver su ficha</button>}<a className={'button'+(clinical?'':' primary')} href={'#citas?crear=1&id_paciente='+done.id}>Darle otra cita</a><a className="button" href="#invitados">Ver invitados</a></div></section></>;
 if(loading&&!g)return <Loading text="Buscando sus datos" shape="form"/>;
 if(!g||!form)return <><Header heading="Registrar invitado" description=""/><Notice error={loadError} retry={retry}/><a className="button" href="#invitados">Ver invitados</a></>;
 const set=(k:string)=>(e:{target:{value:string}})=>{setOwner(null);setForm({...form,[k]:k==='telefono'?digits(e.target.value):k==='dni'?e.target.value.replace(/[^\dA-Za-z]/g,''):e.target.value});};
 const labels:[string,string][]=[['nombre','Nombre'],['apellido','Apellido'],['dni','DNI'],['telefono','Teléfono'],['sexo','Sexo']],missing=labels.filter(([k])=>!form[k].trim());
 async function save(e:FormEvent){e.preventDefault();if(busy)return;setBusy(true);setError('');setOwner(null);try{await api('/invitados/'+id+'/registrar','POST',{...form,correo:form!.correo.trim()||null});setDone({id:Number(id),nombre:fullName(form!),joined:false});changed();window.scrollTo(0,0);}catch(err){setError((err as Error).message);setOwner((err as any).data?.existente||null);}finally{setBusy(false);}}
 async function unite(){if(busy||!owner)return;setBusy(true);setError('');try{await api('/invitados/'+id+'/unir','POST',{id_paciente:owner.id_paciente});setDone({id:owner.id_paciente,nombre:owner.nombre,joined:true});changed();window.scrollTo(0,0);}catch(err){setError((err as Error).message);}finally{setBusy(false);}}
 return <><Header heading={'Registrar a '+fullName(g)} description="Ya tenemos su nombre y teléfono. Pídele lo que falta."/><form className="file-grid" onSubmit={save}><div className="file-main">
  <section><h2>Sus datos</h2><div className="form-grid"><label>Nombre<input required maxLength={100} value={form.nombre} onChange={set('nombre')}/></label><label>Apellido<input required maxLength={100} value={form.apellido} onChange={set('apellido')}/></label>
   <label>DNI<input required maxLength={15} autoComplete="off" value={form.dni} onChange={set('dni')}/></label><label>Teléfono<input required inputMode="tel" maxLength={15} value={form.telefono} onChange={set('telefono')}/></label>
   <label>Fecha de nacimiento (opcional)<input type="date" max={localIso()} value={form.fecha_nacimiento} onChange={set('fecha_nacimiento')}/></label><label>Sexo<select required value={form.sexo} onChange={set('sexo')}><option value="">Elige</option>{enumValues.sexo.map(s=><option key={s}>{s}</option>)}</select></label>
   <label>Dirección (opcional)<input maxLength={255} autoComplete="off" value={form.direccion} onChange={set('direccion')}/></label><label>Correo (opcional)<input type="email" maxLength={100} autoComplete="off" value={form.correo} onChange={set('correo')}/></label></div></section>
  <section><h2>Lo que pasa a su ficha</h2><dl className="fact-lines">{g.fecha&&<div><dt>Cita</dt><dd>{capital(longDay(g.fecha))} a las {String(g.hora).slice(0,5)}{g.doctor?', con '+g.doctor:''}</dd></div>}{g.motivo&&<div><dt>Motivo</dt><dd>{g.motivo}</dd></div>}<div><dt>Invitado desde</dt><dd>{capital(longDay(g.fecha_registro))}</dd></div></dl></section>
 </div><aside className="file-side"><section className="soft-panel"><h2>{missing.length?'Todavía falta':'Todo listo'}</h2><p>{missing.length?join(missing.map(([,t])=>t==='DNI'?t:t.toLowerCase()))+'.':'Al guardar queda como paciente, con sus citas y su ficha.'}</p>
  <Notice error={error}/>{owner&&<><p>Si es la misma persona, junta todo en la ficha que ya tiene.</p><button type="button" className="button" disabled={busy} onClick={unite}>Juntar en su ficha</button></>}
  <button className="button primary" disabled={busy}>{busy?'Guardando…':'Registrar paciente'}</button></section></aside></form></>;
}
