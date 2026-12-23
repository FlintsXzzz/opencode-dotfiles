# OpenCode dotfiles

Portable global OpenCode setup: an autonomous orchestrator, specialist subagents,
157 commands, 121 bundled skills backed by a 102-category skill vault, and 14 MCP
servers in the base config. Paths are templated, and secrets are never committed.

## What is in the bundle

| Component | Count | Location |
| --- | --- | --- |
| Agent prompts | 36 files (23 specialists + 13 OpenAgents tree) | `agents/`, `agent/` |
| Commands | 157 | `command/` |
| Skills | 121 dirs + 102-category vault | `skills/`, `skill-libraries/` |
| MCP servers | 14 base + optional profile | `opencode.jsonc`, `profiles/` |
| Plugins | 2 configured; claude-mem + 2 disabled extras shipped | `opencode.jsonc`, `plugins/` |
| Custom tools | 8 | `tool/` |
| Context docs | full tree | `context/` |

The shipped config uses native **OpenCode V2** shapes (`permissions`, `agents`,
`commands`, `providers`, `mcp.servers`). V1 cannot read V2 shapes, so deploy this
bundle to V2 only.

## Requirements

- Node.js 18+ (the portable linker, `link.mjs`)
- git (to clone and update)
- npm (optional, only for plugin and tool dependencies)
- bash 4+ only if you use the legacy `link.sh`

### Platforms

| OS | Shell | Notes |
| --- | --- | --- |
| Linux | any | `node link.mjs --yes` (or legacy `link.sh`) |
| macOS | any | `node link.mjs --yes` (or legacy `link.sh`) |
| Windows | PowerShell, cmd, Git Bash | `node link.mjs --yes`; directories are junctioned (no admin needed) and files are copied when symlinks are not permitted |

## Quickstart

```bash
git clone https://github.com/FlintsXzzz/opencode-dotfiles
cd opencode-dotfiles
node link.mjs --dry-run   # show the plan, change nothing
node link.mjs            # link; asks first (add --yes for non-interactive)
cp env.sh.template ~/.config/opencode/env.sh
# edit env.sh: OPENCODE_BIN_DIRS, optional VOLTRA_ROOT / ARDUINO_SKETCH_ROOT
opencode auth login
```

`link.mjs` symlinks every top-level bundle entry into
`${XDG_CONFIG_HOME:-$HOME/.config}/opencode` (GNU-stow style; on Windows it uses
junctions for directories and copies files when symlinks are not permitted).
Existing entries are moved aside as `<name>.bak.<timestamp>` first, and
re-running is idempotent. Use `--config-dir DIR` to target a different config
directory, `--dry-run` to preview, and `--help` for usage. `link.sh` is kept as
a bash-only legacy installer.

## For agents

The installer is non-interactive and idempotent, so agents can run it safely:

```sh
node link.mjs --yes
node link.mjs --dry-run   # inspect the plan without changing anything
```

- `--yes` never prompts; a run with nothing to do exits 0.
- Existing config entries are preserved as `<name>.bak.<timestamp>`; nothing is deleted.
- Machine-specific values belong in `env.sh`, secrets in `~/.secrets/` - never in this repo.
- Re-run after `git pull` to pick up bundle changes (Windows copies are refreshed when content differs).

## Layout

```text
opencode-dotfiles/
├── link.mjs                   # portable linker (Node 18+, all platforms)
├── link.sh                    # legacy bash-only linker
├── opencode.jsonc             # main config: permissions, agents, MCPs, plugins
├── oh-my-opencode-slim.json   # model preset for the slim orchestrator plugin
├── tui.json                   # V1 TUI plugin list (legacy)
├── cli.json                   # V2 terminal client settings
├── AGENTS.md                  # global agent instructions
├── SECURITY.md
├── env.sh.template            # machine-local env template (copy to env.sh)
├── env.example                # optional plugin/provider keys
├── .env.example               # optional env vars for MCP servers
├── package.json               # lint script + @opencode-ai/plugin dependency
├── agent/                     # OpenAgents-style core + subagent prompts
├── agents/                    # flat specialist agents
├── command/                   # 157 slash commands
├── config/                    # agent metadata
├── context/                   # context system (standards, workflows, UI dev)
├── plugins/                   # claude-mem.js, 2 disabled plugins, shared lib
├── profiles/                  # optional MCP profile (+ README)
├── skills/                    # 121 bundled skills (category pointers + real skills)
├── skill-libraries/           # the vault the pointers read (102 categories)
├── snapshot/                  # raw config snapshot for provenance (+ README)
├── tool/                      # 8 custom tools
├── .opencode/                 # project-local config used when working in this repo
└── .slim/deepwork/            # deepwork progress file from a prior session
```

