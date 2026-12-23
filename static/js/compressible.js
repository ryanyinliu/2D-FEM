/* Copyright (c) 2026 Ryan Liu. All rights reserved. Multiphysics Studio Student - proprietary; see LICENSE.md.
   Copying, redistributing or reselling this file or the app is prohibited without written permission. */
/* compressible.js - compressible Navier-Stokes / Euler solver (ideal gas) for Multiphysics Studio Student.
   Cell-centred finite volumes on the fluid triangles of the app's mesh:
   - inviscid flux: HLLC (Toro) with Einfeldt wave speeds; MUSCL reconstruction of (rho, u, v, p) from
     Green-Gauss gradients with the Venkatakrishnan limiter (second order, shock capturing)
   - viscous flux: Newtonian stress with Stokes' hypothesis, Fourier conduction, Sutherland viscosity,
     Pr = 0.72; face gradients = average of the cell gradients corrected along the line of centres
   - planar 2D or axisymmetric about the x axis (y = r): area-weighted form with the hoop-stress source
   - time: explicit three-stage SSP Runge-Kutta; local time steps to reach a steady state, or a global step
     for time-accurate runs (shock tubes, starting flows)
   Boundary conditions come from the sketch edges: inlet = free stream (supersonic: all fixed; subsonic:
   characteristic far field), outlet / pressure = outflow (supersonic: extrapolated; subsonic: fixed p),
   slip = inviscid wall or symmetry, any other edge = wall (no-slip if viscous; isothermal if it has a fixed
   temperature, else adiabatic). The x axis is a symmetry line in axisymmetric runs. */
