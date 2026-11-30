"""Sketch geometry -> closed boundary loops -> unstructured P1 triangle mesh.

A *sketch* is a JSON-like dict ``{"entities": [...]}`` with entities

    {"id": 3, "type": "line",   "p1": [x, y], "p2": [x, y]}
    {"id": 4, "type": "arc",    "c": [x, y], "r": r, "a0": rad, "a1": rad}   # CCW a0 -> a1
    {"id": 5, "type": "circle", "c": [x, y], "r": r}

(``construction: true`` entities are ignored).  The entities must form closed,
non-crossing loops.  The fluid/solid region is everything inside an odd number of
loops (even-odd rule), so a loop drawn inside another loop is a hole.

Every boundary edge of the generated mesh remembers the sketch entity it came from, so
boundary conditions can be attached per sketch entity (``TriMesh.walls[entity_id]``).
"""
import numpy as np


class SketchError(ValueError):
    def __init__(self, msg, entities=(), points=()):
        super().__init__(msg)
        self.entities = list(entities)
        self.points = [list(map(float, p)) for p in points]


# ----------------------------------------------------------------------------- entities
def _arc_sweep(e):
    sw = (e["a1"] - e["a0"]) % (2 * np.pi)
    return 2 * np.pi if sw < 1e-12 else sw


def entity_length(e):
    t = e["type"]
    if t == "line":
        return float(np.hypot(*(np.subtract(e["p2"], e["p1"]))))
    if t == "arc":
        return e["r"] * _arc_sweep(e)
    return 2 * np.pi * e["r"]


def endpoints(e):
    if e["type"] == "line":
        return np.asarray(e["p1"], float), np.asarray(e["p2"], float)
    if e["type"] == "arc":
        c, r = np.asarray(e["c"], float), e["r"]
        return (c + r * np.array([np.cos(e["a0"]), np.sin(e["a0"])]),
                c + r * np.array([np.cos(e["a1"]), np.sin(e["a1"])]))
    return None


def sample(e, h, reverse=False):
    """Points along an entity (including both ends) with spacing <= h and <= 10 deg of arc.
    An entity may carry its own local mesh size ``e["h"]`` (mesh control)."""
    if e.get("h"):
        h = min(h, float(e["h"]))
    t = e["type"]
    if t == "line":
        p1, p2 = endpoints(e)
        n = max(1, int(np.ceil(entity_length(e) / h)))
        s = np.linspace(0, 1, n + 1)[:, None]
        pts = p1 + s * (p2 - p1)
    else:
        c, r = np.asarray(e["c"], float), float(e["r"])
        a0, sw = (e["a0"], _arc_sweep(e)) if t == "arc" else (0.0, 2 * np.pi)
        n = max(int(np.ceil(r * sw / h)), int(np.ceil(sw / np.radians(10))), 3 if t == "arc" else 12)
        a = a0 + np.linspace(0, sw, n + 1)
        pts = c + r * np.column_stack([np.cos(a), np.sin(a)])
        if t == "circle":
            pts[-1] = pts[0]
    return pts[::-1] if reverse else pts


def entity_point(e, t):
    """Point at parameter t in [0, 1] along an entity (line p1->p2, arc CCW a0->a1, circle)."""
    t = np.asarray(t, float)
    if e["type"] == "line":
        p1, p2 = endpoints(e)
        return p1 + t[..., None] * (p2 - p1)
    c, r = np.asarray(e["c"], float), float(e["r"])
    a0, sw = (e["a0"], _arc_sweep(e)) if e["type"] == "arc" else (0.0, 2 * np.pi)
    a = a0 + t * sw
    return c + r * np.stack([np.cos(a), np.sin(a)], -1)


