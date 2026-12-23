/* Copyright (c) 2026 Ryan Liu. All rights reserved. Multiphysics Studio Student - proprietary; see LICENSE.md.
   Copying, redistributing or reselling this file or the app is prohibited without written permission. */
/* fem.js - Taylor-Hood P2-P1 Galerkin FEM: steady incompressible
   Navier-Stokes + energy (Boussinesq), isoparametric curved edges,
   Newton-Raphson with line search and convection continuation.
   Cell classes: 0 middle_cell, 1 wall_cell, 2 corner_cell.            */
var FS = (typeof FS !== "undefined") ? FS : {};
(function (FS) {
  "use strict";
  // ---------------------------------------------------------- reference
  const s15 = Math.sqrt(15);
  const a1 = (6 - s15) / 21, b1 = (9 + 2 * s15) / 21, a2 = (6 + s15) / 21, b2 = (9 - 2 * s15) / 21;
  const w1 = (155 - s15) / 1200, w2 = (155 + s15) / 1200;
  const QP = [[1 / 3, 1 / 3], [a1, a1], [b1, a1], [a1, b1], [a2, a2], [b2, a2], [a2, b2]];
  const QW = [9 / 40, w1, w1, w1, w2, w2, w2].map((w) => 0.5 * w);
  const NQ = 7;
  function p2(xi, eta) {
    const L = [1 - xi - eta, xi, eta], dL = [[-1, -1], [1, 0], [0, 1]];
    const N = [L[0] * (2 * L[0] - 1), L[1] * (2 * L[1] - 1), L[2] * (2 * L[2] - 1), 4 * L[0] * L[1], 4 * L[1] * L[2], 4 * L[2] * L[0]];
    const dN = [];
    for (let i = 0; i < 3; i++) dN.push([(4 * L[i] - 1) * dL[i][0], (4 * L[i] - 1) * dL[i][1]]);
    for (const [i, j] of [[0, 1], [1, 2], [2, 0]]) dN.push([4 * (L[i] * dL[j][0] + L[j] * dL[i][0]), 4 * (L[i] * dL[j][1] + L[j] * dL[i][1])]);
    return [N, dN];
  }
  FS.p2 = p2;
  const N2 = [], DN2 = [], N1 = [];
  for (let q = 0; q < NQ; q++) { const [N, dN] = p2(...QP[q]); N2.push(N); DN2.push(dN); N1.push([1 - QP[q][0] - QP[q][1], QP[q][0], QP[q][1]]); }
  const G3 = [-Math.sqrt(0.6), 0, Math.sqrt(0.6)], G3W = [5 / 9, 8 / 9, 5 / 9];
  const NE = G3.map((t) => [0.5 * t * (t - 1), 1 - t * t, 0.5 * t * (t + 1)]);
  const DNE = G3.map((t) => [t - 0.5, -2 * t, t + 0.5]);
  const LOC_EDGE = [[0, 3, 1], [1, 4, 2], [2, 5, 0]];
  FS.QW = QW; FS.QP = QP; FS.N2Q = N2;

  // ---------------------------------------------------------------- mesh
  FS.buildFEMesh = function (sk, msh) {
    const V = msh.V, T = msh.T, nv = V.length, nt = T.length / 3;
    const emap = new Map(), mids = [];
    const conn = new Int32Array(6 * nt);
    for (let e = 0; e < nt; e++) for (let k = 0; k < 3; k++) {
      const a = T[3 * e + k], b = T[3 * e + (k + 1) % 3];
      const key = a < b ? a * nv + b : b * nv + a;
      let en = emap.get(key);
      if (!en) { en = { id: nv + mids.length, cnt: 0, e, k }; mids.push([a, b]); emap.set(key, en); }
      en.cnt++;
      conn[6 * e + k] = T[3 * e + k];
      conn[6 * e + 3 + k] = en.id;
    }
    const n2 = nv + mids.length;
    const X = new Float64Array(2 * n2);
    for (let i = 0; i < nv; i++) { X[2 * i] = V[i][0]; X[2 * i + 1] = V[i][1]; }
    mids.forEach(([a, b], k) => { const i = nv + k; X[2 * i] = 0.5 * (V[a][0] + V[b][0]); X[2 * i + 1] = 0.5 * (V[a][1] + V[b][1]); });
    const segTag = new Map(), segPc = new Map();
    for (const s of msh.segs) { const k = s.a < s.b ? s.a * nv + s.b : s.b * nv + s.a; segTag.set(k, s.e); segPc.set(k, s.pc); }
    // curved sketch edges (boundary and internal interfaces): midside nodes on the true curve
    for (const [key, ent] of segTag) {
      if (!ent || !ent.curved()) continue;
      const en = emap.get(key); if (!en) continue;
      const m = conn[6 * en.e + 3 + en.k], pr = ent.project([X[2 * m], X[2 * m + 1]]).pt; X[2 * m] = pr[0]; X[2 * m + 1] = pr[1];
    }
    // internal interface edges (between two areas): [a, mid, b, entity id, role]
    const iE = [];
    for (const [key, en] of emap) {
      if (en.cnt !== 2 || !segTag.has(key)) continue;
      const pc = segPc.get(key), e = en.e, k = en.k;
      iE.push({ a: conn[6 * e + k], m: conn[6 * e + 3 + k], b: conn[6 * e + (k + 1) % 3], ent: segTag.get(key).id, role: pc ? pc.role : "same", iface: pc ? pc.iface : null });
    }
    const bE = [], bL = [], bN = [], bT = [];
    for (const [key, en] of emap) {
      if (en.cnt !== 1) continue;
      const e = en.e, k = en.k;
      let ent = segTag.get(key);
      const a = conn[6 * e + k], m = conn[6 * e + 3 + k], b = conn[6 * e + (k + 1) % 3];
      if (!ent) {  // fallback: nearest entity
        let best = Infinity;
        for (const c of sk.entities) { const pr = c.project([X[2 * m], X[2 * m + 1]]).pt; const d = Math.hypot(pr[0] - X[2 * m], pr[1] - X[2 * m + 1]); if (d < best) { best = d; ent = c; } }
      }
      bE.push(e); bL.push(k); bN.push(a, m, b); bT.push(ent.id);
    }
    const nb = bE.length;
    const mesh = { nv, nt, n2, X, conn, nb, bElem: Int32Array.from(bE), bLoc: Int32Array.from(bL), bNodes: Int32Array.from(bN), bTag: Int32Array.from(bT), minAngle: msh.minAngle, sketch: sk,
      reg: msh.reg || new Int32Array(nt), regions: msh.regions || null, ifaceEdges: iE, warnings: msh.warnings || [] };
    // corner nodes + classification
    const vt = new Map();
    for (let b = 0; b < nb; b++) for (const n of [bN[3 * b], bN[3 * b + 2]]) { if (!vt.has(n)) vt.set(n, new Set()); vt.get(n).add(bT[b]); }
    const isB = new Uint8Array(n2), isC = new Uint8Array(n2);
    for (const n of bN) isB[n] = 1;
    const corner = [];
    for (const [n, s] of vt) if (s.size > 1) { isC[n] = 1; corner.push(n); }
    mesh.cornerNodes = corner;
    const cls = new Uint8Array(nt), curvedCell = new Uint8Array(nt);
    for (let e = 0; e < nt; e++) {
      let b = 0, c = 0;
      for (let i = 0; i < 6; i++) { const n = conn[6 * e + i]; b |= isB[n]; c |= isC[n]; }
      cls[e] = c ? 2 : b ? 1 : 0;
    }
    for (let b = 0; b < nb; b++) if (sk.byId(bT[b]).curved()) curvedCell[bE[b]] = 1;
    mesh.cls = cls; mesh.curvedCell = curvedCell;
    geometry(mesh);
    return mesh;
  };

  function geometry(m) {
    const { nt, X, conn } = m;
    const dNx = new Float64Array(nt * 6 * NQ), dNy = new Float64Array(nt * 6 * NQ), wdet = new Float64Array(nt * NQ);
    const K = new Float64Array(nt * 36), M = new Float64Array(nt * 36), Bx = new Float64Array(nt * 18), By = new Float64Array(nt * 18), Fe = new Float64Array(nt * 6);
    let area = 0;
    for (let e = 0; e < nt; e++) {
      for (let q = 0; q < NQ; q++) {
        let J00 = 0, J01 = 0, J10 = 0, J11 = 0;
        for (let i = 0; i < 6; i++) {
          const n = conn[6 * e + i], x = X[2 * n], y = X[2 * n + 1], d = DN2[q][i];
          J00 += x * d[0]; J01 += x * d[1]; J10 += y * d[0]; J11 += y * d[1];
        }
        const det = J00 * J11 - J01 * J10;
        if (!(det > 0)) throw new Error("inverted element in mesh");
        const i00 = J11 / det, i01 = -J01 / det, i10 = -J10 / det, i11 = J00 / det;
        const w = QW[q] * det;
        wdet[e * NQ + q] = w; area += w;
        for (let i = 0; i < 6; i++) {
          const d = DN2[q][i];
          dNx[(e * 6 + i) * NQ + q] = d[0] * i00 + d[1] * i10;
          dNy[(e * 6 + i) * NQ + q] = d[0] * i01 + d[1] * i11;
        }
      }
      for (let i = 0; i < 6; i++) {
        let f = 0;
        for (let q = 0; q < NQ; q++) f += wdet[e * NQ + q] * N2[q][i];
        Fe[e * 6 + i] = f;
        for (let j = 0; j < 6; j++) {
          let k = 0, mm = 0;
          for (let q = 0; q < NQ; q++) {
            const w = wdet[e * NQ + q], ii = (e * 6 + i) * NQ + q, jj = (e * 6 + j) * NQ + q;
            k += w * (dNx[ii] * dNx[jj] + dNy[ii] * dNy[jj]); mm += w * N2[q][i] * N2[q][j];
          }
          K[e * 36 + i * 6 + j] = k; M[e * 36 + i * 6 + j] = mm;
        }
      }
      for (let k = 0; k < 3; k++) for (let j = 0; j < 6; j++) {
        let bx = 0, by = 0;
        for (let q = 0; q < NQ; q++) { const w = wdet[e * NQ + q] * N1[q][k], jj = (e * 6 + j) * NQ + q; bx -= w * dNx[jj]; by -= w * dNy[jj]; }
        Bx[e * 18 + k * 6 + j] = bx; By[e * 18 + k * 6 + j] = by;
      }
    }
    Object.assign(m, { dNx, dNy, wdet, K, M, Bx, By, Fe, area });
    // boundary edges
    const nb = m.nb;
    const bw = new Float64Array(nb * 3), bnx = new Float64Array(nb * 3), bny = new Float64Array(nb * 3);
    const bM = new Float64Array(nb * 9), bF = new Float64Array(nb * 3), blen = new Float64Array(nb);
    for (let b = 0; b < nb; b++) {
      for (let g = 0; g < 3; g++) {
        let tx = 0, ty = 0;
        for (let a = 0; a < 3; a++) { const n = m.bNodes[3 * b + a]; tx += X[2 * n] * DNE[g][a]; ty += X[2 * n + 1] * DNE[g][a]; }
        const jac = Math.hypot(tx, ty), w = G3W[g] * jac;
        bw[3 * b + g] = w; bnx[3 * b + g] = ty / jac; bny[3 * b + g] = -tx / jac; blen[b] += w;
        for (let a = 0; a < 3; a++) { bF[3 * b + a] += w * NE[g][a]; for (let c = 0; c < 3; c++) bM[9 * b + 3 * a + c] += w * NE[g][a] * NE[g][c]; }
      }
    }
    Object.assign(m, { bw, bnx, bny, bM, bF, blen });
  }

  FS.classCounts = function (m) {
    const c = [0, 0, 0]; for (const k of m.cls) c[k]++;
    let cv = 0; for (const k of m.curvedCell) cv += k;
    return { middle: c[0], wall: c[1], corner: c[2], curved: cv };
  };

  // -------------------------------------------------------------- solver
  const PRIORITY = { wall: 3, moving: 2, rotating: 2, inlet: 1, flowrate: 1 };
  const SIGMA = 5.670374419e-8;      // Stefan-Boltzmann constant, W/(m2 K4)
  /* yield to the event loop: MessageChannel tasks are not throttled like timers when the app is in
     the background (hidden WebView), so a solve keeps its speed there */
  let yieldCh = null; const yieldQ = [];
  function yieldNow() {
    if (typeof window === "undefined" && typeof setImmediate === "function") return new Promise((r) => setImmediate(r));   // Node (tests)
    if (typeof MessageChannel === "undefined") return new Promise((r) => setTimeout(r, 0));
    if (!yieldCh) { yieldCh = new MessageChannel(); yieldCh.port1.onmessage = () => { const r = yieldQ.shift(); if (r) r(); }; }
    return new Promise((r) => { yieldQ.push(r); yieldCh.port2.postMessage(0); });
  }
  FS.yieldNow = yieldNow;
  /* round a range outward to tidy values (steps of 1, 2, 2.5 or 5 × 10^k, about n steps) */
  FS.niceRange = function (lo, hi, n) {
    if (!(hi > lo)) return [lo, hi, 0];
    const raw = (hi - lo) / (n || 8), p = Math.pow(10, Math.floor(Math.log10(raw))), m = raw / p;
    const step = (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p;
    const r = (x) => +x.toPrecision(12);
    return [r(Math.floor(lo / step + 1e-9) * step), r(Math.ceil(hi / step - 1e-9) * step), step];
  };
  /* min and max of a field over every saved frame of a transient run (cached per field) */
  FS.runRange = function (s, name) {
    s._runRange = s._runRange || {};
    if (s._runRange[name]) return s._runRange[name];
    // temperature: true extremes (heating is smooth); flow fields: robust percentiles over the run, so a brief
    // start-up spike or a thin wall layer does not wash out the colours of everything else
    const q = name === "T" ? 0 : name === "vort" ? 0.02 : 0.005, vals = [];
    let lo = Infinity, hi = -Infinity;
    const keep = [s.U, s.cache];
    const nF = s.frames.length, stride = Math.max(1, Math.round(nF / 40));
    for (let k = 0; k < nF; k += stride) {
      s.U = s.frames[k].U; s.cache = {};
      const f = s.field(name), st = Math.max(1, Math.floor(f.length / 4000));
      for (let i = 0; i < f.length; i++) { if (f[i] < lo) lo = f[i]; if (f[i] > hi) hi = f[i]; if (q && i % st === 0 && isFinite(f[i])) vals.push(f[i]); }
    }
    [s.U, s.cache] = keep;
    if (q && vals.length > 50) { vals.sort((x, y) => x - y); lo = vals[Math.floor(q * (vals.length - 1))]; hi = vals[Math.ceil((1 - q) * (vals.length - 1))]; }
    return (s._runRange[name] = [lo, hi]);
  };



  class Solver {
    constructor(mesh, sk, log) {
      this.m = mesh; this.sk = sk; this.ph = Object.assign({}, FS.DEFAULT_PHYSICS, sk.physics);
      this.log = log || (() => {});
      this.flow = !!this.ph.solveFlow; this.heat = !!this.ph.solveHeat;
      if (!this.flow && !this.heat) throw new Error("Nothing to solve: enable flow and/or heat");
      this.props();
      if (this.flow && !this.nFluid) { this.flow = false; if (!this.heat) throw new Error("No fluid area: there is nothing to flow; enable heat for conduction"); }
      /* flow with heat switched on but nothing that heats or cools (all edges insulated, no source): the
         temperature is uniform at Tref, so the energy equation is skipped (solving it only adds a singular,
         slowly converging block) */
      let heatSkipped = false;
      if (this.flow && this.heat && !(this.ph.transient && this.ph.transient.on) && !this.E.q.some((v) => v !== 0) &&
        !sk.entities.some((e) => !e.construction && e.bc && (["temperature", "convection", "radiation", "convrad"].includes(e.bc.heat) || (e.bc.heat === "flux" && (+e.bc.heatVal[0] !== 0 || e.bc.texpr))))) { this.heat = false; heatSkipped = true; }
      const { n2 } = mesh;
      let off = 0;
      this.ou = this.ov = this.oT = this.op = -1;
      if (this.flow) { this.ou = 0; this.ov = n2; off = 2 * n2; }
      if (this.heat) { this.oT = off; off += n2; }
      if (this.flow) { this.pzones(); this.op = off; off += this.np + 1; }      // + 1 dummy pressure for solid elements
      this.ndof = off;
      this.nf = (this.flow ? 2 : 0) + (this.heat ? 1 : 0);
      this.nde = 6 * this.nf + (this.flow ? 3 : 0);
      this.bcs(); this.pattern();
      if (heatSkipped) { this.heatSkipped = true; this.warnings.push(`Nothing heats or cools the model: the temperature is uniform (${FS.U && FS.U.fmt ? FS.U.fmt(+this.ph.Tref || 0, "temperature") : (+this.ph.Tref || 0) + " K"}), so only the flow was solved.`); }
      this.U = new Float64Array(this.ndof);
      if (this.heat) { const T0 = this.legacy ? 0 : +this.ph.Tref || 0; for (let i = 0; i < n2; i++) this.U[this.oT + i] = T0; }
      for (let k = 0; k < this.dirIdx.length; k++) this.U[this.dirIdx[k]] = this.dirVal[k];
      this.info = {};
      this.cancel = false;
    }

    /* per-element material properties (SI) at T_ref */
    props() {
      const m = this.m, sk = this.sk, nt = m.nt;
      FS.ensureModel(sk);
      const R = FS.regions(sk);                      // same geometry -> same face order as at meshing time
      const Tref = +this.ph.Tref || 0, g = this.ph.g == null ? 1 : +this.ph.g;
      this.legacy = !!(sk.units && sk.units.system === "nd");
      const cache = new Map();
      const E = { rho: new Float64Array(nt), mu: new Float64Array(nt), k: new Float64Array(nt), rc: new Float64Array(nt), bg: new Float64Array(nt), q: new Float64Array(nt), fluid: new Uint8Array(nt), kinv: new Float64Array(nt), fch: new Float64Array(nt), tref: new Float64Array(nt) };
      let nF = 0;
      for (let e = 0; e < nt; e++) {
        const f = R.faces[m.reg[e]] || R.faces[0];
        let pr = cache.get(f); if (!pr) { pr = FS.matProps(f.mat, Tref, this.ph.pref); cache.set(f, pr); }
        E.rho[e] = pr.rho || 0; E.mu[e] = pr.mu || 0; E.k[e] = pr.k; E.rc[e] = pr.rho * pr.cp;
        E.bg[e] = (pr.rho || 0) * (pr.beta || 0) * g; E.q[e] = +f.q || 0;
        E.fluid[e] = pr.kind === "fluid" && this.ph.solveFlow ? 1 : 0; nF += E.fluid[e];
        const ra = f.assigned >= 0 ? sk.regions[f.assigned] : null;          // buoyancy reference: per area (e.g. the supply temperature), else T_ref
        E.tref[e] = ra && ra.Tb != null && isFinite(+ra.Tb) ? +ra.Tb : Tref;
        const por = f.assigned >= 0 && sk.regions[f.assigned] && sk.regions[f.assigned].porous;     // Darcy-Forchheimer zone
        if (por && +por.K > 0) { E.kinv[e] = 1 / +por.K; E.fch[e] = (+por.CF || 0) * E.rho[e] / Math.sqrt(+por.K); }
        // shallow channel of depth d (micro-fluidic chips, Hele-Shaw cells): the depth-averaged flow feels the friction of the
        // top and bottom walls, -12 mu u / d^2 (parabolic profile across the depth); same form as a Darcy term with K = d^2/12
        const dep = +this.ph.depth; if (dep > 0 && pr.kind === "fluid") E.kinv[e] += 12 / (dep * dep);
        if (!(E.k[e] > 0) || !(E.rc[e] > 0) || (E.fluid[e] && !(E.mu[e] > 0 && E.rho[e] > 0))) throw new Error(`Material “${f.mat.name}” is missing a property (k, ρ, c_p${E.fluid[e] ? ", μ" : ""} must be > 0)`);
      }
      this.E = E; this.nFluid = nF; this.regions = R;
    }

    /* pressure: one P1 field per fluid zone; zones are separated by thin-wall interfaces */
    pzones() {
      const m = this.m, nt = m.nt, nv = m.nv, E = this.E, c = m.conn;
      const wallKey = new Set();
      for (const ie of m.ifaceEdges) if (ie.iface === "wall") wallKey.add(ie.a < ie.b ? ie.a * nv + ie.b : ie.b * nv + ie.a);
      const par = new Int32Array(nt).map((_, i) => i);
      const find = (x) => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
      const owner = new Map();
      for (let e = 0; e < nt; e++) if (E.fluid[e]) for (let k = 0; k < 3; k++) {
        const a = c[6 * e + k], b = c[6 * e + (k + 1) % 3], key = a < b ? a * nv + b : b * nv + a;
        if (wallKey.has(key)) continue;
        if (owner.has(key)) { const x = find(owner.get(key)), y = find(e); if (x !== y) par[x] = y; } else owner.set(key, e);
      }
      const zid = new Int32Array(nt).fill(-1), roots = new Map();
      for (let e = 0; e < nt; e++) if (E.fluid[e]) { const r = find(e); if (!roots.has(r)) roots.set(r, roots.size); zid[e] = roots.get(r); }
      this.nzone = roots.size; this.zone = zid;
      const pidx = new Map(); let np = 0;
      const pmap = new Int32Array(3 * nt);
      for (let e = 0; e < nt; e++) for (let k = 0; k < 3; k++) {
        if (!E.fluid[e]) { pmap[3 * e + k] = -1; continue; }
        const key = zid[e] * nv + c[6 * e + k];
        if (!pidx.has(key)) pidx.set(key, np++);
        pmap[3 * e + k] = pidx.get(key);
      }
      this.np = np;
      for (let i = 0; i < pmap.length; i++) if (pmap[i] < 0) pmap[i] = np;    // dummy (pinned)
      this.pmap = pmap;
      this.pOfV = Array.from({ length: nv }, () => []);
      for (const [key, d] of pidx) this.pOfV[key % nv].push(d);
    }

    // element local DOF list
    edofs(e, out) {
      const c = this.m.conn; let k = 0;
      if (this.flow) { for (let i = 0; i < 6; i++) out[k++] = this.ou + c[6 * e + i]; for (let i = 0; i < 6; i++) out[k++] = this.ov + c[6 * e + i]; }
      if (this.heat) for (let i = 0; i < 6; i++) out[k++] = this.oT + c[6 * e + i];
      if (this.flow) for (let i = 0; i < 3; i++) out[k++] = this.op + this.pmap[3 * e + i];
      return out;
    }

    bcs() {
      const m = this.m, sk = this.sk, dv = new Map(), E = this.E;
      this.warnings = (m.warnings || []).slice(); this.slip = []; this.flux = []; this.robin = []; this.hasOutlet = false; this.pinned = [];
      this.pbc = []; this.openB = []; this.rad = []; this.cons = []; const perEdges = [];
      const cache = new Map();
      const expr = (e, key) => { const src = e.bc[key]; if (!src) return null; const k = e.id + key; if (cache.has(k)) return cache.get(k); let f = null; try { f = FS.compileExpr(src); } catch (err) { this.warnings.push(`#${e.id}: ${err.message}`); } cache.set(k, f); return f; };
      if (this.flow) {
        const vel = new Map(), outletZones = new Set(), slipFix = [];
        for (let b = 0; b < m.nb; b++) {
          if (!E.fluid[m.bElem[b]]) continue;                       // outer edge of a solid: no flow condition
          const e = sk.byId(m.bTag[b]), f = e.bc.flow;
          if (f === "outlet") { this.hasOutlet = true; outletZones.add(this.zone[m.bElem[b]]); this.openB.push(b); continue; }
          if (f === "pressure") { this.hasOutlet = true; outletZones.add(this.zone[m.bElem[b]]); this.pbc.push([b, +e.bc.flowVal[0] || 0]); this.openB.push(b); continue; }
          if (f === "periodic") { this.hasOutlet = true; outletZones.add(this.zone[m.bElem[b]]); perEdges.push(b); const per = e.bc.per || {}; if (!per.partner && +per.dp) this.pbc.push([b, +per.dp]); continue; }
          if (f === "slip") {          // symmetry / slip: exact for axis-aligned straight edges, penalty otherwise
            const nx = [0, 1, 2].map((g) => m.bnx[3 * b + g]), ny = [0, 1, 2].map((g) => m.bny[3 * b + g]);
            if (nx.every((v) => Math.abs(v) < 1e-9)) for (let a = 0; a < 3; a++) slipFix.push(this.ov + m.bNodes[3 * b + a]);
            else if (ny.every((v) => Math.abs(v) < 1e-9)) for (let a = 0; a < 3; a++) slipFix.push(this.ou + m.bNodes[3 * b + a]);
            else this.slip.push(b);
            continue;
          }
          const pr = PRIORITY[f];
          for (let a = 0; a < 3; a++) {
            const n = m.bNodes[3 * b + a];
            let val;
            if (f === "wall") val = [0, 0];
            else if (f === "moving") val = [+e.bc.flowVal[0], +e.bc.flowVal[1]];
            else if (f === "rotating") {      // rigid rotation about the arc/circle centre (or a given centre for lines)
              const w = +e.bc.flowVal[0] || 0, c = e.c || [+e.bc.flowVal[1] || 0, +e.bc.flowVal[2] || 0];
              val = [-w * (m.X[2 * n + 1] - c[1]), w * (m.X[2 * n] - c[0])];
            } else {
              const prof = Math.round(+e.bc.flowVal[1] || 0), s = e.project([m.X[2 * n], m.X[2 * n + 1]]).t;
              let U = +e.bc.flowVal[0], fs = prof === 1 ? 4 * s * (1 - s) : 1;
              if (f === "flowrate") { const Ub = U / e.length(); U = prof === 1 ? 1.5 * Ub : Ub; }       // Q per unit depth -> speed
              if (prof === 2) { const fx = expr(e, "expr"); const x = m.X[2 * n], y = m.X[2 * n + 1]; fs = fx ? fx({ x, y, s, r: Math.hypot(x, y), t: 0 }) / (U || 1) : 0; if (!U) U = 1; }
              const ang = e.bc.flowVal[2];             // optional inflow direction (deg); default: normal
              val = (ang !== undefined && ang !== null && ang !== "" && isFinite(+ang))
                ? [U * fs * Math.cos(+ang * Math.PI / 180), U * fs * Math.sin(+ang * Math.PI / 180)]
                : [-U * fs * m.bnx[3 * b + 1], -U * fs * m.bny[3 * b + 1]];
            }
            const old = vel.get(n);
            if (!old || pr > old[0]) vel.set(n, [pr, val[0], val[1]]);
          }
        }
        this.perEdges = perEdges;
        // no-slip on solids and on thin walls between fluids; zero velocity inside solids
        const c = m.conn;
        for (let e = 0; e < m.nt; e++) if (!E.fluid[e]) for (let i = 0; i < 6; i++) vel.set(c[6 * e + i], [9, 0, 0]);
        for (const ie of m.ifaceEdges) if (ie.iface === "wall" || ie.role === "fs") for (const n of [ie.a, ie.m, ie.b]) vel.set(n, [9, 0, 0]);
        let unset = 0; for (const ie of m.ifaceEdges) if (ie.role === "ff" && !ie.iface) unset++;
        if (unset) this.warnings.push("A fluid|fluid interface has no choice yet: treated as open (flow crosses it)");
        for (const [n, [, ux, uy]] of vel) { dv.set(this.ou + n, ux); dv.set(this.ov + n, uy); }
        for (const d of slipFix) if (!dv.has(d)) dv.set(d, 0);
        // pressure level: pin one value in every zone without an outlet; pin the dummy
        for (let z = 0; z < this.nzone; z++) if (!outletZones.has(z)) {
          for (let e = 0; e < m.nt; e++) if (this.zone[e] === z) { dv.set(this.op + this.pmap[3 * e], 0); this.pinned.push(z); break; }
        }
        dv.set(this.op + this.np, 0);
      }
      if (this.heat) {
        const acc = new Map();
        for (let b = 0; b < m.nb; b++) {
          const e = sk.byId(m.bTag[b]), h = e.bc.heat;
          if (h === "temperature") {
            const fx = e.bc.texpr ? expr(e, "texpr") : null;
            for (let a = 0; a < 3; a++) {
              const n = m.bNodes[3 * b + a], o = acc.get(n) || [0, 0], x = m.X[2 * n], y = m.X[2 * n + 1];
              const T = fx ? fx({ x, y, s: e.project([x, y]).t, r: Math.hypot(x, y), t: 0 }) : +e.bc.heatVal[0];
              acc.set(n, [o[0] + T, o[1] + 1]);
            }
          }
          else if (h === "flux") this.flux.push([b, +e.bc.heatVal[0]]);
          else if (h === "convection") { this.robin.push([b, +e.bc.heatVal[0], +e.bc.heatVal[1]]); if (e.bc.hcorr && e.bc.hcorr.Sv) (this.liveH = this.liveH || []).push({ r: this.robin[this.robin.length - 1], c: e.bc.hcorr, b }); }
          else if (h === "radiation") this.rad.push([b, +e.bc.heatVal[0], +e.bc.heatVal[1]]);
          else if (h === "convrad") { this.robin.push([b, +e.bc.heatVal[0], +e.bc.heatVal[1]]); this.rad.push([b, +e.bc.heatVal[2], +e.bc.heatVal[1]]); }
        }
        for (const [n, [s, c]] of acc) dv.set(this.oT + n, s / c);
        if (!acc.size && !this.robin.length && !this.rad.length) { dv.set(this.oT, this.legacy ? 0 : +this.ph.Tref || 0); this.warnings.push("No temperature/convection condition: T pinned at one node; steady state needs zero net heat input."); }
        if (this.rad.length && this.legacy) this.warnings.push("Radiation uses absolute temperatures (K): it is meaningless in a non-dimensional model");
      }
      const idx = Array.from(dv.keys()).sort((a, b) => a - b);
      this.periodic(dv);
      this.dirIdx = Int32Array.from(idx);
      this.dirVal = Float64Array.from(idx.map((i) => dv.get(i)));
      this.isDir = new Uint8Array(this.ndof);
      for (const i of idx) this.isDir[i] = 1;
      this.gFull = new Float64Array(this.ndof);
      for (let k = 0; k < idx.length; k++) this.gFull[idx[k]] = this.dirVal[k];
    }

    /* periodic edge pairs: every node on edge A equals the field interpolated at the matching point of edge B
       (translation by the offset between the edge midpoints); enforced by penalty, so meshes need not match */
    periodic(dv) {
      const m = this.m, sk = this.sk, E = this.E;
      const done = new Set();
      for (const ent of sk.entities) {
        if (ent.bc.flow !== "periodic" || !ent.bc.per || ent.bc.per.partner || done.has(ent.id)) continue;
        const B = sk.byId(+ent.bc.per.with); if (!B) { this.warnings.push(`Periodic edge #${ent.id}: partner edge not found`); continue; }
        done.add(ent.id); done.add(B.id);
        const bA = [], bB = [];
        for (let b = 0; b < m.nb; b++) { if (m.bTag[b] === ent.id) bA.push(b); else if (m.bTag[b] === B.id) bB.push(b); }
        if (!bA.length || !bB.length) continue;
        const mid = (bs) => { let x = 0, y = 0, n = 0; for (const b of bs) for (let a = 0; a < 3; a++) { const k = m.bNodes[3 * b + a]; x += m.X[2 * k]; y += m.X[2 * k + 1]; n++; } return [x / n, y / n]; };
        const cA = mid(bA), cB = mid(bB), d = [cB[0] - cA[0], cB[1] - cA[1]];
        const nodes = new Set(); for (const b of bA) for (let a = 0; a < 3; a++) nodes.add(m.bNodes[3 * b + a]);
        let gU = 0, gT = 0; for (let e = 0; e < m.nt; e++) { gU = Math.max(gU, E.mu[e]); gT = Math.max(gT, E.k[e]); }
        for (const n of nodes) {
          const P = [m.X[2 * n] + d[0], m.X[2 * n + 1] + d[1]];
          let best = null, bd = Infinity;
          for (const b of bB) {
            const a = m.bNodes[3 * b], c = m.bNodes[3 * b + 2], ax = m.X[2 * a], ay = m.X[2 * a + 1], dx = m.X[2 * c] - ax, dy = m.X[2 * c + 1] - ay, L2 = dx * dx + dy * dy;
            let xi = L2 ? ((P[0] - ax) * dx + (P[1] - ay) * dy) / L2 : 0; xi = Math.max(0, Math.min(1, xi));
            const dist = Math.hypot(ax + xi * dx - P[0], ay + xi * dy - P[1]); if (dist < bd) { bd = dist; best = [b, xi]; }
          }
          const [b, xi] = best, w = [(1 - xi) * (1 - 2 * xi), 4 * xi * (1 - xi), xi * (2 * xi - 1)], nb = [m.bNodes[3 * b], m.bNodes[3 * b + 1], m.bNodes[3 * b + 2]];
          const add = (off, gam) => { const dA = off + n; if (dv.has(dA)) return; const dofs = [dA], a = [1]; for (let k = 0; k < 3; k++) { if (nb[k] === n) { a[0] -= w[k]; continue; } dofs.push(off + nb[k]); a.push(-w[k]); } this.cons.push({ dofs, a, gam }); };
          if (this.flow && E.fluid[m.bElem[bA[0]]]) { add(this.ou, 1e6 * gU); add(this.ov, 1e6 * gU); }
          if (this.heat) add(this.oT, 1e6 * gT);
        }
      }
    }

    pattern() {
      const m = this.m, nde = this.nde, nt = m.nt, n = this.ndof;
      const ed = new Int32Array(nde);
      const cnt = new Int32Array(n + 1);
      for (let e = 0; e < nt; e++) { this.edofs(e, ed); for (let j = 0; j < nde; j++) cnt[ed[j]] += nde; }
      for (const c of this.cons) for (const j of c.dofs) cnt[j] += c.dofs.length;
      for (let i = 0; i < n; i++) cnt[i] += 1;   // diagonal
      const cp = new Int32Array(n + 1);
      for (let i = 0; i < n; i++) cp[i + 1] = cp[i] + cnt[i];
      const rows = new Int32Array(cp[n]), fill = cp.slice(0, n);
      for (let e = 0; e < nt; e++) { this.edofs(e, ed); for (let j = 0; j < nde; j++) { const c = ed[j]; for (let i = 0; i < nde; i++) rows[fill[c]++] = ed[i]; } }
      for (const c of this.cons) for (const j of c.dofs) for (const i of c.dofs) rows[fill[j]++] = i;
      for (let i = 0; i < n; i++) rows[fill[i]++] = i;
      const Ap = new Int32Array(n + 1); let nnz = 0;
      const Ai = new Int32Array(cp[n]);
      for (let c = 0; c < n; c++) {
        const seg = rows.subarray(cp[c], fill[c]).sort();
        Ap[c] = nnz;
        let last = -1;
        for (const r of seg) if (r !== last) { Ai[nnz++] = r; last = r; }
      }
      Ap[n] = nnz;
      this.A = { n, p: Ap, i: Ai.slice(0, nnz), x: new Float64Array(nnz) };
      const find = (r, c) => { let lo = Ap[c], hi = Ap[c + 1] - 1; const I = this.A.i; while (lo <= hi) { const mid = (lo + hi) >> 1; if (I[mid] < r) lo = mid + 1; else if (I[mid] > r) hi = mid - 1; else return mid; } return -1; };
      const pos = new Int32Array(nt * nde * nde);
      for (let e = 0; e < nt; e++) { this.edofs(e, ed); for (let i = 0; i < nde; i++) for (let j = 0; j < nde; j++) pos[(e * nde + i) * nde + j] = find(ed[i], ed[j]); }
      this.pos = pos;
      for (const c of this.cons) c.pos = c.dofs.map((r) => c.dofs.map((cc) => find(r, cc)));
      this.diag = new Int32Array(n);
      for (let i = 0; i < n; i++) this.diag[i] = find(i, i);
      this.rowOf = this.A.i;
      // fill-reducing column order: nested dissection on P2 node graph
      const adjS = Array.from({ length: m.n2 }, () => new Set());
      for (let e = 0; e < nt; e++) for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) if (i !== j) adjS[m.conn[6 * e + i]].add(m.conn[6 * e + j]);
      const adj = adjS.map((s) => Int32Array.from(s));
      const order = FS.nestedDissection(m.X, adj, 4);
      const q = [];
      for (const v of order) {
        if (this.flow) { q.push(this.ou + v, this.ov + v); }
        if (this.heat) q.push(this.oT + v);
        if (this.flow && v < m.nv) for (const d of this.pOfV[v]) q.push(this.op + d);
      }
      if (this.flow) q.push(this.op + this.np);
      this.q = Int32Array.from(q);
    }

    /* local element: fills ke (if jac) and re (residual, Picard form). Dimensional (SI) equations:
       rho (u.grad)u = -grad p + div(mu grad u) - rho beta g (T - Tref) g_dir,  div u = 0,
       rho cp u.grad T = div(k grad T) + q_vol.   Solid elements: conduction only. */
    element(e, U, s, jac, ke, re) {
      const m = this.m, ph = this.ph, c = m.conn, E = this.E;
      const gx = +ph.gdir[0], gy = +ph.gdir[1], Tr = E.tref ? E.tref[e] : +(ph.Tref || 0);
      const fluid = this.flow && E.fluid[e], mu = E.mu[e], rho = E.rho[e], kc = E.k[e], rc = E.rc[e], bg = E.bg[e] * (this.pDriven && !this.tr ? s : 1), Q = E.q[e];   // pressure-driven: buoyancy ramps with the continuation
      const nde = this.nde, flow = this.flow, heat = this.heat;
      const iu = 0, iv = 6, iT = flow ? 12 : 0, ip = flow ? (heat ? 18 : 12) : -1;
      const ue = new Float64Array(6), ve = new Float64Array(6), Te = new Float64Array(6), pe = new Float64Array(3);
      for (let i = 0; i < 6; i++) {
        const n = c[6 * e + i];
        if (flow) { ue[i] = U[this.ou + n]; ve[i] = U[this.ov + n]; }
        if (heat) Te[i] = U[this.oT + n];
      }
      if (flow) for (let k = 0; k < 3; k++) pe[k] = U[this.op + this.pmap[3 * e + k]];
      const K = m.K, M = m.M, o36 = e * 36, o18 = e * 18;
      const C = new Float64Array(36);
      const Dux = new Float64Array(36), Duy = new Float64Array(36), Dvx = new Float64Array(36), Dvy = new Float64Array(36), DTx = new Float64Array(36), DTy = new Float64Array(36);
      if (fluid) {
        for (let q = 0; q < NQ; q++) {
          const w = m.wdet[e * NQ + q] * s;
          let uq = 0, vq = 0, ux = 0, uy = 0, vx = 0, vy = 0, Tx = 0, Ty = 0;
          for (let j = 0; j < 6; j++) {
            const Nj = N2[q][j], dx = m.dNx[(e * 6 + j) * NQ + q], dy = m.dNy[(e * 6 + j) * NQ + q];
            uq += Nj * ue[j]; vq += Nj * ve[j];
            ux += dx * ue[j]; uy += dy * ue[j]; vx += dx * ve[j]; vy += dy * ve[j]; Tx += dx * Te[j]; Ty += dy * Te[j];
          }
          for (let i = 0; i < 6; i++) {
            const wNi = w * N2[q][i];
            for (let j = 0; j < 6; j++) {
              const jj = (e * 6 + j) * NQ + q;
              C[i * 6 + j] += wNi * (uq * m.dNx[jj] + vq * m.dNy[jj]);
              if (jac && !this.picard) {     // Picard (Oseen) linearisation drops the derivative of the advecting velocity
                const wNN = wNi * N2[q][j];
                Dux[i * 6 + j] += wNN * ux; Duy[i * 6 + j] += wNN * uy; Dvx[i * 6 + j] += wNN * vx; Dvy[i * 6 + j] += wNN * vy;
                DTx[i * 6 + j] += wNN * Tx; DTy[i * 6 + j] += wNN * Ty;
              }
            }
          }
        }
      }
      /* streamline diffusion for temperature (SUPG-type, Brooks & Hughes): where heat is carried much faster than
         it conducts across an element (cell Peclet number > 1, e.g. water with Pr = 7), plain Galerkin gives
         wiggles and temperatures outside the physical range (colder than the coldest inlet). Adds
         tau rho cp (u.grad N_i)(u.grad N_j) with tau = h/2|u| (coth Pe - 1/Pe): nothing in conduction-dominated
         elements, upwinding along streamlines only (no smearing across them) */
      let SD = null;
      if (fluid && heat && kc > 0 && rc > 0 && s > 0) {
        let A = 0; for (let q = 0; q < NQ; q++) A += m.wdet[e * NQ + q];
        const hp = 0.5 * Math.sqrt(2 * A), ub = s * Math.hypot((ue[0] + ue[1] + ue[2]) / 3, (ve[0] + ve[1] + ve[2]) / 3);
        const Pe = ub * hp * rc / (2 * kc);
        if (Pe > 1e-3) {         // smooth in Pe (series below 0.1), so Newton sees no jump as the flow speeds up
          const tau = hp / (2 * ub) * (Pe < 0.1 ? Pe / 3 - Pe ** 3 / 45 : 1 / Math.tanh(Pe) - 1 / Pe);
          SD = new Float64Array(36);
          for (let q = 0; q < NQ; q++) {
            let uq = 0, vq = 0; for (let j = 0; j < 6; j++) { uq += N2[q][j] * ue[j]; vq += N2[q][j] * ve[j]; }
            const w = m.wdet[e * NQ + q] * tau * rc * s * s, a = new Float64Array(6);
            for (let j = 0; j < 6; j++) { const jj = (e * 6 + j) * NQ + q; a[j] = uq * m.dNx[jj] + vq * m.dNy[jj]; }
            for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) SD[i * 6 + j] += w * a[i] * a[j];
          }
        }
      }
      re.fill(0);
      if (jac) ke.fill(0);
      const put = (r, cc, v) => { ke[r * nde + cc] += v; };
      if (SD) for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) {
        const a = SD[i * 6 + j]; re[iT + i] += a * Te[j];
        if (jac) put(iT + i, iT + j, a);      // (its derivative in the velocity is left out: it slows the linear solves more than it helps Newton)
      }
      for (let i = 0; i < 6; i++) {
        for (let j = 0; j < 6; j++) {
          const ij = i * 6 + j, k = K[o36 + ij], mm = M[o36 + ij], cij = C[ij];
          if (fluid) {
            const a = mu * k + rho * cij;
            re[iu + i] += a * ue[j]; re[iv + i] += a * ve[j];
            if (heat && bg) { re[iu + i] += bg * gx * mm * Te[j]; re[iv + i] += bg * gy * mm * Te[j]; }
            if (jac) {
              put(iu + i, iu + j, a + rho * Dux[ij]); put(iu + i, iv + j, rho * Duy[ij]);
              put(iv + i, iu + j, rho * Dvx[ij]); put(iv + i, iv + j, a + rho * Dvy[ij]);
              if (heat && bg) { put(iu + i, iT + j, bg * gx * mm); put(iv + i, iT + j, bg * gy * mm); }
            }
          }
          if (heat) {
            const a = kc * k + (fluid ? rc * cij : 0);
            re[iT + i] += a * Te[j];
            if (jac) { put(iT + i, iT + j, a); if (fluid) { put(iT + i, iu + j, rc * DTx[ij]); put(iT + i, iv + j, rc * DTy[ij]); } }
          }
        }
        if (fluid && heat && bg && Tr) { re[iu + i] -= bg * gx * Tr * m.Fe[e * 6 + i]; re[iv + i] -= bg * gy * Tr * m.Fe[e * 6 + i]; }
        if (heat && Q) re[iT + i] -= Q * this.hScale() * m.Fe[e * 6 + i];
      }
      /* streamline-upwind Petrov-Galerkin for momentum (turbulent cases, this.supgM): at a cell Reynolds number
         of 10^4 and more the Galerkin solution wiggles away from the walls and Newton diverges. Adds
         tau (u.grad N_i)(rho u.grad u + grad p) - zero where the (inviscid) momentum balance holds, so it
         changes nothing in smooth potential flow - with tau = 1 / sqrt((2|u|/h_s)^2 + (12 nu/h_min^2)^2): h_s the
         element length along the stream, h_min its smallest height (thin wall cells: diffusion wins, tau -> 0) */
      if (fluid && this.supgM && s > 0) {
        const X = m.X, v0 = c[6 * e], v1 = c[6 * e + 1], v2 = c[6 * e + 2];
        const x0 = X[2 * v0], y0 = X[2 * v0 + 1], x1 = X[2 * v1], y1 = X[2 * v1 + 1], x2 = X[2 * v2], y2 = X[2 * v2 + 1], A2 = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
        const gx = [(y1 - y2) / A2, (y2 - y0) / A2, (y0 - y1) / A2], gy = [(x2 - x1) / A2, (x0 - x2) / A2, (x1 - x0) / A2];
        const px = gx[0] * pe[0] + gx[1] * pe[1] + gx[2] * pe[2], py = gy[0] * pe[0] + gy[1] * pe[1] + gy[2] * pe[2];
        const ub = s * (ue[3] + ue[4] + ue[5]) / 3, vb = s * (ve[3] + ve[4] + ve[5]) / 3, um = Math.hypot(ub, vb);
        const sg = Math.abs(ub * gx[0] + vb * gy[0]) + Math.abs(ub * gx[1] + vb * gy[1]) + Math.abs(ub * gx[2] + vb * gy[2]);
        let gm = 0; for (let k = 0; k < 3; k++) gm = Math.max(gm, Math.hypot(gx[k], gy[k]));
        const hs = um > 0 ? 2 * um / Math.max(sg, 1e-300) : 1 / gm, hm = 1 / gm, nu = mu / rho;
        const hx = Math.max(Math.hypot(x1 - x0, y1 - y0), Math.hypot(x2 - x1, y2 - y1), Math.hypot(x0 - x2, y0 - y2));
        const tau = hx > (this.supgMaxAspect || Infinity) * hm ? 0 : 1 / Math.sqrt((2 * um / hs) ** 2 + (12 * nu / (hm * hm)) ** 2 + 1e-300);   // (optionally off in stretched boundary-layer cells)
        if (um > 0) for (let q = 0; q < NQ; q++) {
          const w = m.wdet[e * NQ + q] * tau;
          let uq = 0, vq = 0, ux = 0, uy = 0, vx = 0, vy = 0; const dx = new Float64Array(6), dy = new Float64Array(6);
          for (let j = 0; j < 6; j++) { const jj = (e * 6 + j) * NQ + q, Nj = N2[q][j]; dx[j] = m.dNx[jj]; dy[j] = m.dNy[jj]; uq += Nj * ue[j]; vq += Nj * ve[j]; ux += dx[j] * ue[j]; uy += dy[j] * ue[j]; vx += dx[j] * ve[j]; vy += dy[j] * ve[j]; }
          uq *= s; vq *= s;
          const ru = rho * (uq * ux + vq * uy) + px, rv = rho * (uq * vx + vq * vy) + py;
          for (let i = 0; i < 6; i++) {
            const ai = uq * dx[i] + vq * dy[i];
            re[iu + i] += w * ai * ru; re[iv + i] += w * ai * rv;
            if (jac) {
              for (let j = 0; j < 6; j++) {
                const Nj = s * N2[q][j], aj = uq * dx[j] + vq * dy[j];
                // d/du_j: advecting velocity in the residual and in the test function
                put(iu + i, iu + j, w * (ai * rho * (aj + Nj * ux) + Nj * dx[i] * ru)); put(iu + i, iv + j, w * (ai * rho * Nj * uy + Nj * dy[i] * ru));
                put(iv + i, iu + j, w * (ai * rho * Nj * vx + Nj * dx[i] * rv)); put(iv + i, iv + j, w * (ai * rho * (aj + Nj * vy) + Nj * dy[i] * rv));
              }
              for (let k = 0; k < 3; k++) { put(iu + i, ip + k, w * ai * gx[k]); put(iv + i, ip + k, w * ai * gy[k]); }
            }
          }
        }
      }
      const tr = this.tr;             // transient: BDF inertia  M (a0 x - H), H from earlier time levels
      if (tr) for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) {
        const mm = M[o36 + i * 6 + j], n = c[6 * e + j];
        if (tr.loc) {                // pseudo-transient with a local time step per element: M a0_e (x - x_old)
          if (fluid) { const a = rho * mm * tr.loc[2 * e]; re[iu + i] += a * (ue[j] - tr.U0[this.ou + n]); re[iv + i] += a * (ve[j] - tr.U0[this.ov + n]); if (jac) { put(iu + i, iu + j, a); put(iv + i, iv + j, a); } }
          if (heat) { const a = rc * mm * tr.loc[2 * e + 1]; re[iT + i] += a * (Te[j] - tr.U0[this.oT + n]); if (jac) put(iT + i, iT + j, a); }
          continue;
        }
        if (fluid && !tr.frozen) {
          const a = rho * mm; re[iu + i] += a * (tr.a0 * ue[j] - tr.H[this.ou + n]); re[iv + i] += a * (tr.a0 * ve[j] - tr.H[this.ov + n]);
          if (jac) { put(iu + i, iu + j, a * tr.a0); put(iv + i, iv + j, a * tr.a0); }
        }
        if (heat) { const a = rc * mm; re[iT + i] += a * (tr.a0 * Te[j] - tr.H[this.oT + n]); if (jac) put(iT + i, iT + j, a * tr.a0); }
      }
      if (fluid && E.kinv[e]) {       // Darcy-Forchheimer: + (mu/K) u + (C_F rho / sqrt K) |u| u
        const dk = mu * E.kinv[e];
        for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) {
          const mm = M[o36 + i * 6 + j]; re[iu + i] += dk * mm * ue[j]; re[iv + i] += dk * mm * ve[j];
          if (jac) { put(iu + i, iu + j, dk * mm); put(iv + i, iv + j, dk * mm); }
        }
        const fb = E.fch[e] * s;
        if (fb) for (let q = 0; q < NQ; q++) {
          let uq = 0, vq = 0; for (let j = 0; j < 6; j++) { uq += N2[q][j] * ue[j]; vq += N2[q][j] * ve[j]; }
          const sp = Math.hypot(uq, vq), w = m.wdet[e * NQ + q] * fb;
          for (let i = 0; i < 6; i++) {
            const wi = w * N2[q][i]; re[iu + i] += wi * sp * uq; re[iv + i] += wi * sp * vq;
            if (jac && sp > 0) for (let j = 0; j < 6; j++) { const wij = wi * N2[q][j]; put(iu + i, iu + j, wij * (sp + uq * uq / sp)); put(iu + i, iv + j, wij * uq * vq / sp); put(iv + i, iu + j, wij * uq * vq / sp); put(iv + i, iv + j, wij * (sp + vq * vq / sp)); }
          }
        }
      }
      if (fluid) for (let k = 0; k < 3; k++) for (let j = 0; j < 6; j++) {
        const bx = m.Bx[o18 + k * 6 + j], by = m.By[o18 + k * 6 + j];
        re[ip + k] += bx * ue[j] + by * ve[j];
        re[iu + j] += bx * pe[k]; re[iv + j] += by * pe[k];
        if (jac) { put(ip + k, iu + j, bx); put(ip + k, iv + j, by); put(iu + j, ip + k, bx); put(iv + j, ip + k, by); }
      }
    }

    // global residual (raw, no Dirichlet) and optionally Jacobian values
    assemble(U, s, jac) {
      const m = this.m, nde = this.nde, R = new Float64Array(this.ndof);
      const ke = new Float64Array(nde * nde), re = new Float64Array(nde), ed = new Int32Array(nde);
      const Ax = this.A.x;
      if (jac) Ax.fill(0);
      for (let e = 0; e < m.nt; e++) {
        this.edofs(e, ed);
        this.element(e, U, s, jac, ke, re, ed);
        for (let i = 0; i < nde; i++) R[ed[i]] += re[i];
        if (jac) { const base = e * nde * nde; for (let k = 0; k < nde * nde; k++) Ax[this.pos[base + k]] += ke[k]; }
      }
      // edge terms
      const edgePos = (b, f1, a, f2, c) => {   // position of (field1 node a, field2 node c) in owning element
        const e = m.bElem[b], le = m.bLoc[b];
        const la = LOC_EDGE[le][a], lc = LOC_EDGE[le][c];
        const li = this.fieldIndex(f1) * 6 + la, lj = this.fieldIndex(f2) * 6 + lc;
        return this.pos[(e * nde + li) * nde + lj];
      };
      if (this.heat) {
        const hs = this.hScale();
        for (const [b, q] of this.flux) for (let a = 0; a < 3; a++) R[this.oT + m.bNodes[3 * b + a]] -= q * hs * m.bF[3 * b + a];
        for (const [b, h, Tinf] of this.robin) for (let a = 0; a < 3; a++) {
          const na = m.bNodes[3 * b + a];
          R[this.oT + na] -= h * Tinf * m.bF[3 * b + a];
          for (let c = 0; c < 3; c++) {
            const v = h * m.bM[9 * b + 3 * a + c];
            R[this.oT + na] += v * U[this.oT + m.bNodes[3 * b + c]];
            if (jac) Ax[edgePos(b, "T", a, "T", c)] += v;
          }
        }
      }
      if (this.flow) for (const [b, p0] of this.pbc) for (let g = 0; g < 3; g++) {     // traction -p0 n (pressure inlet/outlet)
        const w = p0 * (this.pDriven && !this.tr ? this.sNow : 1) * m.bw[3 * b + g];
        for (let a = 0; a < 3; a++) { const na = m.bNodes[3 * b + a]; R[this.ou + na] += w * NE[g][a] * m.bnx[3 * b + g]; R[this.ov + na] += w * NE[g][a] * m.bny[3 * b + g]; }
      }
      // open edges (pressure / outlet) are openings to a reservoir at rest: fluid that enters loses its
      // dynamic pressure, p = p0 - rho/2 |u|^2 (Bernoulli), added as - 1/2 rho (u.n)_- u. This also cancels
      // the kinetic energy carried in by backflow, so the boundary cannot feed an instability
      // (directional do-nothing condition, cf. Bazilevs et al. 2009, Braack & Mucha 2014).
      if (this.flow && !this.legacy) for (const b of this.openB) {
        const rho = 0.5 * this.E.rho[m.bElem[b]] * s;
        for (let g = 0; g < 3; g++) {
          let u = 0, v = 0; for (let a = 0; a < 3; a++) { const n = m.bNodes[3 * b + a]; u += NE[g][a] * U[this.ou + n]; v += NE[g][a] * U[this.ov + n]; }
          const nx = m.bnx[3 * b + g], ny = m.bny[3 * b + g], un = u * nx + v * ny;
          if (un >= 0) continue;
          const w = rho * m.bw[3 * b + g];
          for (let a = 0; a < 3; a++) {
            const na = m.bNodes[3 * b + a], wa = w * NE[g][a];
            R[this.ou + na] -= wa * un * u; R[this.ov + na] -= wa * un * v;
            if (jac) for (let c = 0; c < 3; c++) {
              const k = wa * NE[g][c];
              Ax[edgePos(b, "u", a, "u", c)] -= k * (un + u * nx); Ax[edgePos(b, "u", a, "v", c)] -= k * u * ny;
              Ax[edgePos(b, "v", a, "u", c)] -= k * v * nx; Ax[edgePos(b, "v", a, "v", c)] -= k * (un + v * ny);
            }
          }
        }
      }
      if (this.heat) for (const [b, eps, Ts] of this.rad) for (let g = 0; g < 3; g++) {   // grey radiation to surroundings at Ts
        let T = 0; for (let a = 0; a < 3; a++) T += NE[g][a] * U[this.oT + m.bNodes[3 * b + a]];
        const w = m.bw[3 * b + g], qo = eps * SIGMA * (T ** 4 - Ts ** 4), dq = 4 * eps * SIGMA * T ** 3;
        for (let a = 0; a < 3; a++) {
          R[this.oT + m.bNodes[3 * b + a]] += w * NE[g][a] * qo;
          if (jac) for (let c = 0; c < 3; c++) Ax[edgePos(b, "T", a, "T", c)] += w * NE[g][a] * NE[g][c] * dq;
        }
      }
      for (const c of this.cons) {        // periodic penalty constraints
        let r = 0; for (let k = 0; k < c.dofs.length; k++) r += c.a[k] * U[c.dofs[k]];
        for (let k = 0; k < c.dofs.length; k++) { R[c.dofs[k]] += c.gam * c.a[k] * r; if (jac) for (let l = 0; l < c.dofs.length; l++) Ax[c.pos[k][l]] += c.gam * c.a[k] * c.a[l]; }
      }
      if (this.flow && this.wf) {        // wall functions: no flow through the wall (penalty) + log-law shear along it
        const kB = Math.exp(-0.41 * 5.2);
        for (let k = 0; k < this.wf.length; k++) {
          const b = this.wf[k], el = m.bElem[b], rho = this.E.rho[el], mu = this.wfMu[k], nu = mu / rho, dl0 = this.wfDelta[k];
          const gam = 1e6 * Math.max(mu, 1e-12) / m.blen[b];
          for (let g = 0; g < 3; g++) {
            const nx = m.bnx[3 * b + g], ny = m.bny[3 * b + g], w = m.bw[3 * b + g];
            let u = 0, v = 0; for (let a = 0; a < 3; a++) { const n = m.bNodes[3 * b + a]; u += NE[g][a] * U[this.ou + n]; v += NE[g][a] * U[this.ov + n]; }
            const un = u * nx + v * ny, tx = u - un * nx, ty = v - un * ny, ut = Math.hypot(tx, ty) * (this.sNow == null ? 1 : 1);
            // Spalding: u+ from Re_d = |u_t| delta / nu; wall shear rho |u_t|^2 / u+^2 = gamma |u_t|
            // scalable wall function: the point the wall node stands for is kept at y+ >= 11 (out of the buffer
            // layer, where the law and the turbulence model disagree); a finer mesh then changes nothing
            const spal = (Ry) => {
              let up = Math.min(Math.sqrt(Ry), Math.log(Math.max(Ry, 2)) / 0.41 + 5);
              for (let it = 0; it < 30; it++) {
                const ku = 0.41 * up, ex = Math.exp(ku), f = up + kB * (ex - 1 - ku - ku * ku / 2 - ku * ku * ku / 6) - Ry / up;
                const df = 1 + kB * 0.41 * (ex - 1 - ku - ku * ku / 2) + Ry / (up * up), du = f / df;
                up = Math.max(up - du, 0.5 * up); if (Math.abs(du) < 1e-10 * up) break;
              }
              return up;
            };
            const law = (ut) => {
              let dl = dl0, Ry = ut * dl / nu, up;
              if (Ry < 1e-8) return [mu / dl, Math.sqrt(Math.max(Ry, 1e-16)), dl, Ry];
              up = spal(Ry);
              // scalable limiter y+ >= 11.06: iterate to convergence (a fixed iteration count would make the wall
              // stress jump with u_t and leave Newton a kink it cannot get past)
              if (Ry / up < 11.06) for (let it = 0; it < 40; it++) { const d2 = Math.max(dl0, 11.06 * nu * up / ut); const done = Math.abs(d2 - dl) <= 1e-12 * d2; dl = d2; Ry = ut * dl / nu; up = spal(Ry); if (done) break; }
              return [rho * ut / (up * up), up, dl, Ry];                 // gw = mu / delta in the viscous sublayer
            };
            const [gw, up, dl, Ry] = law(ut);
            // d(gw)/d|u_t| for the Jacobian (the traction gw u_t is not linear in u_t): Newton stays quadratic
            const dgw = jac && ut > 1e-12 ? (law(ut * 1.0001)[0] - gw) / (1e-4 * ut) : 0;
            const ex = ut > 1e-12 ? tx / ut : 0, ey = ut > 1e-12 ? ty / ut : 0;
            if (this.wfUt) this.wfUt[3 * k + g] = ut / Math.max(up, 1e-30);
            if (this.heat && this.wfH[k]) {
              // Kader (1981): T+ = Pr y+ e^-G + (2.12 ln(1 + y+) + beta) e^(-1/G), G = 0.01 (Pr y+)^4 / (1 + 5 Pr^3 y+),
              // beta = (3.85 Pr^(1/3) - 1.3)^2 + 2.12 ln Pr; h = rho cp u_tau / T+ (= k / delta in the conduction sublayer)
              const kc = this.wfK[k], rc = this.E.rc[el], Pr = rc * nu / kc, utau = ut / Math.max(up, 1e-30), yp = utau * dl / nu;
              const Gm = 0.01 * Math.pow(Pr * yp, 4) / (1 + 5 * Pr * Pr * Pr * yp), bt = Math.pow(3.85 * Math.cbrt(Pr) - 1.3, 2) + 2.12 * Math.log(Pr);
              const Tp = Pr * yp * Math.exp(-Gm) + (2.12 * Math.log(1 + yp) + bt) * (Gm > 1e-12 ? Math.exp(-1 / Gm) : 0);
              let hw = yp > 1e-9 ? rc * utau / Tp : kc / dl; if (!(hw > 0) || !isFinite(hw)) hw = kc / dl;
              if (this.wfDl) this.wfDl[3 * k + g] = dl;
              const ho = this.wfHo[k], he = isFinite(ho) ? 1 / (1 / hw + 1 / ho) : hw;
              let T = 0; for (let a = 0; a < 3; a++) T += NE[g][a] * U[this.oT + m.bNodes[3 * b + a]];
              const qn = he * (T - this.wfTw[k]) * this.hScaleWF();
              if (this.wfHw) this.wfHw[3 * k + g] = he;
              for (let a = 0; a < 3; a++) {
                const na = m.bNodes[3 * b + a]; R[this.oT + na] += w * NE[g][a] * qn;
                if (jac) for (let c2 = 0; c2 < 3; c2++) Ax[edgePos(b, "T", a, "T", c2)] += w * NE[g][a] * NE[g][c2] * he * this.hScaleWF();
              }
            }
            for (let a = 0; a < 3; a++) {
              const na = m.bNodes[3 * b + a], wa = w * NE[g][a];
              R[this.ou + na] += wa * (gw * tx + gam * un * nx); R[this.ov + na] += wa * (gw * ty + gam * un * ny);
              if (jac) for (let c = 0; c < 3; c++) {
                const wc = wa * NE[g][c];
                const dd = dgw * ut;              // d(gw u_t)/du = gw P + dgw |u_t| e e^T, P = I - n n^T, e = u_t / |u_t|
                Ax[edgePos(b, "u", a, "u", c)] += wc * (gw * (1 - nx * nx) + dd * ex * ex + gam * nx * nx); Ax[edgePos(b, "u", a, "v", c)] += wc * (-gw * nx * ny + dd * ex * ey + gam * nx * ny);
                Ax[edgePos(b, "v", a, "u", c)] += wc * (-gw * nx * ny + dd * ex * ey + gam * nx * ny); Ax[edgePos(b, "v", a, "v", c)] += wc * (gw * (1 - ny * ny) + dd * ey * ey + gam * ny * ny);
              }
            }
          }
        }
      }
      if (this.flow && this.slip.length) {
        for (const b of this.slip) {
          const gam = 1e6 * Math.max(this.E.mu[m.bElem[b]], 1e-12) / m.blen[b];
          for (let a = 0; a < 3; a++) for (let c = 0; c < 3; c++) {
            let puu = 0, puv = 0, pvv = 0;
            for (let g = 0; g < 3; g++) {
              const w = gam * m.bw[3 * b + g] * NE[g][a] * NE[g][c], nx = m.bnx[3 * b + g], ny = m.bny[3 * b + g];
              puu += w * nx * nx; puv += w * nx * ny; pvv += w * ny * ny;
            }
            const na = m.bNodes[3 * b + a], nc = m.bNodes[3 * b + c];
            R[this.ou + na] += puu * U[this.ou + nc] + puv * U[this.ov + nc];
            R[this.ov + na] += puv * U[this.ou + nc] + pvv * U[this.ov + nc];
            if (jac) {
              Ax[edgePos(b, "u", a, "u", c)] += puu; Ax[edgePos(b, "u", a, "v", c)] += puv;
              Ax[edgePos(b, "v", a, "u", c)] += puv; Ax[edgePos(b, "v", a, "v", c)] += pvv;
            }
          }
        }
      }
      return R;
    }
    hScale() { return this.flow && !this.legacy && !this.tr && this.sNow != null ? this.sNow : 1; }   // heat sources and fluxes ramp with the continuation (no flow at s = 0 to carry them)
    fieldIndex(f) { if (f === "u") return 0; if (f === "v") return 1; return this.flow ? 2 : 0; }

    /* Turn no-slip walls (fixed walls of the outer boundary, fluid side) into wall-function walls: the velocity
       at the wall is free, held tangential by a penalty and slowed by the log-law shear (Spalding), as if the
       wall node sat a distance delta = c x cell height inside the boundary layer. Nodes shared with an inlet,
       moving wall or solid keep their prescribed velocity. */
    enableWallFn(c) {
      const m = this.m, sk = this.sk, E = this.E, wf = [], keep = new Set();
      for (let b = 0; b < m.nb; b++) {
        if (!E.fluid[m.bElem[b]]) continue;
        const e = sk.byId(m.bTag[b]), f = (e && e.bc && e.bc.flow) || "wall";
        if (f === "wall") wf.push(b);
        else if (!["outlet", "pressure", "periodic", "slip"].includes(f)) for (let a = 0; a < 3; a++) keep.add(m.bNodes[3 * b + a]);
      }
      for (let e = 0; e < m.nt; e++) if (!E.fluid[e]) for (let i = 0; i < 6; i++) keep.add(m.conn[6 * e + i]);
      for (const ie of m.ifaceEdges) if (ie.iface === "wall" || ie.role === "fs") for (const n of [ie.a, ie.m, ie.b]) keep.add(n);
      if (!wf.length) return 0;
      const free = new Set(); for (const b of wf) for (let a = 0; a < 3; a++) { const n = m.bNodes[3 * b + a]; if (!keep.has(n)) free.add(n); }
      // thermal wall function on these walls: a fixed wall temperature or an outside convection becomes a
      // conductance in series with the thermal boundary layer (Kader's law), applied at the free wall nodes
      const wfH = new Int8Array(wf.length), wfTw = new Float64Array(wf.length), wfHo = new Float64Array(wf.length), freeT = new Set();
      if (this.heat) {
        const rb = new Map(); for (const r of this.robin) rb.set(r[0], r);
        for (let k = 0; k < wf.length; k++) {
          const b = wf[k], e = sk.byId(m.bTag[b]), hb = e.bc && e.bc.heat;
          if (hb === "temperature" && !e.bc.texpr) { wfH[k] = 1; wfTw[k] = +e.bc.heatVal[0]; wfHo[k] = Infinity; for (let a = 0; a < 3; a++) { const n = m.bNodes[3 * b + a]; if (free.has(n)) freeT.add(n); } }
          else if (hb === "convection" && rb.has(b)) { wfH[k] = 1; wfTw[k] = +e.bc.heatVal[1]; wfHo[k] = +e.bc.heatVal[0]; }
        }
        this.robin = this.robin.filter((r) => { const k = wf.indexOf(r[0]); return k < 0 || !wfH[k]; });
      }
      this.wfH = wfH; this.wfTw = wfTw; this.wfHo = wfHo;
      const idx = [], val = [];
      for (let k = 0; k < this.dirIdx.length; k++) {
        const i = this.dirIdx[k], n = i >= this.ov && i < this.ov + m.n2 ? i - this.ov : i >= this.ou && i < this.ou + m.n2 ? i - this.ou : -1;
        if (n >= 0 && free.has(n)) continue;
        if (this.heat && i >= this.oT && i < this.oT + m.n2 && freeT.has(i - this.oT)) continue;
        idx.push(i); val.push(this.dirVal[k]);
      }
      this.dirIdx = Int32Array.from(idx); this.dirVal = Float64Array.from(val);
      this.isDir = new Uint8Array(this.ndof); for (const i of idx) this.isDir[i] = 1;
      this.gFull = new Float64Array(this.ndof); for (let k = 0; k < idx.length; k++) this.gFull[idx[k]] = this.dirVal[k];
      this.wf = Int32Array.from(wf); this.wfMu = new Float64Array(wf.length); this.wfDelta = new Float64Array(wf.length); this.wfUt = new Float64Array(3 * wf.length);
      for (let k = 0; k < wf.length; k++) {
        const b = wf[k], el = m.bElem[b], cn = m.conn, X = m.X, v0 = cn[6 * el], v1 = cn[6 * el + 1], v2 = cn[6 * el + 2];
        const A = Math.abs((X[2 * v1] - X[2 * v0]) * (X[2 * v2 + 1] - X[2 * v0 + 1]) - (X[2 * v2] - X[2 * v0]) * (X[2 * v1 + 1] - X[2 * v0 + 1])) / 2;
        this.wfMu[k] = E.mu[el]; this.wfDelta[k] = (c || 0.25) * 2 * A / m.blen[b];
      }
      this.wfK = new Float64Array(wf.length); for (let k = 0; k < wf.length; k++) this.wfK[k] = E.k[m.bElem[wf[k]]];
      this.wfHw = new Float64Array(3 * wf.length); this.wfDl = new Float64Array(3 * wf.length);
      this.wfFree = free; this._R = null;
      return wf.length;
    }
    hScaleWF() { return 1; }
    applyDir(R, U) { for (const i of this.dirIdx) R[i] = U[i] - this.gFull[i]; return R; }
    norm(v) { let s = 0; for (let i = 0; i < v.length; i++) s += v[i] * v[i]; return Math.sqrt(s); }

    /* Damped Newton. opt.rtol: also stop once the residual has dropped by this factor (loose solves inside the
       continuation); opt.partial: on running out of iterations return [false, U, rn] with the best state. */
    async newton(U0, s, tol, maxit, hist, keep, opt) {
      opt = opt || {};
      this.sNow = s;
      let U = U0.slice();
      let R = this.applyDir(this.assemble(U, s, false), U), W = null;
      // merit function: residual scaled by the row equilibration of the first Jacobian (momentum rows are forces,
      // continuity rows volume fluxes, energy rows heat flows; the raw SI norm mixes them and misjudges descent)
      const wn = (V) => { if (!W) return this.norm(V); let t = 0; for (let i = 0; i < V.length; i++) { const a = V[i] * W[i]; t += a * a; } return Math.sqrt(t); };
      let rn = wn(R), r0 = Math.max(rn, 1e-30), ru = this.norm(R);
      const ru0 = Math.max(ru, 1e-30);
      let F = (keep && keep.F) || null, refactor = !F, itStart = Date.now(), lastRatio = 1, pic = 0, picUsed = 0; const rh = [];
      for (let it = 0; it < maxit || (it < 2 * maxit && lastRatio < 0.6 && !opt.noExtend); it++) {     // still contracting well: allow extra iterations
        while (this.paused && !this.cancel) await new Promise((r) => setTimeout(r, 200));      // Pause: wait here, nothing is lost
        if (this.cancel) throw new Error("cancelled");
        hist.push(rn);
        if (!isFinite(rn) || rn > 1e8 * r0) return [false, U0, Infinity];
        const fresh = refactor || !F || pic > 0;
        if (fresh) {
          this.picard = pic > 0;
          try { this.assemble(U, s, true); } finally { this.picard = false; }
          const Ax = this.A.x, rowOf = this.rowOf;
          for (let p = 0; p < Ax.length; p++) if (this.isDir[rowOf[p]]) Ax[p] = 0;
          for (const i of this.dirIdx) Ax[this.diag[i]] = 1;
          // equilibrate rows then columns: SI problems mix entries from 1e-5 (gas viscosity) to 1e2
          // (metal conductivity); without scaling, threshold pivoting picks poor pivots and fill explodes
          const n = this.ndof, Ap = this.A.p, Ai = this.A.i, rs = new Float64Array(n), cs = new Float64Array(n);
          for (let c = 0; c < n; c++) for (let k = Ap[c]; k < Ap[c + 1]; k++) { const v = Math.abs(Ax[k]); if (v > rs[Ai[k]]) rs[Ai[k]] = v; }
          for (let i = 0; i < n; i++) rs[i] = rs[i] > 0 ? 1 / rs[i] : 1;
          for (let c = 0; c < n; c++) { let mx = 0; for (let k = Ap[c]; k < Ap[c + 1]; k++) { Ax[k] *= rs[Ai[k]]; mx = Math.max(mx, Math.abs(Ax[k])); } cs[c] = mx > 0 ? 1 / mx : 1; for (let k = Ap[c]; k < Ap[c + 1]; k++) Ax[k] *= cs[c]; }
          this.rs = rs; this.cs = cs;
          if (!W) { W = rs.slice(); this.W = W; rn = wn(R); r0 = Math.max(rn, 1e-30); }
          try { const tF = Date.now(); F = FS.luFactor(this.A, this.q, 0.001); this.tFact = (Date.now() - tF) / 1000; this.info.luNnz = F.nnz; this.info.nfact = (this.info.nfact || 0) + 1; if (keep) keep.F = F; }
          catch (err) { this.log("  linear solve failed: " + err.message); return [false, U, rn, r0]; }
        }
        const b = new Float64Array(R.length); for (let i = 0; i < R.length; i++) b[i] = -R[i] * this.rs[i];
        const tS = Date.now(), dU = FS.luSolveRefined(this.A, F, b); this.tSolve = (Date.now() - tS) / 1000;
        if (this.debugLin) { const r = FS.spmv(this.A, dU); let a = 0, c = 0; for (let i = 0; i < r.length; i++) { a += (r[i] - b[i]) ** 2; c += b[i] * b[i]; } this.log(`    linear solve: relative residual ${Math.sqrt(a / Math.max(c, 1e-300)).toExponential(2)}`); }
        for (let i = 0; i < dU.length; i++) dU[i] *= this.cs[i];
        { let d0 = 0, u0 = 1; for (let i = 0; i < dU.length; i++) { d0 = Math.max(d0, Math.abs(dU[i])); u0 = Math.max(u0, Math.abs(U[i])); }
          if (d0 / u0 < 0.1 * tol) { const Uc = U.slice(); for (let i = 0; i < Uc.length; i++) Uc[i] += dU[i]; hist.push(rn); return [true, Uc]; } }     // correction negligible: converged (no refactorisation at round-off)
        let alpha = 1, Un, Rn, rnn, rnu = Infinity;
        for (let ls = 0; ls < 6; ls++) {
          Un = new Float64Array(U.length);
          for (let i = 0; i < U.length; i++) Un[i] = U[i] + alpha * dU[i];
          const tA = Date.now(); Rn = this.applyDir(this.assemble(Un, s, false), Un); rnn = wn(Rn); this.tAsm = (Date.now() - tA) / 1000;
          rnu = this.norm(Rn);
          if (rnn < (1 - 1e-4 * alpha) * rn || (!opt.strict && rnu < (1 - 1e-4 * alpha) * ru) || rn < 1e-12) break;     // (strict: the scaled residual must fall)     // descent in the scaled or the raw residual
          alpha *= 0.5;
          if (!fresh && ls >= 1) break;   // stale Jacobian: refactor instead of backtracking further
        }
        const desc = rnn < rn || (!opt.strict && rnu < ru);
        if (!fresh && !desc) { refactor = true; this.log("    (refreshing Jacobian)"); continue; }
        if (pic > 0) {            // Picard step: full step unless the residual grows a lot (it is not a descent method)
          if (!(rnn < 3 * rn)) { this.log("    Picard step failed"); return [false, U, rn, r0]; }
          pic--; if (!pic) refactor = true;
          U = Un; R = Rn; rn = rnn; ru = rnu; lastRatio = 1;
          this.log(`    it ${it + 1}p: |R| = ${rn.toExponential(2)}`);
          await yieldNow(); continue;
        }
        if (fresh && !desc && rn > 1e-11 * Math.max(r0, 1) && picUsed < 1 && this.flow && !opt.noPicard) {
          let dm = 0, um = 1; for (let i = 0; i < U.length; i++) { dm = Math.max(dm, Math.abs(dU[i])); um = Math.max(um, Math.abs(U[i])); }
          if (!(dm / um < Math.max(tol, 1e-9) * 10)) { pic = 4; picUsed++; this.log("    no Newton descent: Picard iterations"); continue; }
        }
        if (fresh && !desc && rn > 1e-11 * Math.max(r0, 1)) {
          let dm = 0, um = 1; for (let i = 0; i < U.length; i++) { dm = Math.max(dm, Math.abs(dU[i])); um = Math.max(um, Math.abs(U[i])); }
          if (dm / um < Math.max(tol, 1e-9) * 10) { hist.push(rn); return [true, U]; }     // at round-off: the correction is negligible
          this.log("    no descent"); return [false, U, rn, r0];
        }
        let dmax = 0, umax = 1;
        for (let i = 0; i < U.length; i++) { dmax = Math.max(dmax, Math.abs(dU[i])); umax = Math.max(umax, Math.abs(Un[i])); }
        const ratio = rnn / Math.max(rn, 1e-300);
        U = Un; R = Rn; rn = rnn; ru = rnu;
        if (this.onIter) try { this.onIter(U, s, rn / r0); } catch (e) { /* a monitor must never stop the solve */ }     // per-iteration monitors (e.g. lift and drag history)
        rh.push(Math.min(rn / r0, ru / ru0));
        if (rh.length >= 8 && rh[rh.length - 1] > 0.7 * rh[rh.length - 8] && !opt.noStall) { this.log("    stalled (slow progress)"); return [false, U, rn, r0]; }    // creeping: let the caller change strategy
        refactor = fresh ? ratio > 0.3 || alpha < 1 : ratio > 0.25;      // a stale Jacobian is kept only while it contracts fast
        lastRatio = ratio;
        this.log(`    it ${it + 1}${fresh ? "" : "*"}: |R| = ${rn.toExponential(2)}  step = ${(alpha * dmax / umax).toExponential(1)}`);
        this.itTime = this.itTime == null ? (Date.now() - itStart) / 1000 : 0.7 * this.itTime + 0.3 * (Date.now() - itStart) / 1000; itStart = Date.now();
        if (this.pctx) {        // within a continuation step: residual decades gained, or iterations done (typically 4-8)
          const inner = Math.min(0.95, Math.max(0, Math.log(r0 / Math.max(rn, 1e-300)) / Math.log(1e8), (it + 1) / 8));
          this.progress(this.pctx.lo + (this.pctx.hi - this.pctx.lo) * inner);
        }
        await yieldNow();
        if (alpha * dmax / umax < tol || rn <= 1e-11 * Math.max(r0, 1) || (opt.rtol && rn <= opt.rtol * r0 && alpha * dmax / umax < 1e-3)) { hist.push(rn); return [true, U]; }
      }
      return [false, U, rn, r0];
    }

    async solve(tol) {
      if (this.flow && !this.sa && !this._inRans && !this.tr && FS.turbulenceOn && FS.turbulenceOn(this)) return FS.ransSolve(this);
      tol = tol || 1e-9;
      const t0 = Date.now(), hist = this.liveHist = [];
      delete this.info.unsteady; delete this.info.warning;
      if (!this.prog || this.prog.name !== "steady") this.beginPhase("steady", this._after);
      let U = this.U.slice();
      this.pctx = { lo: 0, hi: 0.05 };
      this.pDriven = this.flow && !this.legacy && this.pbc.some(([, p]) => p !== 0);   // pressure-driven: the driving pressure ramps with s
      this.log("  Stokes/conduction start (s = 0)");
      let [ok, Us] = await this.newton(U, 0, tol, this.flow ? 3 : 40, hist);     // heat only: converge fully (radiation is nonlinear)
      U = Us;
      if (!this.flow && this.liveH && this.liveH.length) {
        /* live natural-convection coefficients (fin channels, bcextra.js): h depends on the surface temperature, so
           conduction and h are iterated until h changes by less than 0.2 % (usually 4-6 passes) */
        const m = this.m, air = FS.matById("air");
        for (let pass = 0; pass < 25; pass++) {
          let sT = 0, sw = 0;
          for (const L of this.liveH) for (let a = 0; a < 3; a++) { const n = m.bNodes[3 * L.b + a]; sT += U[this.oT + n]; sw++; }
          const Tinf = this.liveH[0].r[2], Tm = sT / sw;
          let worst = 0;
          for (const L of this.liveH) { const r = FS.finChannelH(air, Tinf, Tm - Tinf, L.c.Sv, L.c.Lv, +this.ph.g || 9.81, this.ph.pref), h1 = pass ? 0.5 * L.r[1] + 0.5 * r.h : r.h; worst = Math.max(worst, Math.abs(h1 - L.r[1]) / h1); L.r[1] = h1; L.c.h = h1; L.c.Nu = r.Nu; }
          this.info.liveH = { h: this.liveH[0].r[1], dT: Tm - Tinf, passes: pass + 1 };
          [ok, Us] = await this.newton(U, 0, tol, 40, hist); U = Us;
          if (worst < 2e-3) break;
        }
        this.log(`  fin-channel convection: h = ${this.info.liveH.h.toFixed(2)} W/(m²·K) at a mean surface rise of ${this.info.liveH.dT.toFixed(1)} K (${this.info.liveH.passes} passes)`);
      }
      if (this.flow) {
        /* Continuation in s (convection, buoyancy and heat sources ramp from 0 to 1). Intermediate steps are
           solved loosely (only the end point must be exact). Newton falls back on a few Picard (Oseen)
           iterations when its direction gives no descent. A failed step is halved; two failures in a row, or a tiny step, hand over to
           pseudo-transient continuation, which always makes progress. */
        let sd = 0, ds = this.pDriven ? 0.25 : this.heat && this.E.bg.some((v) => v !== 0) && !this.legacy ? 0.5 : 1;   // mixed convection: start gently
        let streak = 0, nfail = 0;
        if (this.forcePTC) { U = await this.ptc(U, hist, tol); sd = 1; }
        while (sd < 1) {
          const st = Math.min(1, sd + ds), last = st >= 1;
          this.log(`  convection s = ${st.toFixed(4)}`);
          this.pctx = { lo: 0.05 + 0.95 * sd, hi: 0.05 + 0.95 * st };
          const [ok2, Un] = await this.newton(U, st, last ? tol : Math.max(tol, 1e-5), 15, hist, null, last ? null : { rtol: 1e-6 });
          if (ok2) { U = Un; sd = st; ds = Math.min(1, 2 * ds); streak = 0; }
          else {
            ds *= 0.5; streak++; this.log(`  not converged -> step ${ds}`);
            if (!this.legacy && (streak >= 3 || ds < 1 / 16 || ++nfail > 4)) { this.log("  switching to pseudo-transient continuation"); U = await this.ptc(U, hist, tol); break; }
            if (ds < 1 / 512) throw new Error("Newton continuation failed (try a finer mesh, or larger viscosity/diffusivity)");
          }
        }
      }
      return this.finishSolve(U, t0, hist);
    }
    finishSolve(U, t0, hist) {
      this.sNow = 1; this.pctx = null; this.progress(1);
      if (this.flow) for (const z of this.pinned) {             // closed zones: zero mean pressure
        const m = this.m; let s = 0, A = 0; const ds = new Set();
        for (let e = 0; e < m.nt; e++) if (this.zone[e] === z) for (let q = 0; q < NQ; q++) { A += m.wdet[e * NQ + q]; for (let k = 0; k < 3; k++) { s += m.wdet[e * NQ + q] * N1[q][k] * U[this.op + this.pmap[3 * e + k]]; ds.add(this.pmap[3 * e + k]); } }
        const mean = s / Math.max(A, 1e-300);
        for (const d of ds) U[this.op + d] -= mean;
      }
      this.U = U;
      this.info.time = (Date.now() - t0) / 1000; this.info.ndof = this.ndof; this.info.hist = hist;
      this.cache = {};
      return U;
    }

    /* Progress and time left. A run is a sequence of phases (steady solve, time stepping); within a phase
       the fraction done comes from the continuation parameter and the Newton residual drop (steady), the
       pseudo-time step (pseudo-transient) or the step count (transient). Time left = phase time left,
       extrapolated from the time spent and the fraction done, plus an estimate for the phases still to
       come; the overall fraction shown is time-based, elapsed / (elapsed + time left). */
    beginPhase(name, after, prior) {
      const now = Date.now();
      this.prog = Object.assign(this.prog || { t0: now }, { name, pf: 0, phaseStart: now, after: after || null, prior: prior || null, eta: prior != null ? prior + (after ? after() : 0) : this.prog ? this.prog.eta : null, tEta: now });   // a phase with its own cost estimate starts from it
      this.progress(0);
    }
    progress(pf) {
      const P = this.prog; if (!P) return;
      const now = Date.now(); P.pf = Math.max(P.pf, Math.min(1, pf || 0));
      const el = (now - P.phaseStart) / 1000, tot = (now - P.t0) / 1000;
      if (P.pf > 0.02 && el > 0.3) {
        let e = el * (1 - P.pf) / P.pf;
        if (P.prior != null) { const w = Math.min(1, P.pf * 5); e = w * e + (1 - w) * P.prior * (1 - P.pf); }    // early in a phase, trust the prior estimate
        e += P.after ? P.after() : 0;
        if (P.eta == null) P.eta = e; else { const c = Math.max(0, P.eta - (now - (P.tEta || now)) / 1000), k = c > 2 * e || e > 2 * c ? 0.3 : 0.6; P.eta = k * c + (1 - k) * e; }     // smoothed, counting down; catches up faster when far off
        P.tEta = now;
      }
      if (P.pf >= 1 && !P.after) P.eta = 0;                   // finished
      const f = P.eta != null ? tot / (tot + P.eta) : 0;
      if (this.onProgress && (now - (P.last || 0) > 250 || pf >= 1)) { P.last = now; try { this.onProgress({ f: Math.min(1, f), eta: P.eta, phase: P.name, elapsed: tot }); } catch (e) { /* display only */ } }
    }

    /* relative change between two states: velocity against the largest speed, temperature against
       the temperature range */
    change(U, Un) {
      const n2 = this.m.n2; let du = 0, um = 1e-12, dT = 0, Tlo = Infinity, Thi = -Infinity;
      if (this.flow) for (let i = 0; i < 2 * n2; i++) { du = Math.max(du, Math.abs(Un[i] - U[i])); um = Math.max(um, Math.abs(Un[i])); }
      if (this.heat) for (let i = this.oT; i < this.oT + n2; i++) { dT = Math.max(dT, Math.abs(Un[i] - U[i])); Tlo = Math.min(Tlo, Un[i]); Thi = Math.max(Thi, Un[i]); }
      return Math.max(this.flow ? du / um : 0, this.heat ? dT / Math.max(Thi - Tlo, 1e-6) : 0);
    }

    /* Pseudo-transient continuation (backward Euler in a fictitious time with a growing step) for
       steady states that the Reynolds-number continuation finds hard, typically strong buoyancy at
       low speed. Each pseudo step is damped by the inertia term; as the step grows the iteration
       becomes Newton's method on the steady equations, which finishes the solve. */
    async ptc(U, hist, tol) {
      /* Local pseudo-time step per element: dt_e = CFL h_e / (|u| + 2 nu / h_e) for momentum and
         CFL h_e / (|u| + 2 a / h_e) for heat (a = k / rho c), so every element advances at its own stable
         pace. The CFL number grows as the steady residual falls (switched evolution relaxation) and is cut
         back when a step fails; once it is large the iteration is Newton's method on the steady equations.
         If no steady state is reached (unsteady flow), the state with the smallest residual is returned with
         a warning instead of failing. */
      const m = this.m, E = this.E, n2 = m.n2, nt = m.nt;
      const he = new Float64Array(nt);
      for (let e = 0; e < nt; e++) { let A = 0; for (let q = 0; q < NQ; q++) A += m.wdet[e * NQ + q]; he[e] = Math.sqrt(2 * Math.abs(A)); }
      const steadyRes = (V) => { const t = this.tr; this.tr = null; const R = this.applyDir(this.assemble(V, 1, false), V), W = this.W; this.tr = t;
        if (!W) return this.norm(R); let r = 0; for (let i = 0; i < R.length; i++) { const a = R[i] * W[i]; r += a * a; } return Math.sqrt(r); };
      const loc = new Float64Array(2 * nt);
      const setLoc = (V, cfl) => {
        for (let e = 0; e < nt; e++) {
          let um = 0; for (let i = 0; i < 6; i++) { const nn = m.conn[6 * e + i]; um = Math.max(um, Math.hypot(V[this.ou + nn] || 0, V[this.ov + nn] || 0)); }
          if (!this.flow || !E.fluid[e]) um = 0;
          const h = he[e], nu = E.mu[e] / Math.max(E.rho[e], 1e-30), al = E.k[e] / Math.max(E.rc[e], 1e-30);
          loc[2 * e] = (um + 2 * nu / h) / (cfl * h);
          loc[2 * e + 1] = (um + 2 * al / h) / (cfl * h);
        }
      };
      const pc = this.pctx; this.pctx = null; const lo = pc ? pc.lo : 0;
      let cfl = this.ptcCfl0 || 1, r = steadyRes(U); const r0 = r; if (this.ptcRef != null) this.ptcRef = Math.max(this.ptcRef, r);
      let best = { U, r }, fails = 0;
      this.log(`  pseudo-time: steady residual ${r.toExponential(2)}`);
      this.ptcDone = false; this._ptcStill = 0;
      const maxSteps = this.ptcMaxSteps || 400;   // a segregated outer loop (RANS) may cap the steps per call and come back
      for (let step = 1; step <= maxSteps; step++) {
        if (this.cancel) throw new Error("cancelled");
        setLoc(U, cfl);
        this.tr = { loc, U0: U };
        const [ok, Un, rn, rs0] = await this.newton(U, 1, 1e-4, 3, hist, null, { rtol: 1e-3, noExtend: true, noPicard: true });
        this.tr = null;
        const accept = ok || (isFinite(rn) && rn < 0.5 * rs0);
        const rNew = accept ? steadyRes(Un) : Infinity;
        if (!accept || !(rNew < 10 * r)) {
          cfl *= 0.35; fails++;
          this.log(`  pseudo-time step ${step} rejected -> CFL ${cfl.toPrecision(2)}`);
          if (cfl < 1e-3 || fails > 40) break;
          continue;
        }
        const ch = this.change(U, Un);
        U = Un;
        cfl = Math.min(1e8, cfl * Math.min(4, Math.max(0.5, Math.pow(r / Math.max(rNew, 1e-300), 1.2))) * (ok ? 1.5 : 1));   // SER
        r = rNew;
        if (r < best.r) best = { U, r };
        let vm = 0; if (this.flow) for (let i = 0; i < n2; i++) vm = Math.max(vm, Math.hypot(U[i], U[n2 + i]));
        this.log(`  pseudo-time step ${step}: CFL ${cfl.toPrecision(2)}, residual ${r.toExponential(2)}, change ${ch.toExponential(1)}, max speed ${vm.toPrecision(3)} m/s`);
        this.progress(lo + (1 - lo) * Math.min(0.95, Math.max(Math.log(cfl) / Math.log(1e6), Math.log(r0 / Math.max(r, 1e-300)) / Math.log(1e8), 0)));
        if (cfl > 1e4 || r < 1e-6 * r0 || ch < 1e-6) {
          const [ok2, Uf] = await this.newton(U, 1, tol, 15, hist);
          if (ok2) { this.ptcDone = true; return Uf; }
          // the state no longer moves at all and Newton cannot lower the residual further: a residual floor
          // (a kink such as a wall function's laminar/log switch or backflow at an opening), i.e. converged
          if (ch < 1e-9 && ++this._ptcStill >= 3 && r < 1e-2 * Math.max(r0, this.ptcRef || 0)) { this.ptcDone = true; this.info.residualFloor = r; this.log(`  steady to a residual floor of ${r.toExponential(2)}`); return U; }
          this.log("  final Newton did not converge: more pseudo-time steps");
          cfl = Math.min(cfl, 1e3);
        }
        await yieldNow();
      }
      // no steady state found: return the best state, flagged
      if (this.ptcMaxSteps) { this.ptcCflLast = cfl; this.ptcRes = r; return U; }               // capped by the caller: hand back the latest state, the outer loop continues
      this.info.unsteady = true;
      this.info.warning = "No exact steady state: the flow appears to be unsteady (vortex shedding or a wandering jet). The result shown is the most nearly steady state found; run a transient analysis to see the time-dependent flow.";
      this.log("  WARNING: " + this.info.warning);
      (this.warnings = this.warnings || []).unshift("No exact steady state (unsteady flow): showing the most nearly steady state. Try a transient analysis.");
      return best.U;
    }

    /* Transient analysis with BDF2 (first step backward Euler), constant time step.
       mode "thermal": the steady state is solved first (it is the answer at t -> infinity); then the
         flow is frozen at that steady flow and the temperature is marched from the initial
         temperature T0 (heat switched on at t = 0). Accurate when the flow settles much faster than
         the solids heat up (heat sinks, electronics), and cheap: the system is linear in T, so one
         factorisation serves every step.
       mode "coupled": velocity, pressure and temperature are marched together from rest at T0. */
    async transient() {
      const o = Object.assign({ dt: 1, tEnd: 60, every: 1, mode: "thermal" }, this.ph.transient || {});
      const dt = +o.dt, nstep = Math.max(1, Math.round(+o.tEnd / dt));
      if (!(dt > 0)) throw new Error("Time step must be > 0");
      const thermal = (o.mode !== "coupled" && this.heat) || !this.flow;     // flow only: always coupled (unsteady flow)
      if (thermal && !this.heat) throw new Error("A transient needs flow or heat switched on");
      const every = Math.max(1, Math.round(+o.every || 1), Math.ceil(nstep / 150));     // at most ~150 saved frames
      const t0 = Date.now(), n2 = this.m.n2;
      const T0 = o.T0 != null && isFinite(+o.T0) ? +o.T0 : this.legacy ? 0 : +this.ph.Tref || 0;
      let U, saveDir = [this.dirIdx, this.isDir, this.gFull], sa = null;
      // before the time stepping, estimate its cost from the measured Newton iteration time: a frozen-flow
      // step is about one residual assembly and one solve with a stored factorisation; a coupled step a few
      // Newton iterations
      const stepCost = () => (thermal ? 2.5 * (this.tAsm || 0.1) + 1.5 * (this.tSolve || 0.1) + 0.01 * (this.tFact || 1) : 2.5 * (this.itTime || 0.5)) * nstep;   // (tFact is the coupled system's: the temperature-only factorisation is far cheaper and rarely redone)
      if (thermal) {
        this.prog = null; this._after = stepCost;
        await this.solve();                                  // steady state
        this._after = null;
        this.steady = this.U.slice(); this.steadyDiag = this.diagnostics();
        this.log(`  steady state found; marching the temperature from ${T0} K (flow frozen)`);
        U = this.steady.slice(); saveDir = [this.dirIdx, this.isDir, this.gFull];   // (a turbulent steady state may have changed the wall conditions)
        if (this.flow) {                                     // freeze u, v, p as Dirichlet values
          const isDir = this.isDir.slice(), gFull = this.gFull.slice(), idx = Array.from(this.dirIdx);
          for (let i = 0; i < this.ndof; i++) if ((i < this.oT || i >= this.op) && !isDir[i]) { isDir[i] = 1; gFull[i] = U[i]; idx.push(i); }
          this.isDir = isDir; this.gFull = gFull; this.dirIdx = Int32Array.from(idx);
        }
      } else {
        U = new Float64Array(this.ndof);
        // unsteady RANS: Spalart-Allmaras advanced once per time step behind the flow (quasi-steady turbulence)
        if (this.flow && FS.turbulenceOn && FS.turbulenceOn(this)) {
          sa = FS.ransSetup(this); this._inRans = false; saveDir = [this.dirIdx, this.isDir, this.gFull];
          sa.applyMu(1, 0, U); this.log(`  unsteady RANS (Spalart–Allmaras), Re ≈ ${Math.round(FS.reynolds(this)).toLocaleString()}`);
          this.info.turbulent = { model: "Spalart–Allmaras (unsteady)", Re: FS.reynolds(this) };
        }
      }
      if (this.heat) for (let i = 0; i < n2; i++) U[this.oT + i] = T0;
      for (const i of this.dirIdx) U[i] = this.gFull[i];
      const frames = [], keep = {}, hist = this.liveHist = [];
      this.beginPhase("transient", null, this.prog && this.prog.name === "steady" ? stepCost() : null);
      this.history = { t: [], Tmax: [], areas: this.areaList() };
      if (this.steady && this.heat) { const sv = this.areaTmax(this.steady); this.history.areas.forEach((ar, k) => (ar.steady = sv[k])); let T = -Infinity; for (let i = 0; i < n2; i++) T = Math.max(T, this.steady[this.oT + i]); this.history.steadyMax = T; }
      const record = (t, U) => {
        this.history.t.push(t);
        if (this.heat) { const mx = this.areaTmax(U); let T = -Infinity; for (let i = 0; i < n2; i++) T = Math.max(T, U[this.oT + i]); this.history.Tmax.push(T); this.history.areas.forEach((a, k) => a.T.push(mx[k])); }
      };
      const save = (t, U, k) => { this.U = U; this._R = null; frames.push({ t, U: U.slice(), step: k, diag: this.diagnostics() }); };
      this.tr = null; save(0, U, 0); record(0, U);
      let Uold = U, Uolder = null;
      try {
        for (let k = 1; k <= nstep; k++) {
          while (this.paused && !this.cancel && !this.stopKeep) await new Promise((r) => setTimeout(r, 200));
          if (this.cancel) throw new Error("cancelled");
          if (this.stopKeep) {                      // Stop & keep: end here, with every step computed so far
            if (frames[frames.length - 1].step !== k - 1) save((k - 1) * dt, Uold, k - 1);
            this.log(`  stopped at t = ${((k - 1) * dt).toPrecision(4)} (step ${k - 1}/${nstep})`); this.info.stoppedAt = k - 1; break;
          }
          const H = new Float64Array(this.ndof), bdf2 = k > 1, a0 = bdf2 ? 1.5 / dt : 1 / dt;
          for (let i = 0; i < this.ndof; i++) H[i] = bdf2 ? (2 * Uold[i] - 0.5 * Uolder[i]) / dt : Uold[i] / dt;
          if (k === 2) keep.F = null;                        // a0 changed
          this.tr = { a0, H, frozen: thermal };
          const U0 = Uold;
          let [ok, Un] = await this.newton(U0, 1, 1e-8, 12, hist, keep);
          if (!ok) { keep.F = null; [ok, Un] = await this.newton(U0, 1, 1e-8, 20, hist, keep); }
          for (let nsub = 4; !ok && nsub <= 16; nsub *= 2) {     // a hard step: retry it as backward-Euler sub-steps
            this.log(`  step ${k}: ${nsub} sub-steps`); let Us = U0, okS = true;
            for (let j = 0; j < nsub && okS; j++) {
              const h = dt / nsub, Hs = new Float64Array(this.ndof); for (let i = 0; i < this.ndof; i++) Hs[i] = Us[i] / h;
              this.tr = { a0: 1 / h, H: Hs, frozen: thermal }; const kk = {};
              const [o2, U2] = await this.newton(Us, 1, 1e-8, 20, hist, kk); okS = o2; if (o2) Us = U2;
            }
            this.tr = { a0, H, frozen: thermal }; keep.F = null;
            if (okS) { ok = true; Un = Us; }
          }
          if (!ok) throw new Error(`time step ${k} (t = ${(k * dt).toPrecision(4)} s) did not converge: use a smaller time step`);
          Uolder = Uold; Uold = Un;
          if (sa) { this.tr = null; this.assemble(Un, 1, false); if (sa.updWall) sa.updWall(); sa.step(Un, 2); sa.applyMu(k < 3 ? 1 : 0.5, 0, Un); keep.F = null; }
          const t = k * dt; record(t, Un);
          if (this.onStep) { const U0 = this.U, C0 = this.cache; this.U = Un; this._R = null; this.cache = {}; try { this.onStep(t, Un); } finally { this.U = U0; this._R = null; this.cache = C0; } }   // per-step probes (forces, monitors); fields are re-sampled from this step
          if (k % every === 0 || k === nstep) { this.log(`  t = ${t.toPrecision(4)}  (step ${k}/${nstep})`); save(t, Un, k); }
          this.progress(k / nstep);
          if (k % 2 === 0) await yieldNow();
        }
      } finally {
        [this.dirIdx, this.isDir, this.gFull] = saveDir;
      }
      this.tr = null; this.frames = frames; this.nframes = frames.length; this.times = frames.map((f) => f.t);
      this.info.time = (Date.now() - t0) / 1000; this.info.ndof = this.ndof; this.info.hist = hist; this.info.steps = this.info.stoppedAt != null ? this.info.stoppedAt : nstep; this.info.transient = o.mode;
      await this.loadFrame(frames.length - 1);
      return this.U;
    }
    async loadFrame(k) {
      const f = this.frames[k]; this.frame = k; this.t = f.t; this.U = f.U; this._R = null; this.cache = {}; this.frameDiag = f.diag;
    }
    /* a state between saved frames k and k+1 (a in [0, 1)), for smooth playback; values are blended linearly */
    blendFrame(k, a) {
      const A = this.frames[k], B = this.frames[Math.min(k + 1, this.frames.length - 1)];
      if (!(a > 0) || A === B) return this.loadFrame(k);
      const U = new Float64Array(A.U.length); for (let i = 0; i < U.length; i++) U[i] = A.U[i] + a * (B.U[i] - A.U[i]);
      this.frame = k; this.t = A.t + a * (B.t - A.t); this.U = U; this._R = null; this.cache = {}; this.frameDiag = a < 0.5 ? A.diag : B.diag;
    }
    /* heated / solid areas tracked over time: every area that has a heat source or is solid */
    areaList() {
      const R = this.regions, out = [];
      R.faces.forEach((f, i) => {
        if (f.mat.kind === "void" || !(f.q || f.mat.kind === "solid")) return;
        const ra = f.assigned >= 0 ? this.sk.regions[f.assigned] : null, mat = f.mat.name.split(" (")[0];
        out.push({ face: i, name: ra && ra.label ? `${ra.label} (${mat})` : mat + (f.q ? " (heated)" : ""), q: +f.q || 0, T: [] });
      });
      if (!out.length) R.faces.forEach((f, i) => { if (f.mat.kind === "fluid") out.push({ face: i, name: f.mat.name.split(" (")[0] + " (hottest point)", q: 0, T: [] }); });
      return out.slice(0, 12);
    }
    areaTmax(U) {
      const m = this.m, A = this.history.areas, idx = new Map(A.map((a, k) => [a.face, k])), mx = A.map(() => -Infinity);
      for (let e = 0; e < m.nt; e++) { const k = idx.get(m.reg[e]); if (k == null) continue; for (let j = 0; j < 6; j++) { const T = U[this.oT + m.conn[6 * e + j]]; if (T > mx[k]) mx[k] = T; } }
      return mx;
    }

    field(name) {
      if (!this.cache) this.cache = {};
      if (this.cache[name]) return this.cache[name];
      const m = this.m, n2 = m.n2, U = this.U, out = new Float64Array(n2);
      if (name === "u") out.set(U.subarray(this.ou, this.ou + n2));
      else if (name === "v") out.set(U.subarray(this.ov, this.ov + n2));
      else if (name === "T") out.set(U.subarray(this.oT, this.oT + n2));
      else if (name === "speed") { for (let i = 0; i < n2; i++) out[i] = Math.hypot(U[this.ou + i], U[this.ov + i]); }
      else if (name === "nut") {        // eddy viscosity / molecular viscosity (turbulent runs; 0 when laminar)
        if (this.sa) {
          const nt = this.sa.nut(), nu = this.sa.nu, c = m.conn;
          for (let e = 0; e < m.nt; e++) for (let k = 0; k < 3; k++) { const a = c[6 * e + k], b = c[6 * e + (k + 1) % 3]; out[a] = nt[a] / nu; out[c[6 * e + 3 + k]] = 0.5 * (nt[a] + nt[b]) / nu; }
        }
      }
      else if (name === "p") {
        for (let e = 0; e < m.nt; e++) {
          if (!this.E.fluid[e]) continue;
          for (let k = 0; k < 3; k++) {
            const pa = U[this.op + this.pmap[3 * e + k]], pb = U[this.op + this.pmap[3 * e + (k + 1) % 3]];
            out[m.conn[6 * e + k]] = pa; out[m.conn[6 * e + 3 + k]] = 0.5 * (pa + pb);
          }
        }
      } else if (name === "vort") {   // nodal average of dv/dx - du/dy
        const cnt = new Float64Array(n2);
        for (let e = 0; e < m.nt; e++) {
          const X = [], ue = [], ve = [];
          for (let i = 0; i < 6; i++) { const n = m.conn[6 * e + i]; X.push([m.X[2 * n], m.X[2 * n + 1]]); ue.push(U[this.ou + n]); ve.push(U[this.ov + n]); }
          const ref = [[0, 0], [1, 0], [0, 1], [0.5, 0], [0.5, 0.5], [0, 0.5]];
          for (let i = 0; i < 6; i++) {
            const g = gradAt(X, ref[i], ue), h = gradAt(X, ref[i], ve);
            const n = m.conn[6 * e + i]; out[n] += h[0] - g[1]; cnt[n]++;
          }
        }
        for (let i = 0; i < n2; i++) out[i] /= cnt[i] || 1;
      } else if (name === "diss") {   // viscous dissipation Φ = μ (2 u_x² + 2 v_y² + (u_y + v_x)²) [W/m³]: where flow energy turns into heat
        const cnt = new Float64Array(n2);
        for (let e = 0; e < m.nt; e++) {
          if (!this.E.fluid[e]) continue;
          const X = [], ue = [], ve = [], mu = this.E.mu[e];
          for (let i = 0; i < 6; i++) { const n = m.conn[6 * e + i]; X.push([m.X[2 * n], m.X[2 * n + 1]]); ue.push(U[this.ou + n]); ve.push(U[this.ov + n]); }
          const ref = [[0, 0], [1, 0], [0, 1], [0.5, 0], [0.5, 0.5], [0, 0.5]];
          for (let i = 0; i < 6; i++) {
            const g = gradAt(X, ref[i], ue), h = gradAt(X, ref[i], ve), sh = g[1] + h[0];
            const n = m.conn[6 * e + i]; out[n] += mu * (2 * g[0] * g[0] + 2 * h[1] * h[1] + sh * sh); cnt[n]++;
          }
        }
        for (let i = 0; i < n2; i++) out[i] /= cnt[i] || 1;
      }
      this.cache[name] = out;
      return out;
    }

    locator() {
      if (this._loc) return this._loc;
      const m = this.m, X = m.X;
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (let i = 0; i < m.nv; i++) { x0 = Math.min(x0, X[2 * i]); x1 = Math.max(x1, X[2 * i]); y0 = Math.min(y0, X[2 * i + 1]); y1 = Math.max(y1, X[2 * i + 1]); }
      const nc = Math.max(4, Math.ceil(Math.sqrt(m.nt))), cx = (x1 - x0) / nc || 1, cy = (y1 - y0) / nc || 1;
      const cells = Array.from({ length: nc * nc }, () => []);
      for (let e = 0; e < m.nt; e++) {
        let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
        for (let k = 0; k < 6; k++) { const n = m.conn[6 * e + k]; a0 = Math.min(a0, X[2 * n]); a1 = Math.max(a1, X[2 * n]); b0 = Math.min(b0, X[2 * n + 1]); b1 = Math.max(b1, X[2 * n + 1]); }
        const i0 = Math.max(0, Math.floor((a0 - x0) / cx)), i1 = Math.min(nc - 1, Math.floor((a1 - x0) / cx));
        const j0 = Math.max(0, Math.floor((b0 - y0) / cy)), j1 = Math.min(nc - 1, Math.floor((b1 - y0) / cy));
        for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) cells[j * nc + i].push(e);
      }
      this._loc = { x0, y0, cx, cy, nc, cells };
      return this._loc;
    }
    locate(x, y) {   // -> [e, xi, eta] or null (straight-sided inverse map)
      const L = this.locator(), m = this.m, X = m.X;
      const fi = (x - L.x0) / L.cx, fj = (y - L.y0) / L.cy, eps = 1e-9;
      if (!(fi >= -eps && fj >= -eps && fi <= L.nc + eps && fj <= L.nc + eps)) return null;   // (also NaN coordinates)
      const i = Math.min(L.nc - 1, Math.max(0, Math.floor(fi))), j = Math.min(L.nc - 1, Math.max(0, Math.floor(fj)));
      let best = null, bd = -Infinity;
      for (const e of L.cells[j * L.nc + i]) {
        const a = m.conn[6 * e], b = m.conn[6 * e + 1], c = m.conn[6 * e + 2];
        const ax = X[2 * a], ay = X[2 * a + 1], bx = X[2 * b] - ax, by = X[2 * b + 1] - ay, cx = X[2 * c] - ax, cy = X[2 * c + 1] - ay;
        const d = bx * cy - cx * by, px = x - ax, py = y - ay;
        const xi = (px * cy - cx * py) / d, eta = (bx * py - px * by) / d;
        const mn = Math.min(xi, eta, 1 - xi - eta);
        if (mn >= -1e-9) return [e, xi, eta];
        if (mn > bd && mn > -0.02) { bd = mn; best = [e, xi, eta]; }
      }
      // tolerate points just outside straight edges near curved boundary
      return best;
    }
    evaluate(x, y, name) {
      const loc = this.locate(x, y); if (!loc) return NaN;
      const [e, xi, eta] = loc, m = this.m;
      if (name === "p") { if (!this.flow || !this.E.fluid[e]) return NaN; const L = [1 - xi - eta, xi, eta]; let s = 0; for (let k = 0; k < 3; k++) s += L[k] * this.U[this.op + this.pmap[3 * e + k]]; return s; }
      if (name === "k") return this.E.k[e];
      if (name === "region") return m.reg[e];
      const f = this.field(name), [N] = p2(xi, eta);
      let s = 0; for (let i = 0; i < 6; i++) s += N[i] * f[m.conn[6 * e + i]];
      return s;
    }
    entNodes(eid) { const m = this.m, s = new Set(); for (let b = 0; b < m.nb; b++) if (m.bTag[b] === eid) for (let a = 0; a < 3; a++) s.add(m.bNodes[3 * b + a]); for (const ie of m.ifaceEdges) if (ie.ent === eid) { s.add(ie.a); s.add(ie.m); s.add(ie.b); } return Array.from(s); }
    elemAt(x, y) { const l = this.locate(x, y); return l ? l[0] : -1; }
    reactions() { if (!this._R) this._R = this.assemble(this.U, 1, false); return this._R; }
    force(eid) {
      const R = this.reactions(); let fx = 0, fy = 0;
      for (const n of this.entNodes(eid)) { fx -= R[this.ou + n]; fy -= R[this.ov + n]; }
      return [fx, fy];
    }
    heatIn(eid) {
      const e = this.sk.byId(eid), m = this.m, h = e.bc.heat;
      if (h === "temperature") { const R = this.reactions(); let q = 0; for (const n of this.entNodes(eid)) q += R[this.oT + n]; return q; }
      let q = 0;
      for (let b = 0; b < m.nb; b++) {
        if (m.bTag[b] !== eid) continue;
        if (h === "flux") q += +e.bc.heatVal[0] * m.blen[b];
        else if (h === "convection" || h === "radiation" || h === "convrad") for (let g = 0; g < 3; g++) {
          let T = 0; for (let a = 0; a < 3; a++) T += NE[g][a] * this.U[this.oT + m.bNodes[3 * b + a]];
          const Tinf = +e.bc.heatVal[1], w = m.bw[3 * b + g];
          if (h !== "radiation") q -= (e.bc.hcorr && e.bc.hcorr.h ? e.bc.hcorr.h : +e.bc.heatVal[0]) * (T - Tinf) * w;   // (live fin-channel h when set)
          if (h !== "convection") q -= +e.bc.heatVal[h === "radiation" ? 0 : 2] * SIGMA * (T ** 4 - Tinf ** 4) * w;
        }
      }
      return q;
    }
    diagnostics() {
      if (this.frameDiag && !this.tr) return this.frameDiag;
      const m = this.m, U = this.U, d = {};
      let flux = 0, inflow = 0, adv = 0;
      if (this.flow) {
        for (let b = 0; b < m.nb; b++) for (let g = 0; g < 3; g++) {
          let u = 0, v = 0, T = 0;
          for (let a = 0; a < 3; a++) { const n = m.bNodes[3 * b + a]; u += NE[g][a] * U[this.ou + n]; v += NE[g][a] * U[this.ov + n]; if (this.heat) T += NE[g][a] * U[this.oT + n]; }
          const un = (u * m.bnx[3 * b + g] + v * m.bny[3 * b + g]) * m.bw[3 * b + g];
          flux += un; if (un < 0) inflow -= un; adv += this.E.rc[m.bElem[b]] * T * un;
        }
        let dv = 0, gr = 0;
        for (let e = 0; e < m.nt; e++) if (this.E.fluid[e]) for (let q = 0; q < NQ; q++) {
          let ux = 0, uy = 0, vx = 0, vy = 0;
          for (let j = 0; j < 6; j++) { const n = m.conn[6 * e + j], jj = (e * 6 + j) * NQ + q; ux += m.dNx[jj] * U[this.ou + n]; uy += m.dNy[jj] * U[this.ou + n]; vx += m.dNx[jj] * U[this.ov + n]; vy += m.dNy[jj] * U[this.ov + n]; }
          const w = m.wdet[e * NQ + q]; dv += w * (ux + vy) ** 2; gr += w * (ux * ux + uy * uy + vx * vx + vy * vy);
        }
        Object.assign(d, { netOutflow: flux, inflow, divRel: Math.sqrt(dv / Math.max(gr, 1e-300)) });
        if (this.heat) {   // advected heat, consistent with the discrete energy equation: int rho cp u.grad T
          adv = 0;
          for (let e = 0; e < m.nt; e++) if (this.E.fluid[e]) for (let q = 0; q < NQ; q++) {
            let uq = 0, vq = 0, Tx = 0, Ty = 0;
            for (let j = 0; j < 6; j++) { const n = m.conn[6 * e + j], jj = (e * 6 + j) * NQ + q, N = N2[q][j]; uq += N * U[this.ou + n]; vq += N * U[this.ov + n]; Tx += m.dNx[jj] * U[this.oT + n]; Ty += m.dNy[jj] * U[this.oT + n]; }
            adv += this.E.rc[e] * m.wdet[e * NQ + q] * (uq * Tx + vq * Ty);
          }
        }
      }
      if (this.heat) {
        const R = this.reactions(), done = new Set(), per = {};
        let tot = 0, abs = 0;
        for (const e of this.sk.entities) {
          let q;
          if (e.bc.heat === "temperature") { q = 0; for (const n of this.entNodes(e.id)) if (!done.has(n)) { done.add(n); q += R[this.oT + n]; } }
          else q = this.heatIn(e.id);
          per[e.id] = q; tot += q; abs += Math.abs(q);
        }
        let src = 0; for (let e = 0; e < m.nt; e++) if (this.E.q[e]) { let a = 0; for (let q = 0; q < NQ; q++) a += m.wdet[e * NQ + q]; src += this.E.q[e] * a; }
        let stor = 0;                                        // transient: heat stored per second, int rho cp dT/dt
        if (this.tr) for (let e = 0; e < m.nt; e++) for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) { const n = m.conn[6 * e + j]; stor += this.E.rc[e] * m.M[e * 36 + i * 6 + j] * (this.tr.a0 * U[this.oT + n] - this.tr.H[this.oT + n]); }
        d.heatPer = per; d.advOut = adv; d.heatSource = src; d.stored = stor;
        d.energyRel = Math.abs(tot + src - adv - stor) / Math.max(abs + Math.abs(src) + Math.abs(adv) + Math.abs(stor), 1e-30);
      }
      return d;
    }
  }
  function gradAt(X, ref, f) {
    const [, dN] = p2(ref[0], ref[1]);
    let J00 = 0, J01 = 0, J10 = 0, J11 = 0, gx = 0, gy = 0;
    for (let i = 0; i < 6; i++) { J00 += X[i][0] * dN[i][0]; J01 += X[i][0] * dN[i][1]; J10 += X[i][1] * dN[i][0]; J11 += X[i][1] * dN[i][1]; gx += f[i] * dN[i][0]; gy += f[i] * dN[i][1]; }
    const det = J00 * J11 - J01 * J10;
    return [(gx * J11 - gy * J10) / det, (-gx * J01 + gy * J00) / det];
  }
  FS.gradAt = gradAt;
  FS.Solver = Solver;
})(FS);
if (typeof module !== "undefined") module.exports = FS;

