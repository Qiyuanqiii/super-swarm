#Requires -Version 5.1
[CmdletBinding()]
param([switch]$Uninstall)
# Keep the original command working for existing checkouts.
& (Join-Path $PSScriptRoot 'codex\install.ps1') @PSBoundParameters
