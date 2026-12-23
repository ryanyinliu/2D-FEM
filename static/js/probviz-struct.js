/* Copyright (c) 2026 Ryan Liu. All rights reserved. Multiphysics Studio Student - proprietary; see LICENSE.md.
   Copying, redistributing or reselling this file or the app is prohibited without written permission. */
/* probviz-struct.js - the structural problems' figures and live views (see probviz.js). Every live view here is a
   finite-element result (lessonsim.js studies, solved when the values change), except the shaft (exact elasticity
   solution of a round bar in bending and torsion, drawn over its section) and Mohr's circle (a stress transformation). */
(function (FS) {
  "use strict";
  if (!FS.probVizKit) return;
  const K = FS.animKit, { C, bg, arrow, label, graph, lut, fmt, nf, qz, T } = K, { V, par, fsz, bp, line, poly, circ, dimH, dimV, hatchBox, ground, wallV, pin, roller, force, udl, curlArrow, ask, shown, roTex, GIV, ASK, LINE } = FS.probVizKit;
  const PI = Math.PI;
  const MP = (x) => nf(x, 3);

  // a ring spanner on a hexagonal nut, handle to the right (spanner)
  const hexNut = (g, x, y, r) => poly(g, [0, 1, 2, 3, 4, 5].map((i) => [x + r * Math.cos(i * PI / 3 + PI / 6), y + r * Math.sin(i * PI / 3 + PI / 6)]), "rgba(160,190,230,.25)", LINE, 1.5);
  V["s-hs-spanner"] = {
    params: [par("F", "Your push F", "N", 300, 50, 600, 10), par("L", "Reach L", "m", 0.35, 0.15, 0.5, 0.01)],
    ans: (P) => P.F * P.L,
    fem: { tpl: "spanner", field: "sxx", P: (P) => ({ F: P.F, L: P.L }),
      labels: (P) => [{ probe: "nut", fx: () => `nut turned by ${shown(P, "T", nf(P.F * P.L), "N·m")}`, q: !!P._quiz }, { probe: "handle root, top", text: "handle beside the jaw, top edge: {v}", keep: true }, { probe: "hand", text: `push ${nf(P.F)} N down here`, keep: true }] },
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), x0 = W * 0.16, y = H * 0.5, s = W * 0.7 / 0.5, x1 = x0 + P.L * s, ro = Math.max(14, 0.024 * s), hh = Math.max(8, 0.024 * s);
      poly(g, [[x0 + ro * 0.85, y - hh / 2], [x1, y - hh / 2], [x1, y + hh / 2], [x0 + ro * 0.85, y + hh / 2]], "rgba(214,230,255,.22)", LINE, 2); circ(g, x0, y, ro, "rgba(214,230,255,.22)", LINE, 2); hexNut(g, x0, y, ro * 0.55); circ(g, x0, y, 2.5, LINE);
      for (let i = -2; i <= 2; i++) circ(g, x0 + i * ro * 0.9, y + ro * 2.6, 3, null, "rgba(214,230,255,.35)", 1); label(g, "wheel", x0, y + ro * 3.3, GIV, fs - 1);
      force(g, x1 - 8, y - hh / 2 - H * 0.24, x1 - 8, y - hh / 2 - 2, null, C.warm); label(g, `F = ${nf(P.F)} N`, x1 - 8, y - hh / 2 - H * 0.28, C.warm, fs);
      dimH(g, x0, x1 - 8, y + hh / 2 + H * 0.12, `L = ${nf(P.L)} m`, GIV, fs, true); curlArrow(g, x0, y, ro * 1.6, -2.4, -0.7, ASK); label(g, ask("T") + " on the nut", x0, y - ro * 2.3, ASK, fs); },
    readout: (P) => roTex(P, T`T = F L = ${fmt(P.F)} \times ${fmt(P.L)}`, fmt(P.F * P.L), T`\mathrm{N\,m}`) };

  V["s-hs-reactions"] = {
    params: [par("W", "Truck weight W", "kN", 30, 5, 100, 1), par("L", "Span L", "m", 12, 4, 20, 0.5), par("a", "Distance from the left support a", "m", 4, 0.5, 19.5, 0.1)],
    ans: (P) => P.W * (P.L - Math.min(P.a, P.L)) / P.L,
    fem: { tpl: "ssbeam", field: "sxx", style: { deform: 0.4 }, P: (P) => ({ W: P.W, L: P.L, a: Math.min(P.a, P.L - 0.2), mesh: "std" }),
      labels: (P) => { const a = Math.min(P.a, P.L - 0.2), RL = P.W * (P.L - a) / P.L; return [{ probe: "left support", text: `${shown(P, "R_L", nf(RL), "kN")} ↑`, q: !!P._quiz }, { probe: "right support", text: `R_R = ${qz(P, nf(P.W - RL))} kN ↑`, q: !!P._quiz },
        { at: [a, 0.6], text: `W = ${nf(P.W)} kN ↓` }, { probe: "under the load, bottom", text: "bottom stretched most under the load: {v}", keep: true }]; } },
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), x0 = W * 0.1, x1 = W * 0.9, y = H * 0.48, th = H * 0.05, xa = x0 + (x1 - x0) * Math.min(P.a, P.L) / P.L;
      poly(g, [[x0, y - th], [x1, y - th], [x1, y], [x0, y]], "rgba(214,230,255,.25)", LINE, 2); pin(g, x0, y, 11); roller(g, x1, y, 11);
      force(g, xa, y - th - H * 0.25, xa, y - th - 2, null, C.warm); label(g, `W = ${nf(P.W)} kN`, xa, y - th - H * 0.29, C.warm, fs);
      dimH(g, x0, xa, y - th - 14, `a = ${nf(P.a)} m`, GIV, fs); dimH(g, x0, x1, H * 0.86, `L = ${nf(P.L)} m`, GIV, fs, true);
      force(g, x0 - 24, y + H * 0.3, x0 - 24, y + 6, null, ASK); label(g, ask("R_L"), x0 + 8, y + H * 0.33, ASK, fs, "left"); force(g, x1 + 24, y + H * 0.3, x1 + 24, y + 6, null, GIV); label(g, "R_R", x1 - 8, y + H * 0.33, GIV, fs, "right"); },
    readout: (P) => roTex(P, T`\sum M_R = 0:\ R_L = \frac{W (L - a)}{L} = \frac{${fmt(P.W)} \times (${fmt(P.L)} - ${fmt(P.a)})}{${fmt(P.L)}}`, fmt(P.W * (P.L - Math.min(P.a, P.L)) / P.L), T`\mathrm{kN}`) };

  V["s-hs-stress"] = {
    params: [par("F", "Load F", "kN", 5, 0.5, 30, 0.1), par("d", "Rod diameter d", "mm", 10, 4, 30, 0.5)],
    ans: (P) => P.F * 1000 / (PI * P.d * P.d / 4),
    fem: { tpl: "rod", field: "sxx", P: (P) => ({ F: P.F, d: P.d, mat: "steel", mesh: "std" }),
      labels: (P) => [{ probe: "middle of the rod", text: "stress in the rod: {v}" }, { probe: "pulled end", text: `F = ${nf(P.F)} kN pulls here` }, { at: [0, P.d / 2], text: "ceiling end (the hanger is shown lying down)" }] },
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), x = W * 0.4, y0 = H * 0.12, y1 = H * 0.66, w = Math.max(6, W * 0.018);
      hatchBox(g, W * 0.2, y0 - 14, W * 0.6, y0); line(g, [[W * 0.2, y0], [W * 0.6, y0]], LINE, 2); poly(g, [[x - w / 2, y0], [x + w / 2, y0], [x + w / 2, y1], [x - w / 2, y1]], "rgba(214,230,255,.3)", LINE, 2);
      poly(g, [[x - 26, y1], [x + 26, y1], [x + 26, y1 + 26], [x - 26, y1 + 26]], "rgba(214,230,255,.15)", LINE, 1.5); force(g, x, y1 + 30, x, H * 0.95, null, C.warm); label(g, `F = ${nf(P.F)} kN`, x + 14, H * 0.9, C.warm, fs, "left");
      circ(g, W * 0.75, H * 0.38, H * 0.08, "rgba(214,230,255,.3)", LINE, 2); dimH(g, W * 0.75 - H * 0.08, W * 0.75 + H * 0.08, H * 0.25, `d = ${nf(P.d)} mm`, GIV, fs); label(g, "section", W * 0.75, H * 0.52, GIV, fs - 1);
      label(g, ask("σ") + " in the rod", x + w + 10, (y0 + y1) / 2, ASK, fs, "left"); label(g, "steel, σ_y = 250 MPa", W * 0.75, H * 0.62, GIV, fs - 1); },
    readout: (P) => roTex(P, T`\sigma = \frac{F}{A} = \frac{4F}{\pi d^2} = \frac{4 \times ${fmt(P.F * 1000)}}{\pi \times ${fmt(P.d)}^2}`, fmt(P.F * 1000 / (PI * P.d * P.d / 4)), T`\mathrm{MPa}`) };

  V["s-hs-hooke"] = {
    params: [par("m", "Mass on top m", "kg", 0.5, 0.1, 1.5, 0.05), par("k", "Jelly stiffness k", "N/m", 200, 50, 1000, 5)],
    ans: (P) => P.m * 9.81 / P.k * 100,
    fem: { tpl: "block", field: "uy", style: { deform: 1 }, P: (P) => ({ F: P.m * 9.81, k: P.k, mesh: "std" }),
      labels: (P) => [{ probe: "top", fx: (v) => `top moves down ${qz(P, nf(-v / 10, 3))} cm`, q: !!P._quiz }, { at: [2.5, 5], text: `weight m g = ${nf(P.m * 9.81)} N on top` }] },
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), s = Math.min(W * 0.3, H * 0.45), x = W * 0.35, yb = H * 0.84, sq = s * 0.22;
      ground(g, W * 0.15, W * 0.85, yb, 9); poly(g, [[x, yb - s], [x + s, yb - s], [x + s, yb], [x, yb]], "rgba(61,220,132,.25)", "#3ddc84", 2); line(g, [[x - 8, yb - s + sq], [x + s + 8, yb - s + sq]], "rgba(61,220,132,.6)", 1.2, [5, 4]);
      poly(g, [[x + s * 0.3, yb - s - s * 0.3], [x + s * 0.7, yb - s - s * 0.3], [x + s * 0.7, yb - s], [x + s * 0.3, yb - s]], "rgba(214,230,255,.3)", LINE, 2); label(g, `m = ${nf(P.m)} kg`, x + s / 2, yb - s - s * 0.3 - 14, GIV, fs);
      dimV(g, x + s + 26, yb - s, yb - s + sq, ask("x"), ASK, fs); label(g, `jelly: k = ${nf(P.k)} N/m`, x - 10, yb - s / 2, GIV, fs, "right"); label(g, "g = 9.81 m/s²", W * 0.85, H * 0.12, GIV, fs); },
    readout: (P) => roTex(P, T`x = \frac{m g}{k} = \frac{${fmt(P.m)} \times 9.81}{${fmt(P.k)}}`, fmt(P.m * 9.81 / P.k * 100, 3), T`\mathrm{cm}`) };

  // a ring section with internal pressure (figures of the pipe problems)
  const ringFig = (g, W, H, ri, ro, txt) => { const cx = W * 0.36, cy = H * 0.52; circ(g, cx, cy, ro, "rgba(214,230,255,.28)", LINE, 2); circ(g, cx, cy, ri, "#0b1a33", LINE, 2);
    for (let k = 0; k < 10; k++) { const a = k / 10 * 2 * PI; arrow(g, cx + Math.cos(a) * ri * 0.45, cy + Math.sin(a) * ri * 0.45, cx + Math.cos(a) * (ri - 3), cy + Math.sin(a) * (ri - 3), C.cold, 1.5, 6); } return [cx, cy]; };

  // dam: water on the left against the vertical face, concrete triangle on rock (dam)
  V["s-hs-dam"] = {
    params: [par("H", "Height H", "m", 30, 10, 60, 1), par("b", "Base width b", "× H", 0.8, 0.6, 1.2, 0.05)],
    ans: (P) => 2400 * 9.81 * P.H / 2 / 1e6,
    fem: { tpl: "dam", field: "syy", P: (P) => ({ H: P.H, b: P.b }),
      labels: (P) => [{ probe: "base, middle", fx: (v) => `base, middle: ${shown(P, "σ", nf(-v, 3), "MPa")} (squeezed)`, q: !!P._quiz }, { probe: "heel (upstream)", text: "heel: {v}", keep: true }, { probe: "toe (downstream)", text: "toe: {v}", keep: true }, { at: [-P.H * 0.25, P.H * 0.6], text: "lake" }] },
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), x0 = W * 0.36, yb = H * 0.74, s = Math.min(H * 0.55, W * 0.5 / P.b), yt = yb - s, x1 = x0 + P.b * s;
      g.fillStyle = "rgba(80,160,255,.25)"; g.fillRect(W * 0.04, yt + 4, x0 - W * 0.04, yb - yt - 4); line(g, [[W * 0.04, yt + 4], [x0, yt + 4]], "rgba(120,190,255,.8)", 1.5); label(g, "lake", W * 0.17, yt + s * 0.35, "rgba(150,200,255,.9)", fs);
      for (let i = 1; i <= 5; i++) { const yy = yt + 4 + (yb - yt - 4) * i / 6; arrow(g, x0 - 8 - 34 * i / 6, yy, x0 - 2, yy, "rgba(120,190,255,.8)", 1.2, 5); }
      poly(g, [[x0, yt], [x1, yb], [x0, yb]], "rgba(214,230,255,.2)", LINE, 2); hatchBox(g, W * 0.04, yb, W * 0.96, Math.min(H - 4, yb + H * 0.12)); line(g, [[W * 0.04, yb], [W * 0.96, yb]], LINE, 2);
      label(g, "concrete, ρc = 2400 kg/m³", x0 + P.b * s * 0.62, yb - s * 0.62, GIV, fs - 1, "left"); dimV(g, x0 - W * 0.24, yt, yb, `H = ${nf(P.H)} m`, GIV, fs); dimH(g, x0, x1, yb + H * 0.17, `b = ${nf(P.b * P.H)} m`, GIV, fs, true);
      for (let i = 0; i <= 4; i++) { const xx = x0 + (x1 - x0) * (0.1 + 0.2 * i); arrow(g, xx, yb + 2, xx, yb + 14, ASK, 1.5, 5); } label(g, ask("σ̄") + " on the rock", x1 + 6, yb + 10, ASK, fs, "left"); },
    readout: (P) => roTex(P, T`\bar\sigma = \frac{\rho_c g H}{2} = \frac{2400 \times 9.81 \times ${fmt(P.H)}}{2}\ \mathrm{Pa}`, fmt(2400 * 9.81 * P.H / 2 / 1e6), T`\mathrm{MPa}`) };

  // drawing pin pushed by a thumb (tack, axisymmetric)
  const tackS = (P) => P.F / (PI * (P.d / 2000) ** 2) / 1e6;
  V["s-hs-tack"] = {
    params: [par("F", "Thumb force F", "N", 20, 5, 60, 1), par("d", "Pin diameter d", "mm", 1, 0.6, 2, 0.05)],
    ans: tackS,
    fem: { tpl: "tack", field: "sxx", P: (P) => ({ F: P.F, d: P.d }),
      labels: (P) => [{ probe: "pin", fx: (v) => `pin: ${shown(P, "σ", nf(-v, 4), "MPa")} (squeezed)`, q: !!P._quiz }, { probe: "head", fx: () => `on the thumb: ${nf(P.F / (PI * 0.005 ** 2) / 1e6, 3)} MPa`, keep: true }, { at: [0, 0], text: "point in the cork" }] },
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), cx = W * 0.42, yh = H * 0.32, hw = W * 0.18, pl = H * 0.36, pw = Math.max(4, hw * 2 * P.d / 10);
      g.fillStyle = "rgba(200,160,110,.35)"; g.fillRect(W * 0.08, yh + pl * 0.6, W * 0.7, H * 0.3); label(g, "cork board", W * 0.16, yh + pl * 0.6 + 16, GIV, fs - 1, "left");
      poly(g, [[cx - pw / 2, yh], [cx + pw / 2, yh], [cx + pw / 2, yh + pl - 8], [cx, yh + pl], [cx - pw / 2, yh + pl - 8]], "rgba(214,230,255,.4)", LINE, 1.5); poly(g, [[cx - hw, yh - 10], [cx + hw, yh - 10], [cx + hw, yh], [cx - hw, yh]], "rgba(255,120,90,.6)", LINE, 1.5);
      g.fillStyle = "rgba(255,210,170,.5)"; g.beginPath(); g.ellipse(cx, yh - 34, hw * 0.9, 22, 0, 0, 2 * PI); g.fill(); label(g, "thumb", cx + hw, yh - 44, GIV, fs - 1, "left");
      force(g, cx - hw * 1.5, yh - 70, cx - hw * 1.5, yh - 20, null, C.warm); label(g, `F = ${nf(P.F)} N`, cx - hw * 1.5, yh - 82, C.warm, fs);
      dimH(g, cx - hw, cx + hw, yh - 62, "D = 10 mm", GIV, fs - 1); label(g, `d = ${nf(P.d)} mm`, cx + pw / 2 + 8, yh + pl * 0.3, GIV, fs - 1, "left"); label(g, ask("σ") + " in the pin", W * 0.8, yh + pl * 0.3, ASK, fs); },
    readout: (P) => roTex(P, T`\sigma = \frac{F}{\pi d^2/4} = \frac{${fmt(P.F)}}{\pi \times ${fmt(P.d / 1000, 4)}^2 / 4}\ \mathrm{Pa}`, fmt(tackS(P), 4), T`\mathrm{MPa}`) };

  // a closed tank seen side-on (cylinder with round ends)
  const tankFig = (g, W, H, opts) => { const cy = H * 0.5, R = H * 0.24, x0 = W * 0.2, x1 = W * 0.66;
    g.beginPath(); g.moveTo(x0, cy - R); g.lineTo(x1, cy - R); g.arc(x1, cy, R, -PI / 2, PI / 2); g.lineTo(x0, cy + R); g.arc(x0, cy, R, PI / 2, 1.5 * PI); g.closePath(); g.fillStyle = "rgba(214,230,255,.16)"; g.fill(); g.strokeStyle = LINE; g.lineWidth = 3; g.stroke(); return { cy, R, x0, x1 }; };

  // tall brick chimney on its own weight (tower)
  const chimH = (P) => P.s * 1e6 / (1900 * 9.81);
  V["s-hs-chimney"] = {
    params: [par("s", "Safe stress σ_safe", "MPa", 3, 1, 5, 0.1)],
    ans: chimH,
    fem: { tpl: "tower", field: "syy", P: (P) => ({ H: Math.min(300, chimH(P)) }),
      labels: (P) => [{ at: [0, chimH(P) * 0.97], fx: () => `top: ${shown(P, "H", nf(chimH(P), 4), "m")}`, q: !!P._quiz }, { probe: "base", text: "bottom bricks: {v}", keep: true }, { probe: "half way up", text: "half way up: {v}", keep: true }] },
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), cx = W * 0.42, yb = H * 0.88, yt = H * 0.08, w0 = W * 0.1, w1 = W * 0.07;
      poly(g, [[cx - w0 / 2, yb], [cx - w1 / 2, yt], [cx + w1 / 2, yt], [cx + w0 / 2, yb]], "rgba(220,120,90,.25)", LINE, 2);
      for (let i = 1; i < 14; i++) { const yy = yb - (yb - yt) * i / 14, ww = w0 + (w1 - w0) * i / 14; line(g, [[cx - ww / 2, yy], [cx + ww / 2, yy]], "rgba(255,180,150,.25)", 1); }
      ground(g, W * 0.15, W * 0.7, yb, 12); for (let i = 0; i < 5; i++) { const y0 = yt - 4 - i * 6; circ(g, cx + 6 + i * 7, y0, 4 + i * 1.5, "rgba(200,200,210,.12)"); }
      dimV(g, cx + W * 0.13, yt, yb, ask("H"), ASK, fs); for (const dx of [-0.3, 0, 0.3]) arrow(g, cx + dx * w0, yb - 18, cx + dx * w0, yb - 3, C.warm, 1.5, 5);
      label(g, `brick, ρ = 1900 kg/m³`, W * 0.66, H * 0.3, GIV, fs, "left"); label(g, `bottom bricks: σ = σ_safe = ${nf(P.s)} MPa`, W * 0.66, H * 0.8, GIV, fs - 1, "left"); },
    readout: (P) => roTex(P, T`H = \frac{\sigma_\text{safe}}{\rho g} = \frac{${fmt(P.s * 1e6)}}{1900 \times 9.81}`, fmt(chimH(P)), T`\mathrm{m}`) };

  // rubber pad sheared between two steel plates (mount)
  const mountX = (P) => P.F * P.h / 1000 / (P.G * 1e6 * 0.0075) * 1000;
  V["s-hs-mount"] = {
    params: [par("F", "Sideways push F", "N", 600, 50, 2000, 10), par("h", "Rubber height h", "mm", 20, 10, 40, 1), par("G", "Shear modulus G", "MPa", 1, 0.3, 3, 0.05)],
    ans: mountX,
    fem: { tpl: "mount", field: "sxy", style: { deform: 1 }, P: (P) => ({ F: P.F, h: P.h, G: P.G }),
      labels: (P) => [{ probe: "top plate", field: "disp", fx: (v) => `top plate slides ${shown(P, "x", nf(v, 3), "mm")}`, q: !!P._quiz }, { probe: "rubber, middle", text: "shear in the rubber: {v}", keep: true }] },
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), x0 = W * 0.2, x1 = W * 0.75, yb = H * 0.72, th = H * 0.05, rh = Math.max(16, H * 0.012 * P.h), sh = Math.min(0.3, mountX(P) / P.h) * rh;
      hatchBox(g, x0 - 20, yb, x1 + 20, yb + th); line(g, [[x0 - 20, yb], [x1 + 20, yb]], LINE, 2); label(g, "steel base (bolted to the car)", (x0 + x1) / 2, yb + th + 12, GIV, fs - 1);
      poly(g, [[x0, yb], [x1, yb], [x1 + sh, yb - rh], [x0 + sh, yb - rh]], "rgba(90,90,100,.55)", LINE, 2); label(g, `rubber, G = ${nf(P.G)} MPa`, (x0 + x1) / 2 + sh / 2, yb - rh / 2, "#dfe8f5", fs);
      poly(g, [[x0 + sh, yb - rh], [x1 + sh, yb - rh], [x1 + sh, yb - rh - th], [x0 + sh, yb - rh - th]], "rgba(214,230,255,.3)", LINE, 2); label(g, "steel plate (engine)", (x0 + x1) / 2, yb - rh - th - 12, GIV, fs - 1);
      force(g, x0 + sh - W * 0.14, yb - rh - th / 2, x0 + sh - 2, yb - rh - th / 2, null, C.warm); label(g, `F = ${nf(P.F)} N`, x0 + sh - W * 0.15, yb - rh - th / 2 - 14, C.warm, fs, "left");
      dimV(g, x1 + sh + 16, yb - rh, yb, `h = ${nf(P.h)} mm`, GIV, fs); dimH(g, x1, x1 + Math.max(sh, 10), yb - rh - th - 26, ask("x"), ASK, fs);
      label(g, "pad 150 mm long × 50 mm wide", (x0 + x1) / 2, H * 0.12, GIV, fs - 1); },
    readout: (P) => roTex(P, T`x = \frac{F h}{G A} = \frac{${fmt(P.F)} \times ${fmt(P.h / 1000)}}{${fmt(P.G * 1e6)} \times 0.0075}\ \mathrm{m}`, fmt(mountX(P)), T`\mathrm{mm}`) };

  // fuselage skin panel with a rivet hole (hole, quarter model)
  V["s-uni-panel"] = {
    params: [par("s", "Skin stress σ", "MPa", 80, 10, 150, 1), par("a", "Hole radius a", "mm", 5, 2, 15, 0.5)],
    ans: (P) => 3 * P.s,
    fem: { tpl: "hole", field: "sxx", P: (P) => ({ s: P.s, a: P.a, mat: "al6061", load: "pull" }),
      labels: (P) => [{ probe: "edge of the hole", fx: (v) => `edge of the hole: ${shown(P, "σ_max", nf(v, 3), "MPa")}`, q: !!P._quiz }, { probe: "far from the hole", text: "far away: {v}", keep: true }] },
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), cx = W * 0.5, cy = H * 0.5, pw = W * 0.5, ph = H * 0.56, r = Math.max(6, Math.min(ph * 0.2, ph * 0.02 * P.a));
      poly(g, [[cx - pw / 2, cy - ph / 2], [cx + pw / 2, cy - ph / 2], [cx + pw / 2, cy + ph / 2], [cx - pw / 2, cy + ph / 2]], "rgba(200,210,225,.2)", LINE, 2); circ(g, cx, cy, r, "#0b1a33", LINE, 2);
      for (const [dx, dy] of [[-0.35, -0.35], [0.35, -0.35], [-0.35, 0.35], [0.35, 0.35]]) circ(g, cx + dx * pw, cy + dy * ph, 3, "rgba(214,230,255,.4)");
      for (let i = 0; i < 5; i++) { const yy = cy - ph * 0.4 + ph * 0.2 * i; arrow(g, cx + pw / 2 + 2, yy, cx + pw / 2 + 30, yy, C.warm, 1.5, 6); arrow(g, cx - pw / 2 - 2, yy, cx - pw / 2 - 30, yy, C.warm, 1.5, 6); }
      label(g, `σ = ${nf(P.s)} MPa`, cx + pw / 2 + 16, cy - ph / 2 - 12, C.warm, fs); label(g, `a = ${nf(P.a)} mm`, cx + r + 6, cy - r - 8, GIV, fs - 1, "left");
      circ(g, cx, cy - r, 4, ASK); circ(g, cx, cy + r, 4, ASK); label(g, ask("σ_max") + " here", cx, cy + ph / 2 + 16, ASK, fs); label(g, "aluminium fuselage skin", cx, cy - ph / 2 - 30, GIV, fs - 1); },
    readout: (P) => roTex(P, T`\sigma_\text{max} = K_t \sigma = 3 \times ${fmt(P.s)}`, fmt(3 * P.s), T`\mathrm{MPa}`) };

  // pine shelf on two brackets with books (shelf, half model)
  const shelfD = (P) => 5 * P.w * P.L ** 4 / (384 * 10e9 * 0.25 * (P.h / 1000) ** 3 / 12) * 1000;
  V["s-uni-shelf"] = {
    params: [par("w", "Book load w", "N/m", 400, 50, 1000, 10), par("L", "Span L", "m", 1, 0.4, 1.5, 0.05), par("h", "Thickness h", "mm", 18, 12, 40, 1)],
    ans: shelfD,
    fem: { tpl: "shelf", field: "uy", style: { deform: 1 }, P: (P) => ({ w: P.w, L: P.L, h: P.h }),
      labels: (P) => [{ probe: "middle", fx: (v) => `middle sags ${shown(P, "δ", nf(-v, 3), "mm")}`, q: !!P._quiz }, { probe: "bracket", text: `bracket (half the shelf shown: it is symmetric)`, keep: true }] },
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), x0 = W * 0.14, x1 = W * 0.86, y = H * 0.5, th = Math.max(6, H * 0.0025 * P.h);
      wallV(g, x0 - 34, y - H * 0.35, y + H * 0.3, -1);
      for (const x of [x0, x1]) { poly(g, [[x - 34, y + th / 2], [x + 8, y + th / 2], [x - 34, y + th / 2 + 40]], "rgba(214,230,255,.12)", LINE, 1.5); }
      poly(g, [[x0 - 34, y - th / 2], [x1 + 30, y - th / 2], [x1 + 30, y + th / 2], [x0 - 34, y + th / 2]], "rgba(220,180,120,.3)", LINE, 2);
      const n = 16; for (let i = 0; i < n; i++) { const bx = x0 + (x1 - x0) * (i + 0.1) / n, bw = (x1 - x0) / n * 0.8, bh = H * (0.12 + 0.05 * ((i * 7) % 3)); poly(g, [[bx, y - th / 2], [bx + bw, y - th / 2], [bx + bw, y - th / 2 - bh], [bx, y - th / 2 - bh]], `hsla(${(i * 47) % 360},45%,55%,.35)`, "rgba(255,255,255,.3)", 1); }
      label(g, `books: w = ${nf(P.w)} N/m`, (x0 + x1) / 2, y - H * 0.28, C.warm, fs); dimH(g, x0, x1, y + H * 0.2, `L = ${nf(P.L)} m`, GIV, fs, true);
      g.strokeStyle = "rgba(255,90,54,.7)"; g.setLineDash([6, 4]); g.lineWidth = 1.5; g.beginPath(); for (let i = 0; i <= 30; i++) { const s = i / 30; g.lineTo(x0 + (x1 - x0) * s, y + th / 2 + 3 + H * 0.06 * Math.sin(PI * s)); } g.stroke(); g.setLineDash([]);
      label(g, ask("δ"), (x0 + x1) / 2, y + th / 2 + H * 0.14, ASK, fs); label(g, `pine, E = 10 GPa, 250 mm deep, h = ${nf(P.h)} mm`, W / 2, H * 0.93, GIV, fs - 1); },
    readout: (P) => { const I = 0.25 * (P.h / 1000) ** 3 / 12; return roTex(P, T`\delta = \frac{5 w L^4}{384 E I} = \frac{5 \times ${fmt(P.w)} \times ${fmt(P.L)}^4}{384 \times 10^{10} \times ${fmt(I)}}\ \mathrm{m}`, fmt(shelfD(P)), T`\mathrm{mm}`); } };

  // strip footing on soil (footing, half model)
  const ftS = (P) => { const al = 2 * Math.atan(P.B / (2 * P.z)); return P.q / PI * (al + Math.sin(al)); };
  V["s-uni-footing"] = {
    params: [par("q", "Footing pressure q", "kPa", 200, 50, 500, 10), par("B", "Footing width B", "m", 2, 0.5, 4, 0.1), par("z", "Depth z", "m", 2, 0.5, 6, 0.1)],
    ans: ftS,
    fem: { tpl: "footing", field: "syy", P: (P) => ({ q: P.q, B: P.B, z: P.z }),
      labels: (P) => [{ probe: "below the centre, depth z", fx: (v) => `depth ${nf(P.z)} m: ${shown(P, "σz", nf(-v * 1000, 3), "kPa")}`, q: !!P._quiz }, { probe: "edge of the footing", text: "edge of the footing: {v}", keep: true }] },
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), cx = W * 0.5, yg = H * 0.3, s = Math.min(W * 0.11, H * 0.6 / Math.max(P.z + 0.5, 2.5)), bw = P.B * s;
      g.fillStyle = "rgba(170,130,80,.18)"; g.fillRect(W * 0.04, yg, W * 0.92, H * 0.68); line(g, [[W * 0.04, yg], [W * 0.96, yg]], LINE, 2); label(g, "soil", W * 0.1, yg + 14, GIV, fs, "left");
      poly(g, [[cx - bw / 2, yg], [cx + bw / 2, yg], [cx + bw / 2, yg - H * 0.06], [cx - bw / 2, yg - H * 0.06]], "rgba(214,230,255,.3)", LINE, 2);
      poly(g, [[cx - bw * 0.15, yg - H * 0.06], [cx + bw * 0.15, yg - H * 0.06], [cx + bw * 0.15, H * 0.04], [cx - bw * 0.15, H * 0.04]], "rgba(220,120,90,.25)", LINE, 1.5); label(g, "wall", cx + bw * 0.15 + 6, H * 0.12, GIV, fs - 1, "left");
      for (let i = 0; i <= 6; i++) { const xx = cx - bw / 2 + bw * i / 6; arrow(g, xx, yg + 2, xx, yg + 14, C.warm, 1.3, 5); } label(g, `q = ${nf(P.q)} kPa`, cx + bw / 2 + 8, yg + 10, C.warm, fs, "left");
      dimH(g, cx - bw / 2, cx + bw / 2, yg - H * 0.1, `B = ${nf(P.B)} m`, GIV, fs); const yz = yg + P.z * s; line(g, [[cx, yg], [cx, yz]], "rgba(255,255,255,.3)", 1, [4, 4]);
      line(g, [[cx, yz], [cx - bw / 2, yg]], "rgba(255,210,90,.5)", 1); line(g, [[cx, yz], [cx + bw / 2, yg]], "rgba(255,210,90,.5)", 1); label(g, "α", cx + 14, yz - 22, "rgba(255,210,90,.9)", fs);
      dimV(g, cx - bw / 2 - 26, yg, yz, `z = ${nf(P.z)} m`, GIV, fs, true); circ(g, cx, yz, 5, ASK); label(g, ask("σz"), cx + 10, yz + 10, ASK, fs, "left"); },
    readout: (P) => { const al = 2 * Math.atan(P.B / (2 * P.z)); return roTex(P, T`\alpha = 2\arctan\frac{B}{2z} = ${fmt(al)};\ \sigma_z = \frac{q}{\pi}(\alpha + \sin\alpha)`, fmt(ftS(P)), T`\mathrm{kPa}`); } };

  V["s-uni-arch"] = {
    params: [par("w", "Load w", "kN/m", 10, 1, 40, 0.5), par("L", "Span L", "m", 20, 8, 40, 1), par("f", "Rise f", "m", 5, 2, 12, 0.5)],
    ans: (P) => P.w * P.L * P.L / (8 * P.f),
    fem: { tpl: "arch", field: "sxx", style: { deform: 0.6 }, P: (P) => ({ w: P.w, L: P.L, f: P.f, mesh: "std" }),
      labels: (P) => [{ probe: "crown", fx: (v) => `crown: ${shown(P, "H", nf(-v * 1e6 * 0.2 / 1000), "kN")} (= −σ A, all compression)`, q: !!P._quiz }, { probe: "quarter span", text: "{v} (squeezed)", keep: true },
        { at: [0, 0], text: "feet held" }, { at: [P.L / 2, P.f + 0.2], text: `w = ${nf(P.w)} kN/m on top` }] },
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), x0 = W * 0.12, x1 = W * 0.88, yb = H * 0.8, rise = (x1 - x0) * P.f / P.L * 0.9, y = (s) => yb - 4 * rise * s * (1 - s);
      line(g, Array.from({ length: 41 }, (_, i) => [x0 + (x1 - x0) * i / 40, y(i / 40)]), LINE, 4); udl(g, x0, x1, yb - rise - 4, H * 0.12, 10); label(g, `w = ${nf(P.w)} kN/m (along the span)`, W / 2, yb - rise - H * 0.18, C.warm, fs);
      pin(g, x0, yb, 10); pin(g, x1, yb, 10); dimH(g, x0, x1, H * 0.95, `L = ${nf(P.L)} m`, GIV, fs, false); dimV(g, W / 2, yb - rise, yb, `f = ${nf(P.f)} m`, GIV, fs);
      force(g, x0 - 50, yb - 8, x0 - 4, yb - 8, null, ASK); force(g, x1 + 50, yb - 8, x1 + 4, yb - 8, null, ASK); label(g, ask("H"), x0 - 30, yb - 24, ASK, fs); label(g, "H", x1 + 30, yb - 24, ASK, fs); },
    readout: (P) => roTex(P, T`H = \frac{w L^2}{8 f} = \frac{${fmt(P.w)} \times ${fmt(P.L)}^2}{8 \times ${fmt(P.f)}}`, fmt(P.w * P.L * P.L / (8 * P.f)), T`\mathrm{kN}`) };

  // crane hook: curved beam (hook)
  const hookS = (P) => { const ri = 0.04, ro = 0.08, h = 0.04, A = h * 0.03, R = 0.06, rn = h / Math.log(ro / ri), e = R - rn, F = P.F * 1000; return (F / A + F * R * (rn - ri) / (A * e * ri)) / 1e6; };
  V["s-uni-hook"] = {
    params: [par("F", "Load F", "kN", 20, 2, 60, 1)],
    ans: hookS,
    fem: { tpl: "hook", field: "syy", P: (P) => ({ F: P.F }),
      labels: (P) => [{ probe: "inside of the bend", fx: (v) => `inside of the curve: ${shown(P, "σi", nf(v, 3), "MPa")}`, q: !!P._quiz }, { probe: "outside of the bend", text: "outside: {v}", keep: true }, { probe: "shank", text: "shank: {v}", keep: true }] },
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), cx = W * 0.52, cy = H * 0.62, s = Math.min(W, H) * 0.0042, ri = 40 * s, ro = 80 * s, rm = 60 * s;
      g.fillStyle = "rgba(214,230,255,.22)"; g.strokeStyle = LINE; g.lineWidth = 2; g.beginPath(); g.arc(cx, cy, ro, PI, 0.15 * PI, true); g.arc(cx, cy, ri, 0.15 * PI, PI, false); g.closePath(); g.fill(); g.stroke();
      poly(g, [[cx - ro, cy], [cx - ri, cy], [cx - ri, H * 0.08], [cx - ro, H * 0.08]], "rgba(214,230,255,.22)", LINE, 2); label(g, "to the crane", cx - ro - 8, H * 0.14, GIV, fs - 1, "right");
      line(g, [[cx, cy + ri], [cx, cy - ri * 0.2]], "rgba(255,255,255,.25)", 1, [4, 4]); force(g, cx, cy + ri - 2, cx, cy + ri + H * 0.2, null, C.warm); label(g, `F = ${nf(P.F)} kN (sling)`, cx + 10, cy + ri + H * 0.16, C.warm, fs, "left");
      line(g, [[cx - ro - 10, cy], [cx - ri + 10, cy]], ASK, 1.2, [3, 3]); circ(g, cx - ri, cy, 4, ASK); label(g, ask("σi"), cx - ri + 10, cy - 12, ASK, fs, "left");
      dimH(g, cx - ri, cx, cy - ri * 0.4, `ri = 40`, GIV, fs - 1); dimH(g, cx - ro, cx, cy - ro - 10, `ro = 80 mm`, GIV, fs - 1); label(g, "30 mm thick steel", W * 0.8, H * 0.3, GIV, fs - 1); },
    readout: (P) => roTex(P, T`\sigma_i = \frac{F}{A} + \frac{F R (r_n - r_i)}{A e r_i},\ r_n = 57.71\ \mathrm{mm},\ e = 2.292\ \mathrm{mm}`, fmt(hookS(P)), T`\mathrm{MPa}`) };

  // lifting lug: plate with a pin hole (lug)
  const lugS = (P) => P.F * 1000 / ((0.08 - P.d / 1000) * 0.02) / 1e6;
  V["s-uni-lug"] = {
    params: [par("F", "Lift F", "kN", 50, 5, 200, 5), par("d", "Hole diameter d", "mm", 25, 10, 40, 1)],
    ans: lugS,
    fem: { tpl: "lug", field: "syy", P: (P) => ({ F: P.F, d: P.d }),
      labels: (P) => [{ at: [P.d / 2 + 2, 150], fx: () => `net section average: ${shown(P, "σ", nf(lugS(P), 3), "MPa")}`, q: !!P._quiz }, { probe: "beside the hole", text: "middle of the strip: {v}", keep: true }, { probe: "edge of the hole", text: "edge of the hole: {v}", keep: true }] },
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), cx = W * 0.45, s = Math.min(W * 0.4 / 80, H * 0.003), pw = 80 * s, yh = H * 0.36, r = P.d / 2 * s, yb = H * 0.82;
      g.fillStyle = "rgba(214,230,255,.22)"; g.strokeStyle = LINE; g.lineWidth = 2; g.beginPath(); g.moveTo(cx - pw / 2, yb); g.lineTo(cx - pw / 2, yh); g.arc(cx, yh, pw / 2, PI, 0); g.lineTo(cx + pw / 2, yb); g.closePath(); g.fill(); g.stroke();
      circ(g, cx, yh, r, "#0b1a33", LINE, 2); circ(g, cx, yh - r * 0.35, r * 0.62, "rgba(150,160,180,.6)", LINE, 1.2); hatchBox(g, cx - pw, yb, cx + pw, yb + 14); line(g, [[cx - pw, yb], [cx + pw, yb]], LINE, 2); label(g, "machine (welded)", cx, yb + 24, GIV, fs - 1);
      force(g, cx, yh - r * 0.35, cx, yh - pw / 2 - H * 0.18, null, C.warm); label(g, `F = ${nf(P.F)} kN`, cx + 10, yh - pw / 2 - H * 0.15, C.warm, fs, "left");
      dimH(g, cx - pw / 2, cx + pw / 2, yh + pw * 0.75, `w = 80 mm`, GIV, fs, true); label(g, `d = ${nf(P.d)} mm`, cx + r + 6, yh + r + 4, GIV, fs - 1, "left");
      line(g, [[cx - pw / 2, yh], [cx - r, yh]], ASK, 3); line(g, [[cx + r, yh], [cx + pw / 2, yh]], ASK, 3); label(g, ask("σ") + " here", cx + pw / 2 + 8, yh, ASK, fs, "left"); label(g, "plate 20 mm thick", W * 0.8, H * 0.62, GIV, fs - 1); },
    readout: (P) => roTex(P, T`\sigma = \frac{F}{(w - d) t} = \frac{${fmt(P.F * 1000)}}{(0.08 - ${fmt(P.d / 1000)}) \times 0.02}\ \mathrm{Pa}`, fmt(lugS(P)), T`\mathrm{MPa}`) };

  // reinforced concrete column (column, plane stress, two materials)
  const colS = (P) => 8 * P.F * 1000 / (90000 - P.As + 8 * P.As);
  V["s-uni-column"] = {
    params: [par("F", "Load F", "kN", 2000, 200, 4000, 50), par("As", "Steel area A_s", "mm²", 3927, 1500, 8000, 100)],
    ans: colS,
    fem: { tpl: "column", field: "syy", P: (P) => ({ F: P.F, As: P.As }),
      labels: (P) => [{ probe: "steel bar", fx: (v) => `steel: ${shown(P, "σs", nf(-v, 4), "MPa")}`, q: !!P._quiz }, { probe: "concrete", text: "concrete: {v}", keep: true }, { at: [0, 150], text: "centre line (half the column shown)" }] },
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), cx = W * 0.3, cy = H * 0.52, s = Math.min(W * 0.36, H * 0.62), r = Math.max(3, s * 12.5 / 300);
      poly(g, [[cx - s / 2, cy - s / 2], [cx + s / 2, cy - s / 2], [cx + s / 2, cy + s / 2], [cx - s / 2, cy + s / 2]], "rgba(180,180,175,.3)", LINE, 2);
      for (const [a, b] of [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]]) circ(g, cx + a * s * 0.36, cy + b * s * 0.36, r, "#7f8ea3", "#cfd8e3", 1);
      dimH(g, cx - s / 2, cx + s / 2, cy + s / 2 + 18, "300 mm", GIV, fs, true); label(g, "section", cx, cy - s / 2 - 14, GIV, fs - 1);
      const x2 = W * 0.72, w2 = W * 0.12; poly(g, [[x2 - w2 / 2, H * 0.15], [x2 + w2 / 2, H * 0.15], [x2 + w2 / 2, H * 0.88], [x2 - w2 / 2, H * 0.88]], "rgba(180,180,175,.3)", LINE, 2); for (const dx of [-0.36, 0.36]) line(g, [[x2 + dx * w2, H * 0.17], [x2 + dx * w2, H * 0.86]], "#7f8ea3", 3);
      force(g, x2, H * 0.02, x2, H * 0.14, null, C.warm); label(g, `F = ${nf(P.F)} kN`, x2 + 12, H * 0.06, C.warm, fs, "left"); label(g, `8 bars, A_s = ${nf(P.As, 4)} mm²`, W * 0.5, H * 0.95, GIV, fs - 1); label(g, ask("σs"), x2 + w2 / 2 + 10, H * 0.5, ASK, fs, "left"); },
    readout: (P) => roTex(P, T`\sigma_s = n\frac{F}{A_c + n A_s} = \frac{8 \times ${fmt(P.F * 1000)}}{${fmt(90000 - P.As)} + 8 \times ${fmt(P.As)}}\ \mathrm{MPa}`, fmt(colS(P), 4), T`\mathrm{MPa}`) };

  // the shaft: exact stresses in a round bar under bending M and torque T, drawn over its section
  // a steel ruler squeezed between two palms: Euler buckling, pinned ends (beam finite elements, the same solver as the lesson)
  const rulerI = (P) => 0.025 * (P.t / 1000) ** 3 / 12, rulerP = (P) => PI * PI * 200e9 * rulerI(P) / (P.L / 1000) ** 2;
  const palm = (g, x, y, s, dir) => { g.fillStyle = "rgba(255,210,170,.55)"; g.beginPath(); g.ellipse(x + dir * s * 0.55, y, s * 0.55, s * 0.9, 0, 0, 2 * PI); g.fill(); };
  V["s-uni-ruler"] = {
    params: [par("L", "Length L", "mm", 300, 150, 500, 10), par("t", "Thickness t", "mm", 1, 0.5, 1.5, 0.05), par("F", "Your push F", "N", 30, 0, 120, 1)],
    ans: rulerP,
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), x0 = W * 0.15, x1 = W * 0.85, y = H * 0.45, th = Math.max(5, H * 0.03); palm(g, x0, y, H * 0.12, -1); palm(g, x1, y, H * 0.12, 1);
      poly(g, [[x0, y - th / 2], [x1, y - th / 2], [x1, y + th / 2], [x0, y + th / 2]], "rgba(214,230,255,.5)", LINE, 1.5); for (let i = 1; i < 30; i++) line(g, [[x0 + (x1 - x0) * i / 30, y - th / 2], [x0 + (x1 - x0) * i / 30, y - th / 2 + (i % 5 ? 2 : 4)]], "rgba(20,30,50,.8)", 1);
      force(g, x0 - H * 0.28, y, x0 - H * 0.14, y, null, C.warm); force(g, x1 + H * 0.28, y, x1 + H * 0.14, y, null, C.warm); label(g, "P", x0 - H * 0.21, y - 14, C.warm, fs);
      g.strokeStyle = "rgba(255,90,54,.7)"; g.setLineDash([6, 4]); g.lineWidth = 1.5; g.beginPath(); for (let i = 0; i <= 30; i++) { const u = i / 30; g.lineTo(x0 + (x1 - x0) * u, y - H * 0.15 * Math.sin(PI * u)); } g.stroke(); g.setLineDash([]);
      dimH(g, x0, x1, y + H * 0.18, `L = ${nf(P.L)} mm`, GIV, fs, true); label(g, `steel, E = 200 GPa, 25 mm wide, t = ${nf(P.t)} mm`, W / 2, H * 0.88, GIV, fs - 1); label(g, ask("P_cr") + " (it bows out)", W / 2, y - H * 0.24, ASK, fs); },
    draw(g, W, H, t, P) { bg(g, W, H); const fs = fsz(W), L = P.L / 1000, EI = 200e9 * rulerI(P), F = K.buckleFE(L, EI, 1), Pn = P.F, ratio = Pn / F.Pcr, lin = F.shape(Pn, L / 2000), buck = !lin, n = F.n, x0 = W * 0.12, x1 = W * 0.88, y = H * 0.42, sc = (x1 - x0) / L;
      const wob = 0.96 + 0.04 * Math.sin(t * 3), w = (i) => buck ? -F.mode[2 * i] * Math.min(H * 0.25, H * 0.04 + (ratio - 1) * H * 0.6) * wob : -Math.max(-H * 0.25, Math.min(H * 0.25, lin[2 * i] * sc * 20));
      const shorten = buck ? Math.min(W * 0.06, (ratio - 1) * W * 0.1) : 0, xa = x0 + shorten / 2, xb = x1 - shorten / 2; palm(g, xa, y, H * 0.11, -1); palm(g, xb, y, H * 0.11, 1);
      g.lineWidth = 6; g.lineCap = "round"; for (let i = 0; i < n; i++) { g.strokeStyle = buck ? C.hot : lut(0.2 + 0.7 * Math.min(1, ratio)); g.beginPath(); g.moveTo(xa + (xb - xa) * i / n, y + w(i)); g.lineTo(xa + (xb - xa) * (i + 1) / n, y + w(i + 1)); g.stroke(); }
      if (Pn > 0) { arrow(g, xa - H * 0.3, y, xa - H * 0.12, y, C.hot, 3); arrow(g, xb + H * 0.3, y, xb + H * 0.12, y, C.hot, 3); }
      label(g, `F = ${nf(Pn)} N`, W * 0.5, H * 0.76, C.hot, fs); label(g, buck ? "F ≥ P_cr: it has buckled" : P._quiz ? "straight (sideways bow drawn ×20)" : `${Math.round(ratio * 100)} % of P_cr: straight (bow drawn ×20)`, W * 0.5, H * 0.84, buck ? C.hot : C.good, fs - 1);
      label(g, `P_cr = ${qz(P, nf(F.Pcr, 4))} N (beam finite elements)`, W * 0.5, H * 0.08, C.warm, fs + 1); label(g, `formula: ${qz(P, nf(rulerP(P), 4))} N`, W * 0.5, H * 0.16, C.dim, fs - 1); },
    readout: (P) => roTex(P, T`I = \frac{b t^3}{12} = ${fmt(rulerI(P))}\ \mathrm{m^4};\ P_{cr} = \frac{\pi^2 E I}{L^2} = \frac{\pi^2 \times 2\times10^{11} \times ${fmt(rulerI(P))}}{${fmt(P.L / 1000)}^2}`, fmt(rulerP(P), 4), T`\mathrm{N}`) };

  V["s-uni-shaft"] = {
    params: [par("d", "Diameter d", "mm", 40, 20, 80, 1), par("M", "Bending moment M", "N·m", 400, 0, 1500, 10), par("T", "Torque T", "N·m", 600, 0, 1500, 10), par("sy", "Yield strength σ_y", "MPa", 350, 200, 600, 10)],
    ans: (P) => { const s = 32 * P.M / (PI * (P.d / 1000) ** 3) / 1e6, t = 16 * P.T / (PI * (P.d / 1000) ** 3) / 1e6; return Math.sqrt(s * s + 3 * t * t); },
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), y = H * 0.48, r = H * 0.07, x0 = W * 0.08, x1 = W * 0.88, xp = W * 0.5;
      poly(g, [[x0, y - r], [x1, y - r], [x1, y + r], [x0, y + r]], "rgba(214,230,255,.22)", LINE, 2); for (const x of [x0 + 20, x1 - 20]) { poly(g, [[x - 10, y + r], [x + 10, y + r], [x + 16, y + r + 22], [x - 16, y + r + 22]], "rgba(214,230,255,.15)", LINE, 1.5); }
      poly(g, [[xp - 8, y - r * 3], [xp + 8, y - r * 3], [xp + 8, y + r * 3], [xp - 8, y + r * 3]], "rgba(214,230,255,.3)", LINE, 2); force(g, xp, y + r * 3, xp, y + r * 3 + H * 0.16, null, C.warm); label(g, "belt pull", xp + 12, y + r * 3 + H * 0.1, C.warm, fs - 1, "left");
      curlArrow(g, x1 - 50, y, r * 1.8, -2.2, 2.2, GIV); label(g, `T = ${nf(P.T)} N·m`, x1 - 50, y - r * 2.6, GIV, fs); label(g, `M = ${nf(P.M)} N·m at the pulley`, xp - 14, y - r * 3.6, GIV, fs, "right");
      dimV(g, x0 + 50, y - r, y + r, `d = ${nf(P.d)} mm`, GIV, fs); label(g, ask("σ_vM") + " at the surface", W * 0.3, H * 0.9, ASK, fs); label(g, `σ_y = ${nf(P.sy)} MPa`, W * 0.75, H * 0.9, GIV, fs); },
    draw(g, W, H, t, P) { bg(g, W, H); const fs = fsz(W), d = P.d / 1000, I = PI * d ** 4 / 64, J = 2 * I, sb = 32 * P.M / (PI * d ** 3) / 1e6, tt = 16 * P.T / (PI * d ** 3) / 1e6, vm = Math.sqrt(sb * sb + 3 * tt * tt);
      const cx = W * 0.7, cy = H * 0.5, R = Math.min(W * 0.2, H * 0.32), n = 44, cell = 2 * R / n;
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const x = -R + (i + 0.5) * cell, y = -R + (j + 0.5) * cell, rr = Math.hypot(x, y); if (rr > R) continue;
        const s = P.M * (-y / R * d / 2) / I / 1e6, tau = P.T * (rr / R * d / 2) / J / 1e6, v = Math.sqrt(s * s + 3 * tau * tau); g.fillStyle = lut(v / Math.max(vm, 1e-9)); g.fillRect(cx + x - cell / 2, cy + y - cell / 2, cell + 0.6, cell + 0.6); }
      circ(g, cx, cy, R, null, "#fff", 1.5); line(g, [[cx - R - 6, cy], [cx + R + 6, cy]], "rgba(255,255,255,.4)", 1, [4, 3]);
      label(g, "neutral axis", cx + R + 8, cy + 14, C.dim, fs - 1, "left"); circ(g, cx, cy - R, 4, "#fff"); label(g, `top: σ = ${nf(sb)} MPa, τ = ${nf(tt)} MPa`, cx, cy - R - 16, "#fff", fs);
      // the shaft side-on, turning; a surface element goes round with it (stretched when on top, squashed underneath)
      const x0 = W * 0.05, x1 = W * 0.4, sr = H * 0.1, sy0 = H * 0.5; g.fillStyle = "#3a4458"; g.fillRect(x0, sy0 - sr, x1 - x0, 2 * sr);
      for (let k = 0; k < 6; k++) { const ph = (k / 6 + t * 0.25) % 1, yy = sy0 - sr * Math.cos(ph * 2 * PI); if (Math.sin(ph * 2 * PI) < 0) continue; line(g, [[x0 + k * 6, yy], [x1, yy]], "rgba(255,255,255,.15)", 1); }
      const ph = (t * 0.25) % 1, ey = sy0 - sr * Math.cos(ph * 2 * PI), front = Math.sin(ph * 2 * PI) >= 0;
      if (front) { const sig = sb * Math.cos(ph * 2 * PI), ex = (x0 + x1) / 2, es = 9; g.fillStyle = lut(Math.sqrt(sig * sig + 3 * tt * tt) / Math.max(vm, 1e-9)); g.fillRect(ex - es, ey - es, 2 * es, 2 * es); if (Math.abs(sig) > 1) { arrow(g, ex + es, ey, ex + es + 6 + 10 * Math.abs(sig) / Math.max(1, sb), ey, sig > 0 ? C.hot : C.cold, 2, 6); arrow(g, ex - es, ey, ex - es - 6 - 10 * Math.abs(sig) / Math.max(1, sb), ey, sig > 0 ? C.hot : C.cold, 2, 6); } }
      curlArrow(g, x1 + 8, sy0, sr * 1.3, -2, 2, C.warm); label(g, `T = ${nf(P.T)} N·m, M = ${nf(P.M)} N·m, d = ${nf(P.d)} mm`, 10, H * 0.07, C.ice, fs, "left");
      label(g, shown(P, "σ_vM", nf(vm), "MPa") + ` at the top and bottom (yield ${nf(P.sy)} MPa: safety ${qz(P, nf(P.sy / vm))})`, W / 2, H * 0.94, C.warm, fs); label(g, "exact stresses over the section", cx, cy + R + 16, C.dim, fs - 1); },
    readout: (P) => { const s = 32 * P.M / (PI * (P.d / 1000) ** 3) / 1e6, t = 16 * P.T / (PI * (P.d / 1000) ** 3) / 1e6; return roTex(P, T`\sigma = \frac{32 M}{\pi d^3} = ${fmt(s)},\ \tau = \frac{16 T}{\pi d^3} = ${fmt(t)};\ \sigma_\mathrm{vM} = \sqrt{\sigma^2 + 3\tau^2}`, fmt(Math.sqrt(s * s + 3 * t * t)), T`\mathrm{MPa}`); } };

  // glued scarf joint in a pulled bar (scarf)
  const scarfT = (P) => P.F * 1000 / 8e-4 * Math.sin(P.th * PI / 180) * Math.cos(P.th * PI / 180) / 1e6;
  V["s-uni-scarf"] = {
    params: [par("F", "Pull F", "kN", 10, 1, 40, 0.5), par("th", "Scarf angle θ", "°", 15, 5, 60, 1)],
    ans: scarfT,
    fem: { tpl: "scarf", field: "sxx", P: (P) => ({ F: P.F, th: P.th }),
      // the glue line (the solver's model is one bar; the joint is drawn on top), with the shear it carries
      over(g, M, P) { const h = 40, dx = Math.min(h / Math.tan(P.th * PI / 180) / 2, 110), xa = 120 - dx, xb = 120 + dx,   // (mm, the view's units)
        X0 = M.X(xa), Y0 = M.Y(0), X1 = M.X(xb), Y1 = M.Y(h);
        line(g, [[X0, Y0], [X1, Y1]], "#ffd36e", 3); const L = Math.hypot(X1 - X0, Y1 - Y0), ux = (X1 - X0) / L, uy = (Y1 - Y0) / L, nx = -uy, ny = ux;
        for (const f of [0.3, 0.7]) { const cx = X0 + (X1 - X0) * f, cy = Y0 + (Y1 - Y0) * f; arrow(g, cx + nx * 7 - ux * 14, cy + ny * 7 - uy * 14, cx + nx * 7 + ux * 14, cy + ny * 7 + uy * 14, "#ffd36e", 1.6, 6); arrow(g, cx - nx * 7 + ux * 14, cy - ny * 7 + uy * 14, cx - nx * 7 - ux * 14, cy - ny * 7 - uy * 14, "#ffd36e", 1.6, 6); } },
      labels: (P) => [{ probe: "glue line", fx: (v) => `glue line: bar stress ${nf(v, 3)} MPa → ${shown(P, "τ", nf(v * Math.sin(P.th * PI / 180) * Math.cos(P.th * PI / 180), 3), "MPa")}`, q: !!P._quiz }, { probe: "bar", text: "bar: {v}", keep: true }] },
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), x0 = W * 0.12, x1 = W * 0.88, cy = H * 0.45, bh = H * 0.16, cxm = (x0 + x1) / 2, dx = bh / 2 / Math.tan(P.th * PI / 180), dxc = Math.min(dx, (x1 - x0) * 0.42);
      poly(g, [[x0, cy - bh / 2], [cxm + dxc, cy - bh / 2], [cxm - dxc, cy + bh / 2], [x0, cy + bh / 2]], "rgba(220,180,120,.3)", LINE, 2);
      poly(g, [[cxm + dxc, cy - bh / 2], [x1, cy - bh / 2], [x1, cy + bh / 2], [cxm - dxc, cy + bh / 2]], "rgba(200,160,110,.22)", LINE, 2); line(g, [[cxm - dxc, cy + bh / 2], [cxm + dxc, cy - bh / 2]], "#ffd36e", 3);
      force(g, x1 + 2, cy, x1 + W * 0.09, cy, null, C.warm); force(g, x0 - 2, cy, x0 - W * 0.09, cy, null, C.warm); label(g, `F = ${nf(P.F)} kN`, x1 - 4, cy - bh / 2 - 14, C.warm, fs, "right");
      label(g, `θ = ${nf(P.th)}°`, cxm - dxc + 34, cy + bh / 2 - 12, GIV, fs - 1, "left"); label(g, "glue", cxm + dxc * 0.3 + 8, cy - bh * 0.25, "#ffd36e", fs - 1, "left");
      const ex = cxm, ey = cy + bh / 2 + H * 0.2, ux = Math.cos(P.th * PI / 180), uy = -Math.sin(P.th * PI / 180); line(g, [[ex - ux * 50, ey - uy * 50], [ex + ux * 50, ey + uy * 50]], "#ffd36e", 2);
      arrow(g, ex - ux * 10, ey - uy * 10 - 8, ex + ux * 30, ey + uy * 30 - 8, ASK, 2, 7); arrow(g, ex + ux * 10, ey + uy * 10 + 8, ex - ux * 30, ey - uy * 30 + 8, ASK, 2, 7); label(g, ask("τ") + " along the glue", ex + 60, ey + 8, ASK, fs, "left");
      label(g, "bar 20 × 40 mm", W / 2, cy - bh / 2 - 36, GIV, fs - 1); },
    readout: (P) => roTex(P, T`\sigma = \frac{F}{A} = ${fmt(P.F * 1000 / 8e-4 / 1e6)}\ \mathrm{MPa};\ \tau = \sigma \sin\theta \cos\theta`, fmt(scarfT(P)), T`\mathrm{MPa}`) };

  FS.probVizRegister();
})(FS);
