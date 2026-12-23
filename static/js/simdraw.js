/* Copyright (c) 2026 Ryan Liu. All rights reserved. Multiphysics Studio Student - proprietary; see LICENSE.md.
   Copying, redistributing or reselling this file or the app is prohibited without written permission. */
/* simdraw.js - the quick sketcher inside the teacher's simulation editor: draw a part (rectangle, circle or
   polygon), cut holes in it, tap each edge to fix it, load it, heat or cool it, or let fluid in and out.
   The drawing is P.m of the "custom" lesson study (lessonsim.js), solved on the lesson mesh like any study.
   FS.simSketcher({ model: () => m, changed(rebuild) }) -> { panel(), bind(root), draw(g, W, H), down/move/up(x, y), tip(), state } */
var FS = (typeof FS !== "undefined") ? FS : {};
(function () {
  "use strict";
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const PHYS = [["struct", "Structure (stress)"], ["heat", "Heat"], ["flow", "Fluid flow"]];
  const FILL = { struct: "#35577f", heat: "#7a4a2c", flow: "#1c5d78" };
  const ECOL = { fixed: "#ff6b6b", roller: "#ffb36b", force: "#ffd27f", pressure: "#c792ea", temperature: "#ff8a65", convection: "#7fe3ff", flux: "#ff5d8f", inlet: "#9dffa8", outlet: "#7cc4ff", slip: "#b0bec5" };
  const nice = (v) => { const p = Math.pow(10, Math.floor(Math.log10(v))), f = v / p; return (f < 1.5 ? 1 : f < 3.5 ? 2 : f < 7.5 ? 5 : 10) * p; };
  const r4 = (v) => +(+v).toPrecision(4);
  const SV = { rect: [["x0", "Left x"], ["y0", "Bottom y"], ["x1", "Right x"], ["y1", "Top y"]], circle: [["cx", "Centre x"], ["cy", "Centre y"], ["r", "Radius"]] };

  FS.simSketcher = function (opt) {
    const S = { tool: "sel", selSh: null, selEdge: null, poly: null, drag: null, view: null, hover: null };
    const M = () => opt.model();
    const shapeOf = (id) => M().shapes.find((s) => s.id === id);
    const bounds = () => { const m = M(); let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      const add = (x, y) => { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); };
      for (const s of m.shapes) { if (s.t === "rect") { add(s.x0, s.y0); add(s.x1, s.y1); } else if (s.t === "circle") { add(s.cx - s.r, s.cy - s.r); add(s.cx + s.r, s.cy + s.r); } else for (const p of s.pts) add(p[0], p[1]); }
      if (S.poly) for (const p of S.poly) add(p[0], p[1]);
      if (!isFinite(x0)) { x0 = 0; y0 = 0; x1 = 100; y1 = 60; }
      return [x0, y0, x1, y1]; };
    // drawing <-> screen; the view is frozen while a finger is down so shapes do not slide under it
    function mapper(W, H) {
      const frozen = (S.drag || S.poly) && S.view;   // (still while a finger is down or a polygon is being drawn)
      let [x0, y0, x1, y1] = frozen ? S.view : bounds();
      if (!frozen) { const span = Math.max(x1 - x0, y1 - y0), mg = span > 0 ? span * 0.18 : 0;
        if (!(span > 0) || !M().shapes.length) { const c = [(x0 + x1) / 2, (y0 + y1) / 2], half = { mm: 60, cm: 6, m: 0.6 }[M().unit] || 60; [x0, y0, x1, y1] = M().shapes.length ? [x0, y0, x1, y1] : [0, 0, 2 * half, 1.2 * half]; if (!(span > 0)) [x0, y0, x1, y1] = [c[0] - half, c[1] - half * 0.6, c[0] + half, c[1] + half * 0.6]; }
        x0 -= mg; x1 += mg; y0 -= mg; y1 += mg; S.view = [x0, y0, x1, y1]; }
      const pad = 8, s = Math.min((W - 2 * pad) / (x1 - x0), (H - 2 * pad) / (y1 - y0)), ox = (W - s * (x1 - x0)) / 2, oy = (H - s * (y1 - y0)) / 2;
      return { s, X: (x) => ox + (x - x0) * s, Y: (y) => H - oy - (y - y0) * s, ix: (X) => x0 + (X - ox) / s, iy: (Y) => y0 + (H - oy - Y) / s, step: nice((x1 - x0) / 10) };
    }
    let Mp = null;
    const snap = (v) => { const st = Mp ? Mp.step / 2 : 1; return r4(Math.round(v / st) * st); };
    const segDist = (px, py, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((px - a[0]) * dx + (py - a[1]) * dy) / L)); return Math.hypot(px - a[0] - t * dx, py - a[1] - t * dy); };
    // the edge under a screen point: [shape, edge index] (within 12 px)
    function edgeAt(x, y) {
      let best = null, bd = 12;
      for (const sh of M().shapes) {
        if (sh.t === "circle") { const d = Math.abs(Math.hypot(x - Mp.X(sh.cx), y - Mp.Y(sh.cy)) - sh.r * Mp.s); if (d < bd) { bd = d; best = [sh, 0]; } continue; }
        for (const [i, a, b] of FS.simEdges(sh)) { const d = segDist(x, y, [Mp.X(a[0]), Mp.Y(a[1])], [Mp.X(b[0]), Mp.Y(b[1])]); if (d < bd) { bd = d; best = [sh, i]; } }
      }
      return best;
    }
    const shapeAt = (x, y) => { const X = Mp.ix(x), Y = Mp.iy(y), sh = M().shapes.slice().reverse(); return sh.find((s) => s.hole && FS.simInShape(s, X, Y)) || sh.find((s) => FS.simInShape(s, X, Y)) || null; };
    // corner / radius handles of the selected shape
    function handles(sh) {
      if (!sh) return [];
      if (sh.t === "rect") return [["x0", "y0"], ["x1", "y0"], ["x1", "y1"], ["x0", "y1"]].map(([a, b]) => ({ x: Mp.X(sh[a]), y: Mp.Y(sh[b]), set: (X, Y) => { sh[a] = X; sh[b] = Y; } }));
      if (sh.t === "circle") return [{ x: Mp.X(sh.cx + sh.r), y: Mp.Y(sh.cy), set: (X, Y) => { sh.r = Math.max(Mp.step / 4, r4(Math.hypot(X - sh.cx, Y - sh.cy))); } }];
      return sh.pts.map((p) => ({ x: Mp.X(p[0]), y: Mp.Y(p[1]), set: (X, Y) => { p[0] = X; p[1] = Y; } }));
    }
    // which side of an edge the material is on (unit normal pointing out of the material, in drawing axes)
    function outward(sh, a, b) {
      const m = M(), part = m.shapes.find((s) => !s.hole), mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = (b[1] - a[1]) / L, ny = -(b[0] - a[0]) / L, e = L * 1e-3 + 1e-9;
      const mat = (x, y) => part && FS.simInShape(part, x, y) && !m.shapes.some((s) => s.hole && FS.simInShape(s, x, y));
      return mat(mx + nx * e, my + ny * e) ? [-nx, -ny] : [nx, ny];
    }
    function label(g, text, x, y, col, W, H) {
      g.font = "600 11px system-ui"; const w = g.measureText(text).width + 10, h = 18, bx = Math.max(2, Math.min(W - w - 2, x - w / 2)), by = Math.max(2, Math.min(H - h - 2, y - h / 2));
      g.fillStyle = "rgba(5,9,18,.88)"; g.beginPath(); if (g.roundRect) g.roundRect(bx, by, w, h, 5); else g.rect(bx, by, w, h); g.fill();
      g.fillStyle = col; g.textAlign = "left"; g.textBaseline = "middle"; g.fillText(text, bx + 5, by + h / 2 + 0.5);
    }
    function arrow(g, x0, y0, x1, y1, col) { const a = Math.atan2(y1 - y0, x1 - x0); g.strokeStyle = g.fillStyle = col; g.lineWidth = 2; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1 - 6 * Math.cos(a), y1 - 6 * Math.sin(a)); g.stroke();
      g.beginPath(); g.moveTo(x1, y1); g.lineTo(x1 - 9 * Math.cos(a - 0.4), y1 - 9 * Math.sin(a - 0.4)); g.lineTo(x1 - 9 * Math.cos(a + 0.4), y1 - 9 * Math.sin(a + 0.4)); g.closePath(); g.fill(); }
    const valText = (m, bc) => { const K = (FS.SIM_EDGE_KINDS[m.phys] || []).find((k) => k[0] === bc.kind); if (!K) return ""; if (!K[2]) return K[1];
      const v = bc.v ?? K[4]; return bc.kind === "convection" ? `air ${bc.v2 ?? K[7]} °C, h ${v}` : bc.kind === "force" ? `${v} N` : `${v} ${K[3]}`; };

    function draw(g, W, H) {
      if (W < 40 || H < 40) return;   // (hidden: nothing to draw)
      const m = M(); Mp = mapper(W, H);
      g.fillStyle = "#0a111f"; g.fillRect(0, 0, W, H);
      // grid
      const st = Mp.step, gx0 = Math.floor(Mp.ix(0) / st) * st, gy0 = Math.floor(Mp.iy(H) / st) * st;
      g.strokeStyle = "rgba(255,255,255,.06)"; g.lineWidth = 1; g.beginPath();
      for (let x = gx0, n = 0; Mp.X(x) <= W && n < 400; x += st, n++) { g.moveTo(Math.round(Mp.X(x)) + 0.5, 0); g.lineTo(Math.round(Mp.X(x)) + 0.5, H); }
      for (let y = gy0, n = 0; Mp.Y(y) >= 0 && n < 400; y += st, n++) { g.moveTo(0, Math.round(Mp.Y(y)) + 0.5); g.lineTo(W, Math.round(Mp.Y(y)) + 0.5); }
      g.stroke();
      // the part with its holes (even-odd)
      const path = (sh) => { if (sh.t === "circle") { g.moveTo(Mp.X(sh.cx + sh.r), Mp.Y(sh.cy)); g.arc(Mp.X(sh.cx), Mp.Y(sh.cy), sh.r * Mp.s, 0, 2 * Math.PI); return; }
        FS.simEdges(sh).forEach(([i, a], k) => { if (!k) g.moveTo(Mp.X(a[0]), Mp.Y(a[1])); else g.lineTo(Mp.X(a[0]), Mp.Y(a[1])); }); g.closePath(); };
      g.beginPath(); for (const sh of m.shapes) path(sh); g.fillStyle = FILL[m.phys] || FILL.struct; g.fill("evenodd");
      // edges, coloured by their condition, with markers
      const marks = [];
      for (const sh of m.shapes) for (const [i, a, b] of FS.simEdges(sh)) {
        const key = sh.id + "_" + i, bc = m.bcs[key], col = bc && ECOL[bc.kind] ? ECOL[bc.kind] : "rgba(255,255,255,.55)", sel = S.selEdge === key;
        g.strokeStyle = col; g.lineWidth = sel ? 5 : bc && ECOL[bc.kind] ? 3.5 : 1.6; g.beginPath();
        if (sh.t === "circle") g.arc(Mp.X(sh.cx), Mp.Y(sh.cy), sh.r * Mp.s, 0, 2 * Math.PI); else { g.moveTo(Mp.X(a[0]), Mp.Y(a[1])); g.lineTo(Mp.X(b[0]), Mp.Y(b[1])); }
        g.stroke();
        if (sel) { g.strokeStyle = "rgba(255,255,255,.35)"; g.lineWidth = 10; g.stroke(); }
        if (!bc || !ECOL[bc.kind]) continue;
        // where the marker goes: the edge middle (top of a circle), and the direction out of the material
        let mx, my, nx, ny;
        if (sh.t === "circle") { mx = sh.cx; my = sh.cy + sh.r; nx = 0; ny = sh.hole ? -1 : 1; } else { mx = (a[0] + b[0]) / 2; my = (a[1] + b[1]) / 2; [nx, ny] = outward(sh, a, b); }
        const X = Mp.X(mx), Y = Mp.Y(my), sx = nx, sy = -ny;   // screen normal (out of the material)
        if (bc.kind === "force") { const d = { down: [0, 1], up: [0, -1], left: [-1, 0], right: [1, 0] }[bc.dir || "down"]; const into = d[0] * sx + d[1] * sy < 0; const L = 34;
          if (into) arrow(g, X - d[0] * L, Y - d[1] * L, X, Y, col); else arrow(g, X, Y, X + d[0] * L, Y + d[1] * L, col); }
        else if (bc.kind === "pressure" || bc.kind === "inlet") for (const f of sh.t === "circle" ? [0] : [-0.3, 0, 0.3]) { const px = Mp.X(mx + (sh.t === "circle" ? 0 : (b[0] - a[0]) * f)), py = Mp.Y(my + (sh.t === "circle" ? 0 : (b[1] - a[1]) * f)); arrow(g, px + sx * 26, py + sy * 26, px + sx * 3, py + sy * 3, col); }
        else if (bc.kind === "outlet") for (const f of [-0.3, 0, 0.3]) { const px = Mp.X(mx + (b[0] - a[0]) * f), py = Mp.Y(my + (b[1] - a[1]) * f); arrow(g, px + sx * 3, py + sy * 3, px + sx * 26, py + sy * 26, col); }
        else if (bc.kind === "fixed" || bc.kind === "roller") { if (sh.t !== "circle") { g.strokeStyle = col; g.lineWidth = 1.5; g.beginPath(); for (let k = 0; k <= 8; k++) { const t = k / 8, px = Mp.X(a[0] + (b[0] - a[0]) * t), py = Mp.Y(a[1] + (b[1] - a[1]) * t); g.moveTo(px, py); g.lineTo(px + sx * 8 + sy * 5, py + sy * 8 - sx * 5); } g.stroke(); }
          if (bc.kind === "roller") { g.fillStyle = col; for (const t of [0.25, 0.75]) { if (sh.t === "circle") break; g.beginPath(); g.arc(Mp.X(a[0] + (b[0] - a[0]) * t) + sx * 13, Mp.Y(a[1] + (b[1] - a[1]) * t) + sy * 13, 4, 0, 7); g.fill(); } } }
        { const far = bc.kind === "force" || bc.kind === "outlet" ? 2 : 1, tw = 50; marks.push([valText(m, bc), X + sx * (far === 2 ? 50 + tw : 46), Y + sy * (far === 2 ? 52 : 30) - (bc.kind === "force" && sx === 0 ? 0 : 0), col]); }
      }
      // the selected shape: dashed outline and handles
      const ss = shapeOf(S.selSh);
      if (ss) { g.setLineDash([5, 4]); g.strokeStyle = "#ffffff"; g.lineWidth = 1.2; g.beginPath(); path(ss); g.stroke(); g.setLineDash([]);
        for (const h of handles(ss)) { g.fillStyle = "#fff"; g.beginPath(); g.arc(h.x, h.y, 6, 0, 7); g.fill(); g.fillStyle = "#0a111f"; g.beginPath(); g.arc(h.x, h.y, 2.5, 0, 7); g.fill(); } }
      // a shape being drawn
      if (S.drag && S.drag.make) { const d = S.drag; g.setLineDash([6, 4]); g.strokeStyle = "#9dffa8"; g.lineWidth = 1.6; g.beginPath();
        if (d.make === "rect") g.rect(Math.min(d.a[0], d.b[0]), Math.min(d.a[1], d.b[1]), Math.abs(d.b[0] - d.a[0]), Math.abs(d.b[1] - d.a[1])); else g.arc(d.a[0], d.a[1], Math.hypot(d.b[0] - d.a[0], d.b[1] - d.a[1]), 0, 2 * Math.PI);
        g.stroke(); g.setLineDash([]); }
      if (S.poly) { g.strokeStyle = "#9dffa8"; g.lineWidth = 1.8; g.beginPath(); S.poly.forEach((p, k) => k ? g.lineTo(Mp.X(p[0]), Mp.Y(p[1])) : g.moveTo(Mp.X(p[0]), Mp.Y(p[1]))); g.stroke();
        S.poly.forEach((p, k) => { g.fillStyle = k ? "#9dffa8" : "#ffffff"; g.beginPath(); g.arc(Mp.X(p[0]), Mp.Y(p[1]), k ? 4 : 7, 0, 7); g.fill(); }); }
      for (const [t, x, y, col] of marks) label(g, t, x, y, col, W, H);
      // scale bar
      const L = Mp.step * Mp.s; g.strokeStyle = "#fff"; g.lineWidth = 2; g.beginPath(); g.moveTo(10, H - 12); g.lineTo(10 + L, H - 12); g.moveTo(10, H - 16); g.lineTo(10, H - 8); g.moveTo(10 + L, H - 16); g.lineTo(10 + L, H - 8); g.stroke();
      g.font = "600 11px system-ui"; g.fillStyle = "#fff"; g.textAlign = "left"; g.textBaseline = "bottom"; g.fillText(`${r4(Mp.step)} ${m.unit}`, 16 + L, H - 6);
    }

    function down(x, y) {
      if (!Mp) return false; const m = M(), X = snap(Mp.ix(x)), Y = snap(Mp.iy(y));
      S.view = S.view || bounds(); S.drag = { x0: x, y0: y };
      if (S.tool === "rect" || S.tool === "circle") { S.drag.make = S.tool; S.drag.a = [x, y]; S.drag.b = [x, y]; S.drag.A = [X, Y]; return true; }
      if (S.tool === "poly") { S.drag = null; S.poly = S.poly || [];
        if (S.poly.length >= 3 && Math.hypot(x - Mp.X(S.poly[0][0]), y - Mp.Y(S.poly[0][1])) < 14) { finishPoly(); return true; }
        S.poly.push([X, Y]); opt.changed(true); return true; }
      const ss = shapeOf(S.selSh), h = handles(ss).find((q) => Math.hypot(q.x - x, q.y - y) < 14);
      if (h) { S.drag.handle = h; S.drag.alt = edgeAt(x, y); return true; }   // (a tap without moving still picks the edge)
      const e = edgeAt(x, y);
      if (e) { S.selSh = e[0].id; S.selEdge = e[0].id + "_" + e[1]; S.drag.move = { sh: e[0], from: JSON.stringify(e[0]) }; opt.changed(true); return true; }
      const sh = shapeAt(x, y);
      if (sh) { S.selSh = sh.id; S.selEdge = null; S.drag.move = { sh, from: JSON.stringify(sh) }; opt.changed(true); return true; }
      S.selSh = S.selEdge = null; S.drag = null; opt.changed(true); return true;
    }
    function move(x, y) {
      const d = S.drag; if (!d || !Mp) return;
      if (d.make) { d.b = [x, y]; return; }
      if (d.handle) { if (!d.moved && Math.hypot(x - d.x0, y - d.y0) < 5) return; d.handle.set(snap(Mp.ix(x)), snap(Mp.iy(y))); d.moved = true; return; }
      if (d.move && Math.hypot(x - d.x0, y - d.y0) > 6) { const o = JSON.parse(d.move.from), sh = d.move.sh, dx = snap(Mp.ix(x) - Mp.ix(d.x0)), dy = snap(Mp.iy(y) - Mp.iy(d.y0));
        if (sh.t === "rect") { sh.x0 = r4(o.x0 + dx); sh.x1 = r4(o.x1 + dx); sh.y0 = r4(o.y0 + dy); sh.y1 = r4(o.y1 + dy); } else if (sh.t === "circle") { sh.cx = r4(o.cx + dx); sh.cy = r4(o.cy + dy); } else sh.pts = o.pts.map((p) => [r4(p[0] + dx), r4(p[1] + dy)]);
        d.moved = true; }
    }
    function up(x, y) {
      const d = S.drag; S.drag = null; if (!d) return;
      if (d.make) { const m = M(), B = [snap(Mp.ix(x)), snap(Mp.iy(y))], A = d.A, hole = m.shapes.some((s) => !s.hole);
        if (Math.hypot(x - d.x0, y - d.y0) < 10) { opt.changed(true); return; }
        const id = m.nid = Math.max(m.nid || 0, ...m.shapes.map((s) => s.id)) + 1;
        const sh = d.make === "rect" ? { id, t: "rect", x0: Math.min(A[0], B[0]), y0: Math.min(A[1], B[1]), x1: Math.max(A[0], B[0]), y1: Math.max(A[1], B[1]) } : { id, t: "circle", cx: A[0], cy: A[1], r: Math.max(Mp.step / 4, r4(Math.hypot(B[0] - A[0], B[1] - A[1]))) };
        if (sh.t === "rect" && (sh.x1 === sh.x0 || sh.y1 === sh.y0)) { opt.changed(true); return; }
        if (hole) sh.hole = true; m.shapes.push(sh); S.selSh = id; S.selEdge = null; S.tool = "sel"; S.view = null; opt.changed(true); return; }
      if (d.handle && !d.moved) { if (d.alt) { S.selSh = d.alt[0].id; S.selEdge = d.alt[0].id + "_" + d.alt[1]; } opt.changed(true); return; }
      if (d.handle || d.moved) { const sh = shapeOf(S.selSh); if (sh && sh.t === "rect") { if (sh.x0 > sh.x1) [sh.x0, sh.x1] = [sh.x1, sh.x0]; if (sh.y0 > sh.y1) [sh.y0, sh.y1] = [sh.y1, sh.y0]; } S.view = null; opt.changed(true); }
    }
    function finishPoly() { const m = M(); if (!S.poly || S.poly.length < 3) { S.poly = null; opt.changed(true); return; }
      const id = m.nid = Math.max(m.nid || 0, ...m.shapes.map((s) => s.id)) + 1, sh = { id, t: "poly", pts: S.poly };
      if (m.shapes.some((s) => !s.hole)) sh.hole = true; m.shapes.push(sh); S.poly = null; S.tool = "sel"; S.selSh = id; S.selEdge = null; S.view = null; opt.changed(true); }

    function panel() {
      const m = M(), ss = shapeOf(S.selSh), bc = S.selEdge && m.bcs[S.selEdge], kinds = FS.SIM_EDGE_KINDS[m.phys] || [], bad = FS.simCustomCheck(m);
      const K = bc ? kinds.find((k) => k[0] === bc.kind) : kinds[0];
      const tools = [["sel", "☝ Select"], ["rect", "▭ Rectangle"], ["circle", "◯ Circle"], ["poly", "⬠ Polygon"]];
      return `<div class="fe-field"><label>Physics</label><div class="fun-row l">${PHYS.map(([k, l]) => `<button class="fun-chip ${m.phys === k ? "on" : ""}" data-ph="${k}">${l}</button>`).join("")}</div></div>
        <div class="te-grid2"><div class="fe-field"><label>Drawing units</label><div class="fun-row l">${["mm", "cm", "m"].map((u) => `<button class="fun-chip ${m.unit === u ? "on" : ""}" data-un="${u}">${u}</button>`).join("")}</div></div>
          ${m.phys === "struct" ? `<label class="se-par"><span>Thickness (into the page)</span><input type="number" id="sdThick" value="${m.thick || 10}" min="0.1" step="0.5" inputmode="decimal"><em>mm</em></label>` : ""}</div>
        <div class="fe-field"><label>Draw <span class="fe-help">the first shape is the part; later shapes are holes in it</span></label><div class="fun-row l">${tools.map(([k, l]) => `<button class="fun-chip ${S.tool === k ? "on" : ""}" data-tool="${k}">${l}</button>`).join("")}
          ${S.poly ? `<button class="fun-chip go" id="sdPolyOk" ${S.poly.length >= 3 ? "" : "disabled"}>Finish shape (${S.poly.length} corners)</button><button class="fun-chip" id="sdPolyX">Cancel</button>` : ""}</div></div>
        ${ss ? `<div class="sd-box"><div class="sd-h"><b>${esc(FS.simShapeName(m, ss).replace(/^./, (c) => c.toUpperCase()))}</b> · ${ss.t === "poly" ? "polygon" : ss.t === "rect" ? "rectangle" : "circle"}
            <span class="se-la"><button id="sdHole">${ss.hole ? "Make it the part" : "Make it a hole"}</button><button id="sdDel" aria-label="Delete shape">Delete</button></span></div>
          ${SV[ss.t] ? `<div class="se-pars">${SV[ss.t].map(([k, l]) => `<label class="se-par"><span>${l}</span><input type="number" data-sv="${k}" value="${ss[k]}" step="any" inputmode="decimal"><em>${m.unit}</em></label>`).join("")}</div>`
            : `<label class="fe-sub">Corners (x, y; x, y; …)</label><input class="sd-pts" id="sdPts" value="${esc(ss.pts.map((p) => p.join(", ")).join("; "))}" aria-label="Polygon corners">`}
          ${ss.t === "circle" ? `<div class="te-add"><button class="fun-chip" data-sedge="${ss.id}_0">Set the rim's condition</button></div>` : ""}</div>` : ""}
        ${S.selEdge ? `<div class="sd-box edge"><div class="sd-h"><b>${esc(FS.simEdgeName(m, S.selEdge).replace(/^./, (c) => c.toUpperCase()))}</b></div>
          <div class="fun-row l">${kinds.map(([k, l]) => `<button class="fun-chip ${(bc ? bc.kind : kinds[0][0]) === k ? "on" : ""}" data-ek="${k}"><i class="sd-dot" style="background:${ECOL[k] || "rgba(255,255,255,.5)"}"></i>${esc(l)}</button>`).join("")}</div>
          ${bc && K && K[2] ? `<div class="se-pars"><label class="se-par"><span>${esc(K[2])}</span><input type="number" id="sdV" value="${bc.v ?? K[4]}" step="any" inputmode="decimal"><em>${esc(K[3])}</em></label>${K[5] ? `<label class="se-par"><span>${esc(K[5])}</span><input type="number" id="sdV2" value="${bc.v2 ?? K[7]}" step="any" inputmode="decimal"><em>${esc(K[6])}</em></label>` : ""}</div>` : ""}
          ${bc && bc.kind === "force" ? `<div class="fe-field"><label>Direction</label><div class="fun-row l">${[["down", "↓ Down"], ["up", "↑ Up"], ["left", "← Left"], ["right", "→ Right"]].map(([k, l]) => `<button class="fun-chip ${(bc.dir || "down") === k ? "on" : ""}" data-ed="${k}">${l}</button>`).join("")}</div></div>` : ""}</div>`
          : `<p class="fl-dim">Tap an edge of the drawing to choose what happens there.</p>`}
        ${bad ? `<div class="sd-warn">${esc(bad)}</div>` : `<div class="sd-ok">Ready to solve.</div>`}`;
    }
    function bind(root) {
      const $ = (id) => root.querySelector("#" + id), on = (sel, f) => root.querySelectorAll(sel).forEach((x) => x.onclick = () => f(x));
      const m = M(), num = (v) => { const n = FS.parseAnswer ? FS.parseAnswer(v) : +v; return isFinite(n) ? n : null; };
      on("[data-ph]", (x) => { if (m.phys === x.dataset.ph) return; if (Object.keys(m.bcs).length && !confirm("Changing the physics clears the edge conditions. Continue?")) return; m.phys = x.dataset.ph; m.bcs = {}; S.selEdge = null; opt.changed(true, "phys"); });
      on("[data-un]", (x) => { m.unit = x.dataset.un; opt.changed(true); });
      on("[data-tool]", (x) => { S.tool = x.dataset.tool; if (S.tool !== "poly") S.poly = null; opt.changed(true, "tool"); });
      if ($("sdThick")) $("sdThick").onchange = (e) => { const v = num(e.target.value); if (v > 0) m.thick = v; opt.changed(false); };
      if ($("sdPolyOk")) $("sdPolyOk").onclick = finishPoly;
      if ($("sdPolyX")) $("sdPolyX").onclick = () => { S.poly = null; opt.changed(true); };
      const ss = shapeOf(S.selSh);
      if (ss) {
        $("sdDel").onclick = () => { m.shapes.splice(m.shapes.indexOf(ss), 1); for (const k of Object.keys(m.bcs)) if (k.startsWith(ss.id + "_")) delete m.bcs[k]; S.selSh = S.selEdge = null; S.view = null; opt.changed(true); };
        $("sdHole").onclick = () => { if (ss.hole) { for (const s of m.shapes) s.hole = true; ss.hole = false; m.shapes.splice(m.shapes.indexOf(ss), 1); m.shapes.unshift(ss); } else ss.hole = true; opt.changed(true); };
        root.querySelectorAll("[data-sv]").forEach((x) => x.onchange = () => { const v = num(x.value); if (v == null || (x.dataset.sv === "r" && !(v > 0))) { x.value = ss[x.dataset.sv]; return; } ss[x.dataset.sv] = v; S.view = null; opt.changed(true); });
        if ($("sdPts")) $("sdPts").onchange = (e) => { const pts = e.target.value.split(";").map((q) => q.split(",").map((v) => num(v))).filter((p) => p.length === 2 && p.every((v) => v != null));
          if (pts.length >= 3) { if (pts.length !== ss.pts.length) for (const k of Object.keys(m.bcs)) if (k.startsWith(ss.id + "_")) delete m.bcs[k]; ss.pts = pts; S.view = null; } opt.changed(true); };
        on("[data-sedge]", (x) => { S.selEdge = x.dataset.sedge; opt.changed(true); });
      }
      if (S.selEdge) {
        on("[data-ek]", (x) => { const k = x.dataset.ek, K = (FS.SIM_EDGE_KINDS[m.phys] || []).find((q) => q[0] === k);
          if (K === FS.SIM_EDGE_KINDS[m.phys][0]) delete m.bcs[S.selEdge]; else m.bcs[S.selEdge] = Object.assign({ kind: k }, K[2] ? { v: K[4] } : {}, K[5] ? { v2: K[7] } : {}, k === "force" ? { dir: "down" } : {});
          opt.changed(true, "edge"); });
        const bc = m.bcs[S.selEdge];
        if ($("sdV")) $("sdV").onchange = (e) => { const v = num(e.target.value); if (v != null) bc.v = v; opt.changed(false, "value"); };
        if ($("sdV2")) $("sdV2").onchange = (e) => { const v = num(e.target.value); if (v != null) bc.v2 = v; opt.changed(false, "value"); };
        on("[data-ed]", (x) => { bc.dir = x.dataset.ed; opt.changed(true); });
      }
    }
    const tip = () => S.tool === "rect" ? "<b>Drag</b> on the drawing to make a rectangle." : S.tool === "circle" ? "<b>Drag</b> from the centre outwards to make a circle."
      : S.tool === "poly" ? "<b>Tap</b> each corner; tap the first corner (or Finish shape) to close it." : "<b>Tap an edge</b> to set its condition, tap a shape to select it, drag to move it or its white handles.";
    return { panel, bind, draw, down, move, up, tip, state: S, finishPoly };
  };
})();
