"""Build the browser edition from the same planner as the desktop release."""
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
    if path.name in {"pin.js", "phone-access.js", "videos.js"}:
        html = html.replace(f'<script defer src="/{path.name}"></script>', '')
    elif f'"/{path.name}"' in html:
        text = path.read_text().replace("url(/fonts/", "url(fonts/").replace('src="/pets/', 'src="pets/')
        (out / path.name).write_text(text)
html = html.replace('<script defer src="/vendor/qrcode.js"></script>', '')
html = html.replace('<script defer src="/app.js"></script>', '<script type="module" src="online.js"></script>')
html = html.replace('src="/', 'src="').replace('href="/', 'href="').replace('<html lang="en">','<html lang="en" class="pin-locked">')
html = html[:html.index('<div class="gate"')] + (Path("site") / "login.html").read_text() + html[html.index('<a class="skip"'):]
(out / "index.html").write_text(html)
shutil.copy("site/online.js", out)
config = json.loads(os.environ.get("GOALBOOK_FIREBASE") or "null")
if config is not None:
    config = {k: config[k] for k in ("apiKey", "authDomain", "projectId", "databaseURL", "appId")}
(out / "config.js").write_text("export default " + json.dumps(config) + ";\n")
