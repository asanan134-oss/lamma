import { repo } from './data.js';
import { load, save, getSeen, resetSeen, markSeen } from './storage.js';
import { openModal } from './modal.js';
import * as HQ from './huroof-room.js';
import { doubleClickButton } from './confirm.js';
import { showSnack } from './snackbar.js';
import { celebrate } from './celebrate.js';
import { t, addStrings } from './i18n.js';

// المباراة: أفضل من 3 جولات. أول فريق يكسب جولتين يفوز، والجولة الثالثة حاسمة
addStrings({
  ar: {
    'hr.decider': 'الجولة الحاسمة', 'hr.bestOf': 'أول فريق يكسب جولتين يفوز بالمباراة',
    'hr.restartRound': 'لوحة جديدة', 'hr.nextRoundBtn': 'الجولة التالية', 'hr.startDecider': 'ابدأ الجولة الحاسمة',
    'hr.newMatch': 'مباراة جديدة', 'hr.roundOver': 'انتهت الجولة', 'hr.matchOver': 'انتهت المباراة',
    'hr.roundWin': 'فاز {team} بالجولة! اضغطوا «الجولة التالية».', 'hr.roundWinDecider': 'فاز {team} بالجولة! التعادل 1-1، والجولة الثالثة حاسمة.',
    'hr.matchWin': 'فاز {team} بالمباراة {a}-{b}! اضغطوا «مباراة جديدة» لبداية جديدة.',
    'hr.roundWinTitle': '{team} كسب الجولة!', 'hr.oneMore': 'باقي له جولة وحدة ويفوز بالمباراة',
    'hr.tied': 'تعادل 1-1… الجولة الحاسمة جاية!', 'hr.champion': 'بطل المباراة', 'hr.matchSub': 'كسب المباراة {a}-{b}',
    'hr.matchLeft': 'الجولة {n} من 3',
  },
  en: {
    'hr.decider': 'Decider round', 'hr.bestOf': 'First team to win 2 rounds wins the match',
    'hr.restartRound': 'New board', 'hr.nextRoundBtn': 'Next round', 'hr.startDecider': 'Start the decider',
    'hr.newMatch': 'New match', 'hr.roundOver': 'Round over', 'hr.matchOver': 'Match over',
    'hr.roundWin': '{team} wins the round! Press "Next round".', 'hr.roundWinDecider': '{team} wins the round! It\'s 1-1, so round 3 decides it.',
    'hr.matchWin': '{team} wins the match {a}-{b}! Press "New match" to start over.',
    'hr.roundWinTitle': '{team} wins the round!', 'hr.oneMore': 'One more round to win the match',
    'hr.tied': "1-1… it's the decider next!", 'hr.champion': 'Match champion', 'hr.matchSub': 'Won the match {a}-{b}',
    'hr.matchLeft': 'Round {n} of 3',
  },
  pt: {
    'hr.decider': 'Rodada decisiva', 'hr.bestOf': 'A primeira equipe a vencer 2 rodadas vence a partida',
    'hr.restartRound': 'Novo quadro', 'hr.nextRoundBtn': 'Próxima rodada', 'hr.startDecider': 'Começar a decisiva',
    'hr.newMatch': 'Nova partida', 'hr.roundOver': 'Fim da rodada', 'hr.matchOver': 'Fim da partida',
    'hr.roundWin': '{team} venceu a rodada! Apertem "Próxima rodada".', 'hr.roundWinDecider': '{team} venceu a rodada! Está 1-1, a rodada 3 decide.',
    'hr.matchWin': '{team} venceu a partida por {a}-{b}! Apertem "Nova partida" para recomeçar.',
    'hr.roundWinTitle': '{team} venceu a rodada!', 'hr.oneMore': 'Falta uma rodada para vencer a partida',
    'hr.tied': '1-1… agora é a decisiva!', 'hr.champion': 'Campeão da partida', 'hr.matchSub': 'Venceu a partida por {a}-{b}',
    'hr.matchLeft': 'Rodada {n} de 3',
  },
});

