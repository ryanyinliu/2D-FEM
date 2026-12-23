/* Copyright (c) 2026 Ryan Liu. All rights reserved. Multiphysics Studio Student - proprietary; see LICENSE.md.
   Copying, redistributing or reselling this file or the app is prohibited without written permission. */
/* probviz.js - every bank problem's own figure and live view.
   Each problem (problems.js) gets
     fig(g, W, H, P)        a still, textbook-style diagram: the setup, supports, loads, flow, dimensions, with the
                            same symbols and numbers as the Given table and the unknown marked "?"
     draw(g, W, H, t, P)    a live view of exactly that problem, starting at its given values; every given is a
                            slider; structural problems show a finite-element result (lessonsim.js studies)
     readout(P), ans(P)     the working, and the answer the live view computes (checked against the problem's answer)
   The live views are registered as lesson animations "pv-<problem id>", so teachers can also pick them (with their
   own numbers) for their own problems and lessons. While a problem is unsolved its live view runs with P._quiz set:
   the unknown shows "?" (in the picture and in the working). */
var FS = (typeof FS !== "undefined") ? FS : {};
(function (FS) {
  "use strict";
  if (!FS.animKit) return;
  const K = FS.animKit, { C, bg, arrow, label, graph, frame, lut, heat, fmt, nf, qz, rnd, T } = K;
  const PI = Math.PI, D2R = PI / 180;
  const V = {};
  const par = (k, label, unit, def, min, max, step) => ({ k, label, unit, def, min, max, step });
  const fsz = (W) => Math.max(12, Math.min(14, W / 28));

  /* ---------------------------------------------------------------- figure kit (blueprint style) */
  const INK = "#d6e6ff", GIV = "#9fd3ff", ASK = C.hot, LINE = "rgba(214,230,255,.85)";
  const bp = (g, W, H) => { g.fillStyle = "#0b1a33"; g.fillRect(0, 0, W, H); g.strokeStyle = "rgba(120,170,255,.07)"; g.lineWidth = 1;
    const s = Math.max(14, Math.min(W, H) / 14); g.beginPath(); for (let x = s; x < W; x += s) { g.moveTo(x, 0); g.lineTo(x, H); } for (let y = s; y < H; y += s) { g.moveTo(0, y); g.lineTo(W, y); } g.stroke(); };
  const line = (g, pts, col, w, dash) => { g.strokeStyle = col || LINE; g.lineWidth = w || 2; g.setLineDash(dash || []); g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.stroke(); g.setLineDash([]); };
  const poly = (g, pts, fill, stroke, w) => { g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath(); if (fill) { g.fillStyle = fill; g.fill(); } if (stroke) { g.strokeStyle = stroke; g.lineWidth = w || 2; g.stroke(); } };
  const circ = (g, x, y, r, fill, stroke, w) => { g.beginPath(); g.arc(x, y, Math.max(0.5, r), 0, 2 * PI); if (fill) { g.fillStyle = fill; g.fill(); } if (stroke) { g.strokeStyle = stroke; g.lineWidth = w || 2; g.stroke(); } };
  const tick = (g, x0, y0, x1, y1, col) => { const a = Math.atan2(y1 - y0, x1 - x0), h = 6; g.fillStyle = col; for (const [x, y, s] of [[x0, y0, 1], [x1, y1, -1]]) { g.beginPath(); g.moveTo(x, y); g.lineTo(x + s * h * Math.cos(a - 0.4), y + s * h * Math.sin(a - 0.4)); g.lineTo(x + s * h * Math.cos(a + 0.4), y + s * h * Math.sin(a + 0.4)); g.closePath(); g.fill(); } };
  // dimension lines: arrows both ends, short extension marks, the text beside the middle
  const dimH = (g, x0, x1, y, txt, col, fs, below) => { col = col || GIV; line(g, [[x0, y], [x1, y]], col, 1.2); tick(g, x0, y, x1, y, col); line(g, [[x0, y - 6], [x0, y + 6]], col, 1); line(g, [[x1, y - 6], [x1, y + 6]], col, 1); if (txt) label(g, txt, (x0 + x1) / 2, y + (below ? 12 : -12), col, fs || 12); };
  const dimV = (g, x, y0, y1, txt, col, fs, left) => { col = col || GIV; line(g, [[x, y0], [x, y1]], col, 1.2); tick(g, x, y0, x, y1, col); line(g, [[x - 6, y0], [x + 6, y0]], col, 1); line(g, [[x - 6, y1], [x + 6, y1]], col, 1); if (txt) label(g, txt, x + (left ? -8 : 8), (y0 + y1) / 2, col, fs || 12, left ? "right" : "left"); };
  const hatchBox = (g, x0, y0, x1, y1, col) => { g.save(); g.beginPath(); g.rect(x0, y0, x1 - x0, y1 - y0); g.clip(); g.fillStyle = "rgba(160,190,230,.12)"; g.fillRect(x0, y0, x1 - x0, y1 - y0);
    g.strokeStyle = col || "rgba(214,230,255,.45)"; g.lineWidth = 1; g.beginPath(); const s = 7; for (let k = -(y1 - y0); k < x1 - x0 + (y1 - y0); k += s) { g.moveTo(x0 + k, y1); g.lineTo(x0 + k + (y1 - y0), y0); } g.stroke(); g.restore(); };
  const ground = (g, x0, x1, y, d) => { hatchBox(g, x0, y, x1, y + (d || 10)); line(g, [[x0, y], [x1, y]], LINE, 2); };
  const wallV = (g, x, y0, y1, side) => { const d = 12; hatchBox(g, side < 0 ? x - d : x, y0, side < 0 ? x : x + d, y1); line(g, [[x, y0], [x, y1]], LINE, 2); };
  const pin = (g, x, y, s) => { s = s || 12; poly(g, [[x, y], [x - s, y + 1.5 * s], [x + s, y + 1.5 * s]], "rgba(214,230,255,.15)", LINE, 1.5); circ(g, x, y, 3, "#0b1a33", LINE, 1.5); ground(g, x - 1.6 * s, x + 1.6 * s, y + 1.5 * s, 7); };
  const roller = (g, x, y, s) => { s = s || 12; poly(g, [[x, y], [x - s, y + 1.2 * s], [x + s, y + 1.2 * s]], "rgba(214,230,255,.15)", LINE, 1.5); for (const dx of [-0.6, 0, 0.6]) circ(g, x + dx * s, y + 1.2 * s + 3.5, 3, null, LINE, 1.2); ground(g, x - 1.6 * s, x + 1.6 * s, y + 1.2 * s + 7, 7); };
  const force = (g, x0, y0, x1, y1, txt, col, fs, at) => { arrow(g, x0, y0, x1, y1, col || C.warm, 2.5, 10); if (txt) { const [lx, ly] = at || [x0, y0]; label(g, txt, lx, ly, col || C.warm, fs || 12); } };
  const udl = (g, x0, x1, y, h, n, col) => { col = col || C.warm; line(g, [[x0, y - h], [x1, y - h]], col, 1.5); for (let i = 0; i <= n; i++) { const x = x0 + (x1 - x0) * i / n; arrow(g, x, y - h, x, y - 1, col, 1.5, 6); } };
  const wavy = (g, x0, y0, x1, y1, col, amp, n) => { const L = Math.hypot(x1 - x0, y1 - y0), ux = (x1 - x0) / L, uy = (y1 - y0) / L; g.strokeStyle = col; g.lineWidth = 1.6; g.beginPath();
    for (let i = 0; i <= 40; i++) { const s = i / 40, w = Math.sin(s * PI * 2 * (n || 3)) * (amp || 4); const x = x0 + ux * L * s * 0.85 - uy * w, y = y0 + uy * L * s * 0.85 + ux * w; i ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke(); arrow(g, x0 + ux * L * 0.8, y0 + uy * L * 0.8, x1, y1, col, 1.6, 7); };
  const curlArrow = (g, x, y, r, a0, a1, col) => { g.strokeStyle = col; g.lineWidth = 2; g.beginPath(); g.arc(x, y, r, a0, a1, a1 < a0); g.stroke(); const ex = x + r * Math.cos(a1), ey = y + r * Math.sin(a1), d = a1 < a0 ? -1 : 1, tx = -Math.sin(a1) * d, ty = Math.cos(a1) * d; arrow(g, ex - tx * 6, ey - ty * 6, ex + tx * 2, ey + ty * 2, col, 2, 8); };
  const gauge = (g, x, y, r, f, col, txt, fs) => { g.strokeStyle = "rgba(255,255,255,.25)"; g.lineWidth = 6; g.beginPath(); g.arc(x, y, r, PI, 2 * PI); g.stroke();
    g.strokeStyle = col; g.beginPath(); g.arc(x, y, r, PI, PI + PI * Math.max(0, Math.min(1, f))); g.stroke(); const a = PI + PI * Math.max(0, Math.min(1, f)); line(g, [[x, y], [x + r * 0.85 * Math.cos(a), y + r * 0.85 * Math.sin(a)]], "#fff", 2); circ(g, x, y, 3, "#fff");
    if (txt) label(g, txt, x, y + 14, col, fs); };
  // fixed text (axis ticks, scale marks): drawn where asked, not moved by the label placer
  const txt = (g, s, x, y, col, size, align) => { g.fillStyle = col || C.dim; g.font = `600 ${Math.max(11, size || 11)}px system-ui`; g.textAlign = align || "center"; g.textBaseline = "middle"; g.fillText(s, x, y); };
  const ask = (s) => `${s} = ?`;
  // live-view text: the unknown is "?" until the problem is solved
  const shown = (P, s, v, unit) => `${s} = ${qz(P, v)}${unit ? " " + unit : ""}`;
  const roTex = (P, tex, v, unit) => P && P._quiz ? tex + " = \\;?" : tex + ` = ${v}${unit ? "\\ " + unit : ""}`;
  // a dotted particle stream along a path s(u) for u in [0, 1] (positions advance with speed sp(u) on screen)
  const parts = (g, n, t, rate, pos, col, r) => { g.fillStyle = col || "rgba(255,255,255,.85)"; for (let i = 0; i < n; i++) { const u = (rnd(i) + t * rate) % 1, p = pos(u, i); if (p) { g.beginPath(); g.arc(p[0], p[1], r || 2, 0, 7); g.fill(); } } };
  const vis = (x, lo, hi) => Math.max(0, Math.min(1, (Math.log10(Math.max(x, 1e-30)) - Math.log10(lo)) / (Math.log10(hi) - Math.log10(lo))));   // 0..1 on a log scale

  /* ================================================================ flow & heat */
  // an irregular island outline (seeded), r(θ) around a centre, radius R
  const islandPts = (cx, cy, R) => Array.from({ length: 28 }, (_, i) => { const a = i / 28 * 2 * PI, r = R * (0.78 + 0.22 * Math.sin(3 * a + 1) * 0.6 + 0.12 * Math.cos(5 * a)); return [cx + r * Math.cos(a), cy + r * Math.sin(a) * 0.9]; });
  const cloudSwirl = (g, x, y, r, dir, a, rot) => { g.save(); g.translate(x, y); g.rotate(rot); g.strokeStyle = `rgba(255,255,255,${a})`; g.lineCap = "round";
    for (let k = 0; k < 3; k++) { g.lineWidth = r * (0.32 - k * 0.08); g.beginPath(); for (let i = 0; i <= 40; i++) { const th = i / 40 * 4.2, rr = r * (0.15 + 0.85 * i / 40) * (1 - k * 0.12); const px = rr * Math.cos(th * dir + k), py = rr * Math.sin(th * dir + k); i ? g.lineTo(px, py) : g.moveTo(px, py); } g.stroke(); } g.restore(); };
  V["f-hs-island"] = {
    params: [par("U", "Wind speed U", "m/s", 8, 2, 20, 0.5), par("D", "Island width D", "km", 20, 2, 50, 1), par("St", "Strouhal number St", "", 0.2, 0.15, 0.25, 0.01)],
    ans: (P) => P.D * 1000 / (P.St * P.U) / 3600,
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), cx = W * 0.22, cy = H * 0.5, R = Math.min(H * 0.17, W * 0.09);
      poly(g, islandPts(cx, cy, R), "rgba(120,170,90,.35)", LINE, 2); label(g, "island (seen from a satellite)", cx, cy + R + 22, GIV, fs - 1);
      dimV(g, cx - R - 14, cy - R * 0.92, cy + R * 0.92, `D = ${nf(P.D)} km`, GIV, fs, true);
      for (const dy of [-1.4, 1.4]) force(g, W * 0.02, cy + dy * R, W * 0.1, cy + dy * R, null, GIV); label(g, `wind U = ${nf(P.U)} m/s`, W * 0.1, H * 0.1, GIV, fs);
      for (let k = 0; k < 4; k++) curlArrow(g, cx + R * 2.2 + k * R * 1.7, cy + (k % 2 ? 1 : -1) * R * 0.7, R * 0.5, 0, k % 2 ? -4.5 : 4.5, "rgba(214,230,255,.7)");
      dimH(g, cx + R * 2.2, cx + R * 2.2 + 2 * R * 1.7, cy - R * 1.6, "one period T", ASK, fs); label(g, ask("T") + " in hours", W * 0.75, H * 0.88, ASK, fs); label(g, `St = ${nf(P.St)}`, W * 0.9, H * 0.1, GIV, fs); },
    draw(g, W, H, t, P) { const fs = fsz(W), T = P.D * 1000 / (P.St * P.U), cx = W * 0.18, cy = H * 0.5, R = Math.min(H * 0.15, W * 0.08) * (0.6 + 0.4 * P.D / 50), hrs = 2.2 / Math.max(T / 3600, 0.1);   // screen seconds per hour
      const gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, "#0b3550"); gr.addColorStop(1, "#08263b"); g.fillStyle = gr; g.fillRect(0, 0, W, H);
      const sp = W * 0.05 * (0.5 + P.U / 20);   // cloud drift, px per screen second
      for (let i = 0; i < 40; i++) { const u = (rnd(i) + t * sp / W) % 1, y = H * rnd(i + 3); if (Math.abs(y - cy) < R * 1.1 && u * W > cx - R * 1.4 && u * W < cx + R * 2) continue; g.fillStyle = "rgba(255,255,255,.08)"; g.beginPath(); g.ellipse(u * W, y, 30, 6, 0, 0, 2 * PI); g.fill(); }
      const per = T / 3600 * hrs, n = 9;
      for (let k = 0; k < n; k++) { const age = (t % per) / per * 0.5 + k * 0.5, x = cx + R * 1.6 + age * per * sp, up = (Math.floor(t / per * 2) - k) % 2 === 0; if (x > W + R) continue;
        cloudSwirl(g, x, cy + (up ? -1 : 1) * R * 0.6, R * (0.55 + 0.05 * age), up ? 1 : -1, Math.max(0.15, 0.75 - age * 0.07), -t * 0.4 * (up ? 1 : -1)); }
      poly(g, islandPts(cx, cy, R), "#4f7a3a", "#d8c98a", 2); circ(g, cx - R * 0.15, cy - R * 0.1, R * 0.28, "#6b8f4e");
      const hours = (t / hrs); label(g, `clock: ${nf(hours, 3)} h`, W - 10, H * 0.08, C.ice, fs, "right"); label(g, `U = ${nf(P.U)} m/s, D = ${nf(P.D)} km, St = ${nf(P.St)}`, 10, H * 0.08, C.ice, fs - 1, "left");
      label(g, shown(P, "T", nf(T / 3600, 3), "h") + " between same-side swirls", W * 0.6, H * 0.93, C.warm, fs); },
    readout: (P) => roTex(P, T`T = \frac{1}{f} = \frac{D}{\mathrm{St}\,U} = \frac{${fmt(P.D * 1000)}}{${fmt(P.St)} \times ${fmt(P.U)}}\ \mathrm{s}`, fmt(P.D * 1000 / (P.St * P.U) / 3600, 3), T`\mathrm{h}`) };

  const tapV = (P, y) => Math.sqrt(P.v1 * P.v1 + 2 * 9.81 * y), tapD = (P, y) => P.d1 * Math.sqrt(P.v1 / tapV(P, y));
  const tapFig = (g, x, y, s) => { g.fillStyle = "#b8c4d0"; g.fillRect(x - s * 2.2, y - s * 2.6, s * 3.2, s * 0.9); g.fillRect(x - s * 2.2, y - s * 3.6, s * 0.9, s * 1.9); g.fillRect(x - s * 0.7, y - s * 1.8, s * 1.4, s * 1.8); g.fillStyle = "#8995a2"; g.fillRect(x - s * 2.9, y - s * 4.2, s * 2.3, s * 0.6); };
  V["f-hs-tapstream"] = {
    params: [par("d1", "Diameter at the tap d₁", "cm", 1.2, 0.5, 2, 0.05), par("v1", "Speed at the tap v₁", "m/s", 0.5, 0.2, 2, 0.05), par("h", "Height fallen h", "cm", 20, 5, 40, 1)],
    ans: (P) => tapD(P, P.h / 100),
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), x = W * 0.42, y0 = H * 0.24, y1 = H * 0.86, sc = W * 0.05, s = 14; tapFig(g, x, y0, s);
      const pts = (sg) => Array.from({ length: 31 }, (_, i) => { const yy = P.h / 100 * i / 30; return [x + sg * tapD(P, yy) * sc / 2, y0 + (y1 - y0) * i / 30]; });
      poly(g, pts(-1).concat(pts(1).reverse()), "rgba(51,181,255,.35)", LINE, 1.5);
      dimH(g, x - P.d1 * sc / 2, x + P.d1 * sc / 2, y0 + 12, null, GIV); label(g, `d₁ = ${nf(P.d1)} cm, v₁ = ${nf(P.v1)} m/s`, x + P.d1 * sc / 2 + 14, y0 + 12, GIV, fs, "left");
      dimV(g, x - W * 0.12, y0, y1, `h = ${nf(P.h)} cm`, GIV, fs, true); const d2 = tapD(P, P.h / 100); dimH(g, x - d2 * sc / 2 - 8, x + d2 * sc / 2 + 8, y1 + 10, null, ASK);
      label(g, ask("d₂"), x + 34, y1 + 10, ASK, fs, "left"); label(g, "g = 9.81 m/s²", W * 0.85, H * 0.5, GIV, fs - 1); },
    draw(g, W, H, t, P) { bg(g, W, H); const fs = fsz(W), x = W * 0.35, y0 = H * 0.2, y1 = H * 0.86, Hm = P.h / 100, sc = Math.min(W * 0.06, 50), s = 12; tapFig(g, x, y0, s);
      const ypx = (yy) => y0 + (y1 - y0) * yy / Hm, pts = (sg) => Array.from({ length: 41 }, (_, i) => { const yy = Hm * i / 40; return [x + sg * tapD(P, yy) * sc / 2 * (1 + 0.03 * Math.sin(t * 9 + i)), ypx(yy)]; });
      const gr = g.createLinearGradient(x - 20, 0, x + 20, 0); gr.addColorStop(0, "rgba(90,170,255,.55)"); gr.addColorStop(0.5, "rgba(200,235,255,.9)"); gr.addColorStop(1, "rgba(90,170,255,.55)");
      g.fillStyle = gr; g.beginPath(); pts(-1).concat(pts(1).reverse()).forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath(); g.fill();
      // tracer specks: each falls with the real free-fall speed (time is slowed 4×)
      for (let i = 0; i < 16; i++) { const tf = (Math.sqrt(P.v1 * P.v1 + 2 * 9.81 * Hm) - P.v1) / 9.81, tt = ((rnd(i) * tf + t / 4) % tf), yy = P.v1 * tt + 4.905 * tt * tt; circ(g, x + (rnd(i + 5) - 0.5) * tapD(P, yy) * sc * 0.6, ypx(yy), 1.8, "#fff"); }
      g.fillStyle = "#45525f"; g.fillRect(x - W * 0.15, y1 + 4, W * 0.3, 8); label(g, "sink", x, y1 + 22, C.dim, fs - 1);
      const v2 = tapV(P, Hm), d2 = tapD(P, Hm); label(g, `v₁ = ${nf(P.v1)} m/s, d₁ = ${nf(P.d1)} cm`, x + W * 0.1, y0 + 8, C.ice, fs, "left"); label(g, `v₂ = ${qz(P, nf(v2, 3))} m/s`, x + W * 0.1, y1 - 28, C.ice, fs, "left");
      label(g, shown(P, "d₂", nf(d2, 3), "cm"), x + W * 0.1, y1 - 6, C.warm, fs, "left"); label(g, `fallen h = ${nf(P.h)} cm (shown slowed 4×)`, W * 0.75, H * 0.08, C.dim, fs - 1); },
    readout: (P) => roTex(P, T`v_2 = \sqrt{v_1^2 + 2gh} = ${fmt(tapV(P, P.h / 100), 3)}\ \mathrm{m/s},\quad d_2 = d_1\sqrt{\frac{v_1}{v_2}} = ${fmt(P.d1)} \times \sqrt{\frac{${fmt(P.v1)}}{${fmt(tapV(P, P.h / 100), 3)}}}`, fmt(tapD(P, P.h / 100), 3), T`\mathrm{cm}`) };

  const potQ = (P) => P.k * PI * (P.D / 100) ** 2 / 4 * P.dT / (P.L / 1000);
  const flame = (g, x0, x1, y, t, s) => { for (let i = 0; i < 9; i++) { const x = x0 + (x1 - x0) * (i + 0.5) / 9, hh = s * (0.8 + 0.3 * Math.sin(t * 13 + i * 2.1));
    g.fillStyle = "rgba(80,140,255,.8)"; g.beginPath(); g.moveTo(x - s * 0.25, y); g.quadraticCurveTo(x, y - hh * 1.4, x + s * 0.25, y); g.fill(); g.fillStyle = "rgba(255,200,90,.55)"; g.beginPath(); g.moveTo(x - s * 0.12, y); g.quadraticCurveTo(x, y - hh * 0.9, x + s * 0.12, y); g.fill(); } };
  V["f-hs-pot"] = {
    params: [par("D", "Base diameter D", "cm", 20, 10, 30, 1), par("L", "Base thickness L", "mm", 4, 1, 10, 0.5), par("dT", "Temperature difference ΔT", "K", 1.5, 0.5, 20, 0.5), par("k", "Conductivity k", "W/(m·K)", 205, 15, 400, 5)],
    ans: potQ,
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), x0 = W * 0.22, x1 = W * 0.68, yb = H * 0.66, th = Math.max(8, P.L * 3), yt = H * 0.2;
      poly(g, [[x0, yt], [x0, yb], [x1, yb], [x1, yt], [x1 - 6, yt], [x1 - 6, yb - th], [x0 + 6, yb - th], [x0 + 6, yt]], "rgba(190,200,215,.3)", LINE, 2);
      poly(g, [[x0 + 6, yt + 30], [x1 - 6, yt + 30], [x1 - 6, yb - th], [x0 + 6, yb - th]], "rgba(51,181,255,.18)", null); label(g, "water", (x0 + x1) / 2, yt + 50, GIV, fs - 1);
      line(g, [[x1 - 6, yb - th], [x1 + 10, yb - th]], GIV, 1); dimV(g, x1 + 18, yb - th, yb, null, GIV); label(g, `L = ${nf(P.L)} mm`, x1 + 28, yb - th / 2, GIV, fs, "left");
      dimH(g, x0, x1, yb + 40, `D = ${nf(P.D)} cm`, GIV, fs, true); for (let i = 0; i < 6; i++) { const x = x0 + 20 + i * (x1 - x0 - 40) / 5; poly(g, [[x - 7, yb + 22], [x, yb + 4], [x + 7, yb + 22]], "rgba(80,140,255,.6)"); }
      label(g, `ΔT = ${nf(P.dT)} K across the base, k = ${nf(P.k)} W/(m·K)`, (x0 + x1) / 2, H * 0.08, GIV, fs - 1); arrow(g, (x0 + x1) / 2, yb - 2, (x0 + x1) / 2, yb - th - 30, ASK, 2.5, 9); label(g, ask("Q"), (x0 + x1) / 2 + 22, yb - th - 30, ASK, fs, "left"); },
    draw(g, W, H, t, P) { bg(g, W, H); const fs = fsz(W), Q = potQ(P), x0 = W * 0.18, x1 = W * 0.62, yb = H * 0.62, th = Math.max(6, P.L * 2.4), yt = H * 0.14, wl = yt + 26;
      flame(g, x0 + 10, x1 - 10, yb + 34, t, 16); g.fillStyle = "#2a3038"; g.fillRect(x0 - 20, yb + 34, x1 - x0 + 40, 8);
      const bgr = g.createLinearGradient(0, yb, 0, yb - th); bgr.addColorStop(0, heat(0.55 + 0.3 * Math.min(1, P.dT / 20))); bgr.addColorStop(1, heat(0.55)); g.fillStyle = bgr; g.fillRect(x0, yb - th, x1 - x0, th);
      g.fillStyle = "#9aa6b3"; g.fillRect(x0 - 6, yt, 6, yb - yt); g.fillRect(x1, yt, 6, yb - yt); g.fillStyle = "rgba(51,140,230,.35)"; g.fillRect(x0, wl, x1 - x0, yb - th - wl);
      parts(g, Math.round(4 + 26 * vis(Q, 50, 20000)), t, 0.8, (u, i) => [x0 + (x1 - x0) * rnd(i + 2), yb - th * u], "#ffe08a", 1.8);
      const nb = Math.round(2 + 28 * vis(Q, 100, 20000)); for (let i = 0; i < nb; i++) { const u = (rnd(i) + t * (0.2 + 0.5 * rnd(i + 8))) % 1; circ(g, x0 + 8 + (x1 - x0 - 16) * rnd(i + 4) + 3 * Math.sin(t * 6 + i), yb - th - 4 - u * (yb - th - wl - 8), 2 + 3 * u, null, "rgba(255,255,255,.7)", 1.2); }
      for (let k = 0; k < 4; k++) { const u = (t * 0.3 + k / 4) % 1; g.strokeStyle = `rgba(255,255,255,${0.35 * (1 - u)})`; g.lineWidth = 3; g.beginPath(); const sx = x0 + (x1 - x0) * (0.2 + 0.2 * k); g.moveTo(sx, wl - 4 - u * 60); g.quadraticCurveTo(sx + 12 * Math.sin(t * 2 + k), wl - 30 - u * 60, sx, wl - 56 - u * 60); g.stroke(); }
      gauge(g, W * 0.83, H * 0.45, Math.min(W * 0.09, 40), Q / 5000, C.warm, shown(P, "Q", nf(Q, 4), "W"), fs);
      label(g, `D = ${nf(P.D)} cm, L = ${nf(P.L)} mm, ΔT = ${nf(P.dT)} K, k = ${nf(P.k)}`, 10, H * 0.05, C.ice, fs - 1, "left"); label(g, "more heat: more bubbles", (x0 + x1) / 2, H * 0.94, C.dim, fs - 1); },
    readout: (P) => roTex(P, T`Q = \frac{k\,(\pi D^2/4)\,\Delta T}{L} = \frac{${fmt(P.k)} \times ${fmt(PI * (P.D / 100) ** 2 / 4, 4)} \times ${fmt(P.dT)}}{${fmt(P.L / 1000, 4)}}`, fmt(potQ(P), 4), T`\mathrm{W}`) };

  V["f-hs-hotair"] = {
    params: [par("T1", "Room air T₁", "K", 293, 250, 320, 1), par("T2", "Heated air T₂", "K", 333, 280, 420, 1), par("rho1", "Room air density ρ₁", "kg/m³", 1.2, 1, 1.4, 0.01)],
    ans: (P) => P.rho1 * P.T1 / P.T2,
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), s = Math.min(W * 0.3, H * 0.5), y0 = H * 0.2, xa = W * 0.12, xb = W * 0.58;
      for (const [x, hot] of [[xa, false], [xb, true]]) { poly(g, [[x, y0], [x + s, y0], [x + s, y0 + s], [x, y0 + s]], hot ? "rgba(255,90,54,.12)" : "rgba(51,181,255,.12)", LINE, 2);
        for (let i = 0; i < (hot ? 14 : 18); i++) circ(g, x + s * (0.1 + 0.8 * rnd(i + (hot ? 50 : 0))), y0 + s * (0.1 + 0.8 * rnd(i + 20 + (hot ? 50 : 0))), 3, hot ? C.hot : C.cold); }
      label(g, `T₁ = ${nf(P.T1)} K, ρ₁ = ${nf(P.rho1)} kg/m³`, xa + s / 2, y0 + s + 16, GIV, fs); label(g, `T₂ = ${nf(P.T2)} K, ${ask("ρ₂")}`, xb + s / 2, y0 + s + 16, ASK, fs);
      for (let k = 0; k < 3; k++) { const x = xb + s * (0.3 + 0.2 * k); poly(g, [[x - 6, y0 + s + 40], [x, y0 + s + 26], [x + 6, y0 + s + 40]], C.warm); }
      label(g, "same pressure p in both", W / 2, y0 - 12, GIV, fs); },
    draw(g, W, H, t, P) { bg(g, W, H); const fs = fsz(W), s = Math.min(W * 0.34, H * 0.56), y0 = H * 0.16, xa = W * 0.08, xb = W * 0.56, r2 = P.rho1 * P.T1 / P.T2;
      for (const [x, T, rho, hot] of [[xa, P.T1, P.rho1, false], [xb, P.T2, r2, true]]) {
        g.fillStyle = hot ? "rgba(255,90,54,.1)" : "rgba(51,181,255,.1)"; g.fillRect(x, y0, s, s); g.strokeStyle = C.steel; g.lineWidth = 2; g.strokeRect(x, y0, s, s);
        const n = Math.round(34 * rho / 1.3), v = 0.25 * Math.sqrt(T / 293);
        for (let i = 0; i < n; i++) { const k = i + (hot ? 300 : 0), px = Math.abs(((rnd(k) + t * v * (rnd(k + 1) - 0.5) * 2) % 2 + 2) % 2 - 1), py = Math.abs(((rnd(k + 2) + t * v * (rnd(k + 3) - 0.5) * 2) % 2 + 2) % 2 - 1);
          circ(g, x + 5 + px * (s - 10), y0 + 5 + py * (s - 10), 3, hot ? C.hot : C.cold); }
        label(g, `${nf(n)} molecules shown`, x + s / 2, y0 + s + 14, C.dim, fs - 1); }
      for (let k = 0; k < 4; k++) { const x = xb + s * (0.2 + 0.2 * k), fl = 8 + 4 * Math.sin(t * 9 + k); poly(g, [[x - 6, y0 + s + 40], [x, y0 + s + 40 - fl * 1.6], [x + 6, y0 + s + 40]], C.warm); }
      label(g, `T₁ = ${nf(P.T1)} K, ρ₁ = ${nf(P.rho1)} kg/m³`, xa + s / 2, y0 - 12, C.ice, fs); label(g, `T₂ = ${nf(P.T2)} K, ` + shown(P, "ρ₂", nf(r2, 4), "kg/m³"), xb + s / 2, y0 - 12, C.warm, fs);
      label(g, `hotter: molecules faster, fewer per m³ (ρ ∝ 1/T). Lift ${qz(P, nf((P.rho1 - r2) * 9.81))} N per m³ of hot air`, W / 2, H * 0.95, C.dim, fs - 1); },
    readout: (P) => roTex(P, T`\rho_2 = \rho_1 \frac{T_1}{T_2} = ${fmt(P.rho1)} \times \frac{${fmt(P.T1)}}{${fmt(P.T2)}}`, fmt(P.rho1 * P.T1 / P.T2, 3), T`\mathrm{kg/m^3}`) };

  V["f-hs-torricelli"] = {
    params: [par("h", "Water depth above the hole h", "m", 1.25, 0.1, 3, 0.05), par("g", "Gravity g", "m/s²", 9.81, 1.6, 25, 0.01)],
    ans: (P) => Math.sqrt(2 * P.g * P.h),
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), x0 = W * 0.12, x1 = W * 0.42, yb = H * 0.85, yt = H * 0.12, ys = H * 0.25, yh = H * 0.72;
      poly(g, [[x0, ys], [x1, ys], [x1, yb], [x0, yb]], "rgba(51,181,255,.22)"); line(g, [[x0, yt], [x0, yb], [x1, yb], [x1, yt]], LINE, 2.5); line(g, [[x0, ys], [x1, ys]], "#7fe7ff", 1.5);
      poly(g, [[(x0 + x1) / 2 - 6, ys - 10], [(x0 + x1) / 2 + 6, ys - 10], [(x0 + x1) / 2, ys]], "#7fe7ff");
      dimV(g, x0 + 22, ys, yh, `h = ${nf(P.h)} m`, GIV, fs); circ(g, x1, yh, 4, "#0b1a33", LINE, 1.5);
      g.strokeStyle = "rgba(51,181,255,.8)"; g.lineWidth = 4; g.beginPath(); g.moveTo(x1, yh); g.quadraticCurveTo(x1 + W * 0.25, yh, x1 + W * 0.42, yb); g.stroke();
      force(g, x1 + 8, yh - 16, x1 + W * 0.2, yh - 16, null, ASK); label(g, ask("v"), x1 + W * 0.14, yh - 32, ASK, fs); label(g, `g = ${nf(P.g)} m/s²`, W * 0.8, H * 0.15, GIV, fs); ground(g, W * 0.02, W * 0.98, yb, 8); },
    draw(g, W, H, t, P) { bg(g, W, H); const fs = fsz(W), v = Math.sqrt(2 * P.g * P.h), yb = H * 0.9, x0 = W * 0.08, x1 = W * 0.3, hp = Math.min(H * 0.62, H * 0.62 * P.h / 3 + H * 0.12), yh = yb - H * 0.06, ys = yh - hp, m = hp / P.h;
      g.fillStyle = "rgba(51,181,255,.3)"; g.fillRect(x0, ys, x1 - x0, yb - ys); g.strokeStyle = C.steel; g.lineWidth = 3; g.beginPath(); g.moveTo(x0, ys - 20); g.lineTo(x0, yb); g.lineTo(x1, yb); g.lineTo(x1, ys - 20); g.stroke();
      for (let i = 0; i < 6; i++) { const y = ys - 30 + ((t * 60 + i * 9) % 30); g.fillStyle = "rgba(127,231,255,.8)"; g.fillRect((x0 + x1) / 2 - 1.5, y, 3, 5); }   // a tap keeps the level up
      for (let i = 0; i < 70; i++) { const tt = (rnd(i) + t * 0.8) % 1 * 2, x = x1 + v * tt * m * 0.5, y = yh + 0.5 * P.g * tt * tt * m * 0.5; if (y > yb || x > W) continue; circ(g, x, y, 2.4, "rgba(127,231,255,.9)"); }
      // a drop falling h beside the tank reaches the same speed
      const tf = Math.sqrt(2 * P.h / P.g), tt = (t * 0.5) % (tf * 1.4), yd = ys + 0.5 * P.g * Math.min(tt, tf) ** 2 * m; circ(g, x0 - 16, Math.min(yh, yd), 5, C.ice); line(g, [[x0 - 16, ys], [x0 - 16, yh]], "rgba(255,255,255,.25)", 1, [3, 3]);
      label(g, `h = ${nf(P.h)} m`, x0 + (x1 - x0) / 2, (ys + yh) / 2, "#fff", fs); line(g, [[x1 - 10, ys], [x1 - 10, yh]], "rgba(255,255,255,.5)", 1); label(g, shown(P, "v", nf(v), "m/s") + " out of the hole", W * 0.66, H * 0.2, C.warm, fs);
      label(g, "a drop falling h reaches the same speed", W * 0.62, H * 0.08, C.dim, fs - 1); },
    readout: (P) => roTex(P, T`v = \sqrt{2 g h} = \sqrt{2 \times ${fmt(P.g)} \times ${fmt(P.h)}}`, fmt(Math.sqrt(2 * P.g * P.h), 3), T`\mathrm{m/s}`) };

  V["f-hs-window"] = {
    params: [par("A", "Window area A", "m²", 1.5, 0.5, 4, 0.1), par("Ti", "Inside T_in", "°C", 20, 10, 25, 1), par("To", "Outside T_out", "°C", 0, -20, 15, 1), par("U", "U-value", "W/(m² K)", 2.8, 0.8, 6, 0.1)],
    ans: (P) => P.U * P.A * (P.Ti - P.To),
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), x = W * 0.45, y0 = H * 0.12, y1 = H * 0.86, gy0 = H * 0.3, gy1 = H * 0.68;
      hatchBox(g, x - 10, y0, x + 10, gy0); hatchBox(g, x - 10, gy1, x + 10, y1); poly(g, [[x - 5, gy0], [x + 5, gy0], [x + 5, gy1], [x - 5, gy1]], "rgba(127,231,255,.35)", "#7fe7ff", 1.5);
      label(g, `inside T_in = ${nf(P.Ti)} °C`, W * 0.2, H * 0.12, C.warm, fs); label(g, `outside T_out = ${nf(P.To)} °C`, W * 0.78, H * 0.12, C.cold, fs);
      force(g, x - W * 0.25, (gy0 + gy1) / 2, x + W * 0.25, (gy0 + gy1) / 2, null, ASK); label(g, ask("Q") + " (W)", x + W * 0.18, (gy0 + gy1) / 2 - 16, ASK, fs);
      dimV(g, x + 22, gy0, gy1, `A = ${nf(P.A)} m²`, GIV, fs); label(g, `glazing U = ${nf(P.U)} W/(m²·K)`, x, H * 0.94, GIV, fs); },
    draw(g, W, H, t, P) { bg(g, W, H); const fs = fsz(W), Q = P.U * P.A * (P.Ti - P.To), x = W * 0.5, y0 = H * 0.18, y1 = H * 0.82, dT = P.Ti - P.To;
      const gr = g.createLinearGradient(0, 0, W, 0); gr.addColorStop(0, heat(0.5 + P.Ti / 80)); gr.addColorStop(0.45, heat(0.5 + (P.Ti * 0.7 + P.To * 0.3) / 80)); gr.addColorStop(0.55, heat(0.5 + (P.Ti * 0.3 + P.To * 0.7) / 80)); gr.addColorStop(1, heat(0.5 + P.To / 80));
      g.globalAlpha = 0.25; g.fillStyle = gr; g.fillRect(0, y0, W, y1 - y0); g.globalAlpha = 1;
      g.fillStyle = "rgba(127,231,255,.4)"; g.fillRect(x - 6, y0, 12, y1 - y0); g.strokeStyle = C.ice; g.lineWidth = 1.5; g.strokeRect(x - 6, y0, 12, y1 - y0);
      const Y = (T) => y1 - (y1 - y0) * (T + 20) / 50; line(g, [[W * 0.05, Y(P.Ti)], [x - 30, Y(P.Ti)], [x - 6, Y(P.Ti - 0.45 * dT)], [x + 6, Y(P.To + 0.3 * dT)], [x + 30, Y(P.To)], [W * 0.95, Y(P.To)]], C.warm, 2.5);
      const rate = Math.max(0, Q) / 100; for (let i = 0; i < Math.round(10 + 30 * Math.min(1, rate)); i++) { const u = (rnd(i) + t * (0.12 + 0.25 * Math.min(2, rate))) % 1, y = y0 + 10 + rnd(i + 4) * (y1 - y0 - 20); circ(g, W * 0.08 + u * W * 0.84, y, 2.5, C.warm); }
      if (P.To < 0) for (let i = 0; i < 12; i++) circ(g, x + 7, y0 + (y1 - y0) * rnd(i + 70), 2, "#fff");
      label(g, `inside ${nf(P.Ti)} °C`, W * 0.16, H * 0.08, C.warm, fs); label(g, `outside ${nf(P.To)} °C`, W * 0.84, H * 0.08, C.cold, fs);
      label(g, shown(P, "Q", nf(Q), "W") + " through the glass", x, H * 0.93, "#fff", fs); label(g, `A = ${nf(P.A)} m², U = ${nf(P.U)}`, x, H * 0.08, C.dim, fs - 1); label(g, "temperature", W * 0.2, Y(P.Ti) - 12, C.warm, fs - 1); },
    readout: (P) => roTex(P, T`Q = U A (T_\mathrm{in} - T_\mathrm{out}) = ${fmt(P.U)} \times ${fmt(P.A)} \times ${fmt(P.Ti - P.To)}`, fmt(P.U * P.A * (P.Ti - P.To)), T`\mathrm{W}`) };

  const swimRe = (P) => 1000 * P.V * 1e-6 * P.L * 1e-6 / (P.mu / 1000);
  const bacterium = (g, x, y, L, t, col) => { g.fillStyle = col || "#7ddf9a"; g.beginPath(); g.ellipse(x, y, L / 2, L / 5, 0, 0, 2 * PI); g.fill(); g.strokeStyle = "rgba(255,255,255,.4)"; g.lineWidth = 1; g.stroke();
    g.strokeStyle = "#c9f2d6"; g.lineWidth = 1.6; g.beginPath(); for (let i = 0; i <= 40; i++) { const s = i / 40, px = x - L / 2 - s * L * 1.4, py = y + Math.sin(s * 14 - t * 18) * L * 0.12 * Math.min(1, s * 3); i ? g.lineTo(px, py) : g.moveTo(px, py); } g.stroke(); };
  V["f-uni-swimmers"] = {
    params: [par("L", "Body length L", "µm", 2, 0.5, 20, 0.5), par("V", "Swimming speed V", "µm/s", 30, 5, 200, 5), par("mu", "Viscosity μ", "mPa·s", 1, 0.5, 10, 0.1)],
    ans: swimRe,
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), x = W * 0.45, y = H * 0.45, Lp = W * 0.2; bacterium(g, x, y, Lp, 0, "rgba(125,223,154,.45)");
      dimH(g, x - Lp / 2, x + Lp / 2, y + Lp * 0.35, `L = ${nf(P.L)} µm`, GIV, fs, true); force(g, x + Lp / 2 + 10, y, x + Lp / 2 + 70, y, null, GIV); label(g, `V = ${nf(P.V)} µm/s`, x + Lp / 2 + 40, y - 18, GIV, fs);
      label(g, `water: ρ = 1000 kg/m³, μ = ${nf(P.mu)}×10⁻³ Pa·s`, W / 2, H * 0.12, GIV, fs - 1); label(g, "corkscrew tail (flagellum)", x - Lp * 1.1, y + Lp * 0.35, GIV, fs - 1); label(g, ask("Re"), W * 0.8, H * 0.82, ASK, fs); },
    draw(g, W, H, t, P) { bg(g, W, H); const fs = fsz(W), Re = swimRe(P), Lp = Math.min(W * 0.16, 40 + P.L * 5), y = H * 0.36, cyc = 4, ph = t % cyc, on = ph < 3;
      // swims for 3 s, stops for 1 s: the coast distance is V·τ with τ = ρL²/(18μ) (Stokes), far smaller than a body length
      const tau = 1000 * (P.L * 1e-6) ** 2 / (18 * P.mu / 1000), coast = P.V * 1e-6 * tau, sx = Lp / (P.L * 1e-6), x0 = W * 0.15, xs = x0 + (W * 0.55) * (Math.min(ph, 3) / 3) + (on ? 0 : coast * sx);
      for (let i = 0; i < 30; i++) circ(g, W * rnd(i), H * 0.12 + H * 0.5 * rnd(i + 7), 1.3, "rgba(180,210,255,.35)");
      bacterium(g, xs, y, Lp, on ? t : 0); label(g, on ? "swimming" : "tail stopped: it halts at once", xs, y + Lp * 0.5, on ? C.good : C.hot, fs - 1);
      label(g, `coasts only ${qz(P, nf(coast * 1e9, 2))} nm after stopping`, W * 0.5, H * 0.62, C.dim, fs - 1);
      // a log scale of Reynolds numbers with the swimmer marked
      const sx0 = W * 0.08, sx1 = W * 0.92, sy = H * 0.82, lo = -6, hi = 9, X = (re) => sx0 + (sx1 - sx0) * (Math.log10(re) - lo) / (hi - lo); line(g, [[sx0, sy], [sx1, sy]], "rgba(255,255,255,.4)", 2);
      [[1e-4, "bacterium"], [1e-2, "sperm"], [1e2, "tadpole"], [1e5, "fish"], [1e6, "swimmer"], [2e8, "whale"]].forEach(([re, n], i) => { line(g, [[X(re), sy - 5], [X(re), sy + 5]], "rgba(255,255,255,.5)", 1); txt(g, n, X(re), sy + (i % 2 ? -14 : 16), C.dim, fs - 2); });
      circ(g, X(Math.max(1.1e-6, Math.min(Re, 9e8))), sy, 6, C.warm); label(g, shown(P, "Re", Re < 1e-2 ? Re.toExponential(2) : nf(Re, 3), ""), X(Math.max(1.1e-6, Math.min(Re, 9e8))), sy - 18, C.warm, fs);
      label(g, `L = ${nf(P.L)} µm, V = ${nf(P.V)} µm/s, μ = ${nf(P.mu)} mPa·s`, 10, H * 0.05, C.ice, fs - 1, "left"); },
    readout: (P) => roTex(P, T`\mathrm{Re} = \frac{\rho V L}{\mu} = \frac{1000 \times ${fmt(P.V * 1e-6)} \times ${fmt(P.L * 1e-6)}}{${fmt(P.mu / 1000)}}`, fmt(swimRe(P), 3), "") };

  V["f-uni-bernoulli"] = {
    params: [par("vt", "Speed over the top v_t", "m/s", 48, 10, 90, 1), par("vb", "Speed underneath v_b", "m/s", 40, 10, 90, 1), par("rho", "Air density ρ", "kg/m³", 1.2, 0.4, 1.3, 0.01)],
    ans: (P) => 0.5 * P.rho * (P.vt ** 2 - P.vb ** 2),
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), cx = W * 0.45, cy = H * 0.52, c = W * 0.4, y = (x, s) => cy - s * c * 0.12 * Math.sqrt(Math.max(0, x)) * (1 - x) * (s > 0 ? 1.6 : 0.5) - c * 0.04 * Math.sin(PI * x);
      g.beginPath(); for (let i = 0; i <= 40; i++) { const x = i / 40; g.lineTo(cx - c / 2 + x * c, y(x, 1)); } for (let i = 40; i >= 0; i--) { const x = i / 40; g.lineTo(cx - c / 2 + x * c, y(x, -1)); } g.fillStyle = "rgba(214,230,255,.2)"; g.fill(); g.strokeStyle = LINE; g.lineWidth = 2; g.stroke();
      force(g, cx - c * 0.4, cy - H * 0.26, cx + c * 0.4, cy - H * 0.26, null, GIV); label(g, `v_t = ${nf(P.vt)} m/s`, cx, cy - H * 0.26 - 14, GIV, fs);
      force(g, cx - c * 0.4, cy + H * 0.2, cx + c * 0.4, cy + H * 0.2, null, GIV); label(g, `v_b = ${nf(P.vb)} m/s`, cx, cy + H * 0.2 + 16, GIV, fs);
      force(g, cx + c * 0.62, cy + H * 0.16, cx + c * 0.62, cy - H * 0.16, null, ASK); label(g, ask("Δp = p_b − p_t"), cx + c * 0.62, cy - H * 0.22, ASK, fs); label(g, `ρ = ${nf(P.rho)} kg/m³`, W * 0.14, H * 0.1, GIV, fs); },
    draw(g, W, H, t, P) { bg(g, W, H); const fs = fsz(W), dp = 0.5 * P.rho * (P.vt ** 2 - P.vb ** 2), cx = W * 0.42, cy = H * 0.55, c = W * 0.5, yS = (x, s) => cy - s * c * 0.1 * Math.sqrt(Math.max(0, x)) * (1 - x) * (s > 0 ? 1.6 : 0.5) - c * 0.035 * Math.sin(PI * x);
      for (const [s, v, n] of [[1, P.vt, 30], [-1, P.vb, 24]]) for (let i = 0; i < n; i++) { const u = (rnd(i + (s > 0 ? 0 : 99)) + t * v / 120) % 1, x = u * W, xr = (x - (cx - c / 2)) / c, off = (6 + rnd(i + 3) * H * 0.18) * s; const y = (xr > 0 && xr < 1 ? yS(xr, s) : cy - c * 0.0) - off; circ(g, x, y, 1.8, s > 0 ? C.ice : C.cold); }
      g.beginPath(); for (let i = 0; i <= 40; i++) { const x = i / 40; g.lineTo(cx - c / 2 + x * c, yS(x, 1)); } for (let i = 40; i >= 0; i--) { const x = i / 40; g.lineTo(cx - c / 2 + x * c, yS(x, -1)); } g.fillStyle = "#cfd8e3"; g.fill();
      const Lf = Math.max(-H * 0.3, Math.min(H * 0.3, dp / 1500 * H * 0.3)); if (Math.abs(Lf) > 3) arrow(g, cx, cy - 6, cx, cy - 6 - Lf, C.good, 4, 12);
      for (let k = 1; k < 8; k++) { const x = k / 8, X = cx - c / 2 + x * c, a = 0.5 * P.rho * P.vt ** 2 / 2500 * 14 * Math.sin(PI * x); arrow(g, X, yS(x, 1) - 2, X, yS(x, 1) - 2 - a, "rgba(255,90,54,.8)", 1.5, 5); }
      label(g, `over the top ${nf(P.vt)} m/s, underneath ${nf(P.vb)} m/s`, 10, H * 0.07, C.ice, fs, "left"); label(g, shown(P, "Δp", nf(dp), "Pa") + ` (lift ${qz(P, nf(dp / 9.81))} kg per m² of wing)`, W - 10, H * 0.93, C.good, fs, "right");
      label(g, "low pressure on top", cx + c * 0.2, cy - c * 0.18, C.hot, fs - 1); },
    readout: (P) => roTex(P, T`\Delta p = \tfrac12 \rho (v_t^2 - v_b^2) = \tfrac12 \times ${fmt(P.rho)} \times (${fmt(P.vt)}^2 - ${fmt(P.vb)}^2)`, fmt(0.5 * P.rho * (P.vt ** 2 - P.vb ** 2)), T`\mathrm{Pa}`) };

  const brgTau = (P) => 7800 * 470 * (P.d / 1000 / 6) / P.h, brgT = (P, t) => 50 + (P.T0 - 50) * Math.exp(-t / brgTau(P)), brgAns = (P) => brgTau(P) * Math.log((P.T0 - 50) / 50);
  const glow = (T) => T > 500 ? `rgb(255,${Math.round(60 + 140 * Math.min(1, (T - 500) / 500))},${Math.round(30 + 60 * Math.min(1, (T - 700) / 300))})` : `rgb(${Math.round(110 + 0.2 * T)},${Math.round(115 + 0.1 * T)},${Math.round(125)})`;
  V["f-uni-bearing"] = {
    params: [par("d", "Ball diameter d", "mm", 10, 2, 40, 1), par("h", "Convection coefficient h", "W/(m²·K)", 500, 100, 5000, 50), par("T0", "Start temperature T₀", "°C", 800, 600, 1000, 10)],
    ans: brgAns,
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), x0 = W * 0.3, x1 = W * 0.7, y0 = H * 0.35, y1 = H * 0.88; poly(g, [[x0, y0 - 20], [x0, y1], [x1, y1], [x1, y0 - 20]], null, LINE, 2.5);
      g.fillStyle = "rgba(255,190,80,.15)"; g.fillRect(x0 + 2, y0, x1 - x0 - 4, y1 - y0 - 2); label(g, "oil at T∞ = 50 °C", (x0 + x1) / 2, y1 - 16, GIV, fs - 1);
      const r = Math.max(8, Math.min(28, P.d * 0.9)); circ(g, (x0 + x1) / 2, H * 0.17, r, "rgba(255,120,60,.6)", LINE, 1.5); dimH(g, (x0 + x1) / 2 - r, (x0 + x1) / 2 + r, H * 0.17 + r + 10, `d = ${nf(P.d)} mm`, GIV, fs, true);
      arrow(g, (x0 + x1) / 2, H * 0.17 + r + 26, (x0 + x1) / 2, y0 + 20, GIV, 1.5, 8); label(g, `T₀ = ${nf(P.T0)} °C`, (x0 + x1) / 2 + r + 14, H * 0.17, GIV, fs, "left");
      label(g, `h = ${nf(P.h)} W/(m²·K)`, x1 + 12, H * 0.5, GIV, fs, "left"); label(g, "steel: ρ = 7800, c = 470, k = 45", x1 + 12, H * 0.6, GIV, fs - 1, "left"); label(g, ask("t") + " to reach 100 °C", W * 0.14, H * 0.6, ASK, fs); },
    draw(g, W, H, t, P) { bg(g, W, H); const fs = fsz(W), ta = brgAns(P), sp = Math.max(1, ta / 5), cyc = ta * 1.3 / sp + 1, ph = t % cyc, ts = Math.max(0, (ph - 0.6) * sp), T = ph < 0.6 ? P.T0 : brgT(P, ts);
      const x0 = W * 0.08, x1 = W * 0.42, y0 = H * 0.3, y1 = H * 0.9, cx = (x0 + x1) / 2, r = Math.max(6, Math.min(26, P.d * 0.8)), yb = ph < 0.6 ? H * 0.12 + (y0 - H * 0.12) * ph / 0.6 : Math.min(y1 - r - 4, y0 + (ph - 0.6) * 120);
      g.fillStyle = "rgba(255,190,80,.18)"; g.fillRect(x0, y0, x1 - x0, y1 - y0); g.strokeStyle = "#9aa6b3"; g.lineWidth = 3; g.strokeRect(x0, y0 - 14, x1 - x0, y1 - y0 + 14);
      if (yb > y0 && T > 150) for (let i = 0; i < Math.round(4 + (T - 150) / 40); i++) { const u = (rnd(i) + t * 1.5) % 1; circ(g, cx + (rnd(i + 3) - 0.5) * r * 2.4, yb - u * (yb - y0), 1.5 + 2 * u, null, "rgba(255,255,255,.6)", 1); }
      circ(g, cx, yb, r, glow(T)); if (T > 550) circ(g, cx, yb, r * 1.6, `rgba(255,120,40,${0.25 * (T - 550) / 450})`);
      const gx = W * 0.52, gy = H * 0.18, gw = W * 0.42, gh = H * 0.55, tm = ta * 1.3, Tg = (s) => gy + gh * (1 - (brgT(P, s) - 0) / P.T0); g.strokeStyle = "rgba(255,255,255,.3)"; g.lineWidth = 1; g.strokeRect(gx, gy, gw, gh);
      line(g, Array.from({ length: 61 }, (_, i) => [gx + gw * i / 60, Tg(tm * i / 60)]), C.warm, 2); line(g, [[gx, gy + gh * (1 - 100 / P.T0)], [gx + gw, gy + gh * (1 - 100 / P.T0)]], C.good, 1, [5, 4]); label(g, "100 °C", gx + 4, gy + gh * (1 - 100 / P.T0) - 10, C.good, fs - 2, "left");
      line(g, [[gx + gw * ta / tm, gy], [gx + gw * ta / tm, gy + gh]], "rgba(255,90,54,.6)", 1, [4, 4]); if (ph >= 0.6) circ(g, gx + gw * Math.min(1, ts / tm), Tg(Math.min(ts, tm)), 4, "#fff");
      label(g, "ball temperature T(t)", gx, gy - 10, C.dim, fs - 1, "left"); label(g, `t = ${nf(ts, 3)} s, T = ${nf(T, 3)} °C`, gx + gw / 2, gy + gh + 18, C.ice, fs - 1);
      label(g, shown(P, "t", nf(ta, 3), "s") + " to 100 °C", gx + gw / 2, H * 0.94, C.hot, fs); label(g, `d = ${nf(P.d)} mm, h = ${nf(P.h)}, T₀ = ${nf(P.T0)} °C`, 10, H * 0.05, C.ice, fs - 1, "left"); },
    readout: (P) => roTex(P, T`\tau = \frac{\rho c\,(d/6)}{h} = ${fmt(brgTau(P), 3)}\ \mathrm{s},\quad t = \tau \ln\frac{T_0 - T_\infty}{T - T_\infty} = ${fmt(brgTau(P), 3)} \ln\frac{${fmt(P.T0 - 50)}}{50}`, fmt(brgAns(P), 3), T`\mathrm{s}`) };

  const coffeeRa = (P) => 9.81 * 5.2e-4 * P.dT * (P.H / 100) ** 3 / (4.7e-7 * 1.6e-7);
  const cupPts = (cx, yt, yb, wt, wb) => [[cx - wt / 2, yt], [cx - wb / 2, yb], [cx + wb / 2, yb], [cx + wt / 2, yt]];
  V["f-uni-coffee"] = {
    params: [par("H", "Coffee depth H", "cm", 8, 0.5, 12, 0.1), par("dT", "Bottom minus top ΔT", "K", 2, 0.01, 5, 0.01)],
    ans: coffeeRa,
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), cx = W * 0.42, yt = H * 0.22, yb = H * 0.84, wt = W * 0.3, wb = W * 0.23, yl = yb - (yb - yt) * Math.min(1, P.H / 12) * 0.9;
      poly(g, cupPts(cx, yl, yb, wb + (wt - wb) * (yb - yl) / (yb - yt), wb), "rgba(120,70,40,.5)", null); line(g, cupPts(cx, yt, yb, wt, wb), LINE, 3);
      g.strokeStyle = LINE; g.lineWidth = 3; g.beginPath(); g.arc(cx + wt / 2 + 14, (yt + yb) / 2 - 10, 26, -1.3, 1.3); g.stroke();
      dimV(g, cx - wt / 2 - 22, yl, yb, `H = ${nf(P.H)} cm`, GIV, fs, true); for (let k = 0; k < 3; k++) wavy(g, cx - 40 + k * 40, yl - 4, cx - 40 + k * 40, yl - 50, "rgba(51,181,255,.7)", 3, 3);
      label(g, "cooler top", cx + 70, yl - 30, C.cold, fs - 1, "left"); label(g, `warmer bottom: ΔT = ${nf(P.dT)} K`, cx, yb + 18, GIV, fs - 1);
      label(g, "water at 60 °C: β = 5.2×10⁻⁴ /K, ν = 4.7×10⁻⁷, α = 1.6×10⁻⁷ m²/s", W / 2, H * 0.07, GIV, fs - 2); label(g, ask("Ra"), W * 0.82, H * 0.55, ASK, fs); },
    draw(g, W, H, t, P) { bg(g, W, H); const fs = fsz(W), Ra = coffeeRa(P), cx = W * 0.32, yt = H * 0.16, yb = H * 0.8, wt = W * 0.3, wb = W * 0.22, yl = yb - (yb - yt) * Math.min(1, P.H / 12) * 0.92, act = Ra > 1708, st = act ? vis(Ra / 1708, 1, 1e5) : 0;
      const wAt = (y) => wb + (wt - wb) * (yb - y) / (yb - yt); poly(g, cupPts(cx, yl, yb, wAt(yl), wb), "#5a3420", null);
      if (act) { const n = Math.round(3 + 9 * st); for (let i = 0; i < n * 3; i++) { const u = (rnd(i) + t * (0.15 + 0.5 * st)) % 1, down = i % 2 === 0, x = cx + (rnd(i + 3) - 0.5) * wAt(yb) * 0.85 + Math.sin(u * 6 + i) * 6 * st, y = down ? yl + (yb - yl) * u : yb - (yb - yl) * u;
          circ(g, x, y, 2.2, down ? "rgba(127,200,255,.8)" : "rgba(255,170,90,.85)"); } }
      else for (let i = 0; i < 12; i++) circ(g, cx + (rnd(i) - 0.5) * wb * 0.8, yl + (yb - yl) * rnd(i + 4), 2, "rgba(220,190,150,.5)");
      line(g, cupPts(cx, yt, yb, wt, wb), "#e8edf2", 4); g.strokeStyle = "#e8edf2"; g.lineWidth = 4; g.beginPath(); g.arc(cx + wt / 2 + Math.min(16, W * 0.03), (yt + yb) / 2 - 10, Math.min(28, W * 0.055), -1.3, 1.3); g.stroke();
      for (let k = 0; k < 3; k++) { const u = (t * 0.25 + k / 3) % 1; g.strokeStyle = `rgba(255,255,255,${0.3 * (1 - u)})`; g.lineWidth = 3; g.beginPath(); g.moveTo(cx - 30 + k * 30, yl - 6 - u * 50); g.quadraticCurveTo(cx - 20 + k * 30 + 10 * Math.sin(t + k), yl - 30 - u * 50, cx - 30 + k * 30, yl - 56 - u * 50); g.stroke(); }
      label(g, act ? "churning: cool plumes sink, warm coffee rises" : "still: too shallow or too even to churn", cx, H * 0.92, act ? C.warm : C.dim, fs - 1);
      const sx0 = W * 0.72, sy0 = H * 0.15, sy1 = H * 0.8, lo = 0, hi = 9, Y = (r) => sy1 - (sy1 - sy0) * (Math.log10(Math.max(r, 1)) - lo) / (hi - lo); line(g, [[sx0, sy0], [sx0, sy1]], "rgba(255,255,255,.4)", 2);
      for (const e of [0, 3, 6, 9]) txt(g, `10${["⁰", "", "", "³", "", "", "⁶", "", "", "⁹"][e]}`, sx0 - 8, Y(10 ** e), C.dim, fs - 2, "right"); line(g, [[sx0 - 6, Y(1708)], [sx0 + 60, Y(1708)]], C.good, 1.5, [4, 3]); label(g, "1708: onset", sx0 + 64, Y(1708), C.good, fs - 2, "left");
      circ(g, sx0, Y(Ra), 6, C.warm); label(g, shown(P, "Ra", Ra.toExponential(2), ""), sx0 + 14, Y(Ra), C.warm, fs, "left"); label(g, `H = ${nf(P.H)} cm, ΔT = ${nf(P.dT)} K`, 10, H * 0.05, C.ice, fs - 1, "left"); },
    readout: (P) => roTex(P, T`\mathrm{Ra} = \frac{g\beta\Delta T H^3}{\nu\alpha} = \frac{9.81 \times 5.2\times10^{-4} \times ${fmt(P.dT)} \times ${fmt(P.H / 100)}^3}{4.7\times10^{-7} \times 1.6\times10^{-7}}`, fmt(coffeeRa(P), 3), "") };

  const signF = (P) => 0.5 * 1.2 * P.U * P.U * 1.2 * P.b * P.h;
  V["f-uni-sign"] = {
    params: [par("b", "Sign width b", "m", 2, 0.5, 4, 0.1), par("h", "Sign height h", "m", 1.5, 0.5, 3, 0.1), par("U", "Gust speed U", "m/s", 25, 5, 50, 1)],
    ans: signF,
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), s = Math.min(W * 0.11, H * 0.16), cx = W * 0.34, sw = P.b * s, sh = P.h * s, yb = H * 0.86, ytop = yb - H * 0.25 - sh;
      for (const x of [cx - sw * 0.35, cx + sw * 0.35]) line(g, [[x, ytop + sh], [x, yb]], LINE, 4); ground(g, cx - sw, cx + sw, yb);
      poly(g, [[cx - sw / 2, ytop], [cx + sw / 2, ytop], [cx + sw / 2, ytop + sh], [cx - sw / 2, ytop + sh]], "rgba(61,220,132,.35)", LINE, 2); label(g, "EXIT 12", cx, ytop + sh / 2, "#fff", fs + 2);
      dimH(g, cx - sw / 2, cx + sw / 2, ytop - 14, `b = ${nf(P.b)} m`, GIV, fs); dimV(g, cx + sw / 2 + 16, ytop, ytop + sh, null, GIV); label(g, `h = ${nf(P.h)} m`, cx + sw / 2 + 26, ytop + sh / 2, GIV, fs, "left");
      // inset: seen from above
      const ix = W * 0.78, iy = H * 0.42; label(g, "from above", ix, iy - H * 0.26, GIV, fs - 1); line(g, [[ix - 4, iy - sw * 0.4], [ix - 4, iy + sw * 0.4]], LINE, 5);
      for (const dy of [-0.3, 0, 0.3]) arrow(g, ix - W * 0.16, iy + dy * sw, ix - 14, iy + dy * sw, GIV, 1.6, 7); label(g, `U = ${nf(P.U)} m/s`, ix - W * 0.1, iy - sw * 0.5, GIV, fs - 1);
      for (const sg of [-1, 1]) curlArrow(g, ix + 22, iy + sg * sw * 0.2, 10, 0, sg * 4.5, "rgba(214,230,255,.6)"); label(g, "ρ = 1.2 kg/m³, C_D = 1.2", ix, iy + sw * 0.6 + 12, GIV, fs - 1);
      label(g, ask("F"), ix + 40, iy, ASK, fs, "left"); },
    draw(g, W, H, t, P) { bg(g, W, H); const fs = fsz(W), F = signF(P), ix = W * 0.36, iy = H * 0.48, half = Math.min(H * 0.3, 18 * P.b + 20), sp = 40 + P.U * 6;
      g.fillStyle = "rgba(255,90,54,.12)"; g.beginPath(); g.moveTo(ix, iy - half); g.quadraticCurveTo(ix + W * 0.35, iy - half * 1.2, ix + W * 0.6, iy - half * 0.7); g.lineTo(ix + W * 0.6, iy + half * 0.7); g.quadraticCurveTo(ix + W * 0.35, iy + half * 1.2, ix, iy + half); g.fill();
      for (let i = 0; i < 46; i++) { const y = iy + (rnd(i) - 0.5) * H * 0.85, u = (rnd(i + 9) + t * sp / W) % 1, x = u * W; const inWake = x > ix && Math.abs(y - iy) < half * (1 + (x - ix) / W * 0.4);
        if (x < ix && Math.abs(y - iy) < half && x > ix - 30) continue; const yy = x < ix ? y + (Math.abs(y - iy) < half * 1.5 ? Math.sign(y - iy || 1) * Math.max(0, 30 - (ix - x)) * 0.8 : 0) : y;
        g.strokeStyle = inWake ? "rgba(255,170,120,.5)" : "rgba(127,231,255,.55)"; g.lineWidth = 1.4; g.beginPath(); g.moveTo(x, yy); g.lineTo(x + (inWake ? 6 : 14), yy + (inWake ? Math.sin(t * 9 + i) * 5 : 0)); g.stroke(); }
      for (let k = 0; k < 6; k++) { const a = ((t * 0.7 + k / 6) % 1), x = ix + 20 + a * W * 0.5, sg = k % 2 ? 1 : -1; curlArrow(g, x, iy + sg * half * (0.5 + 0.3 * a), 8 + 14 * a, t * 4 * sg, t * 4 * sg + 4.3 * sg, `rgba(255,170,120,${0.8 - 0.6 * a})`); }
      g.fillStyle = "#2f8f5b"; g.fillRect(ix - 5, iy - half, 7, 2 * half); label(g, "sign seen from above", ix, iy + half + 16, C.dim, fs - 1);
      arrow(g, ix + 4, iy, ix + 30 + 60 * Math.min(1, F / 5000), iy, C.hot, 3.5, 11); label(g, shown(P, "F", nf(F, 4), "N"), W * 0.82, H * 0.07, C.hot, fs); label(g, `≈ weight of ${qz(P, nf(F / 9.81, 3))} kg`, W * 0.82, H * 0.07 + fs + 10, C.dim, fs - 1);
      label(g, `b × h = ${nf(P.b)} × ${nf(P.h)} m, U = ${nf(P.U)} m/s`, 10, H * 0.05, C.ice, fs - 1, "left"); },
    readout: (P) => roTex(P, T`F = \tfrac12 \rho U^2 C_D\, b h = 0.5 \times 1.2 \times ${fmt(P.U)}^2 \times 1.2 \times ${fmt(P.b)} \times ${fmt(P.h)}`, fmt(signF(P), 4), T`\mathrm{N}`) };

  const ndlDp = (P) => 32e-3 * (P.L / 1000) * P.V / (P.D / 1000) ** 2, ndlF = (P) => ndlDp(P) * PI * (P.Dp / 1000) ** 2 / 4;
  V["f-uni-needle"] = {
    params: [par("D", "Needle bore D", "mm", 0.5, 0.2, 1.5, 0.05), par("L", "Needle length L", "mm", 30, 10, 50, 1), par("V", "Speed in the needle V", "m/s", 1, 0.2, 3, 0.1), par("Dp", "Plunger diameter D_p", "mm", 10, 5, 20, 0.5)],
    ans: ndlF,
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), cy = H * 0.45, bx0 = W * 0.16, bx1 = W * 0.56, bh = Math.max(20, P.Dp * 3.2), nx1 = W * 0.9, nh = Math.max(3, P.D * 6);
      poly(g, [[bx0, cy - bh / 2], [bx1, cy - bh / 2], [bx1 + 20, cy - 6], [bx1 + 20, cy + 6], [bx1, cy + bh / 2], [bx0, cy + bh / 2]], "rgba(51,181,255,.15)", LINE, 2);
      poly(g, [[bx1 + 20, cy - nh / 2], [nx1, cy - nh / 2], [nx1 + 10, cy], [nx1, cy + nh / 2], [bx1 + 20, cy + nh / 2]], "rgba(214,230,255,.25)", LINE, 1.5);
      g.fillStyle = "rgba(214,230,255,.35)"; g.fillRect(bx0 + 30, cy - bh / 2 + 3, 10, bh - 6); line(g, [[bx0 + 30, cy], [bx0 - 30, cy]], LINE, 4); line(g, [[bx0 - 30, cy - bh / 2], [bx0 - 30, cy + bh / 2]], LINE, 4);
      force(g, bx0 - 90, cy, bx0 - 36, cy, null, ASK); label(g, ask("F"), bx0 - 70, cy - 20, ASK, fs); dimV(g, bx0 + 60, cy - bh / 2, cy + bh / 2, `D_p = ${nf(P.Dp)} mm`, GIV, fs);
      dimH(g, bx1 + 20, nx1, cy + 30, `L = ${nf(P.L)} mm`, GIV, fs, true); label(g, `bore D = ${nf(P.D)} mm`, (bx1 + nx1) / 2, cy - 26, GIV, fs); label(g, `V = ${nf(P.V)} m/s, μ = 10⁻³ Pa·s`, (bx1 + nx1) / 2, cy - 48, GIV, fs - 1); },
    draw(g, W, H, t, P) { bg(g, W, H); const fs = fsz(W), F = ndlF(P), dp = ndlDp(P), cy = H * 0.3, bx0 = W * 0.12, bx1 = W * 0.5, bh = Math.max(20, P.Dp * 2.8), nx1 = W * 0.88, nh = Math.max(3, P.D * 5);
      g.fillStyle = "rgba(90,160,255,.25)"; g.fillRect(bx0, cy - bh / 2, bx1 - bx0, bh); g.strokeStyle = "#d6e6ff"; g.lineWidth = 2; g.strokeRect(bx0, cy - bh / 2, bx1 - bx0, bh);
      const pp = bx0 + 20 + ((t * 0.08 * P.V) % 1) * (bx1 - bx0) * 0.3; g.fillStyle = "#c9d3de"; g.fillRect(pp, cy - bh / 2 + 2, 8, bh - 4); g.fillRect(pp - 60, cy - 3, 60, 6);
      g.fillStyle = "#b8c4d0"; g.fillRect(bx1, cy - nh / 2, nx1 - bx1, nh); parts(g, 10, t, 0.4 + P.V * 0.3, (u) => [bx1 + (nx1 - bx1) * u, cy], "rgba(90,160,255,.9)", 1.6);
      arrow(g, pp - 120, cy, pp - 64, cy, C.hot, 3, 10); label(g, shown(P, "F", nf(F, 3), "N"), pp - 92, cy - 22, C.hot, fs);
      // zoom on the needle bore: the parabolic speed profile
      const zx = W * 0.2, zy = H * 0.72, zw = W * 0.5, zh = H * 0.22; g.fillStyle = "rgba(90,160,255,.12)"; g.fillRect(zx, zy - zh / 2, zw, zh); line(g, [[zx, zy - zh / 2], [zx + zw, zy - zh / 2]], "#b8c4d0", 3); line(g, [[zx, zy + zh / 2], [zx + zw, zy + zh / 2]], "#b8c4d0", 3);
      label(g, "inside the needle (zoomed)", zx, zy - zh / 2 - 12, C.dim, fs - 1, "left"); const prof = (s) => 1 - s * s, x0 = zx + zw * 0.15;
      line(g, Array.from({ length: 21 }, (_, i) => { const s = -1 + 2 * i / 20; return [x0 + zw * 0.35 * prof(s), zy + s * zh / 2 * 0.95]; }), C.warm, 2); line(g, [[x0, zy - zh / 2], [x0, zy + zh / 2]], C.warm, 1);
      for (let i = 0; i < 24; i++) { const s = (rnd(i) * 2 - 1) * 0.95, u = (rnd(i + 5) + t * 0.5 * prof(s)) % 1; circ(g, zx + zw * u, zy + s * zh / 2, 1.8, "#fff"); }
      label(g, `Δp = ${qz(P, nf(dp, 4))} Pa`, W * 0.84, H * 0.6, C.ice, fs); label(g, `Re = ${nf(1000 * P.V * P.D / 1000 / 1e-3, 3)} (laminar if < 2300)`, W * 0.84, H * 0.7, C.dim, fs - 1);
      label(g, `D = ${nf(P.D)} mm, L = ${nf(P.L)} mm, V = ${nf(P.V)} m/s, D_p = ${nf(P.Dp)} mm`, 10, H * 0.05, C.ice, fs - 1, "left"); },
    readout: (P) => roTex(P, T`\Delta p = \frac{32\mu L V}{D^2} = ${fmt(ndlDp(P), 4)}\ \mathrm{Pa},\quad F = \Delta p\,\frac{\pi D_p^2}{4}`, fmt(ndlF(P), 3), T`\mathrm{N}`) };

  V["f-uni-radiation"] = {
    params: [par("A", "Area A", "m²", 0.5, 0.1, 2, 0.05), par("Ts", "Surface T_s", "K", 373, 300, 900, 1), par("Ti", "Surroundings T∞", "K", 293, 250, 350, 1), par("eps", "Emissivity ε", "", 0.9, 0.05, 1, 0.01)],
    ans: (P) => P.eps * 5.67e-8 * P.A * (P.Ts ** 4 - P.Ti ** 4),
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), x0 = W * 0.3, x1 = W * 0.7, y = H * 0.62;
      line(g, [[W * 0.06, H * 0.1], [W * 0.94, H * 0.1], [W * 0.94, H * 0.88], [W * 0.06, H * 0.88], [W * 0.06, H * 0.1]], "rgba(214,230,255,.35)", 1.5, [6, 5]);
      poly(g, [[x0, y], [x1, y], [x1, y + 14], [x0, y + 14]], "rgba(255,90,54,.5)", LINE, 2); for (let k = 0; k < 5; k++) { const x = x0 + (x1 - x0) * (k + 0.5) / 5; wavy(g, x, y - 6, x + (k - 2) * 12, y - H * 0.3, C.hot, 4, 3); }
      for (const x of [W * 0.15, W * 0.85]) wavy(g, x, H * 0.2, x + (x < W / 2 ? 30 : -30), y - 6, "rgba(51,181,255,.7)", 3, 3);
      label(g, `T_s = ${nf(P.Ts)} K, A = ${nf(P.A)} m², ε = ${nf(P.eps)}`, W / 2, y + 30, GIV, fs); label(g, `surroundings T∞ = ${nf(P.Ti)} K`, W / 2, H * 0.16, GIV, fs);
      label(g, ask("Q") + " (net)", W * 0.78, H * 0.45, ASK, fs); label(g, "σ = 5.67×10⁻⁸ W/(m²·K⁴)", W / 2, H * 0.94, GIV, fs - 1); },
    draw(g, W, H, t, P) { bg(g, W, H); const fs = fsz(W), sg = 5.67e-8, out = P.eps * sg * P.A * P.Ts ** 4, inn = P.eps * sg * P.A * P.Ti ** 4, Q = out - inn, x0 = W * 0.25, x1 = W * 0.6, y = H * 0.66;
      const glow = Math.max(0, Math.min(1, (P.Ts - 300) / 600)); g.fillStyle = heat(0.35 + 0.65 * glow); g.fillRect(x0, y, x1 - x0, 14); if (P.Ts > 700) { g.fillStyle = `rgba(255,120,40,${(P.Ts - 700) / 400})`; g.fillRect(x0 - 4, y - 4, x1 - x0 + 8, 22); }
      const ph = (n, k0, rate, up, col) => { for (let i = 0; i < n; i++) { const u = (rnd(i + k0) + t * rate) % 1, x = x0 + (x1 - x0) * rnd(i + k0 + 5), a = (rnd(i + k0 + 9) - 0.5) * 1.2, L = Math.min(H * 0.5, y - H * 0.2 - 18);
        const d = up ? u : 1 - u, px = x + Math.sin(a) * L * d, py = y - 4 - Math.cos(a) * L * d; g.strokeStyle = col; g.lineWidth = 1.6; g.beginPath(); for (let s = 0; s < 12; s++) { const q = s / 11 * 14; g[s ? "lineTo" : "moveTo"](px + Math.sin(a) * q + Math.cos(a) * 3 * Math.sin(s * 1.6), py - Math.cos(a) * q + Math.sin(a) * 3 * Math.sin(s * 1.6)); } g.stroke(); } };
      ph(Math.round(6 + 30 * vis(out, 50, 30000)), 0, 0.35, true, C.hot); ph(Math.round(4 + 30 * vis(inn, 50, 30000)), 200, 0.35, false, C.cold);
      const gx = W * 0.7, gy = H * 0.15, gw = W * 0.26, gh = H * 0.36; if (W >= 340) { g.strokeStyle = "rgba(255,255,255,.3)"; g.lineWidth = 1; g.strokeRect(gx, gy, gw, gh); const Qm = (T) => P.eps * sg * P.A * (T ** 4 - P.Ti ** 4), qmax = Qm(900);
        line(g, Array.from({ length: 41 }, (_, i) => { const T = 300 + 600 * i / 40; return [gx + gw * i / 40, gy + gh * (1 - Math.max(0, Qm(T)) / qmax)]; }), C.warm, 2); circ(g, gx + gw * (P.Ts - 300) / 600, gy + gh * (1 - Math.max(0, Q) / qmax), 4, "#fff"); label(g, "Q grows as T⁴", gx, gy - 9, C.dim, fs - 1, "left"); }
      label(g, `out ${qz(P, nf(out))} W, back in ${qz(P, nf(inn))} W`, W * 0.42, y + 34, C.dim, fs - 1); label(g, shown(P, "Q", nf(Q), "W") + " net", W * 0.42, H * 0.93, C.warm, fs);
      label(g, `T_s = ${nf(P.Ts)} K, T∞ = ${nf(P.Ti)} K, ε = ${nf(P.eps)}, A = ${nf(P.A)} m²`, 10, H * 0.07, C.ice, fs - 1, "left"); },
    readout: (P) => roTex(P, T`Q = \varepsilon \sigma A (T_s^4 - T_\infty^4) = ${fmt(P.eps)} \times 5.67\times10^{-8} \times ${fmt(P.A)} \times (${fmt(P.Ts)}^4 - ${fmt(P.Ti)}^4)`, fmt(P.eps * 5.67e-8 * P.A * (P.Ts ** 4 - P.Ti ** 4)), T`\mathrm{W}`) };

  /* ---------------------------------------------------------------- registration */
  FS.PROB_VIZ = V;
  FS.probVizKit = { V, par, fsz, bp, line, poly, circ, dimH, dimV, hatchBox, ground, wallV, pin, roller, force, udl, wavy, curlArrow, ask, shown, roTex, parts, vis, gauge, txt, INK, GIV, ASK, LINE };
  FS.probVizRegister = function () {
    const probs = FS.FUN_PROBLEMS || [];
    for (const [id, v] of Object.entries(V)) {
      if (FS.LESSON_ANIMS["pv-" + id]) continue;
      const p = probs.find((q) => q.id === id), A = { name: p ? p.title : id, cat: p ? p.cat : "flow", prob: id, params: v.params, readout: v.readout, ans: v.ans };
      if (v.fem) { A.fem = v.fem; A.draw = (g, W, H, t, P) => FS.femAnimDraw(A, g, W, H, t, P); }
      else if (v.raw) A.draw = v.draw;   // (draws through another animation that frames its own labels)
      else A.draw = (g, W, H, t, P) => frame(v.draw, g, W, H, t, P);
      A.fig = (g, W, H, P) => frame((g2, W2, H2, t2, P2) => v.fig(g2, W2, H2, P2), g, W, H, 0, Object.assign(FS.animDefaults("pv-" + id), P || {}));
      FS.LESSON_ANIMS["pv-" + id] = A;
    }
  };
  FS.probVizRegister();
})(FS);
