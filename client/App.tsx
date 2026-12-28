import {Profile} from './Profile';
import {lazy,useEffect,useState,Suspense} from 'react';
import {BrandMark} from './BrandMark';
import {setSeason} from './Season';
import {ShieldCheck,CalendarDays,FileText,LayoutDashboard,LogOut,Menu,Users,Wallet} from 'lucide-react';
import {api} from './api';
import {RouteLoading,Splash} from './Loading';
import type {Module} from '../shared/modules';
import {Dashboard} from './Dashboard';
import {Login} from './Login';
import {revealTab,sectionsFor,tabOf,sectionOf,PatientSearch,GuestCount,patientRoutes} from './Navigation';
import {Resources} from './Resources';
import {type User,go,Notice,Empty,Modal,AdminPinDialog} from './ui';
// Este equipo ya abrió el sistema: decide qué pantalla de carga mostrar y evita enseñar la página pública por un corte de red.
const staffKey='dentino_equipo';
const staffDevice=()=>{try{return localStorage.getItem(staffKey)==='1';}catch{return false;}};
const rememberDevice=(on:boolean)=>{try{if(on)localStorage.setItem(staffKey,'1');else localStorage.removeItem(staffKey);}catch{}};
// Pantallas secundarias y pesadas: se descargan solo cuando se abren.
const ClinicSettings=lazy(()=>import('./ClinicSettings').then(m=>({default:m.ClinicSettings})));
const settings=()=>import('./Settings');
const Team=lazy(()=>settings().then(m=>({default:m.Team}))),Treatments=lazy(()=>settings().then(m=>({default:m.Treatments}))),Promotions=lazy(()=>settings().then(m=>({default:m.Promotions}))),Lists=lazy(()=>settings().then(m=>({default:m.Lists}))),Requests=lazy(()=>settings().then(m=>({default:m.Requests}))),Activity=lazy(()=>settings().then(m=>({default:m.Activity})));
const PublicPage=lazy(()=>import('./PublicPage').then(m=>({default:m.PublicPage})));
const ReceiptPreview=lazy(()=>import('./ReceiptPreview').then(m=>({default:m.ReceiptPreview})));
const UserDetail=lazy(()=>import('./UserDetail').then(m=>({default:m.UserDetail})));
const Agenda=lazy(()=>import('./Agenda').then(m=>({default:m.Agenda})));
const Inventory=lazy(()=>import('./Inventory').then(m=>({default:m.Inventory})));
const Suppliers=lazy(()=>import('./Inventory').then(m=>({default:m.Suppliers})));
const StockMoves=lazy(()=>import('./Inventory').then(m=>({default:m.StockMoves})));
const Reports=lazy(()=>import('./Reports').then(m=>({default:m.Reports})));
const Cash=lazy(()=>import('./Cash').then(m=>({default:m.Cash})));
const StaffPayments=lazy(()=>import('./StaffPayments').then(m=>({default:m.StaffPayments})));
const StaffReceipt=lazy(()=>import('./StaffPayments').then(m=>({default:m.StaffReceipt})));
const guests=()=>import('./Guests');
const NewAppointment=lazy(()=>guests().then(m=>({default:m.NewAppointment}))),Guests=lazy(()=>guests().then(m=>({default:m.Guests}))),RegisterGuest=lazy(()=>guests().then(m=>({default:m.RegisterGuest})));
const Opinions=lazy(()=>import('./Opinions').then(m=>({default:m.Opinions}))),Survey=lazy(()=>import('./Survey').then(m=>({default:m.Survey})));
const patients=()=>import('./Patients');
const NewPatient=lazy(()=>patients().then(m=>({default:m.NewPatient}))),PatientData=lazy(()=>patients().then(m=>({default:m.PatientData}))),FirstVisit=lazy(()=>patients().then(m=>({default:m.FirstVisit}))),Budget=lazy(()=>patients().then(m=>({default:m.Budget})));
const History=lazy(()=>import('./PatientFile').then(m=>({default:m.History})));
// Secciones exclusivas de Administrador (el servidor también las bloquea).
// La Recepcionista también cobra: entra a Caja, a Comprobantes y a Solicitudes (el servidor limita lo demás: anular, borrar, historial y correo).
const cashierRoutes=['caja','comprobante','comprobantes','solicitudes'];
const adminRoutes=['pagos-personal','recibo-personal','caja','comprobante','comprobantes','configuracion','categorias','usuarios','usuario-detalle','inventario','movimientos-inventario','proveedores','tratamientos','especialidades','promociones','solicitudes','auditoria','opiniones'];
function NoAccess(){return <div className="no-access"><ShieldCheck size={36}/><h1>Esta sección no está disponible para tu rol</h1><p>Si necesitas acceder, pide a un administrador que revise tus permisos.</p><a className="button primary" href="#dashboard">Volver al inicio</a></div>;}
export function App(){const [user,setUser]=useState<User|null>(null),[ready,setReady]=useState(false),[startup,setStartup]=useState(''),[route,setRoute]=useState(location.hash.slice(1)||'inicio'),[mobile,setMobile]=useState(false);const [modules,setModules]=useState<Module[]>([]);
 const start=()=>{setReady(false);setStartup('');api('/auth/me').then(r=>{setSeason(r.temporada);setUser(r.user);if(!r.user)rememberDevice(false);}).catch(e=>setStartup(e.message)).finally(()=>setReady(true));};
 useEffect(()=>{if(user)rememberDevice(true);},[user]);
 useEffect(()=>{start();const listener=()=>{setRoute(location.hash.slice(1)||'inicio');setMobile(false);};window.addEventListener('hashchange',listener);return()=>window.removeEventListener('hashchange',listener);},[]);
 useEffect(()=>{if(user&&!user.cambio_clave_pendiente)api<Module[]>('/modulos').then(setModules).catch(e=>setStartup(e.message));},[user]);
 // Abierta como app instalada (el equipo la descargó en su teléfono), sin sesión: va directo al inicio de sesión, no a la página pública.
 const standalone=window.matchMedia('(display-mode: standalone)').matches||(navigator as any).standalone===true,staff=standalone||staffDevice();
 if(!ready)return <Splash staff={staff}/>;
 // La encuesta de la tablet va antes que todo: funciona sin cuenta y no muestra nada del sistema.
 if(route.split('?')[0]==='encuesta')return <Suspense fallback={<Splash staff={false}/>}><Survey clave={new URLSearchParams(route.split('?')[1]).get('clave')||''} user={user} onLogout={async()=>{await api('/auth/logout','POST');await api('/auth/me');rememberDevice(false);setUser(null);}}/></Suspense>;
 if(!user&&startup&&staff)return <main className="page start-error"><Notice error={startup} retry={start}/></main>;
 if(!user)return route==='login'||standalone?<Login onLogin={setUser}/>:<Suspense fallback={<Splash staff={false}/>}><PublicPage onLogin={()=>go('login')} error={startup}/></Suspense>;
 // La página pública también se puede ver con la sesión abierta (Configuración, «Abrir la página»).
 if(route==='pagina')return <Suspense fallback={<Splash staff={false}/>}><PublicPage onLogin={()=>go('inicio')} error=""/></Suspense>;
 if(user.cambio_clave_pendiente)return <main className="page"><Profile user={user} onUpdate={setUser}/></main>;
 const [key,query='']=route.split('?'),filter=new URLSearchParams(query);const mod=modules.find(m=>m.key===key);
 const cashier=user.rol==='Administrador'||user.rol==='Recepcionista',clinical=user.rol!=='Recepcionista',readOnly=user.rol==='Doctor externo';
 const denied=(user.rol!=='Administrador'&&adminRoutes.some(r=>key===r||key.startsWith('categorias-'))&&!(user.rol==='Recepcionista'&&cashierRoutes.includes(key)))||(user.rol==='Recepcionista'&&patientRoutes.includes(key))||(key==='datos-paciente'&&!cashier)||(key==='primera-visita'&&readOnly);
 const sections=sectionsFor(user,modules),current=sectionOf(key,sections),activeTab=tabOf(key,current);
 const quickNav:[string,string,any][]=[['dashboard','Inicio',LayoutDashboard],['agenda','Agenda',CalendarDays],['pacientes','Pacientes',Users],cashier?['caja','Caja',Wallet]:['reportes','Reportes',FileText]];
 const logout=async()=>{await api('/auth/logout','POST');await api('/auth/me');rememberDevice(false);setUser(null);go('inicio');};
 const sectionLinks=(size:number)=>sections.map(s=>{const Icon=s.icon;return <a key={s.key} href={'#'+s.tabs[0][0]} className={current?.key===s.key?'active':''}><Icon size={size}/>{s.text}</a>;});
 return <div className="app-shell"><aside className={mobile?'sidebar open':'sidebar'}><a className="brand" href="#dashboard"><BrandMark size={40} festive/>Dentino</a><nav aria-label="Secciones">{sectionLinks(19)}</nav><div className="profile"><a href="#perfil" title="Ver mi perfil">{user.nombre} {user.apellido}<small>{user.rol}</small></a><button className="icon-btn" aria-label="Cerrar sesión" onClick={logout}><LogOut size={17}/></button></div></aside><main className="main"><div className="topbar"><a className="topbar-brand" href="#dashboard" aria-label="Dentino, ir al inicio"><BrandMark size={36} festive/></a><PatientSearch clinical={clinical}/><a className="topbar-user avatar" href="#perfil" aria-label={'Mi perfil, '+user.nombre+' '+user.apellido}>{user.nombre.slice(0,1)}{user.apellido.slice(0,1)}</a></div><div className="page"><Notice error={startup}/>{current&&current.tabs.length>1&&<nav key={current.tabs.length} className="section-tabs" aria-label={current.text}>{current.tabs.map(([k,text])=><a key={k} href={'#'+k} ref={activeTab===k?revealTab:undefined} className={activeTab===k?'active':''} aria-current={activeTab===k?'page':undefined}>{text}{k==='invitados'&&<GuestCount route={route}/>}</a>)}</nav>}<Suspense fallback={<RouteLoading route={key}/>}>{key==='perfil'||key==='pin'?<Profile focusPin={key==='pin'} user={user} onUpdate={setUser}/>:key==='inicio'||key==='dashboard'?<Dashboard user={user}/>:key==='agenda'?<Agenda canCreate={!readOnly} clinical={clinical} doctorView={user.rol.startsWith('Doctor')} userId={user.id_usuario}/>:denied||(readOnly&&key==='invitados')?<NoAccess/>:key==='citas'&&filter.get('crear')&&!readOnly?<NewAppointment key={route} user={user} filter={filter}/>:key==='invitados'?(filter.get('id')?<RegisterGuest key={route} id={filter.get('id')!} clinical={clinical}/>:<Guests own={user.rol==='Doctor'} clinical={clinical}/>):key==='pacientes'&&filter.get('crear')&&!readOnly?<NewPatient clinical={clinical}/>:key==='datos-paciente'?<PatientData key={route} id={filter.get('id')||''}/>:key==='primera-visita'?<FirstVisit key={route} id={filter.get('id')||''}/>:key==='presupuesto'?<Budget id={filter.get('id')||''} plan={filter.get('plan')||''}/>:key==='proveedores'||key==='distribuidores'||key==='laboratorios'?<Suppliers modules={modules}/>:key==='caja'?<Cash patient={filter.get('id_paciente')||''} plan={filter.get('id_plan')||''} admin={user.rol==='Administrador'}/>:key==='pagos-personal'?<StaffPayments/>:key==='recibo-personal'?<StaffReceipt id={filter.get('id')||''}/>:key==='opiniones'?<Opinions/>:key==='reportes'?<Reports rol={user.rol}/>:key==='comprobante'?<ReceiptPreview id={filter.get('id')||'demo'} canMail={user.rol==='Administrador'}/>:key==='categorias'||key==='especialidades'||key.startsWith('categorias-')?<Lists modules={modules} selected={key==='categorias'?filter.get('tipo')||'pacientes':key.replace('categorias-','')}/>:key==='usuario-detalle'?<UserDetail id={filter.get('id')||''}/>:key==='configuracion'&&user.rol==='Administrador'?<ClinicSettings/>:key==='historial'?<History key={filter.get('id')||''} id={filter.get('id')||''} tab={filter.get('tab')||'resumen'} flow={filter.get('flujo')==='1'} modules={modules} canPay={user.rol==='Administrador'} canEdit={user.rol==='Administrador'||user.rol==='Doctor'} canSchedule={!readOnly} userId={(user as any).id_usuario} role={user.rol}/>:mod?.key==='inventario'?<Inventory key={route} mod={mod} filter={filter}/>:mod?.key==='usuarios'?<Team key={route} mod={mod} filter={filter}/>:mod?.key==='tratamientos'?<Treatments key={route} mod={mod} filter={filter}/>:mod?.key==='promociones'?<Promotions mod={mod}/>:mod?.key==='solicitudes'?<Requests mod={mod}/>:mod?.key==='auditoria'?<Activity/>:mod?.key==='movimientos-inventario'?<StockMoves key={route} filter={filter}/>:mod?<Resources key={route} mod={mod} filter={filter} clinical={clinical} canWrite={!readOnly} canRemove={!(mod.cashier&&user.rol!=='Administrador')} admin={user.rol==='Administrador'}/>:<Empty>Módulo no encontrado.</Empty>}</Suspense></div></main>
 <nav className="bottom-nav" aria-label="Navegación principal">{quickNav.map(([k,text,Icon])=><a key={k} href={'#'+k} className={current?.tabs.some(([t])=>t===k)||(k==='pacientes'&&current?.key==='pacientes')?'active':''}><Icon size={20}/><span>{text}</span></a>)}<button type="button" className={mobile?'active':''} onClick={()=>setMobile(true)} aria-label="Abrir el menú completo"><Menu size={20}/><span>Más</span></button></nav>
 <AdminPinDialog/>{mobile&&<Modal title="Menú" onClose={()=>setMobile(false)}><p className="muted">{user.nombre} {user.apellido}, {user.rol}</p><div className="menu-grid">{sectionLinks(20)}</div><div className="form-footer"><button type="button" className="button" onClick={logout}><LogOut size={16}/>Cerrar sesión</button></div></Modal>}
 </div>;
}