class SizeField:
    """Target element size h(x) -- same formula as the app's JS mesher (FS.sizeField):
    min(global h, zone h + growth*distance, h0 + g*r (r < R) at singularity points and at
    automatically detected re-entrant corners)."""

    def __init__(self, sketch, h, polys):
        mc = {"growth": 0.3, "zones": [], "points": [], "autoCorners": True, "cornerRatio": 0.25, "cornerGrowth": 0.25}
        mc.update(sketch.get("mesh") or {})
        self.h = float(h)
        self.G = min(2.0, max(0.05, float(mc.get("growth") or 0.3)))
        self.zones = [z for z in mc.get("zones") or [] if float(z.get("h", 0)) > 0]
        pts = [dict(p=np.asarray(p["p"], float), h0=float(p["h0"]), g=float(self.G if p.get("g") is None else p["g"]),
                    R=float(p["R"]) if p.get("R") else np.inf) for p in mc.get("points") or [] if float(p.get("h0", 0)) > 0]
        self.corners = singular_corners(sketch, polys) if mc.get("autoCorners", True) else []
        ratio = min(1.0, max(0.02, float(mc.get("cornerRatio") or 0.25)))
        pts += [dict(p=np.asarray(c, float), h0=self.h * ratio, g=float(mc.get("cornerGrowth") or 0.25), R=np.inf) for c in self.corners]
        self.points = pts

    def __call__(self, xy):
        xy = np.atleast_2d(xy)
        h = np.full(len(xy), self.h)
        for z in self.zones:
            if z.get("type") == "circle":
                d = np.maximum(0, np.hypot(xy[:, 0] - z["c"][0], xy[:, 1] - z["c"][1]) - float(z["r"]))
            else:
                x0, x1 = sorted([z["a"][0], z["b"][0]]); y0, y1 = sorted([z["a"][1], z["b"][1]])
                d = np.hypot(np.maximum.reduce([x0 - xy[:, 0], np.zeros(len(xy)), xy[:, 0] - x1]),
                             np.maximum.reduce([y0 - xy[:, 1], np.zeros(len(xy)), xy[:, 1] - y1]))
            h = np.minimum(h, float(z["h"]) + self.G * d)
        for p in self.points:
            r = np.hypot(xy[:, 0] - p["p"][0], xy[:, 1] - p["p"][1])
            h = np.where(r <= p["R"], np.minimum(h, p["h0"] + p["g"] * r), h)
        return np.maximum(h, 1e-9)


def singular_corners(sketch, polys):
    """Re-entrant corners (interior angle > ~198 deg) of the even-odd fluid region."""
    ents = [e for e in sketch.get("entities", []) if not e.get("construction") and e["type"] != "circle"]
    verts = []
    for e in ents:
        for p in endpoints(e):
            if not any(np.hypot(*(p - v)) < 1e-9 for v in verts):
                verts.append(p)
    allp = np.vstack(polys)
    scale = float(np.hypot(*np.ptp(allp, 0)))
    out = []
    a = (np.arange(144) + 0.5) * 2 * np.pi / 144
    for v in verts:
        r = min([0.05 * entity_length(e) for e in ents if any(np.hypot(*(q - v)) < 1e-6 * scale for q in endpoints(e))] + [5e-3 * scale])
        ring = v + r * np.column_stack([np.cos(a), np.sin(a)])
        if inside(polys, ring).mean() > 0.55:
            out.append([float(v[0]), float(v[1])])
    return out


def sample_graded(e, h, field, reverse=False, K=96):
    """Boundary points with spacing following the size field: equal steps of int ds / h(s)."""
    he = min(h, float(e["h"])) if e.get("h") else h
    n_min = len(sample(e, he)) - 1                      # uniform count (also enforces <= 10 deg of arc)
    if field is None:
        return sample(e, he, reverse)
    t = np.linspace(0, 1, K + 1)
    w = 1.0 / np.minimum(he, field(entity_point(e, t)))
    cum = np.concatenate([[0], np.cumsum(0.5 * (w[1:] + w[:-1]) * entity_length(e) / K)])
    n = max(n_min, int(np.ceil(cum[-1] - 1e-9)))
    ts = np.interp(np.linspace(0, cum[-1], n + 1), cum, t)
    pts = entity_point(e, ts)
    if e["type"] == "circle":
        pts[-1] = pts[0]
    return pts[::-1] if reverse else pts


