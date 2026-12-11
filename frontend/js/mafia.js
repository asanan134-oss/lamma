// «مافيا»: 5 إلى 15 لاعب، أدوار سرية (مافيا، دكتور، محقق، مواطن)، ليل ثم نهار.
// وضعين: «كل واحد من جواله» عبر غرفة اللعب، أو «جهاز واحد مع مقدّم» بدون غرفة.
// الفوز: المواطنين لما تنتهي المافيا، والمافيا لما يصير عددهم يساوي الباقين أو أكثر.
import { t } from './i18n.js';
import { load, save } from './storage.js';
import { celebrate } from './celebrate.js';
import { doubleClickButton } from './confirm.js';
import { esc, shuffle, pickRandom } from './games-common.js';
import { room, isHost, hostSend, onRoom, openRoomDialog, setPlayerRenderer, onReaction, sendReaction } from './room.js';
import { sound, announce, floatEmoji, reactionBar } from './fx.js';
import { showSnack } from './snackbar.js';
import './mafia-i18n.js';

const KEY = 'mf:state';
const MIN = 5, MAX = 15;
const ROLE_ICON = { mafia: 'masks', doctor: 'medical_services', detective: 'search', citizen: 'person' };

const fresh = prev => ({
  phase: 'setup',               // setup | reveal | night | morning | day | over
  mode: prev?.mode || null,     // null = يتحدد تلقائيًا (غرفة لو متاحة)
  names: prev?.names || [],     // أسماء الوضع المحلي
  players: [],                  // [{ id, name, role, alive }]
  night: 0,
  revealIdx: 0, revealOpen: false,
  step: 'mafia',                // خطوة الليل في الوضع المحلي
  picks: {},                    // { kill, save, check }
  checks: [],                   // [{ night, target, mafia }]
  morning: null,                // { killed, role }
  out: null,                    // نتيجة التصويت { id|null, role }
  winner: null,
});

let s = load(KEY, null) || fresh();
const persist = () => save(KEY, s);
const $box = () => document.getElementById('mfBox');
const byId = id => s.players.find(p => p.id === id);
const nameOf = id => byId(id)?.name || '?';
const alive = () => s.players.filter(p => p.alive);
const roleName = r => t('mf.role.' + r);
const roomMode = () => s.mode === 'room';

export function mafiaCount(n) { return n <= 7 ? 1 : n <= 11 ? 2 : 3; }

function deal(list) {
  const m = mafiaCount(list.length);
  const roles = shuffle([...Array(m).fill('mafia'), 'doctor', 'detective', ...Array(list.length - m - 2).fill('citizen')]);
  return shuffle(list).map((p, i) => ({ ...p, role: roles[i], alive: true }));
}

function winner() {
  const a = alive();
  const m = a.filter(p => p.role === 'mafia').length;
  if (m === 0) return 'town';
  if (m >= a.length - m) return 'mafia';
  return null;
}

// ---------------------------------------------------------------- مزامنة الغرفة
function roomPlayers() { return (room.state?.players || []); }

function publish(extra = {}) {
  if (!roomMode() || !isHost()) return;
  const pub = {
    game: 'mafia',
    phase: s.phase,
    night: s.night,
    players: s.players.map(p => ({ id: p.id, name: p.name, alive: p.alive, ...(s.phase === 'over' || !p.alive ? { role: p.role } : {}) })),
    morning: s.morning ? { killed: s.morning.killed, name: s.morning.killed ? nameOf(s.morning.killed) : null } : null,
    out: s.out ? { id: s.out.id, name: s.out.id ? nameOf(s.out.id) : null } : null,
    winner: s.winner,
  };
  const priv = {};
  const mafia = s.players.filter(p => p.role === 'mafia');
  for (const p of s.players) {
    priv[p.id] = { role: p.role };
    if (p.role === 'mafia') priv[p.id].mates = mafia.filter(x => x.id !== p.id).map(x => x.name);
    if (p.role === 'detective') priv[p.id].checks = s.checks.map(c => ({ night: c.night, name: nameOf(c.target), mafia: c.mafia }));
  }
  hostSend({ pub, priv, ...extra });
}

const actionsOf = kind => {
  const acts = room.state?.actions || {};
  const out = {};
  for (const [pid, a] of Object.entries(acts)) if (a.kind === kind && byId(pid)?.alive) out[pid] = a.value;
  return out;
};

