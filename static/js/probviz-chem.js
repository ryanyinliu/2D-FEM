/* Copyright (c) 2026 Ryan Liu. All rights reserved. Multiphysics Studio Student - proprietary; see LICENSE.md.
   Copying, redistributing or reselling this file or the app is prohibited without written permission. */
/* probviz-chem.js - the chemistry problems' figures and live views (see probviz.js). Reaction problems run their
   reaction in (sped-up) time beside the concentration curve; molecule problems show the molecules themselves:
   bonds as springs, speeds, energy shares and the box of a simulation. */
(function (FS) {
  "use strict";
  if (!FS.probVizKit) return;
  const K = FS.animKit, { C, bg, label, graph, heat, fmt, nf, qz, rnd, T } = K,
    { V, par, fsz, bp, line, poly, circ, dimH, dimV, ask, shown, roTex, gauge, txt, GIV, ASK, LINE } = FS.probVizKit;
  const PI = Math.PI, R = 8.314, NA = 6.022e23, EV = 1.602e-19, U = 1.6605e-27, K0 = 273.15, cl = (x, a, b) => Math.max(a, Math.min(b, x));
  const refl = (u, L) => { const m = ((u % (2 * L)) + 2 * L) % (2 * L); return m < L ? m : 2 * L - m; };
  // screen loop: 0..1 over `per` seconds, then a short hold at the end
  const loop = (t, per) => cl((t % (per + 1.5)) / per, 0, 1);
  // atoms in the usual (CPK) colours
  const AT = { H: ["#f2f4f7", 0.55], O: ["#ff4d4d", 1], C: ["#8d99a6", 0.95], N: ["#5b8cff", 0.95] };
  const atom = (g, x, y, el, s) => { const [col, f] = AT[el] || AT.C, r = s * f; circ(g, x, y, r, col); circ(g, x - r * 0.3, y - r * 0.3, r * 0.35, "rgba(255,255,255,.35)"); };
  const bond = (g, x0, y0, x1, y1, w) => line(g, [[x0, y0], [x1, y1]], "rgba(220,228,240,.8)", w || 3);
  const water = (g, x, y, s, a) => { const d = s * 1.5, h1 = [x + d * Math.cos(a + 0.91), y + d * Math.sin(a + 0.91)], h2 = [x + d * Math.cos(a - 0.91), y + d * Math.sin(a - 0.91)];
    bond(g, x, y, h1[0], h1[1], 2); bond(g, x, y, h2[0], h2[1], 2); atom(g, h1[0], h1[1], "H", s); atom(g, h2[0], h2[1], "H", s); atom(g, x, y, "O", s); };
  const beaker = (g, x0, y0, x1, y1, fill, lvl) => { const yl = y1 - (y1 - y0) * (lvl == null ? 0.75 : lvl); g.fillStyle = fill; g.fillRect(x0 + 3, yl, x1 - x0 - 6, y1 - yl - 3);
    line(g, [[x0 - 6, y0], [x0, y0 + 6], [x0, y1], [x1, y1], [x1, y0 + 6], [x1 + 6, y0]], "#cfd8e3", 3); for (let k = 1; k <= 3; k++) line(g, [[x0, y1 - (y1 - y0) * k / 4], [x0 + 10, y1 - (y1 - y0) * k / 4]], "rgba(207,216,227,.6)", 1.5); };
  const conc = (x0, y0, x1, y1, n, i) => [x0 + (x1 - x0) * rnd(i * 3 + n), y0 + (y1 - y0) * rnd(i * 7 + n + 1)];
  const lgv = (v, lo, hi) => cl((Math.log10(v) - Math.log10(lo)) / (Math.log10(hi) - Math.log10(lo)), 0, 1);

  /* ================================================================ dye fading (first order) */
  const fadeA = (P) => Math.min(P.A, 0.95 * P.A0), fadeT = (P) => Math.log(P.A0 / fadeA(P)) / (P.k * 1e-3);
  V["rx-hs-fade"] = {
    params: [par("A0", "Start concentration [A]₀", "mM", 1, 0.2, 2, 0.05), par("A", "Concentration you wait for [A]", "mM", 0.25, 0.05, 1.5, 0.05), par("k", "Rate constant k (×10⁻³)", "1/s", 2, 0.5, 5, 0.1)],
    ans: fadeT,
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), y0 = H * 0.25, y1 = H * 0.78, w = W * 0.16;
      beaker(g, W * 0.1, y0, W * 0.1 + w, y1, "rgba(200,60,200,.55)"); beaker(g, W * 0.42, y0, W * 0.42 + w, y1, "rgba(200,60,200,.16)");
      FS.animKit.arrow(g, W * 0.29, H * 0.52, W * 0.39, H * 0.52, GIV, 2, 8);
      label(g, `[A]₀ = ${nf(P.A0)} mM`, W * 0.1 + w / 2, y1 + 18, GIV, fs); label(g, `[A] = ${nf(fadeA(P))} mM`, W * 0.42 + w / 2, y1 + 18, GIV, fs);
      label(g, `k = ${nf(P.k)}×10⁻³ s⁻¹`, W * 0.34, H * 0.14, GIV, fs); label(g, ask("t"), W * 0.34, H * 0.42, ASK, fs + 1);
      const gx = W * 0.66, gy = H * 0.22, gw = W * 0.3, gh = H * 0.5; line(g, [[gx, gy], [gx, gy + gh], [gx + gw, gy + gh]], LINE, 1.5);
      line(g, Array.from({ length: 41 }, (_, i) => [gx + gw * i / 40, gy + gh * (1 - Math.exp(-3 * i / 40))]), GIV, 2); label(g, "[A] vs time", gx + gw / 2, gy - 12, GIV, fs - 1); },
    draw(g, W, H, t, P) { bg(g, W, H); const fs = fsz(W), ta = fadeT(P), tm = 2 * ta, u = loop(t, 8), tt = u * tm, c = P.A0 * Math.exp(-P.k * 1e-3 * tt), f = c / 2;
      const x0 = W * 0.08, x1 = W * 0.36, y0 = H * 0.22, y1 = H * 0.82; beaker(g, x0, y0, x1, y1, `rgba(200,60,200,${0.08 + 0.6 * f})`);
      const n = Math.round(60 * f); for (let i = 0; i < n; i++) { const [x, y] = conc(x0 + 8, y1 - (y1 - y0) * 0.72, x1 - 8, y1 - 8, 5, i); circ(g, x + 2 * Math.sin(t * 3 + i), y, 3, "#e070e0"); }
      graph(g, W * 0.48, H * 0.2, W * 0.46, H * 0.42, (q) => Math.exp(-P.k * 1e-3 * q * tm) * P.A0 / 2 * 2 - 1, 0, 1, u, C.mag, "dye concentration vs time");
      txt(g, `0`, W * 0.48, H * 0.66, C.dim, 11); txt(g, `${nf(tm, 3)} s`, W * 0.94, H * 0.66, C.dim, 11, "right");
      label(g, `clock: ${nf(tt, 3)} s, [A] = ${nf(c, 3)} mM`, W * 0.71, H * 0.76, C.ice, fs - 1);
      label(g, c <= fadeA(P) + 1e-9 ? `reached ${nf(fadeA(P))} mM at ${shown(P, "t", nf(ta, 4), "s")}` : `waiting for ${nf(fadeA(P))} mM…`, W * 0.71, H * 0.9, c <= fadeA(P) ? C.good : C.dim, fs); },
    readout: (P) => roTex(P, T`t = \frac{1}{k}\ln\frac{[A]_0}{[A]} = \frac{\ln(${fmt(P.A0)}/${fmt(fadeA(P))})}{${fmt(P.k * 1e-3)}}`, fmt(fadeT(P), 1), T`\mathrm{s}`) };

  /* ================================================================ fridge (Arrhenius ratio) */
  const fridgeR = (P) => Math.exp(P.Ea * 1e3 / R * (1 / (P.T1 + K0) - 1 / (P.T2 + K0)));
  const bottle = (g, x, yb, w, h, col) => { poly(g, [[x - w / 2, yb], [x + w / 2, yb], [x + w / 2, yb - h * 0.7], [x + w * 0.2, yb - h * 0.85], [x + w * 0.2, yb - h], [x - w * 0.2, yb - h], [x - w * 0.2, yb - h * 0.85], [x - w / 2, yb - h * 0.7]], col, "#cfd8e3", 2.5); };
  V["rx-hs-fridge"] = {
    params: [par("Ea", "Activation energy Eₐ", "kJ/mol", 50, 20, 100, 1), par("T1", "Fridge temperature T₁", "°C", 5, -20, 12, 1), par("T2", "Room temperature T₂", "°C", 25, 15, 40, 1)],
    ans: fridgeR,
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), yb = H * 0.78, w = W * 0.12, h = H * 0.5;
      g.strokeStyle = LINE; g.lineWidth = 2; g.strokeRect(W * 0.08, H * 0.16, W * 0.26, H * 0.7); bottle(g, W * 0.21, yb, w, h, "rgba(240,240,255,.25)"); label(g, `fridge T₁ = ${nf(P.T1)} °C`, W * 0.21, H * 0.1, C.cold, fs);
      bottle(g, W * 0.55, yb, w, h, "rgba(240,240,255,.25)"); label(g, `room T₂ = ${nf(P.T2)} °C`, W * 0.55, H * 0.1, C.warm, fs);
      label(g, `same reaction, Eₐ = ${nf(P.Ea)} kJ/mol`, W * 0.4, H * 0.93, GIV, fs); label(g, ask("k₂ / k₁"), W * 0.84, H * 0.5, ASK, fs + 1); },
    draw(g, W, H, t, P) { bg(g, W, H); const fs = fsz(W), r = fridgeR(P), k2 = 1, k1 = 1 / r, u = loop(t, 8), yb = H * 0.8, w = W * 0.13, h = H * 0.5;
      const cup = (x, k, col, s) => { const left = Math.exp(-2.5 * k * u); bottle(g, x, yb, w, h, `rgba(240,240,250,${0.15 + 0.7 * left})`);
        const n = Math.round(40 * (1 - left)); for (let i = 0; i < n; i++) circ(g, x + (rnd(i + s) - 0.5) * w * 0.8, yb - 6 - rnd(i + s + 9) * h * 0.6, 2.5, "#8bc34a");
        label(g, `${nf(left * 100, 3)} % fresh`, x, yb + 18, col, fs - 1); };
      g.fillStyle = "rgba(51,181,255,.1)"; g.fillRect(W * 0.06, H * 0.14, W * 0.26, H * 0.76); cup(W * 0.19, k1, C.cold, 0); txt(g, `${nf(P.T1)} °C`, W * 0.19, H * 0.18, C.cold, 13);
      cup(W * 0.49, k2, C.warm, 50); txt(g, `${nf(P.T2)} °C`, W * 0.49, H * 0.18, C.warm, 13);
      const bx = W * 0.7, bw = W * 0.26, by = H * 0.3, sc = bw / Math.max(r, 1.5); g.fillStyle = C.cold; g.fillRect(bx, by, sc, 16); g.fillStyle = C.warm; g.fillRect(bx, by + 40, sc * r, 16);
      txt(g, "k₁ (fridge)", bx, by - 8, C.cold, 11, "left"); txt(g, "k₂ (room)", bx, by + 32, C.warm, 11, "left");
      label(g, shown(P, "k₂/k₁", nf(r, 4), ""), bx + bw / 2, H * 0.62, C.good, fs); label(g, `fresh ${qz(P, nf(r, 3))}× longer in the fridge`, bx + bw / 2, H * 0.74, C.dim, fs - 1); },
    readout: (P) => roTex(P, T`\frac{k_2}{k_1} = \exp\!\left[\frac{E_a}{R}\left(\frac{1}{T_1}-\frac{1}{T_2}\right)\right] = \exp\!\left[\frac{${fmt(P.Ea * 1e3)}}{8.314}\left(\frac{1}{${fmt(P.T1 + K0)}}-\frac{1}{${fmt(P.T2 + K0)}}\right)\right]`, fmt(fridgeR(P), 3), "") };

  /* ================================================================ A <=> B equilibrium */
  const eqB = (P) => P.A0 * P.kf / (P.kf + P.kr);
  V["rx-hs-equilibrium"] = {
    params: [par("A0", "Start concentration [A]₀", "M", 1, 0.2, 2, 0.05), par("kf", "Forward rate constant k_f", "1/s", 0.03, 0.005, 0.1, 0.005), par("kr", "Backward rate constant k_r", "1/s", 0.01, 0.002, 0.1, 0.002)],
    ans: eqB,
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), cy = H * 0.45; circ(g, W * 0.25, cy, 26, "rgba(51,181,255,.5)", LINE, 2); txt(g, "A", W * 0.25, cy, "#fff", 18); circ(g, W * 0.65, cy, 26, "rgba(255,179,64,.5)", LINE, 2); txt(g, "B", W * 0.65, cy, "#fff", 18);
      FS.animKit.arrow(g, W * 0.32, cy - 10, W * 0.58, cy - 10, GIV, 2, 8); FS.animKit.arrow(g, W * 0.58, cy + 10, W * 0.32, cy + 10, GIV, 2, 8);
      label(g, `k_f = ${nf(P.kf)} s⁻¹`, W * 0.45, cy - 34, GIV, fs); label(g, `k_r = ${nf(P.kr)} s⁻¹`, W * 0.45, cy + 34, GIV, fs);
      label(g, `start: [A]₀ = ${nf(P.A0)} M, no B`, W * 0.45, H * 0.14, GIV, fs); label(g, ask("[B] at equilibrium"), W * 0.45, H * 0.82, ASK, fs + 1); },
    draw(g, W, H, t, P) { bg(g, W, H); const fs = fsz(W), ks = P.kf + P.kr, tm = 5 / ks, u = loop(t, 8), tt = u * tm, B = eqB(P) * (1 - Math.exp(-ks * tt)), Aa = P.A0 - B;
      const x0 = W * 0.05, x1 = W * 0.42, y0 = H * 0.16, y1 = H * 0.84, n = 50, nb = Math.round(n * B / P.A0);
      g.strokeStyle = "rgba(255,255,255,.3)"; g.lineWidth = 2; g.strokeRect(x0, y0, x1 - x0, y1 - y0);
      for (let i = 0; i < n; i++) { const x = x0 + 6 + refl(rnd(i) * 300 + t * 30 * (rnd(i + 4) - 0.5), x1 - x0 - 12), y = y0 + 6 + refl(rnd(i + 8) * 300 + t * 30 * (rnd(i + 2) - 0.5), y1 - y0 - 12), isB = ((i * 37) % n) < nb;
        circ(g, x, y, 5, isB ? C.warm : C.cold); }
      graph(g, W * 0.52, H * 0.16, W * 0.44, H * 0.44, (q) => (eqB(P) * (1 - Math.exp(-ks * q * tm)) / P.A0) * 2 - 1, 0, 1, u, C.warm, "[B] / [A]₀ vs time");
      label(g, `t = ${nf(tt, 3)} s: [B] = ${nf(B, 3)} M`, W * 0.74, H * 0.72, C.ice, fs - 1);
      label(g, shown(P, "[B] at equilibrium", nf(eqB(P), 3), "M"), W * 0.74, H * 0.88, C.good, fs - 1); },
    readout: (P) => roTex(P, T`[B]_{eq} = [A]_0\,\frac{k_f}{k_f + k_r} = ${fmt(P.A0)} \times \frac{${fmt(P.kf, 3)}}{${fmt(P.kf + P.kr, 3)}}`, fmt(eqB(P), 3), T`\mathrm{M}`) };

  /* ================================================================ rate in a beaker (second order) */
  const rate = (P) => P.k * P.A * P.B * 1000;
  V["rx-hs-rate"] = {
    params: [par("A", "Ethyl acetate [A]", "M", 0.05, 0.01, 0.2, 0.01), par("B", "Hydroxide [B]", "M", 0.05, 0.01, 0.2, 0.01), par("k", "Rate constant k", "L/(mol·s)", 0.112, 0.02, 0.4, 0.002)],
    ans: rate,
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), x0 = W * 0.12, x1 = W * 0.45, y0 = H * 0.2, y1 = H * 0.8; beaker(g, x0, y0, x1, y1, "rgba(120,180,255,.15)");
      for (let i = 0; i < 8; i++) { const [x, y] = conc(x0 + 12, y0 + (y1 - y0) * 0.35, x1 - 12, y1 - 12, 1, i); circ(g, x, y, 6, i % 2 ? "rgba(255,179,64,.8)" : "rgba(51,181,255,.8)"); }
      label(g, `[A] = ${nf(P.A)} M ester (orange)`, W * 0.72, H * 0.24, GIV, fs); label(g, `[B] = ${nf(P.B)} M OH⁻ (blue)`, W * 0.72, H * 0.36, GIV, fs); label(g, `k = ${nf(P.k)} L/(mol·s)`, W * 0.72, H * 0.48, GIV, fs);
      label(g, ask("rate r") + " in mM/s", W * 0.72, H * 0.7, ASK, fs + 1); },
    draw(g, W, H, t, P) { bg(g, W, H); const fs = fsz(W), r = rate(P), x0 = W * 0.06, x1 = W * 0.5, y0 = H * 0.16, y1 = H * 0.86, nA = Math.round(8 + 120 * P.A), nB = Math.round(8 + 120 * P.B);
      beaker(g, x0, y0, x1, y1, "rgba(120,180,255,.12)", 0.85); const ix0 = x0 + 8, iy0 = y1 - (y1 - y0) * 0.83, w = x1 - x0 - 16, h = y1 - iy0 - 8, pos = (i, s) => [ix0 + refl(rnd(i + s) * 500 + t * 40 * (rnd(i + s + 3) - 0.5), w), iy0 + refl(rnd(i + s + 6) * 500 + t * 40 * (rnd(i + s + 1) - 0.5), h)];
      for (let i = 0; i < nA; i++) { const [x, y] = pos(i, 0); circ(g, x, y, 3.5, C.warm); } for (let i = 0; i < nB; i++) { const [x, y] = pos(i, 900); circ(g, x, y, 3.5, C.cold); }
      const nf2 = Math.round(cl(r / 0.28 * 3, 0, 14)); for (let i = 0; i < nf2; i++) { const q = (rnd(i + 70) + t * 1.2) % 1, [x, y] = pos(i, 400); circ(g, x, y, 4 + 10 * q, null, `rgba(61,220,132,${1 - q})`, 2); }
      gauge(g, W * 0.76, H * 0.44, Math.min(W, H) * 0.16, cl(r / 1.5, 0, 1), C.good, null, fs); txt(g, "0", W * 0.76 - Math.min(W, H) * 0.16, H * 0.5, C.dim, 11); txt(g, "1.5 mM/s", W * 0.76 + Math.min(W, H) * 0.16, H * 0.5, C.dim, 11);
      label(g, "green flashes: A meets B and reacts", W * 0.76, H * 0.62, C.dim, fs - 1); label(g, shown(P, "r = k[A][B]", nf(r, 3), "mM/s"), W * 0.76, H * 0.78, C.good, fs); },
    readout: (P) => roTex(P, T`r = k[A][B] = ${fmt(P.k, 3)} \times ${fmt(P.A, 3)} \times ${fmt(P.B, 3)}\ \mathrm{M/s}`, fmt(rate(P), 3), T`\mathrm{mM/s}`) };

  /* ================================================================ batch reactor (second order, equal start) */
  const batchT = (P) => P.X / (P.k * P.C0 * (1 - P.X));
  V["rx-uni-batch"] = {
    params: [par("C0", "Start concentration of each C₀", "M", 0.05, 0.01, 0.2, 0.005), par("X", "Conversion wanted X", "", 0.9, 0.5, 0.98, 0.01), par("k", "Rate constant k", "L/(mol·s)", 0.112, 0.02, 0.4, 0.002)],
    ans: batchT,
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), cx = W * 0.28, y0 = H * 0.18, y1 = H * 0.8, w = W * 0.22;
      g.strokeStyle = LINE; g.lineWidth = 2.5; g.beginPath(); g.moveTo(cx - w / 2, y0); g.lineTo(cx - w / 2, y1 - 20); g.quadraticCurveTo(cx - w / 2, y1, cx, y1); g.quadraticCurveTo(cx + w / 2, y1, cx + w / 2, y1 - 20); g.lineTo(cx + w / 2, y0); g.stroke();
      line(g, [[cx, y0 - 20], [cx, y1 - 30]], LINE, 2); line(g, [[cx - w * 0.3, y1 - 30], [cx + w * 0.3, y1 - 30]], LINE, 4); label(g, "stirred, closed tank", cx, y1 + 16, GIV, fs - 1);
      label(g, `C₀ = ${nf(P.C0)} M of each`, W * 0.7, H * 0.22, GIV, fs); label(g, `k = ${nf(P.k)} L/(mol·s)`, W * 0.7, H * 0.34, GIV, fs); label(g, `wanted X = ${nf(P.X * 100)} %`, W * 0.7, H * 0.46, GIV, fs); label(g, ask("t"), W * 0.7, H * 0.66, ASK, fs + 1); },
    draw(g, W, H, t, P) { bg(g, W, H); const fs = fsz(W), ta = batchT(P), tm = ta * 1.25, u = loop(t, 8), tt = u * tm, X = P.k * P.C0 * tt / (1 + P.k * P.C0 * tt), cx = W * 0.22, y0 = H * 0.2, y1 = H * 0.84, w = W * 0.26;
      g.fillStyle = `rgba(${120 + 100 * X | 0},${160 - 40 * X | 0},${255 - 150 * X | 0},.35)`; g.fillRect(cx - w / 2 + 3, y0 + 20, w - 6, y1 - y0 - 23); poly(g, [[cx - w / 2, y0], [cx - w / 2, y1], [cx + w / 2, y1], [cx + w / 2, y0]], null, "#cfd8e3", 3);
      g.save(); g.translate(cx, y1 - 30); g.scale(Math.cos(t * 6), 1); line(g, [[-w * 0.32, 0], [w * 0.32, 0]], C.steel, 5); g.restore(); line(g, [[cx, y0 - 16], [cx, y1 - 30]], C.steel, 3);
      graph(g, W * 0.44, H * 0.16, W * 0.52, H * 0.44, (q) => { const s = P.k * P.C0 * q * tm; return s / (1 + s) * 2 - 1; }, 0, 1, u, C.good, "conversion X vs time");
      label(g, `clock ${nf(tt, 3)} s: X = ${nf(X * 100, 3)} %`, W * 0.7, H * 0.7, C.ice, fs - 1); label(g, X >= P.X - 1e-9 ? `${nf(P.X * 100)} % reached: ${shown(P, "t", nf(ta, 4), "s")}` : "reacting…", W * 0.7, H * 0.86, X >= P.X ? C.good : C.dim, fs); },
    readout: (P) => roTex(P, T`t = \frac{X}{k C_0 (1-X)} = \frac{${fmt(P.X)}}{${fmt(P.k, 3)} \times ${fmt(P.C0, 3)} \times ${fmt(1 - P.X, 2)}}`, fmt(batchT(P), 0), T`\mathrm{s}`) };

  /* ================================================================ CSTR volume (first order) */
  const cstrV = (P) => P.q * P.X / (P.k * (1 - P.X));
  V["rx-uni-cstr"] = {
    params: [par("q", "Feed flow rate q", "L/s", 0.5, 0.1, 2, 0.05), par("X", "Conversion wanted X", "", 0.8, 0.3, 0.95, 0.01), par("k", "Rate constant k", "1/s", 0.02, 0.005, 0.1, 0.001)],
    ans: cstrV,
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), cx = W * 0.42, y0 = H * 0.24, y1 = H * 0.78, w = W * 0.26;
      poly(g, [[cx - w / 2, y0], [cx - w / 2, y1], [cx + w / 2, y1], [cx + w / 2, y0]], "rgba(214,230,255,.06)", LINE, 2.5); line(g, [[cx, y0 - 24], [cx, y1 - 26]], LINE, 2); line(g, [[cx - w * 0.3, y1 - 26], [cx + w * 0.3, y1 - 26]], LINE, 4);
      FS.animKit.arrow(g, W * 0.06, y0 + 14, cx - w / 2, y0 + 14, GIV, 2, 8); FS.animKit.arrow(g, cx + w / 2, y1 - 14, W * 0.94, y1 - 14, GIV, 2, 8);
      label(g, `feed q = ${nf(P.q)} L/s, pure A`, W * 0.17, y0 - 14, GIV, fs - 1); label(g, `out: ${nf(P.X * 100)} % converted`, W * 0.82, y1 + 14, GIV, fs - 1);
      label(g, `A → B, k = ${nf(P.k)} s⁻¹`, cx, H * 0.1, GIV, fs); label(g, ask("V"), cx, (y0 + y1) / 2, ASK, fs + 1); },
    draw(g, W, H, t, P) { bg(g, W, H); const fs = fsz(W), Vv = cstrV(P), cx = W * 0.36, y0 = H * 0.22, y1 = H * 0.82, w = W * 0.12 + W * 0.2 * Math.sqrt(cl(Vv / 400, 0.02, 1)), A = 1 - P.X;
      g.fillStyle = "rgba(120,180,255,.15)"; g.fillRect(cx - w / 2, y0, w, y1 - y0); poly(g, [[cx - w / 2, y0], [cx - w / 2, y1], [cx + w / 2, y1], [cx + w / 2, y0]], null, "#cfd8e3", 3);
      line(g, [[W * 0.02, y0 + 16], [cx - w / 2, y0 + 16]], "#cfd8e3", 8); line(g, [[cx + w / 2, y1 - 16], [W * 0.68, y1 - 16]], "#cfd8e3", 8);
      const sp = 0.2 + P.q / 2; for (let i = 0; i < 10; i++) { const q = (rnd(i) + t * sp) % 1; circ(g, W * 0.02 + q * (cx - w / 2 - W * 0.02), y0 + 16, 3, C.cold); }
      for (let i = 0; i < 10; i++) { const q = (rnd(i + 20) + t * sp) % 1; circ(g, cx + w / 2 + q * (W * 0.68 - cx - w / 2), y1 - 16, 3, rnd(i + 40) < A ? C.cold : C.warm); }
      const n = 60; for (let i = 0; i < n; i++) { const a = rnd(i) * 2 * PI + t * (1 + rnd(i + 5)), rr = rnd(i + 9) * w * 0.42; circ(g, cx + rr * Math.cos(a), (y0 + y1) / 2 + (rnd(i + 11) - 0.5) * (y1 - y0) * 0.85, 3.5, rnd(i + 13) < A ? C.cold : C.warm); }
      txt(g, "A", W * 0.06, y0 + 34, C.cold, 13); txt(g, "B", W * 0.62, y1 - 34, C.warm, 13);
      const bx = W * 0.72, bw = W * 0.24; g.fillStyle = C.cold; g.fillRect(bx, H * 0.3, bw * A, 14); g.fillStyle = C.warm; g.fillRect(bx + bw * A, H * 0.3, bw * P.X, 14); txt(g, "in the tank", bx, H * 0.26, C.dim, 11, "left");
      label(g, `τ = V/q = ${qz(P, nf(Vv / P.q, 3))} s`, bx + bw / 2, H * 0.5, C.ice, fs - 1); label(g, shown(P, "V", nf(Vv, 4), "L"), bx + bw / 2, H * 0.66, C.good, fs); },
    readout: (P) => roTex(P, T`V = \frac{q X}{k (1 - X)} = \frac{${fmt(P.q)} \times ${fmt(P.X)}}{${fmt(P.k, 3)} \times ${fmt(1 - P.X, 2)}}`, fmt(cstrV(P), 1), T`\mathrm{L}`) };

  /* ================================================================ activation energy from two rate constants */
  const arrE = (P) => R * Math.log(P.k2 / P.k1) / (1 / (P.T1 + K0) - 1 / (P.T2 + K0)) / 1000;
  V["rx-uni-arrhenius"] = {
    params: [par("k1", "Rate constant at T₁, k₁", "L/(mol·s)", 0.112, 0.05, 0.3, 0.002), par("k2", "Rate constant at T₂, k₂", "L/(mol·s)", 0.32, 0.31, 1.2, 0.005), par("T1", "Temperature T₁", "°C", 25, 5, 35, 1), par("T2", "Temperature T₂", "°C", 45, 40, 80, 1)],
    ans: arrE,
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), x0 = W * 0.14, x1 = W * 0.62, y0 = H * 0.16, y1 = H * 0.78; line(g, [[x0, y0], [x0, y1], [x1, y1]], LINE, 1.5);
      label(g, "ln k", x0 - 20, y0, GIV, fs); label(g, "1/T", x1 + 18, y1, GIV, fs); const p1 = [x0 + (x1 - x0) * 0.8, y0 + (y1 - y0) * 0.75], p2 = [x0 + (x1 - x0) * 0.2, y0 + (y1 - y0) * 0.25];
      line(g, [p1, p2], GIV, 2, [6, 4]); circ(g, p1[0], p1[1], 5, GIV); circ(g, p2[0], p2[1], 5, GIV);
      label(g, `k₁ = ${nf(P.k1)} at ${nf(P.T1)} °C`, W * 0.8, H * 0.3, GIV, fs - 1); label(g, `k₂ = ${nf(P.k2)} at ${nf(P.T2)} °C`, W * 0.8, H * 0.42, GIV, fs - 1);
      label(g, "slope = −Eₐ/R", (p1[0] + p2[0]) / 2 + 40, (p1[1] + p2[1]) / 2 - 10, GIV, fs - 1); label(g, ask("Eₐ"), W * 0.8, H * 0.62, ASK, fs + 1); },
    draw(g, W, H, t, P) { bg(g, W, H); const fs = fsz(W), Ea = arrE(P), x0 = W * 0.12, x1 = W * 0.6, y0 = H * 0.14, y1 = H * 0.8;
      const iT = (Tc) => 1 / (Tc + K0), lnk = (Tc) => Math.log(P.k1) - Ea * 1000 / R * (iT(Tc) - iT(P.T1)), Ta = 0, Tb = 90, X = (Tc) => x1 - (x1 - x0) * (iT(Tc) - iT(Tb)) / (iT(Ta) - iT(Tb)),
        ya = lnk(Ta), yb = lnk(Tb), Y = (v) => y1 - (y1 - y0) * (v - ya) / (yb - ya || 1);
      g.strokeStyle = "rgba(255,255,255,.3)"; g.lineWidth = 1; g.strokeRect(x0, y0, x1 - x0, y1 - y0); line(g, [[X(Ta), Y(ya)], [X(Tb), Y(yb)]], C.warm, 2.5);
      for (const Tc of [0, 30, 60, 90]) txt(g, `${Tc} °C`, X(Tc), y1 + 12, C.dim, 11);
      circ(g, X(P.T1), Y(lnk(P.T1)), 6, C.cold); circ(g, X(P.T2), Y(Math.log(P.k2)), 6, C.hot);
      const u = loop(t, 6), Tc = Ta + (Tb - Ta) * u; circ(g, X(Tc), Y(lnk(Tc)), 4, "#fff");
      const bx = W * 0.82, by = H * 0.5, hr = Math.min(W, H) * 0.08, sp = Math.exp(lnk(Tc)); for (let i = 0; i < 14; i++) { const a = rnd(i) * 7 + t * (1 + 4 * cl(sp, 0, 2)); circ(g, bx + hr * 1.3 * Math.cos(a) * rnd(i + 3), by - hr * 2 + hr * 1.3 * Math.sin(a) * rnd(i + 7), 3, heat(cl(Tc / 90, 0, 1))); }
      label(g, `${nf(Tc, 3)} °C: k = ${nf(sp, 3)}`, bx, by - hr * 3.6, C.ice, fs - 1);
      label(g, "ln k against 1/T (hot on the right)", (x0 + x1) / 2, y0 - 10, C.dim, fs - 1); label(g, shown(P, "Eₐ", nf(Ea, 3), "kJ/mol"), bx, H * 0.86, C.good, fs); },
    readout: (P) => roTex(P, T`E_a = \frac{R \ln(k_2/k_1)}{1/T_1 - 1/T_2} = \frac{8.314 \ln(${fmt(P.k2, 3)}/${fmt(P.k1, 3)})}{1/${fmt(P.T1 + K0)} - 1/${fmt(P.T2 + K0)}}`, fmt(arrE(P), 1), T`\mathrm{kJ/mol}`) };

  /* ================================================================ CO2 penetration depth */
  const penD = (P) => Math.sqrt(P.D * 1e-9 / (P.k2 * P.OH)) * 1e6;
  V["rx-uni-penetration"] = {
    params: [par("D", "Diffusivity of CO₂ D (×10⁻⁹)", "m²/s", 1.91, 0.5, 4, 0.01), par("k2", "Rate constant k₂", "L/(mol·s)", 8420, 1000, 20000, 20), par("OH", "Hydroxide [OH⁻]", "M", 0.1, 0.01, 1, 0.01)],
    ans: penD,
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), xi = W * 0.3; g.fillStyle = "rgba(214,230,255,.05)"; g.fillRect(0, H * 0.15, xi, H * 0.7); g.fillStyle = "rgba(80,160,255,.18)"; g.fillRect(xi, H * 0.15, W * 0.66, H * 0.7);
      line(g, [[xi, H * 0.12], [xi, H * 0.88]], LINE, 2.5); label(g, "CO₂ gas", xi / 2, H * 0.3, GIV, fs); label(g, `NaOH, [OH⁻] = ${nf(P.OH)} M`, W * 0.65, H * 0.24, GIV, fs);
      line(g, Array.from({ length: 41 }, (_, i) => [xi + W * 0.6 * i / 40, H * 0.4 + H * 0.38 * (1 - Math.exp(-i / 8))]), GIV, 2); dimH(g, xi, xi + W * 0.6 / 5, H * 0.84, "δ", ASK, fs);
      label(g, `D = ${nf(P.D)}×10⁻⁹ m²/s, k₂ = ${nf(P.k2)} L/(mol·s)`, W * 0.6, H * 0.94, GIV, fs - 1); label(g, ask("δ") + " in µm", W * 0.7, H * 0.56, ASK, fs + 1); },
    draw(g, W, H, t, P) { bg(g, W, H); const fs = fsz(W), d = penD(P), xi = W * 0.2, xs = W * 0.74 / 10;   // 10 µm across
      const gr = g.createLinearGradient(xi, 0, xi + xs * 10, 0); for (let i = 0; i <= 10; i++) gr.addColorStop(i / 10, `rgba(255,${180 - 120 * Math.exp(-i / d) | 0},60,${0.1 + 0.6 * Math.exp(-i / d)})`); g.fillStyle = "rgba(60,120,220,.25)"; g.fillRect(xi, H * 0.14, xs * 10, H * 0.5); g.fillStyle = gr; g.fillRect(xi, H * 0.14, xs * 10, H * 0.5);
      g.fillStyle = "rgba(255,255,255,.05)"; g.fillRect(0, H * 0.14, xi, H * 0.5); line(g, [[xi, H * 0.12], [xi, H * 0.66]], "#cfd8e3", 3); txt(g, "gas", xi / 2, H * 0.18, C.dim, 12);
      for (let i = 0; i < 50; i++) { const life = d * (0.3 + 1.7 * rnd(i + 3)), q = (rnd(i) + t * 0.35) % 1, x = xi + xs * life * q, y = H * 0.16 + H * 0.46 * rnd(i + 7) + 6 * Math.sin(t * 5 + i);
        if (x < xi + xs * 10) circ(g, x, y, 3, q > 0.85 ? C.good : "#e8e8e8"); }
      for (let i = 0; i < 12; i++) circ(g, xi * (0.2 + 0.7 * ((rnd(i) + t * 0.2) % 1)), H * 0.2 + H * 0.4 * rnd(i + 5), 3, "#e8e8e8");
      const gx = xi, gy = H * 0.7, gw = xs * 10, gh = H * 0.2; g.strokeStyle = "rgba(255,255,255,.3)"; g.lineWidth = 1; g.strokeRect(gx, gy, gw, gh);
      line(g, Array.from({ length: 61 }, (_, i) => [gx + gw * i / 60, gy + gh * (1 - Math.exp(-10 * i / 60 / d))]), C.warm, 2); line(g, [[gx + xs * d, gy], [gx + xs * d, gy + gh]], C.good, 1.5, [4, 3]);
      for (const xm of [0, 5, 10]) txt(g, `${xm} µm`, gx + xs * xm, gy + gh + 10, C.dim, 11);
      label(g, "white: CO₂ diffusing in; green: reacted (HCO₃⁻)", W * 0.57, H * 0.08, C.dim, fs - 1); label(g, shown(P, "δ", nf(d, 4), "µm"), gx + xs * Math.min(d, 8) + 10, gy + gh * 0.4, C.good, fs, "left"); },
    readout: (P) => roTex(P, T`\delta = \sqrt{\frac{D}{k_2[\mathrm{OH^-}]}} = \sqrt{\frac{${fmt(P.D * 1e-9)}}{${fmt(P.k2)} \times ${fmt(P.OH, 3)}}}`, fmt(penD(P), 3), T`\mu\mathrm{m}`) };

  /* ================================================================ one bond's energy */
  const bondEV = (P) => P.Em * 1e3 / NA / EV;
  V["mb-hs-bond"] = {
    params: [par("Em", "Bond energy per mole E_m", "kJ/mol", 463, 150, 1000, 1)],
    ans: bondEV,
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), cy = H * 0.45; water(g, W * 0.25, cy, 16, -PI / 2); line(g, [[W * 0.25 + 28, cy - 34], [W * 0.25 + 48, cy - 54]], ASK, 2, [4, 3]);
      label(g, "break one O–H bond", W * 0.25, H * 0.8, GIV, fs); label(g, `E_m = ${nf(P.Em)} kJ per mole of bonds`, W * 0.7, H * 0.26, GIV, fs);
      label(g, "N_A = 6.022×10²³ per mole", W * 0.7, H * 0.38, GIV, fs - 1); label(g, "1 eV = 1.602×10⁻¹⁹ J", W * 0.7, H * 0.5, GIV, fs - 1); label(g, ask("E") + " for one bond, in eV", W * 0.7, H * 0.7, ASK, fs + 1); },
    draw(g, W, H, t, P) { bg(g, W, H); const fs = fsz(W), e = bondEV(P), De = e, x0 = W * 0.08, x1 = W * 0.58, y0 = H * 0.14, y1 = H * 0.8, re = 0.96, a = 2.2;
      const Vm = (r) => De * (1 - Math.exp(-a * (r - re))) ** 2, X = (r) => x0 + (x1 - x0) * (r - 0.6) / 2.6, Y = (v) => y1 - (y1 - y0) * v / 10;
      g.strokeStyle = "rgba(255,255,255,.3)"; g.lineWidth = 1; g.strokeRect(x0, y0, x1 - x0, y1 - y0); line(g, Array.from({ length: 81 }, (_, i) => { const r = 0.62 + 2.56 * i / 80; return [X(r), Y(Math.min(Vm(r), 10))]; }), C.ice, 2.5);
      line(g, [[x0, Y(De)], [x1, Y(De)]], C.warm, 1.5, [5, 4]); txt(g, "free atoms", x1 - 4, Y(De) - 10, C.warm, 11, "right");
      const u = loop(t, 7), En = u < 0.6 ? De * 0.15 + De * 0.8 * u / 0.6 : De * 1.05, broken = u >= 0.6;
      const amp = broken ? 0 : Math.acos(1 - Math.sqrt(En / De)) / a, r = broken ? re + 0.2 + 2.2 * (u - 0.6) / 0.4 : re + amp * Math.sin(t * 9);
      line(g, [[X(re - amp * 0.8), Y(En)], [X(Math.min(re + amp * 2, 3.1)), Y(En)]], "rgba(255,255,255,.5)", 1); circ(g, X(Math.min(r, 3.15)), Y(Math.min(Vm(r), 10)), 5, "#fff");
      const cx = W * 0.8, cy = H * 0.36, s = 12, d = 28 + 26 * (r - re); atom(g, cx - 20, cy, "O", s); if (!broken) bond(g, cx - 20, cy, cx - 20 + d, cy, 4); atom(g, cx - 20 + d, cy, "H", s);
      txt(g, "0", x0 - 8, Y(0), C.dim, 11, "right"); txt(g, "10 eV", x0 - 4, y0 + 6, C.dim, 11, "right");
      label(g, broken ? "bond broken: the atoms fly apart" : "adding energy: the bond stretches", cx, H * 0.56, broken ? C.warm : C.dim, fs - 1);
      label(g, shown(P, "E", nf(e, 4), "eV") + " per bond", cx, H * 0.76, C.good, fs); },
    readout: (P) => roTex(P, T`E = \frac{E_m}{N_A} = \frac{${fmt(P.Em * 1e3)}}{6.022\times10^{23}}\ \mathrm{J} = \frac{${fmt(P.Em * 1e3 / NA)}}{1.602\times10^{-19}}\ \mathrm{eV}`, fmt(bondEV(P), 3), T`\mathrm{eV}`) };

  /* ================================================================ rms speed of O2 */
  const vrms = (P) => Math.sqrt(3 * R * P.T / (P.M / 1000));
  V["mb-hs-speed"] = {
    params: [par("T", "Temperature T", "K", 300, 50, 1500, 10), par("M", "Molar mass M", "g/mol", 32, 2, 200, 1)],
    ans: vrms,
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), x0 = W * 0.08, x1 = W * 0.5, y0 = H * 0.2, y1 = H * 0.8; g.strokeStyle = LINE; g.lineWidth = 2; g.strokeRect(x0, y0, x1 - x0, y1 - y0);
      for (let i = 0; i < 9; i++) { const x = x0 + 20 + (x1 - x0 - 40) * rnd(i), y = y0 + 20 + (y1 - y0 - 40) * rnd(i + 5), a = rnd(i + 9) * 2 * PI; atom(g, x - 5, y, "O", 7); atom(g, x + 5, y, "O", 7); FS.animKit.arrow(g, x, y, x + 22 * Math.cos(a), y + 22 * Math.sin(a), GIV, 1.5, 6); }
      label(g, `O₂ gas at T = ${nf(P.T)} K`, (x0 + x1) / 2, y1 + 18, GIV, fs); label(g, `M = ${nf(P.M)} g/mol`, W * 0.75, H * 0.3, GIV, fs); label(g, "R = 8.314 J/(mol·K)", W * 0.75, H * 0.42, GIV, fs - 1); label(g, ask("v_rms"), W * 0.75, H * 0.62, ASK, fs + 1); },
    draw(g, W, H, t, P) { bg(g, W, H); const fs = fsz(W), v = vrms(P), x0 = W * 0.05, x1 = W * 0.48, y0 = H * 0.14, y1 = H * 0.86, sc = (x1 - x0) * 0.12 / 484;
      g.strokeStyle = "rgba(255,255,255,.3)"; g.lineWidth = 2; g.strokeRect(x0, y0, x1 - x0, y1 - y0);
      for (let i = 0; i < 30; i++) { const s = v * Math.sqrt(-2 * Math.log(rnd(i + 1) * 0.98 + 0.01)) * 0.75, a = rnd(i + 3) * 2 * PI, X = x0 + 8 + refl(rnd(i + 5) * 900 + s * sc * Math.cos(a) * t, x1 - x0 - 16), Y = y0 + 8 + refl(rnd(i + 7) * 900 + s * sc * Math.sin(a) * t, y1 - y0 - 16);
        circ(g, X, Y, 4.5, heat(cl(s / (2.2 * v), 0, 1))); }
      const gx = W * 0.56, gy = H * 0.2, gw = W * 0.4, gh = H * 0.48, vm = 2500, sig = v / Math.sqrt(3), f = (s) => s * s * Math.exp(-s * s / (2 * sig * sig)), fm = f(Math.SQRT2 * sig);
      g.strokeStyle = "rgba(255,255,255,.3)"; g.lineWidth = 1; g.strokeRect(gx, gy, gw, gh); line(g, Array.from({ length: 81 }, (_, i) => { const s = vm * i / 80; return [gx + gw * s / vm, gy + gh * (1 - 0.9 * f(s) / fm)]; }), C.warm, 2);
      line(g, [[gx + gw * Math.min(v, vm) / vm, gy], [gx + gw * Math.min(v, vm) / vm, gy + gh]], C.good, 1.5, [4, 3]); for (const s of gw > 200 ? [0, 1000, 2000] : [0, 2000]) txt(g, `${s} m/s`, gx + gw * s / vm, gy + gh + 10, C.dim, 11);
      label(g, "share of molecules at each speed", gx + gw / 2, gy - 10, C.dim, fs - 1); label(g, shown(P, "v_rms", nf(v, 4), "m/s"), gx + gw / 2, H * 0.84, C.good, fs); },
    readout: (P) => roTex(P, T`v_{rms} = \sqrt{\frac{3RT}{M}} = \sqrt{\frac{3 \times 8.314 \times ${fmt(P.T)}}{${fmt(P.M / 1000, 4)}}}`, fmt(vrms(P), 1), T`\mathrm{m/s}`) };

  /* ================================================================ energy from burning hydrogen (bond energies) */
  const burnQ = (P) => 2 * P.Eoh - P.Ehh - P.Eoo / 2;
  V["mb-hs-burn"] = {
    params: [par("Ehh", "H–H bond energy", "kJ/mol", 436, 300, 500, 1), par("Eoo", "O=O bond energy", "kJ/mol", 498, 400, 600, 1), par("Eoh", "O–H bond energy", "kJ/mol", 463, 400, 520, 1)],
    ans: burnQ,
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), cy = H * 0.42, s = 13; atom(g, W * 0.1, cy, "H", s); atom(g, W * 0.1 + 22, cy, "H", s); bond(g, W * 0.1, cy, W * 0.1 + 22, cy);
      txt(g, "+ ½", W * 0.25, cy, GIV, 16); atom(g, W * 0.33, cy, "O", s); atom(g, W * 0.33 + 26, cy, "O", s); line(g, [[W * 0.33, cy - 3], [W * 0.33 + 26, cy - 3]], "#ddd", 2); line(g, [[W * 0.33, cy + 3], [W * 0.33 + 26, cy + 3]], "#ddd", 2);
      FS.animKit.arrow(g, W * 0.46, cy, W * 0.58, cy, GIV, 2, 8); water(g, W * 0.7, cy + 6, s, -PI / 2);
      label(g, `break: H–H ${nf(P.Ehh)}, ½ × O=O ${nf(P.Eoo)}`, W * 0.3, H * 0.72, GIV, fs - 1); label(g, `make: 2 × O–H ${nf(P.Eoh)} kJ/mol`, W * 0.72, H * 0.72, GIV, fs - 1); label(g, ask("energy released") + " per mol H₂O", W * 0.5, H * 0.88, ASK, fs); },
    draw(g, W, H, t, P) { bg(g, W, H); const fs = fsz(W), Q = burnQ(P), br = P.Ehh + P.Eoo / 2, mk = 2 * P.Eoh, u = loop(t, 7), s = 12, cy = H * 0.3, cx = W * 0.25;
      const ph = u < 0.4 ? 0 : u < 0.6 ? 1 : 2, sep = ph === 0 ? 0 : ph === 1 ? (u - 0.4) / 0.2 : 1, j = ph === 2 ? cl((u - 0.6) / 0.25, 0, 1) : 0;
      const H1 = [cx - 50 - 30 * sep, cy - 30], H2 = [cx - 28 + 30 * sep * 0.2, cy - 30], O = [cx + 10, cy + 10];
      const Hf1 = [O[0] - 24, O[1] - 18], Hf2 = [O[0] + 24, O[1] - 18], m = (a, b) => [a[0] + (b[0] - a[0]) * j, a[1] + (b[1] - a[1]) * j], h1 = m(H1, Hf1), h2 = m(H2, Hf2);
      if (ph === 0) bond(g, H1[0], H1[1], H2[0], H2[1]); if (ph === 2 && j > 0.8) { bond(g, O[0], O[1], h1[0], h1[1]); bond(g, O[0], O[1], h2[0], h2[1]); }
      atom(g, h1[0], h1[1], "H", s); atom(g, h2[0], h2[1], "H", s); atom(g, O[0], O[1], "O", s);
      if (ph === 2 && j >= 1) for (let k = 0; k < 6; k++) { const q = (t * 0.8 + k / 6) % 1, a = k * PI / 3; circ(g, O[0] + Math.cos(a) * (20 + 40 * q), O[1] + Math.sin(a) * (20 + 40 * q), 3, `rgba(255,179,64,${1 - q})`); }
      label(g, ph === 0 ? "H₂ + ½ O₂" : ph === 1 ? "breaking bonds: energy in" : "making O–H bonds: energy out", cx, H * 0.56, C.dim, fs - 1);
      const bx = W * 0.56, by = H * 0.86, sc = (H * 0.62) / 1100, bw = W * 0.12; g.fillStyle = C.cold; g.fillRect(bx, by - br * sc, bw, br * sc); g.fillStyle = C.warm; g.fillRect(bx + bw * 1.5, by - mk * sc, bw, mk * sc);
      g.fillStyle = "rgba(61,220,132,.5)"; g.fillRect(bx + bw * 1.5, by - mk * sc, bw, Math.max(0, mk - br) * sc); line(g, [[bx - 4, by], [bx + bw * 2.7, by]], LINE, 1.5);
      txt(g, `${nf(br, 3)} in`, bx + bw / 2, by + 12, C.cold, 11); txt(g, `${nf(mk, 3)} out`, bx + bw * 2, by + 12, C.warm, 11);
      label(g, shown(P, "released", nf(Q, 3), "kJ/mol"), W * 0.25, H * 0.82, C.good, fs); },
    readout: (P) => roTex(P, T`Q = 2E_{OH} - E_{HH} - \tfrac12 E_{OO} = 2 \times ${fmt(P.Eoh)} - ${fmt(P.Ehh)} - \tfrac12 \times ${fmt(P.Eoo)}`, fmt(burnQ(P), 0), T`\mathrm{kJ/mol}`) };

  /* ================================================================ molecules in an aspirin tablet */
  const aspN = (P) => P.m / 1000 / P.M * NA;
  V["mb-hs-aspirin"] = {
    params: [par("m", "Mass of aspirin m", "mg", 325, 50, 1000, 5), par("M", "Molar mass M", "g/mol", 180.16, 50, 500, 0.01)],
    ans: aspN,
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), cx = W * 0.25, cy = H * 0.48, r = Math.min(W, H) * 0.18; g.save(); g.translate(cx, cy); g.scale(1, 0.55); circ(g, 0, 0, r, "rgba(240,240,250,.3)", LINE, 2.5); g.restore(); line(g, [[cx - r * 0.8, cy], [cx + r * 0.8, cy]], LINE, 1.5);
      label(g, `tablet: m = ${nf(P.m)} mg aspirin`, cx, cy + r * 0.8, GIV, fs); label(g, `C₉H₈O₄, M = ${nf(P.M, 5)} g/mol`, W * 0.72, H * 0.3, GIV, fs); label(g, "N_A = 6.022×10²³ per mole", W * 0.72, H * 0.42, GIV, fs - 1); label(g, ask("N") + " molecules", W * 0.72, H * 0.64, ASK, fs + 1); },
    draw(g, W, H, t, P) { bg(g, W, H); const fs = fsz(W), N = aspN(P), u = loop(t, 8), z = u * 7, cx = W * 0.3, cy = H * 0.5, r = Math.min(W, H) * 0.32;
      g.save(); g.beginPath(); g.arc(cx, cy, r, 0, 2 * PI); g.clip(); g.fillStyle = "#1a2233"; g.fillRect(cx - r, cy - r, 2 * r, 2 * r);
      if (z < 3) { const sc = 10 ** z; g.save(); g.translate(cx, cy); g.scale(1, 0.55); circ(g, 0, 0, r * 0.6 * sc, "#e9e9f2"); g.restore(); }
      else if (z < 5) { const f = z - 3, n = 14; for (let i = 0; i < n * n; i++) { const x = cx - r + (i % n + 0.5) * 2 * r / n, y = cy - r + (Math.floor(i / n) + 0.5) * 2 * r / n; poly(g, [[x - 6, y - 3], [x, y - 7], [x + 6, y - 3], [x + 6, y + 4], [x, y + 7], [x - 6, y + 4]], `rgba(233,233,242,${0.35 + 0.4 * f})`); } }
      else { const s = 7 + 6 * (z - 5), hx = (i) => [cx + Math.cos(i * PI / 3 + PI / 6) * s * 2.2, cy + Math.sin(i * PI / 3 + PI / 6) * s * 2.2];
        for (let i = 0; i < 6; i++) { const a = hx(i), b = hx(i + 1); bond(g, a[0], a[1], b[0], b[1], 3); } for (let i = 0; i < 6; i++) { const a = hx(i); atom(g, a[0], a[1], "C", s * 0.6); }
        const a0 = hx(0), a1 = hx(5); bond(g, a0[0], a0[1], a0[0] + s * 2, a0[1] + s); atom(g, a0[0] + s * 2, a0[1] + s, "C", s * 0.6); atom(g, a0[0] + s * 3.5, a0[1], "O", s * 0.55); atom(g, a0[0] + s * 2, a0[1] + s * 2.6, "O", s * 0.55);
        bond(g, a1[0], a1[1], a1[0] + s * 2, a1[1] - s); atom(g, a1[0] + s * 2, a1[1] - s, "O", s * 0.55); }
      g.restore(); circ(g, cx, cy, r, null, "#cfd8e3", 3);
      const scale = z < 3 ? `${nf(10 / 10 ** z, 2)} mm across` : z < 5 ? "molecules packed in the crystal" : "one C₉H₈O₄ molecule";
      label(g, `zoom: ${scale}`, cx, cy + r + 18, C.ice, fs - 1);
      label(g, `n = m/M = ${qz(P, nf(P.m / 1000 / P.M, 3))} mol`, W * 0.78, H * 0.34, C.dim, fs - 1); label(g, shown(P, "N", nf(N, 4), "molecules"), W * 0.78, H * 0.56, C.good, fs);
      label(g, `about ${qz(P, nf(N / 8e9, 2))} for every person on Earth`, W * 0.78, H * 0.72, C.dim, fs - 1); },
    readout: (P) => roTex(P, T`N = \frac{m}{M} N_A = \frac{${fmt(P.m / 1000, 4)}}{${fmt(P.M)}} \times 6.022\times10^{23}`, fmt(aspN(P), 3), "") };

  /* ================================================================ O-H bond vibration period */
  const vibT = (P) => { const mu = P.mH * P.mO / (P.mH + P.mO) * U; return 2 * PI * Math.sqrt(mu / P.k) * 1e15; };
  V["mb-uni-vib"] = {
    params: [par("k", "Bond spring constant k", "N/m", 780, 200, 2000, 10), par("mH", "Mass of the light atom m_H", "u", 1.008, 1, 3.1, 0.001), par("mO", "Mass of O m_O", "u", 15.999, 12, 20, 0.001)],
    ans: vibT,
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), cy = H * 0.45, x0 = W * 0.18, x1 = W * 0.5; atom(g, x0, cy, "O", 20); atom(g, x1, cy, "H", 20);
      FS.probVizKit.wavy ? FS.probVizKit.wavy(g, x0 + 20, cy, x1 - 12, cy, GIV, 6, 6) : line(g, [[x0, cy], [x1, cy]], GIV, 2);
      label(g, `m_O = ${nf(P.mO, 5)} u`, x0, cy + 36, GIV, fs - 1); label(g, `m_H = ${nf(P.mH, 4)} u`, x1, cy + 36, GIV, fs - 1); label(g, `spring k = ${nf(P.k)} N/m`, (x0 + x1) / 2, cy - 36, GIV, fs);
      label(g, "1 u = 1.6605×10⁻²⁷ kg", W * 0.76, H * 0.3, GIV, fs - 1); label(g, ask("period T") + " in fs", W * 0.76, H * 0.56, ASK, fs + 1); },
    draw(g, W, H, t, P) { bg(g, W, H); const fs = fsz(W), Tp = vibT(P), sp = 8.927 / Tp, ph = 2 * PI * t * 0.8 * sp, x = Math.sin(ph), cy = H * 0.34, cx = W * 0.32, L0 = W * 0.18, aO = 22 * P.mH / (P.mH + P.mO), aH = 22 * P.mO / (P.mH + P.mO);
      const xo = cx - L0 / 2 - aO * x, xh = cx + L0 / 2 + aH * x; g.strokeStyle = C.ice; g.lineWidth = 2; g.beginPath(); for (let i = 0; i <= 40; i++) { const xx = xo + (xh - xo) * i / 40, yy = cy + (i % 2 ? 7 : -7) * (i > 2 && i < 38 ? 1 : 0); i ? g.lineTo(xx, yy) : g.moveTo(xx, yy); } g.stroke();
      atom(g, xo, cy, "O", 18); atom(g, xh, cy, P.mH > 1.5 ? "N" : "H", 18);
      const gx = W * 0.06, gy = H * 0.58, gw = W * 0.56, gh = H * 0.28, tw = 4 * Tp; g.strokeStyle = "rgba(255,255,255,.3)"; g.lineWidth = 1; g.strokeRect(gx, gy, gw, gh);
      line(g, Array.from({ length: 121 }, (_, i) => [gx + gw * i / 120, gy + gh / 2 - gh * 0.4 * Math.sin(2 * PI * 4 * i / 120)]), C.warm, 2); dimH(g, gx + gw * 0.0625, gx + gw * 0.3125, gy - 8, "T", C.good, fs - 1);
      txt(g, "0", gx, gy + gh + 10, C.dim, 11); txt(g, `${nf(tw, 3)} fs`, gx + gw, gy + gh + 10, C.dim, 11, "right");
      label(g, `μ = ${nf(P.mH * P.mO / (P.mH + P.mO), 4)} u (reduced mass)`, W * 0.8, H * 0.3, C.ice, fs - 1); label(g, `${qz(P, nf(1000 / Tp, 3))}×10¹² vibrations per second`, W * 0.8, H * 0.46, C.dim, fs - 1);
      label(g, shown(P, "T", nf(Tp, 4), "fs"), W * 0.8, H * 0.66, C.good, fs); },
    readout: (P) => roTex(P, T`T = 2\pi\sqrt{\frac{\mu}{k}},\ \mu = \frac{m_H m_O}{m_H + m_O} = ${fmt(P.mH * P.mO / (P.mH + P.mO), 4)}\ \mathrm{u};\quad T = 2\pi\sqrt{\frac{${fmt(P.mH * P.mO / (P.mH + P.mO) * U)}}{${fmt(P.k)}}}`, fmt(vibT(P), 3), T`\mathrm{fs}`) };

  /* ================================================================ Boltzmann share above the barrier */
  const boltz = (P) => Math.exp(-P.Ea * 1e3 / (R * P.T));
  V["mb-uni-boltz"] = {
    params: [par("Ea", "Energy barrier Eₐ", "kJ/mol", 150, 50, 300, 1), par("T", "Temperature T", "K", 2500, 500, 5000, 10)],
    ans: boltz,
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), x0 = W * 0.1, x1 = W * 0.62, y0 = H * 0.18, y1 = H * 0.78, xe = x0 + (x1 - x0) * 0.6; line(g, [[x0, y0], [x0, y1], [x1, y1]], LINE, 1.5);
      line(g, Array.from({ length: 41 }, (_, i) => [x0 + (x1 - x0) * i / 40, y1 - (y1 - y0) * Math.exp(-4 * i / 40)]), GIV, 2); line(g, [[xe, y0], [xe, y1]], ASK, 1.5, [5, 4]);
      label(g, "Eₐ", xe, y0 - 10, ASK, fs); label(g, "energy →", x1, y1 + 16, GIV, fs - 1); label(g, `Eₐ = ${nf(P.Ea)} kJ/mol, T = ${nf(P.T)} K`, W * 0.8, H * 0.3, GIV, fs - 1); label(g, ask("share above Eₐ"), W * 0.8, H * 0.55, ASK, fs + 1); },
    draw(g, W, H, t, P) { bg(g, W, H); const fs = fsz(W), f = boltz(P), RT = R * P.T / 1000, Em = Math.max(P.Ea * 1.4, 6 * RT), x0 = W * 0.08, x1 = W * 0.56, y0 = H * 0.16, y1 = H * 0.8;
      const X = (E) => x0 + (x1 - x0) * E / Em, Y = (p) => y1 - (y1 - y0) * p; g.strokeStyle = "rgba(255,255,255,.3)"; g.lineWidth = 1; g.strokeRect(x0, y0, x1 - x0, y1 - y0);
      const pts = Array.from({ length: 81 }, (_, i) => { const E = Em * i / 80; return [X(E), Y(Math.exp(-E / RT))]; }); line(g, pts, C.ice, 2);
      const tail = pts.filter((p) => p[0] >= X(P.Ea)); if (tail.length) poly(g, [[X(P.Ea), y1], [X(P.Ea), Y(Math.exp(-P.Ea / RT))], ...tail, [x1, y1]], "rgba(255,90,54,.55)");
      line(g, [[X(P.Ea), y0], [X(P.Ea), y1]], C.hot, 1.5, [5, 4]); txt(g, `${nf(P.Ea)} kJ/mol`, X(P.Ea), y1 + 10, C.hot, 11); txt(g, "0", x0, y1 + 10, C.dim, 11);
      const bx = W * 0.64, by = H * 0.14, bw = W * 0.32, bh = H * 0.42; g.strokeStyle = "rgba(255,255,255,.3)"; g.strokeRect(bx, by, bw, bh);
      for (let i = 0; i < 160; i++) { const hot = i < Math.max(f > 1e-7 ? 1 : 0, Math.round(160 * f)), x = bx + 4 + refl(rnd(i) * 500 + t * 30 * (rnd(i + 3) - 0.5), bw - 8), y = by + 4 + refl(rnd(i + 6) * 500 + t * 30 * (rnd(i + 2) - 0.5), bh - 8);
        circ(g, x, y, hot ? 4 : 2.2, hot ? C.hot : "rgba(127,231,255,.6)"); }
      label(g, "red: enough energy to react", bx + bw / 2, by + bh + 16, C.dim, fs - 1);
      label(g, `RT = ${nf(RT, 3)} kJ/mol`, (x0 + x1) / 2, y0 - 10, C.dim, fs - 1); label(g, shown(P, "f", nf(f, 4), ""), bx + bw / 2, H * 0.78, C.good, fs); label(g, `1 in ${qz(P, nf(1 / f, 3))}`, bx + bw / 2, H * 0.9, C.dim, fs - 1); },
    readout: (P) => roTex(P, T`f = e^{-E_a/(RT)} = \exp\!\left(-\frac{${fmt(P.Ea * 1e3)}}{8.314 \times ${fmt(P.T)}}\right)`, fmt(boltz(P), 3), "") };

  /* ================================================================ half-life of H2O2 at high temperature */
  const hlK = (P) => P.A * 1e13 * Math.exp(-P.Ea * 1e3 / (R * P.T)), hlT = (P) => Math.log(2) / hlK(P) * 1e12;
  V["mb-uni-halflife"] = {
    params: [par("A", "Pre-exponential factor A (×10¹³)", "1/s", 1, 0.1, 10, 0.1), par("Ea", "Activation energy Eₐ", "kJ/mol", 200, 100, 250, 1), par("T", "Temperature T", "K", 4000, 2500, 6000, 50)],
    ans: hlT,
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), cy = H * 0.42, s = 13, x = W * 0.16; atom(g, x, cy - 18, "H", s); atom(g, x + 14, cy, "O", s); atom(g, x + 44, cy, "O", s); atom(g, x + 58, cy + 18, "H", s);
      bond(g, x + 14, cy, x + 44, cy); line(g, [[x + 29, cy - 16], [x + 29, cy + 16]], ASK, 2, [3, 3]); FS.animKit.arrow(g, W * 0.36, cy, W * 0.46, cy, GIV, 2, 8);
      atom(g, W * 0.52, cy - 10, "O", s); atom(g, W * 0.52 - 10, cy - 26, "H", s); atom(g, W * 0.62, cy + 10, "O", s); atom(g, W * 0.62 + 10, cy + 26, "H", s); label(g, "H₂O₂ → 2 OH", W * 0.35, H * 0.72, GIV, fs);
      label(g, `A = ${nf(P.A)}×10¹³ s⁻¹, Eₐ = ${nf(P.Ea)} kJ/mol`, W * 0.5, H * 0.12, GIV, fs - 1); label(g, `T = ${nf(P.T)} K`, W * 0.82, H * 0.36, GIV, fs); label(g, ask("t½") + " in ps", W * 0.82, H * 0.6, ASK, fs + 1); },
    draw(g, W, H, t, P) { bg(g, W, H); const fs = fsz(W), th = hlT(P), tm = 3 * th, u = loop(t, 8), tt = u * tm, n = 48, s = 6, x0 = W * 0.04, x1 = W * 0.5, y0 = H * 0.12, y1 = H * 0.86;
      g.strokeStyle = "rgba(255,255,255,.3)"; g.lineWidth = 1.5; g.strokeRect(x0, y0, x1 - x0, y1 - y0); let alive = 0;
      for (let i = 0; i < n; i++) { const life = -th / Math.LN2 * Math.log(1 - rnd(i + 17) * 0.999), cx = x0 + 14 + (x1 - x0 - 28) * ((i % 8) + 0.5) / 8, cy = y0 + 14 + (y1 - y0 - 28) * (Math.floor(i / 8) + 0.5) / 6;
        if (tt < life) { alive++; bond(g, cx - 5, cy, cx + 5, cy, 2); atom(g, cx - 5, cy, "O", s); atom(g, cx + 5, cy, "O", s); }
        else { const d = Math.min(1, (tt - life) / th) * 8; atom(g, cx - 6 - d, cy - d * 0.6, "O", s); atom(g, cx + 6 + d, cy + d * 0.6, "O", s); } }
      graph(g, W * 0.58, H * 0.16, W * 0.38, H * 0.4, (q) => Math.exp(-Math.LN2 * q * 3) * 2 - 1, 0, 1, u, C.warm, "H₂O₂ left vs time");
      txt(g, "0", W * 0.58, H * 0.6, C.dim, 11); txt(g, `${nf(tm, 3)} ps`, W * 0.96, H * 0.6, C.dim, 11, "right");
      label(g, `clock ${nf(tt, 3)} ps: ${alive} of ${n} left`, W * 0.77, H * 0.7, C.ice, fs - 1); label(g, shown(P, "t½", nf(th, 4), "ps"), W * 0.77, H * 0.86, C.good, fs); },
    readout: (P) => roTex(P, T`k = A e^{-E_a/(RT)} = ${fmt(P.A * 1e13)}\, e^{-${fmt(P.Ea * 1e3)}/(8.314 \times ${fmt(P.T)})} = ${fmt(hlK(P))}\ \mathrm{s^{-1}};\quad t_{1/2} = \frac{\ln 2}{k}`, fmt(hlT(P), 3), T`\mathrm{ps}`) };

  /* ================================================================ box size for N water molecules */
  const boxL = (P) => Math.cbrt(P.N * P.M / (P.rho * NA)) * 1e7;   // cm -> nm
  V["mb-uni-box"] = {
    params: [par("N", "Number of water molecules N", "", 36, 8, 500, 1), par("rho", "Density ρ", "g/cm³", 0.99, 0.9, 1.05, 0.01), par("M", "Molar mass M", "g/mol", 18.015, 18, 20.03, 0.005)],
    ans: boxL,
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), x0 = W * 0.12, y0 = H * 0.24, s = Math.min(W * 0.34, H * 0.5), o = s * 0.3;
      poly(g, [[x0, y0 + o], [x0 + s, y0 + o], [x0 + s, y0 + o + s], [x0, y0 + o + s]], "rgba(80,160,255,.12)", LINE, 2); line(g, [[x0, y0 + o], [x0 + o, y0], [x0 + o + s, y0], [x0 + s, y0 + o]], LINE, 2); line(g, [[x0 + o + s, y0], [x0 + o + s, y0 + s], [x0 + s, y0 + o + s]], LINE, 2);
      for (let i = 0; i < 7; i++) water(g, x0 + 20 + (s - 40) * rnd(i), y0 + o + 20 + (s - 40) * rnd(i + 4), 5, rnd(i + 8) * 6);
      dimH(g, x0, x0 + s, y0 + o + s + 18, ask("L"), ASK, fs); label(g, `N = ${nf(P.N)} H₂O`, W * 0.76, H * 0.24, GIV, fs); label(g, `ρ = ${nf(P.rho)} g/cm³`, W * 0.76, H * 0.36, GIV, fs); label(g, `M = ${nf(P.M, 5)} g/mol`, W * 0.76, H * 0.48, GIV, fs); },
    draw(g, W, H, t, P) { bg(g, W, H); const fs = fsz(W), L = boxL(P), s = Math.min(W * 0.36, H * 0.6), x0 = W * 0.06 + s * 0.22, y0 = H * 0.14, n = Math.min(P.N, 140), ms = cl(s / Math.cbrt(P.N) * 0.18, 2.5, 9);
      g.save(); g.beginPath(); g.rect(x0 - s * 0.22, y0 - Math.min(s * 0.22, y0 - 4), s * 1.44, s + 2 * Math.min(s * 0.22, y0 - 4)); g.clip(); g.globalAlpha = 0.22;
      for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) for (let i = 0; i < n; i++) { const x = x0 + dx * s + ms * 1.6 + refl(rnd(i) * 300 + t * 9 * (rnd(i + 3) - 0.5), s - ms * 3.2), y = y0 + dy * s + ms * 1.6 + refl(rnd(i + 6) * 300 + t * 9 * (rnd(i + 2) - 0.5), s - ms * 3.2); water(g, x, y, ms, rnd(i + 8) * 6 + t * (rnd(i + 1) - 0.5) * 2); }
      g.restore(); g.fillStyle = "rgba(14,22,40,.94)"; g.fillRect(x0, y0, s, s); g.fillStyle = "rgba(80,160,255,.1)"; g.fillRect(x0, y0, s, s);
      for (let i = 0; i < n; i++) { const x = x0 + ms * 1.6 + refl(rnd(i) * 300 + t * 9 * (rnd(i + 3) - 0.5), s - ms * 3.2), y = y0 + ms * 1.6 + refl(rnd(i + 6) * 300 + t * 9 * (rnd(i + 2) - 0.5), s - ms * 3.2); water(g, x, y, ms, rnd(i + 8) * 6 + t * (rnd(i + 1) - 0.5) * 2); }
      g.strokeStyle = "#cfd8e3"; g.lineWidth = 2.5; g.strokeRect(x0, y0, s, s); dimH(g, x0, x0 + s, y0 + s + 18, "L", C.good, fs);
      label(g, "faded copies: the periodic images", x0 + s / 2, y0 - 8 < 14 ? y0 + s + 40 : y0 - 8, C.dim, fs - 1);
      label(g, `V = N M / (ρ N_A) = ${qz(P, nf(L ** 3, 4))} nm³`, W * 0.78, H * 0.34, C.ice, fs - 1); label(g, shown(P, "L", nf(L, 4), "nm"), W * 0.78, H * 0.52, C.good, fs);
      label(g, `${nf(P.N)} molecules${P.N > n ? ` (${n} drawn)` : ""}`, W * 0.78, H * 0.7, C.dim, fs - 1); },
    readout: (P) => roTex(P, T`L = \left(\frac{N M}{\rho N_A}\right)^{1/3} = \left(\frac{${fmt(P.N)} \times ${fmt(P.M, 3)}}{${fmt(P.rho)} \times 6.022\times10^{23}}\ \mathrm{cm^3}\right)^{1/3}`, fmt(boxL(P), 4), T`\mathrm{nm}`) };

  FS.probVizRegister();
})(FS);
