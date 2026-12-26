import {useEffect,useState,type KeyboardEvent,type ReactNode} from 'react';
import {Download} from 'lucide-react';
import {SalesImport} from './SalesImport';
import {PAYMENT_METHODS} from '../shared/payment-methods';
import {porPeriodo} from '../shared/periods';
import type {Row} from '../shared/modules';
import {type Option,money,date,useLoad,Notice,Empty,Loading,Header,Badge,localIso} from './ui';
// Reportes con filtros, Excel y PDF generado en el servidor (RF-52 a RF-57).
const KINDS:[string,string][]=[['ingresos','Ingresos y egresos'],['citas','Citas'],['pacientes','Pacientes nuevos'],['planes','Planes de tratamiento'],['tratamientos','Tratamientos más solicitados'],['inventario','Inventario'],['doctores','Rendimiento por doctor']];
const FILTERS:Record<string,[string,string,readonly string[]]>={pacientes:['sexo','Sexo',['Masculino','Femenino','Otro']],citas:['estado','Estado',['Pendiente','Confirmada','Atendida','Cancelada','Reprogramada','No asistió']],ingresos:['metodo_pago','Medio de pago',PAYMENT_METHODS],planes:['estado','Estado',['Propuesto','En progreso','Finalizado','Abandonado']]};
type Column=[string,(r:Row)=>ReactNode,'num'?];
const at=(k:string)=>(r:Row)=>r[k]===null||r[k]===undefined||r[k]===''?'—':String(r[k]),soles=(k:string)=>(r:Row)=>money(r[k]);
// La primera columna es el nombre de la fila; en teléfono las demás bajan a dos columnas.
const COLUMNS:Record<string,Column[]>={
 ingresos:[['Concepto',at('descripcion')],['Cuándo',r=>date(r.fecha_movimiento)+' '+String(r.fecha_movimiento).slice(11,16)],['Tipo',at('tipo_movimiento')],['Medio de pago',at('metodo_pago')],['Monto',r=>(r.tipo_movimiento==='Egreso'?'− ':'')+money(r.monto),'num']],
 citas:[['Paciente',at('paciente')],['Cuándo',r=>date(r.fecha)+' '+String(r.hora).slice(0,5)],['Doctor',at('doctor')],['Motivo',at('motivo')],['Estado',r=><Badge value={r.estado}/>]],
 pacientes:[['Paciente',r=>r.nombre+' '+r.apellido],['DNI',at('dni')],['Teléfono',at('telefono')],['Sexo',at('sexo')],['Registrado',r=>date(r.fecha_registro)]],
 planes:[['Paciente',at('paciente')],['Creado',r=>date(r.fecha_creacion)],['Estado',r=><Badge value={r.estado_plan}/>],['Pago',at('estado_pago')],['Costo',soles('costo_total'),'num'],['Pagado',soles('monto_pagado'),'num']],
 tratamientos:[['Tratamiento',at('nombre_tratamiento')],['Veces',at('procedimientos'),'num'],['Importe',soles('importe'),'num']],
 inventario:[['Insumo',at('nombre_insumo')],['Unidad',at('unidad_medida')],['Lugar',at('ubicacion')],['Vence',r=>date(r.fecha_vencimiento_proxima)],['Quedan',at('stock_actual'),'num'],['Mínimo',at('stock_minimo'),'num']],
 doctores:[['Doctor',at('doctor')],['Citas',at('citas'),'num'],['Atendidas',at('atendidas'),'num'],['Canceladas o ausentes',at('canceladas_o_ausentes'),'num'],['Pacientes',at('pacientes'),'num'],['Ingresos',soles('ingresos'),'num']]
};
const add=(rows:Row[],k:string)=>rows.reduce((s,r)=>s+Math.round(Number(r[k]||0)*100),0)/100;
const cobrado=(rows:Row[])=>add(rows.filter(r=>r.tipo_movimiento==='Ingreso'),'monto'),gastado=(rows:Row[])=>add(rows.filter(r=>r.tipo_movimiento==='Egreso'),'monto');
const con=(rows:Row[],estado:string)=>rows.filter(r=>r.estado===estado).length;
const signed=(n:number)=>n<0?'− '+money(-n):money(n);
function totals(kind:string,rows:Row[]):[string,ReactNode][]{
 if(kind==='ingresos')return [['Cobrado',money(cobrado(rows))],['Gastado',money(gastado(rows))],['Resultado',signed(cobrado(rows)-gastado(rows))]];
 if(kind==='citas')return [['Citas',rows.length],['Atendidas',con(rows,'Atendida')],['Canceladas',con(rows,'Cancelada')],['No asistieron',con(rows,'No asistió')]];
 if(kind==='planes')return [['Planes',rows.length],['Costo, sin descuentos',money(add(rows,'costo_total'))],['Pagado',money(add(rows,'monto_pagado'))]];
 if(kind==='tratamientos')return [['Procedimientos',add(rows,'procedimientos')],['Importe',money(add(rows,'importe'))]];
 if(kind==='doctores')return [['Citas',add(rows,'citas')],['Atendidas',add(rows,'atendidas')],['Ingresos',money(add(rows,'ingresos'))]];
 if(kind==='inventario')return [['Insumos',rows.length],['En el mínimo o menos',rows.filter(r=>Number(r.stock_actual)<=Number(r.stock_minimo)).length]];
 return [['Pacientes nuevos',rows.length]];
}
const nombre=(clave:string)=>clave.length===7?new Date(clave+'-15T12:00:00').toLocaleDateString('es-PE',{month:'short',year:'numeric'}).replace('.',''):new Date(clave+'T12:00:00').toLocaleDateString('es-PE',{day:'numeric',month:'short'}).replace('.','');