// المحقق يأخذ نتيجته فورًا وهو صاحي
function onRoomUpdate() {
  // الغرفة تسكّرت واللعبة شغّالة من الجوالات: تنتهي اللعبة ونرجع للرئيسية
  if (!room.code && roomMode() && s.phase !== 'setup') {
    s = fresh(s); persist();
    showSnack(t('mf.roomEnded'));
    if (document.body.dataset.view === 'mafia') document.getElementById('backBtn')?.click();
    render();
    return;
  }
  if (document.body.dataset.view !== 'mafia' && s.phase === 'setup') return;
  if (roomMode() && s.phase === 'night') {
    const det = s.players.find(p => p.role === 'detective' && p.alive);
    const pick = det && actionsOf('check')[det.id];
    if (pick && byId(pick) && !s.checks.some(c => c.night === s.night)) {
      s.checks.push({ night: s.night, target: pick, mafia: byId(pick).role === 'mafia' });
      persist();
      publish();
    }
  }
  if (document.body.dataset.view === 'mafia') render();
}

// ---------------------------------------------------------------- مراحل اللعبة
function start() {
  const list = roomMode()
    ? roomPlayers().map(p => ({ id: p.id, name: p.name }))
    : s.names.map((n, i) => ({ id: 'l' + i, name: n }));
  if (list.length < MIN || list.length > MAX) return;
  s = { ...fresh(s), players: deal(list), phase: 'reveal' };
  persist();
  publish({ clearActions: true });
  render();
}

function startNight() {
  s.night++;
  s.phase = 'night';
  s.step = 'mafia';
  s.picks = {};
  s.morning = null; s.out = null;
  persist();
  publish({ clearActions: true });
  render();
}

function resolveNight() {
  let kill = s.picks.kill, saveId = s.picks.save;
  if (roomMode()) {
    // أصوات المافيا: الأكثر، والتعادل عشوائي
    const votes = Object.values(actionsOf('kill')).filter(id => byId(id)?.alive);
    const tally = {};
    votes.forEach(id => { tally[id] = (tally[id] || 0) + 1; });
    const top = Math.max(0, ...Object.values(tally));
    kill = top ? pickRandom(Object.keys(tally).filter(id => tally[id] === top)) : null;
    const doc = s.players.find(p => p.role === 'doctor' && p.alive);
    saveId = doc ? actionsOf('save')[doc.id] : null;
  }
  const killed = kill && kill !== saveId ? kill : null;
  if (killed) byId(killed).alive = false;
  s.morning = { killed, role: killed ? byId(killed).role : null };
  s.phase = 'morning';
  s.winner = winner();
  if (s.winner) return finish();
  persist();
  publish({ clearActions: true });
  render();
}

function startDay() {
  s.phase = 'day';
  s.out = null;
  persist();
  publish({ clearActions: true });
  render();
}

function tallyVotes() {
  const votes = actionsOf('vote');
  const tally = {};
  for (const v of Object.values(votes)) if (v !== 'skip' && byId(v)?.alive) tally[v] = (tally[v] || 0) + 1;
  return { votes, tally };
}

function eliminate(id) {
  if (id) byId(id).alive = false;
  s.out = { id: id || null, role: id ? byId(id).role : null };
  s.winner = winner();
  if (s.winner) return finish();
  persist();
  publish({ clearActions: true });
  render();
}

function executeVote() {
  const { tally } = tallyVotes();
  const top = Math.max(0, ...Object.values(tally));
  const leaders = Object.keys(tally).filter(id => tally[id] === top);
  eliminate(top && leaders.length === 1 ? leaders[0] : null);
}

function finish() {
  s.phase = 'over';
  persist();
  publish({ clearActions: true });
  render();
  const css = getComputedStyle(document.documentElement);
  celebrate({
    title: t(s.winner === 'town' ? 'mf.winTown' : 'mf.winMafia'),
    sub: t(s.winner === 'town' ? 'mf.winTownSub' : 'mf.winMafiaSub'),
    accent: css.getPropertyValue(s.winner === 'town' ? '--md-primary' : '--md-error').trim() || '#c62828',
    newLabel: t('mf.newGame'),
    onNew: newGame,
  });
}

