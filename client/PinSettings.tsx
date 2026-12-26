import {useState,type FormEvent} from 'react';
import {Check} from 'lucide-react';
import {api} from './api';
import {Notice} from './ui';
// PIN personal: el doctor firma con él y el administrador autoriza pasos delicados. Va dentro de «Mi perfil».
export function PinSettings({admin}:{admin:boolean}){
 const [password,setPassword]=useState(''),[pin,setPin]=useState(''),[again,setAgain]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[saved,setSaved]=useState(false);
 const valid=/^\d{4,8}$/.test(pin),ready=valid&&pin===again;
 async function save(e:FormEvent){e.preventDefault();if(busy||!ready)return;setError('');setSaved(false);setBusy(true);try{await api('/firma/pin','POST',{contrasena:password,pin});setSaved(true);setPassword('');setPin('');setAgain('');}catch(err){setError((err as Error).message);}finally{setBusy(false);}}
 return <section id="pin"><h2>{admin?'Tu PIN':'Tu PIN de firma'}</h2><p>{admin?'Sirve para autorizar pasos delicados, como anular un pago desde Recepción.':'Sirve para firmar tus diagnósticos y evoluciones. Lo que firmas ya no se puede cambiar.'} Solo tú lo conoces.</p>
  <Notice error={error}/>{saved&&<div className="success" role="status"><Check size={16}/>PIN guardado.</div>}
  <form onSubmit={save}><div className="form-grid">
   <label>PIN nuevo<input type="password" inputMode="numeric" autoComplete="off" value={pin} onChange={e=>{setSaved(false);setPin(e.target.value.replace(/\D/g,''));}} minLength={4} maxLength={8} required/><small>De 4 a 8 números</small></label>
   <label>Repite el PIN<input type="password" inputMode="numeric" autoComplete="off" value={again} onChange={e=>setAgain(e.target.value.replace(/\D/g,''))} minLength={4} maxLength={8} required/>{pin&&<small role="status" className={ready?'pin-ok':''}>{!valid?'Usa entre 4 y 8 números':ready?'Coinciden':'Repite el mismo PIN'}</small>}</label>
   <label>Contraseña de tu cuenta<input type="password" autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)} required/><small>Para confirmar que eres tú</small></label>
  </div><button className="button primary" disabled={busy||!ready||!password}>{busy?'Guardando…':'Guardar PIN'}</button></form></section>;
}
