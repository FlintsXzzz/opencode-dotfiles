#!/usr/bin/env bash
set -euo pipefail

# opencode-dotfiles installer (universal)
# Installs the portable dotfiles bundle into ~/.config/opencode and ~/.agents/skills
# Works on Linux, macOS and Windows (Git Bash / MSYS2).

usage() {
  cat <<'EOF'
Usage: install.sh [--yes] [--no-deps] [--no-skills] [--force] [--dry-run] [--no-env] [--env-only]

Options:
  --yes        Accepted for compatibility (installer is non-interactive)
  --no-deps    Skip the npm install step
  --no-skills  Skip copying skills-user/ into ~/.agents/skills
  --force      Copy skills even when the destination already exists
  --dry-run    Show what would be done without changing anything
  --no-env     Do not write shell hooks or persist environment variables
  --env-only   Only set up env.sh, shell hooks and env persistence (no file
               copy, deps or skills) - used by link.sh after symlinking
  -h, --help   Show this help and exit
EOF
}

for arg in "$@"; do
  case "$arg" in
    -h|--help) usage; exit 0 ;;
  esac
done

### Platform detection
PLATFORM=other
PATH_SEP=":"
case "$(uname -s 2>/dev/null || echo unknown)" in
  MINGW*|MSYS*|CYGWIN*) PLATFORM=windows; PATH_SEP=";" ;;
  Darwin)              PLATFORM=macos ;;
  Linux)               PLATFORM=linux ;;
esac

### Location detection
BUNDLE_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

CONFIG_DEST="${XDG_CONFIG_HOME:-$HOME/.config}/opencode"
AGENTS_SKILLS="$HOME/.agents/skills"
SECRETS_DIR="$HOME/.secrets"

### Preflight checks

# Check bash version (no subprocess: BASH_VERSINFO is always set)
bash_version="${BASH_VERSINFO[0]:-0}"
min_bash=4
if [ "$bash_version" -lt "$min_bash" ]; then
  echo "Warning: Bash $bash_version detected, version $min_bash or higher recommended"
fi

# Check set -e safety
if ! command -v tar &>/dev/null; then
  echo "Warning: tar not found, some copy operations may fall back to cp"
fi
if ! command -v cp &>/dev/null; then
  echo "Warning: cp not found, aborting"
  exit 1
fi

# Warn if opencode not on PATH (non-fatal)
if ! command -v opencode &>/dev/null; then
  echo "Warning: opencode not found on PATH (non-fatal)"
fi

### Parse arguments
NO_DEPS=no
NO_SKILLS=kept
FORCE=no
DRY_RUN=no
PERSIST_ENV=yes
ENV_ONLY=no

while [[ $# -gt 0 ]]; do
  case "$1" in
    --yes)      : ;; # accepted for compatibility; the installer never prompts
    --no-deps)  NO_DEPS=yes ;;
    --no-skills) NO_SKILLS=skip ;;
    --force)    FORCE=yes ;;
    --dry-run)  DRY_RUN=yes ;;
    --no-env)   PERSIST_ENV=no ;;
    --env-only) ENV_ONLY=yes ;;
    *) echo "Unknown option: $1" >&2; exit 2 ;;
  esac
  shift
done

run() {
  if [ "$DRY_RUN" = yes ]; then
    printf '  [dry-run] %s\n' "$*"
  else
    "$@"
  fi
}

### Machine-specific files that must survive a reinstall
PRESERVE_ITEMS=(env.sh service.json auth.json .secrets node_modules)

### Ensure config destination parent directory exists
run mkdir -p "$(dirname "$CONFIG_DEST")"
run mkdir -p "$CONFIG_DEST"

