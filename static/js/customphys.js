/* Copyright (c) 2026 Ryan Liu. All rights reserved. Multiphysics Studio Student - proprietary; see LICENSE.md.
   Copying, redistributing or reselling this file or the app is prohibited without written permission. */
/* customphys.js - more physics objects for teachers' own animations (customanim.js), in three sets:
     Foundations: block on a ramp with friction, two carts colliding, circular motion, lever, wheel rolling down a slope.
     Statics & materials: roof truss, simply supported beam with shear and moment diagrams, shaft in torsion, Mohr's circle.
     Thermal-fluids: gas under a piston on a P-v diagram; Otto, Brayton and Rankine cycles on P-v and T-s; a heated bar;
     pipe flow with friction and fitting losses.
   Each object: { name, set, v: [key, label, unit, default, min, max, step, "st" for a start condition], pos, box, draw(c),
   ro(v) LaTeX readout, st(v, t) its state at time t, ser (live-graph quantities), en (energy bars), out (answers) }. */
var FS = (typeof FS !== "undefined") ? FS : (typeof require !== "undefined" ? require("./customanim.js") : {});
(function () {
  "use strict";
  const X = FS._cax, PH = X.PH, nf = X.nf, tf = X.tf, D2R = X.D2R, T = String.raw, AC = FS.CUSTOM_AC, EC = FS.CUSTOM_EC, G0 = 9.81;
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const ground = "#2a3346", edge = "#4a5872";
  // temperature colours: cool blue to hot red (q = 0…1)
  const heat = (q) => { q = clamp(q, 0, 1); const r = Math.round(40 + 215 * Math.min(1, q * 1.6)), gg = Math.round(90 + 120 * Math.sin(Math.PI * q)), b = Math.round(255 - 215 * Math.min(1, q * 1.4)); return `rgb(${r},${gg},${b})`; };
  const hatch = (g, x, y, w, h) => { g.save(); g.fillStyle = ground; g.fillRect(x, y, w, h); g.strokeStyle = edge; g.lineWidth = 1; g.beginPath(); g.rect(x, y, w, h); g.clip(); for (let q = -h; q < w + h; q += 7) { g.moveTo(x + q, y + h); g.lineTo(x + q + h, y); } g.stroke(); g.restore(); };
  const pinSup = (g, x, y, r, roller) => { g.fillStyle = "#9aa7b3"; g.beginPath(); g.moveTo(x, y); g.lineTo(x - r, y + r * 1.5); g.lineTo(x + r, y + r * 1.5); g.closePath(); g.fill();
    if (roller) { g.fillStyle = "#cfd8e3"; for (const d of [-0.55, 0.55]) { g.beginPath(); g.arc(x + d * r, y + r * 1.5 + r * 0.32, r * 0.3, 0, 7); g.fill(); } }
    hatch(g, x - r * 1.4, y + r * (roller ? 2.15 : 1.5), r * 2.8, r * 0.6); };
  const curveArrow = (g, x, y, r, a0, a1, col) => { g.strokeStyle = g.fillStyle = col; g.lineWidth = 2.5; g.beginPath(); g.arc(x, y, r, a0, a1, a1 < a0); g.stroke();
    const e = a1, d = a1 < a0 ? -1 : 1, tx = -Math.sin(e) * d, ty = Math.cos(e) * d, px = x + r * Math.cos(e), py = y + r * Math.sin(e), hd = 9;
    g.beginPath(); g.moveTo(px + tx * hd * 0.6, py + ty * hd * 0.6); g.lineTo(px - tx * hd * 0.5 + Math.cos(e) * hd * 0.6, py - ty * hd * 0.5 + Math.sin(e) * hd * 0.6); g.lineTo(px - tx * hd * 0.5 - Math.cos(e) * hd * 0.6, py - ty * hd * 0.5 - Math.sin(e) * hd * 0.6); g.closePath(); g.fill(); };
  const add = (k, o) => { PH[k] = o; };

  /* ============================================================ Foundations */
  // a slope: length L at angle θ, the top on the left; returns screen points and the scale (pixels per metre)
  const slope = (c, L, th) => { const s = c.s || Math.min(7 * c.u / Math.max(1e-6, L * Math.cos(th)), 4.2 * c.u / Math.max(1e-6, L * Math.sin(th)), 2.4 * c.u);
    const top = [c.X0, c.Y0 - L * Math.sin(th) * s], foot = [c.X0 + L * Math.cos(th) * s, c.Y0];
    c.g.fillStyle = ground; c.g.strokeStyle = edge; c.g.lineWidth = 2; c.g.beginPath(); c.g.moveTo(c.X0, c.Y0); c.g.lineTo(top[0], top[1]); c.g.lineTo(foot[0], foot[1]); c.g.closePath(); c.g.fill(); c.g.stroke();
    c.g.fillStyle = ground; c.g.fillRect(c.X0 - 0.3 * c.u, c.Y0, foot[0] - c.X0 + 1.6 * c.u, 5);
    const ra = 0.9 * c.u; c.g.strokeStyle = "rgba(255,255,255,.55)"; c.g.lineWidth = 1.5; c.g.beginPath(); c.g.arc(foot[0], foot[1], ra, Math.PI, Math.PI + th); c.g.stroke();
    c.text(c.g, `${nf(th / D2R)}°`, foot[0] - ra - 1.5 * c.u, foot[1] - 0.25 * c.u - c.fs * 0.3, "#e9eef6", c.fs, "right");
    return { s, top, dir: [Math.cos(th), Math.sin(th)], nrm: [Math.sin(th), -Math.cos(th)] }; };
  // motion down a slope from rest or v0 with acceleration a, length L: time to the bottom (or to stop), looping
  const slide = (L, a, v0) => { let tEnd, dEnd;
    if (Math.abs(a) < 1e-9) { tEnd = v0 > 1e-9 ? L / v0 : Infinity; dEnd = v0 > 1e-9 ? L : 0; }
    else if (a > 0) { tEnd = (-v0 + Math.sqrt(v0 * v0 + 2 * a * L)) / a; dEnd = L; }
    else { const ds = v0 * v0 / (-2 * a); if (ds >= L) { tEnd = (-v0 + Math.sqrt(v0 * v0 + 2 * a * L)) / a; dEnd = L; } else { tEnd = v0 / -a; dEnd = ds; } }
    return { tEnd, dEnd, per: isFinite(tEnd) ? tEnd + 1 : Infinity }; };
  const slideAt = (L, a, v0, t) => { const m = slide(L, a, v0); if (!isFinite(m.tEnd)) return { d: 0, sp: 0, m }; const q = Math.min(t % m.per, m.tEnd); return { d: Math.min(L, v0 * q + 0.5 * a * q * q), sp: Math.max(0, v0 + a * q), m }; };

  const rampA = (v) => { const th = v.ang * D2R, a = v.g * (Math.sin(th) - v.mu * Math.cos(th)); return (v.v0 || 0) <= 1e-9 && a <= 0 ? 0 : a; };   // (friction holds it when it starts at rest)
  add("ramp", { name: "Block on a ramp", set: "found", s: 0, pos: [1.5, 7.5], box: [0, -4.5, 7.5, 0.4],
    v: [["m", "Mass m", "kg", 2, 0.1, 50, 0.1], ["ang", "Slope angle θ", "°", 30, 1, 80, 1], ["mu", "Friction μ", "", 0.2, 0, 1.5, 0.01], ["L", "Ramp length L", "m", 3, 0.5, 20, 0.1], ["g", "Gravity g", "m/s²", 9.81, 1, 25, 0.01], ["v0", "Start speed (down the ramp)", "m/s", 0, 0, 10, 0.1, "st"]],
    st: (v, t) => { const th = v.ang * D2R, a = rampA(v), q = slideAt(v.L, a, v.v0 || 0, t); return { d: q.d, sp: q.sp, KE: 0.5 * v.m * q.sp * q.sp, PE: v.m * v.g * (v.L - q.d) * Math.sin(th), H: v.mu * v.m * v.g * Math.cos(th) * q.d }; },
    ser: [["d", "Distance down the ramp", "m"], ["sp", "Speed v", "m/s"], ["KE", "Kinetic energy", "J"]],
    en: [["PE", "PE", EC.PE], ["KE", "KE", EC.KE], ["H", "Heat", EC.H]],
    out: [["a", "Acceleration down the ramp", "m/s²", rampA], ["tb", "Time to the bottom", "s", (v) => { const m = slide(v.L, rampA(v), v.v0 || 0); return m.dEnd >= v.L - 1e-9 ? m.tEnd : NaN; }],
      ["vb", "Speed at the bottom", "m/s", (v) => { const a = rampA(v), q = (v.v0 || 0) ** 2 + 2 * a * v.L; return q >= 0 ? Math.sqrt(q) : 0; }], ["N", "Normal force N", "N", (v) => v.m * v.g * Math.cos(v.ang * D2R)],
      ["Ff", "Friction force", "N", (v) => { const th = v.ang * D2R; return rampA(v) === 0 && !(v.v0 > 0) ? v.m * v.g * Math.sin(th) : v.mu * v.m * v.g * Math.cos(th); }]],
    ro: (v) => { const th = v.ang * D2R, a = rampA(v); return a === 0 && !(v.v0 > 0) ? T`\tan\theta = ${tf(Math.tan(th))} \le \mu = ${tf(v.mu)}\text{: friction holds the block}` : T`a = g(\sin\theta - \mu\cos\theta) = ${tf(a)}\ \mathrm{m/s^2}, \quad v_\text{bottom} = \sqrt{v_0^2 + 2aL} = ${tf(Math.sqrt(Math.max(0, (v.v0 || 0) ** 2 + 2 * a * v.L)))}\ \mathrm{m/s}`; },
    draw: (c) => { const { g, v, u, fs } = c, th = v.ang * D2R, sl = slope(c, v.L, th), q = PH.ramp.st(v, c.t), a = rampA(v), bw = 0.55 * u * clamp(Math.cbrt(v.m / 2), 0.6, 1.8), bh = bw * 0.7;
      const pd = clamp(q.d * sl.s, 0, Math.max(0, v.L * sl.s - bw)), px = sl.top[0] + sl.dir[0] * pd, py = sl.top[1] + sl.dir[1] * pd, cx = px + sl.dir[0] * bw * 0.5 + sl.nrm[0] * bh / 2, cy = py + sl.dir[1] * bw * 0.5 + sl.nrm[1] * bh / 2;
      g.save(); g.translate(cx, cy); g.rotate(th); g.fillStyle = c.col; g.fillRect(-bw / 2, -bh / 2, bw, bh); g.restore();
      if (c.ar) { const W = v.m * v.g, sc = 1.3 * u / W, N = W * Math.cos(th), Ff = a === 0 && !(v.v0 > 0) ? W * Math.sin(th) : v.mu * N, vm = Math.sqrt(Math.max(1e-9, (v.v0 || 0) ** 2 + 2 * Math.abs(a) * v.L)) || 1;
        c.vec(cx, cy, 0, W * sc, AC.w, "mg"); c.vec(cx, cy, sl.nrm[0] * N * sc, sl.nrm[1] * N * sc, AC.n, "N");
        if (Ff > 1e-9 && (q.sp > 1e-6 || a === 0)) c.vec(px + sl.dir[0] * bw * 0.5, py + sl.dir[1] * bw * 0.5, -sl.dir[0] * Ff * sc, -sl.dir[1] * Ff * sc, AC.f, "friction");
        if (q.sp > 1e-6) c.vec(cx + sl.nrm[0] * bh, cy + sl.nrm[1] * bh, sl.dir[0] * q.sp / vm * 1.2 * u, sl.dir[1] * q.sp / vm * 1.2 * u, AC.v, "v"); }
      c.text(g, `m = ${nf(v.m)} kg, μ = ${nf(v.mu)}`, c.X0 + 0.2 * u, c.Y0 + 0.8 * u, c.col, fs, "left");
      c.text(g, a === 0 && !(v.v0 > 0) ? "friction holds it" : `a = ${nf(a)} m/s²`, sl.top[0] + 0.2 * u, sl.top[1] - 0.45 * u, "#e9eef6", fs, "left"); } });

  // two carts on a track: momentum and restitution
  const colOf = (v) => { const w1 = 0.5 * clamp(Math.cbrt(v.m1), 0.6, 1.8), w2 = 0.5 * clamp(Math.cbrt(v.m2), 0.6, 1.8), x10 = 1.2, x20 = x10 + Math.max(v.d, (w1 + w2) / 2 + 0.05), c = v.u1 - v.u2, gap = x20 - x10 - (w1 + w2) / 2;
    const tc = c > 1e-9 ? gap / c : Infinity, M = v.m1 + v.m2, p = v.m1 * v.u1 + v.m2 * v.u2, v1 = (p - v.m2 * v.e * c) / M, v2 = (p + v.m1 * v.e * c) / M, Ltr = 8;
    const at = (t) => { if (t <= tc) return [x10 + v.u1 * t, x20 + v.u2 * t, v.u1, v.u2]; const a1 = x10 + v.u1 * tc, a2 = x20 + v.u2 * tc; return [a1 + v1 * (t - tc), a2 + v2 * (t - tc), v1, v2]; };
    let tEnd = 8; for (let q = 0; q < 8; q += 0.02) { const z = at(q); if (z[0] < -0.4 || z[1] > Ltr + 0.4 || z[0] > Ltr + 0.4 || z[1] < -0.4) { tEnd = q; break; } }
    return { w1, w2, tc, v1, v2, p, at, per: Math.max(1, tEnd) + 0.6, Ltr }; };
  add("collision", { name: "Two carts collide", set: "found", s: 1.4, pos: [2, 6], box: [-0.3, -1.6, 11.6, 0.6],
    v: [["m1", "Mass m₁ (left)", "kg", 2, 0.1, 20, 0.1], ["m2", "Mass m₂ (right)", "kg", 1, 0.1, 20, 0.1], ["e", "Bounciness e (0 sticks, 1 elastic)", "", 0.6, 0, 1, 0.01], ["u1", "Start speed of m₁", "m/s", 2, -5, 5, 0.1, "st"], ["u2", "Start speed of m₂", "m/s", -1, -5, 5, 0.1, "st"], ["d", "Start gap between centres", "m", 3, 0.6, 6, 0.1, "st"]],
    st: (v, t) => { const C = colOf(v), z = C.at(t % C.per), K1 = 0.5 * v.m1 * z[2] * z[2], K2 = 0.5 * v.m2 * z[3] * z[3], K0 = 0.5 * v.m1 * v.u1 * v.u1 + 0.5 * v.m2 * v.u2 * v.u2; return { x1: z[0], x2: z[1], v1: z[2], v2: z[3], K1, K2, H: Math.max(0, K0 - K1 - K2), p: v.m1 * z[2] + v.m2 * z[3] }; },
    ser: [["v1", "Speed of m₁", "m/s"], ["v2", "Speed of m₂", "m/s"], ["x1", "Position of m₁", "m"], ["p", "Total momentum", "kg·m/s"]],
    en: [["K1", "KE m₁", EC.KE], ["K2", "KE m₂", "#7fe7ff"], ["H", "Lost", EC.H]],
    out: [["v1", "Speed of m₁ after", "m/s", (v) => colOf(v).v1], ["v2", "Speed of m₂ after", "m/s", (v) => colOf(v).v2], ["p", "Total momentum", "kg·m/s", (v) => v.m1 * v.u1 + v.m2 * v.u2],
      ["dK", "Kinetic energy lost", "J", (v) => 0.5 * v.m1 * v.m2 / (v.m1 + v.m2) * (1 - v.e * v.e) * (v.u1 - v.u2) ** 2], ["J", "Impulse on m₂", "N·s", (v) => v.m2 * (colOf(v).v2 - v.u2)]],
    ro: (v) => { const C = colOf(v); return v.u1 - v.u2 <= 0 ? T`\text{The carts move apart: no collision}` : T`v_1' = \frac{m_1u_1 + m_2u_2 - m_2e(u_1 - u_2)}{m_1 + m_2} = ${tf(C.v1)}\ \mathrm{m/s}, \quad v_2' = ${tf(C.v2)}\ \mathrm{m/s}`; },
    draw: (c) => { const { g, v, u, fs } = c, s = c.s || 1.4 * u, C = colOf(v), tt = c.t % C.per, z = C.at(tt), y = c.Y0;
      g.fillStyle = ground; g.fillRect(c.X0 - 0.2 * s, y, (C.Ltr + 0.4) * s, 6); g.fillStyle = edge; g.fillRect(c.X0 - 0.2 * s, y - 0.5 * u, 6, 0.5 * u); g.fillRect(c.X0 + (C.Ltr + 0.2) * s - 6, y - 0.5 * u, 6, 0.5 * u);
      const cart = (x, w, col, lab, al) => { const X0 = c.X0 + x * s, W = w * s, H = Math.min(0.9 * u, W * 0.6), r = Math.max(3, H * 0.18); g.fillStyle = col; g.fillRect(X0 - W / 2, y - H - 2 * r, W, H);
        g.fillStyle = "#cfd8e3"; for (const d of [-0.3, 0.3]) { g.beginPath(); g.arc(X0 + d * W, y - r, r, 0, 7); g.fill(); } c.text(g, lab, X0 + (al === "right" ? 0.15 * u : -0.15 * u), y + 0.55 * u, col, fs, al); return [X0, y - H / 2 - 2 * r, H]; };
      const a = cart(z[0], C.w1, c.col, `m₁ = ${nf(v.m1)} kg`, "right"), b = cart(z[1], C.w2, "#ffb340", `m₂ = ${nf(v.m2)} kg`, "left");
      if (Math.abs(tt - C.tc) < 0.18) { g.fillStyle = "rgba(255,240,180,.85)"; const cx = c.X0 + (z[0] + C.w1 / 2) * s; g.beginPath(); for (let i = 0; i < 16; i++) { const r = i % 2 ? 0.12 * u : 0.35 * u, q = i * Math.PI / 8; g.lineTo(cx + r * Math.cos(q), a[1] + r * Math.sin(q)); } g.closePath(); g.fill(); }
      if (c.ar) { const vm = Math.max(Math.abs(v.u1), Math.abs(v.u2), 1e-6); c.vec(a[0], a[1] - a[2] - 0.6 * u, z[2] / vm * 1.2 * u, 0, AC.v, `${nf(z[2])} m/s`); c.vec(b[0], b[1] - b[2] - 1.3 * u, z[3] / vm * 1.2 * u, 0, AC.v, `${nf(z[3])} m/s`); }
      c.text(g, tt < C.tc ? "before the hit" : "after the hit", c.X0 + C.Ltr * s / 2, y + 1.25 * u, "#e9eef6", fs); } });

  add("circular", { name: "Circular motion", set: "found", s: 2.2, pos: [8, 4.5], box: [-3.6, -3.6, 3.6, 3.6],
    v: [["m", "Mass m", "kg", 0.5, 0.05, 20, 0.05], ["r", "Radius r", "m", 1.2, 0.2, 1.6, 0.05], ["sp", "Speed v", "m/s", 3, 0.1, 20, 0.1], ["phi", "Start angle", "°", 0, 0, 360, 5, "st"]],
    st: (v, t) => { const w = v.sp / v.r, a = v.phi * D2R + w * t; return { x: v.r * Math.cos(a), y: v.r * Math.sin(a), vx: -v.sp * Math.sin(a), KE: 0.5 * v.m * v.sp * v.sp }; },
    ser: [["x", "Position x", "m"], ["y", "Position y", "m"], ["vx", "Speed along x", "m/s"]],
    en: [["KE", "KE", EC.KE]],
    out: [["F", "Centripetal force", "N", (v) => v.m * v.sp * v.sp / v.r], ["ac", "Centripetal acceleration", "m/s²", (v) => v.sp * v.sp / v.r], ["T", "Time per turn", "s", (v) => 2 * Math.PI * v.r / v.sp], ["w", "Angular speed ω", "rad/s", (v) => v.sp / v.r], ["rpm", "Turns per minute", "rpm", (v) => v.sp / v.r * 60 / (2 * Math.PI)]],
    ro: (v) => T`F = \frac{m v^2}{r} = \frac{${tf(v.m)} \times ${tf(v.sp)}^2}{${tf(v.r)}} = ${tf(v.m * v.sp * v.sp / v.r)}\ \mathrm{N}, \quad T = \frac{2\pi r}{v} = ${tf(2 * Math.PI * v.r / v.sp)}\ \mathrm{s}`,
    draw: (c) => { const { g, v, u, fs } = c, s = c.s || 2.2 * u, R = v.r * s, a = v.phi * D2R + v.sp / v.r * c.t, bx = c.X0 + R * Math.cos(a), by = c.Y0 - R * Math.sin(a), rb = Math.max(6, 0.16 * u * clamp(Math.cbrt(v.m / 0.5), 0.6, 2));
      g.strokeStyle = "rgba(255,255,255,.28)"; g.setLineDash([5, 5]); g.lineWidth = 1.5; g.beginPath(); g.arc(c.X0, c.Y0, R, 0, 7); g.stroke(); g.setLineDash([]);
      g.strokeStyle = "#cfd8e3"; g.lineWidth = 2; g.beginPath(); g.moveTo(c.X0, c.Y0); g.lineTo(bx, by); g.stroke(); g.fillStyle = "#9aa7b3"; g.beginPath(); g.arc(c.X0, c.Y0, 5, 0, 7); g.fill();
      g.fillStyle = c.col; g.beginPath(); g.arc(bx, by, rb, 0, 7); g.fill();
      if (c.ar) { c.vec(bx, by, -Math.sin(a) * 1.3 * u, -Math.cos(a) * 1.3 * u, AC.v, "v"); c.vec(bx, by, (c.X0 - bx) / R * 1.0 * u, (c.Y0 - by) / R * 1.0 * u, AC.F, "F"); }
      c.text(g, `seen from above · r = ${nf(v.r)} m`, c.X0, c.Y0 + R + 0.5 * u, "#e9eef6", fs); c.text(g, `F = mv²/r = ${nf(v.m * v.sp * v.sp / v.r)} N`, c.X0, c.Y0 - R - 0.5 * u, AC.F, fs); } });

  const levOf = (v) => { const M = v.F2 * v.d2 - v.F1 * v.d1, I = (v.F1 * v.d1 * v.d1 + v.F2 * v.d2 * v.d2) / G0 + 1e-6, al = M / I, lim = 14 * D2R, th0 = clamp(v.th0 * D2R, -lim, lim);
    const tHit = Math.abs(M) > 1e-9 * (v.F1 * v.d1 + v.F2 * v.d2 + 1) ? Math.sqrt(2 * Math.abs((Math.sign(al) * lim - th0) / al)) : Infinity; return { M, al, lim, th0, tHit, per: isFinite(tHit) ? tHit + 1.2 : Infinity }; };
  add("lever", { name: "Lever on a pivot", set: "found", s: 1.6, pos: [8, 5], box: [-4, -1.5, 4, 1.6],
    v: [["F1", "Load F₁ (left)", "N", 30, 0, 500, 1], ["d1", "Distance d₁ to F₁", "m", 1.5, 0.1, 2.5, 0.05], ["F2", "Load F₂ (right)", "N", 20, 0, 500, 1], ["d2", "Distance d₂ to F₂", "m", 2, 0.1, 2.5, 0.05], ["th0", "Start tilt (right side down)", "°", 0, -14, 14, 1, "st"]],
    st: (v, t) => { const L = levOf(v), q = isFinite(L.per) ? Math.min(t % L.per, L.tHit) : 0; return { th: (isFinite(L.per) ? clamp(L.th0 + 0.5 * L.al * q * q, -L.lim, L.lim) : L.th0) / D2R, M: L.M }; },
    ser: [["th", "Tilt", "°"]],
    out: [["M", "Net turning moment (right side down)", "N·m", (v) => v.F2 * v.d2 - v.F1 * v.d1], ["F2b", "F₂ that balances it", "N", (v) => v.F1 * v.d1 / v.d2], ["d2b", "d₂ that balances it", "m", (v) => v.F2 > 0 ? v.F1 * v.d1 / v.F2 : NaN], ["R", "Force on the pivot", "N", (v) => v.F1 + v.F2]],
    ro: (v) => { const M = v.F2 * v.d2 - v.F1 * v.d1; return T`F_1 d_1 = ${tf(v.F1 * v.d1)}\ \mathrm{N\,m}, \ F_2 d_2 = ${tf(v.F2 * v.d2)}\ \mathrm{N\,m}` + (Math.abs(M) < 1e-9 ? T`\ \text{: balanced}` : T`\ \Rightarrow\ \text{${M > 0 ? "right" : "left"} side goes down}, \ F_2 \text{ to balance} = ${tf(v.F1 * v.d1 / v.d2)}\ \mathrm{N}`); },
    draw: (c) => { const { g, v, u, fs } = c, s = c.s || 1.6 * u, th = PH.lever.st(v, c.t).th * D2R, cs = Math.cos(th), sn = Math.sin(th), P = (d) => [c.X0 + d * s * cs, c.Y0 + d * s * sn], dm = Math.max(v.d1, v.d2) + 0.25;
      g.fillStyle = "#9aa7b3"; g.beginPath(); g.moveTo(c.X0, c.Y0); g.lineTo(c.X0 - 0.45 * u, c.Y0 + 1.0 * u); g.lineTo(c.X0 + 0.45 * u, c.Y0 + 1.0 * u); g.closePath(); g.fill(); hatch(g, c.X0 - 1.2 * u, c.Y0 + 1.0 * u, 2.4 * u, 0.3 * u);
      const a = P(-dm), b = P(dm); g.strokeStyle = c.col; g.lineWidth = Math.max(6, 0.2 * u); g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke();
      const fm = Math.max(v.F1, v.F2, 1e-9), box = (d, F, col, lab) => { const p = P(d), w = 0.5 * u * clamp(Math.sqrt(F / fm), 0.35, 1); g.fillStyle = col; g.fillRect(p[0] - w / 2, p[1] - w - 0.12 * u, w, w); if (c.ar && F > 0) c.vec(p[0], p[1] - 0.06 * u, 0, F / fm * 1.3 * u, AC.w, null); c.text(g, lab, p[0], p[1] - w - 0.5 * u, col, fs); };
      box(-v.d1, v.F1, "#ffb340", `F₁ = ${nf(v.F1)} N`); box(v.d2, v.F2, "#7fe7ff", `F₂ = ${nf(v.F2)} N`);
      if (c.ar) c.vec(c.X0, c.Y0 + 1.5 * u, 0, -1.2 * u, AC.n, null);
      const yd = c.Y0 + 1.7 * u; g.strokeStyle = "rgba(255,255,255,.4)"; g.lineWidth = 1; g.beginPath(); g.moveTo(c.X0 - v.d1 * s, yd); g.lineTo(c.X0 + v.d2 * s, yd); g.moveTo(c.X0, yd - 5); g.lineTo(c.X0, yd + 5); g.moveTo(c.X0 - v.d1 * s, yd - 5); g.lineTo(c.X0 - v.d1 * s, yd + 5); g.moveTo(c.X0 + v.d2 * s, yd - 5); g.lineTo(c.X0 + v.d2 * s, yd + 5); g.stroke();
      c.text(g, `d₁ = ${nf(v.d1)} m`, c.X0 - v.d1 * s / 2, yd + 0.4 * u, "#e9eef6", fs); c.text(g, `d₂ = ${nf(v.d2)} m`, c.X0 + v.d2 * s / 2, yd + 0.4 * u, "#e9eef6", fs); } });

  const wheelA = (v) => v.g * Math.sin(v.ang * D2R) / (1 + v.k);
  add("wheel", { name: "Wheel rolling down a slope", set: "found", s: 0, pos: [1.5, 7.5], box: [0, -4.5, 7.5, 0.4],
    v: [["m", "Mass m", "kg", 2, 0.1, 50, 0.1], ["r", "Radius r", "m", 0.25, 0.05, 1, 0.01], ["k", "Shape I/(mr²): ball 0.4, disc 0.5, hoop 1", "", 0.5, 0, 1, 0.01], ["ang", "Slope angle θ", "°", 20, 1, 60, 1], ["L", "Slope length L", "m", 3, 0.5, 20, 0.1], ["g", "Gravity g", "m/s²", 9.81, 1, 25, 0.01], ["v0", "Start speed", "m/s", 0, 0, 10, 0.1, "st"]],
    st: (v, t) => { const q = slideAt(v.L, wheelA(v), v.v0 || 0, t), K = 0.5 * v.m * q.sp * q.sp; return { d: q.d, sp: q.sp, w: q.sp / v.r, KT: K, KR: K * v.k, PE: v.m * v.g * (v.L - q.d) * Math.sin(v.ang * D2R) }; },
    ser: [["sp", "Speed v", "m/s"], ["w", "Spin ω", "rad/s"], ["d", "Distance rolled", "m"]],
    en: [["PE", "PE", EC.PE], ["KT", "KE move", EC.KE], ["KR", "KE spin", EC.R]],
    out: [["a", "Acceleration", "m/s²", wheelA], ["vb", "Speed at the bottom", "m/s", (v) => Math.sqrt((v.v0 || 0) ** 2 + 2 * wheelA(v) * v.L)], ["tb", "Time to the bottom", "s", (v) => slide(v.L, wheelA(v), v.v0 || 0).tEnd],
      ["f", "Grip (friction) needed", "N", (v) => v.k * v.m * wheelA(v)], ["spin", "Share of KE in spin", "%", (v) => 100 * v.k / (1 + v.k)]],
    ro: (v) => T`a = \frac{g\sin\theta}{1 + I/mr^2} = \frac{${tf(v.g)} \sin ${tf(v.ang)}^\circ}{1 + ${tf(v.k)}} = ${tf(wheelA(v))}\ \mathrm{m/s^2}, \quad v_\text{bottom} = ${tf(Math.sqrt((v.v0 || 0) ** 2 + 2 * wheelA(v) * v.L))}\ \mathrm{m/s}`,
    draw: (c) => { const { g, v, u, fs } = c, th = v.ang * D2R, sl = slope(c, v.L, th), q = PH.wheel.st(v, c.t), R = clamp(v.r * sl.s, 0.25 * u, 1.1 * u);
      const pd = clamp(q.d * sl.s, 0, Math.max(0, v.L * sl.s - 2.2 * R)) + R, px = sl.top[0] + sl.dir[0] * pd, py = sl.top[1] + sl.dir[1] * pd, cx = px + sl.nrm[0] * R, cy = py + sl.nrm[1] * R, rot = q.d / v.r;
      g.fillStyle = c.col; g.beginPath(); g.arc(cx, cy, R, 0, 7); g.fill(); g.strokeStyle = "#0b1020"; g.lineWidth = 2; g.beginPath(); for (let i = 0; i < 3; i++) { const a = rot + i * Math.PI / 3; g.moveTo(cx - R * 0.85 * Math.cos(a), cy - R * 0.85 * Math.sin(a)); g.lineTo(cx + R * 0.85 * Math.cos(a), cy + R * 0.85 * Math.sin(a)); } g.stroke();
      g.fillStyle = "#ff5a36"; g.beginPath(); g.arc(cx + R * 0.7 * Math.cos(rot), cy + R * 0.7 * Math.sin(rot), 3.5, 0, 7); g.fill();
      if (c.ar) { const W = v.m * v.g, sc = 1.3 * u / W, N = W * Math.cos(th), f = v.k * v.m * wheelA(v), vm = Math.sqrt((v.v0 || 0) ** 2 + 2 * wheelA(v) * v.L) || 1;
        c.vec(cx, cy, 0, W * sc, AC.w, "mg"); c.vec(px, py, sl.nrm[0] * N * sc, sl.nrm[1] * N * sc, AC.n, "N"); c.vec(px, py, -sl.dir[0] * f * sc, -sl.dir[1] * f * sc, AC.f, "grip");
        if (q.sp > 1e-6) c.vec(cx + sl.nrm[0] * (R + 4), cy + sl.nrm[1] * (R + 4), sl.dir[0] * q.sp / vm * 1.2 * u, sl.dir[1] * q.sp / vm * 1.2 * u, AC.v, "v"); }
      c.text(g, `I/mr² = ${nf(v.k)}, a = ${nf(wheelA(v))} m/s²`, sl.top[0] + 0.2 * u, sl.top[1] - 0.45 * u, "#e9eef6", fs, "left"); } });

  /* ============================================================ Statics & materials */
  const trussOf = (v) => { const al = Math.atan2(v.h, v.Ls / 2), C = v.P / (2 * Math.sin(al)), Tn = v.P / (2 * Math.tan(al)), Lr = Math.hypot(v.Ls / 2, v.h), EA = v.EA * 1000;
    return { al, C, T: Tn, Lr, R: v.P / 2, dl: v.P > 0 ? (2 * C * C * Lr + Tn * Tn * v.Ls) / (v.P * EA) * 1000 : 0 }; };   // (apex drop by virtual work, mm)
  add("truss", { name: "Roof truss", set: "stat", s: 0, pos: [3, 6.6], box: [-0.6, -4, 10.6, 1.2],
    v: [["P", "Load at the top P", "kN", 20, 0, 200, 1], ["Ls", "Span", "m", 8, 2, 20, 0.5], ["h", "Height", "m", 2, 0.5, 8, 0.1], ["EA", "Member stiffness EA", "MN", 50, 1, 500, 1]],
    st: (v, t) => { const q = Math.min(1, (t % 4) / 1), z = trussOf(v); return { P: v.P * q, d: z.dl * q, C: z.C * q, T: z.T * q }; },
    ser: [["P", "Load", "kN"], ["d", "Top moves down", "mm"], ["C", "Rafter push", "kN"]],
    out: [["C", "Force in each rafter (push)", "kN", (v) => trussOf(v).C], ["T", "Force in the tie (pull)", "kN", (v) => trussOf(v).T], ["R", "Each support reaction", "kN", (v) => v.P / 2], ["d", "Top moves down", "mm", (v) => trussOf(v).dl]],
    ro: (v) => { const z = trussOf(v); return T`C = \frac{P}{2\sin\alpha} = ${tf(z.C)}\ \mathrm{kN}\ \text{(push)}, \quad T = \frac{P}{2\tan\alpha} = ${tf(z.T)}\ \mathrm{kN}\ \text{(pull)}, \quad \alpha = ${tf(z.al / D2R)}^\circ`; },
    draw: (c) => { const { g, v, u, fs } = c, z = trussOf(v), q = Math.min(1, (c.t % 4) / 1), s = c.s || Math.min(10 * u / v.Ls, 3.6 * u / v.h), ex = z.dl > 0 ? 0.35 * u / (z.dl / 1000 * s) : 1;
      const A = [c.X0, c.Y0], B = [c.X0 + v.Ls * s, c.Y0], Cc = [c.X0 + v.Ls / 2 * s, c.Y0 - v.h * s + z.dl / 1000 * s * ex * q], fm = Math.max(z.C, z.T, 1e-9);
      const mem = (p, r, F, col) => { g.strokeStyle = col; g.lineWidth = Math.max(3, 0.12 * u + 0.18 * u * q * F / fm); g.beginPath(); g.moveTo(p[0], p[1]); g.lineTo(r[0], r[1]); g.stroke(); };
      const cc = `rgba(255,90,54,${0.35 + 0.65 * q})`, ct = `rgba(51,181,255,${0.35 + 0.65 * q})`; mem(A, Cc, z.C, cc); mem(B, Cc, z.C, cc); mem(A, B, z.T, ct);
      for (const p of [A, B, Cc]) { g.fillStyle = "#e9eef6"; g.beginPath(); g.arc(p[0], p[1], 4, 0, 7); g.fill(); }
      pinSup(g, A[0], A[1] + 4, 0.3 * u, false); pinSup(g, B[0], B[1] + 4, 0.3 * u, true);
      if (v.P > 0) c.vec(Cc[0], Cc[1] - 1.5 * u * q - 6, 0, 1.5 * u * q, AC.F, null);
      c.text(g, `P = ${nf(v.P * q)} kN`, Cc[0], Cc[1] - 1.5 * u - 0.45 * u, AC.F, fs);
      if (c.ar) { c.vec(A[0] - 0.65 * u, A[1] + 1.1 * u, 0, -1.0 * u * q, AC.n, `${nf(z.R * q)} kN`); c.vec(B[0] + 0.65 * u, B[1] + 1.1 * u, 0, -1.0 * u * q, AC.n, `${nf(z.R * q)} kN`); }
      c.text(g, `push ${nf(z.C * q)} kN`, (A[0] + Cc[0]) / 2 - 0.3 * u, (A[1] + Cc[1]) / 2 - 0.35 * u, "#ff8a6b", fs, "right"); c.text(g, `push ${nf(z.C * q)} kN`, (B[0] + Cc[0]) / 2 + 0.3 * u, (B[1] + Cc[1]) / 2 - 0.35 * u, "#ff8a6b", fs, "left");
      c.text(g, `pull ${nf(z.T * q)} kN`, (A[0] + B[0]) / 2, A[1] + 0.5 * u, "#6cc8ff", fs);
      c.text(g, `top drops ${nf(z.dl * q)} mm (drawn ×${nf(ex, 2)})`, (A[0] + B[0]) / 2, A[1] + 1.3 * u, "#e9eef6", fs); } });

  const sfd = (v) => { const a = clamp(v.a, 0, v.L), R1 = v.P * (v.L - a) / v.L + v.w * v.L / 2, R2 = v.P * a / v.L + v.w * v.L / 2;
    const V = (x) => R1 - v.w * x - (x > a ? v.P : 0), M = (x) => R1 * x - v.w * x * x / 2 - (x > a ? v.P * (x - a) : 0);
    let Mm = 0, Vm = 0; for (let i = 0; i <= 400; i++) { const x = v.L * i / 400; if (Math.abs(M(x)) > Math.abs(Mm)) Mm = M(x); if (Math.abs(V(x)) > Math.abs(Vm)) Vm = V(x); } if (Math.abs(M(a)) > Math.abs(Mm)) Mm = M(a);
    return { a, R1, R2, V, M, Mm, Vm: Math.max(Math.abs(Vm), Math.abs(R1), Math.abs(R2)) }; };
  add("beamsfd", { name: "Beam with shear and moment diagrams", set: "stat", s: 0, pos: [1.8, 2.0], box: [-0.6, -1.2, 8.6, 6.6],
    v: [["P", "Point load P", "kN", 10, 0, 200, 1], ["a", "Load from the left support a", "m", 2, 0, 20, 0.1], ["w", "Spread load w", "kN/m", 2, 0, 50, 0.5], ["L", "Span L", "m", 6, 1, 20, 0.5]],
    st: (v, t) => { const z = sfd(v), x = v.L * ((t % 5) / 5); return { x, V: z.V(x), M: z.M(x) }; },
    ser: [["M", "Moment at the cursor", "kN·m"], ["V", "Shear at the cursor", "kN"]],
    out: [["R1", "Left support reaction", "kN", (v) => sfd(v).R1], ["R2", "Right support reaction", "kN", (v) => sfd(v).R2], ["Mm", "Largest bending moment", "kN·m", (v) => sfd(v).Mm], ["Vm", "Largest shear force", "kN", (v) => sfd(v).Vm], ["Ma", "Moment under the load", "kN·m", (v) => sfd(v).M(clamp(v.a, 0, v.L))]],
    ro: (v) => { const z = sfd(v); return T`R_1 = ${tf(z.R1)}\ \mathrm{kN}, \ R_2 = ${tf(z.R2)}\ \mathrm{kN}, \quad M_\text{max} = ${tf(z.Mm)}\ \mathrm{kN\,m}`; },
    draw: (c) => { const { g, v, u, fs } = c, z = sfd(v), s = c.s || 8 * u / v.L, x0 = c.X0, y0 = c.Y0, xe = x0 + v.L * s, xc = (c.t % 5) / 5 * v.L, Xc = x0 + xc * s;
      g.fillStyle = c.col; g.fillRect(x0, y0 - 0.12 * u, v.L * s, 0.24 * u); pinSup(g, x0, y0 + 0.12 * u, 0.25 * u, false); pinSup(g, xe, y0 + 0.12 * u, 0.25 * u, true);
      if (v.w > 0) { g.strokeStyle = g.fillStyle = "#ffb340"; for (let i = 0; i <= 12; i++) { const x = x0 + v.L * s * i / 12; c.arrow(g, x, y0 - 0.75 * u, x, y0 - 0.16 * u, "#ffb340", 1.5, 6); } g.beginPath(); g.moveTo(x0, y0 - 0.75 * u); g.lineTo(xe, y0 - 0.75 * u); g.stroke(); c.text(g, `w = ${nf(v.w)} kN/m`, xe, y0 - 0.95 * u, "#ffb340", fs, "right"); }
      if (v.P > 0) { const xa = x0 + z.a * s; c.arrow(g, xa, y0 - 1.25 * u, xa, y0 - 0.16 * u, AC.F, 3); c.text(g, `P = ${nf(v.P)} kN`, xa, y0 - 1.45 * u, AC.F, fs); }
      if (c.ar) { c.vec(x0 - 0.45 * u, y0 + 1.1 * u, 0, -0.9 * u, AC.n, `${nf(z.R1)} kN`); c.vec(xe + 0.45 * u, y0 + 1.1 * u, 0, -0.9 * u, AC.n, `${nf(z.R2)} kN`); }
      const dia = (top, h, f, mx, lab, pos, neg) => { const zero = top + h / 2, sc = (h / 2) / (Math.abs(mx) || 1), pts = []; for (let i = 0; i <= 200; i++) { const x = v.L * i / 200; pts.push([x0 + x * s, zero - f(x) * sc * (lab[0] === "M" ? -1 : 1)]); }
        g.save(); g.beginPath(); g.moveTo(x0, zero); pts.forEach((p) => g.lineTo(p[0], p[1])); g.lineTo(xe, zero); g.closePath(); g.fillStyle = pos; g.fill(); g.strokeStyle = neg; g.lineWidth = 2; g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.stroke(); g.restore();
        g.strokeStyle = "rgba(255,255,255,.45)"; g.lineWidth = 1; g.beginPath(); g.moveTo(x0, zero); g.lineTo(xe, zero); g.stroke(); c.text(g, lab, xe, top + 0.1 * u, "#e9eef6", fs, "right"); return (x) => zero - f(x) * sc * (lab[0] === "M" ? -1 : 1); };
      const yV = dia(y0 + 1.5 * u, 1.9 * u, z.V, z.Vm, "V (kN)", "rgba(51,181,255,.3)", "#33b5ff"), yM = dia(y0 + 3.7 * u, 2.2 * u, z.M, z.Mm, "M (kN·m)", "rgba(199,125,255,.3)", "#c77dff");
      g.strokeStyle = "rgba(255,210,127,.8)"; g.setLineDash([4, 4]); g.beginPath(); g.moveTo(Xc, y0 - 0.2 * u); g.lineTo(Xc, y0 + 5.9 * u); g.stroke(); g.setLineDash([]);
      g.fillStyle = "#ffd27f"; for (const yy of [yV(xc), yM(xc)]) { g.beginPath(); g.arc(Xc, yy, 4.5, 0, 7); g.fill(); }
      c.text(g, `x = ${nf(xc, 2)} m: V = ${nf(z.V(xc))} kN, M = ${nf(z.M(xc))} kN·m`, (x0 + xe) / 2, y0 + 6.2 * u, "#ffd27f", fs); } });

  const shaftOf = (v) => { const d = v.d / 1000, J = Math.PI * d ** 4 / 32; return { J, tau: v.Tq * d / 2 / J / 1e6, phi: v.Tq * v.L / (v.G * 1e9 * J) }; };
  const ramp4 = (t) => { const q = t % 5; return q < 1 ? q : q < 2.5 ? 1 : q < 3.5 ? 3.5 - q : 0; };
  add("shaft", { name: "Shaft in torsion", set: "stat", s: 0, pos: [2, 4.5], box: [-0.8, -1.6, 11.4, 1.6],
    v: [["Tq", "Torque T", "N·m", 500, 0, 20000, 10], ["d", "Diameter d", "mm", 40, 5, 300, 1], ["L", "Length L", "m", 1.5, 0.1, 10, 0.1], ["G", "Shear modulus G", "GPa", 80, 1, 200, 1]],
    st: (v, t) => { const z = shaftOf(v), q = ramp4(t); return { T: v.Tq * q, phi: z.phi * q / D2R, tau: z.tau * q }; },
    ser: [["phi", "Twist φ", "°"], ["tau", "Surface shear stress", "MPa"], ["T", "Torque", "N·m"]],
    en: [["U", "Stored", EC.PE]],
    out: [["tau", "Largest shear stress", "MPa", (v) => shaftOf(v).tau], ["phi", "Angle of twist", "°", (v) => shaftOf(v).phi / D2R], ["J", "Polar moment J", "mm⁴", (v) => shaftOf(v).J * 1e12], ["k", "Twist stiffness GJ/L", "N·m/rad", (v) => v.G * 1e9 * shaftOf(v).J / v.L]],
    ro: (v) => { const z = shaftOf(v); return T`\tau_\text{max} = \frac{16T}{\pi d^3} = ${tf(z.tau)}\ \mathrm{MPa}, \quad \phi = \frac{TL}{GJ} = ${tf(z.phi / D2R)}^\circ`; },
    draw: (c) => { const { g, v, u, fs } = c, z = shaftOf(v), q = ramp4(c.t), Lp = 9.5 * u, Dp = clamp(0.5 * u + v.d / 300 * 1.2 * u, 0.6 * u, 1.7 * u), x0 = c.X0, yc = c.Y0, R = Dp / 2;
      const vis = Math.min(1, (70 * D2R) / Math.max(1e-9, z.phi)), ph = z.phi * vis * q;   // twist drawn (×vis)
      hatch(g, x0 - 0.5 * u, yc - 1.4 * u, 0.5 * u, 2.8 * u);
      const gr = g.createLinearGradient(0, yc - R, 0, yc + R); gr.addColorStop(0, "#5d6b82"); gr.addColorStop(0.45, c.col); gr.addColorStop(1, "#2a3346"); g.fillStyle = gr; g.fillRect(x0, yc - R, Lp, Dp);
      g.strokeStyle = "rgba(10,14,24,.85)"; g.lineWidth = 1.6; for (let k = 0; k < 8; k++) { const p0 = k * Math.PI / 4; g.beginPath(); let on = false;
        for (let i = 0; i <= 60; i++) { const x = i / 60, p = p0 + ph * x, vis_ = Math.cos(p) > 0, yy = yc + R * Math.sin(p); if (vis_) { if (on) g.lineTo(x0 + x * Lp, yy); else g.moveTo(x0 + x * Lp, yy); on = true; } else on = false; } g.stroke(); }
      g.fillStyle = "#cfd8e3"; g.beginPath(); g.ellipse(x0 + Lp, yc, R * 0.32, R, 0, 0, 7); g.fill(); g.strokeStyle = "#ff5a36"; g.lineWidth = 2.5; g.beginPath(); g.moveTo(x0 + Lp, yc); g.lineTo(x0 + Lp + R * 0.32 * Math.cos(ph - Math.PI / 2) * 0.95, yc + R * Math.sin(ph - Math.PI / 2) * 0.95); g.stroke();
      if (q > 0.02) curveArrow(g, x0 + Lp + 0.25 * u, yc, R + 0.35 * u, -2.2, -2.2 + 3.4 * q, AC.F);
      c.text(g, `T = ${nf(v.Tq * q)} N·m`, x0 + Lp, yc - R - 0.75 * u, AC.F, fs, "right");
      c.text(g, `twist ${nf(z.phi * q / D2R)}°${vis < 0.999 ? ` (drawn ×${nf(vis, 2)})` : ""}, surface stress ${nf(z.tau * q)} MPa`, x0 + Lp / 2, yc + R + 0.55 * u, "#e9eef6", fs);
      if (c.ar) { for (let i = -3; i <= 3; i++) { const yy = yc + i / 3 * R * 0.9; g.strokeStyle = "#ffd166"; g.lineWidth = 2; g.beginPath(); g.moveTo(x0 + Lp + 0.8 * u, yy); g.lineTo(x0 + Lp + 0.8 * u + i / 3 * 0.6 * u * q, yy); g.stroke(); }
        c.text(g, "τ ∝ r", x0 + Lp + 0.8 * u, yc - R - 0.25 * u, "#ffd166", fs); } } });
  PH.shaft.st = ((f) => (v, t) => { const r = f(v, t), z = shaftOf(v); r.U = 0.5 * r.T * z.phi * ramp4(t); return r; })(PH.shaft.st);

  const mohrOf = (v) => { const C = (v.sx + v.sy) / 2, R = Math.hypot((v.sx - v.sy) / 2, v.txy); return { C, R, s1: C + R, s2: C - R, tp: 0.5 * Math.atan2(2 * v.txy, v.sx - v.sy) / D2R }; };
  const mohrAt = (v, th) => { const c2 = Math.cos(2 * th), s2 = Math.sin(2 * th), C = (v.sx + v.sy) / 2, D = (v.sx - v.sy) / 2; return [C + D * c2 + v.txy * s2, C - D * c2 - v.txy * s2, -D * s2 + v.txy * c2]; };
  add("mohr", { name: "Stress element and Mohr's circle", set: "stat", s: 0, pos: [2.6, 5.4], box: [-2, -2.4, 9, 2.6],
    v: [["sx", "Normal stress σx", "MPa", 80, -300, 300, 1], ["sy", "Normal stress σy", "MPa", -20, -300, 300, 1], ["txy", "Shear stress τxy", "MPa", 40, -200, 200, 1], ["th0", "Start angle θ", "°", 0, 0, 180, 1, "st"]],
    st: (v, t) => { const th = ((v.th0 + 22.5 * t) % 180) * D2R, z = mohrAt(v, th); return { th: th / D2R, sxp: z[0], syp: z[1], txp: z[2] }; },
    ser: [["sxp", "σx′ on the turned face", "MPa"], ["txp", "τx′y′", "MPa"], ["th", "Turned by θ", "°"]],
    out: [["s1", "Largest principal stress σ₁", "MPa", (v) => mohrOf(v).s1], ["s2", "Smallest principal stress σ₂", "MPa", (v) => mohrOf(v).s2], ["tm", "Largest shear stress", "MPa", (v) => mohrOf(v).R], ["tp", "Principal angle θp", "°", (v) => mohrOf(v).tp], ["C", "Circle centre", "MPa", (v) => mohrOf(v).C]],
    ro: (v) => { const z = mohrOf(v); return T`\sigma_{1,2} = \frac{\sigma_x + \sigma_y}{2} \pm \sqrt{\left(\frac{\sigma_x - \sigma_y}{2}\right)^2 + \tau_{xy}^2} = ${tf(z.s1)},\ ${tf(z.s2)}\ \mathrm{MPa}, \quad \tau_\text{max} = ${tf(z.R)}\ \mathrm{MPa}`; },
    draw: (c) => { const { g, v, u, fs } = c, z = mohrOf(v), st = PH.mohr.st(v, c.t), th = st.th * D2R, a = 0.8 * u, sm = Math.max(Math.abs(v.sx), Math.abs(v.sy), Math.abs(v.txy), z.R, 1e-9);
      g.save(); g.translate(c.X0, c.Y0); g.rotate(-th); g.fillStyle = c.col; g.globalAlpha = 0.85; g.fillRect(-a, -a, 2 * a, 2 * a); g.globalAlpha = 1; g.strokeStyle = "#e9eef6"; g.lineWidth = 1.5; g.strokeRect(-a, -a, 2 * a, 2 * a);
      const nrm = (x, y, dx, dy, sg) => { const L = Math.abs(sg) / sm * 0.9 * u; if (L < 3) return; if (sg > 0) c.arrow(g, x, y, x + dx * L, y + dy * L, AC.F, 2.5, 8); else c.arrow(g, x + dx * L, y + dy * L, x, y, AC.F, 2.5, 8); };
      nrm(a, 0, 1, 0, st.sxp); nrm(-a, 0, -1, 0, st.sxp); nrm(0, -a, 0, -1, st.syp); nrm(0, a, 0, 1, st.syp);
      const sh = st.txp / sm * 0.8 * u; if (Math.abs(sh) > 3) { c.arrow(g, a + 6, sh / 2, a + 6, -sh / 2, AC.f, 2, 7); c.arrow(g, -a - 6, -sh / 2, -a - 6, sh / 2, AC.f, 2, 7); c.arrow(g, -sh / 2, -a - 6, sh / 2, -a - 6, AC.f, 2, 7); c.arrow(g, sh / 2, a + 6, -sh / 2, a + 6, AC.f, 2, 7); }
      g.restore();
      c.text(g, `θ = ${nf(st.th, 3)}°: σx′ = ${nf(st.sxp)}, τ = ${nf(st.txp)} MPa`, c.X0 - 1.9 * u, c.Y0 + a + 1.35 * u, "#e9eef6", fs, "left");
      const ox = c.X0 + 2.6 * u, w = 5.2 * u, lo = Math.min(0, z.s2) - 0.15 * (z.s1 - z.s2 + 1e-9), hi = Math.max(0, z.s1) + 0.15 * (z.s1 - z.s2 + 1e-9), sc = Math.min(w / (hi - lo), 2.0 * u / (z.R || 1e-9)), Xs = (sg) => ox + (sg - lo) * sc, Yt = (tt) => c.Y0 - tt * sc;
      g.strokeStyle = "rgba(255,255,255,.45)"; g.lineWidth = 1; g.beginPath(); g.moveTo(ox, c.Y0); g.lineTo(ox + (hi - lo) * sc, c.Y0); g.moveTo(Xs(0), c.Y0 - 2.2 * u); g.lineTo(Xs(0), c.Y0 + 2.2 * u); g.stroke();
      c.text(g, "σ", ox + (hi - lo) * sc + 8, c.Y0, "#e9eef6", fs, "left"); c.text(g, "τ", Xs(0) + 8, c.Y0 - 2.2 * u, "#e9eef6", fs, "left");
      g.strokeStyle = "#c77dff"; g.lineWidth = 2; g.beginPath(); g.arc(Xs(z.C), c.Y0, z.R * sc, 0, 7); g.stroke();
      const P1 = [Xs(st.sxp), Yt(st.txp)], P2 = [Xs(st.syp), Yt(-st.txp)]; g.strokeStyle = "#ffd27f"; g.beginPath(); g.moveTo(P1[0], P1[1]); g.lineTo(P2[0], P2[1]); g.stroke();
      g.fillStyle = "#ffd27f"; g.beginPath(); g.arc(P1[0], P1[1], 5, 0, 7); g.fill(); g.fillStyle = "#7fe7ff"; g.beginPath(); g.arc(P2[0], P2[1], 4, 0, 7); g.fill();
      g.fillStyle = "#e9eef6"; for (const sg of [z.s1, z.s2]) { g.beginPath(); g.arc(Xs(sg), c.Y0, 3.5, 0, 7); g.fill(); }
      c.text(g, `σ₁ = ${nf(z.s1)}`, Xs(z.s1), c.Y0 + 0.45 * u, "#e9eef6", fs, "left"); c.text(g, `σ₂ = ${nf(z.s2)}`, Xs(z.s2), c.Y0 + 0.45 * u, "#e9eef6", fs, "right");
      c.text(g, `τmax = ${nf(z.R)} MPa`, Xs(z.C), c.Y0 - z.R * sc - 0.4 * u, "#c77dff", fs); } });

  /* ============================================================ Thermal-fluids */
  const GAM = 1.4, RA = 0.287, CV = 0.718, CP = 1.005;
  // two diagrams side by side (P-v and T-s) with a state point running round the cycle; pts: [{ P, v, T, s }] in order, closed
  const twoPlots = (c, pts, marks, title, opts) => { const { g, u } = c, n = pts.length, k = Math.floor(((c.t % 6) / 6) * (n - 1)), cur = pts[k], w = 6.6 * u, h = 4.6 * u, f = Math.max(11, c.fs * 0.95);
    const rng = (key, log) => { let lo = Infinity, hi = -Infinity; for (const p of pts.concat(opts && opts.extra || [])) { lo = Math.min(lo, p[key]); hi = Math.max(hi, p[key]); } if (log) return [lo / 1.3, hi * 1.3]; const m = (hi - lo) * 0.08 || 1; return [key === "P" ? Math.max(0, lo - m) : lo - m, hi + m]; };
    const logv = opts && opts.logv, logP = opts && opts.logP;
    const curves = (xk, yk) => [{ p: pts.map((p) => [p[xk], p[yk]]), col: c.col, lw: 2.5 }].concat((opts && opts.dome || []).map((d) => ({ p: d.map((p) => [p[xk], p[yk]]), col: "rgba(255,255,255,.4)", lw: 1.5, dash: [4, 4] })));
    const pv = FS.customPlot(g, c.X0, c.Y0, w, h, { xr: rng("v", logv), yr: logP ? rng("P") : rng("P"), logx: logv, xl: "v (m³/kg)", yl: "P (kPa)", fs: f, curves: curves("v", "P"), dots: [[cur.v, cur.P, "#ffd27f"]] });
    const ts = FS.customPlot(g, c.X0 + w + 0.4 * u, c.Y0, w, h, { xr: rng("s"), yr: rng("T"), xl: "s (kJ/kg·K)", yl: "T (K)", fs: f, curves: curves("s", "T"), dots: [[cur.s, cur.T, "#ffd27f"]] });
    for (const [i, lab] of marks) { const p = pts[i]; c.text(g, lab, pv.X(p.v) + 9, pv.Y(p.P) - 9, "#ffd27f", f); c.text(g, lab, ts.X(p.s) + 9, ts.Y(p.T) - 9, "#ffd27f", f); }
    c.text(g, title, c.X0, c.Y0 + h + 0.55 * u, "#e9eef6", c.fs, "left");
    return cur; };
  const seg = (n, f) => { const r = []; for (let i = 0; i < n; i++) r.push(f(i / (n - 1))); return r; };
  const ottoOf = (v) => { const v1 = RA * v.T1 / v.P1, v2 = v1 / v.r, T2 = v.T1 * v.r ** (GAM - 1), T3 = T2 + v.qin / CV, T4 = T3 / v.r ** (GAM - 1), eta = 1 - v.r ** (1 - GAM), w = eta * v.qin;
    return { v1, v2, T2, T3, T4, P2: RA * T2 / v2, P3: RA * T3 / v2, P4: RA * T4 / v1, eta, w, mep: w / (v1 - v2) }; };
  add("otto", { name: "Otto cycle (petrol engine)", set: "therm", s: 0, pos: [1.0, 3.3], box: [0, 0, 13.6, 5.2],
    v: [["r", "Compression ratio r", "", 8, 2, 16, 0.1], ["T1", "Start temperature T₁", "K", 290, 200, 400, 1], ["P1", "Start pressure P₁", "kPa", 95, 50, 200, 1], ["qin", "Heat added q_in", "kJ/kg", 750, 50, 3000, 10]],
    st: (v, t) => { const z = ottoOf(v), q = (t % 6) / 6, i = Math.floor(q * 4), f = q * 4 - i; const T = [() => v.T1 * (1 / (1 - f + f / v.r)) ** (GAM - 1), () => z.T2 + (z.T3 - z.T2) * f, () => z.T3 * (1 - f + f * v.r) ** (1 - GAM), () => z.T4 + (v.T1 - z.T4) * f][Math.min(3, i)]();
      return { T, eta: z.eta * 100 }; },
    ser: [["T", "Gas temperature", "K"]],
    out: [["eta", "Efficiency", "%", (v) => ottoOf(v).eta * 100], ["w", "Net work", "kJ/kg", (v) => ottoOf(v).w], ["T3", "Peak temperature T₃", "K", (v) => ottoOf(v).T3], ["P3", "Peak pressure P₃", "kPa", (v) => ottoOf(v).P3], ["T2", "After compression T₂", "K", (v) => ottoOf(v).T2], ["mep", "Mean effective pressure", "kPa", (v) => ottoOf(v).mep]],
    ro: (v) => { const z = ottoOf(v); return T`\eta = 1 - r^{1-\gamma} = 1 - ${tf(v.r)}^{-0.4} = ${tf(z.eta * 100)}\,\%, \quad w_\text{net} = ${tf(z.w)}\ \mathrm{kJ/kg}, \quad T_3 = ${tf(z.T3)}\ \mathrm{K}`; },
    draw: (c) => { const v = c.v, z = ottoOf(v), n = 30, st = (vv, T) => ({ v: vv, T, P: RA * T / vv, s: CV * Math.log(T / v.T1) + RA * Math.log(vv / z.v1) });
      const pts = [].concat(seg(n, (f) => { const vv = z.v1 + (z.v2 - z.v1) * f; return st(vv, v.T1 * (z.v1 / vv) ** (GAM - 1)); }), seg(n, (f) => st(z.v2, z.T2 + (z.T3 - z.T2) * f)), seg(n, (f) => { const vv = z.v2 + (z.v1 - z.v2) * f; return st(vv, z.T3 * (z.v2 / vv) ** (GAM - 1)); }), seg(n, (f) => st(z.v1, z.T4 + (v.T1 - z.T4) * f)));
      twoPlots(c, pts, [[0, "1"], [n, "2"], [2 * n, "3"], [3 * n, "4"]], `Otto: η = ${nf(z.eta * 100)} %, w = ${nf(z.w)} kJ/kg, T₃ = ${nf(z.T3)} K`); } });

  const braytonOf = (v) => { const e = (GAM - 1) / GAM, T2 = v.T1 * v.rp ** e, T4 = v.T3 / v.rp ** e, wt = CP * (v.T3 - T4), wc = CP * (T2 - v.T1); return { T2, T4, wt, wc, w: wt - wc, eta: 1 - 1 / v.rp ** e, bwr: wc / wt, qin: CP * (v.T3 - T2) }; };
  add("brayton", { name: "Brayton cycle (gas turbine)", set: "therm", s: 0, pos: [1.0, 3.3], box: [0, 0, 13.6, 5.2],
    v: [["rp", "Pressure ratio", "", 10, 2, 40, 0.5], ["T1", "Inlet temperature T₁", "K", 300, 200, 400, 1], ["T3", "Turbine inlet T₃", "K", 1400, 800, 2000, 10], ["P1", "Inlet pressure P₁", "kPa", 100, 50, 200, 1]],
    st: (v, t) => { const z = braytonOf(v), q = (t % 6) / 6, i = Math.floor(q * 4), f = q * 4 - i; return { T: [v.T1 + (z.T2 - v.T1) * f, z.T2 + (v.T3 - z.T2) * f, v.T3 + (z.T4 - v.T3) * f, z.T4 + (v.T1 - z.T4) * f][Math.min(3, i)] }; },
    ser: [["T", "Gas temperature", "K"]],
    out: [["eta", "Efficiency", "%", (v) => braytonOf(v).eta * 100], ["w", "Net work", "kJ/kg", (v) => braytonOf(v).w], ["bwr", "Back work ratio", "%", (v) => braytonOf(v).bwr * 100], ["T2", "After the compressor T₂", "K", (v) => braytonOf(v).T2], ["T4", "After the turbine T₄", "K", (v) => braytonOf(v).T4]],
    ro: (v) => { const z = braytonOf(v); return T`\eta = 1 - r_p^{-(\gamma-1)/\gamma} = ${tf(z.eta * 100)}\,\%, \quad w_\text{net} = c_p[(T_3 - T_4) - (T_2 - T_1)] = ${tf(z.w)}\ \mathrm{kJ/kg}`; },
    draw: (c) => { const v = c.v, z = braytonOf(v), P2 = v.P1 * v.rp, n = 30, st = (P, T) => ({ P, T, v: RA * T / P, s: CP * Math.log(T / v.T1) - RA * Math.log(P / v.P1) }), e = (GAM - 1) / GAM;
      const pts = [].concat(seg(n, (f) => { const P = v.P1 * (v.rp ** f); return st(P, v.T1 * (P / v.P1) ** e); }), seg(n, (f) => st(P2, z.T2 + (v.T3 - z.T2) * f)), seg(n, (f) => { const P = P2 / (v.rp ** f); return st(P, v.T3 * (P / P2) ** e); }), seg(n, (f) => st(v.P1, z.T4 + (v.T1 - z.T4) * f)));
      twoPlots(c, pts, [[0, "1"], [n, "2"], [2 * n, "3"], [3 * n, "4"]], `Brayton: η = ${nf(z.eta * 100)} %, w = ${nf(z.w)} kJ/kg, back work ${nf(z.bwr * 100)} %`); } });

  // saturated water by pressure (kPa): T °C, vf, vg (m³/kg), hf, hfg (kJ/kg), sf, sfg (kJ/kg·K)
  const SAT = [[5, 32.87, 0.001005, 28.19, 137.75, 2423.0, 0.4762, 7.9176], [10, 45.81, 0.001010, 14.67, 191.81, 2392.1, 0.6492, 7.4996], [20, 60.06, 0.001017, 7.648, 251.42, 2357.5, 0.8320, 7.0752],
    [50, 81.32, 0.001030, 3.240, 340.54, 2304.7, 1.0912, 6.5019], [100, 99.61, 0.001043, 1.6941, 417.51, 2257.5, 1.3028, 6.0562], [200, 120.21, 0.001061, 0.8858, 504.70, 2201.6, 1.5302, 5.5968],
    [500, 151.83, 0.001093, 0.3748, 640.09, 2108.0, 1.8604, 4.9603], [1000, 179.88, 0.001127, 0.19436, 762.51, 2014.6, 2.1381, 4.4469], [2000, 212.38, 0.001177, 0.09959, 908.47, 1889.8, 2.4467, 3.8923],
    [4000, 250.35, 0.001252, 0.04978, 1087.4, 1713.5, 2.7966, 3.2731], [6000, 275.59, 0.001319, 0.03245, 1213.9, 1570.9, 3.0275, 2.8627], [8000, 295.01, 0.001385, 0.02353, 1317.1, 1441.6, 3.2077, 2.5269],
    [10000, 311.00, 0.001453, 0.01803, 1408.1, 1319.7, 3.3606, 2.2479], [15000, 342.16, 0.001658, 0.01034, 1610.3, 1000.5, 3.6863, 1.6320], [20000, 365.75, 0.002040, 0.005862, 1827.2, 585.5, 4.0156, 0.9077]];
  const sat = (P) => { P = clamp(P, 5, 20000); let i = 0; while (i < SAT.length - 2 && SAT[i + 1][0] < P) i++; const a = SAT[i], b = SAT[i + 1], f = (Math.log(P) - Math.log(a[0])) / (Math.log(b[0]) - Math.log(a[0]));
    const L = (k) => k === 3 ? Math.exp(Math.log(a[k]) + f * (Math.log(b[k]) - Math.log(a[k]))) : a[k] + f * (b[k] - a[k]); return { P, T: L(1) + 273.15, vf: L(2), vg: L(3), hf: L(4), hfg: L(5), sf: L(6), sfg: L(7) }; };
  const rankOf = (v) => { const c = sat(v.Pc), b = sat(v.Pb * 1000), wp = c.vf * (v.Pb * 1000 - v.Pc), h1 = c.hf, h2 = h1 + wp, h3 = b.hf + b.hfg, s3 = b.sf + b.sfg, x4 = clamp((s3 - c.sf) / c.sfg, 0, 1), h4 = c.hf + x4 * c.hfg;
    const wt = h3 - h4, qin = h3 - h2; return { c, b, wp, h1, h2, h3, h4, s3, x4, wt, qin, w: wt - wp, eta: (wt - wp) / qin, bwr: wp / wt }; };
  add("rankine", { name: "Rankine cycle (steam plant)", set: "therm", s: 0, pos: [1.0, 3.3], box: [0, 0, 13.6, 5.2],
    v: [["Pb", "Boiler pressure", "MPa", 3, 0.2, 18, 0.1], ["Pc", "Condenser pressure", "kPa", 10, 5, 100, 1]],
    st: (v, t) => { const z = rankOf(v), q = (t % 6) / 6, i = Math.floor(q * 4), f = q * 4 - i; return { T: [z.c.T, z.c.T + (z.b.T - z.c.T) * f, z.b.T + (z.c.T - z.b.T) * f, z.c.T][Math.min(3, i)] - 273.15 }; },
    ser: [["T", "Water temperature", "°C"]],
    out: [["eta", "Efficiency", "%", (v) => rankOf(v).eta * 100], ["w", "Net work", "kJ/kg", (v) => rankOf(v).w], ["x4", "Steam quality leaving the turbine", "", (v) => rankOf(v).x4], ["wp", "Pump work", "kJ/kg", (v) => rankOf(v).wp], ["qin", "Heat added in the boiler", "kJ/kg", (v) => rankOf(v).qin]],
    ro: (v) => { const z = rankOf(v); return T`\eta = \frac{(h_3 - h_4) - (h_2 - h_1)}{h_3 - h_2} = \frac{${tf(z.wt)} - ${tf(z.wp)}}{${tf(z.qin)}} = ${tf(z.eta * 100)}\,\%, \quad x_4 = ${tf(z.x4)}`; },
    draw: (c) => { const v = c.v, z = rankOf(v), n = 30, Pb = v.Pb * 1000, SPc = SAT.map((r) => sat(r[0]));
      const st = (P, T, s, vv) => ({ P, T, s, v: vv });
      const liq = SPc.filter((q) => q.P > v.Pc && q.P < Pb);   // the heated liquid follows the saturated-liquid line
      const pts = [].concat(seg(n, (f) => st(v.Pc * (Pb / v.Pc) ** f, z.c.T + z.wp / 4.18 * f, z.c.sf, z.c.vf)),
        [z.c].concat(liq, [z.b]).map((q) => st(Pb, q.T, q.sf, q.vf)), seg(n, (f) => st(Pb, z.b.T, z.b.sf + z.b.sfg * f, z.b.vf + (z.b.vg - z.b.vf) * f)),
        seg(n, (f) => { const P = Pb * (v.Pc / Pb) ** f, q = sat(P), x = clamp((z.s3 - q.sf) / q.sfg, 0, 1); return st(P, q.T, z.s3, q.vf + x * (q.vg - q.vf)); }),
        seg(n, (f) => { const x = z.x4 * (1 - f); return st(v.Pc, z.c.T, z.c.sf + x * z.c.sfg, z.c.vf + x * (z.c.vg - z.c.vf)); }));
      const i3 = n + liq.length + 2 + n - 1, dome = [SPc.map((q) => ({ P: q.P, T: q.T, s: q.sf, v: q.vf })), SPc.map((q) => ({ P: q.P, T: q.T, s: q.sf + q.sfg, v: q.vg }))];
      twoPlots(c, pts, [[0, "1"], [n - 1, "2"], [i3, "3"], [i3 + n, "4"]], `Rankine: η = ${nf(z.eta * 100)} %, w = ${nf(z.w)} kJ/kg, quality x₄ = ${nf(z.x4)}`, { logv: true, dome, extra: dome[0].concat(dome[1]).filter((q) => q.P >= v.Pc * 0.6 && q.P <= Pb * 1.6) }); } });

  // gas under a piston: P V^n = const between V1 and V2 (n = 0 constant pressure, 1 constant temperature, 1.4 no heat flow)
  const pisOf = (v) => { const P2 = v.P1 * (v.V1 / v.V2) ** v.n, W = Math.abs(v.n - 1) < 1e-6 ? v.P1 * v.V1 * Math.log(v.V2 / v.V1) : (P2 * v.V2 - v.P1 * v.V1) / (1 - v.n), dU = (P2 * v.V2 - v.P1 * v.V1) / (GAM - 1); return { P2, W, dU, Q: W + dU, T2: v.T1 * P2 * v.V2 / (v.P1 * v.V1) }; };
  const pisV = (v, t) => { const q = t % 5, f = q < 2 ? q / 2 : q < 2.5 ? 1 : q < 4.5 ? 1 - (q - 2.5) / 2 : 0; return v.V1 + (v.V2 - v.V1) * (0.5 - 0.5 * Math.cos(Math.PI * f)); };
  add("piston", { name: "Gas under a piston (P-v)", set: "therm", s: 0, pos: [4.2, 3.0], box: [-0.4, 0.6, 9.8, 5.8],
    v: [["P1", "Start pressure P₁", "kPa", 100, 10, 2000, 5], ["V1", "Start volume V₁", "L", 1, 0.1, 10, 0.05], ["V2", "End volume V₂", "L", 3, 0.1, 10, 0.05], ["n", "Process n: 0 const P, 1 const T, 1.4 no heat", "", 1.4, 0, 1.67, 0.01], ["T1", "Start temperature T₁", "K", 300, 100, 1500, 5, "st"]],
    st: (v, t) => { const V = pisV(v, t), P = v.P1 * (v.V1 / V) ** v.n, W = Math.abs(v.n - 1) < 1e-6 ? v.P1 * v.V1 * Math.log(V / v.V1) : (P * V - v.P1 * v.V1) / (1 - v.n), dU = (P * V - v.P1 * v.V1) / (GAM - 1); return { V, P, Tg: v.T1 * P * V / (v.P1 * v.V1), W, dU, Q: W + dU }; },
    ser: [["P", "Pressure P", "kPa"], ["V", "Volume V", "L"], ["Tg", "Temperature T", "K"]],
    en: [["W", "Work out", EC.KE], ["Q", "Heat in", EC.H], ["dU", "ΔU", EC.PE]], enT: "Energy so far (J)",
    out: [["P2", "End pressure P₂", "kPa", (v) => pisOf(v).P2], ["W", "Work done by the gas", "J", (v) => pisOf(v).W], ["Q", "Heat added", "J", (v) => pisOf(v).Q], ["dU", "Change in internal energy", "J", (v) => pisOf(v).dU], ["T2", "End temperature T₂", "K", (v) => pisOf(v).T2]],
    ro: (v) => { const z = pisOf(v); return T`P_2 = P_1\left(\frac{V_1}{V_2}\right)^n = ${tf(z.P2)}\ \mathrm{kPa}, \quad W = ${Math.abs(v.n - 1) < 1e-6 ? T`P_1V_1\ln\frac{V_2}{V_1}` : T`\frac{P_2V_2 - P_1V_1}{1 - n}`} = ${tf(z.W)}\ \mathrm{J}, \quad Q = ${tf(z.Q)}\ \mathrm{J}`; },
    draw: (c) => { const { g, v, u, fs } = c, q = PH.piston.st(v, c.t), Vm = Math.max(v.V1, v.V2), x0 = c.X0, yb = c.Y0 + 5.2 * u, W = 2.0 * u, Hm = 3.8 * u, H = q.V / Vm * Hm, yp = yb - H;
      const Tmin = Math.min(v.T1, pisOf(v).T2), Tmax = Math.max(v.T1, pisOf(v).T2), hq = Tmax - Tmin > 1 ? (q.Tg - Tmin) / (Tmax - Tmin) : 0.5;
      g.fillStyle = heat(0.15 + 0.7 * hq); g.globalAlpha = 0.6; g.fillRect(x0, yp, W, H); g.globalAlpha = 1;
      const rnd = (i) => { const x = Math.sin(i * 12.9898) * 43758.5453; return x - Math.floor(x); }, spd = Math.sqrt(q.Tg / 300);
      g.fillStyle = "#e9eef6"; for (let i = 0; i < 26; i++) { const a = rnd(i) * 6.28 + c.t * spd * (1 + rnd(i + 50)) * 2, px = x0 + 6 + (0.5 + 0.5 * Math.sin(a * 1.3 + i)) * (W - 12), py = yp + 6 + (0.5 + 0.5 * Math.cos(a + i * 0.7)) * Math.max(0, H - 12); g.beginPath(); g.arc(px, py, 2.2, 0, 7); g.fill(); }
      g.strokeStyle = "#cfd8e3"; g.lineWidth = 3; g.beginPath(); g.moveTo(x0, yb - Hm - 0.6 * u); g.lineTo(x0, yb); g.lineTo(x0 + W, yb); g.lineTo(x0 + W, yb - Hm - 0.6 * u); g.stroke();
      g.fillStyle = c.col; g.fillRect(x0 + 2, yp - 0.3 * u, W - 4, 0.3 * u); g.fillStyle = "#9aa7b3"; g.fillRect(x0 + W / 2 - 3, yp - 1.1 * u, 6, 0.8 * u);
      if (c.ar) c.vec(x0 + W / 2 + 0.55 * u, yp + 0.15 * u, 0, -0.9 * u * q.P / Math.max(v.P1, pisOf(v).P2), AC.F, "pA");
      c.text(g, `${nf(q.P)} kPa, ${nf(q.V)} L, ${nf(q.Tg)} K`, x0 + W / 2, yb + 0.45 * u, "#e9eef6", fs);
      const pts = []; for (let i = 0; i <= 60; i++) { const V = v.V1 + (v.V2 - v.V1) * i / 60; pts.push([V, v.P1 * (v.V1 / V) ** v.n]); }
      const area = pts.concat([[v.V2, 0]], [[v.V1, 0]]), P2 = pisOf(v).P2;
      FS.customPlot(g, x0 + W + 0.9 * u, c.Y0, 6.4 * u, 4.6 * u, { xr: [0, Vm * 1.1], yr: [0, Math.max(v.P1, P2) * 1.15], xl: "V (L)", yl: `P (kPa): ${v.n < 0.01 ? "constant pressure" : Math.abs(v.n - 1) < 0.01 ? "constant temperature" : Math.abs(v.n - GAM) < 0.02 ? "no heat flow" : "PVⁿ = const"}`, fs: Math.max(11, fs * 0.95),
        curves: [{ p: area, col: "rgba(0,0,0,0)", fill: "rgba(61,220,132,.18)" }, { p: pts, col: c.col, lw: 2.5 }], dots: [[q.V, q.P, "#ffd27f"]] });
      c.text(g, `shaded area = work ${nf(pisOf(v).W)} J`, x0 + W + 0.9 * u + 3.2 * u, c.Y0 + 4.6 * u + 0.45 * u, EC.KE, fs); } });

  // a bar between a hot and a cold end: transient conduction (series solution), heat flow at steady state
  const barOf = (v) => { const L = v.L, A = v.A * 1e-4, al = v.al * 1e-6, R = L / (v.k * A); return { R, Q: (v.Th - v.Tc) / R, q: v.k * (v.Th - v.Tc) / L, tau: L * L / (Math.PI * Math.PI * al) }; };
  const barT = (v, xi, tr) => { const al = v.al * 1e-6; let T = v.Th + (v.Tc - v.Th) * xi; for (let n = 1; n <= 40; n++) { const sg = n % 2 ? -1 : 1, b = 2 / (n * Math.PI) * ((v.T0 - v.Th) * (1 - sg) + (v.Tc - v.Th) * sg); T += b * Math.sin(n * Math.PI * xi) * Math.exp(-al * (n * Math.PI / v.L) ** 2 * tr); } return T; };
  const barTr = (v, t) => (t % 7) / 6 * 4 * barOf(v).tau;   // (6 s of animation = four time constants)
  add("bar", { name: "Heated bar (conduction)", set: "therm", s: 0, pos: [1.8, 6.4], box: [-1.4, -5.2, 11.6, 1.5],
    v: [["L", "Length L", "m", 0.3, 0.02, 2, 0.01], ["k", "Conductivity k", "W/m·K", 200, 0.1, 400, 1], ["A", "Cross-section A", "cm²", 4, 0.1, 100, 0.1], ["al", "Diffusivity α", "mm²/s", 84, 0.1, 120, 0.1], ["Th", "Hot end", "°C", 100, -50, 1000, 1], ["Tc", "Cold end", "°C", 20, -50, 1000, 1], ["T0", "Bar starts at", "°C", 20, -50, 1000, 1, "st"]],
    st: (v, t) => { const tr = barTr(v, t); return { Tm: barT(v, 0.5, tr), tr }; },
    ser: [["Tm", "Temperature at the middle", "°C"]],
    out: [["Q", "Heat flow (steady)", "W", (v) => barOf(v).Q], ["R", "Thermal resistance L/kA", "K/W", (v) => barOf(v).R], ["q", "Heat flux (steady)", "W/m²", (v) => barOf(v).q], ["tau", "Time constant L²/π²α", "s", (v) => barOf(v).tau], ["Tm", "Middle temperature (steady)", "°C", (v) => (v.Th + v.Tc) / 2]],
    ro: (v) => { const z = barOf(v); return T`\dot Q = \frac{T_h - T_c}{L/kA} = \frac{${tf(v.Th - v.Tc)}}{${tf(z.R)}} = ${tf(z.Q)}\ \mathrm{W}, \quad \tau = \frac{L^2}{\pi^2\alpha} = ${tf(z.tau)}\ \mathrm{s}`; },
    draw: (c) => { const { g, v, u, fs } = c, z = barOf(v), tr = barTr(v, c.t), x0 = c.X0, yb = c.Y0, Lp = 9.5 * u, hb = 0.7 * u, lo = Math.min(v.Th, v.Tc, v.T0), hi = Math.max(v.Th, v.Tc, v.T0), hq = (T) => hi - lo > 1e-9 ? (T - lo) / (hi - lo) : 0.5;
      g.fillStyle = heat(hq(v.Th)); g.fillRect(x0 - 1.0 * u, yb - 0.8 * u, 1.0 * u, 1.6 * u); g.fillStyle = heat(hq(v.Tc)); g.fillRect(x0 + Lp, yb - 0.8 * u, 1.0 * u, 1.6 * u);
      c.text(g, `${nf(v.Th)} °C`, x0 - 0.5 * u, yb + 1.15 * u, "#ff8a6b", fs); c.text(g, `${nf(v.Tc)} °C`, x0 + Lp + 0.5 * u, yb + 1.15 * u, "#6cc8ff", fs);
      const N = 60, prof = []; for (let i = 0; i < N; i++) { const xi = (i + 0.5) / N, T = barT(v, xi, tr); prof.push([xi * v.L, T]); g.fillStyle = heat(hq(T)); g.fillRect(x0 + i / N * Lp, yb - hb / 2, Lp / N + 0.6, hb); }
      g.strokeStyle = "rgba(255,255,255,.35)"; g.lineWidth = 1; g.strokeRect(x0, yb - hb / 2, Lp, hb);
      if (c.ar) for (let i = 1; i <= 4; i++) { const xi = i / 5, dT = (barT(v, xi + 0.01, tr) - barT(v, xi - 0.01, tr)) / 0.02, f = -dT / (v.Th - v.Tc || 1); if (Math.abs(f) > 0.03) c.vec(x0 + xi * Lp - 0.4 * u * Math.sign(f), yb, 0.8 * u * clamp(f, -1.5, 1.5), 0, "#ffd166", null); }
      c.text(g, `t = ${nf(tr, 2)} s · steady heat flow ${nf(z.Q)} W`, x0 + Lp / 2, yb + 1.15 * u, "#e9eef6", fs);
      const steady = [[0, v.Th], [v.L, v.Tc]];
      FS.customPlot(g, x0, yb - 5.0 * u, 8.2 * u, 3.6 * u, { xr: [0, v.L], yr: [lo, hi], xl: "x (m)", yl: "T (°C) along the bar; dashed: steady", fs: Math.max(11, fs * 0.95), curves: [{ p: steady, col: "rgba(255,255,255,.45)", lw: 1.5, dash: [5, 4] }, { p: [[0, v.Th]].concat(prof, [[v.L, v.Tc]]), col: c.col, lw: 2.5 }] }); } });

  // water in a pipe: Reynolds number, friction factor (laminar 64/Re, else Swamee-Jain), head losses
  const pipeOf = (v) => { const D = v.D / 1000, nu = v.nu * 1e-6, Re = v.V * D / nu, f = Re < 2300 ? 64 / Math.max(Re, 1e-9) : 0.25 / Math.log10(v.eps / 1000 / (3.7 * D) + 5.74 / Re ** 0.9) ** 2, hv = v.V * v.V / (2 * G0), hf = f * v.Lp / D * hv, hm = v.K * hv, Q = v.V * Math.PI * D * D / 4;
    return { Re, f, hv, hf, hm, Q, dp: 1000 * G0 * (hf + hm) / 1000, Pw: 1000 * G0 * Q * (hf + hm), lam: Re < 2300 }; };
  const pipeSt = new WeakMap();
  add("pipe", { name: "Pipe flow with losses", set: "therm", s: 0, pos: [2.4, 7.6], box: [-0.4, -4.2, 11, 1.1],
    v: [["V", "Mean speed V", "m/s", 1.5, 0.01, 6, 0.01], ["D", "Diameter D", "mm", 50, 5, 500, 1], ["Lp", "Length L", "m", 30, 1, 500, 1], ["eps", "Wall roughness ε", "mm", 0.045, 0, 3, 0.005], ["K", "Fittings and valves ΣK", "", 2, 0, 30, 0.1], ["nu", "Viscosity ν (water 1.0)", "mm²/s", 1, 0.1, 500, 0.1]],
    st: (v) => { const z = pipeOf(v); return { hv: G0 * z.hv, hf: G0 * z.hf, hm: G0 * z.hm }; },
    en: [["hv", "Speed", EC.KE], ["hf", "Friction", EC.H], ["hm", "Fittings", "#ffb340"]], enT: "Energy per kg (J/kg)",
    out: [["Re", "Reynolds number", "", (v) => pipeOf(v).Re], ["f", "Friction factor f", "", (v) => pipeOf(v).f], ["hf", "Friction head loss", "m", (v) => pipeOf(v).hf], ["hm", "Fittings head loss", "m", (v) => pipeOf(v).hm], ["dp", "Pressure drop", "kPa", (v) => pipeOf(v).dp], ["Q", "Flow rate", "L/s", (v) => pipeOf(v).Q * 1000], ["Pw", "Pump power to overcome it", "W", (v) => pipeOf(v).Pw]],
    ro: (v) => { const z = pipeOf(v); return T`Re = \frac{VD}{\nu} = ${tf(z.Re)}\ (${z.lam ? "laminar" : "turbulent"}),\ f = ${tf(z.f)}, \quad h_L = \left(f\frac{L}{D} + \Sigma K\right)\frac{V^2}{2g} = ${tf(z.hf + z.hm)}\ \mathrm{m}, \quad \Delta p = ${tf(z.dp)}\ \mathrm{kPa}`; },
    draw: (c) => { const { g, v, u, fs, o } = c, z = pipeOf(v), x0 = c.X0, yc = c.Y0, Lp = 10.2 * u, R = 0.55 * u, xv = x0 + Lp * 0.5;
      g.fillStyle = "rgba(51,181,255,.18)"; g.fillRect(x0, yc - R, Lp, 2 * R); g.strokeStyle = "#cfd8e3"; g.lineWidth = 3; g.beginPath(); g.moveTo(x0, yc - R); g.lineTo(x0 + Lp, yc - R); g.moveTo(x0, yc + R); g.lineTo(x0 + Lp, yc + R); g.stroke();
      g.fillStyle = "#ffb340"; g.beginPath(); g.moveTo(xv - 0.3 * u, yc - R - 0.35 * u); g.lineTo(xv + 0.3 * u, yc - R - 0.35 * u); g.lineTo(xv, yc - R); g.closePath(); g.fill(); c.text(g, `ΣK = ${nf(v.K)}`, xv, yc + R + 0.45 * u, "#ffb340", fs);
      const st = pipeSt.get(o) || { p: [], last: c.t }; pipeSt.set(o, st); const dt = clamp(c.t - st.last, 0, 0.1); st.last = c.t; while (st.p.length < 90) st.p.push([Math.random(), Math.random() * 2 - 1]);
      const prof = (r) => z.lam ? 2 * (1 - r * r) : 1.224 * Math.pow(Math.max(0, 1 - Math.abs(r)), 1 / 7);
      g.fillStyle = "#e9eef6"; for (const q of st.p) { q[0] += prof(q[1]) * 0.35 * dt; if (q[0] > 1) { q[0] -= 1; q[1] = Math.random() * 2 - 1; } g.beginPath(); g.arc(x0 + q[0] * Lp, yc + q[1] * (R - 4), 2, 0, 7); g.fill(); }
      const xs = x0 + 0.6 * u; g.strokeStyle = "#7fe7ff"; g.lineWidth = 2; g.beginPath(); for (let i = 0; i <= 30; i++) { const r = -1 + 2 * i / 30; g.lineTo(xs + prof(r) * 0.45 * u, yc + r * (R - 2)); } g.stroke();
      const tot = z.hf + z.hm + z.hv, H0 = 3.4 * u, sc = tot > 0 ? 2.8 * u / tot : 0, xs4 = [0, 1 / 3, 0.49, 0.51, 2 / 3, 1], hgl = (xi) => z.hf + z.hm - z.hf * xi - (xi > 0.5 ? z.hm : 0);
      g.strokeStyle = "rgba(127,231,255,.6)"; g.setLineDash([5, 4]); g.lineWidth = 1.5; g.beginPath(); xs4.forEach((xi, i) => { const y = yc - R - 0.5 * u - (hgl(xi) + z.hv) * sc; i ? g.lineTo(x0 + xi * Lp, y) : g.moveTo(x0 + xi * Lp, y); }); g.stroke(); g.setLineDash([]);
      for (const xi of [0.08, 1 / 3, 2 / 3, 0.92]) { const x = x0 + xi * Lp, h = hgl(xi) * sc + 0.5 * u; g.strokeStyle = "rgba(255,255,255,.5)"; g.lineWidth = 1.5; g.strokeRect(x - 0.12 * u, yc - R - H0 + 0.2 * u, 0.24 * u, H0 - 0.2 * u); g.fillStyle = "rgba(51,181,255,.75)"; g.fillRect(x - 0.1 * u, yc - R - h, 0.2 * u, h); }
      c.text(g, `Re = ${nf(z.Re)} (${z.lam ? "laminar" : "turbulent"}), f = ${nf(z.f)}, Δp = ${nf(z.dp)} kPa`, x0 + Lp / 2, yc - R - H0 - 0.25 * u, "#e9eef6", fs);
      if (c.ar) c.vec(x0 - 0.2 * u, yc, 1.0 * u, 0, AC.v, `V = ${nf(v.V)} m/s`); } });

  FS.CUSTOM_SETS = [["classic", "Classic"], ["found", "Foundations"], ["stat", "Statics & materials"], ["therm", "Thermal-fluids"]];
  if (typeof module !== "undefined") module.exports = FS;
})();
