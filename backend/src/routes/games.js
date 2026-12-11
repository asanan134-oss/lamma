const { Router } = require('express');
const { repository } = require('../repositories');
const { parseLang, localize } = require('../services/i18n');

// الحقول اللي تترجم في شرح كل لعبة
const G_FIELDS = ['name', 'summary', 'players', 'goal', 'rules', 'tip'];

const router = Router();

// GET /api/games?lang=en  → شرح كل الألعاب
router.get('/', async (req, res) => {
  const lang = parseLang(req.query.lang);
  res.json({ games: (await repository.getGames()).map(g => localize(g, lang, G_FIELDS)) });
});

// GET /api/games/:id?lang=en  → شرح لعبة وحدة
router.get('/:id', async (req, res) => {
  const g = await repository.getGame(req.params.id);
  if (!g) return res.status(404).json({ error: 'اللعبة غير موجودة' });
  res.json({ game: localize(g, parseLang(req.query.lang), G_FIELDS) });
});

module.exports = router;
