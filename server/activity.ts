import {Router} from 'express';
import {rows} from './db.js';
import {fail,positiveId} from './resources.js';
import {validDate} from './cash-summary.js';
import {modules} from '../shared/modules.js';
import {describir} from '../shared/activity.js';
// Actividad del equipo: la auditoría con el nombre de la persona, del paciente y el monto, en palabras simples (solo Administrador).
const paciente="CONCAT(p.nombre,' ',p.apellido) sujeto";
const porDiagnostico='JOIN diagnosticos d ON d.id_diagnostico=x.id_diagnostico JOIN pacientes p ON p.id_paciente=d.id_paciente';
const porPlan='JOIN planes_tratamiento pl ON pl.id_plan=x.id_plan JOIN diagnosticos d ON d.id_diagnostico=pl.id_diagnostico JOIN pacientes p ON p.id_paciente=d.id_paciente';
const porDetalle='JOIN planes_tratamiento_detalle dt ON dt.id_detalle_plan=x.id_detalle_plan JOIN planes_tratamiento pl ON pl.id_plan=dt.id_plan JOIN diagnosticos d ON d.id_diagnostico=pl.id_diagnostico JOIN pacientes p ON p.id_paciente=d.id_paciente';
const movimiento="SELECT x.id_movimiento id,CONCAT(p.nombre,' ',p.apellido) sujeto,p.id_paciente,x.monto,x.tipo_movimiento tipo,x.descripcion texto FROM caja_movimientos x LEFT JOIN pacientes p ON p.id_paciente=x.id_paciente WHERE x.id_movimiento IN (?)";
const directo=(tabla:string,pk:string)=>`SELECT x.${pk} id,${paciente} FROM ${tabla} x JOIN pacientes p ON p.id_paciente=x.id_paciente WHERE x.${pk} IN (?)`;
const sujetos:Record<string,string>={
 pacientes:`SELECT p.id_paciente id,${paciente} FROM pacientes p WHERE p.id_paciente IN (?)`,
 citas:directo('citas','id_cita'),diagnosticos:directo('diagnosticos','id_diagnostico'),odontograma:directo('diagnosticos','id_diagnostico'),antecedentes:directo('antecedentes_medicos','id_antecedente'),
 examenes:`SELECT x.id_examen id,${paciente} FROM examenes_auxiliares x ${porDiagnostico} WHERE x.id_examen IN (?)`,
 planes:`SELECT x.id_plan id,${paciente} FROM planes_tratamiento x ${porDiagnostico} WHERE x.id_plan IN (?)`,
 detalles:`SELECT x.id_detalle_plan id,${paciente} FROM planes_tratamiento_detalle x ${porPlan} WHERE x.id_detalle_plan IN (?)`,
 evoluciones:`SELECT x.id_evolucion id,${paciente} FROM evoluciones x ${porDetalle} WHERE x.id_evolucion IN (?)`,
 pagos:movimiento,caja:movimiento,
 usuarios:"SELECT id_usuario id,CONCAT(nombre,' ',apellido) sujeto FROM usuarios WHERE id_usuario IN (?)",
 comprobantes:"SELECT id_comprobante id,CONCAT(serie,'-',correlativo) sujeto FROM comprobantes WHERE id_comprobante IN (?)"
};
const nombres:Record<string,string>={tratamientos:'nombre_tratamiento',inventario:'nombre_insumo',promociones:'titulo',distribuidores:'nombre_empresa',laboratorios:'nombre',especialidades:'nombre_especialidad',solicitudes:'nombre'};
for(const m of modules){const columna=m.key.startsWith('categorias-')?'nombre_categoria':nombres[m.key];if(columna)sujetos[m.key]=`SELECT ${m.pk} id,${columna} sujeto FROM ${m.table} WHERE ${m.pk} IN (?)`;}
export const activityRouter=Router();
activityRouter.get('/',async(req,res)=>{
 if(req.session.user!.rol!=='Administrador')fail(403,'Necesitas el rol Administrador');
 const where:string[]=[],params:any[]=[],size=50,page=Math.max(1,Math.min(100000,Math.trunc(Number(req.query.page))||1));
 if(req.query.usuario){where.push('a.usuario=?');params.push(positiveId(String(req.query.usuario)));}
 if(req.query.dia){if(!validDate(String(req.query.dia)))fail(400,'Fecha inválida');where.push('DATE(a.fecha)=?');params.push(String(req.query.dia));}
 const filtro=where.length?' WHERE '+where.join(' AND '):'';
 const total=(await rows('SELECT COUNT(*) total FROM dentino_audit a'+filtro,params))[0].total;
 const data=await rows("SELECT a.id,a.fecha,a.usuario,a.modulo,a.registro,a.accion,a.ip,a.detalle,CONCAT(u.nombre,' ',u.apellido) quien,u.id_usuario FROM dentino_audit a LEFT JOIN usuarios u ON u.id_usuario=a.usuario"+filtro+' ORDER BY a.id DESC LIMIT ? OFFSET ?',[...params,size,(page-1)*size]);
 const extra=new Map<string,Record<string,any>>();
 for(const modulo of new Set(data.map(d=>d.modulo as string))){
  // El registro de un cierre de caja es la caja, no un movimiento.
  const ids=[...new Set(data.filter(d=>d.modulo===modulo&&d.registro&&d.accion!=='cierre').map(d=>d.registro))];
  if(sujetos[modulo]&&ids.length)for(const r of await rows(sujetos[modulo],[ids]))extra.set(modulo+'/'+r.id,r);
 }
 res.json({total,size,data:data.map(d=>{const e=extra.get(d.modulo+'/'+d.registro)||{};const sujeto=e.id_paciente===null?null:String(e.sujeto||'').trim()||null;
  return {id:d.id,fecha:d.fecha,quien:d.id_usuario?d.quien:null,que:describir({...d,...e,sujeto} as any),nota:['seguridad','sesion','autorizacion'].includes(d.modulo)?[d.detalle,d.ip&&'desde '+d.ip].filter(Boolean).join(', '):''};})});
});
