# Sensores do Nexo: "tocando agora" (controles de midia do Windows) + uso da GPU.
# Saida: uma linha JSON por evento no stdout. Entrada (stdin), uma por linha:
#   pausar | retomar | play | proxima | anterior | sair
# Pausado = so escuta comandos (quase zero CPU). O Nexo pausa quando a janela esta escondida.
param([Parameter(Mandatory = $true)][string]$Capa)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object Text.UTF8Encoding $false

function Emitir($o) { [Console]::Out.WriteLine(($o | ConvertTo-Json -Compress)); [Console]::Out.Flush() }

# ---- WinRT (mesma tecnica do midia.ps1 do Stream Deck) ----
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and
    $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' })[0]
function Await($op, [Type]$t) {
    $task = $asTask.MakeGenericMethod($t).Invoke($null, @($op))
    $task.Wait(-1) | Out-Null
    $task.Result
}
$null = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType = WindowsRuntime]
$null = [Windows.Storage.Streams.DataReader, Windows.Storage.Streams, ContentType = WindowsRuntime]
$mgr = Await ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) `
    ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])

$ultima = ''
$capaId = 0
function LerMidia {
    $s = $mgr.GetCurrentSession()
    if ($null -eq $s) { return @{ tipo = 'midia'; ativo = $false } }
    $p = Await ($s.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties])
    $info = $s.GetPlaybackInfo()
    $tl = $s.GetTimelineProperties()
    $chave = "$($p.Title)|$($p.Artist)"
    if ($chave -ne $script:ultima) {
        $script:ultima = $chave
        $script:capaId = 0
        if ($p.Thumbnail) {
            try {
                $st = Await ($p.Thumbnail.OpenReadAsync()) ([Windows.Storage.Streams.IRandomAccessStreamWithContentType])
                $net = [System.IO.WindowsRuntimeStreamExtensions].GetMethod('AsStreamForRead', [Type[]]@([Windows.Storage.Streams.IInputStream])).Invoke($null, @($st))
                $ms = New-Object IO.MemoryStream
                $net.CopyTo($ms); $net.Dispose()
                [IO.File]::WriteAllBytes($Capa, $ms.ToArray())
                $script:capaId = [Environment]::TickCount
            } catch { $script:capaId = 0 }
        }
    }
    # Posicao: o Windows so atualiza de vez em quando; extrapola a partir do LastUpdatedTime
    $pos = $tl.Position.TotalSeconds
    if ($info.PlaybackStatus -eq 'Playing' -and $tl.LastUpdatedTime.Year -gt 2000) {
        $pos += ([DateTimeOffset]::Now - $tl.LastUpdatedTime).TotalSeconds
    }
    $dur = $tl.EndTime.TotalSeconds
    if ($dur -gt 0 -and $pos -gt $dur) { $pos = $dur }
    @{
        tipo    = 'midia'
        ativo   = $true
        titulo  = $p.Title
        artista = $p.Artist
        app     = $s.SourceAppUserModelId
        tocando = ($info.PlaybackStatus -eq 'Playing')
        pos     = [math]::Round($pos)
        dur     = [math]::Round($dur)
        capa    = $script:capaId
    }
}

function Comando($c) {
    $s = $mgr.GetCurrentSession()
    if ($null -eq $s) { return }
    $op = switch ($c) {
        'play'     { $s.TryTogglePlayPauseAsync() }
        'proxima'  { $s.TrySkipNextAsync() }
        'anterior' { $s.TrySkipPreviousAsync() }
    }
    if ($op) { [void](Await $op ([bool])) }
}

# ---- GPU: soma do motor 3D de todos os processos (igual ao Gerenciador de Tarefas) ----
$gpu = @{}
$gpuOk = $true
function AtualizarGpu {
    try {
        $cat = New-Object Diagnostics.PerformanceCounterCategory('GPU Engine')
        $nomes = $cat.GetInstanceNames() | Where-Object { $_ -like '*engtype_3D' }
        $novos = @{}
        foreach ($n in $nomes) {
            if ($script:gpu.ContainsKey($n)) { $novos[$n] = $script:gpu[$n] }
            else {
                $c = New-Object Diagnostics.PerformanceCounter('GPU Engine', 'Utilization Percentage', $n, $true)
                try { [void]$c.NextValue() } catch {}
                $novos[$n] = $c
            }
        }
        foreach ($k in @($script:gpu.Keys)) { if (-not $novos.ContainsKey($k)) { $script:gpu[$k].Dispose() } }
        $script:gpu = $novos
    } catch { $script:gpuOk = $false }
}
function LerGpu {
    $soma = 0.0
    foreach ($c in $script:gpu.Values) { try { $soma += $c.NextValue() } catch {} }
    @{ tipo = 'gpu'; valor = [math]::Min(100, [math]::Round($soma)) }
}

# ---- stdin assincrono (o [Console]::In do PowerShell 5.1 bloqueia) ----
$stdin = New-Object IO.StreamReader([Console]::OpenStandardInput(), [Text.Encoding]::UTF8)
$leitura = $stdin.ReadLineAsync()

$ativo = $true
$tick = 0
AtualizarGpu
Emitir @{ tipo = 'pronto'; gpu = $gpuOk }

while ($true) {
    $forcar = $false
    while ($leitura.IsCompleted) {
        $linha = $leitura.Result
        if ($null -eq $linha) { exit 0 }   # Nexo fechou o pipe
        $cmd = $linha.Trim()
        switch ($cmd) {
            'sair'    { exit 0 }
            'pausar'  { $ativo = $false }
            'retomar' { $ativo = $true; $forcar = $true; AtualizarGpu }
            default   { if ($cmd) { try { Comando $cmd } catch {}; Start-Sleep -Milliseconds 150; $forcar = $true } }
        }
        $leitura = $stdin.ReadLineAsync()
    }

    if ($ativo) {
        if ($forcar -or ($tick % 4 -eq 0)) { try { Emitir (LerMidia) } catch { Emitir @{ tipo = 'midia'; ativo = $false } } }
        if ($gpuOk -and ($tick % 6 -eq 0)) {
            if ($tick % 40 -eq 0) { AtualizarGpu }
            Emitir (LerGpu)
        }
        $tick++
    }
    Start-Sleep -Milliseconds 250
}
