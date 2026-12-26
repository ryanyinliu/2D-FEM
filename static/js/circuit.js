/* Copyright (c) 2026 Ryan Liu. All rights reserved. Multiphysics Studio Student - proprietary; see LICENSE.md.
   Copying, redistributing or reselling this file or the app is prohibited without written permission. */
/* circuit.js - the Circuit Lab's analog engine: modified nodal analysis (MNA) in the time domain.
   - unknowns: node voltages (ground = node 0) and branch currents of voltage sources, inductors and motors;
   - Newton-Raphson on the nonlinear devices (diodes with SPICE junction limiting, Ebers-Moll BJTs with the Early
     effect, MOSFETs with a smooth square-law model and capacitances), trapezoidal integration with a backward-Euler
     step after every discontinuity, adaptive time steps that land exactly on events (PWM edges, code wake-ups);
   - mixed signal: after each step digital models read their inputs (with logic thresholds) and may switch their
     outputs; the step is then solved again at the same time point (delta cycles) so gate chains settle at once;
   - the LU factors are kept while the matrix does not change (linear circuits solve in O(n^2) per step);
   - warnings: overvoltage, overcurrent, power and junction temperature, floating inputs, shorts.
   SI units throughout. Behavioural devices (logic, drivers, sensors, microcontrollers) live in circparts.js. */
