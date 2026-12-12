// غرف اللعب عن بعد (شبكة البيت).
// المضيف: زر «غرفة» في الشريط العلوي ينشئ كود + QR + رابط، وشاشته تنعرض على الجوالات،
// والجوالات فيها جرس «جاوب» يوصل ترتيبه للمضيف. مافيا تستخدم نفس الغرفة للأدوار السرية والتصويت.
// اللاعب: يفتح الرابط أو يمسح QR أو يكتب الكود، يكتب اسمه، ويشوف شاشة المضيف مع الجرس.
import { API_BASE } from './config.js';
import { t } from './i18n.js';
import { load, save } from './storage.js';
import { showSnack } from './snackbar.js';
import './room-i18n.js';

const POLL_MS = 1000;
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

async function api(method, path, body) {
  const r = await fetch(API_BASE + '/api/rooms' + path, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    cache: 'no-store',
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(data.error || 'HTTP ' + r.status); e.status = r.status; e.code = data.error; throw e; }
  return data;
}

// ---------------------------------------------------------------- الحالة المشتركة
export const room = {
  role: null,        // 'host' | 'player' | null
  code: null,
  state: null,       // آخر رد من السيرفر
  available: false,  // السيرفر يدعم الغرف (ما يكون متاح في الصفحة المنشورة بدون سيرفر)
};
let creds = {};      // host: { hostToken } — player: { pid, ptoken, name }
const listeners = new Set();
export const onRoom = fn => { listeners.add(fn); return () => listeners.delete(fn); };
const emit = () => listeners.forEach(fn => { try { fn(room.state); } catch (e) { console.error(e); } });

let pollTimer = null;
let polling = false;
async function pollOnce() {
  if (!room.code || polling) return;
  polling = true;
  try {
    const q = new URLSearchParams({ since: room.state?.version || 0, ...(room.role === 'host' ? { hostToken: creds.hostToken } : { pid: creds.pid, ptoken: creds.ptoken }) });
    const s = await api('GET', `/${room.code}?${q}`);
    setOnline(true);
    if (!s.unchanged) { room.state = s; emitReacts(s.reacts); emit(); }
  } catch (e) {
    if (e.status === 404) roomGone();
    else { console.warn('room poll failed', e); setOnline(false); }
  } finally { polling = false; }
}
function startPolling() {
  clearInterval(pollTimer);
  pollTimer = setInterval(pollOnce, POLL_MS);
  pollOnce();
}
// ردود الإيموجي: كل رد جديد يوصل مرة وحدة (أول تحميل ما يعيد القديم)
const reactFns = new Set();
let reactSeen = -1;
export const onReaction = fn => { reactFns.add(fn); return () => reactFns.delete(fn); };
function emitReacts(list = []) {
  const max = list.reduce((m, r) => Math.max(m, r.id), 0);
  if (reactSeen < 0) { reactSeen = max; return; }
  for (const r of list) if (r.id > reactSeen) reactFns.forEach(fn => { try { fn(r); } catch (e) { console.error(e); } });
  reactSeen = Math.max(reactSeen, max);
}
const who = () => (isHost() ? { hostToken: creds.hostToken } : { pid: creds.pid, ptoken: creds.ptoken });
/** هويتي في الغرفة: 'host' أو pid اللاعب */
export const myRoomId = () => (isHost() ? 'host' : creds.pid || null);
export async function sendReaction(emoji) {
  if (!room.code) return;
  await api('POST', `/${room.code}/react`, { ...who(), emoji });
  refresh();
}
export async function sendChat(text, as) {
  if (!room.code) return;
  await api('POST', `/${room.code}/chat`, { ...who(), text, ...(as && isHost() ? { as } : {}) });
  refresh();
}
export const chatErrorText = er => (er.code === 'chat_closed' ? t('chat.closed') : er.code === 'too_fast' ? t('chat.tooFast') : t('room.error'));
// شاشات فيها محادثة خاصة بها (مثل البلوت): نخفي زر المحادثة العائم فيها
const EMBED_CHAT = new Set(['baloot']);

// يجبر التحديث الفوري بعد أي إرسال
export const refresh = () => { if (room.state) room.state.version = 0; return pollOnce(); };

let online = true;
function setOnline(v) {
  if (v === online) return;
  online = v;
  document.body.classList.toggle('room-offline', !v);
}

