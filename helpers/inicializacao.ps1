# Abre os apps de inicialização (Run + pasta Inicializar), respeitando o que está desativado
# no Gerenciador de Tarefas. Usado no modo shell, já que quem fazia isso era o Explorer.
param([switch]$Listar)
$ErrorActionPreference = 'SilentlyContinue'

function Aprovado($chave, $nome) {
    $v = (Get-ItemProperty $chave -Name $nome -ErrorAction SilentlyContinue).$nome
    if ($null -eq $v) { return $true }
    return (($v[0] -band 1) -eq 0)   # 02/06 = ligado, 03/07 = desligado
}

$itens = @()
$fontes = @(
    @{ Run = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run'; Ap = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run' },
    @{ Run = 'HKLM:\Software\Microsoft\Windows\CurrentVersion\Run'; Ap = 'HKLM:\Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run' },
    @{ Run = 'HKLM:\Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Run'; Ap = 'HKLM:\Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run32' }
)
foreach ($f in $fontes) {
    $p = Get-ItemProperty $f.Run
    if (-not $p) { continue }
    foreach ($prop in $p.PSObject.Properties) {
        if ($prop.Name -like 'PS*') { continue }
        $cmd = [string]$prop.Value
        if (-not $cmd) { continue }
        if ($cmd -match 'NexoLauncher') { continue }               # o próprio Nexo
        if (-not (Aprovado $f.Ap $prop.Name)) { continue }
        $itens += @{ Nome = $prop.Name; Cmd = [Environment]::ExpandEnvironmentVariables($cmd) }
    }
}
$pastas = @(
    @{ Dir = [Environment]::GetFolderPath('Startup'); Ap = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\StartupFolder' },
    @{ Dir = [Environment]::GetFolderPath('CommonStartup'); Ap = 'HKLM:\Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\StartupFolder' }
)
foreach ($pa in $pastas) {
    Get-ChildItem $pa.Dir -File | Where-Object { $_.Name -ne 'desktop.ini' } | ForEach-Object {
        if (Aprovado $pa.Ap $_.Name) { $itens += @{ Nome = $_.Name; Arquivo = $_.FullName } }
    }
}

foreach ($i in $itens) {
    if ($Listar) { "{0} => {1}{2}" -f $i.Nome, $i.Cmd, $i.Arquivo; continue }
    try {
        if ($i.Arquivo) { Start-Process -FilePath $i.Arquivo -ErrorAction Stop }
        else {
            $c = $i.Cmd.Trim()
            if ($c -match '^"([^"]+)"\s*(.*)$') { $exe = $Matches[1]; $arg = $Matches[2] }
            elseif ($c -match '^(.+?\.exe)\s*(.*)$') { $exe = $Matches[1]; $arg = $Matches[2] }
            else { $exe = $c; $arg = '' }
            if ($arg) { Start-Process -FilePath $exe -ArgumentList $arg -ErrorAction Stop }
            else { Start-Process -FilePath $exe -ErrorAction Stop }
        }
        "OK   $($i.Nome)"
    } catch { "ERRO $($i.Nome): $($_.Exception.Message)" }
}
