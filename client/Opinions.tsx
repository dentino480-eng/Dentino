import {useState} from 'react';
import {Copy,TabletSmartphone} from 'lucide-react';
import {api} from './api';
import type {Grafico} from '../shared/survey';
import {go,useLoad,Notice,Empty,Loading,Header,Modal,localIso} from './ui';
type Comentario={id:number;semana:string;nota:string|null;doctor:string|null;gusto:string|null;idea:string|null;local:string|null;revisada:number};
type Datos={encuestas:number;ideas:number;resultados:Grafico[];comentarios:Comentario[]};
const PERIODOS:[string,string][]=[['0','Este mes'],['1','El mes pasado'],['3','Últimos 3 meses'],['','Desde el inicio']];
function rango(p:string){const d=new Date(),primero=(n:number)=>localIso(new Date(d.getFullYear(),d.getMonth()+n,1,12)),ultimo=(n:number)=>localIso(new Date(d.getFullYear(),d.getMonth()+n+1,0,12));return p===''?{}:p==='1'?{inicio:primero(-1),fin:ultimo(-1)}:p==='3'?{inicio:primero(-2),fin:ultimo(0)}:{inicio:primero(0),fin:ultimo(0)};}
function semana(lunes:string){const hoy=new Date();hoy.setDate(hoy.getDate()-(hoy.getDay()+6)%7);if(lunes>=localIso(hoy))return 'Esta semana';hoy.setDate(hoy.getDate()-7);if(lunes===localIso(hoy))return 'La semana pasada';return 'Semana del '+new Date(lunes+'T12:00:00').toLocaleDateString('es-PE',{day:'numeric',month:'long'});}
const FILTROS:[string,(c:Comentario)=>boolean][]=[['Todos',()=>true],['Por revisar',c=>!c.revisada],['Atención',c=>c.nota!==null],['Ideas',c=>c.nota===null]];
/** Lo que dicen las encuestas anónimas de la tablet. Solo para Administrador. */
export function Opinions(){
 const [period,setPeriod]=useState('0'),[view,setView]=useState<'resultados'|'comentarios'>('resultados'),[filter,setFilter]=useState('Todos'),[link,setLink]=useState(''),[error,setError]=useState(''),[seen,setSeen]=useState<Record<number,number>>({});
 const {data,error:loadError,loading,retry}=useLoad<Datos>('/opiniones?'+new URLSearchParams(rango(period) as Record<string,string>));
 const comments=(data?.comentarios||[]).map(c=>({...c,revisada:seen[c.id]??c.revisada})),shown=comments.filter(FILTROS.find(([k])=>k===filter)![1]),pending=comments.filter(c=>!c.revisada).length;
 const open=(renovar=false)=>{setError('');api<{clave:string}>('/opiniones/enlace','POST',{renovar}).then(r=>setLink(location.origin+'/#encuesta?clave='+r.clave)).catch(e=>setError(e.message));};
 const check=(c:Comentario)=>{const next=c.revisada?0:1;setError('');setSeen(s=>({...s,[c.id]:next}));api('/opiniones/'+c.id+'/revisada','POST',{revisada:Boolean(next)}).catch(e=>{setSeen(s=>({...s,[c.id]:c.revisada}));setError(e.message);});};
 return <><Header heading="Opiniones" description=""><button type="button" className="button" onClick={()=>open()}><TabletSmartphone size={17}/>Abrir en la tablet</button></Header>
  <p className="muted opinions-intro">Las encuestas son anónimas y solo las ve la administración.</p><Notice error={error||loadError} retry={error?undefined:retry}/>
  <div className="opinions-bar"><div className="list-pills" role="group" aria-label="Ver">{([['resultados','Resultados'],['comentarios','Comentarios'+(pending?' ('+pending+')':'')]] as const).map(([k,t])=><button type="button" key={k} aria-pressed={view===k} onClick={()=>setView(k)}>{t}</button>)}</div><select aria-label="Periodo" value={period} onChange={e=>setPeriod(e.target.value)}>{PERIODOS.map(([k,t])=><option key={k} value={k}>{t}</option>)}</select></div>
  {loading?<Loading text="Contando las respuestas" shape="list"/>:!data?null:!data.encuestas&&!data.ideas?<Empty>Nadie ha respondido en estas fechas. Abre la encuesta en la tablet y dásela al paciente al terminar su cita.</Empty>
  :view==='resultados'?<><p className="opinions-count">{data.encuestas===1?'1 encuesta':data.encuestas+' encuestas'}{data.ideas>0&&(data.ideas===1?' y 1 idea suelta':' y '+data.ideas+' ideas sueltas')}. Cada barra cuenta a quienes contestaron esa pregunta.</p>
   <div className="opinions-grid">{data.resultados.map(g=><section key={g.clave}><h2>{g.titulo}</h2><p className="muted">{g.detalle}</p><ul>{g.barras.map(b=><li key={b.texto}><span>{b.texto}</span><i aria-hidden="true"><b style={{width:b.de?b.n/b.de*100+'%':0}}/></i><strong>{b.n}<small> de {b.de}</small></strong></li>)}</ul></section>)}</div></>
  :<><div className="list-pills opinions-filter" role="group" aria-label="Filtrar comentarios">{FILTROS.map(([k])=><button type="button" key={k} aria-pressed={filter===k} onClick={()=>setFilter(k)}>{k}</button>)}</div>
   {!shown.length?<Empty>{filter==='Por revisar'?'No queda nada por revisar.':'No hay comentarios de este tipo en estas fechas.'}</Empty>:<ul className="request-list opinions-list">{shown.map(c=><li key={c.id}><div>{([['Lo que más le gustó',c.gusto],[c.nota===null?'':'Qué mejoraría',c.idea],['Del local',c.local]] as const).map(([k,t])=>t&&<p key={k}>{k&&<strong>{k}: </strong>}{t}</p>)}<small>Anónimo{c.doctor?', atendido por '+c.doctor:''}. {semana(c.semana)}.</small></div>
    <span className={'badge '+(c.nota===null?'':/^(Muy m|M)ala$/.test(c.nota)?'bad':/uena$/.test(c.nota)?'good':'')}>{c.nota===null?'Idea':'Atención '+c.nota.toLowerCase()}</span><button type="button" className="button" onClick={()=>check(c)}>{c.revisada?'Volver a pendiente':'Marcar revisada'}</button></li>)}</ul>}</>}
  {link&&<TabletLink link={link} close={()=>setLink('')} renew={()=>open(true)}/>}</>;
}
function TabletLink({link,close,renew}:{link:string;close:()=>void;renew:()=>void}){
 const [note,setNote]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const copy=()=>navigator.clipboard.writeText(link).then(()=>setNote('Enlace copiado.')).catch(()=>setNote('No se pudo copiar. Selecciónalo y cópialo a mano.'));
 // Se cierra la sesión para que quien reciba la tablet no pueda entrar al sistema.
 const here=async()=>{setBusy(true);setError('');try{await api('/auth/logout','POST');go(link.split('#')[1]);location.reload();}catch(e){setError((e as Error).message);setBusy(false);}};
 return <Modal title="Encuesta en la tablet" onClose={close}><p>Abre este enlace una vez en el navegador de la tablet y déjala ahí. No necesita una cuenta.</p><label>Enlace<input readOnly value={link} onFocus={e=>e.target.select()}/></label><div className="guest-actions"><button type="button" className="button" onClick={copy}><Copy size={16}/>Copiar enlace</button></div>{note&&<p role="status">{note}</p>}
  <h3 className="tablet-here">¿Ya estás en la tablet?</h3><p>Se cerrará tu sesión aquí para que el paciente no pueda entrar al sistema.</p><Notice error={error}/><button type="button" className="button primary" disabled={busy} onClick={()=>void here()}>{busy?'Abriendo…':'Cerrar sesión y abrir la encuesta'}</button>
  <details className="pay-more"><summary>Si el enlace llegó a otras personas</summary><p>Crea uno nuevo. El anterior dejará de funcionar y tendrás que abrir el nuevo en la tablet.</p><button type="button" className="button" onClick={()=>{setNote('Listo, este es el enlace nuevo.');renew();}}>Crear otro enlace</button></details></Modal>;
}
