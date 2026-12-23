/* Copyright (c) 2026 Ryan Liu. All rights reserved. Multiphysics Studio Student - proprietary; see LICENSE.md.
   Copying, redistributing or reselling this file or the app is prohibited without written permission. */
/* geometry.js - sketch entities, closed loops, even-odd domain, JSON */
var FS = (typeof FS !== "undefined") ? FS : {};
(function (FS) {
  "use strict";
  const TAU = 2 * Math.PI;
  FS.VERSION = "1.12.0";
  FS.CAPS = FS.CAPS || { transient: true };    // the in-browser solver runs transient analyses (BDF2)
  FS.ELEMENT = FS.ELEMENT || "P2";
  FS.FLOW_TYPES = ["wall", "moving", "rotating", "inlet", "flowrate", "pressure", "outlet", "slip", "periodic"];
  FS.HEAT_TYPES = ["insulated", "temperature", "flux", "convection", "radiation", "convrad"];
  const wrap = (a) => { a %= TAU; return a < 0 ? a + TAU : a; };
  const defaultBC = () => ({ flow: "wall", flowVal: [0, 0], heat: "insulated", heatVal: [0, 0] });
  FS.defaultBC = defaultBC;
  const hyp = (x, y) => Math.sqrt(x * x + y * y);

  class Line {
    constructor(p0, p1) { this.kind = "line"; this.p0 = [p0[0], p0[1]]; this.p1 = [p1[0], p1[1]]; this.bc = defaultBC(); this.h = null; this.id = -1; }
    point(t) { return [this.p0[0] + t * (this.p1[0] - this.p0[0]), this.p0[1] + t * (this.p1[1] - this.p0[1])]; }
    length() { return hyp(this.p1[0] - this.p0[0], this.p1[1] - this.p0[1]); }
    endpoints() { return [this.p0, this.p1]; }
    curved() { return false; }
    nseg(h) { return Math.max(1, Math.ceil(this.length() / h - 1e-9)); }
    project(p) {
      const dx = this.p1[0] - this.p0[0], dy = this.p1[1] - this.p0[1], L2 = dx * dx + dy * dy;
      let t = L2 > 0 ? ((p[0] - this.p0[0]) * dx + (p[1] - this.p0[1]) * dy) / L2 : 0;
      t = Math.min(1, Math.max(0, t));
      return { pt: this.point(t), t };
    }
    snapPoints() { return [this.p0, this.p1, this.point(0.5)]; }
    params() { return [this.p0[0], this.p0[1], this.p1[0], this.p1[1]]; }
    paramNames() { return ["x1", "y1", "x2", "y2"]; }
    setParams(v) { this.p0 = [v[0], v[1]]; this.p1 = [v[2], v[3]]; }
    describe() { return `Line (${f(this.p0[0])}, ${f(this.p0[1])}) → (${f(this.p1[0])}, ${f(this.p1[1])}), L = ${f(this.length())}`; }
    toJSON() { return { kind: "line", p0: this.p0, p1: this.p1, bc: this.bc, h: this.h }; }
  }

  class Arc {
    constructor(c, r, a0, sweep) { this.kind = "arc"; this.c = [c[0], c[1]]; this.r = r; this.a0 = a0; this.sweep = sweep; this.bc = defaultBC(); this.h = null; this.id = -1; }
    static fromCenter(c, ps, pe, ccw) {
      const r = hyp(ps[0] - c[0], ps[1] - c[1]);
      const a0 = Math.atan2(ps[1] - c[1], ps[0] - c[0]), a1 = Math.atan2(pe[1] - c[1], pe[0] - c[0]);
      let sw = wrap(a1 - a0); if (sw < 1e-12) sw = TAU;
      if (!ccw) sw -= TAU;
      return new Arc(c, r, a0, sw);
    }
    static from3(p0, p1, pm) {
      const cc = FS.circle3(p0, p1, pm); if (!cc) return null;
      const [c, r] = cc;
      const a0 = Math.atan2(p0[1] - c[1], p0[0] - c[0]), a1 = Math.atan2(p1[1] - c[1], p1[0] - c[0]), am = Math.atan2(pm[1] - c[1], pm[0] - c[0]);
      const sw = wrap(a1 - a0);
      return wrap(am - a0) <= sw ? new Arc(c, r, a0, sw) : new Arc(c, r, a0, sw - TAU);
    }
    point(t) { const a = this.a0 + t * this.sweep; return [this.c[0] + this.r * Math.cos(a), this.c[1] + this.r * Math.sin(a)]; }
    length() { return Math.abs(this.sweep) * this.r; }
    endpoints() { return [this.point(0), this.point(1)]; }
    curved() { return true; }
    nseg(h) { return Math.max(1, Math.ceil(this.length() / h - 1e-9), Math.ceil(Math.abs(this.sweep) / (Math.PI / 12))); }
    project(p) {
      const th = Math.atan2(p[1] - this.c[1], p[0] - this.c[0]);
      const rel = this.sweep >= 0 ? wrap(th - this.a0) : wrap(this.a0 - th);
      const t = rel / Math.abs(this.sweep);
      if (t <= 1) return { pt: this.point(t), t };
      const e0 = this.point(0), e1 = this.point(1);
      return hyp(p[0] - e0[0], p[1] - e0[1]) < hyp(p[0] - e1[0], p[1] - e1[1]) ? { pt: e0, t: 0 } : { pt: e1, t: 1 };
    }
    snapPoints() { return [this.point(0), this.point(1), this.c, this.point(0.5)]; }
    params() { return [this.c[0], this.c[1], this.r, this.a0 * 180 / Math.PI, this.sweep * 180 / Math.PI]; }
    paramNames() { return ["cx", "cy", "r", "start°", "sweep°"]; }
    setParams(v) { this.c = [v[0], v[1]]; this.r = v[2]; this.a0 = v[3] * Math.PI / 180; this.sweep = v[4] * Math.PI / 180; }
    describe() { return `Arc c=(${f(this.c[0])}, ${f(this.c[1])}) r=${f(this.r)} sweep ${f(this.sweep * 180 / Math.PI)}°`; }
    toJSON() { return { kind: "arc", c: this.c, r: this.r, a0: this.a0, sweep: this.sweep, bc: this.bc, h: this.h }; }
  }

  class Circle {
    constructor(c, r) { this.kind = "circle"; this.c = [c[0], c[1]]; this.r = r; this.bc = defaultBC(); this.h = null; this.id = -1; }
    point(t) { const a = TAU * t; return [this.c[0] + this.r * Math.cos(a), this.c[1] + this.r * Math.sin(a)]; }
    length() { return TAU * this.r; }
    endpoints() { return null; }
    curved() { return true; }
    nseg(h) { return Math.max(12, Math.ceil(this.length() / h - 1e-9)); }
    project(p) { const th = wrap(Math.atan2(p[1] - this.c[1], p[0] - this.c[0])); return { pt: this.point(th / TAU), t: th / TAU }; }
    snapPoints() { return [this.c, this.point(0), this.point(0.25), this.point(0.5), this.point(0.75)]; }
    params() { return [this.c[0], this.c[1], this.r]; }
    paramNames() { return ["cx", "cy", "r"]; }
    setParams(v) { this.c = [v[0], v[1]]; this.r = v[2]; }
    describe() { return `Circle c=(${f(this.c[0])}, ${f(this.c[1])}) r=${f(this.r)}`; }
    toJSON() { return { kind: "circle", c: this.c, r: this.r, bc: this.bc, h: this.h }; }
  }


  /* ---- safe expression compiler for equation-driven curves (no eval): numbers, one variable, + - * / ^,
     unary minus, parentheses, implicit multiplication (2x, 3(x+1), x sin(x)), pi, e and the usual functions */
  const FUNCS = { sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan, sinh: Math.sinh, cosh: Math.cosh, tanh: Math.tanh,
    exp: Math.exp, ln: Math.log, log: Math.log, log10: Math.log10, sqrt: Math.sqrt, abs: Math.abs, sign: Math.sign, floor: Math.floor, ceil: Math.ceil, round: Math.round, cbrt: Math.cbrt };
  FS.curveExpr = function (src, vars) {
    vars = vars || ["x"];
    const s = String(src == null ? "" : src).replace(/\s+/g, "").replace(/\*\*/g, "^").replace(/[·×]/g, "*").replace(/π/g, "pi");
    if (!s) throw new Error("Empty equation");
    if (s.length > 400) throw new Error("Equation too long");
    let i = 0;
    const err = (m) => { throw new Error(m + (i < s.length ? ` near “${s.slice(i, i + 6)}”` : "")); };
    const peek = () => s[i];
    // grammar: expr = term {(+|-) term}; term = unary {(*|/|implicit) unary}; unary = -unary | power; power = atom [^ unary]
    function expr() { let a = term(); while (peek() === "+" || peek() === "-") { const op = s[i++], b = term(), A = a; a = op === "+" ? (v) => A(v) + b(v) : (v) => A(v) - b(v); } return a; }
    function startsAtom() { const c = peek(); return c !== undefined && (/[0-9.a-zA-Z_(]/.test(c)); }
    function term() {
      let a = unary();
      for (;;) {
        if (peek() === "*" || peek() === "/") { const op = s[i++], b = unary(), A = a; a = op === "*" ? (v) => A(v) * b(v) : (v) => A(v) / b(v); }
        else if (startsAtom()) { const b = power(), A = a; a = (v) => A(v) * b(v); }      // implicit multiplication
        else return a;
      }
    }
    function unary() { if (peek() === "-") { i++; const a = unary(); return (v) => -a(v); } if (peek() === "+") { i++; return unary(); } return power(); }
    function power() { const a = atom(); if (peek() === "^") { i++; const b = unary(); return (v) => Math.pow(a(v), b(v)); } return a; }
    function atom() {
      const c = peek();
      if (c === "(") { i++; const a = expr(); if (peek() !== ")") err("Missing )"); i++; return a; }
      if (/[0-9.]/.test(c || "")) {
        const m = /^(\d+\.?\d*|\.\d+)(e[+-]?\d+)?/i.exec(s.slice(i)); if (!m) err("Bad number");
        i += m[0].length; const k = +m[0]; return () => k;
      }
      const m = /^[a-zA-Z_][a-zA-Z_0-9]*/.exec(s.slice(i)); if (!m) err(c === undefined ? "Unexpected end" : "Unexpected “" + c + "”");
      let name = m[0];
      // a run like "xsin" or "2pix": take the longest known name at the front
      const known = Object.keys(FUNCS).concat(vars, ["pi", "e"]).sort((a, b) => b.length - a.length);
      if (!(name in FUNCS) && !vars.includes(name) && name !== "pi" && name !== "e") { const k = known.find((n) => name.startsWith(n)); if (!k) err("Unknown name “" + name + "”"); name = k; }
      i += name.length;
      if (name in FUNCS) {
        const fn = FUNCS[name]; let arg;
        if (peek() === "(") { i++; arg = expr(); if (peek() !== ")") err("Missing )"); i++; } else arg = power();
        return (v) => fn(arg(v));
      }
      if (name === "pi") return () => Math.PI;
      if (name === "e") return () => Math.E;
      const vi = vars.indexOf(name); return (v) => v[vi];
    }
    const f = expr(); if (i < s.length) err("Unexpected “" + s[i] + "”");
    return (...v) => f(v);
  };

  /* ---- Spline: a smooth curve through points (SolidWorks style). Piecewise cubic Bézier: segment j runs from
     P_j to P_j+1 with control points P_j + m_j L_j/3 and P_j+1 - m_j+1 L_j/3 (L_j = chord length), so the
     handles drawn at P ± m L/3 are the control polygon. m_i is the tangent: the user's handle (tans[i]) or the
     automatic Bessel tangent (a parabola through the neighbours). Parameter t in [0,1] is arc length.
     An equation-driven curve is a spline whose points and tangents are sampled from y = f(x) or x(t), y(t)
     (eq: {type, fy, fx, a, b, k (model units per display unit), ox, oy}); it moves as a rigid body. */
  const SUB = 24;
  class Spline {
    constructor(pts, opt) {
      opt = opt || {};
      this.kind = "spline"; this.pts = pts.map((p) => [p[0], p[1]]);
      this.tans = (opt.tans || []).slice(0, this.pts.length).map((t) => t ? [t[0], t[1]] : null);
      while (this.tans.length < this.pts.length) this.tans.push(null);
      this.closed = !!opt.closed && this.pts.length >= 3; this.eq = opt.eq ? Object.assign({}, opt.eq) : null;
      this.bc = defaultBC(); this.h = null; this.id = -1; this._key = NaN; this._c = null;
    }
    nseg() { return this.closed ? this.pts.length : this.pts.length - 1; }
    chord(j) { const n = this.pts.length, a = this.pts[j % n], b = this.pts[(j + 1) % n]; return hyp(b[0] - a[0], b[1] - a[1]); }
    /* tangent (per unit length) at point i */
    tangent(i) {
      const n = this.pts.length, P = this.pts, T = this.tans[i];
      if (T) return T;
      const unit = (a, b) => { const L = hyp(b[0] - a[0], b[1] - a[1]) || 1e-300; return [(b[0] - a[0]) / L, (b[1] - a[1]) / L, L]; };
      if (n === 2) { const u = unit(P[0], P[1]); return [u[0], u[1]]; }
      const bessel = (a, b, c) => { const u = unit(a, b), w = unit(b, c), s = u[2] + w[2]; const m = [(u[0] * w[2] + w[0] * u[2]) / s, (u[1] * w[2] + w[1] * u[2]) / s], L = hyp(m[0], m[1]) || 1; return [m[0] / L, m[1] / L]; };
      if (this.closed || (i > 0 && i < n - 1)) return bessel(P[(i - 1 + n) % n], P[i], P[(i + 1) % n]);
      // free end: mirror the neighbour's tangent about the chord (natural end)
      const j = i === 0 ? 1 : n - 2, mj = this.tangent(j), c = i === 0 ? unit(P[0], P[1]) : unit(P[n - 2], P[n - 1]);
      const d = 2 * (mj[0] * c[0] + mj[1] * c[1]); return [d * c[0] - mj[0], d * c[1] - mj[1]];
    }
    ctrl(j) {             // Bézier control points of segment j
      const n = this.pts.length, a = this.pts[j % n], b = this.pts[(j + 1) % n], L = this.chord(j) / 3, ma = this.tangent(j % n), mb = this.tangent((j + 1) % n);
      return [a, [a[0] + ma[0] * L, a[1] + ma[1] * L], [b[0] - mb[0] * L, b[1] - mb[1] * L], b];
    }
    bez(j, s) {
      const [a, b, c, d] = this.ctrl(j), u = 1 - s, A = u * u * u, B = 3 * u * u * s, C = 3 * u * s * s, D = s * s * s;
      return [A * a[0] + B * b[0] + C * c[0] + D * d[0], A * a[1] + B * b[1] + C * c[1] + D * d[1]];
    }
    key() { let h = this.closed ? 7.13 : 3.71, g = 1.3; const P = this.pts, T = this.tans; for (let i = 0; i < P.length; i++) { h += P[i][0] * (1.17 + i * 0.731) + P[i][1] * (2.03 + i * 0.317); g += P[i][0] * P[i][1] * (i + 1); if (T[i]) h += 5.1 * T[i][0] + 7.3 * T[i][1] * (i + 2); } return h * 1e3 + g + P.length; }
    cache() {
      const k = this.key(); if (this._c && k === this._key) return this._c;
      const ns = Math.max(1, this.nseg()), N = ns * SUB, xs = new Float64Array(N + 1), ys = new Float64Array(N + 1), cum = new Float64Array(N + 1);
      for (let j = 0; j < ns; j++) { const C = this.ctrl(j); for (let q = j ? 1 : 0; q <= SUB; q++) { const s = q / SUB, u = 1 - s, A = u * u * u, B = 3 * u * u * s, Cc = 3 * u * s * s, D = s * s * s, idx = j * SUB + q; xs[idx] = A * C[0][0] + B * C[1][0] + Cc * C[2][0] + D * C[3][0]; ys[idx] = A * C[0][1] + B * C[1][1] + Cc * C[2][1] + D * C[3][1]; } }
      let turn = 0, pa = null;
      for (let q = 1; q <= N; q++) {
        cum[q] = cum[q - 1] + hyp(xs[q] - xs[q - 1], ys[q] - ys[q - 1]);
        const a = Math.atan2(ys[q] - ys[q - 1], xs[q] - xs[q - 1]); if (pa != null) { let d = a - pa; d -= TAU * Math.round(d / TAU); turn += Math.abs(d); } pa = a;
      }
      this._key = k; this._c = { xs, ys, cum, N, L: cum[N] || 1e-300, turn };
      return this._c;
    }
    /* sample index (fractional) <-> t */
    _at(t) {
      const c = this.cache(); let target;
      if (this.closed) { t = t - Math.floor(t); } else t = Math.min(1, Math.max(0, t));
      target = t * c.L;
      let lo = 0, hi = c.N; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (c.cum[m] <= target) lo = m; else hi = m; }
      const seg = c.cum[hi] - c.cum[lo], f = seg > 0 ? (target - c.cum[lo]) / seg : 0, g = lo + f;
      const j = Math.min(Math.floor(g / SUB), Math.max(0, this.nseg() - 1));
      return [j, Math.min(1, g / SUB - j)];
    }
    point(t) { const [j, s] = this._at(t); return this.bez(j, s); }
    get sweep() { return this.cache().turn; }        // total turning angle: how strongly it bends (sampling density)
    turning() { return this.cache().turn; }
    length() { return this.cache().L; }
    endpoints() { return this.closed ? null : [this.pts[0], this.pts[this.pts.length - 1]]; }
    curved() { return true; }
    nseg(h) { if (h === undefined) return this.closed ? this.pts.length : this.pts.length - 1; return Math.max(this.closed ? 12 : 1, Math.ceil(this.length() / h - 1e-9), Math.ceil(this.turning() / (Math.PI / 12))); }
    project(p) {
      const c = this.cache(); let bi = 0, bd = Infinity;
      for (let q = 0; q <= c.N; q++) { const d = (c.xs[q] - p[0]) ** 2 + (c.ys[q] - p[1]) ** 2; if (d < bd) { bd = d; bi = q; } }
      const tq = (q) => c.cum[Math.max(0, Math.min(c.N, q))] / c.L;
      let a = bi > 0 ? tq(bi - 1) : (this.closed ? tq(c.N - 1) - 1 : 0), b = bi < c.N ? tq(bi + 1) : (this.closed ? 1 + tq(1) : 1);
      const D = (t) => { const q = this.point(t); return (q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2; };
      const gr = 0.6180339887498949; let x1 = b - gr * (b - a), x2 = a + gr * (b - a), f1 = D(x1), f2 = D(x2);
      for (let it = 0; it < 48; it++) { if (f1 < f2) { b = x2; x2 = x1; f2 = f1; x1 = b - gr * (b - a); f1 = D(x1); } else { a = x1; x1 = x2; f1 = f2; x2 = a + gr * (b - a); f2 = D(x2); } }
      let t = (a + b) / 2;
      if (this.closed) t = t - Math.floor(t); else t = Math.min(1, Math.max(0, t));
      if (!this.closed) { for (const te of [0, 1]) if (D(te) < D(t)) t = te; }
      return { pt: this.point(t), t };
    }
    /* polyline of the curve (dense samples) for intersections and drawing */
    poly() { const c = this.cache(), out = []; for (let q = 0; q <= c.N; q++) out.push([c.xs[q], c.ys[q], c.cum[q] / c.L]); return out; }
    snapPoints() { const s = this.pts.map((p) => p); if (!this.closed) s.push(this.point(0.5)); return s; }
    params() { return this.eq ? [this.eq.ox || 0, this.eq.oy || 0] : [].concat(...this.pts); }
    paramNames() { return this.eq ? ["Δx", "Δy"] : this.pts.flatMap((p, i) => ["x" + (i + 1), "y" + (i + 1)]); }
    setParams(v) {
      if (this.eq) { const dx = v[0] - (this.eq.ox || 0), dy = v[1] - (this.eq.oy || 0); this.pts = this.pts.map((p) => [p[0] + dx, p[1] + dy]); this.eq.ox = v[0]; this.eq.oy = v[1]; return; }
      for (let i = 0; i < this.pts.length; i++) this.pts[i] = [v[2 * i], v[2 * i + 1]];
    }
    /* constraint-solver interface: the free parameters, the named points (s start, t end, k<i> through-point) */
    pointKeys() { if (this.eq) return this.closed ? ["k0"] : ["s", "t"]; const n = this.pts.length; return this.closed ? this.pts.map((_, i) => "k" + i) : ["s"].concat(this.pts.slice(1, -1).map((_, i) => "k" + (i + 1)), ["t"]); }
    pointIndex(k) { return k === "s" ? 0 : k === "t" ? this.pts.length - 1 : +String(k).slice(1) || 0; }
    pointFrom(v, k) {
      const i = this.pointIndex(k);
      if (this.eq) { const p = this.pts[i]; return [p[0] + v[0] - (this.eq.ox || 0), p[1] + v[1] - (this.eq.oy || 0)]; }
      return [v[2 * i], v[2 * i + 1]];
    }
    /* t of through-point i, unit tangent at t */
    knotT(i) { const c = this.cache(); return c.cum[Math.min(c.N, i * SUB)] / c.L; }
    tangentAt(t) {
      const h = 1e-6, a = this.point(this.closed ? t - h : Math.max(0, t - h)), b = this.point(this.closed ? t + h : Math.min(1, t + h)), L = hyp(b[0] - a[0], b[1] - a[1]) || 1e-300;
      return [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
    }
    /* the part between t0 < t1 (closed: t may run past 1), keeping the shape (exact end tangents) */
    sub(t0, t1) {
      const ts = [t0];
      const n = this.pts.length, kn = this.pts.map((_, i) => this.knotT(i));
      for (let w = this.closed ? -1 : 0; w <= (this.closed ? 1 : 0); w++) for (const k of kn) { const t = k + w; if (t > t0 + 1e-6 && t < t1 - 1e-6) ts.push(t); }
      ts.push(t1); ts.sort((a, b) => a - b);
      // the end intervals are partial segments: extra points there keep the shape (error ~ h^4)
      const isKnot = (t) => kn.some((k) => Math.abs(((t - k) % 1 + 1.5) % 1 - 0.5) < 1e-6), parts = [];
      if (!isKnot(ts[0]) || ts.length === 2) parts.push([ts[0], ts[1]]);
      if (ts.length > 2 && !isKnot(ts[ts.length - 1])) parts.push([ts[ts.length - 2], ts[ts.length - 1]]);
      for (const [lo, hi] of parts) for (const f of [0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875]) ts.push(lo + f * (hi - lo));
      ts.sort((a, b) => a - b);
      const sp = new Spline(ts.map((t) => this.point(t)), { tans: ts.map((t) => this.tangentAt(t)) });
      void n; return sp;
    }
    /* image under a point map f (move, rotate, scale, mirror); an equation curve stays one only when moved */
    mapped(f) {
      const P = this.pts.map(f), T = this.pts.map((p, i) => { const m = this.tangent(i), e = 1e-6 * (this.length() || 1), q = f([p[0] + e * m[0], p[1] + e * m[1]]), pp = P[i], L = hyp(q[0] - pp[0], q[1] - pp[1]) || 1e-300, M = hyp(m[0], m[1]); return [(q[0] - pp[0]) / L * M, (q[1] - pp[1]) / L * M]; });
      let eq = null;
      if (this.eq) { const d0 = [P[0][0] - this.pts[0][0], P[0][1] - this.pts[0][1]], ok = this.pts.every((p, i) => Math.abs(P[i][0] - p[0] - d0[0]) + Math.abs(P[i][1] - p[1] - d0[1]) < 1e-9 * (this.length() || 1)); if (ok) eq = Object.assign({}, this.eq, { ox: (this.eq.ox || 0) + d0[0], oy: (this.eq.oy || 0) + d0[1] }); }
      return new Spline(P, { tans: T.map((t, i) => this.eq || this.tans[i] ? t : null), closed: this.closed, eq });
    }
    /* offset copy: each through-point moves d along the left normal, same tangents (an approximation for tight bends) */
    offsetBy(d) {
      const tans = this.pts.map((_, i) => this.tangent(i));
      return new Spline(this.pts.map((p, i) => { const m = tans[i], L = hyp(m[0], m[1]) || 1; return [p[0] - m[1] / L * d, p[1] + m[0] / L * d]; }), { tans: this.tans.map((t, i) => t ? tans[i] : null), closed: this.closed });
    }
    withParams(v) { const c = new Spline(this.pts, { tans: this.tans, closed: this.closed, eq: this.eq }); c.setParams(v); return c; }
    /* resample an equation curve (after editing the equation or the limits) */
    rebuild() {
      const q = this.eq; if (!q) return this;
      const S = FS.sampleEquation(q); this.pts = S.pts; this.tans = S.tans; this.closed = S.closed; this._c = null; this._key = NaN;
      return this;
    }
    describe() { return this.eq ? `Equation curve ${this.eq.type === "parametric" ? `x = ${this.eq.fx}, y = ${this.eq.fy}` : `y = ${this.eq.fy}`}` : `Spline, ${this.pts.length} points${this.closed ? " (closed)" : ""}, L = ${f(this.length())}`; }
    toJSON() { return { kind: "spline", pts: this.pts, tans: this.tans, closed: this.closed, eq: this.eq || undefined, bc: this.bc, h: this.h }; }
  }
  FS.Spline = Spline;

  /* sample an equation definition: explicit y = f(x), x in [a, b]; parametric x(t), y(t), t in [a, b].
     Values are in display length units, multiplied by k (model units per display unit), then offset by (ox, oy).
     The points are spread by arc length and curvature; the tangents are the curve's own (finite differences). */
  FS.sampleEquation = function (q) {
    const a = +q.a, b = +q.b;
    if (!isFinite(a) || !isFinite(b) || !(b > a)) throw new Error("The end value must be larger than the start value");
    const par = q.type === "parametric", k = +q.k || 1, ox = +q.ox || 0, oy = +q.oy || 0;
    const FX = par ? FS.curveExpr(q.fx, ["t"]) : null, FY = FS.curveExpr(q.fy, par ? ["t"] : ["x"]);
    const at = (t) => par ? [k * FX(t) + ox, k * FY(t) + oy] : [k * t + ox, k * FY(t) + oy];
    // dense pre-sampling to place points evenly in "arc length + turning"
    const M = 2000, P = [];
    for (let i = 0; i <= M; i++) { const t = a + (b - a) * i / M, p = at(t); if (!isFinite(p[0]) || !isFinite(p[1])) throw new Error(`The curve is undefined at ${par ? "t" : "x"} = ${+t.toPrecision(6)}`); P.push(p); }
    let Ltot = 0; for (let i = 1; i <= M; i++) Ltot += hyp(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]);
    if (!(Ltot > 0)) throw new Error("The curve has zero length");
    const w = [0]; let pa = null;
    for (let i = 1; i <= M; i++) {
      const ds = hyp(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]), an = Math.atan2(P[i][1] - P[i - 1][1], P[i][0] - P[i - 1][0]);
      let dt = 0; if (pa != null && ds > 0) { dt = an - pa; dt -= TAU * Math.round(dt / TAU); } if (ds > 0) pa = an;
      w.push(w[i - 1] + ds / Ltot + Math.abs(dt) / (Math.PI / 8) / 16);
    }
    const W = w[M], nPts = Math.max(8, Math.min(160, Math.ceil(W * 24)));
    const ts = []; let j = 0;
    for (let s = 0; s <= nPts; s++) { const target = W * s / nPts; while (j < M && w[j + 1] < target) j++; const f2 = w[j + 1] > w[j] ? (target - w[j]) / (w[j + 1] - w[j]) : 0; ts.push(a + (b - a) * Math.min(1, (j + f2) / M)); }
    ts[0] = a; ts[nPts] = b;
    const closed = hyp(P[M][0] - P[0][0], P[M][1] - P[0][1]) < 1e-9 * Ltot;
    if (closed) ts.pop();
    const h = (b - a) * 1e-6;
    const pts = ts.map(at), tans = ts.map((t) => { const p1 = at(Math.min(b, t + h)), p0 = at(Math.max(a, t - h)); let dx = p1[0] - p0[0], dy = p1[1] - p0[1], L = hyp(dx, dy); if (!(L > 0)) return null; return [dx / L, dy / L]; });
    return { pts, tans, closed };
  };

  function f(x) { return (+x).toPrecision(4).replace(/\.?0+$/, "").replace(/\.?0+e/, "e"); }
  FS.fmt = f;
  FS.Line = Line; FS.Arc = Arc; FS.Circle = Circle;

  FS.circle3 = function (a, b, c) {
    const d = 2 * (a[0] * (b[1] - c[1]) + b[0] * (c[1] - a[1]) + c[0] * (a[1] - b[1]));
    if (Math.abs(d) < 1e-14) return null;
    const A = a[0] * a[0] + a[1] * a[1], B = b[0] * b[0] + b[1] * b[1], C = c[0] * c[0] + c[1] * c[1];
    const ux = (A * (b[1] - c[1]) + B * (c[1] - a[1]) + C * (a[1] - b[1])) / d;
    const uy = (A * (c[0] - b[0]) + B * (a[0] - c[0]) + C * (b[0] - a[0])) / d;
    return [[ux, uy], hyp(a[0] - ux, a[1] - uy)];
  };

  FS.entityFromJSON = function (d) {
    let e;
    if (d.kind === "line") e = new Line(d.p0, d.p1);
    else if (d.kind === "arc") e = new Arc(d.c, d.r, d.a0, d.sweep);
    else if (d.kind === "spline") e = new Spline(d.pts, { tans: d.tans, closed: d.closed, eq: d.eq });
    else e = new Circle(d.c, d.r);
    e.bc = Object.assign(defaultBC(), d.bc || {});
    e.h = d.h == null ? null : d.h;
    return e;
  };

  /* mesh controls: growth = how fast elements grow away from fine regions (size gain per unit
     distance); zones = refinement regions {type:"circle",c,r,h} / {type:"rect",a,b,h};
     points = singularity refinement {p,h0,g,R}: h(r) = h0 + g r for r < R;
     autoCorners = radial refinement at re-entrant (singular) corners, h0 = cornerRatio * h */
  FS.defaultMeshControls = () => ({ growth: 0.3, zones: [], points: [], autoCorners: true, cornerRatio: 0.25, cornerGrowth: 0.25, wallRefine: 0 });
  FS.DEFAULT_PHYSICS = { nu: 0.01, kappa: 0.01, beta: 0, gdir: [0, -1], Tref: 0, Q: 0, g: 1, solveFlow: true, solveHeat: true, h: 0.05 };
  /* real-unit physics for new sketches: gravity g [m/s2], reference temperature Tref [K], mesh size h [m] */
  FS.REAL_PHYSICS = { gdir: [0, -1], g: 9.81, Tref: 293.15, pref: 101325, Q: 0, solveFlow: true, solveHeat: true, h: 0.002 };

  class Sketch {
    constructor() {
      this.entities = []; this.physics = JSON.parse(JSON.stringify(FS.DEFAULT_PHYSICS)); this.nextId = 0; this.mesh = FS.defaultMeshControls();
      this.regions = [];        // material assignments: {seed:[x,y], mat:{...}, q: W/m3}
      this.ifaces = {};         // entity id -> "wall" | "open" for fluid|fluid interfaces
      this.regionDefaults = null; this.units = null;   // null: legacy non-dimensional model (see FS.ensureModel)
      this.patterns = [];       // pattern features {id, src, n, dir, d, nExpr?, dExpr?, def?} (sketchtools.js)
      this.vars = [];           // design variables {name, v (SI: m, or ° for angles), q} used by dimension expressions
      this.rel = [];            // persistent relations and dimensions (constraints.js)
    }
    add(e) { e.id = this.nextId++; this.entities.push(e); return e; }
    remove(e) { this.entities = this.entities.filter((x) => x !== e); }
    byId(i) { return this.entities.find((e) => e.id === i) || null; }
    bbox() {
      let lo = [Infinity, Infinity], hi = [-Infinity, -Infinity];
      for (const e of this.entities) for (let k = 0; k <= 32; k++) {
        const p = e.point(k / 32);
        lo = [Math.min(lo[0], p[0]), Math.min(lo[1], p[1])]; hi = [Math.max(hi[0], p[0]), Math.max(hi[1], p[1])];
      }
      if (!this.entities.length) return [[0, 0], [1, 1]];
      return [lo, hi];
    }
    scale() { const [lo, hi] = this.bbox(); return hyp(hi[0] - lo[0], hi[1] - lo[1]) || 1; }
    /* returns {loops:[[{e,rev}]], errors:[], bad:[[x,y]]} */
    loops() {
      const tol = 1e-6 * this.scale();
      const verts = [];
      const vid = (p) => {
        for (let i = 0; i < verts.length; i++) if (hyp(p[0] - verts[i][0], p[1] - verts[i][1]) <= tol) return i;
        verts.push(p); return verts.length - 1;
      };
      const loops = [], errors = [], bad = [];
      const inc = new Map(), ends = new Map();
      for (const e of this.entities) {
        const ep = e.endpoints();
        if (!ep) { loops.push([{ e, rev: false }]); continue; }
        const a = vid(ep[0]), b = vid(ep[1]);
        if (a === b) { loops.push([{ e, rev: false }]); continue; }
        ends.set(e.id, [a, b]);
        for (const v of [a, b]) { if (!inc.has(v)) inc.set(v, []); inc.get(v).push(e); }
      }
      for (const [v, es] of inc) if (es.length !== 2) { bad.push(verts[v]); errors.push(`point (${f(verts[v][0])}, ${f(verts[v][1])}) joins ${es.length} edge(s)`); }
      if (errors.length) return { loops, errors, bad };
      const used = new Set();
      for (const e of this.entities) {
        if (!ends.has(e.id) || used.has(e.id)) continue;
        const loop = []; let cur = e, rev = false; const start = ends.get(e.id)[0];
        for (let guard = 0; guard < 100000; guard++) {
          used.add(cur.id); loop.push({ e: cur, rev });
          const [a, b] = ends.get(cur.id); const tip = rev ? a : b;
          if (tip === start) break;
          const nxt = inc.get(tip).find((x) => x.id !== cur.id);
          const [na, nb] = ends.get(nxt.id);
          cur = nxt; rev = nb === tip;
        }
        loops.push(loop);
      }
      return { loops, errors, bad };
    }
    toJSON() { return { physics: this.physics, mesh: this.mesh, regions: this.regions, ifaces: this.ifaces, regionDefaults: this.regionDefaults, units: this.units, rel: this.rel || [], vars: this.vars && this.vars.length ? this.vars : undefined, patterns: this.patterns && this.patterns.length ? this.patterns : undefined, studies: this.studies && this.studies.length ? this.studies : undefined, labels: this.labels || [], airfoil: this.airfoil || undefined, entities: this.entities.map((e) => { const j = e.toJSON(); j.id = e.id; if (e.construction) j.construction = true; if (e.pat) { j.pat = e.pat; j.patI = e.patI; j.patSrc = e.patSrc; } return j; }) }; }
    static fromJSON(d) {
      const s = new Sketch();
      Object.assign(s.physics, d.physics || {});
      s.mesh = Object.assign(FS.defaultMeshControls(), d.mesh || {});
      s.regions = (d.regions || []).map((r) => ({ seed: r.seed.slice(), mat: Object.assign({}, r.mat), q: +r.q || 0 }));
      s.ifaces = Object.assign({}, d.ifaces || {});
      s.regionDefaults = d.regionDefaults ? JSON.parse(JSON.stringify(d.regionDefaults)) : null;
      s.labels = Array.isArray(d.labels) ? JSON.parse(JSON.stringify(d.labels)) : [];
      if (d.airfoil) s.airfoil = JSON.parse(JSON.stringify(d.airfoil));      // an airfoil analysis model (airfoil.js)      // the user's labels on result plots
      s.units = d.units ? Object.assign({}, d.units) : null;
      s.rel = (d.rel || []).map((r) => JSON.parse(JSON.stringify(r)));
      s.vars = (d.vars || []).map((v) => ({ name: String(v.name), v: +v.v, q: ["angle", "count"].includes(v.q) ? v.q : "length" }));   // design variables (constraints.js)
      s.patterns = (d.patterns || []).map((P) => JSON.parse(JSON.stringify(P)));
      s.studies = (d.studies || []).map((x) => JSON.parse(JSON.stringify(x)));   // saved design-study set-ups   // pattern features (sketchtools.js)
      for (const ed of d.entities || []) { const e = s.add(FS.entityFromJSON(ed)); if (ed.construction) e.construction = true; if (ed.pat) { e.pat = ed.pat; e.patI = ed.patI; e.patSrc = ed.patSrc; } }
      // entity ids are kept (relations, interfaces and patterns refer to them); older files without ids number in order
      if ((d.entities || []).every((ed) => Number.isInteger(ed.id)) && new Set(d.entities.map((ed) => ed.id)).size === s.entities.length) { s.entities.forEach((e, i) => { e.id = d.entities[i].id; }); s.nextId = s.entities.reduce((m, e) => Math.max(m, e.id + 1), 0); }
      return s;
    }
    clone() { return Sketch.fromJSON(JSON.parse(JSON.stringify(this.toJSON()))); }
  }
  FS.Sketch = Sketch;
  /* Sketches without a material model (older files, the benchmark examples) are non-dimensional:
     one custom fluid with rho = cp = 1, mu = nu, k = kappa, rho*beta*g = beta, holes for inner areas,
     and the heat source Q applied in every fluid area. */
  FS.ensureModel = function (sk) {
    if (sk.regionDefaults) { if (!sk.units) sk.units = { system: "mm", over: {} }; return sk; }
    const p = sk.physics;
    sk.regionDefaults = {
      outer: { id: "custom", name: "Custom fluid (ν, κ)", cat: "Custom", kind: "fluid", rho: 1, cp: 1, k: +p.kappa, mu: +p.nu, beta: +p.beta || 0, src: "U" },
      inner: { id: "void", name: "Empty (cut-out / hole)", cat: "Special", kind: "void", src: "U" },
    };
    p.g = 1; if (p.Tref == null) p.Tref = 0;
    if (!sk.units) sk.units = { system: "nd", over: {} };
    return sk;
  };
  /* a new, empty real-unit sketch */
  FS.newSketch = function (units) {
    const sk = new Sketch();
    sk.physics = JSON.parse(JSON.stringify(FS.REAL_PHYSICS));
    sk.regionDefaults = FS.defaultRegionDefaults();
    sk.units = units ? JSON.parse(JSON.stringify(units)) : { system: "mm", over: {} };
    return sk;
  };

  FS.rectangle = function (sk, x0, y0, x1, y1) {
    const P = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
    return [0, 1, 2, 3].map((i) => sk.add(new Line(P[i], P[(i + 1) % 4])));
  };

  /* even-odd point in polygons with y-band acceleration */
  class Domain {
    constructor(polys, edges) {
      this.edges = edges ? edges.slice() : [];
      if (!edges) for (const P of polys) for (let i = 0; i < P.length; i++) {
        const a = P[i], b = P[(i + 1) % P.length];
        this.edges.push([a[0], a[1], b[0], b[1]]);
      }
      let ylo = Infinity, yhi = -Infinity;
      for (const ed of this.edges) { ylo = Math.min(ylo, ed[1], ed[3]); yhi = Math.max(yhi, ed[1], ed[3]); }
      this.ylo = ylo; this.yhi = yhi;
      this.nb = Math.max(1, Math.min(512, Math.ceil(this.edges.length / 4)));
      this.bands = Array.from({ length: this.nb }, () => []);
      const H = (yhi - ylo) || 1;
      this.bh = H / this.nb;
      for (const ed of this.edges) {
        const y0 = Math.min(ed[1], ed[3]), y1 = Math.max(ed[1], ed[3]);
        const i0 = Math.max(0, Math.floor((y0 - ylo) / this.bh)), i1 = Math.min(this.nb - 1, Math.floor((y1 - ylo) / this.bh));
        for (let i = i0; i <= i1; i++) this.bands[i].push(ed);
      }
    }
    inside(x, y) {
      if (y < this.ylo || y > this.yhi) return false;
      const i = Math.min(this.nb - 1, Math.max(0, Math.floor((y - this.ylo) / this.bh)));
      let c = false;
      for (const [x0, y0, x1, y1] of this.bands[i]) {
        if ((y0 > y) !== (y1 > y)) {
          const xc = x0 + (y - y0) * (x1 - x0) / (y1 - y0);
          if (xc > x) c = !c;
        }
      }
      return c;
    }
  }
  FS.Domain = Domain;
})(FS);
if (typeof module !== "undefined") module.exports = FS;

