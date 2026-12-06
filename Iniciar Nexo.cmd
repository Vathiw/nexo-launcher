@echo off
rem Inicia o Nexo em segundo plano (se ja estiver rodando, mostra/esconde a janela)
cd /d "%~dp0"
if not exist "node_modules\electron\dist\electron.exe" (
  echo Instalando dependencias...
  call npm install
  node node_modules\electron\install.js
)
start "" "%~dp0node_modules\electron\dist\electron.exe" "%~dp0."
