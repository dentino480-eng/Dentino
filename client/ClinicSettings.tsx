import {useEffect,useState,type FormEvent} from 'react';
import {Check,ExternalLink,X} from 'lucide-react';
import {api} from './api';
import {BrandMark} from './BrandMark';
import {setSeason,Snow} from './Season';
import {Header,Loading,Notice,date,localIso} from './ui';
type Block={clave:string;titulo:string;contenido:string};
type Mail={configurado:boolean;enviados:number;pendientes:number;fallidos:number;ultimos_fallidos?:{asunto:string;destinatario:string;intentos:number;ultimo_error?:string}[]};
const digits=/^(ruc|telefono|whatsapp)$/;
// Datos de la clínica, horario de la agenda y textos de la página pública (portada y hasta seis servicios), con un solo botón para guardar.
export function ClinicSettings(){
 const [values,setValues]=useState<Record<string,string>|null>(null),[blocks,setBlocks]=useState<Block[]|null>(null),[mail,setMail]=useState<Mail|null>(null),[closed,setClosed]=useState(''),[dirty,setDirty]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[saved,setSaved]=useState(false),[attempt,setAttempt]=useState(0);
 useEffect(()=>{let active=true;Promise.all([api<Record<string,string>>('/configuracion'),api<Block[]>('/configuracion/pagina')]).then(([v,b])=>{if(active){setValues(v);setBlocks(b);}}).catch(e=>{if(active)setError(e.message);});api<Mail>('/correo/estado').then(m=>{if(active)setMail(m);}).catch(()=>{});return()=>{active=false;};},[attempt]);
 // Avisa antes de cerrar la pestaña con cambios sin guardar.
 useEffect(()=>{if(!dirty)return;const warn=(e:BeforeUnloadEvent)=>e.preventDefault();window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn);},[dirty]);
 const touch=()=>{setSaved(false);setDirty(true);};
 const set=(key:string,value:string)=>{touch();setValues(v=>({...v,[key]:digits.test(key)?value.replace(/\D/g,''):value}));};
 const edit=(clave:string,field:'titulo'|'contenido',value:string)=>{touch();setBlocks(list=>list!.map(b=>b.clave===clave?{...b,[field]:value}:b));};
 async function save(e:FormEvent){e.preventDefault();if(busy||!values||!blocks)return;setBusy(true);setError('');setSaved(false);
  try{setValues(await api<Record<string,string>>('/configuracion','PUT',values));await api('/configuracion/pagina','PUT',blocks);setSaved(true);setDirty(false);}catch(err){setError((err as Error).message);}finally{setBusy(false);}}
 // El interruptor se guarda solo: no espera al botón ni toca los demás cambios sin guardar.
 async function toggleSeason(){if(busy||!values)return;const temporada=values.temporada?'':'navidad';setBusy(true);setError('');try{await api('/configuracion','PUT',{temporada});setValues(v=>({...v,temporada}));setSeason(temporada);}catch(err){setError((err as Error).message);}finally{setBusy(false);}}
 if(!values||!blocks)return <><Header heading="Clínica" description=""/><Notice error={error} retry={()=>{setError('');setAttempt(n=>n+1);}}/>{!error&&<Loading text="Abriendo los datos de la clínica" shape="form"/>}</>;
 const input=(key:string,text:string,help='',props:React.InputHTMLAttributes<HTMLInputElement>={})=><label key={key}>{text}<input value={values[key]||''} maxLength={250} inputMode={digits.test(key)?'numeric':undefined} onChange={e=>set(key,e.target.value)} {...props}/>{help&&<small>{help}</small>}</label>;
 const days=(values.dias_cerrados||'').split(',').map(d=>d.trim()).filter(Boolean).sort(),setDays=(list:string[])=>set('dias_cerrados',[...new Set(list)].sort().join(','));
 const hero=blocks.find(b=>b.clave==='hero_titulo'),services=blocks.filter(b=>b.clave!=='hero_titulo');
 return <><Header heading="Clínica" description="Lo que dejes vacío no aparece en tu página ni en los comprobantes."/>
  <form className="file-grid settings-form" onSubmit={save}><div className="file-main">
   <section><h2>Decoración de temporada</h2><p className="muted">Viste tu página y el sistema para una fecha especial. Las fichas, la caja y los comprobantes siguen igual.</p>
    <div className="season-row"><BrandMark size={44} festive/><div><strong id="season-navidad">Navidad</strong><small>Gorro en el logo, luces en la foto y copos de nieve</small></div><button type="button" role="switch" className="switch" aria-checked={Boolean(values.temporada)} aria-labelledby="season-navidad" disabled={busy} onClick={toggleSeason}><i/></button></div>
    <p className="muted" role="status">{values.temporada?'Encendida. Los demás la ven al abrir o recargar.':'Apagada. Se ve el diseño de siempre.'}</p></section>
   <section><h2>Datos de la clínica</h2><div className="form-grid">{input('razon_social','Razón social','Sale en los comprobantes')}{input('ruc','RUC','11 dígitos')}{input('direccion','Dirección')}{input('telefono','Teléfono')}{input('whatsapp','WhatsApp','Con código de país: 51987654321. Activa el botón en tu página')}{input('correo','Correo','',{type:'email'})}</div></section>
   <section><h2>Horario de la agenda</h2><div className="form-grid hours">{input('agenda_inicio','Abre','Vacío: 09:00',{type:'time'})}{input('agenda_fin','Cierra','Vacío: 20:00',{type:'time'})}{input('almuerzo_inicio','Almuerzo desde','Vacío: 13:00',{type:'time'})}{input('almuerzo_fin','Hasta','Vacío: 14:00',{type:'time'})}</div>
    <div className="form-grid"><label className="full">Horario que lee el paciente<input value={values.horario||''} maxLength={200} onChange={e=>set('horario',e.target.value)}/><small>Escríbelo como quieras que salga en tu página</small></label></div>
    <div className="closed-days"><label>Días que no atiendes<input type="date" min={localIso()} value={closed} onChange={e=>setClosed(e.target.value)}/></label><button type="button" className="button" disabled={!closed} onClick={()=>{setDays([...days,closed]);setClosed('');}}>Añadir día</button>
     {days.length>0&&<ul>{days.map(d=><li key={d}>{date(d)}<button type="button" className="icon-btn" aria-label={'Quitar el '+date(d)} onClick={()=>setDays(days.filter(x=>x!==d))}><X size={16}/></button></li>)}</ul>}<p className="muted">Feriados y vacaciones. Esos días la agenda no ofrece horarios.</p></div></section>
   <section><h2>Portada de tu página</h2>{hero&&<div className="stack-form"><label>Título<input value={hero.titulo} maxLength={120} required onChange={e=>edit(hero.clave,'titulo',e.target.value)}/></label><label>Texto<textarea value={hero.contenido} maxLength={400} rows={3} onChange={e=>edit(hero.clave,'contenido',e.target.value)}/></label></div>}</section>
   <section><h2>Servicios de tu página</h2><p className="muted">Deja vacío el título de un servicio para que no salga.</p>{services.map((b,i)=><details key={b.clave} className="service-row"><summary><strong>{b.titulo||'Servicio '+(i+1)}</strong>{!b.titulo&&<span>No se muestra</span>}</summary><div className="stack-form"><label>Título<input value={b.titulo} maxLength={120} onChange={e=>edit(b.clave,'titulo',e.target.value)}/></label><label>Descripción<textarea value={b.contenido} maxLength={400} rows={3} onChange={e=>edit(b.clave,'contenido',e.target.value)}/></label></div></details>)}
    <div className="stack-form"><label>Mapa de Google<input value={values.mapa_url||''} maxLength={800} onChange={e=>set('mapa_url',e.target.value)}/><small>En Google Maps: Compartir, Insertar un mapa. Pega solo la dirección que empieza con https://www.google.com/maps/embed</small></label></div></section>
   <section><h2>Caja</h2><div className="form-grid">{input('limite_egreso','Gasto máximo sin PIN, en soles','Si Recepción registra un gasto mayor, se pide el PIN de un administrador. Vacío: S/ 100',{inputMode:'decimal',maxLength:9})}</div></section>
   {mail&&<section><h2>Correos</h2><p>{mail.configurado?`El envío funciona. Enviados: ${mail.enviados}. En espera: ${mail.pendientes}. Con error: ${mail.fallidos}.`:'El envío de correos no está activado, así que los comprobantes y avisos no salen por correo.'}</p>{!mail.configurado&&<p className="muted">Para activarlo, quien instaló el sistema debe completar SMTP_HOST, SMTP_PORT, SMTP_FROM y las credenciales.</p>}
    {Boolean(mail.ultimos_fallidos?.length)&&<ul className="mail-failed">{mail.ultimos_fallidos!.map((m,i)=><li key={i}><strong>{m.asunto}</strong>, para {m.destinatario}. {m.intentos===1?'1 intento':m.intentos+' intentos'}: {m.ultimo_error||'error desconocido'}</li>)}</ul>}</section>}
  </div><aside className="file-side settings-side"><h2 className="chart-title">Así se verá tu portada</h2><div className="hero-preview"><Snow/><div><strong>{hero?.titulo||'Tu título'}</strong><p>{hero?.contenido}</p></div><img src="/images/sm/clinica-4.jpg" alt="Consultorio de la clínica"/></div>
   <div className={'settings-save'+(dirty?' dirty':'')}><Notice error={error}/>{saved&&<div className="success" role="status"><Check size={16}/>Cambios guardados.</div>}<button className="button primary" disabled={busy||!dirty}>{busy?'Guardando…':dirty?'Guardar cambios':'Todo guardado'}</button></div>
   <a className="button" href="#pagina" target="_blank" rel="noopener">Abrir la página<ExternalLink size={16}/></a></aside></form></>;
}
