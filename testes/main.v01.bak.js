// Nexo — launcher com widgets. Ctrl+Space mostra/esconde.
const { app, BrowserWindow, globalShortcut, ipcMain, screen, shell, clipboard, Tray, Menu, nativeImage } = require('electron');
const { spawn } = require('child_process');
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
const ARQ_LOG = path.join(DADOS, 'nexo.log');
const SELFTEST = process.argv.includes('--selftest');

fs.mkdirSync(ICONES, { recursive: true });

// ---------- log ----------
function log(...a) {
  const linha = `[${new Date().toLocaleString('pt-BR')}] ${a.map(x => typeof x === 'string' ? x : JSON.stringify(x)).join(' ')}\n`;
  try {
    if (fs.existsSync(ARQ_LOG) && fs.statSync(ARQ_LOG).size > 512 * 1024) fs.renameSync(ARQ_LOG, ARQ_LOG + '.old');
    fs.appendFileSync(ARQ_LOG, linha);
  } catch {}
  if (SELFTEST) process.stdout.write(linha);
}

// ---------- config ----------
const PADRAO = {
  atalho: 'Control+Space',
  cor: '#ff7a45',
  cidade: { nome: 'Lavras', lat: -21.2453, lon: -44.9997 },
  fixados: ['Explorador de Arquivos', 'Brave', 'Discord', 'Steam', 'Visual Studio Code', 'League of Legends', 'Bloco de notas'],
  esconderAoPerderFoco: true,
  aceleracaoGpu: false,
};
function lerJson(arq, padrao) {
  try { return JSON.parse(fs.readFileSync(arq, 'utf8').replace(/^\uFEFF/, '')); } catch { return padrao; }
}
function salvarJson(arq, obj) { fs.writeFileSync(arq, JSON.stringify(obj, null, 2)); }
let config = { ...PADRAO, ...lerJson(ARQ_CONFIG, {}) };
if (!fs.existsSync(ARQ_CONFIG)) salvarJson(ARQ_CONFIG, config);

// Janela pequena e simples: sem aceleração de GPU economiza um processo inteiro (~40 MB)
if (!config.aceleracaoGpu) {
  app.disableHardwareAcceleration();
  app.commandLine.appendSwitch('in-process-gpu'); // sem GPU, o compositor roda no processo principal (um processo a menos)
}
app.commandLine.appendSwitch('renderer-process-limit', '1');
app.commandLine.appendSwitch('disable-features', 'SpareRendererForSitePerProcess,CalculateNativeWinOcclusion');

if (!SELFTEST && !app.requestSingleInstanceLock()) { app.quit(); process.exit(0); }

let win = null;
let tray = null;
let apps = lerJson(ARQ_APPS, []);
let uso = lerJson(ARQ_USO, {});
let mostradoEm = 0;
let visivel = false;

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
    case 'app': destacado('explorer.exe', ['shell:AppsFolder\\' + v]); break;
    case 'url':
      if (/^shell:/i.test(v)) destacado('explorer.exe', [v]);
      else shell.openExternal(v);
      break;
    case 'exe': destacado(v, []); break;
    case 'pasta': shell.openPath(app.getPath(v)); break;
    case 'caminho': shell.openPath(v.replace(/%(\w+)%/g, (_, n) => process.env[n] || '')); break;
    case 'acao': acao(v); return;
  }
  log('abriu', alvo.tipo, v);
}
function acao(nome) {
  switch (nome) {
    case 'bloquear': destacado('rundll32.exe', ['user32.dll,LockWorkStation']); break;
    case 'icones': spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(BASE, 'helpers', 'icones.ps1')], { windowsHide: true }); break;
    case 'reindexar': indexarApps(); break;
    case 'config': shell.openPath(ARQ_CONFIG); break;
    case 'sair': app.quit(); break;
  }
}

// ---------- janela ----------
const urlArquivo = p => 'file:///' + p.replace(/\\/g, '/');
function enviar(canal, dados) { if (win && !win.isDestroyed()) win.webContents.send(canal, dados); }

