/* airfoil.js - 2D airfoil analysis on the finite-element flow solver.
   A NACA 4-digit section (closed trailing edge, cosine spacing) in a far field 10 chords upstream, above and
   below and 20 chords downstream. The angle of attack turns the free stream (the far-field velocity), not the
   section, so one mesh serves a whole sweep. Outputs:
     lift and drag (perpendicular / parallel to the free stream) from the solver's consistent reaction forces,
     drag split into pressure (form) drag ∮ p n ds and friction (viscous) drag = total - pressure,
     pitching moment about the quarter chord (nose-up positive), Cp on the upper and lower surfaces,
     Cl and Cd at every Newton iteration (convergence history). */
var FS = (typeof FS !== "undefined") ? FS : {};
(function (FS) {
  "use strict";
  /* NACA 4-digit "MPXX" (e.g. "0012", "4412"): surface points from the trailing edge over the upper side to the
     leading edge and back along the lower side; chord 1, leading edge at the origin */
  FS.nacaPoints = function (code, n) {
    const c = String(code).padStart(4, "0"), M = +c[0] / 100, P = +c[1] / 10, T = +c.slice(2) / 100, N = n || 70;
    const yt = (x) => 5 * T * (0.2969 * Math.sqrt(x) - 0.126 * x - 0.3516 * x * x + 0.2843 * x ** 3 - 0.1036 * x ** 4);   // closed trailing edge
    const yc = (x) => !M || !P ? [0, 0] : x < P ? [M / (P * P) * (2 * P * x - x * x), 2 * M / (P * P) * (P - x)] : [M / ((1 - P) ** 2) * (1 - 2 * P + 2 * P * x - x * x), 2 * M / ((1 - P) ** 2) * (P - x)];
    const pt = (x, s) => { const [y, dy] = yc(x), th = Math.atan(dy), t = yt(x); return [x - s * t * Math.sin(th), y + s * t * Math.cos(th)]; };
    const up = [], lo = [];
    for (let i = N; i >= 0; i--) { const x = 0.5 * (1 - Math.cos(Math.PI * i / N)); up.push(pt(x, 1)); }       // TE -> LE, upper
    for (let i = 1; i < N; i++) { const x = 0.5 * (1 - Math.cos(Math.PI * i / N)); lo.push(pt(x, -1)); }        // LE -> TE, lower (TE shared)
    up[0] = [1, 0];
    return { up, lo };
  };
  /* the model. o: { code, chord (m), alpha (deg), Re, fluid ("air"), up, down, side (chords) } */
  FS.airfoilCase = function (o) {
    o = Object.assign({ code: "0012", chord: 1, alpha: 4, Re: 1000, fluid: "air", up: 10, down: 20, side: 10, n: 70, fine: 1 }, o || {});
    const f = o.fine;                                     // mesh fineness: 1 standard, 2 twice as fine
    const sk = FS.newSketch({ system: "SI", over: {} });
    sk.regionDefaults.outer = FS.matCopy(FS.matById(o.fluid)); sk.regionDefaults.inner = FS.matCopy(FS.matById("void"));
    const mp = FS.matProps(FS.matById(o.fluid), 293.15, 101325), c = o.chord, U = o.Re * mp.mu / (mp.rho * c);
    const { up, lo } = FS.nacaPoints(o.code, o.n), P = up.concat(lo).map(([x, y]) => [x * c, y * c]);
    const body = [], upper = [];
    for (let i = 0; i < P.length; i++) {
      const e = sk.add(new FS.Line(P[i], P[(i + 1) % P.length])); body.push(e.id); if (i < up.length - 1) upper.push(e.id);
      const x = Math.min(P[i][0], P[(i + 1) % P.length][0]) / c;
      e.h = c * (x < 0.05 ? 0.006 : x > 0.95 ? 0.006 : 0.016) / f;            // fine at the leading and trailing edges
    }
    const [b, r, t, l] = FS.rectangle(sk, -o.up * c, -o.side * c, (1 + o.down) * c, o.side * c);
    for (const e of [b, t, l]) { e.bc.flow = "moving"; e.bc.flowVal = [0, 0, 0]; }            // free stream (set below)
    r.bc.flow = "pressure"; r.bc.flowVal = [0];
    Object.assign(sk.physics, { solveFlow: true, solveHeat: false, g: 0, gdir: [0, -1], h: 1.2 * c, Tref: 293.15, showField: "p", display: { overlay: "lines", range: { p: { mode: "view" }, speed: { mode: "view" } } } });
    sk.mesh = Object.assign(sk.mesh || {}, { growth: 0.3, zones: [
      { type: "rect", a: [-0.3 * c, -0.3 * c], b: [1.6 * c, 0.3 * c], h: 0.04 * c / f, blend: 0.25 },          // around the section
      { type: "rect", a: [0.9 * c, -0.4 * c], b: [4 * c, 0.4 * c], h: 0.1 * c / f, blend: 0.25 }] });          // near wake
    if (o.Re > 2e4) {                 // turbulent (Spalart-Allmaras): boundary-layer cells down to y+ ~ 1 on the section
      const Cf = 0.026 / Math.pow(o.Re, 1 / 7), ut = U * Math.sqrt(Cf / 2), y1 = (o.yplus || 1) * mp.mu / mp.rho / ut;
      const r = o.ratio || 1.2, hEnd = 0.005 * c / f, n = Math.max(8, Math.ceil(Math.log(hEnd / y1) / Math.log(r)) + 1);
      sk.mesh.layers = [{ ents: body, first: y1, ratio: r, n }];
    }
    sk.airfoil = { up: o.up, code: o.code, chord: c, alpha: o.alpha, Re: o.Re, U, rho: mp.rho, mu: mp.mu, body, upper, far: [b.id, t.id, l.id] };
    FS.airfoilSetAlpha(sk, o.alpha);
    return sk;
  };
  /* turn the free stream to angle of attack alpha (degrees) */
  FS.airfoilSetAlpha = function (sk, alpha) {
    const A = sk.airfoil, a = alpha * Math.PI / 180; A.alpha = alpha;
    for (const id of A.far) { const e = sk.byId(id); e.bc.flowVal = [A.U * Math.cos(a), A.U * Math.sin(a), 0]; }
  };
  /* loads from a solution vector U (default: the solver's own) */
  FS.airfoilLoads = function (s, Uv) {
    const sk = s.sk, A = sk.airfoil, m = s.m, U = Uv || s.U, c = A.chord, q = 0.5 * A.rho * A.U * A.U, a = A.alpha * Math.PI / 180;
    const R = Uv ? s.assemble(U, s.sNow == null ? 1 : s.sNow, false) : s.reactions();
    const isBody = new Set(A.body), nodes = new Set(), X = m.X;
    for (let bb = 0; bb < m.nb; bb++) if (isBody.has(m.bTag[bb])) for (let k = 0; k < 3; k++) nodes.add(m.bNodes[3 * bb + k]);
    let fx = 0, fy = 0, mz = 0; const xc = 0.25 * c, yc = 0;
    for (const n of nodes) { const Fx = -R[s.ou + n], Fy = -R[s.ov + n]; fx += Fx; fy += Fy; mz += (X[2 * n] - xc) * Fy - (X[2 * n + 1] - yc) * Fx; }
    // pressure force: on the body, p acts along the fluid's outward normal (into the body)
    const pv = FS.airfoilPressure(s, U), NE = [[0.6872983346207417, 0.4, -0.08729833462074169], [0, 1, 0], [-0.08729833462074169, 0.4, 0.6872983346207417]];
    let px = 0, py = 0;
    for (let bb = 0; bb < m.nb; bb++) {
      if (!isBody.has(m.bTag[bb])) continue;
      for (let g = 0; g < 3; g++) {
        let p = 0; for (let k = 0; k < 3; k++) p += NE[g][k] * pv[m.bNodes[3 * bb + k]];
        const w = m.bw[3 * bb + g]; px += p * m.bnx[3 * bb + g] * w; py += p * m.bny[3 * bb + g] * w;
      }
    }
    const ld = [-Math.sin(a), Math.cos(a)], dd = [Math.cos(a), Math.sin(a)];
    const L = fx * ld[0] + fy * ld[1], D = fx * dd[0] + fy * dd[1], Dp = px * dd[0] + py * dd[1], Lp = px * ld[0] + py * ld[1];
    return { L, D, Dp, Df: D - Dp, Lp, M: -mz, Cl: L / (q * c), Cd: D / (q * c), Cdp: Dp / (q * c), Cdf: (D - Dp) / (q * c), Cm: -mz / (q * c * c), LD: L / D, q };
  };
  /* nodal pressure (P2 nodes, from the P1 pressure) for a solution vector */
  FS.airfoilPressure = function (s, U) {
    if (U === s.U || !U) return s.field("p");
    const keep = [s.U, s.cache]; s.U = U; s.cache = null; try { return s.field("p").slice(); } finally { [s.U, s.cache] = keep; }
  };
  /* Cp along the surface: { up: [[x/c, Cp]...], lo: [...] }, free-stream pressure from far upstream */
  FS.airfoilCp = function (s) {
    const sk = s.sk, A = sk.airfoil, m = s.m, c = A.chord, q = 0.5 * A.rho * A.U * A.U, p = s.field("p"), X = m.X;
    const pinf = s.evaluate(-0.7 * A.up * c, 0, "p") || 0, isUp = new Set(A.upper), isBody = new Set(A.body), U = new Map(), L = new Map();
    for (let bb = 0; bb < m.nb; bb++) {
      const t = m.bTag[bb]; if (!isBody.has(t)) continue;
      for (let k = 0; k < 3; k++) { const n = m.bNodes[3 * bb + k]; (isUp.has(t) ? U : L).set(n, [X[2 * n] / c, (p[n] - pinf) / q]); }
    }
    const srt = (M) => Array.from(M.values()).sort((a, b) => a[0] - b[0]);
    return { up: srt(U), lo: srt(L), pinf };
  };
})(FS);
