// «سلّم الصعود»: لكل فريق سلّم من 10 درجات، وكل درجة أصعب من اللي قبلها.
// الصح يطلّعك درجة، والغلط ينزّلك (درجة أو لآخر نقطة أمان)، وأول من يوصل القمة يفوز.
import { openModal } from './modal.js';
import { doubleClickButton } from './confirm.js';
import { showSnack } from './snackbar.js';
import { celebrate } from './celebrate.js';
import { t } from './i18n.js';
import { $, esc, POINTS, Store, getCategories, defaultCats, fetchQuestion, consumeQuestion, renderCatChips, teamName, teamColors, scoreCard, pickRandom, fetchFailed } from './games-common.js';

const KEY = 'sl:state';
const TOP = 10;
const SAFE = [3, 6];

let cats = [], catById = {};
let st;
const S = () => st.s;
const nm = i => teamName(S().names, i);

// صعوبة سؤال الدرجة التالية: درجتين لكل مستوى (100 ثم 200 ... 500)
const ptsFor = step => POINTS[Math.min(Math.ceil((step + 1) / 2), POINTS.length) - 1];
const safeFloor = step => Math.max(0, ...SAFE.filter(x => x <= step));

function fresh(prev) {
  return {
    phase: 'setup',
    names: prev?.names || [t('sj.team0'), t('sj.team1')],
    rule: prev?.rule || 'one',     // one = تنزل درجة (بدون ما تنزل تحت نقطة الأمان) / safe = ترجع لآخر نقطة أمان
    cats: prev?.cats || defaultCats(cats),
    steps: [0, 0],
    starter: prev?.starter ?? 0,
    turn: 0,
    lastChance: false,
    winner: null,                  // 0 | 1 | 'tie'
    pending: null,                 // { cat, pts, qid } السؤال المفتوح حاليًا
    history: [],
  };
}

export async function initSullam() {
  cats = await getCategories();
  catById = Object.fromEntries(cats.map(c => [c.id, c]));
  st = new Store(KEY, () => fresh());
  S().cats = S().cats.filter(id => catById[id]);

  $('slName0').oninput = e => { S().names[0] = e.target.value || t('sj.team0'); st.save(); };
  $('slName1').oninput = e => { S().names[1] = e.target.value || t('sj.team1'); st.save(); };
  $('slRule').onchange = e => { S().rule = e.target.value; st.save(); };
  $('slStart').onclick = start;
  $('slUndo').onclick = () => { if (st.undo()) render(); };
  $('slSetupBtn').onclick = () => { st.s = fresh(S()); st.save(); render(); };
  doubleClickButton($('slNewGame'), () => start(true));
  render();
}

// flip = لعبة ثانية ورا بعض: الفريق اللي يبدأ يتبدّل
function start(flip = false) {
  const s = S();
  if (!s.cats.length) return;
  st.s = { ...fresh(s), phase: 'game' };
  if (flip === true) st.s.starter = 1 - st.s.starter;
  st.s.turn = st.s.starter;
  st.save();
  render();
}

function render() {
  const setup = S().phase === 'setup';
  $('slSetup').classList.toggle('hidden', !setup);
  $('slGame').classList.toggle('hidden', setup);
  setup ? renderSetup() : renderGame();
}

function renderSetup() {
  const s = S();
  $('slName0').value = nm(0);
  $('slName1').value = nm(1);
  $('slRule').value = s.rule;
  renderCatChips($('slCats'), cats, s.cats, () => { st.save(); renderSetup(); });
  $('slPickCount').textContent = s.cats.length;
  $('slStart').disabled = !s.cats.length;
}

