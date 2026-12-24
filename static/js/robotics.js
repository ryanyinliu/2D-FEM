/* Copyright (c) 2026 Ryan Liu. All rights reserved. Multiphysics Studio Student - proprietary; see LICENSE.md.
   Copying, redistributing or reselling this file or the app is prohibited without written permission. */
/* robotics.js - serial-robot kinematics, dynamics and control for the Robotics Lab.
   - Denavit-Hartenberg parameters, standard (Craig's "distal", Spong/Corke) and modified (Craig's "proximal"),
     revolute and prismatic joints, joint offsets and limits;
   - forward kinematics, the geometric Jacobian, its singular values (SVD), manipulability (Yoshikawa), condition
     number, singular directions, a singularity search over the workspace;
   - inverse kinematics: damped least squares (singularity robust) and the closed-form 2-link solution;
   - rigid-body dynamics by the recursive Newton-Euler algorithm (RNEA): inverse dynamics, mass matrix, Coriolis and
     gravity terms, forward dynamics; viscous and Coulomb friction; DC motors behind gearboxes; torque limits;
   - controllers: independent-joint PID (anti-windup, filtered derivative), PD + gravity compensation, computed torque,
     LQR on the linearised model, Cartesian Jacobian-transpose control; trajectories (cubic, quintic, trapezoidal,
     straight lines in space);
   - gain finding: pole placement, Ziegler-Nichols (ultimate gain by simulation and by the closed-form loop), relay
     auto-tuning (Astrom-Hagglund), step-response FOPDT fit with SIMC (Skogestad) and Cohen-Coon rules, LQR with
     Bryson's rule, frequency response with gain and phase margins, root locus, and an ITAE optimiser (Nelder-Mead);
   - a cart-pole and a two-wheeled balancing robot for LQR. Everything in SI units. */
