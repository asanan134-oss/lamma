// ترجمة الواجهة: عربي (افتراضي، من اليمين لليسار) + إنجليزي + برتغالي.
// النصوص الثابتة في index.html تُعلَّم بـ data-i18n (نص) أو data-i18n-placeholder أو data-i18n-aria.
// النصوص اللي تتولد من JS تستخدم t('key', { متغيرات }).
import { load, save } from './storage.js';

export const LANGS = [
  { id: 'ar', label: 'العربية', short: 'ع', dir: 'rtl' },
  { id: 'en', label: 'English', short: 'EN', dir: 'ltr' },
  { id: 'pt', label: 'Português', short: 'PT', dir: 'ltr' },
];

const STRINGS = {
  ar: {
    'app.title': 'لمّة',
    'nav.back': 'كل الألعاب',
    'nav.themes': 'تصميم الموقع',
    'nav.language': 'اللغة',
    'theme.fun': 'مرح وحيوي', 'theme.funSub': 'سهرة وألوان مبهجة',
    'theme.heritage': 'تراث وجلسة', 'theme.heritageSub': 'رملي وسدو ودفء',
    'theme.sunset': 'غروب', 'theme.sunsetSub': 'ألوان المغيب الدافية',
    'theme.ocean': 'بحري', 'theme.oceanSub': 'نظيف وهادي وأزرق',
    'theme.chalk': 'سبورة وطباشير', 'theme.chalkSub': 'كأنكم بالفصل',
    'theme.royal': 'فاخر كلاسيكي', 'theme.royalSub': 'زمردي وذهبي وعاجي',
    'home.enter': 'ادخل اللعبة',
    'sj.title': 'سين جيم',
    'sj.desc': 'لوحة 25 سؤالًا من خمس فقرات تختارونها، والنقاط من 100 إلى 500.',
    'sj.setupTitle': 'سين جيم: التجهيز',
    'sj.team0': 'الفريق الأول',
    'sj.team1': 'الفريق الثاني',
    'sj.pickHint': 'اختاروا خمس فقرات بالضبط:',
    'sj.start': 'ابدأ اللعب',
    'sj.changeCats': 'تغيير الفقرات',
    'sj.streak': 'إجابات متتالية: {n}',
    'sj.counter': 'السؤال {played} من {total}',
    'sj.penaltyMsg': '🔥 {team} جاوب {n} مرات متتالية، ويقدر يخصم {pts} من {other}',
    'sj.penaltyBtn': 'اخصم {pts}',
    'sj.tie': 'تعادل! {a} - {b}',
    'sj.winner': '🏆 الفائز: {winner} ({t0} {a} - {b} {t1})',
    'sj.revealExamples': 'إظهار أمثلة',
    'sj.fetchError': 'تعذر جلب السؤال من السيرفر. تأكدوا إن الـ backend شغّال.',
    'hr.title': 'حروف مع',
    'hr.namePlaceholder': 'الاسم',
    'hr.desc': 'لوحة حروف سداسية، وأول فريق يربط جهتيه يفوز.',
    'hr.arabicNote': '',
    'hr.team0': 'الأحمر',
    'hr.team1': 'الأخضر',
    'hr.connectsTB': 'يربط الأعلى بالأسفل',
    'hr.connectsLR': 'يربط اليمين باليسار',
    'hr.win': '🏆 فاز {team}! اضغطوا «لعبة جديدة» للوحة بحروف جديدة.',
    'hr.over': 'انتهت اللعبة',
    'hr.turn': 'الدور على: {team} {mark}',
    'hr.letterTag': 'حرف «{letter}»',
    'hr.fetchError': 'تعذر جلب التلميح من السيرفر. تأكدوا إن الـ backend شغّال.',
    'game.undo': 'تراجع',
    'theme.designs': 'التصميم',
    'snack.scored': '+{pts} لـ {team}',
    'snack.nobody': 'ما أحد جاوب، وانقفل السؤال',
    'snack.penalty': 'انخصم {pts} من {team}',
    'snack.cell': '{team} كسب حرف «{letter}»',
    'snack.undone': 'رجعنا خطوة',
    'hr.nextRound': 'جولة جديدة', 'hr.resetScore': 'تصفير النتيجة', 'hr.round': 'الجولة {n}',
    'hr.ordinals': 'الأولى|الثانية|الثالثة|الرابعة|الخامسة|السادسة|السابعة|الثامنة|التاسعة|العاشرة',
    'cel.view': 'عرض اللوحة', 'cel.win': 'فاز {team}!', 'cel.tie': 'تعادل!', 'cel.score': '{t0} {a} - {b} {t1}', 'cel.hrSub': 'ربط جهتيه وكسب اللعبة',
    'game.new': 'لعبة جديدة',
    'game.answered': '{team} جاوب',
    'game.nobody': 'ما أحد جاوب',
    'game.confirm': 'متأكدين؟ اضغطوا مرة ثانية',
    'modal.reveal': 'إظهار الإجابة',
    'modal.back': 'رجوع بدون استهلاك السؤال (Esc)',
    'modal.startTimer': 'ابدأ المؤقت',
    'modal.restart': 'إعادة',
    'modal.timeUp': 'انتهى الوقت',
    'modal.arabicOnly': '',
    'error.server': 'ما قدرنا نوصل للسيرفر (backend). شغّلوا <b>start.bat</b> وافتحوا <b>http://localhost:8080</b> بدل فتح الملف مباشرة.',
  },
  en: {
    'app.title': 'Lamma',
    'nav.back': 'All games',
    'nav.themes': 'Site design',
    'nav.language': 'Language',
    'theme.fun': 'Fun & lively', 'theme.funSub': 'Party night colors',
    'theme.heritage': 'Heritage majlis', 'theme.heritageSub': 'Sand, Sadu and warmth',
    'theme.sunset': 'Sunset', 'theme.sunsetSub': 'Warm dusk colors',
    'theme.ocean': 'Ocean', 'theme.oceanSub': 'Clean, calm and blue',
    'theme.chalk': 'Chalkboard', 'theme.chalkSub': 'Back to the classroom',
    'theme.royal': 'Royal classic', 'theme.royalSub': 'Emerald, gold and ivory',
    'home.enter': 'Play',
    'sj.title': 'Seen Jeem',
    'sj.desc': 'A board of 25 questions from five categories you pick, worth 100 to 500 points.',
    'sj.setupTitle': 'Seen Jeem: setup',
    'sj.team0': 'Team 1',
    'sj.team1': 'Team 2',
    'sj.pickHint': 'Pick exactly five categories:',
    'sj.start': 'Start game',
    'sj.changeCats': 'Change categories',
    'sj.streak': 'Answers in a row: {n}',
    'sj.counter': 'Question {played} of {total}',
    'sj.penaltyMsg': '🔥 {team} answered {n} in a row and can take {pts} from {other}',
    'sj.penaltyBtn': 'Take {pts}',
    'sj.tie': "It's a tie! {a} - {b}",
    'sj.winner': '🏆 Winner: {winner} ({t0} {a} - {b} {t1})',
    'sj.revealExamples': 'Show examples',
    'sj.fetchError': "Couldn't load the question from the server. Make sure the backend is running.",
    'hr.title': 'Letters with',
    'hr.namePlaceholder': 'name',
    'hr.desc': 'A board of hexagon letters. The first team to connect its two sides wins.',
    'hr.arabicNote': 'An Arabic letters game, so clues and answers are in Arabic.',
    'hr.team0': 'Red',
    'hr.team1': 'Green',
    'hr.connectsTB': 'Connects top to bottom',
    'hr.connectsLR': 'Connects right to left',
    'hr.win': '🏆 {team} wins! Press "New game" for a board with new letters.',
    'hr.over': 'Game over',
    'hr.turn': "{team}'s turn {mark}",
    'hr.letterTag': 'Letter «{letter}»',
    'hr.fetchError': "Couldn't load the clue from the server. Make sure the backend is running.",
    'game.undo': 'Undo',
    'theme.designs': 'Design',
    'snack.scored': '+{pts} for {team}',
    'snack.nobody': 'Nobody answered, question closed',
    'snack.penalty': '{pts} taken from {team}',
    'snack.cell': '{team} took letter "{letter}"',
    'snack.undone': 'Went back one step',
    'hr.nextRound': 'Next round', 'hr.resetScore': 'Reset score', 'hr.round': 'Round {n}', 'hr.ordinals': '',
    'cel.view': 'View board', 'cel.win': '{team} wins!', 'cel.tie': "It's a tie!", 'cel.score': '{t0} {a} - {b} {t1}', 'cel.hrSub': 'Connected both sides and won the game',
    'game.new': 'New game',
    'game.answered': '{team} got it',
    'game.nobody': 'Nobody got it',
    'game.confirm': 'Sure? Press again',
    'modal.reveal': 'Show answer',
    'modal.back': 'Back without using the question (Esc)',
    'modal.startTimer': 'Start timer',
    'modal.restart': 'Restart',
    'modal.timeUp': "Time's up",
    'modal.arabicOnly': 'Not translated yet, shown in Arabic',
    'error.server': "Couldn't reach the server (backend). Run <b>start.bat</b> and open <b>http://localhost:8080</b> instead of opening the file directly.",
  },
  pt: {
    'app.title': 'Lamma',
    'nav.back': 'Todos os jogos',
    'nav.themes': 'Design do site',
    'nav.language': 'Idioma',
    'theme.fun': 'Divertido', 'theme.funSub': 'Cores de festa',
    'theme.heritage': 'Tradição', 'theme.heritageSub': 'Areia, Sadu e aconchego',
    'theme.sunset': 'Pôr do sol', 'theme.sunsetSub': 'Cores quentes do entardecer',
    'theme.ocean': 'Oceano', 'theme.oceanSub': 'Limpo, calmo e azul',
    'theme.chalk': 'Quadro-negro', 'theme.chalkSub': 'De volta à sala de aula',
    'theme.royal': 'Clássico real', 'theme.royalSub': 'Esmeralda, ouro e marfim',
    'home.enter': 'Jogar',
    'sj.title': 'Seen Jeem',
    'sj.desc': 'Um quadro de 25 perguntas de cinco categorias que vocês escolhem, valendo de 100 a 500 pontos.',
    'sj.setupTitle': 'Seen Jeem: preparação',
    'sj.team0': 'Equipe 1',
    'sj.team1': 'Equipe 2',
    'sj.pickHint': 'Escolham exatamente cinco categorias:',
    'sj.start': 'Começar',
    'sj.changeCats': 'Trocar categorias',
    'sj.streak': 'Acertos seguidos: {n}',
    'sj.counter': 'Pergunta {played} de {total}',
    'sj.penaltyMsg': '🔥 {team} acertou {n} seguidas e pode tirar {pts} de {other}',
    'sj.penaltyBtn': 'Tirar {pts}',
    'sj.tie': 'Empate! {a} - {b}',
    'sj.winner': '🏆 Vencedor: {winner} ({t0} {a} - {b} {t1})',
    'sj.revealExamples': 'Mostrar exemplos',
    'sj.fetchError': 'Não foi possível carregar a pergunta do servidor. Verifiquem se o backend está rodando.',
    'hr.title': 'Letras com',
    'hr.namePlaceholder': 'nome',
    'hr.desc': 'Um quadro de letras em hexágonos. A primeira equipe que ligar seus dois lados vence.',
    'hr.arabicNote': 'Jogo de letras árabes, por isso as dicas e respostas são em árabe.',
    'hr.team0': 'Vermelho',
    'hr.team1': 'Verde',
    'hr.connectsTB': 'Liga o topo à base',
    'hr.connectsLR': 'Liga a direita à esquerda',
    'hr.win': '🏆 {team} venceu! Apertem "Novo jogo" para um quadro com letras novas.',
    'hr.over': 'Fim de jogo',
    'hr.turn': 'Vez de: {team} {mark}',
    'hr.letterTag': 'Letra «{letter}»',
    'hr.fetchError': 'Não foi possível carregar a dica do servidor. Verifiquem se o backend está rodando.',
    'game.undo': 'Desfazer',
    'theme.designs': 'Design',
    'snack.scored': '+{pts} para {team}',
    'snack.nobody': 'Ninguém acertou, pergunta fechada',
    'snack.penalty': '{pts} tirados de {team}',
    'snack.cell': '{team} ganhou a letra "{letter}"',
    'snack.undone': 'Voltamos um passo',
    'hr.nextRound': 'Nova rodada', 'hr.resetScore': 'Zerar placar', 'hr.round': 'Rodada {n}', 'hr.ordinals': '',
    'cel.view': 'Ver o quadro', 'cel.win': '{team} venceu!', 'cel.tie': 'Empate!', 'cel.score': '{t0} {a} - {b} {t1}', 'cel.hrSub': 'Ligou os dois lados e venceu',
    'game.new': 'Novo jogo',
    'game.answered': '{team} acertou',
    'game.nobody': 'Ninguém acertou',
    'game.confirm': 'Certeza? Apertem de novo',
    'modal.reveal': 'Mostrar resposta',
    'modal.back': 'Voltar sem gastar a pergunta (Esc)',
    'modal.startTimer': 'Iniciar cronômetro',
    'modal.restart': 'Reiniciar',
    'modal.timeUp': 'Tempo esgotado',
    'modal.arabicOnly': 'Ainda sem tradução, mostrada em árabe',
    'error.server': 'Não foi possível conectar ao servidor (backend). Executem <b>start.bat</b> e abram <b>http://localhost:8080</b> em vez de abrir o arquivo diretamente.',
  },
};

