@echo off
setlocal
cd /d "%~dp0"
if not exist node_modules\miniflare\package.json (
    call npm ci --no-fund --no-audit
    if errorlevel 1 goto done
)
node scripts\local.mjs
:done
pause
