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
    spring: { name: "Spring and mass", v: [["m", "Mass m", "kg", 1, 0.1, 10, 0.1], ["k", "Spring stiffness k", "N/m", 20, 1, 200, 1], ["A", "Pulled down by", "m", 0.3, 0, 1, 0.01], ["c", "Damping c", "N·s/m", 0, 0, 10, 0.1]], s: 2.2 },
    pendulum: { name: "Pendulum", v: [["L", "Length L", "m", 1, 0.1, 3, 0.05], ["th", "Released at θ₀", "°", 30, 1, 170, 1], ["g", "Gravity g", "m/s²", 9.81, 1, 25, 0.01]], s: 2.8 },
    projectile: { name: "Thrown ball", v: [["u", "Launch speed v₀", "m/s", 10, 1, 40, 0.5], ["ang", "Launch angle", "°", 45, 1, 89, 1], ["g", "Gravity g", "m/s²", 9.81, 1, 25, 0.01]], s: 0 },
    atwood: { name: "Pulley with two masses", v: [["m1", "Mass m₁ (left)", "kg", 2, 0.1, 10, 0.1], ["m2", "Mass m₂ (right)", "kg", 1, 0.1, 10, 0.1], ["g", "Gravity g", "m/s²", 9.81, 1, 25, 0.01]], s: 2.5 },
    beam: { name: "Loaded beam", v: [["F", "Tip load F", "N", 500, 0, 5000, 10], ["L", "Length L", "m", 2, 0.5, 5, 0.1], ["EI", "Bending stiffness EI", "N·m²", 20000, 1000, 200000, 1000]], s: 0 },
    flow: { name: "Flow past a cylinder", v: [["U", "Flow speed U", "m/s", 1, 0.1, 5, 0.1], ["R", "Cylinder radius R", "m", 0.5, 0.1, 1.5, 0.05]], s: 2 },
    wave: { name: "Travelling wave", v: [["A", "Amplitude A", "m", 0.3, 0, 1, 0.01], ["lam", "Wavelength λ", "m", 2, 0.2, 6, 0.1], ["f", "Frequency f", "Hz", 0.5, 0.05, 3, 0.05]], s: 1.6 },
  };
  FS.CUSTOM_PHYS = PH;
  // the value of a physics object's quantity: a number, or one of the animation's values ("$k")
  const val = (o, key, P) => { const x = o.v && o.v[key]; if (typeof x === "string" && x[0] === "$") { const v = +P[x.slice(1)]; return isFinite(v) ? v : PH[o.ph].v.find((q) => q[0] === key)[3]; } return x != null && isFinite(+x) ? +x : PH[o.ph].v.find((q) => q[0] === key)[3]; };
  const vals = (o, P) => Object.fromEntries(PH[o.ph].v.map((q) => [q[0], val(o, q[0], P)]));
  // pendulum: θ(t) by RK4 for the full (not small-angle) equation, tabulated per set of values
  const pendMemo = new Map();
  const pendTable = (L, th0, g) => { const key = [L, th0, g].join("|"); let tb = pendMemo.get(key); if (tb) return tb;
    const dt = 1 / 240, n = 240 * 60, th = new Float32Array(n); let a = th0 * D2R, w = 0; const f = (x) => -g / L * Math.sin(x);
    for (let i = 0; i < n; i++) { th[i] = a; const k1a = w, k1w = f(a), k2a = w + dt / 2 * k1w, k2w = f(a + dt / 2 * k1a), k3a = w + dt / 2 * k2w, k3w = f(a + dt / 2 * k2a), k4a = w + dt * k3w, k4w = f(a + dt * k3a);
      a += dt / 6 * (k1a + 2 * k2a + 2 * k3a + k4a); w += dt / 6 * (k1w + 2 * k2w + 2 * k3w + k4w); }
    let T0 = NaN; for (let i = 2; i < n; i++) if (th[i - 1] < th[i - 2] && th[i - 1] <= th[i]) { T0 = (i - 1) * dt; break; }   // first return to the far side is half a swing
    tb = { th, dt, T: 2 * T0 }; if (pendMemo.size > 30) pendMemo.delete(pendMemo.keys().next().value); pendMemo.set(key, tb); return tb; };
  // flow round a cylinder (potential flow): velocity at (x, y) relative to the centre, in metres
  const potVel = (U, R, x, y) => { const r2 = x * x + y * y, R2 = R * R; if (r2 < R2) return [0, 0]; const q = R2 / (r2 * r2); return [U * (1 - q * (x * x - y * y)), -U * q * 2 * x * y]; };
  const flowState = new WeakMap();

  // what each physics object reports (LaTeX)
  function physReadout(o, P) {
    const v = vals(o, P);
    switch (o.ph) {
      case "spring": { const wn = Math.sqrt(v.k / v.m); return T`T = 2\pi\sqrt{\frac{m}{k}} = 2\pi\sqrt{\frac{${tf(v.m)}}{${tf(v.k)}}} = ${tf(2 * Math.PI / wn)}\ \mathrm{s}` + (v.c > 0 ? T`,\ \ \zeta = \frac{c}{2\sqrt{km}} = ${tf(v.c / (2 * Math.sqrt(v.k * v.m)))}` : ""); }
      case "pendulum": { const tb = pendTable(v.L, v.th, v.g); return T`T \approx 2\pi\sqrt{\frac{L}{g}} = ${tf(2 * Math.PI * Math.sqrt(v.L / v.g))}\ \mathrm{s}\ \ (\text{at } ${tf(v.th)}^\circ\text{: } ${tf(tb.T)}\ \mathrm{s})`; }
      case "projectile": { const a = v.ang * D2R; return T`R = \frac{v_0^2 \sin 2\theta}{g} = ${tf(v.u * v.u * Math.sin(2 * a) / v.g)}\ \mathrm{m}, \quad h = \frac{(v_0 \sin\theta)^2}{2g} = ${tf((v.u * Math.sin(a)) ** 2 / (2 * v.g))}\ \mathrm{m}`; }
      case "atwood": { const a = (v.m1 - v.m2) * v.g / (v.m1 + v.m2); return T`a = \frac{(m_1 - m_2)\,g}{m_1 + m_2} = ${tf(a)}\ \mathrm{m/s^2}, \quad T = \frac{2 m_1 m_2 g}{m_1 + m_2} = ${tf(2 * v.m1 * v.m2 * v.g / (v.m1 + v.m2))}\ \mathrm{N}`; }
      case "beam": return T`\delta = \frac{F L^3}{3 E I} = \frac{${tf(v.F)} \times ${tf(v.L)}^3}{3 \times ${tf(v.EI)}} = ${tf(v.F * v.L ** 3 / (3 * v.EI) * 1000)}\ \mathrm{mm}`;
      case "flow": return T`u_\text{max} = 2U = ${tf(2 * v.U)}\ \mathrm{m/s}\ \text{(over the top and bottom)}`;
      case "wave": return T`v = f\lambda = ${tf(v.f)} \times ${tf(v.lam)} = ${tf(v.f * v.lam)}\ \mathrm{m/s}`;
    }
    return "";
  }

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
  function drawPhys(g, o, t, P, S, dt) {
    const v = vals(o, P), u = S.u, col = fillOf(o), X0 = S.X(+o.x || 0), Y0 = S.Y(+o.y || 0), fs = Math.max(10, 0.3 * u);
    let s = (+o.s || PH[o.ph].s || 2) * u;   // pixels per metre
    g.lineCap = "round"; g.lineJoin = "round";
    if (o.ph === "spring") {
      const wn = Math.sqrt(v.k / v.m), z = v.c / (2 * Math.sqrt(v.k * v.m)), wd = wn * Math.sqrt(Math.max(1e-6, 1 - z * z)), x = v.A * Math.exp(-z * wn * t) * (z < 1 ? Math.cos(wd * t) + z / Math.sqrt(1 - z * z) * Math.sin(wd * t) : 1 + wn * t);
      const L0 = 1.2, yEnd = Y0 + (L0 + x) * s, bw = 0.45 * s * Math.cbrt(v.m);
      g.fillStyle = "#2a3346"; g.fillRect(X0 - 0.5 * s, Y0 - 10, s, 10);
      g.strokeStyle = "#9aa7b3"; g.lineWidth = 2; g.beginPath(); g.moveTo(X0, Y0); const n = 14; for (let i = 1; i < n; i++) g.lineTo(X0 + (i % 2 ? 1 : -1) * 0.13 * s, Y0 + (yEnd - Y0) * i / n); g.lineTo(X0, yEnd); g.stroke();
      g.fillStyle = col; g.fillRect(X0 - bw / 2, yEnd, bw, bw * 0.8);
      g.strokeStyle = "rgba(255,255,255,.3)"; g.setLineDash([4, 4]); g.beginPath(); g.moveTo(X0 + bw, Y0 + L0 * s + bw * 0.4); g.lineTo(X0 + bw * 1.8, Y0 + L0 * s + bw * 0.4); g.stroke(); g.setLineDash([]);
      text(g, `m = ${nf(v.m)} kg, k = ${nf(v.k)} N/m`, X0 + bw * 0.8, yEnd + bw * 0.4, col, fs, "left");
      text(g, `T = ${nf(2 * Math.PI / wn)} s`, X0, Y0 - 10 - fs, "#e9eef6", fs);
    } else if (o.ph === "pendulum") {
      const tb = pendTable(v.L, v.th, v.g), i = Math.min(tb.th.length - 1, Math.floor(t / tb.dt)), th = tb.th[i], bx = X0 + Math.sin(th) * v.L * s, by = Y0 + Math.cos(th) * v.L * s, r = Math.max(6, 0.12 * s);
      g.fillStyle = "#2a3346"; g.fillRect(X0 - 0.4 * s, Y0 - 8, 0.8 * s, 8);
      g.strokeStyle = "rgba(255,255,255,.25)"; g.setLineDash([4, 4]); g.beginPath(); g.moveTo(X0, Y0); g.lineTo(X0, Y0 + v.L * s * 1.05); g.stroke(); g.setLineDash([]);
      g.strokeStyle = "#cfd8e3"; g.lineWidth = 2; g.beginPath(); g.moveTo(X0, Y0); g.lineTo(bx, by); g.stroke(); g.fillStyle = col; g.beginPath(); g.arc(bx, by, r, 0, 7); g.fill();
      text(g, `θ = ${nf(th / D2R, 2)}°`, bx + r + 6, by, col, fs, "left"); text(g, `L = ${nf(v.L)} m, T = ${nf(tb.T)} s`, X0, Y0 - 8 - fs, "#e9eef6", fs);
    } else if (o.ph === "projectile") {
      const a = v.ang * D2R, tf0 = 2 * v.u * Math.sin(a) / v.g, R = v.u * v.u * Math.sin(2 * a) / v.g, Hm = (v.u * Math.sin(a)) ** 2 / (2 * v.g);
      if (!(+o.s)) s = Math.min((STW - 1 - (+o.x || 0)) * u / Math.max(R, 1e-6), ((+o.y || 0) - 0.6) * u / Math.max(Hm, 1e-6));
      const tt = t % (tf0 + 0.8), tc = Math.min(tt, tf0), px = (q) => X0 + v.u * Math.cos(a) * q * s, py = (q) => Y0 - (v.u * Math.sin(a) * q - 0.5 * v.g * q * q) * s;
      g.strokeStyle = "rgba(255,255,255,.3)"; g.setLineDash([5, 5]); g.lineWidth = 1.5; g.beginPath(); for (let i = 0; i <= 60; i++) { const q = tf0 * i / 60; i ? g.lineTo(px(q), py(q)) : g.moveTo(px(q), py(q)); } g.stroke(); g.setLineDash([]);
      g.strokeStyle = col; g.lineWidth = 2.5; g.beginPath(); for (let i = 0; i <= 40; i++) { const q = tc * i / 40; i ? g.lineTo(px(q), py(q)) : g.moveTo(px(q), py(q)); } g.stroke();
      g.fillStyle = "#2a3346"; g.fillRect(X0 - 10, Y0, R * s + 20, 6);
      g.fillStyle = col; g.beginPath(); g.arc(px(tc), py(tc), Math.max(5, 0.14 * u), 0, 7); g.fill();
      if (tt < 0.25) arrow(g, X0, Y0, X0 + Math.cos(a) * 1.2 * u, Y0 - Math.sin(a) * 1.2 * u, "#ffb340", 2.5);
      text(g, `range ${nf(R)} m`, X0 + R * s / 2, Y0 + 6 + fs, "#e9eef6", fs); text(g, `top ${nf(Hm)} m`, px(tf0 / 2), py(tf0 / 2) - fs, col, fs);
      text(g, `v₀ = ${nf(v.u)} m/s at ${nf(v.ang)}°`, X0, Y0 + 6 + 2.4 * fs, "#ffb340", fs, "left");
    } else if (o.ph === "atwood") {
      const a = (v.m1 - v.m2) * v.g / (v.m1 + v.m2), d = 1.2, tEnd = Math.abs(a) > 1e-9 ? Math.sqrt(2 * d / Math.abs(a)) : 1e9, tt = Math.abs(a) > 1e-9 ? t % (tEnd + 0.6) : 0, y = 0.5 * a * Math.min(tt, tEnd) ** 2;
      const R = 0.35 * s, xl = X0 - R, xr = X0 + R, yl = Y0 + (1.4 + y) * s, yr = Y0 + (1.4 - y) * s, b1 = 0.32 * s * Math.cbrt(v.m1), b2 = 0.32 * s * Math.cbrt(v.m2), rot = y / 0.35;
      g.fillStyle = "#2a3346"; g.fillRect(X0 - 4, Y0 - R - 14, 8, 14);
      g.strokeStyle = "#cfd8e3"; g.lineWidth = 2; g.beginPath(); g.moveTo(xl, Y0); g.lineTo(xl, yl); g.moveTo(xr, Y0); g.lineTo(xr, yr); g.stroke();
      g.strokeStyle = "#9aa7b3"; g.lineWidth = 3; g.beginPath(); g.arc(X0, Y0, R, 0, 7); g.stroke(); g.beginPath(); g.moveTo(X0, Y0); g.lineTo(X0 + R * Math.cos(rot), Y0 + R * Math.sin(rot)); g.stroke();
      g.fillStyle = col; g.fillRect(xl - b1 / 2, yl, b1, b1); g.fillStyle = "#ffb340"; g.fillRect(xr - b2 / 2, yr, b2, b2);
      text(g, `m₁ = ${nf(v.m1)} kg`, xl - b1 / 2 - 6, yl + b1 / 2, col, fs, "right"); text(g, `m₂ = ${nf(v.m2)} kg`, xr + b2 / 2 + 6, yr + b2 / 2, "#ffb340", fs, "left");
      text(g, `a = ${nf(Math.abs(a))} m/s², ${a > 0 ? "m₁ goes down" : a < 0 ? "m₂ goes down" : "balanced"}`, X0, Y0 - R - 14 - fs, "#e9eef6", fs);
    } else if (o.ph === "beam") {
      const L = v.L, dTip = v.F * L ** 3 / (3 * v.EI); if (!(+o.s)) s = (STW - 2 - (+o.x || 0)) * u / L;
      const vis = Math.min(2.2 * u, dTip * s * 1) || 0, ex = dTip * s > 0 ? vis / (dTip * s) : 1, wob = 1 + 0.03 * Math.sin(t * 3);
      g.fillStyle = "#2a3346"; g.fillRect(X0 - 14, Y0 - 0.8 * u, 14, 1.6 * u);
      g.strokeStyle = col; g.lineWidth = Math.max(6, 0.22 * u); g.beginPath(); for (let i = 0; i <= 50; i++) { const x = L * i / 50, w = v.F * x * x * (3 * L - x) / (6 * v.EI); g.lineTo(X0 + x * s, Y0 + w * s * ex * wob); } g.stroke();
      if (v.F > 0) arrow(g, X0 + L * s, Y0 + vis * wob - 1.4 * u, X0 + L * s, Y0 + vis * wob - 0.25 * u, "#ff5a36", 3);
      text(g, `F = ${nf(v.F)} N`, X0 + L * s, Y0 + vis * wob - 1.6 * u, "#ff5a36", fs); text(g, `tip moves ${nf(dTip * 1000)} mm${ex > 1.05 ? ` (drawn ×${nf(ex, 2)})` : ex < 0.95 ? ` (drawn ×${nf(ex, 2)})` : ""}`, X0 + L * s / 2, Y0 + vis + 0.6 * u, "#e9eef6", fs);
    } else if (o.ph === "flow") {
      const R = v.R, st = flowState.get(o) || { p: [], last: t }; flowState.set(o, st); const dtt = Math.max(0, Math.min(0.1, t - st.last)); st.last = t;
      const W0 = STW / 2 / (s / u), H0 = STH / 2 / (s / u);   // half the stage, in metres
      while (st.p.length < 140) st.p.push([-W0 + Math.random() * 2 * W0, -H0 + Math.random() * 2 * H0]);
      g.fillStyle = "#cfd8e3"; g.beginPath(); g.arc(X0, Y0, R * s, 0, 7); g.fill();
      for (const q of st.p) { const w = potVel(v.U, R, q[0], q[1]); q[0] += w[0] * dtt; q[1] += w[1] * dtt; if (q[0] > W0 || q[0] * q[0] + q[1] * q[1] < R * R * 0.98) { q[0] = -W0; q[1] = -H0 + Math.random() * 2 * H0; }
        const sp = Math.hypot(w[0], w[1]) / (2 * v.U); g.fillStyle = `rgb(${Math.round(80 + 175 * sp)},${Math.round(200 - 60 * sp)},${Math.round(255 - 180 * sp)})`; g.fillRect(X0 + q[0] * s - 1.5, Y0 - q[1] * s - 1.5, 3, 3); }
      text(g, `U = ${nf(v.U)} m/s`, S.X(0.4), Y0 - R * s - 1.2 * fs, col, fs, "left"); text(g, `2U = ${nf(2 * v.U)} m/s`, X0, Y0 - R * s - fs, "#ffb340", fs);
    } else if (o.ph === "wave") {
      const k = 2 * Math.PI / v.lam, w = 2 * Math.PI * v.f, x1 = STW - 0.5 - (+o.x || 0);
      g.strokeStyle = col; g.lineWidth = 3; g.beginPath(); for (let i = 0; i <= 160; i++) { const xm = x1 * u / s * i / 160; g.lineTo(X0 + xm * s, Y0 - v.A * Math.sin(k * xm - w * t) * s); } g.stroke();
      const xd = (w * t / k) % v.lam; g.fillStyle = "#ffb340"; for (let j = 0; j * v.lam + xd < x1 * u / s; j++) { const xm = j * v.lam + xd + v.lam / 4; if (xm * s > x1 * u) break; g.beginPath(); g.arc(X0 + xm * s, Y0 - v.A * s, 4, 0, 7); g.fill(); }
      g.strokeStyle = "rgba(255,255,255,.3)"; g.beginPath(); g.moveTo(X0, Y0 + v.A * s + 0.5 * u); g.lineTo(X0 + v.lam * s, Y0 + v.A * s + 0.5 * u); g.stroke();
      text(g, `λ = ${nf(v.lam)} m`, X0 + v.lam * s / 2, Y0 + v.A * s + 0.5 * u + fs, "#e9eef6", fs); text(g, `v = fλ = ${nf(v.f * v.lam)} m/s`, X0, Y0 - v.A * s - 1.4 * fs, col, fs, "left");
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
    for (const o of spec.objs || []) { try { if (o.kind === "phys") drawPhys(g, o, opts && opts.at != null ? opts.at : t, Pv, S); else drawShape(g, o, tt, S); } catch (e) { /* one object must not stop the rest */ } }
    if (opts && opts.sel) { const o = (spec.objs || []).find((q) => q.id === opts.sel); const b = o && FS.customBox(o, tt, S); if (b) { g.strokeStyle = "#ffd27f"; g.setLineDash([5, 4]); g.lineWidth = 1.5; g.strokeRect(b[0] - 4, b[1] - 4, b[2] - b[0] + 8, b[3] - b[1] + 8); g.setLineDash([]); } }
    if (spec.title && !(opts && opts.noTitle)) text(g, spec.title, 10, 14, "#e9eef6", 12, "left");
    return { t: tt, S };
  };
  // screen box of an object (for picking and the selection frame)
  FS.customBox = function (o, t, S) {
    if (o.kind === "phys") { const X = S.X(+o.x || 0), Y = S.Y(+o.y || 0), r = 0.8 * S.u; return [X - r, Y - r, X + r, Y + r]; }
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
      { id: "o2", kind: "circle", r: 0.45, col: "#ffb340", label: "ball", keys: [{ t: 0, x: 7, y: 7.5 }, { t: 4, x: 14.5, y: 7.5, rot: 360 }] },
      { id: "o3", kind: "text", text: "Drag things on the stage; add keyframes on the timeline", size: 0.36, col: "#e9eef6", keys: [{ t: 0, x: 10.5, y: 1 }] }] });
  FS.customVal = val;

  // hook into the lesson player: animOf / animParamsOf know the custom type
  const prevOf = FS.animOf, prevParams = FS.animParamsOf;
  FS.animOf = (an) => an && an.type === "custom" ? FS.customAnim(an) : prevOf ? prevOf(an) : null;
  FS.animParamsOf = (an) => an && an.type === "custom" ? FS.customDefaults(an) : prevParams ? prevParams(an) : {};
  if (typeof module !== "undefined") module.exports = FS;
})();
