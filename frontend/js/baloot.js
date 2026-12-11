// «بلوت»: واجهة الطاولة + ربطها بغرفة اللعب.
// المضيف (هذا الجهاز) يجلس في المقعد 0 ويشغّل المحرك. باقي المقاعد: لاعب من الغرفة أو بوت.
// اللاعبون في الغرفة يشوفون ورقهم بس (priv)، ويرسلون حركتهم كـ act('bal', 'moveNo|move').
import { t } from './i18n.js';
import { load, save } from './storage.js';
import { celebrate } from './celebrate.js';
import { esc } from './games-common.js';
import { room, isHost, hostSend, onRoom, openRoomDialog, setPlayerRenderer } from './room.js';
import * as E from './baloot-engine.js';
import './baloot-i18n.js';

const KEY = 'bl:state';
const BOT_MS = 750, TRICK_MS = 1300;
const SYM = { S: '♠', H: '♥', D: '♦', C: '♣' };
const RANK_LABEL = { T: '10' };

let S = load(KEY, null) || { seats: [null, null, null], myName: '', G: null };
const persist = () => save(KEY, S);
const $box = () => document.getElementById('blBox');
const view = () => document.body.dataset.view;

// ---------------------------------------------------------------- المقاعد
// S.seats[i] لمقعد i+1: null = بوت، أو pid لاعب من الغرفة
function seatInfo(seat) {
  if (seat === 0) return { kind: 'me', name: S.myName || t('bl.you') };
  const pid = S.G?.seatPids?.[seat] ?? S.seats[seat - 1];
  if (pid) {
    const p = room.state?.players?.find(x => x.id === pid);
    return { kind: 'player', pid, name: p?.name || S.G?.seatNames?.[seat] || '?' };
  }
  return { kind: 'bot', name: t('bl.botName', { n: seat }) };
}
const seatNames = () => [0, 1, 2, 3].map(s => seatInfo(s).name);

// ---------------------------------------------------------------- أدوات العرض
const suitName = s => t('bl.suit.' + s);
const contractText = c => (!c ? '' : c.type === 'sun' ? t('bl.sun') : `${t('bl.hokm')} ${SYM[c.trump]}`);
const bidText = b => (!b ? '' : b === 'pass' ? t('bl.pass') : b === 'sun' ? t('bl.sun') : `${t('bl.hokm')} ${SYM[b.slice(5)]}`);
function cardHtml(c, { btn, ok, cls = '' } = {}) {
  const s = c[0], r = RANK_LABEL[c[1]] || c[1];
  const red = s === 'H' || s === 'D';
  const inner = `<b>${r}</b><i>${SYM[s]}</i><em>${SYM[s]}</em>`;
  return btn
    ? `<button type="button" class="bl-card ${red ? 'red' : ''} ${ok ? 'ok' : 'no'} ${cls}" data-card="${c}" ${ok ? '' : 'disabled'} aria-label="${r} ${esc(suitName(s))}">${inner}</button>`
    : `<span class="bl-card ${red ? 'red' : ''} ${cls}" aria-label="${r} ${esc(suitName(s))}">${inner}</span>`;
}
const backs = n => `<span class="bl-backs" aria-label="${n}">${'<i></i>'.repeat(Math.min(n, 8))}</span>`;

// يبني «منظر» الطاولة من مقعد معيّن. نفس الشكل للمضيف والجوالات.
function buildView(G, me, names, kinds) {
  return {
    me, names, kinds,
    counts: G.hands.map(h => h.length),
    hand: me != null && me >= 0 ? E.sortHand(G, G.hands[me]) : [],
    legal: me != null && me >= 0 ? E.legalPlays(G, me) : [],
    bidOpts: me != null && me >= 0 ? E.bidOptions(G, me) : [],
    phase: G.phase, turn: G.turn, trick: G.trick, trickDone: G.trickDone, trickWinner: G.trickWinner,
    upcard: G.upcard, contract: G.contract, bids: G.bids, bidRound: G.bidRound, dealer: G.dealer,
    scores: G.scores, round: G.round, result: G.result, winner: G.winner, moveNo: G.moveNo,
    projects: G.projects && (G.tricksWon[0] + G.tricksWon[1] === 0 || G.phase !== 'play') ? publicProjects(G) : null,
    lastTrick: G.lastTrick,
  };
}
function publicProjects(G) {
  const p = G.projects;
  if (!p) return null;
  const list = p.list.map(x => ({ seat: x.seat, type: x.type }));
  if (p.baloot) list.push({ seat: p.baloot.seat, type: 'baloot' });
  return { list, winnerTeam: p.winnerTeam };
}

