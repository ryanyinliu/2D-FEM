/* Copyright (c) 2026 Ryan Liu. All rights reserved. Multiphysics Studio Student - proprietary; see LICENSE.md.
   Copying, redistributing or reselling this file or the app is prohibited without written permission. */
/* probviz-thermo.js - the thermodynamics problems' figures and live views (see probviz.js). Each live view runs
   the problem's own process in (sped-up) time: heating, compressing, rising, melting, or a cycle's energy split. */
(function (FS) {
  "use strict";
  if (!FS.probVizKit) return;
  const K = FS.animKit, { C, bg, arrow, label, graph, heat, fmt, nf, qz, rnd, T } = K,
    { V, par, fsz, bp, line, poly, circ, dimH, dimV, hatchBox, ground, wallV, force, curlArrow, wavy, ask, shown, roTex, gauge, txt, GIV, ASK, LINE } = FS.probVizKit;
  const PI = Math.PI, G = 9.81, CW = 4186, LF = 334000, cl = (x, a, b) => Math.max(a, Math.min(b, x)), K0 = 273.15;
  const refl = (u, L) => { const m = ((u % (2 * L)) + 2 * L) % (2 * L); return m < L ? m : 2 * L - m; };
  const thermo = (g, x, y0, y1, f, col, txt2, fs) => { line(g, [[x, y0], [x, y1]], "rgba(255,255,255,.35)", 8); line(g, [[x, y1], [x, y1 - (y1 - y0) * cl(f, 0, 1)]], col, 5); circ(g, x, y1 + 6, 8, col); if (txt2) label(g, txt2, x + 14, y1 - (y1 - y0) * cl(f, 0, 1), col, fs, "left"); };
  const tC = (x) => heat(cl(x, 0, 1));

  /* ================================================================ kettle */
  const kettlePts = (cx, yb, w, h) => [[cx - w / 2, yb], [cx + w / 2, yb], [cx + w * 0.42, yb - h], [cx - w * 0.42, yb - h]];
  V["th-hs-kettle"] = {
    params: [par("m", "Water mass m", "kg", 1.5, 0.3, 1.7, 0.05), par("T1", "Start temperature T₁", "°C", 15, 2, 40, 1), par("P", "Kettle power P", "kW", 2.2, 1, 3, 0.1)],
    ans: (P) => P.m * CW * (100 - P.T1) / (P.P * 1000),
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), cx = W * 0.35, yb = H * 0.82, w = W * 0.3, h = H * 0.55; poly(g, kettlePts(cx, yb, w, h), "rgba(214,230,255,.06)", LINE, 2.5);
      poly(g, kettlePts(cx, yb, w * 0.96, h * 0.7), "rgba(80,160,255,.25)", null); line(g, [[cx + w * 0.42, yb - h * 0.8], [cx + w * 0.62, yb - h * 1.05]], LINE, 3); g.strokeStyle = LINE; g.lineWidth = 3; g.beginPath(); g.arc(cx - w * 0.5, yb - h * 0.55, h * 0.25, PI * 0.5, PI * 1.5); g.stroke();
      line(g, [[cx - w * 0.3, yb - 10], [cx + w * 0.3, yb - 10]], C.hot, 3); label(g, `P = ${nf(P.P)} kW element`, cx, yb + 16, C.hot, fs - 1);
      label(g, `m = ${nf(P.m)} kg water`, cx, yb - h * 0.35, GIV, fs); label(g, `${nf(P.T1)} °C → 100 °C`, W * 0.75, H * 0.3, GIV, fs); label(g, "c = 4186 J/(kg·K)", W * 0.75, H * 0.42, GIV, fs - 1); label(g, ask("t"), W * 0.75, H * 0.6, ASK, fs + 1); },
    draw(g, W, H, t, P) { const fs = fsz(W), tb = P.m * CW * (100 - P.T1) / (P.P * 1000), per = 6, u = cl((t % (per + 1.5)) / per, 0, 1), Tw = P.T1 + (100 - P.T1) * u, cx = W * 0.3, yb = H * 0.86, w = W * 0.3, h = H * 0.62;
      bg(g, W, H); const lvl = 0.35 + 0.45 * P.m / 1.7; const q = cl((Tw - 5) / 95, 0, 1); poly(g, kettlePts(cx, yb, w * 0.96, h * lvl), `rgba(${60 + 195 * q | 0},${140 - 60 * q | 0},${255 - 205 * q | 0},.8)`); poly(g, kettlePts(cx, yb, w, h), null, "#cfd8e3", 3);
      line(g, [[cx + w * 0.42, yb - h * 0.8], [cx + w * 0.62, yb - h * 1.02]], "#cfd8e3", 4); line(g, [[cx - w * 0.3, yb - 8], [cx + w * 0.3, yb - 8]], `rgba(255,${120 - 60 * u},40,1)`, 4);
      if (Tw > 80) for (let i = 0; i < 20; i++) { const q = (rnd(i) + t * 0.8) % 1; circ(g, cx + (rnd(i + 3) - 0.5) * w * 0.7, yb - 12 - q * h * lvl * 0.9, 2 + 2 * q, "rgba(255,255,255,.6)"); }
      if (u >= 1) for (let k = 0; k < 3; k++) { const q = (t * 0.5 + k / 3) % 1; circ(g, cx + w * 0.62 + q * 30, yb - h * 1.05 - q * 50, 6 + q * 10, `rgba(255,255,255,${0.4 * (1 - q)})`); }
      thermo(g, W * 0.62, H * 0.15, H * 0.75, (Tw - 0) / 100, C.warm, `${nf(Tw, 3)} °C`, fs);
      graph(g, W * 0.72, H * 0.18, W * 0.25, H * 0.3, (q) => ((P.T1 + (100 - P.T1) * Math.min(1, q)) / 100) * 2 - 1, 0, 1, u, C.warm, "temperature vs time");
      label(g, `clock: ${qz(P, nf(u * tb, 3))} s`, W * 0.84, H * 0.6, C.ice, fs); label(g, u >= 1 ? `boiling after ${shown(P, "t", nf(tb, 4), "s")}` : "heating…", W * 0.84, H * 0.72, u >= 1 ? C.good : C.dim, fs); },
    readout: (P) => roTex(P, T`t = \frac{m c \Delta T}{P} = \frac{${fmt(P.m)} \times 4186 \times ${fmt(100 - P.T1)}}{${fmt(P.P * 1000)}}`, fmt(P.m * CW * (100 - P.T1) / (P.P * 1000), 1), T`\mathrm{s}`) };

  /* ================================================================ tyre */
  const tyreP = (P) => (P.pg1 + 1.013) * (P.T2 + K0) / (P.T1 + K0) - 1.013;
  V["th-hs-tyre"] = {
    params: [par("pg1", "Morning gauge pressure", "bar", 2.2, 1, 3.5, 0.05), par("T1", "Morning temperature T₁", "°C", 10, -15, 30, 1), par("T2", "Later temperature T₂", "°C", 35, 0, 70, 1)],
    ans: tyreP,
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), cx = W * 0.32, cy = H * 0.5, R = Math.min(H * 0.38, W * 0.2);
      circ(g, cx, cy, R, "rgba(214,230,255,.08)", LINE, 3); circ(g, cx, cy, R * 0.72, "#0b1a33", LINE, 2); circ(g, cx, cy, R * 0.55, null, LINE, 1.5); for (let k = 0; k < 5; k++) { const a = k * 2 * PI / 5; line(g, [[cx, cy], [cx + R * 0.55 * Math.cos(a), cy + R * 0.55 * Math.sin(a)]], LINE, 1.5); }
      for (let i = 0; i < 14; i++) { const a = rnd(i) * 2 * PI, r = R * (0.76 + 0.2 * rnd(i + 4)); circ(g, cx + r * Math.cos(a), cy + r * Math.sin(a), 2, GIV); }
      label(g, `morning: ${nf(P.pg1)} bar on the gauge at ${nf(P.T1)} °C`, W * 0.72, H * 0.28, GIV, fs - 1); label(g, `later: ${nf(P.T2)} °C, the gauge reads ? bar`, W * 0.72, H * 0.48, ASK, fs - 1); label(g, "volume stays the same; p_atm = 1.013 bar", W * 0.72, H * 0.68, GIV, fs - 2); },
    draw(g, W, H, t, P) { const fs = fsz(W), per = 7, u = 0.5 - 0.5 * Math.cos(2 * PI * (t % per) / per), Tn = P.T1 + (P.T2 - P.T1) * u, pg = (P.pg1 + 1.013) * (Tn + K0) / (P.T1 + K0) - 1.013, cx = W * 0.3, cy = H * 0.55, R = Math.min(H * 0.4, W * 0.22);
      const sky = g.createLinearGradient(0, 0, 0, H); sky.addColorStop(0, `rgb(${40 + 120 * u | 0},${70 + 80 * u | 0},${120 + 40 * u | 0})`); sky.addColorStop(1, "#0b1020"); g.fillStyle = sky; g.fillRect(0, 0, W, H);
      circ(g, W * 0.08 + u * W * 0.1, H * (0.22 - 0.1 * u), 18, `rgba(255,${200 + 40 * u | 0},90,${0.4 + 0.6 * u})`);
      circ(g, cx, cy, R, "#191b1f"); for (let k = 0; k < 24; k++) { const a = k / 24 * 2 * PI + t * 0.2; line(g, [[cx + R * 0.93 * Math.cos(a), cy + R * 0.93 * Math.sin(a)], [cx + R * Math.cos(a), cy + R * Math.sin(a)]], "#333", 3); }
      circ(g, cx, cy, R * 0.62, "#8f9aa8"); circ(g, cx, cy, R * 0.15, "#555");
      const sp = Math.sqrt((Tn + K0) / 283) * R * 0.9; for (let i = 0; i < 36; i++) { const a0 = rnd(i) * 2 * PI, r = R * (0.67 + 0.22 * rnd(i + 5)), w = sp / r * (0.4 + rnd(i + 9)) * (i % 2 ? 1 : -1), a = a0 + w * t * 0.3;
        circ(g, cx + r * Math.cos(a), cy + r * Math.sin(a), 2.4, tC((Tn + 20) / 90)); }
      gauge(g, W * 0.75, H * 0.42, Math.min(W, H) * 0.14, pg / 4, C.warm, `${qz(P, nf(pg, 4))} bar`, fs);
      label(g, `air inside: ${nf(Tn, 3)} °C = ${nf(Tn + K0, 4)} K`, W * 0.75, H * 0.7, C.ink, fs - 1); label(g, u > 0.98 ? shown(P, "gauge", nf(tyreP(P), 4), "bar") + ` at ${nf(P.T2)} °C` : "warming in the sun…", W * 0.75, H * 0.85, C.warm, fs); },
    readout: (P) => roTex(P, T`p_{g2} = (p_{g1} + p_{atm})\frac{T_2}{T_1} - p_{atm} = ${fmt(P.pg1 + 1.013, 3)} \times \frac{${fmt(P.T2 + K0)}}{${fmt(P.T1 + K0)}} - 1.013`, fmt(tyreP(P), 3), T`\mathrm{bar}`) };

  /* ================================================================ rising bubble */
  const bubV = (P, h) => P.V1 * (101325 + 1000 * G * P.h) / (101325 + 1000 * G * h);
  V["th-hs-bubble"] = {
    params: [par("h", "Depth h", "m", 20, 2, 40, 0.5), par("V1", "Bubble volume at depth V₁", "cm³", 2, 0.5, 5, 0.1)],
    ans: (P) => bubV(P, 0),
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), ys = H * 0.14, yd = H * 0.86, x = W * 0.42; line(g, [[W * 0.05, ys], [W * 0.95, ys]], C.cold, 2); wavy(g, W * 0.1, ys - 6, W * 0.9, ys - 6, "rgba(51,181,255,.5)", 3, 8);
      dimV(g, W * 0.12, ys, yd, `h = ${nf(P.h)} m`, GIV, fs, true); circ(g, x, yd - 10, 8, "rgba(214,230,255,.2)", LINE, 1.5); label(g, `V₁ = ${nf(P.V1)} cm³`, x + 16, yd - 10, GIV, fs, "left");
      for (let k = 1; k < 4; k++) circ(g, x + Math.sin(k) * 8, yd - 10 - k * (yd - ys) / 4, 8 + k * 3, null, "rgba(214,230,255,.4)", 1, [3, 3]); circ(g, x, ys + 22, 20, null, ASK, 2); label(g, ask("V₂"), x + 30, ys + 22, ASK, fs, "left");
      label(g, "water 1000 kg/m³, p_atm = 101.325 kPa, same temperature", W * 0.6, H * 0.95, GIV, fs - 2); },
    draw(g, W, H, t, P) { const fs = fsz(W), ys = H * 0.1, yd = H * 0.9, per = 6, u = (t % per) / per, dep = P.h * (1 - u), V = bubV(P, dep), y = ys + (yd - ys) * dep / P.h, r = 9 * Math.cbrt(V);
      const gr = g.createLinearGradient(0, ys, 0, H); gr.addColorStop(0, "#1f78b4"); gr.addColorStop(1, "#04182c"); g.fillStyle = gr; g.fillRect(0, 0, W, H); g.fillStyle = "#87c4ff"; g.fillRect(0, 0, W, ys);
      for (let k = 0; k < 6; k++) { g.fillStyle = "rgba(255,255,255,.05)"; g.fillRect(0, ys + (yd - ys) * k / 5, W * 0.18, 1); txt(g, `${nf(P.h * k / 5, 3)} m`, W * 0.02, ys + (yd - ys) * k / 5 - 6, "rgba(255,255,255,.5)", 10, "left"); }
      const dx = W * 0.45; g.fillStyle = "#222"; g.beginPath(); g.ellipse(dx - 40, yd - 6, 30, 10, 0, 0, 7); g.fill(); circ(g, dx - 8, yd - 12, 9, "#f2c36b"); txt(g, "diver", dx - 40, yd + 12, "rgba(255,255,255,.6)", 10);
      const bx = dx + Math.sin(u * 20) * 6; g.fillStyle = "rgba(200,235,255,.35)"; g.beginPath(); g.arc(bx, y, r, 0, 7); g.fill(); g.strokeStyle = "rgba(255,255,255,.8)"; g.lineWidth = 1.5; g.stroke(); circ(g, bx - r * 0.35, y - r * 0.35, r * 0.2, "rgba(255,255,255,.7)");
      label(g, `depth ${nf(dep, 3)} m: p = ${nf((101325 + 1000 * G * dep) / 1000, 4)} kPa, V = ${qz(P, nf(V, 4))} cm³`, W * 0.72, H * 0.5, C.ink, fs - 1);
            label(g, shown(P, "V₂", nf(bubV(P, 0), 4), "cm³") + " at the surface", W * 0.72, H * 0.88, C.warm, fs); },
    readout: (P) => roTex(P, T`V_2 = V_1\,\frac{p_{atm} + \rho g h}{p_{atm}} = ${fmt(P.V1)} \times \frac{101\,325 + ${fmt(1000 * G * P.h)}}{101\,325}`, fmt(bubV(P, 0), 3), T`\mathrm{cm^3}`) };

  /* ================================================================ ice in cola */
  const iceM = (P) => P.mc * CW * (P.Tc - P.Tf) / (LF + CW * P.Tf);
  V["th-hs-icecube"] = {
    params: [par("mc", "Cola mass m_c", "kg", 0.3, 0.1, 0.5, 0.01), par("Tc", "Cola start temperature T_c", "°C", 25, 10, 40, 1), par("Tf", "Final temperature T_f", "°C", 5, 0, 15, 0.5)],
    ans: (P) => iceM(P) * 1000,
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), cx = W * 0.32, yb = H * 0.86, yt = H * 0.16, wt = W * 0.24, wb = W * 0.18; poly(g, [[cx - wt / 2, yt], [cx + wt / 2, yt], [cx + wb / 2, yb], [cx - wb / 2, yb]], "rgba(120,60,30,.25)", LINE, 2.5);
      for (let k = 0; k < 3; k++) poly(g, [[cx - 40 + k * 28, yt + 30 + k * 6], [cx - 16 + k * 28, yt + 26 + k * 6], [cx - 12 + k * 28, yt + 50 + k * 6], [cx - 36 + k * 28, yt + 54 + k * 6]], "rgba(200,240,255,.25)", ASK, 1.5);
      label(g, "ice at 0 °C: m_i = ?", cx, yt - 14, ASK, fs); label(g, `cola m_c = ${nf(P.mc)} kg at ${nf(P.Tc)} °C`, cx, yb + 16, GIV, fs - 1);
      label(g, `everything ends at ${nf(P.Tf)} °C`, W * 0.74, H * 0.3, GIV, fs); label(g, "c = 4186 J/(kg·K), L = 334 kJ/kg", W * 0.74, H * 0.45, GIV, fs - 1); label(g, "no heat lost", W * 0.74, H * 0.58, GIV, fs - 1); },
    draw(g, W, H, t, P) { const fs = fsz(W), mi = iceM(P), per = 7, u = cl((t % (per + 1)) / per, 0, 1), Tn = P.Tc - (P.Tc - P.Tf) * (1 - Math.exp(-3.5 * u)) / (1 - Math.exp(-3.5)), melt = (P.Tc - Tn) / (P.Tc - P.Tf);
      const cx = W * 0.3, yb = H * 0.88, yt = H * 0.12, wt = W * 0.26, wb = W * 0.19, yl = yt + (yb - yt) * 0.18; bg(g, W, H);
      const wAt = (y) => wb + (wt - wb) * (yb - y) / (yb - yt); poly(g, [[cx - wAt(yl) / 2, yl], [cx + wAt(yl) / 2, yl], [cx + wb / 2, yb], [cx - wb / 2, yb]], "#4a1d0e");
      for (let i = 0; i < 14; i++) { const q = (rnd(i) + t * 0.3) % 1; circ(g, cx + (rnd(i + 2) - 0.5) * wb * 0.8, yb - q * (yb - yl), 1.6, "rgba(255,220,180,.5)"); }
      const n = Math.max(1, Math.round(mi / 0.02)), side = Math.min(W * 0.06, H * 0.09) * Math.cbrt(Math.max(0.02, 1 - melt)); for (let k = 0; k < n; k++) { const x = cx - wAt(yl) * 0.32 + (k % 3) * wAt(yl) * 0.3, y = yl - side * 0.4 + Math.floor(k / 3) * side * 1.1 + Math.sin(t * 1.5 + k) * 2;
        g.save(); g.translate(x, y); g.rotate(0.2 * Math.sin(k)); g.fillStyle = "rgba(210,240,255,.75)"; g.fillRect(-side / 2, -side / 2, side, side); g.strokeStyle = "#fff"; g.lineWidth = 1; g.strokeRect(-side / 2, -side / 2, side, side); g.restore(); }
      poly(g, [[cx - wt / 2, yt], [cx + wt / 2, yt], [cx + wb / 2, yb], [cx - wb / 2, yb]], null, "rgba(230,240,255,.8)", 2.5);
      thermo(g, W * 0.56, H * 0.15, H * 0.75, Tn / 40, tC(Tn / 40), "", fs); label(g, `${nf(Tn, 3)} °C`, W * 0.56, H * 0.08, tC(Tn / 40), fs);
      const bx = W * 0.68, bw = W * 0.28, bh = 16, Qc = P.mc * CW * (P.Tc - Tn), Qt = P.mc * CW * (P.Tc - P.Tf), sc = bw / Qt, Qm = Math.min(Qc, mi * LF);
      g.fillStyle = "rgba(255,255,255,.1)"; g.fillRect(bx, H * 0.3, bw, bh); g.fillRect(bx, H * 0.45, bw, bh); g.fillStyle = C.warm; g.fillRect(bx, H * 0.3, Qc * sc, bh); g.fillStyle = C.ice; g.fillRect(bx, H * 0.45, Qm * sc, bh); g.fillStyle = C.cold; g.fillRect(bx + Qm * sc, H * 0.45, Math.max(0, Qc - Qm) * sc, bh);
      txt(g, "heat from cola", bx, H * 0.3 - 10, C.warm, 11, "left"); txt(g, "melt + warm ice", bx, H * 0.45 - 10, C.ice, 11, "left");
      label(g, shown(P, "ice", nf(mi * 1000, 4), "g") + ` for ${nf(P.mc * 1000)} g of cola`, bx + bw / 2, H * 0.72, C.warm, fs); },
    readout: (P) => roTex(P, T`m_i = \frac{m_c c (T_c - T_f)}{L + c\,T_f} = \frac{${fmt(P.mc)} \times 4186 \times ${fmt(P.Tc - P.Tf)}}{334\,000 + 4186 \times ${fmt(P.Tf)}}`, fmt(iceM(P) * 1000, 2), T`\mathrm{g}`) };

  /* ================================================================ diesel compression */
  V["th-uni-diesel"] = {
    params: [par("r", "Compression ratio r", "", 18, 6, 24, 0.5), par("T1", "Intake temperature T₁", "K", 300, 250, 360, 1)],
    ans: (P) => P.T1 * Math.pow(P.r, 0.4),
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), x0 = W * 0.12, x1 = W * 0.6, cy = H * 0.5, hh = H * 0.36, xp = x0 + (x1 - x0) / P.r;
      line(g, [[x1 + 30, cy - hh / 2], [x0, cy - hh / 2], [x0, cy + hh / 2], [x1 + 30, cy + hh / 2]], LINE, 3); poly(g, [[xp, cy - hh / 2 + 2], [xp + 14, cy - hh / 2 + 2], [xp + 14, cy + hh / 2 - 2], [xp, cy + hh / 2 - 2]], "rgba(214,230,255,.25)", LINE, 1.5);
      line(g, [[x1, cy - hh / 2 + 2], [x1, cy + hh / 2 - 2]], LINE, 1.5, [4, 4]); dimH(g, x0, x1, cy + hh / 2 + 24, "V₁ (start)", GIV, fs); dimH(g, x0, xp, cy - hh / 2 - 20, "V₂", GIV, fs);
      label(g, `r = V₁/V₂ = ${nf(P.r)}`, W * 0.8, H * 0.28, GIV, fs); label(g, `T₁ = ${nf(P.T1)} K, γ = 1.4`, W * 0.8, H * 0.42, GIV, fs); label(g, ask("T₂") + " (no heat lost)", W * 0.8, H * 0.6, ASK, fs); },
    draw(g, W, H, t, P) { const fs = fsz(W), per = 3, ph = (t % per) / per * 2 * PI, Vf = 1 / P.r + (1 - 1 / P.r) * (0.5 + 0.5 * Math.cos(ph)), comp = Math.sin(ph) > 0, Tn = P.T1 * Math.pow(1 / Vf, 0.4), T2 = P.T1 * Math.pow(P.r, 0.4);
      bg(g, W, H); const cx = W * 0.22, yt = H * 0.08, hh = H * 0.5, ww = W * 0.16, yp = yt + hh * Vf * 0.92 + hh * 0.08 * 0;
      g.fillStyle = tC((Tn - 250) / 800).replace("rgb", "rgba").replace(")", ",.75)"); g.fillRect(cx - ww / 2, yt, ww, yp - yt); g.strokeStyle = "#cfd8e3"; g.lineWidth = 4; g.strokeRect(cx - ww / 2 - 2, yt - 2, ww + 4, hh + H * 0.06);
      g.fillStyle = "#8b96a5"; g.fillRect(cx - ww / 2, yp, ww, H * 0.06); const cr = H * 0.12, cy0 = yt + hh + H * 0.25, pinX = cx + cr * Math.sin(ph) * 0.6, pinY = cy0 - cr * Math.cos(ph) * 0.6;
      line(g, [[cx, yp + H * 0.06], [pinX, pinY]], "#9aa7b3", 5); circ(g, cx, cy0, cr * 0.75, null, "#556", 3); circ(g, pinX, pinY, 5, "#cfd8e3");
      if (Vf < 1 / P.r + 0.02 && T2 > 700) for (let k = 0; k < 10; k++) { const a = rnd(k) * PI; line(g, [[cx, yt + 4], [cx + Math.cos(a) * ww * 0.45, yt + 4 + Math.sin(a) * (yp - yt) * 0.9]], "rgba(255,200,80,.9)", 3); }
      txt(g, "fuel injector", cx, yt - 8, C.dim, 10);
      // p-V diagram: the isentropic compression curve, the state now marked
      const gx = W * 0.45, gy = H * 0.1, gw = W * 0.5, gh = H * 0.6; g.strokeStyle = "rgba(255,255,255,.3)"; g.lineWidth = 1; g.strokeRect(gx, gy, gw, gh); const pmax = Math.pow(P.r, 1.4);
      line(g, Array.from({ length: 61 }, (_, i) => { const v = 1 / P.r + (1 - 1 / P.r) * i / 60, p = Math.pow(1 / v, 1.4); return [gx + gw * v, gy + gh * (1 - p / pmax)]; }), C.warm, 2);
      circ(g, gx + gw * Vf, gy + gh * (1 - Math.pow(1 / Vf, 1.4) / pmax), 5, "#fff"); txt(g, "volume →", gx + gw - 30, gy + gh + 12, C.dim, 10); txt(g, "pressure", gx + 4, gy - 8, C.dim, 10, "left");
      label(g, `T now ${qz(P, nf(Tn, 4))} K (${comp ? "compressing" : "expanding"})`, gx + gw / 2, gy + gh + 30, C.ink, fs - 1);
      label(g, shown(P, "T₂", nf(T2, 4), "K") + ` = ${qz(P, nf(T2 - K0, 3))} °C at top dead centre`, gx + gw / 2, H * 0.92, C.warm, fs); },
    readout: (P) => roTex(P, T`T_2 = T_1\,r^{\gamma - 1} = ${fmt(P.T1)} \times ${fmt(P.r)}^{0.4}`, fmt(P.T1 * Math.pow(P.r, 0.4), 1), T`\mathrm{K}`) };

  /* ================================================================ jet engine core */
  const brayton = (rp) => 1 - Math.pow(rp, -0.4 / 1.4);
  V["th-uni-jet"] = {
    params: [par("rp", "Pressure ratio r_p", "", 30, 2, 50, 0.5)],
    ans: (P) => brayton(P.rp),
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), cy = H * 0.5, x0 = W * 0.08, x1 = W * 0.9;
      poly(g, [[x0, cy - H * 0.26], [W * 0.42, cy - H * 0.14], [W * 0.62, cy - H * 0.14], [x1, cy - H * 0.2], [x1, cy + H * 0.2], [W * 0.62, cy + H * 0.14], [W * 0.42, cy + H * 0.14], [x0, cy + H * 0.26]], "rgba(214,230,255,.06)", LINE, 2);
      for (let k = 0; k < 8; k++) { const x = x0 + W * 0.04 + k * W * 0.035, hh = H * (0.24 - k * 0.013); line(g, [[x, cy - hh], [x, cy + hh]], LINE, 1.5); }
      poly(g, [[W * 0.44, cy - H * 0.1], [W * 0.6, cy - H * 0.1], [W * 0.6, cy + H * 0.1], [W * 0.44, cy + H * 0.1]], "rgba(255,120,60,.25)", C.hot, 1.5); for (let k = 0; k < 3; k++) line(g, [[W * 0.66 + k * W * 0.04, cy - H * 0.16], [W * 0.66 + k * W * 0.04, cy + H * 0.16]], LINE, 1.5);
      label(g, "compressor", W * 0.22, cy + H * 0.32, GIV, fs - 1); label(g, "burner", W * 0.52, cy + H * 0.32, C.hot, fs - 1); label(g, "turbine", W * 0.73, cy + H * 0.32, GIV, fs - 1);
      label(g, `pressure ratio r_p = ${nf(P.rp)}, γ = 1.4`, W / 2, H * 0.1, GIV, fs); label(g, ask("η") + " (ideal Brayton)", W / 2, H * 0.92, ASK, fs); },
    draw(g, W, H, t, P) { const fs = fsz(W), eta = brayton(P.rp), cy = H * 0.36, x0 = W * 0.04, x1 = W * 0.96, sq = Math.min(1, Math.log(P.rp) / Math.log(50));
      bg(g, W, H); const hw = (x) => { const u = (x - x0) / (x1 - x0); return H * (u < 0.45 ? 0.24 - 0.12 * sq * u / 0.45 : u < 0.65 ? 0.24 - 0.12 * sq : 0.24 - 0.12 * sq + (u - 0.65) / 0.35 * 0.08); };
      g.fillStyle = "#1a2234"; g.beginPath(); for (let x = x0; x <= x1; x += 6) g.lineTo(x, cy - hw(x)); for (let x = x1; x >= x0; x -= 6) g.lineTo(x, cy + hw(x)); g.fill();
      const bladeSpin = t * 12; for (let k = 0; k < 9; k++) { const x = x0 + (x1 - x0) * (0.03 + k * 0.045), h = hw(x); for (let j = -3; j <= 3; j++) { const y = cy + j / 3.5 * h + Math.sin(bladeSpin + k + j) * 2; line(g, [[x - 4, y], [x + 4, y + 4]], "#9aa7b3", 2); } }
      for (let k = 0; k < 3; k++) { const x = x0 + (x1 - x0) * (0.7 + k * 0.08), h = hw(x); for (let j = -3; j <= 3; j++) { const y = cy + j / 3.5 * h; line(g, [[x - 4, y + 4], [x + 4, y]], "#d08f5a", 2); } }
      const fx0 = x0 + (x1 - x0) * 0.47, fx1 = x0 + (x1 - x0) * 0.63; for (let i = 0; i < 18; i++) { const q = (rnd(i) + t * 1.5) % 1; circ(g, fx0 + (fx1 - fx0) * q, cy + (rnd(i + 3) - 0.5) * hw(fx0) * 1.4, 4 + 4 * (1 - q), `rgba(255,${150 + 80 * rnd(i) | 0},60,${0.8 * (1 - q)})`); }
      for (let i = 0; i < 40; i++) { const q = (rnd(i) + t * 0.5) % 1, x = x0 + (x1 - x0) * q; circ(g, x, cy + (rnd(i + 7) - 0.5) * 1.6 * hw(x), 1.6, q < 0.47 ? "rgba(160,210,255,.7)" : "rgba(255,190,140,.7)"); }
      const gx = W * 0.1, gy = H * 0.68, gw = W * 0.5, gh = H * 0.24; g.strokeStyle = "rgba(255,255,255,.3)"; g.lineWidth = 1; g.strokeRect(gx, gy, gw, gh);
      line(g, Array.from({ length: 50 }, (_, i) => { const r = 1 + 49 * i / 49; return [gx + gw * (r - 1) / 49, gy + gh * (1 - brayton(r) / 0.75)]; }), C.good, 2); circ(g, gx + gw * (P.rp - 1) / 49, gy + gh * (1 - eta / 0.75), 5, "#fff");
      txt(g, "pressure ratio 1 → 50", gx + gw / 2, gy - 8, C.dim, 10); txt(g, "η", gx - 10, gy + 8, C.dim, 11);
      label(g, shown(P, "η", nf(eta, 4), ""), W * 0.8, H * 0.72, C.good, fs + 1); label(g, `compressor exit ${nf(288 * Math.pow(P.rp, 0.2857), 4)} K`, W * 0.64, H * 0.86, C.dim, fs - 2, "left"); },
    readout: (P) => roTex(P, T`\eta = 1 - r_p^{-(\gamma - 1)/\gamma} = 1 - ${fmt(P.rp)}^{-0.2857}`, fmt(brayton(P.rp), 4), "") };

  /* ================================================================ power station */
  const carnot = (P) => 1 - (P.Tc + K0) / (P.Th + K0);
  V["th-uni-powerstation"] = {
    params: [par("Th", "Steam temperature T_H", "°C", 565, 200, 700, 5), par("Tc", "River temperature T_C", "°C", 30, 2, 60, 1)],
    ans: carnot,
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), yb = H * 0.82; ground(g, W * 0.03, W * 0.97, yb, 10);
      poly(g, [[W * 0.08, yb], [W * 0.24, yb], [W * 0.24, H * 0.35], [W * 0.08, H * 0.35]], "rgba(255,90,54,.15)", LINE, 2); label(g, `boiler: steam ${nf(P.Th)} °C`, W * 0.16, H * 0.28, C.hot, fs - 1);
      circ(g, W * 0.42, H * 0.55, H * 0.1, null, LINE, 2); label(g, "turbine", W * 0.42, H * 0.38, GIV, fs - 1); line(g, [[W * 0.24, H * 0.5], [W * 0.32, H * 0.55]], LINE, 2);
      poly(g, [[W * 0.6, yb], [W * 0.78, yb], [W * 0.74, H * 0.5], [W * 0.76, H * 0.3], [W * 0.62, H * 0.3], [W * 0.64, H * 0.5]], "rgba(214,230,255,.06)", LINE, 2); label(g, "cooling", W * 0.69, H * 0.24, GIV, fs - 1);
      wavy(g, W * 0.5, yb + 22, W * 0.95, yb + 22, C.cold, 3, 6); label(g, `river ${nf(P.Tc)} °C`, W * 0.8, yb + 8, C.cold, fs - 1); label(g, ask("ηC"), W * 0.88, H * 0.12, ASK, fs + 1); },
    draw(g, W, H, t, P) { const fs = fsz(W), eC = carnot(P), eR = 0.65 * eC, yb = H * 0.62;
      const sky = g.createLinearGradient(0, 0, 0, yb); sky.addColorStop(0, "#5a7fa8"); sky.addColorStop(1, "#c7d6e6"); g.fillStyle = sky; g.fillRect(0, 0, W, yb); g.fillStyle = "#34472c"; g.fillRect(0, yb, W, H - yb);
      g.fillStyle = "#2c66a8"; g.fillRect(0, yb + H * 0.05, W, H * 0.06); for (let k = 0; k < 10; k++) { g.fillStyle = "rgba(255,255,255,.3)"; g.fillRect((k * 83 + t * 25) % W, yb + H * 0.07, 24, 2); }
      g.fillStyle = "#7a6f66"; g.fillRect(W * 0.06, yb - H * 0.3, W * 0.14, H * 0.3); g.fillStyle = "#8a8580"; g.fillRect(W * 0.12, yb - H * 0.5, W * 0.03, H * 0.2);
      g.fillStyle = `rgb(255,${Math.round(200 - 0.2 * P.Th)},60)`; g.fillRect(W * 0.08, yb - H * 0.12, W * 0.1, H * 0.06);
      g.fillStyle = "#9b9a98"; g.fillRect(W * 0.26, yb - H * 0.16, W * 0.16, H * 0.16); circ(g, W * 0.34, yb - H * 0.08, H * 0.05, null, "#333", 3); for (let k = 0; k < 4; k++) { const a = t * 6 + k * PI / 2; line(g, [[W * 0.34, yb - H * 0.08], [W * 0.34 + H * 0.05 * Math.cos(a), yb - H * 0.08 + H * 0.05 * Math.sin(a)]], "#333", 2); }
      const tx = W * 0.55, tw = W * 0.14; g.fillStyle = "#b9b6b0"; g.beginPath(); g.moveTo(tx - tw / 2, yb); g.quadraticCurveTo(tx - tw * 0.2, yb - H * 0.2, tx - tw * 0.35, yb - H * 0.38); g.lineTo(tx + tw * 0.35, yb - H * 0.38); g.quadraticCurveTo(tx + tw * 0.2, yb - H * 0.2, tx + tw / 2, yb); g.fill();
      for (let i = 0; i < 12; i++) { const q = (rnd(i) + t * 0.15) % 1; circ(g, tx + (rnd(i + 4) - 0.3) * tw * 0.6 + q * W * 0.12, yb - H * 0.4 - q * H * 0.25, tw * (0.2 + 0.4 * q), `rgba(255,255,255,${0.6 * (1 - q)})`); }
      const bx = W * 0.64, bw = W * 0.32, by = H * 0.06; const bar = (y, f, col, txt2) => { g.fillStyle = "rgba(255,255,255,.15)"; g.fillRect(bx, y, bw, 16); g.fillStyle = col; g.fillRect(bx, y, bw * f, 16); txt(g, txt2, bx, y - 8, "#10203a", 11, "left"); };
      bar(by + 14, eC, C.good, `Carnot limit ${qz(P, nf(eC * 100, 3))} %`); bar(by + 54, eR, C.warm, `real plant ≈ ${nf(eR * 100, 2)} %`);
      label(g, shown(P, "ηC", nf(eC, 4), ""), W * 0.84, by + 104, C.ink, fs + 1);
      label(g, `T_H = ${nf(P.Th + K0, 4)} K, T_C = ${nf(P.Tc + K0, 4)} K`, W * 0.5, H * 0.92, C.ink, fs - 1); },
    readout: (P) => roTex(P, T`\eta_C = 1 - \frac{T_C}{T_H} = 1 - \frac{${fmt(P.Tc + K0)}}{${fmt(P.Th + K0)}}`, fmt(carnot(P), 4), "") };

  /* ================================================================ freezer */
  const cop = (P) => (P.Tc + K0) / (P.Th - P.Tc);
  V["th-uni-freezer"] = {
    params: [par("Tc", "Freezer temperature T_C", "°C", -18, -40, 5, 1), par("Th", "Kitchen temperature T_H", "°C", 22, 10, 45, 1)],
    ans: cop,
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), x0 = W * 0.2, x1 = W * 0.5, y0 = H * 0.12, y1 = H * 0.88;
      poly(g, [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], "rgba(127,231,255,.08)", LINE, 2.5); line(g, [[x1 + 10, y0 + 20], [x1 + 10, y1 - 20]], LINE, 1.5, [3, 3]); label(g, `inside T_C = ${nf(P.Tc)} °C`, (x0 + x1) / 2, H * 0.5, C.cold, fs);
      force(g, (x0 + x1) / 2, H * 0.62, x1 + 30, H * 0.62, null, C.cold); label(g, "Q_C out of the box", (x0 + x1) / 2, H * 0.7, C.cold, fs - 2); force(g, x1 + 30, H * 0.3, W * 0.8, H * 0.3, null, C.hot); label(g, `Q_H to the kitchen (${nf(P.Th)} °C)`, W * 0.75, H * 0.22, C.hot, fs - 2);
      force(g, W * 0.65, H * 0.88, W * 0.6, H * 0.66, null, C.warm); label(g, "W (electricity)", W * 0.7, H * 0.92, C.warm, fs - 2); label(g, ask("COP") + " (Carnot)", W * 0.78, H * 0.55, ASK, fs); },
    draw(g, W, H, t, P) { const fs = fsz(W), c = cop(P), x0 = W * 0.06, x1 = W * 0.4, y0 = H * 0.08, y1 = H * 0.9;
      bg(g, W, H); g.fillStyle = "#e8edf2"; g.fillRect(x0, y0, x1 - x0, y1 - y0); g.fillStyle = "#cfe9ff"; g.fillRect(x0 + 8, y0 + 8, x1 - x0 - 16, y1 - y0 - 16);
      for (let k = 0; k < 4; k++) { g.fillStyle = "#b5c7d8"; g.fillRect(x0 + 8, y0 + 8 + k * (y1 - y0 - 16) / 4, x1 - x0 - 16, 3); } for (let k = 0; k < 5; k++) { g.fillStyle = ["#e74c3c", "#3498db", "#2ecc71", "#f1c40f", "#9b59b6"][k]; g.fillRect(x0 + 20 + k * 18, y0 + 30 + (k % 2) * 60, 14, 22); }
      txt(g, `${nf(P.Tc)} °C`, (x0 + x1) / 2, y1 - 30, "#1d4e89", 16);
      g.strokeStyle = "#555"; g.lineWidth = 3; g.beginPath(); for (let k = 0; k < 7; k++) { const y = y0 + 20 + k * (y1 - y0 - 40) / 6; g.lineTo(x1 + 12, y); g.lineTo(x1 + 36, y); } g.stroke(); txt(g, "hot coil", x1 + 24, y0 + 8, C.dim, 10);
      for (let i = 0; i < 12; i++) { const q = (rnd(i) + t * 0.4) % 1; circ(g, x0 + (x1 - x0) * (0.2 + 0.7 * q), y0 + (y1 - y0) * rnd(i + 3), 3, `rgba(51,181,255,${0.9 - q * 0.6})`); }
      for (let i = 0; i < 16; i++) { const q = (rnd(i + 30) + t * 0.5) % 1; circ(g, x1 + 44 + q * W * 0.1, y0 + (y1 - y0) * rnd(i + 33) - q * 30, 3.5, `rgba(255,90,54,${0.9 - q * 0.8})`); }
      const sc = W * 0.045, bx = W * 0.62, by = H * 0.18; const bl = (y, v, col, s) => { g.fillStyle = col; g.fillRect(bx, y, Math.min(W * 0.3, v * sc), 14); txt(g, s, bx, y - 8, col, 11, "left"); };
      bl(by, 1, C.warm, "1 J of electricity"); bl(by + 40, Math.min(c, 6), C.cold, `${qz(P, nf(c, 3))} J out of the freezer`); bl(by + 80, Math.min(c + 1, 7), C.hot, `${qz(P, nf(c + 1, 3))} J into the kitchen`);
      graph(g, W * 0.6, H * 0.62, W * 0.36, H * 0.22, (q) => cl(((q + K0) / (P.Th - q)) / 20, 0, 1) * 2 - 1, -40, 5, P.Tc, C.ice, "Carnot COP, −40 to 5 °C");
      label(g, shown(P, "COP", nf(c, 4), ""), W * 0.78, H * 0.94, C.warm, fs); },
    readout: (P) => roTex(P, T`\mathrm{COP} = \frac{T_C}{T_H - T_C} = \frac{${fmt(P.Tc + K0)}}{${fmt(P.Th - P.Tc)}}`, fmt(cop(P), 3), "") };

  FS.probVizRegister();
})(FS);
