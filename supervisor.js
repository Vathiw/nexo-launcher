// Supervisor do modo shell (roda como Node puro: ELECTRON_RUN_AS_NODE=1).
// - abre os apps de inicialização (o Explorer é quem fazia isso)
// - abre o Nexo e o reabre se ele cair
// - se cair 3x em 2 min, ou se você pedir "Voltar ao Windows": tira o Nexo do login e abre o Explorer
// - se o Nexo CONGELAR (parar de mandar o sinal de vida "vivo" a cada 5 s), ele é fechado e reaberto
const { spawn, execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const BASE = __dirname;
const DADOS = path.join(BASE, 'dados');
const ARQ_LOG = path.join(DADOS, 'supervisor.log');
const ARQ_VOLTAR = path.join(DADOS, 'voltar-ao-windows.flag');
const ARQ_PAUSA = path.join(DADOS, 'pular-inicio-automatico.flag'); // o Explorer não reabre o Nexo logo em seguida
const REG_WINLOGON = 'HKCU\\Software\\Microsoft\\Windows NT\\CurrentVersion\\Winlogon';
const ELECTRON = process.execPath;

fs.mkdirSync(DADOS, { recursive: true });
function log(m) { try { fs.appendFileSync(ARQ_LOG, `[${new Date().toLocaleString('pt-BR')}] ${m}\n`); } catch {} }

function tirarDoLogin() {
  try { execFileSync('reg.exe', ['delete', REG_WINLOGON, '/v', 'Shell', '/f'], { windowsHide: true, stdio: 'ignore' }); log('Nexo removido do login (Shell)'); }
  catch { log('Shell já não estava definido'); }
}
function abrirExplorer() {
  try { fs.writeFileSync(ARQ_PAUSA, String(Date.now())); } catch {}
  const p = spawn('explorer.exe', [], { detached: true, stdio: 'ignore' });
  p.unref();
  log('Explorer aberto');
}

function inicializacao() {
  const p = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(BASE, 'helpers', 'inicializacao.ps1')],
    { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  p.stdout.on('data', d => { out += d; });
  p.stderr.on('data', d => { out += d; });
  p.on('exit', c => log(`inicialização (código ${c}):\n${out.trim()}`));
}

// vigia de travamento (tempos menores com NEXO_TESTE_VIGIA=1, só para o autoteste)
const TESTE_VIGIA = process.env.NEXO_TESTE_VIGIA === '1';
const CARENCIA = TESTE_VIGIA ? 8000 : 60000;   // tempo para o Nexo abrir antes de cobrar o sinal
const LIMITE = TESTE_VIGIA ? 12000 : 45000;    // sem sinal por esse tempo = travado
let atual = null;
let ultimoTick = Date.now();
setInterval(() => {
  const agora = Date.now();
  // PC dormiu/hibernou: o relógio pulou; não conta como travamento
  if (agora - ultimoTick > 20000 && atual) atual.sinal = agora;
  ultimoTick = agora;
  if (!atual || atual.matando) return;
  if (agora - atual.t0 > CARENCIA && agora - atual.sinal > LIMITE) {
    atual.matando = true;
    log(`Nexo travado (sem sinal há ${Math.round((agora - atual.sinal) / 1000)}s): fechando para reabrir`);
    try { execFileSync('taskkill.exe', ['/pid', String(atual.pid), '/t', '/f'], { windowsHide: true, stdio: 'ignore' }); } catch (e) { log('taskkill falhou: ' + e.message); }
  }
}, 5000);

const quedas = [];
function abrirNexo() {
  try { fs.unlinkSync(ARQ_VOLTAR); } catch {}
  const t0 = Date.now();
  // tira a variável de vez: vazia ela ainda conta como "definida" e o Electron abriria como Node, sem janela
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  const n = spawn(ELECTRON, [BASE, '--shell-filho'], { stdio: ['ignore', 'pipe', 'ignore'], env });
  log(`Nexo aberto (pid ${n.pid})`);
  const estado = { pid: n.pid, t0, sinal: t0, matando: false };
  atual = estado;
  n.stdout.on('data', () => { estado.sinal = Date.now(); });
  n.on('error', e => { log('erro ao abrir o Nexo: ' + e.message); desistir(); });
  n.on('exit', code => {
    if (atual === estado) atual = null;
    if (fs.existsSync(ARQ_VOLTAR)) {
      try { fs.unlinkSync(ARQ_VOLTAR); } catch {}
      log('Voltar ao Windows pedido pelo usuário');
      tirarDoLogin(); abrirExplorer(); process.exit(0);
    }
    log(`Nexo fechou (código ${code}) após ${Math.round((Date.now() - t0) / 1000)}s`);
    const agora = Date.now();
    quedas.push(agora);
    while (quedas.length && agora - quedas[0] > 120000) quedas.shift();
    if (quedas.length >= 3) return desistir();
    setTimeout(abrirNexo, 1500);
  });
}
function desistir() {
  log('Nexo caiu demais: voltando ao Windows normal');
  tirarDoLogin(); abrirExplorer(); process.exit(1);
}

log('--- supervisor iniciado');
if (process.argv.includes('--teste')) { log('modo teste: só abre o Nexo'); abrirNexo(); }
else { abrirNexo(); setTimeout(inicializacao, 4000); }