### Backup existing config
BACKUP_DEST=""
if [ "$ENV_ONLY" != yes ] && [ -d "$CONFIG_DEST" ] && [ -n "$(ls -A "$CONFIG_DEST" 2>/dev/null)" ]; then
  # Always timestamp the backup (fresh and --force runs alike).
  # Disambiguate with a numeric suffix if a backup from the same
  # second already exists — otherwise mv would nest the config
  # inside that directory instead of creating a sibling backup.
  TIMESTAMP=$(date +%Y%m%d-%H%M%S)
  BACKUP_DEST="$CONFIG_DEST.bak.$TIMESTAMP"
  suffix=2
  while [ -e "$BACKUP_DEST" ]; do
    BACKUP_DEST="$CONFIG_DEST.bak.$TIMESTAMP-$suffix"
    suffix=$((suffix + 1))
  done
  if [ "$DRY_RUN" = yes ]; then
    echo "  [dry-run] mv $CONFIG_DEST $BACKUP_DEST"
  elif ! mv "$CONFIG_DEST" "$BACKUP_DEST"; then
    echo "Error: could not move $CONFIG_DEST" >&2
    echo "Hint: is OpenCode running? Close the app and retry." >&2
    exit 1
  else
    mkdir -p "$CONFIG_DEST"
  fi
  echo "Backed up previous config to $BACKUP_DEST"
fi

### Copy bundle content to config dest (skipped with --env-only)
# Exclude items that should not be copied into the config dir
EXCLUDES=(
  --exclude=node_modules
  --exclude=.git
  --exclude=env.sh
  --exclude=.env
  --exclude=.secrets
  --exclude='*.bak'
  --exclude=install.sh
  --exclude=uninstall.sh
  --exclude=link.sh
  --exclude=README.md
  --exclude=GLOBAL-MANIFEST.md
  --exclude=LICENSE
  --exclude=skills-user
  --exclude=skill-libraries
  --exclude=snapshot
  --exclude=.github
  --exclude=.slim
)

if [ "$ENV_ONLY" != yes ]; then
copy_ok=yes
if [ "$DRY_RUN" = yes ]; then
  echo "  [dry-run] copy bundle $BUNDLE_DIR -> $CONFIG_DEST"
elif command -v rsync &>/dev/null; then
  rsync -a "${EXCLUDES[@]}" "$BUNDLE_DIR"/. "$CONFIG_DEST"/ || copy_ok=no
else
  # Fallback: tar pipe with excludes. Archive from inside the bundle
  # (-C) so member names are relative (".") and land at the config root
  # instead of being nested under "$CONFIG_DEST/home/...".
  tar --exclude=node_modules --exclude=.git --exclude=env.sh --exclude=.env --exclude=.secrets \
      --exclude='*.bak' --exclude=install.sh --exclude=uninstall.sh --exclude=link.sh \
      --exclude=README.md --exclude=GLOBAL-MANIFEST.md --exclude=LICENSE \
      --exclude=skills-user --exclude=skill-libraries --exclude=snapshot \
      --exclude=.github --exclude=.slim \
      -cf - -C "$BUNDLE_DIR" . | tar -xf - -C "$CONFIG_DEST" || copy_ok=no
fi
if [ "$copy_ok" = no ]; then
  echo "Warning: copy reported errors; some files may be missing (e.g. blocked by antivirus)."
  echo "         Compare the source tree if anything looks off."
fi

# Windows: a static config cannot carry both separators. Rewrite the MCP PATH
# template in the INSTALLED copy only (never the bundle - link.sh symlinks it).
if [ "$DRY_RUN" != yes ] && [ "$PLATFORM" = windows ] && [ -f "$CONFIG_DEST/opencode.jsonc" ]; then
  sed -i 's/{env:OPENCODE_BIN_DIRS}:{env:PATH}/{env:OPENCODE_BIN_DIRS};{env:PATH}/g' "$CONFIG_DEST/opencode.jsonc"
  echo "Adjusted MCP PATH separator for Windows in installed config"
fi

### Restore machine-specific files from the backup
if [ -n "$BACKUP_DEST" ]; then
  for item in "${PRESERVE_ITEMS[@]}"; do
    if [ -e "$BACKUP_DEST/$item" ]; then
      if [ "$DRY_RUN" = yes ]; then
        echo "  [dry-run] preserve $item from previous config"
      else
        rm -rf "${CONFIG_DEST:?}/$item"
        mv "$BACKUP_DEST/$item" "$CONFIG_DEST/$item"
        echo "Preserved $item from previous config"
      fi
    fi
  done
fi
fi # ENV_ONLY