## How the config is assembled

OpenCode merges every `opencode.json(c)` it discovers, from the global config
directory down to the current project. In the global directory both
`opencode.json` and `opencode.jsonc` are loaded and merged, so keep their keys
disjoint or put the override in the file you want to win.

Directory-based resources are discovered from the same config root:
`agents/`, `commands/`, `skills/`, `plugins/` and `tool/`. Skills are also read
from the compatibility locations `~/.claude/skills` and `~/.agents/skills`
(lower precedence than `~/.config/opencode/skills`).

The `skills/*-category-pointer/` skills are thin routers: each names a category
and tells the model to read individual skill files from
`~/.config/opencode/skill-libraries/<category>/<skill>/SKILL.md` on demand, which
keeps startup context small.

## Environment variables

| Variable | Required | Description |
| --- | --- | --- |
| `OPENCODE_BIN_DIRS` | Recommended | Extra bin dirs prepended to local MCP servers' `PATH` (`:`-separated on macOS/Linux, `;` on Windows) |
| `VOLTRA_ROOT` | Optional | Filesystem MCP root |
| `ARDUINO_SKETCH_ROOT` | Optional | Arduino MCP sketch root (typically `$VOLTRA_ROOT/firmware`) |
| `GITHUB_PERSONAL_ACCESS_TOKEN` | Optional | GitHub MCP auth (env alternative to a `{file:}` header) |
| `EXA_API_KEY` | Optional | Exa MCP key (the endpoint runs keyless without it) |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` | Optional | Telegram notification plugin (disabled by default) |
| `GEMINI_API_KEY`, `MINIMAX_API_KEY` | Optional | Optional LLM providers |

`{env:VAR}` templating reads the process environment only; OpenCode does not
auto-load `.env` files. Put machine values in `env.sh` and source it from your
shell profile.

## Portability notes

- `permissions` in `opencode.jsonc` deny reads of env files (`.env*`, `env.sh`)
  and secret stores (`~/.secrets`, `~/.aws`, SSH keys, `*.pem`) so their contents
  never reach the model; `*.env.example` stays readable.
- Auth is per-machine: run `opencode auth login` instead of copying `auth.json`.
- The GitHub MCP expects a PAT at `~/.secrets/gh-mcp-token` (or
  `GITHUB_PERSONAL_ACCESS_TOKEN`).
- `profiles/mcp-snapshot.jsonc` is an optional extra MCP set; `snapshot/` is raw
  provenance. Neither is active config, even though `link.mjs` exposes the
  directories in the config dir.
- Model role mappings live in `oh-my-opencode-slim.json`; the preset re-selects
  models per role, so adapt the model IDs to your account.

## Updating

```bash
git pull
node link.mjs --yes   # re-link; already-correct links are skipped
```

## Uninstall

`link.mjs` has no uninstall mode. Delete the entries in your config directory
that are symlinks into this bundle, then rename any `<name>.bak.<timestamp>`
backups you want to restore. The bundle itself is never modified.

## Related projects

Surveyed for ideas worth adapting:

| Project | What it brings |
| --- | --- |
| [joelhooks/opencode-config](https://github.com/joelhooks/opencode-config) | Swarm-style multi-agent orchestration on swarm-tools |
| [nexxeln/opencode-config](https://github.com/nexxeln/opencode-config) | Minimal, well-documented layout |
| [flpbalada/my-opencode-config](https://github.com/flpbalada/my-opencode-config) | Skills-as-executable-knowledge framing |
| [jjmartres/opencode](https://github.com/jjmartres/opencode) | Stow-based deployment, markdownlint + pre-commit hygiene |
| [archibate/dotfiles-opencode](https://github.com/archibate/dotfiles-opencode) | Safety-first prompting, brainstorm to task-list workflow |

## Security

See [SECURITY.md](SECURITY.md) for the reporting process and scope.
