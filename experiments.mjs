import { mkdir, writeFile } from 'node:fs/promises';
import { generateCustomers, simulate } from './src/simulation.js';

// Each seed produces one customer stream shared by the two staffing plans.
const profiles = {
  early: { rates: [87.5, 35, 35, 35], peakStart: 0 },
  late: { rates: [35, 35, 35, 87.5], peakStart: 180 },
  steady: { rates: [35, 35, 35, 35], peakStart: 180 }
};
const rows = [];
const summaries = [];
for (const [profile, { rates, peakStart }] of Object.entries(profiles)) {
  const runs = { base: [], targeted: [] };
  for (let seed = 42; seed < 72; seed++) {
    const customers = generateCustomers({ rates, meanService: 4, seed });
    const targeted = peakStart === 0
      ? [{ start: 0, staff: 5 }, { start: 60, staff: 3 }]
      : [{ start: 0, staff: 3 }, { start: 180, staff: 5 }];
    for (const [plan, schedule] of [
      ['base', [{ start: 0, staff: 3 }]], ['targeted', targeted]
    ]) {
      const r = simulate(customers, schedule, { hourlyCost: 18000, sla: 5 });
      const record = {
        profile, seed, plan, customers: r.customers, averageWait: r.average,
        p95Wait: r.p95, slaRate: r.slaRate, maxQueue: r.maxQueue, cost: r.cost
      };
      rows.push(record);
      runs[plan].push(record);
    }
  }
  for (const [plan, records] of Object.entries(runs)) {
    const average = key => records.reduce((sum, r) => sum + r[key], 0) / records.length;
    summaries.push({
      profile, plan, repetitions: records.length, averageWait: +average('averageWait').toFixed(2),
      p95Wait: +average('p95Wait').toFixed(2), slaPercent: +(average('slaRate') * 100).toFixed(2),
      maxQueue: +average('maxQueue').toFixed(2), cost: Math.round(average('cost'))
    });
  }
}
function csv(records) {
  const keys = Object.keys(records[0]);
  return [keys.join(','), ...records.map(r => keys.map(k =>
    typeof r[k] === 'number' ? +r[k].toFixed(4) : r[k]).join(','))].join('\n') + '\n';
}
await mkdir(new URL('./results/', import.meta.url), { recursive: true });
await writeFile(new URL('./results/runs.csv', import.meta.url), csv(rows));
await writeFile(new URL('./results/summary.csv', import.meta.url), csv(summaries));
console.table(summaries);
