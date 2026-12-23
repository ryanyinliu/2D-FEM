/* Copyright (c) 2026 Ryan Liu. All rights reserved. Multiphysics Studio Student - proprietary; see LICENSE.md.
   Copying, redistributing or reselling this file or the app is prohibited without written permission. */
/* mesher.js - sketch -> graded quality triangle mesh
   boundary sampling -> size field -> lattice points -> spring smoothing
   (DistMesh-style, Delaunator) -> conforming boundary recovery by
   splitting missing segments on the true curve -> even-odd filtering. */
var FS = (typeof FS !== "undefined") ? FS : {};
(function (FS) {
  "use strict";
  const DelaunatorLib = (typeof Delaunator !== "undefined") ? Delaunator : require("../vendor/delaunator.min.js");

  function rng(seed) { return function () { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

  class PointGrid {   // hash grid of points for near queries
    constructor(pts, cell) {
      this.cell = cell; this.map = new Map(); this.pts = pts;
      pts.forEach((p, i) => this.add(p, i));
    }
    key(i, j) { return i * 1000003 + j; }
    add(p, i) {
      const k = this.key(Math.floor(p[0] / this.cell), Math.floor(p[1] / this.cell));
      if (!this.map.has(k)) this.map.set(k, []); this.map.get(k).push(i);
    }
    near(x, y, r) {          // indices of points in the cells covering a radius r
      const c = this.cell, i0 = Math.floor(x / c), j0 = Math.floor(y / c), R = Math.ceil(r / c), out = [];
      for (let i = i0 - R; i <= i0 + R; i++) for (let j = j0 - R; j <= j0 + R; j++) { const L = this.map.get(this.key(i, j)); if (L) for (const k of L) out.push(k); }
      return out;
    }
    nearest(x, y, rmax) {   // distance to nearest point within rmax (or Infinity)
      const c = this.cell, i0 = Math.floor(x / c), j0 = Math.floor(y / c), R = Math.ceil(rmax / c);
      let best = Infinity;
      for (let i = i0 - R; i <= i0 + R; i++) for (let j = j0 - R; j <= j0 + R; j++) {
        const L = this.map.get(this.key(i, j)); if (!L) continue;
        for (const k of L) { const p = this.pts[k]; const d = Math.hypot(p[0] - x, p[1] - y); if (d < best) best = d; }
      }
      return best;
    }
  }

  class SegGrid {   // hash grid of boundary segments: distance queries
    constructor(P, segs, cell) {
      this.cell = cell; this.map = new Map(); this.P = P; this.segs = segs;
      segs.forEach((s, k) => this.add(k));
    }
    key(i, j) { return i * 1000003 + j; }
    add(k) {
      const s = this.segs[k], a = this.P[s.a], b = this.P[s.b], c = this.cell;
      const i0 = Math.floor(Math.min(a[0], b[0]) / c), i1 = Math.floor(Math.max(a[0], b[0]) / c);
      const j0 = Math.floor(Math.min(a[1], b[1]) / c), j1 = Math.floor(Math.max(a[1], b[1]) / c);
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
        const kk = this.key(i, j); if (!this.map.has(kk)) this.map.set(kk, []); this.map.get(kk).push(k);
      }
    }
    nearest(x, y, rmax) {
      const c = this.cell, i0 = Math.floor(x / c), j0 = Math.floor(y / c), R = Math.ceil(rmax / c);
      let best = Infinity;
      for (let i = i0 - R; i <= i0 + R; i++) for (let j = j0 - R; j <= j0 + R; j++) {
        const L = this.map.get(this.key(i, j)); if (!L) continue;
        for (const k of L) {
          const s = this.segs[k], a = this.P[s.a], b = this.P[s.b];
          const dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy;
          let t = L2 > 0 ? ((x - a[0]) * dx + (y - a[1]) * dy) / L2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
          const d = Math.hypot(a[0] + t * dx - x, a[1] + t * dy - y); if (d < best) best = d;
        }
      }
      return best;
    }
  }

  /* ------------------------------------------------------------ size field
     h(x) = min( global h,
                 zone h + growth * distance outside the zone,                (refinement regions)
                 h0 + g * r  for r < R,                                      (singularity points)
                 corner h0 + corner growth * r )                             (auto re-entrant corners)
     Shared with the server mesher (fem2d/geometry.py implements the same formula). */
  FS.sizeField = function (sk, hg) {
    const mc = Object.assign(FS.defaultMeshControls(), sk.mesh || {});
    const G = Math.min(2, Math.max(0.05, +mc.growth || 0.3)), scale = sk.scale();
    const zones = (mc.zones || []).filter((z) => +z.h > 0), points = (mc.points || []).filter((p) => +p.h0 > 0);
    const corners = mc.autoCorners ? FS.singularCorners(sk) : [];
    const cornerPts = corners.map((p) => ({ p, h0: hg * Math.min(1, Math.max(0.005, +mc.cornerRatio || 0.25)), g: +mc.cornerGrowth || 0.25, R: Infinity }));
    const allPts = points.map((p) => ({ p: p.p, h0: +p.h0, g: +(p.g == null ? G : p.g), R: +p.R > 0 ? +p.R : Infinity })).concat(cornerPts);
    // refinement near no-slip walls (velocity and thermal boundary layers): h = wallH + growth * distance
    const wr = +mc.wallRefine > 0 ? Math.min(1, +mc.wallRefine) : 0, wallH = wr * hg;
    const walls = wr ? sk.entities.filter((e) => !e.construction && ["wall", "moving", "rotating"].includes(e.bc.flow)) : [];
    let hmin = hg;
    if (wr) hmin = Math.min(hmin, wallH);
    for (const z of zones) hmin = Math.min(hmin, +z.h);
    for (const p of allPts) hmin = Math.min(hmin, p.h0);
    const floor = 1e-6 * scale;
    const at = (x, y) => {
      let h = hg;
      for (const z of zones) {
        let d;
        if (z.type === "circle") d = Math.max(0, Math.hypot(x - z.c[0], y - z.c[1]) - z.r);
        else if (z.type === "poly") {
          if (FS.inPoly(z.pts, x, y)) d = 0;
          else { d = Infinity; for (let i = 0, j = z.pts.length - 1; i < z.pts.length; j = i++) { const A = z.pts[j], B = z.pts[i], dx = B[0] - A[0], dy = B[1] - A[1], L2 = dx * dx + dy * dy; let t = L2 ? ((x - A[0]) * dx + (y - A[1]) * dy) / L2 : 0; t = Math.max(0, Math.min(1, t)); d = Math.min(d, Math.hypot(A[0] + t * dx - x, A[1] + t * dy - y)); } }
        }
        else { const x0 = Math.min(z.a[0], z.b[0]), x1 = Math.max(z.a[0], z.b[0]), y0 = Math.min(z.a[1], z.b[1]), y1 = Math.max(z.a[1], z.b[1]); d = Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(y0 - y, 0, y - y1)); }
        const gz = +z.blend > 0 ? +z.blend : G;               // per-zone blend (growth) rate
        const v = +z.h + gz * d; if (v < h) h = v;
      }
      for (const p of allPts) { const r = Math.hypot(x - p.p[0], y - p.p[1]); if (r <= p.R) { const v = p.h0 + p.g * r; if (v < h) h = v; } }
      if (wr) for (const e of walls) { const q = e.project([x, y]).pt, v = wallH + G * Math.hypot(q[0] - x, q[1] - y); if (v < h) h = v; }
      return Math.max(h, floor);
    };
    return { at, hmin: Math.max(hmin, floor), growth: G, corners, wallH, walls };
  };
  /* re-entrant (interior angle > ~198 deg) corners of the meshed (non-empty) region: velocity gradients
     and heat fluxes are singular there and the mesh should be graded radially */
  FS.singularCorners = function (sk) {
    let R; try { R = FS.regions(sk); } catch (e) { return []; }
    const scale = sk.scale(), inside = (x, y) => { const f = R.face(x, y); return f >= 0 && R.faces[f].kind !== "void"; };
    const vs = new Set(), out = [];
    for (const p of R.pieces) if (p.role === "boundary" || p.role === "fs" || p.iface === "wall") { vs.add(p.a); vs.add(p.b); }
    for (const v of vs) {
      const c = R.verts[v];
      let r = Infinity;
      for (const p of R.pieces) if (p.a === v || p.b === v) r = Math.min(r, 0.05 * p.e.length() * Math.abs(p.t1 - p.t0));
      r = Math.min(r, 5e-3 * scale);
      let inn = 0; const N = 144;
      for (let k = 0; k < N; k++) { const a = (k + 0.5) * 2 * Math.PI / N; if (inside(c[0] + r * Math.cos(a), c[1] + r * Math.sin(a))) inn++; }
      if (inn / N > 0.55) out.push(c);
    }
    return out;
  };

  /* expected element count: integral of 1 / (area of an equilateral triangle of side h) over the meshed areas,
     sampled on a 160 x 160 grid (corner and point refinements add little area and are counted at their mean size) */
  FS.estimateElements = function (sk, hg, field, insideF) {
    hg = hg || sk.physics.h;
    if (!field) field = FS.sizeField(sk, hg);
    if (!insideF) { const R = FS.regions(sk); insideF = (x, y) => { const f = R.face(x, y); return f >= 0 && R.faces[f].kind !== "void" ? f : -1; }; }
    const [lo, hi] = sk.bbox(), N = 160, dx = (hi[0] - lo[0]) / N, dy = (hi[1] - lo[1]) / N;
    let n = 0;
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      const x = lo[0] + (i + 0.5) * dx, y = lo[1] + (j + 0.5) * dy;
      if (insideF(x, y) < 0) continue;
      let hs = 0, k = 0;                                   // sub-sample the cell where the size varies
      for (const [a, b] of [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]]) { const h = field.at(lo[0] + (i + a) * dx, lo[1] + (j + b) * dy); hs += 1 / (h * h); k++; }
      n += dx * dy * (hs / k) / 0.433;
    }
    return Math.round(n);
  };
  /* boundary-layer (inflation) mesh. spec: [{ ents: [entity ids of a closed wall loop], first: first cell height,
     ratio: growth ratio, n: number of layers }]. Each boundary point of the loop gets a column of points along its
     normal at heights first * (ratio^k - 1) / (ratio - 1); sharp convex corners (a trailing edge) get a fan of
     columns. Neighbouring columns are joined by quads cut into two triangles (shorter diagonal): cells with an
     aspect ratio of 1000 or more, which Delaunay would turn into slivers. The outermost layer becomes a fixed
     boundary for the ordinary mesher outside it. Returns { tris: [[a, b, c, face]], inner: points, inBand(x, y) } */
  function buildLayers(sk, bp, bh, segs, dom, specs) {
    const out = { tris: [], inner: [], polys: [], info: [] };
    for (const L of specs) {
      const ids = new Set(L.ents || []), n = Math.max(1, Math.round(+L.n || 20)), r = Math.max(1.0001, +L.ratio || 1.2), y1 = +L.first;
      if (!(y1 > 0) || !ids.size) continue;
      const mine = segs.filter((sg) => sg.e && ids.has(sg.e.id));
      if (mine.length < 3) continue;
      // walk the loop (undirected)
      const adj = new Map(); for (const sg of mine) { for (const [u, v] of [[sg.a, sg.b], [sg.b, sg.a]]) { if (!adj.has(u)) adj.set(u, []); adj.get(u).push(v); } }
      if ([...adj.values()].some((a) => a.length !== 2)) throw new Error("Boundary layer: the chosen walls must form one closed loop");
      const loop = [mine[0].a]; let prev = mine[0].a, cur = adj.get(prev)[0];
      while (cur !== loop[0] && loop.length <= mine.length) { loop.push(cur); const nx = adj.get(cur).find((v) => v !== prev); prev = cur; cur = nx; }
      if (loop.length !== mine.length) throw new Error("Boundary layer: the chosen walls must form one closed loop");
      let area = 0; for (let i = 0; i < loop.length; i++) { const A = bp[loop[i]], B = bp[loop[(i + 1) % loop.length]]; area += A[0] * B[1] - B[0] * A[1]; }
      if (area < 0) loop.reverse();                       // counter-clockwise: the right-hand normal points out of the body
      const M = loop.length, P = loop.map((i) => bp[i]);
      const segN = []; for (let i = 0; i < M; i++) { const A = P[i], B = P[(i + 1) % M], l = Math.hypot(B[0] - A[0], B[1] - A[1]); segN.push([(B[1] - A[1]) / l, -(B[0] - A[0]) / l]); }
      // which side is fluid: test a point just off the middle of the first edge
      { const A = P[0], B = P[1], l = Math.hypot(B[0] - A[0], B[1] - A[1]), mx = 0.5 * (A[0] + B[0]) + 1e-3 * l * segN[0][0], my = 0.5 * (A[1] + B[1]) + 1e-3 * l * segN[0][1];
        if (!dom.inside(mx, my)) throw new Error("Boundary layer: only the outside of a closed body is supported"); }
      const Y = [0]; for (let k = 1; k <= n; k++) Y.push(y1 * (Math.pow(r, k) - 1) / (r - 1));
      const cols = [];                                       // { base: bp index, d: [dx, dy] }
      for (let i = 0; i < M; i++) {
        const a = segN[(i - 1 + M) % M], b = segN[i];
        let turn = Math.atan2(a[0] * b[1] - a[1] * b[0], a[0] * b[0] + a[1] * b[1]);   // > 0: convex corner
        if (turn > 25 * Math.PI / 180) {
          const K = Math.ceil(turn / (12 * Math.PI / 180)), t0 = Math.atan2(a[1], a[0]);
          for (let k = 0; k <= K; k++) { const t = t0 + turn * k / K; cols.push({ base: loop[i], d: [Math.cos(t), Math.sin(t)] }); }
        } else {
          let dx = a[0] + b[0], dy = a[1] + b[1]; const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
          const c = Math.max(dx * b[0] + dy * b[1], 0.6);   // keep the layer thickness constant across a mild corner (mitre)
          cols.push({ base: loop[i], d: [dx / c, dy / c] });
        }
      }
      // column points: k = 0 the wall point, 1..n-1 inner points, n the outer edge (an ordinary boundary point)
      const C = cols.length, id = [];
      for (const cl of cols) {
        const B = bp[cl.base], row = [cl.base];
        for (let k = 1; k <= n; k++) {
          const q = [B[0] + Y[k] * cl.d[0], B[1] + Y[k] * cl.d[1]];
          if (k < n) { out.inner.push(q); row.push(-out.inner.length); }
          else { bp.push(q); bh.push(Infinity); row.push(bp.length - 1); }
        }
        id.push(row);
      }
      const poly = id.map((row) => bp[row[n]]);
      for (let j = 0; j < C; j++) {
        const a = id[j][n], b = id[(j + 1) % C][n], l = Math.hypot(bp[b][0] - bp[a][0], bp[b][1] - bp[a][1]);
        bh[a] = Math.min(bh[a], l); bh[b] = Math.min(bh[b], l);
        segs.push({ a, b, e: { id: -1, curved: () => false, project: (p) => ({ pt: p }) }, pc: null, layer: true });
      }
      for (const sg of mine) sg.inLayer = true;          // the wall edges are recovered by the layer cells
      const pt = (v) => v < 0 ? out.inner[-v - 1] : bp[v];
      for (let j = 0; j < C; j++) {
        const A0 = id[j], B0 = id[(j + 1) % C];
        for (let k = 0; k < n; k++) {
          const a = A0[k], b = B0[k], c = B0[k + 1], d = A0[k + 1];
          if (a === b) { out.tris.push([a, c, d]); continue; }           // fan at a corner: one triangle at the wall
          const pa = pt(a), pb = pt(b), pc = pt(c), pd = pt(d);
          if (Math.hypot(pa[0] - pc[0], pa[1] - pc[1]) <= Math.hypot(pb[0] - pd[0], pb[1] - pd[1])) { out.tris.push([a, b, c], [a, c, d]); }
          else { out.tris.push([a, b, d], [b, c, d]); }
        }
      }
      let x0 = Infinity, x1 = -Infinity, yy0 = Infinity, yy1 = -Infinity; for (const [x, y] of poly) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); yy0 = Math.min(yy0, y); yy1 = Math.max(yy1, y); }
      out.polys.push({ poly, box: [x0, yy0, x1, yy1] });
      out.info.push({ columns: C, layers: n, first: y1, ratio: r, thickness: Y[n], cells: 2 * C * n });
    }
    out.inBand = out.polys.length ? (x, y) => { for (const P of out.polys) if (x >= P.box[0] && x <= P.box[2] && y >= P.box[1] && y <= P.box[3] && FS.inPoly(P.poly, x, y)) return true; return false; } : () => false;
    return out;
  }
  FS.meshSketch = function (sk, hg, opt) {
    opt = opt || {};
    hg = hg || sk.physics.h;
    FS.ensureModel(sk);
    if (!sk.entities.length) throw new Error("Sketch is empty");
    const R = FS.regions(sk);
    const solidFaces = R.faces.filter((f) => f.kind !== "void");
    if (!solidFaces.length) throw new Error(R.faces.length ? "Every closed area is set to Empty: give at least one area a material" : "No closed area yet: close the outline (red rings mark open ends)");
    const insideF = (x, y) => { const f = R.face(x, y); return f >= 0 && R.faces[f].kind !== "void" ? f : -1; };
    const dom = { inside: (x, y) => insideF(x, y) >= 0 };
    const warnings = [];
    if (R.dangling.length) warnings.push(`${R.dangling.length} open line piece(s) do not bound an area and are ignored`);
    // ---- user size field (refinement regions, singularity points, automatic corner refinement)
    const field = FS.sizeField(sk, hg);
    const est = FS.estimateElements(sk, hg, field, insideF);
    if (est > (opt.maxElements || 2.5e6)) throw new Error(`The requested sizes would need about ${Math.round(est / 1e6 * 10) / 10} million elements; raise the smallest size or shrink the refined regions`);
    // ---- boundary + interface sampling, graded by the size field: equal steps of  int ds / h(s)
    const bp = [], bh = [], segs = [], vmap = new Map();
    const vpt = (v) => { if (!vmap.has(v)) { vmap.set(v, bp.length); bp.push(R.verts[v].slice()); bh.push(Infinity); } return vmap.get(v); };
    for (const pc of R.pieces) {
      if (pc.role === "none") continue;
      const e = pc.e, he = Math.min(e.h || hg, hg), K = 96, w = new Float64Array(K + 1), span = pc.t1 - pc.t0;
      const len = e.length() * Math.abs(span);
      let I = 0;
      for (let k = 0; k <= K; k++) { const p = e.point(pc.t0 + span * k / K); w[k] = 1 / Math.min(he, field.at(p[0], p[1])); }
      const cum = new Float64Array(K + 1);
      for (let k = 1; k <= K; k++) { I += 0.5 * (w[k - 1] + w[k]) * len / K; cum[k] = I; }
      const minN = e.curved() ? Math.ceil(Math.abs(span) * (e.kind === "circle" ? 2 * Math.PI : Math.abs(e.sweep)) / (Math.PI / 12)) : 1;
      const m = Math.max(1, minN, Math.ceil(I - 1e-9));
      const ids = [vpt(pc.a)];
      for (let j = 1; j < m; j++) {
        const target = I * j / m; let k = 1; while (k < K && cum[k] < target) k++;
        const f = (target - cum[k - 1]) / Math.max(cum[k] - cum[k - 1], 1e-300);
        bp.push(e.point(pc.t0 + span * (k - 1 + f) / K)); bh.push(Infinity); ids.push(bp.length - 1);
      }
      ids.push(vpt(pc.b));
      for (let j = 0; j + 1 < ids.length; j++) {
        const a = bp[ids[j]], b = bp[ids[j + 1]], L = Math.max(Math.hypot(b[0] - a[0], b[1] - a[1]), 1e-12);
        bh[ids[j]] = Math.min(bh[ids[j]], L); bh[ids[j + 1]] = Math.min(bh[ids[j + 1]], L);
        segs.push({ a: ids[j], b: ids[j + 1], e, pc });
      }
    }
    // ---- boundary-layer (inflation) mesh: thin structured layers of stretched cells on chosen walls
    const BL = buildLayers(sk, bp, bh, segs, dom, (sk.mesh && sk.mesh.layers) || []);
    const inBand = BL.inBand;
    // ---- size field: user controls + fine boundary spacing, growing at rate G away from both
    const G = field.growth;
    const fine = [];
    for (let i = 0; i < bp.length; i++) if (bh[i] < 0.95 * hg) fine.push(i);
    const fgrid = new PointGrid(fine.map((i) => bp[i]), Math.max(hg, 1e-12));
    const sizeAt = (x, y) => {
      let h = field.at(x, y);
      for (const k of fgrid.near(x, y, hg / Math.max(G, 1e-3))) { const i = fine[k]; const d = bh[i] + G * Math.hypot(bp[i][0] - x, bp[i][1] - y); if (d < h) h = d; }
      return h;
    };
    let hmin = Math.min(hg, field.hmin); for (const v of bh) hmin = Math.min(hmin, v);
    // ---- interior points: rejection sampling on a fine lattice, finer only where needed (quadtree of boxes)
    let lo = [Infinity, Infinity], hi = [-Infinity, -Infinity];
    for (const p of bp) { lo = [Math.min(lo[0], p[0]), Math.min(lo[1], p[1])]; hi = [Math.max(hi[0], p[0]), Math.max(hi[1], p[1])]; }
    const rand = rng(12345);
    const bgrid = new SegGrid(bp, segs, Math.max(hg, (hi[0] - lo[0] + hi[1] - lo[1]) / 4000));
    let ip = [];
    const fillBox = (x0, y0, x1, y1, depth) => {
      const hc = sizeAt((x0 + x1) / 2, (y0 + y1) / 2), W = x1 - x0, H = y1 - y0;
      // the box's smallest size is at least hc - G*diag; subdivide while the lattice would be too coarse
      const hlo = Math.max(hmin, hc - G * Math.hypot(W, H));
      if (depth < 14 && (W > 24 * hlo || H > 24 * hlo) && hlo < 0.6 * hc) {
        const xm = (x0 + x1) / 2, ym = (y0 + y1) / 2;
        fillBox(x0, y0, xm, ym, depth + 1); fillBox(xm, y0, x1, ym, depth + 1); fillBox(x0, ym, xm, y1, depth + 1); fillBox(xm, ym, x1, y1, depth + 1);
        return;
      }
      const s0 = Math.max(hlo, 1e-12), dy = s0 * Math.sqrt(3) / 2;
      for (let j = 0, y = y0 + dy / 2; y < y1; j++, y += dy) {
        for (let x = x0 + (j % 2 ? s0 / 2 : s0 / 4); x < x1; x += s0) {
          const h = sizeAt(x, y);
          if (rand() > (s0 / h) * (s0 / h)) continue;
          if (!dom.inside(x, y)) continue;
          if (inBand(x, y)) continue;
          if (bgrid.nearest(x, y, h) < 0.6 * h) continue;
          ip.push([x, y]);
        }
      }
    };
    fillBox(lo[0], lo[1], hi[0], hi[1], 0);
    if (opt.progress) opt.progress(`placing ${ip.length} interior points`);
    // ---- spring smoothing
    const niter = opt.iterations || (ip.length > 400000 ? 8 : ip.length > 100000 ? 14 : 25);
    let ih = ip.map((p) => sizeAt(p[0], p[1]));
    const nb0 = bp.length;
    for (let it = 0; it < niter; it++) {
      const P = bp.concat(ip), n = P.length;
      const coords = new Float64Array(2 * n);
      for (let i = 0; i < n; i++) { coords[2 * i] = P[i][0]; coords[2 * i + 1] = P[i][1]; }
      const D = new DelaunatorLib(coords);
      const tri = D.triangles, he = D.halfedges;
      const hAt = (i) => i < nb0 ? bh[i] : ih[i - nb0];
      const E = [];
      let sL = 0, sH = 0;
      for (let e = 0; e < tri.length; e++) {
        if (he[e] > e) continue;
        const a = tri[e], b = tri[e % 3 === 2 ? e - 2 : e + 1];
        if (a < nb0 && b < nb0) continue;
        const mx = 0.5 * (P[a][0] + P[b][0]), my = 0.5 * (P[a][1] + P[b][1]);
        if (!dom.inside(mx, my) || inBand(mx, my)) continue;
        const L = Math.hypot(P[a][0] - P[b][0], P[a][1] - P[b][1]), h0 = 0.5 * (hAt(a) + hAt(b));
        E.push([a, b, L, h0]); sL += L * L; sH += h0 * h0;
      }
      const sc = 1.2 * Math.sqrt(sL / Math.max(sH, 1e-300));
      const Fx = new Float64Array(n), Fy = new Float64Array(n);
      for (const [a, b, L, h0] of E) {
        const F = Math.max(h0 * sc - L, 0) / Math.max(L, 1e-300);
        const ux = (P[a][0] - P[b][0]) * F, uy = (P[a][1] - P[b][1]) * F;
        Fx[a] += ux; Fy[a] += uy; Fx[b] -= ux; Fy[b] -= uy;
      }
      for (let k = 0; k < ip.length; k++) {
        const i = nb0 + k;
        const x = ip[k][0] + 0.2 * Fx[i], y = ip[k][1] + 0.2 * Fy[i];
        if (insideF(x, y) !== insideF(ip[k][0], ip[k][1]) || inBand(x, y)) continue;      // stay in the same area
        if (bgrid.nearest(x, y, ih[k]) < 0.4 * ih[k]) continue;
        ip[k] = [x, y];
      }
      if (it % 5 === 4) ih = ip.map((p) => sizeAt(p[0], p[1]));
    }
    // ---- conforming boundary recovery (also for internal interfaces between areas)
    let T = null, P = null;
    for (let round = 0; round < 20; round++) {
      P = bp.concat(ip);
      const n = P.length, coords = new Float64Array(2 * n);
      for (let i = 0; i < n; i++) { coords[2 * i] = P[i][0]; coords[2 * i + 1] = P[i][1]; }
      const D = new DelaunatorLib(coords);
      T = D.triangles;
      const have = new Set();
      for (let t = 0; t < T.length; t += 3) for (let k = 0; k < 3; k++) {
        const a = T[t + k], b = T[t + (k + 1) % 3];
        have.add(a < b ? a * n + b : b * n + a);
      }
      const missing = [];
      segs.forEach((s, i) => { const a = s.a, b = s.b; if (!s.inLayer && !have.has(a < b ? a * n + b : b * n + a)) missing.push(i); });
      if (!missing.length) break;
      if (round === 19) throw new Error("boundary recovery failed (" + missing.length + " edges); try a smaller mesh size");
      const kill = new Set();
      const kgrid = new PointGrid(ip, Math.max(hmin, 1e-12));
      for (const i of missing) {
        const s = segs[i];
        if (s.layer) {           // outer edge of a boundary layer: never split (it must match the layer columns); clear the points crowding it
          const L = Math.hypot(bp[s.a][0] - bp[s.b][0], bp[s.a][1] - bp[s.b][1]), mx = 0.5 * (bp[s.a][0] + bp[s.b][0]), my = 0.5 * (bp[s.a][1] + bp[s.b][1]);
          for (const j of kgrid.near(mx, my, 0.75 * L)) if (Math.hypot(ip[j][0] - mx, ip[j][1] - my) < 0.75 * L) kill.add(j);
          continue;
        }
        const m = s.e.project([0.5 * (bp[s.a][0] + bp[s.b][0]), 0.5 * (bp[s.a][1] + bp[s.b][1])]).pt;
        const L = Math.hypot(bp[s.a][0] - bp[s.b][0], bp[s.a][1] - bp[s.b][1]);
        bp.push(m); bh.push(L / 2);
        const k = bp.length - 1;
        segs.push({ a: k, b: s.b, e: s.e, pc: s.pc }); s.b = k;
        for (const j of kgrid.near(m[0], m[1], 0.6 * L)) if (Math.hypot(ip[j][0] - m[0], ip[j][1] - m[1]) < 0.6 * L) kill.add(j);
      }
      ip = ip.filter((_, j) => !kill.has(j));
    }
    const keep = [], regOf = [];
    let minAng = 180;
    // a triangle whose corners all lie on one circle or arc sits inside that circle (between its chords and the curve).
    // The region locator traces curves with chords, so such slivers can test on the wrong side: use the exact side instead.
    const vSegs = new Map(); for (const sg of segs) for (const v of [sg.a, sg.b]) { if (!vSegs.has(v)) vSegs.set(v, []); vSegs.get(v).push(sg); }
    const faceOk = (f) => f >= 0 && R.faces[f] && R.faces[f].kind !== "void" ? f : -1;
    const arcFace = (i, j, k) => {
      const si = vSegs.get(i), sj = vSegs.get(j), sk2 = vSegs.get(k); if (!si || !sj || !sk2) return null;
      for (const sg of si) { const e = sg.e; if (e.kind !== "circle" && e.kind !== "arc") continue;
        if (!sj.some((q) => q.e === e) || !sk2.some((q) => q.e === e)) continue;
        const pc = sg.pc, ccw = (e.kind === "circle" ? 1 : Math.sign(e.sweep)) * (pc.t1 - pc.t0) > 0;
        return faceOk(ccw ? pc.left : pc.right); }
      return null; };
    for (let t = 0; t < T.length; t += 3) {
      const a = P[T[t]], b = P[T[t + 1]], c = P[T[t + 2]];
      const ar = 0.5 * ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
      // flat (collinear) triangles: corners on one straight line, e.g. across the gap between fin tips at one height.
      // Judged against the triangle's own longest edge, so it works in any units (in metres rounding leaves ~1e-18 m²)
      const l2 = Math.max((b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2, (c[0] - b[0]) ** 2 + (c[1] - b[1]) ** 2, (a[0] - c[0]) ** 2 + (a[1] - c[1]) ** 2);
      if (Math.abs(ar) < 1e-12 * hmin * hmin || Math.abs(ar) < 1e-9 * l2) continue;
      const gx = (a[0] + b[0] + c[0]) / 3, gy = (a[1] + b[1] + c[1]) / 3;
      const af = T[t] < bp.length && T[t + 1] < bp.length && T[t + 2] < bp.length ? arcFace(T[t], T[t + 1], T[t + 2]) : null;
      const f = af != null ? af : insideF(gx, gy);
      if (f < 0 || inBand((a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3)) continue;
      if (ar > 0) keep.push(T[t], T[t + 1], T[t + 2]); else keep.push(T[t], T[t + 2], T[t + 1]);
      regOf.push(f);
    }
    // the layer cells (structured, not Delaunay): inner layer points are appended after all others
    if (BL.tris.length) {
      const off = P.length; P = P.concat(BL.inner);
      const at = (v) => v < 0 ? off + (-v - 1) : v;          // negative ids: inner layer points
      for (const [t0, t1, t2, f0] of BL.tris) {
        const a = at(t0), b = at(t1), c = at(t2), A = P[a], B = P[b], C = P[c];
        const ar = (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]);
        if (ar > 0) keep.push(a, b, c); else keep.push(a, c, b);
        regOf.push(f0 != null ? f0 : insideF((A[0] + B[0] + C[0]) / 3, (A[1] + B[1] + C[1]) / 3));
      }
    }
    // compact vertices
    const map = new Int32Array(P.length).fill(-1);
    const V = [];
    for (const v of keep) if (map[v] < 0) { map[v] = V.length; V.push(P[v]); }
    const Tout = new Int32Array(keep.length);
    for (let i = 0; i < keep.length; i++) Tout[i] = map[keep[i]];
    for (let t = 0; t < Tout.length; t += 3) {
      const p = [V[Tout[t]], V[Tout[t + 1]], V[Tout[t + 2]]];
      for (let k = 0; k < 3; k++) {
        const A = p[k], B = p[(k + 1) % 3], C = p[(k + 2) % 3];
        const u = [B[0] - A[0], B[1] - A[1]], w = [C[0] - A[0], C[1] - A[1]];
        const ang = Math.acos(Math.max(-1, Math.min(1, (u[0] * w[0] + u[1] * w[1]) / (Math.hypot(...u) * Math.hypot(...w))))) * 180 / Math.PI;
        if (ang < minAng) minAng = ang;
      }
    }
    const segOut = [];
    for (const s of segs) if (!s.layer && map[s.a] >= 0 && map[s.b] >= 0) segOut.push({ a: map[s.a], b: map[s.b], e: s.e, pc: s.pc });
    return { V, T: Tout, segs: segOut, reg: Int32Array.from(regOf), regions: R, minAngle: minAng, warnings, layers: BL.info };
  };
})(FS);
if (typeof module !== "undefined") module.exports = FS;

