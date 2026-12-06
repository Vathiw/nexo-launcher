// Nexo — launcher com widgets.
// Modos: "popup" (janela que abre com Ctrl+Space) e "desktop" (vira a área de trabalho, com dock/barra própria).
// Shell: o Windows abre o Nexo no lugar do Explorer (ver supervisor.js e LEIA-ME).
const { app, BrowserWindow, globalShortcut, ipcMain, screen, shell, clipboard, Tray, Menu, nativeImage } = require('electron');
const { spawn, execFile } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const BASE = __dirname;
const DADOS = path.join(BASE, 'dados');
const ICONES = path.join(DADOS, 'icones');
const ARQ_CONFIG = path.join(BASE, 'config.json');
const ARQ_APPS = path.join(DADOS, 'apps.json');
const ARQ_USO = path.join(DADOS, 'uso.json');
const ARQ_NOTA = path.join(DADOS, 'nota.txt');
const ARQ_CAPA = path.join(DADOS, 'capa.img');
const ARQ_FUNDO = path.join(DADOS, 'fundo-windows.jpg');
const ARQ_LOG = path.join(DADOS, 'nexo.log');
const ARQ_VOLTAR = path.join(DADOS, 'voltar-ao-windows.flag');
const ARQ_PAUSA = path.join(DADOS, 'pular-inicio-automatico.flag'); // escrito pela emergência
const VIA_LOGIN = process.argv.includes('--login');             // aberto pelo início automático do Windows
const SELFTEST = process.argv.includes('--selftest');
const ENTRADA_SHELL = process.argv.includes('--shell');        // chamado pelo Windows no login
const MODO_SHELL = process.argv.includes('--shell-filho');     // chamado pelo supervisor
const ARGS_LOGIN = [BASE, '--login'];
const REG_WINLOGON = 'HKCU\\Software\\Microsoft\\Windows NT\\CurrentVersion\\Winlogon';

fs.mkdirSync(ICONES, { recursive: true });

// Login com o Nexo como shell: deixa um supervisor (Node puro, ~25 MB) cuidando do Nexo e sai.
if (ENTRADA_SHELL) {
  const sup = spawn(process.execPath, [path.join(BASE, 'supervisor.js')], {
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, detached: true, stdio: 'ignore', windowsHide: true,
  });
  sup.unref();
  process.exit(0);
}

// ---------- log ----------
function log(...a) {
  const linha = `[${new Date().toLocaleString('pt-BR')}] ${a.map(x => typeof x === 'string' ? x : JSON.stringify(x)).join(' ')}\n`;
  try {
    if (fs.existsSync(ARQ_LOG) && fs.statSync(ARQ_LOG).size > 512 * 1024) fs.renameSync(ARQ_LOG, ARQ_LOG + '.old');
    fs.appendFileSync(ARQ_LOG, linha);
  } catch {}
  if (SELFTEST) process.stdout.write(linha);
}

// Saiu pela emergência? O Explorer, ao abrir, roda os apps de inicialização (inclusive o Nexo).
// Nesse caso o Nexo não reabre sozinho (só no próximo login de verdade).
if (VIA_LOGIN && fs.existsSync(ARQ_PAUSA)) {
  let t = 0;
  try { t = Number(fs.readFileSync(ARQ_PAUSA, 'utf8')) || 0; fs.unlinkSync(ARQ_PAUSA); } catch {}
  if (Date.now() - t < 10 * 60 * 1000) { log('início automático ignorado: acabou de voltar ao Windows pela emergência'); process.exit(0); }
}
// No modo shell quem abre o Nexo é o Winlogon (via supervisor). A tarefa de login roda mesmo assim:
// se abrisse outro Nexo, o do supervisor não pegaria a vaga e ele acharia que o Nexo caiu.
if (VIA_LOGIN) {
  let shellAtual = '';
  try { shellAtual = require('child_process').execFileSync('reg.exe', ['query', REG_WINLOGON, '/v', 'Shell'], { windowsHide: true, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }); } catch {}
  if (/NexoLauncher/i.test(shellAtual)) { log('início automático ignorado: o Nexo já é o shell (o supervisor abre)'); process.exit(0); }
}

// ---------- config ----------
const PADRAO = {
  modo: 'desktop',            // 'desktop' = área de trabalho | 'popup' = só a janela do Ctrl+Space
  barraWindows: 'esconder',   // no modo desktop: 'esconder' a barra de tarefas do Windows ou 'manter'
  fundo: '',                  // imagem de fundo; vazio = papel de parede atual do Windows
  atalho: 'Control+Space',
  cor: '#ff7a45',
  cidade: { nome: 'Lavras', lat: -21.2453, lon: -44.9997 },
  fixados: ['Explorador de Arquivos', 'Brave', 'Discord', 'Steam', 'Visual Studio Code', 'League of Legends', 'Bloco de notas'],
  esconderAoPerderFoco: true,
  aceleracaoGpu: false,
  teclaWin: true,             // tecla Win sozinha abre o Nexo (Win+algo continua normal; em tela cheia a Win funciona como sempre)
  dockFlutuante: true,        // modo desktop: mouse na borda de baixo do monitor mostra o dock por cima das janelas
  iniciarComWindows: true,    // abre no login (tarefa agendada "Nexo Launcher"; ver inicio.js)
  buscaMonitor: 'secundario', // modo desktop c/ 2+ monitores: onde o Ctrl+Space abre a busca: 'secundario' | 'mouse' | 'principal'
};
function lerJson(arq, padrao) {
  try { return JSON.parse(fs.readFileSync(arq, 'utf8').replace(/^\uFEFF/, '')); } catch { return padrao; }
}
function salvarJson(arq, obj) { fs.writeFileSync(arq, JSON.stringify(obj, null, 2)); }
let config = { ...PADRAO, ...lerJson(ARQ_CONFIG, {}) };
if (!fs.existsSync(ARQ_CONFIG)) salvarJson(ARQ_CONFIG, config);
const DESKTOP = MODO_SHELL || config.modo === 'desktop';
const w32 = DESKTOP ? require('./win32.js') : null;
const w32sempre = () => w32 || require('./win32.js');

if (!config.aceleracaoGpu) {
  app.disableHardwareAcceleration();
  // Sem 'in-process-gpu' de propósito: com ele uma falha do compositor (ex.: IDXGISwapChain::ResizeBuffers)
  // congelava o Nexo inteiro. Num processo próprio, o Chromium só reinicia a GPU. Custa ~1 processo a mais.
}
app.commandLine.appendSwitch('renderer-process-limit', '1');
// No popup a janela some quando não está em uso; no desktop deixamos o Chromium detectar quando está coberta (para de desenhar)
app.commandLine.appendSwitch('disable-features', DESKTOP ? 'SpareRendererForSitePerProcess' : 'SpareRendererForSitePerProcess,CalculateNativeWinOcclusion');

if (!SELFTEST && !app.requestSingleInstanceLock()) { app.quit(); process.exit(0); }

let win = null;
let hwnd = 0;
let tray = null;
let apps = lerJson(ARQ_APPS, []);
let uso = lerJson(ARQ_USO, {});
let mostradoEm = 0;
let visivel = false;     // popup: janela aberta | desktop: área de trabalho visível (não coberta)
let elevado = false;     // desktop: trazida para frente com Ctrl+Space
let anterior = 0;        // desktop: janela que estava em foco antes do Ctrl+Space

