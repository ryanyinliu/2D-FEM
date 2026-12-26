/* Copyright (c) 2026 Ryan Liu. All rights reserved. Multiphysics Studio Student - proprietary; see LICENSE.md.
   Copying, redistributing or reselling this file or the app is prohibited without written permission. */
/* robotui.js - the Robotics Lab: a full-screen workspace over robotics.js.
     Arm          robot library, the Denavit-Hartenberg table (standard or modified, editable), joint sliders,
                  3D view with joint frames, the tool pose (T matrix, roll-pitch-yaw), drag to solve IK
     Jacobian     the geometric Jacobian, singular values, manipulability and condition number, the
                  manipulability ellipse, the direction lost at a singularity, workspace and singularity maps
     Torque       mass matrix, gravity torques, Coriolis, motor current behind the gearbox, torque-control playground
     Control      PID / PD + gravity / computed torque / LQR / Cartesian (Jacobian transpose), trajectories,
                  encoder resolution, sensor noise, delay, disturbances, step metrics and plots
     Tuning       pole placement, Ziegler-Nichols (formula and experiment), relay auto-tune, step test (FOPDT)
                  with SIMC and Cohen-Coon, LQR with Bryson's rule, Bode plot with margins, root locus, ITAE optimiser
     Balance      cart-pole on LQR: weights, push it, see the gains */
