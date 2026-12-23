/* Copyright (c) 2026 Ryan Liu. All rights reserved. Multiphysics Studio Student - proprietary; see LICENSE.md.
   Copying, redistributing or reselling this file or the app is prohibited without written permission. */
/* magnetic.js - 2D magnetostatics for electric-machine design (Multiphysics Studio Student motor module).
   Unknown: the magnetic vector potential A_z on the P2 mesh;  B = curl A = (dA/dy, -dA/dx).
       div( nu(|B|) grad A ) = -J  - curl(nu_m B_r)        (nu = 1/mu)
   - nonlinear electrical steel: B(H) = mu0 H + Js (2/pi) atan(pi (mu_i - 1) mu0 H / (2 Js)) (Langevin-like
     saturation), inverted to a table nu(B^2); solved by Newton's method with a line search
   - permanent magnets: linear recoil, B = mu0 mu_r H + B_r, magnetised radially (alternating) or along an angle
   - coils: current density J = N i / A of each coil side, from the phase currents i_A, i_B, i_C
   - the outer boundary is a flux line (A = 0)
   Results: flux lines (A), |B|, Bx, By, J; torque by Arkkio's air-gap method; flux linkage per phase; and, for a
   motor, the magnet flux, torque and back-EMF constants, phase resistance, copper and iron losses and an
   efficiency map over speed and torque (dq model of a surface-PM machine with field weakening). */