const $ = id => document.getElementById(id);
const SIZE = 5;              // لوحة 5×5 = 25 خانة
const R = 50;                // نصف قطر السداسي
const W = Math.sqrt(3) * R;  // عرض السداسي
const M = 64;                // هامش الحواف الملونة
const KEY = 'hr:state';
const MAX_UNDO = 50;
const NS = 'http://www.w3.org/2000/svg';
const MARKS = ['●', '■'];
const NEED = 2;              // جولتين للفوز بالمباراة
const MAX_ROUNDS = 3;
// ألوان الفريقين: يختارها المضيف من هذي القائمة (بدون أبيض وأسود)، c = اللون الأساسي، s = الفاتح
const PALETTE = [
  { id: 'red',    c: '#f0565b', s: '#ff8f8a', ar: 'الأحمر',    en: 'Red',    pt: 'Vermelho' },
  { id: 'orange', c: '#f2791f', s: '#ffb77a', ar: 'البرتقالي', en: 'Orange', pt: 'Laranja' },
  { id: 'yellow', c: '#e3a600', s: '#ffdc6e', ar: 'الأصفر',    en: 'Yellow', pt: 'Amarelo' },
  { id: 'green',  c: '#2fae6e', s: '#8fdcae', ar: 'الأخضر',    en: 'Green',  pt: 'Verde' },
  { id: 'teal',   c: '#14a7a0', s: '#86e0da', ar: 'التركوازي', en: 'Teal',   pt: 'Turquesa' },
  { id: 'blue',   c: '#3b7ff2', s: '#9cc2ff', ar: 'الأزرق',    en: 'Blue',   pt: 'Azul' },
  { id: 'purple', c: '#8b5cf6', s: '#c8b3ff', ar: 'البنفسجي',  en: 'Purple', pt: 'Roxo' },
  { id: 'pink',   c: '#e8509a', s: '#ffa3cf', ar: 'الوردي',    en: 'Pink',   pt: 'Rosa' },
];
const COLORS_KEY = 'hr:colors';
const DEFAULT_COLORS = ['red', 'green'];
const pal = id => PALETTE.find(p => p.id === id) || PALETTE[0];
let colorIds = [...DEFAULT_COLORS];
const COLORS = DEFAULT_COLORS.map(id => pal(id).c);   // نفس المصفوفة تنرسل لغرفة الجوالات والاحتفال
addStrings(Object.fromEntries(['ar', 'en', 'pt'].map(l =>
  [l, Object.fromEntries(PALETTE.map(p => ['hr.color.' + p.id, p[l]]))])));
addStrings({ ar: { 'hr.pickColor': 'لون الفريق' }, en: { 'hr.pickColor': 'Team color' }, pt: { 'hr.pickColor': 'Cor do time' } });
// اسم الفريق الافتراضي = اسم لونه، وإذا كتبوا اسم من عندهم يبقى
const DEFAULT_NAMES = new Set(PALETTE.flatMap(p => [p.ar, p.en, p.pt]));
const isDefaultName = n => !n || DEFAULT_NAMES.has(n);
const colorName = i => t('hr.color.' + colorIds[i]);
const defaultNames = () => [colorName(0), colorName(1)];
const nm = i => isDefaultName(state.names[i]) ? colorName(i) : state.names[i];

function loadColors() {
  const saved = load(COLORS_KEY, null);
  if (Array.isArray(saved) && saved.length === 2 && saved[0] !== saved[1] && saved.every(id => PALETTE.some(p => p.id === id))) colorIds = saved;
}

function applyColors() {
  colorIds.forEach((id, i) => { COLORS[i] = pal(id).c; });
  const [a, b] = colorIds.map(pal);
  // نفس متغيرات CSS القديمة (--red للفريق 0 و --green للفريق 1) بس محصورة في شاشة حروف ونافذة السؤال
  for (const node of [$('huroof'), document.querySelector('#modal .modal-box')]) {
    if (!node) continue;
    node.style.setProperty('--red', a.c); node.style.setProperty('--red-soft', a.s);
    node.style.setProperty('--green', b.c); node.style.setProperty('--green-soft', b.s);
  }
}

