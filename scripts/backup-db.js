'use strict';
// Foydalanish: node scripts/backup-db.js
// Cron: 0 3 * * * cd /path/to/app && node scripts/backup-db.js
const path = require('path');
const cfg = require('../lib/config');
const Sec = require('../lib/security');

const dbPath = cfg.dbPath || path.join(__dirname, '..', 'data', 'shop.db');
const backupDir = cfg.backupDir || path.join(__dirname, '..', 'data', 'backups');
const dest = Sec.backupDatabase(dbPath, backupDir);
console.log('Backup:', dest);
