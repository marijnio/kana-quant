#!/bin/bash
cd "$(dirname "$0")" || exit 1

resolve_node() {
  local candidate=""
  candidate=$(command -v node 2>/dev/null || true)
  if [ -n "$candidate" ] && [ -x "$candidate" ]; then
    printf '%s' "$candidate"
    return 0
  fi

  for dir in /opt/homebrew/bin /usr/local/bin "$HOME/.volta/bin" "$HOME/.fnm/current/bin" "$HOME/.asdf/shims" "$HOME/.local/share/mise/shims"; do
    if [ -x "$dir/node" ]; then
      printf '%s' "$dir/node"
      return 0
    fi
  done

  if [ -d "$HOME/.nvm/versions/node" ]; then
    local nvm_latest
    nvm_latest=$(ls -d "$HOME"/.nvm/versions/node/*/bin 2>/dev/null | sort -V | tail -n 1)
    if [ -n "$nvm_latest" ] && [ -x "$nvm_latest/node" ]; then
      printf '%s' "$nvm_latest/node"
      return 0
    fi
  fi

  if [ -f "$HOME/.zprofile" ]; then
    # shellcheck disable=SC1091
    source "$HOME/.zprofile" >/dev/null 2>&1 || true
    candidate=$(command -v node 2>/dev/null || true)
    if [ -n "$candidate" ] && [ -x "$candidate" ]; then
      printf '%s' "$candidate"
      return 0
    fi
  fi

  return 1
}

NODE_BIN=$(resolve_node || true)
if [ -z "$NODE_BIN" ]; then
  echo ""
  echo "[kana] Node.js 22+ was not found on this Mac."
  echo "Please install Node.js 22 LTS from https://nodejs.org and try again."
  echo ""
  read -r -p "Press Enter to close..."
  exit 1
fi

NODE_DIR=$(dirname "$NODE_BIN")
export PATH="$NODE_DIR:/opt/homebrew/bin:/usr/local/bin:$PATH"

"$NODE_BIN" "scripts/launch.mjs" "$@"
STATUS=$?
if [ $STATUS -ne 0 ]; then
  echo ""
  echo "[kana] Kana exited with an error (code $STATUS)."
  read -r -p "Press Enter to close..."
  exit $STATUS
fi
