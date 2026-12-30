#!/usr/bin/env bash
set -euo pipefail

SPICETIFY_BIN=""
for candidate in "$(command -v spicetify 2>/dev/null || true)" "${HOME}/.spicetify/spicetify" "/opt/homebrew/bin/spicetify" "/home/linuxbrew/.linuxbrew/bin/spicetify" "/usr/local/bin/spicetify"; do
  if [[ -n "$candidate" && -x "$candidate" ]]; then
    SPICETIFY_BIN="$candidate"
    break
  fi
done

if [[ -z "$SPICETIFY_BIN" ]]; then
  echo "Error: spicetify binary not found."
  exit 1
fi

CONFIG_INI="$("$SPICETIFY_BIN" -c 2>/dev/null | head -n 1 || true)"
if [[ -n "$CONFIG_INI" ]]; then
  SPICETIFY_DIR="$(dirname "$CONFIG_INI")"
else
  SPICETIFY_DIR="${HOME}/.config/spicetify"
fi

echo "==> Removing Liquid Glass theme files (leaving your apps and extensions untouched)..."
rm -rf "${SPICETIFY_DIR}/Themes/LiquidGlass"

CUR_THEME="$("$SPICETIFY_BIN" config current_theme 2>/dev/null | tr -d '[:space:]' || true)"
if [[ "$CUR_THEME" == "LiquidGlass" ]]; then
  "$SPICETIFY_BIN" config current_theme "" color_scheme "" || true
fi

echo "==> Re-applying Spicetify..."
"$SPICETIFY_BIN" apply

echo ""
echo "Removed Liquid Glass! Your custom apps and extensions remain untouched."
