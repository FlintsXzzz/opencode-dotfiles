# my-opencode-config snapshot (raw)

Contents of the `my-opencode-config` repository - a snapshot of a live
`~/.config/opencode` plus `~/.local/state/opencode`, pushed by the
`opencode-synced` plugin (last sync 2026-10-21) - merged into this repo on
2026-12-17 with unrelated histories.

What happened to it:

- **Harvested into the bundle** (commit `37a31806`): 148 commands to `command/`,
  9 tools to `tool/`, 3 plugin dirs to `plugins/`, and skills into the skill
  libraries.
- **MCP servers** extracted as an optional profile: `profiles/mcp-snapshot.jsonc`.
- **Remaining raw files kept here for provenance**: `AGENTS.md` (harness notes),
  `opencode.json` (full live config), `opencode-synced.jsonc` (sync plugin
  config), `model.json` (runtime model state).

These are raw, machine-specific files kept as history - not active config.
`link.sh` exposes the directory inside the config dir, but OpenCode does not
read `opencode.json(c)` files from subdirectories, so nothing here is loaded.
Copy a file out and adapt it if you want to reuse it.
