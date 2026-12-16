// «حروف مع» مع غرفة اللعب: كل لاعب يختار فريقه من جواله، وأول واحد يضغط الجرس يكتب الجواب خلال 10 ثواني.
// التصحيح تلقائي (يتسامح مع الهمزات والتاء المربوطة و«ال»)، ولو غلط ينفتح الجرس للفريق الثاني.
// المضيف يشوف كل شي ويقدر يصحح بنفسه (صح / غلط).
import { t, addStrings } from './i18n.js';
import { load, save } from './storage.js';
import { room, isHost, hostSend, onRoom, setPlayerOverlay } from './room.js';
import { closeModal } from './modal.js';
import { sound } from './fx.js';
import { esc } from './games-common.js';

addStrings({
  ar: {
    'hq.pickTeam': 'اختر فريقك', 'hq.yourTeam': 'فريقك: {team}', 'hq.locked': 'الفرق انقفلت، المضيف يقدر ينقلك',
    'hq.answering': '{name} ({team}) يجاوب…', 'hq.yourTurn': 'دورك! اكتب الجواب', 'hq.send': 'أرسل',
    'hq.right': 'صح! ✅ {name}: {text}', 'hq.wrong': 'غلط ❌ {name}: {text}', 'hq.timeout': 'خلص الوقت ⏰ {name}',
    'hq.otherTeam': 'الجرس مفتوح لـ {team} بس', 'hq.notYourTeam': 'مو دور فريقك', 'hq.youTried': 'جاوبت على هذا السؤال',
    'hq.bothWrong': 'الفريقين غلطوا، المضيف يقرر', 'hq.wait': 'انتظر…', 'hq.noTeam': 'اختر فريقك أول',
    'hq.panel': 'فرق اللاعبين', 'hq.none': 'ما اختار', 'hq.move': 'اضغط على اسم عشان تنقله للفريق الثاني',
    'hq.typed': 'كتب: {text}', 'hq.ok': 'صح', 'hq.no': 'غلط', 'hq.waitBuzz': 'بانتظار أحد يضغط الجرس…',
  },
  en: {
    'hq.pickTeam': 'Pick your team', 'hq.yourTeam': 'Your team: {team}', 'hq.locked': 'Teams are locked; the host can move you',
    'hq.answering': '{name} ({team}) is answering…', 'hq.yourTurn': 'Your turn! Type the answer', 'hq.send': 'Send',
    'hq.right': 'Correct! ✅ {name}: {text}', 'hq.wrong': 'Wrong ❌ {name}: {text}', 'hq.timeout': "Time's up ⏰ {name}",
    'hq.otherTeam': 'Buzzer is open for {team} only', 'hq.notYourTeam': "Not your team's turn", 'hq.youTried': 'You already answered this one',
    'hq.bothWrong': 'Both teams missed; the host decides', 'hq.wait': 'Wait…', 'hq.noTeam': 'Pick your team first',
    'hq.panel': 'Player teams', 'hq.none': 'Not chosen', 'hq.move': 'Tap a name to move them to the other team',
    'hq.typed': 'Typed: {text}', 'hq.ok': 'Correct', 'hq.no': 'Wrong', 'hq.waitBuzz': 'Waiting for someone to buzz…',
  },
  pt: {
    'hq.pickTeam': 'Escolha sua equipe', 'hq.yourTeam': 'Sua equipe: {team}', 'hq.locked': 'Equipes travadas; o anfitrião pode mudar você',
    'hq.answering': '{name} ({team}) está respondendo…', 'hq.yourTurn': 'Sua vez! Escreva a resposta', 'hq.send': 'Enviar',
    'hq.right': 'Certo! ✅ {name}: {text}', 'hq.wrong': 'Errado ❌ {name}: {text}', 'hq.timeout': 'Acabou o tempo ⏰ {name}',
    'hq.otherTeam': 'Campainha aberta só para {team}', 'hq.notYourTeam': 'Não é a vez da sua equipe', 'hq.youTried': 'Você já respondeu esta',
    'hq.bothWrong': 'As duas equipes erraram; o anfitrião decide', 'hq.wait': 'Espere…', 'hq.noTeam': 'Escolha sua equipe primeiro',
    'hq.panel': 'Equipes dos jogadores', 'hq.none': 'Sem equipe', 'hq.move': 'Toque num nome para mudar de equipe',
    'hq.typed': 'Escreveu: {text}', 'hq.ok': 'Certo', 'hq.no': 'Errado', 'hq.waitBuzz': 'Esperando alguém apertar a campainha…',
  },
});

