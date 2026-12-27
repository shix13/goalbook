#!/bin/bash
# Build a per-user installer. Only publish after Apple accepts and staples it.
set -euo pipefail
cd "$(dirname "$0")/.."
if [ "${1:-}" != --check ]; then
  : "${SIGN_IDENTITY:?Set SIGN_IDENTITY to a Developer ID Application identity}"
  : "${NOTARY_PROFILE:?Set NOTARY_PROFILE to a notarytool keychain profile}"
fi
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
mkdir "$tmp/image"
bundle="$tmp/image/Install Goalbook.app"
cat > "$tmp/install.applescript" <<'APPLESCRIPT'
on run
  set installer to POSIX path of (path to resource "Install Goalbook.command")
  try
    do shell script "/bin/bash " & quoted form of installer
  on error messageText
    display alert "Installation failed" message messageText as critical
  end try
end run
APPLESCRIPT
osacompile -o "$bundle" "$tmp/install.applescript"
cp 'Install Goalbook.command' "$bundle/Contents/Resources/"
mkdir "$bundle/Contents/Resources/app"
git ls-files -z app | while IFS= read -r -d '' file; do
  mkdir -p "$bundle/Contents/Resources/$(dirname "$file")"
  cp "$file" "$bundle/Contents/Resources/$file"
done
cp LICENSE "$tmp/image/"
if [ "${1:-}" = --check ]; then
  codesign --force --sign - "$bundle"
else
  codesign --force --sign "$SIGN_IDENTITY" --timestamp --options runtime "$bundle"
fi
codesign --verify --strict --verbose "$bundle"
dmg="$tmp/Goalbook.dmg"
hdiutil create -quiet -volname Goalbook -srcfolder "$tmp/image" -format UDZO "$dmg"
hdiutil verify -quiet "$dmg"
if [ "${1:-}" = --check ]; then exit 0; fi
codesign --sign "$SIGN_IDENTITY" --timestamp "$dmg"
xcrun notarytool submit "$dmg" --keychain-profile "$NOTARY_PROFILE" --wait
xcrun stapler staple "$dmg"
xcrun stapler validate "$dmg"
cp "$dmg" Goalbook.dmg
