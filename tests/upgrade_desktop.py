"""Run only on fresh GitHub runners. Exercise a GUI upgrade against the real signed feed."""
import ctypes
import json
import os
from pathlib import Path
import subprocess
import sys
import time
import urllib.request

if os.environ.get("GITHUB_ACTIONS") != "true" or os.environ.get("RUNNER_ENVIRONMENT") != "github-hosted":
    raise SystemExit("Requires a disposable GitHub-hosted runner")

sys.path.insert(0, "packaging-desktop")
import updates

windows = sys.platform == "win32"
folder = Path.home() / "Library/Application Support/Goal Tracker 2027"
assert not folder.exists(), "Test requires an empty profile"
folder.mkdir(parents=True)
pref = folder / "automatic-updates"
pref.touch()
old = "0.0.1"
new, filename, digest = updates.verify_manifest(updates.fetch("latest/download/goalbook-update.txt", 8192), old)
print(f"Signed target {new} on {sys.platform}")
command = ([str(Path(os.environ["LOCALAPPDATA"]) / "Programs/Goalbook/Goalbook.exe")] if windows
           else [sys.executable, "-B", "/usr/share/goalbook/bin/desktop.py"])


def wait_for(description, condition, timeout=90):
    end = time.monotonic() + timeout
    while time.monotonic() < end:
        if condition():
            print("PASS", description)
            return
        time.sleep(.5)
    raise TimeoutError(description)


def api(path, body=None, key=None):
    headers = {"Content-Type": "application/json", "X-Goal-Tracker": "1"}
    if key:
        headers["X-Goal-Key"] = key
    req = urllib.request.Request("http://127.0.0.1:18727/api/" + path,
                                 json.dumps(body).encode() if body is not None else None, headers)
    with urllib.request.urlopen(req, timeout=5) as response:
        return json.load(response)


def start(version):
    print("Starting", command, "for", version)
    proc = subprocess.Popen(command, env=dict(os.environ, PYTHONFAULTHANDLER="1", BROWSER="/bin/true"))
    def ready():
        assert proc.poll() is None, f"App exited with status {proc.returncode} before becoming ready"
        try:
            actual = api("health")["version"]
        except OSError:
            return False
        assert actual == version, actual
        return True
    wait_for("running version " + version, ready, 30)
    return proc


def close(proc, version):
    title = "Goalbook " + version
    if windows:
        user = ctypes.windll.user32
        user.FindWindowW.restype = ctypes.c_void_p
        handle = user.FindWindowW(None, title)
        assert handle and user.PostMessageW(ctypes.c_void_p(handle), 0x0010, 0, 0)  # WM_CLOSE
    else:
        from Xlib import X, display, protocol
        screen = display.Display()
        def launcher():
            return next((w for w in screen.screen().root.query_tree().children
                         if w.get_wm_name() == title), None)
        wait_for("launcher window " + title, launcher, 15)
        window = launcher()
        window.send_event(protocol.event.ClientMessage(
            window=window, client_type=screen.intern_atom("WM_PROTOCOLS"),
            data=(32, [screen.intern_atom("WM_DELETE_WINDOW"), X.CurrentTime, 0, 0, 0])))
        screen.sync()
        screen.close()
    assert proc.wait(timeout=60) == 0


def installed():
    if windows:
        import winreg
        subkey = r"Software\Microsoft\Windows\CurrentVersion\Uninstall\shix13.Goalbook_is1"
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, subkey) as key:
            return winreg.QueryValueEx(key, "DisplayVersion")[0]
    return subprocess.check_output(["dpkg-query", "-W", "-f=${Version}", "goalbook"], text=True)


assert installed() == old
app = start(old)
pin = {"pin": "482915"}
key = api("pin/setup", dict(pin, minutes=5))["key"]
plan = api("state", key=key)
plan["state"]["notes"]["01"] = "Keep this journal entry"
plan["state"]["goals"][0]["done"] = True
api("state", plan, key)
target = folder / "updates" / filename
wait_for("launcher downloaded verified installer", lambda: target.exists() and updates.checksum(target) == digest)
time.sleep(1)  # let the Tk result poll display the pending update
assert installed() == old
close(app, old)
wait_for("native installer upgraded on quit", lambda: installed() == new)
assert pref.is_file()
app = start(new)
key = api("pin/unlock", pin)["key"]
assert api("state", key=key)["state"] == plan["state"]
print("PASS: PIN, plan, journal and opt-in survived")
close(app, new)
assert installed() == new