function roomGone() {
  clearInterval(pollTimer);
  if (room.role === 'player') {
    // الجوال: يرجع لشاشة الدخول عشان يدخل غرفة جديدة
    save('room:player', { name: creds.name });
    creds = { name: creds.name };
    room.code = null; room.state = null; playerShell = false;
    emit();
    history.replaceState(null, '', location.pathname + '?room=');
    renderJoin('', t('room.closedJoin'));
    return;
  }
  save('room:host', null);
  room.role = null; room.code = null; room.state = null;
  emit();
  showSnack(t('room.closed'));
  updateHostUi();
}

let availP = null;
export function checkRoomsAvailable() {
  availP ||= probeRooms();
  return availP;
}
async function probeRooms() {
  try {
    const r = await fetch(API_BASE + '/api/rooms/lan', { cache: 'no-store' });
    // لازم رد JSON من سيرفر لمّة (الصفحة المنشورة بدون سيرفر ما فيها غرف)
    room.available = r.ok && Array.isArray((await r.json()).ips);
  } catch { room.available = false; }
  return room.available;
}

// ================================================================ المضيف
export const isHost = () => room.role === 'host';

export async function hostSend(patch) {
  if (!isHost()) return null;
  try {
    const r = await api('POST', `/${room.code}/host`, { hostToken: creds.hostToken, ...patch });
    refresh();
    return r;
  } catch (e) {
    if (e.status === 404) roomGone();
    else console.warn('room host send failed', e);
    return null;
  }
}

async function createRoom() {
  const r = await api('POST', '/');
  room.role = 'host'; room.code = r.code; room.state = null;
  creds = { hostToken: r.hostToken };
  save('room:host', { code: r.code, hostToken: r.hostToken });
  startPolling();
  sendMirrorNow();
  updateHostUi();
}

async function resumeHost() {
  const saved = load('room:host', null);
  if (!saved?.code) return;
  try {
    room.state = await api('GET', `/${saved.code}?hostToken=${encodeURIComponent(saved.hostToken)}`);
    room.role = 'host'; room.code = saved.code; creds = { hostToken: saved.hostToken };
    startPolling();
    sendMirrorNow();
  } catch { save('room:host', null); }
}

async function closeRoom() {
  if (!isHost()) return;
  try { await api('DELETE', `/${room.code}`, { hostToken: creds.hostToken }); } catch { /* انتهت أصلًا */ }
  clearInterval(pollTimer);
  save('room:host', null);
  room.role = null; room.code = null; room.state = null;
  emit();
  updateHostUi();
  closeDialog();
}

// ---------- رابط الدخول و QR
let lan = { ips: [], port: 8080 };
let ipIdx = 0;
// جهاز محلي أو شبكة البيت (192.168/10/172.16-31): نعرض ملاحظة الواي فاي
const isLocalHost = h => ['localhost', '127.0.0.1', '[::1]', ''].includes(h);
const isPrivateIp = h => /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(h);
const onLan = () => isLocalHost(location.hostname) || isPrivateIp(location.hostname);

function joinUrl() {
  const ip = lan.ips[ipIdx];
  const base = isLocalHost(location.hostname) && ip ? `${location.protocol}//${ip}:${location.port || lan.port}` : location.origin;
  // رابط قصير مثل https://example.com/r/ABCD (السيرفر يحوّله للصفحة)
  return `${base}/r/${room.code}`;
}

function qrSvg(text) {
  if (typeof window.qrcode !== 'function') return '';
  const q = window.qrcode(0, 'M');
  q.addData(text);
  q.make();
  return q.createSvgTag({ cellSize: 6, margin: 2, scalable: true });
}

// ---------- نافذة الغرفة
let dlg = null;
function buildDialog() {
  dlg = document.createElement('div');
  dlg.className = 'info-scrim room-scrim hidden';
  dlg.innerHTML = `<div class="info-dialog room-dialog" role="dialog" aria-modal="true" aria-labelledby="roomTitle">
    <header class="info-head"><span class="info-icon ms fill" aria-hidden="true">qr_code_2</span><h2 id="roomTitle"></h2>
      <button type="button" class="icon-btn room-x"><span class="ms" aria-hidden="true">close</span></button></header>
    <div class="info-body room-body"></div></div>`;
  dlg.addEventListener('click', e => { if (e.target === dlg || e.target.closest('.room-x')) closeDialog(); });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && dlg && !dlg.classList.contains('hidden')) { e.stopPropagation(); e.preventDefault(); closeDialog(); }
  }, true);
  document.body.appendChild(dlg);
}
function closeDialog() { dlg?.classList.add('hidden'); }

