#Requires -Version 5.1
[CmdletBinding()]
param(
    [ValidateSet('Install', 'Status', 'Uninstall')]
    [string]$Action = 'Install',
    [string]$ClaudeExe
)

$ErrorActionPreference = 'Stop'
$node = (Get-Command node.exe -CommandType Application -ErrorAction Stop | Select-Object -First 1).Source
if (-not $ClaudeExe) {
    # The standalone Desktop GUI is also called Claude.exe. Only run a CLI here.
    $candidate = Get-Command claude.exe -All -CommandType Application -ErrorAction SilentlyContinue |
        Where-Object { $_.VersionInfo.ProductName -eq 'Claude Code' } | Select-Object -First 1
    if ($candidate) { $ClaudeExe = $candidate.Source }
}
$parameters = @((Join-Path $PSScriptRoot 'tools\install.mjs'), $Action)
if ($ClaudeExe) { $parameters += (Resolve-Path -LiteralPath $ClaudeExe).Path }
& $node @parameters
if ($LASTEXITCODE -ne 0) { throw "Super Swarm $Action failed (exit $LASTEXITCODE)." }