var FS = (typeof FS !== "undefined") ? FS : {};
(function (FS) {
  "use strict";
  const G0 = 9.80665, D2R = Math.PI / 180;
  /* ---------------------------------------------------------------- small linear algebra */
  const zeros = (n, m) => Array.from({ length: n }, () => new Array(m).fill(0));
  const eye = (n) => { const A = zeros(n, n); for (let i = 0; i < n; i++) A[i][i] = 1; return A; };
  const mul = (A, B) => { const n = A.length, m = B[0].length, k = B.length, C = zeros(n, m); for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { let s = 0; for (let l = 0; l < k; l++) s += A[i][l] * B[l][j]; C[i][j] = s; } return C; };
  const mv = (A, x) => A.map((r) => r.reduce((s, a, j) => s + a * x[j], 0));
  const tr = (A) => A[0].map((_, j) => A.map((r) => r[j]));
  const add = (A, B, s = 1) => A.map((r, i) => r.map((a, j) => a + s * B[i][j]));
  const scal = (A, s) => A.map((r) => r.map((a) => a * s));
  function solve(A, b) {           // Gaussian elimination with partial pivoting; b vector or matrix
    const n = A.length, M = A.map((r) => r.slice()), vec = !Array.isArray(b[0]), B = vec ? b.map((x) => [x]) : b.map((r) => r.slice()), m = B[0].length;
    for (let c = 0; c < n; c++) {
      let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
      if (Math.abs(M[p][c]) < 1e-300) throw new Error("singular matrix");
      [M[c], M[p]] = [M[p], M[c]]; [B[c], B[p]] = [B[p], B[c]];
      for (let r = c + 1; r < n; r++) { const f = M[r][c] / M[c][c]; if (!f) continue; for (let k = c; k < n; k++) M[r][k] -= f * M[c][k]; for (let k = 0; k < m; k++) B[r][k] -= f * B[c][k]; }
    }
    for (let c = n - 1; c >= 0; c--) for (let k = 0; k < m; k++) { let s = B[c][k]; for (let j = c + 1; j < n; j++) s -= M[c][j] * B[j][k]; B[c][k] = s / M[c][c]; }
    return vec ? B.map((r) => r[0]) : B;
  }
  const inv = (A) => solve(A, eye(A.length));
  function det(A) { const n = A.length, M = A.map((r) => r.slice()); let d = 1; for (let c = 0; c < n; c++) { let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r; if (Math.abs(M[p][c]) < 1e-300) return 0; if (p !== c) { [M[c], M[p]] = [M[p], M[c]]; d = -d; } d *= M[c][c]; for (let r = c + 1; r < n; r++) { const f = M[r][c] / M[c][c]; for (let k = c; k < n; k++) M[r][k] -= f * M[c][k]; } } return d; }
  /* symmetric eigen-decomposition (cyclic Jacobi) */
  function eigSym(S) {
    const n = S.length, A = S.map((r) => r.slice()), V = eye(n);
    for (let sweep = 0; sweep < 60; sweep++) {
      let off = 0; for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) off += A[i][j] * A[i][j];
      if (off < 1e-24) break;
      for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) {
        if (Math.abs(A[p][q]) < 1e-300) continue;
        const th = 0.5 * Math.atan2(2 * A[p][q], A[q][q] - A[p][p]), c = Math.cos(th), s = Math.sin(th);
        for (let k = 0; k < n; k++) { const akp = A[k][p], akq = A[k][q]; A[k][p] = c * akp - s * akq; A[k][q] = s * akp + c * akq; }
        for (let k = 0; k < n; k++) { const apk = A[p][k], aqk = A[q][k]; A[p][k] = c * apk - s * aqk; A[q][k] = s * apk + c * aqk; }
        for (let k = 0; k < n; k++) { const vkp = V[k][p], vkq = V[k][q]; V[k][p] = c * vkp - s * vkq; V[k][q] = s * vkp + c * vkq; }
      }
    }
    const idx = Array.from({ length: n }, (_, i) => i).sort((a, b) => A[b][b] - A[a][a]);
    return { values: idx.map((i) => A[i][i]), vectors: idx.map((i) => V.map((r) => r[i])) };
  }
  /* singular values and left singular vectors of an m x n matrix (from J J^T), right ones from J^T J */
  function svd(J) {
    const m = J.length, n = J[0].length, JJ = mul(J, tr(J)), e = eigSym(JJ), JtJ = eigSym(mul(tr(J), J));
    return { s: e.values.map((v) => Math.sqrt(Math.max(0, v))), U: e.vectors, V: JtJ.vectors, m, n };
  }
  /* ---------------------------------------------------------------- homogeneous transforms */
  const T4 = (R, p) => [[R[0][0], R[0][1], R[0][2], p[0]], [R[1][0], R[1][1], R[1][2], p[1]], [R[2][0], R[2][1], R[2][2], p[2]], [0, 0, 0, 1]];
  const rotZ = (t) => [[Math.cos(t), -Math.sin(t), 0], [Math.sin(t), Math.cos(t), 0], [0, 0, 1]];
  const rotX = (t) => [[1, 0, 0], [0, Math.cos(t), -Math.sin(t)], [0, Math.sin(t), Math.cos(t)]];
  /* one DH link transform. standard: Rz(theta) Tz(d) Tx(a) Rx(alpha); modified: Rx(alpha) Tx(a) Rz(theta) Tz(d) */
  function dhT(L, q, modified) {
    const th = (L.type === "P" ? L.theta : q + L.theta) + (L.type === "P" ? 0 : L.offset || 0), d = L.type === "P" ? q + L.d + (L.offset || 0) : L.d;
    const ct = Math.cos(th), st = Math.sin(th), ca = Math.cos(L.alpha), sa = Math.sin(L.alpha), a = L.a;
    if (!modified) return [[ct, -st * ca, st * sa, a * ct], [st, ct * ca, -ct * sa, a * st], [0, sa, ca, d], [0, 0, 0, 1]];
    return [[ct, -st, 0, a], [st * ca, ct * ca, -sa, -sa * d], [st * sa, ct * sa, ca, ca * d], [0, 0, 0, 1]];
  }
  const rot = (T) => [[T[0][0], T[0][1], T[0][2]], [T[1][0], T[1][1], T[1][2]], [T[2][0], T[2][1], T[2][2]]];
  const pos = (T) => [T[0][3], T[1][3], T[2][3]];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const vsub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], vadd = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], vs = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
  const norm = (a) => Math.hypot(...a);
  /* rotation matrix -> roll, pitch, yaw (Z-Y-X) and the orientation error (axis-angle) between two rotations */
  const rpy = (R) => [Math.atan2(R[2][1], R[2][2]), Math.atan2(-R[2][0], Math.hypot(R[2][1], R[2][2])), Math.atan2(R[1][0], R[0][0])];
  function orientErr(Rd, R) { const Re = mul(Rd, tr(R)); return vs([Re[2][1] - Re[1][2], Re[0][2] - Re[2][0], Re[1][0] - Re[0][1]], 0.5); }

  /* ================================================================ the robot */
  class Robot {
    /* links: [{ type: "R"|"P", a, alpha, d, theta, offset, qmin, qmax, m, rc: [x,y,z] (centre of mass in the link frame),
       I: [Ixx, Iyy, Izz] (about the centre of mass, link frame), b (viscous friction), fc (Coulomb), motor: { kt, R, L, J, G, tmax } }] */
    constructor(o) {
      this.name = o.name || "Robot"; this.modified = !!o.modified; this.planar = !!o.planar;
      this.links = o.links.map((L) => Object.assign({ type: "R", a: 0, alpha: 0, d: 0, theta: 0, offset: 0, qmin: -Math.PI, qmax: Math.PI, m: 1, rc: [0, 0, 0], I: [0.01, 0.01, 0.01], b: 0, fc: 0 }, L));
      this.n = this.links.length; this.g = o.g || [0, 0, -G0]; this.tool = o.tool || [0, 0, 0]; this.base = o.base || eye(4);
      this.q0 = o.q0 || new Array(this.n).fill(0); this.about = o.about || ""; this.load = o.load || 0;
    }
    /* frames 0..n (base to tool) */
    frames(q) {
      const F = [this.base]; let T = this.base;
      for (let i = 0; i < this.n; i++) { T = mul(T, dhT(this.links[i], q[i], this.modified)); F.push(T); }
      if (this.tool.some((x) => x)) { const Tt = mul(T, T4(eye(3), this.tool)); F.push(Tt); } else F.push(T);
      return F;
    }
    fk(q) { const F = this.frames(q); return F[F.length - 1]; }
    /* geometric Jacobian (6 x n): linear velocity on top, angular below */
    jacobian(q) {
      const F = this.frames(q), pe = pos(F[F.length - 1]), J = zeros(6, this.n);
      for (let i = 0; i < this.n; i++) {
        // standard DH: joint i moves about z of frame i-1; modified DH: about z of frame i
        const Fi = this.modified ? F[i + 1] : F[i], z = [Fi[0][2], Fi[1][2], Fi[2][2]], p = pos(Fi);
        if (this.links[i].type === "P") { J[0][i] = z[0]; J[1][i] = z[1]; J[2][i] = z[2]; }
        else { const c = cross(z, vsub(pe, p)); J[0][i] = c[0]; J[1][i] = c[1]; J[2][i] = c[2]; J[3][i] = z[0]; J[4][i] = z[1]; J[5][i] = z[2]; }
      }
      return J;
    }
    /* the rows that matter: planar arms move in x-y and turn about z */
    taskRows() { if (this.planar) return [0, 1, 5].slice(0, Math.min(3, this.n)); return this.n >= 6 ? [0, 1, 2, 3, 4, 5] : [0, 1, 2].concat(this.n > 3 ? [5, 4, 3].slice(0, this.n - 3) : []); }
    taskJ(q, rows) { const J = this.jacobian(q); return (rows || this.taskRows()).map((r) => J[r]); }
    /* singularity measures: singular values, manipulability w = sqrt(det(J J^T)), condition number, the direction the
       tool cannot move in (the left singular vector of the smallest singular value) */
    singular(q, rows) {
      const J = this.taskJ(q, rows), S = svd(J), smin = S.s[S.s.length - 1], smax = S.s[0];
      let w = 1; for (const s of S.s) w *= s;
      return { sv: S.s, w, cond: smin > 1e-12 ? smax / smin : Infinity, lost: S.U[S.U.length - 1], null: S.V[S.V.length - 1], J, near: smin < 1e-3 * Math.max(smax, 1e-9) };
    }
    /* scan the joint space (two chosen joints) for low manipulability: a map w(q_i, q_j) */
    singMap(i, j, N, qref) { const q = (qref || this.q0).slice(), L1 = this.links[i], L2 = this.links[j], out = [];
      for (let a = 0; a < N; a++) { q[i] = L1.qmin + (L1.qmax - L1.qmin) * a / (N - 1); const row = []; for (let b = 0; b < N; b++) { q[j] = L2.qmin + (L2.qmax - L2.qmin) * b / (N - 1); row.push(this.singular(q).w); } out.push(row); }
      return out; }
    clamp(q) { return q.map((x, i) => Math.max(this.links[i].qmin, Math.min(this.links[i].qmax, x))); }
    /* damped least squares IK: dq = J^T (J J^T + lambda^2 I)^-1 e, with lambda growing near singularities */
    ik(target, q0, o = {}) {
      let q = (q0 || this.q0).slice(); const rows = o.rows || this.taskRows(), it0 = o.maxIt || 200, tol = o.tol || 1e-6, lam0 = o.lambda != null ? o.lambda : 0.05;
      const want = (T) => { const p = pos(T), e = vsub(target.p, p); let ang = [0, 0, 0]; if (target.R) ang = orientErr(target.R, rot(T)); else if (target.phi != null && this.planar) { const ph = Math.atan2(T[1][0], T[0][0]); let d = target.phi - ph; d = Math.atan2(Math.sin(d), Math.cos(d)); ang = [0, 0, d]; } return rows.map((r) => (r < 3 ? e[r] : ang[r - 3])); };
      let err = Infinity, k = 0;
      for (k = 0; k < it0; k++) {
        const T = this.fk(q), e = want(T); err = Math.hypot(...e); if (err < tol) break;
        const J = this.taskJ(q, rows), S = this.singular(q, rows), smin = S.sv[S.sv.length - 1], lam = smin < 0.05 ? lam0 * (1 - (smin / 0.05) ** 2) + 1e-4 : 1e-4;
        const JJ = add(mul(J, tr(J)), scal(eye(rows.length), lam * lam)), y = solve(JJ, e), dq = mv(tr(J), y);
        const step = Math.min(1, (o.maxStep || 0.3) / Math.max(1e-12, Math.hypot(...dq)));
        q = this.clamp(q.map((x, i) => x + step * dq[i]));
      }
      return { q, err, iterations: k, ok: err < Math.max(tol * 100, 1e-4) };
    }
    /* ---------------- dynamics: recursive Newton-Euler in the base frame */
    rnea(q, qd, qdd, gOn = true, fTool) {
      const n = this.n, F = this.frames(q), g = gOn ? this.g : [0, 0, 0];
      const w = [], wd = [], vd = [], ac = [], z = [], p = [], pc = [];
      let wP = [0, 0, 0], wdP = [0, 0, 0], vdP = vs(g, -1);       // gravity as an upward acceleration of the base
      let pPrev = pos(F[0]);
      for (let i = 0; i < n; i++) {
        const Fa = this.modified ? F[i + 1] : F[i], zi = [Fa[0][2], Fa[1][2], Fa[2][2]], Fi = F[i + 1], Ri = rot(Fi), pi = pos(Fi), L = this.links[i];
        const pciw = vadd(pi, mv(Ri, L.rc)), rJ = pos(Fa);      // joint axis point
        let wi, wdi, vdJ;
        // acceleration of the joint point from the previous link
        const vdA = vadd(vdP, vadd(cross(wdP, vsub(rJ, pPrev)), cross(wP, cross(wP, vsub(rJ, pPrev)))));
        if (L.type === "R") { wi = vadd(wP, vs(zi, qd[i])); wdi = vadd(vadd(wdP, vs(zi, qdd[i])), cross(wP, vs(zi, qd[i]))); vdJ = vdA; }
        else { wi = wP; wdi = wdP; vdJ = vadd(vdA, vadd(vs(zi, qdd[i]), cross(vs(wP, 2), vs(zi, qd[i])))); }
        const aci = vadd(vdJ, vadd(cross(wdi, vsub(pciw, rJ)), cross(wi, cross(wi, vsub(pciw, rJ)))));
        w.push(wi); wd.push(wdi); ac.push(aci); z.push(zi); p.push(rJ); pc.push(pciw);
        // the next joint point's acceleration: carry it at the joint point of this link, with this link's velocities
        wP = wi; wdP = wdi; vdP = vdJ; pPrev = rJ;
      }
      const tau = new Array(n).fill(0); let f = fTool ? fTool.slice(0, 3) : [0, 0, 0], nmt = fTool ? fTool.slice(3, 6) : [0, 0, 0];
      let pNext = pos(F[F.length - 1]);
      const tip = pos(F[F.length - 1]);
      if (this.load) { const mL = this.load; f = vadd(f, vs(vadd(ac[n - 1], [0, 0, 0]), mL)); }
      // backward: forces and moments about each joint point
      for (let i = n - 1; i >= 0; i--) {
        const L = this.links[i], Ri = rot(F[i + 1]), Ic = Ri.map((r, a) => r.map((_, b) => r[0] * L.I[0] * Ri[b][0] + r[1] * L.I[1] * Ri[b][1] + r[2] * L.I[2] * Ri[b][2]));
        const Fi = vs(ac[i], L.m), Iw = mv(Ic, w[i]), Ni = vadd(mv(Ic, wd[i]), cross(w[i], Iw));
        // moment about joint i: own inertia, own force at the centre of mass, and the outboard force carried from pNext
        const fo = f, no = nmt;
        f = vadd(fo, Fi);
        nmt = vadd(vadd(no, Ni), vadd(cross(vsub(pc[i], p[i]), Fi), cross(vsub(pNext, p[i]), fo)));
        if (i === n - 1 && this.load) { /* the load already sits in fo at the tool point */ }
        tau[i] = L.type === "R" ? dot(nmt, z[i]) : dot(f, z[i]);
        pNext = p[i];
      }
      void tip;
      return tau;
    }
    massMatrix(q) { const n = this.n, M = zeros(n, n), z = new Array(n).fill(0); for (let j = 0; j < n; j++) { const e = z.slice(); e[j] = 1; const c = this.rnea(q, z, e, false); for (let i = 0; i < n; i++) M[i][j] = c[i]; } return M; }
    gravity(q) { const z = new Array(this.n).fill(0); return this.rnea(q, z, z, true); }
    coriolis(q, qd) { return this.rnea(q, qd, new Array(this.n).fill(0), false); }
    friction(qd) { return qd.map((v, i) => this.links[i].b * v + this.links[i].fc * Math.tanh(v / 0.01)); }
    /* forward dynamics: qdd = M^-1 (tau - C qd - g - friction) */
    accel(q, qd, tau) { const M = this.massMatrix(q), h = this.rnea(q, qd, new Array(this.n).fill(0), true), fr = this.friction(qd); return solve(M, tau.map((t, i) => t - h[i] - fr[i])); }
    /* total energy (for checking the integrator): kinetic 1/2 qd' M qd + potential sum m g h */
    energy(q, qd) { const M = this.massMatrix(q), ke = 0.5 * qd.reduce((s, a, i) => s + a * M[i].reduce((t, m, j) => t + m * qd[j], 0), 0); const F = this.frames(q); let pe = 0;
      for (let i = 0; i < this.n; i++) { const pc = vadd(pos(F[i + 1]), mv(rot(F[i + 1]), this.links[i].rc)); pe -= this.links[i].m * dot(this.g, pc); } return ke + pe; }
    /* the positions of every joint and the tool (for drawing) */
    points(q) { return this.frames(q).map(pos); }
    reach() { let r = 0; for (const L of this.links) r += Math.abs(L.a) + Math.abs(L.d) + (L.type === "P" ? Math.max(Math.abs(L.qmin), Math.abs(L.qmax)) : 0); return r + norm(this.tool) || 1; }
  }

  /* ================================================================ robot library (published DH tables) */
  const RL = {};
  /* planar arms in the x-y plane, gravity along -y */
  RL.twoLink = () => new Robot({ name: "Two-link planar arm", planar: true, g: [0, -G0, 0], about: "Two revolute joints, 0.5 m and 0.4 m links: the textbook arm. Singular when the elbow is straight (q2 = 0) or folded (q2 = ±180°).",
    links: [{ a: 0.5, m: 2.0, rc: [-0.25, 0, 0], I: [0.002, 0.042, 0.042], b: 0.05, motor: { kt: 0.05, R: 1.2, J: 2e-5, G: 100, tmax: 30 } }, { a: 0.4, m: 1.2, rc: [-0.2, 0, 0], I: [0.001, 0.016, 0.016], b: 0.03, motor: { kt: 0.05, R: 1.2, J: 2e-5, G: 60, tmax: 15 } }], q0: [30 * D2R, 60 * D2R] });
  RL.threeLink = () => new Robot({ name: "Three-link planar arm (redundant)", planar: true, g: [0, -G0, 0], about: "Three revolute joints for a planar position: one extra joint (redundancy) lets the elbow move while the tool stays still (null space).",
    links: [{ a: 0.4, m: 1.6, rc: [-0.2, 0, 0], I: [0.001, 0.021, 0.021], b: 0.05 }, { a: 0.35, m: 1.2, rc: [-0.175, 0, 0], I: [0.001, 0.012, 0.012], b: 0.04 }, { a: 0.25, m: 0.6, rc: [-0.125, 0, 0], I: [0.0005, 0.003, 0.003], b: 0.03 }], q0: [20 * D2R, 40 * D2R, 30 * D2R] });
  RL.pendulum = () => new Robot({ name: "Single joint (motor + arm)", planar: true, g: [0, -G0, 0], about: "One motor turning a 0.3 m arm against gravity: the place to learn PID, pole placement and Ziegler-Nichols on a real joint.",
    links: [{ a: 0.3, m: 0.5, rc: [-0.15, 0, 0], I: [0.0002, 0.0038, 0.0038], b: 0.02, fc: 0.01, motor: { kt: 0.03, R: 2, J: 1e-5, G: 50, tmax: 3 } }], q0: [-90 * D2R] });
  /* SCARA (RRPR): Epson-style table robot; z up */
  RL.scara = () => new Robot({ name: "SCARA (RRPR)", about: "Selective-compliance arm for pick and place: two horizontal elbow joints, a vertical prismatic quill and a wrist roll. Gravity is taken only by the prismatic joint.",
    links: [{ a: 0.325, d: 0.2, m: 6, rc: [-0.16, 0, 0], I: [0.01, 0.06, 0.06], b: 0.5 }, { a: 0.275, alpha: Math.PI, m: 3.5, rc: [-0.13, 0, 0], I: [0.005, 0.025, 0.025], b: 0.3 }, { type: "P", qmin: 0, qmax: 0.2, m: 1, I: [0.002, 0.002, 0.0002], b: 5 }, { m: 0.3, I: [0.0002, 0.0002, 0.0003], b: 0.01 }], q0: [20 * D2R, 50 * D2R, 0.08, 0] });
  /* PUMA 560: standard DH and inertial data from Corke, "Robotics, Vision and Control" (Armstrong et al. 1986 masses) */
  RL.puma560 = () => new Robot({ name: "PUMA 560 (6 joints)", about: "The classic industrial arm (Unimation, 1978). Standard DH table and the Armstrong (1986) masses and inertias as published by Corke. Shoulder, elbow and wrist singularities.",
    links: [
      { a: 0, alpha: Math.PI / 2, d: 0, m: 0, rc: [0, 0, 0], I: [0, 0.35, 0], qmin: -160 * D2R, qmax: 160 * D2R, b: 1.48e-3 * 62.6 ** 2 },
      { a: 0.4318, alpha: 0, d: 0, m: 17.4, rc: [-0.3638, 0.006, 0.2275], I: [0.13, 0.524, 0.539], qmin: -245 * D2R, qmax: 45 * D2R, b: 0.817e-3 * 107.8 ** 2 },
      { a: 0.0203, alpha: -Math.PI / 2, d: 0.15005, m: 4.8, rc: [-0.0203, -0.0141, 0.07], I: [0.066, 0.086, 0.0125], qmin: -45 * D2R, qmax: 225 * D2R, b: 1.38e-3 * 53.7 ** 2 },
      { a: 0, alpha: Math.PI / 2, d: 0.4318, m: 0.82, rc: [0, 0.019, 0], I: [0.0018, 0.0013, 0.0018], qmin: -110 * D2R, qmax: 170 * D2R, b: 71.2e-6 * 76 ** 2 },
      { a: 0, alpha: -Math.PI / 2, d: 0, m: 0.34, rc: [0, 0, 0], I: [0.0003, 0.0004, 0.0003], qmin: -100 * D2R, qmax: 100 * D2R, b: 82.6e-6 * 71.9 ** 2 },
      { a: 0, alpha: 0, d: 0, m: 0.09, rc: [0, 0, 0.032], I: [0.00015, 0.00015, 0.00004], qmin: -266 * D2R, qmax: 266 * D2R, b: 36.7e-6 * 76.7 ** 2 }], q0: [0, Math.PI / 4, Math.PI, 0, Math.PI / 4, 0] });
  /* UR5: DH parameters published by Universal Robots; masses from the UR5 datasheet / URDF */
  RL.ur5 = () => new Robot({ name: "UR5 collaborative arm (6 joints)", about: "Universal Robots UR5: DH parameters as published by the maker (d1 0.089159, a2 -0.425, a3 -0.39225, d4 0.10915, d5 0.09465, d6 0.0823). Wrist singularity when joint 5 is 0.",
    links: [{ d: 0.089159, alpha: Math.PI / 2, m: 3.7, rc: [0, -0.02561, 0.00193], I: [0.0067, 0.0064, 0.0067] }, { a: -0.425, m: 8.393, rc: [0.2125, 0, 0.11336], I: [0.0149, 0.3564, 0.3553] }, { a: -0.39225, m: 2.275, rc: [0.15, 0, 0.0265], I: [0.0025, 0.0551, 0.0546] },
      { d: 0.10915, alpha: Math.PI / 2, m: 1.219, rc: [0, -0.0018, 0.01634], I: [0.0012, 0.0012, 0.0009] }, { d: 0.09465, alpha: -Math.PI / 2, m: 1.219, rc: [0, 0.0018, 0.01634], I: [0.0012, 0.0012, 0.0009] }, { d: 0.0823, m: 0.1879, rc: [0, 0, -0.001159], I: [0.0001, 0.0001, 0.0001] }],
    q0: [0, -Math.PI / 2, Math.PI / 2, -Math.PI / 2, -Math.PI / 2, 0] });
  /* Stanford arm (Scheinman, 1969): spherical arm with a prismatic joint; DH from Paul (1981) */
  RL.stanford = () => new Robot({ name: "Stanford arm (RRPRRR)", about: "The first electric computer-controlled arm (Scheinman, 1969): a spherical shoulder with a sliding (prismatic) boom and a spherical wrist.",
    links: [{ d: 0.412, alpha: -Math.PI / 2, m: 9.29, rc: [0, 0.0175, -0.1105], I: [0.276, 0.255, 0.071] }, { d: 0.154, alpha: Math.PI / 2, m: 5.01, rc: [0, -1.054, 0], I: [0.108, 0.018, 0.1] }, { type: "P", alpha: 0, theta: -Math.PI / 2, qmin: 0.2, qmax: 1.0, m: 4.25, rc: [0, 0, -6.447], I: [2.51, 2.51, 0.006] },
      { alpha: -Math.PI / 2, m: 1.08, rc: [0, 0.092, -0.054], I: [0.002, 0.001, 0.001] }, { alpha: Math.PI / 2, m: 0.63, rc: [0, 0, 0.566], I: [0.003, 0.003, 0.0004] }, { d: 0.263, m: 0.51, rc: [0, 0, 1.554], I: [0.013, 0.013, 0.0003] }], q0: [0, Math.PI / 3, 0.5, 0, 0, 0] });
  /* Cartesian gantry (PPP): 3D printers, CNC */
  RL.gantry = () => new Robot({ name: "Cartesian gantry (PPP)", about: "Three sliding axes at right angles (3D printers, CNC routers, pick-and-place): the Jacobian is constant, so there are no singularities at all.",
    links: [{ type: "P", alpha: -Math.PI / 2, theta: -Math.PI / 2, qmin: 0, qmax: 0.6, m: 4, b: 20 }, { type: "P", alpha: -Math.PI / 2, theta: -Math.PI / 2, qmin: 0, qmax: 0.4, m: 2, b: 20 }, { type: "P", qmin: 0, qmax: 0.3, m: 1, b: 20 }], q0: [0.3, 0.2, 0.1] });
  FS.ROBOTS = [["twoLink", "Two-link planar arm"], ["threeLink", "Three-link planar arm (redundant)"], ["pendulum", "Single joint (motor + arm)"], ["scara", "SCARA"], ["puma560", "PUMA 560"], ["ur5", "UR5"], ["stanford", "Stanford arm"], ["gantry", "Cartesian gantry"]];

  /* ================================================================ trajectories */
  const Traj = {
    cubic(q0, q1, T) { return (t) => { const s = Math.min(1, Math.max(0, t / T)), p = 3 * s * s - 2 * s * s * s, v = (6 * s - 6 * s * s) / T, a = (6 - 12 * s) / (T * T); return { q: q0.map((a0, i) => a0 + (q1[i] - a0) * p), qd: q0.map((a0, i) => (q1[i] - a0) * (s < 1 ? v : 0)), qdd: q0.map((a0, i) => (q1[i] - a0) * (s < 1 ? a : 0)) }; }; },
    quintic(q0, q1, T) { return (t) => { const s = Math.min(1, Math.max(0, t / T)), p = 10 * s ** 3 - 15 * s ** 4 + 6 * s ** 5, v = (30 * s * s - 60 * s ** 3 + 30 * s ** 4) / T, a = (60 * s - 180 * s * s + 120 * s ** 3) / (T * T); return { q: q0.map((a0, i) => a0 + (q1[i] - a0) * p), qd: q0.map((a0, i) => (q1[i] - a0) * v), qdd: q0.map((a0, i) => (q1[i] - a0) * a) }; }; },
    /* trapezoidal velocity: accelerate, cruise, decelerate (all joints synchronised) with cruise speed vmax [unit/s] for the largest move */
    trapezoid(q0, q1, vmax, amax) {
      const D = Math.max(...q0.map((a, i) => Math.abs(q1[i] - a)), 1e-12); let ta = vmax / amax, T;
      if (amax * ta * ta > D) { ta = Math.sqrt(D / amax); T = 2 * ta; vmax = amax * ta; } else T = D / vmax + ta;
      const f = (t) => { t = Math.max(0, Math.min(T, t)); let s, v, a; if (t < ta) { s = 0.5 * amax * t * t; v = amax * t; a = amax; } else if (t < T - ta) { s = 0.5 * amax * ta * ta + vmax * (t - ta); v = vmax; a = 0; } else { const r = T - t; s = D - 0.5 * amax * r * r; v = amax * r; a = -amax; } const k = s / D;
        return { q: q0.map((a0, i) => a0 + (q1[i] - a0) * k), qd: q0.map((a0, i) => (q1[i] - a0) / D * v), qdd: q0.map((a0, i) => (q1[i] - a0) / D * a) }; };
      f.T = T; return f;
    },
    step(q0, q1) { return () => ({ q: q1.slice(), qd: q1.map(() => 0), qdd: q1.map(() => 0) }); },
    /* a straight line of the tool (planar or 3D position) solved by IK at every point, then differentiated */
    line(robot, q0, p1, T, phi) { const p0 = pos(robot.fk(q0)), N = 60, Q = [q0.slice()]; let q = q0.slice();
      for (let k = 1; k <= N; k++) { const s = 10 * (k / N) ** 3 - 15 * (k / N) ** 4 + 6 * (k / N) ** 5, p = vadd(p0, vs(vsub(p1, p0), s)); q = robot.ik({ p, phi }, q, { maxIt: 60 }).q; Q.push(q); }
      return (t) => { const u = Math.max(0, Math.min(1, t / T)) * N, k = Math.min(N - 1, Math.floor(u)), w = u - k, qq = Q[k].map((a, i) => a + w * (Q[k + 1][i] - a)), dt = T / N;
        const qd = t >= T ? qq.map(() => 0) : Q[k].map((a, i) => (Q[k + 1][i] - a) / dt); return { q: qq, qd, qdd: qq.map(() => 0) }; }; },
  };

  /* ================================================================ controllers */
  /* gains per joint: { kp, ki, kd, N (derivative filter), umax } */
  function makeController(robot, type, gains, extra = {}) {
    const n = robot.n, I = new Array(n).fill(0), Df = new Array(n).fill(0), E0 = new Array(n).fill(null);
    const tmax = robot.links.map((L, i) => (gains.umax && gains.umax[i] != null ? gains.umax[i] : L.motor ? L.motor.tmax : Infinity));
    const sat = (u) => u.map((x, i) => Math.max(-tmax[i], Math.min(tmax[i], x)));
    const pid = (e, ed, dt, i) => { const g = gains.joints[i]; const N = g.N || 50; Df[i] = E0[i] == null ? 0 : (Df[i] + N * dt * (e - E0[i]) / dt) / (1 + N * dt); E0[i] = e;   // filtered derivative of the error
      return { p: g.kp * e, i: g.ki * I[i], d: g.kd * (extra.dOnMeas ? ed : Df[i]) }; };
    return {
      type, reset() { I.fill(0); Df.fill(0); E0.fill(null); },
      u(t, q, qd, ref, dt) {
        const e = ref.q.map((r, i) => r - q[i]), ed = ref.qd.map((r, i) => r - qd[i]);
        let u;
        if (type === "pid" || type === "pd+g") {
          u = e.map((ei, i) => { const c = pid(ei, ed[i], dt, i); return c.p + c.i + (extra.dOnMeas ? gains.joints[i].kd * ed[i] : c.d); });
          if (type === "pd+g") { const g = robot.gravity(q); u = u.map((x, i) => x + g[i]); }
        } else if (type === "ct") {      // computed torque: tau = M (qdd_ref + Kd ed + Kp e + Ki int e) + C qd + g + friction
          const v = ref.qdd.map((a, i) => a + gains.joints[i].kd * ed[i] + gains.joints[i].kp * e[i] + gains.joints[i].ki * I[i]);
          const M = (extra.model || robot).massMatrix(q), h = (extra.model || robot).rnea(q, qd, new Array(n).fill(0), true), fr = (extra.model || robot).friction(qd);
          u = mv(M, v).map((x, i) => x + h[i] + fr[i]);
        } else if (type === "lqr") {      // tau = g(q) + M (qdd_ref) - K [q - qr; qd - qdr]  (LQR about the reference, gravity cancelled)
          const K = gains.K, x = q.map((a, i) => a - ref.q[i]).concat(qd.map((a, i) => a - ref.qd[i])), g = robot.gravity(q), M = robot.massMatrix(q);
          const ff = mv(M, ref.qdd); u = g.map((gi, i) => gi + ff[i] - K[i].reduce((s, k, j) => s + k * x[j], 0));
        } else if (type === "jt") {       // Jacobian transpose: tau = J^T (Kp e_x + Kd e_v) + g - D qd
          const T = robot.fk(q), J = robot.taskJ(q), rows = robot.taskRows(), px = pos(T), pr = extra.target, ex = rows.map((r) => (r < 3 ? pr[r] - px[r] : 0)), vx = mv(J, qd);
          const F = ex.map((x, i) => gains.kx * x - gains.dx * vx[i]), g = robot.gravity(q); u = mv(tr(J), F).map((x, i) => x + g[i] - (gains.dq || 0) * qd[i]);
        } else u = new Array(n).fill(0);
        const us = sat(u);
        // anti-windup: integrate only while not saturated (conditional integration)
        for (let i = 0; i < n; i++) if (Math.abs(us[i] - u[i]) < 1e-12 || Math.sign(e[i]) !== Math.sign(u[i])) I[i] += e[i] * dt;
        return { u: us, uRaw: u, e };
      },
    };
  }
  /* DC motor behind a gearbox: the joint sees G kt i, the motor's reflected inertia G^2 J and back-EMF. With a current
     loop (torque control) the motor is a torque source up to tmax; in voltage mode the joint torque is G kt (V - kE w G)/R */
  function motorTorque(L, cmd, qd, mode) { const m = L.motor; if (!m) return cmd; if (mode === "voltage") { const V = Math.max(-24, Math.min(24, cmd)), w = qd * m.G, i = (V - m.kt * w) / m.R; return m.G * m.kt * i * (m.eta || 0.9); } return cmd; }

  /* ================================================================ simulation */
  /* simulate(robot, { ctrl, ref: t -> {q, qd, qdd}, q0, qd0, T, dt, noise, encoderCPR, dist: t -> tau }) */
  function simulate(robot, o) {
    const n = robot.n, dt = o.dt || 1e-3, T = o.T || 2, sub = o.sub || 4, h = dt / sub;
    let q = (o.q0 || robot.q0).slice(), qd = (o.qd0 || new Array(n).fill(0)).slice(), t = 0; const out = { t: [], q: [], qd: [], u: [], e: [], ref: [], energy: [], tip: [] };
    const reflJ = robot.links.map((L) => (L.motor ? L.motor.J * L.motor.G * L.motor.G : 0));
    const acc = (q, qd, tau) => { const M = robot.massMatrix(q); for (let i = 0; i < n; i++) M[i][i] += reflJ[i]; const hh = robot.rnea(q, qd, new Array(n).fill(0), true), fr = robot.friction(qd); return solve(M, tau.map((x, i) => x - hh[i] - fr[i])); };
    const quant = o.encoderCPR ? (x) => Math.round(x / (2 * Math.PI) * o.encoderCPR * 4) * 2 * Math.PI / (o.encoderCPR * 4) : (x) => x;   // x4 quadrature decoding
    let rnd = o.seed || 12345; const gauss = () => { rnd = (rnd * 16807) % 2147483647; const u1 = rnd / 2147483647; rnd = (rnd * 16807) % 2147483647; const u2 = rnd / 2147483647; return Math.sqrt(-2 * Math.log(u1 + 1e-12)) * Math.cos(2 * Math.PI * u2); };
    o.ctrl.reset && o.ctrl.reset();
    let qm = q.slice(), qdm = qd.slice(), qPrev = q.slice(); const nD = Math.round((o.delay || 0) / dt), buf = [];
    const steps = Math.round(T / dt);
    for (let k = 0; k <= steps; k++) {
      const ref = o.ref(t);
      // measurement: encoder counts (and noise), velocity by differencing the measured angle
      qm = q.map((x, i) => quant(x) + (o.noise ? o.noise * gauss() : 0)); qdm = o.encoderCPR || o.noise ? qm.map((x, i) => (k ? (x - qPrev[i]) / dt : qd[i])) : qd.slice(); qPrev = qm.slice();
      if (nD) { buf.push([qm, qdm]); const old = buf.length > nD ? buf.shift() : buf[0]; qm = old[0]; qdm = old[1]; }   // sensor + computation delay
      const c = o.ctrl.u(t, qm, qdm, ref, dt), d = o.dist ? o.dist(t) : null;
      const tau = c.u.map((x, i) => motorTorque(robot.links[i], x, qd[i], o.mode) + (d ? d[i] || 0 : 0));
      if (k % (o.every || 1) === 0) { out.t.push(t); out.q.push(q.slice()); out.qd.push(qd.slice()); out.u.push(c.u.slice()); out.e.push(c.e.slice()); out.ref.push(ref.q.slice()); if (o.energy) out.energy.push(robot.energy(q, qd)); if (o.tip) out.tip.push(pos(robot.fk(q))); }
      for (let s = 0; s < sub; s++) {            // RK4 with the torque held over the control period (zero-order hold)
        const k1a = acc(q, qd, tau), k1v = qd;
        const q2 = q.map((x, i) => x + 0.5 * h * k1v[i]), qd2 = qd.map((x, i) => x + 0.5 * h * k1a[i]), k2a = acc(q2, qd2, tau);
        const q3 = q.map((x, i) => x + 0.5 * h * qd2[i]), qd3 = qd.map((x, i) => x + 0.5 * h * k2a[i]), k3a = acc(q3, qd3, tau);
        const q4 = q.map((x, i) => x + h * qd3[i]), qd4 = qd.map((x, i) => x + h * k3a[i]), k4a = acc(q4, qd4, tau);
        q = q.map((x, i) => x + h / 6 * (k1v[i] + 2 * qd2[i] + 2 * qd3[i] + qd4[i])); qd = qd.map((x, i) => x + h / 6 * (k1a[i] + 2 * k2a[i] + 2 * k3a[i] + k4a[i]));
        for (let i = 0; i < n; i++) { const L = robot.links[i]; if (q[i] > L.qmax) { q[i] = L.qmax; if (qd[i] > 0) qd[i] = 0; } if (q[i] < L.qmin) { q[i] = L.qmin; if (qd[i] < 0) qd[i] = 0; } }   // hard stops
        if (!q.every(isFinite)) throw new Error("the simulation became unstable: the gains are too high for this time step");
      }
      t += dt;
    }
    return out;
  }
  /* step-response measures of one joint: rise time (10-90 %), overshoot, settling time (2 %), steady-state error, ITAE, peak torque */
  function stepInfo(sim, j, q0, q1) {
    const D = q1 - q0, y = sim.q.map((q) => (q[j] - q0) / (D || 1)), t = sim.t; let t10 = null, t90 = null, pk = -Infinity, ts = 0, itae = 0, umax = 0;
    for (let k = 0; k < y.length; k++) { if (t10 == null && y[k] >= 0.1) t10 = t[k]; if (t90 == null && y[k] >= 0.9) t90 = t[k]; pk = Math.max(pk, y[k]); if (Math.abs(y[k] - 1) > 0.02) ts = t[k]; if (k) itae += t[k] * Math.abs(1 - y[k]) * (t[k] - t[k - 1]); umax = Math.max(umax, Math.abs(sim.u[k][j])); }
    return { rise: t10 != null && t90 != null ? t90 - t10 : NaN, overshoot: Math.max(0, pk - 1) * 100, settle: ts, sse: (1 - y[y.length - 1]) * D, itae, umax, final: y[y.length - 1] };
  }

  /* ================================================================ linear models and gain finding */
  /* one joint about q*: J_eff qdd + b qd + k_g (q - q*) = tau  (k_g: gravity stiffness dg/dq; J_eff includes the reflected motor inertia) */
  /* comp: the controller cancels gravity (PD + g, computed torque), so the loop sees no gravity stiffness: k_g = 0 (kgRaw keeps it) */
  function jointModel(robot, j, q, comp) {
    q = (q || robot.q0).slice(); const M = robot.massMatrix(q), L = robot.links[j], refl = L.motor ? L.motor.J * L.motor.G ** 2 : 0;
    const dq = 1e-5, qp = q.slice(), qm = q.slice(); qp[j] += dq; qm[j] -= dq; const kg = (robot.gravity(qp)[j] - robot.gravity(qm)[j]) / (2 * dq);
    return { J: M[j][j] + refl, b: L.b || 0, kg: comp ? 0 : kg, kgRaw: kg, comp: !!comp, tmax: L.motor ? L.motor.tmax : Infinity };
  }
  /* pole placement for PD (+ gravity comp.) on J s^2 + b s: Kp = J wn^2, Kd = 2 zeta wn J - b; PID: (s + a wn)(s^2 + 2 zeta wn s + wn^2) */
  function polePlace(m, wn, zeta, withI, alpha = 1) {
    if (!withI) return { kp: m.J * wn * wn - m.kg, kd: Math.max(0, 2 * zeta * wn * m.J - m.b), ki: 0 };
    const p = alpha * wn; return { kp: m.J * (wn * wn + 2 * zeta * wn * p) - m.kg, kd: Math.max(0, m.J * (2 * zeta * wn + p) - m.b), ki: m.J * wn * wn * p };
  }
  /* closed-loop polynomial of J s^2 + b s + kg with PID: J s^3 + (b + kd) s^2 + (kg + kp) s + ki = 0 (roots by Durand-Kerner) */
  function polyRoots(c) {          // c: coefficients, highest power first
    const n = c.length - 1, a = c.map((x) => x / c[0]); let z = Array.from({ length: n }, (_, k) => [0.4 * Math.cos(2.1 * k + 0.4) + 0.9 * Math.cos(k), 0.9 * Math.sin(2.1 * k + 0.4)]);
    const cm = (p, q) => [p[0] * q[0] - p[1] * q[1], p[0] * q[1] + p[1] * q[0]], cd = (p, q) => { const d = q[0] * q[0] + q[1] * q[1] || 1e-300; return [(p[0] * q[0] + p[1] * q[1]) / d, (p[1] * q[0] - p[0] * q[1]) / d]; };
    const scale = Math.max(1, ...a.slice(1).map((x) => Math.abs(x) ** (1 / n))) ; z = z.map((p) => [p[0] * scale, p[1] * scale]);
    for (let it = 0; it < 500; it++) { let mv0 = 0; z = z.map((zi, i) => { let f = [1, 0]; for (let k = 1; k <= n; k++) f = [f[0] * zi[0] - f[1] * zi[1] + a[k], f[0] * zi[1] + f[1] * zi[0]]; let d = [1, 0]; z.forEach((zj, j) => { if (j !== i) d = cm(d, [zi[0] - zj[0], zi[1] - zj[1]]); }); const dz = cd(f, d); mv0 = Math.max(mv0, Math.hypot(...dz)); return [zi[0] - dz[0], zi[1] - dz[1]]; }); if (mv0 < 1e-12 * scale) break; }
    return z;
  }
  const closedPoles = (m, g) => polyRoots(g.ki ? [m.J, m.b + g.kd, m.kg + g.kp, g.ki] : [m.J, m.b + g.kd, m.kg + g.kp]);
  /* open-loop frequency response L(jw) = C(jw) P(jw), P = 1 / (J s^2 + b s + kg), C = kp + ki/s + kd s N/(s+N), with an
     optional delay (sample-and-hold ~ T/2 + computation); gain and phase margins */
  function freqResp(m, g, o = {}) {
    const N = g.N || 50, delay = o.delay || 0, W = [], mag = [], ph = [];
    for (let k = 0; k <= 400; k++) { const w = Math.pow(10, -1 + 5 * k / 400); W.push(w);
      const sR = 0, sI = w, Pd = [m.kg - m.J * w * w, m.b * w];                // J (jw)^2 + b jw + kg
      const dN = [N, w], kdN = [g.kd * N * N / (N * N + w * w), g.kd * N * w * N / (N * N + w * w)];   // kd N jw/(jw + N)
      const Cr = g.kp + kdN[0] * 0 + (g.kd ? g.kd * N * w * w / (N * N + w * w) : 0), Ci = (g.kd ? g.kd * N * N * w / (N * N + w * w) : 0) - (g.ki ? g.ki / w : 0);
      void sR; void sI; void dN; void kdN;
      const den = Pd[0] * Pd[0] + Pd[1] * Pd[1], Lr = (Cr * Pd[0] + Ci * Pd[1]) / den, Li = (Ci * Pd[0] - Cr * Pd[1]) / den;
      const M = Math.hypot(Lr, Li); let P = Math.atan2(Li, Lr) - w * delay; mag.push(M); ph.push(P); }
    // unwrap phase
    for (let k = 1; k < ph.length; k++) { while (ph[k] - ph[k - 1] > Math.PI) ph[k] -= 2 * Math.PI; while (ph[k] - ph[k - 1] < -Math.PI) ph[k] += 2 * Math.PI; }
    let wc = null, pm = null, wpc = null, gm = null;
    for (let k = 1; k < W.length; k++) {
      if (wc == null && (mag[k - 1] - 1) * (mag[k] - 1) <= 0) { const f = (1 - mag[k - 1]) / (mag[k] - mag[k - 1]); wc = W[k - 1] + f * (W[k] - W[k - 1]); pm = 180 + (ph[k - 1] + f * (ph[k] - ph[k - 1])) / D2R; }
      const a = ph[k - 1] / D2R + 180, b = ph[k] / D2R + 180, wrap = (x) => ((x % 360) + 360) % 360;
      if (wpc == null && Math.floor((ph[k - 1] / D2R + 180) / 360) !== Math.floor((ph[k] / D2R + 180) / 360) && ph[k] < ph[k - 1]) { const f = 0.5; wpc = W[k - 1] + f * (W[k] - W[k - 1]); gm = -20 * Math.log10(0.5 * (mag[k - 1] + mag[k])); }
      void a; void b; void wrap;
    }
    while (pm != null && pm > 180) pm -= 360; while (pm != null && pm < -180) pm += 360;
    return { w: W, mag, ph, wc, pm, wpc, gm };
  }
  /* Ziegler-Nichols, closed loop: raise kp (P only) until the loop sits on the edge of stability. For J s^2 + b s + kg
     with a delay theta the critical gain is where the phase of P e^{-s theta} is -180 deg. Ku and Tu, then the table. */
  function zieglerNichols(m, delay, rule = "classic") {
    // phase of 1/(kg - J w^2 + j b w) minus w theta = -pi  -> solve for w by bisection
    const phase = (w) => -Math.atan2(m.b * w, m.kg - m.J * w * w) - w * delay;
    let lo = 1e-3, hi = 1e5; for (let it = 0; it < 200; it++) { const mid = Math.sqrt(lo * hi); if (phase(mid) > -Math.PI) lo = mid; else hi = mid; }
    const wu = Math.sqrt(lo * hi), Ku = Math.hypot(m.kg - m.J * wu * wu, m.b * wu), Tu = 2 * Math.PI / wu;
    const tab = { classic: [0.6, 0.5, 0.125], P: [0.5, Infinity, 0], PI: [0.45, 1 / 1.2, 0], PD: [0.8, Infinity, 0.125], pessen: [0.7, 0.4, 0.15], some: [0.33, 0.5, 0.33], none: [0.2, 0.5, 0.33] }[rule] || [0.6, 0.5, 0.125];
    const kp = tab[0] * Ku, Ti = tab[1] * Tu, Td = tab[2] * Tu;
    return { Ku, Tu, wu, kp, ki: isFinite(Ti) ? kp / Ti : 0, kd: kp * Td, rule };
  }
  /* Ziegler-Nichols by experiment: simulate the joint under P control, raising kp until the oscillation stops decaying */
  function znExperiment(robot, j, o = {}) {
    // The test is done as on a real arm: the other joints are locked (brakes / stiff loops) and joint j runs under P
    // control with the loop delay. Its inertia M_jj(q) (with the reflected motor inertia) and friction come from the
    // arm at the current pose; gravity is cancelled by the feed-forward, as in the PD + g law the gains are used with.
    const q0 = (o.q || robot.q0).slice(), step = o.step || 0.1, T = o.T || 2, dt = o.dt || 1e-3, sub = 4, h = dt / sub, delay = o.delay != null ? o.delay : 0.005;
    const L = robot.links[j], refl = L.motor ? L.motor.J * L.motor.G * L.motor.G : 0, nd = Math.max(0, Math.round(delay / h));
    const amp = (kp) => { const q = q0.slice(), qd = new Array(robot.n).fill(0), hist = new Float64Array(nd + 1).fill(q0[j]); let Mjj = robot.massMatrix(q)[j][j] + refl, t = 0; const ts = [], ys = [];
      for (let k = 0; t < T; k++) { const meas = hist[k % (nd + 1)]; hist[k % (nd + 1)] = q[j];
        if (k % 20 === 0) Mjj = robot.massMatrix(q)[j][j] + refl;
        const u = kp * (q0[j] + step - meas), fr = robot.friction(qd)[j], a = (u - fr) / Mjj; qd[j] += h * a; q[j] += h * qd[j]; t += h;
        if (!isFinite(q[j]) || Math.abs(q[j] - q0[j]) > 50) return { growth: 2, T: NaN, blew: true };
        if (k % sub === 0) { ts.push(t); ys.push(q[j] - q0[j] - step); } }
      const pk = []; for (let k = 1; k + 1 < ys.length; k++) if (ys[k] > ys[k - 1] && ys[k] >= ys[k + 1] && ys[k] > 0) pk.push([ts[k], ys[k]]);
      if (pk.length < 3) return { growth: 0, T: NaN }; return { growth: pk[pk.length - 1][1] / pk[1][1], T: (pk[pk.length - 1][0] - pk[1][0]) / (pk.length - 2) }; };
    const unstable = (r) => r.growth >= 1 && isFinite(r.T);
    // start near the model's estimate, then bracket the edge of stability and bisect it
    const zf = zieglerNichols(jointModel(robot, j, q0, true), delay); let kp = o.kp0 || (isFinite(zf.Ku) && zf.Ku > 1e-6 ? 0.5 * zf.Ku : 0.1), lo = null, hi = null;
    for (let it = 0; it < 60 && !hi; it++) { const r = amp(kp); if (unstable(r)) hi = [kp, r.T]; else { lo = kp; kp *= 1.6; } }
    if (!hi) return null;
    if (lo == null) { let k2 = hi[0]; for (let it = 0; it < 40; it++) { k2 /= 1.6; const r = amp(k2); if (unstable(r)) hi = [k2, r.T]; else { lo = k2; break; } } if (lo == null) return null; }
    for (let it = 0; it < 10; it++) { const mid = Math.sqrt(lo * hi[0]), r = amp(mid); if (unstable(r)) hi = [mid, r.T]; else lo = mid; }
    const Ku = hi[0], Tu = hi[1]; return { Ku, Tu, kp: 0.6 * Ku, ki: 1.2 * Ku / Tu, kd: 0.075 * Ku * Tu, model: zf };
  }
  /* relay feedback (Astrom-Hagglund 1984): a relay of height d makes the loop oscillate at its critical frequency;
     Ku = 4 d / (pi a) with a the oscillation amplitude */
  function relayTune(robot, j, o = {}) {
    const n = robot.n, q0 = (o.q || robot.q0).slice(), d = o.d || 0.2 * (robot.links[j].motor ? robot.links[j].motor.tmax : 1), qr = q0[j], dt = o.dt || 1e-3, T = o.T || 4;
    let q = q0.slice(), qd = new Array(n).fill(0), t = 0; const ys = [], ts = [], nD = Math.max(1, Math.round((o.delay != null ? o.delay : 0.005) / dt)), hist = [];
    const ctrlOther = (q, qd) => { const g = robot.gravity(q); return g.map((gi, i) => (i === j ? gi : gi + 50 * (q0[i] - q[i]) - 5 * qd[i])); };
    while (t < T) { hist.push(q[j]); const qmeas = hist.length > nD ? hist.shift() : hist[0], e = qr - qmeas, tau = ctrlOther(q, qd); tau[j] += e > 0 ? d : -d; for (let ss = 0; ss < 4; ss++) { const a = robot.accel(q, qd, tau); qd = qd.map((v, i) => v + dt / 4 * a[i]); q = q.map((x, i) => x + dt / 4 * qd[i]); } t += dt; ys.push(q[j] - qr); ts.push(t); }
    const half = Math.floor(ys.length / 2), tail = ys.slice(half), a = (Math.max(...tail) - Math.min(...tail)) / 2; let cr = [];
    for (let k = half + 1; k < ys.length; k++) if (ys[k - 1] < 0 && ys[k] >= 0) cr.push(ts[k]);
    const Tu = cr.length > 1 ? (cr[cr.length - 1] - cr[0]) / (cr.length - 1) : NaN, Ku = 4 * d / (Math.PI * a);
    return { Ku, Tu, a, d, delay: nD * dt, kp: 0.6 * Ku, ki: 1.2 * Ku / Tu, kd: 0.075 * Ku * Tu, trace: { t: ts, y: ys } };
  }
  /* first order plus dead time fit (two-point method, Smith 1972: 28.3 % and 63.2 % times) of an open-loop speed step, then SIMC
     (Skogestad 2003) and Cohen-Coon PI/PID rules. For an integrating joint the position loop is built around the speed loop. */
  function fopdt(t, y, u) { const yf = y[y.length - 1], K = yf / u; const at = (f) => { for (let k = 0; k < y.length; k++) if (y[k] >= f * yf) return t[k]; return NaN; };
    const t1 = at(0.283), t2 = at(0.632), tau = 1.5 * (t2 - t1), th = Math.max(0, t2 - tau); return { K, tau, theta: th }; }
  function simc(f, tc) { tc = tc != null ? tc : Math.max(f.theta, 0.1 * f.tau); const kp = f.tau / (f.K * (tc + f.theta)), Ti = Math.min(f.tau, 4 * (tc + f.theta)); return { kp, ki: kp / Ti, kd: 0, tc }; }
  function cohenCoon(f) { const r = f.theta / Math.max(f.tau, 1e-12), kp = (1 / f.K) * (1 / Math.max(r, 1e-6)) * (4 / 3 + r / 4), Ti = f.theta * (32 + 6 * r) / (13 + 8 * r), Td = f.theta * 4 / (11 + 2 * r); return { kp, ki: kp / Ti, kd: kp * Td }; }
  /* continuous LQR: A' P + P A - P B R^-1 B' P + Q = 0, by the matrix sign function of the Hamiltonian (Roberts / Denman-Beavers
     Newton iteration), K = R^-1 B' P */
  function lqr(A, B, Q, R) {
    const n = A.length, m = B[0].length, Ri = inv(R), BRB = mul(mul(B, Ri), tr(B));
    let H = zeros(2 * n, 2 * n);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { H[i][j] = A[i][j]; H[i][j + n] = -BRB[i][j]; H[i + n][j] = -Q[i][j]; H[i + n][j + n] = -A[j][i]; }
    let Z = H;
    for (let it = 0; it < 100; it++) { const Zi = inv(Z), c = Math.pow(Math.abs(det(Z)), -1 / (2 * n)); const Zn = scal(add(scal(Z, c), scal(Zi, 1 / c)), 0.5); let d = 0; for (let i = 0; i < 2 * n; i++) for (let j = 0; j < 2 * n; j++) d = Math.max(d, Math.abs(Zn[i][j] - Z[i][j])); Z = Zn; if (d < 1e-12) break; }
    // P from [W12; W22 + I] P = -[W11 + I; W21]
    const W11 = Z.slice(0, n).map((r) => r.slice(0, n)), W12 = Z.slice(0, n).map((r) => r.slice(n)), W21 = Z.slice(n).map((r) => r.slice(0, n)), W22 = Z.slice(n).map((r) => r.slice(n));
    const Mlhs = W12.concat(add(W22, eye(n))), Mrhs = add(W11, eye(n)).concat(W21).map((r) => r.map((x) => -x));
    const MtM = mul(tr(Mlhs), Mlhs), MtR = mul(tr(Mlhs), Mrhs), P0 = solve(MtM, MtR), P = scal(add(P0, tr(P0)), 0.5);
    const K = mul(mul(Ri, tr(B)), P);
    const Acl = add(A, mul(B, K), -1), eig = eigGeneral(Acl);
    return { K, P, poles: eig };
  }
  /* eigenvalues of a general real matrix (unshifted QR on the Hessenberg form is enough for the small matrices here):
     roots of the characteristic polynomial by Faddeev-LeVerrier + Durand-Kerner */
  function eigGeneral(A) { const n = A.length; let M = zeros(n, n); const c = [1]; let Ak = eye(n);
    for (let k = 1; k <= n; k++) { M = add(mul(A, M), scal(eye(n), c[k - 1])); const AM = mul(A, M); let trc = 0; for (let i = 0; i < n; i++) trc += AM[i][i]; c.push(-trc / k); void Ak; }
    return polyRoots(c); }
  /* LQR for a robot about q*: x = [q - q*; qd], linearised with gravity cancelled: qdd = M^-1 u  -> A = [0 I; 0 -M^-1 B_f], B = [0; M^-1] */
  function robotLQR(robot, q, Qd, Rd) {
    const n = robot.n, M = robot.massMatrix(q || robot.q0); robot.links.forEach((L, i) => { if (L.motor) M[i][i] += L.motor.J * L.motor.G ** 2; }); const Mi = inv(M), Bf = robot.links.map((L) => L.b || 0);
    const A = zeros(2 * n, 2 * n), B = zeros(2 * n, n);
    for (let i = 0; i < n; i++) { A[i][i + n] = 1; for (let j = 0; j < n; j++) { A[i + n][j + n] = -Mi[i][j] * Bf[j]; B[i + n][j] = Mi[i][j]; } }
    const Q = zeros(2 * n, 2 * n), R = zeros(n, n); for (let i = 0; i < 2 * n; i++) Q[i][i] = Qd[i]; for (let i = 0; i < n; i++) R[i][i] = Rd[i];
    return Object.assign(lqr(A, B, Q, R), { A, B, Q, R });
  }
  /* Bryson's rule: Q_ii = 1 / (largest acceptable x_i)^2, R_ii = 1 / (largest acceptable u_i)^2 */
  const bryson = (xmax, umax) => ({ Q: xmax.map((x) => 1 / (x * x)), R: umax.map((u) => 1 / (u * u)) });
  /* Nelder-Mead minimiser */
  function nelderMead(f, x0, o = {}) { const n = x0.length, s = o.step || x0.map((x) => Math.max(Math.abs(x) * 0.3, 0.1)); let P = [x0.slice()]; for (let i = 0; i < n; i++) { const p = x0.slice(); p[i] += s[i]; P.push(p); } let F = P.map(f);
    for (let it = 0; it < (o.maxIt || 150); it++) { const idx = F.map((v, i) => i).sort((a, b) => F[a] - F[b]); P = idx.map((i) => P[i]); F = idx.map((i) => F[i]); if (Math.abs(F[n] - F[0]) < (o.tol || 1e-6) * (Math.abs(F[0]) + 1e-12)) break;
      const c = P.slice(0, n).reduce((a, p) => a.map((x, i) => x + p[i] / n), new Array(n).fill(0)), xr = c.map((x, i) => x + (x - P[n][i])), fr = f(xr);
      if (fr < F[0]) { const xe = c.map((x, i) => x + 2 * (x - P[n][i])), fe = f(xe); if (fe < fr) { P[n] = xe; F[n] = fe; } else { P[n] = xr; F[n] = fr; } }
      else if (fr < F[n - 1]) { P[n] = xr; F[n] = fr; }
      else { const xc = c.map((x, i) => x + 0.5 * (P[n][i] - x)), fc = f(xc); if (fc < F[n]) { P[n] = xc; F[n] = fc; } else { for (let i = 1; i <= n; i++) { P[i] = P[i].map((x, k) => P[0][k] + 0.5 * (x - P[0][k])); F[i] = f(P[i]); } } } }
    return { x: P[0], f: F[0] }; }
  /* optimise PID gains of joint j for the smallest ITAE of a step, with a penalty on overshoot and torque saturation */
  /* one joint of the arm stepped under PID while the others are locked: inertia M_jj(q) + reflected motor inertia, the
     arm's friction, torque limit, filtered derivative, loop delay; gravity cancelled by the feed-forward (PD + g law).
     The step adapts to the gains so stiff loops stay stable. Returns the step measures of stepInfo. */
  function lockedStep(robot, j, g, o = {}) {
    const q0 = (o.q || robot.q0).slice(), step = o.step || 0.2, T = o.T || 1.5, delay = o.delay || 0, L = robot.links[j], refl = L.motor ? L.motor.J * L.motor.G * L.motor.G : 0;
    const umax = o.umax != null ? o.umax : Infinity, N = g.N || 100, q = q0.slice(), qd = new Array(robot.n).fill(0); let Mjj = robot.massMatrix(q)[j][j] + refl;
    const h = Math.min(1e-3, 0.1 * Math.min(Mjj / Math.max(g.kd, 1e-9), Math.sqrt(Mjj / Math.max(g.kp, 1e-9)), 1 / N)), nd = Math.max(0, Math.round(delay / h)), hist = new Float64Array(nd + 1).fill(q0[j]);
    if (T / h > 4e5) throw new Error("gains too stiff");
    let I = 0, D = 0, eLast = null, t = 0; const out = { t: [], q: [], u: [] }, every = Math.max(1, Math.round(1e-3 / h));
    for (let k = 0; t < T; k++) { const meas = hist[k % (nd + 1)]; hist[k % (nd + 1)] = q[j];
      if (k % 50 === 0) Mjj = robot.massMatrix(q)[j][j] + refl;
      const e = q0[j] + step - meas; D = eLast == null ? 0 : (D + N * (e - eLast)) / (1 + N * h); eLast = e; I += e * h;
      let u = g.kp * e + g.ki * I + g.kd * D; if (Math.abs(u) > umax) { u = Math.sign(u) * umax; I -= e * h; }   // clamp + anti-windup
      qd[j] += h * (u - robot.friction(qd)[j]) / Mjj; q[j] += h * qd[j]; t += h;
      if (!isFinite(q[j])) throw new Error("unstable");
      if (k % every === 0) { out.t.push(t); out.q.push(q.slice()); out.u.push([u]); } }
    return stepInfo(out, j, q0[j], q0[j] + step);
  }
  function optimisePID(robot, j, o = {}) { const q0 = (o.q || robot.q0).slice(), m = jointModel(robot, j, q0, true), g0 = polePlace(m, o.wn || 10, 0.8, true);
    // ITAE of a step on this joint (the others locked), with a penalty on overshoot and on hitting the torque limit.
    // A real loop has a delay (2 ms default) and a torque limit; a joint with no motor data gets the torque that a
    // well-damped loop at 4x the pole-placement bandwidth would ask for, so the gains cannot grow without bound.
    const step = o.step || 0.2, tlim = isFinite(m.tmax) ? m.tmax : 16 * g0.kp * step, delay = o.delay != null ? o.delay : 0.002;
    const cost = (x) => { const g = { kp: Math.exp(x[0]), ki: Math.exp(x[1]), kd: Math.exp(x[2]), N: 100 };
      try { const si = lockedStep(robot, j, g, { q: q0, step, T: o.T || 1.5, umax: tlim, delay }); return si.itae + 0.002 * si.overshoot * si.overshoot + (si.umax >= tlim * 0.999 ? 0.05 : 0); } catch (e) { return 1e9; } };
    const r = nelderMead(cost, [Math.log(Math.max(g0.kp, 1e-3)), Math.log(Math.max(g0.ki, 1e-3)), Math.log(Math.max(g0.kd, 1e-3))], { maxIt: o.maxIt || 60 });
    return { kp: Math.exp(r.x[0]), ki: Math.exp(r.x[1]), kd: Math.exp(r.x[2]), cost: r.f, tlim, delay }; }
  /* root locus of the PID loop as the overall gain k multiplies (kp, ki, kd) */
  function rootLocus(m, g, ks) { return (ks || Array.from({ length: 60 }, (_, i) => Math.pow(10, -2 + 4 * i / 59))).map((k) => ({ k, poles: closedPoles(m, { kp: g.kp * k, ki: g.ki * k, kd: g.kd * k }) })); }

  /* ================================================================ cart-pole and balancing robot (LQR showcases) */
  /* cart-pole: cart mass Mc, pole mass m at length l (uniform rod: I = m l^2 / 3 about the pivot, centre at l/2); x = [x, th, xd, thd], th = 0 upright */
  function cartPole(o = {}) { const Mc = o.M || 0.5, m = o.m || 0.2, l = o.l || 0.3, b = o.b || 0.1, g = G0, I = m * l * l / 12, lc = l / 2;
    const f = (x, F) => { const [, th, xd, thd] = x, s = Math.sin(th), c = Math.cos(th), D = (Mc + m) * (I + m * lc * lc) - (m * lc * c) ** 2;
      const xdd = ((I + m * lc * lc) * (F - b * xd + m * lc * thd * thd * s) - m * m * lc * lc * g * s * c) / D, thdd = ((Mc + m) * m * g * lc * s - m * lc * c * (F - b * xd + m * lc * thd * thd * s)) / D; return [xd, thd, xdd, thdd]; };
    const D0 = (Mc + m) * (I + m * lc * lc) - (m * lc) ** 2, A = [[0, 0, 1, 0], [0, 0, 0, 1], [0, -m * m * lc * lc * g / D0, -(I + m * lc * lc) * b / D0, 0], [0, (Mc + m) * m * g * lc / D0, m * lc * b / D0, 0]], B = [[0], [0], [(I + m * lc * lc) / D0], [-m * lc / D0]];
    return { f, A, B, p: { Mc, m, l, b } }; }
  function simulateLin(sys, K, x0, T, dt, umax, ref) { let x = x0.slice(), t = 0; const out = { t: [], x: [], u: [] };
    while (t <= T) { const r = ref ? ref(t) : [0, 0, 0, 0], u = Math.max(-umax, Math.min(umax, -K[0].reduce((s, k, j) => s + k * (x[j] - r[j]), 0))); out.t.push(t); out.x.push(x.slice()); out.u.push(u);
      const h = dt, k1 = sys.f(x, u), k2 = sys.f(x.map((v, i) => v + 0.5 * h * k1[i]), u), k3 = sys.f(x.map((v, i) => v + 0.5 * h * k2[i]), u), k4 = sys.f(x.map((v, i) => v + h * k3[i]), u);
      x = x.map((v, i) => v + h / 6 * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i])); t += dt; if (!x.every(isFinite) || Math.abs(x[1]) > 3) break; }
    return out; }

  FS.Robot = Object.assign(Robot, { lib: RL, Traj, makeController, simulate, stepInfo, jointModel, polePlace, closedPoles, polyRoots, freqResp, zieglerNichols, znExperiment, relayTune, fopdt, simc, cohenCoon, lqr, robotLQR, bryson, nelderMead, optimisePID, lockedStep, rootLocus, cartPole, simulateLin,
    la: { zeros, eye, mul, mv, tr, add, scal, solve, inv, det, eigSym, svd, eigGeneral, rotZ, rotX, T4, pos, rot, cross, dot, rpy, orientErr }, dhT, D2R });
})(FS);
if (typeof module !== "undefined") module.exports = FS;
