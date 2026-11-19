import {Router} from 'express';
import {rows,exec,transaction,type DB,pool} from './db.js';
import {fail,audit} from './resources.js';
// Contenido de la página pública que administra la clínica: textos de portada y servicios, y los tratamientos destacados.

/** Hasta seis servicios destacados en «Lo que hacemos por tu sonrisa» (claves servicio_1_titulo … servicio_6_titulo). */
export const SERVICE_SLOTS=6;
const pageKeys=['hero_titulo',...Array.from({length:SERVICE_SLOTS},(_,i)=>`servicio_${i+1}_titulo`)];

// Columna «mostrar_en_web» en categorías de tratamientos (aditiva; no modifica registros).
export async function migratePublicSite(){
 const version='20261119_pagina_publica';
 if((await rows('SELECT 1 FROM dentino_migrations WHERE version=?',[version])).length)return;
 if(!(await rows('SELECT 1 FROM information_schema.columns WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME="categorias_tratamientos" AND COLUMN_NAME="mostrar_en_web"')).length)
  await exec('ALTER TABLE categorias_tratamientos ADD COLUMN mostrar_en_web TINYINT(1) NOT NULL DEFAULT 0');
 await exec('INSERT INTO dentino_migrations(version) VALUES (?)',[version]);
}

/** Nombre de catálogo → nombre para pacientes: «PULPECTOMÍA (niños, con sedación)» → «Pulpectomía». */
export function publicName(name:string){
 const base=name.replace(/\s*\((niños|ninos)[^)]*\)\s*$/i,'').replace(/\s+/g,' ').trim();
 if(!base)return '';
 // Texto escrito casi todo en mayúsculas («EXTRACCIONES COMPLEJAS 1era. MOLAR») → en minúsculas con inicial mayúscula.
 const letters=base.replace(/[^\p{L}]/gu,''),upper=letters.replace(/[^\p{Lu}]/gu,'').length;
 const lower=letters&&upper/letters.length>0.7?base.toLocaleLowerCase('es'):base;
 return lower.charAt(0).toLocaleUpperCase('es')+lower.slice(1);
}

// Clave para no repetir singular y plural: «Restauraciones simples» = «Restauración simple».
const stem=(s:string)=>s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().split(/\s+/).map(w=>w.replace(/s$/,'').replace(/e$/,'')).join(' ');

/**
 * Tratamientos destacados para la página pública: solo las categorías marcadas «Mostrar en la página pública»,
 * cada una con hasta 3 ejemplos de su catálogo activo (sin precios, sin variantes repetidas, sin ítems de S/ 0).
 */
export async function publicTreatments(db:DB=pool){
 const data=await rows("SELECT c.id_categoria,c.nombre_categoria,t.nombre_tratamiento FROM categorias_tratamientos c JOIN catalogo_tratamientos t ON t.id_categoria=c.id_categoria AND t.estado='Activo' AND t.precio_base>0 WHERE c.mostrar_en_web=1 AND c.estado='Activo' AND t.nombre_tratamiento NOT LIKE '%demo%' ORDER BY c.nombre_categoria,t.id_tratamiento",[],db);
 const groups=new Map<number,{categoria:string;ejemplos:string[]}>();
 for(const r of data){
  const g=groups.get(r.id_categoria)??groups.set(r.id_categoria,{categoria:publicName(r.nombre_categoria),ejemplos:[]}).get(r.id_categoria)!;
  const name=publicName(r.nombre_tratamiento);
  if(name&&!g.ejemplos.some(e=>stem(e)===stem(name)))g.ejemplos.push(name);
 }
 // Hasta 3 ejemplos variados: primero los que empiezan distinto («Extracciones complejas…» cuenta una sola vez).
 const lead=(s:string)=>stem(s).split(' ').slice(0,2).join(' ');
 for(const g of groups.values()){const pick:string[]=[];for(const e of g.ejemplos)if(pick.length<3&&!pick.some(p=>lead(p)===lead(e)))pick.push(e);for(const e of g.ejemplos)if(pick.length<3&&!pick.includes(e))pick.push(e);g.ejemplos=pick;}
 return [...groups.values()].slice(0,12);
}

// Editor de textos de la página pública (solo Administrador; el router de configuración ya lo restringe).
export const publicSiteRouter=Router();
publicSiteRouter.get('/',async(_req,res)=>{
 const found=await rows('SELECT seccion_key,titulo,contenido FROM secciones_pagina WHERE seccion_key IN (?)',[pageKeys]);
 res.json(pageKeys.map(key=>{const r=found.find(f=>f.seccion_key===key);return {clave:key,titulo:r?.titulo||'',contenido:r?.contenido||''};}));
});
publicSiteRouter.put('/',async(req,res)=>{
 const list=Array.isArray(req.body)?req.body:fail(400,'Formato inválido');
 const clean=list.map((item:any)=>{
  if(!item||!pageKeys.includes(item.clave))fail(400,'Sección inválida');
  const titulo=typeof item.titulo==='string'?item.titulo.trim():'',contenido=typeof item.contenido==='string'?item.contenido.trim():'';
  if(titulo.length>120)fail(400,'Cada título admite hasta 120 caracteres');
  if(contenido.length>400)fail(400,'Cada descripción admite hasta 400 caracteres');
  if(item.clave==='hero_titulo'&&!titulo)fail(400,'El título de portada es obligatorio');
  return {clave:item.clave as string,titulo,contenido};
 });
 await transaction(async db=>{
  for(const s of clean){const orden=pageKeys.indexOf(s.clave);await exec('INSERT INTO secciones_pagina(seccion_key,titulo,contenido,orden,activo) VALUES (?,?,?,?,1) ON DUPLICATE KEY UPDATE titulo=VALUES(titulo),contenido=VALUES(contenido),activo=1',[s.clave,s.titulo,s.contenido,orden],db);}
  await audit(req,'pagina_publica',0,'editar',db);
 });
 res.json({ok:true});
});
