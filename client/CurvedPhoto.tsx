import {Snow,useSeason} from './Season';
// Foto del consultorio con la curva y la línea de luz de la pared de la clínica. `id` debe ser único en la página.
const curve='M0.20,0 C-0.02,0.22 0.30,0.42 0.15,0.66 C0.06,0.82 0.10,0.92 0.20,1';
export function CurvedPhoto({id,alt='',position='center',priority=false}:{id:string;alt?:string;position?:string;priority?:boolean}){
 const lights=useSeason()==='navidad';
 return <div className="curved-photo">
  <svg width="0" height="0" aria-hidden="true"><defs><clipPath id={id} clipPathUnits="objectBoundingBox"><path d={curve+' L1,1 L1,0 Z'}/></clipPath></defs></svg>
  <img src="/images/sm/clinica-4.jpg" srcSet="/images/sm/clinica-4.jpg 640w, /images/clinica-4.jpg 1200w" sizes="(max-width: 900px) 100vw, 55vw" alt={alt} style={{clipPath:`url(#${id})`,objectPosition:position}} fetchPriority={priority?'high':undefined}/>
  {lights&&<div style={{clipPath:`url(#${id})`}}><Snow/></div>}
  <svg className={'curved-light'+(lights?' lights':'')} viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden="true"><path d={curve} vectorEffect="non-scaling-stroke"/>{lights&&[0,1,2,3].map(i=><path key={i} className="bulbs" d={curve} vectorEffect="non-scaling-stroke" strokeDasharray="0.1 120" strokeDashoffset={-10-i*30}/>)}</svg>
 </div>;
}