async function openDialog() {
  if (!dlg) buildDialog();
  dlg.querySelector('#roomTitle').textContent = t('room.title');
  dlg.querySelector('.room-x').setAttribute('aria-label', t('room.close'));
  dlg.classList.remove('hidden');
  try { lan = await (await fetch(API_BASE + '/api/rooms/lan', { cache: 'no-store' })).json(); } catch { /* نكمل بعنوان الصفحة */ }
  if (!isHost()) {
    dlg.querySelector('.room-body').innerHTML = `<p class="info-summary">${esc(t('room.intro'))}</p>
      <ul class="info-rules"><li>${esc(t('room.introHost'))}</li><li>${esc(t('room.introPlayers'))}</li>${onLan() ? `<li>${esc(t('room.introWifi'))}</li>` : ''}</ul>
      <button type="button" class="btn filled big room-create"><span class="ms fill" aria-hidden="true">add</span>${esc(t('room.create'))}</button>`;
    dlg.querySelector('.room-create').onclick = async e => {
      e.currentTarget.disabled = true;
      try { await createRoom(); renderDialog(); } catch (err) { console.error(err); showSnack(t('room.error')); e.currentTarget.disabled = false; }
    };
    return;
  }
  renderDialog();
}

function renderDialog() {
  if (!dlg || dlg.classList.contains('hidden') || !isHost()) return;
  const body = dlg.querySelector('.room-body');
  const url = joinUrl();
  if (!body.querySelector('.room-share') || body.dataset.url !== url) {
    body.dataset.url = url;
    const ipChips = lan.ips.length > 1 && isLocalHost(location.hostname)
      ? `<div class="room-ips"><small>${esc(t('room.otherIp'))}</small>${lan.ips.map((ip, i) => `<button type="button" class="chip${i === ipIdx ? ' selected' : ''}" data-ip="${i}">${esc(ip)}</button>`).join('')}</div>` : '';
    body.innerHTML = `<div class="room-share">
        <div class="room-qr" aria-label="QR">${qrSvg(url)}</div>
        <div class="room-meta">
          <small>${esc(t('room.codeLabel'))}</small>
          <div class="room-code" dir="ltr">${esc(room.code)}</div>
          <small>${esc(t('room.linkLabel'))}</small>
          <div class="room-link" dir="ltr"></div>
          <div class="room-btns">
            <button type="button" class="btn tonal small room-copy"><span class="ms" aria-hidden="true">content_copy</span>${esc(t('room.copy'))}</button>
            ${navigator.share ? `<button type="button" class="btn tonal small room-share-btn"><span class="ms" aria-hidden="true">share</span>${esc(t('room.share'))}</button>` : ''}
          </div>
          ${ipChips}
        </div>
      </div>
      ${onLan() ? `<p class="hint room-wifi"><span class="ms" aria-hidden="true">wifi</span>${esc(t('room.wifiNote'))}</p>` : ''}
      <h3><span class="ms" aria-hidden="true">group</span><span class="room-count"></span></h3>
      <ul class="room-players"></ul>
      <div class="actions"><button type="button" class="btn outlined danger room-end"><span class="ms" aria-hidden="true">logout</span>${esc(t('room.end'))}</button></div>`;
    body.querySelector('.room-link').textContent = url;
    body.querySelector('.room-copy').onclick = async () => {
      try { await navigator.clipboard.writeText(url); showSnack(t('room.copied')); } catch { showSnack(url); }
    };
    body.querySelector('.room-share-btn')?.addEventListener('click', () => {
      navigator.share({ title: t('app.title'), text: t('room.shareText', { code: room.code }), url }).catch(() => {});
    });
    body.querySelectorAll('[data-ip]').forEach(b => b.onclick = () => { ipIdx = Number(b.dataset.ip); renderDialog(); });
    body.querySelector('.room-end').onclick = closeRoom;
  }
  const players = room.state?.players || [];
  body.querySelector('.room-count').textContent = t('room.players', { n: players.length });
  const ul = body.querySelector('.room-players');
  ul.innerHTML = players.length ? '' : `<li class="hint">${esc(t('room.noPlayers'))}</li>`;
  for (const p of players) {
    const li = document.createElement('li');
    li.innerHTML = `<span class="dot${p.online ? ' on' : ''}" aria-hidden="true"></span><span class="nm"></span><button type="button" class="icon-btn small" aria-label="${esc(t('room.kick'))}" title="${esc(t('room.kick'))}"><span class="ms" aria-hidden="true">person_remove</span></button>`;
    li.querySelector('.nm').textContent = p.name;
    li.querySelector('button').onclick = () => hostSend({ kick: p.id });
    ul.appendChild(li);
  }
}

