// «بلوت»: واجهة الطاولة + ربطها بغرفة اللعب.
// المضيف (هذا الجهاز) يجلس في المقعد 0 ويشغّل المحرك. باقي المقاعد: لاعب من الغرفة أو بوت.
// اللاعبون في الغرفة يشوفون ورقهم بس (priv)، ويرسلون حركتهم كـ act('bal', 'moveNo|move').
import { t } from './i18n.js';
import { load, save } from './storage.js';
import { celebrate } from './celebrate.js';
import { esc } from './games-common.js';
import { room, isHost, hostSend, onRoom, openRoomDialog, setPlayerRenderer, onReaction, sendReaction, sendChat, myRoomId, chatErrorText, closeHostRoom } from './room.js';
import { sound, announce, floatEmoji, reactionBar } from './fx.js';
import { showSnack } from './snackbar.js';
import * as E from './baloot-engine.js';
import { cardSvg, ensureCardSprite } from './cards-svg.js';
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
  if (seat === 0) return S.G?.hostBot ? { kind: 'bot', name: t('bl.botName', { n: 4 }) } : { kind: 'me', name: S.myName || t('bl.you') };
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
  const inner = cardSvg(c);
  return btn
    ? `<button type="button" class="bl-card ${red ? 'red' : ''} ${ok ? 'ok' : 'no'} ${cls}" data-card="${c}" ${ok ? '' : 'disabled'} aria-label="${r} ${esc(suitName(s))}">${inner}</button>`
    : `<span class="bl-card ${red ? 'red' : ''} ${cls}" aria-label="${r} ${esc(suitName(s))}">${inner}</span>`;
}
const backs = n => `<span class="bl-backs" aria-label="${n}">${'<i></i>'.repeat(Math.min(n, 8))}</span>`;

