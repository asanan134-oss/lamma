// غرف اللعب عن بعد على شبكة البيت.
// المضيف (الكمبيوتر) ينشئ غرفة بكود من 4 أحرف، والجوالات تدخل بالكود أو بمسح QR.
// كل شي في الذاكرة: لو انطفى السيرفر تنتهي الغرف. التزامن بالـ polling كل ثانية تقريبًا.
const { Router } = require('express');
const crypto = require('crypto');
const os = require('os');
const stats = require('../services/stats');

const router = Router();
const rooms = new Map();

// حروف واضحة بدون O/0 و I/1 عشان ما تتلخبط وقت الكتابة
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const MAX_PLAYERS = 20;
const IDLE_MS = 6 * 60 * 60 * 1000;     // الغرفة تنحذف بعد 6 ساعات بدون نشاط
const MAX_MIRROR = 200 * 1024;           // حجم صورة شاشة المضيف (HTML) بالحد الأقصى

const token = () => crypto.randomBytes(16).toString('hex');
const clean = (s, n) => String(s ?? '').replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, n);

function newCode() {
  for (let tries = 0; tries < 1000; tries++) {
    let c = '';
    for (let i = 0; i < 4; i++) c += ALPHABET[crypto.randomInt(ALPHABET.length)];
    if (!rooms.has(c)) return c;
  }
  throw new Error('no free room code');
}

function touch(room) {
  room.version++;
  room.at = Date.now();
}

setInterval(() => {
  const now = Date.now();
  for (const [code, r] of rooms) if (now - r.at > IDLE_MS) rooms.delete(code);
}, 10 * 60 * 1000).unref();

const getRoom = (req, res) => {
  const room = rooms.get(String(req.params.code || '').toUpperCase());
  if (!room) res.status(404).json({ error: 'room_not_found' });
  return room;
};
const isHost = (room, req) => room && (req.body?.hostToken || req.query.hostToken) === room.hostToken;
function playerOf(room, req) {
  const pid = req.body?.pid || req.query.pid;
  const ptoken = req.body?.ptoken || req.query.ptoken;
  const p = room.players.find(x => x.id === pid);
  return p && p.token === ptoken ? p : null;
}

// عناوين الكمبيوتر على الشبكة المحلية، عشان رابط الـ QR يشتغل من الجوال (مو localhost)
router.get('/lan', (req, res) => {
  const ips = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const a of list || []) {
      if ((a.family === 'IPv4' || a.family === 4) && !a.internal && !a.address.startsWith('169.254.')) ips.push(a.address);
    }
  }
  // عناوين البيت المعتادة أول (192.168.x ثم 10.x ثم 172.x)
  const rank = ip => (ip.startsWith('192.168.') ? 0 : ip.startsWith('10.') ? 1 : 2);
  ips.sort((a, b) => rank(a) - rank(b));
  res.json({ ips, port: Number(req.socket.localPort) });
});

// POST /api/rooms → المضيف ينشئ غرفة
router.post('/', (req, res) => {
  const code = newCode();
  const room = {
    code, hostToken: token(), version: 1, at: Date.now(),
    players: [],         // [{ id, name, token, joinedAt, seenAt }]
    buzz: [],            // [{ pid, at }] بالترتيب
    buzzOpen: true,
    mirror: null,        // { view, html }
    pub: null,           // حالة عامة تحددها اللعبة (مثل مافيا)
    priv: {},            // pid → حالة سرية لكل لاعب
    actions: {},         // pid → آخر اختيار أرسله اللاعب { kind, value, at }
    chat: [],            // [{ id, from, name, text, at, ch }] — ch: all | mafia | dead
    chatSeq: 0,
    reacts: [],          // [{ id, from, name, emoji, at }] — ردود إيموجي سريعة (آخر 30)
    reactSeq: 0,
  };
  rooms.set(code, room);
  stats.count('rooms');
  res.json({ code, hostToken: room.hostToken });
});

// ---------- المحادثة
const MAX_CHAT = 200;
const MAX_TEXT = 300;

// قناة الرسالة تتحدد في السيرفر حسب حالة مافيا (لو شغّالة)، عشان ما أحد يقدر يكتب في قناة مو له
function chatChannel(room, pid) {
  const pub = room.pub;
  if (!pid) return 'all';   // المضيف
  if (!pub || pub.game !== 'mafia' || !Array.isArray(pub.players) || pub.phase === 'setup' || pub.phase === 'over') return 'all';
  const p = pub.players.find(x => x.id === pid);
  if (!p) return 'all';      // دخل بعد بداية اللعبة: يتفرج ويكتب للكل
  if (!p.alive) return 'dead';
  if (pub.phase === 'night') return room.priv[pid]?.role === 'mafia' ? 'mafia' : null;   // الليل: صمت إلا المافيا
  return 'all';
}