// ---------- زر الغرفة في الشريط العلوي
function updateHostUi() {
  const btn = $('roomBtn');
  if (!btn) return;
  btn.classList.toggle('hidden', !room.available || room.role === 'player');
  btn.classList.toggle('live', isHost());
  const n = room.state?.players?.length || 0;
  const badge = btn.querySelector('.room-badge');
  badge.textContent = isHost() ? (n ? n : room.code) : '';
  badge.classList.toggle('hidden', !isHost());
  renderBuzzPanel();
  renderDialog();
  renderChat();
}

// ---------- لوحة الجرس عند المضيف
let lastBuzzCount = 0;
function renderBuzzPanel() {
  let panel = $('buzzPanel');
  const buzz = isHost() ? room.state?.buzz || [] : [];
  const view = document.body.dataset.view;
  const show = buzz.length > 0 && view && !NO_MIRROR.has(view);
  if (!panel) {
    if (!show) return;
    panel = document.createElement('aside');
    panel.id = 'buzzPanel';
    panel.className = 'buzz-panel';
    panel.setAttribute('aria-live', 'polite');
    document.body.appendChild(panel);
  }
  panel.classList.toggle('hidden', !show);
  if (buzz.length > lastBuzzCount && lastBuzzCount === 0 && show) beep();
  lastBuzzCount = buzz.length;
  if (!show) return;
  const names = new Map((room.state.players || []).map(p => [p.id, p.name]));
  const t0 = buzz[0].at;
  panel.innerHTML = `<div class="buzz-head"><span class="ms fill" aria-hidden="true">notifications_active</span>${esc(t('room.buzzTitle'))}</div>
    <ol>${buzz.map((b, i) => `<li class="${i ? '' : 'first'}"><span class="nm">${esc(names.get(b.pid) || '?')}</span>${i ? `<small dir="ltr">+${((b.at - t0) / 1000).toFixed(1)}s</small>` : ''}</li>`).join('')}</ol>
    <button type="button" class="btn tonal small"><span class="ms" aria-hidden="true">restart_alt</span>${esc(t('room.buzzReset'))}</button>`;
  panel.querySelector('button').onclick = () => hostSend({ clearBuzz: true });
}

let actx = null;
function beep() {
  try {
    actx ||= new (window.AudioContext || window.webkitAudioContext)();
    const o = actx.createOscillator(), g = actx.createGain();
    o.frequency.value = 880; o.type = 'triangle';
    g.gain.setValueAtTime(0.25, actx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, actx.currentTime + 0.35);
    o.connect(g).connect(actx.destination);
    o.start(); o.stop(actx.currentTime + 0.35);
  } catch { /* بدون صوت */ }
}

