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
  FS.nestedDissection = function (xy, adj, leaf) {
    leaf = leaf || 48;
    const n = adj.length, order = [], side = new Int8Array(n);
    const stack = [{ nodes: Int32Array.from({ length: n }, (_, i) => i), out: order }];
    function rec(nodes) {
      if (nodes.length <= leaf) { for (const v of nodes) order.push(v); return; }
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      for (const v of nodes) { const x = xy[2 * v], y = xy[2 * v + 1]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      const ax = (x1 - x0) >= (y1 - y0) ? 0 : 1;
      const vals = Float64Array.from(nodes, (v) => xy[2 * v + ax]).sort();
      const med = vals[vals.length >> 1];
      for (const v of nodes) side[v] = xy[2 * v + ax] < med ? 1 : 2;
      // candidate separators on both sides of the cut; keep the smaller one
      const S1 = [], S2 = [];
      for (const v of nodes) {
        let cross = false;
        for (const w of adj[v]) if (side[w] && side[w] !== side[v]) { cross = true; break; }
        if (cross) (side[v] === 1 ? S1 : S2).push(v);
      }
      const sepSide = S1.length <= S2.length ? 1 : 2;
      const S = sepSide === 1 ? S1 : S2, inS = new Set(S);
      const L = [], R = [];
      for (const v of nodes) { if (inS.has(v)) continue; (side[v] === 1 ? L : R).push(v); }
      for (const v of nodes) side[v] = 0;
      if (!L.length || !R.length) { for (const v of nodes) order.push(v); return; }
      rec(L); rec(R);
      for (const v of S) order.push(v);
    }
    rec(stack[0].nodes);
    return order;
  };
})(FS);
if (typeof module !== "undefined") module.exports = FS;

