@echo off
rem Emergência: tira o Nexo do login, fecha o Nexo e abre o Explorer (barra de tarefas, Iniciar...)
reg delete "HKCU\Software\Microsoft\Windows NT\CurrentVersion\Winlogon" /v Shell /f >nul 2>&1
powershell -NoProfile -Command "Get-CimInstance Win32_Process -Filter \"Name='electron.exe'\" | Where-Object { $_.CommandLine -match 'NexoLauncher' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }"
rem avisa o Nexo para não reabrir sozinho quando o Explorer rodar os apps de inicialização
powershell -NoProfile -Command "[DateTimeOffset]::Now.ToUnixTimeMilliseconds() | Set-Content -NoNewline '%~dp0dados\pular-inicio-automatico.flag'"
start "" explorer.exe