// ---------- نقل شاشة المضيف للجوالات
// نسخة من الشاشة الحالية بدون العناصر المخفية (مثل الإجابة قبل كشفها) وبدون الحقول والسكربتات.
const NO_MIRROR = new Set(['home', 'mafia', 'baloot']);
function snapshot() {
  const view = document.body.dataset.view || 'home';
  if (NO_MIRROR.has(view)) return { view, html: '' };
  const parts = [];
  // السؤال المفتوح أول شي عشان يطلع فوق في الجوال
  const modal = $('modal');
  if (modal && !modal.classList.contains('hidden')) parts.push(modal.querySelector('.modal-box'));
  const sec = $(view);
  if (sec) parts.push(sec);
  const wrap = document.createElement('div');
  for (const el of parts) {
    const c = el.cloneNode(true);
    c.querySelectorAll('.hidden, .host-only, script, .info-btn, .m-timer button, #mBack, #mReveal, .sheet-handle').forEach(x => x.remove());
    c.querySelectorAll('input, select, textarea').forEach(x => {
      const src = x.id ? el.querySelector('#' + CSS.escape(x.id)) : null;
      const s = document.createElement('div');
      s.className = 'mirror-field';
      s.textContent = (src && src.value) || x.value || x.placeholder || '';
      x.replaceWith(s);
    });
    c.querySelectorAll('*').forEach(x => {
      for (const a of [...x.attributes]) if (a.name.startsWith('on') || a.name === 'id' || a.name === 'contenteditable') x.removeAttribute(a.name);
      if (x.tagName === 'BUTTON') x.setAttribute('tabindex', '-1');
    });
    c.removeAttribute('id');
    c.classList.add(el.classList.contains('modal-box') ? 'mirror-modal' : 'mirror-view');
    c.dataset.view = view;
    wrap.appendChild(c);
  }
  return { view, html: wrap.innerHTML };
}

let mirrorTimer = null, lastMirror = '';
function scheduleMirror() {
  if (!isHost()) return;
  clearTimeout(mirrorTimer);
  mirrorTimer = setTimeout(sendMirrorNow, 350);
}
function sendMirrorNow() {
  if (!isHost()) return;
  const m = snapshot();
  const key = m.view + '|' + m.html;
  if (key === lastMirror) return;
  lastMirror = key;
  hostSend({ mirror: m });
}

