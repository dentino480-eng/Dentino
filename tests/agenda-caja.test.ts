import {test} from 'node:test';
import assert from 'node:assert/strict';
import {repartirCarriles} from '../shared/agenda';
import {contarEfectivo} from '../shared/cash-core';

test('las citas que se cruzan van en carriles distintos y las demás ocupan todo el ancho',()=>{
 const r=repartirCarriles([{id:3,inicio:660,fin:690},{id:1,inicio:540,fin:600},{id:2,inicio:570,fin:600},{id:4,inicio:600,fin:630}]);
 assert.deepEqual(r.map(c=>[c.id,c.carril,c.carriles]),[[1,0,2],[2,1,2],[4,0,1],[3,0,1]]);
 assert.deepEqual(repartirCarriles([]),[]);
});
test('el conteo del cajón suma billetes y monedas sin perder céntimos',()=>{
 assert.equal(contarEfectivo({'100':1,'50':2,'20':1},0),220);
 assert.equal(contarEfectivo({'10':3},0.1+0.2),30.3);
 assert.equal(contarEfectivo({},0),0);
});
