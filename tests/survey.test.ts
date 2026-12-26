import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn,type ChildProcess} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import bcrypt from 'bcryptjs';
import {createTestDatabase} from './pg-test-db';
import {limpiar,resumir} from '../shared/survey';

test('la encuesta solo acepta sus propias opciones',()=>{
 assert.deepEqual(limpiar({nota:'Buena',eligio:['Está cerca','Está cerca'],local:{Baño:'Mala'}}),{nota:'Buena',eligio:['Está cerca'],local:{Baño:'Mala'}});
 for(const mala of [{nota:'Excelente'},{nombre:'Ana'},{eligio:'Está cerca'},{local:{Cocina:'Mala'}},{constructor:'x'},null,[]])assert.equal(limpiar(mala),null,JSON.stringify(mala));
});
test('el resumen cuenta solo a quien contestó y titula bien',()=>{
 const r=resumir([{nota:'Buena',conocio:'Me recomendaron',local:{Baño:'Mala',Limpieza:'Buena'}},{nota:'Mala',conocio:'Me recomendaron',local:{Limpieza:'Buena'}},{nota:'Muy buena',espera:'Más de 30 min'}]),t=(k:string)=>r.find(g=>g.clave===k)!;
 assert.equal(t('nota').titulo,'2 de 3 salieron contentos');assert.equal(t('conocio').titulo,'2 llegaron por recomendación');assert.equal(t('conocio').barras[0].de,2);
 assert.equal(t('local').titulo,'El baño es lo más flojo del local');assert.deepEqual(t('local').barras,[{texto:'Limpieza',n:2,de:2},{texto:'Baño',n:0,de:1}]);
 assert.equal(t('espera').titulo,'1 esperó más de 15 minutos');assert.equal(t('precio'),undefined);assert.deepEqual(resumir([]),[]);
});
test('Encuesta: enlace con clave, sin sesión, anónima, sin duplicados y solo para Administrador',async()=>{
 const testDb=await createTestDatabase('dentino_validation_enc_'+Date.now()),db=testDb.db,base='http://127.0.0.1:3118';let server:ChildProcess|undefined;
 try{
  const password='DentinoValidation_10!',hash=await bcrypt.hash(password,4);
  for(const [id,rol] of [[1,'Administrador'],[2,'Doctor'],[3,'Recepcionista']])await db.execute("INSERT INTO usuarios(id_usuario,nombre,apellido,dni,direccion,telefono,correo,contrasena,rol,turno,estado) VALUES (?,'Prueba','Aislada',?,'Validación','999999999',?,?,?,'Mañana','Activo')",[id,String(70000000+Number(id)),`u${id}@validation.local`,hash,rol]);
  let output='';server=spawn(process.execPath,['--import','tsx','server/index.ts'],{env:{...process.env,DATABASE_URL:testDb.url,PORT:'3118',NODE_ENV:'test',APP_ORIGIN:base},stdio:['ignore','pipe','pipe']});
  server.stdout?.on('data',b=>output+=b);server.stderr?.on('data',b=>output+=b);
  let up=false;for(let i=0;i<300&&!up;i++){up=await fetch(base+'/api/health').then(r=>r.ok).catch(()=>false);if(!up)await new Promise(r=>setTimeout(r,100));}assert.ok(up,output);
  const client=async(id=0)=>{let cookie='',csrf='';const call=async(url:string,method='GET',body?:unknown)=>{const r=await fetch(base+'/api'+url,{method,headers:{Cookie:cookie,'Content-Type':'application/json','X-CSRF-Token':csrf},body:body===undefined?undefined:JSON.stringify(body)});const set=r.headers.getSetCookie();if(set.length)cookie=set.map(c=>c.split(';')[0]).join('; ');const data:any=await r.json();if(data?.csrf)csrf=data.csrf;return {status:r.status,data};};
   await call('/auth/me');if(id){assert.equal((await call('/auth/login','POST',{correo:`u${id}@validation.local`,contrasena:password})).status,200);await call('/auth/me');}return call;};
  const [tablet,admin,doctor,desk]=await Promise.all([client(),client(1),client(2),client(3)]);
  // Sin enlace creado, ni una clave vacía sirve.
  assert.equal((await tablet('/publico/encuesta/abrir','POST',{clave:''})).status,403);
  for(const other of [doctor,desk]){assert.equal((await other('/opiniones')).status,403);assert.equal((await other('/opiniones/enlace','POST',{})).status,403);}
  const clave=(await admin('/opiniones/enlace','POST',{})).data.clave;assert.match(clave,/^[0-9a-f]{24}$/);assert.equal((await admin('/opiniones/enlace','POST',{})).data.clave,clave);
  assert.ok(!JSON.stringify((await tablet('/publico')).data).includes(clave)&&!JSON.stringify((await admin('/configuracion')).data).includes(clave),'la clave no se publica');
  assert.deepEqual((await tablet('/publico/encuesta/abrir','POST',{clave})).data.doctores,[{id:2,nombre:'Prueba Aislada'}]);
  const envio=randomUUID(),una={clave,envio,respuestas:{nota:'Mala',espera:'Más de 30 min'},id_doctor:2,gusto:'',idea:'Avisen los retrasos',local:'Un perchero'};
  assert.equal((await tablet('/publico/encuesta','POST',una)).status,201);assert.equal((await tablet('/publico/encuesta','POST',una)).status,201);
  assert.equal((await tablet('/publico/encuesta','POST',{clave,envio:randomUUID(),solo_idea:true,idea:'Atiendan los domingos',id_doctor:2})).status,201);
  for(const bad of [{clave:'0'.repeat(24)},{respuestas:{}},{respuestas:{nota:'Otra'}},{id_doctor:3},{envio:'x'},{idea:'a'.repeat(1001)},{solo_idea:true,idea:' '}])assert.ok([400,403].includes((await tablet('/publico/encuesta','POST',{...una,envio:randomUUID(),...bad})).status),JSON.stringify(bad));
  const seen=(await admin('/opiniones')).data;assert.equal(seen.encuestas,1);assert.equal(seen.ideas,1);assert.equal(seen.resultados[0].titulo,'0 de 1 salieron contentos');
  assert.deepEqual(seen.comentarios.map((c:any)=>[c.nota,c.idea,c.doctor,c.revisada]),[[null,'Atiendan los domingos',null,0],['Mala','Avisen los retrasos','Prueba Aislada',0]]);assert.match(seen.comentarios[0].semana,/^\d{4}-\d{2}-\d{2}$/);
  assert.equal((await admin('/opiniones/'+seen.comentarios[0].id+'/revisada','POST',{revisada:true})).status,200);assert.equal((await admin('/opiniones')).data.comentarios[0].revisada,1);
  // Lo guardado no permite saber quién contestó.
  const [columns]=await db.query("SELECT column_name c FROM information_schema.columns WHERE table_name='encuestas' ORDER BY ordinal_position");assert.deepEqual(columns.map(x=>x.c),['id_encuesta','envio','fecha','solo_idea','respuestas','id_doctor','gusto','idea','local','revisada']);
  const [log]=await db.query("SELECT COUNT(*) n FROM dentino_audit WHERE modulo LIKE '%encuesta%'");assert.equal(Number(log[0].n),0);
  // Renovar el enlace deja fuera al anterior.
  assert.notEqual((await admin('/opiniones/enlace','POST',{renovar:true})).data.clave,clave);assert.equal((await tablet('/publico/encuesta','POST',{...una,envio:randomUUID()})).status,403);
 }finally{server?.kill();await new Promise(r=>setTimeout(r,300));await testDb.drop();}
});
