@echo off
rem Neuer Build der Desktop-App: Version +1, bauen, Commit "Build N: ...", Push auf master (tools\new-build.mjs).
rem Aufruf: build-desktop.bat ["was der Build bringt"]  (oder per Doppelklick)
cd /d "%~dp0"
node tools\new-build.mjs desktop %*
set RC=%ERRORLEVEL%
pause
exit /b %RC%
