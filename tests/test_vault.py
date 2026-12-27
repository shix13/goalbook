"""End-to-end test with disposable encrypted disk images on macOS."""
import secrets
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import vault


@unittest.skipUnless(sys.platform == "darwin", "Requires macOS disk images")
class Vault(unittest.TestCase):
    def test_reopen_and_backup(self):
        password = secrets.token_hex(24)
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            path = root / "Test.sparsebundle"
            with vault.mounted(path, password) as volume:
                (volume / "plan").write_bytes(b"private")
            with vault.mounted(path, password) as volume:
                self.assertEqual((volume / "plan").read_bytes(), b"private")
            source = root / "test.goalbook"
            source.write_bytes(b"example")
            backup = vault.seal(source, password)
            with self.assertRaises(ValueError):
                vault.seal(source, password)
            with self.assertRaises(subprocess.CalledProcessError):
                with vault.mounted(backup, secrets.token_hex(24)):
                    self.fail("Opened encrypted backup with an unrelated passphrase")
            with vault.mounted(backup, password) as volume:
                self.assertEqual((volume / source.name).read_bytes(), source.read_bytes())


if __name__ == "__main__":
    unittest.main()