var FS = (typeof FS !== "undefined") ? FS : {};
(function (FS) {
  "use strict";
  const VT0 = 0.025852;     // thermal voltage kT/q at 300 K
  const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

  /* SPICE pn-junction voltage limiting (pnjlim): keeps Newton from jumping into exp overflow */
  function pnjlim(vnew, vold, vt, vcrit) {
    if (vnew > vcrit && Math.abs(vnew - vold) > 2 * vt) {
      if (vold > 0) { const arg = 1 + (vnew - vold) / vt; vnew = arg > 0 ? vold + vt * Math.log(arg) : vcrit; }
      else vnew = vt * Math.log(Math.max(vnew / vt, 1e-30));
    }
    return vnew;
  }

  /* ================================================================ simulator */
  /* dense LU with partial pivoting; circuit matrices are sparse, so each pivot row updates only its non-zero columns (same arithmetic, far fewer operations) */
  function luFactor(A, LU, p, N, nzc) { LU.sp = null; LU.set(A.length === N * N ? A : A.subarray(0, N * N)); let sing = false;
    for (let i = 0; i < N; i++) p[i] = i;
    for (let c = 0; c < N; c++) { const cN0 = c * N; let m = c, mv = Math.abs(LU[cN0 + c]); for (let r = c + 1; r < N; r++) { const v = Math.abs(LU[r * N + c]); if (v > mv) { mv = v; m = r; } }
      if (mv < 1e-300) { LU[cN0 + c] = 1e-18; sing = true; }
      if (m !== c) { const mN = m * N; for (let k = 0; k < N; k++) { const t = LU[cN0 + k]; LU[cN0 + k] = LU[mN + k]; LU[mN + k] = t; } const t = p[c]; p[c] = p[m]; p[m] = t; }
      const d = LU[cN0 + c]; let nn = 0; for (let k = c + 1; k < N; k++) if (LU[cN0 + k] !== 0) nzc[nn++] = k;
      for (let r = c + 1; r < N; r++) { const rN = r * N, f = LU[rN + c] / d; if (f === 0) continue; LU[rN + c] = f; for (let q = 0; q < nn; q++) { const k = nzc[q]; LU[rN + k] -= f * LU[cN0 + k]; } } }
    return sing; }
  /* the factors' non-zeros row by row (built once per factorisation): a solve then touches only them */
  let sLi = new Int32Array(0), sLv, sUi, sUv;   // scratch, grown as needed
  function luSparse(LU, N) { if (sLi.length < N * N) { sLi = new Int32Array(N * N); sUi = new Int32Array(N * N); sLv = new Float64Array(N * N); sUv = new Float64Array(N * N); }
    let q = LU.spBuf; if (!q || q.D.length !== N) q = LU.spBuf = { Lp: new Int32Array(N + 1), Up: new Int32Array(N + 1), D: new Float64Array(N), Li: new Int32Array(0), Ui: new Int32Array(0), Lv: null, Uv: null }; const { Lp, Up, D } = q; let nl = 0, nu = 0;
    for (let i = 0; i < N; i++) { const iN = i * N; Lp[i] = nl; for (let k = 0; k < i; k++) { const v = LU[iN + k]; if (v !== 0) { sLi[nl] = k; sLv[nl++] = v; } } Up[i] = nu; for (let k = i + 1; k < N; k++) { const v = LU[iN + k]; if (v !== 0) { sUi[nu] = k; sUv[nu++] = v; } } D[i] = LU[iN + i]; }
    Lp[N] = nl; Up[N] = nu; if (q.Li.length < nl) { const m = Math.ceil(nl * 1.2); q.Li = new Int32Array(m); q.Lv = new Float64Array(m); } if (q.Ui.length < nu) { const m = Math.ceil(nu * 1.2); q.Ui = new Int32Array(m); q.Uv = new Float64Array(m); }
    q.Li.set(sLi.subarray(0, nl)); q.Ui.set(sUi.subarray(0, nu)); if (nl) q.Lv.set(sLv.subarray(0, nl)); if (nu) q.Uv.set(sUv.subarray(0, nu)); LU.sp = q; }
  function luSolve(LU, p, N, b, x) { const q = LU.sp; if (q) { const { Lp, Li, Lv, Up, Ui, Uv, D } = q; for (let i = 0; i < N; i++) x[i] = b[p[i]];
      for (let i = 0; i < N; i++) { let s = x[i]; for (let j = Lp[i], e = Lp[i + 1]; j < e; j++) s -= Lv[j] * x[Li[j]]; x[i] = s; }
      for (let i = N - 1; i >= 0; i--) { let s = x[i]; for (let j = Up[i], e = Up[i + 1]; j < e; j++) s -= Uv[j] * x[Ui[j]]; x[i] = s / D[i]; } return; }
    for (let i = 0; i < N; i++) x[i] = b[p[i]];
    for (let i = 0; i < N; i++) { const iN = i * N; let s = x[i]; for (let k = 0; k < i; k++) s -= LU[iN + k] * x[k]; x[i] = s; }
    for (let i = N - 1; i >= 0; i--) { const iN = i * N; let s = x[i]; for (let k = i + 1; k < N; k++) s -= LU[iN + k] * x[k]; x[i] = s / LU[iN + i]; } }
  class Sim {
    constructor(o = {}) {
      this.nNodes = 1; this.nBr = 0; this.els = []; this.t = 0; this.TA = o.TA != null ? o.TA : 25;
      this.dtMax = o.dtMax || 1e-3; this.dtMin = o.dtMin || 1e-9; this.dt = o.dt0 || 1e-6; this.gmin = 1e-9;
      this.method = "tr"; this.beNext = true; this.dirty = true; this.warnings = new Map(); this.stats = { steps: 0, newton: 0, lu: 0, rejected: 0 };
      this.pwmAvg = !!o.pwmAvg; this.keep = !!o.keep;   /* keep: reuse factored matrices for switch states and step sizes that repeat (same results, faster) */
      this.pwmDuty = new Map(); this.avgSinks = new Set(); this.nlVer = 0;   /* avgSinks: nodes whose part models an averaged PWM input */   // averaged-PWM mode: fast PWM pins publish their duty by node; drivers that support it output the average
      this.names = []; this.lastX = null; this.maxDelta = 12; this.listeners = []; this.drv = {}; this.ver = 0; this.anc = null; this.ancVer = -1;
    }
    /* is node n tied (through resistors, closed switches, sources, conducting parts) to ground? A floating net is not */
    anchored(n) { if (!n) return true; if (this.ancVer !== this.ver || !this.anc) { const par = new Int32Array(this.nNodes); for (let i = 0; i < this.nNodes; i++) par[i] = i;
        const f = (i) => { while (par[i] !== i) { par[i] = par[par[i]]; i = par[i]; } return i; }, u = (a, b) => { a = f(a); b = f(b); if (a !== b) par[a] = b; };
        for (const e of this.els) if (e.links) for (const [a, b] of e.links()) u(a | 0, b | 0);
        const g = f(0); this.anc = new Uint8Array(this.nNodes); for (let i = 0; i < this.nNodes; i++) this.anc[i] = f(i) === g ? 1 : 0; this.ancVer = this.ver; }
      return !!this.anc[n]; }
    node(name) { const n = this.nNodes++; this.names[n] = name || "n" + n; return n; }
    branch() { return this.nBr++; }
    add(e) { e.sim = this; this.els.push(e); this.__puRes = this.__brParts = this.__puParts = this.swEls = this.luc = null; if (e.init) e.init(this); return e; }
    bi(br) { return this.nNodes - 1 + br; }
    finalize() {
      const N = this.N = this.nNodes - 1 + this.nBr; this.A = new Float64Array(N * N); this.A0 = new Float64Array(N * N); this.b = new Float64Array(N); this.b0 = new Float64Array(N);
      this.x = new Float64Array(N); this.xp = new Float64Array(N); this.xs = new Float64Array(N); this.perm = this.perm0 = new Int32Array(N); this.LU = this.LU0 = new Float64Array(N * N); this.luOK = false;
      this.nl = this.els.filter((e) => e.nl); this.dig = this.els.filter((e) => e.logic); this.st = this.els.filter((e) => e.accept); this.ev = this.els.filter((e) => e.nextEvent); this.rh = this.els.filter((e) => e.rhs);
      this.pre = this.els.filter((e) => e.pre); this.chk = this.els.filter((e) => e.check);
      for (const e of this.els) if (e.ready) e.ready(this);
      return this;
    }
    /* node voltage of the current solution */
    v(n, x) { x = x || this.x; return n > 0 ? x[n - 1] : 0; }
    i(br, x) { x = x || this.x; return x[this.bi(br)]; }
    /* ---- stamping into the working matrix (M = A or A0) and right-hand side */
    G(a, b, g) { const A = this.M, N = this.N; if (a) A[(a - 1) * N + a - 1] += g; if (b) A[(b - 1) * N + b - 1] += g; if (a && b) { A[(a - 1) * N + b - 1] -= g; A[(b - 1) * N + a - 1] -= g; } }
    I(a, b, i) { const r = this.r; if (a) r[a - 1] -= i; if (b) r[b - 1] += i; }       // current i flows from a to b through the element
    a(i, j, v) { this.M[i * this.N + j] += v; }
    rr(i, v) { this.r[i] += v; }
    /* voltage source branch: V(a) - V(b) - R*I = V, I = current entering the source at a */
    VB(a, b, br, R) { const k = this.bi(br), N = this.N, A = this.M; if (a) { A[(a - 1) * N + k] += 1; A[k * N + a - 1] += 1; } if (b) { A[(b - 1) * N + k] -= 1; A[k * N + b - 1] -= 1; } if (R) A[k * N + k] -= R; }
    /* generic nonlinear multi-terminal device: currents I[k] leaving node n[k] into the device, J[k][j] = dI[k]/dV[n[j]] */
    NLs(n, I, J, V) { const A = this.M, N = this.N, r = this.r; for (let k = 0; k < n.length; k++) { const nk = n[k]; if (!nk) continue; let s = I[k]; for (let j = 0; j < n.length; j++) { const nj = n[j]; s -= J[k][j] * V[j]; if (nj) A[(nk - 1) * N + nj - 1] += J[k][j]; } r[nk - 1] -= s; } }
    warn(key, text, level = "warn", part) { const w = this.warnings.get(key); if (w) { w.t1 = this.t; w.text = text; w.n++; } else this.warnings.set(key, { key, text, level, part, t0: this.t, t1: this.t, n: 1 }); }
    /* ---- dense LU with partial pivoting */
    factor() { const N = this.N, e = this.lcE; if (!this.nzc || this.nzc.length < N) this.nzc = new Int32Array(N);
      if (e) { this.LU = e.LU; this.perm = e.perm; if (e.Af) { const A = this.A, B = e.Af; let same = true; for (let i = 0; i < A.length; i++) if (A[i] !== B[i]) { same = false; break; } if (same) return; } else e.Af = new Float64Array(this.A.length); e.Af.set(this.A); }
      else if (this.LU0) { this.LU = this.LU0; this.perm = this.perm0; }
      this.stats.lu++; const sing = luFactor(this.A, this.LU, this.perm, N, this.nzc); luSparse(this.LU, N); if (sing) this.warn("singular", "The circuit has a part of it that is not connected to anything that sets its voltage (check ground and supplies).", "warn"); }
    solveLU(b, x) { luSolve(this.LU, this.perm, this.N, b, x); }
    /* ---- the linear part of the matrix (changes with dt and switch states) */
    buildA0() { const N = this.N; if (this.dirty || !this.anc) this.ver++; /* ver (connectivity) changes with switch states, not with the step size */ this.A0.fill(0); this.M = this.A0; for (let i = 0; i < this.nNodes - 1; i++) this.A0[i * N + i] += this.gmin;
      for (const e of this.els) if (e.lin) e.lin(this); this.dirty = false; this.luOK = false; }
    /* one Newton solve at t + dt from the accepted state; returns iterations or -1 */
    newton(dt) {
      const N = this.N, x = this.x, xs = this.xs; this.h = dt; this.tn = this.t + dt;
      if (this.dirty || this.lastDt !== dt || this.lastMethod !== this.curMethod) {
        if (this.pwmAvg || this.keep) {   /* real-time mode: keep the matrices (and their LU) per switch state and step size, so states and steps that repeat are not factored again.
                               A switch change rebuilds the matrix and checks it against the stored one: if a value changed (a pot, an edit) the whole store is dropped */
          const was = this.dirty; if (!this.luc) this.luc = new Map(); if (was || this.sig == null) { if (!this.swEls) this.swEls = this.els.filter((e) => typeof e.on === "boolean"); let g = ""; for (const e of this.swEls) g += e.on ? "1" : "0"; this.sig = g; }
          const key = this.sig + (this.curMethod === "be" ? "b" : "t") + dt; let e = this.luc.get(key);
          if (e && !was) { this.A0.set(e.A0); this.luOK = false; }
          else { this.buildA0(); if (e) { const A = this.A0, B = e.A0; for (let i = 0; i < A.length; i++) if (A[i] !== B[i]) { this.luc.clear(); e = null; break; } }
            if (!e) { const cap = Math.max(8, Math.min(160, Math.floor(4e6 / (N * N)))); if (this.luc.size >= cap) { let k = cap >> 2; for (const q of this.luc.keys()) { this.luc.delete(q); if (--k <= 0) break; } }   /* about 4e6 numbers per kind at most: drop the oldest quarter */ e = { A0: Float64Array.from(this.A0), Af: null, LU: new Float64Array(N * N), perm: new Int32Array(N) }; this.luc.set(key, e);
              const L = this.lucDt || (this.lucDt = []); if (!L.includes(dt)) { if (L.length >= 64) L.shift(); L.push(dt); } } }
          this.dirty = false; this.lcE = e; } else { this.lcE = null; this.buildA0(); }
        this.lastDt = dt; this.lastMethod = this.curMethod; }
      this.b0.fill(0); this.r = this.b0; this.M = null; for (const e of this.rh) e.rhs(this);
      const maxIt = this.nl.length ? 60 : 1;
      for (let it = 0; it < maxIt; it++) {
        if (this.nl.length && it > 0) { let q = true; for (const e of this.nl) if (!(e.nlSame && e.nlSame(this, x))) { q = false; break; } if (q) { this.stats.newton++; return it + 1; } }   // nothing nonlinear moved: converged without restamping
        const ce = this.lcE;
        if (this.nl.length && it === 0 && ce && ce.bNl && ce.nlVer === this.nlVer && this.nl.every((e) => e.nlSame && e.nlSame(this, x))) {   // real-time mode: no diode restamped since this step size was factored: reuse it as is
          this.LU = ce.LU; this.perm = ce.perm; this.b.set(this.b0); const b = this.b, q = ce.bNl; for (let i = 0; i < N; i++) b[i] += q[i]; }
        else if (this.nl.length) { this.A.set(this.A0); this.b.set(this.b0); this.M = this.A; this.r = this.b; let same = it > 0; for (const e of this.nl) { e.nlStamp(this, x); if (!e.same) same = false; }
          if (same) { this.stats.newton++; return it + 1; }   // every nonlinear part stamped exactly what it did last iteration: the system is the one just solved, so x is its solution
          this.factor(); if (ce) { if (!ce.bNl) ce.bNl = new Float64Array(N); for (let i = 0; i < N; i++) ce.bNl[i] = this.b[i] - this.b0[i]; ce.nlVer = this.nlVer; } }
        else { if (!this.luOK) { this.A.set(this.A0); this.factor(); this.luOK = true; } this.b.set(this.b0); }
        this.solveLU(this.b, xs); this.stats.newton++;
        let ok = true; for (let i = 0; i < N; i++) { const d = Math.abs(xs[i] - x[i]); if (d > 1e-6 + 1e-4 * Math.abs(xs[i])) { ok = false; break; } }
        for (let i = 0; i < N; i++) x[i] = xs[i];
        if (!this.nl.length) return 1;
        if (ok && it > 0 && this.nl.every((e) => !e.limited)) return it + 1;
        if (!x.every(Number.isFinite)) return -1;
      }
      return -1;
    }
    /* advance by up to dtTry (lands on the next event); returns the dt used */
    step(dtTry) {
      dtTry = Math.min(dtTry || this.dt, this.dtMax); if (this.microNext) { this.microNext = false; dtTry = Math.min(dtTry, Math.max(this.dtMin, 1e-9)); }   // a switch flipped at the end of the last step: settle the logic in a 1 ns step
      const dirty0 = this.dirty; this.dirty = false;
      for (const e of this.pre) e.pre(this, this.t);            // code that runs at the start of the step (microcontrollers)
      const edge = this.dirty; this.dirty = this.dirty || dirty0;
      const tEv = this.nextEventTime();                         // after the code ran: it may need the circuit sooner (an interrupt reading a pin)
      let dt = Math.max(this.dtMin, Math.min(dtTry, tEv - this.t > 1e-15 ? tEv - this.t : dtTry));
      if (this.lucDt) for (const d0 of this.lucDt) if (d0 !== dt && Math.abs(dt - d0) <= 1e-9 * dt) { dt = d0; break; }   // real-time mode: a step within 1e-9 of one already factored reuses it
      if (edge && this.pre.length) dt = Math.min(dt, Math.max(this.dtMin, 1e-7));   // the code changed a pin now: other parts see the edge within 100 ns, not at the end of a long step
      const cut = dt < dtTry * 0.999, atEv = isFinite(tEv) && Math.abs(this.t + dt - tEv) <= 1e-12 + 1e-9 * dt;
      if (this.dirty) this.beNext = true; const jump = this.beNext;
      for (let rej = 0; rej < 30; rej++) {
        this.curMethod = this.beNext ? "be" : this.method; this.xp.set(this.x);
        let it = -1, delta = 0;
        for (delta = 0; delta < this.maxDelta; delta++) {
          it = this.newton(dt); if (it < 0) break;
          // At a scheduled edge at the end of the step (a PWM edge, a timer), first settle the parts that follow the solution (diodes, current limits):
          // their state must be right over the whole step. Then the parts whose event falls here switch: that acts from t + dt on, so the step's
          // solution stands and the logic settles in a 1 ns step next. Re-solving the whole step with the new states would apply them over all of it:
          // an inductor would see the new voltage for the full step (a 2 µs PWM pulse after a 16 µs step acting like 16 µs).
          const split = atEv && dt > 2e-9, own = (e) => split && e.id != null && this.evIds.has(e.id);
          let ch = false; for (const e of this.dig) if (!own(e) && e.logic(this, this.x, this.t + dt)) ch = true;
          if (ch) { this.dirty = true; continue; }
          if (!split) break;
          for (const e of this.dig) if (own(e) && e.logic(this, this.x, this.t + dt)) ch = true;
          if (ch) { this.dirty = true; this.microNext = true; } break;
        }
        if (delta >= this.maxDelta) this.warn("osc", "Some logic keeps switching at the same instant (an oscillating loop with no delay).", "info");
        if (it < 0 && rej < 29) { this.x.set(this.xp); this.stats.rejected++; dt *= 0.25; this.beNext = true; this.dirty = true; if (dt < this.dtMin) { dt = this.dtMin; this.warn("conv", "The solver could not converge here; results near this time may be inaccurate.", "warn"); } continue; }
        // accept: states move forward
        let dmax = 0; this.anchored(1); for (let i = 0; i < this.nNodes - 1; i++) if (this.anc[i + 1]) dmax = Math.max(dmax, Math.abs(this.x[i] - this.xp[i]));   // floating nodes do not set the step
        this.t += dt; for (const e of this.st) e.accept(this, this.x, dt); this.stats.steps++;
        if (!this.microNext && (this.stats.steps % 4 === 0 || dt > 1e-5)) for (const e of this.chk) e.check(this, this.x, dt);   // not on a step whose switches already moved on (its currents mix old and new)
        // next step size: grow while the solution moves little and Newton is easy, shrink when it moves a lot
        // a step cut short by an event, or the jump right after a switching event, does not set the step size (it returns to the natural step)
        const grow = dmax < 0.05 && it <= 4 ? 2 : dmax > 0.5 && !jump ? 0.5 : 1;
        let nd = clamp(dt * grow, this.dtMin, this.dtMax); if ((cut || jump) && this.dtNat) nd = Math.max(nd, Math.min(this.dtNat, this.dtMax)); else if (!cut && !jump) this.dtNat = nd;
        this.dt = nd; this.lastStepDt = dt;
        this.beNext = false; for (const f of this.listeners) f(this);
        return dt;
      }
      return dt;
    }
    nextEventTime() { let t = Infinity; const ids = this.evIds || (this.evIds = new Set()); ids.clear();
      for (const e of this.ev) { const te = e.nextEvent(this.t); if (!(te > this.t + 1e-15)) continue; if (te < t - 1e-12) { t = te; ids.clear(); } if (te <= t + 1e-12) { ids.add(e.id); if (te < t) t = te; } }
      return t; }   // evIds: the parts whose event falls at t (their logic may switch exactly there)
    /* run until time tEnd (or a wall-clock budget in ms) */
    run(tEnd, budgetMs) { const t0 = Date.now(); while (this.t < tEnd - 1e-15) { this.step(Math.min(this.dt, tEnd - this.t)); if (budgetMs && Date.now() - t0 > budgetMs) return false; } return true; }
    /* DC operating point: capacitors open, inductors shorted - by ramping all sources (source stepping) through a long BE step */
    dcop() { const save = this.dtMax; this.beNext = true; this.dirty = true; for (const e of this.els) if (e.dcStart) e.dcStart(this);
      let it = this.newton(1e3); if (it < 0) { for (let k = 1; k <= 10; k++) { this.srcScale = k / 10; this.dirty = true; it = this.newton(1e3); } this.srcScale = 1; }
      for (const e of this.dig) e.logic(this, this.x, this.t); this.dirty = true; this.newton(1e3); for (const e of this.st) if (e.acceptDC) e.acceptDC(this, this.x); else e.accept && e.accept(this, this.x, 1e3);
      this.dtMax = save; this.dirty = true; this.beNext = true; return it; }
  }

  /* ================================================================ primitive elements */
  class Resistor { constructor(a, b, R, o = {}) { this.a = a; this.b = b; this.R = Math.max(R, 1e-6); this.Pmax = o.P || Infinity; this.id = o.id; }
    links() { return this.R < 1e8 ? [[this.a, this.b]] : []; }
    lin(s) { s.G(this.a, this.b, 1 / this.R); } cur(s) { return (s.v(this.a) - s.v(this.b)) / this.R; }
    check(s) { const i = this.cur(s), P = i * i * this.R; if (P > this.Pmax) s.warn("P" + this.id, `${this.id}: ${(P).toPrecision(3)} W is more than its ${this.Pmax} W rating: it would overheat`, "danger", this.id); } }
  class Capacitor { constructor(a, b, C, o = {}) { this.a = a; this.b = b; this.C = C; this.v0 = o.v0 || 0; this.vn = this.v0; this.in = 0; this.Vmax = o.Vmax || Infinity; this.id = o.id; this.esr = o.esr || 0; this.pol = !!o.polar; }
    geq(s) { return s.curMethod === "be" ? this.C / s.h : 2 * this.C / s.h; }
    lin(s) { s.G(this.a, this.b, this.geq(s)); }
    rhs(s) { const g = this.geq(s), ieq = s.curMethod === "be" ? g * this.vn : g * this.vn + this.in; s.I(this.a, this.b, -ieq); }
    accept(s, x) { const v = s.v(this.a, x) - s.v(this.b, x), g = this.geq(s); this.in = s.curMethod === "be" ? g * (v - this.vn) : g * (v - this.vn) - this.in; this.vn = v; }
    acceptDC(s, x) { this.vn = s.v(this.a, x) - s.v(this.b, x); this.in = 0; }
    dcStart() { this.in = 0; }
    check(s) { const v = this.vn; if (Math.abs(v) > this.Vmax) s.warn("V" + this.id, `${this.id}: ${v.toFixed(2)} V is above its ${this.Vmax} V rating`, "danger", this.id); if (this.pol && v < -0.5) s.warn("R" + this.id, `${this.id}: electrolytic capacitor reverse biased (${v.toFixed(2)} V): it can fail`, "danger", this.id); } }
  class Inductor { constructor(a, b, L, o = {}) { this.a = a; this.b = b; this.L = L; this.in = o.i0 || 0; this.vn = 0; this.R = o.R || 0; this.id = o.id; }
    links() { return [[this.a, this.b]]; }
    init(s) { this.br = s.branch(); }
    req(s) { return (s.curMethod === "be" ? this.L / s.h : 2 * this.L / s.h) + this.R; }
    lin(s) { s.VB(this.a, this.b, this.br, this.req(s)); }
    rhs(s) { const k = s.bi(this.br), L = s.curMethod === "be" ? this.L / s.h : 2 * this.L / s.h; s.rr(k, s.curMethod === "be" ? -L * this.in : -L * this.in - (this.vn - this.R * this.in)); }
    accept(s, x) { const i = x[s.bi(this.br)]; this.vn = s.v(this.a, x) - s.v(this.b, x); this.in = i; }
    acceptDC(s, x) { this.in = x[s.bi(this.br)]; this.vn = this.R * this.in; }
    cur(s) { return s.x[s.bi(this.br)]; } }
  /* voltage source: V may be a number or a function of t; R internal resistance; Ilim: current limit (bench supply CC mode) */
  class VSource { links() { return [[this.a, this.b]]; } constructor(a, b, V, o = {}) { this.a = a; this.b = b; this.V = V; this.R = o.R || 0; this.id = o.id; this.Ilim = o.Ilim || Infinity; this.cc = false; this.Imax = o.Imax || Infinity; this.sink = o.sink != null ? o.sink : Infinity; }
    init(s) { this.br = s.branch(); }
    val(t) { return (typeof this.V === "function" ? this.V(t) : this.V) * (this.sim.srcScale != null ? this.sim.srcScale : 1); }
    lin(s) { if (this.cc) { const k = s.bi(this.br); s.a(k, k, 1); if (this.a) s.a(this.a - 1, k, 1); if (this.b) s.a(this.b - 1, k, -1); } else s.VB(this.a, this.b, this.br, this.R); }
    rhs(s) { const k = s.bi(this.br); s.rr(k, this.cc ? -Math.sign(this.ccDir || 1) * (this.ccDir < 0 ? this.sink : this.Ilim) : this.val(s.tn)); }
    out(s) { return -s.x[s.bi(this.br)]; }   // current delivered out of the + terminal
    logic(s, x) { if (!isFinite(this.Ilim) && !isFinite(this.sink)) return false; const io = -x[s.bi(this.br)], lim = io < 0 ? this.sink : this.Ilim;   // reverse current: unlimited (an ideal sink, as before) unless the supply cannot sink
      if (!this.cc && (Math.abs(io) > lim + 1e-9)) { this.cc = true; this.ccDir = Math.sign(io); return true; }
      const vv = s.v(this.a, x) - s.v(this.b, x); if (this.cc && (this.ccDir < 0 ? vv < this.val(s.tn) - 1e-6 : vv > this.val(s.tn) + 1e-6)) { this.cc = false; return true; } return false; }
    check(s) { const io = this.out(s); if (!this.cc) this.ccT = null; else if (this.ccT == null) this.ccT = s.t;   // a capacitor charging at switch-on hits the limit for microseconds: the supply's own output capacitors cover that
      if (this.cc && this.ccDir < 0) { const vv = s.v(this.a) - s.v(this.b); if (vv > this.val(s.t) * 1.05) s.warn("RV" + this.id, `${this.id} cannot absorb current: energy fed back (a motor braking) has raised the rail to ${vv.toFixed(1)} V`, "warn", this.id); }
      else if (this.cc && s.t - this.ccT > 2e-3) s.warn("CC" + this.id, `${this.id}: current limit ${this.Ilim} A reached (constant-current mode): check for a short`, "warn", this.id);
      if (Math.abs(io) > this.Imax) s.warn("SC" + this.id, `${this.id}: ${Math.abs(io).toPrecision(3)} A drawn: short circuit or overload (rated ${this.Imax} A)`, "danger", this.id); } }
  class ISource { constructor(a, b, I, o = {}) { this.a = a; this.b = b; this.Iv = I; this.id = o.id; } rhs(s) { const I = typeof this.Iv === "function" ? this.Iv(s.tn) : this.Iv; s.I(this.a, this.b, I); } }
  /* switch: on/off conductance; set .on and call sim.dirty = true */
  class Switch { links() { return this.on && this.Ron < 1e8 ? [[this.a, this.b]] : []; } constructor(a, b, o = {}) { this.a = a; this.b = b; this.Ron = o.Ron || 0.01; this.Roff = o.Roff || 1e9; this.on = !!o.on; this.id = o.id; }
    lin(s) { s.G(this.a, this.b, 1 / (this.on ? this.Ron : this.Roff)); } set(on) { if (on !== this.on) { this.on = on; this.sim.dirty = true; return true; } return false; }
    cur(s) { return (s.v(this.a) - s.v(this.b)) / (this.on ? this.Ron : this.Roff); } }
  /* averaged half bridge (real-time mode): OUT = GND + d (VM - GND) behind R, and VM supplies d x the output current (power balance).
     d and VM come from the controller's duty and the last solution (VM is held by the supply and its capacitor), so the matrix does not
     change with the duty. Branch current I flows from OUT into the bridge. Inactive: I = 0 (the real switches and diodes take over). */
  class AvgBridge { links() { return this.on ? [[this.o, this.g]] : []; } constructor(o, vm, g, R, inp) { this.o = o; this.vm = vm; this.g = g; this.R = R; this.inp = inp; this.d = 0; this.on = false; }
    init(s) { this.br = s.branch(); }
    lin(s) { const k = s.bi(this.br); if (!this.on) { s.a(k, k, 1); return; } if (this.o) { s.a(this.o - 1, k, 1); s.a(k, this.o - 1, 1); } if (this.g) { s.a(this.g - 1, k, -1); s.a(k, this.g - 1, -1); } s.a(k, k, -this.R); }
    rhs(s) { if (!this.on) return; const d = this.d = Math.min(1, Math.max(0, s.pwmDuty.get(this.inp) || 0)), x = s.lastAcc || s.x; s.rr(s.bi(this.br), d * (s.v(this.vm, x) - s.v(this.g, x))); s.I(this.vm, this.g, -d * s.i(this.br, x)); }
    set(on) { if (on !== this.on) { this.on = on; this.sim.dirty = true; return true; } return false; }
    cur(s) { return this.on ? -s.i(this.br) : 0; } }   // current out of OUT into the load
  /* Thevenin source to ground or between nodes: a target voltage behind Ron (driven outputs). target may change: call setV */
  class Drive { links() { return this.on ? [[this.a, this.ref]] : []; } constructor(a, ref, o = {}) { this.a = a; this.ref = ref || 0; this.Ron = o.Ron || 50; this.V = o.V || 0; this.on = o.on != null ? o.on : true; this.id = o.id; }
    lin(s) { if (this.on) s.G(this.a, this.ref, 1 / this.Ron); } rhs(s) { if (this.on) s.I(this.ref, this.a, this.V / this.Ron); }
    set(on, V) { let ch = false; if (on !== this.on) { this.on = on; this.sim.dirty = true; ch = true; } if (V != null) this.V = V; return ch; }
    cur(s) { return this.on ? (this.V - (s.v(this.a) - s.v(this.ref))) / this.Ron : 0; } }   // current out of the drive into node a
  /* diode (Shockley + series R + reverse breakdown); model {Is, n, Rs, BV, IBV, Cj} */
  class Diode { links() { return this.noLink ? [] : [[this.A, this.K], [this.A, this.a]]; } constructor(a, k, m = {}, o = {}) { this.noLink = !!o.noLink; this.A = a; this.K = k; this.m = Object.assign({ Is: 1e-14, n: 1, Rs: 0, BV: 0, IBV: 1e-3, nBV: 1 }, m); this.nl = true; this.vd = 0; this.id = o.id; this.Imax = o.Imax || Infinity; this.Vrmax = o.Vr || Infinity; this.Pmax = o.P || Infinity; this.Tc = o.thetaJA; }
    init(s) { if (this.m.Rs > 0) { this.a = s.node(this.id + ".rs"); } else this.a = this.A; this.k = this.K; this.nvt = this.m.n * VT0; this.vcrit = this.nvt * Math.log(this.nvt / (Math.SQRT2 * this.m.Is)); }
    lin(s) { if (this.a !== this.A) s.G(this.A, this.a, 1 / this.m.Rs); }
    iv(v) { const m = this.m, nvt = this.nvt; let i, g; const ve = Math.min(v / nvt, 80); const e = Math.exp(ve); i = m.Is * (e - 1); g = m.Is * e / nvt; if (v / nvt > 80) { i += g * (v - 80 * nvt); }
      if (m.BV > 0 && v < -m.BV + 50 * m.nBV * VT0) { const eb = Math.exp(Math.min((-m.BV - v) / (m.nBV * VT0), 80)); i -= m.IBV * eb; g += m.IBV * eb / (m.nBV * VT0); }
      return [i, g + 1e-12]; }
    nlStamp(s, x) { let v = s.v(this.a, x) - s.v(this.k, x); const vl = pnjlim(v, this.vd, this.nvt, this.vcrit); this.limited = Math.abs(vl - v) > 1e-9; v = vl; if (this.m.BV > 0 && v < -this.m.BV) { const vb = -v - this.m.BV, vo = -this.vd - this.m.BV; const lim = pnjlim(vb, vo, this.m.nBV * VT0, 0.6); if (Math.abs(lim - vb) > 1e-9) { this.limited = true; v = -(lim + this.m.BV); } }
      this.vd = v;
      if (v < -10 * this.nvt && !(this.m.BV > 0 && v < -this.m.BV + 50 * this.m.nBV * VT0)) {   // cut off: i = -Is + 1e-12 v (within 5e-5 Is of Shockley), the same stamp for any reverse voltage
        this.same = this.cut === true; if (!this.same) { s.nlVer = (s.nlVer || 0) + 1; this.cut = true; this.vl = v; this.gl = 1e-12; this.il = -this.m.Is; } s.G(this.a, this.k, 1e-12); s.I(this.a, this.k, -this.m.Is); return; }
      this.cut = false; const dv = v - this.vl; if (!this.limited && 0.5 * this.gl * dv * dv < 1e-12 * this.nvt) { this.same = true; s.G(this.a, this.k, this.gl); s.I(this.a, this.k, this.il); return; }   // the last linearisation is within 1 pA here (curvature g/nVt): keep the stamp
      const [i, g] = this.iv(v); this.same = false; s.nlVer = (s.nlVer || 0) + 1; this.vl = v; this.gl = g; this.il = i - g * v; s.G(this.a, this.k, g); s.I(this.a, this.k, this.il); }
    nlSame(s, x) { const v = s.v(this.a, x) - s.v(this.k, x); if (this.cut) return v < -10 * this.nvt && !(this.m.BV > 0 && v < -this.m.BV + 50 * this.m.nBV * VT0); if (this.m.BV > 0 && this.vl < -this.m.BV + 1) return false; const dv = v - this.vl; return Math.abs(dv) < this.nvt && 0.5 * this.gl * dv * dv < 1e-12 * this.nvt; }   // the stamp nlStamp would make is the last one
    cur(s) { return this.iv(s.v(this.a) - s.v(this.k))[0]; }
    check(s) { const i = this.cur(s), v = s.v(this.A) - s.v(this.K); if (i > this.Imax) s.warn("I" + this.id, `${this.id}: ${(i * 1000).toFixed(0)} mA is more than its ${(this.Imax * 1000).toFixed(0)} mA rating`, "danger", this.id);
      if (-v > this.Vrmax && !(this.m.BV > 0)) s.warn("Vr" + this.id, `${this.id}: reverse voltage ${(-v).toFixed(1)} V exceeds ${this.Vrmax} V`, "danger", this.id);
      if (i * v > this.Pmax) s.warn("P" + this.id, `${this.id}: ${(i * v).toFixed(2)} W dissipation exceeds ${this.Pmax} W`, "danger", this.id); } }
  /* BJT, Ebers-Moll transport model with Early effect; m: {type:"npn"|"pnp", Is, Bf, Br, Vaf, nf} */
  class BJT { links() { return [[this.c, this.e], [this.b, this.e]]; } constructor(c, b, e, m = {}, o = {}) { this.c = c; this.b = b; this.e = e; this.m = Object.assign({ type: "npn", Is: 1e-14, Bf: 100, Br: 1, Vaf: 100, nf: 1 }, m); this.nl = true; this.vbe = 0.6; this.vbc = -1; this.id = o.id; this.o = o; this.Tj = null; }
    init() { this.vt = this.m.nf * VT0; this.vcrit = this.vt * Math.log(this.vt / (Math.SQRT2 * this.m.Is)); this.sg = this.m.type === "pnp" ? -1 : 1; }
    ev(vbe, vbc) { const m = this.m, vt = this.vt, ef = Math.exp(Math.min(vbe / vt, 80)), er = Math.exp(Math.min(vbc / vt, 80)), iF = m.Is * (ef - 1), iR = m.Is * (er - 1), gF = m.Is * ef / vt, gR = m.Is * er / vt;
      const vce = vbe - vbc, K = 1 + Math.max(vce, 0) / m.Vaf, dK = vce > 0 ? 1 / m.Vaf : 0, it = (iF - iR) * K;
      const ic = it - iR / m.Br, ib = iF / m.Bf + iR / m.Br;
      // derivatives wrt vbe, vbc (vce = vbe - vbc)
      const dit_dbe = gF * K + (iF - iR) * dK, dit_dbc = -gR * K - (iF - iR) * dK;
      return { ic, ib, dic_dbe: dit_dbe, dic_dbc: dit_dbc - gR / m.Br, dib_dbe: gF / m.Bf, dib_dbc: gR / m.Br }; }
    nlStamp(s, x) { const sg = this.sg; let vbe = sg * (s.v(this.b, x) - s.v(this.e, x)), vbc = sg * (s.v(this.b, x) - s.v(this.c, x));
      const l1 = pnjlim(vbe, this.vbe, this.vt, this.vcrit), l2 = pnjlim(vbc, this.vbc, this.vt, this.vcrit); this.limited = Math.abs(l1 - vbe) > 1e-9 || Math.abs(l2 - vbc) > 1e-9; vbe = l1; vbc = l2; this.vbe = vbe; this.vbc = vbc;
      if (!this.limited && this.near(vbe, vbc)) { this.same = true; s.NLs([this.c, this.b, this.e], this.lI, this.lJ, this.lV); return; }   // keep the last linearisation
      this.same = false; s.nlVer = (s.nlVer || 0) + 1; const r = this.ev(vbe, vbc); const g = 1e-12;
      // terminal currents into the device (c, b, e) as functions of node voltages Vc, Vb, Ve; for pnp everything flips sign
      const Ic = sg * r.ic, Ib = sg * r.ib, Ie = -Ic - Ib;
      // dvbe/dV = sg*(0,1,-1); dvbc/dV = sg*(-1,1,0)
      const dIc = [-r.dic_dbc, r.dic_dbe + r.dic_dbc, -r.dic_dbe], dIb = [-r.dib_dbc, r.dib_dbe + r.dib_dbc, -r.dib_dbe];
      const J = [[dIc[0] + g, dIc[1], dIc[2]], [dIb[0], dIb[1] + g, dIb[2]], [-dIc[0] - dIb[0], -dIc[1] - dIb[1], -dIc[2] - dIb[2] + g]];
      // pnp: I = sg*f(sg*V) -> dI/dV = f'(sg V) (sg^2 = 1), so J is the same
      const V = [sg * 0 + (s.v(this.b, x) - sg * vbc) , 0, 0]; void V;
      // linearise about the limited voltages: choose Vc, Vb, Ve consistent with them (Ve as is)
      const Ve = s.v(this.e, x), Vb = Ve + sg * vbe, Vc = Vb - sg * vbc;
      this.lbe = vbe; this.lbc = vbc; this.lI = [Ic, Ib, Ie]; this.lJ = J; this.lV = [Vc, Vb, Ve]; s.NLs([this.c, this.b, this.e], this.lI, J, this.lV); }
    /* is the last linearisation within about 1 pA at these junction voltages? (second-order terms of both junctions and the Early effect) */
    near(vbe, vbc) { if (!this.lJ) return false; const m = this.m, vt = this.vt, a = Math.abs(vbe - this.lbe), b = Math.abs(vbc - this.lbc);
      const gF = m.Is * Math.exp(Math.min(Math.max(vbe, this.lbe) / vt, 80)) / vt, gR = m.Is * Math.exp(Math.min(Math.max(vbc, this.lbc) / vt, 80)) / vt; return (gF * a * a + gR * b * b) * (1 + 1 / m.Br) / vt + 2 * (gF * a + gR * b + 1e-14) * (a + b) / m.Vaf < 1e-12; }
    nlSame(s, x) { const vb = s.v(this.b, x); return this.near(this.sg * (vb - s.v(this.e, x)), this.sg * (vb - s.v(this.c, x))); }
    currents(s) { const sg = this.sg, vbe = sg * (s.v(this.b) - s.v(this.e)), vbc = sg * (s.v(this.b) - s.v(this.c)), r = this.ev(vbe, vbc); return { ic: sg * r.ic, ib: sg * r.ib, vce: s.v(this.c) - s.v(this.e) }; }
    check(s, x, dt) { const o = this.o, c = this.currents(s), P = c.ic * c.vce + c.ib * (s.v(this.b) - s.v(this.e)); this.P = P;
      if (o.thetaJA) { const tau = o.tauTh || 5, Tss = s.TA + P * o.thetaJA; this.Tj = this.Tj == null ? s.TA : this.Tj + (Tss - this.Tj) * Math.min(1, dt / tau); if (this.Tj > (o.Tjmax || 150)) s.warn("T" + this.id, `${this.id}: junction ${this.Tj.toFixed(0)} °C (T_J = T_A + P·θ_JA = ${s.TA} + ${P.toFixed(2)} W × ${o.thetaJA} °C/W): it would burn out; add a heat sink or a lower-loss part`, "danger", this.id); }
      if (o.Icmax && Math.abs(c.ic) > o.Icmax) s.warn("I" + this.id, `${this.id}: collector current ${Math.abs(c.ic).toFixed(2)} A above its ${o.Icmax} A maximum`, "danger", this.id);
      if (o.Vceo && this.sg * c.vce > o.Vceo) s.warn("V" + this.id, `${this.id}: V_CE ${c.vce.toFixed(1)} V above its ${o.Vceo} V rating`, "danger", this.id); } }
  /* MOSFET: square law with a smooth (EKV-like) turn-on, channel-length modulation, symmetric drain/source, body diode;
     m: {type:"n"|"p", Vth, K (A/V^2), lambda, n (subthreshold slope)} */
  class MOSFET { links() { return [[this.d, this.s]]; } constructor(d, g, s, m = {}, o = {}) { this.d = d; this.g = g; this.s = s; this.m = Object.assign({ type: "n", Vth: 2, K: 1, lambda: 0.01, n: 1.5 }, m); this.nl = true; this.id = o.id; this.o = o; this.vgs = 0; this.vds = 0; this.Tj = null; }
    init() { this.sg = this.m.type === "p" ? -1 : 1; }
    ev(vgs, vds) { // vds >= 0 assumed by caller
      const m = this.m, nv = 2 * m.n * VT0, a = (vgs - m.Vth) / nv, sp = a > 30 ? a : Math.log1p(Math.exp(a)), vov = nv * sp, dvov = 1 / (1 + Math.exp(-a)), cl = 1 + m.lambda * vds;
      let id, gm, gds; if (vds < vov) { id = m.K * (vov * vds - 0.5 * vds * vds) * cl; gm = m.K * vds * cl * dvov; gds = m.K * (vov - vds) * cl + m.K * (vov * vds - 0.5 * vds * vds) * m.lambda; }
      else { id = 0.5 * m.K * vov * vov * cl; gm = m.K * vov * cl * dvov; gds = 0.5 * m.K * vov * vov * m.lambda; }
      return { id, gm, gds }; }
    nlStamp(s, x) { const sg = this.sg; let vd = s.v(this.d, x), vg = s.v(this.g, x), vs = s.v(this.s, x);
      let vgs = sg * (vg - vs), vds = sg * (vd - vs); const vgsO = this.vgs; if (Math.abs(vgs - vgsO) > 2) vgs = vgsO + Math.sign(vgs - vgsO) * 2; this.limited = Math.abs(vgs - sg * (vg - vs)) > 1e-9; this.vgs = vgs;
      let swap = false; if (vds < 0) { swap = true; vgs = vgs - vds; vds = -vds; }       // source and drain exchange roles
      const r = this.ev(vgs, vds), g = 1e-12;
      // in the (possibly swapped) frame: current D'->S' = id(vgs', vds'), with D' = swap ? s : d
      const D = swap ? this.s : this.d, S = swap ? this.d : this.s, VD = swap ? vs : vd, VS = swap ? vd : vs;
      // the gate voltage used: vg' consistent with limited vgs
      const VGl = VS + sg * vgs;
      const I = sg * r.id;     // current into D' from its node
      // dI/dVD = gds, dI/dVG = gm, dI/dVS = -gm - gds (sg^2 = 1)
      s.NLs([D, this.g, S], [I, 0, -I], [[r.gds + g, r.gm, -r.gm - r.gds], [0, g, 0], [-r.gds, -r.gm, r.gm + r.gds + g]], [VD, VGl, VS]); }
    current(s, x) { x = x || s.x; const sg = this.sg; let vgs = sg * (s.v(this.g, x) - s.v(this.s, x)), vds = sg * (s.v(this.d, x) - s.v(this.s, x)); if (vds < 0) { const r = this.ev(vgs - vds, -vds); return -sg * r.id; } return sg * this.ev(vgs, vds).id; }
    check(s, x, dt) { const o = this.o, id = this.current(s), vds = s.v(this.d) - s.v(this.s), vgs = s.v(this.g) - s.v(this.s), P = Math.abs(id * vds); this.P = P;
      if (o.thetaJA) { const tau = o.tauTh || 8, Tss = s.TA + P * o.thetaJA; this.Tj = this.Tj == null ? s.TA : this.Tj + (Tss - this.Tj) * Math.min(1, dt / tau); if (this.Tj > (o.Tjmax || 150)) s.warn("T" + this.id, `${this.id}: junction ${this.Tj.toFixed(0)} °C (T_J = T_A + P·θ_JA = ${s.TA} + ${P.toFixed(2)} W × ${o.thetaJA} °C/W): it would burn out`, "danger", this.id); }
      if (o.Vgsmax && Math.abs(vgs) > o.Vgsmax) s.warn("G" + this.id, `${this.id}: |V_GS| ${Math.abs(vgs).toFixed(1)} V exceeds its ±${o.Vgsmax} V rating: the gate oxide breaks`, "danger", this.id);
      if (o.Vdsmax && this.sg * vds > o.Vdsmax) s.warn("D" + this.id, `${this.id}: V_DS ${vds.toFixed(1)} V exceeds ${o.Vdsmax} V (avalanche): add a flyback diode or snubber`, "danger", this.id);
      if (o.Idmax && Math.abs(id) > o.Idmax) s.warn("I" + this.id, `${this.id}: drain current ${Math.abs(id).toFixed(2)} A above ${o.Idmax} A`, "danger", this.id); } }
  /* voltage-controlled voltage source: V(a,b) = k (V(cp) - V(cn)) + off; and the ideal op-amp (nullor): V(p) = V(n), output free */
  class VCVS { links() { return [[this.a, this.b]]; } constructor(a, b, cp, cn, k, o = {}) { this.a = a; this.b = b; this.cp = cp; this.cn = cn; this.k = k; this.off = o.off || 0; this.R = o.R || 0; }
    init(s) { this.br = s.branch(); }
    lin(s) { s.VB(this.a, this.b, this.br, this.R); const k = s.bi(this.br); if (this.cp) s.a(k, this.cp - 1, -this.k); if (this.cn) s.a(k, this.cn - 1, this.k); }
    rhs(s) { s.rr(s.bi(this.br), this.off); } }
  class Nullor { links() { return [[this.o, 0]]; } constructor(out, p, n) { this.o = out; this.p = p; this.n = n; }
    init(s) { this.br = s.branch(); }
    lin(s) { const k = s.bi(this.br); if (this.o) s.a(this.o - 1, k, -1); if (this.p) s.a(k, this.p - 1, 1); if (this.n) s.a(k, this.n - 1, -1); } }   // the output sources the branch current
  class VCCS { constructor(a, b, cp, cn, gm) { this.a = a; this.b = b; this.cp = cp; this.cn = cn; this.gm = gm; }
    lin(s) { const N = s.N, A = s.M; const st = (r, c, v) => { if (r && c) A[(r - 1) * N + c - 1] += v; }; st(this.a, this.cp, this.gm); st(this.a, this.cn, -this.gm); st(this.b, this.cp, -this.gm); st(this.b, this.cn, this.gm); } }
  /* one-way conducting switch with a fixed drop (bipolar driver transistors, ideal diodes): I = (V - Vd)/Ron when on and V > Vd */
  class DropSwitch { links() { return this.on ? [[this.a, this.b]] : []; } constructor(a, b, o = {}) { this.a = a; this.b = b; this.Vd = o.Vd || 0.7; this.Ron = o.Ron || 0.5; this.on = !!o.on; this.nl = true; this.cond = false; this.id = o.id; }
    set(on) { if (on !== this.on) { this.on = on; return true; } return false; }
    nlStamp(s, x) { const v = s.v(this.a, x) - s.v(this.b, x), c = this.on && v > this.Vd - 0.02; this.limited = c !== this.cond; this.cond = c; this.same = this.lc === c; if (!this.same) { this.lc = c; s.nlVer = (s.nlVer || 0) + 1; }   // two fixed stamps (conducting or not): the same until it switches
      if (c) { s.G(this.a, this.b, 1 / this.Ron); s.I(this.a, this.b, -this.Vd / this.Ron); } else s.G(this.a, this.b, 1e-9); }
    nlSame(s, x) { return this.lc === (this.on && s.v(this.a, x) - s.v(this.b, x) > this.Vd - 0.02); }
    cur(s) { const v = s.v(this.a) - s.v(this.b); return this.cond ? (v - this.Vd) / this.Ron : 0; } }

  /* ================================================================ DC motor and other electro-mechanical primitives */
  /* brushed DC motor between a and b: V = R i + L di/dt + Ke w ; J dw/dt = Kt i - b w - tc sgn(w) - tauLoad (backward Euler, implicit in w) */
  class DCMotor { links() { return [[this.a, this.b]]; } constructor(a, b, p = {}, o = {}) { this.a = a; this.b = b; this.p = Object.assign({ R: 2, L: 1e-3, Ke: 0.01, Kt: 0.01, J: 1e-6, b: 1e-6, tc: 0, G: 1, Imax: 3, Vmax: 12 }, p); this.w = 0; this.th = 0; this.i = 0; this.tauLoad = 0; this.id = o.id; this.Jext = 0; this.bext = 0; this.kext = 0; }
    init(s) { this.br = s.branch(); }
    coef(s) { const p = this.p, h = s.h, J = p.J + this.Jext, b = p.b + this.bext + this.kext * h; const den = J / h + b, al = p.Kt / den, tf = (p.tc + this.tauLoad) * Math.tanh(this.w / 0.5) + (this.tauActive || 0) + this.kext * this.th;   // load torque resists the motion (friction, fan, conveyor); tauActive is a torque that can drive the shaft (gravity)
      const be = (J / h * this.w - tf) / den; return { al, be, den }; }
    lin(s) { const p = this.p, c = this.coef(s); s.VB(this.a, this.b, this.br, p.R + p.L / s.h + p.Ke * c.al); }
    rhs(s) { const p = this.p, c = this.coef(s); s.rr(s.bi(this.br), -p.L / s.h * this.i + p.Ke * c.be); }
    accept(s, x, dt) { const c = this.coef(s); this.i = x[s.bi(this.br)]; this.w = c.al * this.i + c.be; this.th += this.w * dt; }
    acceptDC(s, x) { this.i = x[s.bi(this.br)]; }
    check(s) { if (Math.abs(this.i) > this.p.Imax) s.warn("I" + this.id, `${this.id}: motor current ${Math.abs(this.i).toFixed(2)} A above its ${this.p.Imax} A rating (stall or overload): the winding overheats`, "danger", this.id);
      const v = s.v(this.a) - s.v(this.b); const ov = Math.abs(v) > 1.5 * this.p.Vmax; if (!ov) this.ovT = null; else if (this.ovT == null) this.ovT = s.t;   // a flyback spike for microseconds is normal: only a lasting over-voltage counts
      if (ov && s.t - this.ovT > 2e-3) s.warn("V" + this.id, `${this.id}: ${Math.abs(v).toFixed(1)} V is far above its ${this.p.Vmax} V rating`, "danger", this.id); }
    get rpm() { return this.w * 60 / (2 * Math.PI) / this.p.G; } get shaft() { return this.th / this.p.G; } get shaftW() { return this.w / this.p.G; } }
  /* coil with a back-EMF set each step from outside (stepper, BLDC phases): V = R i + L di/dt + e */
  class Coil { links() { return [[this.a, this.b]]; } constructor(a, b, R, L, o = {}) { this.a = a; this.b = b; this.R = R; this.L = L; this.i = 0; this.e = 0; this.id = o.id; }
    init(s) { this.br = s.branch(); } lin(s) { s.VB(this.a, this.b, this.br, this.R + this.L / s.h); } rhs(s) { s.rr(s.bi(this.br), -this.L / s.h * this.i + this.e); }
    accept(s, x) { this.i = x[s.bi(this.br)]; } acceptDC(s, x) { this.i = x[s.bi(this.br)]; } }

  FS.Circuit = { Sim, Resistor, Capacitor, Inductor, VSource, ISource, Switch, Drive, AvgBridge, Diode, BJT, MOSFET, VCVS, VCCS, Nullor, DropSwitch, DCMotor, Coil, VT0, pnjlim };
})(FS);
if (typeof module !== "undefined") module.exports = FS;
