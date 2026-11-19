import {describe,test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import mysql from 'mysql2/promise';
import bcrypt from 'bcryptjs';
import ExcelJS from 'exceljs';
import fs from 'node:fs';
import 'dotenv/config';
// Solo módulos sin conexión aquí: server/db.ts crea el pool al importarse y debe apuntar a la base aislada.
import {resumir,type MovimientoCaja} from '../shared/cash-core.js';
import {normalizeMethod} from '../shared/payment-methods.js';

// Servicio de caja, informe de ventas diario (prueba de aceptación con las filas del Excel original del 12 al 14/10/2026)
// y pagos al personal. Todo corre en una base aislada con la estructura de dentino_db; la base real no se toca.

const mov=(p:Partial<MovimientoCaja>):MovimientoCaja=>({id_movimiento:1,id_cierre:1,tipo:'Ingreso',fecha:'2026-10-12',hora:'09:00',metodo:'EFECTIVO',metodo_original:'Efectivo',monto:0,descuento:0,paciente:null,categoria:null,descripcion:null,servicio:null,...p});

test('normalizeMethod: espacios, mayúsculas y tildes',()=>{
 assert.equal(normalizeMethod('YAPE '),'YAPE');assert.equal(normalizeMethod('Efectivo'),'EFECTIVO');assert.equal(normalizeMethod(' transferencia'),'TRANSFERENCIA');assert.equal(normalizeMethod('Tárjeta'),'TARJETA');assert.equal(normalizeMethod(''),'SIN MÉTODO');
});

test('resumir: totales por día, por método, saldo y efectivo disponible (sin errores de redondeo)',()=>{
 const r=resumir([
  mov({fecha:'2026-10-12',metodo:'YAPE',monto:0.1}),mov({fecha:'2026-10-12',metodo:'YAPE',monto:0.2}),mov({fecha:'2026-10-12',metodo:'EFECTIVO',monto:50}),
  mov({fecha:'2026-10-13',metodo:'EFECTIVO',monto:20.9}),mov({fecha:'2026-10-13',tipo:'Egreso',metodo:'EFECTIVO',monto:30}),mov({fecha:'2026-10-13',tipo:'Egreso',metodo:'YAPE',monto:5})
 ],100);
 assert.equal(r.ingresos,71.2);assert.equal(r.egresos,35);assert.equal(r.saldo,136.2);
 assert.equal(r.efectivo_disponible,140.9);// 100 + 50 + 20.90 − 30
 assert.deepEqual(r.ingresos_por_metodo,{YAPE:0.3,EFECTIVO:70.9});assert.deepEqual(r.metodos,['YAPE','EFECTIVO']);
 assert.deepEqual(r.dias.map(d=>[d.fecha,d.ingresos,d.egresos,d.cobros]),[['2026-10-12',50.3,0,3],['2026-10-13',20.9,35,1]]);
});

// Filas del Excel «Informe de ventas diario» (hoja Datos de ventas). El método se guarda tal como venía ("YAPE ")
// o como lo guarda el sistema ("Yape") para probar la normalización.
const excel:[string,string,string,number][]=[
 ['2026-10-12','YAPE ','JHON QUISPE',20],['2026-10-12','EFECTIVO ','MAYTE YARASCA',20],['2026-10-12','Yape','MARIANA CISNEROS',260],['2026-10-12','Efectivo','MAYTE YARASCA',290],['2026-10-12','EFECTIVO ','SAMUEL YARASCA',20],
 ['2026-10-13','EFECTIVO ','SAMUEL YARASCA',230],['2026-10-13','YAPE ','HITONY',20],['2026-10-13','Efectivo','INES',20],['2026-10-13','EFECTIVO ','MAYTE YARASCA',14],['2026-10-13','Yape','RUTH',170],['2026-10-13','EFECTIVO ','TEOFILA',26],['2026-10-13','EFECTIVO ','KARLA PARTIDA',30],['2026-10-13','EFECTIVO ','INES',20],['2026-10-13','YAPE ','INES',200],['2026-10-13','EFECTIVO ','RUTH',20],['2026-10-13','YAPE ','WILLIAM',20],['2026-10-13','YAPE ','LUIS',40],
 ['2026-10-14','YAPE ','JAVIER',1030],['2026-10-14','YAPE ','HILTON',20],['2026-10-14','Yape','GAELA',20],['2026-10-14','EFECTIVO ','LEYDI SANCHEZ',50],['2026-10-14','Efectivo','LUIS',100],['2026-10-14','YAPE ','LUIS',54],['2026-10-14','YAPE ','HITONY',150],['2026-10-14','YAPE ','GAELA',100],['2026-10-14','YAPE ','GAELA',30],
 // «PAGO CONTROL DE ORTODONCIA – DEL VIERNES 16/10»: aparece en el bloque del 12/10 del Excel pero el cobro es del 16/10.
 ['2026-10-16','YAPE ','KIRA POLO',150],['2026-10-16','Tarjeta','SANDY VARGAS',156]
];

describe('Caja, informe de ventas y pagos al personal (base aislada)',()=>{
 const name='dentino_caja_'+Date.now();
 let root:mysql.Connection,server:ReturnType<typeof spawn>|undefined;
 let cash:typeof import('../server/cash-summary.js'),reports:typeof import('../server/excel-reports.js'),staff:typeof import('../server/staff-payments.js'),dbm:typeof import('../server/db.js');
 const admin={id_usuario:1,ip:'127.0.0.1'};
 const q=async(sql:string,params:any[]=[])=>(await root.query(sql,params))[0] as any[];
 let openCash=0;

 before(async()=>{
  root=await mysql.createConnection({host:process.env.DB_HOST,port:Number(process.env.DB_PORT),user:process.env.DB_USER,password:process.env.DB_PASSWORD});
  await root.query('CREATE DATABASE `'+name+'` CHARACTER SET utf8mb4');
  const [tables]:any=await root.query('SHOW FULL TABLES FROM `'+process.env.DB_NAME+'` WHERE Table_type="BASE TABLE"');
  await root.query('USE `'+name+'`');await root.query('SET FOREIGN_KEY_CHECKS=0');
  for(const t of tables){const table=Object.values(t)[0] as string;const [create]:any=await root.query('SHOW CREATE TABLE `'+process.env.DB_NAME+'`.`'+table+'`');await root.query(create[0]['Create Table']);}
  await root.query('SET FOREIGN_KEY_CHECKS=1');
  const hash=(await bcrypt.hash('CajaPrueba_10!',10)).replace('$2b$','$2y$');
  for(const [id,rol,estado,nombre] of [[1,'Administrador','Activo','Ana'],[3,'Recepcionista','Activo','Rita'],[5,'Doctor','Activo','Eva'],[6,'Doctor','Inactivo','Iván']])
   await root.execute('INSERT INTO usuarios(id_usuario,nombre,apellido,dni,direccion,telefono,correo,contrasena,rol,turno,estado) VALUES (?,?,"Prueba",?,"-","999999999",?,?,?,"Mañana",?)',[id,nombre,String(80000000+Number(id)),`u${id}@caja.local`,hash,rol,estado]);
  process.env.DB_NAME=name;// db.ts crea el pool al importarse: debe apuntar a la base aislada.
  dbm=await import('../server/db.js');
  assert.equal((await dbm.rows('SELECT DATABASE() db'))[0].db,name,'Las pruebas deben usar la base aislada');
  await (await import('../server/migrate.js')).migrate();
  cash=await import('../server/cash-summary.js');reports=await import('../server/excel-reports.js');staff=await import('../server/staff-payments.js');
  // Fixture del Excel: una caja cerrada por día y un paciente por nombre.
  const patients=new Map<string,number>();
  for(const [fecha,metodo,paciente,monto] of excel){
   if(!patients.has(paciente)){const [first,...rest]=paciente.split(' ');const [r]:any=await root.execute('INSERT INTO pacientes(nombre,apellido,dni,fecha_nacimiento,sexo,telefono,direccion) VALUES (?,?,?,"1990-01-01","Otro","999","-")',[first,rest.join(' ')||'-',String(70000000+patients.size)]);patients.set(paciente,r.insertId);}
   const caja=Number(fecha.slice(8))+100;await root.execute('INSERT IGNORE INTO caja_cierres(id_cierre,id_usuario_caja,fecha_apertura,monto_apertura,estado) VALUES (?,1,?,0,"Cerrada")',[caja,fecha+' 08:00:00']);
   await root.execute('INSERT INTO caja_movimientos(id_cierre,tipo_movimiento,monto,metodo_pago,descripcion,fecha_movimiento,id_paciente) VALUES (?,"Ingreso",?,?,?,?,?)',[caja,monto,metodo,'Cobro',`${fecha} ${String(9+Math.floor(Math.random()*9)).padStart(2,'0')}:30:00`,patients.get(paciente)]);
  }
  // Un cobro anulado del 12/10 (no debe sumar), un egreso del 13/10 y un cobro del 15/10 a las 00:00 (fuera del rango 12–14).
  await root.execute('INSERT INTO caja_movimientos(id_cierre,tipo_movimiento,monto,metodo_pago,descripcion,fecha_movimiento,anulado,motivo_anulacion) VALUES (112,"Ingreso",999,"Yape","Anulado","2026-10-12 23:59:59",1,"Prueba")');
  await root.execute('INSERT INTO caja_movimientos(id_cierre,tipo_movimiento,id_categoria_mov,monto,metodo_pago,descripcion,fecha_movimiento) VALUES (113,"Egreso",(SELECT id_categoria FROM categorias_movimientos WHERE nombre_categoria="Pago al personal"),40,"Efectivo","Movilidad","2026-10-13 18:00:00")');
  await root.execute('INSERT INTO caja_cierres(id_cierre,id_usuario_caja,fecha_apertura,monto_apertura,estado) VALUES (115,1,"2026-10-15 00:00:00",0,"Cerrada")');
  await root.execute('INSERT INTO caja_movimientos(id_cierre,tipo_movimiento,monto,metodo_pago,descripcion,fecha_movimiento) VALUES (115,"Ingreso",500,"Efectivo","Fuera de rango","2026-10-15 00:00:00")');
  // Caja abierta para los pagos al personal: 300 en efectivo y 200 por Yape.
  const [open]:any=await root.execute('INSERT INTO caja_cierres(id_usuario_caja,monto_apertura,estado) VALUES (1,0,"Abierta")');openCash=open.insertId;
  await root.execute('INSERT INTO caja_movimientos(id_cierre,tipo_movimiento,monto,metodo_pago,descripcion) VALUES (?,"Ingreso",300,"Efectivo","Cobro"),(?,"Ingreso",200,"Yape","Cobro")',[openCash,openCash]);
 });

 after(async()=>{server?.kill();await dbm?.pool.end().catch(()=>{});await root.query('DROP DATABASE IF EXISTS `'+name+'`');await root.end();});

 test('migración 20261119_pagos_personal: tabla, categoría y serie PER registradas',async()=>{
  assert.equal((await q('SELECT COUNT(*) n FROM dentino_migrations WHERE version="20261119_pagos_personal"'))[0].n,1);
  assert.equal((await q('SELECT COUNT(*) n FROM categorias_movimientos WHERE nombre_categoria="Pago al personal" AND tipo_movimiento="Egreso"'))[0].n,1);
  assert.equal((await q('SELECT ultimo FROM comprobantes_correlativos WHERE tipo_comprobante="Recibo de pago" AND serie="PER"'))[0].ultimo,0);
  await (await import('../server/migrate.js')).migrate();// idempotente
  assert.equal((await q('SELECT COUNT(*) n FROM categorias_movimientos WHERE nombre_categoria="Pago al personal"'))[0].n,1);
 });

 test('servicio de caja: excluye anulados, respeta los extremos del rango y normaliza el método',async()=>{
  const r=await cash.calcularResumenCaja({desde:'2026-10-12',hasta:'2026-10-14'});
  assert.ok(r.movimientos.every(m=>m.fecha>='2026-10-12'&&m.fecha<='2026-10-14'));
  assert.ok(!r.movimientos.some(m=>m.monto===999||m.monto===500));
  assert.deepEqual(Object.keys(r.ingresos_por_metodo),['YAPE','EFECTIVO']);
  assert.equal(r.egresos,40);assert.equal(r.saldo,r.ingresos-40);
  await assert.rejects(cash.calcularResumenCaja({desde:'2026-10-14',hasta:'2026-10-12'}),RangeError);
  await assert.rejects(cash.calcularResumenCaja({desde:'2026-02-30',hasta:'2026-03-01'}),RangeError);
  const byCash=await cash.calcularResumenCaja({id_cierre:112});
  assert.equal(byCash.ingresos,610);assert.equal(byCash.saldo,610);
 });

 test('ACEPTACIÓN: subtotales del 12, 13 y 14/10/2026 iguales al Excel original',async()=>{
  const r=await cash.calcularResumenCaja({desde:'2026-10-12',hasta:'2026-10-14'});
  const sub=Object.fromEntries(r.dias.map(d=>[d.fecha,{YAPE:d.ingresos_por_metodo.YAPE,EFECTIVO:d.ingresos_por_metodo.EFECTIVO}]));
  assert.deepEqual(sub,{'2026-10-12':{YAPE:280,EFECTIVO:330},'2026-10-13':{YAPE:450,EFECTIVO:360},'2026-10-14':{YAPE:1404,EFECTIVO:150}});
  // El cobro de 150 de Kira Polo («del viernes 16/10») cae en el 16/10, no en el 12/10.
  const kira=(await cash.calcularResumenCaja({desde:'2026-10-16',hasta:'2026-10-16'})).movimientos.find(m=>m.paciente?.startsWith('KIRA'));
  assert.equal(kira?.fecha,'2026-10-16');assert.equal(kira?.monto,150);
 });

 test('ACEPTACIÓN: el Excel generado tiene las tres hojas, montos numéricos y los mismos subtotales',async()=>{
  const spec=await reports.ventasDiarias('2026-10-12','2026-10-14');
  const wb=new ExcelJS.Workbook();await wb.xlsx.load(Buffer.from(await reports.buildWorkbook(spec).xlsx.writeBuffer()) as any);
  assert.deepEqual(wb.worksheets.map(w=>w.name),['Datos de ventas','Informe de ventas','Egresos']);
  const ws=wb.getWorksheet('Datos de ventas')!;
  let headerRow=0;ws.eachRow((row,n)=>{if(row.getCell(1).value==='FECHA')headerRow=n;});
  const headers=(ws.getRow(headerRow).values as any[]).slice(1);
  assert.deepEqual(headers,['FECHA','HORA','MEDIO DE PAGO','PACIENTE','MONTO','TOTAL','TOTAL YAPE','TOTAL EN EFECTIVO']);// sin TARJETA ni TRANSFERENCIA en este rango
  const subtotals:[number,number][]=[];let cobros=0;
  ws.eachRow((row,n)=>{if(n<=headerRow)return;const label=String(row.getCell(4).value||'');if(label.startsWith('SUBTOTAL')){assert.equal(typeof row.getCell(7).value,'number');subtotals.push([row.getCell(7).value as number,row.getCell(8).value as number]);}else{cobros++;assert.equal(typeof row.getCell(6).value,'number');assert.ok(['YAPE','EFECTIVO'].includes(String(row.getCell(3).value)));assert.ok(row.getCell(1).value instanceof Date);}});
  assert.deepEqual(subtotals,[[280,330],[450,360],[1404,150]]);
  assert.equal(cobros,26);
  const summary=wb.getWorksheet('Informe de ventas')!;const totals:any[]=[];summary.eachRow(row=>{const v=row.values as any[];if(typeof v[3]==='number')totals.push(v.slice(1));});
  assert.deepEqual(totals.map(t=>t.slice(1)),[[5,280,330,610],[12,450,360,810],[9,1404,150,1554],[26,2134,840,2974]]);
  const egresos:any[]=[];wb.getWorksheet('Egresos')!.eachRow(row=>{const v=row.values as any[];if(typeof v[6]==='number')egresos.push([v[3],v[6]]);});
  assert.deepEqual(egresos,[['Pago al personal',40],[undefined,40]]);
 });

 test('Excel: TARJETA aparece solo si hay cobros con tarjeta en el rango',async()=>{
  const spec=await reports.ventasDiarias('2026-10-16','2026-10-16');
  assert.deepEqual(spec.sheets[0].columns.map(c=>c.header),['FECHA','HORA','MEDIO DE PAGO','PACIENTE','MONTO','TOTAL','TOTAL YAPE','TOTAL EN EFECTIVO','TOTAL TARJETA']);
  const sub=spec.sheets[0].rows.find(r=>r.kind==='subtotal')!.values;
  assert.equal(sub.t_YAPE,150);assert.equal(sub.t_EFECTIVO,0);assert.equal(sub.t_TARJETA,156);
 });

 describe('pagos al personal',()=>{
  const efectivo=async()=>(await cash.calcularResumenCaja({id_cierre:openCash})).efectivo_disponible;
  let first=0;

  test('registro: egreso, pago y recibo PER en una sola transacción',async()=>{
   const r=await staff.registrarPagoPersonal({id_empleado:5,concepto:'Adelanto',monto:100,metodo_pago:'Efectivo',observaciones:'Quincena'},admin);
   assert.equal(r.repetido,false);first=r.id_pago_personal;
   const p=await staff.detallePagoPersonal(first);
   assert.equal(p.empleado,'Eva Prueba');assert.equal(p.concepto,'Adelanto');assert.equal(p.monto,100);assert.equal(p.estado,'Vigente');
   assert.equal(p.tipo_comprobante,'Recibo de pago');assert.equal(p.serie,'PER');assert.equal(p.correlativo,1);assert.equal(p.comprobante,'PER-00000001');
   const m=(await q('SELECT * FROM caja_movimientos WHERE id_movimiento=?',[p.id_movimiento]))[0];
   assert.equal(m.tipo_movimiento,'Egreso');assert.equal(m.id_cierre,openCash);assert.equal(m.descripcion,'Pago al personal: Adelanto - Eva Prueba');assert.match(m.clave_pago,/^PERSONAL-[0-9a-f-]{36}$/);
   assert.equal((await q('SELECT nombre_categoria FROM categorias_movimientos WHERE id_categoria=?',[m.id_categoria_mov]))[0].nombre_categoria,'Pago al personal');
   assert.equal((await q('SELECT COUNT(*) n FROM dentino_audit WHERE modulo="pagos_personal" AND registro=? AND accion="registrar"',[first]))[0].n,1);
   assert.equal(await efectivo(),200);
  });

  test('regla del efectivo: no se paga más efectivo del que hay en caja; otros medios no se limitan',async()=>{
   const before=(await q('SELECT COUNT(*) n FROM pagos_personal'))[0].n;
   await assert.rejects(staff.registrarPagoPersonal({id_empleado:5,concepto:'Sueldo',monto:200.01,metodo_pago:'Efectivo'},admin),{status:409});
   assert.equal((await q('SELECT COUNT(*) n FROM pagos_personal'))[0].n,before);// nada quedó a medias
   const yape=await staff.registrarPagoPersonal({id_empleado:5,concepto:'Sueldo',monto:900,metodo_pago:'Yape'},admin);
   assert.equal((await staff.detallePagoPersonal(yape.id_pago_personal)).correlativo,2);
   const exact=await staff.registrarPagoPersonal({id_empleado:5,concepto:'Bono',monto:200,metodo_pago:'Efectivo'},admin);// exactamente lo disponible
   assert.equal(await efectivo(),0);
   await staff.anularPagoPersonal(exact.id_pago_personal,'Prueba de saldo',admin);
   assert.equal(await efectivo(),200);
  });

  test('validaciones: empleado inactivo, concepto, monto y método',async()=>{
   await assert.rejects(staff.registrarPagoPersonal({id_empleado:6,concepto:'Sueldo',monto:10,metodo_pago:'Yape'},admin),{status:409});
   await assert.rejects(staff.registrarPagoPersonal({id_empleado:999,concepto:'Sueldo',monto:10,metodo_pago:'Yape'},admin),{status:404});
   await assert.rejects(staff.registrarPagoPersonal({id_empleado:5,concepto:'Gratificación',monto:10,metodo_pago:'Yape'},admin),{status:400});
   for(const monto of [0,-5,10.001,'abc'])await assert.rejects(staff.registrarPagoPersonal({id_empleado:5,concepto:'Sueldo',monto,metodo_pago:'Yape'},admin),{status:400});
   await assert.rejects(staff.registrarPagoPersonal({id_empleado:5,concepto:'Sueldo',monto:10,metodo_pago:'Bitcoin'},admin),{status:400});
  });

  test('idempotencia: la misma clave no duplica el pago ni el recibo',async()=>{
   const clave='11111111-2222-4333-8444-555555555555';
   const a=await staff.registrarPagoPersonal({id_empleado:5,concepto:'Comisión',monto:15,metodo_pago:'Plin',clave},admin);
   const b=await staff.registrarPagoPersonal({id_empleado:5,concepto:'Comisión',monto:15,metodo_pago:'Plin',clave},admin);
   assert.equal(b.repetido,true);assert.equal(b.id_pago_personal,a.id_pago_personal);
   await assert.rejects(staff.registrarPagoPersonal({id_empleado:5,concepto:'Comisión',monto:16,metodo_pago:'Plin',clave},admin),{status:409});
   assert.equal((await q('SELECT COUNT(*) n FROM caja_movimientos WHERE clave_pago=?',['PERSONAL-'+clave]))[0].n,1);
  });

  test('correlativo: pagos simultáneos reciben números distintos y consecutivos',async()=>{
   const done=await Promise.all(Array.from({length:6},()=>staff.registrarPagoPersonal({id_empleado:5,concepto:'Otro',monto:1,metodo_pago:'Transferencia'},admin)));
   const numbers=(await Promise.all(done.map(d=>staff.detallePagoPersonal(d.id_pago_personal)))).map(p=>p.correlativo).sort((a,b)=>a-b);
   assert.equal(new Set(numbers).size,6);
   for(let i=1;i<numbers.length;i++)assert.equal(numbers[i],numbers[i-1]+1);
   assert.equal((await q('SELECT ultimo FROM comprobantes_correlativos WHERE tipo_comprobante="Recibo de pago" AND serie="PER"'))[0].ultimo,numbers.at(-1));
  });

  test('anulación: marca pago y egreso, conserva el recibo y lo audita; no se anula dos veces',async()=>{
   await assert.rejects(staff.anularPagoPersonal(first,'no',admin),{status:400});
   await staff.anularPagoPersonal(first,'Error de digitación',admin);
   const p=await staff.detallePagoPersonal(first);
   assert.equal(p.estado,'Anulado');assert.equal(p.motivo_anulacion,'Error de digitación');assert.equal(p.anulado_por,'Ana Prueba');assert.ok(p.fecha_anulacion);
   assert.equal(p.comprobante,'PER-00000001');// el número se conserva
   const m=(await q('SELECT anulado,motivo_anulacion,anulado_por,fecha_anulacion FROM caja_movimientos WHERE id_movimiento=?',[p.id_movimiento]))[0];
   assert.equal(m.anulado,1);assert.equal(m.motivo_anulacion,'Error de digitación');assert.equal(m.anulado_por,1);assert.ok(m.fecha_anulacion);
   assert.equal((await q('SELECT COUNT(*) n FROM dentino_audit WHERE modulo="pagos_personal" AND registro=? AND accion="anular"',[first]))[0].n,1);
   assert.equal(await efectivo(),300);
   await assert.rejects(staff.anularPagoPersonal(first,'Otra vez',admin),{status:409});
   const next=await staff.registrarPagoPersonal({id_empleado:5,concepto:'Otro',monto:1,metodo_pago:'Yape'},admin);
   assert.ok((await staff.detallePagoPersonal(next.id_pago_personal)).correlativo>1);// no reutiliza el 1
  });

  test('historial por empleado y totales del período (solo pagos vigentes)',async()=>{
   const today=new Date().toLocaleDateString('en-CA');
   const h=await staff.listarPagosPersonal({id_empleado:5,desde:today,hasta:today});
   assert.ok(h.pagos.length>=10);assert.ok(h.pagos.every(p=>p.id_empleado===5));
   const vigentes=h.pagos.filter(p=>!p.anulado).reduce((s,p)=>s+Math.round(p.monto*100),0)/100;
   assert.equal(h.totales.total,vigentes);assert.equal(h.totales.anulados,2);
   assert.equal(h.totales.por_concepto.Sueldo,900);assert.equal(h.totales.por_concepto.Adelanto,undefined);
   assert.equal((await staff.listarPagosPersonal({id_empleado:6})).pagos.length,0);
  });

  test('HTTP: Excel, pagos al personal y permisos por rol',async()=>{
   server=spawn(process.execPath,['--import','tsx','server/index.ts'],{cwd:process.cwd(),env:{...process.env,DB_NAME:name,PORT:'3102',NODE_ENV:'test',API_RATE_LIMIT:'5000',APP_ORIGIN:'http://127.0.0.1:3102',SMTP_HOST:'',SMTP_FROM:''},stdio:['ignore','pipe','pipe']});
   let output='';server.stdout?.on('data',b=>output+=b);server.stderr?.on('data',b=>output+=b);
   let up=false;for(let i=0;i<300&&!up;i++){try{up=(await fetch('http://127.0.0.1:3102/api/health')).ok;}catch{await new Promise(r=>setTimeout(r,100));}}
   assert.ok(up,'La API no inició: '+output);
   const client=async(correo:string)=>{let cookie='',csrf='';const call=async(url:string,method='GET',body?:any)=>{const r=await fetch('http://127.0.0.1:3102'+url,{method,headers:{Cookie:cookie,'Content-Type':'application/json','X-CSRF-Token':csrf},body:body===undefined?undefined:JSON.stringify(body)});const set=r.headers.getSetCookie();if(set.length)cookie=set.map(c=>c.split(';')[0]).join('; ');const type=r.headers.get('content-type')||'';const data:any=type.includes('json')?await r.json():await r.arrayBuffer();if(data?.csrf)csrf=data.csrf;return {status:r.status,data,type};};await call('/api/auth/me');assert.equal((await call('/api/auth/login','POST',{correo,contrasena:'CajaPrueba_10!'})).status,200);await call('/api/auth/me');return call;};
   const adm=await client('u1@caja.local'),rec=await client('u3@caja.local');
   const xlsx=await adm('/api/reportes/ventas-diarias.xlsx?desde=2026-10-12&hasta=2026-10-14');
   assert.equal(xlsx.status,200);assert.match(xlsx.type,/spreadsheetml/);assert.ok((xlsx.data as ArrayBuffer).byteLength>1000);
   assert.equal((await adm('/api/reportes/ventas-diarias.xlsx?desde=2026-10-14&hasta=2026-10-12')).status,400);
   assert.equal((await rec('/api/reportes/ventas-diarias.xlsx?desde=2026-10-12&hasta=2026-10-14')).status,403);
   const caja=await adm('/api/caja');assert.equal(caja.status,200);assert.equal(caja.data.resumen.efectivo_disponible,300);assert.equal(caja.data.balance,caja.data.resumen.saldo);
   const created=await adm('/api/caja/personal','POST',{id_empleado:5,concepto:'Bono',monto:20,metodo_pago:'Efectivo',clave:'99999999-2222-4333-8444-555555555555'});
   assert.equal(created.status,201,JSON.stringify(created.data));assert.equal(created.data.pago.serie,'PER');
   assert.equal((await rec('/api/caja/personal','POST',{id_empleado:5,concepto:'Bono',monto:20,metodo_pago:'Yape'})).status,403);
   assert.equal((await rec('/api/caja/personal')).status,403);
   assert.equal((await adm('/api/caja/personal/'+created.data.id_pago_personal)).data.comprobante,created.data.pago.comprobante);
   assert.equal((await adm('/api/recursos/comprobantes/'+created.data.pago.id_comprobante,'DELETE')).status,409);
   assert.equal((await adm('/api/caja/personal/'+created.data.id_pago_personal+'/anular','POST',{motivo:'Prueba HTTP'})).data.pago.estado,'Anulado');
  });

  test('sin caja abierta no se paga; anular con la caja cerrada recalcula su saldo de cierre',async()=>{
   const p=await staff.registrarPagoPersonal({id_empleado:5,concepto:'Otro',monto:50,metodo_pago:'Efectivo'},admin);
   const saldo=(await cash.calcularResumenCaja({id_cierre:openCash})).saldo;
   await q('UPDATE caja_cierres SET estado="Cerrada",monto_cierre_calculado=? WHERE id_cierre=?',[saldo,openCash]);
   await assert.rejects(staff.registrarPagoPersonal({id_empleado:5,concepto:'Otro',monto:1,metodo_pago:'Yape'},admin),{status:409});
   await staff.anularPagoPersonal(p.id_pago_personal,'Caja ya cerrada',admin);
   assert.equal(Number((await q('SELECT monto_cierre_calculado c FROM caja_cierres WHERE id_cierre=?',[openCash]))[0].c),saldo+50);
  });
 });

 describe('importación de ventas desde Excel',()=>{
  // Mismo formato que el «Informe de ventas diario» original (cabecera en la fila 8, columna B), con fechas de 2025
  // para no mezclarse con el resto de la base de prueba.
  const Y=(iso:string)=>iso.replace('2026-','2025-');
  let imp:typeof import('../server/sales-import.js');
  let file:Buffer;const rowOf:Record<string,number>={};
  before(async()=>{
   imp=await import('../server/sales-import.js');
   const wb=new ExcelJS.Workbook();const ws=wb.addWorksheet('Datos de ventas');
   ws.getCell('B2').value='VENTAS CAJA DENTAL DENTINO ';
   ws.getRow(8).values=[null,'FECHA','HORA','MEDIO DE PAGO ','PACIENTE','Columna3','Columna1','MONTO','TOTAL','TOTAL2','TOTAL3','TOTAL YAPE','TOTAL EN EFECTIVO '] as any;
   let n=9;const add=(values:any[])=>{ws.getRow(n).values=[null,...values];return n++;};
   const day=(d:string)=>excel.filter(([f,,p])=>f===d&&p!=='KIRA POLO');
   for(const [d,yape,cash] of [['2026-10-12',280,330],['2026-10-13',450,360],['2026-10-14',1404,150]] as [string,number,number][]){
    for(const [f,m,p,monto] of day(d)){const r=add([new Date(Y(f)+'T00:00:00Z'),null,m,p,null,null,p==='SAMUEL YARASCA'&&f==='2026-10-12'?'s/20.00':monto,monto]);rowOf[p+f]=r;
     if(f==='2026-10-12'&&p==='MARIANA CISNEROS')rowOf.kira=add([new Date(Y(f)+'T00:00:00Z'),null,'YAPE ','KIRA POLO',null,null,150,150,null,null,'PAGO CONTROL DE ORTODONCIA','DEL VIERNES 16/10']);}
    add([null,null,null,null,null,null,null,null,null,null,yape,cash]);
   }
   rowOf.karla=rowOf['KARLA PARTIDA2026-10-13'];ws.getCell(rowOf.karla,12).value='PAGO BRASKET S/30.00 + S/150.00 CONTROL CAPTURA 09/10/26';
   rowOf.tarjera=add([new Date('2025-10-15T00:00:00Z'),null,'TARJERA','Nueva Paciente Importada',null,null,50,50]);
   add([null,null,null,null,null,null,'MIERCOLES','CAJA CHICA',null,null,33.7]);
   add([null,null,null,null,null,null,null,'LUNES']);
   add([new Date('2025-10-16T00:00:00Z')]);
   file=Buffer.from(await wb.xlsx.writeBuffer() as ArrayBuffer);
  });

  test('vista previa: concilia con los subtotales del Excel y no escribe nada',async()=>{
   const before=(await q('SELECT (SELECT COUNT(*) FROM caja_movimientos) m,(SELECT COUNT(*) FROM pacientes) p'))[0];
   const v=await imp.vistaPreviaVentas(file);
   const byDay=Object.fromEntries(v.dias.map(d=>[d.fecha,d]));
   assert.deepEqual(byDay['2025-10-12'].subtotales,{YAPE:280,EFECTIVO:330});assert.equal(byDay['2025-10-12'].coincide,true);
   assert.deepEqual(byDay['2025-10-13'].subtotales,{YAPE:450,EFECTIVO:360});assert.equal(byDay['2025-10-13'].coincide,true);
   assert.deepEqual(byDay['2025-10-14'].subtotales,{YAPE:1404,EFECTIVO:150});assert.equal(byDay['2025-10-14'].coincide,true);
   const kira=v.filas.find(f=>f.fila===rowOf.kira)!;assert.equal(kira.fecha,'2025-10-16');assert.equal(kira.movida,true);
   const karla=v.filas.find(f=>f.fila===rowOf.karla)!;assert.equal(karla.fecha,'2025-10-13');assert.equal(karla.movida,false);
   const tarjera=v.filas.find(f=>f.fila===rowOf.tarjera)!;assert.equal(tarjera.metodo,'Tarjeta');assert.ok(tarjera.avisos.some(a=>a.includes('TARJERA')));
   assert.equal(v.filas.find(f=>f.paciente==='SAMUEL YARASCA'&&f.fecha==='2025-10-12')!.monto,20);// MONTO «s/20.00»
   assert.ok(v.ignoradas.some(i=>i.texto.includes('CAJA CHICA')));assert.equal(v.resumen.con_error,0);
   assert.equal(v.resumen.nuevas,28);assert.equal(v.resumen.total_nuevas,610+810+1554+150+50);
   assert.ok(v.filas.find(f=>f.paciente==='MAYTE YARASCA')!.paciente_existente);// ya existe en la base (fixture)
   const after=(await q('SELECT (SELECT COUNT(*) FROM caja_movimientos) m,(SELECT COUNT(*) FROM pacientes) p'))[0];
   assert.deepEqual(after,before);
  });

  test('ajustes manuales: excluir una fila y cambiar su fecha o su medio de pago',async()=>{
   const v=await imp.vistaPreviaVentas(file,{excluir:[rowOf.tarjera],fechas:{[rowOf.kira]:'2025-10-12'},metodos:{[rowOf.karla]:'Yape'}});
   assert.equal(v.filas.find(f=>f.fila===rowOf.tarjera)!.estado,'excluida');assert.equal(v.resumen.nuevas,27);
   assert.equal(v.filas.find(f=>f.fila===rowOf.kira)!.fecha,'2025-10-12');
   assert.equal(v.dias.find(d=>d.fecha==='2025-10-12')!.coincide,false);// el usuario lo devolvió al 12/10: ya no cuadra
   assert.equal(v.filas.find(f=>f.fila===rowOf.karla)!.metodo,'Yape');
   await assert.rejects(imp.vistaPreviaVentas(file,{fechas:{[rowOf.kira]:'2025-02-30'}}),{status:400});
   await assert.rejects(imp.vistaPreviaVentas(file,{metodos:{[rowOf.kira]:'Bitcoin'}}),{status:400});
   await assert.rejects(imp.vistaPreviaVentas(Buffer.from('no es un excel')),{status:400});
  });

  test('importación: cobros en cajas cerradas por día, pacientes nuevos provisionales y subtotales iguales al Excel',async()=>{
   const patientsBefore=(await q('SELECT COUNT(*) n FROM pacientes'))[0].n;
   const r=await imp.importarVentas(file,{},admin);
   assert.equal(r.importadas,28);assert.equal(r.pacientes_creados,1);assert.equal(r.cajas,5);
   assert.equal((await q('SELECT COUNT(*) n FROM pacientes'))[0].n,patientsBefore+1);
   const created=(await q("SELECT nombre,apellido,dni FROM pacientes WHERE dni LIKE 'SIN-DNI-%'"))[0];
   assert.deepEqual([created.nombre,created.apellido,created.dni],['Nueva','Paciente Importada','SIN-DNI-00001']);
   const s=await cash.calcularResumenCaja({desde:'2025-10-12',hasta:'2025-10-16'});
   assert.deepEqual(s.dias.map(d=>[d.fecha,d.ingresos_por_metodo.YAPE??0,d.ingresos_por_metodo.EFECTIVO??0]),[['2025-10-12',280,330],['2025-10-13',450,360],['2025-10-14',1404,150],['2025-10-15',0,0],['2025-10-16',150,0]]);
   assert.equal(s.dias[3].ingresos_por_metodo.TARJETA,50);
   const cajas=await q("SELECT c.estado,c.monto_cierre_calculado,SUM(m.monto) s FROM caja_cierres c JOIN caja_movimientos m ON m.id_cierre=c.id_cierre WHERE m.clave_pago LIKE 'XLS-%' GROUP BY c.id_cierre");
   assert.equal(cajas.length,5);for(const c of cajas){assert.equal(c.estado,'Cerrada');assert.equal(Number(c.monto_cierre_calculado),Number(c.s));}
   const kira=(await q("SELECT DATE_FORMAT(m.fecha_movimiento,'%Y-%m-%d') fecha_movimiento,m.descripcion FROM caja_movimientos m JOIN pacientes p ON p.id_paciente=m.id_paciente WHERE p.nombre='KIRA' AND m.clave_pago LIKE 'XLS-%'"))[0];
   assert.ok(String(kira.fecha_movimiento).startsWith('2025-10-16'));assert.match(kira.descripcion,/fecha en el Excel: 12\/10\/2025/);assert.match(kira.descripcion,/DEL VIERNES 16\/10/);
   assert.equal((await q("SELECT COUNT(*) n FROM dentino_audit WHERE modulo='importacion_ventas' AND accion='importar'"))[0].n,1);
  });

  test('reimportar el mismo archivo no duplica cobros ni pacientes',async()=>{
   const before=(await q('SELECT (SELECT COUNT(*) FROM caja_movimientos) m,(SELECT COUNT(*) FROM pacientes) p,(SELECT COUNT(*) FROM caja_cierres) c'))[0];
   const v=await imp.vistaPreviaVentas(file);assert.equal(v.resumen.nuevas,0);assert.equal(v.resumen.importadas,28);
   const r=await imp.importarVentas(file,{},admin);assert.equal(r.importadas,0);
   assert.deepEqual((await q('SELECT (SELECT COUNT(*) FROM caja_movimientos) m,(SELECT COUNT(*) FROM pacientes) p,(SELECT COUNT(*) FROM caja_cierres) c'))[0],before);
  });

  test('HTTP: solo Administrador importa; el archivo debe ser .xlsx',async()=>{
   const login=async(correo:string)=>{let cookie='',csrf='';const call=async(url:string,method='GET',body?:any)=>{const form=body instanceof FormData;const r=await fetch('http://127.0.0.1:3102'+url,{method,headers:{Cookie:cookie,...(form?{}:{'Content-Type':'application/json'}),'X-CSRF-Token':csrf},body:body===undefined?undefined:form?body:JSON.stringify(body)});const set=r.headers.getSetCookie();if(set.length)cookie=set.map(c=>c.split(';')[0]).join('; ');const data:any=await r.json();if(data?.csrf)csrf=data.csrf;return {status:r.status,data};};await call('/api/auth/me');await call('/api/auth/login','POST',{correo,contrasena:'CajaPrueba_10!'});await call('/api/auth/me');return call;};
   const upload=(name:string,content:BlobPart)=>{const f=new FormData();f.append('archivo',new Blob([content]),name);return f;};
   const adm=await login('u1@caja.local'),rec=await login('u3@caja.local');
   const ok=await adm('/api/importaciones/ventas/vista-previa','POST',upload('ventas.xlsx',new Uint8Array(file)));
   assert.equal(ok.status,200,JSON.stringify(ok.data));assert.equal(ok.data.resumen.importadas,28);
   assert.equal((await rec('/api/importaciones/ventas/vista-previa','POST',upload('ventas.xlsx',new Uint8Array(file)))).status,403);
   assert.equal((await adm('/api/importaciones/ventas/vista-previa','POST',upload('ventas.csv','a,b'))).status,400);
   assert.equal((await adm('/api/importaciones/ventas','POST',upload('ventas.xlsx','PK no es excel'))).status,400);
  });

  const realFile='C:/Users/P_A_N/Downloads/Informe de ventas diario1 caja dental dentino Ariana.xlsx';
  test('Excel original (si está en esta computadora): sus subtotales del 12 al 15/10 cuadran y no hay errores',{skip:!fs.existsSync(realFile)&&'archivo original no disponible'},async()=>{
   const v=await imp.vistaPreviaVentas(fs.readFileSync(realFile));
   assert.equal(v.resumen.con_error,0);
   const sub=Object.fromEntries(v.dias.filter(d=>d.subtotales_excel).map(d=>[d.fecha,[d.subtotales.YAPE,d.subtotales.EFECTIVO,d.coincide]]));
   assert.deepEqual(sub,{'2026-10-12':[280,330,true],'2026-10-13':[450,360,true],'2026-10-14':[1404,150,true],'2026-10-15':[250,1264,true]});
   assert.equal(v.filas.find(f=>f.paciente==='KIRA POLO')!.fecha,'2026-10-16');
  });
 });

 describe('página pública',()=>{
  test('nombres para pacientes: sin mayúsculas sostenidas ni variantes de niños',async()=>{
   const {publicName}=await import('../server/public-site.js');
   assert.equal(publicName('EXTRACCIONES COMPLEJAS 1era. MOLAR'),'Extracciones complejas 1era. molar');
   assert.equal(publicName('PULPECTOMÍA (niños, con sedación)'),'Pulpectomía');
   assert.equal(publicName('Carillas de resina'),'Carillas de resina');
  });

  test('tratamientos destacados: solo categorías marcadas, hasta 3 ejemplos variados y sin S/ 0',async()=>{
   const {publicTreatments}=await import('../server/public-site.js');
   const [a]:any=await root.execute("INSERT INTO categorias_tratamientos(nombre_categoria,estado,mostrar_en_web) VALUES ('Restauraciones','Activo',1)");
   const [b]:any=await root.execute("INSERT INTO categorias_tratamientos(nombre_categoria,estado,mostrar_en_web) VALUES ('Retiros','Activo',0)");
   for(const [cat,name,price] of [[a.insertId,'RESTAURACIONES COMPUESTAS',70],[a.insertId,'RESTAURACIONES SIMPLES',50],[a.insertId,'RESTAURACIÓN SIMPLE (niños)',50],[a.insertId,'RESTAURACIÓN SIMPLE (niños, con sedación)',80],[a.insertId,'SELLANTES',40],[a.insertId,'INCRUSTACIÓN',250],[a.insertId,'CUOTA INICIAL',0],[b.insertId,'RETIRO DE POSTE',150]] as [number,string,number][])
    await root.execute("INSERT INTO catalogo_tratamientos(nombre_tratamiento,id_categoria,precio_base,duracion_estimada,estado) VALUES (?,?,?,30,'Activo')",[name,cat,price]);
   const list=await publicTreatments();
   assert.deepEqual(list.map(t=>t.categoria),['Restauraciones']);// «Retiros» no está marcada
   assert.deepEqual(list[0].ejemplos,['Restauraciones compuestas','Restauraciones simples','Sellantes']);// sin repetir singular/plural ni variantes de niños, sin S/ 0
  });

  test('editor de la página pública: solo Administrador, valida y la portada es obligatoria',async()=>{
   const login=async(correo:string)=>{let cookie='',csrf='';const call=async(url:string,method='GET',body?:any)=>{const r=await fetch('http://127.0.0.1:3102'+url,{method,headers:{Cookie:cookie,'Content-Type':'application/json','X-CSRF-Token':csrf},body:body===undefined?undefined:JSON.stringify(body)});const set=r.headers.getSetCookie();if(set.length)cookie=set.map(c=>c.split(';')[0]).join('; ');const data:any=await r.json();if(data?.csrf)csrf=data.csrf;return {status:r.status,data};};await call('/api/auth/me');await call('/api/auth/login','POST',{correo,contrasena:'CajaPrueba_10!'});await call('/api/auth/me');return call;};
   const adm=await login('u1@caja.local'),rec=await login('u3@caja.local');
   const page=await adm('/api/configuracion/pagina');assert.equal(page.status,200);assert.equal(page.data.length,7);
   assert.equal((await rec('/api/configuracion/pagina')).status,403);
   const blocks=page.data.map((b:any)=>b.clave==='hero_titulo'?{...b,titulo:'Sonrisas sanas'}:b.clave==='servicio_4_titulo'?{...b,titulo:'Odontopediatría',contenido:'Para niños'}:b);
   assert.equal((await adm('/api/configuracion/pagina','PUT',blocks)).status,200);
   const pub=await adm('/api/publico');
   assert.ok(pub.data.sections.some((s:any)=>s.seccion_key==='servicio_4_titulo'&&s.titulo==='Odontopediatría'));
   assert.deepEqual(pub.data.treatments.map((t:any)=>t.categoria),['Restauraciones']);
   assert.equal((await adm('/api/configuracion/pagina','PUT',blocks.map((b:any)=>b.clave==='hero_titulo'?{...b,titulo:''}:b))).status,400);
   assert.equal((await adm('/api/configuracion/pagina','PUT',[{clave:'otra',titulo:'x',contenido:''}])).status,400);
  });
 });
});
