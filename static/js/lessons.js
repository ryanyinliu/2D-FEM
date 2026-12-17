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
  const graph = (g, x, y, w, h, f, t0, t1, cur, col, title) => {   // a small live plot: f(s) for s in [t0, t1]
    const draw = (x, y) => {
      g.fillStyle = "rgba(5,9,18,.82)"; g.fillRect(x, y, w, h);
      g.strokeStyle = "rgba(255,255,255,.25)"; g.lineWidth = 1; g.strokeRect(x, y, w, h); g.beginPath(); g.moveTo(x, y + h / 2); g.lineTo(x + w, y + h / 2); g.stroke();
      g.strokeStyle = col; g.lineWidth = 2; g.beginPath(); for (let i = 0; i <= 80; i++) { const s = t0 + (t1 - t0) * i / 80, v = f(s); const Y = y + h / 2 - v * h * 0.45; if (i) g.lineTo(x + w * i / 80, Y); else g.moveTo(x, Y); } g.stroke();
      if (cur != null) { const v = f(cur), X = x + w * (cur - t0) / (t1 - t0); g.fillStyle = "#fff"; g.beginPath(); g.arc(X, y + h / 2 - v * h * 0.45, 4, 0, 7); g.fill(); }
      if (title) { g.fillStyle = C.dim; g.font = "600 11px system-ui"; g.textAlign = "left"; g.textBaseline = "bottom"; g.fillText(title, x, y - 4); }   // above the box, clear of the curve
    };
    if (GQ) GQ.push({ x, y, w, h, draw, title, m: g.getTransform() }); else draw(x, y);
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
      arrow(g, x0 + 10, cy - R(x0) - 22, x0 + 10 + 40 * P.v1 / vmax + 14, cy - R(x0) - 22, C.ice, 2); label(g, "v₁", x0 + 10, cy - R(x0) - 38, C.ice, 13, "left");
      const v2 = P.v1 * (P.d1 / P.d2) ** 2; arrow(g, x2 + 20, cy - R(x3) - 22, x2 + 20 + 60 * v2 / vmax + 14, cy - R(x3) - 22, C.warm, 2.5); label(g, "v₂", x2 + 20, cy - R(x3) - 38, C.warm, 13, "left");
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
      label(g, "faster → lower pressure", xm, cy + s + 22, C.dim, 12);
    },
    readout: (P) => { const v2 = P.v1 * P.ratio; return T`p_1 - p_2 = \tfrac12\rho\left(v_2^2 - v_1^2\right) = \tfrac12(1000)\left(${fmt(v2)}^2 - ${fmt(P.v1)}^2\right) = ${fmt(500 * (v2 * v2 - P.v1 * P.v1))}\ \mathrm{Pa}`; } };
  A.vortex = { name: "Vortex street behind a cylinder", cat: "flow",
    params: [{ k: "U", label: "Flow speed U", min: 1, max: 20, step: 0.5, def: 10, unit: "m/s" }, { k: "D", label: "Diameter D", min: 0.02, max: 0.3, step: 0.01, def: 0.1, unit: "m" }],
    draw(g, W, H, t, P) {
      bg(g, W, H); const cy = H / 2, r = Math.min(H * 0.1, 12 + P.D * 120), cx = W * 0.2, speed = 30 + P.U * 6, f = 0.2 * P.U / P.D, fv = Math.min(3, 0.15 + f / 60);   // visual frequency
      for (let i = 0; i < 14; i++) { const y = cy + (i - 6.5) * H * 0.07; g.strokeStyle = "rgba(127,231,255,.12)"; g.lineWidth = 1; g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
      const n = 16, period = 1 / fv;
      for (let k = 0; k < n; k++) {
        const age = ((t % period) + k * period / 2); const x = cx + r + age * speed; if (x > W + 40) continue;
        const up = (Math.floor(t / (period / 2)) - k) % 2 === 0, y = cy + (up ? -1 : 1) * r * 0.7 * (1 + age * 0.1), rr = r * (0.5 + age * 0.25), rot = (up ? 1 : -1) * t * 4;
        g.strokeStyle = up ? C.hot : C.cold; g.lineWidth = 2; g.globalAlpha = Math.max(0.15, 1 - age * 0.12); g.beginPath();
        for (let a = 0; a < 4 * Math.PI; a += 0.15) { const q = rr * a / (4 * Math.PI); g.lineTo(x + q * Math.cos(a + rot), y + q * Math.sin(a + rot)); } g.stroke(); g.globalAlpha = 1;
      }
      g.fillStyle = "#cfd8e3"; g.beginPath(); g.arc(cx, cy, r, 0, 7); g.fill(); arrow(g, 14, cy, cx - r - 10, cy, C.ice, 2.5); label(g, "U", 22, cy - 14, C.ice, 13);
      label(g, `${fmt(f)} vortex pairs per second`.replace(/\\times10\^\{(-?\d+)\}/, "e$1"), W - 12, 18, C.dim, 12, "right");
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
      arrow(g, W / 2 - 40, cy + h + 26, W / 2 + 40, cy + h + 26, C.warm, 3); label(g, `Q = ${Q.toFixed(1)} W`, W / 2, cy + h + 46, C.warm, 13);
      g.strokeStyle = "rgba(255,255,255,.35)"; g.beginPath(); g.moveTo(x0, cy - h - 30); g.lineTo(x1, cy - h - 30); g.stroke(); label(g, "L", W / 2, cy - h - 40, C.dim, 12);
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
      label(g, on ? "convection: warm fluid rises, cool fluid sinks" : "too gentle: heat only conducts (Ra < 1708)", W / 2, H * 0.08, on ? C.warm : C.dim, 13);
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
      label(g, "boundary-layer edge δ(x)", x1 - 4, y0 - dmax * sy - 14, C.warm, 12, "right");
    },
    readout: (P) => T`\delta(x) \approx \frac{5x}{\sqrt{\mathrm{Re}_x}}, \quad \mathrm{Re}_x = \frac{U x}{\nu} \;\Rightarrow\; \delta(1\,\mathrm{m}) = ${fmt(5 * Math.sqrt(P.nu * 1e-6 / P.U) * 1000)}\ \mathrm{mm}` };
  /* ---- structures */
  A.cantilever = { name: "Cantilever beam", cat: "struct",
    params: [{ k: "F", label: "Tip load F", min: 0, max: 2000, step: 10, def: 700, unit: "N" }, { k: "L", label: "Length L", min: 0.5, max: 3, step: 0.05, def: 2, unit: "m" }, { k: "h", label: "Thickness h", min: 10, max: 100, step: 1, def: 40, unit: "mm" }],
    draw(g, W, H, t, P) {
      bg(g, W, H); const x0 = W * 0.12, len = W * 0.72 * P.L / 3, y0 = H * 0.42, th = Math.max(8, P.h * 0.3), E = 10e9, b = 0.5, I = b * (P.h / 1000) ** 3 / 12;
      const dTip = P.F * P.L ** 3 / (3 * E * I), vis = Math.min(H * 0.35, dTip * 600 + (P.F ? 6 : 0)), wob = 1 + 0.04 * Math.sin(t * 3);
      const yAt = (u) => y0 + vis * wob * u * u * (3 - u) / 2;   // deflected shape (exaggerated)
      g.fillStyle = "#2a3346"; g.fillRect(x0 - 26, y0 - 60, 26, 120); for (let i = 0; i < 8; i++) { g.strokeStyle = "rgba(255,255,255,.25)"; g.beginPath(); g.moveTo(x0 - 26, y0 - 60 + i * 15); g.lineTo(x0 - 6, y0 - 45 + i * 15); g.stroke(); }
      const sig = 6 * P.F * P.L / (b * (P.h / 1000) ** 2), sMax = Math.max(sig, 1);
      for (let i = 0; i < 120; i++) { const u0 = i / 120, u1 = (i + 1) / 120, xa = x0 + u0 * len, xb = x0 + u1 * len, m = 1 - u0;
        g.fillStyle = lut(0.15 + 0.85 * m * sig / Math.max(sMax, 2e7)); g.beginPath(); g.moveTo(xa, yAt(u0) - th / 2); g.lineTo(xb, yAt(u1) - th / 2); g.lineTo(xb, yAt(u1) + th / 2); g.lineTo(xa, yAt(u0) + th / 2); g.fill(); }
      if (P.F > 0) { const yt = yAt(1); arrow(g, x0 + len, yt - th / 2 - 60, x0 + len, yt - th / 2 - 4, C.hot, 3); label(g, `F = ${P.F} N`, x0 + len, yt - th / 2 - 72, C.hot, 13); }
      label(g, "tension on top", x0 + 60, y0 - th - 20, C.warm, 12, "left"); label(g, "compression underneath", x0 + 60, y0 + th + 22, C.cold, 12, "left");
      graph(g, W * 0.6, H * 0.74, W * 0.35, H * 0.2, (u) => 1 - u, 0, 1, null, C.warm, "bending moment M(x)");
    },
    readout: (P) => { const I = 0.5 * (P.h / 1000) ** 3 / 12; return T`M = F L = ${fmt(P.F * P.L)}\ \mathrm{N\,m}, \quad \sigma = \frac{Mc}{I} = ${fmt(P.F * P.L * P.h / 2000 / I / 1e6)}\ \mathrm{MPa}, \quad \delta = \frac{FL^3}{3EI} = ${fmt(P.F * P.L ** 3 / (3 * 10e9 * I) * 1000)}\ \mathrm{mm}`; } };
  A.vessel = { name: "Pressure vessel (hoop stress)", cat: "struct",
    params: [{ k: "p", label: "Pressure p", min: 0, max: 10, step: 0.1, def: 2, unit: "MPa" }, { k: "r", label: "Radius r", min: 10, max: 200, step: 1, def: 50, unit: "mm" }, { k: "t", label: "Wall thickness t", min: 0.5, max: 20, step: 0.1, def: 2, unit: "mm" }, { k: "sphere", label: "Shape (0 = cylinder, 1 = sphere)", min: 0, max: 1, step: 1, def: 0, unit: "" }],
    draw(g, W, H, t, P) {
      bg(g, W, H); const cx = W * 0.34, cy = H / 2, R = Math.min(W * 0.26, H * 0.36) * (0.55 + 0.45 * P.r / 200), tw = Math.max(5, Math.min(R * 0.35, P.t / P.r * R * 3));
      const sh = P.p * P.r / P.t / (P.sphere ? 2 : 1), pulse = 1 + 0.06 * Math.sin(t * 4) * Math.min(1, P.p / 3);
      g.fillStyle = "#0e2a4a"; g.beginPath(); g.arc(cx, cy, R * pulse, 0, 7); g.fill();
      for (let i = 0; i < 18; i++) { const a = i / 18 * 6.283, L0 = Math.max(R * 0.35, 17), L1 = R * pulse - 6; if (P.p > 0) arrow(g, cx + Math.cos(a) * L0, cy + Math.sin(a) * L0, cx + Math.cos(a) * (L0 + (L1 - L0) * Math.min(1, 0.4 + P.p / 6)), cy + Math.sin(a) * (L0 + (L1 - L0) * Math.min(1, 0.4 + P.p / 6)), C.ice, 1.6, 7); }
      g.strokeStyle = lut(0.2 + 0.8 * Math.min(1, sh / 300)); g.lineWidth = tw; g.beginPath(); g.arc(cx, cy, R * pulse + tw / 2, 0, 7); g.stroke();
      for (let i = 0; i < 8; i++) { const a = i / 8 * 6.283 + 0.2, rr = R * pulse + tw + 12, tx = -Math.sin(a), ty = Math.cos(a), L = 10 + Math.min(26, sh / 8);
        const px = cx + Math.cos(a) * rr, py = cy + Math.sin(a) * rr; arrow(g, px, py, px + tx * L, py + ty * L, C.warm, 2, 7); arrow(g, px, py, px - tx * L, py - ty * L, C.warm, 2, 7); }
      label(g, "p", cx, cy, C.ice, 18); label(g, P.sphere ? "sphere: wall stretched in every direction" : "cylinder: hoop stress around the circumference", W / 2, 16, C.dim, 12);
      const bx = W * 0.68, bw = W * 0.26, by = H * 0.2, bh = H * 0.6, smax = Math.max(400, 1.3 * P.p * P.r / P.t / (P.sphere ? 2 : 1)); g.strokeStyle = "rgba(255,255,255,.3)"; g.strokeRect(bx, by, bw, bh);
      const bars = [["σh", P.p * P.r / P.t / (P.sphere ? 2 : 1), C.warm], ["σa", P.p * P.r / (2 * P.t), C.cold]];
      bars.forEach(([nm, v, col], i) => { const hh = Math.min(bh, bh * v / smax); g.fillStyle = col; g.fillRect(bx + 14 + i * (bw / 2), by + bh - hh, bw / 2 - 28, hh); label(g, nm, bx + i * (bw / 2) + bw / 4, by + bh + 14, col, 14); label(g, v >= 1e4 ? v.toExponential(1) : v.toFixed(0), bx + i * (bw / 2) + bw / 4, by + bh - hh - 12, "#fff", 12); }); label(g, "stress, MPa", bx + bw / 2, by - 10, C.dim, 11);
    },
    readout: (P) => P.sphere ? T`\sigma = \frac{p r}{2t} = \frac{${fmt(P.p)} \times ${fmt(P.r)}}{2 \times ${fmt(P.t)}} = ${fmt(P.p * P.r / (2 * P.t))}\ \mathrm{MPa}` : T`\sigma_h = \frac{p r}{t} = \frac{${fmt(P.p)} \times ${fmt(P.r)}}{${fmt(P.t)}} = ${fmt(P.p * P.r / P.t)}\ \mathrm{MPa}, \quad \sigma_a = \frac{pr}{2t} = ${fmt(P.p * P.r / (2 * P.t))}\ \mathrm{MPa}` };
  A.vesselcut = { name: "Free-body diagram of half a pipe", cat: "struct",
    params: [{ k: "p", label: "Pressure p", min: 0.5, max: 10, step: 0.1, def: 2, unit: "MPa" }, { k: "r", label: "Radius r", min: 10, max: 200, step: 1, def: 50, unit: "mm" }, { k: "t", label: "Wall thickness t", min: 0.5, max: 20, step: 0.1, def: 2, unit: "mm" }],
    draw(g, W, H, t, P) {
      bg(g, W, H); const cx = W / 2, cy = H * 0.66, R = Math.min(W * 0.3, H * 0.45), tw = Math.max(6, Math.min(R * 0.3, P.t / P.r * R * 3)), ph = (t * 0.5) % 3;
      g.strokeStyle = C.steel; g.lineWidth = tw; g.beginPath(); g.arc(cx, cy, R + tw / 2, Math.PI, 2 * Math.PI); g.stroke();
      g.fillStyle = "#0e2a4a"; g.beginPath(); g.arc(cx, cy, R, Math.PI, 2 * Math.PI); g.fill();
      for (let i = 1; i < 14; i++) { const a = Math.PI + i / 14 * Math.PI, x = cx + Math.cos(a) * R, y = cy + Math.sin(a) * R; arrow(g, x - Math.cos(a) * 26, y - Math.sin(a) * 26, x - 2 * Math.cos(a), y - 2 * Math.sin(a), C.ice, 1.6, 6); }
      if (ph > 1) { for (let i = 0; i < 9; i++) { const x = cx - R + (i + 0.5) * 2 * R / 9; arrow(g, x, cy - 8, x, cy - 8 - 30, "rgba(127,231,255,.85)", 2, 7); } label(g, "net push = p · 2r · ℓ", cx, cy - 60, C.ice, 13); }
      for (const sg of [-1, 1]) { const x = cx + sg * (R + tw / 2); arrow(g, x, cy - 4, x, cy + 46, C.warm, 3); label(g, "σh · t · ℓ", x, cy + 60, C.warm, 12); }
      g.strokeStyle = "rgba(255,255,255,.4)"; g.setLineDash([6, 5]); g.beginPath(); g.moveTo(cx - R - tw - 20, cy); g.lineTo(cx + R + tw + 20, cy); g.stroke(); g.setLineDash([]);
      label(g, "cut", cx + R + tw + 8, cy - 12, C.dim, 12, "left"); label(g, ph > 1 ? "balance: 2 σh t ℓ = p · 2r · ℓ" : "pressure pushes on the inside of the half pipe", cx, 18, C.ink, 13);
    },
    readout: (P) => T`2\,\sigma_h\,t\,\ell = p\,(2r)\,\ell \;\Rightarrow\; \sigma_h = \frac{p r}{t} = ${fmt(P.p * P.r / P.t)}\ \mathrm{MPa}` };
  A.eccentric = { name: "Offset load: combined stress", cat: "struct",
    params: [{ k: "F", label: "Load F", min: 0, max: 10, step: 0.1, def: 4, unit: "kN" }, { k: "e", label: "Offset e", min: 0, max: 100, step: 1, def: 50, unit: "mm" }, { k: "h", label: "Section depth h", min: 10, max: 80, step: 1, def: 40, unit: "mm" }],
    draw(g, W, H, t, P) {
      bg(g, W, H); const b = 20, A_ = b * P.h, I = b * P.h ** 3 / 12, sa = P.F * 1000 / A_, sb = P.F * 1000 * P.e * (P.h / 2) / I, stage = Math.floor((t / 2.2) % 3);
      const bx = W * 0.2, bw = Math.max(18, P.h * 1.1), top = H * 0.1, bot = H * 0.62;
      g.fillStyle = "#2a3346"; g.fillRect(bx - bw, top - 14, bw * 3, 14); g.fillStyle = C.steel; g.fillRect(bx - bw / 2, top, bw, bot - top);
      const ex = bx + Math.min(W * 0.18, bw / 2 + P.e * 1.2); g.fillRect(bx - bw / 2, bot, ex - bx + bw / 2 + 6, 12);
      arrow(g, ex, bot + 12, ex, bot + 70, C.hot, 3); label(g, "F", ex + 12, bot + 50, C.hot, 14, "left");
      g.strokeStyle = "rgba(255,255,255,.5)"; g.setLineDash([4, 4]); g.beginPath(); g.moveTo(bx, top); g.lineTo(bx, bot + 70); g.stroke(); g.setLineDash([]); label(g, "e", (bx + ex) / 2, bot + 30, C.dim, 12);
      const px = W * 0.5, pw = W * 0.44, py = H * 0.24, phh = H * 0.42, zero = py + phh / 2, smax = Math.max(1, sa + sb) * 1.15;
      g.strokeStyle = "rgba(255,255,255,.35)"; g.beginPath(); g.moveTo(px, zero); g.lineTo(px + pw, zero); g.stroke(); label(g, "stress across the section", px + pw / 2, py - 16, C.ink, 13);
      const parts = [[sa, sa, C.cold, "axial F/A"], [-sb, sb, C.warm, "bending Mc/I"], [sa - sb, sa + sb, C.good, "combined"]];
      parts.forEach(([s0, s1, col, nm], i) => { if (i > stage) return; const alpha = i === stage ? 1 : 0.35; g.globalAlpha = alpha; g.fillStyle = col; g.beginPath(); g.moveTo(px, zero); g.lineTo(px, zero - s0 / smax * phh / 2); g.lineTo(px + pw, zero - s1 / smax * phh / 2); g.lineTo(px + pw, zero); g.closePath(); g.fill(); g.globalAlpha = 1;
        label(g, nm, px + pw - 4, py + phh + 16 + i * 16, col, 12, "right"); });
      label(g, `${(sa + sb).toFixed(1)} MPa`, px + pw, zero - (sa + sb) / smax * phh / 2 - 12, "#fff", 12, "right"); label(g, "far side", px, py + phh + 16, C.dim, 11, "left"); label(g, "load side", px + pw, py + phh + 64, C.dim, 11, "right");
    },
    readout: (P) => { const A_ = 20 * P.h, I = 20 * P.h ** 3 / 12, sa = P.F * 1000 / A_, sb = P.F * 1000 * P.e * (P.h / 2) / I; return T`\sigma_\mathrm{max} = \frac{F}{A} + \frac{(F e)\,c}{I} = ${fmt(sa)} + ${fmt(sb)} = ${fmt(sa + sb)}\ \mathrm{MPa}`; } };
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
      for (const [v, nm] of [[Cc + R, "σ₁"], [Cc - R, "σ₂"]]) { g.fillStyle = "#fff"; g.beginPath(); g.arc(mx + v * ms, my, 3.5, 0, 7); g.fill(); label(g, nm, mx + v * ms + (v > Cc ? 12 : -12), my + 14, "#fff", 12); }
    },
    readout: (P) => { const Cc = (P.sx + P.sy) / 2, R = Math.hypot((P.sx - P.sy) / 2, P.txy); return T`C = ${fmt(Cc)},\; R = ${fmt(R)}\ \Rightarrow\ \sigma_1 = ${fmt(Cc + R)}\ \mathrm{MPa},\ \sigma_2 = ${fmt(Cc - R)}\ \mathrm{MPa},\ \theta_p = ${fmt(0.5 * Math.atan2(2 * P.txy, P.sx - P.sy) * 180 / Math.PI)}^\circ`; } };
  A.buckling = { name: "Column buckling", cat: "struct",
    params: [{ k: "load", label: "Load P / P_cr", min: 0, max: 1.5, step: 0.01, def: 0.6, unit: "" }, { k: "K", label: "End factor K (0.5, 0.7, 1, 2)", min: 0.5, max: 2, step: 0.1, def: 2, unit: "" }],
    draw(g, W, H, t, P) {
      bg(g, W, H); const x = W * 0.35, y0 = H * 0.88, y1 = H * 0.16, L = y0 - y1, amp = P.load < 1 ? 3 * P.load / (1 - P.load + 0.05) : Math.min(W * 0.2, 30 + (P.load - 1) * 200), wig = amp * (0.92 + 0.08 * Math.sin(t * 3));
      const shape = (u) => P.K >= 1.5 ? 1 - Math.cos(u * Math.PI / 2) : P.K >= 0.9 ? Math.sin(u * Math.PI) : P.K >= 0.65 ? Math.sin(u * 4.49) * 0.7 + u * 0.3 * 0 : 0.5 - 0.5 * Math.cos(u * 2 * Math.PI);
      g.fillStyle = "#2a3346"; g.fillRect(x - 40, y0, 80, 12); g.strokeStyle = lut(0.3 + 0.7 * Math.min(1, P.load)); g.lineWidth = 10; g.lineCap = "round"; g.beginPath();
      for (let i = 0; i <= 60; i++) { const u = i / 60; g.lineTo(x + wig * shape(u), y0 - u * L); } g.stroke();
      arrow(g, x + wig * shape(1), y1 - 70, x + wig * shape(1), y1 - 8, C.hot, 3); label(g, `P = ${(P.load * 100).toFixed(0)} % of P_cr`, x + 60, y1 - 50, C.hot, 13, "left");
      label(g, P.load >= 1 ? "BUCKLED: the column bows sideways" : "straight and stable", W * 0.7, H * 0.5, P.load >= 1 ? C.hot : C.good, 14);
      label(g, `K = ${P.K.toFixed(1)}  →  effective length ${P.K.toFixed(1)} L`, W * 0.7, H * 0.58, C.dim, 12);
    },
    readout: (P) => T`P_\mathrm{cr} = \frac{\pi^2 E I}{(K L)^2}\ \text{with}\ K = ${fmt(P.K, 1)}: \quad P/P_\mathrm{cr} = ${fmt(P.load)}` };
  /* ---- magnets */
  A.wirefield = { name: "Field around a wire", cat: "mag",
    params: [{ k: "I", label: "Current I (+ out of screen)", min: -20, max: 20, step: 0.5, def: 10, unit: "A" }, { k: "r", label: "Probe distance r", min: 0.5, max: 10, step: 0.1, def: 2, unit: "cm" }],
    draw(g, W, H, t, P) {
      bg(g, W, H); const cx = W / 2, cy = H / 2, sc = Math.min(W, H) * 0.045, dir = Math.sign(P.I) || 1, n = Math.round(4 + Math.abs(P.I) / 2.2);
      for (let k = 1; k <= n; k++) { const rr = sc * 10 * Math.sqrt(k / n) * 0.95; g.strokeStyle = `rgba(127,231,255,${0.15 + 0.5 * (1 - k / (n + 1))})`; g.lineWidth = 1.5; g.beginPath(); g.arc(cx, cy, rr, 0, 7); g.stroke();
        const a = -dir * t * 0.9 / Math.sqrt(k) + k; const x = cx + rr * Math.cos(a), y = cy + rr * Math.sin(a); arrow(g, x, y, x - dir * Math.sin(a) * 10, y + dir * Math.cos(a) * 10, C.field, 1.6, 7); }
      g.fillStyle = "#c77a2c"; g.beginPath(); g.arc(cx, cy, 14, 0, 7); g.fill(); g.strokeStyle = "#fff"; g.fillStyle = "#fff";
      if (P.I >= 0) { g.beginPath(); g.arc(cx, cy, 4, 0, 7); g.fill(); } else { g.lineWidth = 2.5; g.beginPath(); g.moveTo(cx - 6, cy - 6); g.lineTo(cx + 6, cy + 6); g.moveTo(cx + 6, cy - 6); g.lineTo(cx - 6, cy + 6); g.stroke(); }
      const pr = P.r * sc, pxx = cx + pr; g.strokeStyle = C.warm; g.lineWidth = 1; g.setLineDash([4, 4]); g.beginPath(); g.moveTo(cx, cy); g.lineTo(pxx, cy); g.stroke(); g.setLineDash([]);
      g.save(); g.translate(pxx, cy); g.rotate(dir > 0 ? -Math.PI / 2 : Math.PI / 2); g.fillStyle = C.N; g.beginPath(); g.moveTo(16, 0); g.lineTo(0, -5); g.lineTo(0, 5); g.fill(); g.fillStyle = "#ddd"; g.beginPath(); g.moveTo(-16, 0); g.lineTo(0, -5); g.lineTo(0, 5); g.fill(); g.restore();
      label(g, "compass: red tip points along B", pxx, cy + 30, C.warm, 12); label(g, "right-hand grip rule: thumb along I, fingers curl along B", W / 2, 16, C.dim, 12);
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
      label(g, "N", x1 + 44, cy, C.N, 16); label(g, "S", x0 - 44, cy, C.S, 16); label(g, `uniform field inside: B = ${(B * 1000).toFixed(B < 0.01 ? 2 : 0)} mT`, W / 2, H * 0.08, C.ink, 13);
    },
    readout: (P) => T`B = \mu_0\mu_r n I = 4\pi\times10^{-7} \times ${fmt(P.mur)} \times ${fmt(P.n)} \times ${fmt(P.I)} = ${fmt(4e-7 * Math.PI * P.n * P.I * P.mur * 1000, 3)}\ \mathrm{mT}` };
  A.motorloop = { name: "Current loop in a field (motor)", cat: "mag",
    params: [{ k: "B", label: "Field B", min: 0, max: 1, step: 0.01, def: 0.4, unit: "T" }, { k: "I", label: "Current I", min: 0, max: 5, step: 0.1, def: 2, unit: "A" }, { k: "N", label: "Turns N", min: 1, max: 200, step: 1, def: 50, unit: "" }, { k: "A", label: "Area A", min: 10, max: 400, step: 5, def: 100, unit: "cm²" }],
    draw(g, W, H, t, P) {
      bg(g, W, H); const cx = W * 0.36, cy = H * 0.48, R = Math.min(W * 0.2, H * 0.3), th = (t * 1.2) % (2 * Math.PI);
      g.fillStyle = C.N; g.fillRect(cx - R - 70, cy - R * 0.8, 40, R * 1.6); g.fillStyle = C.S; g.fillRect(cx + R + 30, cy - R * 0.8, 40, R * 1.6); label(g, "N", cx - R - 50, cy, "#fff", 18); label(g, "S", cx + R + 50, cy, "#fff", 18);
      for (let k = -3; k <= 3; k++) arrow(g, cx - R - 26, cy + k * R * 0.22, cx + R + 26, cy + k * R * 0.22, "rgba(127,231,255,.25)", 1.2, 6);
      const w = R * Math.abs(Math.cos(th)); g.strokeStyle = C.warm; g.lineWidth = 5; g.strokeRect(cx - w, cy - R * 0.7, 2 * w, R * 1.4);
      const F = P.B * P.I * P.N * 0.05, fl = Math.min(60, 8 + F * 12), sg = Math.cos(th) >= 0 ? 1 : -1;
      if (P.B > 0 && P.I > 0) { arrow(g, cx - w, cy, cx - w, cy - sg * fl, C.hot, 3); arrow(g, cx + w, cy, cx + w, cy + sg * fl, C.hot, 3); }
      const tau = P.N * P.B * P.I * P.A * 1e-4; graph(g, W * 0.56, H * 0.79, W * 0.4, H * 0.15, (s) => Math.abs(Math.sin(s)) * Math.sign(Math.sin(s)) , 0, 2 * Math.PI, th, C.good, "torque τ(θ) ∝ sin θ");
      label(g, `τ_max = ${tau.toFixed(2)} N·m`, W * 0.81, H * 0.58, C.good, 13);
    },
    readout: (P) => T`\tau = N B I A \sin\theta, \quad \tau_\mathrm{max} = ${fmt(P.N)} \times ${fmt(P.B)} \times ${fmt(P.I)} \times ${fmt(P.A * 1e-4)} = ${fmt(P.N * P.B * P.I * P.A * 1e-4, 3)}\ \mathrm{N\,m}` };
  A.induction = { name: "Magnet and coil (induction)", cat: "mag",
    params: [{ k: "speed", label: "Magnet speed", min: 0.2, max: 3, step: 0.1, def: 1, unit: "×" }, { k: "N", label: "Turns N", min: 10, max: 500, step: 10, def: 200, unit: "" }],
    draw(g, W, H, t, P) {
      bg(g, W, H); const cy = H * 0.42, cx = W * 0.55, ph = t * P.speed * 1.6, xm = cx - W * 0.32 + W * 0.2 * (1 + Math.sin(ph));
      for (let i = 0; i < 10; i++) { const x = cx - 40 + i * 9; g.strokeStyle = "#c77a2c"; g.lineWidth = 4; g.beginPath(); g.ellipse(x, cy, 6, H * 0.14, 0, 0, 7); g.stroke(); }
      g.fillStyle = C.N; g.fillRect(xm + 30, cy - 16, 40, 32); g.fillStyle = C.S; g.fillRect(xm - 10, cy - 16, 40, 32); label(g, "N", xm + 50, cy - H * 0.14 - 14, C.N, 14); label(g, "S", xm + 10, cy - H * 0.14 - 14, C.S, 14);
      const emf = Math.cos(ph) * P.speed * P.N / 200, mx = W * 0.85, my = H * 0.42;
      g.strokeStyle = "rgba(255,255,255,.5)"; g.lineWidth = 2; g.beginPath(); g.arc(mx, my, 34, Math.PI, 2 * Math.PI); g.stroke(); const na = -Math.PI / 2 + Math.max(-1.3, Math.min(1.3, emf * 0.9));
      arrow(g, mx, my, mx + 30 * Math.cos(na), my + 30 * Math.sin(na), C.warm, 2.5, 8); label(g, "V", mx, my + 14, C.dim, 13);
      graph(g, W * 0.1, H * 0.7, W * 0.8, H * 0.22, (s) => Math.max(-1, Math.min(1, Math.cos(s) * P.speed * P.N / 400)), ph - 6, ph, ph, C.warm, "induced voltage ε(t) = −N dΦ/dt");
    },
    readout: (P) => T`\mathcal{E} = -N\frac{d\Phi}{dt}: \quad N = ${fmt(P.N)},\ \text{speed} \times ${fmt(P.speed)} \;\Rightarrow\; \mathcal{E} \propto N \times \text{speed}` };
  /* ---- supersonic */
  A.machcone = { name: "Sound waves and the Mach cone", cat: "gas",
    params: [{ k: "M", label: "Mach number M", min: 0.3, max: 3, step: 0.05, def: 2, unit: "" }],
    draw(g, W, H, t, P) {
      bg(g, W, H); const cy = H / 2, c = Math.min(W, H) * 0.12, period = 0.35, span = 4.2, tt = t % span;
      const xs = (tau) => W * 0.08 + P.M * c * tau * (W * 0.75 / (P.M * c * span + 1e-9)) * Math.min(1, P.M * c * span / (W * 0.8)) + (P.M * c * span > W * 0.8 ? 0 : 0);
      const scale = Math.min(1, W * 0.8 / (P.M * c * span)), sx = (tau) => W * 0.08 + P.M * c * tau * scale; void xs;
      for (let k = 0; k * period <= tt; k++) { const te = k * period, r = (tt - te) * c * scale; g.strokeStyle = `rgba(127,231,255,${Math.max(0.12, 0.7 - (tt - te) * 0.12)})`; g.lineWidth = 1.5; g.beginPath(); g.arc(sx(te), cy, r, 0, 7); g.stroke(); }
      const X = sx(tt); g.fillStyle = C.warm; g.beginPath(); g.moveTo(X + 12, cy); g.lineTo(X - 10, cy - 7); g.lineTo(X - 10, cy + 7); g.fill();
      if (P.M > 1) { const mu = Math.asin(1 / P.M), L = W; g.strokeStyle = C.hot; g.lineWidth = 2.5; g.beginPath(); g.moveTo(X, cy); g.lineTo(X - L * Math.cos(mu), cy - L * Math.sin(mu)); g.moveTo(X, cy); g.lineTo(X - L * Math.cos(mu), cy + L * Math.sin(mu)); g.stroke();
        label(g, `Mach cone, μ = ${(mu * 180 / Math.PI).toFixed(1)}°`, W - 12, 18, C.hot, 13, "right"); }
      else label(g, P.M === 1 ? "M = 1: the waves pile up into a wall (sound barrier)" : "subsonic: sound runs ahead of the source", W - 12, 18, C.dim, 13, "right");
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
        label(g, `β = ${(b * 180 / Math.PI).toFixed(1)}°   p₂/p₁ = ${p21.toFixed(2)}`, W - 12, 18, C.hot, 13, "right"); }
      else { g.strokeStyle = C.hot; g.lineWidth = 3; g.beginPath(); for (let y = -H; y <= H; y += 6) { const xx = x0 - 30 - (y / H) ** 2 * 90; if (y === -H) g.moveTo(xx, y0 - y * 0.5 - H * 0.5 + y0 * 0); g.lineTo(xx, y0 + y); } g.stroke();
        label(g, "θ too large: the shock detaches (bow shock)", W - 12, 18, C.hot, 13, "right"); }
      g.fillStyle = C.steel; g.beginPath(); g.moveTo(x0, y0); g.lineTo(W, y0 - (W - x0) * Math.tan(th)); g.lineTo(W, y0 + 20); g.lineTo(x0, y0 + 20); g.fill(); g.fillRect(0, y0, x0, 20);
      label(g, `M₁ = ${P.M.toFixed(2)}`, 14, 18, C.ice, 13, "left");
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
      label(g, `M₁ = ${P.M.toFixed(2)}  →  M₂ = ${M2.toFixed(2)}`, W - 12, 18, C.cold, 13, "right"); label(g, "gradual, loss-free acceleration", W - 12, 36, C.dim, 12, "right");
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
      label(g, "M < 1", (x0 + xt) / 2, cy + ri + 26, C.cold, 13); label(g, "throat: M = 1", xt, cy - rt - 22, "#fff", 13); label(g, `M → ${P.Me.toFixed(2)}`, (xt + x1) / 2 + 40, cy + re + 22, C.warm, 13);
    },
    readout: (P) => T`\frac{A_e}{A^*} = \frac{1}{M_e}\left[\frac{2}{\gamma+1}\left(1 + \frac{\gamma-1}{2}M_e^2\right)\right]^{\frac{\gamma+1}{2(\gamma-1)}} = ${fmt(areaRatio(P.Me), 3)}` };
  // every animation draws its labels last, framed and clear of each other
  for (const an of Object.values(A)) { const draw = an.draw; an.draw = (g, W, H, t, P) => frame(draw, g, W, H, t, P); }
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
      { title: "Solution", solution: { problem: "f-hs-nozzle" } }] });
  L.push({ id: "L-vortex", cat: "flow", level: "hs", title: "Vortex shedding", summary: "Why wind makes poles hum and cables sing.",
    steps: [
      st("A wake that swings", "Behind a round body the flow can't follow the back surface. It separates and rolls up into vortices that peel off from alternate sides: a von Kármán vortex street.", an("vortex", {}, "U")),
      st("Bigger or faster?", "Faster wind sheds vortices more often; a fatter cylinder sheds them less often. Try both sliders.", an("vortex", {}, "D")),
      st("The Strouhal number", "For a cylinder over a huge range of speeds, the shedding frequency follows a simple rule.", an("vortex"), { formula: { tex: T`\mathrm{St} = \frac{f D}{U} \approx 0.2`, vars: [[T`\mathrm{St}`, "Strouhal number", ""], ["f", "shedding frequency", T`\mathrm{Hz}`], ["D", "diameter", T`\mathrm{m}`], ["U", "flow speed", T`\mathrm{m/s}`]] } }),
      st("When it matters", "If $f$ matches a natural frequency of the structure, the vibration grows. Chimneys get spiral strakes and cables get dampers to break this up.", an("vortex", { U: 15, D: 0.05 })),
      { title: "Solution", solution: { problem: "f-hs-strouhal" } }] });
  L.push({ id: "L-heat", cat: "flow", level: "hs", title: "Conduction and convection", summary: "How heat moves through solids and how fluids carry it.",
    steps: [
      st("Conduction", "In a solid, heat flows from hot to cold by atoms passing on their vibrations. The colour shows temperature; the dots show heat flowing.", an("conduction", {}, "k")),
      st("Fourier's law", "More conductivity, more area or more temperature difference means more heat; a longer path means less.", an("conduction", {}, "L"), { formula: { tex: T`Q = \frac{k A \Delta T}{L}`, vars: [["Q", "heat flow rate", T`\mathrm{W}`], ["k", "thermal conductivity", T`\mathrm{W/(m\,K)}`], ["A", "cross-section area", T`\mathrm{m^2}`], [T`\Delta T`, "temperature difference", T`\mathrm{K}`], ["L", "length", T`\mathrm{m}`]] } }),
      st("Convection", "Heat a fluid from below and the warm, lighter fluid rises while cool fluid sinks: it rolls over and carries heat much faster than conduction. It only starts above a threshold.", an("convection", {}, "dT"), { formula: { tex: T`\mathrm{Ra} = \frac{g \beta \Delta T L^3}{\nu \alpha} > 1708`, vars: [[T`\mathrm{Ra}`, "Rayleigh number", ""], ["g", "gravity", T`\mathrm{m/s^2}`], [T`\beta`, "expansion coefficient", T`\mathrm{K^{-1}}`], [T`\Delta T`, "temperature difference", T`\mathrm{K}`], ["L", "layer height", T`\mathrm{m}`], [T`\nu`, "kinematic viscosity", T`\mathrm{m^2/s}`], [T`\alpha`, "thermal diffusivity", T`\mathrm{m^2/s}`]] } }),
      st("Boundary layers", "Next to a surface the fluid sticks (no slip). A thin layer of slowed fluid grows along the plate; heat and friction are both decided inside it.", an("boundary", {}, "U")),
      st("Quick check", "Use Fourier's law.", an("conduction", { k: 205, L: 5, dT: 50, A: 4 }), { check: { q: T`Copper ($k = 400$) replaces aluminium ($k = 205$) in the fin above, everything else the same ($Q = 82\ \mathrm{W}$ for aluminium). Find the new $Q$ in W.`, answer: 160, unit: "W", tol: 0.02 } }),
      { title: "Solution", solution: { problem: "f-hs-conduction" } }] });
  L.push({ id: "L-vessel", cat: "struct", level: "hs", title: "Pressure vessels and hoop stress", summary: "Why pipes split lengthwise, and why gas tanks are spheres.",
    steps: [
      st("Pressure pushes outward", "Gas or liquid under pressure pushes on every bit of the inside wall. The wall has to hold it in by stretching around the circumference.", an("vessel", {}, "p")),
      st("Cut it in half", "Imagine cutting the pipe along its length. The pressure pushes the half pipe up; only the two cut walls hold it down. Wait for the balance to appear.", an("vesselcut", {}, "p")),
      st("Hoop stress", "Balancing the forces on the half pipe gives the hoop stress.", an("vesselcut", {}, "t"), { formula: { tex: T`2\,\sigma_h\,t\,\ell = p\,(2r)\,\ell \quad\Rightarrow\quad \sigma_h = \frac{p\,r}{t}`, vars: [[T`\sigma_h`, "hoop stress", T`\mathrm{Pa}`], ["p", "internal gauge pressure", T`\mathrm{Pa}`], ["r", "mean radius", T`\mathrm{m}`], ["t", "wall thickness", T`\mathrm{m}`], [T`\ell`, "length of the piece (cancels out)", T`\mathrm{m}`]] } }),
      st("Axial stress is half", "The end caps pull the pipe lengthwise too, but that stress is only half the hoop stress. That's why a frozen water pipe splits along its length.", an("vessel", {}, "r"), { formula: { tex: T`\sigma_a = \frac{p\,r}{2\,t} = \tfrac12\,\sigma_h`, vars: [[T`\sigma_a`, "axial (longitudinal) stress", T`\mathrm{Pa}`]] } }),
      st("Spheres are twice as good", "A sphere is stretched equally in every direction, so its stress is half that of a cylinder with the same radius and wall. Switch the shape to 1.", an("vessel", { sphere: 1 }, "sphere"), { formula: { tex: T`\sigma_\text{sphere} = \frac{p\,r}{2\,t}`, vars: [[T`\sigma_\text{sphere}`, "wall stress in a sphere", T`\mathrm{Pa}`]] } }),
      st("Quick check", "Use the hoop stress formula.", an("vessel", { p: 2, r: 50, t: 2 }), { check: { q: T`A pipe of mean radius $r = 50\ \mathrm{mm}$ and wall $t = 2\ \mathrm{mm}$ holds $p = 4\ \mathrm{MPa}$. Find $\sigma_h$ in MPa.`, answer: 100, unit: "MPa", tol: 0.02 } }),
      { title: "Solution", solution: { problem: "s-hs-hoop" } }] });
  L.push({ id: "L-bending", cat: "struct", level: "hs", title: "Bending and combined stress", summary: "Moments, bending stress, and what happens when a load is off-centre.",
    steps: [
      st("Bending", "Load the tip of a cantilever. The top stretches and the bottom squashes. The colour shows the stress: largest at the clamp, where the moment is largest.", an("cantilever", {}, "F")),
      st("The bending moment", "The moment at a section is the load times its lever arm. At the clamp it is $F L$.", an("cantilever", {}, "L"), { formula: { tex: T`M(x) = F\,(L - x), \qquad M_\mathrm{max} = F L`, vars: [["M", "bending moment", T`\mathrm{N\,m}`], ["F", "tip load", T`\mathrm{N}`], ["L", "length", T`\mathrm{m}`], ["x", "distance from the clamp", T`\mathrm{m}`]] } }),
      st("Bending stress", "Stress grows linearly from zero at the middle of the section (the neutral axis) to a maximum at the surfaces. A thicker beam is much stronger.", an("cantilever", {}, "h"), { formula: { tex: T`\sigma = \frac{M\,c}{I}, \qquad I = \frac{b\,h^3}{12}, \quad c = \frac{h}{2}`, vars: [[T`\sigma`, "bending stress at the surface", T`\mathrm{Pa}`], ["c", "distance from the neutral axis to the surface", T`\mathrm{m}`], ["I", "second moment of area", T`\mathrm{m^4}`], ["b", "width", T`\mathrm{m}`], ["h", "depth", T`\mathrm{m}`]] } }),
      st("An off-centre load", "Hang a load to one side of a bar and it is pulled AND bent. The animation builds the stress in three stages: uniform tension, linear bending, then their sum.", an("eccentric", {}, "e")),
      st("Superposition", "Stresses from different loads simply add (in the elastic range).", an("eccentric", {}, "F"), { formula: { tex: T`\sigma_\mathrm{max,min} = \frac{F}{A} \pm \frac{(F e)\,c}{I}`, vars: [["F", "load", T`\mathrm{N}`], ["A", "cross-section area", T`\mathrm{m^2}`], ["e", "offset of the load", T`\mathrm{m}`], ["c", "distance to the outer edge", T`\mathrm{m}`], ["I", "second moment of area", T`\mathrm{m^4}`]] } }),
      st("Quick check", "Use the moment formula.", an("cantilever", { F: 500, L: 2 }), { check: { q: T`A $500\ \mathrm{N}$ load hangs at the tip of a $3\ \mathrm{m}$ cantilever. Find the moment at the clamp in N·m.`, answer: 1500, unit: "N·m", tol: 0.02 } }),
      { title: "Solution", solution: { problem: "s-hs-bracket" } }] });
  L.push({ id: "L-mohr", cat: "struct", level: "uni", title: "Stress at a point: Mohr's circle", summary: "Rotating a stress element, principal stresses and maximum shear.",
    steps: [
      st("Stress depends on direction", "The same point carries different normal and shear stresses on planes at different angles. Watch the element rotate: its arrows change continuously.", an("mohr", {}, "txy")),
      st("Mohr's circle", "Every orientation is a point on one circle. Rotating the element by $\\theta$ moves the point by $2\\theta$ around the circle.", an("mohr", {}, "sx"), { formula: { tex: T`C = \frac{\sigma_x + \sigma_y}{2}, \qquad R = \sqrt{\left(\frac{\sigma_x - \sigma_y}{2}\right)^2 + \tau_{xy}^2}`, vars: [["C", "centre of the circle", T`\mathrm{Pa}`], ["R", "radius = maximum in-plane shear stress", T`\mathrm{Pa}`], [T`\sigma_x, \sigma_y`, "normal stresses", T`\mathrm{Pa}`], [T`\tau_{xy}`, "shear stress", T`\mathrm{Pa}`]] } }),
      st("Principal stresses", "Where the circle crosses the axis there is no shear: these are the principal stresses, the largest and smallest normal stresses at the point.", an("mohr", {}, "sy"), { formula: { tex: T`\sigma_{1,2} = C \pm R, \qquad \tan 2\theta_p = \frac{2\tau_{xy}}{\sigma_x - \sigma_y}`, vars: [[T`\sigma_1, \sigma_2`, "principal stresses", T`\mathrm{Pa}`], [T`\theta_p`, "principal angle", T`^\circ`]] } }),
      st("Quick check", "Read the circle.", an("mohr", { sx: 60, sy: 0, txy: 40 }), { check: { q: T`$\sigma_x = 60$, $\sigma_y = 0$, $\tau_{xy} = 40\ \mathrm{MPa}$. Find the maximum in-plane shear stress $R$ in MPa.`, answer: 50, unit: "MPa", tol: 0.02 } }),
      { title: "Solution", solution: { problem: "s-uni-mohr" } }] });
  L.push({ id: "L-buckling", cat: "struct", level: "uni", title: "Buckling of columns", summary: "Why slender columns fail sideways long before they crush.",
    steps: [
      st("Straight, then suddenly not", "Push down on a slender column. Below the critical load it stays straight; at the critical load the straight shape is no longer stable and it bows sideways.", an("buckling", {}, "load")),
      st("End conditions matter", "How the ends are held changes the buckled shape and the effective length $K L$. A free top (K = 2) is the weakest; both ends clamped (K = 0.5) is 16 times stronger.", an("buckling", { load: 1.1 }, "K"), { formula: { tex: T`P_\mathrm{cr} = \frac{\pi^2 E I}{(K L)^2}`, vars: [[T`P_\mathrm{cr}`, "critical buckling load", T`\mathrm{N}`], ["E", "Young's modulus", T`\mathrm{Pa}`], ["I", "smallest second moment of area", T`\mathrm{m^4}`], ["K", "effective-length factor", ""], ["L", "column length", T`\mathrm{m}`]] } }),
      { title: "Solution", solution: { problem: "s-uni-buckling" } }] });
  L.push({ id: "L-fields", cat: "mag", level: "hs", title: "Magnetic fields from currents", summary: "Field lines around wires and inside coils.",
    steps: [
      st("Currents make fields", "A current in a straight wire makes circular field lines around it. A compass lines up with them. Reverse the current to reverse the field.", an("wirefield", {}, "I")),
      st("Weaker further out", "The field falls off with distance from the wire.", an("wirefield", {}, "r"), { formula: { tex: T`B = \frac{\mu_0 I}{2\pi r}`, vars: [["B", "magnetic flux density", T`\mathrm{T}`], [T`\mu_0`, T`permeability of free space, $4\pi\times10^{-7}$`, T`\mathrm{T\,m/A}`], ["I", "current", T`\mathrm{A}`], ["r", "distance from the wire", T`\mathrm{m}`]] } }),
      st("Coils concentrate the field", "Wind the wire into a coil and the fields of all the turns add up inside, making a strong, uniform field: a solenoid. It behaves like a bar magnet with N and S ends.", an("solenoid", {}, "I"), { formula: { tex: T`B = \mu_0\,n\,I`, vars: [["n", "turns per metre", T`\mathrm{m^{-1}}`], ["I", "current", T`\mathrm{A}`]] } }),
      st("Add an iron core", "Iron multiplies the field by its relative permeability: this is an electromagnet.", an("solenoid", {}, "mur"), { formula: { tex: T`B = \mu_0\,\mu_r\,n\,I`, vars: [[T`\mu_r`, "relative permeability of the core", ""]] } }),
      st("Quick check", "Use the solenoid formula.", an("solenoid", { n: 2000, I: 1 }), { check: { q: T`An air-cored coil has $n = 2000$ turns per metre and $I = 1\ \mathrm{A}$. Find $B$ in mT ($\mu_0 = 4\pi\times10^{-7}$).`, answer: 2.513, unit: "mT", tol: 0.02 } }),
      { title: "Solution", solution: { problem: "m-hs-solenoid" } }] });
  L.push({ id: "L-motor", cat: "mag", level: "uni", title: "Motors and generators", summary: "Forces on currents make motors turn; moving magnets make voltages.",
    steps: [
      st("Force on a current", "A current crossing a magnetic field feels a force at right angles to both. On a loop, the two sides are pushed opposite ways: a torque.", an("motorloop", {}, "I"), { formula: { tex: T`F = B I L`, vars: [["F", "force on a wire", T`\mathrm{N}`], ["B", "field", T`\mathrm{T}`], ["I", "current", T`\mathrm{A}`], ["L", "wire length in the field", T`\mathrm{m}`]] } }),
      st("Torque on a loop", "The torque is largest when the loop's plane is along the field and zero when it faces the field. The graph tracks it as the loop turns.", an("motorloop", {}, "B"), { formula: { tex: T`\tau = N B I A \sin\theta`, vars: [[T`\tau`, "torque", T`\mathrm{N\,m}`], ["N", "turns", ""], ["A", "loop area", T`\mathrm{m^2}`], [T`\theta`, "angle between the loop normal and the field", T`^\circ`]] } }),
      st("Run it backwards: a generator", "Move a magnet in and out of a coil. The changing flux induces a voltage: the faster the change, the bigger the voltage.", an("induction", {}, "speed"), { formula: { tex: T`\mathcal{E} = -N\frac{d\Phi}{dt}, \qquad \Phi = B A`, vars: [[T`\mathcal{E}`, "induced voltage", T`\mathrm{V}`], [T`\Phi`, "magnetic flux through one turn", T`\mathrm{Wb}`]] } }),
      { title: "Solution", solution: { problem: "m-uni-torque" } }] });
  L.push({ id: "L-mach", cat: "gas", level: "hs", title: "The sound barrier and the Mach cone", summary: "What happens when you fly faster than sound.",
    steps: [
      st("Sound spreads in circles", "A moving source sends out sound waves that spread at the speed of sound. Below Mach 1 the waves run ahead of the source.", an("machcone", { M: 0.6 }, "M")),
      st("Mach 1", "At the speed of sound the waves pile up into a wall in front of the source: the 'sound barrier'.", an("machcone", { M: 1 }, "M"), { formula: { tex: T`M = \frac{V}{a}, \qquad a = \sqrt{\gamma R T}`, vars: [["M", "Mach number", ""], ["V", "speed of the source", T`\mathrm{m/s}`], ["a", "speed of sound", T`\mathrm{m/s}`], [T`\gamma`, "ratio of specific heats, 1.4 for air", ""], ["R", "gas constant of air, 287", T`\mathrm{J/(kg\,K)}`], ["T", "absolute temperature", T`\mathrm{K}`]] } }),
      st("The Mach cone", "Above Mach 1 the source outruns its sound. The waves form a cone that sweeps along the ground as a sonic boom.", an("machcone", { M: 2 }, "M"), { formula: { tex: T`\sin\mu = \frac{1}{M}`, vars: [[T`\mu`, "Mach angle (half-angle of the cone)", T`^\circ`]] } }),
      st("Quick check", "Use the Mach angle.", an("machcone", { M: 1.5 }), { check: { q: T`Find the Mach angle $\mu$ in degrees at $M = 1.5$.`, answer: 41.81, unit: "°", tol: 0.02 } }),
      { title: "Solution", solution: { problem: "g-hs-machangle" } }] });
  L.push({ id: "L-shocks", cat: "gas", level: "uni", title: "Oblique shock waves", summary: "How supersonic flow turns a corner: suddenly, through a shock.",
    steps: [
      st("Turning supersonic flow", "Supersonic flow can't 'see' a wedge coming. It turns abruptly through a straight oblique shock that starts at the tip.", an("oblique", {}, "th")),
      st("Shock angle", "For each Mach number and wedge angle there is a shock angle $\\beta$, from the $\\theta$–$\\beta$–$M$ relation. Faster flow gives a shock that leans back more.", an("oblique", {}, "M"), { formula: { tex: T`\tan\theta = 2\cot\beta\,\frac{M_1^2\sin^2\beta - 1}{M_1^2(\gamma + \cos 2\beta) + 2}`, vars: [[T`\theta`, "wedge (deflection) angle", T`^\circ`], [T`\beta`, "shock angle", T`^\circ`], [T`M_1`, "upstream Mach number", ""], [T`\gamma`, "ratio of specific heats", ""]] } }),
      st("Pressure jump", "Only the velocity component normal to the shock is slowed, so the normal-shock relations apply to $M_1\\sin\\beta$.", an("oblique"), { formula: { tex: T`\frac{p_2}{p_1} = 1 + \frac{2\gamma}{\gamma+1}\left(M_1^2\sin^2\beta - 1\right)`, vars: [[T`p_1, p_2`, "pressure before and after the shock", T`\mathrm{Pa}`]] } }),
      st("Too steep: detached shock", "Beyond a maximum angle no attached shock exists: a curved bow shock stands in front of the body instead.", an("oblique", { M: 2, th: 30 }, "th")),
      { title: "Solution", solution: { problem: "g-uni-oblique" } }] });
  L.push({ id: "L-nozzle", cat: "gas", level: "uni", title: "Expansions and nozzles", summary: "Accelerating supersonic flow: expansion fans and rocket nozzles.",
    steps: [
      st("Expansion fans", "Turn supersonic flow away from itself and it speeds up through a fan of weak waves, smoothly and without loss.", an("expansion", {}, "th"), { formula: { tex: T`\nu(M_2) = \nu(M_1) + \Delta\theta`, vars: [[T`\nu`, "Prandtl–Meyer function", T`^\circ`], [T`\Delta\theta`, "turning angle", T`^\circ`]] } }),
      st("Getting past Mach 1", "Subsonic flow speeds up in a narrowing duct, but supersonic flow speeds up in a widening one. A rocket nozzle narrows to a throat (Mach 1) and then widens.", an("nozzle", {}, "Me")),
      st("Area–Mach relation", "The area ratio fixes the exit Mach number.", an("nozzle", {}, "Me"), { formula: { tex: T`\frac{A}{A^*} = \frac{1}{M}\left[\frac{2}{\gamma+1}\left(1 + \frac{\gamma-1}{2}M^2\right)\right]^{\frac{\gamma+1}{2(\gamma-1)}}`, vars: [["A", "local area", T`\mathrm{m^2}`], [T`A^*`, "throat area", T`\mathrm{m^2}`], ["M", "local Mach number", ""], [T`\gamma`, "ratio of specific heats", ""]] } }),
      { title: "Solution", solution: { problem: "g-uni-nozzle" } }] });
  FS.LESSONS = L;
  FS.LESSON_CATS = [["flow", "Flow & heat"], ["struct", "Structures"], ["mag", "Magnets"], ["gas", "Supersonic"]];
  FS.newLesson = () => ({ id: "my-" + Date.now().toString(36), mine: true, cat: "struct", level: "hs", title: "My lesson", summary: "",
    steps: [{ title: "Introduction", text: "Write your explanation here. Use $\\sigma = F/A$ for inline math or $$\\sigma_h = \\frac{p r}{t}$$ on its own line.", anim: { type: "vessel", params: FS.animDefaults("vessel"), slider: "p" } },
      { title: "Solution", solution: { title: "", story: "", given: [], ask: "", unit: "", answer: 1, tol: 0.02, formulas: [], steps: [], result: "", explain: "" } }] });
})(FS);
if (typeof module !== "undefined") module.exports = FS;
