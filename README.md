# OpenCode dotfiles

Universal, manifest-driven dotfiles for **OpenCode**, **Claude Code**, **Codex**,
and any client reading `~/.agents/skills`: an autonomous orchestrator, specialist
subagents, 158 command files (157 top-level + 1 nested), 123 bundled skills
(9 portable cross-agent skills, 3 OpenCode-native skills, and 111 category
pointers backed by a 102-category skill vault), and 14 MCP servers in the base
config. Paths are templated, and secrets are never committed.

See [BOOTSTRAP.md](BOOTSTRAP.md) for URL bootstrap, local-path installs, and
copy-pasteable agent prompts.

## What is in the bundle

| Component | Count | Location |
| --- | --- | --- |
| Manifest | 1 allowlist (`version: 1`) | `dotfiles.manifest.json` |
| Agent prompts | 36 files (23 specialists + 13 OpenAgents tree) | `agents/`, `agent/` |
| Commands | 158 files (157 top-level + 1 nested) | `command/` |
| Skills | 123 dirs (9 portable + 3 OpenCode-native + 111 vault pointers) + 102-category vault | `skills/`, `skill-libraries/` |
| MCP servers | 14 base + optional profile | `opencode.jsonc`, `profiles/` |
| Plugins | 2 configured; claude-mem + 2 disabled extras shipped | `opencode.jsonc`, `plugins/` |
| Custom tools | 8 | `tool/` |
| Context docs | full tree | `context/` |

The shipped config uses native **OpenCode V2** shapes (`permissions`, `agents`,
`commands`, `providers`, `mcp.servers`). V1 cannot read V2 shapes, so deploy this
bundle to V2 only.

## Requirements

- Node.js 18+ (zero-dependency portable installer `link.mjs` and bootstrapper `bootstrap.mjs`)
- git (to clone and update)
- npm (optional, only for plugin/tool dependencies or running `npm run lint:md`)
- bash 4+ only if you use the legacy `link.sh`

### Platforms

| OS | Shell | Notes |
| --- | --- | --- |
| Linux | any | `node link.mjs --yes` (or legacy `link.sh`) |
| macOS | any | `node link.mjs --yes` (or legacy `link.sh`) |
| Windows | PowerShell, cmd, Git Bash | `node link.mjs --yes`; directories use junctions (no admin needed) and files fall back to hash-tracked copies when symlinks are not permitted |

## Quickstart

```bash
git clone https://github.com/FlintsXzzz/opencode-dotfiles
cd opencode-dotfiles
node link.mjs --dry-run                 # show the plan, change nothing
node link.mjs --target all --dry-run    # preview portable ~/.agents/skills + OpenCode
node link.mjs --yes                     # install default opencode target
cp env.sh.template ~/.config/opencode/env.sh
# edit env.sh: OPENCODE_BIN_DIRS, optional VOLTRA_ROOT / ARDUINO_SKETCH_ROOT
opencode auth login
```

Or bootstrap directly from the repository URL (see [BOOTSTRAP.md](BOOTSTRAP.md)):

```bash
node bootstrap.mjs --from https://github.com/FlintsXzzz/opencode-dotfiles --target all --dry-run
node bootstrap.mjs --from https://github.com/FlintsXzzz/opencode-dotfiles --target all --yes
```

## Targets & CLI options

`link.mjs` reads `dotfiles.manifest.json` as its strict allowlist so repo-internal
metadata (`.github`, `.opencode`, `.slim`, `snapshot`, `profiles`, `tests`,
`README.md`, etc.) is never linked into your config directories.

| Target | Default directory | Installed entries |
| --- | --- | --- |
| `opencode` (default) | `${XDG_CONFIG_HOME:-$HOME/.config}/opencode` | OpenCode native config/dirs + 3 OpenCode skills + 9 portable skills + 111 category pointers + `skill-libraries` |
| `agents` | `$HOME/.agents/skills` | 9 portable skills only (add `--with-vault` for 111 pointers + `skill-libraries`) |
| `claude` | `$HOME/.claude/skills` | 9 portable skills only (add `--with-vault` for 111 pointers + `skill-libraries`) |
| `codex` | `$HOME/.agents/skills` | Alias of `agents` (prevents duplicate installs) |
| `all` | `$HOME/.agents/skills` + `${XDG_CONFIG_HOME:-$HOME/.config}/opencode` | 9 portable skills once in `~/.agents/skills`; OpenCode native entries + 3 OpenCode skills + vault in `~/.config/opencode` (no duplicate portable skills) |

Key flags supported by both `link.mjs` and `bootstrap.mjs`:

