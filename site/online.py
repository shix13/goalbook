"""Build the browser edition from the same planner as the desktop release."""
import hashlib
import json
import os
from pathlib import Path
import shutil

app = Path("app")
out = Path("_site/app")
out.mkdir(parents=True, exist_ok=True)
for folder in ["pets", "fonts"]:
    shutil.copytree(app / folder, out / folder, dirs_exist_ok=True)
for name in ["icon.png", "example.json", "play.js"]:
    shutil.copy(app / name, out)
html = (app / "index.html").read_text()
for path in [*app.glob("*.css"), *app.glob("*.js")]:
    if path.name in {"pin.js", "phone-access.js", "sync.js"}:
        html = html.replace(f'<script defer src="/{path.name}"></script>', '')
    elif f'"/{path.name}"' in html:
        text = path.read_text().replace("url(/fonts/", "url(fonts/")
        (out / path.name).write_text(text)
html = html.replace('<script defer src="/vendor/qrcode.js"></script>', '')
html = html.replace('<script defer src="/app.js"></script>', '<script type="module" src="online.js"></script>')
html = html.replace('src="/', 'src="').replace('href="/', 'href="').replace('<html lang="en">','<html lang="en" class="pin-locked">')
html = html[:html.index('<div class="gate"')] + (Path("site") / "login.html").read_text() + html[html.index('<a class="skip"'):]
# Bust stale Pages caches from the lazy playroom up to the page that loads it.
def version(name):
    return name + "?v=" + hashlib.sha256((out / name).read_bytes()).hexdigest()[:12]


shutil.copy("site/backup.js", out)
entry = out / "app.js"
entry.write_text(entry.read_text().replace('"./play.js"', f'"./{version("play.js")}"'))
online = Path("site/online.js").read_text().replace('"app.js"', f'"{version("app.js")}"')
shutil.copy("site/firebase.js", out)
shutil.copy("site/drive.js", out)
(out/"library.js").write_text(Path("site/library.js").read_text().replace("./drive.js","./"+version("drive.js")))
for name, source in [("online.js", online), ("connect.js", Path("site/connect.js").read_text())]:
    for dependency in ("backup.js", "firebase.js", "library.js", "drive.js"):
        source = source.replace("./" + dependency, "./" + version(dependency))
    (out / name).write_text(source)
(out / "connect.html").write_text(Path("site/connect.html").read_text().replace('src="connect.js"', f'src="{version("connect.js")}"'))
for name in ("online.js", "memories.js", "letters.js", "videos.js", "core.js", "views.js", "extras.css", "pet.js", "pet.css", "store.js", "style.css"):
    html = html.replace(f'"{name}"', f'"{version(name)}"')
(out / "index.html").write_text(html)
config = json.loads(os.environ.get("GOALBOOK_FIREBASE") or "null")
if config is not None:
    config = {k: config[k] for k in ("apiKey", "authDomain", "projectId", "databaseURL", "appId")}
(out / "config.js").write_text("export default " + json.dumps(config) + ";\n")
