@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo Salvando backup do Nexo no GitHub...
git add -A
git commit -m "Backup %date% %time:~0,5%"
git push -u origin main
echo.
echo Pronto.
pause
