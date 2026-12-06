// Tecla Win sozinha (aperta e solta sem outra tecla no meio) abre o Nexo em vez do Menu Iniciar.
// Roda num processo próprio (Node puro, ELECTRON_RUN_AS_NODE): o gancho de teclado do Windows exige
// resposta rápida; se ficasse dentro do Nexo e ele travasse, o teclado do PC inteiro ficaria lento.
// - Win+E, Win+Shift+S, Win+D etc. continuam normais (só a Win sozinha é trocada).
// - Com um jogo/vídeo em tela cheia em foco, a Win funciona como sempre (o Nexo não pula na frente).
// Uso: teclawin.js <pid do Nexo> [--aceitar-injetadas (autoteste)]
// Saída: uma linha "win" a cada toque. Sai sozinho quando o Nexo fecha.
const path = require('path');
const fs = require('fs');
const koffi = require(path.join(__dirname, '..', 'node_modules', 'koffi'));

const PAI = Number(process.argv[2]) || 0;
const ACEITAR_INJETADAS = process.argv.includes('--aceitar-injetadas');
// autoteste: usa outra tecla (ex. F24 = 135) no lugar da Win, para não abrir o Menu Iniciar de verdade
const TECLA_TESTE = Number((process.argv.find(x => x.startsWith('--tecla-teste=')) || '').split('=')[1]) || 0;

const u = koffi.load('user32.dll'), k = koffi.load('kernel32.dll');
const HookProc = koffi.proto('intptr_t __stdcall NexoTeclaProc(int code, uintptr_t w, intptr_t l)');
const f = {
  SetWindowsHookExW: u.func('intptr_t __stdcall SetWindowsHookExW(int id, NexoTeclaProc *cb, intptr_t mod, uint32_t tid)'),
  CallNextHookEx: u.func('intptr_t __stdcall CallNextHookEx(intptr_t h, int code, uintptr_t w, intptr_t l)'),
  GetMessageW: u.func('int __stdcall GetMessageW(_Out_ void *msg, intptr_t hwnd, uint32_t a, uint32_t b)'),
  SetTimer: u.func('uintptr_t __stdcall SetTimer(intptr_t hwnd, uintptr_t id, uint32_t ms, intptr_t fn)'),
  SendInput: u.func('uint32_t __stdcall SendInput(uint32_t n, void *inputs, int size)'),
  GetForegroundWindow: u.func('intptr_t __stdcall GetForegroundWindow()'),
  GetWindowThreadProcessId: u.func('uint32_t __stdcall GetWindowThreadProcessId(intptr_t hwnd, _Out_ void *pid)'),
  GetWindowRect: u.func('bool __stdcall GetWindowRect(intptr_t hwnd, _Out_ void *rect)'),
  GetWindowLongPtrW: u.func('intptr_t __stdcall GetWindowLongPtrW(intptr_t hwnd, int idx)'),
  IsZoomed: u.func('bool __stdcall IsZoomed(intptr_t hwnd)'),
  GetClassNameW: u.func('int __stdcall GetClassNameW(intptr_t hwnd, _Out_ void *buf, int max)'),
  MonitorFromWindow: u.func('intptr_t __stdcall MonitorFromWindow(intptr_t hwnd, uint32_t flags)'),
  GetMonitorInfoW: u.func('bool __stdcall GetMonitorInfoW(intptr_t mon, _Inout_ void *info)'),
  GetModuleHandleW: k.func('intptr_t __stdcall GetModuleHandleW(str16 name)'),
  OpenProcess: k.func('intptr_t __stdcall OpenProcess(uint32_t access, bool inherit, uint32_t pid)'),
  WaitForSingleObject: k.func('uint32_t __stdcall WaitForSingleObject(intptr_t h, uint32_t ms)'),
  CopiarDe: k.func('RtlMoveMemory', 'void', ['void *', 'intptr_t', 'size_t']),
};

const WH_KEYBOARD_LL = 13, WM_KEYDOWN = 0x100, WM_KEYUP = 0x101, WM_SYSKEYDOWN = 0x104, WM_SYSKEYUP = 0x105;
const LLKHF_INJECTED = 0x10, VK_LWIN = 0x5B, VK_RWIN = 0x5C, VK_MASCARA = 0xE8; // 0xE8 = tecla sem uso

