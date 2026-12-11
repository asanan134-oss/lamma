// «مزاد الأسئلة»: يطلع موضوع السؤال بس، وكل فريق يراهن من نقاطه.
// الأعلى رهانًا يجاوب: صح يكسب رهانه، غلط يخسره.
import { openModal } from './modal.js';
import { doubleClickButton } from './confirm.js';
import { showSnack } from './snackbar.js';
import { celebrate } from './celebrate.js';
import { t } from './i18n.js';
import { $, esc, Store, getCategories, defaultCats, fetchQuestion, consumeQuestion, renderCatChips, teamName, teamColors, scoreCard, pickRandom, fetchFailed, LEVELS, nextLevel, levelBadge, levelOf } from './games-common.js';

const KEY = 'mz:state';
const MIN_BID = 50;
const STEP = 50;

let cats = [], catById = {};
let st;
const S = () => st.s;
const nm = i => teamName(S().names, i);

function fresh(prev) {
  return {
    phase: 'setup',
    names: prev?.names || [t('sj.team0'), t('sj.team1')],
    startPts: prev?.startPts || 1000,
    rounds: prev?.rounds || 10,
    cats: prev?.cats || defaultCats(cats),
    scores: [0, 0],
    round: 1,
    topic: null,      // { cat, pts, level, qid }
    lastLevel: null,  // مستوى آخر سؤال انلعب، والجاي يكون غيره
    bids: [MIN_BID, MIN_BID],
    history: [],
  };
}

const maxBid = i => Math.max(S().scores[i], MIN_BID);
const isOver = () => S().round > S().rounds;

function newTopic() {
  const s = S();
  const pool = s.cats.filter(id => catById[id]);
  const level = nextLevel(s.lastLevel);
  s.topic = { cat: pickRandom(pool.length ? pool : Object.keys(catById)), pts: pickRandom(LEVELS[level]), level, qid: null };
  s.bids = [MIN_BID, MIN_BID];
}

export async function initMazad() {
  cats = await getCategories();
  catById = Object.fromEntries(cats.map(c => [c.id, c]));
  st = new Store(KEY, () => fresh());
  S().cats = S().cats.filter(id => catById[id]);

  $('mzName0').oninput = e => { S().names[0] = e.target.value || t('sj.team0'); st.save(); };
  $('mzName1').oninput = e => { S().names[1] = e.target.value || t('sj.team1'); st.save(); };
  $('mzStartPts').onchange = e => { S().startPts = +e.target.value; st.save(); };
  $('mzRounds').onchange = e => { S().rounds = +e.target.value; st.save(); };
  $('mzStart').onclick = start;
  $('mzUndo').onclick = () => { if (st.undo()) render(); };
  $('mzSetupBtn').onclick = () => { st.s = fresh(S()); st.save(); render(); };
  doubleClickButton($('mzNewGame'), () => { start(); });
  render();
}

function start() {
  const s = S();
  if (!s.cats.length) return;
  st.s = { ...fresh(s), phase: 'game', scores: [s.startPts, s.startPts] };
  newTopic();
  st.save();
  render();
}

function render() {
  const setup = S().phase === 'setup';
  $('mzSetup').classList.toggle('hidden', !setup);
  $('mzGame').classList.toggle('hidden', setup);
  setup ? renderSetup() : renderGame();
}

function renderSetup() {
  const s = S();
  $('mzName0').value = nm(0);
  $('mzName1').value = nm(1);
  $('mzStartPts').value = String(s.startPts);
  $('mzRounds').value = String(s.rounds);
  renderCatChips($('mzCats'), cats, s.cats, () => { st.save(); renderSetup(); });
  $('mzPickCount').textContent = s.cats.length;
  $('mzStart').disabled = !s.cats.length;
}

