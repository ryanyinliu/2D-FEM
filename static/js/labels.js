/* Copyright (c) 2026 Ryan Liu. All rights reserved. Multiphysics Studio Student - proprietary; see LICENSE.md.
   Copying, redistributing or reselling this file or the app is prohibited without written permission. */
/* labels.js - explanation labels on a result plot: automatic labels (hottest / coldest point, fastest flow,
   each heated or solid part, inlets and outlets) and the user's own labels, drawn as bubbles with a leader
   arrow to the labelled point. Two layouts: "near" (bubbles around their targets, no overlaps, clear of
   given screen areas) and "margins" (bubbles stacked in columns left and right of the model, as in an
   annotated figure). Shared by the app, the picture export and the tests. */
var FS = (typeof FS !== "undefined") ? FS : {};
(function (FS) {
  "use strict";
  FS.LABEL_COLORS = ["#2e7d32", "#1565c0", "#8e24aa", "#e65100", "#00796b", "#c62828", "#283593", "#5d4037", "#00838f", "#ad1457"];

  /* automatic labels from a solved model. fmt(value, quantity) formats a value with its unit. */
  FS.autoLabels = function (sk, s, fmt) {
    const m = s.m, n2 = m.n2, X = m.X, first = [], parts = [], open = [], last = [];
    let R = null; try { R = FS.regions(sk); } catch (e) { R = null; }
    const node = (i) => [X[2 * i], X[2 * i + 1]];
    if (s.heat) {
      let imax = 0, imin = 0;
      for (let i = 0; i < n2; i++) { const T = s.U[s.oT + i]; if (T > s.U[s.oT + imax]) imax = i; if (T < s.U[s.oT + imin]) imin = i; }
      first.push({ p: node(imax), title: "Hottest point", body: "T = " + fmt(s.U[s.oT + imax], "temperature"), kind: "auto" });
      first.push({ p: node(imin), title: "Coldest point", body: "T = " + fmt(s.U[s.oT + imin], "temperature"), kind: "auto", T: s.U[s.oT + imin] });
      // parts: every area with a heat source, and solid areas (peak and mean temperature)
      if (R) {
        R.faces.forEach((f, fi) => {
          if (f.mat.kind === "void" || !(f.q || f.mat.kind === "solid")) return;
          let mx = -Infinity, sum = 0, area = 0;
          for (let e = 0; e < m.nt; e++) {
            if (m.reg[e] !== fi) continue;
            let te = 0; for (let j = 0; j < 6; j++) { const T = s.U[s.oT + m.conn[6 * e + j]]; te += T / 6; if (T > mx) mx = T; }
            let a = 0; for (let q = 0; q < (m.wdet.length / m.nt); q++) a += m.wdet[e * (m.wdet.length / m.nt) + q];
            sum += te * a; area += a;
          }
          if (!(area > 0)) return;
          const ra = f.assigned >= 0 && sk.regions[f.assigned] ? sk.regions[f.assigned] : null;
          const name = ra && ra.label ? ra.label.replace(/,.*$/, "") : f.mat.name.replace(/ \(.*\)$/, "") + (f.q ? " (heated)" : "");
          parts.push({ p: f.pt.slice(), title: name, body: `max ${fmt(mx, "temperature")} · mean ${fmt(sum / area, "temperature")}`, kind: "auto", T: mx, q: f.q, grp: f.mat.name + "|" + (f.q || 0), named: !!(ra && ra.label) });
        });
        parts.sort((a, b) => (b.q ? 1 : 0) - (a.q ? 1 : 0) || b.T - a.T);
        // identical parts (same material and heat source, e.g. a row of fins) share one label: the hottest
        // of them, named after the one the user labelled, if any
        const seen = new Map(); for (const p of parts) { const g = seen.get(p.grp); if (g) { g.n++; if (p.named && !g.named) g.title = p.title; } else seen.set(p.grp, Object.assign(p, { n: 1 })); }
        parts.length = 0; for (const p of seen.values()) { if (p.n > 1) p.title += ` (hottest of ${p.n})`; parts.push(p); }
      }
    }
    if (s.flow) {
      let imax = 0, vmax = 0;
      for (let i = 0; i < n2; i++) { const v = Math.hypot(s.U[i], s.U[n2 + i]); if (v > vmax) { vmax = v; imax = i; } }
      if (vmax > 0) first.push({ p: node(imax), title: "Fastest flow", body: "|u| = " + fmt(vmax, "velocity"), kind: "auto" });
      // openings: mean normal speed (and mean temperature) across each inlet / outlet edge
      for (const e of sk.entities) {
        const f = e.bc.flow, p0 = +(e.bc.flowVal || [0])[0] || 0;
        const isIn = f === "inlet" || f === "flowrate" || (f === "pressure" && p0 > 0), isOut = f === "outlet" || (f === "pressure" && p0 <= 0);
        if (!isIn && !isOut) continue;
        let un = 0, T = 0, n = 0, fluid = "";
        for (let k = 1; k < 40; k++) {
          const t = k / 40, p = e.point(t), q = e.point(Math.min(1, t + 1e-3)), d = [q[0] - p[0], q[1] - p[1]], L = Math.hypot(d[0], d[1]) || 1;
          const nx = d[1] / L, ny = -d[0] / L, pi = [p[0] - nx * 1e-6 * sk.scale(), p[1] - ny * 1e-6 * sk.scale()];
          const pp = s.locate(p[0], p[1]) ? p : s.locate(pi[0], pi[1]) ? pi : [p[0] + nx * 1e-6 * sk.scale(), p[1] + ny * 1e-6 * sk.scale()];
          const u = s.evaluate(pp[0], pp[1], "u"), v = s.evaluate(pp[0], pp[1], "v");
          if (!isFinite(u)) continue;
          un += Math.abs(u * nx + v * ny); if (s.heat) T += s.evaluate(pp[0], pp[1], "T"); n++;
          if (!fluid && R && R.face) for (const sg of [1, -1]) {      // a point just inside the domain names the fluid
            const fi = R.face(p[0] + sg * nx * 2e-3 * sk.scale(), p[1] + sg * ny * 2e-3 * sk.scale());
            if (fi >= 0 && R.faces[fi].mat.kind === "fluid") { fluid = R.faces[fi].mat.name.replace(/ \(.*\)$/, ""); break; }
          }
        }
        if (!n) continue;
        const bits = [];
        if (f === "pressure") bits.push("p = " + fmt(p0, "pressure"));
        bits.push("mean " + fmt(un / n, "velocity"));
        if (s.heat) bits.push(fmt(T / n, "temperature"));
        open.push({ Tm: s.heat ? T / n : null, p: e.point(0.5), title: (fluid ? fluid + " " : "") + (isIn ? "inlet" : "outlet"), body: bits.join(" · "), kind: "auto" });
      }
    }
    for (const o of open) o.title = o.title.charAt(0).toUpperCase() + o.title.slice(1);
    const cold = first.find((x) => x.title === "Coldest point");
    if (cold && open.some((o) => /inlet/i.test(o.title) && o.Tm != null && Math.abs(o.Tm - cold.T) < 0.05)) first.splice(first.indexOf(cold), 1);
    const out = first.concat(open, parts);
    // drop labels whose targets coincide (within 1 % of the model size)
    const tol = 0.01 * sk.scale(), keep = [];
    for (const it of out) if (!keep.some((k) => Math.hypot(k.p[0] - it.p[0], k.p[1] - it.p[1]) < tol)) keep.push(it);
    return keep.slice(0, 12);
  };

  // text lines of a bubble, wrapped to maxW
  function wrap(ctx, text, maxW) {
    // keep a number with its unit and "=" with its number
    const t0 = String(text).replace(/([=≈<>]) /g, "$1\u00a0").replace(/(\d) (?=[^\s·\d])/g, "$1\u00a0");
    const words = t0.split(" "), lines = []; let cur = "";
    for (const w of words) { const t = cur ? cur + " " + w : w; if (ctx.measureText(t).width <= maxW || !cur) cur = t; else { lines.push(cur); cur = w; } }
    if (cur) lines.push(cur); return lines;
  }
  function measure(ctx, it, k, maxW) {
    const pad = 7 * k, fT = `700 ${Math.round(13 * k)}px system-ui, sans-serif`, fB = `400 ${Math.round(12 * k)}px system-ui, sans-serif`;
    ctx.font = fT; const tl = it.title ? wrap(ctx, it.title, maxW - 2 * pad) : [];
    ctx.font = fB; const bl = it.body ? wrap(ctx, it.body, maxW - 2 * pad) : [];
    let w = 0; ctx.font = fT; for (const t of tl) w = Math.max(w, ctx.measureText(t).width); ctx.font = fB; for (const t of bl) w = Math.max(w, ctx.measureText(t).width);
    return { w: w + 2 * pad, h: 2 * pad + tl.length * 16 * k + bl.length * 15 * k, tl, bl, fT, fB, pad, k };
  }
  const overlap = (a, b, g) => a[0] < b[2] + g && b[0] < a[2] + g && a[1] < b[3] + g && b[1] < a[3] + g;
  function segInter(p1, p2, p3, p4) {
    const o = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    return o(p1, p2, p3) * o(p1, p2, p4) < 0 && o(p3, p4, p1) * o(p3, p4, p2) < 0;
  }
  function segRect(p, q, r) {
    const E = [[[r[0], r[1]], [r[2], r[1]]], [[r[2], r[1]], [r[2], r[3]]], [[r[2], r[3]], [r[0], r[3]]], [[r[0], r[3]], [r[0], r[1]]]];
    const inside = (a) => a[0] > r[0] && a[0] < r[2] && a[1] > r[1] && a[1] < r[3];
    return inside(p) || inside(q) || E.some(([a, b]) => segInter(p, q, a, b));
  }
  // distance from point c to segment ab, and between two segments
  function ptSeg(c, a, b) {
    const dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy || 1e-12, t = Math.max(0, Math.min(1, ((c[0] - a[0]) * dx + (c[1] - a[1]) * dy) / L2));
    return Math.hypot(a[0] + t * dx - c[0], a[1] + t * dy - c[1]);
  }
  const segSeg = (a, b, c, d) => segInter(a, b, c, d) ? 0 : Math.min(ptSeg(a, c, d), ptSeg(b, c, d), ptSeg(c, a, b), ptSeg(d, a, b));
  const nearestOnRect = (r, t) => [Math.max(r[0], Math.min(r[2], t[0])), Math.max(r[1], Math.min(r[3], t[1]))];

  /* bubbles around their targets. box = [x0, y0, x1, y1] usable area; avoid = rects to keep clear */
  FS.layoutLabelsNear = function (ctx, items, v, box, avoid, k, soft) {
    k = k || 1; const placed = [], arrows = [], maxW = Math.min(200 * k, (box[2] - box[0]) * 0.5);
    const targets = items.map((it) => [v.sx(it.p[0]), v.sy(it.p[1])]);
    let hidden = 0;
    items.forEach((it, i) => {
      const t = targets[i];
      if (!(t[0] >= box[0] && t[0] <= box[2] && t[1] >= box[1] && t[1] <= box[3])) { hidden++; return; }
      const M = measure(ctx, it, k, maxW);
      let best = null;
      for (const pass of soft ? [0, 1, 2] : [1, 2])                 // first try spots clear of the model (soft area), then anywhere, then
                                                                     // (targets packed closely, e.g. fins a few px apart) with a smaller clearance from other targets
      for (const d of [44, 74, 110, 160, 220, 300, 400].map((x) => x * k)) {
        if (best) break;
        for (const a of [-45, -135, 45, 135, -90, 90, 0, 180, -20, -160, 20, 160]) {
          const c = Math.cos(a * Math.PI / 180), s = Math.sin(a * Math.PI / 180);
          const cx = t[0] + c * (d + M.w / 2 * Math.abs(c)), cy = t[1] + s * (d + M.h / 2 * Math.abs(s));
          const r = [cx - M.w / 2, cy - M.h / 2, cx + M.w / 2, cy + M.h / 2];
          if (r[0] < box[0] || r[1] < box[1] || r[2] > box[2] || r[3] > box[3]) continue;
          if (avoid.some((b) => overlap(r, b, 4 * k)) || placed.some((p) => overlap(r, p.r, 6 * k))) continue;
          if (pass === 0 && overlap(r, soft, 2 * k)) continue;
          const tm = (pass === 2 ? 3 : 10) * k, tp = (pass === 2 ? 5 : 14) * k;
          if (targets.some((q, j) => j !== i && q[0] > r[0] - tm && q[0] < r[2] + tm && q[1] > r[1] - tm && q[1] < r[3] + tm)) continue;   // never cover another target
          const st = nearestOnRect(r, t);
          if (placed.some((p) => segRect(st, t, p.r)) || arrows.some((ar) => segSeg(st, t, ar[0], ar[1]) < 8 * k)) continue;   // no crossing, no running alongside
          if (targets.some((q, j) => j !== i && ptSeg(q, st, t) < tp)) continue;                                               // never through another target
          if (placed.some((p) => segRect(p.st, p.t, r))) continue;
          best = { r, st }; break;
        }
      }
      if (!best) { hidden++; return; }
      placed.push({ r: best.r, st: best.st, t, M, col: it.color || FS.LABEL_COLORS[i % FS.LABEL_COLORS.length], it });
      arrows.push([best.st, t]);
    });
    return { placed, hidden };
  };

  /* bubbles in columns beside the model: cols = { left: [x0, x1], right: [x0, x1] }, band = [top, bottom] */
  FS.layoutLabelsMargins = function (ctx, items, v, cols, band, k, midX) {
    k = k || 1;
    const side0 = items.map((it) => (v.sx(it.p[0]) < midX ? "left" : "right"));
    // an arrow that cannot reach its point cleanly may move to the other column, kept only if that lowers the
    // number of clashing arrows (greedy, a few rounds)
    const crosses = (P) => { let n = 0; for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) if (segSeg(P[i].st, P[i].t, P[j].st, P[j].t) < 0.5) n++; return n; };
    const clashes = (r) => r.placed.filter((p) => p.clash).length + 10 * crosses(r.placed);     // a crossing is far worse than a near miss
    let res = marginsOnce(ctx, items, v, cols, band, k, side0), best = clashes(res);
    for (let round = 0; round < 3 && best > 0; round++) {
      let improved = false;
      for (const p of res.placed.filter((q) => q.clash)) {
        const i = p.idx; side0[i] = side0[i] === "left" ? "right" : "left";
        const r2 = marginsOnce(ctx, items, v, cols, band, k, side0), c2 = clashes(r2);
        if (c2 < best) { res = r2; best = c2; improved = true; break; }
        side0[i] = side0[i] === "left" ? "right" : "left";
      }
      if (!improved) break;
    }
    return res;
  };
  function marginsOnce(ctx, items, v, cols, band, k, side0) {
    const placed = [], gap = 10 * k;
    const sides = { left: [], right: [] };
    items.forEach((it, i) => { const t = [v.sx(it.p[0]), v.sy(it.p[1])]; sides[side0[i]].push({ it, i, t }); });
    for (const side of ["left", "right"]) {
      const L = sides[side].sort((a, b) => a.t[1] - b.t[1]), [x0, x1] = cols[side], W = x1 - x0;
      for (const o of L) { o.M = measure(ctx, o.it, k, W); o.M.w = W; o.y = o.t[1] - o.M.h / 2; }
      // least-squares positions under "no overlap, keep order" (pool adjacent violators), then clamp to the band
      const n = L.length, off = [];
      let acc = 0; for (let j = 0; j < n; j++) { off.push(acc); acc += L[j].M.h + gap; }
      const blocks = [];
      for (let j = 0; j < n; j++) {
        blocks.push([L[j].y - off[j], 1]);
        while (blocks.length > 1 && blocks[blocks.length - 2][0] / blocks[blocks.length - 2][1] > blocks[blocks.length - 1][0] / blocks[blocks.length - 1][1]) { const b = blocks.pop(); blocks[blocks.length - 1][0] += b[0]; blocks[blocks.length - 1][1] += b[1]; }
      }
      const z = []; for (const [sm, c] of blocks) for (let q = 0; q < c; q++) z.push(sm / c);
      const lo = band[0], hi = band[1] - acc + gap;
      for (let j = 0; j < n; j++) { const y = Math.min(Math.max(z[j], lo), Math.max(lo, hi)) + off[j]; L[j].y = y; }
      // two arrows from one column that cross (targets at about the same height, at different depths) are
      // uncrossed by swapping their bubbles: the slots stay, the order changes
      const sx = side === "left" ? x1 : x0, mid = (o) => [sx, o.y + o.M.h / 2];
      const crossing = (A, B) => { const o = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]), a0 = mid(A), b0 = mid(B);
        return o(a0, A.t, b0) * o(a0, A.t, B.t) < 0 && o(b0, B.t, a0) * o(b0, B.t, A.t) < 0; };
      for (let it = 0, swapped = true; swapped && it < 4 * n * n; it++) {
        swapped = false;
        for (let i = 0; i < n && !swapped; i++) for (let j = i + 1; j < n && !swapped; j++) if (crossing(L[i], L[j])) {
          [L[i], L[j]] = [L[j], L[i]]; let y = L[0].y - (L[0].y - Math.min(...L.map((q) => q.y))); y = Math.min(...L.map((q) => q.y));
          for (const o of L) { o.y = y; y += o.M.h + gap; } swapped = true;   // re-stack in the new order from the same top
        }
      }
      for (const o of L) {
        const r = [x0, o.y, x1, o.y + o.M.h], st = [side === "left" ? x1 : x0, o.y + o.M.h / 2];
        placed.push({ r, st, t: o.t, M: o.M, col: o.it.color || FS.LABEL_COLORS[o.i % FS.LABEL_COLORS.length], it: o.it, idx: o.i });
      }
    }
    // each arrow may leave its bubble anywhere along the inner edge: take the first start that keeps the arrow
    // clear of other targets and of the arrows already fixed (no crossing, not alongside)
    const fixed = [];
    // short arrows first: a long arrow can bend its start around them, a short one has little room
    for (const p of placed.slice().sort((a, b) => Math.abs(a.st[0] - a.t[0]) - Math.abs(b.st[0] - b.t[0]))) {
      const y0 = p.r[1] + 8 * k, y1 = p.r[3] - 8 * k, yc = (p.r[1] + p.r[3]) / 2, cands = [yc];
      for (let d = 6 * k; yc - d >= y0 || yc + d <= y1; d += 6 * k) { if (yc - d >= y0) cands.push(yc - d); if (yc + d <= y1) cands.push(yc + d); }
      let best = null, bestScore = Infinity;
      for (const y of cands) {
        const st = [p.st[0], y];
        const clash = placed.some((q) => q !== p && ptSeg(q.t, st, p.t) < 14 * k) || fixed.some((f) => segSeg(st, p.t, f[0], f[1]) < 8 * k);
        if (!clash) { best = st; p.clash = false; break; }
        // no clean start: never cross another arrow if any start avoids it; then keep clear of other targets
        const sc = Math.min(...placed.filter((q) => q !== p).map((q) => ptSeg(q.t, st, p.t))), cr = fixed.some((f) => segSeg(st, p.t, f[0], f[1]) < 0.5) ? 1e6 : 0;
        if (cr - sc < bestScore) { bestScore = cr - sc; best = st; p.clash = true; }
      }
      p.st = best; fixed.push([best, p.t]);
    }
    return { placed, hidden: 0 };
  }

  // leader arrows first, then bubbles on top
  FS.drawLabelBubbles = function (ctx, placed, k) {
    k = k || 1;
    ctx.save(); ctx.lineCap = "round"; ctx.lineJoin = "round";
    for (const p of placed) {
      const t = p.t, s = p.st, ang = Math.atan2(t[1] - s[1], t[0] - s[0]), ring = 7 * k, Lh = 13 * k;
      const tip = [t[0] - (ring + 2 * k) * Math.cos(ang), t[1] - (ring + 2 * k) * Math.sin(ang)], base = [tip[0] - Lh * Math.cos(ang), tip[1] - Lh * Math.sin(ang)];
      const nx = -Math.sin(ang), ny = Math.cos(ang), hw = 6 * k;
      for (const [w, c] of [[6 * k, "#fff"], [3 * k, p.col]]) {
        ctx.strokeStyle = c; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(s[0], s[1]); ctx.lineTo(base[0], base[1]); ctx.stroke();
      }
      ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.moveTo(tip[0] + 2 * k * Math.cos(ang), tip[1] + 2 * k * Math.sin(ang)); ctx.lineTo(base[0] + (hw + 2 * k) * nx - 2 * k * Math.cos(ang), base[1] + (hw + 2 * k) * ny - 2 * k * Math.sin(ang)); ctx.lineTo(base[0] - (hw + 2 * k) * nx - 2 * k * Math.cos(ang), base[1] - (hw + 2 * k) * ny - 2 * k * Math.sin(ang)); ctx.closePath(); ctx.fill();
      ctx.fillStyle = p.col; ctx.beginPath(); ctx.moveTo(tip[0], tip[1]); ctx.lineTo(base[0] + hw * nx, base[1] + hw * ny); ctx.lineTo(base[0] - hw * nx, base[1] - hw * ny); ctx.closePath(); ctx.fill();
      ctx.lineWidth = 5 * k; ctx.strokeStyle = "#fff"; ctx.beginPath(); ctx.arc(t[0], t[1], ring, 0, 7); ctx.stroke();
      ctx.lineWidth = 2.5 * k; ctx.strokeStyle = p.col; ctx.beginPath(); ctx.arc(t[0], t[1], ring, 0, 7); ctx.stroke();
    }
    for (const p of placed) {
      const r = p.r, M = p.M, rad = 8 * k;
      ctx.fillStyle = "rgba(255,255,255,.97)"; ctx.strokeStyle = p.col; ctx.lineWidth = 2.5 * k;
      ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(r[0], r[1], r[2] - r[0], r[3] - r[1], rad); else ctx.rect(r[0], r[1], r[2] - r[0], r[3] - r[1]); ctx.fill(); ctx.stroke();
      ctx.textBaseline = "top"; ctx.textAlign = "left";
      let y = r[1] + M.pad;
      ctx.font = M.fT; ctx.fillStyle = p.col; for (const t of M.tl) { ctx.fillText(t, r[0] + M.pad, y); y += 16 * k; }
      ctx.font = M.fB; ctx.fillStyle = "#1e2630"; for (const t of M.bl) { ctx.fillText(t, r[0] + M.pad, y); y += 15 * k; }
    }
    ctx.restore();
  };
})(FS);