// Um "toque" numa tecla sem uso entre o Win descer e subir: o Windows então não abre o Menu Iniciar
const mascara = Buffer.alloc(80);
for (const [i, flags] of [[0, 0], [1, 2 /* KEYUP */]]) {
  mascara.writeUInt32LE(1 /* INPUT_KEYBOARD */, i * 40);
  mascara.writeUInt16LE(VK_MASCARA, i * 40 + 8);
  mascara.writeUInt32LE(flags, i * 40 + 12);
}

function telaCheiaEmFoco() {
  const h = f.GetForegroundWindow();
  if (!h || f.IsZoomed(h)) return false;
  const pid = Buffer.alloc(4); f.GetWindowThreadProcessId(h, pid);
  if (pid.readUInt32LE(0) === PAI) return false;
  const c = Buffer.alloc(128), n = f.GetClassNameW(h, c, 64);
  if (/^(Progman|WorkerW|Shell_TrayWnd)$/.test(c.toString('utf16le', 0, n * 2))) return false;
  const st = Number(f.GetWindowLongPtrW(h, -16)) >>> 0;
  if ((st & 0x00C00000) === 0x00C00000) return false;
  const r = Buffer.alloc(16); if (!f.GetWindowRect(h, r)) return false;
  const m = Buffer.alloc(40); m.writeUInt32LE(40, 0);
  if (!f.GetMonitorInfoW(f.MonitorFromWindow(h, 2), m)) return false;
  return r.readInt32LE(0) <= m.readInt32LE(4) && r.readInt32LE(4) <= m.readInt32LE(8) &&
         r.readInt32LE(8) >= m.readInt32LE(12) && r.readInt32LE(12) >= m.readInt32LE(16);
}

let winBaixo = false, outra = false;
const ev = Buffer.alloc(12);
function aoTeclar(code, w, l) {
  if (code === 0) {
    f.CopiarDe(ev, l, 12);
    const vk = ev.readUInt32LE(0), flags = ev.readUInt32LE(8);
    if (!(flags & LLKHF_INJECTED) || (ACEITAR_INJETADAS && vk !== VK_MASCARA)) {
      const desce = w === WM_KEYDOWN || w === WM_SYSKEYDOWN, sobe = w === WM_KEYUP || w === WM_SYSKEYUP;
      const ehWin = TECLA_TESTE ? vk === TECLA_TESTE : (vk === VK_LWIN || vk === VK_RWIN);
      if (ehWin && desce) { if (!winBaixo) { winBaixo = true; outra = false; } }
      else if (desce) { if (winBaixo) outra = true; }
      else if (ehWin && sobe) {
        if (winBaixo && !outra && (TECLA_TESTE || !telaCheiaEmFoco())) {
          f.SendInput(2, mascara, 40);
          try { fs.writeSync(1, 'win\n'); } catch { process.exit(0); }
        }
        winBaixo = false;
      }
    }
  }
  return f.CallNextHookEx(0, code, w, l);
}

const cb = koffi.register(aoTeclar, koffi.pointer(HookProc));
const gancho = f.SetWindowsHookExW(WH_KEYBOARD_LL, cb, f.GetModuleHandleW(null), 0);
if (!gancho) { try { fs.writeSync(2, 'SetWindowsHookExW falhou\n'); } catch {} process.exit(1); }
try { fs.writeSync(1, 'pronto\n'); } catch {}

// Laço de mensagens (o gancho só é chamado enquanto a thread espera mensagens).
// Um timer a cada 2 s confere se o Nexo ainda está vivo.
const hPai = PAI ? f.OpenProcess(0x00100000 /* SYNCHRONIZE */, false, PAI) : 0;
f.SetTimer(0, 0, 2000, 0);
const msg = Buffer.alloc(48);
while (f.GetMessageW(msg, 0, 0, 0) > 0) {
  if (hPai && f.WaitForSingleObject(hPai, 0) !== 0x102 /* WAIT_TIMEOUT = ainda vivo */) break;
}
process.exit(0);