// ---------- apps (Menu Iniciar) ----------
let indexando = null;
function indexarApps() {
  if (indexando) return indexando;
  const t0 = Date.now();
  indexando = new Promise(resolve => {
    const ps = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File',
      path.join(BASE, 'helpers', 'apps.ps1'), '-Out', ARQ_APPS, '-IconDir', ICONES], { windowsHide: true });
    let err = '';
    ps.stderr.on('data', d => { err += d; });
    ps.on('exit', code => {
      indexando = null;
      const novos = lerJson(ARQ_APPS, null);
      if (code === 0 && Array.isArray(novos)) {
        apps = novos;
        log(`apps indexados: ${apps.length} em ${Date.now() - t0}ms`);
        enviar('apps', apps);
      } else log('erro ao indexar apps', code, err.slice(0, 500));
      resolve(apps);
    });
  });
  return indexando;
}

// ---------- sensores (mídia + GPU) num PowerShell que só vive enquanto é útil ----------
let sensores = null;
let matarSensores = null;
function garantirSensores() {
  clearTimeout(matarSensores);
  if (sensores) { sensores.stdin.write('retomar\n'); return; }
  const t0 = Date.now();
  sensores = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File',
    path.join(BASE, 'helpers', 'sensores.ps1'), '-Capa', ARQ_CAPA], { windowsHide: true });
  let buf = '';
  sensores.stdout.on('data', d => {
    buf += d.toString('utf8');
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const l = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
      if (!l) continue;
      let ev; try { ev = JSON.parse(l); } catch { continue; }
      if (ev.tipo === 'pronto') log(`sensores prontos em ${Date.now() - t0}ms (gpu: ${ev.gpu})`);
      else if (ev.tipo === 'midia') { ultimaMidia = ev; enviar('midia', { ...ev, capaUrl: ev.capa ? urlArquivo(ARQ_CAPA) + '?' + ev.capa : null }); }
      else if (ev.tipo === 'gpu') { ultimaGpu = ev.valor; enviar('gpu', ev.valor); }
    }
  });
  sensores.stderr.on('data', d => log('sensores stderr:', d.toString().slice(0, 300)));
  sensores.on('exit', c => { log('sensores encerrados', c); sensores = null; });
}
function pausarSensores() {
  if (!sensores) return;
  sensores.stdin.write('pausar\n');
  clearTimeout(matarSensores);
  matarSensores = setTimeout(() => { if (sensores && !visivel) { sensores.stdin.write('sair\n'); } }, 5 * 60 * 1000);
}
let ultimaMidia = null, ultimaGpu = null;

// ---------- sistema (CPU, RAM, disco) ----------
let cpuAnterior = os.cpus();
function lerSistema() {
  const agora = os.cpus();
  let ocioso = 0, total = 0;
  agora.forEach((c, i) => {
    const a = cpuAnterior[i].times, b = c.times;
    const t = (b.user - a.user) + (b.nice - a.nice) + (b.sys - a.sys) + (b.idle - a.idle) + (b.irq - a.irq);
    total += t; ocioso += b.idle - a.idle;
  });
  cpuAnterior = agora;
  const ramTotal = os.totalmem(), ramLivre = os.freemem();
  let disco = null;
  try { const s = fs.statfsSync('C:\\'); disco = { total: s.blocks * s.bsize, livre: s.bavail * s.bsize }; } catch {}
  return {
    cpu: total ? Math.round(100 * (1 - ocioso / total)) : 0,
    ram: { usada: ramTotal - ramLivre, total: ramTotal },
    disco,
    uptime: os.uptime(),
  };
}
let timerSistema = null;
function iniciarSistema() {
  clearInterval(timerSistema);
  cpuAnterior = os.cpus();
  setTimeout(() => enviar('sistema', lerSistema()), 400);
  timerSistema = setInterval(() => enviar('sistema', lerSistema()), 2000);
}

