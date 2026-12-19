# Personal OpenCode setup, packaged for one-command setup on any machine

Fully templated config (no hardcoded paths), autonomous orchestrator (default agent auto-decomposes and dispatches), 34 registered subagents, 394 skills (115 bundled + 279 user), 14 MCP servers (+ an optional 15-server profile).

## Features (best of)

- Autonomous delegation mandate with built-in routing tables for 34 agents
- `<CONFIG_ROOT>` portable path convention
- Context-first workflow (mandatory context loading)
- Env-template install (secrets never committed)
- One-command install + uninstall + backup

## Requirements

bash 4+, optional npm (for plugins), optional git

### Platforms

| OS | Shell | Notes |
| --- | --- | --- |
| Linux | bash / zsh | env hook appended to `~/.bashrc` (and `~/.zshrc` when zsh is present) |
| macOS | zsh (default) | env hook appended to `~/.bashrc` and `~/.zshrc` |
| Windows | Git Bash / MSYS2 | PATH separator is `;`; `OPENCODE_BIN_DIRS` is also persisted as a user env var (via PowerShell) so the desktop app sees it without bash |

The installer detects the platform, preserves machine-specific files on re-runs (`env.sh`, `service.json`, `auth.json`, `.secrets`, `node_modules`), and tolerates files skipped by antivirus instead of aborting.

The shipped config targets **OpenCode V2 (2.x)** (canonical `plugins`, `mcp.servers`, `agents` keys). V2 normalizes legacy V1 keys, but V1 does not understand V2 shapes - pin your OpenCode major before installing.

Dependency manifests under `skill-libraries/` are not shipped, and `skills-user/` manifests are kept as `*.disabled`, so the GitHub dependency graph stays quiet. Rename them back (or `npm install` at use time) when you actually need those sample/skill dependencies.

## Quickstart

```bash
git clone <repo-url> opencode-dotfiles && cd opencode-dotfiles
./install.sh --dry-run   # preview first
./install.sh
# alternative: ./link.sh   (symlink the bundle instead of copying - repo edits go live,
#                           but it skips npm deps and user-skill installation)
# then: nano ~/.config/opencode/env.sh   (fill OPENCODE_BIN_DIRS)
opencode auth login
opencode doctor
```

## What you get

| Component | Count |
| ----------- | ------- |
| Primary agents | 2 |
| Subagents | 34 |
| Commands | 157 (+ openagents/ subdir) |
| Context | 5 subdirs + navigation.md |
| Skills | 394 (115 bundled + 279 user) |
| Plugins | 2 entries (opencode-skills-collection@5.0.0, oh-my-opencode-slim@3.0.9) |
| MCP servers | 14 (+ optional profile: profiles/mcp-snapshot.jsonc) |
| Model mappings | 1 preset (opencode-go) |
| Agent metadata | 1 file (agent-metadata.json) |
| TUI config | 1 file (tui.json) |
| Env loader | 1 file (tool/env/index.ts) |
| Skill manifest | 1 file (.oh-my-opencode-slim/skills-manifest.json) |

## Environment variables

| Variable | Required? | Description |
| ---------- | ----------- | ------------- |
| OPENCODE_BIN_DIRS | ✅ Always | Extra bin dirs prepended to local MCP servers' PATH (`:`-separated on macOS/Linux, `;` on Windows). The installer fills this automatically in `env.sh` |
| VOLTRA_ROOT | Optional | Filesystem MCP root |
| ARDUINO_SKETCH_ROOT | Optional | Arduino MCP sketch root (typically `$VOLTRA_ROOT/firmware`) |
| GITHUB_PERSONAL_ACCESS_TOKEN | Optional | GitHub MCP auth (env alternative to `{file:}` header) |
| TELEGRAM_BOT_TOKEN / TELEGRAM_CHAT_ID / TELEGRAM_BOT_USERNAME / TELEGRAM_IDLE_TIMEOUT / TELEGRAM_CHECK_INTERVAL / TELEGRAM_ENABLED | Optional | Telegram bot plugin |
| GEMINI_API_KEY | Optional | Optional LLM/provider |
| MINIMAX_API_KEY | Optional | Optional LLM/provider |

## Layout

