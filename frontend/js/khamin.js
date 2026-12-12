// «خمّن الكلمة بالتلميحات»: كلمة سرية و5 تلميحات تنكشف وحدة ورا الثانية.
// كل ما خمّنتوا أبكر كسبتوا أكثر (5، 4، 3، 2، 1)، والتخمين الغلط يعطي الدور للخصم ويكشف تلميح.
import { repo } from './data.js';
import { getSeen, resetSeen, markSeen } from './storage.js';
import { doubleClickButton } from './confirm.js';
import { showSnack } from './snackbar.js';
import { celebrate } from './celebrate.js';
import { t } from './i18n.js';
import { room, isHost } from './room.js';
import './modal.js';
const hostPeek = () => isHost() && !!room.code;   // المضيف يشوف الكلمة، والجوالات لا
import { $, esc, Store, teamName, teamColors, scoreCard, fetchFailed, nextLevel, otherLevels, levelBadge } from './games-common.js';

const KEY = 'kh:state';
const SEEN = 'kh:words';
const HINTS = 5;

let st;
let word = null;      // الكلمة الحالية من الـ API { id, word, hints }
let peek = false;     // المقدّم يشوف الكلمة
const S = () => st.s;
const nm = i => teamName(S().names, i);
const value = shown => HINTS + 1 - shown;

function fresh(prev) {
  return {
    phase: 'setup',
    names: prev?.names || [t('sj.team0'), t('sj.team1')],
    total: prev?.total || 10,
    scores: [0, 0],
    n: 1,
    round: null,   // { id, level, shown, turn, lastTries, result: null | { team: 0|1|null, pts } }
    lastLevel: null, // مستوى الكلمة اللي قبل، والجاية تكون غيره
    history: [],
  };
}

export async function initKhamin() {
  st = new Store(KEY, () => fresh());
  $('khName0').oninput = e => { S().names[0] = e.target.value || t('sj.team0'); st.save(); };
  $('khName1').oninput = e => { S().names[1] = e.target.value || t('sj.team1'); st.save(); };
  $('khTotal').onchange = e => { S().total = +e.target.value; st.save(); };
  $('khStart').onclick = start;
  $('khUndo').onclick = undo;
  $('khSetupBtn').onclick = () => { st.s = fresh(S()); st.save(); render(); };
  doubleClickButton($('khNewGame'), start);
  render();
}

function undo() { if (st.undo()) { peek = false; render(); } }

async function start() {
  st.s = { ...fresh(S()), phase: 'game' };
  await newRound(0);
  st.save();
  render();
}

async function newRound(turn) {
  const s = S();
  try {
    // مستوى غير اللي قبله. لو خلصت كلماته نجرب المستوى الثالث، ثم نفس المستوى السابق (للضرورة فقط)
    // وما تبدأ دورة جديدة إلا لما تخلص كل الكلمات، فما تتكرر كلمة قبل ما تطلع الكل
    const first = nextLevel(s.lastLevel);
    let r = null;
    for (const level of [first, ...otherLevels(first, s.lastLevel), ...(s.lastLevel ? [s.lastLevel] : [])]) {
      r = await repo.randomWord(getSeen(SEEN), level);
      if (!r.cycleReset) break;
    }
    if (r.cycleReset) { resetSeen(SEEN); r = await repo.randomWord([], first); }
    word = r.word;
  } catch (e) { fetchFailed(e); word = null; s.round = null; return; }
  peek = false;
  s.round = { id: word.id, level: word.level, shown: 1, turn, lastTries: 0, result: null };
}

const isOver = () => S().n > S().total;

async function render() {
  const setup = S().phase === 'setup';
  $('khSetup').classList.toggle('hidden', !setup);
  $('khGame').classList.toggle('hidden', setup);
  if (setup) {
    $('khName0').value = nm(0);
    $('khName1').value = nm(1);
    $('khTotal').value = String(S().total);
    return;
  }
  const r = S().round;
  if (r && !isOver() && word?.id !== r.id) {
    try { word = await repo.wordById(r.id); } catch (e) { return fetchFailed(e); }
  }
  renderGame();
}

