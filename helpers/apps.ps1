# Lista os apps do Menu Iniciar (inclui apps da Store) e extrai os icones que faltam.
# Saida: JSON em -Out com [{ nome, id, icone }]. Icones PNG em -IconDir (nome = md5 do AppID).
param(
    [Parameter(Mandatory = $true)][string]$Out,
    [Parameter(Mandatory = $true)][string]$IconDir,
    [int]$Size = 96
)
$ErrorActionPreference = 'Stop'

Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @"
using System;
using System.Drawing;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;

[ComImport, Guid("bcc18b79-ba16-442f-80c4-8a59c30c463b"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface INexoImageFactory { [PreserveSig] int GetImage(NexoSize size, int flags, out IntPtr phbm); }

[StructLayout(LayoutKind.Sequential)]
struct NexoSize { public int cx; public int cy; }

public static class NexoIcon {
    [DllImport("shell32.dll", CharSet = CharSet.Unicode, PreserveSig = false)]
    static extern void SHCreateItemFromParsingName(string path, IntPtr pbc,
        [MarshalAs(UnmanagedType.LPStruct)] Guid riid,
        [MarshalAs(UnmanagedType.Interface)] out INexoImageFactory item);

    [DllImport("gdi32.dll")] static extern bool DeleteObject(IntPtr h);

    public static bool Save(string path, string outFile, int size) {
        INexoImageFactory f;
        SHCreateItemFromParsingName(path, IntPtr.Zero, new Guid("bcc18b79-ba16-442f-80c4-8a59c30c463b"), out f);
        NexoSize s; s.cx = size; s.cy = size;
        IntPtr hbm;
        if (f.GetImage(s, 0x4, out hbm) != 0) return false;
        try {
            using (Bitmap src = Image.FromHbitmap(hbm)) {
                Rectangle r = new Rectangle(0, 0, src.Width, src.Height);
                BitmapData d = src.LockBits(r, ImageLockMode.ReadOnly, src.PixelFormat);
                try {
                    using (Bitmap alpha = new Bitmap(d.Width, d.Height, d.Stride, PixelFormat.Format32bppPArgb, d.Scan0))
                    using (Bitmap copy = new Bitmap(alpha)) { copy.Save(outFile, ImageFormat.Png); }
                } finally { src.UnlockBits(d); }
            }
        } finally { DeleteObject(hbm); }
        return true;
    }
}
"@

New-Item -ItemType Directory -Force $IconDir | Out-Null
$md5 = [Security.Cryptography.MD5]::Create()
$lixo = 'uninstall|desinstalar|readme|leia-me|leiame|release notes|documenta|website|help$|ajuda$|license|licen[cç]a'

$lista = foreach ($a in Get-StartApps) {
    if ($a.AppID -match '^https?://' -or $a.Name -match $lixo) { continue }
    $hash = ([BitConverter]::ToString($md5.ComputeHash([Text.Encoding]::UTF8.GetBytes($a.AppID))) -replace '-', '').ToLower()
    $png = Join-Path $IconDir "$hash.png"
    if (-not (Test-Path -LiteralPath $png)) {
        try { [void][NexoIcon]::Save("shell:AppsFolder\$($a.AppID)", $png, $Size) } catch {}
    }
    [pscustomobject]@{
        nome  = $a.Name
        id    = $a.AppID
        icone = $(if (Test-Path -LiteralPath $png) { "$hash.png" } else { $null })
    }
}

$json = ConvertTo-Json -InputObject @($lista) -Compress
[IO.File]::WriteAllText($Out, $json, (New-Object Text.UTF8Encoding $false))
"ok $(@($lista).Count)"