def point_on_entity(e, xy):
    """Unit tangent (in the entity's own direction) and outward-from-centre normal helpers."""
    xy = np.atleast_2d(xy)
    if e["type"] == "line":
        p1, p2 = endpoints(e)
        t = (p2 - p1) / np.linalg.norm(p2 - p1)
        return np.repeat(t[None], len(xy), 0)
    c = np.asarray(e["c"], float)
    d = xy - c
    d /= np.linalg.norm(d, axis=1, keepdims=True)
    return np.column_stack([-d[:, 1], d[:, 0]])        # CCW tangent


# ------------------------------------------------------------------------------ loops
def build_loops(sketch, tol=None):
    """Chain entities into closed loops.  Returns list of loops; each loop is a list of
    (entity, reversed) pairs.  Raises SketchError for open or branching contours."""
    ents = [e for e in sketch.get("entities", []) if not e.get("construction")]
    if not ents:
        raise SketchError("The sketch is empty: draw a closed boundary first.")
    for e in ents:
        if e["type"] in ("arc", "circle") and not e.get("r", 0) > 0:
            raise SketchError("Arc/circle with zero radius.", [e["id"]])
        if e["type"] == "line" and entity_length(e) == 0:
            raise SketchError("Zero-length line.", [e["id"]])
    ext = max(max(abs(v) for e in ents for p in (endpoints(e) or (np.asarray(e["c"]),))
                  for v in p), max(entity_length(e) for e in ents))
    tol = tol or 1e-6 * max(ext, 1e-9)

    loops = [[(e, False)] for e in ents if e["type"] == "circle"]
    open_ents = [e for e in ents if e["type"] != "circle"]
    # merge endpoints into vertices
    verts, ends = [], []
    for e in open_ents:
        ids = []
        for p in endpoints(e):
            for k, v in enumerate(verts):
                if np.hypot(*(p - v)) < tol:
                    ids.append(k)
                    break
            else:
                verts.append(p)
                ids.append(len(verts) - 1)
        ends.append(ids)
    deg = np.zeros(len(verts), int)
    for a, b in ends:
        deg[a] += 1
        deg[b] += 1
    bad = np.where(deg != 2)[0]
    if len(bad):
        badents = [open_ents[i]["id"] for i, (a, b) in enumerate(ends) if a in bad or b in bad]
        kind = "open" if np.any(deg[bad] == 1) else "branching"
        raise SketchError(f"The sketch has {len(bad)} {kind} end point(s); every contour must be "
                          "closed and each end point shared by exactly two entities.",
                          badents, [verts[i] for i in bad])
    used = np.zeros(len(open_ents), bool)
    for start in range(len(open_ents)):
        if used[start]:
            continue
        loop, i, rev = [], start, False
        while True:
            used[i] = True
            loop.append((open_ents[i], rev))
            tail = ends[i][0] if rev else ends[i][1]
            nxt = [(j, ends[j][1] == tail) for j in range(len(open_ents))
                   if not used[j] and tail in ends[j]]
            if not nxt:
                break
            i, rev = nxt[0]
        loops.append(loop)
    return loops


def loop_polygon(loop, h):
    pts = [sample(e, h, rev)[:-1] for e, rev in loop]
    return np.vstack(pts)


def _segments_intersect(P, Q):
    """Proper intersections between the edges of polygons P and Q (or self if Q is P)."""
    a, b = P, np.roll(P, -1, 0)
    c, d = Q, np.roll(Q, -1, 0)
    cr = lambda o, p, q: (p[..., 0] - o[..., 0]) * (q[..., 1] - o[..., 1]) - (p[..., 1] - o[..., 1]) * (q[..., 0] - o[..., 0])
    A, B, C, D = a[:, None], b[:, None], c[None], d[None]
    d1, d2 = cr(C, D, A), cr(C, D, B)
    d3, d4 = cr(A, B, C), cr(A, B, D)
    eps = 1e-12 * (np.ptp(np.vstack([P, Q]), 0).max() ** 2)
    hit = (((d1 > eps) & (d2 < -eps)) | ((d1 < -eps) & (d2 > eps))) & \
          (((d3 > eps) & (d4 < -eps)) | ((d3 < -eps) & (d4 > eps)))
    return np.argwhere(hit)


