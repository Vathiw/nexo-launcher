@echo off
chcp 65001 >nul
rem Liga o Nexo no lugar do Explorer e sai da conta. Ao entrar de novo, o Nexo é a tela principal.
echo.
echo  TESTE DO MODO SHELL (Nexo no lugar do Windows)
echo  -----------------------------------------------
echo  Vai sair da sua conta agora (salve o que estiver aberto).
echo.
echo  Para voltar ao Windows normal depois:
echo    1) Ctrl+Alt+Shift+W, ou
echo    2) menu do Nexo (engrenagem) ^> Voltar ao Windows, ou
echo    3) Ctrl+Alt+Del ^> Gerenciador de Tarefas ^> Executar nova tarefa ^>
echo       "%~dp0Voltar ao Windows (emergencia).cmd"
echo  Se o Nexo cair 3 vezes seguidas, o Windows volta sozinho.
echo.
choice /c SN /m "Continuar"
if errorlevel 2 exit /b
set "B=%~dp0"
set "B=%B:~0,-1%"
reg add "HKCU\Software\Microsoft\Windows NT\CurrentVersion\Winlogon" /v Shell /t REG_SZ /d "\"%B%\node_modules\electron\dist\electron.exe\" \"%B%\" --shell" /f >nul
reg query "HKCU\Software\Microsoft\Windows NT\CurrentVersion\Winlogon" /v Shell
timeout /t 3 >nul
shutdown /l