// ---------- clima (Open-Meteo, sem chave) ----------
let clima = null, climaEm = 0;
async function atualizarClima(forcar) {
  if (!forcar && clima && Date.now() - climaEm < 15 * 60 * 1000) { enviar('clima', clima); return clima; }
  const c = config.cidade || PADRAO.cidade;
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${c.lat}&longitude=${c.lon}` +
    '&current=temperature_2m,apparent_temperature,weather_code,is_day,relative_humidity_2m' +
    '&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=1';
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(8000) });
    const j = await r.json();
    clima = {
      cidade: c.nome,
      temp: Math.round(j.current.temperature_2m),
      sensacao: Math.round(j.current.apparent_temperature),
      codigo: j.current.weather_code,
      dia: j.current.is_day === 1,
      umidade: j.current.relative_humidity_2m,
      max: Math.round(j.daily.temperature_2m_max[0]),
      min: Math.round(j.daily.temperature_2m_min[0]),
      chuva: j.daily.precipitation_probability_max ? j.daily.precipitation_probability_max[0] : null,
    };
    climaEm = Date.now();
    enviar('clima', clima);
  } catch (e) { log('clima falhou:', e.message); }
  return clima;
}

// ---------- abrir coisas ----------
function destacado(cmd, args) {
  const p = spawn(cmd, args, { detached: true, stdio: 'ignore', windowsHide: false });
  p.on('error', e => log('falha ao abrir', cmd, args, e.message));
  p.unref();
}
function abrir(alvo) {
  if (!alvo) return;
  const v = alvo.valor;
  switch (alvo.tipo) {
    // ShellExecute direto (funciona também sem o Explorer como shell)
    case 'app': abrirNoShell('shell:AppsFolder\\' + v); break;
    case 'url':
      if (/^shell:/i.test(v)) abrirNoShell(v);
      else shell.openExternal(v);
      break;
    case 'exe': destacado(v, []); break;
    case 'pasta': shell.openPath(app.getPath(v)); break;
    case 'caminho': shell.openPath(v.replace(/%(\w+)%/g, (_, n) => process.env[n] || '')); break;
    case 'acao': acao(v); return;
  }
  log('abriu', alvo.tipo, v);
}
// ShellExecute direto: o shell.openExternal do Electron estragava o "shell:AppsFolder" e falhava sempre
function abrirNoShell(alvo) {
  let r = 0;
  try { r = w32sempre().abrirShell(alvo); } catch (e) { log('ShellExecute erro:', e.message); }
  if (r > 32) return true;
  log('ShellExecute falhou', r, alvo);
  // no modo shell, chamar o explorer.exe levantaria o Windows inteiro (barra, Iniciar...)
  if (!MODO_SHELL) destacado('explorer.exe', [alvo]);
  return false;
}
const reg = (...args) => new Promise(res => execFile('reg.exe', args, { windowsHide: true }, (e, out) => res(e ? null : out)));
const linhaShell = () => `"${process.execPath}" "${BASE}" --shell`;
async function shellNoLogin() {
  const out = await reg('query', REG_WINLOGON, '/v', 'Shell');
  return !!out && out.includes('--shell');
}
async function definirShell(ligar) {
  if (ligar) await reg('add', REG_WINLOGON, '/v', 'Shell', '/t', 'REG_SZ', '/d', linhaShell(), '/f');
  else await reg('delete', REG_WINLOGON, '/v', 'Shell', '/f');
  const ok = (await shellNoLogin()) === ligar;
  log(`shell no login ${ligar ? 'ligado' : 'desligado'}: ${ok ? 'ok' : 'FALHOU'}`);
  return ok;
}
function mudarModo(modo) {
  config.modo = modo;
  salvarJson(ARQ_CONFIG, config);
  log('mudando para o modo', modo); // o início automático é conferido ao reabrir (definirInicio)
  app.relaunch({ args: [BASE] });
  app.quit();
}
async function acao(nome) {
  switch (nome) {
    case 'bloquear': destacado('rundll32.exe', ['user32.dll,LockWorkStation']); break;
    case 'suspender': destacado('rundll32.exe', ['powrprof.dll,SetSuspendState', '0,1,0']); break;
    case 'reiniciar': destacado('shutdown.exe', ['/r', '/t', '0']); break;
    case 'desligar': destacado('shutdown.exe', ['/s', '/t', '0']); break;
    case 'sair-conta': destacado('shutdown.exe', ['/l']); break;
    case 'gerenciador': destacado('taskmgr.exe', []); break;
    case 'icones': spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(BASE, 'helpers', 'icones.ps1')], { windowsHide: true }); break;
    case 'reindexar': indexarApps(); break;
    case 'config': shell.openPath(ARQ_CONFIG); break;
    case 'modo-desktop': mudarModo('desktop'); break;
    case 'modo-popup': mudarModo('popup'); break;
    case 'barra': alternarBarraWindows(); break;
    case 'shell-ligar': await definirShell(true); enviarModo(); break;
    case 'shell-desligar': await definirShell(false); enviarModo(); break;
    case 'voltar-windows': await voltarAoWindows(); break;
    case 'elevar': if (DESKTOP && !elevado) elevar(); break;
    case 'volume-mais': w32sempre().teclaMidia(0xAF, 5); break;   // +10%
    case 'volume-menos': w32sempre().teclaMidia(0xAE, 5); break;  // -10%
    case 'mudo': w32sempre().teclaMidia(0xAD); break;
    case 'tela-principal': log('telas: só a principal', w32sempre().topologiaTelas('principal')); break;
    case 'telas-estender': log('telas: estender', w32sempre().topologiaTelas('estender')); break;
    default:
      if (/^audio:/.test(nome)) definirAudio(nome.slice(6));
      break;
    case 'sair':
      if (MODO_SHELL) await voltarAoWindows(); else app.quit();
      break;
  }
}
// Sai do modo shell agora: tira o Nexo do login, e o supervisor abre o Explorer quando o Nexo fechar.
async function voltarAoWindows() {
  await definirShell(false);
  if (MODO_SHELL) {
    fs.writeFileSync(ARQ_VOLTAR, String(Date.now()));
    app.quit();
  } else if (!w32.explorerEhShell()) destacado('explorer.exe', []);
}

// ---------- janela ----------
const urlArquivo = p => 'file:///' + p.replace(/\\/g, '/');
const CANAIS_BUSCA2 = ['apps', 'sistema', 'gpu', 'midia', 'clima', 'janelas'];
function enviar(canal, dados) {
  if (win && !win.isDestroyed()) win.webContents.send(canal, dados);
  if (busca2 && !busca2.isDestroyed() && CANAIS_BUSCA2.includes(canal)) busca2.webContents.send(canal, dados);
}
// mudou o dock (fixar/tirar/reordenar): todas as janelas do Nexo redesenham
function avisarFixados() {
  for (const wc of [win, busca2, ...[...docks.values()].map(k => k.win)]) {
    if (wc && !wc.isDestroyed()) wc.webContents.send('fixados', config.fixados);
  }
}

function estadoUi(paraBusca2) {
  return {
    config, apps, uso, nota: lerNota(), icones: urlArquivo(ICONES) + '/', audios, recentes: pastasRecentes(),
    modo: paraBusca2 ? { desktop: false } : { desktop: DESKTOP, shell: MODO_SHELL, barraOculta: barraOculta(), fundo: urlFundo() },
  };
}

// ---------- busca no monitor extra ----------
// Modo desktop com 2+ monitores: o Ctrl+Space abre uma janela de busca (igual à do modo popup)
// no monitor extra, em vez de trazer a tela principal para frente.
let busca2 = null, hwndBusca2 = 0, busca2Em = 0;
function monitorDaBusca() {
  if (!DESKTOP || config.buscaMonitor === 'principal') return null;
  const prim = screen.getPrimaryDisplay();
  const extras = screen.getAllDisplays().filter(d => d.id !== prim.id);
  if (!extras.length) return null;
  if (config.buscaMonitor === 'mouse') {
    const d = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
    return d.id === prim.id ? null : d;
  }
  return extras.sort((a, b) => a.bounds.x - b.bounds.x || a.bounds.y - b.bounds.y)[0];
}
function criarBusca2() {
  busca2 = new BrowserWindow({
    width: 880, height: 660, show: false, frame: false, transparent: true, resizable: false,
    skipTaskbar: true, alwaysOnTop: true, hasShadow: false, fullscreenable: false, maximizable: false, minimizable: false,
    backgroundColor: '#00000000', title: 'Nexo — busca',
    webPreferences: { preload: path.join(BASE, 'preload.js'), contextIsolation: true, sandbox: true, spellcheck: false },
  });
  hwndBusca2 = Number(busca2.getNativeWindowHandle().readBigInt64LE(0));
  busca2.setAlwaysOnTop(true, 'pop-up-menu');
  busca2.loadFile(path.join(BASE, 'ui', 'index.html'));
  busca2.on('blur', () => { if (!SELFTEST && Date.now() - busca2Em > 250) esconderBusca2(); });
  busca2.on('close', e => { if (!app.sair) { e.preventDefault(); esconderBusca2(); } });
  return new Promise(r => busca2.webContents.once('did-finish-load', r));
}
const busca2Visivel = () => !!busca2 && !busca2.isDestroyed() && busca2.isVisible();
let timerBusca2 = null;
async function mostrarBusca2(d) {
  clearTimeout(timerBusca2);
  if (!busca2 || busca2.isDestroyed()) await criarBusca2();
  listarAudios();
  const [w, h] = busca2.getSize(), wa = d.workArea;
  busca2.setPosition(Math.round(wa.x + (wa.width - w) / 2), Math.round(wa.y + (wa.height - h) / 2.3));
  busca2Em = Date.now();
  busca2.webContents.send('mostrar', estadoUi(true));
  if (ultimaMidia) busca2.webContents.send('midia', { ...ultimaMidia, capaUrl: ultimaMidia.capa ? urlArquivo(ARQ_CAPA) + '?' + ultimaMidia.capa : null });
  if (ultimaGpu !== null) busca2.webContents.send('gpu', ultimaGpu);
  if (clima) busca2.webContents.send('clima', clima);
  busca2.show(); busca2.focus();
  w32.ativar(hwndBusca2);
  iniciarSistema(); garantirSensores(); atualizarClima();
  log('busca no monitor', d.bounds.x + ',' + d.bounds.y);
}
function esconderBusca2() {
  if (!busca2Visivel()) return;
  clearTimeout(timerBusca2);
  timerBusca2 = setTimeout(liberarBusca2, 5 * 60 * 1000); // 5 min sem uso: fecha e devolve a memória
  busca2.hide();
  busca2.webContents.send('escondido');
  if (!visivel) { clearInterval(timerSistema); pausarSensores(); } // a tela principal está coberta: nada mais usa os sensores
}
function liberarBusca2() {
  if (!busca2 || busca2.isDestroyed() || busca2.isVisible()) return;
  busca2.destroy(); busca2 = null; hwndBusca2 = 0;
  log('busca do monitor extra fechada (sem uso há 5 min)');
}
const daBusca2 = e => !!busca2 && !busca2.isDestroyed() && e.sender === busca2.webContents;
const doDock = e => [...docks.values()].find(k => !k.win.isDestroyed() && e.sender === k.win.webContents) || null;

// ---------- extras da busca: saídas de áudio e pastas recentes ----------
let audios = [], audiosEm = 0;
function listarAudios(forcar) {
  if (!forcar && Date.now() - audiosEm < 2 * 60 * 1000) return;
  audiosEm = Date.now();
  execFile('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(BASE, 'helpers', 'audio.ps1')],
    { windowsHide: true, encoding: 'utf8', timeout: 15000 }, (e, out) => {
      if (e) { log('saídas de áudio:', e.message.slice(0, 200)); return; }
      try { const l = JSON.parse(out.trim()); audios = Array.isArray(l) ? l : [l]; enviarAuxiliares('audios', audios); } catch {}
    });
}
function definirAudio(id) {
  const alvo = audios.find(a => a.id === id);
  execFile('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(BASE, 'helpers', 'audio.ps1'), '-Definir', id],
    { windowsHide: true, timeout: 15000 }, e => { log('saída de áudio:', alvo ? alvo.nome : id, e ? 'FALHOU ' + e.message.slice(0, 200) : 'ok'); listarAudios(true); });
}
function enviarAuxiliares(canal, dados) {
  for (const wc of [win, busca2]) if (wc && !wc.isDestroyed()) wc.webContents.send(canal, dados);
}
// pastas recentes: atalhos em Recent (se o Windows estiver registrando) + Acesso Rápido do Explorer
// (fixadas e frequentes). Lido em segundo plano; a busca usa a última lista.
let recentes = [], recentesEm = 0, lendoRecentes = false;
function pastasRecentes() {
  if (!lendoRecentes && Date.now() - recentesEm > 60 * 1000) atualizarRecentes();
  return recentes;
}
function atualizarRecentes() {
  lendoRecentes = true; recentesEm = Date.now();
  const vistos = new Set(), lista = [];
  const add = (caminho, nome, origem) => {
    if (!caminho || vistos.has(caminho.toLowerCase()) || lista.length >= 15) return;
    vistos.add(caminho.toLowerCase());
    lista.push({ nome: nome || path.basename(caminho) || caminho, caminho, origem });
  };
  const dir = path.join(process.env.APPDATA || '', 'Microsoft', 'Windows', 'Recent');
  try {
    const lnks = fs.readdirSync(dir).filter(n => /\.lnk$/i.test(n))
      .map(n => { try { return { n, t: fs.statSync(path.join(dir, n)).mtimeMs }; } catch { return null; } })
      .filter(Boolean).sort((a, b) => b.t - a.t).slice(0, 80);
    for (const { n } of lnks) {
      let alvo = '';
      try { alvo = shell.readShortcutLink(path.join(dir, n)).target; } catch { continue; }
      try { if (alvo && fs.statSync(alvo).isDirectory()) add(alvo, null, 'recente'); } catch {}
    }
  } catch (e) { log('pastas recentes:', e.message); }
  const ps = "[Console]::OutputEncoding=[Text.Encoding]::UTF8; $s=New-Object -ComObject Shell.Application; " +
    "@($s.Namespace('shell:::{679f85cb-0220-4080-b29b-5540cc05aab6}').Items() | Where-Object { $_.IsFolder -and $_.Path -match '^[A-Za-z]:[^:]' } | " +
    "ForEach-Object { [pscustomobject]@{ nome = $_.Name; caminho = $_.Path } }) | ConvertTo-Json -Compress";
  execFile('powershell.exe', ['-NoProfile', '-Command', ps], { windowsHide: true, encoding: 'utf8', timeout: 15000 }, (e, out) => {
    if (e) log('acesso rápido:', e.message.slice(0, 200));
    else try { const l = JSON.parse(out.trim() || '[]'); for (const x of Array.isArray(l) ? l : [l]) add(x.caminho, x.nome, 'rapido'); } catch {}
    lendoRecentes = false;
    if (JSON.stringify(lista) !== JSON.stringify(recentes)) { recentes = lista; enviarAuxiliares('recentes', recentes); }
  });
}
async function enviarModo() {
  enviar('modo', { desktop: DESKTOP, shell: MODO_SHELL, barraOculta: barraOculta(), shellNoLogin: await shellNoLogin(), fundo: urlFundo() });
  enviarSecundarias('modo', { fundo: urlFundo(), cor: config.cor });
}

function criarJanela() {
  if (DESKTOP) return criarDesktop();
  win = new BrowserWindow({
    width: 880, height: 660, show: false, frame: false, transparent: true, resizable: false,
    skipTaskbar: true, alwaysOnTop: true, hasShadow: false, fullscreenable: false, maximizable: false,
    backgroundColor: '#00000000', title: 'Nexo',
    webPreferences: { preload: path.join(BASE, 'preload.js'), contextIsolation: true, sandbox: true, spellcheck: false },
  });
  win.setAlwaysOnTop(true, 'pop-up-menu');
  win.loadFile(path.join(BASE, 'ui', 'index.html'));
  win.on('blur', () => {
    if (!SELFTEST && config.esconderAoPerderFoco && Date.now() - mostradoEm > 250) esconder();
  });
  win.on('close', e => { if (!app.sair) { e.preventDefault(); esconder(); } });
}

// ---------- modo área de trabalho ----------
function urlFundo() {
  if (config.fundo && fs.existsSync(config.fundo)) return urlArquivo(config.fundo);
  return fs.existsSync(ARQ_FUNDO) ? urlArquivo(ARQ_FUNDO) + '?' + fs.statSync(ARQ_FUNDO).mtimeMs : '';
}
function copiarPapelDeParede() { // a imagem que o Windows está mostrando agora
  const cand = [path.join(process.env.APPDATA || '', 'Microsoft', 'Windows', 'Themes', 'TranscodedWallpaper')];
  for (const c of cand) {
    try {
      if (fs.existsSync(c) && (!fs.existsSync(ARQ_FUNDO) || fs.statSync(c).mtimeMs > fs.statSync(ARQ_FUNDO).mtimeMs)) fs.copyFileSync(c, ARQ_FUNDO);
      return;
    } catch (e) { log('papel de parede:', e.message); }
  }
}

// tela cheia de verdade (sem moldura, cantos retos, sem borda) no monitor dado
function cobrir(w, h, bounds, quieto) {
  const fis = screen.dipToScreenRect(null, bounds);
  let vis = null;
  try { vis = w32.cobrirMonitor(h, fis); } catch (e) { log('cobrirMonitor', e.message); w.setBounds(bounds); }
  if (!quieto && vis && (vis.x !== fis.x || vis.y !== fis.y || vis.width !== fis.width || vis.height !== fis.height)) log('AVISO tela não ficou exata', fis, vis);
  return vis;
}

function criarDesktop() {
  copiarPapelDeParede();
  const d = screen.getPrimaryDisplay().bounds;
  win = new BrowserWindow({
    x: d.x, y: d.y, width: d.width, height: d.height, show: false, frame: false, transparent: false,
    thickFrame: false, roundedCorners: false, resizable: false, movable: false, minimizable: false, maximizable: false, fullscreenable: false,
    skipTaskbar: true, hasShadow: false, backgroundColor: '#0d0e13', title: 'Nexo',
    webPreferences: { preload: path.join(BASE, 'preload.js'), contextIsolation: true, sandbox: true, spellcheck: false, backgroundThrottling: true },
  });
  hwnd = Number(win.getNativeWindowHandle().readBigInt64LE(0));
  // Mantém a janela sempre no fundo (como a área de trabalho), a não ser quando chamada com Ctrl+Space
  win.loadFile(path.join(BASE, 'ui', 'index.html'), { query: { modo: 'desktop' } });
  win.once('ready-to-show', () => {
    win.showInactive();
    const vis = cobrir(win, hwnd, screen.getPrimaryDisplay().bounds);
    w32.paraOFundo(hwnd);
    // só depois de mostrada e posicionada: segura a janela no fundo (como a área de trabalho),
    // a não ser quando chamada com Ctrl+Space. Ligado antes disso, atrapalhava a criação (x=8, invisível).
    win.hookWindowMessage(0x0046 /* WM_WINDOWPOSCHANGING */, (_w, l) => { if (!elevado) { try { w32.forcarFundo(l); } catch (e) { log('forcarFundo', e.message); } } });
    log('desktop pronto', vis, 'visível', win.isVisible());
    if (MODO_SHELL) log('SetShellWindow:', w32.virarShell(hwnd));
    mostrar(true);
  });
  win.on('minimize', () => setTimeout(() => win.restore(), 50)); // Win+D e afins
  win.on('hide', () => { log('tela principal escondida (evento hide)'); setTimeout(() => { if (!app.sair) win.showInactive(); }, 50); });
  win.on('blur', () => { if (elevado && Date.now() - mostradoEm > 250) abaixar(false); });
  win.on('close', e => { if (!app.sair) e.preventDefault(); });
  screen.on('display-metrics-changed', () => { const b = screen.getPrimaryDisplay().bounds; cobrir(win, hwnd, b); if (barraOcultaPorNos) w32.esconderBarra(screen.getPrimaryDisplay()); sincronizarMonitores(); });
  screen.on('display-added', () => setTimeout(sincronizarMonitores, 500));
  screen.on('display-removed', () => setTimeout(sincronizarMonitores, 500));
  win.webContents.once('did-finish-load', sincronizarMonitores);

  // vigia: coberta por janelas? (pausa sensores) / janelas abertas para o dock / barra do Windows reapareceu?
  setInterval(vigiar, 1000);
}

// ---------- dock flutuante ----------
// Mouse parado na borda de baixo de um monitor (~0,15 s) => o dock sobe por cima das janelas (estilo Mac).
// Some quando o mouse sai. Não aparece com jogo/vídeo em tela cheia, nem quando o dock do Nexo já está à vista.
const docks = new Map(); // display.id -> { win, display, aberto, pronto, tam, foraDesde, usadoEm }
const bordaDesde = new Map();
const algumDockAberto = () => [...docks.values()].some(k => k.aberto);
const ALTURA_PADRAO_DOCK = 130;
function criarDock(d) {
  const w = new BrowserWindow({
    x: d.bounds.x, y: d.bounds.y + d.bounds.height - ALTURA_PADRAO_DOCK, width: Math.min(900, d.bounds.width), height: ALTURA_PADRAO_DOCK,
    show: false, frame: false, transparent: true, resizable: false, movable: false, minimizable: false, maximizable: false,
    fullscreenable: false, skipTaskbar: true, alwaysOnTop: true, focusable: false, hasShadow: false,
    backgroundColor: '#00000000', title: 'Nexo — dock',
    webPreferences: { preload: path.join(BASE, 'preload.js'), contextIsolation: true, sandbox: true, spellcheck: false },
  });
  w.setAlwaysOnTop(true, 'pop-up-menu');
  const k = { win: w, display: d, aberto: false, pronto: false, tam: null, foraDesde: 0, usadoEm: Date.now() };
  docks.set(d.id, k);
  w.loadFile(path.join(BASE, 'ui', 'index.html'), { query: { modo: 'dock' } });
  w.webContents.once('did-finish-load', () => { k.pronto = true; if (k.querAbrir) abrirDock(d); });
  w.on('close', e => { if (!app.sair && !k.removendo) e.preventDefault(); });
  return k;
}
function posicionarDock(k) {
  if (!k.tam || k.win.isDestroyed()) return;
  const b = k.display.bounds, w = Math.min(k.tam.w, b.width), h = Math.min(k.tam.h, 400);
  k.win.setBounds({ x: Math.round(b.x + (b.width - w) / 2), y: b.y + b.height - h, width: w, height: h });
}
function abrirDock(d) {
  const k = docks.get(d.id) || criarDock(d);
  k.display = d;
  if (!k.pronto) { k.querAbrir = true; return; }
  k.querAbrir = false;
  if (k.aberto) return;
  k.aberto = true; k.foraDesde = 0; k.usadoEm = Date.now();
  posicionarDock(k);
  atualizarJanelas(true);
  k.win.showInactive();
  k.win.moveTop();
  k.win.webContents.send('dock-abrir');
}
function fecharDock(k) {
  if (!k.aberto) return;
  k.aberto = false; k.usadoEm = Date.now();
  if (k.win.isDestroyed()) return;
  k.win.webContents.send('dock-fechar');
  setTimeout(() => { if (!k.aberto && !k.win.isDestroyed()) k.win.hide(); }, 220); // depois da animação de descer
}
function fecharDocks() { for (const k of docks.values()) fecharDock(k); bordaDesde.clear(); }
function liberarDock(k) {
  k.removendo = true;
  if (!k.win.isDestroyed()) k.win.destroy();
  docks.delete(k.display.id);
}
// o dock do próprio Nexo (no fundo) está escondido atrás de janelas nesse monitor?
function dockDoNexoCoberto(d) {
  const faixa = screen.dipToScreenRect(null, { x: d.bounds.x, y: d.bounds.y + d.bounds.height - 100, width: d.bounds.width, height: 100 });
  if (d.id === screen.getPrimaryDisplay().id) return !elevado && w32.coberta(hwnd, faixa, 0.15);
  const s = secundarias.get(d.id);
  return !s || w32.coberta(s.hwnd, faixa, 0.15);
}
let vigiaMousePausado = false; // só o autoteste pausa
function vigiarMouse() {
  if (vigiaMousePausado) return;
  if (modoJogo || elevado || busca2Visivel()) { if (algumDockAberto()) fecharDocks(); return; }
  const p = screen.getCursorScreenPoint(), agora = Date.now();
  for (const d of screen.getAllDisplays()) {
    const b = d.bounds, k = docks.get(d.id);
    const naBorda = p.x >= b.x && p.x < b.x + b.width && p.y >= b.y + b.height - 2 && p.y < b.y + b.height;
    if (k && k.aberto) {
      const r = k.win.getBounds();
      const dentro = p.x >= r.x - 24 && p.x < r.x + r.width + 24 && p.y >= r.y + 30 && p.y < b.y + b.height; // 30 px de cima = espaço das dicas
      if (dentro || naBorda) k.foraDesde = 0;
      else if (!k.foraDesde) k.foraDesde = agora;
      else if (agora - k.foraDesde > 450) fecharDock(k);
    } else if (naBorda) {
      if (!bordaDesde.get(d.id)) bordaDesde.set(d.id, agora);
      else if (agora - bordaDesde.get(d.id) >= 150 && dockDoNexoCoberto(d)) { bordaDesde.set(d.id, 0); abrirDock(d); }
    } else bordaDesde.delete(d.id);
  }
}

// ---------- tecla Win ----------
// Processo à parte (helpers/teclawin.js) segura o gancho de teclado; aqui só recebemos "win".
let teclaWin = null, quedasTeclaWin = 0;
function iniciarTeclaWin(argsTeste = []) {
  if (config.teclaWin === false) return;
  const p = spawn(process.execPath, [path.join(BASE, 'helpers', 'teclawin.js'), String(process.pid), ...argsTeste],
    { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  teclaWin = p;
  let buf = '';
  p.stdout.on('data', d => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const l = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
      if (l === 'pronto') log('tecla Win: pronta');
      else if (l === 'win') { log('tecla Win'); alternar(); }
    }
  });
  p.stderr.on('data', d => log('tecla Win erro:', d.toString().slice(0, 300)));
  p.on('exit', c => {
    if (teclaWin === p) teclaWin = null;
    if (app.sair || p.parado) return;
    log('tecla Win: processo saiu', c);
    if (++quedasTeclaWin <= 3) setTimeout(() => iniciarTeclaWin(argsTeste), 2000);
  });
}
function pararTeclaWin() { if (teclaWin) { teclaWin.parado = true; teclaWin.kill(); teclaWin = null; } }

// ---------- monitores extras ----------
// Cada monitor além do principal ganha uma janela leve (papel de parede + relógio + janelas daquele monitor).
// Sem isso, no modo shell (sem Explorer) os outros monitores ficariam pretos.
const secundarias = new Map(); // display.id -> { win, hwnd, display, coberta }
function criarSecundaria(d) {
  const w = new BrowserWindow({
    x: d.bounds.x, y: d.bounds.y, width: d.bounds.width, height: d.bounds.height, show: false, frame: false,
    thickFrame: false, roundedCorners: false, resizable: false, movable: false, minimizable: false, maximizable: false, fullscreenable: false,
    skipTaskbar: true, hasShadow: false, backgroundColor: '#0d0e13', title: 'Nexo',
    webPreferences: { preload: path.join(BASE, 'preload.js'), contextIsolation: true, sandbox: true, spellcheck: false, backgroundThrottling: true },
  });
  const s = { win: w, hwnd: Number(w.getNativeWindowHandle().readBigInt64LE(0)), display: d, coberta: false, pronta: false };
  secundarias.set(d.id, s);
  w.loadFile(path.join(BASE, 'ui', 'secundario.html'));
  w.once('ready-to-show', () => {
    w.showInactive();
    cobrir(w, s.hwnd, s.display.bounds);
    w32.paraOFundo(s.hwnd);
    // sempre no fundo (a secundária nunca é "elevada")
    w.hookWindowMessage(0x0046 /* WM_WINDOWPOSCHANGING */, (_w, l) => { try { w32.forcarFundo(l); } catch (e) { log('forcarFundo 2', e.message); } });
    s.pronta = true;
    w.webContents.send('modo', { fundo: urlFundo(), cor: config.cor });
    atualizarJanelas(true);
    log('monitor extra pronto', w32.areaVisivel(s.hwnd));
  });
  w.on('minimize', () => setTimeout(() => { if (!w.isDestroyed()) w.restore(); }, 50));
  w.on('hide', () => setTimeout(() => { if (!app.sair && !w.isDestroyed()) w.showInactive(); }, 50));
  w.on('close', e => { if (!app.sair && !s.removendo) e.preventDefault(); });
}
function sincronizarMonitores() {
  if (!DESKTOP || !win || win.isDestroyed()) return;
  const prim = screen.getPrimaryDisplay();
  const extras = screen.getAllDisplays().filter(d => d.id !== prim.id);
  for (const [id, s] of secundarias) {
    const d = extras.find(x => x.id === id);
    if (!d) { s.removendo = true; if (!s.win.isDestroyed()) s.win.destroy(); secundarias.delete(id); log('monitor saiu', id); }
    else if (JSON.stringify(d.bounds) !== JSON.stringify(s.display.bounds)) { s.display = d; cobrir(s.win, s.hwnd, d.bounds); }
  }
  for (const d of extras) if (!secundarias.has(d.id)) criarSecundaria(d);
}
function enviarSecundarias(canal, dados) {
  for (const s of secundarias.values()) if (s.pronta && !s.win.isDestroyed()) s.win.webContents.send(canal, typeof dados === 'function' ? dados(s) : dados);
}
// em qual monitor (display.id do Electron) a janela está
function displayDaJanela(j) {
  if (!j.monitor) return screen.getPrimaryDisplay().id;
  try { return screen.getDisplayMatching(screen.screenToDipRect(null, j.monitor)).id; } catch { return screen.getPrimaryDisplay().id; }
}

let ultimaLista = '';
const iconesExe = new Map();
async function iconeExe(exe) {
  if (!exe) return '';
  if (iconesExe.has(exe)) return iconesExe.get(exe);
  let url = '';
  try { url = (await app.getFileIcon(exe, { size: 'large' })).toDataURL(); } catch {}
  iconesExe.set(exe, url);
  return url;
}
async function atualizarJanelas(forcar) {
  const lista = w32.janelasDaBarra();
  const fg = w32.foreground();
  const chave = JSON.stringify(lista) + fg;
  if (!forcar && chave === ultimaLista) return;
  ultimaLista = chave;
  // ordem estável (por hwnd de chegada), não por z-order, para o dock não ficar pulando
  ordemJanelas = ordemJanelas.filter(h => lista.some(j => j.hwnd === h));
  for (const j of lista) if (!ordemJanelas.includes(j.hwnd)) ordemJanelas.push(j.hwnd);
  const ordenada = ordemJanelas.map(h => lista.find(j => j.hwnd === h));
  for (const j of ordenada) { j.icone = await iconeExe(j.exe); j.ativa = j.hwnd === fg; j.app = w32.nomeExe(j.exe); j.tela = displayDaJanela(j); }
  enviar('janelas', ordenada); // o principal mostra todas (como a barra do Windows)
  const primId = screen.getPrimaryDisplay().id;
  for (const k of docks.values()) if (k.pronto && !k.win.isDestroyed()) k.win.webContents.send('janelas', k.display.id === primId ? ordenada : ordenada.filter(j => j.tela === k.display.id));
  enviarSecundarias('janelas', s => ordenada.filter(j => j.tela === s.display.id));
}
let ordemJanelas = [];

let ticks = 0;
let modoJogo = null; // { titulo, exe } do jogo/vídeo em tela cheia em foco
// Rede de segurança: a tela do Nexo nunca pode sumir. Se ficar escondida ou deformada
// (já aconteceu: escondida com 0 x 32761 px), volta para o lugar e registra como estava.
function conferirTela(w, h, bounds, nome, noFundo) {
  if (!w || w.isDestroyed() || !h) return;
  const e = w32.estadoJanela(h), m = screen.dipToScreenRect(null, bounds);
  const ok = e.vis && !e.min && e.r && e.r.x === m.x && e.r.y === m.y && e.r.r === m.x + m.width && e.r.b === m.y + m.height;
  if (ok) { w.__consertando = 0; return; }
  if ((w.__consertando = (w.__consertando || 0) + 1) <= 3) log(`AVISO ${nome} sumiu/deformou: consertando`, JSON.stringify(e), 'elevado', elevado);
  w32.mostrarSemFoco(h);
  cobrir(w, h, bounds, w.__consertando > 3);
  if (noFundo) w32.paraOFundo(h);
}
function vigiar() {
  if (!win || win.isDestroyed()) return;
  ticks++;
  if (!SELFTEST) {
    conferirTela(win, hwnd, screen.getPrimaryDisplay().bounds, 'tela principal', !elevado);
    for (const s of secundarias.values()) if (s.pronta) conferirTela(s.win, s.hwnd, s.display.bounds, 'tela ' + s.display.bounds.x, true);
  }
  // modo jogo: tela cheia de outro programa em foco => solta o Ctrl+Space (no Valorant é agachar+pular)
  // e o Nexo não aparece por cima (dock flutuante e busca ficam quietos)
  const jogo = w32.telaCheiaEmFoco();
  if (!!jogo !== !!modoJogo) {
    modoJogo = jogo;
    if (jogo) { if (atalhoAtual) globalShortcut.unregister(atalhoAtual); fecharDocks(); log('modo jogo: ligado', jogo.exe, jogo.titulo.slice(0, 60)); }
    else { atalhoAtual = registrarAtalho(); log('modo jogo: desligado'); }
  }
  const d = screen.getPrimaryDisplay().bounds;
  const coberta = !elevado && w32.coberta(hwnd, d);
  if (coberta && visivel) { visivel = false; clearInterval(timerSistema); pausarSensores(); enviar('escondido'); log('desktop coberto'); }
  else if (!coberta && !visivel) { visivel = true; iniciarSistema(); garantirSensores(); atualizarClima(); enviar('descoberto'); }
  for (const s of secundarias.values()) {
    if (!s.pronta || s.win.isDestroyed()) continue;
    const cob = w32.coberta(s.hwnd, s.display.bounds);
    if (cob !== s.coberta) { s.coberta = cob; s.win.webContents.send(cob ? 'escondido' : 'descoberto'); }
  }
  if (visivel || ticks % 3 === 0 || algumDockAberto()) atualizarJanelas();
  for (const k of docks.values()) if (!k.aberto && Date.now() - k.usadoEm > 5 * 60 * 1000) liberarDock(k);
  if (barraOcultaPorNos && ticks % 3 === 0 && w32.barraVisivel()) w32.esconderBarra(screen.getPrimaryDisplay());
}

// barra de tarefas do Windows
let barraOcultaPorNos = false;
const barraOculta = () => DESKTOP && (MODO_SHELL || barraOcultaPorNos);
function aplicarBarraWindows() {
  if (!DESKTOP || MODO_SHELL || SELFTEST) return;
  if (config.barraWindows === 'esconder') barraOcultaPorNos = w32.esconderBarra(screen.getPrimaryDisplay());
  else if (barraOcultaPorNos) { w32.mostrarBarra(); barraOcultaPorNos = false; }
}
function alternarBarraWindows() {
  if (MODO_SHELL) return;
  config.barraWindows = config.barraWindows === 'esconder' ? 'manter' : 'esconder';
  salvarJson(ARQ_CONFIG, config);
  aplicarBarraWindows();
  enviarModo();
}
function restaurarTudo() {
  if (barraOcultaPorNos) { try { w32.mostrarBarra(); } catch {} barraOcultaPorNos = false; }
}

function elevar() {
  listarAudios();
  anterior = w32.foreground();
  elevado = true;
  mostradoEm = Date.now();
  win.show(); win.moveTop(); win.focus();
  w32.ativar(hwnd);
  if (!visivel) { visivel = true; iniciarSistema(); garantirSensores(); atualizarClima(); }
  enviar('foco');
  atualizarJanelas(true);
}
function abaixar(devolverFoco) {
  if (!elevado) return;
  elevado = false;
  w32.paraOFundo(hwnd);
  if (devolverFoco && anterior && anterior !== hwnd) w32.ativar(anterior);
  enviar('desfoco');
}

// ---------- popup ----------
function posicionar() {
  const d = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  const [w, h] = win.getSize();
  const wa = d.workArea;
  win.setPosition(Math.round(wa.x + (wa.width - w) / 2), Math.round(wa.y + (wa.height - h) / 2.3));
}

function mostrar(semFoco) {
  if (!win) return;
  log('mostrar');
  if (!DESKTOP) posicionar();
  mostradoEm = Date.now();
  visivel = true;
  if (!DESKTOP) { if (semFoco) win.showInactive(); else { win.show(); win.focus(); } }
  enviar('mostrar', estadoUi());
  if (ultimaMidia) enviar('midia', { ...ultimaMidia, capaUrl: ultimaMidia.capa ? urlArquivo(ARQ_CAPA) + '?' + ultimaMidia.capa : null });
  if (ultimaGpu !== null) enviar('gpu', ultimaGpu);
  iniciarSistema();
  garantirSensores();
  atualizarClima();
  if (DESKTOP) { enviarModo(); atualizarJanelas(true); }
}
function esconder() {
  if (DESKTOP) return abaixar(true);
  if (!win || !visivel) return;
  log('esconder');
  visivel = false;
  win.hide();
  enviar('escondido');
  clearInterval(timerSistema);
  pausarSensores();
}
// abre (sem fechar se já estiver aberta): usado pelo botão "Buscar no PC" do Stream Deck
function abrirBusca() {
  if (!DESKTOP) return visivel ? win.focus() : mostrar();
  const d = monitorDaBusca();
  if (d) return mostrarBusca2(d);
  if (!elevado) elevar();
}
const alternar = () => {
  if (DESKTOP) {
    if (busca2Visivel()) return esconderBusca2();
    const d = elevado ? null : monitorDaBusca();
    if (d) return mostrarBusca2(d);
    return elevado ? abaixar(true) : elevar();
  }
  return visivel ? esconder() : mostrar();
};

function lerNota() { try { return fs.readFileSync(ARQ_NOTA, 'utf8'); } catch { return ''; } }

// ---------- IPC ----------
ipcMain.handle('estado', e => estadoUi(daBusca2(e) || !!doDock(e)));
ipcMain.on('abrir', (e, item) => {
  if (!item || !item.alvo) return;
  const chave = item.tipo === 'cmd' ? 'cmd:' + item.nome : item.id;
  if (chave && item.alvo.tipo !== 'acao') { uso[chave] = (uso[chave] || 0) + 1; salvarJson(ARQ_USO, uso); }
  const fica = item.alvo.tipo === 'acao' && /^(volume-|mudo$)/.test(item.alvo.valor); // volume: dá para apertar várias vezes
  if (doDock(e)) { /* dock flutuante: continua aberto enquanto o mouse estiver nele */ }
  else if (daBusca2(e)) { if (item.alvo.valor !== 'sair' && !fica) esconderBusca2(); }
  else if (item.alvo.tipo !== 'acao') { if (DESKTOP) abaixar(false); else esconder(); }
  else if (!DESKTOP && item.alvo.valor !== 'sair') esconder();
  abrir(item.alvo);
});
ipcMain.on('copiar', (_, texto) => { clipboard.writeText(String(texto)); });
ipcMain.on('esconder', e => { log('esconder pedido por', doDock(e) ? 'dock flutuante' : daBusca2(e) ? 'busca2' : 'tela principal', 'elevado', elevado); const k = doDock(e); if (k) fecharDock(k); else if (daBusca2(e)) esconderBusca2(); else esconder(); });
ipcMain.on('dock-tamanho', (e, t) => { const k = doDock(e); if (k && t && t.w > 0 && t.h > 0) { k.tam = { w: Math.ceil(t.w), h: Math.ceil(t.h) }; posicionarDock(k); } });
ipcMain.on('midia', (_, cmd) => { if (sensores && ['play', 'proxima', 'anterior'].includes(cmd)) sensores.stdin.write(cmd + '\n'); });
ipcMain.on('nota', (_, texto) => { try { fs.writeFileSync(ARQ_NOTA, String(texto).slice(0, 20000)); } catch {} });
const ACOES_UI = ['elevar', 'bloquear', 'suspender', 'reiniciar', 'desligar', 'sair-conta', 'gerenciador', 'modo-desktop', 'modo-popup', 'barra', 'shell-ligar', 'shell-desligar', 'voltar-windows', 'sair', 'config'];
ipcMain.on('acao', (_, nome) => { if (ACOES_UI.includes(nome)) { log('ação', nome); acao(nome); } });
ipcMain.on('janela', (e, p) => {
  if (!DESKTOP || !p || typeof p.hwnd !== 'number') return;
  if (daBusca2(e)) esconderBusca2();
  if (elevado && !doDock(e)) { elevado = false; w32.paraOFundo(hwnd); enviar('desfoco'); }
  if (p.acao === 'alternar') w32.alternarJanela(p.hwnd);
  else if (p.acao === 'ativar') w32.ativar(p.hwnd); // da busca: vai para a janela (sem minimizar se já estiver nela)
  else if (p.acao === 'fechar') w32.fechar(p.hwnd);
  setTimeout(() => atualizarJanelas(true), 150);
});
// dock editado (nova ordem / itens removidos)
ipcMain.handle('fixados', (_, lista) => {
  if (!Array.isArray(lista)) return config.fixados;
  config.fixados = [...new Set(lista.filter(n => typeof n === 'string' && n.length > 0 && n.length < 200))].slice(0, 40);
  salvarJson(ARQ_CONFIG, config);
  log('dock editado:', config.fixados);
  setTimeout(avisarFixados, 0);
  return config.fixados;
});
ipcMain.handle('fixar', (_, nome) => {
  const f = new Set(config.fixados || []);
  f.has(nome) ? f.delete(nome) : f.add(nome);
  config.fixados = [...f];
  salvarJson(ARQ_CONFIG, config);
  setTimeout(avisarFixados, 0);
  return config.fixados;
});

// ---------- bandeja ----------
function criarBandeja() {
  const img = nativeImage.createFromPath(path.join(BASE, 'ui', 'icone.png')).resize({ width: 16, height: 16 });
  tray = new Tray(img);
  tray.setToolTip(`Nexo — ${config.atalho.replace('Control', 'Ctrl')}`);
  const login = () => config.iniciarComWindows !== false;
  const montar = () => tray.setContextMenu(Menu.buildFromTemplate([
    { label: DESKTOP ? 'Buscar (trazer para frente)' : 'Abrir Nexo', click: () => (DESKTOP ? elevar() : mostrar()) },
    { label: 'Recarregar lista de apps', click: () => indexarApps() },
    { label: 'Editar configuração', click: () => shell.openPath(ARQ_CONFIG) },
    { type: 'separator' },
    { label: 'Modo área de trabalho', type: 'radio', checked: DESKTOP, click: () => { if (!DESKTOP) mudarModo('desktop'); } },
    { label: 'Modo popup (Ctrl+Space)', type: 'radio', checked: !DESKTOP, click: () => { if (DESKTOP) mudarModo('popup'); } },
    { label: 'Iniciar com o Windows', type: 'checkbox', checked: login(), click: m => {
      config.iniciarComWindows = m.checked; salvarJson(ARQ_CONFIG, config);
      definirInicio(m.checked).then(montar);
    } },
    { type: 'separator' },
    { label: 'Sair', click: () => app.quit() },
  ]));
  montar();
  tray.on('click', () => alternar());
}

// ---------- atalhos ----------
function registrarAtalho() {
  const tentativas = [config.atalho, 'Control+Alt+Space'];
  for (const a of tentativas) {
    try {
      if (globalShortcut.register(a, alternar)) { log('atalho registrado:', a); return a; }
      log('atalho ocupado:', a);
    } catch (e) { log('atalho inválido:', a, e.message); }
  }
  return null;
}

let atalhoAtual = null;
app.on('second-instance', (_e, argv) => {
  if (argv.includes('--login')) return; // tarefa de login com o Nexo já aberto: não faz nada
  return argv.includes('--buscar') ? abrirBusca() : alternar();
});

// ---------- início automático ----------
// Tarefa agendada "ao fazer logon" (inicio.js): abre logo no login. A chave Run do Windows atrasava ~25 s.
// Se a tarefa falhar, usa o item de login comum. Nunca os dois (abriria duas vezes).
const inicio = require('./inicio.js');
async function definirInicio(ligar) {
  const item = on => app.setLoginItemSettings({ openAtLogin: on, path: process.execPath, args: ARGS_LOGIN });
  if (!ligar) { await inicio.desligar(); item(false); log('início automático: desligado'); return; }
  const e = await inicio.estado();
  if (!(e.existe && e.ligada && e.exe === process.execPath && e.args === inicio.linhaArgs(ARGS_LOGIN))) {
    const r = await inicio.ligar(process.execPath, ARGS_LOGIN, BASE);
    if (!r.ok) { log('início automático: tarefa agendada falhou, usando o item de login:', (r.erro || '').slice(0, 300)); item(true); return; }
    log('início automático: tarefa agendada criada/atualizada');
  }
  item(false);
}
app.on('before-quit', () => { app.sair = true; pararTeclaWin(); restaurarTudo(); if (sensores) sensores.stdin.write('sair\n'); });
app.on('will-quit', () => globalShortcut.unregisterAll());
app.on('window-all-closed', e => e.preventDefault());
process.on('exit', restaurarTudo);
process.on('uncaughtException', e => { log('ERRO não tratado:', e.stack || e.message); });
app.on('render-process-gone', (_e, wc, d) => log('AVISO tela interna caiu:', wc.getTitle(), d.reason, d.exitCode));
app.on('child-process-gone', (_e, d) => log('AVISO processo interno caiu:', d.type, d.reason, d.exitCode));
// lentidão: o processo principal ficou preso (sem responder) por mais de 0,3 s?
{ let ult = Date.now(); setInterval(() => { const atraso = Date.now() - ult - 500; ult = Date.now(); if (atraso > 300) log(`AVISO Nexo ficou preso ${atraso} ms`); }, 500); }

app.whenReady().then(async () => {
  log(`Nexo iniciado (electron ${process.versions.electron}, modo ${MODO_SHELL ? 'shell' : DESKTOP ? 'desktop' : 'popup'}, gpu ${config.aceleracaoGpu ? 'on' : 'off'})`);
  criarJanela();
  // modo área de trabalho = tela principal: abre sozinho no login (no modo shell quem abre é o Winlogon)
  // (confere 20 s depois, para não disputar CPU com o próprio login)
  if (DESKTOP && !MODO_SHELL && !SELFTEST) setTimeout(() => definirInicio(config.iniciarComWindows !== false), 20000);
  const atalho = atalhoAtual = registrarAtalho();
  if (MODO_SHELL) {
    // emergência: Ctrl+Alt+Shift+W volta para o Windows normal
    globalShortcut.register('Control+Alt+Shift+W', () => voltarAoWindows());
  }
  if (MODO_SHELL) {
    // sinal de vida para o supervisor: se parar (Nexo congelado), ele reinicia o Nexo
    setInterval(() => { try { process.stdout.write('vivo\n'); } catch {} }, 5000);
    const congelar = Number(process.env.NEXO_TESTE_CONGELAR || 0); // só para testar o supervisor
    if (congelar) setTimeout(() => { log('TESTE: congelando de propósito'); for (;;) {} }, congelar * 1000);
  }
  if (DESKTOP && config.dockFlutuante !== false) setInterval(vigiarMouse, 100);
  if (!SELFTEST) {
    iniciarTeclaWin();
    setTimeout(listarAudios, 20000);
    aplicarBarraWindows();
    try { criarBandeja(); } catch (e) { log('sem bandeja:', e.message); }
    setTimeout(indexarApps, apps.length ? 15000 : 0);
    setInterval(indexarApps, 6 * 3600 * 1000);
  } else {
    require(DESKTOP ? './testes/selftest-desktop.js' : './testes/selftest.js')({ app, win, BASE, indexarApps, mostrar, esconder, atualizarClima, globalShortcut, atalho, log, abrir,
      DESKTOP, elevar, abaixar, w32, hwnd: () => hwnd, atualizarJanelas, secundarias,
      alternar, busca2: () => busca2, hwndBusca2: () => hwndBusca2, monitorDaBusca, liberarBusca2, iniciarTeclaWin, pararTeclaWin,
      abrirDock, fecharDocks, docks, dockDoNexoCoberto, pausarVigiaMouse: v => { vigiaMousePausado = v; }, abrirBusca, modoJogo: () => modoJogo,
      estado: () => ({ apps, ultimaMidia, ultimaGpu, clima, elevado, visivel }) });
  }
});
