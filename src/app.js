import { generateCustomers, simulate, stateAt, HORIZON } from './simulation.js';

const $ = id => document.getElementById(id);
const controls = ['rate', 'service', 'staff', 'extra', 'wage', 'profile'];
const defaults = { rate: 35, service: 4, staff: 3, extra: 2, wage: 18000, profile: 'late' };
let seed = 42, base, target, peak, end = HORIZON, cursor = 0, playing = false, lastFrame = null;
const money = v => Math.round(v).toLocaleString('ko-KR') + '원';
const minutes = v => v.toFixed(1) + '분';
const percent = v => (v * 100).toFixed(1) + '%';
const value = id => Number($(id).value);

function updateRange(id) {
  const input = $(id);
  const progress = (Number(input.value) - Number(input.min)) / (Number(input.max) - Number(input.min)) * 100;
  input.style.setProperty('--progress', Math.max(0, Math.min(100, progress)) + '%');
}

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
  $('summary').textContent = customers.length + '명 방문 · 4시간 운영 · 주요 값은 집중 배치 기준';
  const change = (amount, format, up, down, goodDirection, precision = 1) => {
    const rounded = Number(amount.toFixed(precision));
    return {
      text: rounded === 0 ? '변화 없음' : format(Math.abs(rounded)) + ' ' + (rounded > 0 ? up : down),
      neutral: rounded === 0 || Math.sign(rounded) !== goodDirection
    };
  };
  const metrics = [
    ['평균 대기시간', minutes(base.average), minutes(target.average),
      change(target.average - base.average, minutes, '증가', '감소', -1)],
    ['5분 이내 입장', percent(base.slaRate), percent(target.slaRate),
      change((target.slaRate - base.slaRate) * 100, n => n.toFixed(1) + '%p', '상승', '하락', 1)],
    ['직원 인건비', money(base.cost), money(target.cost),
      change(target.cost - base.cost, money, '증가', '감소', -1, 0)]
  ];
  $('metrics').replaceChildren(...metrics.map(([label, baseline, val, delta]) => {
    const card = document.createElement('div'); card.className = 'metric';
    const l = document.createElement('span'), v = document.createElement('strong');
    const b = document.createElement('span'), d = document.createElement('span');
    l.className = 'metric-label'; b.className = 'metric-base';
    d.className = 'metric-change' + (delta.neutral ? ' neutral' : '');
    l.textContent = label; v.textContent = val; b.textContent = '기본 ' + baseline;
    d.textContent = delta.text;
    v.setAttribute('aria-label', '집중 배치 ' + val);
    card.append(l, v, b, d); return card;
  }));
  const details = [
    ['95백분위 대기', minutes(base.p95) + ' → ' + minutes(target.p95)],
    ['최대 대기열', base.maxQueue + ' → ' + target.maxQueue + '명'],
    ['추가 배치 시간', extra === 0 ? '없음' : peak[0] === 0 ? '첫 1시간' : '마지막 1시간']
  ];
  $('details').replaceChildren(...details.map(([label, val]) => {
    const card = document.createElement('div'); card.className = 'detail';
    const l = document.createElement('span'), v = document.createElement('strong');
    l.textContent = label; v.textContent = val;
    card.append(l, v); return card;
  }));
  ['rate', 'service', 'staff', 'extra', 'wage', 'seek'].forEach(updateRange);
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
  const tick = Math.ceil(Math.max(4, base.maxQueue, target.maxQueue) / 4);
  const max = tick * 4;
  const x = t => left + t / end * (right - left);
  const y = q => bottom - q / max * (bottom - top);
  if (value('extra') > 0) {
    ctx.fillStyle = '#e7f5f1'; ctx.fillRect(x(peak[0]), top, x(peak[1]) - x(peak[0]), bottom - top);
  }
  ctx.font = '11px "Segoe UI", sans-serif'; ctx.textAlign = 'right';
  for (let i = 0; i <= 4; i++) {
    const q = max * i / 4, py = y(q);
    ctx.strokeStyle = '#dfe5e9'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(left, py); ctx.lineTo(right, py); ctx.stroke();
    ctx.fillStyle = '#627282'; ctx.fillText(q, left - 7, py + 4);
  }
  ctx.textAlign = 'center';
  const tickMinutes = w < 480 ? 120 : 60;
  for (let t = 0; t <= end; t += tickMinutes) ctx.fillText(t + '분', x(t), h - 8);
  for (const [result, color] of [[base, '#657cb9'], [target, '#087f72']]) {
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
  ctx.font = '12px "Segoe UI", sans-serif'; ctx.fillStyle = '#627282';
  ctx.fillText('대기', 14, 22); ctx.fillText('처리 직원', 14, 88);
  const dot = (x, y, color) => { ctx.fillStyle = color; ctx.beginPath(); ctx.arc(x, y, 5, 0, 2 * Math.PI); ctx.fill(); };
  const slots = Math.max(1, Math.floor((w - 28) / 15));
  for (let i = 0; i < Math.min(state.queue, slots * 2); i++) dot(19 + (i % slots) * 15, 37 + Math.floor(i / slots) * 13, '#657cb9');
  for (let i = 0; i < Math.min(Math.max(state.staff, state.busy), slots * 2); i++) dot(19 + (i % slots) * 15, 103 + Math.floor(i / slots) * 13, i < state.busy ? '#087f72' : '#aab6bf');
  $('clock').textContent = String(Math.floor(cursor / 60)).padStart(2, '0') + ':' + String(Math.floor(cursor % 60)).padStart(2, '0');
  $('scene-text').textContent = '대기 ' + state.queue + '명 · 처리 중 ' + state.busy + '명 / 배치 ' + state.staff + '명 (점 표시 수 제한)';
  $('seek').value = cursor;
  updateRange('seek');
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
