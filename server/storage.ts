import fs from 'node:fs';
import path from 'node:path';
/**
 * Archivos clínicos (exámenes). En local se guardan en uploads/examenes; si están definidos
 * SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY se guardan en el bucket privado de Supabase Storage
 * (en Vercel el disco es temporal). La ruta guardada en la base no cambia: uploads/examenes/<archivo>.
 */
const bucket=process.env.SUPABASE_STORAGE_BUCKET||'examenes';
const remote=()=>Boolean(process.env.SUPABASE_URL&&process.env.SUPABASE_SERVICE_ROLE_KEY);
const objectUrl=(name:string)=>`${process.env.SUPABASE_URL!.replace(/\/$/,'')}/storage/v1/object/${bucket}/${encodeURIComponent(name)}`;
// Claves nuevas (sb_secret_...) van solo en «apikey»; las antiguas (JWT service_role) también en Authorization.
const headers=():Record<string,string>=>{const key=process.env.SUPABASE_SERVICE_ROLE_KEY!;return key.startsWith('sb_')?{apikey:key}:{apikey:key,Authorization:`Bearer ${key}`};};
const localDir=()=>path.join(process.cwd(),'uploads','examenes');
const types:Record<string,string>={'.pdf':'application/pdf','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp'};
/** Nombre de archivo seguro (uuid + extensión permitida). */
const safe=(name:string)=>{if(!/^[A-Za-z0-9_.-]+\.(pdf|png|jpg|jpeg|webp)$/i.test(name))throw new Error('Nombre de archivo no permitido');return name;};
export async function saveExam(name:string,bytes:Buffer){
 safe(name);
 if(!remote()){fs.mkdirSync(localDir(),{recursive:true});fs.writeFileSync(path.join(localDir(),name),bytes);return;}
 const r=await fetch(objectUrl(name),{method:'POST',headers:{...headers(),'Content-Type':types[path.extname(name).toLowerCase()],'x-upsert':'false'},body:new Uint8Array(bytes)});
 if(!r.ok)throw new Error('Supabase Storage respondió '+r.status);
}
/** Devuelve el archivo y su tipo, o null si no existe. */
export async function readExam(name:string):Promise<{bytes:Buffer;type:string}|null>{
 safe(name);const type=types[path.extname(name).toLowerCase()];
 if(!remote()){const file=path.join(localDir(),name);return fs.existsSync(file)?{bytes:fs.readFileSync(file),type}:null;}
 const r=await fetch(objectUrl(name),{headers:headers()});
 if(r.status===400||r.status===404)return null;if(!r.ok)throw new Error('Supabase Storage respondió '+r.status);
 return {bytes:Buffer.from(await r.arrayBuffer()),type};
}
