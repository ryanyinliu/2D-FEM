/* Copyright (c) 2026 Ryan Liu. All rights reserved. Multiphysics Studio Student - proprietary; see LICENSE.md.
   Copying, redistributing or reselling this file or the app is prohibited without written permission. */
/* probviz-em.js - the magnet and supersonic problems' figures and live views (see probviz.js). The wire and the
   gapped core are finite-element magnetostatics results and the wedge is a 2D Euler solution (lessonsim.js studies);
   the others draw the problem's own set-up moving by its own formula. */
(function (FS) {
  "use strict";
  if (!FS.probVizKit) return;
  const K = FS.animKit, { C, bg, arrow, label, graph, fmt, nf, qz, rnd, T, betaOf, nuPM, machFromNu, areaRatio } = K,
    { V, par, fsz, bp, line, poly, circ, dimH, dimV, hatchBox, ground, wallV, force, curlArrow, ask, shown, roTex, parts, vis, gauge, txt, GIV, ASK, LINE } = FS.probVizKit;
  const PI = Math.PI, D2R = PI / 180, MU0 = 4e-7 * PI, GAM = 1.4, cl = (x, a, b) => Math.max(a, Math.min(b, x));
  const muTex = T`4\pi\times10^{-7}`;

  // small helpers: a coil seen side-on (turns as ellipses), field lines through it, a dot / cross for "out of" / "into" the screen
  const coil = (g, x0, x1, cy, r, n, col, t) => { g.lineWidth = 2; for (let i = 0; i < n; i++) { const x = x0 + (x1 - x0) * (i + 0.5) / n;
    g.strokeStyle = col; g.beginPath(); g.ellipse(x, cy, r * 0.22, r, 0, -PI / 2, PI / 2); g.stroke(); g.strokeStyle = "rgba(255,179,64,.35)"; g.beginPath(); g.ellipse(x, cy, r * 0.22, r, 0, PI / 2, 3 * PI / 2); g.stroke(); } };
  const dotOut = (g, x, y, r, col) => { circ(g, x, y, r, null, col, 1.5); circ(g, x, y, r * 0.3, col); };
  const crossIn = (g, x, y, r, col) => { circ(g, x, y, r, null, col, 1.5); line(g, [[x - r * 0.6, y - r * 0.6], [x + r * 0.6, y + r * 0.6]], col, 1.5); line(g, [[x + r * 0.6, y - r * 0.6], [x - r * 0.6, y + r * 0.6]], col, 1.5); };
  const field = "rgba(127,231,255,.75)";

  /* ================================================================ magnets */
  // MRI scanner: a superconducting solenoid seen in section, a patient on the table through the bore
  const mriI = (P) => P.B / (MU0 * P.n);
  const mriSec = (g, W, H, slide, P, fs, live, t) => { const cx = W * 0.47, cy = H * 0.5, L = W * 0.46, R = H * 0.3, wall = H * 0.1, x0 = cx - L / 2, x1 = cx + L / 2;
    for (const s of [-1, 1]) { const y0 = cy + s * R, y1 = y0 + s * wall; poly(g, [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], "rgba(190,205,225,.22)", LINE, 2);
      const nt = 12; for (let i = 0; i < nt; i++) { const x = x0 + L * (i + 0.5) / nt, y = (y0 + y1) / 2; (s < 0 ? dotOut : crossIn)(g, x, y, Math.min(5, L / nt * 0.3), live ? `rgba(255,179,64,${0.6 + 0.4 * Math.sin(t * 6 + i)})` : C.warm); } }
    const tx = W * 0.04 + slide * L * 0.55, ty = cy + R * 0.32; poly(g, [[W * 0.03, ty], [W * 0.03 + L * 1.05, ty], [W * 0.03 + L * 1.05, ty + 6], [W * 0.03, ty + 6]], "rgba(214,230,255,.35)");
    circ(g, tx + 16, ty - 11, 10, "rgba(255,210,170,.6)"); g.fillStyle = "rgba(120,170,255,.45)"; g.beginPath(); g.ellipse(tx + 16 + L * 0.27, ty - 9, L * 0.25, 10, 0, 0, 2 * PI); g.fill();
    return { cx, cy, L, R, x0, x1 }; };
  V["m-hs-mri"] = {
    params: [par("B", "Field wanted B", "T", 1.5, 0.5, 3, 0.1), par("n", "Turns per metre n", "1/m", 2000, 500, 4000, 50)],
    ans: mriI,
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), m = mriSec(g, W, H, 0.55, P, fs, false, 0);
      for (const dy of [-0.55, 0, 0.55]) if (dy) arrow(g, m.x0 - 30, m.cy + dy * m.R, m.x1 + 30, m.cy + dy * m.R, field, 1.5, 8);
      label(g, `B = ${nf(P.B)} T along the bore`, m.cx, m.cy - m.R * 0.55 - 14, GIV, fs); dimH(g, m.x0, m.x0 + m.L * 3 / 12, m.cy - m.R - H * 0.14, `n = ${nf(P.n)} turns per metre`, GIV, fs);
      label(g, "superconducting coil (cut through)", m.x1 + 10, m.cy + m.R + H * 0.05, GIV, fs - 1, "left"); label(g, ask("I") + " in the coil", W * 0.84, H * 0.2, ASK, fs); label(g, "μ₀ = 4π×10⁻⁷ T·m/A", W * 0.84, H * 0.93, GIV, fs - 1); },
    draw(g, W, H, t, P) { bg(g, W, H); const fs = fsz(W), I = mriI(P), slide = 0.5 + 0.45 * Math.sin(t * 0.5), m = mriSec(g, W, H, slide, P, fs, true, t), nl = Math.round(3 + 5 * vis(P.B, 0.5, 3));
      for (let k = 0; k < nl; k++) { const dy = ((k + 0.5) / nl * 1.7 - 0.85) * m.R; line(g, [[m.x0 - 30, m.cy + dy], [m.x1 + 30, m.cy + dy]], "rgba(127,231,255,.2)", 1);
        parts(g, 4, t, 0.2 + 0.25 * P.B, (u) => [m.x0 - 30 + (m.L + 60) * ((u + k * 0.37) % 1), m.cy + dy], field, 2.4); }
      label(g, `B = ${nf(P.B)} T  (about ${nf(P.B / 5e-5, 2)} × Earth's field)`, m.cx, H * 0.06, C.ice, fs); label(g, `n = ${nf(P.n)} turns/m`, 10, H * 0.94, C.ice, fs - 1, "left");
      label(g, shown(P, "I", nf(I, 4), "A") + " round every turn", W * 0.7, H * 0.94, C.warm, fs); },
    readout: (P) => roTex(P, T`I = \frac{B}{\mu_0 n} = \frac{${fmt(P.B)}}{${muTex} \times ${fmt(P.n)}}`, fmt(mriI(P), 4), T`\mathrm{A}`) };

  V["m-hs-wireforce"] = {
    params: [par("L", "Length in the field L", "m", 0.2, 0.05, 0.5, 0.01), par("B", "Field B", "T", 0.5, 0.05, 1.5, 0.05), par("I", "Current I", "A", 3, 0.5, 10, 0.5), par("th", "Angle θ", "°", 90, 0, 90, 5)],
    ans: (P) => P.B * P.I * P.L * Math.sin(P.th * D2R),
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), cx = W * 0.45, cy = H * 0.5, R = Math.min(W * 0.3, H * 0.36);
      poly(g, [[cx - R, cy - R], [cx + R, cy - R], [cx + R, cy + R], [cx - R, cy + R]], "rgba(127,231,255,.06)", "rgba(127,231,255,.4)", 1);
      for (let k = 0; k < 5; k++) arrow(g, cx - R + 6, cy - R + (k + 0.5) * 2 * R / 5, cx + R - 6, cy - R + (k + 0.5) * 2 * R / 5, "rgba(127,231,255,.45)", 1.2, 7);
      const a = -P.th * D2R, Lp = R * 0.9; line(g, [[cx - Lp * Math.cos(a), cy - Lp * Math.sin(a)], [cx + Lp * Math.cos(a), cy + Lp * Math.sin(a)]], C.warm, 4);
      arrow(g, cx + Lp * 0.5 * Math.cos(a), cy + Lp * 0.5 * Math.sin(a), cx + Lp * 0.8 * Math.cos(a), cy + Lp * 0.8 * Math.sin(a), "#fff", 2, 9);
      label(g, `B = ${nf(P.B)} T`, cx + R + 10, cy - R + 8, GIV, fs, "left"); label(g, `I = ${nf(P.I)} A`, cx + R + 10, cy + R * 0.1, GIV, fs, "left"); label(g, `L = ${nf(P.L)} m`, cx + R + 10, cy + R * 0.1 + fs + 10, GIV, fs, "left");
      label(g, `θ = ${nf(P.th)}°`, cx + 30, cy + 18, GIV, fs, "left"); dotOut(g, cx - R * 0.5, cy + R * 0.6, 9, ASK); label(g, ask("F") + " (out of the screen)", cx - R * 0.5, cy + R + 16, ASK, fs); },
    draw(g, W, H, t, P) { bg(g, W, H); const fs = fsz(W), F = P.B * P.I * P.L * Math.sin(P.th * D2R), cx = W * 0.4, cy = H * 0.5, R = Math.min(W * 0.28, H * 0.34);
      const nb = Math.round(2 + 8 * vis(P.B, 0.05, 1.5)); for (let k = 0; k < nb; k++) { const y = cy - R + (k + 0.5) * 2 * R / nb; line(g, [[cx - R, y], [cx + R, y]], "rgba(127,231,255,.25)", 1); parts(g, 2, t, 0.25, (u) => [cx - R + 2 * R * u, y], field, 2); }
      const a = -P.th * D2R, Lp = R * (0.4 + 0.6 * P.L / 0.5), lift = Math.sin(t * 2.5) * 0.5 + 0.5;
      g.save(); g.translate(cx, cy); g.scale(1 + 0.08 * lift * F / 1.5, 1 + 0.08 * lift * F / 1.5); line(g, [[-Lp * Math.cos(a), -Lp * Math.sin(a)], [Lp * Math.cos(a), Lp * Math.sin(a)]], C.warm, 5); g.restore();
      parts(g, 8, t, 0.2 + P.I * 0.06, (u) => [cx + (2 * u - 1) * Lp * Math.cos(a), cy + (2 * u - 1) * Lp * Math.sin(a)], "#ffe08a", 2.2);
      const rr = 5 + 14 * cl(F / 1.5, 0, 1); dotOut(g, cx, cy, rr, C.hot); label(g, "force points out of the screen (wire lifts toward you)", cx, cy + R + 22, C.dim, fs - 1);
      gauge(g, W * 0.84, H * 0.45, Math.min(W * 0.1, 46), F / 1.5, C.hot, shown(P, "F", nf(F), "N"), fs);
      label(g, `B = ${nf(P.B)} T, I = ${nf(P.I)} A, L = ${nf(P.L)} m, θ = ${nf(P.th)}°`, 10, H * 0.07, C.ice, fs - 1, "left"); },
    readout: (P) => roTex(P, T`F = B I L \sin\theta = ${fmt(P.B)} \times ${fmt(P.I)} \times ${fmt(P.L)} \times \sin ${fmt(P.th, 0)}^\circ`, fmt(P.B * P.I * P.L * Math.sin(P.th * D2R), 3), T`\mathrm{N}`) };

  // compass on a desk right above a welding cable running north-south along the floor (top view + side inset)
  const BE = 20e-6, cmpB = (P) => 2e-7 * P.I / P.h, cmpPhi = (P) => Math.atan(cmpB(P) / BE) / D2R;
  const compass = (g, x, y, r, ang, fs) => { circ(g, x, y, r, "rgba(20,30,50,.9)", LINE, 2); for (let i = 0; i < 16; i++) { const a = i * PI / 8; line(g, [[x + Math.sin(a) * r * 0.86, y - Math.cos(a) * r * 0.86], [x + Math.sin(a) * r * 0.96, y - Math.cos(a) * r * 0.96]], "rgba(255,255,255,.4)", 1); }
    label(g, "N", x, y - r - 10, C.dim, fs - 1); const s = Math.sin(ang), c = Math.cos(ang); poly(g, [[x + s * r * 0.8, y - c * r * 0.8], [x + c * r * 0.1, y + s * r * 0.1], [x - c * r * 0.1, y - s * r * 0.1]], "#ff5a36");
    poly(g, [[x - s * r * 0.8, y + c * r * 0.8], [x + c * r * 0.1, y + s * r * 0.1], [x - c * r * 0.1, y - s * r * 0.1]], "#dfe8f5"); circ(g, x, y, 3, "#fff"); };
  const cmpScene = (g, W, H, ang, P, fs) => { const cx = W * 0.38, cy = H * 0.5, r = Math.min(W, H) * 0.2;
    g.fillStyle = "rgba(255,179,64,.18)"; g.fillRect(cx - 7, H * 0.04, 14, H * 0.92); line(g, [[cx, H * 0.04], [cx, H * 0.96]], C.warm, 2, [10, 6]); arrow(g, cx + 14, H * 0.3, cx + 14, H * 0.12, C.warm, 2, 8);
    label(g, `I = ${nf(P.I)} A (cable on the floor)`, cx + 20, H * 0.2, C.warm, fs - 1, "left"); compass(g, cx, cy, r, ang, fs);
    const ix = W * 0.74, iy = H * 0.62, s = H * 0.28 / Math.max(P.h, 0.3); line(g, [[ix - 60, iy], [ix + 60, iy]], LINE, 2); hatchBox(g, ix - 60, iy, ix + 60, iy + 8); crossIn(g, ix, iy - 6, 5, C.warm);
    line(g, [[ix - 40, iy - 6 - P.h * s], [ix + 40, iy - 6 - P.h * s]], "rgba(220,180,120,.8)", 4); circ(g, ix, iy - 12 - P.h * s, 6, "rgba(20,30,50,.9)", LINE, 1.5); dimV(g, ix + 50, iy - 6 - P.h * s, iy - 6, `h = ${nf(P.h)} m`, GIV, fs - 1);
    label(g, "side view (looking north)", ix, iy + 22, C.dim, fs - 1); return { cx, cy, r }; };
  V["m-hs-compass"] = {
    params: [par("I", "Welding current I", "A", 100, 5, 300, 5), par("h", "Height of the desk above the cable h", "m", 0.4, 0.1, 1, 0.05)],
    ans: cmpPhi,
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), m = cmpScene(g, W, H, 0, P, fs); arrow(g, m.cx - m.r - 40, m.cy + m.r * 0.6, m.cx - m.r - 40, m.cy - m.r * 0.6, field, 2, 8);
      label(g, "Earth: 20 μT north", m.cx - m.r - 44, m.cy + m.r * 0.8, GIV, fs - 1, "right"); label(g, ask("φ") + " (needle swing)", m.cx, m.cy + m.r + 22, ASK, fs); label(g, "μ₀ = 4π×10⁻⁷ T·m/A", W * 0.78, H * 0.93, GIV, fs - 1); },
    draw(g, W, H, t, P) { bg(g, W, H); const fs = fsz(W), cyc = 9, tt = t % cyc, on = tt < 5.5, phi = cmpPhi(P) * D2R, tau = on ? tt : tt - 5.5, from = on ? 0 : phi, to = on ? phi : 0, ang = to + (from - to) * Math.exp(-tau * 1.2) * Math.cos(tau * 5);
      const m = cmpScene(g, W, H, ang, P, fs); label(g, on ? "welder ON" : "welder off", 10, H * 0.06, on ? C.warm : C.dim, fs, "left");
      if (on) { arrow(g, m.cx, m.cy + m.r + 18, m.cx + Math.min(m.r, 12 + m.r * cmpB(P) / BE / 4), m.cy + m.r + 18, field, 2, 7); label(g, `cable's field ${nf(cmpB(P) * 1e6, 3)} μT east`, m.cx, m.cy + m.r + 34, field, fs - 1); }
      label(g, shown(P, "φ", nf(cmpPhi(P), 3), "°") + " from north", W * 0.74, H * 0.1, C.warm, fs); },
    readout: (P) => roTex(P, T`B_w = \frac{\mu_0 I}{2\pi h} = ${fmt(cmpB(P) * 1e6, 3)}\ \mu\mathrm{T};\ \varphi = \arctan\frac{B_w}{B_E}`, fmt(cmpPhi(P), 3), T`^\circ`) };

  V["m-hs-dipole"] = {
    params: [par("r1", "First distance r₁", "cm", 2, 1, 5, 0.1), par("r2", "Second distance r₂", "cm", 4, 1, 10, 0.1), par("B1", "Field at r₁, B₁", "mT", 40, 1, 200, 1)],
    ans: (P) => P.B1 * (P.r1 / P.r2) ** 3,
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), y = H * 0.5, x0 = W * 0.08, mw = W * 0.18, sc = (W * 0.62) / 10;
      poly(g, [[x0, y - 16], [x0 + mw / 2, y - 16], [x0 + mw / 2, y + 16], [x0, y + 16]], "rgba(51,181,255,.5)", LINE); poly(g, [[x0 + mw / 2, y - 16], [x0 + mw, y - 16], [x0 + mw, y + 16], [x0 + mw / 2, y + 16]], "rgba(255,90,54,.5)", LINE);
      label(g, "S", x0 + mw / 4, y, "#fff", fs); label(g, "N", x0 + mw * 0.75, y, "#fff", fs); const xe = x0 + mw; line(g, [[xe, y], [W * 0.95, y]], "rgba(214,230,255,.4)", 1, [5, 4]);
      const x1 = xe + P.r1 * sc, x2 = xe + P.r2 * sc; circ(g, x1, y, 5, GIV); circ(g, x2, y, 5, ASK);
      dimH(g, xe, x1, y + 26, `r₁ = ${nf(P.r1)} cm`, GIV, fs, true); dimH(g, xe, x2, y + 58, `r₂ = ${nf(P.r2)} cm`, GIV, fs, true);
      label(g, `B₁ = ${nf(P.B1)} mT`, x1, y - 24, GIV, fs); label(g, ask("B₂"), x2, y - 24, ASK, fs); label(g, "far from a magnet the field falls as 1/r³", W / 2, H * 0.12, GIV, fs - 1); },
    draw(g, W, H, t, P) { bg(g, W, H); const fs = fsz(W), y = H * 0.42, x0 = W * 0.05, mw = W * 0.14, xe = x0 + mw, sc = (W * 0.5) / 10, B2 = P.B1 * (P.r1 / P.r2) ** 3;
      g.fillStyle = "rgba(51,181,255,.6)"; g.fillRect(x0, y - 14, mw / 2, 28); g.fillStyle = "rgba(255,90,54,.6)"; g.fillRect(x0 + mw / 2, y - 14, mw / 2, 28);
      for (let k = 1; k <= 4; k++) { g.strokeStyle = `rgba(127,231,255,${0.5 / k})`; g.lineWidth = 1.5; g.beginPath(); g.ellipse(x0 + mw / 2, y, mw * 0.5 + k * 18, 14 + k * 16, 0, 0, 2 * PI); g.stroke(); }
      const x1 = xe + P.r1 * sc, x2 = xe + P.r2 * sc, cb = (B, x, col, s) => { const L = 10 + 60 * cl(B / P.B1, 0.02, 1); arrow(g, x, y, x + L, y, col, 3, 9); circ(g, x, y, 4, "#fff"); label(g, s, x, y + 24, col, fs); };
      cb(P.B1, x1, C.ice, `B₁ = ${nf(P.B1)} mT`); cb(B2, x2, C.warm, shown(P, "B₂", nf(B2, 3), "mT"));
      // a probe that walks out from the magnet, its field dropping as 1/r³
      const rp = P.r1 + (Math.max(P.r2, P.r1 + 1) - P.r1 + 1) * ((t * 0.15) % 1), xp = xe + rp * sc; circ(g, xp, y + 50, 5, C.good); label(g, `${nf(P.B1 * (P.r1 / rp) ** 3, 3)} mT`, xp, y + 66, C.good, fs - 1);
      if (W >= 340) graph(g, W * 0.62, H * 0.66, W * 0.32, H * 0.22, (s) => 0.9 * (P.r1 / s) ** 3 * 2 - 0.9, P.r1, Math.max(P.r2, P.r1 + 1) + 1, rp, C.warm, "B against r (falls as 1/r³)");
      label(g, `doubling r divides B by ${nf((2) ** 3)}`, W * 0.3, H * 0.9, C.dim, fs - 1); },
    readout: (P) => roTex(P, T`B_2 = B_1 \left(\frac{r_1}{r_2}\right)^3 = ${fmt(P.B1)} \times \left(\frac{${fmt(P.r1)}}{${fmt(P.r2)}}\right)^3`, fmt(P.B1 * (P.r1 / P.r2) ** 3, 3), T`\mathrm{mT}`) };

  V["m-hs-transformer"] = {
    params: [par("Vp", "Primary voltage V_p", "V", 230, 50, 400, 5), par("Np", "Primary turns N_p", "", 1000, 100, 3000, 10), par("Ns", "Secondary turns N_s", "", 50, 5, 1000, 5)],
    ans: (P) => P.Vp * P.Ns / P.Np,
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), cx = W * 0.5, cy = H * 0.5, w = W * 0.32, h = H * 0.5, th = Math.min(w, h) * 0.18;
      poly(g, [[cx - w / 2, cy - h / 2], [cx + w / 2, cy - h / 2], [cx + w / 2, cy + h / 2], [cx - w / 2, cy + h / 2]], "rgba(160,190,230,.18)", LINE, 2);
      poly(g, [[cx - w / 2 + th, cy - h / 2 + th], [cx + w / 2 - th, cy - h / 2 + th], [cx + w / 2 - th, cy + h / 2 - th], [cx - w / 2 + th, cy + h / 2 - th]], "#0b1a33", LINE, 2);
      for (let i = 0; i < 9; i++) { const y = cy - h * 0.3 + h * 0.6 * i / 8; line(g, [[cx - w / 2 - 6, y], [cx - w / 2 + th + 6, y]], C.warm, 2.5); }
      for (let i = 0; i < 4; i++) { const y = cy - h * 0.15 + h * 0.3 * i / 3; line(g, [[cx + w / 2 - th - 6, y], [cx + w / 2 + 6, y]], C.cold, 2.5); }
      label(g, `V_p = ${nf(P.Vp)} V`, cx - w / 2 - 50, cy, GIV, fs); label(g, `N_p = ${nf(P.Np)}`, cx - w / 2, cy + h / 2 + 18, GIV, fs); label(g, `N_s = ${nf(P.Ns)}`, cx + w / 2, cy + h / 2 + 18, GIV, fs);
      label(g, ask("V_s"), cx + w / 2 + 50, cy, ASK, fs); label(g, "steel core", cx, cy - h / 2 - 14, GIV, fs - 1); },
    draw(g, W, H, t, P) { bg(g, W, H); const fs = fsz(W), Vs = P.Vp * P.Ns / P.Np, cx = W * 0.42, cy = H * 0.45, w = W * 0.3, h = H * 0.5, th = Math.min(w, h) * 0.18, ph = t * 2 * PI * 0.6;
      g.fillStyle = "rgba(160,170,185,.55)"; g.fillRect(cx - w / 2, cy - h / 2, w, h); g.fillStyle = "#0a1220"; g.fillRect(cx - w / 2 + th, cy - h / 2 + th, w - 2 * th, h - 2 * th);
      const np = Math.round(4 + 14 * vis(P.Np, 100, 3000)), ns = Math.round(2 + 14 * vis(P.Ns, 5, 1000));
      for (let i = 0; i < np; i++) { const y = cy - h * 0.35 + h * 0.7 * i / Math.max(1, np - 1); line(g, [[cx - w / 2 - 6, y], [cx - w / 2 + th + 6, y]], C.warm, 2.2); }
      for (let i = 0; i < ns; i++) { const y = cy - h * 0.35 + h * 0.7 * i / Math.max(1, ns - 1); line(g, [[cx + w / 2 - th - 6, y], [cx + w / 2 + 6, y]], C.cold, 2.2); }
      const s = Math.sin(ph); parts(g, 14, t, 0.3 * Math.sign(s || 1), (u) => { const p = u * 4, q = p % 1, side = Math.floor(p), ix = cx - w / 2 + th / 2, iy = cy - h / 2 + th / 2, iw = w - th, ih = h - th;
        return side === 0 ? [ix + iw * q, iy] : side === 1 ? [ix + iw, iy + ih * q] : side === 2 ? [ix + iw * (1 - q), iy + ih] : [ix, iy + ih * (1 - q)]; }, `rgba(127,231,255,${0.3 + 0.6 * Math.abs(s)})`, 2.5);
      if (W >= 340) { graph(g, W * 0.72, H * 0.14, W * 0.24, H * 0.2, (x) => Math.sin(x * 2 * PI), 0, 2, (t * 0.6) % 2, C.warm, `primary ${nf(P.Vp)} V`);
        graph(g, W * 0.72, H * 0.56, W * 0.24, H * 0.2, (x) => Math.sin(x * 2 * PI) * cl(Vs / P.Vp, 0.05, 1), 0, 2, (t * 0.6) % 2, C.cold, P._quiz ? "secondary ? V" : `secondary ${nf(Vs, 3)} V`); }
      label(g, `N_p = ${nf(P.Np)}, N_s = ${nf(P.Ns)}`, 10, H * 0.07, C.ice, fs, "left"); label(g, shown(P, "V_s", nf(Vs, 3), "V"), cx, H * 0.88, C.cold, fs); },
    readout: (P) => roTex(P, T`V_s = V_p \frac{N_s}{N_p} = ${fmt(P.Vp)} \times \frac{${fmt(P.Ns)}}{${fmt(P.Np)}}`, fmt(P.Vp * P.Ns / P.Np, 3), T`\mathrm{V}`) };

  // wireless charging: a flat coil in the pad and another in the phone; the pad's field rises and falls
  const chgE = (P) => 4 * P.N * P.B * 1e-3 * PI * 0.02 * 0.02 * P.f * 1e3;
  const chgScene = (g, W, H, ph, P, fs, live) => { const cx = W * 0.33, yp = H * 0.68, w = W * 0.46; poly(g, [[cx - w / 2, yp], [cx + w / 2, yp], [cx + w / 2 - 10, yp + H * 0.1], [cx - w / 2 + 10, yp + H * 0.1]], "rgba(60,70,90,.8)", LINE, 1.5); label(g, "charging pad", cx, yp + H * 0.15, GIV, fs - 1);
    const yph = yp - H * 0.12; poly(g, [[cx - w * 0.38, yph], [cx + w * 0.38, yph], [cx + w * 0.38, yph - H * 0.06], [cx - w * 0.38, yph - H * 0.06]], "rgba(30,34,44,.95)", LINE, 1.5); label(g, "phone", cx + w * 0.3, yph - H * 0.1, GIV, fs - 1);
    for (const [y, col] of [[yp + 8, C.warm], [yph - 6, "#9fe6a0"]]) for (let i = 0; i < 5; i++) { const x = cx - w * 0.2 + i * w * 0.02; line(g, [[x, y], [x + 4, y]], col, 3); line(g, [[cx + w * 0.2 - i * w * 0.02 - 4, y], [cx + w * 0.2 - i * w * 0.02, y]], col, 3); }
    const k = live ? Math.sin(ph) : 1, al = Math.abs(k); g.strokeStyle = `rgba(127,231,255,${0.15 + 0.6 * al})`; g.lineWidth = 1.5; for (const s of [0.5, 0.8, 1.1]) { g.beginPath(); g.ellipse(cx - w * 0.2 * s * 0.6, yp - H * 0.05, w * 0.14 * s, H * 0.22 * s, 0, 0, 2 * PI); g.stroke(); g.beginPath(); g.ellipse(cx + w * 0.2 * s * 0.6, yp - H * 0.05, w * 0.14 * s, H * 0.22 * s, 0, 0, 2 * PI); g.stroke(); }
    if (al > 0.1) arrow(g, cx, yp + 4, cx, yp - H * 0.3 * k + 4, field, 2.5, 9); return { cx, yp, yph, w }; };
  V["m-hs-charger"] = {
    params: [par("f", "Frequency f", "kHz", 140, 50, 200, 5), par("B", "Peak field at the phone's coil B", "mT", 1, 0.2, 2, 0.05), par("N", "Turns in the phone's coil N", "", 10, 5, 20, 1)],
    ans: chgE,
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), m = chgScene(g, W, H, 0, P, fs, false); dimH(g, m.cx - m.w * 0.2, m.cx + m.w * 0.2, m.yph - H * 0.14, "phone coil: 4 cm across", GIV, fs - 1);
      label(g, `N = ${nf(P.N)} turns, B rises 0 → ${nf(P.B)} mT in a quarter cycle, f = ${nf(P.f)} kHz`, W / 2, H * 0.08, GIV, fs - 1); label(g, ask("average voltage"), W * 0.84, H * 0.45, ASK, fs); },
    draw(g, W, H, t, P) { bg(g, W, H); const fs = fsz(W), ph = t * 2.2, m = chgScene(g, W, H, ph, P, fs, true), E = chgE(P), lvl = (t * 0.06 * Math.min(3, E / 5)) % 1;
      const bx = W * 0.82, by = H * 0.3; poly(g, [[bx - 18, by - 30], [bx + 18, by - 30], [bx + 18, by + 30], [bx - 18, by + 30]], null, "#cfd8e3", 2); g.fillStyle = "#9fe6a0"; g.fillRect(bx - 15, by + 27 - 54 * lvl, 30, 54 * lvl); label(g, "battery", bx, by + 44, C.dim, fs - 1);
      graph(g, W * 0.64, H * 0.6, W * 0.32, H * 0.2, (s) => Math.cos(s), ph - 6, ph, ph, "#9fe6a0", "coil voltage (slowed)");
      label(g, shown(P, "E_avg", nf(E, 3), "V"), W * 0.82, H * 0.93, C.warm, fs); label(g, `the field is shown about ${nf(P.f * 1000 / 0.35, 1)} times slower than real`, 10, H * 0.06, C.dim, fs - 1, "left"); },
    readout: (P) => roTex(P, T`E = N\frac{\Delta\Phi}{\Delta t} = \frac{N B A}{1/(4f)} = 4 \times ${fmt(P.N)} \times ${fmt(P.B)}\times10^{-3} \times \pi(0.02)^2 \times ${fmt(P.f * 1e3)}`, fmt(chgE(P), 3), T`\mathrm{V}`) };

  V["m-uni-gap"] = {
    params: [par("N", "Coil turns N", "", 200, 50, 1000, 10), par("I", "Current I", "A", 1, 0.2, 5, 0.1), par("g", "Air gap g", "mm", 1, 0.5, 4, 0.1), par("mur", "Steel μr", "", 2000, 200, 5000, 100)],
    ans: (P) => MU0 * P.N * P.I / (P.g / 1000 + 0.2 / P.mur),
    fem: { tpl: "gap", field: "bmag", P: (P) => ({ NI: P.N * P.I, g: P.g, mur: P.mur, mesh: "std" }),
      labels: (P) => [{ probe: "gap centre", fx: (v) => `gap: ${shown(P, "B", nf(v, 3), "T")}`, q: !!P._quiz }, { probe: "core, left leg", text: "coil leg: {v}", keep: true }] },
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), cx = W * 0.45, cy = H * 0.5, s = Math.min(W, H) * 0.36, th = s * 0.22, gp = Math.max(6, s * 0.05);
      poly(g, [[cx - s, cy - s], [cx + s, cy - s], [cx + s, cy - gp], [cx + s - th, cy - gp], [cx + s - th, cy - s + th], [cx - s + th, cy - s + th], [cx - s + th, cy + s - th], [cx + s - th, cy + s - th], [cx + s - th, cy + gp], [cx + s, cy + gp], [cx + s, cy + s], [cx - s, cy + s]], "rgba(160,190,230,.2)", LINE, 2);
      for (let i = 0; i < 7; i++) { const y = cy - s * 0.45 + s * 0.9 * i / 6; line(g, [[cx - s - 8, y], [cx - s + th + 8, y]], C.warm, 2.5); }
      label(g, `N = ${nf(P.N)}, I = ${nf(P.I)} A`, cx - s - 10, cy - s - 14, GIV, fs); dimV(g, cx + s + 16, cy - gp, cy + gp, null, GIV); label(g, `g = ${nf(P.g)} mm`, cx + s + 26, cy + 18, GIV, fs, "left");
      line(g, [[cx - s + th / 2, cy - s + th / 2], [cx + s - th / 2, cy - s + th / 2]], "rgba(127,231,255,.6)", 1.2, [5, 4]); label(g, `mean path ℓ = 0.2 m, μr = ${nf(P.mur)}`, cx, cy + s + 18, GIV, fs);
      label(g, ask("B") + " in the gap", cx + s + 26, cy - 22, ASK, fs, "left"); },
    readout: (P) => roTex(P, T`B = \frac{\mu_0 N I}{g + \ell/\mu_r} = \frac{${muTex} \times ${fmt(P.N * P.I)}}{${fmt(P.g / 1000, 4)} + 0.2/${fmt(P.mur)}}`, fmt(MU0 * P.N * P.I / (P.g / 1000 + 0.2 / P.mur), 4), T`\mathrm{T}`) };

  V["m-uni-pull"] = {
    params: [par("A", "Pole face area A", "cm²", 4, 1, 20, 0.5), par("B", "Gap field B", "T", 0.5, 0.1, 1.6, 0.05)],
    ans: (P) => P.B * P.B * P.A * 1e-4 / (2 * MU0),
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), cx = W * 0.45, w = W * 0.18, y0 = H * 0.15, y1 = H * 0.5;
      poly(g, [[cx - w, y0], [cx + w, y0], [cx + w, y1], [cx + w * 0.5, y1], [cx + w * 0.5, y0 + 30], [cx - w * 0.5, y0 + 30], [cx - w * 0.5, y1], [cx - w, y1]], "rgba(160,190,230,.2)", LINE, 2);
      for (let i = 0; i < 4; i++) { const y = y0 + 40 + i * 10; line(g, [[cx - w * 0.5 - 6, y], [cx + w * 0.5 + 6, y]], C.warm, 2.5); }
      poly(g, [[cx - w, y1 + 8], [cx + w, y1 + 8], [cx + w, y1 + 30], [cx - w, y1 + 30]], "rgba(160,190,230,.2)", LINE, 2); label(g, "steel plate", cx, y1 + 19, GIV, fs - 1);
      dimH(g, cx + w * 0.5, cx + w, y1 - 12, null, GIV); label(g, `A = ${nf(P.A)} cm² (each pole)`, cx + w + 10, y1 - 16, GIV, fs, "left"); label(g, `B = ${nf(P.B)} T in the gap`, cx + w + 10, y1 + 6, GIV, fs, "left");
      for (const x of [cx - w * 0.75, cx + w * 0.75]) arrow(g, x, y1 + 60, x, y1 + 34, ASK, 2.5, 9); label(g, ask("F") + " (both poles together? see the question)", cx, H * 0.9, ASK, fs); },
    draw(g, W, H, t, P) { bg(g, W, H); const fs = fsz(W), F = P.B * P.B * P.A * 1e-4 / (2 * MU0), kg = F / 9.81, cx = W * 0.38, w = Math.min(W * 0.16, 70) * (0.6 + 0.4 * Math.sqrt(P.A / 20)), y0 = H * 0.08, y1 = H * 0.38;
      g.fillStyle = "rgba(160,170,185,.6)"; g.fillRect(cx - w, y0, 2 * w, 20); g.fillRect(cx - w, y0, w * 0.5, y1 - y0); g.fillRect(cx + w * 0.5, y0, w * 0.5, y1 - y0);
      for (let i = 0; i < 5; i++) line(g, [[cx - w * 0.5 - 4, y0 + 26 + i * 8], [cx + w * 0.5 + 4, y0 + 26 + i * 8]], C.warm, 2.5);
      const nl = Math.round(1 + 5 * vis(P.B, 0.1, 1.6)); for (const x of [cx - w * 0.75, cx + w * 0.75]) for (let k = 0; k < nl; k++) line(g, [[x + (k - (nl - 1) / 2) * 5, y1], [x + (k - (nl - 1) / 2) * 5, y1 + 8]], field, 1.5);
      const bob = 2 * Math.sin(t * 3); g.fillStyle = "rgba(160,170,185,.8)"; g.fillRect(cx - w, y1 + 8 + bob, 2 * w, 14);
      // the hanging load: as many 1-kg blocks as it can hold (up to 40 drawn)
      line(g, [[cx, y1 + 22 + bob], [cx, y1 + 44 + bob]], LINE, 1.5); const nb = Math.min(40, Math.floor(kg)), cols = 8, bw = Math.min(16, W * 0.03);
      for (let i = 0; i < nb; i++) { const r = Math.floor(i / cols), c = i % cols; g.fillStyle = "#5c6b7a"; g.fillRect(cx - cols * bw / 2 + c * bw + 1, y1 + 44 + bob + r * (bw + 1), bw - 2, bw); }
      label(g, `holds ${qz(P, nf(kg, 3))} kg`, cx, Math.min(H * 0.95, y1 + 60 + bob + Math.ceil(nb / cols) * (bw + 1)), C.good, fs);
      label(g, shown(P, "F", nf(F, 4), "N") + " (one pole)", W * 0.78, H * 0.4, C.warm, fs); label(g, `B = ${nf(P.B)} T, A = ${nf(P.A)} cm²`, W * 0.78, H * 0.3, C.ice, fs);
      label(g, "doubling B gives 4 × the pull", W * 0.78, H * 0.52, C.dim, fs - 1); },
    readout: (P) => roTex(P, T`F = \frac{B^2 A}{2\mu_0} = \frac{${fmt(P.B)}^2 \times ${fmt(P.A * 1e-4, 4)}}{2 \times ${muTex}}`, fmt(P.B * P.B * P.A * 1e-4 / (2 * MU0), 4), T`\mathrm{N}`) };

  // moving-coil meter: dial and needle, coil between curved pole pieces round an iron core
  const mtrTh = (P) => 100 * 0.2 * P.I * 1e-3 * 1.5e-4 / (P.k * 1e-6) / D2R;
  const dial = (g, cx, cy, r, th, fs) => { g.strokeStyle = "rgba(255,255,255,.5)"; g.lineWidth = 2; g.beginPath(); g.arc(cx, cy, r, -PI * 0.75, -PI * 0.25); g.stroke();
    for (let d = 0; d <= 90; d += 10) { const a = -PI * 0.75 + d / 90 * PI / 2; line(g, [[cx + Math.cos(a) * r, cy + Math.sin(a) * r], [cx + Math.cos(a) * (r - (d % 30 ? 6 : 12)), cy + Math.sin(a) * (r - (d % 30 ? 6 : 12))]], "rgba(255,255,255,.6)", 1.5); if (d % 30 === 0) label(g, `${d}°`, cx + Math.cos(a) * (r + 14), cy + Math.sin(a) * (r + 14), C.dim, fs - 2); }
    const a = -PI * 0.75 + Math.min(95, Math.max(-3, th)) / 90 * PI / 2; line(g, [[cx, cy], [cx + Math.cos(a) * r * 0.95, cy + Math.sin(a) * r * 0.95]], "#ff5a36", 2.5); circ(g, cx, cy, 5, "#cfd8e3"); };
  const coilGap = (g, cx, cy, r, rot, fs) => { g.fillStyle = "rgba(220,60,60,.4)"; g.beginPath(); g.moveTo(cx - r * 1.6, cy - r * 1.1); g.lineTo(cx - r * 1.15, cy - r * 1.1); g.arc(cx, cy, r * 1.15, PI + 0.75, PI - 0.75, true); g.lineTo(cx - r * 1.15, cy + r * 1.1); g.lineTo(cx - r * 1.6, cy + r * 1.1); g.fill(); label(g, "N", cx - r * 1.4, cy, "#fff", fs);
    g.fillStyle = "rgba(60,120,220,.45)"; g.beginPath(); g.moveTo(cx + r * 1.6, cy - r * 1.1); g.lineTo(cx + r * 1.15, cy - r * 1.1); g.arc(cx, cy, r * 1.15, -0.75, 0.75); g.lineTo(cx + r * 1.15, cy + r * 1.1); g.lineTo(cx + r * 1.6, cy + r * 1.1); g.fill(); label(g, "S", cx + r * 1.4, cy, "#fff", fs);
    circ(g, cx, cy, r * 0.75, "rgba(150,160,180,.5)"); for (const s of [-1, 1]) { const a = rot + (s < 0 ? PI : 0), x = cx + Math.cos(a) * r * 0.95, y = cy + Math.sin(a) * r * 0.95; (s < 0 ? dotOut : crossIn)(g, x, y, 6, C.warm); }
    line(g, [[cx + Math.cos(rot + PI) * r * 0.95, cy + Math.sin(rot + PI) * r * 0.95], [cx + Math.cos(rot) * r * 0.95, cy + Math.sin(rot) * r * 0.95]], "rgba(255,179,64,.35)", 1, [3, 3]); };
  V["m-uni-meter"] = {
    params: [par("I", "Current I", "mA", 1, 0, 2, 0.05), par("k", "Hair-spring stiffness k", "μN·m/rad", 4, 1, 10, 0.1)],
    ans: mtrTh,
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W); dial(g, W * 0.28, H * 0.72, Math.min(W * 0.22, H * 0.55), 30, fs); label(g, ask("θ") + " (needle)", W * 0.28, H * 0.86, ASK, fs);
      coilGap(g, W * 0.72, H * 0.45, Math.min(W, H) * 0.13, PI / 2 - 0.5, fs); label(g, "coil: N = 100 turns, 10 × 15 mm", W * 0.72, H * 0.12, GIV, fs - 1); label(g, "radial field B = 0.2 T", W * 0.72, H * 0.78, GIV, fs - 1);
      label(g, `I = ${nf(P.I)} mA, k = ${nf(P.k)} μN·m/rad`, W * 0.72, H * 0.88, GIV, fs - 1); },
    draw(g, W, H, t, P) { bg(g, W, H); const fs = fsz(W), cyc = 7, tt = t % cyc, th = mtrTh(P), cur = Math.min(95, th) * (1 - Math.exp(-tt * 1.4) * Math.cos(tt * 4.5)), pinned = th > 95;
      dial(g, W * 0.3, H * 0.74, Math.min(W * 0.24, H * 0.58), cur, fs); coilGap(g, W * 0.76, H * 0.42, Math.min(W, H) * 0.12, PI / 2 - cur * D2R, fs);
      label(g, `coil torque N B I A = ${nf(100 * 0.2 * P.I * 1e-3 * 1.5e-4 * 1e6, 3)} μN·m`, W * 0.76, H * 0.78, C.warm, fs - 1); label(g, `spring k θ balances it`, W * 0.76, H * 0.86, C.dim, fs - 1);
      label(g, shown(P, "θ", nf(th, 3), "°") + (pinned ? "  (off the scale!)" : ""), W * 0.3, H * 0.9, pinned ? "#ff8a7a" : C.warm, fs); label(g, `I = ${nf(P.I)} mA`, 10, H * 0.06, C.ice, fs, "left"); },
    readout: (P) => roTex(P, T`\theta = \frac{N B I A}{k} = \frac{100 \times 0.2 \times ${fmt(P.I)}\times10^{-3} \times 1.5\times10^{-4}}{${fmt(P.k * 1e-6)}}\ \mathrm{rad}`, fmt(mtrTh(P), 4), T`^\circ`) };

  // bicycle bottle dynamo: a 1 cm roller on the tyre spins a magnet inside a coil
  const dynE = (P) => P.N * 0.2 * 2e-4 * P.v / 0.01;
  const bikeWheel = (g, cx, cy, R, ang) => { circ(g, cx, cy, R, null, "#3a3f48", 9); circ(g, cx, cy, R - 5, null, "rgba(200,200,210,.5)", 1.5); for (let i = 0; i < 16; i++) { const a = ang + i * PI / 8; line(g, [[cx, cy], [cx + Math.cos(a) * (R - 6), cy + Math.sin(a) * (R - 6)]], "rgba(200,200,210,.35)", 1); } circ(g, cx, cy, 5, "#cfd8e3"); };
  const bottle = (g, x, y, r, ang) => { poly(g, [[x - 9, y - r * 1.2], [x + 9, y - r * 1.2], [x + 7, y - r * 5], [x - 7, y - r * 5]], "rgba(200,210,225,.5)", LINE, 1.5); circ(g, x, y, r, "#cfd8e3", LINE, 1); for (let i = 0; i < 4; i++) { const a = ang + i * PI / 2; line(g, [[x, y], [x + Math.cos(a) * r, y + Math.sin(a) * r]], "#556", 1.5); } };
  V["m-uni-dynamo"] = {
    params: [par("v", "Riding speed v", "m/s", 5, 1, 12, 0.5), par("N", "Turns on the coil N", "", 300, 100, 600, 10)],
    ans: dynE,
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), cx = W * 0.32, cy = H * 0.56, R = Math.min(W, H) * 0.36, a = -PI * 0.28, bx = cx + Math.cos(a) * (R + 10), by = cy + Math.sin(a) * (R + 10); bikeWheel(g, cx, cy, R, 0); bottle(g, bx, by, 10, 0);
      label(g, "roller r = 1 cm on the tyre", bx + 16, by + 4, GIV, fs - 1, "left"); arrow(g, cx - R - 14, cy + 30, cx - R - 14, cy - 30, GIV, 2, 8); label(g, `tyre speed = v = ${nf(P.v)} m/s`, cx, cy + R + 22, GIV, fs - 1);
      const ix = W * 0.8, iy = H * 0.5; coil(g, ix - 50, ix + 50, iy, 34, 6, C.warm); poly(g, [[ix - 18, iy - 8], [ix + 18, iy - 8], [ix + 18, iy + 8], [ix - 18, iy + 8]], "rgba(220,60,60,.6)"); label(g, "inside: spinning magnet", ix, iy - 52, GIV, fs - 1);
      label(g, `N = ${nf(P.N)} turns, area 2 cm², B = 0.2 T`, ix, iy + 52, GIV, fs - 1); label(g, ask("peak voltage E₀"), ix, H * 0.88, ASK, fs); },
    draw(g, W, H, t, P) { bg(g, W, H); const fs = fsz(W), cx = W * 0.27, cy = H * 0.55, R = Math.min(W, H) * 0.34, a = -PI * 0.28, bx = cx + Math.cos(a) * (R + 10), by = cy + Math.sin(a) * (R + 10), E0 = dynE(P), wv = P.v / 0.35 * 0.15, wr = P.v / 0.01 * 0.004;
      bikeWheel(g, cx, cy, R, t * wv); bottle(g, bx, by, 10, -t * wr); const gl = vis(E0, 0.5, 15); g.fillStyle = `rgba(255,230,140,${0.15 + 0.7 * gl})`; g.beginPath(); g.arc(W * 0.62, H * 0.18, 14 + 18 * gl, 0, 7); g.fill(); circ(g, W * 0.62, H * 0.18, 10, "#ffe9a8");
      label(g, "lamp", W * 0.62, H * 0.18 + 34, C.dim, fs - 1); const w = W * 0.34, gx = W * 0.6, gy = H * 0.5, sp = 1.5; graph(g, gx, gy, w, H * 0.28, (s) => Math.sin(s * 6) * Math.min(1, E0 / 12), t * sp - 3, t * sp, t * sp, C.warm, "coil voltage");
      label(g, shown(P, "E₀", nf(E0, 3), "V") + " peak", gx + w / 2, H * 0.88, C.warm, fs); label(g, `v = ${nf(P.v)} m/s → roller ${nf(P.v / 0.01 / (2 * PI) * 60, 3)} rpm`, 10, H * 0.06, C.ice, fs - 1, "left"); },
    readout: (P) => roTex(P, T`\omega = \frac{v}{r} = ${fmt(P.v / 0.01)}\ \mathrm{rad/s};\ E_0 = N B A \omega = ${fmt(P.N)} \times 0.2 \times 2\times10^{-4} \times ${fmt(P.v / 0.01)}`, fmt(dynE(P), 3), T`\mathrm{V}`) };

  // toroid choke: a ferrite ring wound with N turns, field circulating inside the ring
  const chkL = (P) => MU0 * P.mur * P.N * P.N * 1e-4 / (2 * PI * 0.02) * 1000;
  const toroid = (g, cx, cy, R, w, n, col) => { g.strokeStyle = "rgba(110,110,125,.85)"; g.lineWidth = w; g.beginPath(); g.arc(cx, cy, R, 0, 2 * PI); g.stroke(); g.lineWidth = 2; g.strokeStyle = col;
    for (let i = 0; i < n; i++) { const a = i / n * 2 * PI, c = Math.cos(a), s = Math.sin(a); g.beginPath(); g.moveTo(cx + c * (R - w * 0.62), cy + s * (R - w * 0.62)); g.lineTo(cx + c * (R + w * 0.62), cy + s * (R + w * 0.62)); g.stroke(); } };
  V["m-uni-choke"] = {
    params: [par("N", "Turns N", "", 50, 10, 100, 1), par("mur", "Ferrite μr", "", 2000, 100, 5000, 50)],
    ans: chkL,
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), cx = W * 0.36, cy = H * 0.5, R = Math.min(W, H) * 0.28, w = R * 0.42; toroid(g, cx, cy, R, w, Math.min(60, P.N), C.warm);
      line(g, [[cx, cy], [cx + R * Math.cos(-0.6), cy + R * Math.sin(-0.6)]], GIV, 1.2); label(g, "R = 2 cm (mean)", cx + R * 0.4, cy - R * 0.45, GIV, fs - 1, "left");
      const sx = W * 0.78, sy = H * 0.32, sq = Math.min(W, H) * 0.1; poly(g, [[sx - sq / 2, sy - sq / 2], [sx + sq / 2, sy - sq / 2], [sx + sq / 2, sy + sq / 2], [sx - sq / 2, sy + sq / 2]], "rgba(110,110,125,.85)", LINE, 1.5); label(g, "core section A = 1 cm²", sx, sy + sq / 2 + 14, GIV, fs - 1);
      label(g, `N = ${nf(P.N)} turns, ferrite μr = ${nf(P.mur)}`, sx, H * 0.62, GIV, fs - 1); label(g, ask("L"), sx, H * 0.78, ASK, fs + 1); },
    draw(g, W, H, t, P) { bg(g, W, H); const fs = fsz(W), cx = W * 0.38, cy = H * 0.52, R = Math.min(W, H) * 0.3, w = R * 0.42, L = chkL(P); toroid(g, cx, cy, R, w, Math.min(80, P.N), `rgba(255,179,64,${0.6 + 0.3 * Math.sin(t * 3)})`);
      parts(g, Math.round(8 + 24 * vis(P.mur, 100, 5000)), t, 0.05 + 0.1 * vis(L, 0.05, 50), (u, i) => { const a = u * 2 * PI, rr = R + (rnd(i + 5) - 0.5) * w * 0.6; return [cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]; }, field, 2.4);
      label(g, "magnetic flux stays inside the ring", cx, cy, C.dim, fs - 1); label(g, `N = ${nf(P.N)}, μr = ${nf(P.mur)}`, 10, H * 0.06, C.ice, fs, "left");
      label(g, shown(P, "L", nf(L, 3), "mH"), W * 0.82, H * 0.45, C.warm, fs + 2); label(g, `L grows as N² : double the turns → ${nf(4 * L, 3)} mH`, W * 0.82, H * 0.58, C.dim, fs - 2); },
    readout: (P) => roTex(P, T`L = \frac{\mu_0 \mu_r N^2 A}{2\pi R} = \frac{${muTex} \times ${fmt(P.mur)} \times ${fmt(P.N)}^2 \times 10^{-4}}{2\pi \times 0.02}\ \mathrm{H}`, fmt(chkL(P), 3), T`\mathrm{mH}`) };

  // mass spectrometer: ions accelerated through V, bent into half circles by B, landing on a detector
  const AMU = 1.66054e-27, QE = 1.602177e-19, msR = (P, A) => Math.sqrt(2 * (A || 12) * AMU * P.V / QE) / P.B * 100;
  V["m-uni-massspec"] = {
    params: [par("V", "Accelerating voltage V", "V", 2000, 500, 5000, 50), par("B", "Magnetic field B", "T", 0.2, 0.05, 0.5, 0.01)],
    ans: (P) => msR(P),
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), sx = W * 0.62, sy = H * 0.86, R = H * 0.55; g.fillStyle = "rgba(127,231,255,.06)"; g.fillRect(W * 0.04, H * 0.12, sx - W * 0.04 + 20, sy - H * 0.12);
      for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++) crossIn(g, W * 0.1 + i * (sx - W * 0.1) / 6, H * 0.2 + j * (sy - H * 0.3) / 4, 4, "rgba(127,231,255,.5)"); label(g, `B = ${nf(P.B)} T into the screen`, W * 0.3, H * 0.08, GIV, fs - 1);
      g.strokeStyle = C.warm; g.lineWidth = 2.5; g.beginPath(); g.arc(sx - R * 0.5, sy, R * 0.5, 0, PI, true); g.stroke(); line(g, [[sx, sy], [sx, H * 0.98]], C.warm, 2.5);
      poly(g, [[sx - 3, sy + 6], [sx + 3, sy + 6], [sx + 3, H * 0.98], [sx - 3, H * 0.98]], null, LINE, 1); line(g, [[sx + 20, sy + 10], [sx + 20, H * 0.98]], LINE, 2); line(g, [[sx - 20, sy + 10], [sx - 20, H * 0.98]], LINE, 2); label(g, `V = ${nf(P.V)} V`, sx + 26, sy + 22, GIV, fs - 1, "left");
      line(g, [[W * 0.04, sy], [sx - 8, sy]], "#cfd8e3", 4); label(g, "detector", W * 0.2, sy + 14, GIV, fs - 1); label(g, "C⁺ ions (12 u) from the source", sx + 26, H * 0.95, GIV, fs - 1, "left");
      dimH(g, sx - R * 0.5, sx, sy - 12, ask("r"), ASK, fs); },
    draw(g, W, H, t, P) { bg(g, W, H); const fs = fsz(W), sx = W * 0.72, sy = H * 0.84, sc = Math.min(H * 0.72, (W * 0.66) / 2) / msR(P, 13), r12 = msR(P), r13 = msR(P, 13);
      for (let i = 0; i < 7; i++) for (let j = 0; j < 4; j++) crossIn(g, W * 0.06 + i * (sx - W * 0.06) / 7, H * 0.16 + j * (sy - H * 0.26) / 4, 3.5, "rgba(127,231,255,.3)");
      line(g, [[W * 0.02, sy], [sx - 6, sy]], "#cfd8e3", 4); for (const [r, col, pc] of [[r12, C.warm, "rgba(255,179,64,.3)"], [r13, "#9fe6a0", "rgba(159,230,160,.3)"]]) { const R = Math.min(r * sc, sx - W * 0.04); g.strokeStyle = pc; g.lineWidth = 1; g.beginPath(); g.arc(sx - R, sy, R, 0, PI, true); g.stroke();
        parts(g, 5, t, 0.35, (u) => { const a = -u * PI; return [sx - R + R * Math.cos(a), sy + R * Math.sin(a)]; }, col, 3); circ(g, sx - 2 * R, sy, 5, col); }
      label(g, "¹²C⁺", sx - 2 * Math.min(r12 * sc, sx - W * 0.04) + 6, sy + 18, C.warm, fs, "left"); label(g, "¹³C⁺", sx - 2 * Math.min(r13 * sc, sx - W * 0.04) - 6, sy + 18, "#9fe6a0", fs, "right");
      label(g, shown(P, "r", nf(r12, 4), "cm") + " for ¹²C⁺", W * 0.36, H * 0.06, C.warm, fs); label(g, `V = ${nf(P.V)} V, B = ${nf(P.B)} T`, W * 0.98, H * 0.06, C.ice, fs - 1, "right"); },
    readout: (P) => roTex(P, T`v = \sqrt{\frac{2qV}{m}} = ${fmt(Math.sqrt(2 * QE * P.V / (12 * AMU)))}\ \mathrm{m/s};\ r = \frac{m v}{q B}`, fmt(msR(P), 4), T`\mathrm{cm}`) };

  /* ================================================================ supersonic */
  const sos = (T_) => Math.sqrt(GAM * 287 * T_);
  const jet = (g, x, y, s, col) => { poly(g, [[x + s, y], [x - s * 0.6, y - s * 0.18], [x - s, y - s * 0.12], [x - s, y + s * 0.12], [x - s * 0.6, y + s * 0.18]], col || "#cfd8e3"); poly(g, [[x - s * 0.1, y], [x - s * 0.55, y - s * 0.55], [x - s * 0.7, y - s * 0.55], [x - s * 0.45, y]], col || "#cfd8e3"); poly(g, [[x - s * 0.1, y], [x - s * 0.55, y + s * 0.55], [x - s * 0.7, y + s * 0.55], [x - s * 0.45, y]], col || "#cfd8e3"); };
  const bullet = (g, x, y, s) => { g.fillStyle = "#d9b26a"; g.beginPath(); g.moveTo(x + s, y); g.quadraticCurveTo(x + s * 0.3, y - s * 0.28, x - s * 0.2, y - s * 0.25); g.lineTo(x - s, y - s * 0.25); g.lineTo(x - s, y + s * 0.25); g.lineTo(x - s * 0.2, y + s * 0.25); g.quadraticCurveTo(x + s * 0.3, y + s * 0.28, x + s, y); g.fill(); };
  // sound circles left behind by a body moving at Mach M (screen speed v px/s), with the Mach cone if M > 1
  const circles = (g, x, y, M, v, t, n, col) => { for (let k = 1; k <= n; k++) { const age = (k * 0.35 + (t % 0.35)), r = age * v / M; circ(g, x - v * age, y, r, null, col || "rgba(127,231,255,.35)", 1.2); } };

  // jet-powered land speed car on a desert at dawn
  const lsA = (P) => sos(P.T + 273.15), lsM = (P) => P.v / 3.6 / lsA(P);
  const jetCar = (g, x, y, s) => { poly(g, [[x + s, y - s * 0.05], [x + s * 0.55, y - s * 0.13], [x - s * 0.7, y - s * 0.15], [x - s, y - s * 0.12], [x - s, y + s * 0.02], [x + s * 0.9, y + s * 0.02]], "#e8edf3", "#9aa6b6", 1);
    poly(g, [[x - s * 0.65, y - s * 0.14], [x - s * 0.95, y - s * 0.5], [x - s * 1.0, y - s * 0.5], [x - s * 0.9, y - s * 0.13]], "#1f63c6"); for (const sx of [-0.4, 0.15]) circ(g, x + sx * s, y + s * 0.06, s * 0.07, "#cfd8e3", "#556", 1); poly(g, [[x + s * 0.2, y - s * 0.13], [x + s * 0.32, y - s * 0.2], [x + s * 0.45, y - s * 0.14]], "rgba(60,120,200,.8)"); };
  V["g-hs-landspeed"] = {
    params: [par("v", "Car speed v", "km/h", 1228, 800, 1400, 2), par("T", "Air temperature T", "°C", 5, -10, 40, 1)],
    ans: lsM,
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), y = H * 0.62; ground(g, W * 0.04, W * 0.96, y + 10, 14); jetCar(g, W * 0.48, y, W * 0.26); arrow(g, W * 0.78, y - H * 0.08, W * 0.94, y - H * 0.08, GIV, 2.5, 9);
      label(g, `v = ${nf(P.v, 4)} km/h`, W * 0.86, y - H * 0.16, GIV, fs); label(g, `desert air at T = ${nf(P.T)} °C`, W * 0.3, H * 0.15, GIV, fs); label(g, "γ = 1.4, R = 287 J/(kg·K)", W * 0.3, H * 0.24, GIV, fs - 1); label(g, ask("M"), W * 0.75, H * 0.2, ASK, fs + 1); },
    draw(g, W, H, t, P) { bg(g, W, H); const fs = fsz(W), y = H * 0.66, M = lsM(P), cx = W * 0.5, s = W * 0.22; g.fillStyle = "rgba(200,160,110,.18)"; g.fillRect(0, y + 10, W, H - y - 10);
      for (let i = 0; i < 14; i++) { const x = W - ((i / 14 * W + t * 120 * P.v / 1000) % W); line(g, [[x, y + 16 + (i % 3) * 8], [x + 20, y + 16 + (i % 3) * 8]], "rgba(255,230,190,.35)", 2); }
      if (M > 1) { const mu = Math.asin(1 / M); for (const [x0, k] of [[cx + s, 1], [cx - s * 0.9, 0.6]]) for (const sg of [-1, 1]) { const L = H * 0.8; line(g, [[x0, y - s * 0.05], [x0 - L * Math.cos(mu), y - s * 0.05 + sg * L * Math.sin(mu)]], `rgba(255,255,255,${0.55 * k})`, 2); } label(g, `Mach waves at μ = ${nf(Math.asin(1 / M) / D2R, 3)}°`, W * 0.2, H * 0.12, C.dim, fs - 1); }
      else { for (let k = 1; k <= 4; k++) { const r = ((t * 60 + k * 40) % 160) + 10; g.strokeStyle = `rgba(255,255,255,${0.4 * (1 - r / 170)})`; g.lineWidth = 1.5; g.beginPath(); g.arc(cx + s + r * M * 0.3, y - s * 0.05, r, -1.2, 1.2); g.stroke(); } label(g, "subsonic: sound runs ahead of the car", W * 0.25, H * 0.12, C.dim, fs - 1); }
      g.fillStyle = "rgba(220,190,140,.25)"; for (let i = 0; i < 20; i++) { const u = (rnd(i) + t * 0.8) % 1; g.beginPath(); g.arc(cx - s - u * W * 0.4, y + 2 - u * 30 * rnd(i + 3), 4 + u * 14, 0, 7); g.fill(); }
      jetCar(g, cx, y, s); label(g, shown(P, "M", nf(M, 4), ""), W * 0.85, H * 0.1, C.warm, fs + 2); label(g, `a = ${qz(P, nf(lsA(P), 4))} m/s at ${nf(P.T)} °C`, W * 0.85, H * 0.2, C.ice, fs - 1); },
    readout: (P) => roTex(P, T`a = \sqrt{1.4 \times 287 \times ${fmt(P.T + 273.15)}} = ${fmt(lsA(P), 1)}\ \mathrm{m/s};\ M = \frac{${fmt(P.v / 3.6, 1)}}{${fmt(lsA(P), 1)}}`, fmt(lsM(P), 4), "") };

  // shock tube: a burst diaphragm sends a shock down a long tube past two pressure sensors
  const stM = (P) => P.dx / (P.dt / 1000) / 343;
  const tube = (g, W, H, y, h) => { poly(g, [[W * 0.04, y - h / 2], [W * 0.96, y - h / 2], [W * 0.96, y + h / 2], [W * 0.04, y + h / 2]], "rgba(20,30,50,.6)", LINE, 2); };
  V["g-hs-shocktube"] = {
    params: [par("dx", "Sensor spacing Δx", "m", 0.5, 0.2, 1, 0.05), par("dt", "Time between the two blips Δt", "ms", 0.75, 0.3, 2, 0.01)],
    ans: stM,
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), y = H * 0.42, h = H * 0.16, xd = W * 0.25, s1 = W * 0.55, s2 = s1 + W * 0.3 * P.dx; tube(g, W, H, y, h);
      g.fillStyle = "rgba(255,120,80,.3)"; g.fillRect(W * 0.04, y - h / 2, xd - W * 0.04, h); line(g, [[xd, y - h / 2], [xd, y + h / 2]], "#fff", 2, [4, 3]); label(g, "high-pressure gas", (W * 0.04 + xd) / 2, y, "#ffd0c0", fs - 1); label(g, "diaphragm (bursts)", xd, y - h / 2 - 14, GIV, fs - 1);
      line(g, [[W * 0.46, y - h / 2 + 2], [W * 0.46, y + h / 2 - 2]], C.warm, 3); arrow(g, W * 0.46, y, W * 0.52, y, C.warm, 2, 8); label(g, "shock", W * 0.46, y + h / 2 + 14, C.warm, fs - 1); label(g, "still air, 20 °C (a = 343 m/s)", W * 0.72, y - h / 2 - 14, GIV, fs - 1);
      for (const [x, n] of [[s1, "S1"], [s2, "S2"]]) { poly(g, [[x - 6, y + h / 2], [x + 6, y + h / 2], [x + 6, y + h / 2 + 10], [x - 6, y + h / 2 + 10]], "#cfd8e3"); label(g, n, x, y + h / 2 + 22, GIV, fs - 1); }
      dimH(g, s1, s2, y + h / 2 + 44, `Δx = ${nf(P.dx)} m`, GIV, fs, true); label(g, `the shock passes S2 ${nf(P.dt)} ms after S1`, W * 0.5, H * 0.86, GIV, fs - 1); label(g, ask("M") + " of the shock", W * 0.5, H * 0.94, ASK, fs); },
    draw(g, W, H, t, P) { bg(g, W, H); const fs = fsz(W), M = stM(P), y = H * 0.3, h = H * 0.13, xd = W * 0.2, s1 = W * 0.5, s2 = s1 + W * 0.3 * P.dx, cyc = 4, tt = t % cyc, vs = W * 0.16 * M, xs = Math.min(W * 0.96, xd + vs * tt), xc = Math.min(W * 0.96, xd + vs * 0.55 * tt), xe = Math.max(W * 0.04, xd - W * 0.12 * tt);
      tube(g, W, H, y, h); g.fillStyle = "rgba(255,120,80,.3)"; g.fillRect(W * 0.04, y - h / 2, xe - W * 0.04, h); const gr = g.createLinearGradient(xe, 0, xd, 0); gr.addColorStop(0, "rgba(255,120,80,.3)"); gr.addColorStop(1, "rgba(255,170,120,.2)"); g.fillStyle = gr; g.fillRect(xe, y - h / 2, xd - xe, h);
      g.fillStyle = "rgba(255,190,140,.22)"; g.fillRect(xd, y - h / 2, xc - xd, h); g.fillStyle = "rgba(255,230,140,.3)"; g.fillRect(xc, y - h / 2, xs - xc, h); line(g, [[xs, y - h / 2], [xs, y + h / 2]], C.warm, 3);
      label(g, "shock", xs, y - h / 2 - 12, C.warm, fs - 1); for (const [x, n] of [[s1, "S1"], [s2, "S2"]]) { const hit = xs >= x; circ(g, x, y + h / 2 + 6, 6, hit ? "#ffd36e" : "#3a4458"); label(g, n, x, y + h / 2 + 22, C.dim, fs - 1); }
      const tS = (x) => (x - xd) / vs, gx = W * 0.1, gw = W * 0.8, tmax = cyc; for (const [x, k, col] of [[s1, 0, "#ffd36e"], [s2, 1, "#9fe6a0"]]) { const yy = H * 0.62 + k * H * 0.14; line(g, [[gx, yy], [gx + gw, yy]], "rgba(255,255,255,.2)", 1);
        const tx = gx + gw * tS(x) / tmax, now = gx + gw * Math.min(tt, tmax) / tmax; line(g, [[gx, yy], [Math.min(tx, now), yy]], col, 2); if (now > tx) line(g, [[tx, yy], [tx, yy - H * 0.07], [now, yy - H * 0.07]], col, 2); label(g, `p at ${k ? "S2" : "S1"}`, gx - 6, yy - 6, C.dim, fs - 2, "right"); }
      const t1 = gx + gw * tS(s1) / tmax, t2 = gx + gw * tS(s2) / tmax; dimH(g, t1, t2, H * 0.9, `Δt = ${nf(P.dt)} ms`, GIV, fs - 1, true);
      label(g, shown(P, "M", nf(M, 4), ""), W * 0.86, H * 0.08, C.warm, fs + 2); label(g, `shock speed ${nf(P.dx / (P.dt / 1000), 4)} m/s (slowed down)`, 10, H * 0.08, C.ice, fs - 1, "left"); },
    readout: (P) => roTex(P, T`V_s = \frac{\Delta x}{\Delta t} = \frac{${fmt(P.dx)}}{${fmt(P.dt / 1000, 5)}} = ${fmt(P.dx / (P.dt / 1000))}\ \mathrm{m/s};\ M = \frac{V_s}{343}`, fmt(stM(P), 4), "") };

  // crack and thump: how far away was the rifle?
  const ctD = (P) => P.dt / (1 / 340 - 1 / P.vb);
  V["g-hs-crack"] = {
    params: [par("dt", "Gap between crack and thump Δt", "s", 1, 0.2, 2, 0.05), par("vb", "Bullet speed v_b", "m/s", 900, 600, 1200, 10)],
    ans: ctD,
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), y = H * 0.45, x0 = W * 0.1, x1 = W * 0.82; line(g, [[x0, y], [x1 + 30, y]], "rgba(255,255,255,.3)", 1, [6, 5]);
      poly(g, [[x0 - 18, y - 6], [x0 + 14, y - 3], [x0 + 14, y + 3], [x0 - 18, y + 6]], "#9aa6b6"); label(g, "rifle", x0, y + 18, GIV, fs - 1); circ(g, x1, y - 22, 9, "rgba(255,210,170,.7)"); label(g, "you", x1, y - 40, GIV, fs - 1);
      const bx = W * 0.5, mu = Math.asin(340 / P.vb); bullet(g, bx, y, 14); for (const s of [-1, 1]) line(g, [[bx + 12, y], [bx + 12 - W * 0.22 * Math.cos(mu), y + s * W * 0.22 * Math.sin(mu)]], "rgba(255,255,255,.55)", 1.5);
      g.strokeStyle = "rgba(127,231,255,.5)"; g.lineWidth = 1.5; g.beginPath(); g.arc(x0, y, W * 0.18, -1.2, 1.2); g.stroke(); label(g, "muzzle blast (thump), 340 m/s", x0 + W * 0.2, y + H * 0.2, field, fs - 1, "left"); label(g, `bullet's shock (crack), v_b = ${nf(P.vb)} m/s`, bx, y - H * 0.24, GIV, fs - 1);
      dimH(g, x0, x1, y + H * 0.33, ask("D"), ASK, fs, true); label(g, `you hear the thump ${nf(P.dt)} s after the crack`, W * 0.5, H * 0.94, GIV, fs - 1); },
    draw(g, W, H, t, P) { bg(g, W, H); const fs = fsz(W), D = ctD(P), y = H * 0.4, x0 = W * 0.08, x1 = W * 0.9, sc = (x1 - x0) / D, T2 = D / 340, cyc = T2 * 1.25, slow = 2.4 / cyc, tt = (t * slow * cyc / 2.4) % cyc, mu = Math.asin(340 / P.vb);
      g.fillStyle = "rgba(120,160,90,.12)"; g.fillRect(0, y + 30, W, H); poly(g, [[x0 - 18, y - 6], [x0 + 14, y - 3], [x0 + 14, y + 3], [x0 - 18, y + 6]], "#9aa6b6"); circ(g, x1, y - 18, 9, "rgba(255,210,170,.7)");
      const bx = x0 + P.vb * tt * sc; if (bx < W) { bullet(g, bx, y, 10); for (const s of [-1, 1]) line(g, [[bx, y], [bx - W * 0.25 * Math.cos(mu), y + s * W * 0.25 * Math.sin(mu)]], "rgba(255,255,255,.6)", 1.5); }
      const rb = 340 * tt * sc; g.strokeStyle = "rgba(127,231,255,.6)"; g.lineWidth = 2; g.beginPath(); g.arc(x0, y, Math.max(1, rb), -1.3, 1.3); g.stroke();
      const tc = D / P.vb; if (tt > tc && tt < tc + 0.25 * cyc) label(g, "CRACK!", x1, y - 44, "#fff", fs + 3); if (tt > T2) label(g, "thump", x1, y + 26, field, fs + 1);
      const gx = W * 0.08, gw = W * 0.84, gy = H * 0.8; line(g, [[gx, gy], [gx + gw, gy]], "rgba(255,255,255,.3)", 1); const X = (s) => gx + gw * s / cyc; line(g, [[X(tc), gy - 10], [X(tc), gy + 10]], "#fff", 2); line(g, [[X(T2), gy - 10], [X(T2), gy + 10]], field, 2); circ(g, X(tt), gy, 4, C.warm);
      dimH(g, X(tc), X(T2), gy + 22, `Δt = ${nf(P.dt)} s`, GIV, fs - 1, true); label(g, "time at your ear", gx, gy - 18, C.dim, fs - 2, "left");
      label(g, shown(P, "D", nf(D, 4), "m"), W * 0.5, H * 0.08, C.warm, fs + 1); },
    readout: (P) => roTex(P, T`\Delta t = \frac{D}{a} - \frac{D}{v_b} \Rightarrow D = \frac{${fmt(P.dt)}}{1/340 - 1/${fmt(P.vb)}}`, fmt(ctD(P), 4), T`\mathrm{m}`) };

  // the air column: temperature falls 6.5 K per km up to 11 km; an airliner cruising at altitude h
  const atT = (h) => 288.15 - 6.5 * h, crM = (P) => P.V / sos(atT(P.h));
  const column = (g, x, y0, y1, w, fs) => { const gr = g.createLinearGradient(0, y1, 0, y0); gr.addColorStop(0, "rgba(255,150,90,.35)"); gr.addColorStop(1, "rgba(90,150,255,.35)"); g.fillStyle = gr; g.fillRect(x, y0, w, y1 - y0); g.strokeStyle = LINE; g.lineWidth = 1.5; g.strokeRect(x, y0, w, y1 - y0);
    for (let k = 0; k <= 11; k += 1) { const yy = y1 - (y1 - y0) * k / 11; line(g, [[x - 5, yy], [x, yy]], "rgba(255,255,255,.5)", 1); if (k % 2 === 1 || k === 0) label(g, `${k} km`, x - 8, yy, C.dim, fs - 2, "right"); } };
  V["g-hs-cruise"] = {
    params: [par("h", "Cruise altitude h", "km", 11, 0, 11, 0.5), par("V", "Airspeed V", "m/s", 250, 150, 300, 5)],
    ans: crM,
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), x = W * 0.2, y0 = H * 0.08, y1 = H * 0.9, cw = W * 0.08; column(g, x, y0, y1, cw, fs); const yp = y1 - (y1 - y0) * P.h / 11;
      jet(g, W * 0.5, yp, 22); arrow(g, W * 0.56, yp, W * 0.68, yp, GIV, 2, 8); label(g, `V = ${nf(P.V)} m/s`, W * 0.62, yp - 16, GIV, fs); line(g, [[x + cw, yp], [W * 0.46, yp]], "rgba(255,255,255,.3)", 1, [4, 4]);
      label(g, "sea level: 15 °C (288.15 K)", W * 0.62, y1 - 8, GIV, fs - 1); label(g, "temperature falls 6.5 K per km", W * 0.62, H * 0.55, GIV, fs - 1); label(g, ask("M"), W * 0.82, yp, ASK, fs + 1); },
    draw(g, W, H, t, P) { bg(g, W, H); const fs = fsz(W), x = W * 0.08, y0 = H * 0.08, y1 = H * 0.9, cw = W * 0.06, yp = y1 - (y1 - y0) * P.h / 11, Tk = atT(P.h), a = sos(Tk), M = crM(P); column(g, x, y0, y1, cw, fs);
      for (let i = 0; i < 6; i++) { const cxp = W - ((rnd(i) * W + t * 40 * (0.5 + rnd(i + 9))) % (W * 0.75)), cyp = y0 + (y1 - y0) * rnd(i + 4); g.fillStyle = "rgba(255,255,255,.08)"; g.beginPath(); g.ellipse(cxp, cyp, 40, 10, 0, 0, 7); g.fill(); }
      jet(g, W * 0.45, yp, 20); line(g, [[x + cw, yp], [W * 0.42, yp]], "rgba(255,255,255,.3)", 1, [4, 4]);
      const gx = W * 0.62, gw = W * 0.32, gy0 = H * 0.12, gy1 = H * 0.62; g.strokeStyle = "rgba(255,255,255,.3)"; g.lineWidth = 1; g.strokeRect(gx, gy0, gw, gy1 - gy0); const X = (T_) => gx + gw * (T_ - 210) / 85, Y = (h) => gy1 - (gy1 - gy0) * h / 11;
      line(g, [[X(288.15), Y(0)], [X(216.65), Y(11)]], C.warm, 2); circ(g, X(Tk), Y(P.h), 5, "#fff"); label(g, "T (K) against height", gx, gy0 - 8, C.dim, fs - 2, "left"); label(g, "210", gx, gy1 + 10, C.dim, fs - 2); label(g, "295", gx + gw, gy1 + 10, C.dim, fs - 2);
      label(g, `h = ${nf(P.h)} km: T = ${nf(Tk, 4)} K, a = ${qz(P, nf(a, 4))} m/s`, gx + gw / 2, H * 0.74, C.ice, fs - 1); label(g, shown(P, "M", nf(M, 4), ""), gx + gw / 2, H * 0.86, C.warm, fs + 2); },
    readout: (P) => roTex(P, T`T = 288.15 - 6.5 \times ${fmt(P.h)} = ${fmt(atT(P.h), 2)}\ \mathrm{K};\ a = \sqrt{\gamma R T} = ${fmt(sos(atT(P.h)), 1)};\ M = \frac{${fmt(P.V)}}{${fmt(sos(atT(P.h)), 1)}}`, fmt(crM(P), 4), "") };

  // supersonic airliner: the boom reaches the ground far behind the aircraft
  const cdX = (P) => P.h * Math.sqrt(P.M * P.M - 1);
  const concorde = (g, x, y, s) => { poly(g, [[x + s, y + s * 0.03], [x + s * 0.8, y - s * 0.02], [x - s * 0.85, y - s * 0.04], [x - s, y - s * 0.02], [x - s, y + s * 0.03], [x + s * 0.8, y + s * 0.04]], "#eef2f7", "#9aa6b6", 1);
    poly(g, [[x - s * 0.62, y - s * 0.03], [x - s * 0.92, y - s * 0.26], [x - s * 0.98, y - s * 0.26], [x - s * 0.9, y - s * 0.03]], "#d8dee8"); poly(g, [[x + s * 0.1, y + s * 0.04], [x - s * 0.75, y + s * 0.04], [x - s * 0.7, y + s * 0.09], [x - s * 0.3, y + s * 0.09]], "#c5ccd8"); };
  V["g-hs-concorde"] = {
    params: [par("h", "Altitude h", "km", 18, 10, 20, 0.5), par("M", "Mach number M", "", 2, 1.2, 2.2, 0.05)],
    ans: cdX,
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), yg = H * 0.85, ya = H * 0.2, s = (yg - ya) / P.h, xa = W * 0.82, mu = Math.asin(1 / P.M), xg = xa - (yg - ya) / Math.tan(mu); ground(g, W * 0.02, W * 0.98, yg, 10);
      concorde(g, xa - 20, ya, 40); line(g, [[xa + 20, ya], [Math.max(W * 0.02, xg), yg]], "rgba(255,255,255,.6)", 2); dimV(g, xa + 30, ya, yg, `h = ${nf(P.h)} km`, GIV, fs); circ(g, xg, yg - 8, 6, ASK); label(g, "boom heard here", xg, yg - 24, ASK, fs - 1);
      line(g, [[xa + 20, yg], [xa + 20, yg - 12]], GIV, 1); dimH(g, Math.max(W * 0.02, xg), xa + 20, yg + 18, ask("x") + " behind the aircraft", ASK, fs, true); label(g, `M = ${nf(P.M)}`, xa - 20, ya - 26, GIV, fs); label(g, "sin μ = 1/M", (xa + xg) / 2 - 30, (ya + yg) / 2, GIV, fs - 1, "right"); },
    draw(g, W, H, t, P) { bg(g, W, H); const fs = fsz(W), yg = H * 0.84, ya = H * 0.16, sc = (yg - ya) / P.h, x = cdX(P), span = 1.3 * x + 8, cyc = 6, tt = t % cyc, xa = W * 0.06 + (W * 0.9) * tt / cyc, mu = Math.asin(1 / P.M), xg = xa - (yg - ya) / Math.tan(mu);
      ground(g, 0, W, yg, 10); const ox = W * 0.55; circ(g, ox, yg - 8, 6, "rgba(255,210,170,.8)"); concorde(g, xa - 20, ya, 36); line(g, [[xa + 16, ya], [xg, yg]], "rgba(255,255,255,.6)", 2); line(g, [[xa + 16, ya], [xg + (yg - ya) * 0.02, ya - (yg - ya) * 0.6]], "rgba(255,255,255,.25)", 1.5);
      if (xg > ox - 4 && xg < ox + 60) label(g, "BOOM!", ox, yg - 30, "#fff", fs + 3); else if (xg > ox) label(g, "(heard)", ox, yg - 24, C.dim, fs - 1); else label(g, "silent… plane already overhead", ox, yg - 24, C.dim, fs - 1);
      label(g, shown(P, "x", nf(x, 4), "km") + " behind", W * 0.5, H * 0.08, C.warm, fs + 1); label(g, `μ = ${nf(mu / D2R, 3)}°, h = ${nf(P.h)} km`, W * 0.96, H * 0.94, C.ice, fs - 1, "right"); },
    readout: (P) => roTex(P, T`\tan\mu = \frac{1}{\sqrt{M^2 - 1}} \Rightarrow x = h\sqrt{M^2-1} = ${fmt(P.h)}\sqrt{${fmt(P.M)}^2 - 1}`, fmt(cdX(P), 4), T`\mathrm{km}`) };

  const obl = (M, th) => { const b = betaOf(M, th * D2R); if (b == null) return null; const Mn = M * Math.sin(b); return { b, r: 1 + 2 * GAM / (GAM + 1) * (Mn * Mn - 1) }; };
  // diamond airfoil at zero incidence (Euler solution of the upper half)
  V["g-uni-diamond"] = {
    params: [par("M", "Flight Mach M₁", "", 2, 1.6, 4, 0.1), par("th", "Half-angle δ", "°", 5, 3, 10, 0.5)],
    ans: (P) => { const o = obl(P.M, P.th); return o ? o.r : NaN; },
    fem: { tpl: "diamond", field: "p", P: (P) => ({ M: P.M, th: P.th }),
      // the wing's upper half outlined (the section is symmetric: only the top half is solved)
      over(g, M, P) { const ym = 0.3 * Math.tan(P.th * D2R); poly(g, [[M.X(0.25), M.Y(0)], [M.X(0.55), M.Y(ym)], [M.X(0.85), M.Y(0)]], "rgba(230,236,245,.9)", "#fff", 2); },
      labels: (P) => [{ probe: "front face", fx: (v) => `front face: ${shown(P, "p₂/p₁", nf(v / 1e5, 3), "")}`, q: !!P._quiz }, { probe: "rear face", fx: (v) => `rear face: p/p₁ = ${nf(v / 1e5, 3)} (suction)` }] },
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), cy = H * 0.52, x1 = W * 0.28, c = W * 0.5, th = Math.max(P.th, 4) * D2R, xm = x1 + c / 2, ym = c / 2 * Math.tan(th), x2 = x1 + c, o = obl(P.M, P.th), b = o ? o.b : 0.6, L = H * 0.42;
      poly(g, [[x1, cy], [xm, cy - ym], [x2, cy], [xm, cy + ym]], "rgba(214,230,255,.25)", LINE, 2); for (const s of [-1, 1]) { line(g, [[x1, cy], [x1 + L / Math.tan(b), cy + s * L]], C.warm, 2.5); line(g, [[x2, cy], [x2 + L / Math.tan(b), cy + s * L]], C.warm, 1.5);
        for (let k = 0; k < 4; k++) { const a = Math.asin(1 / P.M) + k * 0.08; line(g, [[xm, cy + s * ym], [xm + L * 0.8 / Math.tan(a + th), cy + s * (ym + L * 0.8)]], "rgba(127,231,255,.5)", 1); } }
      for (const dy of [-0.25, 0, 0.25]) arrow(g, W * 0.03, cy + dy * H, W * 0.18, cy + dy * H, GIV, 2, 8); label(g, `M₁ = ${nf(P.M)}`, W * 0.1, cy - H * 0.32, GIV, fs);
      label(g, `δ = ${nf(P.th)}°`, x1 + 40, cy - 10, GIV, fs - 1, "left"); label(g, "shock", x1 + L * 0.5 / Math.tan(b), cy - L * 0.5 - 10, C.warm, fs - 1); label(g, "expansion fan", xm + 40, cy - ym - L * 0.55, field, fs - 1, "left");
      label(g, ask("p₂/p₁") + " on the front faces", W * 0.5, H * 0.94, ASK, fs); },
    readout: (P) => { const o = obl(P.M, P.th); if (!o) return T`\text{shock detaches: no weak solution}`; const Mn = P.M * Math.sin(o.b);
      return roTex(P, T`\beta = ${fmt(o.b / D2R, 2)}^\circ,\ M_{n1} = ${fmt(Mn, 3)},\ \frac{p_2}{p_1} = 1 + \frac{2\gamma}{\gamma+1}(M_{n1}^2 - 1)`, fmt(o.r, 4), ""); } };

  const nrm = (M) => ({ r: 1 + 2 * GAM / (GAM + 1) * (M * M - 1), M2: Math.sqrt((1 + 0.2 * M * M) / (GAM * M * M - 0.2)), rho: 2.4 * M * M / (0.4 * M * M + 2) });
  V["g-uni-normal"] = {
    params: [par("M", "Mach number M₁", "", 5, 1.2, 8, 0.1)],
    ans: (P) => nrm(P.M).r,
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), cx = W * 0.62, cy = H * 0.5, R = Math.min(W, H) * 0.25;
      g.fillStyle = "rgba(160,190,230,.25)"; g.beginPath(); g.arc(cx + R * 1.2, cy, R * 1.3, PI * 0.72, PI * 1.28); g.lineTo(cx + R * 1.6, cy - R * 0.9); g.lineTo(cx + R * 1.6, cy + R * 0.9); g.closePath(); g.fill(); g.strokeStyle = LINE; g.lineWidth = 2; g.stroke();
      g.strokeStyle = C.warm; g.lineWidth = 2.5; g.beginPath(); g.ellipse(cx + R * 0.1, cy, R * 0.6, R * 1.5, 0, PI * 0.6, PI * 1.4); g.stroke();
      for (const dy of [-0.6, 0, 0.6]) arrow(g, W * 0.05, cy + dy * R, W * 0.3, cy + dy * R, GIV, 2, 8); label(g, `M₁ = ${nf(P.M)}`, W * 0.16, cy - R * 0.9, GIV, fs);
      label(g, "normal shock on the centre line", cx - R * 0.7, cy + R * 1.2, GIV, fs - 1); label(g, ask("p₂/p₁"), cx - R * 0.2, cy - R * 1.2, ASK, fs); },
    draw(g, W, H, t, P) { bg(g, W, H); const fs = fsz(W), o = nrm(P.M), xs = W * 0.5, y = H * 0.45, h = H * 0.3;
      g.fillStyle = "rgba(51,181,255,.08)"; g.fillRect(0, y - h, xs, 2 * h); g.fillStyle = `rgba(255,90,54,${0.08 + 0.3 * vis(o.r, 1, 80)})`; g.fillRect(xs, y - h, W - xs, 2 * h);
      line(g, [[xs, y - h], [xs, y + h]], C.warm, 4); const v1 = 120, v2 = v1 / o.rho, sp1 = 1.2, n1 = 18, n2 = Math.round(18 * Math.min(6, o.rho));
      for (let i = 0; i < n1; i++) { const u = (rnd(i) + t * v1 / xs) % 1; circ(g, u * xs, y - h + 2 * h * rnd(i + 30), 2.3, "rgba(214,230,255,.8)"); }
      for (let i = 0; i < n2; i++) { const u = (rnd(i + 60) + t * v2 / (W - xs)) % 1; circ(g, xs + u * (W - xs), y - h + 2 * h * rnd(i + 90) + Math.sin(t * 20 + i) * 1.5, 2.3, "rgba(255,179,64,.85)"); }
      label(g, `M₁ = ${nf(P.M)}`, xs * 0.5, y - h - 14, C.ice, fs); label(g, `M₂ = ${qz(P, nf(o.M2, 3))}, ρ₂/ρ₁ = ${qz(P, nf(o.rho, 3))}`, xs + (W - xs) / 2, y - h - 14, C.warm, fs - 1);
      if (W >= 340) { const bx = W * 0.3, by = H * 0.92, mx = W * 0.4; g.fillStyle = "rgba(51,181,255,.7)"; g.fillRect(bx, by - 8, mx / o.r, 8); g.fillStyle = "rgba(255,90,54,.8)"; g.fillRect(bx, by - 20, mx, 8); label(g, "p₁", bx - 14, by - 4, C.cold, fs - 2); label(g, "p₂", bx - 14, by - 16, C.hot, fs - 2); }
      label(g, shown(P, "p₂/p₁", nf(o.r, 3), ""), W * 0.82, H * 0.86, C.hot, fs); label(g, "the air slows, squeezes and heats in a hair's width", W * 0.5, H * 0.06, C.dim, fs - 1); },
    readout: (P) => roTex(P, T`\frac{p_2}{p_1} = 1 + \frac{2\gamma}{\gamma+1}(M_1^2 - 1) = 1 + \frac{2.8}{2.4}(${fmt(P.M)}^2 - 1)`, fmt(nrm(P.M).r, 3), "") };

  // leading edge of a Mach 3 reconnaissance jet's wing: the air is brought to rest at the stagnation line
  const lzT0 = (P) => P.T * (1 + 0.2 * P.M * P.M) - 273.15;
  const nose = (g, x, y, L, t0, fill) => { g.beginPath(); for (let i = 0; i <= 40; i++) { const s = i / 40, xx = x + L * s * s; g.lineTo(xx, y - t0 * Math.sqrt(s) * (1 - 0.3 * s)); } for (let i = 40; i >= 0; i--) { const s = i / 40, xx = x + L * s * s; g.lineTo(xx, y + t0 * Math.sqrt(s) * (1 - 0.3 * s) * 0.7); } g.closePath(); g.fillStyle = fill; g.fill(); g.strokeStyle = LINE; g.lineWidth = 2; g.stroke(); };
  V["g-uni-sr71"] = {
    params: [par("M", "Flight Mach M", "", 3.2, 1, 3.5, 0.05), par("T", "Outside air temperature T", "K", 218, 200, 250, 1)],
    ans: lzT0,
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), x = W * 0.35, y = H * 0.5; nose(g, x, y, W * 0.55, H * 0.22, "rgba(60,64,80,.8)");
      for (const dy of [-0.3, -0.15, 0.15, 0.3]) arrow(g, W * 0.04, y + dy * H, W * 0.22, y + dy * H, GIV, 2, 8); arrow(g, W * 0.04, y, x - 14, y, GIV, 2, 8); circ(g, x, y, 6, ASK); label(g, "stagnation line", x - 12, y + 22, ASK, fs - 1, "right");
      label(g, `M = ${nf(P.M)}, T = ${nf(P.T)} K`, W * 0.14, y - H * 0.38, GIV, fs); label(g, "titanium wing, cut through", x + W * 0.3, y + H * 0.28, GIV, fs - 1); label(g, ask("T₀") + " in °C", x + W * 0.25, y - H * 0.3, ASK, fs); },
    draw(g, W, H, t, P) { bg(g, W, H); const fs = fsz(W), x = W * 0.38, y = H * 0.52, T0 = lzT0(P), hot = Math.max(0, Math.min(1, (T0 - 0) / 450));
      const gr = g.createRadialGradient(x, y, 2, x, y, W * 0.22); gr.addColorStop(0, `rgba(255,${Math.round(200 - 150 * hot)},60,${0.3 + 0.6 * hot})`); gr.addColorStop(1, "rgba(60,64,80,.85)"); nose(g, x, y, W * 0.5, H * 0.22, gr);
      for (let k = -3; k <= 3; k++) { const y0 = y + k * H * 0.09; parts(g, 7, t, 0.3, (u, i) => { const X = W * 0.02 + u * W * 0.95; if (k === 0) return X < x - 4 ? [Math.min(X, x - 6 - 40 * (1 - (X - W * 0.02) / (x - W * 0.02)) ** 2 * 0), y0] : null;
        const push = Math.exp(-Math.max(0, x - X) / (W * 0.08)), dir = Math.sign(k); return [X, y0 + dir * push * H * 0.11 * (1.4 - Math.abs(k) * 0.3)]; }, "rgba(220,240,255,.75)", 2); }
      gauge(g, W * 0.82, H * 0.3, Math.min(W, H) * 0.13, Math.min(1, Math.max(0, T0 / 500)), hot > 0.6 ? "#ff5a36" : C.warm, `${qz(P, nf(T0, 4))} °C`, fs); label(g, shown(P, "T₀", nf(T0, 4), "°C"), W * 0.82, H * 0.52, C.warm, fs + 1);
      label(g, `T₀ = T (1 + 0.2 M²): ${nf(1 + 0.2 * P.M * P.M, 3)} × the outside air`, W * 0.82, H * 0.62, C.dim, fs - 2); label(g, `M = ${nf(P.M)}, T = ${nf(P.T)} K (${nf(P.T - 273.15, 3)} °C)`, 10, H * 0.95, C.ice, fs - 1, "left"); },
    readout: (P) => roTex(P, T`T_0 = T\left(1 + \frac{\gamma - 1}{2} M^2\right) = ${fmt(P.T)} \times (1 + 0.2 \times ${fmt(P.M)}^2) = ${fmt(P.T * (1 + 0.2 * P.M * P.M), 1)}\ \mathrm{K}`, fmt(lzT0(P), 4), T`^\circ\mathrm{C}`) };

  // flat plate at an angle of attack: expansion fan on top, oblique shock below
  const pr0 = (M) => (1 + 0.2 * M * M) ** 3.5, plU = (P) => machFromNu(nuPM(P.M) + P.al * D2R);
  V["g-uni-plate"] = {
    params: [par("M", "Flight Mach M₁", "", 2.5, 1.5, 4, 0.1), par("al", "Angle of attack α", "°", 5, 1, 10, 0.5)],
    ans: plU,
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), cx = W * 0.5, cy = H * 0.5, L = W * 0.3, al = Math.max(P.al, 3) * D2R, xl = cx - L * Math.cos(al), yl = cy - L * Math.sin(al), xt = cx + L * Math.cos(al), yt = cy + L * Math.sin(al);
      line(g, [[xl, yl], [xt, yt]], "#e8edf3", 4); for (const dy of [-0.25, 0, 0.25]) arrow(g, W * 0.03, cy + dy * H, W * 0.16, cy + dy * H, GIV, 2, 8); label(g, `M₁ = ${nf(P.M)}`, W * 0.1, cy - H * 0.33, GIV, fs);
      for (let k = 0; k < 5; k++) { const a = Math.asin(1 / P.M) - al + k * 0.06; line(g, [[xl, yl], [xl + H * 0.35 / Math.tan(Math.max(0.15, a + 0.2)), yl - H * 0.35]], "rgba(127,231,255,.55)", 1); } label(g, "expansion fan", xl + 30, yl - H * 0.38, field, fs - 1, "left");
      const o = obl(P.M, P.al), b = o ? o.b : 0.6; line(g, [[xl, yl], [xl + H * 0.4 / Math.tan(b - al), yl + H * 0.4]], C.warm, 2.5); label(g, "shock", xl + 10, yl + H * 0.3, C.warm, fs - 1, "left");
      g.strokeStyle = GIV; g.lineWidth = 1.2; g.beginPath(); g.arc(cx, cy, 50, PI, PI + al); g.stroke(); line(g, [[cx - 70, cy], [cx, cy]], "rgba(255,255,255,.3)", 1, [3, 3]); label(g, `α = ${nf(P.al)}°`, cx - 80, cy - 16, GIV, fs - 1, "right");
      label(g, ask("M") + " on the upper surface", cx + 20, cy - H * 0.2, ASK, fs, "left"); },
    draw(g, W, H, t, P) { bg(g, W, H); const fs = fsz(W), cx = W * 0.45, cy = H * 0.52, L = W * 0.28, al = P.al * D2R, xl = cx - L * Math.cos(al), yl = cy - L * Math.sin(al), xt = cx + L * Math.cos(al), yt = cy + L * Math.sin(al), Mu = plU(P), o = obl(P.M, P.al), pu = pr0(P.M) / pr0(Mu), pl = o ? o.r : NaN;
      const mu1 = Math.asin(1 / P.M), bl = o ? o.b - al : mu1; for (let k = 0; k < 8; k++) { const y0 = H * (0.06 + 0.125 * k), up = y0 < yl, xs = up ? xl + (yl - y0) / Math.tan(mu1) : xl + (y0 - yl) / Math.tan(bl), xe = xs + (xt - xl);
        parts(g, 6, t, 0.22, (u) => { const x = W * ((u + k * 0.137) % 1); return [x, y0 + Math.tan(al) * Math.max(0, Math.min(x, xe) - xs)]; }, up ? field : "rgba(255,190,120,.85)", 2.2); }
      const gr = (p) => p > 1 ? `rgba(255,90,54,${Math.min(0.85, (p - 1) * 0.8)})` : `rgba(51,181,255,${Math.min(0.85, (1 - p) * 1.5)})`; line(g, [[xl, yl + 4], [xt, yt + 4]], gr(pl), 7); line(g, [[xl, yl - 4], [xt, yt - 4]], gr(pu), 7); line(g, [[xl, yl], [xt, yt]], "#e8edf3", 3);
      for (let k = 0; k < 5; k++) { const a = Math.asin(1 / P.M) - al + k * 0.05; line(g, [[xl, yl], [xl + H * 0.4 / Math.tan(Math.max(0.12, a + 0.2)), yl - H * 0.4]], "rgba(127,231,255,.35)", 1); } if (o) line(g, [[xl, yl], [xl + H * 0.42 / Math.tan(o.b - al), yl + H * 0.42]], C.warm, 2);
      for (let k = 1; k <= 4; k++) { const x = xl + (xt - xl) * k / 5, y = yl + (yt - yl) * k / 5; arrow(g, x, y + 4, x, y - 30 - 10 * (pl - pu), "rgba(255,255,255,.6)", 1.5, 6); } label(g, "lift", xt - 20, yt - 60, C.dim, fs - 1);
      label(g, shown(P, "M_upper", nf(Mu, 4), ""), W * 0.82, H * 0.12, C.warm, fs + 1); label(g, `upper p/p₁ = ${qz(P, nf(pu, 3))}`, W * 0.82, H * 0.22, field, fs - 1); label(g, `lower p/p₁ = ${o ? nf(pl, 3) : "—"}`, W * 0.18, H * 0.92, "#ffbe78", fs - 1); },
    readout: (P) => roTex(P, T`\nu(M_1) = ${fmt(nuPM(P.M) / D2R, 2)}^\circ;\ \nu(M_2) = \nu(M_1) + \alpha = ${fmt(nuPM(P.M) / D2R + P.al, 2)}^\circ \Rightarrow M_2`, fmt(plU(P), 4), "") };

  // leaking scuba tank: the jet through a small hole is choked
  const scM = (P) => Math.sqrt(GAM / 287) * (2 / 2.4) ** 3 * P.p0 * 1e5 * PI * (P.d / 2000) ** 2 / Math.sqrt(293) * 1000;
  const tank = (g, x, y, w, h) => { g.fillStyle = "rgba(240,200,60,.55)"; g.beginPath(); g.moveTo(x - w / 2, y); g.lineTo(x - w / 2, y - h + w / 2); g.arc(x, y - h + w / 2, w / 2, PI, 0); g.lineTo(x + w / 2, y); g.closePath(); g.fill(); g.strokeStyle = LINE; g.lineWidth = 2; g.stroke();
    poly(g, [[x - 6, y - h - 2], [x + 6, y - h - 2], [x + 6, y - h - 16], [x - 6, y - h - 16]], "#9aa6b6"); poly(g, [[x + 6, y - h - 12], [x + 18, y - h - 12], [x + 18, y - h - 6], [x + 6, y - h - 6]], "#9aa6b6"); };
  V["g-uni-scuba"] = {
    params: [par("p0", "Tank pressure p₀", "bar", 200, 50, 300, 5), par("d", "Hole diameter d", "mm", 1, 0.5, 3, 0.1)],
    ans: scM,
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), x = W * 0.3, y = H * 0.9, h = H * 0.62, w = W * 0.14; tank(g, x, y, w, h); const jx = x + 18, jy = y - h - 9;
      for (let k = 0; k < 4; k++) { const xx = jx + 10 + k * 22; poly(g, [[xx, jy], [xx + 11, jy - 6], [xx + 22, jy], [xx + 11, jy + 6]], null, "rgba(127,231,255,.6)", 1); } label(g, "under-expanded jet (shock diamonds)", jx + 50, jy - 22, field, fs - 1, "left");
      label(g, `air at p₀ = ${nf(P.p0)} bar, T₀ = 20 °C`, x, y - h * 0.5, "#fff", fs - 1); label(g, `hole d = ${nf(P.d)} mm`, jx + 6, jy + 22, GIV, fs - 1, "left"); label(g, ask("ṁ") + " (leak rate)", W * 0.72, H * 0.55, ASK, fs + 1); label(g, "γ = 1.4, R = 287 J/(kg·K)", W * 0.72, H * 0.65, GIV, fs - 1); },
    draw(g, W, H, t, P) { bg(g, W, H); const fs = fsz(W), x = W * 0.22, y = H * 0.92, h = H * 0.64, w = W * 0.12, md = scM(P), jx = x + 18, jy = y - h - 9, n = 3 + Math.round(4 * vis(P.p0, 50, 300)), cs = 10 + 4 * P.d;
      tank(g, x, y, w, h); for (let k = 0; k < n; k++) { const xx = jx + 6 + k * cs * 2, fl = 0.5 + 0.3 * Math.sin(t * 20 + k); poly(g, [[xx, jy], [xx + cs, jy - cs * 0.45], [xx + 2 * cs, jy], [xx + cs, jy + cs * 0.45]], `rgba(127,231,255,${0.12 * fl})`, `rgba(127,231,255,${0.7 * fl})`, 1.2); }
      parts(g, 30, t, 1.6, (u, i) => [jx + u * W * 0.6, jy + (rnd(i) - 0.5) * (6 + u * 60)], "rgba(220,240,255,.6)", 1.6); label(g, "throat: air at the speed of sound (choked)", jx + 10, jy + 30, C.dim, fs - 2, "left");
      gauge(g, W * 0.75, H * 0.62, Math.min(W, H) * 0.14, P.p0 / 300, C.warm, `${nf(P.p0)} bar`, fs); label(g, shown(P, "ṁ", nf(md, 4), "g/s"), W * 0.75, H * 0.8, C.warm, fs + 1);
      const mt = P.p0 * 1e5 * 0.012 / (287 * 293); label(g, `a 12 L tank at this pressure holds ${nf(mt, 3)} kg of air`, W * 0.75, H * 0.9, C.dim, fs - 2); },
    readout: (P) => roTex(P, T`\dot m = A^* p_0 \sqrt{\frac{\gamma}{R T_0}}\left(\frac{2}{\gamma+1}\right)^{\frac{\gamma+1}{2(\gamma-1)}} = 0.0404\,\frac{${fmt(P.p0 * 1e5)} \times ${fmt(PI * (P.d / 2000) ** 2)}}{\sqrt{293}}\ \mathrm{kg/s}`, fmt(scM(P), 4), T`\mathrm{g/s}`) };

  const pitot = (M) => { const a = (2.4 * M * M / 2) ** 3.5, b = (2.4 / (2.8 * M * M - 0.4)) ** 2.5; return a * b; };   // Rayleigh pitot formula p₀₂/p₁
  V["g-uni-pitot"] = {
    params: [par("M", "Free-stream Mach M₁", "", 2, 1.05, 5, 0.05)],
    ans: (P) => pitot(P.M),
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), cy = H * 0.5, xp = W * 0.55; poly(g, [[xp, cy - 8], [W * 0.85, cy - 8], [W * 0.85, cy + 8], [xp, cy + 8]], "rgba(160,190,230,.25)", LINE, 2);
      line(g, [[W * 0.85, cy], [W * 0.85, cy + H * 0.25]], LINE, 2); g.strokeStyle = C.warm; g.lineWidth = 2.5; g.beginPath(); g.ellipse(xp + 10, cy, 30, H * 0.25, 0, PI * 0.6, PI * 1.4); g.stroke();
      for (const dy of [-0.2, 0, 0.2]) arrow(g, W * 0.05, cy + dy * H, W * 0.3, cy + dy * H, GIV, 2, 8); label(g, `M₁ = ${nf(P.M)}, p₁`, W * 0.16, cy - H * 0.3, GIV, fs);
      label(g, "bow shock", xp - 30, cy - H * 0.3, GIV, fs - 1); label(g, ask("p₀₂/p₁") + " (tube reading)", W * 0.7, cy + H * 0.36, ASK, fs); },
    draw(g, W, H, t, P) { bg(g, W, H); const fs = fsz(W), r = pitot(P.M), cy = H * 0.45, xp = W * 0.5, st = 12 + 30 / P.M;
      g.fillStyle = "#8a96a3"; g.fillRect(xp, cy - 7, W * 0.3, 14); g.fillRect(xp + W * 0.3 - 7, cy, 14, H * 0.22);
      g.strokeStyle = C.warm; g.lineWidth = 3; g.beginPath(); g.ellipse(xp + st, cy, st * 1.2, H * 0.28, 0, PI * 0.62, PI * 1.38); g.stroke();
      for (let i = 0; i < 26; i++) { const u = (rnd(i) + t * 0.4) % 1, yy = cy + (rnd(i + 5) - 0.5) * H * 0.6, x = W * 0.03 + (xp - W * 0.03) * u; if (Math.abs(yy - cy) < 10 && u > 0.9) continue; circ(g, x, yy, 2, u > 0.85 ? "rgba(255,179,64,.85)" : "rgba(214,230,255,.7)"); }
      const gx = xp + W * 0.3, gy = cy + H * 0.36; gauge(g, gx, gy, Math.min(W * 0.08, 34), cl(Math.log10(r) / Math.log10(40), 0, 1), C.warm, shown(P, "p₀₂/p₁", nf(r, 4), ""), fs);
      label(g, `M₁ = ${nf(P.M)}`, 10, H * 0.06, C.ice, fs, "left"); label(g, "the tube feels the pressure behind the shock, brought to rest", W * 0.4, H * 0.93, C.dim, fs - 1); },
    readout: (P) => roTex(P, T`\frac{p_{02}}{p_1} = \left[\frac{(\gamma+1)^2 M_1^2}{4\gamma M_1^2 - 2(\gamma-1)}\right]^{\frac{\gamma}{\gamma-1}} \frac{1-\gamma+2\gamma M_1^2}{\gamma+1}`, fmt(pitot(P.M), 4), "") };

  FS.probVizRegister();
})(FS);
