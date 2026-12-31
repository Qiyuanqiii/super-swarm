#Requires -Version 5.1
# Exercise the installer shipped in the ZIP. The CI runner has no Codex account.
[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$Package,
    [switch]$UseInstalledCodex
)
$ErrorActionPreference = 'Stop'
$installer = (Resolve-Path -LiteralPath (Join-Path $Package 'install.ps1')).Path
$template = Join-Path $Package 'plugins\swarm\prompts\swarm.md'
$expected = (Get-FileHash -LiteralPath $template).Hash
if ((Get-Content -Raw -Encoding UTF8 -LiteralPath $template) -notmatch '(?m)^\$swarm\s*$') { throw 'Missing skill invocation' }
$oldHome = $env:CODEX_HOME
$oldPath = $env:PATH
# The real CLI cannot create its helper binaries under the system temp root.
$parent = if ($UseInstalledCodex) {
    (New-Item -ItemType Directory -Force -Path (Join-Path $PSScriptRoot '..\.check')).FullName
} else { [IO.Path]::GetTempPath() }
$temp = (Resolve-Path -LiteralPath $parent).Path.TrimEnd('\')
$testRoot = Join-Path $temp ('swarm-install-' + [guid]::NewGuid().ToString('N'))
$null = New-Item -ItemType Directory -Path $testRoot
try {
    $env:CODEX_HOME = $testRoot
    if (!$UseInstalledCodex) {
        # Stub only the registry CLI. The real installer handles all prompt files and receipts.
        $stub = Join-Path $testRoot 'codex.cmd'
        Set-Content -LiteralPath $stub -Encoding ascii -Value '@node "%~dp0registry.cjs" %*'
        Set-Content -LiteralPath (Join-Path $testRoot 'registry.cjs') -Encoding ascii -Value @'
const {existsSync,readFileSync}=require('node:fs')
const {join}=require('node:path')
const [command,action,sub]=process.argv.slice(2)
const root=join(__dirname,'local-marketplaces','swarm-local')
const json=value=>console.log(JSON.stringify(value))
if(command!=='plugin') throw Error('Unexpected CLI command')
if(action==='marketplace' && sub==='list') {
  json({marketplaces:existsSync(root)?[{name:'swarm-local',root}]:[]})
} else if(action==='list'||action==='add') {
  const {version}=JSON.parse(readFileSync(join(root,'plugins/swarm/.codex-plugin/plugin.json')))
  const info={pluginId:'swarm@swarm-local',version,enabled:true}
  json(action==='list'?{installed:[info]}:info)
} else if(action!=='remove' && !(action==='marketplace' && ['add','remove'].includes(sub))) throw Error(action)
'@
        $env:PATH = "$testRoot;$oldPath"
        if ((Get-Command codex -CommandType Application | Select-Object -First 1).Source -ne $stub) { throw 'Test CLI not selected' }
    }
    $promptFile = Join-Path $testRoot 'prompts\swarm.md'
    $receipt = Join-Path $testRoot 'skills\swarm\.swarm-prompt.sha256'
    & $installer
    foreach ($file in 'skills\swarm\references\coordination.md', 'skills\swarm\scripts\task-counts.py',
                      'local-marketplaces\swarm-local\plugins\swarm\lib\coordination.mjs',
                      'local-marketplaces\swarm-local\plugins\swarm\lib\capacity.mjs') {
        if (!(Test-Path -LiteralPath (Join-Path $testRoot $file) -PathType Leaf)) { throw "Missing installed file $file" }
    }
    if ((Get-FileHash -LiteralPath $promptFile).Hash -ne $expected) { throw 'Fresh install did not register the prompt' }
    Set-Content -LiteralPath $promptFile -Value 'Previous managed template' -Encoding ascii
    Set-Content -LiteralPath $receipt -Value (Get-FileHash -LiteralPath $promptFile).Hash -Encoding ascii
    & $installer
    if ((Get-FileHash -LiteralPath $promptFile).Hash -ne $expected) { throw 'Managed prompt did not upgrade' }
    & $installer -Uninstall
    if (Test-Path -LiteralPath $promptFile) { throw 'Managed prompt was left behind' }
    Set-Content -LiteralPath $promptFile -Value 'Personal prompt' -Encoding ascii
    $personal = (Get-FileHash -LiteralPath $promptFile).Hash
    & $installer
    if ((Get-FileHash -LiteralPath $promptFile).Hash -ne $personal) { throw 'User prompt overwritten' }
    & $installer -Uninstall
    if ((Get-FileHash -LiteralPath $promptFile).Hash -ne $personal) { throw 'User prompt removed' }
    Write-Output 'PASS Codex ZIP: fresh install, upgrade, removal and personal prompt preservation'
} finally {
    $env:CODEX_HOME = $oldHome
    $env:PATH = $oldPath
    $target = (Resolve-Path -LiteralPath $testRoot).Path
    if ((Split-Path -Parent $target) -ne $temp -or $target -ne $testRoot) { throw 'Unexpected installation test path' }
    Remove-Item -LiteralPath $target -Recurse -Force
}
