"""Run from a clean checkout on macOS or Windows."""
from pathlib import Path
import plistlib
import subprocess
import sys
import sysconfig
import shutil
import tkinter
from urllib.request import urlopen

from PIL import Image
import PyInstaller.__main__

mac = sys.platform == "darwin"
icon = Path("build/icon.icns" if mac else "build/icon.ico")
icon.parent.mkdir(exist_ok=True)
Image.open("app/icon.png").save(icon)
args = ["--name", "Goalbook", "--windowed", "--onedir", "--paths", "app",
        "--icon", str(icon), "--noconfirm", "--exclude-module", "PIL",
        "--add-data", "LICENSE:.", "--add-data", "build/licenses:licenses"]
for name in subprocess.check_output(["git", "ls-files", "app"], text=True).splitlines():
    path = Path(name)
    if path.suffix not in (".py", ".sh"):
        args += ["--add-data", f"{path.as_posix()}:{path.parent.relative_to('app').as_posix()}"]
if mac:
    args += ["--osx-bundle-identifier", "io.github.shix13.goalbook"]
    if "--universal" in sys.argv:
        args += ["--target-arch", "universal2"]
licenses = Path("build/licenses")
licenses.mkdir(exist_ok=True)
stdlib = Path(sysconfig.get_path("stdlib"))
source = next(p for p in (stdlib / "LICENSE.txt", Path(sys.base_prefix) / "LICENSE.txt") if p.is_file())
shutil.copyfile(source, licenses / "Python.txt")
for project, version in (("tcl", tkinter.TclVersion), ("tk", tkinter.TkVersion)):
    # Some Python distributions omit the Tcl/Tk license files.
    branch = "core-" + str(version).replace(".", "-") + "-branch"
    url = f"https://raw.githubusercontent.com/tcltk/{project}/{branch}/license.terms"
    with urlopen(url, timeout=30) as response:
        (licenses / (project + ".txt")).write_bytes(response.read())
PyInstaller.__main__.run(args + ["packaging-desktop/desktop.py"])
if mac:
    app = Path("dist/Goalbook.app")
    info = app / "Contents/Info.plist"
    meta = plistlib.loads(info.read_bytes())
    meta.update(CFBundleShortVersionString="2.13", CFBundleVersion="2.13",
                NSLocalNetworkUsageDescription="Optional phone access uses your local network.")
    info.write_bytes(plistlib.dumps(meta))
    subprocess.run(["codesign", "--force", "--sign", "-", str(app)], check=True)
