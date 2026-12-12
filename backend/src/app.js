const express = require('express');
const cors = require('cors');
const fs = require('fs');
const config = require('./config');

const app = express();
app.use(cors({ origin: config.corsOrigin }));
app.use(express.json({ limit: '512kb' }));

app.get('/api/health', (req, res) => res.json({ ok: true, dataSource: config.dataSource }));
app.use('/api/sinjeem', require('./routes/sinjeem'));
app.use('/api/huroof', require('./routes/huroof'));
app.use('/api/khamin', require('./routes/khamin'));
app.use('/api/games', require('./routes/games'));
app.use('/api/rooms', require('./routes/rooms'));
app.use('/api/stats', require('./routes/stats'));
// صفحة المالك (مو مربوطة بأي قائمة)
app.get('/admin', (req, res) => res.sendFile(require('path').join(config.frontendDir, 'admin.html')));
// رابط الغرفة القصير: /r/ABCD → الصفحة مع ?room=ABCD
app.get('/r/:code', (req, res) => res.redirect(302, '/?room=' + encodeURIComponent(String(req.params.code).toUpperCase().slice(0, 8))));
app.use('/api', (req, res) => res.status(404).json({ error: 'المسار غير موجود' }));

// تقديم الواجهة (frontend) من نفس السيرفر
if (fs.existsSync(config.frontendDir)) {
  app.use(express.static(config.frontendDir, { setHeaders: res => res.set('Cache-Control', 'no-cache') }));
}

// معالجة الأخطاء
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: 'خطأ في السيرفر' });
});

module.exports = app;