- `--target <opencode|agents|claude|codex|all>` — choose install target (`--config-dir` overrides a single target, and fails fast if combined with `--target all`).
- `--with-vault` — opt in to the 111 category pointers and `skill-libraries` vault on `agents`, `claude`, or `codex`.
- `--mode <auto|link|copy>` — `auto` links (junctions on Windows, hash-tracked file copy fallback if symlinks are disallowed), `link` forces symlinks/junctions, `copy` copies all entries with SHA-256 tracking in `.dotfiles-managed.json`.
- `--dry-run` — preview the exact plan with zero disk writes.
- `--json` — emit pure JSON to stdout for scripts and agents.
- `--uninstall` — remove only entries tracked in `.dotfiles-managed.json`.
- `--yes` — non-interactive confirmation (non-TTY runs without `--yes` fail safely with exit code 1 and zero disk changes).

### Relink, update-copy, and backup semantics

- **Exact bundle link (`skip`)**: already linked to the exact bundle entry — untouched.
- **Bundle symlink (`relink`)**: an existing symlink pointing elsewhere inside this bundle (including broken symlinks into the bundle) is replaced in place without creating a `.bak.*` backup.
- **Managed copy (`update-copy`)**: in `--mode copy` or Windows file-copy fallback, if the local file/dir hash still matches `.dotfiles-managed.json` and the bundle changed, it updates cleanly without `.bak.*` spam.
- **User files, modified copies, or external symlinks (`backup`)**: moved aside to `<name>.bak.<timestamp>` before linking/copying. External symlinks are checked with `lstat` and are never skipped even if their target has identical bytes.

## For agents

See [BOOTSTRAP.md](BOOTSTRAP.md) for copy-pasteable prompts per agent.

```sh
node link.mjs --dry-run --json --target all
node link.mjs --yes --target all
```

- `--dry-run --json` inspects the exact plan with zero disk writes.
- `--yes` is required in non-interactive shells; a run with nothing to do exits 0.
- Unmanaged user entries and user-edited copies are backed up to `<name>.bak.<timestamp>` before replacement; nothing unmanaged is deleted.
- Sensitive paths (`.env`, `*.env.*` except `*.example`, `*env.sh`, `auth.json`, `*.pem`, `id_rsa*`, `.secrets`, `.aws`, `.ssh`) are hard-blocked by the installer.
- Re-run after `git pull` (or run `bootstrap.mjs`) to pick up bundle updates cleanly.

## Layout

```text
opencode-dotfiles/
├── dotfiles.manifest.json     # single-source-of-truth allowlist manifest
├── lib/installer.mjs          # zero-dep core installer engine
├── link.mjs                   # portable CLI linker (Node 18+, all platforms)
├── bootstrap.mjs              # URL / local-path bootstrap CLI
├── link.sh                    # legacy bash-only linker (OpenCode target)
├── tests/                     # node:test installer & repo integrity suites
├── BOOTSTRAP.md               # URL, local-path, and agent-prompt guide
├── opencode.jsonc             # main config: permissions, agents, MCPs, plugins
├── oh-my-opencode-slim.json   # model preset for the slim orchestrator plugin
├── tui.json                   # V1 TUI plugin list (legacy, excluded from install)
├── cli.json                   # V2 terminal client settings
├── AGENTS.md                  # global agent instructions
├── SECURITY.md
├── env.sh.template            # machine-local env template (copy to env.sh)
├── env.example                # optional plugin/provider keys
├── .env.example               # optional env vars for MCP servers
├── package.json               # test/lint scripts + bin entries + @opencode-ai/plugin
├── agent/                     # OpenAgents-style core + subagent prompts
├── agents/                    # flat specialist agents
├── command/                   # 158 slash command files (157 top-level + 1 nested)
├── config/                    # agent metadata
├── context/                   # context system (standards, workflows, UI dev)
├── plugins/                   # claude-mem.js, 2 disabled plugins, shared lib
├── profiles/                  # optional MCP profile (+ README, excluded from install)
├── skills/                    # 123 bundled skills (9 portable, 3 OpenCode, 111 pointers)
├── skill-libraries/           # the vault the pointers read (102 categories)
├── snapshot/                  # raw config snapshot for provenance (+ README, excluded)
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
(lower precedence than `~/.config/opencode/skills`). Using `--target all` places
the 9 portable skills once in `~/.agents/skills` and omits them from
`~/.config/opencode/skills` to prevent duplicate loading.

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
  provenance. Both are excluded from installation by `dotfiles.manifest.json`.
- Model role mappings live in `oh-my-opencode-slim.json`; the preset re-selects
  models per role, so adapt the model IDs to your account.

## Updating

```bash
git pull
node link.mjs --yes   # re-link or refresh managed copies; exact links are skipped
```

Or use `bootstrap.mjs` to fast-forward pull and apply in one command:

```bash
node bootstrap.mjs --from https://github.com/FlintsXzzz/opencode-dotfiles --target all --yes
```

## Uninstall

```bash
node link.mjs --uninstall --target opencode --dry-run
node link.mjs --uninstall --target opencode --yes
```

`--uninstall` removes only entries recorded in `.dotfiles-managed.json` whose
links still point into this bundle or whose copies still match their recorded
SHA-256 hash. Unmanaged user files and user-edited copies are preserved and
reported as `kept`. Rename any `<name>.bak.<timestamp>` backups you want to
restore. The bundle itself is never modified.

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
