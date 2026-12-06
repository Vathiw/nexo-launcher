// Chamadas diretas ao Windows (user32/dwmapi/kernel32) via koffi — sem compilar nada.
// Usado pelo modo área de trabalho / shell: janelas abertas, z-order, barra de tarefas, área de trabalho.
const koffi = require('koffi');
const path = require('path');

const user32 = koffi.load('user32.dll');
const dwm = koffi.load('dwmapi.dll');
const k32 = koffi.load('kernel32.dll');
const sh32 = koffi.load('shell32.dll');

const EnumProc = koffi.proto('bool __stdcall NexoEnumProc(intptr_t hwnd, intptr_t lp)');
const f = {
  EnumWindows: user32.func('bool __stdcall EnumWindows(NexoEnumProc *cb, intptr_t lp)'),
  EnumChildWindows: user32.func('bool __stdcall EnumChildWindows(intptr_t parent, NexoEnumProc *cb, intptr_t lp)'),
  IsWindowVisible: user32.func('bool __stdcall IsWindowVisible(intptr_t hwnd)'),
  IsWindow: user32.func('bool __stdcall IsWindow(intptr_t hwnd)'),
  IsIconic: user32.func('bool __stdcall IsIconic(intptr_t hwnd)'),
  IsZoomed: user32.func('bool __stdcall IsZoomed(intptr_t hwnd)'),
  GetWindowTextW: user32.func('int __stdcall GetWindowTextW(intptr_t hwnd, _Out_ void *buf, int max)'),
  GetClassNameW: user32.func('int __stdcall GetClassNameW(intptr_t hwnd, _Out_ void *buf, int max)'),
  GetWindow: user32.func('intptr_t __stdcall GetWindow(intptr_t hwnd, uint32_t cmd)'),
  GetWindowLongPtrW: user32.func('intptr_t __stdcall GetWindowLongPtrW(intptr_t hwnd, int idx)'),
  SetWindowLongPtrW: user32.func('intptr_t __stdcall SetWindowLongPtrW(intptr_t hwnd, int idx, intptr_t v)'),
  GetWindowThreadProcessId: user32.func('uint32_t __stdcall GetWindowThreadProcessId(intptr_t hwnd, _Out_ void *pid)'),
  GetWindowRect: user32.func('bool __stdcall GetWindowRect(intptr_t hwnd, _Out_ void *rect)'),
  GetForegroundWindow: user32.func('intptr_t __stdcall GetForegroundWindow()'),
  SetForegroundWindow: user32.func('bool __stdcall SetForegroundWindow(intptr_t hwnd)'),
  SwitchToThisWindow: user32.func('void __stdcall SwitchToThisWindow(intptr_t hwnd, bool alt)'),
  ShowWindow: user32.func('bool __stdcall ShowWindow(intptr_t hwnd, int cmd)'),
  SetWindowPos: user32.func('bool __stdcall SetWindowPos(intptr_t hwnd, intptr_t after, int x, int y, int cx, int cy, uint32_t flags)'),
  PostMessageW: user32.func('bool __stdcall PostMessageW(intptr_t hwnd, uint32_t msg, uintptr_t w, intptr_t l)'),
  FindWindowW: user32.func('intptr_t __stdcall FindWindowW(str16 cls, str16 title)'),
  FindWindowExW: user32.func('intptr_t __stdcall FindWindowExW(intptr_t parent, intptr_t after, str16 cls, str16 title)'),
  SystemParametersInfoW: user32.func('bool __stdcall SystemParametersInfoW(uint32_t action, uint32_t param, void *pv, uint32_t ini)'),
  MonitorFromWindow: user32.func('intptr_t __stdcall MonitorFromWindow(intptr_t hwnd, uint32_t flags)'),
  GetMonitorInfoW: user32.func('bool __stdcall GetMonitorInfoW(intptr_t mon, _Inout_ void *info)'),
  keybd_event: user32.func('void __stdcall keybd_event(uint8_t vk, uint8_t scan, uint32_t flags, uintptr_t extra)'),
  AttachThreadInput: user32.func('bool __stdcall AttachThreadInput(uint32_t a, uint32_t b, bool attach)'),
  BringWindowToTop: user32.func('bool __stdcall BringWindowToTop(intptr_t hwnd)'),
  GetCurrentThreadId: k32.func('uint32_t __stdcall GetCurrentThreadId()'),
  SetDisplayConfig: user32.func('long __stdcall SetDisplayConfig(uint32_t np, void *paths, uint32_t nm, void *modes, uint32_t flags)'),
  SendInput: user32.func('uint32_t __stdcall SendInput(uint32_t n, void *inputs, int size)'),
  GetShellWindow: user32.func('intptr_t __stdcall GetShellWindow()'),
  SetShellWindow: user32.func('bool __stdcall SetShellWindow(intptr_t hwnd)'),
  DwmSetWindowAttribute: dwm.func('long __stdcall DwmSetWindowAttribute(intptr_t hwnd, uint32_t attr, void *val, uint32_t size)'),
  ShellExecuteW: sh32.func('intptr_t __stdcall ShellExecuteW(intptr_t hwnd, str16 op, str16 file, str16 params, str16 dir, int show)'),
  DwmGetWindowAttribute: dwm.func('long __stdcall DwmGetWindowAttribute(intptr_t hwnd, uint32_t attr, _Out_ void *out, uint32_t size)'),
  OpenProcess: k32.func('intptr_t __stdcall OpenProcess(uint32_t access, bool inherit, uint32_t pid)'),
  CloseHandle: k32.func('bool __stdcall CloseHandle(intptr_t h)'),
  QueryFullProcessImageNameW: k32.func('bool __stdcall QueryFullProcessImageNameW(intptr_t h, uint32_t flags, _Out_ void *buf, _Inout_ void *size)'),
  GetCurrentProcessId: k32.func('uint32_t __stdcall GetCurrentProcessId()'),
  // lê/escreve memória num endereço cru (para alterar o WINDOWPOS dentro do WM_WINDOWPOSCHANGING)
  CopiarPara: k32.func('RtlMoveMemory', 'void', ['intptr_t', 'void *', 'size_t']),
  CopiarDe: k32.func('RtlMoveMemory', 'void', ['void *', 'intptr_t', 'size_t']),
};
// Conta as chamadas koffi em andamento. Se o Windows manda WM_WINDOWPOSCHANGING para o Nexo DURANTE uma
// chamada nossa (ex.: SetWindowPos do paraOFundo), uma 2ª chamada koffi dentro do gancho reaproveita a pilha
// da 1ª e o WINDOWPOS lido vem com lixo (flags com SWP_HIDEWINDOW, altura 32761). Gravar isso de volta
// escondia a tela principal no "Pronto" do dock (06/12). Ver forcarFundo.
let emChamada = 0;
for (const [nome, fn] of Object.entries(f)) {
  f[nome] = function (...a) { emChamada++; try { return fn(...a); } finally { emChamada--; } };
}

