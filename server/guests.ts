import {Router,type Request} from 'express';
import {rows,exec,sinTildes,transaction,type DB} from './db.js';
import {fail,positiveId,checkModule,clean,insert,update,audit} from './resources.js';
import {validateAppointment,repeatAppointment} from './clinical.js';
import {assertAccess,assertCanSchedule} from './access.js';
import {modules} from '../shared/modules.js';
import {partirNombre} from '../shared/guests.js';
// Invitados: personas con cita que solo dejaron su nombre y teléfono. Son filas de `pacientes` con invitado=1, así su cita se ve
// en la agenda y los recordatorios como cualquier otra; se les puede abrir ficha clínica, y al registrarlos se completan sus datos sin mover nada.
const patients=modules.find(m=>m.key==='pacientes')!,appointments=modules.find(m=>m.key==='citas')!;
const isDoctor=(req:Request)=>req.session.user!.rol==='Doctor';
export const guestsRouter=Router();
guestsRouter.use((req,_res,next)=>{if(req.session.user!.rol==='Doctor externo')fail(403,'Tu rol es de solo lectura');next();});
/** La cita que importa de cada invitado: la que ya se atendió, si no la próxima, si no la última. */
const listSql=(where:string)=>`SELECT DISTINCT ON (p.id_paciente) p.id_paciente,p.nombre,p.apellido,p.telefono,p.fecha_registro,c.id_cita,DATE_FORMAT(c.fecha,"%Y-%m-%d") fecha,c.hora,c.motivo,c.estado estado_cita,CONCAT(u.nombre,' ',u.apellido) doctor,
 CASE WHEN c.estado='Atendida' THEN 'registrar' WHEN c.id_cita IS NULL OR c.estado IN ('Cancelada','No asistió') THEN 'no_vino' ELSE 'por_venir' END situacion
 FROM pacientes p LEFT JOIN citas c ON c.id_paciente=p.id_paciente LEFT JOIN usuarios u ON u.id_usuario=c.id_doctor
 WHERE p.invitado=1 AND p.archivado=0 AND ${where}
 ORDER BY p.id_paciente,CASE WHEN c.estado='Atendida' THEN 0 WHEN c.estado IN ('Cancelada','No asistió') THEN 2 ELSE 1 END,CASE WHEN c.estado IN ('Atendida','Cancelada','No asistió') THEN NULL ELSE c.fecha END,c.fecha DESC,c.hora DESC`;
