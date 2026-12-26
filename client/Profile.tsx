import {useEffect,useState,type FormEvent} from 'react';
import {Check} from 'lucide-react';
import {api} from './api';
import {type User,Header,Notice} from './ui';
import {PinSettings} from './PinSettings';
export function Profile({user,onUpdate,focusPin=false}:{user:User;onUpdate:(user:User)=>void;focusPin?:boolean}){
 const [info,setInfo]=useState({nombre:user.nombre,apellido:user.apellido,telefono:'',fecha_nacimiento:'',sexo:'',direccion:'',especialidad:''}),[actual,setActual]=useState(''),[nueva,setNueva]=useState(''),[confirm,setConfirm]=useState(''),[error,setError]=useState(''),[success,setSuccess]=useState(''),[busy,setBusy]=useState(false);
 const temporary=Boolean(user.cambio_clave_pendiente),admin=user.rol==='Administrador',hasPin=!temporary&&(admin||user.rol==='Doctor');
 useEffect(()=>{api('/perfil').then(r=>setInfo({nombre:r.nombre,apellido:r.apellido,telefono:r.telefono||'',fecha_nacimiento:r.fecha_nacimiento||'',sexo:r.sexo||'',direccion:r.direccion||'',especialidad:r.especialidad||''})).catch(e=>setError(e.message));},[]);
 useEffect(()=>{if(focusPin)document.getElementById('pin')?.scrollIntoView({block:'start'});},[focusPin]);
 async function save(e:FormEvent,password=false){e.preventDefault();setError('');setSuccess('');if(password&&nueva!==confirm){setError('Las contraseñas no coinciden');return;}setBusy(true);try{const r=await api(password?'/perfil/clave':'/perfil',password?'POST':'PUT',password?{actual,nueva}:info);onUpdate(r.user);setSuccess(password?'Contraseña actualizada.':'Perfil actualizado.');if(password){setActual('');setNueva('');setConfirm('');}}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 const set=(k:keyof typeof info)=>(e:{target:{value:string}})=>setInfo({...info,[k]:k==='telefono'?e.target.value.replace(/\D/g,''):e.target.value});
 const password=<form className="stack-form" onSubmit={e=>save(e,true)}><label>{temporary?'Contraseña temporal':'Contraseña actual'}<input type="password" required autoComplete="current-password" value={actual} onChange={e=>setActual(e.target.value)}/></label><label>Contraseña nueva<input type="password" required minLength={8} maxLength={72} autoComplete="new-password" value={nueva} onChange={e=>setNueva(e.target.value)}/><small>Desde 8 caracteres</small></label><label>Repite la contraseña nueva<input type="password" required autoComplete="new-password" value={confirm} onChange={e=>setConfirm(e.target.value)}/></label><button className={'button'+(temporary?' primary':'')} disabled={busy}>{temporary?'Guardar y entrar':'Cambiar contraseña'}</button></form>;
 const messages=<><Notice error={error}/>{success&&<div className="success" role="status"><Check size={16}/>{success}</div>}</>;
 if(temporary)return <><Header heading="Crea tu contraseña" description="La que te dieron es temporal. Cámbiala para poder entrar."/>{messages}<section className="soft-panel first-password">{password}</section></>;
 return <><Header heading="Tu perfil" description={user.rol+', '+user.correo}/>{messages}
  <div className="file-grid profile-page"><div className="file-main"><section><h2>Tus datos</h2><form onSubmit={e=>save(e)}><div className="form-grid">
   <label>Nombre<input required maxLength={50} value={info.nombre} onChange={set('nombre')}/></label><label>Apellido<input required maxLength={50} value={info.apellido} onChange={set('apellido')}/></label>
   <label>Teléfono<input maxLength={15} inputMode="numeric" value={info.telefono} onChange={set('telefono')}/></label><label>Fecha de nacimiento<input type="date" value={info.fecha_nacimiento} onChange={set('fecha_nacimiento')}/></label>
   <label>Sexo<select value={info.sexo} onChange={set('sexo')}><option value="">Sin indicar</option><option value="M">Masculino</option><option value="F">Femenino</option><option value="Otro">Otro</option></select></label><label>Especialidad<input maxLength={100} value={info.especialidad} onChange={set('especialidad')}/></label>
   <label className="full">Dirección<input maxLength={500} value={info.direccion} onChange={set('direccion')}/></label></div><button className="button primary" disabled={busy}>Guardar cambios</button></form></section>
   {hasPin&&<PinSettings admin={admin}/>}</div>
   <aside className="file-side"><section className="soft-panel"><h2>Contraseña</h2>{password}</section>{user.rol==='Recepcionista'&&<section className="soft-panel"><h2>Cuando te pidan un PIN</h2><p>Para anular un pago, un administrador escribe el suyo en tu pantalla.</p></section>}</aside></div></>;
}
