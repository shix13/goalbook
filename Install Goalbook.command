#!/bin/bash
set -euo pipefail
export PATH="/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin:$HOME/.local/bin:$PATH"
if [ "$(uname -s)" != Darwin ]; then echo "This installer is for macOS. See README.md for the manual launch method."; exit 1; fi
HERE="$(cd "$(dirname "$0")" && pwd)"
DEST="$HOME/Library/Application Support/Goal Tracker 2027"
DESKTOP="$(/usr/bin/osascript -e 'POSIX path of (path to desktop folder)')"
APP="${DESKTOP%/}/Goalbook 2027.app"
ID="local.jay.goalbook2027"
PYTHON="$(command -v python3 || true)"
if [ -z "$PYTHON" ] || ! "$PYTHON" -c 'import sys; assert sys.version_info >= (3,8)' >/dev/null 2>&1; then
  echo "Python 3.8+ is required. Install it with Homebrew (brew install python) or from python.org, then run this installer again."
  exit 1
fi
if [ -e "$APP" ]; then
  EXISTING_ID="$(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$APP/Contents/Info.plist" 2>/dev/null || true)"
  if [ "$EXISTING_ID" != "$ID" ]; then
    echo "A different desktop item already uses the name Goalbook 2027.app. Rename it before continuing."
    exit 1
  fi
fi
TMP="$(mktemp -d)"
STAGE="$DEST/app.new"
OLD_APP="$DEST/app.previous"
SWAPPED=""
finish() {
  # If anything failed after the swap, put the version that worked back.
  if [ "$SWAPPED" = "yes" ] && [ -d "$OLD_APP" ]; then
    /bin/bash "$DEST/app/launch.sh" --stop "$DEST/app" || true
    rm -rf "$DEST/app"
    mv "$OLD_APP" "$DEST/app"
    echo "The update did not finish, so the previous version was put back."
  fi
  rm -rf "$TMP" "$STAGE"
}
trap finish EXIT
mkdir -p "$DEST/data"
chmod 700 "$DEST/data"
# The previous copy is only deleted once a new one has started, so one left here is the copy that worked.
if [ -d "$OLD_APP" ]; then
  if [ -d "$DEST/app" ]; then
    /bin/bash "$DEST/app/launch.sh" --stop "$DEST/app" >/dev/null 2>&1 || true
    rm -rf "$DEST/app"
  fi
  mv "$OLD_APP" "$DEST/app"
fi
rm -rf "$STAGE" "$DEST/app.old"
mkdir -p "$STAGE/fonts" "$STAGE/vendor" "$STAGE/pets"
for NAME in server.py disk.py pin.py media.py videos.py years.py phone.py example.json icon.png launch.sh \
  index.html style.css extras.css core.js countries.js store.js sync.js art.js views.js memories.js years.js images.js pin.js pin.css videos.js rewards.js rewards.css tips.js week.js week.css accounts.js pet.js play.js pets/three.module.min.js pet.css calendar.js calendar.css app.js \
  phone.html phone.css phone.js phone-access.js vendor/qrcode.js vendor/LICENSE.txt pets/dog.webp pets/cat.webp pets/bird.webp pets/lizard.webp pets/LICENSE.txt \
  fonts/body.woff2 fonts/body-ext.woff2 fonts/display.woff2 fonts/display-ext.woff2 fonts/LICENSE.txt; do
  cp "$HERE/app/$NAME" "$STAGE/$NAME"
  if ! cmp -s "$HERE/app/$NAME" "$STAGE/$NAME"; then
    echo "Could not copy $NAME (is the disk full?). Nothing was changed."
    exit 1
  fi
done
chmod +x "$STAGE/launch.sh"
# Build a native Finder-launchable AppleScript application on the user's Mac.
cat > "$TMP/launcher.applescript" <<'APPLESCRIPT'
on run
  set launcherPath to (POSIX path of (path to home folder)) & "Library/Application Support/Goal Tracker 2027/app/launch.sh"
  try
    do shell script "/bin/bash " & quoted form of launcherPath
  on error errText
    display alert "Goalbook could not start" message errText as critical
  end try