### Detect tool directories for OPENCODE_BIN_DIRS
to_native_dir() {
  # Windows: convert a POSIX path (Git Bash) to a native path when possible.
  # Command substitution strips cygpath's trailing newline.
  if [ "$PLATFORM" = windows ] && command -v cygpath >/dev/null 2>&1; then
    printf '%s' "$(cygpath -w "$1")"
  else
    printf '%s' "$1"
  fi
}

detect_bin_dirs() {
  local dirs=() cmd p
  for cmd in node npm bun opencode; do
    p=$(command -v "$cmd" 2>/dev/null) || continue
    [ -n "$p" ] || continue
    dirs+=("$(cd "$(dirname "$p")" && pwd)")
  done
  if [ "${#dirs[@]}" -gt 0 ]; then
    printf '%s\n' "${dirs[@]}" | awk '!seen[$0]++' | while IFS= read -r d; do to_native_dir "$d"; echo; done | paste -sd "$PATH_SEP" -
  fi
}

BIN_DIRS_NATIVE="$(detect_bin_dirs)"

### env.sh generation
TEMPLATE="$BUNDLE_DIR/env.sh.template"
if [ ! -f "$CONFIG_DEST/env.sh" ]; then
  run cp "$TEMPLATE" "$CONFIG_DEST/env.sh"
  echo "📝 Generated $CONFIG_DEST/env.sh from template"
fi

# CRLF-proof: a Windows checkout of the template would poison every export.
if [ "$DRY_RUN" != yes ] && [ -f "$CONFIG_DEST/env.sh" ] && grep -q $'\r' "$CONFIG_DEST/env.sh" 2>/dev/null; then
  tr -d '\r' < "$CONFIG_DEST/env.sh" > "$CONFIG_DEST/env.sh.tmp" && mv "$CONFIG_DEST/env.sh.tmp" "$CONFIG_DEST/env.sh"
  echo "Stripped CRLF line endings from env.sh"
fi

# Fill the OPENCODE_BIN_DIRS placeholder when we detected tool directories.
if [ "$DRY_RUN" != yes ] && [ -n "$BIN_DIRS_NATIVE" ] && [ -f "$CONFIG_DEST/env.sh" ] \
   && grep -q '/PATH/TO/' "$CONFIG_DEST/env.sh"; then
  ENV_TMP=$(mktemp)
  while IFS= read -r line || [ -n "$line" ]; do
    case "$line" in
      'export OPENCODE_BIN_DIRS='*) printf 'export OPENCODE_BIN_DIRS="%s"\n' "$BIN_DIRS_NATIVE" ;;
      *) printf '%s\n' "$line" ;;
    esac
  done < "$CONFIG_DEST/env.sh" > "$ENV_TMP"
  mv "$ENV_TMP" "$CONFIG_DEST/env.sh"
  echo "📝 Filled OPENCODE_BIN_DIRS=$BIN_DIRS_NATIVE in env.sh"
fi

# Check template has no <CONFIG_ROOT> literals
if grep -q '<CONFIG_ROOT>' "$TEMPLATE" 2>/dev/null; then
  echo "Warning: env.sh.template contains <CONFIG_ROOT> literal — consider using placeholders"
fi

### Shell hooks — idempotent append
HOOK_MARKER='# opencode portable env (generated by opencode-dotfiles install)'
HOOK_LINE='[ -f "${XDG_CONFIG_HOME:-$HOME/.config}/opencode/env.sh" ] && . "${XDG_CONFIG_HOME:-$HOME/.config}/opencode/env.sh"'

append_hook() {
  local rc="$1"
  if grep -qF "$HOOK_MARKER" "$rc" 2>/dev/null; then
    return 0
  fi
  if [ "$DRY_RUN" = yes ]; then
    echo "  [dry-run] append env hook to $rc"
    return 0
  fi
  {
    echo ""
    echo "$HOOK_MARKER"
    echo "$HOOK_LINE"
  } >> "$rc"
  echo "Added env hook to $rc"
}

