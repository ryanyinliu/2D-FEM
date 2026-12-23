/* Copyright (c) 2026 Ryan Liu. All rights reserved. Multiphysics Studio Student - proprietary; see LICENSE.md.
   Copying, redistributing or reselling this file or the app is prohibited without written permission. */
/* reaxff.js - ReaxFF reactive force field and molecular dynamics (Multiphysics Studio Student Chemistry Lab, molecular mode).

   ReaxFF (van Duin, Dasgupta, Lorant & Goddard 2001; Chenoweth, van Duin & Goddard 2008) describes bonds by a
   continuous bond order computed from distance alone, so bonds form and break during the simulation:

     BO'_ij = exp(p_bo1 (r/r_s)^p_bo2) + exp(p_bo3 (r/r_pi)^p_bo4) + exp(p_bo5 (r/r_pipi)^p_bo6)     (sigma, pi, pi-pi)
     BO_ij  = BO'_ij f1(D'_i, D'_j) f4(D'_i, BO'_ij) f5(D'_j, BO'_ij)                                (over-coordination corrections)

   E = E_bond + E_lp + E_over + E_under + E_val + E_pen + E_coa + E_tors + E_conj + E_H-bond + E_vdW + E_Coulomb + E_pol

   with atomic charges from charge equilibration (QEq: minimise sum chi q + eta/2 q^2 + shielded Coulomb, total
   charge zero) at every step.

   The functional form, constants and conventions follow the REAXFF package of LAMMPS (pair_style reaxff with
   fix qeq/reaxff, defaults: bond cut 5 A, H-bond cut 7.5 A, three-body cut 0.001, enobonds yes), so energies agree
   with LAMMPS term by term to round-off; the forces are the analytic gradient (chain rule through the corrected
   bond orders, as in LAMMPS).  docs/verification/reaxff.pdf shows the comparison.

   Units (as LAMMPS "real"): length A, time fs, energy kcal/mol, mass g/mol, charge e, temperature K.

   Parameters: any ReaxFF force-field file in the standard (LAMMPS / ADF / PuReMD) "ffield" format;
   FS.REAXFF_CHO (Chenoweth, van Duin & Goddard 2008, C/H/O combustion) is built in.

   API:
     const ff = FS.reaxffParse(text)                       // parameters
     const sys = new FS.ReaxSystem(ff, ["C","H",...], positions(Float64Array 3N), { box: [Lx,Ly,Lz] | null })
     sys.compute()     -> { E, terms: {bond, lp, over, val, pen, coa, tors, conj, hb, vdw, coul, pol}, F (kcal/mol/A) }
     const md = new FS.ReaxMD(sys, { dt: 0.25, T: 2500, thermostat: "berendsen" | "none", tau: 100 })
     md.step(n); md.species(); md.temperature(); md.history ...
*/
(function (FS) {
  "use strict";
  // constants exactly as in LAMMPS REAXFF (reaxff_defs.h, fix_qeq_reaxff.cpp)
  const PI_R = 3.14159265, C_ELE = 332.06371, KCAL_TO_EV_POL = 23.02, EV_TO_KCAL_QEQ = 14.4, MIN_SINE = 1e-10, HB_THRESHOLD = 1e-2;
  const DEG2RAD = (a) => (a * PI_R) / 180;
  const MVV2E = 1 / 4.184e-4;                    // g/mol A^2/fs^2 -> kcal/mol  (LAMMPS real: mvv2e = 48.88821291^2)
  const KB = 0.0019872067;                       // kcal/(mol K)
  const FTM2V = 1 / 48.88821291 / 48.88821291;   // kcal/mol/A / (g/mol) -> A/fs^2

  /* ------------------------------------------------------------------ force-field file */
  FS.reaxffParse = function (text) {
    const L = text.replace(/\r/g, "").split("\n");
    let ln = 0;
    const err = (m) => { throw new Error(`ffield line ${ln}: ${m}`); };
    const next = () => { while (ln < L.length && !L[ln].trim()) ln++; if (ln >= L.length) err("unexpected end of file"); return L[ln++]; };
    const nums = (s) => s.trim().split(/\s+/);
    const header = L[0] || ""; ln = 1;
    if (/^\s*[0-9]+\s+!.*general parameters/i.test(header)) { ln = 0; err("the first line must be a comment"); }
    const ng = parseInt(nums(next())[0], 10); if (!(ng > 0)) err("number of general parameters");
    const gp = []; for (let i = 0; i < ng; i++) gp.push(parseFloat(nums(next())[0]));
    while (gp.length < 39) gp.push(0);
    const nt = parseInt(nums(next())[0], 10); if (!(nt > 0)) err("number of atom types");
    next(); next(); next();
    const sbp = [];
    // lg-vdW files have a fifth line per element: detect it from the line after the first element's fourth line
    let lg = false;
    {
      const save = ln; next(); next(); next(); next();
      const t = nums(next()); lg = t.length === 2 && /^[-+]?[0-9.]/.test(t[0]) && isFinite(+t[0]);
      ln = save;
    }
    for (let i = 0; i < nt; i++) {
      let v = nums(next()); if (v.length < 9) err("element line needs 9 columns");
      const s = { name: v[0].toUpperCase().slice(0, 3) };
      [s.r_s, s.valency, s.mass, s.r_vdw, s.epsilon, s.gamma, s.r_pi, s.valency_e] = v.slice(1, 9).map(Number);
      s.nlp_opt = 0.5 * (s.valency_e - s.valency);
      v = nums(next()).map(Number); if (v.length < 8) err("element line 2 needs 8 columns");
      [s.alpha, s.gamma_w, s.valency_boc, s.p_ovun5] = v.slice(0, 4); s.chi = v[5]; s.eta = 2 * v[6]; s.p_hbond = Math.trunc(v[7]);
      v = nums(next()).map(Number); if (v.length < 8) err("element line 3 needs 8 columns");
      s.r_pi_pi = v[0]; s.p_lp2 = v[1]; s.b_o_131 = v[3]; s.b_o_132 = v[4]; s.b_o_133 = v[5]; s.bcut_acks2 = v[6];
      v = nums(next()).map(Number); if (v.length < 8) err("element line 4 needs 8 columns");
      s.p_ovun2 = v[0]; s.p_val3 = v[1]; s.valency_val = v[3]; s.p_val5 = v[4]; s.rcore2 = v[5]; s.ecore2 = v[6]; s.acore2 = v[7];
      if (lg) { v = nums(next()).map(Number); s.lgcij = v[0]; s.lgre = v[1]; } else s.lgcij = s.lgre = 0;
      sbp.push(s);
    }
    // van der Waals type (1 shielding, 2 inner wall, 3 both)
    let vdw = 0;
    for (const s of sbp) {
      if (s.rcore2 > 0.01 && s.acore2 > 0.01) { if (s.gamma_w > 0.5) { if (vdw === 0 || vdw === 3) vdw = 3; } else if (vdw === 0 || vdw === 2) vdw = 2; }
      else if (s.gamma_w > 0.5) { if (vdw === 0 || vdw === 1) vdw = 1; }
      else throw new Error(`ffield: inconsistent van der Waals parameters for ${s.name} (no shielding and no inner wall)`);
    }
    for (const s of sbp) if (s.mass < 21 && s.valency_val !== s.valency_boc) s.valency_val = s.valency_boc;
    const tbp = Array.from({ length: nt }, () => Array.from({ length: nt }, () => ({})));
    let n = parseInt(nums(next())[0], 10); next();
    for (let q = 0; q < n; q++) {
      let v = nums(next()); const j = +v[0] - 1, k = +v[1] - 1; if (j < 0 || k < 0) err("bond types");
      const a = v.slice(2).map(Number);
      v = nums(next()).map(Number);
      if (j < nt && k < nt) for (const T of [tbp[j][k], tbp[k][j]]) {
        [T.De_s, T.De_p, T.De_pp, T.p_be1, T.p_bo5, T.v13cor, T.p_bo6, T.p_ovun1] = a.slice(0, 8);
        T.p_be2 = v[0]; T.p_bo3 = v[1]; T.p_bo4 = v[2]; T.p_bo1 = v[4]; T.p_bo2 = v[5]; T.ovc = v.length > 6 ? v[6] : 0;
      }
    }
    for (let i = 0; i < nt; i++) for (let j = i; j < nt; j++) {
      const A = sbp[i], B = sbp[j];
      for (const T of [tbp[i][j], tbp[j][i]]) {
        for (const k of ["De_s", "De_p", "De_pp", "p_be1", "p_bo5", "v13cor", "p_bo6", "p_ovun1", "p_be2", "p_bo3", "p_bo4", "p_bo1", "p_bo2", "ovc"]) if (T[k] == null) T[k] = 0;
        T.r_s = 0.5 * (A.r_s + B.r_s); T.r_p = 0.5 * (A.r_pi + B.r_pi); T.r_pp = 0.5 * (A.r_pi_pi + B.r_pi_pi);
        T.p_boc3 = Math.sqrt(A.b_o_132 * B.b_o_132); T.p_boc4 = Math.sqrt(A.b_o_131 * B.b_o_131); T.p_boc5 = Math.sqrt(A.b_o_133 * B.b_o_133);
        T.D = Math.sqrt(A.epsilon * B.epsilon); T.alpha = Math.sqrt(A.alpha * B.alpha); T.r_vdW = 2 * Math.sqrt(A.r_vdw * B.r_vdw);
        T.gamma_w = Math.sqrt(A.gamma_w * B.gamma_w); T.gamma = Math.pow(A.gamma * B.gamma, -1.5);
        T.rcore = Math.sqrt(A.rcore2 * B.rcore2); T.ecore = Math.sqrt(A.ecore2 * B.ecore2); T.acore = Math.sqrt(A.acore2 * B.acore2);
        T.lgcij = Math.sqrt(A.lgcij * B.lgcij); T.lgre = 2 * gp[35] * Math.sqrt(A.lgre * B.lgre);
      }
    }
    n = parseInt(nums(next())[0], 10);
    for (let q = 0; q < n; q++) {
      const v = nums(next()); const j = +v[0] - 1, k = +v[1] - 1; if (j < 0 || k < 0) err("off-diagonal types");
      if (j < nt && k < nt) {
        const a = v.slice(2).map(Number);
        for (const T of [tbp[j][k], tbp[k][j]]) {
          if (a[0] > 0) T.D = a[0]; if (a[1] > 0) T.r_vdW = 2 * a[1]; if (a[2] > 0) T.alpha = a[2];
          if (a[3] > 0) T.r_s = a[3]; if (a[4] > 0) T.r_p = a[4]; if (a[5] > 0) T.r_pp = a[5];
          if (lg && a[6] >= 0) T.lgcij = a[6];
        }
      }
    }
    // three-body: as LAMMPS (counts and slots per ordered triple, up to 5 sets)
    const thbp = Array.from({ length: nt }, () => Array.from({ length: nt }, () => Array.from({ length: nt }, () => ({ cnt: 0, prm: Array.from({ length: 5 }, () => ({ theta_00: 0, p_val1: 0, p_val2: 0, p_coa1: 0, p_val7: 0, p_pen1: 0, p_val4: 0 })) }))));
    n = parseInt(nums(next())[0], 10);
    for (let q = 0; q < n; q++) {
      const v = nums(next()); const j = +v[0] - 1, k = +v[1] - 1, l = +v[2] - 1; if (j < 0 || k < 0 || l < 0) err("angle types");
      if (j < nt && k < nt && l < nt) {
        const c = thbp[j][k][l].cnt; thbp[j][k][l].cnt++; thbp[l][k][j].cnt++;
        if (c > 4) err("more than 5 parameter sets for one angle");
        const a = v.slice(3).map(Number);
        for (const P of [thbp[j][k][l].prm[c], thbp[l][k][j].prm[c]]) [P.theta_00, P.p_val1, P.p_val2, P.p_coa1, P.p_val7, P.p_pen1, P.p_val4] = a.slice(0, 7);
      }
    }
    const fbp = new Map(), flag = new Set(), key4 = (a, b, c, d) => ((a * nt + b) * nt + c) * nt + d;
    n = parseInt(nums(next())[0], 10);
    for (let q = 0; q < n; q++) {
      const v = nums(next()); const j = +v[0] - 1, k = +v[1] - 1, l = +v[2] - 1, m = +v[3] - 1;
      const P = { V1: +v[4], V2: +v[5], V3: +v[6], p_tor1: +v[7], p_cot1: +v[8] };
      if (j >= 0 && m >= 0) { if (j < nt && k < nt && l < nt && m < nt) { flag.add(key4(j, k, l, m)); flag.add(key4(m, l, k, j)); fbp.set(key4(j, k, l, m), P); fbp.set(key4(m, l, k, j), P); } }
      else if (k < nt && l < nt) for (let p = 0; p < nt; p++) for (let o = 0; o < nt; o++) {
        if (!flag.has(key4(p, k, l, o))) fbp.set(key4(p, k, l, o), P);
        if (!flag.has(key4(o, l, k, p))) fbp.set(key4(o, l, k, p), P);
      }
    }
    const hbp = new Map();
    while (ln < L.length && !L[ln].trim()) ln++;
    if (ln < L.length) {
      n = parseInt(nums(L[ln++])[0], 10) || 0;
      for (let q = 0; q < n; q++) {
        const v = nums(next()); const j = +v[0] - 1, k = +v[1] - 1, l = +v[2] - 1;
        if (j >= 0 && k >= 0 && l >= 0 && j < nt && k < nt && l < nt) hbp.set((j * nt + k) * nt + l, { r0_hb: +v[3], p_hb1: +v[4], p_hb2: +v[5], p_hb3: +v[6] });
      }
    }
    const ff = { header: header.trim(), gp, nt, sbp, tbp, thbp, fbp, hbp, vdw_type: vdw, lg, key4,
      bo_cut: 0.01 * gp[29], nonb_low: gp[11], nonb_cut: gp[12], bond_cut: 5.0, hbond_cut: 7.5, thb_cut: 0.001, thb_cutsq: 0.00001 };
    ff.Tap = taper(ff.nonb_low, ff.nonb_cut);
    ff.elements = sbp.map((s) => s.name[0] + s.name.slice(1).toLowerCase());
    ff.typeOf = (el) => { const i = sbp.findIndex((s) => s.name === String(el).toUpperCase()); if (i < 0) throw new Error(`element ${el} is not in this force field (${ff.elements.join(", ")})`); return i; };
    return ff;
  };
  function taper(swa, swb) {
    const d7 = Math.pow(swb - swa, 7), a2 = swa * swa, a3 = a2 * swa, b2 = swb * swb, b3 = b2 * swb, T = new Float64Array(8);
    T[7] = 20 / d7; T[6] = -70 * (swa + swb) / d7; T[5] = 84 * (a2 + 3 * swa * swb + b2) / d7;
    T[4] = -35 * (a3 + 9 * a2 * swb + 9 * swa * b2 + b3) / d7; T[3] = 140 * (a3 * swb + 3 * a2 * b2 + swa * b3) / d7;
    T[2] = -210 * (a3 * b2 + a2 * b3) / d7; T[1] = 140 * a3 * b3 / d7; T[0] = (-35 * a3 * b2 * b2 + 21 * a2 * b3 * b2 - 7 * swa * b3 * b3 + b3 * b3 * swb) / d7;
    return T;
  }

  /* ------------------------------------------------------------------ one configuration: energy and forces */
  class ReaxSystem {
    constructor(ff, elements, x, opt) {
      opt = opt || {};
      this.ff = ff; this.n = elements.length;
      this.el = elements.map((e) => ff.elements[ff.typeOf(e)]);
      this.type = Int32Array.from(elements.map((e) => ff.typeOf(e)));
      this.x = Float64Array.from(x);
      this.box = opt.box ? opt.box.slice() : null;     // orthorhombic periodic box [Lx, Ly, Lz] (A), or null (isolated)
      this.mass = Float64Array.from(this.type, (t) => ff.sbp[t].mass);
      this.q = new Float64Array(this.n); this.s = new Float64Array(this.n); this.t = new Float64Array(this.n);
      this.qeqTol = opt.qeqTol || 1e-8; this.qeqIt = 0;
      this.F = new Float64Array(3 * this.n);
      this.fixedQ = opt.charges ? Float64Array.from(opt.charges) : null;
    }
    wrap() { if (!this.box) return; const x = this.x; for (let i = 0; i < this.n; i++) for (let c = 0; c < 3; c++) { const L = this.box[c]; x[3 * i + c] -= Math.floor(x[3 * i + c] / L) * L; } }
    /* pairs within the non-bonded cut-off (each once; periodic images included) */
    pairs() {
      const n = this.n, x = this.x, rc = this.ff.nonb_cut, rc2 = rc * rc, B = this.box;
      const P = this.P || (this.P = { cap: 0 });
      let m = 0;
      const push = (i, j, dx, dy, dz, r2) => {
        if (m >= P.cap) { const cap = Math.max(1024, 2 * P.cap), g = (A, T) => { const z = new T(cap); if (A) z.set(A.subarray(0, m)); return z; };
          P.i = g(P.i, Int32Array); P.j = g(P.j, Int32Array); P.dx = g(P.dx, Float64Array); P.dy = g(P.dy, Float64Array); P.dz = g(P.dz, Float64Array); P.d = g(P.d, Float64Array); P.cap = cap; }
        P.i[m] = i; P.j[m] = j; P.dx[m] = dx; P.dy[m] = dy; P.dz[m] = dz; P.d[m] = Math.sqrt(r2); m++;
      };
      if (!B) {
        for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
          const dx = x[3 * j] - x[3 * i], dy = x[3 * j + 1] - x[3 * i + 1], dz = x[3 * j + 2] - x[3 * i + 2], r2 = dx * dx + dy * dy + dz * dz;
          if (r2 <= rc2) push(i, j, dx, dy, dz, r2);
        }
      } else {
        // orthorhombic box: positions wrapped into [0, L); every image within the cut-off (also boxes smaller than 2 rc)
        const simple = B[0] >= 2 * rc && B[1] >= 2 * rc && B[2] >= 2 * rc;
        for (let i = 0; i < n; i++) for (let j = i; j < n; j++) {
          let dx0 = x[3 * j] - x[3 * i], dy0 = x[3 * j + 1] - x[3 * i + 1], dz0 = x[3 * j + 2] - x[3 * i + 2];
          if (simple) {
            if (i === j) continue;
            dx0 -= Math.round(dx0 / B[0]) * B[0]; dy0 -= Math.round(dy0 / B[1]) * B[1]; dz0 -= Math.round(dz0 / B[2]) * B[2];
            const r2 = dx0 * dx0 + dy0 * dy0 + dz0 * dz0; if (r2 <= rc2) push(i, j, dx0, dy0, dz0, r2);
            continue;
          }
          const a0 = Math.ceil((-rc - dx0) / B[0]), a1 = Math.floor((rc - dx0) / B[0]), b0 = Math.ceil((-rc - dy0) / B[1]), b1 = Math.floor((rc - dy0) / B[1]);
          const c0 = Math.ceil((-rc - dz0) / B[2]), c1 = Math.floor((rc - dz0) / B[2]);
          for (let a = a0; a <= a1; a++) { const dx = dx0 + a * B[0];
            for (let b = b0; b <= b1; b++) { const dy = dy0 + b * B[1], dxy = dx * dx + dy * dy; if (dxy > rc2) continue;
              for (let c = c0; c <= c1; c++) {
                if (i === j && (c < 0 || (c === 0 && (b < 0 || (b === 0 && a <= 0))))) continue;   // an atom and its own images: each pair once
                const dz = dz0 + c * B[2], r2 = dxy + dz * dz;
                if (r2 <= rc2) push(i, j, dx, dy, dz, r2);
              } } }
        }
      }
      P.m = m; return P;
    }
    /* charge equilibration (as fix qeq/reaxff): H s = -chi, H t = -1, q = s - (sum s / sum t) t */
    qeq(P) {
      const n = this.n, ff = this.ff, T = ff.Tap, sb = ff.sbp, ty = this.type, swb = ff.nonb_cut;
      if (this.fixedQ) { this.q.set(this.fixedQ); return; }
      const m = P.m, Hv = this._Hv && this._Hv.length >= m ? this._Hv : (this._Hv = new Float64Array(Math.max(m, 16)));
      for (let p = 0; p < m; p++) {
        const r = P.d[p]; if (r > swb) { Hv[p] = 0; continue; }
        let tp = T[7] * r + T[6]; tp = tp * r + T[5]; tp = tp * r + T[4]; tp = tp * r + T[3]; tp = tp * r + T[2]; tp = tp * r + T[1]; tp = tp * r + T[0];
        Hv[p] = tp * EV_TO_KCAL_QEQ / Math.cbrt(r * r * r + ff.tbp[ty[P.i[p]]][ty[P.j[p]]].gamma);
      }
      const diag = Float64Array.from(ty, (t) => sb[t].eta);
      const mv = (v, out) => { for (let i = 0; i < n; i++) out[i] = diag[i] * v[i]; for (let p = 0; p < m; p++) { const i = P.i[p], j = P.j[p], h = Hv[p]; if (i === j) out[i] += 2 * h * v[i]; else { out[i] += h * v[j]; out[j] += h * v[i]; } } };
      const cg = (b, x) => {
        const r = new Float64Array(n), d = new Float64Array(n), q = new Float64Array(n), p = new Float64Array(n);
        mv(x, q); let bn = 0; for (let i = 0; i < n; i++) { r[i] = b[i] - q[i]; d[i] = r[i] / diag[i]; bn += b[i] * b[i]; } bn = Math.sqrt(bn) || 1;
        let sig = 0; for (let i = 0; i < n; i++) sig += r[i] * d[i];
        let it = 0, rn = Infinity;
        for (; it < 500; it++) {
          rn = 0; for (let i = 0; i < n; i++) rn += r[i] * r[i]; if (Math.sqrt(rn) / bn <= this.qeqTol) break;
          mv(d, q); let dq = 0; for (let i = 0; i < n; i++) dq += d[i] * q[i]; const al = sig / dq;
          let sn = 0; for (let i = 0; i < n; i++) { x[i] += al * d[i]; r[i] -= al * q[i]; p[i] = r[i] / diag[i]; sn += r[i] * p[i]; }
          const be = sn / sig; sig = sn; for (let i = 0; i < n; i++) d[i] = p[i] + be * d[i];
        }
        return it;
      };
      const bs = Float64Array.from(ty, (t) => -sb[t].chi), bt = new Float64Array(n).fill(-1);
      if (this._s1) for (let i = 0; i < n; i++) { const a = this.s[i], b = this.t[i]; this.s[i] = 2 * a - this._s1[i]; this.t[i] = 2 * b - this._t1[i]; this._s1[i] = a; this._t1[i] = b; }
      else { this._s1 = Float64Array.from(this.s); this._t1 = Float64Array.from(this.t); }
      this.qeqIt = cg(bs, this.s) + cg(bt, this.t);
      let ss = 0, st = 0; for (let i = 0; i < n; i++) { ss += this.s[i]; st += this.t[i]; }
      const u = ss / st; for (let i = 0; i < n; i++) this.q[i] = this.s[i] - u * this.t[i];
    }
    compute() {
      const ff = this.ff, gp = ff.gp, sbp = ff.sbp, tbp = ff.tbp, n = this.n, ty = this.type, x = this.x;
      const P = this.pairs();
      this.qeq(P);
      const f = this.F.fill(0);   // gradient dE/dx (sign flipped at the end)
      const E = { bond: 0, lp: 0, over: 0, val: 0, pen: 0, coa: 0, tors: 0, conj: 0, hb: 0, vdw: 0, coul: 0, pol: 0 };
      const bo_cut = ff.bo_cut, bond_cut = ff.bond_cut, thb_cut = ff.thb_cut, thb_cutsq = ff.thb_cutsq;

      /* ---- bonds: uncorrected bond orders */
      const B = this._B || (this._B = { cap: 0 });
      let nb = 0;
      const grow = () => {
        const cap = Math.max(512, 2 * B.cap), keys = ["i", "j"], fk = ["dx", "dy", "dz", "d", "BOp", "BOs", "BOpi", "BOpi2", "sB", "sPi", "sPi2", "BO", "C1dbo", "C2dbo", "C3dbo", "C1dbopi", "C2dbopi", "C3dbopi", "C4dbopi", "C1dbopi2", "C2dbopi2", "C3dbopi2", "C4dbopi2", "Cdbo", "Cdbopi", "Cdbopi2"];
        for (const k of keys) { const z = new Int32Array(cap); if (B[k]) z.set(B[k].subarray(0, nb)); B[k] = z; }
        for (const k of fk) { const z = new Float64Array(cap); if (B[k]) z.set(B[k].subarray(0, nb)); B[k] = z; }
        B.cap = cap;
      };
      const totP = new Float64Array(n);
      for (let p = 0; p < P.m; p++) {
        const r = P.d[p]; if (r > bond_cut || P.i[p] === P.j[p]) continue;
        const i = P.i[p], j = P.j[p], si = sbp[ty[i]], sj = sbp[ty[j]], tw = tbp[ty[i]][ty[j]];
        let C12 = 0, C34 = 0, C56 = 0, bs = 0, bp = 0, bpp = 0;
        if (si.r_s > 0 && sj.r_s > 0) { C12 = tw.p_bo1 * Math.pow(r / tw.r_s, tw.p_bo2); bs = (1 + bo_cut) * Math.exp(C12); }
        if (si.r_pi > 0 && sj.r_pi > 0) { C34 = tw.p_bo3 * Math.pow(r / tw.r_p, tw.p_bo4); bp = Math.exp(C34); }
        if (si.r_pi_pi > 0 && sj.r_pi_pi > 0) { C56 = tw.p_bo5 * Math.pow(r / tw.r_pp, tw.p_bo6); bpp = Math.exp(C56); }
        const bo = bs + bp + bpp;
        if (bo < bo_cut) continue;
        if (nb >= B.cap) grow();
        const rr2 = 1 / (r * r);
        B.i[nb] = i; B.j[nb] = j; B.dx[nb] = P.dx[p]; B.dy[nb] = P.dy[p]; B.dz[nb] = P.dz[p]; B.d[nb] = r;
        // d(BO')/d x_i = sB * (x_j - x_i), likewise pi parts
        B.sPi[nb] = -bp * tw.p_bo4 * C34 * rr2; B.sPi2[nb] = -bpp * tw.p_bo6 * C56 * rr2;
        B.sB[nb] = -(bs * tw.p_bo2 * C12 + bp * tw.p_bo4 * C34 + bpp * tw.p_bo6 * C56) * rr2;
        B.BOs[nb] = bs - bo_cut; B.BOp[nb] = bo - bo_cut; B.BOpi[nb] = bp; B.BOpi2[nb] = bpp;
        totP[i] += bo - bo_cut; totP[j] += bo - bo_cut;
        nb++;
      }
      B.n = nb;
      // adjacency (CSR): for every atom its bonds, in the order found
      const adjS = new Int32Array(n + 1); for (let b = 0; b < nb; b++) { adjS[B.i[b] + 1]++; adjS[B.j[b] + 1]++; }
      for (let i = 0; i < n; i++) adjS[i + 1] += adjS[i];
      const adjB = new Int32Array(2 * nb), adjN = new Int32Array(2 * nb), fill = adjS.slice(0, n);
      for (let b = 0; b < nb; b++) { const i = B.i[b], j = B.j[b]; adjB[fill[i]] = b; adjN[fill[i]++] = j; adjB[fill[j]] = b; adjN[fill[j]++] = i; }
      // vector of bond b seen from atom a (x_other - x_a)
      const bv = (b, a, out) => { const s = B.i[b] === a ? 1 : -1; out[0] = s * B.dx[b]; out[1] = s * B.dy[b]; out[2] = s * B.dz[b]; return out; };
      // dDeltap_self[i] = sum_k dBO'_ik/dx_i
      const dDp = new Float64Array(3 * n);
      for (let b = 0; b < nb; b++) { const i = B.i[b], j = B.j[b], s = B.sB[b];
        dDp[3 * i] += s * B.dx[b]; dDp[3 * i + 1] += s * B.dy[b]; dDp[3 * i + 2] += s * B.dz[b];
        dDp[3 * j] -= s * B.dx[b]; dDp[3 * j + 1] -= s * B.dy[b]; dDp[3 * j + 2] -= s * B.dz[b]; }

      /* ---- corrected bond orders */
      const p_boc1 = gp[0], p_boc2 = gp[1];
      const Dp = new Float64Array(n), Dpboc = new Float64Array(n);
      for (let i = 0; i < n; i++) { Dp[i] = totP[i] - sbp[ty[i]].valency; Dpboc[i] = totP[i] - sbp[ty[i]].valency_val; }
      const tot = new Float64Array(n);
      for (let b = 0; b < nb; b++) {
        const i = B.i[b], j = B.j[b], tw = tbp[ty[i]][ty[j]];
        let BO = B.BOp[b], BOpi = B.BOpi[b], BOpi2 = B.BOpi2[b], BOs;
        if (tw.ovc < 0.001 && tw.v13cor < 0.001) {
          B.C1dbo[b] = 1; B.C2dbo[b] = 0; B.C3dbo[b] = 0; B.C1dbopi[b] = 1; B.C2dbopi[b] = 0; B.C3dbopi[b] = 0; B.C4dbopi[b] = 0;
          B.C1dbopi2[b] = 1; B.C2dbopi2[b] = 0; B.C3dbopi2[b] = 0; B.C4dbopi2[b] = 0; BOs = B.BOs[b];
        } else {
          const vi = sbp[ty[i]].valency, vj = sbp[ty[j]].valency, Di = Dp[i], Dj = Dp[j];
          let f1 = 1, Cf1_ij = 0, Cf1_ji = 0, f4 = 1, f5 = 1, Cf45_ij = 0, Cf45_ji = 0;
          if (tw.ovc >= 0.001) {
            const e1i = Math.exp(-p_boc1 * Di), e2i = Math.exp(-p_boc2 * Di), e1j = Math.exp(-p_boc1 * Dj), e2j = Math.exp(-p_boc2 * Dj);
            const f2 = e1i + e1j, f3 = -1 / p_boc2 * Math.log(0.5 * (e2i + e2j));
            f1 = 0.5 * ((vi + f2) / (vi + f2 + f3) + (vj + f2) / (vj + f2 + f3));
            const tmp = f2 + f3, u1 = vi + tmp, u2 = vj + tmp;
            const Cf1A = 0.5 * f3 * (1 / (u1 * u1) + 1 / (u2 * u2)), Cf1B = -0.5 * ((u1 - f3) / (u1 * u1) + (u2 - f3) / (u2 * u2));
            Cf1_ij = 0.5 * (-p_boc1 * e1i / u1 - ((vi + f2) / (u1 * u1)) * (-p_boc1 * e1i + e2i / (e2i + e2j)) +
                            -p_boc1 * e1i / u2 - ((vj + f2) / (u2 * u2)) * (-p_boc1 * e1i + e2i / (e2i + e2j)));
            Cf1_ji = -Cf1A * p_boc1 * e1j + Cf1B * e2j / (e2i + e2j);
          }
          if (tw.v13cor >= 0.001) {
            const ef4 = Math.exp(-(tw.p_boc4 * BO * BO - Dpboc[i]) * tw.p_boc3 + tw.p_boc5);
            const ef5 = Math.exp(-(tw.p_boc4 * BO * BO - Dpboc[j]) * tw.p_boc3 + tw.p_boc5);
            f4 = 1 / (1 + ef4); f5 = 1 / (1 + ef5); Cf45_ij = -f4 * ef4; Cf45_ji = -f5 * ef5;
          }
          const f4f5 = f4 * f5, A0 = f1 * f4f5, A1 = -2 * tw.p_boc3 * tw.p_boc4 * BO * (Cf45_ij + Cf45_ji);
          const A2_ij = Cf1_ij / f1 + tw.p_boc3 * Cf45_ij, A2_ji = Cf1_ji / f1 + tw.p_boc3 * Cf45_ji;
          const A3_ij = A2_ij + Cf1_ij / f1, A3_ji = A2_ji + Cf1_ji / f1;
          BO = BO * A0; BOpi = BOpi * A0 * f1; BOpi2 = BOpi2 * A0 * f1; BOs = BO - (BOpi + BOpi2);
          B.C1dbo[b] = A0 + BO * A1; B.C2dbo[b] = BO * A2_ij; B.C3dbo[b] = BO * A2_ji;
          B.C1dbopi[b] = f1 * f1 * f4 * f5; B.C2dbopi[b] = BOpi * A1; B.C3dbopi[b] = BOpi * A3_ij; B.C4dbopi[b] = BOpi * A3_ji;
          B.C1dbopi2[b] = f1 * f1 * f4 * f5; B.C2dbopi2[b] = BOpi2 * A1; B.C3dbopi2[b] = BOpi2 * A3_ij; B.C4dbopi2[b] = BOpi2 * A3_ji;
        }
        if (BO < 1e-10) BO = 0; if (BOs < 1e-10) BOs = 0; if (BOpi < 1e-10) BOpi = 0; if (BOpi2 < 1e-10) BOpi2 = 0;
        B.BO[b] = BO; B.BOs[b] = BOs; B.BOpi[b] = BOpi; B.BOpi2[b] = BOpi2;
        B.Cdbo[b] = 0; B.Cdbopi[b] = 0; B.Cdbopi2[b] = 0;
        tot[i] += BO; tot[j] += BO;
      }
      // derivative coefficients of the pi bond orders refer to BO'pi; the BO'pi values are needed for forces
      const dlnPi = (b) => B.sPi[b], dlnPi2 = (b) => B.sPi2[b];

      /* ---- atom quantities */
      const p_lp1 = gp[15];
      const Delta = new Float64Array(n), Delta_e = new Float64Array(n), Delta_boc = new Float64Array(n), Delta_val = new Float64Array(n);
      const vlpex = new Float64Array(n), nlp = new Float64Array(n), Delta_lp = new Float64Array(n), dDelta_lp = new Float64Array(n), Delta_lp_temp = new Float64Array(n);
      const CdDelta = new Float64Array(n);
      for (let j = 0; j < n; j++) {
        const s = sbp[ty[j]];
        Delta[j] = tot[j] - s.valency; Delta_e[j] = tot[j] - s.valency_e; Delta_boc[j] = tot[j] - s.valency_boc; Delta_val[j] = tot[j] - s.valency_val;
        vlpex[j] = Delta_e[j] - 2 * Math.trunc(Delta_e[j] / 2);
        const explp1 = Math.exp(-p_lp1 * (2 + vlpex[j]) * (2 + vlpex[j]));
        nlp[j] = explp1 - Math.trunc(Delta_e[j] / 2);
        Delta_lp[j] = s.nlp_opt - nlp[j];
        dDelta_lp[j] = 2 * p_lp1 * explp1 * (2 + vlpex[j]);
        Delta_lp_temp[j] = s.mass > 21 ? s.nlp_opt - 0.5 * (s.valency_e - s.valency) : s.nlp_opt - nlp[j];
      }

      /* ---- bond energy (+ terminal triple-bond stabilisation) */
      {
        const gp3 = gp[3], gp4 = gp[4], gp7 = gp[7], gp10 = gp[10], gp37 = Math.trunc(gp[37]);
        for (let b = 0; b < nb; b++) {
          const i = B.i[b], j = B.j[b], tw = tbp[ty[i]][ty[j]];
          const pw = B.BOs[b] === 0 ? 0 : Math.pow(B.BOs[b], tw.p_be2);
          const ex = Math.exp(tw.p_be1 * (1 - pw)), CEbo = -tw.De_s * ex * (1 - tw.p_be1 * tw.p_be2 * pw);
          E.bond += -tw.De_s * B.BOs[b] * ex - tw.De_p * B.BOpi[b] - tw.De_pp * B.BOpi2[b];
          B.Cdbo[b] += CEbo; B.Cdbopi[b] -= CEbo + tw.De_p; B.Cdbopi2[b] -= CEbo + tw.De_pp;
          if (B.BO[b] >= 1) {
            const mi = sbp[ty[i]].mass, mj = sbp[ty[j]].mass;
            if (gp37 === 2 || (mi === 12.0 && mj === 15.999) || (mj === 12.0 && mi === 15.999)) {
              const BO = B.BO[b], exphu = Math.exp(-gp7 * (BO - 2.5) * (BO - 2.5)), ea = Math.exp(-gp3 * (tot[i] - BO)), eb = Math.exp(-gp3 * (tot[j] - BO));
              const eov = Math.exp(gp4 * (Delta[i] + Delta[j])), hul = 1 / (1 + 25 * eov);
              E.bond += gp10 * exphu * hul * (ea + eb);
              B.Cdbo[b] += gp10 * exphu * hul * (ea + eb) * (gp3 - 2 * gp7 * (BO - 2.5));
              CdDelta[i] += -gp10 * exphu * hul * (gp3 * ea + 25 * gp4 * eov * hul * (ea + eb));
              CdDelta[j] += -gp10 * exphu * hul * (gp3 * eb + 25 * gp4 * eov * hul * (ea + eb));
            }
          }
        }
      }

      /* ---- lone pairs, over- and under-coordination */
      {
        const p_lp3 = gp[5], p_ovun3 = gp[32], p_ovun4 = gp[31], p_ovun6 = gp[6], p_ovun7 = gp[8], p_ovun8 = gp[9];
        for (let i = 0; i < n; i++) {
          const s = sbp[ty[i]], p_lp2 = s.p_lp2;
          const expvd2 = Math.exp(-75 * Delta_lp[i]), inv = 1 / (1 + expvd2);
          E.lp += p_lp2 * Delta_lp[i] * inv;                       // (enobonds yes: also for atoms without bonds)
          CdDelta[i] += (p_lp2 * inv + 75 * p_lp2 * Delta_lp[i] * expvd2 * inv * inv) * dDelta_lp[i];
          if (p_lp3 > 0.001 && s.name === "C") for (let a = adjS[i]; a < adjS[i + 1]; a++) {
            const j = adjN[a]; if (sbp[ty[j]].name !== "C") continue;
            const b = adjB[a], Di = Delta[i], vov3 = B.BO[b] - Di - 0.04 * Math.pow(Di, 4);
            if (vov3 > 3) { E.lp += p_lp3 * (vov3 - 3) * (vov3 - 3); B.Cdbo[b] += 2 * p_lp3 * (vov3 - 3); CdDelta[i] += 2 * p_lp3 * (vov3 - 3) * (-1 - 0.16 * Math.pow(Di, 3)); }
          }
        }
        for (let i = 0; i < n; i++) {
          const s = sbp[ty[i]], dfvl = s.mass > 21 ? 0 : 1, p_ovun2 = s.p_ovun2;
          let so1 = 0, so2 = 0;
          for (let a = adjS[i]; a < adjS[i + 1]; a++) { const j = adjN[a], b = adjB[a], tw = tbp[ty[i]][ty[j]];
            so1 += tw.p_ovun1 * tw.De_s * B.BO[b]; so2 += (Delta[j] - dfvl * Delta_lp_temp[j]) * (B.BOpi[b] + B.BOpi2[b]); }
          const eo1 = p_ovun3 * Math.exp(p_ovun4 * so2), ieo1 = 1 / (1 + eo1);
          const Dlc = Delta[i] - dfvl * Delta_lp_temp[i] * ieo1;
          const eo2 = Math.exp(p_ovun2 * Dlc), ieo2 = 1 / (1 + eo2), DlpVi = 1 / (Dlc + s.valency + 1e-8);
          const CEover1 = Dlc * DlpVi * ieo2;
          E.over += so1 * CEover1;
          const CEover2 = so1 * DlpVi * ieo2 * (1 - Dlc * (DlpVi + p_ovun2 * eo2 * ieo2));
          const CEover3 = CEover2 * (1 - dfvl * dDelta_lp[i] * ieo1);
          const CEover4 = CEover2 * (dfvl * Delta_lp_temp[i]) * p_ovun4 * eo1 * ieo1 * ieo1;
          const eo2n = 1 / eo2, eo6 = Math.exp(p_ovun6 * Dlc), eo8 = p_ovun7 * Math.exp(p_ovun8 * so2), ieo2n = 1 / (1 + eo2n), ieo8 = 1 / (1 + eo8);
          const e_un = -s.p_ovun5 * (1 - eo6) * ieo2n * ieo8;
          E.over += e_un;
          const CEunder1 = ieo2n * (s.p_ovun5 * p_ovun6 * eo6 * ieo8 + p_ovun2 * e_un * eo2n);
          const CEunder2 = -e_un * p_ovun8 * eo8 * ieo8;
          const CEunder3 = CEunder1 * (1 - dfvl * dDelta_lp[i] * ieo1);
          const CEunder4 = CEunder1 * (dfvl * Delta_lp_temp[i]) * p_ovun4 * eo1 * ieo1 * ieo1 + CEunder2;
          CdDelta[i] += CEover3 + CEunder3;
          for (let a = adjS[i]; a < adjS[i + 1]; a++) { const j = adjN[a], b = adjB[a], tw = tbp[ty[i]][ty[j]];
            const pis = B.BOpi[b] + B.BOpi2[b], dj = Delta[j] - dfvl * Delta_lp_temp[j];
            B.Cdbo[b] += CEover1 * tw.p_ovun1 * tw.De_s;
            CdDelta[j] += (CEover4 + CEunder4) * (1 - dfvl * dDelta_lp[j]) * pis;
            B.Cdbopi[b] += (CEover4 + CEunder4) * dj; B.Cdbopi2[b] += (CEover4 + CEunder4) * dj; }
        }
      }

      /* ---- valence angles (+ penalty and coalition) */
      const v1 = [0, 0, 0], v2 = [0, 0, 0], v3 = [0, 0, 0], dci = [0, 0, 0], dcj = [0, 0, 0], dck = [0, 0, 0];
      const addG = (a, c, v) => { f[3 * a] += c * v[0]; f[3 * a + 1] += c * v[1]; f[3 * a + 2] += c * v[2]; };
      const dcos = (a, da, c, dc) => {     // a = x_i - x_j, c = x_k - x_j: d cos / d x_i, x_j, x_k
        const s_a = da * da, s_c = dc * dc, inv = 1 / (da * dc), inv3 = inv * inv * inv, dot = a[0] * c[0] + a[1] * c[1] + a[2] * c[2], Ci = dot * inv3;
        for (let t = 0; t < 3; t++) { dci[t] = c[t] * inv - Ci * s_c * a[t]; dcj[t] = -(c[t] + a[t]) * inv + Ci * (s_c * a[t] + s_a * c[t]); dck[t] = a[t] * inv - Ci * s_a * c[t]; }
        let cs = dot * inv; if (cs > 1) cs = 1; if (cs < -1) cs = -1; return cs;
      };
      {
        const p_val6 = gp[14], p_val8 = gp[33], p_val9 = gp[16], p_val10 = gp[17], p_pen2 = gp[19], p_pen3 = gp[20], p_pen4 = gp[21], p_coa2 = gp[2], p_coa3 = gp[38], p_coa4 = gp[30];
        for (let j = 0; j < n; j++) {
          const sj = sbp[ty[j]], p_val3 = sj.p_val3, p_val5 = sj.p_val5, a0 = adjS[j], a1 = adjS[j + 1];
          if (a1 - a0 < 2) continue;
          let SBOp = 0, prod = 1;
          for (let a = a0; a < a1; a++) { const b = adjB[a]; SBOp += B.BOpi[b] + B.BOpi2[b]; let t = B.BO[b] * B.BO[b]; t *= t; t *= t; prod *= Math.exp(-t); }
          let vlpadj, dSBO2;
          if (vlpex[j] >= 0) { vlpadj = 0; dSBO2 = prod - 1; } else { vlpadj = nlp[j]; dSBO2 = (prod - 1) * (1 - p_val8 * dDelta_lp[j]); }
          const SBO = SBOp + (1 - prod) * (-Delta_boc[j] - p_val8 * vlpadj), dSBO1 = -8 * prod * (Delta_boc[j] + p_val8 * vlpadj);
          let SBO2, CSBO2;
          if (SBO <= 0) { SBO2 = 0; CSBO2 = 0; } else if (SBO <= 1) { SBO2 = Math.pow(SBO, p_val9); CSBO2 = p_val9 * Math.pow(SBO, p_val9 - 1); }
          else if (SBO < 2) { SBO2 = 2 - Math.pow(2 - SBO, p_val9); CSBO2 = p_val9 * Math.pow(2 - SBO, p_val9 - 1); } else { SBO2 = 2; CSBO2 = 0; }
          const expval6 = Math.exp(p_val6 * Delta_boc[j]);
          for (let pa = a0; pa < a1; pa++) {
            const bij = adjB[pa], BOA_ij = B.BO[bij] - thb_cut; if (!(BOA_ij > 0)) continue;
            const i = adjN[pa]; bv(bij, j, v1); const dij = B.d[bij];
            for (let pc = pa + 1; pc < a1; pc++) {
              const bjk = adjB[pc], BOA_jk = B.BO[bjk] - thb_cut, k = adjN[pc];
              if (!(BOA_jk > 0 && B.BO[bij] > thb_cut && B.BO[bjk] > thb_cut && B.BO[bij] * B.BO[bjk] > thb_cutsq)) continue;
              const H = ff.thbp[ty[i]][ty[j]][ty[k]]; if (!H.cnt) continue;
              bv(bjk, j, v2); const djk = B.d[bjk];
              const cs = dcos(v1, dij, v2, djk), theta = Math.acos(cs); let st = Math.sin(theta); if (st < 1e-5) st = 1e-5;
              for (let c = 0; c < H.cnt; c++) {
                const T = H.prm[c]; if (!(Math.abs(T.p_val1) > 0.001)) continue;
                const p_val1 = T.p_val1, p_val2 = T.p_val2, p_val4 = T.p_val4, p_val7 = T.p_val7, th00 = T.theta_00;
                const e3ij = Math.exp(-p_val3 * Math.pow(BOA_ij, p_val4)), f7ij = 1 - e3ij, Cf7ij = p_val3 * p_val4 * Math.pow(BOA_ij, p_val4 - 1) * e3ij;
                const e3jk = Math.exp(-p_val3 * Math.pow(BOA_jk, p_val4)), f7jk = 1 - e3jk, Cf7jk = p_val3 * p_val4 * Math.pow(BOA_jk, p_val4 - 1) * e3jk;
                const expval7 = Math.exp(-p_val7 * Delta_boc[j]), trm8 = 1 + expval6 + expval7;
                const f8 = p_val5 - (p_val5 - 1) * (2 + expval6) / trm8;
                const Cf8j = ((1 - p_val5) / (trm8 * trm8)) * (p_val6 * expval6 * trm8 - (2 + expval6) * (p_val6 * expval6 - p_val7 * expval7));
                const th0 = DEG2RAD(180 - th00 * (1 - Math.exp(-p_val10 * (2 - SBO2))));
                const e2t = Math.exp(-p_val2 * (th0 - theta) * (th0 - theta)), e12 = p_val1 >= 0 ? p_val1 * (1 - e2t) : p_val1 * -e2t;
                const CEval1 = Cf7ij * f7jk * f8 * e12, CEval2 = Cf7jk * f7ij * f8 * e12, CEval3 = Cf8j * f7ij * f7jk * e12;
                const CEval4 = -2 * p_val1 * p_val2 * f7ij * f7jk * f8 * e2t * (th0 - theta);
                const Cth0 = p_val10 * DEG2RAD(th00) * Math.exp(-p_val10 * (2 - SBO2));
                const CEval5 = -CEval4 * Cth0 * CSBO2, CEval6 = CEval5 * dSBO1, CEval7 = CEval5 * dSBO2, CEval8 = -CEval4 / st;
                E.val += f7ij * f7jk * f8 * e12;
                const ep2ij = Math.exp(-p_pen2 * (BOA_ij - 2) * (BOA_ij - 2)), ep2jk = Math.exp(-p_pen2 * (BOA_jk - 2) * (BOA_jk - 2));
                const ep3 = Math.exp(-p_pen3 * Delta[j]), ep4 = Math.exp(p_pen4 * Delta[j]), t34 = 1 + ep3 + ep4, f9 = (2 + ep3) / t34;
                const Cf9j = (-p_pen3 * ep3 * t34 - (2 + ep3) * (-p_pen3 * ep3 + p_pen4 * ep4)) / (t34 * t34);
                const e_pen = T.p_pen1 * f9 * ep2ij * ep2jk; E.pen += e_pen;
                const CEpen1 = e_pen * Cf9j / f9, tp = -2 * p_pen2 * e_pen, CEpen2 = tp * (BOA_ij - 2), CEpen3 = tp * (BOA_jk - 2);
                const ec2 = Math.exp(p_coa2 * Delta_val[j]);
                const e_coa = T.p_coa1 / (1 + ec2) * Math.exp(-p_coa3 * (tot[i] - BOA_ij) * (tot[i] - BOA_ij)) * Math.exp(-p_coa3 * (tot[k] - BOA_jk) * (tot[k] - BOA_jk)) *
                  Math.exp(-p_coa4 * (BOA_ij - 1.5) * (BOA_ij - 1.5)) * Math.exp(-p_coa4 * (BOA_jk - 1.5) * (BOA_jk - 1.5));
                E.coa += e_coa;
                const CEcoa1 = -2 * p_coa4 * (BOA_ij - 1.5) * e_coa, CEcoa2 = -2 * p_coa4 * (BOA_jk - 1.5) * e_coa, CEcoa3 = -p_coa2 * ec2 * e_coa / (1 + ec2);
                const CEcoa4 = -2 * p_coa3 * (tot[i] - BOA_ij) * e_coa, CEcoa5 = -2 * p_coa3 * (tot[k] - BOA_jk) * e_coa;
                B.Cdbo[bij] += CEval1 + CEpen2 + (CEcoa1 - CEcoa4);
                B.Cdbo[bjk] += CEval2 + CEpen3 + (CEcoa2 - CEcoa5);
                CdDelta[j] += CEval3 + CEval7 + CEpen1 + CEcoa3; CdDelta[i] += CEcoa4; CdDelta[k] += CEcoa5;
                for (let a = a0; a < a1; a++) { const bt = adjB[a], bo = B.BO[bt], t3 = bo * bo * bo; B.Cdbo[bt] += CEval6 * t3 * t3 * bo; B.Cdbopi[bt] += CEval5; B.Cdbopi2[bt] += CEval5; }
                addG(i, CEval8, dci); addG(j, CEval8, dcj); addG(k, CEval8, dck);
              }
            }
          }
        }
      }

      /* ---- torsion and four-body conjugation (each central bond j-k once) */
      {
        const p_tor2 = gp[23], p_tor3 = gp[24], p_tor4 = gp[25], p_cot2 = gp[27];
        const vij = [0, 0, 0], vjk = [0, 0, 0], vkl = [0, 0, 0], vli = [0, 0, 0];
        const aI = [0, 0, 0], aJ = [0, 0, 0], aK = [0, 0, 0], bJ = [0, 0, 0], bK = [0, 0, 0], bL = [0, 0, 0];
        const oI = [0, 0, 0], oJ = [0, 0, 0], oK = [0, 0, 0], oL = [0, 0, 0];
        for (let bjkI = 0; bjkI < nb; bjkI++) {
          const j = B.i[bjkI], k = B.j[bjkI];
          if (!(B.BO[bjkI] > thb_cut)) continue;
          if (adjS[j + 1] - adjS[j] < 2 || adjS[k + 1] - adjS[k] < 2) continue;
          const BOA_jk = B.BO[bjkI] - thb_cut, r_jk = B.d[bjkI];
          bv(bjkI, j, vjk);
          const etjk = Math.exp(-p_tor2 * BOA_jk), ecjk = Math.exp(-p_cot2 * (BOA_jk - 1.5) * (BOA_jk - 1.5));
          const e3 = Math.exp(-p_tor3 * (Delta_boc[j] + Delta_boc[k])), e4 = Math.exp(p_tor4 * (Delta_boc[j] + Delta_boc[k])), e34 = 1 / (1 + e3 + e4);
          const f11 = (2 + e3) * e34;
          for (let pa = adjS[j]; pa < adjS[j + 1]; pa++) {
            const bij = adjB[pa]; if (bij === bjkI || !(B.BO[bij] > thb_cut)) continue;
            const i = adjN[pa], r_ij = B.d[bij], BOA_ij = B.BO[bij] - thb_cut;
            // angle i-j-k with vectors from j; LAMMPS's p_ijk (from bond j-k's list): di <-> x_k, dk <-> x_i
            bv(bij, j, v1);
            const cs1 = dcos(v1, r_ij, vjk, r_jk), th1 = Math.acos(cs1);
            aI[0] = dci[0]; aI[1] = dci[1]; aI[2] = dci[2]; aJ[0] = dcj[0]; aJ[1] = dcj[1]; aJ[2] = dcj[2]; aK[0] = dck[0]; aK[1] = dck[1]; aK[2] = dck[2];
            const sin_ijk = Math.sin(th1), cos_ijk = Math.cos(th1);
            const tan_ijk_i = sin_ijk >= 0 && sin_ijk <= MIN_SINE ? cos_ijk / MIN_SINE : sin_ijk <= 0 && sin_ijk >= -MIN_SINE ? cos_ijk / -MIN_SINE : cos_ijk / sin_ijk;
            const etij = Math.exp(-p_tor2 * BOA_ij), ecij = Math.exp(-p_cot2 * (BOA_ij - 1.5) * (BOA_ij - 1.5));
            // vector i - j as LAMMPS's dvec_ij (bond in j's list pointing to i)
            vij[0] = v1[0]; vij[1] = v1[1]; vij[2] = v1[2];
            for (let pl = adjS[k]; pl < adjS[k + 1]; pl++) {
              const bkl = adjB[pl]; if (bkl === bjkI) continue;
              const l = adjN[pl]; if (i === l) continue;
              const P4 = ff.fbp.get(ff.key4(ty[i], ty[j], ty[k], ty[l])); if (!P4) continue;
              if (!(B.BO[bkl] > thb_cut && B.BO[bij] * B.BO[bjkI] * B.BO[bkl] > thb_cut)) continue;
              const r_kl = B.d[bkl], BOA_kl = B.BO[bkl] - thb_cut;
              // angle j-k-l, vectors from k
              v3[0] = -vjk[0]; v3[1] = -vjk[1]; v3[2] = -vjk[2]; bv(bkl, k, v2);
              const cs2 = dcos(v3, r_jk, v2, r_kl), th2 = Math.acos(cs2);
              bJ[0] = dci[0]; bJ[1] = dci[1]; bJ[2] = dci[2]; bK[0] = dcj[0]; bK[1] = dcj[1]; bK[2] = dcj[2]; bL[0] = dck[0]; bL[1] = dck[1]; bL[2] = dck[2];
              const sin_jkl = Math.sin(th2), cos_jkl = Math.cos(th2);
              const tan_jkl_i = sin_jkl >= 0 && sin_jkl <= MIN_SINE ? cos_jkl / MIN_SINE : sin_jkl <= 0 && sin_jkl >= -MIN_SINE ? cos_jkl / -MIN_SINE : cos_jkl / sin_jkl;
              vkl[0] = v2[0]; vkl[1] = v2[1]; vkl[2] = v2[2];
              // x_i - x_l along the bonds (periodic-safe): (x_i - x_j) + (x_j - x_k) + (x_k - x_l)
              vli[0] = vij[0] - vjk[0] - vkl[0]; vli[1] = vij[1] - vjk[1] - vkl[1]; vli[2] = vij[2] - vjk[2] - vkl[2];
              const r_li = Math.hypot(vli[0], vli[1], vli[2]);
              const omega = calcOmega(vij, r_ij, vjk, r_jk, vkl, r_kl, vli, r_li, th1, th2, aI, aJ, aK, bJ, bK, bL, oI, oJ, oK, oL);
              const co = Math.cos(omega), c2 = Math.cos(2 * omega), c3 = Math.cos(3 * omega);
              const et1 = Math.exp(P4.p_tor1 * (2 - B.BOpi[bjkI] - f11) * (2 - B.BOpi[bjkI] - f11));
              const etkl = Math.exp(-p_tor2 * BOA_kl), eckl = Math.exp(-p_cot2 * (BOA_kl - 1.5) * (BOA_kl - 1.5));
              const fn10 = (1 - etij) * (1 - etjk) * (1 - etkl);
              const CV = 0.5 * (P4.V1 * (1 + co) + P4.V2 * et1 * (1 - c2) + P4.V3 * (1 + c3));
              E.tors += fn10 * sin_ijk * sin_jkl * CV;
              const dfn11 = (-p_tor3 * e3 + (p_tor3 * e3 - p_tor4 * e4) * (2 + e3) * e34) * e34;
              const CE1 = sin_ijk * sin_jkl * CV;
              const CE2 = -fn10 * 2 * P4.p_tor1 * P4.V2 * et1 * (2 - B.BOpi[bjkI] - f11) * (1 - co * co) * sin_ijk * sin_jkl;
              const CE3 = CE2 * dfn11;
              const CE4 = CE1 * p_tor2 * etij * (1 - etjk) * (1 - etkl), CE5 = CE1 * p_tor2 * (1 - etij) * etjk * (1 - etkl), CE6 = CE1 * p_tor2 * (1 - etij) * (1 - etjk) * etkl;
              const cmn = -fn10 * CV, CE7 = cmn * sin_jkl * tan_ijk_i, CE8 = cmn * sin_ijk * tan_jkl_i;
              const CE9 = fn10 * sin_ijk * sin_jkl * (0.5 * P4.V1 - 2 * P4.V2 * et1 * co + 1.5 * P4.V3 * (c2 + 2 * co * co));
              const fn12 = ecij * ecjk * eckl, inner = 1 + (co * co - 1) * sin_ijk * sin_jkl;
              E.conj += P4.p_cot1 * fn12 * inner;
              const Cc = -2 * fn12 * P4.p_cot1 * p_cot2 * inner;
              const CC1 = Cc * (BOA_ij - 1.5), CC2 = Cc * (BOA_jk - 1.5), CC3 = Cc * (BOA_kl - 1.5);
              const CC4 = -P4.p_cot1 * fn12 * (co * co - 1) * sin_jkl * tan_ijk_i, CC5 = -P4.p_cot1 * fn12 * (co * co - 1) * sin_ijk * tan_jkl_i, CC6 = 2 * P4.p_cot1 * fn12 * co * sin_ijk * sin_jkl;
              B.Cdbopi[bjkI] += CE2; CdDelta[j] += CE3; CdDelta[k] += CE3;
              B.Cdbo[bij] += CE4 + CC1; B.Cdbo[bjkI] += CE5 + CC2; B.Cdbo[bkl] += CE6 + CC3;
              addG(i, CE7 + CC4, aI); addG(j, CE7 + CC4, aJ); addG(k, CE7 + CC4, aK);
              addG(j, CE8 + CC5, bJ); addG(k, CE8 + CC5, bK); addG(l, CE8 + CC5, bL);
              addG(i, CE9 + CC6, oI); addG(j, CE9 + CC6, oJ); addG(k, CE9 + CC6, oK); addG(l, CE9 + CC6, oL);
            }
          }
        }
      }

      /* ---- hydrogen bonds X-H...Z */
      if (ff.hbp.size) {
        const nt = ff.nt, hb_cut = ff.hbond_cut;
        // acceptors near each H, from the pair list (CSR by H atom)
        const cnt = new Int32Array(n + 1), cand = [];
        for (let p = 0; p < P.m; p++) { if (P.d[p] > hb_cut) continue; const hi = sbp[ty[P.i[p]]].p_hbond, hj = sbp[ty[P.j[p]]].p_hbond;
          if ((hi === 1 && hj === 2) || (hj === 1 && hi === 2)) { cand.push(p); cnt[(hi === 1 ? P.i[p] : P.j[p]) + 1]++; } }
        for (let i = 0; i < n; i++) cnt[i + 1] += cnt[i];
        const hk = new Int32Array(cand.length), hx = new Float64Array(3 * cand.length), hd = new Float64Array(cand.length), pos = cnt.slice(0, n);
        for (const p of cand) { const hI = sbp[ty[P.i[p]]].p_hbond === 1, h = hI ? P.i[p] : P.j[p], a2 = hI ? P.j[p] : P.i[p], sg = hI ? 1 : -1, w = pos[h]++;
          hk[w] = a2; hx[3 * w] = sg * P.dx[p]; hx[3 * w + 1] = sg * P.dy[p]; hx[3 * w + 2] = sg * P.dz[p]; hd[w] = P.d[p]; }
        for (let j = 0; j < n; j++) {
          if (cnt[j + 1] === cnt[j]) continue;
          for (let a = adjS[j]; a < adjS[j + 1]; a++) {
            const i = adjN[a], b = adjB[a]; if (sbp[ty[i]].p_hbond !== 2 || !(B.BO[b] >= HB_THRESHOLD)) continue;
            bv(b, j, v1); const dij = B.d[b];
            for (let w = cnt[j]; w < cnt[j + 1]; w++) {
              const k = hk[w], dx = hx[3 * w], dy = hx[3 * w + 1], dz = hx[3 * w + 2], r_jk = hd[w];
              if (k === i) continue;
              const hp = ff.hbp.get((ty[i] * nt + ty[j]) * nt + ty[k]); if (!hp || hp.r0_hb <= 0) continue;
              v2[0] = dx; v2[1] = dy; v2[2] = dz;
              const cs = dcos(v1, dij, v2, r_jk), theta = Math.acos(cs);
              const s2 = Math.sin(theta / 2), sx4 = s2 * s2 * s2 * s2, cx1 = 1 - cs;
              const eh2 = Math.exp(-hp.p_hb2 * B.BO[b]), eh3 = Math.exp(-hp.p_hb3 * (hp.r0_hb / r_jk + r_jk / hp.r0_hb - 2));
              const e_hb = hp.p_hb1 * (1 - eh2) * eh3 * sx4; E.hb += e_hb;
              const CEhb1 = hp.p_hb1 * hp.p_hb2 * eh2 * eh3 * sx4, CEhb2 = -hp.p_hb1 / 2 * (1 - eh2) * eh3 * cx1, CEhb3 = -hp.p_hb3 * (-hp.r0_hb / (r_jk * r_jk) + 1 / hp.r0_hb) * e_hb;
              B.Cdbo[b] += CEhb1;
              addG(i, CEhb2, dci); addG(j, CEhb2, dcj); addG(k, CEhb2, dck);
              addG(j, -CEhb3 / r_jk, v2); addG(k, CEhb3 / r_jk, v2);
            }
          }
        }
      }

      /* ---- van der Waals and Coulomb (tapered), polarisation */
      {
        const T = ff.Tap, vt = ff.vdw_type, q = this.q, nt = ff.nt, rc = ff.nonb_cut, lg = ff.lg;
        // per type pair, flat: D, alpha/2, 1/r_vdW, (1/gamma_w)^p1, gamma (Coulomb shielding), ecore, acore, 1/rcore, lgcij, lgre^6
        if (!ff._nb) { const p1 = gp[28]; ff._nb = new Float64Array(nt * nt * 10);
          for (let a = 0; a < nt; a++) for (let c = 0; c < nt; c++) { const tw = tbp[a][c], o = (a * nt + c) * 10;
            ff._nb.set([tw.D, 0.5 * tw.alpha, 1 / tw.r_vdW, Math.pow(1 / tw.gamma_w, p1), tw.gamma, tw.ecore, tw.acore, 1 / tw.rcore, tw.lgcij, Math.pow(tw.lgre, 6)], o); } }
        const NB = ff._nb, p1 = gp[28], p1i = 1 / p1, shield = vt === 1 || vt === 3, core = vt === 2 || vt === 3;
        const T0 = T[0], T1 = T[1], T2 = T[2], T3 = T[3], T4 = T[4], T5 = T[5], T6 = T[6], T7 = T[7];
        const Pi = P.i, Pj = P.j, Pd = P.d, Px = P.dx, Py = P.dy, Pz = P.dz;
        let Evdw = 0, Ecoul = 0;
        for (let p = 0; p < P.m; p++) {
          const r = Pd[p]; if (r > rc) continue;
          const i = Pi[p], j = Pj[p], o = (ty[i] * nt + ty[j]) * 10;
          let tp = T7 * r + T6; tp = tp * r + T5; tp = tp * r + T4; tp = tp * r + T3; tp = tp * r + T2; tp = tp * r + T1; tp = tp * r + T0;
          let dT = 7 * T7 * r + 6 * T6; dT = dT * r + 5 * T5; dT = dT * r + 4 * T4; dT = dT * r + 3 * T3; dT = dT * r + 2 * T2; dT += T1 / r;
          const D = NB[o], ha = NB[o + 1], irv = NB[o + 2];
          let CEvd, ev;
          if (shield) {
            const pr = Math.pow(r, p1), sg = pr + NB[o + 3], fn13 = Math.pow(sg, p1i);
            const e2 = Math.exp(ha * (1 - fn13 * irv)), e1 = e2 * e2;
            ev = D * (e1 - 2 * e2);
            CEvd = dT * ev - tp * D * 2 * ha * irv * (e1 - e2) * (fn13 / sg) * (pr / (r * r));
          } else {
            const e2 = Math.exp(ha * (1 - r * irv)), e1 = e2 * e2;
            ev = D * (e1 - 2 * e2);
            CEvd = dT * ev - tp * D * 2 * ha * irv * (e1 - e2) / r;
          }
          Evdw += tp * ev;
          if (core) {
            const ec = NB[o + 5] * Math.exp(NB[o + 6] * (1 - r * NB[o + 7])); Evdw += tp * ec;
            CEvd += dT * ec - tp * NB[o + 6] * NB[o + 7] * ec / r;
            if (lg) { const r5 = Math.pow(r, 5), r6 = r5 * r, re6 = NB[o + 9], el = -(NB[o + 8] / (r6 + re6)); Evdw += tp * el; CEvd += dT * el + tp * (-6 * el * r5 / (r6 + re6)) / r; }
          }
          const g1 = r * r * r + NB[o + 4], g3 = Math.cbrt(g1), qq = C_ELE * q[i] * q[j];
          Ecoul += qq * tp / g3;
          const c = CEvd + qq * (dT - tp * r / g1) / g3, dx = Px[p], dy = Py[p], dz = Pz[p];
          f[3 * i] -= c * dx; f[3 * i + 1] -= c * dy; f[3 * i + 2] -= c * dz;
          f[3 * j] += c * dx; f[3 * j + 1] += c * dy; f[3 * j + 2] += c * dz;
        }
        E.vdw = Evdw; E.coul = Ecoul;
        for (let i = 0; i < n; i++) { const s = sbp[ty[i]]; E.pol += KCAL_TO_EV_POL * (s.chi * q[i] + (s.eta / 2) * q[i] * q[i]); }
      }

      /* ---- chain rule through the bond orders (LAMMPS Add_dBond_to_Forces) */
      for (let b = 0; b < nb; b++) {
        const i = B.i[b], j = B.j[b], dx = B.dx[b], dy = B.dy[b], dz = B.dz[b], sb = B.sB[b], sp = dlnPi(b), sp2 = dlnPi2(b);
        let c = B.Cdbo[b];
        const C1dbo = B.C1dbo[b] * c, C2dbo = B.C2dbo[b] * c, C3dbo = B.C3dbo[b] * c;
        c = B.Cdbopi[b]; const C1pi = B.C1dbopi[b] * c, C2pi = B.C2dbopi[b] * c, C3pi = B.C3dbopi[b] * c, C4pi = B.C4dbopi[b] * c;
        c = B.Cdbopi2[b]; const C1pi2 = B.C1dbopi2[b] * c, C2pi2 = B.C2dbopi2[b] * c, C3pi2 = B.C3dbopi2[b] * c, C4pi2 = B.C4dbopi2[b] * c;
        c = CdDelta[i] + CdDelta[j]; const C1D = B.C1dbo[b] * c, C2D = B.C2dbo[b] * c, C3D = B.C3dbo[b] * c;
        const A = (C1dbo + C1D + C2pi + C2pi2) * sb, Bi = C2dbo + C2D + C3pi + C3pi2, Bj = C3dbo + C3D + C4pi + C4pi2, pp = C1pi * sp + C1pi2 * sp2;
        f[3 * i] += A * dx + Bi * dDp[3 * i] + pp * dx; f[3 * i + 1] += A * dy + Bi * dDp[3 * i + 1] + pp * dy; f[3 * i + 2] += A * dz + Bi * dDp[3 * i + 2] + pp * dz;
        f[3 * j] += -A * dx + Bj * dDp[3 * j] - pp * dx; f[3 * j + 1] += -A * dy + Bj * dDp[3 * j + 1] - pp * dy; f[3 * j + 2] += -A * dz + Bj * dDp[3 * j + 2] - pp * dz;
        for (let a = adjS[i]; a < adjS[i + 1]; a++) { const bk = adjB[a], k = adjN[a]; bv(bk, i, v3); const s = -Bi * B.sB[bk]; f[3 * k] += s * v3[0]; f[3 * k + 1] += s * v3[1]; f[3 * k + 2] += s * v3[2]; }
        for (let a = adjS[j]; a < adjS[j + 1]; a++) { const bk = adjB[a], k = adjN[a]; bv(bk, j, v3); const s = -Bj * B.sB[bk]; f[3 * k] += s * v3[0]; f[3 * k + 1] += s * v3[1]; f[3 * k + 2] += s * v3[2]; }
      }
      for (let a = 0; a < 3 * n; a++) f[a] = -f[a];
      let Et = 0; for (const k in E) Et += E[k];
      this.E = Et; this.terms = E;
      this.bonds = { n: nb, i: B.i, j: B.j, BO: B.BO };
      this.tot = tot;
      return { E: Et, terms: E, F: f, q: this.q };
    }
  }
  /* torsion angle omega and d cos(omega)/dx (LAMMPS Calculate_Omega). aI..aK = d cos(theta_ijk)/d(x_i, x_j, x_k),
     bJ..bL = d cos(theta_jkl)/d(x_j, x_k, x_l); vij = x_i - x_j, vjk = x_k - x_j, vkl = x_l - x_k, vli = x_i - x_l */
  function calcOmega(vij, r_ij, vjk, r_jk, vkl, r_kl, vli, r_li, th1, th2, aI, aJ, aK, bJ, bK, bL, oI, oJ, oK, oL) {
    let sin_ijk = Math.sin(th1), cos_ijk = Math.cos(th1), sin_jkl = Math.sin(th2), cos_jkl = Math.cos(th2);
    if (sin_ijk >= 0 && sin_ijk <= MIN_SINE) sin_ijk = MIN_SINE; else if (sin_ijk <= 0 && sin_ijk >= -MIN_SINE) sin_ijk = -MIN_SINE;
    if (sin_jkl >= 0 && sin_jkl <= MIN_SINE) sin_jkl = MIN_SINE; else if (sin_jkl <= 0 && sin_jkl >= -MIN_SINE) sin_jkl = -MIN_SINE;
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const ucos = -dot(vij, vjk) * dot(vjk, vkl) + r_jk * r_jk * dot(vij, vkl);
    const cx = vjk[1] * vkl[2] - vjk[2] * vkl[1], cy = vjk[2] * vkl[0] - vjk[0] * vkl[2], cz = vjk[0] * vkl[1] - vjk[1] * vkl[0];
    const usin = -r_jk * (vij[0] * cx + vij[1] * cy + vij[2] * cz);
    const omega = Math.atan2(usin, ucos);
    const htra = r_ij + cos_ijk * (r_kl * cos_jkl - r_jk), htrb = r_jk - r_ij * cos_ijk - r_kl * cos_jkl, htrc = r_kl + cos_jkl * (r_ij * cos_ijk - r_jk);
    const hthd = r_ij * sin_ijk * (r_jk - r_kl * cos_jkl), hthe = r_kl * sin_jkl * (r_jk - r_ij * cos_ijk);
    const hnra = r_kl * sin_ijk * sin_jkl, hnrc = r_ij * sin_ijk * sin_jkl, hnhd = r_ij * r_kl * cos_ijk * sin_jkl, hnhe = r_ij * r_kl * sin_ijk * cos_jkl;
    const tel = r_ij * r_ij + r_jk * r_jk + r_kl * r_kl - r_li * r_li - 2 * (r_ij * r_jk * cos_ijk - r_ij * r_kl * cos_ijk * cos_jkl + r_jk * r_kl * cos_jkl);
    const poem = 2 * r_ij * r_kl * sin_ijk * sin_jkl;
    let arg = tel / poem; if (arg > 1) arg = 1; if (arg < -1) arg = -1;
    const A = (htra - arg * hnra) / r_ij, D = (hthd - arg * hnhd) / sin_ijk, Ee = (hthe - arg * hnhe) / sin_jkl, C = (htrc - arg * hnrc) / r_kl, Bb = htrb / r_jk, s = 2 / poem;
    // p_ijk->dcos_dk = aI, dcos_dj = aJ, dcos_di = aK ; p_jkl->dcos_di = bJ, dcos_dj = bK, dcos_dk = bL
    for (let t = 0; t < 3; t++) {
      oI[t] = s * (A * vij[t] - vli[t] - D * aI[t]);
      oJ[t] = s * (-A * vij[t] - Bb * vjk[t] - D * aJ[t] - Ee * bJ[t]);
      oK[t] = s * (-C * vkl[t] + Bb * vjk[t] - D * aK[t] - Ee * bK[t]);
      oL[t] = s * (C * vkl[t] + vli[t] - Ee * bL[t]);
    }
    return omega;
  }
  FS.ReaxSystem = ReaxSystem; FS._reaxCalcOmega = calcOmega;

  /* ------------------------------------------------------------------ molecules: atoms joined by bond order >= cut */
  const HILL = (counts) => {
    const els = Object.keys(counts), order = counts.C ? ["C", "H", ...els.filter((e) => e !== "C" && e !== "H").sort()] : els.sort();
    return order.filter((e) => counts[e]).map((e) => e + (counts[e] > 1 ? counts[e] : "")).join("");
  };
  FS.reaxffHill = HILL;
  FS.reaxffMolecules = function (sys, cut) {
    cut = cut == null ? 0.3 : cut;
    const n = sys.n, par = Int32Array.from({ length: n }, (_, i) => i), find = (a) => { while (par[a] !== a) a = par[a] = par[par[a]]; return a; };
    const bd = sys.bonds; if (bd) for (let b = 0; b < bd.n; b++) if (bd.BO[b] >= cut) { const a = find(bd.i[b]), c = find(bd.j[b]); if (a !== c) par[a] = c; }
    const groups = new Map(); for (let i = 0; i < n; i++) { const r = find(i); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(i); }
    const mols = [], counts = {};
    for (const atoms of groups.values()) { const c = {}; for (const a of atoms) c[sys.el[a]] = (c[sys.el[a]] || 0) + 1; const f = HILL(c); mols.push({ formula: f, atoms }); counts[f] = (counts[f] || 0) + 1; }
    return { mols, counts };
  };

  /* ------------------------------------------------------------------ molecular dynamics (velocity Verlet) */
  class ReaxMD {
    constructor(sys, opt) {
      opt = opt || {};
      this.sys = sys; this.dt = opt.dt || 0.25; this.T0 = opt.T == null ? 300 : opt.T;
      this.thermostat = opt.thermostat || "berendsen"; this.tau = opt.tau || 100;
      this.t = 0; this.nstep = 0; this.history = []; this.every = opt.every || 10;
      this.v = new Float64Array(3 * sys.n);
      if (opt.v) this.v.set(opt.v); else this.randomVelocities(this.T0, opt.seed || 1);
      this.res = sys.compute();
      this.record();
    }
    rng(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
    randomVelocities(T, seed) {
      const n = this.sys.n, m = this.sys.mass, v = this.v, r = this.rng(seed);
      const g = () => { let u = 0; while (u === 0) u = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r()); };
      for (let i = 0; i < n; i++) { const s = Math.sqrt(KB * T / m[i] * FTM2V); for (let c = 0; c < 3; c++) v[3 * i + c] = s * g(); }
      // no net momentum
      let px = 0, py = 0, pz = 0, M = 0; for (let i = 0; i < n; i++) { px += m[i] * v[3 * i]; py += m[i] * v[3 * i + 1]; pz += m[i] * v[3 * i + 2]; M += m[i]; }
      for (let i = 0; i < n; i++) { v[3 * i] -= px / M; v[3 * i + 1] -= py / M; v[3 * i + 2] -= pz / M; }
      const Tn = this.temperature(); if (Tn > 0) { const f = Math.sqrt(T / Tn); for (let a = 0; a < 3 * n; a++) v[a] *= f; }
    }
    kinetic() { const n = this.sys.n, m = this.sys.mass, v = this.v; let k = 0; for (let i = 0; i < n; i++) k += m[i] * (v[3 * i] ** 2 + v[3 * i + 1] ** 2 + v[3 * i + 2] ** 2); return 0.5 * k * MVV2E; }
    dof() { return Math.max(1, 3 * this.sys.n - 3); }
    temperature() { return 2 * this.kinetic() / (this.dof() * KB); }
    step(nsteps) {
      const sys = this.sys, n = sys.n, x = sys.x, v = this.v, m = sys.mass, dt = this.dt;
      for (let s = 0; s < (nsteps || 1); s++) {
        let F = this.res.F;
        for (let i = 0; i < n; i++) { const a = dt * 0.5 * FTM2V / m[i]; for (let c = 0; c < 3; c++) { v[3 * i + c] += a * F[3 * i + c]; x[3 * i + c] += dt * v[3 * i + c]; } }
        sys.wrap();
        this.res = sys.compute(); F = this.res.F;
        for (let i = 0; i < n; i++) { const a = dt * 0.5 * FTM2V / m[i]; for (let c = 0; c < 3; c++) v[3 * i + c] += a * F[3 * i + c]; }
        if (this.thermostat === "berendsen" && this.T0 > 0) {
          const T = this.temperature(); if (T > 0) { const lam = Math.sqrt(1 + dt / this.tau * (this.T0 / T - 1)); for (let a = 0; a < 3 * n; a++) v[a] *= lam; }
        }
        this.t += dt; this.nstep++;
        if (this.nstep % this.every === 0) this.record();
      }
      return this.res;
    }
    record() {
      const K = this.kinetic(), U = this.res.E, sp = FS.reaxffMolecules(this.sys);
      this.history.push({ t: this.t, T: this.temperature(), K, U, Etot: K + U, counts: sp.counts, terms: Object.assign({}, this.res.terms) });
      this.lastSpecies = sp;
    }
  }
  FS.ReaxMD = ReaxMD;

  /* ------------------------------------------------------------------ molecules to fill a box with (equilibrium geometries, A) */
  const t = (els, xyz) => ({ el: els, x: xyz });
  FS.REAX_MOLECULES = {
    H2: t(["H", "H"], [[0, 0, 0], [0.741, 0, 0]]),
    O2: t(["O", "O"], [[0, 0, 0], [1.208, 0, 0]]),
    N2: t(["N", "N"], [[0, 0, 0], [1.098, 0, 0]]),
    H2O: t(["O", "H", "H"], [[0, 0, 0], [0.9572, 0, 0], [-0.2400, 0.9266, 0]]),
    H2O2: t(["O", "O", "H", "H"], [[0, 0, 0], [1.475, 0, 0], [-0.30, 0.92, 0.10], [1.78, 0.10, 0.92]]),
    CO: t(["C", "O"], [[0, 0, 0], [1.128, 0, 0]]),
    CO2: t(["C", "O", "O"], [[0, 0, 0], [1.162, 0, 0], [-1.162, 0, 0]]),
    CH4: t(["C", "H", "H", "H", "H"], [[0, 0, 0], [0.629, 0.629, 0.629], [-0.629, -0.629, 0.629], [-0.629, 0.629, -0.629], [0.629, -0.629, -0.629]]),
    C2H6: t(["C", "C", "H", "H", "H", "H", "H", "H"], [[0, 0, 0], [1.535, 0, 0], [-0.39, 1.02, 0], [-0.39, -0.51, 0.885], [-0.39, -0.51, -0.885], [1.925, -1.02, 0], [1.925, 0.51, 0.885], [1.925, 0.51, -0.885]]),
    C2H4: t(["C", "C", "H", "H", "H", "H"], [[0, 0, 0], [1.339, 0, 0], [-0.56, 0.93, 0], [-0.56, -0.93, 0], [1.90, 0.93, 0], [1.90, -0.93, 0]]),
    C2H2: t(["C", "C", "H", "H"], [[0, 0, 0], [1.203, 0, 0], [-1.063, 0, 0], [2.266, 0, 0]]),
    CH3OH: t(["C", "O", "H", "H", "H", "H"], [[0, 0, 0], [1.427, 0, 0], [-0.36, 1.03, 0], [-0.36, -0.51, 0.89], [-0.36, -0.51, -0.89], [1.75, 0.90, 0.05]]),
    HCOOH: t(["C", "O", "O", "H", "H"], [[0, 0, 0], [1.20, 0.10, 0], [-0.70, -1.15, 0], [-0.55, 0.95, 0], [-0.10, -1.85, 0.02]]),
    C6H6: t(["C", "C", "C", "C", "C", "C", "H", "H", "H", "H", "H", "H"], [0, 1, 2, 3, 4, 5].map((k) => [1.39 * Math.cos(k * Math.PI / 3), 1.39 * Math.sin(k * Math.PI / 3), 0])
      .concat([0, 1, 2, 3, 4, 5].map((k) => [2.48 * Math.cos(k * Math.PI / 3), 2.48 * Math.sin(k * Math.PI / 3), 0]))),
    NH3: t(["N", "H", "H", "H"], [[0, 0, 0], [1.012, 0, 0], [-0.34, 0.953, 0], [-0.34, -0.477, 0.826]]),
    NO2: t(["N", "O", "O"], [[0, 0, 0], [1.194, 0, 0], [-0.52, 1.075, 0]]),
    NO: t(["N", "O"], [[0, 0, 0], [1.151, 0, 0]]),
    HNO3: t(["N", "O", "O", "O", "H"], [[0, 0, 0], [1.20, 0.10, 0], [-0.62, 1.05, 0], [-0.60, -1.15, 0.05], [-1.55, -1.05, 0.08]]),
    CH3NO2: t(["C", "N", "O", "O", "H", "H", "H"], [[0, 0, 0], [1.49, 0, 0], [2.08, 1.07, 0], [2.08, -1.07, 0], [-0.36, 1.02, 0], [-0.36, -0.51, 0.89], [-0.36, -0.51, -0.89]]),
  };
  FS.REAX_MOL_NAMES = { H2: "hydrogen", O2: "oxygen", N2: "nitrogen", H2O: "water", H2O2: "hydrogen peroxide", CO: "carbon monoxide", CO2: "carbon dioxide", CH4: "methane",
    C2H6: "ethane", C2H4: "ethylene", C2H2: "acetylene", CH3OH: "methanol", HCOOH: "formic acid", C6H6: "benzene", NH3: "ammonia", NO2: "nitrogen dioxide", NO: "nitric oxide",
    HNO3: "nitric acid", CH3NO2: "nitromethane" };
  /* fill a periodic box with molecules: random positions and orientations, no two atoms of different molecules closer
     than `gap` A (periodic distance). mix = [[name, count], ...]; density in g/cm3 gives the box side if box is not set */
  FS.reaxffBuild = function (ff, mix, opt) {
    opt = opt || {};
    const r = (() => { let z = (opt.seed || 1) >>> 0 || 1; return () => { z ^= z << 13; z >>>= 0; z ^= z >>> 17; z ^= z << 5; z >>>= 0; return z / 4294967296; }; })();
    let mass = 0; const list = [];
    for (const [name, n] of mix) { const M = FS.REAX_MOLECULES[name]; if (!M) throw new Error(`unknown molecule ${name}`);
      for (const e of M.el) ff.typeOf(e);
      for (let k = 0; k < n; k++) list.push(M); mass += n * M.el.reduce((a, e) => a + ff.sbp[ff.typeOf(e)].mass, 0); }
    let L = opt.box;
    if (!L) { const rho = opt.density || 0.1; L = Math.cbrt(mass / 6.02214076e23 / rho * 1e24); }
    L = Math.max(L, opt.minBox || 8);
    for (let k = list.length - 1; k > 0; k--) { const j = Math.floor(r() * (k + 1)); [list[k], list[j]] = [list[j], list[k]]; }
    const gap = opt.gap || 2.0, el = [], x = [];
    const pd = (a, b) => { let d2 = 0; for (let c = 0; c < 3; c++) { let d = a[c] - b[c]; d -= Math.round(d / L) * L; d2 += d * d; } return d2; };
    for (const M of list) {
      let placed = false;
      for (let tries = 0; tries < 4000 && !placed; tries++) {
        let q = [r() - 0.5, r() - 0.5, r() - 0.5, r() - 0.5]; const qn = Math.hypot(...q); q = q.map((v) => v / qn); const [a, b, c, d] = q;
        const R = [[a * a + b * b - c * c - d * d, 2 * (b * c - a * d), 2 * (b * d + a * c)], [2 * (b * c + a * d), a * a - b * b + c * c - d * d, 2 * (c * d - a * b)], [2 * (b * d - a * c), 2 * (c * d + a * b), a * a - b * b - c * c + d * d]];
        const cen = M.x.reduce((s2, p) => [s2[0] + p[0] / M.x.length, s2[1] + p[1] / M.x.length, s2[2] + p[2] / M.x.length], [0, 0, 0]);
        const o = [r() * L, r() * L, r() * L];
        const y = M.x.map((p) => { const v = [p[0] - cen[0], p[1] - cen[1], p[2] - cen[2]]; return [0, 1, 2].map((i) => o[i] + R[i][0] * v[0] + R[i][1] * v[1] + R[i][2] * v[2]); });
        const g2 = (tries < 3000 ? gap : gap * 0.8) ** 2;
        if (y.every((p) => x.every((q2) => pd(p, q2) >= g2))) { for (let k = 0; k < y.length; k++) { el.push(M.el[k]); x.push(y[k].map((v) => v - Math.floor(v / L) * L)); } placed = true; }
      }
      if (!placed) throw new Error("the molecules do not fit in the box: lower the density or the number of molecules");
    }
    return { el, x: x.flat(), box: [L, L, L], mass, density: mass / 6.02214076e23 / (L * L * L * 1e-24) };
  };

  /* ready-made runs (C/H/O unless ff says otherwise). Hot and dense so that chemistry happens within picoseconds */
  FS.REAX_PRESETS = [
    { id: "h2o2", name: "Hydrogen burns in oxygen", ff: "cho", mix: [["H2", 32], ["O2", 16]], density: 0.25, T: 4000, dt: 0.2, ps: 10,
      about: "2 H₂ + O₂ → 2 H₂O. HO₂ and H₂O₂ form first, then OH and H radicals, and water appears after a few picoseconds; watch H₂O rise as H₂ and O₂ fall." },
    { id: "ch4", name: "Methane combustion", ff: "cho", mix: [["CH4", 10], ["O2", 20]], density: 0.3, T: 5000, dt: 0.2, ps: 15,
      about: "CH₄ + 2 O₂ → CO₂ + 2 H₂O. Hydrogen is stripped first (CH₃, HO₂, OH), formaldehyde CH₂O and CO follow, and CO₂ comes last: the sequence of a hydrocarbon flame." },
    { id: "peroxide", name: "Hydrogen peroxide decomposes", ff: "cho", mix: [["H2O2", 30]], density: 0.25, T: 2500, dt: 0.2, ps: 10,
      about: "2 H₂O₂ → 2 H₂O + O₂, by way of OH and HO₂ radicals: the weak O–O bond breaks first." },
    { id: "water", name: "Liquid water", ff: "cho", mix: [["H2O", 36]], density: 0.99, T: 300, dt: 0.25, ps: 5,
      about: "36 water molecules at 1 g/cm³ and room temperature: hydrogen bonds form and break all the time, but no reactions. The thermostat holds 300 K." },
    { id: "formic", name: "Formic acid splits two ways", ff: "cho", mix: [["HCOOH", 24]], density: 0.3, T: 4500, dt: 0.2, ps: 10,
      about: "HCOOH → CO₂ + H₂ (decarboxylation) and HCOOH → CO + H₂O (dehydration) both happen: count CO₂ against CO to see which wins." },
    { id: "pyro", name: "Ethane pyrolysis (no oxygen)", ff: "cho", mix: [["C2H6", 20]], density: 0.2, T: 4500, dt: 0.2, ps: 15,
      about: "Hot ethane without air: C–H bonds break (C₂H₅ and H), H₂ forms, then ethylene and larger carbon chains: the start of soot." },
    { id: "nitro", name: "Nitromethane decomposes", ff: "rdx", mix: [["CH3NO2", 16]], density: 0.4, T: 3000, dt: 0.25, ps: 15,
      about: "CH₃NO₂, a liquid explosive, with the C/H/O/N force field: the C–N bond breaks first, giving CH₃ and NO₂ radicals." },
  ];

  /* runs MD for a time budget per call (for the live view: in a worker or the page) */
  class ReaxRunner {
    constructor(spec) {
      const ff = spec.ffObj || FS.reaxffParse(spec.ffText);
      this.ff = ff;
      this.sys = new FS.ReaxSystem(ff, spec.el, spec.x, { box: spec.box, qeqTol: spec.qeqTol || 1e-8 });
      this.sys.wrap();
      if (spec.relax) this.relax(spec.relax);
      this.md = new FS.ReaxMD(this.sys, { dt: spec.dt || 0.25, T: spec.T, thermostat: spec.thermostat || "berendsen", tau: spec.tau || 100, every: spec.every || 20, seed: spec.seed || 1 });
      this.frames = []; this.keepEvery = spec.keepEvery || 40; this.maxFrames = 400;
      this.keep();
    }
    // a few steepest-descent steps (each atom moves at most 0.05 A) to remove the worst contacts of a freshly built box
    relax(n) {
      const s = this.sys, x = s.x; let E = s.compute().E, step = 0.05;
      for (let k = 0; k < n; k++) {
        const F = s.F, x0 = Float64Array.from(x); let fm = 0; for (let i = 0; i < s.n; i++) fm = Math.max(fm, Math.hypot(F[3 * i], F[3 * i + 1], F[3 * i + 2]));
        if (fm < 1) break;
        for (let a = 0; a < 3 * s.n; a++) x[a] += step * F[a] / fm;
        const E2 = s.compute().E;
        if (E2 > E) { x.set(x0); step *= 0.5; s.compute(); } else { E = E2; step = Math.min(0.1, step * 1.2); }
      }
      s.wrap(); s.s.fill(0); s.t.fill(0); s._s1 = null;
    }
    set(o) { if (o.T != null) this.md.T0 = +o.T; if (o.thermostat) this.md.thermostat = o.thermostat; if (o.tau) this.md.tau = +o.tau; if (o.dt) this.md.dt = +o.dt; }
    keep() { if (this.frames.length >= this.maxFrames) this.frames = this.frames.filter((_, k) => k % 2 === 0), this.keepEvery *= 2;
      this.frames.push({ t: this.md.t, x: Float64Array.from(this.sys.x) }); }
    advance(ms) {
      const t0 = Date.now(); let n = 0;
      do { this.md.step(1); n++; if (this.md.nstep % this.keepEvery === 0) this.keep(); } while (Date.now() - t0 < ms);
      return n;
    }
    snapshot(cut) {
      cut = cut == null ? 0.3 : cut;
      const s = this.sys, b = s.bonds, bi = [], bj = [], bo = [];
      for (let k = 0; k < b.n; k++) if (b.BO[k] >= cut) { bi.push(b.i[k]); bj.push(b.j[k]); bo.push(b.BO[k]); }
      const h = this.md.history[this.md.history.length - 1];
      return { t: this.md.t, nstep: this.md.nstep, x: Float64Array.from(s.x), q: Float64Array.from(s.q), bi, bj, bo, T: this.md.temperature(), U: s.E, K: this.md.kinetic(), terms: s.terms,
        counts: this.md.lastSpecies ? this.md.lastSpecies.counts : {}, hlen: this.md.history.length, last: h };
    }
  }
  FS.ReaxRunner = ReaxRunner;

  FS.REAXFF_UNITS = { MVV2E, KB, FTM2V };
})(FS);
