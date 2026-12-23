/* Copyright (c) 2026 Ryan Liu. All rights reserved. Multiphysics Studio Student - proprietary; see LICENSE.md.
   Copying, redistributing or reselling this file or the app is prohibited without written permission. */
/* sketchtools.js - SolidWorks-style sketch operations on FS.Sketch
   trim (power trim at a tap), cut (shape subtraction), clean-up of pieces that bound nothing,
   fillet, chamfer, mirror, linear and circular patterns, offset, polygon and slot primitives.
   All operations are pure geometry on the sketch entities; they keep boundary conditions and edge sizes. */
var FS = (typeof FS !== "undefined") ? FS : {};
(function (FS) {
  "use strict";
  const TAU = 2 * Math.PI;
  const copyProps = (from, to) => { to.bc = JSON.parse(JSON.stringify(from.bc)); to.h = from.h; if (from.construction) to.construction = true; return to; };

  /* the part of an entity between parameters t0 < t1 (for circles t may run past 1) */
  FS.subEntity = function (e, t0, t1) {
    let n;
    if (e.kind === "line") n = new FS.Line(e.point(t0), e.point(t1));
    else if (e.kind === "spline") n = t1 - t0 >= 1 - 1e-12 && e.closed ? new FS.Spline(e.pts, { tans: e.tans, closed: true, eq: e.eq }) : e.sub(t0, t1);
    else if (e.kind === "arc") n = new FS.Arc(e.c, e.r, e.a0 + t0 * e.sweep, (t1 - t0) * e.sweep);
    else if (t1 - t0 >= 1 - 1e-12) n = new FS.Circle(e.c, e.r);
    else n = new FS.Arc(e.c, e.r, TAU * t0, TAU * (t1 - t0));
    return copyProps(e, n);
  };

  // all arrangement pieces of an entity (bounding pieces and dangling ones), sorted along it
  function piecesOf(R, e) { return R.pieces.concat(R.dangling).filter((p) => p.e === e).sort((a, b) => a.t0 - b.t0); }

  /* replace entity e by the sub-entities covering the kept parameter ranges */
  function rebuild(sk, e, keep) {
    const ranges = [];
    for (const p of keep) { const r = ranges[ranges.length - 1]; if (r && Math.abs(r[1] - p.t0) < 1e-9) r[1] = p.t1; else ranges.push([p.t0, p.t1]); }
    if (!e.endpoints() && ranges.length > 1) {                 // join the range that wraps through t = 0
      const a = ranges[0], b = ranges[ranges.length - 1];
      if (Math.abs(a[0]) < 1e-9 && Math.abs(b[1] - 1) < 1e-9) { ranges.pop(); a[0] = b[0] - 1; }
    }
    const idx = sk.entities.indexOf(e); sk.remove(e);
    const out = [];
    for (const [t0, t1] of ranges) { const n = FS.subEntity(e, t0, t1); if (n.length() > 1e-12 * sk.scale()) { sk.add(n); out.push(n); } }
    // keep the drawing order roughly stable
    if (idx >= 0 && out.length) { sk.entities = sk.entities.filter((x) => !out.includes(x)); sk.entities.splice(idx, 0, ...out); }
    return out;
  }

  /* power trim: remove the piece of the entity nearest to (x, y) between its neighbouring intersections */
  FS.trimAt = function (sk, x, y, maxDist) {
    const R = FS.regions(sk);
    let best = null, bd = maxDist == null ? Infinity : maxDist;
    for (const p of R.pieces.concat(R.dangling)) {
      const n = p.e.kind === "line" ? 8 : 32;
      for (let k = 0; k <= n; k++) { const q = p.e.point(p.t0 + (p.t1 - p.t0) * k / n), d = Math.hypot(q[0] - x, q[1] - y); if (d < bd) { bd = d; best = p; } }
    }
    if (!best) return null;
    const e = best.e, keep = piecesOf(R, e).filter((p) => p !== best);
    sk._reg = null;
    return { removed: best, created: rebuild(sk, e, keep) };
  };

  /* remove every piece that no longer bounds material (both sides empty or outside), e.g. after a cut */
  FS.cleanupSketch = function (sk) {
    const R = FS.regions(sk); let n = 0;
    const byE = new Map();
    for (const p of R.pieces) if (p.role === "none") { if (!byE.has(p.e)) byE.set(p.e, []); byE.get(p.e).push(p); }
    for (const [e, drop] of byE) { const keep = piecesOf(R, e).filter((p) => !drop.includes(p)); rebuild(sk, e, keep); n += drop.length; }
    sk._reg = null;
    return n;
  };

  /* shape subtraction: every area inside the closed shape made of `shape` entities becomes empty;
     then edges that bound nothing any more are removed */
  FS.cutWith = function (sk, shape) {
    const segs = [];
    for (const e of shape) { const n = e.curved() ? 96 : 1; for (let k = 0; k < n; k++) { const a = e.point(k / n), b = e.point((k + 1) / n); segs.push([a[0], a[1], b[0], b[1]]); } }
    const inside = new FS.Domain(null, segs);
    sk._reg = null;
    const R = FS.regions(sk), voidMat = FS.matCopy(FS.matById("void"));
    let n = 0;
    for (const f of R.faces) if (inside.inside(f.pt[0], f.pt[1])) { sk.regions.push({ seed: f.pt.slice(), mat: voidMat, q: 0 }); n++; }
    sk._reg = null;
    const removed = FS.cleanupSketch(sk);
    // seeds of emptied areas that merged with the outside are pointless now: drop seeds outside every area
    const R2 = FS.regions(sk); sk.regions = sk.regions.filter((r) => R2.face(r.seed[0], r.seed[1]) >= 0);
    sk._reg = null;
    return { emptied: n, removed };
  };

  // ------------------------------------------------------------ corners
  function sharedEnd(a, b, tol) {
    for (const [ka, pa] of [["p0", a.p0], ["p1", a.p1]]) for (const [kb, pb] of [["p0", b.p0], ["p1", b.p1]]) if (Math.hypot(pa[0] - pb[0], pa[1] - pb[1]) <= tol) return [ka, kb, pa.slice()];
    return null;
  }
  /* fillet of radius r at the shared corner of two lines: both lines are shortened, a tangent arc is added */
  FS.fillet = function (sk, a, b, r) {
    if (a.kind !== "line" || b.kind !== "line") throw new Error("Fillet needs two lines that meet at a corner");
    const sh = sharedEnd(a, b, 1e-6 * sk.scale()); if (!sh) throw new Error("The two lines do not share a corner");
    const [ka, kb, P] = sh, oa = a[ka === "p0" ? "p1" : "p0"], ob = b[kb === "p0" ? "p1" : "p0"];
    const la = Math.hypot(oa[0] - P[0], oa[1] - P[1]), lb = Math.hypot(ob[0] - P[0], ob[1] - P[1]);
    const d1 = [(oa[0] - P[0]) / la, (oa[1] - P[1]) / la], d2 = [(ob[0] - P[0]) / lb, (ob[1] - P[1]) / lb];
    const th = Math.acos(Math.max(-1, Math.min(1, d1[0] * d2[0] + d1[1] * d2[1])));
    if (th < 1e-3 || th > Math.PI - 1e-3) throw new Error("The lines are (almost) straight: no corner to round");
    const t = r / Math.tan(th / 2);
    if (t >= la - 1e-12 || t >= lb - 1e-12) throw new Error("Radius too large for these lines");
    const T1 = [P[0] + d1[0] * t, P[1] + d1[1] * t], T2 = [P[0] + d2[0] * t, P[1] + d2[1] * t];
    const bis = [d1[0] + d2[0], d1[1] + d2[1]], bl = Math.hypot(bis[0], bis[1]), cd = r / Math.sin(th / 2);
    const C = [P[0] + bis[0] / bl * cd, P[1] + bis[1] / bl * cd], M = [C[0] - bis[0] / bl * r, C[1] - bis[1] / bl * r];
    a[ka] = T1; b[kb] = T2;
    const arc = FS.Arc.from3(T1, T2, M); copyProps(a, arc); arc.h = null;
    sk.add(arc); sk._reg = null;
    return arc;
  };
  /* chamfer of length d along both lines from their shared corner */
  FS.chamfer = function (sk, a, b, d) {
    if (a.kind !== "line" || b.kind !== "line") throw new Error("Chamfer needs two lines that meet at a corner");
    const sh = sharedEnd(a, b, 1e-6 * sk.scale()); if (!sh) throw new Error("The two lines do not share a corner");
    const [ka, kb, P] = sh, oa = a[ka === "p0" ? "p1" : "p0"], ob = b[kb === "p0" ? "p1" : "p0"];
    const la = Math.hypot(oa[0] - P[0], oa[1] - P[1]), lb = Math.hypot(ob[0] - P[0], ob[1] - P[1]);
    if (d >= la || d >= lb) throw new Error("Chamfer too large for these lines");
    const T1 = [P[0] + (oa[0] - P[0]) / la * d, P[1] + (oa[1] - P[1]) / la * d], T2 = [P[0] + (ob[0] - P[0]) / lb * d, P[1] + (ob[1] - P[1]) / lb * d];
    a[ka] = T1; b[kb] = T2;
    const l = copyProps(a, new FS.Line(T1, T2)); l.h = null; sk.add(l); sk._reg = null;
    return l;
  };

  // ------------------------------------------------------------ transforms and patterns
  function transformed(e, f, reflect) {    // f maps a point; reflect flips arc orientation
    let n;
    if (e.kind === "line") n = new FS.Line(f(e.p0), f(e.p1));
    else if (e.kind === "spline") n = e.mapped(f);
    else if (e.kind === "circle") n = new FS.Circle(f(e.c), e.r);
    else {
      const s = f(e.point(0)), t = f(e.point(1)), m = f(e.point(0.5));
      n = FS.Arc.from3(s, t, m) || new FS.Arc(f(e.c), e.r, e.a0, reflect ? -e.sweep : e.sweep);
    }
    return copyProps(e, n);
  }
  /* mirror copies of entities about the infinite line through a mirror line entity */
  FS.mirror = function (sk, ents, axis) {
    const a = axis.p0, b = axis.p1, dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy;
    if (!(L2 > 0)) throw new Error("Pick a line as the mirror axis");
    const f = (p) => { const t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2, q = [a[0] + t * dx, a[1] + t * dy]; return [2 * q[0] - p[0], 2 * q[1] - p[1]]; };
    const out = ents.filter((e) => e !== axis).map((e) => sk.add(transformed(e, f, true)));
    sk._reg = null; return out;
  };
  /* n - 1 copies, each shifted by (dx, dy) from the previous */
  const MAXN = 500;            // copies / sides beyond this would freeze the phone (and are never meant)
  const count = (n, lo, what) => { n = Math.round(+n); if (!(n >= lo && n <= MAXN)) throw new Error(`${what}: enter a whole number from ${lo} to ${MAXN}`); return n; };
  FS.MAX_COUNT = MAXN;
  FS.linearPattern = function (sk, ents, n, dx, dy) {
    n = count(n, 2, "Count"); const out = [];
    for (let i = 1; i < n; i++) for (const e of ents) out.push(sk.add(transformed(e, (p) => [p[0] + i * dx, p[1] + i * dy])));
    sk._reg = null; return out;
  };
  /* Pattern feature: a linear pattern that stays live. P = {id, src: [entity ids], n (count incl. the source),
     dir: unit vector, d: spacing (m), nExpr?, dExpr? (expressions of the design variables, constraints.js), def}.
     The copies are ordinary entities tagged pat/patI/patSrc; they are rebuilt from the source after every relation
     solve, so dimensions on the source and the variables n, spacing move every copy. */
  FS.addPatternFeature = function (sk, ents, n, dx, dy) {
    n = count(n, 2, "Count"); const d = Math.hypot(dx, dy); if (!(d > 0)) throw new Error("Enter a spacing");
    ents = ents.filter((e) => !e.pat); if (!ents.length) throw new Error("Select the edges to repeat (not pattern copies)");
    sk.patterns = sk.patterns || [];
    const id = sk.patterns.reduce((m, P) => Math.max(m, P.id), 0) + 1;
    const P = { id, src: ents.map((e) => e.id), n, dir: [dx / d, dy / d], d };
    sk.patterns.push(P); FS.regenPatterns(sk);
    return sk.entities.filter((e) => e.pat === id);
  };
  FS.regenPatterns = function (sk) {
    const pats = sk.patterns || []; let changed = false;
    // copies of a pattern that no longer exists go
    const live = new Set(pats.map((P) => P.id));
    if (sk.entities.some((e) => e.pat && !live.has(e.pat))) { sk.entities = sk.entities.filter((e) => !e.pat || live.has(e.pat)); changed = true; }
    for (const P of pats) {
      const srcs = P.src.map((id) => sk.byId(id)).filter((e) => e && !e.pat), old = sk.entities.filter((e) => e.pat === P.id);
      const want = [];
      for (let i = 1; i < (P.n || 1); i++) for (const e of srcs) { const ox = i * P.d * P.dir[0], oy = i * P.d * P.dir[1]; want.push({ i, src: e, c: transformed(e, (p) => [p[0] + ox, p[1] + oy]) }); }
      const key = (e) => JSON.stringify(Object.assign(e.toJSON(), { bc: undefined, h: undefined }));
      if (old.length === want.length && old.every((e, k) => e.patI === want[k].i && e.patSrc === want[k].src.id && key(e) === key(want[k].c))) {
        old.forEach((e, k) => { e.bc = JSON.parse(JSON.stringify(want[k].src.bc)); e.h = want[k].src.h; });   // boundary conditions follow the source
        continue;
      }
      // keep ids where the copy still exists (meshes, labels and interfaces refer to ids), add or drop the rest
      const byKey = new Map(old.map((e) => [e.patI + ":" + e.patSrc, e])), keep = new Set();
      for (const w of want) {
        const o = byKey.get(w.i + ":" + w.src.id), c = w.c;
        if (o) { c.id = o.id; keep.add(o); const at = sk.entities.indexOf(o); sk.entities[at] = c; } else sk.add(c);
        c.pat = P.id; c.patI = w.i; c.patSrc = w.src.id; if (w.src.construction) c.construction = true;
      }
      sk.entities = sk.entities.filter((e) => e.pat !== P.id || !old.includes(e) || keep.has(e));
      const ids = new Set(sk.entities.map((e) => e.id));
      sk.rel = (sk.rel || []).filter((r) => FS.relationEntities(r).every((id) => ids.has(id)));
      changed = true;
    }
    if (changed) sk._reg = null;
    return changed;
  };
  // turn a pattern feature into plain edges (they stop following the source)
  FS.dissolvePattern = function (sk, P) { for (const e of sk.entities) if (e.pat === P.id) { delete e.pat; delete e.patI; delete e.patSrc; } sk.patterns = (sk.patterns || []).filter((x) => x !== P); };
  FS.deletePattern = function (sk, P) { sk.patterns = (sk.patterns || []).filter((x) => x !== P); FS.regenPatterns(sk); };
  /* n instances spread over `total` radians about centre c (full circle: equal spacing without overlap) */
  FS.circularPattern = function (sk, ents, n, c, total) {
    n = count(n, 2, "Count"); const out = [], full = Math.abs(Math.abs(total) - TAU) < 1e-9, step = total / (full ? n : Math.max(1, n - 1));
    for (let i = 1; i < n; i++) {
      const a = i * step, cs = Math.cos(a), sn = Math.sin(a);
      for (const e of ents) out.push(sk.add(transformed(e, (p) => [c[0] + cs * (p[0] - c[0]) - sn * (p[1] - c[1]), c[1] + sn * (p[0] - c[0]) + cs * (p[1] - c[1])])));
    }
    sk._reg = null; return out;
  };
  /* offset copy: lines move sideways by d (positive = left of p0 -> p1), arcs and circles change radius */
  FS.offset = function (sk, e, d) {
    let n;
    if (e.kind === "line") { const dx = e.p1[0] - e.p0[0], dy = e.p1[1] - e.p0[1], L = Math.hypot(dx, dy), nx = -dy / L * d, ny = dx / L * d; n = new FS.Line([e.p0[0] + nx, e.p0[1] + ny], [e.p1[0] + nx, e.p1[1] + ny]); }
    else if (e.kind === "spline") n = e.offsetBy(d);
    else { const r = e.r + d; if (!(r > 0)) throw new Error("Offset makes the radius negative"); n = e.kind === "circle" ? new FS.Circle(e.c, r) : new FS.Arc(e.c, r, e.a0, e.sweep); }
    copyProps(e, n); sk.add(n); sk._reg = null; return n;
  };

  // ------------------------------------------------------------ primitives
  FS.polygonShape = function (sk, c, R, n, rot) {
    n = count(n, 3, "Sides"); const P = []; for (let i = 0; i < n; i++) { const a = (rot || 0) + TAU * i / n + Math.PI / 2; P.push([c[0] + R * Math.cos(a), c[1] + R * Math.sin(a)]); }
    return P.map((p, i) => sk.add(new FS.Line(p, P[(i + 1) % n])));
  };
  /* ---- extend, split, move / copy / rotate / scale ---- */
  // nearest entity to (x, y) within maxDist (construction included)
  function nearestEntity(sk, x, y, maxDist, kinds) {
    let best = null, bd = maxDist;
    for (const e of sk.entities) { if (kinds && !kinds.includes(e.kind)) continue; const q = e.project([x, y]).pt, d = Math.hypot(q[0] - x, q[1] - y); if (d < bd) { bd = d; best = e; } }
    return best;
  }
  // first crossing (smallest t > 0) of the ray p + t·u with the other entities
  function rayHit(sk, skip, p, u) {
    let best = Infinity; const eps = 1e-9 * sk.scale();
    for (const e of sk.entities) {
      if (e === skip) continue;
      if (e.kind === "line") {
        const d = [e.p1[0] - e.p0[0], e.p1[1] - e.p0[1]], den = u[0] * d[1] - u[1] * d[0];
        if (Math.abs(den) < 1e-15) continue;
        const w = [e.p0[0] - p[0], e.p0[1] - p[1]], t = (w[0] * d[1] - w[1] * d[0]) / den, s = (w[0] * u[1] - w[1] * u[0]) / den;
        if (t > eps && s >= -1e-9 && s <= 1 + 1e-9) best = Math.min(best, t);
      } else if (e.kind === "spline") {
        const far = 4 * sk.scale(), ray = new FS.Line(p, [p[0] + far * u[0], p[1] + far * u[1]]);
        for (const q of FS.curveCrossings(ray, e, eps)) { const t = (q[0] - p[0]) * u[0] + (q[1] - p[1]) * u[1]; if (t > eps) best = Math.min(best, t); }
      } else {
        const w = [p[0] - e.c[0], p[1] - e.c[1]], b = w[0] * u[0] + w[1] * u[1], c = w[0] * w[0] + w[1] * w[1] - e.r * e.r, D = b * b - c;
        if (D < 0) continue;
        for (const t of [-b - Math.sqrt(D), -b + Math.sqrt(D)]) {
          if (!(t > eps)) continue;
          const q = [p[0] + t * u[0], p[1] + t * u[1]];
          if (e.kind === "arc") { const pr = e.project(q); if (Math.hypot(pr.pt[0] - q[0], pr.pt[1] - q[1]) > 1e-7 * sk.scale()) continue; }
          best = Math.min(best, t);
        }
      }
    }
    return best;
  }
  /* Extend: lengthen the line nearest (x, y), at its end closest to the tap, up to the first entity it meets */
  FS.extendAt = function (sk, x, y, maxDist) {
    const e = nearestEntity(sk, x, y, maxDist, ["line"]); if (!e) return null;
    const end = Math.hypot(x - e.p1[0], y - e.p1[1]) < Math.hypot(x - e.p0[0], y - e.p0[1]) ? "p1" : "p0";
    const p = e[end], q = end === "p1" ? e.p0 : e.p1, L = Math.hypot(p[0] - q[0], p[1] - q[1]), u = [(p[0] - q[0]) / L, (p[1] - q[1]) / L];
    const t = rayHit(sk, e, p, u);
    if (!isFinite(t)) throw new Error("Nothing to extend to in that direction");
    e[end] = [p[0] + t * u[0], p[1] + t * u[1]]; sk._reg = null;
    return { e, end, by: t };
  };
  /* Split: cut the entity nearest (x, y) into two at that point (a circle into two arcs, at the point and opposite) */
  FS.splitAt = function (sk, x, y, maxDist) {
    const e = nearestEntity(sk, x, y, maxDist); if (!e) return null;
    const t = e.project([x, y]).t, idx = sk.entities.indexOf(e);
    if (!!e.endpoints() && (t < 1e-6 || t > 1 - 1e-6)) throw new Error("Tap away from the ends of the edge");
    const parts = !e.endpoints() ? [FS.subEntity(e, t, t + 0.5), FS.subEntity(e, t + 0.5, t + 1)] : [FS.subEntity(e, 0, t), FS.subEntity(e, t, 1)];
    sk.remove(e); for (const n of parts) sk.add(n);
    sk.entities = sk.entities.filter((z) => !parts.includes(z)); sk.entities.splice(Math.max(0, idx), 0, ...parts); sk._reg = null;
    return parts;
  };
  /* Move (dx, dy), rotate (angle about c) or scale (factor about c) entities in place; copies=n makes n moved copies instead */
  FS.transformEntities = function (sk, ents, kind, prm) {
    const c = prm.c || [0, 0], a = (prm.angle || 0), k = prm.factor || 1;
    const fOf = (i) => kind === "move" || kind === "copy" ? (p) => [p[0] + i * prm.dx, p[1] + i * prm.dy]
      : kind === "rotate" ? (p) => { const ca = Math.cos(a * i), sa = Math.sin(a * i), X = p[0] - c[0], Y = p[1] - c[1]; return [c[0] + ca * X - sa * Y, c[1] + sa * X + ca * Y]; }
      : (p) => [c[0] + Math.pow(k, i) * (p[0] - c[0]), c[1] + Math.pow(k, i) * (p[1] - c[1])];
    if (kind === "copy") { const out = [], nc = count(Math.max(1, prm.n || 1), 1, "Number of copies"); for (let i = 1; i <= nc; i++) for (const e of ents) out.push(sk.add(transformed(e, fOf(i), false))); sk._reg = null; return out; }
    const f = fOf(1);
    for (const e of ents) {
      if (e.kind === "line") { e.p0 = f(e.p0); e.p1 = f(e.p1); }
      else if (e.kind === "spline") { const m = e.mapped(f); e.pts = m.pts; e.tans = m.tans; e.eq = m.eq; }
      else { e.c = f(e.c); if (kind === "scale") e.r *= k; if (e.kind === "arc" && kind === "rotate") e.a0 += a; }
    }
    sk._reg = null; return ents;
  };

  FS.polylineShape = function (sk, P) { return P.map((p, i) => sk.add(new FS.Line(p, P[(i + 1) % P.length]))); };
  /* slot (stadium): straight length L between the two end-arc centres, width w, rotated by ang */
  FS.slotShape = function (sk, c, L, w, ang) {
    const r = w / 2, ux = Math.cos(ang || 0), uy = Math.sin(ang || 0), c1 = [c[0] - ux * L / 2, c[1] - uy * L / 2], c2 = [c[0] + ux * L / 2, c[1] + uy * L / 2];
    const n = [-uy * r, ux * r], a0 = Math.atan2(uy, ux);
    const l1 = sk.add(new FS.Line([c1[0] - n[0], c1[1] - n[1]], [c2[0] - n[0], c2[1] - n[1]]));
    const a1 = sk.add(new FS.Arc(c2, r, a0 - Math.PI / 2, Math.PI));
    const l2 = sk.add(new FS.Line([c2[0] + n[0], c2[1] + n[1]], [c1[0] + n[0], c1[1] + n[1]]));
    const a2 = sk.add(new FS.Arc(c1, r, a0 + Math.PI / 2, Math.PI));
    return [l1, a1, l2, a2];
  };
  FS.roundedRect = function (sk, x0, y0, x1, y1, r) {
    const ls = FS.rectangle(sk, x0, y0, x1, y1);
    if (r > 0) for (let i = 0; i < 4; i++) FS.fillet(sk, ls[i], ls[(i + 1) % 4], r);
    return ls;
  };
  /* A traced outline as the spline tool would draw it: split at sharp corners (turn above opt.corner degrees,
     default 60); each smooth run of 3 or more segments becomes one spline through the points, shorter runs stay
     straight lines. A closed outline with no corner becomes one closed spline. Returns the entities in order. */
  FS.smoothPath = function (sk, P, opt) {
    opt = opt || {}; const closed = !!opt.closed, n = P.length, lim = (opt.corner != null ? opt.corner : 60) * Math.PI / 180, out = [];
    const turn = (i) => { const a = P[(i - 1 + n) % n], b = P[i], c = P[(i + 1) % n], u = [b[0] - a[0], b[1] - a[1]], v = [c[0] - b[0], c[1] - b[1]];
      return Math.abs(Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1])); };
    const corner = (i) => (!closed && (i === 0 || i === n - 1)) || turn(i) > lim;
    // a run becomes one spline if it follows the points closely (within 5 % of a typical segment), else it is
    // split at its sharpest turn and each part is tried again
    const segd = (p, a, b) => { const d = [b[0] - a[0], b[1] - a[1]], L2 = d[0] * d[0] + d[1] * d[1] || 1e-300, t = Math.max(0, Math.min(1, ((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1]) / L2)); return Math.hypot(p[0] - a[0] - t * d[0], p[1] - a[1] - t * d[1]); };
    const bend = (R, i) => { const a = R[i - 1], b = R[i], c = R[i + 1], u = [b[0] - a[0], b[1] - a[1]], v = [c[0] - b[0], c[1] - b[1]]; return Math.abs(Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1])); };
    const fit = (R) => {
      if (R.length < 3) { for (let j = 0; j + 1 < R.length; j++) out.push(sk.add(new FS.Line(R[j], R[j + 1]))); return; }
      const sp = new FS.Spline(R), segs = []; for (let j = 0; j + 1 < R.length; j++) segs.push(Math.hypot(R[j + 1][0] - R[j][0], R[j + 1][1] - R[j][1]));
      const tol = Math.min(0.05 * segs.slice().sort((x, y) => x - y)[segs.length >> 1], opt.tol || Infinity); let dev = 0;
      for (let q = 0, N = 30 * (R.length - 1); q <= N && dev <= tol; q++) { const pt = sp.point(q / N); let d = Infinity; for (let j = 0; j + 1 < R.length; j++) d = Math.min(d, segd(pt, R[j], R[j + 1])); dev = Math.max(dev, d); }
      if (dev <= tol) { out.push(sk.add(sp)); return; }
      let k = 1; for (let j = 2; j < R.length - 1; j++) if (bend(R, j) > bend(R, k)) k = j; if (R.length === 3) { for (let j = 0; j < 2; j++) out.push(sk.add(new FS.Line(R[j], R[j + 1]))); return; }
      fit(R.slice(0, k + 1)); fit(R.slice(k));
    };
    const cs = []; for (let i = 0; i < n; i++) if (corner(i)) cs.push(i);
    if (closed && !cs.length) { let k = 0; for (let i = 1; i < n; i++) if (turn(i) > turn(k)) k = i; cs.push(k); }   // a smooth loop starts at its sharpest point
    const start = cs[0], end = closed ? start + n : n - 1;
    let i0 = start;
    for (let i = start + 1; i <= end; i++) {
      if (!corner(i % n) && i < end) continue;
      const run = []; for (let j = i0; j <= i; j++) run.push(P[j % n]);
      fit(run);
      i0 = i;
    }
    return out;
  };
})(FS);
if (typeof module !== "undefined") module.exports = FS;