function renderColorPickers() {
  [0, 1].forEach(tm => {
    const box = $('hrColors' + tm);
    box.innerHTML = '';
    for (const p of PALETTE) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'hr-swatch' + (colorIds[tm] === p.id ? ' on' : '');
      btn.style.setProperty('--sw', p.c);
      btn.title = t('hr.color.' + p.id);
      btn.setAttribute('aria-label', t('hr.color.' + p.id));
      btn.setAttribute('aria-pressed', colorIds[tm] === p.id);
      btn.disabled = colorIds[1 - tm] === p.id;   // ما يصير الفريقين نفس اللون
      btn.onclick = () => setTeamColor(tm, p.id);
      box.append(btn);
    }
  });
}

function setTeamColor(tm, id) {
  if (colorIds[1 - tm] === id || colorIds[tm] === id) return;
  colorIds = tm === 0 ? [id, colorIds[1]] : [colorIds[0], id];
  save(COLORS_KEY, colorIds);
  applyColors();
  render();
  HQ.refresh();
}

let allLetters = [];   // من الـ API
let state;

/*
 * شكل اللوحة: صفوف مزاحة (الصفوف الفردية مزاحة نص خانة لليمين على الشاشة).
 * الفريق 0 (أحمر) يربط الصف الأعلى بالصف الأسفل.
 * الفريق 1 (أخضر) يربط العمود الأيمن بالأيسر.
 * خانات الزوايا تحسب للجهتين اللي تلمسها.
 */
const idx = (r, c) => r * SIZE + c;

function neighbors(i) {
  const r = Math.floor(i / SIZE), c = i % SIZE;
  const odd = r % 2 === 1;
  const deltas = odd
    ? [[0, -1], [0, 1], [-1, 0], [-1, 1], [1, 0], [1, 1]]
    : [[0, -1], [0, 1], [-1, -1], [-1, 0], [1, -1], [1, 0]];
  return deltas
    .map(([dr, dc]) => [r + dr, c + dc])
    .filter(([rr, cc]) => rr >= 0 && rr < SIZE && cc >= 0 && cc < SIZE)
    .map(([rr, cc]) => idx(rr, cc));
}

// يرجع مسار الفوز (قائمة خانات) أو null
function findPath(owner, team) {
  const isStart = i => team === 0 ? Math.floor(i / SIZE) === 0 : i % SIZE === 0;
  const isEnd = i => team === 0 ? Math.floor(i / SIZE) === SIZE - 1 : i % SIZE === SIZE - 1;
  const parent = new Map();
  const queue = [];
  for (let i = 0; i < SIZE * SIZE; i++) {
    if (owner[i] === team && isStart(i)) { parent.set(i, -1); queue.push(i); }
  }
  while (queue.length) {
    const cur = queue.shift();
    if (isEnd(cur)) {
      const path = [];
      for (let p = cur; p !== -1; p = parent.get(p)) path.push(p);
      return path;
    }
    for (const n of neighbors(cur)) {
      if (owner[n] === team && !parent.has(n)) { parent.set(n, cur); queue.push(n); }
    }
  }
  return null;
}

function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function newBoard(names, wins = [0, 0], round = 1, lastLevel = null) {
  const letters = shuffle([...allLetters]).slice(0, SIZE * SIZE);
  return {
    names: names || defaultNames(),
    wins,              // عدد الجولات اللي فازها كل فريق
    round,             // رقم الجولة الحالية
    letters,
    owner: Array(SIZE * SIZE).fill(null),
    pending: {},       // الخانة -> التلميح المفتوح اللي رجعوا منه بدون استهلاك
    turn: 0,           // يبدأ الأحمر
    winner: null,      // فائز الجولة
    matchWinner: null, // فائز المباراة (أول من يوصل جولتين)
    winPath: [],
    history: [],
    lastLevel,         // مستوى آخر تلميح طلع (يستمر بين الجولات)
  };
}

const persist = () => save(KEY, state);

function snapshot() {
  const { history, ...rest } = state;
  state.history.push(JSON.parse(JSON.stringify(rest)));
  if (state.history.length > MAX_UNDO) state.history.shift();
}

function undo() {
  const prev = state.history.pop();
  if (!prev) return;
  state = { ...prev, history: state.history };
  persist();
  render();
}

