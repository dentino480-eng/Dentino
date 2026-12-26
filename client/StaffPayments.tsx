import {useEffect,useRef,useState,type FormEvent} from 'react';
import {BrandLogo} from './BrandMark';
import {ArrowLeft,FileText,Printer,Ban} from 'lucide-react';
import {api} from './api';
import {Tile,TileGrid} from './Tiles';
import type {Row} from '../shared/modules';
import {PAYMENT_METHODS} from '../shared/payment-methods';
import {money,date,useLoad,Notice,Empty,Loading,Header,Badge,Modal} from './ui';
import './receipt.css';
// Pagos al personal (solo Administrador): cada pago es un egreso de la caja abierta con su recibo numerado (serie PER).
const CONCEPTOS=['Sueldo','Adelanto','Bono','Comisión','Otro'];
const monthStart=()=>new Date().toLocaleDateString('en-CA').slice(0,7)+'-01';
const today=()=>new Date().toLocaleDateString('en-CA');
const stamp=(v:unknown)=>v?date(v)+' '+String(v).replace('T',' ').slice(11,16):'—';

export function StaffPayments(){
 const [desde,setDesde]=useState(monthStart()),[hasta,setHasta]=useState(today()),[empleado,setEmpleado]=useState(''),[version,setVersion]=useState(0);
 const [selected,setSelected]=useState<number|null>(null),[voiding,setVoiding]=useState<Row|null>(null);
 const {data:employees,error:employeesError,retry:retryEmployees}=useLoad<Row[]>('/caja/personal/empleados');
 const {data:cash,error:cashError,retry:retryCash}=useLoad<Row>('/caja/personal/caja',[version]);
 const query=new URLSearchParams({desde,hasta,...(empleado?{empleado}:{})});
 const {data,error,loading,retry}=useLoad<{pagos:Row[];totales:Row}>('/caja/personal?'+query,[version]);
 const refresh=()=>setVersion(v=>v+1);
 const person=employees?.find(e=>String(e.id_usuario)===empleado);
 return <>
  <Header heading="Pagos al personal" description="Sueldos, adelantos, bonos y comisiones. Cada pago sale de la caja abierta y genera su recibo."/>
  <Notice error={error||cashError||employeesError} retry={()=>{if(error)retry();if(cashError)retryCash();if(employeesError)retryEmployees();}}/>
  <div className="cash-stats">
   <section className="card stat"><span>Efectivo disponible en caja</span><strong>{cash?.caja?money(cash.efectivo_disponible):'—'}</strong><small className="muted">{cash?.caja?`Caja #${cash.caja.id_cierre} abierta · Saldo ${money(cash.saldo)} · Cobrado por otros medios ${money(Number(cash.saldo)-Number(cash.efectivo_disponible))}`:cash?'No hay caja abierta':''}</small></section>
   <section className="card stat"><span>Pagado en el período{person?' · '+person.nombre:''}</span><strong>{data?money(data.totales.total):'—'}</strong><small className="muted">{data?`${data.totales.cantidad} pago(s) vigente(s)${data.totales.anulados?` · ${data.totales.anulados} anulado(s)`:''}`:''}</small></section>
   <section className="card stat"><span>Por concepto</span>{data&&Object.keys(data.totales.por_concepto).length?<dl className="concept-totals">{Object.entries(data.totales.por_concepto).map(([k,v])=><div key={k}><dt>{k}</dt><dd>{money(v)}</dd></div>)}</dl>:<small className="muted">{data?'Sin pagos en el período':''}</small>}</section>
  </div>
  <NewPayment employees={(employees||[]).filter(e=>e.estado==='Activo')} cash={cash} onSaved={(id)=>{refresh();setSelected(id);}}/>
  <section className="card">
   <h2>Historial</h2>
   <div className="filters">
    <label>Empleado<select value={empleado} onChange={e=>setEmpleado(e.target.value)}><option value="">Todo el personal</option>{employees?.map(e=><option key={e.id_usuario} value={e.id_usuario}>{e.nombre} {e.apellido}{e.estado!=='Activo'?' (inactivo)':''}</option>)}</select></label>
    <label>Desde<input type="date" value={desde} max={hasta} onChange={e=>setDesde(e.target.value)}/></label>
    <label>Hasta<input type="date" value={hasta} min={desde} onChange={e=>setHasta(e.target.value)}/></label>
   </div>
   {loading&&!data?<Loading text="Buscando los pagos"/>:error&&!data?null:!data?.pagos.length?<Empty>No hay pagos al personal en este período.</Empty>:<TileGrid>{data.pagos.map(p=><Tile key={p.id_pago_personal} dim={p.anulado} title={p.empleado} subtitle={stamp(p.fecha_pago)} badge={<Badge value={p.estado}/>} amount={money(p.monto)}
    fields={[['Concepto',p.concepto],['Método',p.metodo_pago],['Recibo',p.comprobante],['Egreso de caja','#'+p.id_movimiento]]}
    actions={<div className="tile-buttons"><button type="button" className="button small" onClick={()=>setSelected(p.id_pago_personal)}>Ver detalle</button><a className="button small" href={'#recibo-personal?id='+p.id_pago_personal}><Printer size={14}/>Recibo</a></div>}/>)}</TileGrid>}
  </section>
  {selected!==null&&<PaymentDetail id={selected} version={version} close={()=>setSelected(null)} onVoid={p=>setVoiding(p)}/>}
  {voiding&&<VoidDialog payment={voiding} close={()=>setVoiding(null)} done={()=>{setVoiding(null);refresh();}}/>}
 </>;
}

