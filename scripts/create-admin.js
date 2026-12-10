'use strict';
// Foydalanish: node scripts/create-admin.js <email> <parol>
const { db } = require('../lib/db');
const { hashPassword } = require('../lib/util');
const [email, password] = process.argv.slice(2);
if (!email || !password || password.length < 8) {
  console.error('Foydalanish: node scripts/create-admin.js <email> <parol (kamida 8 belgi)>');
  process.exit(1);
}
db.prepare('INSERT INTO admins(email,pass_hash) VALUES(?,?) ON CONFLICT(email) DO UPDATE SET pass_hash=excluded.pass_hash')
  .run(email.toLowerCase(), hashPassword(password));
db.prepare('DELETE FROM sessions').run(); // eski sessiyalarni yopamiz
console.log('Tayyor:', email.toLowerCase());
