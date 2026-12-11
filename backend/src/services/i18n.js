// لغات المحتوى. العربي هو الأصل، وأي ترجمة ناقصة ترجع للعربي.
// شكل الترجمة داخل أي عنصر (سؤال، فقرة، تلميح):
//   "i18n": { "en": { "question": "...", "answer": "..." }, "pt": { ... } }
const LANGS = ['ar', 'en', 'pt'];
const DEFAULT_LANG = 'ar';

const parseLang = v => (LANGS.includes(v) ? v : DEFAULT_LANG);

/**
 * يرجع نسخة من العنصر بالحقول المترجمة للغة المطلوبة.
 * lang = اللغة اللي طلع فيها فعلًا، و fallback = true لو طلبتوا لغة ومالها ترجمة.
 */
function localize(item, lang, fields) {
  if (!item) return item;
  const { i18n, ...base } = item;
  if (lang === DEFAULT_LANG) return { ...base, lang: DEFAULT_LANG, fallback: false };
  const tr = i18n?.[lang] || {};
  const complete = fields.every(f => tr[f]);
  const out = { ...base, lang: complete ? lang : DEFAULT_LANG, fallback: !complete };
  if (complete) for (const f of fields) out[f] = tr[f];
  return out;
}

module.exports = { LANGS, DEFAULT_LANG, parseLang, localize };