function NewPayment({employees,cash,onSaved}:{employees:Row[];cash:Row|null;onSaved:(id:number)=>void}){
 const [error,setError]=useState(''),[busy,setBusy]=useState(false),[method,setMethod]=useState('Efectivo'),[amount,setAmount]=useState('');
 const inFlight=useRef(false),attempt=useRef<string|null>(null);
 // Con el cajón en cero o en negativo no pasa ningún pago en efectivo, haya monto escrito o no.
 const noCash=method==='Efectivo'&&cash?.caja&&Number(cash.efectivo_disponible)<=0;
 const overCash=method==='Efectivo'&&cash?.caja&&Number(amount)>0&&Number(amount)>Number(cash.efectivo_disponible);
 // Una clave por intento: un reintento tras un error de red no duplica el pago.
 async function submit(e:FormEvent<HTMLFormElement>){e.preventDefault();if(inFlight.current)return;inFlight.current=true;const form=e.currentTarget;setBusy(true);setError('');
  try{attempt.current??=crypto.randomUUID();const body=Object.fromEntries(new FormData(form));const r=await api<Row>('/caja/personal','POST',{...body,monto:Number(body.monto),clave:attempt.current});attempt.current=null;form.reset();setAmount('');setMethod('Efectivo');onSaved(r.id_pago_personal);}
  catch(err){setError((err as Error).message);const status=(err as any).status;if(status>=400&&status<500)attempt.current=null;}
  finally{inFlight.current=false;setBusy(false);}}
 return <section className="card"><h2>Registrar pago</h2>
  {cash&&!cash.caja&&<p className="muted">No hay una caja abierta. Registra un cobro o movimiento en Caja para abrirla antes de pagar al personal.</p>}
  <form onSubmit={submit}><div className="form-grid">
   <label>Empleado<select name="id_empleado" required defaultValue=""><option value="" disabled>Selecciona…</option>{employees.map(e=><option key={e.id_usuario} value={e.id_usuario}>{e.nombre} {e.apellido} · {e.rol}</option>)}</select></label>
   <label>Concepto<select name="concepto" required>{CONCEPTOS.map(c=><option key={c}>{c}</option>)}</select></label>
   <label>Monto (S/)<input name="monto" type="number" min="0.01" step="0.01" inputMode="decimal" required value={amount} onChange={e=>setAmount(e.target.value)} aria-describedby="staff-cash-hint"/></label>
   <label>Método de pago<select name="metodo_pago" value={method} onChange={e=>setMethod(e.target.value)}>{PAYMENT_METHODS.map(m=><option key={m}>{m}</option>)}</select></label>
   <label className="span-2">Observaciones<textarea name="observaciones" maxLength={2000} rows={2}/></label>
  </div>
  <p id="staff-cash-hint" className={overCash||noCash?'notice':'muted'} role={overCash||noCash?'alert':undefined}>{method==='Efectivo'?cash?.caja?`Efectivo disponible en caja: ${money(cash.efectivo_disponible)}.${noCash?' No alcanza para ningún pago en efectivo: usa otro método o registra antes el efectivo que falta.':overCash?' El monto lo supera: el pago se rechazará.':''}`:cash?'Sin caja abierta.':'':'Los pagos por '+method+' no se limitan al efectivo de la caja.'}</p>
  <Notice error={error}/>
  <div className="form-footer"><button className="button primary" disabled={busy||!cash?.caja}>{busy?'Registrando…':'Registrar pago y emitir recibo'}</button></div></form>
 </section>;
}