export async function initHuroof() {
  loadColors();
  applyColors();
  HQ.configure({ teamNames: () => [nm(0), nm(1)], teamColors: COLORS });
  HQ.initHuroofRoomHost();
  allLetters = await repo.letters();
  state = load(KEY, null);
  if (!state || !state.letters?.every(l => allLetters.includes(l))) state = newBoard();
  state.history ||= [];
  state.wins ||= [0, 0];
  state.round ||= 1;
  // نسخ قديمة بدون نظام المباراة: نبدأ مباراة جديدة على نفس اللوحة
  if (state.matchWinner === undefined) {
    state.matchWinner = null;
    if (state.round > MAX_ROUNDS || Math.max(...state.wins) >= NEED) { state.wins = [0, 0]; state.round = 1; }
  }

  [0, 1].forEach(tm => {
    $('hrName' + tm).oninput = e => { state.names[tm] = e.target.value || defaultNames()[tm]; persist(); renderTurn(); };
  });
  $('hrUndo').onclick = undo;
  initMainButton();
  $('hrResetScore').querySelector('.lbl').textContent = t('hr.newMatch');
  doubleClickButton($('hrResetScore'), newMatch);
  const sub = document.createElement('div');
  sub.id = 'hrRoundSub';
  sub.className = 'hr-round-sub';
  $('hrRound').after(sub);
  render();
}

function render() {
  renderColorPickers();
  $('hrName0').value = nm(0);
  $('hrName1').value = nm(1);
  renderTurn();
  renderBoard();
  $('hrUndo').disabled = !state.history.length;
  $('hrWins0').textContent = state.wins[0];
  $('hrWins1').textContent = state.wins[1];
  const decider = state.round >= MAX_ROUNDS;
  $('hrRound').innerHTML = decider ? '<span class="ms fill" aria-hidden="true">local_fire_department</span>' : '';
  $('hrRound').append(roundLabel(state.round));
  $('hrRound').classList.toggle('decider', decider && state.matchWinner == null);
  const mw = state.matchWinner;
  $('hrRoundSub').textContent = mw != null
    ? `${t('hr.matchOver')} · ${nm(mw)} ${state.wins[mw]}-${state.wins[1 - mw]}`
    : t('hr.bestOf');
  $('hrResetScore').classList.toggle('hidden', state.matchWinner != null);
  renderMainButton();
  const win = $('hrWin');
  if (state.winner != null) {
    const w = state.winner;
    const msg = state.matchWinner != null
      ? t('hr.matchWin', { team: nm(w), a: state.wins[w], b: state.wins[1 - w] })
      : t(state.wins[0] === 1 && state.wins[1] === 1 ? 'hr.roundWinDecider' : 'hr.roundWin', { team: nm(w) });
    win.innerHTML = `<span class="ms fill" aria-hidden="true">${state.matchWinner != null ? 'workspace_premium' : 'emoji_events'}</span>`;
    win.append(msg);
    win.classList.toggle('match', state.matchWinner != null);
    win.dataset.team = state.winner;
    win.classList.remove('hidden');
  } else win.classList.add('hidden');
}

function renderTurn() {
  document.querySelectorAll('.hr-team').forEach(el =>
    el.classList.toggle('active', state.winner == null && +el.dataset.team === state.turn));
  $('hrTurn').textContent = state.winner != null ? t(state.matchWinner != null ? 'hr.matchOver' : 'hr.roundOver') : t('hr.turn', { team: nm(state.turn), mark: MARKS[state.turn] });
}

function el(tag, attrs, parent) {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  parent && parent.appendChild(e);
  return e;
}

