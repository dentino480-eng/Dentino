import {useEffect,useState,type MouseEvent,type ReactNode} from 'react';
import {BrandLogo} from './BrandMark';
import {CurvedPhoto} from './CurvedPhoto';
import {Snow,useSeason} from './Season';
import {ArrowUpRight,HeartPulse,Sparkles,ShieldCheck,Phone,MessageCircle,MapPin,Clock,Mail,CalendarCheck,Stethoscope,Smile,Baby,Syringe,Gem,Crown,ArrowRight} from 'lucide-react';
import {api} from './api';
import {ContactForm} from './PublicContact';
import './public.css';
type Row=Record<string,any>;
const serviceIcons=[HeartPulse,Sparkles,ShieldCheck];
// Ícono según el servicio (por palabras clave del título); si no coincide, se alterna entre los genéricos.
const iconFor=(text:string,i:number)=>{const t=text.toLowerCase();return /ortodon|bracket/.test(t)?Smile:/niñ|pediatr|infantil/.test(t)?Baby:/endodon|nervio|conducto/.test(t)?Syringe:/blanque|limpieza|profilax/.test(t)?Sparkles:/carilla|diseño|estétic/.test(t)?Gem:/prótesis|protesis|corona|implante/.test(t)?Crown:/cirug|extracc/.test(t)?ShieldCheck:serviceIcons[i%serviceIcons.length];};
type Treatment={categoria:string;ejemplos:string[]};
// «Cómo llegar»: Google no reconoce direcciones del tipo «Mz. P Lt. 2», así que buscar el texto lleva a cualquier lado.
// Se usa el mismo destino que el mapa configurado: la ficha del negocio (…!1s0x…:0x<cid> en un «Insertar un mapa»),
// lo que se busca en un mapa maps.google.com/maps?q=… (nombre del negocio o coordenadas) o las coordenadas del mapa.
// Sin mapa, se busca la dirección.
export function routeUrl(map:string,address:string){
 const dir=(destination:string)=>'https://www.google.com/maps/dir/?api=1&destination='+encodeURIComponent(destination);
 const place=/!1s0x[0-9a-f]+(?::|%3A)0x([0-9a-f]+)/i.exec(map);
 if(place)return 'https://www.google.com/maps?cid='+BigInt('0x'+place[1]).toString();
 const q=/[?&]q=([^&]+)/.exec(map);
 if(q){try{const text=decodeURIComponent(q[1].replace(/\+/g,' ')).trim();if(text)return dir(text);}catch{}}
 const lng=/!2d(-?\d+(?:\.\d+)?)/.exec(map),lat=/!3d(-?\d+(?:\.\d+)?)/.exec(map);
 if(lat&&lng)return dir(lat[1]+','+lng[1]);
 return address?'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(address):'';
}
const gallery=['clinica-1.jpg','clinica-2.jpg','clinica-3.jpg','clinica-4.jpg','clinica-5.jpg','clinica-6.jpg','clinica-7.jpg','clinica-8.jpg'];
// Cada foto tiene una versión ligera de 640 px en /images/sm/: el navegador elige según el tamaño en pantalla.
const photo=(img:string)=>({src:'/images/sm/'+img,srcSet:'/images/sm/'+img+' 640w, /images/'+img+' 1200w'});
// Desplaza a una sección sin cambiar el hash de la dirección (el hash se usa como ruta de la aplicación).
const jump=(id:string)=>(e:MouseEvent)=>{e.preventDefault();document.getElementById(id)?.scrollIntoView({behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'start'});};
function Fact({icon,label,href,external,children}:{icon:ReactNode;label:string;href?:string;external?:boolean;children:ReactNode}){
 const body=<><span className="pub-fact-icon" aria-hidden="true">{icon}</span><span><b>{label}</b>{children}</span></>;
 return href?<a className="pub-fact" href={href} {...(external?{target:'_blank',rel:'noopener noreferrer'}:{})}>{body}</a>:<div className="pub-fact">{body}</div>;
}
// Página pública. Todo lo que se muestra sale de la base (Configuración de la clínica, contenido público, promociones y catálogo);
// lo que no está configurado simplemente no aparece: no se inventan datos de contacto, profesionales ni precios.
export function PublicPage({onLogin,error}:{onLogin:()=>void;error:string}){
 const season=useSeason(),[data,setData]=useState<Row|null>(null),[loadError,setLoadError]=useState('');
 useEffect(()=>{let active=true;api<Row>('/publico').then(r=>{if(active)setData(r);}).catch(e=>{if(active)setLoadError(e.message);});return()=>{active=false;};},[]);
 const sections:Row[]=data?.sections||[],promotions:Row[]=data?.promotions||[],treatments:Treatment[]=Array.isArray(data?.treatments)?data!.treatments.filter((t:any)=>t&&typeof t.categoria==='string'):[],c:Record<string,string>=data?.contact||{};
 const get=(key:string,field='titulo')=>sections.find(s=>s.seccion_key===key)?.[field]||'';
 const name=c.razon_social||'Dentino',phone=c.telefono||get('contacto_telefono'),address=c.direccion||get('contacto_direccion'),email=c.correo||get('contacto_email'),hours=c.horario||get('contacto_horario'),whatsapp=c.whatsapp||'';
 const tel=phone?'tel:'+phone.replace(/[^\d+]/g,''):'',wa=whatsapp?'https://wa.me/'+whatsapp:'',route=routeUrl(String(data?.map||''),address);
 // En computadora un enlace tel: solo abre el diálogo «Elegir una aplicación» de Windows: el número se muestra como texto
 // y solo se puede tocar para llamar en pantallas táctiles (teléfonos y tabletas).
 const callHref=tel&&typeof window!=='undefined'&&window.matchMedia('(pointer: coarse)').matches?tel:'';
 const services=[1,2,3,4,5,6].filter(n=>get('servicio_'+n+'_titulo'));
 // Opciones de «Servicio de interés»: los servicios destacados (o, si no hay, las categorías de tratamientos destacadas).
 // «Consultar» en un tratamiento agrega esa opción al formulario solo cuando se usa.
 const interests=services.length?services.map(n=>get('servicio_'+n+'_titulo')):treatments.map(t=>t.categoria);
 const [interest,setInterest]=useState<{value:string;at:number}>({value:'',at:0});
 // «Consultar» en una tarjeta: elige ese servicio en el formulario y baja hasta él.
 const consult=(value:string)=>(e:MouseEvent)=>{setInterest({value,at:Date.now()});jump('contacto')(e);};
 const hasMap=Boolean(data?.map);
 // El horario viene en una sola línea: se parte por oraciones y «p. m.» no se corta entre renglones.
 const schedule=hours.replace(/(\d) ?([ap])\. ?m\./g,'$1\u00a0$2.\u00a0m.').split(/(?<=\.) +(?=[A-ZÁÉÍÓÚ])/);
 const steps:[string,string][]=[['Escríbenos','Completa el formulario'+(tel||wa?', llámanos o escríbenos por WhatsApp.':'; solo toma un minuto.')],['Coordinamos contigo','Te contactamos para acordar el día y la hora de tu cita.'],['Te atendemos','Llegas a tu cita y empezamos a cuidar tu sonrisa.']];
 const [banner,...otherPromos]=promotions;
 useEffect(()=>{document.title=name+' · Clínica odontológica';},[name]);
 return <div className="pub">
  <a className="pub-skip" href="#contenido" onClick={jump('contenido')}>Saltar al contenido</a>
  <header className="pub-nav">
   <div className="pub-wrap pub-nav-in">
    <a className="pub-brand" href="#inicio" aria-label="Dental Dentino, inicio">
     <BrandLogo festive/>
    </a>
    <nav className="pub-links" aria-label="Secciones de la página">
     {services.length>0&&<a href="#servicios" onClick={jump('servicios')}>Servicios</a>}
     {treatments.length>0&&<a href="#tratamientos" onClick={jump('tratamientos')}>Tratamientos</a>}
     <a href="#galeria" onClick={jump('galeria')}>La clínica</a>
     {promotions.length>0&&<a href="#promociones" onClick={jump('promociones')}>Promociones</a>}
     <a href="#contacto" onClick={jump('contacto')}>Contacto</a>
    </nav>
    <div className="pub-nav-actions">
     <button type="button" className="pub-login" onClick={onLogin}>Acceso al equipo<ArrowUpRight size={15} aria-hidden="true"/></button>
     <a className="pub-btn pub-btn-primary pub-btn-sm" href="#contacto" onClick={jump('contacto')}>Pedir cita</a>
    </div>
   </div>
  </header>
  {(error||loadError)&&<div className="pub-wrap"><div className="notice" role="alert">{error||loadError}</div></div>}

  <main id="contenido">
   <section className="pub-hero" id="inicio"><Snow/>
    <div className="pub-hero-copy">
     <h1>{get('hero_titulo')||'Tu sonrisa en manos de expertos'}</h1>
     <p className="pub-lead">{get('hero_titulo','contenido')||'Te explicamos cada paso y acordamos contigo el plan antes de empezar. Sin prisas y sin sorpresas.'}</p>
     <div className="pub-cta">
      <a className="pub-btn pub-btn-primary" href="#contacto" onClick={jump('contacto')}>Pedir cita</a>
      {wa&&<a className="pub-btn pub-btn-ghost" href={wa} target="_blank" rel="noopener noreferrer"><MessageCircle size={16} aria-hidden="true"/>WhatsApp</a>}
      {tel&&!wa&&<a className="pub-btn pub-btn-ghost" href={tel}><Phone size={16} aria-hidden="true"/>Llamar</a>}
      {!tel&&!wa&&services.length>0&&<a className="pub-btn pub-btn-ghost" href="#servicios" onClick={jump('servicios')}>Ver servicios</a>}
     </div>
     {season==='navidad'&&<p className="season-wish">Felices fiestas de parte de todo el equipo.</p>}
    </div>
    <CurvedPhoto id="curva-portada" position="50% 62%" alt="Consultorio de la clínica con paneles de madera y luz cálida" priority/>
   </section>

   {services.length>0&&<section className="pub-wrap pub-section" id="servicios" aria-labelledby="pub-servicios">
    <div className="pub-section-head"><h2 id="pub-servicios">Lo que hacemos por tu sonrisa</h2><p>Antes de empezar te explicamos el diagnóstico, las opciones y el costo de cada etapa. Tú decides con toda la información.</p></div>
    <div className="pub-services">
     {services.map((n,i)=>{const title=get('servicio_'+n+'_titulo'),text=get('servicio_'+n+'_titulo','contenido');const Icon=iconFor(title,i);return <article className="pub-service" key={n}>
      <span className="pub-service-icon" aria-hidden="true"><Icon size={22}/></span>
      <h3>{title}</h3>{text&&<p>{text}</p>}
      <a className="pub-service-link" href="#contacto" onClick={consult(title)} aria-label={'Consultar por '+title}>Consultar<ArrowRight size={15} aria-hidden="true"/></a>
     </article>;})}
    </div>
   </section>}

   {treatments.length>0&&<section className="pub-wrap pub-section pub-treatments" id="tratamientos" aria-labelledby="pub-tratamientos">
    <div><h2 id="pub-tratamientos">Tratamientos destacados</h2><p>Algunos de los tratamientos que realizamos. Pregunta por precios y disponibilidad al pedir tu cita: te damos un presupuesto claro antes de empezar.</p><a className="pub-btn pub-btn-ghost" href="#contacto" onClick={jump('contacto')}>Consultar un tratamiento</a></div>
    <div className="pub-treatment-grid">{treatments.map(t=><article key={t.categoria} className="pub-treatment">
     <h3><Stethoscope size={16} aria-hidden="true"/>{t.categoria}</h3>
     {t.ejemplos.length>0&&<ul>{t.ejemplos.map(e=><li key={e}>{e}</li>)}</ul>}
     <a href="#contacto" onClick={consult(t.categoria)} aria-label={'Consultar por '+t.categoria}>Consultar</a>
    </article>)}</div>
   </section>}

   <section className="pub-steps-band" aria-labelledby="pub-pasos">
    <div className="pub-wrap"><h2 id="pub-pasos">Tu cita en tres pasos</h2>
    <ol className="pub-steps">{steps.map(([title,text])=><li key={title}><h3>{title}</h3><p>{text}</p></li>)}</ol></div>
   </section>

   <section className="pub-wrap pub-section" id="galeria" aria-labelledby="pub-galeria">
    <div className="pub-section-head"><h2 id="pub-galeria">Conoce la clínica</h2><p>Un espacio cálido y ordenado, pensado para que estés tranquilo durante tu atención.</p></div>
    <div className="pub-gallery">{gallery.map((img,i)=><img key={img} {...photo(img)} sizes={i===0||i===gallery.length-1?'(max-width: 760px) 78vw, 600px':'(max-width: 760px) 78vw, 300px'} alt={'Instalaciones de la clínica, foto '+(i+1)} loading="lazy"/>)}</div>
   </section>

   {banner?<section className="pub-wrap pub-section" id="promociones" aria-labelledby="pub-promo">
    <div className="pub-band">{banner.badge_texto&&<span className="pub-badge">{banner.badge_texto}</span>}<h2 id="pub-promo">{banner.titulo}</h2>{banner.descripcion&&<p>{banner.descripcion}</p>}<a className="pub-btn pub-btn-primary" href="#contacto" onClick={jump('contacto')}>Pedir cita</a></div>
    {otherPromos.length>0&&<div className="pub-promos">{otherPromos.map((p:Row,i:number)=><article className="pub-promo" key={i}>{p.badge_texto&&<span className="pub-badge pub-badge-soft">{p.badge_texto}</span>}<h3>{p.titulo}</h3><p>{p.descripcion}</p></article>)}</div>}
   </section>:<section className="pub-wrap pub-section">
    <div className="pub-band"><h2>¿Hace tiempo que no vas al dentista? Empecemos con una revisión.</h2><a className="pub-btn pub-btn-primary" href="#contacto" onClick={jump('contacto')}>Pedir cita</a></div>
   </section>}

   <section className="pub-contact-band" id="contacto" aria-labelledby="pub-contacto">
    <div className="pub-wrap">
     <div className="pub-contact">
      <div className="pub-contact-intro">
       {/* El título configurado (p. ej. «Contacto y ubicación») solo se usa si hay ubicación que mostrar. */}
       <h2 id="pub-contacto">{(address||hasMap)&&get('contacto_titulo')||'Solicita tu cita'}</h2>
       <p>Déjanos tus datos y te contactamos para acordar el día y la hora.</p>
       {(wa||phone||email)&&<div className="pub-direct">
        {wa&&<Fact icon={<MessageCircle size={18}/>} label="WhatsApp" href={wa} external>Escríbenos por WhatsApp</Fact>}
        {phone&&<Fact icon={<Phone size={18}/>} label="Teléfono" href={callHref}>{phone}</Fact>}
        {email&&<Fact icon={<Mail size={18}/>} label="Correo" href={'mailto:'+email}>{email}</Fact>}
       </div>}
      </div>
      <div className="pub-form"><ContactForm interests={interests} preset={interest} tel={tel} wa={wa}/></div>
     </div>
     {(address||hours||hasMap)&&<div className={'pub-visit'+(hasMap?'':' pub-visit-solo')}>
      <div className="pub-visit-info">
       <h3>Visítanos</h3>
       {address&&<p className="pub-address">{address}</p>}
       {hours&&<p>{schedule.map((line:string)=><span key={line}>{line}</span>)}</p>}
       {route&&<a className="pub-btn pub-btn-primary" href={route} target="_blank" rel="noopener noreferrer"><MapPin size={17} aria-hidden="true"/>Cómo llegar</a>}
      </div>
      {hasMap&&<iframe title="Ubicación de la clínica" src={data!.map} loading="lazy" referrerPolicy="no-referrer-when-downgrade" allowFullScreen/>}
     </div>}
    </div>
   </section>
  </main>

  <footer className="pub-footer">
   <svg className="pub-footer-curve" viewBox="0 0 1440 120" preserveAspectRatio="none" aria-hidden="true"><path d="M0,70 C260,140 520,-20 860,38 C1110,80 1270,96 1440,34 L1440,121 L0,121 Z"/><path className="pub-footer-light" d="M0,70 C260,140 520,-20 860,38 C1110,80 1270,96 1440,34" vectorEffect="non-scaling-stroke"/></svg>
   <div className="pub-wrap">
    <div className="pub-footer-in">
     <div className="pub-footer-brand"><BrandLogo tone="light" festive/><p>{name}{c.ruc&&<><br/>RUC {c.ruc}</>}</p></div>
     {(address||hours)&&<div><h2>Visítanos</h2>{address&&<p>{address}</p>}{hours&&<p>{schedule.map((line:string)=><span key={line}>{line}</span>)}</p>}{route&&<a href={route} target="_blank" rel="noopener noreferrer">Cómo llegar</a>}</div>}
     <div><h2>Habla con nosotros</h2>{wa&&<a href={wa} target="_blank" rel="noopener noreferrer">Escríbenos por WhatsApp</a>}{phone&&(callHref?<a href={callHref}>{phone}</a>:<p>{phone}</p>)}{email&&<a href={'mailto:'+email}>{email}</a>}<a href="#contacto" onClick={jump('contacto')}>Pedir cita</a></div>
     <nav aria-label="Enlaces del pie"><h2>La clínica</h2>{services.length>0&&<a href="#servicios" onClick={jump('servicios')}>Servicios</a>}{treatments.length>0&&<a href="#tratamientos" onClick={jump('tratamientos')}>Tratamientos</a>}<a href="#galeria" onClick={jump('galeria')}>Fotos de la clínica</a><button type="button" className="pub-link" onClick={onLogin}>Acceso al equipo</button></nav>
    </div>
    <small>© {new Date().getFullYear()} {name}</small>
   </div>
  </footer>
  <div className="pub-actions" role="group" aria-label="Acciones rápidas">{callHref&&<a href={callHref}><Phone size={20} aria-hidden="true"/><span>Llamar</span></a>}{wa&&<a href={wa} target="_blank" rel="noopener noreferrer"><MessageCircle size={20} aria-hidden="true"/><span>WhatsApp</span></a>}{route&&<a href={route} target="_blank" rel="noopener noreferrer"><MapPin size={20} aria-hidden="true"/><span>Cómo llegar</span></a>}<a href="#contacto" onClick={jump('contacto')}><CalendarCheck size={20} aria-hidden="true"/><span>Pedir cita</span></a></div>
 </div>;
}
