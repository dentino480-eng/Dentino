import {useEffect,useRef,useState,type FormEvent} from 'react';
import {PAYMENT_METHODS} from '../shared/payment-methods';
import {Search,Check} from 'lucide-react';
import {api} from './api';
import {Notice,Loading} from './ui';
import {Tile,TileGrid} from './Tiles';
import type {Row} from '../shared/modules';
const money=(v:unknown)=>new Intl.NumberFormat('es-PE',{style:'currency',currency:'PEN'}).format(Number(v||0));
const CON_MEDIO:Record<string,string>={Efectivo:'en efectivo',Tarjeta:'con tarjeta',Transferencia:'por transferencia'};
type Attempt={id_plan:number;id_detalle_plan:number;monto:string;metodo_pago:string;nota:string;clave_pago:string};
export function PatientPayments({initialPatient='',initialPlan='',cashVersion=0,onPaid,embedded=false,canVoid=true}:{initialPatient?:string;initialPlan?:string;cashVersion?:number;onPaid:()=>void;embedded?:boolean;canVoid?:boolean}){
 const [patient,setPatient]=useState(initialPatient),[planId,setPlanId]=useState(initialPlan),[query,setQuery]=useState('');
 const [serviceId,setServiceId]=useState('');
 const [results,setResults]=useState<Row[]>([]),[account,setAccount]=useState<Row|null>(null),[loading,setLoading]=useState(false),[searching,setSearching]=useState(false);
 const [error,setError]=useState(''),[success,setSuccess]=useState<Row|null>(null),[version,setVersion]=useState(0),[amount,setAmount]=useState(''),[method,setMethod]=useState('Efectivo'),[note,setNote]=useState('');
 const [busy,setBusy]=useState(false),[attempt,setAttempt]=useState<Attempt|null>(null),[hasSearched,setHasSearched]=useState(false);const inFlight=useRef(false);const loadedPatient=useRef('');
 useEffect(()=>{setPatient(initialPatient);setPlanId(initialPlan);setSuccess(null);setAttempt(null);},[initialPatient,initialPlan]);
 useEffect(()=>{let active=true;if(loadedPatient.current!==patient){loadedPatient.current=patient;setAccount(null);setError('');}if(!patient){setAccount(null);setLoading(false);return;}setLoading(true);api<Row>('/caja/pacientes/'+patient+'/cuenta').then(data=>{if(active){setAccount(data);setPlanId(current=>data.planes.some((p:Row)=>String(p.id_plan)===current)?current:String(data.planes.find((p:Row)=>p.saldo_pendiente>0&&p.estado_plan!=='Abandonado')?.id_plan||data.planes[0]?.id_plan||''));}}).catch(e=>{if(active)setError(e.message);}).finally(()=>{if(active)setLoading(false);});return()=>{active=false;};},[patient,version,cashVersion]);
 const plan=account?.planes.find((p:Row)=>String(p.id_plan)===planId);
 const service=plan?.detalles.find((d:Row)=>String(d.id_detalle_plan)===serviceId)||plan?.detalles.find((d:Row)=>d.saldo_servicio>0)||plan?.detalles[0];
 const maxPayment=service&&plan?Math.max(0,Math.min(Number(service.saldo_servicio),Number(plan.saldo_pendiente))):0;
 useEffect(()=>{setServiceId('');},[planId]);
 useEffect(()=>{setAmount(maxPayment.toFixed(2));setNote('');},[service?.id_detalle_plan,maxPayment]);
 async function search(e:FormEvent){e.preventDefault();if(!query.trim()||searching||busy||attempt)return;setSearching(true);setHasSearched(true);setResults([]);setPatient('');setPlanId('');setSuccess(null);setError('');try{setResults((await api('/recursos/pacientes?'+new URLSearchParams({q:query.trim(),size:'20',invitados:'1'}))).data);}catch(e){setError((e as Error).message);}finally{setSearching(false);}}
 async function pay(e:FormEvent){e.preventDefault();if(!patient||!plan||!service||maxPayment<=0||inFlight.current)return;inFlight.current=true;setBusy(true);setError('');
  // La clave se genera dentro del try: si el navegador no la ofrece (HTTP fuera de localhost) se muestra el error en vez de dejar el botón bloqueado.
  try{const payload=attempt||{id_plan:plan.id_plan,id_detalle_plan:service.id_detalle_plan,monto:amount,metodo_pago:method,nota:note,clave_pago:crypto.randomUUID()};setAttempt(payload);const result=await api('/caja/pacientes/'+patient+'/pagos','POST',payload);setSuccess(result);setAttempt(null);setVersion(v=>v+1);onPaid();}
  catch(e){setError((e as Error).message);if((e as any).status>=400&&(e as any).status<500)setAttempt(null);}
  finally{inFlight.current=false;setBusy(false);}
 }
 async function voidPayment(p:Row){if(busy||inFlight.current)return;const reason=window.prompt('Motivo de la anulación del pago #'+p.id_movimiento+' (mínimo 5 caracteres):');if(reason===null)return;if(reason.trim().length<5){setError('Escribe un motivo de al menos 5 caracteres.');return;}if(!window.confirm('¿Anular el pago de '+money(p.monto)+'? El saldo del plan volverá a quedar pendiente y el movimiento seguirá visible como anulado.'))return;inFlight.current=true;setBusy(true);setError('');setSuccess(null);try{await api('/caja/pacientes/'+patient+'/pagos/'+p.id_movimiento+'/anular','POST',{motivo:reason.trim()});setVersion(v=>v+1);onPaid();}catch(e){setError((e as Error).message);}finally{inFlight.current=false;setBusy(false);}}
 const locked=busy||Boolean(attempt),rest=plan?Math.round((Number(plan.saldo_pendiente)-Number(amount||0))*100)/100:0;
 const history=account&&<>{!account.pagos.length?<p>Todavía no hay pagos vinculados a caja.</p>:<TileGrid>{account.pagos.map((p:Row)=><Tile key={p.id_movimiento} dim={Boolean(p.anulado)} title={p.servicio_pago||'Pago anterior sin servicio asignado'} subtitle={p.fecha_movimiento} badge={p.anulado?<span className="badge bad">Anulado</span>:undefined} amount={money(p.monto)} fields={[['Plan','#'+p.id_plan],['Método',p.metodo_pago],['Caja','#'+p.id_cierre+' · '+p.estado_caja],['Recibido por',p.recibido_por||'—'],['Comprobante',p.anulado?'—':p.id_comprobante?'Emitido #'+p.id_comprobante:<a href={'#comprobantes?crear=1&id_movimiento='+p.id_movimiento}>Crear comprobante</a>]]} actions={p.anulado?<span>Anulado: {p.motivo_anulacion}</span>:p.id_comprobante||!canVoid?undefined:<button type="button" className="button small" disabled={busy} onClick={()=>void voidPayment(p)}>Anular</button>}/>)}</TileGrid>}</>;
 return <section className="card pay-panel" id="patient-payments">
  <div className="pay-head"><h2>{embedded?'Registrar un pago':account?'Cobrar a '+account.paciente.nombre+' '+account.paciente.apellido:'Cobrar a un paciente'}</h2>{!embedded&&account&&<a href={'#datos-paciente?id='+patient}>Ver sus datos</a>}</div>
  {!embedded&&<form className="search-box" onSubmit={search}><Search size={18}/><input aria-label="Buscar paciente por nombre o DNI" placeholder={account?'Buscar a otro paciente':'Nombre, apellido o DNI'} value={query} onChange={e=>setQuery(e.target.value)} disabled={locked}/><button className="button small" disabled={searching||locked}>{searching?'Buscando…':'Buscar'}</button></form>}
  {results.length>0&&<div className="payment-search-results">{results.map(p=><button className="button" key={p.id_paciente} disabled={locked} onClick={()=>{setPatient(String(p.id_paciente));setPlanId('');setResults([]);setSuccess(null);}}>{p.nombre} {p.apellido}, {p.invitado?'invitado':'DNI '+p.dni}</button>)}</div>}
  {hasSearched&&results.length===0&&!patient&&!searching&&<p>No se encontraron pacientes para esta búsqueda. Prueba con su DNI o nombre.</p>}
  <Notice error={error} retry={()=>{setError('');setVersion(v=>v+1);}}/>
  {success&&<IssueReceipt movement={success.id_movimiento}/>}
  {loading&&!account?<Loading text="Buscando lo que debe"/>:account&&<>
   {!account.planes.length?<p>Todavía no tiene un plan de tratamiento. Lo crea su doctor en la ficha.</p>:<>
    {plan&&<p className="pay-sum">Plan de {money(plan.total_efectivo)}, ya pagó {money(plan.monto_pagado)}. {plan.saldo_pendiente>0?<>Debe <strong>{money(plan.saldo_pendiente)}</strong>.</>:null}{account.planes.length>1&&<> Entre todos sus planes debe {money(account.saldo_total)}.</>}</p>}
    <div className="form-grid">{account.planes.length>1&&<label>Plan de tratamiento<select value={planId} disabled={locked} onChange={e=>{setPlanId(e.target.value);setSuccess(null);}}>{account.planes.map((p:Row)=><option key={p.id_plan} value={p.id_plan}>Plan #{p.id_plan}, {String(p.estado_plan).toLowerCase()}, debe {money(p.saldo_pendiente)}</option>)}</select></label>}
     {plan&&plan.detalles.length>0&&<label className={account.planes.length>1?undefined:'full'}>Servicio que paga<select value={service?.id_detalle_plan||''} disabled={locked} onChange={e=>setServiceId(e.target.value)}>{plan.detalles.map((d:Row)=><option key={d.id_detalle_plan} value={d.id_detalle_plan}>{d.nombre_tratamiento}{d.diente?', pieza '+d.diente:''}, debe {money(d.saldo_servicio)}</option>)}</select></label>}</div>
    {plan&&<>
     {plan.pagado_sin_servicio>0&&<p className="muted">Tiene {money(plan.pagado_sin_servicio)} pagados sin servicio identificado. Por eso el monto también está limitado por lo que debe del plan.</p>}
     {plan.estado_plan==='Abandonado'?<p>Revisa el estado del plan antes de registrar pagos.</p>:plan.saldo_pendiente<=0?<div className="success">Este plan está completamente pagado.</div>:!service?<p>Añade servicios al plan para registrar un pago.</p>:maxPayment<=0?<p>Este servicio ya está pagado. Selecciona otro servicio.</p>:<form onSubmit={pay}><fieldset disabled={locked} className="payment-fields">
       <label>Monto en soles<input className="pay-amount" type="number" inputMode="decimal" min="0.01" step="0.01" max={maxPayment} value={amount} onChange={e=>setAmount(e.target.value)} required/></label>
       <div className="pay-hint"><span role="status">{Number(amount)>maxPayment?'De este servicio debe como máximo '+money(maxPayment)+'.':Number(amount)>0?rest<=0?'Con este pago termina de pagar su plan.':'Le quedarán '+money(rest)+' por pagar de su plan.':''}</span>{Number(amount)!==maxPayment&&<button type="button" onClick={()=>setAmount(maxPayment.toFixed(2))}>Poner {money(maxPayment)}</button>}</div>
       <div className="pay-methods" role="radiogroup" aria-label="Medio de pago">{PAYMENT_METHODS.map(m=><label key={m}><input type="radio" name="metodo_pago" value={m} checked={method===m} onChange={()=>setMethod(m)}/><span>{m}</span></label>)}</div>
       <details className="pay-note" open={note?true:undefined}><summary>Añadir una nota</summary><label>Nota<input value={note} maxLength={1000} onChange={e=>setNote(e.target.value)}/></label></details></fieldset>
      <button className="button primary pay-submit" disabled={busy}>{busy?'Registrando…':attempt?'Reintentar el mismo pago':'Cobrar '+money(amount)+' '+(CON_MEDIO[method]||'con '+method)}</button>{attempt&&!busy&&<p>La confirmación quedó pendiente. Reintenta el mismo pago para comprobarlo sin duplicarlo.</p>}</form>}
     <details className="pay-more"><summary>Ver las cuentas del plan</summary><dl className="cash-lines">{[['Presupuesto',plan.costo_total],['Descuento del plan',plan.descuento_aplicado],['Total a pagar',plan.total_efectivo],['Pagado',plan.monto_pagado],['Pendiente',plan.saldo_pendiente],...(service?[['Total del servicio con descuento',service.total_servicio],['Pagado de este servicio',service.pagado_servicio],['Pendiente de este servicio',service.saldo_servicio]]:[])].map(([text,value])=><div key={String(text)}><dt>{text}</dt><dd>{money(value)}</dd></div>)}</dl></details>
    </>}
   </>}
   {embedded?<><h3 className="pay-history">Pagos registrados</h3>{history}</>:<details className="pay-more"><summary>Pagos de este paciente ({account.pagos.length})</summary>{history}</details>}
  </>}
 </section>;
}
// Tras registrar un pago: emite la boleta o factura en un clic (usa la última serie de ese tipo, o B001/F001 si no hay).
function IssueReceipt({movement}:{movement:number}){
 const [busy,setBusy]=useState(''),[error,setError]=useState('');
 async function issue(type:'Boleta'|'Factura'){if(busy)return;setBusy(type);setError('');
  try{const last=await api<{data:Row[]}>('/recursos/comprobantes?'+new URLSearchParams({tipo_comprobante:type,size:'20'}));const serie=last.data.map(r=>String(r.serie||'')).find(s=>s&&s!=='DEMO')||(type==='Boleta'?'B001':'F001');
   const created=await api<{id:number}>('/recursos/comprobantes','POST',{id_movimiento:movement,tipo_comprobante:type,serie,correlativo:1});window.location.hash='comprobante?id='+created.id;}
  catch(e){setError((e as Error).message);setBusy('');}}
 return <div className="success next-step" role="status"><Check size={16}/><div><strong>Pago registrado (movimiento #{movement}).</strong><p>Siguiente paso: emite el comprobante.</p><div className="header-actions"><button type="button" className="button primary small" disabled={Boolean(busy)} onClick={()=>issue('Boleta')}>{busy==='Boleta'?'Emitiendo…':'Emitir boleta'}</button><button type="button" className="button small" disabled={Boolean(busy)} onClick={()=>issue('Factura')}>{busy==='Factura'?'Emitiendo…':'Emitir factura'}</button><a className="button small" href={'#comprobantes?crear=1&id_movimiento='+movement}>Otra serie o datos</a></div>{error&&<p className="danger-text">{error}</p>}</div></div>;
}
