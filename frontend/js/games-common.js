// أدوات مشتركة للألعاب الأربع الجديدة (مزاد، سلّم، خمّن، إكس أو)
import { repo } from './data.js';
import { load, save, getSeen, resetSeen, markSeen } from './storage.js';
import { t, displayName } from './i18n.js';

export const $ = id => document.getElementById(id);
export const POINTS = [100, 200, 300, 400, 500];
const MAX_UNDO = 30;

export function esc(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// اسم الفريق للعرض: الافتراضي يتبع لغة الواجهة (نفس أسماء سين جيم الافتراضية)
export const teamName = (names, i) => displayName(names?.[i], 'sj.team' + i);

// فقرات سين جيم، تُجلب مرة وحدة وتنشارك بين الألعاب
let catsPromise = null;
export function getCategories() {
  catsPromise ||= repo.categories().catch(e => { catsPromise = null; throw e; });
  return catsPromise;
}
// الفقرات المختارة افتراضيًا: الأسئلة العادية بدون «تحديات»
export const defaultCats = cats => cats.filter(c => c.type !== 'challenge').map(c => c.id);

/**
 * يجلب سؤالًا من أسئلة سين جيم. سجل «اللي طلع» مشترك مع سين جيم
 * عشان نفس السؤال ما يتكرر في نفس السهرة حتى لو تنقلتوا بين الألعاب.
 * لو فيه qid محفوظ (رجعتوا بدون استهلاك) يرجع نفس السؤال.
 */
export async function fetchQuestion(cat, pts, qid) {
  if (qid) {
    const q = await repo.questionById(qid).catch(() => null);
    if (q) return q;
  }
  const key = `sj:${cat}|${pts}`;
  const r = await repo.randomQuestion(cat, pts, getSeen(key));
  if (r.cycleReset) resetSeen(key);
  return r.question;
}
export const consumeQuestion = (cat, pts, id) => markSeen(`sj:${cat}|${pts}`, id);

// حالة لعبة محفوظة في localStorage مع تراجع
export class Store {
  constructor(key, fresh) {
    this.key = key;
    this.fresh = fresh;
    this.s = load(key, null) || fresh();
    this.s.history ||= [];
  }
  save() { save(this.key, this.s); }
  snap() {
    const { history, ...rest } = this.s;
    history.push(JSON.parse(JSON.stringify(rest)));
    if (history.length > MAX_UNDO) history.shift();
  }
  undo() {
    const prev = this.s.history.pop();
    if (!prev) return false;
    this.s = { ...prev, history: this.s.history };
    this.save();
    return true;
  }
  get canUndo() { return this.s.history.length > 0; }
}

// خيارات الفقرات (chips) في شاشة التجهيز
export function renderCatChips(box, cats, selected, onChange) {
  box.innerHTML = '';
  for (const c of cats) {
    const b = document.createElement('button');
    const on = selected.includes(c.id);
    b.type = 'button';
    b.className = 'chip' + (on ? ' selected' : '');
    b.setAttribute('aria-pressed', String(on));
    b.innerHTML = '<span class="ms chk" aria-hidden="true">check</span>';
    b.append(c.name);
    b.onclick = () => {
      const i = selected.indexOf(c.id);
      if (i >= 0) selected.splice(i, 1); else selected.push(c.id);
      onChange();
    };
    box.appendChild(b);
  }
}

// ألوان الفريقين من الثيم الحالي (للاحتفال)
export function teamColors() {
  const css = getComputedStyle(document.documentElement);
  return [css.getPropertyValue('--md-primary').trim(), css.getPropertyValue('--md-tertiary').trim()];
}

// بطاقة نقاط فريق بنفس شكل سين جيم
export function scoreCard(el, { name, value, sub, active }) {
  el.classList.toggle('active-turn', !!active);
  el.innerHTML = `<div class="name">${esc(name)}</div><div class="pts">${esc(value)}</div>${sub ? `<div class="streak">${sub}</div>` : ''}`;
}

// مستويات الصعوبة المختلطة (كل الألعاب ما عدا سين جيم والسلّم).
// نقاط سين جيم هي المستوى: 100-200 سهل، 300 متوسط، 400-500 صعب، فما يتغير شي في سين جيم.
export const LEVELS = { easy: [100, 200], medium: [300], hard: [400, 500] };
const LEVEL_IDS = Object.keys(LEVELS);
export const levelOf = pts => (pts <= 200 ? 'easy' : pts === 300 ? 'medium' : 'hard');
// أوزان المستويات: السهل والمتوسط يطلعون أكثر بكثير من الصعب (تقريبًا 45% سهل، 40% متوسط، 15% صعب)
export const LEVEL_WEIGHTS = { easy: 5, medium: 4, hard: 1 };
const weighted = ids => {
  let r = Math.random() * ids.reduce((s, l) => s + LEVEL_WEIGHTS[l], 0);
  for (const l of ids) { r -= LEVEL_WEIGHTS[l]; if (r < 0) return l; }
  return ids[ids.length - 1];
};
// مستوى عشوائي بالأوزان، غير اللي قبله عشان ما يجي نفس المستوى مرتين ورا بعض
export const nextLevel = last => weighted(LEVEL_IDS.filter(l => l !== last));
export const otherLevels = (level, last) => shuffle(LEVEL_IDS.filter(l => l !== level && l !== last));
export const levelBadge = level => `<span class="lvl-badge lvl-${level}">${esc(t('g.lvl.' + level))}</span>`;

export const pickRandom = arr => arr[Math.floor(Math.random() * arr.length)];
export function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

export function fetchFailed(e) {
  console.error(e);
  alert(t('sj.fetchError'));
}
