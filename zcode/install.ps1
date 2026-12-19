#Requires -Version 5.1
[CmdletBinding()]
param(
    [ValidateSet('Install', 'Status', 'Uninstall')]
    [string]$Action = 'Install',
    [string]$ZCodeRoot
)
$ErrorActionPreference = 'Stop'
$node = (Get-Command node.exe -CommandType Application -ErrorAction Stop | Select-Object -First 1).Source
if (-not $ZCodeRoot) {
    $registry = @(
        'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall',
        'HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall',
        'HKLM:\Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall'
    )
    $locations = Get-ChildItem -LiteralPath $registry -ErrorAction SilentlyContinue |
        Get-ItemProperty -ErrorAction SilentlyContinue |
        Where-Object { $_.DisplayName -match '^ZCode(?:\s|$)' -and $_.InstallLocation } |
        Select-Object -ExpandProperty InstallLocation
    $candidates = @($locations) + @("$env:LOCALAPPDATA\Programs\ZCode", "$env:ProgramFiles\ZCode")
    $ZCodeRoot = $candidates | Where-Object {
        $_ -and (Test-Path -LiteralPath (Join-Path $_ 'resources\glm\zcode.cjs') -PathType Leaf)
    } | Select-Object -First 1
}
if (-not $ZCodeRoot) { throw 'ZCode Desktop not found. Supply -ZCodeRoot with its installation directory.' }
$cli = (Resolve-Path -LiteralPath (Join-Path $ZCodeRoot 'resources\glm\zcode.cjs')).Path
& $node (Join-Path $PSScriptRoot 'tools\install.mjs') $Action $cli
if ($LASTEXITCODE -ne 0) { throw "Super Swarm $Action failed (exit $LASTEXITCODE)." }
