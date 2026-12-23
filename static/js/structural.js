/* Copyright (c) 2026 Ryan Liu. All rights reserved. Multiphysics Studio Student - proprietary; see LICENSE.md.
   Copying, redistributing or reselling this file or the app is prohibited without written permission. */
/* structural.js - linear-elastic structural analysis (static) for Multiphysics Studio Student.
   Quadratic (P2) triangles on the app's mesh, isoparametric (curved edges exact), 7-point quadrature:
   - plane stress (thin plates, with a thickness), plane strain (long parts, dams, tunnels) or axisymmetric
     about the x axis (y = r: shafts, pressure vessels, discs)
   - supports: fixed, roller (slides along the edge), prescribed displacement; loads: pressure (normal, positive
     pushes on the surface), traction vector, total force spread over an edge, gravity (self weight)
   - solved with the sparse direct LU of sparse.js; stresses recovered by an L2 projection per element and
     averaged at the nodes; von Mises, principal stresses, safety factor against yield; reactions at supports.
   Mechanical properties (Young's modulus E, Poisson's ratio nu, yield / strength sy) for the material library
   are typical handbook values for the named grade; a custom material can carry its own E, nu and sy. */
var FS = (typeof FS !== "undefined") ? FS : {};
(function (FS) {
  "use strict";
  // id: [E (Pa), nu, yield or strength (Pa)]
  FS.MECH = {
    al: [69e9, 0.33, 35e6], al6061: [68.9e9, 0.33, 276e6], al2024: [73.1e9, 0.33, 345e6], cu: [117e9, 0.34, 70e6], brass: [100e9, 0.34, 150e6], bronze: [110e9, 0.33, 250e6],
    fe: [211e9, 0.29, 100e6], steel1010: [200e9, 0.29, 305e6], steel: [200e9, 0.29, 250e6], ss304: [193e9, 0.29, 215e6], ss316: [193e9, 0.30, 205e6],
    ti: [105e9, 0.37, 275e6], ti64: [113.8e9, 0.342, 880e6], ni: [200e9, 0.31, 148e6], inconel: [214e9, 0.29, 850e6], au: [79e9, 0.42, 100e6], ag: [83e9, 0.37, 55e6],
    pb: [16e9, 0.44, 8e6], zn: [108e9, 0.25, 100e6], sn: [50e9, 0.36, 12e6], mg: [45e9, 0.29, 90e6], w: [411e9, 0.28, 750e6], mo: [329e9, 0.31, 550e6], pt: [168e9, 0.38, 50e6], sac305: [51e9, 0.36, 40e6],
    rubber: [5e6, 0.49, 15e6], ptfe: [0.5e9, 0.46, 12e6], nylon: [2.8e9, 0.39, 80e6], pc: [2.4e9, 0.37, 62e6], pmma: [3.0e9, 0.37, 70e6], abs: [2.3e9, 0.35, 40e6], hdpe: [1.0e9, 0.42, 25e6],
    m270: [200e9, 0.3, 450e6], ndfeb: [160e9, 0.24, 80e6], ferrite: [150e9, 0.28, 30e6], pvc: [3.0e9, 0.38, 50e6], epoxy: [3.0e9, 0.35, 60e6], fr4: [20e9, 0.12, 300e6], glass: [70e9, 0.22, 50e6], concrete: [30e9, 0.2, 3e6], brick: [15e9, 0.2, 3e6], wood: [10e9, 0.3, 40e6],
  };
  FS.mechProps = function (m) {
    if (!m) return null;
    if (+m.E > 0) return { E: +m.E, nu: +m.nu || 0.3, sy: +m.sy || NaN, rho: +m.rho || 0 };
    const t = FS.MECH[m.id] || FS.MECH[(m.id || "").replace(/^my-.*/, "")];
    if (!t) return null;
    return { E: t[0], nu: t[1], sy: t[2], rho: +m.rho || (FS.matProps ? FS.matProps(m).rho : 0) };
  };
  const QPN = 7;
  const yieldNow = () => new Promise((r) => (typeof setImmediate !== "undefined" ? setImmediate(r) : setTimeout(r, 0)));

  class StructSolver {
    constructor(mesh, sk, log) {
      this.m = mesh; this.sk = sk; this.log = log || (() => {});
      const ph = sk.physics, c = this.c = Object.assign({ model: "stress", thickness: 0.01, gravity: false }, ph.struct || {});
      this.structural = true; this.flow = false; this.heat = false; this.info = {}; this.warnings = []; this.nframes = 1;
      this.model = c.model === "strain" ? "strain" : c.model === "axisym" ? "axisym" : "stress";
      this.t = this.model === "stress" ? Math.max(+c.thickness || 0.01, 1e-9) : 1;
    }
    build() {
      const m = this.m, sk = this.sk; let R = null; try { R = FS.regions(sk); } catch (e) { R = null; }
      const solid = new Int8Array(m.nt), Ee = new Float64Array(m.nt), nue = new Float64Array(m.nt), sye = new Float64Array(m.nt), rhoe = new Float64Array(m.nt);
      let n = 0; const missing = new Set();
      for (let e = 0; e < m.nt; e++) {
        const f = R ? R.faces[m.reg[e]] : null; if (!f || f.kind !== "solid") continue;
        const p = FS.mechProps(f.mat); if (!p) { missing.add(f.mat.name); continue; }
        solid[e] = 1; Ee[e] = p.E; nue[e] = p.nu; sye[e] = p.sy; rhoe[e] = p.rho; n++;
      }
      if (missing.size) throw new Error(`No elastic properties for ${Array.from(missing).join(", ")}: choose a library metal, polymer or ceramic, or enter E, ν and the yield strength in Material properties`);
      if (!n) throw new Error("No solid area to analyse: structural analysis needs a solid area (tap inside an area in Setup and choose a material)");
      Object.assign(this, { solid, Ee, nue, sye, rhoe, R });
      // node -> dof map (only nodes of solid elements)
      const dmap = new Int32Array(m.n2).fill(-1); let nd = 0;
      for (let e = 0; e < m.nt; e++) if (solid[e]) for (let k = 0; k < 6; k++) { const v = m.conn[6 * e + k]; if (dmap[v] < 0) dmap[v] = nd++; }
      this.dmap = dmap; this.nn = nd; this.ndof = 2 * nd;
    }
    /* constitutive matrix (3x3 planar, 4x4 axisymmetric: rr, zz/xx, rz/xy, theta) */
    Dmat(E, nu) {
      if (this.model === "stress") { const k = E / (1 - nu * nu); return [k, k * nu, 0, k * nu, k, 0, 0, 0, k * (1 - nu) / 2]; }
      const k = E / ((1 + nu) * (1 - 2 * nu));
      if (this.model === "strain") return [k * (1 - nu), k * nu, 0, k * nu, k * (1 - nu), 0, 0, 0, k * (1 - 2 * nu) / 2];
      // axisymmetric: strains (exx, eyy(=err), gxy, ett), x = axial, y = radius
      return [k * (1 - nu), k * nu, 0, k * nu, k * nu, k * (1 - nu), 0, k * nu, 0, 0, k * (1 - 2 * nu) / 2, 0, k * nu, k * nu, 0, k * (1 - nu)];
    }
    /* B matrix rows at quadrature point q of element e: returns { B: Float64Array(ns*12), w, r } */
    Bq(e, q, B) {
      const m = this.m, axi = this.model === "axisym", ns = axi ? 4 : 3; B.fill(0);
      let r = 0; const N = FS.p2(FS.QP[q][0], FS.QP[q][1])[0];
      if (axi) for (let k = 0; k < 6; k++) r += N[k] * m.X[2 * m.conn[6 * e + k] + 1];
      for (let k = 0; k < 6; k++) {
        const jj = (e * 6 + k) * QPN + q, dx = m.dNx[jj], dy = m.dNy[jj];
        B[0 * 12 + 2 * k] = dx; B[1 * 12 + 2 * k + 1] = dy; B[2 * 12 + 2 * k] = dy; B[2 * 12 + 2 * k + 1] = dx;
        if (axi) B[3 * 12 + 2 * k + 1] = N[k] / Math.max(Math.abs(r), 1e-12);            // hoop strain = u_r / r
      }
      void ns;
      return { w: m.wdet[e * QPN + q] * (axi ? Math.abs(r) : this.t), r, N };
    }
    async solve() {
      const t0 = Date.now(); this.build();
      const m = this.m, sk = this.sk, nd = this.nn, n = 2 * nd, dmap = this.dmap, axi = this.model === "axisym", ns = axi ? 4 : 3;
      this.log(`structural (${{ stress: "plane stress, thickness " + this.t + " m", strain: "plane strain", axisym: "axisymmetric" }[this.model]}): ${n} unknowns`);
      // sparsity: dofs of nodes that share an element
      const adj = Array.from({ length: nd }, () => new Set());
      for (let e = 0; e < m.nt; e++) if (this.solid[e]) for (let a = 0; a < 6; a++) for (let b = 0; b < 6; b++) adj[dmap[m.conn[6 * e + a]]].add(dmap[m.conn[6 * e + b]]);
      const Ap = new Int32Array(n + 1), rowsOf = []; let nnz = 0;
      for (let c = 0; c < n; c++) { const rows = []; for (const j of adj[c >> 1]) rows.push(2 * j, 2 * j + 1); rows.sort((a, b) => a - b); rowsOf.push(rows); Ap[c] = nnz; nnz += rows.length; }
      Ap[n] = nnz; const Ai = new Int32Array(nnz), Ax = new Float64Array(nnz); { let k = 0; for (const rows of rowsOf) for (const r of rows) Ai[k++] = r; }
      const find = (r, c) => { let lo = Ap[c], hi = Ap[c + 1] - 1; while (lo <= hi) { const mid = (lo + hi) >> 1; if (Ai[mid] < r) lo = mid + 1; else if (Ai[mid] > r) hi = mid - 1; else return mid; } return -1; };
      const b = new Float64Array(n), B = new Float64Array(4 * 12), DB = new Float64Array(4 * 12), Ke = new Float64Array(144), ed = new Int32Array(12);
      const g = +sk.physics.g || 9.81, gd = sk.physics.gdir || [0, -1], grav = !!this.c.gravity;
      for (let e = 0; e < m.nt; e++) {
        if (!this.solid[e]) continue;
        const D = this.Dmat(this.Ee[e], this.nue[e]); Ke.fill(0);
        for (let k = 0; k < 6; k++) { const d = dmap[m.conn[6 * e + k]]; ed[2 * k] = 2 * d; ed[2 * k + 1] = 2 * d + 1; }
        for (let q = 0; q < QPN; q++) {
          const { w, N } = this.Bq(e, q, B);
          for (let i = 0; i < ns; i++) for (let j = 0; j < 12; j++) { let s = 0; for (let k = 0; k < ns; k++) s += D[i * ns + k] * B[k * 12 + j]; DB[i * 12 + j] = s; }
          for (let i = 0; i < 12; i++) for (let j = 0; j < 12; j++) { let s = 0; for (let k = 0; k < ns; k++) s += B[k * 12 + i] * DB[k * 12 + j]; Ke[i * 12 + j] += s * w; }
          if (grav) for (let k = 0; k < 6; k++) { b[ed[2 * k]] += this.rhoe[e] * g * gd[0] * N[k] * w; b[ed[2 * k + 1]] += this.rhoe[e] * g * gd[1] * N[k] * w; }
        }
        for (let i = 0; i < 12; i++) for (let j = 0; j < 12; j++) Ax[find(ed[i], ed[j])] += Ke[i * 12 + j];
      }
      this.Kx = Ax.slice();                                               // unconstrained stiffness, for the reactions
      // boundary conditions per edge (mesh boundary edges and interfaces next to a solid)
      const ents = new Map(sk.entities.map((e) => [e.id, e])), edges = [];
      for (let bb = 0; bb < m.nb; bb++) edges.push([m.bNodes[3 * bb], m.bNodes[3 * bb + 1], m.bNodes[3 * bb + 2], m.bTag[bb], m.bElem[bb]]);
      for (const ie of m.ifaceEdges || []) if (ie.a != null) edges.push([ie.a, ie.m, ie.b, ie.ent, -1]);
      const G = [-Math.sqrt(0.6), 0, Math.sqrt(0.6)], GW = [5 / 9, 8 / 9, 5 / 9], fixed = new Map();
      let maxDiag = 0; for (let i = 0; i < n; i++) maxDiag = Math.max(maxDiag, Ax[find(i, i)]);
      const pen = 1e8 * maxDiag;
      const edgeLen = new Map();
      for (const [a, mm, c, ent] of edges) {
        const E = ents.get(ent); if (!E || dmap[a] < 0 || dmap[c] < 0 || dmap[mm] < 0) continue;
        const L = Math.hypot(m.X[2 * c] - m.X[2 * a], m.X[2 * c + 1] - m.X[2 * a + 1]) * (axi ? 2 * Math.PI * Math.abs(m.X[2 * mm + 1]) : this.t);
        edgeLen.set(ent, (edgeLen.get(ent) || 0) + L);
      }
      let nSup = 0;
      for (const [a, mm, c, ent] of edges) {
        const E = ents.get(ent); if (!E) continue; const bc = E.bc, onAxis = axi && Math.abs(m.X[2 * a + 1]) < 1e-12 && Math.abs(m.X[2 * c + 1]) < 1e-12;
        const type = onAxis ? "roller" : bc.sbc || "free", val = bc.sval || [0, 0];
        const nds = [a, mm, c]; if (nds.some((v) => dmap[v] < 0)) continue;
        if (type === "fixed" || type === "disp") { for (const v of nds) { const d = dmap[v]; fixed.set(2 * d, type === "disp" ? +val[0] || 0 : 0); fixed.set(2 * d + 1, type === "disp" ? +val[1] || 0 : 0); } nSup++; continue; }
        // edge geometry at the Gauss points (quadratic edge)
        for (let gq = 0; gq < 3; gq++) {
          const s = G[gq], Nl = [0.5 * s * (s - 1), 1 - s * s, 0.5 * s * (s + 1)], dN = [s - 0.5, -2 * s, s + 0.5];
          let x = 0, y = 0, tx = 0, ty = 0; for (let k = 0; k < 3; k++) { x += Nl[k] * m.X[2 * nds[k]]; y += Nl[k] * m.X[2 * nds[k] + 1]; tx += dN[k] * m.X[2 * nds[k]]; ty += dN[k] * m.X[2 * nds[k] + 1]; }
          const jac = Math.hypot(tx, ty), w = GW[gq] * jac * (axi ? Math.abs(y) : this.t);
          let nx = ty / jac, ny = -tx / jac;                                 // a normal; orient it out of the solid
          const ce = this.outwardCheck(x, y, nx, ny); if (ce < 0) { nx = -nx; ny = -ny; }
          let fx = 0, fy = 0;
          if (type === "pressure") { fx = -(+val[0] || 0) * nx; fy = -(+val[0] || 0) * ny; }
          else if (type === "traction") { fx = +val[0] || 0; fy = +val[1] || 0; }
          else if (type === "force") { const Lt = edgeLen.get(ent) || 1; fx = (+val[0] || 0) / Lt; fy = (+val[1] || 0) / Lt; }
          if (type === "roller") { for (let k = 0; k < 3; k++) { const d = dmap[nds[k]]; const wk = Nl[k] * GW[gq] * jac; Ax[find(2 * d, 2 * d)] += pen * wk * nx * nx; Ax[find(2 * d, 2 * d + 1)] += pen * wk * nx * ny; Ax[find(2 * d + 1, 2 * d)] += pen * wk * nx * ny; Ax[find(2 * d + 1, 2 * d + 1)] += pen * wk * ny * ny; } continue; }
          for (let k = 0; k < 3; k++) { const d = dmap[nds[k]]; b[2 * d] += Nl[k] * fx * w; b[2 * d + 1] += Nl[k] * fy * w; }
        }
        if (type === "roller" && !onAxis) nSup++;
      }
      if (!nSup) throw new Error("The part is not held: give at least one edge a Fixed or Roller support (Setup → tap an edge)");
      this.fext = b.slice();
      // Dirichlet rows
      for (const [i, v] of fixed) { for (let c2 = 0; c2 < n; c2++) void c2; b[i] = v; }
      const isFix = new Uint8Array(n); for (const i of fixed.keys()) isFix[i] = 1;
      for (let c2 = 0; c2 < n; c2++) for (let k = Ap[c2]; k < Ap[c2 + 1]; k++) if (isFix[Ai[k]]) Ax[k] = Ai[k] === c2 ? 1 : 0;
      // ordering: nested dissection of the node graph
      const adjN = Array.from({ length: m.n2 }, () => []);
      for (let e = 0; e < m.nt; e++) if (this.solid[e]) for (let a = 0; a < 6; a++) for (let c2 = 0; c2 < 6; c2++) if (a !== c2) adjN[m.conn[6 * e + a]].push(m.conn[6 * e + c2]);
      const order = FS.nestedDissection(m.X, adjN.map((x) => Int32Array.from(new Set(x))), 4), q = [];
      for (const v of order) if (dmap[v] >= 0) q.push(2 * dmap[v], 2 * dmap[v] + 1);
      const A = { n, p: Ap, i: Ai, x: Ax }; await yieldNow();
      const F = FS.luFactor(A, Int32Array.from(q), 0.001);
      const u = FS.luSolveRefined(A, F, b);
      this.Ap = Ap; this.Ai = Ai; this.u = u; this.isFix = isFix; this.cache = {};
      this.info = { time: (Date.now() - t0) / 1000, ndof: n, model: this.model, supports: nSup };
      this.log(`  solved in ${this.info.time.toFixed(2)} s`);
      if (this.onProgress) this.onProgress({ f: 1, phase: "steady", elapsed: this.info.time, eta: 0 });
      return u;
    }
    /* +1 if the normal (nx, ny) at boundary point (x, y) points out of the solid, else -1 */
    outwardCheck(x, y, nx, ny) {
      // which side of the edge is solid: look a little way to both sides (a point very close to the edge can miss every
      // triangle, so step further out until exactly one side is found inside the solid)
      const h = 1e-6 * Math.max(1e-6, this.sk.scale ? this.sk.scale() : 1);
      for (const k of [50, 400, 3000]) { const a = this.locate(x - nx * h * k, y - ny * h * k), b = this.locate(x + nx * h * k, y + ny * h * k), ai = !!(a && this.solid[a[0]]), bi = !!(b && this.solid[b[0]]); if (ai !== bi) return ai ? 1 : -1; }
      return 1;
    }
    /* stresses: L2 projection to the element's vertices, averaged at the nodes */
    stressNodes() {
      if (this._sn) return this._sn;
      const m = this.m, axi = this.model === "axisym", ns = axi ? 4 : 3, nv = m.n2, S = new Float64Array(4 * nv), W = new Float64Array(nv), B = new Float64Array(4 * 12), dmap = this.dmap, u = this.u;
      for (let e = 0; e < m.nt; e++) {
        if (!this.solid[e]) continue;
        const D = this.Dmat(this.Ee[e], this.nue[e]), rhs = [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]; let A = 0;
        const ue = new Float64Array(12); for (let k = 0; k < 6; k++) { const d = dmap[m.conn[6 * e + k]]; ue[2 * k] = u[2 * d]; ue[2 * k + 1] = u[2 * d + 1]; }
        for (let q = 0; q < QPN; q++) {
          this.Bq(e, q, B); const w = m.wdet[e * QPN + q], L = [1 - FS.QP[q][0] - FS.QP[q][1], FS.QP[q][0], FS.QP[q][1]];
          const eps = [0, 0, 0, 0]; for (let i = 0; i < ns; i++) { let s = 0; for (let j = 0; j < 12; j++) s += B[i * 12 + j] * ue[j]; eps[i] = s; }
          const sig = [0, 0, 0, 0]; for (let i = 0; i < ns; i++) { let s = 0; for (let k = 0; k < ns; k++) s += D[i * ns + k] * eps[k]; sig[i] = s; }
          if (this.model === "strain") sig[3] = this.nue[e] * (sig[0] + sig[1]);                  // sigma_z in plane strain
          for (let v = 0; v < 3; v++) for (let c = 0; c < 4; c++) rhs[v][c] += w * L[v] * sig[c];
          A += w;
        }
        // inverse of the P1 mass matrix (A/12)[[2,1,1],[1,2,1],[1,1,2]] is (3/A)[[3,-1,-1],[-1,3,-1],[-1,-1,3]]
        for (let v = 0; v < 3; v++) {
          const node = m.conn[6 * e + v];
          for (let c = 0; c < 4; c++) { const val = (3 / A) * (3 * rhs[v][c] - rhs[(v + 1) % 3][c] - rhs[(v + 2) % 3][c]); S[4 * node + c] += A * val; }
          W[node] += A;
        }
      }
      for (let v = 0; v < nv; v++) if (W[v] > 0) for (let c = 0; c < 4; c++) S[4 * v + c] /= W[v];
      for (let e = 0; e < m.nt; e++) if (this.solid[e]) for (let k = 0; k < 3; k++) { const a = m.conn[6 * e + k], bq = m.conn[6 * e + (k + 1) % 3], mid = m.conn[6 * e + 3 + k]; for (let c = 0; c < 4; c++) S[4 * mid + c] = 0.5 * (S[4 * a + c] + S[4 * bq + c]); W[mid] = 1; }
      this._sn = { S, W }; return this._sn;
    }
    field(name) {
      if (!this.cache) this.cache = {};
      if (this.cache[name]) return this.cache[name];
      const m = this.m, out = new Float64Array(m.n2).fill(NaN), dmap = this.dmap, u = this.u;
      if (name === "ux" || name === "uy" || name === "disp") { for (let v = 0; v < m.n2; v++) { const d = dmap[v]; if (d < 0) continue; const a = u[2 * d], b = u[2 * d + 1]; out[v] = name === "ux" ? a : name === "uy" ? b : Math.hypot(a, b); } }
      else {
        const { S, W } = this.stressNodes(), axi = this.model === "axisym", strain = this.model === "strain";
        const syN = this.nodeYield || (this.nodeYield = (() => { const y = new Float64Array(m.n2).fill(Infinity); for (let e = 0; e < m.nt; e++) if (this.solid[e]) for (let k = 0; k < 6; k++) { const v = m.conn[6 * e + k]; y[v] = Math.min(y[v], this.sye[e] || Infinity); } return y; })());
        for (let v = 0; v < m.n2; v++) {
          if (!(W[v] > 0)) continue;
          const sx = S[4 * v], sy = S[4 * v + 1], txy = S[4 * v + 2], sz = (axi || strain) ? S[4 * v + 3] : 0;
          const c = (sx + sy) / 2, R = Math.hypot((sx - sy) / 2, txy), s1 = c + R, s2 = c - R;
          const vm = Math.sqrt(0.5 * ((sx - sy) ** 2 + (sy - sz) ** 2 + (sz - sx) ** 2) + 3 * txy * txy);
          out[v] = name === "sxx" ? sx : name === "syy" ? sy : name === "sxy" ? txy : name === "stt" ? sz : name === "s1" ? s1 : name === "s2" ? s2 : name === "vm" ? vm : name === "sf" ? Math.min(10, syN[v] / Math.max(vm, 1e-30)) : NaN;
        }
      }
      return (this.cache[name] = out);
    }
    evaluate(x, y, name) {
      const loc = this.locate(x, y); if (!loc) return NaN;
      const [e, xi, eta] = loc; if (!this.solid[e]) return NaN;
      const f = this.field(name), N = FS.p2(xi, eta)[0]; let s = 0; for (let k = 0; k < 6; k++) s += N[k] * f[this.m.conn[6 * e + k]];
      return s;
    }
    elemAt(x, y) { const l = this.locate(x, y); return l ? l[0] : -1; }
    /* reaction force at the supports on entity eid: K u - f_ext at the held nodes (N per thickness... total N) */
    force(eid) {
      const m = this.m, dmap = this.dmap, n = this.ndof, Ku = new Float64Array(n), Ap = this.Ap, Ai = this.Ai, Kx = this.Kx, u = this.u;
      for (let c = 0; c < n; c++) for (let k = Ap[c]; k < Ap[c + 1]; k++) Ku[Ai[k]] += Kx[k] * u[c];
      const nodes = new Set(); for (let b = 0; b < m.nb; b++) if (m.bTag[b] === eid) for (let k = 0; k < 3; k++) nodes.add(m.bNodes[3 * b + k]);
      let fx = 0, fy = 0; for (const v of nodes) { const d = dmap[v]; if (d < 0) continue; fx += Ku[2 * d] - this.fext[2 * d]; fy += Ku[2 * d + 1] - this.fext[2 * d + 1]; }
      const k = this.model === "axisym" ? 2 * Math.PI : 1; return [fx * k, fy * k];
    }
    heatIn() { return 0; }
    diagnostics() {
      const vm = this.field("vm"), dsp = this.field("disp"), sf = this.field("sf"); let mv = 0, md = 0, ms = Infinity, at = null;
      for (let v = 0; v < this.m.n2; v++) { if (vm[v] > mv) { mv = vm[v]; at = [this.m.X[2 * v], this.m.X[2 * v + 1]]; } if (dsp[v] > md) md = dsp[v]; if (sf[v] < ms) ms = sf[v]; }
      return { structural: true, vmMax: mv, vmAt: at, dispMax: md, sfMin: ms, netOutflow: 0, inflow: 0, energyRel: null, heatPer: {} };
    }
    /* deformed outline: every boundary edge of the solid moved by the displacement times "scale" */
    deformedEdges(scale) {
      const m = this.m, dmap = this.dmap, u = this.u, out = [];
      const P = (v) => { const d = dmap[v]; return [m.X[2 * v] + (d >= 0 ? scale * u[2 * d] : 0), m.X[2 * v + 1] + (d >= 0 ? scale * u[2 * d + 1] : 0)]; };
      for (let b = 0; b < m.nb; b++) { if (!this.solid[m.bElem[b]]) continue; out.push([P(m.bNodes[3 * b]), P(m.bNodes[3 * b + 1]), P(m.bNodes[3 * b + 2])]); }
      for (const ie of m.ifaceEdges || []) if (ie.a != null && dmap[ie.a] >= 0 && dmap[ie.b] >= 0) out.push([P(ie.a), P(ie.m), P(ie.b)]);
      return out;
    }
    autoScale() { const d = this.diagnostics().dispMax, [lo, hi] = this.sk.bbox(), L = Math.max(hi[0] - lo[0], hi[1] - lo[1]); if (!(d > 0)) return 1; const raw = 0.08 * L / d, p = Math.pow(10, Math.floor(Math.log10(raw))), k = raw / p; return (k < 2 ? 1 : k < 5 ? 2 : 5) * p; }
  }
  if (FS.Solver) { StructSolver.prototype.locator = FS.Solver.prototype.locator; StructSolver.prototype.locate = FS.Solver.prototype.locate; }
  FS.StructSolver = StructSolver;

  /* ---------------- examples ---------------- */
  const mm = 1e-3;
  const sbase = (mat) => { const sk = FS.newSketch({ system: "mm", over: {} }); sk.regionDefaults.outer = FS.matCopy(FS.matById(mat)); sk.regionDefaults.inner = FS.matCopy(FS.matById("void")); return sk; };
  const P = (sk, pts) => { const out = []; for (let i = 0; i < pts.length; i++) out.push(sk.add(new FS.Line(pts[i].map((v) => v * mm), pts[(i + 1) % pts.length].map((v) => v * mm)))); return out; };
  const near = (a, b) => Math.abs(a[0] - b[0] * mm) < 1e-9 && Math.abs(a[1] - b[1] * mm) < 1e-9;
  const E_ = (sk, a, b) => sk.entities.find((e) => e.kind === "line" && ((near(e.p0, a) && near(e.p1, b)) || (near(e.p0, b) && near(e.p1, a))));
  const sup = (e, t, v) => { e.bc.sbc = t; e.bc.sval = v || [0, 0]; return e; };
  const setS = (sk, o, h) => { sk.physics.struct = Object.assign({ on: true, model: "stress", thickness: 0.01, gravity: false }, o); sk.physics.h = h; sk.physics.showField = "vm"; sk.physics.solveFlow = false; sk.physics.solveHeat = false; return sk; };
  /* 1. cantilever beam: 500 x 50 mm steel, 10 mm thick, 1.5 kN at the free end (beam theory: 180 MPa at the root) */
  FS.stCantilever = function () {
    const sk = sbase("steel"); P(sk, [[0, -25], [500, -25], [500, 25], [0, 25]]);
    sup(E_(sk, [0, 25], [0, -25]), "fixed"); sup(E_(sk, [500, -25], [500, 25]), "force", [0, -1500]);
    return setS(sk, { thickness: 0.01 }, 6 * mm);
  };
  /* 2. plate with a central hole in tension (quarter model, symmetry rollers): 100 mm wide, 20 mm hole, 50 MPa */
  FS.stPlateHole = function () {
    const sk = sbase("al6061"), a = 10;
    P(sk, [[a, 0], [200, 0], [200, 50], [0, 50], [0, a]]); sk.entities.pop();                  // open polyline; the hole arc closes it
    const arc = sk.add(new FS.Arc([0, 0], a * mm, Math.PI / 2, -Math.PI / 2)); arc.h = a * mm / 12;
    sup(E_(sk, [a, 0], [200, 0]), "roller"); sup(E_(sk, [0, 50], [0, a]), "roller"); sup(E_(sk, [200, 0], [200, 50]), "traction", [50e6, 0]);
    sk.mesh.zones.push({ type: "circle", c: [0, 0], r: 4 * a * mm, h: a * mm / 6 });
    return setS(sk, { thickness: 0.005 }, 6 * mm);
  };
  /* 3. closed pressure vessel, full section (plane strain: a long vessel of rectangular section): 500 x 200 mm cavity
     with 8 mm fillets in every inner corner, 40 mm walls, 1 MPa on every inner face. The pressure is the only load:
     two small lugs at mid-height hold the vessel with the minimum restraint (left lug fixed, right lug held only
     vertically), so the supports carry no force and the vessel expands freely. */
  FS.stVessel = function () {
    const sk = sbase("ss304"), a = 250, h = 100, t = 40, rf = 8, X = a + t, Y = h + t, pw = 10, pl = 15;
    const L_ = (p0, p1) => sk.add(new FS.Line(p0.map((v) => v * mm), p1.map((v) => v * mm)));
    const out = [[-X, Y], [X, Y], [X, pw], [X + pl, pw], [X + pl, -pw], [X, -pw], [X, -Y], [-X, -Y], [-X, -pw], [-X - pl, -pw], [-X - pl, pw], [-X, pw]];
    const oe = out.map((q, i) => L_(q, out[(i + 1) % out.length]));
    const A_ = (cx, cy, s0) => { const e = sk.add(new FS.Arc([cx * mm, cy * mm], rf * mm, s0, -Math.PI / 2)); e.h = 1.5 * mm; return e; };
    const c = a - rf, d = h - rf;
    const inner = [L_([-c, h], [c, h]), A_(c, d, Math.PI / 2), L_([a, d], [a, -d]), A_(c, -d, 0), L_([c, -h], [-c, -h]), A_(-c, -d, -Math.PI / 2), L_([-a, -d], [-a, d]), A_(-c, d, Math.PI)];
    for (const e of inner) sup(e, "pressure", [1e6, 0]);
    sup(oe[9], "fixed"); sup(oe[4], "roller");                          // left lug face fixed; right lug's lower face: no vertical motion
    for (const [cx, cy] of [[c, d], [c, -d], [-c, -d], [-c, d]]) sk.mesh.zones.push({ type: "circle", c: [cx * mm, cy * mm], r: 18 * mm, h: 2 * mm });
    return setS(sk, { model: "strain" }, 5 * mm);
  };
  /* 4. L-bracket with an inner fillet: 6061 aluminium, 5 mm thick, wall mounted, 400 N at the tip */
  FS.stBracket = function () {
    const sk = sbase("al6061"), R = 5;
    const pts = [[0, 0], [120, 0], [120, 20], [20 + R, 20]]; for (let i = 0; i + 1 < pts.length; i++) sk.add(new FS.Line(pts[i].map((v) => v * mm), pts[i + 1].map((v) => v * mm)));
    const f = sk.add(new FS.Arc([(20 + R) * mm, (20 + R) * mm], R * mm, -Math.PI / 2, -Math.PI / 2)); f.h = 0.6 * mm;
    const q = [[20, 20 + R], [20, 120], [0, 120], [0, 0]]; for (let i = 0; i + 1 < q.length; i++) sk.add(new FS.Line(q[i].map((v) => v * mm), q[i + 1].map((v) => v * mm)));
    sup(E_(sk, [0, 120], [0, 0]), "fixed"); sup(E_(sk, [120, 0], [120, 20]), "force", [0, -400]);
    return setS(sk, { thickness: 0.005 }, 4 * mm);
  };
  /* 5. lifting lug: 60 mm wide steel plate, 10 mm thick, welded at the base, 15 kN pulling up through the pin hole */
  FS.stLug = function () {
    const sk = sbase("steel"), r = 12, R = 30;
    sk.add(new FS.Line([-R * mm, 0], [R * mm, 0])); sk.add(new FS.Line([R * mm, 0], [R * mm, 80 * mm])); sk.add(new FS.Arc([0, 80 * mm], R * mm, 0, Math.PI)); sk.add(new FS.Line([-R * mm, 80 * mm], [-R * mm, 0]));
    const up = sk.add(new FS.Arc([0, 80 * mm], r * mm, 0, Math.PI)), lo = sk.add(new FS.Arc([0, 80 * mm], r * mm, Math.PI, Math.PI)); up.h = lo.h = 1 * mm;
    sup(sk.entities[0], "fixed"); sup(up, "force", [0, 15000]);
    return setS(sk, { thickness: 0.01 }, 4 * mm);
  };
  /* 6. stepped shaft with a shoulder fillet in tension (axisymmetric): 30 / 20 mm diameters, 2 mm fillet, 100 MPa in the thin part */
  FS.stShaft = function () {
    const sk = sbase("steel"), rf = 2;
    sk.add(new FS.Line([0, 0], [0, 15 * mm])); sk.add(new FS.Line([0, 15 * mm], [40 * mm, 15 * mm])); sk.add(new FS.Line([40 * mm, 15 * mm], [40 * mm, (10 + rf) * mm]));
    const f = sk.add(new FS.Arc([(40 + rf) * mm, (10 + rf) * mm], rf * mm, Math.PI, Math.PI / 2)); f.h = 0.25 * mm;
    sk.add(new FS.Line([(40 + rf) * mm, 10 * mm], [90 * mm, 10 * mm])); sk.add(new FS.Line([90 * mm, 10 * mm], [90 * mm, 0])); sk.add(new FS.Line([90 * mm, 0], [0, 0]));
    sup(sk.entities[0], "roller"); sup(sk.entities[5], "traction", [100e6, 0]);
    sk.mesh.zones.push({ type: "circle", c: [(40 + rf) * mm, (10 + rf) * mm], r: 6 * mm, h: 0.4 * mm });
    return setS(sk, { model: "axisym" }, 2 * mm);
  };
  const X = (name, about, make) => ({ name, about, make });
  FS.STRUCTURAL = [
    X("Cantilever beam (steel)", "500 × 50 mm steel beam, 10 mm thick, clamped at the wall, 1.5 kN at the tip: compare with beam theory: 180 MPa at the root (higher right at the clamped corners) and 3.0 mm tip deflection.", () => FS.stCantilever()),
    X("Plate with a hole in tension", "6061 aluminium plate with a 20 mm hole under 50 MPa (quarter model with symmetry rollers): the stress triples at the edge of the hole.", () => FS.stPlateHole()),
    X("Closed pressure vessel (internal pressure)", "Long stainless steel vessel of rectangular section (plane strain): 500 × 200 mm cavity, 40 mm walls, 1 MPa on every inner face, held by two small lugs that carry no load. The pressure alone bends the walls: the long walls bulge out (0.37 mm each) and, through the corners, pull the end walls in slightly. The stress peaks at the 8 mm inner corner fillets: about 125 MPa, a safety factor of about 1.7.", () => FS.stVessel()),
    X("L-bracket with a fillet", "Wall-mounted 6061 aluminium bracket, 5 mm thick, 400 N at the tip: the stress concentrates at the inner fillet.", () => FS.stBracket()),
    X("Lifting lug", "Steel lug welded at its base, 15 kN pulling up through the pin hole: high stress beside the hole.", () => FS.stLug()),
    X("Stepped shaft in tension (axisymmetric)", "30 → 20 mm steel shaft with a 2 mm shoulder fillet, 100 MPa in the thin section: stress concentration at the fillet.", () => FS.stShaft()),
  ];

  /* draw the deformed shape over the result (and nothing when the scale is 0) */
  FS.drawDeformed = function (g, v, s, scale, px) {
    if (!s || !s.structural || !(scale > 0)) return;
    px = px || 1; const E = s.deformedEdges(scale);
    g.save(); g.lineJoin = "round"; g.lineCap = "round";
    for (const [col, w] of [["rgba(0,0,0,.6)", 3.2], ["rgba(255,255,255,.95)", 1.6]]) {
      g.strokeStyle = col; g.lineWidth = w * px; g.beginPath();
      for (const [a, m, b] of E) { g.moveTo(v.sx(a[0]), v.sy(a[1])); g.quadraticCurveTo(v.sx(2 * m[0] - 0.5 * a[0] - 0.5 * b[0]), v.sy(2 * m[1] - 0.5 * a[1] - 0.5 * b[1]), v.sx(b[0]), v.sy(b[1])); }
      g.stroke();
    }
    g.restore();
  };
})(FS);
