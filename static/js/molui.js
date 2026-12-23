/* molui.js - Chemistry Lab, molecular mode: live ReaxFF molecular dynamics of a few hundred atoms.
   Full screen: a rotatable 3D view (atoms, bonds that form and break), run controls, temperature, live graphs
   (molecules, temperature, energy), the molecules present now, export (CSV, XYZ) and force-field import.
   The MD runs in a Web Worker (reaxworker.js) when the platform allows it, otherwise in short slices on the page.
   Uses FS.ReaxRunner, FS.reaxffBuild, FS.REAX_PRESETS (reaxff.js) and the built-in force fields (reaxffdata.js). */
(function (FS) {
  "use strict";
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const SUBS = "₀₁₂₃₄₅₆₇₈₉", sub = (f) => f.replace(/[0-9]/g, (d) => SUBS[+d]);
  // Hill formula -> the way chemists write it, and a name
  const SHOW = { HO: "OH", HO2: "HO₂", CHO: "HCO", CH4O: "CH₃OH", CH2O2: "HCOOH", CHO2: "HCOO", CH3O: "CH₃O", CH2O: "CH₂O", H3N: "NH₃", H2N: "NH₂", HN: "NH", HNO2: "HONO", HNO3: "HNO₃",
    CHN: "HCN", CH3NO2: "CH₃NO₂", CH3: "CH₃", CH2: "CH₂", C2H5: "C₂H₅", C2H3: "C₂H₃", CH3O2: "CH₃OO", C2H4O: "CH₃CHO", CHNO: "HNCO" };
  const NAME = Object.assign({}, FS.REAX_MOL_NAMES || {}, { HO: "hydroxyl radical", HO2: "hydroperoxyl", H: "hydrogen atom", O: "oxygen atom", N: "nitrogen atom", C: "carbon atom", CH3: "methyl radical",
    CHO: "formyl radical", CH2O: "formaldehyde", CH4O: "methanol", CH2O2: "formic acid", O3: "ozone", H3N: "ammonia", CH3NO2: "nitromethane", HNO3: "nitric acid", HNO2: "nitrous acid", N2O: "nitrous oxide", CHN: "hydrogen cyanide", C2H5: "ethyl radical" });
  const show = (f) => SHOW[f] || sub(f);
  const COL = { H: "#f4f6f8", C: "#5b6169", O: "#e53935", N: "#3d6ee8", B: "#f6a17a", S: "#f2c744", F: "#7fd34e", Cl: "#2fbf4a", Zn: "#8d92c9", Si: "#d9b26b", Al: "#bfa6a6", Fe: "#e06633", Li: "#b77cf0", Na: "#ab5cf2", P: "#ff8000" };
  const RAD = { H: 1.10, C: 1.70, N: 1.55, O: 1.52, B: 1.92, S: 1.80, F: 1.47, Cl: 1.75, Zn: 1.39, Si: 2.10, Al: 1.84, Fe: 1.94, Li: 1.82, Na: 2.27, P: 1.80 };
  const colOf = (e) => COL[e] || "#d24bd2", radOf = (e) => RAD[e] || 1.7;
  const PAL = ["#1e88e5", "#e53935", "#43a047", "#fb8c00", "#8e24aa", "#00897b", "#6d4c41", "#3949ab", "#c0ca33", "#d81b60"];
  const LSK = "fsm.mol";

  const M = { on: false, style: "ball", color: "element", box: true, plot: "species", hi: null, running: false, hist: [], frame: null, frames: null,
    R: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], zoom: 1, pan: [0, 0], ptr: new Map(), dirty: true, ffKey: "cho" };
  const UI = FS.MolUI = {};
  let H = {};          // app hooks: chart, toast
  const $ = (id) => document.getElementById(id);

  /* ------------------------------------------------------------------ force fields */
  function userFF() { try { return JSON.parse(localStorage.getItem(LSK + ".ff") || "null"); } catch (e) { return null; } }
  function ffList() {
    const L = Object.entries(FS.REAXFF_FILES || {}).map(([k, v]) => ({ key: k, name: v.name, cite: v.cite, text: v.text, file: v.file }));
    const u = userFF(); if (u) L.push({ key: "user", name: u.name || "Your force field", cite: u.header || "", text: u.text, file: u.file });
    return L;
  }
  const ffCache = {};
  function ffGet(key) {
    const e = ffList().find((f) => f.key === key) || ffList()[0];
    if (!ffCache[e.key] || ffCache[e.key].text !== e.text) ffCache[e.key] = { text: e.text, ff: FS.reaxffParse(e.text), info: e };
    return ffCache[e.key];
  }

  /* ------------------------------------------------------------------ screen */
  function build() {
    if ($("mol")) return;
    const el = document.createElement("div"); el.id = "mol"; el.className = "hidden"; el.setAttribute("aria-label", "Molecular lab");
    el.innerHTML = `<div class="mview"><canvas id="molcv" aria-label="Molecules: drag to turn, pinch or scroll to zoom, tap an atom for details"></canvas>
        <div class="mtop"><button class="mb" id="mExit" aria-label="Leave the molecular lab">✕ Exit</button><div class="mtitle" id="mTitle"></div></div>
        <div class="mstat" id="mStat" aria-live="off"></div><div class="mtip hidden" id="mTip"></div></div>
      <div class="mpanel" id="mPanel"></div><div class="msheet hidden" id="mSheet" role="dialog" aria-modal="true"></div>`;
    document.body.appendChild(el);
    $("mExit").onclick = () => UI.close();
    const cv = $("molcv");
    cv.addEventListener("pointerdown", pDown); cv.addEventListener("pointermove", pMove); cv.addEventListener("pointerup", pUp); cv.addEventListener("pointercancel", pUp);
    cv.addEventListener("wheel", (e) => { e.preventDefault(); M.zoom = Math.max(0.3, Math.min(6, M.zoom * Math.exp(-e.deltaY * 0.0015))); M.dirty = true; }, { passive: false });
    window.addEventListener("resize", () => { if (M.on) { resize(); M.dirty = true; } });
    window.addEventListener("popstate", () => { if (M.ignorePop) { M.ignorePop = false; return; } if (M.on) UI.close(true); });
    window.addEventListener("keydown", (ev) => {
      if (!M.on) return;
      if (ev.key === "Escape") { ev.preventDefault(); if (!$("mSheet").classList.contains("hidden")) closeSheet(); else UI.close(); }
      else if (ev.key === " " && ev.target === document.body) { ev.preventDefault(); setRun(!M.running); }
      ev.stopImmediatePropagation();
    }, true);
    document.addEventListener("visibilitychange", () => { if (M.on && document.visibilityState === "hidden" && M.running) setRun(false); });
  }
  UI.open = function (hooks, presetId) {
    H = hooks || H; build();
    const el = $("mol"); el.classList.remove("hidden"); M.on = true;
    try { history.pushState({ mol: 1 }, ""); M.hist0 = true; } catch (e) { M.hist0 = false; }
    resize(); panel();
    if (presetId) startPreset(presetId); else if (!M.spec) setupSheet(); else M.dirty = true;
    cancelAnimationFrame(M.raf); M.raf = requestAnimationFrame(frameLoop);
  };
  UI.close = function (fromPop) {
    if (!M.on) return;
    setRun(false); M.on = false; cancelAnimationFrame(M.raf);
    $("mol").classList.add("hidden"); closeSheet();
    if (M.hist0 && !fromPop) { M.ignorePop = true; try { history.back(); } catch (e) { } }
    M.hist0 = false;
  };
  UI.back = function () { if (!M.on) return false; if (!$("mSheet").classList.contains("hidden")) closeSheet(); else UI.close(); return true; };
  UI.isOpen = () => M.on;

  /* ------------------------------------------------------------------ running: a worker, or slices on the page */
  function startSpec(spec) {
    stopEngine();
    M.spec = spec; M.hist = []; M.frame = null; M.frames = null; M.hi = null; M.err = null; M.t0wall = performance.now(); M.steps0 = 0; M.rate = 0;
    const ffe = ffGet(spec.ffKey);
    const wspec = { ffText: ffe.text, el: spec.el, x: spec.x, box: spec.box, T: spec.T, dt: spec.dt || 0.25, thermostat: spec.thermostat || "berendsen", relax: 40, seed: spec.seed || 1, every: 20 };
    let w = null;
    try { if (window.Worker && !UI.noWorker) w = new Worker("js/reaxworker.js"); } catch (e) { w = null; }
    if (w) {
      M.worker = w;
      w.onmessage = (e) => onMsg(e.data);
      w.onerror = (e) => { e.preventDefault && e.preventDefault(); if (M.worker === w) { w.terminate(); M.worker = null; M.local = new FS.ReaxRunner(Object.assign({ ffObj: ffe.ff }, wspec)); localFrame(); } };
      w.postMessage({ type: "init", spec: wspec });
    } else {
      try { M.local = new FS.ReaxRunner(Object.assign({ ffObj: ffe.ff }, wspec)); localFrame(); } catch (e) { M.err = e.message; toast("Cannot start: " + e.message, true); }
    }
    M.R = [[1, 0, 0], [0, 1, 0], [0, 0, 1]]; rotate(0.5, -0.35); M.zoom = 1; M.pan = [0, 0];
    $("mTitle").textContent = spec.name; panel(); setRun(true);
  }
  function stopEngine() { if (M.worker) { M.worker.terminate(); M.worker = null; } M.local = null; M.running = false; }
  function localFrame() { const s = M.local.snapshot(), h = M.local.md.history.slice(M.hist.length); onMsg({ type: "frame", s, hist: h }); }
  function onMsg(m) {
    if (m.type === "frame") {
      M.frame = m.s; for (const h of m.hist) M.hist.push(h); M.dirty = true;
      const now = performance.now(); if (M.rateT == null || now - M.rateT > 1000) { if (M.rateT != null) M.rate = (m.s.t - M.rateTs) / ((now - M.rateT) / 1000); M.rateT = now; M.rateTs = m.s.t; }
      M.mol = molecules(m.s);
    } else if (m.type === "frames") { M.frames = m; if (M.onFrames) { const cb = M.onFrames; M.onFrames = null; cb(m); } }
    else if (m.type === "error") { M.err = m.message; setRun(false); toast("The simulation stopped: " + m.message, true); }
  }
  function setRun(on) {
    M.running = !!on && !!(M.worker || M.local);
    if (M.worker) M.worker.postMessage({ type: "run", on: M.running });
    M.rateT = null; const b = $("mRun"); if (b) { b.textContent = M.running ? "❚❚ Pause" : "▶ Run"; b.classList.toggle("on", M.running); }
  }
  function setParam(o) { if (M.worker) M.worker.postMessage({ type: "set", o }); if (M.local) M.local.set(o); Object.assign(M.spec, o); }
  function startPreset(id) {
    const P = FS.REAX_PRESETS.find((p) => p.id === id); if (!P) return;
    try { const ffe = ffGet(P.ff), b = FS.reaxffBuild(ffe.ff, P.mix, { density: P.density, seed: 1 });
      startSpec({ name: P.name, about: P.about, ffKey: P.ff, el: b.el, x: b.x, box: b.box, T: P.T, dt: P.dt || 0.25, thermostat: "berendsen", density: b.density, preset: id, mix: P.mix });
    } catch (e) { toast(e.message, true); }
  }

  /* ------------------------------------------------------------------ molecules in the frame shown (bond order >= 0.3) */
  function molecules(s) {
    const n = s.x.length / 3, par = new Int32Array(n).map((_, i) => i), find = (a) => { while (par[a] !== a) a = par[a] = par[par[a]]; return a; };
    for (let k = 0; k < s.bi.length; k++) { const a = find(s.bi[k]), b = find(s.bj[k]); if (a !== b) par[a] = b; }
    const el = M.spec.el, groups = new Map();
    for (let i = 0; i < n; i++) { const r = find(i); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(i); }
    const of = new Array(n), counts = {};
    for (const atoms of groups.values()) { const c = {}; for (const a of atoms) c[el[a]] = (c[el[a]] || 0) + 1; const f = FS.reaxffHill(c); for (const a of atoms) of[a] = f; counts[f] = (counts[f] || 0) + 1; }
    return { of, counts };
  }

  /* ------------------------------------------------------------------ 3D view */
  function resize() {
    const c = $("molcv"), dpr = Math.min(2, window.devicePixelRatio || 1), W = c.clientWidth || innerWidth, Hh = c.clientHeight || innerHeight;
    c.width = Math.round(W * dpr); c.height = Math.round(Hh * dpr); M.dpr = dpr; M.W = W; M.H = Hh;
  }
  function rotate(ay, ax) {
    const cy = Math.cos(ay), sy = Math.sin(ay), cx = Math.cos(ax), sx = Math.sin(ax);
    const Ry = [[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]], Rx = [[1, 0, 0], [0, cx, -sx], [0, sx, cx]];
    const mul = (A, B) => A.map((r) => [0, 1, 2].map((j) => r[0] * B[0][j] + r[1] * B[1][j] + r[2] * B[2][j]));
    M.R = mul(Rx, mul(Ry, M.R));
  }
  const sprites = {};
  function sprite(col) {
    if (sprites[col]) return sprites[col];
    const c = document.createElement("canvas"); c.width = c.height = 96; const g = c.getContext("2d");
    const gr = g.createRadialGradient(34, 32, 4, 48, 48, 47);
    gr.addColorStop(0, "#ffffff"); gr.addColorStop(0.18, col); gr.addColorStop(0.85, shade(col, -0.45)); gr.addColorStop(1, shade(col, -0.7));
    g.fillStyle = gr; g.beginPath(); g.arc(48, 48, 47, 0, 2 * Math.PI); g.fill();
    return (sprites[col] = c);
  }
  function shade(hex, f) {
    const v = parseInt(hex.slice(1), 16), r = v >> 16, gg = (v >> 8) & 255, b = v & 255, m = (x) => Math.round(f < 0 ? x * (1 + f) : x + (255 - x) * f);
    return "#" + ((1 << 24) | (m(r) << 16) | (m(gg) << 8) | m(b)).toString(16).slice(1);
  }
  function qCol(q) {
    const t = Math.max(-1, Math.min(1, q / 0.7)), a = Math.abs(t), mix = (c) => Math.round(255 + (c - 255) * a);
    return t < 0 ? `rgb(${mix(40)},${mix(90)},${mix(230)})` : `rgb(${mix(220)},${mix(40)},${mix(40)})`;
  }
  function project() {
    const s = M.frame, sp = M.spec; if (!s) return null;
    const n = s.x.length / 3, L = sp.box ? sp.box : null, c = L ? [L[0] / 2, L[1] / 2, L[2] / 2] : [0, 0, 0];
    if (!L) { for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) c[k] += s.x[3 * i + k] / n; }
    const ext = L ? Math.max(...L) : 20, sc = M.zoom * Math.min(M.W, M.H) / (ext * 1.85), D = ext * 3.2, R = M.R, cx = M.W / 2 + M.pan[0], cy = M.H / 2 + M.pan[1];
    const P = (x, y, z) => { const a = x - c[0], b = y - c[1], d = z - c[2];
      const X = R[0][0] * a + R[0][1] * b + R[0][2] * d, Y = R[1][0] * a + R[1][1] * b + R[1][2] * d, Z = R[2][0] * a + R[2][1] * b + R[2][2] * d, f = D / (D - Z);
      return [cx + X * sc * f, cy - Y * sc * f, Z, sc * f]; };
    const pts = new Array(n); for (let i = 0; i < n; i++) pts[i] = P(s.x[3 * i], s.x[3 * i + 1], s.x[3 * i + 2]);
    return { P, pts, n, L, sc };
  }
  function draw() {
    const cv = $("molcv"), g = cv.getContext("2d"), dpr = M.dpr || 1;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const bg = g.createLinearGradient(0, 0, 0, M.H); bg.addColorStop(0, "#101824"); bg.addColorStop(1, "#05070b"); g.fillStyle = bg; g.fillRect(0, 0, M.W, M.H);
    const pr = project(); if (!pr) { g.fillStyle = "#9fb0c0"; g.font = "15px system-ui"; g.textAlign = "center"; g.fillText(M.err ? "Stopped: " + M.err : "Choose a run in Setup", M.W / 2, M.H / 2); return; }
    const s = M.frame, el = M.spec.el, { pts, n, L } = pr, ball = M.style === "ball", fill = M.style === "fill", stick = M.style === "stick";
    // box
    if (L && M.box) {
      g.strokeStyle = "rgba(160,190,220,.35)"; g.lineWidth = 1; g.beginPath();
      const V = []; for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) for (let c = 0; c < 2; c++) V.push(pr.P(a * L[0], b * L[1], c * L[2]));
      for (const [a, b] of [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]]) { g.moveTo(V[a][0], V[a][1]); g.lineTo(V[b][0], V[b][1]); }
      g.stroke();
    }
    // half bonds from each atom toward its partner (minimum image: a bond across the box edge shows as two stubs)
    const half = Array.from({ length: n }, () => []);
    for (let k = 0; k < s.bi.length; k++) {
      const i = s.bi[k], j = s.bj[k]; let d = [s.x[3 * j] - s.x[3 * i], s.x[3 * j + 1] - s.x[3 * i + 1], s.x[3 * j + 2] - s.x[3 * i + 2]];
      if (L) d = d.map((v, c) => v - Math.round(v / L[c]) * L[c]);
      half[i].push([d[0] / 2, d[1] / 2, d[2] / 2, s.bo[k]]); half[j].push([-d[0] / 2, -d[1] / 2, -d[2] / 2, s.bo[k]]);
    }
    const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => pts[a][2] - pts[b][2]);
    const hi = M.hi, mol = M.mol;
    for (const i of order) {
      const [x, y, , f] = pts[i], e = el[i], col = M.color === "charge" ? qCol(s.q[i]) : colOf(e);
      g.globalAlpha = hi && mol && mol.of[i] !== hi ? 0.13 : 1;
      if (!fill) for (const [dx, dy, dz, bo] of half[i]) {
        const q = pr.P(s.x[3 * i] + dx, s.x[3 * i + 1] + dy, s.x[3 * i + 2] + dz);
        g.strokeStyle = shade(col.startsWith("#") ? col : "#888888", -0.15); g.lineCap = "round";
        g.lineWidth = Math.max(1.5, f * (stick ? 0.24 : 0.17) * Math.min(1.7, 0.55 + 0.45 * bo)); g.beginPath(); g.moveTo(x, y); g.lineTo(q[0], q[1]); g.stroke();
      }
      const r = f * (fill ? radOf(e) : stick ? 0.16 : 0.2 * radOf(e) + 0.04);
      if (r > 0.4) { if (M.color === "charge") { g.fillStyle = col; g.beginPath(); g.arc(x, y, r, 0, 2 * Math.PI); g.fill(); g.strokeStyle = "rgba(0,0,0,.35)"; g.lineWidth = 1; g.stroke(); }
        else g.drawImage(sprite(col), x - r, y - r, 2 * r, 2 * r); }
    }
    g.globalAlpha = 1;
    if (M.sel != null && M.sel < n) { const [x, y, , f] = pts[M.sel]; g.strokeStyle = "#ffd54f"; g.lineWidth = 2.5; g.beginPath(); g.arc(x, y, f * (fill ? radOf(el[M.sel]) : 0.2 * radOf(el[M.sel]) + 0.04) + 4, 0, 2 * Math.PI); g.stroke(); }
  }
  function frameLoop() {
    if (!M.on) return;
    if (M.local && M.running) { try { M.local.advance(14); localFrame(); } catch (e) { M.err = e.message; setRun(false); } }
    if (M.dirty) { M.dirty = false; draw(); stats(); }
    const now = performance.now(); if (!M.plotT || now - M.plotT > 600) { M.plotT = now; plots(); }
    M.raf = requestAnimationFrame(frameLoop);
  }
  function stats() {
    const s = M.frame, el = $("mStat"); if (!s || !el) return;
    const last = M.hist[M.hist.length - 1], E0 = M.hist.length ? M.hist[0].Etot : 0;
    el.innerHTML = `t = <b>${(s.t / 1000).toFixed(3)} ps</b> · T = <b>${s.T.toFixed(0)} K</b><br>${M.spec.el.length} atoms · E<sub>pot</sub> ${s.U.toFixed(0)} kcal/mol${M.rate ? ` · ${(M.rate / 1000).toFixed(3)} ps/s` : ""}${M.spec.thermostat === "none" && last ? `<br>energy change ${(last.Etot - E0).toFixed(2)} kcal/mol` : ""}`;
    const sp = $("mSpecies"); if (sp && M.mol) {
      const C = Object.entries(M.mol.counts).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
      const key = C.map((c) => c.join(":")).join(",") + "|" + M.hi; if (sp.dataset.k !== key) { sp.dataset.k = key;
        sp.innerHTML = C.map(([f, c]) => `<button class="mchip${M.hi === f ? " on" : ""}" data-mf="${esc(f)}" title="${esc(NAME[f] || f)}: tap to highlight">${esc(show(f))} <b>×${c}</b></button>`).join("");
        sp.querySelectorAll("[data-mf]").forEach((b) => b.onclick = () => { M.hi = M.hi === b.dataset.mf ? null : b.dataset.mf; M.dirty = true; sp.dataset.k = ""; }); }
    }
  }
  /* pointer: one finger turns, two pinch and move, a tap picks an atom */
  function pDown(e) { const cv = $("molcv"); cv.setPointerCapture(e.pointerId); M.ptr.set(e.pointerId, [e.clientX, e.clientY]); M.tap = M.ptr.size === 1 ? { x: e.clientX, y: e.clientY, t: Date.now() } : null; }
  function pMove(e) {
    if (!M.ptr.has(e.pointerId)) return;
    const prev = M.ptr.get(e.pointerId), cur = [e.clientX, e.clientY];
    if (M.ptr.size === 1) { rotate((cur[0] - prev[0]) * 0.01, (cur[1] - prev[1]) * 0.01); }
    else if (M.ptr.size === 2) {
      const [a, b] = [...M.ptr.values()], other = a === prev ? b : a;
      const d0 = Math.hypot(prev[0] - other[0], prev[1] - other[1]), d1 = Math.hypot(cur[0] - other[0], cur[1] - other[1]);
      if (d0 > 1) M.zoom = Math.max(0.3, Math.min(6, M.zoom * d1 / d0));
      M.pan[0] += (cur[0] - prev[0]) / 2; M.pan[1] += (cur[1] - prev[1]) / 2;
    }
    M.ptr.set(e.pointerId, cur);
    if (M.tap && Math.hypot(cur[0] - M.tap.x, cur[1] - M.tap.y) > 8) M.tap = null;
    M.dirty = true;
  }
  function pUp(e) {
    M.ptr.delete(e.pointerId);
    if (M.tap && Date.now() - M.tap.t < 400) pick(M.tap.x, M.tap.y);
    M.tap = null;
  }
  function pick(cx, cy) {
    const pr = project(); if (!pr) return; const r = $("molcv").getBoundingClientRect(), x = cx - r.left, y = cy - r.top;
    let best = -1, bz = -Infinity;
    pr.pts.forEach((p, i) => { const rad = Math.max(10, p[3] * (M.style === "fill" ? radOf(M.spec.el[i]) : 0.4 * radOf(M.spec.el[i]))); if (Math.hypot(p[0] - x, p[1] - y) <= rad && p[2] > bz) { bz = p[2]; best = i; } });
    M.sel = best >= 0 ? best : null; M.dirty = true; tip();
  }
  function tip() {
    const t = $("mTip"), s = M.frame; if (M.sel == null || !s) { t.classList.add("hidden"); return; }
    const i = M.sel, el = M.spec.el, B = [];
    for (let k = 0; k < s.bi.length; k++) { if (s.bi[k] === i) B.push([s.bj[k], s.bo[k]]); else if (s.bj[k] === i) B.push([s.bi[k], s.bo[k]]); }
    const f = M.mol ? M.mol.of[i] : "";
    t.innerHTML = `<b>${esc(el[i])} atom ${i + 1}</b> · charge ${s.q[i] >= 0 ? "+" : "−"}${Math.abs(s.q[i]).toFixed(3)} e<br>in <b>${esc(show(f))}</b>${NAME[f] ? " (" + esc(NAME[f]) + ")" : ""}<br>${B.length ? "bond orders: " + B.map(([j, b]) => `${esc(el[j])}${j + 1} ${b.toFixed(2)}`).join(", ") : "no bonds"}<button class="mx" aria-label="Close">✕</button>`;
    t.classList.remove("hidden"); t.querySelector(".mx").onclick = () => { M.sel = null; M.dirty = true; tip(); };
  }

  /* ------------------------------------------------------------------ panel */
  function panel() {
    const p = $("mPanel"); if (!p) return; const sp = M.spec || {};
    const chip = (grp, val, lab, on) => `<button class="mchip${on ? " on" : ""}" data-${grp}="${val}">${lab}</button>`;
    p.innerHTML = `<div class="mrow"><button class="mb pri" id="mRun">${M.running ? "❚❚ Pause" : "▶ Run"}</button><button class="mb" id="mRestart" title="Start this run again">↺ Restart</button><button class="mb" id="mSetup">⚗ Setup</button><button class="mb" id="mMore">⋯ More</button></div>
      ${sp.about ? `<div class="msub">${esc(sp.about)}</div>` : ""}
      <div class="mlab"><label for="mT">Temperature</label><span id="mTv">${(sp.T || 300).toFixed(0)} K</span></div>
      <input type="range" id="mT" min="100" max="5000" step="50" value="${sp.T || 300}" aria-label="Target temperature">
      <div class="mrow">${chip("mth", "berendsen", "Hold temperature", sp.thermostat !== "none")}${chip("mth", "none", "Isolated (constant energy)", sp.thermostat === "none")}</div>
      <h4>Molecules now</h4><div class="mrow wrap" id="mSpecies"></div>
      <div class="mrow">${chip("mpl", "species", "Molecules", M.plot === "species")}${chip("mpl", "T", "Temperature", M.plot === "T")}${chip("mpl", "E", "Energy", M.plot === "E")}</div>
      <canvas id="mChart" style="width:100%;height:210px" aria-label="Live graph"></canvas>
      <h4>Show</h4><div class="mrow">${chip("mst", "ball", "Ball and stick", M.style === "ball")}${chip("mst", "fill", "Space filling", M.style === "fill")}${chip("mst", "stick", "Sticks", M.style === "stick")}</div>
      <div class="mrow">${chip("mco", "element", "Colour by element", M.color === "element")}${chip("mco", "charge", "Colour by charge", M.color === "charge")}${chip("mbx", "1", "Box", M.box)}</div>
      <div class="msub">${legend()}</div>`;
    $("mRun").onclick = () => setRun(!M.running);
    $("mRestart").onclick = () => { if (M.spec) startSpec(Object.assign({}, M.spec)); };
    $("mSetup").onclick = setupSheet; $("mMore").onclick = moreSheet;
    const T = $("mT"); T.oninput = () => { $("mTv").textContent = T.value + " K"; }; T.onchange = () => setParam({ T: +T.value });
    p.querySelectorAll("[data-mth]").forEach((b) => b.onclick = () => { setParam({ thermostat: b.dataset.mth }); panel(); });
    p.querySelectorAll("[data-mpl]").forEach((b) => b.onclick = () => { M.plot = b.dataset.mpl; panel(); plots(); });
    p.querySelectorAll("[data-mst]").forEach((b) => b.onclick = () => { M.style = b.dataset.mst; panel(); M.dirty = true; });
    p.querySelectorAll("[data-mco]").forEach((b) => b.onclick = () => { M.color = b.dataset.mco; panel(); M.dirty = true; });
    p.querySelectorAll("[data-mbx]").forEach((b) => b.onclick = () => { M.box = !M.box; panel(); M.dirty = true; });
    M.dirty = true; plots();
  }
  function legend() {
    if (!M.spec) return "";
    if (M.color === "charge") return `<span class="mdot" style="background:${qCol(-0.7)}"></span>negative <span class="mdot" style="background:#fff"></span>neutral <span class="mdot" style="background:${qCol(0.7)}"></span>positive (charges from charge equilibration, every step)`;
    return [...new Set(M.spec.el)].map((e) => `<span class="mdot" style="background:${colOf(e)}"></span>${esc(e)}`).join(" ") + " · bonds drawn where the bond order is 0.3 or more";
  }
  function plots() {
    const cv = $("mChart"); if (!cv || !H.chart || !M.hist.length) return;
    const Hh = M.hist, tps = (h) => h.t / 1000;
    if (M.plot === "species") {
      const peak = {}; for (const h of Hh) for (const [f, c] of Object.entries(h.counts)) peak[f] = Math.max(peak[f] || 0, c);
      const top = Object.keys(peak).sort((a, b) => peak[b] - peak[a]).slice(0, 8);
      H.chart(cv, top.map((f, k) => ({ pts: Hh.map((h) => [tps(h), h.counts[f] || 0]), col: PAL[k % PAL.length], label: show(f) })), { key: "mol:species", xl: "time (ps)", yl: "number of molecules", title: "Molecules" });
    } else if (M.plot === "T") {
      H.chart(cv, [{ pts: Hh.map((h) => [tps(h), h.T]), col: "#e53935", label: "T" }], { key: "mol:T", xl: "time (ps)", yl: "temperature (K)", title: "Temperature" });
    } else {
      const E0 = Hh[0].Etot;
      H.chart(cv, [{ pts: Hh.map((h) => [tps(h), h.U - E0]), col: "#1e88e5", label: "potential" }, { pts: Hh.map((h) => [tps(h), h.K]), col: "#fb8c00", label: "kinetic" }, { pts: Hh.map((h) => [tps(h), h.Etot - E0]), col: "#43a047", label: "total" }],
        { key: "mol:E", xl: "time (ps)", yl: "energy (kcal/mol), from the start total", title: "Energy" });
    }
  }

  /* ------------------------------------------------------------------ sheets inside the molecular screen */
  function sheet(html, bind) {
    const s = $("mSheet"); s.innerHTML = `<div class="mcard">${html}</div>`; s.classList.remove("hidden");
    s.onclick = (e) => { if (e.target === s) closeSheet(); };
    bind && bind(s); const f = s.querySelector("button, input"); if (f) try { f.focus({ preventScroll: true }); } catch (e) { }
  }
  function closeSheet() { const s = $("mSheet"); if (s) { s.classList.add("hidden"); s.innerHTML = ""; } }
  function toast(t, bad) { if (H.toast) H.toast(t, bad, 6000); }

  function setupSheet() {
    const L = FS.REAX_PRESETS, ffs = ffList();
    sheet(`<h2>Molecular lab (ReaxFF)</h2>
      <div class="msub">Atoms move by Newton's laws in a box a few nanometres wide, with forces from the ReaxFF reactive force field: bonds stretch, break and form as the atoms move, so reactions happen by themselves. The same equations and parameters as LAMMPS (checked to 10⁻¹¹ kcal/mol). Runs are hot and dense so that chemistry happens within picoseconds.</div>
      <h3>Ready-made runs</h3><div class="mlist">${L.map((p) => `<button data-mp="${p.id}"><b>${esc(p.name)}</b><span>${esc(p.about)}</span><i>${p.mix.map(([m, c]) => c + " " + show(m)).join(" + ")} · ${p.T} K · ${esc(ffGet(p.ff).info.name)}</i></button>`).join("")}</div>
      <h3>Your own</h3><div class="mrow"><button class="mb" id="mBuild">Build a mixture…</button><button class="mb" id="mXyz">Open an XYZ file…</button><button class="mb" id="mFF">Force field: ${esc(ffGet(M.ffKey).info.name)}…</button></div>
      <div class="mrow end"><button class="mb" id="mClose">Close</button></div>`, (r) => {
      r.querySelectorAll("[data-mp]").forEach((b) => b.onclick = () => { closeSheet(); startPreset(b.dataset.mp); });
      r.querySelector("#mBuild").onclick = buildSheet; r.querySelector("#mXyz").onclick = xyzOpen; r.querySelector("#mFF").onclick = ffSheet;
      r.querySelector("#mClose").onclick = closeSheet;
    });
  }
  function buildSheet() {
    const ffe = ffGet(M.ffKey), els = new Set(ffe.ff.elements);
    const mols = Object.keys(FS.REAX_MOLECULES).filter((k) => FS.REAX_MOLECULES[k].el.every((e) => els.has(e)));
    const B = M.build = Object.assign({ counts: {}, density: 0.15, T: 2500, dt: 0.25 }, M.build || {});
    const atoms = () => mols.reduce((a, k) => a + (B.counts[k] || 0) * FS.REAX_MOLECULES[k].el.length, 0);
    sheet(`<h2>Build a mixture</h2><div class="msub">Force field <b>${esc(ffe.info.name)}</b> (elements ${esc(ffe.ff.elements.join(", "))}). Pick molecules; they are placed at random in a periodic box of the density you set. 100–300 atoms run live; more is slower.</div>
      <div class="mgrid">${mols.map((k) => `<div class="mstep"><span><b>${esc(show(k))}</b> <small>${esc(NAME[k] || "")}</small></span><button data-dn="${k}" aria-label="Fewer ${esc(k)}">−</button><input data-cn="${k}" inputmode="numeric" value="${B.counts[k] || 0}" aria-label="Number of ${esc(k)}"><button data-up="${k}" aria-label="More ${esc(k)}">+</button></div>`).join("")}</div>
      <div class="mrow"><label class="mf">Density (g/cm³)<input id="bD" inputmode="decimal" value="${B.density}"></label><label class="mf">Temperature (K)<input id="bT" inputmode="numeric" value="${B.T}"></label><label class="mf">Time step (fs)<input id="bdt" inputmode="decimal" value="${B.dt}"></label></div>
      <div class="msub" id="bInfo"></div>
      <div class="mrow end"><button class="mb" id="bBack">Back</button><button class="mb pri" id="bGo">Start ▶</button></div>`, (r) => {
      const info = () => { const n = atoms(); r.querySelector("#bInfo").innerHTML = `${n} atoms${n > 300 ? " — <b>slow</b>: fewer than 300 keeps it live" : ""}. Gases at room conditions are ~0.001 g/cm³; 0.1–0.3 makes collisions frequent; liquids ~1.`; };
      const setC = (k, v) => { B.counts[k] = Math.max(0, Math.min(400, Math.round(+v || 0))); r.querySelector(`[data-cn="${k}"]`).value = B.counts[k]; info(); };
      r.querySelectorAll("[data-dn]").forEach((b) => b.onclick = () => setC(b.dataset.dn, (B.counts[b.dataset.dn] || 0) - 1));
      r.querySelectorAll("[data-up]").forEach((b) => b.onclick = () => setC(b.dataset.up, (B.counts[b.dataset.up] || 0) + 1));
      r.querySelectorAll("[data-cn]").forEach((b) => b.onchange = () => setC(b.dataset.cn, b.value));
      info();
      r.querySelector("#bBack").onclick = setupSheet;
      r.querySelector("#bGo").onclick = () => {
        B.density = +r.querySelector("#bD").value; B.T = +r.querySelector("#bT").value; B.dt = +r.querySelector("#bdt").value;
        const mix = mols.filter((k) => B.counts[k] > 0).map((k) => [k, B.counts[k]]);
        if (!mix.length) return toast("Add at least one molecule", true);
        if (!(B.density > 0 && B.density < 3)) return toast("Density between 0 and 3 g/cm³", true);
        if (!(B.T >= 1 && B.T <= 10000)) return toast("Temperature between 1 and 10 000 K", true);
        if (!(B.dt >= 0.05 && B.dt <= 1)) return toast("Time step between 0.05 and 1 fs (0.25 fs is typical for ReaxFF; use 0.1 fs above 3000 K)", true);
        try { const b = FS.reaxffBuild(ffe.ff, mix, { density: B.density, seed: (Date.now() % 100000) + 1 });
          closeSheet(); startSpec({ name: mix.map(([m, c]) => c + " " + show(m)).join(" + "), about: "", ffKey: M.ffKey, el: b.el, x: b.x, box: b.box, T: B.T, dt: B.dt, thermostat: "berendsen", density: b.density, mix });
        } catch (e) { toast(e.message, true); }
      };
    });
  }
  function ffSheet() {
    const L = ffList();
    sheet(`<h2>Force field</h2><div class="msub">ReaxFF parameter files in the standard format (as used by LAMMPS, ADF and PuReMD, usually named <i>ffield</i> or <i>ffield.reax.*</i>). Each covers the elements it was fitted for; results are only as good as the file.</div>
      <div class="mlist">${L.map((f) => `<button data-ff="${f.key}" class="${M.ffKey === f.key ? "on" : ""}"><b>${esc(f.name)}</b><span>${esc(f.cite)}</span><i>elements: ${esc((() => { try { return ffGet(f.key).ff.elements.join(", "); } catch (e) { return "cannot be read: " + e.message; } })())}</i></button>`).join("")}</div>
      <div class="mrow"><label class="mb" for="ffIn">Load a file…</label><input type="file" id="ffIn" class="vh"></div><div class="msub" id="ffMsg"></div>
      <div class="mrow end"><button class="mb" id="ffBack">Back</button></div>`, (r) => {
      r.querySelectorAll("[data-ff]").forEach((b) => b.onclick = () => { M.ffKey = b.dataset.ff; M.build = null; ffSheet(); });
      r.querySelector("#ffBack").onclick = setupSheet;
      r.querySelector("#ffIn").onchange = (e) => {
        const f = e.target.files && e.target.files[0]; if (!f) return;
        const rd = new FileReader(); rd.onload = () => {
          try { const ff = FS.reaxffParse(String(rd.result)); localStorage.setItem(LSK + ".ff", JSON.stringify({ name: f.name, header: ff.header.slice(0, 200), text: String(rd.result), file: f.name }));
            delete ffCache.user; M.ffKey = "user"; M.build = null; toast(`${f.name}: elements ${ff.elements.join(", ")}`); ffSheet(); }
          catch (err) { r.querySelector("#ffMsg").innerHTML = `<b style="color:#e57373">Not loaded:</b> ${esc(err.message)}`; }
        }; rd.readAsText(f);
      };
    });
  }
  // XYZ: N, a comment line (extended XYZ Lattice="Lx 0 0 0 Ly 0 0 0 Lz" sets a periodic box), then "El x y z"
  function xyzOpen() {
    const inp = document.createElement("input"); inp.type = "file"; inp.accept = ".xyz,text/plain";
    inp.onchange = () => { const f = inp.files && inp.files[0]; if (!f) return; const rd = new FileReader(); rd.onload = () => {
      try { const t = UI.parseXYZ(String(rd.result)), ffe = ffGet(M.ffKey); t.el.forEach((e) => ffe.ff.typeOf(e));
        closeSheet(); startSpec({ name: f.name, about: "", ffKey: M.ffKey, el: t.el, x: t.x, box: t.box, T: 300, dt: 0.25, thermostat: "berendsen" });
        if (!t.box) toast("No box in the file: the atoms are isolated (no periodic box)");
      } catch (e) { toast(e.message, true); } }; rd.readAsText(f); };
    inp.click();
  }
  UI.parseXYZ = function (text) {
    const L = text.replace(/\r/g, "").split("\n"), n = parseInt(L[0], 10); if (!(n > 0)) throw new Error("XYZ: the first line must be the number of atoms");
    const lat = /Lattice="([^"]+)"/.exec(L[1] || ""); let box = null;
    if (lat) { const v = lat[1].trim().split(/\s+/).map(Number); if (v.length === 9) { if (v[1] || v[2] || v[3] || v[5] || v[6] || v[7]) throw new Error("XYZ: only rectangular boxes"); box = [v[0], v[4], v[8]]; } }
    const el = [], x = [];
    for (let k = 0; k < n; k++) { const p = (L[2 + k] || "").trim().split(/\s+/); if (p.length < 4) throw new Error(`XYZ: line ${3 + k} needs an element and x y z`);
      el.push(p[0][0].toUpperCase() + p[0].slice(1).toLowerCase()); x.push(+p[1], +p[2], +p[3]); }
    if (x.some((v) => !isFinite(v))) throw new Error("XYZ: a coordinate is not a number");
    return { el, x, box };
  };
  UI.toXYZ = function (el, x, box, comment) {
    return `${el.length}\n${box ? `Lattice="${box[0]} 0 0 0 ${box[1]} 0 0 0 ${box[2]}" Properties=species:S:1:pos:R:3 ` : ""}${comment || ""}\n` + el.map((e, i) => `${e} ${x[3 * i].toFixed(5)} ${x[3 * i + 1].toFixed(5)} ${x[3 * i + 2].toFixed(5)}`).join("\n") + "\n";
  };
  UI.historyCSV = function (hist) {
    const sp = [...new Set(hist.flatMap((h) => Object.keys(h.counts)))].sort();
    const terms = ["bond", "lp", "over", "val", "pen", "coa", "tors", "conj", "hb", "vdw", "coul", "pol"];
    return "t [ps],T [K],E_pot [kcal/mol],E_kin [kcal/mol],E_total [kcal/mol]," + terms.map((k) => "E_" + k + " [kcal/mol]").join(",") + "," + sp.join(",") + "\n" +
      hist.map((h) => [h.t / 1000, h.T, h.U, h.K, h.Etot].concat(terms.map((k) => h.terms[k])).map((v) => +(+v).toPrecision(9)).concat(sp.map((f) => h.counts[f] || 0)).join(",")).join("\n") + "\n";
  };
  function moreSheet() {
    const s = M.frame; if (!s) return setupSheet();
    const T = s.terms, rows = [["Bonds", T.bond], ["Lone pairs", T.lp], ["Over/under-coordination", T.over], ["Valence angles", T.val], ["Angle penalty", T.pen], ["Coalition (3-body)", T.coa], ["Torsions", T.tors], ["Conjugation (4-body)", T.conj], ["Hydrogen bonds", T.hb], ["van der Waals", T.vdw], ["Coulomb", T.coul], ["Charge (polarisation)", T.pol]];
    sheet(`<h2>Data and export</h2>
      <h3>Energy now (kcal/mol)</h3><table class="mtab">${rows.map(([a, v]) => `<tr><td>${a}</td><td>${v.toFixed(3)}</td></tr>`).join("")}<tr><td><b>Potential energy</b></td><td><b>${s.U.toFixed(3)}</b></td></tr><tr><td>Kinetic energy</td><td>${s.K.toFixed(3)}</td></tr></table>
      <div class="msub">${M.spec.el.length} atoms${M.spec.box ? `, periodic box ${M.spec.box.map((v) => v.toFixed(2)).join(" × ")} Å` : ", no box"}, time step ${M.spec.dt} fs, ${M.spec.thermostat === "none" ? "constant energy (NVE)" : "Berendsen thermostat (τ = 100 fs)"}; ${esc(ffGet(M.spec.ffKey).info.name)} force field (${esc(ffGet(M.spec.ffKey).info.cite)}).</div>
      <h3>Save or copy</h3><div class="mrow wrap"><button class="mb" id="xCsv">History (CSV)</button><button class="mb" id="xXyz">This frame (XYZ)</button><button class="mb" id="xTraj">Trajectory (XYZ)</button><button class="mb" id="xCopy">Copy history</button></div>
      <div class="msub">CSV: time, temperature, energies (each ReaxFF term) and the number of each molecule, every ${(20 * M.spec.dt).toFixed(1)} fs. XYZ files open in VMD, OVITO, Avogadro and Jmol.</div>
      <h3>About the model</h3><div class="msub">ReaxFF (van Duin, Dasgupta, Lorant and Goddard, J. Phys. Chem. A 105, 9396, 2001) gives every pair of atoms a bond order from their distance alone, corrected for over-coordination; the energy is a sum of bond, angle, torsion, lone-pair, over/under-coordination, hydrogen-bond, van der Waals and Coulomb terms, with charges from charge equilibration at every step. Atoms move by velocity Verlet. A molecule here is a group of atoms joined by bond orders of 0.3 or more. The engine reproduces LAMMPS (pair_style reaxff, fix qeq/reaxff) term by term: see docs/verification/reaxff.pdf.</div>
      <div class="mrow end"><button class="mb pri" id="xOk">Close</button></div>`, (r) => {
      const stamp = new Date().toISOString().slice(0, 19).replace(/[-:T]/g, "");
      r.querySelector("#xCsv").onclick = () => saveText(`FluidSim2D_ReaxFF_${stamp}.csv`, UI.historyCSV(M.hist), "text/csv");
      r.querySelector("#xCopy").onclick = () => copy(UI.historyCSV(M.hist));
      r.querySelector("#xXyz").onclick = () => saveText(`FluidSim2D_ReaxFF_${stamp}.xyz`, UI.toXYZ(M.spec.el, M.frame.x, M.spec.box, `t=${(M.frame.t / 1000).toFixed(4)}ps T=${M.frame.T.toFixed(1)}K`), "chemical/x-xyz");
      r.querySelector("#xTraj").onclick = () => getFrames((fr) => saveText(`FluidSim2D_ReaxFF_traj_${stamp}.xyz`, fr.frames.map((f) => UI.toXYZ(M.spec.el, f.x, M.spec.box, `t=${(f.t / 1000).toFixed(4)}ps`)).join(""), "chemical/x-xyz"));
      r.querySelector("#xOk").onclick = closeSheet;
    });
  }
  function getFrames(cb) { if (M.worker) { M.onFrames = cb; M.worker.postMessage({ type: "frames" }); } else if (M.local) cb({ frames: M.local.frames }); }
  async function saveText(name, text, mime) {
    try {
      const P = window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform() && window.Capacitor.Plugins;
      if (P && P.Filesystem && P.Share) { const w = await P.Filesystem.writeFile({ path: name, data: text, directory: "CACHE", encoding: "utf8" }); await P.Share.share({ title: name, files: [w.uri], dialogTitle: "Save or share" }); return; }
      const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type: mime || "text/plain" })); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      toast("Saved " + name);
    } catch (e) { toast("Could not save: " + e.message, true); }
  }
  function copy(t) { (navigator.clipboard && navigator.clipboard.writeText ? navigator.clipboard.writeText(t) : Promise.reject()).then(() => toast("Copied to clipboard"), () => toast("Copy is not available here; use Save", true)); }
  UI._state = M;
})(FS);
