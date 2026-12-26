import {SantaHat,useSeason} from './Season';
// Logo de la clínica en vector: el diente con corazón del letrero. Se usa en el menú, el acceso, la página pública y los comprobantes.
const tooth='M190 119C220 119 240 134 262 133C276 127 290 119 308 119C346 119 371 150 369 188C367 232 352 268 346 296C340 322 338 345 333 357C329 374 322 383 313 383C301 383 292 371 287 355C281 333 281 305 262 305C241 305 234 328 228 343C223 362 212 376 196 376C179 376 168 364 163 347C157 318 153 292 147 265C141 238 130 215 130 187C130 148 154 119 190 119Z';
const heart='M252 243C238 230 219 217 219 201C219 191 227 184 236 184C243 184 249 188 252 194C255 188 261 184 268 184C277 184 285 191 285 201C285 217 266 230 252 243Z';
const grow=(k:number)=>`translate(252 213) scale(${k}) translate(-252 -212)`;
/** «color» para fondos claros, «light» con borde blanco para fondos morados o fotos y «mono» en un solo color (currentColor) para imprimir. */
export type BrandTone='color'|'light'|'mono';
/** `festive` le pone el gorro en Navidad; los comprobantes no lo piden. */
export function BrandMark({size=40,tone='color',className='',festive=false}:{size?:number;tone?:BrandTone;className?:string;festive?:boolean}){
 const hat=useSeason()==='navidad'&&festive;
 // Por debajo de 32 px se quita el borde y crece el corazón para que se siga leyendo.
 const small=size<32&&tone==='color';
 return <svg className={'brand-img '+(hat?'with-hat ':'')+className} width={Math.round(size*272/296)} height={size} viewBox="114 103 272 296" aria-hidden="true" focusable="false">
  {tone==='mono'?<><path d={tooth} fill="currentColor"/><path d={heart} transform={grow(1.35)} fill="#fff"/></>
  :<><path d={tooth} fill="#2FAE97" stroke={tone==='light'?'#fff':small?'#2FAE97':'#C6B2DA'} strokeWidth={tone==='light'?20:small?14:16} strokeLinejoin="round"/>
   {tone==='color'&&!small&&<path d="M306 146C331 150 344 172 341 199" fill="none" stroke="#fff" strokeOpacity=".6" strokeWidth="11" strokeLinecap="round"/>}
   <path d={heart} transform={grow(small?1.75:1.15)} fill="#fff"/></>}
  {hat&&<SantaHat/>}
 </svg>;
}
/** Nombre completo como en el letrero: «Dental Dentino, Centro odontológico» con el diente a la derecha. */
export function BrandLogo({tone='color',className='',festive}:{tone?:BrandTone;className?:string;festive?:boolean}){
 return <span className={'brand-logo '+tone+' '+className} role="img" aria-label="Dental Dentino, centro odontológico">
  <span className="brand-logo-text"><span className="brand-logo-name"><span>Dental</span> <span>Dentino</span></span><span className="brand-logo-sub">Centro odontológico</span></span>
  <BrandMark size={46} tone={tone} festive={festive}/>
 </span>;
}
