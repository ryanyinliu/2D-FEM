/* Copyright (c) 2026 Ryan Liu. All rights reserved. Multiphysics Studio Student - proprietary; see LICENSE.md.
   Copying, redistributing or reselling this file or the app is prohibited without written permission. */
/* customanim.js - teachers' own animations for lessons and problems.
   An animation is { type: "custom", title, dur, loop, vars: [{ k, label, unit, min, max, step, def }], params: { k: value },
   sliders: [{ k, min, max }], note: "text with {k}", objs: [obj] } drawn on a 16 × 9 stage (stage units).
   Drawn objects move between keyframes:
     { id, kind: "rect"|"circle"|"line"|"arrow"|"text", col, w, h | r | dx, dy | text, size, label,
       keys: [{ t, x, y, rot, sc, a }] }            (one key = it stands still; positions in stage units, rot in degrees)
   Physics objects move by simple physics, their values fixed or tied to one of the animation's values ("$k"):
     { id, kind: "phys", ph: "spring"|"pendulum"|"projectile"|"atwood"|"beam"|"flow"|"wave", x, y, s (stage units per
       metre), col, v: { name: number | "$k" } }
   FS.customAnim(spec) gives the same kind of object as FS.LESSON_ANIMS entries (name, params, draw, readout). */
var FS = (typeof FS !== "undefined") ? FS : {};
(function () {
  "use strict";
  const T = String.raw, D2R = Math.PI / 180;
  const STW = 16, STH = 9;
  FS.CUSTOM_COLS = ["#7fe7ff", "#ffb340", "#ff5a36", "#3ddc84", "#c77dff", "#e9eef6", "#9aa7b3", "#33b5ff"];
  const nf = (x, d) => { if (!isFinite(x)) return "∞"; const a = Math.abs(x); return a !== 0 && (a >= 1e5 || a < 1e-3) ? x.toExponential((d || 3) - 1) : String(+x.toPrecision(d || 3)); };
  const tf = (x, d) => { const s = nf(x, d); return s.includes("e") ? s.replace(/e([+-]?)(\d+)/, (m, sg, e) => `\\times10^{${sg === "-" ? "-" : ""}${+e}}`) : s; };
  const texT = (s) => String(s).replace(/[\\{}$&#^_%~]/g, (m) => ({ "\\": "\\backslash ", "~": "\\sim " }[m] || "\\" + m));

  /* ---------------------------------------------------------------- physics objects */
  // v: [key, label, unit, default, min, max, step]
  const PH = {
    spring: { name: "Spring and mass", v: [["m", "Mass m", "kg", 1, 0.1, 10, 0.1], ["k", "Spring stiffness k", "N/m", 20, 1, 200, 1], ["c", "Damping c", "N·s/m", 0, 0, 10, 0.1], ["A", "Pulled down by", "m", 0.3, 0, 1, 0.01, "st"], ["v0", "Start speed (down)", "m/s", 0, -3, 3, 0.05, "st"]], s: 2.2, set: "classic" },
    pendulum: { name: "Pendulum", v: [["L", "Length L", "m", 1, 0.1, 3, 0.05], ["g", "Gravity g", "m/s²", 9.81, 1, 25, 0.01], ["m", "Bob mass m", "kg", 1, 0.1, 10, 0.1], ["th", "Released at θ₀", "°", 30, 1, 170, 1, "st"], ["w0", "Start swing speed ω₀", "°/s", 0, -360, 360, 5, "st"]], s: 2.8, set: "classic" },
    projectile: { name: "Thrown ball", v: [["g", "Gravity g", "m/s²", 9.81, 1, 25, 0.01], ["m", "Ball mass m", "kg", 0.5, 0.05, 10, 0.05], ["u", "Launch speed v₀", "m/s", 10, 1, 40, 0.5, "st"], ["ang", "Launch angle", "°", 45, 1, 89, 1, "st"]], s: 0, set: "classic" },
    atwood: { name: "Pulley with two masses", v: [["m1", "Mass m₁ (left)", "kg", 2, 0.1, 10, 0.1], ["m2", "Mass m₂ (right)", "kg", 1, 0.1, 10, 0.1], ["g", "Gravity g", "m/s²", 9.81, 1, 25, 0.01]], s: 2.5, set: "classic" },
    beam: { name: "Loaded beam", v: [["F", "Tip load F", "N", 500, 0, 5000, 10], ["L", "Length L", "m", 2, 0.5, 5, 0.1], ["EI", "Bending stiffness EI", "N·m²", 20000, 1000, 200000, 1000]], s: 0, set: "classic" },
    flow: { name: "Flow past a cylinder", v: [["U", "Flow speed U", "m/s", 1, 0.1, 5, 0.1], ["R", "Cylinder radius R", "m", 0.5, 0.1, 1.5, 0.05]], s: 2, set: "classic" },
    wave: { name: "Travelling wave", v: [["A", "Amplitude A", "m", 0.3, 0, 1, 0.01], ["lam", "Wavelength λ", "m", 2, 0.2, 6, 0.1], ["f", "Frequency f", "Hz", 0.5, 0.05, 3, 0.05]], s: 1.6, set: "classic" },
  };
  FS.CUSTOM_PHYS = PH;
  // the value of a physics object's quantity: a number, or one of the animation's values ("$k")
  const val = (o, key, P) => { const x = o.v && o.v[key]; if (typeof x === "string" && x[0] === "$") { const v = +P[x.slice(1)]; return isFinite(v) ? v : PH[o.ph].v.find((q) => q[0] === key)[3]; } return x != null && isFinite(+x) ? +x : PH[o.ph].v.find((q) => q[0] === key)[3]; };
  const vals = (o, P) => Object.fromEntries(PH[o.ph].v.map((q) => [q[0], val(o, q[0], P)]));
  // pendulum: θ(t) by RK4 for the full (not small-angle) equation, tabulated per set of values (start angle and swing speed)
  const pendMemo = new Map();
  const pendTable = (L, th0, g, w0) => { const key = [L, th0, g, w0 || 0].join("|"); let tb = pendMemo.get(key); if (tb) return tb;
    const dt = 1 / 240, n = 240 * 60, th = new Float32Array(n), om = new Float32Array(n); let a = th0 * D2R, w = (w0 || 0) * D2R; const f = (x) => -g / L * Math.sin(x);
    for (let i = 0; i < n; i++) { th[i] = a; om[i] = w; const k1a = w, k1w = f(a), k2a = w + dt / 2 * k1w, k2w = f(a + dt / 2 * k1a), k3a = w + dt / 2 * k2w, k3w = f(a + dt / 2 * k2a), k4a = w + dt * k3w, k4w = f(a + dt * k3a);
      a += dt / 6 * (k1a + 2 * k2a + 2 * k3a + k4a); w += dt / 6 * (k1w + 2 * k2w + 2 * k3w + k4w); }
    const mx = []; for (let i = 2; i < n && mx.length < 2; i++) if (th[i - 1] > th[i - 2] && th[i - 1] >= th[i]) mx.push(i - 1);   // a swing: one far-right turning point to the next
    let T = mx.length === 2 ? (mx[1] - mx[0]) * dt : mx.length === 1 && !w0 ? mx[0] * dt : NaN;
    if (!isFinite(T)) for (let i = 1; i < n; i++) if (Math.abs(th[i] - th[0]) >= 2 * Math.PI) { T = i * dt; break; }   // (over the top: one full turn)
    tb = { th, om, dt, T }; if (pendMemo.size > 30) pendMemo.delete(pendMemo.keys().next().value); pendMemo.set(key, tb); return tb; };
  const pendAt = (v, t) => { const tb = pendTable(v.L, v.th, v.g, v.w0), i = Math.min(tb.th.length - 1, Math.max(0, Math.floor(t / tb.dt))); return [tb.th[i], tb.om[i], tb]; };
  // spring: displacement (down) and speed at t, from the pull A and start speed v0, any damping
  const springAt = (v, t) => { const wn = Math.sqrt(v.k / v.m), z = v.c / (2 * Math.sqrt(v.k * v.m)), A = v.A, v0 = v.v0 || 0;
    const X = (q) => { if (z < 0.999) { const wd = wn * Math.sqrt(1 - z * z); return Math.exp(-z * wn * q) * (A * Math.cos(wd * q) + (v0 + z * wn * A) / wd * Math.sin(wd * q)); }
      if (z <= 1.001) return Math.exp(-wn * q) * (A + (v0 + wn * A) * q);
      const r1 = -wn * (z - Math.sqrt(z * z - 1)), r2 = -wn * (z + Math.sqrt(z * z - 1)), c1 = (v0 - r2 * A) / (r1 - r2); return c1 * Math.exp(r1 * q) + (A - c1) * Math.exp(r2 * q); };
    const h = 1e-4; return [X(t), (X(t + h) - X(Math.max(0, t - h))) / (t > h ? 2 * h : h)]; };
  const projAt = (v, t) => { const a = v.ang * D2R, tf0 = 2 * v.u * Math.sin(a) / v.g, tt = Math.min(t % (tf0 + 0.8), tf0); return { x: v.u * Math.cos(a) * tt, y: v.u * Math.sin(a) * tt - 0.5 * v.g * tt * tt, vx: v.u * Math.cos(a), vy: v.u * Math.sin(a) - v.g * tt, tf0, tt }; };
  const atwAt = (v, t) => { const a = (v.m1 - v.m2) * v.g / (v.m1 + v.m2), d = 1.2, tEnd = Math.abs(a) > 1e-9 ? Math.sqrt(2 * d / Math.abs(a)) : 1e9, tt = Math.abs(a) > 1e-9 ? t % (tEnd + 0.6) : 0, q = Math.min(tt, tEnd); return { a, y: 0.5 * a * q * q, sp: Math.abs(a) * q, d }; };
  // flow round a cylinder (potential flow): velocity at (x, y) relative to the centre, in metres
  const potVel = (U, R, x, y) => { const r2 = x * x + y * y, R2 = R * R; if (r2 < R2) return [0, 0]; const q = R2 / (r2 * r2); return [U * (1 - q * (x * x - y * y)), -U * q * 2 * x * y]; };
  const flowState = new WeakMap();

  // what each physics object reports (LaTeX)
  function physReadout(o, P) {
    const v = vals(o, P); if (PH[o.ph].ro) return PH[o.ph].ro(v);
    switch (o.ph) {
      case "spring": { const wn = Math.sqrt(v.k / v.m); return T`T = 2\pi\sqrt{\frac{m}{k}} = 2\pi\sqrt{\frac{${tf(v.m)}}{${tf(v.k)}}} = ${tf(2 * Math.PI / wn)}\ \mathrm{s}` + (v.c > 0 ? T`,\ \ \zeta = \frac{c}{2\sqrt{km}} = ${tf(v.c / (2 * Math.sqrt(v.k * v.m)))}` : ""); }
      case "pendulum": { const tb = pendTable(v.L, v.th, v.g, v.w0); return T`T \approx 2\pi\sqrt{\frac{L}{g}} = ${tf(2 * Math.PI * Math.sqrt(v.L / v.g))}\ \mathrm{s}\ \ (\text{at } ${tf(v.th)}^\circ\text{: } ${tf(tb.T)}\ \mathrm{s})`; }
      case "projectile": { const a = v.ang * D2R; return T`R = \frac{v_0^2 \sin 2\theta}{g} = ${tf(v.u * v.u * Math.sin(2 * a) / v.g)}\ \mathrm{m}, \quad h = \frac{(v_0 \sin\theta)^2}{2g} = ${tf((v.u * Math.sin(a)) ** 2 / (2 * v.g))}\ \mathrm{m}`; }
      case "atwood": { const a = (v.m1 - v.m2) * v.g / (v.m1 + v.m2); return T`a = \frac{(m_1 - m_2)\,g}{m_1 + m_2} = ${tf(a)}\ \mathrm{m/s^2}, \quad T = \frac{2 m_1 m_2 g}{m_1 + m_2} = ${tf(2 * v.m1 * v.m2 * v.g / (v.m1 + v.m2))}\ \mathrm{N}`; }
      case "beam": return T`\delta = \frac{F L^3}{3 E I} = \frac{${tf(v.F)} \times ${tf(v.L)}^3}{3 \times ${tf(v.EI)}} = ${tf(v.F * v.L ** 3 / (3 * v.EI) * 1000)}\ \mathrm{mm}`;
      case "flow": return T`u_\text{max} = 2U = ${tf(2 * v.U)}\ \mathrm{m/s}\ \text{(over the top and bottom)}`;
      case "wave": return T`v = f\lambda = ${tf(v.f)} \times ${tf(v.lam)} = ${tf(v.f * v.lam)}\ \mathrm{m/s}`;
    }
    return "";
  }

  // what each classic object can show over time (live graph), its energies (bars) and the numbers it works out (answers)
  const G0 = 9.81, EC = { KE: "#3ddc84", PE: "#33b5ff", H: "#ff5a36", R: "#c77dff" };
  FS.CUSTOM_EC = EC;
  Object.assign(PH.spring, { pos: [3, 1],
    st: (v, t) => { const [x, xd] = springAt(v, t); return { x, vel: xd, KE: 0.5 * v.m * xd * xd, PE: 0.5 * v.k * x * x, H: Math.max(0, 0.5 * v.k * v.A * v.A + 0.5 * v.m * (v.v0 || 0) ** 2 - 0.5 * v.m * xd * xd - 0.5 * v.k * x * x) }; },
    ser: [["x", "Stretch x", "m"], ["vel", "Speed v", "m/s"], ["KE", "Kinetic energy", "J"], ["PE", "Spring energy", "J"]],
    en: [["KE", "KE", EC.KE], ["PE", "Spring", EC.PE], ["H", "Lost", EC.H]],
    out: [["T", "Period T", "s", (v) => 2 * Math.PI * Math.sqrt(v.m / v.k)], ["fn", "Frequency f", "Hz", (v) => Math.sqrt(v.k / v.m) / (2 * Math.PI)], ["vmax", "Top speed", "m/s", (v) => Math.hypot(v.A * Math.sqrt(v.k / v.m), v.v0 || 0)], ["zeta", "Damping ratio ζ", "", (v) => v.c / (2 * Math.sqrt(v.k * v.m))]] });
  Object.assign(PH.pendulum, { pos: [8, 1.2],
    st: (v, t) => { const [th, om] = pendAt(v, t); return { th: th / D2R, om: om / D2R, KE: 0.5 * v.m * (v.L * om) ** 2, PE: v.m * v.g * v.L * (1 - Math.cos(th)) }; },
    ser: [["th", "Angle θ", "°"], ["om", "Swing speed ω", "°/s"], ["KE", "Kinetic energy", "J"], ["PE", "Potential energy", "J"]],
    en: [["KE", "KE", EC.KE], ["PE", "PE", EC.PE]],
    out: [["T", "Period (full swing)", "s", (v) => pendTable(v.L, v.th, v.g, v.w0).T], ["T0", "Period, small swings", "s", (v) => 2 * Math.PI * Math.sqrt(v.L / v.g)], ["vb", "Speed at the bottom", "m/s", (v) => Math.sqrt(2 * v.g * v.L * (1 - Math.cos(v.th * D2R)) + (v.L * v.w0 * D2R) ** 2)]] });
  Object.assign(PH.projectile, { pos: [1, 8],
    st: (v, t) => { const q = projAt(v, t); return { x: q.x, y: q.y, vy: q.vy, sp: Math.hypot(q.vx, q.vy), KE: 0.5 * v.m * (q.vx * q.vx + q.vy * q.vy), PE: v.m * v.g * q.y }; },
    ser: [["y", "Height y", "m"], ["x", "Distance x", "m"], ["vy", "Upward speed", "m/s"], ["sp", "Speed", "m/s"]],
    en: [["KE", "KE", EC.KE], ["PE", "PE", EC.PE]],
    out: [["R", "Range", "m", (v) => v.u * v.u * Math.sin(2 * v.ang * D2R) / v.g], ["H", "Top height", "m", (v) => (v.u * Math.sin(v.ang * D2R)) ** 2 / (2 * v.g)], ["tf", "Time in the air", "s", (v) => 2 * v.u * Math.sin(v.ang * D2R) / v.g]] });
  Object.assign(PH.atwood, { pos: [8, 1.5],
    st: (v, t) => { const q = atwAt(v, t), KE = 0.5 * (v.m1 + v.m2) * q.sp * q.sp; return { y: q.y, sp: q.sp, KE, PE: Math.abs(v.m1 - v.m2) * v.g * q.d - KE }; },
    ser: [["y", "m₁ moved down", "m"], ["sp", "Speed", "m/s"]],
    en: [["KE", "KE", EC.KE], ["PE", "PE left", EC.PE]],
    out: [["a", "Acceleration a", "m/s²", (v) => Math.abs(v.m1 - v.m2) * v.g / (v.m1 + v.m2)], ["T", "Rope tension", "N", (v) => 2 * v.m1 * v.m2 * v.g / (v.m1 + v.m2)]] });
  Object.assign(PH.beam, { pos: [1.5, 3.5], out: [["d", "Tip deflection", "mm", (v) => v.F * v.L ** 3 / (3 * v.EI) * 1000], ["M", "Moment at the wall", "N·m", (v) => v.F * v.L]] });
  Object.assign(PH.flow, { pos: [8, 4.5], out: [["umax", "Top speed (2U)", "m/s", (v) => 2 * v.U]] });
  Object.assign(PH.wave, { pos: [1, 4.5],
    st: (v, t) => ({ y: -v.A * Math.sin(-2 * Math.PI * v.f * t) }), ser: [["y", "Height at the start", "m"]],
    out: [["c", "Wave speed", "m/s", (v) => v.f * v.lam], ["T", "Period", "s", (v) => 1 / v.f]] });
  // every number the animation's physics objects work out, for answers: [{ id: "o1:T", label, unit, value }]
  FS.customOutputs = function (spec, P) {
    const Pv = Object.assign(FS.customDefaults(spec), P || {}), r = [];
    (spec.objs || []).filter((o) => o.kind === "phys" && PH[o.ph]).forEach((o) => { const v = vals(o, Pv); (PH[o.ph].out || []).forEach(([k, l, un, f]) => { let x; try { x = f(v); } catch (e) { x = NaN; } r.push({ id: o.id + ":" + k, label: `${PH[o.ph].name}: ${l}`, unit: un, value: x }); }); });
    return r;
  };
  FS.customAnswer = (spec, id, P) => { const q = spec && spec.type === "custom" ? FS.customOutputs(spec, P).find((x) => x.id === id) : null; return q && isFinite(q.value) ? +q.value.toPrecision(4) : NaN; };

  /* ---------------------------------------------------------------- drawing */
  const arrow = (g, x0, y0, x1, y1, col, w, head) => {
    const a = Math.atan2(y1 - y0, x1 - x0), L = Math.hypot(x1 - x0, y1 - y0), hd = Math.min(head || 9, L * 0.5);
    g.strokeStyle = g.fillStyle = col; g.lineWidth = w || 2; g.lineCap = "round";
    g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1 - hd * 0.7 * Math.cos(a), y1 - hd * 0.7 * Math.sin(a)); g.stroke();
    g.beginPath(); g.moveTo(x1, y1); g.lineTo(x1 - hd * Math.cos(a - 0.42), y1 - hd * Math.sin(a - 0.42)); g.lineTo(x1 - hd * Math.cos(a + 0.42), y1 - hd * Math.sin(a + 0.42)); g.closePath(); g.fill();
  };
  const text = (g, s, x, y, col, px, align) => { g.font = `600 ${px}px system-ui`; g.textAlign = align || "center"; g.textBaseline = "middle"; const w = g.measureText(s).width;
    const x0 = align === "left" ? x : align === "right" ? x - w : x - w / 2; g.fillStyle = "rgba(5,9,18,.78)"; g.fillRect(x0 - 4, y - px * 0.7, w + 8, px * 1.4); g.fillStyle = col; g.fillText(s, x, y); };
  const ease = (u) => u * u * (3 - 2 * u);
  // a drawn object's pose at time t (between its keyframes)
  FS.customPose = function (o, t) {
    const ks = (o.keys || []).slice().sort((a, b) => a.t - b.t); if (!ks.length) return { x: 8, y: 4.5, rot: 0, sc: 1, a: 1 };
    const full = (k) => ({ x: +k.x || 0, y: +k.y || 0, rot: +k.rot || 0, sc: k.sc == null ? 1 : +k.sc, a: k.a == null ? 1 : +k.a });
    if (t <= ks[0].t || ks.length === 1) return full(ks[0]); if (t >= ks[ks.length - 1].t) return full(ks[ks.length - 1]);
    let i = 0; while (i < ks.length - 2 && t > ks[i + 1].t) i++;
    const a = full(ks[i]), b = full(ks[i + 1]), u = ease((t - ks[i].t) / Math.max(1e-9, ks[i + 1].t - ks[i].t));
    return { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u, rot: a.rot + (b.rot - a.rot) * u, sc: a.sc + (b.sc - a.sc) * u, a: a.a + (b.a - a.a) * u };
  };
  const fillOf = (o) => o.col || FS.CUSTOM_COLS[0];
  function drawShape(g, o, t, S) {
    const p = FS.customPose(o, t), u = S.u; g.save(); g.globalAlpha = Math.max(0, Math.min(1, p.a)); g.translate(S.X(p.x), S.Y(p.y)); g.rotate(p.rot * D2R); g.scale(p.sc, p.sc);
    const col = fillOf(o); g.fillStyle = col; g.strokeStyle = col;
    if (o.kind === "rect") { const w = (+o.w || 1) * u, h = (+o.h || 1) * u; g.fillRect(-w / 2, -h / 2, w, h); }
    else if (o.kind === "circle") { g.beginPath(); g.arc(0, 0, (+o.r || 0.5) * u, 0, 7); g.fill(); }
    else if (o.kind === "line") { g.lineWidth = Math.max(2, 0.08 * u); g.lineCap = "round"; g.beginPath(); g.moveTo(0, 0); g.lineTo((+o.dx || 2) * u, (+o.dy || 0) * u); g.stroke(); }
    else if (o.kind === "arrow") arrow(g, 0, 0, (+o.dx || 2) * u, (+o.dy || 0) * u, col, Math.max(2, 0.08 * u), Math.max(8, 0.35 * u));
    else if (o.kind === "text") { g.font = `600 ${Math.max(8, (+o.size || 0.5) * u)}px system-ui`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(o.text || "Text", 0, 0); }
    g.restore();
    if (o.label && o.kind !== "text") text(g, o.label, S.X(p.x), S.Y(p.y) - ((o.kind === "circle" ? +o.r || 0.5 : o.kind === "rect" ? (+o.h || 1) / 2 : 0.3) * p.sc + 0.35) * u, col, Math.max(10, 0.32 * u));
  }
  const TEXT = text, NOOP = () => {};
  // the colours of arrows: forces, the weight, supports and contact, friction, speeds
  const AC = { F: "#ff5a36", w: "#ff9a6b", n: "#33b5ff", f: "#ffd166", v: "#3ddc84" };
  FS.CUSTOM_AC = AC;
  // an arrow from (x0, y0) by (dx, dy) pixels with a label at its tip
  const vecA = (g, x0, y0, dx, dy, col, lab, fs, tx) => { if (!(Math.hypot(dx, dy) >= 4)) return; arrow(g, x0, y0, x0 + dx, y0 + dy, col, 2.5, Math.max(8, fs * 0.8));
    if (lab) tx(g, lab, x0 + dx + (Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 6 : -6) : 0), y0 + dy + (Math.abs(dy) >= Math.abs(dx) ? (dy > 0 ? fs * 0.8 : -fs * 0.8) : 0), col, fs * 0.92, Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "left" : "right") : "center"); };
  function drawPhys(g, o, t, P, S) {
    const K = PH[o.ph], v = vals(o, P), u = S.u, col = fillOf(o), X0 = S.X(+o.x || 0), Y0 = S.Y(+o.y || 0), fs = Math.max(11, 0.3 * u * (+o.fz || 1));
    const text = o.lab === false ? NOOP : TEXT, ar = !!o.arr, vv = (x0, y0, dx, dy, c, l) => vecA(g, x0, y0, dx, dy, c, l, fs, text);
    let s = (+o.s || K.s || 2) * u;   // pixels per metre
    g.lineCap = "round"; g.lineJoin = "round";
    if (K.draw) K.draw({ g, o, v, t, u, s: +o.s ? s : 0, X0, Y0, col, fs, text, arrow, vec: vv, ar, S, nf });
    else if (o.ph === "spring") {
      const [x, xd] = springAt(v, t), wn = Math.sqrt(v.k / v.m);
      const L0 = 1.2, yEnd = Y0 + (L0 + x) * s, bw = 0.45 * s * Math.cbrt(v.m);
      g.fillStyle = "#2a3346"; g.fillRect(X0 - 0.5 * s, Y0 - 10, s, 10);
      g.strokeStyle = "#9aa7b3"; g.lineWidth = 2; g.beginPath(); g.moveTo(X0, Y0); const n = 14; for (let i = 1; i < n; i++) g.lineTo(X0 + (i % 2 ? 1 : -1) * 0.13 * s, Y0 + (yEnd - Y0) * i / n); g.lineTo(X0, yEnd); g.stroke();
      g.fillStyle = col; g.fillRect(X0 - bw / 2, yEnd, bw, bw * 0.8);
      g.strokeStyle = "rgba(255,255,255,.3)"; g.setLineDash([4, 4]); g.beginPath(); g.moveTo(X0 + bw, Y0 + L0 * s + bw * 0.4); g.lineTo(X0 + bw * 1.8, Y0 + L0 * s + bw * 0.4); g.stroke(); g.setLineDash([]);
      if (ar) { const W = v.m * 9.81, Fs = W + v.k * x + v.c * xd, sc = 1.3 * u / Math.max(W + v.k * Math.abs(v.A) + 1e-9, W * 1.2), vm = Math.max(1e-6, Math.hypot(v.A * wn, v.v0 || 0));
        vv(X0, yEnd + bw * 0.8, 0, W * sc, AC.w, "mg"); vv(X0 - bw * 0.25, yEnd, 0, -Fs * sc, AC.n, "spring"); vv(X0 - bw / 2 - 8, yEnd + bw * 0.4, 0, xd / vm * 1.1 * u, AC.v, "v"); }
      text(g, `m = ${nf(v.m)} kg, k = ${nf(v.k)} N/m`, X0 + bw * 0.8, yEnd + bw * 0.4, col, fs, "left");
      text(g, `T = ${nf(2 * Math.PI / wn)} s`, X0, Y0 - 10 - fs, "#e9eef6", fs);
    } else if (o.ph === "pendulum") {
      const [th, om, tb] = pendAt(v, t), bx = X0 + Math.sin(th) * v.L * s, by = Y0 + Math.cos(th) * v.L * s, r = Math.max(6, 0.12 * s);
      g.fillStyle = "#2a3346"; g.fillRect(X0 - 0.4 * s, Y0 - 8, 0.8 * s, 8);
      g.strokeStyle = "rgba(255,255,255,.25)"; g.setLineDash([4, 4]); g.beginPath(); g.moveTo(X0, Y0); g.lineTo(X0, Y0 + v.L * s * 1.05); g.stroke(); g.setLineDash([]);
      g.strokeStyle = "#cfd8e3"; g.lineWidth = 2; g.beginPath(); g.moveTo(X0, Y0); g.lineTo(bx, by); g.stroke(); g.fillStyle = col; g.beginPath(); g.arc(bx, by, r, 0, 7); g.fill();
      if (ar) { const W = v.m * v.g, Tn = v.m * (v.g * Math.cos(th) + v.L * om * om), wmax = Math.sqrt(2 * v.g / v.L * (1 - Math.cos(v.th * D2R)) + (v.w0 * D2R) ** 2) || 1, sc = 1.2 * u / (v.m * (v.g + v.L * wmax * wmax));
        vv(bx, by, 0, W * sc, AC.w, "mg"); vv(bx, by, (X0 - bx) / (v.L * s) * Tn * sc, (Y0 - by) / (v.L * s) * Tn * sc, AC.n, "T"); vv(bx, by, Math.cos(th) * om / wmax * 1.1 * u, -Math.sin(th) * om / wmax * 1.1 * u, AC.v, "v"); }
      text(g, `θ = ${nf(th / D2R, 2)}°`, bx + r + 6, by, col, fs, "left"); text(g, `L = ${nf(v.L)} m, T = ${nf(tb.T)} s`, X0, Y0 - 8 - fs, "#e9eef6", fs);
    } else if (o.ph === "projectile") {
      const a = v.ang * D2R, R = v.u * v.u * Math.sin(2 * a) / v.g, Hm = (v.u * Math.sin(a)) ** 2 / (2 * v.g), q = projAt(v, t), tf0 = q.tf0;
      if (!(+o.s)) s = Math.min((STW - 1 - (+o.x || 0)) * u / Math.max(R, 1e-6), ((+o.y || 0) - 0.6) * u / Math.max(Hm, 1e-6));
      const px = (w) => X0 + v.u * Math.cos(a) * w * s, py = (w) => Y0 - (v.u * Math.sin(a) * w - 0.5 * v.g * w * w) * s;
      g.strokeStyle = "rgba(255,255,255,.3)"; g.setLineDash([5, 5]); g.lineWidth = 1.5; g.beginPath(); for (let i = 0; i <= 60; i++) { const w = tf0 * i / 60; i ? g.lineTo(px(w), py(w)) : g.moveTo(px(w), py(w)); } g.stroke(); g.setLineDash([]);
      g.strokeStyle = col; g.lineWidth = 2.5; g.beginPath(); for (let i = 0; i <= 40; i++) { const w = q.tt * i / 40; i ? g.lineTo(px(w), py(w)) : g.moveTo(px(w), py(w)); } g.stroke();
      g.fillStyle = "#2a3346"; g.fillRect(X0 - 10, Y0, R * s + 20, 6);
      g.fillStyle = col; g.beginPath(); g.arc(px(q.tt), py(q.tt), Math.max(5, 0.14 * u), 0, 7); g.fill();
      if (ar) { vv(px(q.tt), py(q.tt), q.vx / v.u * 1.3 * u, -q.vy / v.u * 1.3 * u, AC.v, "v"); vv(px(q.tt), py(q.tt), 0, 0.8 * u, AC.w, "mg"); }
      else if (q.tt < 0.25) arrow(g, X0, Y0, X0 + Math.cos(a) * 1.2 * u, Y0 - Math.sin(a) * 1.2 * u, "#ffb340", 2.5);
      text(g, `range ${nf(R)} m`, X0 + R * s / 2, Y0 + 6 + fs, "#e9eef6", fs); text(g, `top ${nf(Hm)} m`, px(tf0 / 2), py(tf0 / 2) - fs, col, fs);
      text(g, `v₀ = ${nf(v.u)} m/s at ${nf(v.ang)}°`, X0, Y0 + 6 + 2.4 * fs, "#ffb340", fs, "left");
    } else if (o.ph === "atwood") {
      const q = atwAt(v, t), a = q.a, y = q.y;
      const R = 0.35 * s, xl = X0 - R, xr = X0 + R, yl = Y0 + (1.4 + y) * s, yr = Y0 + (1.4 - y) * s, b1 = 0.32 * s * Math.cbrt(v.m1), b2 = 0.32 * s * Math.cbrt(v.m2), rot = y / 0.35;
      g.fillStyle = "#2a3346"; g.fillRect(X0 - 4, Y0 - R - 14, 8, 14);
      g.strokeStyle = "#cfd8e3"; g.lineWidth = 2; g.beginPath(); g.moveTo(xl, Y0); g.lineTo(xl, yl); g.moveTo(xr, Y0); g.lineTo(xr, yr); g.stroke();
      g.strokeStyle = "#9aa7b3"; g.lineWidth = 3; g.beginPath(); g.arc(X0, Y0, R, 0, 7); g.stroke(); g.beginPath(); g.moveTo(X0, Y0); g.lineTo(X0 + R * Math.cos(rot), Y0 + R * Math.sin(rot)); g.stroke();
      g.fillStyle = col; g.fillRect(xl - b1 / 2, yl, b1, b1); g.fillStyle = "#ffb340"; g.fillRect(xr - b2 / 2, yr, b2, b2);
      if (ar) { const Tn = 2 * v.m1 * v.m2 * v.g / (v.m1 + v.m2), sc = 1.1 * u / (Math.max(v.m1, v.m2) * v.g);
        vv(xl, yl, 0, -Tn * sc, AC.n, "T"); vv(xl, yl + b1, 0, v.m1 * v.g * sc, AC.w, "m₁g"); vv(xr, yr, 0, -Tn * sc, AC.n, "T"); vv(xr, yr + b2, 0, v.m2 * v.g * sc, AC.w, "m₂g"); }
      text(g, `m₁ = ${nf(v.m1)} kg`, xl - b1 / 2 - 6, yl + b1 / 2, col, fs, "right"); text(g, `m₂ = ${nf(v.m2)} kg`, xr + b2 / 2 + 6, yr + b2 / 2, "#ffb340", fs, "left");
      text(g, `a = ${nf(Math.abs(a))} m/s², ${a > 0 ? "m₁ goes down" : a < 0 ? "m₂ goes down" : "balanced"}`, X0, Y0 - R - 14 - fs, "#e9eef6", fs);
    } else if (o.ph === "beam") {
      const L = v.L, dTip = v.F * L ** 3 / (3 * v.EI); if (!(+o.s)) s = (STW - 2 - (+o.x || 0)) * u / L;
      const vis = Math.min(2.2 * u, dTip * s * 1) || 0, ex = dTip * s > 0 ? vis / (dTip * s) : 1, wob = 1 + 0.03 * Math.sin(t * 3);
      g.fillStyle = "#2a3346"; g.fillRect(X0 - 14, Y0 - 0.8 * u, 14, 1.6 * u);
      g.strokeStyle = col; g.lineWidth = Math.max(6, 0.22 * u); g.beginPath(); for (let i = 0; i <= 50; i++) { const x = L * i / 50, w = v.F * x * x * (3 * L - x) / (6 * v.EI); g.lineTo(X0 + x * s, Y0 + w * s * ex * wob); } g.stroke();
      if (v.F > 0) arrow(g, X0 + L * s, Y0 + vis * wob - 1.4 * u, X0 + L * s, Y0 + vis * wob - 0.25 * u, "#ff5a36", 3);
      if (ar && v.F > 0) { vv(X0 - 16, Y0 + 0.9 * u, 0, -1.1 * u, AC.n, `R = ${nf(v.F)} N`); text(g, `M = ${nf(v.F * L)} N·m`, X0 + 6, Y0 - 0.95 * u, AC.n, fs, "left"); }
      text(g, `F = ${nf(v.F)} N`, X0 + L * s, Y0 + vis * wob - 1.6 * u, "#ff5a36", fs); text(g, `tip moves ${nf(dTip * 1000)} mm${ex > 1.05 ? ` (drawn ×${nf(ex, 2)})` : ex < 0.95 ? ` (drawn ×${nf(ex, 2)})` : ""}`, X0 + L * s / 2, Y0 + vis + 0.6 * u, "#e9eef6", fs);
    } else if (o.ph === "flow") {
      const R = v.R, st = flowState.get(o) || { p: [], last: t }; flowState.set(o, st); const dtt = Math.max(0, Math.min(0.1, t - st.last)); st.last = t;
      const W0 = STW / 2 / (s / u), H0 = STH / 2 / (s / u);   // half the stage, in metres
      while (st.p.length < 140) st.p.push([-W0 + Math.random() * 2 * W0, -H0 + Math.random() * 2 * H0]);
      g.fillStyle = "#cfd8e3"; g.beginPath(); g.arc(X0, Y0, R * s, 0, 7); g.fill();
      for (const q of st.p) { const w = potVel(v.U, R, q[0], q[1]); q[0] += w[0] * dtt; q[1] += w[1] * dtt; if (q[0] > W0 || q[0] * q[0] + q[1] * q[1] < R * R * 0.98) { q[0] = -W0; q[1] = -H0 + Math.random() * 2 * H0; }
        const sp = Math.hypot(w[0], w[1]) / (2 * v.U); g.fillStyle = `rgb(${Math.round(80 + 175 * sp)},${Math.round(200 - 60 * sp)},${Math.round(255 - 180 * sp)})`; g.fillRect(X0 + q[0] * s - 1.5, Y0 - q[1] * s - 1.5, 3, 3); }
      if (ar) { vv(X0 - R * s - 2.2 * u, Y0, 1.2 * u, 0, AC.v, "U"); vv(X0 - 1.2 * u, Y0 - R * s - 0.3 * u, 2.4 * u, 0, AC.v, "2U"); }
      text(g, `U = ${nf(v.U)} m/s`, S.X(0.4), Y0 - R * s - 1.2 * fs, col, fs, "left"); text(g, `2U = ${nf(2 * v.U)} m/s`, X0, Y0 - R * s - fs, "#ffb340", fs);
    } else if (o.ph === "wave") {
      const k = 2 * Math.PI / v.lam, w = 2 * Math.PI * v.f, x1 = STW - 0.5 - (+o.x || 0);
      g.strokeStyle = col; g.lineWidth = 3; g.beginPath(); for (let i = 0; i <= 160; i++) { const xm = x1 * u / s * i / 160; g.lineTo(X0 + xm * s, Y0 - v.A * Math.sin(k * xm - w * t) * s); } g.stroke();
      const xd = (w * t / k) % v.lam; g.fillStyle = "#ffb340"; for (let j = 0; j * v.lam + xd < x1 * u / s; j++) { const xm = j * v.lam + xd + v.lam / 4; if (xm * s > x1 * u) break; g.beginPath(); g.arc(X0 + xm * s, Y0 - v.A * s, 4, 0, 7); g.fill(); }
      if (ar) { const xm = v.lam / 4 + xd; if (xm * s < x1 * u) vv(X0 + xm * s, Y0 - v.A * s - 6, 1.2 * u, 0, AC.v, `v = ${nf(v.f * v.lam)} m/s`); }
      g.strokeStyle = "rgba(255,255,255,.3)"; g.beginPath(); g.moveTo(X0, Y0 + v.A * s + 0.5 * u); g.lineTo(X0 + v.lam * s, Y0 + v.A * s + 0.5 * u); g.stroke();
      text(g, `λ = ${nf(v.lam)} m`, X0 + v.lam * s / 2, Y0 + v.A * s + 0.5 * u + fs, "#e9eef6", fs); text(g, `v = fλ = ${nf(v.f * v.lam)} m/s`, X0, Y0 - v.A * s - 1.4 * fs, col, fs, "left");
    }
    extras(g, o, v, t, S, fs);
  }

  /* ---------------------------------------------------------------- energy bars and live graphs */
  // a small plot: box at (x, y) of w × h pixels; c = { xr, yr, xl, yl, curves: [{ p: [[x, y]], col, lw, dash, fill }], dots: [[x, y, col]], logx, fs }
  // Tap a plot to set its title, axis titles, limits and steps (FS.GP). c.key names the plot (default: its titles);
  // in the animation editor the settings are saved with the object (GP.ctxStore), so students see the teacher's axes.
  FS.customPlot = function (g, x, y, w, h, c) {
    const fs = c.fs || 12, lg = (q) => Math.log10(Math.max(1e-12, q)), GP = FS.GP;
    const key = c.key || "cp:" + GP.key(c.xl) + "|" + GP.key(c.yl), store = c.store !== undefined ? c.store : GP.ctxStore, p = GP.get(key, store);
    const ttl = p.title != null ? p.title : c.yl || "", xT = p.xl != null ? p.xl : c.xl || "", yT = p.yl || "";
    if (g.canvas) GP.hit(g.canvas, GP.rectOf(g, x, y, w, h), key, { title: c.yl || "", xl: c.xl || "", yl: "", logx: !!c.logx, store, edit: GP.edit, auto: { x0: c.xr[0], x1: c.xr[1], y0: c.yr[0], y1: c.yr[1] } });
    g.save();
    g.fillStyle = "rgba(5,9,18,.88)"; g.strokeStyle = "rgba(255,255,255,.2)"; g.lineWidth = 1; g.beginPath(); g.rect(x, y, w, h); g.fill(); g.stroke();
    const xl = x + Math.max(fs * 2.8, 34) + (yT ? fs * 1.2 : 0), xr = x + w - 10, yt = y + fs * 1.9, yb = y + h - fs * (p.xs > 0 && xT ? 2.4 : 1.5);
    let [a0, a1] = GP.range(c.xr[0], c.xr[1], p, "x", null), [b0, b1] = GP.range(c.yr[0], c.yr[1], p, "y", null);
    if (c.logx && !(a0 > 0)) a0 = c.xr[0]; if (c.logx) { a0 = lg(a0); a1 = lg(a1); } if (!(b1 - b0 > 1e-12)) { const m = Math.abs(b0) * 0.1 || 1; b0 -= m; b1 += m; } if (!(a1 - a0 > 1e-12)) a1 = a0 + 1;
    const X = (q) => xl + ((c.logx ? lg(q) : q) - a0) / (a1 - a0) * (xr - xl), Y = (q) => yb - (q - b0) / (b1 - b0) * (yb - yt);
    g.strokeStyle = "rgba(255,255,255,.45)"; g.beginPath(); g.moveTo(xl, yt); g.lineTo(xl, yb); g.lineTo(xr, yb); g.stroke();
    // user steps: a tick and grid line at every step (x on a log axis: the step is in decades)
    const xTk = p.xs > 0 ? GP.ticks(a0, a1, p, "x", null, null) : [], yTk = p.ys > 0 ? GP.ticks(b0, b1, p, "y", null, null) : [];
    g.strokeStyle = "rgba(255,255,255,.12)"; g.beginPath();
    for (const v of xTk) { const X0 = xl + (v - a0) / (a1 - a0) * (xr - xl); g.moveTo(X0, yt); g.lineTo(X0, yb); }
    for (const v of yTk) { const Y0 = yb - (v - b0) / (b1 - b0) * (yb - yt); g.moveTo(xl, Y0); g.lineTo(xr, Y0); } g.stroke();
    if (b0 < 0 && b1 > 0) { g.strokeStyle = "rgba(255,255,255,.2)"; g.setLineDash([3, 3]); g.beginPath(); g.moveTo(xl, Y(0)); g.lineTo(xr, Y(0)); g.stroke(); g.setLineDash([]); }
    g.save(); g.beginPath(); g.rect(xl - 2, yt - 4, xr - xl + 6, yb - yt + 6); g.clip();
    for (const cu of c.curves || []) { if (!cu.p.length) continue; g.strokeStyle = cu.col; g.lineWidth = cu.lw || 2; g.setLineDash(cu.dash || []); g.beginPath(); cu.p.forEach((q, i) => i ? g.lineTo(X(q[0]), Y(q[1])) : g.moveTo(X(q[0]), Y(q[1])));
      if (cu.fill) { g.lineTo(X(cu.p[cu.p.length - 1][0]), Y(Math.max(b0, Math.min(b1, 0)))); g.lineTo(X(cu.p[0][0]), Y(Math.max(b0, Math.min(b1, 0)))); g.closePath(); g.fillStyle = cu.fill; g.fill(); } else g.stroke(); }
    g.setLineDash([]); for (const d of c.dots || []) { g.fillStyle = d[2] || "#fff"; g.beginPath(); g.arc(X(d[0]), Y(d[1]), 4.5, 0, 7); g.fill(); }
    g.restore();
    g.textBaseline = "middle"; g.fillStyle = "#e9eef6"; g.textAlign = "left"; fitText(g, ttl, x + 6, y + fs * 0.85, w - 12, fs);
    g.font = `500 ${Math.max(11, fs * 0.9)}px system-ui`; g.fillStyle = "rgba(233,238,246,.75)"; g.textAlign = "right";
    if (yTk.length) { let yp = Infinity; for (const v of yTk) { const Y0 = yb - (v - b0) / (b1 - b0) * (yb - yt); if (Math.abs(Y0 - yp) < fs) continue; yp = Y0; g.fillText(nf(v), xl - 4, Y0); } }
    else { g.fillText(nf(b1), xl - 4, yt); g.fillText(nf(b0), xl - 4, yb); }
    const xa = c.logx ? nf(10 ** a0) : nf(a0), xb = `${c.logx ? nf(10 ** a1) : nf(a1)}  ${xT}`;
    if (xTk.length) {   // every step labelled (those that fit), the axis title at the right end below them
      let e = -Infinity; g.textAlign = "center"; const yLab = yb + fs * 0.8;
      for (const v of xTk) { const t = c.logx ? nf(10 ** v) : nf(v), tw = g.measureText(t).width, X0 = Math.max(xl + tw / 2, Math.min(xr - tw / 2, xl + (v - a0) / (a1 - a0) * (xr - xl))); if (X0 - tw / 2 < e + 6) continue; g.fillText(t, X0, yLab); e = X0 + tw / 2; }
      if (xT) { g.textAlign = "right"; g.fillText(xT, xr, yLab + fs * 0.95); }   // (its own row: yb leaves room)
    } else { g.textAlign = "right"; g.fillText(xb, xr, yb + fs * 0.8); if (xl + g.measureText(xa).width + 8 < xr - g.measureText(xb).width) { g.textAlign = "left"; g.fillText(xa, xl, yb + fs * 0.8); } }
    if (yT) { g.save(); g.translate(x + fs * 0.75, (yt + yb) / 2); g.rotate(-Math.PI / 2); g.textAlign = "center"; g.fillText(yT, 0, 0); g.restore(); }
    g.restore(); return { X, Y };
  };
  const CORN = { tl: [0.2, 0.2], tr: [-0.2, 0.2], bl: [0.2, -0.2], br: [-0.2, -0.2] };
  const cornerBox = (S, c, w, h, mw, mh) => { const q = CORN[c] || CORN.tr, W = Math.max(w * S.u, mw || 0), H = Math.max(h * S.u, mh || 0), m = 0.2 * S.u;   // (a readable size on small screens)
    return [q[0] >= 0 ? S.X(0) + m : S.X(STW) - m - W, q[1] >= 0 ? S.Y(0) + m : S.Y(STH) - m - H, W, H]; };
  // text that fits a width: smaller down to 11 px, then cut with an ellipsis
  const fitText = (g, str, x, y, w, px, wt) => { let f = px; g.font = `${wt || 600} ${f}px system-ui`; while (g.measureText(str).width > w && f > 11) { f -= 0.5; g.font = `${wt || 600} ${f}px system-ui`; }
    let t = str; if (g.measureText(t).width > w) { while (t.length > 1 && g.measureText(t + "…").width > w) t = t.slice(0, -1); t += "…"; } g.fillText(t, x, y); };
  // stable scales: sample a quantity over the first 12 s (memoised per object and values)
  const rangeMemo = new Map();
  const rangeOf = (o, v, key, f) => { const mk = o.ph + "|" + key + "|" + JSON.stringify(v); let r = rangeMemo.get(mk); if (r) return r; let lo = Infinity, hi = -Infinity;
    for (let i = 0; i <= 240; i++) { const y = f(i * 0.05); if (isFinite(y)) { lo = Math.min(lo, y); hi = Math.max(hi, y); } }
    r = [isFinite(lo) ? lo : 0, isFinite(hi) ? hi : 1]; if (rangeMemo.size > 200) rangeMemo.delete(rangeMemo.keys().next().value); rangeMemo.set(mk, r); return r; };
  function extras(g, o, v, t, S, fs) {
    const K = PH[o.ph]; if (!K.st) return;
    const f = Math.max(11, fs * 0.9);
    if (o.eb && K.en) {
      const [x, y, w, h] = cornerBox(S, o.eb, 3.6, 2.7, 140, 100), e = K.st(v, t), es = K.en.map((q) => [q[1], +e[q[0]] || 0, q[2]]);
      const tot = rangeOf(o, v, "_E", (q) => { const z = K.st(v, q); return K.en.reduce((a, b) => a + Math.abs(+z[b[0]] || 0), 0); })[1] || 1;
      const neg = K.en.some((b) => rangeOf(o, v, b[0], (q) => +K.st(v, q)[b[0]] || 0)[0] < -1e-9 * tot);
      g.save(); g.fillStyle = "rgba(5,9,18,.88)"; g.strokeStyle = "rgba(255,255,255,.2)"; g.lineWidth = 1; g.beginPath(); g.rect(x, y, w, h); g.fill(); g.stroke();
      g.fillStyle = "#e9eef6"; g.textAlign = "left"; g.textBaseline = "middle"; fitText(g, K.enT || "Energy", x + 6, y + f * 0.85, w - 12, f);
      const lf = Math.max(11, f * 0.92); g.font = `600 ${lf}px system-ui`; const two = es.some(([lab]) => g.measureText(lab).width > (w - 12) / es.length - 4);   // (long names: two rows)
      const top = y + f * 1.9, bot = y + h - f * (two ? 2.6 : 1.6), base = neg ? (top + bot) / 2 : bot, sc = (neg ? (bot - top) / 2 : bot - top) / tot, bw = (w - 12) / es.length;
      g.strokeStyle = "rgba(255,255,255,.35)"; g.beginPath(); g.moveTo(x + 6, base); g.lineTo(x + w - 6, base); g.stroke();
      es.forEach(([lab, val, c], i) => { const bx = x + 6 + i * bw + bw * 0.18, hh = Math.max(-(bot - top), Math.min(bot - top, val * sc)); g.fillStyle = c; g.fillRect(bx, Math.min(base, base - hh), bw * 0.64, Math.abs(hh));
        g.fillStyle = c; g.font = `600 ${lf}px system-ui`; g.textAlign = "center"; g.fillText(lab, Math.max(x + 4 + g.measureText(lab).width / 2, Math.min(x + w - 4 - g.measureText(lab).width / 2, bx + bw * 0.32)), bot + f * (two && i % 2 ? 1.85 : 0.85)); });
      g.restore();
    }
    const gq = o.gr && o.gr.q && (K.ser || []).find((q) => q[0] === o.gr.q);
    if (gq) {
      const [x, y, w, h] = cornerBox(S, o.gr.c || "tr", 4.8, 2.7, 160, 100), win = 6, t0 = Math.max(0, t - win), F = (q) => +K.st(v, q)[gq[0]], yr = rangeOf(o, v, gq[0], F), pts = [];
      for (let i = 0; i <= 90; i++) { const q = t0 + (t - t0) * i / 90; const y1 = F(q); if (isFinite(y1)) pts.push([q, y1]); }
      const yv = F(t), lo = Math.min(yr[0], isFinite(yv) ? yv : yr[0]), hi = Math.max(yr[1], isFinite(yv) ? yv : yr[1]);
      FS.customPlot(g, x, y, w, h, { key: "gr:" + gq[0], store: o, xr: [t0, Math.max(t0 + win, t)], yr: [lo, hi], xl: "t (s)", yl: `${gq[1]}${gq[2] ? ` (${gq[2]})` : ""} = ${nf(yv)}`, fs: f, curves: [{ p: pts, col: fillOf(o), lw: 2.2 }], dots: isFinite(yv) ? [[t, yv, "#ffd27f"]] : [] });
    }
  }
  // the stage: 16 × 9 units, fitted and centred
  const stageOf = (W, H) => { const u = Math.min(W / STW, H / STH), ox = (W - STW * u) / 2, oy = (H - STH * u) / 2; return { u, ox, oy, X: (x) => ox + x * u, Y: (y) => oy + y * u, x: (px) => (px - ox) / u, y: (py) => (py - oy) / u }; };
  FS.customStage = stageOf;
  FS.customDraw = function (spec, g, W, H, t, P, opts) {
    const gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, "#0b1020"); gr.addColorStop(1, "#03050a"); g.fillStyle = gr; g.fillRect(0, 0, W, H);
    const S = stageOf(W, H), dur = Math.max(0.5, +spec.dur || 4), tt = opts && opts.at != null ? opts.at : spec.loop === false ? Math.min(t, dur) : t % dur;
    if (opts && opts.grid) { g.strokeStyle = "rgba(255,255,255,.06)"; g.lineWidth = 1; g.beginPath(); for (let x = 0; x <= STW; x++) { g.moveTo(S.X(x), S.Y(0)); g.lineTo(S.X(x), S.Y(STH)); } for (let y = 0; y <= STH; y++) { g.moveTo(S.X(0), S.Y(y)); g.lineTo(S.X(STW), S.Y(y)); } g.stroke(); g.strokeStyle = "rgba(255,255,255,.25)"; g.strokeRect(S.ox, S.oy, STW * S.u, STH * S.u); }
    const Pv = Object.assign(FS.customDefaults(spec), P || {});
    FS.GP.edit = !!(opts && opts.grid);   // in the editor, graph settings are saved with the object
    for (const o of spec.objs || []) { try { FS.GP.ctxStore = o; if (o.kind === "phys") drawPhys(g, o, opts && opts.at != null ? opts.at : t, Pv, S); else drawShape(g, o, tt, S); } catch (e) { /* one object must not stop the rest */ } }
    FS.GP.ctxStore = null;
    if (opts && opts.sel) { const o = (spec.objs || []).find((q) => q.id === opts.sel); const b = o && FS.customBox(o, tt, S); if (b) { g.strokeStyle = "#ffd27f"; g.setLineDash([5, 4]); g.lineWidth = 1.5; g.strokeRect(b[0] - 4, b[1] - 4, b[2] - b[0] + 8, b[3] - b[1] + 8); g.setLineDash([]); } }
    if (spec.title && !(opts && opts.noTitle)) text(g, spec.title, 10, 14, "#e9eef6", 12, "left");
    return { t: tt, S };
  };
  // screen box of an object (for picking and the selection frame)
  FS.customBox = function (o, t, S) {
    if (o.kind === "phys") { const X = S.X(+o.x || 0), Y = S.Y(+o.y || 0), b = (PH[o.ph] && PH[o.ph].box) || [-0.8, -0.8, 0.8, 0.8]; return [X + b[0] * S.u, Y + b[1] * S.u, X + b[2] * S.u, Y + b[3] * S.u]; }
    const p = FS.customPose(o, t), X = S.X(p.x), Y = S.Y(p.y), u = S.u * p.sc;
    if (o.kind === "rect") return [X - (+o.w || 1) * u / 2, Y - (+o.h || 1) * u / 2, X + (+o.w || 1) * u / 2, Y + (+o.h || 1) * u / 2];
    if (o.kind === "circle") { const r = (+o.r || 0.5) * u; return [X - r, Y - r, X + r, Y + r]; }
    if (o.kind === "line" || o.kind === "arrow") { const c = Math.cos(p.rot * D2R), s = Math.sin(p.rot * D2R), dx = (+o.dx || 2) * u, dy = (+o.dy || 0) * u, x1 = X + dx * c - dy * s, y1 = Y + dx * s + dy * c; return [Math.min(X, x1) - 6, Math.min(Y, y1) - 6, Math.max(X, x1) + 6, Math.max(Y, y1) + 6]; }
    const w = String(o.text || "Text").length * (+o.size || 0.5) * u * 0.55, h = (+o.size || 0.5) * u; return [X - w / 2, Y - h / 2, X + w / 2, Y + h / 2];
  };

  /* ---------------------------------------------------------------- the animation object */
  FS.customDefaults = (spec) => Object.assign(Object.fromEntries((spec.vars || []).map((v) => [v.k, +v.def])), spec.params || {});
  FS.customAnim = function (spec) {
    const params = (spec.vars || []).map((v) => ({ k: v.k, label: v.label || v.k, unit: v.unit || "", min: +v.min, max: +v.max, step: +v.step || Math.max(1e-6, +((+v.max - +v.min) / 100).toPrecision(1)), def: +v.def }));
    return { name: spec.title || "My animation", cat: "custom", params, custom: true,
      draw: (g, W, H, t, P) => FS.customDraw(spec, g, W, H, t, P, { noTitle: true }),
      readout: (P) => { const Pv = Object.assign(FS.customDefaults(spec), P || {}), parts = (spec.objs || []).filter((o) => o.kind === "phys").map((o) => physReadout(o, Pv)).filter(Boolean);
        if (spec.note) parts.push(`\\text{${texT(String(spec.note).replace(/\{(\w+)\}/g, (m, k) => Pv[k] != null ? nf(+Pv[k]) : m))}}`);
        return parts.join(T` \\ `) || T`\text{${texT(spec.title || "My animation")}}`; } };
  };
  // a starter: a ball that rolls across and a spring the students can stiffen
  FS.customStarter = () => ({ type: "custom", title: "My animation", dur: 4, loop: true,
    vars: [{ k: "k", label: "Spring stiffness k", unit: "N/m", min: 5, max: 100, step: 1, def: 20 }], params: {}, sliders: [{ k: "k" }], note: "",
    objs: [{ id: "o1", kind: "phys", ph: "spring", x: 3, y: 1.2, s: 2.2, col: "#7fe7ff", v: { k: "$k" } },
      { id: "o2", kind: "circle", r: 0.45, col: "#ffb340", label: "ball", keys: [{ t: 0, x: 7, y: 7.5 }, { t: 4, x: 14.5, y: 7.5, rot: 360 }] }] });
  FS.customVal = val;
  FS.customVals = vals;
  FS._cax = { text, arrow, nf, tf, D2R, STW, STH, PH, vals };   // (for customphys.js)

  // hook into the lesson player: animOf / animParamsOf know the custom type
  const prevOf = FS.animOf, prevParams = FS.animParamsOf;
  FS.animOf = (an) => an && an.type === "custom" ? FS.customAnim(an) : prevOf ? prevOf(an) : null;
  FS.animParamsOf = (an) => an && an.type === "custom" ? FS.customDefaults(an) : prevParams ? prevParams(an) : {};
  if (typeof module !== "undefined") module.exports = FS;
})();