// ---------------------------------------------------------------- رسم الطاولة
function renderTable(box, V, { onMove, onNext, onNew, isHostView }) {
  const me = V.me >= 0 ? V.me : 0;
  const rel = s => (s - me + 4) % 4;                // 0 تحت، 1 يمين، 2 فوق، 3 يسار
  const pos = ['bottom', 'right', 'top', 'left'];
  const myTeam = me % 2;
  const us = V.scores[myTeam], them = V.scores[1 - myTeam];
  const teamName = team => (team === myTeam ? t('bl.us') : t('bl.them'));

  const seatHtml = s => {
    const r = rel(s);
    const turn = V.turn === s && (V.phase === 'bid' || V.phase === 'play');
    const bid = V.phase === 'bid' && V.bids[s] ? `<span class="bl-bid">${esc(bidText(V.bids[s]))}</span>` : '';
    const buyer = V.contract && V.contract.buyer === s ? `<span class="bl-bid buyer">${esc(contractText(V.contract))}</span>` : '';
    const icon = V.kinds[s] === 'bot' ? 'smart_toy' : 'person';
    return `<div class="bl-seat p-${pos[r]}${turn ? ' bl-turn' : ''}${s % 2 === myTeam ? ' mine' : ''}">
      <div class="bl-name"><span class="ms fill" aria-hidden="true">${icon}</span><b>${esc(V.names[s])}</b>${V.dealer === s ? `<small class="bl-dealer" title="${esc(t('bl.dealer'))}">D</small>` : ''}</div>
      ${r === 0 ? '' : backs(V.counts[s])}${bid}${buyer}</div>`;
  };

  let center = '';
  if (V.phase === 'bid') {
    center = `<div class="bl-up">${cardHtml(V.upcard, { cls: 'big' })}</div>`;
  } else if (V.phase === 'play' || V.phase === 'roundEnd' || V.phase === 'gameEnd') {
    const tr = V.trick.length ? V.trick : [];
    center = `<div class="bl-trick${V.trickDone ? ' done' : ''}">${tr.map(p => `<div class="bl-tc t-${pos[rel(p.seat)]}${V.trickDone && p.seat === V.trickWinner ? ' win' : ''}">${cardHtml(p.card)}</div>`).join('')}</div>`;
  }

  let banner = '';
  if (V.phase === 'bid') {
    banner = V.turn === V.me ? t('bl.yourBid') + (V.bidRound === 2 ? ' · ' + t('bl.bidRound2') : '') : t('bl.waiting', { name: V.names[V.turn] });
  } else if (V.phase === 'play' && !V.trickDone) {
    banner = V.turn === V.me ? t('bl.yourPlay') : t('bl.waiting', { name: V.names[V.turn] });
  }

  const projHtml = V.phase === 'play' && V.projects?.list.length
    ? `<div class="bl-projects"><b>${esc(t('bl.projects'))}:</b> ${V.projects.list.map(p => `<span class="chip ${p.type !== 'baloot' && (p.seat % 2) !== V.projects.winnerTeam ? 'lost' : ''}">${esc(V.names[p.seat])} · ${esc(t('bl.proj.' + p.type))}</span>`).join('')}</div>` : '';

  let bidBar = '';
  if (V.phase === 'bid' && V.turn === V.me && V.bidOpts.length) {
    bidBar = `<div class="bl-bidbar">${V.bidOpts.map(o => `<button type="button" class="btn ${o === 'pass' ? 'outlined' : 'filled'}" data-bid="${o}">${o.startsWith('hokm:') ? `${esc(t('bl.hokm'))} <span class="bl-sym ${'HD'.includes(o[5]) ? 'red' : ''}">${SYM[o[5]]}</span>` : esc(bidText(o))}</button>`).join('')}</div>`;
  }

  let overlay = '';
  if ((V.phase === 'roundEnd' || V.phase === 'gameEnd') && V.result) {
    const R = V.result;
    const winTeam = R.kind === 'kaboot' ? R.kaboot : R.kind === 'made' ? R.buyerTeam : 1 - R.buyerTeam;
    const title = t('bl.res.' + R.kind, { team: teamName(winTeam) });
    const end = V.phase === 'gameEnd';
    overlay = `<div class="bl-result">
      <b>${esc(end ? (V.winner === myTeam ? t('bl.winUs') : t('bl.winThem')) : title)}</b>
      ${end ? `<small>${esc(title)}</small>` : ''}
      <small>${esc(contractText(V.contract))} · ${esc(V.names[V.contract.buyer])}</small>
      <small>${esc(t('bl.res.taken', { a: R.taken[myTeam], b: R.taken[1 - myTeam] }))}</small>
      <small><b>${esc(t('bl.res.pts', { a: R.pts[myTeam], b: R.pts[1 - myTeam] }))}</b></small>
      ${isHostView ? `<button type="button" class="btn filled" data-next>${esc(end ? t('bl.newGame') : t('bl.next'))}</button>` : `<small class="hint">${esc(t('bl.waitHost'))}</small>`}
    </div>`;
  }

  const handHtml = V.me >= 0
    ? `<div class="bl-hand">${V.hand.map(c => cardHtml(c, { btn: true, ok: V.phase === 'play' && V.legal.includes(c) })).join('')}</div>`
    : `<p class="hint bl-spect">${esc(t('bl.spectator'))}</p>`;

  box.innerHTML = `<div class="bl-wrap">
    <div class="bl-top">
      <div class="bl-score"><span>${esc(t('bl.us'))} <b>${us}</b></span><span class="sep">—</span><span>${esc(t('bl.them'))} <b>${them}</b></span><small>${esc(t('bl.target', { n: E.TARGET }))}</small></div>
      <span class="count-badge">${esc(t('bl.round', { n: V.round }))}${V.contract ? ' · ' + esc(contractText(V.contract)) : ''}</span>
    </div>
    <div class="bl-table" dir="ltr">
      ${[0, 1, 2, 3].map(seatHtml).join('')}
      <div class="bl-center">${center}${overlay}</div>
    </div>
    <p class="bl-banner" aria-live="polite">${esc(banner)}</p>
    ${projHtml}${bidBar}${handHtml}
  </div>`;

  box.querySelectorAll('[data-bid]').forEach(b => b.onclick = () => onMove(b.dataset.bid));
  box.querySelectorAll('.bl-card.ok[data-card]').forEach(b => b.onclick = () => { b.disabled = true; onMove(b.dataset.card); });
  box.querySelector('[data-next]')?.addEventListener('click', () => (V.phase === 'gameEnd' ? onNew() : onNext()));
}

