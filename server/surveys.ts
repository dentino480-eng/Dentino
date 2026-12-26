import {Router,type Request,type Response} from 'express';
import {randomBytes,timingSafeEqual} from 'node:crypto';
import {rows,exec,transaction} from './db.js';
import {fail,positiveId,audit,atiendeCitas} from './resources.js';
import {validDate} from './cash-summary.js';
import {limpiar,resumir,TEXTO_MAX,type Respuestas} from '../shared/survey.js';
// Encuesta anónima. No se guarda quién contestó: ni paciente, ni cuenta, ni IP, ni la hora (con la hora se podría cruzar con la agenda).
// La tablet no usa una cuenta: abre un enlace con una clave, para que quien la tenga en la mano no pueda entrar al sistema.
const KEY='encuesta_clave';
const storedKey=async()=>String((await rows('SELECT valor FROM configuracion_clinica WHERE clave=?',[KEY]))[0]?.valor||'');
async function checkKey(value:unknown){
 const real=Buffer.from(await storedKey()),given=Buffer.from(typeof value==='string'?value:'');
 if(!real.length||real.length!==given.length||!timingSafeEqual(real,given))fail(403,'Este enlace ya no sirve. Pide en recepción que abran la encuesta de nuevo.');
}
const doctors="SELECT id_usuario id,CONCAT(nombre,' ',apellido) nombre FROM usuarios WHERE "+atiendeCitas()+' ORDER BY nombre,apellido';
/** Comprueba el enlace de la tablet y da los nombres para «¿Quién te atendió?». */
export async function openSurvey(req:Request,res:Response){await checkKey(req.body?.clave);res.json({doctores:await rows(doctors)});}
export async function sendSurvey(req:Request,res:Response){
 const body=req.body||{};await checkKey(body.clave);
 const text=(value:unknown)=>{const t=typeof value==='string'?value.trim():'';if(t.length>TEXTO_MAX)fail(400,'El texto es demasiado largo');return t||null;};
 const respuestas=limpiar(body.respuestas??{})||fail(400,'Encuesta inválida'),gusto=text(body.gusto),idea=text(body.idea),local=text(body.local),soloIdea=body.solo_idea===true;
 if(typeof body.envio!=='string'||!/^[0-9a-f-]{36}$/i.test(body.envio))fail(400,'Encuesta inválida');
 if(soloIdea?!gusto&&!idea:!respuestas.nota)fail(400,soloIdea?'Escribe tu idea para enviarla':'Toca una carita para calificar tu atención');
 const doctor=body.id_doctor?positiveId(body.id_doctor):null;
 if(doctor&&!(await rows('SELECT 1 FROM usuarios WHERE id_usuario=? AND '+atiendeCitas(),[doctor])).length)fail(400,'Encuesta inválida');
 // `envio` evita que un reintento por mala señal la cuente dos veces.
 await exec('INSERT INTO encuestas(envio,solo_idea,respuestas,id_doctor,gusto,idea,local) VALUES (?,?,?,?,?,?,?) ON CONFLICT (envio) DO NOTHING',[body.envio,soloIdea?1:0,JSON.stringify(soloIdea?{}:respuestas),soloIdea?null:doctor,gusto,idea,soloIdea?null:local]);
 res.status(201).json({ok:true});
}
export const opinionsRouter=Router();
opinionsRouter.use((req,_res,next)=>{if(req.session.user!.rol!=='Administrador')fail(403,'Necesitas el rol Administrador');next();});
opinionsRouter.get('/',async(req,res)=>{
 const inicio=String(req.query.inicio||'1900-01-01'),fin=String(req.query.fin||'2100-12-31');if(!validDate(inicio)||!validDate(fin)||inicio>fin)fail(400,'Rango de fechas inválido');
 // shortcut: se suman en memoria; si llegan a decenas de miles, pasar las cuentas a SQL.
 const data=await rows("SELECT e.id_encuesta,DATE_FORMAT(DATE_TRUNC('week',e.fecha::timestamp),'%Y-%m-%d') semana,e.solo_idea,e.respuestas,e.gusto,e.idea,e.local,e.revisada,CONCAT(u.nombre,' ',u.apellido) doctor,u.id_usuario FROM encuestas e LEFT JOIN usuarios u ON u.id_usuario=e.id_doctor WHERE e.fecha BETWEEN ? AND ? ORDER BY e.id_encuesta DESC",[inicio,fin]);
 const encuestas=data.filter(e=>!e.solo_idea);
 // Al navegador van los totales y lo que escribieron, nunca la encuesta completa de una persona.
 res.json({encuestas:encuestas.length,ideas:data.length-encuestas.length,resultados:resumir(encuestas.map(e=>e.respuestas as Respuestas)),
  comentarios:data.filter(e=>e.gusto||e.idea||e.local).map(e=>({id:e.id_encuesta,semana:e.semana,nota:e.respuestas.nota||null,doctor:e.id_usuario?e.doctor:null,gusto:e.gusto,idea:e.idea,local:e.local,revisada:e.revisada}))});
});
opinionsRouter.post('/:id/revisada',async(req,res)=>{
 const result=await exec('UPDATE encuestas SET revisada=? WHERE id_encuesta=?',[req.body?.revisada?1:0,positiveId(req.params.id)]);
 if(!result.affectedRows)fail(404,'Comentario no encontrado');res.json({ok:true});
});
/** Clave del enlace de la tablet. Se crea la primera vez; `renovar` deja sin efecto el enlace anterior. */
opinionsRouter.post('/enlace',async(req,res)=>{
 if(req.body?.renovar||!await storedKey())await transaction(async db=>{
  await exec('INSERT INTO configuracion_clinica(clave,valor) VALUES (?,?) ON CONFLICT (clave) DO UPDATE SET valor=EXCLUDED.valor',[KEY,randomBytes(12).toString('hex')],db);
  await audit(req,'opiniones',0,'enlace',db);
 });
 res.json({clave:await storedKey()});
});
