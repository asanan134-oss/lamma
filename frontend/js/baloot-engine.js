// محرك «بلوت» (بدون واجهة): التوزيع، الشراء، اللعب، المشاريع، الحساب، والبوتات.
// المقاعد 0..3 والدور يمشي 0→1→2→3، والشريك مقابلك (seat+2). الفريق = seat % 2.
// الورقة: نوع + رقم، مثل "HT" = عشرة قلب. الأنواع: S بستوني، H قلب، D ديمن، C شريا.

export const SUITS = ['S', 'H', 'D', 'C'];
export const RANKS = ['7', '8', '9', 'T', 'J', 'Q', 'K', 'A'];
export const TARGET = 152;

// قوة الورق من الأضعف للأقوى
const PLAIN_ORDER = ['7', '8', '9', 'J', 'Q', 'K', 'T', 'A'];
const TRUMP_ORDER = ['7', '8', 'Q', 'K', 'T', 'A', '9', 'J'];
const PLAIN_PTS = { A: 11, T: 10, K: 4, Q: 3, J: 2, 9: 0, 8: 0, 7: 0 };
const TRUMP_PTS = { J: 20, 9: 14, A: 11, T: 10, K: 4, Q: 3, 8: 0, 7: 0 };
// ترتيب المشاريع (سرا وخمسين ومية بالتسلسل)
const SEQ_ORDER = ['7', '8', '9', 'T', 'J', 'Q', 'K', 'A'];

export const suitOf = c => c[0];
export const rankOf = c => c[1];
export const teamOf = seat => seat % 2;
const next = s => (s + 1) % 4;

export function shuffled() {
  const d = [];
  for (const s of SUITS) for (const r of RANKS) d.push(s + r);
  for (let i = d.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [d[i], d[j]] = [d[j], d[i]]; }
  return d;
}

const isTrump = (G, c) => G.contract?.type === 'hokm' && suitOf(c) === G.contract.trump;
export function cardPoints(G, c) { return isTrump(G, c) ? TRUMP_PTS[rankOf(c)] : PLAIN_PTS[rankOf(c)]; }
function strength(G, c) { return isTrump(G, c) ? 100 + TRUMP_ORDER.indexOf(rankOf(c)) : PLAIN_ORDER.indexOf(rankOf(c)); }

// ترتيب اليد للعرض: حسب النوع (بالتناوب بين الأحمر والأسود) ثم القوة
export function sortHand(G, hand) {
  const suitIdx = { S: 0, H: 1, C: 2, D: 3 };
  return [...hand].sort((a, b) => suitIdx[suitOf(a)] - suitIdx[suitOf(b)] || strength(G, b) - strength(G, a));
}

// ---------------------------------------------------------------- لعبة وجولة جديدة
export function newGame() {
  const G = { scores: [0, 0], dealer: 3, round: 0, history: [], moveNo: 0, winner: null };
  newRound(G);
  return G;
}

export function newRound(G) {
  G.round++;
  G.dealer = next(G.dealer);
  const deck = shuffled();
  G.hands = [[], [], [], []];
  for (let k = 0; k < 5; k++) for (let s = 0; s < 4; s++) G.hands[s].push(deck.pop());
  G.upcard = deck.pop();
  G.deck = deck;                 // 11 ورقة باقية
  G.phase = 'bid';
  G.bidRound = 1;
  G.turn = next(G.dealer);
  G.bidCount = 0;
  G.bids = [null, null, null, null];   // آخر كلمة لكل مقعد
  G.hokmSeat = null;
  G.contract = null;
  G.trick = [];
  G.lastTrick = null;
  G.trickDone = false;
  G.taken = [0, 0];              // نقاط الورق المأكول لكل فريق
  G.tricksWon = [0, 0];
  G.projects = null;             // { list:[{seat,type,raw,top}], winnerTeam, baloot:{seat} }
  G.result = null;
  G.moveNo++;
}

// ---------------------------------------------------------------- الشراء
export function bidOptions(G, seat) {
  if (G.phase !== 'bid' || G.turn !== seat) return [];
  const up = suitOf(G.upcard);
  if (G.bidRound === 1) return G.hokmSeat == null ? ['pass', 'sun', 'hokm:' + up] : ['pass', 'sun'];
  return ['pass', 'sun', ...SUITS.filter(s => s !== up).map(s => 'hokm:' + s)];
}

