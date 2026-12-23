/* Copyright (c) 2026 Ryan Liu. All rights reserved. Multiphysics Studio Student - proprietary; see LICENSE.md.
   Copying, redistributing or reselling this file or the app is prohibited without written permission. */
/* funsims.js - real-time visual simulations for fun mode (no mesh, no solve):
   FunStruct  - an elastic body on a lattice (position-based dynamics): push or pull it with a finger, it bends,
                and glows with strain (a von Mises-like measure); can crack when over-stretched.
   FunMag     - 2-D magnetostatics on a grid: magnets, coils and steel you can drag; the vector potential Az is
                relaxed a little every frame (SOR, warm-started), so the field follows the objects live.
                Field lines are contours of Az; colour is |B|.
   FunGas     - supersonic gas (2-D Euler, MUSCL + Rusanov flux, Heun steps) in a wind tunnel: drag the body,
                change the Mach number, watch shocks and expansion fans. Views: schlieren, Mach, pressure.
   All are for showing physics, not for engineering numbers. Coordinates: grid cells, x right, y up. */
var FS = (typeof FS !== "undefined") ? FS : {};
(function (FS) {
  "use strict";
  const clamp = (x, a, b) => x < a ? a : x > b ? b : x;

  /* ------------------------------------------------------------------ structures */
  class FunStruct {
    /* shape: { w, h, solid(i,j), fixed(i,j), gravity: 0..1, soft: 0..1, floor: bool } — cells (i, j), 0 <= i < w */
    constructor(shape) {
      this.shape = shape; const W = shape.w, H = shape.h;
      this.W = W; this.H = H;
      const nid = new Int32Array((W + 1) * (H + 1)).fill(-1), X = [], fx = [];
      const solid = (i, j) => i >= 0 && j >= 0 && i < W && j < H && !!shape.solid(i, j);
      this.cells = [];
      for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) if (solid(i, j)) this.cells.push([i, j]);
      const node = (i, j) => { const k = j * (W + 1) + i; if (nid[k] < 0) { nid[k] = X.length / 2; X.push(i, j); fx.push(shape.fixed && shape.fixed(i, j) ? 1 : 0); } return nid[k]; };
      const sp = new Map(), S = [];
      const spring = (a, b) => { const key = a < b ? a * 1e6 + b : b * 1e6 + a; if (sp.has(key)) return sp.get(key); const s = S.length / 2; S.push(a, b); sp.set(key, s); return s; };
      this.quad = [];      // per cell: 4 node ids (ccw) and its 6 springs
      for (const [i, j] of this.cells) {
        const a = node(i, j), b = node(i + 1, j), c = node(i + 1, j + 1), d = node(i, j + 1);
        this.quad.push([a, b, c, d, spring(a, b), spring(b, c), spring(c, d), spring(d, a), spring(a, c), spring(b, d)]);
      }
      this.n = X.length / 2; this.x = Float32Array.from(X); this.xp = Float32Array.from(X); this.x0 = Float32Array.from(X);
      this.fix = Uint8Array.from(fx); this.sp = Int32Array.from(S); this.ns = S.length / 2;
      this.L = new Float32Array(this.ns); this.broken = new Uint8Array(this.ns); this.strain = new Float32Array(this.ns);
      for (let s = 0; s < this.ns; s++) { const a = this.sp[2 * s], b = this.sp[2 * s + 1]; this.L[s] = Math.hypot(X[2 * b] - X[2 * a], X[2 * b + 1] - X[2 * a + 1]); }
      this.nodeStrain = new Float32Array(this.n); this.cellStrain = new Float32Array(this.cells.length);
      this.grab = null; this.breakable = false; this.load = 0;
      this.gravity = shape.gravity == null ? 0.3 : shape.gravity;
      this.stiff = shape.stiff != null ? clamp(shape.stiff, 0.05, 1) : shape.soft ? 0.35 : 1;
    }
    reset() { this.x.set(this.x0); this.xp.set(this.x0); this.broken.fill(0); this.grab = null; }
    /* finger: grab the nodes near (gx, gy) and drag them toward the finger */
    grabAt(gx, gy, r) {
      const ids = [], off = [], x = this.x; r = r || 2.2;
      for (let k = 0; k < this.n; k++) { const dx = x[2 * k] - gx, dy = x[2 * k + 1] - gy; if (dx * dx + dy * dy < r * r && !this.fix[k]) { ids.push(k); off.push(dx, dy); } }
      this.grab = ids.length ? { ids, off, tx: gx, ty: gy } : null; return !!this.grab;
    }
    dragTo(gx, gy) { if (this.grab) { this.grab.tx = gx; this.grab.ty = gy; } }
    release() { this.grab = null; }
    step(dt) {
      const sub = 4, h = Math.min(dt, 1 / 30) / sub, x = this.x, xp = this.xp, fix = this.fix, n = this.n;
      const g = this.gravity * 400 * h * h, damp = 0.985;
      for (let s = 0; s < sub; s++) {
        for (let k = 0; k < n; k++) {
          if (fix[k]) continue;
          const vx = (x[2 * k] - xp[2 * k]) * damp, vy = (x[2 * k + 1] - xp[2 * k + 1]) * damp;
          xp[2 * k] = x[2 * k]; xp[2 * k + 1] = x[2 * k + 1];
          x[2 * k] += vx; x[2 * k + 1] += vy - g - this.load * 400 * h * h * (this.loadMask ? this.loadMask[k] : 0);
        }
        for (let it = 0; it < 8; it++) {
          const SP = this.sp, L = this.L, br = this.broken, kk = this.stiff;
          for (let q = 0; q < this.ns; q++) {
            if (br[q]) continue;
            const a = SP[2 * q], b = SP[2 * q + 1], dx = x[2 * b] - x[2 * a], dy = x[2 * b + 1] - x[2 * a + 1], d = Math.hypot(dx, dy) || 1e-9;
            const wa = fix[a] ? 0 : 1, wb = fix[b] ? 0 : 1, ws = wa + wb; if (!ws) continue;
            const c = kk * (d - L[q]) / d / ws;
            x[2 * a] += wa * c * dx; x[2 * a + 1] += wa * c * dy; x[2 * b] -= wb * c * dx; x[2 * b + 1] -= wb * c * dy;
          }
          const G = this.grab;
          if (G) for (let m = 0; m < G.ids.length; m++) { const k = G.ids[m]; x[2 * k] += (G.tx + G.off[2 * m] - x[2 * k]) * 0.35; x[2 * k + 1] += (G.ty + G.off[2 * m + 1] - x[2 * k + 1]) * 0.35; }
          if (this.shape.floor) for (let k = 0; k < n; k++) if (x[2 * k + 1] < 0) { x[2 * k + 1] = 0; xp[2 * k] = x[2 * k] - (x[2 * k] - xp[2 * k]) * 0.6; }
        }
      }
      // strains: per spring, per node (largest of its springs), per cell (mean of corners)
      const ns = this.nodeStrain; ns.fill(0);
      for (let q = 0; q < this.ns; q++) {
        if (this.broken[q]) { this.strain[q] = 0; continue; }
        const a = this.sp[2 * q], b = this.sp[2 * q + 1], e = (Math.hypot(x[2 * b] - x[2 * a], x[2 * b + 1] - x[2 * a + 1]) - this.L[q]) / this.L[q];
        this.strain[q] = e; const ae = Math.abs(e); if (ae > ns[a]) ns[a] = ae; if (ae > ns[b]) ns[b] = ae;
        if (this.breakable && ae > 0.32) this.broken[q] = 1;
      }
      for (let c = 0; c < this.quad.length; c++) { const Q = this.quad[c]; this.cellStrain[c] = 0.25 * (ns[Q[0]] + ns[Q[1]] + ns[Q[2]] + ns[Q[3]]); }
    }
    cellAlive(c) { const Q = this.quad[c], br = this.broken; return !(br[Q[8]] && br[Q[9]]) && (br[Q[4]] + br[Q[5]] + br[Q[6]] + br[Q[7]]) < 2; }
  }

  const inPoly = (P, x, y) => { let inside = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const a = P[i], c = P[j]; if ((a[1] > y) !== (c[1] > y) && x < (c[0] - a[0]) * (y - a[1]) / (c[1] - a[1]) + a[0]) inside = !inside; } return inside; };
  const polyRadius = (P) => P.reduce((m, p) => Math.max(m, Math.hypot(p[0], p[1])), 0);

  /* ------------------------------------------------------------------ magnetics */
  class FunMag {
    constructor(NX, NY) {
      this.NX = NX; this.NY = NY; const n = NX * NY;
      this.A = new Float32Array(n); this.nu = new Float32Array(n).fill(1); this.rhs = new Float32Array(n);
      this.Mx = new Float32Array(n); this.My = new Float32Array(n); this.B = new Float32Array(n);
      this.objs = []; this.dirty = true; this.mu = 300;
    }
    /* objects: {type:"magnet", x, y, w, h, ang (direction of magnetization, rad), s: strength}
                {type:"coil", x, y, r, I: +1 out of screen / -1 into}
                {type:"steel", x, y, w, h, rot} — rectangles centred at (x, y), rotated by rot
                {type:"steel", x, y, pts, rot} — a drawn polygon (points relative to x, y) */
    add(o) { this.objs.push(o); this.dirty = true; return o; }
    inside(o, gx, gy) {
      if (o.type === "coil") return Math.hypot(gx - o.x, gy - o.y) <= o.r;
      const c = Math.cos(-(o.rot || 0)), s = Math.sin(-(o.rot || 0)), dx = gx - o.x, dy = gy - o.y, u = c * dx - s * dy, v = s * dx + c * dy;
      if (o.pts) return inPoly(o.pts, u, v);       // a drawn shape: polygon about (x, y), rotated by rot
      return Math.abs(u) <= o.w / 2 && Math.abs(v) <= o.h / 2;
    }
    pick(gx, gy) { for (let i = this.objs.length - 1; i >= 0; i--) if (this.inside(this.objs[i], gx, gy)) return this.objs[i]; return null; }
    rasterize() {
      const NX = this.NX, NY = this.NY, nu = this.nu, Mx = this.Mx, My = this.My, J = this.rhs;
      nu.fill(1); Mx.fill(0); My.fill(0); J.fill(0);
      for (const o of this.objs) {
        const R = o.type === "coil" ? o.r : o.pts ? polyRadius(o.pts) + 1 : Math.hypot(o.w, o.h) / 2 + 1;
        const i0 = Math.max(1, Math.floor(o.x - R)), i1 = Math.min(NX - 2, Math.ceil(o.x + R)), j0 = Math.max(1, Math.floor(o.y - R)), j1 = Math.min(NY - 2, Math.ceil(o.y + R));
        for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
          if (!this.inside(o, i + 0.5, j + 0.5)) continue;
          const k = j * NX + i;
          if (o.type === "steel") nu[k] = 1 / this.mu;
          else if (o.type === "magnet") { const s = o.s == null ? 1 : o.s; Mx[k] = s * Math.cos(o.ang); My[k] = s * Math.sin(o.ang); nu[k] = 1 / 1.05; }
          else if (o.type === "coil") J[k] = 0.35 * (o.I || 1);
        }
      }
      // equivalent current of the magnetization: dMy/dx - dMx/dy (central differences)
      for (let j = 1; j < NY - 1; j++) for (let i = 1; i < NX - 1; i++) { const k = j * NX + i; J[k] += 0.5 * (My[k + 1] - My[k - 1]) - 0.5 * (Mx[k + NX] - Mx[k - NX]); }
      this.dirty = false;
    }
    /* relax  div(nu grad A) = -J ; red-black SOR, A = 0 on the frame */
    relax(iters) {
      if (this.dirty) this.rasterize();
      const NX = this.NX, NY = this.NY, A = this.A, nu = this.nu, J = this.rhs, om = 1.88;
      const w = (a, b) => 2 * a * b / (a + b);
      for (let it = 0; it < iters; it++) for (let c = 0; c < 2; c++) for (let j = 1; j < NY - 1; j++) {
        for (let i = 1 + ((j + c) & 1); i < NX - 1; i += 2) {
          const k = j * NX + i, nk = nu[k];
          const we = w(nk, nu[k + 1]), ww = w(nk, nu[k - 1]), wn = w(nk, nu[k + NX]), ws = w(nk, nu[k - NX]);
          const an = (we * A[k + 1] + ww * A[k - 1] + wn * A[k + NX] + ws * A[k - NX] + J[k]) / (we + ww + wn + ws);
          A[k] += om * (an - A[k]);
        }
      }
      const B = this.B;
      for (let j = 1; j < NY - 1; j++) for (let i = 1; i < NX - 1; i++) { const k = j * NX + i; B[k] = Math.hypot(0.5 * (A[k + NX] - A[k - NX]), 0.5 * (A[k + 1] - A[k - 1])); }
    }
  }

  /* ------------------------------------------------------------------ supersonic gas */
  const GAM = 1.4;
  class FunGas {
    constructor(NX, NY, mach) {
      this.NX = NX; this.NY = NY; const n = NX * NY;
      this.U = [0, 1, 2, 3].map(() => new Float64Array(n)); this.U1 = [0, 1, 2, 3].map(() => new Float64Array(n)); this.R = [0, 1, 2, 3].map(() => new Float64Array(n));
      this.solid = new Uint8Array(n); this.bodies = []; this.mach = mach || 3; this.time = 0;
      this.fill();
    }
    inf() { const r = 1, p = 1 / GAM, u = this.mach; return [r, r * u, 0, p / (GAM - 1) + 0.5 * r * u * u]; }
    fill() { const q = this.inf(); for (let c = 0; c < 4; c++) this.U[c].fill(q[c]); }
    setMach(m) { this.mach = clamp(m, 1.1, 8); }
    /* bodies: { pts: [[x, y], ...] polygon in grid units relative to (x, y), x, y } — or a "ramp" on the floor */
    addBody(b) { this.bodies.push(b); this.rasterize(); return b; }
    inBody(b, gx, gy) {
      const P = b.pts, x = gx - b.x, y = gy - b.y; let inside = false;
      for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const a = P[i], c = P[j]; if ((a[1] > y) !== (c[1] > y) && x < (c[0] - a[0]) * (y - a[1]) / (c[1] - a[1]) + a[0]) inside = !inside; }
      return inside;
    }
    pick(gx, gy) { for (let i = this.bodies.length - 1; i >= 0; i--) if (this.inBody(this.bodies[i], gx, gy)) return this.bodies[i]; return null; }
    rasterize() {
      const NX = this.NX, NY = this.NY, S = this.solid, old = Uint8Array.from(S), q = this.inf();
      S.fill(0);
      for (const b of this.bodies) {
        let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; for (const p of b.pts) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
        for (let j = Math.max(0, Math.floor(b.y + y0)); j <= Math.min(NY - 1, Math.ceil(b.y + y1)); j++)
          for (let i = Math.max(1, Math.floor(b.x + x0)); i <= Math.min(NX - 2, Math.ceil(b.x + x1)); i++) if (this.inBody(b, i + 0.5, j + 0.5)) S[j * NX + i] = 1;
      }
      // cells uncovered by a moved body start as free stream
      for (let k = 0; k < S.length; k++) if (old[k] && !S[k]) for (let c = 0; c < 4; c++) this.U[c][k] = q[c];
    }
    /* residual (flux balance) of state V into R, second order (minmod on primitive variables) */
    residual(V, R) {
      const NX = this.NX, NY = this.NY, S = this.solid, n = NX * NY, g1 = GAM - 1;
      for (let c = 0; c < 4; c++) R[c].fill(0);
      const prim = this._prim || (this._prim = [0, 1, 2, 3].map(() => new Float64Array(n)));
      for (let k = 0; k < n; k++) { const r = Math.max(1e-6, V[0][k]), u = V[1][k] / r, v = V[2][k] / r; prim[0][k] = r; prim[1][k] = u; prim[2][k] = v; prim[3][k] = Math.max(1e-6, g1 * (V[3][k] - 0.5 * r * (u * u + v * v))); }
      const mm = (a, b) => a * b <= 0 ? 0 : Math.abs(a) < Math.abs(b) ? a : b;
      const L = [0, 0, 0, 0], Rr = [0, 0, 0, 0], F = [0, 0, 0, 0];
      const flux = (qL, qR, dir) => {      // Rusanov flux across a face with normal x (dir 0) or y (dir 1)
        const rl = qL[0], ul = qL[1], vl = qL[2], pl = qL[3], rr = qR[0], ur = qR[1], vr = qR[2], pr = qR[3];
        const unl = dir ? vl : ul, unr = dir ? vr : ur, El = pl / g1 + 0.5 * rl * (ul * ul + vl * vl), Er = pr / g1 + 0.5 * rr * (ur * ur + vr * vr);
        const s = Math.max(Math.abs(unl) + Math.sqrt(GAM * pl / rl), Math.abs(unr) + Math.sqrt(GAM * pr / rr));
        F[0] = 0.5 * (rl * unl + rr * unr) - 0.5 * s * (rr - rl);
        F[1] = 0.5 * (rl * ul * unl + rr * ur * unr + (dir ? 0 : pl + pr)) - 0.5 * s * (rr * ur - rl * ul);
        F[2] = 0.5 * (rl * vl * unl + rr * vr * unr + (dir ? pl + pr : 0)) - 0.5 * s * (rr * vr - rl * vl);
        F[3] = 0.5 * ((El + pl) * unl + (Er + pr) * unr) - 0.5 * s * (Er - El);
      };
      const val = (k, c) => prim[c][k];
      for (let dir = 0; dir < 2; dir++) {
        const st = dir ? NX : 1, Ni = dir ? NX : NX - 1, Nj = dir ? NY - 1 : NY;
        for (let j = 0; j < Nj; j++) for (let i = 0; i < Ni; i++) {
          const a = j * NX + i, b = a + st, sa = S[a], sb = S[b]; if (sa && sb) continue;
          // neighbours for the slopes (clamped to the domain; a solid neighbour gives a zero slope)
          const ia = dir ? j : i, nmax = dir ? NY : NX;
          const am = ia > 0 && !S[a - st] ? a - st : a, bp = ia + 2 < nmax && !S[b + st] ? b + st : b;
          for (let c = 0; c < 4; c++) {
            const qa = val(a, c), qb = val(b, c);
            L[c] = qa + 0.5 * mm(qa - val(am, c), qb - qa); Rr[c] = qb - 0.5 * mm(qb - qa, val(bp, c) - qb);
          }
          // wall: the fluid cell's own state against its mirror image (normal velocity reversed)
          if (sa) { for (let c = 0; c < 4; c++) Rr[c] = val(b, c); L[0] = Rr[0]; L[3] = Rr[3]; L[1] = dir ? Rr[1] : -Rr[1]; L[2] = dir ? -Rr[2] : Rr[2]; }
          else if (sb) { for (let c = 0; c < 4; c++) L[c] = val(a, c); Rr[0] = L[0]; Rr[3] = L[3]; Rr[1] = dir ? L[1] : -L[1]; Rr[2] = dir ? -L[2] : L[2]; }
          L[0] = Math.max(1e-6, L[0]); Rr[0] = Math.max(1e-6, Rr[0]); L[3] = Math.max(1e-6, L[3]); Rr[3] = Math.max(1e-6, Rr[3]);
          flux(L, Rr, dir);
          if (!sa) for (let c = 0; c < 4; c++) R[c][a] -= F[c];
          if (!sb) for (let c = 0; c < 4; c++) R[c][b] += F[c];
        }
      }
    }
    bc(V) {
      const NX = this.NX, NY = this.NY, q = this.inf();
      for (let j = 0; j < NY; j++) { const k = j * NX; for (let c = 0; c < 4; c++) { V[c][k] = q[c]; V[c][k + NX - 1] = V[c][k + NX - 2]; } }
      for (let i = 0; i < NX; i++) for (let c = 0; c < 4; c++) { V[c][i] = V[c][i + NX]; V[c][(NY - 1) * NX + i] = V[c][(NY - 2) * NX + i]; }
      if (this.floor || this.walls) for (let i = 0; i < NX; i++) { V[0][i] = V[0][i + NX]; V[1][i] = V[1][i + NX]; V[2][i] = -V[2][i + NX]; V[3][i] = V[3][i + NX]; }
      if (this.walls) for (let i = 0, t = (NY - 1) * NX; i < NX; i++) { V[0][t + i] = V[0][t + i - NX]; V[1][t + i] = V[1][t + i - NX]; V[2][t + i] = -V[2][t + i - NX]; V[3][t + i] = V[3][t + i - NX]; }   // tunnel walls top and bottom
    }
    dtMax() {
      const U = this.U, n = this.NX * this.NY, g1 = GAM - 1; let s = 1e-9;
      for (let k = 0; k < n; k++) { if (this.solid[k]) continue; const r = Math.max(1e-6, U[0][k]), u = U[1][k] / r, v = U[2][k] / r, p = Math.max(1e-6, g1 * (U[3][k] - 0.5 * r * (u * u + v * v))); s = Math.max(s, Math.abs(u) + Math.abs(v) + Math.sqrt(GAM * p / r)); }
      return 0.4 / s;
    }
    /* one Heun (RK2) step; returns the time step taken */
    step() {
      const U = this.U, U1 = this.U1, R = this.R, n = this.NX * this.NY, dt = this.dtMax(), S = this.solid;
      this.bc(U); this.residual(U, R);
      for (let c = 0; c < 4; c++) for (let k = 0; k < n; k++) U1[c][k] = S[k] ? U[c][k] : U[c][k] + dt * R[c][k];
      this.bc(U1); this.residual(U1, R);
      for (let c = 0; c < 4; c++) for (let k = 0; k < n; k++) if (!S[k]) U[c][k] = 0.5 * (U[c][k] + U1[c][k] + dt * R[c][k]);
      // keep density and pressure positive (strong expansions next to moving bodies)
      const g1 = GAM - 1;
      for (let k = 0; k < n; k++) {
        if (S[k]) continue; if (!(U[0][k] > 1e-4)) { const q = this.inf(); for (let c = 0; c < 4; c++) U[c][k] = q[c]; continue; }
        const r = U[0][k], ke = 0.5 * (U[1][k] * U[1][k] + U[2][k] * U[2][k]) / r; if (!(U[3][k] - ke > 1e-5 / g1)) U[3][k] = ke + 1e-5 / g1;
      }
      this.time += dt; return dt;
    }
    /* field for display: "schlieren" (density gradient), "mach", "p" */
    field(name, out) {
      const NX = this.NX, NY = this.NY, U = this.U, g1 = GAM - 1, n = NX * NY; out = out || new Float32Array(n);
      for (let k = 0; k < n; k++) {
        if (this.solid[k]) { out[k] = NaN; continue; }
        const r = U[0][k], u = U[1][k] / r, v = U[2][k] / r, p = g1 * (U[3][k] - 0.5 * r * (u * u + v * v));
        if (name === "mach") out[k] = Math.hypot(u, v) / Math.sqrt(GAM * Math.max(p, 1e-9) / r);
        else if (name === "p") out[k] = p * GAM;
        else { const i = k % NX, j = (k / NX) | 0; const ip = i < NX - 1 && !this.solid[k + 1] ? k + 1 : k, im = i > 0 && !this.solid[k - 1] ? k - 1 : k, jp = j < NY - 1 && !this.solid[k + NX] ? k + NX : k, jm = j > 0 && !this.solid[k - NX] ? k - NX : k; out[k] = Math.hypot(U[0][ip] - U[0][im], U[0][jp] - U[0][jm]) / r; }
      }
      return out;
    }
  }

  FS.FunStruct = FunStruct; FS.FunMag = FunMag; FS.FunGas = FunGas;
})(FS);
if (typeof module !== "undefined") module.exports = FS;
