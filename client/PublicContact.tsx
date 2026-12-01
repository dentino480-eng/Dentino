import {useEffect,useState,type FormEvent} from 'react';
import {Check,AlertCircle,Phone,MessageCircle} from 'lucide-react';
import {api} from './api';
const empty={nombre:'',telefono:'',correo:'',interes:'',turno:'',mensaje:'',sitio_web:''};
const shifts=['Mañana','Tarde','Noche'];
// Solicitud de cita del formulario público. El servicio de interés y el turno preferido se agregan al mensaje,
// así Recepción los ve en «Solicitudes de contacto» sin cambiar el servidor.
// Con WhatsApp configurado, el formulario abre WhatsApp con la solicitud ya escrita (el paciente solo pulsa Enviar)
// y el teléfono o correo pasan a ser opcionales; si los indica, también se guarda en «Solicitudes de contacto».
export function ContactForm({interests=[],tel='',wa='',preset}:{interests?:string[];tel?:string;wa?:string;preset?:{value:string;at:number}}){
 const [form,setForm]=useState(empty),[busy,setBusy]=useState(false),[done,setDone]=useState(''),[error,setError]=useState(''),[waLink,setWaLink]=useState('');
 // «Consultar» desde una tarjeta de servicio o tratamiento: deja elegido ese servicio de interés.
 useEffect(()=>{if(preset?.value){setDone('');setForm(f=>({...f,interes:preset.value}));}},[preset?.at]);
 const options=preset?.value&&!interests.includes(preset.value)?[...interests,preset.value]:interests;
 const set=(key:keyof typeof empty,value:string)=>setForm(f=>({...f,[key]:value}));
 async function submit(e:FormEvent){e.preventDefault();if(busy)return;setError('');
  const hasContact=Boolean(form.telefono.trim()||form.correo.trim());
  if(!wa&&!hasContact){setError('Indica un teléfono o un correo para poder responderte.');return;}
  const mensaje=[form.interes&&'Servicio de interés: '+form.interes,form.turno&&'Turno preferido: '+form.turno,form.mensaje.trim()].filter(Boolean).join('\n');
  if(mensaje.length<5){setError('Elige un servicio o cuéntanos en pocas palabras qué necesitas.');return;}
  if(mensaje.length>1000){setError('El mensaje es demasiado largo (máximo 1000 caracteres).');return;}
  if(wa){
   const nombre=form.nombre.trim();
   if(nombre.length<2){setError('Escribe tu nombre.');return;}
   const text=['Hola, soy '+nombre+'. Quiero solicitar una cita.',mensaje,form.telefono.trim()&&'Teléfono: '+form.telefono.trim(),form.correo.trim()&&'Correo: '+form.correo.trim()].filter(Boolean).join('\n');
   const link=wa+'?text='+encodeURIComponent(text);
   // Se abre dentro del clic para que el navegador no lo bloquee como ventana emergente.
   if(!window.open(link,'_blank','noopener'))window.location.href=link;
   if(hasContact&&!form.sitio_web.trim())api('/publico/solicitud','POST',{nombre,telefono:form.telefono,correo:form.correo,mensaje,sitio_web:form.sitio_web}).catch(()=>{});
   setWaLink(link);setDone(nombre.split(' ')[0]);setForm(empty);return;
  }
  setBusy(true);
  try{await api('/publico/solicitud','POST',{nombre:form.nombre,telefono:form.telefono,correo:form.correo,mensaje,sitio_web:form.sitio_web});setDone(form.nombre.trim().split(' ')[0]||'listo');setForm(empty);}
  catch(err){setError((err as Error).message);}finally{setBusy(false);}}
 if(done&&waLink)return <div className="pub-success" role="status"><span className="pub-success-icon" aria-hidden="true"><MessageCircle size={22}/></span><h3>¡Ya casi, {done}!</h3><p>Abrimos WhatsApp con tu solicitud escrita. Solo pulsa <b>Enviar</b> y te responderemos para acordar el día y la hora de tu cita.</p>
  <p className="pub-success-urgent"><a href={waLink} target="_blank" rel="noopener noreferrer"><MessageCircle size={14}/>¿No se abrió? Abrir WhatsApp</a></p>
  <button type="button" className="button" onClick={()=>{setDone('');setWaLink('');}}>Enviar otra solicitud</button></div>;
 if(done)return <div className="pub-success" role="status"><span className="pub-success-icon" aria-hidden="true"><Check size={22}/></span><h3>¡Gracias, {done}!</h3><p>Recibimos tu solicitud. Te contactaremos para acordar el día y la hora de tu cita.</p>
  {(tel||wa)&&<p className="pub-success-urgent">¿Es urgente? {tel&&<a href={tel}><Phone size={14}/>Llámanos</a>}{wa&&<a href={wa} target="_blank" rel="noopener noreferrer"><MessageCircle size={14}/>WhatsApp</a>}</p>}
  <button type="button" className="button" onClick={()=>setDone('')}>Enviar otra solicitud</button></div>;
 return <form onSubmit={submit} className="pub-contact-form" noValidate>
  {error&&<div className="notice" role="alert"><AlertCircle size={16}/>{error}</div>}
  <div className="form-grid">
   <label className="full">Nombre y apellido<input value={form.nombre} onChange={e=>set('nombre',e.target.value)} maxLength={100} autoComplete="name" required/></label>
   <label>Teléfono<input type="tel" value={form.telefono} onChange={e=>set('telefono',e.target.value.replace(/\D/g,''))} maxLength={15} inputMode="numeric" autoComplete="tel"/></label>
   <label>Correo electrónico<input type="email" value={form.correo} onChange={e=>set('correo',e.target.value)} maxLength={100} autoComplete="email"/></label>
   {options.length>0&&<label>Servicio de interés<select value={form.interes} onChange={e=>set('interes',e.target.value)}><option value="">Elige una opción</option>{options.map(x=><option key={x}>{x}</option>)}<option>Otro / no estoy seguro</option></select></label>}
   <label>Turno preferido<select value={form.turno} onChange={e=>set('turno',e.target.value)}><option value="">Sin preferencia</option>{shifts.map(x=><option key={x}>{x}</option>)}</select></label>
   <label className="full">Mensaje {form.interes?<small>(opcional)</small>:null}<textarea value={form.mensaje} onChange={e=>set('mensaje',e.target.value)} maxLength={900} rows={3} placeholder="Cuéntanos qué necesitas o si tienes alguna molestia."/></label>
  </div>
  <div aria-hidden="true" className="pub-trap"><label>No completar este campo<input tabIndex={-1} autoComplete="off" value={form.sitio_web} onChange={e=>set('sitio_web',e.target.value)}/></label></div>
  <div className="pub-form-footer">{wa?<small>Se abrirá WhatsApp con tu solicitud lista para enviar. Usamos tus datos solo para coordinar tu cita.</small>:<small>Indica al menos un teléfono o un correo. Usamos tus datos solo para coordinar tu cita.</small>}<button className="button primary" disabled={busy}>{wa?<><MessageCircle size={16} aria-hidden="true"/>Enviar por WhatsApp</>:busy?'Enviando…':'Solicitar cita'}</button></div>
 </form>;
}
