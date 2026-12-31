#!/bin/bash
# Installs or updates Onesheet from the latest GitHub release. Notes are kept.
set -euo pipefail

url="https://github.com/AmirFone/onesheet/releases/latest/download/Onesheet.tar.gz"
apps="/Applications"
if [ ! -w "$apps" ]; then
  apps="$HOME/Applications"
  mkdir -p "$apps"
fi

work="$(mktemp -d)"
echo "Downloading Onesheet..."
curl -fsSL "$url" | tar -xz -C "$work"
codesign --verify --deep --strict "$work/Onesheet.app"

if pkill -x onesheet; then sleep 1; fi
if [ -e "$apps/Onesheet.app" ]; then mv "$apps/Onesheet.app" "$work/previous.app"; fi
mv "$work/Onesheet.app" "$apps/"
open "$apps/Onesheet.app"
echo "Installed in $apps. Press Control Option N to show or hide it."
