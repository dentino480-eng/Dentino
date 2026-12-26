export type Evento={modulo:string;accion:string;detalle?:string|null;usuario?:number|null;sujeto?:string|null;monto?:number|string|null;tipo?:string|null;texto?:string|null};
const soles=(n:unknown)=>'S/ '+Number(n||0).toFixed(2);
// Qué es cada cosa: con el nombre de la persona o del registro, y sin él.
const cosas:Record<string,[string,string]>={
 pacientes:['los datos de {}','los datos de un paciente'],citas:['la cita de {}','una cita'],diagnosticos:['el diagnóstico de {}','un diagnóstico'],antecedentes:['los antecedentes de {}','unos antecedentes'],examenes:['un archivo de {}','un archivo clínico'],
 planes:['el plan de {}','un plan'],detalles:['un tratamiento del plan de {}','un tratamiento de un plan'],evoluciones:['una evolución de {}','una evolución'],arcos:['un arco de ortodoncia de {}','un arco de ortodoncia'],
 usuarios:['la cuenta de {}','una cuenta'],tratamientos:['el tratamiento {}','un tratamiento'],inventario:['el insumo {}','un insumo'],promociones:['la promoción {}','una promoción'],distribuidores:['el distribuidor {}','un distribuidor'],laboratorios:['el laboratorio {}','un laboratorio'],
 especialidades:['la especialidad {}','una especialidad'],comprobantes:['el comprobante {}','un comprobante'],solicitudes:['la solicitud de {}','una solicitud']
};
const verbos:Record<string,string>={crear:'Registró',editar:'Editó',retirar:'Archivó',eliminar:'Eliminó',firmar:'Firmó'};
/** Una línea de la auditoría en palabras simples. Lo que no se reconoce se muestra tal cual, nunca se oculta. */
export function describir(e:Evento):string{
 const s=e.sujeto||'',a=s?' a '+s:'',de=s?' de '+s:'',extra=e.detalle?': '+e.detalle:'';
 const fijas:Record<string,string>={
  'sesion/login':'Entró al sistema','sesion/logout':'Cerró su sesión','sesion/login_fallido':'Alguien intentó entrar con datos incorrectos','sesion/login_bloqueado':'Se bloqueó el ingreso por muchos intentos',
  'seguridad/acceso_denegado':'Se bloqueó una acción sin permiso','autorizacion/autorizado':'Un administrador autorizó con su PIN','autorizacion/autorizacion_fallida':'Escribió mal el PIN de un administrador',
  'usuarios/cambiar_pin':'Cambió su PIN','usuarios/contrasena_restablecida':'Se restableció la contraseña'+de,'configuracion/editar':'Cambió los datos de la clínica','pagina_publica/editar':'Cambió los textos de la página',
  'pagos/pago':'Cobró '+soles(e.monto)+a,'pagos/anular':'Anuló el pago de '+soles(e.monto)+de,'caja/cierre':'Cerró la caja','caja/movimiento':(e.tipo==='Egreso'?'Registró un gasto de ':'Registró un ingreso de ')+soles(e.monto)+(e.texto?': '+e.texto:''),
  'odontograma/nueva_version':'Actualizó el odontograma'+de,'inventario/movimiento':'Movió existencias'+de,'comprobantes/enviar_correo':'Envió por correo el comprobante '+s,'importacion_ventas/importar':'Importó ventas'+extra,
  'opiniones/enlace':'Cambió el enlace de la encuesta',
  'pagos_personal/registrar':'Pagó al personal'+extra,'pagos_personal/anular':'Anuló un pago al personal'+extra
 };
 if(e.modulo==='diagnosticos'&&e.accion==='unir_invitado')return 'Pasó un diagnóstico de invitado a la ficha del paciente';
 if(e.modulo==='pacientes'&&e.accion.endsWith('_invitado')){const quien=s||'una persona';
  return ({crear_invitado:'Guardó a '+quien+' como invitado',registrar_invitado:'Registró como paciente a '+quien+', que estaba en invitados',unir_invitado:'Pasó la ficha de un invitado a la de '+quien,quitar_invitado:'Quitó a '+quien+' de los invitados'} as Record<string,string>)[e.accion]||'Cambió a un invitado';}
 const fija=fijas[e.modulo+'/'+e.accion];if(fija)return fija.trim();
 if(e.modulo==='citas'&&e.accion.startsWith('estado_')){const estado=e.accion.slice(7);
  if(estado==='no_asistio')return e.usuario?'Marcó que no asistió'+(s?': '+s:''):'La cita'+de+' se cerró sola porque no asistió';
  return ({confirmada:'Confirmó',cancelada:'Canceló',atendida:'Marcó como atendida',reprogramada:'Reprogramó',pendiente:'Dejó pendiente'}[estado]||'Cambió a «'+estado+'»')+(s?' la cita de '+s:' una cita');}
 if(e.modulo==='pacientes'&&e.accion==='crear')return s?'Registró a '+s:'Registró a un paciente';
 const cosa=cosas[e.modulo]||(e.modulo.startsWith('categorias-')?['la opción {}','una opción de una lista']:null),verbo=verbos[e.accion];
 return cosa&&verbo?verbo+' '+(s?cosa[0].replace('{}',s):cosa[1]):e.modulo+', '+e.accion.replaceAll('_',' ')+extra;
}
