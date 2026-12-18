import { load, save } from './storage.js';
import { initSinJeem } from './sinjeem.js';
import { initHuroof } from './huroof.js';
import './games-i18n.js';
import { initMazad } from './mazad.js';
import { initSullam } from './sullam.js';
import { initKhamin } from './khamin.js';
import { initXO } from './xo.js';
import { t, applyStatic, initLangSwitch } from './i18n.js';
import { initRipple } from './ripple.js';
import { initInfo } from './info.js';
import { initRoomHost, wantsPlayerMode, startPlayer, goJoin, checkRoomsAvailable } from './room.js';
import { initMafia, registerMafiaPlayer } from './mafia.js';
import { initBaloot, registerBalootPlayer } from './baloot.js';
import { initMuteButton } from './fx.js';
import { registerHuroofPlayer } from './huroof-room.js';
import { trackVisit, trackGame } from './track.js';

// ستة تصاميم يختار منها المستخدم، ويُحفظ اختياره (lamma:design)
const DESIGNS = [
  { id: 'fun', mode: 'dark', bg: '#1A0B3D', dots: ['#FF3D7F', '#FFC83D', '#2EE6D6'] },
  { id: 'heritage', mode: 'light', bg: '#F4EADB', dots: ['#9C2F24', '#D8912A', '#263F63'] },
  { id: 'sunset', mode: 'dark', bg: '#1E0D26', dots: ['#FFB547', '#FF7A59', '#E05AA8'] },
  { id: 'ocean', mode: 'light', bg: '#F2F7F8', dots: ['#0E5E6F', '#3BC9DB', '#FF6F61'] },
  { id: 'chalk', mode: 'dark', bg: '#1F2A24', dots: ['#F6E27A', '#F49AC1', '#8FD3F4'] },
  { id: 'royal', mode: 'light', bg: '#FBF8F1', dots: ['#0F5132', '#B08D57', '#7A1F2B'] },
];

function initThemes() {
  const root = document.documentElement;
  const box = document.getElementById('designs');
  let design = load('design', 'fun');
  if (!DESIGNS.some(x => x.id === design)) design = 'fun';

  const apply = () => {
    const d = DESIGNS.find(x => x.id === design);
    root.dataset.theme = d.id;
    root.dataset.mode = d.mode;   // قواعد قديمة تعتمد على الفاتح/الداكن
    save('design', d.id);
    box.querySelectorAll('.design-opt').forEach(b => b.setAttribute('aria-checked', String(b.dataset.id === design)));
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', d.bg);
  };
  const render = () => {
    box.innerHTML = '';
    for (const d of DESIGNS) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'design-opt';
      b.dataset.id = d.id;
      b.setAttribute('role', 'menuitemradio');
      b.style.setProperty('--pv-bg', d.bg);
      b.innerHTML = '<span class="radio" aria-hidden="true"></span>'
        + '<span class="prev" aria-hidden="true">' + d.dots.map(c => '<i style="background:' + c + '"></i>').join('') + '</span>'
        + '<span class="txt"><b></b><small></small></span>';
      b.querySelector('b').textContent = t('theme.' + d.id);
      b.querySelector('small').textContent = t('theme.' + d.id + 'Sub');
      b.onclick = () => { design = d.id; apply(); };
      box.appendChild(b);
    }
    apply();
  };
  render();

  // فتح وقفل قائمة التصاميم
  const wrap = document.getElementById('themeMenuWrap');
  const btn = document.getElementById('themeBtn');
  const menu = document.getElementById('themeMenu');
  const close = () => { menu.classList.add('hidden'); btn.setAttribute('aria-expanded', 'false'); };
  btn.onclick = e => {
    e.stopPropagation();
    const open = menu.classList.toggle('hidden') === false;
    btn.setAttribute('aria-expanded', String(open));
  };
  document.addEventListener('click', e => { if (!wrap.contains(e.target)) close(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
}

// اسم «حروف مع»: خانتين (البطاقة وعنوان اللعبة) تتغير مع بعض
function initHuroofName() {
  const inputs = document.querySelectorAll('.huroof-name');
  const name = load('huroofName', '');
  inputs.forEach(inp => {
    inp.value = name;
    inp.addEventListener('input', () => {
      inputs.forEach(o => { if (o !== inp) o.value = inp.value; });
      save('huroofName', inp.value);
    });
  });
}

// التنقل بين الشاشات بدون إعادة تحميل، فاللعبة الجارية تبقى
function show(view) {
  document.querySelectorAll('.view').forEach(v => v.classList.toggle('hidden', v.id !== view));
  document.getElementById('backBtn').classList.toggle('hidden', view === 'home');
  document.body.dataset.view = view;
  save('view', view);
  trackGame(view);
  window.scrollTo(0, 0);
}

// «عندك كود غرفة؟» في الرئيسية (للي فتح الموقع من جواله بدون QR)
function initHomeJoin() {
  const f = document.getElementById('homeJoin');
  if (!f) return;
  checkRoomsAvailable().then(ok => f.classList.toggle('hidden', !ok));
  f.onsubmit = e => {
    e.preventDefault();
    const c = f.code.value.trim();
    if (c) goJoin(c);
  };
}

async function main() {
  applyStatic();
  initLangSwitch();
  initThemes();
  initRipple();
  initMuteButton();
  trackVisit();
  // جوال لاعب داخل غرفة: يشوف شاشة المضيف والجرس فقط
  if (wantsPlayerMode()) { registerMafiaPlayer(); registerBalootPlayer(); registerHuroofPlayer(); await startPlayer(); return; }
  initHuroofName();
  document.querySelectorAll('[data-open]').forEach(b => b.onclick = () => show(b.dataset.open));
  document.getElementById('backBtn').onclick = () => show('home');
  try {
    await Promise.all([initSinJeem(), initHuroof(), initMazad(), initSullam(), initKhamin(), initXO()]);
  } catch (e) {
    console.error(e);
    document.getElementById('loadError').classList.remove('hidden');
  }
  await initRoomHost();
  initMafia();
  initBaloot();
  initHomeJoin();
  const saved = load('view', 'home');
  show(document.getElementById(saved)?.classList.contains('view') && saved !== 'player' ? saved : 'home');
  initInfo();
}

main();