function renderBoard() {
  const svg = $('hrBoard');
  const boardW = SIZE * W + W / 2;
  const boardH = (SIZE - 1) * 1.5 * R + 2 * R;
  svg.setAttribute('viewBox', `0 0 ${boardW + 2 * M} ${boardH + 2 * M}`);
  svg.innerHTML = '';
  svg.classList.toggle('locked', state.winner != null);

  // الخلفية: أربع مثلثات من الوسط. الأعلى والأسفل للأحمر، اليمين واليسار للأخضر
  const VW = boardW + 2 * M, VH = boardH + 2 * M, cx0 = VW / 2, cy0 = VH / 2;
  const defs = el('defs', {}, svg);
  const clip = el('clipPath', { id: 'hrClip' }, defs);
  el('rect', { x: 0, y: 0, width: VW, height: VH, rx: 28 }, clip);
  const bg = el('g', { 'clip-path': 'url(#hrClip)', class: 'hr-bg' }, svg);
  el('polygon', { points: `0,0 ${VW},0 ${cx0},${cy0}`, class: 'tri t0' }, bg);
  el('polygon', { points: `0,${VH} ${VW},${VH} ${cx0},${cy0}`, class: 'tri t0' }, bg);
  el('polygon', { points: `0,0 0,${VH} ${cx0},${cy0}`, class: 'tri t1' }, bg);
  el('polygon', { points: `${VW},0 ${VW},${VH} ${cx0},${cy0}`, class: 'tri t1' }, bg);

  const onPath = new Set(state.winPath);
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      const i = idx(r, c);
      const cx = M + W / 2 + c * W + (r % 2 ? W / 2 : 0);
      const cy = M + R + r * 1.5 * R;
      const pts = [];
      for (let k = 0; k < 6; k++) {
        const a = Math.PI / 180 * (60 * k - 90);
        pts.push(`${(cx + R * Math.cos(a)).toFixed(1)},${(cy + R * Math.sin(a)).toFixed(1)}`);
      }
      const owner = state.owner[i];
      const g = el('g', {}, svg);
      const hexR = R - 3;   // فراغ صغير بين الخانات
      for (let k = 0; k < 6; k++) {
        const a = Math.PI / 180 * (60 * k - 90);
        pts[k] = `${(cx + hexR * Math.cos(a)).toFixed(1)},${(cy + hexR * Math.sin(a)).toFixed(1)}`;
      }
      const hex = el('polygon', {
        points: pts.join(' '),
        class: 'hex ' + (owner == null ? 'open' : 't' + owner) + (onPath.has(i) ? ' path' : '') + (i === state.lastCell ? ' fresh' : ''),
      }, g);
      // الخانة المكسوبة تتلون بلون الفريق ويختفي حرفها
      if (owner == null) {
        const letter = el('text', { x: cx, y: cy + 13, 'text-anchor': 'middle', class: 'letter' }, g);
        letter.textContent = state.letters[i];
      }
      if (owner == null && state.winner == null) hex.addEventListener('click', () => openCell(i));
    }
  }
}

async function openCell(i) {
  const letter = state.letters[i];
  let h = null;
  try {
    if (state.pending[i]) h = await repo.hintById(state.pending[i]).catch(() => null);
    if (!h) {
      // مستوى الصعوبة ما يتكرر مرتين ورا بعض في اللعبة
      const r = await repo.randomHint(letter, getSeen(`hr:${letter}`), state.lastLevel);
      if (r.cycleReset) resetSeen(`hr:${letter}`);
      h = r.hint;
      state.pending[i] = h.id;
      if (h.level) state.lastLevel = h.level;
      persist();
    }
  } catch (e) {
    console.error(e);
    alert(t('hr.fetchError'));
    return;
  }
  openModal({
    tag: t('hr.letterTag', { letter }),
    badge: h.level ? { label: t('g.lvl.' + h.level), level: h.level } : null,
    text: h.hint,
    answer: h.answer,
    buttons: [
      { label: t('game.answered', { team: nm(0) }), cls: 'filled t0', icon: 'circle', onClick: () => { HQ.endQuestion(); resolve(i, h, 0); } },
      { label: t('game.answered', { team: nm(1) }), cls: 'filled t1', icon: 'square', onClick: () => { HQ.endQuestion(); resolve(i, h, 1); } },
      { label: t('game.nobody'), cls: 'outlined', icon: 'block', onClick: () => { HQ.endQuestion(); resolve(i, h, null); } },
    ],
    onBack: () => HQ.endQuestion(),
  });
  // الغرفة: الجرس وخانة الجواب في الجوالات
  HQ.startQuestion({ answer: h.answer, onAward: team => resolve(i, h, team) });
}

