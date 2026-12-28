import {useEffect,useState,useRef,type FormEvent} from 'react';
import {ClipboardList,X,AlertCircle} from 'lucide-react';
import {api,setAdminPinAsker,CUT} from './api';
import {Wall} from './Loading';
import {Tile,TileGrid} from './Tiles';
import {label,type Row} from '../shared/modules';
export type User={id_usuario?:number;cambio_clave_pendiente?:number;nombre:string;apellido:string;rol:string;correo:string};
/** `oculta`: desactivada en Listas; no se ofrece al elegir, pero sigue dando nombre a los registros que ya la usan. */
export type Option={id:number;label:string;oculta?:number};
export const money=(n:unknown)=>new Intl.NumberFormat('es-PE',{style:'currency',currency:'PEN'}).format(Number(n||0));
export const date=(n:unknown)=>n?String(n).slice(0,10).split('-').reverse().join('/'): '—';
export const localIso=(d=new Date())=>d.toLocaleDateString('en-CA');
export const isToday=(v:unknown)=>String(v||'').slice(0,10)===localIso();
/** «hoy», «18 de diciembre» o, si es de otro año, «18 de diciembre de 2025». */
export function dia(v:unknown){const s=String(v||'').slice(0,10);if(!s)return '';if(isToday(s))return 'hoy';const d=new Date(s+'T12:00:00');return d.toLocaleDateString('es-PE',{day:'numeric',month:'long',...(d.getFullYear()!==new Date().getFullYear()?{year:'numeric'}:{})});}
export const capital=(s:string)=>s.charAt(0).toUpperCase()+s.slice(1);
/** Años cumplidos, o null si la fecha falta o no es creíble. */
export function edad(nacimiento:unknown){const s=String(nacimiento||'').slice(0,10);if(!/^\d{4}-\d{2}-\d{2}$/.test(s))return null;const hoy=localIso();const n=Number(hoy.slice(0,4))-Number(s.slice(0,4))-(hoy.slice(5)<s.slice(5)?1:0);return n>=0&&n<130?n:null;}
export const go=(to:string)=>{window.location.hash=to;};
export const title=(row:Row)=>row.nombre_categoria||row.nombre_especialidad||row.nombre_tratamiento||row.nombre_insumo||row.nombre_empresa||row.titulo||[row.nombre,row.apellido].filter(Boolean).join(' ')||row.descripcion_procedimiento||row.observaciones_generales||Object.values(row).slice(0,3).join(' · ');
export function useLoad<T=any>(url:string,deps:unknown[]=[]){const [data,setData]=useState<T|null>(null),[error,setError]=useState(''),[loading,setLoading]=useState(true),[attempt,setAttempt]=useState(0);const retry=()=>setAttempt(n=>n+1);useEffect(()=>{if(!url){setData(null);setLoading(false);return;}let active=true;setLoading(true);setError('');api<T>(url).then(r=>{if(active)setData(r);}).catch(e=>{if(active)setError(e.message);}).finally(()=>{if(active)setLoading(false);});return()=>{active=false;};},[url,attempt,...deps]);
 // Al volver la señal se reintenta solo.
 useEffect(()=>{if(error!==CUT)return;window.addEventListener('online',retry);return()=>window.removeEventListener('online',retry);},[error]);return{data,error,loading,retry};}
