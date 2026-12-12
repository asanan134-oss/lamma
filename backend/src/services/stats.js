// إحصائيات المالك: كم واحد دخل، وأي الألعاب أكثر طلبًا.
// بدون بيانات شخصية: لا أسماء ولا IP، فقط عدّادات بالأيام ورقم زائر عشوائي مجهول يولّده المتصفح.
//
// التخزين:
// - لو موجود UPSTASH_REDIS_REST_URL و UPSTASH_REDIS_REST_TOKEN → يحفظ في Upstash Redis (مجاني ودائم).
// - غير كذا → ملف محلي (STATS_FILE). على Render المجاني الملف ينمسح لما ينام السيرفر أو مع كل نشر.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const KEEP_DAYS = 120;            // نحتفظ بتفاصيل آخر 120 يوم
const KEEP_VISITOR_DAYS = 35;     // قائمة الزوار المجهولين لكل يوم (لعد الفريدين) نحتفظ فيها 35 يوم بس
const MAX_PER_VISITOR_DAY = 300;  // حد أعلى لأحداث الزائر الواحد في اليوم (عشان ما أحد يضخّم الأرقام)
const MAX_VISITORS_DAY = 20000;
const SAVE_EVERY_MS = 30 * 1000;
const TZ_OFFSET_MIN = 180;        // اليوم يبدأ بتوقيت السعودية (UTC+3)
const REDIS_KEY = 'lamma:stats:v1';

const file = process.env.STATS_FILE || path.join(__dirname, '..', '..', 'stats-data', 'stats.json');
const redisUrl = (process.env.UPSTASH_REDIS_REST_URL || '').replace(/\/+$/, '');
const redisToken = process.env.UPSTASH_REDIS_REST_TOKEN || '';
const storage = redisUrl && redisToken ? 'upstash' : 'file';

let games = [];
try { games = require('../../data/games.json').games.map(g => g.id); } catch { /* ignore */ }

const empty = () => ({ v: 1, since: new Date().toISOString(), totals: { visits: 0, games: {}, rooms: 0, joins: 0 }, days: {} });
let S = empty();
let dirty = false;
let lastSaveError = null;

const dayKey = (t = Date.now()) => new Date(t + TZ_OFFSET_MIN * 60000).toISOString().slice(0, 10);
function day(k = dayKey()) {
  return S.days[k] || (S.days[k] = { visits: 0, games: {}, rooms: 0, joins: 0, v: {} });
}

// ---------- التخزين
async function redis(cmd) {
  const r = await fetch(redisUrl, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + redisToken, 'Content-Type': 'application/json' },
    body: JSON.stringify(cmd),
    signal: AbortSignal.timeout(8000),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error('upstash: ' + (j.error || r.status));
  return j.result;
}

async function readStore() {
  if (storage === 'upstash') {
    const raw = await redis(['GET', REDIS_KEY]);
    return raw ? JSON.parse(raw) : null;
  }
  if (!fs.existsSync(file)) return null;
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

async function writeStore(json) {
  if (storage === 'upstash') return redis(['SET', REDIS_KEY, json]);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file + '.tmp', json);
  fs.renameSync(file + '.tmp', file);
}

function prune() {
  const keys = Object.keys(S.days).sort();
  const cut = dayKey(Date.now() - KEEP_DAYS * 864e5);
  const cutV = dayKey(Date.now() - KEEP_VISITOR_DAYS * 864e5);
  for (const k of keys) {
    if (k < cut) delete S.days[k];
    else if (k < cutV && S.days[k].v) {
      S.days[k].uv = Object.keys(S.days[k].v).length;   // نحتفظ بالعدد بس
      delete S.days[k].v;
    }
  }
}

async function save() {
  if (!dirty) return;
  dirty = false;
  try {
    prune();
    await writeStore(JSON.stringify(S));
    lastSaveError = null;
  } catch (e) {
    dirty = true;
    lastSaveError = String(e.message || e);
    console.error('stats save failed:', lastSaveError);
  }
}

async function init() {
  try {
    const old = await readStore();
    if (old && old.v === 1) {
      // أحداث وصلت قبل التحميل (نادر) تنضاف فوق المحفوظ
      const early = S;
      S = old;
      merge(early);
    }
    console.log(`Stats: storage=${storage}` + (storage === 'file' ? ` (${file})` : ''));
  } catch (e) {
    lastSaveError = 'load: ' + (e.message || e);
    console.error('stats load failed:', e.message || e);
  }
  setInterval(save, SAVE_EVERY_MS).unref();
  const bye = () => save().finally(() => process.exit(0));
  process.once('SIGTERM', bye);
  process.once('SIGINT', bye);
}

