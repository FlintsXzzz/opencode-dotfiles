#!/usr/bin/env bash
set -euo pipefail

# opencode-dotfiles linker
# Symlinks the portable dotfiles bundle into ~/.config/opencode (GNU-stow-style)
# Unlike install.sh, nothing is copied: each top-level bundle entry becomes a
# symlink in the config dir, so edits in the bundle are live immediately.

# Usage: link.sh [--yes] [--config-dir DIR]

usage() {
  cat <<'EOF'
Usage: link.sh [--yes] [--config-dir DIR]

Options:
  --yes             Skip the confirmation prompt
  --config-dir DIR  Target config directory (default: ${XDG_CONFIG_HOME:-$HOME/.config}/opencode)
  -h, --help        Show this help and exit
EOF
}

### Parse arguments (before touching anything on disk)
YES=no
CONFIG_DEST=""

while [[ $# -gt 0 ]]; do
  case "$1" in
    -h|--help) usage; exit 0 ;;
    --yes)     YES=yes ;;
    --config-dir)
      if [[ $# -lt 2 ]]; then
        echo "Error: --config-dir requires a directory argument" >&2
        exit 2
      fi
      CONFIG_DEST="$2"
      shift
      ;;
    --config-dir=*)
      CONFIG_DEST="${1#--config-dir=}"
      ;;
    *) echo "Unknown option: $1" >&2; exit 2 ;;
  esac
  shift
done

if [[ -z "$CONFIG_DEST" ]]; then
  CONFIG_DEST="${XDG_CONFIG_HOME:-$HOME/.config}/opencode"
fi

### Symlink capability probe: on Windows without Developer Mode/admin, `ln -s`
### silently creates copies - which turns link mode into a non-idempotent mess.
probe_dir="$(mktemp -d)"
probe_ok=no
if ln -s "$probe_dir" "$probe_dir/probe" 2>/dev/null && [[ -L "$probe_dir/probe" ]]; then
  probe_ok=yes
fi
rm -rf "$probe_dir"
if [[ "$probe_ok" != yes ]]; then
  echo "Error: this system cannot create real symlinks." >&2
  echo "On Windows, enable Developer Mode (Settings > For developers) or run as admin," >&2
  echo "or start Git Bash with MSYS=winsymlinks:nativestrict. Otherwise use ./install.sh instead." >&2
  exit 2
fi

### Location detection
BUNDLE_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

### Helpers

