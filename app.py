#!/usr/bin/env python3
"""FluidSim 2D: a browser GUI (static/index.html) for sketching geometry, picking boundary
conditions and running the fem2d solver.

    python3 app.py            # then open http://localhost:8765
    python3 app.py --port 9000 --host 0.0.0.0

Only the Python standard library is used for the web server; the numerics use
numpy/scipy/matplotlib and the `triangle` mesher (pip install triangle).
"""
import argparse
import io
import json
import os
import threading
import traceback
import uuid
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
from urllib.parse import urlparse, parse_qs

import numpy as np
import matplotlib
matplotlib.use("Agg")

from fem2d import presets
from fem2d.case import run, Cancelled
from fem2d.compat import from_gui
from fem2d.geometry import mesh_sketch, SketchError

STATIC = os.path.join(os.path.dirname(os.path.abspath(__file__)), "static")
JOBS = {}
JOBS_LOCK = threading.Lock()
MAX_JOBS = 8
FIELDS = ("speed", "u", "v", "p", "T", "vorticity")


def _round(a, sig=6):
    a = np.asarray(a, float)
    return [float(f"{x:.{sig}g}") for x in a.ravel()]


def mesh_payload(m):
    return dict(nodes=_round(m.xy, 9), tris=m.conn.ravel().tolist(),
                bedges=m.bedges.ravel().tolist(), bmarks=m.bmarks.tolist(),
                nn=int(m.nn), ne=int(m.ne), quality=m.quality(),
                cells={k: int(len(getattr(m, k))) for k in ("middle_cells", "wall_cells", "corner_cells")})


# --------------------------------------------------------------------------- jobs
class Job:
    def __init__(self, req):
        self.id = uuid.uuid4().hex[:10]
        self.req = req
        self.status, self.progress, self.log = "running", 0.0, []
        self.case = self.frames = self.report = self.error = None
        self.cancel = False
        self.cache = {}
        self.thread = threading.Thread(target=self._run, daemon=True)

    def _run(self):
        try:
            r = self.req
            if "gui" in r:                        # FluidSim-2D GUI document
                sketch, h, physics, self.flags = from_gui(r["gui"])
            else:
                sketch, h, physics = r["sketch"], r["h"], r.get("physics", {})
                self.flags = dict(flow=physics.get("solve_flow", True), heat=True)
            self.case, self.frames, self.report = run(
                sketch, h, physics, r.get("analysis", {"type": "steady"}),
                log=self.log.append, progress=lambda f: setattr(self, "progress", f),
                cancel=lambda: self.cancel)
            self.status, self.progress = "done", 1.0
        except Cancelled:
            self.error = dict(message="cancelled")
            self.status = "error"
        except SketchError as e:
            self.error = dict(message=str(e), entities=e.entities, points=e.points)
            self.status = "error"
        except Exception as e:            # report numerical failures to the GUI
            self.error = dict(message=str(e), trace=traceback.format_exc(limit=3))
            self.log.append(str(e))
            self.status = "error"

    def summary(self):
        out = dict(id=self.id, status=self.status, progress=self.progress, log=self.log[-200:],
                   error=self.error)
        if self.status == "done":
            out.update(report=self.report, nframes=len(self.frames), flags=self.flags,
                       times=[t for t, _ in self.frames], mesh=mesh_payload(self.case.mesh))
        return out

    def frame(self, k, streamlines=True, density=1.2):
        key = (k, streamlines, density)
        if key in self.cache:
            return self.cache[key]
        t, U = self.frames[k]
        case = self.case
        f = case.nodal_fields(U)
        data = dict(t=t, fields={n: _round(f[n], 8) for n in FIELDS},
                    ranges={n: [float(np.min(f[n])), float(np.max(f[n]))] for n in FIELDS})
        if case.problem.solve_flow:
            data.update(flow_vectors(case, f, density, streamlines))
        if len(self.cache) > 64:
            self.cache.clear()
        self.cache[key] = data
        return data