def inside(polys, pts):
    """Even-odd point-in-region test for an array of points."""
    pts = np.atleast_2d(pts)
    count = np.zeros(len(pts), int)
    for P in polys:
        x0, y0 = P[:, 0], P[:, 1]
        x1, y1 = np.roll(x0, -1), np.roll(y0, -1)
        X, Y = pts[:, 0:1], pts[:, 1:2]
        cond = (y0 > Y) != (y1 > Y)
        with np.errstate(divide="ignore", invalid="ignore"):
            xi = x0 + (Y - y0) * (x1 - x0) / (y1 - y0)
        count += np.sum(cond & (X < xi), axis=1)
    return count % 2 == 1


# ------------------------------------------------------------------------------- mesh
class TriMesh:
    """Unstructured linear-triangle mesh with sketch-entity boundary tags.

    Attributes mirror :class:`fem2d.mesh.Mesh`: ``xy, conn, nn, ne, walls`` and the cell
    classification ``middle_cells`` (interior), ``wall_cells`` (on one entity) and
    ``corner_cells`` (sketch vertices shared by two entities)."""

    def __init__(self, xy, tris, bedges, bmarks, entities):
        self.xy = np.asarray(xy, float)
        self.conn = np.asarray(tris, int)
        self.nn, self.ne = len(self.xy), len(self.conn)
        # orient counter-clockwise
        p = self.xy[self.conn]
        det = (p[:, 1, 0] - p[:, 0, 0]) * (p[:, 2, 1] - p[:, 0, 1]) - (p[:, 2, 0] - p[:, 0, 0]) * (p[:, 1, 1] - p[:, 0, 1])
        self.conn[det < 0] = self.conn[det < 0][:, [0, 2, 1]]
        self.area = 0.5 * np.abs(det)
        self.bedges = np.asarray(bedges, int)
        self.bmarks = np.asarray(bmarks, int)
        self.entities = {e["id"]: e for e in entities}
        self.walls = {eid: np.unique(self.bedges[self.bmarks == eid]) for eid in self.entities}
        nb_ent = np.zeros(self.nn, int)
        for nodes in self.walls.values():
            nb_ent[nodes] += 1
        self.corner_cells = np.where(nb_ent >= 2)[0]
        self.wall_cells = np.where(nb_ent == 1)[0]
        self.middle_cells = np.where(nb_ent == 0)[0]
        self.cell_type = np.full(self.nn, "middle_cell", dtype=object)
        self.cell_type[self.wall_cells] = "wall_cell"
        self.cell_type[self.corner_cells] = "corner_cell"
        self._orient_boundary()

    def _orient_boundary(self):
        """Orient every boundary edge so the domain lies on its left; store outward normals."""
        tri_of_edge = {}
        for t, (a, b, c) in enumerate(self.conn):
            for i, j in ((a, b), (b, c), (c, a)):
                tri_of_edge[(i, j)] = t
        be = self.bedges.copy()
        for k, (i, j) in enumerate(be):
            if (i, j) not in tri_of_edge:       # the CCW triangle owns (j, i)
                be[k] = (j, i)
        self.bedges = be
        d = self.xy[be[:, 1]] - self.xy[be[:, 0]]
        self.blen = np.hypot(d[:, 0], d[:, 1])
        self.bnormal = np.column_stack([d[:, 1], -d[:, 0]]) / self.blen[:, None]   # outward

    def geometry(self, ngauss=3):
        return TriGeometry(self)

    def quality(self):
        p = self.xy[self.conn]
        L = np.stack([np.linalg.norm(p[:, (i + 1) % 3] - p[:, i], axis=1) for i in range(3)], 1)
        q = 4 * np.sqrt(3) * self.area / np.sum(L ** 2, 1)   # 1 = equilateral
        return dict(min=float(q.min()), mean=float(q.mean()))