export function Reports({rol}:{rol:string}){
 const admin=rol==='Administrador',kinds=KINDS.filter(([k])=>admin||(rol==='Recepcionista'?['pacientes','citas','tratamientos']:['citas','tratamientos']).includes(k));
 const [kind,setKind]=useState(kinds[0][0]),[start,setStart]=useState(localIso().slice(0,7)+'-01'),[end,setEnd]=useState(localIso()),[filter,setFilter]=useState(''),[doctor,setDoctor]=useState(''),[importing,setImporting]=useState(false),[version,setVersion]=useState(0);
 const withDoctor=(kind==='citas'&&rol!=='Doctor externo')||kind==='doctores',options=FILTERS[kind],valid=kind==='inventario'||Boolean(start&&end&&start<=end);
 const {data:doctors}=useLoad<Option[]>(withDoctor?'/opciones/usuarios':'');
 const query=new URLSearchParams({inicio:start,fin:end,...(filter&&options?{[options[0]]:filter}:{}),...(withDoctor&&doctor?{doctor}:{})}),url='/reportes/'+kind+'?'+query;
 // La respuesta se guarda con su dirección: al cambiar de reporte no se pintan filas de otro.
 const {data:raw,error,loading,retry}=useLoad<Row[]>(valid?url:'',[version]);
 const rows=!loading&&valid&&raw?raw:null,byDate=kind==='ingresos'||kind==='citas';
 const download=(format:string)=>valid?<a className="button" href={'/api'+url+'&format='+format}><Download size={16}/>{format==='pdf'?'Descargar PDF':'Descargar Excel'}</a>:null;
 return <><Header heading="Reportes" description="">{download('xlsx')}{download('pdf')}</Header>
  <div className="report-filters"><label className="wide">Reporte<select value={kind} onChange={e=>{setKind(e.target.value);setFilter('');setDoctor('');setImporting(false);}}>{kinds.map(([k,t])=><option key={k} value={k}>{t}</option>)}</select></label>
   {kind!=='inventario'&&<><label>Desde<input type="date" value={start} max={end||undefined} onChange={e=>setStart(e.target.value)}/></label><label>Hasta<input type="date" value={end} min={start||undefined} onChange={e=>setEnd(e.target.value)}/></label></>}
   {options&&<label>{options[1]}<select value={filter} onChange={e=>setFilter(e.target.value)}><option value="">Todos</option>{options[2].map(v=><option key={v}>{v}</option>)}</select></label>}
   {withDoctor&&<label>Doctor<select value={doctor} onChange={e=>setDoctor(e.target.value)}><option value="">Todos</option>{doctors?.map(d=><option key={d.id} value={d.id}>{d.label}</option>)}</select></label>}</div>
  <Notice error={valid?error:'Elige las dos fechas; «Desde» no puede ser después de «Hasta».'} retry={retry}/>
  {loading&&valid&&<Loading text="Preparando el reporte" shape="chart"/>}
  {rows&&<div className="file-grid report-grid"><div className="file-main">{!rows.length?<Empty>{kind==='inventario'?'Todavía no hay insumos.':'No hay datos en estas fechas. Prueba con un rango más amplio'+(filter||doctor?' o quita los filtros.':'.')}</Empty>:byDate?<ByDate key={url} kind={kind} rows={rows} start={start} end={end}/>:<section><h2>{kinds.find(([k])=>k===kind)?.[1]}</h2><Table key={url} columns={COLUMNS[kind]} rows={rows}/></section>}</div>
   <aside className="file-side">{rows.length>0&&<section className="soft-panel report-totals"><h2>{kind==='inventario'?'Ahora mismo':'En estas fechas'}</h2><dl className="cash-lines">{totals(kind,rows).map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl></section>}
    {kind==='ingresos'&&admin&&<><section className="soft-panel"><h2>Informe de ventas diario</h2><p>Un Excel con los cobros de cada día, los subtotales por medio de pago y los egresos.</p><a className="button" href={'/api/reportes/ventas-diarias.xlsx?'+new URLSearchParams({desde:start,hasta:end})} download><Download size={16}/>Descargar informe</a></section>
     <section className="soft-panel"><h2>¿Tienes ventas en un Excel?</h2><p>Súbelo y revisa qué se importará antes de guardar.</p><button type="button" className="button" aria-expanded={importing} onClick={()=>setImporting(v=>!v)}>{importing?'Cerrar la importación':'Importar ventas'}</button></section></>}</aside></div>}
  {importing&&<ImportSection onImported={()=>setVersion(v=>v+1)}/>}
 </>;
}
function ImportSection({onImported}:{onImported:()=>void}){
 useEffect(()=>{document.querySelector('.report-import')?.scrollIntoView({block:'start'});},[]);
 return <div className="report-import"><SalesImport onImported={onImported}/></div>;
}
function ByDate({kind,rows,start,end}:{kind:string;rows:Row[];start:string;end:string}){
 const cash=kind==='ingresos',{unidad,grupos}=porPeriodo(rows,r=>String(cash?r.fecha_movimiento:r.fecha),start,end),value=(g:Row[])=>cash?cobrado(g):g.length;
 const last=grupos.reduce((k,g,i)=>g.filas.length?i:k,0),[picked,setPicked]=useState(last),max=Math.max(...grupos.map(g=>value(g.filas)),0),step=Math.ceil(grupos.length/8);
 const say=(g:{clave:string;filas:Row[]})=>nombre(g.clave)+': '+(cash?money(value(g.filas)):g.filas.length+(g.filas.length===1?' cita':' citas'));
 const move=(e:KeyboardEvent<HTMLDivElement>)=>{const next=e.key==='ArrowRight'?picked+1:e.key==='ArrowLeft'?picked-1:e.key==='Home'?0:e.key==='End'?grupos.length-1:-1;if(next<0||next>=grupos.length)return;e.preventDefault();setPicked(next);(e.currentTarget.children[next] as HTMLElement).focus();};
 const columns:Column[]=cash?[[unidad==='mes'?'Mes':'Día',g=>nombre(g.clave)],['Cobrado',g=>money(cobrado(g.filas)),'num'],['Gastado',g=>money(gastado(g.filas)),'num'],['Resultado',g=>signed(cobrado(g.filas)-gastado(g.filas)),'num']]
  :[[unidad==='mes'?'Mes':'Día',g=>nombre(g.clave)],['Citas',g=>g.filas.length,'num'],['Atendidas',g=>con(g.filas,'Atendida'),'num'],['Canceladas',g=>con(g.filas,'Cancelada'),'num'],['No asistieron',g=>con(g.filas,'No asistió'),'num']];
 return <><section className="report-chart"><h2 className="chart-title">{cash?'Cobrado por '+unidad+', en soles':'Citas por '+unidad}</h2><p className="chart-value" aria-live="polite">{say(grupos[picked])}</p>
   <div className={'bars'+(grupos.length>20?' dense':'')} role="group" aria-label={(cash?'Cobrado':'Citas')+' por '+unidad} onKeyDown={move}>{grupos.map((g,i)=><button type="button" key={g.clave} tabIndex={i===picked?0:-1} aria-label={say(g)} aria-pressed={i===picked} onClick={()=>setPicked(i)} onMouseEnter={()=>setPicked(i)} onFocus={()=>setPicked(i)}><span style={{height:max?value(g.filas)/max*100+'%':0}}/></button>)}</div>
   <div className={'bar-days'+(grupos.length>20?' dense':'')} aria-hidden="true">{grupos.map((g,i)=><span key={g.clave}>{(grupos.length-1-i)%step===0?<i>{nombre(g.clave)}</i>:null}</span>)}</div></section>
  <section><h2>Detalle por {unidad}</h2><Table columns={columns} rows={grupos.filter(g=>g.filas.length) as unknown as Row[]}/></section>
  <details className="pay-more"><summary>{cash?'Ver cada movimiento':'Ver cada cita'} ({rows.length})</summary><Table columns={COLUMNS[kind]} rows={rows}/></details></>;
}
function Table({columns,rows}:{columns:Column[];rows:Row[]}){
 const [all,setAll]=useState(false),shown=all?rows:rows.slice(0,100);
 return <><table className="plan-table report-table"><thead><tr>{columns.map(([name,,num])=><th key={name} className={num}>{name}</th>)}</tr></thead><tbody>{shown.map((r,i)=><tr key={i}>{columns.map(([name,cell,num],k)=><td key={name} className={num} data-label={k?name:undefined}>{k?cell(r):<strong>{cell(r)}</strong>}</td>)}</tr>)}</tbody></table>
  {rows.length>shown.length&&<button type="button" className="button report-all" onClick={()=>setAll(true)}>Ver los {rows.length}</button>}</>;
}
