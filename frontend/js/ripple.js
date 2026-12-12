// موجة الضغط (ripple) على الأزرار والخانات
const SELECTOR = '.btn, .icon-btn, .chip, .sj-cell, .menu-item, .lang-btn, .lang-opt, .design-opt';

export function initRipple() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  document.addEventListener('pointerdown', e => {
    const host = e.target.closest(SELECTOR);
    if (!host || host.disabled) return;
    const r = host.getBoundingClientRect();
    const size = Math.max(r.width, r.height) * 2;
    const s = document.createElement('span');
    s.className = 'ripple';
    s.style.width = s.style.height = size + 'px';
    s.style.left = (e.clientX - r.left - size / 2) + 'px';
    s.style.top = (e.clientY - r.top - size / 2) + 'px';
    host.appendChild(s);
    s.addEventListener('animationend', () => s.remove());
  });
}
