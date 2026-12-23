/* Copyright (c) 2026 Ryan Liu. All rights reserved. Multiphysics Studio Student - proprietary; see LICENSE.md.
   Copying, redistributing or reselling this file or the app is prohibited without written permission. */
/* constraints.js - persistent sketch relations and dimensions (SolidWorks style)
   Unknowns: the entity parameters (line x0 y0 x1 y1; circle cx cy r; arc cx cy r a0 sweep).
   Points:   line p0 p1 · arc c s(start) t(end) · circle c.
   Relations (sk.rel): {type, a, b, pa:{e,k}, pb:{e,k}, v}
     horizontal, vertical (line or two points) · parallel, perpendicular, collinear (2 lines) ·
     coincident (2 points) · onEntity (point, entity) · midpoint (point, line) · tangent (line|arc|circle, arc|circle) ·
     concentric, equal (2 lines, or 2 arcs/circles) · fix (point or entity) ·
     dimensions: length (line), radius, diameter (arc/circle), distance (2 points, or point/line, or 2 parallel lines), angle (2 lines, deg).
   Connectivity is kept automatically: endpoints that coincide stay together, endpoints lying on an edge stay on it.
   Solve: damped Gauss-Newton (Levenberg-Marquardt) on  sum w r^2 + eps |x - x0|^2  (relations weight 1, closeness 1e-8),
   numerical Jacobian. A drag adds a soft target for one point. */
