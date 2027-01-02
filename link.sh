#!/usr/bin/env bash
set -euo pipefail

# opencode-dotfiles linker (legacy bash installer)
# Symlinks the portable dotfiles bundle into ~/.config/opencode (GNU-stow-style).
# Prefer `node link.mjs` for universal multi-target support, dry-run, copy mode,
# and uninstall.

# Usage: link.sh [--yes] [--config-dir DIR]

usage() {
  cat <<'EOF'
Usage: link.sh [--yes] [--config-dir DIR]

Options:
  --yes             Skip the confirmation prompt
  --config-dir DIR  Target config directory (default: ${XDG_CONFIG_HOME:-$HOME/.config}/opencode)
  -h, --help        Show this help and exit

Note: For universal targets (opencode, agents, claude, codex, all), --dry-run,
--mode copy, --json, and --uninstall, use `node link.mjs --help`.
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
BUNDLE_DIR="$(cd -P "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"

### Helpers

# Portable path resolver (Linux GNU readlink, macOS/BSD python3, POSIX fallback).
resolve() {
  local p="$1" out=""
  if out="$(readlink -f -- "$p" 2>/dev/null)" && [[ -n "$out" ]]; then
    printf '%s\n' "$out"
    return
  fi
  if command -v python3 >/dev/null 2>&1; then
    python3 -c 'import os, sys; print(os.path.realpath(sys.argv[1]))' "$p" 2>/dev/null || true
    return
  fi
  if [[ -d "$p" ]]; then
    (cd -P -- "$p" 2>/dev/null && pwd -P) || true
  elif [[ -e "$p" ]]; then
    local dir base
    dir="$(dirname -- "$p")"
    base="$(basename -- "$p")"
    dir="$(cd -P -- "$dir" 2>/dev/null && pwd -P)" || return 0
    printf '%s/%s\n' "$dir" "$base"
  fi
}

# Normalize a possibly non-existent path by resolving its nearest existing ancestor.
normalize_target_path() {
  local p="$1"
  if [[ "$p" != /* ]]; then
    p="$PWD/$p"
  fi
  local existing="$p" suffix=""
  while [[ ! -e "$existing" && "$existing" != "/" ]]; do
    suffix="/$(basename -- "$existing")$suffix"
    existing="$(dirname -- "$existing")"
  done
  local resolved_ancestor
  resolved_ancestor="$(resolve "$existing")"
  if [[ -z "$resolved_ancestor" ]]; then
    resolved_ancestor="$existing"
  fi
  resolved_ancestor="${resolved_ancestor%/}"
  if [[ -z "$resolved_ancestor" ]]; then
    printf '/%s\n' "${suffix#/}"
  else
    printf '%s%s\n' "$resolved_ancestor" "$suffix"
  fi
}

RESOLVED_DEST="$(normalize_target_path "$CONFIG_DEST")"
RESOLVED_DEST="${RESOLVED_DEST%/}"
[[ -z "$RESOLVED_DEST" ]] && RESOLVED_DEST="/"

# Guard against self-linking or nested bundle/target directories.
if [[ "$RESOLVED_DEST" == "$BUNDLE_DIR" ]]; then
  echo "Error: target directory ($CONFIG_DEST) is the bundle itself; refusing to link." >&2
  exit 2
fi
case "$RESOLVED_DEST" in
  "$BUNDLE_DIR"/*)
    echo "Error: target directory ($CONFIG_DEST) is inside the bundle ($BUNDLE_DIR); refusing to link." >&2
    exit 2
    ;;
esac
if [[ "$RESOLVED_DEST" == "/" ]]; then
  echo "Error: bundle ($BUNDLE_DIR) is inside target directory ($CONFIG_DEST); refusing to link." >&2
  exit 2
fi
case "$BUNDLE_DIR" in
  "$RESOLVED_DEST"/*)
    echo "Error: bundle ($BUNDLE_DIR) is inside target directory ($CONFIG_DEST); refusing to link." >&2
    exit 2
    ;;
esac

# True when $1 is a symlink resolving somewhere inside the bundle (even if broken).
points_into_bundle() {
  local target="$1" resolved raw dir
  [[ -L "$target" ]] || return 1
  resolved="$(resolve "$target")"
  if [[ -z "$resolved" ]]; then
    raw="$(readlink "$target" 2>/dev/null || true)"
    [[ -n "$raw" ]] || return 1
    if [[ "$raw" == /* ]]; then
      resolved="$raw"
    else
      dir="$(dirname -- "$target")"
      resolved="$(normalize_target_path "$dir/$raw")"
    fi
  fi
  case "$resolved" in
    "$BUNDLE_DIR"/*) return 0 ;;
    *) return 1 ;;
  esac
}

# True when $1 is a symlink pointing exactly at bundle entry $2.
is_correct_link() {
  local target="$1" src="$2" resolved resolved_src
  [[ -L "$target" ]] || return 1
  resolved="$(resolve "$target")"
  resolved_src="$(resolve "$src")"
  [[ -n "$resolved" && -n "$resolved_src" && "$resolved" = "$resolved_src" ]]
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
    .git|.github|.opencode|.slim|snapshot|profiles|preflight.py|README.md|SECURITY.md|BOOTSTRAP.md|package.json|package-lock.json|.gitignore|.gitattributes|.markdownlint.yaml|.pre-commit-config.yaml|link.mjs|link.sh|bootstrap.mjs|dotfiles.manifest.json|lib|tests|.env.example|env.example|env.sh.template|tui.json|node_modules|*.bak*) continue ;;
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