const GWL_EXSTYLE = -20, GW_OWNER = 4;
const WS_EX_TOOLWINDOW = 0x80, WS_EX_APPWINDOW = 0x40000, WS_EX_NOACTIVATE = 0x08000000;
const SWP_NOSIZE = 0x1, SWP_NOMOVE = 0x2, SWP_NOZORDER = 0x4, SWP_NOACTIVATE = 0x10;
const HWND_BOTTOM = 1;
const SW_HIDE = 0, SW_SHOWNA = 8, SW_RESTORE = 9, SW_MINIMIZE = 6;
const WM_CLOSE = 0x10;
const SPI_GETWORKAREA = 0x30, SPI_SETWORKAREA = 0x2F, SPIF_SENDCHANGE = 0x2;

const texto = (fn, hwnd, n = 512) => {
  const b = Buffer.alloc(n * 2);
  const len = fn(hwnd, b, n);
  return len > 0 ? b.toString('utf16le', 0, len * 2) : '';
};
const titulo = h => texto(f.GetWindowTextW, h);
const classe = h => texto(f.GetClassNameW, h, 256);

function retangulo(h) {
  const b = Buffer.alloc(16);
  if (!f.GetWindowRect(h, b)) return null;
  return { x: b.readInt32LE(0), y: b.readInt32LE(4), r: b.readInt32LE(8), b: b.readInt32LE(12) };
}
// Retângulo (pixels físicos) do monitor onde a janela está — vale também para minimizadas (usa a posição restaurada)
function monitorDe(h) {
  const mon = f.MonitorFromWindow(h, 2 /* MONITOR_DEFAULTTONEAREST */);
  if (!mon) return null;
  const b = Buffer.alloc(40);
  b.writeUInt32LE(40, 0);
  if (!f.GetMonitorInfoW(mon, b)) return null;
  return { x: b.readInt32LE(4), y: b.readInt32LE(8), width: b.readInt32LE(12) - b.readInt32LE(4), height: b.readInt32LE(16) - b.readInt32LE(8) };
}
function oculta(h) { // janelas "cloaked": apps UWP suspensos, outras áreas de trabalho virtuais
  const b = Buffer.alloc(4);
  return f.DwmGetWindowAttribute(h, 14, b, 4) === 0 && b.readUInt32LE(0) !== 0;
}
function pidDe(h) { const b = Buffer.alloc(4); f.GetWindowThreadProcessId(h, b); return b.readUInt32LE(0); }
const exeCache = new Map();
function exeDe(pid) {
  if (exeCache.has(pid)) return exeCache.get(pid);
  const hp = f.OpenProcess(0x1000, false, pid); // PROCESS_QUERY_LIMITED_INFORMATION
  let exe = '';
  if (hp) {
    const b = Buffer.alloc(1040), n = Buffer.alloc(4);
    n.writeUInt32LE(520);
    if (f.QueryFullProcessImageNameW(hp, 0, b, n)) exe = b.toString('utf16le', 0, n.readUInt32LE(0) * 2);
    f.CloseHandle(hp);
  }
  if (exeCache.size > 300) exeCache.clear();
  exeCache.set(pid, exe);
  return exe;
}