function renderGame() {
  const s = S();
  document.querySelectorAll('#mzGame .team-score').forEach(el => {
    const i = +el.dataset.team;
    scoreCard(el, { name: nm(i), value: s.scores[i] });
  });
  $('mzCounter').textContent = isOver() ? t('hr.over') : t('mz.counter', { n: s.round, total: s.rounds });
  $('mzUndo').disabled = !st.canUndo;

  const stage = $('mzStage');
  if (isOver()) { stage.innerHTML = ''; stage.appendChild(resultBanner()); return; }

  // تصحيح الرهان لو تغيرت النقاط (مثلًا بعد تراجع)
  s.bids = s.bids.map((b, i) => Math.min(Math.max(b, MIN_BID), maxBid(i)));
  s.topic.level ||= levelOf(s.topic.pts);
  const cat = catById[s.topic.cat];
  const stars = s.topic.pts / 100;
  stage.innerHTML = `
    <div class="g-card mz-topic">
      <div class="g-label">${esc(t('mz.topic'))}</div>
      <div class="mz-cat">${esc(cat?.name || s.topic.cat)}</div>
      <div class="g-diff" title="${esc(t('g.difficulty'))}">${levelBadge(s.topic.level)}${'<span class="ms fill" aria-hidden="true">star</span>'.repeat(stars)}${'<span class="ms" aria-hidden="true">star</span>'.repeat(5 - stars)}<b>${s.topic.pts}</b></div>
      <button type="button" class="btn text small" id="mzReroll"><span class="ms" aria-hidden="true">casino</span>${esc(t('mz.reroll'))}</button>
    </div>
    <div class="mz-bids">
      ${[0, 1].map(i => `
      <div class="mz-bid" data-team="${i}">
        <div class="g-label">${esc(t('mz.bidOf', { team: nm(i) }))}</div>
        <div class="stepper">
          <button type="button" class="icon-btn" data-team="${i}" data-d="-${STEP}" aria-label="−${STEP}"><span class="ms" aria-hidden="true">remove</span></button>
          <input type="number" inputmode="numeric" min="${MIN_BID}" max="${maxBid(i)}" step="${STEP}" value="${s.bids[i]}" data-team="${i}">
          <button type="button" class="icon-btn" data-team="${i}" data-d="${STEP}" aria-label="+${STEP}"><span class="ms" aria-hidden="true">add</span></button>
        </div>
        <div class="quick">
          <button type="button" class="btn tonal small" data-team="${i}" data-set="${MIN_BID}">${esc(t('mz.min'))}</button>
          <button type="button" class="btn tonal small" data-team="${i}" data-set="half">½</button>
          <button type="button" class="btn tonal small" data-team="${i}" data-set="all"><span class="ms fill" aria-hidden="true">bolt</span>${esc(t('mz.allIn'))}</button>
        </div>
      </div>`).join('')}
    </div>
    <div class="mz-go" id="mzGo"></div>`;

  $('mzReroll').onclick = () => { newTopic(); st.save(); renderGame(); };
  const setBid = (i, v) => {
    s.bids[i] = Math.min(Math.max(Math.round(v / STEP) * STEP || MIN_BID, MIN_BID), maxBid(i));
    st.save();
    renderGame();
  };
  stage.querySelectorAll('[data-d]').forEach(b => b.onclick = () => setBid(+b.dataset.team, s.bids[+b.dataset.team] + +b.dataset.d));
  stage.querySelectorAll('[data-set]').forEach(b => b.onclick = () => {
    const i = +b.dataset.team, v = b.dataset.set;
    setBid(i, v === 'all' ? maxBid(i) : v === 'half' ? Math.floor(maxBid(i) / 2) : +v);
  });
  stage.querySelectorAll('input[type=number]').forEach(inp => inp.onchange = () => setBid(+inp.dataset.team, +inp.value));

  // زر الكشف: الأعلى رهانًا يجاوب، وفي التعادل المقدّم يختار
  const go = $('mzGo');
  const [a, b] = s.bids;
  if (a === b) {
    go.innerHTML = `<p class="hint">${esc(t('mz.tieBid'))}</p>`;
    const row = document.createElement('div');
    row.className = 'actions';
    [0, 1].forEach(i => {
      const btn = document.createElement('button');
      btn.className = `btn filled team${i}`;
      btn.innerHTML = '<span class="ms fill" aria-hidden="true">gavel</span>';
      btn.append(t('mz.answers', { team: nm(i) }));
      btn.onclick = () => reveal(i);
      row.appendChild(btn);
    });
    go.appendChild(row);
  } else {
    const w = a > b ? 0 : 1;
    const btn = document.createElement('button');
    btn.className = `btn filled big team${w}`;
    btn.innerHTML = '<span class="ms fill" aria-hidden="true">gavel</span>';
    btn.append(t('mz.reveal', { team: nm(w), bid: s.bids[w] }));
    btn.onclick = () => reveal(w);
    go.appendChild(btn);
  }
}

async function reveal(team) {
  const s = S();
  const { cat, pts } = s.topic;
  let q;
  try {
    q = await fetchQuestion(cat, pts, s.topic.qid);
    s.topic.qid = q.id;
    st.save();
  } catch (e) { return fetchFailed(e); }
  const bid = s.bids[team];
  const isChallenge = catById[cat]?.type === 'challenge';
  openModal({
    tag: `${catById[cat]?.name || cat} · ${t('g.lvl.' + s.topic.level)} · ${t('mz.bidTag', { team: nm(team), bid })}`,
    text: q.question,
    answer: q.answer,
    revealLabel: isChallenge ? t('sj.revealExamples') : t('modal.reveal'),
    note: q.fallback ? t('modal.arabicOnly') : '',
    seconds: q.seconds,
    buttons: [
      { label: t('mz.right', { bid }), cls: `filled team${team}`, icon: 'check_circle', onClick: () => resolve(team, true, q) },
      { label: t('mz.wrong', { bid }), cls: 'outlined', icon: 'cancel', onClick: () => resolve(team, false, q) },
    ],
  });
}

function resolve(team, correct, q) {
  st.snap();
  const s = S();
  const bid = s.bids[team];
  s.scores[team] = Math.max(0, s.scores[team] + (correct ? bid : -bid));
  consumeQuestion(s.topic.cat, s.topic.pts, q.id);
  s.lastLevel = s.topic.level;
  s.round++;
  if (!isOver()) newTopic();
  st.save();
  renderGame();
  if (isOver()) return finish();
  showSnack(correct ? t('snack.scored', { pts: bid, team: nm(team) }) : t('snack.penalty', { pts: bid, team: nm(team) }),
    { label: t('game.undo'), onClick: () => { if (st.undo()) render(); } });
}

function resultBanner() {
  const [a, b] = S().scores;
  const el = document.createElement('div');
  el.className = 'win-banner';
  el.innerHTML = '<span class="ms fill" aria-hidden="true">emoji_events</span>';
  el.append(a === b ? t('sj.tie', { a, b }).replace(/^🏆\s*/u, '') : t('sj.winner', { winner: nm(a > b ? 0 : 1), t0: nm(0), a, b, t1: nm(1) }).replace(/^🏆\s*/u, ''));
  return el;
}

function finish() {
  const [a, b] = S().scores;
  const [c0, c1] = teamColors();
  celebrate({
    title: a === b ? t('cel.tie') : t('cel.win', { team: nm(a > b ? 0 : 1) }),
    sub: t('cel.score', { t0: nm(0), a, b, t1: nm(1) }),
    accent: a >= b ? c0 : c1,
    accent2: a === b ? c1 : undefined,
    newLabel: t('game.new'),
    onNew: start,
  });
}
