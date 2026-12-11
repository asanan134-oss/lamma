import { t } from './i18n.js';

// زر يحتاج ضغطتين عشان ما ينضغط بالغلط. يغيّر نص .lbl بس ويخلي الأيقونة
export function doubleClickButton(btn, action) {
  const target = btn.querySelector('.lbl') || btn;
  const label = target.textContent;
  let armed = null;
  const reset = () => { armed = null; target.textContent = label; btn.classList.remove('confirm'); };
  btn.addEventListener('click', () => {
    if (armed) {
      clearTimeout(armed);
      reset();
      action();
      return;
    }
    target.textContent = t('game.confirm');
    btn.classList.add('confirm');
    armed = setTimeout(reset, 3000);
  });
}