if [ "$PERSIST_ENV" = yes ]; then
  append_hook "$HOME/.bashrc"
  if [ -f "$HOME/.zshrc" ] || command -v zsh >/dev/null 2>&1; then
    append_hook "$HOME/.zshrc"
  fi
  SHELL_NAME="$(basename "${SHELL:-}")"
  if [ "$SHELL_NAME" = "fish" ]; then
    echo "Note: fish detected — add equivalent to ~/.config/fish/config.fish:"
    echo '  test -f "$HOME/.config/opencode/env.sh"; and source "$HOME/.config/opencode/env.sh"'
  fi
fi

### Windows: persist env vars for the desktop app (bash hooks do not apply there)
if [ "$PERSIST_ENV" = yes ] && [ "$PLATFORM" = windows ] && [ -n "$BIN_DIRS_NATIVE" ]; then
  if command -v powershell.exe >/dev/null 2>&1; then
    CURRENT_BIN_DIRS=$(powershell.exe -NoProfile -Command "[Environment]::GetEnvironmentVariable('OPENCODE_BIN_DIRS','User')" 2>/dev/null | tr -d '\r')
    if [ -n "$CURRENT_BIN_DIRS" ]; then
      echo "Note: Windows user env OPENCODE_BIN_DIRS already set ($CURRENT_BIN_DIRS) — left untouched"
    elif [ "$DRY_RUN" = yes ]; then
      echo "  [dry-run] set Windows user env OPENCODE_BIN_DIRS=$BIN_DIRS_NATIVE"
    else
      OC_BIN_DIRS="$BIN_DIRS_NATIVE" powershell.exe -NoProfile -Command '[Environment]::SetEnvironmentVariable("OPENCODE_BIN_DIRS", $env:OC_BIN_DIRS, "User")' >/dev/null
      echo "Set Windows user env OPENCODE_BIN_DIRS=$BIN_DIRS_NATIVE"
    fi
  else
    echo "Note: powershell.exe unavailable — set OPENCODE_BIN_DIRS manually for the desktop app"
  fi
fi

### Deps: npm ci (locked) or npm install (unpinned fallback)
if [ "$ENV_ONLY" != yes ] && [ "$NO_DEPS" = "no" ]; then
  if [ "$DRY_RUN" = yes ]; then
    echo "  [dry-run] npm ci --ignore-scripts in $CONFIG_DEST"
  elif command -v npm &>/dev/null; then
    if [ -f "$CONFIG_DEST/package-lock.json" ]; then
      ( cd "$CONFIG_DEST" && npm ci --ignore-scripts 2>&1 ) || echo "Warning: npm ci had issues"
    else
      echo "Warning: no package-lock.json in bundle — resolving latest dependency versions (supply-chain risk)"
      ( cd "$CONFIG_DEST" && npm install --ignore-scripts 2>&1 ) || echo "Warning: npm install had issues"
    fi
  else
    echo "Warning: npm not found — skip deps step (non-fatal)"
  fi
fi

