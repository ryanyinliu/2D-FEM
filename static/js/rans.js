/* Copyright (c) 2026 Ryan Liu. All rights reserved. Multiphysics Studio Student - proprietary; see LICENSE.md.
   Copying, redistributing or reselling this file or the app is prohibited without written permission. */
/* rans.js - Spalart-Allmaras one-equation turbulence model (RANS) on the finite-element flow solver.
   The working variable nu~ (P1, on the mesh vertices) obeys (Spalart & Allmaras 1992, with the 2012 limiter on
   the modified vorticity and the "negative" branch for robustness, Allmaras, Johnson & Spalart, ICCFD7):
     u.grad nu~ = cb1 S~ nu~ - cw1 fw (nu~/d)^2 + (1/sigma) [ div((nu + nu~) grad nu~) + cb2 |grad nu~|^2 ]
   eddy viscosity nu_t = nu~ fv1, fv1 = chi^3 / (chi^3 + cv1^3), chi = nu~/nu; d = distance to the nearest wall.
   Walls: nu~ = 0. Free stream: nu~ = 3 nu (fully turbulent, as in NASA's Turbulence Modeling Resource cases).
   Discretisation: Galerkin + SUPG (streamline length from the element's shape-function gradients, so the
   stretched boundary-layer cells get the right upwinding), lumped pseudo-time term with a local time step and
   a growing CFL number, Newton with production frozen (destruction and diffusion implicit).
   Coupling to the flow: the momentum equations see mu + rho nu_t, per element (mean of its vertices). The flow
   and nu~ are solved in turn (segregated) until lift, drag and both residuals settle. */
