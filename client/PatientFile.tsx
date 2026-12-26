import {lazy,useEffect,useRef,useState,type FormEvent,type ReactNode} from 'react';
import {FileText,Plus,X,Printer,Check,AlertCircle} from 'lucide-react';
import {api,asset} from './api';
import {label,type Module,type Field,type Row} from '../shared/modules';
import {revealTab} from './Navigation';
import {OdontogramVersions,OdontogramUpdate} from './Odontogram';
import {Resources} from './Resources';
import {money,date,go,title,useLoad,Notice,Empty,Loading,clinicalLink,Header,Badge,Modal,SignDialog,localIso,isToday,dia,capital,edad} from './ui';
const PatientPayments=lazy(()=>import('./PatientPayments').then(m=>({default:m.PatientPayments})));
// Avisos clínicos importantes (alergias, medicación, enfermedades) a partir de los antecedentes; ignora respuestas negativas.
export const negative=/^(no\b|no aplica|ningun[oa]?s?\b|ninguno|sin\b|niega|n\/a|-+|0)$|^(no|sin|ningun[oa]?|niega)\b/i;
export function clinicalWarnings(a?:Row){
 if(!a)return [] as string[];
 const has=(v:unknown)=>v!==null&&v!==undefined&&String(v).trim()!==''&&!negative.test(String(v).trim());
 const yes=(v:unknown)=>v===1||v==='1'||/^s[ií]$/i.test(String(v??'').trim());
 const list:string[]=[];
 const allergy=[a.alergias,a.alergico_cuales].filter(has).join(' · ');
 if(allergy)list.push('Alergias: '+allergy);else if(yes(a.alergico_medicamentos_comida))list.push('Alérgico a medicamentos o comida');
 const meds=[a.medicacion_actual,a.medicacion_cuales].filter(has).join(' · ');
 if(meds)list.push('Medicación: '+meds);else if(yes(a.toma_medicacion_actualmente))list.push('Toma medicación actualmente');
 if(yes(a.diabetes))list.push('Diabetes');
 if(yes(a.hipertension))list.push('Hipertensión');
 if(yes(a.coagulacion_alterada))list.push('Problemas de coagulación');
 if(yes(a.embarazada))list.push('Embarazada');
 if(has(a.otras_enfermedades))list.push('Otras enfermedades: '+a.otras_enfermedades);
 return list;
}
const pieza=(d:unknown)=>d?'pieza '+d:'toda la boca';
// Pasos de la atención guiada: cita atendida → evolución → pago → comprobante (se abre desde «Atender» en el inicio).
export function FlowSteps({canPay,evolved,paid,active,show,exit}:{canPay:boolean;evolved:boolean;paid:boolean;active:string;show:(k:string)=>void;exit:()=>void}){
 const steps:[string,boolean,string|null,string][]=[['Cita atendida',true,null,''],['Registrar evolución',evolved,'planes','En «Planes», pulsa «Registrar» en el tratamiento realizado.'],...(canPay?[['Registrar pago',paid,'pagos','Elige el servicio y registra el monto recibido.'] as [string,boolean,string,string],['Emitir comprobante',false,'pagos','Tras el pago, elige «Emitir boleta» o «Emitir factura».'] as [string,boolean,string,string]]:[])];
 const current=steps.findIndex(([,done])=>!done);
 return <section className="flow-steps" aria-label="Atención guiada"><ol>{steps.map(([text,done,tab],i)=><li key={text} className={done?'done':i===current?'current':''}>{tab&&!done?<button type="button" onClick={()=>show(tab)} aria-current={tab===active&&i===current?'step':undefined}><span>{i+1}</span>{text}</button>:<span className="flow-step"><span>{done?<Check size={12}/>:i+1}</span>{text}</span>}</li>)}</ol>
  <p className="muted">{current>=0?steps[current][3]:'Atención completa.'}{!canPay&&current<0?' El cobro lo registra Administración.':''}</p><button type="button" className="button small" onClick={exit}>Salir de la atención guiada</button></section>;
}
// Ficha del paciente: centro de trabajo clínico organizado en pestañas. Al imprimir se incluyen todas las secciones de la historia.
export const fileTabs:[string,string][]=[['resumen','Resumen'],['antecedentes','Antecedentes'],['diagnosticos','Odontograma'],['planes','Planes'],['evoluciones','Evoluciones'],['examenes','Exámenes'],['citas','Citas'],['pagos','Pagos']];
export function History({id,tab,flow=false,modules,canPay,canEdit,canSchedule,userId,role}:{id:string;tab:string;flow?:boolean;modules:Module[];canPay:boolean;canEdit:boolean;canSchedule:boolean;userId:number;role:string}){
 const [evolved,setEvolved]=useState(false),[paid,setPaid]=useState(false);
 const [reload,setReload]=useState(0),[updating,setUpdating]=useState<Row|null>(null),[signing,setSigning]=useState<[string,number]|null>(null);
 const {data,error,loading,retry}=useLoad('/clinica/pacientes/'+id+'/historial',[reload]);
 const citas=modules.find(m=>m.key==='citas');
 const tabs=fileTabs.filter(([k])=>(k!=='pagos'||canPay)&&(k!=='citas'||citas));
 const active=tabs.some(([k])=>k===tab)?tab:'resumen';
 const panel=(k:string)=>'tab-panel'+(active===k?'':' print-only');
 const show=(k:string)=>go('historial?'+new URLSearchParams({id,tab:k,...(flow?{flujo:'1'}:{})}));
 if(loading&&!data)return <Loading text="Abriendo la ficha" shape="file"/>;
 if(!data)return <><Header heading="Ficha clínica" description=""/><Notice error={error} retry={retry}/></>;
 const p=data.paciente,diagnoses:Row[]=data.diagnosticos,plans:Row[]=data.planes,history:Row|undefined=data.antecedentes[0];
 const net=(x:Row)=>Math.max(0,Number(x.costo_total)-Number(x.descuento_aplicado));
 const billable=plans.filter(x=>x.estado_plan!=='Abandonado'),total=billable.reduce((s,x)=>s+net(x),0),paidSum=billable.reduce((s,x)=>s+Number(x.monto_pagado||0),0);
 const pending=billable.reduce((s,x)=>s+Math.max(0,net(x)-Number(x.monto_pagado)),0);
 const evolutions:Row[]=data.evoluciones,appointments:Row[]=data.citas,today=localIso(),now=new Date().toTimeString().slice(0,5);
 const nextVisit=evolutions.map(e=>String(e.proxima_cita_sugerida||'').slice(0,10)).filter(v=>v>=today).sort()[0];
 const live=(c:Row)=>!/Cancelada|No asisti/.test(String(c.estado)),when=(c:Row)=>String(c.fecha).slice(0,10)+' '+String(c.hora).slice(0,5);
 const upcoming=appointments.filter(c=>live(c)&&c.estado!=='Atendida'&&when(c)>today+' '+now).sort((x,y)=>when(x).localeCompare(when(y)))[0];
 const lastVisit=appointments.filter(c=>c.estado==='Atendida').sort((x,y)=>when(y).localeCompare(when(x)))[0];
 const todayVisit=appointments.filter(c=>live(c)&&isToday(c.fecha)).sort((x,y)=>when(x).localeCompare(when(y)))[0];
 const warnings=clinicalWarnings(history),years=edad(p.fecha_nacimiento);
 const exams:Row[]=diagnoses.flatMap(d=>d.examenes.map((x:Row)=>({...x,diagnostico:d})));
 const chartToday=diagnoses.some(d=>isToday(d.versiones?.[0]?.fecha_registro)||isToday(d.fecha_diagnostico)),evolutionToday=evolutions.find(e=>isToday(e.fecha_evolucion));
 const steps:[string,string,string][]=todayVisit?[
  ['Cita',(todayVisit.estado==='Atendida'?'Atendida':todayVisit.estado)+' hoy a las '+String(todayVisit.hora).slice(0,5),todayVisit.estado==='Atendida'?'done':''],
  ['Odontograma',chartToday?'Actualizado hoy':'Sin cambios hoy',chartToday?'done':''],
  ['Tratamiento',evolutionToday?'Evolución registrada':'Falta la evolución de hoy',evolutionToday?'done':''],
  ['Cobro',pending>0?'Faltan '+money(pending):total>0?'Pagado':'Sin plan por cobrar',pending>0?'warn':total>0?'done':''],
  ['Próxima cita',upcoming?capital(dia(upcoming.fecha))+' a las '+String(upcoming.hora).slice(0,5):'Sin programar',upcoming?'done':'']]:[];
 const newVisit=clinicalLink('citas',id,{crear:'1',id_paciente:id},'citas');
 const facts=(list:[string,ReactNode][])=><dl className="fact-lines">{list.filter(([,v])=>v!==null&&v!==undefined&&v!=='').map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>;
 return <>
  <Header heading={title(p)} description={[years!==null?years+' años':'',p.invitado?(years===null?'Invitado':'invitado'):'DNI '+(p.dni||'sin registrar'),lastVisit?'última visita '+dia(lastVisit.fecha):''].filter(Boolean).join(', ')}>
   <button className="button" onClick={()=>window.print()}><Printer size={16}/>Imprimir historia</button>
   {canSchedule&&<a className="button" href={newVisit}>Nueva cita</a>}
   {canPay&&pending>0&&<button type="button" className="button primary" onClick={()=>show('pagos')}>Cobrar {money(pending)}</button>}
  </Header>
  <p className="print-only">Historia impresa el {date(localIso())}.</p>
  <Notice error={error}/>
  {Boolean(p.invitado)&&<div className="guest-match no-print" role="note"><p>Todavía es un invitado. Puedes atenderlo y llenar su ficha; sus datos se completan después.</p>{canSchedule&&<a className="button" href={'#invitados?id='+id}>Registrar sus datos</a>}</div>}
  {warnings.length>0&&<div className="notice patient-alert" role="note"><AlertCircle size={18}/><span>{warnings.join('. ')}. Revisa antes de recetar.</span></div>}
  {flow&&<FlowSteps canPay={canPay} evolved={evolved} paid={paid} active={active} show={show} exit={()=>go('historial?'+new URLSearchParams({id,tab:active}))}/>}
  <nav className="section-tabs patient-tabs" aria-label="Secciones de la ficha">{tabs.map(([k,text])=><button type="button" key={k} ref={active===k?revealTab:undefined} className={active===k?'active':''} aria-current={active===k?'page':undefined} onClick={()=>show(k)}>{text}</button>)}</nav>

  <div className={panel('resumen')}>
   {steps.length>0&&<section className="visit-steps"><h2>Cómo va su atención de hoy</h2><ol>{steps.map(([name,text,state])=><li key={name} className={state}><strong>{name}</strong><span>{text}</span></li>)}</ol></section>}
   <div className="file-grid"><div className="file-main">
    <section><div className="section-head"><h2>Lo último</h2>{evolutions.length>0&&<button type="button" className="text-link" onClick={()=>show('evoluciones')}>Ver evoluciones</button>}</div>
     {evolutions.length?evolutions.slice(0,3).map(e=><p key={e.id_evolucion} className="last-note"><strong>{capital(dia(e.fecha_evolucion))}{e.doctor?', '+e.doctor:''}.</strong> {e.descripcion_procedimiento}</p>):<p className="muted">Todavía no hay evoluciones.{canEdit&&!diagnoses.length?' Empieza por el odontograma.':''}</p>}
     {canEdit&&<div className="header-actions no-print">{!history&&<a className="button primary" href={'#primera-visita?id='+id}>Empezar la primera visita</a>}{!diagnoses.length?<a className={history?'button primary':'button'} href={clinicalLink('diagnosticos',id,{crear:'1',id_paciente:id},'diagnosticos')}>Hacer el primer odontograma</a>:plans.length>0?<button type="button" className="button" onClick={()=>show('evoluciones')}>Registrar evolución</button>:<button type="button" className="button" onClick={()=>show('planes')}>Crear su plan</button>}</div>}</section>
    <section><div className="section-head"><h2>Datos de contacto</h2>{canSchedule&&<a className="text-link" href={p.invitado?'#invitados?id='+id:clinicalLink('pacientes',id,{editar:id},'resumen')}>Editar</a>}</div>
     {facts([['Teléfono',p.telefono],['Correo',p.correo],['Dirección',p.direccion],['Fecha de nacimiento',p.fecha_nacimiento?date(p.fecha_nacimiento):''],['En una urgencia, llamar a',[history?.urgencia_llamar_a,history?.parentesco_nombre].filter(Boolean).join(', ')]])}</section>
   </div><aside className="file-side">
    {total>0&&<section className="soft-panel"><h2>{pending>0?'Falta '+money(pending):'No debe nada'}</h2><progress max={total} value={Math.min(paidSum,total)} aria-label={'Pagó '+money(paidSum)+' de '+money(total)}/><p>Pagó {money(paidSum)} de {money(total)}</p><button type="button" className="text-link no-print" onClick={()=>show(canPay?'pagos':'planes')}>{canPay?'Ver pagos':'Ver el plan'}</button></section>}
    <section className="soft-panel">{upcoming?<><h2>Su próxima cita</h2><p>{capital(dia(upcoming.fecha))} a las {String(upcoming.hora).slice(0,5)}{upcoming.motivo?', '+upcoming.motivo:''}. {upcoming.estado}.</p></>:<><h2>Le falta una cita</h2><p>{nextVisit?'El doctor sugirió verlo '+(isToday(nextVisit)?'hoy':'cerca del '+dia(nextVisit))+'.':'No tiene ninguna cita programada.'}</p>{canSchedule&&<a className="button no-print" href={nextVisit?clinicalLink('citas',id,{crear:'1',id_paciente:id,fecha:nextVisit},'citas'):newVisit}>{nextVisit?'Programar control':'Programar cita'}</a>}</>}</section>
   </aside></div>
  </div>

  <div className={panel('antecedentes')}><Background history={history} patient={id} canEdit={canEdit} onChanged={()=>setReload(r=>r+1)}/></div>

  <div className={panel('diagnosticos')}>
   <div className="section-head"><h2 id="clinical-odontogramas">Odontograma</h2>{canEdit&&<a className="button" href={clinicalLink('diagnosticos',id,{crear:'1',id_paciente:id},'diagnosticos')}><Plus size={16}/>Nuevo diagnóstico</a>}</div>{!diagnoses.length&&<Empty>Todavía no tiene odontograma. Se crea con el primer diagnóstico.</Empty>}
   {diagnoses.map((d:Row)=><section className="diagnosis" key={d.id_diagnostico}><div className="diagnosis-head"><div><h3>{d.observaciones_generales||'Diagnóstico'}</h3><p>{capital(dia(d.fecha_diagnostico))}, {d.doctor}</p></div>{d.firmado?<span className="badge good" title={'Firmado el '+date(d.fecha_firma)}>Firmado por {d.firmante}</span>:<span className="badge">Falta firmar</span>}</div>
    <OdontogramVersions diagnosis={d}/>
    <div className="header-actions no-print">{canEdit&&<button type="button" className="button primary" onClick={()=>setUpdating(d)}>Actualizar odontograma</button>}{canEdit&&!d.firmado&&<a className="button" href={clinicalLink('diagnosticos',id,{editar:String(d.id_diagnostico)},'diagnosticos')}>Editar diagnóstico</a>}{d.puede_firmar?<button type="button" className="button" onClick={()=>setSigning(['diagnosticos',d.id_diagnostico])}>Firmar</button>:null}</div></section>)}
  </div>

  <div className={panel('planes')}><PlansSection data={data} patient={id} canPay={canPay} canEdit={canEdit} userId={userId} role={role} onChanged={()=>setReload(r=>r+1)} onPay={()=>show('pagos')} onEvolution={()=>{setEvolved(true);if(flow&&canPay)show('pagos');}}/></div>

  <div className={panel('evoluciones')}><Evolutions data={data} canEdit={canEdit} userId={userId} role={role} onSign={e=>setSigning(['evoluciones',e])} onSaved={()=>{setReload(r=>r+1);setEvolved(true);if(flow&&canPay)show('pagos');}}/></div>

  <div className={panel('examenes')}><div className="section-head"><h2>Radiografías y archivos</h2>{canEdit&&diagnoses.length>0&&<a className="button primary" href={clinicalLink('examenes',id,{crear:'1',id_diagnostico:String(diagnoses[0].id_diagnostico)},'examenes')}>Subir examen</a>}</div>
   {!diagnoses.length?<Empty>Registra un diagnóstico para poder asociar exámenes.</Empty>:!exams.length?<Empty>Todavía no hay radiografías ni archivos.</Empty>:<div className="exam-grid">{exams.map((x:Row)=>{const image=/\.(png|jpe?g|webp)$/i.test(String(x.ruta_archivo));return <figure key={x.id_examen}><a href={asset(x.ruta_archivo)} target="_blank" rel="noreferrer" aria-label={'Abrir '+(x.tipo_examen||'examen')}>{image?<img src={asset(x.ruta_archivo)} alt="" loading="lazy"/>:<span><FileText size={32}/>Abrir el archivo</span>}</a><figcaption><strong>{x.tipo_examen||'Examen'}</strong><span>{capital(dia(x.fecha_subida))}{x.notas?'. '+x.notas:''}</span>{canEdit&&<a className="text-link no-print" href={clinicalLink('examenes',id,{editar:String(x.id_examen)},'examenes')}>Editar</a>}</figcaption></figure>;})}</div>}
  </div>

  {active==='citas'&&citas&&<div className="tab-panel"><Resources key={'citas-'+id} mod={citas} filter={new URLSearchParams({id_paciente:id})} canWrite={canSchedule} embedded/></div>}
  {active==='pagos'&&canPay&&<div className="tab-panel"><PatientPayments initialPatient={id} embedded onPaid={()=>{setPaid(true);setReload(r=>r+1);}}/></div>}

  {updating&&<OdontogramUpdate diagnosis={updating} onClose={()=>setUpdating(null)} onSaved={()=>{setUpdating(null);setReload(r=>r+1);}}/>}
  {signing&&<SignDialog path={'/firma/'+signing[0]+'/'+signing[1]} onClose={()=>setSigning(null)} onSigned={()=>{setSigning(null);setReload(r=>r+1);}}/>}
 </>;
}
export const treatmentDone=(state:unknown)=>/Realizado|Finalizado|Completado/i.test(String(state??''));
export const toothOk=(value:string)=>{if(!value)return true;const n=Number(value);return Number.isInteger(n)&&[1,2,3,4,5,6,7,8].includes(Math.floor(n/10))&&n%10>=1&&n%10<=(n<50?8:5);};
// Planes de tratamiento del paciente: cada plan con sus tratamientos y las evoluciones de cada uno.
export function PlansSection({data,patient,canPay,canEdit,userId,role,onChanged,onPay,onEvolution}:{data:Row;patient:string;canPay:boolean;canEdit:boolean;userId:number;role:string;onChanged:()=>void;onPay?:()=>void;onEvolution?:()=>void}){
 const [wizard,setWizard]=useState<number|null>(null),[evolving,setEvolving]=useState<Row|null>(null);
 const diagnoses:Row[]=data.diagnosticos,plans:Row[]=data.planes,evolutions:Row[]=data.evoluciones;
 return <section><div className="section-head"><h2 id="clinical-planes">{plans.length===1?'Plan de tratamiento':'Planes de tratamiento'}</h2>{canEdit&&diagnoses.length>0&&<button type="button" className={plans.length?'button':'button primary'} onClick={()=>setWizard(diagnoses[0].id_diagnostico)}><Plus size={16}/>Nuevo plan</button>}</div>
  {!diagnoses.length&&<p>Registra un diagnóstico para poder crear un plan de tratamiento.</p>}
  {diagnoses.length>0&&!plans.length&&<Empty>Este paciente aún no tiene planes. Crea el primero con «Nuevo plan»: eliges los tratamientos y sus piezas en un solo paso.</Empty>}
  {plans.map(p=>{
   const dx=diagnoses.find(d=>d.id_diagnostico===p.id_diagnostico),net=Math.max(0,Number(p.costo_total)-Number(p.descuento_aplicado)),due=Math.max(0,net-Number(p.monto_pagado)),done=p.detalles.filter((d:Row)=>treatmentDone(d.estado_tratamiento)).length;
   return <article className="file-grid plan" key={p.id_plan}>
    <div className="file-main"><div className="diagnosis-head"><div><h3>Plan #{p.id_plan}</h3><p>{p.detalles.length>0?done+' de '+p.detalles.length+' tratamientos realizados. ':''}{dx?'Del diagnóstico de '+dia(dx.fecha_diagnostico)+'.':''}</p></div><Badge value={p.estado_plan}/></div>
     {!p.detalles.length?<div className="notice-soft">Este plan aún no tiene tratamientos. Añade el primero para calcular el presupuesto.</div>:<table className="plan-table"><thead><tr><th>Tratamiento</th><th>Dónde</th><th>Estado</th>{canEdit&&<th className="no-print">Acción</th>}<th className="num">Costo</th></tr></thead><tbody>{p.detalles.map((d:Row)=>{const list=evolutions.filter(e=>e.id_detalle_plan===d.id_detalle_plan);return <tr key={d.id_detalle_plan}>
      <td><strong>{d.nombre_tratamiento}</strong>{list.slice(0,1).map(e=><small key={e.id_evolucion}>{capital(dia(e.fecha_evolucion))}: {e.descripcion_procedimiento}</small>)}{list.length>1&&<small>y {list.length-1} evolución{list.length>2?'es':''} más</small>}</td><td data-label="Dónde">{capital(pieza(d.diente))}</td><td data-label="Estado"><Badge value={d.estado_tratamiento}/></td>
      {canEdit&&<td className="no-print"><button type="button" className="text-link" aria-label={'Registrar evolución de '+d.nombre_tratamiento+', '+pieza(d.diente)} onClick={()=>setEvolving({...d,id_plan:p.id_plan,id_doctor:dx?.id_doctor})}>Registrar</button></td>}<td className="num" data-label="Costo">{money(d.costo_unitario)}</td></tr>;})}</tbody></table>}
     {canEdit&&<div className="header-actions no-print"><a className="button" href={clinicalLink('detalles',patient,{crear:'1',id_plan:String(p.id_plan)},'planes')}>Añadir tratamiento</a></div>}</div>
    <aside className="file-side"><section className="soft-panel"><h2>Presupuesto</h2><dl className="cash-lines"><div><dt>Suma</dt><dd>{money(p.costo_total)}</dd></div>{Number(p.descuento_aplicado)>0&&<div><dt>Descuento</dt><dd>− {money(p.descuento_aplicado)}</dd></div>}<div><dt>Pagado</dt><dd>− {money(p.monto_pagado)}</dd></div><div className="total"><dt>Falta pagar</dt><dd>{money(due)}</dd></div></dl>
     <div className="stack-buttons no-print">{canPay&&due>0&&(onPay?<button type="button" className="button primary" onClick={onPay}>Cobrar</button>:<a className="button primary" href={'#caja?'+new URLSearchParams({id_paciente:patient,id_plan:String(p.id_plan)})}>Cobrar</a>)}{canEdit&&<a className="button" href={clinicalLink('planes',patient,{editar:String(p.id_plan)},'planes')}>Editar plan o descuento</a>}{p.detalles.length>0&&<a className="button" href={'#presupuesto?'+new URLSearchParams({id:patient,plan:String(p.id_plan)})}>Imprimir presupuesto</a>}</div></section></aside>
   </article>;})}
  {wizard!==null&&<PlanWizard diagnoses={diagnoses} initial={wizard} onClose={()=>setWizard(null)} onSaved={()=>{setWizard(null);onChanged();}}/>}
  {evolving&&<EvolutionDialog detail={evolving} doctorId={role==='Doctor'?userId:Number(evolving.id_doctor||userId)} onClose={()=>setEvolving(null)} onSaved={()=>{setEvolving(null);onChanged();onEvolution?.();}}/>}
 </section>;
}
// Historia de evoluciones y, al lado, el formulario para registrar la de hoy.
function Evolutions({data,canEdit,userId,role,onSign,onSaved}:{data:Row;canEdit:boolean;userId:number;role:string;onSign:(id:number)=>void;onSaved:()=>void}){
 const doctors=new Map<number,number>(data.diagnosticos.map((d:Row)=>[d.id_diagnostico,d.id_doctor]));
 const details:Row[]=data.planes.flatMap((p:Row)=>p.detalles.map((d:Row)=>({...d,id_plan:p.id_plan,estado_plan:p.estado_plan,id_doctor:doctors.get(p.id_diagnostico)})));
 const open=details.filter(d=>d.estado_plan!=='Abandonado').sort((x,y)=>Number(treatmentDone(x.estado_tratamiento))-Number(treatmentDone(y.estado_tratamiento)));
 const [chosen,setChosen]=useState(''),[round,setRound]=useState(0),detail=open.find(d=>String(d.id_detalle_plan)===chosen)||open[0];
 return <div className="file-grid"><section className="file-main"><h2 id="clinical-evoluciones">Historia del tratamiento</h2>{!data.evoluciones.length?<Empty>Aún no hay evoluciones.{open.length?'':' Primero crea un plan con sus tratamientos.'}</Empty>:<ol className="evolutions">{data.evoluciones.map((e:Row)=>{const d=details.find(x=>x.id_detalle_plan===e.id_detalle_plan);return <li key={e.id_evolucion}>
   <div className="diagnosis-head"><h3>{capital(dia(e.fecha_evolucion))}{d?'. '+d.nombre_tratamiento+', '+pieza(d.diente):''}</h3>{e.firmado?<span className="badge good" title={'Firmado el '+date(e.fecha_firma)}>Firmado</span>:<span className="badge">Falta firmar</span>}</div>
   <p>{e.descripcion_procedimiento}</p><small>{e.doctor}.{e.proxima_cita_sugerida?' Control sugerido: '+dia(e.proxima_cita_sugerida)+'.':''}{!e.firmado&&!e.puede_firmar?' Solo la puede firmar quien atendió, con su PIN.':''}</small>
   {e.puede_firmar?<button type="button" className="button small no-print" onClick={()=>onSign(e.id_evolucion)}>Firmar</button>:null}</li>;})}</ol>}</section>
  {canEdit&&detail&&<aside className="file-side no-print"><section className="soft-panel"><h2>Registrar evolución</h2><label>Tratamiento<select value={detail.id_detalle_plan} onChange={e=>setChosen(e.target.value)}>{open.map(d=><option key={d.id_detalle_plan} value={d.id_detalle_plan}>{d.nombre_tratamiento}, {pieza(d.diente)}{treatmentDone(d.estado_tratamiento)?' (realizado)':''}</option>)}</select></label>
   <EvolutionForm key={detail.id_detalle_plan+'-'+round} detail={detail} doctorId={role==='Doctor'?userId:Number(detail.id_doctor||userId)} onSaved={()=>{setRound(r=>r+1);setChosen('');onSaved();}}/></section></aside>}
 </div>;
}
// Antecedentes: arriba lo que cambia la atención, después lo que figura como «No».
function Background({history:h,patient,canEdit,onChanged}:{history?:Row;patient:string;canEdit:boolean;onChanged:()=>void}){
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 if(!h)return <section><h2 id="clinical-antecedentes">Antecedentes</h2><Empty>Todavía no tiene antecedentes. Pregúntale por alergias, enfermedades y medicinas antes de atender.</Empty>{canEdit&&<a className="button primary no-print" href={'#primera-visita?id='+patient}>Empezar la primera visita</a>}</section>;
 const link=clinicalLink('antecedentes',patient,{editar:String(h.id_antecedente)},'antecedentes');
 const skip=/^(id_|ultima_actualizacion|motivo_consulta|como_se_entero|urgencia_llamar_a|parentesco_nombre|firma_paciente)/,no=(v:unknown)=>v===0||v==='0'||v==='No',entries=Object.entries(h).filter(([k,v])=>!skip.test(k)&&v!==null&&v!==''&&v!=='No aplica');
 const yes=entries.filter(([,v])=>!no(v)&&!(typeof v==='string'&&negative.test(v.trim()))),allergic=yes.some(([k])=>k==='alergias'||k==='alergico_cuales'),medicated=yes.some(([k])=>k==='medicacion_actual'||k==='medicacion_cuales'),
  // Un «No» que el texto escrito contradice no se muestra: el dato escrito manda.
  none=entries.filter(([k,v])=>no(v)&&!(allergic&&k==='alergico_medicamentos_comida')&&!(medicated&&k==='toma_medicacion_actualmente')),days=Math.max(0,Math.round((Date.parse(localIso())-Date.parse(String(h.ultima_actualizacion||'').slice(0,10)))/86400000));
 // Guardar sin cambios renueva la fecha de actualización en el servidor.
 async function same(){if(busy)return;setBusy(true);setError('');try{await api('/recursos/antecedentes/'+h!.id_antecedente,'PUT',{alergias:h!.alergias});onChanged();}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 return <div className="file-grid"><div className="file-main"><section><h2 id="clinical-antecedentes">Lo que debes saber antes de atender</h2>{yes.length?<dl className="fact-lines">{yes.map(([k,v])=><div key={k}><dt>{fact(k)}</dt><dd>{v===1||v==='1'?'Sí':String(v)}</dd></div>)}</dl>:<p className="muted">No hay alergias, enfermedades ni medicinas registradas.</p>}</section>
   {none.length>0&&<section><h2>Figura que no</h2><p>{capital(none.map(([k])=>fact(k).toLowerCase().replace('vih','VIH').replace('ets','ETS')).join(', '))}.</p></section>}</div>
  <aside className="file-side"><section className="soft-panel"><h2>{Number.isNaN(days)?'Sin fecha de actualización':days===0?'Actualizados hoy':'Actualizados hace '+days+(days===1?' día':' días')}</h2><Notice error={error}/>{canEdit&&<><p>Pregúntale si algo cambió.{days===0?'':' Si todo sigue igual, márcalo y queda la fecha de hoy.'}</p><div className="stack-buttons no-print">{days!==0&&<button type="button" className="button primary" disabled={busy} onClick={same}>{busy?'Guardando…':'Todo sigue igual'}</button>}<a className="button" href={link}>Cambiar algo</a></div></>}</section>
   {h.motivo_consulta&&<section className="soft-panel"><h2>Motivo de su primera consulta</h2><p>{h.motivo_consulta}</p></section>}</aside></div>;
}
const FACTS:Record<string,string>={hipertension:'Hipertensión',medicacion_actual:'Medicinas que toma',hospitalizado_ultimos_2_anos:'Hospitalizado en los últimos 2 años',atencion_medica_ultimos_2_anos:'Atención médica en los últimos 2 años',alergico_medicamentos_comida:'Alergia a medicamentos o comida',alergico_cuales:'A qué es alérgico',sangrado_tratado:'Sangrado que necesitó tratamiento',infarto_cardiaco:'Infarto',insuficiencia_cardiaca:'Insuficiencia cardiaca',tratamiento_oncologico:'Tratamiento oncológico',coagulacion_alterada:'Problemas de coagulación',presion_alta:'Presión alta',vih_sida_ets:'VIH, sida o ETS',toma_medicacion_actualmente:'Toma medicinas',medicacion_cuales:'Cuáles medicinas',anestesia_aplicada:'Anestesia dental antes',convulsiones_desmayos:'Convulsiones o desmayos',hospitalizado_por_que:'Por qué se hospitalizó',hospitalizado_donde:'Dónde se hospitalizó',dando_lactar:'Dando de lactar'};
const fact=(k:string)=>FACTS[k]||label(k);
// Crea un plan con varios tratamientos de una vez.
export function PlanWizard({diagnoses,initial,onClose,onSaved}:{diagnoses:Row[];initial:number;onClose:()=>void;onSaved:()=>void}){
 const [catalog,setCatalog]=useState<Row[]>([]),[states,setStates]=useState<string[]>(['Propuesto']),[diagnosis,setDiagnosis]=useState(initial),[state,setState]=useState('Propuesto'),[discount,setDiscount]=useState('0'),[lines,setLines]=useState<Row[]>([{id:'',tooth:'',cost:''}]),[busy,setBusy]=useState(false),[error,setError]=useState('');
 useEffect(()=>{api<Row[]>('/clinica/catalogo').then(setCatalog).catch(e=>setError(e.message));api<{fields:Field[]}>('/recursos/planes/meta').then(m=>{const options=m.fields.find(f=>f.name==='estado_plan')?.options;if(options?.length)setStates(options);}).catch(()=>{});},[]);
 const setLine=(index:number,patch:Row)=>setLines(list=>list.map((l,i)=>i===index?{...l,...patch}:l));
 const choose=(index:number,id:string)=>{const item=catalog.find(c=>String(c.id)===id);setLine(index,{id,cost:item?String(item.precio??''):''});};
 const total=lines.reduce((sum,l)=>sum+(Number(l.cost)||0),0),discountValue=Number(discount)||0,net=Math.max(0,total-discountValue);
 const valid=lines.length>0&&lines.every(l=>l.id&&l.cost!==''&&Number(l.cost)>=0&&toothOk(l.tooth))&&discountValue>=0&&discountValue<=total;
 async function submit(e:FormEvent){e.preventDefault();if(busy||!valid)return;setBusy(true);setError('');try{await api('/clinica/planes/completo','POST',{id_diagnostico:diagnosis,estado_plan:state,descuento_aplicado:discountValue,tratamientos:lines.map(l=>({id_tratamiento:Number(l.id),diente:l.tooth?Number(l.tooth):null,costo_unitario:Number(l.cost)}))});onSaved();}catch(err){setError((err as Error).message);}finally{setBusy(false);}}
 return <Modal title="Nuevo plan de tratamiento" onClose={onClose}><form onSubmit={submit}>
  <Notice error={error}/>
  <div className="form-grid">
   {diagnoses.length>1&&<label className="full">Diagnóstico<select value={diagnosis} onChange={e=>setDiagnosis(Number(e.target.value))}>{diagnoses.map(d=><option key={d.id_diagnostico} value={d.id_diagnostico}>{date(d.fecha_diagnostico)} · {String(d.observaciones_generales||'').slice(0,60)}</option>)}</select></label>}
   <label>Estado del plan<select value={state} onChange={e=>setState(e.target.value)}>{states.map(s=><option key={s} value={s}>{s}</option>)}</select></label>
   <label>Descuento (S/)<input type="number" min="0" step="0.01" value={discount} onChange={e=>setDiscount(e.target.value)}/></label>
  </div>
  <h4>Tratamientos</h4>
  <div className="plan-lines">{lines.map((l,i)=><div className="plan-line" key={i}>
   <label>Tratamiento<select value={l.id} onChange={e=>choose(i,e.target.value)} required><option value="">Elige un tratamiento…</option>{catalog.map(c=><option key={c.id} value={c.id}>{c.nombre}{c.precio!==null&&c.precio!==undefined?' · '+money(c.precio):''}</option>)}</select></label>
   <label>Pieza<input inputMode="numeric" maxLength={2} placeholder="11" value={l.tooth} onChange={e=>setLine(i,{tooth:e.target.value.replace(/\D/g,'')})} aria-invalid={!toothOk(l.tooth)}/></label>
   <label>Costo (S/)<input type="number" min="0" step="0.01" value={l.cost} onChange={e=>setLine(i,{cost:e.target.value})} required/></label>
   {lines.length>1&&<button type="button" className="icon-btn" aria-label="Quitar tratamiento" onClick={()=>setLines(list=>list.filter((_,k)=>k!==i))}><X size={18}/></button>}
  </div>)}</div>
  <button type="button" className="button small" onClick={()=>setLines(list=>[...list,{id:'',tooth:'',cost:''}])}><Plus size={14}/>Añadir otro tratamiento</button>
  <div className="plan-total"><span>Total <strong>{money(total)}</strong></span>{discountValue>0&&<span>Descuento <strong>−{money(discountValue)}</strong></span>}<span>A pagar <strong>{money(net)}</strong></span></div>
  {discountValue>total&&<small>El descuento no puede ser mayor que el total.</small>}
  <div className="form-footer"><button type="button" className="button" onClick={onClose}>Cancelar</button><button className="button primary" disabled={busy||!valid}>{busy?'Guardando…':'Crear plan'}</button></div>
 </form></Modal>;
}
// Registra una evolución y, si se desea, actualiza el estado del tratamiento.
function EvolutionForm({detail,doctorId,onSaved,onStored,onCancel}:{detail:Row;doctorId:number;onSaved:()=>void;onStored?:()=>void;onCancel?:()=>void}){
 const [text,setText]=useState(''),[next,setNext]=useState(''),[status,setStatus]=useState(String(detail.estado_tratamiento||'')),[states,setStates]=useState<string[]>([]),[busy,setBusy]=useState(false),[error,setError]=useState(''),[saved,setSaved]=useState(false);
 useEffect(()=>{api<{fields:Field[]}>('/recursos/detalles/meta').then(m=>{const options=m.fields.find(f=>f.name==='estado_tratamiento')?.options;if(options?.length)setStates(options);}).catch(()=>{});},[]);
 async function submit(e:FormEvent){e.preventDefault();if(busy||saved)return;if(text.trim().length<3){setError('Describe el procedimiento realizado.');return;}setBusy(true);setError('');let stored=false;
  try{await api('/recursos/evoluciones','POST',{id_detalle_plan:detail.id_detalle_plan,id_doctor:doctorId,descripcion_procedimiento:text.trim(),proxima_cita_sugerida:next||null});stored=true;setSaved(true);onStored?.();
   if(status&&status!==detail.estado_tratamiento)await api('/recursos/detalles/'+detail.id_detalle_plan,'PUT',{estado_tratamiento:status});onSaved();}
  catch(err){setError((stored?'La evolución se guardó, pero no se pudo cambiar el estado: ':'')+(err as Error).message);}finally{setBusy(false);}}
 return <form className="stack-form" onSubmit={submit}><Notice error={error}/>
  <label>¿Qué se hizo?<textarea value={text} onChange={e=>setText(e.target.value)} rows={4} maxLength={1000} required placeholder="Describe lo que se hizo en esta sesión"/></label>
  {states.length>0&&<label>¿Cómo quedó el tratamiento?<select value={status} onChange={e=>setStatus(e.target.value)}>{states.map(s=><option key={s} value={s}>{s}</option>)}</select></label>}
  <label>Próximo control, si hace falta<input type="date" value={next} onChange={e=>setNext(e.target.value)}/></label>
  <div className="stack-buttons">{saved&&!busy?<button type="button" className="button primary" onClick={onSaved}>Entendido</button>:<button className="button primary" disabled={busy}>{busy?'Guardando…':'Guardar evolución'}</button>}{onCancel&&!saved&&<button type="button" className="button" onClick={onCancel}>Cancelar</button>}</div>
 </form>;
}
export function EvolutionDialog({detail,doctorId,onClose,onSaved}:{detail:Row;doctorId:number;onClose:()=>void;onSaved:()=>void}){
 const stored=useRef(false);
 return <Modal title="Registrar evolución" onClose={()=>stored.current?onSaved():onClose()}><p>{detail.nombre_tratamiento}, {pieza(detail.diente)}. Plan #{detail.id_plan}.</p><EvolutionForm detail={detail} doctorId={doctorId} onSaved={onSaved} onStored={()=>{stored.current=true;}} onCancel={onClose}/></Modal>;
}
