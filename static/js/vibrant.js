/* Copyright (c) 2026 Ryan Liu. All rights reserved. Multiphysics Studio Student - proprietary; see LICENSE.md.
   Copying, redistributing or reselling this file or the app is prohibited without written permission. */
/* vibrant.js - real-time interactive flow for "super vibrant mode".
   A fast grid solver (stable fluids: semi-Lagrangian advection, pressure projection by Jacobi iterations,
   Boussinesq buoyancy, vorticity confinement) on the model's own geometry: fluid areas flow, solid areas
   conduct heat, empty areas are walls. Inlets push fluid in, open edges let it out, heated edges and heat
   sources warm it. Touch adds heat, cold, suction (negative pressure), push (positive pressure) or stirs.
   It is for exploring and showing flow; quantitative results come from the finite-element solver. After a
   solve it follows that solution (opt.guide): it starts from the solved velocity on a grid fine enough for the
   mesh, relaxes back to it after every touch, and shows the solved pressure, so it looks like the Results view. */
var FS = (typeof FS !== "undefined") ? FS : {};
(function (FS) {
  "use strict";
  const FLUID = 1, SOLID = 2, WALL = 0, OPEN = 3;     // OPEN: just outside an outlet, where the flow leaves
  class VibrantSim {
    constructor(sk, opt) {
      opt = opt || {};
      this.sk = sk; this.opt = opt;
      const [lo, hi] = sk.bbox(), w = Math.max(hi[0] - lo[0], 1e-9), h = Math.max(hi[1] - lo[1], 1e-9), N = Math.max(32, Math.min(320, opt.res || 140));
      // at least ~24 cells across the narrow side (channels), at most ~60 000 cells in all
      let dx = Math.min(Math.max(w, h) / N, Math.min(w, h) / 24);
      // with a solved flow to follow: cells no larger than about 1.5 of its mesh elements, so thin channels resolve
      const G = opt.guide && opt.guide.flow && opt.guide.U && opt.guide.m ? opt.guide : null;
      if (G) { const m = G.m, X = m.X, hs = []; for (let e = 0; e < m.nt; e += Math.max(1, (m.nt / 400) | 0)) { const a = m.conn[6 * e], b = m.conn[6 * e + 1]; hs.push(Math.hypot(X[2 * b] - X[2 * a], X[2 * b + 1] - X[2 * a + 1])); } hs.sort((a, b) => a - b); dx = Math.min(dx, 1.5 * hs[hs.length >> 1]); }
      if ((w / dx) * (h / dx) > 60000) dx = Math.sqrt(w * h / 60000);
      // three spare cells on every side: room for the open cells outside outlets on the model's edge
      this.NX = Math.max(8, Math.round(w / dx) + 6); this.NY = Math.max(8, Math.round(h / dx) + 6);
      this.dx = dx; this.x0 = lo[0] - 3 * dx; this.y0 = lo[1] - 3 * dx;
      const n = this.NX * this.NY;
      this.kind = new Uint8Array(n); this.u = new Float32Array(n); this.v = new Float32Array(n); this.u2 = new Float32Array(n); this.v2 = new Float32Array(n);
      this.T = new Float32Array(n); this.T2 = new Float32Array(n); this.p = new Float32Array(n); this.w = new Float32Array(n); this.div = new Float32Array(n); this.src = new Float32Array(n);
      this.pFix = new Float32Array(n).fill(NaN);          // open edges: fixed pressure
      // inlet velocity setting (live): multiplies the speed at inlets and moving walls, and the driving pressure at
      // pressure-driven openings, so flows driven either way speed up or slow down together
      this.inScale = opt && isFinite(+opt.inlet) ? Math.max(0, Math.min(3, +opt.inlet)) : 1;
      this.uIn = new Float32Array(n); this.vIn = new Float32Array(n); this.inl = new Uint8Array(n);
      this.Tfix = new Float32Array(n).fill(NaN); this.Tadd = new Float32Array(n); this.Trel = new Float32Array(n); this.Tinf = new Float32Array(n);
      this.time = 0; this.touches = new Map();
      this.classify(); this.boundaries();
      if (G) this.follow(G);
    }
    /* follow a solved (finite-element) flow: its velocity on the grid, scaled to the on-screen speed, is where the
       flow starts and what it relaxes back to after a touch; its pressure is shown as the pressure field */
    follow(s) {
      const K = this.kind, n = K.length, U = this.opt.flowSpeed == null ? 1 : this.opt.flowSpeed;
      const uG = new Float32Array(n), vG = new Float32Array(n), pG = new Float32Array(n).fill(NaN), m = s.m;
      let vmax = 0; for (let i = 0; i < m.n2; i++) vmax = Math.max(vmax, Math.hypot(s.U[s.ou + i], s.U[s.ov + i]));
      if (!(vmax > 0)) return;
      const sc = 0.33 * Math.max(this.NX, this.NY) * U / vmax / this.dx;      // world velocity -> cells per second
      let ok = 0; const P = FS.meshParts ? FS.meshParts(m) : { of: new Int32Array(m.nt), n: 1 }, part = new Int16Array(n).fill(-1);
      for (let k = 0; k < n; k++) {
        if (K[k] !== FLUID) continue;
        const [x, y] = this.cellXY(k % this.NX, (k / this.NX) | 0), l = s.locate(x, y); if (!l) continue;
        const [e, xi, eta] = l, [N] = FS.p2(xi, eta); let u = 0, v = 0;
        for (let i = 0; i < 6; i++) { const q = m.conn[6 * e + i]; u += N[i] * s.U[s.ou + q]; v += N[i] * s.U[s.ov + q]; }
        uG[k] = u * this.dx * sc; vG[k] = v * this.dx * sc; part[k] = P.of[e]; const p = s.evaluate(x, y, "p"); if (isFinite(p)) pG[k] = p; ok++;
      }
      if (!ok) return;
      // fluid cells whose centre falls just outside the mesh (at outlets, along walls): the pressure of a neighbour
      for (let pass = 0; pass < 4; pass++) for (let k = this.NX; k < n - this.NX; k++) {
        if (K[k] !== FLUID || !isNaN(pG[k])) continue;
        for (const m of [k - 1, k + 1, k - this.NX, k + this.NX]) if (K[m] === FLUID && !isNaN(pG[m])) { pG[k] = pG[m]; break; }
      }
      this.uG = uG; this.vG = vG; this.pG = pG; this.gsc = this.dx * sc; this.u.set(uG); this.v.set(vG); if (P.n > 1) { this.part = part; this.nPart = P.n; }
      for (let k = 0; k < n; k++) if (this.inl[k]) { this.uIn[k] = uG[k]; this.vIn[k] = vG[k]; }
    }
    idx(i, j) { return j * this.NX + i; }
    cellXY(i, j) { return [this.x0 + (i + 0.5) * this.dx, this.y0 + (j + 0.5) * this.dx]; }
    classify() {
      let R = null; try { R = FS.regions(this.sk); } catch (e) { R = null; }
      this.R = R;
      const ph = this.sk.physics, Tamb = this.Tamb = +(ph.transient && ph.transient.T0) || +ph.Tref || 293.15;
      // temperature scale: the largest difference the model's own conditions produce (at least 10 K)
      let dT = 10;
      for (const e of this.sk.entities) if (e.bc.heat === "temperature") dT = Math.max(dT, Math.abs(+e.bc.heatVal[0] - Tamb));
      this.dTref = dT;
      for (let j = 0; j < this.NY; j++) for (let i = 0; i < this.NX; i++) {
        const [x, y] = this.cellXY(i, j), k = this.idx(i, j);
        let fi = R ? R.face(x, y) : -1;
        if (fi < 0) { this.kind[k] = WALL; continue; }
        const f = R.faces[fi];
        this.kind[k] = f.kind === "fluid" ? FLUID : f.kind === "solid" ? SOLID : WALL;
        if (f.q && this.kind[k] !== WALL) this.Tadd[k] = Math.sign(+f.q) * 0.35;           // heat sources: steady warming
      }
    }
    // cells next to an edge (within 1.6 cells), with the inward normal of the edge
    near(e, cb) {
      const L = e.length(), n = Math.max(2, Math.ceil(L / (this.dx * 0.5)));
      const seen = new Set();
      for (let s = 0; s <= n; s++) {
        const t = s / n, p = e.point(t), q = e.point(Math.min(1, t + 1e-3)), d = [q[0] - p[0], q[1] - p[1]], dl = Math.hypot(d[0], d[1]) || 1;
        let nx = -d[1] / dl, ny = d[0] / dl;                      // left normal; flipped below to point into the fluid
        for (let r = 0.3; r <= 1.6; r += 0.65) for (const sg of [1, -1]) {
          const x = p[0] + sg * nx * r * this.dx, y = p[1] + sg * ny * r * this.dx;
          const i = Math.floor((x - this.x0) / this.dx), j = Math.floor((y - this.y0) / this.dx);
          if (i < 0 || j < 0 || i >= this.NX || j >= this.NY) continue;
          const k = this.idx(i, j); if (this.kind[k] === WALL || seen.has(k)) continue;
          seen.add(k); cb(k, sg * nx, sg * ny);
        }
      }
    }
    boundaries() {
      const U = this.opt.flowSpeed == null ? 1 : this.opt.flowSpeed;
      const vis = 0.22 * Math.max(this.NX, this.NY) * U;         // inlet speed shown: cells per second, scaled to the screen
      for (const e of this.sk.entities) {
        if (e.construction) continue;
        const b = e.bc, f = b.flow, val = +(b.flowVal || [0])[0];
        if (this.opt.inflow !== false && (f === "inlet" || f === "flowrate")) this.near(e, (k, nx, ny) => { if (this.kind[k] !== FLUID) return; this.inl[k] = 1; this.uIn[k] = nx * vis; this.vIn[k] = ny * vis; });
        if (f === "outlet" || f === "pressure") this.openOutside(e, this.opt.inflow !== false && f === "pressure" ? Math.sign(val) * 0.6 * vis * this.dx : 0);
        if (f === "moving") { const U2 = Math.hypot(+b.flowVal[0], +b.flowVal[1]) || 1; this.near(e, (k) => { if (this.kind[k] !== FLUID) return; this.inl[k] = 1; this.uIn[k] = (+b.flowVal[0] / U2) * vis * 0.8; this.vIn[k] = (+b.flowVal[1] / U2) * vis * 0.8; }); }
        const hb = b.heat;
        if (hb === "temperature") { const th = (+b.heatVal[0] - this.Tamb) / this.dTref; this.near(e, (k) => { this.Tfix[k] = th; }); }
        else if (hb === "flux" && +b.heatVal[0]) this.near(e, (k) => { this.Tadd[k] += Math.sign(+b.heatVal[0]) * 1.2; });
        else if (hb === "convection" || hb === "convrad") { const th = (+b.heatVal[1] - this.Tamb) / this.dTref; this.near(e, (k) => { this.Trel[k] = 0.6; this.Tinf[k] = th; }); }
      }
      // inflow arrives at the ambient temperature unless a temperature is set on the inlet
      for (let k = 0; k < this.inl.length; k++) if (this.inl[k] && isNaN(this.Tfix[k])) this.Tfix[k] = 0;
    }
    /* an outlet (or open pressure edge): the wall cells just outside it become open cells. Each copies the
       velocity and temperature of the fluid cell facing it (zero gradient) and holds the edge's pressure, so the
       flow leaves freely, as through the finite-element outlet, instead of piling up against a wall */
    openOutside(e, pv) {
      if (!this.openSrc) this.openSrc = new Int32Array(this.kind.length).fill(-1);
      const L = e.length(), n = Math.max(2, Math.ceil(L / (this.dx * 0.4))), cell = (x, y) => {
        const i = Math.floor((x - this.x0) / this.dx), j = Math.floor((y - this.y0) / this.dx);
        return i < 0 || j < 0 || i >= this.NX || j >= this.NY ? -1 : this.idx(i, j);
      };
      for (let s = 0; s <= n; s++) {
        const t = Math.min(1 - 1e-6, Math.max(1e-6, s / n)), p = e.point(t), q = e.point(Math.min(1, t + 1e-3)), d = [q[0] - p[0], q[1] - p[1]], dl = Math.hypot(d[0], d[1]) || 1;
        const nx = -d[1] / dl, ny = d[0] / dl;
        // which side is the fluid
        let sg = 0; for (const g of [1, -1]) { const k = cell(p[0] + g * nx * 0.8 * this.dx, p[1] + g * ny * 0.8 * this.dx); if (k >= 0 && this.kind[k] === FLUID) { sg = g; break; } }
        if (!sg) continue;
        const kin = cell(p[0] + sg * nx * 0.8 * this.dx, p[1] + sg * ny * 0.8 * this.dx);
        for (let r = 0.2; r <= 2.6; r += 0.4) {
          const k = cell(p[0] - sg * nx * r * this.dx, p[1] - sg * ny * r * this.dx);
          if (k < 0 || this.kind[k] === FLUID || this.kind[k] === SOLID) continue;
          this.kind[k] = OPEN; this.openSrc[k] = kin; this.pFix[k] = pv;
        }
      }
    }
    fillOpen() {
      const S = this.openSrc; if (!S) return;
      const u = this.u, v = this.v, T = this.T;
      for (let k = 0; k < S.length; k++) { const m = S[k]; if (m >= 0) { u[k] = u[m]; v[k] = v[m]; T[k] = T[m]; } }
    }
    /* touches: id -> { x, y (world), vx, vy (world per s), tool, strength, radius (world) } */
    setTouch(id, t) { if (t) this.touches.set(id, t); else this.touches.delete(id); }
    /* particles (grid coordinates, cell centres at integers):
       "tracers": spread through all the fluid, each lives a few seconds and is reborn somewhere in the fluid;
       "smoke": released from the inlets and from every finger touching the flow, lives longer: streaklines */
    setParticles(mode, count) {
      this.pmode = mode === "tracers" || mode === "smoke" ? mode : null; if (!this.pmode) { this.P = null; return; }
      const n = Math.max(100, Math.min(20000, count | 0)), K = this.kind;
      if (!this.fluidCells) { const a = []; for (let k = 0; k < K.length; k++) if (K[k] === FLUID) a.push(k); this.fluidCells = Int32Array.from(a); const b = []; for (let k = 0; k < K.length; k++) if (this.inl[k]) b.push(k); this.inletCells = Int32Array.from(b); }
      // px, py: where each particle was at the last draw (its trail is drawn from there); fresh: just born, no trail yet
      this.P = { n, x: new Float32Array(n), y: new Float32Array(n), px: new Float32Array(n), py: new Float32Array(n), fresh: new Uint8Array(n).fill(1), age: new Float32Array(n), life: new Float32Array(n), alive: new Uint8Array(n), next: 0 };
      if (this.pmode === "tracers") for (let i = 0; i < n; i++) this.spawnTracer(i, Math.random());
    }
    /* tracers are reborn mostly at the inlets, so they run along whole streamlines from where the flow enters;
       a third anywhere in the fluid, so slow swirls and dead corners are traced too */
    spawnTracer(i, ageFrac) {
      const P = this.P, fc = this.fluidCells, ic = this.inletCells; if (!fc.length) return;
      const atIn = ic && ic.length && ageFrac === 0 && Math.random() < 0.67, k = atIn ? ic[(Math.random() * ic.length) | 0] : fc[(Math.random() * fc.length) | 0];
      P.x[i] = (k % this.NX) + Math.random() - 0.5; P.y[i] = ((k / this.NX) | 0) + Math.random() - 0.5;
      P.life[i] = (atIn ? 5 : 2.5) + 3 * Math.random(); P.age[i] = (ageFrac || 0) * P.life[i]; P.alive[i] = 1; P.fresh[i] = 1;
    }
    emitAt(gx, gy, spread) {               // smoke: one particle near (gx, gy)
      const P = this.P, i = P.next; P.next = (P.next + 1) % P.n;
      P.x[i] = gx + (Math.random() - 0.5) * spread; P.y[i] = gy + (Math.random() - 0.5) * spread; P.age[i] = 0; P.life[i] = 7 + 4 * Math.random(); P.alive[i] = 1; P.fresh[i] = 1;
    }
    stepParticles(dt) {
      const P = this.P; if (!P) return;
      const NX = this.NX, NY = this.NY, K = this.kind, u = this.u, v = this.v;
      if (this.pmode === "smoke") {                                         // release from inlets and fingers
        const rate = P.n / 6, nEmit = Math.min(P.n, Math.round(rate * dt + Math.random()));
        const src = []; for (const t of this.touches.values()) src.push([(t.x - this.x0) / this.dx - 0.5, (t.y - this.y0) / this.dx - 0.5, Math.max(1, t.radius / this.dx * 0.6)]);
        const ic = this.inletCells;
        for (let e = 0; e < nEmit; e++) {
          if (src.length && (e % 2 === 0 || !ic.length)) { const s0 = src[e % src.length]; this.emitAt(s0[0], s0[1], s0[2]); }
          else if (ic.length) { const k = ic[(Math.random() * ic.length) | 0]; this.emitAt(k % NX, (k / NX) | 0, 1); }
        }
      }
      // each particle moves with the simulated velocity (whatever it is doing now: the solved flow, a stir, a
      // push), in midpoint (RK2) sub-steps of at most 0.4 cell, so it stays on its streamline through tight bends.
      // Into a wall: it slides along it (the step's other component); out through an outlet: it leaves
      const fl = (x, y) => { const ci = Math.round(x), cj = Math.round(y); return ci < 0 || cj < 0 || ci >= NX || cj >= NY ? 0 : K[cj * NX + ci]; };
      for (let i = 0; i < P.n; i++) {
        if (!P.alive[i]) continue;
        let x = P.x[i], y = P.y[i], gone = false;
        const sp = Math.hypot(this.sample(u, x, y), this.sample(v, x, y)), ns = Math.min(8, Math.max(1, Math.ceil(sp * dt / 0.4))), h = dt / ns;
        for (let q = 0; q < ns && !gone; q++) {
          const u1 = this.sample(u, x, y), v1 = this.sample(v, x, y), xm = x + 0.5 * h * u1, ym = y + 0.5 * h * v1;
          const ux = this.sample(u, xm, ym), vy = this.sample(v, xm, ym), nx = x + h * ux, ny = y + h * vy, k = fl(nx, ny);
          if (k === FLUID) { x = nx; y = ny; }
          else if (k === OPEN || k < 0 || (k === WALL && (nx < 0.5 || ny < 0.5 || nx > NX - 1.5 || ny > NY - 1.5))) gone = true;
          else if (fl(nx, y) === FLUID) x = nx;
          else if (fl(x, ny) === FLUID) y = ny;
        }
        P.age[i] += dt;
        if (gone || P.age[i] > P.life[i]) { if (this.pmode === "tracers") this.spawnTracer(i, 0); else P.alive[i] = 0; continue; }
        P.x[i] = x; P.y[i] = y;
      }
    }
    sample(a, x, y) {              // bilinear sample at grid coordinates (cell centres at integers)
      const NX = this.NX, NY = this.NY;
      x = Math.max(0, Math.min(NX - 1.001, x)); y = Math.max(0, Math.min(NY - 1.001, y));
      const i = x | 0, j = y | 0, fx = x - i, fy = y - j, k = j * NX + i;
      return (a[k] * (1 - fx) + a[k + 1] * fx) * (1 - fy) + (a[k + NX] * (1 - fx) + a[k + NX + 1] * fx) * fy;
    }
    step(dt) {
      this.fillOpen();
      if (this.P) this.stepParticles(dt);
      const NX = this.NX, NY = this.NY, K = this.kind, u = this.u, v = this.v, T = this.T, o = this.opt;
      const g = o.gravity === false ? 0 : (o.buoyancy == null ? 1 : o.buoyancy) * 0.9 * Math.max(NX, NY);
      const gd = this.sk.physics.gdir || [0, -1];
      this.src.fill(0);
      // touches
      for (const t of this.touches.values()) {
        const ci = (t.x - this.x0) / this.dx - 0.5, cj = (t.y - this.y0) / this.dx - 0.5, r = Math.max(1, t.radius / this.dx), r2 = r * r, S = t.strength || 1;
        const i0 = Math.max(1, Math.floor(ci - 2 * r)), i1 = Math.min(NX - 2, Math.ceil(ci + 2 * r)), j0 = Math.max(1, Math.floor(cj - 2 * r)), j1 = Math.min(NY - 2, Math.ceil(cj + 2 * r));
        for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
          const k = j * NX + i; if (K[k] === WALL) continue;
          const d2 = (i - ci) * (i - ci) + (j - cj) * (j - cj), wgt = Math.exp(-d2 / r2); if (wgt < 0.02) continue;
          if (t.tool === "heat") T[k] += 6 * S * wgt * dt;
          else if (t.tool === "cold") T[k] -= 6 * S * wgt * dt;
          else if (K[k] === FLUID) {
            if (t.tool === "suction") this.src[k] -= 6 * S * wgt;
            else if (t.tool === "push") this.src[k] += 6 * S * wgt;
            else if (t.tool === "stir") { u[k] += (t.vx / this.dx - u[k]) * Math.min(1, 6 * dt * S) * wgt; v[k] += (t.vy / this.dx - v[k]) * Math.min(1, 6 * dt * S) * wgt; }
          }
        }
      }
      // buoyancy, inflow
      for (let k = 0; k < K.length; k++) {
        if (K[k] !== FLUID) { u[k] = 0; v[k] = 0; continue; }
        if (g) { u[k] -= gd[0] * g * T[k] * dt; v[k] -= gd[1] * g * T[k] * dt; }
        if (this.inl[k]) { u[k] = this.uIn[k] * this.inScale; v[k] = this.vIn[k] * this.inScale; }
      }
      // advect velocity (semi-Lagrangian, grid units)
      const u2 = this.u2, v2 = this.v2;
      for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
        const k = j * NX + i; if (K[k] !== FLUID) { u2[k] = 0; v2[k] = 0; continue; }
        const x = i - dt * u[k], y = j - dt * v[k];
        u2[k] = this.sample(u, x, y); v2[k] = this.sample(v, x, y);
      }
      // vorticity confinement keeps the swirls lively
      const eps = (o.swirl == null ? 1 : o.swirl) * (this.uG ? 0.4 : 2.2);     // following a solved flow: only a little extra swirl
      if (eps > 0) {
        const w = this.w;                                   // scratch for ω
        for (let j = 1; j < NY - 1; j++) for (let i = 1; i < NX - 1; i++) { const k = j * NX + i; w[k] = K[k] === FLUID ? 0.5 * ((v2[k + 1] - v2[k - 1]) - (u2[k + NX] - u2[k - NX])) : 0; }
        for (let j = 2; j < NY - 2; j++) for (let i = 2; i < NX - 2; i++) {
          const k = j * NX + i; if (K[k] !== FLUID) continue;
          const gx = 0.5 * (Math.abs(w[k + 1]) - Math.abs(w[k - 1])), gy = 0.5 * (Math.abs(w[k + NX]) - Math.abs(w[k - NX])), L = Math.hypot(gx, gy) + 1e-6;
          u2[k] += eps * dt * (gy / L) * w[k]; v2[k] -= eps * dt * (gx / L) * w[k];
        }
      }
      u.set(u2); v.set(v2);
      for (let k = 0; k < K.length; k++) if (this.inl[k]) { u[k] = this.uIn[k] * this.inScale; v[k] = this.vIn[k] * this.inScale; }
      this.fillOpen();
      // pressure projection: ∇²p = ∇·u − source, walls Neumann, open edges fixed
      const p = this.p, div = this.div, pf = this.pFix;
      for (let j = 1; j < NY - 1; j++) for (let i = 1; i < NX - 1; i++) {
        const k = j * NX + i;
        div[k] = K[k] === FLUID ? 0.5 * (u[k + 1] - u[k - 1] + v[k + NX] - v[k - NX]) - this.src[k] : 0;     // the result has ∇·u = source
      }
      // Gauss-Seidel with over-relaxation, starting from the last step's pressure: the pressure needed to drive
      // the flow along a long channel builds up over the frames instead of being lost every step (from zero, a few
      // dozen sweeps reach only a few dozen cells, and the inflow would vanish before the outlet)
      for (let k = 0; k < K.length; k++) if (K[k] === OPEN) p[k] = pf[k] * this.inScale; else if (K[k] !== FLUID) p[k] = 0;
      const it = o.iterations || 40, om = 1.7;
      for (let n = 0; n < it; n++) {
        for (let j = 1; j < NY - 1; j++) for (let i = 1; i < NX - 1; i++) {
          const k = j * NX + i; if (K[k] !== FLUID) continue;
          if (!isNaN(pf[k])) { p[k] = pf[k] * this.inScale; continue; }
          let s = 0, c = 0;
          const nb = [k - 1, k + 1, k - NX, k + NX];
          for (let q = 0; q < 4; q++) { const m = nb[q]; if (K[m] === FLUID || K[m] === OPEN) { s += p[m]; c++; } }
          p[k] = c ? p[k] + om * ((s - div[k]) / c - p[k]) : 0;
        }
      }
      for (let j = 1; j < NY - 1; j++) for (let i = 1; i < NX - 1; i++) {
        const k = j * NX + i; if (K[k] !== FLUID || this.inl[k]) continue;
        const F = (m) => K[m] === FLUID || K[m] === OPEN;
        const pl = F(k - 1) ? p[k - 1] : p[k], pr = F(k + 1) ? p[k + 1] : p[k], pd = F(k - NX) ? p[k - NX] : p[k], pu = F(k + NX) ? p[k + NX] : p[k];
        u[k] -= 0.5 * (pr - pl); v[k] -= 0.5 * (pu - pd);
      }
      // following a solved flow: relax back to it. While a finger is down (and a second after), gently, so its
      // disturbance shows; otherwise firmly, so the grid's own losses (coarse walls, narrow necks) cannot drain the
      // flow and it carries all the way through, as in the solution
      this.calm = this.touches.size ? 0 : (this.calm || 0) + dt;
      if (this.uG) { const a = Math.min(1, (this.calm < 1 ? 2.5 : Math.min(20, 2.5 + 30 * (this.calm - 1))) * dt), uG = this.uG, vG = this.vG; for (let k = 0; k < K.length; k++) if (K[k] === FLUID) { u[k] += (uG[k] - u[k]) * a; v[k] += (vG[k] - v[k]) * a; } }
      this.fillOpen();
      // temperature: advect in the fluid, diffuse everywhere that is not a wall, boundary heating
      const T2 = this.T2, kap = (o.diffusion == null ? 1 : o.diffusion) * 0.9;
      for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
        const k = j * NX + i;
        if (K[k] === WALL) { T2[k] = 0; continue; }
        T2[k] = K[k] === FLUID ? this.sample(T, i - dt * u[k], j - dt * v[k]) : T[k];
      }
      for (let j = 1; j < NY - 1; j++) for (let i = 1; i < NX - 1; i++) {
        const k = j * NX + i; if (K[k] === WALL) { T[k] = 0; continue; }
        let s = 0, c = 0; const nb = [k - 1, k + 1, k - NX, k + NX];
        for (let q = 0; q < 4; q++) { const m = nb[q]; if (K[m] !== WALL) { s += T2[m] - T2[k]; c++; } }
        let t = T2[k] + Math.min(0.24, kap * dt) * s + this.Tadd[k] * dt;
        if (this.Trel[k]) t += (this.Tinf[k] - t) * Math.min(1, this.Trel[k] * dt);
        if (!isNaN(this.Tfix[k])) t = this.Tfix[k];
        T[k] = t > 6 ? 6 : t < -6 ? -6 : t;
      }
      this.time += dt;
    }
    /* a field for display, as values per cell (NaN for walls) */
    field(name, out) {
      const K = this.kind, NX = this.NX, NY = this.NY, u = this.u, v = this.v;
      // following a solved flow: in its units (m/s, Pa, 1/s), so the Results view's colour scale applies as it is
      const g = this.gsc || 1, gv = this.gsc ? this.gsc * this.dx : 1;
      for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
        const k = j * NX + i;
        if (K[k] === WALL || K[k] === OPEN) { out[k] = NaN; continue; }
        if (name === "T") out[k] = this.T[k];
        else if (name === "speed") out[k] = K[k] === FLUID ? Math.hypot(u[k], v[k]) / g : 0;
        else if (name === "p") out[k] = K[k] === FLUID ? (this.pG ? this.pG[k] : this.p[k]) : this.pG ? NaN : 0;
        else out[k] = K[k] === FLUID && i > 0 && j > 0 && i < NX - 1 && j < NY - 1 ? 0.5 * ((v[k + 1] - v[k - 1]) - (u[k + NX] - u[k - NX])) / gv : 0;
      }
      return out;
    }
  }
  FS.VibrantSim = VibrantSim;
  // vivid colour maps for the vibrant mode: diverging "fire & ice" (cold cyan · dark · hot yellow-white) and others
  FS.VIBRANT_MAPS = {
    fireice: [[220, 255, 255], [0, 229, 255], [41, 98, 255], [26, 20, 92], [8, 8, 22], [96, 10, 40], [255, 61, 0], [255, 196, 0], [255, 255, 220]],
    aurora: [[6, 6, 18], [20, 40, 120], [0, 160, 200], [0, 230, 160], [160, 255, 80], [255, 255, 200]],
    neon: [[10, 2, 30], [90, 0, 180], [200, 0, 220], [255, 40, 140], [255, 140, 40], [255, 240, 80], [240, 255, 255]],
    lava: [[4, 2, 4], [60, 0, 20], [170, 20, 10], [255, 90, 0], [255, 200, 40], [255, 255, 230]],
  };
})(FS);
