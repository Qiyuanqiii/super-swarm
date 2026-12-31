#Requires -Version 5.1
[CmdletBinding()]
param([switch]$Uninstall)
$ErrorActionPreference = 'Stop'
$root = if ($env:CODEX_HOME) { $env:CODEX_HOME } else { Join-Path $HOME '.codex' }
$root = [IO.Path]::GetFullPath($root)
$market = Join-Path $root 'local-marketplaces\swarm-local'
$entry = Join-Path $root 'skills\swarm'
$source = Join-Path $PSScriptRoot 'plugins\swarm'
$marker = '.swarm-local-owner'
$tag = 'swarm@swarm-local'
$cli = (Get-Command codex -CommandType Application -ErrorAction Stop | Select-Object -First 1).Source
$targets = @($market,$entry)
function Invoke-SwarmCodex {
    param([string[]]$Arguments)
    $result = & $cli @Arguments
    if ($LASTEXITCODE -ne 0) { throw "Codex command failed: $($Arguments -join ' ')" }
    return $result
}
function Assert-SwarmTarget {
    param([string]$Path)
    $full = [IO.Path]::GetFullPath($Path)
    if ($full -notin $targets -or !$full.StartsWith($root.TrimEnd('\')+'\',[StringComparison]::OrdinalIgnoreCase)) {
        throw "Unexpected install path: $Path"
    }
    foreach ($parent in @($full,(Split-Path $full -Parent))) {
        if ((Test-Path -LiteralPath $parent) -and ((Get-Item -Force -LiteralPath $parent).Attributes -band [IO.FileAttributes]::ReparsePoint)) {
            throw "Refusing to replace a link: $parent"
        }
    }
    if (Test-Path -LiteralPath $full) {
        $signature = Join-Path $full $marker
        if (!(Test-Path -LiteralPath $signature -PathType Leaf) -or ((Get-Content -Raw -LiteralPath $signature).Trim() -ne $tag)) {
            throw "Existing location belongs to another installation: $full"
        }
    }
}
foreach ($target in $targets) { Assert-SwarmTarget $target }
$catalog = ((Invoke-SwarmCodex -Arguments @('plugin','marketplace','list','--json')) -join [Environment]::NewLine | ConvertFrom-Json).marketplaces
$ours = @($catalog | Where-Object {$_.name -eq 'swarm-local'})
if ($ours.Count -and ($ours[0].root -ne $market)) { throw 'The swarm-local marketplace already has another source.' }
if (!$Uninstall) {
    & node --disable-warning=ExperimentalWarning -e "const v=+process.versions.node.split('.')[0]; if (v<24) process.exit(1); require('node:sqlite')"
    if ($LASTEXITCODE -ne 0) { throw 'Install Node.js 24+ with node:sqlite before installing Swarm.' }
    foreach ($file in @('server.mjs','bridge.mjs','.mcp.json','.codex-plugin\plugin.json','skills\swarm\SKILL.md','members\member\SKILL.md','prompts\swarm.md',
        'lib\capacity.mjs','lib\coordination.mjs','lib\dashboard.mjs','lib\dispatch.mjs','lib\planning.mjs','lib\signals.mjs','lib\store.mjs','lib\swarm.mjs','lib\tasks.mjs',
        'skills\swarm\references\coordination.md','skills\swarm\scripts\task-counts.py',
        'lib\tools.mjs','lib\validation.mjs','ui\index.html','ui\ui.js','ui\style.css',
        'skills\swarm\assets\swarm.png','skills\swarm\assets\composer.png','skills\swarm\assets\logo.png')) {
        if (!(Test-Path -LiteralPath (Join-Path $source $file) -PathType Leaf)) { throw "Missing plugin file: $file" }
    }
    $version = (Get-Content -Raw -Encoding UTF8 -LiteralPath (Join-Path $source '.codex-plugin\plugin.json') | ConvertFrom-Json).version
}
$backups = Join-Path $root 'backups'
$backup = Join-Path $backups ('swarm-' + (Get-Date -Format 'yyyyMMdd-HHmmss-fff'))
if ((Test-Path -LiteralPath $backups) -and ((Get-Item -LiteralPath $backups).Attributes -band [IO.FileAttributes]::ReparsePoint)) {
    throw 'The backup directory is a link.'
}
New-Item -ItemType Directory -Path $backup -Force | Out-Null
$config = Join-Path $root 'config.toml'
if (Test-Path -LiteralPath $config) { Copy-Item -LiteralPath $config -Destination $backup }
$installed = $false
if ($ours.Count) {
    $info = ((Invoke-SwarmCodex -Arguments @('plugin','list','--marketplace','swarm-local','--json')) -join [Environment]::NewLine | ConvertFrom-Json).installed
    $installed = @($info | Where-Object {$_.pluginId -eq $tag}).Count -gt 0
}
# An open Windows server holds its working directory, but a CLI update clears
# files from *all* prior versions. Preserve assets still used by open clients.
function Assert-SwarmCachePath {
    param([string]$Path)
    for ($d=$Path; $d -ne $root.TrimEnd('\'); $d=Split-Path -Parent $d) {
        if (!$d -or ((Get-Item -LiteralPath $d -Force).Attributes -band [IO.FileAttributes]::ReparsePoint)) {
            throw 'Unexpected link in the old plugin cache.'
        }
    }
}
$cache = Join-Path $root 'plugins\cache\swarm-local\swarm'
$openFiles = @{}
if ($installed -and !$Uninstall -and (Test-Path -LiteralPath $cache -PathType Container)) {
    Assert-SwarmCachePath $cache
    foreach ($dir in Get-ChildItem -LiteralPath $cache -Directory) {
        if ($dir.Name -eq $version -or $dir.Name -notmatch '^\d+\.\d+\.\d+$') { continue }
        $assets = @('ui\index.html','ui\ui.js','ui\style.css',
            'skills\swarm\assets\swarm.png','skills\swarm\assets\logo.png','skills\swarm\assets\composer.png')
        if ($dir.Name -ne '1.0.1') { $assets += 'members\member\SKILL.md' }
        $saved = @{}
        foreach ($asset in $assets) {
            $file = Join-Path $dir.FullName $asset
            if (Test-Path -LiteralPath $file -PathType Leaf) {
                Assert-SwarmCachePath $file
                $saved[$asset] = [IO.File]::ReadAllBytes($file)
            }
        }
        if ($saved.Count) { $openFiles[$dir.FullName] = $saved }
    }
}
if ($Uninstall -and $installed) { Invoke-SwarmCodex -Arguments @('plugin','remove',$tag) }
if ($Uninstall -and $ours.Count) { Invoke-SwarmCodex -Arguments @('plugin','marketplace','remove','swarm-local') }
foreach ($target in $targets) {
    if (Test-Path -LiteralPath $target) {
        Assert-SwarmTarget $target
        $dest = [IO.Path]::GetFullPath((Join-Path $backup (Split-Path -Leaf $target)))
        if ((Split-Path -Parent $dest) -ne $backup -or (Test-Path -LiteralPath $dest)) { throw 'Invalid backup destination.' }
        Move-Item -LiteralPath $target -Destination $dest
    }
}
Write-Host "Backup: $backup"
# Desktop searches prompts separately from skills. Only replace an unchanged
# prompt installed by us. The previous entry and its receipt are now in $backup.
function Update-SwarmPrompt {
    $dir = Join-Path $root 'prompts'
    $path = Join-Path $dir 'swarm.md'
    $receipt = '.swarm-prompt.sha256'
    $previous = Join-Path $backup "swarm\$receipt"
    foreach ($item in @($dir, $path)) {
        if ((Test-Path -LiteralPath $item) -and ((Get-Item -LiteralPath $item -Force).Attributes -band [IO.FileAttributes]::ReparsePoint)) {
            Write-Warning "Skipping linked prompt path: $item"
            return
        }
    }
    if (Test-Path -LiteralPath $path) {
        if (!(Test-Path -LiteralPath $path -PathType Leaf) -or !(Test-Path -LiteralPath $previous -PathType Leaf) -or
            (Get-FileHash -LiteralPath $path).Hash -ne (Get-Content -LiteralPath $previous -Raw).Trim()) {
            Write-Warning "Keeping existing $path. Use the Swarm skill with @Swarm."
            return
        }
        Move-Item -LiteralPath $path -Destination $backup
    }
    if ($Uninstall) { return }
    $template = Join-Path $source 'prompts\swarm.md'
    New-Item -ItemType Directory -Path $dir -Force | Out-Null
    [IO.File]::Copy($template, $path, $false)
    Set-Content -LiteralPath (Join-Path $entry $receipt) -Encoding ascii -Value (Get-FileHash -LiteralPath $template).Hash
}
if ($Uninstall) {
    Update-SwarmPrompt
    Write-Host 'Uninstalled Swarm. The local board history was preserved.'
    return
}
New-Item -ItemType Directory -Path (Join-Path $market 'plugins') -Force | Out-Null
New-Item -ItemType Directory -Path (Split-Path -Parent $entry) -Force | Out-Null
Set-Content -LiteralPath (Join-Path $market $marker) -Encoding ascii -Value $tag
Copy-Item -LiteralPath (Join-Path $PSScriptRoot '.agents') -Destination $market -Recurse -Force
Copy-Item -LiteralPath $source -Destination (Join-Path $market 'plugins') -Recurse -Force
if (!$ours.Count) { Invoke-SwarmCodex -Arguments @('plugin','marketplace','add',$market) }
$added = ((Invoke-SwarmCodex -Arguments @('plugin','add',$tag,'--json')) -join [Environment]::NewLine | ConvertFrom-Json)
if ($added.pluginId -ne $tag -or $added.version -ne $version) { throw 'Codex did not confirm the requested Swarm version.' }
# Restore assets only in directories retained by the CLI. Never restore an old manifest.
foreach ($oldCache in $openFiles.Keys) {
    if ((Test-Path -LiteralPath $oldCache -PathType Container) -and
        !(Get-ChildItem -LiteralPath $oldCache -Force | Select-Object -First 1)) {
        Assert-SwarmCachePath $oldCache
        foreach ($asset in $openFiles[$oldCache].Keys) {
            $target = Join-Path $oldCache $asset
            New-Item -ItemType Directory -Path (Split-Path -Parent $target) -Force | Out-Null
            [IO.File]::WriteAllBytes($target,$openFiles[$oldCache][$asset])
        }
    }
}
Copy-Item -LiteralPath (Join-Path $source 'skills\swarm') -Destination $entry -Recurse -Force
Set-Content -LiteralPath (Join-Path $entry $marker) -Encoding ascii -Value $tag
$registered = ((Invoke-SwarmCodex -Arguments @('plugin','list','--marketplace','swarm-local','--json')) -join [Environment]::NewLine | ConvertFrom-Json).installed
if (!($registered | Where-Object {$_.pluginId -eq $tag -and $_.enabled -and $_.version -eq $version})) { throw 'The requested Swarm version was not enabled.' }
Update-SwarmPrompt
Write-Host "Installed $tag $($added.version). Entry skill: $entry"
