// مؤثرات مشتركة: أصوات خفيفة (بدون ملفات، WebAudio) + إيموجي طايرة + إعلانات كبيرة.
// زر الكتم في الشريط العلوي يحفظ الاختيار على الجهاز.
import { load, save } from './storage.js';
import { t, addStrings } from './i18n.js';

addStrings({
  ar: { 'fx.mute': 'كتم الأصوات', 'fx.unmute': 'تشغيل الأصوات', 'fx.react': 'ردود سريعة' },
  en: { 'fx.mute': 'Mute sounds', 'fx.unmute': 'Turn sounds on', 'fx.react': 'Quick reactions' },
  pt: { 'fx.mute': 'Silenciar sons', 'fx.unmute': 'Ativar sons', 'fx.react': 'Reações rápidas' },
});

let muted = load('fx:mute', false);
let ctx = null;
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

function ac() {
  if (muted) return null;
  try {
    ctx ||= new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  } catch { return null; }
}

function tone(freq, dur, { type = 'sine', vol = 0.18, at = 0, slide } = {}) {
  const a = ac();
  if (!a) return;
  const t0 = a.currentTime + at;
  const o = a.createOscillator(), g = a.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t0);
  if (slide) o.frequency.exponentialRampToValueAtTime(slide, t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(a.destination);
  o.start(t0); o.stop(t0 + dur + 0.02);
}

function noise(dur, { vol = 0.12, at = 0, hp = 1200 } = {}) {
  const a = ac();
  if (!a) return;
  const t0 = a.currentTime + at;
  const buf = a.createBuffer(1, Math.max(1, Math.floor(a.sampleRate * dur)), a.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
  const src = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain();
  src.buffer = buf; f.type = 'highpass'; f.frequency.value = hp; g.gain.value = vol;
  src.connect(f).connect(g).connect(a.destination);
  src.start(t0);
}

const SOUNDS = {
  card: () => noise(0.07, { vol: 0.16, hp: 1800 }),
  deal: () => { for (let i = 0; i < 5; i++) noise(0.05, { vol: 0.1, at: i * 0.07, hp: 2200 }); },
  sweep: () => noise(0.22, { vol: 0.08, hp: 900 }),
  ding: () => { tone(880, 0.25, { vol: 0.12 }); tone(1320, 0.3, { vol: 0.08, at: 0.08 }); },
  win: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.28, { type: 'triangle', vol: 0.14, at: i * 0.11 })),
  lose: () => [392, 330, 262].forEach((f, i) => tone(f, 0.3, { type: 'triangle', vol: 0.12, at: i * 0.14 })),
  pop: () => tone(600, 0.09, { type: 'sine', vol: 0.12, slide: 1100 }),
  night: () => { tone(110, 1.2, { type: 'sine', vol: 0.15 }); tone(165, 1.2, { type: 'sine', vol: 0.06, at: 0.1 }); },
  morning: () => [659, 784, 988].forEach((f, i) => tone(f, 0.35, { vol: 0.1, at: i * 0.12 })),
  thud: () => { tone(90, 0.4, { type: 'sine', vol: 0.3, slide: 40 }); noise(0.15, { vol: 0.06, hp: 200 }); },
  gavel: () => { noise(0.06, { vol: 0.25, hp: 400 }); noise(0.06, { vol: 0.2, hp: 400, at: 0.18 }); },
  turn: () => tone(740, 0.12, { vol: 0.08 }),
};

export function sound(name) {
  if (muted) return;
  try { SOUNDS[name]?.(); } catch { /* بدون صوت */ }
}

export function initMuteButton() {
  const btn = document.getElementById('muteBtn');
  if (!btn) return;
  const apply = () => {
    btn.querySelector('.ms').textContent = muted ? 'volume_off' : 'volume_up';
    btn.setAttribute('aria-label', t(muted ? 'fx.unmute' : 'fx.mute'));
    btn.title = btn.getAttribute('aria-label');
    btn.setAttribute('aria-pressed', String(muted));
  };
  btn.onclick = () => { muted = !muted; save('fx:mute', muted); apply(); if (!muted) sound('pop'); };
  apply();
}

// ---------------------------------------------------------------- إيموجي طايرة
export const REACTIONS = ['👏', '😂', '🔥', '😡', '🤔'];

/** يطيّر إيموجي فوق عنصر (أو من تحت الشاشة لو ما فيه عنصر)، مع اسم اختياري */
export function floatEmoji(emoji, { anchor, label } = {}) {
  const el = document.createElement('div');
  el.className = 'fx-float';
  el.setAttribute('aria-hidden', 'true');
  el.textContent = emoji;
  if (label) { const s = document.createElement('small'); s.textContent = label; el.appendChild(s); }
  let x, y;
  const r = anchor?.getBoundingClientRect?.();
  if (r && r.width) { x = r.left + r.width / 2; y = r.top; }
  else { x = innerWidth * (0.25 + Math.random() * 0.5); y = innerHeight - 120; }
  el.style.left = x + 'px';
  el.style.top = y + 'px';
  el.style.setProperty('--dx', (Math.random() * 60 - 30).toFixed(0) + 'px');
  document.body.appendChild(el);
  setTimeout(() => el.remove(), reduced() ? 1500 : 2200);
}

/** شريط أزرار الإيموجي */
export function reactionBar(onPick) {
  const bar = document.createElement('div');
  bar.className = 'fx-reacts';
  bar.setAttribute('role', 'group');
  bar.setAttribute('aria-label', t('fx.react'));
  for (const e of REACTIONS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = e;
    b.onclick = () => { b.classList.remove('bump'); void b.offsetWidth; b.classList.add('bump'); onPick(e); };
    bar.appendChild(b);
  }
  return bar;
}

// ---------------------------------------------------------------- إعلان كبير وسط الشاشة
let annTimer = null;
export function announce(text, { sub, kind = '', icon, ms = 1800, within } = {}) {
  let el = document.getElementById('fxAnnounce');
  if (!el) {
    el = document.createElement('div');
    el.id = 'fxAnnounce';
    el.className = 'fx-announce';
    el.setAttribute('role', 'status');
    document.body.appendChild(el);
  }
  el.className = 'fx-announce show ' + kind;
  el.innerHTML = '';
  if (icon) { const i = document.createElement('span'); i.className = 'ms fill'; i.textContent = icon; el.appendChild(i); }
  const b = document.createElement('b'); b.textContent = text; el.appendChild(b);
  if (sub) { const s = document.createElement('small'); s.textContent = sub; el.appendChild(s); }
  if (within) {
    const r = within.getBoundingClientRect();
    el.style.top = (r.top + r.height / 2) + 'px';
  } else el.style.top = '';
  clearTimeout(annTimer);
  annTimer = setTimeout(() => el.classList.remove('show'), ms);
}
