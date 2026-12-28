import {useEffect,useState,type FormEvent,type ReactNode} from 'react';
import {ArrowLeft,Check,Printer} from 'lucide-react';
import {api} from './api';
import {BrandLogo} from './BrandMark';
import {enumValues,type Row} from '../shared/modules';
import {type Option,money,date,go,title,useLoad,Notice,Empty,Loading,Header,Badge,clinicalLink,localIso,dia,capital,edad} from './ui';
import './receipt.css';
const digits=(v:string)=>v.replace(/\D/g,'');
const age=(p:Row)=>{const n=edad(p.fecha_nacimiento);return n===null?'':n+(n===1?' año':' años');};
const facts=(list:[string,ReactNode][])=><dl className="fact-lines">{list.filter(([,v])=>v!==null&&v!==undefined&&v!=='').map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>;

/** Registro de un paciente en una sola página: lo obligatorio arriba y al lado lo que todavía falta. */
export function NewPatient({clinical}:{clinical:boolean}){
 const empty={nombre:'',apellido:'',dni:'',telefono:'',fecha_nacimiento:'',sexo:'',direccion:'',correo:'',id_categoria:'',numero_historia:''};
 const [form,setForm]=useState<Record<string,string>>(empty),[error,setError]=useState(''),[busy,setBusy]=useState(false),[done,setDone]=useState<{id:number;nombre:string}|null>(null);
 const {data:categories,error:optionsError,retry}=useLoad<Option[]>('/opciones/categorias-pacientes');
 const set=(k:string)=>(e:{target:{value:string}})=>setForm({...form,[k]:k==='telefono'||k==='dni'?digits(e.target.value):e.target.value});
 const required:[string,string][]=[['nombre','nombre'],['apellido','apellido'],['dni','DNI'],['telefono','teléfono'],['sexo','sexo']],missing=required.filter(([k])=>!form[k].trim()).map(([,t])=>t),name=[form.nombre,form.apellido].join(' ').trim();
 async function save(e:FormEvent){e.preventDefault();if(busy)return;const visit=((e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement|null)?.value!=='solo';setBusy(true);setError('');
  try{const r=await api('/recursos/pacientes','POST',form);if(visit)go('citas?crear=1&id_paciente='+r.id);else{setDone({id:r.id,nombre:name});window.scrollTo(0,0);}}catch(err){setError((err as Error).message);}finally{setBusy(false);}}
 if(done)return <><Header heading={done.nombre+' ya es paciente'} description=""/><section className="soft-panel guest-done" role="status"><h2><Check size={20}/>Sus datos quedaron guardados</h2><div className="guest-actions"><a className="button primary" href={'#citas?crear=1&id_paciente='+done.id}>Darle una cita</a><a className="button" href={'#pacientes?q='+encodeURIComponent(form.dni)}>Verlo en la lista</a><button type="button" className="button" onClick={()=>{setForm(empty);setDone(null);}}>Registrar a otro</button></div></section></>;
 const input=(k:string,text:string,extra:Record<string,unknown>={},hint='')=><label>{text}<input autoComplete="off" value={form[k]} onChange={set(k)} {...extra}/>{hint&&<small>{hint}</small>}</label>;
 return <><Header heading="Registrar paciente" description="Con estos datos ya puedes darle una cita. Lo demás se completa después."/><Notice error={optionsError} retry={retry}/><form className="file-grid new-patient" onSubmit={save}><div className="file-main">
  <section><div className="form-grid">{input('nombre','Nombre',{required:true,maxLength:100})}{input('apellido','Apellido',{required:true,maxLength:100})}{input('dni','DNI',{required:true,minLength:8,maxLength:15,inputMode:'numeric'},'8 dígitos')}{input('telefono','Teléfono o WhatsApp',{required:true,maxLength:20,inputMode:'tel'})}
   <label>Sexo<select required value={form.sexo} onChange={set('sexo')}><option value="">Elige</option>{enumValues.sexo.map(s=><option key={s}>{s}</option>)}</select></label></div></section>
  <section><h2>Opcional</h2><div className="form-grid">{input('fecha_nacimiento','Fecha de nacimiento',{type:'date',max:localIso()})}{input('direccion','Dirección',{maxLength:255})}{input('correo','Correo',{type:'email',maxLength:100})}<label>Categoría<select value={form.id_categoria} onChange={set('id_categoria')}><option value="">Sin categoría</option>{categories?.filter(c=>!c.oculta).map(c=><option key={c.id} value={c.id}>{c.label}</option>)}</select></label>{input('numero_historia','Número de historia',{maxLength:20})}</div></section>
 </div><aside className="file-side"><section className="soft-panel"><h2>{name||'Paciente nuevo'}</h2><p>{missing.length?'Falta: '+missing.join(', ')+'.':'Ya está todo lo necesario.'}</p><Notice error={error}/><div className="stack-buttons"><button className="button primary" disabled={busy}>{busy?'Guardando…':'Guardar y dar cita'}</button><button className="button" name="despues" value="solo" disabled={busy}>Solo guardar</button></div>{!clinical&&<p className="muted">Su historia clínica la llenan sus doctores y la administración.</p>}</section></aside></form></>;
}

/** Lo que Recepción necesita de un paciente: contacto, citas y cuenta. Nada de su historia clínica. */
export function PatientData({id}:{id:string}){
 const {data:account,error,loading,retry}=useLoad<Row>('/caja/pacientes/'+encodeURIComponent(id)+'/cuenta'),{data:p,error:dataError,retry:retryData}=useLoad<Row>('/recursos/pacientes/'+encodeURIComponent(id));
 const {data:visits,error:visitsError,retry:retryVisits}=useLoad<{data:Row[]}>('/recursos/citas?'+new URLSearchParams({id_paciente:id,size:'200'})),{data:doctors}=useLoad<Option[]>('/opciones/usuarios'),{data:categories}=useLoad<Option[]>('/opciones/categorias-pacientes');
 const failed=error||dataError||visitsError;
 if(failed)return <><Header heading="Datos del paciente" description=""/><Notice error={failed} retry={()=>{if(error)retry();if(dataError)retryData();if(visitsError)retryVisits();}}/></>;
 if(loading||!account||!p||!visits)return <Loading text="Buscando sus datos" shape="form"/>;
 const guest=Boolean(account.paciente.invitado);
 const when=(c:Row)=>String(c.fecha).slice(0,10)+' '+String(c.hora).slice(0,5),now=localIso()+' '+new Date().toTimeString().slice(0,5);
 const list=[...visits.data].sort((a,b)=>when(b).localeCompare(when(a))),next=list.filter(c=>when(c)>=now&&!/Cancelada|No asisti|Atendida/.test(c.estado)).pop();
 const plans:Row[]=account.planes.filter((x:Row)=>x.estado_plan!=='Abandonado'),sum=(k:string)=>plans.reduce((s,x)=>s+Number(x[k]||0),0),owed=sum('saldo_pendiente'),total=sum('total_efectivo'),receipt=account.pagos.find((x:Row)=>x.id_comprobante&&!x.anulado);
 const visit='#citas?crear=1&id_paciente='+id,dni=String(p.dni||'');
 return <><Header heading={title(p)} description={[age(p),guest?'Invitado':/^SIN-DNI-/.test(dni)?'DNI pendiente':'DNI '+dni].filter(Boolean).join(', ')}><a className="button" href={visit}>Nueva cita</a>{owed>0&&<a className="button primary" href={'#caja?id_paciente='+id}>Cobrar {money(owed)}</a>}</Header>
  {Boolean(account.paciente.invitado)&&<div className="guest-match" role="note"><p>Todavía es un invitado. Pídele sus datos antes de que se vaya.</p><a className="button" href={'#invitados?id='+id}>Registrar sus datos</a></div>}
  <div className="file-grid"><div className="file-main">
   <section><div className="section-head"><h2>Datos de contacto</h2><a className="text-link" href={guest?'#invitados?id='+id:'#pacientes?'+new URLSearchParams({editar:id,volver:'datos-paciente?id='+id})}>Editar</a></div>{facts([['Teléfono',p.telefono&&<a href={'tel:'+p.telefono}>{p.telefono}</a>],['Correo',p.correo],['Dirección',p.direccion],['Fecha de nacimiento',p.fecha_nacimiento?date(p.fecha_nacimiento):''],['Categoría',categories?.find(c=>String(c.id)===String(p.id_categoria))?.label]])}</section>
   <section><h2>Sus citas</h2>{!list.length?<Empty>Todavía no ha tenido citas.</Empty>:<table className="plan-table settings-table"><thead><tr><th>Fecha</th><th>Motivo</th><th>Doctor</th><th>Estado</th></tr></thead><tbody>{list.map(c=><tr key={c.id_cita}><td><strong>{capital(dia(c.fecha))}, {String(c.hora).slice(0,5)}</strong></td><td data-label="Motivo">{c.motivo||'Sin motivo'}</td><td data-label="Doctor">{doctors?.find(d=>String(d.id)===String(c.id_doctor))?.label||'Doctor #'+c.id_doctor}</td><td data-label="Estado"><Badge value={c.estado}/></td></tr>)}</tbody></table>}</section>
  </div><aside className="file-side">
   <section className="soft-panel"><h2>{owed>0?'Falta '+money(owed):'No debe nada'}</h2><p>{total>0?'Pagó '+money(total-owed)+' de '+money(total)+'.':'Todavía no tiene un plan por pagar.'}</p>{receipt&&<a className="text-link" href={'#comprobante?id='+receipt.id_comprobante}>Ver último comprobante</a>}</section>
   <section className="soft-panel">{next?<><h2>Su próxima cita</h2><p>{capital(dia(next.fecha))} a las {String(next.hora).slice(0,5)}{next.motivo?', '+next.motivo:''}.</p></>:<><h2>Le falta una cita</h2><p>Aún no tiene una próxima cita.</p><div className="stack-buttons"><a className="button" href={visit}>Programar cita</a></div></>}</section>
   <p className="muted">Su historia clínica la ven sus doctores y la administración.</p></aside></div></>;
}

// Lo que se pregunta en la primera visita. «Cambiar algo», en Antecedentes, abre todos los campos.
const conditions:[string,string][]=[['presion_alta','Presión alta'],['diabetes','Diabetes'],['infarto_cardiaco','Infarto'],['insuficiencia_cardiaca','Insuficiencia cardiaca'],['coagulacion_alterada','Problemas de coagulación'],['sangrado_tratado','Sangrado que necesitó tratamiento'],['epilepsia','Epilepsia'],['convulsiones_desmayos','Convulsiones o desmayos'],['hepatitis','Hepatitis'],['tuberculosis','Tuberculosis'],['vih_sida_ets','VIH, sida o ETS'],['tratamiento_oncologico','Tratamiento contra el cáncer'],['artritis','Artritis'],['gastritis','Gastritis']];
const none=/^(no|ningun[oa]?|nada)\.?$/i,said=(v:string)=>none.test(v.trim())?'':v.trim();
const stepNames=['Motivo','Salud y alergias','Revisión'];
/** Primera visita: los antecedentes en tres pasos, para llenarlos conversando con el paciente. */
export function FirstVisit({id}:{id:string}){
 const {data,error:loadError,retry}=useLoad<Row>('/clinica/pacientes/'+encodeURIComponent(id)+'/historial');
 const [step,setStep]=useState(0),[f,setF]=useState<Record<string,string>>({mot:'',urg:'',par:'',ale:'',med:'',otr:''}),[has,setHas]=useState<string[]>([]),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 useEffect(()=>{window.scrollTo(0,0);},[step]);
 if(loadError)return <><Header heading="Primera visita" description=""/><Notice error={loadError} retry={retry}/></>;
 if(!data)return <Loading text="Buscando sus datos" shape="form"/>;
 const p=data.paciente,file='#historial?id='+id,years=edad(p.fecha_nacimiento);
 if(step===3)return <><Header heading={'Primera visita de '+title(p)} description=""/><section className="soft-panel guest-done" role="status"><h2><Check size={20}/>Antecedentes guardados</h2><p>Siguiente paso: revisar sus dientes y marcar el odontograma.</p><div className="guest-actions"><a className="button primary" href={data.diagnosticos.length?file+'&tab=diagnosticos':clinicalLink('diagnosticos',id,{crear:'1',id_paciente:id},'diagnosticos')}>Ir al odontograma</a><a className="button" href={file}>Ver su ficha</a></div></section></>;
 if(data.antecedentes.length)return <><Header heading={'Primera visita de '+title(p)} description=""/><Empty>Ya tiene sus antecedentes registrados. Si algo cambió, actualízalos en su ficha.</Empty><a className="button primary" href={file+'&tab=antecedentes'}>Ver sus antecedentes</a></>;
 const pregnancy=p.sexo!=='Masculino'&&(years===null||years>=11&&years<=55),options=[...conditions,...(pregnancy?[['embarazada','Está embarazada'],['dando_lactar','Da de lactar']] as [string,string][]:[])];
 const set=(k:string)=>(e:{target:{value:string}})=>setF({...f,[k]:e.target.value}),on=(k:string)=>has.includes(k),yes=(k:string)=>on(k)?'Sí':'No';
 async function submit(e:FormEvent){e.preventDefault();if(step<2){setStep(step+1);return;}if(busy)return;setBusy(true);setError('');
  // Lo que no se preguntó va vacío: la base pondría «No» y eso sería inventar una respuesta.
  const unasked=Object.fromEntries(['hospitalizado_ultimos_2_anos','atencion_medica_ultimos_2_anos','anestesia_aplicada'].map(k=>[k,null]));
  try{await api('/recursos/antecedentes','POST',{id_paciente:Number(id),...unasked,...Object.fromEntries(conditions.filter(([k])=>k!=='diabetes').map(([k])=>[k,yes(k)])),diabetes:on('diabetes')?1:0,hipertension:on('presion_alta')?1:0,embarazada:pregnancy?yes('embarazada'):'No aplica',dando_lactar:pregnancy?yes('dando_lactar'):'No aplica',
   alergias:said(f.ale),alergico_medicamentos_comida:said(f.ale)?'Sí':'No',medicacion_actual:said(f.med),toma_medicacion_actualmente:said(f.med)?'Sí':'No',otras_enfermedades:said(f.otr),motivo_consulta:f.mot,urgencia_llamar_a:f.urg,parentesco_nombre:f.par});setStep(3);}
  catch(err){setError((err as Error).message);}finally{setBusy(false);}}
 const minor=years!==null&&years<18;
 return <><Header heading={'Primera visita de '+title(p)} description={[age(p),p.invitado?'Invitado':'DNI '+(p.dni||'pendiente')].filter(Boolean).join(', ')}/>
  <ol className="visit-progress">{stepNames.map((t,i)=><li key={t} className={i<=step?'done':''} aria-current={i===step?'step':undefined}>{t}</li>)}</ol>
  <form className="first-visit" onSubmit={submit} key={step}>
  {step===0&&<><h2>¿Por qué viene hoy?</h2><label>Motivo de la consulta<textarea required rows={3} maxLength={2000} value={f.mot} onChange={set('mot')}/></label><div className="form-grid"><label>En una urgencia, llamar a<input required={minor} maxLength={150} autoComplete="off" placeholder="Nombre y teléfono" value={f.urg} onChange={set('urg')}/></label><label>Parentesco<select value={f.par} onChange={set('par')}><option value="">Elige</option>{['Mamá','Papá','Pareja','Hijo o hija','Hermano o hermana','Tutor','Otro'].map(x=><option key={x}>{x}</option>)}</select></label></div></>}
  {step===1&&<><h2>¿Tiene alergias o alguna enfermedad?</h2><label>Alergias a medicinas, comida o materiales<input maxLength={1000} autoComplete="off" value={f.ale} onChange={set('ale')}/><small>Esto se mostrará en rojo en toda su ficha. Déjalo vacío si no tiene.</small></label>
   <fieldset><legend>Marca solo lo que tenga</legend><div className="check-list">{options.map(([k,t])=><label key={k}><input type="checkbox" checked={on(k)} onChange={()=>setHas(on(k)?has.filter(x=>x!==k):[...has,k])}/>{t}</label>)}</div></fieldset>
   <label>Otra enfermedad<input maxLength={1000} autoComplete="off" value={f.otr} onChange={set('otr')}/></label><label>Medicinas que toma ahora<input maxLength={1000} autoComplete="off" value={f.med} onChange={set('med')}/><small>Déjalo vacío si no toma ninguna.</small></label></>}
  {step===2&&<><h2>{minor?'Revisa con quien lo acompaña antes de guardar':'Revisa con el paciente antes de guardar'}</h2>{facts([['Motivo',f.mot],['Alergias',said(f.ale)||'Ninguna'],['Enfermedades',[...options.filter(([k])=>on(k)).map(([,t])=>t),said(f.otr)].filter(Boolean).join(', ')||'Ninguna'],['Medicinas',said(f.med)||'Ninguna'],['Urgencias',[f.urg,f.par].filter(Boolean).join(', ')||'Sin contacto']])}<p className="muted">Lo que no marcaste se guarda como que no lo tiene.</p></>}
  <Notice error={error}/><div className="guest-actions">{step>0&&<button type="button" className="button" disabled={busy} onClick={()=>setStep(step-1)}>Atrás</button>}<button className="button primary" disabled={busy}>{busy?'Guardando…':['Seguir con alergias','Revisar respuestas','Guardar antecedentes'][step]}</button>{step===0&&<a className="button" href={file}>Volver a su ficha</a>}</div></form></>;
}

/** Hoja del presupuesto de un plan, para imprimirla o guardarla como PDF y dársela al paciente. */
export function Budget({id,plan}:{id:string;plan:string}){
 const {data,error,retry}=useLoad<Row>('/clinica/pacientes/'+encodeURIComponent(id)+'/historial'),{data:company}=useLoad<Row>('/configuracion'),clinic:Row=company||{};
 const p:Row|undefined=data?.planes.find((x:Row)=>String(x.id_plan)===plan),doctor=data?.diagnosticos.find((d:Row)=>d.id_diagnostico===p?.id_diagnostico)?.doctor;
 const net=p?Math.max(0,Number(p.costo_total)-Number(p.descuento_aplicado)):0,ready=p&&company;
 return <div className="receipt-preview"><header className="page-header receipt-controls"><div><h1>Presupuesto</h1><p>Revísalo antes de imprimirlo o guardarlo como PDF.</p></div><div className="header-actions"><a className="button" href={'#historial?id='+id+'&tab=planes'}><ArrowLeft size={16}/>Volver al plan</a><button type="button" className="button primary" disabled={!ready||!p.detalles.length} onClick={()=>window.print()}><Printer size={16}/>Imprimir</button></div></header>
  <Notice error={error} retry={retry}/>{!data&&!error&&<Loading text="Preparando el presupuesto" shape="block"/>}{data&&!p&&<Empty>Ese plan ya no está en su ficha.</Empty>}
  {p&&data&&<article className="receipt-sheet budget-sheet" aria-label="Presupuesto"><header className="receipt-company"><div><BrandLogo/><p>{[clinic.razon_social,clinic.ruc&&'RUC '+clinic.ruc,clinic.direccion,clinic.telefono].filter(Boolean).map((x:string)=><span key={x}>{x}<br/></span>)}</p></div><div className="receipt-number"><h2>Presupuesto</h2><span>Plan #{p.id_plan}</span></div></header>
   <section className="receipt-customer"><div><span>Paciente</span><strong>{title(data.paciente)}</strong><p>DNI {data.paciente.dni||'pendiente'}</p></div><div><span>Fecha</span><strong>{date(localIso())}</strong>{doctor&&<p>Doctor: {doctor}</p>}</div></section>
   <table className="receipt-lines"><thead><tr><th>Tratamiento</th><th>Dónde</th><th>Precio</th></tr></thead><tbody>{p.detalles.map((d:Row)=><tr key={d.id_detalle_plan}><td><strong>{d.nombre_tratamiento}</strong></td><td>{d.diente?'Pieza '+d.diente:'Toda la boca'}</td><td>{money(d.costo_unitario)}</td></tr>)}</tbody></table>
   <div className="receipt-bottom"><section><p>Precios en soles. Si tu tratamiento cambia, pide un presupuesto actualizado.</p></section><dl className="receipt-totals"><div><dt>Suma</dt><dd>{money(p.costo_total)}</dd></div>{Number(p.descuento_aplicado)>0&&<div><dt>Descuento</dt><dd>− {money(p.descuento_aplicado)}</dd></div>}<div className="receipt-grand-total"><dt>Total</dt><dd>{money(net)}</dd></div>{Number(p.monto_pagado)>0&&<><div><dt>Pagado</dt><dd>{money(p.monto_pagado)}</dd></div><div><dt>Falta pagar</dt><dd>{money(Math.max(0,net-Number(p.monto_pagado)))}</dd></div></>}</dl></div></article>}</div>;
}
