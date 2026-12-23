/* Copyright (c) 2026 Ryan Liu. All rights reserved. Multiphysics Studio Student - proprietary; see LICENSE.md.
   Copying, redistributing or reselling this file or the app is prohibited without written permission. */
/* probviz-statics.js - the statics & trusses problems' figures and live views (see probviz.js). The trusses are
   solved joint by joint with a small pin-jointed truss solver (FS.trussSolve, direct stiffness), so every member
   is coloured by its own tension or compression; the hand answer is checked against it. */
(function (FS) {
  "use strict";
  if (!FS.probVizKit) return;
  const K = FS.animKit, { C, bg, arrow, label, graph, fmt, nf, qz, rnd, T } = K,
    { V, par, fsz, bp, line, poly, circ, dimH, dimV, hatchBox, ground, wallV, pin, roller, force, udl, curlArrow, ask, shown, roTex, gauge, txt, GIV, ASK, LINE } = FS.probVizKit;
  const PI = Math.PI, D2R = PI / 180, G = 9.81, cl = (x, a, b) => Math.max(a, Math.min(b, x));

  /* ---------------------------------------------------------------- truss solver
     nodes [[x, y]], members [[i, j]], fix {node: [fx, fy]} (1 = held), loads {node: [Fx, Fy]}.
     Returns member forces (+ tension, − compression) and reactions. Members all get the same EA; a statically
     determinate truss's forces don't depend on it. */
  FS.trussSolve = (nodes, members, fix, loads) => {
    const n = nodes.length * 2, Km = Array.from({ length: n }, () => new Float64Array(n)), F = new Float64Array(n);
    const geo = members.map(([i, j]) => { const dx = nodes[j][0] - nodes[i][0], dy = nodes[j][1] - nodes[i][1], L = Math.hypot(dx, dy); return { i, j, c: dx / L, s: dy / L, L }; });
    for (const m of geo) { const k = 1 / m.L, e = [m.c * m.c, m.c * m.s, m.s * m.s], d = [2 * m.i, 2 * m.i + 1, 2 * m.j, 2 * m.j + 1], sg = [1, 1, -1, -1];
      const kk = (a, b) => (a % 2 === 0 && b % 2 === 0 ? e[0] : a % 2 === 1 && b % 2 === 1 ? e[2] : e[1]);
      for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) Km[d[a]][d[b]] += k * sg[a] * sg[b] * kk(a, b); }
    for (const [nd, f] of Object.entries(loads || {})) { F[2 * nd] += f[0]; F[2 * nd + 1] += f[1]; }
    const held = new Set(); for (const [nd, f] of Object.entries(fix)) { if (f[0]) held.add(2 * nd); if (f[1]) held.add(2 * nd + 1); }
    const free = [...Array(n).keys()].filter((d) => !held.has(d)), m = free.length, A = free.map((r) => free.map((c) => Km[r][c])), b = free.map((r) => F[r]);
    for (let c = 0; c < m; c++) { let p = c; for (let r = c + 1; r < m; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r; [A[c], A[p]] = [A[p], A[c]]; [b[c], b[p]] = [b[p], b[c]];
      for (let r = c + 1; r < m; r++) { const f = A[r][c] / A[c][c]; if (!f) continue; for (let k = c; k < m; k++) A[r][k] -= f * A[c][k]; b[r] -= f * b[c]; } }
    const x = new Float64Array(m); for (let r = m - 1; r >= 0; r--) { let s = b[r]; for (let k = r + 1; k < m; k++) s -= A[r][k] * x[k]; x[r] = s / A[r][r]; }
    const u = new Float64Array(n); free.forEach((d, k) => { u[d] = x[k]; });
    const N = geo.map((g) => ((u[2 * g.j] - u[2 * g.i]) * g.c + (u[2 * g.j + 1] - u[2 * g.i + 1]) * g.s) / g.L);
    return { N, u };
  };
  // draw a solved truss: tension blue, compression red, width by force; map(x, y) -> screen
  const TEN = "#4fb3ff", COM = "#ff5a5a";
  const drawTruss = (g, nodes, members, N, map, hi) => { const fmax = Math.max(1e-9, ...N.map(Math.abs));
    members.forEach(([i, j], k) => { const [x0, y0] = map(...nodes[i]), [x1, y1] = map(...nodes[j]), f = N[k], w = 2 + 7 * Math.abs(f) / fmax;
      g.strokeStyle = Math.abs(f) < fmax * 1e-6 ? "rgba(200,210,225,.5)" : f > 0 ? TEN : COM; g.lineWidth = w; g.lineCap = "round"; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
      if (hi === k) { g.strokeStyle = "#fff"; g.lineWidth = 2; g.setLineDash([5, 4]); g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); g.setLineDash([]); } });
    for (const p of nodes) { const [x, y] = map(...p); circ(g, x, y, 4, "#e9eef6", "#0b1020", 1.5); } };
  const key = (g, W, H, fs) => { line(g, [[W - 140, H - 30], [W - 118, H - 30]], TEN, 5); label(g, "tension", W - 112, H - 30, TEN, fs - 2, "left"); line(g, [[W - 140, H - 14], [W - 118, H - 14]], COM, 5); label(g, "compression", W - 112, H - 14, COM, fs - 2, "left"); };

  /* ================================================================ tower crane */
  const craneFig = (g, x, yb, s, a, b, col, w) => { const top = yb - 34 * s; line(g, [[x - 1.2 * s, yb], [x - 1.2 * s, top]], col, w); line(g, [[x + 1.2 * s, yb], [x + 1.2 * s, top]], col, w);
    for (let y = yb; y > top + 2 * s; y -= 2.4 * s) line(g, [[x - 1.2 * s, y], [x + 1.2 * s, y - 2.4 * s]], col, 1);
    line(g, [[x - b * s - 2 * s, top], [x + a * s + 2 * s, top]], col, w + 1); line(g, [[x, top - 6 * s], [x + a * s, top]], col, 1.2); line(g, [[x, top - 6 * s], [x - b * s, top]], col, 1.2); line(g, [[x, top], [x, top - 6 * s]], col, w); return top; };
  V["t-hs-crane"] = {
    params: [par("m", "Load m", "kg", 2000, 200, 5000, 50), par("a", "Load distance a", "m", 40, 10, 60, 1), par("b", "Counterweight distance b", "m", 12, 6, 20, 0.5)],
    ans: (P) => P.m * P.a / P.b,
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), s = Math.min(W * 0.8 / (P.a + P.b + 6), H * 0.7 / 42), x = W * 0.08 + (P.b + 3) * s, yb = H * 0.9, top = craneFig(g, x, yb, s, P.a, P.b, LINE, 2);
      ground(g, W * 0.03, W * 0.97, yb, 10); line(g, [[x + P.a * s, top], [x + P.a * s, top + 10 * s]], LINE, 1); poly(g, [[x + P.a * s - 2 * s, top + 10 * s], [x + P.a * s + 2 * s, top + 10 * s], [x + P.a * s + 2 * s, top + 13 * s], [x + P.a * s - 2 * s, top + 13 * s]], "rgba(255,179,64,.35)", C.warm, 1.5);
      label(g, `m = ${nf(P.m)} kg`, x + P.a * s, top + 17 * s, C.warm, fs); poly(g, [[x - P.b * s - 2 * s, top], [x - P.b * s + 2 * s, top], [x - P.b * s + 2 * s, top + 4 * s], [x - P.b * s - 2 * s, top + 4 * s]], "rgba(255,90,54,.3)", ASK, 1.5);
      label(g, ask("M"), x - P.b * s, top + 8 * s, ASK, fs); dimH(g, x, x + P.a * s, top - 9 * s, `a = ${nf(P.a)} m`, GIV, fs); dimH(g, x - P.b * s, x, top - 9 * s, `b = ${nf(P.b)} m`, GIV, fs); },
    draw(g, W, H, t, P) { const fs = fsz(W), M = P.m * P.a / P.b, s = Math.min(W * 0.56 / (P.a + P.b + 6), H * 0.66 / 42), x = W * 0.04 + (P.b + 3) * s, yb = H * 0.92;
      const reach = P.a * (0.55 + 0.45 * (0.5 - 0.5 * Math.cos(t * 0.7))), mom = (P.m * reach - M * P.b) * G / 1000, mmax = P.m * P.a * 0.45 * G / 1000 + 1e-9, lean = cl(mom / mmax, -1, 1);
      const gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, "#36577d"); gr.addColorStop(1, "#0f1d2e"); g.fillStyle = gr; g.fillRect(0, 0, W, H); g.fillStyle = "#28331f"; g.fillRect(0, yb, W, H - yb);
      g.save(); g.translate(x, yb); g.rotate(lean * 0.05); g.translate(-x, -yb); const top = craneFig(g, x, yb, s, P.a, P.b, "#f2c230", 2.5);
      g.fillStyle = "#777"; g.fillRect(x - P.b * s - 2 * s, top, 4 * s, 4 * s);
      const lx = x + reach * s, sw = Math.sin(t * 1.3) * 0.6 * s; g.fillStyle = "#333"; g.fillRect(lx - 1.5 * s, top - 0.8 * s, 3 * s, 1.6 * s); line(g, [[lx, top], [lx + sw, top + 12 * s]], "#ccc", 1);
      g.fillStyle = "#c0392b"; g.fillRect(lx + sw - 2 * s, top + 12 * s, 4 * s, 3 * s); g.restore(); label(g, `counterweight M = ${qz(P, nf(M, 4))} kg`, 10, H * 0.07, C.ink, fs - 1, "left");
      label(g, `load at ${nf(reach, 3)} m`, lx, top + 19 * s, C.warm, fs - 1);
      const gx = W * 0.72, gy = H * 0.1, gw = W * 0.25, gh = H * 0.3; graph(g, gx, gy, gw, gh, (q) => cl((P.m * q - M * P.b) * G / 1000 / mmax, -1, 1), P.a * 0.1, P.a, reach, Math.abs(lean) < 0.05 ? C.good : C.hot, "moment vs reach");
      label(g, Math.abs(mom) < mmax * 0.05 ? "balanced: no moment on the tower" : `tower bent by ${nf(Math.abs(mom), 3)} kN·m ${mom > 0 ? "forwards" : "backwards"}`, gx + gw / 2, gy + gh + 22, Math.abs(lean) < 0.05 ? C.good : C.hot, fs - 1); },
    readout: (P) => roTex(P, T`M = \frac{m\,a}{b} = \frac{${fmt(P.m)} \times ${fmt(P.a)}}{${fmt(P.b)}}`, fmt(P.m * P.a / P.b, 0), T`\mathrm{kg}`) };

  /* ================================================================ street light */
  V["t-hs-streetlight"] = {
    params: [par("W", "Lamp weight W", "N", 150, 30, 400, 5), par("al", "Sag angle α", "°", 10, 2, 40, 0.5)],
    ans: (P) => P.W / (2 * Math.sin(P.al * D2R)),
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), xl = W * 0.12, xr = W * 0.88, yt = H * 0.25, xm = W / 2, ym = yt + (xm - xl) * Math.tan(P.al * D2R);
      hatchBox(g, 0, yt - 20, xl, H); hatchBox(g, xr, yt - 20, W, H); line(g, [[xl, yt], [xm, ym], [xr, yt]], LINE, 2); line(g, [[xl, yt], [xl + W * 0.2, yt]], GIV, 1, [4, 4]);
      g.strokeStyle = GIV; g.lineWidth = 1; g.beginPath(); g.arc(xl, yt, W * 0.12, 0, P.al * D2R); g.stroke(); label(g, `α = ${nf(P.al)}°`, xl + W * 0.15, yt + 14, GIV, fs - 1, "left");
      poly(g, [[xm - 14, ym + 6], [xm + 14, ym + 6], [xm + 8, ym + 24], [xm - 8, ym + 24]], "rgba(255,230,120,.4)", LINE, 1.5); force(g, xm, ym + 30, xm, ym + 80, null, C.warm); label(g, `W = ${nf(P.W)} N`, xm + 12, ym + 70, C.warm, fs, "left");
      label(g, ask("T") + " in the cable", W / 2, H * 0.1, ASK, fs); },
    draw(g, W, H, t, P) { const fs = fsz(W), al = P.al * D2R, Tn = P.W / (2 * Math.sin(al)), xl = W * 0.1, xr = W * 0.9, yt = H * 0.2, sway = Math.sin(t * 1.2) * 0.01, xm = W / 2 + sway * W, ym = yt + (W / 2 - xl) * Math.tan(al);
      g.fillStyle = "#070b16"; g.fillRect(0, 0, W, H); for (let i = 0; i < 25; i++) circ(g, W * rnd(i), H * 0.5 * rnd(i + 3), 1, "rgba(255,255,255,.4)");
      g.fillStyle = "#1b2233"; g.fillRect(0, yt - 30, xl, H); g.fillRect(xr, yt - 30, W - xr, H); for (let k = 0; k < 6; k++) { g.fillStyle = rnd(k) > 0.5 ? "#f6d06a" : "#2c3550"; g.fillRect(xl * 0.25, yt + k * H * 0.12, xl * 0.4, H * 0.06); g.fillRect(xr + (W - xr) * 0.35, yt + k * H * 0.12, (W - xr) * 0.4, H * 0.06); }
      const lg = g.createRadialGradient(xm, ym + 20, 4, xm, ym + 20, H * 0.22); lg.addColorStop(0, "rgba(255,220,130,.45)"); lg.addColorStop(1, "rgba(255,220,130,0)"); g.fillStyle = lg; g.fillRect(0, 0, W, H);
      line(g, [[xl, yt], [xm, ym], [xr, yt]], "#9aa7b3", 2.5); poly(g, [[xm - 16, ym + 4], [xm + 16, ym + 4], [xm + 9, ym + 24], [xm - 9, ym + 24]], "#ffe28a");
      const k = Math.min(W, H) * 0.25 / Math.max(Tn, P.W); arrow(g, xm, ym, xm - Tn * k * Math.cos(al), ym - Tn * k * Math.sin(al), C.ice, 3); arrow(g, xm, ym, xm + Tn * k * Math.cos(al), ym - Tn * k * Math.sin(al), C.ice, 3); arrow(g, xm, ym + 26, xm, ym + 26 + P.W * k, C.warm, 3);
      label(g, shown(P, "T", nf(Tn, 4), "N"), xm - Tn * k * Math.cos(al) * 0.6, ym - Tn * k * Math.sin(al) - 16, C.ice, fs); label(g, `W = ${nf(P.W)} N`, xm + 12, ym + 26 + P.W * k, C.warm, fs - 1, "left");
      graph(g, W * 0.12, H * 0.76, W * 0.26, H * 0.16, (a) => cl(1 / (2 * Math.sin(a * D2R)) / 6, 0, 1) * 2 - 1, 2, 40, P.al, C.ice, "T / W vs α"); },
    readout: (P) => roTex(P, T`T = \frac{W}{2\sin\alpha} = \frac{${fmt(P.W)}}{2\sin ${fmt(P.al)}^\circ}`, fmt(P.W / (2 * Math.sin(P.al * D2R)), 1), T`\mathrm{N}`) };

  /* ================================================================ ladder */
  V["t-hs-ladder"] = {
    params: [par("th", "Ladder angle θ", "°", 65, 40, 85, 1), par("W", "Ladder weight W", "N", 200, 50, 400, 10), par("L", "Ladder length L", "m", 4, 2, 8, 0.1), par("mus", "Friction the floor has", "", 0.3, 0.05, 0.8, 0.01)],
    ans: (P) => 1 / (2 * Math.tan(P.th * D2R)),
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), xw = W * 0.7, yb = H * 0.88, Lp = H * 0.75 / Math.sin(P.th * D2R) * 0.95, th = P.th * D2R, xf = xw - Lp * Math.cos(th), yt = yb - Lp * Math.sin(th);
      ground(g, W * 0.05, xw, yb, 10); wallV(g, xw, H * 0.05, yb, 1); line(g, [[xf, yb], [xw, yt]], LINE, 5); for (let k = 1; k < 8; k++) { const u = k / 8; circ(g, xf + (xw - xf) * u, yb + (yt - yb) * u, 1.5, LINE); }
      g.strokeStyle = GIV; g.lineWidth = 1; g.beginPath(); g.arc(xf, yb, 40, -th, 0); g.stroke(); label(g, `θ = ${nf(P.th)}°`, xf + 50, yb - 14, GIV, fs - 1, "left");
      force(g, (xf + xw) / 2, (yb + yt) / 2, (xf + xw) / 2, (yb + yt) / 2 + 50, null, C.warm); label(g, `W = ${nf(P.W)} N at the middle`, (xf + xw) / 2 + 10, (yb + yt) / 2 + 40, C.warm, fs - 1, "left");
      label(g, "smooth wall", xw + 20, H * 0.25, GIV, fs - 1, "left"); label(g, ask("μ") + " at the floor", xf - 10, yb + 24, ASK, fs, "right"); label(g, `L = ${nf(P.L)} m`, (xf + xw) / 2 - 30, (yb + yt) / 2 - 10, GIV, fs - 1, "right"); },
    draw(g, W, H, t, P) { const fs = fsz(W), need = 1 / (2 * Math.tan(P.th * D2R)), slips = need > P.mus, per = 4, tau = t % per, xw = W * 0.6, yb = H * 0.88;
      let th = P.th * D2R; if (slips && tau > 0.6) th = Math.max(0.05, th - 0.5 * (tau - 0.6) ** 2 * 0.6);
      const Lp = Math.min(H * 0.78 / Math.sin(P.th * D2R), W * 0.5 / Math.cos(P.th * D2R)), xf = xw - Lp * Math.cos(th), yt = yb - Lp * Math.sin(th);
      bg(g, W, H); g.fillStyle = "#4a3b2a"; g.fillRect(0, yb, W, H - yb); g.fillStyle = "#3a4558"; g.fillRect(xw, 0, W - xw, yb);
      for (const off of [-6, 6]) line(g, [[xf, yb + off * 0], [xw, yt]], "#d9b26a", 4); for (let k = 1; k < 10; k++) { const u = k / 10; circ(g, xf + (xw - xf) * u, yb + (yt - yb) * u, 2.5, "#d9b26a"); }
      const Nw = P.W / (2 * Math.tan(P.th * D2R)), k = H * 0.25 / P.W, mx = (xf + xw) / 2, my = (yb + yt) / 2;
      arrow(g, mx, my, mx, my + P.W * k, C.warm, 3); arrow(g, xf, yb, xf, yb - P.W * k, C.ice, 3); arrow(g, xw, yt, xw - Nw * k, yt, C.ice, 3); arrow(g, xf, yb - 4, xf + Nw * k, yb - 4, C.good, 3);
      label(g, `W = ${nf(P.W)} N`, mx + 8, my + P.W * k, C.warm, fs - 1, "left"); label(g, `wall ${qz(P, nf(Nw, 3))} N`, xw - Nw * k - 6, yt - 12, C.ice, fs - 1, "right"); label(g, `friction needed ${qz(P, nf(Nw, 3))} N`, xf + Nw * k + 6, yb - 18, C.good, fs - 1, "left");
      const gx = W * 0.76, gw = W * 0.2; label(g, shown(P, "μ needed", nf(need, 3), ""), gx + gw / 2, H * 0.2, C.warm, fs); label(g, `floor gives μ = ${nf(P.mus)}`, gx + gw / 2, H * 0.3, C.ink, fs - 1);
      label(g, slips ? "not enough friction: it slips!" : "safe: friction holds it", gx + gw / 2, H * 0.42, slips ? C.hot : C.good, fs); },
    readout: (P) => roTex(P, T`\mu_{min} = \frac{1}{2\tan\theta} = \frac{1}{2\tan ${fmt(P.th)}^\circ}`, fmt(1 / (2 * Math.tan(P.th * D2R)), 3), "") };

  /* ================================================================ roof truss */
  const roofT = (P) => { const nodes = [[0, 0], [P.L, 0], [P.L / 2, P.h]], mem = [[0, 1], [0, 2], [1, 2]]; return { nodes, mem, sol: FS.trussSolve(nodes, mem, { 0: [1, 1], 1: [0, 1] }, { 2: [0, -P.P] }) }; };
  V["t-hs-rooftruss"] = {
    params: [par("L", "Span L", "m", 6, 3, 12, 0.1), par("h", "Ridge height h", "m", 2, 0.5, 4, 0.05), par("P", "Load at the ridge P", "kN", 10, 1, 30, 0.5)],
    ans: (P) => roofT(P).sol.N[0],
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), s = Math.min(W * 0.7 / P.L, H * 0.55 / P.h), x0 = (W - P.L * s) / 2, yb = H * 0.74, M = (x, y) => [x0 + x * s, yb - y * s];
      const [A, B, Cp] = [M(0, 0), M(P.L, 0), M(P.L / 2, P.h)]; line(g, [A, Cp, B], LINE, 4); line(g, [A, B], ASK, 3); pin(g, A[0], A[1], 10); roller(g, B[0], B[1], 10);
      force(g, Cp[0], Cp[1] - 60, Cp[0], Cp[1] - 6, null, C.warm); label(g, `P = ${nf(P.P)} kN`, Cp[0] + 12, Cp[1] - 50, C.warm, fs, "left");
      dimH(g, A[0], B[0], yb + 40, `L = ${nf(P.L)} m`, GIV, fs); dimV(g, B[0] + 30, yb, Cp[1], `h = ${nf(P.h)} m`, GIV, fs); label(g, ask("T") + " (tie)", W / 2, yb - 16, ASK, fs); },
    draw(g, W, H, t, P) { const fs = fsz(W), { nodes, mem, sol } = roofT(P), s = Math.min(W * 0.7 / P.L, H * 0.5 / P.h), x0 = (W - P.L * s) / 2, yb = H * 0.62, M = (x, y) => [x0 + x * s, yb - y * s];
      const gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, "#1a2740"); gr.addColorStop(1, "#090e18"); g.fillStyle = gr; g.fillRect(0, 0, W, H);
      for (let i = 0; i < 40; i++) { const u = (rnd(i) + t * 0.08 * (0.6 + rnd(i + 2))) % 1; circ(g, W * rnd(i + 5) + Math.sin(t + i) * 6, u * H, 1.6, "rgba(255,255,255,.6)"); }
      g.fillStyle = "#6b4b3a"; g.fillRect(M(0, 0)[0] - 8, yb, 16, H * 0.3); g.fillRect(M(P.L, 0)[0] - 8, yb, 16, H * 0.3); g.fillStyle = "rgba(255,255,255,.85)"; const [A, B, Cp] = [M(-0.3, 0), M(P.L + 0.3, 0), M(P.L / 2, P.h + 0.15)];
      g.beginPath(); g.moveTo(A[0], A[1] - 6); g.lineTo(Cp[0], Cp[1] - 6); g.lineTo(B[0], B[1] - 6); g.lineTo(Cp[0], Cp[1] - 14); g.closePath(); g.fill();
      drawTruss(g, nodes, mem, sol.N, M, 0); const Cn = M(P.L / 2, P.h); force(g, Cn[0], Cn[1] - 70, Cn[0], Cn[1] - 16, null, C.warm); label(g, `P = ${nf(P.P)} kN`, Cn[0] + 10, Cn[1] - 64, C.warm, fs, "left");
      label(g, `tie: ${shown(P, "T", nf(sol.N[0], 4), "kN")} (tension)`, W / 2, yb + 22, TEN, fs); label(g, `rafters: ${nf(-sol.N[1], 4)} kN compression`, W / 2, H * 0.1, COM, fs - 1); key(g, W, H, fs); },
    readout: (P) => roTex(P, T`T = \frac{P/2}{\tan\alpha} = \frac{P\,L}{4h} = \frac{${fmt(P.P)} \times ${fmt(P.L)}}{4 \times ${fmt(P.h)}}`, fmt(P.P * P.L / (4 * P.h), 3), T`\mathrm{kN}`) };

  /* ================================================================ Warren truss footbridge (4 panels) */
  const warrenT = (P) => { const a = P.a, h = a * Math.sqrt(3) / 2, nodes = [], mem = []; for (let i = 0; i <= 4; i++) nodes.push([i * a, 0]); for (let i = 0; i < 4; i++) nodes.push([(i + 0.5) * a, h]);
    for (let i = 0; i < 4; i++) { mem.push([i, i + 1]); mem.push([i, 5 + i]); mem.push([5 + i, i + 1]); } for (let i = 0; i < 3; i++) mem.push([5 + i, 6 + i]);
    const loads = { 1: [0, -P.P], 2: [0, -P.P], 3: [0, -P.P] }; return { nodes, mem, h, sol: FS.trussSolve(nodes, mem, { 0: [1, 1], 4: [0, 1] }, loads), mid: mem.length - 2 }; };
  V["t-uni-warren"] = {
    params: [par("a", "Panel length a", "m", 3, 1.5, 5, 0.1), par("P", "Load per inner joint P", "kN", 10, 1, 30, 0.5)],
    ans: (P) => { const w = warrenT(P); return -w.sol.N[w.mid]; },
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), w = warrenT(P), s = W * 0.8 / (4 * P.a), x0 = W * 0.1, yb = H * 0.66, M = (x, y) => [x0 + x * s, yb - y * s];
      w.mem.forEach(([i, j], k) => line(g, [M(...w.nodes[i]), M(...w.nodes[j])], k === w.mid ? ASK : LINE, k === w.mid ? 4 : 2.5)); for (const p of w.nodes) circ(g, ...M(...p), 3.5, "#0b1a33", LINE, 1.5);
      pin(g, ...M(0, 0), 10); roller(g, ...M(4 * P.a, 0), 10); for (const i of [1, 2, 3]) { const [x, y] = M(i * P.a, 0); force(g, x, y + 8, x, y + 48, null, C.warm); } label(g, `P = ${nf(P.P)} kN each`, M(2 * P.a, 0)[0] + 12, yb + 44, C.warm, fs, "left");
      dimH(g, ...[M(0, 0)[0], M(P.a, 0)[0]], yb + 70, `a = ${nf(P.a)} m`, GIV, fs); label(g, "all members a long (equilateral)", W / 2, H * 0.1, GIV, fs - 1); label(g, ask("F"), M(2 * P.a, w.h)[0], M(0, w.h)[1] - 18, ASK, fs); },
    draw(g, W, H, t, P) { const fs = fsz(W), w = warrenT(P), s = W * 0.8 / (4 * P.a), x0 = W * 0.1, yb = H * 0.62, M = (x, y) => [x0 + x * s, yb - y * s];
      const gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, "#5a7fa8"); gr.addColorStop(1, "#1d2c3f"); g.fillStyle = gr; g.fillRect(0, 0, W, H); g.fillStyle = "#2e4a6b"; g.fillRect(0, yb + 30, W, H);
      for (let k = 0; k < 8; k++) { g.fillStyle = "rgba(255,255,255,.12)"; g.fillRect((k * 97 + t * 30) % W, yb + 50 + (k % 3) * 18, 40, 2); }
      g.fillStyle = "#555"; g.fillRect(x0 - 30, yb, 30, H); g.fillRect(x0 + 4 * P.a * s, yb, 30, H); g.fillStyle = "#8a7a66"; g.fillRect(x0, yb + 2, 4 * P.a * s, 6);
      drawTruss(g, w.nodes, w.mem, w.sol.N, M, w.mid);
      for (let i = 0; i < 3; i++) { const u = ((t * 0.07 + i / 3) % 1), px = x0 + u * 4 * P.a * s; circ(g, px, yb - 18, 4, "#ffcf9e"); line(g, [[px, yb - 14], [px, yb]], "#c85", 3); }
      const [mx, my] = M(2 * P.a, w.h); label(g, `top chord: ${shown(P, "F", nf(-w.sol.N[w.mid], 4), "kN")} compression`, mx, my - 22, COM, fs);
      label(g, `bottom chord beside it: ${nf(w.sol.N[3], 4)} kN tension`, W / 2, yb + 22, TEN, fs - 1); key(g, W, H, fs); },
    readout: (P) => { const w = warrenT(P); return roTex(P, T`F = \frac{R \cdot 2a - P a}{h} = \frac{${fmt(1.5 * P.P)} \times ${fmt(2 * P.a)} - ${fmt(P.P)} \times ${fmt(P.a)}}{${fmt(w.h, 3)}}`, fmt(-w.sol.N[w.mid], 3), T`\mathrm{kN}`); } };

  /* ================================================================ jib crane */
  V["t-uni-jib"] = {
    params: [par("W", "Load W", "kN", 5, 0.5, 20, 0.5), par("th", "Tie angle θ", "°", 30, 10, 70, 1)],
    ans: (P) => P.W / Math.tan(P.th * D2R),
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), xw = W * 0.15, yb = H * 0.62, Lb = W * 0.6, yt = yb - Lb * Math.tan(P.th * D2R) * 0.999, ytc = Math.max(H * 0.06, yt);
      wallV(g, xw, H * 0.03, H * 0.95, -1); line(g, [[xw, yb], [xw + Lb, yb]], LINE, 5); line(g, [[xw, ytc], [xw + Lb, yb]], LINE, 2); circ(g, xw, yb, 5, "#0b1a33", LINE, 2); circ(g, xw, ytc, 4, "#0b1a33", LINE, 2);
      g.strokeStyle = GIV; g.lineWidth = 1; g.beginPath(); g.arc(xw + Lb, yb, 50, PI, PI + Math.atan2(yb - ytc, Lb)); g.stroke(); label(g, `θ = ${nf(P.th)}°`, xw + Lb - 70, yb - 18, GIV, fs - 1, "right");
      line(g, [[xw + Lb, yb], [xw + Lb, yb + 40]], LINE, 1.5); force(g, xw + Lb, yb + 44, xw + Lb, yb + 94, null, C.warm); label(g, `W = ${nf(P.W)} kN`, xw + Lb + 10, yb + 80, C.warm, fs, "left");
      label(g, "hinge", xw + 10, yb + 18, GIV, fs - 2, "left"); label(g, ask("C") + " in the boom", xw + Lb / 2, yb + 22, ASK, fs); },
    draw(g, W, H, t, P) { const fs = fsz(W), th = P.th * D2R, xw = W * 0.12, Lb = W * 0.56, yb = H * 0.58, ytc = yb - Lb * Math.tan(th), sc = Math.min(1, (yb - H * 0.05) / (yb - ytc)), Lb2 = Lb * sc, ytt = yb - Lb2 * Math.tan(th);
      bg(g, W, H); g.fillStyle = "#4b4f57"; g.fillRect(0, 0, xw, H); for (let y = 0; y < H; y += 20) { g.fillStyle = "rgba(0,0,0,.25)"; g.fillRect(0, y, xw, 2); }
      const nodes = [[0, 0], [1, 0], [0, Math.tan(th)]], mem = [[0, 1], [2, 1]], sol = FS.trussSolve(nodes, mem, { 0: [1, 1], 2: [1, 1] }, { 1: [0, -P.W] }), M = (x, y) => [xw + x * Lb2, yb - y * Lb2];
      drawTruss(g, nodes, mem, sol.N, M, 0); const bob = Math.sin(t * 1.6) * 6, ex = xw + Lb2; line(g, [[ex, yb], [ex, yb + 40 + bob]], "#ccc", 1.5); g.fillStyle = "#c0392b"; g.fillRect(ex - 18, yb + 40 + bob, 36, 26);
      label(g, `W = ${nf(P.W)} kN`, ex + 24, yb + 54 + bob, C.warm, fs - 1, "left"); label(g, `boom: ${shown(P, "C", nf(-sol.N[0], 4), "kN")} compression`, xw + Lb2 / 2, yb + 20, COM, fs);
      label(g, `tie: ${nf(sol.N[1], 4)} kN tension`, xw + Lb2 * 0.4, (yb + ytt) / 2 - 16, TEN, fs - 1); key(g, W, H, fs); },
    readout: (P) => roTex(P, T`C = \frac{W}{\tan\theta} = \frac{${fmt(P.W)}}{\tan ${fmt(P.th)}^\circ}`, fmt(P.W / Math.tan(P.th * D2R), 3), T`\mathrm{kN}`) };

  /* ================================================================ Pratt truss bridge (6 square panels) */
  const prattT = (P) => { const a = P.a, nodes = [], mem = []; for (let i = 0; i <= 6; i++) nodes.push([i * a, 0]); for (let i = 1; i <= 5; i++) nodes.push([i * a, a]);   // top node of column i is 6 + i
    const top = (i) => 6 + i; for (let i = 0; i < 6; i++) mem.push([i, i + 1]); for (let i = 1; i < 5; i++) mem.push([top(i), top(i + 1)]); for (let i = 1; i <= 5; i++) mem.push([i, top(i)]);
    mem.push([0, top(1)]); mem.push([6, top(5)]); const d2 = mem.length; mem.push([top(1), 2]); mem.push([top(2), 3]); mem.push([top(5), 4]); mem.push([top(4), 3]);
    const loads = {}; for (let i = 1; i <= 5; i++) loads[i] = [0, -P.P]; return { nodes, mem, d2, sol: FS.trussSolve(nodes, mem, { 0: [1, 1], 6: [0, 1] }, loads) }; };
  V["t-uni-pratt"] = {
    params: [par("a", "Panel size a", "m", 4, 2, 6, 0.1), par("P", "Load per inner joint P", "kN", 20, 2, 60, 1)],
    ans: (P) => { const p = prattT(P); return p.sol.N[p.d2]; },
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), p = prattT(P), s = W * 0.84 / (6 * P.a), x0 = W * 0.08, yb = H * 0.7, M = (x, y) => [x0 + x * s, yb - y * s];
      p.mem.forEach(([i, j], k) => line(g, [M(...p.nodes[i]), M(...p.nodes[j])], k === p.d2 ? ASK : LINE, k === p.d2 ? 4 : 2.2)); for (const q of p.nodes) circ(g, ...M(...q), 3, "#0b1a33", LINE, 1.5);
      pin(g, ...M(0, 0), 9); roller(g, ...M(6 * P.a, 0), 9); for (let i = 1; i <= 5; i++) { const [x, y] = M(i * P.a, 0); force(g, x, y + 6, x, y + 36, null, C.warm); } label(g, `P = ${nf(P.P)} kN at each inner bottom joint`, W / 2, yb + 54, C.warm, fs - 1);
      dimH(g, M(0, 0)[0], M(P.a, 0)[0], yb - P.a * s - 20, `a = ${nf(P.a)} m`, GIV, fs - 1); const [qx, qy] = M(1.5 * P.a, P.a); label(g, ask("Fd") + " (red diagonal)", qx, qy - 22, ASK, fs); label(g, "square panels", W / 2, H * 0.08, GIV, fs - 1); },
    draw(g, W, H, t, P) { const fs = fsz(W), p = prattT(P), s = W * 0.84 / (6 * P.a), x0 = W * 0.08, yb = H * 0.6, M = (x, y) => [x0 + x * s, yb - y * s];
      const gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, "#4a6c8c"); gr.addColorStop(1, "#16202c"); g.fillStyle = gr; g.fillRect(0, 0, W, H); g.fillStyle = "#3d3326"; g.fillRect(0, yb + 30, W, H);
      g.fillStyle = "#555"; g.fillRect(x0 - 24, yb, 24, H); g.fillRect(x0 + 6 * P.a * s, yb, 24, H); g.fillStyle = "#6d5b47"; g.fillRect(0, yb, W, 5);
      drawTruss(g, p.nodes, p.mem, p.sol.N, M, p.d2);
      // dots running along the loaded members: the load finding its way to the supports
      p.mem.forEach(([i, j], k) => { const f = p.sol.N[k]; if (Math.abs(f) < 1e-6) return; const [ax, ay] = M(...p.nodes[i]), [bx, by] = M(...p.nodes[j]), u = (t * 0.6 + k * 0.13) % 1, uu = f > 0 ? u : 1 - u; circ(g, ax + (bx - ax) * uu, ay + (by - ay) * uu, 2, "rgba(255,255,255,.8)"); });
      const [qx, qy] = M(1.5 * P.a, 0.5 * P.a); label(g, `diagonal: ${shown(P, "Fd", nf(p.sol.N[p.d2], 4), "kN")} tension`, qx + 20, qy - 30, TEN, fs, "left");
      label(g, `reactions ${nf(2.5 * P.P, 3)} kN each`, W / 2, yb + 22, C.ink, fs - 1); key(g, W, H, fs); },
    readout: (P) => { const p = prattT(P); return roTex(P, T`F_d = \frac{R - P}{\sin 45^\circ} = \frac{${fmt(2.5 * P.P)} - ${fmt(P.P)}}{0.7071}`, fmt(p.sol.N[p.d2], 3), T`\mathrm{kN}`); } };

  /* ================================================================ garden gate */
  V["t-uni-gate"] = {
    params: [par("W", "Gate weight W", "N", 400, 100, 900, 10), par("d", "Lever arm of the weight d", "m", 1.5, 0.4, 2.5, 0.05), par("s", "Hinge spacing s", "m", 1.2, 0.3, 1.8, 0.05)],
    ans: (P) => P.W * P.d / P.s,
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), sc = Math.min(W * 0.6 / (2 * P.d), H * 0.6 / 1.9), xp = W * 0.18, yb = H * 0.8, gw = 2 * P.d * sc, gh = 1.5 * sc, y0 = yb - gh - 10;
      hatchBox(g, xp - 24, H * 0.06, xp, H * 0.92); ground(g, W * 0.03, W * 0.97, yb + 10, 8); poly(g, [[xp, y0], [xp + gw, y0], [xp + gw, y0 + gh], [xp, y0 + gh]], null, LINE, 3);
      for (let k = 1; k < 8; k++) line(g, [[xp + gw * k / 8, y0], [xp + gw * k / 8, y0 + gh]], LINE, 1.2); line(g, [[xp, y0 + gh], [xp + gw, y0]], LINE, 1.5);
      const hT = y0 + (gh - P.s * sc) / 2, hB = hT + P.s * sc; for (const y of [hT, hB]) { poly(g, [[xp - 4, y - 6], [xp + 16, y - 6], [xp + 16, y + 6], [xp - 4, y + 6]], "rgba(214,230,255,.3)", LINE, 1.5); }
      dimV(g, xp - 34, hT, hB, `s = ${nf(P.s)} m`, GIV, fs, true); force(g, xp + P.d * sc, y0 + gh / 2, xp + P.d * sc, y0 + gh / 2 + 70, null, C.warm); label(g, `W = ${nf(P.W)} N`, xp + P.d * sc + 10, y0 + gh / 2 + 60, C.warm, fs, "left");
      dimH(g, xp, xp + P.d * sc, y0 - 18, `d = ${nf(P.d)} m`, GIV, fs); force(g, xp - 8, hT, xp - 60, hT, null, ASK); label(g, ask("H"), xp - 66, hT - 16, ASK, fs, "right"); },
    draw(g, W, H, t, P) { const fs = fsz(W), Hf = P.W * P.d / P.s, sc = Math.min(W * 0.5 / (2 * P.d), H * 0.55 / 1.9), xp = W * 0.16, yb = H * 0.84, gw = 2 * P.d * sc, gh = 1.5 * sc, y0 = yb - gh - 10;
      const gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, "#2f5d3a"); gr.addColorStop(1, "#0f2014"); g.fillStyle = gr; g.fillRect(0, 0, W, H); g.fillStyle = "#3b2d1f"; g.fillRect(0, yb + 10, W, H);
      g.fillStyle = "#6b5440"; g.fillRect(xp - 22, H * 0.05, 22, yb + 10 - H * 0.05); const sag = cl(Hf / 3000, 0, 1) * 0.05 * (0.6 + 0.4 * Math.sin(t * 1.5));
      g.save(); g.translate(xp, y0); g.rotate(sag); g.strokeStyle = "#c9a26b"; g.lineWidth = 5; g.strokeRect(0, 0, gw, gh); g.lineWidth = 3; for (let k = 1; k < 9; k++) { g.beginPath(); g.moveTo(gw * k / 9, 0); g.lineTo(gw * k / 9, gh); g.stroke(); } g.beginPath(); g.moveTo(0, gh); g.lineTo(gw, 0); g.stroke(); g.restore();
      const hT = y0 + (gh - P.s * sc) / 2, hB = hT + P.s * sc, k = Math.min(W * 0.12, H * 0.25) / Math.max(Hf, P.W);
      for (const y of [hT, hB]) { g.fillStyle = "#333"; g.fillRect(xp - 4, y - 6, 20, 12); }
      arrow(g, xp - 6, hT, xp - 6 - Hf * k, hT, C.hot, 3); arrow(g, xp - 6 - Hf * k, hB, xp - 6, hB, C.ice, 3); arrow(g, xp + P.d * sc, y0 + gh / 2, xp + P.d * sc, y0 + gh / 2 + P.W * k, C.warm, 3);
      label(g, `top hinge pulled out: ${shown(P, "H", nf(Hf, 4), "N")}`, xp + 24, hT - 24, C.hot, fs, "left"); label(g, `bottom hinge pushed in: ${qz(P, nf(Hf, 4))} N`, xp + 24, hB + 24, C.ice, fs - 1, "left");
      label(g, `W = ${nf(P.W)} N at d = ${nf(P.d)} m`, xp + P.d * sc + 10, y0 + gh / 2 + P.W * k, C.warm, fs - 1, "left"); label(g, "(sag exaggerated)", W * 0.85, H * 0.08, C.dim, fs - 2); },
    readout: (P) => roTex(P, T`H = \frac{W\,d}{s} = \frac{${fmt(P.W)} \times ${fmt(P.d)}}{${fmt(P.s)}}`, fmt(P.W * P.d / P.s, 1), T`\mathrm{N}`) };

  FS.probVizRegister();
})(FS);