function renderGame() {
  const s = S();
  const over = s.winner != null;
  document.querySelectorAll('#slGame .team-score').forEach(el => {
    const i = +el.dataset.team;
    scoreCard(el, { name: nm(i), value: `${s.steps[i]} / ${TOP}`, active: !over && s.turn === i });
  });
  $('slUndo').disabled = !st.canUndo;
  $('slCounter').textContent = over ? t('hr.over') : t('hr.turn', { team: nm(s.turn), mark: '' }).trim();

  // السلالم
  const box = $('slLadders');
  box.innerHTML = '';
  for (const i of [0, 1]) {
    const lad = document.createElement('div');
    lad.className = 'sl-ladder' + (!over && s.turn === i ? ' active' : '');
    lad.dataset.team = i;
    let html = `<div class="sl-title">${esc(nm(i))}</div>`;
    for (let r = TOP; r >= 1; r--) {
      const here = s.steps[i] === r;
      const cls = ['sl-rung', r <= s.steps[i] ? 'done' : '', here ? 'here' : '', SAFE.includes(r) ? 'safe' : '', r === TOP ? 'top' : ''].join(' ');
      html += `<div class="${cls}"><span class="n">${r}</span><span class="p">${ptsFor(r - 1)}</span>${SAFE.includes(r) ? '<span class="ms fill sf" aria-hidden="true">shield</span>' : ''}${r === TOP ? '<span class="ms fill sf" aria-hidden="true">flag</span>' : ''}${here ? '<span class="ms fill token" aria-hidden="true">person</span>' : ''}</div>`;
    }
    html += `<div class="sl-ground${s.steps[i] === 0 ? ' here' : ''}">${s.steps[i] === 0 ? '<span class="ms fill token" aria-hidden="true">person</span>' : ''}<span>${esc(t('sl.ground'))}</span></div>`;
    lad.innerHTML = html;
    box.appendChild(lad);
  }

  // اختيار فقرة السؤال للفريق اللي عليه الدور
  const pick = $('slPick');
  pick.innerHTML = '';
  if (over) {
    const b = document.createElement('div');
    b.className = 'win-banner';
    b.innerHTML = '<span class="ms fill" aria-hidden="true">emoji_events</span>';
    b.append(s.winner === 'tie' ? t('cel.tie') : t('cel.win', { team: nm(s.winner) }));
    pick.appendChild(b);
    return;
  }
  const pts = ptsFor(s.steps[s.turn]);
  const head = document.createElement('p');
  head.className = 'hint sl-ask';
  head.textContent = (s.lastChance ? t('sl.lastChance', { team: nm(s.turn) }) + ' ' : '') + t('sl.ask', { team: nm(s.turn), n: s.steps[s.turn] + 1, pts });
  pick.appendChild(head);
  const grid = document.createElement('div');
  grid.className = 'cat-grid sl-cats';
  for (const id of s.cats) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'chip';
    b.textContent = catById[id]?.name || id;
    b.onclick = () => ask(id);
    grid.appendChild(b);
  }
  const r = document.createElement('button');
  r.type = 'button';
  r.className = 'chip selected';
  r.innerHTML = '<span class="ms" aria-hidden="true">casino</span>';
  r.append(t('g.random'));
  r.onclick = () => ask(pickRandom(s.cats));
  grid.appendChild(r);
  pick.appendChild(grid);
}

async function ask(cat) {
  const s = S();
  const pts = ptsFor(s.steps[s.turn]);
  let q;
  try {
    const same = s.pending && s.pending.cat === cat && s.pending.pts === pts;
    q = await fetchQuestion(cat, pts, same ? s.pending.qid : null);
    s.pending = { cat, pts, qid: q.id };
    st.save();
  } catch (e) { return fetchFailed(e); }
  const team = s.turn;
  const isChallenge = catById[cat]?.type === 'challenge';
  openModal({
    tag: `${catById[cat]?.name || cat} · ${t('sl.stepTag', { n: s.steps[team] + 1, pts })}`,
    text: q.question,
    answer: q.answer,
    revealLabel: isChallenge ? t('sj.revealExamples') : t('modal.reveal'),
    note: q.fallback ? t('modal.arabicOnly') : '',
    seconds: q.seconds,
    buttons: [
      { label: t('sl.up', { team: nm(team) }), cls: `filled team${team}`, icon: 'arrow_upward', onClick: () => resolve(true, q) },
      { label: t('sl.down'), cls: 'outlined', icon: 'arrow_downward', onClick: () => resolve(false, q) },
    ],
  });
}

function resolve(correct, q) {
  st.snap();
  const s = S();
  const i = s.turn;
  const before = s.steps[i];
  if (correct) s.steps[i] = Math.min(TOP, before + 1);
  else s.steps[i] = s.rule === 'safe' ? safeFloor(before) : Math.max(before - 1, safeFloor(before));
  consumeQuestion(s.pending.cat, s.pending.pts, q.id);
  s.pending = null;

  if (s.lastChance) {
    // الفريق الثاني أخذ فرصته الأخيرة بعد ما وصل الأول القمة
    s.winner = s.steps[i] === TOP ? 'tie' : 1 - i;
    s.lastChance = false;
  } else if (s.steps[i] === TOP) {
    // عشان العدل: لو اللي بدأ وصل والثاني على الدرجة 9، الثاني ياخذ دوره الأخير
    if (i === s.starter && s.steps[1 - i] === TOP - 1) { s.lastChance = true; s.turn = 1 - i; }
    else s.winner = i;
  } else s.turn = 1 - i;

  st.save();
  renderGame();
  if (s.winner != null) return finish();
  const msg = correct ? t('sl.snackUp', { team: nm(i), n: s.steps[i] })
    : s.steps[i] === before ? t('sl.snackSafe', { team: nm(i), n: s.steps[i] })
    : t('sl.snackDown', { team: nm(i), n: s.steps[i] });
  showSnack(msg, { label: t('game.undo'), onClick: () => { if (st.undo()) render(); } });
}

function finish() {
  const s = S();
  const [c0, c1] = teamColors();
  celebrate({
    title: s.winner === 'tie' ? t('cel.tie') : t('cel.win', { team: nm(s.winner) }),
    sub: s.winner === 'tie' ? t('sl.tieSub') : t('sl.winSub'),
    accent: s.winner === 1 ? c1 : c0,
    accent2: s.winner === 'tie' ? c1 : undefined,
    newLabel: t('game.new'),
    onNew: () => start(true),
  });
}