export const ANSWER_SECS = 10;
const MKEY = 'hq:members';

// ---------------------------------------------------------------- تصحيح الجواب
export function normalize(s) {
  return String(s || '').toLowerCase()
    .replace(/[ً-ْٰـ]/g, '')            // التشكيل والتطويل
    .replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي')
    .split(/\s+/).map(w => w.replace(/^ال(?=..)/, '')).join('')
    .replace(/[^\p{L}\p{N}]/gu, '');
}
export const isCorrect = (typed, answer) => {
  const a = normalize(typed);
  return !!a && String(answer || '').split(/[\/،,]| أو /).some(x => normalize(x) === a);
};

// ---------------------------------------------------------------- المضيف
let members = load(MKEY, {});   // pid → 0 | 1
let locked = false;
let q = null;                    // السؤال المفتوح
let qno = load('hq:qno', 0);
let lastDone = null;             // نتيجة آخر سؤال (تظل ظاهرة في الجوالات لين السؤال الجاي)
let hooks = null;                // { teamNames(), teamColors }
const teamSeen = {};             // pid → وقت آخر اختيار فريق تعاملنا معه
let timer = null;

export const roomOn = () => isHost() && !!room.code && !!room.state;
const viewOn = () => document.body.dataset.view === 'huroof';

export function configure(h) { hooks = h; }
export function lockTeams(v) { locked = v; publish(); }
export function refresh() { publish(); }

function publish() {
  if (!roomOn() || !viewOn() || !hooks) return;
  const names = hooks.teamNames();
  hostSend({
    pub: {
      game: 'huroof', lastDone, teams: names.map((n, i) => ({ name: n, color: hooks.teamColors[i] })), members, locked,
      q: q && { no: q.no, allowed: q.allowed, wrong: q.wrong, answerer: q.answerer && { pid: q.answerer.pid, name: q.answerer.name, team: q.answerer.team, secs: ANSWER_SECS }, last: q.last, stuck: !q.allowed.length },
    },
  });
}

/** يبدأ سؤال جديد (لو الغرفة شغالة) */
export function startQuestion({ answer, onAward }) {
  if (!roomOn()) { q = null; return; }
  locked = true;
  lastDone = null;
  qno++; save('hq:qno', qno);
  q = { no: qno, answer, onAward, allowed: [0, 1], wrong: [], answerer: null, last: null };
  hostSend({ clearBuzz: true, buzzOpen: true });
  publish();
  renderHostBox();
}

export function endQuestion() {
  clearTimeout(timer);
  if (!q) return;
  q = null;
  hostSend({ clearBuzz: true });
  publish();
  renderHostBox();
}

const nameOf = pid => room.state?.players?.find(p => p.id === pid)?.name || '?';

