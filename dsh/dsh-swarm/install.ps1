[CmdletBinding()]
param(
    [ValidateSet('Install','Status','Uninstall')]
    [string] $Action = 'Install',
    [string] $DshHome = $env:DSH_HOME
)
$ErrorActionPreference = 'Stop'
if ([string]::IsNullOrWhiteSpace($DshHome)) {
    $DshHome = Join-Path $HOME '.dsh'
}
$Node = Join-Path $DshHome 'dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe'
if (-not (Test-Path -LiteralPath $Node -PathType Leaf)) {
    $Node = Get-Command node.exe -CommandType Application -ErrorAction Stop |
        Select-Object -First 1 -ExpandProperty Source
}
& $Node (Join-Path $PSScriptRoot 'tools\install.mjs') $Action $DshHome
if ($LASTEXITCODE -ne 0) {
    throw "DSH Swarm $Action failed (exit $LASTEXITCODE)."
}