// نصوص إضافية من ملفات ثانية (مثل js/games-i18n.js) عشان ما يكبر هذا الملف
export function addStrings(extra) {
  for (const l of Object.keys(extra)) Object.assign(STRINGS[l] ||= {}, extra[l]);
}

function detect() {
  const saved = load('lang', null);
  if (LANGS.some(l => l.id === saved)) return saved;
  return 'ar';  // العربي افتراضي حتى لو المتصفح بلغة ثانية
}

let lang = detect();

export const getLang = () => lang;

export function t(key, vars = {}) {
  const s = STRINGS[lang][key] ?? STRINGS.ar[key] ?? key;
  return s.replace(/\{(\w+)\}/g, (_, k) => (k in vars ? vars[k] : `{${k}}`));
}

// الأسماء الافتراضية (مثل «الفريق الأول») تتبع اللغة الحالية، والأسماء اللي كتبها اللاعبون تبقى كما هي
export function displayName(name, key) {
  if (!name || Object.values(STRINGS).some(d => d[key] === name)) return t(key);
  return name;
}

export function applyStatic(root = document) {
  const meta = LANGS.find(l => l.id === lang);
  document.documentElement.lang = lang;
  document.documentElement.dir = meta.dir;
  document.title = t('app.title');
  root.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n); });
  root.querySelectorAll('[data-i18n-html]').forEach(el => { el.innerHTML = t(el.dataset.i18nHtml); });
  root.querySelectorAll('[data-i18n-placeholder]').forEach(el => { el.placeholder = t(el.dataset.i18nPlaceholder); });
  root.querySelectorAll('[data-i18n-aria]').forEach(el => { el.setAttribute('aria-label', t(el.dataset.i18nAria)); });
  // عناصر نصها فاضي بهذي اللغة تنخفي (مثل ملاحظة «حروف مع» بالعربي)
  root.querySelectorAll('[data-i18n-optional]').forEach(el => el.classList.toggle('hidden', !el.textContent));
}

