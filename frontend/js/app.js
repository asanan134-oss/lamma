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

// خمسة ألوان أساس (Material You)، ولكل لون وضع فاتح وداكن
const THEMES = [
  { id: 'gold', color: '#C9A227' },
  { id: 'emerald', color: '#1F8A5E' },
  { id: 'violet', color: '#7B4FD6' },
  { id: 'rose', color: '#D6457A' },
  { id: 'orange', color: '#E8781E' },
];

function initThemes() {
  const root = document.documentElement;
  const box = document.getElementById('themes');
  const modeBtn = document.getElementById('modeBtn');
  let theme = load('theme', 'gold');
  let mode = load('mode', null);
  if (theme === 'light') { theme = 'gold'; mode = mode || 'light'; }   // الثيم القديم «فاتح»
  if (!THEMES.some(x => x.id === theme)) theme = 'gold';
  if (mode !== 'light' && mode !== 'dark') mode = matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';

  const apply = () => {
    root.dataset.theme = theme;
    root.dataset.mode = mode;
    save('theme', theme);
    save('mode', mode);
    box.querySelectorAll('.swatch').forEach(d => {
      const on = d.dataset.id === theme;
      d.classList.toggle('active', on);
      d.setAttribute('aria-checked', String(on));
    });
    modeBtn.querySelector('.ms').textContent = mode === 'dark' ? 'light_mode' : 'dark_mode';
    modeBtn.querySelector('.mode-label').textContent = t(mode === 'dark' ? 'theme.lightMode' : 'theme.dark');
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', getComputedStyle(root).getPropertyValue('--md-surface-container').trim());
  };
  for (const th of THEMES) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'swatch';
    b.dataset.id = th.id;
    b.title = t('theme.' + th.id);
    b.setAttribute('role', 'menuitemradio');
    b.setAttribute('aria-label', b.title);
    b.style.setProperty('--sw', th.color);
    b.innerHTML = '<span class="ms" aria-hidden="true">check</span>';
    b.onclick = () => { theme = th.id; apply(); };
    box.appendChild(b);
  }
  modeBtn.onclick = () => { mode = mode === 'dark' ? 'light' : 'dark'; apply(); };
  apply();

  // فتح وقفل قائمة الألوان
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
