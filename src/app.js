import { generateCustomers, simulate, stateAt, HORIZON } from './simulation.js';

const $ = id => document.getElementById(id);
const controls = ['rate', 'service', 'staff', 'extra', 'wage', 'profile'];
const defaults = { rate: 35, service: 4, staff: 3, extra: 2, wage: 18000, profile: 'late' };
let seed = 42, base, target, peak, end = HORIZON, cursor = 0, playing = false, lastFrame = null;
const money = v => Math.round(v).toLocaleString('ko-KR') + '원';
const minutes = v => v.toFixed(1) + '분';
const percent = v => (v * 100).toFixed(1) + '%';
const value = id => Number($(id).value);

function refresh() {
  const rate = value('rate'), profile = $('profile').value;
  const rates = profile === 'late' ? [rate, rate, rate, rate * 2.5] :
    profile === 'early' ? [rate * 2.5, rate, rate, rate] : [rate, rate, rate, rate];
  peak = profile === 'early' ? [0, 60] : [180, 240];
  const customers = generateCustomers({ rates, meanService: value('service'), seed });
  const staff = value('staff'), extra = value('extra'), wage = value('wage');
  const schedule = peak[0] === 0 ? [{ start: 0, staff: staff + extra }, { start: 60, staff }] :
    [{ start: 0, staff }, { start: 180, staff: staff + extra }];
  base = simulate(customers, [{ start: 0, staff }], { hourlyCost: wage });
  target = simulate(customers, schedule, { hourlyCost: wage });
  end = Math.max(base.endTime, target.endTime);
  cursor = 0; playing = false; lastFrame = null;
  $('play').textContent = '▶ 재생';
  $('seek').max = end; $('seek').value = 0;
  $('rate-out').textContent = rate + '명';
  $('service-out').textContent = minutes(value('service'));
  $('staff-out').textContent = staff + '명';
  $('extra-out').textContent = extra + '명';
  $('wage-out').textContent = money(wage);
  $('seed').textContent = '시드 ' + seed;
  $('summary').textContent = customers.length + '명 방문 · 4시간 운영 · 기본 → 집중 배치 순서';
  const metrics = [
    ['평균 대기', minutes(base.average) + ' → ' + minutes(target.average), '전체 방문객 평균'],
    ['상위 5% 경계', minutes(base.p95) + ' → ' + minutes(target.p95), '대기시간 95백분위'],
    ['5분 이내 입장', percent(base.slaRate) + ' → ' + percent(target.slaRate), '대기시간 기준'],
    ['최대 대기열', base.maxQueue + ' → ' + target.maxQueue + '명', '동시 대기 최대'],
    ['직원 인건비', money(base.cost) + ' → ' + money(target.cost), '잔여 고객 처리 포함'],
    ['추가 비용', money(target.cost - base.cost), '집중 배치 비용 변화']
  ];
  $('metrics').replaceChildren(...metrics.map(([label, val, detail]) => {
    const card = document.createElement('div'); card.className = 'metric';
    const l = document.createElement('span'), v = document.createElement('strong'), d = document.createElement('small');
    l.textContent = label; v.textContent = val; d.textContent = detail;
    card.append(l, v, d); return card;
  }));
  drawChart(); drawScene();
}

function canvasContext(id) {
  const canvas = $(id), rect = canvas.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
  const w = Math.max(1, rect.width), h = Math.max(1, rect.height);
  canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
  const ctx = canvas.getContext('2d'); ctx.scale(dpr, dpr);
  return { ctx, w, h };
}
function drawChart() {
  if (!base) return;
  const { ctx, w, h } = canvasContext('chart');
  const left = 40, right = w - 14, top = 15, bottom = h - 28;
  const max = Math.max(4, base.maxQueue, target.maxQueue);
  const x = t => left + t / end * (right - left);
  const y = q => bottom - q / max * (bottom - top);
  ctx.fillStyle = '#20383b'; ctx.fillRect(x(peak[0]), top, x(peak[1]) - x(peak[0]), bottom - top);
  ctx.font = '11px Segoe UI'; ctx.textAlign = 'right';
  for (let i = 0; i <= 4; i++) {
    const q = max * i / 4, py = y(q);
    ctx.strokeStyle = '#304050'; ctx.beginPath(); ctx.moveTo(left, py); ctx.lineTo(right, py); ctx.stroke();
    ctx.fillStyle = '#a4b1c1'; ctx.fillText(Math.round(q), left - 7, py + 4);
  }
  ctx.textAlign = 'center';
  for (let t = 0; t <= end; t += 60) ctx.fillText(t + '분', x(t), h - 8);
  for (const [result, color] of [[base, '#83a8ff'], [target, '#49dfbe']]) {
    ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.beginPath();
    const points = result.timeline;
    ctx.moveTo(x(0), y(0));
    let prev = 0;
    for (const p of points) {
      ctx.lineTo(x(p.time), y(prev)); ctx.lineTo(x(p.time), y(p.queue)); prev = p.queue;
    }
    ctx.lineTo(x(result.endTime), y(prev)); ctx.stroke();
  }
}
function drawScene() {
  if (!target) return;
  const state = stateAt(target.timeline, cursor);
  const { ctx, w, h } = canvasContext('scene');
  ctx.font = '12px Segoe UI'; ctx.fillStyle = '#a4b1c1';
  ctx.fillText('대기', 14, 22); ctx.fillText('처리 직원', 14, 88);
  const dot = (x, y, color) => { ctx.fillStyle = color; ctx.beginPath(); ctx.arc(x, y, 5, 0, 2 * Math.PI); ctx.fill(); };
  const slots = Math.max(1, Math.floor((w - 28) / 15));
  for (let i = 0; i < Math.min(state.queue, slots * 2); i++) dot(19 + (i % slots) * 15, 37 + Math.floor(i / slots) * 13, '#83a8ff');
  for (let i = 0; i < Math.min(Math.max(state.staff, state.busy), slots * 2); i++) dot(19 + (i % slots) * 15, 103 + Math.floor(i / slots) * 13, i < state.busy ? '#49dfbe' : '#526474');
  $('clock').textContent = String(Math.floor(cursor / 60)).padStart(2, '0') + ':' + String(Math.floor(cursor % 60)).padStart(2, '0');
  $('scene-text').textContent = '대기 ' + state.queue + '명 · 처리 중 ' + state.busy + '명 / 배치 ' + state.staff + '명 (점 표시 수 제한)';
  $('seek').value = cursor;
}
function frame(timestamp) {
  if (!playing) return;
  if (lastFrame !== null) cursor = Math.min(end, cursor + (timestamp - lastFrame) * 0.012);
  lastFrame = timestamp; drawScene();
  if (cursor >= end) { playing = false; lastFrame = null; $('play').textContent = '▶ 재생'; }
  else requestAnimationFrame(frame);
}
controls.forEach(id => $(id).addEventListener('input', refresh));
$('reroll').addEventListener('click', () => { seed++; refresh(); });
$('reset').addEventListener('click', () => {
  for (const [id, val] of Object.entries(defaults)) $(id).value = val;
  seed = 42; refresh();
});
$('seek').addEventListener('input', () => { cursor = value('seek'); drawScene(); });
$('play').addEventListener('click', () => {
  playing = !playing; lastFrame = null;
  if (playing) { if (cursor >= end) cursor = 0; requestAnimationFrame(frame); }
  $('play').textContent = playing ? 'Ⅱ 일시정지' : '▶ 재생';
});
window.addEventListener('resize', () => { drawChart(); drawScene(); });
refresh();