guestsRouter.get('/',async(req,res)=>{
 const own=isDoctor(req),list=await rows(listSql(own?'c.id_doctor=?':'1=1'),own?[req.session.user!.id_usuario]:[]);
 const rank:Record<string,number>={registrar:0,por_venir:1,no_vino:2};
 res.json(list.sort((a,b)=>rank[a.situacion]-rank[b.situacion]||(a.situacion==='por_venir'?1:-1)*String(a.fecha+a.hora).localeCompare(String(b.fecha+b.hora))));
});
guestsRouter.get('/:id',async(req,res)=>{
 const id=positiveId(req.params.id);await assertAccess(req,'pacientes',{id_paciente:id});
 res.json((await rows(listSql('p.id_paciente=?'),[id]))[0]||fail(404,'Esa persona ya no está en la lista de invitados'));
});
// Guarda al invitado y su cita juntos: si el horario ya no está libre, no queda nadie suelto en la lista.
guestsRouter.post('/',async(req,res)=>{
 checkModule(req,'citas');
 const {nombre,apellido}=partirNombre(typeof req.body.nombre==='string'?req.body.nombre:''),telefono=String(req.body.telefono??'').replace(/[\s+()-]/g,'');
 if(!nombre)fail(400,'Escribe el nombre del invitado');
 if(nombre.length>100||apellido.length>100)fail(400,'El nombre es demasiado largo');
 if(!/^\d{6,15}$/.test(telefono))fail(400,'Escribe un teléfono de 6 a 15 números');
 const cita=await clean(appointments,{...req.body,id_paciente:1},true);
 const result=await transaction(async db=>{
  // La misma persona con el mismo teléfono no se repite en la lista.
  const known=(await rows(`SELECT id_paciente FROM pacientes WHERE invitado=1 AND telefono=? AND ${sinTildes("lower(CONCAT(nombre,' ',apellido))")}=${sinTildes('lower(?)')} ORDER BY id_paciente LIMIT 1 FOR UPDATE`,[telefono,nombre+' '+apellido],db))[0];
  let guest:number;
  if(known){guest=known.id_paciente;await exec('UPDATE pacientes SET archivado=0 WHERE id_paciente=?',[guest],db);}
  else{guest=await insert(patients,{nombre,apellido,telefono,invitado:1},db);await audit(req,'pacientes',guest,'crear_invitado',db);}
  cita.id_paciente=guest;await assertCanSchedule(req,cita,null,db);await validateAppointment(cita,0,db);
  const id=await insert(appointments,cita,db);await audit(req,'citas',id,'crear',db);
  return {id,id_paciente:guest,omitidas:await repeatAppointment(req,cita,req.body.repetir_meses,req.body.repetir_veces,db)};
 });
 res.status(201).json(result);
});
/** Une los antecedentes de un invitado a los del paciente sin perder avisos: los textos se suman y un «Sí» de cualquiera de los dos queda. */
async function mergeHistory(from:number,to:number,db:DB){
 const [mine]=await rows('SELECT * FROM antecedentes_medicos WHERE id_paciente=? ORDER BY id_antecedente DESC LIMIT 1 FOR UPDATE',[from],db);if(!mine)return;
 const [theirs]=await rows('SELECT * FROM antecedentes_medicos WHERE id_paciente=? ORDER BY id_antecedente DESC LIMIT 1 FOR UPDATE',[to],db);
 if(!theirs){await exec('UPDATE antecedentes_medicos SET id_paciente=? WHERE id_paciente=?',[to,from],db);return;}
 const changes:Record<string,unknown>={};
 for(const [k,v] of Object.entries(mine)){
  if(/^(id_|ultima_actualizacion|firma_paciente)/.test(k)||v===null||v===''||v===theirs[k])continue;
  const old=theirs[k];
  if(typeof v==='number'){if(v>Number(old))changes[k]=v;}
  else if(old===null||old===''||/^s[ií]$/i.test(String(v))||/^(no|no aplica|ningun[oa])$/i.test(String(old)))changes[k]=v;
  else if(!/^(no|no aplica|s[ií]|ningun[oa])$/i.test(String(v))&&!String(old).includes(String(v)))changes[k]=old+'. '+v;
 }
 if(Object.keys(changes).length)await update(modules.find(m=>m.key==='antecedentes')!,theirs.id_antecedente,changes,db);
 await exec('DELETE FROM antecedentes_medicos WHERE id_paciente=?',[from],db);
}
async function lockGuest(req:Request,id:number,db:DB){
 const guest=(await rows('SELECT * FROM pacientes WHERE id_paciente=? FOR UPDATE',[id],db))[0]||fail(404,'Invitado no encontrado');
 await assertAccess(req,'pacientes',guest,db);
 if(!guest.invitado)fail(409,'Esta persona ya está registrada como paciente');
 return guest;
}
guestsRouter.post('/:id/registrar',async(req,res)=>{
 const id=positiveId(req.params.id),data=await clean(patients,req.body,true);
 const same=await transaction(async db=>{
  await lockGuest(req,id,db);
  const found=(await rows("SELECT id_paciente,CONCAT(nombre,' ',apellido) nombre FROM pacientes WHERE dni=? AND id_paciente<>?",[data.dni,id],db))[0];
  if(found)return found;
  await update(patients,id,{...data,invitado:0,archivado:0},db);await audit(req,'pacientes',id,'registrar_invitado',db);
 });
 if(!same){res.json({ok:true});return;}
 // Un doctor no une fichas: pasar la cita le daría acceso a la historia de un paciente que quizá no es suyo.
 res.status(409).json(isDoctor(req)?{error:'Ese DNI ya es de un paciente. Pide a Recepción que una las dos fichas.'}:{error:'Ese DNI ya es de '+same.nombre+'.',existente:same});
});
guestsRouter.post('/:id/unir',async(req,res)=>{
 if(isDoctor(req))fail(403,'Pide a Recepción que una las dos fichas');
 const id=positiveId(req.params.id),target=positiveId(req.body.id_paciente);
 await transaction(async db=>{
  await lockGuest(req,id,db);
  const patient=(await rows('SELECT invitado FROM pacientes WHERE id_paciente=? FOR UPDATE',[target],db))[0]||fail(404,'Paciente no encontrado');
  if(patient.invitado)fail(409,'Elige un paciente registrado');
  await exec('UPDATE citas SET id_paciente=? WHERE id_paciente=?',[target,id],db);
  // Queda anotado en cada diagnóstico: así una firma sigue siendo válida aunque el registro pase a la otra ficha.
  for(const d of await rows('SELECT id_diagnostico FROM diagnosticos WHERE id_paciente=?',[id],db))await audit(req,'diagnosticos',d.id_diagnostico,'unir_invitado',db);
  await exec('UPDATE diagnosticos SET id_paciente=? WHERE id_paciente=?',[target,id],db);
  await mergeHistory(id,target,db);
  await exec('UPDATE caja_movimientos SET id_paciente=? WHERE id_paciente=?',[target,id],db);
  await exec('DELETE FROM pacientes WHERE id_paciente=? AND invitado=1',[id],db);
  await audit(req,'pacientes',target,'unir_invitado',db);
 });
 res.json({ok:true});
});
// Quitar solo lo saca de la lista: sus citas canceladas o sin asistir siguen contando en la agenda y los reportes.
guestsRouter.delete('/:id',async(req,res)=>{
 const id=positiveId(req.params.id);
 await transaction(async db=>{
  await lockGuest(req,id,db);
  if((await rows("SELECT 1 FROM citas WHERE id_paciente=? AND estado NOT IN ('Cancelada','No asistió') LIMIT 1",[id],db)).length)fail(409,'Todavía tiene una cita vigente o ya fue atendido. Cancela la cita o regístralo.');
  if((await rows('SELECT 1 FROM diagnosticos WHERE id_paciente=? UNION ALL SELECT 1 FROM antecedentes_medicos WHERE id_paciente=? LIMIT 1',[id,id],db)).length)fail(409,'Ya tiene ficha clínica. Regístralo para conservarla.');
  await exec('UPDATE pacientes SET archivado=1 WHERE id_paciente=?',[id],db);await audit(req,'pacientes',id,'quitar_invitado',db);
 });
 res.json({ok:true});
});
