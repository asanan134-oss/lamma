// إحصائيات مجهولة لصفحة المالك: زيارة واحدة لكل جلسة متصفح + كل مرة تنفتح لعبة.
// لا اسم ولا IP: بس رقم عشوائي يتولد في المتصفح (lamma:vid).
import { API_BASE } from './config.js';

const GAMES = ['sinjeem', 'huroof', 'mazad', 'sullam', 'khamin', 'xo', 'mafia', 'baloot'];

function vid() {
  try {
    let v = localStorage.getItem('lamma:vid');
    if (!v || !/^[a-z0-9]{8,32}$/.test(v)) {
      v = Array.from(crypto.getRandomValues(new Uint8Array(10)), b => b.toString(16).padStart(2, '0')).join('');
      localStorage.setItem('lamma:vid', v);
    }
    return v;
  } catch { return null; }
}

function send(body) {
  const v = vid();
  if (!v || !location.protocol.startsWith('http')) return;
  fetch(API_BASE + '/api/stats/hit', {
    method: 'POST', keepalive: true,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...body, vid: v }),
  }).catch(() => {});
}

export function trackVisit() {
  try {
    if (sessionStorage.getItem('lamma:visited')) return;
    sessionStorage.setItem('lamma:visited', '1');
  } catch { /* ignore */ }
  send({ type: 'visit' });
}

let lastGame = null;
export function trackGame(view) {
  if (!GAMES.includes(view)) { lastGame = null; return; }
  if (view === lastGame) return;
  lastGame = view;
  send({ type: 'game', game: view });
}
