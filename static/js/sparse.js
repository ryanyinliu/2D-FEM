/* Copyright (c) 2026 Ryan Liu. All rights reserved. Multiphysics Studio Student - proprietary; see LICENSE.md.
   Copying, redistributing or reselling this file or the app is prohibited without written permission. */
/* sparse.js - sparse direct LU with partial pivoting (left-looking,
   Gilbert-Peierls as in CSparse cs_lu) + geometric nested-dissection
   fill-reducing column ordering. */
var FS = (typeof FS !== "undefined") ? FS : {};
(function (FS) {
  "use strict";

  /* A in CSC: {n, p:Int32Array(n+1), i:Int32Array, x:Float64Array}; q column order */
  FS.luFactor = function (A, q, tol) {
    tol = tol == null ? 0.1 : tol;
    const n = A.n, Ap = A.p, Ai = A.i, Ax = A.x;
    let lcap = Math.max(4 * Ap[n], 1024), ucap = lcap;
    let Lp = new Int32Array(n + 1), Li = new Int32Array(lcap), Lx = new Float64Array(lcap);
    let Up = new Int32Array(n + 1), Ui = new Int32Array(ucap), Ux = new Float64Array(ucap);
    const pinv = new Int32Array(n).fill(-1);
    const x = new Float64Array(n), xi = new Int32Array(n), stack = new Int32Array(n), pstack = new Int32Array(n);
    const mark = new Int32Array(n).fill(-1);
    let lnz = 0, unz = 0;
    for (let k = 0; k < n; k++) {
      Lp[k] = lnz; Up[k] = unz;
      if (lnz + n > lcap) { lcap = Math.max(2 * lcap, lnz + n); const a = new Int32Array(lcap); a.set(Li); Li = a; const b = new Float64Array(lcap); b.set(Lx); Lx = b; }
      if (unz + n > ucap) { ucap = Math.max(2 * ucap, unz + n); const a = new Int32Array(ucap); a.set(Ui); Ui = a; const b = new Float64Array(ucap); b.set(Ux); Ux = b; }
      const col = q[k];
      // ---- reach: DFS in graph of L from nonzeros of A(:,col)
      let top = n;
      for (let p = Ap[col]; p < Ap[col + 1]; p++) {
        const j0 = Ai[p];
        if (mark[j0] === k) continue;
        // iterative DFS
        let head = 0; stack[0] = j0;
        while (head >= 0) {
          const j = stack[head], J = pinv[j];
          if (mark[j] !== k) { mark[j] = k; pstack[head] = J < 0 ? 0 : Lp[J] + 1; }
          let done = true;
          const p2 = J < 0 ? 0 : (J < k ? Lp[J + 1] : lnz);
          for (let pp = pstack[head]; pp < p2; pp++) {
            const i = Li[pp];
            if (mark[i] === k) continue;
            pstack[head] = pp + 1;
            stack[++head] = i; done = false; break;
          }
          if (done) { head--; xi[--top] = j; }
        }
      }
      // ---- numeric: x = L \ A(:,col)
      for (let p = top; p < n; p++) x[xi[p]] = 0;
      for (let p = Ap[col]; p < Ap[col + 1]; p++) x[Ai[p]] = Ax[p];
      for (let px = top; px < n; px++) {
        const j = xi[px], J = pinv[j];
        if (J < 0) continue;
        const xj = x[j];
        if (xj === 0) continue;
        for (let p = Lp[J] + 1, pe = Lp[J + 1]; p < pe; p++) x[Li[p]] -= Lx[p] * xj;
      }
      // ---- pivot
      let ipiv = -1, a = -1;
      for (let p = top; p < n; p++) {
        const i = xi[p];
        if (pinv[i] < 0) { const t = Math.abs(x[i]); if (t > a) { a = t; ipiv = i; } }
        else { Ui[unz] = pinv[i]; Ux[unz++] = x[i]; }
      }
      if (ipiv === -1 || a <= 0) throw new Error("singular matrix (column " + col + ")");
      if (pinv[col] < 0 && Math.abs(x[col]) >= a * tol) ipiv = col;
      const piv = x[ipiv];
      Ui[unz] = k; Ux[unz++] = piv;
      pinv[ipiv] = k;
      Li[lnz] = ipiv; Lx[lnz++] = 1;
      for (let p = top; p < n; p++) {
        const i = xi[p];
        if (pinv[i] < 0) { Li[lnz] = i; Lx[lnz++] = x[i] / piv; }
        x[i] = 0;
      }
    }
    Lp[n] = lnz; Up[n] = unz;
    for (let p = 0; p < lnz; p++) Li[p] = pinv[Li[p]];
    return { n, Lp, Li, Lx, Up, Ui, Ux, pinv, q, nnz: lnz + unz };
  };

  FS.luSolve = function (F, b) {
    const n = F.n, x = new Float64Array(n), out = new Float64Array(n);
    for (let k = 0; k < n; k++) x[F.pinv[k]] = b[k];
    const { Lp, Li, Lx, Up, Ui, Ux } = F;
    for (let j = 0; j < n; j++) { const xj = x[j]; if (xj === 0) continue; for (let p = Lp[j] + 1; p < Lp[j + 1]; p++) x[Li[p]] -= Lx[p] * xj; }
    for (let j = n - 1; j >= 0; j--) {
      x[j] /= Ux[Up[j + 1] - 1];
      const xj = x[j]; if (xj === 0) continue;
      for (let p = Up[j]; p < Up[j + 1] - 1; p++) x[Ui[p]] -= Ux[p] * xj;
    }
    for (let k = 0; k < n; k++) out[F.q[k]] = x[k];
    return out;
  };

  FS.spmv = function (A, x) {
    const y = new Float64Array(A.n);
    for (let j = 0; j < A.n; j++) { const xj = x[j]; if (xj === 0) continue; for (let p = A.p[j]; p < A.p[j + 1]; p++) y[A.i[p]] += A.x[p] * xj; }
    return y;
  };
  /* solve with one step of iterative refinement */
  FS.luSolveRefined = function (A, F, b) {
    const x = FS.luSolve(F, b), r = FS.spmv(A, x);
    for (let i = 0; i < r.length; i++) r[i] = b[i] - r[i];
    const dx = FS.luSolve(F, r);
    for (let i = 0; i < x.length; i++) x[i] += dx[i];
    return x;
  };

  /* geometric nested dissection on a node graph.
     xy: Float64Array(2n), adj: array of Int32Array neighbours -> node order */
  /* Fill-reducing order by nested dissection on the node graph. Each part is split by the smallest of
     several separators: straight cuts across the x, y and principal axes (good on compact shapes) and a
     level set of a breadth-first search from a far node (follows long or winding channels, where a
     straight cut would slice the domain many times). Parts that fall apart are ordered separately. */
  FS.nestedDissection = function (xy, adj, leaf) {
    leaf = leaf || 48;
    const n = adj.length, order = [], side = new Int8Array(n), mark = new Int32Array(n).fill(-1), lev = new Int32Array(n);
    let stamp = 0;
    const inSet = new Int32Array(n).fill(-1);
    // BFS within the set (inSet == id) from r: returns nodes in BFS order, sets lev[]
    function bfs(r, id) {
      const st = ++stamp, out = [r]; mark[r] = st; lev[r] = 0;
      for (let h = 0; h < out.length; h++) { const v = out[h]; for (const w of adj[v]) if (inSet[w] === id && mark[w] !== st) { mark[w] = st; lev[w] = lev[v] + 1; out.push(w); } }
      return out;
    }
    let ids = 0;
    function thin(nodes, S) {        // separator nodes touching only one side move to that side
      for (const v of S) {
        let a = false, b = false;
        for (const w of adj[v]) { if (side[w] === 1) a = true; else if (side[w] === 2) b = true; }
        if (!(a && b)) side[v] = a ? 1 : b ? 2 : 1;
      }
    }
    function rec(nodes) {
      if (nodes.length <= leaf) { for (const v of nodes) order.push(v); return; }
      const id = ++ids; for (const v of nodes) inSet[v] = id;
      // connected components
      const r0 = bfs(nodes[0], id);
      if (r0.length < nodes.length) {
        const st = stamp, comps = [r0];
        for (const v of nodes) if (mark[v] !== st && inSet[v] === id) { const c = bfs(v, id); for (const w of c) mark[w] = st; comps.push(c); }
        for (const c of comps) { for (const v of c) inSet[v] = -1; }
        for (const c of comps) rec(Int32Array.from(c));
        return;
      }
      const N = nodes.length;
      let best = null;
      const consider = (S, cnt1) => {        // S: separator list, side[] holds 1/2/3(sep)
        const c2 = N - S.length - cnt1, bal = Math.min(cnt1, c2) / N;
        if (bal < 0.2) return;
        const score = S.length / Math.min(1, bal / 0.4);
        if (!best || score < best.score) best = { score, sd: Int8Array.from(nodes, (v) => side[v]) };
      };
      // (a) straight cuts
      let mx = 0, my = 0; for (const v of nodes) { mx += xy[2 * v]; my += xy[2 * v + 1]; } mx /= N; my /= N;
      let sxx = 0, sxy = 0, syy = 0; for (const v of nodes) { const dx = xy[2 * v] - mx, dy = xy[2 * v + 1] - my; sxx += dx * dx; sxy += dx * dy; syy += dy * dy; }
      const th = 0.5 * Math.atan2(2 * sxy, sxx - syy);
      for (const [cx, cy] of [[1, 0], [0, 1], [Math.cos(th), Math.sin(th)]]) {
        const vals = Float64Array.from(nodes, (v) => xy[2 * v] * cx + xy[2 * v + 1] * cy).sort(), med = vals[N >> 1];
        for (const v of nodes) side[v] = xy[2 * v] * cx + xy[2 * v + 1] * cy < med ? 1 : 2;
        const S1 = [], S2 = [];
        for (const v of nodes) { for (const w of adj[v]) if (inSet[w] === id && side[w] !== side[v]) { (side[v] === 1 ? S1 : S2).push(v); break; } }
        const S = S1.length <= S2.length ? S1 : S2;
        for (const v of S) side[v] = 3;
        thin(nodes, S);
        const Sf = S.filter((v) => side[v] === 3); let c1 = 0; for (const v of nodes) if (side[v] === 1) c1++;
        consider(Sf, c1);
      }
      // (b) BFS level set from a pseudo-peripheral node
      let L = bfs(r0[r0.length - 1], id);
      { const d1 = lev[L[L.length - 1]], L2 = bfs(L[L.length - 1], id); if (lev[L2[L2.length - 1]] >= d1) L = L2; else L = bfs(L[0], id); }
      const nl = lev[L[L.length - 1]] + 1;
      if (nl >= 3) {
        const cnt = new Int32Array(nl); for (const v of L) cnt[lev[v]]++;
        let acc = 0, bestK = -1, bestS = Infinity;
        for (let k = 1; k < nl - 1; k++) { acc += cnt[k - 1]; const c1 = acc, c2 = N - acc - cnt[k];
          const bal = Math.min(c1, c2) / N; if (bal < 0.3) continue; const sc = cnt[k] / Math.min(1, bal / 0.4); if (sc < bestS) { bestS = sc; bestK = k; } }
        if (bestK > 0) {
          const S = []; for (const v of L) { const l = lev[v]; side[v] = l < bestK ? 1 : l > bestK ? 2 : 3; if (l === bestK) S.push(v); }
          thin(nodes, S);
          const Sf = S.filter((v) => side[v] === 3); let c1 = 0; for (const v of nodes) if (side[v] === 1) c1++;
          consider(Sf, c1);
        }
      }
      for (const v of nodes) { side[v] = 0; inSet[v] = -1; }
      if (!best) { for (const v of nodes) order.push(v); return; }
      const A = [], B = [], S = [];
      nodes.forEach((v, i) => { const s = best.sd[i]; (s === 1 ? A : s === 2 ? B : S).push(v); });
      rec(Int32Array.from(A)); rec(Int32Array.from(B));
      for (const v of S) order.push(v);
    }
    rec(Int32Array.from({ length: n }, (_, i) => i));
    return order;
  };
})(FS);
if (typeof module !== "undefined") module.exports = FS;

