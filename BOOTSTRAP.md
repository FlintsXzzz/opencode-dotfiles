# Universal Bootstrap Guide

Install `FlintsXzzz/opencode-dotfiles` across **OpenCode**, **Claude Code**, **Codex**, and any client reading `~/.agents/skills` using a single manifest (`dotfiles.manifest.json`) and zero-dependency Node.js CLIs (`bootstrap.mjs` and `link.mjs`).

No `curl | sh`. Every destructive or live-home write supports `--dry-run --json` first and requires explicit confirmation (`--yes` in non-interactive shells).

## What gets installed per target

`dotfiles.manifest.json` defines three tiers and five targets:

| Target | Default path | Default contents | With `--with-vault` |
| --- | --- | --- | --- |
| `opencode` (default) | `${XDG_CONFIG_HOME:-$HOME/.config}/opencode` | OpenCode V2 config + native dirs + 3 OpenCode skills + 9 portable skills + 111 category pointers + `skill-libraries` | Included by default |
| `agents` | `$HOME/.agents/skills` | 9 standalone portable skills only | + 111 category pointers + `skill-libraries` |
| `claude` | `$HOME/.claude/skills` | 9 standalone portable skills only | + 111 category pointers + `skill-libraries` |
| `codex` | `$HOME/.agents/skills` | Alias of `agents` (prevents duplicate installs) | + 111 category pointers + `skill-libraries` |
| `all` | `$HOME/.agents/skills` + `${XDG_CONFIG_HOME:-$HOME/.config}/opencode` | 9 portable skills once in `~/.agents/skills`; OpenCode native config + 3 OpenCode skills + vault in `~/.config/opencode` (no duplicate portable skills) | Vault already included in OpenCode |

> Note: `--config-dir DIR` overrides the target path for single targets (`opencode`, `agents`, `claude`, `codex`) and is rejected when combined with `--target all`.
>
> Note on vault paths: the 111 category-pointer skills reference `~/.config/opencode/skill-libraries/<category>/<skill>/SKILL.md` by default; when installed with `--target agents|claude --with-vault`, `skill-libraries` is also exposed inside `<targetDir>/skill-libraries`.

## Flow 1: Taruh Link (from Repo URL)

If you have the repository URL and want a reproducible clone/fast-forward update into `${XDG_DATA_HOME:-$HOME/.local/share}/opencode-dotfiles` (or a custom `--dir`):

```bash
# Option A: clone once, then run bootstrap.mjs or link.mjs
git clone https://github.com/FlintsXzzz/opencode-dotfiles ~/.local/share/opencode-dotfiles
node ~/.local/share/opencode-dotfiles/link.mjs --target all --dry-run
node ~/.local/share/opencode-dotfiles/link.mjs --target all --yes

# Option B: use bootstrap.mjs directly (clones if absent, ff-only pull if clean)
node bootstrap.mjs --from https://github.com/FlintsXzzz/opencode-dotfiles --target all --dry-run
node bootstrap.mjs --from https://github.com/FlintsXzzz/opencode-dotfiles --target all --yes

# Pin a specific branch, tag, or commit SHA and custom checkout directory
node bootstrap.mjs \
  --from https://github.com/FlintsXzzz/opencode-dotfiles \
  --dir ~/src/opencode-dotfiles \
  --ref main \
  --target claude \
  --dry-run --json
```

Safety guarantees of `bootstrap.mjs`:

- `--dry-run` never clones, pulls, or creates directories on disk.
- If `--dir` already exists with uncommitted changes, `bootstrap.mjs` fails fast and never force-resets.
- Updates use `git pull --ff-only` via `execFileSync` (no shell interpolation).

## Flow 2: Point It (from a Local Checkout)

If you already cloned or downloaded the repository locally:

```bash
cd /path/to/opencode-dotfiles

# 1. Preview without touching disk
node link.mjs --target opencode --dry-run
node link.mjs --target agents --dry-run --json

# 2. Apply non-interactively
node link.mjs --target opencode --yes
node link.mjs --target agents --yes
node link.mjs --target claude --with-vault --yes
node link.mjs --target all --yes

# 3. Copy mode (or Windows without Developer Mode file symlinks)
node link.mjs --target agents --mode copy --yes

# 4. Safe uninstall (removes only entries tracked in .dotfiles-managed.json)
node link.mjs --uninstall --target agents --dry-run
node link.mjs --uninstall --target agents --yes
```

You can also invoke `bootstrap.mjs --from /path/to/opencode-dotfiles --target agents --dry-run` without `--dir` to run directly against the local checkout with zero cloning.

## Flow 3: Agent Prompts (Copy-Pasteable)

Paste one of these prompts into your coding agent so it inspects the manifest, previews changes safely, asks before modifying your live home directory, and never touches secrets.

### OpenCode

```text
Inspect FlintsXzzz/opencode-dotfiles (read dotfiles.manifest.json first).
Run `node link.mjs --target opencode --dry-run --json` (or `node bootstrap.mjs --from https://github.com/FlintsXzzz/opencode-dotfiles --target opencode --dry-run --json`) and show me the exact target path and action counts.
Do NOT modify ~/.config/opencode or any live home config until I confirm.
Never read, print, copy, or commit .env, *.env.* (except *.example), env.sh, auth.json, *.pem, ~/.secrets, ~/.aws, or ~/.ssh.
After I approve, run with `--yes` and verify no unintended `.bak.*` files were created.
```

### Claude Code

```text
Inspect dotfiles.manifest.json in FlintsXzzz/opencode-dotfiles.
Run `node link.mjs --target claude --dry-run --json` (add `--with-vault` only if I ask for the 111 category pointers) so only the 9 portable skills are targeted — never install opencode.jsonc, plugins, or tool into ~/.claude/skills.
Show me the dry-run JSON summary and wait for my confirmation before running with `--yes`.
Never read, print, edit, or transmit any secrets, .env files, env.sh, or auth.json.
```

### Codex

```text
Inspect dotfiles.manifest.json in FlintsXzzz/opencode-dotfiles.
Run `node link.mjs --target codex --dry-run --json` (which aliases ~/.agents/skills so skills are never duplicated).
Report the planned entries and wait for my confirmation before running `node link.mjs --target codex --yes`.
Never touch secrets, env files, or unmanaged files in ~/.agents/skills.
```

### River Pilot (Multi-Agent / All Targets)

```text
Read dotfiles.manifest.json in FlintsXzzz/opencode-dotfiles.
Preview a unified install with `node link.mjs --target all --dry-run --json` so the 9 portable skills go once into ~/.agents/skills and OpenCode native config + vault go into ~/.config/opencode without duplicating portable skills.
Ask for my confirmation before mutating live home directories, then apply with `--yes` and report the JSON result.
Never read, print, edit, or commit .env, env.sh, auth.json, *.pem, or ~/.secrets.
```

### Generic Agent (Custom Target or Local Path)

```text
Point at <LOCAL_PATH_OR_REPO_URL> and read dotfiles.manifest.json.
Run `node bootstrap.mjs --from <LOCAL_PATH_OR_REPO_URL> --target agents --dry-run --json` (or specify `--config-dir <DIR>` for a single custom target).
Never run without `--dry-run` first, never mutate live home directories before I confirm, and never read or transmit any .env, env.sh, auth.json, *.pem, ~/.secrets, ~/.aws, or ~/.ssh files.
```
