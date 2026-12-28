"""No network, live keys or actual installations."""
import hashlib
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch
from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
from cryptography.hazmat.primitives.serialization import Encoding, PublicFormat

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "packaging-desktop"))
import updates


class Updates(unittest.TestCase):
    def setUp(self):
        key = Ed25519PrivateKey.generate()
        replace = patch.object(updates, "PUBLIC_KEY", key.public_key().public_bytes(Encoding.Raw, PublicFormat.Raw).hex())
        replace.start()
        self.addCleanup(replace.stop)
        self.name = "Goalbook-2.13-" + updates.PLATFORMS[sys.platform]
        digest = hashlib.sha256(b"sample").hexdigest()
        body = json.dumps({"version": "2.13", "sha256": {self.name: digest}}).encode()
        self.signed = key.sign(body).hex().encode() + b"\n" + body

    def test_version_and_signature(self):
        self.assertIsNone(updates.verify_manifest(self.signed, "2.13.0"))
        self.assertIsNone(updates.verify_manifest(self.signed, "2.14"))
        with self.assertRaises(InvalidSignature):
            updates.verify_manifest(self.signed + b" ", "2.12")
        with self.assertRaises(ValueError):
            updates.version("2.13-beta")

    def test_download_and_recheck(self):
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp)
            with patch.object(updates, "fetch", side_effect=[self.signed, b"bad"]), self.assertRaises(ValueError):
                updates.check("2.9", folder)
            self.assertFalse(list(folder.iterdir()))
            with patch.object(updates, "fetch", side_effect=[self.signed, b"sample"]):
                ready = updates.check("2.9", folder)
            self.assertEqual(ready[1], folder / self.name)
            ready[1].write_bytes(b"changed")
            with self.assertRaises(ValueError):
                updates.install(ready)


if __name__ == "__main__":
    unittest.main()
