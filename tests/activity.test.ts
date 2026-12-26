import {test} from 'node:test';
import assert from 'node:assert/strict';
import {describir} from '../shared/activity';

test('la actividad se cuenta en palabras simples y nunca oculta un evento que no conoce',()=>{
 const d=(modulo:string,accion:string,x={})=>describir({modulo,accion,usuario:1,...x});
 assert.equal(d('pagos','pago',{monto:'250',sujeto:'Daniel Flores'}),'Cobró S/ 250.00 a Daniel Flores');
 assert.equal(d('caja','movimiento',{monto:45,tipo:'Egreso',texto:'Guantes'}),'Registró un gasto de S/ 45.00: Guantes');
 assert.equal(d('odontograma','nueva_version',{sujeto:'Lucía Vargas'}),'Actualizó el odontograma de Lucía Vargas');
 assert.equal(d('citas','estado_confirmada',{sujeto:'Ana Ríos'}),'Confirmó la cita de Ana Ríos');
 assert.equal(describir({modulo:'citas',accion:'estado_no_asistio',usuario:null,sujeto:'Ana Ríos'}),'La cita de Ana Ríos se cerró sola porque no asistió');
 assert.equal(d('pacientes','crear'),'Registró a un paciente');assert.equal(d('categorias-citas','editar',{sujeto:'Control'}),'Editó la opción Control');
 assert.equal(d('algo_nuevo','otra_cosa',{detalle:'x'}),'algo_nuevo, otra cosa: x');
});
