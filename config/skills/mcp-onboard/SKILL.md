---
name: mcp-onboard
description: Checklist for adding a new MCP server to this machine's OpenCode (WSL2 Ubuntu, 2.0.32). Use when asked to install/add/connect a new MCP server, fix a failed MCP connection, or diagnose MCP auth. Covers auth-path choice, WSL UNC wrappers, secret hygiene, OAuth traps, and behavioral verification.
---

# MCP onboarding (this box: WSL2 / OpenCode 2.0.32)

## Decision tree — pick the auth path first

1. **Header/token available** (PAT or CLI-agnostic token the server accepts): remote server
   + `"oauth": false` + `headers: {"Authorization": "Bearer/Basic ... {file:~/.secrets/<name>"}`.
   Secret file 0600, no trailing newline. Never inline the token in config.
2. **CLI exists and backs its own MCP** (railway-style `railway mcp`): local stdio server
   via **wrapper script** (see UNC bug) — CLI session holds creds outside config.
   NB: some servers (railway) reject project/API tokens on MCP; CLI login is the only way.
3. **OAuth only**: ONE clean attempt. Open and complete the URL promptly —
   `opencode mcp auth <name>` expires client-side ("Authorization expired") but retrying is
   SAFE when `client_id` is a static URL (atlassian style). If `client_id` came from DCR
   (random UUID), only the FIRST attempt works: OpenCode caches the DCR client in the
   background service's memory; retries reuse it with the original port →
   `redirect_uri not allowed`. `opencode mcp logout <name>` clears credentials but NOT the
   cached registration. The daemon cannot be restarted mid-session. Workaround: token path.

## Config protocol

1. `cp opencode.json opencode.json.bak-before-<server>` (keep the chain).
2. Edit; then `python3 -c "import json; json.load(open(...))"` sanity check.
3. Diff against backup — verify purely additive.
4. Never print raw `/api/config` — it resolves `{file:}`/`{env:}` and LEAKS secrets
   (this leaked a GitHub PAT once). `/api/mcp` is the safe status endpoint.
5. Config is secret-free by design; opencode-synced pushes it at next session start.

## WSL UNC bug (local/CLI-backed servers)

Spawning a Node binary directly fails with `Cannot find module '\wsl...'`.
Fix EVERY time: wrapper `~/.local/bin/<name>-mcp`:

```bash
#!/usr/bin/env bash
export PATH="/home/hype/.local/node/bin:/usr/local/bin:/usr/bin:/bin"
exec /home/hype/.local/node/bin/<binary> <args> "$@"
```

chmod 755; point config at the wrapper. Existing: cdp-mcp, ndx-mcp, pw-mcp, rly-mcp.
Smoke-test via stdio: pipe initialize → notifications/initialized → tools/list into the
wrapper; expect serverInfo + tool count.

## 2.0.32 quirks (empirically proven)

- `tools:{"server_*":false}` gating is IGNORED by the runtime.
- Per-server `enabled:false` is IGNORED — disabling = REMOVE the block (note token
  survives in mcp-auth.json; re-enable = re-add block).
- `opencode mcp debug` does not exist (list/add/auth/logout only).

## Verification (no "connected" claim without behavioral proof)

1. `opencode api GET /api/mcp` → server row status + whole fleet count.
2. Tool namespace in catalog (`search({query:"<server>"})` in Code Mode) with counts.
3. Round-trip: a real read call through the MCP tool namespace.
4. Negative probe where security matters: write attempt expecting denial
   (e.g. read_only mode proves itself by trying `CREATE TABLE`).
5. Save outcome to memory (include auth mechanism, file paths, quirks hit).
6. If a token passed through chat, note rotation.

## Process hazards while driving auth flows

- `pkill -f 'mcp auth <name>'` self-matches — bracket one char: `pkill -f 'mcp auth nam[e]'`
  or kill by PID.
- Auth listener ports die with the attempt; NEVER hand the user a URL from a previous
  listener. Always extract URL + confirm own listener via `ss -tlnp` after extraction.
- Run `opencode mcp auth` as a background shell; do not poll repeatedly; you get the
  completion notification.
