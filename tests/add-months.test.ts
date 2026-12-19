import {test} from 'node:test';
import assert from 'node:assert/strict';
import {addMonths} from '../shared/modules.js';
test('addMonths suma meses y ajusta al último día del mes',()=>{
 assert.equal(addMonths('2026-12-19',1),'2027-01-19');
 assert.equal(addMonths('2026-12-19',6),'2027-06-19');
 assert.equal(addMonths('2027-01-31',1),'2027-02-28');
 assert.equal(addMonths('2027-08-31',3),'2027-11-30');
});