var FS = (typeof FS !== "undefined") ? FS : {};
(function (FS) {
  "use strict";
  const R = () => FS.Robot, D2R = Math.PI / 180;
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const f3 = (v, d = 3) => (v == null || typeof v !== "number" ? "–" : isFinite(v) ? (Math.abs(v) >= 1e4 || (Math.abs(v) < 1e-3 && v !== 0) ? v.toExponential(2) : (+v.toFixed(d)).toString()) : (v > 0 ? "∞" : "–"));
  const tex = (s, disp) => { try { return window.katex ? window.katex.renderToString(s, { throwOnError: false, displayMode: !!disp }) : esc(s); } catch (e) { return esc(s); } };
  const el = (t, c, h) => { const e = document.createElement(t); if (c) e.className = c; if (h != null) e.innerHTML = h; return e; };

  /* ---------------------------------------------------------------- tiny line plot */
  const COL = ["#1e88e5", "#e53935", "#43a047", "#fb8c00", "#8e24aa", "#00897b", "#6d4c41"];
  function plot(cv, series, o = {}) {
    const dpr = Math.min(2, window.devicePixelRatio || 1), W = cv.clientWidth || 300, H = cv.clientHeight || 160;
    if (cv.width !== Math.round(W * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    const g = cv.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
    const dark = document.body.matches(".dark, .theme-dark"), ink = dark ? "#cfd8e3" : "#33404d", grid = dark ? "#2b3a4a" : "#e3e8ee";
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const s of series) for (let i = 0; i < s.x.length; i++) { const x = o.logx ? Math.log10(s.x[i]) : s.x[i], y = s.y[i]; if (!isFinite(x) || !isFinite(y)) continue; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    if (o.ylim) { y0 = o.ylim[0]; y1 = o.ylim[1]; } if (o.xlim) { x0 = o.xlim[0]; x1 = o.xlim[1]; }
    if (!isFinite(x0)) { x0 = 0; x1 = 1; y0 = 0; y1 = 1; } if (y1 - y0 < 1e-12) { y0 -= 1; y1 += 1; } const pad = (y1 - y0) * 0.08; if (!o.ylim) { y0 -= pad; y1 += pad; }
    const L = 46, Rr = 8, T = o.title ? 18 : 8, B = 22, X = (x) => L + (x - x0) / (x1 - x0 || 1) * (W - L - Rr), Y = (y) => H - B - (y - y0) / (y1 - y0) * (H - T - B);
    g.font = "11px system-ui, sans-serif"; g.fillStyle = ink; g.strokeStyle = grid; g.lineWidth = 1;
    const nice = (a, b, n) => { const st = Math.pow(10, Math.floor(Math.log10((b - a) / n || 1))), m = [1, 2, 5, 10].find((k) => (b - a) / (k * st) <= n) * st; const out = []; for (let v = Math.ceil(a / m) * m; v <= b + 1e-9 * m; v += m) out.push(v); return out; };
    for (const v of nice(y0, y1, 5)) { g.beginPath(); g.moveTo(L, Y(v)); g.lineTo(W - Rr, Y(v)); g.stroke(); g.textAlign = "right"; g.fillText(f3(v, 3), L - 4, Y(v) + 4); }
    for (const v of (o.logx ? nice(x0, x1, 6).filter((v) => Math.abs(v - Math.round(v)) < 1e-9) : nice(x0, x1, 6))) { g.beginPath(); g.moveTo(X(v), T); g.lineTo(X(v), H - B); g.stroke(); g.textAlign = "center"; g.fillText(o.logx ? "10^" + v : f3(v, 3), X(v), H - 6); }
    if (o.title) { g.textAlign = "left"; g.font = "600 12px system-ui, sans-serif"; g.fillText(o.title, L, 13); }
    if (o.hlines) for (const [v, c] of o.hlines) { g.strokeStyle = c; g.setLineDash([4, 4]); g.beginPath(); g.moveTo(L, Y(v)); g.lineTo(W - Rr, Y(v)); g.stroke(); g.setLineDash([]); }
    if (o.vlines) for (const [v, c] of o.vlines) { const xv = o.logx ? Math.log10(v) : v; g.strokeStyle = c; g.setLineDash([4, 4]); g.beginPath(); g.moveTo(X(xv), T); g.lineTo(X(xv), H - B); g.stroke(); g.setLineDash([]); }
    series.forEach((s, k) => { g.strokeStyle = s.c || COL[k % COL.length]; g.lineWidth = s.w || 1.8; if (s.dash) g.setLineDash(s.dash); g.beginPath(); let pen = false;
      for (let i = 0; i < s.x.length; i++) { const x = o.logx ? Math.log10(s.x[i]) : s.x[i], y = s.y[i]; if (!isFinite(x) || !isFinite(y)) { pen = false; continue; } if (s.dots) { g.fillStyle = g.strokeStyle; g.fillRect(X(x) - 1.5, Y(y) - 1.5, 3, 3); continue; } if (pen) g.lineTo(X(x), Y(y)); else g.moveTo(X(x), Y(y)); pen = true; }
      g.stroke(); g.setLineDash([]); });
    let lx = L + 6; g.textAlign = "left"; g.font = "11px system-ui, sans-serif";
    series.forEach((s, k) => { if (!s.name) return; g.fillStyle = s.c || COL[k % COL.length]; g.fillRect(lx, T + 4, 10, 3); g.fillStyle = ink; g.fillText(s.name, lx + 13, T + 9); lx += g.measureText(s.name).width + 26; });
    return { X, Y, x0, x1, y0, y1 };
  }

  /* ---------------------------------------------------------------- 3D view */
  function View(cv, lab) {
    const V = { yaw: -0.6, pitch: 0.45, zoom: 1, pan: [0, 0], mid: 0.62, cv };
    V.proj = (p) => { const cy = Math.cos(V.yaw), sy = Math.sin(V.yaw), cp = Math.cos(V.pitch), sp = Math.sin(V.pitch);
      const x1 = cy * p[0] - sy * p[1], y1 = sy * p[0] + cy * p[1], z1 = p[2]; const sx = x1, sz = cp * z1 - sp * y1, depth = sp * z1 + cp * y1; return [sx, sz, depth]; };
    V.toScreen = (p) => { const W = cv.clientWidth, H = cv.clientHeight, s = V.scale * V.zoom, q = V.proj(p); return [W / 2 + V.pan[0] + s * q[0], H * V.mid + V.pan[1] - s * q[1], q[2]]; };
    V.fromScreen2D = (sx, sy) => { const W = cv.clientWidth, H = cv.clientHeight, s = V.scale * V.zoom; return [(sx - W / 2 - V.pan[0]) / s, -(sy - H * V.mid - V.pan[1]) / s]; };
    let drag = null;
    cv.addEventListener("pointerdown", (e) => { cv.setPointerCapture(e.pointerId); const r = cv.getBoundingClientRect(); drag = { x: e.clientX, y: e.clientY, yaw: V.yaw, pitch: V.pitch, ik: lab.ikDrag && lab.ikDrag(e.clientX - r.left, e.clientY - r.top, true) }; });
    cv.addEventListener("pointermove", (e) => { if (!drag) return; const r = cv.getBoundingClientRect(); if (drag.ik) { lab.ikDrag(e.clientX - r.left, e.clientY - r.top, false); return; }
      V.yaw = drag.yaw + (e.clientX - drag.x) * 0.01; V.pitch = Math.max(-1.5, Math.min(1.5, drag.pitch + (e.clientY - drag.y) * 0.01)); lab.draw(); });
    cv.addEventListener("pointerup", () => { drag = null; }); cv.addEventListener("pointercancel", () => { drag = null; });
    cv.addEventListener("wheel", (e) => { e.preventDefault(); V.zoom *= Math.exp(-e.deltaY * 0.001); lab.draw(); }, { passive: false });
    return V;
  }

  /* ================================================================ the lab */
  const Lab = FS.RobotLab = {};
  Lab.open = function (onExit, o = {}) {
    const RB = R(); if (!RB) return;
    const root = el("div", "rb-root"); document.body.appendChild(root);
    const S = { key: o.robot || "twoLink", tab: o.tab || "arm", robot: null, q: null, target: null, sim: null, anim: null, play: 0, gains: null, ctrl: "pd+g", traj: "quintic", T: 1.5, qGoal: null, noise: 0, cpr: 0, delay: 0, dist: 0, mode: "torque", tj: 0, tune: null, showWS: false, ws: null, cp: { Qx: 10, Qth: 100, Qv: 1, Qw: 1, R: 0.1, sim: null }, tauUser: null };
    const TABS = [["arm", "Arm & DH"], ["jac", "Jacobian & singularities"], ["dyn", "Torque & dynamics"], ["ctl", "Position control"], ["tune", "Gain tuning"], ["bal", "Balance (LQR)"]];
    root.innerHTML = `<div class="rb-bar"><button class="rb-back" aria-label="Back">‹ Back</button><b class="rb-title">Robotics Lab</b>
      <div class="rb-tabs" role="tablist">${TABS.map(([k, t]) => `<button role="tab" data-tab="${k}">${t}</button>`).join("")}</div></div>
      <div class="rb-main"><div class="rb-stage"><canvas class="rb-cv"></canvas><div class="rb-hud"></div></div><div class="rb-side"></div></div>`;
    const cv = root.querySelector(".rb-cv"), side = root.querySelector(".rb-side"), hud = root.querySelector(".rb-hud");
    const L = { draw: () => draw() }, V = View(cv, L);
    root.querySelector(".rb-back").onclick = () => { stop(); root.remove(); window.removeEventListener("resize", onRs); if (onExit) onExit(); };
    root.querySelectorAll("[data-tab]").forEach((b) => (b.onclick = () => { S.tab = b.dataset.tab; stop(); render(); b.scrollIntoView({ block: "nearest", inline: "nearest" }); }));
    const onRs = () => draw(); window.addEventListener("resize", onRs);
    function stop() { cancelAnimationFrame(S.anim); S.anim = null; S.play = 0; }
    function load(key) { S.key = key; S.robot = RB.lib[key](); S.q = S.robot.q0.slice(); S.qGoal = S.robot.q0.map((x, i) => x + (S.robot.links[i].type === "P" ? 0.05 : 0.5)); S.ws = null; S.sim = null; S.tauUser = null;
      S.gains = defaultGains(); V.scale = 0.42 * Math.min(cv.clientWidth || 600, cv.clientHeight || 400) / S.robot.reach(); if (S.robot.planar) { V.yaw = 0; V.pitch = -Math.PI / 2; V.mid = 0.5; } else { V.yaw = -0.6; V.pitch = 0.45; V.mid = 0.62; } }
    function defaultGains() { const r = S.robot; return { joints: r.links.map((_, j) => { const m = RB.jointModel(r, j, r.q0, true), g = RB.polePlace(m, 12, 0.9, false); return { kp: +g.kp.toPrecision(3), ki: 0, kd: +g.kd.toPrecision(3), N: 100 }; }), kx: 400, dx: 40, dq: 0.5, K: null }; }

    /* ---------------- drawing the arm */
    function draw(qOver) {
      const r = S.robot, q = qOver || S.q, W = cv.clientWidth, H = cv.clientHeight, dpr = Math.min(2, window.devicePixelRatio || 1);
      if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
      if (!V.scale || !isFinite(V.scale)) V.scale = 0.42 * Math.min(W, H) / r.reach();
      const g = cv.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
      const dark = document.body.matches(".dark, .theme-dark"); g.fillStyle = dark ? "#0f1720" : "#f7f9fb"; g.fillRect(0, 0, W, H);
      if (S.tab === "bal") return drawCartPole(g, W, H, dark);
      const P = (p) => V.toScreen(p), reach = r.reach();
      // floor grid
      g.strokeStyle = dark ? "#1f2d3b" : "#e2e7ec"; g.lineWidth = 1; const n = 8, st = reach / 4;
      for (let i = -n; i <= n; i++) { const a = r.planar ? [i * st / 2, -reach * 1.1, 0] : [i * st / 2, -n * st / 2, 0], b = r.planar ? [i * st / 2, reach * 1.1, 0] : [i * st / 2, n * st / 2, 0]; let A = P(a), B = P(b); g.beginPath(); g.moveTo(A[0], A[1]); g.lineTo(B[0], B[1]); g.stroke();
        const c = r.planar ? [-reach * 1.1, i * st / 2, 0] : [-n * st / 2, i * st / 2, 0], d = r.planar ? [reach * 1.1, i * st / 2, 0] : [n * st / 2, i * st / 2, 0]; A = P(c); B = P(d); g.beginPath(); g.moveTo(A[0], A[1]); g.lineTo(B[0], B[1]); g.stroke(); }
      // workspace cloud
      if ((S.tab === "jac" && S.showWS) && S.ws) { const wmax = S.ws.wmax || 1; for (const [p, w] of S.ws.pts) { const s = P(p), t = Math.min(1, w / wmax); g.fillStyle = `hsl(${(240 - 240 * t).toFixed(0)},80%,${dark ? 60 : 50}%)`; g.fillRect(s[0] - 1.5, s[1] - 1.5, 3, 3); } }
      // target path / ghost of goal
      if (S.tab === "ctl" && S.qGoal) { const pts = r.points(S.qGoal); g.strokeStyle = dark ? "rgba(255,255,255,.18)" : "rgba(0,0,0,.15)"; g.lineWidth = 6; g.lineCap = "round"; g.beginPath(); pts.forEach((p, i) => { const s = P(p); if (i) g.lineTo(s[0], s[1]); else g.moveTo(s[0], s[1]); }); g.stroke(); }
      if (S.tab === "ctl" && S.sim && S.sim.tip && S.sim.tip.length) { g.strokeStyle = "#fb8c00"; g.lineWidth = 1.5; g.beginPath(); S.sim.tip.forEach((p, i) => { const s = P(p); if (i) g.lineTo(s[0], s[1]); else g.moveTo(s[0], s[1]); }); g.stroke(); }
      const F = r.frames(q), pts = F.map((T) => [T[0][3], T[1][3], T[2][3]]);
      // links
      g.lineCap = "round"; g.lineJoin = "round";
      for (let i = 0; i + 1 < pts.length; i++) { const a = P(pts[i]), b = P(pts[i + 1]); if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.5) continue; g.strokeStyle = dark ? "#90a4ae" : "#546e7a"; g.lineWidth = 12; g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); g.strokeStyle = dark ? "#cfd8dc" : "#b0bec5"; g.lineWidth = 7; g.stroke(); }
      // base
      const b0 = P(pts[0]); g.fillStyle = dark ? "#78909c" : "#455a64"; g.fillRect(b0[0] - 18, b0[1] - 4, 36, 10);
      // joints and frames
      const ax = reach * 0.08;
      for (let i = 0; i < F.length - 1; i++) { const T = F[i], o = pts[i], s = P(o); const jt = i < r.n ? r.links[i].type : null;
        if (S.tab === "arm" || S.tab === "jac") for (let a = 0; a < 3; a++) { const e = P([o[0] + ax * T[0][a], o[1] + ax * T[1][a], o[2] + ax * T[2][a]]); g.strokeStyle = ["#e53935", "#43a047", "#1e88e5"][a]; g.lineWidth = 2; g.beginPath(); g.moveTo(s[0], s[1]); g.lineTo(e[0], e[1]); g.stroke(); }
        if (i < r.n) { const jo = r.modified ? pts[i + 1] : o, js = P(jo); g.fillStyle = jt === "P" ? "#fb8c00" : "#1e88e5"; g.strokeStyle = dark ? "#0f1720" : "#fff"; g.lineWidth = 2; g.beginPath(); if (jt === "P") g.rect(js[0] - 7, js[1] - 7, 14, 14); else g.arc(js[0], js[1], 8, 0, 7); g.fill(); g.stroke(); g.fillStyle = "#fff"; g.font = "bold 10px system-ui"; g.textAlign = "center"; g.fillText(String(i + 1), js[0], js[1] + 3.5); } }
      // tool frame
      const Tt = F[F.length - 1], to = pts[pts.length - 1], ts = P(to);
      for (let a = 0; a < 3; a++) { const e = P([to[0] + 1.6 * ax * Tt[0][a], to[1] + 1.6 * ax * Tt[1][a], to[2] + 1.6 * ax * Tt[2][a]]); g.strokeStyle = ["#e53935", "#43a047", "#1e88e5"][a]; g.lineWidth = 3; g.beginPath(); g.moveTo(ts[0], ts[1]); g.lineTo(e[0], e[1]); g.stroke(); }
      g.fillStyle = "#fb8c00"; g.beginPath(); g.arc(ts[0], ts[1], 5, 0, 7); g.fill();
      // manipulability ellipse (velocity) at the tool
      if (S.tab === "jac") { const J = r.jacobian(q), Jv = [J[0], J[1], J[2]], Sv = RB.la.svd(Jv), sc = reach * 0.25 / Math.max(Sv.s[0], 1e-9);
        g.strokeStyle = dark ? "#ce93d8" : "#8e24aa"; g.lineWidth = 2; g.beginPath(); for (let k = 0; k <= 64; k++) { const t = 2 * Math.PI * k / 64; let p;
          if (r.planar) { const U = Sv.U; p = [to[0] + sc * (Sv.s[0] * Math.cos(t) * U[0][0] + Sv.s[1] * Math.sin(t) * U[1][0]), to[1] + sc * (Sv.s[0] * Math.cos(t) * U[0][1] + Sv.s[1] * Math.sin(t) * U[1][1]), to[2]]; }
          else { const U = Sv.U; p = [0, 1, 2].map((d) => to[d] + sc * (Sv.s[0] * Math.cos(t) * U[0][d] + Sv.s[1] * Math.sin(t) * U[1][d])); }
          const s2 = P(p); if (k) g.lineTo(s2[0], s2[1]); else g.moveTo(s2[0], s2[1]); } g.stroke();
        if (!r.planar) { const U = Sv.U, e = P([0, 1, 2].map((d) => to[d] + sc * Sv.s[2] * U[2][d])), e2 = P([0, 1, 2].map((d) => to[d] - sc * Sv.s[2] * U[2][d])); g.beginPath(); g.moveTo(e[0], e[1]); g.lineTo(e2[0], e2[1]); g.stroke(); }
        const sg = r.singular(q); if (sg.near) { const d = sg.lost.length >= 2 ? sg.lost : [1, 0], e = P([to[0] + reach * 0.3 * (d[0] || 0), to[1] + reach * 0.3 * (d[1] || 0), to[2] + reach * 0.3 * (r.planar ? 0 : d[2] || 0)]);
          g.strokeStyle = "#e53935"; g.lineWidth = 3; g.setLineDash([6, 4]); g.beginPath(); g.moveTo(ts[0], ts[1]); g.lineTo(e[0], e[1]); g.stroke(); g.setLineDash([]); g.fillStyle = "#e53935"; g.font = "600 12px system-ui"; g.textAlign = "left"; g.fillText("cannot move this way", e[0] + 4, e[1]); } }
      // IK target
      if (S.target && (S.tab === "arm" || S.tab === "jac")) { const s = P(S.target); g.strokeStyle = "#e53935"; g.lineWidth = 2; g.beginPath(); g.arc(s[0], s[1], 10, 0, 7); g.moveTo(s[0] - 14, s[1]); g.lineTo(s[0] + 14, s[1]); g.moveTo(s[0], s[1] - 14); g.lineTo(s[0], s[1] + 14); g.stroke(); }
      // torque bars
      if (S.tab === "dyn") { const tau = S.tauShow || r.gravity(q); tau.forEach((t, i) => { const jo = r.modified ? pts[i + 1] : pts[i], s = P(jo), tm = r.links[i].motor ? r.links[i].motor.tmax : Math.max(...tau.map(Math.abs), 1e-9), h = 40 * Math.max(-1.2, Math.min(1.2, t / tm));
        g.fillStyle = Math.abs(t) > tm ? "#e53935" : "#43a047"; g.fillRect(s[0] + 12, s[1] - Math.max(0, h), 7, Math.abs(h)); g.fillStyle = dark ? "#cfd8e3" : "#33404d"; g.font = "11px system-ui"; g.textAlign = "left"; g.fillText(f3(t, 2) + " N·m", s[0] + 24, s[1] + 18); }); }
    }

    /* ---------------- IK by dragging (planar robots, or any robot in the current view plane) */
    L.ikDrag = (sx, sy, start) => {
      if (S.tab !== "arm" && S.tab !== "jac") return false; const r = S.robot;
      const tip = r.points(S.q).pop(), ts = V.toScreen(tip);
      if (start && Math.hypot(sx - ts[0], sy - ts[1]) > 36 && !S.target) return false;
      if (start && S.target) { const s0 = V.toScreen(S.target); if (Math.hypot(sx - s0[0], sy - s0[1]) > 36 && Math.hypot(sx - ts[0], sy - ts[1]) > 36) return false; }
      // move the target in the screen plane through the current tip
      const cy = Math.cos(V.yaw), sy0 = Math.sin(V.yaw), cp = Math.cos(V.pitch), sp = Math.sin(V.pitch), s = V.scale * V.zoom;
      const dx = (sx - ts[0]) / s, dz = -(sy - ts[1]) / s, ex = [cy, -sy0, 0], ez = [sp * sy0, sp * cy, cp];   // screen right / up in world
      const p = r.planar ? [tip[0] + dx, tip[1] + dz, tip[2]] : [0, 1, 2].map((d) => tip[d] + dx * ex[d] + dz * ez[d]);
      S.target = p; const res = r.ik({ p }, S.q, { rows: r.planar ? [0, 1] : [0, 1, 2], maxIt: 60 }); S.q = res.q; S.ikRes = res; draw(); panel(); return true;
    };

    /* ================================================================ side panels */
    function render() { root.querySelectorAll("[data-tab]").forEach((b) => b.classList.toggle("on", b.dataset.tab === S.tab)); panel(true); draw(); }
    const sel = (id, opts, v) => `<select id="${id}">${opts.map(([k, t]) => `<option value="${k}"${k === v ? " selected" : ""}>${esc(t)}</option>`).join("")}</select>`;
    const theory = (h) => `<details class="rb-th"><summary>Theory</summary>${h}</details>`;
    function jointSliders() { const r = S.robot; return r.links.map((Lk, i) => { const P = Lk.type === "P", v = P ? S.q[i] : S.q[i] / D2R, lo = P ? Lk.qmin : Lk.qmin / D2R, hi = P ? Lk.qmax : Lk.qmax / D2R;
      return `<label class="rb-sl">q${i + 1} ${P ? "(slide)" : ""}<input type="range" data-q="${i}" min="${lo}" max="${hi}" step="${P ? 0.001 : 0.5}" value="${v}"><span>${P ? f3(v, 3) + " m" : f3(v, 1) + "°"}</span></label>`; }).join(""); }
    function bindSliders() { side.querySelectorAll("[data-q]").forEach((s) => (s.oninput = () => { const i = +s.dataset.q, P = S.robot.links[i].type === "P"; S.q[i] = P ? +s.value : +s.value * D2R; s.nextElementSibling.textContent = P ? f3(+s.value, 3) + " m" : f3(+s.value, 1) + "°"; S.target = null; draw(); live(); })); }
    function robotPick() { return `<label class="rb-f">Robot ${sel("rbPick", FS.ROBOTS, S.key)}</label><p class="rb-about">${esc(S.robot.about)}</p>`; }
    function bindPick() { const p = side.querySelector("#rbPick"); if (p) p.onchange = () => { load(p.value); render(); }; }
    function matHTML(M, d = 3, rl, cl) { return `<table class="rb-mat">${cl ? "<tr><th></th>" + cl.map((c) => `<th>${c}</th>`).join("") + "</tr>" : ""}${M.map((r, i) => `<tr>${rl ? `<th>${rl[i]}</th>` : ""}${r.map((v) => `<td>${f3(Math.abs(v) < 5e-13 ? 0 : v, d)}</td>`).join("")}</tr>`).join("")}</table>`; }
    let liveFn = null; function live() { if (liveFn) liveFn(); }

    function panel() {
      const r = S.robot; liveFn = null; hud.innerHTML = "";
      if (S.tab === "arm") {
        const rows = r.links.map((Lk, i) => `<tr><td>${i + 1}</td><td><select data-dh="${i}" data-k="type"><option${Lk.type === "R" ? " selected" : ""}>R</option><option${Lk.type === "P" ? " selected" : ""}>P</option></select></td>
          ${["a", "alpha", "d", "theta"].map((k) => `<td><input data-dh="${i}" data-k="${k}" value="${f3(k === "alpha" || k === "theta" ? Lk[k] / D2R : Lk[k], 4)}" inputmode="decimal"></td>`).join("")}</tr>`).join("");
        side.innerHTML = robotPick() + `<h4>Denavit–Hartenberg table</h4>
          <div class="rb-row"><label><input type="radio" name="dhc" value="std"${r.modified ? "" : " checked"}> Standard (distal)</label><label><input type="radio" name="dhc" value="mod"${r.modified ? " checked" : ""}> Modified (Craig)</label></div>
          <table class="rb-dh"><tr><th>i</th><th>joint</th><th>a<sub>i</sub> m</th><th>α<sub>i</sub> °</th><th>d<sub>i</sub> m</th><th>θ<sub>i</sub> °</th></tr>${rows}</table>
          <div class="rb-row"><button class="btn small" id="rbAdd">+ link</button><button class="btn small" id="rbDel">− link</button><button class="btn small" id="rbHome">Home pose</button></div>
          <h4>Joints</h4>${jointSliders()}<div id="rbPose"></div>
          <p class="rb-tip">Drag the orange tool point to move the arm by inverse kinematics; drag elsewhere to turn the view.</p>
          ${theory(`<p>Each link is described by four numbers. With the <b>standard</b> convention, frame <i>i</i> sits at the far end of link <i>i</i> and</p>${tex("{}^{i-1}T_i = R_z(\\theta_i)\\,T_z(d_i)\\,T_x(a_i)\\,R_x(\\alpha_i)", 1)}
            <p>With the <b>modified</b> (Craig) convention the frame sits at the near end: ${tex("{}^{i-1}T_i = R_x(\\alpha_{i-1})\\,T_x(a_{i-1})\\,R_z(\\theta_i)\\,T_z(d_i)")}. A revolute joint varies θ, a prismatic joint varies d.</p>
            <p>Forward kinematics multiplies the link transforms: ${tex("{}^0T_n = {}^0T_1\\,{}^1T_2\\cdots{}^{n-1}T_n")}. The last column is the tool position, the 3×3 block its orientation.</p>
            <p>Inverse kinematics here uses <b>damped least squares</b>: ${tex("\\Delta q = J^T\\,(J J^T + \\lambda^2 I)^{-1}\\,e")}, which stays bounded near singularities where ${tex("J^{-1}")} blows up.</p>`)}`;
        bindPick(); bindSliders();
        side.querySelectorAll("[name=dhc]").forEach((x) => (x.onchange = () => { r.modified = x.value === "mod"; draw(); live(); }));
        side.querySelectorAll("[data-dh]").forEach((x) => (x.onchange = () => { const i = +x.dataset.dh, k = x.dataset.k, Lk = r.links[i]; if (k === "type") { Lk.type = x.value; if (Lk.type === "P") { Lk.qmin = 0; Lk.qmax = 0.5; S.q[i] = 0.1; } else { Lk.qmin = -Math.PI; Lk.qmax = Math.PI; S.q[i] = 0; } panel(); }
          else { const v = parseFloat(x.value); if (!isFinite(v)) return; Lk[k] = k === "alpha" || k === "theta" ? v * D2R : v; } S.ws = null; draw(); live(); }));
        side.querySelector("#rbAdd").onclick = () => { r.links.push({ type: "R", a: 0.2, alpha: 0, d: 0, theta: 0, offset: 0, qmin: -Math.PI, qmax: Math.PI, m: 0.5, rc: [-0.1, 0, 0], I: [0.001, 0.002, 0.002], b: 0.02, fc: 0 }); r.n++; S.q.push(0); r.q0.push(0); S.gains = defaultGains(); S.qGoal = S.q.slice(); V.scale = null; render(); };
        side.querySelector("#rbDel").onclick = () => { if (r.n < 2) return; r.links.pop(); r.n--; S.q.pop(); r.q0.pop(); S.gains = defaultGains(); S.qGoal = S.q.slice(); V.scale = null; render(); };
        side.querySelector("#rbHome").onclick = () => { S.q = r.q0.slice(); S.target = null; render(); };
        liveFn = () => { const T = r.fk(S.q), e = RB.la.rpy(RB.la.rot(T)); side.querySelector("#rbPose").innerHTML = `<h4>Tool pose ${tex("{}^0T_{tool}")}</h4>${matHTML(T, 3)}
          <p>Position (${f3(T[0][3])}, ${f3(T[1][3])}, ${f3(T[2][3])}) m · roll ${f3(e[0] / D2R, 1)}°, pitch ${f3(e[1] / D2R, 1)}°, yaw ${f3(e[2] / D2R, 1)}°${S.ikRes ? ` · IK error ${f3(S.ikRes.err * 1000, 2)} mm in ${S.ikRes.iterations} steps` : ""}</p>`; };
        live();
      }
      else if (S.tab === "jac") {
        side.innerHTML = robotPick() + `<h4>Joints</h4>${jointSliders()}<div id="rbJ"></div>
          <div class="rb-row"><button class="btn small" id="rbWS">${S.showWS ? "Hide" : "Show"} workspace</button><button class="btn small" id="rbSing">Go to a singularity</button></div>
          ${r.n >= 2 ? `<h4>Singularity map</h4><div class="rb-row">joints ${sel("rbMi", r.links.map((_, i) => [String(i), "q" + (i + 1)]), "0")} × ${sel("rbMj", r.links.map((_, i) => [String(i), "q" + (i + 1)]), String(Math.min(1, r.n - 1)))}<button class="btn small" id="rbMap">Draw</button></div><canvas class="rb-map"></canvas><p class="rb-tip">Dark = low manipulability (near a singularity). Tap the map to go to that pose.</p>` : ""}
          ${theory(`<p>The <b>geometric Jacobian</b> maps joint speeds to the tool's linear and angular velocity: ${tex("\\begin{bmatrix} v \\\\ \\omega \\end{bmatrix} = J(q)\\,\\dot q")}. For a revolute joint i: ${tex("J_i = \\begin{bmatrix} z_{i-1} \\times (p_e - p_{i-1}) \\\\ z_{i-1} \\end{bmatrix}")}; prismatic: ${tex("\\begin{bmatrix} z_{i-1} \\\\ 0 \\end{bmatrix}")}.</p>
            <p>The singular value decomposition ${tex("J = U\\Sigma V^T")} gives the velocity ellipse (purple): its axes are the columns of U scaled by σ. A <b>singularity</b> is where the smallest σ → 0: the tool cannot move along that column of U (red arrow) whatever the joints do, and the joint speeds for a given tool speed (${tex("\\dot q = J^{-1} v")}) become unbounded.</p>
            <p>Measures: manipulability ${tex("w = \\sqrt{\\det(JJ^T)} = \\prod \\sigma_i")} (Yoshikawa), condition number ${tex("\\kappa = \\sigma_{max}/\\sigma_{min}")}. By force duality ${tex("\\tau = J^T F")}: in the lost direction the arm holds force for free, which is why you lock your elbow to carry a heavy bag.</p>
            <p>Typical singularities: <b>boundary</b> (arm stretched or folded, e.g. 2-link q2 = 0), <b>shoulder</b> (wrist centre on the base axis), <b>wrist</b> (two wrist axes in line, PUMA/UR5 q5 = 0).</p>`)}`;
        bindPick(); bindSliders();
        side.querySelector("#rbWS").onclick = () => { S.showWS = !S.showWS; if (S.showWS && !S.ws) { const pts = []; let wmax = 0; let sd = 7; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
          for (let k = 0; k < 2500; k++) { const q = r.links.map((Lk) => Lk.qmin + (Lk.qmax - Lk.qmin) * rnd()), w = r.singular(q).w; wmax = Math.max(wmax, w); pts.push([r.points(q).pop(), w]); } S.ws = { pts, wmax }; } panel(); draw(); };
        side.querySelector("#rbSing").onclick = () => { // walk down the gradient of w
          let q = S.q.slice(); for (let it = 0; it < 200; it++) { const w0 = r.singular(q).w, gr = q.map((_, i) => { const qq = q.slice(); qq[i] += 1e-4; return (r.singular(qq).w - w0) / 1e-4; }), n = Math.hypot(...gr) || 1; q = r.clamp(q.map((x, i) => x - 0.05 * gr[i] / n)); if (r.singular(q).w < 1e-5) break; }
          S.q = q; panel(); draw(); };
        const mp = side.querySelector("#rbMap"); if (mp) { const cvm = side.querySelector(".rb-map"); let last = null;
          mp.onclick = () => { const i = +side.querySelector("#rbMi").value, j = +side.querySelector("#rbMj").value; if (i === j) return; const N = 48, M = r.singMap(i, j, N, S.q); let mx = 0; M.forEach((row) => row.forEach((v) => (mx = Math.max(mx, v)))); last = { i, j, N };
            const W = cvm.clientWidth, H = cvm.clientHeight, dpr = Math.min(2, devicePixelRatio || 1); cvm.width = W * dpr; cvm.height = H * dpr; const g = cvm.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0);
            for (let a = 0; a < N; a++) for (let b = 0; b < N; b++) { const t = Math.pow(M[a][b] / (mx || 1), 0.5); g.fillStyle = `hsl(${200 - 160 * t},70%,${12 + 60 * t}%)`; g.fillRect(a * W / N, H - (b + 1) * H / N, W / N + 1, H / N + 1); }
            g.fillStyle = "#fff"; g.font = "11px system-ui"; g.fillText(`q${i + 1} →`, 6, H - 6); g.save(); g.translate(12, H - 30); g.rotate(-Math.PI / 2); g.fillText(`q${j + 1} →`, 0, 0); g.restore(); };
          cvm.onclick = (e) => { if (!last) return; const rc = cvm.getBoundingClientRect(), u = (e.clientX - rc.left) / rc.width, v = 1 - (e.clientY - rc.top) / rc.height, A = r.links[last.i], B = r.links[last.j]; S.q[last.i] = A.qmin + u * (A.qmax - A.qmin); S.q[last.j] = B.qmin + v * (B.qmax - B.qmin); panel(); draw(); }; }
        liveFn = () => { const sg = r.singular(S.q), J = r.jacobian(S.q), rows = r.taskRows(), names = ["vx", "vy", "vz", "ωx", "ωy", "ωz"];
          side.querySelector("#rbJ").innerHTML = `<h4>Jacobian J(q)</h4>${matHTML(J, 3, names, r.links.map((_, i) => "q̇" + (i + 1)))}
            <p>Task rows used: ${rows.map((k) => names[k]).join(", ")} · singular values ${sg.sv.map((v) => f3(v)).join(", ")}</p>
            <p><b>w = ${f3(sg.w, 4)}</b> · κ = ${f3(sg.cond, 1)} ${sg.near ? '<b class="rb-bad">· SINGULAR: the tool cannot move along the red arrow</b>' : ""}</p>
            <p>Lost direction (U, last column): [${sg.lost.map((v) => f3(v, 2)).join(", ")}] · null-space joint motion (V): [${sg.null.map((v) => f3(v, 2)).join(", ")}]</p>`;
          hud.innerHTML = `w ${f3(sg.w, 4)} · κ ${f3(sg.cond, 1)}`; };
        live();
      }
      else if (S.tab === "dyn") {
        if (!S.tauUser) S.tauUser = r.gravity(S.q).map((v) => +v.toFixed(3));
        side.innerHTML = robotPick() + `<h4>Joints</h4>${jointSliders()}<div id="rbD"></div>
          <h4>Torque-control playground</h4><p class="rb-tip">Set each joint torque and let go. With exactly the gravity torque the arm floats; anything else accelerates it: ${tex("M(q)\\ddot q = \\tau - C(q,\\dot q)\\dot q - g(q) - \\tau_f")}.</p>
          ${r.links.map((Lk, i) => `<label class="rb-f">τ${i + 1} ${Lk.type === "P" ? "N" : "N·m"} <input data-tau="${i}" value="${S.tauUser[i]}" inputmode="decimal"></label>`).join("")}
          <div class="rb-row"><button class="btn small" id="rbGrav">τ = g(q)</button><button class="btn small" id="rbZero">τ = 0 (drop)</button><button class="btn small pri" id="rbRun">Release</button><button class="btn small" id="rbStop">Stop</button></div><canvas class="rb-plot" id="rbDP"></canvas>
          ${theory(`<p>The equations of motion of a serial arm: ${tex("M(q)\\ddot q + C(q,\\dot q)\\dot q + g(q) + \\tau_f = \\tau", 1)} M is the mass (inertia) matrix, C the Coriolis and centrifugal terms, g the gravity torques, ${tex("\\tau_f = b\\dot q + f_c\\,\\mathrm{sgn}(\\dot q)")} friction.</p>
            <p>They are computed by the <b>recursive Newton–Euler</b> algorithm: velocities and accelerations go out from the base, forces and moments come back from the tool. M(q) comes from n calls with unit accelerations and no gravity.</p>
            <p><b>Torque control</b>: the motor's current loop makes the motor a torque source, ${tex("\\tau_{joint} = G\\,k_t\\,i\\,\\eta")}. The motor's own rotor inertia is reflected through the gearbox as ${tex("G^2 J_m")}, often larger than the link itself: high gear ratios make joints look like decoupled inertias (that is why independent-joint PID works).</p>`)}`;
        bindPick(); bindSliders();
        side.querySelectorAll("[data-tau]").forEach((x) => (x.onchange = () => { S.tauUser[+x.dataset.tau] = parseFloat(x.value) || 0; }));
        side.querySelector("#rbGrav").onclick = () => { S.tauUser = r.gravity(S.q).map((v) => +v.toFixed(4)); panel(); };
        side.querySelector("#rbZero").onclick = () => { S.tauUser = r.links.map(() => 0); panel(); };
        side.querySelector("#rbStop").onclick = () => stop();
        side.querySelector("#rbRun").onclick = () => { stop(); let q = S.q.slice(), qd = r.links.map(() => 0); const tau = S.tauUser.slice(), hist = { t: [], q: r.links.map(() => []) }; let t = 0, last = performance.now();
          const step = (now) => { const dtw = Math.min(0.05, (now - last) / 1000); last = now; const h = 0.002;
            for (let s = 0; s < Math.round(dtw / h); s++) { const a = r.accel(q, qd, tau); qd = qd.map((v, i) => v + h * a[i]); q = q.map((x, i) => x + h * qd[i]); for (let i = 0; i < r.n; i++) { const Lk = r.links[i]; if (q[i] > Lk.qmax) { q[i] = Lk.qmax; qd[i] = Math.min(0, qd[i]); } if (q[i] < Lk.qmin) { q[i] = Lk.qmin; qd[i] = Math.max(0, qd[i]); } } t += h; }
            S.q = q; S.tauShow = tau; hist.t.push(t); q.forEach((v, i) => hist.q[i].push(r.links[i].type === "P" ? v : v / D2R)); if (hist.t.length > 600) { hist.t.shift(); hist.q.forEach((a) => a.shift()); }
            draw(); plot(side.querySelector("#rbDP"), hist.q.map((y, i) => ({ x: hist.t, y, name: "q" + (i + 1) })), { title: "joint angles (°) vs time (s)" }); if (t < 20) S.anim = requestAnimationFrame(step); };
          S.anim = requestAnimationFrame(step); };
        liveFn = () => { const M = r.massMatrix(S.q), gq = r.gravity(S.q); S.tauShow = gq;
          const mot = r.links.map((Lk, i) => (Lk.motor ? `<tr><td>${i + 1}</td><td>${f3(gq[i], 3)}</td><td>${Lk.motor.G}:1</td><td>${f3(Math.abs(gq[i]) / (Lk.motor.G * Lk.motor.kt * 0.9), 3)} A</td><td>${f3(Lk.motor.J * Lk.motor.G ** 2, 4)}</td><td>${f3(Lk.motor.tmax, 1)}</td></tr>` : "")).join("");
          side.querySelector("#rbD").innerHTML = `<h4>Mass matrix M(q) kg·m²</h4>${matHTML(M, 4)}<h4>Gravity torque g(q)</h4><p>${gq.map((v, i) => `τ${i + 1} = ${f3(v, 3)} ${r.links[i].type === "P" ? "N" : "N·m"}`).join(" · ")}</p>
            ${mot ? `<h4>Motors (holding this pose)</h4><table class="rb-mat"><tr><th>joint</th><th>τ N·m</th><th>gear</th><th>motor current</th><th>G²J<sub>m</sub> kg·m²</th><th>τ<sub>max</sub></th></tr>${mot}</table>` : ""}`; };
        live();
      }
      else if (S.tab === "ctl") ctlPanel();
      else if (S.tab === "tune") tunePanel();
      else if (S.tab === "bal") balPanel();
    }

    /* ---------------- position control */
    function ctlPanel() {
      const r = S.robot, G = S.gains;
      const gRows = r.links.map((_, i) => `<tr><td>${i + 1}</td>${["kp", "ki", "kd"].map((k) => `<td><input data-g="${i}" data-k="${k}" value="${f3(G.joints[i][k], 4)}" inputmode="decimal"></td>`).join("")}<td><input data-goal="${i}" value="${f3(r.links[i].type === "P" ? S.qGoal[i] : S.qGoal[i] / D2R, 3)}" inputmode="decimal"></td></tr>`).join("");
      side.innerHTML = robotPick() + `<h4>Controller</h4>
        <label class="rb-f">Law ${sel("rbCtl", [["pid", "Independent-joint PID"], ["pd+g", "PID + gravity compensation"], ["ct", "Computed torque (inverse dynamics)"], ["lqr", "LQR (linearised, gravity cancelled)"], ["jt", "Cartesian: Jacobian transpose"]], S.ctrl)}</label>
        <table class="rb-dh"><tr><th>joint</th><th>K<sub>p</sub></th><th>K<sub>i</sub></th><th>K<sub>d</sub></th><th>goal ${r.links.some((l) => l.type === "P") ? "°/m" : "°"}</th></tr>${gRows}</table>
        <p class="rb-tip">${S.ctrl === "ct" ? "Computed torque: K are the error dynamics (Kp = ω², Kd = 2ζω): the same for every pose." : S.ctrl === "lqr" ? "LQR gains come from the Gain tuning tab (Q and R weights). Press Compute LQR there or here." : S.ctrl === "jt" ? "Jacobian transpose: a virtual spring K<sub>x</sub> and damper D<sub>x</sub> pull the tool to the goal's tool position." : "Gains are in N·m/rad, N·m/(rad·s), N·m·s/rad."}</p>
        ${S.ctrl === "jt" ? `<div class="rb-row"><label class="rb-f">K<sub>x</sub> N/m <input id="rbKx" value="${G.kx}"></label><label class="rb-f">D<sub>x</sub> N·s/m <input id="rbDx" value="${G.dx}"></label></div>` : ""}
        ${S.ctrl === "lqr" ? `<button class="btn small" id="rbLQRc">Compute LQR (Bryson: 0.05 rad, 1 rad/s, motor τmax)</button>` : ""}
        <h4>Move</h4><div class="rb-row"><label class="rb-f">Trajectory ${sel("rbTr", [["step", "Step"], ["cubic", "Cubic"], ["quintic", "Quintic"], ["trap", "Trapezoidal speed"], ["line", "Straight line of the tool"]], S.traj)}</label><label class="rb-f">time s <input id="rbT" value="${S.T}"></label></div>
        <h4>Real-world effects</h4><div class="rb-row"><label class="rb-f">encoder CPR <input id="rbCPR" value="${S.cpr}" title="lines per revolution (×4 quadrature); 0 = perfect"></label><label class="rb-f">noise rad <input id="rbNo" value="${S.noise}"></label><label class="rb-f">delay ms <input id="rbDl" value="${S.delay * 1000}"></label><label class="rb-f">push N·m at 1 s <input id="rbDs" value="${S.dist}"></label></div>
        <div class="rb-row"><button class="btn pri" id="rbGo">Run</button><button class="btn small" id="rbRe">Replay</button><span id="rbMsg"></span></div>
        <canvas class="rb-plot" id="rbP1"></canvas><canvas class="rb-plot" id="rbP2"></canvas><canvas class="rb-plot" id="rbP3"></canvas><div id="rbSI"></div>
        ${theory(`<p><b>PID</b> per joint: ${tex("\\tau = K_p e + K_i\\!\\int e\\,dt + K_d\\,\\dot e_f")}, with a filtered derivative ${tex("\\dot e_f = \\frac{N s}{s+N} e")} (the encoder's steps would make a raw derivative spiky) and <b>anti-windup</b> by conditional integration (the integral stops while the motor is saturated).</p>
          <p><b>Gravity compensation</b> adds ${tex("g(q)")}: PD + g is globally stable for a fixed goal (Takegaki–Arimoto).</p>
          <p><b>Computed torque</b> cancels the nonlinear dynamics: ${tex("\\tau = M(q)(\\ddot q_r + K_d\\dot e + K_p e) + C\\dot q + g")}, which leaves ${tex("\\ddot e + K_d\\dot e + K_p e = 0")} at every pose, so ${tex("K_p = \\omega_n^2,\\ K_d = 2\\zeta\\omega_n")}.</p>
          <p><b>LQR</b> minimises ${tex("J = \\int (x^TQx + u^TRu)\\,dt")} for the linearised arm ${tex("\\dot x = Ax + Bu")}; the gain ${tex("K = R^{-1}B^TP")} comes from the Riccati equation.</p>
          <p><b>Trajectories</b>: a step asks for infinite acceleration (torque saturates); a quintic ${tex("s = 10\\tau^3 - 15\\tau^4 + 6\\tau^5")} starts and ends with zero speed and acceleration; a trapezoid limits speed and acceleration.</p>`)}`;
      bindPick();
      side.querySelector("#rbCtl").onchange = (e) => { S.ctrl = e.target.value; if (S.ctrl === "ct") G.joints.forEach((j) => { j.kp = 400; j.kd = 40; j.ki = 0; }); if (S.ctrl === "lqr" && !G.K) computeLQR(); ctlPanel(); };
      side.querySelectorAll("[data-g]").forEach((x) => (x.onchange = () => { const v = parseFloat(x.value); if (isFinite(v)) G.joints[+x.dataset.g][x.dataset.k] = v; }));
      side.querySelectorAll("[data-goal]").forEach((x) => (x.onchange = () => { const i = +x.dataset.goal, v = parseFloat(x.value); if (isFinite(v)) S.qGoal[i] = r.links[i].type === "P" ? v : v * D2R; draw(); }));
      const nb = (id, f) => { const e = side.querySelector(id); if (e) e.onchange = () => { const v = parseFloat(e.value); if (isFinite(v)) f(v); }; };
      nb("#rbKx", (v) => (G.kx = v)); nb("#rbDx", (v) => (G.dx = v)); nb("#rbT", (v) => (S.T = Math.max(0.05, v))); nb("#rbCPR", (v) => (S.cpr = Math.max(0, Math.round(v)))); nb("#rbNo", (v) => (S.noise = Math.max(0, v))); nb("#rbDl", (v) => (S.delay = Math.max(0, v / 1000))); nb("#rbDs", (v) => (S.dist = v));
      side.querySelector("#rbTr").onchange = (e) => (S.traj = e.target.value);
      const lq = side.querySelector("#rbLQRc"); if (lq) lq.onclick = () => { computeLQR(); side.querySelector("#rbMsg").textContent = "LQR gains ready"; };
      side.querySelector("#rbGo").onclick = () => runCtl();
      side.querySelector("#rbRe").onclick = () => S.sim && animate(S.sim);
      if (S.sim) showSim(S.sim);
    }
    function computeLQR() { const r = S.robot, um = r.links.map((Lk) => (Lk.motor ? Lk.motor.tmax : 50)), b = RB.bryson(r.links.map(() => 0.05).concat(r.links.map(() => 1)), um); S.gains.K = RB.robotLQR(r, S.q, b.Q, b.R).K; }
    function runCtl() {
      const r = S.robot, q0 = S.q.slice(), q1 = S.qGoal.slice(), msg = side.querySelector("#rbMsg"); stop();
      const T = S.T, Tr = RB.Traj, ref = S.traj === "step" ? Tr.step(q0, q1) : S.traj === "cubic" ? Tr.cubic(q0, q1, T) : S.traj === "trap" ? Tr.trapezoid(q0, q1, 1.5 * Math.max(...q0.map((a, i) => Math.abs(q1[i] - a))) / T, 6 * Math.max(...q0.map((a, i) => Math.abs(q1[i] - a))) / (T * T)) : S.traj === "line" ? Tr.line(r, q0, r.points(q1).pop(), T) : Tr.quintic(q0, q1, T);
      if (S.ctrl === "lqr" && !S.gains.K) computeLQR();
      const ctrl = RB.makeController(r, S.ctrl, S.gains, { target: r.points(q1).pop() });
      try { const t0 = performance.now(); S.sim = RB.simulate(r, { ctrl, ref, q0, T: T + 1.5, dt: 1e-3, sub: 2, noise: S.noise, encoderCPR: S.cpr, delay: S.delay, dist: S.dist ? (t) => (t >= 1 && t < 1.05 ? r.links.map(() => S.dist) : null) : null, tip: true, every: 5 }); S.sim.q0 = q0; S.sim.q1 = q1;
        msg.textContent = `simulated ${f3(T + 1.5, 2)} s in ${f3((performance.now() - t0) / 1000, 2)} s`; showSim(S.sim); animate(S.sim); }
      catch (e) { msg.innerHTML = `<b class="rb-bad">${esc(e.message)}</b>`; }
    }
    function showSim(sim) { const r = S.robot, cv1 = side.querySelector("#rbP1"); if (!cv1) return; const deg = (i) => (r.links[i].type === "P" ? 1 : 1 / D2R);
      plot(cv1, r.links.flatMap((_, i) => [{ x: sim.t, y: sim.q.map((q) => q[i] * deg(i)), name: "q" + (i + 1), c: COL[i] }, { x: sim.t, y: sim.ref.map((q) => q[i] * deg(i)), c: COL[i], dash: [4, 3], w: 1 }]), { title: "joint position (solid) and reference (dashed)" });
      plot(side.querySelector("#rbP2"), r.links.map((_, i) => ({ x: sim.t, y: sim.e.map((e) => e[i] * deg(i)), name: "e" + (i + 1) })), { title: "tracking error", hlines: [[0, "#999"]] });
      plot(side.querySelector("#rbP3"), r.links.map((_, i) => ({ x: sim.t, y: sim.u.map((u) => u[i]), name: "τ" + (i + 1) })), { title: "joint torque N·m" });
      side.querySelector("#rbSI").innerHTML = `<table class="rb-mat"><tr><th>joint</th><th>rise s</th><th>overshoot %</th><th>settle s</th><th>final error</th><th>peak τ</th></tr>${r.links.map((_, i) => { const si = RB.stepInfo(sim, i, sim.q0[i], sim.q1[i]); return `<tr><td>${i + 1}</td><td>${f3(si.rise, 3)}</td><td>${f3(si.overshoot, 1)}</td><td>${f3(si.settle, 3)}</td><td>${f3(si.sse * deg(i), 3)}${r.links[i].type === "P" ? " m" : "°"}</td><td>${f3(si.umax, 2)}</td></tr>`; }).join("")}</table>`; }
    function animate(sim) { stop(); let k = 0; const t0 = performance.now(); const step = (now) => { const t = (now - t0) / 1000; while (k + 1 < sim.t.length && sim.t[k + 1] <= t) k++; draw(sim.q[k]); hud.textContent = `t = ${f3(sim.t[k], 2)} s`; if (k + 1 < sim.t.length) S.anim = requestAnimationFrame(step); else S.q = sim.q[k].slice(); }; S.anim = requestAnimationFrame(step); }

    /* ---------------- gain tuning */
    function tunePanel() {
      const r = S.robot, j = Math.min(S.tj, r.n - 1), m = RB.jointModel(r, j, S.q, true), tn = S.tune || (S.tune = { method: "pole", wn: 12, zeta: 0.8, withI: false, delay: 0.005, tc: 0.05, rule: "classic", res: null });
      side.innerHTML = robotPick() + `<h4>Joint to tune ${sel("rbTj", r.links.map((_, i) => [String(i), "joint " + (i + 1)]), String(j))}</h4>
        <p>Model about this pose: J<sub>eff</sub> = ${f3(m.J, 4)} kg·m² (link + G²J<sub>m</sub>), b = ${f3(m.b, 3)} N·m·s/rad, gravity stiffness ∂g/∂q = ${f3(m.kgRaw, 3)} N·m/rad (cancelled by the gravity feed-forward of the PD + g law the step test uses, so the gains are placed on J s² + b s), τ<sub>max</sub> = ${f3(m.tmax, 2)} N·m</p>
        <label class="rb-f">Method ${sel("rbTm", [["pole", "Pole placement (ωn, ζ)"], ["zn", "Ziegler–Nichols (formula, ultimate gain)"], ["znx", "Ziegler–Nichols (experiment on the simulated arm)"], ["relay", "Relay auto-tune (Åström–Hägglund)"], ["fopdt", "Step test → FOPDT → SIMC / Cohen–Coon"], ["lqr", "LQR with Bryson's rule"], ["itae", "Optimise ITAE (Nelder–Mead)"]], tn.method)}</label>
        <div id="rbTo"></div><div class="rb-row"><button class="btn pri" id="rbTg">Find gains</button><button class="btn small" id="rbTa">Use in Position control</button></div><div id="rbTr"></div>
        <canvas class="rb-plot" id="rbB1"></canvas><canvas class="rb-plot" id="rbB2"></canvas><canvas class="rb-plot" id="rbB3"></canvas>
        ${theory(`<p>Around a pose each joint behaves like ${tex("J\\ddot q + b\\dot q + k_g q = \\tau")}, so a PID gives the closed loop ${tex("J s^3 + (b + K_d)s^2 + (k_g + K_p)s + K_i = 0")}.</p>
          <p><b>Pole placement</b>: match ${tex("s^2 + 2\\zeta\\omega_n s + \\omega_n^2")} (PD): ${tex("K_p = J\\omega_n^2 - k_g,\\ K_d = 2\\zeta\\omega_n J - b")}; with integral, place a third pole at ${tex("-\\alpha\\omega_n")}.</p>
          <p><b>Ziegler–Nichols</b> (1942): raise P gain until the loop oscillates steadily: ultimate gain ${tex("K_u")}, period ${tex("T_u")}. Classic PID: ${tex("K_p = 0.6K_u,\\ T_i = T_u/2,\\ T_d = T_u/8")}. A pure inertia only oscillates because of delay (sensor, computation, PWM), so the result depends on the delay you set.</p>
          <p><b>Relay test</b>: a relay of height d makes a limit cycle of amplitude a; the describing function gives ${tex("K_u \\approx 4d/(\\pi a)")} (approximate).</p>
          <p><b>Step test</b>: fit ${tex("G(s) = K e^{-\\theta s}/(\\tau s+1)")} to the speed response (28 % / 63 % times). SIMC (Skogestad 2003) for the position loop ${tex("K e^{-\\theta s}/(s(\\tau s+1))")}: ${tex("K_c = \\frac{1}{K(\\tau_c+\\theta)},\\ \\tau_I = 4(\\tau_c+\\theta),\\ \\tau_D = \\tau")}. Cohen–Coon gives the speed-loop PID.</p>
          <p><b>LQR</b>: Bryson's rule ${tex("Q_{ii} = 1/x_{i,max}^2,\\ R_{ii} = 1/u_{i,max}^2")}; the gains follow from the Riccati equation, with guaranteed 60° phase margin.</p>
          <p><b>Bode</b>: gain margin = how much the gain can grow before instability, phase margin = 180° + phase at the crossover; ≥ 45° is a good target.</p>`)}`;
      bindPick();
      const opts = () => { const o = side.querySelector("#rbTo"), t = tn.method;
        o.innerHTML = t === "pole" ? `<div class="rb-row"><label class="rb-f"><span>ω<sub>n</sub> rad/s</span><input id="rbWn" value="${tn.wn}"></label><label class="rb-f">ζ <input id="rbZe" value="${tn.zeta}"></label><label><input type="checkbox" id="rbWi"${tn.withI ? " checked" : ""}> add integral</label></div>`
          : t === "zn" || t === "znx" || t === "relay" ? `<div class="rb-row"><label class="rb-f">loop delay ms <input id="rbDe" value="${tn.delay * 1000}"></label>${t === "zn" ? `<label class="rb-f">rule ${sel("rbRu", [["classic", "classic PID"], ["P", "P"], ["PI", "PI"], ["PD", "PD"], ["pessen", "Pessen integral"], ["some", "some overshoot"], ["none", "no overshoot"]], tn.rule)}</label>` : ""}</div>`
          : t === "fopdt" ? `<div class="rb-row"><label class="rb-f">sensor delay ms <input id="rbDe" value="${tn.delay * 1000}"></label><label class="rb-f">SIMC τ<sub>c</sub> s <input id="rbTc" value="${tn.tc}"></label></div>`
          : t === "lqr" ? `<div class="rb-row"><label class="rb-f">max angle error rad <input id="rbQx" value="${tn.qx || 0.05}"></label><label class="rb-f">max speed error rad/s <input id="rbQv" value="${tn.qv || 1}"></label><label class="rb-f">max torque N·m <input id="rbUm" value="${tn.um || (isFinite(m.tmax) ? m.tmax : 20)}"></label></div>` : `<p class="rb-tip">Minimises ∫ t·|e| dt of a 0.2 rad step plus a penalty on overshoot and on hitting the torque limit (takes a few seconds).</p>`;
        const nb = (id, f) => { const e = o.querySelector(id); if (e) e.onchange = () => { const v = parseFloat(e.value); if (isFinite(v)) f(v); }; };
        nb("#rbWn", (v) => (tn.wn = v)); nb("#rbZe", (v) => (tn.zeta = v)); nb("#rbDe", (v) => (tn.delay = Math.max(0, v / 1000))); nb("#rbTc", (v) => (tn.tc = Math.max(1e-4, v))); nb("#rbQx", (v) => (tn.qx = v)); nb("#rbQv", (v) => (tn.qv = v)); nb("#rbUm", (v) => (tn.um = v));
        const wi = o.querySelector("#rbWi"); if (wi) wi.onchange = () => (tn.withI = wi.checked); const ru = o.querySelector("#rbRu"); if (ru) ru.onchange = () => (tn.rule = ru.value); };
      opts();
      side.querySelector("#rbTj").onchange = (e) => { S.tj = +e.target.value; tn.res = null; tunePanel(); };
      side.querySelector("#rbTm").onchange = (e) => { tn.method = e.target.value; tn.res = null; opts(); side.querySelector("#rbTr").innerHTML = ""; };
      side.querySelector("#rbTg").onclick = () => { const out = side.querySelector("#rbTr"); out.textContent = "working…"; setTimeout(() => { try { tn.res = findGains(j, m, tn); showTune(j, m, tn); } catch (e) { out.innerHTML = `<b class="rb-bad">${esc(e.message)}</b>`; } }, 20); };
      side.querySelector("#rbTa").onclick = () => { if (!tn.res) return; const g = tn.res.g; if (tn.method === "lqr" && tn.res.K) { S.gains.K = tn.res.K; S.ctrl = "lqr"; } else { S.gains.joints[j] = { kp: g.kp, ki: g.ki, kd: g.kd, N: 100 }; if (S.ctrl === "ct" || S.ctrl === "lqr" || S.ctrl === "jt") S.ctrl = "pd+g"; } S.tab = "ctl"; render(); };
      if (tn.res) showTune(j, m, tn);
    }
    function findGains(j, m, tn) {
      const r = S.robot, t = tn.method;
      if (t === "pole") { const g = RB.polePlace(m, tn.wn, tn.zeta, tn.withI); return { g, why: `Placed closed-loop poles: ${RB.closedPoles(m, g).map((z) => `${f3(z[0], 2)}${Math.abs(z[1]) > 1e-6 ? (z[1] > 0 ? " + " : " − ") + f3(Math.abs(z[1]), 2) + "j" : ""}`).join(", ")}` }; }
      if (t === "zn") { const z = RB.zieglerNichols(m, tn.delay + 0.0005, tn.rule); return { g: z, why: `K<sub>u</sub> = ${f3(z.Ku, 3)} N·m/rad, T<sub>u</sub> = ${f3(z.Tu, 4)} s (phase −180° at ω<sub>u</sub> = ${f3(z.wu, 3)} rad/s), ${tn.rule} rule` }; }
      if (t === "znx") { const z = RB.znExperiment(r, j, { q: S.q, delay: tn.delay }); if (!z) throw new Error("no sustained oscillation found: add some loop delay"); return { g: z, why: `Simulated P control of this joint (the other joints locked, as on a real arm), gain raised until the oscillation stopped decaying: K<sub>u</sub> = ${f3(z.Ku, 3)}, T<sub>u</sub> = ${f3(z.Tu, 4)} s (the linear model predicts ${f3(z.model.Ku, 3)}; friction makes the difference)` }; }
      if (t === "relay") { const z = RB.relayTune(r, j, { q: S.q, delay: Math.max(tn.delay, 0.001) }); return { g: z, trace: z.trace, why: `Relay ±${f3(z.d, 3)} N·m: oscillation amplitude a = ${f3(z.a / D2R, 3)}°, period T<sub>u</sub> = ${f3(z.Tu, 4)} s → K<sub>u</sub> = 4d/(πa) = ${f3(z.Ku, 3)}` }; }
      if (t === "fopdt") { // open-loop torque step with gravity cancelled, measure speed through the sensor delay
        const n = r.n, tau0 = 0.1 * (isFinite(m.tmax) ? m.tmax : 1), dt = 1e-3, Tend = Math.min(8, Math.max(0.5, 6 * m.J / Math.max(m.b, 1e-6))); let q = S.q.slice(), qd = new Array(n).fill(0), t = 0; const ts = [], ys = [], nD = Math.round(tn.delay / dt), buf = [];
        while (t < Tend) { const gq = r.gravity(q), tau = gq.map((v, i) => (i === j ? v + tau0 : v + 50 * (S.q[i] - q[i]) - 5 * qd[i])); const a = r.accel(q, qd, tau); qd = qd.map((v, i) => v + dt * a[i]); q = q.map((x, i) => x + dt * qd[i]); t += dt; buf.push(qd[j]); ts.push(t); ys.push(buf.length > nD ? buf.shift() : 0); }
        const f = RB.fopdt(ts, ys, tau0), tc = tn.tc, Kc = 1 / (f.K * (tc + f.theta)), tI = 4 * (tc + f.theta), tD = f.tau, g = { kp: Kc * (1 + tD / tI), ki: Kc / tI, kd: Kc * tD }, cc = RB.cohenCoon(f);
        return { g, trace: { t: ts, y: ys }, f, why: `FOPDT of the speed: K = ${f3(f.K, 3)} rad/s per N·m, τ = ${f3(f.tau, 3)} s, θ = ${f3(f.theta * 1000, 2)} ms. SIMC (τ<sub>c</sub> = ${tc} s) position PID: K<sub>c</sub> = ${f3(Kc, 3)}, τ<sub>I</sub> = ${f3(tI, 3)} s, τ<sub>D</sub> = ${f3(tD, 3)} s. Cohen–Coon speed loop: K<sub>p</sub> ${f3(cc.kp, 3)}, K<sub>i</sub> ${f3(cc.ki, 3)}, K<sub>d</sub> ${f3(cc.kd, 4)}` }; }
      if (t === "lqr") { const qx = tn.qx || 0.05, qv = tn.qv || 1, um = tn.um || (isFinite(m.tmax) ? m.tmax : 20), A = [[0, 1], [-m.kg / m.J, -m.b / m.J]], B = [[0], [1 / m.J]], L = RB.lqr(A, B, [[1 / (qx * qx), 0], [0, 1 / (qv * qv)]], [[1 / (um * um)]]);
        const b = RB.bryson(r.links.map(() => qx).concat(r.links.map(() => qv)), r.links.map((Lk) => (Lk.motor ? Lk.motor.tmax : um))), full = RB.robotLQR(r, S.q, b.Q, b.R);
        return { g: { kp: L.K[0][0], ki: 0, kd: L.K[0][1] }, K: full.K, why: `Q = diag(${f3(1 / qx / qx, 3)}, ${f3(1 / qv / qv, 3)}), R = ${f3(1 / um / um, 4)} → K = [${f3(L.K[0][0], 3)}, ${f3(L.K[0][1], 3)}], closed-loop poles ${L.poles.map((z) => f3(z[0], 2) + (Math.abs(z[1]) > 1e-6 ? "±" + f3(Math.abs(z[1]), 2) + "j" : "")).join(", ")}. The full ${2 * r.n}-state gain for all joints is ready for Position control.` }; }
      const o = RB.optimisePID(r, j, { q: S.q, step: 0.2, wn: 10, delay: tn.delay }); return { g: o, why: `Nelder–Mead found the smallest ITAE ${f3(o.cost, 4)} (with penalties on overshoot and saturation) for a 0.2 rad step of this joint, the other joints locked, torque limited to ${f3(o.tlim, 3)} N·m, loop delay ${f3(o.delay * 1000, 2)} ms.` };
    }
    function showTune(j, m, tn) {
      const r = S.robot, res = tn.res, g = res.g, out = side.querySelector("#rbTr");
      const fr = RB.freqResp(m, Object.assign({ N: 100 }, g), { delay: tn.delay || 0 }), poles = RB.closedPoles(m, g), stable = poles.every((z) => z[0] < 0);
      out.innerHTML = `<p>${res.why}</p><p><b>K<sub>p</sub> = ${f3(g.kp, 4)} · K<sub>i</sub> = ${f3(g.ki, 4)} · K<sub>d</sub> = ${f3(g.kd, 4)}</b> · ${stable ? "stable" : '<b class="rb-bad">unstable</b>'} · phase margin ${f3(fr.pm, 1)}° at ${f3(fr.wc, 2)} rad/s · gain margin ${fr.gm != null ? f3(fr.gm, 1) + " dB" : "∞"}</p>`;
      // step with these gains on the full nonlinear arm
      const q0 = S.q.slice(), q1 = q0.slice(); q1[j] += r.links[j].type === "P" ? 0.05 : 0.3; const G = JSON.parse(JSON.stringify(S.gains)); G.joints[j] = { kp: g.kp, ki: g.ki, kd: g.kd, N: 100 };
      let sim = null; try { sim = RB.simulate(r, { ctrl: RB.makeController(r, "pd+g", G), ref: RB.Traj.step(q0, q1), q0, T: 1.5, dt: 1e-3, sub: 2, delay: tn.delay || 0, every: 4 }); } catch (e) { }
      if (sim) { const si = RB.stepInfo(sim, j, q0[j], q1[j]); plot(side.querySelector("#rbB1"), [{ x: sim.t, y: sim.q.map((q) => (q[j] - q0[j]) / (q1[j] - q0[j])), name: "step response" }, ...(res.trace ? [] : [])], { title: `step on the full arm: rise ${f3(si.rise, 3)} s, overshoot ${f3(si.overshoot, 1)} %, settle ${f3(si.settle, 3)} s`, hlines: [[1, "#999"]] }); }
      plot(side.querySelector("#rbB2"), [{ x: fr.w, y: fr.mag.map((v) => 20 * Math.log10(v)), name: "|L| dB" }, { x: fr.w, y: fr.ph.map((v) => v / D2R / 4), name: "phase/4 °", c: "#e53935" }], { logx: true, title: "Bode plot of the open loop", hlines: [[0, "#999"], [-45, "#e5393566"]], vlines: fr.wc ? [[fr.wc, "#1e88e5"]] : [] });
      if (res.trace) plot(side.querySelector("#rbB3"), [{ x: res.trace.t, y: res.trace.y.map((v) => (tn.method === "relay" ? v / D2R : v)), name: tn.method === "relay" ? "relay oscillation (°)" : "speed step (rad/s)" }], { title: tn.method === "relay" ? "relay experiment" : "open-loop step test" });
      else { const loc = RB.rootLocus(m, g), xs = [], ys = []; loc.forEach((L) => L.poles.forEach((z) => { xs.push(z[0]); ys.push(z[1]); })); const cur = poles; plot(side.querySelector("#rbB3"), [{ x: xs, y: ys, dots: true, name: "root locus (gain × 0.01…100)" }, { x: cur.map((z) => z[0]), y: cur.map((z) => z[1]), dots: true, c: "#e53935", name: "these gains" }], { title: "closed-loop poles (Re, Im)", vlines: [[0, "#999"]] }); }
    }

    /* ---------------- cart-pole LQR */
    function balPanel() {
      const c = S.cp; side.innerHTML = `<h4>Cart-pole balanced by LQR</h4><p class="rb-about">A 0.5 kg cart carries a 0.2 kg, 0.3 m pole hinged at its base. Upright is unstable; LQR uses all four states (cart position, angle, and their speeds).</p>
        <div class="rb-row">${[["Qx", "Q cart x"], ["Qth", "Q angle"], ["Qv", "Q cart speed"], ["Qw", "Q angle rate"], ["R", "R force"]].map(([k, t]) => `<label class="rb-f">${t} <input data-cp="${k}" value="${c[k]}"></label>`).join("")}</div>
        <div class="rb-row"><button class="btn pri" id="cpGo">Start (tilted 10°)</button><button class="btn small" id="cpPush">Push</button><button class="btn small" id="cpStop">Stop</button></div><div id="cpK"></div>
        <canvas class="rb-plot" id="cpP"></canvas>
        ${theory(`<p>Linearised about upright, ${tex("\\dot x = Ax + Bu")} with ${tex("x = [x,\\theta,\\dot x,\\dot\\theta]^T")}. LQR picks ${tex("u = -Kx")} minimising ${tex("\\int x^TQx + Ru^2\\,dt")}. Raise Q on the angle to keep the pole straighter; raise R to use less force (slower, gentler).</p><p>The gain on the cart position is <b>negative</b>: to move right the cart first goes left so the pole leans right, the same "non-minimum-phase" trick you use balancing a broom on your hand.</p>`)}`;
      side.querySelectorAll("[data-cp]").forEach((x) => (x.onchange = () => { const v = parseFloat(x.value); if (isFinite(v) && v > 0) c[x.dataset.cp] = v; }));
      const sys = RB.cartPole(); let x = [0, 10 * D2R, 0, 0], hist = { t: [], th: [], xx: [], u: [] }, t = 0, K = null;
      const gain = () => { const L = RB.lqr(sys.A, sys.B, [[c.Qx, 0, 0, 0], [0, c.Qth, 0, 0], [0, 0, c.Qv, 0], [0, 0, 0, c.Qw]], [[c.R]]); K = L.K; side.querySelector("#cpK").innerHTML = `<p>K = [${K[0].map((v) => f3(v, 3)).join(", ")}] · closed-loop poles ${L.poles.map((z) => f3(z[0], 2) + (Math.abs(z[1]) > 1e-6 ? "±" + f3(Math.abs(z[1]), 2) + "j" : "")).join(", ")}</p>`; };
      side.querySelector("#cpGo").onclick = () => { gain(); stop(); x = [0, 10 * D2R, 0, 0]; t = 0; hist = { t: [], th: [], xx: [], u: [] }; let last = performance.now();
        const step = (now) => { const dw = Math.min(0.04, (now - last) / 1000); last = now; let u = 0;
          for (let s = 0; s < Math.round(dw / 0.001); s++) { u = Math.max(-20, Math.min(20, -K[0].reduce((a, k, i) => a + k * x[i], 0))); const h = 0.001, k1 = sys.f(x, u), k2 = sys.f(x.map((v, i) => v + 0.5 * h * k1[i]), u), k3 = sys.f(x.map((v, i) => v + 0.5 * h * k2[i]), u), k4 = sys.f(x.map((v, i) => v + h * k3[i]), u); x = x.map((v, i) => v + h / 6 * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i])); t += h; }
          S.cp.x = x; S.cp.u = u; hist.t.push(t); hist.th.push(x[1] / D2R); hist.xx.push(x[0] * 100); hist.u.push(u); if (hist.t.length > 500) Object.values(hist).forEach((a) => a.shift());
          draw(); plot(side.querySelector("#cpP"), [{ x: hist.t, y: hist.th, name: "angle °" }, { x: hist.t, y: hist.xx, name: "cart cm" }, { x: hist.t, y: hist.u, name: "force N" }], { title: "states" });
          if (Math.abs(x[1]) < 1.4 && t < 60) S.anim = requestAnimationFrame(step); else hud.textContent = "fell over: try a larger Q on the angle or a smaller R"; };
        S.anim = requestAnimationFrame(step); };
      side.querySelector("#cpPush").onclick = () => { x[3] += 1.5; };
      side.querySelector("#cpStop").onclick = () => stop();
      gain(); S.cp.x = S.cp.x || [0, 10 * D2R, 0, 0];
    }
    function drawCartPole(g, W, H, dark) { const x = S.cp.x || [0, 0, 0, 0], s = Math.min(W, H) / 1.4, cx = W / 2 + x[0] * s, gy = H * 0.7;
      g.strokeStyle = dark ? "#546e7a" : "#90a4ae"; g.lineWidth = 2; g.beginPath(); g.moveTo(0, gy + 22); g.lineTo(W, gy + 22); g.stroke();
      for (let k = -10; k <= 10; k++) { const xx = W / 2 + k * 0.1 * s; g.beginPath(); g.moveTo(xx, gy + 22); g.lineTo(xx, gy + 28); g.stroke(); }
      g.fillStyle = "#1e88e5"; g.fillRect(cx - 0.08 * s, gy - 0.04 * s, 0.16 * s, 0.07 * s); g.fillStyle = document.body.matches(".dark, .theme-dark") ? "#90a4ae" : "#37474f"; [-0.05, 0.05].forEach((d) => { g.beginPath(); g.arc(cx + d * s, gy + 0.035 * s + 4, 7, 0, 7); g.fill(); });
      const l = 0.3 * s * 1.6, tx = cx + l * Math.sin(x[1]), ty = gy - 0.04 * s - l * Math.cos(x[1]); g.strokeStyle = "#e53935"; g.lineWidth = 8; g.lineCap = "round"; g.beginPath(); g.moveTo(cx, gy - 0.04 * s); g.lineTo(tx, ty); g.stroke();
      g.fillStyle = "#fb8c00"; g.beginPath(); g.arc(cx, gy - 0.04 * s, 6, 0, 7); g.fill();
      const u = S.cp.u || 0; g.strokeStyle = "#43a047"; g.lineWidth = 4; g.beginPath(); g.moveTo(cx, gy - 0.005 * s); g.lineTo(cx + u * 6, gy - 0.005 * s); g.stroke(); }

    load(S.key); requestAnimationFrame(() => { V.scale = 0.42 * Math.min(cv.clientWidth, cv.clientHeight) / S.robot.reach(); render(); });
    return { root, S, close: () => root.querySelector(".rb-back").click() };
  };
})(FS);