// ---------------------------------------------------------------- المضيف: تشغيل اللعبة
let timer = null;
const roomActive = () => isHost() && !!room.state;

function kinds() { return [0, 1, 2, 3].map(s => seatInfo(s).kind); }

function applyMove(seat, move) {
  const G = S.G;
  if (!G) return false;
  let ok = false;
  if (G.phase === 'bid') ok = E.applyBid(G, seat, move);
  else if (G.phase === 'play') ok = E.applyPlay(G, seat, move);
  if (ok) afterChange();
  return ok;
}

function afterChange() {
  persist();
  publish();
  if (view() === 'baloot') render();
  schedule();
}

// البوتات وجمع الأكلة يمشون بمؤقت واحد
function schedule() {
  clearTimeout(timer);
  const G = S.G;
  if (!G || view() !== 'baloot') return;
  if (G.phase === 'play' && G.trickDone) {
    timer = setTimeout(() => { E.collectTrick(G); afterChange(); celebrateIfEnd(); }, TRICK_MS);
    return;
  }
  if ((G.phase === 'bid' || G.phase === 'play') && G.turn > 0 && seatInfo(G.turn).kind === 'bot') {
    timer = setTimeout(() => {
      const seat = G.turn;
      if (seatInfo(seat).kind !== 'bot') return;
      const move = G.phase === 'bid' ? E.botBid(G, seat) : E.botPlay(G, seat);
      if (move) applyMove(seat, move);
    }, BOT_MS);
  }
}

function celebrateIfEnd() {
  const G = S.G;
  if (G?.phase !== 'gameEnd') return;
  const css = getComputedStyle(document.documentElement);
  celebrate({
    title: G.winner === 0 ? t('bl.winUs') : t('bl.winThem'),
    sub: `${t('bl.us')} ${G.scores[0]} — ${t('bl.them')} ${G.scores[1]}`,
    accent: css.getPropertyValue('--md-primary').trim(),
    newLabel: t('bl.newGame'),
    onNew: newGame,
  });
}

// حركات اللاعبين من جوالاتهم
function onRoomUpdate() {
  const G = S.G;
  if (!G) { if (view() === 'baloot') render(); return; }
  if ((G.phase === 'bid' || G.phase === 'play') && G.turn > 0) {
    const info = seatInfo(G.turn);
    const a = info.kind === 'player' ? room.state?.actions?.[info.pid] : null;
    if (a && a.kind === 'bal') {
      const [n, move] = String(a.value).split('|');
      if (Number(n) === G.moveNo && applyMove(G.turn, move)) return;
    }
  }
  if (view() === 'baloot') render();
}

