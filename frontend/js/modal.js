import { t, addStrings } from './i18n.js';
import { room, isHost } from './room.js';

addStrings({
  ar: { 'modal.hostOnly': 'الجواب: لك بس 🔒' },
  en: { 'modal.hostOnly': 'Answer: only you see this 🔒' },
  pt: { 'modal.hostOnly': 'Resposta: só você vê 🔒' },
});
// المضيف وأصحابه في جوالاتهم: الجواب يطلع للمضيف بس (ما ينرسل للجوالات أبدًا)
const hostPeek = () => isHost() && !!room.code;

// نافذة السؤال المشتركة بين اللعبتين
const $ = id => document.getElementById(id);
let current = null;
let timer = null;

export function openModal({ tag, badge, text, answer, revealLabel = t('modal.reveal'), seconds, buttons, onBack, note }) {
  current = { onBack };
  $('mTag').textContent = tag;
  // شارة صغيرة اختيارية (مثل صعوبة التلميح) للمقدّم
  if (badge) {
    const b = document.createElement('span');
    b.className = 'm-level';
    if (badge.level) b.dataset.level = badge.level;
    b.textContent = badge.label;
    $('mTag').append(b);
  }
  $('mText').textContent = text;
  $('mAnswer').textContent = answer;
  // ملاحظة صغيرة لما المحتوى طلع بالعربي لأنه ما له ترجمة بعد
  $('mNote').textContent = note || '';
  $('mNote').classList.toggle('hidden', !note);
  $('mAnswer').classList.add('hidden');
  $('mReveal').querySelector('.lbl').textContent = revealLabel;
  $('mReveal').classList.remove('hidden');
  $('mPeek').querySelector('small').textContent = t('modal.hostOnly');
  $('mPeek').querySelector('b').textContent = answer;
  $('mPeek').classList.toggle('hidden', !hostPeek() || !answer);
  $('mReveal').onclick = () => { $('mAnswer').classList.remove('hidden'); $('mReveal').classList.add('hidden'); $('mPeek').classList.add('hidden'); };
  $('modal').querySelector('.modal-box').style.transform = '';

  setupTimer(seconds);

  const box = $('mTeams');
  box.innerHTML = '';
  for (const b of buttons) {
    const el = document.createElement('button');
    el.className = 'btn ' + (b.cls || 'outlined');
    if (b.icon) el.innerHTML = `<span class="ms fill" aria-hidden="true">${b.icon}</span>`;
    el.append(b.label);
    el.onclick = () => { closeModal(); b.onClick(); };
    box.appendChild(el);
  }
  $('modal').classList.remove('hidden');
  requestAnimationFrame(() => $('modal').classList.add('open'));
}

function setupTimer(seconds) {
  clearInterval(timer);
  const wrap = $('mTimer');
  if (!seconds) { wrap.classList.add('hidden'); return; }
  wrap.classList.remove('hidden');
  wrap.innerHTML = `<span class="ms" aria-hidden="true">timer</span><span class="t-val">${seconds}</span><button class="btn tonal small">${t('modal.startTimer')}</button>`;
  const val = wrap.querySelector('.t-val');
  const btn = wrap.querySelector('button');
  btn.onclick = () => {
    let left = seconds;
    val.textContent = left;
    val.classList.remove('done');
    btn.textContent = t('modal.restart');
    clearInterval(timer);
    timer = setInterval(() => {
      left--;
      val.textContent = Math.max(left, 0);
      if (left <= 0) { clearInterval(timer); val.classList.add('done'); val.textContent = t('modal.timeUp'); }
    }, 1000);
  };
}

export function closeModal() {
  clearInterval(timer);
  $('modal').classList.remove('open');
  $('modal').classList.add('hidden');
  current = null;
}

function back() {
  if (!current) return;
  const cb = current.onBack;
  closeModal();
  cb && cb();
}

$('mBack').onclick = back;
// الضغط على الخلفية المعتمة يرجع بدون استهلاك
$('modal').addEventListener('click', e => { if (e.target.id === 'modal') back(); });

// على الجوال: سحب اللوحة لتحت يقفلها بدون استهلاك
(() => {
  const box = $('modal').querySelector('.modal-box');
  let startY = null, dy = 0;
  box.addEventListener('touchstart', e => {
    if (box.scrollTop > 0 || !matchMedia('(max-width: 700px)').matches) return;
    startY = e.touches[0].clientY; dy = 0;
  }, { passive: true });
  box.addEventListener('touchmove', e => {
    if (startY == null) return;
    dy = Math.max(0, e.touches[0].clientY - startY);
    box.style.transform = `translateY(${dy}px)`;
  }, { passive: true });
  box.addEventListener('touchend', () => {
    if (startY == null) return;
    startY = null;
    box.style.transform = '';
    if (dy > 110) back();
  });
})();
document.addEventListener('keydown', e => { if (e.key === 'Escape') back(); });