function onUpdate(st) {
  if (!roomOn() || !hooks) return;
  // اختيار الفريق من الجوالات
  let changed = false;
  for (const [pid, a] of Object.entries(st.actions || {})) {
    if (a.kind !== 'hr-team' || a.at <= (teamSeen[pid] || 0)) continue;
    teamSeen[pid] = a.at;
    const team = Number(a.value);
    if ((team === 0 || team === 1) && members[pid] !== team && (!locked || members[pid] == null)) { members[pid] = team; changed = true; }
  }
  // اللي طلعوا من الغرفة
  const ids = new Set((st.players || []).map(p => p.id));
  for (const pid of Object.keys(members)) if (!ids.has(pid)) { delete members[pid]; changed = true; }
  if (changed) { save(MKEY, members); publish(); }
  if (viewOn()) renderTeamsPanel();

  if (!q) return;
  if (!q.answerer && q.allowed.length) {
    // أول واحد ضغط الجرس من فريق مسموح وما جاوب قبل
    const b = (st.buzz || []).find(x => members[x.pid] != null && q.allowed.includes(members[x.pid]) && !q.wrong.includes(x.pid));
    if (b) {
      q.answerer = { pid: b.pid, name: nameOf(b.pid), team: members[b.pid], typed: null };
      clearTimeout(timer);
      timer = setTimeout(() => judge(false, true), (ANSWER_SECS + 1.5) * 1000);
      sound('ding');
      publish();
      renderHostBox();
    }
  } else if (q.answerer && q.answerer.typed == null) {
    const a = st.actions?.[q.answerer.pid];
    const m = a?.kind === 'hr-ans' && String(a.value).match(/^(\d+)\|([\s\S]*)$/);
    if (m && Number(m[1]) === q.no) {
      q.answerer.typed = m[2];
      judge(isCorrect(m[2], q.answer));
    }
  }
}

/** الحكم على جواب اللاعب الحالي (تلقائي أو من أزرار المضيف) */
function judge(right, timeout = false) {
  if (!q || !q.answerer) return;
  clearTimeout(timer);
  const A = q.answerer;
  q.last = { name: A.name, team: A.team, text: A.typed || '', right, timeout };
  if (right) {
    sound('win');
    lastDone = q.last;
    const team = A.team;
    publish();
    const award = q.onAward;
    setTimeout(() => { closeModal(); endQuestion(); award?.(team); }, 1200);
    renderHostBox();
    return;
  }
  sound('lose');
  q.wrong.push(A.pid);
  q.allowed = q.allowed.filter(x => x !== A.team);   // الجرس للفريق الثاني بس
  q.answerer = null;
  hostSend({ clearBuzz: true, buzzOpen: q.allowed.length > 0 });
  publish();
  renderHostBox();
}

// صندوق المضيف داخل نافذة السؤال (ما ينرسل للجوالات)
function renderHostBox() {
  let box = document.getElementById('hqHost');
  if (!q || !roomOn()) { box?.remove(); return; }
  if (!box) {
    box = document.createElement('div');
    box.id = 'hqHost';
    box.className = 'hq-host host-only';
    document.getElementById('mPeek')?.after(box);
  }
  const names = hooks.teamNames();
  const A = q.answerer, L = q.last;
  let html = '';
  if (L) html += `<p class="hq-last ${L.right ? 'ok' : 'bad'}">${esc(L.timeout ? t('hq.timeout', { name: L.name }) : t(L.right ? 'hq.right' : 'hq.wrong', { name: L.name, text: L.text }))}</p>`;
  if (A) {
    html += `<p class="hq-now"><b>${esc(t('hq.answering', { name: A.name, team: names[A.team] }))}</b></p>
      <div class="hq-judge"><button type="button" class="btn filled small" data-ok><span class="ms fill" aria-hidden="true">check</span>${esc(t('hq.ok'))}</button>
      <button type="button" class="btn outlined small" data-no><span class="ms" aria-hidden="true">close</span>${esc(t('hq.no'))}</button></div>`;
  } else if (!q.allowed.length) html += `<p class="hq-now">${esc(t('hq.bothWrong'))}</p>`;
  else if (!L?.right) html += `<p class="hq-now hint">${esc(q.allowed.length === 1 ? t('hq.otherTeam', { team: names[q.allowed[0]] }) : t('hq.waitBuzz'))}</p>`;
  // لو اللاعب كتب غلط والمضيف يشوفه صح: يقدر يعطيه
  if (L && !L.right && !L.timeout) html += `<button type="button" class="btn text small" data-give>${esc(t('game.answered', { team: names[L.team] }))}</button>`;
  box.innerHTML = html;
  box.querySelector('[data-ok]')?.addEventListener('click', () => judge(true));
  box.querySelector('[data-no]')?.addEventListener('click', () => judge(false));
  box.querySelector('[data-give]')?.addEventListener('click', () => { const team = L.team, award = q.onAward; closeModal(); endQuestion(); award?.(team); });
}

