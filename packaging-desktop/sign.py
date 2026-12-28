"""Sign exactly the three tested packages in a main-branch release build."""
import hashlib
import json
import os
from pathlib import Path
import re
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
from updates import PLATFORMS, verify_manifest, version

root = Path("dist")
number = re.search(r'^VERSION = "([0-9.]+)"', Path("app/server.py").read_text(), re.M)[1]
version(number)
files = sorted(f"Goalbook-{number}-{suffix}" for suffix in PLATFORMS.values())
hashes = {name: hashlib.sha256((root / name).read_bytes()).hexdigest() for name in files}
body = json.dumps({"version": number, "sha256": hashes}, sort_keys=True).encode()
key = Ed25519PrivateKey.from_private_bytes(bytes.fromhex(os.environ.pop("GOALBOOK_ED25519")))
manifest = key.sign(body).hex().encode() + b"\n" + body
verify_manifest(manifest, "0.0")
(root / "goalbook-update.txt").write_bytes(manifest)
(root / "SHA256SUMS.txt").write_text("".join(f"{value}  {name}\n" for name, value in hashes.items()))
