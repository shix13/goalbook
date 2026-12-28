"""Opt-in desktop updates. Only signed, newer packages from this repository qualify."""
import hashlib
import json
import os
from pathlib import Path
import plistlib
import re
import ssl
import subprocess
import sys
import tempfile
import urllib.request
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PublicKey

RELEASES = "https://github.com/shix13/goalbook/releases/"
PUBLIC_KEY = "44762321214cb34854d3655ae3a7394db2d67d9a4735760162025ad8556cb53f"
PLATFORMS = {"darwin": "Mac-Universal.dmg", "win32": "Windows-x64-Setup.exe", "linux": "Linux.deb"}


def version(value):
    if not re.fullmatch(r"[0-9]{1,5}(?:\.[0-9]{1,5}){1,2}", value):
        raise ValueError("Invalid stable version")
    parts = tuple(map(int, value.split(".")))
    return parts + (0,) * (3 - len(parts))


def verify_manifest(raw, current):
    signature, body = raw.split(b"\n", 1)
    Ed25519PublicKey.from_public_bytes(bytes.fromhex(PUBLIC_KEY)).verify(bytes.fromhex(signature.decode("ascii")), body)
    release = json.loads(body)
    new = release["version"]
    if version(new) <= version(current):
        return None
    name = f"Goalbook-{new}-{PLATFORMS[sys.platform]}"
    return new, name, release["sha256"][name]


def fetch(path, limit):
    if getattr(sys, "frozen", False):
        import certifi
        context = ssl.create_default_context(cafile=certifi.where())
    else:
        context = ssl.create_default_context()
    with urllib.request.urlopen(RELEASES + path, timeout=20, context=context) as response:
        data = response.read(limit + 1)
        if len(data) > limit:
            raise ValueError("Unexpected download size")
        return data


def check(current, folder):
    result = verify_manifest(fetch("latest/download/goalbook-update.txt", 8192), current)
    if not result:
        return None
    new, name, digest = result
    target = folder / name
    if not target.is_file() or checksum(target) != digest:
        payload = fetch(f"download/v{new}/{name}", 128 * 1024 * 1024)
        if hashlib.sha256(payload).hexdigest() != digest:
            raise ValueError("Installer checksum mismatch")
        folder.mkdir(parents=True, exist_ok=True, mode=0o700)
        with tempfile.NamedTemporaryFile(dir=folder, delete=False) as temp:
            temp.write(payload)
        try:
            os.replace(temp.name, target)
        finally:
            Path(temp.name).unlink(missing_ok=True)
    return new, target, digest


def checksum(path):
    with path.open("rb") as source:
        digest = hashlib.sha256()
        for chunk in iter(lambda: source.read(1024 * 1024), b""):
            digest.update(chunk)
        return digest.hexdigest()


def install(update):
    new, path, digest = update
    if checksum(path) != digest:
        raise ValueError("The downloaded installer changed")
    if sys.platform == "win32":
        subprocess.Popen([str(path), "/SILENT", "/NORESTART", "/NOCLOSEAPPLICATIONS"],
                         cwd=str(path.parent))
    elif sys.platform == "linux":
        # The desktop's policy agent must authorize the package installation.
        subprocess.run(["/usr/bin/pkexec", "/usr/bin/dpkg", "--install", str(path)], check=True)
    else:
        install_mac(path, new, Path(sys.executable).resolve().parents[2])


def install_mac(path, new, app):
    if app.name != "Goalbook.app" or app.is_symlink() or not app.is_dir():
        raise ValueError("Move Goalbook.app into Applications to update it")
    with tempfile.TemporaryDirectory(dir=app.parent) as staging:
        staged = Path(staging) / app.name
        point = Path(tempfile.mkdtemp())
        subprocess.run(["/usr/bin/hdiutil", "attach", "-readonly", "-nobrowse",
                        "-mountpoint", str(point), str(path)], check=True)
        try:
            subprocess.run(["/usr/bin/ditto", str(point / app.name), str(staged)], check=True)
        finally:
            subprocess.run(["/usr/bin/hdiutil", "detach", str(point)], check=True)
        meta = plistlib.loads((staged / "Contents/Info.plist").read_bytes())
        if meta["CFBundleShortVersionString"] != new or meta["CFBundleIdentifier"] != "io.github.shix13.goalbook":
            raise ValueError("Unexpected application or version")
        subprocess.run(["/usr/bin/codesign", "--verify", "--deep", "--strict", str(staged)], check=True)
        # macOS swaps both directories in one operation. A failed swap keeps the original.
        import ctypes
        swap = ctypes.CDLL(None, use_errno=True).renamex_np
        if swap(os.fsencode(app), os.fsencode(staged), 0x00000002):  # RENAME_SWAP
            raise OSError(ctypes.get_errno(), "Could not replace Goalbook")
