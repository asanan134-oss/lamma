// تنبيه صغير يطلع تحت الشاشة (Material snackbar) مع زر اختياري مثل «تراجع»
const bar = () => document.getElementById('snackbar');
let hideTimer = null;

export function showSnack(text, action) {
  const el = bar();
  if (!el) return;
  el.querySelector('.snack-text').textContent = text;
  const btn = el.querySelector('.snack-action');
  if (action) {
    btn.textContent = action.label;
    btn.classList.remove('hidden');
    btn.onclick = () => { hideSnack(); action.onClick(); };
  } else btn.classList.add('hidden');
  el.classList.remove('show');
  void el.offsetWidth;  // يعيد الحركة لو فيه تنبيه ظاهر
  el.classList.add('show');
  clearTimeout(hideTimer);
  hideTimer = setTimeout(hideSnack, 4500);
}

export function hideSnack() {
  clearTimeout(hideTimer);
  bar()?.classList.remove('show');
}