// وش يشوف كل واحد من المحادثة
function visibleChannels(room, pid, host) {
  const pub = room.pub;
  const mafiaOn = pub && pub.game === 'mafia' && Array.isArray(pub.players) && pub.phase !== 'setup';
  if (!mafiaOn) return ['all'];
  if (pub.phase === 'over') return ['all', 'mafia', 'dead'];   // نهاية اللعبة: تنكشف كل المحادثات
  if (host) return ['all'];                                     // شاشة المضيف قدام الكل
  const set = ['all'];
  if (room.priv[pid]?.role === 'mafia') set.push('mafia');
  const p = pub.players.find(x => x.id === pid);
  if (p && !p.alive) set.push('dead');
  return set;
}

// GET /api/rooms/:code?since=&pid=&ptoken=&hostToken=
router.get('/:code', (req, res) => {
  const room = getRoom(req, res);
  if (!room) return;
  const host = isHost(room, req);
  const me = playerOf(room, req);
  if (me) me.seenAt = Date.now();
  const since = Number(req.query.since) || 0;
  if (since && since === room.version) return res.json({ unchanged: true, version: room.version });
  const now = Date.now();
  const out = {
    code: room.code,
    version: room.version,
    players: room.players.map(p => ({ id: p.id, name: p.name, online: now - p.seenAt < 8000 })),
    buzz: room.buzz,
    buzzOpen: room.buzzOpen,
    mirror: room.mirror,
    pub: room.pub,
  };
  const vis = visibleChannels(room, me?.id, host);
  out.chat = room.chat.filter(m => vis.includes(m.ch)).slice(-100);
  out.reacts = room.reacts.filter(r => now - r.at < 15000);
  out.chatCan = host ? true : me ? chatChannel(room, me.id) : null;
  if (me) out.me = { id: me.id, name: me.name, priv: room.priv[me.id] || null, action: room.actions[me.id] || null };
  if (host) out.actions = room.actions;
  res.json(out);
});

// POST /api/rooms/:code/join { name, pid?, ptoken? } → يرجع هوية اللاعب (ويرجع نفس اللاعب لو أعاد الدخول)
router.post('/:code/join', (req, res) => {
  const room = getRoom(req, res);
  if (!room) return;
  const back = playerOf(room, req);
  const name = clean(req.body?.name, 20);
  if (back) {
    if (name && name !== back.name) { back.name = name; touch(room); }
    back.seenAt = Date.now();
    return res.json({ pid: back.id, ptoken: back.token, code: room.code });
  }
  if (!name) return res.status(400).json({ error: 'name_required' });
  if (room.players.length >= MAX_PLAYERS) return res.status(409).json({ error: 'room_full' });
  const p = { id: crypto.randomBytes(5).toString('hex'), name, token: token(), joinedAt: Date.now(), seenAt: Date.now() };
  room.players.push(p);
  stats.count('joins');
  touch(room);
  res.json({ pid: p.id, ptoken: p.token, code: room.code });
});

// POST /api/rooms/:code/leave { pid, ptoken }
router.post('/:code/leave', (req, res) => {
  const room = getRoom(req, res);
  if (!room) return;
  const p = playerOf(room, req);
  if (p) {
    room.players = room.players.filter(x => x !== p);
    room.buzz = room.buzz.filter(b => b.pid !== p.id);
    delete room.actions[p.id];
    touch(room);
  }
  res.json({ ok: true });
});

// POST /api/rooms/:code/buzz { pid, ptoken } → الجرس: يتسجل الترتيب مرة وحدة لكل لاعب
router.post('/:code/buzz', (req, res) => {
  const room = getRoom(req, res);
  if (!room) return;
  const p = playerOf(room, req);
  if (!p) return res.status(403).json({ error: 'not_in_room' });
  if (room.buzzOpen && !room.buzz.some(b => b.pid === p.id)) {
    room.buzz.push({ pid: p.id, at: Date.now() });
    touch(room);
  }
  res.json({ ok: true, position: room.buzz.findIndex(b => b.pid === p.id) + 1 });
});

// POST /api/rooms/:code/act { pid, ptoken, kind, value } → اختيار لاعب (تصويت، هدف الليل...)
router.post('/:code/act', (req, res) => {
  const room = getRoom(req, res);
  if (!room) return;
  const p = playerOf(room, req);
  if (!p) return res.status(403).json({ error: 'not_in_room' });
  room.actions[p.id] = { kind: clean(req.body?.kind, 24), value: clean(req.body?.value, 80), at: Date.now() };
  touch(room);
  res.json({ ok: true });
});