export function setLang(id) {
  if (id === lang || !LANGS.some(l => l.id === id)) return;
  save('lang', id);
  // اللعبة محفوظة على الجهاز، فإعادة التحميل ترجّعكم لنفس المكان بالأسئلة والواجهة باللغة الجديدة
  location.reload();
}

// أيقونة اللغة في الشريط العلوي
export function initLangSwitch() {
  const wrap = document.getElementById('langSwitch');
  if (!wrap) return;
  const btn = wrap.querySelector('.lang-btn');
  const menu = wrap.querySelector('.lang-menu');
  btn.querySelector('.lang-code').textContent = LANGS.find(l => l.id === lang).short;
  btn.setAttribute('aria-label', t('nav.language'));
  btn.title = t('nav.language');
  menu.innerHTML = '';
  for (const l of LANGS) {
    const opt = document.createElement('button');
    opt.type = 'button';
    opt.className = 'lang-opt' + (l.id === lang ? ' active' : '');
    opt.lang = l.id;
    opt.dir = l.dir;
    opt.setAttribute('role', 'menuitemradio');
    opt.setAttribute('aria-checked', String(l.id === lang));
    opt.textContent = l.label;
    opt.onclick = () => setLang(l.id);
    menu.appendChild(opt);
  }
  const close = () => { menu.classList.add('hidden'); btn.setAttribute('aria-expanded', 'false'); };
  btn.onclick = e => {
    e.stopPropagation();
    const open = menu.classList.toggle('hidden') === false;
    btn.setAttribute('aria-expanded', String(open));
  };
  document.addEventListener('click', e => { if (!wrap.contains(e.target)) close(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
}