function PaymentDetail({id,version,close,onVoid}:{id:number;version:number;close:()=>void;onVoid:(p:Row)=>void}){
 const {data:p,error,loading,retry}=useLoad<Row>('/caja/personal/'+id,[version]);
 return <Modal title={'Pago al personal #'+id} onClose={close}><Notice error={error} retry={retry}/>{loading?<Loading shape="line"/>:!p?null:<>
  <div className="section-head"><div><h3>{p.empleado}</h3><p className="muted">{p.empleado_rol}</p></div><Badge value={p.estado}/></div>
  <dl className="clinical-facts">{([['Concepto',p.concepto],['Fecha',stamp(p.fecha_pago)],['Método',p.metodo_pago],['Monto',money(p.monto)],['Egreso de caja','Movimiento #'+p.id_movimiento+' · caja #'+p.id_cierre],['Comprobante',p.comprobante?`${p.tipo_comprobante} ${p.comprobante}`:'—'],['Registrado por',p.registrado_por||'—'],['Observaciones',p.observaciones||'—'],...(p.anulado?[['Anulado por',p.anulado_por||'—'],['Fecha de anulación',stamp(p.fecha_anulacion)],['Motivo',p.motivo_anulacion]]:[])] as [string,string][]).map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
  <div className="form-footer"><a className="button" href={'#recibo-personal?id='+id} onClick={close}><FileText size={16}/>Ver recibo</a>{!p.anulado&&<button type="button" className="button danger" onClick={()=>{close();onVoid(p);}}><Ban size={16}/>Anular pago</button>}</div>
 </>}</Modal>;
}

function VoidDialog({payment,close,done}:{payment:Row;close:()=>void;done:()=>void}){
 const [reason,setReason]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 // showModal() mueve el foco al primer control del diálogo; se devuelve al motivo cuando ya está abierto.
 const field=useRef<HTMLTextAreaElement>(null);useEffect(()=>{const t=setTimeout(()=>field.current?.focus(),0);return()=>clearTimeout(t);},[]);
 async function submit(e:FormEvent){e.preventDefault();if(busy)return;setBusy(true);setError('');try{await api('/caja/personal/'+payment.id_pago_personal+'/anular','POST',{motivo:reason});done();}catch(err){setError((err as Error).message);setBusy(false);}}
 return <Modal title="Anular pago al personal" onClose={close}><form onSubmit={submit}>
  <p>Se anulará el pago de <strong>{money(payment.monto)}</strong> a {payment.empleado} ({payment.concepto}) y su egreso de caja. No se borra nada: el recibo <strong>{payment.comprobante}</strong> conserva su número y queda marcado como anulado.</p>
  <label>Motivo de la anulación<textarea ref={field} value={reason} onChange={e=>setReason(e.target.value)} minLength={5} maxLength={500} rows={3} required/></label>
  <Notice error={error}/>
  <div className="form-footer"><button type="button" className="button" onClick={close} disabled={busy}>Volver</button><button className="button danger" disabled={busy||reason.trim().length<5}>{busy?'Anulando…':'Anular pago'}</button></div>
 </form></Modal>;
}

/** Recibo imprimible (Imprimir / guardar PDF), con el mismo formato de los comprobantes de pacientes. */
export function StaffReceipt({id}:{id:string}){
 const {data,error,retry}=useLoad<Row>('/caja/personal/'+encodeURIComponent(id));
 const empresa:Row=data?.empresa||{};
 return <div className="receipt-preview"><header className="page-header receipt-controls"><div><span className="eyebrow">Pagos al personal</span><h1>Recibo de pago</h1><p>Revisa el recibo antes de imprimirlo o guardarlo como PDF.</p></div><div className="header-actions"><button type="button" className="button" onClick={()=>{if(history.length>1)history.back();else window.location.hash='pagos-personal';}}><ArrowLeft size={16}/>Volver</button><button className="button primary" disabled={!data} onClick={()=>window.print()}><Printer size={16}/>Imprimir / guardar PDF</button></div></header>
  <Notice error={error} retry={retry}/>
  {!data&&!error&&<Loading text="Preparando el recibo" shape="block"/>}
  {data&&<article className="receipt-sheet" aria-label="Recibo de pago al personal">
   {data.anulado&&<div className="receipt-simulation">ANULADO · {data.motivo_anulacion}</div>}
   <header className="receipt-company"><div><BrandLogo/><p>Razón social: {empresa.razon_social||'Por configurar'}<br/>Dirección: {empresa.direccion||'Por configurar'}<br/>Teléfono: {empresa.telefono||'Por configurar'}</p></div><div className="receipt-number"><strong>RUC: {empresa.ruc||'Por configurar'}</strong><h2>RECIBO DE PAGO</h2><span>{data.comprobante||'Sin número'}</span></div></header>
   <section className="receipt-customer"><div><span>PAGADO A</span><strong>{data.empleado}</strong><p>DNI: {data.empleado_dni||'—'}<br/>Cargo: {data.empleado_rol}</p></div><div><span>FECHA DE PAGO</span><strong>{stamp(data.fecha_pago)}</strong><p>Moneda: soles (PEN)<br/>Método de pago: {data.metodo_pago}<br/>Egreso de caja: movimiento #{data.id_movimiento}</p></div></section>
   <table className="receipt-lines"><thead><tr><th>Cant.</th><th>Concepto</th><th>Importe</th></tr></thead><tbody><tr><td>1</td><td><strong>{data.concepto}</strong>{data.observaciones&&<small>{data.observaciones}</small>}</td><td>{money(data.monto)}</td></tr></tbody></table>
   <div className="receipt-bottom"><section><h3>Firmas</h3><p className="receipt-signatures"><span>Entregué conforme<br/>{data.registrado_por||''}</span><span>Recibí conforme<br/>{data.empleado}</span></p></section><dl className="receipt-totals"><div className="receipt-grand-total"><dt>TOTAL PAGADO</dt><dd>{money(data.monto)}</dd></div></dl></div>
   <footer className="receipt-foot"><strong>Documento interno de caja.</strong><p>Recibo {data.comprobante} · {data.anulado?'ANULADO':'Vigente'}</p></footer>
  </article>}
 </div>;
}
