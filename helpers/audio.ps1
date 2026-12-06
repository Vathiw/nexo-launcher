# Saídas de áudio do Windows: lista (JSON) ou troca a saída padrão.
#   audio.ps1                -> [{"id":"...","nome":"Fone (...)","padrao":true}, ...]
#   audio.ps1 -Definir <id>  -> troca a saída padrão (todas as funções: sistema, multimídia, chamadas)
param([string]$Definir)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8

Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;

namespace NexoAudio {
  [StructLayout(LayoutKind.Sequential)] public struct PropKey { public Guid fmt; public int pid; }
  [StructLayout(LayoutKind.Explicit, Size = 24)] public struct PropVar { [FieldOffset(0)] public short vt; [FieldOffset(8)] public IntPtr p; }

  [Guid("886d8eeb-8cf2-4446-8d02-cdba1dbdcf99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  public interface IPropertyStore {
    int GetCount(out int c); int GetAt(int i, out PropKey k);
    int GetValue(ref PropKey k, out PropVar v);
    int SetValue(ref PropKey k, ref PropVar v); int Commit();
  }
  [Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  public interface IMMDevice {
    int Activate(ref Guid iid, int ctx, IntPtr p, [MarshalAs(UnmanagedType.IUnknown)] out object o);
    int OpenPropertyStore(int access, out IPropertyStore store);
    int GetId([MarshalAs(UnmanagedType.LPWStr)] out string id);
    int GetState(out int state);
  }
  [Guid("0BD7A1BE-7A1A-44DB-8397-CC5392387B5E"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  public interface IMMDeviceCollection { int GetCount(out int c); int Item(int i, out IMMDevice d); }
  [Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  public interface IMMDeviceEnumerator {
    int EnumAudioEndpoints(int flow, int mask, out IMMDeviceCollection devs);
    int GetDefaultAudioEndpoint(int flow, int role, out IMMDevice dev);
  }
  [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] public class MMDeviceEnumerator { }

  // interface não documentada (a mesma que o painel de Som usa); só SetDefaultEndpoint é chamada
  [Guid("f8679f50-850a-41cf-9c72-430f290290c8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  public interface IPolicyConfig {
    int GetMixFormat(); int GetDeviceFormat(); int ResetDeviceFormat(); int SetDeviceFormat();
    int GetProcessingPeriod(); int SetProcessingPeriod(); int GetShareMode(); int SetShareMode();
    int GetPropertyValue(); int SetPropertyValue();
    int SetDefaultEndpoint([MarshalAs(UnmanagedType.LPWStr)] string id, int role);
    int SetEndpointVisibility();
  }
  [ComImport, Guid("870af99c-171d-4f9e-af0d-e63df40c2bc9")] public class PolicyConfigClient { }

  public class Saida { public string id; public string nome; public bool padrao; }

  public static class Audio {
    public static List<Saida> Listar() {
      var en = (IMMDeviceEnumerator)new MMDeviceEnumerator();
      string padrao = null;
      IMMDevice d0;
      if (en.GetDefaultAudioEndpoint(0, 1, out d0) == 0) d0.GetId(out padrao);
      IMMDeviceCollection col;
      Marshal.ThrowExceptionForHR(en.EnumAudioEndpoints(0 /* saída */, 1 /* ativos */, out col));
      int n; col.GetCount(out n);
      var lista = new List<Saida>();
      var chave = new PropKey { fmt = new Guid("a45c254e-df1c-4efd-8020-67d146a850e0"), pid = 14 }; // nome amigável
      for (int i = 0; i < n; i++) {
        IMMDevice d; col.Item(i, out d);
        string id; d.GetId(out id);
        IPropertyStore ps; d.OpenPropertyStore(0, out ps);
        PropVar v; ps.GetValue(ref chave, out v);
        string nome = v.vt == 31 ? Marshal.PtrToStringUni(v.p) : id;
        lista.Add(new Saida { id = id, nome = nome, padrao = id == padrao });
      }
      return lista;
    }
    public static void Definir(string id) {
      var pc = (IPolicyConfig)new PolicyConfigClient();
      for (int papel = 0; papel < 3; papel++) Marshal.ThrowExceptionForHR(pc.SetDefaultEndpoint(id, papel));
    }
  }
}
'@

if ($Definir) {
  [NexoAudio.Audio]::Definir($Definir)
  'ok'
} else {
  $l = @([NexoAudio.Audio]::Listar() | ForEach-Object { [pscustomobject]@{ id = $_.id; nome = $_.nome; padrao = $_.padrao } })
  ConvertTo-Json -InputObject $l -Compress
}