export function applyBid(G, seat, bid) {
  if (!bidOptions(G, seat).includes(bid)) return false;
  G.bids[seat] = bid;
  G.moveNo++;
  if (bid === 'sun') return finishBidding(G, { type: 'sun', buyer: seat });
  if (bid.startsWith('hokm:')) {
    const trump = bid.slice(5);
    if (G.bidRound === 2) return finishBidding(G, { type: 'hokm', trump, buyer: seat });
    G.hokmSeat = seat;   // الجولة الأولى: الباقين يقدرون يرفعونها لصن
  }
  G.bidCount++;
  G.turn = next(G.turn);
  if (G.bidCount === 4) {
    if (G.bidRound === 1 && G.hokmSeat != null) return finishBidding(G, { type: 'hokm', trump: suitOf(G.upcard), buyer: G.hokmSeat });
    if (G.bidRound === 1) {
      G.bidRound = 2; G.bidCount = 0; G.turn = next(G.dealer);
      G.bids = [null, null, null, null];
    } else {
      // الكل قال بس مرتين: توزيع جديد
      G.redealt = (G.redealt || 0) + 1;
      newRound(G);
      G.round--;   // نفس رقم الجولة
    }
  }
  return true;
}

function finishBidding(G, contract) {
  G.contract = contract;
  // المشتري ياخذ الورقة المكشوفة + 2، والباقين 3 لكل واحد
  for (let k = 0, s = next(G.dealer); k < 4; k++, s = next(s)) {
    if (s === contract.buyer) G.hands[s].push(G.upcard, G.deck.pop(), G.deck.pop());
    else G.hands[s].push(G.deck.pop(), G.deck.pop(), G.deck.pop());
  }
  G.phase = 'play';
  G.leader = next(G.dealer);
  G.turn = G.leader;
  G.trick = [];
  G.projects = findProjects(G);
  return true;
}

// ---------------------------------------------------------------- المشاريع
function seatProjects(G, seat) {
  const hand = G.hands[seat];
  const out = [];
  const used = new Set();
  // أربعة من نفس الرقم: الأكات (400 في الصن) أو K/Q/J/10 = مية
  for (const r of ['A', 'K', 'Q', 'J', 'T']) {
    const four = SUITS.map(s => s + r);
    if (four.every(c => hand.includes(c))) {
      if (r === 'A' && G.contract.type === 'sun') out.push({ seat, type: 'p400', raw: 400, top: 99 });
      else out.push({ seat, type: 'p100', raw: 100, top: 50 + SEQ_ORDER.indexOf(r) });
      four.forEach(c => used.add(c));
    }
  }
  // تسلسل من نفس النوع: 3 سرا، 4 خمسين، 5+ مية
  for (const s of SUITS) {
    let run = [];
    const flush = () => {
      if (run.length >= 3) {
        const top = SEQ_ORDER.indexOf(rankOf(run[run.length - 1]));
        if (run.length >= 5) out.push({ seat, type: 'p100', raw: 100, top });
        else if (run.length === 4) out.push({ seat, type: 'p50', raw: 50, top });
        else out.push({ seat, type: 'sira', raw: 20, top });
      }
      run = [];
    };
    for (const r of SEQ_ORDER) {
      const c = s + r;
      if (hand.includes(c) && !used.has(c)) run.push(c); else flush();
    }
    flush();
  }
  return out;
}

function findProjects(G) {
  const list = [];
  for (let s = 0; s < 4; s++) list.push(...seatProjects(G, s));
  // الفريق صاحب أعلى مشروع ياخذ مشاريعه كلها، والتعادل للأقرب للّاعب الأول
  let best = null;
  const dist = seat => (seat - G.leader + 4) % 4;
  for (const p of list) {
    if (!best || p.raw > best.raw || (p.raw === best.raw && (p.top > best.top || (p.top === best.top && dist(p.seat) < dist(best.seat))))) best = p;
  }
  const winnerTeam = best ? teamOf(best.seat) : null;
  let baloot = null;
  if (G.contract.type === 'hokm') {
    const t = G.contract.trump;
    for (let s = 0; s < 4; s++) if (G.hands[s].includes(t + 'K') && G.hands[s].includes(t + 'Q')) baloot = { seat: s };
  }
  return { list, winnerTeam, baloot };
}

