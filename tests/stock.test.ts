import {test} from 'node:test';
import assert from 'node:assert/strict';
import {avisosInsumo} from '../shared/stock';

test('los avisos de un insumo siguen los límites de stock y vencimiento',()=>{
 const de=(stock_actual:number,stock_minimo:number,fecha_vencimiento_proxima:string|null=null)=>avisosInsumo({stock_actual,stock_minimo,fecha_vencimiento_proxima},'2026-12-25').map(a=>a.texto);
 assert.deepEqual(de(6,5),[]);assert.deepEqual(de(5,5),['Comprar']);assert.deepEqual(de(0,0),['Agotado']);
 assert.deepEqual(de(9,1,'2026-12-24'),['Vencido']);assert.deepEqual(de(9,1,'2026-12-25'),['Vence hoy']);
 assert.deepEqual(de(1,5,'2027-01-24'),['Vence el 2027-01-24','Comprar']);assert.deepEqual(de(9,1,'2027-01-25'),[]);
});