var FS = (typeof FS !== "undefined") ? FS : {};
(function (FS) {
  "use strict";
  const GAMMA = 1.4, RGAS = 287.05, PR = 0.72;
  FS.GAS = { gamma: GAMMA, R: RGAS, cp: GAMMA * RGAS / (GAMMA - 1), Pr: PR };
  const sutherland = (T) => 1.716e-5 * Math.pow(T / 273.15, 1.5) * (273.15 + 110.4) / (T + 110.4);
  FS.sutherland = sutherland;
  const yieldNow = () => new Promise((r) => (typeof setImmediate !== "undefined" ? setImmediate(r) : setTimeout(r, 0)));

  /* HLLC flux across a face with unit normal (nx, ny); states as primitive (rho, u, v, p); adds into F[0..3] */
  function hllc(rL, uL, vL, pL, rR, uR, vR, pR, nx, ny, F) {
    const g = GAMMA;
    const unL = uL * nx + vL * ny, unR = uR * nx + vR * ny;
    const aL = Math.sqrt(g * pL / rL), aR = Math.sqrt(g * pR / rR);
    const EL = pL / (g - 1) + 0.5 * rL * (uL * uL + vL * vL), ER = pR / (g - 1) + 0.5 * rR * (uR * uR + vR * vR);
    const sl = Math.sqrt(rL), sr = Math.sqrt(rR), HL = (EL + pL) / rL, HR = (ER + pR) / rR;
    const un = (sl * unL + sr * unR) / (sl + sr), ut = (sl * (uL * uL + vL * vL) + sr * (uR * uR + vR * vR)) / (sl + sr), H = (sl * HL + sr * HR) / (sl + sr);
    const a = Math.sqrt(Math.max((g - 1) * (H - 0.5 * ut), 1e-12));
    const SL = Math.min(unL - aL, un - a), SR = Math.max(unR + aR, un + a);
    if (SL >= 0) { F[0] = rL * unL; F[1] = rL * uL * unL + pL * nx; F[2] = rL * vL * unL + pL * ny; F[3] = (EL + pL) * unL; return; }
    if (SR <= 0) { F[0] = rR * unR; F[1] = rR * uR * unR + pR * nx; F[2] = rR * vR * unR + pR * ny; F[3] = (ER + pR) * unR; return; }
    // strong shock across this face: HLLE (no contact wave) suppresses the carbuncle instability of HLLC at bow shocks
    // blend weight: 0 for weak waves (HLLC), 1 across strong shocks (HLLE); smooth, so faces do not flip between the two
    const jump = Math.abs(pL - pR) / Math.min(pL, pR), wE = jump <= 0.25 ? 0 : jump >= 0.75 ? 1 : (jump - 0.25) / 0.5;
    let H0 = 0, H1 = 0, H2 = 0, H3 = 0;
    if (wE > 0) {
      const FL0 = rL * unL, FL1 = rL * uL * unL + pL * nx, FL2 = rL * vL * unL + pL * ny, FL3 = (EL + pL) * unL;
      const FR0 = rR * unR, FR1 = rR * uR * unR + pR * nx, FR2 = rR * vR * unR + pR * ny, FR3 = (ER + pR) * unR, k = 1 / (SR - SL);
      F[0] = (SR * FL0 - SL * FR0 + SL * SR * (rR - rL)) * k; F[1] = (SR * FL1 - SL * FR1 + SL * SR * (rR * uR - rL * uL)) * k;
      H0 = (SR * FL0 - SL * FR0 + SL * SR * (rR - rL)) * k; H1 = (SR * FL1 - SL * FR1 + SL * SR * (rR * uR - rL * uL)) * k;
      H2 = (SR * FL2 - SL * FR2 + SL * SR * (rR * vR - rL * vL)) * k; H3 = (SR * FL3 - SL * FR3 + SL * SR * (ER - EL)) * k;
      if (wE >= 1) { F[0] = H0; F[1] = H1; F[2] = H2; F[3] = H3; return; }
    }
    const SM = (pR - pL + rL * unL * (SL - unL) - rR * unR * (SR - unR)) / (rL * (SL - unL) - rR * (SR - unR));
    if (SM >= 0) {
      const c = rL * (SL - unL) / (SL - SM), ps = pL + rL * (unL - SL) * (unL - SM);
      const Us0 = c, Us1 = c * (uL + (SM - unL) * nx), Us2 = c * (vL + (SM - unL) * ny), Us3 = c * (EL / rL + (SM - unL) * (SM + pL / (rL * (SL - unL))));
      F[0] = rL * unL + SL * (Us0 - rL); F[1] = rL * uL * unL + pL * nx + SL * (Us1 - rL * uL); F[2] = rL * vL * unL + pL * ny + SL * (Us2 - rL * vL); F[3] = (EL + pL) * unL + SL * (Us3 - EL); void ps;
      if (wE > 0) { F[0] += wE * (H0 - F[0]); F[1] += wE * (H1 - F[1]); F[2] += wE * (H2 - F[2]); F[3] += wE * (H3 - F[3]); }
    } else {
      const c = rR * (SR - unR) / (SR - SM);
      const Us0 = c, Us1 = c * (uR + (SM - unR) * nx), Us2 = c * (vR + (SM - unR) * ny), Us3 = c * (ER / rR + (SM - unR) * (SM + pR / (rR * (SR - unR))));
      F[0] = rR * unR + SR * (Us0 - rR); F[1] = rR * uR * unR + pR * nx + SR * (Us1 - rR * uR); F[2] = rR * vR * unR + pR * ny + SR * (Us2 - rR * vR); F[3] = (ER + pR) * unR + SR * (Us3 - ER);
      if (wE > 0) { F[0] += wE * (H0 - F[0]); F[1] += wE * (H1 - F[1]); F[2] += wE * (H2 - F[2]); F[3] += wE * (H3 - F[3]); }
    }
  }
  FS.hllc = hllc;

  class CompSolver {
    constructor(mesh, sk, log) {
      this.m = mesh; this.sk = sk; this.log = log || (() => {});
      const ph = sk.physics, c = this.c = Object.assign({ M: 2, p: 101325, T: 288.15, angle: 0, viscous: true, axisym: false, cfl: 0.8, maxIter: 20000, tol: 1e-5 }, ph.comp || {});
      this.compressible = true; this.flow = true; this.heat = true; this.info = {}; this.warnings = [];
      this.axi = !!c.axisym;
      // free stream
      const a = Math.sqrt(GAMMA * RGAS * c.T), V = c.M * a, th = (+c.angle || 0) * Math.PI / 180;
      this.inf = { rho: c.p / (RGAS * c.T), u: V * Math.cos(th), v: V * Math.sin(th), p: c.p, T: c.T, a, V };
      this.mu0 = c.viscous ? 1 : 0;
      this.build();
    }
    build() {
      const m = this.m, X = m.X, sk = this.sk;
      let R = null; try { R = FS.regions(sk); } catch (e) { R = null; }
      const isFluid = (e) => { if (!R) return true; const f = R.faces[m.reg[e]]; return f && f.kind === "fluid"; };
      const cellOf = new Int32Array(m.nt).fill(-1), elems = [];
      for (let e = 0; e < m.nt; e++) if (isFluid(e)) { cellOf[e] = elems.length; elems.push(e); }
      const nc = this.nc = elems.length; if (!nc) throw new Error("No gas area to solve: the compressible solver needs a fluid area");
      this.elems = Int32Array.from(elems); this.cellOf = cellOf;
      const cx = new Float64Array(nc), cy = new Float64Array(nc), area = new Float64Array(nc), rc = new Float64Array(nc);
      for (let c = 0; c < nc; c++) {
        const e = elems[c], a = m.conn[6 * e], b = m.conn[6 * e + 1], d = m.conn[6 * e + 2];
        const ax = X[2 * a], ay = X[2 * a + 1], bx = X[2 * b], by = X[2 * b + 1], dx = X[2 * d], dy = X[2 * d + 1];
        cx[c] = (ax + bx + dx) / 3; cy[c] = (ay + by + dy) / 3; area[c] = Math.abs((bx - ax) * (dy - ay) - (dx - ax) * (by - ay)) / 2;
        rc[c] = this.axi ? Math.max(Math.abs(cy[c]), 1e-12) : 1;
      }
      Object.assign(this, { cx, cy, area, rc });
      { let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; for (let c = 0; c < nc; c++) { x0 = Math.min(x0, cx[c]); x1 = Math.max(x1, cx[c]); y0 = Math.min(y0, cy[c]); y1 = Math.max(y1, cy[c]); } this.Lref = Math.max(x1 - x0, y1 - y0, 1e-12); }
      // boundary tags: mesh boundary edges and interfaces (fluid next to a solid = wall)
      const nv = m.nv, key = (a, b) => (a < b ? a * nv + b : b * nv + a), tag = new Map();
      for (let b = 0; b < m.nb; b++) tag.set(key(m.bNodes[3 * b], m.bNodes[3 * b + 2]), m.bTag[b]);
      for (const ie of m.ifaceEdges || []) if (ie.a != null && ie.b != null) tag.set(key(ie.a, ie.b), ie.ent != null ? ie.ent : -1);
      // faces
      const fmap = new Map(), F = [];
      for (let c = 0; c < nc; c++) {
        const e = elems[c];
        for (let k = 0; k < 3; k++) {
          const a = m.conn[6 * e + k], b = m.conn[6 * e + (k + 1) % 3], kk = key(a, b);
          const f = fmap.get(kk);
          if (f == null) { fmap.set(kk, F.length); F.push([c, -1, a, b]); } else F[f][1] = c;
        }
      }
      const nf = this.nf = F.length;
      const fc1 = new Int32Array(nf), fc2 = new Int32Array(nf), fnx = new Float64Array(nf), fny = new Float64Array(nf), fL = new Float64Array(nf), fx = new Float64Array(nf), fy = new Float64Array(nf), fr = new Float64Array(nf), fbc = new Int8Array(nf), fent = new Int32Array(nf).fill(-1);
      const ents = new Map(sk.entities.map((e) => [e.id, e]));
      // bc codes: 0 interior, 1 wall (no-slip or slip if inviscid), 2 slip/symmetry, 3 free stream, 4 outflow
      const bcCode = (ent) => {
        const e = ents.get(ent); if (!e) return 1;
        const f = e.bc.flow;
        if (f === "inlet" || f === "flowrate") return 3;
        if (f === "outlet" || f === "pressure") return 4;
        if (f === "slip") return 2;
        return 1;
      };
      this.wallT = new Float64Array(nf); this.wallU = new Float64Array(2 * nf); this.pOut = new Float64Array(nf);
      for (let f = 0; f < nf; f++) {
        const [c1, c2, a, b] = F[f], ax = X[2 * a], ay = X[2 * a + 1], bx = X[2 * b], by = X[2 * b + 1];
        let nx = by - ay, ny = -(bx - ax); const L = Math.hypot(nx, ny); nx /= L; ny /= L;
        const mx = (ax + bx) / 2, my = (ay + by) / 2;
        if ((mx - cx[c1]) * nx + (my - cy[c1]) * ny < 0) { nx = -nx; ny = -ny; }
        fc1[f] = c1; fc2[f] = c2; fnx[f] = nx; fny[f] = ny; fL[f] = L; fx[f] = mx; fy[f] = my; fr[f] = this.axi ? Math.abs(my) : 1;
        if (c2 < 0) {
          const t = tag.get(key(a, b)), ent = t == null ? -1 : t; fent[f] = ent;
          let code = ent >= 0 ? bcCode(ent) : 1;
          if (this.axi && Math.abs(ay) < 1e-12 && Math.abs(by) < 1e-12) code = 2;          // the axis
          fbc[f] = code;
          const e = ents.get(ent);
          if (e && e.bc.heat === "temperature") this.wallT[f] = +e.bc.heatVal[0];
          if (e && e.bc.flow === "moving") { this.wallU[2 * f] = +e.bc.flowVal[0] || 0; this.wallU[2 * f + 1] = +e.bc.flowVal[1] || 0; }
          // Outlet = free outflow (extrapolated: right for supersonic exits and the wake behind a shock); Pressure = a given
          // back pressure (gauge, relative to the free stream), imposed where the outflow is subsonic
          if (code === 4) { const pv = e && e.bc.flow === "pressure" ? +(e.bc.flowVal || [0])[0] : NaN; this.pOut[f] = isFinite(pv) ? this.inf.p + pv : NaN; }
        }
      }
      Object.assign(this, { fc1, fc2, fnx, fny, fL, fx, fy, fr, fbc, fent });
      // cell -> faces (for limiter neighbour sets)
      const cf = Array.from({ length: nc }, () => []);
      for (let f = 0; f < nf; f++) { cf[fc1[f]].push(f); if (fc2[f] >= 0) cf[fc2[f]].push(f); }
      this.cfaces = cf;
      this.ndof = 4 * nc; this.U = new Float64Array(4 * nc); this.init();
      this.W = new Float64Array(4 * nc); this.G = new Float64Array(8 * nc); this.GT = new Float64Array(2 * nc); this.phi = new Float64Array(4 * nc);
      this.Rs = new Float64Array(4 * nc); this.dtl = new Float64Array(nc);
    }
    init() {
      const I = this.inf, U = this.U, E = I.p / (GAMMA - 1) + 0.5 * I.rho * (I.u * I.u + I.v * I.v);
      let init = this.c.init;
      // stored (JSON) initial states: a Riemann problem split at x0, or a normal shock of Mach Ms moving in +x into the free stream
      if (init && typeof init === "object") {
        const o = init;
        if (o.type === "riemann") init = (x) => (x < o.x0 ? o.left : o.right);
        else if (o.type === "shock") {
          const g = GAMMA, M2 = o.Ms * o.Ms, p2 = I.p * (1 + 2 * g / (g + 1) * (M2 - 1)), r2 = I.rho * (g + 1) * M2 / ((g - 1) * M2 + 2), W = o.Ms * I.a, u2 = W * (1 - I.rho / r2);
          const post = { rho: r2, u: u2, v: 0, p: p2 }, pre = { rho: I.rho, u: 0, v: 0, p: I.p };
          init = (x) => (x < o.x0 ? post : pre);
          this.postShock = post; this.inS = { rho: r2, u: u2, v: 0, p: p2, a: Math.sqrt(g * p2 / r2) };      // the inlet keeps feeding the gas behind the shock
        } else init = null;
      }
      for (let c = 0; c < this.nc; c++) {
        let r = I.rho, u = I.u, v = I.v, p = I.p;
        if (typeof init === "function") { const s = init(this.cx[c], this.cy[c]); if (s) { r = s.rho; u = s.u; v = s.v; p = s.p; } }
        U[4 * c] = r; U[4 * c + 1] = r * u; U[4 * c + 2] = r * v; U[4 * c + 3] = p / (GAMMA - 1) + 0.5 * r * (u * u + v * v);
      }
      void E;
    }
    prim(U) {
      const W = this.W, nc = this.nc;
      for (let c = 0; c < nc; c++) {
        const r = Math.max(U[4 * c], 1e-10), u = U[4 * c + 1] / r, v = U[4 * c + 2] / r;
        const p = Math.max((GAMMA - 1) * (U[4 * c + 3] - 0.5 * r * (u * u + v * v)), 1e-6);
        W[4 * c] = r; W[4 * c + 1] = u; W[4 * c + 2] = v; W[4 * c + 3] = p;
      }
    }
    /* ghost (boundary) state for face f given the interior primitive state; returns [r, u, v, p] */
    ghost(f, r, u, v, p, out) {
      const code = this.fbc[f], nx = this.fnx[f], ny = this.fny[f], I = code === 3 && this.inS ? this.inS : this.inf;
      if (code === 2 || (code === 1 && !this.mu0)) { const un = u * nx + v * ny; out[0] = r; out[1] = u - 2 * un * nx; out[2] = v - 2 * un * ny; out[3] = p; return; }
      if (code === 1) { const uw = this.wallU[2 * f], vw = this.wallU[2 * f + 1]; out[0] = r; out[1] = 2 * uw - u; out[2] = 2 * vw - v; out[3] = p; return; }
      const a = Math.sqrt(GAMMA * p / r), un = u * nx + v * ny;
      if (code === 3) {                                                     // free stream: characteristic far field
        const unI = I.u * nx + I.v * ny;
        if (unI <= -I.a) { out[0] = I.rho; out[1] = I.u; out[2] = I.v; out[3] = I.p; return; }             // supersonic inflow
        if (un >= a) { out[0] = r; out[1] = u; out[2] = v; out[3] = p; return; }                           // supersonic outflow
        const Rp = un + 2 * a / (GAMMA - 1), Rm = unI - 2 * I.a / (GAMMA - 1), unB = 0.5 * (Rp + Rm), aB = 0.25 * (GAMMA - 1) * (Rp - Rm);
        let s, ut, vt;
        if (unB > 0) { s = p / Math.pow(r, GAMMA); ut = u - un * nx; vt = v - un * ny; } else { s = I.p / Math.pow(I.rho, GAMMA); ut = I.u - unI * nx; vt = I.v - unI * ny; }
        const rB = Math.pow(aB * aB / (GAMMA * s), 1 / (GAMMA - 1));
        out[0] = rB; out[1] = ut + unB * nx; out[2] = vt + unB * ny; out[3] = rB * aB * aB / GAMMA; return;
      }
      // outflow
      if (un >= a || !isFinite(this.pOut[f])) { if (un < 0 && !isFinite(this.pOut[f])) { out[0] = r; out[1] = u - un * nx; out[2] = v - un * ny; out[3] = p; return; } out[0] = r; out[1] = u; out[2] = v; out[3] = p; return; }
      if (un < 0) { out[0] = I.rho; out[1] = I.u; out[2] = I.v; out[3] = this.pOut[f]; return; }            // back-flow: free-stream state
      out[0] = r * Math.pow(this.pOut[f] / p, 1 / GAMMA); out[1] = u; out[2] = v; out[3] = this.pOut[f];
    }
    /* residual dU/dt (and local time steps) for state U */
    residual(U, dUdt, wantDt) {
      const nc = this.nc, nf = this.nf, W = this.W, G = this.G, GT = this.GT, phi = this.phi;
      const { fc1, fc2, fnx, fny, fL, fx, fy, fr, fbc, cx, cy, area, rc } = this;
      this.prim(U);
      // Green-Gauss gradients of r, u, v, p (and T)
      G.fill(0); GT.fill(0);
      const gh = this._gh || (this._gh = new Float64Array(4));
      for (let f = 0; f < nf; f++) {
        const c1 = fc1[f], c2 = fc2[f], L = fL[f], nx = fnx[f] * L, ny = fny[f] * L;
        let r2, u2, v2, p2;
        if (c2 >= 0) { r2 = W[4 * c2]; u2 = W[4 * c2 + 1]; v2 = W[4 * c2 + 2]; p2 = W[4 * c2 + 3]; }
        else { this.ghost(f, W[4 * c1], W[4 * c1 + 1], W[4 * c1 + 2], W[4 * c1 + 3], gh); r2 = gh[0]; u2 = gh[1]; v2 = gh[2]; p2 = gh[3]; }
        const rf = 0.5 * (W[4 * c1] + r2), uf = 0.5 * (W[4 * c1 + 1] + u2), vf = 0.5 * (W[4 * c1 + 2] + v2), pf = 0.5 * (W[4 * c1 + 3] + p2);
        const Tf = 0.5 * (W[4 * c1 + 3] / W[4 * c1] + p2 / r2) / RGAS;
        G[8 * c1] += rf * nx; G[8 * c1 + 1] += rf * ny; G[8 * c1 + 2] += uf * nx; G[8 * c1 + 3] += uf * ny; G[8 * c1 + 4] += vf * nx; G[8 * c1 + 5] += vf * ny; G[8 * c1 + 6] += pf * nx; G[8 * c1 + 7] += pf * ny;
        GT[2 * c1] += Tf * nx; GT[2 * c1 + 1] += Tf * ny;
        if (c2 >= 0) { G[8 * c2] -= rf * nx; G[8 * c2 + 1] -= rf * ny; G[8 * c2 + 2] -= uf * nx; G[8 * c2 + 3] -= uf * ny; G[8 * c2 + 4] -= vf * nx; G[8 * c2 + 5] -= vf * ny; G[8 * c2 + 6] -= pf * nx; G[8 * c2 + 7] -= pf * ny; GT[2 * c2] -= Tf * nx; GT[2 * c2 + 1] -= Tf * ny; }
      }
      for (let c = 0; c < nc; c++) { const ia = 1 / area[c]; for (let k = 0; k < 8; k++) G[8 * c + k] *= ia; GT[2 * c] *= ia; GT[2 * c + 1] *= ia; }
      // Venkatakrishnan limiter per variable
      const K3 = this.c.venkK != null ? this.c.venkK : 30;
      if (this.firstOrder) phi.fill(0);
      else if (!this.freeze) for (let c = 0; c < nc; c++) {
        const h = Math.sqrt(area[c]);
        // smooth region (no neighbour differs by more than 5 % in pressure or density): leave the reconstruction unlimited,
        // so smooth extrema (channel centre lines, boundary-layer edges) keep second-order accuracy
        { const p0 = W[4 * c + 3], r0 = W[4 * c]; let jmp = 0; for (const f of this.cfaces[c]) { const o = fc1[f] === c ? fc2[f] : fc1[f]; if (o >= 0) jmp = Math.max(jmp, Math.abs(W[4 * o + 3] - p0) / p0, Math.abs(W[4 * o] - r0) / r0); }
          if (jmp < 0.05) { phi[4 * c] = phi[4 * c + 1] = phi[4 * c + 2] = phi[4 * c + 3] = 1; continue; } }
        for (let q = 0; q < 4; q++) {
          const w0 = W[4 * c + q]; let mx = w0, mn = w0;
          for (const f of this.cfaces[c]) { const o = fc1[f] === c ? fc2[f] : fc1[f]; if (o >= 0) { const w = W[4 * o + q]; if (w > mx) mx = w; if (w < mn) mn = w; } }
          const sc = q === 0 ? this.inf.rho : q === 3 ? this.inf.p : this.inf.V + this.inf.a;   // dimensionless epsilon
          const e2 = Math.pow(K3 * h / this.Lref, 3) * sc * sc;
          let ph = 1;
          for (const f of this.cfaces[c]) {
            const d2 = G[8 * c + 2 * q] * (fx[f] - cx[c]) + G[8 * c + 2 * q + 1] * (fy[f] - cy[c]);
            if (Math.abs(d2) < 1e-300) continue;
            const d1 = d2 > 0 ? mx - w0 : mn - w0;
            const y = ((d1 * d1 + e2) + 2 * d2 * d1) / (d1 * d1 + 2 * d2 * d2 + d1 * d2 + e2);
            if (y < ph) ph = y;
          }
          phi[4 * c + q] = Math.max(0, Math.min(1, ph));
        }
      }
      // fluxes
      dUdt.fill(0);
      const Fl = this._F || (this._F = new Float64Array(4)), mu0 = this.mu0, cp = FS.GAS.cp, axi = this.axi;
      if (wantDt) this.dtl.fill(0);
      const lam = this.dtl;
      for (let f = 0; f < nf; f++) {
        const c1 = fc1[f], c2 = fc2[f], nx = fnx[f], ny = fny[f], L = fL[f] * fr[f];
        const dx1 = fx[f] - cx[c1], dy1 = fy[f] - cy[c1];
        let rL = W[4 * c1] + phi[4 * c1] * (G[8 * c1] * dx1 + G[8 * c1 + 1] * dy1);
        let uL = W[4 * c1 + 1] + phi[4 * c1 + 1] * (G[8 * c1 + 2] * dx1 + G[8 * c1 + 3] * dy1);
        let vL = W[4 * c1 + 2] + phi[4 * c1 + 2] * (G[8 * c1 + 4] * dx1 + G[8 * c1 + 5] * dy1);
        let pL = W[4 * c1 + 3] + phi[4 * c1 + 3] * (G[8 * c1 + 6] * dx1 + G[8 * c1 + 7] * dy1);
        if (!(rL > 0 && pL > 0)) { rL = W[4 * c1]; uL = W[4 * c1 + 1]; vL = W[4 * c1 + 2]; pL = W[4 * c1 + 3]; }
        let rR, uR, vR, pR;
        if (c2 >= 0) {
          const dx2 = fx[f] - cx[c2], dy2 = fy[f] - cy[c2];
          rR = W[4 * c2] + phi[4 * c2] * (G[8 * c2] * dx2 + G[8 * c2 + 1] * dy2);
          uR = W[4 * c2 + 1] + phi[4 * c2 + 1] * (G[8 * c2 + 2] * dx2 + G[8 * c2 + 3] * dy2);
          vR = W[4 * c2 + 2] + phi[4 * c2 + 2] * (G[8 * c2 + 4] * dx2 + G[8 * c2 + 5] * dy2);
          pR = W[4 * c2 + 3] + phi[4 * c2 + 3] * (G[8 * c2 + 6] * dx2 + G[8 * c2 + 7] * dy2);
          if (!(rR > 0 && pR > 0)) { rR = W[4 * c2]; uR = W[4 * c2 + 1]; vR = W[4 * c2 + 2]; pR = W[4 * c2 + 3]; }
        } else { this.ghost(f, rL, uL, vL, pL, gh); rR = gh[0]; uR = gh[1]; vR = gh[2]; pR = gh[3]; }
        hllc(rL, uL, vL, pL, rR, uR, vR, pR, nx, ny, Fl);
        let f0 = Fl[0], f1 = Fl[1], f2 = Fl[2], f3 = Fl[3];
        // viscous flux
        let muf = 0;
        if (mu0) {
          const r1 = W[4 * c1], T1 = W[4 * c1 + 3] / (r1 * RGAS);
          let ux, uy, vx, vy, Tx, Ty, uf, vf, Tf;
          if (c2 >= 0) {
            const r2 = W[4 * c2], T2 = W[4 * c2 + 3] / (r2 * RGAS);
            const ex = cx[c2] - cx[c1], ey = cy[c2] - cy[c1], dl = Math.hypot(ex, ey), tx = ex / dl, ty = ey / dl;
            const corr = (ga, gb, d) => d / dl - (ga * tx + gb * ty);
            ux = 0.5 * (G[8 * c1 + 2] + G[8 * c2 + 2]); uy = 0.5 * (G[8 * c1 + 3] + G[8 * c2 + 3]); let k = corr(ux, uy, W[4 * c2 + 1] - W[4 * c1 + 1]); ux += k * tx; uy += k * ty;
            vx = 0.5 * (G[8 * c1 + 4] + G[8 * c2 + 4]); vy = 0.5 * (G[8 * c1 + 5] + G[8 * c2 + 5]); k = corr(vx, vy, W[4 * c2 + 2] - W[4 * c1 + 2]); vx += k * tx; vy += k * ty;
            Tx = 0.5 * (GT[2 * c1] + GT[2 * c2]); Ty = 0.5 * (GT[2 * c1 + 1] + GT[2 * c2 + 1]); k = corr(Tx, Ty, T2 - T1); Tx += k * tx; Ty += k * ty;
            uf = 0.5 * (W[4 * c1 + 1] + W[4 * c2 + 1]); vf = 0.5 * (W[4 * c1 + 2] + W[4 * c2 + 2]); Tf = 0.5 * (T1 + T2);
          } else if (fbc[f] === 1) {                                         // no-slip wall: one-sided gradients to the wall values
            const uw = this.wallU[2 * f], vw = this.wallU[2 * f + 1], dl = Math.hypot(dx1, dy1), tx = dx1 / dl, ty = dy1 / dl;
            ux = G[8 * c1 + 2]; uy = G[8 * c1 + 3]; let k = (uw - W[4 * c1 + 1]) / dl - (ux * tx + uy * ty); ux += k * tx; uy += k * ty;
            vx = G[8 * c1 + 4]; vy = G[8 * c1 + 5]; k = (vw - W[4 * c1 + 2]) / dl - (vx * tx + vy * ty); vx += k * tx; vy += k * ty;
            const Tw = this.wallT[f] > 0 ? this.wallT[f] : null;
            Tx = GT[2 * c1]; Ty = GT[2 * c1 + 1];
            if (Tw) { k = (Tw - T1) / dl - (Tx * tx + Ty * ty); Tx += k * tx; Ty += k * ty; Tf = Tw; }
            else { const gn = Tx * nx + Ty * ny; Tx -= gn * nx; Ty -= gn * ny; Tf = T1; }            // adiabatic: no normal gradient
            uf = uw; vf = vw;
          } else { ux = uy = vx = vy = Tx = Ty = 0; uf = W[4 * c1 + 1]; vf = W[4 * c1 + 2]; Tf = T1; }
          muf = sutherland(Tf);
          const kc = muf * cp / PR, rf = axi ? Math.max(Math.abs(fy[f]), 1e-12) : 1;
          const div = ux + vy + (axi ? vf / rf : 0);
          const txx = muf * (2 * ux - 2 / 3 * div), tyy = muf * (2 * vy - 2 / 3 * div), txy = muf * (uy + vx);
          f1 -= txx * nx + txy * ny; f2 -= txy * nx + tyy * ny;
          f3 -= (uf * txx + vf * txy) * nx + (uf * txy + vf * tyy) * ny + kc * (Tx * nx + Ty * ny);
        }
        dUdt[4 * c1] -= f0 * L; dUdt[4 * c1 + 1] -= f1 * L; dUdt[4 * c1 + 2] -= f2 * L; dUdt[4 * c1 + 3] -= f3 * L;
        if (c2 >= 0) { dUdt[4 * c2] += f0 * L; dUdt[4 * c2 + 1] += f1 * L; dUdt[4 * c2 + 2] += f2 * L; dUdt[4 * c2 + 3] += f3 * L; }
        if (wantDt) {
          const r = W[4 * c1], s = Math.abs(W[4 * c1 + 1] * nx + W[4 * c1 + 2] * ny) + Math.sqrt(GAMMA * W[4 * c1 + 3] / r);
          const vis = mu0 ? 2 * GAMMA / PR * sutherland(W[4 * c1 + 3] / (r * RGAS)) / r * fL[f] / Math.sqrt(area[c1]) : 0;
          // axisymmetric: a face carries the weight r_f / r_c of its cell (up to 2 next to the axis)
          lam[c1] += (s + vis) * fL[f] * (axi ? fr[f] / rc[c1] : 1);
          if (c2 >= 0) { const r2 = W[4 * c2], s2 = Math.abs(W[4 * c2 + 1] * nx + W[4 * c2 + 2] * ny) + Math.sqrt(GAMMA * W[4 * c2 + 3] / r2); const vis2 = mu0 ? 2 * GAMMA / PR * sutherland(W[4 * c2 + 3] / (r2 * RGAS)) / r2 * fL[f] / Math.sqrt(area[c2]) : 0; lam[c2] += (s2 + vis2) * fL[f] * (axi ? fr[f] / rc[c2] : 1); }
        }
      }
      // axisymmetric hoop source in the radial momentum: + p - tau_theta_theta (per unit area of the meridian plane)
      for (let c = 0; c < nc; c++) {
        let s = 0;
        if (axi) {
          s = W[4 * c + 3];
          if (mu0) { const T = W[4 * c + 3] / (W[4 * c] * RGAS), mu = sutherland(T), div = G[8 * c + 2] + G[8 * c + 5] + W[4 * c + 2] / rc[c]; s -= mu * (2 * W[4 * c + 2] / rc[c] - 2 / 3 * div); }
        }
        const vol = area[c] * rc[c];
        dUdt[4 * c] /= vol; dUdt[4 * c + 1] /= vol; dUdt[4 * c + 2] = (dUdt[4 * c + 2] + s * area[c]) / vol; dUdt[4 * c + 3] /= vol;
      }
      if (wantDt) for (let c = 0; c < nc; c++) lam[c] = area[c] / Math.max(lam[c], 1e-300);     // CFL = 1 local time step
    }
    /* one SSP-RK3 step; dt: number (global) or null (local steps, steady state) */
    rk3(dt) {
      const nc = this.nc, U = this.U, R = this.Rs, U0 = this.U0 || (this.U0 = new Float64Array(4 * nc)), U1 = this.U1 || (this.U1 = new Float64Array(4 * nc));
      U0.set(U);
      this.residual(U, R, true);
      const cfl = this.c.cfl * (this.cflRamp != null ? this.cflRamp : 1), dl = this.dtl;
      const step = (k) => (dt != null ? dt : cfl * dl[k >> 2]);
      for (let k = 0; k < 4 * nc; k++) U1[k] = U0[k] + step(k) * R[k];
      this.residual(U1, R, false);
      for (let k = 0; k < 4 * nc; k++) U1[k] = 0.75 * U0[k] + 0.25 * (U1[k] + step(k) * R[k]);
      this.residual(U1, R, false);
      for (let k = 0; k < 4 * nc; k++) U[k] = U0[k] / 3 + 2 / 3 * (U1[k] + step(k) * R[k]);
      // positivity safeguard: a cell whose update would give negative density or pressure (strong expansions at the
      // start-up) keeps its previous state for this step
      let bad = 0;
      for (let c = 0; c < nc; c++) { const r = U[4 * c], e = U[4 * c + 3] - 0.5 * (U[4 * c + 1] ** 2 + U[4 * c + 2] ** 2) / r; if (!(r > 0) || !(e > 0)) { for (let q = 0; q < 4; q++) U[4 * c + q] = U0[4 * c + q]; bad++; } }
      if (bad > 0.2 * nc) return NaN;
      // density change, for convergence
      let s = 0; for (let c = 0; c < nc; c++) { const d = (U[4 * c] - U0[4 * c]) / Math.max(step(4 * c), 1e-300); s += d * d; }
      return Math.sqrt(s / nc);
    }
    globalDt() { this.prim(this.U); this.residual(this.U, this.Rs, true); let d = Infinity; for (let c = 0; c < this.nc; c++) d = Math.min(d, this.dtl[c]); return d * this.c.cfl; }
    progress(f, extra) { if (this.onProgress) this.onProgress(Object.assign({ f, phase: this.phase, elapsed: (Date.now() - this.t0) / 1000, eta: f > 0.02 ? (Date.now() - this.t0) / 1000 * (1 - f) / f : null }, extra || {})); }
    async solve() {
      this.t0 = Date.now(); this.phase = "steady"; this.cache = null; const hist = this.liveHist = []; this.freeze = false; this._best = null; this._bestIt = 0; this._mon = null; this.info = {};
      const maxIt = this.c.maxIter, tol = this.c.tol; let r0 = null, r = 0, it = 0;
      this.log(`compressible ${this.mu0 ? "Navier-Stokes" : "Euler"}${this.axi ? " (axisymmetric)" : ""}: ${this.nc} cells, free stream M = ${this.c.M}, p = ${this.c.p} Pa, T = ${this.c.T} K`);
      for (it = 1; it <= maxIt; it++) {
        while (this.paused && !this.cancel) await new Promise((res) => setTimeout(res, 200));
        if (this.cancel) throw new Error("cancelled");
        if (this.stopKeep) break;
        // robust start (strong bow shocks from an impulsive start): first order with a CFL ramp, then second order
        const nFirst = +this.c.M > 3.5 ? 1000 : 200;                         // strong (hypersonic) bow shocks settle first-order first
        this.firstOrder = it <= nFirst; this.cflRamp = Math.min(1, 0.25 + it / 400);
        if (it === nFirst + 1) { r0 = null; this.log("  switching to second order"); }
        r = this.rk3(null);
        if (!isFinite(r)) throw new Error("the compressible solve diverged: try a smaller CFL number (Physics) or a finer mesh near sharp corners");
        if (it <= 50 || (it > nFirst && it <= nFirst + 50)) r0 = Math.max(r0 || 0, r);
        if (it % 10 === 0) { hist.push(r / r0); const lr = Math.log10(Math.max(r / r0, 1e-12)); this.progress(Math.min(0.99, Math.max(it / maxIt, -lr / -Math.log10(tol)))); }
        if (it % 100 === 0) this.log(`  iteration ${it}: residual ${(r / r0).toExponential(2)}`);
        if (it > 300 && r / r0 < tol) break;
        // the limiter can make the residual stall at a level where the solution no longer changes: freeze it once the
        // residual has dropped (or stopped dropping), and judge convergence by the wall forces and the mass balance
        if (it % 100 === 0) {
          const best = this._best == null ? Infinity : this._best;
          if (r / r0 < best * 0.7) { this._best = r / r0; this._bestIt = it; }
          // freeze the limiter once the residual is low or has stalled (shock jitter on triangles keeps it from settling);
          // undo it if the residual then grows tenfold
          if (!this.freeze && it > 500 && r / r0 < 1e-3) { this.freeze = true; this._frozeAt = r / r0; this.log(`  limiter frozen at iteration ${it}`); }
          else if (this.freeze && r / r0 > 10 * this._frozeAt) { this.freeze = false; this._bestIt = it; this.log(`  limiter released at iteration ${it}`); }
          const Fw = this.wallForceSum(), d = this.diagnostics(), mon = this._mon || (this._mon = []);
          mon.push(Fw); const scale = Math.max(Math.abs(Fw[0]), Math.abs(Fw[1]), 1e-30);
          // steady to 1e-3 over 500 iterations (engineering accuracy; shock jitter on triangles keeps the residual itself higher)
          const steady = mon.length > 6 && mon.slice(-6).every((F) => Math.hypot(F[0] - mon[mon.length - 1][0], F[1] - mon[mon.length - 1][1]) < 1e-3 * scale);
          if (it > 1500 && steady && Math.abs(d.massRel) < 5e-3) { this.log(`  wall forces steady to 0.1 % over 500 iterations and mass balance ${d.massRel.toExponential(1)}: converged`); this.info.forcesSteady = true; break; }
        }
        if (it % 20 === 0) await yieldNow();
      }
      this.info = { iterations: it, residual: r / r0, time: (Date.now() - this.t0) / 1000, ndof: 4 * this.nc, converged: r / r0 < tol || !!(this.info && this.info.forcesSteady) };
      this.log(`  ${this.info.converged ? "converged" : "stopped"} after ${it} iterations, residual ${(r / r0).toExponential(2)}, ${this.info.time.toFixed(1)} s`);
      this.checkFarField();
      this.frames = null; this.nframes = 1; this.cache = null; this.progress(1);
      return this.U;
    }
    async transient() {
      this.t0 = Date.now(); this.phase = "transient"; const tr = Object.assign({ tEnd: 1e-3, every: 1 }, this.sk.physics.transient || {});
      const tEnd = +tr.tEnd, nSave = Math.max(10, Math.min(150, Math.round(+tr.frames || 60)));
      const frames = [{ t: 0, U: this.U.slice() }]; let t = 0, k = 0, next = tEnd / nSave;
      this.log(`compressible transient to t = ${tEnd} s`);
      while (t < tEnd - 1e-15) {
        while (this.paused && !this.cancel) await new Promise((res) => setTimeout(res, 200));
        if (this.cancel) throw new Error("cancelled");
        if (this.stopKeep) break;
        let dt = this.globalDt(); if (t + dt > next) dt = next - t; if (t + dt > tEnd) dt = tEnd - t;
        this.rk3(dt); t += dt; k++;
        if (!this.U.every || !isFinite(this.U[0])) throw new Error("the compressible solve diverged");
        if (t >= next - 1e-15) { frames.push({ t, U: this.U.slice() }); next += tEnd / nSave; this.progress(t / tEnd); await yieldNow(); }
      }
      this.frames = frames; this.nframes = frames.length; this.times = frames.map((f) => f.t); this.frame = frames.length - 1; this.t = t;
      this.info = { steps: k, time: (Date.now() - this.t0) / 1000, ndof: 4 * this.nc, transient: "compressible" };
      this.cache = null; this.progress(1);
      return this.U;
    }
    async loadFrame(k) { if (!this.frames) return; k = Math.max(0, Math.min(this.frames.length - 1, k)); this.U.set(this.frames[k].U); this.frame = k; this.t = this.frames[k].t; this.cache = null; }
    blendFrame(k, a) { if (!this.frames || k + 1 >= this.frames.length) return; const A = this.frames[k].U, B = this.frames[k + 1].U; for (let i = 0; i < this.U.length; i++) this.U[i] = A[i] + a * (B[i] - A[i]); this.t = this.frames[k].t + a * (this.frames[k + 1].t - this.frames[k].t); this.cache = null; }
    /* nodal (P2 node) values for drawing and probing: area-weighted averages of the cells around each vertex */
    cellField(name) {
      const nc = this.nc, U = this.U, out = new Float64Array(nc);
      if (name === "schlieren") {
        this.prim(U); const G = new Float64Array(2 * nc);
        for (let f = 0; f < this.nf; f++) { const c1 = this.fc1[f], c2 = this.fc2[f], rf = c2 >= 0 ? 0.5 * (this.W[4 * c1] + this.W[4 * c2]) : this.W[4 * c1], L = this.fL[f]; G[2 * c1] += rf * this.fnx[f] * L; G[2 * c1 + 1] += rf * this.fny[f] * L; if (c2 >= 0) { G[2 * c2] -= rf * this.fnx[f] * L; G[2 * c2 + 1] -= rf * this.fny[f] * L; } }
        let mx = 0; for (let c = 0; c < nc; c++) { out[c] = Math.hypot(G[2 * c], G[2 * c + 1]) / this.area[c]; mx = Math.max(mx, out[c]); }
        for (let c = 0; c < nc; c++) out[c] = Math.exp(-12 * out[c] / Math.max(mx, 1e-30));               // numerical schlieren: dark = strong density gradient
        return out;
      }
      for (let c = 0; c < nc; c++) {
        const r = U[4 * c], u = U[4 * c + 1] / r, v = U[4 * c + 2] / r, p = (GAMMA - 1) * (U[4 * c + 3] - 0.5 * r * (u * u + v * v)), T = p / (r * RGAS);
        out[c] = name === "rho" ? r : name === "u" ? u : name === "v" ? v : name === "p" ? p : name === "T" ? T : name === "speed" ? Math.hypot(u, v) : name === "mach" ? Math.hypot(u, v) / Math.sqrt(GAMMA * p / r) : name === "pt" ? p * Math.pow(1 + 0.2 * (u * u + v * v) / (GAMMA * p / r), 3.5) : NaN;
      }
      return out;
    }
    field(name) {
      if (!this.cache) this.cache = {};
      if (this.cache[name]) return this.cache[name];
      const m = this.m, cfv = this.cellField(name === "vort" ? "u" : name), n2 = m.n2, out = new Float64Array(n2), wsum = new Float64Array(n2);
      if (name === "vort") {                                                  // vorticity from cell gradients
        this.prim(this.U); const G = new Float64Array(this.nc);
        for (let f = 0; f < this.nf; f++) { const c1 = this.fc1[f], c2 = this.fc2[f], L = this.fL[f]; const uf = c2 >= 0 ? 0.5 * (this.W[4 * c1 + 1] + this.W[4 * c2 + 1]) : (this.fbc[f] === 1 && this.mu0 ? 0 : this.W[4 * c1 + 1]); const vf = c2 >= 0 ? 0.5 * (this.W[4 * c1 + 2] + this.W[4 * c2 + 2]) : (this.fbc[f] === 1 && this.mu0 ? 0 : this.W[4 * c1 + 2]); const w = (vf * this.fnx[f] - uf * this.fny[f]) * L; G[c1] += w; if (c2 >= 0) G[c2] -= w; }
        for (let c = 0; c < this.nc; c++) cfv[c] = G[c] / this.area[c];
      }
      for (let c = 0; c < this.nc; c++) { const e = this.elems[c], A = this.area[c]; for (let k = 0; k < 3; k++) { const n = m.conn[6 * e + k]; out[n] += A * cfv[c]; wsum[n] += A; } }
      for (let n = 0; n < m.nv; n++) out[n] = wsum[n] > 0 ? out[n] / wsum[n] : NaN;
      // no-slip walls: velocity vanishes at wall vertices (viscous runs)
      if (this.mu0 && (name === "u" || name === "v" || name === "speed" || name === "mach" || name === "vort")) {
        const wv = this._wallVerts || (this._wallVerts = (() => { const set = new Set(); const m = this.m, X = m.X; for (let f = 0; f < this.nf; f++) if (this.fbc[f] === 1) { const e = this.elems[this.fc1[f]]; for (let k = 0; k < 3; k++) { const a = m.conn[6 * e + k], b = m.conn[6 * e + (k + 1) % 3], mx = (X[2 * a] + X[2 * b]) / 2, my = (X[2 * a + 1] + X[2 * b + 1]) / 2; if (Math.abs(mx - this.fx[f]) < 1e-12 && Math.abs(my - this.fy[f]) < 1e-12) { set.add(a); set.add(b); } } } return Array.from(set); })());
        if (name !== "vort") for (const n of wv) out[n] = name === "u" ? this.wallUAt(n, 0) : name === "v" ? this.wallUAt(n, 1) : 0;
      }
      for (let e = 0; e < m.nt; e++) if (this.cellOf[e] >= 0) for (let k = 0; k < 3; k++) { const a = m.conn[6 * e + k], b = m.conn[6 * e + (k + 1) % 3], mid = m.conn[6 * e + 3 + k]; out[mid] = 0.5 * (out[a] + out[b]); }
      return (this.cache[name] = out);
    }
    wallUAt(n, k) { void n; return 0 * k; }                                 // (moving walls are rare in gas models; show them at rest)
    evaluate(x, y, name) {
      const loc = this.locate(x, y); if (!loc) return NaN;
      const [e, xi, eta] = loc; if (this.cellOf[e] < 0) return NaN;
      const f = this.field(name), m = this.m, L = [1 - xi - eta, xi, eta];
      let s = 0; for (let k = 0; k < 3; k++) s += L[k] * f[m.conn[6 * e + k]];
      return s;
    }
    cellValue(x, y, name) { const loc = this.locate(x, y); if (!loc) return NaN; const c = this.cellOf[loc[0]]; return c < 0 ? NaN : this.cellField(name)[c]; }
    elemAt(x, y) { const l = this.locate(x, y); return l ? l[0] : -1; }
    /* force on the walls of entity eid: pressure (gauge, relative to the free stream) + viscous shear;
       per unit depth (planar) or total in N (axisymmetric, integrated round the axis) */
    force(eid) {
      this.prim(this.U); let Fx = 0, Fy = 0; const gh = new Float64Array(4);
      for (let f = 0; f < this.nf; f++) {
        if (this.fc2[f] >= 0 || this.fent[f] !== eid) continue;
        const c = this.fc1[f], nx = this.fnx[f], ny = this.fny[f], w = this.fL[f] * (this.axi ? 2 * Math.PI * Math.abs(this.fy[f]) : 1);
        this.ghost(f, this.W[4 * c], this.W[4 * c + 1], this.W[4 * c + 2], this.W[4 * c + 3], gh);
        const pw = 0.5 * (this.W[4 * c + 3] + gh[3]) - this.inf.p;
        Fx += pw * nx * w; Fy += pw * ny * w;
        if (this.mu0 && this.fbc[f] === 1) {
          const dl = Math.abs((this.fx[f] - this.cx[c]) * nx + (this.fy[f] - this.cy[c]) * ny), mu = sutherland(this.W[4 * c + 3] / (this.W[4 * c] * RGAS));
          const ut = (this.W[4 * c + 1] - this.wallU[2 * f]) * -ny + (this.W[4 * c + 2] - this.wallU[2 * f + 1]) * nx, tau = mu * ut / dl;
          Fx += tau * -ny * w; Fy += tau * nx * w;
        }
      }
      return [Fx, Fy];
    }
    /* a free-stream (inlet) boundary must lie outside the disturbance: if a shock reaches it, the far-field state is wrong there */
    checkFarField() {
      this.prim(this.U); let worst = 0;
      for (let f = 0; f < this.nf; f++) if (this.fc2[f] < 0 && this.fbc[f] === 3) { const c = this.fc1[f]; worst = Math.max(worst, Math.abs(this.W[4 * c + 3] / this.inf.p - 1)); }
      this.info.farFieldDev = worst;
      if (worst > 0.05) { const msg = `A shock or wave reaches a free-stream (inlet) boundary (pressure off by ${Math.round(worst * 100)} %): enlarge the domain, or make that edge an outlet, so the disturbance leaves through the outlet.`; this.warnings.push(msg); this.log("  warning: " + msg); }
    }
    wallForceSum() { const ids = new Set(); for (let f = 0; f < this.nf; f++) if (this.fc2[f] < 0 && (this.fbc[f] === 1 || this.fbc[f] === 2) && this.fent[f] >= 0) ids.add(this.fent[f]); let X = 0, Y = 0; for (const id of ids) { const F = this.force(id); X += F[0]; Y += F[1]; } return [X, Y]; }
    heatIn() { return 0; }
    diagnostics() {
      this.prim(this.U); let mIn = 0, mOut = 0; const gh = new Float64Array(4);
      for (let f = 0; f < this.nf; f++) {
        if (this.fc2[f] >= 0) continue; const code = this.fbc[f]; if (code !== 3 && code !== 4) continue;
        const c = this.fc1[f]; this.ghost(f, this.W[4 * c], this.W[4 * c + 1], this.W[4 * c + 2], this.W[4 * c + 3], gh);
        const r = 0.5 * (this.W[4 * c] + gh[0]), un = 0.5 * ((this.W[4 * c + 1] + gh[1]) * this.fnx[f] + (this.W[4 * c + 2] + gh[2]) * this.fny[f]), q = r * un * this.fL[f] * this.fr[f];
        if (q < 0) mIn -= q; else mOut += q;
      }
      let Mmax = 0; const M = this.cellField("mach"); for (let c = 0; c < this.nc; c++) Mmax = Math.max(Mmax, M[c]);
      return { compressible: true, massIn: mIn, massOut: mOut, massRel: (mOut - mIn) / Math.max(mIn, 1e-30), Mmax, iterations: this.info.iterations, residual: this.info.residual, netOutflow: 0, inflow: mIn, energyRel: null, heatPer: {} };
    }
  }
  if (FS.Solver) { CompSolver.prototype.locator = FS.Solver.prototype.locator; CompSolver.prototype.locate = FS.Solver.prototype.locate; }
  /* the free-stream Mach cone: from the leading point of the body (the most upstream point of any wall or slip edge
     that turns the flow), two lines at the Mach angle mu = asin(1/M) either side of the free-stream direction; each line
     runs through the gas until it leaves the domain or meets a body. Returns null when the free stream is not supersonic. */
  CompSolver.prototype.machCone = function () {
    const M = +this.c.M; if (!(M > 1)) return null;
    const I = this.inf, V = Math.hypot(I.u, I.v) || 1, dx = I.u / V, dy = I.v / V, mu = Math.asin(1 / M);
    let tip = null, best = Infinity;
    for (let f = 0; f < this.nf; f++) {
      if (this.fc2[f] >= 0 || (this.fbc[f] !== 1 && this.fbc[f] !== 2)) continue;
      const e = this.elems[this.fc1[f]], m = this.m; void e;
      const tx = -this.fny[f], ty = this.fnx[f];
      if (Math.abs(tx * dy - ty * dx) < 1e-6) continue;                    // edge along the stream (axis, flat walls): turns nothing
      const L = this.fL[f] / 2;
      for (const sgn of [-1, 1]) { const x = this.fx[f] + sgn * L * tx, y = this.fy[f] + sgn * L * ty, pr = x * dx + y * dy; if (pr < best - 1e-12) { best = pr; tip = [x, y]; } }
      void m;
    }
    if (!tip && this.mu0) for (let f = 0; f < this.nf; f++) {         // no edge turns the flow: the leading edge of a no-slip wall (flat plate)
      if (this.fc2[f] >= 0 || this.fbc[f] !== 1) continue;
      const tx = -this.fny[f], ty = this.fnx[f], L = this.fL[f] / 2;
      for (const sgn of [-1, 1]) { const x = this.fx[f] + sgn * L * tx, y = this.fy[f] + sgn * L * ty, pr = x * dx + y * dy; if (pr < best - 1e-12) { best = pr; tip = [x, y]; } }
    }
    if (!tip) return null;
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; for (let c = 0; c < this.nc; c++) { x0 = Math.min(x0, this.cx[c]); x1 = Math.max(x1, this.cx[c]); y0 = Math.min(y0, this.cy[c]); y1 = Math.max(y1, this.cy[c]); }
    const span = Math.hypot(x1 - x0, y1 - y0), step = span / 400, lines = [];
    const inGas = (x, y) => { const l = this.locate(x, y); return l && this.cellOf[l[0]] >= 0; };
    for (const sg of [1, -1]) {
      const a = Math.atan2(dy, dx) + sg * mu, ux = Math.cos(a), uy = Math.sin(a);
      if (this.axi && uy < 0) continue;                                    // axisymmetric: only the half above the axis
      // march out to the edge of the model; keep the stretches that lie in the gas (on a thick or blunt body the line starts
      // inside the body: the real shock is stronger and lies outside the Mach cone, approaching it far away)
      let run = null;
      for (let k = 1; k <= 1200; k++) {
        const x = tip[0] + k * step * ux, y = tip[1] + k * step * uy;
        if (x < x0 - step || x > x1 + step || y < y0 - step || y > y1 + step) break;
        if (inGas(x, y)) { if (!run) run = [[x, y], [x, y]]; else run[1] = [x, y]; }
        else if (run) { if (Math.hypot(run[1][0] - run[0][0], run[1][1] - run[0][1]) > 4 * step) lines.push(run); run = null; }
      }
      if (run && Math.hypot(run[1][0] - run[0][0], run[1][1] - run[0][1]) > 4 * step) lines.push(run);
    }
    return lines.length ? { tip, lines, mu, M } : null;
  };
  /* draw it: dashed white-over-dark lines and a label with the angle */
  FS.drawMachCone = function (g, v, s, px) {
    if (!s || !s.compressible || !s.machCone) return;
    const mc = s._mc !== undefined ? s._mc : (s._mc = s.machCone()); if (!mc) return;
    px = px || 1; g.save(); g.lineCap = "round";
    for (const [a, b] of mc.lines) {
      for (const [col, w] of [["rgba(0,0,0,.55)", 4], ["rgba(255,255,255,.95)", 2]]) { g.strokeStyle = col; g.lineWidth = w * px; g.setLineDash([9 * px, 7 * px]); g.beginPath(); g.moveTo(v.sx(a[0]), v.sy(a[1])); g.lineTo(v.sx(b[0]), v.sy(b[1])); g.stroke(); }
    }
    g.setLineDash([]);
    const b = mc.lines[0][1], a = mc.lines[0][0], t = 0.62, lx = v.sx(a[0] + t * (b[0] - a[0])), ly = v.sy(a[1] + t * (b[1] - a[1]));
    const txt = `Mach cone  μ = ${(mc.mu * 180 / Math.PI).toFixed(1)}°  (M∞ = ${mc.M})`;
    g.font = `600 ${Math.round(13 * px)}px system-ui, sans-serif`; const w = g.measureText(txt).width, hgt = 20 * px;
    const ang = Math.atan2(v.sy(b[1]) - v.sy(a[1]), v.sx(b[0]) - v.sx(a[0]));
    g.translate(lx, ly); g.rotate(ang); g.fillStyle = "rgba(10,16,24,.72)"; g.beginPath(); g.roundRect ? g.roundRect(-w / 2 - 7 * px, -hgt - 6 * px, w + 14 * px, hgt, 6 * px) : g.rect(-w / 2 - 7 * px, -hgt - 6 * px, w + 14 * px, hgt); g.fill();
    g.fillStyle = "#fff"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(txt, 0, -hgt / 2 - 6 * px);
    g.restore();
  };
  FS.CompSolver = CompSolver;
  FS.COMP_READY = true;                     // the Physics sheet shows the compressible option

  /* exact Riemann solution (Toro, ch. 4) for validation: returns (rho, u, p) at x/t = s */
  FS.exactRiemann = function (WL, WR, s) {
    const g = GAMMA, [rL, uL, pL] = WL, [rR, uR, pR] = WR, aL = Math.sqrt(g * pL / rL), aR = Math.sqrt(g * pR / rR);
    const fK = (p, r, pk, a) => { if (p > pk) { const A = 2 / ((g + 1) * r), B = (g - 1) / (g + 1) * pk; return [(p - pk) * Math.sqrt(A / (p + B)), Math.sqrt(A / (B + p)) * (1 - (p - pk) / (2 * (B + p)))]; } const pr = p / pk; return [2 * a / (g - 1) * (Math.pow(pr, (g - 1) / (2 * g)) - 1), 1 / (r * a) * Math.pow(pr, -(g + 1) / (2 * g))]; };
    let p = Math.max(1e-6, 0.5 * (pL + pR));
    for (let i = 0; i < 100; i++) { const [f1, d1] = fK(p, rL, pL, aL), [f2, d2] = fK(p, rR, pR, aR), dp = (f1 + f2 + uR - uL) / (d1 + d2); p = Math.max(1e-8, p - dp); if (Math.abs(dp) < 1e-12 * p) break; }
    const u = 0.5 * (uL + uR) + 0.5 * (fK(p, rR, pR, aR)[0] - fK(p, rL, pL, aL)[0]);
    if (s <= u) {
      if (p > pL) { const SL = uL - aL * Math.sqrt((g + 1) / (2 * g) * p / pL + (g - 1) / (2 * g)); if (s <= SL) return [rL, uL, pL]; return [rL * ((p / pL + (g - 1) / (g + 1)) / ((g - 1) / (g + 1) * p / pL + 1)), u, p]; }
      const SHL = uL - aL, aS = aL * Math.pow(p / pL, (g - 1) / (2 * g)), STL = u - aS;
      if (s <= SHL) return [rL, uL, pL];
      if (s >= STL) return [rL * Math.pow(p / pL, 1 / g), u, p];
      const uu = 2 / (g + 1) * (aL + (g - 1) / 2 * uL + s), aa = 2 / (g + 1) * (aL + (g - 1) / 2 * (uL - s)); return [rL * Math.pow(aa / aL, 2 / (g - 1)), uu, pL * Math.pow(aa / aL, 2 * g / (g - 1))];
    }
    if (p > pR) { const SR = uR + aR * Math.sqrt((g + 1) / (2 * g) * p / pR + (g - 1) / (2 * g)); if (s >= SR) return [rR, uR, pR]; return [rR * ((p / pR + (g - 1) / (g + 1)) / ((g - 1) / (g + 1) * p / pR + 1)), u, p]; }
    const SHR = uR + aR, aS = aR * Math.pow(p / pR, (g - 1) / (2 * g)), STR = u + aS;
    if (s >= SHR) return [rR, uR, pR];
    if (s <= STR) return [rR * Math.pow(p / pR, 1 / g), u, p];
    const uu = 2 / (g + 1) * (-aR + (g - 1) / 2 * uR + s), aa = 2 / (g + 1) * (aR - (g - 1) / 2 * (uR - s)); return [rR * Math.pow(aa / aR, 2 / (g - 1)), uu, pR * Math.pow(aa / aR, 2 * g / (g - 1))];
  };
  /* oblique shock: wave angle beta for deflection theta at Mach M (weak solution) and the pressure ratio */
  FS.obliqueShock = function (M, theta) {
    const g = GAMMA, f = (b) => Math.atan(2 / Math.tan(b) * (M * M * Math.sin(b) ** 2 - 1) / (M * M * (g + Math.cos(2 * b)) + 2)) - theta;
    let lo = Math.asin(1 / M) + 1e-9, hi = lo; let best = null, fb = Infinity;
    for (let b = lo; b < Math.PI / 2; b += 1e-4) { const v = f(b); if (v > 0) { hi = b; break; } if (Math.abs(v) < fb) { fb = Math.abs(v); best = b; } }
    for (let i = 0; i < 200; i++) { const mid = 0.5 * (lo + hi); if (f(mid) > 0) hi = mid; else lo = mid; }
    const b = 0.5 * (lo + hi), Mn = M * Math.sin(b); void best;
    return { beta: b, p2p1: 1 + 2 * g / (g + 1) * (Mn * Mn - 1), M2: Math.sqrt((1 + (g - 1) / 2 * Mn * Mn) / (g * Mn * Mn - (g - 1) / 2)) / Math.sin(b - theta) };
  };
  /* Taylor-Maccoll conical flow: supersonic flow past a sharp cone (half angle "cone" in rad) at Mach M;
     returns the shock angle beta and the surface pressure ratio ps = p_cone / p_inf */
  FS.taylorMaccoll = function (M, cone) {
  const g = 1.4, solve = (beta) => {
    const Mn1 = M * Math.sin(beta), Mn2 = Math.sqrt((1 + 0.2 * Mn1 * Mn1) / (g * Mn1 * Mn1 - 0.2)), delta = Math.atan(2 / Math.tan(beta) * (M * M * Math.sin(beta) ** 2 - 1) / (M * M * (g + Math.cos(2 * beta)) + 2));
    const M2 = Mn2 / Math.sin(beta - delta), V = 1 / Math.sqrt(2 / ((g - 1) * M2 * M2) + 1);         // V / V_max
    let th = beta, vr = V * Math.cos(beta - delta), vt = -V * Math.sin(beta - delta); const h = -1e-5;
    const f = (th, vr, vt) => { const a = (g - 1) / 2 * (1 - vr * vr - vt * vt); return [vt, (vt * vt * vr - a * (2 * vr + vt / Math.tan(th))) / (a - vt * vt)]; };
    while (vt < 0 && th > 0.01) { const k1 = f(th, vr, vt), k2 = f(th + h / 2, vr + h / 2 * k1[0], vt + h / 2 * k1[1]), k3 = f(th + h / 2, vr + h / 2 * k2[0], vt + h / 2 * k2[1]), k4 = f(th + h, vr + h * k3[0], vt + h * k3[1]);
      vr += h / 6 * (k1[0] + 2 * k2[0] + 2 * k3[0] + k4[0]); vt += h / 6 * (k1[1] + 2 * k2[1] + 2 * k3[1] + k4[1]); th += h; }
    const p1p01 = Math.pow(1 + 0.2 * M * M, -3.5), p02p01 = Math.pow((g + 1) * Mn1 * Mn1 / ((g - 1) * Mn1 * Mn1 + 2), 3.5) * Math.pow((g + 1) / (2 * g * Mn1 * Mn1 - (g - 1)), 2.5);
    const ps = p02p01 * Math.pow(1 - vr * vr, 3.5) / p1p01;                  // surface p / free-stream p (isentropic behind the shock)
    return [th, ps];
  };
  let lo = Math.asin(1 / M) + 1e-4, hi = Math.PI / 2 - 0.01;
  for (let i = 0; i < 60; i++) { const mid = 0.5 * (lo + hi), [th] = solve(mid); if (th > cone) hi = mid; else lo = mid; }
  const [th, ps] = solve(0.5 * (lo + hi)); return { beta: 0.5 * (lo + hi), ps, th };
};
  /* Prandtl-Meyer function and its inverse */
  FS.prandtlMeyer = (M) => { const g = GAMMA, k = Math.sqrt((g + 1) / (g - 1)); return k * Math.atan(Math.sqrt((M * M - 1) / k / k)) - Math.atan(Math.sqrt(M * M - 1)); };
  FS.machFromPM = (nu) => { let lo = 1, hi = 50; for (let i = 0; i < 200; i++) { const m = 0.5 * (lo + hi); if (FS.prandtlMeyer(m) < nu) lo = m; else hi = m; } return 0.5 * (lo + hi); };
})(FS);
