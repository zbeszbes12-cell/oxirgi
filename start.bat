@echo off
chcp 65001 >nul
where node >nul 2>nul || (echo Node.js topilmadi. https://nodejs.org saytidan 22.5 yoki yangisini o rnating. & pause & exit /b 1)
node scripts\first-run.js
start "" cmd /c "timeout /t 3 >nul & start http://localhost:3000"
node --disable-warning=ExperimentalWarning server.js
pause
