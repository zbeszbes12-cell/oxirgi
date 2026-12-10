#!/bin/sh
command -v node >/dev/null || { echo "Node.js 22.5+ kerak: https://nodejs.org"; exit 1; }
node scripts/first-run.js
echo "Sayt: http://localhost:3000   Admin: http://localhost:3000/admin"
node --disable-warning=ExperimentalWarning server.js
