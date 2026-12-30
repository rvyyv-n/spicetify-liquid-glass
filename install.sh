#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")" && pwd)"
SCHEME="Dark"
USE_SYMLINK=0

while [[ $# -gt 0 ]]; do
  case "$1" in
    --link) USE_SYMLINK=1; shift ;;
    --scheme)
      SCHEME="${2:-Dark}"
      shift 2
      ;;
    -h|--help)
      cat <<'USAGE'
Usage: ./install.sh [options]
  --scheme <name>  Initial color scheme (default: Dark; e.g. Light, Dark-Blue, Light-Graphite)
  --link           Symlink theme directory instead of copying (great for live edits)
USAGE
      exit 0
      ;;
    *)
      echo "Warning: ignoring unrecognized argument: $1" >&2
      shift
      ;;
  esac
done

SPICETIFY_BIN=""
for candidate in "$(command -v spicetify 2>/dev/null || true)" "${HOME}/.spicetify/spicetify" "/opt/homebrew/bin/spicetify" "/home/linuxbrew/.linuxbrew/bin/spicetify" "/usr/local/bin/spicetify"; do
  if [[ -n "$candidate" && -x "$candidate" ]]; then
    SPICETIFY_BIN="$candidate"
    break
  fi
done

if [[ -z "$SPICETIFY_BIN" ]]; then
  echo "Error: spicetify binary not found in PATH or ~/.spicetify."
  echo "Install Spicetify first (https://spicetify.app), then re-run ./install.sh."
  exit 1
fi

echo "==> Using Spicetify: $SPICETIFY_BIN"

CONFIG_INI="$("$SPICETIFY_BIN" -c 2>/dev/null | head -n 1 || true)"
if [[ -n "$CONFIG_INI" ]]; then
  SPICETIFY_DIR="$(dirname "$CONFIG_INI")"
else
  SPICETIFY_DIR="${HOME}/.config/spicetify"
fi

THEMES_DIR="${SPICETIFY_DIR}/Themes"
DEST_DIR="${THEMES_DIR}/LiquidGlass"
mkdir -p "$THEMES_DIR"

echo "==> Installing Liquid Glass theme..."
rm -rf "$DEST_DIR"
if [[ "$USE_SYMLINK" -eq 1 ]]; then
  ln -s "${ROOT_DIR}/themes/LiquidGlass" "$DEST_DIR"
  echo "    Linked: $DEST_DIR -> ${ROOT_DIR}/themes/LiquidGlass"
else
  cp -R "${ROOT_DIR}/themes/LiquidGlass" "$DEST_DIR"
  echo "    Copied: $DEST_DIR"
fi

echo "==> Configuring Spicetify (leaving your apps and extensions untouched)..."
"$SPICETIFY_BIN" config current_theme LiquidGlass color_scheme "$SCHEME"
"$SPICETIFY_BIN" config inject_css 1 inject_theme_js 1 replace_colors 1 overwrite_assets 1

echo "==> Applying Spicetify..."
if ! "$SPICETIFY_BIN" apply; then
  echo "==> Initial apply failed; running 'spicetify backup apply'..."
  "$SPICETIFY_BIN" backup apply
fi

cat <<'DONE'

All set!
1. Use the sun/moon button in the top-left capsule to switch Dark Graphite & Light Frosted.
2. Click the colored glass dot in the top-right capsule to customize accents,
   Glass Clarity (Liquid / Frosted / Clear), Hover Volume, and Artist Hero Gradient.
DONE
