/* Copyright (c) 2026 Ryan Liu. All rights reserved. Multiphysics Studio Student - proprietary; see LICENSE.md.
   Copying, redistributing or reselling this file or the app is prohibited without written permission. */
/* circui.js - the Circuit Lab: a full-screen workspace over circuit.js / circparts.js / mcu.js.
     Library     searchable parts (category, IC phase, fidelity label), pinout, ratings, datasheet link
     Schematic   place parts, tap a pin then another pin to wire them (nets), drag to move, pinch / wheel to zoom;
                 while running: wire colours show voltage, LEDs glow, motors turn, tap buttons and switches
     Inspector   part settings (live sliders for the environment: light, distance, tilt...), pins with their nets
                 and voltages, live readout, delete / duplicate
     Dock        Code (MicroPython / Arduino C++ / C SDK, check, upload) · Serial · Scope · Logic analyzer and
                 bus decoder · Warnings · Guided lab
     Files       save / open in this device, export / import a .fscircuit.json file (format "fluidsim2d-circuit"), CSV export */
var FS = (typeof FS !== "undefined") ? FS : {};
(function (FS) {
  "use strict";
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const el = (t, c, h) => { const e = document.createElement(t); if (c) e.className = c; if (h != null) e.innerHTML = h; return e; };
  const LS = { get: (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* storage full */ } } };
  const LANG = { py: "MicroPython", ino: "Arduino C++", c: "C (board SDK)" };
  const COL = ["#1e88e5", "#e53935", "#43a047", "#fb8c00", "#8e24aa", "#00897b"];
  const Lab = FS.CircuitLab = {};

  Lab.open = function (onExit, o = {}) {
    const P = FS.CircParts, X = FS.CircEx, MCU = FS.MCU; if (!P) return;
    const LIB = P.LIB, fmtSI = P.fmtSI;
    const root = el("div", "ck-root"); document.body.appendChild(root);
    const S = { proj: null, sim: null, run: false, speed: 1, sel: null, wire: null, view: { x: 0, y: 0, z: 1 }, dock: "code", probes: [], lab: null, labRes: null, codeRef: null,
      err: null, lastUi: 0, lagRatio: 1, drag: null, pressed: {}, win: 0.02, cat: "", phase: "", q: "", showLib: false, uploaded: true, laT: null };
    root.innerHTML = `<div class="rb-bar ck-bar"><button class="rb-back" aria-label="Back">‹ Back</button><b class="rb-title">Circuit Lab</b>
      <div class="ck-tools">
        <button class="ck-b" data-a="lib" title="Parts library">＋ Parts</button>
        <button class="ck-b" data-a="examples">Examples</button><button class="ck-b" data-a="labs">Guided labs</button>
        <button class="ck-b" data-a="file">File</button>
        <span class="ck-sep"></span>
        <button class="ck-b ck-run" data-a="run" aria-label="Run">▶ Run</button><button class="ck-b" data-a="step" title="Advance 1 ms">Step</button><button class="ck-b" data-a="reset" title="Back to t = 0">Reset</button>
        <select class="ck-speed" aria-label="Speed"><option value="1">Real time</option><option value="0.1">1/10 ×</option><option value="0.01">1/100 ×</option><option value="0.001">1/1000 ×</option><option value="0">As fast as possible</option></select>
        <span class="ck-time">t = 0 s</span></div></div>
      <div class="ck-main"><aside class="ck-lib"></aside><div class="ck-stage"><canvas class="ck-cv"></canvas><div class="ck-hint"></div></div><aside class="ck-side"></aside></div>
      <div class="ck-dock"><div class="ck-dtabs" role="tablist"></div><div class="ck-dbody"></div></div>`;
    const $ = (s) => root.querySelector(s), cv = $(".ck-cv"), side = $(".ck-side"), libEl = $(".ck-lib"), dbody = $(".ck-dbody"), hint = $(".ck-hint");
    const DOCKS = [["code", "Code"], ["serial", "Serial"], ["scope", "Scope"], ["logic", "Logic / buses"], ["warn", "Warnings"], ["lab", "Lab"]];
    $(".ck-dtabs").innerHTML = DOCKS.map(([k, t]) => `<button role="tab" data-d="${k}">${t}</button>`).join("");
    root.querySelectorAll("[data-d]").forEach((b) => (b.onclick = () => { S.dock = b.dataset.d; renderDock(); }));
    const onRs = () => draw(); window.addEventListener("resize", onRs);
    $(".rb-back").onclick = () => { stop(); saveAuto(); root.remove(); window.removeEventListener("resize", onRs); window.removeEventListener("keydown", onKey); if (onExit) onExit(); };
    $(".ck-speed").onchange = (e) => { S.speed = +e.target.value; };
    root.querySelectorAll("[data-a]").forEach((b) => (b.onclick = () => act(b.dataset.a, b)));
    const note = (t, ms = 2600) => { hint.textContent = t; hint.classList.add("on"); clearTimeout(note.h); note.h = setTimeout(() => hint.classList.remove("on"), ms); };

    /* ================================================================ project */
    const blank = () => ({ format: "fluidsim2d-circuit", version: 1, name: "New circuit", parts: [{ ref: "G1", type: "GND", pins: { G: "GND" }, props: {}, xy: [520, 380] }], probes: [] });
    function load(pr, keepView) { stop(); S.proj = JSON.parse(JSON.stringify(pr)); S.proj.parts = S.proj.parts || []; S.probes = (S.proj.probes || []).slice(0, 6); S.sim = null; S.sel = null; S.wire = null; S.err = null; S.labRes = null;
      for (const p of S.proj.parts) { p.props = p.props || {}; p.pins = p.pins || {}; }
      autoLayout(); S.codeRef = (S.proj.parts.find((p) => isMcu(p)) || {}).ref || null; if (!keepView) requestAnimationFrame(fit); renderSide(); renderDock(); draw(); }
    const isMcu = (p) => LIB[p.type] && LIB[p.type].cat === "Microcontrollers";
    const refOf = (type) => { const d = LIB[type], pre = d.sym === "R" || d.sym === "POT" || d.sym === "NTC" || d.sym === "LDR" ? (d.sym === "POT" ? "RV" : "R") : d.sym === "C" || d.sym === "CE" ? "C" : d.sym === "LED" || /^1N/.test(type) ? "D" : d.sym === "NPN" || d.sym === "PNP" ? "Q" : d.sym === "M" || d.sym === "BLDC" || d.sym === "STEP" ? "M" : d.sym === "SERVO" ? "SV" : d.sym === "BTN" || d.sym === "SW" || d.sym === "SPDT" ? "S" : d.sym === "PSU" || d.sym === "BAT" ? "B" : d.sym === "GND" ? "G" : d.cat === "Semiconductors" ? "Q" : "U";
      let k = 1; while (S.proj.parts.some((p) => p.ref === pre + k)) k++; return pre + k; };
    // place example parts given as coarse grid cells [col,row] without overlaps
    function autoLayout() { const cols = {}; for (const p of S.proj.parts) { if (p.xy) continue; const at = p.at || [0, 0]; (cols[at[0]] = cols[at[0]] || []).push(p); }
      let x = 40; const keys = Object.keys(cols).map(Number).sort((a, b) => a - b); for (const k of keys) { const L = cols[k].sort((a, b) => (a.at ? a.at[1] : 0) - (b.at ? b.at[1] : 0)); let y = 40, w = 0;
        for (const p of L) { const g = geo(p); p.xy = [x, y]; y += g.h + 70; w = Math.max(w, g.w); } x += w + 150; } }

    /* ================================================================ part geometry */
    const TWO = { R: 1, C: 1, CE: 1, LED: 1, L: 1, BTN: 1, SW: 1, NTC: 1, LDR: 1, BUZZ: 1, M: 1, D: 1 };
    function geo(p) { const d = LIB[p.type]; if (!d) return { w: 80, h: 40, pins: [] }; const n = d.pins.length;
      if (d.sym === "GND") return { w: 30, h: 26, pins: [{ name: d.pins[0], x: 15, y: 0, side: "t" }] };
      if (n === 2) { const w = 70, h = 30; return { w, h, pins: [{ name: d.pins[0], x: -12, y: h / 2, side: "l" }, { name: d.pins[1], x: w + 12, y: h / 2, side: "r" }] }; }
      const mcu = d.cat === "Microcontrollers", sp = mcu ? 13 : 15, nl = Math.ceil(n / 2), nr = n - nl, h = Math.max(nl, nr) * sp + 26, w = mcu ? 150 : n <= 4 ? 84 : 118; const pins = [];
      d.pins.forEach((nm, i) => { if (i < nl) pins.push({ name: nm, x: -12, y: 20 + i * sp, side: "l" }); else pins.push({ name: nm, x: w + 12, y: 20 + (i - nl) * sp, side: "r" }); });
      return { w, h, pins }; }
    const pinPos = (p, g, k) => [p.xy[0] + g.pins[k].x, p.xy[1] + g.pins[k].y];

    /* ================================================================ wiring (nets) */
    function netOf(ref, pin) { const p = S.proj.parts.find((q) => q.ref === ref); return p && p.pins[pin] ? p.pins[pin] : ""; }
    function newNet() { let k = 1; const used = new Set(); for (const p of S.proj.parts) for (const v of Object.values(p.pins)) used.add(v); while (used.has("N" + k)) k++; return "N" + k; }
    function rename(a, b) { for (const p of S.proj.parts) for (const k of Object.keys(p.pins)) if (p.pins[k] === a) p.pins[k] = b; S.probes = S.probes.map((x) => (x === a ? b : x)); }
    function connect(A, B) { if (A.ref === B.ref && A.pin === B.pin) return; const pa = S.proj.parts.find((q) => q.ref === A.ref), pb = S.proj.parts.find((q) => q.ref === B.ref);
      const gA = pa.type === "GND" ? "GND" : null, gB = pb.type === "GND" ? "GND" : null; let na = pa.pins[A.pin] || gA || "", nb = pb.pins[B.pin] || gB || "";
      const auto = (n) => /^N\d+$/.test(n);
      if (!na && !nb) { const n = newNet(); pa.pins[A.pin] = n; pb.pins[B.pin] = n; }
      else if (!na) pa.pins[A.pin] = nb; else if (!nb) pb.pins[B.pin] = na;
      else if (na !== nb) { const keep = na === "GND" ? na : nb === "GND" ? nb : auto(na) && !auto(nb) ? nb : na, drop = keep === na ? nb : na; rename(drop, keep); pa.pins[A.pin] = keep; pb.pins[B.pin] = keep; }
      if (pa.type === "GND") pa.pins[A.pin] = pa.pins[A.pin] || "GND"; changed(); }
    function disconnect(ref, pin) { const p = S.proj.parts.find((q) => q.ref === ref); if (p) { delete p.pins[pin]; changed(); } }
    function nets() { const m = new Map(); for (const p of S.proj.parts) { const g = geo(p); g.pins.forEach((pn, k) => { const n = p.pins[pn.name]; if (!n) return; if (!m.has(n)) m.set(n, []); m.get(n).push({ ref: p.ref, pin: pn.name, xy: pinPos(p, g, k), side: pn.side }); }); } return m; }

    /* ================================================================ simulation */
    function build() { S.err = null; try { S.sim = P.build(S.proj); } catch (e) { S.sim = null; S.err = e.message; note("Could not build: " + e.message, 5000); return false; }
      X.trace(S.sim, S.probes.filter((n) => S.sim.netNode.has(n)), 40000); if (S.lab && S.lab.demoOn) X.demo(S.sim, S.lab.demo); S.uploaded = true; return true; }
    function stop() { S.run = false; cancelAnimationFrame(S.raf); $(".ck-run").textContent = "▶ Run"; $(".ck-run").classList.remove("on"); }
    function start() { if (!S.sim && !build()) return; S.run = true; $(".ck-run").textContent = "❚❚ Pause"; $(".ck-run").classList.add("on"); S.tReal = performance.now(); S.raf = requestAnimationFrame(frame); }
    function frame(now) { if (!S.run) return; const dtR = Math.min(0.05, (now - S.tReal) / 1000); S.tReal = now; const sim = S.sim;
      try { const goal = S.speed > 0 ? sim.t + dtR * S.speed : Infinity, ok = sim.run(Math.min(goal, sim.t + (S.speed > 0 ? 1 : 10)), 14); S.lagRatio = S.speed > 0 && dtR > 0 ? Math.min(1, (sim.t - (goal - dtR * S.speed)) / (dtR * S.speed)) : 1; void ok; }
      catch (e) { stop(); S.err = e.message; note("Simulation stopped: " + e.message, 6000); }
      draw(); if (now - S.lastUi > 180) { S.lastUi = now; liveUi(); } if (S.run) S.raf = requestAnimationFrame(frame); }
    function act(a, btn) {
      if (a === "run") { if (S.run) stop(); else start(); liveUi(); }
      else if (a === "step") { stop(); if (!S.sim && !build()) return; try { S.sim.run(S.sim.t + 1e-3); } catch (e) { S.err = e.message; } draw(); liveUi(); }
      else if (a === "reset") { const was = S.run; stop(); S.sim = null; S.pressed = {}; draw(); renderDock(); renderSide(); if (was) start(); }
      else if (a === "lib") { S.showLib = !S.showLib; root.classList.toggle("ck-libon", S.showLib); renderLib(); requestAnimationFrame(draw); }
      else if (a === "examples") menu(btn, X.order.map((k) => [X.examples[k].lvl + " · " + X.examples[k].title, () => { S.lab = null; load(X.project(k)); note(X.examples[k].desc, 6000); }]));
      else if (a === "labs") menu(btn, X.labs.map((l) => [l.title + (labDone(l.id) ? "  ✓" : ""), () => openLab(l)]));
      else if (a === "file") menu(btn, [["New circuit", () => { S.lab = null; load(blank()); }], ["Save in this device", saveAs], ["Open saved…", openSaved], ["Export file (share)", exportFile], ["Import file…", importFile], ["Export scope data (CSV)", () => csvScope()], ["Export bus log (CSV)", () => csvBus()], ["About, accuracy and safety", about]]); }
    const changed = () => { const was = S.run; if (S.sim) { stop(); S.sim = null; } renderSide(); renderDock(); draw(); saveAuto(); if (was) start(); };

    /* ================================================================ drawing */
    const V = S.view, toS = (x, y) => [(x - V.x) * V.z, (y - V.y) * V.z], toW = (sx, sy) => [sx / V.z + V.x, sy / V.z + V.y];
    function fit() { if (!S.proj.parts.length) return; let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const p of S.proj.parts) { const g = geo(p); x0 = Math.min(x0, p.xy[0] - 40); y0 = Math.min(y0, p.xy[1] - 40); x1 = Math.max(x1, p.xy[0] + g.w + 60); y1 = Math.max(y1, p.xy[1] + g.h + 50); }
      const W = cv.clientWidth || 600, H = cv.clientHeight || 400; V.z = Math.max(0.3, Math.min(1.6, Math.min(W / (x1 - x0), H / (y1 - y0)))); V.x = (x0 + x1) / 2 - W / 2 / V.z; V.y = (y0 + y1) / 2 - H / 2 / V.z; draw(); }
    const vcol = (v) => { if (!isFinite(v)) return "#9e9e9e"; const f = Math.max(0, Math.min(1, v / 5)); return `hsl(${(210 - 210 * f).toFixed(0)},75%,${(45 + 5 * f).toFixed(0)}%)`; };
    function draw() { const W = cv.clientWidth, H = cv.clientHeight, dpr = Math.min(2, window.devicePixelRatio || 1); if (!W || !H) return;
      if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
      const g = cv.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0); const dark = document.body.classList.contains("dark"), ink = dark ? "#d7e0ea" : "#24303c", mut = dark ? "#8796a8" : "#6b7785";
      g.fillStyle = dark ? "#0e1620" : "#f8fafc"; g.fillRect(0, 0, W, H);
      // dot grid
      const st = 20 * V.z; if (st > 7) { g.fillStyle = dark ? "#1c2a38" : "#dfe5ec"; const ox = -((V.x * V.z) % st), oy = -((V.y * V.z) % st); for (let x = ox; x < W; x += st) for (let y = oy; y < H; y += st) g.fillRect(x, y, 1.2, 1.2); }
      if (!S.proj) return; const sim = S.sim, Z = V.z, NM = nets();
      // wires: each net as a minimum spanning tree with right-angle segments
      g.lineCap = "round"; g.lineJoin = "round";
      for (const [n, pts] of NM) { const v = sim ? sim.netV(n) : NaN, gnd = n === "GND"; g.strokeStyle = sim ? vcol(v) : gnd ? (dark ? "#7f8c8d" : "#455a64") : (dark ? "#64b5f6" : "#1565c0"); g.lineWidth = Math.max(1.2, 2 * Z);
        if (S.sel && S.sel.net === n) { g.lineWidth = Math.max(2.5, 4 * Z); }
        const ends = pts.map((q) => { const o = q.side === "l" ? [-8, 0] : q.side === "r" ? [8, 0] : [0, -8]; return [q.xy[0] + o[0], q.xy[1] + o[1]]; });
        if (pts.length >= 2) { const inT = [0], rest = ends.map((_, i) => i).slice(1); while (rest.length) { let bi = 0, bj = 0, bd = Infinity; for (const i of inT) rest.forEach((j, k) => { const d = Math.abs(ends[i][0] - ends[j][0]) + Math.abs(ends[i][1] - ends[j][1]); if (d < bd) { bd = d; bi = i; bj = k; } }); const j = rest.splice(bj, 1)[0];
            const a = toS(ends[bi][0], ends[bi][1]), b = toS(ends[j][0], ends[j][1]); g.beginPath(); g.moveTo(a[0], a[1]); const mx = (a[0] + b[0]) / 2; g.lineTo(mx, a[1]); g.lineTo(mx, b[1]); g.lineTo(b[0], b[1]); g.stroke(); inT.push(j); } }
        pts.forEach((q, i) => { const a = toS(ends[i][0], ends[i][1]), b = toS(q.xy[0], q.xy[1]); g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); if (pts.length > 2) { g.fillStyle = g.strokeStyle; g.beginPath(); g.arc(a[0], a[1], Math.max(2, 2.6 * Z), 0, 7); g.fill(); } }); }
      // parts
      for (const p of S.proj.parts) drawPart(g, p, sim, dark, ink, mut);
      // pending wire
      if (S.wire) { const p = S.proj.parts.find((q) => q.ref === S.wire.ref); if (p) { const gg = geo(p), k = gg.pins.findIndex((x) => x.name === S.wire.pin), a = toS(...pinPos(p, gg, k)); g.strokeStyle = "#fb8c00"; g.setLineDash([6, 4]); g.lineWidth = 2; g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(S.wire.mx != null ? S.wire.mx : a[0], S.wire.my != null ? S.wire.my : a[1]); g.stroke(); g.setLineDash([]); } }
      $(".ck-time").textContent = sim ? `t = ${fmtSI(sim.t, "s")}${S.run && S.speed > 0 && S.lagRatio < 0.9 ? ` · ${(S.lagRatio * 100).toFixed(0)} % of ${S.speed === 1 ? "real time" : "set speed"}` : ""}` : "t = 0 s"; }
    function drawPart(g, p, sim, dark, ink, mut) { const d = LIB[p.type], gg = geo(p), Z = V.z, [sx, sy] = toS(p.xy[0], p.xy[1]), w = gg.w * Z, h = gg.h * Z, r = sim && sim.parts[p.ref], sel = S.sel && S.sel.ref === p.ref;
      const fs = (px) => Math.max(7, px * Z) + "px system-ui, sans-serif";
      // pins and stubs (pin names go inside the body, drawn after it)
      const labels = [];
      gg.pins.forEach((pn, k) => { const [px, py] = toS(...pinPos(p, gg, k)), n = p.pins[pn.name], v = sim && n ? sim.netV(n) : NaN; const bx = pn.side === "l" ? sx : pn.side === "r" ? sx + w : px, by = pn.side === "t" ? sy : py;
        g.strokeStyle = n ? (sim ? vcol(v) : (dark ? "#90a4ae" : "#546e7a")) : (dark ? "#455a64" : "#b0bec5"); g.lineWidth = Math.max(1, 1.6 * Z); g.beginPath(); g.moveTo(bx, by); g.lineTo(px, py); g.stroke();
        const wsel = S.wire && S.wire.ref === p.ref && S.wire.pin === pn.name; g.fillStyle = wsel ? "#fb8c00" : n ? g.strokeStyle : (dark ? "#0e1620" : "#fff"); g.beginPath(); g.arc(px, py, Math.max(2.5, 3.4 * Z), 0, 7); g.fill(); g.stroke();
        if (d.pins.length > 2 && d.sym !== "GND" && Z > 0.45) labels.push([pn.name, pn.side === "l" ? sx + 4 * Z : sx + w - 4 * Z, py + 3 * Z, pn.side === "l" ? "left" : "right"]);
        if (n && Z > 0.6 && !/^N\d+$/.test(n)) { g.fillStyle = dark ? "#80cbc4" : "#00796b"; g.font = fs(8); g.textAlign = pn.side === "r" ? "left" : "right"; g.fillText(n, pn.side === "r" ? px + 6 * Z : px - 6 * Z, py - 4 * Z); } });
      // body
      if (d.sym === "GND") { g.strokeStyle = ink; g.lineWidth = Math.max(1, 2 * Z); for (let i = 0; i < 3; i++) { const yy = sy + (6 + i * 6) * Z, hw = (13 - i * 4.5) * Z; g.beginPath(); g.moveTo(sx + 15 * Z - hw, yy); g.lineTo(sx + 15 * Z + hw, yy); g.stroke(); } }
      else { const bright = r && r.bright ? r.bright() : 0; g.fillStyle = dark ? "#16222e" : "#ffffff"; g.strokeStyle = sel ? "#fb8c00" : (dark ? "#5c6f82" : "#90a4ae"); g.lineWidth = sel ? 2.5 : 1.2; roundRect(g, sx, sy, w, h, 6 * Z); g.fill(); g.stroke();
        if (d.cat === "Microcontrollers") { g.fillStyle = dark ? "#1b3a2a" : "#e8f5e9"; roundRect(g, sx + 1, sy + 1, w - 2, 14 * Z, 6 * Z); g.fill(); }
        symbol(g, p, d, sx, sy, w, h, Z, ink, r, bright, dark); }
      g.fillStyle = mut; g.font = fs(8.5); for (const [t, lx, ly, al] of labels) { g.textAlign = al; g.fillText(t, lx, ly); }
      g.fillStyle = ink; g.font = "600 " + fs(10); g.textAlign = "left"; if (d.sym !== "GND") g.fillText(p.ref, sx, sy - 4 * Z);
      if (d.pins.length > 2 || d.cat === "Microcontrollers") { g.font = fs(9); g.textAlign = "center"; g.fillStyle = mut; g.fillText(shortName(d), sx + w / 2, sy + 11 * Z); }
      if (r && r.readout && Z > 0.5) { let lines = []; try { lines = r.readout().filter(Boolean); } catch (e) { lines = []; } if (lines.length) { g.font = fs(8.5); g.textAlign = "left"; g.fillStyle = dark ? "#ffcc80" : "#bf360c"; lines.slice(0, sel ? 3 : 1).forEach((t, i) => g.fillText(String(t).slice(0, 56), sx, sy + h + (12 + 11 * i) * Z)); } } }
    const shortName = (d) => (d.name.length > 22 ? d.id : d.name);
    function roundRect(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
    function symbol(g, p, d, x, y, w, h, Z, ink, r, bright, dark) { const cx = x + w / 2, cy = y + h / 2; g.strokeStyle = ink; g.lineWidth = Math.max(1, 1.6 * Z); g.fillStyle = ink;
      const line = (pts) => { g.beginPath(); pts.forEach(([a, b], i) => (i ? g.lineTo(a, b) : g.moveTo(a, b))); g.stroke(); };
      const lab = (t) => { g.font = Math.max(7, 9 * Z) + "px system-ui"; g.textAlign = "center"; g.fillStyle = ink; g.fillText(t, cx, y + h - 4 * Z); };
      const val = (k) => (p.props[k] != null ? p.props[k] : (d.props.find((q) => q.k === k) || {}).def);
      switch (d.sym) {
        case "R": case "NTC": case "LDR": { const n = 6, a = x + 12 * Z, b = x + w - 12 * Z; const pts = [[x, cy], [a, cy]]; for (let i = 0; i < n; i++) pts.push([a + (b - a) * (i + 0.5) / n, cy + (i % 2 ? 5 : -5) * Z]); pts.push([b, cy], [x + w, cy]); line(pts); lab(d.sym === "R" ? String(val("R")) + "Ω" : d.sym); break; }
        case "C": case "CE": line([[x, cy], [cx - 3 * Z, cy]]); line([[cx + 3 * Z, cy], [x + w, cy]]); line([[cx - 3 * Z, cy - 9 * Z], [cx - 3 * Z, cy + 9 * Z]]); line([[cx + 3 * Z, cy - 9 * Z], [cx + 3 * Z, cy + 9 * Z]]); if (d.sym === "CE") { g.font = 9 * Z + "px system-ui"; g.fillText("+", cx - 10 * Z, cy - 6 * Z); } lab(String(val("C")) + "F"); break;
        case "LED": { const L = (r && r.draw && r.draw.color) || "#e53935"; if (bright > 0.02) { const gr = g.createRadialGradient(cx, cy, 2, cx, cy, 26 * Z); gr.addColorStop(0, L); gr.addColorStop(1, "rgba(0,0,0,0)"); g.globalAlpha = Math.min(1, bright); g.fillStyle = gr; g.beginPath(); g.arc(cx, cy, 26 * Z, 0, 7); g.fill(); g.globalAlpha = 1; }
          if (bright < 0) { g.fillStyle = "#555"; } else g.fillStyle = L; g.beginPath(); g.moveTo(cx - 6 * Z, cy - 7 * Z); g.lineTo(cx - 6 * Z, cy + 7 * Z); g.lineTo(cx + 6 * Z, cy); g.closePath(); g.fill(); line([[cx + 6 * Z, cy - 7 * Z], [cx + 6 * Z, cy + 7 * Z]]); line([[x, cy], [cx - 6 * Z, cy]]); line([[cx + 6 * Z, cy], [x + w, cy]]); if (bright < 0) lab("burned"); break; }
        case "BTN": case "SW": case "SPDT": { const on = d.sym === "BTN" ? !!S.pressed[p.ref] : !!(p.props.on || p.props.pos); line([[x, cy], [cx - 10 * Z, cy]]); line([[cx + 10 * Z, cy], [x + w, cy]]); g.beginPath(); g.arc(cx - 10 * Z, cy, 2 * Z, 0, 7); g.arc(cx + 10 * Z, cy, 2 * Z, 0, 7); g.fill(); line(on ? [[cx - 10 * Z, cy - 2 * Z], [cx + 10 * Z, cy - 2 * Z]] : [[cx - 10 * Z, cy], [cx + 8 * Z, cy - 9 * Z]]); if (d.sym === "BTN") line([[cx, cy - (on ? 2 : 6) * Z], [cx, cy - 12 * Z]]); lab(sim() ? (d.sym === "BTN" ? "hold to press" : "tap") : ""); break; }
        case "M": case "BLDC": case "STEP": case "SERVO": { const R = Math.min(w, h) * 0.32, ang = r && r.angle ? r.angle() : 0; g.beginPath(); g.arc(cx, cy, R, 0, 7); g.stroke(); g.font = "600 " + Math.max(7, 10 * Z) + "px system-ui"; g.textAlign = "center"; g.fillText(d.sym === "SERVO" ? "SRV" : d.sym === "STEP" ? "STP" : "M", cx, cy + 4 * Z);
          g.strokeStyle = "#fb8c00"; g.lineWidth = Math.max(1.5, 2.5 * Z); line([[cx, cy], [cx + R * 1.25 * Math.cos(ang), cy - R * 1.25 * Math.sin(ang)]]); break; }
        case "L": { const n = 4; for (let i = 0; i < n; i++) { g.beginPath(); g.arc(x + 14 * Z + (w - 28 * Z) * (i + 0.5) / n, cy, (w - 28 * Z) / n / 2, Math.PI, 0); g.stroke(); } line([[x, cy], [x + 14 * Z, cy]]); line([[x + w - 14 * Z, cy], [x + w, cy]]); break; }
        case "BUZZ": g.beginPath(); g.arc(cx, cy, 9 * Z, 0, 7); g.stroke(); lab("BUZZ"); break;
        default: if (d.pins.length === 2) { line([[x, cy], [x + w, cy]]); lab(d.id); } }
    }
    const sim = () => !!S.sim;

    /* ================================================================ pointer input */
    const pts = new Map(); let pinch = null;
    function hitPin(sx, sy) { const R = Math.max(9, 8 * V.z); for (const p of S.proj.parts.slice().reverse()) { const g = geo(p); for (let k = 0; k < g.pins.length; k++) { const [px, py] = toS(...pinPos(p, g, k)); if (Math.hypot(px - sx, py - sy) < R) return { ref: p.ref, pin: g.pins[k].name }; } } return null; }
    function hitPart(sx, sy) { const [wx, wy] = toW(sx, sy); for (const p of S.proj.parts.slice().reverse()) { const g = geo(p); if (wx >= p.xy[0] - 4 && wx <= p.xy[0] + g.w + 4 && wy >= p.xy[1] - 14 && wy <= p.xy[1] + g.h + 4) return p; } return null; }
    function hitWire(sx, sy) { for (const [n, L] of nets()) for (const q of L) { const [px, py] = toS(...q.xy); if (Math.hypot(px - sx, py - sy) < 14) return n; } return null; }
    cv.addEventListener("pointerdown", (e) => { cv.setPointerCapture(e.pointerId); const r = cv.getBoundingClientRect(), sx = e.clientX - r.left, sy = e.clientY - r.top; pts.set(e.pointerId, [sx, sy]);
      if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), z: V.z, c: toW((a[0] + b[0]) / 2, (a[1] + b[1]) / 2) }; S.drag = null; return; }
      const pin = hitPin(sx, sy);
      if (pin) { if (S.wire) { const A = S.wire; S.wire = null; if (A.ref !== pin.ref || A.pin !== pin.pin) { connect(A, pin); note(`Wired ${A.ref}.${A.pin} ↔ ${pin.ref}.${pin.pin} (net ${netOf(pin.ref, pin.pin)})`); } draw(); return; }
        S.wire = Object.assign({}, pin, { mx: sx, my: sy }); S.sel = { ref: pin.ref, pin: pin.pin }; renderSide(); note(`Now tap the pin to connect ${pin.ref}.${pin.pin} to (tap empty space to cancel)`); draw(); return; }
      const p = hitPart(sx, sy);
      if (p) { const r2 = S.sim && S.sim.parts[p.ref];
        if (r2 && r2.isBtn) { S.pressed[p.ref] = true; r2.press(true); S.drag = { ref: p.ref, btn: true }; draw(); return; }
        if (r2 && r2.tap && S.run) { r2.tap(); renderSide(); draw(); return; }
        S.sel = { ref: p.ref }; S.drag = { ref: p.ref, sx, sy, x0: p.xy[0], y0: p.xy[1], moved: false }; if (S.wire) S.wire = null; if (isMcu(p)) S.codeRef = p.ref; renderSide(); if (S.dock === "code") renderDock(); draw(); return; }
      if (S.wire) { S.wire = null; draw(); return; }
      const n = hitWire(sx, sy); S.sel = n ? { net: n } : null; renderSide();
      S.drag = { pan: true, sx, sy, vx: V.x, vy: V.y }; draw(); });
    cv.addEventListener("pointermove", (e) => { const r = cv.getBoundingClientRect(), sx = e.clientX - r.left, sy = e.clientY - r.top; if (pts.has(e.pointerId)) pts.set(e.pointerId, [sx, sy]);
      if (pinch && pts.size === 2) { const [a, b] = [...pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); V.z = Math.max(0.2, Math.min(3, pinch.z * d / pinch.d)); const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; V.x = pinch.c[0] - m[0] / V.z; V.y = pinch.c[1] - m[1] / V.z; draw(); return; }
      if (S.wire) { S.wire.mx = sx; S.wire.my = sy; draw(); }
      const D = S.drag; if (!D || D.btn) return;
      if (D.pan) { V.x = D.vx - (sx - D.sx) / V.z; V.y = D.vy - (sy - D.sy) / V.z; draw(); return; }
      const p = S.proj.parts.find((q) => q.ref === D.ref); if (!p) return; if (Math.hypot(sx - D.sx, sy - D.sy) > 4) D.moved = true;
      if (D.moved) { p.xy = [Math.round((D.x0 + (sx - D.sx) / V.z) / 10) * 10, Math.round((D.y0 + (sy - D.sy) / V.z) / 10) * 10]; draw(); } });
    const up = (e) => { pts.delete(e.pointerId); if (pts.size < 2) pinch = null; const D = S.drag; S.drag = null; if (!D) return;
      if (D.btn) { const r2 = S.sim && S.sim.parts[D.ref]; S.pressed[D.ref] = false; if (r2) r2.press(false); draw(); return; }
      if (D.moved) saveAuto(); };
    cv.addEventListener("pointerup", up); cv.addEventListener("pointercancel", up);
    cv.addEventListener("wheel", (e) => { e.preventDefault(); const r = cv.getBoundingClientRect(), sx = e.clientX - r.left, sy = e.clientY - r.top, w0 = toW(sx, sy); V.z = Math.max(0.2, Math.min(3, V.z * Math.exp(-e.deltaY * 0.0015))); V.x = w0[0] - sx / V.z; V.y = w0[1] - sy / V.z; draw(); }, { passive: false });
    const onKey = (e) => { if (!document.body.contains(root)) return; const tg = e.target && e.target.tagName; if (tg === "INPUT" || tg === "TEXTAREA" || tg === "SELECT") return;
      if ((e.key === "Delete" || e.key === "Backspace") && S.sel && S.sel.ref && !S.sel.pin) { delPart(S.sel.ref); e.preventDefault(); } else if (e.key === "Escape") { S.wire = null; S.sel = null; renderSide(); draw(); } else if (e.key === " ") { act("run"); e.preventDefault(); } };
    window.addEventListener("keydown", onKey);

    /* ================================================================ parts: add, delete */
    function addPart(type) { const d = LIB[type]; if (!d) return; const [cx, cy] = toW((cv.clientWidth || 600) / 2, (cv.clientHeight || 400) / 2), p = { ref: refOf(type), type, pins: type === "GND" ? { G: "GND" } : {}, props: {}, xy: [Math.round((cx - 40) / 10) * 10, Math.round((cy - 30) / 10) * 10] };
      for (const pr of d.props) p.props[pr.k] = pr.def; if (d.cat === "Microcontrollers") { const L = p.props.lang || MCU.BOARDS[type].langs[0]; p.props.code = X.template(type, L); S.codeRef = p.ref; }
      S.proj.parts.push(p); S.sel = { ref: p.ref }; if (window.innerWidth < 760) { S.showLib = false; root.classList.remove("ck-libon"); } changed(); note(`${p.ref} added: tap one of its pins, then the pin to connect it to`); }
    function delPart(ref) { S.proj.parts = S.proj.parts.filter((p) => p.ref !== ref); if (S.sel && S.sel.ref === ref) S.sel = null; if (S.codeRef === ref) S.codeRef = (S.proj.parts.find(isMcu) || {}).ref || null; changed(); }
    function dupPart(ref) { const p = S.proj.parts.find((q) => q.ref === ref); if (!p) return; const c = JSON.parse(JSON.stringify(p)); c.ref = refOf(p.type); c.pins = p.type === "GND" ? { G: "GND" } : {}; c.xy = [p.xy[0] + 40, p.xy[1] + 40]; S.proj.parts.push(c); S.sel = { ref: c.ref }; changed(); }

    /* ================================================================ library */
    function renderLib() { if (!S.showLib) { libEl.innerHTML = ""; return; } const cats = [...new Set(P.ORDER.map((k) => LIB[k].cat))];
      libEl.innerHTML = `<div class="ck-lhead"><input class="ck-q" type="search" placeholder="Search 150+ parts (e.g. mosfet, imu, 3.3 V)" value="${esc(S.q)}" aria-label="Search parts">
        <div class="rb-row"><select class="ck-cat" aria-label="Category"><option value="">All categories</option>${cats.map((c) => `<option ${S.cat === c ? "selected" : ""}>${esc(c)}</option>`).join("")}</select>
        <select class="ck-ph" aria-label="IC phase"><option value="">All phases</option>${[1, 2, 3, 4, 5, 6, 7].map((k) => `<option value="${k}" ${String(S.phase) === String(k) ? "selected" : ""}>Phase ${k}</option>`).join("")}</select></div></div><div class="ck-list"></div>
        <p class="ck-disc">Educational models. <b>Verified</b>: checked against datasheet curves and tests here; <b>Datasheet only</b>: built from the datasheet, not yet checked against measurements. Not for safety-critical design.</p>`;
      const list = libEl.querySelector(".ck-list"); const fill = () => { const q = S.q.trim().toLowerCase().split(/\s+/).filter(Boolean);
        const items = P.ORDER.filter((k) => { const d = LIB[k]; if (S.cat && d.cat !== S.cat) return false; if (S.phase && String(d.phase || "") !== String(S.phase)) return false; const hay = (d.id + " " + d.name + " " + d.cat + " " + (d.desc || "")).toLowerCase(); return q.every((w) => hay.includes(w)); });
        list.innerHTML = items.map((k) => { const d = LIB[k]; return `<div class="ck-item" data-k="${esc(k)}"><div><b>${esc(d.name)}</b><span class="ck-fid ${d.fid === "Verified" ? "v" : "d"}">${esc(d.fid)}</span></div><small>${esc(d.cat)}${d.phase ? " · phase " + d.phase : ""} · ${d.pins.length} pins</small><div class="rb-row"><button class="btn pri" data-add="${esc(k)}">Add</button><button class="btn" data-info="${esc(k)}">Pinout & ratings</button></div></div>`; }).join("") || `<p class="rb-tip">No part matches.</p>`;
        list.querySelectorAll("[data-add]").forEach((b) => (b.onclick = () => addPart(b.dataset.add))); list.querySelectorAll("[data-info]").forEach((b) => (b.onclick = () => partInfo(b.dataset.info))); };
      fill(); libEl.querySelector(".ck-q").oninput = (e) => { S.q = e.target.value; fill(); }; libEl.querySelector(".ck-cat").onchange = (e) => { S.cat = e.target.value; fill(); }; libEl.querySelector(".ck-ph").onchange = (e) => { S.phase = e.target.value; fill(); }; }
    function partInfo(k) { const d = LIB[k]; modal(`<h3>${esc(d.name)} <span class="ck-fid ${d.fid === "Verified" ? "v" : "d"}">${esc(d.fid)}</span></h3><p>${esc(d.desc || "")}</p>
      ${d.ds ? `<p><a href="${esc(d.ds)}" target="_blank" rel="noopener">Datasheet (manufacturer)</a></p>` : ""}
      <h4>Pinout (${d.pins.length})</h4><div class="ck-pins">${d.pins.map((p, i) => `<span><i>${i + 1}</i>${esc(p)}</span>`).join("")}</div>
      ${d.props.length ? `<h4>Settings</h4><table class="rb-mat">${d.props.filter((p) => !p.code).map((p) => `<tr><td style="text-align:left">${esc(p.label)}</td><td>${esc(p.def)} ${esc(p.unit || "")}</td><td style="text-align:left">${p.env ? "live" : ""}</td></tr>`).join("")}</table>` : ""}
      <div class="rb-row"><button class="btn pri" data-m="add">Add to circuit</button><button class="btn" data-m="close">Close</button></div>`, (b, close) => { if (b === "add") { addPart(k); close(); } else close(); }); }

    /* ================================================================ inspector */
    function renderSide() { if (!S.proj) return; const sel = S.sel; let h = "";
      if (!sel) { const n = S.proj.parts.length; h = `<h4>${esc(S.proj.name)}</h4><p class="rb-about">${n} part${n === 1 ? "" : "s"}. Open <b>＋ Parts</b> to add parts, tap a pin and then another pin to wire them, drag parts to move them. <b>Run</b> starts the simulation; buttons and switches work by tapping them.</p>
          <label class="rb-f">Circuit name<input data-n="name" value="${esc(S.proj.name)}" style="width:220px"></label>
          <div class="rb-row"><label class="rb-f">Ambient °C<input data-n="TA" value="${esc((S.proj.settings || {}).TA != null ? S.proj.settings.TA : 25)}"></label><label class="rb-f">Max time step<input data-n="dtMax" value="${esc((S.proj.settings || {}).dtMax || "1m")}"></label></div>
          <p class="rb-tip">Logic levels: 5 V boards (Uno) and 5 V TTL / CMOS parts, 3.3 V boards (Pico 2, ESP32-S3, STM32G431). The simulator warns when a 5 V signal reaches a pin that is not 5 V tolerant, when an input floats, when a part is driven past its rating.</p>`; }
      else if (sel.net) { const v = S.sim ? S.sim.netV(sel.net) : NaN, L = nets().get(sel.net) || []; h = `<h4>Net ${esc(sel.net)}</h4><p>${L.map((q) => esc(q.ref + "." + q.pin)).join(", ")}</p>${S.sim ? `<p>V = <b data-live="netv">${isFinite(v) ? v.toFixed(3) + " V" : "–"}</b></p>` : ""}
          <label class="rb-f">Rename the net<input data-rn="${esc(sel.net)}" value="${esc(sel.net)}"></label><div class="rb-row"><button class="btn" data-probe="${esc(sel.net)}">${S.probes.includes(sel.net) ? "Remove from scope" : "Show on the scope"}</button></div>`; }
      else { const p = S.proj.parts.find((q) => q.ref === sel.ref); if (!p) { S.sel = null; return renderSide(); } const d = LIB[p.type];
        h = `<h4>${esc(p.ref)} · ${esc(d.name)} <span class="ck-fid ${d.fid === "Verified" ? "v" : "d"}">${esc(d.fid)}</span></h4><p class="rb-about">${esc(d.desc || "")}${d.ds ? ` <a href="${esc(d.ds)}" target="_blank" rel="noopener">Datasheet</a>` : ""}</p>
          <div class="ck-ro" data-live="ro"></div>
          <div class="rb-row">${d.cat === "Microcontrollers" ? `<button class="btn pri" data-x="code">Edit the program</button>` : ""}${S.sim && S.sim.parts[p.ref] && S.sim.parts[p.ref].isBtn ? `<button class="btn" data-hold="1">Hold to press</button>` : ""}${S.sim && S.sim.parts[p.ref] && S.sim.parts[p.ref].turn ? `<button class="btn" data-turn="-1">⟲ turn</button><button class="btn" data-turn="1">⟳ turn</button>` : ""}
            <button class="btn" data-x="dup">Duplicate</button><button class="btn" data-x="del">Delete</button></div>
          <label class="rb-f">Reference<input data-ref="1" value="${esc(p.ref)}"></label>`;
        for (const pr of d.props) { if (pr.code || pr.k === "code") continue; const v = p.props[pr.k] != null ? p.props[pr.k] : pr.def, live = pr.env ? ` <i class="ck-live">live</i>` : "";
          if (pr.bool) h += `<label class="ck-chk"><input type="checkbox" data-pk="${esc(pr.k)}" ${v === true || v === "true" ? "checked" : ""}> ${esc(pr.label)}${live}</label>`;
          else if (pr.opts) h += `<label class="rb-f">${esc(pr.label)}${live}<select data-pk="${esc(pr.k)}">${pr.opts.map((x) => `<option value="${esc(x)}" ${String(v) === String(x) ? "selected" : ""}>${esc(pr.k === "lang" ? LANG[x] || x : x)}</option>`).join("")}</select></label>`;
          else if (pr.env && pr.min != null && pr.max != null) h += `<div class="rb-sl"><span>${esc(pr.label)}</span><input type="range" data-pk="${esc(pr.k)}" min="${pr.min}" max="${pr.max}" step="${pr.step || (pr.max - pr.min) / 200}" value="${esc(parseFloat(v) || 0)}"><span data-pv="${esc(pr.k)}">${esc(v)} ${esc(pr.unit || "")}</span></div>`;
          else h += `<label class="rb-f">${esc(pr.label)}${pr.unit ? " (" + esc(pr.unit) + ")" : ""}${live}<input data-pk="${esc(pr.k)}" value="${esc(v)}" style="width:${pr.k === "send" ? 220 : 110}px"></label>`; }
        h += `<h4>Pins</h4><table class="rb-mat ck-pt"><tr><th>Pin</th><th>Net</th><th>V</th><th></th></tr>${d.pins.map((pn) => { const n = p.pins[pn] || ""; return `<tr><td style="text-align:left">${esc(pn)}</td><td><input data-net="${esc(pn)}" value="${esc(n)}" placeholder="–" aria-label="net of ${esc(pn)}"></td><td data-pinv="${esc(pn)}">–</td><td>${n ? `<button class="ck-mini" data-probe="${esc(n)}" title="scope">${S.probes.includes(n) ? "◉" : "○"}</button><button class="ck-mini" data-unwire="${esc(pn)}" title="disconnect">✕</button>` : ""}</td></tr>`; }).join("")}</table>
          <p class="rb-tip">Type a net name to connect pins by name (pins with the same net name are wired together; GND is ground).</p>`; }
      side.innerHTML = h; liveUi();
      side.querySelectorAll("[data-n]").forEach((i) => (i.onchange = () => { const k = i.dataset.n; if (k === "name") S.proj.name = i.value; else { S.proj.settings = S.proj.settings || {}; S.proj.settings[k] = i.value; changed(); } saveAuto(); }));
      side.querySelectorAll("[data-rn]").forEach((i) => (i.onchange = () => { const v = i.value.trim().replace(/\s+/g, "_"); if (v && v !== i.dataset.rn) { rename(i.dataset.rn, v); S.sel = { net: v }; changed(); } }));
      side.querySelectorAll("[data-probe]").forEach((b) => (b.onclick = () => { const n = b.dataset.probe; S.probes = S.probes.includes(n) ? S.probes.filter((x) => x !== n) : S.probes.concat([n]).slice(-6); S.proj.probes = S.probes.slice(); if (S.sim) X.trace(S.sim, S.probes.filter((q) => S.sim.netNode.has(q)), 40000); renderSide(); if (S.dock === "scope" || S.dock === "logic") renderDock(); }));
      const p = sel && sel.ref ? S.proj.parts.find((q) => q.ref === sel.ref) : null; if (!p) return; const d = LIB[p.type];
      side.querySelectorAll("[data-x]").forEach((b) => (b.onclick = () => { const x = b.dataset.x; if (x === "del") delPart(p.ref); else if (x === "dup") dupPart(p.ref); else if (x === "code") { S.codeRef = p.ref; S.dock = "code"; renderDock(); } }));
      side.querySelectorAll("[data-hold]").forEach((b) => { const r2 = () => S.sim && S.sim.parts[p.ref]; b.onpointerdown = () => { if (r2()) { r2().press(true); S.pressed[p.ref] = true; draw(); } }; b.onpointerup = b.onpointerleave = () => { if (r2() && S.pressed[p.ref]) { r2().press(false); S.pressed[p.ref] = false; draw(); } }; });
      side.querySelectorAll("[data-turn]").forEach((b) => (b.onclick = () => { const r2 = S.sim && S.sim.parts[p.ref]; if (r2 && r2.turn) r2.turn(+b.dataset.turn); }));
      const refI = side.querySelector("[data-ref]"); if (refI) refI.onchange = () => { const v = refI.value.trim().replace(/\s+/g, ""); if (!v || S.proj.parts.some((q) => q.ref === v)) { refI.value = p.ref; return; } if (S.codeRef === p.ref) S.codeRef = v; p.ref = v; S.sel = { ref: v }; changed(); };
      side.querySelectorAll("[data-pk]").forEach((i) => { const k = i.dataset.pk, pr = d.props.find((q) => q.k === k);
        const apply = (fin) => { const v = i.type === "checkbox" ? i.checked : i.value; p.props[k] = v; const lbl = side.querySelector(`[data-pv="${k}"]`); if (lbl) lbl.textContent = v + " " + (pr.unit || "");
          if (k === "lang" && d.cat === "Microcontrollers" && (!p.props.code || confirm("Load the starter program for " + (LANG[v] || v) + "? (Cancel keeps your code)"))) p.props.code = X.template(p.type, v);
          if (pr.env && S.sim) { const r2 = S.sim.parts[p.ref]; if (r2 && r2.env) r2.env(); S.sim.dirty = true; draw(); saveAuto(); } else if (fin) changed(); };
        if (i.type === "range") { i.oninput = () => apply(false); i.onchange = () => apply(!pr.env); } else i.onchange = () => apply(true); });
      side.querySelectorAll("[data-net]").forEach((i) => (i.onchange = () => { const v = i.value.trim().replace(/\s+/g, "_"); if (v) p.pins[i.dataset.net] = v; else delete p.pins[i.dataset.net]; changed(); }));
      side.querySelectorAll("[data-unwire]").forEach((b) => (b.onclick = () => disconnect(p.ref, b.dataset.unwire))); }
    function liveUi() { if (!S.proj) return; const sim = S.sim, sel = S.sel;
      if (sel && sel.ref) { const p = S.proj.parts.find((q) => q.ref === sel.ref), r = sim && sim.parts[sel.ref], ro = side.querySelector('[data-live="ro"]');
        if (ro) { let L = []; try { L = r && r.readout ? r.readout() : []; } catch (e) { L = []; } ro.innerHTML = sim ? (L.length ? L.filter(Boolean).map((t) => `<div>${esc(t)}</div>`).join("") : "<div>–</div>") : `<div class="rb-tip">Run to see live values.</div>`; }
        if (p) side.querySelectorAll("[data-pinv]").forEach((td) => { const n = p.pins[td.dataset.pinv]; const v = sim && n ? sim.netV(n) : NaN; td.textContent = isFinite(v) ? v.toFixed(2) : "–"; }); }
      if (sel && sel.net) { const b = side.querySelector('[data-live="netv"]'); if (b && sim) { const v = sim.netV(sel.net); b.textContent = isFinite(v) ? v.toFixed(3) + " V" : "–"; } }
      if (S.dock === "serial") updSerial(); else if (S.dock === "scope") drawScope(); else if (S.dock === "logic") drawLogic(); else if (S.dock === "warn") renderWarn();
      const nw = sim ? [...sim.warnings.values()].filter((w) => w.level !== "info" && sim.t - w.t1 < 0.25).length : 0; const tb = root.querySelector('[data-d="warn"]'); if (tb) tb.innerHTML = "Warnings" + (nw ? ` <span class="ck-badge">${nw}</span>` : "");
      const lb = root.querySelector('[data-d="code"]'); if (lb) lb.innerHTML = "Code" + (S.sim && S.codeRef && S.sim.parts[S.codeRef] && S.sim.parts[S.codeRef].mcu && S.sim.parts[S.codeRef].mcu.err ? ' <span class="ck-badge">!</span>' : ""); }

    /* ================================================================ dock */
    function renderDock() { root.querySelectorAll("[data-d]").forEach((b) => b.classList.toggle("on", b.dataset.d === S.dock)); const k = S.dock;
      if (k === "code") renderCode(); else if (k === "serial") renderSerial(); else if (k === "scope") renderScope(); else if (k === "logic") renderLogic(); else if (k === "warn") renderWarn(); else if (k === "lab") renderLab(); liveUi(); }
    function renderCode() { const boards = S.proj.parts.filter(isMcu); if (!boards.length) { dbody.innerHTML = `<p class="rb-tip">No microcontroller in this circuit. Add a Raspberry Pi Pico 2, ESP32-S3, STM32G431 Nucleo or Arduino Uno from the parts library (category Microcontrollers).</p>`; return; }
      if (!boards.some((b) => b.ref === S.codeRef)) S.codeRef = boards[0].ref; const p = boards.find((b) => b.ref === S.codeRef), bd = MCU.BOARDS[p.type], lang = p.props.lang || bd.langs[0];
      dbody.innerHTML = `<div class="rb-row ck-crow">${boards.length > 1 ? `<select data-cb aria-label="Board">${boards.map((b) => `<option value="${esc(b.ref)}" ${b.ref === p.ref ? "selected" : ""}>${esc(b.ref)} · ${esc(LIB[b.type].name)}</option>`).join("")}</select>` : `<b>${esc(p.ref)} · ${esc(LIB[p.type].name)}</b>`}
          <select data-cl aria-label="Language">${bd.langs.map((l) => `<option value="${l}" ${l === lang ? "selected" : ""}>${LANG[l]}</option>`).join("")}</select>
          <button class="btn" data-c="check">Check</button><button class="btn pri" data-c="upload">Upload & run</button><button class="btn" data-c="tpl">Starter program</button><span class="ck-cmsg"></span></div>
        <div class="ck-ed"><pre class="ck-ln" aria-hidden="true"></pre><textarea class="ck-code" spellcheck="false" autocapitalize="off" autocomplete="off" aria-label="Program"></textarea></div>`;
      const ta = dbody.querySelector(".ck-code"), ln = dbody.querySelector(".ck-ln"), msg = dbody.querySelector(".ck-cmsg"); ta.value = p.props.code || "";
      const lines = () => { const n = ta.value.split("\n").length; ln.textContent = Array.from({ length: n }, (_, i) => i + 1).join("\n"); ln.scrollTop = ta.scrollTop; }; lines();
      ta.oninput = () => { p.props.code = ta.value; lines(); if (S.sim) { S.uploaded = false; msg.textContent = "edited: Upload to run the new program"; } saveAuto(); }; ta.onscroll = () => (ln.scrollTop = ta.scrollTop);
      ta.onkeydown = (e) => { if (e.key === "Tab") { e.preventDefault(); const s = ta.selectionStart, en = ta.selectionEnd, ind = lang === "py" ? "    " : "  "; ta.setRangeText(ind, s, en, "end"); ta.oninput(); } };
      const sb = dbody.querySelector("[data-cb]"); if (sb) sb.onchange = () => { S.codeRef = sb.value; renderCode(); };
      dbody.querySelector("[data-cl]").onchange = (e) => { const l = e.target.value; p.props.lang = l; if (confirm("Load the starter program for " + LANG[l] + "? (Cancel keeps your code)")) p.props.code = X.template(p.type, l); changed(); renderCode(); };
      dbody.querySelector('[data-c="tpl"]').onclick = () => { if (confirm("Replace the program with the starter program?")) { p.props.code = X.template(p.type, lang); changed(); renderCode(); } };
      dbody.querySelector('[data-c="check"]').onclick = () => { const r = check(p); msg.textContent = r.ok ? "✓ compiles" : r.msg; msg.className = "ck-cmsg " + (r.ok ? "ok" : "bad"); if (!r.ok && r.line) gotoLine(ta, r.line); };
      dbody.querySelector('[data-c="upload"]').onclick = () => { const r = check(p); if (!r.ok) { msg.textContent = r.msg; msg.className = "ck-cmsg bad"; if (r.line) gotoLine(ta, r.line); return; } msg.textContent = "uploaded · running"; msg.className = "ck-cmsg ok"; stop(); S.sim = null; start(); }; }
    function check(p) { const bd = MCU.BOARDS[p.type], lang = p.props.lang || bd.langs[0], L = lang === "py" ? FS.MPy : FS.CPP; if (!L) return { ok: false, msg: "language runtime not loaded" };
      try { L.compile(p.props.code || "", { board: p.type, bd, lang }); return { ok: true }; } catch (e) { const m = String(e.pyMsg || e.message || e); const ln = /line (\d+)/.exec(m); return { ok: false, msg: m.split("\n").filter(Boolean).slice(-2).join(" · ").slice(0, 200), line: ln ? +ln[1] : null }; } }
    function gotoLine(ta, n) { const L = ta.value.split("\n"); let pos = 0; for (let i = 0; i < n - 1 && i < L.length; i++) pos += L[i].length + 1; ta.focus(); ta.setSelectionRange(pos, pos + (L[n - 1] || "").length); ta.scrollTop = Math.max(0, (n - 4) * 17); }
    function serialSources() { const out = []; if (!S.sim) return out; for (const [ref, r] of Object.entries(S.sim.parts)) { if (r.mcu) out.push({ ref, kind: "mcu", text: () => r.mcu.lines.join("\n") + (r.mcu.out ? "\n" + r.mcu.out : "") + (r.mcu.err ? "\n" + r.mcu.err : ""), send: r.serialSend }); else if (r.terminal) out.push({ ref, kind: "term", text: () => { const t = r.terminal(); return Array.isArray(t) ? t.join("") : String(t); }, send: r.serialSend }); } return out; }
    function renderSerial() { const src = serialSources(); if (!S.sim) { dbody.innerHTML = `<p class="rb-tip">Run the circuit: each board's USB serial output (print / Serial.print / printf) and each USB-serial adapter's PC terminal appear here.</p>`; return; }
      if (!src.length) { dbody.innerHTML = `<p class="rb-tip">Nothing in this circuit prints.</p>`; return; }
      dbody.innerHTML = `<div class="ck-sers">${src.map((s, i) => `<div class="ck-ser"><div class="rb-row"><b>${esc(s.ref)}</b> <small>${s.kind === "term" ? "PC terminal" : "USB serial"}</small><button class="ck-mini" data-clr="${i}">clear</button></div><pre class="ck-out" data-o="${i}"></pre>${s.send ? `<div class="rb-row"><input data-in="${i}" placeholder="type and press Enter" style="flex:1;min-width:120px"><button class="btn" data-snd="${i}">Send</button></div>` : ""}</div>`).join("")}</div>`;
      src.forEach((s, i) => { const inp = dbody.querySelector(`[data-in="${i}"]`), go = () => { if (!inp.value) return; s.send(inp.value + "\n"); inp.value = ""; }; if (inp) { inp.onkeydown = (e) => { if (e.key === "Enter") go(); }; dbody.querySelector(`[data-snd="${i}"]`).onclick = go; }
        dbody.querySelector(`[data-clr="${i}"]`).onclick = () => { const r = S.sim.parts[s.ref]; if (r.mcu) { r.mcu.lines.length = 0; r.mcu.out = ""; } updSerial(); }; }); updSerial(); }
    function updSerial() { const src = serialSources(); src.forEach((s, i) => { const pre = dbody.querySelector(`[data-o="${i}"]`); if (!pre) return; const t = s.text().split("\n").slice(-400).join("\n"); if (pre.textContent !== t) { const atEnd = pre.scrollTop + pre.clientHeight >= pre.scrollHeight - 30; pre.textContent = t; if (atEnd) pre.scrollTop = pre.scrollHeight; } }); }
    const WINS = [[1e-4, "100 µs"], [1e-3, "1 ms"], [5e-3, "5 ms"], [0.02, "20 ms"], [0.1, "100 ms"], [0.5, "0.5 s"], [2, "2 s"], [10, "10 s"]];
    function probeOpts() { const all = [...nets().keys()].sort(); return `<select data-addp aria-label="Add a net"><option value="">+ add a net…</option>${all.filter((n) => !S.probes.includes(n)).map((n) => `<option>${esc(n)}</option>`).join("")}</select>`; }
    function renderScope() { dbody.innerHTML = `<div class="rb-row">${probeOpts()}<label class="rb-f" style="flex-direction:row;align-items:center;gap:6px">Window<select data-win>${WINS.map(([v, t]) => `<option value="${v}" ${S.win === v ? "selected" : ""}>${t}</option>`).join("")}</select></label>
        ${S.probes.map((n, i) => `<span class="ck-chip" style="border-color:${COL[i]}">${esc(n)} <button class="ck-mini" data-rmp="${esc(n)}">✕</button></span>`).join("")}<button class="btn" data-csv>CSV</button></div>
        <canvas class="ck-scope"></canvas><table class="rb-mat ck-meas"></table>${!S.probes.length ? `<p class="rb-tip">Add a net, or tap ○ next to a pin in the inspector. Tip: slow the speed (1/100 ×) to watch fast signals.</p>` : ""}`; wireProbeUi(); dbody.querySelector("[data-win]").onchange = (e) => { S.win = +e.target.value; drawScope(); }; dbody.querySelector("[data-csv]").onclick = () => csvScope(); drawScope(); }
    function wireProbeUi() { const a = dbody.querySelector("[data-addp]"); if (a) a.onchange = () => { if (!a.value) return; S.probes = S.probes.concat([a.value]).slice(-6); S.proj.probes = S.probes.slice(); if (S.sim) X.trace(S.sim, S.probes.filter((q) => S.sim.netNode.has(q)), 40000); renderDock(); };
      dbody.querySelectorAll("[data-rmp]").forEach((b) => (b.onclick = () => { S.probes = S.probes.filter((x) => x !== b.dataset.rmp); S.proj.probes = S.probes.slice(); renderDock(); })); }
    function traceWin(n) { const tr = S.sim && S.sim.trace && S.sim.trace[n]; if (!tr || !tr.t.length) return null; const t1 = S.sim.t, t0 = t1 - S.win; let i0 = 0; while (i0 < tr.t.length - 1 && tr.t[i0] < t0) i0++; return { t: tr.t.slice(Math.max(0, i0 - 1)), v: tr.v.slice(Math.max(0, i0 - 1)), t0, t1 }; }
    function meas(w) { if (!w || w.t.length < 2) return null; let mn = Infinity, mx = -Infinity, area = 0, hi = 0; for (let i = 0; i < w.v.length; i++) { mn = Math.min(mn, w.v[i]); mx = Math.max(mx, w.v[i]); }
      const th = (mn + mx) / 2, up = []; for (let i = 1; i < w.t.length; i++) { const dt = w.t[i] - w.t[i - 1]; area += w.v[i - 1] * dt; if (w.v[i - 1] > th) hi += dt; if (w.v[i - 1] < th && w.v[i] >= th) up.push(w.t[i]); }
      const T = w.t[w.t.length - 1] - w.t[0], f = mx - mn > 0.2 && up.length > 2 ? (up.length - 1) / (up[up.length - 1] - up[0]) : 0; return { mn, mx, avg: T > 0 ? area / T : w.v[0], f, duty: T > 0 && f ? hi / T : NaN, now: w.v[w.v.length - 1] }; }
    function drawScope() { const c = dbody.querySelector(".ck-scope"); if (!c) return; const W = c.clientWidth || 400, H = c.clientHeight || 160, dpr = Math.min(2, window.devicePixelRatio || 1); if (c.width !== Math.round(W * dpr)) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); }
      const g = c.getContext("2d"), dark = document.body.classList.contains("dark"); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.fillStyle = dark ? "#0a1118" : "#0f1b24"; g.fillRect(0, 0, W, H);
      const ws = S.probes.map(traceWin); let y0 = 0, y1 = 0.5; for (const w of ws) if (w) for (const v of w.v) { y0 = Math.min(y0, v); y1 = Math.max(y1, v); } y1 += (y1 - y0) * 0.08;
      const L = 40, B = 18, X0 = ws.find(Boolean), t0 = X0 ? X0.t0 : 0, t1 = X0 ? X0.t1 : S.win, X1 = (t) => L + (t - t0) / (t1 - t0) * (W - L - 6), Y = (v) => H - B - (v - y0) / (y1 - y0 || 1) * (H - B - 8);
      g.strokeStyle = "#22394a"; g.fillStyle = "#8fb3c9"; g.font = "10px system-ui"; g.lineWidth = 1; for (let k = 0; k <= 4; k++) { const v = y0 + (y1 - y0) * k / 4, y = Y(v); g.beginPath(); g.moveTo(L, y); g.lineTo(W - 6, y); g.stroke(); g.textAlign = "right"; g.fillText(v.toFixed(2), L - 4, y + 3); }
      for (let k = 0; k <= 5; k++) { const x = L + (W - L - 6) * k / 5; g.beginPath(); g.moveTo(x, 6); g.lineTo(x, H - B); g.stroke(); g.textAlign = "center"; g.fillText(fmtSI((t1 - t0) * k / 5 - (t1 - t0), "s"), x, H - 5); }
      ws.forEach((w, i) => { if (!w) return; g.strokeStyle = COL[i]; g.lineWidth = 1.6; g.beginPath(); for (let k = 0; k < w.t.length; k++) { const x = X1(Math.max(t0, w.t[k])), y = Y(w.v[k]); if (k) { g.lineTo(x, Y(w.v[k - 1])); g.lineTo(x, y); } else g.moveTo(x, y); } g.stroke(); });
      const tb = dbody.querySelector(".ck-meas"); if (tb) tb.innerHTML = S.probes.length ? `<tr><th>net</th><th>now</th><th>min</th><th>max</th><th>mean</th><th>freq</th><th>duty</th></tr>` + S.probes.map((n, i) => { const m = meas(ws[i]); return `<tr><td style="text-align:left;color:${COL[i]}">${esc(n)}</td>${m ? `<td>${m.now.toFixed(3)}</td><td>${m.mn.toFixed(3)}</td><td>${m.mx.toFixed(3)}</td><td>${m.avg.toFixed(3)}</td><td>${m.f ? fmtSI(m.f, "Hz") : "–"}</td><td>${isFinite(m.duty) ? (m.duty * 100).toFixed(1) + " %" : "–"}</td>` : `<td colspan="6">${S.sim ? "no data in the window" : "run to measure"}</td>`}</tr>`; }).join("") : ""; }
    function renderLogic() { dbody.innerHTML = `<div class="rb-row">${probeOpts()}<label class="rb-f" style="flex-direction:row;align-items:center;gap:6px">Window<select data-win>${WINS.map(([v, t]) => `<option value="${v}" ${S.win === v ? "selected" : ""}>${t}</option>`).join("")}</select></label><select data-bf aria-label="Bus filter"><option value="">all buses</option>${["I2C", "SPI", "UART", "CAN", "1-Wire", "RS-485"].map((b) => `<option ${S.busF === b ? "selected" : ""}>${b}</option>`).join("")}</select><button class="btn" data-csvb>Bus log CSV</button></div>
        <canvas class="ck-la"></canvas><div class="ck-bus"></div>`; wireProbeUi(); dbody.querySelector("[data-win]").onchange = (e) => { S.win = +e.target.value; drawLogic(); }; dbody.querySelector("[data-bf]").onchange = (e) => { S.busF = e.target.value; drawLogic(); }; dbody.querySelector("[data-csvb]").onclick = () => csvBus(); drawLogic(); }
    function drawLogic() { const c = dbody.querySelector(".ck-la"); if (!c) return; const n = Math.max(1, S.probes.length), W = c.clientWidth || 400, H = Math.max(60, n * 30 + 20), dpr = Math.min(2, window.devicePixelRatio || 1); c.style.height = H + "px"; if (c.width !== Math.round(W * dpr) || c.height !== Math.round(H * dpr)) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); }
      const g = c.getContext("2d"), dark = document.body.classList.contains("dark"); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.fillStyle = dark ? "#0a1118" : "#10161c"; g.fillRect(0, 0, W, H); g.font = "11px system-ui";
      const L = 70; S.probes.forEach((nn, i) => { const w = traceWin(nn), yb = 12 + i * 30 + 22, yt = yb - 16; g.fillStyle = COL[i]; g.textAlign = "left"; g.fillText(nn.slice(0, 10), 4, yb - 4); if (!w) return; let mx = 0; for (const v of w.v) mx = Math.max(mx, v); const th = Math.max(0.8, mx / 2), X1 = (t) => L + (t - w.t0) / (w.t1 - w.t0) * (W - L - 6);
        g.strokeStyle = COL[i]; g.lineWidth = 1.5; g.beginPath(); let last = null; for (let k = 0; k < w.t.length; k++) { const hi = w.v[k] > th, x = X1(Math.max(w.t0, w.t[k])), y = hi ? yt : yb; if (last == null) g.moveTo(x, y); else if (hi !== last) { g.lineTo(x, last ? yt : yb); g.lineTo(x, y); } last = hi; } g.lineTo(W - 6, last ? yt : yb); g.stroke(); });
      if (!S.probes.length) { g.fillStyle = "#8fb3c9"; g.fillText("Add nets to see their logic levels (threshold: half the signal's high level).", 10, 30); }
      const box = dbody.querySelector(".ck-bus"); if (!box) return; const log = S.sim ? S.sim.busLog.filter((e) => !S.busF || e.bus === S.busF).slice(-150).reverse() : [];
      const html = log.length ? `<table class="rb-mat ck-bt"><tr><th>t</th><th>bus</th><th>from</th><th>to</th><th>transfer</th></tr>${log.map((e) => `<tr class="${e.err ? "bad" : ""}"><td>${fmtSI(e.t, "s")}</td><td>${esc(e.bus)}</td><td>${esc(e.who || "")}</td><td>${esc(e.dev || "")}</td><td style="text-align:left">${esc(e.text || e.err || "")}${e.err ? " · " + esc(e.err) : ""}</td></tr>`).join("")}</table>` : `<p class="rb-tip">${S.sim ? "No bus traffic yet." : "Run: every I2C, SPI, UART, CAN, 1-Wire and RS-485 transfer is decoded here (address, bytes, ACK / NACK and why)."}</p>`;
      if (box.__h !== html) { box.innerHTML = html; box.__h = html; } }
    function renderWarn() { const sim = S.sim; if (!sim) { dbody.innerHTML = `<p class="rb-tip">Run the circuit: shorts, over-voltage, over-current, overheating (T_J = T_A + P_D·θ_JA), floating inputs, wrong logic levels and bus errors are reported here.</p>`; return; }
      const W = [...sim.warnings.values()].sort((a, b) => ({ danger: 0, warn: 1, info: 2 }[a.level] - { danger: 0, warn: 1, info: 2 }[b.level]) || b.t1 - a.t1);
      const html = W.length ? `<div class="ck-wl">${W.map((w) => { const act = sim.t - w.t1 < 0.25; return `<div class="ck-w ${w.level}${act ? "" : " old"}" data-wp="${esc(w.part || "")}"><b>${w.level === "danger" ? "⚠ damage" : w.level === "warn" ? "⚠" : "ℹ"}</b> ${esc(w.text)} <small>${act ? "now" : "at " + fmtSI(w.t0, "s") + (w.n > 1 ? "…" + fmtSI(w.t1, "s") : "")}</small></div>`; }).join("")}</div>` : `<p class="rb-tip">✓ No warnings.</p>`;
      if (dbody.__wh !== html || !dbody.querySelector(".ck-wl,.rb-tip")) { dbody.innerHTML = html; dbody.__wh = html; dbody.querySelectorAll("[data-wp]").forEach((d) => (d.onclick = () => { if (d.dataset.wp) { S.sel = { ref: d.dataset.wp }; renderSide(); draw(); } })); } }

    /* ================================================================ guided labs */
    const labDone = (id) => !!(LS.get("fsm.circlabs", {})[id]);
    function openLab(l) { S.lab = Object.assign({}, l, { demoOn: false }); load(X.project(l.ex)); S.dock = "lab"; renderDock(); }
    function renderLab() { const l = S.lab; if (!l) { dbody.innerHTML = `<p class="rb-tip">Guided labs build a circuit step by step and check it while it runs.</p><div class="ck-labs">${X.labs.map((q) => `<button class="btn" data-lab="${esc(q.id)}">${esc(q.title)}${labDone(q.id) ? " ✓" : ""}</button>`).join("")}</div>`;
        dbody.querySelectorAll("[data-lab]").forEach((b) => (b.onclick = () => openLab(X.labs.find((q) => q.id === b.dataset.lab)))); return; }
      const res = S.labRes || []; dbody.innerHTML = `<div class="ck-lab"><h4>${esc(l.title)}</h4><p><b>Goal:</b> ${esc(l.goal)}</p><ol>${l.steps.map((s) => `<li>${esc(s)}</li>`).join("")}</ol>
        <h4>Checks</h4><ul class="ck-checks">${l.checks.map((c, i) => `<li class="${res[i] === true ? "ok" : res[i] === false ? "bad" : ""}">${res[i] === true ? "✓" : res[i] === false ? "✗" : "○"} ${esc(c.text)}</li>`).join("")}</ul>
        <div class="rb-row"><button class="btn pri" data-l="check">Check my circuit</button>${l.demo ? `<button class="btn" data-l="demo">Show me</button>` : ""}<button class="btn" data-l="restart">Start the lab again</button><button class="btn" data-l="list">All labs</button></div><p class="rb-tip">The checks look at the running simulation: run it for at least ${fmtSI(l.T, "s")} first.</p></div>`;
      dbody.querySelector('[data-l="check"]').onclick = () => { if (!S.sim || S.sim.t < l.T * 0.9) { note(`Run the circuit for at least ${fmtSI(l.T, "s")} of simulated time first.`, 3500); if (!S.run) start(); return; } const h = X.helper(S.sim); S.labRes = l.checks.map((c) => { try { return !!c.fn(h); } catch (e) { return false; } });
        if (S.labRes.every(Boolean)) { const d = LS.get("fsm.circlabs", {}); d[l.id] = Date.now(); LS.set("fsm.circlabs", d); note("All checks pass: lab complete ✓", 4000); } renderLab(); };
      const dm = dbody.querySelector('[data-l="demo"]'); if (dm) dm.onclick = () => { S.lab.demoOn = true; stop(); S.sim = null; start(); note("Running with the inputs pressed for you", 3000); };
      dbody.querySelector('[data-l="restart"]').onclick = () => openLab(X.labs.find((q) => q.id === l.id)); dbody.querySelector('[data-l="list"]').onclick = () => { S.lab = null; renderLab(); }; }

    /* ================================================================ files */
    const KEY = "fsm.circuits";
    function saveAuto() { if (S.proj) LS.set("fsm.circuit.auto", S.proj); }
    function saveAs() { modal(`<h3>Save in this device</h3><label class="rb-f">Name<input class="ck-sname" value="${esc(S.proj.name || "My circuit")}" style="width:260px"></label><div class="rb-row"><button class="btn pri" data-m="save">Save</button><button class="btn" data-m="close">Cancel</button></div>`,
      (b, close) => { if (b === "save") { const v = root.querySelector(".ck-sname").value.trim(); if (v) saveNamed(v); } close(); }); setTimeout(() => { const i = root.querySelector(".ck-sname"); if (i) { i.focus(); i.select(); i.onkeydown = (e) => { if (e.key === "Enter") root.querySelector('.ck-mbox [data-m="save"]').click(); }; } }, 30); }
    function saveNamed(name) { S.proj.name = name; const L = LS.get(KEY, []).filter((x) => x.name !== name); L.unshift({ name, t: Date.now(), proj: S.proj }); LS.set(KEY, L.slice(0, 60)); note("Saved “" + name + "” in this device"); renderSide(); }
    function openSaved() { const L = LS.get(KEY, []); if (!L.length) { note("Nothing saved yet"); return; } modal(`<h3>Saved circuits</h3><div class="ck-saved">${L.map((x, i) => `<div class="rb-row"><button class="btn" data-m="o${i}">${esc(x.name)}</button><small>${new Date(x.t).toLocaleString()}</small><button class="ck-mini" data-m="d${i}">delete</button></div>`).join("")}</div><div class="rb-row"><button class="btn" data-m="close">Close</button></div>`,
      (b, close) => { if (b === "close") return close(); const i = +b.slice(1); if (b[0] === "o") { S.lab = null; load(L[i].proj); close(); } else if (b[0] === "d" && confirm("Delete “" + L[i].name + "”?")) { L.splice(i, 1); LS.set(KEY, L); close(); openSaved(); } }); }
    const fname = (t, ext) => (t || "circuit").replace(/[^\w\- ]+/g, "").trim().replace(/ +/g, "_").slice(0, 48) + ext;
    async function shareText(name, text, mime) { Lab.lastShared = { name, text }; const Pn = window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform() && window.Capacitor.Plugins;
      try { if (Pn && Pn.Filesystem && Pn.Share) { const w = await Pn.Filesystem.writeFile({ path: name, data: text, directory: "CACHE", encoding: "utf8" }); await Pn.Share.share({ title: name, files: [w.uri], dialogTitle: "Share" }); return; } } catch (e) { /* fall back to a download */ }
      const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type: mime || "application/json" })); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); note("Saved as " + name); }
    function exportFile() { S.proj.probes = S.probes.slice(); shareText(fname(S.proj.name, ".fscircuit.json"), JSON.stringify(Object.assign({}, S.proj, { format: "fluidsim2d-circuit", version: 1 }), null, 1)); }
    function importFile() { const inp = document.createElement("input"); inp.type = "file"; inp.accept = ".json,application/json"; inp.onchange = async () => { const f = inp.files && inp.files[0]; if (!f) return; try { const d = JSON.parse(await f.text()); const why = validate(d); if (why) throw new Error(why); S.lab = null; load(d); note("Opened " + (d.name || f.name)); } catch (e) { note("Not a circuit file: " + e.message, 5000); } }; inp.click(); }
    function validate(d) { if (!d || d.format !== "fluidsim2d-circuit") return "missing format fluidsim2d-circuit"; if (!Array.isArray(d.parts)) return "no parts"; const unk = d.parts.filter((p) => !LIB[p.type]).map((p) => p.type); if (unk.length) return "unknown parts: " + unk.slice(0, 4).join(", "); if (d.parts.length > 400) return "too many parts"; return null; }
    Lab.validate = validate;
    function csvScope() { if (!S.sim || !S.sim.trace || !S.probes.length) { note("Run with nets on the scope first"); return; } const tr = S.probes.map((n) => S.sim.trace[n]).filter(Boolean); if (!tr.length) return; const T = tr[0].t;
      const rows = ["t_s," + S.probes.join(",")]; for (let i = 0; i < T.length; i++) rows.push([T[i].toPrecision(9)].concat(tr.map((x) => (x.v[i] != null ? x.v[i].toPrecision(6) : ""))).join(",")); shareText(fname(S.proj.name + "_scope", ".csv"), rows.join("\n"), "text/csv"); }
    function csvBus() { if (!S.sim || !S.sim.busLog.length) { note("No bus traffic to export"); return; } const q = (s) => `"${String(s == null ? "" : s).replace(/"/g, '""')}"`;
      shareText(fname(S.proj.name + "_bus", ".csv"), ["t_s,bus,from,to,ack,text,error"].concat(S.sim.busLog.map((e) => [e.t, e.bus, q(e.who), q(e.dev), e.ack == null ? "" : e.ack ? 1 : 0, q(e.text), q(e.err)].join(","))).join("\n"), "text/csv"); }
    function about() { modal(`<h3>About the Circuit Lab</h3><p>The circuit is solved by modified nodal analysis with Newton iterations and adaptive time steps (trapezoidal, backward Euler at switching events). Parts are modelled from their datasheets: diodes and transistors by Shockley / Ebers–Moll / square-law equations, motors by V = R i + L di/dt + K_e ω and J dω/dt = K_t i − b ω − τ_load, junction temperature by T_J = T_A + P_D θ_JA. Digital inputs use each logic family's V_IL / V_IH. Microcontroller programs run on a simulated clock with the time each statement takes on the real board, and buses (I2C, SPI, UART, CAN, 1-Wire, RS-485) are decoded at the byte level with their timing rules.</p>
      <p><b>Fidelity labels.</b> <i>Verified</i>: checked against datasheet figures by the app's tests. <i>Datasheet only</i>: built from the datasheet, not checked against measurements.</p>
      <p><b>Safety.</b> This is an educational simulation. Real parts can differ, fail or overheat in ways not modelled here. Do not rely on it for mains voltage, batteries, medical, automotive or any safety-critical design; follow the datasheet and use protection (fuses, current-limited supplies) when you build the real circuit.</p><div class="rb-row"><button class="btn" data-m="close">Close</button></div>`, (b, close) => close()); }

    /* ================================================================ little UI helpers */
    function menu(btn, items) { const old = root.querySelector(".ck-menu"); if (old) { old.remove(); if (old.__btn === btn) return; } const m = el("div", "ck-menu"); m.__btn = btn; m.innerHTML = items.map(([t], i) => `<button data-i="${i}">${esc(t)}</button>`).join(""); root.appendChild(m);
      const r = btn.getBoundingClientRect(); m.style.left = Math.min(r.left, window.innerWidth - 300) + "px"; m.style.top = r.bottom + 4 + "px"; m.querySelectorAll("[data-i]").forEach((b) => (b.onclick = () => { m.remove(); items[+b.dataset.i][1](); }));
      setTimeout(() => { const off = (e) => { if (!m.contains(e.target) && e.target !== btn) { m.remove(); document.removeEventListener("pointerdown", off, true); } }; document.addEventListener("pointerdown", off, true); }, 0); }
    function modal(html, cb) { const w = el("div", "ck-modal"), b = el("div", "ck-mbox", html); w.appendChild(b); root.appendChild(w); const close = () => w.remove(); w.onclick = (e) => { if (e.target === w) close(); }; b.querySelectorAll("[data-m]").forEach((x) => (x.onclick = () => cb(x.dataset.m, close))); return close; }

    /* ================================================================ start */
    const auto = LS.get("fsm.circuit.auto", null);
    if (o.example && X.examples[o.example]) load(X.project(o.example)); else if (o.lab) openLab(X.labs.find((q) => q.id === o.lab) || X.labs[0]); else if (auto && !validate(auto)) load(auto); else load(X.project("blink"));
    if (!LS.get("fsm.circ.disclaimer", false)) { LS.set("fsm.circ.disclaimer", true); about(); }
    renderLib(); renderDock();
    const pinScreen = (ref, pin) => { const p = S.proj.parts.find((q) => q.ref === ref), g = geo(p), k = g.pins.findIndex((x) => x.name === pin); return toS(...pinPos(p, g, k)); };
    const partScreen = (ref) => { const p = S.proj.parts.find((q) => q.ref === ref), g = geo(p); return toS(p.xy[0] + g.w / 2, p.xy[1] + g.h / 2); };
    const api = { root, S, close: () => $(".rb-back").click(), load, fit, addPart, connect: (a, b) => connect(a, b), act, check: (ref) => check(S.proj.parts.find((p) => p.ref === ref)), build, pinScreen, partScreen };
    window.__circLab = api; return api;
  };
})(FS);
