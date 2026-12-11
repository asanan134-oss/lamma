const { Router } = require('express');
const { repository } = require('../repositories');
const { pickMixed, parseExclude } = require('../services/pick');
const { parseLang, localize } = require('../services/i18n');

// «حروف مع» لعبة حروف عربية: الحروف والإجابات تبقى عربية دائمًا.
// نص التلميح يقبل ترجمة (i18n) بنفس شكل سين جيم، وإذا ما فيه يرجع للعربي.
const H_FIELDS = ['hint'];

const router = Router();

// GET /api/huroof/letters
router.get('/letters', async (req, res) => {
  res.json({ letters: await repository.getLetters() });
});

// GET /api/huroof/hints/random?letter=ب&exclude=id1,id2&avoidLevel=easy
// كل تلميح له level: easy | medium | hard. avoidLevel = مستوى آخر تلميح طلع في اللعبة
router.get('/hints/random', async (req, res) => {
  const { letter } = req.query;
  if (!letter) return res.status(400).json({ error: 'letter مطلوب' });
  const avoid = ['easy', 'medium', 'hard'].includes(req.query.avoidLevel) ? req.query.avoidLevel : null;
  const picked = pickMixed(await repository.getHints(letter), parseExclude(req.query.exclude), avoid);
  if (!picked) return res.status(404).json({ error: 'ما فيه تلميحات لهذا الحرف' });
  res.json({ hint: localize(picked.item, parseLang(req.query.lang), H_FIELDS), poolSize: picked.poolSize, cycleReset: picked.cycleReset });
});

// GET /api/huroof/hints/:id
router.get('/hints/:id', async (req, res) => {
  const h = await repository.getHintById(req.params.id);
  if (!h) return res.status(404).json({ error: 'التلميح غير موجود' });
  res.json({ hint: localize(h, parseLang(req.query.lang), H_FIELDS) });
});

module.exports = router;
