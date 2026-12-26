import {lazy,useEffect,useRef,useState,type FormEvent} from 'react';
import {api} from './api';
import {PAYMENT_METHODS,normalizeMethod} from '../shared/payment-methods';
import {CASH_HOURS,contarEfectivo} from '../shared/cash-core';
import {Tile,TileGrid} from './Tiles';
import type {Row} from '../shared/modules';
import {money,useLoad,Notice,Empty,Loading,Header,Badge,Modal,SimpleTable} from './ui';
const PatientPayments=lazy(()=>import('./PatientPayments').then(m=>({default:m.PatientPayments})));
const methodName=(k:string)=>PAYMENT_METHODS.find(m=>normalizeMethod(m)===k)||k;
export function Cash({patient,plan,admin=true}:{patient:string;plan:string;admin?:boolean}){
 const [selected,setSelected]=useState<number|null>(null),[dialog,setDialog]=useState<'movimiento'|'cerrar'|null>(null),[version,setVersion]=useState(0),[error,setError]=useState(''),[done,setDone]=useState(''),[busy,setBusy]=useState(false);
 const {data,error:loadError,loading,retry}=useLoad('/caja',[version]);
 useEffect(()=>{const timer=setInterval(()=>setVersion(v=>v+1),60000);return()=>clearInterval(timer);},[]);
 const inFlight=useRef(false),attemptKey=useRef<string|null>(null);
 // Una clave por intento: si la red falla se reintenta con la misma clave y el servidor no duplica el movimiento.
 async function submit(e:FormEvent<HTMLFormElement>,path:'movimiento'|'cerrar'){e.preventDefault();if(inFlight.current)return;inFlight.current=true;const form=e.currentTarget;setBusy(true);setError('');setDone('');
  try{attemptKey.current??=crypto.randomUUID();const r=await api<Row>('/caja/'+path,'POST',{...Object.fromEntries(new FormData(form)),clave_pago:attemptKey.current});attemptKey.current=null;setVersion(v=>v+1);setDialog(null);
   setDone(path==='movimiento'?'Movimiento guardado.':'Caja cerrada. '+(r.diferencia===0?'El efectivo cuadra.':(r.diferencia<0?'Faltaron ':'Sobraron ')+money(Math.abs(r.diferencia))+'.')+' Lo que cobres ahora va en una caja nueva.');}
  catch(e){setError((e as Error).message);const status=(e as any).status;if(status>=400&&status<500)attemptKey.current=null;}
  finally{inFlight.current=false;setBusy(false);}}
 const openDialog=(d:'movimiento'|'cerrar')=>{setError('');setDone('');attemptKey.current=null;setDialog(d);};
 const resumen=data?.resumen,movements:Row[]=data?.movements||[];
 return <><Header heading="Caja" description=""/><Notice error={dialog?loadError:error||loadError} retry={retry}/>{done&&<div className="success" role="status">{done}</div>}
  <div className="cash-layout"><PatientPayments initialPatient={patient} initialPlan={plan} cashVersion={version} onPaid={()=>setVersion(v=>v+1)}/>
   {loading&&!data?<Loading text="Contando la caja" shape="block"/>:data&&<aside className="cash-drawer"><h2>En el cajón debe haber</h2><strong className="cash-amount">{money(resumen?.efectivo_disponible)}</strong><p className="muted">{data.active?'Solo cuenta el efectivo':'No hay caja abierta. El siguiente cobro abre una.'}</p>
    {resumen&&<dl className="cash-lines"><div><dt>Cobrado en esta caja</dt><dd>{money(resumen.ingresos)}</dd></div>{resumen.metodos.filter((k:string)=>resumen.ingresos_por_metodo[k]).map((k:string)=><div key={k} className="sub"><dt>{methodName(k)}</dt><dd>{money(resumen.ingresos_por_metodo[k])}</dd></div>)}<div><dt>Egresos</dt><dd>{money(resumen.egresos)}</dd></div><div><dt>Saldo de la caja</dt><dd>{money(data.balance)}</dd></div></dl>}
    <div className="cash-buttons"><button type="button" className="button" onClick={()=>openDialog('movimiento')}>Registrar movimiento</button>{data.active&&<button type="button" className="button" onClick={()=>openDialog('cerrar')}>Cerrar caja</button>}</div></aside>}
  </div>
  {data&&<section className="cash-section"><h2>Movimientos de esta caja</h2>{!movements.length?<Empty>Todavía no hay movimientos. El primer cobro aparecerá aquí.</Empty>:<table className="cash-table"><thead><tr><th>Hora</th><th>Concepto</th><th>Medio</th><th className="num">Monto</th></tr></thead><tbody>{movements.map(m=>{const out=m.tipo_movimiento==='Egreso',title=[m.paciente?.trim(),m.servicio_pago].filter(Boolean).join(', ')||m.descripcion||m.tipo_movimiento;return <tr key={m.id_movimiento} className={m.anulado?'void':''}><td>{String(m.fecha_movimiento||'').slice(11,16)}</td><td>{title}{m.descripcion&&m.descripcion!==title&&<small>{m.descripcion}</small>}{Number(m.descuento)>0&&<small>Descuento de {money(m.descuento)}</small>}{Boolean(m.anulado)&&<small className="danger-text">Anulado: {m.motivo_anulacion}</small>}</td><td>{m.metodo_pago}</td><td className="num">{out?'− ':''}{money(m.monto)}</td></tr>;})}</tbody></table>}</section>}
  {data&&admin&&<details className="cash-section"><summary>Cajas anteriores</summary><SimpleTable rows={data.history} renderActions={row=><button className="button small" onClick={()=>setSelected(row.id_cierre)}>Ver detalle</button>}/></details>}
  {dialog==='movimiento'&&<Modal title="Registrar movimiento" onClose={()=>{if(!busy)setDialog(null);}}><form onSubmit={e=>submit(e,'movimiento')}><p>Para dinero que entra o sale y no es el pago de un paciente, como una compra.</p><Notice error={error}/><div className="form-grid"><label>Tipo<select name="tipo_movimiento"><option>Ingreso</option><option>Egreso</option></select></label><label>Método de pago<select name="metodo_pago">{PAYMENT_METHODS.map(x=><option key={x}>{x}</option>)}</select></label><label>Monto en soles<input type="number" name="subtotal" min="0.01" step="0.01" required/></label><label>Descripción<input name="descripcion" required/></label><label>Tipo de descuento<select name="descuento_tipo"><option value="ninguno">Sin descuento</option><option value="fijo">Monto fijo</option><option value="porcentaje">Porcentaje</option></select></label><label>Valor de descuento<input name="descuento_valor" type="number" min="0" step="0.01" defaultValue="0"/></label></div><div className="form-footer"><button type="button" className="button" disabled={busy} onClick={()=>setDialog(null)}>Volver a la caja</button><button className="button primary" disabled={busy}>{busy?'Guardando…':'Guardar movimiento'}</button></div></form></Modal>}
  {dialog==='cerrar'&&<CloseCash expected={Number(resumen?.efectivo_disponible||0)} balance={Number(data?.balance||0)} busy={busy} error={error} close={()=>{if(!busy)setDialog(null);}} onSubmit={e=>submit(e,'cerrar')}/>}
  {selected!==null&&<CashDetails id={selected} close={()=>setSelected(null)}/>}</>;
}
const BILLS=['200','100','50','20','10'];
// Cierre: se cuentan los billetes y la suma y la diferencia salen solas. Al servidor va solo el total contado.
function CloseCash({expected,balance,busy,error,close,onSubmit}:{expected:number;balance:number;busy:boolean;error:string;close:()=>void;onSubmit:(e:FormEvent<HTMLFormElement>)=>void}){
 const [count,setCount]=useState<Record<string,string>>({}),[coins,setCoins]=useState('');
 const total=contarEfectivo(Object.fromEntries(BILLS.map(b=>[b,Number(count[b]||0)])),Number(coins||0)),diff=Math.round((total-expected)*100)/100,started=coins!==''||BILLS.some(b=>count[b]);
 return <Modal title="Cerrar caja" onClose={close}><form onSubmit={onSubmit}><p>Cuenta lo que hay en el cajón. Nosotros hacemos la suma.</p><Notice error={error}/><input type="hidden" name="monto_cierre_real" value={total}/>
  <div className="cash-count">{BILLS.map(b=><label key={b}>Billetes de S/ {b}<input type="number" inputMode="numeric" min="0" step="1" placeholder="0" value={count[b]||''} onChange={e=>setCount(c=>({...c,[b]:e.target.value}))}/></label>)}<label>Monedas, en soles<input type="number" inputMode="decimal" min="0" step="0.01" placeholder="0.00" value={coins} onChange={e=>setCoins(e.target.value)}/></label></div>
  <div className={'cash-result'+(started&&diff!==0?' off':started?' ok':'')} role="status"><h3>{!started?'Escribe cuántos hay de cada uno':diff===0?'El efectivo cuadra':(diff<0?'Faltan ':'Sobran ')+money(Math.abs(diff))}</h3><dl className="cash-lines"><div><dt>Debe haber</dt><dd>{money(expected)}</dd></div><div><dt>Contaste</dt><dd>{money(total)}</dd></div><div><dt>Cobrado por otros medios, no está en el cajón</dt><dd>{money(balance-expected)}</dd></div></dl></div>
  <label className="cash-note">Nota si algo no cuadra<textarea name="nota" rows={2} maxLength={500}/></label>
  <p className="muted">Una caja cerrada no se puede reabrir: lo que cobres después va en una nueva. Si no la cierras, se cierra sola {CASH_HOURS} horas después de abrirse.</p>
  <div className="form-footer"><button type="button" className="button" disabled={busy} onClick={close}>Volver a la caja</button><button className="button primary" disabled={busy||!started}>{busy?'Cerrando…':started&&diff!==0?'Cerrar con esta diferencia':'Cerrar caja'}</button></div></form></Modal>;
}
export function CashDetails({id,close}:{id:number;close:()=>void}){
 const {data,error,loading,retry}=useLoad('/caja/'+id+'/detalle');
 return <Modal title={'Detalle de caja #'+id} onClose={close}><Notice error={error} retry={retry}/>{loading?<Loading text="Buscando los movimientos"/>:data&&<>
  <div className="section-head"><div><h3>{data.caja.responsable||'Responsable no disponible'}</h3><p>Apertura: {String(data.caja.fecha_apertura||'').slice(0,10)}<br/>Cierre: {data.caja.fecha_cierre?String(data.caja.fecha_cierre).slice(0,10):'Pendiente'}</p></div><Badge value={data.caja.cierre_automatico?'Cerrada automáticamente':data.caja.estado}/></div>
  <dl className="clinical-facts">{[['Monto de apertura',data.caja.monto_apertura],['Ingresos',data.ingresos],['Egresos',data.egresos],['Saldo calculado',data.saldo],['Efectivo esperado',data.resumen?.efectivo_disponible],['Efectivo contado al cerrar',data.caja.monto_cierre_real],['Diferencia registrada',data.caja.diferencia]].map(([text,value])=><div key={String(text)}><dt>{text}</dt><dd>{value===null||value===undefined?'Pendiente':money(value)}</dd></div>)}</dl>
  {data.caja.nota&&<p><strong>Nota del cierre:</strong> {data.caja.nota}</p>}
  <h3>Movimientos de esta caja ({data.movements.length})</h3>
  {!data.movements.length?<Empty>Esta caja no tiene movimientos registrados.</Empty>:<TileGrid>{data.movements.map((m:Row)=><Tile key={m.id_movimiento} dim={Boolean(m.anulado)} title={m.paciente||m.categoria||m.descripcion||m.servicio_pago||m.tipo_movimiento+' · '+money(m.monto)} subtitle={String(m.fecha_movimiento||'').slice(0,10)} badge={<Badge value={m.anulado?'Anulado':m.tipo_movimiento}/>} amount={money(m.monto)} fields={[['Categoría',m.categoria||'Sin categoría'],['Plan',m.id_plan?'Plan #'+m.id_plan:'—'],['Servicio',m.servicio_pago||'—'],['Descripción',<>{m.descripcion||'—'}{m.anulado?<><br/><strong>ANULADO</strong>: {m.motivo_anulacion}</>:null}</>],['Método',m.metodo_pago],['Descuento',money(m.descuento)]]}/>)}</TileGrid>}
 </>}</Modal>;
}