const MEU_PID = f.GetCurrentProcessId();
const IGNORAR_CLASSES = new Set(['Shell_TrayWnd', 'Shell_SecondaryTrayWnd', 'Progman', 'WorkerW', 'Windows.UI.Core.CoreWindow', 'XamlExplorerHostIslandWindow']);

// Janelas que apareceriam na barra de tarefas, em ordem de cima para baixo (z-order)
function janelasDaBarra() {
  const lista = [];
  f.EnumWindows(h => {
    if (!f.IsWindowVisible(h) || oculta(h)) return true;
    const ex = Number(f.GetWindowLongPtrW(h, GWL_EXSTYLE));
    if (ex & WS_EX_NOACTIVATE) return true;
    const dono = f.GetWindow(h, GW_OWNER);
    if (!(ex & WS_EX_APPWINDOW) && (dono || (ex & WS_EX_TOOLWINDOW))) return true;
    const t = titulo(h);
    if (!t) return true;
    const c = classe(h);
    if (IGNORAR_CLASSES.has(c)) return true;
    const pid = pidDe(h);
    if (pid === MEU_PID) return true;
    let exe = exeDe(pid);
    if (/\\ApplicationFrameHost\.exe$/i.test(exe)) { // app da Store: o processo real está numa janela filha
      f.EnumChildWindows(h, c2 => { const p2 = pidDe(c2); if (p2 !== pid) { exe = exeDe(p2) || exe; return false; } return true; }, 0);
    }
    lista.push({ hwnd: Number(h), titulo: t, exe, minimizada: f.IsIconic(h), monitor: monitorDe(h) });
    return true;
  }, 0);
  return lista;
}