### Skills
if [ "$ENV_ONLY" != yes ] && [ "$NO_SKILLS" != "skip" ]; then
  run mkdir -p "$AGENTS_SKILLS"
  if [ "$DRY_RUN" = yes ]; then
    echo "  [dry-run] copy skills-user/* -> $AGENTS_SKILLS"
  elif [ "$FORCE" = "yes" ]; then
    cp -a "$BUNDLE_DIR"/skills-user/. "$AGENTS_SKILLS"/
  else
    # Copy each skill dir, skip if exists
    for skill_dir in "$BUNDLE_DIR"/skills-user/*/; do
      [ -d "$skill_dir" ] || continue
      skill_name="$(basename "$skill_dir")"
      target_dir="$AGENTS_SKILLS/$skill_name"
      if [ -d "$target_dir" ] && [ "$FORCE" != "yes" ]; then
        # skip existing unless --force
        :
      else
        cp -a "$skill_dir" "$target_dir"
      fi
    done
  fi
  # Copy .skill-lock.json to $HOME/.agents/.skill-lock.json.
  # Without --force, never clobber an existing lock silently: back it up first
  # so locally tracked skills are not lost.
  if [ "$DRY_RUN" != yes ]; then
    mkdir -p "$HOME/.agents"
    SRC_LOCK="$BUNDLE_DIR/skills-user/.skill-lock.json"
    DEST_LOCK="$HOME/.agents/.skill-lock.json"
    if [ -f "$DEST_LOCK" ] && [ "$FORCE" != "yes" ] && ! cmp -s "$SRC_LOCK" "$DEST_LOCK"; then
      LOCK_TIMESTAMP=$(date +%Y%m%d-%H%M%S)
      LOCK_BACKUP="$DEST_LOCK.bak.$LOCK_TIMESTAMP"
      suffix=2
      while [ -e "$LOCK_BACKUP" ]; do
        LOCK_BACKUP="$DEST_LOCK.bak.$LOCK_TIMESTAMP-$suffix"
        suffix=$((suffix + 1))
      done
      cp -p "$DEST_LOCK" "$LOCK_BACKUP"
      echo "Note: existing $DEST_LOCK backed up to $LOCK_BACKUP (use --force to overwrite silently)"
    fi
    cp -f "$SRC_LOCK" "$DEST_LOCK"
  fi
fi

### Secrets directory (path the shipped config expects)
if [ ! -d "$SECRETS_DIR" ]; then
  run mkdir -p "$SECRETS_DIR"
  [ "$DRY_RUN" = yes ] || chmod 700 "$SECRETS_DIR" 2>/dev/null || true
fi

### Validation: parse generated configs and summarize MCPs
if [ "$DRY_RUN" != yes ] && [ -f "$CONFIG_DEST/opencode.jsonc" ]; then
  if command -v node >/dev/null 2>&1; then
    node - "$CONFIG_DEST" <<'JS' || echo "Warning: config validation reported problems"
const fs = require("fs");
const path = require("path");
const root = process.argv[2];
function stripJsonc(src) {
  let out = "", inStr = false, esc = false, inLine = false, inBlock = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i], n = src[i + 1];
    if (inLine) { if (c === "\n") { inLine = false; out += c; } continue; }
    if (inBlock) { if (c === "*" && n === "/") { inBlock = false; i++; } continue; }
    if (inStr) {
      out += c;
      if (esc) esc = false;
      else if (c === "\\") esc = true;
      else if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') { inStr = true; out += c; continue; }
    if (c === "/" && n === "/") { inLine = true; i++; continue; }
    if (c === "/" && n === "*") { inBlock = true; i++; continue; }
    out += c;
  }
  return out;
}
let failed = false;
const main = path.join(root, "opencode.jsonc");
try {
  const cfg = JSON.parse(stripJsonc(fs.readFileSync(main, "utf8")));
  const mcp = (cfg.mcp && cfg.mcp.servers) || {};
  const on = Object.keys(mcp).filter((k) => !mcp[k].disabled);
  const off = Object.keys(mcp).filter((k) => mcp[k].disabled);
  console.log(`✔ ${main} parses`);
  console.log(`  MCPs enabled : ${on.join(", ") || "(none)"}`);
  console.log(`  MCPs disabled: ${off.join(", ") || "(none)"}`);
} catch (err) {
  failed = true;
  console.error(`✘ ${main}: ${err.message}`);
}
const preset = path.join(root, "oh-my-opencode-slim.json");
if (fs.existsSync(preset)) {
  try {
    JSON.parse(fs.readFileSync(preset, "utf8"));
    console.log(`✔ ${preset} parses`);
  } catch (err) {
    failed = true;
    console.error(`✘ ${preset}: ${err.message}`);
  }
}
process.exit(failed ? 1 : 0);
JS
  else
    echo "Note: node not found; skipping config validation"
  fi
fi

### Post-install summary
echo ""
echo "========================================="
echo "  Next steps"
echo "========================================="
echo "  Run: opencode auth login                 # re-auth; auth.json is machine-specific"
echo "  Edit:  $CONFIG_DEST/env.sh         # machine-local paths (VOLTRA_ROOT, etc.)"
echo "  GitHub MCP: place PAT at $SECRETS_DIR/gh-mcp-token"
if [ "$PLATFORM" = windows ]; then
  echo "  Windows: restart the app so it picks up user env vars"
fi
echo "  Verify:  opencode doctor / opencode mcp lists"
echo ""

if [ "$DRY_RUN" = yes ]; then
  echo "Dry run complete. Nothing was changed."
else
  echo "Installation complete."
fi
exit 0