// لوحة الفرق عند المضيف (فوق اللوحة)
function renderTeamsPanel() {
  const host = document.getElementById('hqTeams');
  if (!host) return;
  const players = room.state?.players || [];
  if (!roomOn() || !players.length) { host.classList.add('hidden'); return; }
  host.classList.remove('hidden');
  const names = hooks.teamNames();
  const col = team => players.filter(p => (members[p.id] ?? -1) === team);
  const chip = p => `<button type="button" class="chip" data-pid="${esc(p.id)}">${esc(p.name)}</button>`;
  host.innerHTML = `<b class="hq-title"><span class="ms" aria-hidden="true">groups</span>${esc(t('hq.panel'))}</b>
    ${[0, 1].map(i => `<div class="hq-col" style="--tc:${hooks.teamColors[i]}"><span class="hq-tn">${esc(names[i])}</span>${col(i).map(chip).join('')}</div>`).join('')}
    ${col(-1).length ? `<div class="hq-col none"><span class="hq-tn">${esc(t('hq.none'))}</span>${col(-1).map(chip).join('')}</div>` : ''}
    <small class="hint">${esc(t('hq.move'))}</small>`;
  host.querySelectorAll('[data-pid]').forEach(b => b.onclick = () => {
    const pid = b.dataset.pid;
    members[pid] = members[pid] === 0 ? 1 : 0;
    save(MKEY, members);
    publish();
    renderTeamsPanel();
  });
}

export function resetMatch() { locked = false; publish(); }

export function initHuroofRoomHost() {
  onRoom(onUpdate);
  new MutationObserver(() => { if (viewOn()) { publish(); renderTeamsPanel(); } }).observe(document.body, { attributes: true, attributeFilter: ['data-view'] });
}