// A área de trabalho do Nexo está coberta (por janela maximizada/tela cheia) no monitor dado?
function coberta(meuHwnd, area, fracao = 0.9) {
  let resp = false;
  const alvo = (area.width * area.height) * fracao;
  f.EnumWindows(h => {
    if (Number(h) === meuHwnd) return false; // daqui pra baixo, está atrás de nós
    if (!f.IsWindowVisible(h) || f.IsIconic(h) || oculta(h)) return true;
    const c = classe(h);
    if (IGNORAR_CLASSES.has(c)) return true;
    const r = retangulo(h);
    if (!r) return true;
    const w = Math.min(r.r, area.x + area.width) - Math.max(r.x, area.x);
    const hh = Math.min(r.b, area.y + area.height) - Math.max(r.y, area.y);
    if (w > 0 && hh > 0 && w * hh >= alvo) { resp = true; return false; }
    return true;
  }, 0);
  return resp;
}

function ativar(hwnd) {
  if (!f.IsWindow(hwnd)) return false;
  if (f.IsIconic(hwnd)) f.ShowWindow(hwnd, SW_RESTORE);
  f.SwitchToThisWindow(hwnd, true);
  f.SetForegroundWindow(hwnd);
  if (Number(f.GetForegroundWindow()) !== Number(hwnd)) {
    // trava de foco do Windows: só o processo que gerou a última entrada pode trocar o foco.
    // Um "movimento de mouse" vazio (0,0) libera a troca sem efeito nenhum (técnica do PowerToys).
    // Antes era um toque de Alt: quando o Alt caía na janela do Nexo, o Windows entrava no "modo menu"
    // e o Nexo congelava até a próxima tecla/clique.
    f.SendInput(1, Buffer.alloc(40) /* INPUT { type = INPUT_MOUSE, tudo zero } */, 40);
    f.SetForegroundWindow(hwnd);
  }
  if (Number(f.GetForegroundWindow()) !== Number(hwnd)) {
    // último recurso: "gruda" na fila de entrada de quem está em foco e pede a troca de lá
    const fg = f.GetForegroundWindow();
    const outro = fg ? f.GetWindowThreadProcessId(fg, Buffer.alloc(4)) : 0, eu = f.GetCurrentThreadId();
    if (outro && outro !== eu && f.AttachThreadInput(eu, outro, true)) {
      f.BringWindowToTop(hwnd);
      f.SetForegroundWindow(hwnd);
      f.AttachThreadInput(eu, outro, false);
    }
  }
  return Number(f.GetForegroundWindow()) === Number(hwnd);
}
function alternarJanela(hwnd) { // como clicar na barra de tarefas
  if (!f.IsWindow(hwnd)) return;
  if (f.GetForegroundWindow() === hwnd && !f.IsIconic(hwnd)) f.ShowWindow(hwnd, SW_MINIMIZE);
  else ativar(hwnd);
}
const fechar = hwnd => f.PostMessageW(hwnd, WM_CLOSE, 0, 0);
const minimizar = hwnd => f.ShowWindow(hwnd, SW_MINIMIZE);
const paraOFundo = hwnd => f.SetWindowPos(hwnd, HWND_BOTTOM, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE);

// Dentro do WM_WINDOWPOSCHANGING: força a janela a ficar no fundo (lParam aponta para WINDOWPOS)
function forcarFundo(lParamBuf) {
  // dentro de uma chamada nossa: não dá para ler o WINDOWPOS com segurança (e quem chamou já escolheu o z-order)
  if (emChamada) return;
  const end = lParamBuf.readBigInt64LE(0);
  if (!end) return;
  const wp = Buffer.alloc(40);
  f.CopiarDe(wp, end, 40);
  const flags = wp.readUInt32LE(32);
  if (flags & SWP_NOZORDER) return;
  wp.writeBigInt64LE(BigInt(HWND_BOTTOM), 8);
  wp.writeUInt32LE((flags | 0) >>> 0, 32);
  f.CopiarPara(end, wp, 40);
}

