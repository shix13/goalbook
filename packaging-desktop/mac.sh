#!/bin/bash
set -euo pipefail
app="dist/Goalbook.app"
codesign --verify --deep --strict "$app"
archs="$(lipo -archs "$app/Contents/MacOS/Goalbook")"
case "$archs" in
  *" "*) arch=Universal ;;
  arm64) arch=Apple-Silicon ;;
  x86_64) arch=Intel ;;
  *) exit 1 ;;
esac
dmg="dist/Goalbook-2.13-Mac-$arch.dmg"
stage="$(mktemp -d)"
trap 'rm -rf "$stage"' EXIT
ditto "$app" "$stage/Goalbook.app"
ln -s /Applications "$stage/Applications"
printf '%s\n' 'Drag Goalbook into Applications, then open it from Applications.' 'Goalbook is a community build without Apple notarization.' 'If blocked, review System Settings > Privacy & Security > Open Anyway after trying to open it. Only proceed if you trust the download.' 'Keep the Goalbook window open while planning. Closing it stops the server.' > "$stage/How to install.txt"
hdiutil create -quiet -volname Goalbook -srcfolder "$stage" -format UDZO "$dmg"
hdiutil verify -quiet "$dmg"