// ---------------------------------------------------------------- اللعب
function currentWinner(G, trick = G.trick) {
  if (!trick.length) return null;
  const led = suitOf(trick[0].card);
  let best = trick[0];
  for (const p of trick.slice(1)) {
    const cT = isTrump(G, p.card), bT = isTrump(G, best.card);
    if (cT && !bT) best = p;
    else if (cT && bT && strength(G, p.card) > strength(G, best.card)) best = p;
    else if (!cT && !bT && suitOf(p.card) === led && strength(G, p.card) > strength(G, best.card)) best = p;
  }
  return best;
}

export function legalPlays(G, seat) {
  if (G.phase !== 'play' || G.turn !== seat || G.trickDone) return [];
  const hand = G.hands[seat];
  if (!G.trick.length) return [...hand];
  const led = suitOf(G.trick[0].card);
  const follow = hand.filter(c => suitOf(c) === led);
  const hokm = G.contract.type === 'hokm';
  const trump = G.contract.trump;
  const highestTrump = () => Math.max(-1, ...G.trick.filter(p => isTrump(G, p.card)).map(p => strength(G, p.card)));
  if (follow.length) {
    // لو النوع حكم لازم تعلّي لو تقدر
    if (hokm && led === trump) {
      const over = follow.filter(c => strength(G, c) > highestTrump());
      return over.length ? over : follow;
    }
    return follow;
  }
  if (!hokm) return [...hand];
  const trumps = hand.filter(c => suitOf(c) === trump);
  if (!trumps.length) return [...hand];
  const w = currentWinner(G);
  if (teamOf(w.seat) === teamOf(seat)) return [...hand];   // شريكك ماسك: حر
  const over = trumps.filter(c => strength(G, c) > highestTrump());
  if (over.length) return over;          // لازم تقطع وتعلّي
  return highestTrump() >= 0 ? [...hand] : trumps;
}

export function applyPlay(G, seat, card) {
  if (!legalPlays(G, seat).includes(card)) return false;
  G.hands[seat] = G.hands[seat].filter(c => c !== card);
  G.trick.push({ seat, card });
  G.moveNo++;
  if (G.trick.length < 4) { G.turn = next(seat); return true; }
  // اكتملت الأكلة: تبقى ظاهرة لين collectTrick
  const w = currentWinner(G);
  G.trickDone = true;
  G.trickWinner = w.seat;
  G.turn = -1;
  return true;
}

export function collectTrick(G) {
  if (!G.trickDone) return false;
  const team = teamOf(G.trickWinner);
  G.taken[team] += G.trick.reduce((s, p) => s + cardPoints(G, p.card), 0);
  G.tricksWon[team]++;
  G.lastTrick = { cards: G.trick, winner: G.trickWinner };
  G.trick = [];
  G.trickDone = false;
  G.moveNo++;
  if (G.hands.every(h => !h.length)) {
    G.taken[team] += 10;   // الأرض
    scoreRound(G);
  } else {
    G.leader = G.trickWinner;
    G.turn = G.leader;
  }
  return true;
}

// ---------------------------------------------------------------- الحساب
function roundPts(raw, sun) {
  const x = sun ? raw / 5 : raw / 10;
  // الصن: النص يقرّب لفوق، الحكم: النص يقرّب لتحت
  return sun ? Math.round(x) : (x % 1 === 0.5 ? Math.floor(x) : Math.round(x));
}

