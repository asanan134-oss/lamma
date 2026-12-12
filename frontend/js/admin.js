// لوحة المالك: تقرأ /api/stats بالمفتاح السري وتعرض الأرقام.
import { API_BASE } from './config.js';

const NAMES = {
  sinjeem: 'سين جيم', huroof: 'حروف مع', mazad: 'مزاد الأسئلة', sullam: 'سلّم الصعود',
  khamin: 'خمّن الكلمة', xo: 'إكس أو بالأسئلة', mafia: 'مافيا', baloot: 'بلوت', lobby: 'بانتظار لعبة',
};
const KEY = 'lamma:adminKey';
const $ = id => document.getElementById(id);
const fmt = n => Number(n || 0).toLocaleString('en-US');
const dayName = k => new Date(k + 'T12:00:00Z').toLocaleDateString('ar-SA-u-ca-gregory-nu-latn', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });

let key = localStorage.getItem(KEY) || sessionStorage.getItem(KEY) || '';
let data = null;
let range = 'week';
let timer = null;

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

function tile(label, num, sub) {
  const t = el('div', 'tile');
  t.append(el('div', 'lbl', label), el('div', 'num', fmt(num)));
  if (sub) t.append(el('div', 'sub', sub));
  return t;
}

async function load() {
  const r = await fetch(API_BASE + '/api/stats', { headers: key ? { 'x-admin-key': key } : {}, cache: 'no-store' });
  if (r.status === 401) throw Object.assign(new Error('المفتاح غلط.'), { auth: true });
  if (r.status === 429) throw Object.assign(new Error('محاولات كثيرة. انتظر 10 دقايق وجرّب مرة ثانية.'), { auth: true });
  if (r.status === 503) throw Object.assign(new Error('ما فيه مفتاح سري في السيرفر. أضف ADMIN_KEY في Render (Environment) وبعدين ارجع هنا.'), { auth: true });
  if (!r.ok) throw new Error('السيرفر ما رد (' + r.status + ').');
  return r.json();
}

function showLogin(msg) {
  clearInterval(timer);
  $('dash').classList.add('hidden');
  $('actions').classList.add('hidden');
  $('login').classList.remove('hidden');
  $('loginErr').textContent = msg || '';
  $('loginErr').classList.toggle('hidden', !msg);
  $('login').key.focus();
}

async function refresh() {
  try {
    data = await load();
    $('login').classList.add('hidden');
    $('dash').classList.remove('hidden');
    $('actions').classList.remove('hidden');
    render();
  } catch (e) {
    if (e.auth || !data) showLogin(e.message);
  }
}

