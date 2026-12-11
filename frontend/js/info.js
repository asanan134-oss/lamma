// ⓘ نبذة عن كل لعبة: الوصف يجي من الـ backend (GET /api/games?lang=)
// الزر يُضاف تلقائيًا لكل بطاقة فيها [data-open] لها مدخل في backend/data/games.json
// النافذة مستقلة عن نافذة الأسئلة، فما تأثر على أي لعبة شغّالة
import { API_BASE } from './config.js';
import { getLang } from './i18n.js';

const L = {
  ar: { about: 'عن اللعبة', players: 'اللاعبون', goal: 'الهدف', rules: 'القواعد', tip: 'نصيحة للمقدّم', close: 'إغلاق' },
  en: { about: 'About the game', players: 'Players', goal: 'Goal', rules: 'Rules', tip: 'Host tip', close: 'Close' },
  pt: { about: 'Sobre o jogo', players: 'Jogadores', goal: 'Objetivo', rules: 'Regras', tip: 'Dica para o apresentador', close: 'Fechar' },
};
const lbl = k => (L[getLang()] || L.ar)[k];

let games = new Map();
let dlg, lastFocus;

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function buildDialog() {
  dlg = document.createElement('div');
  dlg.className = 'info-scrim hidden';
  dlg.innerHTML = `<div class="info-dialog" role="dialog" aria-modal="true" aria-labelledby="infoTitle">
    <header class="info-head"><span class="info-icon ms fill" aria-hidden="true"></span><h2 id="infoTitle"></h2>
      <button type="button" class="icon-btn info-close"><span class="ms" aria-hidden="true">close</span></button></header>
    <div class="info-body"></div></div>`;
  dlg.querySelector('.info-close').setAttribute('aria-label', lbl('close'));
  dlg.addEventListener('click', e => { if (e.target === dlg || e.target.closest('.info-close')) closeInfo(); });
  // Esc يقفل النافذة فقط ولا يوصل لباقي اللعبة
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !dlg.classList.contains('hidden')) { e.stopPropagation(); e.preventDefault(); closeInfo(); }
  }, true);
  document.body.appendChild(dlg);
}

export function openInfo(id) {
  const g = games.get(id);
  if (!g) return;
  lastFocus = document.activeElement;
  dlg.querySelector('.info-icon').textContent = g.icon || 'info';
  dlg.querySelector('#infoTitle').textContent = g.name;
  const rows = [['group', 'players', g.players], ['flag', 'goal', g.goal]].filter(r => r[2])
    .map(([ic, k, v]) => `<div class="info-row"><span class="ms" aria-hidden="true">${ic}</span><div><b>${lbl(k)}</b><span>${esc(v)}</span></div></div>`).join('');
  const rules = (g.rules || []).map(r => `<li>${esc(r)}</li>`).join('');
  dlg.querySelector('.info-body').innerHTML =
    (g.summary ? `<p class="info-summary">${esc(g.summary)}</p>` : '') + rows +
    (rules ? `<h3><span class="ms" aria-hidden="true">checklist</span>${lbl('rules')}</h3><ul class="info-rules">${rules}</ul>` : '') +
    (g.tip ? `<div class="info-tip"><span class="ms fill" aria-hidden="true">lightbulb</span><div><b>${lbl('tip')}</b><span>${esc(g.tip)}</span></div></div>` : '');
  dlg.classList.remove('hidden');
  dlg.querySelector('.info-body').scrollTop = 0;
  dlg.querySelector('.info-close').focus();
}

export function closeInfo() {
  if (!dlg || dlg.classList.contains('hidden')) return;
  dlg.classList.add('hidden');
  lastFocus?.focus?.();
}

function infoButton(id, extraClass) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'icon-btn info-btn ' + extraClass;
  b.dataset.info = id;
  b.title = lbl('about');
  b.setAttribute('aria-label', `${lbl('about')}: ${games.get(id).name}`);
  b.innerHTML = '<span class="ms" aria-hidden="true">info</span>';
  b.addEventListener('click', e => { e.stopPropagation(); openInfo(id); });
  return b;
}

export async function initInfo() {
  if (!document.querySelector('link[href$="css/info.css"]')) {
    const l = document.createElement('link');
    l.rel = 'stylesheet';
    l.href = 'css/info.css';
    document.head.appendChild(l);
  }
  try {
    const r = await fetch(`${API_BASE}/api/games?lang=${encodeURIComponent(getLang())}`);
    if (!r.ok) throw new Error('HTTP ' + r.status);
    games = new Map((await r.json()).games.map(g => [g.id, g]));
  } catch (e) {
    console.warn('info: could not load games', e);   // الوصف إضافة، فما نوقف اللعبة بسببه
    return;
  }
  buildDialog();

  // زر على كل بطاقة في الرئيسية
  document.querySelectorAll('.game-card').forEach(card => {
    const id = card.querySelector('[data-open]')?.dataset.open;
    if (id && games.has(id) && !card.querySelector('.info-btn')) card.appendChild(infoButton(id, 'info-card'));
  });

  // زر في الشريط العلوي جنب اسم اللعبة، يظهر داخل اللعبة فقط
  const top = document.createElement('button');
  top.type = 'button';
  top.className = 'btn tonal info-top hidden';
  top.innerHTML = '<span class="ms" aria-hidden="true">info</span><span class="lbl"></span>';
  top.addEventListener('click', () => openInfo(document.body.dataset.view));
  document.querySelector('.topbar .logo')?.after(top);
  const sync = () => {
    const g = games.get(document.body.dataset.view);
    top.classList.toggle('hidden', !g);
    if (g) {
      top.querySelector('.lbl').textContent = g.name;
      top.setAttribute('aria-label', `${lbl('about')}: ${g.name}`);
      top.title = lbl('about');
    }
    closeInfo();
  };
  new MutationObserver(sync).observe(document.body, { attributes: true, attributeFilter: ['data-view'] });
  sync();
}
