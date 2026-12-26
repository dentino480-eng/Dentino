import {test} from 'node:test';
import assert from 'node:assert/strict';
import {porPeriodo} from '../shared/periods';
import {cell} from '../server/reports';

test('los reportes agrupan por día en rangos cortos y por mes en los largos, con los huecos en cero',()=>{
 const f=(x:string)=>x,r=(xs:string[],a:string,b:string)=>{const {unidad,grupos}=porPeriodo(xs,f,a,b);return [unidad,grupos.map(g=>g.clave+':'+g.filas.length)];};
 assert.deepEqual(r(['2026-12-31 09:00:00','2026-12-31'],'2026-12-30','2027-01-01'),['día',['2026-12-30:0','2026-12-31:2','2027-01-01:0']]);
 assert.equal(porPeriodo([],f,'2026-12-01','2026-12-31').grupos.length,31);
 assert.deepEqual(r(['2026-11-05','2027-01-02'],'1900-01-01','2100-12-31'),['mes',['2026-11:1','2026-12:0','2027-01:1']]);
 assert.deepEqual(porPeriodo([],f,'1900-01-01','2100-12-31').grupos,[]);assert.deepEqual(porPeriodo([],f,'2027-01-02','2027-01-01').grupos,[]);
});

test('el PDF ordena las fechas y no se come letras de los textos',()=>{
 assert.equal(cell('metodo_pago','Tarjeta'),'Tarjeta');assert.equal(cell('fecha_movimiento','2026-12-25T22:50:01.45Z'),'25/12/2026 22:50');
 assert.equal(cell('fecha','2026-12-25'),'25/12/2026');assert.equal(cell('monto',45),'S/ 45.00');assert.equal(cell('motivo',null),'—');
});
