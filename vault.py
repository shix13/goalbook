"""Optional macOS encrypted storage. Passwords only travel over stdin."""
import argparse
import getpass
from pathlib import Path
import subprocess
import sys
import tempfile
from contextlib import contextmanager

ROOT = Path(__file__).resolve().parent
DEFAULT = Path.home() / "Library/Application Support/Goal Tracker 2027/Goalbook.sparsebundle"


def image(password, *args):
    subprocess.run(["/usr/bin/hdiutil", *args, "-quiet", "-stdinpass"],
                   input=password.encode("utf-8"), check=True)


def seal(source, password):
    target = source.with_suffix(".goalbook.dmg")
    if source.suffix.lower() != ".goalbook" or not source.is_file():
        raise ValueError("Choose an exported .goalbook file")
    if target.exists():
        raise ValueError("That encrypted backup already exists")
    image(password, "create", "-encryption", "AES-256", "-volname", "Goalbook Backup",
          "-srcfolder", source, target)
    return target


@contextmanager
def mounted(path, password):
    if not path.exists():
        path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
        image(password, "create", "-type", "SPARSEBUNDLE", "-size", "256g", "-fs", "APFS",
              "-volname", "Goalbook", "-encryption", "AES-256", path)
    # Never recursively clean up a directory that may still be mounted.
    point = Path(tempfile.mkdtemp(prefix="goalbook-"))
    try:
        image(password, "attach", path, "-mountpoint", point, "-nobrowse")
        try:
            yield point
        finally:
            subprocess.run(["/usr/bin/hdiutil", "detach", point], check=True)
    finally:
        if point.exists() and not point.is_mount():
            point.rmdir()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--seal", type=Path, help="Protect a .goalbook export in a separate encrypted DMG")
    args = parser.parse_args()
    if sys.platform != "darwin" or not sys.stdin.isatty():
        raise SystemExit("Run this command in a macOS terminal.")
    creating = args.seal is not None or not DEFAULT.exists()
    if creating:
        print("Choose a separate passphrase. Losing it means losing access, even with your PIN.")
        if args.seal is None:
            print("This creates a separate library. Import a backup to bring over an existing plan.")
    password = getpass.getpass("New passphrase: " if creating else "Vault passphrase: ")
    if creating and (len(password) < 12 or password != getpass.getpass("Confirm passphrase: ")):
        raise ValueError("Enter matching passphrases of at least 12 characters")
    if args.seal is not None:
        print("Encrypted copy:", seal(args.seal.resolve(), password))
        print("The original export is still unencrypted.")
        return
    with mounted(DEFAULT, password) as volume:
        # Keep the browser origin separate from the default library's drafts.
        print("Open http://127.0.0.1:18728 and press Ctrl+C here when finished.")
        try:
            subprocess.run([sys.executable, ROOT / "app/server.py", "--port", "18728",
                            "--data", volume / "data"], check=True)
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    try:
        main()
    except (ValueError, OSError, subprocess.CalledProcessError) as error:
        raise SystemExit("Vault operation failed. Check the passphrase, space and mounted disks. " + str(error))
