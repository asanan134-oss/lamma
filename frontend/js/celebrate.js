// احتفال الفوز: ألعاب نارية على كامل الشاشة وبطاقة كبيرة في الوسط
import { t } from './i18n.js';
import { hideSnack } from './snackbar.js';

let big = false;
let overlay, canvas, ctx, raf = null, particles = [], rockets = [], until = 0, colors = [];
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

function build() {
  overlay = document.createElement('div');
  overlay.className = 'celebrate hidden';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.innerHTML = `
    <canvas aria-hidden="true"></canvas>
    <div class="cel-card">
      <span class="cel-trophy ms fill" aria-hidden="true">emoji_events</span>
      <div class="cel-kicker hidden"></div>
      <div class="cel-title"></div>
      <div class="cel-sub"></div>
      <div class="cel-score hidden"></div>
      <div class="cel-actions">
        <button type="button" class="btn filled big cel-new"></button>
        <button type="button" class="btn text cel-view"><span class="ms" aria-hidden="true">grid_view</span><span>${t('cel.view')}</span></button>
      </div>
    </div>`;
  document.body.appendChild(overlay);
  canvas = overlay.querySelector('canvas');
  ctx = canvas.getContext('2d');
  overlay.addEventListener('click', e => { if (e.target === overlay || e.target === canvas) close(); });
  overlay.querySelector('.cel-view').onclick = close;
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !overlay.classList.contains('hidden')) close(); });
  addEventListener('resize', size);
}

function size() {
  if (!canvas) return;
  const dpr = Math.min(devicePixelRatio || 1, 2);
  canvas.width = innerWidth * dpr;
  canvas.height = innerHeight * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

/**
 * @param {{title:string, sub?:string, accent:string, newLabel:string, newIcon?:string, onNew:Function,
 *   big?:boolean, kicker?:string, score?:{values:number[], names:string[], colors:string[]}}} o
 * big: احتفال أكبر وأطول (مثل الفوز بالمباراة كاملة)
 */
export function celebrate(o) {
  if (!overlay) build();
  hideSnack();
  overlay.style.setProperty('--cel', o.accent);
  overlay.querySelector('.cel-title').textContent = o.title;
  const sub = overlay.querySelector('.cel-sub');
  sub.textContent = o.sub || '';
  sub.classList.toggle('hidden', !o.sub);
  overlay.classList.toggle('big', !!o.big);
  overlay.querySelector('.cel-trophy').textContent = o.big ? 'workspace_premium' : 'emoji_events';
  const kick = overlay.querySelector('.cel-kicker');
  kick.textContent = o.kicker || '';
  kick.classList.toggle('hidden', !o.kicker);
  const sc = overlay.querySelector('.cel-score');
  sc.innerHTML = '';
  sc.classList.toggle('hidden', !o.score);
  if (o.score) {
    o.score.values.forEach((v, i) => {
      if (i) sc.insertAdjacentHTML('beforeend', '<span class="cel-dash">-</span>');
      const s = document.createElement('span');
      s.className = 'cel-team';
      s.style.setProperty('--tc', o.score.colors[i]);
      s.innerHTML = '<b></b><small></small>';
      s.querySelector('b').textContent = v;
      s.querySelector('small').textContent = o.score.names[i];
      sc.appendChild(s);
    });
  }
  const nb = overlay.querySelector('.cel-new');
  nb.innerHTML = `<span class="ms" aria-hidden="true">${o.newIcon || 'restart_alt'}</span>`;
  nb.append(o.newLabel);
  nb.onclick = () => { close(); o.onNew(); };
  overlay.classList.remove('hidden');
  requestAnimationFrame(() => overlay.classList.add('open'));
  nb.focus({ preventScroll: true });

  if (reduced()) return;
  colors = [o.accent, '#ffd54a', '#ffffff', o.accent2 || o.accent];
  size();
  particles = []; rockets = [];
  big = !!o.big;
  until = performance.now() + (big ? 8000 : 4500);
  for (let i = 0; i < (big ? 7 : 3); i++) setTimeout(launch, i * (big ? 120 : 180));
  if (!raf) raf = requestAnimationFrame(tick);
}

function close() {
  if (!overlay) return;
  overlay.classList.remove('open');
  overlay.classList.add('hidden');
  until = 0;
  particles = []; rockets = [];
}

function launch() {
  const w = innerWidth, h = innerHeight;
  rockets.push({
    x: w * (0.15 + Math.random() * 0.7), y: h + 10,
    vx: (Math.random() - 0.5) * 2, vy: -(h / 70 + Math.random() * h / 160),
    targetY: h * (0.12 + Math.random() * 0.35),
    color: colors[Math.floor(Math.random() * colors.length)],
  });
}

function explode(r) {
  const n = 70 + Math.floor(Math.random() * 40);
  const speed = 2.5 + Math.random() * 3.5;
  for (let i = 0; i < n; i++) {
    const a = (Math.PI * 2 * i) / n + Math.random() * 0.1;
    const s = speed * (0.6 + Math.random() * 0.5);
    particles.push({
      x: r.x, y: r.y, vx: Math.cos(a) * s, vy: Math.sin(a) * s,
      life: 1, decay: 0.010 + Math.random() * 0.012,
      color: Math.random() < 0.75 ? r.color : colors[Math.floor(Math.random() * colors.length)],
      size: 1.6 + Math.random() * 1.8,
    });
  }
}

let last = 0;
function tick(now) {
  const w = innerWidth, h = innerHeight;
  ctx.globalCompositeOperation = 'destination-out';
  ctx.fillStyle = 'rgba(0,0,0,0.22)';   // ذيل خفيف للشرارات
  ctx.fillRect(0, 0, w, h);
  ctx.globalCompositeOperation = 'lighter';

  if (now < until && now - last > (big ? 160 + Math.random() * 160 : 380 + Math.random() * 300)) { launch(); last = now; }

  for (const r of rockets) {
    r.x += r.vx; r.y += r.vy; r.vy *= 0.985;
    ctx.fillStyle = r.color;
    ctx.beginPath(); ctx.arc(r.x, r.y, 2.4, 0, Math.PI * 2); ctx.fill();
    if (r.y <= r.targetY || r.vy > -1.5) { r.done = true; explode(r); }
  }
  rockets = rockets.filter(r => !r.done);

  for (const p of particles) {
    p.x += p.vx; p.y += p.vy; p.vy += 0.045; p.vx *= 0.985; p.vy *= 0.985;
    p.life -= p.decay;
    ctx.globalAlpha = Math.max(p.life, 0);
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
  particles = particles.filter(p => p.life > 0);

  if (particles.length || rockets.length || now < until) raf = requestAnimationFrame(tick);
  else { raf = null; ctx.clearRect(0, 0, w, h); }
}