```text
opencode-dotfiles/
├── install.sh                 # main installer (bash, POSIX-ish, no deps beyond bash+coreutils)
├── link.sh                    # stow-style alternative: symlink the bundle instead of copying
├── uninstall.sh               # safe uninstaller
├── README.md                  # curated "best of" + quickstart
├── GLOBAL-MANIFEST.md         # portability manifest (source machine inventory)
├── env.sh.template            # env template (installer generates env.sh from it)
├── .gitignore                 # bundle-level ignores
├── LICENSE                    # MIT text (year 2026, author "izz")
├── opencode.jsonc             # COPIED from ~/.config/opencode/opencode.jsonc
├── opencode.json              # COPIED
├── oh-my-opencode-slim.json   # COPIED
├── tui.json                   # COPIED
├── AGENTS.md                  # COPIED
├── package.json               # COPIED (this IS tracked in bundle — see .gitignore note)
├── package-lock.json          # pinned deps for `npm install` (plugin support)
├── agent/                     # COPIED (core/, subagents/)
├── agents/                    # COPIED (23 files)
├── command/                   # 157 commands (+ openagents/ subdir)
├── config/                    # COPIED (agent-metadata.json etc.)
├── context/                   # COPIED (5 subdirs + navigation.md)
├── plugins/                   # COPIED (claude-mem/ etc.)
├── profiles/                  # optional config profiles (mcp-snapshot.jsonc)
├── skills/                    # 115 bundled skills
├── skill-libraries/           # COPIED
├── snapshot/                  # raw my-opencode-config snapshot (provenance)
├── tool/                      # COPIED (env/index.ts etc.)
├── .oh-my-opencode-slim/      # COPIED (skills-manifest.json)
└── skills-user/               # COPY of ~/.agents/skills (279 skill dirs)
    └── .skill-lock.json       # COPY of ~/.agents/.skill-lock.json
```

## Uninstall

`./uninstall.sh` (backs up the config dir first)

Useful flags: `--dry-run` (preview), `--restore` (roll back to the most recent backup), `--keep-env` (keep `env.sh`), `--purge-skills` (also remove skills tracked in the skill lock; requires `--yes`).

## Portability notes

- `{env:}` templating only from process env (no .env auto-load → env.sh + bashrc hook)
- `permissions` in `opencode.jsonc` deny reads of env files (`.env*`, `env.sh`) and secret stores (`~/.secrets`, `~/.aws`, SSH keys, `*.pem`) so their contents never reach the model; `*.env.example` stays readable
- auth.json machine-specific; must re-generate via `opencode auth` per machine
- GitHub PAT required per-machine; place at `~/.secrets/gh-mcp-token` (the installer creates `~/.secrets`) or export `GITHUB_PERSONAL_ACCESS_TOKEN`
- claude-mem: not registered by default (V1-style plugin); see `plugins/claude-mem/README.md` to port it
- model role mappings via oh-my-opencode-slim preset (opencode-go); reinstall with `bunx oh-my-opencode-slim@latest install --no-tui --skills=yes --background-subagents=yes`

## Troubleshooting

- MCP servers not launching → `OPENCODE_BIN_DIRS` not set
- GitHub MCP 401 → missing PAT; place at `~/.secrets/gh-mcp-token`
- claude-mem silent → it is not registered on V2; see `plugins/claude-mem/README.md`
- skills missing → re-run `./install.sh --force`

## Related projects

Surveyed 2026-12-17 for ideas worth adapting:

| Project | What it brings |
| --- | --- |
| [joelhooks/opencode-config](https://github.com/joelhooks/opencode-config) | Swarm-style multi-agent orchestration on swarm-tools |
| [nexxeln/opencode-config](https://github.com/nexxeln/opencode-config) | Minimal, well-documented layout |
| [flpbalada/my-opencode-config](https://github.com/flpbalada/my-opencode-config) | Skills-as-executable-knowledge framing |
| [jjmartres/opencode](https://github.com/jjmartres/opencode) | Stow-based deployment, markdownlint + pre-commit hygiene |
| [archibate/dotfiles-opencode](https://github.com/archibate/dotfiles-opencode) | Safety-first prompting, brainstorm → task-list workflow |

## Footer

Link to: [GLOBAL-MANIFEST.md](GLOBAL-MANIFEST.md)
