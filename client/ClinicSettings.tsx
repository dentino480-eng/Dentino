import {useEffect,useState,type FormEvent} from 'react';
import {Check,AlertCircle} from 'lucide-react';
import {api} from './api';
const fields:[string,string,string][]=[['razon_social','Razón social','Nombre legal que aparecerá en los comprobantes'],['ruc','RUC','11 dígitos'],['direccion','Dirección','Se muestra en comprobantes y en la página pública'],['telefono','Teléfono','Se muestra en comprobantes y en la página pública'],['correo','Correo electrónico','Se muestra en la página pública'],['whatsapp','WhatsApp','Solo dígitos con código de país, por ejemplo 51987654321. Activa el botón de WhatsApp en la página pública'],['horario','Horario de atención','Se muestra en la página pública'],['agenda_inicio','Agenda: hora de apertura','Desde esta hora la agenda ofrece horarios. Vacío: 09:00'],['agenda_fin','Agenda: hora de cierre','Hasta esta hora la agenda ofrece horarios. Vacío: 20:00'],['almuerzo_inicio','Agenda: inicio del almuerzo','En esta franja no se agendan citas. Vacío: 13:00'],['almuerzo_fin','Agenda: fin del almuerzo','Vacío: 14:00'],['dias_cerrados','Agenda: días cerrados','Feriados y vacaciones de la clínica. Fechas AAAA-MM-DD separadas por comas, por ejemplo 2026-12-25,2027-01-01. Esos días no se pueden agendar citas'],['limite_egreso','Límite de egreso sin autorización (S/)','Recepción puede registrar egresos de caja hasta este monto; si pasa, pide el PIN de un administrador. Vacío: S/ 100'],['mapa_url','URL del mapa de Google Maps','Pega solo la dirección https://www.google.com/maps/embed?... del atributo src del iframe']];
export function ClinicSettings(){
 const [mail,setMail]=useState<Record<string,any>|null>(null);
 const [values,setValues]=useState<Record<string,string>>({}),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(''),[saved,setSaved]=useState(false);
 useEffect(()=>{let active=true;api<Record<string,string>>('/configuracion').then(data=>{if(active)setValues(data);}).catch(e=>{if(active)setError(e.message);}).finally(()=>{if(active)setLoading(false);});return()=>{active=false;};},[]);
 useEffect(()=>{let active=true;api<Record<string,any>>('/correo/estado').then(d=>{if(active)setMail(d);}).catch(()=>{});return()=>{active=false;};},[]);
 async function save(e:FormEvent){e.preventDefault();if(busy)return;setBusy(true);setError('');setSaved(false);try{setValues(await api<Record<string,string>>('/configuracion','PUT',values));setSaved(true);}catch(err){setError((err as Error).message);}finally{setBusy(false);}}
 return <>
  <header className="page-header"><div><span className="eyebrow">Administración</span><h1>Configuración de la clínica</h1><p>Estos datos se usan en los comprobantes simulados y en la página pública. No se inventa ningún dato: lo que dejes vacío aparece como «Por configurar».</p></div></header>
  {mail&&<div className="card"><strong>Correo saliente:</strong> {mail.configurado?'configurado':'no configurado (define SMTP_HOST, SMTP_PORT, SMTP_FROM y las credenciales en el archivo .env y reinicia la API)'}{mail.configurado&&<> · Enviados: {mail.enviados} · Pendientes: {mail.pendientes} · Fallidos: {mail.fallidos}</>}
   {mail.ultimos_fallidos?.length>0&&<><h3>Últimos correos que no salieron</h3><ul className="mail-failed">{mail.ultimos_fallidos.map((m:any,i:number)=><li key={i}><strong>{m.asunto}</strong> · {m.destinatario} · {m.intentos} intento{m.intentos===1?'':'s'} · error {m.ultimo_error||'desconocido'}</li>)}</ul></>}</div>}
  {error&&<div className="notice" role="alert"><AlertCircle size={16}/>{error}</div>}
  {saved&&<div className="success" role="status"><Check size={16}/>Configuración guardada.</div>}
  {loading?<div className="loading" role="status">Cargando…</div>:<form className="card" onSubmit={save}><div className="form-grid">{fields.map(([key,text,help])=><label key={key} className={key==='mapa_url'||key==='dias_cerrados'?'full':undefined}>{text}<input type={/^(agenda_|almuerzo_)/.test(key)?'time':undefined} value={values[key]||''} inputMode={/^(ruc|telefono|whatsapp)$/.test(key)?'numeric':key==='limite_egreso'?'decimal':undefined} onChange={e=>setValues(v=>({...v,[key]:/^(ruc|telefono|whatsapp)$/.test(key)?e.target.value.replace(/\D/g,''):e.target.value}))} maxLength={key==='mapa_url'?800:key==='dias_cerrados'?400:250}/><small>{help}</small></label>)}</div><div className="form-footer"><button className="button primary" disabled={busy}>{busy?'Guardando…':'Guardar configuración'}</button></div></form>}
  <PublicContent/>
 </>;
}

