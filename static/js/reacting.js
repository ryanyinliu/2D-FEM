/* Copyright (c) 2026 Ryan Liu. All rights reserved. Multiphysics Studio Student - proprietary; see LICENSE.md.
   Copying, redistributing or reselling this file or the app is prohibited without written permission. */
/* reacting.js - compressible reacting flow (combustion) for Multiphysics Studio Student.
   The finite-volume method of compressible.js (HLLC fluxes, MUSCL + Venkatakrishnan, SSP-RK3, local or global time
   steps, planar or axisymmetric) with two more transported scalars, the fuel and oxygen mass fractions, and
   - one-step global kinetics F + s O2 -> products with the rate and heat release of thermochem.js (the heat release
     follows the local equivalence ratio so the flame temperature matches chemical equilibrium);
   - an effective gas: constant gamma and R per fuel / oxidiser pair (FS.Comb.gasModel);
   - laminar transport: Sutherland viscosity, Pr = 0.72, unit Lewis number; an optional thickened flame (diffusion
     times F, rate divided by F: same flame speed, a flame thick enough for the mesh);
   - optional algebraic turbulence: mixing-length eddy viscosity mu_t = rho l^2 |S| (Pr_t = Sc_t = 0.7) and the
     eddy-break-up limit on the rate, w = min(w_Arrhenius, C rho |S| min(Y_F, Y_O / s));
   - boundary streams: an inlet edge carries its own state (velocity, T, mixture: air, fuel, premixed at phi, or
     burnt gas), a reed valve (inflow from a plenum only while the inside pressure is below it), pressure outlets
     with ambient back-flow;
   - post-processing: heat release, mixture fraction, local phi, thermal-NO formation (Zeldovich with equilibrium O),
     combustion efficiency, exit temperature and pattern factor, thrust and specific impulse, detonation-front speed,
     pulse frequency. */