var FS = (typeof FS !== "undefined") ? FS : {};
(function (FS) {
  "use strict";
  const NP = { line: 4, circle: 3, arc: 5 };
  const getP = (e) => e.kind === "spline" ? e.params() : e.kind === "line" ? [e.p0[0], e.p0[1], e.p1[0], e.p1[1]] : e.kind === "circle" ? [e.c[0], e.c[1], e.r] : [e.c[0], e.c[1], e.r, e.a0, e.sweep];
  const setP = (e, v) => { if (e.kind === "spline") { e.setParams(v); return; } if (e.kind === "line") { e.p0 = [v[0], v[1]]; e.p1 = [v[2], v[3]]; } else if (e.kind === "circle") { e.c = [v[0], v[1]]; e.r = Math.abs(v[2]); } else { e.c = [v[0], v[1]]; e.r = Math.abs(v[2]); e.a0 = v[3]; e.sweep = v[4]; } };
  const npOf = (e) => e.kind === "spline" ? e.params().length : NP[e.kind];
  // kind is a kind name, or the entity itself for a spline (its points depend on more than the parameters)
  function ptOf(kind, v, k) {
    if (kind && kind.kind === "spline") return kind.pointFrom(v, k);
    if (kind === "line") return k === "p1" ? [v[2], v[3]] : [v[0], v[1]];
    if (k === "c" || kind === "circle") return [v[0], v[1]];
    const a = k === "t" ? v[3] + v[4] : v[3]; return [v[0] + v[2] * Math.cos(a), v[1] + v[2] * Math.sin(a)];
  }
  FS.pointKeys = (e) => e.kind === "spline" ? e.pointKeys() : e.kind === "line" ? ["p0", "p1"] : e.kind === "arc" ? ["s", "t", "c"] : ["c"];
  FS.pointOf = (e, k) => ptOf(e.kind === "spline" ? e : e.kind, getP(e), k);
  FS.REL_NAMES = { horizontal: "Horizontal", vertical: "Vertical", parallel: "Parallel", perpendicular: "Perpendicular", collinear: "Collinear", coincident: "Coincident", onEntity: "On edge", midpoint: "Midpoint", tangent: "Tangent", concentric: "Concentric", equal: "Equal", fix: "Fixed", length: "Length", radius: "Radius", diameter: "Diameter", distance: "Distance", hdist: "Horizontal distance", vdist: "Vertical distance", angle: "Angle" };
  FS.REL_GLYPH = { horizontal: "H", vertical: "V", parallel: "∥", perpendicular: "⊥", collinear: "⁄⁄", coincident: "•", onEntity: "◦", midpoint: "M", tangent: "T", concentric: "◎", equal: "=", fix: "⚓" };
  FS.isDimension = (r) => ["length", "radius", "diameter", "distance", "hdist", "vdist", "angle"].includes(r.type);

  /* implicit relations from the current geometry: shared endpoints, endpoints lying on another edge */
  const ownEnts = (sk) => sk.entities.filter((e) => !e.pat);    // pattern-feature copies are rebuilt from their source, never solved
  FS.ownEntities = ownEnts;
  function implicit(sk, tol) {
    const out = [], pts = [], ents = ownEnts(sk);
    for (const e of ents) for (const k of FS.pointKeys(e)) if (k !== "c" && !(e.kind === "spline" && k[0] === "k")) pts.push({ e: e.id, k, p: FS.pointOf(e, k) });   // spline knots: only its ends join other edges
    const seen = new Set();
    for (let i = 0; i < pts.length; i++) {
      if (seen.has(i)) continue;
      for (let j = i + 1; j < pts.length; j++) if (!seen.has(j) && Math.hypot(pts[i].p[0] - pts[j].p[0], pts[i].p[1] - pts[j].p[1]) <= tol) { out.push({ type: "coincident", pa: pts[i], pb: pts[j], implicit: true }); seen.add(j); }
    }
    const box = new Map(ents.map((e) => {
      const P = e.kind === "line" ? [e.p0, e.p1] : e.kind === "spline" ? e.pts : e.c ? [[e.c[0] - e.r, e.c[1] - e.r], [e.c[0] + e.r, e.c[1] + e.r]] : null; if (!P) return [e.id, null];
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const p of P) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }
      const m = tol + (e.kind === "spline" ? 0.25 * Math.max(x1 - x0, y1 - y0) : 0);      // a spline can bulge a little past its points
      return [e.id, [x0 - m, y0 - m, x1 + m, y1 + m]]; }));
    for (const q of pts) for (const e of ents) {
      if (e.id === q.e) continue;
      const b = box.get(e.id); if (b && (q.p[0] < b[0] || q.p[0] > b[2] || q.p[1] < b[1] || q.p[1] > b[3])) continue;     // cheap reject before projecting
      const pr = e.project(q.p); if (pr.t <= 1e-6 || pr.t >= 1 - 1e-6 && !!e.endpoints()) continue;
      if (Math.hypot(pr.pt[0] - q.p[0], pr.pt[1] - q.p[1]) <= tol && !pts.some((o) => o.e === e.id && Math.hypot(o.p[0] - q.p[0], o.p[1] - q.p[1]) <= tol)) out.push({ type: "onEntity", pa: q, b: e.id, implicit: true });
    }
    return out;
  }

  /* residuals of one relation; P(id) -> parameter array, K(id) -> kind */
  function resid(r, P, K, scale) {
    const pt = (q) => ptOf(K(q.e), P(q.e), q.k);
    const isS = (id) => { const k = K(id); return k && k.kind === "spline"; };
    const dir = (id) => { const v = P(id); return [v[2] - v[0], v[3] - v[1]]; };
    const unit = (d) => { const L = Math.hypot(d[0], d[1]) || 1e-300; return [d[0] / L, d[1] / L]; };
    const R = (id) => Math.abs(P(id)[2]), C = (id) => [P(id)[0], P(id)[1]];
    const lineDist = (p, id) => { const v = P(id), u = unit([v[2] - v[0], v[3] - v[1]]); return (p[0] - v[0]) * u[1] - (p[1] - v[1]) * u[0]; };
    switch (r.type) {
      case "horizontal": if (r.pa && r.pb) return [pt(r.pa)[1] - pt(r.pb)[1]]; { const d = dir(r.a); return [d[1]]; }
      case "vertical": if (r.pa && r.pb) return [pt(r.pa)[0] - pt(r.pb)[0]]; { const d = dir(r.a); return [d[0]]; }
      case "parallel": { const a = unit(dir(r.a)), b = unit(dir(r.b)); return [scale * (a[0] * b[1] - a[1] * b[0])]; }
      case "perpendicular": { const a = unit(dir(r.a)), b = unit(dir(r.b)); return [scale * (a[0] * b[0] + a[1] * b[1])]; }
      case "collinear": { const a = unit(dir(r.a)), b = unit(dir(r.b)), q = P(r.b); return [scale * (a[0] * b[1] - a[1] * b[0]), lineDist([q[0], q[1]], r.a)]; }
      case "coincident": { const a = pt(r.pa), b = pt(r.pb); return [a[0] - b[0], a[1] - b[1]]; }
      case "onEntity": { const p = pt(r.pa);
        if (isS(r.b)) { const c = K(r.b).withParams(P(r.b)), pr = c.project(p), q = pr.pt, a = c.point(Math.max(0, pr.t - 1e-4)), b = c.point(Math.min(1, pr.t + 1e-4)), tl = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-300;
          return [((p[0] - q[0]) * (b[1] - a[1]) - (p[1] - q[1]) * (b[0] - a[0])) / tl]; }
        return K(r.b) === "line" ? [lineDist(p, r.b)] : [Math.hypot(p[0] - C(r.b)[0], p[1] - C(r.b)[1]) - R(r.b)]; }
      case "midpoint": { const p = pt(r.pa), v = P(r.b); return [p[0] - (v[0] + v[2]) / 2, p[1] - (v[1] + v[3]) / 2]; }
      case "tangent": {
        if (K(r.a) === "line") return [Math.abs(lineDist(C(r.b), r.a)) - R(r.b)];
        const d = Math.hypot(C(r.a)[0] - C(r.b)[0], C(r.a)[1] - C(r.b)[1]);
        return [r.inner ? d - Math.abs(R(r.a) - R(r.b)) : d - (R(r.a) + R(r.b))];
      }
      case "concentric": return [C(r.a)[0] - C(r.b)[0], C(r.a)[1] - C(r.b)[1]];
      case "equal": if (K(r.a) === "line") { const a = dir(r.a), b = dir(r.b); return [Math.hypot(a[0], a[1]) - Math.hypot(b[0], b[1])]; } return [R(r.a) - R(r.b)];
      case "fix": if (r.pa) { const p = pt(r.pa); return [p[0] - r.at[0], p[1] - r.at[1]]; } return P(r.a).map((x, i) => (x - (r.at[i] == null ? x : r.at[i])) * (i >= 3 && K(r.a) === "arc" ? scale : 1));
      case "length": { const d = dir(r.a); return [Math.hypot(d[0], d[1]) - r.v]; }
      case "radius": return [R(r.a) - r.v];
      case "diameter": return [2 * R(r.a) - r.v];
      case "distance":
        if (r.pa && r.pb) { const a = pt(r.pa), b = pt(r.pb); return [Math.hypot(a[0] - b[0], a[1] - b[1]) - r.v]; }
        if (r.pa) return [Math.abs(lineDist(pt(r.pa), r.b)) - r.v];
        { const q = P(r.b); return [Math.abs(lineDist([q[0], q[1]], r.a)) - r.v]; }
      case "hdist": { const a = pt(r.pa), b = pt(r.pb); return [Math.abs(a[0] - b[0]) - r.v]; }       // ANSI horizontal / vertical dimensions between two points
      case "vdist": { const a = pt(r.pa), b = pt(r.pb); return [Math.abs(a[1] - b[1]) - r.v]; }
      case "angle": { const a = unit(dir(r.a)), b = unit(dir(r.b)); const ang = Math.acos(Math.max(-1, Math.min(1, Math.abs(a[0] * b[0] + a[1] * b[1])))); return [scale * (ang - (r.v % 180 > 90 ? 180 - r.v % 180 : r.v % 180) * Math.PI / 180)]; }
    }
    return [];
  }

  /* solve all relations; opt.drag = {pt:{e,k}, to:[x,y]}; returns {ok, maxRes, dof}. On failure the geometry is restored. */
  // rank of sparse rows (Map col -> value) by row echelon elimination with a relative round-off threshold
  function sparseRank(rows) {
    const piv = new Map(); let rk = 0;
    for (const row of rows) {
      let n0 = 0; for (const v of row.values()) n0 = Math.max(n0, Math.abs(v)); if (n0 < 1e-12) continue;
      const w = new Map(row), noise = 1e-7 * n0;
      for (;;) {
        let mx = 0; for (const [j, v] of w) { if (Math.abs(v) <= noise) w.delete(j); else mx = Math.max(mx, Math.abs(v)); }
        if (mx < 1e-5 * n0) break;
        let c = Infinity; for (const [j, v] of w) if (Math.abs(v) > 1e-5 * mx && j < c) c = j; else if (Math.abs(v) <= 1e-5 * mx) w.delete(j);
        const pr = piv.get(c); if (!pr) { const a = w.get(c), out = new Map(); for (const [j, v] of w) out.set(j, v / a); piv.set(c, out); rk++; break; }
        const a = w.get(c); for (const [j, v] of pr) { const x = (w.get(j) || 0) - a * v; if (j === c) w.delete(j); else w.set(j, x); }
      }
    }
    return rk;
  }
  function colScale(ents, idx, scale) {
    let n = 0; for (const e of ents) n += npOf(e); const cs = new Float64Array(n).fill(1);
    for (const e of ents) if (e.kind === "arc") for (const k of [3, 4]) cs[idx.get(e.id) + k] = Math.max(Math.abs(e.r), 1e-9 * scale);
    return cs;
  }
  FS.solveRelations = function (sk, opt) {
    opt = opt || {};
    FS.applyVars(sk);                                              // dimensions written as expressions take their values from the variables
    if (opt.drag) { const de = sk.byId(opt.drag.pt.e); if (!de || de.pat) return { ok: true, maxRes: 0, dof: null }; }   // a pattern copy follows its source
    const res = solveRel(sk, opt);
    if (res.ok && !opt.drag && FS.regenPatterns) FS.regenPatterns(sk);
    return res;
  };
  function solveRel(sk, opt) {
    const rel = (sk.rel || []).filter((r) => !r.off && !r.ref);   // (reference dimensions only measure)
    for (const r of rel) if (r.type === "fix" && !r.at) { const e = r.pa ? sk.byId(r.pa.e) : sk.byId(r.a); if (e) r.at = r.pa ? FS.pointOf(e, r.pa.k) : getP(e); }   // a Fix without a stored position holds the current one
    const scale = sk.scale(), tol = 1e-6 * scale;
    const all = implicit(sk, tol).concat(rel);
    if (!all.length && !opt.drag) return { ok: true, maxRes: 0, dof: null };
    const ents = ownEnts(sk), idx = new Map(); let n = 0;
    for (const e of ents) { idx.set(e.id, n); n += npOf(e); }
    const x0 = new Float64Array(n); for (const e of ents) getP(e).forEach((v, i) => { x0[idx.get(e.id) + i] = v; });
    const kindOf = new Map(ents.map((e) => [e.id, e.kind === "spline" ? e : e.kind])), npId = new Map(ents.map((e) => [e.id, npOf(e)]));
    const F = (x) => {
      const P = (id) => Array.from(x.subarray(idx.get(id), idx.get(id) + npId.get(id))), K = (id) => kindOf.get(id), r = [];
      for (const c of all) { if ((c.a != null && !idx.has(c.a)) || (c.b != null && !idx.has(c.b)) || (c.pa && !idx.has(c.pa.e)) || (c.pb && !idx.has(c.pb.e))) continue; for (const v of resid(c, P, K, scale)) r.push(v); }
      const nh = r.length;
      if (opt.drag) { const q = ptOf(kindOf.get(opt.drag.pt.e), P(opt.drag.pt.e), opt.drag.pt.k); r.push(1e-3 * (q[0] - opt.drag.to[0]), 1e-3 * (q[1] - opt.drag.to[1])); }
      return { r, nh };
    };
    let x = x0.slice(), cur = F(x), lam = 1e-3;
    const norm = (r) => Math.sqrt(r.reduce((a, v) => a + v * v, 0));
    const hstep = new Float64Array(n); for (const e of ents) for (let i = 0; i < npOf(e); i++) hstep[idx.get(e.id) + i] = e.kind === "arc" && i >= 3 ? 1e-7 : 1e-7 * scale;
    let reg = 1e-8;          // keeps the change small while far from a solution; switched off near it (no bias)
    for (let it = 0; it < 80; it++) {
      const m = cur.r.length, mr = cur.nh ? Math.max(...cur.r.slice(0, cur.nh).map(Math.abs)) : 0;
      if (mr < 1e-13 * scale && !opt.drag) break;
      if (mr < 1e-6 * scale && !opt.drag) { reg = 0; lam = Math.max(lam, 1e-9); }
      const J = Array.from({ length: m }, () => new Float64Array(n));
      for (let j = 0; j < n; j++) { const xp = x.slice(); xp[j] += hstep[j]; const rp = F(xp).r; for (let i = 0; i < m; i++) J[i][j] = (rp[i] - cur.r[i]) / hstep[j]; }
      // normal equations (J^T J + (lam + reg) D) dx = -J^T r - reg (x - x0)
      const A = Array.from({ length: n }, () => new Float64Array(n)), g = new Float64Array(n);
      for (let i = 0; i < m; i++) { const Ji = J[i], ri = cur.r[i]; for (let a = 0; a < n; a++) { if (!Ji[a]) continue; g[a] -= Ji[a] * ri; for (let b = 0; b < n; b++) A[a][b] += Ji[a] * Ji[b]; } }
      let improved = false;
      for (let tries = 0; tries < 8 && !improved; tries++) {
        const M = A.map((row, a) => { const r2 = row.slice(); r2[a] += (lam + reg) * (1 + row[a]); return r2; }), b = g.map((v, a) => v - reg * (x[a] - x0[a]));
        const dx = gauss(M, b); if (!dx) { lam *= 10; continue; }
        const xn = x.map((v, a) => v + dx[a]), nn = F(xn);
        const obj = (rr, xx) => rr.r.reduce((s, v) => s + v * v, 0) + reg * xx.reduce((s, v, a) => s + (v - x0[a]) ** 2, 0);
        if (obj(nn, xn) < obj(cur, x)) { x = xn; cur = nn; lam = Math.max(1e-12, lam / 5); improved = true; } else lam *= 10;
      }
      if (!improved) break;
    }
    if (opt.drag) {        // phase 2: from the dragged state, satisfy the relations exactly (or undo)
      const save = ents.map((e) => getP(e));
      for (const e of ents) setP(e, Array.from(x.subarray(idx.get(e.id), idx.get(e.id) + npOf(e))));
      const res = FS.solveRelations(sk);
      if (!res.ok) ents.forEach((e, i) => setP(e, save[i]));
      sk._reg = null;
      return res;
    }
    const maxRes = cur.nh ? Math.max(...cur.r.slice(0, cur.nh).map(Math.abs)) : 0;
    const ok = maxRes < 1e-9 * scale;
    if (ok) for (const e of ents) { const v = Array.from(x.subarray(idx.get(e.id), idx.get(e.id) + npOf(e))); setP(e, v); }
    sk._reg = null;
    // degrees of freedom: parameters minus the rank of the relation Jacobian
    let dof = null;
    if (ok && n <= 600) {
      const J = [], base = F(x);
      for (let i = 0; i < base.nh; i++) J.push(new Float64Array(n));
      const cs = colScale(ents, idx, scale);          // arc angles measured as arc length, so small arcs rank right
      for (let j = 0; j < n; j++) { const xp = x.slice(); xp[j] += hstep[j]; const rp = F(xp).r; for (let i = 0; i < base.nh; i++) J[i][j] = (rp[i] - base.r[i]) / hstep[j] / cs[j]; }
      dof = n - rank(J, 1e-6);
    } else if (ok && n <= 4000 && opt.dof) {         // (only when asked: the lamp, not every drag)                     // large sketch: sparse elimination (each relation touches one or two edges)
      const base = F(x), cs = colScale(ents, idx, scale), rows = Array.from({ length: base.nh }, () => new Map());
      for (const e of ents) { const i0 = idx.get(e.id); for (let k = 0; k < npOf(e); k++) { const j = i0 + k, xp = x.slice(); xp[j] += hstep[j]; const rp = F(xp).r;
        for (let i = 0; i < base.nh; i++) { const d = (rp[i] - base.r[i]) / hstep[j] / cs[j]; if (Math.abs(d) > 1e-9) rows[i].set(j, d); } } }
      dof = n - sparseRank(rows);
    }
    return { ok, maxRes, dof, n };
  }
  /* state of the sketch for the "fully defined" lamp: full (0 DOF), under (DOF left), conflict (relations
     cannot all be met), unknown (too large to rank) or empty */
  FS.sketchStatus = function (sk) {
    if (!sk.entities.length) return { state: "empty", dof: 0 };
    const r = FS.solveRelations(sk, { dof: true });
    if (!r.ok) return { state: "conflict", dof: null };
    let dof = r.dof;
    if (dof == null && r.n == null) dof = ownEnts(sk).reduce((a, e) => a + npOf(e), 0);   // no relations at all: every parameter is free
    if (dof == null) return { state: "unknown", dof: null };
    return { state: dof === 0 ? "full" : "under", dof };
  };
  /* what each piece of the sketch is: per entity "under" (can still move), "full" (fully defined) or "over"
     (touched by a relation that over-defines it), and the relations that conflict (cannot be met) or are
     redundant (met, but already implied by the others). Returns { ent: Map(id → state), bad: Map(relation → "conflict" | "over"), state }. */
  FS.sketchDiagnose = function (sk) {
    const out = diagnose(sk);
    for (const e of sk.entities) if (e.pat && out.ent.has(e.patSrc)) out.ent.set(e.id, out.ent.get(e.patSrc));
    return out;
  };
  function diagnose(sk) {
    const out = { ent: new Map(), bad: new Map(), state: "empty" }, ents = ownEnts(sk); if (!ents.length) return out;
    const user = (sk.rel || []).filter((r) => !r.off && !r.ref), scale = sk.scale(), tol = 1e-6 * scale;
    const all = implicit(sk, tol).concat(user), idx = new Map(); let n = 0;
    for (const e of ents) { idx.set(e.id, n); n += npOf(e); }
    const x = new Float64Array(n); for (const e of ents) getP(e).forEach((v, i) => { x[idx.get(e.id) + i] = v; });
    const kindOf = new Map(ents.map((e) => [e.id, e.kind === "spline" ? e : e.kind])), npId = new Map(ents.map((e) => [e.id, npOf(e)]));
    const live = (c) => !((c.a != null && !idx.has(c.a)) || (c.b != null && !idx.has(c.b)) || (c.pa && !idx.has(c.pa.e)) || (c.pb && !idx.has(c.pb.e)));
    const rows = (xx) => { const P = (id) => Array.from(xx.subarray(idx.get(id), idx.get(id) + npId.get(id))), K = (id) => kindOf.get(id), r = [], own = [];
      for (const c of all) { if (!live(c)) continue; for (const v of resid(c, P, K, scale)) { r.push(v); own.push(c); } } return { r, own }; };
    const base = rows(x), m = base.r.length;
    // conflicts: relations not met by the geometry as it stands
    for (let i = 0; i < m; i++) if (Math.abs(base.r[i]) > 1e-7 * scale && user.includes(base.own[i])) out.bad.set(base.own[i], "conflict");
    if (n > 400 || m * n > 120000) { out.state = out.bad.size ? "conflict" : "unknown"; return out; }
    const J = Array.from({ length: m }, () => new Float64Array(n)), cs = colScale(ents, idx, scale);
    for (let j = 0; j < n; j++) { const h = (ents.find((e) => j >= idx.get(e.id) && j < idx.get(e.id) + npOf(e)) || {}).kind === "arc" && j - idx.get(ents.find((e) => j >= idx.get(e.id) && j < idx.get(e.id) + npOf(e)).id) >= 3 ? 1e-7 : 1e-7 * scale;
      const xp = x.slice(); xp[j] += h; const rp = rows(xp).r; for (let i = 0; i < m; i++) J[i][j] = (rp[i] - base.r[i]) / h / cs[j]; }
    const rk = rank(J, 1e-6);
    // redundant: dropping the relation's rows does not lower the rank (newest first, so the one added last is flagged)
    let Jr = J.filter((_, i) => !out.bad.has(base.own[i])), own = base.own.filter((c) => !out.bad.has(c)), rr = rank(Jr, 1e-6);
    const t0 = Date.now();
    if (rr < Jr.length) for (const c of user.slice().reverse()) { if (out.bad.has(c)) continue; if (Date.now() - t0 > 150) break; const k = own.map((q) => q !== c), keep = Jr.filter((_, i) => k[i]);
      if (keep.length < Jr.length && rank(keep, 1e-6) === rr) { out.bad.set(c, "over"); Jr = keep; own = own.filter((_, i) => k[i]); } }
    // which parameters are fixed: reduced row echelon form, then a parameter is determined if no free column moves it
    const M = J.map((r) => Array.from(r)), piv = []; let r0 = 0;
    for (let c = 0; c < n && r0 < m; c++) { let p = r0, mx = 0; for (let r = r0; r < m; r++) if (Math.abs(M[r][c]) > mx) { mx = Math.abs(M[r][c]); p = r; } if (mx < 1e-6) continue;
      [M[r0], M[p]] = [M[p], M[r0]]; const d = M[r0][c]; for (let k = c; k < n; k++) M[r0][k] /= d;
      for (let r = 0; r < m; r++) if (r !== r0) { const f = M[r][c]; if (f) for (let k = c; k < n; k++) M[r][k] -= f * M[r0][k]; }
      piv.push(c); r0++; }
    const pset = new Set(piv), free = []; for (let c = 0; c < n; c++) if (!pset.has(c)) free.push(c);
    const fixed = new Uint8Array(n); piv.forEach((c, i) => { fixed[c] = free.every((f) => Math.abs(M[i][f]) < 1e-6) ? 1 : 0; });
    const overEnt = new Set(); for (const [c] of out.bad) for (const id of FS.relationEntities(c)) overEnt.add(id);
    for (const e of ents) { const i0 = idx.get(e.id); let all1 = true; for (let k = 0; k < npOf(e); k++) if (!fixed[i0 + k]) all1 = false;
      out.ent.set(e.id, overEnt.has(e.id) ? "over" : all1 ? "full" : "under"); }
    out.state = [...out.bad.values()].includes("conflict") ? "conflict" : out.bad.size ? "over" : n - rk === 0 ? "full" : "under"; out.dof = n - rk;
    return out;
  }
  // the value a dimension measures in the sketch as it stands (for reference dimensions)
  FS.measureDim = function (sk, r) {
    const P = (q) => { const e = sk.byId(q.e); return e ? FS.pointOf(e, q.k) : null; }, E = (id) => sk.byId(id);
    try {
      if (r.type === "length") return E(r.a).length();
      if (r.type === "radius") return E(r.a).r;
      if (r.type === "diameter") return 2 * E(r.a).r;
      if (r.type === "hdist" || r.type === "vdist") { const p = P(r.pa), q = P(r.pb), k = r.type === "hdist" ? 0 : 1; return Math.abs(q[k] - p[k]); }
      if (r.type === "distance") {
        const dl = (p, e) => { const d = [e.p1[0] - e.p0[0], e.p1[1] - e.p0[1]], L = Math.hypot(d[0], d[1]); return Math.abs((p[0] - e.p0[0]) * d[1] - (p[1] - e.p0[1]) * d[0]) / L; };
        if (r.pa && r.pb) { const p = P(r.pa), q = P(r.pb); return Math.hypot(q[0] - p[0], q[1] - p[1]); }
        if (r.pa) return dl(P(r.pa), E(r.b));
        return dl(E(r.a).point(0.5), E(r.b));
      }
      if (r.type === "angle") { const A = E(r.a), B = E(r.b), ua = [A.p1[0] - A.p0[0], A.p1[1] - A.p0[1]], ub = [B.p1[0] - B.p0[0], B.p1[1] - B.p0[1]];
        const a = Math.acos(Math.min(1, Math.abs(ua[0] * ub[0] + ua[1] * ub[1]) / (Math.hypot(...ua) * Math.hypot(...ub)))) * 180 / Math.PI; return (r.v % 180) > 90 ? 180 - a : a; }
    } catch (e) { /* a missing entity */ }
    return NaN;
  };
  function gauss(A, b) {
    const n = b.length, M = A.map((r, i) => Array.from(r).concat([b[i]]));
    for (let c = 0; c < n; c++) {
      let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
      if (Math.abs(M[p][c]) < 1e-300) return null;
      [M[c], M[p]] = [M[p], M[c]];
      for (let r = c + 1; r < n; r++) { const f = M[r][c] / M[c][c]; if (f) for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; }
    }
    const x = new Array(n).fill(0);
    for (let r = n - 1; r >= 0; r--) { let s = M[r][n]; for (let k = r + 1; k < n; k++) s -= M[r][k] * x[k]; x[r] = s / M[r][r]; }
    return x;
  }
  function rank(J, tol) {
    const M = J.map((r) => Array.from(r)); if (!M.length) return 0;
    const n = M[0].length; let rk = 0;
    for (let c = 0; c < n && rk < M.length; c++) {
      let p = rk, mx = 0; for (let r = rk; r < M.length; r++) if (Math.abs(M[r][c]) > mx) { mx = Math.abs(M[r][c]); p = r; }
      if (mx < tol) continue;
      [M[rk], M[p]] = [M[p], M[rk]];
      for (let r = rk + 1; r < M.length; r++) { const f = M[r][c] / M[rk][c]; if (f) for (let k = c; k < n; k++) M[r][k] -= f * M[rk][k]; }
      rk++;
    }
    return rk;
  }
  /* add a relation and solve; on conflict the relation is not kept and the geometry is unchanged */
  FS.addRelation = function (sk, r) {
    sk.rel = sk.rel || [];
    if (r.type === "fix") r.at = r.pa ? FS.pointOf(sk.byId(r.pa.e), r.pa.k) : getP(sk.byId(r.a));
    if (r.type === "tangent" && r.a != null && r.b != null && sk.byId(r.a).kind !== "line" && sk.byId(r.a).kind !== "spline" && sk.byId(r.b).kind !== "spline") {      // internal or external tangency from the current state
      const A = sk.byId(r.a), B = sk.byId(r.b), d = Math.hypot(A.c[0] - B.c[0], A.c[1] - B.c[1]);
      r.inner = Math.abs(d - Math.abs(A.r - B.r)) < Math.abs(d - (A.r + B.r));
    }
    sk.rel.push(r);
    const save = JSON.stringify(sk.entities.map((e) => e.toJSON()));
    const res = FS.solveRelations(sk);
    if (!res.ok) { sk.rel.pop(); restore(sk, save); }
    return res;
  };
  function restore(sk, save) { const d = JSON.parse(save); sk.entities.forEach((e, i) => { const f = FS.entityFromJSON(d[i]); setP(e, getP(f)); }); sk._reg = null; }
  FS.restoreGeometry = restore;
  /* Dimension a sketch fully, the way a drawing is dimensioned: one anchor point, horizontal / vertical, tangent,
     concentric and perpendicular relations where the geometry already has them, then every size (lengths,
     diameters, radii, angles of sloped edges) and the position of every point from its nearest neighbour.
     Each candidate is kept only if it removes a degree of freedom that is still free (its Jacobian rows are
     independent of those already kept), so the result is never over-defined. All values are measured from
     the geometry as it stands, so nothing moves. Splines are held with Fix. Returns { added, dof }. */
  FS.autoDimension = function (sk) {
    const ents = ownEnts(sk); sk.rel = sk.rel || []; if (!ents.length) return { added: 0, dof: 0 };
    const scale = sk.scale(), tol = 1e-6 * scale, idx = new Map(); let n = 0;
    for (const e of ents) { idx.set(e.id, n); n += npOf(e); }
    const params = new Map(ents.map((e) => [e.id, getP(e)])), byId = new Map(ents.map((e) => [e.id, e]));
    const P = (id) => params.get(id), K = (id) => { const e = byId.get(id); return e.kind === "spline" ? e : e.kind; };
    const rowsOf = (c) => {
      const ids = [...new Set(FS.relationEntities(c))]; if (ids.some((id) => !idx.has(id))) return null;
      const r0 = resid(c, P, K, scale), m = r0.length, rows = Array.from({ length: m }, () => new Map());
      for (const id of ids) { const v = params.get(id), i0 = idx.get(id), e = byId.get(id), arc = e.kind === "arc";
        for (let k = 0; k < v.length; k++) { const h = arc && k >= 3 ? 1e-7 : 1e-7 * scale, o = v[k], cs = arc && k >= 3 ? Math.max(Math.abs(e.r), 1e-9 * scale) : 1;   // angles in arc length
          v[k] = o + h; const rp = resid(c, P, K, scale); v[k] = o; for (let i = 0; i < m; i++) { const d = (rp[i] - r0[i]) / h / cs; if (d) rows[i].set(i0 + k, d); } } }
      return rows;
    };
    // sparse row echelon form of the kept rows: pivot column -> row (Map col -> value, pivot 1, no column left of it)
    const piv = new Map(); let rank = 0;
    const reduce = (row, extra) => {         // what is left of the row after the kept rows (null if nothing)
      let n0 = 0; for (const v of row.values()) n0 = Math.max(n0, Math.abs(v)); if (n0 < 1e-12) return null;
      const w = new Map(row), noise = 1e-7 * n0;
      for (;;) {
        let mx = 0; for (const [j, v] of w) { if (Math.abs(v) <= noise) w.delete(j); else mx = Math.max(mx, Math.abs(v)); }
        if (mx < 1e-5 * n0) return null;                        // what is left is round-off: dependent
        let c = Infinity; for (const [j, v] of w) if (Math.abs(v) > 1e-5 * mx && j < c) c = j; else if (Math.abs(v) <= 1e-5 * mx) w.delete(j);
        const pr = piv.get(c) || extra.get(c); if (!pr) { const a = w.get(c), out = new Map(); for (const [j, v] of w) out.set(j, v / a); return [c, out]; }
        const a = w.get(c); for (const [j, v] of pr) { const x = (w.get(j) || 0) - a * v; if (j === c) w.delete(j); else w.set(j, x); }
      }
    };
    let added = 0;
    const tryAdd = (c, all) => {             // all: every row must be new (a dimension the user will see); a relation counts if any row is new
      if (rank >= n) return false;
      const rows = rowsOf(c); if (!rows) return false; const ex = new Map();
      for (const r of rows) { const w = reduce(r, ex); if (w) ex.set(w[0], w[1]); else if (all !== false) return false; }
      if (!ex.size) return false; for (const [k, v] of ex) piv.set(k, v); rank += ex.size; return true;
    };
    for (const c of implicit(sk, tol).concat(sk.rel.filter((r) => !r.off && !r.ref))) tryAdd(c, false);
    const keep = (c) => { if (FS.isDimension(c)) { c.v = FS.measureDim(sk, c); if (!isFinite(c.v)) return false; if (c.type !== "angle" && !(c.v > tol)) return false; }
      if (!tryAdd(c, FS.isDimension(c))) return false; sk.rel.push(c); added++; return true; };       // a relation counts if any of its rows is new
    const near = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) <= tol;
    for (const e of ents) if (e.kind === "spline") keep({ type: "fix", a: e.id, at: getP(e).slice() });     // splines are held where they are (they anchor the sketch)
    // points of the sketch (shared ones once), splines aside
    const pts = [];
    for (const e of ents) if (e.kind !== "spline") for (const k of FS.pointKeys(e)) { const p = FS.pointOf(e, k); if (!pts.some((q) => near(q.p, p))) pts.push({ e: e.id, k, p }); }
    const lines = ents.filter((e) => e.kind === "line"), round = ents.filter((e) => e.kind === "arc" || e.kind === "circle");
    // 1 anchor: the point nearest the origin
    pts.sort((a, b) => Math.hypot(...a.p) - Math.hypot(...b.p));
    if (pts.length && !ents.some((e) => e.kind === "spline")) keep({ type: "fix", pa: { e: pts[0].e, k: pts[0].k }, at: pts[0].p.slice() });
    // 2 relations the geometry already shows
    const dirOf = (l) => { const d = [l.p1[0] - l.p0[0], l.p1[1] - l.p0[1]], L = Math.hypot(d[0], d[1]) || 1; return [d[0] / L, d[1] / L]; };
    for (const l of lines) { const u = dirOf(l); if (Math.abs(u[1]) < 1e-9) keep({ type: "horizontal", a: l.id }); else if (Math.abs(u[0]) < 1e-9) keep({ type: "vertical", a: l.id }); }
    const ends = (e) => e.endpoints ? (e.endpoints() || []) : [];
    const touch = (a, b) => ends(a).some((p) => ends(b).some((q) => near(p, q)));
    for (const c of round) for (const o of ents) {
      if (o === c || c.kind !== "arc" || !touch(c, o)) continue;
      if (o.kind === "line") { const u = dirOf(o), dd = Math.abs((c.c[0] - o.p0[0]) * u[1] - (c.c[1] - o.p0[1]) * u[0]); if (Math.abs(dd - c.r) <= 1e-6 * scale) keep({ type: "tangent", a: o.id, b: c.id }); }
      else if (o.kind === "arc" && o.id > c.id) { const d = Math.hypot(c.c[0] - o.c[0], c.c[1] - o.c[1]); const inner = Math.abs(d - Math.abs(c.r - o.r)) < Math.abs(d - (c.r + o.r));
        if (Math.min(Math.abs(d - Math.abs(c.r - o.r)), Math.abs(d - (c.r + o.r))) <= 1e-6 * scale && d > tol) keep({ type: "tangent", a: c.id, b: o.id, inner }); }
    }
    for (let i = 0; i < round.length; i++) for (let j = i + 1; j < round.length; j++) if (near(round[i].c, round[j].c)) keep({ type: "concentric", a: round[i].id, b: round[j].id });
    for (let i = 0; i < lines.length; i++) for (let j = i + 1; j < lines.length; j++) { const a = dirOf(lines[i]), b = dirOf(lines[j]);
      if (Math.abs(a[0] * b[0] + a[1] * b[1]) < 1e-9 && touch(lines[i], lines[j]) && Math.abs(a[0] * a[1]) > 1e-9) keep({ type: "perpendicular", a: lines[i].id, b: lines[j].id }); }
    // 3 every size
    for (const l of lines) keep({ type: "length", a: l.id });
    for (const c of round) keep({ type: c.kind === "circle" ? "diameter" : "radius", a: c.id });
    // 4 slope of every sloped edge: angle to a neighbouring edge, else to any horizontal / vertical edge
    const axis = lines.filter((l) => { const u = dirOf(l); return Math.abs(u[0]) < 1e-9 || Math.abs(u[1]) < 1e-9; });
    for (const l of lines) { const u = dirOf(l); if (Math.abs(u[0]) < 1e-9 || Math.abs(u[1]) < 1e-9) continue;
      const nb = lines.filter((o) => o !== l && touch(o, l)).concat(axis).filter((o) => { const w = dirOf(o); return Math.abs(u[0] * w[1] - u[1] * w[0]) > 1e-6; });
      for (const o of nb.slice(0, 4)) { const a = Math.acos(Math.min(1, Math.abs(u[0] * dirOf(o)[0] + u[1] * dirOf(o)[1]))) * 180 / Math.PI; if (keep({ type: "angle", a: o.id, b: l.id, v: a })) break; } }
    // 5 position of every point from its nearest earlier point (horizontal and vertical), or aligned with it
    for (let i = 1; i < pts.length; i++) {
      const p = pts[i], refs = pts.slice(0, i).sort((a, b) => Math.hypot(a.p[0] - p.p[0], a.p[1] - p.p[1]) - Math.hypot(b.p[0] - p.p[0], b.p[1] - p.p[1])).slice(0, 8);
      for (const [ax, dim, al] of [[0, "hdist", "vertical"], [1, "vdist", "horizontal"]])
        for (const q of refs) { const pa = { e: q.e, k: q.k }, pb = { e: p.e, k: p.k };
          if (Math.abs(p.p[ax] - q.p[ax]) <= tol ? keep({ type: al, pa, pb }) : keep({ type: dim, pa, pb })) break; }
    }
    // 6 anything still free is fixed in place
    for (const q of pts) keep({ type: "fix", pa: { e: q.e, k: q.k }, at: q.p.slice() });
    for (const c of round) keep({ type: c.kind === "circle" ? "diameter" : "radius", a: c.id });
    // splines are held in place, so show their overall size as reference (read-only) dimensions: chord, rise
    const shown = new Set();
    for (const e of ents) if (e.kind === "spline" && !e.closed) for (const t of ["hdist", "vdist"]) {
      const c = { type: t, pa: { e: e.id, k: "s" }, pb: { e: e.id, k: "t" }, ref: true }; c.v = FS.measureDim(sk, c);
      const key = t + (+c.v).toPrecision(6); if (!(c.v > tol) || shown.has(key)) continue; shown.add(key); sk.rel.push(c); added++;
    }
    // last check with the pivoted rank of the whole sketch: drop anything it calls repeated
    let dof = n - rank;
    if (added && n <= 400) try {
      let D = FS.sketchDiagnose(sk);
      for (const [c, why] of D.bad) if (why === "over" && sk.rel.includes(c)) { sk.rel.splice(sk.rel.indexOf(c), 1); added--; }
      D = FS.sketchDiagnose(sk); dof = D.dof;
      // top up: positions of the points of edges that can still move, each kept only if it takes a freedom away
      if (D.state === "under" && pts.length) {
        const free = new Set([...D.ent].filter(([, v]) => v === "under").map(([id]) => id)), a = pts[0];
        for (const q of pts.slice(1)) { if (!free.has(q.e) || !(dof > 0)) continue;
          for (const [ax, dim, al] of [[0, "hdist", "vertical"], [1, "vdist", "horizontal"]]) {
            const pa = { e: a.e, k: a.k }, pb = { e: q.e, k: q.k }, c = Math.abs(q.p[ax] - a.p[ax]) <= tol ? { type: al, pa, pb } : { type: dim, pa, pb };
            if (FS.isDimension(c)) c.v = FS.measureDim(sk, c);
            sk.rel.push(c); const D2 = FS.sketchDiagnose(sk);
            if (D2.bad.size || !(D2.dof < dof)) sk.rel.pop(); else { added++; dof = D2.dof; }
          } }
      }
    } catch (e) { /* keep what was added */ }
    return { added, dof };
  };

  /* ---- design variables: named values that drive dimensions through expressions ("gap", "2*gap + 1")
     sk.vars = [{name, v, q}] with v in SI (m; degrees for angles). A driving dimension r may hold r.expr, written in
     the display unit of its quantity at the time (r.ef = SI per display unit, so a later unit change keeps its meaning);
     variables of the same quantity enter the expression in that unit. */
  FS.dimQuantity = (r) => r.type === "angle" ? "angle" : "length";
  FS.varNameError = function (sk, name, self) {
    if (!/^[A-Za-z_][A-Za-z_0-9]*$/.test(name || "")) return "Use letters, digits and _ (starting with a letter)";
    if (FS.exprReserved && FS.exprReserved(name)) return `“${name}” is a function or constant name`;
    if ((sk.vars || []).some((v) => v !== self && v.name === name)) return `“${name}” already exists`;
    return null;
  };
  FS.exprNames = (src) => (String(src).match(/[A-Za-z_][A-Za-z_0-9]*/g) || []);
  // the value of r.expr in SI, or throws with a readable message
  // an expression of quantity q (length, angle or count): variables of q in the display unit ef, counts as plain numbers
  const QN = { length: "a length", angle: "an angle", count: "a count" };
  FS.evalExpr = function (sk, src, q, ef) {
    ef = q === "count" ? 1 : ef || 1;
    const vs = (sk.vars || []).filter((v) => v.q === q || v.q === "count");
    for (const n of FS.exprNames(src)) { const o = (sk.vars || []).find((v) => v.name === n); if (o && o.q !== q && o.q !== "count") throw new Error(`“${n}” is ${QN[o.q]}; this value is ${QN[q]}`); }
    const f = FS.compileExpr(src, vs.map((v) => v.name)), env = {};
    for (const v of vs) env[v.name] = v.q === "count" ? v.v : v.v / ef;
    const x = f(env) * ef;
    if (!isFinite(x)) throw new Error("the expression has no finite value");
    return x;
  };
  FS.evalDimExpr = function (sk, r, src, ef) {
    src = src == null ? r.expr : src; ef = ef || r.ef || 1;
    const x = FS.evalExpr(sk, src, FS.dimQuantity(r), ef);
    if (!(x > 0) && r.type !== "angle") throw new Error("the expression gives " + (+(x / ef).toPrecision(4)) + ", not a positive size");
    return x;
  };
  // sets every expression-driven dimension from the variables; returns [{r, err}] for those that cannot be evaluated
  FS.applyVars = function (sk) {
    const bad = [];
    for (const r of sk.rel || []) if (r.expr && !r.ref) { try { r.v = FS.evalDimExpr(sk, r); delete r.exprErr; } catch (e) { r.exprErr = e.message; bad.push({ r, err: e.message }); } }
    for (const e of sk.entities) { const c = e.bc && e.bc.hcorr; if (!c || e.pat) continue;   // live fin-channel convection: gap S and length L may be expressions
      try { for (const k of ["S", "L"]) { const x = isFinite(+c[k]) && String(c[k]).trim() !== "" ? +c[k] * (c.ef || 1) : FS.evalExpr(sk, String(c[k]), "length", c.ef || 1); if (!(x > 0)) throw new Error(`the fin ${k === "S" ? "gap" : "length"} ${c[k]} is not positive`); c[k + "v"] = x; } delete c.err; }
      catch (er) { c.err = er.message; bad.push({ e, err: er.message }); } }
    for (const P of sk.patterns || []) {                      // pattern features: count and spacing may be expressions too
      try {
        if (P.nExpr) { const n = Math.round(FS.evalExpr(sk, P.nExpr, "count")); if (!(n >= 1 && n <= (FS.MAX_COUNT || 500))) throw new Error(`the count ${P.nExpr} = ${n} is not a whole number from 1 to ${FS.MAX_COUNT || 500}`); P.n = n; }
        if (P.dExpr) { const d = FS.evalExpr(sk, P.dExpr, "length", P.def); if (!(d > 0)) throw new Error(`the spacing ${P.dExpr} is not positive`); P.d = d; }
        delete P.err;
      } catch (e) { P.err = e.message; bad.push({ p: P, err: e.message }); }
    }
    return bad;
  };
  FS.varUses = (sk, name) => (sk.rel || []).filter((r) => r.expr && !r.ref && FS.exprNames(r.expr).includes(name));
  FS.varPatterns = (sk, name) => (sk.patterns || []).filter((P) => [P.nExpr, P.dExpr].some((x) => x && FS.exprNames(x).includes(name)));
  FS.varCorr = (sk, name) => sk.entities.filter((e) => !e.pat && e.bc && e.bc.hcorr && ["S", "L"].some((k) => typeof e.bc.hcorr[k] === "string" && FS.exprNames(e.bc.hcorr[k]).includes(name)));
  FS.varUseCount = (sk, name) => FS.varUses(sk, name).length + FS.varPatterns(sk, name).length + (FS.varCorr(sk, name).length ? 1 : 0);
  FS.renameVar = function (sk, v, name) {
    const re = new RegExp("\\b" + v.name + "\\b", "g");
    for (const r of sk.rel || []) if (r.expr) r.expr = r.expr.replace(re, name);
    for (const P of sk.patterns || []) { if (P.nExpr) P.nExpr = P.nExpr.replace(re, name); if (P.dExpr) P.dExpr = P.dExpr.replace(re, name); }
    for (const e of sk.entities) { const c = e.bc && e.bc.hcorr; if (c) for (const k of ["S", "L"]) if (typeof c[k] === "string") c[k] = c[k].replace(re, name); }
    v.name = name;
  };
  // removing a variable freezes the dimensions that used it at their current values
  FS.deleteVar = function (sk, v) {
    for (const r of FS.varUses(sk, v.name)) { delete r.expr; delete r.ef; delete r.exprErr; }
    for (const P of FS.varPatterns(sk, v.name)) { if (P.nExpr && FS.exprNames(P.nExpr).includes(v.name)) delete P.nExpr; if (P.dExpr && FS.exprNames(P.dExpr).includes(v.name)) delete P.dExpr; }
    sk.vars = (sk.vars || []).filter((x) => x !== v);
  };
  FS.relationEntities = (r) => [r.a, r.b, r.pa && r.pa.e, r.pb && r.pb.e].filter((v) => v != null);
})(FS);
if (typeof module !== "undefined") module.exports = FS;
