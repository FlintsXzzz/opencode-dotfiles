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

### Location detection
BUNDLE_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

### Helpers

# Resolve a path (following symlinks) to an absolute path, if possible.
resolve() {
  readlink -f -- "$1" 2>/dev/null || true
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
  case "$name" in
    .git|node_modules|link.sh|*.bak*) continue ;;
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
  read -r -p "Proceed? [y/N] " answer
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

### Summary
echo ""
echo "========================================="
echo "  Linked:    $linked"
echo "  Skipped:   $skipped"
echo "  Backed up: $backed_up"
echo "========================================="
echo "Done. Config dir: $CONFIG_DEST"
exit 0