// ---------- barra de tarefas do Windows ----------
let areaOriginal = null;
function barras() {
  const r = [];
  const p = f.FindWindowW('Shell_TrayWnd', null);
  if (p) r.push(p);
  let s = 0;
  while ((s = f.FindWindowExW(0, s, 'Shell_SecondaryTrayWnd', null))) r.push(s);
  return r;
}
function barraVisivel() { const b = barras(); return b.length > 0 && f.IsWindowVisible(b[0]); }
function esconderBarra(display) {
  const b = barras();
  if (!b.length) return false;
  if (!areaOriginal) {
    const buf = Buffer.alloc(16);
    f.SystemParametersInfoW(SPI_GETWORKAREA, 0, buf, 0);
    areaOriginal = buf;
  }
  for (const h of b) if (f.IsWindowVisible(h)) f.ShowWindow(h, SW_HIDE);
  const d = display.bounds, area = Buffer.alloc(16);
  area.writeInt32LE(d.x, 0); area.writeInt32LE(d.y, 4); area.writeInt32LE(d.x + d.width, 8); area.writeInt32LE(d.y + d.height, 12);
  f.SystemParametersInfoW(SPI_SETWORKAREA, 0, area, SPIF_SENDCHANGE);
  return true;
}
function mostrarBarra() {
  for (const h of barras()) f.ShowWindow(h, SW_SHOWNA);
  if (areaOriginal) { f.SystemParametersInfoW(SPI_SETWORKAREA, 0, areaOriginal, SPIF_SENDCHANGE); areaOriginal = null; }
}

// Alguma janela de app visível está ABAIXO da nossa no z-order? (deveria ser null no modo desktop)
function temJanelaAbaixo(meuHwnd) {
  let passou = false, achou = null;
  f.EnumWindows(h => {
    if (Number(h) === meuHwnd) { passou = true; return true; }
    if (passou && f.IsWindowVisible(h) && !f.IsIconic(h) && !oculta(h) && titulo(h) && !IGNORAR_CLASSES.has(classe(h))) {
      const ex = Number(f.GetWindowLongPtrW(h, GWL_EXSTYLE));
      if (!(ex & WS_EX_TOOLWINDOW) && !f.GetWindow(h, GW_OWNER)) { achou = titulo(h); return false; }
    }
    return true;
  }, 0);
  return achou;
}
function areaDeTrabalho() {
  const b = Buffer.alloc(16);
  f.SystemParametersInfoW(SPI_GETWORKAREA, 0, b, 0);
  return { x: b.readInt32LE(0), y: b.readInt32LE(4), r: b.readInt32LE(8), b: b.readInt32LE(12) };
}

// ---------- tela cheia de verdade ----------
// O Electron deixa estilo de moldura (WS_CAPTION) na janela sem borda: o Windows então desloca o conteúdo
// ~7 px, arredonda os cantos e desenha uma borda de 1 px. Aqui tiramos a moldura e cobrimos o monitor exato.
const GWL_STYLE = -16, SWP_FRAMECHANGED = 0x20;
const WS_POPUP = 0x80000000, MOLDURA = 0x00C00000 /* CAPTION */ | 0x00040000 /* THICKFRAME */ | 0x00080000 /* SYSMENU */ | 0x00030000 /* MIN/MAXBOX */;
function cobrirMonitor(hwnd, r) {
  const st = Number(f.GetWindowLongPtrW(hwnd, GWL_STYLE)) >>> 0;
  const novo = ((st & ~MOLDURA) | WS_POPUP) >>> 0;
  if (novo !== st) f.SetWindowLongPtrW(hwnd, GWL_STYLE, novo);
  const v = Buffer.alloc(4);
  v.writeUInt32LE(1); f.DwmSetWindowAttribute(hwnd, 33 /* WINDOW_CORNER_PREFERENCE */, v, 4);    // 1 = cantos retos
  v.writeUInt32LE(0xFFFFFFFE); f.DwmSetWindowAttribute(hwnd, 34 /* BORDER_COLOR */, v, 4);      // sem borda
  f.SetWindowPos(hwnd, 0, r.x, r.y, r.width, r.height, SWP_NOZORDER | SWP_NOACTIVATE | SWP_FRAMECHANGED);
  return areaVisivel(hwnd);
}
// o que aparece de fato na tela (sem as bordas invisíveis)
function areaVisivel(hwnd) {
  const b = Buffer.alloc(16);
  if (f.DwmGetWindowAttribute(hwnd, 9 /* EXTENDED_FRAME_BOUNDS */, b, 16) !== 0) return null;
  const x = b.readInt32LE(0), y = b.readInt32LE(4);
  return { x, y, width: b.readInt32LE(8) - x, height: b.readInt32LE(12) - y };
}