var FS = (typeof FS !== "undefined") ? FS : {};
(function (FS) {
  "use strict";
  const MU0 = 4e-7 * Math.PI, NU0 = 1 / MU0, QPN = 7;
  const yieldNow = () => new Promise((r) => (typeof setImmediate !== "undefined" ? setImmediate(r) : setTimeout(r, 0)));
  // magnetic properties by material id
  FS.MAGMAT = {
    m270: { type: "steel", Js: 1.92, mui: 4000, kh: 0.020, ke: 1.0e-4 }, fe: { type: "steel", Js: 2.1, mui: 3000, kh: 0.03, ke: 4e-4 },
    steel: { type: "steel", Js: 2.0, mui: 800, kh: 0.05, ke: 8e-4 }, steel1010: { type: "steel", Js: 2.0, mui: 1200, kh: 0.04, ke: 6e-4 }, ni: { type: "steel", Js: 0.6, mui: 600, kh: 0.05, ke: 5e-4 },
    ndfeb: { type: "magnet", Br: 1.30, mur: 1.05 }, ferrite: { type: "magnet", Br: 0.40, mur: 1.10 },
  };
  FS.magProps = (m) => (m && (m.Br > 0 ? { type: "magnet", Br: +m.Br, mur: +m.mur || 1.05 } : m.mui > 0 ? { type: "steel", Js: +m.Js || 1.9, mui: +m.mui, kh: 0.02, ke: 1e-4 } : FS.MAGMAT[m.id])) || { type: "linear", mur: 1 };

  /* B-H curve of a steel -> table of nu(B^2) and its slope */
  const curves = new Map();
  function curve(Js, mui) {
    const key = Js + "|" + mui; if (curves.has(key)) return curves.get(key);
    const BofH = (H) => MU0 * H + Js * (2 / Math.PI) * Math.atan(Math.PI * (mui - 1) * MU0 * H / (2 * Js));
    const N = 400, Bmax = Js + MU0 * 2e6, b2 = new Float64Array(N + 1), nu = new Float64Array(N + 1);
    for (let i = 0; i <= N; i++) {
      const B = Math.max(1e-6, Bmax * (i / N) ** 1.5); let lo = 0, hi = 2e6;
      for (let k = 0; k < 80; k++) { const mid = 0.5 * (lo + hi); if (BofH(mid) < B) lo = mid; else hi = mid; }
      b2[i] = B * B; nu[i] = 0.5 * (lo + hi) / B;
    }
    const c = { b2, nu, N, Bmax, nu0: 1 / (MU0 * mui), BofH };
    curves.set(key, c); return c;
  }
  FS.bhCurve = curve;
  /* nu and d nu / d(B^2) at B^2 (piecewise linear in B^2; beyond the table: air-like slope) */
  function nuOf(c, x) {
    const t = c.b2; if (x <= t[1]) { const s = (c.nu[1] - c.nu[0]) / (t[1] - t[0]); return [c.nu[0] + s * (x - t[0]), s]; }
    if (x >= t[c.N]) { const B = Math.sqrt(x), Hm = c.nu[c.N] * c.Bmax, H = Hm + (B - c.Bmax) * NU0; return [H / B, (NU0 * B - H) / (2 * B * B * B)]; }
    let lo = 1, hi = c.N; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (t[m] > x) hi = m; else lo = m; }
    const s = (c.nu[hi] - c.nu[lo]) / (t[hi] - t[lo]); return [c.nu[lo] + s * (x - t[lo]), s];
  }

  class MagSolver {
    constructor(mesh, sk, log) {
      this.m = mesh; this.sk = sk; this.log = log || (() => {});
      this.c = Object.assign({ L: 0.05, I: 0, mode: "q", angle: 0, gap: null, center: [0, 0], Vdc: 48, Imax: null, nmax: 6000, fill: 0.45, Tcu: 80, mech: 0.005 }, sk.physics.mag || {});
      this.magnetic = true; this.flow = false; this.heat = false; this.info = {}; this.warnings = []; this.nframes = 1;
    }
    build() {
      const m = this.m, sk = this.sk; let R = null; try { R = FS.regions(sk); } catch (e) { R = null; }
      const nt = m.nt, kind = new Int8Array(nt), nuL = new Float64Array(nt), Brx = new Float64Array(nt), Bry = new Float64Array(nt), coil = new Int16Array(nt).fill(-1), cur = [];
      const steel = new Array(nt).fill(null), rho = new Float64Array(nt); this.R = R;
      const coils = [];                                                    // { phase, sign, turns, area, elems }
      for (let e = 0; e < nt; e++) {
        const f = R ? R.faces[m.reg[e]] : null; if (!f || f.kind === "void") { kind[e] = -1; continue; }
        const mp = FS.magProps(f.mat), ra = f.assigned >= 0 ? sk.regions[f.assigned] : null, role = ra && ra.mag ? ra.mag : null;
        rho[e] = FS.matProps ? (FS.matProps(f.mat).rho || 0) : 0;
        if (mp.type === "steel") { kind[e] = 1; steel[e] = curve(mp.Js, mp.mui); this.lossCoef = this.lossCoef || {}; }
        else if (mp.type === "magnet" || (role && role.role === "magnet")) {
          kind[e] = 2; const Br = mp.type === "magnet" ? mp.Br : 1.2, mur = mp.type === "magnet" ? mp.mur : 1.05; nuL[e] = NU0 / mur;
          let dx, dy; const cx = (m.X[2 * m.conn[6 * e]] + m.X[2 * m.conn[6 * e + 1]] + m.X[2 * m.conn[6 * e + 2]]) / 3 - this.c.center[0], cy = (m.X[2 * m.conn[6 * e] + 1] + m.X[2 * m.conn[6 * e + 1] + 1] + m.X[2 * m.conn[6 * e + 2] + 1]) / 3 - this.c.center[1];
          if (role && role.dir === "angle") { const a = (+role.angle || 0) * Math.PI / 180; dx = Math.cos(a); dy = Math.sin(a); }
          else { const r = Math.hypot(cx, cy) || 1; dx = cx / r; dy = cy / r; }                 // radial (outwards), the usual surface-PM magnetisation
          const sg = role && role.sign === -1 ? -1 : 1; Brx[e] = sg * Br * dx; Bry[e] = sg * Br * dy;
        } else { kind[e] = 0; nuL[e] = NU0 / (mp.mur || 1); }
        if (role && role.role === "coil") {
          let k = coils.findIndex((q) => q.face === m.reg[e]);
          if (k < 0) { k = coils.length; coils.push({ face: m.reg[e], phase: role.phase || "A", sign: role.sign === -1 ? -1 : 1, turns: +role.turns || +this.c.turns || 20, area: 0, elems: [] }); }
          coil[e] = k; coils[k].elems.push(e);
        }
        void cur;
      }
      for (const cl of coils) for (const e of cl.elems) for (let q = 0; q < QPN; q++) cl.area += m.wdet[e * QPN + q];
      Object.assign(this, { kind, nuL, Brx, Bry, coil, steel, coils, rho });
      // dofs: every node of a non-void element; Dirichlet A = 0 on the outer boundary
      const dmap = new Int32Array(m.n2).fill(-1); let nd = 0;
      for (let e = 0; e < nt; e++) if (kind[e] >= 0) for (let k = 0; k < 6; k++) { const v = m.conn[6 * e + k]; if (dmap[v] < 0) dmap[v] = nd++; }
      const isDir = new Uint8Array(nd); for (let b = 0; b < m.nb; b++) for (let k = 0; k < 3; k++) { const d = dmap[m.bNodes[3 * b + k]]; if (d >= 0) isDir[d] = 1; }
      this.dmap = dmap; this.n = nd; this.isDir = isDir; this.ndof = nd;
      // sparsity
      const adj = Array.from({ length: nd }, () => new Set());
      for (let e = 0; e < nt; e++) if (kind[e] >= 0) for (let a = 0; a < 6; a++) for (let b = 0; b < 6; b++) adj[dmap[m.conn[6 * e + a]]].add(dmap[m.conn[6 * e + b]]);
      const Ap = new Int32Array(nd + 1); let nnz = 0; const rows = [];
      for (let c = 0; c < nd; c++) { const r = Array.from(adj[c]).sort((x, y) => x - y); rows.push(r); Ap[c] = nnz; nnz += r.length; }
      Ap[nd] = nnz; const Ai = new Int32Array(nnz); { let k = 0; for (const r of rows) for (const x of r) Ai[k++] = x; }
      const find = (r, c) => { let lo = Ap[c], hi = Ap[c + 1] - 1; while (lo <= hi) { const mid = (lo + hi) >> 1; if (Ai[mid] < r) lo = mid + 1; else if (Ai[mid] > r) hi = mid - 1; else return mid; } return -1; };
      const pos = new Int32Array(nt * 36); for (let e = 0; e < nt; e++) if (kind[e] >= 0) for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) pos[e * 36 + i * 6 + j] = find(dmap[m.conn[6 * e + i]], dmap[m.conn[6 * e + j]]);
      this.Ap = Ap; this.Ai = Ai; this.pos = pos; this.diag = new Int32Array(nd); for (let i = 0; i < nd; i++) this.diag[i] = find(i, i);
      const adjN = Array.from({ length: m.n2 }, () => []); for (let e = 0; e < nt; e++) if (kind[e] >= 0) for (let a = 0; a < 6; a++) for (let b = 0; b < 6; b++) if (a !== b) adjN[m.conn[6 * e + a]].push(m.conn[6 * e + b]);
      const order = FS.nestedDissection(m.X, adjN.map((x) => Int32Array.from(new Set(x))), 4), q = []; for (const v of order) if (dmap[v] >= 0) q.push(dmap[v]);
      this.q = Int32Array.from(q);
    }
    phaseCurrents() {
      const c = this.c, I = +c.I || 0;
      if (c.mode === "abc") return { A: +c.iA || 0, B: +c.iB || 0, C: +c.iC || 0 };
      const th = (this.thetaE != null ? this.thetaE : 0) + (c.mode === "angle" ? (+c.angle || 0) * Math.PI / 180 : Math.PI / 2);   // q axis = d axis + 90 deg (electrical)
      return { A: I * Math.cos(th), B: I * Math.cos(th - 2 * Math.PI / 3), C: I * Math.cos(th + 2 * Math.PI / 3) };
    }
    /* assemble residual (and Jacobian when J is given) for A */
    assemble(A, i, wantJ) {
      const m = this.m, n = this.n, dmap = this.dmap, R = new Float64Array(n), Ax = wantJ ? new Float64Array(this.Ai.length) : null, kind = this.kind;
      const Jc = this.coils.map((cl) => cl.turns * cl.sign * (i[cl.phase] || 0) / cl.area);
      const ae = new Float64Array(6), dmapE = new Int32Array(6);
      for (let e = 0; e < m.nt; e++) {
        if (kind[e] < 0) continue;
        for (let k = 0; k < 6; k++) { dmapE[k] = dmap[m.conn[6 * e + k]]; ae[k] = A[dmapE[k]]; }
        const Jz = this.coil[e] >= 0 ? Jc[this.coil[e]] : 0;
        for (let q = 0; q < QPN; q++) {
          const w = m.wdet[e * QPN + q]; let ax = 0, ay = 0;
          for (let k = 0; k < 6; k++) { const jj = (e * 6 + k) * QPN + q; ax += m.dNx[jj] * ae[k]; ay += m.dNy[jj] * ae[k]; }
          let nu, dnu = 0;
          if (kind[e] === 1) { [nu, dnu] = nuOf(this.steel[e], ax * ax + ay * ay); } else nu = this.nuL[e];
          const N = FS.p2(FS.QP[q][0], FS.QP[q][1])[0];
          for (let a = 0; a < 6; a++) {
            const ja = (e * 6 + a) * QPN + q, dxa = m.dNx[ja], dya = m.dNy[ja];
            let r = nu * (ax * dxa + ay * dya) - Jz * N[a];
            if (kind[e] === 2) r -= this.nuL[e] * (this.Brx[e] * dya - this.Bry[e] * dxa);
            R[dmapE[a]] += w * r;
            if (wantJ) for (let b = 0; b < 6; b++) {
              const jb = (e * 6 + b) * QPN + q, dxb = m.dNx[jb], dyb = m.dNy[jb];
              let k = nu * (dxa * dxb + dya * dyb); if (dnu) k += 2 * dnu * (ax * dxa + ay * dya) * (ax * dxb + ay * dyb);
              Ax[this.pos[e * 36 + a * 6 + b]] += w * k;
            }
          }
        }
      }
      for (let d = 0; d < n; d++) if (this.isDir[d]) R[d] = A[d];
      if (wantJ) { const Ap = this.Ap, Ai = this.Ai; for (let c = 0; c < n; c++) for (let k = Ap[c]; k < Ap[c + 1]; k++) if (this.isDir[Ai[k]]) Ax[k] = Ai[k] === c ? 1 : 0; }
      return { R, Ax };
    }
    async newton(i) {
      const n = this.n; let A = this.A ? this.A.slice() : new Float64Array(n);
      let { R } = this.assemble(A, i, false), rn = Math.hypot(...R.slice(0, 0)) || norm(R); const r0 = Math.max(rn, 1e-30); let it = 0;
      for (it = 0; it < 30; it++) {
        if (this.cancel) throw new Error("cancelled");
        const { R: R1, Ax } = this.assemble(A, i, true);
        const Am = { n, p: this.Ap, i: this.Ai, x: Ax }, F = FS.luFactor(Am, this.q, 0.001), b = R1.map((v) => -v), dA = FS.luSolveRefined(Am, F, b);
        let alpha = 1, An, rnn;
        for (let ls = 0; ls < 8; ls++) { An = A.map((v, k) => v + alpha * dA[k]); rnn = norm(this.assemble(An, i, false).R); if (rnn < (1 - 1e-4 * alpha) * rn || rn < 1e-14) break; alpha *= 0.5; }
        A = An; rn = rnn; await yieldNow();
        let dmax = 0, amax = 1e-30; for (let k = 0; k < n; k++) { dmax = Math.max(dmax, Math.abs(alpha * dA[k])); amax = Math.max(amax, Math.abs(A[k])); }
        if (dmax < 1e-9 * amax || rn < 1e-10 * r0) break;
      }
      this.A = A; this.info.newton = it + 1;
      return A;
    }
    /* phase flux linkages [Wb] from the current A */
    linkage() {
      const m = this.m, out = { A: 0, B: 0, C: 0 }, A = this.A, dmap = this.dmap;
      for (const cl of this.coils) {
        let s = 0; for (const e of cl.elems) for (let q = 0; q < QPN; q++) { const N = FS.p2(FS.QP[q][0], FS.QP[q][1])[0]; let a = 0; for (let k = 0; k < 6; k++) a += N[k] * A[dmap[m.conn[6 * e + k]]]; s += a * m.wdet[e * QPN + q]; }
        out[cl.phase] += this.c.L * cl.turns * cl.sign * s / cl.area;
      }
      return out;
    }
    /* electromagnetic torque [N m] by Arkkio's method over the air-gap annulus r1 < r < r2 */
    torque() {
      const g = this.c.gap; if (!g) return null;
      const [r1, r2] = g, [cx, cy] = this.c.center, m = this.m, A = this.A, dmap = this.dmap; let s = 0;
      for (let e = 0; e < m.nt; e++) {
        if (this.kind[e] !== 0) continue;
        for (let q = 0; q < QPN; q++) {
          const N = FS.p2(FS.QP[q][0], FS.QP[q][1])[0]; let x = 0, y = 0, ax = 0, ay = 0;
          for (let k = 0; k < 6; k++) { const v = m.conn[6 * e + k], jj = (e * 6 + k) * QPN + q; x += N[k] * m.X[2 * v]; y += N[k] * m.X[2 * v + 1]; ax += m.dNx[jj] * A[dmap[v]]; ay += m.dNy[jj] * A[dmap[v]]; }
          const dx = x - cx, dy = y - cy, r = Math.hypot(dx, dy); if (r < r1 || r > r2) continue;
          const Bx = ay, By = -ax, Br = (Bx * dx + By * dy) / r, Bt = (-Bx * dy + By * dx) / r;
          s += r * Br * Bt * m.wdet[e * QPN + q];
        }
      }
      return this.c.L * s / (MU0 * (r2 - r1));
    }
    async solve() {
      const t0 = Date.now(); this.build(); const c = this.c;
      if (!this.coils.length && !this.kind.some((k) => k === 2)) this.warnings.push("No magnet and no coil: there is no source of magnetic field (set an area's role in Setup).");
      this.log(`magnetostatics: ${this.n} unknowns, ${this.coils.length} coil sides, ${this.kind.filter((k) => k === 1).length} steel elements`);
      // 1. no load: magnet flux, rotor position (electrical angle of the d axis) from the phase flux linkages
      await this.newton({ A: 0, B: 0, C: 0 });
      const p0 = this.linkage(), al = (2 / 3) * (p0.A - 0.5 * p0.B - 0.5 * p0.C), be = (p0.B - p0.C) / Math.sqrt(3);
      this.thetaE = Math.atan2(be, al); this.psiPM = Math.hypot(al, be); this.T0 = this.torque(); this.A0 = this.A.slice(); this.link0 = p0;
      // 2. with current (q axis unless set otherwise): torque, inductance
      let i = { A: 0, B: 0, C: 0 };
      if (+c.I) {
        i = this.phaseCurrents(); await this.newton(i);
        if (c.mode === "q" && this.torque() < 0) { this.thetaE += Math.PI; i = this.phaseCurrents(); await this.newton(i); }      // motoring torque positive
        const p1 = this.linkage(), al1 = (2 / 3) * (p1.A - 0.5 * p1.B - 0.5 * p1.C), be1 = (p1.B - p1.C) / Math.sqrt(3);
        this.Ls = Math.hypot(al1 - al, be1 - be) / Math.abs(c.I); this.link1 = p1;
      }
      this.iNow = i; this.Tnow = this.torque(); this.cache = {};
      this.info = Object.assign(this.info, { time: (Date.now() - t0) / 1000, ndof: this.n });
      if (this.onProgress) this.onProgress({ f: 1, phase: "steady", elapsed: this.info.time, eta: 0 });
      this.log(`  solved in ${this.info.time.toFixed(2)} s; torque ${this.Tnow != null ? this.Tnow.toFixed(4) + " N m" : "(no air gap set)"}`);
      return this.A;
    }
    /* element flux density at the quadrature points -> nodal (L2 projection per element, averaged) */
    bNodes() {
      if (this._bn) return this._bn;
      const m = this.m, A = this.A, dmap = this.dmap, S = new Float64Array(3 * m.n2), W = new Float64Array(m.n2);
      for (let e = 0; e < m.nt; e++) {
        if (this.kind[e] < 0) continue; const rhs = [[0, 0, 0], [0, 0, 0], [0, 0, 0]]; let ar = 0;
        const Jz = this.coil[e] >= 0 ? this.coils[this.coil[e]].turns * this.coils[this.coil[e]].sign * (this.iNow[this.coils[this.coil[e]].phase] || 0) / this.coils[this.coil[e]].area : 0;
        for (let q = 0; q < QPN; q++) {
          let ax = 0, ay = 0; for (let k = 0; k < 6; k++) { const jj = (e * 6 + k) * QPN + q, a = A[dmap[m.conn[6 * e + k]]]; ax += m.dNx[jj] * a; ay += m.dNy[jj] * a; }
          const w = m.wdet[e * QPN + q], L = [1 - FS.QP[q][0] - FS.QP[q][1], FS.QP[q][0], FS.QP[q][1]], val = [ay, -ax, Jz];
          for (let v = 0; v < 3; v++) for (let c = 0; c < 3; c++) rhs[v][c] += w * L[v] * val[c]; ar += w;
        }
        for (let v = 0; v < 3; v++) { const node = m.conn[6 * e + v]; for (let c = 0; c < 3; c++) S[3 * node + c] += ar * (3 / ar) * (3 * rhs[v][c] - rhs[(v + 1) % 3][c] - rhs[(v + 2) % 3][c]); W[node] += ar; }
      }
      for (let v = 0; v < m.n2; v++) if (W[v] > 0) for (let c = 0; c < 3; c++) S[3 * v + c] /= W[v];
      for (let e = 0; e < m.nt; e++) if (this.kind[e] >= 0) for (let k = 0; k < 3; k++) { const a = m.conn[6 * e + k], b = m.conn[6 * e + (k + 1) % 3], mid = m.conn[6 * e + 3 + k]; for (let c = 0; c < 3; c++) S[3 * mid + c] = 0.5 * (S[3 * a + c] + S[3 * b + c]); W[mid] = 1; }
      return (this._bn = { S, W });
    }
    field(name) {
      if (!this.cache) this.cache = {};
      if (this.cache[name]) return this.cache[name];
      const m = this.m, out = new Float64Array(m.n2).fill(NaN);
      if (name === "az") { for (let v = 0; v < m.n2; v++) { const d = this.dmap[v]; if (d >= 0) out[v] = this.A[d]; } }
      else { const { S, W } = this.bNodes(); for (let v = 0; v < m.n2; v++) if (W[v] > 0) { const bx = S[3 * v], by = S[3 * v + 1]; out[v] = name === "bmag" ? Math.hypot(bx, by) : name === "bx" ? bx : name === "by" ? by : name === "jz" ? S[3 * v + 2] : NaN; } }
      return (this.cache[name] = out);
    }
    evaluate(x, y, name) { const loc = this.locate(x, y); if (!loc) return NaN; const [e, xi, eta] = loc; if (this.kind[e] < 0) return NaN; const f = this.field(name), N = FS.p2(xi, eta)[0]; let s = 0; for (let k = 0; k < 6; k++) s += N[k] * f[this.m.conn[6 * e + k]]; return s; }
    elemAt(x, y) { const l = this.locate(x, y); return l ? l[0] : -1; }
    force() { return [0, 0]; }
    heatIn() { return 0; }
    /* Maxwell-stress force on everything inside a circle (centre, radius) [N per metre of depth] - validation helper */
    forceInCircle(c, r, nseg) {
      let fx = 0, fy = 0; nseg = nseg || 720;
      for (let k = 0; k < nseg; k++) {
        const t = 2 * Math.PI * (k + 0.5) / nseg, nx = Math.cos(t), ny = Math.sin(t), x = c[0] + r * nx, y = c[1] + r * ny, Bx = this.evaluate(x, y, "bx"), By = this.evaluate(x, y, "by"), dl = 2 * Math.PI * r / nseg;
        const Bn = Bx * nx + By * ny, B2 = Bx * Bx + By * By;
        fx += NU0 * (Bx * Bn - 0.5 * B2 * nx) * dl; fy += NU0 * (By * Bn - 0.5 * B2 * ny) * dl;
      }
      return [fx, fy];
    }
    diagnostics() {
      const b = this.field("bmag"); let bm = 0; for (let v = 0; v < b.length; v++) if (b[v] > bm) bm = b[v];
      return { magnetic: true, Bmax: bm, torque: this.Tnow, psiPM: this.psiPM, netOutflow: 0, inflow: 0, energyRel: null, heatPer: {} };
    }
    /* motor quantities and the efficiency map (surface PM, Ld = Lq = Ls) */
    motor() {
      if (this._motor) return this._motor;
      const c = this.c, p = Math.max(1, Math.round(+c.poles || 10) / 2), psi = this.psiPM, Ls = this.Ls || 0;
      const I = Math.abs(+c.I) || 10, Imax = +c.Imax || 2 * I, Vmax = (+c.Vdc || 48) / Math.sqrt(3);
      const Kt = 1.5 * p * psi, Ke = p * psi;                                           // N m / A (peak phase current), V s / rad (peak phase EMF per mechanical rad/s)
      // phase resistance from the coil sides: turns, side area, fill factor, mean turn length (2 L + end turns)
      const rhoCu = 1.72e-8 * (1 + 0.00393 * ((+c.Tcu || 80) - 20)), [cx, cy] = c.center;
      let R = 0;
      for (const cl of this.coils) {
        const m = this.m; let rr = 0, nn = 0; for (const e of cl.elems) for (let k = 0; k < 3; k++) { const v = m.conn[6 * e + k]; rr += Math.hypot(m.X[2 * v] - cx, m.X[2 * v + 1] - cy); nn++; }
        const rm = rr / nn, pitch = 2 * Math.PI * rm / Math.max(1, (+c.slots || 12)), lturn = 2 * c.L + Math.PI * pitch;   // end turns: a half circle over one slot pitch at each end
        R += 0.5 * rhoCu * cl.turns * cl.turns * lturn / (cl.area * (+c.fill || 0.45));       // each coil side carries half of its coil's length
      }
      R /= 3;                                                                          // three phases
      // iron loss coefficients from the field at the rated point (static |B| taken as the peak value)
      const m = this.m, A = this.A, dmap = this.dmap; let khB = 0, keB = 0, mFe = 0;
      for (let e = 0; e < m.nt; e++) {
        if (this.kind[e] !== 1) continue; const f = this.R.faces[m.reg[e]], mp = FS.magProps(f.mat);
        for (let q = 0; q < QPN; q++) { let ax = 0, ay = 0; for (let k = 0; k < 6; k++) { const jj = (e * 6 + k) * QPN + q, a = A[dmap[m.conn[6 * e + k]]]; ax += m.dNx[jj] * a; ay += m.dNy[jj] * a; }
          const B2 = ax * ax + ay * ay, mass = this.rho[e] * m.wdet[e * QPN + q] * c.L; khB += (mp.kh || 0.02) * B2 * mass; keB += (mp.ke || 1e-4) * B2 * mass; mFe += mass; }
      }
      const loss = (n, T) => {                                                        // n rpm, T N m -> { eta, id, iq, Pcu, Pfe } or null if not reachable
        const we = p * n * 2 * Math.PI / 60, f = p * n / 60, iq = T / Kt; let id = 0;
        if (we > 0) { const lim = (Vmax - R * Math.hypot(id, iq)) / we, need = Math.hypot(psi, Ls * iq); if (need > lim) { if (!(Ls > 0) || lim <= Ls * iq) return null; id = (Math.sqrt(lim * lim - (Ls * iq) ** 2) - psi) / Ls; } }
        const Iph = Math.hypot(id, iq); if (Iph > Imax) return null;
        const Pcu = 1.5 * R * Iph * Iph, Pfe = khB * f + keB * f * f, Pout = T * n * 2 * Math.PI / 60, Pm = (+c.mech || 0) * Pout;
        return { eta: Pout > 0 ? Pout / (Pout + Pcu + Pfe + Pm) : 0, id, iq, Pcu, Pfe };
      };
      const Tmax = Kt * Imax, nmax = +c.nmax || 6000, NN = 60, NT = 40, map = [];
      for (let a = 0; a <= NT; a++) { const row = []; for (let b = 0; b <= NN; b++) { const r = loss(nmax * b / NN, Tmax * a / NT); row.push(r ? r.eta : NaN); } map.push(row); }
      const env = []; for (let b = 0; b <= NN; b++) { let lo = 0, hi = Tmax; for (let k = 0; k < 40; k++) { const mid = 0.5 * (lo + hi); if (loss(nmax * b / NN, mid)) lo = mid; else hi = mid; } env.push(lo); }
      return (this._motor = { p, psi, Ls, Kt, Ke, R, I, Imax, Vmax, Tmax, nmax, NN, NT, map, env, khB, keB, mFe, rated: this.Tnow, cogging: this.T0, loss, nBase: env.findIndex((t) => t < 0.99 * Tmax) * nmax / NN });
    }
  }
  function norm(v) { let s = 0; for (let i = 0; i < v.length; i++) s += v[i] * v[i]; return Math.sqrt(s); }
  if (FS.Solver) { MagSolver.prototype.locator = FS.Solver.prototype.locator; MagSolver.prototype.locate = FS.Solver.prototype.locate; }
  FS.MagSolver = MagSolver;
  FS.MU0 = MU0;

  /* ---------------- template: 12-slot / 10-pole surface-PM motor ---------------- */
  FS.motorSPM = function (o) {
    o = Object.assign({ Q: 12, P: 10, Rso: 50, Rsi: 27.5, gap: 1, hm: 3, Rsh: 8, hs: 14, open: 2, tooth: 6.5, pole: 0.8, turns: 12, I: 25, L: 50 }, o || {});
    const mm = 1e-3, sk = FS.newSketch({ system: "mm", over: {} }), A = (r, t) => [r * Math.cos(t) * mm, r * Math.sin(t) * mm];
    sk.regionDefaults.outer = FS.matCopy(FS.matById("air")); sk.regionDefaults.inner = FS.matCopy(FS.matById("air"));
    const Q = o.Q, ts = 2 * Math.PI / Q, Rsi = o.Rsi, Rso = o.Rso, r1 = Rsi + 1, r2 = Rsi + o.hs;
    // slots: opening of width "open" at the bore, parallel-sided teeth of width "tooth"
    const dO = Math.asin(o.open / 2 / Rsi), slotHalf = (r) => ts / 2 - Math.asin(o.tooth / 2 / r);
    const add = (a, b) => sk.add(new FS.Line(a, b));
    const role = [];
    for (let k = 0; k < Q; k++) {
      const t = k * ts, p1 = A(Rsi, t - dO), p2 = A(r1, t - dO * Rsi / r1), p3 = A(r1, t - slotHalf(r1)), p4 = A(r2, t - slotHalf(r2)), p5 = A(r2, t + slotHalf(r2)), p6 = A(r1, t + slotHalf(r1)), p7 = A(r1, t + dO * Rsi / r1), p8 = A(Rsi, t + dO);
      add(p1, p2); add(p2, p3); add(p3, p4); sk.add(new FS.Arc([0, 0], r2 * mm, t - slotHalf(r2), 2 * slotHalf(r2))); add(p5, p6); add(p6, p7); add(p7, p8);
      add(A(Rsi, t), A(r2, t));                                                         // splits the slot into two coil sides
      sk.add(new FS.Arc([0, 0], Rsi * mm, t - dO, dO)); sk.add(new FS.Arc([0, 0], Rsi * mm, t, dO));   // slot mouth (two halves)
      sk.add(new FS.Arc([0, 0], Rsi * mm, t + dO, ts - 2 * dO));                         // tooth tip to the next slot
      void p4; void p5;
    }
    sk.add(new FS.Circle([0, 0], Rso * mm));
    // rotor: magnets on a steel yoke, a shaft
    const Rm = Rsi - o.gap, Rr = Rm - o.hm, P = o.P, tp = 2 * Math.PI / P, pa = o.pole * tp / 2;
    for (let k = 0; k < P; k++) {
      const t = k * tp; add(A(Rr, t - pa), A(Rm, t - pa)); add(A(Rr, t + pa), A(Rm, t + pa));
      sk.add(new FS.Arc([0, 0], Rm * mm, t - pa, 2 * pa)); sk.add(new FS.Arc([0, 0], Rm * mm, t + pa, tp - 2 * pa));
    }
    for (let k = 0; k < P; k++) { const t = k * tp; sk.add(new FS.Arc([0, 0], Rr * mm, t - pa, 2 * pa)); sk.add(new FS.Arc([0, 0], Rr * mm, t + pa, tp - 2 * pa)); }   // yoke surface, split at the magnet corners
    sk.add(new FS.Circle([0, 0], o.Rsh * mm));
    const rg = (pt, mat, extra) => sk.regions.push(Object.assign({ seed: pt, mat: FS.matCopy(FS.matById(mat)), q: 0 }, extra || {}));
    rg(A((Rsi + Rso) / 2 + 6, ts / 2), "m270", { label: "Stator (M270-35A)" });
    rg(A((o.Rsh + Rr) / 2, 0.1), "m270", { label: "Rotor yoke" });
    rg(A(o.Rsh / 2, 0.3), "steel", { label: "Shaft" });
    for (let k = 0; k < P; k++) rg(A(Rr + o.hm / 2, k * tp), "ndfeb", { mag: { role: "magnet", dir: "radial", sign: k % 2 ? -1 : 1 } });
    // 12/10 double-layer concentrated winding: tooth k carries a coil of phase/sign below (A, -A, -B, B, C, -C, -A, A, B, -B, -C, C)
    const pat = [["A", 1], ["A", -1], ["B", -1], ["B", 1], ["C", 1], ["C", -1], ["A", -1], ["A", 1], ["B", 1], ["B", -1], ["C", -1], ["C", 1]];
    const rmid = (r1 + r2) / 2;
    for (let k = 0; k < Q; k++) {
      // tooth k lies between slot k and slot k+1: its coil's sides are the right half of slot k and the left half of slot k+1
      const [ph, sg] = pat[k % pat.length];
      rg(A(rmid, k * ts + slotHalf(rmid) / 2), "cu", { mag: { role: "coil", phase: ph, sign: sg, turns: o.turns } });
      rg(A(rmid, (k + 1) * ts - slotHalf(rmid) / 2), "cu", { mag: { role: "coil", phase: ph, sign: -sg, turns: o.turns } });
    }
    Object.assign(sk.physics, { solveFlow: false, solveHeat: false, h: 2.5 * mm, showField: "bmag",
      mag: { on: true, L: o.L * mm, I: o.I, mode: "q", gap: [(Rm + 0.25 * o.gap) * mm, (Rsi - 0.25 * o.gap) * mm], center: [0, 0], poles: P, slots: Q, turns: o.turns, Vdc: 48, Imax: 2 * o.I, nmax: 6000, fill: 0.45, Tcu: 80, mech: 0.005 } });
    sk.mesh.zones.push({ type: "circle", c: [0, 0], r: (Rsi + 1.5) * mm, h: 0.9 * mm });
    for (const e of sk.entities) if ((e.kind === "arc" || e.kind === "circle") && (Math.abs(e.r - Rm * mm) < 1e-9 || Math.abs(e.r - Rsi * mm) < 1e-9)) e.h = 0.35 * mm;
    return sk;
  };
  FS.MOTORS = [{ name: "Surface-PM motor 12 slots / 10 poles", about: "Brushless motor (drones, e-bikes, servos): 100 mm stator, 50 mm stack, NdFeB magnets, 12 turns per coil, 25 A, 48 V. Shows flux lines and |B|; Motor gives torque, constants, losses and the efficiency map.", make: () => FS.motorSPM() }];
})(FS);