function roundLabel(n) {
  if (n >= MAX_ROUNDS) return t('hr.decider');
  const ord = t('hr.ordinals').split('|').filter(Boolean)[n - 1];
  return ord ? t('hr.round', { n: ord }) : t('hr.round', { n });
}

// الزر الرئيسي يتغير حسب الحالة:
// وسط الجولة «لوحة جديدة» (ضغطتين، نفس رقم الجولة) / بعد الجولة «الجولة التالية» / بعد المباراة «مباراة جديدة»
let armed = null;
function mainMode() {
  if (state.matchWinner != null) return { key: 'hr.newMatch', icon: 'restart_alt', run: newMatch, confirm: false };
  if (state.winner != null) return { key: state.round + 1 >= MAX_ROUNDS ? 'hr.startDecider' : 'hr.nextRoundBtn', icon: 'skip_next', run: nextRound, confirm: false };
  return { key: 'hr.restartRound', icon: 'refresh', run: restartRound, confirm: true };
}
function renderMainButton() {
  const b = $('hrNewGame'), m = mainMode();
  clearTimeout(armed); armed = null; b.classList.remove('confirm');
  b.querySelector('.ms').textContent = m.icon;
  b.querySelector('.lbl').textContent = t(m.key);
}
function initMainButton() {
  $('hrNewGame').addEventListener('click', () => {
    const m = mainMode(), b = $('hrNewGame');
    if (!m.confirm || armed) { renderMainButton(); m.run(); return; }
    b.querySelector('.lbl').textContent = t('game.confirm');
    b.classList.add('confirm');
    armed = setTimeout(renderMainButton, 3000);
  });
}

function newMatch() {
  HQ.resetMatch();
  state = newBoard(state.names, undefined, undefined, state.lastLevel);
  persist();
  render();
}

function nextRound() {
  state = newBoard(state.names, state.wins, Math.min(state.round + 1, MAX_ROUNDS), state.lastLevel);
  persist();
  render();
}

function restartRound() {
  state = newBoard(state.names, state.wins, state.round, state.lastLevel);
  persist();
  render();
}

function resolve(i, h, team) {
  snapshot();
  markSeen(`hr:${state.letters[i]}`, h.id);
  delete state.pending[i];   // لو ما أحد جاوب، المرة الجاية يطلع تلميح ثاني
  state.lastCell = team != null ? i : null;
  if (team != null) {
    state.owner[i] = team;
    const path = findPath(state.owner, team);
    if (path) {
      state.winner = team; state.winPath = path; state.wins[team] += 1;
      if (state.wins[team] >= NEED) state.matchWinner = team;
    }
  }
  state.turn = 1 - state.turn;  // الدور ينتقل بعد كل سؤال
  persist();
  render();
  if (state.winner != null) {
    const w = state.winner;
    const score = { values: state.wins, names: [nm(0), nm(1)], colors: COLORS };
    if (state.matchWinner != null) {
      celebrate({
        big: true,
        kicker: t('hr.champion'),
        title: t('cel.win', { team: nm(w) }),
        sub: t('hr.matchSub', { a: state.wins[w], b: state.wins[1 - w] }),
        score,
        accent: COLORS[w], accent2: COLORS[1 - w],
        newLabel: t('hr.newMatch'),
        newIcon: 'restart_alt',
        onNew: newMatch,
      });
    } else {
      const tied = state.wins[0] === 1 && state.wins[1] === 1;
      celebrate({
        title: t('hr.roundWinTitle', { team: nm(w) }),
        sub: tied ? t('hr.tied') : t('hr.oneMore'),
        score,
        accent: COLORS[w],
        newLabel: t(tied ? 'hr.startDecider' : 'hr.nextRoundBtn'),
        newIcon: tied ? 'local_fire_department' : 'skip_next',
        onNew: nextRound,
      });
    }
    return;
  }
  showSnack(team == null ? t('snack.nobody') : t('snack.cell', { team: nm(team), letter: state.letters[i] }),
    { label: t('game.undo'), onClick: undo });
}

// للاختبار
export const _test = { neighbors, findPath, SIZE };
