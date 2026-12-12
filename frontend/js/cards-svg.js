// رسم ورق اللعب بـ SVG (مرسوم هنا، بدون صور): أرقام في الزوايا، رموز بترتيب الورق الحقيقي، وصور للولد والبنت والشايب.
// كل ورقة viewBox 0 0 100 140 وتتمدد مع حجم الورقة.

const SUIT_PATHS = {
  H: '<path d="M5 9.6C1.2 6.7 0 4.6 0 3 0 1.3 1.3 0 2.9 0 3.9 0 4.6.6 5 1.5 5.4.6 6.1 0 7.1 0 8.7 0 10 1.3 10 3c0 1.6-1.2 3.7-5 6.6z"/>',
  D: '<path d="M5 0l4.2 5L5 10 .8 5z"/>',
  S: '<path d="M5 0c3.9 2.9 5 5 5 6.5C10 8 8.8 9 7.4 9c-.9 0-1.6-.4-2-1l.8 2H3.8l.8-2c-.4.6-1.1 1-2 1C1.2 9 0 8 0 6.5 0 5 1.1 2.9 5 0z"/>',
  C: '<circle cx="5" cy="2.5" r="2.4"/><circle cx="2.4" cy="6.1" r="2.4"/><circle cx="7.6" cy="6.1" r="2.4"/><circle cx="5" cy="5.4" r="1.4"/><path d="M4.4 6.2L3.7 10h2.6l-.7-3.8z"/>',
};
const RED = '#c62828', BLACK = '#1c1b1f';

/** يضيف تعريف الرموز مرة وحدة في الصفحة */
export function ensureCardSprite() {
  if (document.getElementById('cardSprite')) return;
  const div = document.createElement('div');
  div.innerHTML = `<svg id="cardSprite" width="0" height="0" style="position:absolute" aria-hidden="true"><defs>${
    Object.entries(SUIT_PATHS).map(([s, p]) => `<symbol id="suit-${s}" viewBox="0 0 10 10">${p}</symbol>`).join('')
  }</defs></svg>`;
  document.body.appendChild(div.firstChild);
}

const pip = (s, cx, cy, size, flip) => {
  const u = `<use href="#suit-${s}" x="${cx - size / 2}" y="${cy - size / 2}" width="${size}" height="${size}"/>`;
  return flip ? `<g transform="rotate(180 ${cx} ${cy})">${u}</g>` : u;
};

// أماكن الرموز (مثل الورق الحقيقي)
const L = 30, M = 50, R = 70;
const LAYOUT = {
  7: [[L, 26], [R, 26], [M, 48], [L, 70], [R, 70], [L, 114], [R, 114]],
  8: [[L, 26], [R, 26], [M, 48], [L, 70], [R, 70], [M, 92], [L, 114], [R, 114]],
  9: [[L, 26], [R, 26], [L, 55], [R, 55], [M, 70], [L, 85], [R, 85], [L, 114], [R, 114]],
  T: [[L, 26], [R, 26], [M, 41], [L, 55], [R, 55], [L, 85], [R, 85], [M, 99], [L, 114], [R, 114]],
};

// نص الصورة (فوق)، والنص الثاني نفسه مقلوب تحت — مثل الورق الحقيقي
function courtHalf(rank, s, robe) {
  const gold = '#e0a800', skin = '#f4d3b5', ink = '#5d4037';
  const crown = rank === 'J'
    ? `<path d="M40 34q9-13 21-3l2 3z" fill="${robe}" stroke="${ink}" stroke-width=".6"/><path d="M58 29q6-8 10-6-4 2-7 8z" fill="${gold}"/>`
    : `<path d="M41 33v-8l4.5 4 4.5-6 4.5 6 4.5-4v8z" fill="${gold}" stroke="#8d6e00" stroke-width=".6"/><circle cx="50" cy="23" r="1.3" fill="${RED}"/>`;
  const hair = rank === 'Q'
    ? `<path d="M41 37q-2 12 3 16l1-12zM59 37q2 12-3 16l-1-12z" fill="#8d5524"/>`
    : rank === 'K' ? `<path d="M43.5 43q6.5 12 13 0-6.5 4-13 0z" fill="${ink}"/>` : '';
  return `
    <path d="M25 70V57q25-16 50 0v13z" fill="${robe}"/>
    <path d="M25 70V61q25-12 50 0" fill="none" stroke="${gold}" stroke-width="1.6"/>
    <path d="M36 53q14 9 28 0l-2 5q-12 7-24 0z" fill="${gold}" stroke="#8d6e00" stroke-width=".5"/>
    <circle cx="50" cy="41" r="8.2" fill="${skin}" stroke="${ink}" stroke-width=".6"/>
    ${hair}
    <circle cx="47" cy="40" r=".9" fill="${ink}"/><circle cx="53" cy="40" r=".9" fill="${ink}"/>
    <path d="M47.5 45q2.5 1.5 5 0" fill="none" stroke="${ink}" stroke-width=".6"/>
    ${crown}
    <g fill="${s === 'H' || s === 'D' ? RED : BLACK}">${pip(s, 66, 63, 9)}</g>`;
}

/** SVG ورقة كاملة: c مثل 'SA' أو 'HT' */
export function cardSvg(c) {
  const s = c[0], r = c[1];
  const color = s === 'H' || s === 'D' ? RED : BLACK;
  const label = r === 'T' ? '10' : r;
  const corner = `<text x="11" y="21" text-anchor="middle" font-size="${label.length > 1 ? 17 : 21}" font-weight="700" font-family="Georgia, 'Times New Roman', serif" letter-spacing="${label.length > 1 ? -1 : 0}">${label}</text>${pip(s, 11, 32, 12)}`;
  let body;
  if (r === 'A') body = pip(s, 50, 70, s === 'S' ? 44 : 34);
  else if (LAYOUT[r]) body = LAYOUT[r].map(([x, y]) => pip(s, x, y, 17, y > 70)).join('');
  else {
    const robe = { K: '#b71c1c', Q: '#1a3a8a', J: '#2e6b3f' }[r];
    const id = 'cc' + c;
    body = `<clipPath id="${id}"><rect x="21" y="17" width="58" height="106" rx="3"/></clipPath>
      <rect x="21" y="17" width="58" height="106" rx="3" fill="#fdf3d8"/>
      <g clip-path="url(#${id})">${courtHalf(r, s, robe)}<g transform="rotate(180 50 70)">${courtHalf(r, s, robe)}</g>
        <path d="M21 70h58" stroke="#8d6e00" stroke-width=".8"/></g>
      <rect x="21" y="17" width="58" height="106" rx="3" fill="none" stroke="${color}" stroke-width="1.4"/>`;
  }
  return `<svg class="card-svg" viewBox="0 0 100 140" aria-hidden="true" fill="${color}">${corner}<g transform="rotate(180 50 70)">${corner}</g>${body}</svg>`;
}
