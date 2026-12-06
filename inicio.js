// Início automático pelo Agendador de Tarefas (gatilho "ao fazer logon").
// Os itens normais de inicialização (chave Run) o Windows segura de propósito: o Nexo aparecia ~25 s depois
// da área de trabalho. A tarefa roda assim que o login termina. Não precisa de administrador.
// Se a tarefa não puder ser criada, main.js volta para o item de login comum.
const { execFile } = require('child_process');

const NOME = 'Nexo Launcher';

function powershell(script) {
  return new Promise(res => {
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')],
      { windowsHide: true, encoding: 'utf8', timeout: 30000 }, (e, out, err) => res({ ok: !e, out: (out || '').trim(), err: ((err || '') + (e ? ' ' + e.message : '')).trim() }));
  });
}
const aspas = s => "'" + String(s).replace(/'/g, "''") + "'";
const linhaArgs = args => args.map(a => (/\s/.test(a) ? `"${a}"` : a)).join(' ');

// estado atual: { existe, ligada, exe, args }
async function estado() {
  const r = await powershell(`$t = Get-ScheduledTask -TaskName ${aspas(NOME)} -ErrorAction SilentlyContinue
if (!$t) { 'nao' } else { @{ ligada = ($t.State -ne 'Disabled'); exe = $t.Actions[0].Execute; args = $t.Actions[0].Arguments } | ConvertTo-Json -Compress }`);
  if (!r.ok || r.out === 'nao' || !r.out) return { existe: false };
  try { return { existe: true, ...JSON.parse(r.out) }; } catch { return { existe: false }; }
}

// cria/atualiza a tarefa (prioridade normal e sem limite de tempo: o padrão do Agendador é "abaixo do normal" e matar após 72 h)
async function ligar(exe, args, pasta) {
  const r = await powershell(`$ErrorActionPreference = 'Stop'
$u = "$env:USERDOMAIN\\$env:USERNAME"
$a = New-ScheduledTaskAction -Execute ${aspas(exe)} -Argument ${aspas(linhaArgs(args))} -WorkingDirectory ${aspas(pasta)}
$g = New-ScheduledTaskTrigger -AtLogOn -User $u
$c = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit ([TimeSpan]::Zero) -Priority 4 -MultipleInstances IgnoreNew
$p = New-ScheduledTaskPrincipal -UserId $u -LogonType Interactive -RunLevel Limited
Register-ScheduledTask -TaskName ${aspas(NOME)} -Action $a -Trigger $g -Settings $c -Principal $p -Description 'Abre o Nexo logo no login (criado pelo próprio Nexo).' -Force | Out-Null
'ok'`);
  return { ok: r.ok && r.out.endsWith('ok'), erro: r.err };
}

async function desligar() {
  const r = await powershell(`Unregister-ScheduledTask -TaskName ${aspas(NOME)} -Confirm:$false -ErrorAction SilentlyContinue; 'ok'`);
  return r.ok;
}

module.exports = { NOME, estado, ligar, desligar, linhaArgs };