// Abre "shell:AppsFolder\...", pastas, sites... direto pelo ShellExecute (não depende do Explorer estar rodando).
// Retorno > 32 = deu certo.
const abrirShell = alvo => Number(f.ShellExecuteW(0, null, alvo, null, null, 1 /* SW_SHOWNORMAL */));

// ---------- modo jogo ----------
// Janela em foco (de outro programa) em tela cheia de verdade: sem barra de título, não maximizada,
// cobrindo o monitor inteiro. Jogos em tela cheia/janela sem borda e vídeo em F11 entram; janela maximizada não.
function telaCheiaEmFoco() {
  const h = f.GetForegroundWindow();
  if (!h || !f.IsWindowVisible(h) || f.IsIconic(h) || f.IsZoomed(h)) return null;
  const pid = pidDe(h);
  if (pid === MEU_PID) return null;
  if (IGNORAR_CLASSES.has(classe(h))) return null;
  const st = Number(f.GetWindowLongPtrW(h, GWL_STYLE)) >>> 0;
  if ((st & 0x00C00000) === 0x00C00000) return null; // tem barra de título
  const r = retangulo(h), m = monitorDe(h);
  if (!r || !m) return null;
  if (r.x <= m.x && r.y <= m.y && r.r >= m.x + m.width && r.b >= m.y + m.height) return { hwnd: Number(h), titulo: titulo(h), exe: path.basename(exeDe(pid) || '') };
  return null;
}

// teclas de mídia/volume (VK_VOLUME_MUTE 0xAD, DOWN 0xAE, UP 0xAF): cada toque = 2%
function teclaMidia(vk, vezes = 1) {
  for (let i = 0; i < vezes; i++) { f.keybd_event(vk, 0, 0x1, 0); f.keybd_event(vk, 0, 0x1 | 0x2, 0); }
}
// telas: 'principal' = só uma tela (como Win+P > "Somente tela do PC"), 'estender' = as duas
function topologiaTelas(tipo) {
  const SDC_APPLY = 0x80, INTERNA = 0x1, ESTENDER = 0x4;
  return f.SetDisplayConfig(0, null, 0, null, (tipo === 'principal' ? INTERNA : ESTENDER) | SDC_APPLY);
}

const virarShell =hwnd => f.SetShellWindow(hwnd);
const temShell = () => Number(f.GetShellWindow()) !== 0;
const explorerEhShell = () => !!f.FindWindowW('Shell_TrayWnd', null);

module.exports = {
  pcBloqueado: () => /LockApp\.exe$/i.test(exeDe(pidDe(f.GetForegroundWindow())) || ''),
  janelasDaBarra, coberta, ativar, alternarJanela, fechar, minimizar, paraOFundo, forcarFundo,
  cobrirMonitor, areaVisivel, abrirShell,
  estadoJanela: h => ({ vis: !!f.IsWindowVisible(h), min: !!f.IsIconic(h), r: retangulo(h) }),
  mostrarSemFoco: h => f.ShowWindow(h, 4 /* SW_SHOWNOACTIVATE */), telaCheiaEmFoco, teclaMidia, topologiaTelas,
  esconderBarra, mostrarBarra, barraVisivel, temJanelaAbaixo, areaDeTrabalho, virarShell, temShell, explorerEhShell,
  foreground: () => Number(f.GetForegroundWindow()),
  nomeExe: exe => path.basename(exe || '').replace(/\.exe$/i, ''),
};
