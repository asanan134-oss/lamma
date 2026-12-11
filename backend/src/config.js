const path = require('path');

module.exports = {
  port: Number(process.env.PORT) || 8080,
  // مصدر البيانات: "json" حاليًا، ولاحقًا "db"
  dataSource: process.env.DATA_SOURCE || 'json',
  dataDir: process.env.DATA_DIR || path.join(__dirname, '..', 'data'),
  // مجلد الواجهة: الـ backend يقدمها بنفسه عشان يكفي أمر واحد للتشغيل
  frontendDir: process.env.FRONTEND_DIR || path.join(__dirname, '..', '..', 'frontend'),
  // لو شغلتوا الواجهة من سيرفر ثاني، حطوا عنوانه هنا (مثلًا http://localhost:5173)
  corsOrigin: process.env.CORS_ORIGIN || '*',
};
