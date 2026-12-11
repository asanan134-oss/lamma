// «إكس أو بالأسئلة»: لوحة 3×3 أو 4×4، وكل خانة لها فقرة.
// تجاوب صح تحط علامتك، وأول فريق يكمّل صف أو عمود أو قطر يفوز بالجولة.
import { openModal } from './modal.js';
import { doubleClickButton } from './confirm.js';
import { showSnack } from './snackbar.js';
import { celebrate } from './celebrate.js';
import { t } from './i18n.js';
import { $, esc, Store, getCategories, defaultCats, fetchQuestion, consumeQuestion, renderCatChips, teamName, teamColors, shuffle, fetchFailed, LEVELS, nextLevel, levelOf, pickRandom } from './games-common.js';

const KEY = 'xo:state';
const MARKS = ['close', 'circle'];   // الفريق الأول X والثاني O

let cats = [], catById = {};
let st;
const S = () => st.s;
const nm = i => teamName(S().names, i);

function fresh(prev) {
  return {
    phase: 'setup',
    names: prev?.names || [t('sj.team0'), t('sj.team1')],
    size: prev?.size || 3,
    cats: prev?.cats || defaultCats(cats),
    wins: [0, 0],
    round: 1,
    starter: 0,
    turn: 0,
    board: [],     // [{ cat, pts, owner, qid }] — pts تتحدد لما تنفتح الخانة
    lastLevel: null,   // مستوى آخر سؤال انلعب، والجاي يكون غيره
    line: null,    // خانات الخط الفائز
    draw: false,
    history: [],
  };
}

function buildBoard() {
  const s = S();
  const n = s.size;
  let pool = [];
  const board = [];
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    if (!pool.length) pool = shuffle(s.cats);
    board.push({ cat: pool.pop(), pts: null, owner: null, qid: null });
  }
  s.board = board;
  s.line = null;
  s.draw = false;
  s.turn = s.starter;
}

function lines(n) {
  const L = [];
  for (let i = 0; i < n; i++) {
    L.push([...Array(n)].map((_, j) => i * n + j));
    L.push([...Array(n)].map((_, j) => j * n + i));
  }
  L.push([...Array(n)].map((_, j) => j * n + j));
  L.push([...Array(n)].map((_, j) => j * n + (n - 1 - j)));
  return L;
}

export async function initXO() {
  cats = await getCategories();
  catById = Object.fromEntries(cats.map(c => [c.id, c]));
  st = new Store(KEY, () => fresh());
  S().cats = S().cats.filter(id => catById[id]);

  $('xoName0').oninput = e => { S().names[0] = e.target.value || t('sj.team0'); st.save(); };
  $('xoName1').oninput = e => { S().names[1] = e.target.value || t('sj.team1'); st.save(); };
  $('xoSize').onchange = e => { S().size = +e.target.value; st.save(); };
  $('xoStart').onclick = start;
  $('xoUndo').onclick = () => { if (st.undo()) render(); };
  $('xoNext').onclick = nextRound;
  $('xoSetupBtn').onclick = () => { const p = S(); st.s = { ...fresh(p), wins: p.wins, round: p.round, starter: p.starter }; st.save(); render(); };
  doubleClickButton($('xoReset'), () => { const s = S(); s.wins = [0, 0]; s.round = 1; st.s.history = []; st.save(); render(); });
  render();
}

function start() {
  const s = S();
  if (!s.cats.length) return;
  st.s = { ...fresh(s), phase: 'game', wins: s.wins, round: s.round, starter: s.starter };
  buildBoard();
  st.save();
  render();
}

function nextRound() {
  st.snap();
  const s = S();
  s.round++;
  s.starter = 1 - s.starter;
  buildBoard();
  st.save();
  render();
}

function render() {
  const setup = S().phase === 'setup';
  $('xoSetup').classList.toggle('hidden', !setup);
  $('xoGame').classList.toggle('hidden', setup);
  setup ? renderSetup() : renderGame();
}

function renderSetup() {
  const s = S();
  $('xoName0').value = nm(0);
  $('xoName1').value = nm(1);
  $('xoSize').value = String(s.size);
  renderCatChips($('xoCats'), cats, s.cats, () => { st.save(); renderSetup(); });
  $('xoPickCount').textContent = s.cats.length;
  $('xoStart').disabled = !s.cats.length;
}

