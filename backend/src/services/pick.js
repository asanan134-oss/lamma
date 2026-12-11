// يختار عنصرًا عشوائيًا لم يظهر من قبل. لو كل العناصر ظهرت، تبدأ دورة جديدة.
function pickRandom(pool, excludeIds = []) {
  if (!pool.length) return null;
  const exclude = new Set(excludeIds);
  const fresh = pool.filter(x => !exclude.has(x.id));
  const cycleReset = fresh.length === 0;
  const from = cycleReset ? pool : fresh;
  return { item: from[Math.floor(Math.random() * from.length)], poolSize: pool.length, cycleReset };
}

// أوزان المستويات: السهل والمتوسط يطلعون أكثر بكثير من الصعب
const LEVEL_WEIGHTS = { easy: 5, medium: 4, hard: 1 };
function weightedLevel(levels) {
  const w = l => LEVEL_WEIGHTS[l] ?? 1;
  let r = Math.random() * levels.reduce((s, l) => s + w(l), 0);
  for (const l of levels) { r -= w(l); if (r < 0) return l; }
  return levels[levels.length - 1];
}

// مثل pickRandom، بس يتجنب مستوى الصعوبة اللي طلع آخر مرة (avoidLevel)
// ويختار المستوى عشوائيًا من الباقي ثم عنصرًا عشوائيًا داخله، فالصعوبة تتنوع ولا يتكرر نفس المستوى مرتين ورا بعض
function pickMixed(pool, excludeIds = [], avoidLevel = null) {
  if (!pool.length) return null;
  const exclude = new Set(excludeIds);
  const fresh = pool.filter(x => !exclude.has(x.id));
  const other = list => (avoidLevel ? list.filter(x => x.level !== avoidLevel) : list);
  let from = other(fresh), cycleReset = false;
  if (!from.length) { from = other(pool); cycleReset = true; }   // ما بقى جديد بمستوى مختلف: دورة جديدة
  if (!from.length) { from = fresh.length ? fresh : pool; cycleReset = !fresh.length; }  // الحرف كله بمستوى واحد
  const levels = [...new Set(from.map(x => x.level))];
  const level = weightedLevel(levels);
  const inLevel = from.filter(x => x.level === level);
  return { item: inLevel[Math.floor(Math.random() * inLevel.length)], poolSize: pool.length, cycleReset };
}

const parseExclude = v => (v ? String(v).split(',').map(s => s.trim()).filter(Boolean) : []);

module.exports = { pickRandom, pickMixed, parseExclude };
