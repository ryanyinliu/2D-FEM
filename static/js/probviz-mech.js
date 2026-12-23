/* Copyright (c) 2026 Ryan Liu. All rights reserved. Multiphysics Studio Student - proprietary; see LICENSE.md.
   Copying, redistributing or reselling this file or the app is prohibited without written permission. */
/* probviz-mech.js - the mechanics & dynamics problems' figures and live views (see probviz.js). Each live view
   moves the problem's own set-up by its own equations of motion, starting from the given values. */
(function (FS) {
  "use strict";
  if (!FS.probVizKit) return;
  const K = FS.animKit, { C, bg, arrow, label, graph, fmt, nf, qz, rnd, T } = K,
    { V, par, fsz, bp, line, poly, circ, dimH, dimV, hatchBox, ground, wallV, force, curlArrow, ask, shown, roTex, gauge, txt, GIV, ASK, LINE } = FS.probVizKit;
  const PI = Math.PI, D2R = PI / 180, G = 9.81, cl = (x, a, b) => Math.max(a, Math.min(b, x));

  // a side-view car, facing right, wheels at y (ground), length L px
  const car = (g, x, y, L, col, spin) => { const h = L * 0.28, r = L * 0.11;
    g.fillStyle = col; g.beginPath(); g.moveTo(x - L / 2, y - r); g.lineTo(x - L / 2, y - h); g.lineTo(x - L * 0.22, y - h); g.lineTo(x - L * 0.1, y - h * 1.65); g.lineTo(x + L * 0.22, y - h * 1.65); g.lineTo(x + L * 0.33, y - h); g.lineTo(x + L / 2, y - h * 0.9); g.lineTo(x + L / 2, y - r); g.closePath(); g.fill();
    g.fillStyle = "rgba(180,220,255,.55)"; g.beginPath(); g.moveTo(x - L * 0.07, y - h * 1.55); g.lineTo(x + L * 0.2, y - h * 1.55); g.lineTo(x + L * 0.29, y - h * 1.05); g.lineTo(x - L * 0.17, y - h * 1.05); g.closePath(); g.fill();
    for (const wx of [x - L * 0.3, x + L * 0.3]) { circ(g, wx, y - r, r, "#15181d", "#555", 2); if (spin != null) line(g, [[wx, y - r], [wx + r * 0.8 * Math.cos(spin), y - r + r * 0.8 * Math.sin(spin)]], "#aaa", 1.5); } };

  /* ================================================================ skid marks */
  V["d-hs-skid"] = {
    params: [par("d", "Skid length d", "m", 32, 5, 80, 1), par("mu", "Friction coefficient μ", "", 0.7, 0.2, 1, 0.05)],
    ans: (P) => Math.sqrt(2 * P.mu * G * P.d) * 3.6,
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), y = H * 0.66, x0 = W * 0.12, x1 = W * 0.82;
      ground(g, W * 0.03, W * 0.97, y, 14); g.fillStyle = "rgba(20,20,20,.8)"; g.fillRect(x0, y - 3, x1 - x0, 3);
      car(g, x1 + W * 0.05, y, W * 0.13, "rgba(214,230,255,.35)"); line(g, [[x1 + W * 0.05 - W * 0.065, y - H * 0.04], [x1 + W * 0.05 + W * 0.065, y - H * 0.04]], LINE, 1);
      dimH(g, x0, x1, y + H * 0.12, `d = ${nf(P.d)} m`, GIV, fs); force(g, x0 - W * 0.08, y - H * 0.2, x0 + W * 0.04, y - H * 0.2, null, ASK); label(g, ask("v₀") + " (km/h)", x0, y - H * 0.3, ASK, fs);
      label(g, "locked wheels slide to a stop", W * 0.5, y - H * 0.18, GIV, fs - 1); label(g, `μ = ${nf(P.mu)}`, W * 0.5, H * 0.1, GIV, fs); },
    draw(g, W, H, t, P) { const fs = fsz(W), v0 = Math.sqrt(2 * P.mu * G * P.d), a = P.mu * G, ts = v0 / a, per = ts + 1.5, tau = Math.min(t % per, ts), s = v0 * tau - 0.5 * a * tau * tau, v = v0 - a * tau;
      const gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, "#29405c"); gr.addColorStop(1, "#0d1522"); g.fillStyle = gr; g.fillRect(0, 0, W, H);
      const y = H * 0.62, x0 = W * 0.08, px = W * 0.78 / P.d; g.fillStyle = "#2b2f36"; g.fillRect(0, y, W, H * 0.16); g.fillStyle = "#e8d36a"; for (let x = ((-s * px) % 60 + 60) % 60 - 60; x < W; x += 60) g.fillRect(x, y + H * 0.075, 30, 3);
      g.fillStyle = "rgba(10,10,10,.85)"; g.fillRect(x0, y - 2, s * px, 4); car(g, x0 + s * px, y, Math.min(W * 0.14, H * 0.4), "#d33f3f", -s * 0);
      if (v > 0.1) for (let k = 0; k < 6; k++) { const r = rnd(k + Math.floor(t * 20)); circ(g, x0 + s * px - W * 0.05 - r * 20, y - 4 - r * 10, 3 + r * 4, "rgba(220,220,220,.35)"); }
      gauge(g, W * 0.85, H * 0.28, Math.min(W, H) * 0.12, v * 3.6 / 160, C.warm); label(g, `now ${qz(P, nf(v * 3.6, 3))} km/h`, W * 0.85, H * 0.28 + 22, C.warm, fs - 1);
      label(g, `skid ${nf(s, 3)} m of ${nf(P.d)} m`, W * 0.35, H * 0.88, C.ink, fs); label(g, `μ = ${nf(P.mu)}: deceleration μg = ${nf(a, 3)} m/s²`, 10, H * 0.08, C.ice, fs - 1, "left");
      label(g, shown(P, "v₀", nf(v0 * 3.6, 4), "km/h"), W * 0.35, H * 0.18, C.warm, fs + 1); },
    readout: (P) => roTex(P, T`v_0 = \sqrt{2\mu g d} = \sqrt{2 \times ${fmt(P.mu)} \times 9.81 \times ${fmt(P.d)}} = ${fmt(Math.sqrt(2 * P.mu * G * P.d), 2)}\ \mathrm{m/s}`, fmt(Math.sqrt(2 * P.mu * G * P.d) * 3.6, 1), T`\mathrm{km/h}`) };

  /* ================================================================ bowling */
  const pinShape = (g, x, y, h, rot, col) => { g.save(); g.translate(x, y); g.rotate(rot || 0); g.fillStyle = col || "#f4f4f4"; g.beginPath();
    const pts = [[0, 0], [0.16, -0.05], [0.2, -0.35], [0.09, -0.62], [0.08, -0.72], [0.12, -0.86], [0.06, -1], [-0.06, -1], [-0.12, -0.86], [-0.08, -0.72], [-0.09, -0.62], [-0.2, -0.35], [-0.16, -0.05]];
    pts.forEach(([a, b], i) => i ? g.lineTo(a * h, b * h) : g.moveTo(a * h, b * h)); g.closePath(); g.fill(); g.fillStyle = "#d33"; g.fillRect(-0.085 * h, -0.7 * h, 0.17 * h, 0.04 * h); g.fillRect(-0.09 * h, -0.64 * h, 0.18 * h, 0.03 * h); g.restore(); };
  V["d-hs-bowling"] = {
    params: [par("m1", "Ball mass m₁", "kg", 7, 3, 8, 0.1), par("m2", "Pin mass m₂", "kg", 1.5, 1.2, 1.8, 0.05), par("u1", "Ball speed u₁", "m/s", 8, 3, 10, 0.1)],
    ans: (P) => 2 * P.m1 / (P.m1 + P.m2) * P.u1,
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), y = H * 0.62, R = Math.min(H * 0.13, W * 0.06);
      ground(g, W * 0.04, W * 0.96, y, 12); circ(g, W * 0.25, y - R, R, "rgba(214,230,255,.2)", LINE, 2); for (const [dx, dy] of [[-0.3, -0.3], [0.05, -0.45], [-0.05, -0.1]]) circ(g, W * 0.25 + dx * R, y - R + dy * R, R * 0.1, LINE);
      force(g, W * 0.25 + R * 1.2, y - R, W * 0.25 + R * 3, y - R, null, GIV); label(g, `u₁ = ${nf(P.u1)} m/s`, W * 0.25 + R * 2.1, y - R * 2.4, GIV, fs); label(g, `m₁ = ${nf(P.m1)} kg`, W * 0.25, y + 24, GIV, fs);
      pinShape(g, W * 0.6, y, R * 3.4, 0, "rgba(214,230,255,.25)"); label(g, `m₂ = ${nf(P.m2)} kg, at rest`, W * 0.6, y + 24, GIV, fs);
      force(g, W * 0.65, y - R * 2, W * 0.85, y - R * 2, null, ASK); label(g, ask("v₂"), W * 0.78, y - R * 3, ASK, fs); label(g, "head-on, elastic", W * 0.5, H * 0.1, GIV, fs); },
    draw(g, W, H, t, P) { const fs = fsz(W), M = P.m1 + P.m2, v1 = (P.m1 - P.m2) / M * P.u1, v2 = 2 * P.m1 / M * P.u1, R = Math.min(H * 0.1, W * 0.045);
      const gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, "#1a1320"); gr.addColorStop(1, "#06040a"); g.fillStyle = gr; g.fillRect(0, 0, W, H);
      const y = H * 0.66, px = W / 6, xb0 = W * 0.05, xp = W * 0.5, tc = (xp - R * 0.4 - R - xb0) / (P.u1 * px), sm = 0.2, tEnd = tc + (W * 0.55) / (v2 * px), per = tEnd / sm + 0.8, tau = Math.min((t % per) * sm, tEnd);
      g.fillStyle = "#c59a5c"; g.fillRect(0, y, W, H * 0.06); g.fillStyle = "rgba(255,255,255,.1)"; for (let x = 0; x < W; x += 18) g.fillRect(x, y, 1, H * 0.06);
      const xb = tau < tc ? xb0 + P.u1 * px * tau : xb0 + P.u1 * px * tc + v1 * px * (tau - tc), roll = (xb - xb0) / R;
      circ(g, xb, y - R, R, "#2a62c9"); for (const a of [0.5, 1.1, 1.7]) circ(g, xb + R * 0.45 * Math.cos(roll + a), y - R + R * 0.45 * Math.sin(roll + a), R * 0.1, "#0c1a33");
      if (tau < tc) pinShape(g, xp, y, R * 3.2, 0); else { const dt = tau - tc; pinShape(g, xp + v2 * px * dt, y - Math.max(0, 3 * dt - 4.9 * dt * dt) * px * 0.3, R * 3.2, dt * 9); }
      if (tau >= tc && tau < tc + 0.12) for (let k = 0; k < 8; k++) { const a = k / 8 * 2 * PI; line(g, [[xp - R * 0.3 + 10 * Math.cos(a), y - R + 10 * Math.sin(a)], [xp - R * 0.3 + 22 * Math.cos(a), y - R + 22 * Math.sin(a)]], "#fff", 2); }
      const after = tau >= tc; label(g, after ? `ball ${nf(v1, 3)} m/s →` : `ball u₁ = ${nf(P.u1)} m/s →`, W * 0.25, H * 0.18, "#6fa0ff", fs);
      label(g, after ? shown(P, "pin v₂", nf(v2, 4), "m/s") + " →" : "pin at rest", W * 0.72, H * 0.18, "#fff", fs);
      txt(g, "slow motion ×5", W - 10, 14, C.dim, 10, "right"); label(g, `momentum: ${nf(P.m1 * P.u1, 3)} kg·m/s before = ${after ? qz(P, nf(P.m1 * v1 + P.m2 * v2, 3)) : "…"} after`, W * 0.5, H * 0.9, C.dim, fs - 1); },
    readout: (P) => roTex(P, T`v_2 = \frac{2 m_1}{m_1 + m_2}\,u_1 = \frac{2 \times ${fmt(P.m1)}}{${fmt(P.m1 + P.m2)}} \times ${fmt(P.u1)}`, fmt(2 * P.m1 / (P.m1 + P.m2) * P.u1, 2), T`\mathrm{m/s}`) };

  /* ================================================================ loop-the-loop */
  V["d-hs-loop"] = {
    params: [par("R", "Loop radius R", "m", 10, 4, 20, 0.5), par("h", "Start height h (try it)", "m", 30, 5, 60, 0.5)],
    ans: (P) => 2.5 * P.R,
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), yb = H * 0.86, s = H * 0.7 / (2.6 * P.R), R = P.R * s, cx = W * 0.62, h = 2.5 * P.R * s;
      ground(g, W * 0.03, W * 0.97, yb, 10); circ(g, cx, yb - R, R, null, LINE, 3); line(g, Array.from({ length: 31 }, (_, i) => { const u = i / 30; return [W * 0.12 + (cx - W * 0.12) * u, yb - h * (1 - u) ** 2]; }), LINE, 3);
      line(g, [[cx, yb], [W * 0.95, yb]], LINE, 3); dimV(g, cx + R + 18, yb, yb - 2 * R, `2R`, GIV, fs); line(g, [[cx, yb - R], [cx + R * 0.7, yb - R - R * 0.7]], GIV, 1.2); label(g, `R = ${nf(P.R)} m`, cx + R * 0.2, yb - R * 1.15, GIV, fs);
      dimV(g, W * 0.07, yb, yb - h, ask("h"), ASK, fs); poly(g, [[W * 0.12 - 12, yb - h - 4], [W * 0.12 + 12, yb - h - 4], [W * 0.12 + 10, yb - h - 14], [W * 0.12 - 10, yb - h - 14]], "rgba(255,179,64,.6)");
      label(g, "no friction; the car must stay on the track at the top", W * 0.55, H * 0.08, GIV, fs - 1); },
    draw(g, W, H, t, P) { const fs = fsz(W), yb = H * 0.9, s = Math.min(H * 0.8 / Math.max(P.h, 2.2 * P.R), W * 0.3 / P.R), R = P.R * s, cx = W * 0.64, x0 = Math.max(W * 0.06, cx - R - P.h * s * 1.1);
      bg(g, W, H); g.fillStyle = "#1d2a18"; g.fillRect(0, yb, W, H - yb);
      // the path: a hill y(u) = h(1-u)^2 down to the loop, the loop, then the run-out (metres, y up)
      const pts = []; const xm = (cx - x0) / s; for (let i = 0; i <= 60; i++) { const u = i / 60; pts.push([x0 / s + xm * u, P.h * (1 - u) ** 2, 0]); }
      for (let i = 1; i <= 120; i++) { const ph = i / 120 * 2 * PI; pts.push([cx / s + P.R * Math.sin(ph), P.R * (1 - Math.cos(ph)), ph]); }
      for (let i = 1; i <= 20; i++) pts.push([cx / s + i / 20 * (W / s - cx / s), 0, 0]);
      g.strokeStyle = "#9aa7b3"; g.lineWidth = 4; g.beginPath(); pts.forEach(([x, y], i) => { const X = x * s, Y = yb - y * s; if (i) g.lineTo(X, Y); else g.moveTo(X, Y); }); g.stroke();
      // march along the track with v = sqrt(2 g (h - y)); leave the loop where v^2/R + g cos(phi) < 0
      let tt = 0, fail = null, path = [[pts[0][0], pts[0][1], 0]]; for (let i = 1; i < pts.length; i++) { const [x, y, ph] = pts[i], v = Math.sqrt(Math.max(1e-4, 2 * G * (P.h - y))), ds = Math.hypot(x - pts[i - 1][0], y - pts[i - 1][1]);
        if (ph > 0 && ph < 2 * PI && (v * v / P.R + G * Math.cos(ph) < 0 || P.h - y < 1e-3)) { fail = { x: pts[i - 1][0], y: pts[i - 1][1], ph: pts[i - 1][2], v: Math.sqrt(Math.max(0, 2 * G * (P.h - pts[i - 1][1]))) }; break; }
        tt += ds / Math.max(v, 0.3); path.push([x, y, tt]); }
      let tEnd = tt; if (fail) tEnd += 1.6; const ts = 1.3, per = tEnd / ts + 1, tau = Math.min((t % per) * ts, tEnd);
      let X, Y; if (!fail || tau <= tt) { let k = path.findIndex((p) => p[2] >= tau); if (k < 0) k = path.length - 1; [X, Y] = path[k]; }
      else { const d = tau - tt, vx = fail.v * Math.cos(fail.ph), vy = fail.v * Math.sin(fail.ph); X = fail.x + vx * d; Y = Math.max(0, fail.y + vy * d - 0.5 * G * d * d); }
      circ(g, X * s, yb - Y * s - 7, 8, fail && tau > tt ? C.hot : C.warm);
      line(g, [[x0 - 10, yb - 2.5 * P.R * s], [cx - R, yb - 2.5 * P.R * s]], "rgba(61,220,132,.6)", 1.5, [6, 4]); label(g, `lowest start ${qz(P, "h = " + nf(2.5 * P.R, 3) + " m")}`, x0 + 6, yb - 2.5 * P.R * s - 12, C.good, fs - 1, "left");
      label(g, `start h = ${nf(P.h)} m`, x0 + 6, yb - P.h * s - 14, C.warm, fs - 1, "left");
      label(g, fail ? "too low: the car falls off the loop" : "it makes it round the loop", W * 0.62, H * 0.06, fail ? C.hot : C.good, fs); },
    readout: (P) => roTex(P, T`h_{min} = 2R + \frac{v_{top}^2}{2g} = 2R + \frac{R}{2} = 2.5 \times ${fmt(P.R)}`, fmt(2.5 * P.R, 1), T`\mathrm{m}`) };

  /* ================================================================ lift */
  V["d-hs-lift"] = {
    params: [par("m", "Your mass m", "kg", 60, 20, 120, 1), par("a", "Acceleration of the lift a", "m/s²", 1.5, 0.2, 4, 0.1)],
    ans: (P) => P.m * (G + P.a) / G,
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), x0 = W * 0.3, x1 = W * 0.62, y0 = H * 0.12, y1 = H * 0.88;
      poly(g, [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], "rgba(214,230,255,.06)", LINE, 2.5); line(g, [[(x0 + x1) / 2, 0], [(x0 + x1) / 2, y0]], LINE, 2);
      const sx = (x0 + x1) / 2, sy = y1 - 8; poly(g, [[sx - 30, sy], [sx + 30, sy], [sx + 30, sy - 8], [sx - 30, sy - 8]], "rgba(159,211,255,.4)", LINE, 1.5);
      circ(g, sx, sy - 8 - H * 0.42, H * 0.045, null, LINE, 2); line(g, [[sx, sy - 8 - H * 0.37], [sx, sy - 8 - H * 0.17]], LINE, 2.5); line(g, [[sx, sy - 8 - H * 0.17], [sx - 12, sy - 8]], LINE, 2.5); line(g, [[sx, sy - 8 - H * 0.17], [sx + 12, sy - 8]], LINE, 2.5); line(g, [[sx - 22, sy - 8 - H * 0.3], [sx + 22, sy - 8 - H * 0.3]], LINE, 2.5);
      force(g, x1 + W * 0.08, H * 0.6, x1 + W * 0.08, H * 0.3, null, GIV); label(g, `a = ${nf(P.a)} m/s² up`, x1 + W * 0.1, H * 0.22, GIV, fs, "left");
      label(g, `m = ${nf(P.m)} kg`, x0 - 10, H * 0.45, GIV, fs, "right"); label(g, "the scales read ? kg", sx, y1 + H * 0.06, ASK, fs); },
    draw(g, W, H, t, P) { const fs = fsz(W), per = 9, tau = t % per, ph = tau < 2 ? 0 : tau < 5 ? 1 : tau < 7 ? 2 : 3, acc = [P.a, 0, -P.a, 0][ph];
      const v = ph === 0 ? P.a * tau : ph === 1 ? 2 * P.a : ph === 2 ? 2 * P.a - P.a * (tau - 5) : 0;
      const z = tau < 2 ? 0.5 * P.a * tau * tau : tau < 5 ? 2 * P.a + 2 * P.a * (tau - 2) : tau < 7 ? 8 * P.a + 2 * P.a * (tau - 5) - 0.5 * P.a * (tau - 5) ** 2 : 10 * P.a;
      bg(g, W, H); const sx0 = W * 0.06, sx1 = W * 0.36, sh = H * 0.9, zmax = 10 * 4, py = H * 0.95 - (H * 0.6) * z / zmax, ch = H * 0.3;
      g.fillStyle = "#121a2a"; g.fillRect(sx0, H * 0.02, sx1 - sx0, sh); for (let k = 0; k < 8; k++) txt(g, `floor ${k}`, sx1 + 6, H * 0.95 - k * H * 0.12, C.dim, 9, "left");
      g.strokeStyle = "#556"; g.lineWidth = 1; g.beginPath(); g.moveTo((sx0 + sx1) / 2, 0); g.lineTo((sx0 + sx1) / 2, py - ch); g.stroke();
      g.fillStyle = "#3a4a66"; g.fillRect(sx0 + 6, py - ch, sx1 - sx0 - 12, ch); const cxp = (sx0 + sx1) / 2; g.fillStyle = "#7fe7ff"; g.fillRect(cxp - 16, py - 6, 32, 5);
      const pr = ch * 0.11; circ(g, cxp, py - ch * 0.78, pr, "#ffcf9e"); g.fillStyle = "#ff8f5a"; g.fillRect(cxp - pr, py - ch * 0.66, 2 * pr, ch * 0.38); g.fillStyle = "#334"; g.fillRect(cxp - pr * 0.9, py - ch * 0.28, pr * 0.7, ch * 0.22); g.fillRect(cxp + pr * 0.2, py - ch * 0.28, pr * 0.7, ch * 0.22);
      const N = P.m * (G + acc), rd = N / G; const bx = W * 0.62, by = H * 0.5, k = H * 0.3 / (P.m * (G + 4));
      arrow(g, bx, by, bx, by - N * k, C.good, 3); arrow(g, bx + 16, by, bx + 16, by + P.m * G * k, C.warm, 3); circ(g, bx + 8, by, 6, "#fff");
      label(g, `scales push N = ${nf(N, 3)} N`, bx + 12, by - N * k, C.good, fs - 1, "left"); label(g, `weight mg = ${nf(P.m * G, 3)} N`, bx + 26, by + P.m * G * k, C.warm, fs - 1, "left");
      const lab = ["speeding up", "steady speed", "slowing down", "stopped"][ph];
      label(g, `${lab}: a = ${nf(acc, 2)} m/s², v = ${nf(v, 2)} m/s`, W * 0.66, H * 0.08, C.ice, fs);
      label(g, ph === 0 ? shown(P, "scales", nf(rd, 4), "kg") : `scales: ${nf(rd, 4)} kg`, W * 0.66, H * 0.92, ph === 0 ? C.warm : C.ink, fs + 1); },
    readout: (P) => roTex(P, T`m_{read} = \frac{m(g + a)}{g} = \frac{${fmt(P.m)} \times (9.81 + ${fmt(P.a)})}{9.81}`, fmt(P.m * (G + P.a) / G, 2), T`\mathrm{kg}`) };

  /* ================================================================ rolling paint tin */
  V["d-uni-paintcan"] = {
    params: [par("h", "Height of the plank h", "m", 2, 0.3, 5, 0.1), par("k", "Mass spread k = I/(m r²): ½ = solid", "", 0.5, 0, 1, 0.05)],
    ans: (P) => Math.sqrt(2 * G * P.h / (1 + P.k)),
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), xA = W * 0.12, yA = H * 0.2, xB = W * 0.8, yB = H * 0.82, r = H * 0.07, a = Math.atan2(yB - yA, xB - xA);
      poly(g, [[xA, yA], [xB, yB], [xA, yB]], "rgba(214,230,255,.06)", LINE, 2.5); ground(g, W * 0.04, W * 0.96, yB, 10);
      const cx = xA + W * 0.08 + Math.sin(a) * r, cy = yA + W * 0.08 * Math.tan(a) - Math.cos(a) * r; circ(g, cx, cy, r, "rgba(214,230,255,.2)", LINE, 2); circ(g, cx, cy, r * 0.75, null, LINE, 1);
      curlArrow(g, cx, cy, r * 1.4, -2.2, -0.6, GIV); dimV(g, xA - 16, yB, yA, `h = ${nf(P.h)} m`, GIV, fs, true);
      label(g, "rolls without slipping, from rest", W * 0.55, H * 0.12, GIV, fs); label(g, `I = ${P.k === 0.5 ? "½" : nf(P.k)} m r²`, cx + r * 2, cy - r, GIV, fs, "left");
      force(g, xB - W * 0.12, yB - 20, xB - W * 0.02, yB - 20, null, ASK); label(g, ask("v"), xB - W * 0.07, yB - 40, ASK, fs); },
    draw(g, W, H, t, P) { const fs = fsz(W), xA = W * 0.06, yA = H * 0.16, xB = W * 0.66, yB = H * 0.72, Lpx = Math.hypot(xB - xA, yB - yA), a = Math.atan2(yB - yA, xB - xA);
      const Lm = P.h / Math.sin(a), ac = G * Math.sin(a) / (1 + P.k), as = G * Math.sin(a), tR = Math.sqrt(2 * Lm / ac), per = tR + 1.5, tau = Math.min(t % per, tR), r = H * 0.055;
      bg(g, W, H); for (const dy of [0, H * 0.16]) { line(g, [[xA, yA + dy], [xB, yB + dy]], "#c9a26b", 5); line(g, [[xA, yA + dy], [xA, yB + H * 0.2]], "#556", 3); } line(g, [[0, yB + H * 0.2], [W * 0.7, yB + H * 0.2]], "#556", 2);
      const pos = (s, dy) => { const f = Math.min(1, s / Lm); return [xA + (xB - xA) * f + Math.sin(a) * r, yA + dy + (yB - yA) * f - Math.cos(a) * r]; };
      const sR = 0.5 * ac * tau * tau, sS = Math.min(Lm, 0.5 * as * tau * tau), [cx, cy] = pos(sR, 0), [bx, by] = pos(sS, H * 0.16);
      circ(g, cx, cy, r, "#5b6f8a", "#cfd8e3", 2); const rot = sR / Lm * Lpx / r; for (let k = 0; k < 3; k++) line(g, [[cx, cy], [cx + r * Math.cos(rot + k * 2.1), cy + r * Math.sin(rot + k * 2.1)]], "#ffcf4a", 2);
      g.save(); g.translate(bx, by); g.rotate(a); g.fillStyle = "#8b6d4a"; g.fillRect(-r, -r, 2 * r, 2 * r); g.restore();
      label(g, "rolling tin", xA + 6, yA - 12, C.ink, fs - 1, "left"); label(g, "frictionless sliding block (for comparison)", xA + 6, yA + H * 0.16 - 12, C.dim, fs - 1, "left");
      const vR = ac * tau, vT = Math.sqrt(2 * G * P.h / (1 + P.k)), KE = 0.5 * vR * vR, RE = P.k * KE, PE = G * P.h, bxs = W * 0.74, bw = W * 0.06, bh = H * 0.55, by0 = H * 0.8;
      const bars = [[PE - KE - RE, C.cold, "height"], [KE, C.warm, "moving"], [RE, C.good, "spinning"]]; let yy = by0;
      for (const [e, col] of bars) { const hgt = bh * Math.max(0, e) / PE; g.fillStyle = col; g.fillRect(bxs, yy - hgt, bw, hgt); yy -= hgt; }
      bars.forEach(([, col, nm], i) => label(g, nm, bxs + bw + 8, by0 - bh + i * 18, col, fs - 2, "left")); label(g, "energy per kg", bxs + bw / 2, by0 - bh - 14, C.dim, fs - 2);
      label(g, `at the bottom: tin ${qz(P, nf(vT, 4))} m/s, block ${nf(Math.sqrt(2 * G * P.h), 4)} m/s`, W * 0.38, H * 0.95, C.warm, fs); },
    readout: (P) => roTex(P, T`v = \sqrt{\frac{2 g h}{1 + k}} = \sqrt{\frac{2 \times 9.81 \times ${fmt(P.h)}}{1 + ${fmt(P.k)}}}`, fmt(Math.sqrt(2 * G * P.h / (1 + P.k)), 3), T`\mathrm{m/s}`) };

  /* ================================================================ flywheel */
  V["d-uni-flywheel"] = {
    params: [par("m", "Disc mass m", "kg", 5, 1, 20, 0.5), par("r", "Disc radius r", "m", 0.2, 0.05, 0.4, 0.01), par("n", "Spin speed n", "rpm", 30000, 1000, 60000, 500)],
    ans: (P) => 0.25 * P.m * P.r * P.r * (P.n * 2 * PI / 60) ** 2 / 1000,
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), cx = W * 0.4, cy = H * 0.52, R = Math.min(H * 0.36, W * 0.22);
      circ(g, cx, cy, R, "rgba(214,230,255,.1)", LINE, 3); circ(g, cx, cy, R * 0.12, "rgba(214,230,255,.3)", LINE, 2); line(g, [[cx, cy], [cx + R * 0.71, cy - R * 0.71]], GIV, 1.5);
      label(g, `r = ${nf(P.r)} m`, cx + R * 0.5, cy - R * 0.2, GIV, fs, "left"); curlArrow(g, cx, cy, R * 1.15, -2.6, -1.2, GIV); label(g, `n = ${nf(P.n)} rpm`, cx - R * 0.6, cy - R * 1.2, GIV, fs);
      label(g, `uniform solid disc, m = ${nf(P.m)} kg`, cx, cy + R + 20, GIV, fs); label(g, ask("E") + " (kJ)", W * 0.82, H * 0.5, ASK, fs + 1); },
    draw(g, W, H, t, P) { const fs = fsz(W), w = P.n * 2 * PI / 60, E = 0.25 * P.m * P.r * P.r * w * w, vc = Math.sqrt(2 * E / 1500) * 3.6, cx = W * 0.3, cy = H * 0.5, R = Math.min(H * 0.34, W * 0.2) * (0.5 + 0.5 * P.r / 0.4);
      bg(g, W, H); circ(g, cx, cy, R * 1.12, "#0f1522", "#556", 3); txt(g, "vacuum housing", cx, cy + R * 1.12 + 14, C.dim, 10);
      const ang = t * 2 * PI * 0.37; for (let k = 0; k < 12; k++) { g.fillStyle = k % 2 ? "#2d3b52" : "#45597a"; g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, R, ang + k * PI / 6, ang + (k + 1) * PI / 6); g.fill(); }
      for (let k = 0; k < 18; k++) { const a = ang + k * 0.35; g.strokeStyle = `rgba(127,231,255,${0.4 - k * 0.02})`; g.lineWidth = 3; g.beginPath(); g.arc(cx, cy, R * 0.98, a, a + 0.25); g.stroke(); }
      circ(g, cx, cy, R * 0.12, "#9aa7b3"); txt(g, "(drawn slowed down)", cx, cy - R * 1.12 - 12, C.dim, 10);
      const gx = W * 0.6, gw = W * 0.34, gy = H * 0.35, f = Math.min(1, E / 2.5e6);
      g.fillStyle = "rgba(255,255,255,.1)"; g.fillRect(gx, gy, gw, 22); g.fillStyle = C.warm; g.fillRect(gx, gy, gw * f, 22); txt(g, "0", gx, gy + 34, C.dim, 10); txt(g, "2.5 MJ", gx + gw, gy + 34, C.dim, 10);
      label(g, shown(P, "E", nf(E / 1000, 4), "kJ"), gx + gw / 2, gy - 18, C.warm, fs + 1);
      label(g, `rim speed ${nf(w * P.r, 3)} m/s, ω = ${nf(w, 4)} rad/s`, gx + gw / 2, H * 0.62, C.ice, fs - 1); label(g, `same energy as a 1.5 t car at ${qz(P, nf(vc, 3))} km/h`, gx + gw / 2, H * 0.74, C.dim, fs - 1); },
    readout: (P) => { const w = P.n * 2 * PI / 60; return roTex(P, T`E = \tfrac12 \cdot \tfrac12 m r^2 \cdot \omega^2 = \tfrac14 \times ${fmt(P.m)} \times ${fmt(P.r)}^2 \times ${fmt(w, 0)}^2`, fmt(0.25 * P.m * P.r * P.r * w * w / 1000, 1), T`\mathrm{kJ}`); } };

  /* ================================================================ free throw */
  const throwV = (x, dy, th) => { const c = Math.cos(th), d = x * Math.tan(th) - dy; return d > 0 ? Math.sqrt(G * x * x / (2 * c * c * d)) : NaN; };
  V["d-uni-freethrow"] = {
    params: [par("x", "Distance to the rim x", "m", 4.19, 2, 7, 0.01), par("dy", "Rim above the release Δy", "m", 1.05, 0.3, 1.8, 0.01), par("th", "Launch angle θ", "°", 50, 35, 70, 1)],
    ans: (P) => throwV(P.x, P.dy, P.th * D2R),
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), yb = H * 0.88, s = Math.min(W * 0.75 / P.x, H * 0.6 / 3.2), x0 = W * 0.1, yr = yb - 2 * s;
      ground(g, W * 0.03, W * 0.97, yb, 10); circ(g, x0, yr, 6, LINE); force(g, x0, yr, x0 + 60 * Math.cos(P.th * D2R), yr - 60 * Math.sin(P.th * D2R), null, ASK); label(g, ask("v₀"), x0 + 70, yr - 70, ASK, fs);
      g.strokeStyle = GIV; g.lineWidth = 1; g.beginPath(); g.arc(x0, yr, 34, -P.th * D2R, 0); g.stroke(); label(g, `θ = ${nf(P.th)}°`, x0 + 48, yr - 12, GIV, fs - 1, "left");
      const xh = x0 + P.x * s, yh = yr - P.dy * s; line(g, [[xh, yh], [xh + 30, yh]], C.hot, 3); line(g, [[xh + 30, yh - 50], [xh + 30, yb]], LINE, 3); line(g, [[xh + 30, yh - 60], [xh + 30, yh - 10]], LINE, 6);
      dimH(g, x0, xh + 15, yb - 18, `x = ${nf(P.x)} m`, GIV, fs); dimV(g, xh - 18, yr, yh, `Δy = ${nf(P.dy)} m`, GIV, fs, true); line(g, [[x0, yr], [xh, yr]], "rgba(159,211,255,.4)", 1, [4, 4]); },
    draw(g, W, H, t, P) { const fs = fsz(W), th = P.th * D2R, v0 = throwV(P.x, P.dy, th), yb = H * 0.9, s = Math.min(W * 0.72 / P.x, H * 0.62 / 4), x0 = W * 0.1, yr = yb - 2 * s;
      bg(g, W, H); g.fillStyle = "#6b4a2b"; g.fillRect(0, yb, W, H - yb); const xh = x0 + P.x * s, yh = yr - P.dy * s;
      g.fillStyle = "rgba(255,255,255,.85)"; g.fillRect(xh + 0.38 * s, yh - 0.9 * s, 4, 1.05 * s); line(g, [[xh + 0.4 * s, yh - 0.1 * s], [xh + 0.42 * s, yb]], "#556", 5); line(g, [[xh - 0.23 * s, yh], [xh + 0.23 * s, yh]], C.hot, 4);
      for (let k = 0; k < 6; k++) line(g, [[xh - 0.23 * s + k * 0.09 * s, yh], [xh - 0.15 * s + k * 0.06 * s, yh + 0.4 * s]], "rgba(255,255,255,.5)", 1);
      circ(g, x0 - 0.1 * s, yr + 0.2 * s, 0.12 * s, "#ffcf9e"); line(g, [[x0 - 0.1 * s, yr + 0.32 * s], [x0 - 0.1 * s, yb - 0.9 * s]], "#3a7bd5", 0.18 * s); line(g, [[x0 - 0.1 * s, yb - 0.9 * s], [x0 - 0.1 * s, yb]], "#223", 0.14 * s);
      if (!isFinite(v0)) { label(g, "too flat: the ball can't reach the rim at this angle", W * 0.5, H * 0.1, C.hot, fs); return; }
      const path = (v, col, dash) => { const pts = []; for (let i = 0; i <= 60; i++) { const X = P.x * 1.15 * i / 60, Y = X * Math.tan(th) - G * X * X / (2 * v * v * Math.cos(th) ** 2); if (yr - Y * s > yb) break; pts.push([x0 + X * s, yr - Y * s]); } line(g, pts, col, 1.5, dash); };
      path(v0 * 0.98, "rgba(255,90,54,.5)", [4, 4]); path(v0 * 1.02, "rgba(255,90,54,.5)", [4, 4]); path(v0, "rgba(255,179,64,.5)", [2, 4]);
      const tf = P.x / (v0 * Math.cos(th)), per = tf / 1 + 1, tau = Math.min(t % per, tf * 1.05), X = v0 * Math.cos(th) * tau, Y = v0 * Math.sin(th) * tau - 0.5 * G * tau * tau;
      circ(g, x0 + X * s, yr - Y * s, 0.12 * s, "#e8762b", "#3a1a00", 1.5);
      label(g, shown(P, "v₀", nf(v0, 4), "m/s") + ` at θ = ${nf(P.th)}°`, W * 0.45, H * 0.08, C.warm, fs + 1); label(g, "dashed: 2 % slower / faster misses", W * 0.45, H * 0.17, C.dim, fs - 2); },
    readout: (P) => roTex(P, T`v_0 = \sqrt{\frac{g x^2}{2\cos^2\theta\,(x\tan\theta - \Delta y)}} = \sqrt{\frac{9.81 \times ${fmt(P.x)}^2}{2\cos^2 ${fmt(P.th)}^\circ\,(${fmt(P.x)}\tan ${fmt(P.th)}^\circ - ${fmt(P.dy)})}}`, fmt(throwV(P.x, P.dy, P.th * D2R), 3), T`\mathrm{m/s}`) };

  /* ================================================================ suspension */
  const spring = (g, x, y0, y1, w, n, col) => { const pts = [[x, y0]]; for (let i = 1; i < 2 * n; i++) pts.push([x + (i % 2 ? w : -w), y0 + (y1 - y0) * i / (2 * n)]); pts.push([x, y1]); line(g, pts, col, 2); };
  V["d-uni-suspension"] = {
    params: [par("m", "Mass on one corner m", "kg", 350, 150, 800, 10), par("k", "Spring stiffness k", "kN/m", 30, 10, 100, 1), par("z", "Damping (for the view) ζ", "", 0.15, 0, 0.6, 0.01)],
    ans: (P) => Math.sqrt(P.k * 1000 / P.m) / (2 * PI),
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), cx = W * 0.4, yb = H * 0.86;
      ground(g, W * 0.1, W * 0.7, yb, 10); circ(g, cx, yb - H * 0.1, H * 0.1, null, LINE, 2.5); poly(g, [[cx - W * 0.18, H * 0.12], [cx + W * 0.18, H * 0.12], [cx + W * 0.18, H * 0.34], [cx - W * 0.18, H * 0.34]], "rgba(214,230,255,.12)", LINE, 2);
      spring(g, cx - 18, H * 0.34, yb - H * 0.2, 12, 6, LINE); line(g, [[cx + 22, H * 0.34], [cx + 22, H * 0.5]], LINE, 2); poly(g, [[cx + 14, H * 0.5], [cx + 30, H * 0.5], [cx + 30, H * 0.64], [cx + 14, H * 0.64]], null, LINE, 1.5); line(g, [[cx + 22, H * 0.64], [cx + 22, yb - H * 0.2]], LINE, 2);
      line(g, [[cx - 30, yb - H * 0.2], [cx + 34, yb - H * 0.2]], LINE, 2.5); label(g, `m = ${nf(P.m)} kg`, cx, H * 0.23, GIV, fs); label(g, `k = ${nf(P.k)} kN/m`, cx - 40, H * 0.55, GIV, fs, "right"); label(g, "damper (ignore)", cx + 40, H * 0.57, GIV, fs - 2, "left");
      label(g, ask("f") + " (bounces per second)", W * 0.78, H * 0.3, ASK, fs); },
    draw(g, W, H, t, P) { const fs = fsz(W), wn = Math.sqrt(P.k * 1000 / P.m), f = wn / (2 * PI), wd = wn * Math.sqrt(Math.max(1e-3, 1 - P.z * P.z)), per = 5, tau = t % per;
      const y = (q) => (q < 0 ? 0 : Math.exp(-P.z * wn * q) * Math.cos(wd * q)), A = H * 0.08, cx = W * 0.25, yb = H * 0.86, yw = yb - H * 0.1 - (tau < 0.15 ? Math.sin(tau / 0.15 * PI) * H * 0.04 : 0), yc = H * 0.26 - A * y(tau - 0.15) * (tau > 0.15 ? 1 : 0);
      bg(g, W, H); g.fillStyle = "#2b2f36"; g.fillRect(0, yb, W * 0.5, H - yb); const bump = W * 0.5 * (1 - tau / per * 4); if (bump > -40) poly(g, [[cx + bump - 30, yb], [cx + bump, yb - H * 0.04], [cx + bump + 30, yb]], "#555");
      circ(g, cx, yw, H * 0.1, "#15181d", "#666", 3); g.fillStyle = "#c73a3a"; g.fillRect(cx - W * 0.15, yc - H * 0.1, W * 0.3, H * 0.12);
      spring(g, cx - 12, yc + H * 0.02, yw - H * 0.02, 10, 6, C.warm); line(g, [[cx + 18, yc + H * 0.02], [cx + 18, (yc + yw) / 2]], "#9aa7b3", 4); line(g, [[cx + 18, (yc + yw) / 2 - 6], [cx + 18, yw - H * 0.02]], "#556", 7);
      graph(g, W * 0.55, H * 0.2, W * 0.42, H * 0.36, (q) => y(q - 0.15) * (q > 0.15 ? 1 : 0), 0, per, tau, C.warm, "body bounce after the bump");
      label(g, shown(P, "f", nf(f, 4), "Hz") + ` (period ${qz(P, nf(1 / f, 3))} s)`, W * 0.76, H * 0.72, C.warm, fs); label(g, `m = ${nf(P.m)} kg, k = ${nf(P.k)} kN/m`, W * 0.76, H * 0.84, C.ice, fs - 1); },
    readout: (P) => roTex(P, T`f = \frac{1}{2\pi}\sqrt{\frac{k}{m}} = \frac{1}{2\pi}\sqrt{\frac{${fmt(P.k * 1000)}}{${fmt(P.m)}}}`, fmt(Math.sqrt(P.k * 1000 / P.m) / (2 * PI), 3), T`\mathrm{Hz}`) };

  FS.probVizRegister();
})(FS);
