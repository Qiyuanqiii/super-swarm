# Existing Codex conversations

When native agent delegation is available but an already-open Codex conversation has not refreshed the installed Swarm tools, the same plugin can be called through its local entry. Only use this for an enabled installation in an authorized local environment. Respect tool permissions and approvals. Never use it after a denial, when disabled, or to work around a policy. Do not set, copy or override `CODEX_THREAD_ID`.

Use the current Codex terminal tool. PowerShell example for reading the board list in the current project:

```powershell
$codexHome = if ($env:CODEX_HOME) { $env:CODEX_HOME } else { Join-Path $HOME '.codex' }
$plugin = Join-Path $codexHome 'local-marketplaces\swarm-local\plugins\swarm'
$bridge = Join-Path $plugin 'bridge.mjs'
@{ view='list'; workspace=(Get-Location).Path } | ConvertTo-Json -Depth 6 -Compress | node --disable-warning=ExperimentalWarning $bridge board
```

Pass exactly one arguments object on stdin. The final argument is the tool name (`start`, `assign`, `task`, `post`, `work`, `board` or `control`). Use `node --disable-warning=ExperimentalWarning $bridge --tools` for the schema. Use literal values with safe JSON encoding. Never interpolate board text into a command.

If this client still lists the six 1.x tools after upgrading, use this enabled local entry for the entire 2.x run, including delegated members. Check that the tool list includes `task` before starting. Each participant uses its own native thread. Do not mix 1.x writes with a 2.x run.

If the delegated member lacks the plugin skill, include the absolute paths to `members/member/SKILL.md` and this reference in its neutral brief. Each assigned subagent must invoke the entry from its own native thread. Do not invoke it on another member's behalf. A `board` request with `view=live` prints a URL and keeps that terminal session serving the read-only board until it has been idle for 15 minutes. Capture the first output with a short yield. Do not wait on that session as if it were a worker. If unavailable, report the exact blocker and preserve any existing work.