function publish() {
  if (!roomActive()) return;
  const G = S.G;
  if (!G) { hostSend({ pub: { game: 'baloot', phase: 'setup' }, priv: {} }); return; }
  const names = seatNames();
  const k = kinds();
  const base = buildView(G, -1, names, k);
  delete base.hand; delete base.legal; delete base.bidOpts;
  const priv = {};
  for (let s = 1; s < 4; s++) {
    const info = seatInfo(s);
    if (info.kind !== 'player') continue;
    priv[info.pid] = { seat: s, hand: E.sortHand(G, G.hands[s]), legal: E.legalPlays(G, s), bidOpts: E.bidOptions(G, s) };
  }
  hostSend({ pub: { game: 'baloot', ...base }, priv });
}

function startGame() {
  const G = E.newGame();
  G.seatPids = [null, ...S.seats.map(pid => pid || null)];
  G.seatNames = seatNames();
  S.G = G;
  if (roomActive()) hostSend({ clearActions: true });
  afterChange();
}

function newGame() {
  S.G = null;
  persist();
  publish();
  render();
}

function render() {
  const box = $box();
  if (!box) return;
  if (!S.G) return renderSetup(box);
  const G = S.G;
  renderTable(box, buildView(G, 0, seatNames(), kinds()), {
    isHostView: true,
    onMove: move => applyMove(0, move),
    onNext: () => { E.nextRound(G); afterChange(); },
    onNew: newGame,
  });
}

function renderSetup(box) {
  const players = room.state?.players || [];
  // لاعب طلع من الغرفة: مقعده يرجع بوت
  S.seats = S.seats.map(pid => (pid && players.some(p => p.id === pid) ? pid : null));
  const opt = (seatIdx) => {
    const cur = S.seats[seatIdx];
    return `<option value="">${esc(t('bl.bot'))}</option>` + players.map(p => `<option value="${esc(p.id)}" ${cur === p.id ? 'selected' : ''} ${S.seats.includes(p.id) && cur !== p.id ? 'disabled' : ''}>${esc(p.name)}</option>`).join('');
  };
  const labels = ['bl.seat1', 'bl.seat2', 'bl.seat3'];
  box.innerHTML = `<div class="panel">
    <h2><span class="ms" aria-hidden="true">playing_cards</span>${esc(t('bl.setupTitle'))}</h2>
    <div class="g-options bl-seats">
      <label class="field"><input id="blMyName" maxlength="20" placeholder=" " value="${esc(S.myName)}"><span>${esc(t('bl.youName'))}</span></label>
      ${room.available && isHost() ? [1, 0, 2].map(i => `<label class="field"><select data-seat="${i}">${opt(i)}</select><span>${esc(t(labels[i]))}</span></label>`).join('') : ''}
    </div>
    <p class="hint">${esc(room.available ? (isHost() ? t('bl.roomHint') : t('bl.roomHint')) : t('bl.soloHint'))}</p>
    ${room.available ? `<button type="button" class="btn tonal" data-room><span class="ms" aria-hidden="true">qr_code_2</span>${esc(t('bl.openRoom'))}</button>` : ''}
    <button type="button" class="btn filled big g-start" data-start><span class="ms fill" aria-hidden="true">play_arrow</span>${esc(t('bl.start'))}</button>
  </div>`;
  box.querySelector('#blMyName').oninput = e => { S.myName = e.target.value.trim(); persist(); };
  box.querySelectorAll('[data-seat]').forEach(sel => sel.onchange = () => { S.seats[Number(sel.dataset.seat)] = sel.value || null; persist(); render(); });
  box.querySelector('[data-room]')?.addEventListener('click', openRoomDialog);
  box.querySelector('[data-start]').onclick = startGame;
}

// ---------------------------------------------------------------- الجوال
function renderPlayer(box, st, papi) {
  const pub = st.pub;
  if (!pub || pub.game !== 'baloot' || pub.phase === 'setup' || !pub.names) {
    box.innerHTML = `<div class="panel"><p class="mf-big"><span class="ms fill" aria-hidden="true">playing_cards</span>${esc(t('bl.p.wait'))}</p></div>`;
    return;
  }
  const priv = st.me?.priv;
  const me = priv?.seat ?? -1;
  const V = { ...pub, me, hand: priv?.hand || [], legal: priv?.legal || [], bidOpts: priv?.bidOpts || [] };
  renderTable(box, V, {
    isHostView: false,
    onMove: move => papi.act('bal', `${pub.moveNo}|${move}`).catch(() => {}),
    onNext() {}, onNew() {},
  });
}

// ---------------------------------------------------------------- التهيئة
export const registerBalootPlayer = () => setPlayerRenderer('baloot', renderPlayer);

export function initBaloot() {
  registerBalootPlayer();
  onRoom(onRoomUpdate);
  new MutationObserver(() => {
    if (view() === 'baloot') { render(); publish(); schedule(); } else clearTimeout(timer);
  }).observe(document.body, { attributes: true, attributeFilter: ['data-view'] });
  render();
}