var FS = (typeof FS !== "undefined") ? FS : {};
(function (FS) {
  "use strict";
  const PR = 0.72, PRT = 0.7, G0 = 9.80665, NV = 6;
  const sutherland = (T) => 1.716e-5 * Math.pow(T / 273.15, 1.5) * (273.15 + 110.4) / (T + 110.4);
  const yieldNow = () => new Promise((r) => (typeof setImmediate !== "undefined" ? setImmediate(r) : setTimeout(r, 0)));

  /* HLLC flux (Toro) with ratio of specific heats g; primitive (rho, u, v, p) */
  function hllc(g, rL, uL, vL, pL, rR, uR, vR, pR, nx, ny, F) {
    const unL = uL * nx + vL * ny, unR = uR * nx + vR * ny;
    const aL = Math.sqrt(g * pL / rL), aR = Math.sqrt(g * pR / rR);
    const EL = pL / (g - 1) + 0.5 * rL * (uL * uL + vL * vL), ER = pR / (g - 1) + 0.5 * rR * (uR * uR + vR * vR);
    const sl = Math.sqrt(rL), sr = Math.sqrt(rR), HL = (EL + pL) / rL, HR = (ER + pR) / rR;
    const un = (sl * unL + sr * unR) / (sl + sr), ut = (sl * (uL * uL + vL * vL) + sr * (uR * uR + vR * vR)) / (sl + sr), H = (sl * HL + sr * HR) / (sl + sr);
    const a = Math.sqrt(Math.max((g - 1) * (H - 0.5 * ut), 1e-12));
    const SL = Math.min(unL - aL, un - a), SR = Math.max(unR + aR, un + a);
    if (SL >= 0) { F[0] = rL * unL; F[1] = rL * uL * unL + pL * nx; F[2] = rL * vL * unL + pL * ny; F[3] = (EL + pL) * unL; return; }
    if (SR <= 0) { F[0] = rR * unR; F[1] = rR * uR * unR + pR * nx; F[2] = rR * vR * unR + pR * ny; F[3] = (ER + pR) * unR; return; }
    const jump = Math.abs(pL - pR) / Math.min(pL, pR), wE = jump <= 0.25 ? 0 : jump >= 0.75 ? 1 : (jump - 0.25) / 0.5;
    let H0 = 0, H1 = 0, H2 = 0, H3 = 0;
    if (wE > 0) {
      const k = 1 / (SR - SL);
      H0 = (SR * rL * unL - SL * rR * unR + SL * SR * (rR - rL)) * k;
      H1 = (SR * (rL * uL * unL + pL * nx) - SL * (rR * uR * unR + pR * nx) + SL * SR * (rR * uR - rL * uL)) * k;
      H2 = (SR * (rL * vL * unL + pL * ny) - SL * (rR * vR * unR + pR * ny) + SL * SR * (rR * vR - rL * vL)) * k;
      H3 = (SR * (EL + pL) * unL - SL * (ER + pR) * unR + SL * SR * (ER - EL)) * k;
      if (wE >= 1) { F[0] = H0; F[1] = H1; F[2] = H2; F[3] = H3; return; }
    }
    const SM = (pR - pL + rL * unL * (SL - unL) - rR * unR * (SR - unR)) / (rL * (SL - unL) - rR * (SR - unR));
    if (SM >= 0) {
      const c = rL * (SL - unL) / (SL - SM);
      F[0] = rL * unL + SL * (c - rL); F[1] = rL * uL * unL + pL * nx + SL * (c * (uL + (SM - unL) * nx) - rL * uL);
      F[2] = rL * vL * unL + pL * ny + SL * (c * (vL + (SM - unL) * ny) - rL * vL); F[3] = (EL + pL) * unL + SL * (c * (EL / rL + (SM - unL) * (SM + pL / (rL * (SL - unL)))) - EL);
    } else {
      const c = rR * (SR - unR) / (SR - SM);
      F[0] = rR * unR + SR * (c - rR); F[1] = rR * uR * unR + pR * nx + SR * (c * (uR + (SM - unR) * nx) - rR * uR);
      F[2] = rR * vR * unR + pR * ny + SR * (c * (vR + (SM - unR) * ny) - rR * vR); F[3] = (ER + pR) * unR + SR * (c * (ER / rR + (SM - unR) * (SM + pR / (rR * (SL - unR)))) - ER);
    }
    if (wE > 0) { F[0] += wE * (H0 - F[0]); F[1] += wE * (H1 - F[1]); F[2] += wE * (H2 - F[2]); F[3] += wE * (H3 - F[3]); }
  }

  /* face gradient of variable q between cells c1, c2 (average of the cell gradients, corrected along the centre line) */
  function fgrad(G, W, c1, c2, q, tx, ty, dl, o, j) {
    const a = 0.5 * (G[12 * c1 + 2 * q] + G[12 * c2 + 2 * q]), b = 0.5 * (G[12 * c1 + 2 * q + 1] + G[12 * c2 + 2 * q + 1]);
    const k = (W[NV * c2 + q] - W[NV * c1 + q]) / dl - (a * tx + b * ty); o[j] = a + k * tx; o[j + 1] = b + k * ty;
  }
  function bgrad(G, W, c1, q, wb, tx, ty, dl, o, j) {
    const a = G[12 * c1 + 2 * q], b = G[12 * c1 + 2 * q + 1], k = (wb - W[NV * c1 + q]) / dl - (a * tx + b * ty); o[j] = a + k * tx; o[j + 1] = b + k * ty;
  }
  class ReactSolver {
    constructor(mesh, sk, log) {
      this.m = mesh; this.sk = sk; this.log = log || (() => {});
      const c = this.c = Object.assign({ fuel: "CH4", oxid: "air", p: 101325, T: 298.15, viscous: true, axisym: false, cfl: 0.7, maxIter: 20000, tol: 1e-4, thicken: 1, ebu: 4, ignIter: 400 }, sk.physics.react || {});
      this.compressible = true; this.reacting = true; this.flow = true; this.heat = true; this.info = {}; this.warnings = [];
      this.axi = !!c.axisym; this.mu0 = c.viscous ? 1 : 0; this.soft = c.softOutlet != null ? +c.softOutlet : 0.3;
      const gm = this.gm = Object.assign(FS.Comb.gasModel(c.fuel, c.oxid, { Tu: c.Tgas || 298.15, p: c.pGas || 101325 }), c.gas || {});
      if (c.A) gm.A = c.A;
      // "cj": scale the heat release so that the detonation (Chapman-Jouguet) speed of this constant-gamma gas equals the
      // equilibrium value: the burnt gas of a real detonation dissociates, which the one-step model does not
      if (c.qScale === "cj") {
        const T1 = c.fill ? +c.fill.T || c.T : c.T, ph = c.fill && c.fill.phi != null ? +c.fill.phi : 1, D = FS.Comb.cj({ fuel: c.fuel, oxid: c.oxid, phi: ph, T: T1, p: c.p }).D;
        const g = gm.gamma, a1 = Math.sqrt(g * gm.R * T1), M = D / a1, H = Math.pow((M * M - 1) / (2 * M), 2), Yf = 1 / (1 + gm.OFst / ph);
        const qNeed = 2 * g * gm.R * T1 * H / (g * g - 1), qNow = gm.Q * FS.Comb.qOf(gm, ph) * Math.min(Yf, (1 - Yf) * gm.YoAir / gm.s);
        this.qScale = qNeed / qNow; gm.Q *= this.qScale; this.Dcj = D;
      } else if (+c.qScale > 0) { this.qScale = +c.qScale; gm.Q *= this.qScale; }
      this.g = gm.gamma; this.R = gm.R; this.cp = this.g * this.R / (this.g - 1);
      this.ZstAir = gm.YoAir / (gm.s + gm.YoAir);
      this.amb = { p: c.p, T: c.T, rho: c.p / (this.R * c.T), Yf: 0, Yo: gm.YoAir };
      this.inf = { rho: this.amb.rho, u: 0, v: 0, p: c.p, T: c.T, a: Math.sqrt(this.g * this.R * c.T), V: 1 };
      this.build();
    }
    /* a stream (inlet or valve) state from an edge's bc.stream: { V | u, v, T, p, mix: "air" | "fuel" | "burnt" | phi, Yf, Yo } */
    streamState(st) {
      const gm = this.gm, Ya = gm.YoAir; let Yf = 0, Yo = Ya;
      const mix = st.mix != null ? (st.mix === "oxid" ? "air" : st.mix) : st.phi != null ? +st.phi : "air";
      if (st.Yf != null) { Yf = +st.Yf; Yo = st.Yo != null ? +st.Yo : (1 - Yf) * Ya; }
      else if (mix === "fuel") { Yf = 1; Yo = 0; }
      else if (mix === "burnt") { const ph = st.phi != null ? +st.phi : 1, Y0 = 1 / (1 + gm.OFst / ph), O0 = (1 - Y0) * Ya, d = Math.min(Y0, O0 / gm.s); Yf = Y0 - d; Yo = O0 - gm.s * d; }
      else if (typeof mix === "number") { Yf = 1 / (1 + gm.OFst / mix); Yo = (1 - Yf) * Ya; }
      return { Yf, Yo, T: st.T != null ? +st.T : this.c.T, p: st.p != null ? +st.p : null, V: st.V != null ? +st.V : null, u: st.u, v: st.v, G: st.G != null ? +st.G : null, dir: st.dir || null, p0: st.p0 != null ? +st.p0 : null, T0: st.T0 != null ? +st.T0 : null };
    }
    build() {
      const m = this.m, X = m.X, sk = this.sk;
      let R = null; try { R = FS.regions(sk); } catch (e) { R = null; }
      const isFluid = (e) => { if (!R) return true; const f = R.faces[m.reg[e]]; return f && f.kind === "fluid"; };
      const cellOf = new Int32Array(m.nt).fill(-1), elems = [];
      for (let e = 0; e < m.nt; e++) if (isFluid(e)) { cellOf[e] = elems.length; elems.push(e); }
      const nc = this.nc = elems.length; if (!nc) throw new Error("No gas area to solve: the combustion solver needs a fluid area");
      this.elems = Int32Array.from(elems); this.cellOf = cellOf;
      const cx = new Float64Array(nc), cy = new Float64Array(nc), area = new Float64Array(nc), rc = new Float64Array(nc);
      for (let c = 0; c < nc; c++) {
        const e = elems[c], a = m.conn[6 * e], b = m.conn[6 * e + 1], d = m.conn[6 * e + 2];
        const ax = X[2 * a], ay = X[2 * a + 1], bx = X[2 * b], by = X[2 * b + 1], dx = X[2 * d], dy = X[2 * d + 1];
        cx[c] = (ax + bx + dx) / 3; cy[c] = (ay + by + dy) / 3; area[c] = Math.abs((bx - ax) * (dy - ay) - (dx - ax) * (by - ay)) / 2;
        rc[c] = this.axi ? Math.max(Math.abs(cy[c]), 1e-12) : 1;
      }
      Object.assign(this, { cx, cy, area, rc });
      { let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; for (let c = 0; c < nc; c++) { x0 = Math.min(x0, cx[c]); x1 = Math.max(x1, cx[c]); y0 = Math.min(y0, cy[c]); y1 = Math.max(y1, cy[c]); } this.Lref = Math.max(x1 - x0, y1 - y0, 1e-12); this.bb = [x0, y0, x1, y1]; }
      const nv = m.nv, key = (a, b) => (a < b ? a * nv + b : b * nv + a), tag = new Map();
      for (let b = 0; b < m.nb; b++) tag.set(key(m.bNodes[3 * b], m.bNodes[3 * b + 2]), m.bTag[b]);
      for (const ie of m.ifaceEdges || []) if (ie.a != null && ie.b != null) tag.set(key(ie.a, ie.b), ie.ent != null ? ie.ent : -1);
      const fmap = new Map(), F = [];
      for (let c = 0; c < nc; c++) {
        const e = elems[c];
        for (let k = 0; k < 3; k++) { const a = m.conn[6 * e + k], b = m.conn[6 * e + (k + 1) % 3], kk = key(a, b), f = fmap.get(kk); if (f == null) { fmap.set(kk, F.length); F.push([c, -1, a, b]); } else F[f][1] = c; }
      }
      const nf = this.nf = F.length;
      const fc1 = new Int32Array(nf), fc2 = new Int32Array(nf), fnx = new Float64Array(nf), fny = new Float64Array(nf), fL = new Float64Array(nf), fx = new Float64Array(nf), fy = new Float64Array(nf), fr = new Float64Array(nf), fbc = new Int8Array(nf), fent = new Int32Array(nf).fill(-1);
      const ents = new Map(sk.entities.map((e) => [e.id, e]));
      // bc codes: 0 interior, 1 wall, 2 slip/symmetry, 3 inlet stream, 4 outlet, 5 valve
      this.fst = new Array(nf).fill(null); this.wallT = new Float64Array(nf); this.pOut = new Float64Array(nf).fill(this.c.p);
      for (let f = 0; f < nf; f++) {
        const [c1, c2, a, b] = F[f], ax = X[2 * a], ay = X[2 * a + 1], bx = X[2 * b], by = X[2 * b + 1];
        let nx = by - ay, ny = -(bx - ax); const L = Math.hypot(nx, ny); nx /= L; ny /= L;
        const mx = (ax + bx) / 2, my = (ay + by) / 2;
        if ((mx - cx[c1]) * nx + (my - cy[c1]) * ny < 0) { nx = -nx; ny = -ny; }
        fc1[f] = c1; fc2[f] = c2; fnx[f] = nx; fny[f] = ny; fL[f] = L; fx[f] = mx; fy[f] = my; fr[f] = this.axi ? Math.abs(my) : 1;
        if (c2 < 0) {
          const t = tag.get(key(a, b)), ent = t == null ? -1 : t; fent[f] = ent;
          const e = ents.get(ent), fl = e && e.bc.flow;
          let code = 1;
          if (fl === "inlet" || fl === "flowrate") { code = e.bc.stream && e.bc.stream.valve ? 5 : 3; this.fst[f] = this.streamState(e.bc.stream || { V: this.c.Vin != null ? +this.c.Vin : +(e.bc.flowVal || [10])[0] || 10, phi: this.c.phiIn != null ? +this.c.phiIn : 1, T: this.c.T }); }
          else if (fl === "outlet" || fl === "pressure") { code = 4; const pv = fl === "pressure" ? +(e.bc.flowVal || [0])[0] : 0; this.pOut[f] = this.c.p + (isFinite(pv) ? pv : 0); }
          else if (fl === "slip") code = 2;
          if (this.axi && Math.abs(ay) < 1e-12 && Math.abs(by) < 1e-12) code = 2;
          fbc[f] = code;
          if (e && e.bc.heat === "temperature") this.wallT[f] = +e.bc.heatVal[0];
        }
      }
      Object.assign(this, { fc1, fc2, fnx, fny, fL, fx, fy, fr, fbc, fent });
      // the hottest the chemistry may make the gas: the hottest incoming stagnation temperature plus the largest adiabatic
      // temperature rise of any mixture (Lewis number 1 and adiabatic walls: no gas can get hotter than this by burning)
      { const gm = this.gm; let dTmax = 0; for (let k = 0; k < gm.qPhi.length; k++) { const ph = gm.qPhi[k], Y0 = 1 / (1 + gm.OFst / ph), O0 = (1 - Y0) * gm.YoAir; dTmax = Math.max(dTmax, gm.Q * gm.qTab[k] * Math.min(Y0, O0 / gm.s) / this.cp); }
        let T0 = this.c.T; for (const st of this.fst) if (st) { const V = st.V != null ? st.V : Math.hypot(+st.u || 0, +st.v || 0); T0 = Math.max(T0, (st.T0 || st.T) + V * V / (2 * this.cp)); }
        for (const z of [this.c.fill].concat(this.c.init || [])) if (z && z.T) T0 = Math.max(T0, +z.T - dTmax * (z.mix === "burnt" ? 1 : 0));
        this.Tcap = T0 + dTmax + 30; }
      const cf = Array.from({ length: nc }, () => []);
      for (let f = 0; f < nf; f++) { cf[fc1[f]].push(f); if (fc2[f] >= 0) cf[fc2[f]].push(f); }
      // a sketch drawn by hand: hold a spark in the middle third of the model for the first iterations
      if (this.c.ign === undefined && !(this.sk.physics.transient && this.sk.physics.transient.on)) { const [x0, y0, x1, y1] = this.bb; this.c.ign = { a: [x0 + 0.3 * (x1 - x0), y0], b: [x0 + 0.55 * (x1 - x0), y1], T: 2000 }; this.c.ignIter = this.c.ignIter || 400; }
      this.cfaces = cf; this.cfo = new Int32Array(nc + 1); for (let c = 0; c < nc; c++) this.cfo[c + 1] = this.cfo[c] + cf[c].length; this.cfl = new Int32Array(this.cfo[nc]); for (let c = 0; c < nc; c++) this.cfl.set(cf[c], this.cfo[c]);
      // the thickening factor: "auto" makes the laminar flame about 5 cells thick
      let Fth = this.c.thicken;
      if (Fth === "auto") { let hm = 0; for (let k = 0; k < nc; k++) hm += Math.sqrt(area[k]); hm /= nc; const fl = FS.Comb.flameSpeed(this.gm, { phi: this.c.phiRef || 1, N: 300 }); this.flame1D = fl; Fth = Math.max(1, 5 * (this.c.hFlame || hm) / fl.delta); }
      this.Fth = +Fth || 1;
      this.ndof = NV * nc; this.U = new Float64Array(NV * nc);
      this.W = new Float64Array(NV * nc); this.G = new Float64Array(12 * nc); this.GT = new Float64Array(2 * nc); this.phi = new Float64Array(NV * nc);
      this.Rs = new Float64Array(NV * nc); this.dtl = new Float64Array(nc); this.Smag = new Float64Array(nc); this.hrr = new Float64Array(nc);
      this.init();
    }
    setCell(c, r, u, v, p, Yf, Yo) { const U = this.U, k = NV * c; U[k] = r; U[k + 1] = r * u; U[k + 2] = r * v; U[k + 3] = p / (this.g - 1) + 0.5 * r * (u * u + v * v); U[k + 4] = r * Yf; U[k + 5] = r * Yo; }
    init() {
      const A = this.amb, fill = this.c.fill ? this.streamState(this.c.fill) : null;
      for (let c = 0; c < this.nc; c++) {
        let T = A.T, p = A.p, u = 0, v = 0, Yf = A.Yf, Yo = A.Yo;
        if (fill) { T = fill.T; p = fill.p || p; Yf = fill.Yf; Yo = fill.Yo; if (fill.u != null) u = +fill.u; if (fill.v != null) v = +fill.v; }
        for (const z of this.c.init || []) {
          const x = this.cx[c], y = this.cy[c];
          if (x >= Math.min(z.a[0], z.b[0]) && x <= Math.max(z.a[0], z.b[0]) && y >= Math.min(z.a[1], z.b[1]) && y <= Math.max(z.a[1], z.b[1])) {
            const s = this.streamState(z); T = s.T; if (s.p) p = s.p; Yf = s.Yf; Yo = s.Yo; if (z.u != null) u = +z.u; if (z.v != null) v = +z.v; }
        }
        this.setCell(c, p / (this.R * T), u, v, p, Yf, Yo);
      }
    }
    prim(U) {
      const W = this.W, nc = this.nc, g1 = this.g - 1;
      for (let c = 0; c < nc; c++) {
        const k = NV * c, r = Math.max(U[k], 1e-10), u = U[k + 1] / r, v = U[k + 2] / r;
        W[k] = r; W[k + 1] = u; W[k + 2] = v; W[k + 3] = Math.max(g1 * (U[k + 3] - 0.5 * r * (u * u + v * v)), 1e-3);
        W[k + 4] = Math.min(1, Math.max(0, U[k + 4] / r)); W[k + 5] = Math.min(1, Math.max(0, U[k + 5] / r));
      }
    }
    /* ghost state for boundary face f from the interior primitive w (6 values) */
    ghost(f, w, out) {
      const code = this.fbc[f], nx = this.fnx[f], ny = this.fny[f], g = this.g, R = this.R;
      const r = w[0], u = w[1], v = w[2], p = w[3];
      out[4] = w[4]; out[5] = w[5];
      if (code === 2 || (code === 1 && !this.mu0)) { const un = u * nx + v * ny; out[0] = r; out[1] = u - 2 * un * nx; out[2] = v - 2 * un * ny; out[3] = p; return; }
      if (code === 1) { out[0] = r; out[1] = -u; out[2] = -v; out[3] = p; return; }
      if (code === 3) {
        const s = this.fst[f]; let uu, vv;
        if (s.G != null) { const V = s.G / Math.max(p / (R * s.T), 1e-6), d = s.dir; if (d) { uu = V * d[0]; vv = V * d[1]; } else { uu = -V * nx; vv = -V * ny; } }      // fixed mass flux (an injector)
        else if (s.u != null || s.v != null) { uu = +(s.u || 0); vv = +(s.v || 0); } else { uu = -(s.V || 0) * nx; vv = -(s.V || 0) * ny; }
        const a = Math.sqrt(g * R * s.T), sup = Math.hypot(uu, vv) >= a;
        const pb = sup ? (s.p || this.c.p) : p;
        out[0] = pb / (R * s.T); out[1] = uu; out[2] = vv; out[3] = pb; out[4] = s.Yf; out[5] = s.Yo; return;
      }
      if (code === 5) {                                                     // reed valve from a plenum at p0, T0
        const s = this.fst[f], p0 = s.p0 || this.c.p * 1.02, T0 = s.T0 || this.c.T;
        if (p < p0) { const pr = Math.max(p / p0, 0.53), Tb = T0 * Math.pow(pr, (g - 1) / g), V = Math.sqrt(Math.max(0, 2 * this.cp * (T0 - Tb)));
          out[0] = p / (R * Tb); out[1] = -V * nx; out[2] = -V * ny; out[3] = p; out[4] = s.Yf; out[5] = s.Yo; return; }
        const un = u * nx + v * ny; out[0] = r; out[1] = u - 2 * un * nx; out[2] = v - 2 * un * ny; out[3] = p; return;      // closed
      }
      // outlet: supersonic out = extrapolate; subsonic = fixed pressure; back-flow = ambient air at that pressure
      const a = Math.sqrt(g * p / r), un = u * nx + v * ny, po = this.pOut[f];
      if (un >= a) { out[0] = r; out[1] = u; out[2] = v; out[3] = p; return; }
      if (un < 0) { out[0] = po / (R * this.amb.T); out[1] = u; out[2] = v; out[3] = po; out[4] = 0; out[5] = this.gm.YoAir; return; }
      // partly non-reflecting: relax towards the outlet pressure instead of imposing it (sound waves leave the model
      // rather than bouncing back and feeding on the heat release)
      const pb = p + this.soft * (po - p);
      out[0] = r * Math.pow(pb / p, 1 / g); out[1] = u; out[2] = v; out[3] = pb;
    }
    residual(U, dUdt, wantDt) {
      const nc = this.nc, nf = this.nf, W = this.W, G = this.G, GT = this.GT, phi = this.phi, g = this.g, R = this.R, cp = this.cp;
      const { fc1, fc2, fnx, fny, fL, fx, fy, fr, fbc, cx, cy, area, rc } = this;
      this.prim(U);
      const lmixC = this.c.turb ? +this.c.turb.l || 0 : 0, mutCap = this.c.turb && this.c.turb.cap ? +this.c.turb.cap : 200, turbX = this.c.turb && this.c.turb.xmax != null ? +this.c.turb.xmax : Infinity;
      const MUT = this.MUT || (this.MUT = new Float64Array(nc)), MU = this.MU || (this.MU = new Float64Array(nc)), gg = this._gg || (this._gg = new Float64Array(8));
      if (!this.ish) { this.ish = new Float64Array(nc); for (let c = 0; c < nc; c++) this.ish[c] = 1 / Math.sqrt(area[c]); }
      for (let c = 0; c < nc; c++) MU[c] = sutherland(W[NV * c + 3] / (W[NV * c] * R));
      G.fill(0); GT.fill(0);
      const gw = this._gw || (this._gw = new Float64Array(6)), gh = this._gh || (this._gh = new Float64Array(6));
      for (let f = 0; f < nf; f++) {
        const c1 = fc1[f], c2 = fc2[f], L = fL[f], nx = fnx[f] * L, ny = fny[f] * L, k1 = NV * c1;
        let w2;
        if (c2 >= 0) w2 = c2; else { for (let q = 0; q < 6; q++) gw[q] = W[k1 + q]; this.ghost(f, gw, gh); w2 = -1; }
        for (let q = 0; q < 6; q++) {
          const vf = 0.5 * (W[k1 + q] + (w2 >= 0 ? W[NV * w2 + q] : gh[q]));
          G[12 * c1 + 2 * q] += vf * nx; G[12 * c1 + 2 * q + 1] += vf * ny;
          if (c2 >= 0) { G[12 * c2 + 2 * q] -= vf * nx; G[12 * c2 + 2 * q + 1] -= vf * ny; }
        }
        const T1 = W[k1 + 3] / (W[k1] * R), T2 = w2 >= 0 ? W[NV * w2 + 3] / (W[NV * w2] * R) : gh[3] / (gh[0] * R), Tf = 0.5 * (T1 + T2);
        GT[2 * c1] += Tf * nx; GT[2 * c1 + 1] += Tf * ny; if (c2 >= 0) { GT[2 * c2] -= Tf * nx; GT[2 * c2 + 1] -= Tf * ny; }
      }
      for (let c = 0; c < nc; c++) { const ia = 1 / area[c]; for (let k = 0; k < 12; k++) G[12 * c + k] *= ia; GT[2 * c] *= ia; GT[2 * c + 1] *= ia;
        const ux = G[12 * c + 2], uy = G[12 * c + 3], vx = G[12 * c + 4], vy = G[12 * c + 5];
        this.Smag[c] = Math.sqrt(2 * (ux * ux + vy * vy) + (uy + vx) * (uy + vx));
        MUT[c] = lmixC > 0 && cx[c] <= turbX ? Math.min(W[NV * c] * lmixC * lmixC * this.Smag[c], mutCap * MU[c]) : 0; }
      // limiter
      const K3 = this.c.venkK != null ? this.c.venkK : 30;
      if (!this.E3 || this.E3K !== K3) { this.E3K = K3; this.E3 = new Float64Array(nc); for (let c = 0; c < nc; c++) this.E3[c] = Math.pow(K3 * Math.sqrt(area[c]) / this.Lref, 3);
        const a = this.inf.a; this.SC2 = Float64Array.from([this.amb.rho ** 2, a * a, a * a, this.amb.p ** 2, 0.09, 0.09]); }
      const E3 = this.E3, SC2 = this.SC2, CFO = this.cfo, CFL = this.cfl;
      if (this.firstOrder) phi.fill(0);
      else if (!this.freeze) for (let c = 0; c < nc; c++) {
        const k0 = NV * c, e3c = E3[c];
        for (let q = 0; q < 6; q++) {
          const w0 = W[k0 + q]; let mx = w0, mn = w0;
          for (let j = CFO[c]; j < CFO[c + 1]; j++) { const f = CFL[j], o = fc1[f] === c ? fc2[f] : fc1[f]; if (o >= 0) { const w = W[NV * o + q]; if (w > mx) mx = w; if (w < mn) mn = w; } }
          const e2 = e3c * SC2[q];
          let ph = 1;
          for (let j = CFO[c]; j < CFO[c + 1]; j++) {
            const f = CFL[j], d2 = G[12 * c + 2 * q] * (fx[f] - cx[c]) + G[12 * c + 2 * q + 1] * (fy[f] - cy[c]);
            if (Math.abs(d2) < 1e-300) continue;
            const d1 = d2 > 0 ? mx - w0 : mn - w0, y = ((d1 * d1 + e2) + 2 * d2 * d1) / (d1 * d1 + 2 * d2 * d2 + d1 * d2 + e2);
            if (y < ph) ph = y;
          }
          phi[k0 + q] = Math.max(0, Math.min(1, ph));
        }
      }
      dUdt.fill(0);
      const Fl = this._F || (this._F = new Float64Array(4)), wL = this._wL || (this._wL = new Float64Array(6)), wR = this._wR || (this._wR = new Float64Array(6));
      const lowM = this.c.lowMach !== false, mu0 = this.mu0, axi = this.axi, Fth = this.Fth, lmix = this.c.turb ? +this.c.turb.l || 0 : 0;
      if (wantDt) this.dtl.fill(0);
      const lam = this.dtl;
      for (let f = 0; f < nf; f++) {
        const c1 = fc1[f], c2 = fc2[f], nx = fnx[f], ny = fny[f], L = fL[f] * fr[f], k1 = NV * c1;
        const dx1 = fx[f] - cx[c1], dy1 = fy[f] - cy[c1];
        for (let q = 0; q < 6; q++) wL[q] = W[k1 + q] + phi[k1 + q] * (G[12 * c1 + 2 * q] * dx1 + G[12 * c1 + 2 * q + 1] * dy1);
        if (!(wL[0] > 0 && wL[3] > 0)) for (let q = 0; q < 6; q++) wL[q] = W[k1 + q];
        if (c2 >= 0) {
          const k2 = NV * c2, dx2 = fx[f] - cx[c2], dy2 = fy[f] - cy[c2];
          for (let q = 0; q < 6; q++) wR[q] = W[k2 + q] + phi[k2 + q] * (G[12 * c2 + 2 * q] * dx2 + G[12 * c2 + 2 * q + 1] * dy2);
          if (!(wR[0] > 0 && wR[3] > 0)) for (let q = 0; q < 6; q++) wR[q] = W[k2 + q];
        } else this.ghost(f, wL, wR);
        wL[4] = Math.min(1, Math.max(0, wL[4])); wL[5] = Math.min(1, Math.max(0, wL[5])); wR[4] = Math.min(1, Math.max(0, wR[4])); wR[5] = Math.min(1, Math.max(0, wR[5]));
        if (lowM && c2 >= 0) {    // low-Mach correction of the reconstructed velocities (Thornber et al., J. Comput. Phys. 2008)
          const z = Math.min(1, Math.max(Math.hypot(wL[1], wL[2]) / Math.sqrt(g * wL[3] / wL[0]), Math.hypot(wR[1], wR[2]) / Math.sqrt(g * wR[3] / wR[0])));
          if (z < 1) for (let q = 1; q < 3; q++) { const m = 0.5 * (wL[q] + wR[q]), d = 0.5 * z * (wL[q] - wR[q]); wL[q] = m + d; wR[q] = m - d; }
        }
        hllc(g, wL[0], wL[1], wL[2], wL[3], wR[0], wR[1], wR[2], wR[3], nx, ny, Fl);
        let f0 = Fl[0], f1 = Fl[1], f2 = Fl[2], f3 = Fl[3];
        let f4 = f0 * (f0 >= 0 ? wL[4] : wR[4]), f5 = f0 * (f0 >= 0 ? wL[5] : wR[5]);
        if (mu0 && (c2 >= 0 || fbc[f] === 1 || fbc[f] === 3 || fbc[f] === 5)) {
          const r1 = W[k1], T1 = W[k1 + 3] / (r1 * R);
          let ux, uy, vx, vy, Tx, Ty, Yfx, Yfy, Yox, Yoy, uf, vf, Tf, rf, Sf;
          if (c2 >= 0) {
            const k2 = NV * c2, r2 = W[k2], T2 = W[k2 + 3] / (r2 * R);
            const ex = cx[c2] - cx[c1], ey = cy[c2] - cy[c1], dl = Math.hypot(ex, ey), tx = ex / dl, ty = ey / dl;
            fgrad(G, W, c1, c2, 1, tx, ty, dl, gg, 0); fgrad(G, W, c1, c2, 2, tx, ty, dl, gg, 2); fgrad(G, W, c1, c2, 4, tx, ty, dl, gg, 4); fgrad(G, W, c1, c2, 5, tx, ty, dl, gg, 6);
            ux = gg[0]; uy = gg[1]; vx = gg[2]; vy = gg[3]; Yfx = gg[4]; Yfy = gg[5]; Yox = gg[6]; Yoy = gg[7];
            Tx = 0.5 * (GT[2 * c1] + GT[2 * c2]); Ty = 0.5 * (GT[2 * c1 + 1] + GT[2 * c2 + 1]); const k = (T2 - T1) / dl - (Tx * tx + Ty * ty); Tx += k * tx; Ty += k * ty;
            uf = 0.5 * (W[k1 + 1] + W[k2 + 1]); vf = 0.5 * (W[k1 + 2] + W[k2 + 2]); Tf = 0.5 * (T1 + T2); rf = 0.5 * (r1 + r2); Sf = 0.5 * (this.Smag[c1] + this.Smag[c2]);
          } else {
            const dl = Math.hypot(dx1, dy1), tx = dx1 / dl, ty = dy1 / dl;
            for (let q = 0; q < 6; q++) gw[q] = W[k1 + q]; this.ghost(f, gw, gh);
            const bu = fbc[f] === 1 ? 0 : gh[1], bv = fbc[f] === 1 ? 0 : gh[2];
            bgrad(G, W, c1, 1, bu, tx, ty, dl, gg, 0); bgrad(G, W, c1, 2, bv, tx, ty, dl, gg, 2); ux = gg[0]; uy = gg[1]; vx = gg[2]; vy = gg[3];
            if (fbc[f] === 1) { Yfx = Yfy = Yox = Yoy = 0; } else { bgrad(G, W, c1, 4, gh[4], tx, ty, dl, gg, 4); bgrad(G, W, c1, 5, gh[5], tx, ty, dl, gg, 6); Yfx = gg[4]; Yfy = gg[5]; Yox = gg[6]; Yoy = gg[7]; }
            const Tw = fbc[f] === 1 ? (this.wallT[f] > 0 ? this.wallT[f] : null) : gh[3] / (gh[0] * R);
            Tx = GT[2 * c1]; Ty = GT[2 * c1 + 1];
            if (Tw) { const k = (Tw - T1) / dl - (Tx * tx + Ty * ty); Tx += k * tx; Ty += k * ty; Tf = Tw; } else { const gn = Tx * nx + Ty * ny; Tx -= gn * nx; Ty -= gn * ny; Tf = T1; }
            uf = bu; vf = bv; rf = r1; Sf = this.Smag[c1];
            if (fbc[f] === 1) { Yfx = Yfy = Yox = Yoy = 0; }
          }
          const mul = c2 >= 0 ? 0.5 * (MU[c1] + MU[c2]) : sutherland(Tf), mut = lmix > 0 ? (c2 >= 0 ? 0.5 * (MUT[c1] + MUT[c2]) : MUT[c1]) : 0, mu = mul + mut;
          const kc = cp * (mul / PR * Fth + mut / PRT), rD = mul / PR * Fth + mut / PRT;
          const rr = axi ? Math.max(Math.abs(fy[f]), 1e-12) : 1, div = ux + vy + (axi ? vf / rr : 0);
          const txx = mu * (2 * ux - 2 / 3 * div), tyy = mu * (2 * vy - 2 / 3 * div), txy = mu * (uy + vx);
          f1 -= txx * nx + txy * ny; f2 -= txy * nx + tyy * ny;
          f3 -= (uf * txx + vf * txy) * nx + (uf * txy + vf * tyy) * ny + kc * (Tx * nx + Ty * ny);
          f4 -= rD * (Yfx * nx + Yfy * ny); f5 -= rD * (Yox * nx + Yoy * ny);
        }
        dUdt[k1] -= f0 * L; dUdt[k1 + 1] -= f1 * L; dUdt[k1 + 2] -= f2 * L; dUdt[k1 + 3] -= f3 * L; dUdt[k1 + 4] -= f4 * L; dUdt[k1 + 5] -= f5 * L;
        if (c2 >= 0) { const k2 = NV * c2; dUdt[k2] += f0 * L; dUdt[k2 + 1] += f1 * L; dUdt[k2 + 2] += f2 * L; dUdt[k2 + 3] += f3 * L; dUdt[k2 + 4] += f4 * L; dUdt[k2 + 5] += f5 * L; }
        if (wantDt) {
          for (let side = 0; side < 2; side++) {
            const c = side ? c2 : c1; if (c < 0) break; const k = NV * c, r = W[k];
            const sv = Math.abs(W[k + 1] * nx + W[k + 2] * ny) + Math.sqrt(g * W[k + 3] / r);
            const nu = mu0 ? (MU[c] * (Fth > 1 ? Fth : 1) + MUT[c]) / r : 0;
            lam[c] += (sv + 2 * g / PR * nu * fL[f] * this.ish[c]) * fL[f] * (axi ? fr[f] / rc[c] : 1);
          }
        }
      }
      for (let c = 0; c < nc; c++) {
        const k = NV * c; let s = 0;
        if (axi) { s = W[k + 3]; if (mu0) { const mu = MU[c] + MUT[c], div = G[12 * c + 2] + G[12 * c + 5] + W[k + 2] / rc[c]; s -= mu * (2 * W[k + 2] / rc[c] - 2 / 3 * div); } }
        const vol = area[c] * rc[c];
        dUdt[k] /= vol; dUdt[k + 1] /= vol; dUdt[k + 2] = (dUdt[k + 2] + s * area[c]) / vol; dUdt[k + 3] /= vol; dUdt[k + 4] /= vol; dUdt[k + 5] /= vol;
      }
      if (wantDt) for (let c = 0; c < nc; c++) lam[c] = area[c] / Math.max(lam[c], 1e-300);
    }
    /* local equivalence ratio from the mixture fraction (fuel stream: pure fuel; oxidiser stream: the oxidiser) */
    phiOf(Yf, Yo) { const gm = this.gm, Z = (gm.s * Yf - Yo + gm.YoAir) / (gm.s + gm.YoAir); return Z <= 0 ? 0 : Z >= 1 ? 50 : Z / (1 - Z) * (1 - this.ZstAir) / this.ZstAir; }
    /* chemistry: integrate the source over dt in every cell (sub-steps limit the temperature rise per step) */
    chem(dtOf) {
      const nc = this.nc, U = this.U, gm = this.gm, R = this.R, g1 = this.g - 1, Fth = this.Fth, C = FS.Comb, ebu = this.c.turb ? (this.c.ebu || 4) : 0;
      const ign = this.ignOn ? this.c.ign : null;
      for (let c = 0; c < nc; c++) {
        const k = NV * c, r = U[k]; let Yf = Math.max(0, U[k + 4] / r), Yo = Math.max(0, U[k + 5] / r);
        if (Yf + Yo > 1) { const sc = 1 / (Yf + Yo); Yf *= sc; Yo *= sc; }
        const ke = 0.5 * (U[k + 1] * U[k + 1] + U[k + 2] * U[k + 2]) / r;
        let e = (U[k + 3] - ke) / r;                                         // internal energy per kg, e = R T / (g - 1)
        if (ign) { const x = this.cx[c], y = this.cy[c]; if (x >= ign.a[0] && x <= ign.b[0] && y >= ign.a[1] && y <= ign.b[1]) e = Math.max(e, R * (ign.T || 2000) / g1); }
        const phL = this.phiOf(Yf, Yo), q = gm.Q * C.qOf(gm, phL);
        let t = 0, dt = dtOf(c), wsum = 0, n = 0; const eCap = this.Tcap * R / g1;
        while (t < dt && n < 40 && Yf > 1e-7 && Yo > 1e-7) {
          const T = e * g1 / R; let w = C.rate(gm, r, T, Yf, Yo, phL) / Fth;
          if (ebu) w = Math.min(w, ebu * r * this.Smag[c] * Math.min(Yf, Yo / gm.s));
          if (!(w > 0)) break;
          let h = dt - t; const dYmax = Math.min(0.25 * Yf + 1e-7, 0.25 * Yo / gm.s + 1e-7, 40 * R / g1 / q + 1e-9);
          if (w / r * h > dYmax) h = dYmax * r / w;
          let dY = Math.min(w / r * h, Yf, Yo / gm.s);
          if (e + q * dY > eCap) { dY = Math.max(0, (eCap - e) / q); if (dY <= 0) { Yf = Yf; break; } }
          Yf -= dY; Yo -= gm.s * dY; e += q * dY; wsum += dY * r; t += h; n++;
        }
        this.hrr[c] = dt > 0 ? q * wsum / dt : 0;
        U[k + 4] = r * Yf; U[k + 5] = r * Yo; U[k + 3] = r * e + ke;
      }
    }
    rk3(dt) {
      const n = NV * this.nc, U = this.U, R = this.Rs, U0 = this.U0 || (this.U0 = new Float64Array(n)), U1 = this.U1 || (this.U1 = new Float64Array(n));
      U0.set(U);
      this.residual(U, R, true);
      const cfl = this.c.cfl * (this.cflRamp != null ? this.cflRamp : 1), dl = this.dtl;
      const step = (k) => (dt != null ? dt : cfl * dl[(k / NV) | 0]);
      for (let k = 0; k < n; k++) U1[k] = U0[k] + step(k) * R[k];
      this.residual(U1, R, false);
      for (let k = 0; k < n; k++) U1[k] = 0.75 * U0[k] + 0.25 * (U1[k] + step(k) * R[k]);
      this.residual(U1, R, false);
      for (let k = 0; k < n; k++) U[k] = U0[k] / 3 + 2 / 3 * (U1[k] + step(k) * R[k]);
      let bad = 0;
      for (let c = 0; c < this.nc; c++) { const k = NV * c, r = U[k], e = U[k + 3] - 0.5 * (U[k + 1] ** 2 + U[k + 2] ** 2) / r; if (!(r > 0) || !(e > 0)) { for (let q = 0; q < NV; q++) U[k + q] = U0[k + q]; bad++; } }
      if (bad > 0.2 * this.nc) return NaN;
      this.chem((c) => (dt != null ? dt : cfl * dl[c]));
      let s = 0; for (let c = 0; c < this.nc; c++) { const k = NV * c, d = (U[k] - U0[k]) / Math.max(step(k), 1e-300) / this.amb.rho; s += d * d; }
      return Math.sqrt(s / this.nc);
    }
    /* a cell far hotter than any flame can make (a sign of an instability) */
    badT() { if (!this.Tlim) this.Tlim = Math.max(4000, 1.25 * this.Tcap); const U = this.U, g1 = this.g - 1, R = this.R;
      for (let c = 0; c < this.nc; c++) { const k = NV * c, r = U[k], e = (U[k + 3] - 0.5 * (U[k + 1] * U[k + 1] + U[k + 2] * U[k + 2]) / r) / r; if (e * g1 / R > this.Tlim) return true; } return false; }
    globalDt() { this.prim(this.U); this.residual(this.U, this.Rs, true); let d = Infinity; for (let c = 0; c < this.nc; c++) d = Math.min(d, this.dtl[c]); return d * this.c.cfl; }
    progress(f, extra) { if (this.onProgress) this.onProgress(Object.assign({ f, phase: this.phase, elapsed: (Date.now() - this.t0) / 1000, eta: f > 0.02 ? (Date.now() - this.t0) / 1000 * (1 - f) / f : null }, extra || {})); }
    async solve() {
      this.t0 = Date.now(); this.phase = "steady"; this.cache = null; const hist = this.liveHist = []; this.freeze = false; this.info = {};
      const maxIt = this.c.maxIter, tol = this.c.tol; let r0 = null, r = 0, it = 0; const mon = [];
      this.log(`reacting ${this.mu0 ? "Navier-Stokes" : "Euler"}${this.axi ? " (axisymmetric)" : ""}: ${this.nc} cells, ${FS.Comb.FUELS[this.c.fuel].name} / ${FS.Comb.OXIDIZERS[this.c.oxid].name}, gamma ${this.g.toFixed(3)}, flame thickening ${this.Fth.toFixed(1)}`);
      for (it = 1; it <= maxIt; it++) {
        while (this.paused && !this.cancel) await new Promise((res) => setTimeout(res, 200));
        if (this.cancel) throw new Error("cancelled");
        if (this.stopKeep) break;
        const nFirst = this.c.firstOrder != null ? this.c.firstOrder : 300;
        this.firstOrder = it <= nFirst; this.cflRamp = Math.min(1, 0.2 + it / 300); this.ignOn = !!this.c.ign && it <= this.c.ignIter;
        if (it % 100 === 1) { this.chk = this.U.slice(); this.chkIt = it; }
        r = this.rk3(null);
        if (!isFinite(r) || this.badT()) {             // recover: go back to the last good state, halve the CFL number, first order for a while
          if (!this.chk || (this.recover = (this.recover || 0) + 1) > 6) throw new Error("the combustion solve diverged: try a smaller CFL number or a finer mesh");
          this.U.set(this.chk); this.c.cfl *= 0.5; this.c.firstOrder = Math.max(this.c.firstOrder != null ? this.c.firstOrder : 300, it + 200);
          this.log(`  unstable at iteration ${it}: back to iteration ${this.chkIt}, CFL now ${this.c.cfl.toFixed(2)}`); this.warnings.push("the solver had to lower the CFL number to stay stable"); r = r0 || 1; continue;
        }
        if (it <= 50 || (it > nFirst && it <= nFirst + 50)) r0 = Math.max(r0 || 0, r);
        if (it % 10 === 0) { hist.push(r / r0); this.progress(Math.min(0.99, Math.max(it / maxIt, Math.log10(Math.max(r / r0, 1e-12)) / Math.log10(tol)))); }
        if (it % 200 === 0) this.log(`  iteration ${it}: residual ${(r / r0).toExponential(2)}`);
        if (it % 100 === 0 && it > Math.max(nFirst, this.c.ignIter) + 400) {
          const d = this.combustionSummary(true); mon.push([d.heat, d.Tout]);
          const steady = mon.length > 5 && mon.slice(-5).every(([q, T]) => Math.abs(q - mon[mon.length - 1][0]) < 2e-3 * Math.abs(mon[mon.length - 1][0] || 1) && Math.abs(T - mon[mon.length - 1][1]) < 2e-3 * mon[mon.length - 1][1]);
          if (!this.freeze && r / r0 < 1e-3) this.freeze = true;
          if ((steady && Math.abs(d.massRel) < 1e-2) || r / r0 < tol) { this.info.steady = true; this.log(`  heat release and exit temperature steady to 0.2 % over 400 iterations: converged`); break; }
        }
        if (it % 20 === 0) await yieldNow();
      }
      this.info = Object.assign(this.info, { iterations: it, residual: r / r0, time: (Date.now() - this.t0) / 1000, ndof: NV * this.nc, converged: !!this.info.steady || r / r0 < tol });
      this.log(`  ${this.info.converged ? "converged" : "stopped"} after ${it} iterations, ${this.info.time.toFixed(1)} s`);
      this.frames = null; this.nframes = 1; this.cache = null; this.progress(1);
      return this.U;
    }
    async transient() {
      this.t0 = Date.now(); this.phase = "transient"; const tr = Object.assign({ tEnd: 1e-3 }, this.sk.physics.transient || {});
      const tEnd = +tr.tEnd, nSave = Math.max(10, Math.min(150, Math.round(+tr.frames || 60)));
      const frames = [{ t: 0, U: this.U.slice() }]; let t = 0, k = 0, next = tEnd / nSave;
      const hist = this.thist = { t: [], p: [], thrust: [], mdot: [], front: [] }, probe = this.c.probe ? this.cellAt(this.c.probe[0], this.c.probe[1]) : -1;
      this.firstOrder = false; this.cflRamp = 1;
      this.log(`reacting transient to t = ${tEnd} s: ${this.nc} cells`);
      while (t < tEnd - 1e-15) {
        while (this.paused && !this.cancel) await new Promise((res) => setTimeout(res, 200));
        if (this.cancel) throw new Error("cancelled");
        if (this.stopKeep) break;
        this.ignOn = !!this.c.ign && t < (this.c.ignTime || 0);
        let dt = this.globalDt(); if (t + dt > tEnd) dt = tEnd - t;
        if (!isFinite(this.rk3(dt))) throw new Error("the combustion solve diverged");
        t += dt; k++;
        if (k % 4 === 0) { this.prim(this.U); hist.t.push(t); hist.p.push(probe >= 0 ? this.W[NV * probe + 3] : NaN); const th = this.thrust(); hist.thrust.push(th.F); hist.mdot.push(th.mdotIn); hist.front.push(this.frontX()); }
        if (t >= next - 1e-15) { frames.push({ t, U: this.U.slice() }); next += tEnd / nSave; this.progress(t / tEnd); await yieldNow(); }
      }
      this.frames = frames; this.nframes = frames.length; this.times = frames.map((f) => f.t); this.frame = frames.length - 1; this.t = t;
      this.info = { steps: k, time: (Date.now() - this.t0) / 1000, ndof: NV * this.nc, transient: "reacting" };
      this.cache = null; this.progress(1);
      return this.U;
    }
    async loadFrame(k) { if (!this.frames) return; k = Math.max(0, Math.min(this.frames.length - 1, k)); this.U.set(this.frames[k].U); this.frame = k; this.t = this.frames[k].t; this.cache = null; }
    blendFrame(k, a) { if (!this.frames || k + 1 >= this.frames.length) return; const A = this.frames[k].U, B = this.frames[k + 1].U; for (let i = 0; i < this.U.length; i++) this.U[i] = A[i] + a * (B[i] - A[i]); this.t = this.frames[k].t + a * (this.frames[k + 1].t - this.frames[k].t); this.cache = null; }
    cellAt(x, y) { const l = this.locate(x, y); return l ? this.cellOf[l[0]] : -1; }
    /* the right-most point where the pressure exceeds twice ambient: a detonation or shock front */
    frontX() { let x = -Infinity; for (let c = 0; c < this.nc; c++) if (this.W[NV * c + 3] > 2 * this.amb.p && this.cx[c] > x) x = this.cx[c]; return x; }
    fieldList() {
      return [["T", "T", "temperature"], ["hrr", "Heat release", "volheat"], ["Yf", "Fuel Y<sub>F</sub>", "ratio"], ["Yo", "Oxygen Y<sub>O₂</sub>", "ratio"], ["Yp", "Products", "ratio"], ["phi", "Local φ", "ratio"],
        ["Z", "Mixture fraction Z", "ratio"], ["no", "NO formation (ppm/ms)", "ratio"], ["p", "p", "pressure"], ["mach", "M", "ratio"], ["speed", "|u|", "velocity"], ["rho", "ρ", "density"], ["schlieren", "≋", "ratio"], ["vort", "ω", "rate"]];
    }
    cellField(name) {
      const nc = this.nc, U = this.U, out = new Float64Array(nc), g = this.g, R = this.R, gm = this.gm;
      if (name === "schlieren") {
        this.prim(U); const G = new Float64Array(2 * nc);
        for (let f = 0; f < this.nf; f++) { const c1 = this.fc1[f], c2 = this.fc2[f], rf = c2 >= 0 ? 0.5 * (this.W[NV * c1] + this.W[NV * c2]) : this.W[NV * c1], L = this.fL[f]; G[2 * c1] += rf * this.fnx[f] * L; G[2 * c1 + 1] += rf * this.fny[f] * L; if (c2 >= 0) { G[2 * c2] -= rf * this.fnx[f] * L; G[2 * c2 + 1] -= rf * this.fny[f] * L; } }
        let mx = 0; for (let c = 0; c < nc; c++) { out[c] = Math.hypot(G[2 * c], G[2 * c + 1]) / this.area[c]; mx = Math.max(mx, out[c]); }
        for (let c = 0; c < nc; c++) out[c] = Math.exp(-12 * out[c] / Math.max(mx, 1e-30));
        return out;
      }
      if (name === "hrr") { out.set(this.hrr); return out; }
      for (let c = 0; c < nc; c++) {
        const k = NV * c, r = U[k], u = U[k + 1] / r, v = U[k + 2] / r, p = (g - 1) * (U[k + 3] - 0.5 * r * (u * u + v * v)), T = p / (r * R), Yf = Math.max(0, U[k + 4] / r), Yo = Math.max(0, U[k + 5] / r);
        let val;
        switch (name) {
          case "rho": val = r; break; case "u": val = u; break; case "v": val = v; break; case "p": val = p; break; case "T": val = T; break;
          case "speed": val = Math.hypot(u, v); break; case "mach": val = Math.hypot(u, v) / Math.sqrt(g * p / r); break;
          case "pt": val = p * Math.pow(1 + 0.5 * (g - 1) * (u * u + v * v) / (g * p / r), g / (g - 1)); break;
          case "Yf": val = Yf; break; case "Yo": val = Yo; break;
          case "Z": val = Math.min(1, Math.max(0, (gm.s * Yf - Yo + gm.YoAir) / (gm.s + gm.YoAir))); break;
          case "phi": val = Math.min(4, this.phiOf(Yf, Yo)); break;
          case "Yp": { const Z = Math.min(1, Math.max(0, (gm.s * Yf - Yo + gm.YoAir) / (gm.s + gm.YoAir))), Yinert = (1 - Z) * (1 - gm.YoAir); val = Math.max(0, 1 - Yf - Yo - Yinert); break; }
          case "no": val = this.noRate(r, T, Yo, Z0(gm, Yf, Yo)); break;
          default: val = NaN;
        }
        out[c] = val;
      }
      return out;
    }
    /* thermal NO formation rate (ppm by volume per ms): d[NO]/dt = 2 k1 [O]eq [N2], k1 = 1.8e14 exp(-38370/T) cm3/(mol s),
       [O]eq = 3.97e5 T^-1/2 [O2]^1/2 exp(-31090/T) mol/m3 (Turns, An Introduction to Combustion, ch. 5) */
    noRate(r, T, Yo, Z) {
      if (this.gm.YoAir > 0.5 || T < 1500) return 0;
      const Yn2 = (1 - Z) * (1 - this.gm.YoAir) * 0.97;
      const cO2 = r * Yo / 0.032 * 1e-6, cN2 = r * Yn2 / 0.028 * 1e-6, cTot = r / 0.0285 * 1e-6;     // mol/cm3
      const O = 3.97e5 / Math.sqrt(T) * Math.sqrt(Math.max(cO2 * 1e6, 0)) * Math.exp(-31090 / T) * 1e-6;   // the correlation is in mol/m3
      const w = 2 * 1.8e14 * Math.exp(-38370 / T) * O * cN2;                                     // mol/(cm3 s)
      return w / cTot * 1e6 * 1e-3;
    }
    field(name) {
      if (!this.cache) this.cache = {};
      if (this.cache[name]) return this.cache[name];
      const m = this.m, cfv = name === "vort" ? this.vortCells() : this.cellField(name), n2 = m.n2, out = new Float64Array(n2), wsum = new Float64Array(n2);
      for (let c = 0; c < this.nc; c++) { const e = this.elems[c], A = this.area[c]; for (let k = 0; k < 3; k++) { const n = m.conn[6 * e + k]; out[n] += A * cfv[c]; wsum[n] += A; } }
      for (let n = 0; n < m.nv; n++) out[n] = wsum[n] > 0 ? out[n] / wsum[n] : NaN;
      for (let e = 0; e < m.nt; e++) if (this.cellOf[e] >= 0) for (let k = 0; k < 3; k++) { const a = m.conn[6 * e + k], b = m.conn[6 * e + (k + 1) % 3], mid = m.conn[6 * e + 3 + k]; out[mid] = 0.5 * (out[a] + out[b]); }
      return (this.cache[name] = out);
    }
    vortCells() { this.prim(this.U); const G = new Float64Array(this.nc); for (let f = 0; f < this.nf; f++) { const c1 = this.fc1[f], c2 = this.fc2[f], L = this.fL[f]; const uf = c2 >= 0 ? 0.5 * (this.W[NV * c1 + 1] + this.W[NV * c2 + 1]) : this.W[NV * c1 + 1], vf = c2 >= 0 ? 0.5 * (this.W[NV * c1 + 2] + this.W[NV * c2 + 2]) : this.W[NV * c1 + 2]; const w = (vf * this.fnx[f] - uf * this.fny[f]) * L; G[c1] += w; if (c2 >= 0) G[c2] -= w; } for (let c = 0; c < this.nc; c++) G[c] /= this.area[c]; return G; }
    evaluate(x, y, name) {
      const loc = this.locate(x, y); if (!loc) return NaN;
      const [e, xi, eta] = loc; if (this.cellOf[e] < 0) return NaN;
      const f = this.field(name), m = this.m, L = [1 - xi - eta, xi, eta];
      let s = 0; for (let k = 0; k < 3; k++) s += L[k] * f[m.conn[6 * e + k]];
      return s;
    }
    cellValue(x, y, name) { const loc = this.locate(x, y); if (!loc) return NaN; const c = this.cellOf[loc[0]]; return c < 0 ? NaN : this.cellField(name)[c]; }
    elemAt(x, y) { const l = this.locate(x, y); return l ? l[0] : -1; }
    force(eid) {
      this.prim(this.U); let Fx = 0, Fy = 0; const gh = new Float64Array(6);
      for (let f = 0; f < this.nf; f++) {
        if (this.fc2[f] >= 0 || this.fent[f] !== eid) continue;
        const c = this.fc1[f], w = this.fL[f] * (this.axi ? 2 * Math.PI * Math.abs(this.fy[f]) : 1);
        this.ghost(f, this.W.subarray(NV * c, NV * c + 6), gh);
        const pw = 0.5 * (this.W[NV * c + 3] + gh[3]) - this.amb.p; Fx += pw * this.fnx[f] * w; Fy += pw * this.fny[f] * w;
      }
      return [Fx, Fy];
    }
    /* thrust: momentum and pressure flux leaving through the outlets (x direction), and the mass flows */
    thrust() {
      this.prim(this.U); let F = 0, mOut = 0, mIn = 0, A = 0; const gh = new Float64Array(6);
      for (let f = 0; f < this.nf; f++) {
        if (this.fc2[f] >= 0) continue; const code = this.fbc[f]; if (code !== 3 && code !== 4 && code !== 5) continue;
        const c = this.fc1[f], w = this.W.subarray(NV * c, NV * c + 6); this.ghost(f, w, gh);
        const r = 0.5 * (w[0] + gh[0]), u = 0.5 * (w[1] + gh[1]), v = 0.5 * (w[2] + gh[2]), p = 0.5 * (w[3] + gh[3]), un = u * this.fnx[f] + v * this.fny[f];
        const dA = this.fL[f] * (this.axi ? 2 * Math.PI * Math.abs(this.fy[f]) : 1), q = r * un * dA;
        if (code === 4) { F += (q * u + (p - this.amb.p) * this.fnx[f] * dA); A += dA; if (q > 0) mOut += q; } else if (q < 0) { mIn -= q; F += q * u; }
      }
      return { F, mOut, mdotIn: mIn, Aout: A };
    }
    combustionSummary(quick) {
      this.prim(this.U);
      const gm = this.gm, gh = new Float64Array(6);
      let fuelIn = 0, fuelOut = 0, mIn = 0, mOut = 0, TmOut = 0, Tmax = 0, Tout = -Infinity, ptIn = 0, ptOut = 0, TIn = 0, aIn = 0, aOut = 0, heat = 0;
      for (let f = 0; f < this.nf; f++) {
        if (this.fc2[f] >= 0) continue; const code = this.fbc[f]; if (code !== 3 && code !== 4 && code !== 5) continue;
        const c = this.fc1[f], w = this.W.subarray(NV * c, NV * c + 6); this.ghost(f, w, gh);
        const r = 0.5 * (w[0] + gh[0]), u = 0.5 * (w[1] + gh[1]), v = 0.5 * (w[2] + gh[2]), p = 0.5 * (w[3] + gh[3]), Yf = 0.5 * (w[4] + gh[4]);
        const dA = this.fL[f] * (this.axi ? 2 * Math.PI * Math.abs(this.fy[f]) : 1), q = r * (u * this.fnx[f] + v * this.fny[f]) * dA, T = p / (r * this.R);
        const pt = p * Math.pow(1 + 0.5 * (this.g - 1) * (u * u + v * v) / (this.g * p / r), this.g / (this.g - 1));
        if (q < 0) { mIn -= q; fuelIn -= q * Yf; ptIn -= q * pt; TIn -= q * T; aIn -= q; }
        else { mOut += q; fuelOut += q * Yf; TmOut += q * T; Tout = Math.max(Tout, T); ptOut += q * pt; aOut += q; }
      }
      for (let c = 0; c < this.nc; c++) { heat += this.hrr[c] * this.area[c] * (this.axi ? 2 * Math.PI * this.rc[c] : 1); if (!quick) Tmax = Math.max(Tmax, this.W[NV * c + 3] / (this.W[NV * c] * this.R)); }
      const Tavg = aOut > 0 ? TmOut / aOut : NaN, Tin = aIn > 0 ? TIn / aIn : NaN;
      const out = { fuelIn, fuelOut, eta: fuelIn > 0 ? 1 - fuelOut / fuelIn : NaN, mIn, mOut, massRel: (mOut - mIn) / Math.max(mIn, 1e-30), Tout: Tavg, ToutMax: Tout, Tin, Tmax,
        pattern: (Tout - Tavg) / Math.max(Tavg - Tin, 1e-9), dpt: aIn > 0 && aOut > 0 ? 1 - (ptOut / aOut) / (ptIn / aIn) : NaN, heat };
      if (quick) return out;
      const th = this.thrust(); out.thrust = th.F; out.Isp = th.mOut > 0 ? th.F / (th.mOut * G0) : NaN;
      // thermal NO emission index: g NO per kg of fuel burnt (formation integrated over the gas, ppm -> mass)
      let noMol = 0; const NOr = this.cellField("no");
      for (let c = 0; c < this.nc; c++) { const r = this.W[NV * c], cTot = r / 0.0285; noMol += NOr[c] * 1e-6 * 1e3 * cTot * this.area[c] * (this.axi ? 2 * Math.PI * this.rc[c] : 1); }
      if (this.c.rocket) {      // characteristic velocity from the chamber pressure and the mass flow through the nozzle, and the equilibrium value
        const rk = this.c.rocket, pc = this.cellValue(rk.pcAt[0], rk.pcAt[1], "p"); out.pc = pc; out.cstar = pc * rk.At / Math.max(th.mOut, 1e-30);
        try { const ref = FS.Comb.rocket({ fuel: this.c.fuel, oxid: this.c.oxid, OF: rk.OF, pc, eps: rk.eps, pa: this.amb.p }); out.cstarEq = ref.cstar; out.IspEqSL = ref.IspSL; } catch (e) { out.cstarEq = NaN; }
      }
      out.EINO = fuelIn > fuelOut ? noMol * 0.030 * 1000 / (fuelIn - fuelOut) : 0;
      if (this.thist && this.thist.t.length > 8) {
        const H = this.thist, n = H.t.length;
        if (H.p.some(isFinite)) {   // pulse frequency from the mean crossings of the probe pressure over the second half
          const i0 = Math.floor(n / 2), pm = H.p.slice(i0).reduce((s, x) => s + x, 0) / (n - i0); let cr = [];
          for (let i = i0 + 1; i < n; i++) if (H.p[i - 1] < pm && H.p[i] >= pm) cr.push(H.t[i]);
          out.freq = cr.length > 1 ? (cr.length - 1) / (cr[cr.length - 1] - cr[0]) : NaN; out.pAmp = (Math.max(...H.p.slice(i0)) - Math.min(...H.p.slice(i0))) / 2;
          out.thrustMean = H.thrust.slice(i0).reduce((s, x) => s + x, 0) / (n - i0);
        }
        // front speed: least-squares slope of the front position over the last 60 % (where it is inside the domain)
        const pts = H.t.map((t, i) => [t, H.front[i]]).filter(([, x], i) => isFinite(x) && i > 0.4 * n && x < this.bb[2] - 0.02 * (this.bb[2] - this.bb[0]));
        if (pts.length > 4) { const mt = pts.reduce((s, p) => s + p[0], 0) / pts.length, mx = pts.reduce((s, p) => s + p[1], 0) / pts.length; let a = 0, b = 0; for (const [t, x] of pts) { a += (t - mt) * (x - mx); b += (t - mt) ** 2; } out.frontSpeed = a / b; }
      }
      return out;
    }
    diagnostics() {
      const d = this.combustionSummary(false);
      let Mmax = 0; const M = this.cellField("mach"); for (let c = 0; c < this.nc; c++) Mmax = Math.max(Mmax, M[c]);
      return Object.assign(d, { compressible: true, reacting: true, massIn: d.mIn, massOut: d.mOut, Mmax, iterations: this.info.iterations, residual: this.info.residual, netOutflow: 0, inflow: d.mIn, energyRel: null, heatPer: {} });
    }
    /* one line for the solved message */
    summaryText(fmt) {
      const d = this.diagnostics(), f = fmt || ((v, n) => (+v).toPrecision(n || 3)), parts = [];
      if (isFinite(d.eta) && d.fuelIn > 0) parts.push(`burnt ${(100 * d.eta).toFixed(1)} %`);
      parts.push(`peak T ${Math.round(d.Tmax)} K`);
      if (isFinite(d.Tout)) parts.push(`exit T ${Math.round(d.Tout)} K`);
      if (this.c.report && this.c.report.includes("pattern") && isFinite(d.pattern)) parts.push(`pattern factor ${d.pattern.toFixed(2)}`);
      if (this.c.report && this.c.report.includes("dpt") && isFinite(d.dpt)) parts.push(`total-pressure loss ${(100 * d.dpt).toFixed(1)} %`);
      if (this.c.report && this.c.report.includes("thrust")) parts.push(`thrust ${f(d.thrust)} N${this.axi ? "" : "/m"}, Isp ${Math.round(d.Isp)} s`);
      if (this.c.rocket && isFinite(d.cstar)) parts.push(`chamber ${(d.pc / 1e5).toFixed(2)} bar, c* ${Math.round(d.cstar)} m/s (equilibrium ${Math.round(d.cstarEq)}, ${(100 * d.cstar / d.cstarEq).toFixed(0)} %)`);
      if (this.c.report && this.c.report.includes("no") && isFinite(d.EINO)) parts.push(`thermal NO ${d.EINO.toPrecision(2)} g/kg fuel`);
      if (d.frontSpeed) parts.push(`front ${Math.round(d.frontSpeed)} m/s` + (this.Dcj ? ` (Chapman-Jouguet ${Math.round(this.Dcj)} m/s)` : ""));
      if (d.freq && this.c.report && this.c.report.includes("thrust") && this.fbc.includes(5)) parts.push(`${Math.round(d.freq)} Hz pulses, mean thrust ${f(d.thrustMean)} N${this.axi ? "" : "/m"}`);
      // steady runs: is the flow through the model steady yet? (mass out = mass in)
      if (!this.frames && d.mIn > 0 && isFinite(d.massRel)) parts.push(Math.abs(d.massRel) < 0.02 ? "mass in = out ✓" : `mass out/in ${(1 + d.massRel).toFixed(2)} ⚠ not steady yet: more iterations would change these numbers`);
      return parts.join(" · ");
    }
  }
  const Z0 = (gm, Yf, Yo) => Math.min(1, Math.max(0, (gm.s * Yf - Yo + gm.YoAir) / (gm.s + gm.YoAir)));
  if (FS.Solver) { ReactSolver.prototype.locator = FS.Solver.prototype.locator; ReactSolver.prototype.locate = FS.Solver.prototype.locate; }
  if (FS.FIELD_INFO) Object.assign(FS.FIELD_INFO, {
    hrr: { label: "q̇", cmap: "inferno", q: "volheat" }, Yf: { label: "Y_F", cmap: "viridis", q: "ratio" }, Yo: { label: "Y_O₂", cmap: "viridis", q: "ratio" }, Yp: { label: "Y_P", cmap: "magma", q: "ratio" },
    phi: { label: "φ", cmap: "coolwarm", q: "ratio" }, Z: { label: "Z", cmap: "viridis", q: "ratio" }, no: { label: "NO", cmap: "inferno", q: "ratio" } });
  FS.applyReactDefaults = () => {};
  FS.hllcG = hllc;
  FS.ReactSolver = ReactSolver;
})(FS);
if (typeof module !== "undefined") module.exports = FS;
