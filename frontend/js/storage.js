// كل الحفظ على الجهاز يمر من هنا (localStorage). لاحقًا يمكن استبداله بـ API.
const PREFIX = 'lamma:';

export function load(key, fallback) {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    return raw == null ? fallback : JSON.parse(raw);
  } catch {
    return fallback;
  }
}

export function save(key, value) {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch { /* مساحة ممتلئة أو وضع خاص: نتجاهل */ }
}

// سجل الأسئلة اللي طلعت على هذا الجهاز، يُرسل للـ backend عشان ما تتكرر
export const getSeen = key => load('seen:' + key, []);
export const resetSeen = key => save('seen:' + key, []);
export function markSeen(key, id) {
  const list = getSeen(key);
  if (!list.includes(id)) list.push(id);
  save('seen:' + key, list);
}