type Block={clave:string;titulo:string;contenido:string};
// Textos de la página pública: portada y hasta seis servicios de «Lo que hacemos por tu sonrisa».
// Un servicio con el título vacío no se muestra. Los tratamientos destacados se eligen en Categorías de tratamientos.
function PublicContent(){
 const [blocks,setBlocks]=useState<Block[]>([]),[busy,setBusy]=useState(false),[error,setError]=useState(''),[saved,setSaved]=useState(false);
 useEffect(()=>{let active=true;api<Block[]>('/configuracion/pagina').then(d=>{if(active)setBlocks(d);}).catch(e=>{if(active)setError(e.message);});return()=>{active=false;};},[]);
 const update=(clave:string,field:'titulo'|'contenido',value:string)=>{setSaved(false);setBlocks(list=>list.map(b=>b.clave===clave?{...b,[field]:value}:b));};
 async function save(e:FormEvent){e.preventDefault();if(busy)return;setBusy(true);setError('');setSaved(false);try{await api('/configuracion/pagina','PUT',blocks);setSaved(true);}catch(err){setError((err as Error).message);}finally{setBusy(false);}}
 return <form className="card" onSubmit={save} aria-labelledby="public-content-title">
  <h2 id="public-content-title">Página pública</h2>
  <p className="muted">Portada y servicios de «Lo que hacemos por tu sonrisa». Deja vacío el título de un servicio para ocultarlo. Para elegir los tratamientos destacados, marca «Mostrar en la página pública» en Categorías de tratamientos.</p>
  {error&&<div className="notice" role="alert"><AlertCircle size={16}/>{error}</div>}
  {saved&&<div className="success" role="status"><Check size={16}/>Página pública actualizada.</div>}
  {/* Cada bloque se pliega: en un teléfono, siete bloques abiertos son una pantalla interminable. */}
  {blocks.map((b,i)=><details key={b.clave} className="public-block" open={i===0}><summary>{b.clave==='hero_titulo'?'Portada':'Servicio '+i}<span>{b.titulo||'Sin título · oculto'}</span></summary><div className="form-grid">
   <label>Título<input value={b.titulo} maxLength={120} required={b.clave==='hero_titulo'} onChange={e=>update(b.clave,'titulo',e.target.value)}/></label>
   <label>{b.clave==='hero_titulo'?'Frase de presentación':'Descripción'}<textarea value={b.contenido} maxLength={400} rows={3} onChange={e=>update(b.clave,'contenido',e.target.value)}/></label>
  </div></details>)}
  <div className="form-footer"><button className="button primary" disabled={busy||!blocks.length}>{busy?'Guardando…':'Guardar página pública'}</button></div>
 </form>;
}
