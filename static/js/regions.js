/* Copyright (c) 2026 Ryan Liu. All rights reserved. Multiphysics Studio Student - proprietary; see LICENSE.md.
   Copying, redistributing or reselling this file or the app is prohibited without written permission. */
/* regions.js - planar arrangement of the sketch -> closed areas (faces) with materials.
   1. intersect all entities (line/line, line/circle, circle/circle, endpoints lying on other edges)
   2. split entities into pieces between those points; merge coincident vertices
   3. drop dangling pieces (open ends), sort the edges around every vertex by angle
   4. trace half-edge cycles: counter-clockwise cycles bound a face, clockwise cycles are the
      outer boundary of a connected group and become a hole of the smallest face enclosing them
   5. each face gets an interior point, a nesting depth and a material: the user's assignment
      (a seed point inside the face) or the default (depth 0 -> outer default, deeper -> inner default)
   A point is located by casting a ray to +x: the first piece hit and its direction give the face. */
var FS = (typeof FS !== "undefined") ? FS : {};
(function (FS) {
  "use strict";
  const TAU = 2 * Math.PI;
  const geo = (e) => e.kind === "line" ? { L: [e.p0, e.p1] } : { C: [e.c, e.r] };

  function interLL(a, b, c, d) {
    const r = [b[0] - a[0], b[1] - a[1]], s = [d[0] - c[0], d[1] - c[1]], den = r[0] * s[1] - r[1] * s[0];
    if (Math.abs(den) < 1e-300) return [];
    const t = ((c[0] - a[0]) * s[1] - (c[1] - a[1]) * s[0]) / den;
    return [[a[0] + t * r[0], a[1] + t * r[1]]];
  }
  function interLC(a, b, c, R) {
    const d = [b[0] - a[0], b[1] - a[1]], f = [a[0] - c[0], a[1] - c[1]];
    const A = d[0] * d[0] + d[1] * d[1], B = 2 * (f[0] * d[0] + f[1] * d[1]), Cc = f[0] * f[0] + f[1] * f[1] - R * R;
    let disc = B * B - 4 * A * Cc; if (A === 0) return [];
    if (disc < -1e-12 * B * B) return [];
    disc = Math.sqrt(Math.max(0, disc));
    return [(-B - disc) / (2 * A), (-B + disc) / (2 * A)].map((t) => [a[0] + t * d[0], a[1] + t * d[1]]);
  }
  function interCC(c1, r1, c2, r2) {
    const dx = c2[0] - c1[0], dy = c2[1] - c1[1], d = Math.hypot(dx, dy);
    if (d < 1e-300 || d > r1 + r2 + 1e-12 * (r1 + r2) || d < Math.abs(r1 - r2) - 1e-12 * (r1 + r2)) return [];
    const a = (r1 * r1 - r2 * r2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, r1 * r1 - a * a));
    const mx = c1[0] + a * dx / d, my = c1[1] + a * dy / d;
    return [[mx + h * dy / d, my - h * dx / d], [mx - h * dy / d, my + h * dx / d]];
  }
  /* intersections involving a spline: cross the two curves' polylines, then polish each crossing with Newton
     on (ta, tb): A(ta) = B(tb) */
  function samplePoly(e) {
    if (e.kind === "spline") return e.poly();
    const n = e.kind === "line" ? 1 : Math.max(16, Math.ceil(128 * (e.kind === "circle" ? 1 : Math.abs(e.sweep) / TAU)));
    const out = []; for (let k = 0; k <= n; k++) { const p = e.point(k / n); out.push([p[0], p[1], k / n]); } return out;
  }
  function interCurves(A, B, tol) {
    const PA = samplePoly(A), PB = samplePoly(B), out = [];
    const bb = (P) => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const p of P) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); } return [x0 - tol, y0 - tol, x1 + tol, y1 + tol]; };
    const ba = bb(PA), bB = bb(PB); if (ba[0] > bB[2] || bB[0] > ba[2] || ba[1] > bB[3] || bB[1] > ba[3]) return out;
    const open = (e) => !!e.endpoints(), clampT = (e, t) => open(e) ? Math.min(1, Math.max(0, t)) : t;
    for (let i = 0; i + 1 < PA.length; i++) {
      const a = PA[i], b = PA[i + 1], sx0 = Math.min(a[0], b[0]) - tol, sx1 = Math.max(a[0], b[0]) + tol, sy0 = Math.min(a[1], b[1]) - tol, sy1 = Math.max(a[1], b[1]) + tol;
      for (let j = 0; j + 1 < PB.length; j++) {
        const c = PB[j], d = PB[j + 1];
        if (Math.max(c[0], d[0]) < sx0 || Math.min(c[0], d[0]) > sx1 || Math.max(c[1], d[1]) < sy0 || Math.min(c[1], d[1]) > sy1) continue;
        const r = [b[0] - a[0], b[1] - a[1]], q = [d[0] - c[0], d[1] - c[1]], den = r[0] * q[1] - r[1] * q[0];
        if (Math.abs(den) < 1e-300) continue;
        const u = ((c[0] - a[0]) * q[1] - (c[1] - a[1]) * q[0]) / den, v = ((c[0] - a[0]) * r[1] - (c[1] - a[1]) * r[0]) / den;
        if (u < -1e-9 || u > 1 + 1e-9 || v < -1e-9 || v > 1 + 1e-9) continue;
        let ta = a[2] + u * (b[2] - a[2]), tb = c[2] + v * (d[2] - c[2]);
        for (let it = 0; it < 30; it++) {           // Newton with a numerical Jacobian
          const pa = A.point(ta), pb = B.point(tb), F0 = pa[0] - pb[0], F1 = pa[1] - pb[1];
          if (Math.hypot(F0, F1) < tol * 1e-4) break;
          const h = 1e-7, qa = A.point(ta + (open(A) && ta + h > 1 ? -h : h)), qb = B.point(tb + (open(B) && tb + h > 1 ? -h : h)), sa = open(A) && ta + h > 1 ? -h : h, sb = open(B) && tb + h > 1 ? -h : h;
          const J00 = (qa[0] - pa[0]) / sa, J10 = (qa[1] - pa[1]) / sa, J01 = -(qb[0] - pb[0]) / sb, J11 = -(qb[1] - pb[1]) / sb, D = J00 * J11 - J01 * J10;
          if (Math.abs(D) < 1e-300) break;
          ta = clampT(A, ta - (F0 * J11 - J01 * F1) / D); tb = clampT(B, tb - (J00 * F1 - J10 * F0) / D);
        }
        const p = A.point(ta); out.push(p);
      }
    }
    return out;
  }
  FS.curveCrossings = (A, B, tol) => interCurves(A, B, tol);
  function polyArea(P) { let s = 0; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; }
  function inPoly(P, x, y) { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const a = P[i], b = P[j]; if ((a[1] > y) !== (b[1] > y) && x < a[0] + (y - a[1]) * (b[0] - a[0]) / (b[1] - a[1])) c = !c; } return c; }

  function arrangement(sk) {
    const ents = sk.entities.filter((e) => !e.construction), scale = sk.scale(), tolV = 1e-7 * scale, tolOn = 1e-6 * scale;   // construction lines bound nothing
    const splits = ents.map(() => []);
    const addSplit = (i, p) => { const pr = ents[i].project(p); if (Math.hypot(pr.pt[0] - p[0], pr.pt[1] - p[1]) <= tolOn) splits[i].push(pr.t); };
    for (let i = 0; i < ents.length; i++) for (let j = i + 1; j < ents.length; j++) {
      let P;
      if (ents[i].kind === "spline" || ents[j].kind === "spline") P = interCurves(ents[i], ents[j], tolOn);
      else { const A = geo(ents[i]), B = geo(ents[j]);
      if (A.L && B.L) P = interLL(A.L[0], A.L[1], B.L[0], B.L[1]);
      else if (A.L) P = interLC(A.L[0], A.L[1], B.C[0], B.C[1]);
      else if (B.L) P = interLC(B.L[0], B.L[1], A.C[0], A.C[1]);
      else P = interCC(A.C[0], A.C[1], B.C[0], B.C[1]); }
      for (const p of P) {
        const pa = ents[i].project(p), pb = ents[j].project(p);
        if (Math.hypot(pa.pt[0] - p[0], pa.pt[1] - p[1]) <= tolOn && Math.hypot(pb.pt[0] - p[0], pb.pt[1] - p[1]) <= tolOn) { splits[i].push(pa.t); splits[j].push(pb.t); }
      }
    }
    // endpoints lying on other entities (T-junctions, collinear overlaps)
    for (let i = 0; i < ents.length; i++) { const ep = ents[i].endpoints(); if (!ep) continue; for (const p of ep) for (let j = 0; j < ents.length; j++) if (j !== i) addSplit(j, p); }
    // ---- pieces
    const verts = [], vgrid = new Map(), cell = Math.max(tolV * 10, 1e-300);
    const vid = (p) => {
      const gx = Math.floor(p[0] / cell), gy = Math.floor(p[1] / cell);
      for (let ix = gx - 1; ix <= gx + 1; ix++) for (let iy = gy - 1; iy <= gy + 1; iy++) {
        const L = vgrid.get(ix + "," + iy); if (L) for (const k of L) if (Math.hypot(verts[k][0] - p[0], verts[k][1] - p[1]) <= tolV * 10) return k;
      }
      verts.push(p); const key = gx + "," + gy; if (!vgrid.has(key)) vgrid.set(key, []); vgrid.get(key).push(verts.length - 1); return verts.length - 1;
    };
    let pieces = [];
    ents.forEach((e, i) => {
      const closed = !e.endpoints();
      let ts = splits[i].map((t) => closed ? ((t % 1) + 1) % 1 : Math.min(1, Math.max(0, t)));
      if (!closed) ts.push(0, 1);
      ts.sort((a, b) => a - b);
      const L = e.length(), u = [];
      for (const t of ts) if (!u.length || (t - u[u.length - 1]) * L > tolV * 10) u.push(t);
      if (closed) {
        if (u.length > 1 && (1 + u[0] - u[u.length - 1]) * L <= tolV * 10) u.pop();
        if (u.length === 0) u.push(0, 0.5); else if (u.length === 1) u.push(u[0] + 0.5);
        u.sort((a, b) => a - b);
        for (let k = 0; k < u.length; k++) pieces.push({ e, t0: u[k], t1: k + 1 < u.length ? u[k + 1] : u[0] + 1 });
      } else for (let k = 0; k + 1 < u.length; k++) pieces.push({ e, t0: u[k], t1: u[k + 1] });
    });
    for (const p of pieces) { p.a = vid(p.e.point(p.t0)); p.b = vid(p.e.point(p.t1)); p.mid = p.e.point(0.5 * (p.t0 + p.t1)); }
    pieces = pieces.filter((p) => p.a !== p.b || p.e.kind !== "line");
    // remove duplicates (same ends, same midpoint)
    const seen = new Map();
    pieces = pieces.filter((p) => { const k = Math.min(p.a, p.b) + ":" + Math.max(p.a, p.b) + ":" + Math.round(p.mid[0] / (tolOn * 10)) + ":" + Math.round(p.mid[1] / (tolOn * 10)); if (seen.has(k)) return false; seen.set(k, 1); return true; });
    // ---- prune dangling pieces
    const dangling = [];
    for (;;) {
      const deg = new Map(); for (const p of pieces) { deg.set(p.a, (deg.get(p.a) || 0) + 1); deg.set(p.b, (deg.get(p.b) || 0) + 1); }
      const keep = pieces.filter((p) => deg.get(p.a) > 1 && deg.get(p.b) > 1);
      if (keep.length === pieces.length) break;
      for (const p of pieces) if (!keep.includes(p)) dangling.push(p);
      pieces = keep;
    }
    pieces.forEach((p, i) => { p.id = i; });
    // ---- half edges sorted around vertices
    const nh = 2 * pieces.length, out = new Map(), ang = new Float64Array(nh);
    const pointAt = (h, f) => { const p = pieces[h >> 1]; const t = (h & 1) ? p.t1 - f * (p.t1 - p.t0) : p.t0 + f * (p.t1 - p.t0); return p.e.point(t); };
    const orig = (h) => (h & 1) ? pieces[h >> 1].b : pieces[h >> 1].a;
    for (let h = 0; h < nh; h++) {
      const o = verts[orig(h)], q = pointAt(h, pieces[h >> 1].e.kind === "line" ? 0.5 : 1e-3);
      ang[h] = Math.atan2(q[1] - o[1], q[0] - o[0]);
      const v = orig(h); if (!out.has(v)) out.set(v, []); out.get(v).push(h);
    }
    for (const L of out.values()) L.sort((x, y) => ang[x] - ang[y]);
    const next = new Int32Array(nh);
    for (let h = 0; h < nh; h++) {
      const tw = h ^ 1, L = out.get(orig(tw)), i = L.indexOf(tw);
      next[h] = L[(i - 1 + L.length) % L.length];            // clockwise neighbour of the twin: face on the left
    }
    // ---- cycles
    const cyc = new Int32Array(nh).fill(-1), cycles = [];
    const sampleHalf = (h, P) => { const p = pieces[h >> 1], n = p.e.kind === "line" ? 1 : Math.max(4, Math.ceil(96 * Math.abs(p.t1 - p.t0) * (p.e.kind === "circle" ? 1 : Math.abs(p.e.sweep) / TAU))); for (let k = 0; k < n; k++) P.push(pointAt(h, k / n)); };
    for (let h = 0; h < nh; h++) {
      if (cyc[h] >= 0) continue;
      const hs = [], P = []; let g = h, guard = 0;
      while (cyc[g] < 0 && guard++ < nh + 2) { cyc[g] = cycles.length; hs.push(g); sampleHalf(g, P); g = next[g]; }
      cycles.push({ hs, poly: P, area: polyArea(P) });
    }
    // connected components of pieces (for hole placement)
    const comp = new Int32Array(verts.length).fill(-1); let nc = 0;
    const adjV = new Map(); for (const p of pieces) { for (const [x, y] of [[p.a, p.b], [p.b, p.a]]) { if (!adjV.has(x)) adjV.set(x, []); adjV.get(x).push(y); } }
    for (const v of adjV.keys()) { if (comp[v] >= 0) continue; const st = [v]; comp[v] = nc; while (st.length) { const x = st.pop(); for (const y of adjV.get(x)) if (comp[y] < 0) { comp[y] = nc; st.push(y); } } nc++; }
    const cycComp = (c) => comp[orig(c.hs[0])];
    const faces = [];
    cycles.forEach((c, i) => { if (c.area > 0) { c.face = faces.length; faces.push({ cyc: i, outer: c.poly, holes: [], area: c.area, comp: cycComp(c), ents: [...new Set(c.hs.map((h) => pieces[h >> 1].e.id))] }); } });
    for (const c of cycles) {
      if (c.area > 0) continue;
      const p0 = c.poly[0], cc = cycComp(c);
      let best = -1, ba = Infinity;
      faces.forEach((f, i) => { if (f.comp !== cc && f.area < ba && inPoly(f.outer, p0[0], p0[1])) { best = i; ba = f.area; } });
      c.face = best;                                            // -1: unbounded outside
      if (best >= 0) { faces[best].holes.push(c.poly); faces[best].area -= Math.abs(c.area); }
    }
    // ---- interior point, depth
    faces.forEach((f, i) => {
      f.id = i;
      const polys = [f.outer].concat(f.holes);
      let lo = Infinity, hi = -Infinity; for (const q of f.outer) { lo = Math.min(lo, q[1]); hi = Math.max(hi, q[1]); }
      let bestW = -1, pt = f.outer[0];
      for (let k = 1; k < 16; k++) {
        const y = lo + (hi - lo) * (k / 16 + 0.0137), xs = [];
        for (const P of polys) for (let a = 0, b = P.length - 1; a < P.length; b = a++) { const A = P[a], B = P[b]; if ((A[1] > y) !== (B[1] > y)) xs.push(A[0] + (y - A[1]) * (B[0] - A[0]) / (B[1] - A[1])); }
        xs.sort((u, v) => u - v);
        for (let j = 0; j + 1 < xs.length; j += 2) if (xs[j + 1] - xs[j] > bestW) { bestW = xs[j + 1] - xs[j]; pt = [(xs[j] + xs[j + 1]) / 2, y]; }
      }
      f.pt = pt;
    });
    faces.forEach((f) => { f.depth = faces.filter((g) => g !== f && g.comp !== f.comp && inPoly(g.outer, f.pt[0], f.pt[1])).length; });
    // ---- piece sides
    const leftOf = (h) => cycles[cyc[h]].face;
    for (const p of pieces) { p.left = leftOf(2 * p.id); p.right = leftOf(2 * p.id + 1); }
    return { verts, pieces, faces, dangling, cycles };
  }

  class Locator {      // face lookup: ray to +x, first piece crossing decides
    constructor(arr) {
      const segs = [];
      for (const p of arr.pieces) {
        const n = p.e.kind === "line" ? 1 : Math.max(8, Math.ceil(96 * Math.abs(p.t1 - p.t0) * (p.e.kind === "circle" ? 1 : Math.abs(p.e.sweep) / TAU)));
        let a = p.e.point(p.t0);
        for (let k = 1; k <= n; k++) { const b = p.e.point(p.t0 + (p.t1 - p.t0) * k / n); segs.push([a[0], a[1], b[0], b[1], p.left, p.right]); a = b; }
      }
      let ylo = Infinity, yhi = -Infinity; for (const s of segs) { ylo = Math.min(ylo, s[1], s[3]); yhi = Math.max(yhi, s[1], s[3]); }
      this.ylo = ylo; this.yhi = yhi; this.nb = Math.max(1, Math.min(1024, Math.ceil(segs.length / 3)));
      this.bh = ((yhi - ylo) || 1) / this.nb; this.bands = Array.from({ length: this.nb }, () => []);
      for (const s of segs) { const i0 = Math.max(0, Math.floor((Math.min(s[1], s[3]) - ylo) / this.bh)), i1 = Math.min(this.nb - 1, Math.floor((Math.max(s[1], s[3]) - ylo) / this.bh)); for (let i = i0; i <= i1; i++) this.bands[i].push(s); }
      this.segs = segs;
    }
    face(x, y) {
      if (!(y >= this.ylo && y <= this.yhi)) return -1;
      const band = this.bands[Math.min(this.nb - 1, Math.max(0, Math.floor((y - this.ylo) / this.bh)))];
      let bx = Infinity, f = -1;
      for (const s of band) {
        const y0 = s[1], y1 = s[3];
        if ((y0 > y) === (y1 > y)) continue;
        const xc = s[0] + (y - y0) * (s[2] - s[0]) / (y1 - y0);
        if (xc > x && xc < bx) { bx = xc; f = y1 > y0 ? s[4] : s[5]; }
      }
      return f;
    }
  }

  /* materials of the faces: user assignments (seed points) first, then defaults by depth */
  FS.defaultRegionDefaults = () => ({ outer: FS.matCopy(FS.matById("air")), inner: FS.matCopy(FS.matById("al")) });
  FS.regions = function (sk) {
    const key = JSON.stringify([sk.entities.map((e) => e.toJSON()), sk.regions, sk.regionDefaults, sk.ifaces, sk.patterns]);
    if (sk._reg && sk._reg.key === key) return sk._reg;
    const arr = arrangement(sk), loc = new Locator(arr);
    const D = sk.regionDefaults || FS.defaultRegionDefaults();
    for (const f of arr.faces) { f.mat = f.depth % 2 === 0 ? D.outer : D.inner; f.q = +(sk.physics && sk.physics.Q) || 0; f.assigned = -1; }
    (sk.regions || []).forEach((r, i) => { const fi = loc.face(r.seed[0], r.seed[1]); if (fi >= 0) { const f = arr.faces[fi]; f.mat = r.mat; f.q = +r.q || 0; f.assigned = i; } });
    // a region in a face bounded by a pattern's source edges (and none of its copies) repeats along the pattern
    for (const P of sk.patterns || []) {
      if (!(P.n > 1)) continue;
      const src = new Set(P.src), cop = new Set(sk.entities.filter((e) => e.pat === P.id).map((e) => e.id));
      (sk.regions || []).forEach((r, i) => {
        const fi = loc.face(r.seed[0], r.seed[1]); if (fi < 0) return;
        const ents = arr.faces[fi].ents || []; if (!ents.some((id) => src.has(id)) || ents.some((id) => cop.has(id))) return;
        for (let k = 1; k < P.n; k++) {
          const fj = loc.face(r.seed[0] + k * P.d * P.dir[0], r.seed[1] + k * P.d * P.dir[1]);
          if (fj >= 0 && arr.faces[fj].assigned < 0) { const f = arr.faces[fj]; f.mat = r.mat; f.q = +r.q || 0; f.assigned = i; }
        }
      });
    }
    arr.faces.forEach((f) => { f.kind = f.mat && f.mat.kind ? f.mat.kind : "fluid"; });
    const kindOf = (fi) => fi < 0 ? "void" : arr.faces[fi].kind;
    for (const p of arr.pieces) {
      const L = kindOf(p.left), R = kindOf(p.right);
      p.role = L === "void" && R === "void" ? "none" : L === "void" || R === "void" ? "boundary" : (L === "fluid" && R === "fluid" ? (arr.faces[p.left].mat.id === arr.faces[p.right].mat.id && arr.faces[p.left].mat.name === arr.faces[p.right].mat.name && !(sk.ifaces && sk.ifaces[p.e.id]) ? "same" : "ff") : (L === "solid" && R === "solid" ? "ss" : "fs"));
      p.iface = p.role === "ff" ? ((sk.ifaces && sk.ifaces[p.e.id]) || null) : null;   // fluid|fluid: "wall" or "open" (asked per interface)
    }
    sk._reg = Object.assign(arr, { key, loc, face: (x, y) => loc.face(x, y) });
    return sk._reg;
  };

  /* Region seeds follow their faces when dimensions move the geometry. A face is known by the entities that bound it;
     after the change each seed that left its face moves to a deep interior point of the face with the most similar
     boundary (Jaccard ≥ 0.5). Returns the number of seeds moved. */
  FS.regionsFollow = function (sk, change) {
    const before = (sk.regions || []).map((r) => { try { const R = FS.regions(sk), fi = R.face(r.seed[0], r.seed[1]); return fi >= 0 ? R.faces[fi].ents : null; } catch (e) { return null; } });
    const out = change();
    sk._reg = null; let moved = 0;
    if (!(sk.regions || []).length) return out;
    let R; try { R = FS.regions(sk); } catch (e) { return out; }
    const sim = (a, b) => { const B = new Set(b); let n = 0; for (const x of a) if (B.has(x)) n++; return n / (a.length + b.length - n || 1); };
    sk.regions.forEach((r, i) => {
      const sig = before[i]; if (!sig) return;
      const fi = R.face(r.seed[0], r.seed[1]);
      if (fi >= 0 && sim(sig, R.faces[fi].ents) >= 0.999) return;
      let best = -1, bs = 0.5;
      R.faces.forEach((f, j) => { const v = sim(sig, f.ents); if (v > bs + 1e-9 || (best < 0 && v >= bs)) { bs = v; best = j; } });
      if (best < 0) return;
      const p = facePoint(R, best); if (p) { r.seed = p; moved++; }
    });
    if (moved) sk._reg = null;
    return out;
  };
  // a point well inside face fi (largest distance to its outline on a 24×24 grid, refined once)
  function facePoint(R, fi) {
    const f = R.faces[fi], P = f.outer; let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [x, y] of P) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    const polys = [P].concat(f.holes || []).map((h) => h.poly || h);
    const dist = (x, y) => { let d = Infinity; for (const Q of polys) for (let k = 0; k < Q.length; k++) { const a = Q[k], b = Q[(k + 1) % Q.length], ex = b[0] - a[0], ey = b[1] - a[1], L = ex * ex + ey * ey || 1e-300, t = Math.max(0, Math.min(1, ((x - a[0]) * ex + (y - a[1]) * ey) / L)); d = Math.min(d, Math.hypot(x - a[0] - t * ex, y - a[1] - t * ey)); } return d; };
    let best = null, bd = -1;
    const scan = (cx0, cy0, cx1, cy1, n) => { for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) { const x = cx0 + (cx1 - cx0) * (i + 0.5) / (n + 1), y = cy0 + (cy1 - cy0) * (j + 0.5) / (n + 1); if (R.face(x, y) !== fi) continue; const d = dist(x, y); if (d > bd) { bd = d; best = [x, y]; } } };
    scan(x0, y0, x1, y1, 24);
    if (best) { const hx = (x1 - x0) / 25, hy = (y1 - y0) / 25; scan(best[0] - hx, best[1] - hy, best[0] + hx, best[1] + hy, 8); }
    return best;
  }
  FS.inPoly = inPoly; FS.polyArea = polyArea;
})(FS);
if (typeof module !== "undefined") module.exports = FS;
