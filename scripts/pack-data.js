'use strict';
// Sayt ma'lumotlarini (baza + rasmlar) bitta arxivga yig'adi: texnoqurilma-data.tar.gz
// Ishlatish: npm run pack-data
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const out = path.join(root, 'texnoqurilma-data.tar.gz');
const items = ['data/shop.db', 'data/uploads'];
for (const it of items) {
  if (!fs.existsSync(path.join(root, it))) {
    console.error('Topilmadi: ' + it);
    process.exit(1);
  }
}
// Windows 10+ va Linux'da `tar` mavjud.
const r = spawnSync('tar', ['-czf', out, ...items], { cwd: root, stdio: 'inherit' });
if (r.error) {
  console.error('tar topilmadi. Arxivni qo\'lda yarating: tar -czf texnoqurilma-data.tar.gz data/shop.db data/uploads');
  process.exit(1);
}
if (r.status !== 0) process.exit(r.status || 1);
const mb = (fs.statSync(out).size / 1048576).toFixed(1);
console.log(`\nTayyor: ${out} (${mb} MB)`);
