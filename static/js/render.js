/* render.js - canvas drawing: grid, sketch, mesh, field raster, streamlines */
var FS = (typeof FS !== "undefined") ? FS : {};
(function (FS) {
  "use strict";
  FS.FLOW_COLOR = { wall: "#1a2330", moving: "#2e7d32", inlet: "#1565c0", outlet: "#c62828", slip: "#7b1fa2" };
  FS.HEAT_COLOR = { insulated: null, temperature: "#ff7043", flux: "#fbc02d", convection: "#26c6da" };

  // ------------------------------------------------------- colour maps
  const CM = {
    viridis: [[68, 1, 84], [72, 40, 120], [62, 74, 137], [49, 104, 142], [38, 130, 142], [31, 158, 137], [53, 183, 121], [110, 206, 88], [181, 222, 43], [253, 231, 37]],
    inferno: [[0, 0, 4], [31, 12, 72], [85, 15, 109], [136, 34, 106], [186, 54, 85], [227, 89, 51], [249, 140, 10], [249, 201, 50], [252, 255, 164]],
    coolwarm: [[59, 76, 192], [98, 130, 234], [141, 176, 254], [184, 208, 249], [221, 221, 221], [245, 196, 173], [244, 154, 123], [222, 96, 77], [180, 4, 38]],
    turbo: [[48, 18, 59], [70, 98, 216], [54, 170, 249], [26, 228, 182], [114, 254, 94], [200, 239, 52], [250, 186, 57], [246, 107, 25], [202, 42, 4], [122, 4, 3]],
    gray: [[12, 12, 12], [245, 245, 245]],
  };
  FS.CMAPS = Object.keys(CM);
  /* 256-entry LUT, optionally quantised into n colour bands */
  FS.lutBanded = function (name, bands) {
    const L = FS.lut(name);
    if (!(bands > 1)) return L;
    const out = new Uint8ClampedArray(256 * 3);
    for (let i = 0; i < 256; i++) { const k = Math.min(255, Math.round((Math.floor(i * bands / 256) + 0.5) * 256 / bands)); for (let j = 0; j < 3; j++) out[3 * i + j] = L[3 * k + j]; }
    return out;
  };
  /* colour range of a field: auto (data), symmetric about 0, or custom [lo, hi] */
  FS.fieldRange = function (s, name, mode, custom) {
    const f = s.field(name); let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < f.length; i++) { if (f[i] < lo) lo = f[i]; if (f[i] > hi) hi = f[i]; }
    const sym = mode === "sym" || (mode !== "auto" && mode !== "custom" && FS.FIELD_INFO[name].sym);
    if (sym) { const a = Math.max(Math.abs(lo), Math.abs(hi)); lo = -a; hi = a; }
    if (mode === "custom" && custom && isFinite(custom[0]) && isFinite(custom[1]) && custom[1] > custom[0]) { lo = custom[0]; hi = custom[1]; }
    if (hi - lo < 1e-30) hi = lo + 1;
    return [lo, hi];
  };
  FS.lut = function (name) {
    const c = CM[name], out = new Uint8ClampedArray(256 * 3);
    for (let i = 0; i < 256; i++) {
      const t = i / 255 * (c.length - 1), k = Math.min(c.length - 2, Math.floor(t)), f = t - k;
      for (let j = 0; j < 3; j++) out[3 * i + j] = c[k][j] + f * (c[k + 1][j] - c[k][j]);
    }
    return out;
  };
  FS.FIELD_INFO = {
    speed: { label: "|u|", cmap: "viridis" }, u: { label: "u", cmap: "coolwarm", sym: true }, v: { label: "v", cmap: "coolwarm", sym: true },
    p: { label: "p", cmap: "coolwarm" }, T: { label: "T", cmap: "inferno" }, vort: { label: "ω", cmap: "coolwarm", sym: true },
  };

  // ---------------------------------------------------------- view
  class View {
    constructor() { this.cx = 0.5; this.cy = 0.5; this.s = 300; this.W = 1; this.H = 1; this.dpr = 1; }
    sx(x) { return this.W / 2 + (x - this.cx) * this.s; }
    sy(y) { return this.H / 2 - (y - this.cy) * this.s; }
    wx(px) { return this.cx + (px - this.W / 2) / this.s; }
    wy(py) { return this.cy - (py - this.H / 2) / this.s; }
    fit(lo, hi, pad, top, bottom) {
      pad = pad == null ? 0.08 : pad; top = top == null ? 44 : top; bottom = bottom == null ? 12 : bottom;
      const w = Math.max(hi[0] - lo[0], 1e-9), h = Math.max(hi[1] - lo[1], 1e-9);
      const Ha = Math.max(40, this.H - top - bottom);
      this.s = Math.min(this.W / (w * (1 + 2 * pad)), Ha / (h * (1 + 2 * pad)));
      this.cx = (lo[0] + hi[0]) / 2;
      // centre of the free band [top, H-bottom] maps to the domain centre
      this.cy = (lo[1] + hi[1]) / 2 + ((top + (this.H - bottom)) / 2 - this.H / 2) / this.s;
    }
    key() { return [this.cx, this.cy, this.s, this.W, this.H, this.dpr].join(","); }
  }
  FS.View = View;

  FS.niceStep = function (target) {
    const p = Math.pow(10, Math.floor(Math.log10(target))), m = target / p;
    return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p;
  };

  FS.drawGrid = function (ctx, v, step) {
    const x0 = v.wx(0), x1 = v.wx(v.W), y0 = v.wy(v.H), y1 = v.wy(0);
    ctx.lineWidth = 1;
    const major = step * 5;
    for (const [st, col] of [[step, "#eef2f5"], [major, "#d8e0e7"]]) {
      if (st * v.s < 6) continue;
      ctx.strokeStyle = col; ctx.beginPath();
      for (let x = Math.ceil(x0 / st) * st; x <= x1; x += st) { const X = Math.round(v.sx(x)) + 0.5; ctx.moveTo(X, 0); ctx.lineTo(X, v.H); }
      for (let y = Math.ceil(y0 / st) * st; y <= y1; y += st) { const Y = Math.round(v.sy(y)) + 0.5; ctx.moveTo(0, Y); ctx.lineTo(v.W, Y); }
      ctx.stroke();
    }
    // axes
    ctx.strokeStyle = "#9fb0bf"; ctx.lineWidth = 1.2; ctx.beginPath();
    ctx.moveTo(v.sx(0), 0); ctx.lineTo(v.sx(0), v.H); ctx.moveTo(0, v.sy(0)); ctx.lineTo(v.W, v.sy(0)); ctx.stroke();
    ctx.fillStyle = "#8696a5"; ctx.font = "11px system-ui";
    const lab = (x) => +x.toPrecision(6) + "";
    for (let x = Math.ceil(x0 / major) * major; x <= x1; x += major) ctx.fillText(lab(x), v.sx(x) + 3, v.H - 4);
    for (let y = Math.ceil(y0 / major) * major; y <= y1; y += major) ctx.fillText(lab(y), 3, v.sy(y) - 3);
  };

  function entPath(ctx, v, e) {
    const n = e.curved() ? Math.max(24, Math.ceil(Math.abs(e.kind === "circle" ? 2 * Math.PI : e.sweep) * 24)) : 1;
    for (let k = 0; k <= n; k++) { const p = e.point(k / n); if (k) ctx.lineTo(v.sx(p[0]), v.sy(p[1])); else ctx.moveTo(v.sx(p[0]), v.sy(p[1])); }
  }
  FS.entPath = entPath;

  FS.drawSketch = function (ctx, v, sk, opt) {
    opt = opt || {};
    const sel = opt.sel || [];
    for (const e of sk.entities) {
      if (opt.thin) break;                   // results view: no BC bands over the field
      const hc = FS.HEAT_COLOR[e.bc.heat];
      if (hc) { ctx.strokeStyle = hc; ctx.globalAlpha = 0.6; ctx.lineWidth = 10; ctx.lineCap = "butt"; ctx.beginPath(); entPath(ctx, v, e); ctx.stroke(); ctx.globalAlpha = 1; }
    }
    for (const e of sk.entities) {
      if (sel.includes(e)) { ctx.strokeStyle = "#ff9800"; ctx.lineWidth = 8; ctx.lineCap = "round"; ctx.beginPath(); entPath(ctx, v, e); ctx.stroke(); }
      ctx.strokeStyle = FS.FLOW_COLOR[e.bc.flow]; ctx.lineWidth = opt.thin ? 2 : 3; ctx.lineCap = "round";
      ctx.beginPath(); entPath(ctx, v, e); ctx.stroke();
    }
    if (opt.thin) return drawLabels(ctx, v, sk, opt);   // results view: outlines only
    // vertices
    const ends = [];
    for (const e of sk.entities) { const ep = e.endpoints(); if (ep) ends.push(ep[0], ep[1]); }
    const tol = 1e-6 * sk.scale();
    for (let i = 0; i < ends.length; i++) {
      let c = 0; for (let j = 0; j < ends.length; j++) if (Math.hypot(ends[i][0] - ends[j][0], ends[i][1] - ends[j][1]) <= tol) c++;
      const X = v.sx(ends[i][0]), Y = v.sy(ends[i][1]);
      ctx.fillStyle = "#1a2330"; ctx.beginPath(); ctx.arc(X, Y, 3.5, 0, 7); ctx.fill();
      if (c !== 2) { ctx.strokeStyle = "#e53935"; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(X, Y, 10, 0, 7); ctx.stroke(); }
    }
    for (const e of sk.entities) if (e.kind !== "line") { const X = v.sx(e.c[0]), Y = v.sy(e.c[1]); ctx.strokeStyle = "#8696a5"; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(X - 5, Y); ctx.lineTo(X + 5, Y); ctx.moveTo(X, Y - 5); ctx.lineTo(X, Y + 5); ctx.stroke(); }
    drawLabels(ctx, v, sk, opt);
  };
  function drawLabels(ctx, v, sk, opt) {
    if (opt.labels) {
      const placed = [];
      ctx.font = "600 12px system-ui"; ctx.textBaseline = "middle";
      for (const e of sk.entities) {
        let t = "";
        if (e.bc.flow !== "wall") t += e.bc.flow + (e.bc.flow === "moving" || e.bc.flow === "inlet" ? " " + e.bc.flowVal[0] + (e.bc.flow === "moving" ? "," + e.bc.flowVal[1] : "") : "");
        if (e.bc.heat !== "insulated") t += (t ? " · " : "") + ({ temperature: "T=" + e.bc.heatVal[0], flux: "q=" + e.bc.heatVal[0], convection: "h=" + e.bc.heatVal[0] + ",T∞=" + e.bc.heatVal[1] })[e.bc.heat];
        if (!t) continue;
        const p = e.point(e.kind === "circle" ? 0.125 : 0.5), X = v.sx(p[0]) + 8, Y = v.sy(p[1]) - 12;
        const w = ctx.measureText(t).width + 10;
        // one label per spot: skip labels that would overlap one already drawn (e.g. many fin edges)
        const box = [X - 5, Y - 9, X - 5 + w, Y + 9];
        if (placed.some((b) => (box[0] < b[2] && b[0] < box[2] && box[1] < b[3] && b[1] < box[3]) ||
          (b.t === t && Math.hypot(b[0] - box[0], b[1] - box[1]) < 90))) continue;   // same label nearby
        box.t = t; placed.push(box);
        ctx.fillStyle = "rgba(255,255,255,.88)"; ctx.fillRect(X - 5, Y - 9, w, 18);
        ctx.fillStyle = FS.FLOW_COLOR[e.bc.flow]; ctx.fillText(t, X, Y);
      }
      ctx.textBaseline = "alphabetic";
    }
  };

  FS.drawMesh = function (ctx, v, m, cells) {
    const X = m.X, c = m.conn;
    if (cells) {
      const cols = [null, "rgba(249,175,80,.55)", "rgba(229,80,70,.75)"];
      for (let e = 0; e < m.nt; e++) {
        const k = m.cls[e]; if (!k) continue;
        ctx.fillStyle = cols[k]; ctx.beginPath();
        for (let i = 0; i < 3; i++) { const n = c[6 * e + i]; ctx[i ? "lineTo" : "moveTo"](v.sx(X[2 * n]), v.sy(X[2 * n + 1])); }
        ctx.fill();
      }
    }
    ctx.strokeStyle = "rgba(40,60,80,.45)"; ctx.lineWidth = 0.7; ctx.beginPath();
    for (let e = 0; e < m.nt; e++) {
      const a = c[6 * e], b = c[6 * e + 1], d = c[6 * e + 2];
      ctx.moveTo(v.sx(X[2 * a]), v.sy(X[2 * a + 1])); ctx.lineTo(v.sx(X[2 * b]), v.sy(X[2 * b + 1])); ctx.lineTo(v.sx(X[2 * d]), v.sy(X[2 * d + 1])); ctx.closePath();
    }
    ctx.stroke();
  };

  /* software raster of a P2 nodal field (4 linear sub-triangles / element) */
  FS.rasterField = function (v, s, name, opt) {
    opt = Array.isArray(opt) ? { range: opt } : (opt || {});
    const m = s.m, f = s.field(name), info = FS.FIELD_INFO[name];
    const [lo, hi] = opt.range || FS.fieldRange(s, name);
    const dpr = v.dpr, W = Math.max(1, Math.round(v.W * dpr)), H = Math.max(1, Math.round(v.H * dpr));
    const img = new ImageData(W, H), buf = new Uint32Array(img.data.buffer);
    const lut = FS.lutBanded(opt.cmap || info.cmap, opt.bands), lut32 = new Uint32Array(256);
    for (let i = 0; i < 256; i++) lut32[i] = (255 << 24) | (lut[3 * i + 2] << 16) | (lut[3 * i + 1] << 8) | lut[3 * i];
    const X = m.X, sc = 255 / (hi - lo);
    const SUB = [[0, 3, 5], [3, 1, 4], [5, 4, 2], [3, 4, 5]];
    const px = new Float64Array(3), py = new Float64Array(3), pv = new Float64Array(3);
    for (let e = 0; e < m.nt; e++) for (const sub of SUB) {
      for (let k = 0; k < 3; k++) { const n = m.conn[6 * e + sub[k]]; px[k] = v.sx(X[2 * n]) * dpr; py[k] = v.sy(X[2 * n + 1]) * dpr; pv[k] = (f[n] - lo) * sc; }
      const minx = Math.max(0, Math.floor(Math.min(px[0], px[1], px[2]))), maxx = Math.min(W - 1, Math.ceil(Math.max(px[0], px[1], px[2])));
      const miny = Math.max(0, Math.floor(Math.min(py[0], py[1], py[2]))), maxy = Math.min(H - 1, Math.ceil(Math.max(py[0], py[1], py[2])));
      if (minx > maxx || miny > maxy) continue;
      const d = (py[1] - py[2]) * (px[0] - px[2]) + (px[2] - px[1]) * (py[0] - py[2]);
      if (Math.abs(d) < 1e-12) continue;
      const id = 1 / d;
      for (let y = miny; y <= maxy; y++) {
        const yc = y + 0.5;
        for (let x = minx; x <= maxx; x++) {
          const xc = x + 0.5;
          const l0 = ((py[1] - py[2]) * (xc - px[2]) + (px[2] - px[1]) * (yc - py[2])) * id;
          const l1 = ((py[2] - py[0]) * (xc - px[2]) + (px[0] - px[2]) * (yc - py[2])) * id;
          const l2 = 1 - l0 - l1;
          if (l0 < -1e-6 || l1 < -1e-6 || l2 < -1e-6) continue;
          let c = l0 * pv[0] + l1 * pv[1] + l2 * pv[2];
          c = c < 0 ? 0 : c > 255 ? 255 : c;
          buf[y * W + x] = lut32[c | 0];
        }
      }
    }
    return { img, lo, hi, W, H };
  };

  /* evenly-spaced streamlines in world coordinates */
  FS.streamlines = function (s, density) {
    const m = s.m;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < m.nv; i++) { x0 = Math.min(x0, m.X[2 * i]); x1 = Math.max(x1, m.X[2 * i]); y0 = Math.min(y0, m.X[2 * i + 1]); y1 = Math.max(y1, m.X[2 * i + 1]); }
    const L = Math.max(x1 - x0, y1 - y0), d = L / (density || 28);
    const occ = new Map(), oc = d * 0.5;
    const okey = (x, y) => Math.floor((x - x0) / oc) * 100003 + Math.floor((y - y0) / oc);
    const uv = (x, y) => { const l = s.locate(x, y); if (!l) return null; const [e, xi, eta] = l; const [N] = FS.p2(xi, eta); let u = 0, w = 0; for (let i = 0; i < 6; i++) { const n = m.conn[6 * e + i]; u += N[i] * s.U[s.ou + n]; w += N[i] * s.U[s.ov + n]; } return [u, w]; };
    let vmax = 0; for (let i = 0; i < m.n2; i++) vmax = Math.max(vmax, Math.hypot(s.U[s.ou + i], s.U[s.ov + i]));
    const SLOW = 0.03;   // below 3 % of the peak speed a streamline's direction is noise: arrows show it instead
    if (vmax === 0) return [];
    const lines = [];
    const trace = (sx, sy, dir) => {
      const pts = []; let x = sx, y = sy; const local = new Set();
      for (let k = 0; k < 600; k++) {
        const a = uv(x, y); if (!a) break;
        const sp = Math.hypot(a[0], a[1]); if (sp < SLOW * vmax) break;   // stop in near-stagnant flow
        const h = d * 0.2;
        const xm = x + dir * 0.5 * h * a[0] / sp, ym = y + dir * 0.5 * h * a[1] / sp;
        const b = uv(xm, ym); if (!b) break;
        const sb = Math.hypot(b[0], b[1]); if (sb < 1e-9) break;
        x += dir * h * b[0] / sb; y += dir * h * b[1] / sb;
        const kk = okey(x, y);
        if (occ.has(kk) && !local.has(kk)) break;
        local.add(kk); pts.push([x, y]);
      }
      return [pts, local];
    };
    for (let gy = y0 + d / 2; gy < y1; gy += d) for (let gx = x0 + d / 2; gx < x1; gx += d) {
      if (occ.has(okey(gx, gy)) || !s.locate(gx, gy)) continue;
      { const a0 = uv(gx, gy); if (!a0 || Math.hypot(a0[0], a0[1]) < SLOW * vmax) continue; }
      const [f, lf] = trace(gx, gy, 1), [b, lb] = trace(gx, gy, -1);
      const line = b.reverse().concat([[gx, gy]], f);
      if (line.length < 6) continue;
      for (const k of lf) occ.set(k, 1); for (const k of lb) occ.set(k, 1); occ.set(okey(gx, gy), 1);
      lines.push(line);
    }
    return lines;
  };

  /* ---------------------------------------------------------------- vector arrows
     kind "vel": velocity u;  kind "heat": conductive heat flux q = -kappa grad T (central
     differences of the interpolated temperature).  Arrows sit on a screen-space grid (spacing px);
     length, thickness and opacity grow with |vector| / max, so slow regions show small faint arrows. */
  FS.vectorAt = function (s, kind, x, y, eps) {
    if (!s.locate(x, y)) return null;
    if (kind === "heat") {
      const T = (a, b) => s.evaluate(a, b, "T"), k = (s.ph && s.ph.kappa) || (s.sk && s.sk.physics.kappa) || 1;
      let gx, gy;
      const tx1 = T(x + eps, y), tx0 = T(x - eps, y), ty1 = T(x, y + eps), ty0 = T(x, y - eps), t0 = T(x, y);
      gx = isFinite(tx1) && isFinite(tx0) ? (tx1 - tx0) / (2 * eps) : isFinite(tx1) ? (tx1 - t0) / eps : (t0 - tx0) / eps;
      gy = isFinite(ty1) && isFinite(ty0) ? (ty1 - ty0) / (2 * eps) : isFinite(ty1) ? (ty1 - t0) / eps : (t0 - ty0) / eps;
      return isFinite(gx) && isFinite(gy) ? [-k * gx, -k * gy] : null;
    }
    return [s.evaluate(x, y, "u"), s.evaluate(x, y, "v")];
  };
  FS.vectorMax = function (s, kind) {     // robust peak over the whole domain (98th percentile), cached
    s._vmax = s._vmax || {};
    const key = kind + ":" + (s.frame || 0);
    if (s._vmax[key]) return s._vmax[key];
    const m = s.m; let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < m.nv; i++) { x0 = Math.min(x0, m.X[2 * i]); x1 = Math.max(x1, m.X[2 * i]); y0 = Math.min(y0, m.X[2 * i + 1]); y1 = Math.max(y1, m.X[2 * i + 1]); }
    const n = 90, eps = 1e-3 * Math.hypot(x1 - x0, y1 - y0), mags = [];
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const v = FS.vectorAt(s, kind, x0 + (i + 0.5) * (x1 - x0) / n, y0 + (j + 0.5) * (y1 - y0) / n, eps);
      if (v) mags.push(Math.hypot(v[0], v[1]));
    }
    mags.sort((a, b) => a - b);
    return (s._vmax[key] = mags.length ? Math.max(mags[Math.floor(0.98 * (mags.length - 1))], 1e-30) : 1);
  };
  FS.drawArrows = function (ctx, v, s, opt) {
    const kind = opt.kind || "vel", sp = opt.spacing || 36, sc = opt.scale || 1, vmax = FS.vectorMax(s, kind);
    const eps = 0.15 * sp / v.s, dark = opt.color === "dark";
    const fg = dark ? "20,28,36" : "255,255,255", halo = dark ? "255,255,255" : "0,0,0";
    ctx.lineCap = "round"; ctx.lineJoin = "round";
    const ox = ((v.sx(0) % sp) + sp) % sp, oy = ((v.sy(0) % sp) + sp) % sp;   // grid fixed to the world while panning
    for (let py = oy - sp / 2; py < v.H + sp; py += sp) for (let px = ox - sp / 2; px < v.W + sp; px += sp) {
      const wx = v.wx(px), wy = v.wy(py), a = FS.vectorAt(s, kind, wx, wy, eps);
      if (!a) continue;
      const mag = Math.hypot(a[0], a[1]); if (!(mag > 0.004 * vmax)) continue;
      const r = Math.min(1.25, mag / vmax);
      const L = (opt.mode === "equal" ? 0.78 : 0.18 + 0.72 * Math.min(1, r)) * sp * sc;
      const w = (0.7 + 2.3 * Math.min(1, r)) * Math.sqrt(sc), alpha = opt.mode === "equal" ? 0.85 : 0.35 + 0.65 * Math.min(1, r);
      const ux = a[0] / mag, uy = -a[1] / mag, hl = Math.min(L * 0.42, 4 + 3.2 * w);
      const x0 = px - ux * L / 2, y0 = py - uy * L / 2, x1 = px + ux * L / 2, y1 = py + uy * L / 2;
      const bx = x1 - ux * hl * 0.8, by = y1 - uy * hl * 0.8, nx = -uy, ny = ux, hw = hl * 0.55;
      for (const [col, extra, al] of [[halo, 2.2, alpha * 0.45], [fg, 0, alpha]]) {
        ctx.strokeStyle = `rgba(${col},${al})`; ctx.fillStyle = ctx.strokeStyle; ctx.lineWidth = w + extra;
        ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(bx, by); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(bx + nx * hw, by + ny * hw); ctx.lineTo(bx - nx * hw, by - ny * hw); ctx.closePath();
        if (extra) ctx.stroke(); ctx.fill();
      }
    }
  };
  /* contour lines by marching over the 4 linear sub-triangles of each element (world segments) */
  FS.isolines = function (s, name, lo, hi, n) {
    const m = s.m, f = s.field(name), X = m.X, out = [];
    const SUB = [[0, 3, 5], [3, 1, 4], [5, 4, 2], [3, 4, 5]];
    for (let l = 1; l <= n; l++) {
      const c = lo + (hi - lo) * l / (n + 1);
      for (let e = 0; e < m.nt; e++) for (const sub of SUB) {
        const id = sub.map((k) => m.conn[6 * e + k]), pts = [];
        for (let i = 0; i < 3; i++) {
          const a = id[i], b = id[(i + 1) % 3], fa = f[a] - c, fb = f[b] - c;
          if ((fa < 0) !== (fb < 0)) { const t = fa / (fa - fb); pts.push(X[2 * a] + t * (X[2 * b] - X[2 * a]), X[2 * a + 1] + t * (X[2 * b + 1] - X[2 * a + 1])); }
        }
        if (pts.length === 4) out.push(pts);
      }
    }
    return out;
  };
  FS.drawIsolines = function (ctx, v, segs, color) {
    ctx.strokeStyle = color; ctx.lineWidth = 1; ctx.beginPath();
    for (const p of segs) { ctx.moveTo(v.sx(p[0]), v.sy(p[1])); ctx.lineTo(v.sx(p[2]), v.sy(p[3])); }
    ctx.stroke();
  };

  FS.drawStreamlines = function (ctx, v, lines, color) {
    ctx.strokeStyle = color || "rgba(255,255,255,.85)"; ctx.fillStyle = ctx.strokeStyle; ctx.lineWidth = 1.2;
    for (const L of lines) {
      ctx.beginPath();
      L.forEach((p, i) => ctx[i ? "lineTo" : "moveTo"](v.sx(p[0]), v.sy(p[1])));
      ctx.stroke();
      const k = L.length >> 1, a = L[k], b = L[Math.min(L.length - 1, k + 1)];
      const ang = Math.atan2(-(b[1] - a[1]), b[0] - a[0]), X = v.sx(b[0]), Y = v.sy(b[1]);
      ctx.beginPath(); ctx.moveTo(X, Y);
      ctx.lineTo(X - 7 * Math.cos(ang - 0.45), Y - 7 * Math.sin(ang - 0.45));
      ctx.lineTo(X - 7 * Math.cos(ang + 0.45), Y - 7 * Math.sin(ang + 0.45)); ctx.closePath(); ctx.fill();
    }
  };
})(FS);

