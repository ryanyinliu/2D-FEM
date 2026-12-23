#!/usr/bin/env python3
"""Copy the shared FluidSim 2D GUI from the Android repo (www/) into static/.

The GUI files are identical in all three versions (Google Play app, unlocked APK, this web
version). Only the numerics differ: the phone runs the in-browser P2-P1 solver, this server
version also loads static/remote.js, which adds the fem2d Python server as a second engine
(transient runs); the in-browser engine (identical to the phone) is the default.

    python3 tools/sync_gui.py ../fluidsim2d-android
"""
import os
import re
import shutil
import sys

src = os.path.join(sys.argv[1] if len(sys.argv) > 1 else "../fluidsim2d-android", "www")
dst = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "static")
os.makedirs(os.path.join(dst, "js"), exist_ok=True)
os.makedirs(os.path.join(dst, "css"), exist_ok=True)
# every script the app's index.html loads (so new modules are never missed)
for f in re.findall(r'<script src="js/([^"]+)"', open(os.path.join(src, "index.html")).read()):
    shutil.copy(os.path.join(src, "js", f), os.path.join(dst, "js", f))
# Web Worker scripts and data loaded on demand (started or fetched from JS, not listed in index.html)
for f in sorted(os.listdir(os.path.join(src, "js"))):
    if f.endswith("worker.js") or f.endswith("data.js"): shutil.copy(os.path.join(src, "js", f), os.path.join(dst, "js", f))
shutil.copy(os.path.join(src, "css", "app.css"), os.path.join(dst, "css", "app.css"))
# KaTeX (offline maths) and the pre-solved FEM checks used by fun mode
for d in ("vendor", "presolved"):
    shutil.rmtree(os.path.join(dst, d), ignore_errors=True)
    shutil.copytree(os.path.join(src, d), os.path.join(dst, d))
shutil.copy(os.path.join(src, "icon-192.png"), os.path.join(dst, "icon-192.png"))
html = open(os.path.join(src, "index.html")).read()
# both engines: in-browser numerics (as on the phone) plus the fem2d server engine (remote.js)
html = html.replace('<script src="js/fem.js"></script>', '<script src="js/fem.js"></script>\n<script src="remote.js"></script>')
open(os.path.join(dst, "index.html"), "w").write(html)
print("GUI synced from", src)
