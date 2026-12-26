/* Copyright (c) 2026 Ryan Liu. All rights reserved. Multiphysics Studio Student - proprietary; see LICENSE.md.
   Copying, redistributing or reselling this file or the app is prohibited without written permission. */
/* circui.js - the Circuit Lab: a full-screen workspace over circuit.js / circparts.js / mcu.js.
     Library     searchable parts (category, IC phase), pinout, ratings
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
    const P = FS.CircParts, X = FS.CircEx, MCU = FS.MCU, VIS = FS.CircVis; if (!P) return;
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
    root.querySelectorAll("[data-d]").forEach((b) => (b.onclick = () => { S.dock = b.dataset.d; renderDock(); b.scrollIntoView({ block: "nearest", inline: "nearest" }); }));
    const onRs = () => { root.style.setProperty("--ckbar", $(".ck-bar").offsetHeight + "px"); const f = S.fitV; if (f && f.x === V.x && f.y === V.y && f.z === V.z) fit(); else draw(); };   // a view nobody moved stays fitted when the canvas changes size
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => { if (S.proj && cv.clientWidth) onRs(); }) : null; if (ro) ro.observe(cv);
    window.addEventListener("resize", onRs);
    $(".rb-back").onclick = () => { stop(); saveAuto(); root.remove(); window.removeEventListener("resize", onRs); if (ro) ro.disconnect(); window.removeEventListener("keydown", onKey); if (onExit) onExit(); };
    $(".ck-speed").onchange = (e) => { S.speed = +e.target.value; };
    root.querySelectorAll("[data-a]").forEach((b) => (b.onclick = () => act(b.dataset.a, b)));
    const note = (t, ms = 2600) => { hint.textContent = t; hint.classList.add("on"); clearTimeout(note.h); note.h = setTimeout(() => hint.classList.remove("on"), ms); };

    /* ================================================================ project */
    const blank = () => ({ format: "fluidsim2d-circuit", version: 1, name: "New circuit", parts: [{ ref: "G1", type: "GND", pins: { G: "GND" }, props: {}, xy: [520, 380] }], probes: [] });
    function load(pr, keepView) { stop(); if (FS.CircPy) FS.CircPy.adopt(pr); S.pwmAsked = false; S.proj = JSON.parse(JSON.stringify(pr)); S.proj.parts = S.proj.parts || []; S.probes = (S.proj.probes || []).slice(0, 6); S.sim = null; S.sel = null; S.wire = null; S.err = null; S.hold = null; if (S.proj.scope && S.proj.scope.win > 0) S.win = S.proj.scope.win; S.labRes = null;
      for (const p of S.proj.parts) { p.props = p.props || {}; p.pins = p.pins || {}; }
      autoLayout(); S.codeRef = (S.proj.parts.find((p) => isMcu(p)) || {}).ref || null; if (!keepView) requestAnimationFrame(fit); renderSide(); renderDock(); draw(); }
    const isMcu = (p) => LIB[p.type] && LIB[p.type].cat === "Microcontrollers";
    const refOf = (type) => { const d = LIB[type], pre = d.sym === "R" || d.sym === "POT" || d.sym === "NTC" || d.sym === "LDR" ? (d.sym === "POT" ? "RV" : "R") : d.sym === "C" || d.sym === "CE" ? "C" : d.sym === "LED" || /^1N/.test(d.gen || type) ? "D" : d.sym === "NPN" || d.sym === "PNP" ? "Q" : d.sym === "M" || d.sym === "BLDC" || d.sym === "STEP" ? "M" : d.sym === "SERVO" ? "SV" : d.sym === "BTN" || d.sym === "SW" || d.sym === "SPDT" ? "S" : d.sym === "PSU" || d.sym === "BAT" ? "B" : d.sym === "GND" ? "G" : d.cat === "Semiconductors" ? "Q" : "U";
      let k = 1; while (S.proj.parts.some((p) => p.ref === pre + k)) k++; return pre + k; };
    // place example parts given as coarse grid cells [col,row] without overlaps
    function autoLayout() { const cols = {}; for (const p of S.proj.parts) { if (p.xy) continue; const at = p.at || [0, 0]; (cols[at[0]] = cols[at[0]] || []).push(p); }
      let x = 40; const keys = Object.keys(cols).map(Number).sort((a, b) => a - b); for (const k of keys) { const L = cols[k].sort((a, b) => (a.at ? a.at[1] : 0) - (b.at ? b.at[1] : 0)); let y = 40, w = 0;
        for (const p of L) { const g = geo(p); p.xy = [x, y]; y += g.h + 70; w = Math.max(w, g.w); } x += w + 150; } }

    /* ================================================================ part geometry */
    const TWO = { R: 1, C: 1, CE: 1, LED: 1, L: 1, BTN: 1, SW: 1, NTC: 1, LDR: 1, BUZZ: 1, M: 1, D: 1 };
    function geo(p) { const d = LIB[p.type]; if (!d) return { w: 80, h: 40, pins: [] }; const n = d.pins.length;
      if (d.sym === "GND") return { w: 30, h: 26, pins: [{ name: d.pins[0], x: 15, y: 0, side: "t" }] };
      if (d.sym === "LCD") { const big = p.props.size === "20×4", w = big ? 250 : 206, h = big ? 104 : 74; return { w, h, pins: d.pins.map((nm, i) => ({ name: nm, x: -12, y: 14 + i * 14, side: "l" })) }; }
      if (d.sym === "NEO") { const nn = Math.max(1, Math.min(144, Math.round(+p.props.n || 8))), per = Math.min(nn, 16), rws = Math.ceil(nn / 16), w = Math.max(110, per * 14 + 76), h = Math.max(60, rws * 14 + 34);
        return { w, h, pins: [{ name: "5V", x: -12, y: 16, side: "l" }, { name: "DIN", x: -12, y: 30, side: "l" }, { name: "GND", x: -12, y: 44, side: "l" }, { name: "DOUT", x: w + 12, y: 30, side: "r" }] }; }
      if (n === 2) { const w = 70, h = /^(M|SOL|VIB|BUZZ|PED)$/.test(d.sym) ? 46 : 30; return { w, h, pins: [{ name: d.pins[0], x: -12, y: h / 2, side: "l" }, { name: d.pins[1], x: w + 12, y: h / 2, side: "r" }] }; }
      const mcu = d.cat === "Microcontrollers", sp = mcu ? 13 : 15, nl = Math.ceil(n / 2), nr = n - nl, h = Math.max(nl, nr) * sp + 26, w = mcu ? 150 : n <= 4 ? 84 : 118; const pins = [];
      d.pins.forEach((nm, i) => { if (i < nl) pins.push({ name: nm, x: -12, y: 20 + i * sp, side: "l" }); else pins.push({ name: nm, x: w + 12, y: 20 + (i - nl) * sp, side: "r" }); });
      return { w, h, pins }; }
    const pinPos = (p, g, k) => [p.xy[0] + g.pins[k].x, p.xy[1] + g.pins[k].y];

    /* ================================================================ wiring (nets) */
    function netOf(ref, pin) { const p = S.proj.parts.find((q) => q.ref === ref); return p && p.pins[pin] ? p.pins[pin] : ""; }
    function newNet() { let k = 1; const used = new Set(); for (const p of S.proj.parts) for (const v of Object.values(p.pins)) used.add(v); while (used.has("N" + k)) k++; return "N" + k; }
    function rename(a, b) { for (const p of S.proj.parts) for (const k of Object.keys(p.pins)) if (p.pins[k] === a) p.pins[k] = b; S.probes = S.probes.map((x) => (x === a ? b : x)); }
    function connect(A, B) { if (locked("change the wiring")) return; if (A.ref === B.ref && A.pin === B.pin) return; const pa = S.proj.parts.find((q) => q.ref === A.ref), pb = S.proj.parts.find((q) => q.ref === B.ref);
      const gA = pa.type === "GND" ? "GND" : null, gB = pb.type === "GND" ? "GND" : null; let na = pa.pins[A.pin] || gA || "", nb = pb.pins[B.pin] || gB || "";
      const auto = (n) => /^N\d+$/.test(n);
      if (!na && !nb) { const n = newNet(); pa.pins[A.pin] = n; pb.pins[B.pin] = n; }
      else if (!na) pa.pins[A.pin] = nb; else if (!nb) pb.pins[B.pin] = na;
      else if (na !== nb) { const keep = na === "GND" ? na : nb === "GND" ? nb : auto(na) && !auto(nb) ? nb : na, drop = keep === na ? nb : na; rename(drop, keep); pa.pins[A.pin] = keep; pb.pins[B.pin] = keep; }
      if (pa.type === "GND") pa.pins[A.pin] = pa.pins[A.pin] || "GND"; changed(); }
    function disconnect(ref, pin) { if (locked("change the wiring")) return; const p = S.proj.parts.find((q) => q.ref === ref); if (p) { delete p.pins[pin]; changed(); } }
    function nets() { const m = new Map(); for (const p of S.proj.parts) { const g = geo(p); g.pins.forEach((pn, k) => { const n = p.pins[pn.name]; if (!n) return; if (!m.has(n)) m.set(n, []); m.get(n).push({ ref: p.ref, pin: pn.name, xy: pinPos(p, g, k), side: pn.side }); }); } return m; }


    /* ================================================================ wire router: right-angle paths that never pass under a part */
    // Each net is a minimum spanning tree over its pin ends; each tree edge is routed with A* on a grid of lanes
    // (every 20 px plus lanes just outside each part and through every pin end). Part bodies, their pins and labels are walls;
    // a lane another net already uses costs a lot (wires of different nets must not lie on top of each other) and another net's pin end is never crossed.
    const RT = { key: "", routes: null };
    const pinEnd = (q) => { const o = q.side === "l" ? [-8, 0] : q.side === "r" ? [8, 0] : [0, -8]; return [q.xy[0] + o[0], q.xy[1] + o[1]]; };
    // a hand-drawn wire: pin end → each tapped corner → pin end, with a right-angle elbow wherever two points are not in line
    // (leaving a side pin horizontally first, a top pin vertically first)
    function handPath(A, sideA, C, B) { const P = [A]; let prev = A, vert = sideA === "t";
      for (const q of [...C, B]) { if (q[0] !== prev[0] && q[1] !== prev[1]) P.push(vert ? [prev[0], q[1]] : [q[0], prev[1]]); P.push(q); vert = false; prev = q; }
      const D = P.filter((p, m) => !m || p[0] !== P[m - 1][0] || p[1] !== P[m - 1][1]), Q = [D[0]]; for (let m = 1; m < D.length - 1; m++) { const a = Q[Q.length - 1], b = D[m], c = D[m + 1]; if ((a[0] === b[0] && b[0] === c[0]) || (a[1] === b[1] && b[1] === c[1])) continue; Q.push(b); } if (D.length > 1) Q.push(D[D.length - 1]); return Q; }
    const snap10 = ([x, y]) => [Math.round(x / 10) * 10, Math.round(y / 10) * 10];
    function wireRoutes(NM) {
      const key = S.proj.parts.map((p) => p.ref + ":" + (p.xy || []).join(",") + ":" + p.type + ":" + JSON.stringify(p.pins) + ":" + (p.props.size || "") + ":" + (p.props.n || "")).join("|") + "#" + JSON.stringify(S.proj.wires || []);
      if (RT.key === key && RT.routes) return RT.routes;
      const ob = [], XS = [], YS = []; let X0 = Infinity, Y0 = Infinity, X1 = -Infinity, Y1 = -Infinity;
      const ext = {};   // how far each side's pins and net names reach out of the box: wires stay clear of them and leave a pin straight out past its name
      for (const p of S.proj.parts) { if (!p.xy) continue; const gg = geo(p), top = gg.pins.some((q) => q.side === "t"), e = { l: 4, r: 4 };
        for (const q of gg.pins) { if (q.side === "t") continue; const n = p.pins[q.name], lab = n && !/^N\d+$/.test(n) ? 10 + n.length * 5 : 0; e[q.side] = Math.max(e[q.side], 14 + lab); }
        ext[p.ref] = e; const r = [p.xy[0] - e.l, p.xy[1] - (top ? 4 : 13), p.xy[0] + gg.w + e.r, p.xy[1] + gg.h + 13]; ob.push(r);
        XS.push(r[0] - 10, r[2] + 10); YS.push(r[1] - 8, r[3] + 8); X0 = Math.min(X0, r[0]); Y0 = Math.min(Y0, r[1]); X1 = Math.max(X1, r[2]); Y1 = Math.max(Y1, r[3]); }
      const esc = (q) => { const e = ext[q.ref]; if (!e || q.side === "t") return pinEnd(q); return q.side === "l" ? [q.xy[0] + 12 - e.l - 6, q.xy[1]] : [q.xy[0] - 12 + e.r + 6, q.xy[1]]; };
      const E = new Map(), PE = new Map(); for (const [n, L] of NM) { E.set(n, L.map(esc)); PE.set(n, L.map(pinEnd)); }
      const MW = [];   // hand-drawn wires still joining two pins of one net: { n, a, b, P } with P through the tapped corners
      for (const w of S.proj.wires || []) { for (const [n, L] of NM) { const a = L.findIndex((q) => q.ref === w.a.ref && q.pin === w.a.pin), b = L.findIndex((q) => q.ref === w.b.ref && q.pin === w.b.pin); if (a < 0 || b < 0 || a === b) continue;
          const C = (w.pts || []).map((c) => { let [x, y] = c; for (let it = 0; it < 4; it++) { const r = ob.find((o) => x > o[0] && x < o[2] && y > o[1] && y < o[3]); if (!r) break;   // a corner tapped on a part moves just outside it
              const d = [[x - r[0], r[0] - 8, y], [r[2] - x, r[2] + 8, y], [y - r[1], x, r[1] - 8], [r[3] - y, x, r[3] + 8]].sort((p, q) => p[0] - q[0])[0]; x = d[1]; y = d[2]; } return [x, y]; });
          MW.push({ n, a, b, C, P: handPath(PE.get(n)[a], L[a].side, C, PE.get(n)[b]) }); break; } }
      for (const m of MW) for (const [x, y] of [...m.P, E.get(m.n)[m.a], E.get(m.n)[m.b]]) { XS.push(x); YS.push(y); }
      for (const m of MW) for (const c of m.C) for (const d of [E.get(m.n)[m.a], E.get(m.n)[m.b]]) { XS.push(c[0], d[0]); YS.push(c[1], d[1]); }   // both elbows of every leg lie on lanes
      for (const L of E.values()) for (const [x, y] of L) { XS.push(x); YS.push(y); X0 = Math.min(X0, x); Y0 = Math.min(Y0, y); X1 = Math.max(X1, x); Y1 = Math.max(Y1, y); }
      if (!isFinite(X0)) return (RT.routes = new Map());
      X0 -= 60; Y0 -= 60; X1 += 60; Y1 += 60; for (let x = Math.floor(X0 / 20) * 20; x <= X1; x += 20) XS.push(x); for (let y = Math.floor(Y0 / 20) * 20; y <= Y1; y += 20) YS.push(y);
      const uniq = (A) => { const B = [...new Set(A.map((v) => Math.round(v * 2) / 2))].sort((a, b) => a - b); return B; }, xs = uniq(XS), ys = uniq(YS), nx = xs.length, ny = ys.length, N = nx * ny;
      const xi = new Map(xs.map((v, i) => [v, i])), yi = new Map(ys.map((v, i) => [v, i])), id = (x, y) => { const i = xi.get(Math.round(x * 2) / 2), j = yi.get(Math.round(y * 2) / 2); return i == null || j == null ? -1 : i * ny + j; };
      const bad = new Uint8Array(N), hB = new Uint8Array(N), vB = new Uint8Array(N);   // node inside a wall; edge to the right (i+1) / downward (j+1) crosses a wall
      for (const r of ob) { const i0 = xs.findIndex((v) => v > r[0]), j0 = ys.findIndex((v) => v > r[1]);
        for (let i = Math.max(0, i0 - 1); i < nx && xs[i] <= r[2]; i++) for (let j = Math.max(0, j0 - 1); j < ny && ys[j] <= r[3]; j++) { const x = xs[i], y = ys[j], k = i * ny + j;
          if (x > r[0] && x < r[2] && y > r[1] && y < r[3]) bad[k] = 1;
          if (i + 1 < nx && y > r[1] && y < r[3] && xs[i + 1] > r[0] && x < r[2]) hB[k] = 1;
          if (j + 1 < ny && x > r[0] && x < r[2] && ys[j + 1] > r[1] && y < r[3]) vB[k] = 1; } }
      const owner = new Map(); for (const [n, L] of E) for (const [x, y] of L) owner.set(id(x, y), n);
      const used = new Map();   // edge (node*2+axis) → net
      // the rest of each net: Kruskal over pin-end distances, starting from the hand-drawn wires already joining their pins
      const edges = []; for (const [n, L] of E) { if (L.length < 2) continue; const up = L.map((_, i) => i), f = (i) => (up[i] === i ? i : (up[i] = f(up[i])));
        for (const m of MW) if (m.n === n) up[f(m.a)] = f(m.b);
        const C = []; for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) C.push([Math.abs(L[i][0] - L[j][0]) + Math.abs(L[i][1] - L[j][1]), i, j]); C.sort((p, q) => p[0] - q[0]);
        for (const [d, i, j] of C) if (f(i) !== f(j)) { up[f(i)] = f(j); edges.push({ n, a: i, b: j, d }); } }
      edges.sort((p, q) => p.d - q.d);
      const G = new Float64Array(N * 2), from = new Int32Array(N * 2), seen = new Uint8Array(N * 2);
      const route = (n, A, B) => { const s0 = id(A[0], A[1]), t = id(B[0], B[1]); if (s0 < 0 || t < 0 || bad[s0] || bad[t]) return null; if (s0 === t) return [A, B];
        G.fill(Infinity); seen.fill(0); const ti = Math.floor(t / ny), tj = t % ny, H = [], push = (st, f) => { H.push([f, st]); let c = H.length - 1; while (c > 0) { const pp = (c - 1) >> 1; if (H[pp][0] <= H[c][0]) break; [H[pp], H[c]] = [H[c], H[pp]]; c = pp; } },
          pop = () => { const top = H[0], last = H.pop(); if (H.length) { H[0] = last; let c = 0; for (;;) { const l = 2 * c + 1, r = l + 1; let m = c; if (l < H.length && H[l][0] < H[m][0]) m = l; if (r < H.length && H[r][0] < H[m][0]) m = r; if (m === c) break; [H[m], H[c]] = [H[c], H[m]]; c = m; } } return top; },
          hh = (k) => Math.abs(xs[Math.floor(k / ny)] - xs[ti]) + Math.abs(ys[k % ny] - ys[tj]);
        for (const dir of [0, 1]) { G[s0 * 2 + dir] = 0; from[s0 * 2 + dir] = -1; push(s0 * 2 + dir, hh(s0)); }
        let end = -1, guard = 0; while (H.length && guard++ < 400000) { const [, st] = pop(); if (seen[st]) continue; seen[st] = 1; const k = st >> 1, dir = st & 1; if (k === t) { end = st; break; }
          const i = Math.floor(k / ny), j = k % ny;
          for (const [dk, ax, eid, blk] of [[ny, 0, k * 2, hB[k]], [-ny, 0, (k - ny) * 2, i > 0 ? hB[k - ny] : 1], [1, 1, k * 2 + 1, vB[k]], [-1, 1, (k - 1) * 2 + 1, j > 0 ? vB[k - 1] : 1]]) {
            if (blk) continue; if ((dk === ny && i + 1 >= nx) || (dk === 1 && j + 1 >= ny)) continue; const k2 = k + dk; if (bad[k2]) continue; const ow = owner.get(k2); if (ow != null && ow !== n) continue;
            const len = ax ? Math.abs(ys[k2 % ny] - ys[j]) : Math.abs(xs[Math.floor(k2 / ny)] - xs[i]), u = used.get(eid);
            const c = G[st] + (u == null ? len : u === n ? len * 0.4 : len * 6 + 60) + (from[st] !== -1 && dir !== ax ? 18 : 0), s2 = k2 * 2 + ax;
            if (c < G[s2]) { G[s2] = c; from[s2] = st; push(s2, c + hh(k2)); } } }
        if (end < 0) return null; const P = []; let eids = []; for (let st = end; st !== -1; st = from[st]) { const k = st >> 1; P.push([xs[Math.floor(k / ny)], ys[k % ny]]); const pv = from[st]; if (pv !== -1) { const k0 = pv >> 1, ax = st & 1; eids.push(ax ? Math.min(k, k0) * 2 + 1 : Math.min(k, k0) * 2); } }
        for (const e of eids) if (!used.has(e)) used.set(e, n); P.reverse(); const Q = [P[0]]; for (let m = 1; m < P.length - 1; m++) { const a = Q[Q.length - 1], b = P[m], c = P[m + 1]; if ((a[0] === b[0] && b[0] === c[0]) || (a[1] === b[1] && b[1] === c[1])) continue; Q.push(b); } Q.push(P[P.length - 1]); return Q; };
      const tidy = (P) => { const D = P.filter((p, m) => !m || p[0] !== P[m - 1][0] || p[1] !== P[m - 1][1]), Q = [D[0]]; for (let m = 1; m < D.length - 1; m++) { const a = Q[Q.length - 1], b = D[m], c = D[m + 1]; if ((a[0] === b[0] && b[0] === c[0]) || (a[1] === b[1] && b[1] === c[1])) continue; Q.push(b); } if (D.length > 1) Q.push(D[D.length - 1]); return Q; };
      // hand-drawn legs keep off parts too: the elbow that clears every part, else the router between the two points
      const hits = (p, q) => ob.some((r) => (p[1] === q[1] ? p[1] > r[1] && p[1] < r[3] && Math.max(p[0], q[0]) > r[0] && Math.min(p[0], q[0]) < r[2] : p[0] > r[0] && p[0] < r[2] && Math.max(p[1], q[1]) > r[1] && Math.min(p[1], q[1]) < r[3]));
      const legOk = (L) => L.every((q, k) => !k || !hits(L[k - 1], q));
      for (const m of MW) { const A = E.get(m.n)[m.a], B = E.get(m.n)[m.b], pts = [A, ...m.C, B], P = [PE.get(m.n)[m.a]];
        for (let k = 1; k < pts.length; k++) { const p = pts[k - 1], q = pts[k], h = [p, [q[0], p[1]], q], v = [p, [p[0], q[1]], q];
          const leg = legOk(h) ? h : legOk(v) ? v : route(m.n, p, q) || h; P.push(...leg.slice(1)); }
        P.push(PE.get(m.n)[m.b]); m.P = tidy(P); }
      for (const m of MW) for (let k = 1; k < m.P.length; k++) { const [x0, y0] = m.P[k - 1], [x1, y1] = m.P[k];   // hand-drawn segments lie on lanes: other nets keep off them
        if (y0 === y1) { const j = yi.get(Math.round(y0 * 2) / 2); for (let i = xi.get(Math.round(Math.min(x0, x1) * 2) / 2), i1 = xi.get(Math.round(Math.max(x0, x1) * 2) / 2); i < i1; i++) used.set((i * ny + j) * 2, m.n); }
        else if (x0 === x1) { const i = xi.get(Math.round(x0 * 2) / 2); for (let j = yi.get(Math.round(Math.min(y0, y1) * 2) / 2), j1 = yi.get(Math.round(Math.max(y0, y1) * 2) / 2); j < j1; j++) used.set((i * ny + j) * 2 + 1, m.n); } }
      const out = new Map(); for (const m of MW) { if (!out.has(m.n)) out.set(m.n, []); out.get(m.n).push({ a: m.a, b: m.b, P: m.P, hand: true }); }
      for (const e of edges) { const L = E.get(e.n), A = L[e.a], B = L[e.b], pa = PE.get(e.n)[e.a], pb = PE.get(e.n)[e.b]; let P = route(e.n, A, B);
        P = P ? tidy([pa, ...P, pb]) : (() => { const mx = (pa[0] + pb[0]) / 2; return [pa, [mx, pa[1]], [mx, pb[1]], pb]; })();   // parts overlap a pin end: plain elbow
        if (!out.has(e.n)) out.set(e.n, []); out.get(e.n).push({ a: e.a, b: e.b, P }); }
      RT.key = key; RT.routes = out; return out; }

    /* ================================================================ simulation */
    function build() { S.err = null; try { S.sim = P.build(S.proj); } catch (e) { S.sim = null; S.err = e.message; note("Could not build: " + e.message, 5000); return false; }
      X.trace(S.sim, S.probes.filter((n) => S.sim.netNode.has(n)), 40000); if (S.lab && S.lab.demoOn) X.demo(S.sim, S.lab.demo); S.uploaded = true; return true; }
    function stop() { const was = S.run; S.run = false; cancelAnimationFrame(S.raf); $(".ck-run").textContent = "▶ Run"; $(".ck-run").classList.remove("on"); if (was) { pressDue(); lockUi(); } }
    /* while the simulation runs the circuit cannot be changed: no wiring, moving, adding, deleting, renaming or new part values. What you
       operate stays live (buttons, switches, sensor inputs), and so do the program, the scope and the view. Pause unlocks it */
    const LOCKED = "[data-net],[data-unwire],[data-ref],[data-rn],[data-autor],[data-x=dup],[data-x=del],[data-x=typ],[data-x=py],[data-gk] input,[data-gk] button,.ck-val input,.ck-val button,[data-n]:not([data-n=name]),[data-pwmmode],[data-fillblanks]";
    function locked(what) { if (!S.run) return false; note(`The circuit is locked while it runs: pause to ${what || "change it"}`, 3000); return true; }
    function applyLock() { const on = !!S.run; root.classList.toggle("ck-locked", on); side.querySelectorAll(LOCKED).forEach((e) => (e.disabled = on)); side.querySelectorAll("[data-pk]").forEach((e) => { if (!e.closest(".ck-env")) e.disabled = on; });
      libEl.querySelectorAll("[data-add]").forEach((e) => (e.disabled = on)); let b = side.querySelector(".ck-lock"); if (!on) { if (b) b.remove(); return; }
      if (!b) { b = el("div", "ck-lock", `<span>Running: the circuit is locked. Buttons, switches and sensor inputs still work.</span><button class="btn">Pause to edit</button>`); b.querySelector("button").onclick = () => { stop(); liveUi(); draw(); }; side.prepend(b); } }
    function lockUi() { S.wire = null; if (!S.proj || !document.body.contains(root)) return; const top = side.scrollTop; renderSide(); side.scrollTop = top; applyLock(); }
    /* ---- real time or exact PWM: asked on the first Run of a circuit whose board drives a part that can average its PWM inputs */
    const avgParts = () => S.proj.parts.filter((p) => LIB[p.type] && LIB[p.type].avgPwm);
    const hasBoard = () => S.proj.parts.some((p) => LIB[p.type] && (LIB[p.type].props || []).some((q) => q.k === "pwmAvg"));
    function pwmChoice(go) { const st = S.proj.settings || {}, ap = avgParts();
      if (S.sim || !ap.length || !hasBoard() || st.pwmAsk === "no" || (S.pwmAsked && st.pwm)) return go();
      const who = ap.map((p) => `${esc(p.ref)} (${esc(LIB[p.type].name.split(" ")[0])})`).join(", ");
      modal(`<h3>Run in real time?</h3>
        <p>The board drives ${who} with fast PWM. Simulating every switching edge is accurate but slow; averaging each PWM period lets the circuit run in real time.</p>
        <div class="ck-pwmopt"><h4>Real time: averaged PWM</h4>
          <p class="ck-pro">✓ Runs at real speed: turn a knob or press a button and the motor responds as it would on the bench.</p>
          <p class="ck-pro">✓ Speed, torque, average phase currents, supply voltage, braking and the program's control loop stay correct.</p>
          <p class="ck-con">✗ The switching itself is not simulated: no PWM ripple on the currents, no switching edges or dead time on the scope, no switching losses in the driver.</p>
          <p class="ck-con">✗ Only the driver inputs above are averaged. Other PWM pins (LEDs, MOSFETs) keep their real edges.</p></div>
        <div class="ck-pwmopt"><h4>Exact PWM edges</h4>
          <p class="ck-pro">✓ Every edge is simulated: current ripple, switching edges and body-diode conduction show on the scope.</p>
          <p class="ck-con">✗ Much slower, typically 5–10 % of real time for a motor drive: spinning up takes tens of seconds and a knob change takes a while to show.</p></div>
        <label class="ck-pwmrem"><input type="checkbox" data-rem> Remember for this circuit (change it later in the circuit settings: tap the empty canvas)</label>
        <div class="rb-row ck-pwmbtns"><button class="btn" data-m="cancel">Cancel</button><button class="btn" data-m="exact">Exact PWM edges</button><button class="btn primary" data-m="avg">Real time</button></div>`,
        (b, close) => { const rem = root.querySelector(".ck-mbox [data-rem]"), keep = rem && rem.checked; close(); if (b === "cancel") return;
          S.proj.settings = Object.assign({}, S.proj.settings || {}, { pwm: b }); if (keep) S.proj.settings.pwmAsk = "no"; S.pwmAsked = true; saveAuto(); renderSide(); go(); }); }
    /* ---- generic parts: Run and Step wait until every blank value is filled in; the dialog lists them and offers the typical values */
    const blankCount = () => P.blanks(S.proj).reduce((a, b) => a + b.fields.length, 0);
    const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
    const typTxt = (f) => `${f.typ}${f.unit && !f.pct ? " " + f.unit : ""}`;
    function filled(n) { if (S.sim) { stop(); S.sim = null; } renderSide(); renderDock(); draw(); saveAuto(); if (n) note(`${plural(n, "blank")} filled with typical values: replace them with your part's own values where you have them`, 4500); }
    function fillAll() { if (locked("fill in values")) return; const n = P.blanks(S.proj).reduce((a, b) => a + P.fillTypical(b.part), 0); if (n) filled(n); else note("No blank values in this circuit"); }
    function needValues(go) { const B = S.sim ? [] : P.blanks(S.proj); if (!B.length) return go(); if (root.querySelector(".ck-blanks")) return;
      const row = (b, i, f, j) => { const id = `ckb${i}_${j}`, cur = b.part.props[f.k]; return `<div class="ck-brow"><label for="${id}">${esc(f.label)}${f.unit ? ` <i>${esc(f.unit)}</i>` : ""}</label><input id="${id}" data-bi="${i}" data-bj="${j}" value="${esc(cur == null ? "" : cur)}" placeholder="typical ${esc(f.typ)}" autocomplete="off" spellcheck="false"><button class="btn" data-bt="${i},${j}" aria-label="Use the typical value ${esc(typTxt(f))} for ${esc(f.label)}">Use ${esc(f.typ)}</button><div class="ck-verr" data-be="${i},${j}"></div></div>`; };
      const close = modal(`<div class="ck-blanks"><h3>Fill in the blank values</h3><p>This circuit cannot run yet: <b data-left></b>. Type each value for your part, or use the typical value suggested in the box.</p>
        ${B.map((b, i) => `<section><div class="ck-bhead"><h4>${esc(b.part.ref)} · ${esc(LIB[b.part.type].name)}</h4><button class="btn" data-bp="${i}">Typical for ${esc(b.part.ref)}</button><button class="btn" data-m="go${i}">Show part</button></div>${b.fields.map((f, j) => row(b, i, f, j)).join("")}</section>`).join("")}
        <div class="rb-row ck-pwmbtns"><button class="btn" data-m="cancel">Cancel</button><button class="btn" data-fillall>Fill blanks with typical values</button><button class="btn primary" data-m="run">Run</button></div></div>`,
        (b, shut) => { if (b === "run") { if (update()) { const bad = box.querySelector("input.need"); if (bad) { bad.focus(); bad.scrollIntoView({ block: "center" }); } return; } shut(); done(); return go(); }
          shut(); done(); if (b.startsWith("go")) { S.sel = { ref: B[+b.slice(2)].part.ref }; renderSide(); draw(); const f = side.querySelector(".ck-blank.need input"); if (f) f.focus(); } });
      const box = root.querySelector(".ck-blanks"), inp = (i, j) => box.querySelector(`[data-bi="${i}"][data-bj="${j}"]`); void close;
      const done = () => { renderSide(); draw(); saveAuto(); };
      const update = () => { let left = 0; B.forEach((b, i) => b.fields.forEach((f, j) => { const e = P.fieldErr(f, b.part.props[f.k]), el = inp(i, j); el.classList.toggle("need", !!e); if (e) left++; })); box.querySelector("[data-left]").textContent = left ? `${plural(left, "value")} left to fill in` : "all values are filled in"; box.querySelector('[data-m="run"]').classList.toggle("off", !!left); return left; };
      const put = (i, j, v) => { const b = B[i], f = b.fields[j], el = inp(i, j); if (el.value !== v) el.value = v; b.part.props[f.k] = v.trim(); const e = P.fieldErr(f, v); box.querySelector(`[data-be="${i},${j}"]`).textContent = e && e !== "blank" ? e : ""; };
      const typ = (i) => B[i].fields.forEach((f, j) => { if (P.fieldErr(f, B[i].part.props[f.k])) put(i, j, f.typ); });
      box.querySelectorAll("[data-bi]").forEach((el) => { el.oninput = () => { put(+el.dataset.bi, +el.dataset.bj, el.value); update(); }; el.onkeydown = (e) => { if (e.key === "Enter") { const L = [...box.querySelectorAll("[data-bi]")], n = L[L.indexOf(el) + 1]; if (n) n.focus(); else el.blur(); } }; });
      box.querySelectorAll("[data-bt]").forEach((b) => (b.onclick = () => { const [i, j] = b.dataset.bt.split(",").map(Number); put(i, j, B[i].fields[j].typ); update(); })); box.querySelectorAll("[data-bp]").forEach((b) => (b.onclick = () => { typ(+b.dataset.bp); update(); }));
      box.querySelector("[data-fillall]").onclick = () => { B.forEach((b, i) => typ(i)); update(); }; update(); }
    function start() { return S.sim ? start0() : needValues(() => pwmChoice(start0)); }
    /* the first Run of a circuit names the parts you operate by tapping them */
    function tapHint() { const hold = [], tog = []; for (const p of S.proj.parts) { const r = S.sim.parts[p.ref]; if (!r) continue; if (r.isBtn) hold.push(p.ref); else if (r.tap) tog.push(p.ref); }
      const all = [...hold, ...tog], names = all.length > 4 ? all.slice(0, 4).join(", ") + "…" : all.join(", ").replace(/, ([^,]*)$/, " or $1"); if (all.length) note(`Tap ${names} while it runs`, 4000); }
    function start0() { if (!S.sim && !build()) return; const fresh = S.sim.t === 0; S.run = true; if (fresh) tapHint(); $(".ck-run").textContent = "❚❚ Pause"; $(".ck-run").classList.add("on"); S.tReal = performance.now(); S.raf = requestAnimationFrame(frame); lockUi(); }
    /* between frames, while the simulation is behind real time: keep stepping toward this frame's target in short slices (never ahead of it) */
    const pumpCh = typeof MessageChannel !== "undefined" ? new MessageChannel() : null; if (pumpCh) pumpCh.port1.onmessage = () => pump();
    function pumpLater() { if (pumpCh && !S.pumpQ) { S.pumpQ = true; pumpCh.port2.postMessage(0); } }
    function pump() { S.pumpQ = false; const sim = S.sim; if (!S.run || !sim || !S.behind || !(sim.t < S.goalT - 1e-9)) return;
      try { sim.run(S.goalT, 4); } catch (e) { stop(); S.err = e.message; note("Simulation stopped: " + e.message, 6000); return; } if (sim.t < S.goalT - 1e-9) pumpLater(); }
    function frame(now) { if (!S.run) return; const dtR = Math.min(0.05, (now - S.tReal) / 1000); S.tReal = now; const sim = S.sim;
      try { const goal = S.speed > 0 ? sim.t + dtR * S.speed : Infinity, t0 = performance.now(), drawNext = !S.behind || now - (S.lastDraw || 0) > 45, ok = sim.run(Math.min(goal, sim.t + (S.speed > 0 ? 1 : 10)), S.behind ? Math.max(8, 31 - (drawNext ? S.drawMs || 6 : 0) - (t0 - now)) : 14); S.lagRatio = S.speed > 0 && dtR > 0 ? Math.min(1, (sim.t - (goal - dtR * S.speed)) / (dtR * S.speed)) : 1; S.behind = S.speed > 0 && sim.t < goal - 1e-9; S.goalT = goal; if (S.behind) pumpLater(); void ok; pressDue(); }
      catch (e) { stop(); S.err = e.message; note("Simulation stopped: " + e.message, 6000); }
      if (!S.behind || !S.run || now - (S.lastDraw || 0) > 45) { S.lastDraw = now; const q = performance.now(); draw(); S.drawMs = 0.8 * (S.drawMs || 6) + 0.2 * (performance.now() - q); }   /* behind real time: redraw about 20 times a second, the rest goes to the simulation */ if (now - S.lastUi > 180) { S.lastUi = now; liveUi(); } if (S.run) S.raf = requestAnimationFrame(frame); }
    function act(a, btn) {
      if (a === "run") { if (S.run) stop(); else start(); liveUi(); }
      else if (a === "step") { stop(); needValues(() => { if (!S.sim && !build()) return; try { S.sim.run(S.sim.t + 1e-3); } catch (e) { S.err = e.message; } draw(); liveUi(); }); }
      else if (a === "reset") { const was = S.run; stop(); S.sim = null; S.pressed = {}; draw(); renderDock(); renderSide(); if (was) start(); }
      else if (a === "lib") { S.showLib = !S.showLib; root.classList.toggle("ck-libon", S.showLib); renderLib(); requestAnimationFrame(draw); }
      else if (a === "examples") menu(btn, X.order.map((k) => [X.examples[k].lvl + " · " + X.examples[k].title, () => { S.lab = null; load(X.project(k)); note(X.examples[k].desc, 6000); }]));
      else if (a === "labs") menu(btn, X.labs.map((l) => [l.title + (labDone(l.id) ? "  ✓" : ""), () => openLab(l)]));
      else if (a === "file") menu(btn, [["New circuit", () => { S.lab = null; load(blank()); }], ["Save in this device", saveAs], ["Open saved…", openSaved], ["Export file (share)", exportFile], ["Import file…", importFile], [`Fill blanks with typical values${blankCount() ? ` (${blankCount()})` : ""}`, fillAll], ["Export scope data (CSV)", () => csvScope()], ["Export bus log (CSV)", () => csvBus()], ["About, accuracy and safety", about]]); }
    const changed = () => { const was = S.run; if (S.sim) { stop(); S.sim = null; } renderSide(); renderDock(); draw(); saveAuto(); if (was) { const n = blankCount(); if (n) note(`Stopped: ${plural(n, "value")} to fill in before it can run again`, 4000); else start(); } };

    /* ================================================================ drawing */
    const V = S.view, toS = (x, y) => [(x - V.x) * V.z, (y - V.y) * V.z], toW = (sx, sy) => [sx / V.z + V.x, sy / V.z + V.y];
    function fit() { if (!S.proj.parts.length) return; let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const p of S.proj.parts) { const g = geo(p); x0 = Math.min(x0, p.xy[0] - 40); y0 = Math.min(y0, p.xy[1] - 40); x1 = Math.max(x1, p.xy[0] + g.w + 60); y1 = Math.max(y1, p.xy[1] + g.h + 50); }
      for (const L of wireRoutes(nets()).values()) for (const e of L) for (const [x, y] of e.P) { x0 = Math.min(x0, x - 20); y0 = Math.min(y0, y - 20); x1 = Math.max(x1, x + 20); y1 = Math.max(y1, y + 20); }   // wires routed around the outside stay in view
      const W = cv.clientWidth || 600, H = cv.clientHeight || 400; V.z = Math.max(0.3, Math.min(1.6, Math.min(W / (x1 - x0), H / (y1 - y0)))); V.x = (x0 + x1) / 2 - W / 2 / V.z; V.y = (y0 + y1) / 2 - H / 2 / V.z; S.fitV = { x: V.x, y: V.y, z: V.z }; draw(); }
    /* moving dots along a path: current I (A) in the direction of the path; speed grows with log |I|, stops when paused */
    function flow(g, pts, I, Z) { const a = Math.abs(I); if (!(a > 2e-5) || !S.sim) return; const sp = Math.min(150, 22 + 24 * Math.log10(a / 2e-5)) * Math.max(0.6, Math.min(1.6, Z)), gap = 12 * Math.max(0.7, Math.min(1.4, Z));
      g.save(); g.setLineDash([0.01, gap]); g.lineDashOffset = -Math.sign(I) * (S.animT || 0) * sp; g.lineCap = "round"; g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
      g.strokeStyle = "rgba(15,20,25,0.5)"; g.lineWidth = Math.max(3.4, 4.6 * Z); g.stroke(); g.strokeStyle = "#ffeb3b"; g.lineWidth = Math.max(2.2, 3 * Z); g.stroke(); g.restore(); }
    const vcol = (v) => { if (!isFinite(v)) return "#9e9e9e"; const f = Math.max(0, Math.min(1, v / 5)); return `hsl(${(210 - 210 * f).toFixed(0)},75%,${(45 + 5 * f).toFixed(0)}%)`; };
    function draw() { const W = cv.clientWidth, H = cv.clientHeight, dpr = Math.min(2, window.devicePixelRatio || 1); if (!W || !H) return;
      if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
      const g = cv.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0); const dark = document.body.matches(".dark, .theme-dark"), ink = dark ? "#d7e0ea" : "#24303c", mut = dark ? "#8796a8" : "#6b7785";
      g.fillStyle = dark ? "#0e1620" : "#f8fafc"; g.fillRect(0, 0, W, H);
      // dot grid
      const st = 20 * V.z; if (st > 7) { g.fillStyle = dark ? "#1c2a38" : "#dfe5ec"; const ox = -((V.x * V.z) % st), oy = -((V.y * V.z) % st); for (let x = ox; x < W; x += st) for (let y = oy; y < H; y += st) g.fillRect(x, y, 1.2, 1.2); }
      if (!S.proj) return; const sim = S.sim, Z = V.z, NM = nets(), WR = wireRoutes(NM);
      const tnow = performance.now(); if (S.run) S.animT = (S.animT || 0) + Math.min(0.1, (tnow - (S.animLast || tnow)) / 1000); S.animLast = tnow;
      const PC = sim && sim.pinI ? (() => { try { return sim.pinI(); } catch (e) { return null; } })() : null, typeOf = {}; for (const p of S.proj.parts) typeOf[p.ref] = p.type;
      S.pinCur = (ref, net) => { if (!PC || !net) return NaN; const pm = PC.get(ref), nd = sim.netNode.get(net); if (!pm || nd == null) return NaN; const I = pm.get(nd); return I == null ? NaN : I; };   // current INTO the part
      // wires: each net as a minimum spanning tree with right-angle segments
      g.lineCap = "round"; g.lineJoin = "round";
      for (const [n, pts0] of NM) { let pts = pts0; if (PC) { const gi = pts.findIndex((q) => (LIB[typeOf[q.ref]] || {}).sym === "GND"); if (gi > 0) { pts = pts.slice(); [pts[0], pts[gi]] = [pts[gi], pts[0]]; } }
        const inj = PC ? pts.map((q) => { const I = S.pinCur(q.ref, n); return isFinite(I) ? -I : 0; }) : null, par = {}, segs = [];   // current each pin pushes into the net
        const v = sim ? sim.netV(n) : NaN, gnd = n === "GND"; g.strokeStyle = sim ? vcol(v) : gnd ? (dark ? "#7f8c8d" : "#455a64") : (dark ? "#64b5f6" : "#1565c0"); g.lineWidth = Math.max(1.2, 2 * Z);
        if (S.sel && S.sel.net === n) { g.lineWidth = Math.max(2.5, 4 * Z); }
        const ends = pts.map(pinEnd);   // routes index the net's pins in nets() order; pts may put the ground pin first
        if (pts.length >= 2) { const R = (WR.get(n) || []).map((e) => ({ a: pts.indexOf(pts0[e.a]), b: pts.indexOf(pts0[e.b]), P: e.P }));
          // orient the tree from pin 0 so each edge's current is the sum over the pins beyond it (Kirchhoff on the wire tree)
          const adj = pts.map(() => []); R.forEach((e, k) => { adj[e.a].push([e.b, k, false]); adj[e.b].push([e.a, k, true]); });
          const inT = [0], vis = new Set([0]); for (let h = 0; h < inT.length; h++) for (const [v, k, rev] of adj[inT[h]]) if (!vis.has(v)) { vis.add(v); inT.push(v); par[v] = inT[h]; const P = rev ? R[k].P.slice().reverse() : R[k].P; segs.push([v, P.map(([x, y]) => toS(x, y))]); }
          for (const e of R) { g.beginPath(); e.P.forEach(([x0, y0], m) => { const [x, y] = toS(x0, y0); if (m) g.lineTo(x, y); else g.moveTo(x, y); }); g.stroke(); }   // every path, also a redundant hand-drawn one
          if (inj) { const sub = inj.slice(); for (let k = inT.length - 1; k >= 1; k--) if (par[inT[k]] != null) sub[par[inT[k]]] += sub[inT[k]]; for (const [j, path] of segs) flow(g, path, -sub[j], Z); } }
        pts.forEach((q, i) => { const a = toS(ends[i][0], ends[i][1]), b = toS(q.xy[0], q.xy[1]); g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); if (pts.length > 2) { g.fillStyle = g.strokeStyle; g.beginPath(); g.arc(a[0], a[1], Math.max(2, 2.6 * Z), 0, 7); g.fill(); } if (inj) flow(g, [a, b], -inj[i], Z); }); }
      // parts
      for (const p of S.proj.parts) drawPart(g, p, sim, dark, ink, mut);
      // pending wire
      if (S.wire) { const p = S.proj.parts.find((q) => q.ref === S.wire.ref); if (p) { const gg = geo(p), k = gg.pins.findIndex((x) => x.name === S.wire.pin), a = toS(...pinPos(p, gg, k)); g.strokeStyle = "#fb8c00"; g.setLineDash([6, 4]); g.lineWidth = 2; const q0 = gg.pins[k], A = pinEnd({ xy: pinPos(p, gg, k), side: q0.side }), m = S.wire.mx != null ? snap10(toW(S.wire.mx, S.wire.my)) : A, P = handPath(A, q0.side, S.wire.corners || [], m);
          g.beginPath(); g.moveTo(a[0], a[1]); for (const [x, y] of P) { const t = toS(x, y); g.lineTo(t[0], t[1]); } g.stroke(); g.setLineDash([]);
          g.fillStyle = "#fb8c00"; for (const c of S.wire.corners || []) { const t = toS(c[0], c[1]); g.beginPath(); g.arc(t[0], t[1], 3, 0, 7); g.fill(); } } }
      $(".ck-time").textContent = sim ? `t = ${fmtSI(sim.t, "s")}${sim.pwmAvg && sim.pwmDuty.size ? " · averaged PWM" : ""}${S.run && S.speed > 0 && S.lagRatio < 0.9 ? ` · ${(S.lagRatio * 100).toFixed(0)} % of ${S.speed === 1 ? "real time" : "set speed"}` : ""}` : "t = 0 s"; }
    function drawPart(g, p, sim, dark, ink, mut) { const d = LIB[p.type], gg = geo(p), Z = V.z, [sx, sy] = toS(p.xy[0], p.xy[1]), w = gg.w * Z, h = gg.h * Z, r = sim && sim.parts[p.ref], sel = S.sel && S.sel.ref === p.ref;
      const fs = (px) => Math.max(7, px * Z) + "px system-ui, sans-serif";
      // pins and stubs (pin names go inside the body, drawn after it)
      const labels = []; S.vtext = ""; S.pic = false;
      gg.pins.forEach((pn, k) => { const [px, py] = toS(...pinPos(p, gg, k)), n = p.pins[pn.name], v = sim && n ? sim.netV(n) : NaN; const bx = pn.side === "l" ? sx : pn.side === "r" ? sx + w : px, by = pn.side === "t" ? sy : py;
        g.strokeStyle = n ? (sim ? vcol(v) : (dark ? "#90a4ae" : "#546e7a")) : (dark ? "#455a64" : "#b0bec5"); g.lineWidth = Math.max(1, 1.6 * Z); g.beginPath(); g.moveTo(bx, by); g.lineTo(px, py); g.stroke();
        const wsel = S.wire && S.wire.ref === p.ref && S.wire.pin === pn.name; if (sim && n && S.pinCur) flow(g, [[px, py], [bx, by]], S.pinCur(p.ref, n), Z); g.strokeStyle = n ? (sim ? vcol(v) : (dark ? "#90a4ae" : "#546e7a")) : (dark ? "#455a64" : "#b0bec5"); g.lineWidth = Math.max(1, 1.6 * Z);
        g.fillStyle = wsel ? "#fb8c00" : n ? g.strokeStyle : (dark ? "#0e1620" : "#fff"); g.beginPath(); g.arc(px, py, Math.max(2.5, 3.4 * Z), 0, 7); g.fill(); g.stroke();
        if (d.pins.length > 2 && d.sym !== "GND" && Z > 0.45) labels.push([pn.name, pn.side === "l" ? sx + 4 * Z : sx + w - 4 * Z, py + 3 * Z, pn.side === "l" ? "left" : "right"]);
        if (n && Z > 0.6 && !/^N\d+$/.test(n) && !(d.sym === "GND" && n === "GND")) { g.fillStyle = dark ? "#80cbc4" : "#00796b"; g.font = fs(8); g.textAlign = pn.side === "r" ? "left" : "right"; halo(g, n, pn.side === "r" ? px + 6 * Z : px - 6 * Z, py - 4 * Z, dark); } });
      // body
      if (d.sym === "GND") { g.strokeStyle = ink; g.lineWidth = Math.max(1, 2 * Z); for (let i = 0; i < 3; i++) { const yy = sy + (6 + i * 6) * Z, hw = (13 - i * 4.5) * Z; g.beginPath(); g.moveTo(sx + 15 * Z - hw, yy); g.lineTo(sx + 15 * Z + hw, yy); g.stroke(); } }
      else { const bright = r && r.bright ? r.bright() : 0; g.fillStyle = dark ? "#16222e" : "#ffffff"; g.strokeStyle = sel ? "#fb8c00" : (dark ? "#5c6f82" : "#90a4ae"); g.lineWidth = sel ? 2.5 : 1.2; roundRect(g, sx, sy, w, h, 6 * Z); g.fill(); g.stroke();
        if (d.cat === "Microcontrollers") { g.fillStyle = dark ? "#1b3a2a" : "#e8f5e9"; roundRect(g, sx + 1, sy + 1, w - 2, 14 * Z, 6 * Z); g.fill(); }
        symbol(g, p, d, sx, sy, w, h, Z, ink, r, bright, dark); const pic = S.pic = VIS.glyph(g, d, p, r, sx, sy, w, h, Z, dark, performance.now() / 1000); if (r) liveOverlay(g, p, d, sx, sy, w, h, Z, r, dark, pic); }
      g.fillStyle = mut; g.font = fs(8.5); for (const [t, lx, ly, al] of labels) { g.textAlign = al; g.fillText(t, lx, ly); }
      g.fillStyle = ink; g.font = "600 " + fs(10); g.textAlign = "left"; if (d.sym !== "GND") { const vt = S.vtext, wr = g.measureText(p.ref).width, wv = vt ? g.measureText(vt).width : 0, over = vt ? Math.max(0, wr + wv + 5 - w) / 2 : 0;   // side by side; when zoomed out the pair spreads evenly past both ends
        halo(g, p.ref, sx - over, sy - 4 * Z, dark); if (vt) { g.textAlign = "right"; g.fillStyle = dark ? "#ffe082" : "#5d4037"; halo(g, vt, sx + w + over, sy - 4 * Z, dark); } }
      if (d.pins.length > 2 || d.cat === "Microcontrollers") { g.textAlign = "center"; g.fillStyle = mut; let t = shortName(d), f = 9; const mcu = d.cat === "Microcontrollers", tw = w - (mcu ? 34 : 8) * Z; g.font = fs(f); if (g.measureText(t).width > tw) { if (d.gen) { while (t.length > 4 && g.measureText(t + "…").width > tw) t = t.slice(0, -1); t = t.trim() + "…"; } else t = d.id; g.font = fs(f); }   // the title stays inside the box
        while (f > 6 && g.measureText(t).width > tw) g.font = fs(--f); const up = Z < 0.72 && !S.vtext && (Z > 0.45 || /^(BLDC|STEP|SERVO|FAN|POT|RELAY|SOL)$/.test(d.sym) || S.pic);   // zoomed out there is no room above the first pins: the name goes beside the reference
        if (up) { g.font = "600 " + fs(10); const rx = sx + g.measureText(p.ref).width + 5; g.font = fs(8.5); g.textAlign = "left"; halo(g, t, rx, sy - 4 * Z, dark); } else if (g.measureText(t).width <= w - 4) g.fillText(t, sx + w / 2, sy + Math.max(11 * Z, 8)); }
      if (Z > 0.5) { const what = VIS.sense(d, p, r); let lines = VIS.lines(d, p, r, sim); const own = what && lines.length && what.startsWith(lines[0]); if (own && !sel && /^(LDR|NTC|VR|SW)$/.test(d.sym) && d.id !== "REED" && lines.length > (r ? 1 : 0)) lines = lines.slice(1);   // these write what they feel above the part
        const nl = sel ? 4 : own && what.startsWith(lines[0]) ? 2 : 1; if (lines.length) { g.font = fs(8.5); g.textAlign = "left"; g.fillStyle = dark ? "#ffcc80" : "#bf360c"; lines.slice(0, nl).forEach((t, i) => { t = VIS.neat(t).slice(0, 56); const tx = Math.max(Math.min(sx, cv.clientWidth - g.measureText(t).width - 4), Math.min(sx, 4)), ty = sy + h + 12 * Z + i * Math.max(11 * Z, 9.5); halo(g, t, tx, ty, dark); }); /* stays on the screen and readable over wires */ } } }
    /* live state every part shows while running: the first input you set as a gauge, conduction of semiconductors,
       heat when a part dissipates more than it should, and a heartbeat on a running microcontroller */
    function liveOverlay(g, p, d, x, y, w, h, Z, r, dark, pic) { const sim = S.sim; if (!sim) return;
      const env = d.props.find((q) => q.env && !q.bool && !q.opts && q.min != null && q.max != null && q.max > q.min);
      if (env && !/^(POT|SW|LDR|NTC|VR)$/.test(d.sym) && !pic) { const v = +(p.props[env.k] != null ? p.props[env.k] : env.def), f = Math.max(0, Math.min(1, (v - env.min) / (env.max - env.min))); if (isFinite(f)) { const bx = x + 5 * Z, bw = w - 10 * Z, by = y + h - 5 * Z;
          g.fillStyle = dark ? "#263646" : "#e3eaf0"; g.fillRect(bx, by, bw, Math.max(2, 2.6 * Z)); g.fillStyle = "#00897b"; g.fillRect(bx, by, bw * f, Math.max(2, 2.6 * Z)); } }
      let pw = 0, imax = 0; for (const pn of d.pins) { const n = p.pins[pn]; if (!n) continue; const I = S.pinCur(p.ref, n); if (!isFinite(I)) continue; imax = Math.max(imax, Math.abs(I)); pw += I * sim.netV(n); }
      if (d.cat === "Semiconductors" && d.sym !== "LED" && imax > 1e-3) { const a = Math.min(1, 0.35 + 0.2 * Math.log10(imax / 1e-3)); g.save(); g.globalAlpha = a; g.fillStyle = "#fb8c00"; g.beginPath(); g.arc(x + w - 7 * Z, y + 7 * Z, Math.max(2.5, 3.5 * Z), 0, 7); g.fill(); g.restore(); }
      const rated = d.sym === "R" ? P.parseSI(String(p.props.P != null ? p.props.P : "0.25")) : /^(Passive|Sources|Actuators|Output|Microcontrollers|My parts)$/.test(d.cat) ? NaN : 1.5, heat = isFinite(rated) && rated > 0 ? pw / rated : 0;
      if (heat > 0.3) { g.save(); g.globalAlpha = Math.min(0.75, (heat - 0.3) * 0.6); g.strokeStyle = heat > 1 ? "#e53935" : "#ff9800"; g.lineWidth = Math.max(2, (heat > 1 ? 4 : 3) * Z); roundRect(g, x - 2, y - 2, w + 4, h + 4, 7 * Z); g.stroke(); g.restore(); }
      if (d.cat === "Microcontrollers" && S.run && S.uploaded !== false) { const on = Math.floor((S.animT || 0) * 2) % 2 === 0; g.fillStyle = on ? "#43a047" : (dark ? "#1b3a2a" : "#c8e6c9"); g.beginPath(); g.arc(x + w - 8 * Z, y + 7 * Z, Math.max(2.5, 3.2 * Z), 0, 7); g.fill(); }
      const m = r.mcu, lp = m && m.pins[m.bd.led], lit = lp && (lp.mode === "out" || lp.led) ? (lp.pwm ? lp.pwm.duty : lp.level ? 1 : 0) : 0;   // the LED on the board itself
      if (lit > 0.01) { const a = x + 9 * Z, b = y + 7 * Z; g.save(); g.fillStyle = "#ffb300"; g.globalAlpha = 0.35 * lit; g.beginPath(); g.arc(a, b, 8 * Z, 0, 7); g.fill(); g.globalAlpha = 0.3 + 0.7 * lit; g.beginPath(); g.arc(a, b, Math.max(2.5, 3.2 * Z), 0, 7); g.fill(); g.restore(); } }
    /* text with a soft outline: readable over wires */
    function halo(g, t, x, y, dark) { g.save(); g.strokeStyle = dark ? "rgba(14,22,32,.88)" : "rgba(248,250,252,.88)"; g.lineWidth = 3; g.lineJoin = "round"; g.strokeText(t, x, y); g.restore(); g.fillText(t, x, y); }
    const shortName = (d) => { if (d.name.length <= 22) return d.name; if (!d.gen) return d.id; const s = d.name.replace(/^Generic /, "").replace(/ \(.*$/, ""); return s.length > 22 ? s.slice(0, 21) + "…" : s[0].toUpperCase() + s.slice(1); };
    function roundRect(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
    function symbol(g, p, d, x, y, w, h, Z, ink, r, bright, dark) { const cx = x + w / 2, cy = y + h / 2; g.strokeStyle = ink; g.lineWidth = Math.max(1, 1.6 * Z); g.fillStyle = ink;
      const line = (pts) => { g.beginPath(); pts.forEach(([a, b], i) => (i ? g.lineTo(a, b) : g.moveTo(a, b))); g.stroke(); };
      const lab = (t) => { if (Z < 0.7) return;   // no room for words inside a small symbol
        g.font = Math.max(7, 9 * Z) + "px system-ui"; g.textAlign = "center"; g.fillStyle = ink; g.fillText(t, cx, y + h - 4 * Z); };
      const vlab = (t) => { S.vtext = String(t); };   // value above the part, opposite its reference
      const val = (k) => (p.props[k] != null ? p.props[k] : (d.props.find((q) => q.k === k) || {}).def);
      const pv = (k, u) => { if (String(val(k)).trim() === "") return "? " + u; const v = P.parseSI(String(val(k))); return isFinite(v) ? fmtSI(v, u) : String(val(k)) + " " + u; };   // value label, e.g. "4.7 kΩ"
      const senseLab = () => { const k = d.sym === "NTC" ? "T" : /^(LDR|VR)$/.test(d.sym) ? (d.props.find((q) => q.env) || {}).k : null; if (!k) return; vlab(k === "T" ? VIS.sense(d, p, r) : pv(k, (d.props.find((q) => q.k === k) || {}).unit).replace(" °", "°"));   // what it feels: temperature, light, force, bend
        const q = d.props.find((s) => s.k === k), v = +val(k), f = Math.max(0, Math.min(1, k === "lux" ? Math.log10(Math.max(v, 0.1) * 10) / 5 : (v - q.min) / (q.max - q.min))); if (!isFinite(f)) return; g.save(); g.lineWidth = Math.max(1, 1.4 * Z);
        if (k === "T") { g.globalAlpha = 0.35; g.fillStyle = VIS.heat(v); roundRect(g, x + 10 * Z, cy - 8 * Z, w - 20 * Z, 16 * Z, 5 * Z); g.fill(); }
        else if (k === "lux") { g.strokeStyle = "#ffb300"; g.globalAlpha = 0.25 + 0.75 * f; for (let i = 0; i < Math.round(1 + 4 * f); i++) { const a = x + (12 + 9 * i) * Z, b = y + 1 * Z; line([[a, b], [a + 6 * Z, b + 7 * Z]]); line([[a + 6 * Z, b + 7 * Z], [a + 2.5 * Z, b + 6 * Z]]); line([[a + 6 * Z, b + 7 * Z], [a + 5.5 * Z, b + 3.2 * Z]]); } }
        else if (k === "F" && f > 0) { g.strokeStyle = "#fb8c00"; g.lineWidth = Math.max(1.5, (1.5 + 3 * f) * Z); line([[cx, y - 2 * Z], [cx, cy - 4 * Z]]); line([[cx - 4 * Z, cy - 8 * Z], [cx, cy - 4 * Z], [cx + 4 * Z, cy - 8 * Z]]); }
        else if (k === "ang") { const a = v * Math.PI / 180, n = 12; g.strokeStyle = "#fb8c00"; g.lineWidth = Math.max(1.5, 2 * Z); let X = x + 12 * Z, Y = cy + 11 * Z, th = 0; const P0 = [[X, Y]]; for (let i = 0; i < n; i++) { X += 3.6 * Z * Math.cos(th); Y -= 3.6 * Z * Math.sin(th); th += a / n; P0.push([X, Y]); } line(P0); } g.restore(); g.strokeStyle = ink; g.fillStyle = ink; };
      switch (d.sym) {
        case "SEG7": { const L = r && r.seg ? r.seg() : [], sx = cx - 9 * Z, sy = y + 18 * Z, W = 18 * Z, H = Math.min(h - 30 * Z, 34 * Z) / 2;
          const S7 = [[[0, 0], [1, 0]], [[1, 0], [1, 1]], [[1, 1], [1, 2]], [[0, 2], [1, 2]], [[0, 1], [0, 2]], [[0, 0], [0, 1]], [[0, 1], [1, 1]]]; g.lineCap = "round";
          S7.forEach((sg, i) => { const lit = (L[i] || 0) > 0.05; g.strokeStyle = lit ? "#ff3d3d" : (dark ? "#3a2a2a" : "#f1d6d6"); g.lineWidth = Math.max(2, 4 * Z); line(sg.map(([a, b]) => [sx + a * W, sy + b * H])); });
          g.fillStyle = (L[7] || 0) > 0.05 ? "#ff3d3d" : (dark ? "#3a2a2a" : "#f1d6d6"); g.beginPath(); g.arc(sx + W + 5 * Z, sy + 2 * H, 2.2 * Z, 0, 7); g.fill(); g.lineCap = "butt"; break; }
        case "VR": { senseLab(); const n = 6, a = x + 12 * Z, b = x + w - 12 * Z; const pts = [[x, cy], [a, cy]]; for (let i = 0; i < n; i++) pts.push([a + (b - a) * (i + 0.5) / n, cy + (i % 2 ? 5 : -5) * Z]); pts.push([b, cy], [x + w, cy]); line(pts);
          line([[cx - 12 * Z, cy + 9 * Z], [cx + 12 * Z, cy - 9 * Z]]); line([[cx + 12 * Z, cy - 9 * Z], [cx + 6 * Z, cy - 8 * Z]]); line([[cx + 12 * Z, cy - 9 * Z], [cx + 10 * Z, cy - 3 * Z]]); const fuse = (d.gen || d.id) === "FUSE"; if (fuse) vlab(pv("I", "A")); lab(fuse ? "FUSE" : d.gen ? "generic" : d.id); break; }
        case "R": case "NTC": case "LDR": { senseLab(); if (S.sim && d.sym === "R") { const I = S.pinCur(p.ref, p.pins[1]), dv = S.sim.netV(p.pins[1]) - S.sim.netV(p.pins[2]), Pr = P.parseSI(String(val("P"))) || 0.25, ht = isFinite(I) && isFinite(dv) ? Math.abs(I * dv) / Pr : 0;
            if (ht > 0.02) { g.save(); g.globalAlpha = Math.min(0.85, 0.15 + ht * 0.6); g.fillStyle = ht > 1 ? "#e53935" : "#ff9800"; roundRect(g, x + 10 * Z, cy - 7 * Z, w - 20 * Z, 14 * Z, 4 * Z); g.fill(); g.restore(); } }   // warms with I·V against its power rating
          const n = 6, a = x + 12 * Z, b = x + w - 12 * Z; const pts = [[x, cy], [a, cy]]; for (let i = 0; i < n; i++) pts.push([a + (b - a) * (i + 0.5) / n, cy + (i % 2 ? 5 : -5) * Z]); pts.push([b, cy], [x + w, cy]); line(pts); if (d.sym === "R") vlab(pv("R", "Ω")); else lab(d.sym); break; }
        case "C": case "CE": if (S.sim) { const vc = S.sim.netV(p.pins[d.pins[0]]) - S.sim.netV(p.pins[d.pins[1]]); if (isFinite(vc) && Math.abs(vc) > 0.01) { const f = Math.min(1, Math.sqrt(Math.abs(vc) / (Math.max(1, +P.parseSI(String(val("V"))) * 0.5) || 10))), hp = (2 + 7 * f) * Z;   // charge: plates fill with the voltage across them
            g.save(); g.fillStyle = vc > 0 ? "#e53935" : "#1e88e5"; g.fillRect(cx - 6 * Z, cy - hp, 3 * Z, 2 * hp); g.fillStyle = vc > 0 ? "#1e88e5" : "#e53935"; g.fillRect(cx + 3 * Z, cy - hp, 3 * Z, 2 * hp); g.restore(); } }
          line([[x, cy], [cx - 3 * Z, cy]]); line([[cx + 3 * Z, cy], [x + w, cy]]); line([[cx - 3 * Z, cy - 9 * Z], [cx - 3 * Z, cy + 9 * Z]]); line([[cx + 3 * Z, cy - 9 * Z], [cx + 3 * Z, cy + 9 * Z]]); if (d.sym === "CE") { g.font = 9 * Z + "px system-ui"; g.fillText("+", cx - 10 * Z, cy - 6 * Z); } vlab(pv("C", "F")); break;
        case "LED": {   // the lens fills with its colour and the glow and light arrows grow with the current
          const L = (r && r.draw && r.draw.color) || "#e53935", b = Math.max(0, Math.min(1.5, bright)), burnt = bright < 0, k1 = Math.min(1, b);
          if (b > 0.01) { const R0 = (12 + 18 * k1) * Z, gr = g.createRadialGradient(cx, cy, 1, cx, cy, R0); gr.addColorStop(0, L); gr.addColorStop(1, "rgba(0,0,0,0)"); g.save(); g.globalAlpha = 0.3 + 0.7 * k1; g.fillStyle = gr; g.beginPath(); g.arc(cx, cy, R0, 0, 7); g.fill(); g.restore(); }
          line([[x, cy], [cx - 6 * Z, cy]]); line([[cx + 6 * Z, cy], [x + w, cy]]);
          g.beginPath(); g.moveTo(cx - 6 * Z, cy - 8 * Z); g.lineTo(cx - 6 * Z, cy + 8 * Z); g.lineTo(cx + 6 * Z, cy); g.closePath(); g.save(); g.globalAlpha = burnt ? 1 : 0.12 + 0.88 * k1; g.fillStyle = burnt ? "#424242" : L; g.fill(); g.restore(); g.stroke(); line([[cx + 6 * Z, cy - 8 * Z], [cx + 6 * Z, cy + 8 * Z]]);
          g.save(); g.strokeStyle = b > 0.01 ? L : ink; g.fillStyle = g.strokeStyle; g.globalAlpha = b > 0.01 ? 1 : 0.5; g.lineWidth = Math.max(1, (1.2 + 1.2 * k1) * Z); const ln = (3 + 6 * k1) * Z;
          for (const o of [0, 5 * Z]) { const x0 = cx + 1 * Z + o, y0 = cy - 9 * Z, x1 = x0 + ln * 0.7, y1 = y0 - ln * 0.7; line([[x0, y0], [x1, y1]]); g.beginPath(); g.moveTo(x1 + 1.5 * Z, y1 - 1.5 * Z); g.lineTo(x1 - 2 * Z, y1 - 0.2 * Z); g.lineTo(x1 + 0.2 * Z, y1 + 2 * Z); g.fill(); } g.restore();
          if (burnt) { g.strokeStyle = "#c62828"; g.lineWidth = Math.max(1.5, 2 * Z); line([[cx - 8 * Z, cy - 9 * Z], [cx + 8 * Z, cy + 9 * Z]]); line([[cx - 8 * Z, cy + 9 * Z], [cx + 8 * Z, cy - 9 * Z]]); lab("burned"); } break; }
        case "BTN": case "SW": case "SPDT": { const on = r && r.closed ? r.closed() : d.sym === "BTN" ? !!S.pressed[p.ref] || p.props.held === true : !!(p.props.on === true || p.props.on === "true" || p.props.pos === true || p.props.pos === "true"); line([[x, cy], [cx - 10 * Z, cy]]); line([[cx + 10 * Z, cy], [x + w, cy]]); g.beginPath(); g.arc(cx - 10 * Z, cy, 2 * Z, 0, 7); g.arc(cx + 10 * Z, cy, 2 * Z, 0, 7); g.fill(); line(on ? [[cx - 10 * Z, cy - 2 * Z], [cx + 10 * Z, cy - 2 * Z]] : [[cx - 10 * Z, cy], [cx + 8 * Z, cy - 9 * Z]]); if (d.sym === "BTN") line([[cx, cy - (on ? 2 : 6) * Z], [cx, cy - 12 * Z]]); if (/^(TILT|FLOAT)$/.test(d.gen || d.id)) { const k = d.props.find((q) => q.env).k; vlab(k === "ang" ? val(k) + "°" : val(k) + " cm"); }   // moved by its slider, not by a tap
          else lab(sim() ? (d.sym === "BTN" ? "hold to press" : "tap") : ""); break; }
        case "M": case "BLDC": case "STEP": case "SERVO": case "FAN": case "VIB": {   // rotors turn with the simulated shaft angle
          const top = d.pins.length > 2 ? 7 * Z : 0;   // boxed parts carry a title at the top: keep the rotor below it
          const ang = r && r.angle ? r.angle() : 0, wsp = r && r.speed ? r.speed() : 0, live = !!r, R = Math.min(w * 0.24, (h - 2 * top) * 0.36), hot = "#fb8c00";
          const blur = Math.abs(wsp) > 25;   // faster than the screen can show: draw the motion as a blur with a direction arrow
          const sh = d.sym === "VIB" && Math.abs(wsp) > 5 ? Math.sin(ang) * 2 * Z : 0, ox = cx + sh, oy = cy + top + (d.sym === "VIB" ? Math.cos(ang * 1.3) * sh * 0.6 : 0);
          const at = (a, rr) => [ox + rr * Math.cos(a), oy - rr * Math.sin(a)];
          g.lineWidth = Math.max(1, 1.4 * Z); g.strokeStyle = ink; g.beginPath(); g.arc(ox, oy, R, 0, 7); g.stroke();
          g.save(); g.globalAlpha = blur ? 0.45 : 1; g.strokeStyle = hot; g.fillStyle = hot; g.lineWidth = Math.max(1.5, 2.2 * Z);
          if (d.sym === "FAN") { for (let k = 0; k < 5; k++) { const a = ang + k * 2 * Math.PI / 5; g.beginPath(); g.ellipse(...at(a, R * 0.52), R * 0.42, R * 0.16, -a, 0, 7); g.fill(); } }
          else if (d.sym === "VIB") { g.beginPath(); g.moveTo(ox, oy); g.arc(ox, oy, R * 0.8, -ang - Math.PI / 2, -ang + Math.PI / 2); g.closePath(); g.fill(); }
          else if (d.sym === "SERVO") { g.save(); g.globalAlpha = 0.35; g.setLineDash([2 * Z, 2 * Z]); g.strokeStyle = ink; g.lineWidth = 1; g.beginPath(); g.arc(ox, oy, R * 1.15, Math.PI, 2 * Math.PI); g.stroke(); g.restore();
            g.lineCap = "round"; g.lineWidth = Math.max(3, 4 * Z); line([[ox, oy], at(ang, R * 1.1)]); g.beginPath(); g.arc(...at(ang, R * 1.1), Math.max(2, 2.6 * Z), 0, 7); g.fill(); g.lineCap = "butt"; }
          else { const n = d.sym === "STEP" ? 10 : 3; g.beginPath(); g.arc(ox, oy, R * 0.62, 0, 7); g.stroke();
            for (let k = 0; k < n; k++) { const a = ang + k * 2 * Math.PI / n; line(d.sym === "STEP" ? [at(a, R * 0.62), at(a, R * 0.86)] : [at(a, R * 0.15), at(a, R * 0.62)]); }
            g.beginPath(); g.arc(...at(ang, R * 0.62), Math.max(1.5, 2.2 * Z), 0, 7); g.fill(); }
          g.restore();
          if (blur) { const dir = Math.sign(wsp), a0 = (performance.now() / 1000) * 6 * dir; g.save(); g.strokeStyle = "rgba(251,140,0,0.55)"; g.lineWidth = Math.max(2, 3 * Z);
            g.beginPath(); g.arc(ox, oy, R * 0.9, -a0, -a0 - dir * 1.6, dir > 0); g.stroke(); const [ex, ey] = at(a0 + dir * 1.6, R * 0.9), ta = a0 + dir * 1.6 + dir * Math.PI / 2;
            g.fillStyle = "rgba(251,140,0,0.8)"; g.beginPath(); g.moveTo(ex + 4 * Z * Math.cos(ta), ey - 4 * Z * Math.sin(ta)); g.lineTo(ex + 3 * Z * Math.cos(ta + 2.3), ey - 3 * Z * Math.sin(ta + 2.3)); g.lineTo(ex + 3 * Z * Math.cos(ta - 2.3), ey - 3 * Z * Math.sin(ta - 2.3)); g.fill(); g.restore(); }
          g.fillStyle = ink; g.beginPath(); g.arc(ox, oy, Math.max(1.5, R * 0.14), 0, 7); g.fill();
          if (d.pins.length === 2 && Z >= 0.7) { g.font = "600 " + Math.max(7, 9 * Z) + "px system-ui"; g.textAlign = "left"; g.fillStyle = ink; g.fillText(d.sym === "VIB" ? "VIB" : "M", x + 5 * Z, y + 12 * Z); }
          void live; break; }
        case "RELAY": {   // coil, pivoting armature and contacts: the armature moves with the simulated pull-in
          const ps = r && r.pos ? r.pos() : 0, hot = "#fb8c00", u = Math.min(w / 118, h / 71) * Z, ccx = cx, ccy = cy + 4 * u;
          const ex = ccx + 16 * u, yNC = ccy - 12 * u, yNO = ccy + 8 * u, tip = [ex - 2 * u, yNC + 2.5 * u + (yNO - yNC - 5 * u) * ps], piv = [ccx - 8 * u, ccy - 2 * u];
          g.lineWidth = Math.max(1, 1.3 * Z); g.strokeStyle = ps > 0 ? hot : ink; g.strokeRect(ccx - 22 * u, ccy - 8 * u, 10 * u, 18 * u); for (let k = 0; k < 4; k++) line([[ccx - 22 * u, ccy - 6 * u + k * 4.5 * u], [ccx - 12 * u, ccy - 3 * u + k * 4.5 * u]]);
          g.strokeStyle = ink; line([[ex, yNC], [ex + 6 * u, yNC]]); line([[ex, yNO], [ex + 6 * u, yNO]]);
          g.fillStyle = ps <= 0 ? hot : ink; g.beginPath(); g.arc(ex, yNC, Math.max(1.5, 2 * u), 0, 7); g.fill(); g.fillStyle = ps >= 1 ? hot : ink; g.beginPath(); g.arc(ex, yNO, Math.max(1.5, 2 * u), 0, 7); g.fill();
          g.strokeStyle = ps > 0 && ps < 1 ? hot : ink; g.lineWidth = Math.max(1.5, 2.4 * Z); line([piv, tip]); g.fillStyle = ink; g.beginPath(); g.arc(...piv, Math.max(1.5, 2 * u), 0, 7); g.fill();
          g.save(); g.setLineDash([2 * u, 2 * u]); g.lineWidth = 1; g.strokeStyle = ink; g.globalAlpha = 0.5; line([[ccx - 12 * u, ccy + 1 * u], [(piv[0] + tip[0]) / 2, (piv[1] + tip[1]) / 2]]); g.restore(); break; }
        case "SOL": {   // coil with a plunger that slides in as it pulls
          const ps = r && r.pos ? r.pos() : 0, hot = "#fb8c00", L0 = x + 12 * Z, L1 = x + 44 * Z, hh = 9 * Z;
          g.lineWidth = Math.max(1, 1.3 * Z); g.strokeStyle = ink; g.strokeRect(L0, cy - hh, L1 - L0, 2 * hh); for (let k = 0; k < 6; k++) line([[L0 + k * (L1 - L0) / 6, cy - hh], [L0 + (k + 0.6) * (L1 - L0) / 6, cy + hh]]);
          const pe = L1 - 18 * Z * ps; g.fillStyle = ps > 0 && ps < 1 ? hot : dark ? "#90a4ae" : "#78909c"; g.fillRect(pe - 14 * Z, cy - 4 * Z, 30 * Z, 8 * Z); g.strokeStyle = ps >= 1 ? hot : ink; g.strokeRect(pe - 14 * Z, cy - 4 * Z, 30 * Z, 8 * Z);
          g.strokeStyle = ink; g.lineWidth = 1; const sx0 = pe + 16 * Z, sx1 = x + w - 3 * Z; if (sx1 > sx0) { g.beginPath(); for (let k = 0; k <= 8; k++) { const xx = sx0 + (sx1 - sx0) * k / 8; g[k ? "lineTo" : "moveTo"](xx, cy + (k % 2 ? -4 : 4) * Z * (k && k < 8 ? 1 : 0)); } g.stroke(); } break; }
        case "L": { if (S.sim) { const I = S.pinCur(p.ref, p.pins[d.pins[0]]); if (isFinite(I) && Math.abs(I) > 1e-4) { const f = Math.min(1, 0.25 + 0.25 * Math.log10(Math.abs(I) / 1e-4)); g.save(); g.strokeStyle = "#26a69a"; g.globalAlpha = f; g.lineWidth = Math.max(1, 1.2 * Z);   // magnetic field grows with current
            for (const k of [1, 2]) { g.beginPath(); g.ellipse(cx, cy - 2 * Z, (w / 2 - 10 * Z) * (0.6 + 0.25 * k), (5 + 4 * k) * Z, 0, Math.PI, 2 * Math.PI); g.stroke(); } g.restore(); } }
          const n = 4; for (let i = 0; i < n; i++) { g.beginPath(); g.arc(x + 14 * Z + (w - 28 * Z) * (i + 0.5) / n, cy, (w - 28 * Z) / n / 2, Math.PI, 0); g.stroke(); } line([[x, cy], [x + 14 * Z, cy]]); line([[x + w - 14 * Z, cy], [x + w, cy]]); vlab(pv("L", "H")); break; }
        case "POT": { const n = 6, a = x + 17 * Z, b = x + w - 14 * Z, f = Math.max(0, Math.min(1, +val("pos") / 100)) || 0, pts = [[x, y + 20 * Z], [a, cy]]; void pts; const yy = cy + 4 * Z, zz = [[a, yy]];   // the wiper arrow follows the position
          for (let i = 0; i < n; i++) zz.push([a + (b - a) * (i + 0.5) / n, yy + (i % 2 ? 4 : -4) * Z]); zz.push([b, yy]); line(zz); const wx = a + (b - a) * f;
          g.strokeStyle = "#fb8c00"; g.fillStyle = "#fb8c00"; g.lineWidth = Math.max(1.5, 2 * Z); line([[wx, y + 14 * Z], [wx, yy - 6 * Z]]); g.beginPath(); g.moveTo(wx, yy - 4 * Z); g.lineTo(wx - 3 * Z, yy - 9 * Z); g.lineTo(wx + 3 * Z, yy - 9 * Z); g.fill();
          g.font = Math.max(7, 8 * Z) + "px system-ui"; g.textAlign = "center"; if (Z >= 0.6) g.fillText(Math.round(f * 100) + " %", cx, y + h - 4 * Z); break; }
        case "BAT": case "PSU": { line([[x, cy], [cx - 4 * Z, cy]]); line([[cx + 4 * Z, cy], [x + w, cy]]); g.lineWidth = Math.max(1.5, 2.2 * Z); line([[cx - 4 * Z, cy - 10 * Z], [cx - 4 * Z, cy + 10 * Z]]); g.lineWidth = Math.max(2.5, 4 * Z); line([[cx + 4 * Z, cy - 5 * Z], [cx + 4 * Z, cy + 5 * Z]]);
          const soc = p.props.soc != null ? +p.props.soc / 100 : NaN, I = S.sim ? -S.pinCur(p.ref, p.pins[d.pins[0]]) : NaN, lim = d.sym === "PSU" ? P.parseSI(String(val("I"))) : P.parseSI(String(val("Imax")));
          const lv = isFinite(soc) ? soc : isFinite(I) && lim > 0 ? Math.min(1, Math.abs(I) / lim) : NaN;   // charge left (cells) or the share of the current limit in use
          if (isFinite(lv)) { const bx = x + w - 16 * Z, bh = h - 8 * Z; g.strokeStyle = ink; g.lineWidth = 1; g.strokeRect(bx, y + 4 * Z, 8 * Z, bh); g.fillStyle = isFinite(soc) ? (lv < 0.2 ? "#e53935" : "#43a047") : (lv > 0.98 ? "#e53935" : "#fb8c00"); g.fillRect(bx + 1, y + 4 * Z + bh * (1 - lv), 8 * Z - 2, bh * lv); }
          g.font = Math.max(7, 8 * Z) + "px system-ui"; g.textAlign = "left"; g.fillStyle = ink; if (Z >= 0.7) g.fillText(d.sym === "PSU" ? "PSU" : "+", x + 4 * Z, y + 10 * Z); break; }
        case "LCD": {   // the glass: 5×8 cells, backlight, contrast, cursor and blink as the controller has them
          const L = r && r.lcd, cols = p.props.size === "20×4" ? 20 : 16, rows = p.props.size === "20×4" ? 4 : 2, on = r && r.lcdOn && r.lcdOn(), bl = on && r.backlight(), k = on ? r.contrast() : 0;
          const gx = x + 40 * Z, gy = y + 18 * Z, gw = w - 48 * Z, gh = h - 30 * Z, cw = gw / cols, chh = gh / rows;
          g.fillStyle = bl ? (dark ? "#3d7bd9" : "#4f8ef0") : (dark ? "#1c2c44" : "#2d3e5a"); roundRect(g, gx - 3 * Z, gy - 3 * Z, gw + 6 * Z, gh + 6 * Z, 3 * Z); g.fill();
          const pixOn = `rgba(235,245,255,${(0.15 + 0.85 * k).toFixed(2)})`, pixOff = `rgba(255,255,255,${(0.03 + Math.max(0, k - 0.75) * 0.5).toFixed(2)})`;   // too much contrast shows the unlit dots
          const V = L && on ? (L.inited ? L.view() : null) : null, cur = L && on && L.disp && (L.cursor || L.blink) ? L.cursorPos() : null, blinkOn = Math.floor((S.animT || 0) / 0.4096) % 2 === 0;
          const dot = (cx0, cy0, bits) => { const pw = cw / 6, ph = chh / 9; for (let yy = 0; yy < 8; yy++) for (let xx = 0; xx < 5; xx++) { g.fillStyle = bits && (bits[yy] >> (4 - xx)) & 1 ? pixOn : pixOff; g.fillRect(cx0 + xx * pw + pw * 0.5, cy0 + yy * ph + ph * 0.5, pw * 0.85, ph * 0.85); } };
          for (let rr = 0; rr < rows; rr++) for (let cc = 0; cc < cols; cc++) { const cx0 = gx + cc * cw, cy0 = gy + rr * chh;
            if (!on || !L) { dot(cx0, cy0, null); continue; }
            if (!L.inited) { dot(cx0, cy0, rr === 0 || (rows === 4 && rr === 2) ? [31, 31, 31, 31, 31, 31, 31, 31] : null); continue; }   // power-on: the top line shows solid blocks
            if (!L.disp) { dot(cx0, cy0, null); continue; }
            const ch = V[rr][cc]; let bits = null;
            if (ch < 16) bits = Array.from(L.cgram.slice((ch & 7) * 8, (ch & 7) * 8 + 8));
            const here = cur && cur[0] === rr && cur[1] === cc; if (here) { bits = bits ? bits.slice() : [0, 0, 0, 0, 0, 0, 0, 0]; if (L.blink && blinkOn) bits = [31, 31, 31, 31, 31, 31, 31, 31]; else if (L.cursor) bits[7] = 31; }
            dot(cx0, cy0, bits);
            if (ch >= 16 && ch !== 0x20 && !(here && L.blink && blinkOn)) { g.fillStyle = pixOn; g.font = `bold ${Math.min(chh * 0.72, cw * 1.3).toFixed(1)}px ui-monospace, monospace`; g.textAlign = "center"; g.fillText(ch >= 0x20 && ch < 0x7f ? String.fromCharCode(ch) : ch === 0xdf ? "°" : ch === 0x7e ? "→" : ch === 0x7f ? "←" : "▯", cx0 + cw * 0.45, cy0 + chh * 0.74); } }
          g.fillStyle = dark ? "#9e9e9e" : "#455a64"; g.font = Math.max(6, 7 * Z) + "px system-ui"; g.textAlign = "left"; g.fillText("I2C", x + w - 22 * Z, y + 12 * Z); break; }
        case "NEO": {   // each LED drawn in the colour it was last sent
          const px = r && r.pixels ? r.pixels() : null, nn = Math.max(1, Math.min(144, Math.round(+p.props.n || 8))), per = Math.min(nn, 16), sz = 14 * Z;
          for (let i = 0; i < nn; i++) { const rr = Math.floor(i / 16), cc = rr % 2 ? per - 1 - (i % 16) : i % 16, ex = x + 36 * Z + cc * sz + sz / 2, ey = y + 22 * Z + rr * sz + sz / 2, c = px ? px[i] : [0, 0, 0], lum = Math.max(c[0], c[1], c[2]);
            g.fillStyle = dark ? "#11161c" : "#263238"; g.fillRect(ex - sz * 0.45, ey - sz * 0.45, sz * 0.9, sz * 0.9);
            if (lum > 0) { const s2 = 255 / Math.max(lum, 1), col = `rgb(${Math.round(c[0] * s2)},${Math.round(c[1] * s2)},${Math.round(c[2] * s2)})`, a = 0.35 + 0.65 * Math.sqrt(lum / 255);
              g.save(); g.globalAlpha = a * 0.55; g.fillStyle = col; g.beginPath(); g.arc(ex, ey, sz * 0.8, 0, 7); g.fill(); g.globalAlpha = a; g.beginPath(); g.arc(ex, ey, sz * 0.32, 0, 7); g.fill(); g.restore(); }
            else { g.fillStyle = "#eceff1"; g.globalAlpha = 0.25; g.beginPath(); g.arc(ex, ey, sz * 0.22, 0, 7); g.fill(); g.globalAlpha = 1; } }
          break; }
        case "BUZZ": { g.beginPath(); g.arc(cx - 8 * Z, cy, 9 * Z, 0, 7); g.stroke(); const f = r && r.sound ? r.sound() : 0;
          if (f > 0) { const ph = (performance.now() / 350) % 1; g.save(); g.strokeStyle = "#fb8c00"; g.lineWidth = Math.max(1, 1.6 * Z); for (let k = 0; k < 3; k++) { const q = (k + ph) / 3; g.globalAlpha = 1 - q; g.beginPath(); g.arc(cx - 8 * Z, cy, (11 + q * 18) * Z, -0.7, 0.7); g.stroke(); } g.restore(); }
          g.font = Math.max(7, 8 * Z) + "px system-ui"; g.textAlign = "left"; g.fillStyle = ink; if (Z >= 0.7) g.fillText(f > 0 ? fmtSI(f, "Hz") : "BUZZ", x + 4 * Z, y + 10 * Z); break; }
        case "ARM": {   // pivot, arm at its real angle (0 = forward, + up), hand at the end
          const th = r && r.angle ? r.angle() : 0, px = cx - 6 * Z, py = cy + 4 * Z, L = 30 * Z, ex = px + L * Math.cos(th), ey = py - L * Math.sin(th);
          g.save(); g.lineCap = "round"; g.strokeStyle = dark ? "#cfd8dc" : "#78909c"; g.lineWidth = 6 * Z; line([[px, py], [ex, ey]]);
          g.fillStyle = "#e0b84a"; g.save(); g.translate(ex, ey); g.rotate(-th); g.fillRect(-2 * Z, -6 * Z, 7 * Z, 12 * Z); g.restore();
          g.fillStyle = dark ? "#eceff1" : "#37474f"; g.beginPath(); g.arc(px, py, 3.5 * Z, 0, 7); g.fill(); g.restore(); break; }
        case "PED": {   // gold block with the coin (lifted coins float above it)
          const on = r && r.coin ? r.coin() : true; g.fillStyle = "#f2c230"; g.fillRect(cx - 16 * Z, cy, 32 * Z, 14 * Z); g.strokeStyle = "#a07a10"; g.lineWidth = 1; g.strokeRect(cx - 16 * Z, cy, 32 * Z, 14 * Z);
          g.fillStyle = "#ffd54f"; g.strokeStyle = "#b8860b"; g.beginPath(); g.ellipse(cx, on ? cy - 2 * Z : cy - 16 * Z, 11 * Z, 3.5 * Z, 0, 0, 7); g.fill(); g.stroke();
          if (!on) { g.fillStyle = "#4a3b10"; g.beginPath(); g.arc(cx, cy + 3 * Z, 2.5 * Z, 0, 7); g.fill(); } break; }
        case "GATE": {   // LED → beam → LDR across the slot; a coin breaks the beam
          const bl = r && r.blocked ? r.blocked() : false, lit = r && r.bright ? r.bright() : 0, gy = cy + 4 * Z, lx = cx - 16 * Z, rx = cx + 16 * Z;
          g.fillStyle = lit > 0.05 ? "#ff3030" : (dark ? "#4a2020" : "#f3c6c6"); g.beginPath(); g.arc(lx, gy, 4 * Z, 0, 7); g.fill();
          if (lit > 0.05 && !bl) { g.save(); g.strokeStyle = "rgba(255,60,60,0.8)"; g.setLineDash([3 * Z, 2 * Z]); g.lineWidth = 1.5 * Z; line([[lx + 4 * Z, gy], [rx - 4 * Z, gy]]); g.restore(); }
          g.strokeStyle = ink; g.lineWidth = 1; g.strokeRect(rx - 3 * Z, gy - 4 * Z, 6 * Z, 8 * Z);
          if (bl) { g.fillStyle = "#ffd54f"; g.strokeStyle = "#b8860b"; g.beginPath(); g.arc(cx, gy, 7 * Z, 0, 7); g.fill(); g.stroke(); } break; }
        default: if (d.pins.length === 2) { line([[x, cy], [x + w, cy]]); lab(d.gen ? "generic" : d.id); } }
    }
    const sim = () => !!S.sim;

    /* ================================================================ pointer input */
    const pts = new Map(); let pinch = null;
    /* a press lasts at least 0.12 s of simulated time while running: a quick tap in a circuit that runs slower than real time is
       otherwise shorter than the code's debounce, or falls between two frames, and is missed */
    const MIN_PRESS = 0.12;
    function pressDown(ref, r) { S.rel = (S.rel || []).filter((q) => q.ref !== ref); S.pressed[ref] = true; S.pressT = S.pressT || {}; S.pressT[ref] = S.sim.t; r.press(true); }
    function pressUp(ref, r) { const until = (S.pressT && S.pressT[ref] != null ? S.pressT[ref] : -1) + MIN_PRESS; if (r && S.run && S.sim && S.sim.t < until) { S.rel = (S.rel || []).filter((q) => q.ref !== ref); S.rel.push({ ref, r, until, sim: S.sim }); return; } S.pressed[ref] = false; if (r) r.press(false); }
    function pressDue() { if (!S.rel || !S.rel.length) return; S.rel = S.rel.filter((q) => { if (q.sim !== S.sim) { S.pressed[q.ref] = false; return false; } if (S.run && S.sim.t < q.until) return true; S.pressed[q.ref] = false; q.r.press(false); return false; }); }
    function hitPin(sx, sy) { const R = Math.max(9, 8 * V.z); for (const p of S.proj.parts.slice().reverse()) { const g = geo(p); for (let k = 0; k < g.pins.length; k++) { const [px, py] = toS(...pinPos(p, g, k)); if (Math.hypot(px - sx, py - sy) < R) return { ref: p.ref, pin: g.pins[k].name }; } } return null; }
    function hitPart(sx, sy) { const [wx, wy] = toW(sx, sy); for (const p of S.proj.parts.slice().reverse()) { const g = geo(p); if (wx >= p.xy[0] - 4 && wx <= p.xy[0] + g.w + 4 && wy >= p.xy[1] - 14 && wy <= p.xy[1] + g.h + 4) return p; } return null; }
    function hitWire(sx, sy) { for (const [n, L] of nets()) for (const q of L) { const [px, py] = toS(...q.xy); if (Math.hypot(px - sx, py - sy) < 14) return n; } return null; }
    cv.addEventListener("pointerdown", (e) => { cv.setPointerCapture(e.pointerId); const r = cv.getBoundingClientRect(), sx = e.clientX - r.left, sy = e.clientY - r.top; pts.set(e.pointerId, [sx, sy]);
      if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), z: V.z, c: toW((a[0] + b[0]) / 2, (a[1] + b[1]) / 2) }; S.drag = null; return; }
      const pin = hitPin(sx, sy);
      if (pin && S.run) { const r1 = S.sim && S.sim.parts[pin.ref]; if (!(r1 && (r1.isBtn || r1.tap) && hitPart(sx, sy))) { locked("change the wiring"); S.sel = { ref: pin.ref }; renderSide(); S.drag = { pan: true, sx, sy, vx: V.x, vy: V.y }; draw(); return; } }   // on a small button the tap works the button
      if (pin && !S.run) { if (S.wire) { const A = S.wire; S.wire = null; if (A.ref !== pin.ref || A.pin !== pin.pin) { const C = A.corners || [];
            if (C.length) { S.proj.wires = (S.proj.wires || []).filter((w) => !((w.a.ref === A.ref && w.a.pin === A.pin && w.b.ref === pin.ref && w.b.pin === pin.pin) || (w.b.ref === A.ref && w.b.pin === A.pin && w.a.ref === pin.ref && w.a.pin === pin.pin))); S.proj.wires.push({ a: { ref: A.ref, pin: A.pin }, b: { ref: pin.ref, pin: pin.pin }, pts: C }); }
            connect(A, pin); note(`Wired ${A.ref}.${A.pin} ↔ ${pin.ref}.${pin.pin} (net ${netOf(pin.ref, pin.pin)})${C.length ? ` through ${C.length} corner${C.length > 1 ? "s" : ""}` : ""}`); } else note("Wire cancelled"); draw(); return; }
        S.wire = Object.assign({}, pin, { mx: sx, my: sy, corners: [] }); S.sel = { ref: pin.ref, pin: pin.pin }; renderSide(); note(`Tap empty space for each corner, then tap the pin to connect ${pin.ref}.${pin.pin} to. Tap the last corner again to remove it; tap ${pin.ref}.${pin.pin} again to cancel.`, 7000); draw(); return; }
      const p = hitPart(sx, sy);
      if (p) { const r2 = S.sim && S.sim.parts[p.ref];
        if (r2 && r2.isBtn) { pressDown(p.ref, r2); S.drag = { ref: p.ref, btn: true }; draw(); return; }
        if (r2 && r2.tap && S.run) { r2.tap(); S.sel = { ref: p.ref }; renderSide(); draw(); return; }
        S.sel = { ref: p.ref }; S.drag = S.run ? { pan: true, held: true, sx, sy, vx: V.x, vy: V.y } : { ref: p.ref, sx, sy, x0: p.xy[0], y0: p.xy[1], moved: false }; if (S.wire) S.wire = null; if (isMcu(p)) S.codeRef = p.ref; renderSide(); if (S.dock === "code") renderDock(); draw(); return; }
      if (S.wire) { const c = snap10(toW(sx, sy)), C = S.wire.corners, l = C[C.length - 1]; if (l && Math.hypot(l[0] - c[0], l[1] - c[1]) * V.z < 16) C.pop(); else C.push(c); draw(); return; }   // tap the last corner again to take it back   // a corner, like the next point of a sketched line
      const n = hitWire(sx, sy); S.sel = n ? { net: n } : null; renderSide();
      S.drag = { pan: true, sx, sy, vx: V.x, vy: V.y }; draw(); });
    cv.addEventListener("pointermove", (e) => { const r = cv.getBoundingClientRect(), sx = e.clientX - r.left, sy = e.clientY - r.top; if (pts.has(e.pointerId)) pts.set(e.pointerId, [sx, sy]);
      if (pinch && pts.size === 2) { const [a, b] = [...pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); V.z = Math.max(0.2, Math.min(3, pinch.z * d / pinch.d)); const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; V.x = pinch.c[0] - m[0] / V.z; V.y = pinch.c[1] - m[1] / V.z; draw(); return; }
      if (S.wire) { S.wire.mx = sx; S.wire.my = sy; draw(); }
      const D = S.drag; if (!D || D.btn) return;
      if (D.pan) { if (D.held && Math.hypot(sx - D.sx, sy - D.sy) > 8) { D.held = false; locked("move parts"); } V.x = D.vx - (sx - D.sx) / V.z; V.y = D.vy - (sy - D.sy) / V.z; draw(); return; }
      const p = S.proj.parts.find((q) => q.ref === D.ref); if (!p) return; if (Math.hypot(sx - D.sx, sy - D.sy) > 4) D.moved = true;
      if (D.moved) { p.xy = [Math.round((D.x0 + (sx - D.sx) / V.z) / 10) * 10, Math.round((D.y0 + (sy - D.sy) / V.z) / 10) * 10]; draw(); } });
    const up = (e) => { pts.delete(e.pointerId); if (pts.size < 2) pinch = null; const D = S.drag; S.drag = null; if (!D) return;
      if (D.btn) { const r2 = S.sim && S.sim.parts[D.ref]; pressUp(D.ref, r2); draw(); return; }
      if (D.moved) saveAuto(); };
    cv.addEventListener("pointerup", up); cv.addEventListener("pointercancel", up);
    cv.addEventListener("wheel", (e) => { e.preventDefault(); const r = cv.getBoundingClientRect(), sx = e.clientX - r.left, sy = e.clientY - r.top, w0 = toW(sx, sy); V.z = Math.max(0.2, Math.min(3, V.z * Math.exp(-e.deltaY * 0.0015))); V.x = w0[0] - sx / V.z; V.y = w0[1] - sy / V.z; draw(); }, { passive: false });
    const onKey = (e) => { if (!document.body.contains(root)) return; const tg = e.target && e.target.tagName; if (tg === "INPUT" || tg === "TEXTAREA" || tg === "SELECT") return;
      if (e.key === "Backspace" && S.wire && S.wire.corners && S.wire.corners.length) { S.wire.corners.pop(); draw(); e.preventDefault(); return; }
      if ((e.key === "Delete" || e.key === "Backspace") && S.sel && S.sel.ref && !S.sel.pin) { delPart(S.sel.ref); e.preventDefault(); } else if (e.key === "Escape") { S.wire = null; S.sel = null; renderSide(); draw(); } else if (e.key === " ") { act("run"); e.preventDefault(); } };
    window.addEventListener("keydown", onKey);

    /* ================================================================ parts: add, delete */
    function addPart(type) { const d = LIB[type]; if (!d || locked("add parts")) return; const [cx, cy] = toW((cv.clientWidth || 600) / 2, (cv.clientHeight || 400) / 2), p = { ref: refOf(type), type, pins: type === "GND" ? { G: "GND" } : {}, props: {}, xy: [Math.round((cx - 40) / 10) * 10, Math.round((cy - 30) / 10) * 10] };
      for (const pr of d.props) p.props[pr.k] = pr.def; if (d.cat === "Microcontrollers") { const L = p.props.lang || MCU.BOARDS[type].langs[0]; p.props.code = X.template(type, L); S.codeRef = p.ref; }
      S.proj.parts.push(p); S.sel = { ref: p.ref }; if (window.innerWidth < 760) { S.showLib = false; root.classList.remove("ck-libon"); } changed(); note(d.gen ? `${p.ref} added: fill in its blank values, then wire its pins` : `${p.ref} added: tap one of its pins, then the pin to connect it to`); }
    function delPart(ref) { if (locked("delete parts")) return; S.proj.parts = S.proj.parts.filter((p) => p.ref !== ref); if (S.sel && S.sel.ref === ref) S.sel = null; if (S.codeRef === ref) S.codeRef = (S.proj.parts.find(isMcu) || {}).ref || null; changed(); }
    function dupPart(ref) { if (locked("add parts")) return; const p = S.proj.parts.find((q) => q.ref === ref); if (!p) return; const c = JSON.parse(JSON.stringify(p)); c.ref = refOf(p.type); c.pins = p.type === "GND" ? { G: "GND" } : {}; c.xy = [p.xy[0] + 40, p.xy[1] + 40]; S.proj.parts.push(c); S.sel = { ref: c.ref }; changed(); }

    /* ================================================================ library */
    function renderLib() { if (!S.showLib) { libEl.innerHTML = ""; return; } const gen = !!LS.get("fsm.circuit.generic", false), cats = [...new Set(P.ORDER.map((k) => LIB[k].cat))];
      libEl.innerHTML = `<div class="ck-lhead"><button class="btn pri ck-newpy" data-newpy="1">＋ New part (Python)</button><button class="btn ck-gentog${gen ? " on" : ""}" data-gentog aria-pressed="${gen}"><span>Generic components</span><b>${gen ? "Shown" : "Hidden"}</b></button>${gen ? `<p class="rb-tip ck-gentip">Blank forms: add one, then type the values of your own part. Every blank suggests a typical value.</p>` : ""}<input class="ck-q" type="search" placeholder="Search 180+ parts (e.g. mosfet, imu, 3.3 V)" value="${esc(S.q)}" aria-label="Search parts">
        <div class="rb-row"><select class="ck-cat" aria-label="Category"><option value="">All categories</option>${cats.map((c) => `<option ${S.cat === c ? "selected" : ""}>${esc(c)}</option>`).join("")}</select>
        <select class="ck-ph" aria-label="IC phase"><option value="">All phases</option>${[1, 2, 3, 4, 5, 6, 7].map((k) => `<option value="${k}" ${String(S.phase) === String(k) ? "selected" : ""}>Phase ${k}</option>`).join("")}</select></div></div><div class="ck-list"></div>
        <p class="ck-disc">Every part works in the simulation: wire it up and press Run. Educational models, not for safety-critical design.</p>`;
      const list = libEl.querySelector(".ck-list"); const fill = () => { const q = S.q.trim().toLowerCase().split(/\s+/).filter(Boolean);
        const items = (gen ? P.ORDER.filter((k) => LIB[k].gen).concat(P.ORDER.filter((k) => !LIB[k].gen)) : P.ORDER).filter((k) => { const d = LIB[k]; if (d.gen && !gen) return false; if (S.cat && d.cat !== S.cat) return false; if (S.phase && String(d.phase || "") !== String(S.phase)) return false; const hay = (d.id + " " + d.name + " " + d.cat + " " + (d.desc || "")).toLowerCase(); return q.every((w) => hay.includes(w)); });
        list.innerHTML = items.map((k) => { const d = LIB[k]; return `<div class="ck-item${d.gen ? " gen" : ""}" data-k="${esc(k)}"><div><b>${esc(d.name)}</b></div><small>${esc(d.cat)}${d.phase ? " · phase " + d.phase : ""} · ${d.pins.length} pins${d.gen ? ` · ${plural(d.props.filter((q) => q.blank).length, "value")} to fill in` : ""}</small><div class="rb-row"><button class="btn pri" data-add="${esc(k)}">Add</button><button class="btn" data-info="${esc(k)}">Pinout & ratings</button>${d.custom ? `<button class="btn" data-edpy="${esc(k)}">Edit code</button>` : ""}</div></div>`; }).join("") || `<p class="rb-tip">No part matches.</p>`;
        list.querySelectorAll("[data-add]").forEach((b) => (b.onclick = () => addPart(b.dataset.add))); list.querySelectorAll("[data-info]").forEach((b) => (b.onclick = () => partInfo(b.dataset.info))); list.querySelectorAll("[data-edpy]").forEach((b) => (b.onclick = () => pyEditor(b.dataset.edpy))); };
      libEl.querySelector("[data-newpy]").onclick = () => pyEditor(null); libEl.querySelector("[data-gentog]").onclick = () => { LS.set("fsm.circuit.generic", !gen); renderLib(); libEl.querySelector("[data-gentog]").focus(); };
      fill(); applyLock(); libEl.querySelector(".ck-q").oninput = (e) => { S.q = e.target.value; fill(); applyLock(); }; libEl.querySelector(".ck-cat").onchange = (e) => { S.cat = e.target.value; fill(); applyLock(); }; libEl.querySelector(".ck-ph").onchange = (e) => { S.phase = e.target.value; fill(); applyLock(); }; }
    function partInfo(k) { const d = LIB[k]; modal(`<h3>${esc(d.name)} </h3><p>${esc(d.desc || "")}</p>
      <h4>Pinout (${d.pins.length})</h4><div class="ck-pins">${d.pins.map((p, i) => `<span><i>${i + 1}</i>${esc(p)}</span>`).join("")}</div>
      ${d.props.length ? `<h4>Settings</h4><table class="rb-mat">${d.props.filter((p) => !p.code).map((p) => `<tr><td style="text-align:left">${esc(p.label)}</td><td>${p.blank ? "typical " + esc(p.typ) : esc(p.def)} ${esc(p.unit || "")}</td><td style="text-align:left">${p.env ? "live" : p.blank ? "blank" : ""}</td></tr>`).join("")}</table>` : ""}
      <div class="rb-row"><button class="btn pri" data-m="add">Add to circuit</button><button class="btn" data-m="close">Close</button></div>`, (b, close) => { if (b === "add") { addPart(k); close(); } else close(); }); }

    /* ================================================================ value helpers */
    const E12 = [1, 1.2, 1.5, 1.8, 2.2, 2.7, 3.3, 3.9, 4.7, 5.6, 6.8, 8.2];
    const isNum = (pr) => !pr.opts && !pr.bool && !pr.code && pr.k !== "code" && !(pr.env && pr.min != null) && pr.def !== "" && pr.def != null && typeof pr.def !== "boolean" && isFinite(P.parseSI(pr.def));
    const logPos = (x, r) => (r && x > 0 ? Math.max(0, Math.min(1000, 1000 * Math.log10(x / r[0]) / Math.log10(r[1] / r[0]))) : 0);
    const e12Near = (x) => { const e = Math.floor(Math.log10(x) + 1e-9), m = x / Math.pow(10, e); let b = E12[0]; for (const q of E12.concat([10])) if (Math.abs(Math.log(q / m)) < Math.abs(Math.log(b / m))) b = q; return +(b * Math.pow(10, e)).toPrecision(3); };
    const e12Step = (x, dir) => { const L = []; for (let e = -13; e <= 10; e++) for (const q of E12) L.push(+(q * Math.pow(10, e)).toPrecision(3));
      if (dir > 0) return L.find((q) => q > x * 1.0001) || x; for (let i = L.length - 1; i >= 0; i--) if (L[i] < x / 1.0001) return L[i]; return x; };
    // 4700 -> "4.7k", 1e-7 -> "100n", 0.0022 -> "2.2m" (ASCII u for micro so it types on any keyboard)
    const toSI = (x) => { if (!isFinite(x)) return String(x); if (x === 0) return "0"; const a = Math.abs(x); for (const [s, p] of [[1e9, "G"], [1e6, "M"], [1e3, "k"], [1, ""], [1e-3, "m"], [1e-6, "u"], [1e-9, "n"], [1e-12, "p"]]) if (a >= s * 0.9995) return +(x / s).toPrecision(3) + p; return x.toExponential(2); };

    /* ================================================================ inspector */
    function renderSide() { if (!S.proj) return; const sel = S.sel; let h = "";
      if (!sel) { const n = S.proj.parts.length; h = `<h4>${esc(S.proj.name)}</h4><p class="rb-about">${n} part${n === 1 ? "" : "s"}. Open <b>＋ Parts</b> to add parts, tap a pin and then another pin to wire them, drag parts to move them. <b>Run</b> starts the simulation; buttons and switches work by tapping them.</p>${(() => { const e = S.proj.example && X.examples[S.proj.example]; if (!e) return "";   // the example's own story, and its video when it has one
            const v = e.video && /^https:\/\//.test(e.video.url) ? `<p class="rb-about"><a href="${esc(e.video.url)}" target="_blank" rel="noopener">▶ ${esc(e.video.label || "Watch the video")} ↗</a></p>` : "";
            return `<p class="rb-about">${esc(e.desc || "")}</p>${v}`; })()}
          <label class="rb-f">Circuit name<input data-n="name" value="${esc(S.proj.name)}" style="width:220px"></label>
          <div class="rb-row"><label class="rb-f">Ambient °C<input data-n="TA" value="${esc((S.proj.settings || {}).TA != null ? S.proj.settings.TA : 25)}"></label><label class="rb-f">Max time step<input data-n="dtMax" value="${esc((S.proj.settings || {}).dtMax || "1m")}"></label></div>${blankCount() ? `<p class="rb-tip">${plural(blankCount(), "value")} still blank in generic parts.</p><button class="btn pri" data-fillblanks>Fill blanks with typical values</button>` : ""}${avgParts().length ? (() => { const st = S.proj.settings || {}, v = st.pwmAsk === "no" ? (st.pwm === "avg" ? "avg" : "exact") : "ask";
            return `<label class="rb-f">Motor-driver PWM<select data-pwmmode>${[["ask", "Ask when I press Run"], ["avg", "Real time (averaged PWM)"], ["exact", "Exact PWM edges (slow)"]].map(([k, l]) => `<option value="${k}"${k === v ? " selected" : ""}>${l}</option>`).join("")}</select></label>`; })() : ""}
          <p class="rb-tip">Logic levels: 5 V boards (Uno) and 5 V TTL / CMOS parts, 3.3 V boards (Pico 2, ESP32-S3, STM32G431). The simulator warns when a 5 V signal reaches a pin that is not 5 V tolerant, when an input floats, when a part is driven past its rating.</p>`; }
      else if (sel.net) { const v = S.sim ? S.sim.netV(sel.net) : NaN, L = nets().get(sel.net) || []; h = `<h4>Net ${esc(sel.net)}</h4><p>${L.map((q) => esc(q.ref + "." + q.pin)).join(", ")}</p>${S.sim ? `<p>V = <b data-live="netv">${isFinite(v) ? v.toFixed(3) + " V" : "–"}</b></p>` : ""}
          <label class="rb-f">Rename the net<input data-rn="${esc(sel.net)}" value="${esc(sel.net)}"></label><div class="rb-row"><button class="btn" data-probe="${esc(sel.net)}">${S.probes.includes(sel.net) ? "Remove from scope" : "Show on the scope"}</button>${(S.proj.wires || []).some((w) => L.some((q) => q.ref === w.a.ref && q.pin === w.a.pin)) ? `<button class="btn" data-autor="${esc(sel.net)}">Auto-route (drop hand-drawn paths)</button>` : ""}</div>`; }
      else { const p = S.proj.parts.find((q) => q.ref === sel.ref); if (!p) { S.sel = null; return renderSide(); } const d = LIB[p.type];
        h = `<h4>${esc(p.ref)} · ${esc(d.name)} </h4><p class="rb-about">${esc(d.desc || "")}</p>
          <div class="ck-ro" data-live="ro"></div>
          <div class="rb-row">${d.cat === "Microcontrollers" ? `<button class="btn pri" data-x="code">Edit the program</button>` : ""}${d.custom ? `<button class="btn pri" data-x="py">Edit the part's Python</button>` : ""}${S.sim && S.sim.parts[p.ref] && S.sim.parts[p.ref].isBtn ? `<button class="btn" data-hold="1">Hold to press</button>` : ""}${S.sim && S.sim.parts[p.ref] && S.sim.parts[p.ref].turn ? `<button class="btn" data-turn="-1">⟲ turn</button><button class="btn" data-turn="1">⟳ turn</button>` : ""}${S.sim && S.sim.parts[p.ref] && S.sim.parts[p.ref].actions ? S.sim.parts[p.ref].actions.map((q, i) => `<button class="btn" data-act="${i}">${esc(q.label)}</button>`).join("") : ""}
            ${P.blanksOf(p).length ? `<button class="btn pri" data-x="typ">Fill ${plural(P.blanksOf(p).length, "blank")} with typical values</button>` : ""}<button class="btn" data-x="dup">Duplicate</button><button class="btn" data-x="del">Delete</button></div>
          <label class="rb-f">Reference<input data-ref="1" value="${esc(p.ref)}"></label>`;
        let hEnv = ""; const h0 = h.length;
        for (const pr of d.props) { if (pr.code || pr.k === "code") continue; const v = p.props[pr.k] != null ? p.props[pr.k] : pr.def, live = pr.env ? ` <i class="ck-live">live</i>` : "";
          if (pr.blank) { const e = P.fieldErr(pr, v); h += `<div class="ck-blank${e ? " need" : ""}" data-gk="${esc(pr.k)}"><label for="ckg_${esc(pr.k)}">${esc(pr.label)}${pr.unit ? ` <i>${esc(pr.unit)}</i>` : ""}</label><div class="ck-vr"><input id="ckg_${esc(pr.k)}" value="${esc(v)}" placeholder="typical ${esc(pr.typ)}" autocomplete="off" spellcheck="false">${e ? `<button class="btn" data-gt aria-label="Use the typical value ${esc(typTxt(pr))} for ${esc(pr.label)}">Use ${esc(pr.typ)}</button>` : ""}</div><div class="ck-verr">${e && e !== "blank" ? esc(e) : ""}</div></div>`; continue; }
          if (pr.bool && pr.env) hEnv += `<label class="ck-chk ck-env"><input type="checkbox" data-pk="${esc(pr.k)}" ${v === true || v === "true" ? "checked" : ""}> ${esc(pr.label)}</label>`;
          else if (pr.bool) h += `<label class="ck-chk"><input type="checkbox" data-pk="${esc(pr.k)}" ${v === true || v === "true" ? "checked" : ""}> ${esc(pr.label)}${live}</label>`;
          else if (pr.opts && pr.env) hEnv += `<label class="rb-f ck-env">${esc(pr.label)}<select data-pk="${esc(pr.k)}">${pr.opts.map((x) => `<option value="${esc(x)}" ${String(v) === String(x) ? "selected" : ""}>${esc(x)}</option>`).join("")}</select></label>`;
          else if (pr.opts) h += `<label class="rb-f">${esc(pr.label)}${live}<select data-pk="${esc(pr.k)}">${pr.opts.map((x) => `<option value="${esc(x)}" ${String(v) === String(x) ? "selected" : ""}>${esc(pr.k === "lang" ? LANG[x] || x : x)}</option>`).join("")}</select></label>`;
          else if (pr.env && pr.min != null && pr.max != null) hEnv += `<div class="rb-sl ck-env"><span>${esc(pr.label)}</span><input type="range" data-pk="${esc(pr.k)}" min="${pr.min}" max="${pr.max}" step="${pr.step || (pr.max - pr.min) / 200}" value="${esc(parseFloat(v) || 0)}" aria-label="${esc(pr.label)}"><span class="ck-ev"><input data-ek="${esc(pr.k)}" value="${esc(v)}" inputmode="decimal" aria-label="${esc(pr.label)} value"><i>${esc(pr.unit || "")}</i></span></div>`;
          else if (isNum(pr)) { const x = P.parseSI(v), hot = S.sim && S.sim.parts[p.ref] && S.sim.parts[p.ref].live && S.sim.parts[p.ref].live[pr.k];
            h += `<div class="ck-val" data-vk="${esc(pr.k)}"><div class="ck-vh"><span>${esc(pr.label)}</span>${hot ? ` <i class="ck-live" title="the simulation carries on with the new value">live</i>` : ""}<b data-vf="${esc(pr.k)}">${esc(P.fmtSI(x, pr.unit || ""))}</b></div>
              <div class="ck-vr">${pr.range ? `<button class="ck-mini ck-step" data-step="-1" aria-label="smaller standard value">−</button>` : ""}<input data-pk="${esc(pr.k)}" value="${esc(v)}" inputmode="text" autocomplete="off" spellcheck="false" aria-label="${esc(pr.label)}">${pr.range ? `<button class="ck-mini ck-step" data-step="1" aria-label="larger standard value">＋</button>` : ""}<span class="ck-u">${esc(pr.unit || "")}</span></div>
              ${pr.range ? `<input type="range" class="ck-log" data-log="${esc(pr.k)}" min="0" max="1000" step="1" value="${Math.round(logPos(x, pr.range))}" aria-label="${esc(pr.label)} (log scale)">` : ""}<div class="ck-verr" data-verr="${esc(pr.k)}"></div></div>`; }
          else h += `<label class="rb-f">${esc(pr.label)}${pr.unit ? " (" + esc(pr.unit) + ")" : ""}${live}<input data-pk="${esc(pr.k)}" value="${esc(v)}" style="width:${pr.k === "send" ? 220 : 110}px"></label>`; }
        if (hEnv) h = h.slice(0, h0) + `<h4>Inputs you set <i class="ck-live">${S.sim ? "live" : "before or during a run"}</i></h4><div class="ck-envs">${hEnv}</div><p class="rb-tip">What the part senses, or how you move it: drag a slider or type an exact value. Changes act on the running simulation at once.</p>` + (h.length > h0 ? `<h4>Settings</h4>` : "") + h.slice(h0);
        if (d.props.some((pr) => isNum(pr) && pr.range)) h += `<p class="rb-tip">Type values the way they are printed: 4.7k or 4k7, 100n, 10µ or 10u, 2.2m (milli), 1M or 1meg (mega). − and ＋ step through the standard E12 values; the slider sweeps decades.${S.run ? " Pause to change them." : S.sim ? " The simulation carries on with the new value." : ""}</p>`;
        h += `<h4>Pins</h4><table class="rb-mat ck-pt"><tr><th>Pin</th><th>Net</th><th>V</th><th></th></tr>${d.pins.map((pn) => { const n = p.pins[pn] || ""; return `<tr><td style="text-align:left">${esc(pn)}</td><td><input data-net="${esc(pn)}" value="${esc(n)}" placeholder="–" aria-label="net of ${esc(pn)}"></td><td data-pinv="${esc(pn)}">–</td><td>${n ? `<button class="ck-mini" data-probe="${esc(n)}" title="scope">${S.probes.includes(n) ? "◉" : "○"}</button><button class="ck-mini" data-unwire="${esc(pn)}" title="disconnect">✕</button>` : ""}</td></tr>`; }).join("")}</table>
          <p class="rb-tip">Type a net name to connect pins by name (pins with the same net name are wired together; GND is ground).</p>`; }
      side.innerHTML = h; applyLock(); liveUi(); const fb = side.querySelector("[data-fillblanks]"); if (fb) fb.onclick = fillAll;
      const pm = side.querySelector("[data-pwmmode]"); if (pm) pm.onchange = () => { S.proj.settings = Object.assign({}, S.proj.settings || {}); if (pm.value === "ask") { delete S.proj.settings.pwmAsk; S.pwmAsked = false; } else { S.proj.settings.pwm = pm.value; S.proj.settings.pwmAsk = "no"; } changed(); saveAuto(); };
      side.querySelectorAll("[data-n]").forEach((i) => (i.onchange = () => { const k = i.dataset.n; if (k === "name") S.proj.name = i.value; else { S.proj.settings = S.proj.settings || {}; S.proj.settings[k] = i.value; changed(); } saveAuto(); }));
      side.querySelectorAll("[data-rn]").forEach((i) => (i.onchange = () => { const v = i.value.trim().replace(/\s+/g, "_"); if (v && v !== i.dataset.rn) { rename(i.dataset.rn, v); S.sel = { net: v }; changed(); } }));
      side.querySelectorAll("[data-autor]").forEach((b) => (b.onclick = () => { const L = nets().get(b.dataset.autor) || []; S.proj.wires = (S.proj.wires || []).filter((w) => !L.some((q) => q.ref === w.a.ref && q.pin === w.a.pin)); note("Net " + b.dataset.autor + " is auto-routed again"); changed(); }));
      side.querySelectorAll("[data-probe]").forEach((b) => (b.onclick = () => { const n = b.dataset.probe; S.probes = S.probes.includes(n) ? S.probes.filter((x) => x !== n) : S.probes.concat([n]).slice(-6); S.proj.probes = S.probes.slice(); if (S.sim) X.trace(S.sim, S.probes.filter((q) => S.sim.netNode.has(q)), 40000); renderSide(); if (S.dock === "scope" || S.dock === "logic") renderDock(); }));
      const p = sel && sel.ref ? S.proj.parts.find((q) => q.ref === sel.ref) : null; if (!p) return; const d = LIB[p.type];
      side.querySelectorAll("[data-x]").forEach((b) => (b.onclick = () => { const x = b.dataset.x; if (x === "del") delPart(p.ref); else if (x === "typ") filled(P.fillTypical(p)); else if (x === "dup") dupPart(p.ref); else if (x === "py") pyEditor(p.type); else if (x === "code") { S.codeRef = p.ref; S.dock = "code"; renderDock(); } }));
      side.querySelectorAll("[data-hold]").forEach((b) => { const r2 = () => S.sim && S.sim.parts[p.ref]; b.onpointerdown = () => { if (r2()) { pressDown(p.ref, r2()); draw(); } }; b.onpointerup = b.onpointerleave = () => { if (r2() && S.pressed[p.ref]) { pressUp(p.ref, r2()); draw(); } }; });
      side.querySelectorAll("[data-act]").forEach((b) => (b.onclick = () => { const r2 = S.sim && S.sim.parts[p.ref]; if (r2 && r2.actions) { r2.actions[+b.dataset.act].fn(); draw(); } }));
      side.querySelectorAll("[data-turn]").forEach((b) => (b.onclick = () => { const r2 = S.sim && S.sim.parts[p.ref]; if (r2 && r2.turn) r2.turn(+b.dataset.turn); }));
      side.querySelectorAll("[data-gk]").forEach((box) => { const k = box.dataset.gk, pr = d.props.find((q) => q.k === k), inp = box.querySelector("input"), set = (v) => { const top = side.scrollTop; p.props[k] = v; changed(); side.scrollTop = top; };
        inp.onchange = () => { set(inp.value.trim()); }; inp.onkeydown = (e) => { if (e.key !== "Enter") return; const L = d.props.filter((q) => q.blank).map((q) => q.k), nx = L[L.indexOf(k) + 1]; e.preventDefault(); inp.blur(); const el2 = nx && side.querySelector(`[data-gk="${nx}"] input`); if (el2) el2.focus(); };
        const b = box.querySelector("[data-gt]"); if (b) b.onclick = () => set(pr.typ); });
      const refI = side.querySelector("[data-ref]"); if (refI) refI.onchange = () => { const v = refI.value.trim().replace(/\s+/g, ""); if (!v || S.proj.parts.some((q) => q.ref === v)) { refI.value = p.ref; return; } if (S.codeRef === p.ref) S.codeRef = v; p.ref = v; S.sel = { ref: v }; changed(); };
      side.querySelectorAll(".ck-val").forEach((box) => { const k = box.dataset.vk, pr = d.props.find((q) => q.k === k), inp = box.querySelector("[data-pk]"), sl = box.querySelector("[data-log]"), err = box.querySelector("[data-verr]"), fv = box.querySelector("[data-vf]");
        const commit = (txt, fin) => { const x = P.parseSI(txt); err.textContent = "";
          if (!isFinite(x)) { err.textContent = `“${txt}” is not a value: try 4.7k, 100n, 10µ or 2.2m`; inp.classList.add("bad"); return; }
          if (pr.range && x <= 0) { err.textContent = `${pr.label} must be above zero`; inp.classList.add("bad"); return; }
          inp.classList.remove("bad"); p.props[k] = txt; fv.textContent = P.fmtSI(x, pr.unit || ""); if (sl && document.activeElement !== sl) sl.value = Math.round(logPos(x, pr.range));
          if (pr.range && (x < pr.range[0] / 1.0001 || x > pr.range[1] * 1.0001)) err.textContent = `outside the usual ${P.fmtSI(pr.range[0], pr.unit || "")} – ${P.fmtSI(pr.range[1], pr.unit || "")}: used anyway`;
          const r2 = S.sim && S.sim.parts[p.ref], L = r2 && r2.live && r2.live[k];
          if (L) { L(x); draw(); saveAuto(); } else if (fin) changed(); else { draw(); saveAuto(); } };
        inp.onchange = () => commit(inp.value.trim(), true); inp.onkeydown = (e) => { if (e.key === "Enter") inp.blur(); };
        box.querySelectorAll("[data-step]").forEach((b) => (b.onclick = () => { const x = P.parseSI(inp.value); const y = e12Step(isFinite(x) && x > 0 ? x : P.parseSI(pr.def), +b.dataset.step); inp.value = toSI(y); commit(inp.value, true); }));
        if (sl) { const val = () => toSI(e12Near(Math.pow(10, Math.log10(pr.range[0]) + (+sl.value / 1000) * Math.log10(pr.range[1] / pr.range[0])))), live = !!(S.sim && S.sim.parts[p.ref] && S.sim.parts[p.ref].live && S.sim.parts[p.ref].live[k]);
          sl.oninput = () => { inp.value = val(); if (live) commit(inp.value, false); else { fv.textContent = P.fmtSI(P.parseSI(inp.value), pr.unit || ""); } };
          sl.onchange = () => { inp.value = val(); commit(inp.value, true); }; } });
      side.querySelectorAll("[data-ek]").forEach((i) => { const k = i.dataset.ek, pr = d.props.find((q) => q.k === k), sl = side.querySelector(`input[type=range][data-pk="${k}"]`);
        i.onkeydown = (e) => { if (e.key === "Enter") i.blur(); };
        i.onchange = () => { let x = P.parseSI(i.value); if (!isFinite(x)) { i.classList.add("bad"); return; } i.classList.remove("bad"); x = Math.max(pr.min, Math.min(pr.max, x)); i.value = String(+x.toPrecision(6)); sl.value = x; sl.dispatchEvent(new Event("change")); }; });
      side.querySelectorAll("[data-pk]").forEach((i) => { const k = i.dataset.pk, pr = d.props.find((q) => q.k === k); if (i.closest(".ck-val")) return;
        const apply = (fin) => { const v = i.type === "checkbox" ? i.checked : i.value; p.props[k] = v; const lbl = side.querySelector(`[data-pv="${k}"]`); if (lbl) lbl.textContent = v + " " + (pr.unit || ""); const eb = side.querySelector(`[data-ek="${k}"]`); if (eb && document.activeElement !== eb) eb.value = v;
          if (k === "lang" && d.cat === "Microcontrollers" && (!p.props.code || confirm("Load the starter program for " + (LANG[v] || v) + "? (Cancel keeps your code)"))) p.props.code = X.template(p.type, v);
          const r3 = S.sim && S.sim.parts[p.ref], L3 = r3 && r3.live && r3.live[k];
          if (pr.env && S.sim) { if (r3 && r3.env) r3.env(); S.sim.dirty = true; draw(); saveAuto(); } else if (L3) { L3(v); draw(); saveAuto(); } else if (fin) changed(); };
        if (i.type === "range") { i.oninput = () => apply(false); i.onchange = () => apply(!pr.env); } else i.onchange = () => apply(true); });
      side.querySelectorAll("[data-net]").forEach((i) => (i.onchange = () => { const v = i.value.trim().replace(/\s+/g, "_"); if (v) p.pins[i.dataset.net] = v; else delete p.pins[i.dataset.net]; changed(); }));
      side.querySelectorAll("[data-unwire]").forEach((b) => (b.onclick = () => disconnect(p.ref, b.dataset.unwire))); }
    function liveUi() { if (!S.proj) return; const sim = S.sim, sel = S.sel;
      if (sel && sel.ref) { const p = S.proj.parts.find((q) => q.ref === sel.ref), r = sim && sim.parts[sel.ref], ro = side.querySelector('[data-live="ro"]');
        if (ro) { let L = []; L = r ? VIS.lines(LIB[p.type], p, r, sim) : []; ro.innerHTML = sim ? (L.length ? L.filter(Boolean).map((t) => `<div>${esc(VIS.neat(t))}</div>`).join("") : "<div>–</div>") : `<div class="rb-tip">Run to see live values.</div>`; }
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
    const SC = () => { if (!S.proj.scope) S.proj.scope = {}; return S.proj.scope; };   // scope settings live in the circuit file: { win, tdiv, ymode, ymin, ymax, vdiv, trig, tsrc, tlev, tpos, grid }
    const winOpts = () => { const L = WINS.slice(); if (!L.some(([v]) => v === S.win)) L.push([S.win, fmtSI(S.win, "s")]); L.sort((a, b) => a[0] - b[0]); return L.map(([v, t]) => `<option value="${v}" ${S.win === v ? "selected" : ""}>${t}</option>`).join(""); };
    function renderScope() { const sc = SC(); if (sc.win > 0) S.win = sc.win;
      dbody.innerHTML = `<div class="rb-row">${probeOpts()}<label class="rb-f" style="flex-direction:row;align-items:center;gap:6px">Window<select data-win>${winOpts()}</select></label>
        ${S.probes.map((n, i) => `<span class="ck-chip" style="border-color:${COL[i]}"><button class="ck-mini" data-chs="${esc(n)}" title="Scale of ${esc(n)}">${esc(n)}${((SC().ch || {})[n] || {}).mode && SC().ch[n].mode !== "shared" ? " ↕" : ""}</button> <button class="ck-mini" data-rmp="${esc(n)}">✕</button></span>`).join("")}<button class="btn" data-sset>⚙ Settings</button><button class="btn${S.cur && S.cur.on ? " pri" : ""}" data-cur>⌖ Cursors</button><button class="btn${SC().view === "fft" ? " pri" : ""}" data-fft title="Switch between the time trace and the frequency spectrum (FFT)">${SC().view === "fft" ? "∿ Spectrum" : "⌇ Time"} ⇄</button><button class="btn${S.hold != null ? " pri" : ""}" data-hold>${S.hold != null ? "▶ Live" : "❚❚ Hold"}</button><button class="btn" data-csv>CSV</button></div>
        <canvas class="ck-scope" style="touch-action:none"></canvas><div class="ck-cur rb-tip" style="display:none;margin:2px 0"></div><table class="rb-mat ck-meas"></table>${!S.probes.length ? `<p class="rb-tip">Add a net, or tap ○ next to a pin in the inspector. Tip: slow the speed (1/100 ×) to watch fast signals.</p>` : ""}`; wireProbeUi(); dbody.querySelector("[data-win]").onchange = (e) => { S.win = +e.target.value; SC().win = S.win; saveAuto(); drawScope(); }; dbody.querySelector("[data-csv]").onclick = () => csvScope();
      dbody.querySelector("[data-sset]").onclick = () => scopeSettings();
      dbody.querySelectorAll("[data-chs]").forEach((b) => (b.onclick = () => scopeSettings(b.dataset.chs)));
      dbody.querySelector("[data-fft]").onclick = () => { const sc = SC(); sc.view = sc.view === "fft" ? "time" : "fft"; saveAuto(); renderScope(); };
      dbody.querySelector("[data-cur]").onclick = () => { S.cur = Object.assign({ a: 0.3, b: 0.7 }, S.cur || {}); S.cur.on = !S.cur.on; renderScope(); };
      const cvs = dbody.querySelector(".ck-scope"); let dragC = null;   // cursors on: drag the nearer cursor (tap moves it); cursors off: tap for settings, like every other graph
      const frac = (e) => { const r = cvs.getBoundingClientRect(), G = S.scopeGeo || { L: 46, R: r.width - 6 }; return Math.max(0, Math.min(1, (e.clientX - r.left - G.L) / (G.R - G.L))); };
      cvs.onpointerdown = (e) => { if (!(S.cur && S.cur.on)) { scopeSettings(); return; } const f = frac(e); dragC = Math.abs(f - S.cur.a) <= Math.abs(f - S.cur.b) ? "a" : "b"; S.cur[dragC] = f; cvs.setPointerCapture(e.pointerId); drawScope(); };
      cvs.onpointermove = (e) => { if (!dragC) return; S.cur[dragC] = frac(e); drawScope(); }; cvs.onpointerup = cvs.onpointercancel = () => { dragC = null; };
      dbody.querySelector("[data-hold]").onclick = () => { S.hold = S.hold != null ? null : (S.sim ? S.sim.t : 0); renderScope(); }; drawScope(); }
    function scopeSettings(focus) { const sc = SC(), v = (k, u) => (sc[k] != null && sc[k] !== "" ? esc(fmtSI(sc[k], u).replace(/\s/g, "")) : ""), nets0 = S.probes;
      modal(`<h3>Scope settings</h3>
        <h4>Time (x axis)</h4><div class="rb-row"><label class="rb-f">Window (s)<input data-k="win" value="${esc(fmtSI(S.win, "").trim())}" placeholder="20m" style="width:110px"></label><label class="rb-f">Time per division (s)<input data-k="tdiv" value="${v("tdiv", "")}" placeholder="auto" style="width:110px"></label><label class="rb-f">Trigger position (% of window)<input data-k="tpos" value="${sc.tpos != null ? sc.tpos : 10}" style="width:80px"></label></div>
        <h4>Voltage (y axis)</h4><div class="rb-row"><label class="rb-f">Limits<select data-k="ymode"><option value="auto" ${sc.ymode !== "man" ? "selected" : ""}>Auto (fit the traces)</option><option value="man" ${sc.ymode === "man" ? "selected" : ""}>Manual</option></select></label><label class="rb-f">Min (V)<input data-k="ymin" value="${sc.ymin != null ? sc.ymin : 0}" style="width:80px"></label><label class="rb-f">Max (V)<input data-k="ymax" value="${sc.ymax != null ? sc.ymax : 5}" style="width:80px"></label><label class="rb-f">Volts per division<input data-k="vdiv" value="${v("vdiv", "")}" placeholder="auto" style="width:90px"></label></div>
        <h4>Each signal's scale</h4>${nets0.length ? `<table class="rb-mat"><tr><th>signal</th><th>scale</th><th>min (V)</th><th>max (V)</th></tr>${nets0.map((n, i) => { const o = (sc.ch || {})[n] || {}; return `<tr${focus === n ? ' style="outline:2px solid #fb8c00"' : ""}><td style="text-align:left;color:${COL[i]}"><b>${esc(n)}</b></td><td><select data-cm="${esc(n)}"><option value="shared" ${!o.mode || o.mode === "shared" ? "selected" : ""}>Shared axis</option><option value="auto" ${o.mode === "auto" ? "selected" : ""}>Own, auto fit</option><option value="man" ${o.mode === "man" ? "selected" : ""}>Own, manual</option></select></td><td><input data-cmin="${esc(n)}" value="${o.min != null ? o.min : 0}" style="width:70px"></td><td><input data-cmax="${esc(n)}" value="${o.max != null ? o.max : 5}" style="width:70px"></td></tr>`; }).join("")}</table><p class="rb-tip">Own scales stack signals on one plot (like V/div and position on a bench scope); readings and cursors always show true volts.</p>` : `<p class="rb-tip">Add a net to the scope first.</p>`}
        <h4>Trigger</h4><div class="rb-row"><label class="rb-f">Edge<select data-k="trig"><option value="" ${!sc.trig ? "selected" : ""}>Off (free running)</option><option value="rise" ${sc.trig === "rise" ? "selected" : ""}>Rising</option><option value="fall" ${sc.trig === "fall" ? "selected" : ""}>Falling</option></select></label><label class="rb-f">Source<select data-k="tsrc">${nets0.map((n) => `<option ${sc.tsrc === n ? "selected" : ""}>${esc(n)}</option>`).join("") || "<option value=''>add a net first</option>"}</select></label><label class="rb-f">Level (V)<input data-k="tlev" value="${sc.tlev != null ? sc.tlev : 2.5}" style="width:80px"></label></div>
        <h4>Spectrum (FFT)</h4><div class="rb-row"><label class="rb-f">View<select data-k="view"><option value="time" ${sc.view !== "fft" ? "selected" : ""}>Time trace</option><option value="fft" ${sc.view === "fft" ? "selected" : ""}>Spectrum (FFT)</option></select></label><label class="rb-f">Points<select data-k="fftN">${[512, 1024, 2048, 4096, 8192, 16384].map((n) => `<option ${(sc.fftN || 2048) === n ? "selected" : ""}>${n}</option>`).join("")}</select></label><label class="rb-f">Window<select data-k="fftWin">${Object.entries(FFTW).map(([k, w]) => `<option value="${k}" ${(sc.fftWin || "hann") === k ? "selected" : ""}>${w[0]}</option>`).join("")}</select></label><label class="rb-f">Level<select data-k="fftY"><option value="db" ${sc.fftY !== "lin" ? "selected" : ""}>dBV (log)</option><option value="lin" ${sc.fftY === "lin" ? "selected" : ""}>V peak (linear)</option></select></label><label class="rb-f">Frequency axis<select data-k="fftX"><option value="lin" ${sc.fftX !== "log" ? "selected" : ""}>Linear</option><option value="log" ${sc.fftX === "log" ? "selected" : ""}>Log</option></select></label></div>
        <div class="rb-row"><label class="rb-f">Min frequency (Hz)<input data-k="fmin" value="${v("fmin", "")}" placeholder="auto" style="width:90px"></label><label class="rb-f">Max frequency (Hz)<input data-k="fmax" value="${v("fmax", "")}" placeholder="auto (fs/2)" style="width:100px"></label><label class="rb-f">Top (dBV)<input data-k="fdbTop" value="${sc.fdbTop != null ? sc.fdbTop : ""}" placeholder="auto" style="width:70px"></label><label class="rb-f">Range (dB)<input data-k="fdbRng" value="${sc.fdbRng != null ? sc.fdbRng : ""}" placeholder="100" style="width:70px"></label><label class="rb-f">Max (V, linear)<input data-k="fvMax" value="${v("fvMax", "")}" placeholder="auto" style="width:80px"></label></div>
        <p class="rb-tip">The spectrum uses the scope window: resolution Δf = 1 / window, top frequency = points / (2 × window). Hann suits most signals, Flat top reads amplitudes most exactly, Blackman-Harris shows small tones next to large ones, Rectangular only suits whole periods. dBV is dB relative to 1 V rms.</p>
        <h4>Display</h4><div class="rb-row"><label class="rb-f" style="flex-direction:row;align-items:center;gap:6px"><input type="checkbox" data-k="grid" ${sc.grid !== false ? "checked" : ""}>Grid</label><label class="rb-f" style="flex-direction:row;align-items:center;gap:6px"><input type="checkbox" data-k="dots" ${sc.dots ? "checked" : ""}>Mark the samples</label></div>
        <p class="rb-tip">Values take SI prefixes: 500u, 2m, 1.5k. A longer window keeps up to 40 000 samples per net.</p>
        <div class="rb-row"><button class="btn pri" data-m="ok">Apply</button><button class="btn" data-m="reset">Defaults</button><button class="btn" data-m="close">Cancel</button></div>`,
        (b, close) => { if (b === "close") return close(); const box = root.querySelector(".ck-mbox"), get = (k) => box.querySelector(`[data-k="${k}"]`), num = (k) => { const x = P.parseSI(String(get(k).value).trim()); return isFinite(x) ? x : null; };
          if (b === "reset") { S.proj.scope = { win: 0.02 }; S.win = 0.02; } else {
            const w = num("win"); if (w != null && w > 0) S.win = Math.min(60, Math.max(1e-6, w)); const n = Object.assign(sc, { win: S.win, tdiv: num("tdiv"), ymode: get("ymode").value, ymin: num("ymin"), ymax: num("ymax"), vdiv: num("vdiv"), trig: get("trig").value, tsrc: get("tsrc").value, tlev: num("tlev"), tpos: Math.max(0, Math.min(100, num("tpos") != null ? num("tpos") : 10)), grid: get("grid").checked, dots: get("dots").checked, view: get("view").value, fftN: +get("fftN").value, fftWin: get("fftWin").value, fftY: get("fftY").value, fftX: get("fftX").value, fmin: num("fmin"), fmax: num("fmax"), fdbTop: num("fdbTop"), fdbRng: num("fdbRng"), fvMax: num("fvMax") });
            if (n.fmax != null && n.fmin != null && n.fmax <= n.fmin) { note("Max frequency must be above min", 3000); return; }
            n.ch = n.ch || {}; for (const q of nets0) { const cm = box.querySelector(`[data-cm="${CSS.escape(q)}"]`); if (!cm) continue; const lo = P.parseSI(box.querySelector(`[data-cmin="${CSS.escape(q)}"]`).value), hi = P.parseSI(box.querySelector(`[data-cmax="${CSS.escape(q)}"]`).value);
              if (cm.value === "man" && !(hi > lo)) { note(q + ": max must be above min", 3000); return; } n.ch[q] = { mode: cm.value, min: isFinite(lo) ? lo : 0, max: isFinite(hi) ? hi : 5 }; }
            if (n.tdiv != null && n.tdiv <= 0) n.tdiv = null; if (n.vdiv != null && n.vdiv <= 0) n.vdiv = null; if (n.ymode === "man" && !(n.ymax > n.ymin)) { note("Max must be above min", 3000); return; } }
          saveAuto(); close(); renderScope(); }); }
    function wireProbeUi() { const a = dbody.querySelector("[data-addp]"); if (a) a.onchange = () => { if (!a.value) return; S.probes = S.probes.concat([a.value]).slice(-6); S.proj.probes = S.probes.slice(); if (S.sim) X.trace(S.sim, S.probes.filter((q) => S.sim.netNode.has(q)), 40000); renderDock(); };
      dbody.querySelectorAll("[data-rmp]").forEach((b) => (b.onclick = () => { S.probes = S.probes.filter((x) => x !== b.dataset.rmp); S.proj.probes = S.probes.slice(); renderDock(); })); }
    // ---- spectrum: even resampling (sample-and-hold of the trace), window, radix-2 FFT, single-sided amplitude in V peak
    const FFTW = { rect: ["Rectangular", [1], 1], hann: ["Hann", [0.5, 0.5], 2], bh: ["Blackman-Harris", [0.35875, 0.48829, 0.14128, 0.01168], 4], flat: ["Flat top", [0.21557895, 0.41663158, 0.277263158, 0.083578947, 0.006947368], 5] };
    function fftRe(x) { const n = x.length, re = Float64Array.from(x), im = new Float64Array(n);
      for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { const t = re[i]; re[i] = re[j]; re[j] = t; } }
      for (let len = 2; len <= n; len <<= 1) { const a = -2 * Math.PI / len, wr = Math.cos(a), wi = Math.sin(a); for (let i = 0; i < n; i += len) { let cr = 1, ci = 0; for (let k = 0; k < len / 2; k++) { const p = i + k, q = p + len / 2, tr = re[q] * cr - im[q] * ci, ti = re[q] * ci + im[q] * cr; re[q] = re[p] - tr; im[q] = im[p] - ti; re[p] += tr; im[p] += ti; const nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr; } } }
      return [re, im]; }
    function spectrum(w, t0, t1, N, wn) { if (!w || w.t.length < 3) return null; const T = t1 - t0, dt = T / N, x = new Float64Array(N); let j = 0, miss = 0, dc = 0;
      for (let k = 0; k < N; k++) { const t = t0 + (k + 0.5) * dt; while (j < w.t.length - 1 && w.t[j + 1] <= t) j++; if (t < w.t[0]) miss++; x[k] = w.v[j]; dc += x[k]; }
      if (miss > N * 0.1) return null; dc /= N; const [, a, hw] = FFTW[wn] || FFTW.hann; let sw = 0, sw2 = 0;
      for (let k = 0; k < N; k++) { let c = 0; a.forEach((ai, m) => (c += (m % 2 ? -ai : ai) * Math.cos(2 * Math.PI * m * k / N))); sw += c; sw2 += c * c; x[k] = (x[k] - dc) * c; }
      const [re, im] = fftRe(x), M = N / 2, P = new Float64Array(M + 1), A = new Float64Array(M + 1);   // P: |X|², A: peak amplitude of a tone centred in that bin
      for (let k = 0; k <= M; k++) { P[k] = re[k] * re[k] + im[k] * im[k]; A[k] = 2 * Math.sqrt(P[k]) / sw; } A[0] = Math.abs(dc);
      const lobe = (c) => { let e = 0, m1 = 0; for (let k = Math.max(1, c - hw); k <= Math.min(M, c + hw); k++) { e += P[k]; m1 += k * P[k]; } return [2 * Math.sqrt(e / (N * sw2)), e > 0 ? m1 / e : c]; };   // tone amplitude from the energy in its main lobe (Parseval), so it holds between bins
      let kp = 1; for (let k = 2; k <= M; k++) if (P[k] > P[kp]) kp = k; const [a1, kc] = lobe(kp), df = 1 / T;
      let h2 = 0; for (let h = 2; h <= 50; h++) { const c0 = Math.round(h * kc); if (c0 + hw > M) break; let kk = c0; for (let k = Math.max(1, c0 - 2); k <= Math.min(M, c0 + 2); k++) if (P[k] > P[kk]) kk = k; h2 += lobe(kk)[0] ** 2; }
      return { A, df, fs: N / T, dc, f1: kc * df, a1, thd: a1 > 1e-9 && kc >= 2 * hw + 1 ? Math.sqrt(h2) / a1 : NaN }; }   // harmonics closer than two lobe half-widths would overlap: THD needs more periods in the window
    function traceWin(n, a, b) { const tr = S.sim && S.sim.trace && S.sim.trace[n]; if (!tr || !tr.t.length) return null; const t1 = b != null ? b : S.sim.t, t0 = a != null ? a : t1 - S.win; let i0 = 0; while (i0 < tr.t.length - 1 && tr.t[i0] < t0) i0++; let i1 = tr.t.length; if (b != null) while (i1 > i0 + 1 && tr.t[i1 - 1] > t1) i1--; return { t: tr.t.slice(Math.max(0, i0 - 1), i1), v: tr.v.slice(Math.max(0, i0 - 1), i1), t0, t1 }; }
    // the shown window: live (ending now), held, or triggered (latest edge of the source through the level, placed at the trigger position)
    function scopeSpan() { const sc = SC(), now = S.sim ? (S.hold != null ? Math.min(S.hold, S.sim.t) : S.sim.t) : S.win, W = S.win; let t0 = now - W, tz = now, trig = false;
      const tr = sc.trig && sc.tsrc && S.sim && S.sim.trace && S.sim.trace[sc.tsrc];
      if (tr && tr.t.length > 1) { const lev = sc.tlev != null ? sc.tlev : 2.5, pre = W * (sc.tpos != null ? sc.tpos : 10) / 100, post = W - pre;
        for (let i = tr.t.length - 1; i > 0; i--) { const tc = tr.t[i]; if (tc > now - post) continue; if (tc - pre < tr.t[0]) break; const a = tr.v[i - 1], c = tr.v[i]; if (sc.trig === "rise" ? a < lev && c >= lev : a > lev && c <= lev) { t0 = tc - pre; tz = tc; trig = true; break; } } }
      return { t0, t1: t0 + W, tz, trig }; }
    function meas(w) { if (!w || w.t.length < 2) return null; let mn = Infinity, mx = -Infinity, area = 0, hi = 0; for (let i = 0; i < w.v.length; i++) { mn = Math.min(mn, w.v[i]); mx = Math.max(mx, w.v[i]); }
      const th = (mn + mx) / 2, up = []; for (let i = 1; i < w.t.length; i++) { const dt = w.t[i] - w.t[i - 1]; area += w.v[i - 1] * dt; if (w.v[i - 1] > th) hi += dt; if (w.v[i - 1] < th && w.v[i] >= th) up.push(w.t[i]); }
      const T = w.t[w.t.length - 1] - w.t[0], f = mx - mn > 0.2 && up.length > 2 ? (up.length - 1) / (up[up.length - 1] - up[0]) : 0; return { mn, mx, avg: T > 0 ? area / T : w.v[0], f, duty: T > 0 && f ? hi / T : NaN, now: w.v[w.v.length - 1] }; }
    const nice = (x) => { const p = Math.pow(10, Math.floor(Math.log10(x))); return [1, 2, 5, 10].map((m) => m * p).find((v) => v >= x * 0.999); };
    function drawSpec(g, W, H) { const sc = SC(), sp = scopeSpan(), N = sc.fftN || 2048, wn = sc.fftWin || "hann", db = sc.fftY !== "lin", lg = sc.fftX === "log";
      const key = [sp.t0, sp.t1, N, wn, S.probes.join(), S.probes.map((n) => (S.sim && S.sim.trace && S.sim.trace[n] ? S.sim.trace[n].t.length : 0)).join()].join("|");
      if (!S.specC || S.specC.key !== key) S.specC = { key, r: S.probes.map((n) => spectrum(traceWin(n, sp.t0, sp.t1), sp.t0, sp.t1, N, wn)) };
      const R = S.specC.r, any = R.find((r) => r), L = 50, B = 18, Rx = W - 6, df = any ? any.df : 1 / (sp.t1 - sp.t0), nyq = (N / 2) * df;
      const fmax = Math.min(nyq, sc.fmax > 0 ? sc.fmax : nyq), fmin = lg ? Math.max(df, sc.fmin > 0 ? sc.fmin : df) : (sc.fmin > 0 ? Math.min(sc.fmin, fmax * 0.99) : 0);
      const X = (f) => (lg ? L + Math.log(f / fmin) / Math.log(fmax / fmin) * (Rx - L) : L + (f - fmin) / (fmax - fmin) * (Rx - L)), Fx = (fr) => (lg ? fmin * Math.pow(fmax / fmin, fr) : fmin + fr * (fmax - fmin));
      const lev = (a) => (db ? 20 * Math.log10(Math.max(a, 1e-12) / Math.SQRT2) : a);   // dBV = dB re 1 V rms
      let y1, y0; if (db) { let top = -200; R.forEach((r) => r && r.A.forEach((a, k) => { if (k) top = Math.max(top, lev(a)); })); y1 = sc.fdbTop != null && isFinite(sc.fdbTop) ? sc.fdbTop : Math.ceil((top + 3) / 10) * 10; y0 = y1 - (sc.fdbRng > 0 ? sc.fdbRng : 100); }
      else { let top = 0; R.forEach((r) => r && r.A.forEach((a, k) => { if (k) top = Math.max(top, a); })); y0 = 0; y1 = sc.fvMax > 0 ? sc.fvMax : (top || 1) * 1.1; }
      const Y = (v) => H - B - (Math.max(y0, Math.min(y1, v)) - y0) / (y1 - y0) * (H - B - 8); S.scopeGeo = { L, R: Rx, W, Fx };
      g.font = "10px system-ui"; g.lineWidth = 1; g.strokeStyle = "#22394a"; g.fillStyle = "#8fb3c9"; g.textAlign = "right";
      const ys = db ? ((y1 - y0) > 120 ? 20 : 10) : nice((y1 - y0) / 5), yd = db ? 0 : Math.max(0, Math.ceil(-Math.log10(ys) + 0.01));
      for (let v = Math.ceil(y0 / ys - 1e-9) * ys; v <= y1 + ys * 1e-9; v += ys) { const y = Y(v); if (sc.grid !== false) { g.beginPath(); g.moveTo(L, y); g.lineTo(Rx, y); g.stroke(); } g.fillText(db ? v.toFixed(0) : v.toFixed(yd), L - 4, y + 3); }
      g.save(); g.translate(10, (H - B) / 2 + 4); g.rotate(-Math.PI / 2); g.textAlign = "center"; g.fillText(db ? "dBV" : "V peak", 0, 0); g.restore();
      const xt = []; if (lg) { for (let e = Math.floor(Math.log10(fmin)); e <= Math.ceil(Math.log10(fmax)); e++) for (const m of [1, 2, 5]) { const f = m * Math.pow(10, e); if (f >= fmin * 0.999 && f <= fmax * 1.001) xt.push([f, m === 1]); } }
      else { const st = nice((fmax - fmin) / 6); for (let f = Math.ceil(fmin / st - 1e-9) * st; f <= fmax * 1.0001; f += st) xt.push([f, true]); }
      g.textAlign = "center"; let lastX = -1e9; for (const [f, major] of xt) { const x = X(f); if (sc.grid !== false) { g.strokeStyle = major ? "#22394a" : "#182a37"; g.beginPath(); g.moveTo(x, 6); g.lineTo(x, H - B); g.stroke(); } if (x - lastX > 44) { g.fillText(fmtSI(f, "Hz"), Math.min(Rx - 16, Math.max(L + 12, x)), H - 5); lastX = x; } }
      g.strokeStyle = "#3b5568"; g.strokeRect(L, 6, Rx - L, H - B - 6);
      g.save(); g.beginPath(); g.rect(L, 6, Rx - L, H - B - 6); g.clip();
      R.forEach((r, i) => { if (!r) return; const col = new Map(); for (let k = lg ? 1 : 0; k < r.A.length; k++) { const f = k * df; if (f < fmin * 0.999 || f > fmax * 1.001) continue; const px = Math.round(X(f)), v = lev(r.A[k]); if (!col.has(px) || v > col.get(px)) col.set(px, v); }   // max per pixel column keeps every peak
        g.strokeStyle = COL[i]; g.lineWidth = 1.4; g.beginPath(); let st = true; for (const [px, v] of [...col.entries()].sort((p, q) => p[0] - q[0])) { if (st) { g.moveTo(px, Y(v)); st = false; } else g.lineTo(px, Y(v)); } g.stroke();
        if (r.f1 >= fmin && r.f1 <= fmax) { g.fillStyle = COL[i]; g.beginPath(); g.arc(X(r.f1), Y(lev(r.a1)), 3, 0, 7); g.fill(); } });
      const cu = S.cur, at = (r, f) => (r ? lev(r.A[Math.max(0, Math.min(r.A.length - 1, Math.round(f / df)))]) : NaN); let cr = null;
      if (cu && cu.on) { const fA = Fx(cu.a), fB = Fx(cu.b); cr = { fA, fB, vA: R.map((r) => at(r, fA)), vB: R.map((r) => at(r, fB)) };
        [[cu.a, "A", []], [cu.b, "B", [5, 3]]].forEach(([fr, nm, dash]) => { const x = L + fr * (Rx - L); g.strokeStyle = "#ffd54f"; g.lineWidth = 1.2; g.setLineDash(dash); g.beginPath(); g.moveTo(x, 6); g.lineTo(x, H - B); g.stroke(); g.setLineDash([]); g.fillStyle = "#ffd54f"; g.font = "bold 11px system-ui"; g.textAlign = "center"; g.fillText(nm, x + 7, H - B - 4); }); }
      g.restore(); g.font = "10px system-ui"; g.textAlign = "right"; g.fillStyle = "#8fb3c9";
      g.fillText(`${S.hold != null ? "HOLD · " : ""}FFT ${N} pts · ${(FFTW[wn] || FFTW.hann)[0]} · Δf ${fmtSI(df, "Hz")} · fs ${fmtSI(N * df, "Hz")}`, Rx - 4, 17);
      const u = db ? " dB" : " V", f3 = (v) => (isFinite(v) ? (db ? v.toFixed(1) : v.toFixed(3)) : "–");
      const cb = document.querySelector(".ck-cur"); if (cb) { const h = cr ? `<b>A</b> ${fmtSI(cr.fA, "Hz")} · <b>B</b> ${fmtSI(cr.fB, "Hz")} · <b>Δf</b> ${fmtSI(cr.fB - cr.fA, "Hz")}` : ""; if (cb.innerHTML !== h) cb.innerHTML = h; cb.style.display = cr ? "" : "none"; }
      const tb = document.querySelector(".ck-meas"); if (tb) { const h = S.probes.length ? `<tr><th>net</th>${cr ? `<th>at A (${db ? "dBV" : "V"})</th><th>at B</th><th>Δ (B−A)${u}</th>` : ""}<th>peak f</th><th>peak (V pk)</th><th>peak (dBV)</th><th>DC</th><th title="harmonics 2 to 50 (or up to fs/2)">THD</th></tr>` + S.probes.map((n, i) => { const r = R[i]; return `<tr><td style="text-align:left;color:${COL[i]}">${esc(n)}</td>${cr ? `<td>${f3(cr.vA[i])}</td><td>${f3(cr.vB[i])}</td><td>${f3(cr.vB[i] - cr.vA[i])}</td>` : ""}${r ? `<td>${fmtSI(r.f1, "Hz")}</td><td>${r.a1.toFixed(3)}</td><td>${(20 * Math.log10(Math.max(r.a1, 1e-12) / Math.SQRT2)).toFixed(1)}</td><td>${fmtSI(r.dc, "V")}</td><td>${isFinite(r.thd) ? (r.thd * 100).toFixed(1) + " %" : '<span title="Too few periods in the window to separate the harmonics: widen the window">– (widen window)</span>'}</td>` : `<td colspan="5">${S.sim ? "not enough data in the window yet" : "run to measure"}</td>`}</tr>`; }).join("") : ""; if (tb.__h !== h) { tb.innerHTML = h; tb.__h = h; } } }
    function drawScope() { const c = dbody.querySelector(".ck-scope"); if (!c) return; const W = c.clientWidth || 400, H = c.clientHeight || 160, dpr = Math.min(2, window.devicePixelRatio || 1); if (c.width !== Math.round(W * dpr)) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); }
      const g = c.getContext("2d"), dark = document.body.matches(".dark, .theme-dark"); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.fillStyle = dark ? "#0a1118" : "#0f1b24"; g.fillRect(0, 0, W, H);
      if (SC().view === "fft") return drawSpec(g, W, H);
      const sc = SC(), sp = scopeSpan(), ws = S.probes.map((n) => traceWin(n, sp.t0, sp.t1)); let y0 = 0, y1 = 0.5;
      if (sc.ymode === "man" && sc.ymax > sc.ymin) { y0 = sc.ymin; y1 = sc.ymax; } else { for (const w of ws) if (w) for (const v of w.v) { y0 = Math.min(y0, v); y1 = Math.max(y1, v); } y1 += (y1 - y0) * 0.08; }
      const L = 46, B = 18, t0 = sp.t0, t1 = sp.t1, X1 = (t) => L + (t - t0) / (t1 - t0) * (W - L - 6), Y = (v) => H - B - (v - y0) / (y1 - y0 || 1) * (H - B - 8);
      // each signal on the shared axis, or on its own scale (auto fit or manual min–max) drawn over the same plot
      const rg = ws.map((w, i) => { const o = (sc.ch || {})[S.probes[i]] || {}; if (o.mode === "man" && o.max > o.min) return [o.min, o.max, true]; if (o.mode === "auto" && w && w.v.length) { let a = Infinity, b = -Infinity; for (const v of w.v) { a = Math.min(a, v); b = Math.max(b, v); } const pad = (b - a) * 0.08 || 0.5; return [a - pad, b + pad, true]; } return [y0, y1, false]; });
      const Yc = (i, v) => H - B - (v - rg[i][0]) / (rg[i][1] - rg[i][0] || 1) * (H - B - 8);
      S.scopeGeo = { L, R: W - 6, W }; let axc = "#8fb3c9"; if (rg.length && rg.every((r) => r[2])) { y0 = rg[0][0]; y1 = rg[0][1]; axc = COL[0]; }   // nothing on the shared axis: the axis shows the first signal's own scale, in its colour
      // grid lines: every set increment from a round value (at most 60 lines), else 4 × 5 divisions
      const ticks = (a, b, d, n) => { if (d > 0 && (b - a) / d <= 60) { const L2 = []; for (let x = Math.ceil(a / d - 1e-9) * d; x <= b + d * 1e-9; x += d) L2.push(x); return L2; } return Array.from({ length: n + 1 }, (_, k) => a + (b - a) * k / n); };
      const yd = sc.vdiv > 0 ? sc.vdiv : 0, vt = ticks(y0, y1, yd, 4), dec = Math.max(0, Math.min(4, yd ? Math.ceil(-Math.log10(yd) + 0.01) : 2));
      g.strokeStyle = "#22394a"; g.fillStyle = axc; g.font = "10px system-ui"; g.lineWidth = 1; for (const v of vt) { const y = Y(v); if (sc.grid !== false) { g.beginPath(); g.moveTo(L, y); g.lineTo(W - 6, y); g.stroke(); } g.textAlign = "right"; g.fillText(v.toFixed(dec), L - 4, y + 3); }
      const td = sc.tdiv > 0 ? sc.tdiv : 0, tt = td ? ticks(t0 - sp.tz, t1 - sp.tz, td, 5) : Array.from({ length: 6 }, (_, k) => t0 - sp.tz + (t1 - t0) * k / 5), lab = [];   // times are shown from the trigger (or from now)
      for (const r of tt) { const x = X1(r + sp.tz); if (sc.grid !== false) { g.beginPath(); g.moveTo(x, 6); g.lineTo(x, H - B); g.stroke(); } lab.push([x, r]); }
      const every = Math.max(1, Math.ceil(lab.length * 52 / (W - L))); lab.forEach(([x, r], k) => { if (k % every) return; g.textAlign = "center"; g.fillText(fmtSI(Math.abs(r) < (t1 - t0) * 1e-9 ? 0 : r, "s"), x, H - 5); });
      g.strokeStyle = "#3b5568"; g.strokeRect(L, 6, W - L - 6, H - B - 6);
      if (sp.trig) { const si = S.probes.indexOf(sc.tsrc), x = X1(sp.tz), y = si >= 0 ? Yc(si, sc.tlev) : Y(sc.tlev); /* the level on the trigger signal's own scale */ g.strokeStyle = "#fb8c00"; g.setLineDash([4, 3]); g.beginPath(); g.moveTo(x, 6); g.lineTo(x, H - B); g.moveTo(L, y); g.lineTo(W - 6, y); g.stroke(); g.setLineDash([]); }
      g.textAlign = "right"; g.fillStyle = sp.trig ? "#fb8c00" : "#8fb3c9"; g.fillText((S.hold != null ? "HOLD · " : "") + (sc.trig ? (sp.trig ? "TRIG'D " : "WAIT ") + (sc.trig === "rise" ? "↑ " : "↓ ") + (sc.tsrc || "") + " " + fmtSI(sc.tlev, "V") + " · " : "") + (td ? fmtSI(td, "s") + "/div" : fmtSI(t1 - t0, "s")) + (yd ? " · " + fmtSI(yd, "V") + "/div" : ""), W - 10, 17);
      g.save(); g.beginPath(); g.rect(L, 6, W - L - 6, H - B - 6); g.clip();
      ws.forEach((w, i) => { if (!w) return; const Yi = (v) => Yc(i, v); g.strokeStyle = COL[i]; g.lineWidth = 1.6; g.beginPath(); for (let k = 0; k < w.t.length; k++) { const x = X1(Math.max(t0, w.t[k])), y = Yi(w.v[k]); if (k) { g.lineTo(x, Yi(w.v[k - 1])); g.lineTo(x, y); } else g.moveTo(x, y); } g.stroke();
        if (sc.dots && w.t.length < 3000) { g.fillStyle = COL[i]; for (let k = 0; k < w.t.length; k++) { g.beginPath(); g.arc(X1(Math.max(t0, w.t[k])), Yi(w.v[k]), 1.8, 0, 7); g.fill(); } } });
      // cursors A and B: fractions of the plot width, so they stay on screen while the trace scrolls
      const cu = S.cur, at = (w, t) => { if (!w || !w.t.length || t < w.t[0]) return NaN; let lo = 0, hi = w.t.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (w.t[m] <= t) lo = m; else hi = m - 1; } return w.v[lo]; };
      let cr = null; if (cu && cu.on) { const tA = t0 + cu.a * (t1 - t0), tB = t0 + cu.b * (t1 - t0); cr = { tA, tB, vA: ws.map((w) => at(w, tA)), vB: ws.map((w) => at(w, tB)) };
        [[cu.a, "A", []], [cu.b, "B", [5, 3]]].forEach(([f, nm, dash]) => { const x = L + f * (W - L - 6); g.strokeStyle = "#ffd54f"; g.lineWidth = 1.2; g.setLineDash(dash); g.beginPath(); g.moveTo(x, 6); g.lineTo(x, H - B); g.stroke(); g.setLineDash([]); g.fillStyle = "#ffd54f"; g.font = "bold 11px system-ui"; g.textAlign = "center"; g.fillText(nm, x + 7, H - B - 4);
          ws.forEach((w, i) => { const v = nm === "A" ? cr.vA[i] : cr.vB[i]; if (!isFinite(v)) return; g.fillStyle = COL[i]; g.beginPath(); g.arc(x, Yc(i, v), 3.2, 0, 7); g.fill(); }); }); }
      g.restore();
      // own-scale signals: their range in their colour, top-left of the plot
      g.font = "10px system-ui"; g.textAlign = "left"; let ly = 18; rg.forEach((r, i) => { if (!r[2]) return; g.fillStyle = COL[i]; g.fillText(`${S.probes[i]}: ${fmtSI(r[0], "V")} … ${fmtSI(r[1], "V")}${sc.vdiv > 0 ? "" : ` (${fmtSI((r[1] - r[0]) / 4, "V")}/div)`}`, L + 6, ly); ly += 12; });
      const cb = dbody.querySelector(".ck-cur"); if (cb) { const z = (x) => (Math.abs(x) < (t1 - t0) * 1e-6 ? 0 : x), h = cr ? `<b>A</b> ${fmtSI(z(cr.tA - sp.tz), "s")} · <b>B</b> ${fmtSI(z(cr.tB - sp.tz), "s")} · <b>Δt</b> ${fmtSI(z(cr.tB - cr.tA), "s")}${Math.abs(cr.tB - cr.tA) > 0 ? ` · <b>1/Δt</b> ${fmtSI(1 / Math.abs(cr.tB - cr.tA), "Hz")}` : ""}` : ""; if (cb.innerHTML !== h) cb.innerHTML = h; cb.style.display = cr ? "" : "none"; }
      const tb = dbody.querySelector(".ck-meas"), f3 = (v) => (isFinite(v) ? v.toFixed(3) : "–");
      if (tb) { const h = S.probes.length ? `<tr><th>net</th>${cr ? "<th>at A</th><th>at B</th><th>ΔV (B−A)</th>" : ""}<th>now</th><th>min</th><th>max</th><th>mean</th><th>freq</th><th>duty</th></tr>` + S.probes.map((n, i) => { const m = meas(ws[i]); return `<tr><td style="text-align:left;color:${COL[i]}">${esc(n)}</td>${cr ? `<td>${f3(cr.vA[i])}</td><td>${f3(cr.vB[i])}</td><td>${f3(cr.vB[i] - cr.vA[i])}</td>` : ""}${m ? `<td>${m.now.toFixed(3)}</td><td>${m.mn.toFixed(3)}</td><td>${m.mx.toFixed(3)}</td><td>${m.avg.toFixed(3)}</td><td>${m.f ? fmtSI(m.f, "Hz") : "–"}</td><td>${isFinite(m.duty) ? (m.duty * 100).toFixed(1) + " %" : "–"}</td>` : `<td colspan="6">${S.sim ? "no data in the window" : "run to measure"}</td>`}</tr>`; }).join("") : ""; if (tb.__h !== h) { tb.innerHTML = h; tb.__h = h; } } }
    function renderLogic() { dbody.innerHTML = `<div class="rb-row">${probeOpts()}<label class="rb-f" style="flex-direction:row;align-items:center;gap:6px">Window<select data-win>${WINS.map(([v, t]) => `<option value="${v}" ${S.win === v ? "selected" : ""}>${t}</option>`).join("")}</select></label><select data-bf aria-label="Bus filter"><option value="">all buses</option>${["I2C", "SPI", "UART", "CAN", "1-Wire", "RS-485"].map((b) => `<option ${S.busF === b ? "selected" : ""}>${b}</option>`).join("")}</select><button class="btn" data-csvb>Bus log CSV</button></div>
        <canvas class="ck-la"></canvas><div class="ck-bus"></div>`; wireProbeUi(); dbody.querySelector("[data-win]").onchange = (e) => { S.win = +e.target.value; drawLogic(); }; dbody.querySelector("[data-bf]").onchange = (e) => { S.busF = e.target.value; drawLogic(); }; dbody.querySelector("[data-csvb]").onclick = () => csvBus(); drawLogic(); }
    function drawLogic() { const c = dbody.querySelector(".ck-la"); if (!c) return; const n = Math.max(1, S.probes.length), W = c.clientWidth || 400, H = Math.max(60, n * 30 + 20), dpr = Math.min(2, window.devicePixelRatio || 1); c.style.height = H + "px"; if (c.width !== Math.round(W * dpr) || c.height !== Math.round(H * dpr)) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); }
      const g = c.getContext("2d"), dark = document.body.matches(".dark, .theme-dark"); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.fillStyle = dark ? "#0a1118" : "#10161c"; g.fillRect(0, 0, W, H); g.font = "11px system-ui";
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
    function saveAuto() { if (S.proj) { if (FS.CircPy) FS.CircPy.embed(S.proj); LS.set("fsm.circuit.auto", S.proj); } }
    function saveAs() { modal(`<h3>Save in this device</h3><label class="rb-f">Name<input class="ck-sname" value="${esc(S.proj.name || "My circuit")}" style="width:260px"></label><div class="rb-row"><button class="btn pri" data-m="save">Save</button><button class="btn" data-m="close">Cancel</button></div>`,
      (b, close) => { if (b === "save") { const v = root.querySelector(".ck-sname").value.trim(); if (v) saveNamed(v); } close(); }); setTimeout(() => { const i = root.querySelector(".ck-sname"); if (i) { i.focus(); i.select(); i.onkeydown = (e) => { if (e.key === "Enter") root.querySelector('.ck-mbox [data-m="save"]').click(); }; } }, 30); }
    function saveNamed(name) { S.proj.name = name; const L = LS.get(KEY, []).filter((x) => x.name !== name); L.unshift({ name, t: Date.now(), proj: S.proj }); LS.set(KEY, L.slice(0, 60)); note("Saved “" + name + "” in this device"); renderSide(); }
    function openSaved() { const L = LS.get(KEY, []); if (!L.length) { note("Nothing saved yet"); return; } modal(`<h3>Saved circuits</h3><div class="ck-saved">${L.map((x, i) => `<div class="rb-row"><button class="btn" data-m="o${i}">${esc(x.name)}</button><small>${new Date(x.t).toLocaleString()}</small><button class="ck-mini" data-m="d${i}">delete</button></div>`).join("")}</div><div class="rb-row"><button class="btn" data-m="close">Close</button></div>`,
      (b, close) => { if (b === "close") return close(); const i = +b.slice(1); if (b[0] === "o") { S.lab = null; load(L[i].proj); close(); } else if (b[0] === "d" && confirm("Delete “" + L[i].name + "”?")) { L.splice(i, 1); LS.set(KEY, L); close(); openSaved(); } }); }
    const fname = (t, ext) => (t || "circuit").replace(/[^\w\- ]+/g, "").trim().replace(/ +/g, "_").slice(0, 48) + ext;
    async function shareText(name, text, mime) { Lab.lastShared = { name, text }; const Pn = window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform() && window.Capacitor.Plugins;
      try { if (Pn && Pn.Filesystem && Pn.Share) { const w = await Pn.Filesystem.writeFile({ path: name, data: text, directory: "CACHE", encoding: "utf8" }); await Pn.Share.share({ title: name, files: [w.uri], dialogTitle: "Share" }); return; } } catch (e) { /* fall back to a download */ }
      const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type: mime || "application/json" })); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); note("Saved as " + name); }
    function exportFile() { S.proj.probes = S.probes.slice(); if (FS.CircPy) FS.CircPy.embed(S.proj); shareText(fname(S.proj.name, ".fscircuit.json"), JSON.stringify(Object.assign({}, S.proj, { format: "fluidsim2d-circuit", version: 1 }), null, 1)); }
    function importFile() { const inp = document.createElement("input"); inp.type = "file"; inp.accept = ".json,application/json"; inp.onchange = async () => { const f = inp.files && inp.files[0]; if (!f) return; try { const d = JSON.parse(await f.text()); const why = validate(d); if (why) throw new Error(why); S.lab = null; load(d); note("Opened " + (d.name || f.name)); } catch (e) { note("Not a circuit file: " + e.message, 5000); } }; inp.click(); }
    function validate(d) { if (!d || d.format !== "fluidsim2d-circuit") return "missing format fluidsim2d-circuit"; if (!Array.isArray(d.parts)) return "no parts"; if (FS.CircPy) FS.CircPy.adopt(d); const unk = d.parts.filter((p) => !LIB[p.type]).map((p) => p.type); if (unk.length) return "unknown parts: " + unk.slice(0, 4).join(", "); if (d.parts.length > 400) return "too many parts"; return null; }
    Lab.validate = validate;
    function csvScope() { if (!S.sim || !S.sim.trace || !S.probes.length) { note("Run with nets on the scope first"); return; } const tr = S.probes.map((n) => S.sim.trace[n]).filter(Boolean); if (!tr.length) return; const T = tr[0].t;
      const rows = ["t_s," + S.probes.join(",")]; for (let i = 0; i < T.length; i++) rows.push([T[i].toPrecision(9)].concat(tr.map((x) => (x.v[i] != null ? x.v[i].toPrecision(6) : ""))).join(",")); shareText(fname(S.proj.name + "_scope", ".csv"), rows.join("\n"), "text/csv"); }
    /* ================================================================ custom parts in Python */
    function pyEditor(id) { const CP = FS.CircPy; const old = id && CP.code(id); let saved = old || null;
      const w = el("div", "ck-pyed"); w.setAttribute("role", "dialog"); w.setAttribute("aria-label", "Custom part editor");
      w.innerHTML = `<div class="ck-pyhead"><button class="btn" data-p="close">‹ Close</button><b>${old ? "Edit part" : "New part"} · Python</b>${old ? "" : `<select data-p="tpl" aria-label="Start from">${Object.entries(CP.TEMPLATES).map(([k, t]) => `<option value="${k}">${esc(t.title)}</option>`).join("")}</select>`}</div>
        <div class="ck-pybody"><div class="ck-ed ck-pyed-ed"><pre class="ck-ln" aria-hidden="true"></pre><textarea class="ck-code" spellcheck="false" autocapitalize="off" autocomplete="off" aria-label="Part code (Python)"></textarea></div>
          <div class="ck-pymsg" role="status"></div>
          <div class="rb-row"><button class="btn" data-p="check">Check</button><button class="btn pri" data-p="save">Save to My parts</button><button class="btn pri" data-p="add">Save and add to circuit</button></div>
          <div class="rb-row"><button class="btn" data-p="export">Export .py</button><button class="btn" data-p="import">Import .py</button>${old ? `<button class="btn" data-p="del">Delete part</button>` : ""}</div>
          <details class="ck-pyhelp"><summary>How to write a part</summary><p>A part is a Python file. It names its pins and defines <code>update(p)</code>, which runs after every time step (at least every <code>STEP</code> seconds, 1 ms if not set). Read the circuit, then set what the part does; changes act on the next step.</p>
            <table class="rb-mat"><tr><td><code>NAME</code>, <code>PINS</code></td><td>name in the library; pin names (first half on the left, rest on the right)</td></tr><tr><td><code>GROUND</code></td><td>pin that voltages are measured from and outputs drive against</td></tr>
            <tr><td><code>SETTINGS</code></td><td>values you type in the inspector: <code>{"gain": (2.0, "×")}</code></td></tr><tr><td><code>INPUTS</code></td><td>live sliders: <code>{"light": (100, 0, 1000, "lux")}</code></td></tr>
            <tr><td><code>p.v(pin)</code>, <code>p.read(pin, 1.5)</code></td><td>pin voltage; logic level with a threshold</td></tr><tr><td><code>p.drive(pin, volts, ohms=10)</code>, <code>p.release(pin)</code></td><td>output a voltage through a resistance; let go (high impedance)</td></tr>
            <tr><td><code>p.sink(pin, amps)</code>, <code>p.current(pin)</code></td><td>draw a current into the pin; current the drive delivers</td></tr><tr><td><code>p.resistor(a, b, ohms)</code>, <code>p.switch(a, b, on)</code></td><td>element between two pins (ohms 0 or None: open)</td></tr>
            <tr><td><code>p.setting(k)</code>, <code>p.input(k)</code></td><td>current value of a setting or slider</td></tr><tr><td><code>p.readout(text)</code>, <code>p.warn(text)</code>, <code>print()</code></td><td>text under the part; a warning; quick output</td></tr><tr><td><code>p.t</code>, <code>p.dt</code></td><td>time and last step (s); keep state in globals (<code>global x</code>)</td></tr>
            <tr><td><code>I2C_ADDRESS</code> + <code>i2c_read(reg)</code>, <code>i2c_write(reg, value)</code></td><td>answer microcontrollers on pins SDA/SCL (needs a VCC pin)</td></tr><tr><td><code>spi_begin()</code>, <code>spi_transfer(byte)</code></td><td>SPI on pins CS/SCK/MOSI/MISO: the value returned goes out during the next byte</td></tr></table></details></div>`;
      root.appendChild(w); const ta = w.querySelector(".ck-code"), ln = w.querySelector(".ck-ln"), msg = w.querySelector(".ck-pymsg"), tpl = w.querySelector('[data-p="tpl"]');
      ta.value = old || CP.TEMPLATES.comparator.code; let dirty = false;
      const lines = () => { const n = ta.value.split("\n").length; ln.textContent = Array.from({ length: n }, (_, i) => i + 1).join("\n"); ln.scrollTop = ta.scrollTop; }; lines();
      ta.oninput = () => { dirty = true; lines(); }; ta.onscroll = () => (ln.scrollTop = ta.scrollTop);
      ta.onkeydown = (e) => { if (e.key === "Tab") { e.preventDefault(); ta.setRangeText("    ", ta.selectionStart, ta.selectionEnd, "end"); ta.oninput(); } };
      if (tpl) tpl.onchange = () => { if (dirty && !confirm("Replace your code with this starting point?")) return; ta.value = CP.TEMPLATES[tpl.value].code; dirty = false; lines(); msg.textContent = ""; };
      const say = (t, ok) => { msg.textContent = t; msg.className = "ck-pymsg " + (ok ? "ok" : "bad"); };
      const check = () => { try { const D = CP.parseDef(ta.value); say(`✓ ${D.name}: ${D.pins.length} pins (${D.pins.join(", ")})${D.settings.length ? ` · settings ${D.settings.map((q) => q.k).join(", ")}` : ""}${D.inputs.length ? ` · inputs ${D.inputs.map((q) => q.k).join(", ")}` : ""}${D.i2c != null ? ` · I2C 0x${D.i2c.toString(16)}` : ""}${D.spi ? " · SPI" : ""}`, true); return D; }
        catch (e) { say(e.message, false); if (e.line) gotoLine(ta, e.line); return null; } };
      const save = () => { if (!check()) return null; if (S.run && saved && S.proj.parts.some((q) => q.type === CP.parseDef(saved).id)) { say("This part is in the running circuit: pause the simulation, then save", false); return null; } try { const was = saved && CP.parseDef(saved).id; const D = CP.save(ta.value, was); saved = ta.value; dirty = false;
          if (was && was !== D.id) for (const q of S.proj.parts) if (q.type === was) q.type = D.id;
          if (S.proj.parts.some((q) => q.type === D.id)) changed(); renderLib(); renderSide(); saveAuto(); say(`✓ saved "${D.name}" in My parts${S.proj.parts.some((q) => q.type === D.id) ? " and updated it in this circuit" : ""}`, true); return D; } catch (e) { say(e.message, false); return null; } };
      const close = () => { if (dirty && !confirm("Close without saving your changes?")) return; w.remove(); };
      w.querySelectorAll("[data-p]").forEach((b) => { if (b.tagName === "SELECT") return; b.onclick = () => { const a = b.dataset.p;
        if (a === "close") close(); else if (a === "check") check(); else if (a === "save") save();
        else if (a === "add") { const D = save(); if (D) { w.remove(); addPart(D.id); } }
        else if (a === "export") { const D = check(); shareText(fname(D ? D.name : "part", ".py"), ta.value, "text/x-python"); }
        else if (a === "import") { const inp = document.createElement("input"); inp.type = "file"; inp.accept = ".py,text/x-python,text/plain"; inp.onchange = async () => { const f = inp.files && inp.files[0]; if (!f) return; if (f.size > 200000) { say("That file is too large for a part (200 kB at most)", false); return; } ta.value = await f.text(); dirty = true; lines(); check(); }; inp.click(); }
        else if (a === "del") { const D = CP.parseDef(saved); if (S.proj.parts.some((q) => q.type === D.id)) { say("Remove it from this circuit first (it is in use)", false); return; } if (!confirm(`Delete "${D.name}" from My parts?`)) return; CP.remove(D.id); renderLib(); w.remove(); note(`Deleted ${D.name}`); } }; });
      setTimeout(() => ta.focus(), 50); }
    Lab.pyEditor = (id) => pyEditor(id);
    function csvBus() { if (!S.sim || !S.sim.busLog.length) { note("No bus traffic to export"); return; } const q = (s) => `"${String(s == null ? "" : s).replace(/"/g, '""')}"`;
      shareText(fname(S.proj.name + "_bus", ".csv"), ["t_s,bus,from,to,ack,text,error"].concat(S.sim.busLog.map((e) => [e.t, e.bus, q(e.who), q(e.dev), e.ack == null ? "" : e.ack ? 1 : 0, q(e.text), q(e.err)].join(","))).join("\n"), "text/csv"); }
    function about() { modal(`<h3>About the Circuit Lab</h3><p>The circuit is solved by modified nodal analysis with Newton iterations and adaptive time steps (trapezoidal, backward Euler at switching events). Parts are modelled from their published ratings and characteristics: diodes and transistors by Shockley / Ebers–Moll / square-law equations, motors by V = R i + L di/dt + K_e ω and J dω/dt = K_t i − b ω − τ_load, junction temperature by T_J = T_A + P_D θ_JA. Digital inputs use each logic family's V_IL / V_IH. Microcontroller programs run on a simulated clock with the time each statement takes on the real board, and buses (I2C, SPI, UART, CAN, 1-Wire, RS-485) are decoded at the byte level with their timing rules.</p>
      <p><b>Safety.</b> This is an educational simulation. Real parts can differ, fail or overheat in ways not modelled here. Do not rely on it for mains voltage, batteries, medical, automotive or any safety-critical design; check the real part's ratings and use protection (fuses, current-limited supplies) when you build the real circuit.</p><div class="rb-row"><button class="btn" data-m="close">Close</button></div>`, (b, close) => close()); }

    /* ================================================================ little UI helpers */
    function menu(btn, items) { const old = root.querySelector(".ck-menu"); if (old) { old.remove(); if (old.__btn === btn) return; } const m = el("div", "ck-menu"); m.__btn = btn; m.innerHTML = items.map(([t], i) => `<button data-i="${i}">${esc(t)}</button>`).join(""); root.appendChild(m);
      const r = btn.getBoundingClientRect(); m.style.left = Math.min(r.left, window.innerWidth - 300) + "px"; m.style.top = r.bottom + 4 + "px"; m.querySelectorAll("[data-i]").forEach((b) => (b.onclick = () => { m.remove(); items[+b.dataset.i][1](); }));
      setTimeout(() => { const off = (e) => { if (!m.contains(e.target) && e.target !== btn) { m.remove(); document.removeEventListener("pointerdown", off, true); } }; document.addEventListener("pointerdown", off, true); }, 0); }
    function modal(html, cb) { const w = el("div", "ck-modal"), b = el("div", "ck-mbox", html); w.appendChild(b); root.appendChild(w); const close = () => w.remove(); w.onclick = (e) => { if (e.target === w) close(); }; b.querySelectorAll("[data-m]").forEach((x) => (x.onclick = () => cb(x.dataset.m, close))); return close; }

    /* ================================================================ start */
    const auto = LS.get("fsm.circuit.auto", null);
    if (o.example && X.examples[o.example]) load(X.project(o.example)); else if (o.lab) openLab(X.labs.find((q) => q.id === o.lab) || X.labs[0]); else if (auto && !validate(auto)) load(auto); else load(X.project("blink"));
    if (!LS.get("fsm.circ.disclaimer", false)) { LS.set("fsm.circ.disclaimer", true); about(); }
    if (FS.CircPy) { const bad = FS.CircPy.loadStore(); if (bad.length) setTimeout(() => note("Some of My parts could not be loaded: " + bad[0], 6000), 600); }
    renderLib(); renderDock();
    const pinScreen = (ref, pin) => { const p = S.proj.parts.find((q) => q.ref === ref), g = geo(p), k = g.pins.findIndex((x) => x.name === pin); return toS(...pinPos(p, g, k)); };
    const partScreen = (ref) => { const p = S.proj.parts.find((q) => q.ref === ref), g = geo(p); return toS(p.xy[0] + g.w / 2, p.xy[1] + g.h / 2); };
    const api = { spectrum, root, S, close: () => $(".rb-back").click(), load, fit, renderSide, draw, addPart, connect: (a, b) => connect(a, b), act, check: (ref) => check(S.proj.parts.find((p) => p.ref === ref)), build, pinScreen, partScreen };
    window.__circLab = api; return api;
  };
})(FS);