function renderGame() {
  const s = S();
  const r = s.round;
  document.querySelectorAll('#khGame .team-score').forEach(el => {
    const i = +el.dataset.team;
    scoreCard(el, { name: nm(i), value: s.scores[i], active: r && !r.result && !isOver() && r.turn === i });
  });
  $('khUndo').disabled = !st.canUndo;
  $('khCounter').textContent = isOver() ? t('hr.over') : t('kh.counter', { n: s.n, total: s.total });

  const stage = $('khStage');
  if (isOver()) {
    const [a, b] = s.scores;
    stage.innerHTML = `<div class="win-banner"><span class="ms fill" aria-hidden="true">emoji_events</span>${esc(a === b ? t('cel.tie') : t('cel.win', { team: nm(a > b ? 0 : 1) }))} · ${esc(t('cel.score', { t0: nm(0), a, b, t1: nm(1) }))}</div>`;
    return;
  }
  if (!r || !word) {
    stage.innerHTML = '';
    const b = document.createElement('button');
    b.className = 'btn filled big';
    b.textContent = t('kh.next');
    b.onclick = async () => { await newRound(s.round?.turn ?? 0); st.save(); renderGame(); };
    stage.appendChild(b);
    return;
  }

  const done = !!r.result;
  const hints = word.hints.map((h, i) => i < r.shown || done
    ? `<li class="open${i === r.shown - 1 && !done ? ' fresh' : ''}"><span class="num">${i + 1}</span><span dir="auto">${esc(h)}</span></li>`
    : `<li class="locked"><span class="num">${i + 1}</span><span class="ms" aria-hidden="true">lock</span><span>${esc(t('kh.locked', { pts: value(i + 1) }))}</span></li>`).join('');

  let bottom;
  if (done) {
    const res = r.result;
    bottom = `
      <div class="kh-result">${res.team == null ? esc(t('kh.nobody')) : esc(t('snack.scored', { pts: res.pts, team: nm(res.team) }))}</div>
      <div class="actions"><button type="button" class="btn filled big" id="khNext"><span class="ms flip" aria-hidden="true">arrow_forward</span>${esc(s.n >= s.total ? t('kh.finish') : t('kh.next'))}</button></div>`;
  } else {
    bottom = `
      <div class="kh-turn">${esc(t('kh.turn', { team: nm(r.turn), pts: value(r.shown) }))}</div>
      <div class="actions">
        <button type="button" class="btn filled big team${r.turn}" id="khRight"><span class="ms fill" aria-hidden="true">check_circle</span>${esc(t('kh.right', { team: nm(r.turn), pts: value(r.shown) }))}</button>
        <button type="button" class="btn outlined big" id="khWrong"><span class="ms" aria-hidden="true">swap_horiz</span>${esc(r.shown < HINTS ? t('kh.wrong') : t('kh.wrongLast'))}</button>
      </div>
      <div class="actions kh-host">
        <button type="button" class="btn text small" id="khPeek"><span class="ms" aria-hidden="true">${peek ? 'visibility_off' : 'visibility'}</span>${esc(t(peek ? 'kh.hide' : 'kh.peek'))}</button>
        <button type="button" class="btn text small" id="khSkip"><span class="ms" aria-hidden="true">skip_next</span>${esc(t('kh.skip'))}</button>
      </div>`;
  }

  stage.innerHTML = `
    <div class="g-card kh-card">
      ${word.level ? `<div class="kh-level">${levelBadge(word.level)}</div>` : ''}
      <div class="kh-word${done || peek || hostPeek() ? '' : ' hidden'}${done ? '' : ' host-only'}" dir="auto">${!done && hostPeek() && !peek ? `<small class="kh-lock">${esc(t('modal.hostOnly'))}</small>` : ''}${esc(word.word)}</div>
      ${word.fallback ? `<p class="hint">${esc(t('modal.arabicOnly'))}</p>` : ''}
      <ol class="kh-hints">${hints}</ol>
      ${bottom}
    </div>`;

  if (done) { $('khNext').onclick = next; return; }
  $('khRight').onclick = () => resolve(true);
  $('khWrong').onclick = () => resolve(false);
  $('khPeek').onclick = () => { peek = !peek; renderGame(); };
  $('khSkip').onclick = () => { st.snap(); r.result = { team: null, pts: 0 }; markSeen(SEEN, r.id); st.save(); renderGame(); };
}

function resolve(correct) {
  st.snap();
  const s = S();
  const r = s.round;
  const team = r.turn;
  if (correct) {
    const pts = value(r.shown);
    s.scores[team] += pts;
    r.result = { team, pts };
    markSeen(SEEN, r.id);
    showSnack(t('snack.scored', { pts, team: nm(team) }), { label: t('game.undo'), onClick: undo });
  } else if (r.shown < HINTS) {
    r.shown++;
    r.turn = 1 - team;
  } else if (++r.lastTries >= 2) {
    // التلميح الأخير وما عرفها ولا فريق
    r.result = { team: null, pts: 0 };
    markSeen(SEEN, r.id);
  } else r.turn = 1 - team;
  st.save();
  renderGame();
}

async function next() {
  st.snap();
  const s = S();
  // الفريق اللي يبدأ يتناوب مع كل كلمة
  const starter = s.n % 2;
  s.lastLevel = s.round?.level || s.lastLevel;
  s.n++;
  if (isOver()) {
    st.save();
    renderGame();
    const [a, b] = s.scores;
    const [c0, c1] = teamColors();
    celebrate({
      title: a === b ? t('cel.tie') : t('cel.win', { team: nm(a > b ? 0 : 1) }),
      sub: t('cel.score', { t0: nm(0), a, b, t1: nm(1) }),
      accent: a >= b ? c0 : c1,
      accent2: a === b ? c1 : undefined,
      newLabel: t('game.new'),
      onNew: start,
    });
    return;
  }
  await newRound(starter);
  st.save();
  renderGame();
}
