#!/bin/bash
# Builds the universal app and the two release files into release/.
set -euo pipefail
cd "$(dirname "$0")/.."

# Code signing fails inside iCloud-synced folders, so build outside the project.
export CARGO_TARGET_DIR="${CARGO_TARGET_DIR:-$HOME/Library/Caches/onesheet-target}"
export CI=true

npx --no-install tauri build --target universal-apple-darwin
bundle="$CARGO_TARGET_DIR/universal-apple-darwin/release/bundle"
mkdir -p release
cp "$bundle"/dmg/Onesheet_*_universal.dmg release/Onesheet.dmg
tar -czf release/Onesheet.tar.gz -C "$bundle/macos" Onesheet.app
lipo -archs "$bundle/macos/Onesheet.app/Contents/MacOS/onesheet"
(cd release && shasum -a 256 Onesheet.dmg Onesheet.tar.gz)
