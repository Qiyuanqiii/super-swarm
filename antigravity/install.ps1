[CmdletBinding()]
param(
    [ValidateSet('Install','Status','Uninstall')]
    [string]$Action = 'Install'
)
$ErrorActionPreference = 'Stop'
$node = Get-Command node.exe -CommandType Application -ErrorAction Stop | Select-Object -First 1
& $node.Source (Join-Path $PSScriptRoot 'tools\install.mjs') ($Action.ToLowerInvariant())
if ($LASTEXITCODE -ne 0) { throw 'Super Swarm could not complete the requested action.' }