# Resolve a path to an absolute path, following any symlink chain.
# Portable: no `readlink -f` (missing on macOS/BSD).
resolve() {
  local p="$1" t hops=0
  while [ -L "$p" ] && [ "$hops" -lt 40 ]; do
    t="$(readlink "$p")" || { p=""; break; }
    case "$t" in
      /*) p="$t" ;;
      *)  p="$(dirname "$p")/$t" ;;
    esac
    hops=$((hops + 1))
  done
  [ -n "$p" ] || return 0
  ( cd -P "$(dirname "$p")" 2>/dev/null && printf '%s/%s' "$(pwd -P)" "$(basename "$p")" ) || true
}

# True when $1 is a symlink resolving somewhere inside the bundle.
points_into_bundle() {
  local target="$1" resolved
  [[ -L "$target" ]] || return 1
  resolved="$(resolve "$target")"
  [[ -n "$resolved" ]] || return 1
  case "$resolved" in
    "$BUNDLE_DIR"/*) return 0 ;;
    *) return 1 ;;
  esac
}

# True when $1 is a symlink pointing exactly at bundle entry $2.
is_correct_link() {
  local target="$1" src="$2" resolved
  [[ -L "$target" ]] || return 1
  resolved="$(resolve "$target")"
  [[ -n "$resolved" && "$resolved" = "$(resolve "$src")" ]]
}

### Collect top-level bundle entries (hidden ones included)
shopt -s dotglob nullglob

TO_SKIP=()
TO_LINK=()
TO_RELINK=()
TO_BACKUP=()

for src in "$BUNDLE_DIR"/*; do
  name="$(basename "$src")"
  # Same exclusions as install.sh, plus link.sh itself: never link
  # machine-local, secret or non-runtime material into the config dir.
  case "$name" in
    .git|node_modules|link.sh|*.bak*|env.sh|.env|.secrets|install.sh|uninstall.sh|\
    README.md|GLOBAL-MANIFEST.md|LICENSE|skills-user|skill-libraries|snapshot|.github|.slim)
      continue ;;
  esac

  target="$CONFIG_DEST/$name"

  if is_correct_link "$target" "$src"; then
    TO_SKIP+=("$name")
  elif points_into_bundle "$target"; then
    # A symlink into the bundle that points elsewhere: replace it, no backup.
    TO_RELINK+=("$name")
  elif [[ -e "$target" || -L "$target" ]]; then
    TO_BACKUP+=("$name")
  else
    TO_LINK+=("$name")
  fi
done

### Show the plan
echo "Bundle: $BUNDLE_DIR"
echo "Target: $CONFIG_DEST"
echo ""
echo "  link:     ${#TO_LINK[@]}  (plus ${#TO_RELINK[@]} relink)"
echo "  skip:     ${#TO_SKIP[@]}  (already linked)"
echo "  backup:   ${#TO_BACKUP[@]}  (existing non-symlink entries)"
echo ""

### Confirm
if [[ "$YES" != "yes" ]]; then
  answer=""
  if ! read -r -p "Proceed? [y/N] " answer; then
    answer="" # EOF / non-interactive stdin: treat as "no" instead of dying under set -e
  fi
  case "$answer" in
    y|Y|yes|YES) : ;;
    *) echo "Aborted."; exit 1 ;;
  esac
fi

### Apply
mkdir -p "$CONFIG_DEST"

linked=0
skipped=0
backed_up=0

for name in ${TO_SKIP[@]+"${TO_SKIP[@]}"}; do
  skipped=$((skipped + 1))
done

for name in ${TO_LINK[@]+"${TO_LINK[@]}"}; do
  ln -s "$BUNDLE_DIR/$name" "$CONFIG_DEST/$name"
  linked=$((linked + 1))
done

for name in ${TO_RELINK[@]+"${TO_RELINK[@]}"}; do
  ln -sfn "$BUNDLE_DIR/$name" "$CONFIG_DEST/$name"
  linked=$((linked + 1))
done

for name in ${TO_BACKUP[@]+"${TO_BACKUP[@]}"}; do
  target="$CONFIG_DEST/$name"
  TIMESTAMP=$(date +%Y%m%d-%H%M%S)
  BACKUP="$target.bak.$TIMESTAMP"
  suffix=2
  while [[ -e "$BACKUP" || -L "$BACKUP" ]]; do
    BACKUP="$target.bak.$TIMESTAMP-$suffix"
    suffix=$((suffix + 1))
  done
  mv "$target" "$BACKUP"
  backed_up=$((backed_up + 1))
  echo "Backed up $target -> $BACKUP"
  ln -s "$BUNDLE_DIR/$name" "$target"
  linked=$((linked + 1))
done

### Env setup: reuse the installer's env logic (env.sh, shell hooks, Windows env)
DEFAULT_CONFIG_DEST="${XDG_CONFIG_HOME:-$HOME/.config}/opencode"
if [ "$CONFIG_DEST" = "$DEFAULT_CONFIG_DEST" ]; then
  bash "$BUNDLE_DIR/install.sh" --env-only --yes
else
  echo "Note: custom --config-dir given; env.sh/hook setup skipped (run install.sh --env-only yourself)."
fi

# Windows + link mode: the linked config is the bundle's, so the installer cannot
# rewrite its MCP PATH template (':' separator) without dirtying the repo.
case "$(uname -s 2>/dev/null || echo unknown)" in
  MINGW*|MSYS*|CYGWIN*)
    if grep -q '{env:OPENCODE_BIN_DIRS}:{env:PATH}' "$CONFIG_DEST/opencode.jsonc" 2>/dev/null; then
      echo "Warning: Windows + link mode: linked config uses ':' as the MCP PATH separator."
      echo "         Local MCP servers may get a malformed PATH. Use ./install.sh for a"
      echo "         platform-adjusted copy, or set the separator to ';' in the bundle config."
    fi
    ;;
esac

### Summary
echo ""
echo "========================================="
echo "  Linked:    $linked"
echo "  Skipped:   $skipped"
echo "  Backed up: $backed_up"
echo "========================================="
echo "Note: link mode does not run npm install or copy user skills;"
echo "      run ./install.sh once if you need plugin deps or ~/.agents/skills."
echo "Done. Config dir: $CONFIG_DEST"
exit 0