function newGame() {
  s = fresh(s);
  persist();
  if (roomMode() && isHost()) hostSend({ pub: { game: 'mafia', phase: 'setup' }, priv: {}, clearActions: true });
  render();
}

// ---------------------------------------------------------------- واجهة المضيف
const btn = (cls, icon, label, attrs = '') => `<button type="button" class="btn ${cls}" ${attrs}>${icon ? `<span class="ms fill" aria-hidden="true">${icon}</span>` : ''}<span class="lbl">${esc(label)}</span></button>`;

function header(title, icon) {
  const a = alive().length;
  return `<div class="mf-head"><h2><span class="ms" aria-hidden="true">${icon}</span>${esc(title)}</h2>${s.players.length ? `<span class="count-badge">${esc(t('mf.alive', { n: a }))}</span>` : ''}</div>`;
}

function playerGrid(list, { onPick, selected, show } = {}) {
  return `<div class="mf-grid">${list.map(p => `<button type="button" class="mf-p${p.alive ? '' : ' dead'}${selected === p.id ? ' sel' : ''}" data-id="${esc(p.id)}" ${onPick && p.alive ? '' : 'disabled'}>
    <span class="ms fill" aria-hidden="true">${show ? ROLE_ICON[p.role] : p.alive ? 'person' : 'skull'}</span><span class="nm">${esc(p.name)}</span>${show ? `<small class="mf-role r-${p.role}">${esc(roleName(p.role))}</small>` : !p.alive ? `<small>${esc(t('mf.dead'))}</small>` : ''}</button>`).join('')}</div>`;
}
function bindGrid(root, onPick) {
  root.querySelectorAll('.mf-p[data-id]:not([disabled])').forEach(b => b.onclick = () => onPick(b.dataset.id));
}

function render() {
  const box = $box();
  if (!box) return;
  const view = ({ setup: renderSetup, reveal: renderReveal, night: renderNight, morning: renderMorning, day: renderDay, over: renderOver })[s.phase];
  view(box);
  const ng = box.querySelector('.mf-new');
  if (ng) doubleClickButton(ng, newGame);
  const key = [s.phase, s.night, s.morning?.killed || '', s.out ? s.out.id || 'none' : ''].join('|');
  const changed = hostKey && key !== hostKey;
  hostKey = key;
  if (changed) phaseFx(box, s.phase, { killed: s.morning?.killed, out: s.out, winner: s.winner, night: s.night });
  if (roomMode() && s.phase !== 'setup' && s.phase !== 'night') addReactBar(box.querySelector('.mf-stage'));
}
let hostKey = '';

// صوت + حركة لما تتغير المرحلة
function phaseFx(box, phase, { killed, out, winner, night }) {
  box.querySelector('.mf-announce')?.classList.add('pop');
  if (phase === 'night') { sound('night'); announce(t('mf.night', { n: night }), { kind: 'night', icon: 'bedtime', ms: 1600 }); }
  else if (phase === 'morning') sound(killed ? 'thud' : 'morning');
  else if (phase === 'day' && out) sound(out.id ? 'gavel' : 'pop');
  else if (phase === 'day') sound('morning');
  else if (phase === 'over') sound(winner === 'town' ? 'win' : 'lose');
}

function addReactBar(host) {
  if (!host || host.querySelector('.fx-reacts')) return;
  const wrap = document.createElement('div');
  wrap.className = 'mf-reacts-wrap';
  wrap.appendChild(reactionBar(e => { sound('pop'); sendReaction(e).catch(() => {}); }));
  host.appendChild(wrap);
}

function onIncomingReaction(r) {
  const v = isHost() ? document.body.dataset.view : room.state?.mirror?.view;
  if (v !== 'mafia') return;
  const anchor = r.from !== 'host' ? document.querySelector(`.view:not(.hidden) .mf-p[data-id="${CSS.escape(r.from)}"]`) : null;
  floatEmoji(r.emoji, { anchor, label: r.from === 'host' ? t('chat.host') : r.name });
}

const footer = () => `<div class="actions mf-foot">${btn('outlined danger mf-new', 'restart_alt', t('mf.newGame'))}</div>`;