// ---------------------------------------------------------------- الجوال
let shownAt = {};   // رقم السؤال → وقت ما شفت إنه دوري (للعداد)
function playerOverlay(box, st, papi) {
  const pub = st.pub;
  if (!pub || pub.game !== 'huroof' || !pub.teams) { box.innerHTML = ''; return {}; }
  const me = st.me.id;
  const myTeam = pub.members?.[me];
  const T = i => pub.teams[i]?.name || '';
  const Q = pub.q;

  // اختيار الفريق
  const teamHtml = myTeam == null || !pub.locked
    ? `<div class="hq-pick"><b>${esc(t('hq.pickTeam'))}</b><div class="hq-pick-row">${pub.teams.map((tm, i) => `<button type="button" class="hq-team${myTeam === i ? ' on' : ''}" style="--tc:${tm.color}" data-team="${i}"><span class="ms fill" aria-hidden="true">${myTeam === i ? 'check_circle' : 'radio_button_unchecked'}</span>${esc(tm.name)}</button>`).join('')}</div></div>`
    : `<p class="hq-mine" style="--tc:${pub.teams[myTeam]?.color}"><span class="ms fill" aria-hidden="true">groups</span>${esc(t('hq.yourTeam', { team: T(myTeam) }))}</p>`;

  let qHtml = !Q && pub.lastDone ? `<p class="hq-last ok">${esc(t('hq.right', { name: pub.lastDone.name, text: pub.lastDone.text }))}</p>` : '';
  let buzzDisabled = false, buzzLabel = '';
  if (Q) {
    const A = Q.answerer;
    if (Q.last) qHtml += `<p class="hq-last ${Q.last.right ? 'ok' : 'bad'}">${esc(Q.last.timeout ? t('hq.timeout', { name: Q.last.name }) : t(Q.last.right ? 'hq.right' : 'hq.wrong', { name: Q.last.name, text: Q.last.text }))}</p>`;
    if (A && A.pid === me) {
      const key = Q.no + ':' + me;
      shownAt[key] ||= Date.now();
      qHtml += `<form class="hq-answer"><label><b>${esc(t('hq.yourTurn'))}</b> <span class="hq-count" data-key="${key}">${ANSWER_SECS}</span></label>
        <div class="hq-row"><input maxlength="60" autocomplete="off" dir="auto" enterkeyhint="send"><button class="btn filled" type="submit">${esc(t('hq.send'))}</button></div></form>`;
      buzzDisabled = true; buzzLabel = t('hq.yourTurn');
    } else if (A) {
      qHtml += `<p class="hq-now">${esc(t('hq.answering', { name: A.name, team: T(A.team) }))}</p>`;
      buzzDisabled = true; buzzLabel = t('hq.wait');
    } else if (Q.stuck) {
      qHtml += `<p class="hq-now">${esc(t('hq.bothWrong'))}</p>`;
      buzzDisabled = true; buzzLabel = t('hq.wait');
    } else if (myTeam == null) { buzzDisabled = true; buzzLabel = t('hq.noTeam'); }
    else if (Q.wrong.includes(me)) { buzzDisabled = true; buzzLabel = t('hq.youTried'); }
    else if (!Q.allowed.includes(myTeam)) { buzzDisabled = true; buzzLabel = t('hq.notYourTeam'); }
    else if (Q.allowed.length === 1) qHtml += `<p class="hq-now">${esc(t('hq.otherTeam', { team: T(myTeam) }))}</p>`;
  } else if (myTeam == null) { buzzDisabled = true; buzzLabel = t('hq.noTeam'); }

  // ما نعيد الرسم وهو يكتب (عشان ما يضيع النص)
  const key = JSON.stringify([teamHtml, qHtml]);
  if (box._key !== key) {
    const typing = box.querySelector('.hq-answer input');
    const keepAnswer = typing && qHtml.includes('hq-answer');
    if (!keepAnswer) {
      box._key = key;
      box.innerHTML = teamHtml + qHtml;
      box.querySelectorAll('[data-team]').forEach(b => b.onclick = () => {
        box.querySelectorAll('[data-team]').forEach(x => x.classList.toggle('on', x === b));
        if (navigator.vibrate) navigator.vibrate(30);
        papi.act('hr-team', b.dataset.team).catch(() => {});
      });
      const f = box.querySelector('.hq-answer');
      if (f) {
        const inp = f.querySelector('input');
        inp.focus();
        if (navigator.vibrate) navigator.vibrate([60, 40, 60]);
        f.onsubmit = e => {
          e.preventDefault();
          const v = inp.value.trim();
          if (!v) return;
          f.querySelector('button').disabled = true; inp.disabled = true;
          papi.act('hr-ans', `${Q.no}|${v}`).catch(() => { f.querySelector('button').disabled = false; inp.disabled = false; });
        };
        tickCount(box);
      }
    } else {
      // نحدّث الجزء العلوي بس
      box._key = key;
    }
  }
  return { buzzDisabled, buzzLabel };
}

let tick = null;
function tickCount(box) {
  clearInterval(tick);
  tick = setInterval(() => {
    const c = box.querySelector('.hq-count');
    if (!c) { clearInterval(tick); return; }
    const left = Math.max(0, ANSWER_SECS - Math.floor((Date.now() - shownAt[c.dataset.key]) / 1000));
    c.textContent = left;
    c.classList.toggle('low', left <= 3);
    if (!left) { clearInterval(tick); const f = box.querySelector('.hq-answer'); f?.querySelector('input')?.setAttribute('disabled', ''); }
  }, 250);
}

export const registerHuroofPlayer = () => setPlayerOverlay('huroof', playerOverlay);