end run
APPLESCRIPT
/usr/bin/osacompile -o "$TMP/Goalbook 2027.app" "$TMP/launcher.applescript"
PLIST="$TMP/Goalbook 2027.app/Contents/Info.plist"
/usr/libexec/PlistBuddy -c "Set :CFBundleIdentifier $ID" "$PLIST" || /usr/libexec/PlistBuddy -c "Add :CFBundleIdentifier string $ID" "$PLIST"
mkdir "$TMP/Goalbook.iconset"
for N in 16 32 128 256 512; do
  /usr/bin/sips -z "$N" "$N" "$STAGE/icon.png" --out "$TMP/Goalbook.iconset/icon_${N}x${N}.png" >/dev/null
  X=$((N*2))
  /usr/bin/sips -z "$X" "$X" "$STAGE/icon.png" --out "$TMP/Goalbook.iconset/icon_${N}x${N}@2x.png" >/dev/null
done
/usr/bin/iconutil -c icns "$TMP/Goalbook.iconset" -o "$TMP/Goalbook 2027.app/Contents/Resources/Goalbook.icns"
/usr/libexec/PlistBuddy -c 'Set :CFBundleIconFile Goalbook.icns' "$PLIST" || /usr/libexec/PlistBuddy -c 'Add :CFBundleIconFile string Goalbook.icns' "$PLIST"
# A recent osacompile adds an asset catalog that hides our icon. Editing the bundle also breaks its signature.
rm -f "$TMP/Goalbook 2027.app/Contents/Resources/Assets.car"
/usr/libexec/PlistBuddy -c 'Delete :CFBundleIconName' "$PLIST" >/dev/null 2>&1 || true
if [ -x /usr/bin/codesign ]; then
  /usr/bin/codesign --force --sign - "$TMP/Goalbook 2027.app" >/dev/null 2>&1 || echo "Note: the Desktop app could not be re-signed."
fi

# Everything new is ready, so now switch. Nothing installed has been touched until here.
/bin/bash "$STAGE/launch.sh" --stop "$DEST/app"
STAMP="$(date +%Y%m%d-%H%M%S)"
for TRACKER in "$DEST/data/tracker.json" "$DEST/data/years"/*/tracker.json; do
  [ -f "$TRACKER" ] || continue
  FOLDER="$(dirname "$TRACKER")/backups"
  mkdir -p "$FOLDER"
  chmod 700 "$FOLDER"
  cp "$TRACKER" "$FOLDER/upgrade-$STAMP.json"
  chmod 600 "$FOLDER/upgrade-$STAMP.json"
done
if [ -d "$DEST/app" ]; then
  mv "$DEST/app" "$OLD_APP"
  SWAPPED="yes"
fi
mv "$STAGE" "$DEST/app"
if ! /bin/bash "$DEST/app/launch.sh"; then
  echo "The new version could not start."
  exit 1
fi
SWAPPED=""
# Renamed first: app.previous must only ever mean "the update didn't finish".
if [ -d "$OLD_APP" ]; then mv "$OLD_APP" "$DEST/app.old"; fi
# Deleting it also removes the email reader that version 2.2 had.
rm -rf "$DEST/app.old"
# Move only an existing Goalbook app we identified, never another desktop item.
if [ -e "$APP" ]; then mv "$APP" "$TMP/previous.app"; fi
if ! mv "$TMP/Goalbook 2027.app" "$APP"; then
  if [ -e "$TMP/previous.app" ]; then mv "$TMP/previous.app" "$APP"; fi
  echo "Could not create the Desktop icon. Check Desktop access permissions."
  exit 1
fi
touch "$APP"
echo "Installed Goalbook 2027 on your Desktop."
echo "Your personal data lives in: $DEST/data"