function render() {
  const d = data;
  const w = $('storageWarn');
  w.classList.toggle('hidden', d.persistent && !d.saveError);
  w.textContent = d.saveError
    ? 'تنبيه: صار خطأ في حفظ الإحصائيات (' + d.saveError + ').'
    : 'تنبيه: الإحصائيات محفوظة في ملف على السيرفر. Render المجاني يمسحه لما ينام السيرفر أو مع كل تحديث، فالأرقام ممكن ترجع صفر. للحفظ الدائم أضف Upstash (شوف README).';

  $('tiles').replaceChildren(
    tile('زوار اليوم', d.visitors.today, fmt(d.visits.today) + ' زيارة'),
    tile('زوار آخر 7 أيام', d.visitors.week, fmt(d.visits.week) + ' زيارة'),
    tile('زوار آخر 30 يوم', d.visitors.month, fmt(d.visits.month) + ' زيارة'),
    tile('كل الزيارات', d.visits.total, 'من ' + dayName(d.since.slice(0, 10))),
  );

  // أعمدة يومية
  const box = $('daily');
  box.replaceChildren();
  const max = Math.max(1, ...d.daily.map(x => x.visitors));
  const peak = d.daily.reduce((a, x) => (x.visitors > a.visitors ? x : a), d.daily[0]);
  for (const x of d.daily) {
    const col = el('div', 'col' + (x.day === d.today ? ' today' : ''));
    const h = (x.visitors / max) * 100;
    col.style.setProperty('--h', h + '%');
    const bar = el('div', 'bar');
    bar.style.height = h + '%';
    col.append(bar);
    // رقم فوق أعلى يوم واليوم الحالي بس
    if (x.visitors && (x === peak || x.day === d.today)) col.append(el('span', 'val', fmt(x.visitors)));
    col.tabIndex = 0;
    col.dataset.tip = dayName(x.day) + ' · ' + fmt(x.visitors) + ' زائر · ' + fmt(x.visits) + ' زيارة · ' + fmt(x.opens) + ' فتح لعبة';
    col.setAttribute('aria-label', col.dataset.tip);
    box.append(col);
  }
  let axis = box.nextElementSibling;
  if (!axis?.classList.contains('axis')) { axis = el('div', 'axis'); box.after(axis); }
  axis.replaceChildren(el('span', '', dayName(d.daily[0].day)), el('span', '', 'اليوم'));

  const tb = $('dailyTable').tBodies[0];
  tb.replaceChildren(...d.daily.slice().reverse().map(x => {
    const tr = el('tr');
    [dayName(x.day), fmt(x.visitors), fmt(x.visits), fmt(x.opens), fmt(x.rooms)].forEach(v => tr.append(el('td', '', v)));
    return tr;
  }));

  renderRank();

  $('roomTiles').replaceChildren(
    tile('غرف مفتوحة الآن', d.live.rooms, fmt(d.live.activeRooms) + ' نشطة آخر 5 دقايق'),
    tile('لاعبين في الغرف الآن', d.live.players, 'بالجوالات'),
    tile('غرف انفتحت اليوم', d.rooms.today, fmt(d.rooms.week) + ' آخر 7 أيام'),
    tile('دخول لاعبين اليوم', d.joins.today, fmt(d.joins.week) + ' آخر 7 أيام'),
  );
  const chips = Object.entries(d.live.byGame).sort((a, b) => b[1] - a[1]);
  $('liveGames').replaceChildren(...chips.map(([g, n]) => el('span', 'chip', (NAMES[g] || g) + ': ' + fmt(n) + ' غرفة')));

  $('meta').textContent = 'آخر تحديث ' + new Date(d.now).toLocaleTimeString('ar-SA-u-nu-latn', { hour: 'numeric', minute: '2-digit' }) + ' · يتحدث كل 30 ثانية · الأيام بتوقيت السعودية';
}

function renderRank() {
  const g = data.games;
  const counts = g[range] || {};
  const list = g.ids.map(id => [id, counts[id] || 0]).sort((a, b) => b[1] - a[1]);
  const max = Math.max(1, ...list.map(x => x[1]));
  $('rank').replaceChildren(...list.map(([id, n], i) => {
    const li = el('li', n ? '' : 'zero');
    const track = el('div', 'track');
    const fill = el('div', 'fill');
    fill.style.width = (n / max) * 100 + '%';
    track.append(fill);
    li.append(el('span', 'pos', String(i + 1)), el('span', 'name', NAMES[id] || id), track, el('span', 'n', fmt(n)));
    li.dataset.tip = (NAMES[id] || id) + ': ' + fmt(n) + ' مرة';
    return li;
  }));
  document.querySelectorAll('#range button').forEach(b => b.setAttribute('aria-checked', String(b.dataset.r === range)));
}

// تلميح عند المرور
const tip = $('tip');
function showTip(e) {
  const t = e.target.closest('[data-tip]');
  if (!t) return tip.classList.add('hidden');
  tip.textContent = t.dataset.tip;
  tip.classList.remove('hidden');
  const r = t.getBoundingClientRect();
  const x = e.clientX ?? r.left + r.width / 2, y = e.clientY ?? r.top;
  tip.style.left = Math.min(window.innerWidth - tip.offsetWidth - 8, Math.max(8, x - tip.offsetWidth / 2)) + 'px';
  tip.style.top = Math.max(8, y - tip.offsetHeight - 12) + 'px';
}
document.addEventListener('pointermove', showTip);
document.addEventListener('focusin', showTip);
document.addEventListener('pointerleave', () => tip.classList.add('hidden'));

$('range').onclick = e => {
  const b = e.target.closest('button[data-r]');
  if (!b) return;
  range = b.dataset.r;
  renderRank();
};
$('refresh').onclick = refresh;
$('logout').onclick = () => {
  localStorage.removeItem(KEY); sessionStorage.removeItem(KEY);
  key = ''; data = null;
  showLogin();
};
$('login').onsubmit = async e => {
  e.preventDefault();
  const f = e.target;
  key = f.key.value.trim();
  data = null;
  await refresh();
  if (data) {
    (f.remember.checked ? localStorage : sessionStorage).setItem(KEY, key);
    f.reset();
    startTimer();
  }
};

function startTimer() {
  clearInterval(timer);
  timer = setInterval(refresh, 30000);
}

refresh().then(() => { if (data) startTimer(); });