// يبني «منظر» الطاولة من مقعد معيّن. نفس الشكل للمضيف والجوالات.
function buildView(G, me, names, kinds) {
  return {
    me, names, kinds, pids: [0, 1, 2, 3].map(x => seatInfo(x).pid || null),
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
function renderTable(root, V, opts) {
  const main = ensureLayout(root);
  renderBalChat();
  const key = JSON.stringify(V);
  if (main._key === key) return;
  main._key = key;
  const prev = main._prev || null;
  main._prev = V;
  drawTable(main, V, prev, opts);
  effects(main, V, prev);
}

function drawTable(box, V, prev, { onMove, onNext, onNew, onExit, isHostView }) {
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
    const sameTrick = prev && prev.phase === 'play' && !prev.trickDone && prev.round === V.round;
    const seen = sameTrick ? prev.trick.length : prev ? 0 : tr.length;
    const sweep = V.trickDone && V.trickWinner != null ? ' to-' + pos[rel(V.trickWinner)] : '';
    center = `<div class="bl-trick${V.trickDone ? ' done' : ''}${sweep}">${tr.map((p, i) => `<div class="bl-tc t-${pos[rel(p.seat)]}${i >= seen ? ' fly' : ''}${V.trickDone && p.seat === V.trickWinner ? ' win' : ''}">${cardHtml(p.card)}</div>`).join('')}</div>`;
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

  const had = prev && prev.round === V.round ? new Set(prev.hand || []) : prev || V.phase === 'bid' ? new Set() : new Set(V.hand);
  let k = 0;
  const handHtml = V.me >= 0
    ? `<div class="bl-hand">${V.hand.map(c => {
      const fresh = !had.has(c);
      const html = cardHtml(c, { btn: true, ok: V.phase === 'play' && V.legal.includes(c), cls: fresh ? 'deal' : '' });
      return fresh ? html.replace('<button ', `<button style="--i:${k++}" `) : html;
    }).join('')}</div>`
    : `<p class="hint bl-spect">${esc(t('bl.spectator'))}</p>`;

  box.innerHTML = `<div class="bl-wrap">
    <div class="bl-top">
      <div class="bl-score"><span>${esc(t('bl.us'))} <b>${us}</b></span><span class="sep">—</span><span>${esc(t('bl.them'))} <b>${them}</b></span><small>${esc(t('bl.target', { n: E.TARGET }))}</small></div>
      <span class="count-badge">${esc(t('bl.round', { n: V.round }))}${V.contract ? ' · ' + esc(contractText(V.contract)) : ''}</span>
      <span class="topbar-spacer"></span>
      ${isHostView && V.me < 0
        ? `<button type="button" class="btn outlined danger small" data-exit><span class="ms" aria-hidden="true">stop_circle</span>${esc(t('bl.endGame'))}</button>`
        : `<button type="button" class="btn outlined small" data-exit><span class="ms flip" aria-hidden="true">logout</span>${esc(t('bl.exit'))}</button>`}
    </div>
    <div class="bl-table" dir="ltr">
      ${[0, 1, 2, 3].map(seatHtml).join('')}
      <div class="bl-center">${center}${overlay}</div>
    </div>
    <p class="bl-banner" aria-live="polite">${esc(banner)}</p>
    ${projHtml}${bidBar}${handHtml}
    <div class="bl-react-slot"></div>
  </div>`;
  box.querySelector('.bl-react-slot').appendChild(reactionBar(react));

  box.querySelector('[data-exit]').onclick = () => onExit?.();
  box.querySelectorAll('[data-bid]').forEach(b => b.onclick = () => onMove(b.dataset.bid));
  box.querySelectorAll('.bl-card.ok[data-card]').forEach(b => b.onclick = () => { b.disabled = true; onMove(b.dataset.card); });
  box.querySelector('[data-next]')?.addEventListener('click', () => (V.phase === 'gameEnd' ? onNew() : onNext()));
}


// ---------------------------------------------------------------- التخطيط: الطاولة + المحادثة
function ensureLayout(root) {
  let main = root.querySelector(':scope > .bl-layout > .bl-main');
  if (main) return main;
  root.innerHTML = `<div class="bl-layout">
    <div class="bl-main"></div>
    <aside class="bl-chat">
      <button type="button" class="btn tonal small bl-chat-toggle" aria-expanded="false"><span class="ms fill" aria-hidden="true">chat</span><span>${esc(t('bl.chatShow'))}</span><span class="chat-badge hidden"></span></button>
      <div class="bl-chat-body">
        <header class="bl-chat-head"><span class="ms fill" aria-hidden="true">forum</span><b>${esc(t('bl.chat'))}</b></header>
        <ol class="bl-chat-list" aria-live="polite"></ol>
        <form class="bl-chat-form"><input maxlength="300" autocomplete="off" dir="auto" placeholder="${esc(t('bl.chatPh'))}" aria-label="${esc(t('bl.chat'))}"><button type="submit" class="icon-btn" aria-label="${esc(t('chat.send'))}"><span class="ms fill flip" aria-hidden="true">send</span></button></form>
      </div>
    </aside>
  </div>`;
  const aside = root.querySelector('.bl-chat');
  const tog = aside.querySelector('.bl-chat-toggle');
  tog.onclick = () => {
    const open = !aside.classList.contains('open');
    aside.classList.toggle('open', open);
    tog.setAttribute('aria-expanded', String(open));
    renderBalChat();
    if (open) aside.querySelector('input').focus();
  };
  const form = aside.querySelector('form');
  form.onsubmit = async e => {
    e.preventDefault();
    const inp = form.querySelector('input');
    const text = inp.value.trim();
    if (!text) return;
    inp.value = '';
    if (useRoomChat()) {
      try { await sendChat(text); } catch (er) { inp.value = text; showSnack(chatErrorText(er)); }
    } else {
      pushLocal('me', S.myName || t('bl.you'), text);
      botReplyMaybe();
    }
  };
  return root.querySelector('.bl-main');
}

const useRoomChat = () => !!room.code && !!room.state;
let localLog = [], localSeq = 0, chatSeenId = 0;
function pushLocal(from, name, text) {
  localLog.push({ id: ++localSeq, from, name, text });
  if (localLog.length > 60) localLog.shift();
  renderBalChat();
}

function chatMessages() {
  if (!useRoomChat()) return { list: localLog, mine: 'me' };
  return { list: room.state.chat || [], mine: myRoomId() };
}

function renderBalChat() {
  const aside = document.querySelector('.view:not(.hidden) .bl-chat');
  if (!aside) return;
  const { list, mine } = chatMessages();
  const ol = aside.querySelector('.bl-chat-list');
  const last = list.length ? list[list.length - 1].id : 0;
  const open = aside.classList.contains('open') || matchMedia('(min-width: 901px)').matches;
  if (open) chatSeenId = last;
  const unread = list.filter(m => m.id > chatSeenId && m.from !== mine).length;
  const badge = aside.querySelector('.chat-badge');
  badge.textContent = unread > 9 ? '9+' : unread;
  badge.classList.toggle('hidden', !unread);
  const key = (useRoomChat() ? 'r' : 'l') + last + '|' + list.length;
  if (ol._key === key) return;
  const fresh = ol._key && list.length && list[list.length - 1].from !== mine;
  ol._key = key;
  ol.innerHTML = list.length ? '' : `<li class="chat-empty hint">${esc(t('bl.chatEmpty'))}</li>`;
  for (const m of list.slice(-60)) {
    const li = document.createElement('li');
    const me = m.from === mine;
    li.className = 'chat-msg' + (me ? ' mine' : '') + (m.from === 'bot' ? ' bot' : '');
    if (!me) {
      const h = document.createElement('div');
      h.className = 'chat-meta';
      h.textContent = m.from === 'host' ? (S.myName || t('chat.host')) : (m.from === 'bot' ? '🤖 ' : '') + m.name;
      li.appendChild(h);
    }
    const b = document.createElement('div');
    b.className = 'chat-text'; b.dir = 'auto'; b.textContent = m.text;
    li.appendChild(b);
    ol.appendChild(li);
  }
  ol.scrollTop = ol.scrollHeight;
  if (fresh) sound('pop');
}

// ---------------------------------------------------------------- ردود الإيموجي
function seatEl(seat) {
  const main = document.querySelector('.view:not(.hidden) .bl-main');
  const V = main?._prev;
  if (!V || seat == null) return null;
  const me = V.me >= 0 ? V.me : 0;
  const pos = ['bottom', 'right', 'top', 'left'][(seat - me + 4) % 4];
  return main.querySelector(`.bl-seat.p-${pos} .bl-name`);
}
function seatOfRoomId(id) {
  const V = document.querySelector('.view:not(.hidden) .bl-main')?._prev;
  if (!V) return null;
  if (id === 'host') return 0;
  const i = (V.pids || []).indexOf(id);
  return i >= 0 ? i : null;
}
function react(emoji) {
  sound('pop');
  if (useRoomChat()) sendReaction(emoji).catch(() => {});
  else floatEmoji(emoji, { anchor: seatEl(0) });
}
function onIncomingReaction(r) {
  const v = isHost() ? view() : room.state?.mirror?.view;
  if (v !== 'baloot') return;
  const seat = seatOfRoomId(r.from);
  floatEmoji(r.emoji, { anchor: seatEl(seat), label: seat == null ? r.name || t('chat.host') : undefined });
}

// ---------------------------------------------------------------- حركة وأصوات وإعلانات
function effects(main, V, prev) {
  if (!prev) { if (V.phase === 'bid' && V.hand.length) sound('deal'); return; }
  const myTeam = (V.me >= 0 ? V.me : 0) % 2;
  const sameTrick = prev.phase === 'play' && !prev.trickDone && prev.round === V.round;
  const added = V.phase === 'play' ? V.trick.length - (sameTrick ? prev.trick.length : 0) : 0;
  if (added > 0) sound('card');
  if (V.hand.length > (prev.round === V.round ? prev.hand.length : 0) && V.me >= 0) sound('deal');
  if (V.trickDone && !prev.trickDone) setTimeout(() => sound('sweep'), 750);
  const myTurn = V.turn === V.me && V.me >= 0 && (V.phase === 'bid' || (V.phase === 'play' && !V.trickDone));
  const wasMyTurn = prev.turn === prev.me && (prev.phase === 'bid' || (prev.phase === 'play' && !prev.trickDone));
  if (myTurn && !wasMyTurn) { setTimeout(() => sound('turn'), added ? 250 : 0); if (navigator.vibrate && !isHost()) navigator.vibrate(40); }

  const within = main.querySelector('.bl-table');
  if (prev.phase === 'bid' && V.phase === 'play' && V.contract) {
    const projs = (V.projects?.list || []).map(p => `${V.names[p.seat]}: ${t('bl.proj.' + p.type)}`);
    announce(t('bl.bought', { name: V.names[V.contract.buyer], contract: contractText(V.contract) }), { sub: projs.join(' · '), kind: 'gold', icon: 'gavel', within, ms: projs.length ? 2600 : 1800 });
    sound('ding');
  }
  if ((V.phase === 'roundEnd' || V.phase === 'gameEnd') && prev.phase === 'play' && V.result) {
    const R = V.result;
    const winTeam = R.kind === 'kaboot' ? R.kaboot : R.kind === 'made' ? R.buyerTeam : 1 - R.buyerTeam;
    const good = winTeam === myTeam;
    if (R.kind === 'kaboot') announce(t('bl.ann.kaboot'), { kind: good ? 'gold' : 'bad', icon: 'local_fire_department', within, ms: 2200 });
    else if (R.kind === 'lost') announce(t('bl.ann.lost'), { kind: good ? 'good' : 'bad', icon: 'trending_down', within, ms: 1600 });
    if (V.phase === 'gameEnd' && !isHost()) announce(V.winner === myTeam ? t('bl.winUs') : t('bl.winThem'), { kind: V.winner === myTeam ? 'gold' : 'bad', icon: 'emoji_events', ms: 3000 });
    sound(good ? 'win' : 'lose');
  }
}

// ---------------------------------------------------------------- تعليقات البوتات (المضيف فقط)
const pick = key => { const a = t(key).split('|'); return a[Math.floor(Math.random() * a.length)]; };
const botSeats = () => [1, 2, 3].filter(x => seatInfo(x).kind === 'bot');
function botSay(seat, key, chance = 1) {
  if (seat == null || seatInfo(seat).kind !== 'bot' || Math.random() > chance) return;
  const name = seatInfo(seat).name, text = pick(key);
  setTimeout(() => {
    if (useRoomChat() && isHost()) sendChat(text, name).catch(() => {});
    else pushLocal('bot', name, text);
  }, 500 + Math.random() * 700);
}
let lastReply = 0;
function botReplyMaybe() {
  if (Date.now() - lastReply < 8000) return;
  const bots = botSeats();
  if (!bots.length || Math.random() > 0.5) return;
  lastReply = Date.now();
  const seat = bots[Math.floor(Math.random() * bots.length)];
  botSay(seat, seat === 2 ? 'bl.bot.praise' : 'bl.bot.big');
}
function botTalkOnBid(seat, move) { if (move !== 'pass') botSay(seat, 'bl.bot.buy', 0.6); }
function botTalkOnTrick(G) {
  const w = G.trickWinner;
  const pts = G.trick.reduce((n, p) => n + E.cardPoints(G, p.card), 0);
  if (pts < 20) return;
  if (seatInfo(w).kind === 'bot') botSay(w, 'bl.bot.big', 0.45);
  else if (w === 0 && seatInfo(2).kind === 'bot') botSay(2, 'bl.bot.praise', 0.5);
}
function botTalkOnRound(G) {
  const R = G.result;
  if (!R) return;
  const bots = botSeats();
  if (!bots.length) return;
  const any = list => list[Math.floor(Math.random() * list.length)];
  if (R.kind === 'kaboot') {
    const win = bots.filter(x => x % 2 === R.kaboot), lose = bots.filter(x => x % 2 !== R.kaboot);
    if (win.length) botSay(any(win), 'bl.bot.kabootWin');
    if (lose.length) botSay(any(lose), 'bl.bot.kabootLose', 0.8);
    return;
  }
  const buyer = G.contract?.buyer;
  if (R.kind === 'made' && seatInfo(buyer).kind === 'bot') botSay(buyer, 'bl.bot.wonBid', 0.6);
  if (R.kind === 'lost') {
    if (seatInfo(buyer).kind === 'bot') botSay(buyer, 'bl.bot.lostBid', 0.7);
    else { const opp = bots.filter(x => x % 2 !== buyer % 2); if (opp.length) botSay(any(opp), 'bl.bot.oppLost', 0.7); }
  }
}

// ---------------------------------------------------------------- المضيف: تشغيل اللعبة
let timer = null;
const roomActive = () => isHost() && !!room.state;

function kinds() { return [0, 1, 2, 3].map(s => seatInfo(s).kind); }

function applyMove(seat, move) {
  const G = S.G;
  if (!G) return false;
  let ok = false;
  const wasBid = G.phase === 'bid';
  if (G.phase === 'bid') ok = E.applyBid(G, seat, move);
  else if (G.phase === 'play') ok = E.applyPlay(G, seat, move);
  if (ok && wasBid) botTalkOnBid(seat, move);
  if (ok && G.phase === 'play' && G.trickDone) botTalkOnTrick(G);
  if (ok) afterChange();
  return ok;
}

function afterChange() {
  lastMoveAt = Date.now(); warned = false;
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
  // المضيف طالع: الصكات تمشي لحالها
  if (G.hostBot && G.phase === 'roundEnd') {
    timer = setTimeout(() => { if (E.nextRound(G) !== false) afterChange(); }, 6000);
    return;
  }
  if (G.phase === 'play' && G.trickDone) {
    timer = setTimeout(() => { E.collectTrick(G); if (G.result) botTalkOnRound(G); afterChange(); celebrateIfEnd(); }, TRICK_MS);
    return;
  }
  if ((G.phase === 'bid' || G.phase === 'play') && G.turn >= 0 && seatInfo(G.turn).kind === 'bot') {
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

// ---------------------------------------------------------------- إنهاء اللعبة: خمول أو تسكير الغرفة
const IDLE_MS = 3 * 60 * 1000, WARN_MS = IDLE_MS - 30 * 1000;
let lastMoveAt = Date.now(), warned = false;
const hasRoomSeats = () => !!S.G?.seatPids?.some(Boolean);

function endGame(msgKey, { closeRoom = false } = {}) {
  clearTimeout(timer);
  S.G = null;
  persist();
  if (closeRoom && isHost() && room.code) closeHostRoom();
  else publish();
  showSnack(t(msgKey));
  if (view() === 'baloot') document.getElementById('backBtn')?.click();
  render();
}

function idleCheck() {
  const G = S.G;
  if (!G || !['bid', 'play', 'roundEnd'].includes(G.phase)) return;
  const idle = Date.now() - lastMoveAt;
  if (idle >= IDLE_MS) endGame('bl.idleEnd', { closeRoom: true });
  else if (idle >= WARN_MS && !warned) { warned = true; showSnack(t('bl.idleWarn')); }
}

// حركات اللاعبين من جوالاتهم
function onRoomUpdate() {
  // الغرفة تسكّرت واللعبة فيها لاعبين من جوالاتهم: تنتهي اللعبة
  if (!room.code && hasRoomSeats()) { endGame('bl.roomEnded'); return; }
  const G = S.G;
  // لاعب طلع من الغرفة وسط اللعبة: بوت يكمل بداله
  if (G && room.state && isHost()) {
    const ids = new Set((room.state.players || []).map(p => p.id));
    const left = [1, 2, 3].filter(x => G.seatPids?.[x] && !ids.has(G.seatPids[x]));
    if (left.length) {
      for (const x of left) {
        const name = G.seatNames?.[x] || '?';
        G.seatPids[x] = null;
        S.seats[x - 1] = null;
        if (G.seatNames) G.seatNames[x] = t('bl.botName', { n: x });
        showSnack(t('bl.botTakes', { name, bot: t('bl.botName', { n: x }) }));
      }
      if (G.hostBot && !hasRoomSeats()) { endGame('bl.ended'); return; }   // ما بقى أحد يلعب
      afterChange();
      return;
    }
  }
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
  if (!S.myName) names[0] = t('chat.host');   // «أنت» تخص المضيف بس، الجوالات تشوف «المضيف»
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
  renderTable(box, buildView(G, G.hostBot ? -1 : 0, seatNames(), kinds()), {
    isHostView: true,
    onMove: move => applyMove(0, move),
    onNext: () => { E.nextRound(G); afterChange(); },
    onNew: newGame,
    onExit: hostExit,
  });
}

// زر الخروج عند المضيف: لو فيه لاعبين من الجوالات يكمل بوت مكانه، وإلا تنتهي اللعبة
function hostExit() {
  const G = S.G;
  if (!G) return;
  if (G.hostBot || !hasRoomSeats() || G.phase === 'gameEnd') {
    if (G.phase !== 'gameEnd' && !confirm(t('bl.endConfirm'))) return;
    endGame('bl.ended');
    return;
  }
  if (!confirm(t('bl.exitConfirm'))) return;
  G.hostBot = true;
  G.seatNames = seatNames();
  showSnack(t('bl.botTakes', { name: S.myName || t('chat.host'), bot: t('bl.botName', { n: 4 }) }));
  afterChange();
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
    onMove: move => papi.act('bal', `${pub.moveNo}|${move}`).catch(() => box.querySelectorAll('.bl-card.ok[disabled]').forEach(b => { b.disabled = false; })),
    onNext() {}, onNew() {},
    onExit: () => document.querySelector('.pl-leave')?.click(),
  });
}

// ---------------------------------------------------------------- التهيئة
let reactHooked = false;
export const registerBalootPlayer = () => {
  ensureCardSprite();
  setPlayerRenderer('baloot', renderPlayer);
  if (!reactHooked) { reactHooked = true; onReaction(onIncomingReaction); }
};

export function initBaloot() {
  ensureCardSprite();
  document.querySelectorAll('.bl-art .c').forEach((el, i) => { el.innerHTML = cardSvg(['SA', 'HK', 'CJ', 'DT'][i] || 'SA'); });
  registerBalootPlayer();
  onRoom(onRoomUpdate);
  onRoom(renderBalChat);
  new MutationObserver(() => {
    if (view() === 'baloot') { lastMoveAt = Date.now(); warned = false; render(); publish(); schedule(); } else clearTimeout(timer);
  }).observe(document.body, { attributes: true, attributeFilter: ['data-view'] });
  setInterval(idleCheck, 5000);
  // فتحنا الصفحة والغرفة القديمة ما عادت موجودة (مثلًا السيرفر رجع من النوم): نبدأ من جديد
  if (!room.code && hasRoomSeats()) { S.G = null; persist(); }
  render();
}
