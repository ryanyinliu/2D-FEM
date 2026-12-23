/* Copyright (c) 2026 Ryan Liu. All rights reserved. Multiphysics Studio Student - proprietary; see LICENSE.md.
   Copying, redistributing or reselling this file or the app is prohibited without written permission. */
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
  const COL = { P: "#ff8000", Br: "#a62929", I: "#940094", H: "#f4f6f8", C: "#5b6169", O: "#e53935", N: "#3d6ee8", B: "#f6a17a", S: "#f2c744", F: "#7fd34e", Cl: "#2fbf4a", Zn: "#8d92c9", Si: "#d9b26b", Al: "#bfa6a6", Fe: "#e06633", Li: "#b77cf0", Na: "#ab5cf2", P: "#ff8000" };
  const RAD = { Br: 1.85, I: 1.98, H: 1.10, C: 1.70, N: 1.55, O: 1.52, B: 1.92, S: 1.80, F: 1.47, Cl: 1.75, Zn: 1.39, Si: 2.10, Al: 1.84, Fe: 1.94, Li: 1.82, Na: 2.27, P: 1.80 };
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
  // the built-in fields are downloaded once from the LAMMPS repository (reaxffdata.js) and kept on the device
  const fieldText = (k) => { const v = FS.REAXFF_FILES && FS.REAXFF_FILES[k]; if (!v) return null; if (v.text) return v.text; try { return localStorage.getItem(LSK + ".ffd." + k); } catch (e) { return null; } };
  const ffMissing = (keys) => keys.filter((k) => FS.REAXFF_FILES && FS.REAXFF_FILES[k] && !fieldText(k));
  async function sha256(t) { if (!(window.crypto && crypto.subtle)) return null; const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t)); return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join(""); }
  async function downloadFF(keys) {
    for (const k of keys) {
      const v = FS.REAXFF_FILES[k], r = await fetch(FS.REAXFF_SOURCE.base + v.file, { cache: "no-store" }); if (!r.ok) throw new Error(`${v.file}: HTTP ${r.status}`);
      const t = await r.text(), h = await sha256(t);
      if (h ? h !== v.sha256 : t.length !== v.bytes) throw new Error(`${v.file} is not the expected file (checksum differs)`);
      FS.reaxffParse(t); try { localStorage.setItem(LSK + ".ffd." + k, t); } catch (e) { v.text = t; }   // storage full: keep it for this session
    }
  }
  // run then() once the fields it needs are on the device; otherwise offer to download them (one tap, about 50 kB)
  function ensureFF(keys, then) {
    const miss = ffMissing([...new Set(keys.filter(Boolean))]); if (!miss.length) return then();
    const S = FS.REAXFF_SOURCE, kb = Math.round(miss.reduce((a, k) => a + FS.REAXFF_FILES[k].bytes, 0) / 1024);
    sheet(`<h2>Download the force field</h2><div class="msub">The molecular lab needs a ReaxFF force field: a table of published parameters for how atoms bond. These files are research data distributed by the <b>LAMMPS</b> project (sandia.gov), not part of Multiphysics Studio Student, under the LAMMPS licence (GNU GPL v2). They are downloaded once (${kb} kB) from the LAMMPS repository on GitHub, checked and kept on this device.</div>
      <div class="mlist">${miss.map((k) => { const v = FS.REAXFF_FILES[k]; return `<div class="mpinfo"><b>${esc(v.name)}</b> · ${esc(v.file)}<br><span>${esc(v.cite)}</span></div>`; }).join("")}</div>
      <div class="msub">Source: ${esc(S.page)}. Only the file request goes to GitHub (it sees your IP address, as for any web page); nothing about you or your work is sent.</div><div class="msub" id="dlMsg" aria-live="polite"></div>
      <div class="mrow end"><button class="mb" id="dlNo">Not now</button><label class="mb" for="dlOwn">Use my own file…</label><input type="file" id="dlOwn" class="vh"><button class="mb pri" id="dlGo">Download</button></div>`, (r) => {
      r.querySelector("#dlNo").onclick = closeSheet;
      r.querySelector("#dlOwn").onchange = (e) => { const f = e.target.files && e.target.files[0]; if (!f) return; const rd = new FileReader(); rd.onload = () => {
        try { const ff = FS.reaxffParse(String(rd.result)); localStorage.setItem(LSK + ".ff", JSON.stringify({ name: f.name, header: ff.header.slice(0, 200), text: String(rd.result), file: f.name })); delete ffCache.user; M.ffKey = M.ffPick = "user"; closeSheet(); toast(`${f.name}: elements ${ff.elements.join(", ")}. Start again with it.`); }
        catch (err) { r.querySelector("#dlMsg").innerHTML = `<b style="color:#e57373">Not loaded:</b> ${esc(err.message)}`; } }; rd.readAsText(f); };
      r.querySelector("#dlGo").onclick = async () => { const b = r.querySelector("#dlGo"), m = r.querySelector("#dlMsg"); b.disabled = true; m.textContent = "Downloading…";
        try { await downloadFF(miss); closeSheet(); toast("Force field downloaded and checked"); then(); }
        catch (e) { b.disabled = false; m.innerHTML = `<b style="color:#e57373">Could not download:</b> ${esc(e.message)}. Check the internet connection and try again, or use your own file.`; } };
    });
  }
  UI.ensureFF = ensureFF; UI.ffMissing = ffMissing;
  function ffList() {
    const L = Object.entries(FS.REAXFF_FILES || {}).map(([k, v]) => ({ key: k, name: v.name, cite: v.cite, text: fieldText(k), file: v.file }));
    const u = userFF(); if (u) L.push({ key: "user", name: u.name || "Your force field", cite: u.header || "", text: u.text, file: u.file });
    return L;
  }
  const ffCache = {};
  function ffGet(key) {
    const e = ffList().find((f) => f.key === key) || ffList()[0];
    if (!e.text) throw new Error(`${e.name}: not downloaded yet`);
    if (!ffCache[e.key] || ffCache[e.key].text !== e.text) ffCache[e.key] = { text: e.text, ff: FS.reaxffParse(e.text), info: e };
    return ffCache[e.key];
  }

  /* ------------------------------------------------------------------ screen */
  function build() {
    if ($("mol")) return;
    const el = document.createElement("div"); el.id = "mol"; el.className = "hidden"; el.setAttribute("aria-label", "Molecular lab");
    el.innerHTML = `<div class="mview"><canvas id="molcv" aria-label="Molecules: drag to turn, pinch or scroll to zoom, tap an atom for details"></canvas>
        <div class="mtop"><button class="mb" id="mExit" aria-label="Leave the molecular lab">✕ Exit</button><div class="mtitle" id="mTitle"></div><button class="mb" id="mHelp" aria-label="How to use the molecular lab">?</button></div>
        <div class="mhint hidden" id="mHint" role="note"><b>Drag</b> to turn · <b>pinch</b> or scroll to zoom · <b>tap an atom</b> for details</div>
        <div class="mstat" id="mStat" aria-live="off"></div><div class="mtip hidden" id="mTip"></div></div>
      <div class="mpanel" id="mPanel"></div><div class="msheet hidden" id="mSheet" role="dialog" aria-modal="true"></div>`;
    document.body.appendChild(el);
    $("mExit").onclick = () => UI.close(); $("mHelp").onclick = () => helpSheet();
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
  UI.open = function (hooks, presetId, tab) {
    H = hooks || H; build();
    const el = $("mol"); el.classList.remove("hidden"); M.on = true;
    try { history.pushState({ mol: 1 }, ""); M.hist0 = true; } catch (e) { M.hist0 = false; }
    resize(); panel();
    if (presetId) startPreset(presetId); else if (!M.spec || tab) setupSheet(tab); else M.dirty = true;
    cancelAnimationFrame(M.raf); M.raf = requestAnimationFrame(frameLoop);
  };
  UI.close = function (fromPop) {
    if (!M.on) return;
    setRun(false); M.on = false; cancelAnimationFrame(M.raf);
    $("mol").classList.add("hidden"); closeSheet();
    if (H.onClose) { const f = H.onClose; H.onClose = null; setTimeout(f, 0); }
    if (M.hist0 && !fromPop) { M.ignorePop = true; try { history.back(); } catch (e) { } }
    M.hist0 = false;
  };
  /* a problem's lab: {preset, T} runs a ready-made set-up (optionally at another temperature); {one: key} heats one
     molecule (a built-in key such as "H2O" or a ChEMBL ID such as "CHEMBL25") on its own. hooks.onClose runs on exit. */
  UI.openLab = function (hooks, lab, title) {
    UI.open(Object.assign({}, H, hooks)); lab = lab || {};
    const T = lab.T || 300, go = () => {
      if (lab.preset) { const P = FS.REAX_PRESETS.find((p) => p.id === lab.preset); if (!P) return setupSheet();
        if (ffMissing([P.ff]).length) return ensureFF([P.ff], go);
        const b = FS.reaxffBuild(ffGet(P.ff).ff, P.mix, { density: P.density, seed: 1 });
        return startSpec({ name: P.name + (lab.T ? ` at ${lab.T} K` : ""), about: (title ? `For the problem “${title}”. ` : "") + P.about, ffKey: P.ff, el: b.el, x: b.x, box: b.box, T: lab.T || P.T, dt: lab.T && lab.T > 3000 ? 0.2 : P.dt || 0.25, thermostat: "berendsen", density: b.density, preset: P.id, mix: P.mix }); }
      const one = (m, t) => { const fk = autoFF([...new Set(t.el)]); if (!fk) return toast("No force field covers it", true);
        if (ffMissing([fk]).length) return ensureFF([fk], () => one(m, t));
        startSpec({ name: "One " + m, about: (title ? `For the problem “${title}”. ` : "") + `A single ${m.toLowerCase()} molecule on its own (no box). Watch its bonds vibrate; open Setup to heat it until a bond breaks.`, ffKey: fk, el: t.el.slice(), x: t.x.flat(), box: null, T, dt: T > 3000 ? 0.15 : T > 2000 ? 0.2 : 0.25, thermostat: "berendsen" }); };
      if (FS.REAX_MOLECULES[lab.one]) return one(show(lab.one), FS.REAX_MOLECULES[lab.one]);
      loadLibrary((rows) => { const m = rows.find((r) => r.id === lab.one || r.key === lab.one); if (!m) return setupSheet(); one(m.name, template(m)); });
    };
    try { go(); } catch (e) { toast(e.message, true); }
  };
  UI.back = function () { if (!M.on) return false; if (!$("mSheet").classList.contains("hidden")) closeSheet(); else UI.close(); return true; };
  UI.isOpen = () => M.on;

  /* ------------------------------------------------------------------ running: a worker, or slices on the page */
  function startSpec(spec) {
    stopEngine();
    M.spec = spec; M.hist = []; M.frame = null; M.frames = null; M.hi = null; M.err = null; M.sel = null; if ($("mTip")) $("mTip").classList.add("hidden");
    if (!spec.box) { const n = spec.x.length / 3, c = [0, 1, 2].map((k) => spec.x.filter((_, i) => i % 3 === k).reduce((a, v) => a + v, 0) / n);   // isolated: frame the molecule
      let r = 0; for (let i = 0; i < n; i++) r = Math.max(r, Math.hypot(spec.x[3 * i] - c[0], spec.x[3 * i + 1] - c[1], spec.x[3 * i + 2] - c[2])); M.ext = Math.max(6, 2 * r + 4); } else M.ext = null; M.t0wall = performance.now(); M.steps0 = 0; M.rate = 0;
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
    $("mTitle").textContent = spec.name; panel(); setRun(true); showHint();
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
    M.rateT = null; M.dirty = true; const b = $("mRun"); if (b) { b.textContent = M.running ? "❚❚ Pause" : "▶ Run"; b.classList.toggle("on", M.running); }
  }
  function setParam(o) { if (M.worker) M.worker.postMessage({ type: "set", o }); if (M.local) M.local.set(o); Object.assign(M.spec, o); }
  function startPreset(id) {
    const P = FS.REAX_PRESETS.find((p) => p.id === id); if (!P) return;
    if (ffMissing([P.ff]).length) return ensureFF([P.ff], () => startPreset(id));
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
    const ext = L ? Math.max(...L) : (M.ext || 20), sc = M.zoom * Math.min(M.W, M.H) / (ext * 1.85), D = ext * 3.2, R = M.R, cx = M.W / 2 + M.pan[0], cy = M.H / 2 + M.pan[1];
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
    el.innerHTML = `${M.running ? "▶ running" : "❚❚ paused"} · <b>${(s.t / 1000).toFixed(2)} ps</b> simulated · now <b>${s.T.toFixed(0)} K</b><br>${M.spec.el.length} atoms${M.spec.box ? ` in a ${(M.spec.box[0] / 10).toFixed(1)} nm box` : ", no box"}${M.rate ? ` · ${(M.rate / 1000).toFixed(2)} ps per second` : ""}${M.spec.thermostat === "none" && last ? `<br>energy change ${(last.Etot - E0).toFixed(2)} kcal/mol (should stay near 0)` : ""}`;
    const sp = $("mSpecies"); if (sp && M.mol) {
      const C = Object.entries(M.mol.counts).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
      const key = C.map((c) => c.join(":")).join(",") + "|" + M.hi; if (sp.dataset.k !== key) { sp.dataset.k = key;
        sp.innerHTML = C.map(([f, c]) => `<button class="mchip${M.hi === f ? " on" : ""}" data-mf="${esc(f)}" title="${esc(NAME[f] || f)}: tap to highlight">${esc(!SHOW[f] && NAME[f] && f.length > 6 ? NAME[f] : show(f))} <b>×${c}</b></button>`).join("");
        sp.querySelectorAll("[data-mf]").forEach((b) => b.onclick = () => { M.hi = M.hi === b.dataset.mf ? null : b.dataset.mf; M.dirty = true; sp.dataset.k = ""; }); }
    }
  }
  /* pointer: one finger turns, two pinch and move, a tap picks an atom */
  function pDown(e) { hideHint(); const cv = $("molcv"); cv.setPointerCapture(e.pointerId); M.ptr.set(e.pointerId, [e.clientX, e.clientY]); M.tap = M.ptr.size === 1 ? { x: e.clientX, y: e.clientY, t: Date.now() } : null; }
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

  function hideHint() { const h = $("mHint"); if (h && !h.classList.contains("hidden")) { h.classList.add("hidden"); try { localStorage.setItem(LSK + ".hint", "1"); } catch (e) { } } }
  function showHint() { const h = $("mHint"); let seen = false; try { seen = !!localStorage.getItem(LSK + ".hint"); } catch (e) { } if (h && !seen) { h.classList.remove("hidden"); clearTimeout(M.hintT); M.hintT = setTimeout(hideHint, 9000); } }
  /* ------------------------------------------------------------------ panel */
  function panel() {
    const p = $("mPanel"); if (!p) return; const sp = M.spec || {};
    const chip = (grp, val, lab, on) => `<button class="mchip${on ? " on" : ""}" data-${grp}="${val}">${lab}</button>`;
    p.innerHTML = `<div class="mrow"><button class="mb pri" id="mRun">${M.running ? "❚❚ Pause" : "▶ Run"}</button><button class="mb" id="mRestart" title="Start this run again">↺ Restart</button><button class="mb" id="mSetup">⚗ Setup</button><button class="mb" id="mMore">⋯ More</button></div>
      ${sp.about ? `<div class="msub">${esc(sp.about)}</div>` : ""}
      <div class="mlab"><label for="mT">Temperature${sp.thermostat === "none" ? " (only at Restart while isolated)" : ""}</label><span id="mTv">${tK(sp.T || 300)}</span></div>
      <input type="range" id="mT" min="100" max="5000" step="50" value="${sp.T || 300}" aria-label="Target temperature in kelvin">
      <div class="mticks" aria-hidden="true"><span style="left:4.1%">room</span><span style="left:38.8%">flame</span><span style="left:59.2%">fast reactions</span><span style="left:100%">5000 K</span></div>
      <div class="mrow">${chip("mth", "berendsen", "Hold temperature", sp.thermostat !== "none")}${chip("mth", "none", "Isolated (constant energy)", sp.thermostat === "none")}</div>
      <h4>Molecules now</h4><div class="mrow wrap" id="mSpecies"></div>
      <div class="mrow">${chip("mpl", "species", "Molecules", M.plot === "species")}${chip("mpl", "T", "Temperature", M.plot === "T")}${chip("mpl", "E", "Energy", M.plot === "E")}</div>
      <canvas id="mChart" style="width:100%;height:210px" aria-label="Live graph"></canvas>
      <h4>Show</h4><div class="mrow">${chip("mst", "ball", "Ball and stick", M.style === "ball")}${chip("mst", "fill", "Space filling", M.style === "fill")}${chip("mst", "stick", "Sticks", M.style === "stick")}</div>
      <div class="mrow">${chip("mco", "element", "Colour by element", M.color === "element")}${chip("mco", "charge", "Colour by charge", M.color === "charge")}${chip("mbx", "1", "Box", M.box)}</div>
      <div class="msub">${legend()}</div>`;
    $("mRun").onclick = () => setRun(!M.running);
    $("mRestart").onclick = () => { if (M.spec) startSpec(Object.assign({}, M.spec)); };
    $("mSetup").onclick = () => setupSheet(); $("mMore").onclick = moreSheet;
    const T = $("mT"); T.oninput = () => { $("mTv").textContent = tK(+T.value); }; T.onchange = () => setParam({ T: +T.value });
    p.querySelectorAll("[data-mth]").forEach((b) => b.onclick = () => { setParam({ thermostat: b.dataset.mth }); panel(); });
    p.querySelectorAll("[data-mpl]").forEach((b) => b.onclick = () => { M.plot = b.dataset.mpl; panel(); plots(); });
    p.querySelectorAll("[data-mst]").forEach((b) => b.onclick = () => { M.style = b.dataset.mst; panel(); M.dirty = true; });
    p.querySelectorAll("[data-mco]").forEach((b) => b.onclick = () => { M.color = b.dataset.mco; panel(); M.dirty = true; });
    p.querySelectorAll("[data-mbx]").forEach((b) => b.onclick = () => { M.box = !M.box; panel(); M.dirty = true; });
    M.dirty = true; plots();
  }
  function tK(T) { return `${Math.round(T)} K · ${Math.round(T - 273.15)} °C`; }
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

  /* ------------------------------------------------------------------ force field: chosen from the elements, or the user's pick */
  const ORDER = ["cho", "rdx", "fc"];
  const ffEls = (key) => { const v = FS.REAXFF_FILES && FS.REAXFF_FILES[key]; if (v && v.els) return v.els; try { return ffGet(key).ff.elements; } catch (e) { return []; } };
  const ffName = (key) => { const v = FS.REAXFF_FILES && FS.REAXFF_FILES[key]; if (v) return v.name; const u = userFF(); return u ? u.name || "Your force field" : key; };
  function ffCovers(key, els) { const f = ffEls(key); return els.every((e) => f.includes(e)); }
  function autoFF(els) {
    if (M.ffPick && M.ffPick !== "auto" && ffCovers(M.ffPick, els)) return M.ffPick;
    const keys = ORDER.filter((k) => FS.REAXFF_FILES && FS.REAXFF_FILES[k]).concat(userFF() ? ["user"] : []);
    return keys.find((k) => ffCovers(k, els)) || null;
  }
  const ALL_EL = () => [...new Set(ffList().flatMap((f) => ffEls(f.key)))].filter((e) => e !== "X");
  /* ------------------------------------------------------------------ molecules to pick: the built-in set and the ChEMBL library */
  const LIB = { rows: null, loading: null };
  function loadLibrary(cb) {
    if (LIB.rows) return cb(LIB.rows);
    if (!FS.CHEMBL && !LIB.loading) { LIB.loading = new Promise((res, rej) => { const sc = document.createElement("script"); sc.src = "js/chembldata.js"; sc.onload = res; sc.onerror = () => rej(new Error("library file missing")); document.head.appendChild(sc); }); }
    (FS.CHEMBL ? Promise.resolve() : LIB.loading).then(() => {
      LIB.rows = FS.CHEMBL.rows.map((r) => ({ key: r[0], id: r[0], name: r[1], formula: r[2], mw: r[3], phase: r[4], year: r[5], atc: r[6], area: r[7], cls: r[8], moa: r[9], logp: r[10], smiles: r[11], els: r[12].match(/[A-Z][a-z]?/g), xs: r[13], syn: r[14] || "", lib: 1 }));
      cb(LIB.rows);
    }, (e) => { toast("The molecule library could not be loaded: " + e.message, true); cb([]); });
  }
  function common() {
    return Object.keys(FS.REAX_MOLECULES).filter((k) => !/^CHEMBL/.test(k)).map((k) => { const m = FS.REAX_MOLECULES[k], c = {}; m.el.forEach((e) => (c[e] = (c[e] || 0) + 1));
      const nm = NAME[k] || k; return { key: k, name: nm[0].toUpperCase() + nm.slice(1), formula: FS.reaxffHill(c), els: [...new Set(m.el)], common: 1 }; });
  }
  function template(m) {   // make a library molecule usable by the box builder, and name it in the molecule list
    if (!FS.REAX_MOLECULES[m.key]) { const v = m.xs.split(",").map((q) => +q / 100);
      FS.REAX_MOLECULES[m.key] = { el: m.els, x: m.els.map((_, i) => [v[3 * i], v[3 * i + 1], v[3 * i + 2]]) }; }
    const c = {}; FS.REAX_MOLECULES[m.key].el.forEach((e) => (c[e] = (c[e] || 0) + 1)); const h = FS.reaxffHill(c);
    if (!NAME[h]) NAME[h] = m.name.toLowerCase(); if (!NAME[m.key]) NAME[m.key] = m.name;
    return FS.REAX_MOLECULES[m.key];
  }
  const elsOf = (m) => m.common ? m.els : [...new Set(m.els)];
  // a turning ball-and-stick picture of one library molecule (no force field needed: works for every molecule, greyed ones too)
  function preview(cv, m) {
    const t = template(m), n = t.el.length, ctx = cv.getContext("2d"), dpr = window.devicePixelRatio || 1, W = cv.clientWidth || 260, Hh = cv.clientHeight || 170;
    cv.width = W * dpr; cv.height = Hh * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const c = [0, 1, 2].map((k) => t.x.reduce((a, p) => a + p[k], 0) / n), X = t.x.map((p) => p.map((v, k) => v - c[k]));
    const ext = Math.max(1.5, ...X.map((p) => Math.hypot(p[0], p[1], p[2]))), sc = Math.min(W, Hh) / 2 / (ext + 1.6), bonds = [];
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) { const d = Math.hypot(X[i][0] - X[j][0], X[i][1] - X[j][1], X[i][2] - X[j][2]); if (d < 0.6 * ((RAD[t.el[i]] || 1.7) + (RAD[t.el[j]] || 1.7))) bonds.push([i, j]); }
    let a = 0.6; const draw = () => {
      if (!cv.isConnected) return; a += 0.012; const ca = Math.cos(a), sa = Math.sin(a), P = X.map((p) => [p[0] * ca + p[2] * sa, p[1], -p[0] * sa + p[2] * ca]);
      ctx.clearRect(0, 0, W, Hh); const px = (p) => [W / 2 + p[0] * sc, Hh / 2 - p[1] * sc];
      ctx.strokeStyle = "#8fa4b8"; ctx.lineWidth = 2; for (const [i, j] of bonds) { const u = px(P[i]), v = px(P[j]); ctx.beginPath(); ctx.moveTo(u[0], u[1]); ctx.lineTo(v[0], v[1]); ctx.stroke(); }
      [...P.keys()].sort((i, j) => P[i][2] - P[j][2]).forEach((i) => { const u = px(P[i]), r = Math.max(2.5, (RAD[t.el[i]] || 1.7) * sc * 0.32);
        ctx.fillStyle = COL[t.el[i]] || "#c8a2f0"; ctx.beginPath(); ctx.arc(u[0], u[1], r, 0, 7); ctx.fill(); ctx.strokeStyle = "rgba(0,0,0,.35)"; ctx.lineWidth = 1; ctx.stroke();
        if (!/^[CH]$/.test(t.el[i]) && r > 5) { ctx.fillStyle = "#0b1622"; ctx.font = "600 10px system-ui"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(t.el[i], u[0], u[1]); } });
      requestAnimationFrame(draw); };
    draw();
  }
  const phaseText = (m) => m.phase === 4 ? `approved drug${m.year ? " (" + m.year + ")" : ""}` : m.phase >= 1 ? `clinical trials, phase ${m.phase}` : "";

  /* ------------------------------------------------------------------ setup: ready-made / pick molecules / open a file */
  function setupSheet(tab) {
    tab = tab || M.setupTab || "ready"; M.setupTab = tab;
    const tabs = [["ready", "Ready-made"], ["pick", "Pick molecules"], ["file", "Open a file"]];
    const head = `<h2>Molecular lab</h2><div class="msub">Watch atoms react. A few hundred atoms move by Newton's laws in a box a few nanometres wide; the ReaxFF force field lets bonds stretch, break and form, so reactions happen by themselves.</div>
      <div class="mtabs" role="tablist">${tabs.map(([k, l]) => `<button role="tab" aria-selected="${k === tab}" class="${k === tab ? "on" : ""}" data-mtab="${k}">${l}</button>`).join("")}</div>`;
    const foot = `<div class="mrow end"><button class="mb" id="mHelp2">How to use</button><button class="mb" id="mClose">Close</button></div>`;
    if (tab === "ready") {
      sheet(head + `<div class="mlist">${FS.REAX_PRESETS.map((p) => `<button data-mp="${p.id}"><b>${esc(p.name)}</b><span>${esc(p.about)}</span><i>${p.mix.map(([m, c]) => c + " " + show(m)).join(" + ")} · ${p.T} K · about ${p.ps} ps to see it happen</i></button>`).join("")}</div>` + foot, bindSetup);
    } else if (tab === "pick") pickSheet(head, foot);
    else sheet(head + `<div class="msub">An <b>XYZ file</b> lists atoms and their positions (Å): the number of atoms, a comment line, then one line per atom, <code>C 0.00 1.40 0.00</code>. Avogadro, VMD, OVITO and most chemistry programs save it. An extended-XYZ line <code>Lattice="Lx 0 0 0 Ly 0 0 0 Lz"</code> makes the box periodic; without it the atoms are isolated.</div>
      <div class="mrow"><button class="mb pri" id="mXyz">Choose an XYZ file…</button></div>
      <h3>Force field</h3><div class="msub">Chosen automatically from the elements in the file. To use your own ReaxFF parameter file, open <b>Force field</b> below.</div><div class="mrow"><button class="mb" id="mFF">Force field: ${esc(M.ffPick && M.ffPick !== "auto" ? ffGet(M.ffPick).info.name : "automatic")}…</button></div>` + foot, bindSetup);
  }
  function bindSetup(r) {
    r.querySelectorAll("[data-mtab]").forEach((b) => b.onclick = () => setupSheet(b.dataset.mtab));
    r.querySelectorAll("[data-mp]").forEach((b) => b.onclick = () => { closeSheet(); startPreset(b.dataset.mp); });
    const q = (id) => r.querySelector(id);
    if (q("#mXyz")) q("#mXyz").onclick = xyzOpen; if (q("#mFF")) q("#mFF").onclick = () => ffSheet();
    q("#mClose").onclick = closeSheet; q("#mHelp2").onclick = () => helpSheet();
  }
  /* Pick molecules: search the built-in set and the ChEMBL library, add to the mixture, set density and temperature, start */
  function pickSheet(head, foot) {
    const B = M.build = Object.assign({ items: [], density: 0.3, T: 2500, filter: "common", q: "" }, M.build || {});
    if (B.counts) { B.items = Object.entries(B.counts).filter(([, c]) => c > 0).map(([k, c]) => ({ m: common().find((x) => x.key === k), n: c })).filter((x) => x.m); delete B.counts; }
    const have = new Set(ALL_EL());
    sheet(head + `<h3>Your mixture</h3><div id="bMix"></div>
      <div class="mrow wrap"><span class="mlabel">Density</span>${[["0.1", "gas"], ["0.3", "dense gas"], ["1.0", "liquid"]].map(([v, l]) => `<button class="mchip" data-bd="${v}">${l} · ${v} g/cm³</button>`).join("")}<label class="mf sm"><input id="bD" inputmode="decimal" value="${B.density}" aria-label="Density in g/cm³"> g/cm³</label></div>
      <div class="mrow wrap"><span class="mlabel">Temperature</span>${[["300", "room"], ["1500", "hot"], ["3000", "reacting"]].map(([v, l]) => `<button class="mchip" data-bt="${v}">${l} · ${v} K</button>`).join("")}<label class="mf sm"><input id="bT" inputmode="numeric" value="${B.T}" aria-label="Temperature in K"> K</label></div>
      <div class="msub" id="bInfo" aria-live="polite"></div>
      <div class="mrow end"><button class="mb" id="bOne" title="One molecule on its own, no box">Heat one molecule</button><button class="mb pri" id="bGo">Start ▶</button></div>
      <h3>Add molecules</h3>
      <input id="bQ" class="msearch" type="search" placeholder="Search by name, formula or ChEMBL ID (aspirin, C2H6O, CHEMBL25)" value="${esc(B.q)}" aria-label="Search molecules">
      <div class="mrow wrap" role="radiogroup" aria-label="Which molecules">${[["common", "Common gases and liquids"], ["drugs", "Approved drugs (ChEMBL)"], ["all", "All ChEMBL"]].map(([k, l]) => `<button class="mchip${B.filter === k ? " on" : ""}" role="radio" aria-checked="${B.filter === k}" data-bf="${k}">${l}</button>`).join("")}</div>
      <div class="mlist mpick" id="bList"></div>` + foot, (r) => {
      bindSetup(r);
      const q = (id) => r.querySelector(id);
      const mixEls = () => [...new Set(B.items.flatMap((it) => elsOf(it.m)))];
      const atoms = () => B.items.reduce((a, it) => a + it.n * (it.m.common ? FS.REAX_MOLECULES[it.m.key].el.length : it.m.els.length), 0);
      const drawMix = () => {
        q("#bMix").innerHTML = B.items.length ? `<div class="mgrid">${B.items.map((it, k) => `<div class="mstep"><span><b>${esc(sub(it.m.formula))}</b> <small>${esc(it.m.name)}</small></span><button data-dn="${k}" aria-label="Fewer ${esc(it.m.name)}">−</button><input data-cn="${k}" inputmode="numeric" value="${it.n}" aria-label="Number of ${esc(it.m.name)}"><button data-up="${k}" aria-label="More ${esc(it.m.name)}">+</button><button data-rm="${k}" class="mx2" aria-label="Remove ${esc(it.m.name)}">✕</button></div>`).join("")}</div>`
          : `<div class="msub">Nothing yet: tap <b>+</b> next to a molecule below.</div>`;
        const set = (k, v) => { const it = B.items[k]; if (!it) return; const n = Math.max(0, Math.min(400, Math.round(+v || 0))); if (n === it.n && n) return;
          it.n = n; if (!n) B.items.splice(k, 1); setTimeout(drawMix, 0); };   // redraw after the event (a blur can fire while the old row is removed)
        q("#bMix").querySelectorAll("[data-dn]").forEach((b) => b.onclick = () => set(+b.dataset.dn, B.items[+b.dataset.dn].n - 1));
        q("#bMix").querySelectorAll("[data-up]").forEach((b) => b.onclick = () => set(+b.dataset.up, B.items[+b.dataset.up].n + 1));
        q("#bMix").querySelectorAll("[data-cn]").forEach((b) => b.onchange = () => set(+b.dataset.cn, b.value));
        q("#bMix").querySelectorAll("[data-rm]").forEach((b) => b.onclick = () => set(+b.dataset.rm, 0));
        const n = atoms(), els = mixEls(), fk = els.length ? autoFF(els) : null;
        q("#bInfo").innerHTML = !B.items.length ? "Gases at room conditions are ~0.001 g/cm³; 0.1–0.3 makes collisions frequent, so reactions show within picoseconds; liquids are ~1."
          : `<b>${n} atoms</b>${n > 300 ? " — slow: under 300 keeps it live" : n < 20 ? " — tip: add more copies for collisions" : ""}. Force field: ${fk ? `<b>${esc(ffName(fk))}</b>` : `<b style="color:#e57373">none has ${esc(els.filter((e) => !have.has(e)).join(", "))}</b> — load one in Force field`}. ${B.T >= 2000 ? "Hot runs react in a few picoseconds." : "Below ~2000 K most molecules just move and vibrate."}`;
        q("#bOne").disabled = !(B.items.length === 1); q("#bGo").disabled = !B.items.length || !fk;
      };
      const drawList = (rows) => {
        const qq = B.q.trim().toLowerCase(), qf = qq.replace(/[\s₀-₉]/g, (c) => SUBS.includes(c) ? String(SUBS.indexOf(c)) : "");
        let L = B.filter === "common" ? common() : rows.filter((m) => B.filter === "all" || m.phase === 4);
        if (qq) {   // exact name or other name first, then names that start with it, then the rest
          const score = (m) => { const n = m.name.toLowerCase(), sy = (m.syn || "").toLowerCase().split("|");
            if (n === qq || sy.includes(qq) || (m.id && m.id.toLowerCase() === qq) || m.formula.toLowerCase() === qf) return 0;
            if (n.startsWith(qq) || sy.some((x) => x.startsWith(qq))) return 1;
            if (n.includes(qq) || sy.some((x) => x.includes(qq))) return 2;
            if (m.cls && m.cls.toLowerCase().includes(qq)) return 3; return 9; };
          L = common().concat(rows).map((m) => [score(m), m]).filter(([k]) => k < 9).sort((a, b) => a[0] - b[0] || (b[1].common || 0) - (a[1].common || 0) || (a[1].phase === 4 ? 0 : 1) - (b[1].phase === 4 ? 0 : 1)).map(([, m]) => m);
        }
        const shown = L.slice(0, B.more ? 400 : 60);
        q("#bList").innerHTML = (shown.length ? shown.map((m) => { const miss = elsOf(m).filter((e) => !have.has(e)), on = B.open === m.key;
          return `<div class="mprow${miss.length ? " off" : ""}"><button class="mpm" data-info="${esc(m.key)}" aria-expanded="${on}"><b>${esc(m.name)}</b> <span class="mform">${esc(sub(m.formula))}</span>${m.syn && qq && !m.name.toLowerCase().includes(qq) ? ` <small>(${esc(m.syn.split("|").find((x) => x.toLowerCase().includes(qq)) || "")})</small>` : ""}
            <i>${m.common ? "built-in" : `${esc(m.id)} · ${m.mw} g/mol${phaseText(m) ? " · " + phaseText(m) : ""}${m.cls ? " · " + esc(m.cls) : ""}`}${miss.length ? ` · <b>needs ${esc(miss.join(", "))}</b>: view only` : ""}</i></button>
            <button class="mpadd" data-add="${esc(m.key)}" ${miss.length ? "disabled" : ""} aria-label="Add ${esc(m.name)}">+</button>
            ${on && !m.common ? `<div class="mpinfo"><canvas class="mprev" data-prev="${esc(m.key)}" aria-label="3D model of ${esc(m.name)}"></canvas>${miss.length ? `<div class="mpmiss">No downloadable force field covers ${esc(miss.join(", "))}, so this molecule can be looked at but not simulated yet. To simulate it, load a published ReaxFF file that includes ${esc(miss.join(" and "))} <button class="mlink" data-ffload="1">in Force field</button>.</div>` : ""}${m.moa ? `<div><b>How it works:</b> ${esc(m.moa.toLowerCase())}</div>` : ""}${m.area ? `<div><b>Drug class (ATC ${esc(m.atc)}):</b> ${esc(m.area)}${m.cls ? " → " + esc(m.cls) : ""}</div>` : ""}<div><b>Atoms:</b> ${m.els.length} (${esc([...new Set(m.els)].join(", "))})${m.logp != null ? ` · <b>logP</b> ${m.logp}` : ""}</div><div class="mono">${esc(m.smiles)}</div><a href="https://www.ebi.ac.uk/chembl/compound_report_card/${esc(m.id)}/" target="_blank" rel="noopener">View ${esc(m.id)} on ChEMBL ↗</a></div>` : ""}</div>`; }).join("")
          : `<div class="msub">No molecule matches “${esc(B.q)}”.${B.filter !== "all" ? " Try All ChEMBL." : ""}</div>`)
          + (L.length > shown.length ? `<button class="mb" id="bMore">Show ${Math.min(400, L.length) - shown.length} more of ${L.length}</button>` : "")
          + (B.filter !== "common" && FS.CHEMBL ? `<div class="msub">Molecules from ChEMBL (${esc(FS.CHEMBL.release)}), EMBL-EBI, ${esc(FS.CHEMBL.license)}; 3D shapes by RDKit.</div>` : "");
        q("#bList").querySelectorAll("[data-add]").forEach((b) => b.onclick = () => {
          const m = L.find((x) => x.key === b.dataset.add); if (!m) return; if (!m.common) template(m);
          const it = B.items.find((x) => x.m.key === m.key); if (it) it.n++; else B.items.push({ m, n: m.common ? 10 : Math.max(1, Math.min(10, Math.round(150 / m.els.length))) });
          drawMix(); toast(`${m.name} added`);
        });
        q("#bList").querySelectorAll("[data-prev]").forEach((cv) => { const m = L.find((x) => x.key === cv.dataset.prev); if (m) preview(cv, m); });
        q("#bList").querySelectorAll("[data-ffload]").forEach((b) => b.onclick = () => ffSheet());
        q("#bList").querySelectorAll("[data-info]").forEach((b) => b.onclick = () => { B.open = B.open === b.dataset.info ? null : b.dataset.info; redraw(); });
        if (q("#bMore")) q("#bMore").onclick = () => { B.more = 1; redraw(); };
      };
      const redraw = () => { if (B.filter === "common" && !B.q.trim()) drawList([]); else { q("#bList").innerHTML = `<div class="msub">Loading the molecule library…</div>`; loadLibrary(drawList); } };
      r.querySelectorAll("[data-bf]").forEach((b) => b.onclick = () => { B.filter = b.dataset.bf; B.more = 0; r.querySelectorAll("[data-bf]").forEach((x) => { x.classList.toggle("on", x === b); x.setAttribute("aria-checked", x === b); }); redraw(); });
      let tmr = 0; q("#bQ").oninput = () => { B.q = q("#bQ").value; B.more = 0; clearTimeout(tmr); tmr = setTimeout(redraw, 160); };
      r.querySelectorAll("[data-bd]").forEach((b) => b.onclick = () => { q("#bD").value = b.dataset.bd; B.density = +b.dataset.bd; drawMix(); });
      r.querySelectorAll("[data-bt]").forEach((b) => b.onclick = () => { q("#bT").value = b.dataset.bt; B.T = +b.dataset.bt; drawMix(); });
      q("#bD").onchange = () => { B.density = +q("#bD").value; drawMix(); }; q("#bT").onchange = () => { B.T = +q("#bT").value; drawMix(); };
      const read = () => { B.density = +q("#bD").value; B.T = +q("#bT").value;
        if (!(B.density > 0 && B.density < 3)) { toast("Density between 0 and 3 g/cm³", true); return false; }
        if (!(B.T >= 1 && B.T <= 10000)) { toast("Temperature between 1 and 10 000 K", true); return false; } return true; };
      const dtFor = (T) => T > 3000 ? 0.15 : T > 2000 ? 0.2 : 0.25;
      q("#bGo").onclick = () => {
        if (!B.items.length || !read()) return; const els = mixEls(), fk = autoFF(els); if (!fk) return toast("No force field covers " + els.join(", "), true);
        if (ffMissing([fk]).length) return ensureFF([fk], () => q("#bGo").onclick());
        const mix = B.items.map((it) => { if (!it.m.common) template(it.m); return [it.m.key, it.n]; });
        try { const b = FS.reaxffBuild(ffGet(fk).ff, mix, { density: B.density, seed: (Date.now() % 100000) + 1 });
          closeSheet(); startSpec({ name: B.items.map((it) => it.n + " " + (it.m.common ? show(it.m.key) : it.m.name)).join(" + "), about: "", ffKey: fk, el: b.el, x: b.x, box: b.box, T: B.T, dt: dtFor(B.T), thermostat: "berendsen", density: b.density, mix });
        } catch (e) { toast(e.message, true); }
      };
      q("#bOne").onclick = () => {
        if (B.items.length !== 1 || !read()) return; const m = B.items[0].m, t = m.common ? FS.REAX_MOLECULES[m.key] : template(m), fk = autoFF(elsOf(m)); if (!fk) return toast("No force field covers it", true);
        if (ffMissing([fk]).length) return ensureFF([fk], () => q("#bOne").onclick());
        closeSheet(); startSpec({ name: "One " + (m.common ? show(m.key) : m.name), about: `A single ${m.name.toLowerCase()} molecule on its own (no box). At room temperature it only vibrates; raise the temperature to 3000–5000 K to see which bond breaks first.`,
          ffKey: fk, el: t.el.slice(), x: t.x.flat(), box: null, T: B.T, dt: dtFor(B.T), thermostat: "berendsen" });
      };
      drawMix(); redraw();
    });
  }
  function ffSheet() {
    const L = ffList();
    sheet(`<h2>Force field</h2><div class="msub">A ReaxFF force field is a parameter file fitted for certain elements. <b>Automatic</b> picks the built-in field that covers every element in your molecules. You can also load any ReaxFF file in the standard format (as used by LAMMPS, ADF and PuReMD, usually named <i>ffield</i> or <i>ffield.reax.*</i>); results are only as good as the file.</div>
      <div class="mlist"><button data-ff="auto" class="${!M.ffPick || M.ffPick === "auto" ? "on" : ""}"><b>Automatic (recommended)</b><span>C/H/O molecules use the combustion field, C/H/O/N the energetic-materials field, S, F or Cl the broad organic field.</span></button>
      ${L.map((f) => `<button data-ff="${f.key}" class="${M.ffPick === f.key ? "on" : ""}"><b>${esc(f.name)}</b><span>${esc(f.cite)}${FS.REAXFF_FILES[f.key] && FS.REAXFF_FILES[f.key].note ? " — " + esc(FS.REAXFF_FILES[f.key].note) : ""}</span><i>elements: ${esc((() => { try { return ffEls(f.key).filter((e) => e !== "X").join(", ") + (f.key !== "user" && !f.text ? " · downloaded when first used" : ""); } catch (e) { return "cannot be read: " + e.message; } })())}</i></button>`).join("")}</div>
      <div class="mrow"><label class="mb" for="ffIn">Load a file…</label><input type="file" id="ffIn" class="vh"></div><div class="msub" id="ffMsg"></div>
      <div class="msub">The built-in fields are research data from the LAMMPS project (GNU GPL v2), downloaded from its GitHub repository when first used; they are not part of Multiphysics Studio Student.</div>
      <div class="msub">Elements no file here covers (P, Br, I, metals other than Zn, Pt, Ni): load a published ReaxFF file that has them.</div>
      <div class="mrow end"><button class="mb" id="ffBack">Back</button></div>`, (r) => {
      r.querySelectorAll("[data-ff]").forEach((b) => b.onclick = () => { M.ffPick = b.dataset.ff; if (b.dataset.ff !== "auto") M.ffKey = b.dataset.ff; ffSheet(); });
      r.querySelector("#ffBack").onclick = () => setupSheet();
      r.querySelector("#ffIn").onchange = (e) => {
        const f = e.target.files && e.target.files[0]; if (!f) return;
        const rd = new FileReader(); rd.onload = () => {
          try { const ff = FS.reaxffParse(String(rd.result)); localStorage.setItem(LSK + ".ff", JSON.stringify({ name: f.name, header: ff.header.slice(0, 200), text: String(rd.result), file: f.name }));
            delete ffCache.user; M.ffKey = M.ffPick = "user"; toast(`${f.name}: elements ${ff.elements.join(", ")}`); ffSheet(); }
          catch (err) { r.querySelector("#ffMsg").innerHTML = `<b style="color:#e57373">Not loaded:</b> ${esc(err.message)}`; }
        }; rd.readAsText(f);
      };
    });
  }
  function helpSheet() {
    sheet(`<h2>How to use the molecular lab</h2>
      <ol class="msub mhelp"><li><b>Choose what to simulate</b> in Setup: a ready-made reaction, molecules you pick (including ~2 400 drugs and chemicals from ChEMBL), or an XYZ file.</li>
      <li><b>Run</b> ▶ and watch. Drag to turn the box, pinch or scroll to zoom, two fingers to move it. Tap an atom to see its element, charge and bonds.</li>
      <li><b>Molecules now</b> lists what is in the box; tap one to highlight every copy. New names appear as bonds break and form.</li>
      <li><b>Temperature</b>: hotter means faster reactions. Hold temperature keeps it steady (a thermostat); Isolated lets energy, not temperature, stay constant.</li>
      <li><b>Graphs</b> show molecules, temperature and energy against time; tap a graph to set its axes. More → save the history (CSV) or the atoms (XYZ).</li></ol>
      <div class="msub"><b>Scale:</b> the box is about 2–5 nm across and a run lasts picoseconds (10⁻¹² s). Reactions that take seconds in a flask take picoseconds here because the runs are thousands of kelvin hot and dense.</div>
      <div class="mrow end"><button class="mb pri" id="hOk">Got it</button></div>`, (r) => { r.querySelector("#hOk").onclick = closeSheet; });
  }
  // XYZ: N, a comment line (extended XYZ Lattice="Lx 0 0 0 Ly 0 0 0 Lz" sets a periodic box), then "El x y z"
  function xyzOpen() {
    const inp = document.createElement("input"); inp.type = "file"; inp.accept = ".xyz,text/plain";
    inp.onchange = () => { const f = inp.files && inp.files[0]; if (!f) return; const rd = new FileReader(); rd.onload = () => {
      try { const t = UI.parseXYZ(String(rd.result)), els = [...new Set(t.el)], fk = autoFF(els);
        if (!fk) throw new Error(`no force field here covers ${els.join(", ")}: load one in Force field`);
        const go = () => startSpec({ name: f.name, about: "", ffKey: fk, el: t.el, x: t.x, box: t.box, T: 300, dt: 0.25, thermostat: "berendsen" });
        closeSheet(); ensureFF([fk], go);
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
      r.querySelector("#xCsv").onclick = () => saveText(`MultiphysicsStudio_ReaxFF_${stamp}.csv`, UI.historyCSV(M.hist), "text/csv");
      r.querySelector("#xCopy").onclick = () => copy(UI.historyCSV(M.hist));
      r.querySelector("#xXyz").onclick = () => saveText(`MultiphysicsStudio_ReaxFF_${stamp}.xyz`, UI.toXYZ(M.spec.el, M.frame.x, M.spec.box, `t=${(M.frame.t / 1000).toFixed(4)}ps T=${M.frame.T.toFixed(1)}K`), "chemical/x-xyz");
      r.querySelector("#xTraj").onclick = () => getFrames((fr) => saveText(`MultiphysicsStudio_ReaxFF_traj_${stamp}.xyz`, fr.frames.map((f) => UI.toXYZ(M.spec.el, f.x, M.spec.box, `t=${(f.t / 1000).toFixed(4)}ps`)).join(""), "chemical/x-xyz"));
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
