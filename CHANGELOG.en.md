# Super Swarm changelog

[简体中文](CHANGELOG.md) · [Installation by client](README.en.md#choose-your-client)

## Unreleased

- Independent reviewers may use host-authorized directory inspection, read-only Git, commands and tests. Use authorized separate verification output for caches and reports without editing submitted artifacts, and report any checks that could not run.
- Reuse complete join packets (DSH members read their first packet from the board); refresh on follow-up, revision changes or missing dependency results after a claim. Send directly to peers only when native addressing and waking are available.
- Distinct tasks may share the same brief. Task identity, write-scope exclusion and independent review remain unchanged.

## v2.2.0

For Codex, Qoder, DeepSeek Harness, Claude Code, Antigravity and ZCode.

### Collaboration and boards

- When a member moves from A to B, a late submission for A can no longer complete B or release tasks that depend on B.
- After a return or reopen, progress, blockers, submissions and reviews for an earlier revision cannot change the current result. Finishing a run requires independent approval of the latest revision.
- Lists show every running and paused board you can see, followed by the 30 most recently finished or stopped boards. Qoder's global embedded view shows up to 60 closed boards. These limits leave stored history intact. Paused boards still reserve their file scopes.

### Upgrading

1. Wrap up active runs in their original sessions and follow the [instructions for your client](README.en.md#choose-your-client). Keep your existing boards and database.
2. Reopen the client and start a fresh session to load the updated tools. In Codex, send `$swarm board`. The v2.2.0 ZIP includes the `prompts:swarm` template missing from the v2.1.2 release ZIP. The installer preserves personal prompts with that name.
3. Custom integrations must supply `task` and `revision` from the current task packet when reporting progress, reporting a blocker or submitting work. After a stale revision error, refresh the packet and check the assignment before retrying. Chat commands stay the same.

### Packages and tests

Each release set has six independent ZIPs and one `SHA256SUMS.txt`. In PowerShell, run `Get-FileHash .\codex-swarm-windows.zip -Algorithm SHA256` with your chosen filename and compare the result with the corresponding line for that version.

Run `node --test tests/*.test.mjs` from the repository root to check all six clients. CI runs the same scenarios against source and extracted packages. It also checks for missing files, version mismatches and archive corruption, and tests the Codex prompt installer. See the [release checks](codex/DEVELOPMENT.md#release-zips).
