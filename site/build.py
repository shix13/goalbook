"""Assemble the public files only. Release assets stay off the source branch."""
import hashlib
from html import escape
import json
from pathlib import Path
import shutil
import subprocess
import sys

subprocess.run([sys.executable, "site/online.py"], check=True)
out = Path('_site')
out.mkdir(exist_ok=True)
for name in ['site/index.html','site/site.js','site/style.css','site/cover.jpg','app/icon.png',
             'docs/voyage.png','docs/week.png','docs/goals.png','app/fonts/body.woff2',
             'app/fonts/display.woff2','app/fonts/LICENSE.txt']:
    shutil.copy(name, out)
subprocess.run(['node','-e',"""
require('./app/core.js');require('./app/art.js');
for (const [name,n] of [['home',0],['light',7]])
  require('fs').writeFileSync('_site/'+name+'.svg',Art.thumb(n,85).replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" '));
"""], check=True)
def github(*args):
    return json.loads(subprocess.check_output(['gh',*args]))

release = github('release','view','--json','assets,tagName')
html = (out / 'index.html').read_text()
for os, suffix in [('mac','-Mac-Universal.dmg'),('windows','-Windows-x64-Setup.exe'),('linux','-Linux.deb')]:
    target = next((a for a in release['assets'] if a['name'].endswith(suffix) and a['state']=='uploaded'), None)
    anchor = f'data-os="{os}" href="'
    if target:
        html = html.replace(anchor+'https://github.com/shix13/goalbook/releases/latest',anchor+escape(target['url']))
    else:
        html = html.replace(anchor, f'data-os="{os}" title="Check GitHub for available builds" href="')
html = html.replace('Release notes and checksums',escape(release['tagName'])+' · Release notes and checksums')
(out / 'index.html').write_text(html)
for name, digest in [('Goalbook-Ad.mp4','1b76cb54814ca2322ef4fc7804179429aac83ad3e0ceabc531b18f595f1db94f'),
                     ('Goalbook-Ad.en.srt','fbf2d941b8b6a01d2f7f6959bced7e9b6e216303b02f67dfd30ad2192957bd65')]:
    data = subprocess.check_output(['gh','release','download','v2.13','-p',name,'-O','-'])
    if hashlib.sha256(data).hexdigest() != digest:
        sys.exit('Unexpected video or caption file')
    if name.endswith('.mp4'):
        (out / 'tour.mp4').write_bytes(data)
    else:
        lines = data.decode('utf-8-sig').splitlines()
        (out / 'tour.vtt').write_text('WEBVTT\n\n'+'\n'.join(line.replace(',','.') if ' --> ' in line else line for line in lines)+'\n')
