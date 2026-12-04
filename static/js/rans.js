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
  FS.wallDistance = function (m, wallTags) {
    const W = new Set(wallTags), segs = [];
    for (let b = 0; b < m.nb; b++) if (W.has(m.bTag[b])) segs.push(m.bNodes[3 * b], m.bNodes[3 * b + 2]);
    const X = m.X, ns = segs.length / 2;
    const segD = (k, x, y) => {
      const a = segs[2 * k], b = segs[2 * k + 1], ax = X[2 * a], ay = X[2 * a + 1], dx = X[2 * b] - ax, dy = X[2 * b + 1] - ay, L2 = dx * dx + dy * dy;
      let t = L2 > 0 ? ((x - ax) * dx + (y - ay) * dy) / L2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
      return Math.hypot(ax + t * dx - x, ay + t * dy - y);
    };
    // walls have a few hundred edges: a direct search over all of them is fast enough (n2 x ns)
    const d = new Float64Array(m.n2);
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
      const d2 = FS.wallDistance(m, walls); this.d = d2.subarray(0, nv).slice();
      // Dirichlet vertices
      const W = new Set(walls), F = new Set(far), fix = new Map();
      for (let b = 0; b < m.nb; b++) {
        const t = m.bTag[b], val = W.has(t) ? 0 : F.has(t) ? this.nuInf : null; if (val == null) continue;
        for (const n of [m.bNodes[3 * b], m.bNodes[3 * b + 2]]) if (!fix.has(n) || val === 0) fix.set(n, val);
      }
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
    applyMu(relax, bg) {
      const s = this.s, m = this.m, E = s.E, c = m.conn, nt = this.nut(), a = relax == null ? 1 : relax, fl = this.floorNu * this.nu, dF = this.dFloor || 0;
      for (let e = 0; e < m.nt; e++) if (E.fluid[e]) {
        let v = (nt[c[6 * e]] + nt[c[6 * e + 1]] + nt[c[6 * e + 2]]) / 3;
        if (fl > 0) { const d = (this.d[c[6 * e]] + this.d[c[6 * e + 1]] + this.d[c[6 * e + 2]]) / 3, w = Math.min(1, Math.max(0, d / dF - 1)); v = Math.max(v, w * fl); }
        if (bg) v = Math.max(v, bg);
        const target = this.mu0[e] + E.rho[e] * v; E.mu[e] = (1 - a) * E.mu[e] + a * target;
      }
    }
  }
  FS.SAModel = SAModel;
})(FS);
if (typeof module !== "undefined") module.exports = FS;
