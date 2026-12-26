import {useSyncExternalStore} from 'react';
import type {Season} from '../shared/seasons';
// Decoración de temporada que enciende el administrador en Configuración. Llega con la sesión y vale para toda la app.
let current:Season|''='';
const listeners=new Set<()=>void>();
export function setSeason(value:Season|''|undefined){current=value||'';listeners.forEach(f=>f());}
export const useSeason=()=>useSyncExternalStore(f=>{listeners.add(f);return()=>{listeners.delete(f);};},()=>current);
/** Copos que caen detrás del texto. El contenedor debe tener position:relative. */
export function Snow(){return useSeason()==='navidad'?<div className="snow" aria-hidden="true"><i/><i/></div>:null;}
/** Gorro para el diente del logo, en las mismas coordenadas que BrandMark. */
export const SantaHat=()=><g transform="rotate(-5 250 130)"><path d="M160 134C164 66 218 14 288 18C348 22 386 58 402 112C382 92 356 88 334 98C342 110 345 122 344 136Z" fill="#C9303C"/><path d="M288 18C318 40 334 66 334 98" fill="none" stroke="#9E1F2B" strokeWidth="7" strokeLinecap="round"/><rect x="142" y="112" width="220" height="44" rx="22" fill="#fff" stroke="#C6B2DA" strokeWidth="9"/><circle cx="402" cy="122" r="24" fill="#fff" stroke="#C6B2DA" strokeWidth="9"/></g>;
