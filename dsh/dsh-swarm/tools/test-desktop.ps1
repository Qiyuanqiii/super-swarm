[CmdletBinding()]
param(
    [string] $DesktopExe,
    [switch] $Installed,
    [string] $DshHome = $env:DSH_HOME
)
$ErrorActionPreference = 'Stop'
if (-not $DesktopExe) {
    $keys = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*',
            'HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*'
    $locations = Get-ItemProperty -Path $keys -ErrorAction SilentlyContinue |
        Where-Object { $_.DisplayName -eq 'DeepSeek Harness' -and $_.InstallLocation } |
        ForEach-Object { Join-Path $_.InstallLocation 'DeepSeek Harness.exe' } |
        Where-Object { Test-Path -LiteralPath $_ -PathType Leaf }
    $DesktopExe = $locations | Select-Object -First 1
}
if (-not $DesktopExe -or -not (Test-Path -LiteralPath $DesktopExe -PathType Leaf)) {
    throw 'Set -DesktopExe to the installed DeepSeek Harness.exe path.'
}
if ([string]::IsNullOrWhiteSpace($DshHome)) {
    $DshHome = Join-Path $HOME '.dsh'
}
$entry = if ($Installed) {
    Join-Path $DshHome 'profiles\desktop\addons\swarm\host.mjs'
} else {
    Join-Path $PSScriptRoot '..\host.mjs'
}
$previousEntry = $env:DSH_SWARM_TEST_ENTRY
$previousMode = $env:ELECTRON_RUN_AS_NODE
try {
    $env:DSH_SWARM_TEST_ENTRY = (Resolve-Path -LiteralPath $entry).Path
    $env:ELECTRON_RUN_AS_NODE = '1'
    & $DesktopExe (Join-Path $PSScriptRoot '..\test\runtime.test.mjs') 2>&1 |
        ForEach-Object { $_.ToString() }
    if ($LASTEXITCODE -ne 0) {
        throw "DSH runtime tests failed (exit $LASTEXITCODE)."
    }
} finally {
    $env:DSH_SWARM_TEST_ENTRY = $previousEntry
    $env:ELECTRON_RUN_AS_NODE = $previousMode
}
