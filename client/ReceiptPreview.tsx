import {useEffect,useRef,useState,type FormEvent} from 'react';
import {ArrowLeft,Printer,Mail} from 'lucide-react';
import {api} from './api';
import {Loading,Notice} from './ui';
import {BrandLogo,BrandMark} from './BrandMark';
import type {Row} from '../shared/modules';
import './receipt.css';
const money=(v:unknown)=>new Intl.NumberFormat('es-PE',{style:'currency',currency:'PEN'}).format(Number(v||0));
export function ReceiptPreview({id,canMail=false}:{id:string;canMail?:boolean}){
 const demo=id==='demo';const [data,setData]=useState<Row|null>(null),[type,setType]=useState('Boleta'),[error,setError]=useState(''),[company,setCompany]=useState<Row>({});
 const [mailTo,setMailTo]=useState(''),[mailMsg,setMailMsg]=useState(''),[mailBusy,setMailBusy]=useState(false),[attempt,setAttempt]=useState(0);
 const [ticket,setTicket]=useState(false),ticketRef=useRef<HTMLElement>(null),pageRef=useRef<HTMLStyleElement>(null);
 useEffect(()=>{let active=true;setData(null);setError('');
  if(demo){setData({tipo_comprobante:'Boleta',serie:'DEMO',correlativo:1,fecha_emision:new Intl.DateTimeFormat('en-CA',{timeZone:'America/Lima'}).format(new Date()),paciente:'Ana Demo',dni:'99020001',direccion:'Dirección de prueba',monto:150,descuento:0,metodo_pago:'Efectivo',servicio_pago:'Resina [DEMO] · Pieza 12',descripcion:'Abono de demostración',id_plan:'DEMO',id_movimiento:'DEMO'});setType('Boleta');api<Row>('/configuracion').then(c=>{if(active)setCompany(c);}).catch(()=>{});}
  else api<Row>('/comprobantes/'+encodeURIComponent(id)+'/detalle').then(d=>{if(active){setData(d);setType(d.tipo_comprobante);setMailTo(d.paciente_correo||'');}}).catch(e=>{if(active)setError(e.message);});
  return()=>{active=false;};
 },[id,demo,attempt]);
 const empresa:Row=data?.empresa||company;
 const number=data?(demo?(type==='Boleta'?'B-DEMO':'F-DEMO'):data.serie)+'-'+String(data.correlativo).padStart(8,'0'):'';
 async function sendMail(e:FormEvent){e.preventDefault();if(mailBusy)return;setMailBusy(true);setMailMsg('');try{await api('/correo/comprobantes/'+encodeURIComponent(id),'POST',{correo:mailTo.trim()});setMailMsg('Correo en cola: se enviará en breve.');}catch(err){setMailMsg((err as Error).message);}finally{setMailBusy(false);}}
 // El papel de la ticketera es continuo: la hoja se pide de 80 mm por lo que mida el ticket, para que no sobre ni se parta.
 function print(){if(pageRef.current)pageRef.current.textContent=ticket&&ticketRef.current?`@media print{@page{size:80mm ${Math.ceil(ticketRef.current.offsetHeight*25.4/96)+2}mm;margin:0}}`:'';window.print();}
 const owed=data?.plan?Math.max(0,Number(data.plan.costo_total)-Number(data.plan.descuento_aplicado)-Number(data.plan.monto_pagado)):null;
 return <div className="receipt-preview"><style ref={pageRef}/><header className="page-header receipt-controls"><div><span className="eyebrow">Comprobantes</span><h1>Simulación de impresión</h1><p>Revisa el documento antes de imprimirlo o guardarlo como PDF.</p></div><div className="header-actions"><button type="button" className="button" onClick={()=>{if(history.length>1)history.back();else window.location.hash='comprobantes';}}><ArrowLeft size={16}/>Volver</button><button className="button primary" disabled={!data||Boolean(error)} onClick={print}><Printer size={16}/>{ticket?'Imprimir ticket':'Imprimir / guardar PDF'}</button></div></header>
  <div className="segmented receipt-controls receipt-format" role="group" aria-label="Formato del papel"><button type="button" className={ticket?'':'active'} aria-pressed={!ticket} onClick={()=>setTicket(false)}>Hoja A4</button><button type="button" className={ticket?'active':''} aria-pressed={ticket} onClick={()=>setTicket(true)}>Ticket de 80 mm</button></div>
  {demo&&<section className="card receipt-controls"><label>Tipo de comprobante<select value={type} onChange={e=>setType(e.target.value)}><option>Boleta</option><option>Factura</option></select></label><p>Ejemplo ficticio: no crea comprobantes ni movimientos de caja.</p></section>}
  {!demo&&data&&canMail&&<section className="card receipt-controls"><form onSubmit={sendMail} className="search-box"><Mail size={18}/><input type="email" aria-label="Correo del destinatario" placeholder="Correo del destinatario" value={mailTo} onChange={e=>setMailTo(e.target.value)} required/><button className="button small" disabled={mailBusy}>{mailBusy?'Enviando…':'Enviar por correo'}</button></form>{mailMsg&&<p role="status">{mailMsg}</p>}</section>}
  <Notice error={error} retry={()=>setAttempt(n=>n+1)}/>
  {!data&&!error&&<Loading text="Preparando el comprobante" shape="block"/>}
  {data&&ticket&&<article className="receipt-ticket" ref={ticketRef} aria-label="Vista previa del ticket de cobro">
   <header><BrandMark size={58} tone="mono"/><b className="ticket-brand">Dental Dentino</b><p>{empresa.razon_social||'Centro odontológico'}{empresa.ruc&&<><br/>RUC {empresa.ruc}</>}{empresa.direccion&&<><br/>{empresa.direccion}</>}{empresa.telefono&&<><br/>{empresa.telefono}</>}</p></header>
   <section><h2>Ticket de cobro</h2><p>{type} {number}<br/>{String(data.fecha_emision||'').slice(0,16).replace('T',' ')}</p></section>
   <dl><div><dt>Paciente</dt><dd>{data.paciente||'No registrado'}</dd></div></dl>
   <dl><div><dt>{data.servicio_pago||data.descripcion||'Pago registrado'}</dt><dd>{money(data.monto)}</dd></div>{Number(data.descuento)>0&&<div><dt>Descuento ya aplicado</dt><dd>{money(data.descuento)}</dd></div>}</dl>
   <dl><div className="ticket-total"><dt>Total</dt><dd>{money(data.monto)}</dd></div><div><dt>Pagó con</dt><dd>{data.metodo_pago}</dd></div>{owed!==null&&<div><dt>Falta pagar del plan</dt><dd>{money(owed)}</dd></div>}</dl>
   <footer><b>Gracias por tu visita.</b><br/>Simulación sin validez fiscal</footer>
  </article>}
  {data&&!ticket&&<article className="receipt-sheet" aria-label={'Vista previa de '+type}>
   <div className="receipt-simulation">SIMULACIÓN · SIN VALIDEZ FISCAL</div>
   <header className="receipt-company"><div><BrandLogo/><p>Razón social: {empresa.razon_social||'Por configurar'}<br/>Dirección: {empresa.direccion||'Por configurar'}<br/>Teléfono: {empresa.telefono||'Por configurar'}</p></div><div className="receipt-number"><strong>RUC: {empresa.ruc||'Por configurar'}</strong><h2>{type.toUpperCase()}</h2><span>{number}</span></div></header>
   <section className="receipt-customer"><div><span>CLIENTE / PACIENTE</span><strong>{data.paciente||'Cliente no registrado'}</strong><p>DNI: {data.dni||'Por configurar'}{type==='Factura'&&<><br/>RUC del cliente: Por configurar<br/>Razón social del cliente: Por configurar</>}<br/>Dirección: {data.direccion||'No registrada'}</p></div><div><span>FECHA DE EMISIÓN</span><strong>{String(data.fecha_emision||'').slice(0,19).replace('T',' ')}</strong><p>Moneda: soles (PEN)<br/>Método de pago: {data.metodo_pago}<br/>Plan: {data.id_plan?'#'+data.id_plan:'No vinculado'}</p></div></section>
   <table className="receipt-lines"><thead><tr><th>Cant.</th><th>Descripción del pago recibido</th><th>Importe</th></tr></thead><tbody><tr><td>1</td><td><strong>{data.servicio_pago||data.descripcion||'Pago registrado'}</strong><small>{data.servicio_pago?data.descripcion:''}</small><small>Movimiento #{data.id_movimiento}</small></td><td>{money(data.monto)}</td></tr></tbody></table>
   {data.tratamientos?.length>0&&<section className="receipt-plan"><h3>Plan de tratamiento #{data.plan.id_plan} · {data.plan.estado_plan}</h3><table className="receipt-lines"><thead><tr><th>Tratamiento</th><th>Pieza</th><th>Estado</th><th>Importe</th></tr></thead><tbody>{data.tratamientos.map((t:Row)=><tr key={t.id_detalle_plan}><td>{t.nombre_tratamiento}</td><td>{t.diente||'—'}</td><td>{t.estado_tratamiento}</td><td>{money(t.costo_unitario)}</td></tr>)}</tbody></table><dl className="receipt-totals"><div><dt>Total del plan</dt><dd>{money(Math.max(0,Number(data.plan.costo_total)-Number(data.plan.descuento_aplicado)))}</dd></div><div><dt>Pagado a la fecha</dt><dd>{money(data.plan.monto_pagado)}</dd></div><div><dt>Saldo pendiente</dt><dd>{money(Math.max(0,Number(data.plan.costo_total)-Number(data.plan.descuento_aplicado)-Number(data.plan.monto_pagado)))}</dd></div></dl></section>}
   <div className="receipt-bottom"><section><h3>Observaciones</h3><p>Documento de prueba para revisar el formato de impresión.</p><p>Este importe corresponde al pago registrado; puede ser un abono del tratamiento.</p><p>Tratamiento tributario e impuestos: por configurar. No se han añadido impuestos al pago.</p></section><dl className="receipt-totals"><div><dt>Pago registrado</dt><dd>{money(data.monto)}</dd></div>{Number(data.descuento)>0&&<div><dt>Descuento ya aplicado</dt><dd>{money(data.descuento)}</dd></div>}<div className="receipt-grand-total"><dt>TOTAL RECIBIDO</dt><dd>{money(data.monto)}</dd></div></dl></div>
   <footer className="receipt-foot"><strong>Gracias por confiar en Dentino.</strong><p>SIMULACIÓN SIN VALIDEZ FISCAL{empresa.ruc&&empresa.razon_social?'.':' · Datos empresariales pendientes de configuración.'}</p></footer>
  </article>}
 </div>;
}
