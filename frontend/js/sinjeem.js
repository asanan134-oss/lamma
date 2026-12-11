import { repo } from './data.js';
import { load, save, getSeen, resetSeen, markSeen } from './storage.js';
import { openModal } from './modal.js';
import { doubleClickButton } from './confirm.js';
import { showSnack } from './snackbar.js';
import { celebrate } from './celebrate.js';
import { t, displayName } from './i18n.js';

const $ = id => document.getElementById(id);
const POINTS = [100, 200, 300, 400, 500];
const STREAK_FOR_PENALTY = 5;
const PENALTY = 200;
const ADJUST = 100;
const MAX_UNDO = 30;
const KEY = 'sj:state';

let categories = [];
let catById = {};
let state;

// اسم الفريق للعرض: الافتراضي يتبع لغة الواجهة
const nm = i => displayName(state.names[i], 'sj.team' + i);

function freshState(names) {
  return {
    phase: 'setup',
    names: names || [t('sj.team0'), t('sj.team1')],
    scores: [0, 0],
    streaks: [0, 0],
    penalty: [false, false],
    selected: [],
    board: null,     // { cats: [ids], cells: { "cat|pts": { qid, used, winner } } }
    history: [],     // لقطات للتراجع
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

const cellKey = (cat, pts) => `${cat}|${pts}`;
const playedCount = () => state.board ? Object.values(state.board.cells).filter(c => c.used).length : 0;

export async function initSinJeem() {
  categories = await repo.categories();
  catById = Object.fromEntries(categories.map(c => [c.id, c]));
  state = load(KEY, null) || freshState();
  state.history ||= [];

  $('sjName0').oninput = e => { state.names[0] = e.target.value || t('sj.team0'); persist(); };
  $('sjName1').oninput = e => { state.names[1] = e.target.value || t('sj.team1'); persist(); };
  $('sjStart').onclick = startBoard;
  $('sjUndo').onclick = undo;
  $('sjChangeCats').onclick = changeCats;
  doubleClickButton($('sjNewGame'), () => { state = freshState(state.names); persist(); render(); });

  render();
}

function changeCats() {
  state.phase = 'setup';
  state.selected = [];
  persist();
  render();
}

function render() {
  const setup = state.phase === 'setup';
  $('sjSetup').classList.toggle('hidden', !setup);
  $('sjGame').classList.toggle('hidden', setup);
  setup ? renderSetup() : renderGame();
}

function renderSetup() {
  $('sjName0').value = nm(0);
  $('sjName1').value = nm(1);
  const box = $('sjCats');
  box.innerHTML = '';
  for (const c of categories) {
    const b = document.createElement('button');
    const on = state.selected.includes(c.id);
    b.className = 'chip' + (on ? ' selected' : '');
    b.setAttribute('aria-pressed', String(on));
    b.disabled = !on && state.selected.length >= 5;
    b.innerHTML = '<span class="ms chk" aria-hidden="true">check</span>';
    b.append(c.name);
    b.onclick = () => {
      const i = state.selected.indexOf(c.id);
      if (i >= 0) state.selected.splice(i, 1);
      else if (state.selected.length < 5) state.selected.push(c.id);
      persist();
      renderSetup();
    };
    box.appendChild(b);
  }
  $('sjPickCount').textContent = state.selected.length;
  $('sjStart').disabled = state.selected.length !== 5;
}

function startBoard() {
  if (state.selected.length !== 5) return;
  const cells = {};
  for (const cat of state.selected) for (const p of POINTS) cells[cellKey(cat, p)] = { qid: null, used: false, winner: null };
  state.board = { cats: [...state.selected], cells };
  state.phase = 'game';
  state.history = [];
  persist();
  render();
}

function renderGame() {
  // النقاط
  document.querySelectorAll('#sjGame .team-score').forEach(el => {
    const tm = +el.dataset.team;
    el.innerHTML = `
      <div class="name">${esc(nm(tm))}</div>
      <div class="pts">${state.scores[tm]}</div>
      <div class="streak${state.streaks[tm] ? ' hot' : ''}"><span class="ms fill" aria-hidden="true">local_fire_department</span>${esc(t('sj.streak', { n: state.streaks[tm] }))}</div>
      <div class="adj"><button class="btn tonal small" data-d="${ADJUST}">+${ADJUST}</button><button class="btn tonal small" data-d="-${ADJUST}">−${ADJUST}</button></div>`;
    el.querySelectorAll('[data-d]').forEach(b => b.onclick = () => {
      state.scores[tm] = Math.max(0, state.scores[tm] + +b.dataset.d);
      persist();
      renderGame();
    });
  });

  const played = playedCount();
  const total = state.board.cats.length * POINTS.length;
  $('sjCounter').textContent = t('sj.counter', { played, total });
  $('sjUndo').disabled = !state.history.length;

  // شريط العقوبة (ممكن يكون للفريقين بنفس الوقت)
  const bar = $('sjPenalty');
  bar.innerHTML = '';
  [0, 1].filter(tm => state.penalty[tm]).forEach(tm => {
    const row = document.createElement('div');
    row.className = 'row';
    row.innerHTML = `<span class="ms fill" aria-hidden="true">bolt</span><span class="msg">${esc(t('sj.penaltyMsg', { team: nm(tm), n: STREAK_FOR_PENALTY, pts: PENALTY, other: nm(1 - tm) }).replace(/^🔥\s*/u, ''))}</span>`;
    const b = document.createElement('button');
    b.className = 'btn filled small';
    b.textContent = t('sj.penaltyBtn', { pts: PENALTY });
    b.onclick = () => usePenalty(tm);
    row.appendChild(b);
    bar.appendChild(row);
  });
  bar.classList.toggle('hidden', !bar.children.length);

  // اللوحة
  const board = $('sjBoard');
  board.innerHTML = '';
  for (const cat of state.board.cats) {
    const col = document.createElement('div');
    col.className = 'sj-col';
    col.innerHTML = `<div class="sj-head">${esc(catById[cat]?.name || cat)}</div>`;
    for (const p of POINTS) {
      const cell = state.board.cells[cellKey(cat, p)];
      const b = document.createElement('button');
      b.className = 'sj-cell' + (cell.used ? ' used' + (cell.winner != null ? ' w' + cell.winner : '') : '');
      b.disabled = cell.used;
      b.innerHTML = cell.used
        ? `<span class="pv">${p}</span><span class="who">${esc(cell.winner == null ? t('game.nobody') : nm(cell.winner))}</span>`
        : p;
      if (!cell.used) b.onclick = () => openCell(cat, p);
      col.appendChild(b);
    }
    board.appendChild(col);
  }

  // إعلان الفائز
  let banner = $('sjWin');
  if (!banner) {
    banner = document.createElement('div');
    banner.id = 'sjWin';
    banner.className = 'win-banner';
    board.before(banner);
  }
  if (played === total) {
    const [a, b] = state.scores;
    banner.innerHTML = '<span class="ms fill" aria-hidden="true">emoji_events</span>';
    banner.append((a === b
      ? t('sj.tie', { a, b })
      : t('sj.winner', { winner: nm(a > b ? 0 : 1), t0: nm(0), a, b, t1: nm(1) })).replace(/^🏆\s*/u, ''));
    banner.classList.remove('hidden');
  } else banner.classList.add('hidden');
}

async function openCell(cat, pts) {
  const key = cellKey(cat, pts);
  const cell = state.board.cells[key];
  let q = null;
  try {
    if (cell.qid) q = await repo.questionById(cell.qid).catch(() => null);
    if (!q) {
      const r = await repo.randomQuestion(cat, pts, getSeen(`sj:${key}`));
      if (r.cycleReset) resetSeen(`sj:${key}`);
      q = r.question;
      cell.qid = q.id;   // نفس السؤال يطلع لو رجعتوا بدون استهلاك
      persist();
    }
  } catch (e) {
    console.error(e);
    alert(t('sj.fetchError'));
    return;
  }
  const isChallenge = catById[cat]?.type === 'challenge';
  openModal({
    tag: `${catById[cat].name} · ${pts}`,
    text: q.question,
    answer: q.answer,
    revealLabel: isChallenge ? t('sj.revealExamples') : t('modal.reveal'),
    note: q.fallback ? t('modal.arabicOnly') : '',
    seconds: q.seconds,
    buttons: [
      { label: t('game.answered', { team: nm(0) }), cls: 'filled team0', icon: 'check_circle', onClick: () => resolve(key, q, 0) },
      { label: t('game.answered', { team: nm(1) }), cls: 'filled team1', icon: 'check_circle', onClick: () => resolve(key, q, 1) },
      { label: t('game.nobody'), cls: 'outlined', icon: 'block', onClick: () => resolve(key, q, null) },
    ],
  });
}

function resolve(key, q, winner) {
  snapshot();
  const cell = state.board.cells[key];
  cell.used = true;
  cell.winner = winner;
  markSeen(`sj:${key}`, q.id);
  if (winner == null) {
    state.streaks = [0, 0];
  } else {
    state.scores[winner] += q.points;
    state.streaks[winner] += 1;
    state.streaks[1 - winner] = 0;
    if (state.streaks[winner] >= STREAK_FOR_PENALTY) state.penalty[winner] = true;
  }
  persist();
  renderGame();
  if (playedCount() === state.board.cats.length * POINTS.length) {
    const [a, b] = state.scores;
    const css = getComputedStyle(document.documentElement);
    const c0 = css.getPropertyValue('--md-primary').trim(), c1 = css.getPropertyValue('--md-tertiary').trim();
    celebrate({
      title: a === b ? t('cel.tie') : t('cel.win', { team: nm(a > b ? 0 : 1) }),
      sub: t('cel.score', { t0: nm(0), a, b, t1: nm(1) }),
      accent: a >= b ? c0 : c1,
      accent2: a === b ? c1 : undefined,
      newLabel: t('sj.changeCats'),
      newIcon: 'category',
      onNew: changeCats,
    });
    return;
  }
  showSnack(winner == null ? t('snack.nobody') : t('snack.scored', { pts: q.points, team: nm(winner) }),
    { label: t('game.undo'), onClick: undo });
}

function usePenalty(tm) {
  snapshot();
  state.scores[1 - tm] = Math.max(0, state.scores[1 - tm] - PENALTY);
  state.penalty[tm] = false;
  state.streaks[tm] = 0;
  persist();
  renderGame();
  showSnack(t('snack.penalty', { pts: PENALTY, team: nm(1 - tm) }), { label: t('game.undo'), onClick: undo });
}

function esc(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