function renderSetup(box) {
  if (!room.available) s.mode = 'local';
  else if (!s.mode || (s.mode === 'local' && !s.names.length && isHost() && roomPlayers().length)) s.mode = 'room';
  const n = roomMode() ? roomPlayers().length : s.names.length;
  const m = mafiaCount(Math.max(n, MIN));
  const ok = n >= MIN && n <= MAX;
  box.innerHTML = `<div class="panel">
    <h2><span class="ms" aria-hidden="true">masks</span>${esc(t('mf.setupTitle'))}</h2>
    ${room.available ? `<div class="mf-modes" role="radiogroup">
      <button type="button" class="mf-mode${roomMode() ? ' on' : ''}" data-mode="room" role="radio" aria-checked="${roomMode()}"><span class="ms fill" aria-hidden="true">smartphone</span><b>${esc(t('mf.modeRoom'))}</b><small>${esc(t('mf.modeRoomSub'))}</small></button>
      <button type="button" class="mf-mode${roomMode() ? '' : ' on'}" data-mode="local" role="radio" aria-checked="${!roomMode()}"><span class="ms fill" aria-hidden="true">record_voice_over</span><b>${esc(t('mf.modeLocal'))}</b><small>${esc(t('mf.modeLocalSub'))}</small></button>
    </div>` : ''}
    <div class="mf-setup-body"></div>
    <p class="hint">${esc(t('mf.count', { n }))} · ${esc(t('mf.roles', { m, c: Math.max(0, Math.max(n, MIN) - m - 2) }))}</p>
    ${btn('filled big g-start mf-start', 'style', t('mf.start'), ok ? '' : 'disabled')}
  </div>`;
  box.querySelectorAll('.mf-mode').forEach(b => b.onclick = () => { s.mode = b.dataset.mode; persist(); render(); });
  const body = box.querySelector('.mf-setup-body');
  if (roomMode()) {
    const ps = roomPlayers();
    body.innerHTML = (isHost() ? `<p class="hint">${esc(t('mf.joined', { n: ps.length }))}</p>` : `<p class="hint">${esc(t('mf.needRoom'))}</p>`) +
      btn('tonal', 'qr_code_2', t('mf.openRoom'), 'data-room') +
      `<div class="chips mf-chips">${ps.map(p => `<span class="chip"><span class="ms" aria-hidden="true">${p.online ? 'smartphone' : 'mobile_off'}</span>${esc(p.name)}</span>`).join('')}</div>`;
    body.querySelector('[data-room]').onclick = openRoomDialog;
  } else {
    body.innerHTML = `<form class="mf-add"><label class="field"><input maxlength="20" placeholder=" " required><span>${esc(t('mf.addName'))}</span></label>${btn('tonal', 'person_add', t('mf.add'), 'type="submit"').replace('type="button" ', '')}</form>
      <div class="chips mf-chips">${s.names.map((nm, i) => `<button type="button" class="chip" data-i="${i}">${esc(nm)}<span class="ms" aria-hidden="true">close</span></button>`).join('')}</div>`;
    const f = body.querySelector('form');
    f.onsubmit = e => {
      e.preventDefault();
      const v = f.querySelector('input').value.trim();
      if (v && s.names.length < MAX && !s.names.includes(v)) { s.names.push(v); persist(); render(); $box().querySelector('.mf-add input')?.focus(); }
    };
    body.querySelectorAll('[data-i]').forEach(b => b.onclick = () => { s.names.splice(Number(b.dataset.i), 1); persist(); render(); });
  }
  box.querySelector('.mf-start').onclick = start;
}

