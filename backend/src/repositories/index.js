const config = require('../config');
const { JsonRepository } = require('./jsonRepository');

function createRepository() {
  switch (config.dataSource) {
    case 'json':
      return new JsonRepository(config.dataDir);
    // case 'db': return new DbRepository(...);  // يُضاف لاحقًا بنفس الدوال
    default:
      throw new Error(`مصدر بيانات غير معروف: ${config.dataSource}`);
  }
}

module.exports = { repository: createRepository() };