export function scoreRound(G) {
  const sun = G.contract.type === 'sun';
  const total = sun ? 26 : 16;
  const b = teamOf(G.contract.buyer), o = 1 - b;
  const pr = G.projects;
  const projRaw = [0, 0];
  if (pr.winnerTeam != null) for (const p of pr.list) if (teamOf(p.seat) === pr.winnerTeam) projRaw[pr.winnerTeam] += p.raw;
  const balootRaw = [0, 0];
  if (pr.baloot) balootRaw[teamOf(pr.baloot.seat)] += 20;
  const projPts = projRaw.map(r => (sun ? r / 5 : r / 10));
  const balootPts = balootRaw.map(r => r / 10);

  const pts = [0, 0];
  let kind;
  const kaboot = G.tricksWon[0] === 8 ? 0 : G.tricksWon[1] === 8 ? 1 : null;
  if (kaboot != null) {
    kind = 'kaboot';
    pts[kaboot] = (sun ? 44 : 25) + projPts[kaboot];
  } else if (G.taken[b] + projRaw[b] + balootRaw[b] > G.taken[o] + projRaw[o] + balootRaw[o]) {
    kind = 'made';
    pts[b] = roundPts(G.taken[b], sun);
    pts[o] = total - pts[b];
    pts[0] += projPts[0]; pts[1] += projPts[1];
  } else {
    kind = 'lost';    // خسران: كل القيد والمشاريع للخصم
    pts[o] = total + projPts[0] + projPts[1];
  }
  pts[0] += balootPts[0]; pts[1] += balootPts[1];   // البلوت ما ينخسر
  G.scores[0] += pts[0]; G.scores[1] += pts[1];
  G.result = { kind, pts, taken: [...G.taken], buyerTeam: b, kaboot };
  G.history.push({ round: G.round, contract: G.contract, pts });
  G.phase = 'roundEnd';
  if (G.scores[0] >= TARGET || G.scores[1] >= TARGET) {
    G.winner = G.scores[0] === G.scores[1] ? null : G.scores[0] > G.scores[1] ? 0 : 1;
    if (G.winner != null) G.phase = 'gameEnd';
  }
  G.moveNo++;
}

export function nextRound(G) {
  if (G.phase !== 'roundEnd') return false;
  newRound(G);
  return true;
}

// ---------------------------------------------------------------- البوت
function suitStrength(hand, s) {
  let v = 0;
  for (const c of hand) if (suitOf(c) === s) v += { J: 3, 9: 2.5, A: 1.5, T: 1, K: 0.5, Q: 0.5, 8: 0.5, 7: 0.5 }[rankOf(c)];
  return v;
}
function sunStrength(hand) {
  let v = 0;
  for (const c of hand) {
    const r = rankOf(c);
    if (r === 'A') v += 2.5;
    else if (r === 'T') v += hand.includes(suitOf(c) + 'A') ? 1.5 : 0.5;
    else if (r === 'K') v += 0.4;
  }
  return v;
}

export function botBid(G, seat) {
  const opts = bidOptions(G, seat);
  const hand = G.hands[seat];
  const up = G.upcard;
  if (sunStrength([...hand, up]) >= 6.5 && opts.includes('sun')) return 'sun';
  if (G.bidRound === 1) {
    const h = 'hokm:' + suitOf(up);
    if (opts.includes(h) && suitStrength([...hand, up], suitOf(up)) >= 5) return h;
    return 'pass';
  }
  let best = null, bv = 0;
  for (const o of opts) if (o.startsWith('hokm:')) { const v = suitStrength(hand, o.slice(5)); if (v > bv) { bv = v; best = o; } }
  if (best && bv >= 4.5) return best;
  if (sunStrength(hand) >= 5 && opts.includes('sun')) return 'sun';
  return 'pass';
}

export function botPlay(G, seat) {
  const legal = legalPlays(G, seat);
  if (!legal.length) return null;
  const val = c => cardPoints(G, c) + strength(G, c) / 100;
  const lowest = list => [...list].sort((a, b) => val(a) - val(b))[0];
  const nonTrumpFirst = list => { const n = list.filter(c => !isTrump(G, c)); return n.length ? n : list; };
  if (!G.trick.length) {
    // يبدأ: ورقة رابحة أكيد (إكة أو ولد الحكم) وإلا أضعف ورقة
    const sure = legal.filter(c => (isTrump(G, c) ? rankOf(c) === 'J' : rankOf(c) === 'A'));
    return sure.length ? sure[0] : lowest(nonTrumpFirst(legal));
  }
  const w = currentWinner(G);
  if (teamOf(w.seat) === teamOf(seat)) {
    // الشريك ماسك: نعطيه نقاط بدون ما نضيّع حكم
    const give = nonTrumpFirst(legal).sort((a, b) => val(b) - val(a));
    const last = G.trick.length === 3;
    return last ? give[0] : (cardPoints(G, give[0]) >= 10 && rankOf(give[0]) !== 'A' ? give[0] : lowest(legal));
  }
  // نحاول ناكلها بأرخص ورقة
  const winners = legal.filter(c => currentWinner(G, [...G.trick, { seat, card: c }]).seat === seat);
  if (winners.length) return lowest(winners);
  return lowest(nonTrumpFirst(legal));
}
