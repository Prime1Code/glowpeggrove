@echo off
rem Version ueberall +1 (src/version.ts, Desktop-App, README-Eintrag), Editor-Exporte vorher importieren; baut, committet
rem und pusht nicht (tools\version-up.mjs). Aufruf: version-up.bat [relics.json skills.json mastery.json trails.json] ["was die Version bringt"]
rem Auch per Doppelklick oder indem man die Editor-Exporte auf die Datei zieht.
cd /d "%~dp0"
node tools\version-up.mjs %*
set RC=%ERRORLEVEL%
pause
exit /b %RC%
