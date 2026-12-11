// عميل الـ API: كل طلبات البيانات من الـ backend تمر من هنا.
import { API_BASE } from './config.js';
import { getLang } from './i18n.js';

async function get(path) {
  // كل طلب يرسل لغة الواجهة، والـ backend يرجع العربي لو الترجمة ناقصة
  const url = API_BASE + path + (path.includes('?') ? '&' : '?') + 'lang=' + getLang();
  const r = await fetch(url);
  if (!r.ok) throw new Error(`API ${r.status}: ${path}`);
  return r.json();
}

const qs = params => new URLSearchParams(params).toString();

export const repo = {
  async categories() {
    return (await get('/api/sinjeem/categories')).categories;
  },
  /** يرجع { question, poolSize, cycleReset } */
  randomQuestion(category, points, exclude) {
    return get(`/api/sinjeem/questions/random?${qs({ category, points, exclude: exclude.join(',') })}`);
  },
  async questionById(id) {
    return (await get(`/api/sinjeem/questions/${encodeURIComponent(id)}`)).question;
  },
  async letters() {
    return (await get('/api/huroof/letters')).letters;
  },
  /** يرجع { hint, poolSize, cycleReset } */
  randomHint(letter, exclude, avoidLevel) {
    return get(`/api/huroof/hints/random?${qs({ letter, exclude: exclude.join(','), ...(avoidLevel ? { avoidLevel } : {}) })}`);
  },
  async hintById(id) {
    return (await get(`/api/huroof/hints/${encodeURIComponent(id)}`)).hint;
  },
  /** «خمّن الكلمة»: يرجع { word, poolSize, cycleReset } */
  randomWord(exclude, level) {
    return get(`/api/khamin/words/random?${qs({ exclude: exclude.join(','), ...(level ? { level } : {}) })}`);
  },
  async wordById(id) {
    return (await get(`/api/khamin/words/${encodeURIComponent(id)}`)).word;
  },
};
