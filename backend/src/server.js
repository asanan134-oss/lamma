const os = require('os');
const app = require('./app');
const config = require('./config');
const stats = require('./services/stats');

stats.init().then(() => app.listen(config.port, () => {
  console.log(`Lamma backend running: http://localhost:${config.port}`);
  console.log(`API: http://localhost:${config.port}/api/health`);
  // عنوان الجوالات على نفس الواي فاي (غرف اللعب)
  for (const list of Object.values(os.networkInterfaces())) {
    for (const a of list || []) {
      if ((a.family === 'IPv4' || a.family === 4) && !a.internal) console.log(`Phones (same Wi-Fi): http://${a.address}:${config.port}`);
    }
  }
}));
