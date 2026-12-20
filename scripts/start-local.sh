#!/bin/sh
set -eu
if ! command -v uv >/dev/null 2>&1; then
  echo "Installing uv using the official installer..."
  curl -LsSf https://astral.sh/uv/install.sh | sh
  PATH="$HOME/.local/bin:$PATH"
  export PATH
fi
command -v uv >/dev/null 2>&1 || { echo "uv was not found after installation" >&2; exit 1; }
script_dir=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
app_dir="$script_dir"
if [ ! -f "$app_dir/index.html" ]; then app_dir=$(dirname -- "$script_dir"); fi
if [ -f "$app_dir/package.json" ]; then app_dir="$app_dir/dist"; fi
exec uv run --script "$script_dir/local-server.py" "${1:-$app_dir}"
