import {useEffect,useState,useRef,type FormEvent} from 'react';
import {api} from './api';
import {label,type Row} from '../shared/modules';
import {date,Notice,Loading,Modal} from './ui';
// Rojo: por tratar. Azul: ya tratado o con aparatología. Pieza perdida: aspa azul.
const tone=(v:unknown)=>{const s=String(v||'Sano');return s==='Sano'?'':/Caries|Fracturado|Remanente/.test(s)?'red':/Perdido/.test(s)?'gone':'blue';};
/** Caras de una pieza según cómo se ve en pantalla: arriba, abajo, izquierda, derecha y centro. */
function facesOf(n:number,p:Row={}){
 const q=Math.floor(n/10),upper=[1,2,5,6].includes(q),screenLeft=[1,4,5,8].includes(q);
 const inner=upper?'cara_palatina':'cara_lingual',other=upper?'cara_lingual':'cara_palatina',odd=tone(p[other])!=='';
 // La cara interna es palatina arriba y lingual abajo; si el registro usó la otra, también se muestra.
 const back=odd&&!tone(p[inner])?other:inner;
 return {top:upper?'cara_vestibular':back,bottom:upper?back:'cara_vestibular',left:screenLeft?'cara_distal':'cara_mesial',right:screenLeft?'cara_mesial':'cara_distal',center:'cara_oclusal',list:['cara_vestibular',inner,...(odd?[other]:[]),'cara_mesial','cara_distal','cara_oclusal']};
}
const SHAPES={top:'1,1 39,1 27,13 13,13',right:'39,1 39,39 27,27 27,13',bottom:'1,39 39,39 27,27 13,27',left:'1,1 1,39 13,27 13,13',center:'13,13 27,13 27,27 13,27'} as const;
function ToothFaces({n,piece,onFace}:{n:number;piece?:Row;onFace?:(face:string)=>void}){
 const f=facesOf(n,piece),state=tone(piece?.estado_general_pieza);
 return <svg viewBox="0 0 40 40" aria-hidden="true">{(Object.keys(SHAPES) as (keyof typeof SHAPES)[]).map(k=><polygon key={k} points={SHAPES[k]} className={tone(piece?.[f[k]])} onClick={onFace&&(()=>onFace(f[k]))}/>)}{state==='gone'?<path className="gone" d="M3 3L37 37M37 3L3 37"/>:state&&<rect className={'whole '+state} x="2" y="2" width="36" height="36"/>}</svg>;
}
const STATES=['Sano','Caries','Endodoncia','Perdido','Protesis','Fracturado','Remanente radicular','Bracket metálico','Bracket estético','Tubo molar','Banda','Botón'];
export function Odontogram({pieces,onChange}:{pieces:Row[];onChange?:(rows:Row[])=>void}){
 const [child,setChild]=useState(false),[selected,setSelected]=useState(11);const initialized=useRef(false),side=useRef<HTMLDivElement>(null);
 useEffect(()=>{if(pieces.length&&!initialized.current){initialized.current=true;const first=pieces.find(p=>odontogramFaces.some(f=>tone(p[f])))||pieces[0];setChild(pieces.every(p=>Number(p.numero_pieza)>=50));setSelected(Number(first.numero_pieza));}},[pieces]);
 const quadrants=child?[[55,54,53,52,51,61,62,63,64,65],[85,84,83,82,81,71,72,73,74,75]]:[[18,17,16,15,14,13,12,11,21,22,23,24,25,26,27,28],[48,47,46,45,44,43,42,41,31,32,33,34,35,36,37,38]];
 const find=(n:number)=>pieces.find(p=>Number(p.numero_pieza)===n),p=find(selected)||{numero_pieza:selected};
 const set=(f:string,value:string)=>onChange?.([...pieces.filter(t=>Number(t.numero_pieza)!==selected),{...p,[f]:value}]);
 // Tocar una cara del dibujo grande abre su lista de estados.
 const focusFace=(f:string)=>{const el=side.current?.querySelector<HTMLSelectElement>('[data-face='+f+']');el?.focus();try{el?.showPicker?.();}catch{/* el navegador no permite abrirla: queda enfocada */}};
 return <div className="odontogram"><div className="odontogram-body"><div className="odontogram-main">
  <div className="odontogram-top"><ul className="tooth-legend"><li className="red">Rojo, por tratar</li><li className="blue">Azul, ya tratado</li><li className="gone">Aspa, pieza perdida</li></ul><div className="segmented" role="group" aria-label="Dentición"><button type="button" className={child?'':'active'} aria-pressed={!child} onClick={()=>{setChild(false);setSelected(11);}}>Adulto</button><button type="button" className={child?'active':''} aria-pressed={child} onClick={()=>{setChild(true);setSelected(51);}}>Niño</button></div></div>
  {quadrants.map((q,i)=><div className={'tooth-row'+(child?' child':'')} key={i}>{q.map(n=>{const tooth=find(n),marked=facesOf(n,tooth).list.filter(f=>tone(tooth?.[f]));return <button type="button" className={'tooth'+(selected===n?' selected':'')} key={n} aria-pressed={selected===n} onClick={()=>setSelected(n)} aria-label={'Pieza '+n+', '+(tooth?.estado_general_pieza||'Sano')+(marked.length?'. '+marked.map(f=>label(f)+': '+tooth![f]).join(', '):'')}><span>{n}</span><ToothFaces n={n} piece={tooth}/></button>;})}</div>)}
 <ul className="print-only">{pieces.filter(t=>odontogramFaces.some(f=>tone(t[f]))).sort((x,y)=>Number(x.numero_pieza)-Number(y.numero_pieza)).map(t=><li key={t.numero_pieza}>Pieza {t.numero_pieza}: {odontogramFaces.filter(f=>tone(t[f])).map(f=>(f==='estado_general_pieza'?'toda la pieza':label(f.replace('cara_','')).toLowerCase())+', '+t[f]).join('; ')}.</li>)}</ul>
 </div>
 <div className="tooth-side" ref={side}><div className="tooth-side-head"><h3>Pieza {selected}</h3><ToothFaces n={selected} piece={p} onFace={onChange&&focusFace}/></div>{onChange&&<p>Toca una cara para cambiar su estado.</p>}
  <dl>{['estado_general_pieza',...facesOf(selected,p).list].map(f=>{const value=p[f]||'Sano',name=f==='estado_general_pieza'?'Toda la pieza':label(f.replace('cara_',''));return <div key={f}><dt>{name}</dt><dd className={tone(value)}>{onChange?<select data-face={f} aria-label={name+' de la pieza '+selected} value={value} onChange={e=>set(f,e.target.value)}>{[...STATES,...(STATES.includes(value)?[]:[value])].map(v=><option key={v}>{v}</option>)}</select>:value}</dd></div>;})}</dl></div>
 </div></div>;
}
export const odontogramFaces=['cara_vestibular','cara_palatina','cara_lingual','cara_mesial','cara_distal','cara_oclusal','estado_general_pieza'];
export function changedPieces(before:Row[],after:Row[]){const key=(p?:Row)=>odontogramFaces.map(f=>p?.[f]??'').join('|');const numbers=new Set([...before,...after].map(p=>Number(p.numero_pieza)));return [...numbers].filter(n=>key(before.find(p=>Number(p.numero_pieza)===n))!==key(after.find(p=>Number(p.numero_pieza)===n))).sort((x,y)=>x-y);}
// Muestra el odontograma actual de un diagnóstico y permite consultar sus versiones anteriores.
export function OdontogramVersions({diagnosis}:{diagnosis:Row}){
 const versions:Row[]=diagnosis.versiones||[];const [shown,setShown]=useState<number|null>(null);
 const chosen=shown===null?undefined:versions.find(v=>v.id_version===shown);const base=chosen||versions[0];
 const previous=base?versions[versions.indexOf(base)+1]:undefined;const changes=base&&previous?changedPieces(previous.piezas,base.piezas):[];
 return <>
  {base&&<div className="odontogram-meta"><small>Versión {base.numero}{chosen?'':', la actual'}. {date(base.fecha_registro)}{base.usuario?', '+base.usuario:''}.{base.nota?' '+base.nota:''}</small>{changes.length>0&&<small>Cambios respecto a la versión {previous?.numero}: piezas {changes.join(', ')}</small>}</div>}
  {versions.length>1&&<label className="odontogram-versions">Ver otra versión<select value={shown??''} onChange={e=>setShown(e.target.value?Number(e.target.value):null)}><option value="">Actual (versión {versions[0].numero})</option>{versions.slice(1).map(v=><option key={v.id_version} value={v.id_version}>Versión {v.numero} · {date(v.fecha_registro)}{v.nota?' · '+v.nota:''}</option>)}</select></label>}
  <Odontogram key={shown??'actual'} pieces={chosen?chosen.piezas:diagnosis.odontograma}/>
 </>;
}
// Edita el odontograma y lo guarda como una versión nueva; las anteriores se conservan.
export function OdontogramUpdate({diagnosis,onClose,onSaved}:{diagnosis:Row;onClose:()=>void;onSaved:()=>void}){
 const [pieces,setPieces]=useState<Row[]|null>(null),[note,setNote]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 useEffect(()=>{api<Row[]>('/clinica/diagnosticos/'+diagnosis.id_diagnostico+'/odontograma').then(setPieces).catch(e=>setError(e.message));},[]);
 async function save(e:FormEvent){e.preventDefault();if(busy||!pieces)return;setBusy(true);setError('');try{await api('/clinica/diagnosticos/'+diagnosis.id_diagnostico+'/odontograma/version','POST',{piezas:pieces,nota:note.trim()});onSaved();}catch(err){setError((err as Error).message);}finally{setBusy(false);}}
 return <Modal title="Actualizar odontograma" onClose={onClose}><form onSubmit={save}><p>Marca los cambios en las piezas. Se guardará como una versión nueva y la versión actual seguirá disponible en la historia clínica.</p><Notice error={error}/>{pieces?<Odontogram pieces={pieces} onChange={setPieces}/>:<Loading/>}<label className="full">Nota de la actualización (opcional)<textarea value={note} onChange={e=>setNote(e.target.value)} maxLength={255} rows={2} placeholder="Ejemplo: control a los 6 meses, se observa caries en la pieza 11"/></label><div className="form-footer"><button type="button" className="button" onClick={onClose}>Cancelar</button><button className="button primary" disabled={busy||!pieces}>{busy?'Guardando…':'Guardar nueva versión'}</button></div></form></Modal>;
}