var FS = (typeof FS !== "undefined") ? FS : {};
(function (FS) {
  "use strict";
  const cb1 = 0.1355, sig = 2 / 3, cb2 = 0.622, kap = 0.41, cw2 = 0.3, cw3 = 2, cv1 = 7.1, cw1 = cb1 / (kap * kap) + (1 + cb2) / sig;
  const c2 = 0.7, c3 = 0.9, ct3 = 1.2, cn1 = 16;
  FS.SA_CONST = { cb1, sig, cb2, kap, cw1, cw2, cw3, cv1 };
  // 7-point quadrature (degree 5) on the reference triangle: barycentric points and weights
  const s15 = Math.sqrt(15), a1 = (6 - s15) / 21, b1 = (9 + 2 * s15) / 21, a2 = (6 + s15) / 21, b2 = (9 - 2 * s15) / 21;
  const QP = [[1 / 3, 1 / 3], [a1, a1], [b1, a1], [a1, b1], [a2, a2], [b2, a2], [a2, b2]], NQ = 7;
  const L1 = QP.map(([x, y]) => [1 - x - y, x, y]);

  /* distance from every P2 node to the nearest wall edge (straight edges between boundary vertices) */
  FS.wallDistance = function (m, wallTags, extra) {
    const W = new Set(wallTags || []), segs = extra ? Array.from(extra) : [];
    for (let b = 0; b < m.nb; b++) if (W.has(m.bTag[b])) segs.push(m.bNodes[3 * b], m.bNodes[3 * b + 2]);
    const X = m.X, ns = segs.length / 2;
    const segD = (k, x, y) => {
      const a = segs[2 * k], b = segs[2 * k + 1], ax = X[2 * a], ay = X[2 * a + 1], dx = X[2 * b] - ax, dy = X[2 * b + 1] - ay, L2 = dx * dx + dy * dy;
      let t = L2 > 0 ? ((x - ax) * dx + (y - ay) * dy) / L2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
      return Math.hypot(ax + t * dx - x, ay + t * dy - y);
    };
    // walls have a few hundred edges: a direct search over all of them is fast enough (n2 x ns)
    const d = new Float64Array(m.n2);
    if (!ns) { d.fill(1e30); return d; }
    for (let n = 0; n < m.n2; n++) { const x = X[2 * n], y = X[2 * n + 1]; let best = Infinity; for (let k = 0; k < ns; k++) { const v = segD(k, x, y); if (v < best) best = v; } d[n] = best; }
    return d;
  };

  class SAModel {
    /* s: the flow solver (after setup); walls: entity ids of no-slip walls; far: entity ids where nu~ = nuInf */
    constructor(s, walls, far, o) {
      o = o || {};
      const m = s.m, E = s.E; this.s = s; this.m = m; const nv = m.nv;
      this.mu0 = Float64Array.from(E.mu);
      let nu = 0, k = 0; for (let e = 0; e < m.nt; e++) if (E.fluid[e]) { nu += E.mu[e] / E.rho[e]; k++; } this.nu = nu / Math.max(k, 1);
      this.nuInf = (o.chiInf || 3) * this.nu;
      const d2 = FS.wallDistance(m, walls, o.segs); this.d = d2.subarray(0, nv).slice();
      // Dirichlet vertices
      const W = new Set(walls), F = new Set(far), fix = new Map();
      for (let b = 0; b < m.nb; b++) {
        const t = m.bTag[b], val = W.has(t) ? 0 : F.has(t) ? this.nuInf : null; if (val == null) continue;
        for (const n of [m.bNodes[3 * b], m.bNodes[3 * b + 2]]) if (!fix.has(n) || val === 0) fix.set(n, val);
      }
      if (o.segs) for (const n of o.segs) fix.set(n, 0);                       // general walls (vertex pairs)
      if (o.inNodes) for (const n of o.inNodes) if (!fix.has(n)) fix.set(n, this.nuInf);
      { const inF = new Uint8Array(nv); for (let e = 0; e < m.nt; e++) if (E.fluid[e]) for (let a = 0; a < 3; a++) inF[m.conn[6 * e + a]] = 1;
        for (let i = 0; i < nv; i++) if (!inF[i]) fix.set(i, 0); }              // vertices of solids only: no equation
      this.k0 = Float64Array.from(E.k); this.prT = o.prT || 0.85; this.wallFn = !!o.wallFn;
      this.fix = fix; this.isFix = new Uint8Array(nv); for (const [n] of fix) this.isFix[n] = 1;
      this.nt = new Float64Array(nv).fill(this.nuInf); for (const [n, v] of fix) this.nt[n] = v;
      // P1 geometry per element: gradients (constant), area; vertex lumped areas
      const nt = m.nt, X = m.X, c = m.conn; this.gx = new Float64Array(3 * nt); this.gy = new Float64Array(3 * nt); this.ar = new Float64Array(nt); this.lump = new Float64Array(nv);
      for (let e = 0; e < nt; e++) {
        const i = c[6 * e], j = c[6 * e + 1], l = c[6 * e + 2];
        const xi = X[2 * i], yi = X[2 * i + 1], xj = X[2 * j], yj = X[2 * j + 1], xl = X[2 * l], yl = X[2 * l + 1];
        const A2 = (xj - xi) * (yl - yi) - (xl - xi) * (yj - yi), A = Math.abs(A2) / 2;
        this.gx[3 * e] = (yj - yl) / A2; this.gx[3 * e + 1] = (yl - yi) / A2; this.gx[3 * e + 2] = (yi - yj) / A2;
        this.gy[3 * e] = (xl - xj) / A2; this.gy[3 * e + 1] = (xi - xl) / A2; this.gy[3 * e + 2] = (xj - xi) / A2;
        this.ar[e] = A; this.lump[i] += A / 3; this.lump[j] += A / 3; this.lump[l] += A / 3;
      }
      this.pattern();
      this.cfl = o.cfl0 || 5; this.hist = [];
      this.floorNu = o.floorNu == null ? 5 : o.floorNu; this.dFloor = o.dFloor || 0.1;
    }
    pattern() {
      const m = this.m, nv = m.nv, c = m.conn, adj = Array.from({ length: nv }, () => new Set());
      for (let e = 0; e < m.nt; e++) for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) adj[c[6 * e + a]].add(c[6 * e + b]);
      const p = new Int32Array(nv + 1); for (let i = 0; i < nv; i++) p[i + 1] = p[i] + adj[i].size;
      const I = new Int32Array(p[nv]); for (let j = 0; j < nv; j++) { const s = Array.from(adj[j]).sort((x, y) => x - y); I.set(s, p[j]); }
      this.A = { n: nv, p, i: I, x: new Float64Array(p[nv]) };
      const find = (r, cc) => { let lo = p[cc], hi = p[cc + 1] - 1; while (lo <= hi) { const mid = (lo + hi) >> 1; if (I[mid] < r) lo = mid + 1; else if (I[mid] > r) hi = mid - 1; else return mid; } return -1; };
      this.pos = new Int32Array(9 * m.nt);
      for (let e = 0; e < m.nt; e++) for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) this.pos[9 * e + 3 * a + b] = find(c[6 * e + a], c[6 * e + b]);
      this.diag = new Int32Array(nv); for (let i = 0; i < nv; i++) this.diag[i] = find(i, i);
      this.q = Int32Array.from(FS.nestedDissection(m.X, adj.map((s, i) => Int32Array.from([...s].filter((v) => v !== i))), 8));
    }
    /* residual (and Jacobian into this.A) for nu~ = T given the flow U; dtInv per vertex adds the pseudo-time term */
    assemble(U, T, jac, T0, dtInv) {
      const s = this.s, m = this.m, c = m.conn, nv = m.nv, R = new Float64Array(nv), Ax = this.A.x, nu = this.nu, d = this.d;
      if (jac) Ax.fill(0);
      const ue = new Float64Array(6), ve = new Float64Array(6), ke = new Float64Array(9), re = new Float64Array(3);
      for (let e = 0; e < m.nt; e++) {
        if (!s.E.fluid[e]) continue;
        for (let i = 0; i < 6; i++) { const n = c[6 * e + i]; ue[i] = U[s.ou + n]; ve[i] = U[s.ov + n]; }
        const v0 = c[6 * e], v1 = c[6 * e + 1], v2 = c[6 * e + 2], Te = [T[v0], T[v1], T[v2]], de = [d[v0], d[v1], d[v2]];
        const gx = [this.gx[3 * e], this.gx[3 * e + 1], this.gx[3 * e + 2]], gy = [this.gy[3 * e], this.gy[3 * e + 1], this.gy[3 * e + 2]];
        const Tx = gx[0] * Te[0] + gx[1] * Te[1] + gx[2] * Te[2], Ty = gy[0] * Te[0] + gy[1] * Te[1] + gy[2] * Te[2], G2 = Tx * Tx + Ty * Ty;
        re.fill(0); if (jac) ke.fill(0);
        // SUPG parameter from the element-mean velocity: streamline length h = 2|u| / sum |u.grad N|
        const ub = (ue[3] + ue[4] + ue[5]) / 3, vb = (ve[3] + ve[4] + ve[5]) / 3, um = Math.hypot(ub, vb);
        let tau = 0;
        if (um > 0) {
          const sg = Math.abs(ub * gx[0] + vb * gy[0]) + Math.abs(ub * gx[1] + vb * gy[1]) + Math.abs(ub * gx[2] + vb * gy[2]);
          const h = 2 * um / Math.max(sg, 1e-300), Tm = Math.max((Te[0] + Te[1] + Te[2]) / 3, 0), Pe = um * h * sig / (2 * (nu + Tm));
          tau = h / (2 * um) * (Pe < 0.1 ? Pe / 3 - Pe ** 3 / 45 : 1 / Math.tanh(Pe) - 1 / Pe);
        }
        for (let q = 0; q < NQ; q++) {
          const w = m.wdet[e * NQ + q], N = L1[q];
          let uq = 0, vq = 0, uy = 0, vx = 0;
          for (let j = 0; j < 6; j++) { const jj = (e * 6 + j) * NQ + q, Nj = FS.N2Q[q][j]; uq += Nj * ue[j]; vq += Nj * ve[j]; uy += m.dNy[jj] * ue[j]; vx += m.dNx[jj] * ve[j]; }
          const Om = Math.abs(vx - uy), nt = N[0] * Te[0] + N[1] * Te[1] + N[2] * Te[2], dq = Math.max(N[0] * de[0] + N[1] * de[1] + N[2] * de[2], 1e-12);
          let P, D, dD, dP, kd, dkd;      // production, destruction, their derivatives; diffusivity and its derivative
          if (nt >= 0) {
            const chi = nt / nu, c3v = chi * chi * chi, fv1 = c3v / (c3v + cv1 * cv1 * cv1), fv2 = 1 - chi / (1 + chi * fv1);
            const Sb = nt * fv2 / (kap * kap * dq * dq);
            const St = Sb >= -c2 * Om ? Om + Sb : Om + Om * (c2 * c2 * Om + c3 * Sb) / ((c3 - 2 * c2) * Om - Sb);
            const rr = St > 0 ? Math.min(nt / (St * kap * kap * dq * dq), 10) : 10, g = rr + cw2 * (Math.pow(rr, 6) - rr);
            const fw = g * Math.pow((1 + Math.pow(cw3, 6)) / (Math.pow(g, 6) + Math.pow(cw3, 6)), 1 / 6);
            P = cb1 * St * nt; dP = cb1 * St; D = cw1 * fw * (nt / dq) * (nt / dq); dD = 2 * cw1 * fw * nt / (dq * dq); kd = (nu + nt) / sig; dkd = 1 / sig;
          } else {                        // negative branch: keeps nu~ < 0 (an undershoot) decaying, never growing
            const chi = nt / nu, c3v = chi * chi * chi, fn = (cn1 + c3v) / (cn1 - c3v);
            P = cb1 * (1 - ct3) * Om * nt; dP = cb1 * (1 - ct3) * Om; D = -cw1 * (nt / dq) * (nt / dq); dD = -2 * cw1 * nt / (dq * dq); kd = (nu + nt * fn) / sig; dkd = 1 / sig;
          }
          for (let i = 0; i < 3; i++) {
            const conv = uq * Tx + vq * Ty, sup = tau * (uq * gx[i] + vq * gy[i]);
            re[i] += w * (N[i] * conv + kd * (gx[i] * Tx + gy[i] * Ty) - cb2 / sig * N[i] * G2 - N[i] * P + N[i] * D + sup * conv);
            if (jac) for (let j = 0; j < 3; j++) {
              const cj = uq * gx[j] + vq * gy[j];
              ke[3 * i + j] += w * (N[i] * cj + kd * (gx[i] * gx[j] + gy[i] * gy[j]) + dkd * N[j] * (gx[i] * Tx + gy[i] * Ty) - 2 * cb2 / sig * N[i] * (Tx * gx[j] + Ty * gy[j]) + N[i] * N[j] * (dD - dP) + sup * cj);
            }
          }
        }
        const pos = this.pos;
        for (let a = 0; a < 3; a++) { R[c[6 * e + a]] += re[a]; if (jac) for (let b = 0; b < 3; b++) Ax[pos[9 * e + 3 * a + b]] += ke[3 * a + b]; }
      }
      if (dtInv) for (let i = 0; i < nv; i++) { const a = this.lump[i] * dtInv[i]; R[i] += a * (T[i] - T0[i]); if (jac) Ax[this.diag[i]] += a; }
      return R;
    }
    /* local pseudo time step: |u|/h + diffusion/h^2 per vertex, scaled by 1/CFL */
    dtInv(U) {
      const s = this.s, m = this.m, c = m.conn, nv = m.nv, out = new Float64Array(nv), wsum = new Float64Array(nv);
      for (let e = 0; e < m.nt; e++) {
        const h = Math.sqrt(2 * this.ar[e]); let um = 0;
        for (let k = 3; k < 6; k++) { const n = c[6 * e + k]; um = Math.max(um, Math.hypot(U[s.ou + n], U[s.ov + n])); }
        // the smallest height of a stretched cell sets the diffusive limit
        let hm = Infinity; for (let a = 0; a < 3; a++) hm = Math.min(hm, 1 / Math.max(Math.hypot(this.gx[3 * e + a], this.gy[3 * e + a]), 1e-300));
        let Tm = 0; for (let a = 0; a < 3; a++) Tm = Math.max(Tm, this.nt[c[6 * e + a]]);
        const v = um / h + (this.nu + Tm) / (sig * hm * hm);
        for (let a = 0; a < 3; a++) { const n = c[6 * e + a]; out[n] += v * this.ar[e]; wsum[n] += this.ar[e]; }
      }
      for (let i = 0; i < nv; i++) out[i] = out[i] / Math.max(wsum[i], 1e-300) / this.cfl;
      return out;
    }
    norm(R) { let t = 0; for (let i = 0; i < R.length; i++) if (!this.isFix[i]) t += R[i] * R[i]; return Math.sqrt(t); }
    /* a few pseudo-time Newton steps for nu~ with the flow U frozen; returns the steady residual norm */
    step(U, nsteps) {
      const nv = this.m.nv, A = this.A;
      let rs = 0;
      this.cfl = Math.min(this.cfl, 1e3);    // the flow has changed since the last call: start each call with moderate steps
      for (let k = 0; k < (nsteps || 1); k++) {
        const T0 = this.nt.slice(), dti = this.dtInv(U);
        const R = this.assemble(U, this.nt, true, T0, dti);
        for (const [n] of this.fix) R[n] = 0;
        // Dirichlet rows
        const Ap = A.p, Ai = A.i, Ax = A.x;
        for (let cc = 0; cc < nv; cc++) for (let p = Ap[cc]; p < Ap[cc + 1]; p++) if (this.isFix[Ai[p]]) Ax[p] = 0;
        for (const [n] of this.fix) Ax[this.diag[n]] = 1;
        // row scaling
        const rsc = new Float64Array(nv); for (let cc = 0; cc < nv; cc++) for (let p = Ap[cc]; p < Ap[cc + 1]; p++) rsc[Ai[p]] = Math.max(rsc[Ai[p]], Math.abs(Ax[p]));
        for (let i = 0; i < nv; i++) rsc[i] = rsc[i] > 0 ? 1 / rsc[i] : 1;
        for (let p = 0; p < Ax.length; p++) Ax[p] *= rsc[Ai[p]];
        const b = new Float64Array(nv); for (let i = 0; i < nv; i++) b[i] = -R[i] * rsc[i];
        const F = FS.luFactor(A, this.q, 0.01), dT = FS.luSolveRefined(A, F, b);
        // limit the update node by node: nu~ may at most double per step, and stops just below zero (Galerkin undershoots at the sharp wake edge on the coarse outer mesh; only the positive part reaches the momentum equations)
        let clip = 0;
        for (let i = 0; i < nv; i++) { const t = this.nt[i], cap = Math.max(t, this.nu); let dd = dT[i]; if (dd > cap) { dd = cap; clip++; } if (t + dd < -0.1 * this.nu) { dd = -0.1 * this.nu - t; if (t > 0) clip++; } this.nt[i] = t + dd; }
        const Rs = this.assemble(U, this.nt, false); for (const [n] of this.fix) Rs[n] = 0;
        rs = this.norm(Rs);
        if (this.r0 == null) this.r0 = Math.max(rs, 1e-300);
        // grow the CFL number while the steady residual falls
        // CFL: grows by 2 per step (the transient may raise the residual for a while: that is the turbulence
        // developing, not a failure); a jump (x3), a non-finite value or a clipped update cuts it back
        // a step the node limiter had to clip (at more than 0.2 % of the nodes) was not a Newton step: halve the CFL number
        if (this.rLast != null) this.cfl = !isFinite(rs) || rs > 3 * this.rLast ? Math.max(this.cfl * 0.2, 1) : clip > 0.002 * nv ? Math.max(this.cfl * 0.5, 1) : Math.min(this.cfl * 2, 1e8);
        this.clip = clip;
        this.rLast = rs; this.hist.push(rs);
      }
      return rs;
    }
    /* starting guess: turbulent flat-plate boundary layer along the walls (thickness 0.37 x Re_x^-0.2 from the
       stagnation point, eddy viscosity kappa u_tau y in the inner part, 0.0168 U delta* outside) and a wake
       of the trailing-edge thickness spreading downstream; free stream elsewhere. xs(x, y) -> [distance along
       the stream from the leading edge, cross-stream offset from the trailing edge]; U, L: speed, chord */
    guess(xs, U, L) {
      const m = this.m, X = m.X, nu = this.nu, kap = 0.41;
      for (let i = 0; i < m.nv; i++) {
        if (this.isFix[i]) continue;
        const [sx, sy] = xs(X[2 * i], X[2 * i + 1]), d = this.d[i];
        const xb = Math.min(Math.max(sx, 0.02 * L), L), Rx = U * xb / nu, del = 0.37 * xb * Math.pow(Rx, -0.2), Cf = 0.0592 * Math.pow(Rx, -0.2), ut = U * Math.sqrt(Cf / 2);
        const outer = 0.0168 * U * del / 8;           // Clauser: 0.0168 U delta*, delta* ~ delta / 8
        let v = 0;
        if (sx <= L) { if (d < 1.2 * del) v = Math.min(kap * ut * d, outer) * (d < del ? 1 : Math.max(0, 1 - (d - del) / (0.2 * del))); }
        else { const w = del * (1 + 0.15 * (sx - L) / L) + 1e-12; if (Math.abs(sy) < 1.5 * w) v = outer * Math.max(0, 1 - Math.abs(sy) / (1.5 * w)) * Math.pow(1 + (sx - L) / L, 0.5); }
        this.nt[i] = Math.max(this.nuInf, v);
      }
    }
    /* eddy viscosity per vertex and the effective element viscosity mu + rho nu_t seen by the momentum equations */
    nut() { const nv = this.m.nv, o = new Float64Array(nv), nu = this.nu; for (let i = 0; i < nv; i++) { const t = Math.max(this.nt[i], 0), chi = t / nu, c3v = chi ** 3; o[i] = t * c3v / (c3v + cv1 ** 3); } return o; }
    /* floor: away from the walls (beyond dFloor) the momentum equations get at least floorNu x nu of eddy
       viscosity. The far field is irrotational (viscosity does nothing there) and the far wake already carries
       tens to hundreds of nu of eddy viscosity; without a floor, Galerkin cross-wind wiggles at the thin wake's
       edges on the coarse outer mesh make Newton diverge at Re ~ 10^6 */
    applyMu(relax, bg, U) {
      const s = this.s, m = this.m, E = s.E, c = m.conn, nt = this.nut(), a = relax == null ? 1 : relax, fl = this.floorNu * this.nu, dF = this.dFloor || 0;
      for (let e = 0; e < m.nt; e++) if (E.fluid[e]) {
        let v = (nt[c[6 * e]] + nt[c[6 * e + 1]] + nt[c[6 * e + 2]]) / 3;
        if (fl > 0) { const d = (this.d[c[6 * e]] + this.d[c[6 * e + 1]] + this.d[c[6 * e + 2]]) / 3, w = Math.min(1, Math.max(0, d / dF - 1)); v = Math.max(v, w * fl); }
        if (bg) v = Math.max(v, bg);
        let target = this.mu0[e] + E.rho[e] * v;
        if (this.wallFn && this.wcell && this.wcell[e] && U) target = Math.max(target, this.wallMu(e, U));
        E.mu[e] = (1 - a) * E.mu[e] + a * target;
        if (s.heat) E.k[e] = this.k0[e] + E.rc[e] * (E.mu[e] - this.mu0[e]) / Math.max(E.rho[e], 1e-30) / this.prT;   // turbulent heat transport, Pr_t
        // a cell against a solid (conjugate wall): its heat crosses the conduction sublayer, which is much thinner
        // than the cell for Pr > 1 (water: y+ ~ 2 against ~ 20 for the cell); the conductivity that Pr_t gives
        // the wall-function viscosity would skip it. Kader's thermal law of the wall sets the cell's conductivity
        if (s.heat && this.wcellT && this.wcellT[e] && U) { const kw = this.wallK(e, U); if (kw > 0) E.k[e] = (1 - a) * E.k[e] + a * Math.max(this.k0[e], Math.min(E.k[e], kw)); }
      }
    }
    /* wall function (Spalding's law of the wall) for a cell touching a wall: from the speed u at the cell centre
       and its wall distance y, u+ solves y+ = u+ + e^(-kB) (e^(k u+) - 1 - k u+ - (k u+)^2/2 - (k u+)^3/6) with
       y+ u+ = u y / nu; the wall shear rho u_tau^2 is then carried by mu_eff = mu (u y / nu) / u+^2 (= mu in the
       viscous sublayer, so the law blends smoothly into the resolved case) */
    wallMu(e, U) {
      const s = this.s, m = this.m, c = m.conn, E = s.E;
      let u = 0, v = 0; for (let k = 3; k < 6; k++) { const n = c[6 * e + k]; u += U[s.ou + n] / 3; v += U[s.ov + n] / 3; }
      const sp = Math.hypot(u - this.wvel[2 * e], v - this.wvel[2 * e + 1]), y = this.wcell[e], nu = this.mu0[e] / E.rho[e], Ry = sp * y / nu;
      if (!(Ry > 1)) return this.mu0[e];          // Spalding's law is continuous down to the sublayer (u+ = y+, mu_eff = mu): no switch
      const kB = Math.exp(-0.41 * 5.2);
      let up = Math.min(Math.sqrt(Ry), Math.log(Math.max(Ry, 2)) / 0.41 + 5);
      for (let it = 0; it < 30; it++) {
        const ku = 0.41 * up, ex = Math.exp(ku), f = up + kB * (ex - 1 - ku - ku * ku / 2 - ku * ku * ku / 6) - Ry / up;
        const df = 1 + kB * 0.41 * (ex - 1 - ku - ku * ku / 2) + Ry / (up * up), du = f / df;
        up = Math.max(up - du, 0.5 * up); if (Math.abs(du) < 1e-10 * up) break;
      }
      return this.mu0[e] * Ry / (up * up);
    }
    /* conductivity of a wall cell from Kader (1981): T+ = Pr y+ e^-G + (2.12 ln(1 + y+) + beta) e^(-1/G),
       k_eff = rho c_p u_tau y / T+ (= k in the conduction sublayer); u_tau from Spalding's law as in wallMu */
    wallK(e, U) {
      const s = this.s, c = this.m.conn, E = s.E;
      let u = 0, v = 0; for (let k = 3; k < 6; k++) { const n = c[6 * e + k]; u += U[s.ou + n] / 3; v += U[s.ov + n] / 3; }
      const sp = Math.hypot(u - this.wvel[2 * e], v - this.wvel[2 * e + 1]), y = this.wcell[e], nu = this.mu0[e] / E.rho[e], Ry = sp * y / nu;
      if (!(Ry > 1)) return 0;
      const up = Math.sqrt(this.mu0[e] * Ry / this.wallMu(e, U)), utau = sp / up, yp = utau * y / nu, Pr = E.rc[e] * nu / this.k0[e];
      const G = 0.01 * Math.pow(Pr * yp, 4) / (1 + 5 * Pr * Pr * Pr * yp), bt = Math.pow(3.85 * Math.cbrt(Pr) - 1.3, 2) + 2.12 * Math.log(Pr);
      const Tp = Pr * yp * Math.exp(-G) + (2.12 * Math.log(1 + yp) + bt) * (G > 1e-12 ? Math.exp(-1 / G) : 0);
      return Tp > 0 ? E.rc[e] * utau * y / Tp : 0;
    }
  }
  FS.SAModel = SAModel;

  /* ---------------------------------------------------------------- RANS for any flow model
     Which runs are turbulent: physics.turb = "sa" (always), "laminar" (never) or "auto" (default): when the
     Reynolds number from the inlets / moving walls and the channel size passes FS.TURB_RE. */
  FS.TURB_RE = 2300; FS.TURB_RE_EXT = 2e4; FS.RANS_KEEP = typeof process === "undefined" || !process.env.NOKEEP;     // internal flows (channel width); bodies in a stream (body size: the wake is turbulent)
  FS.ransWalls = function (s) {
    const m = s.m, sk = s.sk, E = s.E, c = m.conn, segs = [], inl = new Set();
    const key = (a, b) => a < b ? a + "," + b : b + "," + a, seen = new Set();
    const add = (a, b) => { const k = key(a, b); if (seen.has(k)) return; seen.add(k); segs.push(a, b); };
    for (let b = 0; b < m.nb; b++) {
      if (!E.fluid[m.bElem[b]]) continue;
      const e = sk.byId(m.bTag[b]), f = (e && e.bc && e.bc.flow) || "wall";
      const a0 = m.bNodes[3 * b], a1 = m.bNodes[3 * b + 2];
      if (f === "inlet" || f === "flowrate") { inl.add(a0); inl.add(a1); continue; }
      if (f === "outlet" || f === "pressure" || f === "periodic" || f === "slip") continue;
      add(a0, a1);
    }
    for (const ie of m.ifaceEdges) if (ie.iface === "wall" || ie.role === "fs") add(ie.a, ie.b);
    // fluid cells next to solid cells
    const edgeOwner = new Map();
    for (let e = 0; e < m.nt; e++) for (const [i, j] of [[0, 1], [1, 2], [2, 0]]) {
      const a = c[6 * e + i], b2 = c[6 * e + j], k = key(a, b2), o = edgeOwner.get(k);
      if (o == null) edgeOwner.set(k, e); else if (!!E.fluid[o] !== !!E.fluid[e]) add(a, b2);
    }
    return { segs, inl };
  };
  FS.turbulenceOn = function (s) {
    const t = (s.ph && s.ph.turb) || "auto";
    if (!s.flow || t === "laminar" || s.legacy) return false;
    if (t === "sa") return true;
    let fr = null; try { if (FS.preflight) { FS.preflight(s.sk); fr = FS.FLOW_RE.get(s.sk); } } catch (e) { fr = null; }
    if (fr && fr.U > 0) return fr.Re > (fr.ext ? FS.TURB_RE_EXT : FS.TURB_RE);
    return FS.reynolds(s) > FS.TURB_RE;
  };
  /* Reynolds number of a solver's model: fastest prescribed speed x channel width (2 x largest wall distance,
     capped by the model size) / kinematic viscosity of the fluid */
  FS.reynolds = function (s) {
    if (s._re != null) return s._re;
    const m = s.m, E = s.E; let U = 0;
    const g = s.gFull || null;
    if (g) for (let n = 0; n < m.n2; n++) if (s.isDir[s.ou + n]) U = Math.max(U, Math.hypot(g[s.ou + n], g[s.ov + n]));
    let nu = 0, k = 0, rho = 0; for (let e = 0; e < m.nt; e++) if (E.fluid[e]) { nu += E.mu[e] / E.rho[e]; rho += E.rho[e]; k++; } nu /= Math.max(k, 1); rho /= Math.max(k, 1);
    if (s.ph && +s.ph.Uref > 0) U = +s.ph.Uref;                     // a speed scale given with the model
    else if (!U && s.pbc && s.pbc.length) { let dp = 0; for (const [, p] of s.pbc) dp = Math.max(dp, Math.abs(p)); U = Math.sqrt(2 * dp / rho); }   // pressure-driven: Bernoulli speed
    const W = FS.ransWalls(s), d = FS.wallDistance(m, null, W.segs); let dm = 0;
    for (let e = 0; e < m.nt; e++) if (E.fluid[e]) for (let a = 0; a < 3; a++) { const v = d[m.conn[6 * e + a]]; if (v < 1e29) dm = Math.max(dm, v); }
    let lo = [Infinity, Infinity], hi = [-Infinity, -Infinity]; for (let i = 0; i < m.nv; i++) { lo = [Math.min(lo[0], m.X[2 * i]), Math.min(lo[1], m.X[2 * i + 1])]; hi = [Math.max(hi[0], m.X[2 * i]), Math.max(hi[1], m.X[2 * i + 1])]; }
    const L = Math.min(2 * dm || Infinity, Math.max(hi[0] - lo[0], hi[1] - lo[1]));
    s._reL = L; s._reU = U; s._reNu = nu;
    return (s._re = U * L / Math.max(nu, 1e-30));
  };
  /* steady RANS: laminar start with a background viscosity, then flow and nu~ in turn until both settle */
  const m0 = (s) => s.m;
  FS.ransSetup = function (s, o) {
    o = o || {};
    const Re = FS.reynolds(s), U = s._reU, L = s._reL, W = FS.ransWalls(s);
    s.supgM = !(typeof process !== "undefined" && process.env && process.env.NOSUPG); s._inRans = true;
    const ti = (s.ph && +s.ph.turbI) || 0.05;          // inflow turbulence intensity (fan / pipe ~ 5 %)
    const nu0 = s._reNu, chiIn = Math.max(0.1, Math.min(50, 3 * ti / 0.05 * Math.min(1, Re / 2e4)));
    const wfC = o.wallFn != null ? o.wallFn : (s.ph && s.ph.wallFnC != null ? +s.ph.wallFnC : 0.25);
    const nWF = wfC > 0 ? s.enableWallFn(wfC) : 0;
    const sa = new FS.SAModel(s, [], [], { segs: W.segs, inNodes: W.inl, chiInf: chiIn, floorNu: 0 }); s.sa = sa;
    sa.r0 = null;
    // wall-function walls: the wall node sits delta inside the boundary layer: nu~ = kappa u_tau delta there,
    // and every wall distance grows by delta
    let wfNodes = null;
    if (nWF) {
      const dl = Array.from(s.wfDelta).sort((a, b) => a - b), dMed = dl[dl.length >> 1];
      for (let i = 0; i < m0(s).nv; i++) sa.d[i] += dMed;
      wfNodes = new Map();
      for (let k = 0; k < s.wf.length; k++) { const b = s.wf[k]; for (const a of [0, 2]) { const n = s.m.bNodes[3 * s.wf[k] + a]; if (s.wfFree.has(n)) { const r = wfNodes.get(n) || []; r.push(k); wfNodes.set(n, r); } } void b; }
      sa.updWall = () => { for (const [n, ks] of wfNodes) { let ut = 0, dd = 0; for (const k of ks) { ut += (s.wfUt[3 * k] + s.wfUt[3 * k + 1] + s.wfUt[3 * k + 2]) / 3; dd += s.wfDl && s.wfDl[3 * k + 1] > 0 ? (s.wfDl[3 * k] + s.wfDl[3 * k + 1] + s.wfDl[3 * k + 2]) / 3 : s.wfDelta[k]; } ut /= ks.length; dd /= ks.length; const v0 = sa.fix.get(n), v = v0 > 0 ? 0.5 * (v0 + 0.41 * ut * dd) : 0.41 * ut * dd; sa.fix.set(n, v); sa.nt[n] = v; } };
    }
    // wall cells: their centre's wall distance and the wall's own speed (moving / rotating walls)
    const m = s.m, c = m.conn; sa.wcell = new Float64Array(m.nt); sa.wvel = new Float64Array(2 * m.nt);
    const fixW = new Set(W.segs);
    for (let e = 0; e < m.nt; e++) if (s.E.fluid[e]) {
      let wn = -1; for (let a = 0; a < 3; a++) if (fixW.has(c[6 * e + a])) wn = c[6 * e + a];
      if (wn < 0) continue;
      sa.wcell[e] = (sa.d[c[6 * e]] + sa.d[c[6 * e + 1]] + sa.d[c[6 * e + 2]]) / 3 || 1e-30;
      if (s.isDir[s.ou + wn]) { sa.wvel[2 * e] = s.gFull[s.ou + wn]; sa.wvel[2 * e + 1] = s.gFull[s.ov + wn]; }
    }
    // cells touching a solid region (conjugate heat transfer through the wall): thermal law of the wall
    if (s.heat) {
      const solidN = new Set(); for (let e = 0; e < m.nt; e++) if (!s.E.fluid[e]) for (let a = 0; a < 3; a++) solidN.add(c[6 * e + a]);
      sa.wcellT = new Uint8Array(m.nt);
      for (let e = 0; e < m.nt; e++) if (s.E.fluid[e] && sa.wcell[e] > 0) for (let a = 0; a < 3; a++) if (solidN.has(c[6 * e + a])) sa.wcellT[e] = 1;
    }
    // starting guess: mixing length kappa y, capped at 0.09 x half width, times u_tau ~ 0.05 U
    const half = 0.5 * L;
    for (let i = 0; i < m.nv; i++) if (!sa.isFix[i]) sa.nt[i] = Math.max(sa.nuInf, Math.min(0.41 * sa.d[i], 0.09 * half) * 0.05 * U * Math.min(1, Re / 1e4));
    return sa;
  };
  FS.ransSolve = async function (s, o) {
    o = o || {};
    const t0 = Date.now(), Re = FS.reynolds(s), U = s._reU, L = s._reL, nu0 = s._reNu, m = s.m;
    const sa = FS.ransSetup(s, o), chiIn = sa.nuInf / nu0;
    let bg = Math.max(U * L / 800, 0);
    s.log(`  RANS (Spalart–Allmaras): Re ≈ ${Math.round(Re).toLocaleString()}, ${m.nv} turbulence unknowns, inflow ν~ = ${chiIn.toFixed(1)} ν; start with ν_t = ${(bg / nu0).toFixed(0)} ν`);
    sa.applyMu(1, bg, s.U);
    await s.solve(1e-6);
    s.ptcRef = 0;     // residual scale for the pseudo-time solver: the largest steady residual it meets in the passes
    const hist = s.ransHist = [], maxP = o.maxPasses || 40, keepF = {}; let calm = 0, last = null, usePTC = false, settled = false, rel = 0.5, chPrev = 1; const wm = [], ring = [];
    s.beginPhase("turbulence");
    const mon = () => { let a = 0; for (let i = 0; i < m.nv; i++) a += Math.max(sa.nt[i], 0); return a / m.nv; };
    for (let k = 0; k < maxP; k++) {
      if (s.cancel) throw new Error("cancelled");
      while (s.paused && !s.cancel) await new Promise((r) => setTimeout(r, 200));
      if (sa.updWall) { s.assemble(s.U, 1, false); sa.updWall(); }
      const rs = sa.step(s.U, 6);
      bg *= 0.3; if (bg < 2 * nu0) bg = 0;
      sa.applyMu(k < 2 ? 1 : rel, bg, s.U);          // under-relaxed eddy viscosity: the segregated passes do not see-saw
      // after the first passes the eddy viscosity changes little from pass to pass: keep the factorised Jacobian
      // (chord steps; Newton refreshes it by itself when a step fails to descend)
      if (k < 2 || !FS.RANS_KEEP) keepF.F = null;
      const h = []; let [ok, Un, rN, rN0] = usePTC ? [false, s.U] : await s.newton(s.U, 1, 1e-8, 8, h, keepF, { noStall: true, noExtend: true, rtol: 1e-3, strict: true });
      // within a segregated pass, a residual cut by 30x is good enough (the next pass changes the viscosity anyway);
      // the final solve after the passes converges fully
      if (!ok && !usePTC && isFinite(rN) && rN < 0.03 * rN0) ok = true;
      if (!ok) { Un = s.U;
        // while the eddy viscosity still moves, a few pseudo-time steps per pass; once it has settled, march the
        // flow to its steady state in one go (8 steps a pass would only halve the residual each pass)
        s.ptcCfl0 = Math.max(10, usePTC && s.ptcCflLast ? 0.5 * s.ptcCflLast : 10); s.ptcMaxSteps = settled ? 60 : 8;
        try { Un = await s.ptc(s.U, h, 1e-6); } finally { s.ptcMaxSteps = 0; }
        usePTC = !s.ptcDone; ok = s.ptcDone || s.ptcRes < 0.05;
      }
      s.U = Un; s._R = null; s.cache = {};
      const mv = mon(), ch = last == null ? 1 : Math.abs(mv - last) / Math.max(mv, 1e-30); last = mv;
      let mx = 0; for (const v of sa.nut()) mx = Math.max(mx, v);
      hist.push({ rSA: rs / sa.r0, ok, nutMax: mx / nu0, ch, bg: bg / nu0 });
      s.log(`  pass ${k + 1}: max ν_t ${(mx / nu0).toFixed(0)} ν, mean ν~ change ${(100 * ch).toFixed(2)} %${bg ? `, background ${(bg / nu0).toFixed(0)} ν` : ""}${ok ? "" : " (flow not converged)"}`);
      s.progress(Math.min(0.95, (k + 1) / 12));
      settled = k >= 2 && !bg && ch < 0.01;
      // a see-saw between passes (the change grows again, as in recirculation zones): damp the eddy-viscosity
      // update; once it calms, relax less
      if (k >= 3) { if (ch > 1.2 * chPrev) rel = Math.max(0.15, 0.6 * rel); else if (ch < 0.5 * chPrev) rel = Math.min(0.5, 1.25 * rel); }
      chPrev = ch;
      // converged: the flow solved and the eddy viscosity no longer changing (the SA pseudo-time residual itself
      // stalls at a small level in recirculation zones, so it is only a sanity check)
      if (!bg && ok && ch < 0.005 && (rs / sa.r0 < 0.1 || ch < 1e-3)) { if (++calm >= 2) break; } else calm = 0;
      // a small limit cycle that damping does not remove: over the last six passes the mean eddy viscosity
      // stays within 1.5 % (the final solve below uses the latest field)
      if (k >= 10 && !bg && ok && hist.slice(-6).every((x) => x.ch < 0.015)) break;
      // a larger limit cycle (recirculation bubbles): stop once the 6-pass running mean of ν~ stops drifting
      // (the final solve then uses ν~ averaged over those passes, not one arbitrary point of the cycle)
      wm.push(mv); ring.push(Float64Array.from(sa.nt)); if (ring.length > 6) ring.shift();
      if (k >= 13 && !bg) { const avg = (a, b) => wm.slice(a, b).reduce((x, y) => x + y, 0) / (b - a), n = wm.length, a1 = avg(n - 6, n), a0 = avg(n - 12, n - 6);
        if (Math.abs(a1 - a0) < 0.01 * a1) { for (let i = 0; i < m.nv; i++) { let t = 0; for (const r of ring) t += r[i]; sa.nt[i] = t / ring.length; } s.log(`  eddy viscosity cycles from pass to pass: using its mean over the last ${ring.length} passes`); break; } }
    }
    sa.applyMu(1, 0, s.U);
    const [ok3, Uf] = await s.newton(s.U, 1, 1e-8, 10, [], null, { noStall: true, noExtend: true });
    if (ok3) s.U = Uf;
    s._inRans = false;
    s.info.turbulent = { model: "Spalart–Allmaras", Re, passes: hist.length, chiIn };
    return s.finishSolve(s.U, t0, s.info.hist || []);
  };
})(FS);
if (typeof module !== "undefined") module.exports = FS;