function renderReveal(box) {
  if (roomMode()) {
    box.innerHTML = `<div class="panel mf-stage">${header(t('mf.title'), 'masks')}
      <p class="mf-big"><span class="ms fill" aria-hidden="true">smartphone</span>${esc(t('mf.revealRoom'))}</p>
      ${playerGrid(s.players)}
      ${btn('filled big', 'bedtime', t('mf.startNight'), 'data-go')}${footer()}</div>`;
    box.querySelector('[data-go]').onclick = startNight;
    return;
  }
  const p = s.players[s.revealIdx];
  const last = s.revealIdx === s.players.length - 1;
  const mates = s.players.filter(x => x.role === 'mafia' && x !== p).map(x => x.name).join('، ');
  box.innerHTML = `<div class="panel mf-stage">${header(t('mf.title'), 'masks')}
    <p class="hint">${s.revealIdx + 1} / ${s.players.length}</p>
    ${s.revealOpen
      ? `<div class="mf-card r-${p.role}"><span class="ms fill" aria-hidden="true">${ROLE_ICON[p.role]}</span><small>${esc(p.name)}</small><b>${esc(roleName(p.role))}</b><p>${esc(t('mf.roleDesc.' + p.role))}</p>${p.role === 'mafia' && mates ? `<p class="mf-mates">${esc(t('mf.mates', { names: mates }))}</p>` : ''}</div>
         ${btn('filled big', 'visibility_off', t(last ? 'mf.hideLast' : 'mf.hideNext'), 'data-go')}`
      : `<p class="mf-big">${esc(t('mf.passTo'))}</p><div class="mf-name">${esc(p.name)}</div>${btn('filled big', 'visibility', t('mf.showRole'), 'data-go')}`}
    ${footer()}</div>`;
  box.querySelector('[data-go]').onclick = () => {
    if (!s.revealOpen) s.revealOpen = true;
    else if (last) { s.revealOpen = false; persist(); return startNight(); }
    else { s.revealOpen = false; s.revealIdx++; }
    persist(); render();
  };
}

function renderNight(box) {
  const title = t('mf.night', { n: s.night });
  if (roomMode()) {
    const need = [
      ['mafia', 'kill', 'mf.role.mafia'],
      ['doctor', 'save', 'mf.role.doctor'],
      ['detective', 'check', 'mf.role.detective'],
    ].filter(([r]) => s.players.some(p => p.role === r && p.alive));
    const rows = need.map(([r, kind, label]) => {
      const holders = s.players.filter(p => p.role === r && p.alive);
      const acts = actionsOf(kind);
      const done = holders.every(p => acts[p.id]);
      return { label: t(label), done };
    });
    const allDone = rows.every(r => r.done);
    box.innerHTML = `<div class="panel mf-stage mf-night">${header(title, 'bedtime')}
      <p class="mf-big">${esc(t('mf.nightSay'))}</p>
      <h3>${esc(t('mf.progress'))}</h3>
      <ul class="mf-progress">${rows.map(r => `<li class="${r.done ? 'ok' : ''}"><span class="ms fill" aria-hidden="true">${r.done ? 'check_circle' : 'hourglass_top'}</span>${esc(r.label)}<small>${esc(t(r.done ? 'mf.done' : 'mf.waiting'))}</small></li>`).join('')}</ul>
      ${btn(allDone ? 'filled big' : 'outlined big', 'wb_sunny', allDone ? t('mf.toMorning') : t('mf.forceMorning'), 'data-go')}${footer()}</div>`;
    const go = box.querySelector('[data-go]');
    if (allDone) go.onclick = resolveNight; else doubleClickButton(go, resolveNight);
    return;
  }
  // الوضع المحلي: المقدّم يدخل اختيارات الليل خطوة خطوة
  const steps = ['mafia', 'doctor', 'detective'];
  const step = s.step;
  const holderAlive = s.players.some(p => p.role === step && p.alive);
  const mafiaNames = s.players.filter(p => p.role === 'mafia' && p.alive).map(p => p.name).join('، ');
  const key = { mafia: 'kill', doctor: 'save', detective: 'check' }[step];
  const next = () => {
    const i = steps.indexOf(step);
    if (i < steps.length - 1) { s.step = steps[i + 1]; persist(); render(); } else resolveNight();
  };
  let body;
  if (!holderAlive) {
    body = `<p class="mf-big">${esc(t('mf.deadRole', { role: roleName(step) }))}</p>${btn('filled big', 'arrow_forward', t('mf.skip'), 'data-next')}`;
  } else {
    const list = step === 'mafia' ? s.players.filter(p => p.role !== 'mafia') : step === 'detective' ? s.players.filter(p => p.role !== 'detective') : s.players;
    const chk = step === 'detective' && s.picks.check ? byId(s.picks.check) : null;
    body = `${step === 'mafia' ? `<p class="hint">${esc(t('mf.whoAre', { names: mafiaNames }))}</p>` : ''}
      ${playerGrid(list, { onPick: true, selected: s.picks[key] })}
      ${chk ? `<p class="mf-result ${chk.role === 'mafia' ? 'bad' : 'good'}">${esc(t(chk.role === 'mafia' ? 'mf.isMafia' : 'mf.notMafia', { name: chk.name }))}</p>` : ''}
      ${btn('filled big', step === 'detective' ? 'wb_sunny' : 'arrow_forward', step === 'detective' ? t('mf.toMorning') : t('mf.skip'), `data-next ${s.picks[key] ? '' : 'disabled'}`)}`;
  }
  box.innerHTML = `<div class="panel mf-stage mf-night">${header(title, 'bedtime')}
    <p class="mf-big">${esc(t({ mafia: 'mf.stepMafia', doctor: 'mf.stepDoctor', detective: 'mf.stepDetective' }[step]))}</p>
    ${body}${footer()}</div>`;
  bindGrid(box, id => { s.picks[key] = id; persist(); render(); });
  box.querySelector('[data-next]').onclick = next;
}

