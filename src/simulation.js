// All times are minutes. A single customer stream can be reused across plans.
export const HORIZON = 240;

function random(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6D2B79F5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function generateCustomers({ rates = [30, 30, 30, 75], meanService = 4, seed = 42, horizon = HORIZON } = {}) {
  if (!rates.length || rates.some(r => !Number.isFinite(r) || r < 0) ||
      !Number.isFinite(meanService) || meanService <= 0 || !Number.isFinite(horizon) || horizon <= 0) {
    throw new RangeError('Rates must be nonnegative and service time and horizon positive.');
  }
  const rng = random(seed), customers = [], period = horizon / rates.length;
  for (let i = 0; i < rates.length; i++) {
    if (!rates[i]) continue;
    let time = i * period;
    const end = (i + 1) * period;
    while (true) {
      time += -Math.log(Math.max(rng(), 1e-12)) * 60 / rates[i];
      if (time >= end) break;
      // Erlang-2 service times, sampled once for fair plan comparisons.
      const service = -Math.log(Math.max(rng() * rng(), 1e-12)) * meanService / 2;
      customers.push({ id: customers.length, arrival: time, service });
    }
  }
  return customers;
}

export function simulate(customers, schedule, { horizon = HORIZON, hourlyCost = 18000, sla = 5 } = {}) {
  if (!Number.isFinite(horizon) || horizon <= 0 || !Number.isFinite(hourlyCost) || hourlyCost < 0 ||
      !Number.isFinite(sla) || sla < 0 || !schedule.length || schedule[0].start !== 0 ||
      schedule.some((s, i) => !Number.isFinite(s.start) || s.start < 0 || s.start >= horizon ||
        !Number.isInteger(s.staff) || s.staff < 1 || (i > 0 && s.start <= schedule[i-1].start))) {
    throw new RangeError('Invalid staffing schedule or simulation options.');
  }
  const arrivals = customers.map(c => ({ ...c })).sort((a, b) => a.arrival - b.arrival || a.id - b.id);
  if (arrivals.some(c => !Number.isFinite(c.arrival) || c.arrival < 0 || c.arrival >= horizon ||
      !Number.isFinite(c.service) || c.service <= 0)) throw new RangeError('Invalid customer.');
  let now = 0, a = 0, change = 1, staff = schedule[0].staff, staffMinutes = 0;
  let queue = [], finishes = [], waits = [], timeline = [{ time: 0, queue: 0, busy: 0, staff }], maxQueue = 0, completed = 0;
  while (now < horizon || a < arrivals.length || queue.length || finishes.length) {
    const next = Math.min(
      a < arrivals.length ? arrivals[a].arrival : Infinity,
      finishes.length ? finishes[0] : Infinity,
      change < schedule.length ? schedule[change].start : Infinity,
      now < horizon ? horizon : Infinity
    );
    if (!Number.isFinite(next)) break;
    // Workers finishing an in-progress service remain paid after a reduction.
    staffMinutes += (next - now) * Math.max(staff, finishes.length);
    now = next;
    while (finishes.length && finishes[0] <= now) { finishes.shift(); completed++; }
    while (change < schedule.length && schedule[change].start <= now) staff = schedule[change++].staff;
    while (a < arrivals.length && arrivals[a].arrival <= now) queue.push(arrivals[a++]);
    while (queue.length && finishes.length < staff) {
      const customer = queue.shift();
      waits.push(now - customer.arrival);
      finishes.push(now + customer.service);
      finishes.sort((x, y) => x - y);
    }
    maxQueue = Math.max(maxQueue, queue.length);
    timeline.push({ time: now, queue: queue.length, busy: finishes.length, staff });
  }
  const sorted = [...waits].sort((x, y) => x - y);
  const average = waits.length ? waits.reduce((s, v) => s + v, 0) / waits.length : 0;
  const p95 = sorted.length ? sorted[Math.ceil(sorted.length * 0.95) - 1] : 0;
  return {
    customers: arrivals.length, completed, average, p95, maxQueue,
    slaRate: waits.length ? waits.filter(w => w <= sla).length / waits.length : 1,
    staffHours: staffMinutes / 60, cost: staffMinutes / 60 * hourlyCost,
    endTime: Math.max(horizon, now), timeline, waits
  };
}

export function stateAt(timeline, time) {
  if (!timeline.length) return { time: 0, queue: 0, busy: 0, staff: 0 };
  let lo = 0, hi = timeline.length - 1;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (timeline[mid].time <= time) lo = mid;
    else hi = mid - 1;
  }
  return timeline[lo];
}
