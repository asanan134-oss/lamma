const { Router } = require('express');
const { repository } = require('../repositories');
const { pickRandom, parseExclude } = require('../services/pick');
const { parseLang, localize } = require('../services/i18n');

const Q_FIELDS = ['question', 'answer'];

const router = Router();
const POINTS = [100, 200, 300, 400, 500];

// كل المسارات تقبل ?lang=ar|en|pt (الافتراضي ar)

// GET /api/sinjeem/categories?lang=en
router.get('/categories', async (req, res) => {
  const lang = parseLang(req.query.lang);
  res.json({ categories: (await repository.getCategories()).map(c => localize(c, lang, ['name'])) });
});

// GET /api/sinjeem/questions/random?category=football&points=300&exclude=id1,id2&lang=en
router.get('/questions/random', async (req, res) => {
  const { category } = req.query;
  const points = Number(req.query.points);
  if (!category || !POINTS.includes(points)) {
    return res.status(400).json({ error: 'category و points (100-500) مطلوبة' });
  }
  if (!(await repository.getCategory(category))) {
    return res.status(404).json({ error: 'الفقرة غير موجودة' });
  }
  const picked = pickRandom(await repository.getQuestions(category, points), parseExclude(req.query.exclude));
  if (!picked) return res.status(404).json({ error: 'ما فيه أسئلة لهذي الخانة' });
  res.json({ question: localize(picked.item, parseLang(req.query.lang), Q_FIELDS), poolSize: picked.poolSize, cycleReset: picked.cycleReset });
});

// GET /api/sinjeem/questions/:id
router.get('/questions/:id', async (req, res) => {
  const q = await repository.getQuestionById(req.params.id);
  if (!q) return res.status(404).json({ error: 'السؤال غير موجود' });
  res.json({ question: localize(q, parseLang(req.query.lang), Q_FIELDS) });
});

module.exports = router;