function renderMorning(box) {
  const k = s.morning?.killed;
  box.innerHTML = `<div class="panel mf-stage">${header(t('mf.morning', { n: s.night }), 'wb_sunny')}
    <div class="mf-announce ${k ? 'bad' : 'good'}">
      <span class="ms fill" aria-hidden="true">${k ? 'skull' : 'favorite'}</span>
      <b>${esc(k ? t('mf.killed', { name: nameOf(k) }) : t('mf.nobodyDied'))}</b>
      ${k ? `<small>${esc(t('mf.killedRole', { role: roleName(s.morning.role) }))}</small>` : ''}
    </div>
    ${playerGrid(s.players)}
    ${btn('filled big', 'forum', t('mf.toDay'), 'data-go')}${footer()}</div>`;
  box.querySelector('[data-go]').onclick = startDay;
}

function renderDay(box) {
  if (s.out) {
    const o = s.out;
    box.innerHTML = `<div class="panel mf-stage">${header(t('mf.day'), 'forum')}
      <div class="mf-announce ${o.id ? 'bad' : ''}">
        <span class="ms fill" aria-hidden="true">${o.id ? 'how_to_vote' : 'balance'}</span>
        <b>${esc(o.id ? t('mf.out', { name: nameOf(o.id) }) : t('mf.tieNoOne'))}</b>
        ${o.id ? `<small>${esc(t('mf.outRole', { role: roleName(o.role) }))}</small>` : ''}
      </div>
      ${playerGrid(s.players)}
      ${btn('filled big', 'bedtime', t('mf.toNight'), 'data-go')}${footer()}</div>`;
    box.querySelector('[data-go]').onclick = startNight;
    return;
  }
  if (roomMode()) {
    const { votes, tally } = tallyVotes();
    const notVoted = alive().filter(p => !votes[p.id]).map(p => p.name);
    const rows = alive().map(p => ({ p, n: tally[p.id] || 0 })).sort((a, b) => b.n - a.n);
    const max = Math.max(1, ...rows.map(r => r.n));
    box.innerHTML = `<div class="panel mf-stage">${header(t('mf.day'), 'forum')}
      <h3>${esc(t('mf.votes'))}</h3>
      <ul class="mf-tally">${rows.map(r => `<li><span class="nm">${esc(r.p.name)}</span><span class="bar"><i style="width:${(r.n / max) * 100}%"></i></span><b>${r.n}</b></li>`).join('')}</ul>
      ${notVoted.length ? `<p class="hint">${esc(t('mf.notVoted', { names: notVoted.join('، ') }))}</p>` : ''}
      ${btn('filled big', 'gavel', t('mf.execute'), 'data-go')}${footer()}</div>`;
    doubleClickButton(box.querySelector('[data-go]'), executeVote);
    return;
  }
  box.innerHTML = `<div class="panel mf-stage">${header(t('mf.day'), 'forum')}
    <p class="mf-big">${esc(t('mf.dayLocal'))}</p>
    ${playerGrid(s.players, { onPick: true })}
    ${btn('outlined', 'balance', t('mf.noOne'), 'data-none')}${footer()}</div>`;
  bindGrid(box, id => eliminate(id));
  box.querySelector('[data-none]').onclick = () => eliminate(null);
}

function renderOver(box) {
  box.innerHTML = `<div class="panel mf-stage">${header(t(s.winner === 'town' ? 'mf.winTown' : 'mf.winMafia'), 'emoji_events')}
    <h3>${esc(t('mf.allRoles'))}</h3>
    ${playerGrid(s.players, { show: true })}
    <div class="actions">${btn('filled big', 'restart_alt', t('mf.newGame'), 'data-go')}</div></div>`;
  box.querySelector('[data-go]').onclick = newGame;
}

