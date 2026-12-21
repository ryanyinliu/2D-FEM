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
  function implicit(sk, tol) {
    const out = [], pts = [];
    for (const e of sk.entities) for (const k of FS.pointKeys(e)) if (k !== "c") pts.push({ e: e.id, k, p: FS.pointOf(e, k) });
    const seen = new Set();
    for (let i = 0; i < pts.length; i++) {
      if (seen.has(i)) continue;
      for (let j = i + 1; j < pts.length; j++) if (!seen.has(j) && Math.hypot(pts[i].p[0] - pts[j].p[0], pts[i].p[1] - pts[j].p[1]) <= tol) { out.push({ type: "coincident", pa: pts[i], pb: pts[j], implicit: true }); seen.add(j); }
    }
    for (const q of pts) for (const e of sk.entities) {
      if (e.id === q.e) continue;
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
  FS.solveRelations = function (sk, opt) {
    opt = opt || {};
    const rel = (sk.rel || []).filter((r) => !r.off && !r.ref);   // (reference dimensions only measure)
    for (const r of rel) if (r.type === "fix" && !r.at) { const e = r.pa ? sk.byId(r.pa.e) : sk.byId(r.a); if (e) r.at = r.pa ? FS.pointOf(e, r.pa.k) : getP(e); }   // a Fix without a stored position holds the current one
    const scale = sk.scale(), tol = 1e-6 * scale;
    const all = implicit(sk, tol).concat(rel);
    if (!all.length && !opt.drag) return { ok: true, maxRes: 0, dof: null };
    const ents = sk.entities, idx = new Map(); let n = 0;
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
      for (let j = 0; j < n; j++) { const xp = x.slice(); xp[j] += hstep[j]; const rp = F(xp).r; for (let i = 0; i < base.nh; i++) J[i][j] = (rp[i] - base.r[i]) / hstep[j]; }
      dof = n - rank(J, 1e-6);
    }
    return { ok, maxRes, dof, n };
  };
  /* state of the sketch for the "fully defined" lamp: full (0 DOF), under (DOF left), conflict (relations
     cannot all be met), unknown (too large to rank) or empty */
  FS.sketchStatus = function (sk) {
    if (!sk.entities.length) return { state: "empty", dof: 0 };
    const r = FS.solveRelations(sk);
    if (!r.ok) return { state: "conflict", dof: null };
    let dof = r.dof;
    if (dof == null && r.n == null) dof = sk.entities.reduce((a, e) => a + npOf(e), 0);   // no relations at all: every parameter is free
    if (dof == null) return { state: "unknown", dof: null };
    return { state: dof === 0 ? "full" : "under", dof };
  };
  /* what each piece of the sketch is: per entity "under" (can still move), "full" (fully defined) or "over"
     (touched by a relation that over-defines it), and the relations that conflict (cannot be met) or are
     redundant (met, but already implied by the others). Returns { ent: Map(id → state), bad: Map(relation → "conflict" | "over"), state }. */
  FS.sketchDiagnose = function (sk) {
    const out = { ent: new Map(), bad: new Map(), state: "empty" }, ents = sk.entities; if (!ents.length) return out;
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
    const J = Array.from({ length: m }, () => new Float64Array(n));
    for (let j = 0; j < n; j++) { const h = (ents.find((e) => j >= idx.get(e.id) && j < idx.get(e.id) + npOf(e)) || {}).kind === "arc" && j - idx.get(ents.find((e) => j >= idx.get(e.id) && j < idx.get(e.id) + npOf(e)).id) >= 3 ? 1e-7 : 1e-7 * scale;
      const xp = x.slice(); xp[j] += h; const rp = rows(xp).r; for (let i = 0; i < m; i++) J[i][j] = (rp[i] - base.r[i]) / h; }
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
  };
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
  FS.relationEntities = (r) => [r.a, r.b, r.pa && r.pa.e, r.pb && r.pb.e].filter((v) => v != null);
})(FS);
if (typeof module !== "undefined") module.exports = FS;
