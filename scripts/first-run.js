'use strict';
// .env yo'q bo'lsa yaratadi va tasodifiy admin parolini qo'yadi (start.bat / start.sh chaqiradi).
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const root = path.join(__dirname, '..');
const env = path.join(root, '.env');
if (!fs.existsSync(env)) {
  const pw = crypto.randomBytes(9).toString('base64url');
  const txt = fs.readFileSync(path.join(root, '.env.example'), 'utf8').replace(/^ADMIN_PASSWORD=.*$/m, 'ADMIN_PASSWORD=' + pw);
  fs.writeFileSync(env, txt, { mode: 0o600 });
  console.log('\n========================================================');
  console.log(' Birinchi ishga tushirish. ADMIN KIRISHI:');
  console.log('   Manzil : http://localhost:3000/admin');
  console.log('   Email  : admin@texnoqurilma.uz');
  console.log('   Parol  : ' + pw + '   (.env faylida ham saqlangan)');
  console.log('========================================================\n');
}
