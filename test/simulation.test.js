import test from 'node:test';
import assert from 'node:assert/strict';
import { generateCustomers, simulate, stateAt } from '../src/simulation.js';

test('seeded generation is repeatable and bounded', () => {
  const a = generateCustomers({ rates: [60, 90], horizon: 60, seed: 9 });
  assert.deepEqual(a, generateCustomers({ rates: [60, 90], horizon: 60, seed: 9 }));
  assert.ok(a.length > 0 && a.every(c => c.arrival >= 0 && c.arrival < 60 && c.service > 0));
});
test('FIFO waits and overtime are calculated in minutes', () => {
  const r = simulate([{id:0, arrival:0, service:4}, {id:1, arrival:1, service:4}],
    [{start:0, staff:1}], {horizon:5, hourlyCost:60, sla:2});
  assert.deepEqual(r.waits, [0, 3]);
  assert.equal(r.completed, 2);
  assert.equal(r.endTime, 8);
  assert.equal(r.cost, 8);
  assert.equal(r.slaRate, 0.5);
  assert.equal(stateAt(r.timeline, 2).queue, 1);
});
test('staff reduction does not interrupt a service or discard its cost', () => {
  const r = simulate([{id:0, arrival:0, service:4}, {id:1, arrival:0, service:4}],
    [{start:0, staff:2}, {start:1, staff:1}], {horizon:5, hourlyCost:60});
  assert.equal(r.completed, 2);
  assert.equal(r.cost, 9);
});
test('extra staff cannot increase waits in a constant-capacity comparison', () => {
  const customers = generateCustomers({ rates:[90,90,90,120], seed:11 });
  const a = simulate(customers, [{start:0, staff:2}]);
  const b = simulate(customers, [{start:0, staff:4}]);
  assert.equal(a.completed, customers.length);
  assert.equal(b.completed, customers.length);
  assert.ok(b.average <= a.average);
});
test('empty stream and invalid input', () => {
  const r = simulate([], [{start:0, staff:2}], {horizon:60, hourlyCost:100});
  assert.equal(r.cost, 200);
  assert.equal(r.average, 0);
  assert.throws(() => simulate([], [{start:0, staff:0}]), RangeError);
  assert.throws(() => generateCustomers({rates:[-1]}), RangeError);
});
