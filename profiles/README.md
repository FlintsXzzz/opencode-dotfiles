# Config Profiles

Optional config fragments that are **not** active by default. Each profile is a
standalone `opencode.json(c)`-shaped file that can be merged into the global
config (or dropped into a project as its `opencode.json`).

`link.sh` exposes this directory inside the config dir, but nothing here is
loaded unless you merge it into an active config file.

## mcp-snapshot.jsonc

The MCP server set from the `my-opencode-config` snapshot (the live config of the
machine that synced on 2026-10-21), extracted in the nested `mcp.servers` schema
shape. `/home/hype` paths were templated to `{env:HOME}`.

**Composition** (15 servers):

| Relation to base `opencode.jsonc` | Servers |
| --- | --- |
| Overlap - merging overrides the base entry | `context7`, `supabase`, `github`, `sentry`, `playwright`, `firecrawl`, `exa` |
| Unique to this profile | `tinyfish`, `openwork`, `skillsmp`, `deepwiki`, `git`, `chrome-devtools`, `next-devtools`, `railway` |
| Only in base config | `sequential-thinking`, `vercel`, `filesystem`, `codegraph`, `semgrep` (disabled), `memory`, `arduino` |

Notable differences on the overlapping entries: `github` reads
`{file:~/.secrets/gh-mcp-token}` with `oauth: false`; `supabase` adds
`?read_only=true` plus a PAT header; `sentry` embeds an account path;
`playwright` launches a local `pw-mcp` binary instead of `npx @playwright/mcp`;
`firecrawl` uses the OAuth endpoint; `exa` sends `x-api-key` from `EXA_API_KEY`.

### Activation

- Global: merge the `mcp.servers` block into `~/.config/opencode/opencode.json(c)`.
  The base file currently uses the flat `mcp.<name>` shape; both shapes are
  accepted, so merge into whichever shape you keep.
- Per project: copy the file to the project as `opencode.json` (project config
  merges over global).

### Dependencies

- Secret files: `~/.secrets/tinyfish-key`, `~/.secrets/gh-mcp-token`,
  `~/.secrets/supabase-pat`; env: `EXA_API_KEY`.
- Local binaries under `{env:HOME}/.local/bin`: `pw-mcp`, `cdp-mcp`, `ndx-mcp`,
  `rly-mcp`; `uvx` for `mcp-server-git`.
- Some endpoints are account-specific: the `sentry` URL path and the `tinyfish`
  `connect_attempt_id` query parameter (ephemeral - regenerate it).