function watchHostScreen() {
  const obs = new MutationObserver(scheduleMirror);
  obs.observe(document.querySelector('main'), { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class', 'fill', 'style'] });
  const modal = $('modal');
  if (modal) {
    obs.observe(modal, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class'] });
    // سؤال جديد = جرس جديد
    let wasOpen = !modal.classList.contains('hidden');
    new MutationObserver(() => {
      const open = !modal.classList.contains('hidden');
      if (open && !wasOpen && room.state?.buzz?.length) hostSend({ clearBuzz: true });
      wasOpen = open;
    }).observe(modal, { attributes: true, attributeFilter: ['class'] });
  }
  document.addEventListener('input', scheduleMirror, true);
  new MutationObserver(() => { scheduleMirror(); renderBuzzPanel(); renderChat(); }).observe(document.body, { attributes: true, attributeFilter: ['data-view'] });
}

// ================================================================ المحادثة (للمضيف واللاعبين)
let chatEl = null, chatOpen = false, chatSeen = 0, chatRendered = '';
const CH_TAG = { mafia: 'chat.chMafia', dead: 'chat.chDead' };

function buildChat() {
  chatEl = document.createElement('div');
  chatEl.className = 'chat-root hidden';
  chatEl.innerHTML = `<button type="button" class="chat-fab"><span class="ms fill" aria-hidden="true">chat</span><span class="chat-badge hidden"></span></button>
    <section class="chat-panel hidden" role="dialog" aria-label="">
      <header class="chat-head"><span class="ms fill" aria-hidden="true">forum</span><b></b><span class="topbar-spacer"></span>
        <button type="button" class="icon-btn small chat-x"><span class="ms" aria-hidden="true">close</span></button></header>
      <ol class="chat-list" aria-live="polite"></ol>
      <form class="chat-form"><input maxlength="300" autocomplete="off" dir="auto"><button type="submit" class="icon-btn chat-send"><span class="ms fill flip" aria-hidden="true">send</span></button></form>
    </section>`;
  document.body.appendChild(chatEl);
  const fab = chatEl.querySelector('.chat-fab');
  fab.setAttribute('aria-label', t('chat.title'));
  fab.title = t('chat.title');
  chatEl.querySelector('.chat-head b').textContent = t('chat.title');
  chatEl.querySelector('.chat-panel').setAttribute('aria-label', t('chat.title'));
  chatEl.querySelector('.chat-x').setAttribute('aria-label', t('room.close'));
  chatEl.querySelector('.chat-send').setAttribute('aria-label', t('chat.send'));
  fab.onclick = () => setChatOpen(!chatOpen);
  chatEl.querySelector('.chat-x').onclick = () => setChatOpen(false);
  const form = chatEl.querySelector('form');
  form.onsubmit = async e => {
    e.preventDefault();
    const inp = form.querySelector('input');
    const text = inp.value.trim();
    if (!text || !room.code) return;
    inp.value = '';
    try { await sendChat(text); } catch (er) { inp.value = text; showSnack(chatErrorText(er)); }
  };
}

function setChatOpen(v) {
  chatOpen = v;
  chatEl.querySelector('.chat-panel').classList.toggle('hidden', !v);
  chatEl.classList.toggle('open', v);
  renderChat();
  if (v) {
    const inp = chatEl.querySelector('input');
    if (!inp.disabled && matchMedia('(min-width: 701px)').matches) inp.focus();
  }
}

function renderChat() {
  const active = !!room.code && !!room.state && (isHost() || !!room.state.me);
  if (!chatEl) { if (!active) return; buildChat(); }
  const curView = isHost() ? document.body.dataset.view : room.state?.mirror?.view;
  // الشات العائم يطلع بس داخل لعبة: يختفي في الرئيسية، وفي البلوت له لوحته الخاصة
  const off = !curView || curView === 'home' || EMBED_CHAT.has(curView);
  if (off && chatOpen) setChatOpen(false);
  chatEl.classList.toggle('hidden', !active || off);
  chatEl.classList.toggle('is-player', room.role === 'player');
  if (!active) return;
  const s = room.state;
  const msgs = s.chat || [];
  const myId = isHost() ? 'host' : s.me.id;
  const lastId = msgs.length ? msgs[msgs.length - 1].id : 0;
  if (chatOpen) chatSeen = lastId;
  const unread = msgs.filter(m => m.id > chatSeen && m.from !== myId).length;
  const badge = chatEl.querySelector('.chat-badge');
  badge.textContent = unread > 9 ? '9+' : unread;
  badge.classList.toggle('hidden', !unread);

  // حالة الكتابة (مافيا: الليل صمت إلا للمافيا، واللي طلعوا يكتبون لبعض)
  const can = s.chatCan;
  const inp = chatEl.querySelector('input');
  inp.disabled = !can;
  inp.placeholder = !can ? t('chat.night') : can === 'mafia' ? t('chat.toMafia') : can === 'dead' ? t('chat.toDead') : t('chat.placeholder');
  chatEl.querySelector('.chat-send').disabled = !can;
  chatEl.querySelector('.chat-form').dataset.ch = can || 'none';

  const key = lastId + '|' + msgs.length + '|' + (chatOpen ? 1 : 0);
  if (!chatOpen || key === chatRendered) return;
  chatRendered = key;
  const list = chatEl.querySelector('.chat-list');
  const atBottom = list.scrollHeight - list.scrollTop - list.clientHeight < 40;
  list.innerHTML = msgs.length ? '' : `<li class="chat-empty hint">${esc(t('chat.empty'))}</li>`;
  for (const m of msgs) {
    const li = document.createElement('li');
    const mine = m.from === myId;
    li.className = 'chat-msg' + (mine ? ' mine' : '') + (m.from === 'host' ? ' host' : '') + (m.ch !== 'all' ? ' ch-' + m.ch : '');
    const head = document.createElement('div');
    head.className = 'chat-meta';
    head.textContent = (m.from === 'host' ? t('chat.host') : m.from === 'bot' ? '🤖 ' + m.name : m.name) + (CH_TAG[m.ch] ? ' · ' + t(CH_TAG[m.ch]) : '');
    const body = document.createElement('div');
    body.className = 'chat-text';
    body.dir = 'auto';
    body.textContent = m.text;
    if (!mine) li.appendChild(head); else if (CH_TAG[m.ch]) { head.textContent = t(CH_TAG[m.ch]); li.appendChild(head); }
    li.appendChild(body);
    list.appendChild(li);
  }
  if (atBottom || key.endsWith('|1')) list.scrollTop = list.scrollHeight;
}

export async function initRoomHost() {
  const btn = $('roomBtn');
  if (!(await checkRoomsAvailable())) { btn?.classList.add('hidden'); return; }
  btn.onclick = openDialog;
  btn.setAttribute('aria-label', t('room.title'));
  btn.title = t('room.title');
  onRoom(updateHostUi);
  watchHostScreen();
  await resumeHost();
  updateHostUi();
}
export const openRoomDialog = openDialog;
/** المضيف يسكّر الغرفة (الجوالات ترجع لشاشة الدخول) */
export const closeHostRoom = () => closeRoom();

// ================================================================ اللاعب (الجوال)
const playerViews = new Map();   // view → (container, state, api) لعرض خاص بلعبة (مثل مافيا)
export const setPlayerRenderer = (view, fn) => playerViews.set(view, fn);
// لوحة إضافية فوق شاشة المضيف المنقولة (مثل اختيار الفريق وخانة الجواب في حروف مع)
// fn(container, state, api) ترجع { buzzDisabled, buzzLabel } أو لا شي
const playerOverlays = new Map();
export const setPlayerOverlay = (view, fn) => playerOverlays.set(view, fn);

export const playerApi = {
  act: (kind, value) => api('POST', `/${room.code}/act`, { pid: creds.pid, ptoken: creds.ptoken, kind, value }).then(refresh),
  get me() { return room.state?.me || null; },
};

export function wantsPlayerMode() {
  const p = new URLSearchParams(location.search).get('room');
  return !!p || !!load('room:player', null)?.code;
}

export async function startPlayer() {
  document.body.classList.add('player-mode');
  document.body.dataset.view = 'player';
  document.querySelectorAll('.view').forEach(v => v.classList.toggle('hidden', v.id !== 'player'));
  $('backBtn')?.classList.add('hidden');
  room.role = 'player';
  const urlCode = (new URLSearchParams(location.search).get('room') || '').toUpperCase();
  const saved = load('room:player', null) || {};
  creds = { name: saved.name || '' };
  // نفس الغرفة المحفوظة: نرجع بنفس الهوية
  const code = urlCode || saved.code || '';
  if (code && saved.code === code && saved.pid) {
    creds = { pid: saved.pid, ptoken: saved.ptoken, name: saved.name };
    try {
      await api('POST', `/${code}/join`, { pid: saved.pid, ptoken: saved.ptoken });
      room.code = code;
      startPolling();
    } catch { creds = { name: saved.name }; }
  }
  if (!room.code) renderJoin(code);
  onRoom(renderPlayer);
  renderPlayer();
}

export function goJoin(code) {
  const url = new URL(location.href);
  url.search = code ? '?room=' + encodeURIComponent(code.toUpperCase()) : '?room=';
  save('room:player', { name: load('room:player', null)?.name || '' });
  location.href = url.toString();
}

function renderJoin(code, err) {
  const box = $('playerBox');
  box.innerHTML = `<div class="panel join-panel">
      <h2><span class="ms" aria-hidden="true">login</span>${esc(t('room.joinTitle'))}</h2>
      <form class="join-form">
        <label class="field"><input name="code" maxlength="4" autocomplete="off" autocapitalize="characters" dir="ltr" placeholder=" " required><span>${esc(t('room.codeLabel'))}</span></label>
        <label class="field"><input name="name" maxlength="20" autocomplete="nickname" placeholder=" " required><span>${esc(t('room.yourName'))}</span></label>
        <p class="hint join-err ${err ? '' : 'hidden'}"></p>
        <button class="btn filled big" type="submit"><span class="ms fill" aria-hidden="true">login</span>${esc(t('room.join'))}</button>
      </form>
      <button type="button" class="btn text join-host"><span class="ms" aria-hidden="true">tv</span>${esc(t('room.beHost'))}</button>
    </div>`;
  const f = box.querySelector('form');
  f.code.value = code || '';
  f.name.value = creds.name || '';
  if (err) box.querySelector('.join-err').textContent = err;
  (code ? f.name : f.code).focus();
  f.onsubmit = async e => {
    e.preventDefault();
    const c = f.code.value.trim().toUpperCase();
    const name = f.name.value.trim();
    if (!c || !name) return;
    f.querySelector('button').disabled = true;
    try {
      const r = await api('POST', `/${c}/join`, { name });
      creds = { pid: r.pid, ptoken: r.ptoken, name };
      save('room:player', { code: r.code, pid: r.pid, ptoken: r.ptoken, name });
      room.code = r.code;
      history.replaceState(null, '', location.pathname + '?room=' + r.code);
      startPolling();
      renderPlayer();
    } catch (er) {
      renderJoin(c, er.code === 'room_not_found' ? t('room.notFound') : er.code === 'room_full' ? t('room.full') : t('room.error'));
    }
  };
  box.querySelector('.join-host').onclick = leaveToHost;
}

async function leaveToHost() {
  if (room.code && creds.pid) { try { await api('POST', `/${room.code}/leave`, { pid: creds.pid, ptoken: creds.ptoken }); } catch { /* */ } }
  save('room:player', null);
  location.href = location.pathname;
}

let playerShell = false;
function renderPlayer() {
  if (room.role !== 'player') return;
  renderChat();
  if (!room.code && $('playerBox').querySelector('.join-panel')) return;
  const box = $('playerBox');
  if (!room.code) { playerShell = false; if (!box.querySelector('.join-panel')) renderJoin(''); return; }
  const s = room.state;
  if (!playerShell) {
    playerShell = true;
    box.innerHTML = `<div class="player-bar">
        <span class="ms fill" aria-hidden="true">person</span><b class="pl-name"></b>
        <span class="pl-code" dir="ltr"></span><span class="topbar-spacer"></span>
        <button type="button" class="btn text small pl-leave"><span class="ms" aria-hidden="true">logout</span>${esc(t('room.leave'))}</button>
      </div>
      <div class="player-offline hidden"><span class="ms" aria-hidden="true">wifi_off</span>${esc(t('room.offline'))}</div>
      <div class="player-game"></div>
      <div class="player-extra"></div>
      <div class="player-stage"><p class="hint pl-wait"></p><div class="mirror"></div></div>
      <div class="buzz-wrap"><button type="button" class="buzzer"><span class="ms fill" aria-hidden="true">notifications_active</span><span class="lbl"></span></button></div>`;
    box.querySelector('.pl-leave').onclick = () => { if (confirm(t('room.leaveConfirm'))) leaveToHost(); };
    box.querySelector('.buzzer').onclick = async e => {
      const b = e.currentTarget;
      b.classList.add('pressed');
      if (navigator.vibrate) navigator.vibrate(60);
      try { await api('POST', `/${room.code}/buzz`, { pid: creds.pid, ptoken: creds.ptoken }); refresh(); }
      catch (er) { if (er.status === 403) kicked(); }
    };
  }
  box.querySelector('.player-offline').classList.toggle('hidden', online);
  if (!s) return;
  if (!s.me) { kicked(); return; }
  box.querySelector('.pl-name').textContent = s.me.name;
  box.querySelector('.pl-code').textContent = s.code;

  const view = s.mirror?.view || 'home';
  const custom = playerViews.get(view);
  const gameBox = box.querySelector('.player-game');
  const stage = box.querySelector('.player-stage');
  const buzzWrap = box.querySelector('.buzz-wrap');
  gameBox.classList.toggle('hidden', !custom);
  stage.classList.toggle('hidden', !!custom);
  buzzWrap.classList.toggle('hidden', !!custom);
  if (custom) { custom(gameBox, s, playerApi); return; }

  const extra = box.querySelector('.player-extra');
  const overlay = playerOverlays.get(view);
  const ov = overlay ? overlay(extra, s, playerApi) || {} : {};
  if (!overlay && extra.innerHTML) extra.innerHTML = '';
  const wait = box.querySelector('.pl-wait');
  const mirror = box.querySelector('.mirror');
  const html = s.mirror?.html || '';
  wait.textContent = html ? '' : t('room.waitHost');
  wait.classList.toggle('hidden', !!html);
  if (mirror._html !== html) {
    mirror._html = html;
    // المحتوى جاي من شاشة المضيف (نفس التطبيق)، ويُعرض للقراءة فقط
    mirror.innerHTML = html;
    mirror.setAttribute('inert', '');
  }
  const pos = (s.buzz || []).findIndex(b => b.pid === s.me.id);
  const btn = box.querySelector('.buzzer');
  btn.classList.toggle('pressed', pos >= 0);
  btn.classList.toggle('first', pos === 0);
  btn.querySelector('.lbl').textContent = ov.buzzLabel || (pos < 0 ? t('room.buzz') : pos === 0 ? t('room.buzzFirst') : t('room.buzzPos', { n: pos + 1 }));
  btn.disabled = !!ov.buzzDisabled;
  btn.classList.toggle('off', !!ov.buzzDisabled);
}

function kicked() {
  clearInterval(pollTimer);
  save('room:player', { name: creds.name });
  room.code = null; room.state = null; playerShell = false;
  renderJoin('', t('room.kicked'));
}
