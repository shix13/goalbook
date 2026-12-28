#!/bin/bash
set -euo pipefail
root="$(mktemp -d)"
trap 'rm -rf "$root"' EXIT
chmod 755 "$root"
mkdir -p "$root/DEBIAN" "$root/usr/share/goalbook/app" "$root/usr/share/applications"
cat > "$root/DEBIAN/control" <<'EOF'
Package: goalbook
Version: 2.13
Architecture: all
Maintainer: Goalbook <115773037+shix13@users.noreply.github.com>
Depends: python3 (>= 3.8), python3-tk, xdg-utils, python3-cryptography, pkexec | policykit-1
Recommends: iproute2, openssl
Homepage: https://github.com/shix13/goalbook
Description: Local annual goal planner, habit tracker and journal
EOF
git ls-files -z app | while IFS= read -r -d '' file; do
  if [[ "$file" != *.sh ]]; then
    install -Dm644 "$file" "$root/usr/share/goalbook/$file"
  fi
done
install -Dm644 LICENSE "$root/usr/share/doc/goalbook/copyright"
install -Dm644 packaging-desktop/desktop.py "$root/usr/share/goalbook/bin/desktop.py"
install -Dm644 packaging-desktop/updates.py "$root/usr/share/goalbook/bin/updates.py"
cat > "$root/usr/share/applications/goalbook.desktop" <<'EOF'
[Desktop Entry]
Type=Application
Name=Goalbook
Comment=Plan your year, goals and habits
Icon=/usr/share/goalbook/app/icon.png
Exec=/usr/bin/python3 -B /usr/share/goalbook/bin/desktop.py
Terminal=false
Categories=Office;ProjectManagement;
EOF
mkdir -p dist
dpkg-deb --root-owner-group -Zxz --build "$root" dist/Goalbook-2.13-Linux.deb
