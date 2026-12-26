import {BrandMark} from './BrandMark';
import {CurvedPhoto} from './CurvedPhoto';
// La curva de la pared del consultorio: recorrida por la luz mientras carga, cortada cuando algo falló.
const wall='M26,2 C2,22 34,42 18,66 C9,82 14,92 26,98';
export function Wall({broken=false}:{broken?:boolean}){return <svg className={broken?'wall broken':'wall'} viewBox="0 0 36 100" aria-hidden="true"><path d={wall}/>{!broken&&<path className="wall-light" d={wall} pathLength={1}/>}</svg>;}
const Sk=({w='100%',h,r}:{w?:number|string;h:number;r?:number})=><i className="sk" style={{width:w,height:h,borderRadius:r}}/>;
const times=(n:number,make:(i:number)=>React.ReactNode)=>Array.from({length:n},(_,i)=>make(i));
const rows=(n:number)=><div>{times(n,i=><div key={i} className="sk-row"><Sk w={48} h={16}/><span><Sk w="44%" h={16}/><Sk w="62%" h={12}/></span><Sk w={96} h={26}/></div>)}</div>;
const columns=<div className="sk-columns">{[[48,96,48,96],[96,48,48]].map((c,i)=><div key={i}>{c.map((h,k)=><Sk key={k} h={h}/>)}</div>)}</div>;
/** Silueta de lo que va a aparecer, para que la pantalla no salte al llegar los datos. */
const shapes={
 line:null,
 list:rows(6),
 block:<Sk h={340} r={16}/>,
 home:<><Sk h={300} r={18}/><div className="file-grid">{rows(5)}<div className="sk-stack">{times(3,i=><Sk key={i} h={36}/>)}<Sk h={150} r={14}/></div></div></>,
 columns,
 agenda:<><div className="sk-strip">{times(7,i=><Sk key={i} h={84} r={12}/>)}</div>{columns}</>,
 file:<><Sk w="min(280px,80%)" h={40}/><Sk h={50} r={12}/><div className="file-grid"><div className="sk-stack"><div className="sk-teeth">{times(32,i=><Sk key={i} h={40} r={5}/>)}</div>{times(3,i=><Sk key={i} h={44}/>)}</div><Sk h={340} r={16}/></div></>,
 chart:<div className="file-grid"><div className="sk-bars">{[35,50,72,48,90,100,64,38,56,80,60,45].map((h,i)=><i key={i} className="sk" style={{height:h+'%'}}/>)}</div><Sk h={220} r={16}/></div>,
 form:<div className="file-grid"><div className="sk-form">{times(8,i=><div key={i} className="sk-stack"><Sk w="40%" h={14}/><Sk h={46}/></div>)}</div><Sk h={260} r={16}/></div>
};
export type Shape=keyof typeof shapes;
export function Loading({text='Cargando',shape='list'}:{text?:string;shape?:Shape}){return <div className="loading"><p role="status"><Wall/>{text}</p>{shapes[shape]&&<div className="sk-shape" aria-hidden="true">{shapes[shape]}</div>}</div>;}
// Mientras se descarga la pantalla: silueta según la ruta.
const routeShape:Record<string,[string,Shape]>={agenda:['Abriendo la agenda','agenda'],historial:['Abriendo la ficha','file'],caja:['Abriendo la caja','block'],reportes:['Preparando el reporte','chart'],configuracion:['Abriendo los datos de la clínica','form'],inventario:['Abriendo el inventario','list'],invitados:['Buscando a los invitados','list'],opiniones:['Contando las respuestas','list']};
export function RouteLoading({route}:{route:string}){const [text,shape]=routeShape[route]||['Cargando','list'];return <Loading text={text} shape={shape}/>;}
/** Lo primero que se ve. A quien ya usa el sistema en este equipo le abre el consultorio; a los demás, solo la marca. */
export function Splash({staff}:{staff:boolean}){return staff?<div className="splash"><div className="splash-text"><BrandMark size={104} tone="light"/><h1 role="status">Preparando tu día</h1><p>Traemos la agenda y los pendientes de hoy.</p></div><CurvedPhoto id="curva-carga" position="50% 60%" priority/></div>
 :<div className="boot"><img src="/images/icono.png" alt="" width={72} height={72}/><p role="status">Abriendo Dentino</p></div>;}