def flow_vectors(case, f, density, streamlines):
    """Arrow samples and streamline polylines from a resampled velocity field."""
    import matplotlib.pyplot as plt
    from matplotlib.tri import Triangulation, LinearTriInterpolator
    m = case.mesh
    tri = Triangulation(m.xy[:, 0], m.xy[:, 1], m.conn)
    (x0, y0), (x1, y1) = m.xy.min(0), m.xy.max(0)
    span = max(x1 - x0, y1 - y0)
    n = 220
    nx, ny = max(8, int(n * (x1 - x0) / span)), max(8, int(n * (y1 - y0) / span))
    X, Y = np.meshgrid(np.linspace(x0, x1, nx), np.linspace(y0, y1, ny))
    ui = LinearTriInterpolator(tri, f["u"])(X, Y)
    vi = LinearTriInterpolator(tri, f["v"])(X, Y)
    out = {}
    # arrows on a coarse sub-grid
    step = max(1, n // 28)
    ax_, ay_ = X[::step, ::step], Y[::step, ::step]
    au, av = ui[::step, ::step], vi[::step, ::step]
    ok = ~np.ma.getmaskarray(au)
    out["arrows"] = dict(x=_round(ax_[ok], 5), y=_round(ay_[ok], 5), u=_round(au[ok], 4), v=_round(av[ok], 4))
    if streamlines and np.ma.count(ui) > 10:
        fig, ax = plt.subplots()
        try:
            sp = ax.streamplot(X, Y, ui.filled(np.nan), vi.filled(np.nan), density=density,
                               broken_streamlines=True, arrowsize=0)
            segs = sp.lines.get_segments()
            # join consecutive 2-point segments into polylines
            lines, cur = [], None
            for s in segs:
                if len(s) > 2:                      # newer matplotlib: one segment per streamline
                    lines.append(_round(np.asarray(s), 5))
                    continue
                if cur is not None and np.allclose(cur[-1], s[0]):
                    cur.append(s[1])
                else:
                    if cur is not None and len(cur) > 2:
                        lines.append(_round(np.array(cur), 5))
                    cur = [s[0], s[1]]
            if cur is not None and len(cur) > 2:
                lines.append(_round(np.array(cur), 5))
            out["streamlines"] = lines
        except Exception:
            out["streamlines"] = []
        finally:
            plt.close(fig)
    return out


def vtk_text(job, k):
    t, U = job.frames[k]
    m, f = job.case.mesh, job.case.nodal_fields(U)
    s = io.StringIO()
    s.write("# vtk DataFile Version 3.0\nfem2d result\nASCII\nDATASET UNSTRUCTURED_GRID\n")
    s.write(f"POINTS {m.nn} double\n")
    for x, y in m.xy:
        s.write(f"{x:.9g} {y:.9g} 0\n")
    s.write(f"CELLS {m.ne} {4 * m.ne}\n")
    for a, b, c in m.conn:
        s.write(f"3 {a} {b} {c}\n")
    s.write(f"CELL_TYPES {m.ne}\n" + "5\n" * m.ne)
    s.write(f"POINT_DATA {m.nn}\nVECTORS velocity double\n")
    for a, b in zip(f["u"], f["v"]):
        s.write(f"{a:.7g} {b:.7g} 0\n")
    for name in ("p", "T", "speed", "vorticity"):
        s.write(f"SCALARS {name} double 1\nLOOKUP_TABLE default\n")
        s.write("\n".join(f"{x:.7g}" for x in f[name]) + "\n")
    return s.getvalue()


# ------------------------------------------------------------------------- server
class Handler(BaseHTTPRequestHandler):
    server_version = "FluidSim2D/1.0"

    def log_message(self, fmt, *args):     # quiet
        pass

    def _send(self, code, body, ctype="application/json", extra=None):
        if not isinstance(body, (bytes, bytearray)):
            body = json.dumps(body).encode() if ctype == "application/json" else body.encode()
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        for k, v in (extra or {}).items():
            self.send_header(k, v)
        self.end_headers()
        self.wfile.write(body)

    def _json(self):
        n = int(self.headers.get("Content-Length", 0))
        return json.loads(self.rfile.read(n) or b"{}")

    def do_GET(self):
        u = urlparse(self.path)
        q = {k: v[0] for k, v in parse_qs(u.query).items()}
        path = u.path
        if path in ("/", "/index.html"):
            path = "/static/index.html"
        if not path.startswith("/api/"):                  # GUI files (index uses relative js/, css/ paths)
            rel = path[len("/static/"):] if path.startswith("/static/") else path.lstrip("/")
            fn = os.path.normpath(os.path.join(STATIC, rel))
            if not fn.startswith(STATIC) or not os.path.isfile(fn):
                return self._send(404, {"error": "not found"})
            ctype = {".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
                     ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png",
                     ".json": "application/json", ".woff2": "font/woff2", ".woff": "font/woff", ".ttf": "font/ttf"
                     }.get(os.path.splitext(fn)[1], "application/octet-stream")
            with open(fn, "rb") as fh:
                return self._send(200, fh.read(), ctype)
        if path == "/api/presets":
            return self._send(200, {k: presets.get(k) for k in presets.PRESETS})
        job = JOBS.get(q.get("job", ""))
        if path.startswith("/api/") and path != "/api/presets" and job is None:
            return self._send(404, {"error": "unknown job"})
        if path == "/api/job":
            return self._send(200, job.summary())
        if path == "/api/frame":
            if job.status != "done":
                return self._send(409, {"error": "job not finished"})
            k = min(int(q.get("k", -1)) % len(job.frames), len(job.frames) - 1)
            return self._send(200, job.frame(k, q.get("stream", "1") == "1", float(q.get("density", 1.2))))
        if path == "/api/vtk":
            k = int(q.get("k", -1)) % len(job.frames)
            return self._send(200, vtk_text(job, k), "application/octet-stream",
                              {"Content-Disposition": f'attachment; filename="fem2d_{job.id}_{k}.vtk"'})
        return self._send(404, {"error": "not found"})

    def do_POST(self):
        path = urlparse(self.path).path
        try:
            req = self._json()
        except json.JSONDecodeError:
            return self._send(400, {"error": "invalid JSON"})
        if path == "/api/mesh":
            try:
                if "gui" in req:
                    sk, h, _, _ = from_gui(req["gui"])
                    m = mesh_sketch(sk, h)
                else:
                    m = mesh_sketch(req["sketch"], req["h"])
                return self._send(200, mesh_payload(m))
            except SketchError as e:
                return self._send(422, dict(message=str(e), entities=e.entities, points=e.points))
            except Exception as e:
                return self._send(500, dict(message=f"Meshing failed: {e}"))
        if path == "/api/solve":
            job = Job(req)
            with JOBS_LOCK:
                if len(JOBS) >= MAX_JOBS:            # drop the oldest finished jobs
                    for k in [k for k, j in JOBS.items() if j.status != "running"][: len(JOBS) - MAX_JOBS + 1]:
                        JOBS.pop(k)
                JOBS[job.id] = job
            job.thread.start()
            return self._send(200, {"job": job.id})
        if path == "/api/cancel":
            job = JOBS.get(req.get("job"))
            if job:
                job.cancel = True
            return self._send(200, {"ok": True})
        return self._send(404, {"error": "not found"})


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--host", default="127.0.0.1")
    ap.add_argument("--port", type=int, default=8765)
    a = ap.parse_args()
    srv = ThreadingHTTPServer((a.host, a.port), Handler)
    print(f"FluidSim 2D running at http://{a.host}:{a.port}  (Ctrl+C to stop)")
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