function renderGame() {
  const s = S();
  const over = !!s.line || s.draw;
  document.querySelectorAll('#xoGame .team-score').forEach(el => {
    const i = +el.dataset.team;
    el.classList.toggle('active-turn', !over && s.turn === i);
    el.innerHTML = `<div class="name"><span class="ms xo-mk" aria-hidden="true">${MARKS[i]}</span> ${esc(nm(i))}</div><div class="pts">${s.wins[i]}</div><div class="streak">${esc(t('xo.wins'))}</div>`;
  });
  $('xoCounter').textContent = t('hr.round', { n: s.round });
  $('xoUndo').disabled = !st.canUndo;
  $('xoTurn').textContent = s.line ? t('cel.win', { team: nm(s.board[s.line[0]].owner) })
    : s.draw ? t('xo.draw') : t('hr.turn', { team: nm(s.turn), mark: '' }).trim();
  $('xoTurn').dataset.team = over ? '' : s.turn;
  $('xoNext').classList.toggle('hidden', !over);

  const board = $('xoBoard');
  board.style.setProperty('--n', s.size);
  board.innerHTML = '';
  s.board.forEach((cell, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'xo-cell' + (cell.owner != null ? ' own' + cell.owner : '') + (s.line?.includes(i) ? ' line' : '');
    b.disabled = cell.owner != null || over;
    if (cell.owner != null) b.innerHTML = `<span class="ms xo-big" aria-hidden="true">${MARKS[cell.owner]}</span><span class="xo-cat">${esc(catById[cell.cat]?.name || '')}</span>`;
    else b.innerHTML = `<span class="xo-cat">${esc(catById[cell.cat]?.name || cell.cat)}</span>`;
    if (cell.owner == null && !over) b.onclick = () => ask(i);
    board.appendChild(b);
  });
}

async function ask(i) {
  const s = S();
  const cell = s.board[i];
  let q;
  try {
    // الصعوبة تنختار لما تنفتح الخانة: سهل/متوسط/صعب، وما يتكرر نفس المستوى ورا بعض
    if (!cell.qid || !cell.pts) { cell.pts = pickRandom(LEVELS[nextLevel(s.lastLevel)]); cell.qid = null; }
    q = await fetchQuestion(cell.cat, cell.pts, cell.qid);
    cell.qid = q.id;
    st.save();
  } catch (e) { return fetchFailed(e); }
  const team = s.turn;
  const isChallenge = catById[cell.cat]?.type === 'challenge';
  openModal({
    tag: `${catById[cell.cat]?.name || cell.cat} · ${t('g.lvl.' + levelOf(cell.pts))}`,
    text: q.question,
    answer: q.answer,
    revealLabel: isChallenge ? t('sj.revealExamples') : t('modal.reveal'),
    note: q.fallback ? t('modal.arabicOnly') : '',
    seconds: q.seconds,
    buttons: [
      { label: t('xo.right', { team: nm(team) }), cls: `filled team${team}`, icon: MARKS[team], onClick: () => resolve(i, true, q) },
      { label: t('xo.wrong'), cls: 'outlined', icon: 'swap_horiz', onClick: () => resolve(i, false, q) },
    ],
  });
}

function resolve(i, correct, q) {
  st.snap();
  const s = S();
  const cell = s.board[i];
  const team = s.turn;
  consumeQuestion(cell.cat, cell.pts, q.id);
  s.lastLevel = levelOf(cell.pts);
  cell.qid = null;   // لو انغلطت، الخانة تاخذ سؤال جديد بمستوى جديد المرة الجاية
  cell.pts = null;
  if (correct) {
    cell.owner = team;
    const win = lines(s.size).find(L => L.every(k => s.board[k].owner === team));
    if (win) {
      s.line = win;
      s.wins[team]++;
    } else if (s.board.every(c => c.owner != null)) s.draw = true;
  }
  if (!s.line && !s.draw) s.turn = 1 - team;
  st.save();
  renderGame();

  if (s.line) {
    const [c0, c1] = teamColors();
    celebrate({
      title: t('cel.win', { team: nm(team) }),
      sub: t('cel.score', { t0: nm(0), a: s.wins[0], b: s.wins[1], t1: nm(1) }),
      accent: team ? c1 : c0,
      newLabel: t('hr.nextRound'),
      newIcon: 'refresh',
      onNew: nextRound,
    });
    return;
  }
  showSnack(correct ? t('xo.snackMark', { team: nm(team) }) : t('xo.snackWrong', { team: nm(1 - team) }),
    { label: t('game.undo'), onClick: () => { if (st.undo()) render(); } });
}
