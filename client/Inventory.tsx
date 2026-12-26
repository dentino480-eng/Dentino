import {useEffect,useRef,useState,type FormEvent} from 'react';
import {Check,ChevronLeft,ChevronRight,Plus,Search} from 'lucide-react';
import {api} from './api';
import type {Field,Module,Row} from '../shared/modules';
import {avisosInsumo} from '../shared/stock';
import {Badge,type Option,allRows,plano,go,useLoad,Notice,Empty,Loading,Header,localIso,dia,capital} from './ui';
import {RecordForm} from './Resources';

const allSupplies=()=>allRows('inventario');
// En el teléfono el formulario queda debajo de la lista: se lleva la vista hasta él.
const reveal=(panel:{current:HTMLElement|null})=>setTimeout(()=>{panel.current?.scrollIntoView({block:'nearest'});panel.current?.querySelector<HTMLInputElement>('form input')?.focus();},0);
const corta=(iso:string)=>new Date(iso+'T12:00:00').toLocaleDateString('es-PE',{day:'numeric',month:'short'}).replace('.','');

export function Inventory({mod,filter}:{mod:Module;filter:URLSearchParams}){
 const [items,setItems]=useState<Row[]|null>(null),[error,setError]=useState(''),[success,setSuccess]=useState(''),[query,setQuery]=useState(filter.get('q')||''),[chosen,setChosen]=useState(''),[editing,setEditing]=useState<Row|null>(null),[options,setOptions]=useState<Record<string,Option[]>>({});
 const {data:meta,error:metaError,retry:retryMeta}=useLoad<{fields:Field[]}>('/recursos/inventario/meta'),panel=useRef<HTMLElement>(null);
 const load=async()=>{try{const list=await allSupplies();setItems(list);return list;}catch(e){setError((e as Error).message);return null;}};
 useEffect(()=>{load();},[]);
 useEffect(()=>{if(meta)Promise.all(meta.fields.filter(f=>f.ref).map(async f=>[f.name,await api<Option[]>('/opciones/'+f.ref!.module)] as const)).then(p=>setOptions(Object.fromEntries(p))).catch(e=>setError(e.message));},[meta]);
 const rank=(i:Row)=>{const a=avisosInsumo(i as any,localIso());return !a.length?2:a.some(x=>x.grave)?0:1;};
 const all=[...(items||[])].sort((a,b)=>rank(a)-rank(b)||String(a.nombre_insumo).localeCompare(String(b.nombre_insumo),'es'));
 const words=plano(query).split(/\s+/).filter(Boolean),shown=all.filter(i=>{const text=plano(i.nombre_insumo+' '+(i.ubicacion||''));return words.every(w=>text.includes(w));});
 const alerts=all.filter(i=>rank(i)<2).length,item=all.find(i=>String(i.id_insumo)===chosen)||all[0];
 const edit=(row:Row)=>{setSuccess('');setEditing(row);reveal(panel);};
 const pick=(i:Row)=>{setEditing(null);setChosen(String(i.id_insumo));setSuccess('');
  // El formulario se vuelve a montar al cambiar de insumo: se enfoca después.
  setTimeout(()=>{panel.current?.scrollIntoView({block:'center'});panel.current?.querySelector<HTMLInputElement>('[name=cantidad]')?.focus({preventScroll:true});},0);};
 const form=editing&&meta&&<RecordForm inline key={editing.id_insumo||0} mod={mod} fields={meta.fields} initial={editing} options={options} close={()=>setEditing(null)} saved={async()=>{const isNew=!editing.id_insumo;setEditing(null);const list=await load();
   if(isNew&&list?.length){const last=list.reduce((a,b)=>Number(b.id_insumo)>Number(a.id_insumo)?b:a);setQuery('');setChosen(String(last.id_insumo));setSuccess(last.nombre_insumo+' ya está en la lista, con 0. Registra su primera entrada.');}else setSuccess('Cambios guardados.');}}/>;
 return <><Header heading="Inventario" description=""><button className="button" onClick={()=>edit({})}><Plus size={17}/>Añadir insumo</button></Header>
  <Notice error={error||metaError} retry={error?(items?undefined:()=>{setError('');load();if(metaError)retryMeta();}):retryMeta}/>{success&&<div className="success" role="status"><Check size={16}/>{success}</div>}
  {!items?(!error&&<Loading text="Abriendo el inventario"/>):!items.length&&!editing?<Empty>Todavía no hay insumos. Añade el primero y luego registra cuántos entran.</Empty>:<div className="file-grid"><section className="file-main stock-main">
   <div><h2>{alerts===0?'No hace falta comprar nada':alerts===1?'1 insumo necesita atención':alerts+' insumos necesitan atención'}</h2><p className="muted">La línea marca el mínimo que debe quedar.</p></div>
   <label className="search-box"><Search size={18}/><input type="search" aria-label="Buscar insumo" placeholder="Busca por nombre o lugar" value={query} onChange={e=>setQuery(e.target.value)}/></label>
   {!items.length?<Empty>Aquí aparecerá el primero.</Empty>:!shown.length?<Empty>Ningún insumo coincide con «{query}».</Empty>:<table className="plan-table"><thead><tr><th>Insumo</th><th>Quedan</th><th>Nivel</th><th>Estado</th><th>Acción</th></tr></thead><tbody>{shown.map(i=>{const stock=Number(i.stock_actual),min=Number(i.stock_minimo),notes=avisosInsumo(i as any,localIso(),corta);return <tr key={i.id_insumo}>
    <td><strong>{i.nombre_insumo}</strong><small>{capital([i.unidad_medida,i.ubicacion].filter(Boolean).join(', '))}</small></td><td data-label="Quedan"><b className="stock-count">{stock}</b></td>
    <td data-label="Nivel"><div className={'stock-level'+(stock<=min?' low':'')} role="img" aria-label={stock+' de un mínimo de '+min}><i style={{width:Math.min(100,min>0?stock/(min*3)*100:stock>0?100:0)+'%'}}/>{min>0&&<span/>}</div></td>
    <td data-label="Estado"><span className="stock-notes">{notes.length?notes.map(n=><span key={n.texto} className={'badge '+(n.grave?'bad':'')}>{n.texto}</span>):<span className="badge good">Bien</span>}</span></td>
    <td className="stock-actions"><button type="button" className="text-link" aria-label={'Mover '+i.nombre_insumo+': registrar entrada o salida'} onClick={()=>pick(i)}>Mover</button><a className="text-link" aria-label={'Historial de '+i.nombre_insumo} href={'#movimientos-inventario?id_insumo='+i.id_insumo}>Historial</a><button type="button" className="text-link" aria-label={'Editar '+i.nombre_insumo} onClick={()=>edit(i)}>Editar</button></td></tr>;})}</tbody></table>}
  </section><aside className="file-side" ref={panel}>{editing?form:<section className="soft-panel"><h2>Registrar entrada o salida</h2><label>Insumo<select value={item.id_insumo} onChange={e=>setChosen(e.target.value)}>{[...all].sort((a,b)=>String(a.nombre_insumo).localeCompare(String(b.nombre_insumo),'es')).map(i=><option key={i.id_insumo} value={i.id_insumo}>{i.nombre_insumo}</option>)}</select></label>
   <MoveForm key={item.id_insumo} item={item} onSaved={async text=>{setChosen(String(item.id_insumo));setSuccess(text);await load();}}/></section>}</aside></div>}
 </>;
}
function MoveForm({item,onSaved}:{item:Row;onSaved:(text:string)=>Promise<void>}){
 const [type,setType]=useState<'Entrada'|'Salida'>('Entrada'),[amount,setAmount]=useState('1'),[reason,setReason]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const n=Number(amount),stock=Number(item.stock_actual),next=stock+(type==='Entrada'?n:-n),valid=Number.isInteger(n)&&n>0,unit=String(item.unidad_medida||'').toLowerCase();
 async function submit(e:FormEvent){e.preventDefault();if(busy||!valid||next<0)return;setBusy(true);setError('');
  try{await api('/clinica/inventario/'+item.id_insumo+'/movimiento','POST',{tipo_cambio:type,cantidad:n,motivo:reason.trim()});await onSaved(type+' registrada. Quedan '+next+(unit?' '+unit:'')+' de '+item.nombre_insumo+'.');setAmount('1');setReason('');}
  catch(err){setError((err as Error).message);}finally{setBusy(false);}}
 return <form className="stack-form" onSubmit={submit}><div className="segmented" role="group" aria-label="Tipo de movimiento">{(['Entrada','Salida'] as const).map(t=><button type="button" key={t} className={type===t?'active':''} aria-pressed={type===t} onClick={()=>setType(t)}>{t}</button>)}</div>
  <label>Cantidad<input name="cantidad" type="number" inputMode="numeric" min={1} step={1} required value={amount} onChange={e=>setAmount(e.target.value)}/></label>
  <label>Motivo<input value={reason} onChange={e=>setReason(e.target.value)} required maxLength={255} placeholder="Compra, uso, vencido"/></label>
  <p className={'stock-next'+(next<0?' low':'')} role="status">{!valid?'Escribe una cantidad entera, desde 1.':next<0?(stock===0?'No queda ninguno. Registra primero una entrada.':'Solo quedan '+stock+'. Baja la cantidad.'):'Quedarán '+next+(unit?' '+unit:'')+'.'}</p><Notice error={error}/>
  <button className="button primary" disabled={busy||!valid||next<0}>{busy?'Registrando…':'Registrar '+type.toLowerCase()}</button></form>;
}
export function StockMoves({filter}:{filter:URLSearchParams}){
 const id=filter.get('id_insumo')||'',[page,setPage]=useState(1),[items,setItems]=useState<Row[]>([]),[people,setPeople]=useState<Row[]>([]),[error,setError]=useState('');
 const {data,loading,error:loadError,retry}=useLoad<{data:Row[];total:number}>('/recursos/movimientos-inventario?'+new URLSearchParams({page:String(page),...(id?{id_insumo:id}:{})}));
 const load=()=>{allSupplies().then(setItems).catch(e=>setError(e.message));api<{data:Row[]}>('/recursos/usuarios?size=200').then(r=>setPeople(r.data)).catch(()=>{});};
 useEffect(load,[]);
 const item=(v:unknown)=>items.find(i=>String(i.id_insumo)===String(v)),who=(v:unknown)=>{const u=people.find(p=>String(p.id_usuario)===String(v));return u?u.nombre+' '+u.apellido:'—';},pages=Math.max(1,Math.ceil(Number(data?.total||0)/20));
 return <><Header heading="Movimientos" description=""/><Notice error={error||loadError} retry={()=>{if(error){setError('');load();}if(loadError)retry();}}/>
  <label className="stock-filter">Insumo<select value={id} onChange={e=>go('movimientos-inventario'+(e.target.value?'?id_insumo='+e.target.value:''))}><option value="">Todos</option>{[...items].sort((a,b)=>String(a.nombre_insumo).localeCompare(String(b.nombre_insumo),'es')).map(i=><option key={i.id_insumo} value={i.id_insumo}>{i.nombre_insumo}</option>)}</select></label>
  {loading?<Loading text="Buscando los movimientos"/>:loadError&&!data?null:!data?.data.length?<Empty>{id?'Este insumo todavía no tiene entradas ni salidas.':'Todavía no hay entradas ni salidas. Se registran desde «Insumos».'}</Empty>:<><table className="plan-table stock-moves"><thead><tr><th>Insumo</th><th>Cuándo</th><th>Motivo</th><th>Quién</th><th className="num">Cantidad</th></tr></thead><tbody>{data.data.map(m=><tr key={m.id_inventario_mov}>
   <td><strong>{item(m.id_insumo)?.nombre_insumo||'Insumo #'+m.id_insumo}</strong></td><td data-label="Cuándo">{capital(dia(m.fecha_mov))}, {String(m.fecha_mov).slice(11,16)}</td><td data-label="Motivo">{m.motivo}</td><td data-label="Quién">{who(m.id_usuario)}</td><td className="num" data-label="Cantidad"><b className={m.tipo_cambio==='Entrada'?'stock-in':''}>{m.tipo_cambio==='Entrada'?'Entraron ':'Salieron '}{m.cantidad}</b></td></tr>)}</tbody></table>
   {pages>1&&<div className="pagination"><span>Página {page} de {pages}</span><button className="icon-btn" disabled={page===1} onClick={()=>setPage(p=>p-1)} aria-label="Página anterior"><ChevronLeft size={18}/></button><button className="icon-btn" disabled={page>=pages} onClick={()=>setPage(p=>p+1)} aria-label="Página siguiente"><ChevronRight size={18}/></button></div>}</>}</>;
}
type Supplier={mod:Module;row:Row;name:string;contact:string};
/** Distribuidores y laboratorios en una sola lista: para quien compra, los dos son proveedores. */
export function Suppliers({modules}:{modules:Module[]}){
 const [list,setList]=useState<Supplier[]|null>(null),[editing,setEditing]=useState<{mod:Module;row:Row}|null>(null),[fields,setFields]=useState<Record<string,Field[]>>({}),[error,setError]=useState(''),[success,setSuccess]=useState(''),panel=useRef<HTMLElement>(null);
 const shops=modules.find(m=>m.key==='distribuidores')!,labs=modules.find(m=>m.key==='laboratorios')!;
 const load=async()=>{try{const [a,b,...meta]=await Promise.all([allRows('distribuidores'),allRows('laboratorios'),...[shops,labs].map(m=>api<{fields:Field[]}>('/recursos/'+m.key+'/meta'))]);setFields({distribuidores:meta[0].fields,laboratorios:meta[1].fields});
  setList([...a.map(row=>({mod:shops,row,name:row.nombre_empresa,contact:row.vendedor_contacto})),...b.map(row=>({mod:labs,row,name:row.nombre,contact:row.contacto}))].sort((x,y)=>Number(x.row.estado==='Inactivo')-Number(y.row.estado==='Inactivo')||x.name.localeCompare(y.name,'es')));}catch(e){setError((e as Error).message);}};
 useEffect(()=>{load();},[]);
 const edit=(mod:Module,row:Row)=>{setSuccess('');setError('');setEditing({mod,row});reveal(panel);};
 const toggle=async(s:Supplier)=>{const off=s.row.estado==='Inactivo';setError('');setSuccess('');try{await api('/recursos/'+s.mod.key+'/'+s.row[s.mod.pk],'PUT',{estado:off?'Activo':'Inactivo'});await load();setSuccess(s.name+(off?' vuelve a estar activo.':' quedó inactivo.'));}catch(e){setError((e as Error).message);}};
 return <><Header heading="Proveedores" description=""><button type="button" className="button" disabled={!list} onClick={()=>edit(shops,{})}><Plus size={17}/>Añadir proveedor</button></Header><Notice error={error} retry={list?undefined:()=>{setError('');load();}}/>{success&&<div className="success" role="status"><Check size={16}/>{success}</div>}
  {!list?!error&&<Loading text="Buscando a los proveedores"/>:<div className={editing?'file-grid':''}><div className="file-main">{!list.length?<Empty>Todavía no hay proveedores. Añade a quien te vende los insumos y a tus laboratorios.</Empty>:<table className="plan-table settings-table"><thead><tr><th>Proveedor</th><th>Qué hace</th><th>Contacto</th><th>Teléfono</th><th>Estado</th><th>Acciones</th></tr></thead><tbody>{list.map(s=>{const off=s.row.estado==='Inactivo';return <tr key={s.mod.key+s.row[s.mod.pk]}><td><strong>{s.name}</strong>{(s.row.ruc||s.row.correo)&&<small>{s.row.ruc?'RUC '+s.row.ruc:s.row.correo}</small>}</td><td data-label="Qué hace">{s.mod===labs?'Laboratorio':'Vende insumos'}</td><td data-label="Contacto">{s.contact||<span className="muted">Sin contacto</span>}</td><td data-label="Teléfono"><a href={'tel:'+s.row.telefono}>{s.row.telefono}</a></td><td data-label="Estado"><Badge value={s.row.estado}/></td>
   <td className="stock-actions"><button type="button" className="text-link" aria-label={'Editar '+s.name} onClick={()=>edit(s.mod,s.row)}>Editar</button><button type="button" className="text-link" aria-label={(off?'Activar ':'Desactivar ')+s.name} onClick={()=>toggle(s)}>{off?'Activar':'Desactivar'}</button></td></tr>;})}</tbody></table>}</div>
   {editing&&<aside className="file-side" ref={panel}><RecordForm inline key={editing.mod.key+(editing.row[editing.mod.pk]||0)} mod={editing.mod} fields={fields[editing.mod.key]} initial={editing.row} options={{}} close={()=>setEditing(null)} saved={async()=>{setEditing(null);await load();setSuccess('Proveedor guardado.');}}>{!editing.row[editing.mod.pk]&&<div className="segmented" role="group" aria-label="Tipo de proveedor">{([[shops,'Vende insumos'],[labs,'Laboratorio']] as const).map(([m,t])=><button type="button" key={m.key} className={editing.mod===m?'active':''} aria-pressed={editing.mod===m} onClick={()=>setEditing({mod:m,row:{}})}>{t}</button>)}</div>}</RecordForm></aside>}</div>}</>;
}
