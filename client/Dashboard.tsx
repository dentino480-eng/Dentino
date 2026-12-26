import {useState} from 'react';
import {FileText,Plus,Users,Wallet,Stethoscope,Check} from 'lucide-react';
import {api} from './api';
import {CurvedPhoto} from './CurvedPhoto';
import {Snow,useSeason} from './Season';
import {type Row} from '../shared/modules';
import {type User,money,date,go,useLoad,Notice,Empty,Loading,Header,Badge} from './ui';
// Inicio según el rol: qué toca ahora (siguiente paciente o cobro), las citas del día con sus acciones y lo que falta resolver;
// para Administrador, además, saldos por cobrar y alertas de inventario.
export function Dashboard({user}:{user:User}){
 const [version,setVersion]=useState(0),[busy,setBusy]=useState(0),[notice,setNotice]=useState(''),[actionError,setActionError]=useState('');
 const {data,error,loading,retry}=useLoad('/dashboard',[version]);
 const admin=user.rol==='Administrador',readOnly=user.rol==='Doctor externo',clinical=user.rol!=='Recepcionista',canTreat=admin||user.rol==='Doctor',doctor=user.rol.startsWith('Doctor');
 async function setState(c:Row,estado:string){if(busy)return;setBusy(c.id_cita);setActionError('');setNotice('');
  try{await api('/clinica/citas/'+c.id_cita+'/estado','POST',{estado});
   if(estado==='Atendida'&&canTreat){go('historial?'+new URLSearchParams({id:String(c.id_paciente),tab:'planes',flujo:'1'}));return;}
   setNotice(estado==='Atendida'?'Cita de '+c.paciente+' marcada como atendida.':'Cita de '+c.paciente+' confirmada.');setVersion(v=>v+1);}
  catch(e){setActionError((e as Error).message);}finally{setBusy(0);}}
 // Cobran Administrador y Recepcionista. La Recepcionista no abre la ficha clínica, así que cobra desde Caja → Pagos del paciente.
 const cashier=admin||user.rol==='Recepcionista';
 const payLink=(c:Row,flow:boolean)=>admin?'#historial?'+new URLSearchParams({id:String(c.id_paciente),tab:'pagos',...(flow?{flujo:'1'}:{})}):'#caja?'+new URLSearchParams({id_paciente:String(c.id_paciente)});
 const open=(data?.today||[]).filter((c:Row)=>!/Cancelada|No asisti|Atendida/.test(c.estado));
 const pendingTotal=(data?.pending||[]).reduce((s:number,p:Row)=>s+Number(p.saldo),0);
 const unpaid=cashier?(data?.today||[]).filter((c:Row)=>c.estado==='Atendida'&&!Number(c.pagado)):[];
 const unconfirmed=readOnly?[]:open.filter((c:Row)=>/Pendiente|Reprogramada/.test(c.estado));
 // Recepción ve primero a quién cobrar antes de que se vaya; los demás, a quién le toca.
 const charge:Row|undefined=user.rol==='Recepcionista'?unpaid[0]:undefined,next:Row|undefined=charge?undefined:open[0];
 const hour=(c:Row)=>String(c.hora).slice(0,5),treatLink=(c:Row)=>'#historial?'+new URLSearchParams({id:String(c.id_paciente),tab:'planes',flujo:'1'});
 const season=useSeason(),heading=new Date().toLocaleDateString('es-PE',{weekday:'long',day:'numeric',month:'long'}).replace(',','');
 const done=(data?.today||[]).filter((c:Row)=>c.estado==='Atendida').length;
 return <><Header heading={(season==='navidad'?'Felices fiestas, ':'Hola, ')+user.nombre} description="">{!readOnly&&<button className="button primary" onClick={()=>go('citas?crear=1')}><Plus size={17}/>Nueva cita</button>}</Header>
  <Notice error={error||actionError} retry={retry}/>{notice&&<div className="success" role="status"><Check size={16}/>{notice}</div>}
  {loading&&!data?<Loading text="Buscando las citas de hoy" shape="home"/>:data&&<>
   <section className="now-panel"><Snow/>
    <div className="now-copy">
     {charge?<><h2>Cobra a {charge.paciente} antes de que se vaya</h2><p>Ya terminó su atención con {charge.doctor} y todavía no registra un pago hoy{charge.invitado?'. Es un invitado: pídele también sus datos':''}.</p><div className="now-actions"><a className="button mint" href={payLink(charge,true)}>Cobrar</a>{Boolean(charge.invitado)&&<a className="button on-deep" href={'#invitados?id='+charge.id_paciente}>Registrar sus datos</a>}<a className="button on-deep" href="#agenda">Ver la agenda</a></div></>
     :next?<><h2>Sigue {next.paciente}, a las {hour(next)}</h2><p>{next.motivo||'Consulta odontológica'}{doctor?'':', con '+next.doctor}.</p><div className="now-actions">{readOnly?<a className="button mint" href={'#historial?id='+next.id_paciente}>Ver su ficha</a>:<button type="button" className="button mint" disabled={busy===next.id_cita} onClick={()=>setState(next,'Atendida')}>{canTreat?'Atender':'Marcar atendida'}</button>}<a className="button on-deep" href="#agenda">{doctor?'Ver mi agenda':'Ver en la agenda'}</a></div></>
     :<><h2>{data.today.length?'Terminaron las citas de hoy':'Hoy no hay citas'}</h2><p>{data.today.length?'Revisa la agenda para preparar lo que sigue.':'Revisa la agenda para ver los próximos días.'}</p><div className="now-actions"><a className="button mint" href="#agenda">Ver la agenda</a></div></>}
    </div>
    <CurvedPhoto id="curva-inicio" position="35% 48%"/>
   </section>
   <div className="home-grid">
    <section><div className="section-head"><h2>{heading.charAt(0).toUpperCase()+heading.slice(1)}</h2><span className="muted">{data.today.length} cita{data.today.length===1?'':'s'}{done>0&&<>, {done} ya atendida{done===1?'':'s'}</>}</span></div>
     {!data.today.length?<Empty>No hay citas programadas para hoy.</Empty>:<ul className="today-list">{data.today.map((c:Row)=>{const active=!/Cancelada|No asisti|Atendida/.test(c.estado);return <li key={c.id_cita} className={(active?'':'done')+(c===next||c===charge?' now':'')}>
      <span className="time">{hour(c)}</span>
      <div className="appointment-name"><strong>{clinical?<a href={'#historial?id='+c.id_paciente}>{c.paciente}</a>:c.paciente}</strong><small>{c.motivo||'Consulta odontológica'}{doctor?'':', '+c.doctor}{c.invitado?'. Invitado':''}</small></div>
      <Badge value={c.estado}/>
      <div className="row-actions">
       {!readOnly&&/Pendiente|Reprogramada/.test(c.estado)&&<button type="button" disabled={busy===c.id_cita} onClick={()=>setState(c,'Confirmada')}>Confirmar</button>}
       {!readOnly&&active&&<button type="button" className="primary-text" disabled={busy===c.id_cita} onClick={()=>setState(c,'Atendida')}>{canTreat?'Atender':'Marcar atendida'}</button>}
       {c.estado==='Atendida'&&canTreat&&<a href={treatLink(c)}>Evolución</a>}
       {c.estado==='Atendida'&&!readOnly&&Boolean(c.invitado)&&<a href={'#invitados?id='+c.id_paciente}>Registrar</a>}
       {c.estado==='Atendida'&&cashier&&(Number(c.pagado)?<a className="paid-link" href={payLink(c,false)} title="El paciente ya registró un pago hoy. Abre sus pagos si necesitas cobrar otro servicio."><Check size={14}/>Pagado</a>:<a href={payLink(c,true)}>Cobrar</a>)}
      </div></li>;})}</ul>}
    </section>
    <div className="home-side">
     {readOnly?<section className="soft-panel"><h2>Tu acceso es de consulta</h2><p>Ves tus citas y la ficha de tus pacientes. Para cambiar una cita, habla con Recepción.</p></section>
     :<section><h2>Por resolver</h2>{!unpaid.length&&!unconfirmed.length&&!data.alerts.length?<p className="muted">Todo al día.</p>:<>
      {unpaid.map((c:Row)=><a className="alert-item" key={'c'+c.id_cita} href={payLink(c,true)}><span>Cobrar a {c.paciente}<small>{c.invitado?'Invitado, atendido':'Atendido'} hoy a las {hour(c)}, sin pago registrado</small></span><b>Cobrar</b></a>)}
      {unconfirmed.length>0&&<a className="alert-item" href="#agenda"><span>Confirmar {unconfirmed.length} cita{unconfirmed.length===1?'':'s'} de hoy<small>{unconfirmed.slice(0,3).map((c:Row)=>String(c.paciente).split(' ')[0]+' a las '+hour(c)).join(', ')}{unconfirmed.length>3?' y '+(unconfirmed.length-3)+' más':''}</small></span><b>Ver</b></a>}
      {data.alerts.map((a:Row)=><a className="alert-item" href={'#inventario?q='+encodeURIComponent(a.nombre_insumo)} key={a.id_insumo}><span>{a.nombre_insumo}<small>Quedan {a.stock_actual} {a.unidad_medida||''} y el mínimo es {a.stock_minimo}{a.fecha_vencimiento_proxima?', vence el '+date(a.fecha_vencimiento_proxima):''}</small></span><span className={'badge '+(/Vencido|Agotado/.test(a.tipo)?'bad':'')}>{a.tipo}</span></a>)}</>}</section>}
     {admin&&<section className="soft-panel"><h2>Por cobrar</h2><strong className="alerts-total">{money(pendingTotal)}</strong>
      {!data.pending.length?<p>No hay saldos pendientes.</p>:data.pending.map((p:Row)=><a className="alert-item" key={p.id_plan} href={'#historial?'+new URLSearchParams({id:String(p.id_paciente),tab:'pagos'})}><span>{p.paciente}<small>Plan #{p.id_plan}</small></span><strong>{money(p.saldo)}</strong></a>)}</section>}
     <section><h2>Accesos rápidos</h2><div className="quick-links">{[...(readOnly?[]:[['pacientes?crear=1','Registrar paciente',Users]]),...(canTreat?[['diagnosticos?crear=1','Nuevo diagnóstico',Stethoscope]]:[]),...(cashier?[['caja','Ir a la caja',Wallet]]:[]),['reportes','Ver reportes',FileText]].map(([url,text,Icon]:any)=><a key={url} href={'#'+url}><Icon size={18}/>{text}</a>)}</div><p className="muted">{data.patients} pacientes {doctor?'a tu cargo':'registrados'} y {data.plans} plan{Number(data.plans)===1?'':'es'} en curso.</p></section>
    </div>
   </div>
  </>}</>;
}
