# Mostra/esconde os icones da area de trabalho (mesmo que clicar com o direito > Exibir > Mostrar icones).
Add-Type @"
using System;
using System.Runtime.InteropServices;
public static class NexoDesktop {
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr FindWindow(string c, string n);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr FindWindowEx(IntPtr p, IntPtr a, string c, string n);
    [DllImport("user32.dll")] static extern IntPtr SendMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
    [DllImport("user32.dll")] static extern bool EnumWindows(Func<IntPtr, IntPtr, bool> cb, IntPtr l);
    static IntPtr defView = IntPtr.Zero;
    static IntPtr AcharDefView() {
        IntPtr p = FindWindow("Progman", null);
        IntPtr v = FindWindowEx(p, IntPtr.Zero, "SHELLDLL_DefView", null);
        if (v != IntPtr.Zero) return v;
        // com papel de parede animado/slideshow o DefView fica dentro de um WorkerW
        EnumWindows((h, l) => {
            IntPtr d = FindWindowEx(h, IntPtr.Zero, "SHELLDLL_DefView", null);
            if (d != IntPtr.Zero) { defView = d; return false; }
            return true;
        }, IntPtr.Zero);
        return defView;
    }
    public static bool Alternar() {
        IntPtr v = AcharDefView();
        if (v == IntPtr.Zero) return false;
        SendMessage(v, 0x0111 /* WM_COMMAND */, (IntPtr)0x7402, IntPtr.Zero);
        return true;
    }
}
"@
if ([NexoDesktop]::Alternar()) { 'ok' } else { 'desktop nao encontrado'; exit 1 }
