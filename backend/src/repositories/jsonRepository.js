// مستودع يقرأ من ملفات JSON. أي مستودع ثاني (قاعدة بيانات) لازم يطبق نفس الدوال.
const fs = require('fs/promises');
const path = require('path');

class JsonRepository {
  constructor(dataDir) {
    this.dataDir = dataDir;
    this.cache = new Map();
  }

  async read(rel) {
    if (!this.cache.has(rel)) {
      const text = await fs.readFile(path.join(this.dataDir, rel), 'utf8');
      this.cache.set(rel, JSON.parse(text));
    }
    return this.cache.get(rel);
  }

  /** @returns {Promise<Array<{id, name, type, i18n?}>>} */
  async getCategories() {
    const { categories } = await this.read('sinjeem/categories.json');
    return categories.map(({ id, name, type, i18n }) => ({ id, name, type, i18n }));
  }

  async getCategory(id) {
    return (await this.getCategories()).find(c => c.id === id) || null;
  }

  /** @returns {Promise<Array<{id, category, points, question, answer, seconds?, i18n?}>>} */
  async getQuestions(categoryId, points) {
    const { categories } = await this.read('sinjeem/categories.json');
    const cat = categories.find(c => c.id === categoryId);
    if (!cat) return [];
    const { questions } = await this.read(`sinjeem/${cat.file}`);
    return points ? questions.filter(q => q.points === points) : questions;
  }

  async getQuestionById(id) {
    const categoryId = id.split('-')[0];
    return (await this.getQuestions(categoryId)).find(q => q.id === id) || null;
  }

  /** @returns {Promise<string[]>} */
  async getLetters() {
    const { letters } = await this.read('huroof/letters.json');
    return letters.map(l => l.letter);
  }

  /** @returns {Promise<Array<{id, letter, hint, answer, i18n?}>>} */
  async getHints(letter) {
    const { letters } = await this.read('huroof/letters.json');
    return letters.find(l => l.letter === letter)?.hints || [];
  }

  async getHintById(id) {
    const { letters } = await this.read('huroof/letters.json');
    for (const l of letters) {
      const h = l.hints.find(x => x.id === id);
      if (h) return h;
    }
    return null;
  }

  // شرح الألعاب (زر ⓘ): وصف، عدد اللاعبين، الهدف، القواعد، نصيحة للمقدّم
  /** @returns {Promise<Array<{id, order, icon, name, summary, players, goal, rules: string[], tip, i18n?}>>} */
  async getGames() {
    const { games } = await this.read('games.json');
    return [...games].sort((a, b) => (a.order ?? 99) - (b.order ?? 99));
  }

  async getGame(id) {
    return (await this.getGames()).find(g => g.id === id) || null;
  }

  // «خمّن الكلمة»: كلمة سرية ومعها 5 تلميحات من الأصعب للأسهل
  /** @returns {Promise<Array<{id, word, hints: string[], i18n?}>>} */
  async getWords() {
    const { words } = await this.read('khamin/words.json');
    return words;
  }

  async getWordById(id) {
    return (await this.getWords()).find(w => w.id === id) || null;
  }
}

module.exports = { JsonRepository };