// ---------------------------------------------------------------- واجهة اللاعب (الجوال)
let roleOpen = false, flipNext = false, phoneKey = '';
function renderPlayer(box, st, papi) {
  const pub = st.pub;
  const me = st.me;
  if (!pub || pub.game !== 'mafia' || pub.phase === 'setup') { roleOpen = false; box.innerHTML = `<div class="panel mf-phone"><p class="mf-big"><span class="ms fill" aria-hidden="true">masks</span>${esc(t('mf.p.wait'))}</p></div>`; return; }
  const mine = pub.players.find(p => p.id === me.id);
  if (!mine) { box.innerHTML = `<div class="panel mf-phone"><p class="mf-big">${esc(t('mf.p.late'))}</p></div>`; return; }
  const priv = me.priv || {};
  const role = priv.role;
  const act = me.action;
  const others = pub.players.filter(p => p.alive && p.id !== me.id);
  const aliveAll = pub.players.filter(p => p.alive);
  const roleCard = role ? (roleOpen
    ? `<button type="button" class="mf-card r-${role} mf-toggle"><span class="ms fill" aria-hidden="true">${ROLE_ICON[role]}</span><small>${esc(t('mf.p.yourRole'))}</small><b>${esc(roleName(role))}</b><p>${esc(t('mf.roleDesc.' + role))}</p>${priv.mates?.length ? `<p class="mf-mates">${esc(t('mf.mates', { names: priv.mates.join('، ') }))}</p>` : ''}<small class="mf-hide">${esc(t('mf.p.hideRole'))}</small></button>`
    : `<button type="button" class="mf-card closed mf-toggle"><span class="ms fill" aria-hidden="true">visibility</span><b>${esc(t('mf.p.tapRole'))}</b></button>`) : '';

  let body = '';
  const picker = (kind, list, title, extra = '') => {
    const cur = act?.kind === kind ? act.value : null;
    return `<h3>${esc(title)}</h3><div class="mf-grid">${list.map(p => `<button type="button" class="mf-p${cur === p.id ? ' sel' : ''}" data-kind="${kind}" data-id="${esc(p.id)}"><span class="ms fill" aria-hidden="true">person</span><span class="nm">${esc(p.name)}</span></button>`).join('')}${extra}</div>${cur ? `<p class="hint mf-sent">${esc(t('mf.p.sent'))}</p>` : ''}`;
  };
  if (pub.phase === 'over') {
    body = `<div class="mf-announce ${pub.winner === 'town' ? 'good' : 'bad'}"><span class="ms fill" aria-hidden="true">emoji_events</span><b>${esc(t(pub.winner === 'town' ? 'mf.winTown' : 'mf.winMafia'))}</b></div>
      <div class="mf-grid">${pub.players.map(p => `<div class="mf-p${p.alive ? '' : ' dead'}"><span class="ms fill" aria-hidden="true">${ROLE_ICON[p.role] || 'person'}</span><span class="nm">${esc(p.name)}</span><small class="mf-role r-${p.role}">${esc(roleName(p.role))}</small></div>`).join('')}</div>`;
  } else if (!mine.alive) {
    body = `<p class="mf-big">${esc(t('mf.p.deadMsg'))}</p>`;
  } else if (pub.phase === 'night') {
    if (role === 'mafia') body = picker('kill', others.filter(p => !(priv.mates || []).includes(p.name)), t('mf.p.pickKill'));
    else if (role === 'doctor') body = picker('save', aliveAll, t('mf.p.pickSave'));
    else if (role === 'detective') {
      const done = (priv.checks || []).some(c => c.night === pub.night);
      body = done ? '' : picker('check', others, t('mf.p.pickCheck'));
    } else body = `<p class="mf-big">${esc(t('mf.p.sleep'))}</p>`;
  } else if (pub.phase === 'day' && !pub.out) {
    body = picker('vote', others, t('mf.p.pickVote'), `<button type="button" class="mf-p skip${act?.kind === 'vote' && act.value === 'skip' ? ' sel' : ''}" data-kind="vote" data-id="skip"><span class="ms" aria-hidden="true">block</span><span class="nm">${esc(t('mf.p.skipVote'))}</span></button>`);
  } else {
    const m = pub.phase === 'morning' && pub.morning;
    body = m ? `<div class="mf-announce ${m.killed ? 'bad' : 'good'}"><span class="ms fill" aria-hidden="true">${m.killed ? 'skull' : 'favorite'}</span><b>${esc(m.killed ? t('mf.killed', { name: m.name }) : t('mf.nobodyDied'))}</b></div>`
      : pub.out ? `<div class="mf-announce ${pub.out.id ? 'bad' : ''}"><b>${esc(pub.out.id ? t('mf.out', { name: pub.out.name }) : t('mf.tieNoOne'))}</b></div>`
      : `<p class="mf-big">${esc(t('mf.p.morning'))}</p>`;
  }
  const checks = role === 'detective' && priv.checks?.length && roleOpen
    ? `<h3>${esc(t('mf.p.checks'))}</h3><ul class="mf-checks">${priv.checks.map(c => `<li class="${c.mafia ? 'bad' : 'good'}">${esc(t(c.mafia ? 'mf.isMafia' : 'mf.notMafia', { name: c.name }))}</li>`).join('')}</ul>` : '';
  const phaseTitle = pub.phase === 'night' ? t('mf.night', { n: pub.night }) : pub.phase === 'morning' ? t('mf.morning', { n: pub.night }) : pub.phase === 'day' ? t('mf.day') : t('mf.title');
  box.innerHTML = `<div class="panel mf-phone${pub.phase === 'night' ? ' is-night' : ''}"><div class="mf-head"><h2><span class="ms" aria-hidden="true">${pub.phase === 'night' ? 'bedtime' : pub.phase === 'over' ? 'emoji_events' : 'wb_sunny'}</span>${esc(phaseTitle)}</h2></div>
    ${pub.phase === 'over' ? '' : roleCard}${checks}${body}</div>`;
  if (flipNext) { box.querySelector('.mf-card')?.classList.add('flip-in'); flipNext = false; }
  const key = [pub.phase, pub.night, pub.morning?.killed || '', pub.out ? pub.out.id || 'none' : ''].join('|');
  const changed = phoneKey && key !== phoneKey;
  phoneKey = key;
  if (changed) {
    phaseFx(box, pub.phase, { killed: pub.morning?.killed, out: pub.out, winner: pub.winner, night: pub.night });
    if (pub.phase === 'over') announce(t(pub.winner === 'town' ? 'mf.winTown' : 'mf.winMafia'), { kind: pub.winner === 'town' ? 'good' : 'bad', icon: 'emoji_events', ms: 2600 });
    if (navigator.vibrate) navigator.vibrate(pub.phase === 'morning' && pub.morning?.killed === me.id ? [80, 60, 200] : 50);
  }
  if (pub.phase !== 'night') addReactBar(box.querySelector('.mf-phone'));
  box.querySelector('.mf-toggle')?.addEventListener('click', () => { roleOpen = !roleOpen; flipNext = true; sound('card'); renderPlayer(box, st, papi); });
  box.querySelectorAll('[data-kind]').forEach(b => b.onclick = async () => {
    box.querySelectorAll('[data-kind]').forEach(x => x.classList.toggle('sel', x === b));
    if (navigator.vibrate) navigator.vibrate(30);
    try { await papi.act(b.dataset.kind, b.dataset.id); } catch (e) { console.warn(e); }
  });
}

// ---------------------------------------------------------------- التهيئة
// الجوال يحتاج بس شاشة اللاعب
let reactHooked = false;
export const registerMafiaPlayer = () => {
  setPlayerRenderer('mafia', renderPlayer);
  if (!reactHooked) { reactHooked = true; onReaction(onIncomingReaction); }
};

export function initMafia() {
  registerMafiaPlayer();
  if (!room.code && roomMode() && s.phase !== 'setup') { s = fresh(s); persist(); }   // الغرفة القديمة راحت
  onRoom(onRoomUpdate);
  // لما يدخل المضيف شاشة مافيا: نرسل الحالة للجوالات
  new MutationObserver(() => {
    if (document.body.dataset.view === 'mafia') { render(); publish(); }
  }).observe(document.body, { attributes: true, attributeFilter: ['data-view'] });
  render();
}