/** Todos los registros de un módulo, para las listas que se ordenan o se buscan completas en pantalla. */
export async function allRows(module:string){const out:Row[]=[];for(let page=1;;page++){const r=await api<{data:Row[];total:number}>('/recursos/'+module+'?size=200&page='+page);out.push(...r.data);if(!r.data.length||out.length>=Number(r.total))return out;}}
/** Texto sin tildes ni mayúsculas, para buscar. */
export const plano=(s:unknown)=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
/** Con `retry`, un corte de red se muestra con el botón para volver a pedir los datos. */
export function Notice({error,retry}:{error:string;retry?:()=>void}){if(retry&&error===CUT){const off=!navigator.onLine;return <div className={off?'load-error offline':'load-error'} role="alert"><Wall broken/><h2>{off?'Te quedaste sin conexión':'No pudimos traer los datos'}</h2><p>{off?'Lo que ya escribiste sigue en esta pantalla.':'Lo que ya guardaste está a salvo. Suele arreglarse al intentar de nuevo.'}</p><button type="button" className="button primary" onClick={retry}>Intentar de nuevo</button></div>;}return error?<div className="notice" role="alert"><AlertCircle size={18}/>{error}</div>:null;}
export function Empty({children='Aún no hay registros. Crea el primero para comenzar.'}:{children?:React.ReactNode}){return <div className="empty"><ClipboardList size={32}/><p>{children}</p></div>;}
export {Loading} from './Loading';
export function clinicalLink(module:string,patient:string,params:Record<string,string>,tab='resumen'){return '#'+module+'?'+new URLSearchParams({...params,volver:'historial?id='+patient+'&tab='+tab});}
export const backToFile=/^(historial|datos-paciente)\?id=\d+(&tab=[a-z]+)?$/;
export function Header({eyebrow,heading,description,children,compact}:{eyebrow?:string;heading:string;description:string;children?:React.ReactNode;compact?:boolean}){if(compact)return <div className="section-head"><div><h2>{heading}</h2><p className="muted">{description}</p></div><div className="header-actions">{children}</div></div>;return <header className="page-header"><div>{eyebrow&&<span className="eyebrow">{eyebrow}</span>}<h1>{heading}</h1>{description&&<p>{description}</p>}</div><div className="header-actions">{children}</div></header>;}
export function Badge({value}:{value:unknown}){const str=String(value??'');return <span className={'badge '+(/Activo|Sano|Atendida|Finalizado|Realizado|Confirmada/.test(str)?'good':/Cancel|Inactivo|Abandonado|Caries/.test(str)?'bad':'')}>{str||'—'}</span>;}
export function Modal({title,onClose,children}:{title:string;onClose:()=>void;children:React.ReactNode}){const dialog=useRef<HTMLDialogElement>(null);useEffect(()=>{dialog.current?.showModal();return()=>{dialog.current?.close();};},[]);return <dialog ref={dialog} onCancel={e=>{e.preventDefault();onClose();}} className="modal"><div className="modal-head"><h2>{title}</h2><button className="icon-btn" onClick={onClose} aria-label="Cerrar"><X size={20}/></button></div>{children}</dialog>;}
// Diálogo de confirmación uniforme para acciones que archivan, cancelan o eliminan.
export function ConfirmDialog({title,message,confirmText,danger,onClose,onConfirm}:{title:string;message:React.ReactNode;confirmText:string;danger?:boolean;onClose:()=>void;onConfirm:()=>Promise<void>}){
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 return <Modal title={title} onClose={onClose}><p>{message}</p><Notice error={error}/><div className="form-footer"><button type="button" className="button" onClick={onClose} disabled={busy}>Volver</button><button type="button" className={'button '+(danger?'danger':'primary')} disabled={busy} onClick={async()=>{setBusy(true);setError('');try{await onConfirm();}catch(e){setError((e as Error).message);setBusy(false);}}}>{busy?'Procesando…':confirmText}</button></div></Modal>;
}
export function SimpleTable({rows,omit=[],renderActions}:{rows:Row[];omit?:string[];renderActions?:(row:Row)=>React.ReactNode}){if(!rows.length)return <Empty/>;const keys=Object.keys(rows[0]).filter(k=>!omit.includes(k));if(!keys.length)return <Empty/>;const preferred=['responsable','paciente','descripcion','categoria','servicio_pago','tipo_movimiento','fecha_apertura','fecha_movimiento','fecha','motivo'];const first=preferred.find(k=>keys.includes(k)&&rows[0][k]!==null&&rows[0][k]!==undefined&&String(rows[0][k]).trim()!=='')||keys[0];const rest=keys.filter(k=>k!==first);const fmt=(k:any,v:any)=>/fecha/i.test(String(k))?String(v??'-').slice(0,10):String(v??'-');return <TileGrid>{rows.map((r,i)=><Tile key={i} title={fmt(first,r[first])} fields={rest.map(k=>[label(k),fmt(k,r[k])] as [string,string])} actions={renderActions?renderActions(r):undefined}/>)}</TileGrid>;}
export function SignDialog({path,onClose,onSigned}:{path:string;onClose:()=>void;onSigned:()=>void}){
 const [pin,setPin]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 async function submit(e:FormEvent){e.preventDefault();if(busy)return;setBusy(true);setError('');try{await api(path,'POST',{pin});onSigned();}catch(err){setError((err as Error).message);}finally{setBusy(false);}}
 return <Modal title="Firmar registro" onClose={onClose}><form onSubmit={submit}><p>Al firmar, el registro queda protegido: no podrá modificarse ni eliminarse. Ingresa tu PIN personal de firma.</p><Notice error={error}/><label>PIN de firma<input type="password" inputMode="numeric" autoComplete="off" autoFocus value={pin} onChange={e=>setPin(e.target.value)} minLength={4} maxLength={8} required/></label><div className="form-footer"><button type="button" className="button" onClick={onClose}>Cancelar</button><button className="button primary" disabled={busy}>{busy?'Firmando…':'Firmar'}</button></div></form><p><small><a href="#pin" onClick={onClose}>¿Aún no tienes PIN? Créalo en «Mi perfil».</a></small></p></Modal>;
}
/**
 * Diálogo «Autorización del administrador». Se monta una vez en la app y atiende las peticiones de api.ts
 * cuando el servidor pide el PIN de un administrador (respuesta 428). El administrador escribe su PIN de firma.
 */
export function AdminPinDialog(){
 const [ask,setAsk]=useState<{reason:string;error?:string;resolve:(pin:string|null)=>void}|null>(null),[pin,setPin]=useState('');
 useEffect(()=>{setAdminPinAsker((reason,error)=>new Promise(resolve=>{setPin('');setAsk({reason,error,resolve});}));return()=>setAdminPinAsker(null);},[]);
 if(!ask)return null;
 const finish=(value:string|null)=>{ask.resolve(value);setAsk(null);setPin('');};
 const submit=(e:FormEvent)=>{e.preventDefault();if(/^\d{4,8}$/.test(pin))finish(pin);};
 return <Modal title="Autorización del administrador" onClose={()=>finish(null)}><form onSubmit={submit} className="admin-pin">
  <p>{ask.reason.replace(/^Este paso necesita la autorización de un administrador: /,'Para ')+'. '}Pide a un administrador que escriba su PIN de firma.</p>
  {ask.error&&<div className="notice" role="alert"><AlertCircle size={18}/>{ask.error}</div>}
  <label>PIN del administrador<input type="password" inputMode="numeric" autoComplete="off" autoFocus value={pin} onChange={e=>setPin(e.target.value.replace(/\D/g,'').slice(0,8))} minLength={4} maxLength={8} required/></label>
  <div className="form-footer"><button type="button" className="button" onClick={()=>finish(null)}>Cancelar</button><button className="button primary" disabled={!/^\d{4,8}$/.test(pin)}>Autorizar</button></div>
 </form></Modal>;
}
