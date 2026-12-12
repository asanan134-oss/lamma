// POST /api/stats/hit  { type: 'visit'|'game', game?, vid } ← من الواجهة (بدون بيانات شخصية)
// GET  /api/stats      (الهيدر x-admin-key = ADMIN_KEY) ← صفحة المالك /admin
const { Router } = require('express');
const stats = require('../services/stats');
const rooms = require('./rooms');

const router = Router();

router.post('/hit', (req, res) => {
  const b = req.body || {};
  stats.hit({ type: b.type, game: b.game, vid: b.vid });
  res.status(204).end();
});

// حماية بسيطة من تجربة كلمات سر كثيرة
let fails = [];
const LOCK_WINDOW = 10 * 60 * 1000, MAX_FAILS = 20;

// على كمبيوترك (localhost) بدون ADMIN_KEY: تفتح بدون مفتاح. أونلاين (فيه x-forwarded-for) لازم المفتاح.
const isLocal = req => !req.get('x-forwarded-for') && ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress);

router.get('/', (req, res) => {
  const open = !process.env.ADMIN_KEY && isLocal(req);
  if (!process.env.ADMIN_KEY && !open) return res.status(503).json({ error: 'no_admin_key' });
  const now = Date.now();
  fails = fails.filter(t => now - t < LOCK_WINDOW);
  if (fails.length >= MAX_FAILS) return res.status(429).json({ error: 'too_many_attempts' });
  if (!open && !stats.keyOk(req.get('x-admin-key'))) {
    fails.push(now);
    return res.status(401).json({ error: 'bad_key' });
  }
  res.set('Cache-Control', 'no-store');
  res.json(stats.summary(rooms.live()));
});

module.exports = router;