class TriGeometry:
    """P1 triangle quadrature data (3-point interior rule, exact for degree 2)."""

    def __init__(self, mesh):
        L = np.array([[2 / 3, 1 / 6, 1 / 6], [1 / 6, 2 / 3, 1 / 6], [1 / 6, 1 / 6, 2 / 3]])
        self.N = L                                      # (ng=3, nen=3) barycentric = N_a
        p = mesh.xy[mesh.conn]                          # (ne,3,2)
        x, y = p[..., 0], p[..., 1]
        A2 = (x[:, 1] - x[:, 0]) * (y[:, 2] - y[:, 0]) - (x[:, 2] - x[:, 0]) * (y[:, 1] - y[:, 0])
        bx = np.column_stack([y[:, 1] - y[:, 2], y[:, 2] - y[:, 0], y[:, 0] - y[:, 1]]) / A2[:, None]
        by = np.column_stack([x[:, 2] - x[:, 1], x[:, 0] - x[:, 2], x[:, 1] - x[:, 0]]) / A2[:, None]
        self.dNdx_c, self.dNdy_c = bx, by
        self.dNdx = np.repeat(bx[:, None, :], 3, 1)     # (ne,ng,3), constant per element
        self.dNdy = np.repeat(by[:, None, :], 3, 1)
        area = 0.5 * np.abs(A2)
        self.wd = np.repeat(area[:, None] / 3.0, 3, 1)
        self.xg = x @ L.T
        self.yg = y @ L.T
        self.hsq = 4 * area / np.sqrt(3)                # (side of the equal-area equilateral)^2


def mesh_sketch(sketch, h, quality=30.0):
    """Mesh the region bounded by the sketch with target element size h."""
    import triangle

    h = float(h)
    if not h > 0:
        raise SketchError("Mesh size must be positive.")
    loops = build_loops(sketch)
    polys = [loop_polygon(l, h) for l in loops]
    for i, P in enumerate(polys):
        for j, Q in enumerate(polys[i:], i):
            hits = _segments_intersect(P, Q)
            if j == i:   # ignore adjacent edges of the same polygon
                n = len(P)
                hits = [(a, b) for a, b in hits if (a - b) % n not in (0, 1, n - 1)]
            if len(hits):
                ids = {e["id"] for e, _ in loops[i]} | {e["id"] for e, _ in loops[j]}
                raise SketchError("Sketch contours cross each other; trim them so loops only touch "
                                  "at shared end points.", sorted(ids))
    # planar straight-line graph with entity markers
    verts, segs, marks, key = [], [], [], {}

    def vid(p):
        k = (round(p[0] / h * 1e7), round(p[1] / h * 1e7))
        if k not in key:
            key[k] = len(verts)
            verts.append(p)
        return key[k]
    field = SizeField(sketch, h, polys)
    for loop in loops:
        for e, rev in loop:
            pts = sample_graded(e, h, field, rev)
            ids = [vid(p) for p in pts]
            for a, b in zip(ids[:-1], ids[1:]):
                segs.append((a, b))
                marks.append(e["id"] + 1)          # triangle reserves marker 0
    V = np.array(verts)
    pslg = dict(vertices=V, segments=np.array(segs), segment_markers=np.array(marks))
    # hole points: centroids of triangles of a coarse CDT that fall outside the region
    coarse = triangle.triangulate(pslg, "p")
    cen = coarse["vertices"][coarse["triangles"]].mean(1)
    out = ~inside(polys, cen)
    if np.all(out):
        raise SketchError("The sketch encloses no area.")
    if np.any(out):
        pslg["holes"] = cen[out]
    area = np.sqrt(3) / 4 * h * h
    res = triangle.triangulate(pslg, f"pq{quality:g}a{area:.12f}")   # no exponent: "e" is a switch
    # local refinement: per-triangle area limits from the size field, refined until satisfied
    for _ in range(8):
        P, T = res["vertices"], res["triangles"]
        u, v = P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]
        a2 = np.abs(u[:, 0] * v[:, 1] - u[:, 1] * v[:, 0]) / 2
        target = np.sqrt(3) / 4 * field(P[T].mean(1)) ** 2
        if np.all(a2 <= 1.35 * target):
            break
        res["triangle_max_area"] = target[:, None]
        res = triangle.triangulate(res, f"rpq{quality:g}a")
    bm = res["segment_markers"].ravel() - 1
    ents = [e for e, _ in sum(loops, [])]
    m = TriMesh(res["vertices"], res["triangles"], res["segments"], bm, ents)
    m.loops = loops
    m.polys = polys
    m.size_field = field
    return m
