#!/usr/bin/env python3
"""Copy the shared FluidSim 2D GUI from the Android repo (www/) into static/.

The GUI files are identical in all three versions (Google Play app, unlocked APK, this web
version). Only the numerics differ: the phone runs the in-browser P2-P1 solver, this server
version replaces mesher.js/sparse.js/fem.js with static/remote.js (fem2d Python backend).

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
for f in ("geometry.js", "examples.js", "render.js", "app.js"):
    shutil.copy(os.path.join(src, "js", f), os.path.join(dst, "js", f))
shutil.copy(os.path.join(src, "css", "app.css"), os.path.join(dst, "css", "app.css"))
shutil.copy(os.path.join(src, "icon-192.png"), os.path.join(dst, "icon-192.png"))
html = open(os.path.join(src, "index.html")).read()
# in-browser numerics -> server-backed numerics
html = re.sub(r'<script src="js/(delaunator\.min|mesher|sparse|fem)\.js"></script>\n', "", html)
html = html.replace('<script src="js/geometry.js"></script>', '<script src="js/geometry.js"></script>\n<script src="remote.js"></script>')
open(os.path.join(dst, "index.html"), "w").write(html)
print("GUI synced from", src)
