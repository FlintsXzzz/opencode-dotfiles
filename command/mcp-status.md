---
description: One-shot MCP fleet health check — connection status, tool counts, secret-leak pre-check
---
Run this diagnostic, then report a compact table. Never print raw `/api/config` (secret leak) — only `/api/mcp`.

1. Fleet status: `opencode api GET /api/mcp` — per-server status + `N/M connected` summary; list any failed/error rows with their message.
2. Tool counts per namespace: via Code Mode `search({query:"<server>"})`, count `tools.<ns>.*` paths for each server.
3. Hygiene greps on `~/.config/opencode/opencode.jsonc` (or `opencode.json` if present): confirm zero occurrences of `sbp_`, `ghp_/github_pat_`, `Bearer sbp|Bearer ghp` etc. inline secrets (everything must be `{file:}`/`{env:}` interpolated); confirm JSONC/JSON parses.
4. Dangling processes: orphaned `opencode mcp auth` listeners (`ss -tlnp` for callback ports + matching processes); flag any.
5. Output: markdown table — `server | status | tools | auth mechanism` + a "needs attention" bullet list (failed servers, stray listeners, hygiene violations, stale `.bak-before-*` chain older than a month).

Finish with one line: overall verdict (healthy / degraded / broken).

$ARGUMENTS
