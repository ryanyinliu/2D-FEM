/* Copyright (c) 2026 Ryan Liu. All rights reserved. Multiphysics Studio Student - proprietary; see LICENSE.md.
   Copying, redistributing or reselling this file or the app is prohibited without written permission. */
/* bcextra.js - expressions for profile boundary conditions, and heat-transfer correlations.
   Expressions: numbers, + - * / ^, parentheses, variables x y (position, SI m), s (0..1 along the edge),
   r (distance from the origin, m), functions sin cos tan asin acos atan sinh cosh tanh exp log ln sqrt abs
   min max pow floor ceil, constants pi e. Parsed once (shunting-yard) and evaluated without eval(). */
var FS = (typeof FS !== "undefined") ? FS : {};
(function (FS) {
  "use strict";
  const FN = { sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan, sinh: Math.sinh, cosh: Math.cosh, tanh: Math.tanh,
    exp: Math.exp, log: Math.log, ln: Math.log, sqrt: Math.sqrt, abs: Math.abs, floor: Math.floor, ceil: Math.ceil, min: Math.min, max: Math.max, pow: Math.pow };
  const ARITY = { min: 2, max: 2, pow: 2 };
  const CONST = { pi: Math.PI, e: Math.E };
  FS.exprReserved = (n) => n in FN || n in CONST;        // names a sketch variable may not take
  const OPS = { "+": [1, "L"], "-": [1, "L"], "*": [2, "L"], "/": [2, "L"], "^": [4, "R"], "neg": [3, "R"] };
  FS.compileExpr = function (src, vars) {
    vars = vars || ["x", "y", "s", "r", "t"];
    const str = String(src || "").trim(); if (!str) throw new Error("empty expression");
    const toks = [], re = /\s*([0-9]*\.?[0-9]+(?:[eE][+-]?[0-9]+)?|[A-Za-z_][A-Za-z_0-9]*|\*\*|[-+*/^(),])/y;
    let m, pos = 0;
    while (pos < str.length) { re.lastIndex = pos; m = re.exec(str); if (!m) throw new Error(`unexpected “${str[pos]}” at position ${pos + 1}`); toks.push(m[1] === "**" ? "^" : m[1]); pos = re.lastIndex; while (pos < str.length && /\s/.test(str[pos])) pos++; }
    const out = [], st = []; let prev = null;
    for (const t of toks) {
      if (/^[0-9.]/.test(t)) out.push({ n: +t });
      else if (/^[A-Za-z_]/.test(t)) {
        if (FN[t]) st.push({ f: t });
        else if (t in CONST) out.push({ n: CONST[t] });
        else if (vars.includes(t)) out.push({ v: t });
        else throw new Error(`unknown name “${t}” (use ${vars.join(", ")})`);
      } else if (t === ",") { while (st.length && st[st.length - 1] !== "(") out.push(st.pop()); }
      else if (t === "(") st.push("(");
      else if (t === ")") {
        while (st.length && st[st.length - 1] !== "(") out.push(st.pop());
        if (!st.length) throw new Error("unbalanced )"); st.pop();
        if (st.length && st[st.length - 1].f) out.push(st.pop());
      } else {
        let op = t;
        if (op === "-" && (prev === null || (typeof prev === "string" && prev !== ")"))) op = "neg";
        else if (op === "+" && (prev === null || (typeof prev === "string" && prev !== ")"))) { prev = t; continue; }
        const [p1, as] = OPS[op];
        while (st.length) { const top = st[st.length - 1]; if (typeof top !== "string" || top === "(") break; const [p2] = OPS[top]; if (p2 > p1 || (p2 === p1 && as === "L")) out.push(st.pop()); else break; }
        st.push(op);
      }
      prev = /^[0-9.A-Za-z_]/.test(t) || t === ")" ? ")" : t;
    }
    while (st.length) { const o = st.pop(); if (o === "(") throw new Error("unbalanced ("); out.push(o); }
    // check the stack depth once
    let depth = 0; for (const o of out) { if (o.n != null || o.v) depth++; else if (o.f) depth -= (ARITY[o.f] || 1) - 1; else if (o === "neg") { } else depth--; if (depth < 1) throw new Error("incomplete expression"); }
    if (depth !== 1) throw new Error("incomplete expression");
    return function (env) {
      const S = [];
      for (const o of out) {
        if (o.n != null) S.push(o.n); else if (o.v) S.push(+env[o.v]);
        else if (o.f) { const k = ARITY[o.f] || 1, a = S.splice(S.length - k, k); S.push(FN[o.f](...a)); }
        else if (o === "neg") S.push(-S.pop());
        else { const b = S.pop(), a = S.pop(); S.push(o === "+" ? a + b : o === "-" ? a - b : o === "*" ? a * b : o === "/" ? a / b : Math.pow(a, b)); }
      }
      return S[0];
    };
  };

  /* average heat transfer coefficient h = Nu k / L from textbook correlations (Incropera, ch. 7 and 9).
     p: fluid properties at the film temperature {rho, mu, k, cp, beta}; U: free-stream speed; dT: |T_s - T_inf|; L: length (D) */
  FS.CORRELATIONS = [
    { id: "plate", name: "Flat plate, forced flow (laminar / mixed)", needs: "U", nu(p, U, dT, L) {
      const Re = p.rho * U * L / p.mu, Pr = p.mu * p.cp / p.k;
      const Nu = Re < 5e5 ? 0.664 * Math.sqrt(Re) * Math.cbrt(Pr) : (0.037 * Math.pow(Re, 0.8) - 871) * Math.cbrt(Pr);
      return { Nu, Re, Pr, note: Re < 5e5 ? "laminar, Nu = 0.664 Re^½ Pr^⅓" : "mixed, Nu = (0.037 Re^0.8 − 871) Pr^⅓" };
    } },
    { id: "cyl", name: "Cylinder in cross-flow (Churchill–Bernstein)", needs: "U", nu(p, U, dT, L) {
      const Re = p.rho * U * L / p.mu, Pr = p.mu * p.cp / p.k;
      const Nu = 0.3 + 0.62 * Math.sqrt(Re) * Math.cbrt(Pr) / Math.pow(1 + Math.pow(0.4 / Pr, 2 / 3), 0.25) * Math.pow(1 + Math.pow(Re / 282000, 5 / 8), 4 / 5);
      return { Nu, Re, Pr, note: "Re·Pr > 0.2" };
    } },
    { id: "vplate", name: "Vertical plate, natural convection (Churchill–Chu)", needs: "dT", nu(p, U, dT, L, g) {
      const Pr = p.mu * p.cp / p.k, nu = p.mu / p.rho, al = p.k / (p.rho * p.cp), Ra = (g || 9.81) * p.beta * dT * L ** 3 / (nu * al);
      const Nu = Math.pow(0.825 + 0.387 * Math.pow(Ra, 1 / 6) / Math.pow(1 + Math.pow(0.492 / Pr, 9 / 16), 8 / 27), 2);
      return { Nu, Ra, Pr, note: "all Ra" };
    } },
    { id: "hplate", name: "Horizontal plate, hot side up (natural)", needs: "dT", nu(p, U, dT, L, g) {
      const Pr = p.mu * p.cp / p.k, nu = p.mu / p.rho, al = p.k / (p.rho * p.cp), Ra = (g || 9.81) * p.beta * dT * L ** 3 / (nu * al);
      const Nu = Ra < 1e7 ? 0.54 * Math.pow(Ra, 0.25) : 0.15 * Math.cbrt(Ra);
      return { Nu, Ra, Pr, note: Ra < 1e4 ? "Ra below the 1e4 validity limit" : Ra < 1e7 ? "Nu = 0.54 Ra^¼" : "Nu = 0.15 Ra^⅓" };
    } },
    { id: "hcyl", name: "Horizontal cylinder, natural convection (Churchill–Chu)", needs: "dT", nu(p, U, dT, L, g) {
      const Pr = p.mu * p.cp / p.k, nu = p.mu / p.rho, al = p.k / (p.rho * p.cp), Ra = (g || 9.81) * p.beta * dT * L ** 3 / (nu * al);
      const Nu = Math.pow(0.6 + 0.387 * Math.pow(Ra, 1 / 6) / Math.pow(1 + Math.pow(0.559 / Pr, 9 / 16), 8 / 27), 2);
      return { Nu, Ra, Pr, note: "Ra < 1e12" };
    } },
  ];
  /* natural convection between vertical parallel fins (Bar-Cohen & Rohsenow 1984, symmetric isothermal plates):
     Nu_S = h S / k = [576 / El² + 2.873 / El^½]^(−½),  El = Ra_S S / L,  Ra_S = g β ΔT S³ / (ν α).
     S: gap between fins, L: fin length along gravity, dT: surface − air. Properties at the film temperature. */
  FS.finChannelH = function (mat, Tinf, dT, S, L, g, pref) {
    dT = Math.max(Math.abs(dT), 0.5);
    const p = FS.matProps(mat, Tinf + dT / 2, pref), nu = p.mu / p.rho, al = p.k / (p.rho * p.cp), beta = p.beta || 1 / (Tinf + dT / 2);
    const Ra = (g || 9.81) * beta * dT * S ** 3 / (nu * al), El = Ra * S / L;
    const Nu = Math.pow(576 / (El * El) + 2.873 / Math.sqrt(El), -0.5);
    return { h: Nu * p.k / S, Nu, El, Ra };
  };
  FS.correlationH = function (id, mat, Tfilm, pref, U, dT, L, g) {
    const c = FS.CORRELATIONS.find((x) => x.id === id), p = FS.matProps(mat, Tfilm, pref);
    const r = c.nu(p, U, dT, L, g); r.h = r.Nu * p.k / L; r.k = p.k; return r;
  };
})(FS);
if (typeof module !== "undefined") module.exports = FS;