// POST /api/rooms/:code/chat { text, pid+ptoken | hostToken }
router.post('/:code/chat', (req, res) => {
  const room = getRoom(req, res);
  if (!room) return;
  const host = isHost(room, req);
  const p = host ? null : playerOf(room, req);
  if (!host && !p) return res.status(403).json({ error: 'not_in_room' });
  const text = String(req.body?.text ?? '').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim().slice(0, MAX_TEXT);
  if (!text) return res.status(400).json({ error: 'empty' });
  const now = Date.now();
  // المضيف يقدر يكتب باسم بوت (تعليقات بوتات البلوت)
  const bot = host ? clean(req.body?.as, 20) : '';
  const who = host ? (bot ? {} : room) : p;
  if (who.lastChatAt && now - who.lastChatAt < 400) return res.status(429).json({ error: 'too_fast' });
  const ch = chatChannel(room, p?.id);
  if (!ch) return res.status(403).json({ error: 'chat_closed' });
  who.lastChatAt = now;
  room.chat.push({ id: ++room.chatSeq, from: bot ? 'bot' : host ? 'host' : p.id, name: bot || (host ? '' : p.name), text, at: now, ch });
  if (room.chat.length > MAX_CHAT) room.chat.splice(0, room.chat.length - MAX_CHAT);
  touch(room);
  res.json({ ok: true, ch });
});

// POST /api/rooms/:code/react { emoji, pid+ptoken | hostToken } → إيموجي يطير عند الكل
const EMOJIS = new Set(['👏', '😂', '🔥', '😡', '🤔']);
router.post('/:code/react', (req, res) => {
  const room = getRoom(req, res);
  if (!room) return;
  const host = isHost(room, req);
  const p = host ? null : playerOf(room, req);
  if (!host && !p) return res.status(403).json({ error: 'not_in_room' });
  const emoji = String(req.body?.emoji || '');
  if (!EMOJIS.has(emoji)) return res.status(400).json({ error: 'bad_emoji' });
  const who = host ? room : p;
  const now = Date.now();
  if (who.lastReactAt && now - who.lastReactAt < 300) return res.status(429).json({ error: 'too_fast' });
  who.lastReactAt = now;
  room.reacts.push({ id: ++room.reactSeq, from: host ? 'host' : p.id, name: host ? '' : p.name, emoji, at: now });
  if (room.reacts.length > 30) room.reacts.splice(0, room.reacts.length - 30);
  touch(room);
  res.json({ ok: true });
});

// POST /api/rooms/:code/host { hostToken, mirror?, pub?, priv?, clearBuzz?, buzzOpen?, clearActions?, kick? }
router.post('/:code/host', (req, res) => {
  const room = getRoom(req, res);
  if (!room) return;
  if (!isHost(room, req)) return res.status(403).json({ error: 'not_host' });
  const b = req.body || {};
  if ('mirror' in b) {
    const m = b.mirror;
    if (m && JSON.stringify(m).length > MAX_MIRROR) return res.status(413).json({ error: 'mirror_too_big' });
    room.mirror = m ? { view: clean(m.view, 24), html: String(m.html || '') } : null;
  }
  if ('pub' in b) room.pub = b.pub ?? null;
  if (b.priv && typeof b.priv === 'object') room.priv = b.priv;
  if (b.clearBuzz) room.buzz = [];
  if (typeof b.buzzOpen === 'boolean') room.buzzOpen = b.buzzOpen;
  if (b.clearActions) room.actions = {};
  if (b.kick) {
    room.players = room.players.filter(p => p.id !== b.kick);
    room.buzz = room.buzz.filter(x => x.pid !== b.kick);
    delete room.actions[b.kick];
  }
  touch(room);
  res.json({ ok: true, version: room.version });
});

// DELETE /api/rooms/:code { hostToken } → المضيف يقفل الغرفة
router.delete('/:code', (req, res) => {
  const room = getRoom(req, res);
  if (!room) return;
  if (!isHost(room, req)) return res.status(403).json({ error: 'not_host' });
  rooms.delete(room.code);
  res.json({ ok: true });
});

// للوحة المالك: الغرف المفتوحة الآن واللاعبين فيها (بدون أسماء)
const ACTIVE_MS = 30 * 1000;
router.live = () => {
  const now = Date.now();
  const byGame = {};
  let players = 0, activeRooms = 0;
  for (const r of rooms.values()) {
    const on = r.players.filter(p => now - p.seenAt < ACTIVE_MS).length;
    players += on;
    if (now - r.at < 5 * 60 * 1000) activeRooms++;
    const g = (r.pub && r.pub.game) || (r.mirror && r.mirror.view) || 'lobby';
    byGame[g] = (byGame[g] || 0) + 1;
  }
  return { rooms: rooms.size, activeRooms, players, byGame };
};

module.exports = router;
