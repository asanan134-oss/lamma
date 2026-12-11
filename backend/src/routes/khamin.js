const { Router } = require('express');
const { repository } = require('../repositories');
const { pickRandom, parseExclude } = require('../services/pick');
const { parseLang, localize } = require('../services/i18n');

// «خمّن الكلمة»: الترجمة تكون للكلمة والتلميحات مع بعض
const W_FIELDS = ['word', 'hints'];

const router = Router();

const LEVELS = ['easy', 'medium', 'hard'];

// GET /api/khamin/words/random?exclude=id1,id2&level=easy|medium|hard&lang=en
// level اختياري. لو ما فيه كلمات بهذا المستوى يختار من الكل.
router.get('/words/random', async (req, res) => {
  const all = await repository.getWords();
  const level = LEVELS.includes(req.query.level) ? req.query.level : null;
  const pool = level ? all.filter(w => w.level === level) : all;
  const picked = pickRandom(pool.length ? pool : all, parseExclude(req.query.exclude));
  if (!picked) return res.status(404).json({ error: 'ما فيه كلمات' });
  res.json({ word: localize(picked.item, parseLang(req.query.lang), W_FIELDS), poolSize: picked.poolSize, cycleReset: picked.cycleReset });
});

// GET /api/khamin/words/:id
router.get('/words/:id', async (req, res) => {
  const w = await repository.getWordById(req.params.id);
  if (!w) return res.status(404).json({ error: 'الكلمة غير موجودة' });
  res.json({ word: localize(w, parseLang(req.query.lang), W_FIELDS) });
});

module.exports = router;