function merge(x) {
  const add = (a, b) => { for (const [k, n] of Object.entries(b || {})) a[k] = (a[k] || 0) + n; };
  S.totals.visits += x.totals.visits; S.totals.rooms += x.totals.rooms; S.totals.joins += x.totals.joins;
  add(S.totals.games, x.totals.games);
  for (const [k, d] of Object.entries(x.days)) {
    const t = day(k);
    t.visits += d.visits; t.rooms += d.rooms; t.joins += d.joins;
    add(t.games, d.games);
    add(t.v || (t.v = {}), d.v);
  }
  if (x.totals.visits || x.totals.rooms || x.totals.joins) dirty = true;
}

// ---------- التسجيل
const validVid = v => typeof v === 'string' && /^[a-z0-9]{8,32}$/i.test(v);

// type: visit | game ، vid: رقم زائر مجهول من المتصفح
function hit({ type, game, vid }) {
  if (!validVid(vid)) return false;
  const d = day();
  if (!d.v) d.v = {};
  const n = d.v[vid] || 0;
  if (n >= MAX_PER_VISITOR_DAY) return false;
  if (!n && Object.keys(d.v).length >= MAX_VISITORS_DAY) return false;
  if (type === 'visit') {
    d.visits++; S.totals.visits++;
  } else if (type === 'game') {
    if (!games.includes(game)) return false;
    d.games[game] = (d.games[game] || 0) + 1;
    S.totals.games[game] = (S.totals.games[game] || 0) + 1;
  } else return false;
  d.v[vid] = n + 1;
  dirty = true;
  return true;
}

// أحداث من السيرفر نفسه (الغرف)
function count(kind) {
  if (kind !== 'rooms' && kind !== 'joins') return;
  day()[kind]++; S.totals[kind]++;
  dirty = true;
}

// ---------- الملخص لصفحة المالك
function summary(live) {
  const today = dayKey();
  const last = n => Array.from({ length: n }, (_, i) => dayKey(Date.now() - i * 864e5));
  const uniq = keys => {
    const set = new Set();
    let extra = 0;
    for (const k of keys) {
      const d = S.days[k];
      if (!d) continue;
      if (d.v) Object.keys(d.v).forEach(v => set.add(v));
      else extra += d.uv || 0;   // أيام قديمة: عدد بدون قائمة (تقريبي)
    }
    return set.size + extra;
  };
  const sumGames = keys => {
    const out = {};
    for (const k of keys) for (const [g, n] of Object.entries(S.days[k]?.games || {})) out[g] = (out[g] || 0) + n;
    return out;
  };
  const sum = (keys, f) => keys.reduce((a, k) => a + (S.days[k]?.[f] || 0), 0);
  const d7 = last(7), d30 = last(30);
  return {
    now: new Date().toISOString(),
    today,
    since: S.since,
    storage,
    persistent: storage === 'upstash',
    saveError: lastSaveError,
    visitors: { today: uniq([today]), week: uniq(d7), month: uniq(d30) },
    visits: { today: S.days[today]?.visits || 0, week: sum(d7, 'visits'), month: sum(d30, 'visits'), total: S.totals.visits },
    rooms: { today: S.days[today]?.rooms || 0, week: sum(d7, 'rooms'), month: sum(d30, 'rooms'), total: S.totals.rooms },
    joins: { today: S.days[today]?.joins || 0, week: sum(d7, 'joins'), month: sum(d30, 'joins'), total: S.totals.joins },
    games: { ids: games, today: sumGames([today]), week: sumGames(d7), month: sumGames(d30), total: S.totals.games },
    daily: last(30).reverse().map(k => {
      const d = S.days[k] || {};
      return { day: k, visitors: d.v ? Object.keys(d.v).length : (d.uv || 0), visits: d.visits || 0, rooms: d.rooms || 0, opens: Object.values(d.games || {}).reduce((a, b) => a + b, 0) };
    }),
    live,
  };
}

// يتأكد من المفتاح السري بمقارنة آمنة
function keyOk(given) {
  const key = process.env.ADMIN_KEY || '';
  if (!key || typeof given !== 'string') return false;
  const a = crypto.createHash('sha256').update(given).digest();
  const b = crypto.createHash('sha256').update(key).digest();
  return crypto.timingSafeEqual(a, b);
}

module.exports = { init, hit, count, summary, keyOk, save, _reset: () => { S = empty(); } };
