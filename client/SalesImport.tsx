import {useEffect,useRef,useState,type FormEvent} from 'react';
import {Upload,CheckCircle2,AlertTriangle} from 'lucide-react';
import {api} from './api';
import {Tile,TileGrid} from './Tiles';
import type {Row} from '../shared/modules';
import {PAYMENT_METHODS} from '../shared/payment-methods';
import {money,date,Notice,Badge,Modal,ConfirmDialog} from './ui';
// Importar ventas desde el Excel «Informe de ventas diario» (solo Administrador).
// Paso 1: vista previa (no guarda nada). Paso 2: importar (una transacción; reimportar no duplica cobros).
type Ajustes={excluir:number[];fechas:Record<number,string>;metodos:Record<number,string>;desde?:string;hasta?:string};
const empty:Ajustes={excluir:[],fechas:{},metodos:{}};
const LABEL:Record<string,string>={YAPE:'Yape',EFECTIVO:'Efectivo',TARJETA:'Tarjeta',TRANSFERENCIA:'Transferencia',PLIN:'Plin'};

export function SalesImport({onImported}:{onImported?:()=>void}){
 const [file,setFile]=useState<File|null>(null),[ajustes,setAjustes]=useState<Ajustes>(empty),[preview,setPreview]=useState<Row|null>(null);
 const [error,setError]=useState(''),[busy,setBusy]=useState(false),[day,setDay]=useState<string|null>(null),[confirm,setConfirm]=useState(false),[done,setDone]=useState<Row|null>(null);
 const request=useRef(0);
 const form=(a:Ajustes)=>{const data=new FormData();data.append('archivo',file!);data.append('ajustes',JSON.stringify(a));return data;};
 // Cada ajuste vuelve a calcular la vista previa en el servidor (la única fuente del cálculo).
 useEffect(()=>{if(!file)return;const id=++request.current;setBusy(true);setError('');
  const t=setTimeout(()=>{api<Row>('/importaciones/ventas/vista-previa','POST',form(ajustes)).then(r=>{if(id===request.current)setPreview(r);}).catch(e=>{if(id===request.current){setError(e.message);setPreview(null);}}).finally(()=>{if(id===request.current)setBusy(false);});},250);
  return()=>clearTimeout(t);
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[file,ajustes]);
 const choose=(e:FormEvent<HTMLInputElement>)=>{const f=e.currentTarget.files?.[0]||null;setFile(f);setAjustes(empty);setPreview(null);setDone(null);};
 const toggle=(fila:number)=>setAjustes(a=>({...a,excluir:a.excluir.includes(fila)?a.excluir.filter(x=>x!==fila):[...a.excluir,fila]}));
 const setFecha=(fila:number,value:string)=>setAjustes(a=>({...a,fechas:{...a.fechas,[fila]:value}}));
 const setMetodo=(fila:number,value:string)=>setAjustes(a=>({...a,metodos:{...a.metodos,[fila]:value}}));
 const r=preview?.resumen;
 const attention:Row[]=preview?preview.filas.filter((f:Row)=>f.errores.length||f.movida||f.avisos.some((a:string)=>!a.startsWith('Ese día'))):[];
 return <section className="card"><h2>Importar ventas desde Excel</h2>
  <p className="muted">Sube el «Informe de ventas diario». Primero verás una vista previa por día comparada con los subtotales del propio Excel; nada se guarda hasta que confirmes. Los pacientes que no existan se crean con su nombre y datos provisionales (DNI «SIN-DNI-…») para completarlos después. Importar el mismo archivo otra vez no duplica cobros.</p>
  <div className="report-export">
   <label>Archivo Excel (.xlsx)<input type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={choose}/></label>
   <label>Desde (opcional)<input type="date" value={ajustes.desde||''} onChange={e=>setAjustes(a=>({...a,desde:e.target.value||undefined}))} disabled={!file}/></label>
   <label>Hasta (opcional)<input type="date" value={ajustes.hasta||''} onChange={e=>setAjustes(a=>({...a,hasta:e.target.value||undefined}))} disabled={!file}/></label>
  </div>
  <Notice error={error}/>
  {done&&<div className="success" role="status"><CheckCircle2 size={18}/> Se importaron {done.importadas} cobros en {done.cajas} caja(s) por día{done.pacientes_creados?` y se crearon ${done.pacientes_creados} pacientes por completar`:''}. Ya aparecen en Caja y en el Excel de ventas.</div>}
  {busy&&<p className="muted" role="status">Leyendo el archivo…</p>}
  {preview&&r&&<>
   <div className="import-stats">
    <div><span>Cobros por importar</span><strong>{r.nuevas}</strong></div>
    <div><span>Total</span><strong>{money(r.total_nuevas)}</strong></div>
    <div><span>Pacientes nuevos</span><strong>{r.pacientes_nuevos}</strong></div>
    <div><span>Ya importados</span><strong>{r.importadas}</strong></div>
    {r.con_error>0&&<div className="bad"><span>Con errores</span><strong>{r.con_error}</strong></div>}
    {r.excluidas+r.fuera_de_rango>0&&<div><span>Excluidos / fuera de rango</span><strong>{r.excluidas+r.fuera_de_rango}</strong></div>}
   </div>
   {attention.length>0&&<><h3>Filas para revisar ({attention.length})</h3><TileGrid>{attention.map(f=><RowTile key={f.fila} f={f} ajustes={ajustes} toggle={toggle} setFecha={setFecha} setMetodo={setMetodo}/>)}</TileGrid></>}
   <h3>Resumen por día ({preview.dias.length})</h3>
   <TileGrid>{preview.dias.map((d:Row)=><Tile key={d.fecha} title={date(d.fecha)} subtitle={`${d.filas} cobro(s)${d.cobros_sistema?` · ${d.cobros_sistema} ya en el sistema`:''}`}
    badge={d.coincide===null?<span className="badge">Sin subtotal en el Excel</span>:d.coincide?<span className="badge good">Cuadra con el Excel</span>:<span className="badge bad">No cuadra</span>}
    amount={money(d.total)}
    fields={Object.entries(d.subtotales).map(([k,v])=>[LABEL[k]||k,<>{money(v)}{d.subtotales_excel?.[k]!==undefined&&<small className="muted"> · Excel {money(d.subtotales_excel[k])}</small>}</>] as [string,React.ReactNode])}
    actions={<button type="button" className="button small" onClick={()=>setDay(d.fecha)}>Ver filas</button>}/>)}</TileGrid>
   {preview.ignoradas.length>0&&<details className="import-ignored"><summary>Filas sin cobro que se ignoran ({preview.ignoradas.length})</summary><ul>{preview.ignoradas.map((i:Row)=><li key={i.fila}>Fila {i.fila}: {i.texto}</li>)}</ul></details>}
   <div className="form-footer"><button type="button" className="button primary" disabled={busy||!r.nuevas||r.con_error>0} onClick={()=>setConfirm(true)}><Upload size={16}/>Importar {r.nuevas} cobros</button></div>
   {r.con_error>0&&<p className="muted">Corrige o excluye las filas con errores para poder importar.</p>}
  </>}
  {day&&preview&&<Modal title={'Filas del '+date(day)} onClose={()=>setDay(null)}><TileGrid>{preview.filas.filter((f:Row)=>f.fecha===day||f.fecha_excel===day).map((f:Row)=><RowTile key={f.fila} f={f} ajustes={ajustes} toggle={toggle} setFecha={setFecha} setMetodo={setMetodo}/>)}</TileGrid></Modal>}
  {confirm&&r&&<ConfirmDialog title="Importar ventas" confirmText={`Importar ${r.nuevas} cobros`} message={<>Se registrarán <strong>{r.nuevas} cobros por {money(r.total_nuevas)}</strong> en cajas cerradas por día{r.pacientes_nuevos?<> y se crearán <strong>{r.pacientes_nuevos} pacientes</strong> con datos provisionales</>:null}. Revisa bien la vista previa: los cobros importados quedan en la caja de cada día y no se borran desde esta pantalla.</>} onClose={()=>setConfirm(false)} onConfirm={async()=>{const result=await api<Row>('/importaciones/ventas','POST',form(ajustes));setConfirm(false);setDone(result);setAjustes(a=>({...a}));onImported?.();}}/>}
 </section>;
}

function RowTile({f,ajustes,toggle,setFecha,setMetodo}:{f:Row;ajustes:Ajustes;toggle:(n:number)=>void;setFecha:(n:number,v:string)=>void;setMetodo:(n:number,v:string)=>void}){
 const locked=f.estado==='importada';const excluded=ajustes.excluir.includes(f.fila);
 return <Tile dim={excluded||locked} title={f.paciente||'Sin paciente'} subtitle={`Fila ${f.fila} · ${f.metodo_excel||'—'}${f.paciente_existente?' · paciente existente':f.paciente?' · paciente nuevo':''}`} badge={<Badge value={f.estado}/>} amount={f.monto===null?'—':money(f.monto)}
  fields={[
   ['Fecha',locked?date(f.fecha):<input type="date" aria-label={'Fecha de la fila '+f.fila} value={ajustes.fechas[f.fila]||f.fecha||''} onChange={e=>setFecha(f.fila,e.target.value)} disabled={f.estado==='error'&&!f.fecha}/>],
   ['Medio de pago',locked?f.metodo:<select aria-label={'Medio de pago de la fila '+f.fila} value={ajustes.metodos[f.fila]||f.metodo||''} onChange={e=>setMetodo(f.fila,e.target.value)}><option value="" disabled>Elegir…</option>{PAYMENT_METHODS.map(m=><option key={m}>{m}</option>)}</select>],
   ...(f.notas.length?[['Notas',f.notas.join(' · ')] as [string,string]]:[]),
   ...(f.errores.length||f.avisos.length?[['Revisión',<ul className="import-notes">{f.errores.map((e:string)=><li key={e} className="bad"><AlertTriangle size={13}/> {e}</li>)}{f.avisos.map((a:string)=><li key={a}>{a}</li>)}</ul>] as [string,React.ReactNode]]:[])
  ]}
  actions={locked?<small className="muted">Ya importada</small>:<label className="checkbox"><input type="checkbox" checked={!excluded} onChange={()=>toggle(f.fila)}/> Importar esta fila</label>}/>;
}