function criarJanela() {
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

function posicionar() {
  const d = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  const [w, h] = win.getSize();
  const wa = d.workArea;
  win.setPosition(Math.round(wa.x + (wa.width - w) / 2), Math.round(wa.y + (wa.height - h) / 2.3));
}

function mostrar(semFoco) {
  if (!win) return;
  log('mostrar');
  posicionar();
  mostradoEm = Date.now();
  visivel = true;
  if (semFoco) win.showInactive(); else { win.show(); win.focus(); }
  enviar('mostrar', { config, apps, uso, nota: lerNota(), icones: urlArquivo(ICONES) + '/' });
  if (ultimaMidia) enviar('midia', { ...ultimaMidia, capaUrl: ultimaMidia.capa ? urlArquivo(ARQ_CAPA) + '?' + ultimaMidia.capa : null });
  if (ultimaGpu !== null) enviar('gpu', ultimaGpu);
  iniciarSistema();
  garantirSensores();
  atualizarClima();
}
function esconder() {
  if (!win || !visivel) return;
  log('esconder');
  visivel = false;
  win.hide();
  enviar('escondido');
  clearInterval(timerSistema);
  pausarSensores();
}
const alternar = () => (visivel ? esconder() : mostrar());

function lerNota() { try { return fs.readFileSync(ARQ_NOTA, 'utf8'); } catch { return ''; } }

// ---------- IPC ----------
ipcMain.handle('estado', () => ({ config, apps, uso, nota: lerNota(), icones: urlArquivo(ICONES) + '/' }));
ipcMain.on('abrir', (_, item) => {
  if (!item || !item.alvo) return;
  const chave = item.tipo === 'cmd' ? 'cmd:' + item.nome : item.id;
  if (chave && item.alvo.tipo !== 'acao') { uso[chave] = (uso[chave] || 0) + 1; salvarJson(ARQ_USO, uso); }
  if (item.alvo.tipo !== 'acao' || item.alvo.valor !== 'sair') esconder();
  abrir(item.alvo);
});
ipcMain.on('copiar', (_, texto) => { clipboard.writeText(String(texto)); });
ipcMain.on('esconder', () => esconder());
ipcMain.on('midia', (_, cmd) => { if (sensores && ['play', 'proxima', 'anterior'].includes(cmd)) sensores.stdin.write(cmd + '\n'); });
ipcMain.on('nota', (_, texto) => { try { fs.writeFileSync(ARQ_NOTA, String(texto).slice(0, 20000)); } catch {} });
ipcMain.handle('fixar', (_, nome) => {
  const f = new Set(config.fixados || []);
  f.has(nome) ? f.delete(nome) : f.add(nome);
  config.fixados = [...f];
  salvarJson(ARQ_CONFIG, config);
  return config.fixados;
});

// ---------- bandeja ----------
function criarBandeja() {
  const img = nativeImage.createFromPath(path.join(BASE, 'ui', 'icone.png')).resize({ width: 16, height: 16 });
  tray = new Tray(img);
  tray.setToolTip(`Nexo — ${config.atalho.replace('Control', 'Ctrl')}`);
  const login = () => app.getLoginItemSettings({ path: process.execPath, args: [BASE] }).openAtLogin;
  const montar = () => tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Abrir Nexo', click: () => mostrar() },
    { label: 'Recarregar lista de apps', click: () => indexarApps() },
    { label: 'Editar configuração', click: () => shell.openPath(ARQ_CONFIG) },
    { type: 'separator' },
    { label: 'Iniciar com o Windows', type: 'checkbox', checked: login(), click: m => {
      app.setLoginItemSettings({ openAtLogin: m.checked, path: process.execPath, args: [BASE] }); montar();
    } },
    { type: 'separator' },
    { label: 'Sair', click: () => app.quit() },
  ]));
  montar();
  tray.on('click', () => alternar());
}

// ---------- atalho ----------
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

app.on('second-instance', () => alternar());
app.on('before-quit', () => { app.sair = true; if (sensores) sensores.stdin.write('sair\n'); });
app.on('will-quit', () => globalShortcut.unregisterAll());
app.on('window-all-closed', e => e.preventDefault());

app.whenReady().then(async () => {
  log(`Nexo iniciado (electron ${process.versions.electron}, gpu ${config.aceleracaoGpu ? 'on' : 'off'})`);
  criarJanela();
  const atalho = registrarAtalho();
  if (!SELFTEST) {
    criarBandeja();
    // reindexa em segundo plano (ícones ficam em cache) e de 6 em 6 horas
    setTimeout(indexarApps, apps.length ? 15000 : 0);
    setInterval(indexarApps, 6 * 3600 * 1000);
  } else {
    require('./testes/selftest.js')({ app, win, BASE, indexarApps, mostrar, esconder, atualizarClima, globalShortcut, atalho, log, abrir,
      estado: () => ({ apps, ultimaMidia, ultimaGpu, clima }) });
  }
});
