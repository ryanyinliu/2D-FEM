/* Copyright (c) 2026 Ryan Liu. All rights reserved. Multiphysics Studio Student - proprietary; see LICENSE.md.
   Copying, redistributing or reselling this file or the app is prohibited without written permission. */
/* lessons.js - step-through animated lessons for fun mode, built-in and user-made.
   FS.mathHTML(text)     text with $inline$ and $$display$$ LaTeX (KaTeX), **bold**, blank line = new paragraph
   FS.texHTML(tex, disp) one LaTeX snippet
   FS.LESSON_ANIMS       the animation library: { id: { name, cat, params: [{k, label, min, max, step, def, unit}],
                         draw(g, W, H, t, P), readout(P) -> LaTeX with live numbers } }
   FS.LESSONS            the built-in lessons. A lesson: { id, title, cat, level, summary, steps: [step] }
                         step: { title, text, anim: { type, params, slider }, formula: { tex, vars }, table: [[q, sym, val, unit]],
                                 check: { q, answer, unit, tol } }  or the final { solution: { problem: id } | {inline problem} }
   User lessons use exactly the same format (and the same player), so they look the same. */
var FS = (typeof FS !== "undefined") ? FS : {};
(function (FS) {
  "use strict";
  const T = String.raw;
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  FS.texHTML = (tex, display) => {
    if (typeof katex === "undefined") return `<code>${esc(tex)}</code>`;
    try { return katex.renderToString(String(tex), { throwOnError: true, displayMode: !!display, strict: "ignore" }); }
    catch (e) { return `<span class="tex-err" title="${esc(e.message)}">${esc(tex)}</span>`; }
  };
  FS.texError = (tex) => { if (typeof katex === "undefined") return null; try { katex.renderToString(String(tex), { throwOnError: true, strict: "ignore" }); return null; } catch (e) { return e.message.replace(/^KaTeX parse error: /, ""); } };
  FS.mathHTML = (text) => {
    const out = []; const s = String(text == null ? "" : text);
    s.split(/\n\s*\n/).forEach((para) => {
      let h = "", i = 0;
      while (i < para.length) {
        if (para.startsWith("$$", i)) { const j = para.indexOf("$$", i + 2); if (j < 0) { h += esc(para.slice(i)); break; } h += FS.texHTML(para.slice(i + 2, j), true); i = j + 2; continue; }
        if (para[i] === "$") { const j = para.indexOf("$", i + 1); if (j < 0) { h += esc(para.slice(i)); break; } h += FS.texHTML(para.slice(i + 1, j), false); i = j + 1; continue; }
        let j = para.indexOf("$", i); if (j < 0) j = para.length;
        h += esc(para.slice(i, j)).replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>").replace(/\n/g, "<br>"); i = j;
      }
      out.push(`<p>${h}</p>`);
    });
    return out.join("");
  };

  /* ------------------------------------------------------------ drawing helpers */
  const C = { bg0: "#0b1020", bg1: "#03050a", ink: "#e9eef6", dim: "rgba(233,238,246,.55)", hot: "#ff5a36", warm: "#ffb340", cold: "#33b5ff", ice: "#7fe7ff", steel: "#9aa7b3", field: "#7fe7ff", good: "#3ddc84", mag: "#c77dff", N: "#ff3b3b", S: "#2f6bff" };
  const bg = (g, W, H) => { const gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, C.bg0); gr.addColorStop(1, C.bg1); g.fillStyle = gr; g.fillRect(0, 0, W, H); };
  const arrow = (g, x0, y0, x1, y1, col, w, head) => {
    const a = Math.atan2(y1 - y0, x1 - x0), L = Math.hypot(x1 - x0, y1 - y0), hd = Math.min(head || 9, L * 0.5);
    g.strokeStyle = g.fillStyle = col; g.lineWidth = w || 2; g.lineCap = "round";
    g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1 - hd * 0.7 * Math.cos(a), y1 - hd * 0.7 * Math.sin(a)); g.stroke();
    g.beginPath(); g.moveTo(x1, y1); g.lineTo(x1 - hd * Math.cos(a - 0.42), y1 - hd * Math.sin(a - 0.42)); g.lineTo(x1 - hd * Math.cos(a + 0.42), y1 - hd * Math.sin(a + 0.42)); g.closePath(); g.fill();
  };
  // Labels and small graphs are collected while a frame is drawn and placed at the end. The placer looks at the
  // finished picture (a low-resolution copy of the canvas) and puts each graph and label at the nearest spot that
  // is clear of the drawing, inside the frame and clear of other labels; labels get a dark backing.
  let LQ = null, GQ = null;
  const label = (g, s, x, y, col, size, align, base) => {
    const L = { s: String(s), x, y, col: col || C.ink, size: size || 13, align: align || "center", base: base || "middle", m: g.getTransform() };
    if (LQ) LQ.push(L); else placeAll(g, [], [L]);
  };
  function busyMap(g) {
    const c = g.canvas; if (!c || !c.width || typeof document === "undefined") return null;
    const k = Math.max(1, Math.ceil(Math.max(c.width, c.height) / 320)), w = Math.ceil(c.width / k), h = Math.ceil(c.height / k);
    let o = busyMap.c; if (!o) o = busyMap.c = document.createElement("canvas"); if (o.width !== w || o.height !== h) { o.width = w; o.height = h; }
    const og = o.getContext("2d", { willReadFrequently: true }); og.globalCompositeOperation = "copy"; og.imageSmoothingEnabled = true; og.drawImage(c, 0, 0, w, h);
    const d = og.getImageData(0, 0, w, h).data, b = new Uint8Array(w * h);
    // busy = an edge (a line, an outline, text): a clear step in brightness to a neighbour. Flat fills and the
    // background gradient are fine to sit on; faint guide lines are too.
    const v = new Int16Array(w * h); for (let i = 0; i < w * h; i++) v[i] = Math.max(d[4 * i], d[4 * i + 1], d[4 * i + 2]);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x;
      if (x + 1 < w && Math.abs(v[i] - v[i + 1]) > 30) b[i] = b[i + 1] = 1;
      if (y + 1 < h && Math.abs(v[i] - v[i + w]) > 30) b[i] = b[i + w] = 1; }
    // prefix sums: busy count in any box in O(1)
    // prefix sums: busy count in any box in O(1). Labels may sit on a flat fill (edges map); graphs may not (any map).
    const sums = (b) => { const S = new Int32Array((w + 1) * (h + 1)); for (let y = 0; y < h; y++) { let r = 0; for (let x = 0; x < w; x++) { r += b[y * w + x]; S[(y + 1) * (w + 1) + x + 1] = S[y * (w + 1) + x + 1] + r; } } return S; };
    const any = new Uint8Array(w * h); for (let i = 0; i < w * h; i++) any[i] = b[i] || v[i] > 44 ? 1 : 0;
    const M = { k, w, h, extra: [] }, SE = sums(b), SA = sums(any);
    M.busy = (x0, y0, x1, y1, all) => {   // device px → fraction of the box that is drawing
      const S = all ? SA : SE, a = Math.max(0, Math.floor(x0 / k)), bb = Math.max(0, Math.floor(y0 / k)), cc = Math.min(w, Math.ceil(x1 / k)), dd = Math.min(h, Math.ceil(y1 / k));
      if (cc <= a || dd <= bb) return 1; const n = S[dd * (w + 1) + cc] - S[bb * (w + 1) + cc] - S[dd * (w + 1) + a] + S[bb * (w + 1) + a];
      let f = n / ((cc - a) * (dd - bb)); for (const r of M.extra) { const ox = Math.min(x1, r[2]) - Math.max(x0, r[0]), oy = Math.min(y1, r[3]) - Math.max(y0, r[1]); if (ox > 0 && oy > 0) f += 2 * ox * oy / ((x1 - x0) * (y1 - y0)); }
      return f; };
    return M;
  }
  // the best spot for a w×h box (device px) wanted at (x, y): clear of drawing, close to where it was asked for
  function spot(M, Wd, Hd, x, y, w, h, reach, sx, sy, all) {
    const fit = (v, lo, hi) => Math.max(lo, Math.min(hi, v)), m = 3;
    let best = null;
    for (let ry = -reach; ry <= reach; ry++) for (let rx = -reach; rx <= reach; rx++) {
      const X = fit(x + rx * sx, m, Wd - w - m), Y = fit(y + ry * sy, m, Hd - h - m);
      const busy = M ? M.busy(X, Y, X + w, Y + h, all) : 0, dist = Math.hypot((X - x) / Math.max(w, 30), (Y - y) / Math.max(h, 12));
      const cost = busy * 40 + dist * 0.6 + (X !== x + rx * sx || Y !== y + ry * sy ? 0.05 : 0);
      if (!best || cost < best[2] - 1e-9) best = [X, Y, cost];
    }
    return best;
  }
  // Work out where every graph and label goes on the finished picture. Labels with no clear spot are reported
  // in `fails` (long ones only: a symbol such as "N" or "σ₁" belongs next to its feature).
  function layout(g, gq, lq, band) {
    const c = g.canvas && g.canvas.width > 0 ? g.canvas : null, Wd = c ? c.width : 1e4, Hd = c ? c.height : 1e4, M = busyMap(g), out = { gp: [], lp: [], fails: [] };
    for (const G of gq) {
      const m = G.m, k = Math.hypot(m.a, m.b) || 1; g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.font = "600 11px system-ui"; const tw = G.title ? g.measureText(G.title).width : 0; g.restore();
      const w = Math.max(G.w, tw + 2) * k, h = (G.h + 16) * k, x = m.a * G.x + m.e, y = m.f + m.d * (G.y - 16);
      const sp = spot(M, Wd, Hd, x, y, w, h, 6, Math.max(8, w * 0.12), Math.max(8, h * 0.15), true);
      out.gp.push([G.x + (sp[0] - x) / k, G.y + (sp[1] - y) / k]); if (M) M.extra.push([sp[0], sp[1], sp[0] + w, sp[1] + h]);
    }
    let bandX = 0, bandRow = 0; if (band && M) M.extra.push([0, 0, Wd, band.h]);
    lq.forEach((L, i) => {
      const m = L.m, k = Math.hypot(m.a, m.b) || 1, rot = Math.abs(m.b) > 1e-6 || Math.abs(m.c) > 1e-6, pad = 3;
      let size = L.size; g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.font = `600 ${size}px system-ui`; let w = g.measureText(L.s).width;
      const maxW = Wd / k - 2 * (pad + 3); if (!rot && w > maxW) { size = Math.max(7, size * maxW / w); g.font = `600 ${size}px system-ui`; w = g.measureText(L.s).width; } g.restore();
      let h = size * 1.18;
      let bx = L.align === "center" ? L.x - w / 2 : (L.align === "right" || L.align === "end") ? L.x - w : L.x;
      let by = L.base === "middle" ? L.y - h / 2 : (L.base === "bottom" || L.base === "alphabetic" || L.base === "ideographic") ? L.y - h * 0.82 : L.y;
      let m2 = m, back = true;
      if (band && band.set.has(i)) {   // into the caption band at the top, left to right, row by row
        const kb = band.k, room = (Wd - 12) / kb - 2 * pad; if (w > room) { size = Math.max(7, size * room / w); g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.font = `600 ${size}px system-ui`; w = g.measureText(L.s).width; g.restore(); h = size * 1.18; }
        const BW = (w + 2 * pad) * kb; if (bandX && bandX + BW > Wd - 6) { bandX = 0; bandRow++; }
        m2 = new DOMMatrix([kb, 0, 0, kb, 0, 0]); bx = (6 + bandX) / kb + pad; by = (4 + bandRow * band.row) / kb + pad; bandX += BW + 8; back = false;
        if (M) M.extra.push([bx * kb - pad, by * kb - pad, (bx + w + pad) * kb, (by + h + pad) * kb]);
      } else if (!rot) {
        const BW = (w + 2 * pad) * k, BH = (h + 2 * pad) * k, X = m.a * (bx - pad) + m.e, Y = m.d * (by - pad) + m.f, short = [...L.s].length <= 2;
        const sp = spot(M, Wd, Hd, X, Y, BW, BH, short ? 3 : 7, short ? BW * 0.4 : Math.max(6, BW * 0.18), BH * (short ? 0.4 : 0.45));
        bx = (sp[0] - m.e) / m.a + pad; by = (sp[1] - m.f) / m.d + pad;
        const busy = M ? M.busy(sp[0], sp[1], sp[0] + BW, sp[1] + BH) : 0; if (busy > 0.002 && !short) out.fails.push(i);
        if (M) M.extra.push([sp[0], sp[1], sp[0] + BW, sp[1] + BH]);
      }
      out.lp.push({ bx, by, w, h, size, m: m2, pad, back, col: L.col, s: L.s });
    });
    return out;
  }
  function render(g, gq, lay) {
    g.save();
    gq.forEach((G, i) => { g.setTransform(G.m); G.draw(lay.gp[i][0], lay.gp[i][1]); });
    for (const P of lay.lp) {
      g.setTransform(P.m); g.globalAlpha = 1;
      if (P.back) { g.fillStyle = "rgba(5,9,18,.78)"; g.beginPath(); if (g.roundRect) g.roundRect(P.bx - P.pad, P.by - P.pad + 0.5, P.w + 2 * P.pad, P.h + 2 * P.pad - 1, 5); else g.rect(P.bx - P.pad, P.by - P.pad, P.w + 2 * P.pad, P.h + 2 * P.pad); g.fill(); }
      g.fillStyle = P.col; g.font = `600 ${P.size}px system-ui`; g.textAlign = "left"; g.textBaseline = "middle"; g.fillText(P.s, P.bx, P.by + P.h / 2 + P.size * 0.04);
    }
    g.restore();
  }
  const placeAll = (g, gq, lq) => render(g, gq, layout(g, gq, lq));
  // draw one frame of an animation with its labels placed; labels that would sit on the drawing go into a caption
  // band, for which the scene is drawn again a little smaller
  function frame(draw, g, W, H, t, P) {
    const m0 = g.getTransform(); let lq = LQ = [], gq = GQ = [];
    try { draw(g, W, H, t, P); } finally { LQ = GQ = null; }
    let lay = layout(g, gq, lq);
    if (lay.fails.length && W > 120 && H > 90) {
      const k = Math.hypot(m0.a, m0.b) || 1, cw = g.canvas && g.canvas.width > 0 ? g.canvas.width : W * k, set = new Set(lay.fails);
      // rows needed for the caption band
      g.save(); g.setTransform(1, 0, 0, 1, 0, 0); let x = 0, rows = 1, rowH = 0;
      for (const i of lay.fails) { const L = lq[i]; const sz = Math.min(L.size, 13) * k; g.font = `600 ${sz}px system-ui`; const bw = g.measureText(L.s).width + 6 * k; rowH = Math.max(rowH, sz * 1.18 + 6 * k + 2 * k); if (x && x + bw > cw - 12 * k) { x = 0; rows++; } x += bw + 8 * k; }
      g.restore();
      const bandH = (rows * rowH + 6 * k) / k, s = Math.max(0.62, (H - bandH) / H);
      g.save(); g.setTransform(m0); bg(g, W, H); g.beginPath(); g.rect(0, bandH, W, H - bandH); g.clip();
      g.translate((W - W * s) / 2, bandH); g.scale(s, s);
      lq = LQ = []; gq = GQ = [];
      try { draw(g, W, H, t, P); } finally { LQ = GQ = null; g.restore(); }
      lq.forEach((L, i) => { if (set.has(i)) L.size = Math.min(L.size, 13); });
      lay = layout(g, gq, lq, { set, k, row: rowH, h: rows * rowH + 6 * k });
    }
    render(g, gq, lay);
  }
  const lut = (() => { let L = null; return (v) => { if (!L) { const c = (FS.VIBRANT_MAPS && FS.VIBRANT_MAPS.steel) || [[8, 10, 22], [24, 40, 90], [0, 140, 200], [80, 230, 200], [255, 230, 90], [255, 90, 40], [255, 245, 235]]; L = c; }
    v = Math.max(0, Math.min(1, v)); const t = v * (L.length - 1), k = Math.min(L.length - 2, Math.floor(t)), f = t - k; return `rgb(${(L[k][0] + f * (L[k + 1][0] - L[k][0])) | 0},${(L[k][1] + f * (L[k + 1][1] - L[k][1])) | 0},${(L[k][2] + f * (L[k + 1][2] - L[k][2])) | 0})`; }; })();
  const heat = (v) => { v = Math.max(0, Math.min(1, v)); const r = v < 0.5 ? 51 + v * 2 * 204 : 255, gg = v < 0.5 ? 181 + v * 2 * 40 : 221 - (v - 0.5) * 2 * 131, b = v < 0.5 ? 255 - v * 2 * 175 : 80 - (v - 0.5) * 2 * 26; return `rgb(${r | 0},${gg | 0},${b | 0})`; };
  const fmt = (x, d) => { if (!isFinite(x)) return "\\infty"; const a = Math.abs(x); if (a !== 0 && (a >= 1e5 || a < 1e-3)) { const e = Math.floor(Math.log10(a)), m = x / 10 ** e; return `${m.toFixed(2)}\\times10^{${e}}`; } return (+x.toFixed(d == null ? (a >= 100 ? 0 : a >= 10 ? 1 : 2) : d)).toString(); };
  // a small live plot: f(s) for s in [t0, t1], f scaled to about -1…1 (relative units). Tap it to set its title, axis
  // titles, limits and steps (FS.GP); with none set it looks as it always has (no tick numbers)
  const graph = (g, x, y, w, h, f, t0, t1, cur, col, title) => {
    const GP = FS.GP || (FS.GP = typeof require === "function" ? require("./graphprefs.js") : null), key = "lg:" + (title ? GP.key(title) : GP.key(String(f)).slice(0, 80)), p = GP.get(key), YA = 1 / 0.9;
    const [a0, a1] = GP.range(t0, t1, p, "x", null), [b0, b1] = GP.range(-YA, YA, p, "y", null), ttl = p.title != null ? p.title : title;
    const ax = ["x0", "x1", "xs", "y0", "y1", "ys"].some((k) => p[k] != null), num = (v) => String(+(+v).toPrecision(3));
    const draw = (x, y) => {
      const Xm = (s) => x + w * (s - a0) / (a1 - a0), Ym = (v) => y + h - (v - b0) / (b1 - b0) * h;
      g.fillStyle = "rgba(5,9,18,.82)"; g.fillRect(x, y, w, h);
      g.strokeStyle = "rgba(255,255,255,.25)"; g.lineWidth = 1; g.strokeRect(x, y, w, h);
      g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
      if (ax) { g.strokeStyle = "rgba(255,255,255,.1)"; for (const s of GP.ticks(a0, a1, p, "x", null, (a, b) => FS.ticksQ(a, b, 4, null))) { g.beginPath(); g.moveTo(Xm(s), y); g.lineTo(Xm(s), y + h); g.stroke(); }
        for (const v of GP.ticks(b0, b1, p, "y", null, (a, b) => FS.ticksQ(a, b, 3, null))) { g.beginPath(); g.moveTo(x, Ym(v)); g.lineTo(x + w, Ym(v)); g.stroke(); } }
      if (b0 < 0 && b1 > 0) { g.strokeStyle = "rgba(255,255,255,.25)"; g.beginPath(); g.moveTo(x, Ym(0)); g.lineTo(x + w, Ym(0)); g.stroke(); }
      g.strokeStyle = col; g.lineWidth = 2; g.beginPath(); for (let i = 0; i <= 80; i++) { const s = a0 + (a1 - a0) * i / 80, v = f(s); if (i) g.lineTo(x + w * i / 80, Ym(v)); else g.moveTo(x, Ym(v)); } g.stroke();
      if (cur != null && cur >= a0 && cur <= a1) { const v = f(cur); g.fillStyle = "#fff"; g.beginPath(); g.arc(Xm(cur), Ym(v), 4, 0, 7); g.fill(); }
      g.restore();
      if (ax) {   // tick numbers once the user has set any limit or step
        g.fillStyle = C.dim; g.font = "10px system-ui"; g.textBaseline = "top"; g.textAlign = "center"; let e = -Infinity;
        for (const s of GP.ticks(a0, a1, p, "x", null, (a, b) => FS.ticksQ(a, b, 4, null))) { const t = num(s), tw = g.measureText(t).width, cx = Math.max(x + tw / 2, Math.min(x + w - tw / 2, Xm(s))); if (cx - tw / 2 < e + 4) continue; g.fillText(t, cx, y + h + 2); e = cx + tw / 2; }
        g.textAlign = "left"; g.textBaseline = "middle"; let yp = Infinity;
        for (const v of GP.ticks(b0, b1, p, "y", null, (a, b) => FS.ticksQ(a, b, 3, null))) { const yy = Math.max(y + 6, Math.min(y + h - 6, Ym(v))); if (Math.abs(yy - yp) < 12) continue; yp = yy; g.fillText(num(v), x + 3, yy); }
      }
      g.fillStyle = C.dim; g.font = "600 11px system-ui";
      if (p.xl) { g.textAlign = "center"; g.textBaseline = "top"; g.fillText(p.xl, x + w / 2, y + h + (ax ? 14 : 3)); }
      if (p.yl) { g.save(); g.translate(x - 7, y + h / 2); g.rotate(-Math.PI / 2); g.textAlign = "center"; g.textBaseline = "bottom"; g.fillText(p.yl, 0, 0); g.restore(); }
      if (ttl) { g.textAlign = "left"; g.textBaseline = "bottom"; g.fillText(ttl, x, y - 4); }   // above the box, clear of the curve
      if (g.canvas) GP.hit(g.canvas, GP.rectOf(g, x - (p.yl ? 16 : 0), y - (ttl ? 18 : 0), w + (p.yl ? 16 : 0), h + (ttl ? 18 : 0) + (ax || p.xl ? 26 : 0)), key,
        { title, xl: "", yl: "", auto: { x0: t0, x1: t1, y0: -YA, y1: YA } });
    };
    if (GQ) GQ.push({ x, y, w, h, draw, title: ttl, m: g.getTransform() }); else draw(x, y);
  };
  const GAM = 1.4;
  const betaOf = (M, th) => {   // weak oblique-shock angle; null if detached
    const f = (b) => Math.atan(2 / Math.tan(b) * (M * M * Math.sin(b) ** 2 - 1) / (M * M * (GAM + Math.cos(2 * b)) + 2)) - th;
    let lo = Math.asin(1 / M) + 1e-6, best = lo, fb = -1e9; for (let b = lo; b < Math.PI / 2; b += 0.002) { const v = f(b); if (v > fb) { fb = v; best = b; } }
    if (fb < 0) return null; let hi = best; for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (f(m) > 0) hi = m; else lo = m; } return (lo + hi) / 2;
  };
  const nuPM = (M) => Math.sqrt(6) * Math.atan(Math.sqrt((M * M - 1) / 6)) - Math.atan(Math.sqrt(M * M - 1));
  const machFromNu = (nu) => { let lo = 1, hi = 50; for (let i = 0; i < 80; i++) { const m = (lo + hi) / 2; if (nuPM(m) < nu) lo = m; else hi = m; } return (lo + hi) / 2; };
  const areaRatio = (M) => (1 / M) * ((2 / 2.4) * (1 + 0.2 * M * M)) ** 3;
  const machFromArea = (r, sup) => { let lo = sup ? 1 : 1e-3, hi = sup ? 20 : 1; for (let i = 0; i < 80; i++) { const m = (lo + hi) / 2, a = areaRatio(m); if ((a > r) === sup) hi = m; else lo = m; } return (lo + hi) / 2; };
  const nf = (x, d) => { if (!isFinite(x)) return "∞"; const a = Math.abs(x); return a !== 0 && (a >= 1e5 || a < 1e-3) ? x.toExponential((d || 3) - 1) : String(+x.toPrecision(d || 3)); };
  const qz = (P, v) => P && P._quiz ? "?" : v;   // a quick check hides the result values until it is answered
  const rnd = (i) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

  /* ------------------------------------------------------------ the animation library */
  const A = {};
  /* ---- flow & heat */
  A.pipe = { name: "Pipe narrowing (continuity)", cat: "flow",
    params: [{ k: "d1", label: "Wide diameter d₁", min: 1, max: 5, step: 0.1, def: 2, unit: "cm" }, { k: "d2", label: "Narrow diameter d₂", min: 0.3, max: 5, step: 0.1, def: 1, unit: "cm" }, { k: "v1", label: "Speed v₁", min: 0.1, max: 2, step: 0.05, def: 0.5, unit: "m/s" }],
    draw(g, W, H, t, P) {
      bg(g, W, H); const cy = H / 2, s = Math.min(H * 0.16, W * 0.05), x0 = W * 0.06, x1 = W * 0.4, x2 = W * 0.6, x3 = W * 0.94;
      const R = (x) => (x < x1 ? P.d1 : x > x2 ? P.d2 : P.d1 + (P.d2 - P.d1) * (0.5 - 0.5 * Math.cos(Math.PI * (x - x1) / (x2 - x1)))) * s / 2;
      g.fillStyle = "#13203a"; g.beginPath(); g.moveTo(x0, cy - R(x0)); for (let x = x0; x <= x3; x += 4) g.lineTo(x, cy - R(x)); for (let x = x3; x >= x0; x -= 4) g.lineTo(x, cy + R(x)); g.fill();
      g.strokeStyle = C.steel; g.lineWidth = 3; for (const sg of [-1, 1]) { g.beginPath(); for (let x = x0; x <= x3; x += 4) { const y = cy + sg * R(x); if (x === x0) g.moveTo(x, y); else g.lineTo(x, y); } g.stroke(); }
      const v = (x) => P.v1 * (P.d1 * s / 2 / R(x)) ** 2, vmax = Math.max(P.v1, P.v1 * (P.d1 / P.d2) ** 2);
      for (let i = 0; i < 70; i++) {          // tracer particles: position along the pipe found by integrating dx/dt = v(x)
        const lane = rnd(i) * 2 - 1; let x = x0 + ((rnd(i + 99) * (x3 - x0) + t * 70 * 0) % (x3 - x0));
        const ph = (rnd(i + 7) + t * 0.12 * P.v1 / 0.5) % 1; x = x0; let acc = 0; const tgt = ph * 30;   // pseudo-time along the pipe
        for (let xx = x0; xx < x3; xx += 3) { acc += 3 / (v(xx) / vmax * 40); if (acc >= tgt) { x = xx; break; } x = xx; }
        const y = cy + lane * R(x) * 0.85; g.fillStyle = lut(0.25 + 0.7 * v(x) / vmax); g.beginPath(); g.arc(x, y, 2.6, 0, 7); g.fill();
      }
      arrow(g, x0 + 10, cy - R(x0) - 22, x0 + 10 + 40 * P.v1 / vmax + 14, cy - R(x0) - 22, C.ice, 2); label(g, `v₁ = ${nf(P.v1)} m/s`, x0 + 10, cy - R(x0) - 38, C.ice, 13, "left"); label(g, `d₁ = ${nf(P.d1)} cm`, (x0 + x1) / 2, cy + R(x0) + 16, C.dim, 12);
      const v2 = P.v1 * (P.d1 / P.d2) ** 2; arrow(g, x2 + 20, cy - R(x3) - 22, x2 + 20 + 60 * v2 / vmax + 14, cy - R(x3) - 22, C.warm, 2.5); label(g, `v₂ = ${qz(P, nf(v2))} m/s`, x2 + 20, cy - R(x3) - 38, C.warm, 13, "left"); label(g, `d₂ = ${nf(P.d2)} cm`, (x2 + x3) / 2, cy + R(x3) + 16, C.dim, 12);
    },
    readout: (P) => T`v_2 = v_1\left(\frac{d_1}{d_2}\right)^2 = ${fmt(P.v1)}\left(\frac{${fmt(P.d1)}}{${fmt(P.d2)}}\right)^2 = ${fmt(P.v1 * (P.d1 / P.d2) ** 2)}\ \mathrm{m/s}` };
  A.venturi = { name: "Venturi tube (Bernoulli)", cat: "flow",
    params: [{ k: "v1", label: "Inlet speed v₁", min: 0.5, max: 4, step: 0.1, def: 2, unit: "m/s" }, { k: "ratio", label: "Throat area ratio A₁/A₂", min: 1, max: 3, step: 0.05, def: 2, unit: "" }],
    draw(g, W, H, t, P) {
      bg(g, W, H); const cy = H * 0.66, s = H * 0.13, x0 = W * 0.05, x3 = W * 0.95, xm = W / 2, w = W * 0.18;
      const R = (x) => s * (1 - (1 - 1 / P.ratio) * Math.exp(-(((x - xm) / w) ** 2) * 1.6));
      const v = (x) => P.v1 * s / R(x), p = (x) => 0.5 * 1000 * (P.v1 * P.v1 - v(x) * v(x)) / 1000;   // kPa relative to the inlet
      g.fillStyle = "#13203a"; g.beginPath(); for (let x = x0; x <= x3; x += 4) g.lineTo(x, cy - R(x)); for (let x = x3; x >= x0; x -= 4) g.lineTo(x, cy + R(x)); g.fill();
      g.strokeStyle = C.steel; g.lineWidth = 3; for (const sg of [-1, 1]) { g.beginPath(); for (let x = x0; x <= x3; x += 4) g.lineTo(x, cy + sg * R(x)); g.stroke(); }
      const pmin = p(xm), base = H * 0.12, top = cy - s;
      for (const [x, nm] of [[W * 0.16, "1"], [xm, "2"], [W * 0.84, "3"]]) {          // manometer tubes: height = pressure
        const hh = (top - base) * (0.85 + 0.15 * (p(x) - pmin) / Math.max(1e-9, -pmin) - 0.15) ; const lvl = top - (top - base) * (0.25 + 0.7 * (p(x) - pmin) / Math.max(1e-9, -pmin));
        g.strokeStyle = "rgba(255,255,255,.4)"; g.lineWidth = 2; g.strokeRect(x - 7, base, 14, top - base - R(x) + s); g.fillStyle = C.cold; g.fillRect(x - 6, lvl, 12, top - lvl - R(x) + s); void hh;
        label(g, "p" + nm, x + 18, base + 8, C.dim, 12, "left");
      }
      for (let i = 0; i < 80; i++) { const lane = rnd(i) * 2 - 1, ph = (rnd(i + 3) + t * 0.08 * P.v1) % 1; let acc = 0, x = x0; for (let xx = x0; xx < x3; xx += 3) { acc += 3 / v(xx); if (acc >= ph * 300 / P.v1) { x = xx; break; } x = xx; }
        g.fillStyle = lut(0.25 + 0.6 * (v(x) / (P.v1 * P.ratio))); g.beginPath(); g.arc(x, cy + lane * R(x) * 0.85, 2.4, 0, 7); g.fill(); }
      label(g, `v₁ = ${nf(P.v1)} m/s`, W * 0.16, cy + s + 18, C.ice, 12); label(g, `throat: v₂ = ${qz(P, nf(P.v1 * P.ratio))} m/s, p₁ − p₂ = ${qz(P, nf(500 * ((P.v1 * P.ratio) ** 2 - P.v1 * P.v1) / 1000))} kPa`, xm, cy + s + 22, C.warm, 12);
      label(g, "faster → lower pressure (water)", xm, H * 0.05, C.dim, 12);
    },
    readout: (P) => { const v2 = P.v1 * P.ratio; return T`p_1 - p_2 = \tfrac12\rho\left(v_2^2 - v_1^2\right) = \tfrac12(1000)\left(${fmt(v2)}^2 - ${fmt(P.v1)}^2\right) = ${fmt(500 * (v2 * v2 - P.v1 * P.v1))}\ \mathrm{Pa}`; } };
  A.vortex = { name: "Vortex street behind a cylinder", cat: "flow",
    params: [{ k: "U", label: "Flow speed U", min: 1, max: 20, step: 0.5, def: 10, unit: "m/s" }, { k: "D", label: "Diameter D", min: 0.02, max: 0.3, step: 0.01, def: 0.1, unit: "m" }],
    draw(g, W, H, t, P) {
      bg(g, W, H); const cy = H / 2, r = Math.min(H * 0.1, 12 + P.D * 120), cx = W * 0.2, speed = 30 + P.U * 6, f = 0.2 * P.U / P.D, fv = Math.min(3, 0.15 + f / 60);   // visual frequency
      for (let i = 2; i < 12; i++) { const y = cy + (i - 6.5) * H * 0.07; g.strokeStyle = "rgba(127,231,255,.12)"; g.lineWidth = 1; g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
      const n = 16, period = 1 / fv;
      for (let k = 0; k < n; k++) {
        const age = ((t % period) + k * period / 2); const x = cx + r + age * speed; if (x > W + 40) continue;
        const up = (Math.floor(t / (period / 2)) - k) % 2 === 0, y = cy + (up ? -1 : 1) * r * 0.7 * (1 + age * 0.1), rr = r * (0.5 + age * 0.25), rot = (up ? 1 : -1) * t * 4;
        g.strokeStyle = up ? C.hot : C.cold; g.lineWidth = 2; g.globalAlpha = Math.max(0.15, 1 - age * 0.12); g.beginPath();
        for (let a = 0; a < 4 * Math.PI; a += 0.15) { const q = rr * a / (4 * Math.PI); g[a ? "lineTo" : "moveTo"](x + q * Math.cos(a + rot), y + q * Math.sin(a + rot)); } g.stroke(); g.globalAlpha = 1;
      }
      g.fillStyle = "#cfd8e3"; g.beginPath(); g.arc(cx, cy, r, 0, 7); g.fill(); arrow(g, 14, cy, cx - r - 10, cy, C.ice, 2.5); label(g, `U = ${nf(P.U)} m/s, D = ${nf(P.D * 100)} cm`, 10, H * 0.06, C.ice, 12, "left");
      label(g, `f = St·U/D = ${qz(P, nf(f))} Hz (St ≈ 0.2)`, W - 10, H * 0.13, C.dim, 12, "right");
    },
    readout: (P) => T`f = \mathrm{St}\,\frac{U}{D} = 0.2 \times \frac{${fmt(P.U)}}{${fmt(P.D)}} = ${fmt(0.2 * P.U / P.D)}\ \mathrm{Hz}` };
  A.conduction = { name: "Conduction along a bar", cat: "flow",
    params: [{ k: "k", label: "Conductivity k", min: 0.5, max: 400, step: 0.5, def: 205, unit: "W/(m K)" }, { k: "L", label: "Length L", min: 1, max: 20, step: 0.5, def: 5, unit: "cm" }, { k: "dT", label: "Temperature difference ΔT", min: 5, max: 100, step: 1, def: 50, unit: "K" }, { k: "A", label: "Area A", min: 0.5, max: 10, step: 0.5, def: 4, unit: "cm²" }],
    draw(g, W, H, t, P) {
      bg(g, W, H); const cy = H / 2, len = W * (0.25 + 0.6 * P.L / 20), x0 = (W - len) / 2, x1 = x0 + len, h = Math.max(12, Math.sqrt(P.A) * H * 0.07);
      g.fillStyle = C.hot; g.fillRect(x0 - 40, cy - h * 1.6, 36, h * 3.2); g.fillStyle = C.cold; g.fillRect(x1 + 4, cy - h * 1.6, 36, h * 3.2);
      label(g, "hot", x0 - 22, cy - h * 1.6 - 12, C.hot, 12); label(g, "cold", x1 + 22, cy - h * 1.6 - 12, C.cold, 12);
      for (let x = x0; x < x1; x += 2) { g.fillStyle = heat(1 - (x - x0) / len); g.fillRect(x, cy - h / 2, 3, h); }
      const Q = P.k * P.A * 1e-4 * P.dT / (P.L / 100), rate = Math.min(1.5, 0.1 + Q / 80);
      for (let i = 0; i < 40; i++) { const u = (rnd(i) + t * rate * 0.3) % 1, x = x0 + u * len, y = cy + (rnd(i + 5) - 0.5) * h * 0.8; g.fillStyle = "rgba(255,255,255,.85)"; g.beginPath(); g.arc(x, y, 2, 0, 7); g.fill(); }
      arrow(g, W / 2 - 40, cy + h + 26, W / 2 + 40, cy + h + 26, C.warm, 3); label(g, `Q = ${qz(P, Q.toFixed(1))} W`, W / 2, cy + h + 46, C.warm, 13);
      g.strokeStyle = "rgba(255,255,255,.35)"; g.beginPath(); g.moveTo(x0, cy - h - 30); g.lineTo(x1, cy - h - 30); g.stroke(); label(g, `L = ${nf(P.L)} cm, A = ${nf(P.A)} cm², k = ${nf(P.k)} W/(m·K)`, W / 2, cy - h - 40, C.dim, 12); label(g, `ΔT = ${nf(P.dT)} K`, W / 2, H * 0.06, C.ink, 12);
    },
    readout: (P) => T`Q = \frac{k A \Delta T}{L} = \frac{${fmt(P.k)} \times ${fmt(P.A * 1e-4)} \times ${fmt(P.dT)}}{${fmt(P.L / 100)}} = ${fmt(P.k * P.A * 1e-4 * P.dT / (P.L / 100))}\ \mathrm{W}` };
  A.convection = { name: "Convection rolls (heated from below)", cat: "flow",
    params: [{ k: "dT", label: "Temperature difference ΔT", min: 0, max: 80, step: 1, def: 40, unit: "K" }, { k: "L", label: "Layer height L", min: 0.5, max: 10, step: 0.1, def: 5, unit: "cm" }],
    draw(g, W, H, t, P) {
      bg(g, W, H); const x0 = W * 0.05, x1 = W * 0.95, y0 = H * 0.18, y1 = H * 0.82, hh = y1 - y0;
      const Ra = 9.81 / 300 * P.dT * (P.L / 100) ** 3 / (1.6e-5 * 2.2e-5), on = Ra > 1708, sp = on ? Math.min(1.2, 0.15 * Math.log10(Ra / 1708 + 1) + 0.1) : 0;
      const gr = g.createLinearGradient(0, y0, 0, y1); gr.addColorStop(0, "#10305a"); gr.addColorStop(1, P.dT > 0 ? "#5a1a10" : "#10305a"); g.fillStyle = gr; g.fillRect(x0, y0, x1 - x0, hh);
      g.fillStyle = C.hot; g.fillRect(x0, y1, x1 - x0, 8); g.fillStyle = C.cold; g.fillRect(x0, y0 - 8, x1 - x0, 8);
      const n = Math.max(2, Math.round((x1 - x0) / hh)), cw = (x1 - x0) / n;
      for (let c = 0; c < n; c++) { const cx = x0 + cw * (c + 0.5), cyy = (y0 + y1) / 2, dir = c % 2 ? 1 : -1;
        for (let i = 0; i < 26; i++) { const rr = 0.25 + 0.7 * rnd(i + c * 31), a = rnd(i + 9 + c) * 6.283 + dir * t * sp * 2 / rr, x = cx + Math.cos(a) * rr * cw * 0.45, y = cyy + Math.sin(a) * rr * hh * 0.42;
          g.fillStyle = on ? heat(0.5 - 0.5 * Math.sin(a) * dir * 0 - (y - cyy) / hh) : "rgba(255,255,255,.5)"; g.beginPath(); g.arc(on ? x : cx + (rnd(i + c) - 0.5) * cw, on ? y : cyy + (rnd(i * 3 + c) - 0.5) * hh * 0.8, 2.4, 0, 7); g.fill(); } }
      label(g, on ? "convection: warm fluid rises, cool fluid sinks" : "too gentle: heat only conducts (Ra < 1708)", W / 2, H * 0.06, on ? C.warm : C.dim, 13);
      label(g, `air layer L = ${nf(P.L)} cm, ΔT = ${nf(P.dT)} K: Ra = ${qz(P, nf(Ra))}`, W / 2, H * 0.93, C.ink, 12);
    },
    readout: (P) => { const Ra = 9.81 / 300 * P.dT * (P.L / 100) ** 3 / (1.6e-5 * 2.2e-5); return T`\mathrm{Ra} = \frac{g\beta\Delta T L^3}{\nu\alpha} = ${fmt(Ra)} \;${Ra > 1708 ? ">" : "<"}\; 1708`; } };
  A.boundary = { name: "Boundary layer on a plate", cat: "flow",
    params: [{ k: "U", label: "Free-stream speed U", min: 0.5, max: 10, step: 0.1, def: 3, unit: "m/s" }, { k: "nu", label: "Viscosity ν (×10⁻⁶)", min: 1, max: 50, step: 1, def: 15, unit: "m²/s" }],
    draw(g, W, H, t, P) {
      bg(g, W, H); const y0 = H * 0.8, x0 = W * 0.08, x1 = W * 0.95; g.fillStyle = C.steel; g.fillRect(x0, y0, x1 - x0, 6);
      const L = 1, scale = (x1 - x0) / L, d = (x) => 5 * Math.sqrt(P.nu * 1e-6 * x / P.U), dmax = d(L), sy = (H * 0.55) / Math.max(dmax, 1e-6) * 0.6;
      g.strokeStyle = C.warm; g.setLineDash([5, 4]); g.lineWidth = 1.5; g.beginPath(); for (let x = 0; x <= L; x += 0.01) g.lineTo(x0 + x * scale, y0 - d(x) * sy); g.stroke(); g.setLineDash([]);
      for (const xf of [0.15, 0.4, 0.7, 0.95]) { const x = xf * L, X = x0 + x * scale, dd = d(x) * sy;
        for (let k = 0; k <= 8; k++) { const yy = (k / 8) * Math.max(dd * 1.4, 20), eta = yy / Math.max(dd, 1e-6), u = eta >= 1 ? 1 : 2 * eta - 2 * eta ** 3 + eta ** 4; arrow(g, X, y0 - yy, X + u * 46, y0 - yy, lut(0.3 + 0.6 * u), 1.6, 6); } }
      for (let i = 0; i < 40; i++) { const yy = rnd(i) * H * 0.6, x = (rnd(i + 2) * (x1 - x0) + t * 60 * Math.min(1, yy / (d(0.5) * sy + 1))) % (x1 - x0); g.fillStyle = "rgba(255,255,255,.4)"; g.fillRect(x0 + x, y0 - yy - 2, 2, 2); }
      label(g, `boundary-layer edge δ(x): ${qz(P, nf(dmax * 1000))} mm at x = 1 m`, x1 - 4, y0 - dmax * sy - 14, C.warm, 12, "right"); label(g, `U = ${nf(P.U)} m/s, ν = ${nf(P.nu)}×10⁻⁶ m²/s: Re = ${nf(P.U / (P.nu * 1e-6))} at 1 m`, x0, y0 + 22, C.dim, 12, "left");
    },
    readout: (P) => T`\delta(x) \approx \frac{5x}{\sqrt{\mathrm{Re}_x}}, \quad \mathrm{Re}_x = \frac{U x}{\nu} \;\Rightarrow\; \delta(1\,\mathrm{m}) = ${fmt(5 * Math.sqrt(P.nu * 1e-6 / P.U) * 1000)}\ \mathrm{mm}` };
  /* ---- structures */
  // The structural animations show a real simulation result (lessonsim.js solves the matching ready-made study for the
  // animation's values and draws it with labels); without the simulation package only a note is drawn.
  const femDraw = (id) => (g, W, H, t, P) => { if (FS.femAnimDraw) return FS.femAnimDraw(A[id], g, W, H, t, P); bg(g, W, H); g.fillStyle = C.dim; g.font = "600 13px system-ui"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("simulation result", W / 2, H / 2); };
  const texT = (s) => String(s).replace(/[\\{}$&#^_%~]/g, (m) => ({ "\\": "\\backslash ", "~": "\\sim " }[m] || "\\" + m));
  const femTail = (id, P, i) => { const v = FS.femAnimValue && FS.femAnimValue(A[id], P, i); return v ? T`\quad \text{simulation: }` + `\\text{${texT(v)}}` : ""; };
  A.cantilever = { name: "Cantilever beam", cat: "struct",
    params: [{ k: "F", label: "Tip load F", min: 0, max: 2000, step: 10, def: 700, unit: "N" }, { k: "L", label: "Length L", min: 0.5, max: 3, step: 0.05, def: 2, unit: "m" }, { k: "h", label: "Thickness h", min: 10, max: 100, step: 1, def: 40, unit: "mm" }],
    // a 0.5 m wide fibreglass board (E = 10 GPa), clamped at the left: bending stress along the board from the simulation
    fem: { tpl: "beam", field: "sxx", P: (P) => ({ F: Math.max(P.F, 1e-6), L: P.L, h: P.h, b: 0.5, mat: "glass", load: "tip", mesh: "std" }),
      labels: (P) => [{ probe: "clamp, top surface", text: "top at the clamp (tension): {v}" }, { at: [0.03 * P.L, -0.97 * P.h / 2000], text: "underneath (compression): {v}" },
        { probe: "tip", field: "disp", text: `F = ${P.F} N here: the tip moves {v}` }] },
    draw: femDraw("cantilever"),
    readout: (P) => { const I = 0.5 * (P.h / 1000) ** 3 / 12; return T`M = F L = ${fmt(P.F * P.L)}\ \mathrm{N\,m}, \quad \sigma = \frac{Mc}{I} = ${fmt(P.F * P.L * P.h / 2000 / I / 1e6)}\ \mathrm{MPa}, \quad \delta = \frac{FL^3}{3EI} = ${fmt(P.F * P.L ** 3 / (3 * 10e9 * I) * 1000)}\ \mathrm{mm}` + femTail("cantilever", P, 0); } };
  A.vessel = { name: "Pressure vessel (hoop stress)", cat: "struct",
    params: [{ k: "p", label: "Pressure p", min: 0.2, max: 10, step: 0.1, def: 2, unit: "MPa" }, { k: "r", label: "Radius r", min: 10, max: 200, step: 1, def: 50, unit: "mm" }, { k: "t", label: "Wall thickness t", min: 0.5, max: 20, step: 0.1, def: 2, unit: "mm" }, { k: "sphere", label: "Shape (0 = cylinder, 1 = sphere)", min: 0, max: 1, step: 1, def: 0, unit: "" }],
    // a closed steel vessel (axisymmetric simulation, half shown): hoop stress in colour, hoop and axial stress labelled
    fem: { tpl: "vessel", field: "hoop", style: { deform: 0.2 }, P: (P) => ({ p: P.p, r: P.r, t: Math.min(P.t, 0.8 * P.r), shape: P.sphere >= 0.5 ? "sph" : "cyl", mat: "steel", mesh: "std" }),
      labels: (P) => P.sphere >= 0.5 ? [{ probe: "wall", text: "wall: {v} in every direction" }, { at: [0.3 * P.r, 0.3 * P.r], text: `p = ${P.p} MPa inside` }]
        : [{ probe: "cylinder wall", text: "hoop σh = {v}" }, { probe: "cylinder wall", field: "sxx", text: "axial σa = {v}" }, { probe: "end cap", text: "round end: {v}" }, { at: [0.6 * P.r, 0.35 * P.r], text: `p = ${P.p} MPa inside` }] },
    draw: femDraw("vessel"),
    readout: (P) => (P.sphere >= 0.5 ? T`\sigma = \frac{p r}{2t} = \frac{${fmt(P.p)} \times ${fmt(P.r)}}{2 \times ${fmt(P.t)}} = ${fmt(P.p * P.r / (2 * P.t))}\ \mathrm{MPa}` : T`\sigma_h = \frac{p r}{t} = \frac{${fmt(P.p)} \times ${fmt(P.r)}}{${fmt(P.t)}} = ${fmt(P.p * P.r / P.t)}\ \mathrm{MPa}, \quad \sigma_a = \frac{pr}{2t} = ${fmt(P.p * P.r / (2 * P.t))}\ \mathrm{MPa}`) + femTail("vessel", P, 0) };
  A.vesselcut = { name: "Free-body diagram of half a pipe", cat: "struct",
    params: [{ k: "p", label: "Pressure p", min: 0.5, max: 10, step: 0.1, def: 2, unit: "MPa" }, { k: "r", label: "Radius r", min: 10, max: 200, step: 1, def: 50, unit: "mm" }, { k: "t", label: "Wall thickness t", min: 0.5, max: 20, step: 0.1, def: 2, unit: "mm" }],
    draw(g, W, H, t, P) {
      bg(g, W, H); const cx = W / 2, cy = H * 0.66, R = Math.min(W * 0.3, H * 0.45), tw = Math.max(6, Math.min(R * 0.3, P.t / P.r * R * 3)), ph = (t * 0.5) % 3;
      g.strokeStyle = C.steel; g.lineWidth = tw; g.beginPath(); g.arc(cx, cy, R + tw / 2, Math.PI, 2 * Math.PI); g.stroke();
      g.fillStyle = "#0e2a4a"; g.beginPath(); g.arc(cx, cy, R, Math.PI, 2 * Math.PI); g.fill();
      for (let i = 1; i < 14; i++) { const a = Math.PI + i / 14 * Math.PI, x = cx + Math.cos(a) * R, y = cy + Math.sin(a) * R; arrow(g, x - Math.cos(a) * 26, y - Math.sin(a) * 26, x - 2 * Math.cos(a), y - 2 * Math.sin(a), C.ice, 1.6, 6); }
      if (ph > 1) { for (let i = 0; i < 9; i++) { const x = cx - R + (i + 0.5) * 2 * R / 9; arrow(g, x, cy - 8, x, cy - 8 - 30, "rgba(127,231,255,.85)", 2, 7); } label(g, "net push = p · 2r · ℓ", cx, cy - 60, C.ice, 13); }
      for (const sg of [-1, 1]) { const x = cx + sg * (R + tw / 2); arrow(g, x, cy - 4, x, cy + 46, C.warm, 3); label(g, `σh · t · ℓ (σh = ${qz(P, nf(P.p * P.r / P.t))} MPa)`, x, cy + 60, C.warm, 12); }
      label(g, `p = ${nf(P.p)} MPa, r = ${nf(P.r)} mm, t = ${nf(P.t)} mm`, cx, cy - R * 0.45, C.ice, 12);
      g.strokeStyle = "rgba(255,255,255,.4)"; g.setLineDash([6, 5]); g.beginPath(); g.moveTo(cx - R - tw - 20, cy); g.lineTo(cx + R + tw + 20, cy); g.stroke(); g.setLineDash([]);
      label(g, "cut", cx + R + tw + 8, cy - 12, C.dim, 12, "left"); label(g, ph > 1 ? "balance: 2 σh t ℓ = p · 2r · ℓ" : "pressure pushes on the inside of the half pipe", cx, 18, C.ink, 13);
    },
    readout: (P) => T`2\,\sigma_h\,t\,\ell = p\,(2r)\,\ell \;\Rightarrow\; \sigma_h = \frac{p r}{t} = ${fmt(P.p * P.r / P.t)}\ \mathrm{MPa}` };
  A.eccentric = { name: "Offset load: combined stress", cat: "struct",
    params: [{ k: "F", label: "Load F", min: 0.2, max: 10, step: 0.1, def: 4, unit: "kN" }, { k: "e", label: "Offset e", min: 0, max: 100, step: 1, def: 50, unit: "mm" }, { k: "h", label: "Section depth h", min: 10, max: 80, step: 1, def: 40, unit: "mm" }],
    // a 20 mm wide steel hanger held at the top, loaded through a bracket at offset e: stress along the bar from the simulation
    fem: { tpl: "offset", field: "syy", style: { deform: 0.5 }, P: (P) => ({ F: P.F, e: P.e, h: P.h, b: 20, mat: "steel", mesh: "std" }),
      labels: (P) => [{ probe: "load side, mid-height", text: "load side: {v}" }, { probe: "far side, mid-height", text: "far side: {v}" }, { probe: "load pad", text: `F = ${P.F} kN, e = ${P.e} mm` }] },
    draw: femDraw("eccentric"),
    readout: (P) => { const A_ = 20 * P.h, I = 20 * P.h ** 3 / 12, sa = P.F * 1000 / A_, sb = P.F * 1000 * P.e * (P.h / 2) / I; return T`\sigma_\mathrm{max} = \frac{F}{A} + \frac{(F e)\,c}{I} = ${fmt(sa)} + ${fmt(sb)} = ${fmt(sa + sb)}\ \mathrm{MPa}` + femTail("eccentric", P, 0); } };
  A.mohr = { name: "Mohr's circle", cat: "struct",
    params: [{ k: "sx", label: "σx", min: -100, max: 150, step: 1, def: 80, unit: "MPa" }, { k: "sy", label: "σy", min: -100, max: 150, step: 1, def: 20, unit: "MPa" }, { k: "txy", label: "τxy", min: -80, max: 80, step: 1, def: 30, unit: "MPa" }],
    draw(g, W, H, t, P) {
      bg(g, W, H); const Cc = (P.sx + P.sy) / 2, R = Math.hypot((P.sx - P.sy) / 2, P.txy), th = 0.5 * Math.atan2(2 * P.txy, P.sx - P.sy), ang = th * (0.5 - 0.5 * Math.cos(t * 0.8));
      const ex = W * 0.22, ey = H / 2, es = Math.min(W * 0.12, H * 0.2);
      g.save(); g.translate(ex, ey); g.rotate(-ang); g.fillStyle = "#24324e"; g.fillRect(-es / 2, -es / 2, es, es); g.strokeStyle = C.steel; g.strokeRect(-es / 2, -es / 2, es, es);
      const c2 = Math.cos(2 * ang), s2 = Math.sin(2 * ang), sxp = Cc + (P.sx - P.sy) / 2 * c2 + P.txy * s2, syp = Cc - (P.sx - P.sy) / 2 * c2 - P.txy * s2, tp = -(P.sx - P.sy) / 2 * s2 + P.txy * c2, k = 0.35;
      for (const sg of [-1, 1]) { const L = sxp * k * sg; arrow(g, sg * es / 2, 0, sg * (es / 2 + Math.abs(L) + 4) * Math.sign(sxp || 1), 0, C.warm, 2.5); const Ly = syp * k; arrow(g, 0, sg * es / 2, 0, sg * (es / 2 + Math.abs(Ly) + 4) * Math.sign(syp || 1), C.cold, 2.5);
        arrow(g, sg * (es / 2 + 6), -sg * tp * k * 0.6, sg * (es / 2 + 6), sg * tp * k * 0.6, C.good, 2); }
      g.restore(); label(g, `θ = ${(ang * 180 / Math.PI).toFixed(1)}°`, ex, ey + es + 50, C.ink, 13);
      const mx = W * 0.68, my = H / 2, ms = Math.min(W * 0.28, H * 0.38) / Math.max(1, Math.abs(Cc) + R) ;
      g.strokeStyle = "rgba(255,255,255,.3)"; g.beginPath(); g.moveTo(mx - (Math.abs(Cc) + R) * ms - 10, my); g.lineTo(mx + (Math.abs(Cc) + R) * ms + 10, my); g.moveTo(mx, my - R * ms - 20); g.lineTo(mx, my + R * ms + 20); g.stroke();
      label(g, "σ", mx + (Math.abs(Cc) + R) * ms + 18, my - 12, C.dim, 13); label(g, "τ", mx + 10, my - R * ms - 26, C.dim, 13);
      g.strokeStyle = C.mag; g.lineWidth = 2; g.beginPath(); g.arc(mx + Cc * ms, my, R * ms, 0, 7); g.stroke();
      const X = mx + sxp * ms, Y = my - tp * ms, X2 = mx + syp * ms, Y2 = my + tp * ms; g.strokeStyle = "#fff"; g.lineWidth = 1.5; g.beginPath(); g.moveTo(X, Y); g.lineTo(X2, Y2); g.stroke();
      g.fillStyle = C.warm; g.beginPath(); g.arc(X, Y, 5, 0, 7); g.fill(); g.fillStyle = C.cold; g.beginPath(); g.arc(X2, Y2, 5, 0, 7); g.fill();
      for (const [v, nm] of [[Cc + R, "σ₁"], [Cc - R, "σ₂"]]) { g.fillStyle = "#fff"; g.beginPath(); g.arc(mx + v * ms, my, 3.5, 0, 7); g.fill(); label(g, `${nm} = ${qz(P, nf(v))}`, mx + v * ms + (v > Cc ? 12 : -12), my + 14, "#fff", 12); }
      label(g, `circle: centre ${nf(Cc)}, R = τ_max = ${qz(P, nf(R))} MPa`, ex, ey + es + 72, C.mag, 12); label(g, `σx = ${nf(P.sx)}, σy = ${nf(P.sy)}, τxy = ${nf(P.txy)} MPa`, ex, ey - es - 50, C.ink, 12);
    },
    readout: (P) => { const Cc = (P.sx + P.sy) / 2, R = Math.hypot((P.sx - P.sy) / 2, P.txy); return T`C = ${fmt(Cc)},\; R = ${fmt(R)}\ \Rightarrow\ \sigma_1 = ${fmt(Cc + R)}\ \mathrm{MPa},\ \sigma_2 = ${fmt(Cc - R)}\ \mathrm{MPa},\ \theta_p = ${fmt(0.5 * Math.atan2(2 * P.txy, P.sx - P.sy) * 180 / Math.PI)}^\circ`; } };
  /* Column buckling by finite elements: Euler-Bernoulli beam elements with the geometric (load) stiffness. The
     critical load is the lowest eigenvalue of K φ = P Kg φ (inverse iteration); below it the column's small initial
     crookedness (L/1000 in the buckling shape) grows as (K - P Kg) w = P Kg w0. */
  const ENDS = [["fixed base, free top", 2], ["pinned at both ends", 1], ["fixed base, pinned top", 0.7], ["fixed at both ends", 0.5]];
  const buckleFE = (() => { const memo = new Map(); return (L, EI, ends) => {
    const key = [L, EI, ends].join("|"); if (memo.has(key)) return memo.get(key);
    const n = 32, l = L / n, N = 2 * (n + 1), K = Array.from({ length: N }, () => new Float64Array(N)), G = Array.from({ length: N }, () => new Float64Array(N));
    const ke = [[12, 6 * l, -12, 6 * l], [6 * l, 4 * l * l, -6 * l, 2 * l * l], [-12, -6 * l, 12, -6 * l], [6 * l, 2 * l * l, -6 * l, 4 * l * l]], kg = [[36, 3 * l, -36, 3 * l], [3 * l, 4 * l * l, -3 * l, -l * l], [-36, -3 * l, 36, -3 * l], [3 * l, -l * l, -3 * l, 4 * l * l]];
    for (let e = 0; e < n; e++) for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { K[2 * e + i][2 * e + j] += EI / l ** 3 * ke[i][j]; G[2 * e + i][2 * e + j] += kg[i][j] / (30 * l); }
    const fix = new Set([0]); if (ends !== 1) fix.add(1); if (ends >= 1) fix.add(2 * n); if (ends === 3) fix.add(2 * n + 1);   // dof 2i = sideways w, 2i+1 = slope
    const free = [...Array(N).keys()].filter((i) => !fix.has(i)), m = free.length, sub = (M) => free.map((i) => Float64Array.from(free, (j) => M[i][j]));
    const Kr = sub(K), Gr = sub(G);
    const solve = (A0, b) => { const A1 = A0.map((r) => Float64Array.from(r)), x = Float64Array.from(b);   // Gaussian elimination with pivoting
      for (let c = 0; c < m; c++) { let p = c; for (let r = c + 1; r < m; r++) if (Math.abs(A1[r][c]) > Math.abs(A1[p][c])) p = r; [A1[c], A1[p]] = [A1[p], A1[c]]; [x[c], x[p]] = [x[p], x[c]];
        for (let r = c + 1; r < m; r++) { const f = A1[r][c] / A1[c][c]; if (!f) continue; for (let k = c; k < m; k++) A1[r][k] -= f * A1[c][k]; x[r] -= f * x[c]; } }
      for (let r = m - 1; r >= 0; r--) { let s = x[r]; for (let k = r + 1; k < m; k++) s -= A1[r][k] * x[k]; x[r] = s / A1[r][r]; } return x; };
    const mul = (M, v) => Float64Array.from(M, (r) => r.reduce((s, a, j) => s + a * v[j], 0)), dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);
    let x = Float64Array.from(free, (i) => i % 2 ? 0 : Math.sin(Math.PI * (i / 2) / n) + 0.3 * (i / 2) / n), lam = 0;
    for (let it = 0; it < 80; it++) { const y = solve(Kr, mul(Gr, x)), nm = Math.max(...y.map(Math.abs)); x = y.map((v) => v / nm); const l2 = dot(x, mul(Kr, x)) / dot(x, mul(Gr, x)); if (Math.abs(l2 - lam) < 1e-10 * l2) { lam = l2; break; } lam = l2; }
    const full = (v) => { const w = new Float64Array(N); free.forEach((i, k) => { w[i] = v[k]; }); return w; };
    let mode = full(x); const mx = Math.max(...[...Array(n + 1).keys()].map((i) => Math.abs(mode[2 * i]))); mode = mode.map((v) => v / mx); if ([...Array(n + 1).keys()].reduce((s, i) => s + mode[2 * i], 0) < 0) mode = mode.map((v) => -v);
    const out = { Pcr: lam, n, l, mode, ends,
      // sideways shape under load P (N) for an initial crookedness w0 = a0 · mode: below P_cr the linear answer; above it the buckled mode
      shape: (P, a0) => { if (P >= 0.999 * lam) return null; const w0 = Float64Array.from(free, (i) => a0 * mode[i]), w = solve(Kr.map((r, i) => r.map((a, j) => a - P * Gr[i][j])), mul(Gr, w0).map((v) => v * P)); return full(w).map((v, i) => v + a0 * mode[i]); } };
    memo.set(key, out); return out; }; })();
  FS.buckleFE = buckleFE;
  A.buckling = { name: "Column buckling", cat: "struct",
    params: [{ k: "P", label: "Load P", min: 0, max: 60, step: 0.1, def: 11.8, unit: "kN" }, { k: "L", label: "Length L", min: 1, max: 10, step: 0.1, def: 5, unit: "m" }, { k: "I", label: "Second moment of area I (×10⁻⁶)", min: 0.1, max: 5, step: 0.05, def: 1, unit: "m⁴" },
      { k: "ends", label: "Ends (0 fixed–free, 1 pinned–pinned, 2 fixed–pinned, 3 fixed–fixed)", min: 0, max: 3, step: 1, def: 0, unit: "" }],
    draw(g, W, H, t, P) {
      bg(g, W, H); const ends = Math.max(0, Math.min(3, Math.round(P.ends))), EI = 200e9 * P.I * 1e-6, F = buckleFE(P.L, EI, ends), Pn = P.P * 1000, ratio = Pn / F.Pcr, a0 = P.L / 1000;
      const x0 = W * 0.3, y0 = H * 0.86, y1 = H * 0.16, Lp = y0 - y1, n = F.n, wob = 0.96 + 0.04 * Math.sin(t * 3);
      const lin = F.shape(Pn, a0), buck = !lin, EX = 20;                       // sideways movement drawn 20 times larger (up to the buckle)
      const w = (i) => buck ? F.mode[2 * i] * Math.min(W * 0.2, Lp * 0.06 + (ratio - 1) * Lp * 0.9) * wob : Math.max(-W * 0.2, Math.min(W * 0.2, lin[2 * i] * EX * Lp / P.L));
      const Mof = (i) => { const k = Math.min(n - 1, Math.max(0, i)); return buck ? null : Math.abs(EI * (lin[2 * k + 3] - lin[2 * k + 1]) / F.l); };
      let Mmax = 0; if (!buck) for (let i = 0; i < n; i++) Mmax = Math.max(Mmax, Mof(i));
      // supports
      g.fillStyle = "#2a3346"; if (ends === 1) { g.beginPath(); g.moveTo(x0, y0); g.lineTo(x0 - 14, y0 + 18); g.lineTo(x0 + 14, y0 + 18); g.fill(); } else g.fillRect(x0 - 40, y0, 80, 14);
      if (ends >= 1) { const xt = x0 + w(n); g.strokeStyle = C.steel; g.lineWidth = 3; for (const s of [-1, 1]) { g.beginPath(); g.moveTo(x0 + s * 16, y1 - 22); g.lineTo(x0 + s * 16, y1 + 22); g.stroke(); } if (ends === 3) { g.fillStyle = "#2a3346"; g.fillRect(x0 - 16, y1 - 6, 32, 6); } void xt; }
      // the column, coloured by its bending moment from the simulation
      g.lineWidth = 9; g.lineCap = "round";
      for (let i = 0; i < n; i++) { g.strokeStyle = buck ? C.hot : lut(0.25 + 0.7 * (Mmax > 0 ? Mof(i) / Mmax : 0) * Math.min(1, ratio * 1.5)); g.beginPath(); g.moveTo(x0 + w(i), y0 - i / n * Lp); g.lineTo(x0 + w(i + 1), y0 - (i + 1) / n * Lp); g.stroke(); }
      if (Pn > 0) { const xt = x0 + w(n); arrow(g, xt, y1 - 74, xt, y1 - 8, C.hot, 3); label(g, `P = ${+P.P.toFixed(1)} kN`, xt + 14, y1 - 56, C.hot, 13, "left"); }
      label(g, `L = ${+P.L.toFixed(2)} m`, x0 - 34, (y0 + y1) / 2, C.dim, 12, "right");
      label(g, `P_cr = ${qz(P, (F.Pcr / 1000).toFixed(F.Pcr < 1e4 ? 2 : 1))} kN (finite elements)`, W * 0.72, H * 0.2, C.ink, 13);
      label(g, `${ENDS[ends][0]}: K = ${ENDS[ends][1]}`, W * 0.72, H * 0.3, C.dim, 12);
      label(g, buck ? "P ≥ P_cr: BUCKLED, the column bows sideways" : P._quiz ? "straight and stable" : `P = ${Math.round(ratio * 100)} % of P_cr: straight and stable`, W * 0.72, H * 0.4, buck ? C.hot : C.good, 13);
      if (!buck) label(g, `max bending moment ${(Mmax / 1000).toPrecision(2)} kN·m (sideways drawn ×${EX})`, W * 0.72, H * 0.5, C.warm, 11);
      if (W >= 380) graph(g, W * 0.52, H * 0.66, W * 0.42, H * 0.2, (s) => -0.9 + 1.8 * Math.min(1, s < 1 ? 1 / (1 - s) / 12 : 1), 0, 1.2, Math.min(1.2, ratio), C.warm, "sideways bow vs P / P_cr");
    },
    readout: (P) => { const ends = Math.max(0, Math.min(3, Math.round(P.ends))), EI = 200e9 * P.I * 1e-6, K = ENDS[ends][1], F = buckleFE(P.L, EI, ends), eu = Math.PI ** 2 * EI / (K * P.L) ** 2;
      return T`P_\mathrm{cr} = \frac{\pi^2 E I}{(K L)^2} = \frac{\pi^2 \times 200\times10^{9} \times ${fmt(P.I * 1e-6)}}{(${fmt(K)} \times ${fmt(P.L)})^2} = ${fmt(eu / 1000)}\ \mathrm{kN} \quad \text{(finite elements: ${(F.Pcr / 1000).toFixed(2)} kN)}, \quad P/P_\mathrm{cr} = ${fmt(P.P * 1000 / F.Pcr, 3)}`; } };
  /* ---- magnets */
  A.wirefield = { name: "Field around a wire", cat: "mag",
    params: [{ k: "I", label: "Current I (+ out of screen)", min: -20, max: 20, step: 0.5, def: 10, unit: "A" }, { k: "r", label: "Probe distance r", min: 0.5, max: 10, step: 0.1, def: 2, unit: "cm" }],
    draw(g, W, H, t, P) {
      bg(g, W, H); const cx = W / 2, cy = H / 2, sc = Math.min(W, H) * 0.045, dir = Math.sign(P.I) || 1, n = Math.round(4 + Math.abs(P.I) / 2.2);
      // field lines drawn with equal flux between them: B ∝ 1/r, so the radii grow in a fixed ratio (denser near the wire)
      for (let k = 1; k <= n; k++) { const rr = 22 * Math.pow(sc * 9.5 / 22, (k - 0.5) / n); g.strokeStyle = `rgba(127,231,255,${0.15 + 0.5 * (1 - k / (n + 1))})`; g.lineWidth = 1.5; g.beginPath(); g.arc(cx, cy, rr, 0, 7); g.stroke();
        const a = -dir * t * 0.9 / Math.sqrt(k) + k; const x = cx + rr * Math.cos(a), y = cy + rr * Math.sin(a); arrow(g, x, y, x + dir * Math.sin(a) * 10, y - dir * Math.cos(a) * 10, C.field, 1.6, 7); }   // anticlockwise on screen for a current out of the screen
      g.fillStyle = "#c77a2c"; g.beginPath(); g.arc(cx, cy, 14, 0, 7); g.fill(); g.strokeStyle = "#fff"; g.fillStyle = "#fff";
      if (P.I >= 0) { g.beginPath(); g.arc(cx, cy, 4, 0, 7); g.fill(); } else { g.lineWidth = 2.5; g.beginPath(); g.moveTo(cx - 6, cy - 6); g.lineTo(cx + 6, cy + 6); g.moveTo(cx + 6, cy - 6); g.lineTo(cx - 6, cy + 6); g.stroke(); }
      const pr = P.r * sc, pxx = cx + pr; g.strokeStyle = C.warm; g.lineWidth = 1; g.setLineDash([4, 4]); g.beginPath(); g.moveTo(cx, cy); g.lineTo(pxx, cy); g.stroke(); g.setLineDash([]);
      g.save(); g.translate(pxx, cy); g.rotate(dir > 0 ? -Math.PI / 2 : Math.PI / 2); g.fillStyle = C.N; g.beginPath(); g.moveTo(16, 0); g.lineTo(0, -5); g.lineTo(0, 5); g.fill(); g.fillStyle = "#ddd"; g.beginPath(); g.moveTo(-16, 0); g.lineTo(0, -5); g.lineTo(0, 5); g.fill(); g.restore();
      label(g, `compass at r = ${nf(P.r)} cm: B = ${qz(P, nf(2e-7 * Math.abs(P.I) / (P.r / 100) * 1000))} mT (red tip along B)`, pxx, cy + 30, C.warm, 12); label(g, `I = ${nf(Math.abs(P.I))} A ${P.I >= 0 ? "out of" : "into"} the screen`, cx, cy - 26, "#c77a2c", 12); label(g, "right-hand grip rule: thumb along I, fingers curl along B", W / 2, 16, C.dim, 12);
    },
    readout: (P) => T`B = \frac{\mu_0 I}{2\pi r} = \frac{4\pi\times10^{-7} \times ${fmt(Math.abs(P.I))}}{2\pi \times ${fmt(P.r / 100)}} = ${fmt(2e-7 * Math.abs(P.I) / (P.r / 100) * 1000, 3)}\ \mathrm{mT}` };
  A.solenoid = { name: "Solenoid (coil)", cat: "mag",
    params: [{ k: "n", label: "Turns per metre n", min: 100, max: 5000, step: 50, def: 1000, unit: "1/m" }, { k: "I", label: "Current I", min: 0, max: 5, step: 0.1, def: 2, unit: "A" }, { k: "mur", label: "Core μr (1 = air)", min: 1, max: 1000, step: 1, def: 1, unit: "" }],
    draw(g, W, H, t, P) {
      bg(g, W, H); const x0 = W * 0.18, x1 = W * 0.82, cy = H / 2, hh = H * 0.2, nt = 12, B = 4e-7 * Math.PI * P.n * P.I * P.mur, dens = Math.max(1, Math.min(9, Math.round(1 + Math.log10(1 + B * 1e4) * 2.5)));
      if (P.mur > 1) { g.fillStyle = "rgba(150,160,172,.35)"; g.fillRect(x0, cy - hh * 0.8, x1 - x0, hh * 1.6); }
      for (let k = 0; k < dens; k++) { const y = cy + (k - (dens - 1) / 2) * hh * 1.4 / Math.max(1, dens); g.strokeStyle = "rgba(127,231,255,.7)"; g.lineWidth = 1.6; g.beginPath(); g.moveTo(x0 - 30, y); g.lineTo(x1 + 30, y); g.stroke();
        const ph = (t * 0.4 + k * 0.13) % 1; arrow(g, x0 + ph * (x1 - x0) - 8, y, x0 + ph * (x1 - x0) + 6, y, C.field, 1.8, 7);
        const rr = (hh * 2.6 + Math.abs(y - cy) * 1.2) / 2; g.strokeStyle = "rgba(127,231,255,.18)"; g.beginPath(); g.ellipse((x0 + x1) / 2, cy, (x1 - x0) / 2 + 30, rr, 0, Math.PI, 2 * Math.PI); g.stroke(); }
      for (let i = 0; i < nt; i++) { const x = x0 + (i + 0.5) * (x1 - x0) / nt; for (const [y, out] of [[cy - hh, 1], [cy + hh, 0]]) { g.fillStyle = "#c77a2c"; g.beginPath(); g.arc(x, y, 9, 0, 7); g.fill(); g.strokeStyle = g.fillStyle = "#fff";
        if (out) { g.beginPath(); g.arc(x, y, 2.5, 0, 7); g.fill(); } else { g.lineWidth = 1.8; g.beginPath(); g.moveTo(x - 4, y - 4); g.lineTo(x + 4, y + 4); g.moveTo(x + 4, y - 4); g.lineTo(x - 4, y + 4); g.stroke(); } } }
      label(g, "N", x1 + 44, cy, C.N, 16); label(g, "S", x0 - 44, cy, C.S, 16); label(g, `uniform field inside: B = ${qz(P, nf(B * 1000))} mT`, W / 2, H * 0.08, C.ink, 13); label(g, `n = ${nf(P.n)} turns/m, I = ${nf(P.I)} A${P.mur > 1 ? `, iron core μr = ${nf(P.mur)}` : ", air core"}`, W / 2, H * 0.92, "#c77a2c", 12);
    },
    readout: (P) => T`B = \mu_0\mu_r n I = 4\pi\times10^{-7} \times ${fmt(P.mur)} \times ${fmt(P.n)} \times ${fmt(P.I)} = ${fmt(4e-7 * Math.PI * P.n * P.I * P.mur * 1000, 3)}\ \mathrm{mT}` };
  A.motorloop = { name: "Current loop in a field (motor)", cat: "mag",
    params: [{ k: "B", label: "Field B", min: 0, max: 1, step: 0.01, def: 0.4, unit: "T" }, { k: "I", label: "Current I", min: 0, max: 5, step: 0.1, def: 2, unit: "A" }, { k: "N", label: "Turns N", min: 1, max: 200, step: 1, def: 50, unit: "" }, { k: "A", label: "Area A", min: 10, max: 400, step: 5, def: 100, unit: "cm²" }],
    // seen end-on, looking along the axle: the loop is a line, its two sides are wires carrying current out of (⊙) and
    // into (⊗) the screen. F = N I ℓ × B pushes them up and down; a commutator flips the current every half turn so the
    // torque always turns the loop the same way: τ = N B I A |cos φ| (φ = angle of the loop's plane from the field)
    draw(g, W, H, t, P) {
      bg(g, W, H); const cx = W * 0.34, cy = H * 0.5, R = Math.min(W * 0.2, H * 0.3), ph = (t * 1.2) % (2 * Math.PI), c = Math.cos(ph), s = Math.sin(ph);
      g.fillStyle = C.N; g.fillRect(cx - R - 70, cy - R * 0.9, 40, R * 1.8); g.fillStyle = C.S; g.fillRect(cx + R + 30, cy - R * 0.9, 40, R * 1.8); label(g, "N", cx - R - 50, cy, "#fff", 18); label(g, "S", cx + R + 50, cy, "#fff", 18);
      for (let k = -3; k <= 3; k++) arrow(g, cx - R - 26, cy + k * R * 0.26, cx + R + 26, cy + k * R * 0.26, "rgba(127,231,255,.25)", 1.2, 6);
      label(g, `B = ${P.B} T`, cx, cy - R - 14, C.ice, 12);
      const ends = [[cx + R * c, cy - R * s], [cx - R * c, cy + R * s]], right = c >= 0 ? 0 : 1;   // the side on the right carries current out of the screen
      g.strokeStyle = C.warm; g.lineWidth = 4; g.beginPath(); g.moveTo(ends[0][0], ends[0][1]); g.lineTo(ends[1][0], ends[1][1]); g.stroke();
      g.fillStyle = "#c77a2c"; g.beginPath(); g.arc(cx, cy, 5, 0, 7); g.fill();
      const ell = Math.sqrt(P.A) / 100, F = P.N * P.B * P.I * ell, fl = Math.min(R * 0.9, 10 + F * 30);
      ends.forEach(([x, y], i) => { const out = i === right; g.fillStyle = "#c77a2c"; g.beginPath(); g.arc(x, y, 10, 0, 7); g.fill(); g.strokeStyle = g.fillStyle = "#fff";
        if (out) { g.beginPath(); g.arc(x, y, 3, 0, 7); g.fill(); } else { g.lineWidth = 2; g.beginPath(); g.moveTo(x - 5, y - 5); g.lineTo(x + 5, y + 5); g.moveTo(x + 5, y - 5); g.lineTo(x - 5, y + 5); g.stroke(); }
        if (P.B > 0 && P.I > 0) arrow(g, x, y + (out ? -12 : 12), x, y + (out ? -12 - fl : 12 + fl), C.hot, 3); });
      const tau = P.N * P.B * P.I * P.A * 1e-4; graph(g, W * 0.56, H * 0.74, W * 0.4, H * 0.17, (q) => Math.abs(Math.cos(q)), 0, 2 * Math.PI, ph, C.good, "torque τ as it turns");
      const nar = W < 480, tx = nar ? W / 2 : W * 0.8;   // (a narrow picture keeps the numbers above the magnets)
      label(g, `F = N B I ℓ = ${qz(P, F.toPrecision(3))} N on each side`, nar ? W / 2 : cx, nar ? H * 0.17 : cy + R + 22, C.hot, 12);
      label(g, `τ now = ${qz(P, (tau * Math.abs(c)).toFixed(2))} N·m`, tx, nar ? H * 0.05 : H * 0.4, C.good, 13); label(g, `τ_max = N B I A = ${qz(P, tau.toFixed(2))} N·m`, tx, nar ? H * 0.11 : H * 0.5, C.good, 12);
      if (!nar) label(g, "loop seen end-on: ⊙ current out, ⊗ current in", W * 0.8, H * 0.12, C.dim, 11);
    },
    readout: (P) => T`\tau = N B I A \sin\theta, \quad \tau_\mathrm{max} = ${fmt(P.N)} \times ${fmt(P.B)} \times ${fmt(P.I)} \times ${fmt(P.A * 1e-4)} = ${fmt(P.N * P.B * P.I * P.A * 1e-4, 3)}\ \mathrm{N\,m}` };
  // a bar magnet moves in and out of a coil of radius a; the flux of its (dipole) field through each turn is
  // Φ ∝ a² / (a² + z²)^{3/2} (z = magnet to coil centre), and the voltage is ε = −N dΦ/dt = −N (dΦ/dz)(dz/dt)
  const indEmf = (ph, speed, N) => { const z = -1.7 + 1.7 * Math.sin(ph), dz = 1.7 * Math.cos(ph) * speed; return N * 3 * z / (1 + z * z) ** 2.5 * dz; };
  const IND0 = (() => { let m = 0; for (let i = 0; i < 400; i++) m = Math.max(m, Math.abs(indEmf(i / 400 * 2 * Math.PI, 1, 200))); return m; })();
  A.induction = { name: "Magnet and coil (induction)", cat: "mag",
    params: [{ k: "speed", label: "Magnet speed", min: 0.2, max: 3, step: 0.1, def: 1, unit: "×" }, { k: "N", label: "Turns N", min: 10, max: 500, step: 10, def: 200, unit: "" }],
    draw(g, W, H, t, P) {
      bg(g, W, H); const cy = H * 0.4, cx = W * 0.55, a = Math.min(H * 0.14, W * 0.085), ph = t * P.speed * 1.6, z = -1.7 + 1.7 * Math.sin(ph), xm = cx + z * a * 1.6;
      for (let i = 0; i < 10; i++) { const x = cx - 40 + i * 9; g.strokeStyle = "#c77a2c"; g.lineWidth = 4; g.beginPath(); g.ellipse(x, cy, 6, a, 0, 0, 7); g.stroke(); }
      g.fillStyle = C.S; g.fillRect(xm - 40, cy - 14, 40, 28); g.fillStyle = C.N; g.fillRect(xm, cy - 14, 40, 28); g.fillStyle = "#fff"; g.font = "700 13px system-ui"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("S", xm - 20, cy); g.fillText("N", xm + 20, cy);
      const e = indEmf(ph, P.speed, P.N) / IND0, mx = W * 0.86, my = H * 0.4;
      g.strokeStyle = "rgba(255,255,255,.5)"; g.lineWidth = 2; g.beginPath(); g.arc(mx, my, 34, Math.PI, 2 * Math.PI); g.stroke(); const na = -Math.PI / 2 + Math.max(-1.3, Math.min(1.3, e * 0.5));
      arrow(g, mx, my, mx + 30 * Math.cos(na), my + 30 * Math.sin(na), C.warm, 2.5, 8); label(g, "V", mx, my + 14, C.dim, 13);
      label(g, `N = ${P.N} turns`, cx, cy + a + 16, "#c77a2c", 12);
      label(g, Math.abs(e) < 0.08 ? "flux not changing: no voltage" : (Math.cos(ph) > 0 ? "magnet coming in: flux rising" : "magnet leaving: flux falling"), W / 2, 16, C.ink, 13);
      graph(g, W * 0.1, H * 0.72, W * 0.8, H * 0.2, (s) => Math.max(-1, Math.min(1, indEmf(s, P.speed, P.N) / IND0 / 2)), ph - 6, ph, ph, C.warm, `induced voltage ε = −N dΦ/dt`);
    },
    readout: (P) => T`\mathcal{E} = -N\frac{d\Phi}{dt}: \quad N = ${fmt(P.N)},\ \text{speed} \times ${fmt(P.speed)} \;\Rightarrow\; \mathcal{E} \propto N \times \text{speed} = ${fmt(P.N * P.speed / 200, 3)} \times \text{(the voltage at speed 1, 200 turns)}` };
  /* ---- supersonic */
  A.machcone = { name: "Sound waves and the Mach cone", cat: "gas",
    params: [{ k: "M", label: "Mach number M", min: 0.3, max: 3, step: 0.05, def: 2, unit: "" }],
    draw(g, W, H, t, P) {
      bg(g, W, H); const cy = H / 2, c = Math.min(W, H) * 0.12, period = 0.35, span = 4.2, tt = t % span;
      const xs = (tau) => W * 0.08 + P.M * c * tau * (W * 0.75 / (P.M * c * span + 1e-9)) * Math.min(1, P.M * c * span / (W * 0.8)) + (P.M * c * span > W * 0.8 ? 0 : 0);
      const scale = Math.min(1, W * 0.8 / (P.M * c * span)), sx = (tau) => W * 0.08 + P.M * c * tau * scale; void xs;
      for (let k = 0; k * period <= tt; k++) { const te = k * period, r = (tt - te) * c * scale; g.strokeStyle = `rgba(127,231,255,${Math.max(0.12, 0.7 - (tt - te) * 0.12)})`; g.lineWidth = 1.5; g.beginPath(); g.arc(sx(te), cy, r, 0, 7); g.stroke(); }
      const X = sx(tt); g.fillStyle = C.warm; g.beginPath(); g.moveTo(X + 12, cy); g.lineTo(X - 10, cy - 7); g.lineTo(X - 10, cy + 7); g.fill();
      label(g, `M = ${nf(P.M)}`, X, cy + 22, C.warm, 13);
      if (P.M > 1.02) { const mu = Math.asin(1 / P.M), L = W; g.strokeStyle = C.hot; g.lineWidth = 2.5; g.beginPath(); g.moveTo(X, cy); g.lineTo(X - L * Math.cos(mu), cy - L * Math.sin(mu)); g.moveTo(X, cy); g.lineTo(X - L * Math.cos(mu), cy + L * Math.sin(mu)); g.stroke();
        label(g, `Mach cone, μ = ${qz(P, (mu * 180 / Math.PI).toFixed(1))}°`, W - 12, 18, C.hot, 13, "right"); }
      else label(g, Math.abs(P.M - 1) < 0.02 ? "M = 1: the waves pile up into a wall (sound barrier)" : "subsonic: sound runs ahead of the source", W - 12, 18, C.dim, 13, "right");
    },
    readout: (P) => P.M > 1 ? T`\sin\mu = \frac{1}{M} = \frac{1}{${fmt(P.M)}} \;\Rightarrow\; \mu = ${fmt(Math.asin(1 / P.M) * 180 / Math.PI, 1)}^\circ` : T`M = ${fmt(P.M)} < 1:\ \text{no Mach cone}` };
  A.oblique = { name: "Oblique shock on a wedge", cat: "gas",
    params: [{ k: "M", label: "Mach number M₁", min: 1.2, max: 6, step: 0.05, def: 3, unit: "" }, { k: "th", label: "Wedge angle θ", min: 2, max: 40, step: 0.5, def: 14, unit: "°" }],
    draw(g, W, H, t, P) {
      bg(g, W, H); const th = P.th * Math.PI / 180, b = betaOf(P.M, th), x0 = W * 0.3, y0 = H * 0.78, L = W * 0.62;
      if (b) { const Mn = P.M * Math.sin(b), p21 = 1 + 2.8 / 2.4 * (Mn * Mn - 1); g.fillStyle = `rgba(255,90,54,${Math.min(0.45, 0.06 * p21)})`; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x0 + L * Math.cos(b) * 2, y0 - L * Math.sin(b) * 2); g.lineTo(W, y0 - W * Math.tan(th)); g.lineTo(W, y0); g.closePath(); g.fill();
        g.strokeStyle = C.hot; g.lineWidth = 3; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x0 + L * Math.cos(b) * 2, y0 - L * Math.sin(b) * 2); g.stroke();
        for (let k = 1; k <= 7; k++) { const y = y0 - k * H * 0.09; const xs = x0 + (y0 - y) / Math.tan(b); g.strokeStyle = "rgba(127,231,255,.6)"; g.lineWidth = 1.5; g.beginPath(); g.moveTo(0, y); g.lineTo(xs, y); g.lineTo(W, y - (W - xs) * Math.tan(th)); g.stroke();
          const ph = (t * 0.25 + k * 0.17) % 1, xx = ph * W; const yy = xx < xs ? y : y - (xx - xs) * Math.tan(th); g.fillStyle = "#fff"; g.beginPath(); g.arc(xx, yy, 2.5, 0, 7); g.fill(); }
        const Mn2 = Math.sqrt((1 + 0.2 * Mn * Mn) / (1.4 * Mn * Mn - 0.2)), M2 = Mn2 / Math.sin(b - th);
        label(g, `β = ${qz(P, (b * 180 / Math.PI).toFixed(1))}°   p₂/p₁ = ${qz(P, p21.toFixed(2))}   M₂ = ${qz(P, M2.toFixed(2))}`, W - 12, 18, C.hot, 13, "right"); label(g, `θ = ${nf(P.th)}°`, x0 + 60, y0 - 12, C.steel, 12, "left"); }
      else { g.strokeStyle = C.hot; g.lineWidth = 3; g.beginPath(); for (let y = -H; y <= H; y += 6) { const xx = x0 - 30 - (y / H) ** 2 * 90; if (y === -H) g.moveTo(xx, y0 - y * 0.5 - H * 0.5 + y0 * 0); g.lineTo(xx, y0 + y); } g.stroke();
        label(g, "θ too large: the shock detaches (bow shock)", W - 12, 18, C.hot, 13, "right"); }
      g.fillStyle = C.steel; g.beginPath(); g.moveTo(x0, y0); g.lineTo(W, y0 - (W - x0) * Math.tan(th)); g.lineTo(W, y0 + 20); g.lineTo(x0, y0 + 20); g.fill(); g.fillRect(0, y0, x0, 20);
      label(g, `M₁ = ${P.M.toFixed(2)} →`, 10, y0 + 10, C.ice, 12, "left");
    },
    readout: (P) => { const th = P.th * Math.PI / 180, b = betaOf(P.M, th); if (!b) return T`\theta > \theta_\mathrm{max}(M_1):\ \text{detached bow shock}`; const Mn = P.M * Math.sin(b); return T`M_{n1} = M_1\sin\beta = ${fmt(P.M)}\sin ${fmt(b * 180 / Math.PI, 1)}^\circ = ${fmt(Mn, 3)}, \quad \frac{p_2}{p_1} = 1 + \frac{2\gamma}{\gamma+1}(M_{n1}^2 - 1) = ${fmt(1 + 2.8 / 2.4 * (Mn * Mn - 1), 3)}`; } };
  A.expansion = { name: "Expansion fan at a corner", cat: "gas",
    params: [{ k: "M", label: "Mach number M₁", min: 1.1, max: 4, step: 0.05, def: 2.2, unit: "" }, { k: "th", label: "Turning angle Δθ", min: 1, max: 30, step: 0.5, def: 10, unit: "°" }],
    draw(g, W, H, t, P) {
      bg(g, W, H); const th = P.th * Math.PI / 180, nu2 = nuPM(P.M) + th, M2 = machFromNu(nu2), mu1 = Math.asin(1 / P.M), mu2 = Math.asin(1 / M2), x0 = W * 0.4, y0 = H * 0.55;
      g.fillStyle = C.steel; g.beginPath(); g.moveTo(0, y0); g.lineTo(x0, y0); g.lineTo(W, y0 + (W - x0) * Math.tan(th)); g.lineTo(W, H); g.lineTo(0, H); g.fill();
      for (let k = 0; k <= 8; k++) { const a = mu1 + (mu2 - th - mu1) * k / 8, Lr = H; g.strokeStyle = `rgba(51,181,255,${0.25 + 0.5 * (1 - k / 8)})`; g.lineWidth = 1.5; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x0 + Lr * Math.cos(a), y0 - Lr * Math.sin(a)); g.stroke(); }
      for (let k = 1; k <= 6; k++) { const h0 = k * H * 0.08, y = y0 - h0; g.strokeStyle = "rgba(255,255,255,.55)"; g.lineWidth = 1.4; g.beginPath(); g.moveTo(0, y); const xa = x0 + h0 / Math.tan(mu1); g.lineTo(xa, y);
        const xb = x0 + h0 * 1.25 / Math.tan(mu2 - th); g.quadraticCurveTo((xa + xb) / 2, y, xb, y + (xb - xa) * Math.tan(th) * 0.5); g.lineTo(W, y + (xb - xa) * Math.tan(th) * 0.5 + (W - xb) * Math.tan(th)); g.stroke(); }
      label(g, `M₁ = ${P.M.toFixed(2)}  →  M₂ = ${qz(P, M2.toFixed(2))}`, W - 12, 18, C.cold, 13, "right"); label(g, "gradual, loss-free acceleration", W - 12, 36, C.dim, 12, "right");
    },
    readout: (P) => { const th = P.th * Math.PI / 180, nu1 = nuPM(P.M), M2 = machFromNu(nu1 + th); return T`\nu(M_2) = \nu(M_1) + \Delta\theta = ${fmt(nu1 * 180 / Math.PI, 2)}^\circ + ${fmt(P.th, 1)}^\circ \;\Rightarrow\; M_2 = ${fmt(M2, 3)}`; } };
  A.nozzle = { name: "Converging–diverging nozzle", cat: "gas",
    params: [{ k: "Me", label: "Exit Mach number Mₑ", min: 1.2, max: 4, step: 0.05, def: 2, unit: "" }],
    draw(g, W, H, t, P) {
      bg(g, W, H); const cy = H * 0.5, x0 = W * 0.06, xt = W * 0.38, x1 = W * 0.94, rt = H * 0.08, ARe = areaRatio(P.Me), re = rt * Math.sqrt(ARe), ri = rt * 2.2;
      const R = (x) => x < xt ? rt + (ri - rt) * ((xt - x) / (xt - x0)) ** 1.6 : rt + (re - rt) * ((x - xt) / (x1 - xt)) ** 1.1;
      const M = (x) => machFromArea((R(x) / rt) ** 2, x > xt);
      for (let x = x0; x < x1; x += 3) { g.fillStyle = lut(Math.min(1, M(x) / Math.max(2, P.Me))); g.fillRect(x, cy - R(x), 4, 2 * R(x)); }
      g.strokeStyle = C.steel; g.lineWidth = 4; for (const sg of [-1, 1]) { g.beginPath(); for (let x = x0; x <= x1; x += 4) g.lineTo(x, cy + sg * R(x)); g.stroke(); }
      for (let i = 0; i < 50; i++) { const ph = (rnd(i) + t * 0.15) % 1; let acc = 0, x = x0; for (let xx = x0; xx < x1; xx += 3) { acc += 3 / Math.max(0.15, M(xx)); if (acc > ph * 600) { x = xx; break; } x = xx; } g.fillStyle = "rgba(255,255,255,.8)"; g.beginPath(); g.arc(x, cy + (rnd(i + 4) - 0.5) * 1.6 * R(x), 2, 0, 7); g.fill(); }
      label(g, "M < 1", (x0 + xt) / 2, cy + ri + 26, C.cold, 13); label(g, "throat: M = 1", xt, cy - rt - 22, "#fff", 13); label(g, `exit: Mₑ = ${P.Me.toFixed(2)}, Aₑ/A* = ${qz(P, nf(ARe))}`, (xt + x1) / 2 + 40, cy + re + 22, C.warm, 13);
    },
    readout: (P) => T`\frac{A_e}{A^*} = \frac{1}{M_e}\left[\frac{2}{\gamma+1}\left(1 + \frac{\gamma-1}{2}M_e^2\right)\right]^{\frac{\gamma+1}{2(\gamma-1)}} = ${fmt(areaRatio(P.Me), 3)}` };
  /* ---- mechanics & dynamics */
  A.ramp = { name: "Crate sliding down a ramp", cat: "mech",
    params: [{ k: "th", label: "Ramp angle θ", min: 5, max: 50, step: 1, def: 25, unit: "°" }, { k: "mu", label: "Friction coefficient μ", min: 0, max: 0.8, step: 0.01, def: 0.2, unit: "" }, { k: "m", label: "Mass m", min: 1, max: 50, step: 1, def: 10, unit: "kg" }],
    draw(g, W, H, t, P) {
      bg(g, W, H); const th = P.th * Math.PI / 180, c = Math.cos(th), s = Math.sin(th), Lm = 3, gg = 9.81, a = gg * (s - P.mu * c), slides = a > 1e-6;
      const L = Math.min(W * 0.58 / c, H * 0.56 / s), xA = W * 0.06, yB = H * 0.78, xB = xA + L * c, yA = yB - L * s, px = L / Lm;
      g.fillStyle = "#1c2c48"; g.beginPath(); g.moveTo(xA, yA); g.lineTo(xB, yB); g.lineTo(xA, yB); g.closePath(); g.fill();
      g.strokeStyle = C.steel; g.lineWidth = 3; g.beginPath(); g.moveTo(xA, yA); g.lineTo(xB, yB); g.lineTo(xA, yB); g.stroke();
      g.strokeStyle = C.dim; g.lineWidth = 1.5; g.beginPath(); g.arc(xB, yB, Math.min(40, L * 0.2), Math.PI, Math.PI + th); g.stroke(); label(g, `θ = ${nf(P.th)}°`, xB - Math.min(40, L * 0.2) - 30, yB - 12, C.dim, 12);
      const tb = slides ? Math.sqrt(2 * Lm / a) : 1, ts = Math.max(1, tb / 5), per = tb / ts + 1.2, tau = Math.min((t % per) * ts, tb), d = slides ? Math.min(Lm, 0.5 * a * tau * tau) : 0, v = slides ? a * tau : 0;
      const b = Math.min(W, H) * 0.08, ux = c, uy = s, nx = s, ny = -c, cx = xA + (d * px + b * 0.6) * ux + nx * b / 2, cy = yA + (d * px + b * 0.6) * uy + ny * b / 2;
      g.save(); g.translate(cx, cy); g.rotate(th); g.fillStyle = "#b8863b"; g.fillRect(-b / 2, -b / 2, b, b); g.strokeStyle = "#5c3d12"; g.lineWidth = 2; g.strokeRect(-b / 2, -b / 2, b, b); g.beginPath(); g.moveTo(-b / 2, -b / 2); g.lineTo(b / 2, b / 2); g.moveTo(b / 2, -b / 2); g.lineTo(-b / 2, b / 2); g.stroke(); g.restore();
      const Lw = Math.min(W, H) * 0.17, fr = slides ? P.mu * c : s;
      arrow(g, cx, cy, cx, cy + Lw, C.warm, 3); label(g, `weight mg = ${nf(P.m * gg)} N`, cx - 8, cy + Lw - 6, C.warm, 12, "right");
      arrow(g, cx, cy, cx + nx * Lw * c, cy + ny * Lw * c, C.ice, 3); label(g, `normal N = ${nf(P.m * gg * c)} N`, cx + nx * Lw * c + 8, cy + ny * Lw * c - 8, C.ice, 12, "left");
      if (fr > 1e-3) { arrow(g, cx - ux * b * 0.5, cy - uy * b * 0.5, cx - ux * (b * 0.5 + Lw * fr), cy - uy * (b * 0.5 + Lw * fr), C.hot, 3); label(g, `friction ${nf(P.m * gg * fr)} N`, cx - ux * (b * 0.5 + Lw * fr) - 6, cy - uy * (b * 0.5 + Lw * fr) - 12, C.hot, 12, "right"); }
      if (slides) { const Ln = Lw * (s - P.mu * c); arrow(g, cx + ux * b * 0.6, cy + uy * b * 0.6 + b * 0.75, cx + ux * (b * 0.6 + Ln), cy + uy * (b * 0.6 + Ln) + b * 0.75, C.good, 3); label(g, `net force = ${qz(P, nf(P.m * a))} N`, cx + ux * (b * 0.6 + Ln), cy + uy * (b * 0.6 + Ln) + b * 0.75 + 16, C.good, 12); }
      else label(g, `friction holds it: tan θ = ${nf(Math.tan(th))} ≤ μ`, W * 0.5, H * 0.08, C.good, 13);
      if (slides) { const vmax = a * tb; graph(g, W * 0.68, H * 0.1, W * 0.29, H * 0.24, (q) => a * q / vmax * 0.95, 0, tb, tau, C.good, `speed: ${nf(v, 2)} m/s at ${nf(tau, 2)} s`);
        label(g, `a = ${qz(P, nf(a, 3))} m/s²`, W * 0.82, H * 0.42, C.good, 14); }
    },
    readout: (P) => { const th = P.th * Math.PI / 180, a = 9.81 * (Math.sin(th) - P.mu * Math.cos(th)); return a > 0 ? T`a = g(\sin\theta - \mu\cos\theta) = 9.81\,(${fmt(Math.sin(th), 3)} - ${fmt(P.mu)} \times ${fmt(Math.cos(th), 3)}) = ${qz(P, fmt(a, 2))}\ \mathrm{m/s^2}` : T`\tan\theta = ${fmt(Math.tan(th), 3)} \le \mu = ${fmt(P.mu)}:\ \text{it stays put}`; } };
  A.gliders = { name: "Air-track collision", cat: "mech",
    params: [{ k: "m1", label: "Mass of glider 1, m₁", min: 0.2, max: 5, step: 0.1, def: 2, unit: "kg" }, { k: "m2", label: "Mass of glider 2, m₂", min: 0.2, max: 5, step: 0.1, def: 1, unit: "kg" }, { k: "u1", label: "Speed of glider 1, u₁", min: 0.2, max: 3, step: 0.1, def: 1.5, unit: "m/s" }, { k: "e", label: "Bounciness e (0 = stick, 1 = elastic)", min: 0, max: 1, step: 0.05, def: 1, unit: "" }],
    draw(g, W, H, t, P) {
      bg(g, W, H); const x0 = W * 0.05, x1 = W * 0.95, Lm = 2, px = (x1 - x0) / Lm, ty = H * 0.42, M = P.m1 + P.m2;
      const v1 = (P.m1 - P.e * P.m2) * P.u1 / M, v2 = P.m1 * (1 + P.e) * P.u1 / M;
      const w1 = 0.16 * Math.cbrt(P.m1), w2 = 0.16 * Math.cbrt(P.m2), s1 = 0.1 + w1 / 2, s2 = 1.0, tc = (s2 - w2 / 2 - (s1 + w1 / 2)) / P.u1;
      const tEnd = tc + Math.min(3, (Lm - 0.05 - w2 / 2 - s2) / Math.max(v2, 1e-3)), ts = 0.5, per = tEnd / ts + 1.2, tau = Math.min((t % per) * ts, tEnd);
      const p1 = tau < tc ? s1 + P.u1 * tau : s1 + P.u1 * tc + v1 * (tau - tc), p2 = tau < tc ? s2 : s2 + v2 * (tau - tc);
      g.fillStyle = "#2a3550"; g.fillRect(x0, ty + 14, x1 - x0, 10); g.fillStyle = "rgba(127,231,255,.25)"; for (let x = x0 + 6; x < x1; x += 12) g.fillRect(x, ty + 14, 2, 3);
      const gl = (p, w, col, txt) => { const X = x0 + p * px, ww = w * px, hh = Math.min(H * 0.12, ww * 0.5); g.fillStyle = col; g.beginPath(); g.moveTo(X - ww / 2, ty + 12); g.lineTo(X - ww / 2 + 6, ty + 12 - hh); g.lineTo(X + ww / 2 - 6, ty + 12 - hh); g.lineTo(X + ww / 2, ty + 12); g.closePath(); g.fill(); label(g, txt, X, ty - hh - 2, C.ink, 12); };
      gl(p1, w1, C.cold, `m₁ = ${nf(P.m1)} kg`); gl(p2, w2, C.warm, `m₂ = ${nf(P.m2)} kg`);
      if (tau >= tc && tau < tc + 0.25) { g.strokeStyle = "rgba(255,255,255,.8)"; g.lineWidth = 2; const X = x0 + (p1 + w1 / 2) * px; for (let k = 0; k < 6; k++) { const a = k / 6 * 2 * Math.PI; g.beginPath(); g.moveTo(X + 8 * Math.cos(a), ty + Math.sin(a) * 8); g.lineTo(X + 16 * Math.cos(a), ty + 16 * Math.sin(a)); g.stroke(); } }
      // momentum bars: before and after (same scale), and kinetic energy
      const bx = W * 0.12, bw = W * 0.6, by = H * 0.62, bh = Math.min(16, H * 0.05), p0 = P.m1 * P.u1, sc = bw / (p0 * 1.6);
      const bar = (y, a, b, tl) => { g.fillStyle = C.cold; g.fillRect(bx, y, Math.max(0, a) * sc, bh); if (a < 0) g.fillRect(bx + a * sc, y, -a * sc, bh); g.fillStyle = C.warm; g.fillRect(bx + Math.max(0, a) * sc, y, b * sc, bh); label(g, tl, bx - 6, y + bh / 2, C.dim, 12, "right"); };
      const after = tau >= tc;
      bar(by, p0, 0, "before"); bar(by + bh * 2, after ? P.m1 * v1 : p0, after ? P.m2 * v2 : 0, after ? "after" : "now");
      label(g, `total momentum ${nf(p0)} kg·m/s before, ${qz(P, nf(P.m1 * (after ? v1 : P.u1) + P.m2 * (after ? v2 : 0)))} kg·m/s ${after ? "after" : "now"}`, W * 0.5, by + bh * 4 + 10, C.ink, 13);
      const K0 = 0.5 * P.m1 * P.u1 ** 2, K1 = after ? 0.5 * P.m1 * v1 * v1 + 0.5 * P.m2 * v2 * v2 : K0;
      label(g, `kinetic energy ${nf(K0)} J → ${nf(K1)} J${after && K1 < K0 * 0.999 ? ` (${nf((1 - K1 / K0) * 100, 2)} % turned to heat and sound)` : ""}`, W * 0.5, by + bh * 4 + 32, C.dim, 12);
      if (after) label(g, `v₁ = ${qz(P, nf(v1, 3))} m/s, v₂ = ${qz(P, nf(v2, 3))} m/s`, W * 0.5, H * 0.1, C.good, 14);
      else label(g, `u₁ = ${nf(P.u1)} m/s →`, W * 0.5, H * 0.1, C.cold, 14);
    },
    readout: (P) => { const M = P.m1 + P.m2, v1 = (P.m1 - P.e * P.m2) * P.u1 / M, v2 = P.m1 * (1 + P.e) * P.u1 / M;
      return T`m_1 u_1 = ${fmt(P.m1 * P.u1, 3)} = m_1 v_1 + m_2 v_2:\quad v_1 = ${qz(P, fmt(v1, 3))},\ v_2 = ${qz(P, fmt(v2, 3))}\ \mathrm{m/s}`; } };
  /* ---- statics & trusses */
  A.mobile = { name: "Balancing a hanging mobile", cat: "statics",
    params: [{ k: "W1", label: "Left weight W₁", min: 0.5, max: 6, step: 0.1, def: 2, unit: "N" }, { k: "d1", label: "Left arm d₁", min: 5, max: 40, step: 1, def: 30, unit: "cm" }, { k: "W2", label: "Right weight W₂", min: 0.5, max: 6, step: 0.1, def: 3, unit: "N" }, { k: "d2", label: "Right arm d₂", min: 5, max: 40, step: 1, def: 20, unit: "cm" }],
    draw(g, W, H, t, P) {
      bg(g, W, H); const M1 = P.W1 * P.d1, M2 = P.W2 * P.d2, imb = (M2 - M1) / (M1 + M2), tgt = Math.max(-0.45, Math.min(0.45, 1.2 * imb)), tau = t % 7;
      const phi = tgt * (1 - Math.exp(-0.8 * tau) * Math.cos(3 * tau)), cx = W * 0.5, cy = H * 0.3, k = Math.min(W * 0.4, H * 0.9) / 42;
      g.strokeStyle = C.dim; g.lineWidth = 1.5; g.beginPath(); g.moveTo(cx, 0); g.lineTo(cx, cy); g.stroke();
      const pt = (d) => [cx + d * k * Math.cos(phi), cy + d * k * Math.sin(phi)], A1 = pt(-P.d1), A2 = pt(P.d2);
      g.strokeStyle = "#c9a26b"; g.lineWidth = 4; g.lineCap = "round"; g.beginPath(); g.moveTo(A1[0], A1[1]); g.lineTo(A2[0], A2[1]); g.stroke(); g.fillStyle = C.ink; g.beginPath(); g.arc(cx, cy, 4, 0, 7); g.fill();
      const toy = (p, w, col, shape) => { const L = H * 0.22, r = 8 + 5 * Math.sqrt(w); g.strokeStyle = C.dim; g.lineWidth = 1; g.beginPath(); g.moveTo(p[0], p[1]); g.lineTo(p[0], p[1] + L); g.stroke();
        g.fillStyle = col; g.beginPath(); if (shape) { for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * 0.45 : r; g.lineTo(p[0] + rr * Math.cos(a), p[1] + L + r + rr * Math.sin(a)); } } else g.ellipse(p[0], p[1] + L + r, r * 1.3, r * 0.7, 0, 0, 7); g.closePath(); g.fill(); return p[1] + L + 2 * r; };
      const b1 = toy(A1, P.W1, C.cold, 0), b2 = toy(A2, P.W2, C.warm, 1);
      label(g, `W₁ = ${nf(P.W1)} N`, A1[0], b1 + 12, C.cold, 13); label(g, `W₂ = ${nf(P.W2)} N`, A2[0], b2 + 12, C.warm, 13);
      label(g, `d₁ = ${nf(P.d1)} cm`, (A1[0] + cx) / 2, (A1[1] + cy) / 2 - 14, C.dim, 12); label(g, `d₂ = ${nf(P.d2)} cm`, (A2[0] + cx) / 2, (A2[1] + cy) / 2 - 14, C.dim, 12);
      const bal = Math.abs(imb) < 0.01;
      label(g, `turning effects: W₁d₁ = ${nf(M1)} N·cm  ${bal ? "=" : M1 > M2 ? ">" : "<"}  W₂d₂ = ${qz(P, nf(M2))} N·cm`, W * 0.5, H * 0.9, bal ? C.good : C.ink, 14);
      label(g, bal ? "balanced: it hangs level" : M2 > M1 ? "the right side wins: it tips clockwise" : "the left side wins: it tips anticlockwise", W * 0.5, H * 0.08, bal ? C.good : C.hot, 13);
    },
    readout: (P) => T`W_1 d_1 = ${fmt(P.W1)} \times ${fmt(P.d1)} = ${fmt(P.W1 * P.d1, 1)}, \quad W_2 d_2 = ${fmt(P.W2)} \times ${fmt(P.d2)} = ${qz(P, fmt(P.W2 * P.d2, 1))}\ \mathrm{N\,cm}` };
  A.anchor = { name: "Climbing anchor: triangle of forces", cat: "statics",
    params: [{ k: "W", label: "Load on the anchor W", min: 0.5, max: 6, step: 0.1, def: 2, unit: "kN" }, { k: "a1", label: "Left leg from vertical α₁", min: 5, max: 75, step: 1, def: 30, unit: "°" }, { k: "a2", label: "Right leg from vertical α₂", min: 5, max: 75, step: 1, def: 30, unit: "°" }],
    draw(g, W, H, t, P) {
      bg(g, W, H); const a1 = P.a1 * Math.PI / 180, a2 = P.a2 * Math.PI / 180, sn = Math.sin(a1 + a2), T1 = P.W * Math.sin(a2) / sn, T2 = P.W * Math.sin(a1) / sn;
      const mx = W * 0.3, my = H * 0.5, Lg = Math.min(H * 0.36 / Math.max(Math.cos(a1), Math.cos(a2)), W * 0.26 / Math.max(Math.sin(a1), Math.sin(a2)));
      const B1 = [mx - Lg * Math.sin(a1), my - Lg * Math.cos(a1)], B2 = [mx + Lg * Math.sin(a2), my - Lg * Math.cos(a2)], top = Math.min(B1[1], B2[1]) - 14;
      g.fillStyle = "#3b3328"; g.beginPath(); g.moveTo(0, 0); g.lineTo(W * 0.6, 0); g.lineTo(W * 0.6, top + 6); for (let x = W * 0.6; x >= 0; x -= 14) g.lineTo(x, top + 4 * Math.sin(x * 0.13)); g.closePath(); g.fill();
      for (const B of [B1, B2]) { g.strokeStyle = C.steel; g.lineWidth = 3; g.beginPath(); g.moveTo(B[0], top); g.lineTo(B[0], B[1]); g.stroke(); g.beginPath(); g.arc(B[0], B[1], 5, 0, 7); g.stroke(); }
      g.strokeStyle = "#e0559b"; g.lineWidth = 3; g.beginPath(); g.moveTo(B1[0], B1[1]); g.lineTo(mx, my); g.lineTo(B2[0], B2[1]); g.stroke(); g.strokeStyle = "#5ad1ff"; g.beginPath(); g.moveTo(mx, my); g.lineTo(mx, H * 0.95); g.stroke();
      g.fillStyle = C.ink; g.beginPath(); g.arc(mx, my, 5, 0, 7); g.fill(); label(g, `load W = ${nf(P.W)} kN`, mx + 10, H * 0.86, "#5ad1ff", 13, "left");
      label(g, `T₁ = ${qz(P, nf(T1, 3))} kN`, (B1[0] + mx) / 2 - 10, (B1[1] + my) / 2, "#e0559b", 13, "right"); label(g, `T₂ = ${qz(P, nf(T2, 3))} kN`, (B2[0] + mx) / 2 + 10, (B2[1] + my) / 2, "#ffb3d9", 13, "left");
      g.strokeStyle = C.dim; g.lineWidth = 1; g.setLineDash([4, 4]); g.beginPath(); g.moveTo(mx, my); g.lineTo(mx, my - Lg * 0.6); g.stroke(); g.setLineDash([]);
      // the triangle of forces, drawn tip to tail: W down, then T2, then T1 closes it
      const ph = (t % 5) / 3.6, k = Math.min(H * 0.6, W * 0.3) / Math.max(P.W, T1 * Math.cos(a1) + 1e-9, T1, T2), ox = W * 0.8, oy = H * 0.15;
      const seg = (x0, y0, x1, y1, f, col, txt) => { if (f <= 0) return; f = Math.min(1, f); arrow(g, x0, y0, x0 + (x1 - x0) * f, y0 + (y1 - y0) * f, col, 3); if (f >= 1 && txt) label(g, txt, (x0 + x1) / 2 + (x1 >= x0 ? 10 : -10), (y0 + y1) / 2, col, 12, x1 >= x0 ? "left" : "right"); };
      const pA = [ox, oy], pB = [ox, oy + P.W * k], pC = [pB[0] - T2 * Math.sin(a2) * k, pB[1] - T2 * Math.cos(a2) * k];
      seg(pA[0], pA[1], pB[0], pB[1], ph * 3, "#5ad1ff", "W"); seg(pB[0], pB[1], pC[0], pC[1], ph * 3 - 1, "#ffb3d9", "T₂"); seg(pC[0], pC[1], pA[0], pA[1], ph * 3 - 2, "#e0559b", "T₁");
      label(g, ph >= 1 ? "the forces close a triangle: no net force" : "triangle of forces", ox - 20, Math.max(pB[1], oy) + 26, ph >= 1 ? C.good : C.dim, 12);
      if (P.a1 + P.a2 > 120) label(g, "wide angle: each leg carries more than the load!", W * 0.3, H * 0.95, C.hot, 13);
    },
    readout: (P) => { const a1 = P.a1 * Math.PI / 180, a2 = P.a2 * Math.PI / 180, sn = Math.sin(a1 + a2); return T`T_1 = \frac{W\sin\alpha_2}{\sin(\alpha_1 + \alpha_2)} = ${qz(P, fmt(P.W * Math.sin(a2) / sn, 3))},\quad T_2 = \frac{W\sin\alpha_1}{\sin(\alpha_1+\alpha_2)} = ${qz(P, fmt(P.W * Math.sin(a1) / sn, 3))}\ \mathrm{kN}`; } };
  /* ---- thermodynamics */
  const refl = (u, L) => { const m = ((u % (2 * L)) + 2 * L) % (2 * L); return m < L ? m : 2 * L - m; };
  A.molecules = { name: "Gas molecules in a cylinder", cat: "thermo",
    params: [{ k: "T", label: "Temperature T", min: 100, max: 800, step: 10, def: 300, unit: "K" }, { k: "V", label: "Volume V", min: 0.4, max: 2, step: 0.05, def: 1, unit: "L" }],
    draw(g, W, H, t, P) {
      bg(g, W, H); const x0 = W * 0.06, y0 = H * 0.2, hh = H * 0.62, bw = W * 0.32 * P.V, sp = Math.sqrt(P.T / 300), p = 100 * (P.T / 300) / P.V;
      g.fillStyle = `rgba(${Math.round(60 + 120 * Math.min(1, P.T / 800))},40,${Math.round(120 - 80 * Math.min(1, P.T / 800))},.25)`; g.fillRect(x0, y0, bw, hh);
      g.strokeStyle = C.steel; g.lineWidth = 4; g.beginPath(); g.moveTo(x0 + W * 0.7, y0); g.lineTo(x0, y0); g.lineTo(x0, y0 + hh); g.lineTo(x0 + W * 0.7, y0 + hh); g.stroke();
      g.fillStyle = "#8b96a5"; g.fillRect(x0 + bw, y0 + 2, 12, hh - 4); g.fillRect(x0 + bw + 12, y0 + hh / 2 - 5, W * 0.7 - bw, 10);
      const n = 46, r = 3.2, base = Math.min(W, H) * 0.22;
      for (let i = 0; i < n; i++) { const a = rnd(i) * 2 * Math.PI, v = base * sp * (0.5 + rnd(i + 50)), X = x0 + r + refl(rnd(i + 9) * 400 + v * Math.cos(a) * t, bw - 2 * r), Y = y0 + r + refl(rnd(i + 17) * 400 + v * Math.sin(a) * t, hh - 2 * r);
        g.fillStyle = heat(Math.min(1, v / (base * 2.2))); g.beginPath(); g.arc(X, Y, r, 0, 7); g.fill(); }
      const gx = W * 0.86, gy = H * 0.3, gr = Math.min(W * 0.1, H * 0.16); g.strokeStyle = "rgba(255,255,255,.25)"; g.lineWidth = 8; g.beginPath(); g.arc(gx, gy, gr, Math.PI, 2 * Math.PI); g.stroke();
      const f = Math.min(1, p / 500); g.strokeStyle = C.warm; g.beginPath(); g.arc(gx, gy, gr, Math.PI, Math.PI * (1 + f)); g.stroke(); g.strokeStyle = "#fff"; g.lineWidth = 2; g.beginPath(); g.moveTo(gx, gy); g.lineTo(gx + gr * 0.85 * Math.cos(Math.PI * (1 + f)), gy + gr * 0.85 * Math.sin(Math.PI * (1 + f))); g.stroke();
      label(g, `p = ${qz(P, nf(p, 3))} kPa`, gx, gy + 20, C.warm, 14); label(g, `T = ${nf(P.T)} K`, x0 + bw / 2, y0 - 14, C.ink, 13); label(g, `V = ${nf(P.V)} L`, x0 + bw / 2, y0 + hh + 16, C.ink, 13);
      label(g, "hotter = faster molecules = harder, more frequent hits on the walls", W * 0.5, H * 0.95, C.dim, 12);
    },
    readout: (P) => T`p = p_0\,\frac{T}{T_0}\,\frac{V_0}{V} = 100 \times \frac{${fmt(P.T)}}{300} \times \frac{1}{${fmt(P.V)}} = ${qz(P, fmt(100 * P.T / 300 / P.V, 1))}\ \mathrm{kPa}` };
  A.engine = { name: "Heat engine: where the energy goes", cat: "thermo",
    params: [{ k: "Th", label: "Hot temperature T_H", min: 400, max: 1500, step: 10, def: 800, unit: "K" }, { k: "Tc", label: "Cold temperature T_C", min: 250, max: 390, step: 5, def: 300, unit: "K" }, { k: "f", label: "Engine quality (share of Carnot)", min: 0.2, max: 1, step: 0.05, def: 0.6, unit: "" }],
    draw(g, W, H, t, P) {
      bg(g, W, H); const eC = 1 - P.Tc / P.Th, eta = P.f * eC, Qh = 100, Wk = eta * Qh, Qc = Qh - Wk, cx = W * 0.4, cy = H * 0.5, R = Math.min(W, H) * 0.12, sc = Math.min(W, H) * 0.0012;
      const box = (y, col, txt) => { g.fillStyle = col; g.fillRect(cx - W * 0.22, y, W * 0.44, H * 0.13); label(g, txt, cx, y + H * 0.065, "#fff", 14); };
      box(H * 0.04, "#c0392b", `hot source T_H = ${nf(P.Th)} K`); box(H * 0.83, "#2471a3", `cold sink T_C = ${nf(P.Tc)} K`);
      const band = (pts, w, col, n, txt, at) => { g.strokeStyle = col; g.globalAlpha = 0.5; g.lineWidth = Math.max(2, w); g.lineCap = "butt"; g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.stroke(); g.globalAlpha = 1;
        const segs = []; let L = 0; for (let i = 1; i < pts.length; i++) { const l = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); segs.push(l); L += l; }
        g.fillStyle = "#fff"; for (let k = 0; k < n; k++) { let d = ((k / n + t * 0.35) % 1) * L, i = 0; while (i < segs.length - 1 && d > segs[i]) { d -= segs[i]; i++; } const u = d / segs[i], p0 = pts[i], p1 = pts[i + 1]; g.beginPath(); g.arc(p0[0] + (p1[0] - p0[0]) * u, p0[1] + (p1[1] - p0[1]) * u, 2.5, 0, 7); g.fill(); }
        const e = pts[pts.length - 1], q = pts[pts.length - 2], a = Math.atan2(e[1] - q[1], e[0] - q[0]), hw = Math.max(6, w * 0.8); g.fillStyle = col; g.beginPath(); g.moveTo(e[0] + 10 * Math.cos(a), e[1] + 10 * Math.sin(a)); g.lineTo(e[0] - hw * Math.sin(a), e[1] + hw * Math.cos(a)); g.lineTo(e[0] + hw * Math.sin(a), e[1] - hw * Math.cos(a)); g.fill();
        label(g, txt, at[0], at[1], col, 13, "left"); };
      band([[cx, H * 0.17], [cx, cy - R - 10]], Qh * sc, C.hot, 10, `Q_H = 100 J`, [cx + 30, H * 0.26]);
      band([[cx, cy + R], [cx, H * 0.83 - 10]], Qc * sc, C.cold, Math.max(2, Math.round(10 * Qc / Qh)), `Q_C = ${qz(P, nf(Qc, 3))} J`, [cx + 30, H * 0.74]);
      band([[cx + R, cy], [W * 0.86, cy]], Wk * sc, C.good, Math.max(1, Math.round(10 * Wk / Qh)), `work W = ${qz(P, nf(Wk, 3))} J`, [cx + R + 14, cy - 26]);
      g.save(); g.translate(cx, cy); g.rotate(t * 2 * (0.3 + eta)); g.strokeStyle = C.steel; g.lineWidth = 3; g.beginPath(); g.arc(0, 0, R, 0, 7); g.stroke(); for (let k = 0; k < 6; k++) { g.beginPath(); g.moveTo(0, 0); g.lineTo(R * Math.cos(k * Math.PI / 3), R * Math.sin(k * Math.PI / 3)); g.stroke(); } g.restore();
      label(g, `η = ${qz(P, nf(eta * 100, 3))} %  (Carnot limit ${qz(P, nf(eC * 100, 3))} %)`, W * 0.5, cy + R + 22 > H * 0.78 ? H * 0.5 : cy + R + 22, C.ink, 13);
    },
    readout: (P) => { const eC = 1 - P.Tc / P.Th; return T`\eta_C = 1 - \frac{T_C}{T_H} = 1 - \frac{${fmt(P.Tc)}}{${fmt(P.Th)}} = ${qz(P, fmt(eC, 3))},\quad \eta = ${fmt(P.f)} \times \eta_C = ${qz(P, fmt(P.f * eC, 3))}`; } };
  /* ---- chemistry */
  const RG = 8.314, cl01 = (x) => Math.max(0, Math.min(1, x)), dot = (g, x, y, r, col) => { g.fillStyle = col; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
  const box2 = (g, x0, y0, x1, y1) => { g.strokeStyle = "rgba(255,255,255,.3)"; g.lineWidth = 2; g.strokeRect(x0, y0, x1 - x0, y1 - y0); };
  const wander = (i, t, s, x0, y0, w, h, v) => [x0 + refl(rnd(i + s) * 500 + t * (v || 30) * (rnd(i + s + 3) - 0.5), w), y0 + refl(rnd(i + s + 6) * 500 + t * (v || 30) * (rnd(i + s + 1) - 0.5), h)];
  A.collide = { name: "Collisions make reactions (rate law)", cat: "chem",
    params: [{ k: "A", label: "Concentration of A", min: 0.01, max: 0.2, step: 0.01, def: 0.05, unit: "M" }, { k: "B", label: "Concentration of B", min: 0.01, max: 0.2, step: 0.01, def: 0.05, unit: "M" }, { k: "k", label: "Rate constant k", min: 0.02, max: 0.4, step: 0.002, def: 0.112, unit: "L/(mol·s)" }],
    draw(g, W, H, t, P) {
      bg(g, W, H); const r = P.k * P.A * P.B * 1000, x0 = W * 0.05, y0 = H * 0.12, x1 = W * 0.55, y1 = H * 0.88, nA = Math.round(6 + 140 * P.A), nB = Math.round(6 + 140 * P.B); box2(g, x0, y0, x1, y1);
      for (let i = 0; i < nA; i++) { const [x, y] = wander(i, t, 0, x0 + 6, y0 + 6, x1 - x0 - 12, y1 - y0 - 12); dot(g, x, y, 3.5, C.warm); }
      for (let i = 0; i < nB; i++) { const [x, y] = wander(i, t, 900, x0 + 6, y0 + 6, x1 - x0 - 12, y1 - y0 - 12); dot(g, x, y, 3.5, C.cold); }
      const nfl = Math.round(Math.min(16, r / 0.28 * 3)); for (let i = 0; i < nfl; i++) { const q = (rnd(i + 70) + t * 1.2) % 1, [x, y] = wander(i, t, 400, x0 + 6, y0 + 6, x1 - x0 - 12, y1 - y0 - 12); g.strokeStyle = `rgba(61,220,132,${1 - q})`; g.lineWidth = 2; g.beginPath(); g.arc(x, y, 4 + 10 * q, 0, 7); g.stroke(); }
      label(g, "orange A + blue B: green flash = a reacting collision", W * 0.3, H * 0.05, C.dim, 12);
      label(g, `[A] = ${nf(P.A)} M, [B] = ${nf(P.B)} M`, W * 0.78, H * 0.3, C.ink, 13); label(g, `rate = k[A][B] = ${qz(P, nf(r, 3))} mM/s`, W * 0.78, H * 0.5, C.good, 14);
      if (W >= 420) label(g, "double either one: twice the collisions", W * 0.78, H * 0.68, C.dim, 12);
    },
    readout: (P) => T`r = k[A][B] = ${fmt(P.k, 3)} \times ${fmt(P.A, 3)} \times ${fmt(P.B, 3)} = ${qz(P, fmt(P.k * P.A * P.B * 1000, 3))}\ \mathrm{mM/s}` };
  A.decay = { name: "First-order decay and half-life", cat: "chem",
    params: [{ k: "k", label: "Rate constant k (×10⁻³)", min: 0.5, max: 5, step: 0.1, def: 2, unit: "1/s" }, { k: "A0", label: "Start concentration [A]₀", min: 0.2, max: 2, step: 0.05, def: 1, unit: "mM" }],
    draw(g, W, H, t, P) {
      bg(g, W, H); const k = P.k * 1e-3, th = Math.LN2 / k, tm = 4 * th, per = 8, u = Math.min(1, (t % (per + 1.5)) / per), tt = u * tm, c = P.A0 * Math.exp(-k * tt), n = 64, x0 = W * 0.04, y0 = H * 0.08, x1 = W * 0.36, y1 = H * 0.92;
      box2(g, x0, y0, x1, y1); let left = 0;
      for (let i = 0; i < n; i++) { const life = -Math.log(1 - rnd(i + 31) * 0.999) / k, [x, y] = wander(i, t, 5, x0 + 6, y0 + 6, x1 - x0 - 12, y1 - y0 - 12, 18), alive = tt < life; if (alive) left++; dot(g, x, y, alive ? 4 : 2.5, alive ? "#e070e0" : "rgba(255,255,255,.25)"); }
      graph(g, W * 0.44, H * 0.1, W * 0.53, H * 0.44, (q) => Math.exp(-k * q * tm) * 0.95, 0, 1, u, C.mag, "[A] / [A]₀ vs time");
      for (let h = 1; h <= 3; h++) { const x = W * 0.44 + W * 0.53 * h / 4; g.strokeStyle = "rgba(255,255,255,.18)"; g.setLineDash([3, 3]); g.beginPath(); g.moveTo(x, H * 0.22); g.lineTo(x, H * 0.54); g.stroke(); g.setLineDash([]); }
      const small = W < 420; label(g, small ? `${left}/${n} left` : `t = ${nf(tt, 3)} s: ${left} of ${n} left`, W * 0.705, H * 0.72, C.ink, 12);
      label(g, small ? `t½ = ${qz(P, nf(th, 3))} s` : `t½ = ${qz(P, nf(th, 3))} s (dashed lines)`, W * 0.705, H * 0.88, C.good, 13);
    },
    readout: (P) => T`[A] = [A]_0 e^{-kt},\quad t_{1/2} = \frac{\ln 2}{k} = \frac{0.693}{${fmt(P.k * 1e-3)}} = ${qz(P, fmt(Math.LN2 / (P.k * 1e-3), 1))}\ \mathrm{s}` };
  A.equil = { name: "A ⇌ B: reaching equilibrium", cat: "chem",
    params: [{ k: "kf", label: "Forward k_f (A → B)", min: 0.005, max: 0.1, step: 0.005, def: 0.03, unit: "1/s" }, { k: "kr", label: "Backward k_r (B → A)", min: 0.002, max: 0.1, step: 0.002, def: 0.01, unit: "1/s" }],
    draw(g, W, H, t, P) {
      bg(g, W, H); const ks = P.kf + P.kr, Kq = P.kf / P.kr, beq = P.kf / ks, tm = 5 / ks, per = 8, u = Math.min(1, (t % (per + 1.5)) / per), tt = u * tm, b = beq * (1 - Math.exp(-ks * tt)), n = 56, nb = Math.round(n * b);
      const x0 = W * 0.05, y0 = H * 0.14, x1 = W * 0.42, y1 = H * 0.86; box2(g, x0, y0, x1, y1);
      for (let i = 0; i < n; i++) { const [x, y] = wander(i, t, 11, x0 + 6, y0 + 6, x1 - x0 - 12, y1 - y0 - 12), isB = ((i * 37) % n) < nb; dot(g, x, y, 5, isB ? C.warm : C.cold); }
      graph(g, W * 0.5, H * 0.14, W * 0.46, H * 0.4, (q) => beq * (1 - Math.exp(-ks * q * tm)) * 0.95, 0, 1, u, C.warm, "share of B vs time");
      const bx = W * 0.5, bw = W * 0.46, by = H * 0.64, fA = P.kf * (1 - b), fB = P.kr * b, sc = bw / (P.kf * 1.05); g.fillStyle = C.cold; g.fillRect(bx, by, fA * sc, 12); g.fillStyle = C.warm; g.fillRect(bx, by + 30, fB * sc, 12);
      label(g, "forward rate k_f[A]", bx + bw * 0.75, by + 6, C.cold, 12); label(g, "backward rate k_r[B]", bx + bw * 0.75, by + 36, C.warm, 12);
      label(g, `equal at the end: [B]/[A] = K = k_f/k_r = ${qz(P, nf(Kq, 3))}`, W * 0.72, H * 0.92, C.good, 13);
    },
    readout: (P) => T`K = \frac{[B]_{eq}}{[A]_{eq}} = \frac{k_f}{k_r} = \frac{${fmt(P.kf, 3)}}{${fmt(P.kr, 3)}} = ${qz(P, fmt(P.kf / P.kr, 2))}` };
  A.reactor = { name: "Batch tank and stirred flow tank (CSTR)", cat: "chem",
    params: [{ k: "k", label: "Rate constant k (A → B)", min: 0.005, max: 0.1, step: 0.001, def: 0.02, unit: "1/s" }, { k: "tau", label: "Residence time τ = V/q", min: 20, max: 1000, step: 10, def: 200, unit: "s" }],
    draw(g, W, H, t, P) {
      bg(g, W, H); const Xb = 1 - Math.exp(-P.k * P.tau), Xc = P.k * P.tau / (1 + P.k * P.tau), y0 = H * 0.2, y1 = H * 0.7, w = W * 0.22;
      const tank = (cx, X, flow, ttl, s) => { g.fillStyle = "rgba(120,180,255,.12)"; g.fillRect(cx - w / 2, y0, w, y1 - y0); g.strokeStyle = C.steel; g.lineWidth = 3; g.strokeRect(cx - w / 2, y0, w, y1 - y0);
        for (let i = 0; i < 50; i++) { const a = rnd(i + s) * 7 + t * (1 + rnd(i + s + 5)), rr = rnd(i + s + 9) * w * 0.42; dot(g, cx + rr * Math.cos(a), (y0 + y1) / 2 + (rnd(i + s + 11) - 0.5) * (y1 - y0) * 0.85, 3.5, rnd(i + s + 13) < 1 - X ? C.cold : C.warm); }
        if (flow) { g.strokeStyle = C.steel; g.lineWidth = 6; g.beginPath(); g.moveTo(cx - w / 2 - W * 0.06, y0 + 14); g.lineTo(cx - w / 2, y0 + 14); g.moveTo(cx + w / 2, y1 - 14); g.lineTo(cx + w / 2 + W * 0.06, y1 - 14); g.stroke();
          for (let i = 0; i < 4; i++) { const q = (rnd(i) + t * 0.5) % 1; dot(g, cx - w / 2 - W * 0.06 + q * W * 0.06, y0 + 14, 3, C.cold); dot(g, cx + w / 2 + q * W * 0.06, y1 - 14, 3, rnd(i + 3) < 1 - X ? C.cold : C.warm); } }
        label(g, ttl, cx, y0 - 16, C.ink, 13); label(g, `X = ${qz(P, nf(X * 100, 3))} %`, cx, y1 + 22, X === Xb ? C.good : C.warm, 14); };
      tank(W * 0.25, Xb, false, `batch, ${nf(P.tau)} s`, 0); tank(W * 0.7, Xc, true, `CSTR, τ = ${nf(P.tau)} s`, 300);
      if (W >= 600) label(g, "the CSTR works at the low outlet concentration, so it converts less", W * 0.5, H * 0.92, C.dim, 12);
    },
    readout: (P) => T`X_{batch} = 1 - e^{-k\tau} = ${qz(P, fmt(1 - Math.exp(-P.k * P.tau), 3))},\quad X_{CSTR} = \frac{k\tau}{1 + k\tau} = ${qz(P, fmt(P.k * P.tau / (1 + P.k * P.tau), 3))}` };
  A.arrhenius = { name: "Temperature, energy barrier and rate", cat: "chem",
    params: [{ k: "T", label: "Temperature T", min: 250, max: 600, step: 5, def: 298, unit: "K" }, { k: "Ea", label: "Activation energy Eₐ", min: 10, max: 120, step: 1, def: 50, unit: "kJ/mol" }],
    draw(g, W, H, t, P) {
      bg(g, W, H); const RT = RG * P.T / 1000, f = Math.exp(-P.Ea / RT), Em = Math.max(P.Ea * 1.5, 8 * RT), x0 = W * 0.08, x1 = W * 0.55, y0 = H * 0.16, y1 = H * 0.8, X = (E) => x0 + (x1 - x0) * E / Em, Y = (p) => y1 - (y1 - y0) * p * 0.95;
      box2(g, x0, y0, x1, y1); const pts = Array.from({ length: 81 }, (_, i) => { const E = Em * i / 80; return [X(E), Y(Math.exp(-E / RT))]; });
      g.strokeStyle = C.ice; g.lineWidth = 2; g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.stroke();
      const tail = pts.filter((p) => p[0] >= X(P.Ea)); if (tail.length) { g.fillStyle = "rgba(255,90,54,.55)"; g.beginPath(); g.moveTo(X(P.Ea), y1); g.lineTo(X(P.Ea), Y(Math.exp(-P.Ea / RT))); tail.forEach((p) => g.lineTo(p[0], p[1])); g.lineTo(x1, y1); g.closePath(); g.fill(); }
      g.strokeStyle = C.hot; g.setLineDash([5, 4]); g.beginPath(); g.moveTo(X(P.Ea), y0); g.lineTo(X(P.Ea), y1); g.stroke(); g.setLineDash([]);
      label(g, "share of molecules at each energy", (x0 + x1) / 2, y0 - 12, C.dim, 12); label(g, `Eₐ = ${nf(P.Ea)} kJ/mol`, X(P.Ea), y1 + 14, C.hot, 12);
      const bx = W * 0.62, by = H * 0.14, bw = W * 0.34, bh = H * 0.4; box2(g, bx, by, bx + bw, by + bh);
      for (let i = 0; i < 120; i++) { const hot = i < Math.max(f > 1e-9 ? 1 : 0, Math.round(120 * f)), [x, y] = wander(i, t, 20, bx + 5, by + 5, bw - 10, bh - 10, 20 * Math.sqrt(P.T / 298)); dot(g, x, y, hot ? 4 : 2.2, hot ? C.hot : "rgba(127,231,255,.6)"); }
      const k298 = Math.exp(-P.Ea / (RG * 298 / 1000)); label(g, `share above Eₐ: e^(−Eₐ/RT) = ${qz(P, nf(f, 3))}`, bx + bw / 2, H * 0.66, C.good, 13);
      label(g, `rate ${qz(P, nf(f / k298, 3))}× the rate at 298 K`, bx + bw / 2, H * 0.8, C.warm, 13);
    },
    readout: (P) => T`\frac{k(T)}{k(298)} = \exp\!\left[\frac{E_a}{R}\left(\frac{1}{298} - \frac{1}{T}\right)\right] = ${qz(P, fmt(Math.exp(P.Ea * 1e3 / RG * (1 / 298 - 1 / P.T)), 3))}` };
  A.bondspring = { name: "A chemical bond: a spring with a breaking point", cat: "chem",
    params: [{ k: "E", label: "Bond energy", min: 150, max: 1000, step: 5, def: 463, unit: "kJ/mol" }, { k: "kb", label: "Spring constant k", min: 200, max: 2000, step: 10, def: 780, unit: "N/m" }, { k: "m", label: "Light atom mass", min: 1, max: 3, step: 0.01, def: 1.008, unit: "u" }],
    draw(g, W, H, t, P) {
      bg(g, W, H); const De = P.E * 1e3 / 6.022e23 / 1.602e-19, mu = P.m * 16 / (P.m + 16), Tp = 2 * Math.PI * Math.sqrt(mu * 1.6605e-27 / P.kb) * 1e15, a = Math.sqrt(P.kb / (2 * De * 1.602e-19)) * 1e-10, re = 0.96;
      const Vm = (r) => De * (1 - Math.exp(-a * (r - re))) ** 2, x0 = W * 0.08, x1 = W * 0.55, y0 = H * 0.14, y1 = H * 0.82, X = (r) => x0 + (x1 - x0) * (r - 0.5) / 2.7, Y = (v) => y1 - (y1 - y0) * Math.min(v, 10) / 10;
      box2(g, x0, y0, x1, y1); g.strokeStyle = C.ice; g.lineWidth = 2.5; g.beginPath(); for (let i = 0; i <= 80; i++) { const r = 0.52 + 2.66 * i / 80; i ? g.lineTo(X(r), Y(Vm(r))) : g.moveTo(X(r), Y(Vm(r))); } g.stroke();
      g.strokeStyle = C.warm; g.setLineDash([5, 4]); g.beginPath(); g.moveTo(x0, Y(De)); g.lineTo(x1, Y(De)); g.stroke(); g.setLineDash([]);
      const En = De * 0.3, amp = Math.acos(1 - Math.sqrt(En / De)) / a, r = re + amp * Math.sin(t * 2 * Math.PI * 0.8 * 8.927 / Tp); dot(g, X(r), Y(Vm(r)), 5, "#fff");
      label(g, "energy (eV) against bond length", (x0 + x1) / 2, y0 - 10, C.dim, 12); label(g, `well depth = ${qz(P, nf(De, 3))} eV per bond`, X(2.2), Y(De) - 14, C.warm, 12);
      const cx = W * 0.78, cy = H * 0.34, d = 46 + 60 * (r - re); dot(g, cx - 24, cy, 16, "#ff4d4d"); g.strokeStyle = C.ice; g.lineWidth = 2; g.beginPath(); for (let i = 0; i <= 20; i++) { const xx = cx - 8 + (d - 8) * i / 20; g.lineTo(xx, cy + (i % 2 ? 6 : -6) * (i > 1 && i < 19 ? 1 : 0)); } g.stroke(); dot(g, cx - 24 + d + 10, cy, 9, "#f2f4f7");
      label(g, `period T = ${qz(P, nf(Tp, 3))} fs`, cx, H * 0.62, C.good, 13); label(g, `μ = ${nf(mu, 3)} u`, cx, H * 0.74, C.dim, 12);
    },
    readout: (P) => { const mu = P.m * 16 / (P.m + 16); return T`E = \frac{${fmt(P.E * 1e3)}}{N_A} = ${qz(P, fmt(P.E * 1e3 / 6.022e23 / 1.602e-19, 3))}\ \mathrm{eV},\quad T = 2\pi\sqrt{\mu/k} = ${qz(P, fmt(2 * Math.PI * Math.sqrt(mu * 1.6605e-27 / P.kb) * 1e15, 3))}\ \mathrm{fs}`; } };
  // the drawing kit, for the problems' own figures and live views (probviz.js)
  FS.animKit = { C, bg, arrow, label, graph, frame, lut, heat, fmt, nf, qz, rnd, texT, T, betaOf, nuPM, machFromNu, areaRatio, machFromArea, buckleFE };
  // every animation draws its labels last, framed and clear of each other
  for (const an of Object.values(A)) { if (an.fem) continue; const draw = an.draw; an.draw = (g, W, H, t, P) => frame(draw, g, W, H, t, P); }
  FS.LESSON_ANIMS = A;
  FS.animDefaults = (type) => { const a = A[type]; const o = {}; if (a) a.params.forEach((p) => { o[p.k] = p.def; }); return o; };

  /* ------------------------------------------------------------ built-in lessons */
  const L = [];
  const st = (title, text, anim, extra) => Object.assign({ title, text, anim }, extra || {});
  const an = (type, params, slider) => ({ type, params: Object.assign(FS.animDefaults(type), params || {}), slider: slider || null });
  L.push({ id: "L-continuity", cat: "flow", level: "hs", title: "Continuity and Bernoulli", summary: "Why fluid speeds up in a narrow pipe, and why fast fluid has low pressure.",
    steps: [
      st("Fluid can't pile up", "Water is practically incompressible. Every second, the same volume must pass every cross-section of a pipe. Watch the tracers: where the pipe narrows, they have to hurry.", an("pipe", {}, "d2")),
      st("Continuity", "The volume flow rate $Q = A v$ is the same everywhere along the pipe.", an("pipe", {}, "v1"), { formula: { tex: T`A_1 v_1 = A_2 v_2 \quad\Rightarrow\quad v_2 = v_1\left(\frac{d_1}{d_2}\right)^2`, vars: [[T`A_1, A_2`, "cross-section areas", T`\mathrm{m^2}`], [T`v_1, v_2`, "mean speeds", T`\mathrm{m/s}`], [T`d_1, d_2`, "pipe diameters", T`\mathrm{m}`]] } }),
      st("Faster means lower pressure", "Speeding up takes a push, so the pressure must fall where the fluid is fast. The water columns show the pressure along a Venturi tube: lowest at the throat.", an("venturi", {}, "ratio")),
      st("Bernoulli's equation", "Along a streamline in steady flow without losses, pressure plus kinetic energy per volume stays constant.", an("venturi", {}, "v1"), { formula: { tex: T`p + \tfrac12\rho v^2 = \text{constant}`, vars: [["p", "static pressure", T`\mathrm{Pa}`], [T`\rho`, "density", T`\mathrm{kg/m^3}`], ["v", "flow speed", T`\mathrm{m/s}`]] } }),
      st("Quick check", "If the diameter halves, what happens to the speed?", an("pipe", { d1: 2, d2: 1 }), { check: { q: T`A pipe narrows from $d_1 = 2\ \mathrm{cm}$ to $d_2 = 1\ \mathrm{cm}$ with $v_1 = 0.5\ \mathrm{m/s}$. Find $v_2$ in m/s.`, answer: 2, unit: "m/s", tol: 0.03 } }),
      { title: "Solution", solution: { problem: "f-hs-tapstream" } }] });
  L.push({ id: "L-vortex", cat: "flow", level: "hs", title: "Vortex shedding", summary: "Why wind makes poles hum and cables sing.",
    steps: [
      st("A wake that swings", "Behind a round body the flow can't follow the back surface. It separates and rolls up into vortices that peel off from alternate sides: a von Kármán vortex street.", an("vortex", {}, "U")),
      st("Bigger or faster?", "Faster wind sheds vortices more often; a fatter cylinder sheds them less often. Try both sliders.", an("vortex", {}, "D")),
      st("The Strouhal number", "For a cylinder over a huge range of speeds, the shedding frequency follows a simple rule.", an("vortex"), { formula: { tex: T`\mathrm{St} = \frac{f D}{U} \approx 0.2`, vars: [[T`\mathrm{St}`, "Strouhal number", ""], ["f", "shedding frequency", T`\mathrm{Hz}`], ["D", "diameter", T`\mathrm{m}`], ["U", "flow speed", T`\mathrm{m/s}`]] } }),
      st("When it matters", "If $f$ matches a natural frequency of the structure, the vibration grows. Chimneys get spiral strakes and cables get dampers to break this up.", an("vortex", { U: 15, D: 0.05 })),
      { title: "Solution", solution: { problem: "f-hs-island" } }] });
  L.push({ id: "L-heat", cat: "flow", level: "hs", title: "Conduction and convection", summary: "How heat moves through solids and how fluids carry it.",
    steps: [
      st("Conduction", "In a solid, heat flows from hot to cold by atoms passing on their vibrations. The colour shows temperature; the dots show heat flowing.", an("conduction", {}, "k")),
      st("Fourier's law", "More conductivity, more area or more temperature difference means more heat; a longer path means less.", an("conduction", {}, "L"), { formula: { tex: T`Q = \frac{k A \Delta T}{L}`, vars: [["Q", "heat flow rate", T`\mathrm{W}`], ["k", "thermal conductivity", T`\mathrm{W/(m\,K)}`], ["A", "cross-section area", T`\mathrm{m^2}`], [T`\Delta T`, "temperature difference", T`\mathrm{K}`], ["L", "length", T`\mathrm{m}`]] } }),
      st("Convection", "Heat a fluid from below and the warm, lighter fluid rises while cool fluid sinks: it rolls over and carries heat much faster than conduction. It only starts above a threshold.", an("convection", {}, "dT"), { formula: { tex: T`\mathrm{Ra} = \frac{g \beta \Delta T L^3}{\nu \alpha} > 1708`, vars: [[T`\mathrm{Ra}`, "Rayleigh number", ""], ["g", "gravity", T`\mathrm{m/s^2}`], [T`\beta`, "expansion coefficient", T`\mathrm{K^{-1}}`], [T`\Delta T`, "temperature difference", T`\mathrm{K}`], ["L", "layer height", T`\mathrm{m}`], [T`\nu`, "kinematic viscosity", T`\mathrm{m^2/s}`], [T`\alpha`, "thermal diffusivity", T`\mathrm{m^2/s}`]] } }),
      st("Boundary layers", "Next to a surface the fluid sticks (no slip). A thin layer of slowed fluid grows along the plate; heat and friction are both decided inside it.", an("boundary", {}, "U")),
      st("Quick check", "Use Fourier's law.", an("conduction", { k: 205, L: 5, dT: 50, A: 4 }), { check: { q: T`Copper ($k = 400$) replaces aluminium ($k = 205$) in the fin above, everything else the same ($Q = 82\ \mathrm{W}$ for aluminium). Find the new $Q$ in W.`, answer: 160, unit: "W", tol: 0.02 } }),
      { title: "Solution", solution: { problem: "f-hs-pot" } }] });
  L.push({ id: "L-vessel", cat: "struct", level: "hs", title: "Pressure vessels and hoop stress", summary: "Why pipes split lengthwise, and why gas tanks are spheres.",
    steps: [
      st("Pressure pushes outward", "Gas or liquid under pressure pushes on every bit of the inside wall. The wall has to hold it in by stretching around the circumference.", an("vessel", {}, "p")),
      st("Cut it in half", "Imagine cutting the pipe along its length. The pressure pushes the half pipe up; only the two cut walls hold it down. Wait for the balance to appear.", an("vesselcut", {}, "p")),
      st("Hoop stress", "Balancing the forces on the half pipe gives the hoop stress.", an("vesselcut", {}, "t"), { formula: { tex: T`2\,\sigma_h\,t\,\ell = p\,(2r)\,\ell \quad\Rightarrow\quad \sigma_h = \frac{p\,r}{t}`, vars: [[T`\sigma_h`, "hoop stress", T`\mathrm{Pa}`], ["p", "internal gauge pressure", T`\mathrm{Pa}`], ["r", "mean radius", T`\mathrm{m}`], ["t", "wall thickness", T`\mathrm{m}`], [T`\ell`, "length of the piece (cancels out)", T`\mathrm{m}`]] } }),
      st("Axial stress is half", "The end caps pull the pipe lengthwise too, but that stress is only half the hoop stress. That's why a frozen water pipe splits along its length.", an("vessel", {}, "r"), { formula: { tex: T`\sigma_a = \frac{p\,r}{2\,t} = \tfrac12\,\sigma_h`, vars: [[T`\sigma_a`, "axial (longitudinal) stress", T`\mathrm{Pa}`]] } }),
      st("Spheres are twice as good", "A sphere is stretched equally in every direction, so its stress is half that of a cylinder with the same radius and wall. Switch the shape to 1.", an("vessel", { sphere: 1 }, "sphere"), { formula: { tex: T`\sigma_\text{sphere} = \frac{p\,r}{2\,t}`, vars: [[T`\sigma_\text{sphere}`, "wall stress in a sphere", T`\mathrm{Pa}`]] } }),
      st("Quick check", "Use the hoop stress formula.", an("vessel", { p: 4, r: 50, t: 2 }), { check: { q: T`A pipe of mean radius $r = 50\ \mathrm{mm}$ and wall $t = 2\ \mathrm{mm}$ holds $p = 4\ \mathrm{MPa}$. Find $\sigma_h$ in MPa.`, answer: 100, unit: "MPa", tol: 0.02 } }),
      { title: "Solution", solution: { problem: "s-hs-tack" } }] });
  L.push({ id: "L-bending", cat: "struct", level: "hs", title: "Bending and combined stress", summary: "Moments, bending stress, and what happens when a load is off-centre.",
    steps: [
      st("Bending", "Load the tip of a cantilever. The top stretches and the bottom squashes. The colour shows the stress: largest at the clamp, where the moment is largest.", an("cantilever", {}, "F")),
      st("The bending moment", "The moment at a section is the load times its lever arm. At the clamp it is $F L$.", an("cantilever", {}, "L"), { formula: { tex: T`M(x) = F\,(L - x), \qquad M_\mathrm{max} = F L`, vars: [["M", "bending moment", T`\mathrm{N\,m}`], ["F", "tip load", T`\mathrm{N}`], ["L", "length", T`\mathrm{m}`], ["x", "distance from the clamp", T`\mathrm{m}`]] } }),
      st("Bending stress", "Stress grows linearly from zero at the middle of the section (the neutral axis) to a maximum at the surfaces. A thicker beam is much stronger.", an("cantilever", {}, "h"), { formula: { tex: T`\sigma = \frac{M\,c}{I}, \qquad I = \frac{b\,h^3}{12}, \quad c = \frac{h}{2}`, vars: [[T`\sigma`, "bending stress at the surface", T`\mathrm{Pa}`], ["c", "distance from the neutral axis to the surface", T`\mathrm{m}`], ["I", "second moment of area", T`\mathrm{m^4}`], ["b", "width", T`\mathrm{m}`], ["h", "depth", T`\mathrm{m}`]] } }),
      st("An off-centre load", "Hang a load to one side of a bar and it is pulled AND bent. The simulation shows the stress along the bar: highest on the load side, lowest on the far side (here it even turns to compression). Move the offset to zero and it becomes a plain, uniform tension.", an("eccentric", {}, "e")),
      st("Superposition", "Stresses from different loads simply add (in the elastic range).", an("eccentric", {}, "F"), { formula: { tex: T`\sigma_\mathrm{max,min} = \frac{F}{A} \pm \frac{(F e)\,c}{I}`, vars: [["F", "load", T`\mathrm{N}`], ["A", "cross-section area", T`\mathrm{m^2}`], ["e", "offset of the load", T`\mathrm{m}`], ["c", "distance to the outer edge", T`\mathrm{m}`], ["I", "second moment of area", T`\mathrm{m^4}`]] } }),
      st("Quick check", "Use the moment formula.", an("cantilever", { F: 500, L: 3 }), { check: { q: T`A $500\ \mathrm{N}$ load hangs at the tip of a $3\ \mathrm{m}$ cantilever. Find the moment at the clamp in N·m.`, answer: 1500, unit: "N·m", tol: 0.02 } }),
      { title: "Solution", solution: { problem: "s-hs-spanner" } }] });
  L.push({ id: "L-mohr", cat: "struct", level: "uni", title: "Stress at a point: Mohr's circle", summary: "Rotating a stress element, principal stresses and maximum shear.",
    steps: [
      st("Stress depends on direction", "The same point carries different normal and shear stresses on planes at different angles. Watch the element rotate: its arrows change continuously.", an("mohr", {}, "txy")),
      st("Mohr's circle", "Every orientation is a point on one circle. Rotating the element by $\\theta$ moves the point by $2\\theta$ around the circle.", an("mohr", {}, "sx"), { formula: { tex: T`C = \frac{\sigma_x + \sigma_y}{2}, \qquad R = \sqrt{\left(\frac{\sigma_x - \sigma_y}{2}\right)^2 + \tau_{xy}^2}`, vars: [["C", "centre of the circle", T`\mathrm{Pa}`], ["R", "radius = maximum in-plane shear stress", T`\mathrm{Pa}`], [T`\sigma_x, \sigma_y`, "normal stresses", T`\mathrm{Pa}`], [T`\tau_{xy}`, "shear stress", T`\mathrm{Pa}`]] } }),
      st("Principal stresses", "Where the circle crosses the axis there is no shear: these are the principal stresses, the largest and smallest normal stresses at the point.", an("mohr", {}, "sy"), { formula: { tex: T`\sigma_{1,2} = C \pm R, \qquad \tan 2\theta_p = \frac{2\tau_{xy}}{\sigma_x - \sigma_y}`, vars: [[T`\sigma_1, \sigma_2`, "principal stresses", T`\mathrm{Pa}`], [T`\theta_p`, "principal angle", T`^\circ`]] } }),
      st("Quick check", "Read the circle.", an("mohr", { sx: 60, sy: 0, txy: 40 }), { check: { q: T`$\sigma_x = 60$, $\sigma_y = 0$, $\tau_{xy} = 40\ \mathrm{MPa}$. Find the maximum in-plane shear stress $R$ in MPa.`, answer: 50, unit: "MPa", tol: 0.02 } }),
      { title: "Solution", solution: { problem: "s-uni-scarf" } }] });
  L.push({ id: "L-buckling", cat: "struct", level: "uni", title: "Buckling of columns", summary: "Why slender columns fail sideways long before they crush.",
    steps: [
      st("Straight, then suddenly not", "Push down on a slender column: here a 5 m steel mast ($I = 1.0\times10^{-6}\ \mathrm{m^4}$) fixed at the base and free at the top. Below the critical load it stays (almost) straight; at the critical load the straight shape is no longer stable and it bows sideways. Raise the load until it buckles.", an("buckling", {}, "P")),
      st("End conditions matter", "How the ends are held changes the buckled shape and the effective length $K L$. A free top (K = 2) is the weakest; both ends clamped (K = 0.5) is 16 times stronger. The mast now carries 21.7 kN and has buckled: hold its top too (move the ends slider) and it is safe again.", an("buckling", { P: 21.7 }, "ends"), { formula: { tex: T`P_\mathrm{cr} = \frac{\pi^2 E I}{(K L)^2}`, vars: [[T`P_\mathrm{cr}`, "critical buckling load", T`\mathrm{N}`], ["E", "Young's modulus", T`\mathrm{Pa}`], ["I", "smallest second moment of area", T`\mathrm{m^4}`], ["K", "effective-length factor", ""], ["L", "column length", T`\mathrm{m}`]] } }),
      { title: "Solution", solution: { problem: "s-uni-ruler" } }] });
  L.push({ id: "L-fields", cat: "mag", level: "hs", title: "Magnetic fields from currents", summary: "Field lines around wires and inside coils.",
    steps: [
      st("Currents make fields", "A current in a straight wire makes circular field lines around it. A compass lines up with them. Reverse the current to reverse the field.", an("wirefield", {}, "I")),
      st("Weaker further out", "The field falls off with distance from the wire.", an("wirefield", {}, "r"), { formula: { tex: T`B = \frac{\mu_0 I}{2\pi r}`, vars: [["B", "magnetic flux density", T`\mathrm{T}`], [T`\mu_0`, T`permeability of free space, $4\pi\times10^{-7}$`, T`\mathrm{T\,m/A}`], ["I", "current", T`\mathrm{A}`], ["r", "distance from the wire", T`\mathrm{m}`]] } }),
      st("Coils concentrate the field", "Wind the wire into a coil and the fields of all the turns add up inside, making a strong, uniform field: a solenoid. It behaves like a bar magnet with N and S ends.", an("solenoid", {}, "I"), { formula: { tex: T`B = \mu_0\,n\,I`, vars: [["n", "turns per metre", T`\mathrm{m^{-1}}`], ["I", "current", T`\mathrm{A}`]] } }),
      st("Add an iron core", "Iron multiplies the field by its relative permeability: this is an electromagnet.", an("solenoid", {}, "mur"), { formula: { tex: T`B = \mu_0\,\mu_r\,n\,I`, vars: [[T`\mu_r`, "relative permeability of the core", ""]] } }),
      st("Quick check", "Use the solenoid formula.", an("solenoid", { n: 2000, I: 1 }), { check: { q: T`An air-cored coil has $n = 2000$ turns per metre and $I = 1\ \mathrm{A}$. Find $B$ in mT ($\mu_0 = 4\pi\times10^{-7}$).`, answer: 2.513, unit: "mT", tol: 0.02 } }),
      { title: "Solution", solution: { problem: "m-hs-mri" } }] });
  L.push({ id: "L-motor", cat: "mag", level: "uni", title: "Motors and generators", summary: "Forces on currents make motors turn; moving magnets make voltages.",
    steps: [
      st("Force on a current", "A current crossing a magnetic field feels a force at right angles to both. On a loop, the two sides are pushed opposite ways: a torque.", an("motorloop", {}, "I"), { formula: { tex: T`F = B I L`, vars: [["F", "force on a wire", T`\mathrm{N}`], ["B", "field", T`\mathrm{T}`], ["I", "current", T`\mathrm{A}`], ["L", "wire length in the field", T`\mathrm{m}`]] } }),
      st("Torque on a loop", "The torque is largest when the loop's plane is along the field and zero when it faces the field. The graph tracks it as the loop turns.", an("motorloop", {}, "B"), { formula: { tex: T`\tau = N B I A \sin\theta`, vars: [[T`\tau`, "torque", T`\mathrm{N\,m}`], ["N", "turns", ""], ["A", "loop area", T`\mathrm{m^2}`], [T`\theta`, "angle between the loop normal and the field", T`^\circ`]] } }),
      st("Run it backwards: a generator", "Move a magnet in and out of a coil. The changing flux induces a voltage: the faster the change, the bigger the voltage.", an("induction", {}, "speed"), { formula: { tex: T`\mathcal{E} = -N\frac{d\Phi}{dt}, \qquad \Phi = B A`, vars: [[T`\mathcal{E}`, "induced voltage", T`\mathrm{V}`], [T`\Phi`, "magnetic flux through one turn", T`\mathrm{Wb}`]] } }),
      { title: "Solution", solution: { problem: "m-uni-meter" } }] });
  L.push({ id: "L-mach", cat: "gas", level: "hs", title: "The sound barrier and the Mach cone", summary: "What happens when you fly faster than sound.",
    steps: [
      st("Sound spreads in circles", "A moving source sends out sound waves that spread at the speed of sound. Below Mach 1 the waves run ahead of the source.", an("machcone", { M: 0.6 }, "M")),
      st("Mach 1", "At the speed of sound the waves pile up into a wall in front of the source: the 'sound barrier'.", an("machcone", { M: 1 }, "M"), { formula: { tex: T`M = \frac{V}{a}, \qquad a = \sqrt{\gamma R T}`, vars: [["M", "Mach number", ""], ["V", "speed of the source", T`\mathrm{m/s}`], ["a", "speed of sound", T`\mathrm{m/s}`], [T`\gamma`, "ratio of specific heats, 1.4 for air", ""], ["R", "gas constant of air, 287", T`\mathrm{J/(kg\,K)}`], ["T", "absolute temperature", T`\mathrm{K}`]] } }),
      st("The Mach cone", "Above Mach 1 the source outruns its sound. The waves form a cone that sweeps along the ground as a sonic boom.", an("machcone", { M: 2 }, "M"), { formula: { tex: T`\sin\mu = \frac{1}{M}`, vars: [[T`\mu`, "Mach angle (half-angle of the cone)", T`^\circ`]] } }),
      st("Quick check", "Use the Mach angle.", an("machcone", { M: 1.5 }), { check: { q: T`Find the Mach angle $\mu$ in degrees at $M = 1.5$.`, answer: 41.81, unit: "°", tol: 0.02 } }),
      { title: "Solution", solution: { problem: "g-hs-concorde" } }] });
  L.push({ id: "L-shocks", cat: "gas", level: "uni", title: "Oblique shock waves", summary: "How supersonic flow turns a corner: suddenly, through a shock.",
    steps: [
      st("Turning supersonic flow", "Supersonic flow can't 'see' a wedge coming. It turns abruptly through a straight oblique shock that starts at the tip.", an("oblique", {}, "th")),
      st("Shock angle", "For each Mach number and wedge angle there is a shock angle $\\beta$, from the $\\theta$–$\\beta$–$M$ relation. Faster flow gives a shock that leans back more.", an("oblique", {}, "M"), { formula: { tex: T`\tan\theta = 2\cot\beta\,\frac{M_1^2\sin^2\beta - 1}{M_1^2(\gamma + \cos 2\beta) + 2}`, vars: [[T`\theta`, "wedge (deflection) angle", T`^\circ`], [T`\beta`, "shock angle", T`^\circ`], [T`M_1`, "upstream Mach number", ""], [T`\gamma`, "ratio of specific heats", ""]] } }),
      st("Pressure jump", "Only the velocity component normal to the shock is slowed, so the normal-shock relations apply to $M_1\\sin\\beta$.", an("oblique"), { formula: { tex: T`\frac{p_2}{p_1} = 1 + \frac{2\gamma}{\gamma+1}\left(M_1^2\sin^2\beta - 1\right)`, vars: [[T`p_1, p_2`, "pressure before and after the shock", T`\mathrm{Pa}`]] } }),
      st("Too steep: detached shock", "Beyond a maximum angle no attached shock exists: a curved bow shock stands in front of the body instead.", an("oblique", { M: 2, th: 30 }, "th")),
      { title: "Solution", solution: { problem: "g-uni-diamond" } }] });
  L.push({ id: "L-nozzle", cat: "gas", level: "uni", title: "Expansions and nozzles", summary: "Accelerating supersonic flow: expansion fans and rocket nozzles.",
    steps: [
      st("Expansion fans", "Turn supersonic flow away from itself and it speeds up through a fan of weak waves, smoothly and without loss.", an("expansion", {}, "th"), { formula: { tex: T`\nu(M_2) = \nu(M_1) + \Delta\theta`, vars: [[T`\nu`, "Prandtl–Meyer function", T`^\circ`], [T`\Delta\theta`, "turning angle", T`^\circ`]] } }),
      st("Getting past Mach 1", "Subsonic flow speeds up in a narrowing duct, but supersonic flow speeds up in a widening one. A rocket nozzle narrows to a throat (Mach 1) and then widens.", an("nozzle", {}, "Me")),
      st("Area–Mach relation", "The area ratio fixes the exit Mach number.", an("nozzle", {}, "Me"), { formula: { tex: T`\frac{A}{A^*} = \frac{1}{M}\left[\frac{2}{\gamma+1}\left(1 + \frac{\gamma-1}{2}M^2\right)\right]^{\frac{\gamma+1}{2(\gamma-1)}}`, vars: [["A", "local area", T`\mathrm{m^2}`], [T`A^*`, "throat area", T`\mathrm{m^2}`], ["M", "local Mach number", ""], [T`\gamma`, "ratio of specific heats", ""]] } }),
      { title: "Solution", solution: { problem: "g-uni-scuba" } }] });
  L.push({ id: "L-motion", cat: "mech", level: "hs", title: "Forces, motion and collisions", summary: "Newton's second law on a ramp, and what is kept when things collide.",
    steps: [
      st("Forces on a slope", "A crate on a ramp feels three forces: its weight straight down, the ramp pushing back at right angles to the surface, and friction along the surface. Tilt the ramp and watch the arrows change.", an("ramp", {}, "th")),
      st("Newton's second law", "Only the part of the weight along the slope pulls the crate down; friction takes some of it back. The net force sets the acceleration. Make the ramp rough enough and the crate won't move at all.", an("ramp", {}, "mu"), { formula: { tex: T`m a = m g\sin\theta - \mu m g\cos\theta \;\Rightarrow\; a = g(\sin\theta - \mu\cos\theta)`, vars: [["a", "acceleration down the slope", T`\mathrm{m/s^2}`], [T`\theta`, "ramp angle", T`^\circ`], [T`\mu`, "friction coefficient", ""], ["g", "gravitational acceleration", T`\mathrm{m/s^2}`]] } }),
      st("Collisions", "Two gliders float on an air track with almost no friction. Glider 1 hits glider 2. Try a heavy glider hitting a light one, and the other way round.", an("gliders", {}, "m2")),
      st("Momentum is conserved", "During the collision the gliders push on each other equally and oppositely, so the total momentum never changes. Kinetic energy is only kept if the collision is perfectly bouncy (e = 1).", an("gliders", {}, "e"), { formula: { tex: T`m_1 u_1 + m_2 u_2 = m_1 v_1 + m_2 v_2`, vars: [[T`m_1, m_2`, "masses", T`\mathrm{kg}`], [T`u_1, u_2`, "velocities before", T`\mathrm{m/s}`], [T`v_1, v_2`, "velocities after", T`\mathrm{m/s}`]] } }),
      st("Quick check", "Use momentum: the gliders stick together (e = 0).", an("gliders", { m1: 2, m2: 1, u1: 3, e: 0 }), { check: { q: T`A $2\ \mathrm{kg}$ glider at $3\ \mathrm{m/s}$ hits a resting $1\ \mathrm{kg}$ glider and they stick together. Find their speed in m/s.`, answer: 2, unit: "m/s", tol: 0.02 } }),
      { title: "Solution", solution: { problem: "d-hs-bowling" } }] });
  L.push({ id: "L-statics", cat: "statics", level: "hs", title: "Balance: forces and moments", summary: "Why a mobile hangs level, and how forces at a joint close a triangle.",
    steps: [
      st("Turning effect", "A hanging mobile is a beam on a string. Each toy tries to turn the beam: a heavier toy, or one further out, turns it harder. Change the right-hand toy and watch it tip.", an("mobile", {}, "W2")),
      st("Moments balance", "The beam hangs level when the turning effects (moments) on both sides are equal. Slide the right toy in and out to find the balance point.", an("mobile", { W2: 3, d2: 30 }, "d2"), { formula: { tex: T`W_1 d_1 = W_2 d_2`, vars: [["W", "weight of a toy", T`\mathrm{N}`], ["d", "distance of the toy from the pivot", T`\mathrm{m}`]] } }),
      st("Forces at a point", "A climbing anchor shares the load between two bolts. The two ropes and the load all meet at one point, and since that point stays still, the three forces must cancel.", an("anchor", {}, "a1")),
      st("The triangle of forces", "Draw the three forces tip to tail: if they balance, they close a triangle. Spread the legs wide and each leg carries more than the whole load. That's why climbers keep the angle between the legs small.", an("anchor", { a1: 60, a2: 60 }, "a2"), { formula: { tex: T`\vec T_1 + \vec T_2 + \vec W = 0 \;\Rightarrow\; T_1 = \frac{W\sin\alpha_2}{\sin(\alpha_1 + \alpha_2)}`, vars: [[T`T_1, T_2`, "tensions in the legs", T`\mathrm{kN}`], [T`\alpha_1, \alpha_2`, "angles of the legs from vertical", T`^\circ`], ["W", "load", T`\mathrm{kN}`]] } }),
      st("Quick check", "Balance the moments.", an("mobile", { W1: 2, d1: 30, W2: 3, d2: 20 }), { check: { q: T`A $2\ \mathrm{N}$ toy hangs $30\ \mathrm{cm}$ left of the pivot. How far right must a $3\ \mathrm{N}$ toy hang for balance, in cm?`, answer: 20, unit: "cm", tol: 0.02 } }),
      { title: "Solution", solution: { problem: "t-hs-rooftruss" } }] });
  L.push({ id: "L-thermo", cat: "thermo", level: "hs", title: "Gases, heat and engines", summary: "What pressure really is, and why no engine can turn all its heat into work.",
    steps: [
      st("A gas is moving molecules", "The molecules of a gas fly about and bounce off the walls. Each bounce is a tiny push; billions of them make the pressure. Heat the gas and watch them speed up.", an("molecules", {}, "T")),
      st("Pressure and temperature", "Faster molecules hit harder and more often. In a sealed, rigid container the pressure goes up in proportion to the absolute temperature (in kelvin, never °C).", an("molecules", {}, "T"), { formula: { tex: T`\frac{p_1}{T_1} = \frac{p_2}{T_2}`, vars: [["p", "absolute pressure", T`\mathrm{Pa}`], ["T", "absolute temperature", T`\mathrm{K}`]] } }),
      st("Squeeze it", "Push the piston in: the same molecules have less room, so they hit the walls more often. Together these rules make the ideal gas law.", an("molecules", {}, "V"), { formula: { tex: T`p V = n R T`, vars: [["V", "volume", T`\mathrm{m^3}`], ["n", "amount of gas", T`\mathrm{mol}`], ["R", "gas constant, 8.314", T`\mathrm{J/(mol\,K)}`]] } }),
      st("Heat engines", "An engine takes heat from something hot, turns part of it into work, and must dump the rest into something cold. Even a perfect engine can't beat the Carnot limit, which only depends on the two temperatures.", an("engine", {}, "Tc"), { formula: { tex: T`\eta = \frac{W}{Q_H} \le 1 - \frac{T_C}{T_H}`, vars: [[T`\eta`, "efficiency", ""], [T`Q_H`, "heat taken in", T`\mathrm{J}`], [T`T_H, T_C`, "hot and cold absolute temperatures", T`\mathrm{K}`]] } }),
      st("Quick check", "Use kelvin.", an("molecules", { T: 300, V: 1 }), { check: { q: T`A sealed can of air at $300\ \mathrm{K}$ and $100\ \mathrm{kPa}$ is heated to $450\ \mathrm{K}$. Find the new pressure in kPa.`, answer: 150, unit: "kPa", tol: 0.02 } }),
      { title: "Solution", solution: { problem: "th-hs-tyre" } }] });
  L.push({ id: "L-rx-rates", cat: "chem", level: "hs", title: "How fast reactions go", summary: "Why reactions need collisions, why a first-order reaction fades by halves, and why heat speeds everything up.",
    steps: [
      st("Reactions need collisions", "Molecules react only when they meet. Put more of either one in the beaker and they meet more often, so the reaction runs faster.", an("collide", {}, "A"), { formula: { tex: T`r = k[A][B]`, vars: [["r", "reaction rate", T`\mathrm{mol/(L\,s)}`], ["k", "rate constant", T`\mathrm{L/(mol\,s)}`], ["[A], [B]", "concentrations", T`\mathrm{mol/L}`]] } }),
      st("Falling apart by itself", "Some molecules break down alone. Each one has the same small chance per second, so the same fraction goes every second: the amount halves again and again.", an("decay", {}, "k"), { formula: { tex: T`[A] = [A]_0\,e^{-kt},\qquad t_{1/2} = \frac{\ln 2}{k}`, vars: [["k", "rate constant", T`\mathrm{s^{-1}}`], [T`t_{1/2}`, "half-life", T`\mathrm{s}`]] } }),
      st("Heat speeds it up", "Only molecules with more energy than the barrier Eₐ react. Warm the mixture a little and the share above the barrier grows a lot: that is why food lasts longer in the fridge.", an("arrhenius", {}, "T"), { formula: { tex: T`k = A\,e^{-E_a/(RT)}`, vars: [[T`E_a`, "activation energy", T`\mathrm{J/mol}`], ["R", "gas constant, 8.314", T`\mathrm{J/(mol\,K)}`], ["T", "absolute temperature", T`\mathrm{K}`]] } }),
      st("Quick check", "Use the half-life.", an("decay", { k: 2 }), { check: { q: T`A dye has $k = 2.0\times10^{-3}\ \mathrm{s^{-1}}$. What is its half-life, in seconds?`, answer: 346.6, unit: "s", tol: 0.02 } }),
      { title: "Solution", solution: { problem: "rx-hs-fade" } }] });
  L.push({ id: "L-rx-equil", cat: "chem", level: "hs", title: "Reversible reactions and equilibrium", summary: "When the backward reaction catches up with the forward one, the mixture stops changing.",
    steps: [
      st("Both ways at once", "In a reversible reaction A turns into B and B turns back into A. At the start there is only A, so only the forward reaction runs.", an("equil", {}, "kf")),
      st("The rates meet", "As B builds up, the backward reaction speeds up and the forward one slows down. When the two rates are equal the amounts stop changing, though molecules keep flipping.", an("equil", {}, "kr"), { formula: { tex: T`k_f[A]_{eq} = k_r[B]_{eq}\;\Rightarrow\; K = \frac{[B]_{eq}}{[A]_{eq}} = \frac{k_f}{k_r}`, vars: [["K", "equilibrium constant", ""], [T`k_f, k_r`, "forward and backward rate constants", T`\mathrm{s^{-1}}`]] } }),
      st("Quick check", "Find K.", an("equil", { kf: 0.04, kr: 0.01 }), { check: { q: T`$k_f = 0.04\ \mathrm{s^{-1}}$ and $k_r = 0.01\ \mathrm{s^{-1}}$. What is the equilibrium constant $K$?`, answer: 4, unit: "", tol: 0.02 } }),
      { title: "Solution", solution: { problem: "rx-hs-equilibrium" } }] });
  L.push({ id: "L-rx-reactors", cat: "chem", level: "uni", title: "Chemical reactors: batch and CSTR", summary: "The two ideal reactors, how long a batch takes, and how big a stirred flow tank must be.",
    steps: [
      st("Second-order batch", "In a closed, stirred batch tank everything starts together and reacts as time goes on. For A + B with equal starting amounts, 1/C grows in a straight line with time.", an("collide", {}, "k"), { formula: { tex: T`\frac{1}{C} = \frac{1}{C_0} + k t\;\Rightarrow\; t = \frac{X}{k C_0 (1 - X)}`, vars: [["C", "concentration of each reactant", T`\mathrm{mol/L}`], ["X", "conversion", ""], ["k", "rate constant", T`\mathrm{L/(mol\,s)}`]] } }),
      st("Batch against flow", "A continuous stirred tank (CSTR) is fed and drained all the time. Being well mixed, its whole contents sit at the outlet concentration, where the reaction is slowest.", an("reactor", {}, "tau"), { formula: { tex: T`X_{CSTR} = \frac{k\tau}{1 + k\tau},\qquad \tau = \frac{V}{q}`, vars: [[T`\tau`, "residence time", T`\mathrm{s}`], ["V", "tank volume", T`\mathrm{L}`], ["q", "flow rate", T`\mathrm{L/s}`]] } }),
      st("Sizing the tank", "Turn it round: for the conversion you want, the residence time is X/(k(1 − X)), and the volume is that time multiplied by the flow.", an("reactor", { k: 0.02, tau: 200 }, "k"), { formula: { tex: T`V = \frac{q X}{k (1 - X)}`, vars: [["V", "volume needed", T`\mathrm{L}`]] } }),
      st("Quick check", "First order, in a CSTR.", an("reactor", { k: 0.02, tau: 200 }), { check: { q: T`A CSTR has $k = 0.02\ \mathrm{s^{-1}}$ and $\tau = 200\ \mathrm{s}$. What conversion does it reach, in %?`, answer: 80, unit: "%", tol: 0.02 } }),
      { title: "Solution", solution: { problem: "rx-uni-cstr" } }] });
  L.push({ id: "L-rx-arrhenius", cat: "chem", level: "uni", title: "Activation energy and the Arrhenius law", summary: "Measuring the energy barrier from rate constants at two temperatures.",
    steps: [
      st("The Boltzmann tail", "At temperature T the molecules' energies spread out with a long tail. The share with more than Eₐ is about e^(−Eₐ/RT): tiny, and very sensitive to T.", an("arrhenius", {}, "T"), { formula: { tex: T`f = e^{-E_a/(RT)}`, vars: [["f", "share above the barrier", ""]] } }),
      st("Two temperatures, one barrier", "Measure k at two temperatures. Plotting ln k against 1/T gives a straight line of slope −Eₐ/R, so two points are enough.", an("arrhenius", { Ea: 41 }, "Ea"), { formula: { tex: T`\ln\frac{k_2}{k_1} = \frac{E_a}{R}\left(\frac{1}{T_1} - \frac{1}{T_2}\right)`, vars: [[T`k_1, k_2`, "rate constants at the two temperatures", ""], [T`T_1, T_2`, "absolute temperatures", T`\mathrm{K}`]] } }),
      st("Quick check", "The rule of thumb.", an("arrhenius", { T: 308, Ea: 53 }), { check: { q: T`A reaction has $E_a = 53\ \mathrm{kJ/mol}$. How many times faster is it at $308\ \mathrm{K}$ than at $298\ \mathrm{K}$?`, answer: 2.0, unit: "", tol: 0.03 } }),
      { title: "Solution", solution: { problem: "rx-uni-arrhenius" } }] });
  L.push({ id: "L-mb-bonds", cat: "chem", level: "hs", title: "Chemical bonds and energy", summary: "What a bond is, how much energy one holds, and where the heat of burning comes from.",
    steps: [
      st("A bond is a spring", "Two bonded atoms sit at their favourite distance. Push them together or pull them apart and the energy rises, like a spring.", an("bondspring", {}, "kb")),
      st("Pull hard enough and it breaks", "Unlike a spring, a bond has a top: give it more than the well depth and the atoms fly apart. Bond energies are given per mole; divide by Avogadro's number for one bond.", an("bondspring", {}, "E"), { formula: { tex: T`E_{\text{one}} = \frac{E_m}{N_A}`, vars: [[T`E_m`, "bond energy per mole", T`\mathrm{J/mol}`], [T`N_A`, "Avogadro constant, 6.022×10²³", T`\mathrm{mol^{-1}}`]] } }),
      st("Where the heat comes from", "Burning breaks some bonds (energy in) and makes stronger ones (energy out). The difference is the heat released.", an("bondspring", { E: 463 }, "E"), { formula: { tex: T`Q = \sum E_{\text{made}} - \sum E_{\text{broken}}`, vars: [["Q", "energy released", T`\mathrm{kJ/mol}`]] } }),
      st("Quick check", "Per bond, in eV.", an("bondspring", { E: 436 }), { check: { q: T`The H–H bond energy is $436\ \mathrm{kJ/mol}$. How much is that for one bond, in eV? ($1\ \mathrm{eV} = 1.602\times10^{-19}\ \mathrm{J}$)`, answer: 4.52, unit: "eV", tol: 0.02 } }),
      { title: "Solution", solution: { problem: "mb-hs-burn" } }] });
  L.push({ id: "L-mb-md", cat: "chem", level: "uni", title: "Molecular simulation: vibrations and barriers", summary: "How fast bonds vibrate, why the time step is a femtosecond, and how often a molecule gets over a barrier.",
    steps: [
      st("Bonds vibrate", "A bond vibrates like two masses on a spring. The light atom does most of the moving; the reduced mass μ says how heavy the pair behaves.", an("bondspring", {}, "m"), { formula: { tex: T`T = 2\pi\sqrt{\frac{\mu}{k}},\qquad \mu = \frac{m_1 m_2}{m_1 + m_2}`, vars: [["T", "vibration period", T`\mathrm{s}`], [T`\mu`, "reduced mass", T`\mathrm{kg}`], ["k", "bond spring constant", T`\mathrm{N/m}`]] } }),
      st("Why the time step is tiny", "A simulation must take about 20 steps per vibration to follow it, so with O–H bonds vibrating every 9 fs the time step is a fraction of a femtosecond.", an("bondspring", { kb: 780 }, "kb")),
      st("Waiting for a reaction", "A molecule gets over a barrier only when a collision gives it enough energy. At high temperature the share above Eₐ is large enough to see reactions within picoseconds.", an("arrhenius", { T: 600, Ea: 100 }, "T"), { formula: { tex: T`k = A\,e^{-E_a/(RT)},\qquad t_{1/2} = \frac{\ln 2}{k}`, vars: [["A", "attempt frequency", T`\mathrm{s^{-1}}`]] } }),
      st("Quick check", "Swap H for deuterium.", an("bondspring", { m: 2.014 }), { check: { q: T`An O–H bond vibrates every $8.93\ \mathrm{fs}$. Replace H ($1.008\ \mathrm{u}$) with deuterium ($2.014\ \mathrm{u}$), same spring: what is the new period, in fs? ($m_O = 16.0\ \mathrm{u}$)`, answer: 12.26, unit: "fs", tol: 0.02 } }),
      { title: "Solution", solution: { problem: "mb-uni-vib" } }] });
  FS.LESSONS = L;
  FS.LESSON_CATS = [["flow", "Flow & heat"], ["struct", "Structures"], ["mag", "Magnets"], ["gas", "Supersonic"], ["mech", "Mechanics & dynamics"], ["statics", "Statics & trusses"], ["thermo", "Thermodynamics"], ["chem", "Chemistry"]];
  FS.newLesson = () => ({ id: "my-" + Date.now().toString(36), mine: true, cat: "struct", level: "hs", title: "My lesson", summary: "",
    steps: [{ title: "Introduction", text: "Write your explanation here. Use $\\sigma = F/A$ for inline math or $$\\sigma_h = \\frac{p r}{t}$$ on its own line.", anim: { type: "vessel", params: FS.animDefaults("vessel"), slider: "p" } },
      { title: "Solution", solution: { title: "", story: "", given: [], ask: "", unit: "", answer: 1, tol: 0.02, formulas: [], steps: [], result: "", explain: "" } }] });
})(FS);
if (typeof module !== "undefined") module.exports = FS;
