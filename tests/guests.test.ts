import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn,type ChildProcess} from 'node:child_process';
import bcrypt from 'bcryptjs';
import {createTestDatabase} from './pg-test-db';
import {partirNombre} from '../shared/guests';

test('un nombre completo se reparte en nombre y apellido',()=>{
 assert.deepEqual(partirNombre('  Pedro   Salas '),{nombre:'Pedro',apellido:'Salas'});
 assert.deepEqual(partirNombre('Pedro Salas Vega'),{nombre:'Pedro',apellido:'Salas Vega'});
 assert.deepEqual(partirNombre('Ana María Salas Vega'),{nombre:'Ana María',apellido:'Salas Vega'});
 assert.deepEqual(partirNombre('Pedro'),{nombre:'Pedro',apellido:''});
});
test('Invitados: cita sin registro, permisos, registro, unión con una ficha y retiro',async()=>{
 const testDb=await createTestDatabase('dentino_validation_inv_'+Date.now()),db=testDb.db,base='http://127.0.0.1:3117';let server:ChildProcess|undefined;
 try{
  const password='DentinoValidation_10!',hash=await bcrypt.hash(password,4);
  for(const [id,rol] of [[1,'Administrador'],[2,'Doctor'],[3,'Recepcionista'],[4,'Doctor externo'],[5,'Doctor']])await db.execute("INSERT INTO usuarios(id_usuario,nombre,apellido,dni,direccion,telefono,correo,contrasena,rol,turno,estado) VALUES (?,'Prueba','Aislada',?,'Validación','999999999',?,?,?,'Mañana','Activo')",[id,String(70000000+Number(id)),`u${id}@validation.local`,hash,rol]);
  let output='';server=spawn(process.execPath,['--import','tsx','server/index.ts'],{env:{...process.env,DATABASE_URL:testDb.url,PORT:'3117',NODE_ENV:'test',API_RATE_LIMIT:'5000',APP_ORIGIN:base},stdio:['ignore','pipe','pipe']});
  server.stdout?.on('data',b=>output+=b);server.stderr?.on('data',b=>output+=b);
  let up=false;for(let i=0;i<300&&!up;i++){up=await fetch(base+'/api/health').then(r=>r.ok).catch(()=>false);if(!up)await new Promise(r=>setTimeout(r,100));}assert.ok(up,output);
  const login=async(id:number)=>{let cookie='',csrf='';const call=async(url:string,method='GET',body?:unknown)=>{const r=await fetch(base+'/api'+url,{method,headers:{Cookie:cookie,'Content-Type':'application/json','X-CSRF-Token':csrf},body:body===undefined?undefined:JSON.stringify(body)});const set=r.headers.getSetCookie();if(set.length)cookie=set.map(c=>c.split(';')[0]).join('; ');const data:any=await r.json();if(data?.csrf)csrf=data.csrf;return {status:r.status,data};};
   await call('/auth/me');assert.equal((await call('/auth/login','POST',{correo:`u${id}@validation.local`,contrasena:password})).status,200);await call('/auth/me');return call;};
  const [admin,doctor,desk,external,other]=await Promise.all([1,2,3,4,5].map(login));
  const cita={nombre:'Pedro Salas',telefono:'976 222 333',id_doctor:2,fecha:'2027-03-01',hora:'09:00',motivo:'Me duele una muela'};
  const made=await desk('/invitados','POST',cita);assert.equal(made.status,201,JSON.stringify(made.data));const id=made.data.id_paciente;
  // Un horario ocupado no deja a nadie suelto en la lista.
  assert.equal((await desk('/invitados','POST',{...cita,nombre:'Hugo Paz',telefono:'976300400'})).status,409);
  assert.deepEqual((await desk('/invitados')).data.map((g:any)=>[g.nombre,g.apellido,g.telefono,g.situacion,g.fecha]),[['Pedro','Salas','976222333','por_venir','2027-03-01']]);
  // La misma persona no se repite; datos incompletos se rechazan.
  assert.equal((await desk('/invitados','POST',{...cita,nombre:'pedro sálas',hora:'10:00'})).data.id_paciente,id);
  for(const bad of [{nombre:' '},{telefono:'abc'},{telefono:'12'},{nombre:undefined}])assert.equal((await desk('/invitados','POST',{...cita,...bad,hora:'11:00'})).status,400);
  // No cuenta como paciente, pero el buscador lo encuentra si lo pide y su cita está en la agenda.
  assert.equal((await desk('/recursos/pacientes')).data.total,0);assert.equal((await desk('/recursos/pacientes?q=salas&invitados=1')).data.data[0].invitado,1);
  assert.equal((await admin('/dashboard')).data.patients,0);assert.equal((await admin('/reportes/pacientes')).data.length,0);
  assert.equal((await doctor('/clinica/agenda?inicio=2027-03-01&fin=2027-03-01')).data[0].invitado,1);
  // Cada doctor ve los suyos; el externo no entra; un doctor no agenda a nombre de otro.
  assert.equal((await doctor('/invitados')).data.length,1);assert.equal((await other('/invitados')).data.length,0);assert.equal((await other('/invitados/'+id)).status,403);assert.equal((await external('/invitados')).status,403);
  assert.equal((await other('/invitados','POST',{...cita,nombre:'Nora Gil',hora:'12:00'})).status,403);assert.equal((await desk('/invitados')).data.length,1);
  // Se le puede atender sin registrarlo; solo su doctor y la administración ven su ficha.
  assert.equal((await doctor('/recursos/diagnosticos','POST',{id_paciente:id,id_doctor:2,observaciones_generales:'Caries'})).status,201);
  assert.equal((await other('/recursos/diagnosticos','POST',{id_paciente:id,id_doctor:5,observaciones_generales:'x'})).status,403);assert.equal((await desk(`/clinica/pacientes/${id}/historial`)).status,403);
  const ficha={nombre:'Pedro',apellido:'Salas',dni:'71234567',telefono:'976222333',fecha_nacimiento:'1990-05-01',sexo:'Masculino',direccion:'Av. Prueba 1'};
  assert.equal((await other(`/invitados/${id}/registrar`,'POST',ficha)).status,403);assert.equal((await desk(`/invitados/${id}/registrar`,'POST',{...ficha,dni:''})).status,400);
  assert.equal((await desk('/invitados/'+id,'DELETE')).status,409);
  assert.equal((await doctor(`/invitados/${id}/registrar`,'POST',ficha)).status,200);assert.equal((await desk(`/invitados/${id}/registrar`,'POST',ficha)).status,409);
  assert.equal((await desk('/invitados')).data.length,0);assert.equal((await desk('/recursos/pacientes')).data.total,1);
  assert.equal((await admin(`/clinica/pacientes/${id}/historial`)).data.citas.length,2);
  assert.equal((await admin(`/clinica/pacientes/${id}/historial`)).data.diagnosticos.length,1);
  assert.equal((await doctor('/recursos/antecedentes','POST',{id_paciente:id,alergias:'Penicilina',diabetes:0,hipertension:1,epilepsia:'No',motivo_consulta:'Dolor'})).status,201);
  // El DNI ya es de un paciente: Recepción une las citas a su ficha; el doctor no puede.
  const twin=(await desk('/invitados','POST',{...cita,nombre:'Pedrito Salas',telefono:'900111222',fecha:'2027-03-02'})).data.id_paciente;
  const asDoctor=await doctor(`/invitados/${twin}/registrar`,'POST',ficha);assert.equal(asDoctor.status,409);assert.equal(asDoctor.data.existente,undefined);assert.equal((await doctor(`/invitados/${twin}/unir`,'POST',{id_paciente:id})).status,403);
  assert.equal((await desk(`/invitados/${twin}/registrar`,'POST',ficha)).data.existente.id_paciente,id);assert.equal((await desk(`/invitados/${id}/unir`,'POST',{id_paciente:twin})).status,409);
  // Al juntar las fichas no se pierde nada: diagnóstico firmado, plan y avisos de los dos.
  const dx=await doctor('/recursos/diagnosticos','POST',{id_paciente:twin,id_doctor:2,observaciones_generales:'Fractura'});assert.equal(dx.status,201);
  assert.equal((await doctor('/recursos/antecedentes','POST',{id_paciente:twin,alergias:'Látex',diabetes:1,hipertension:0,epilepsia:'Sí',motivo_consulta:'Dolor'})).status,201);
  await db.execute('UPDATE usuarios SET pin_autorizacion=? WHERE id_usuario=2',[await bcrypt.hash('4826',4)]);
  const signed=await doctor('/firma/diagnosticos/'+dx.data.id,'POST',{pin:'4826'});assert.equal(signed.status,200,JSON.stringify(signed.data));
  assert.equal((await desk('/invitados/'+twin,'DELETE')).status,409);
  assert.equal((await desk(`/invitados/${twin}/unir`,'POST',{id_paciente:id})).status,200);
  const joined=(await admin(`/clinica/pacientes/${id}/historial`)).data;assert.equal(joined.diagnosticos.length,2);assert.equal(joined.antecedentes.length,1);
  assert.deepEqual(['alergias','diabetes','hipertension','epilepsia','motivo_consulta'].map(k=>joined.antecedentes[0][k]),['Penicilina. Látex',1,1,'Sí','Dolor']);
  assert.equal((await admin('/firma/diagnosticos/'+dx.data.id)).data.integro,true);
  assert.equal((await admin(`/clinica/pacientes/${id}/historial`)).data.citas.length,3);assert.equal((await desk('/invitados')).data.length,0);
  // Quien no vino se puede quitar y su cita se conserva.
  const gone=(await desk('/invitados','POST',{...cita,nombre:'Julia Rey',telefono:'976900100',fecha:'2027-03-03'})).data;assert.equal((await desk(`/clinica/citas/${gone.id}/estado`,'POST',{estado:'No asistió'})).status,200);
  assert.equal((await desk('/invitados')).data[0].situacion,'no_vino');assert.equal((await desk('/invitados/'+gone.id_paciente,'DELETE')).status,200);assert.equal((await desk('/invitados')).data.length,0);
  assert.equal((await admin('/recursos/citas/'+gone.id)).status,200);
  // Fecha de nacimiento y dirección son opcionales al registrar y al editar; el DNI y el sexo no.
  const corto={nombre:'Rita',apellido:'Luna',dni:'71234599',telefono:'976111000',sexo:'Femenino',fecha_nacimiento:'',direccion:''};
  const rita=await desk('/recursos/pacientes','POST',corto);assert.equal(rita.status,201,JSON.stringify(rita.data));
  assert.equal((await desk('/recursos/pacientes/'+rita.data.id,'PUT',{fecha_nacimiento:'1990-01-01'})).status,200);assert.equal((await desk('/recursos/pacientes/'+rita.data.id,'PUT',{fecha_nacimiento:'',direccion:''})).status,200);
  for(const falta of ['dni','sexo','telefono'])assert.equal((await desk('/recursos/pacientes','POST',{...corto,dni:'71234598',[falta]:''})).status,400);
  // Cada semana: mismo día y hora, también al cambiar de mes; la fecha ocupada se salta y se avisa.
  const semanal={id_paciente:rita.data.id,id_doctor:2,fecha:'2027-04-20',hora:'16:00',estado:'Pendiente',motivo:'Prótesis'};
  assert.equal((await desk('/recursos/citas','POST',{...semanal,fecha:'2027-05-04'})).status,201);
  const serie=await desk('/recursos/citas','POST',{...semanal,repetir_meses:'semana',repetir_veces:'4'});assert.equal(serie.status,201,JSON.stringify(serie.data));assert.deepEqual(serie.data.omitidas,['2027-05-04']);
  assert.deepEqual((await desk('/recursos/citas?size=200&id_paciente='+rita.data.id)).data.data.map((c:any)=>String(c.fecha).slice(0,10)).sort(),['2027-04-20','2027-04-27','2027-05-04','2027-05-11']);
  assert.equal((await desk('/recursos/citas','POST',{...semanal,hora:'17:00',repetir_meses:'semana',repetir_veces:'13'})).status,400);assert.equal((await desk('/recursos/citas','POST',{...semanal,hora:'17:00',repetir_meses:'2',repetir_veces:'3'})).status,400);
  const ana=(await desk('/invitados','POST',{...cita,nombre:'Ana Paz',telefono:'976900200',fecha:'2027-03-04'})).data.id_paciente;assert.equal((await desk(`/invitados/${ana}/registrar`,'POST',{...corto,nombre:'Ana',apellido:'Paz',dni:'71234597'})).status,200);
  // La base también lo exige: nadie queda registrado sin sus datos.
  await assert.rejects(db.execute('UPDATE pacientes SET invitado=0 WHERE id_paciente=?',[gone.id_paciente]));
  assert.ok((await admin('/actividad')).data.data.some((e:any)=>e.que==='Registró como paciente a Pedro Salas, que estaba en invitados'));
 }finally{server?.kill();await new Promise(r=>setTimeout(r,300));await testDb.drop();}
});
