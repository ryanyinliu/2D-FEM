/* Copyright (c) 2026 Ryan Liu. All rights reserved. Multiphysics Studio Student - proprietary; see LICENSE.md.
   Copying, redistributing or reselling this file or the app is prohibited without written permission. */
/* render.js - canvas drawing: grid, sketch, mesh, field raster, streamlines */
var FS = (typeof FS !== "undefined") ? FS : {};
(function (FS) {
  "use strict";
  FS.FLOW_COLOR = { wall: "#1a2330", moving: "#2e7d32", rotating: "#00897b", inlet: "#1565c0", flowrate: "#0277bd", pressure: "#ad1457", outlet: "#c62828", slip: "#7b1fa2", periodic: "#6d4c41" };
  FS.HEAT_COLOR = { insulated: null, temperature: "#ff7043", flux: "#fbc02d", convection: "#26c6da", radiation: "#ab47bc", convrad: "#5c6bc0" };

  // ------------------------------------------------------- colour maps
  const CM = {
    viridis: [[68, 1, 84], [72, 40, 120], [62, 74, 137], [49, 104, 142], [38, 130, 142], [31, 158, 137], [53, 183, 121], [110, 206, 88], [181, 222, 43], [253, 231, 37]],
    inferno: [[0, 0, 4], [31, 12, 72], [85, 15, 109], [136, 34, 106], [186, 54, 85], [227, 89, 51], [249, 140, 10], [249, 201, 50], [252, 255, 164]],
    coolwarm: [[59, 76, 192], [98, 130, 234], [141, 176, 254], [184, 208, 249], [221, 221, 221], [245, 196, 173], [244, 154, 123], [222, 96, 77], [180, 4, 38]],
    turbo: [[48, 18, 59], [70, 98, 216], [54, 170, 249], [26, 228, 182], [114, 254, 94], [200, 239, 52], [250, 186, 57], [246, 107, 25], [202, 42, 4], [122, 4, 3]],
    plasma: [[13, 8, 135], [84, 2, 163], [139, 10, 165], [185, 50, 137], [219, 92, 104], [244, 136, 73], [254, 188, 43], [240, 249, 33]],
    magma: [[0, 0, 4], [28, 16, 68], [79, 18, 123], [129, 37, 129], [181, 54, 122], [229, 80, 100], [251, 135, 97], [254, 194, 135], [252, 253, 191]],
    phind: [[198, 32, 38], [236, 98, 36], [248, 178, 38], [236, 222, 56], [150, 200, 60], [52, 164, 76], [30, 140, 150], [42, 96, 184], [74, 56, 160], [104, 34, 128]],   // universal indicator: pH 1 red … 7 green … 14 violet
    spectral: [[94, 79, 162], [50, 136, 189], [102, 194, 165], [171, 221, 164], [230, 245, 152], [254, 224, 139], [253, 174, 97], [244, 109, 67], [213, 62, 79], [158, 1, 66]],
    rainbow: [[110, 64, 170], [64, 92, 228], [26, 160, 240], [40, 210, 190], [80, 235, 110], [190, 240, 60], [255, 200, 40], [255, 120, 30], [230, 40, 40]],
    neon: [[20, 4, 60], [90, 0, 180], [200, 0, 220], [255, 40, 140], [255, 120, 40], [255, 220, 0], [140, 255, 90], [0, 255, 220]],
    gray: [[12, 12, 12], [245, 245, 245]],
    // perceptually even maps for transient results: thermal (navy → purple → red → yellow, cmocean-like)
    // for temperature, balance (blue → white → red) for pressure and vorticity
    thermal: [[4, 35, 51], [23, 51, 122], [85, 59, 157], [129, 79, 143], [175, 95, 130], [222, 112, 101], [249, 146, 66], [249, 196, 65], [232, 250, 91]],
    // a cool map (navy → blue → cyan → white), e.g. for the low-loss channels beside a hot-coloured high-loss one
    ice: [[6, 12, 34], [14, 38, 92], [22, 74, 150], [34, 118, 196], [64, 164, 222], [128, 206, 238], [214, 240, 250]],
    balance: [[24, 28, 67], [13, 77, 140], [50, 129, 176], [154, 182, 203], [241, 236, 236], [222, 154, 131], [188, 80, 58], [134, 21, 34], [60, 9, 18]],
  };
  FS.CMAPS = Object.keys(CM);
  /* 256-entry LUT, optionally quantised into n colour bands */
  /* vibrance: 0 natural, 1 vivid, 2 neon (saturation boost in HSL, slight midtone lift) */
  function vivid(L, level) {
    if (!level) return L;
    const out = new Uint8ClampedArray(L.length), sat = level === 1 ? 1.35 : 1.75, lift = level === 1 ? 0.04 : 0.09;
    for (let i = 0; i < L.length; i += 3) {
      const r = L[i] / 255, g = L[i + 1] / 255, b = L[i + 2] / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b);
      let l = (mx + mn) / 2, sv = mx === mn ? 0 : (l > 0.5 ? (mx - mn) / (2 - mx - mn) : (mx - mn) / (mx + mn)), h = 0;
      if (mx !== mn) { const d = mx - mn; h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h /= 6; }
      sv = Math.min(1, sv * sat); l = Math.min(1, l + lift * Math.sin(Math.PI * l));
      const q = l < 0.5 ? l * (1 + sv) : l + sv - l * sv, pp = 2 * l - q;
      const hue = (t) => { t = (t + 1) % 1; return t < 1 / 6 ? pp + (q - pp) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? pp + (q - pp) * (2 / 3 - t) * 6 : pp; };
      out[i] = 255 * (sv ? hue(h + 1 / 3) : l); out[i + 1] = 255 * (sv ? hue(h) : l); out[i + 2] = 255 * (sv ? hue(h - 1 / 3) : l);
    }
    return out;
  }
  FS.lutBanded = function (name, bands, vibrance) {
    const L = vivid(FS.lut(name), vibrance | 0);
    if (!(bands > 1)) return L;
    const out = new Uint8ClampedArray(256 * 3);
    for (let i = 0; i < 256; i++) { const k = Math.min(255, Math.round((Math.floor(i * bands / 256) + 0.5) * 256 / bands)); for (let j = 0; j < 3; j++) out[3 * i + j] = L[3 * k + j]; }
    return out;
  };
  /* colour range of a field: auto (data), symmetric about 0, or custom [lo, hi] */
  FS.fieldRange = function (s, name, mode, custom) {
    let lo = Infinity, hi = -Infinity;
    // transient results: one scale for the whole run, so a colour means the same value in every frame
    if (mode === "run" && s.frames && s.frames.length > 1) [lo, hi] = FS.runRange(s, name);
    else { const f = s.field(name); for (let i = 0; i < f.length; i++) { if (f[i] < lo) lo = f[i]; if (f[i] > hi) hi = f[i]; } }
    const sym = mode === "sym" || (mode !== "auto" && mode !== "custom" && FS.FIELD_INFO[name].sym);
    if (sym) { const a = Math.max(Math.abs(lo), Math.abs(hi)); lo = -a; hi = a; }
    if (mode === "custom" && custom && isFinite(custom[0]) && isFinite(custom[1]) && custom[1] > custom[0]) { lo = custom[0]; hi = custom[1]; }
    else if (mode === "run" && hi - lo > 1e-12 * Math.max(Math.abs(lo), Math.abs(hi), 1e-30)) [lo, hi] = FS.niceRangeQ(lo, hi, 8, FS.FIELD_INFO[name].q);   // tidy limits for the run scale
    if (hi - lo < 1e-30) hi = lo + 1;
    return [lo, hi];
  };
  /* tidy limits and tick values in the units the user sees (20, 30, 40 °C rather than 293.15, 303.15 K) */
  const toD = (v, q) => (FS.U && q ? FS.U.toDisp(v, q) : v), fromD = (v, q) => (FS.U && q ? FS.U.fromDisp(v, q) : v);
  FS.niceRangeQ = function (lo, hi, n, q) {
    const a = toD(lo, q), b = toD(hi, q), [x, y, st] = FS.niceRange(Math.min(a, b), Math.max(a, b), n);
    const X = fromD(x, q), Y = fromD(y, q);
    return [Math.min(X, Y), Math.max(X, Y), st];
  };
  FS.ticksQ = function (lo, hi, n, q) {
    const a = toD(lo, q), b = toD(hi, q), l = Math.min(a, b), h = Math.max(a, b), st = FS.niceRange(l, h, n)[2], out = [];
    // a step below the numbers' resolution would never advance or would give thousands of ticks: give none instead
    if (st > 0 && (h - l) / st < 1000 && st > 1e-12 * Math.max(Math.abs(l), Math.abs(h)))
      for (let v = Math.ceil(l / st - 1e-9) * st; v <= h + 1e-9 * Math.max(Math.abs(h), st) && out.length < 1000; v += st) out.push(fromD(+v.toPrecision(12), q));
    return out;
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
    speed: { label: "|u|", cmap: "plasma", q: "velocity" }, u: { label: "u", cmap: "coolwarm", sym: true, q: "velocity" }, v: { label: "v", cmap: "coolwarm", sym: true, q: "velocity" },
    p: { label: "p", cmap: "balance", q: "pressure" }, diss: { label: "Φ", cmap: "inferno", q: "volheat" }, T: { label: "T", cmap: "thermal", q: "temperature" }, vort: { label: "ω", cmap: "balance", sym: true, q: "rate" }, nut: { label: "ν_t/ν", cmap: "viridis", q: "ratio" },
    bmag: { label: "|B|", cmap: "inferno", q: "flux" }, bx: { label: "Bₓ", cmap: "balance", sym: true, q: "flux" }, by: { label: "B_y", cmap: "balance", sym: true, q: "flux" }, az: { label: "A_z", cmap: "balance", q: "vecpot" }, jz: { label: "J_z", cmap: "balance", sym: true, q: "curdens" },
    vm: { label: "σvM", cmap: "turbo", q: "stress" }, disp: { label: "|u|", cmap: "viridis", q: "length" }, ux: { label: "uₓ", cmap: "coolwarm", sym: true, q: "length" }, uy: { label: "u_y", cmap: "coolwarm", sym: true, q: "length" },
    sxx: { label: "σₓ", cmap: "balance", q: "stress" }, syy: { label: "σ_y", cmap: "balance", q: "stress" }, sxy: { label: "τ", cmap: "balance", q: "stress" }, s1: { label: "σ₁", cmap: "balance", q: "stress" }, s2: { label: "σ₂", cmap: "balance", q: "stress" }, stt: { label: "σθ", cmap: "balance", q: "stress" }, sf: { label: "SF", cmap: "rainbow", q: "ratio" },
    mach: { label: "M", cmap: "turbo", q: "ratio" }, rho: { label: "ρ", cmap: "viridis", q: "density" }, schlieren: { label: "schlieren", cmap: "gray", q: "ratio" }, pt: { label: "p₀", cmap: "magma", q: "pressure" },
    // reacting gas
    hrr: { label: "q̇", cmap: "inferno", q: "volheat" }, Yf: { label: "Y_F", cmap: "viridis", q: "ratio" }, Yo: { label: "Y_O₂", cmap: "viridis", q: "ratio" }, Yp: { label: "Y_P", cmap: "magma", q: "ratio" },
    phi: { label: "φ", cmap: "coolwarm", q: "ratio" }, Z: { label: "Z", cmap: "viridis", q: "ratio" }, no: { label: "NO", cmap: "inferno", q: "ratio" }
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
      // at least 28 px on each side: edges next to the screen border stay easy to tap (and clear of edge gestures)
      this.s = Math.min(this.W / (w * (1 + 2 * pad)), Math.max(1e-9, this.W - 56) / w, Ha / (h * (1 + 2 * pad)));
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
    const lab = (x) => (Math.abs(x) < major * 1e-6 ? 0 : +FS.U.toDisp(x, "length").toPrecision(6)) + "";
    for (let x = Math.ceil(x0 / major) * major; x <= x1; x += major) ctx.fillText(lab(x), v.sx(x) + 3, v.H - 4);
    for (let y = Math.ceil(y0 / major) * major; y <= y1; y += major) ctx.fillText(lab(y), 3, v.sy(y) - 3);
    { const u = FS.U.label("length"); ctx.font = "600 11px system-ui"; const w = ctx.measureText(u).width; ctx.fillStyle = "rgba(255,255,255,.85)"; ctx.fillRect(v.W - w - 10, v.H - 32, w + 8, 15); ctx.fillStyle = "#5d6b7a"; ctx.fillText(u, v.W - w - 6, v.H - 20); }
  };

  function entPath(ctx, v, e) {
    const n = e.curved() ? Math.max(24, Math.ceil(Math.abs(e.kind === "circle" ? 2 * Math.PI : e.sweep) * 24)) : 1;
    for (let k = 0; k <= n; k++) { const p = e.point(k / n); if (k) ctx.lineTo(v.sx(p[0]), v.sy(p[1])); else ctx.moveTo(v.sx(p[0]), v.sy(p[1])); }
  }
  FS.entPath = entPath;

  /* closed areas filled with their material colour, named at their interior point */
  FS.matColor = function (mat) {
    if (!mat || mat.kind === "void") return null;
    let h = 0; const s = (mat.id || "") + (mat.name || ""); for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
    const pal = FS.MAT_COLORS[mat.kind] || FS.MAT_COLORS.solid;
    if (mat.id === "air") return "#d6ecff"; if (mat.id === "water") return "#a9d8ff";
    return pal[h % pal.length];
  };
  FS.drawRegions = function (ctx, v, sk, opt) {
    opt = opt || {};
    let R; try { R = FS.regions(sk); } catch (e) { return null; }
    const path = (P) => { P.forEach((q, i) => { const X = v.sx(q[0]), Y = v.sy(q[1]); if (i) ctx.lineTo(X, Y); else ctx.moveTo(X, Y); }); ctx.closePath(); };
    R.faces.forEach((f, i) => {
      const c = FS.matColor(f.mat);
      ctx.beginPath(); path(f.outer); for (const h of f.holes) path(h);
      if (c) { ctx.fillStyle = c; ctx.globalAlpha = opt.alpha == null ? 0.55 : opt.alpha; ctx.fill("evenodd"); ctx.globalAlpha = 1; }
      else { ctx.save(); ctx.clip("evenodd"); ctx.strokeStyle = "rgba(120,130,140,.35)"; ctx.lineWidth = 1; ctx.beginPath(); const [x0, y0, x1, y1] = [0, 0, v.W, v.H]; for (let k = -v.H; k < v.W; k += 10) { ctx.moveTo(x0 + k, y1); ctx.lineTo(x0 + k + v.H, y0); } ctx.stroke(); ctx.restore(); }
    });
    if (opt.labels !== false) FS.drawRegionLabels(ctx, v, R, opt.avoid || []);
    return R;
  };
  /* The area a material menu is about. Called twice: without a tag, under the edges and labels, it draws a lime
     tint with hatching and a black/white/lime outline (outer boundary and holes); with a tag, on top, it draws
     only the "Area N" tag, placed clear of the labels already drawn (avoid: their boxes). */
  FS.drawFaceHighlight = function (ctx, v, f, tag, avoid) {
    if (!f) return;
    const path = (P) => { P.forEach((q, i) => { const X = v.sx(q[0]), Y = v.sy(q[1]); if (i) ctx.lineTo(X, Y); else ctx.moveTo(X, Y); }); ctx.closePath(); };
    const all = () => { ctx.beginPath(); path(f.outer); for (const h of f.holes) path(h); };
    ctx.save();
    if (!tag) {
      all(); ctx.fillStyle = "rgba(174,234,0,.38)"; ctx.fill("evenodd");
      ctx.save(); all(); ctx.clip("evenodd"); ctx.strokeStyle = "rgba(85,139,47,.55)"; ctx.lineWidth = 2; ctx.beginPath();
      for (let k = -v.H; k < v.W; k += 14) { ctx.moveTo(k, v.H); ctx.lineTo(k + v.H, 0); }
      ctx.stroke(); ctx.restore();
      ctx.lineJoin = "round";
      for (const [w, c] of [[9, "#fff"], [6, "#111"], [3, FS.HL_COLOR]]) { all(); ctx.strokeStyle = c; ctx.lineWidth = w; ctx.stroke(); }
    } else {
      ctx.font = "700 12px system-ui"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      const w = ctx.measureText(tag).width + 16, X0 = v.sx(f.pt[0]), Y0 = v.sy(f.pt[1]), B = avoid || [];
      let X = X0, Y = Y0 - 24;
      for (const [dx, dy] of [[0, -24], [0, 24], [0, -48], [0, 48], [-w, 0], [w, 0]]) { X = X0 + dx; Y = Y0 + dy; if (!B.some((b) => X - w / 2 < b[2] && b[0] < X + w / 2 && Y - 10 < b[3] && b[1] < Y + 10)) break; }
      ctx.fillStyle = FS.HL_COLOR; ctx.strokeStyle = "#111"; ctx.lineWidth = 2; ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(X - w / 2, Y - 10, w, 20, 10); else ctx.rect(X - w / 2, Y - 10, w, 20);
      ctx.fill(); ctx.stroke(); ctx.fillStyle = "#111"; ctx.fillText(tag, X, Y + 0.5);
    }
    ctx.restore();
  };
  FS.drawRegionLabels = function (ctx, v, R, avoid) {
    {
      ctx.font = "600 11px system-ui, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      const boxes = avoid.slice();
      R.faces.forEach((f) => {
        const X = v.sx(f.pt[0]), Y = v.sy(f.pt[1]), name = f.mat.kind === "void" ? "Empty" : f.mat.name.replace(/ \(.*\)$/, "");
        const txt = name + (f.q ? " · " + FS.U.fmt(f.q, "volheat", 3) : ""), w = ctx.measureText(txt).width + 8;
        if (Math.abs(f.area) * v.s * v.s < w * 14 * 1.6) return;          // too small on screen to label
        const b = [X - w / 2, Y - 8, X + w / 2, Y + 8];
        if (boxes.some((q) => b[0] < q[2] && q[0] < b[2] && b[1] < q[3] && q[1] < b[3])) return;
        boxes.push(b);
        ctx.fillStyle = "rgba(255,255,255,.82)"; ctx.fillRect(b[0], b[1], w, 16);
        ctx.fillStyle = "#33414f"; ctx.fillText(txt, X, Y);
      });
      ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
    }
  };

  /* Boundary conditions as arrows on the sketch. Each edge gets a row of arrows: inflow / pressure / heat flux /
     structural loads point into the material, moving and rotating walls along the edge, supports get hatching or
     rollers. Arrow length follows the magnitude, relative to the largest value of the same kind in the model
     (so a 2 m/s inlet draws twice as long as a 1 m/s one), between 12 and 46 px. */
  FS.BC_STRUCT_COLOR = { disp: "#6a1b9a", pressure: "#c62828", traction: "#ef6c00", force: "#d84315", fixed: "#37474f", roller: "#37474f" };
  FS.bcArrowItems = function (sk) {
    const ph = sk.physics || {}, struct = !!(ph.struct && ph.struct.on), mag = !!(ph.mag && ph.mag.on), out = [];
    if (mag) return out;
    for (const e of sk.entities) {
      const b = e.bc || {};
      if (struct) {
        const t = b.sbc || "free", v = b.sval || [0, 0];
        if (t === "pressure") out.push({ e, grp: "spress", kind: "normal", m: +v[0] || 0, col: FS.BC_STRUCT_COLOR.pressure });
        else if (t === "traction") out.push({ e, grp: "strac", kind: "vec", vec: [+v[0] || 0, +v[1] || 0], col: FS.BC_STRUCT_COLOR.traction });
        else if (t === "force") out.push({ e, grp: "sforce", kind: "vec", vec: [+v[0] || 0, +v[1] || 0], col: FS.BC_STRUCT_COLOR.force, few: true });
        else if (t === "disp") out.push({ e, grp: "sdisp", kind: "vec", vec: [+v[0] || 0, +v[1] || 0], col: FS.BC_STRUCT_COLOR.disp, hollow: true });
        else if (t === "fixed" || t === "roller") out.push({ e, grp: t, kind: t, col: FS.BC_STRUCT_COLOR[t] });
        continue;
      }
      const f = b.flow, fv = b.flowVal || [], col = FS.FLOW_COLOR[f];
      if (f === "inlet" || f === "flowrate") {
        const U = f === "flowrate" ? (+fv[0] || 0) / Math.max(e.length(), 1e-12) : (+fv[0] || 0), prof = Math.round(+fv[1] || 0), ang = fv[2];
        const dir = ang !== undefined && ang !== null && ang !== "" && isFinite(+ang) && f === "inlet" ? +ang * Math.PI / 180 : null;
        if (prof !== 2) out.push({ e, grp: "vel", kind: dir == null ? "normal" : "dir", dir, m: U, prof: prof === 1, col });
      } else if (f === "moving") out.push({ e, grp: "vel", kind: "vec", vec: [+fv[0] || 0, +fv[1] || 0], col, inset: true });
      else if (f === "rotating" && (e.c || fv.length > 2)) out.push({ e, grp: "vel", kind: "rot", w: +fv[0] || 0, c: e.c || [+fv[1] || 0, +fv[2] || 0], col, inset: true });
      else if (f === "pressure") out.push({ e, grp: "pres", kind: "normal", m: +fv[0] || 0, col });
      else if (f === "outlet") out.push({ e, grp: "out", kind: "normal", m: -1, fixed: true, col });
      if (b.heat === "flux") out.push({ e, grp: "flux", kind: "normal", m: +(b.heatVal || [])[0] || 0, col: "#f9a825", wavy: true });
    }
    return out;
  };
  FS.drawBCArrows = function (ctx, v, sk, opt) {
    opt = opt || {};
    const items = FS.bcArrowItems(sk).filter((it) => !(opt.internal && opt.internal.has(it.e.id)));
    if (!items.length) return;
    let R = null; try { R = FS.regions(sk); } catch (e) { }
    const inside = (x, y, fluidOnly) => { if (!R) return false; const fi = R.face(x, y); return fi >= 0 && (!fluidOnly || R.faces[fi].kind === "fluid"); };
    // largest magnitude per group
    const mx = {};
    const mag = (it, P) => it.kind === "vec" ? Math.hypot(it.vec[0], it.vec[1]) : it.kind === "rot" ? Math.abs(it.w) * Math.hypot(P[0] - it.c[0], P[1] - it.c[1]) : Math.abs(it.m || 0);
    for (const it of items) { const P = it.e.point(0.5); mx[it.grp] = Math.max(mx[it.grp] || 0, mag(it, P)); }
    const Lmin = 12 * (opt.px || 1), Lmax = 46 * (opt.px || 1), px = opt.px || 1;
    const lenOf = (it, m) => it.fixed ? 18 * px : mx[it.grp] > 0 && Math.abs(m) > 1e-12 * mx[it.grp] ? Lmin + (Lmax - Lmin) * Math.min(1, Math.abs(m) / mx[it.grp]) : 0;
    const head = (x0, y0, x1, y1, col, hollow) => {
      const L = Math.hypot(x1 - x0, y1 - y0); if (L < 3) return;
      const ux = (x1 - x0) / L, uy = (y1 - y0) / L, hl = Math.min(9 * px, 0.45 * L), hw = 0.55 * hl;
      ctx.strokeStyle = col; ctx.lineWidth = 2 * px; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1 - ux * hl * 0.8, y1 - uy * hl * 0.8); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x1 - ux * hl - uy * hw, y1 - uy * hl + ux * hw); ctx.lineTo(x1 - ux * hl + uy * hw, y1 - uy * hl - ux * hw); ctx.closePath();
      if (hollow) { ctx.fillStyle = "#fff"; ctx.fill(); ctx.stroke(); } else { ctx.fillStyle = col; ctx.fill(); }
    };
    ctx.save(); ctx.lineCap = "round"; ctx.lineJoin = "round";
    for (const it of items) {
      const e = it.e, Ls = e.length() * v.s; if (Ls < 6) continue;
      const n = it.few ? Math.max(1, Math.min(5, Math.round(Ls / 70))) : Math.max(3, Math.min(14, Math.round(Ls / 34)));
      const fluidOnly = it.grp === "vel" || it.grp === "pres" || it.grp === "out";
      for (let k = 0; k < n; k++) {
        const t = !e.endpoints() ? (k + 0.5) / n : n === 1 ? 0.5 : 0.1 + 0.8 * k / (n - 1);
        const P = e.point(t), dt = 1e-4, A = e.point(Math.max(0, t - dt)), B = e.point(Math.min(1, t + dt));
        let tx = B[0] - A[0], ty = B[1] - A[1]; const tl = Math.hypot(tx, ty) || 1; tx /= tl; ty /= tl;
        let nx = -ty, ny = tx;                               // world normal; flip to point into the material
        const eps = 4 / v.s;
        const inL = inside(P[0] + nx * eps, P[1] + ny * eps, fluidOnly), inR = inside(P[0] - nx * eps, P[1] - ny * eps, fluidOnly);
        if (!inL && inR) { nx = -nx; ny = -ny; }
        const X = v.sx(P[0]), Y = v.sy(P[1]), sn = [nx, -ny];  // screen-space inward normal (y down)
        if (it.kind === "fixed" || it.kind === "roller") {     // supports drawn on the outside
          const ox = -sn[0], oy = -sn[1];
          ctx.strokeStyle = it.col; ctx.lineWidth = 1.6 * px;
          if (it.kind === "fixed") { const sx = tx, sy = -ty; ctx.beginPath(); ctx.moveTo(X, Y); ctx.lineTo(X + ox * 9 * px - sx * 6 * px, Y + oy * 9 * px - sy * 6 * px); ctx.stroke(); }
          else { ctx.beginPath(); ctx.arc(X + ox * 6 * px, Y + oy * 6 * px, 4.5 * px, 0, 7); ctx.stroke(); }
          continue;
        }
        let ux, uy, m;                                         // screen direction and magnitude
        if (it.kind === "normal") { m = it.m * (it.prof ? 4 * t * (1 - t) : 1); ux = sn[0] * Math.sign(m || 1); uy = sn[1] * Math.sign(m || 1); }
        else if (it.kind === "dir") { m = it.m * (it.prof ? 4 * t * (1 - t) : 1); ux = Math.cos(it.dir) * Math.sign(m || 1); uy = -Math.sin(it.dir) * Math.sign(m || 1); }
        else if (it.kind === "rot") { const rx = P[0] - it.c[0], ry = P[1] - it.c[1]; const vx = -it.w * ry, vy = it.w * rx; m = Math.hypot(vx, vy); ux = vx / (m || 1); uy = -vy / (m || 1); }
        else { m = Math.hypot(it.vec[0], it.vec[1]); ux = it.vec[0] / (m || 1); uy = -it.vec[1] / (m || 1); }
        const L = lenOf(it, m); if (!(L > 0)) continue;
        // arrows that push into the material end at the edge; outflow / tangential ones start at it
        const into = ux * sn[0] + uy * sn[1];
        let x0, y0, x1, y1;
        if (!it.inset && Math.abs(into) < 0.5 && it.grp !== "vel") { const o = 10 * px; x0 = X - sn[0] * o - ux * L / 2; y0 = Y - sn[1] * o - uy * L / 2; x1 = x0 + ux * L; y1 = y0 + uy * L; }   // load along the edge: beside it, outside
        else if (it.inset) { const o = 7 * px; x0 = X + sn[0] * o - ux * L / 2; y0 = Y + sn[1] * o - uy * L / 2; x1 = x0 + ux * L; y1 = y0 + uy * L; }
        else if (into < -0.2) { x0 = X + sn[0] * 2; y0 = Y + sn[1] * 2; x1 = x0 + ux * L; y1 = y0 + uy * L; }
        else if (it.grp === "vel" || it.grp === "out") { x0 = X; y0 = Y; x1 = X + ux * L; y1 = Y + uy * L; }   // velocity: starts at the inlet, into the fluid
        else { x1 = X - sn[0] * 2; y1 = Y - sn[1] * 2; x0 = x1 - ux * L; y0 = y1 - uy * L; }                       // loads: arrive at the surface
        head(x0, y0, x1, y1, it.col, it.hollow);
        if (opt.arrowBoxes) opt.arrowBoxes.push([Math.min(x0, x1) - 5, Math.min(y0, y1) - 5, Math.max(x0, x1) + 5, Math.max(y0, y1) + 5]);
      }
    }
    ctx.restore();
  };
  /* Sketch line styles by definition state: under-defined sky blue, fully defined black, over-defined coral,
     construction slate dashed. state: Map(entity id -> "under" | "full" | "over"). */
  FS.DEF_COLORS = { under: "#4FB3FF", full: "#000000", over: "#FF5C6C", construction: "#7A8594" };
  FS.defLineStyle = function (e, state) {
    if (e.construction) return { c: FS.DEF_COLORS.construction, w: 1, dash: [6, 4] };
    const k = (state.get && state.get(e.id)) || "under";
    return { c: FS.DEF_COLORS[k] || FS.DEF_COLORS.under, w: 2 };
  };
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
      else if (opt.hover === e) { ctx.strokeStyle = "rgba(30,136,229,.45)"; ctx.lineWidth = 9; ctx.lineCap = "round"; ctx.beginPath(); entPath(ctx, v, e); ctx.stroke(); }
      const ds = opt.defStyle && !opt.thin ? FS.defLineStyle(e, opt.defStyle) : null;   // sketch tab: colour by how well defined the edge is
      if (ds) { ctx.save(); ctx.strokeStyle = ds.c; ctx.lineWidth = ds.w; ctx.lineCap = ds.dash ? "butt" : "round"; if (ds.dash) ctx.setLineDash(ds.dash); ctx.beginPath(); entPath(ctx, v, e); ctx.stroke(); ctx.restore(); continue; }
      ctx.strokeStyle = opt.outline || FS.FLOW_COLOR[e.bc.flow]; ctx.lineWidth = (opt.thin ? 2 : 3) * (opt.px || 1); ctx.lineCap = "round";
      ctx.beginPath(); entPath(ctx, v, e); ctx.stroke();
    }
    drawHighlights(ctx, v, opt, false);                 // bands under the labels
    if (opt.arrows && !opt.thin) { opt.arrowBoxes = []; FS.drawBCArrows(ctx, v, sk, opt); }   // arrows on top of the selection band: they follow the menu live
    if (opt.thin) { drawLabels(ctx, v, sk, opt); drawHighlights(ctx, v, opt, true); return; }   // results view: outlines only
    // vertices
    const ends = [];
    for (const e of sk.entities) { const ep = e.endpoints(); if (ep) ends.push(ep[0], ep[1]); }
    const tol = 1e-6 * sk.scale();
    for (let i = 0; i < ends.length; i++) {
      let c = 0; for (let j = 0; j < ends.length; j++) if (Math.hypot(ends[i][0] - ends[j][0], ends[i][1] - ends[j][1]) <= tol) c++;
      const X = v.sx(ends[i][0]), Y = v.sy(ends[i][1]);
      ctx.fillStyle = "#1a2330"; ctx.beginPath(); ctx.arc(X, Y, 3.5, 0, 7); ctx.fill();
      void c;
    }
    // open ends: free ends of pieces that bound no area (from the arrangement), not T-junctions
    let R = null; try { R = FS.regions(sk); } catch (e) { }
    if (R) {
      const deg = new Map(); for (const p of R.pieces.concat(R.dangling)) for (const q of [p.a, p.b]) deg.set(q, (deg.get(q) || 0) + 1);
      for (const p of R.dangling) for (const q of [p.a, p.b]) if (deg.get(q) === 1) { const P = R.verts[q], X = v.sx(P[0]), Y = v.sy(P[1]); ctx.strokeStyle = "#e53935"; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(X, Y, 10, 0, 7); ctx.stroke(); }
    }
    for (const e of sk.entities) if (e.kind === "arc" || e.kind === "circle") { const X = v.sx(e.c[0]), Y = v.sy(e.c[1]); ctx.strokeStyle = "#8696a5"; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(X - 5, Y); ctx.lineTo(X + 5, Y); ctx.moveTo(X, Y - 5); ctx.lineTo(X, Y + 5); ctx.stroke(); }
    drawLabels(ctx, v, sk, opt);
    drawHighlights(ctx, v, opt, true);    // "#id" tags on top, dodging the labels
  };
  /* Edges that the open menu is about: lime green (a colour no boundary condition uses) inside a black and a
     white outline, so it stands out on the white sketch and on dark results, with the edge's own colour
     on top and a "#id" tag. A second set (e.g. a periodic partner) is drawn dashed in pink. */
  FS.HL_COLOR = "#aeea00"; FS.HL2_COLOR = "#ff4081";
  function drawHighlights(ctx, v, opt, tagsOnly) {
    const sets = [[opt.hl2 || [], FS.HL2_COLOR, true], [opt.hl || [], FS.HL_COLOR, false]], tags = [];
    for (const [ents, col, dash] of sets) for (const e of ents) {
      if (!e) continue;
      if (tagsOnly) { if (e.id >= 0) tags.push([e, col]); continue; }
      ctx.save(); ctx.lineCap = "round"; ctx.lineJoin = "round";
      ctx.strokeStyle = "#fff"; ctx.lineWidth = 19; ctx.beginPath(); entPath(ctx, v, e); ctx.stroke();
      ctx.strokeStyle = "#111"; ctx.lineWidth = 14; ctx.beginPath(); entPath(ctx, v, e); ctx.stroke();
      ctx.strokeStyle = col; ctx.lineWidth = 9; if (dash) ctx.setLineDash([14, 9]); ctx.beginPath(); entPath(ctx, v, e); ctx.stroke(); ctx.setLineDash([]);
      ctx.strokeStyle = opt.thin ? "#1a2330" : FS.FLOW_COLOR[e.bc.flow]; ctx.lineWidth = 3; ctx.beginPath(); entPath(ctx, v, e); ctx.stroke();
      ctx.restore();
    }
    if (!tagsOnly) return;
    ctx.save(); ctx.font = "700 12px system-ui"; ctx.textBaseline = "middle"; ctx.textAlign = "center";
    const boxes = (opt.placed || []).map((b) => [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2, b[2] - b[0], b[3] - b[1]]);
    const hits = (X, Y, w) => boxes.some((b) => Math.abs(b[0] - X) < (b[2] + w) / 2 + 3 && Math.abs(b[1] - Y) < ((b[3] || 18) + 18) / 2 + 3);
    for (const [e, col] of tags) {
      const p = e.point(e.kind === "circle" ? 0.375 : 0.5), t = "#" + e.id, w = ctx.measureText(t).width + 14;
      const X0 = v.sx(p[0]), Y0 = v.sy(p[1]);
      let X = X0, Y = Y0 - 24;
      for (const [dx, dy] of [[0, -24], [0, 24], [-w / 2 - 22, 0], [w / 2 + 22, 0], [0, -48], [0, 48], [-w - 30, -24], [w + 30, -24], [0, -72]]) { X = X0 + dx; Y = Y0 + dy; if (!hits(X, Y, w)) break; }
      boxes.push([X, Y, w, 18]); if (opt.placed) opt.placed.push([X - w / 2, Y - 9, X + w / 2, Y + 9]);   // area labels drawn later avoid the tags
      ctx.fillStyle = col; ctx.strokeStyle = "#111"; ctx.lineWidth = 2;
      ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(X - w / 2, Y - 9, w, 18, 9); else ctx.rect(X - w / 2, Y - 9, w, 18); ctx.fill(); ctx.stroke();
      ctx.fillStyle = "#1a1300"; ctx.fillText(t, X, Y + 0.5);
    }
    ctx.restore();
  }
  function drawLabels(ctx, v, sk, opt) {
    if (opt.labels) {
      const placed = opt.placed || [];
      ctx.font = "600 12px system-ui"; ctx.textBaseline = "middle";
      for (const e of sk.entities) {
        let t = "";
        const U = FS.U, V3 = (x, q) => U.fmt(+x, q, 3);
        if (opt.internal && opt.internal.has(e.id)) continue;           // interfaces between areas carry no BC label
        if (e.pat) continue;                                             // pattern copies carry their source's condition: one label is enough
        const f = e.bc.flow, fv = e.bc.flowVal, ph = sk.physics || {};
        if (ph.struct && ph.struct.on) {                                   // structural: supports and loads
          const sb = e.bc.sbc || "free", sv = e.bc.sval || [0, 0], vec = (q) => sv[1] ? `(${V3(sv[0], q)}, ${V3(sv[1], q)})` : V3(sv[0], q);
          t = ({ fixed: "fixed", roller: "roller", pressure: "p=" + V3(sv[0], "stress"), traction: "t=" + vec("stress"), force: "F=" + (sv[1] ? `(${(+sv[0]).toPrecision(3)}, ${(+sv[1]).toPrecision(3)}) N` : (+sv[0]).toPrecision(3) + " N"), disp: "u=" + vec("length") })[sb] || "";
        } else if (ph.mag && ph.mag.on) t = "";
        else if (ph.chem && ph.chem.on) t = FS.ChemUI ? FS.ChemUI.edgeLabel(sk, e) : "";
        else if (f !== "wall") t += ({ inlet: "inlet " + (+fv[1] === 2 ? "f(x,y,s)" : V3(fv[0], "velocity")), moving: "moving " + V3(Math.hypot(+fv[0], +fv[1]), "velocity"), rotating: "ω=" + V3(fv[0], "angvel"), flowrate: "Q=" + V3(fv[0], "flowline"), pressure: "p=" + V3(fv[0], "pressure"), periodic: "periodic" + (e.bc.per && +e.bc.per.dp ? " Δp=" + V3(e.bc.per.dp, "pressure") : ""), outlet: "outlet", slip: "symmetry" })[f] || f;
        if (e.bc.heat !== "insulated" && !(ph.struct && ph.struct.on) && !(ph.mag && ph.mag.on) && !(ph.chem && ph.chem.on)) t += (t ? " · " : "") + ({ temperature: e.bc.texpr ? "T(x,y,s)" : "T=" + V3(e.bc.heatVal[0], "temperature"), flux: "q=" + V3(e.bc.heatVal[0], "heatflux"), convection: e.bc.hcorr ? "h: fin channel" + (e.bc.hcorr.h ? " ≈ " + V3(e.bc.hcorr.h, "htc") : "") + ", T∞=" + V3(e.bc.heatVal[1], "temperature") : "h=" + V3(e.bc.heatVal[0], "htc") + ", T∞=" + V3(e.bc.heatVal[1], "temperature"), radiation: "ε=" + (+e.bc.heatVal[0]).toPrecision(2) + ", T_sur=" + V3(e.bc.heatVal[1], "temperature"), convrad: "h=" + V3(e.bc.heatVal[0], "htc") + ", ε=" + (+e.bc.heatVal[2]).toPrecision(2) })[e.bc.heat];
        if (!t) continue;
        const p = e.point(e.kind === "circle" ? 0.125 : 0.5), w = ctx.measureText(t).width + 10, ab = opt.arrowBoxes || [];
        const ov = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
        // next to the edge midpoint, trying a few spots so the label does not cover the BC arrows
        let X = 0, Y = 0, box = null;
        for (const [dx, dy] of [[8, -12], [8, 14], [-w - 2, -12], [-w - 2, 14], [8, -34], [8, 36]]) {
          X = v.sx(p[0]) + dx; Y = v.sy(p[1]) + dy; const b = [X - 5, Y - 9, X - 5 + w, Y + 9];
          if (!ab.some((q) => ov(b, q))) { box = b; break; }
        }
        if (!box) { X = v.sx(p[0]) + 8; Y = v.sy(p[1]) - 12; box = [X - 5, Y - 9, X - 5 + w, Y + 9]; }
        // one label per spot: skip labels that would overlap one already drawn (e.g. many fin edges)
        if (placed.some((b) => ov(box, b) ||
          (b.t === t && Math.hypot(b[0] - box[0], b[1] - box[1]) < 90))) continue;   // same label nearby
        box.t = t; placed.push(box);
        ctx.fillStyle = "rgba(255,255,255,.88)"; ctx.fillRect(X - 5, Y - 9, w, 18);
        ctx.fillStyle = ph.struct && ph.struct.on ? (FS.BC_STRUCT_COLOR[e.bc.sbc] || "#37474f") : ph.chem && ph.chem.on ? "#6a1b9a" : FS.FLOW_COLOR[e.bc.flow]; ctx.fillText(t, X, Y);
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
  /* colour position (0 … 1) of a value. With a centre (diverging maps across zero), each side of the centre is
     stretched separately so the centre value is always the middle colour (white for "balance") */
  FS.cmapPos = function (v, lo, hi, center) {
    if (center != null && lo < center && center < hi) return v < center ? 0.5 * (v - lo) / (center - lo) : 0.5 + 0.5 * (v - center) / (hi - center);
    return (v - lo) / (hi - lo);
  };
  FS.DIVERGING = ["balance", "coolwarm", "spectral"];
  /* separate parts of a mesh (elements joined through shared vertices), e.g. two valves side by side */
  FS.meshParts = function (m) {
    if (m._parts) return m._parts;
    const P = new Int32Array(m.nv).map((_, i) => i), find = (i) => { while (P[i] !== i) i = P[i] = P[P[i]]; return i; };
    for (let e = 0; e < m.nt; e++) { const a = find(m.conn[6 * e]); for (let j = 1; j < 3; j++) { const b = find(m.conn[6 * e + j]); if (a !== b) P[b] = a; } }
    const id = new Map(), of = new Int32Array(m.nt);
    for (let e = 0; e < m.nt; e++) { const r = find(m.conn[6 * e]); if (!id.has(r)) id.set(r, id.size); of[e] = id.get(r); }
    return (m._parts = { of, n: id.size });
  };
  /* colour range of a field in each part on its own (local scale per part); sym: symmetric about 0 */
  /* range of a field over what is visible in a view: the nodes of every element that reaches into the screen
     (flow fields: fluid elements only). null when nothing is visible */
  FS.viewRange = function (s, name, v) {
    const m = s.m, f = s.field(name), X = m.X, x0 = v.wx(0), x1 = v.wx(v.W), y0 = v.wy(v.H), y1 = v.wy(0);
    const solid = name !== "T" && s.E && s.E.fluid;
    let lo = Infinity, hi = -Infinity, lo2 = Infinity, hi2 = -Infinity;      // lo2/hi2: all nodes of the elements seen (deep zoom inside one element)
    for (let e = 0; e < m.nt; e++) {
      if (solid && !s.E.fluid[e]) continue;
      let ex0 = Infinity, ex1 = -Infinity, ey0 = Infinity, ey1 = -Infinity;
      for (let j = 0; j < 3; j++) { const n = m.conn[6 * e + j], x = X[2 * n], y = X[2 * n + 1]; if (x < ex0) ex0 = x; if (x > ex1) ex1 = x; if (y < ey0) ey0 = y; if (y > ey1) ey1 = y; }
      if (ex1 < x0 || ex0 > x1 || ey1 < y0 || ey0 > y1) continue;
      for (let j = 0; j < 6; j++) { const n = m.conn[6 * e + j], x = X[2 * n], y = X[2 * n + 1], a = f[n]; if (isFinite(a)) { if (a < lo2) lo2 = a; if (a > hi2) hi2 = a; } if (x < x0 || x > x1 || y < y0 || y > y1 || !isFinite(a)) continue; if (a < lo) lo = a; if (a > hi) hi = a; }
    }
    if (!isFinite(lo)) { lo = lo2; hi = hi2; }
    if (!isFinite(lo)) return null;
    if (hi - lo < 1e-12 * Math.max(Math.abs(lo), Math.abs(hi), 1e-30)) { const d = Math.max(Math.abs(lo) * 1e-6, 1e-30); lo -= d; hi += d; }
    return [lo, hi];
  };
  FS.partRanges = function (s, name, sym) {
    const m = s.m, f = s.field(name), P = FS.meshParts(m), R = [];
    for (let k = 0; k < P.n; k++) R.push([Infinity, -Infinity]);
    for (let e = 0; e < m.nt; e++) {
      if (name !== "T" && s.E && s.E.fluid && !s.E.fluid[e]) continue;       // flow fields: solids are not coloured
      const r = R[P.of[e]]; for (let j = 0; j < 6; j++) { const v = f[m.conn[6 * e + j]]; if (v < r[0]) r[0] = v; if (v > r[1]) r[1] = v; }
    }
    for (const r of R) {
      if (!isFinite(r[0])) { r[0] = 0; r[1] = 1; }
      if (sym) { const a = Math.max(Math.abs(r[0]), Math.abs(r[1])); r[0] = -a; r[1] = a; }
      if (r[1] - r[0] < 1e-30) r[1] = r[0] + 1;
    }
    return { of: P.of, R };
  };
  FS.rasterField = function (v, s, name, opt) {
    opt = Array.isArray(opt) ? { range: opt } : (opt || {});
    const m = s.m, f = s.field(name), info = FS.FIELD_INFO[name];
    const [lo, hi] = opt.range || FS.fieldRange(s, name);
    const dpr = v.dpr, W = Math.max(1, Math.round(v.W * dpr)), H = Math.max(1, Math.round(v.H * dpr));
    const img = new ImageData(W, H), buf = new Uint32Array(img.data.buffer);
    const lut = FS.lutBanded(opt.cmap || info.cmap, opt.bands, opt.vibrance), lut32 = new Uint32Array(256);
    for (let i = 0; i < 256; i++) lut32[i] = (255 << 24) | (lut[3 * i + 2] << 16) | (lut[3 * i + 1] << 8) | lut[3 * i];
    const X = m.X, sc = 255 / (hi - lo), parts = opt.parts || null, ctr = parts ? null : opt.center;
    // a colour map of its own for some parts (opt.partCmaps[part] = map name), e.g. hot colours for the lossy one
    const partLut32 = [], to32 = (L) => { const o = new Uint32Array(256); for (let i = 0; i < 256; i++) o[i] = (255 << 24) | (L[3 * i + 2] << 16) | (L[3 * i + 1] << 8) | L[3 * i]; return o; };
    if (parts && opt.partCmaps) opt.partCmaps.forEach((c, q) => { if (c) partLut32[q] = to32(FS.lutBanded(c, opt.bands, opt.vibrance)); });
    let lutE = lut32;
    let LO = lo, SC = sc;                                     // local scale per part: set per element
    const pos = ctr != null && lo < ctr && ctr < hi ? (x) => 255 * FS.cmapPos(x, lo, hi, ctr) : (x) => (x - LO) * SC;
    // quadratic (P2) colouring: the value inside each element from its six nodes, no facets on coarse meshes
    const quad = opt.quadratic !== false && !s.chemical, fe = new Float64Array(6);
    const LN = [[1, 0, 0], [0, 1, 0], [0, 0, 1], [0.5, 0.5, 0], [0, 0.5, 0.5], [0.5, 0, 0.5]];
    const SUB = [[0, 3, 5], [3, 1, 4], [5, 4, 2], [3, 4, 5]];
    const px = new Float64Array(3), py = new Float64Array(3), pv = new Float64Array(3);
    const solidMask = name !== "T" && s.E && s.E.fluid, solid32 = (255 << 24) | (opt.solidColor || 0x9aa3ad);
    for (let e = 0; e < m.nt; e++) for (let si = 0; si < 4; si++) {
      const sub = SUB[si];
      const isSolid = solidMask && !s.E.fluid[e];
      if (si === 0) for (let j = 0; j < 6; j++) fe[j] = f[m.conn[6 * e + j]];
      if (si === 0 && parts) { const q = parts.of[e], r = parts.R[q]; LO = r[0]; SC = 255 / (r[1] - r[0]); lutE = partLut32[q] || lut32; }
      for (let k = 0; k < 3; k++) { const n = m.conn[6 * e + sub[k]]; px[k] = v.sx(X[2 * n]) * dpr; py[k] = v.sy(X[2 * n + 1]) * dpr; pv[k] = pos(f[n]); }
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
          if (isSolid) { buf[y * W + x] = solid32; continue; }        // flow fields: solids drawn plain
          let c;
          if (quad) {
            const A = LN[sub[0]], B = LN[sub[1]], Cc = LN[sub[2]];
            const L0 = l0 * A[0] + l1 * B[0] + l2 * Cc[0], L1 = l0 * A[1] + l1 * B[1] + l2 * Cc[1], L2 = 1 - L0 - L1;
            c = pos(L0 * (2 * L0 - 1) * fe[0] + L1 * (2 * L1 - 1) * fe[1] + L2 * (2 * L2 - 1) * fe[2] + 4 * L0 * L1 * fe[3] + 4 * L1 * L2 * fe[4] + 4 * L2 * L0 * fe[5]);
          } else c = l0 * pv[0] + l1 * pv[1] + l2 * pv[2];
          c = c < 0 ? 0 : c > 255 ? 255 : c;
          buf[y * W + x] = lutE[c | 0];
        }
      }
    }
    return { img, lo, hi, W, H, center: ctr != null && lo < ctr && ctr < hi ? ctr : null };
  };

  /* evenly-spaced streamlines in world coordinates */
  FS.streamlines = function (s, density) {
    const m = s.m;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < m.nv; i++) { x0 = Math.min(x0, m.X[2 * i]); x1 = Math.max(x1, m.X[2 * i]); y0 = Math.min(y0, m.X[2 * i + 1]); y1 = Math.max(y1, m.X[2 * i + 1]); }
    const L = Math.max(x1 - x0, y1 - y0), d = L / (density || 28);
    const occ = new Map(), oc = d * 0.5;
    const okey = (x, y) => Math.floor((x - x0) / oc) * 100003 + Math.floor((y - y0) / oc);
    const uvP2 = (x, y) => { const l = s.locate(x, y); if (!l) return null; const [e, xi, eta] = l; const [N] = FS.p2(xi, eta); let u = 0, w = 0; for (let i = 0; i < 6; i++) { const n = m.conn[6 * e + i]; u += N[i] * s.U[s.ou + n]; w += N[i] * s.U[s.ov + n]; } return [u, w]; };
    // the gas solver keeps cell averages (no P2 velocity block): sample its interpolated u, v fields instead
    const uv = s.compressible ? (x, y) => { const u = s.evaluate(x, y, "u"), w = s.evaluate(x, y, "v"); return isFinite(u) && isFinite(w) ? [u, w] : null; } : uvP2;
    let vmax = 0;
    if (s.compressible) { const sp = s.field("speed"); for (let i = 0; i < sp.length; i++) if (isFinite(sp[i])) vmax = Math.max(vmax, sp[i]); }
    else for (let i = 0; i < m.n2; i++) vmax = Math.max(vmax, Math.hypot(s.U[s.ou + i], s.U[s.ov + i]));
    if (!(vmax > 0)) return [];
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
      const T = (a, b) => s.evaluate(a, b, "T"), kl = s.evaluate(x, y, "k"), k = isFinite(kl) && kl > 0 ? kl : ((s.ph && s.ph.kappa) || 1);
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
    const pf0 = opt.px || 1, sp = Math.min(400 * pf0, Math.max(8 * pf0, +opt.spacing || 36)), sc = Math.min(5, Math.max(0.1, +opt.scale || 1));   // a tiny spacing would mean millions of arrows
    const kind = opt.kind || "vel", vmax = FS.vectorMax(s, kind);
    const eps = 0.15 * sp / v.s, dark = opt.color === "dark", pf = opt.px || 1;   // pf: line-width factor for hi-res exports
    const fg = dark ? "20,28,36" : "255,255,255", halo = dark ? "255,255,255" : "0,0,0";
    ctx.lineCap = "round"; ctx.lineJoin = "round";
    const ox = ((v.sx(0) % sp) + sp) % sp, oy = ((v.sy(0) % sp) + sp) % sp;   // grid fixed to the world while panning
    for (let py = oy - sp / 2; py < v.H + sp; py += sp) for (let px = ox - sp / 2; px < v.W + sp; px += sp) {
      const wx = v.wx(px), wy = v.wy(py), a = FS.vectorAt(s, kind, wx, wy, eps);
      if (!a) continue;
      const mag = Math.hypot(a[0], a[1]); if (!(mag > 0.004 * vmax)) continue;
      const r = Math.min(1.25, mag / vmax);
      const L = (opt.mode === "equal" ? 0.78 : 0.18 + 0.72 * Math.min(1, r)) * sp * sc;
      const w = (0.7 + 2.3 * Math.min(1, r)) * Math.sqrt(sc) * pf, alpha = opt.mode === "equal" ? 0.85 : 0.35 + 0.65 * Math.min(1, r);
      const ux = a[0] / mag, uy = -a[1] / mag, hl = Math.min(L * 0.42, 4 * pf + 3.2 * w);
      const x0 = px - ux * L / 2, y0 = py - uy * L / 2, x1 = px + ux * L / 2, y1 = py + uy * L / 2;
      const bx = x1 - ux * hl * 0.8, by = y1 - uy * hl * 0.8, nx = -uy, ny = ux, hw = hl * 0.55;
      for (const [col, extra, al] of [[halo, 2.2, alpha * 0.45], [fg, 0, alpha]]) {
        ctx.strokeStyle = `rgba(${col},${al})`; ctx.fillStyle = ctx.strokeStyle; ctx.lineWidth = w + extra * pf;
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
  FS.drawIsolines = function (ctx, v, segs, color, px) {
    ctx.strokeStyle = color; ctx.lineWidth = px || 1; ctx.beginPath();
    for (const p of segs) { ctx.moveTo(v.sx(p[0]), v.sy(p[1])); ctx.lineTo(v.sx(p[2]), v.sy(p[3])); }
    ctx.stroke();
  };

  FS.drawStreamlines = function (ctx, v, lines, color, px) {
    px = px || 1;
    ctx.strokeStyle = color || "rgba(255,255,255,.85)"; ctx.fillStyle = ctx.strokeStyle; ctx.lineWidth = 1.2 * px;
    for (const L of lines) {
      ctx.beginPath();
      L.forEach((p, i) => ctx[i ? "lineTo" : "moveTo"](v.sx(p[0]), v.sy(p[1])));
      ctx.stroke();
      const k = L.length >> 1, a = L[k], b = L[Math.min(L.length - 1, k + 1)];
      const ang = Math.atan2(-(b[1] - a[1]), b[0] - a[0]), X = v.sx(b[0]), Y = v.sy(b[1]);
      ctx.beginPath(); ctx.moveTo(X, Y);
      ctx.lineTo(X - 7 * px * Math.cos(ang - 0.45), Y - 7 * px * Math.sin(ang - 0.45));
      ctx.lineTo(X - 7 * px * Math.cos(ang + 0.45), Y - 7 * px * Math.sin(ang + 0.45)); ctx.closePath(); ctx.fill();
    }
  };
})(FS);

/* Driving dimensions drawn to the ANSI / ASME Y14.5 dimensioning style:
   - thin extension lines with a small gap at the part and a short overshoot past the dimension line
   - dimension lines with filled 3:1 arrowheads; arrows move outside (pointing in) when there is no room
   - unidirectional text (always reads horizontally), centred in a break of the dimension line
   - radius "R" and diameter "⌀" with a leader aimed at the centre and a horizontal landing at the text
   - angles with an arc dimension line centred on the vertex
   Placement is kept per dimension (r.doff: offset in model units, r.ang: leader angle) so it follows the geometry. */
(function (FS) {
  const GAP = 2, OVER = 3, AL = 8, AW = 2.7, DEF = 16, STEP = 20;              // px: ext-line gap / overshoot, arrow length / half-width, default offset
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1]], add = (a, b) => [a[0] + b[0], a[1] + b[1]], mul = (a, k) => [a[0] * k, a[1] * k];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1], len = (a) => Math.hypot(a[0], a[1]), nrm = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l]; };
  function arrow(g, tip, dir) {        // dir: screen unit vector the arrow points along
    const b = sub(tip, mul(dir, AL)), n = [-dir[1], dir[0]];
    g.beginPath(); g.moveTo(tip[0], tip[1]); g.lineTo(b[0] + n[0] * AW, b[1] + n[1] * AW); g.lineTo(b[0] - n[0] * AW, b[1] - n[1] * AW); g.closePath(); g.fill();
  }
  function line(g, a, b) { g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); }
  // what a dimension measures, as model-space geometry
  FS.dimGeom = function (sk, r) {
    const P = (q) => { const e = sk.byId(q.e); return e ? FS.pointOf(e, q.k) : null; }, E = (id) => sk.byId(id);
    if (r.type === "length") { const e = E(r.a); if (!e || e.kind !== "line") return null; return { kind: "lin", p: e.p0, q: e.p1, u: nrm(sub(e.p1, e.p0)) }; }
    if (r.type === "hdist" || r.type === "vdist") { const p = P(r.pa), q = P(r.pb); if (!p || !q) return null; return { kind: "lin", p, q, u: r.type === "hdist" ? [1, 0] : [0, 1] }; }
    if (r.type === "distance") {
      if (r.pa && r.pb) { const p = P(r.pa), q = P(r.pb); if (!p || !q || len(sub(q, p)) < 1e-15) return null; return { kind: "lin", p, q, u: nrm(sub(q, p)) }; }
      const foot = (p, e) => { const d = nrm(sub(e.p1, e.p0)); return add(e.p0, mul(d, dot(sub(p, e.p0), d))); };
      if (r.pa) { const p = P(r.pa), e = E(r.b); if (!p || !e) return null; const q = foot(p, e); if (len(sub(q, p)) < 1e-15) return null; return { kind: "lin", p, q, u: nrm(sub(q, p)) }; }
      const A = E(r.a), B = E(r.b); if (!A || !B) return null; const p = A.point(0.5), q = foot(p, B); if (len(sub(q, p)) < 1e-15) return null; return { kind: "lin", p, q, u: nrm(sub(q, p)) };
    }
    if (r.type === "radius" || r.type === "diameter") { const e = E(r.a); if (!e || !e.c) return null; return { kind: r.type, c: e.c, r: e.r, e }; }
    if (r.type === "angle") {
      const A = E(r.a), B = E(r.b); if (!A || !B) return null;
      const da = sub(A.p1, A.p0), db = sub(B.p1, B.p0), cr = da[0] * db[1] - da[1] * db[0]; if (Math.abs(cr) < 1e-14 * len(da) * len(db)) return null;
      const t = ((B.p0[0] - A.p0[0]) * db[1] - (B.p0[1] - A.p0[1]) * db[0]) / cr, O = add(A.p0, mul(da, t));
      const far = (e) => len(sub(e.p0, O)) > len(sub(e.p1, O)) ? e.p0 : e.p1;
      return { kind: "angle", O, a: far(A), b: far(B), A, B };
    }
    return null;
  };
  /* Dimension colours: driving amber (bold value), reference gray-teal (thinner, value in parentheses, read-only),
     selected / hover violet at 2 px, conflicting or over-defining coral red. */
  FS.DIM_COLORS = { driving: "#FFB547", reference: "#5FA8A0", hot: "#B28CFF", conflict: "#FF5C6C" };
  FS.DIM_BACK = "rgba(20,26,36,.92)";
  FS.dimStyle = function (r, opt) {
    opt = opt || {}; const C = FS.DIM_COLORS, hot = opt.active === r || opt.hover === r, bad = opt.bad && opt.bad.get && opt.bad.get(r);
    const font = (r.ref ? "500" : "700") + " 12.5px system-ui";
    if (hot) return { c: C.hot, w: 2, font, hot: true };
    if (bad) return { c: C.conflict, w: 1, font, bad };
    if (r.ref) return { c: C.reference, w: 0.75, font };
    return { c: C.driving, w: 1, font };
  };
  FS.drawDimensions = function (g, v, sk, opt) {
    opt = opt || {}; const out = [], rs = (sk.rel || []).filter((r) => FS.isDimension(r));
    if (!rs.length) return out;
    const S = (p) => [v.sx(p[0]), v.sy(p[1])], W = (s) => [v.wx(s[0]), v.wy(s[1])];
    let lo = [Infinity, Infinity], hi = [-Infinity, -Infinity];
    try { [lo, hi] = sk.bbox(); } catch (e) { }
    const mid = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2];
    g.save(); g.lineCap = "butt"; g.lineJoin = "miter"; const levels = [], ordBases = new Set();
    g.textAlign = "center"; g.textBaseline = "middle";
    const later = [];
    const pill = (x, y, w, h) => { g.beginPath(); if (g.roundRect) g.roundRect(x, y, w, h, h / 2); else g.rect(x, y, w, h); g.fill(); };
    for (const r of rs) {
      const G = FS.dimGeom(sk, r); if (!G) continue;
      const st = FS.dimStyle(r, opt), col = st.c, sel = st.hot;
      g.strokeStyle = col; g.fillStyle = col; g.lineWidth = st.w; g.font = st.font;
      const txt = opt.text(r), tw = g.measureText(txt).width + 12, th = 17;
      let box = null;
      const label = (c) => {               // value on a dark pill so the amber / teal / violet text reads on the white sketch (drawn after every line)
        const bx = box = [c[0] - tw / 2, c[1] - th / 2, c[0] + tw / 2, c[1] + th / 2];
        later.push(() => { g.font = st.font; g.fillStyle = FS.DIM_BACK; pill(bx[0], bx[1], tw, th);
          if (sel) { g.strokeStyle = col; g.lineWidth = 1.5; g.beginPath(); if (g.roundRect) g.roundRect(bx[0], bx[1], tw, th, th / 2); else g.rect(bx[0], bx[1], tw, th); g.stroke(); }
          g.fillStyle = col; g.fillText(txt, c[0], c[1] + 0.5); });
      };
      if (G.kind === "lin" && r.style === "ord" && (r.type === "hdist" || r.type === "vdist")) {
        // ordinate / basepoint: every value measured from the base point, written along a common row
        const hz = r.type === "hdist", ax = hz ? 1 : 0;              // hz: row above the part, extension lines vertical
        const base = G.p, pt = G.q, rowW = hz ? lo[1] - (r.doff != null ? r.doff : DEF / v.s) : hi[0] + (r.doff != null ? r.doff : DEF / v.s);
        const ordLine = (p, t) => {
          const a = S(p), e = hz ? [a[0], v.sy(rowW)] : [v.sx(rowW), a[1]], d = nrm(sub(e, a));
          if (len(sub(e, a)) > GAP + 1) line(g, add(a, mul(d, GAP)), e);
          const w = g.measureText(t).width + 6;
          g.save(); g.translate(e[0] + (hz ? 0 : 3), e[1] + (hz ? 3 + w : 0)); if (hz) g.rotate(-Math.PI / 2);   // reads upwards, below the row end
          g.textAlign = "left"; g.fillStyle = FS.DIM_BACK; pill(-3, -th / 2, w + 4, th);
          g.fillStyle = col; g.fillText(t, 2, 0.5); g.restore();
          return hz ? [e[0] - th / 2, e[1] + 3, e[0] + th / 2, e[1] + 3 + w] : [e[0] + 3, e[1] - th / 2, e[0] + 3 + w, e[1] + th / 2];
        };
        const bk = base.map((x) => x.toPrecision(9)).join() + ax;
        if (!ordBases.has(bk)) { ordBases.add(bk); ordLine(base, "0"); }
        box = ordLine(pt, txt);
        out.push({ r, box, kind: "ord", hz, top: hz ? lo[1] : hi[0] });
        void ax; continue;
      }
      if (G.kind === "lin") {
        const u = G.u, n = [-u[1], u[0]];                                    // model-space measuring direction and its normal
        const s1 = dot(n, G.p), s2 = dot(n, G.q), smax = Math.max(s1, s2), smin = Math.min(s1, s2);
        let off = r.doff;
        if (off == null) {                                                     // default: outside the part, stacked like baseline dimensions
          const side = dot(n, sub(add(G.p, G.q).map((x) => x / 2), mid)) >= 0 ? 1 : -1; off = side * DEF / v.s;
          const span = [Math.min(dot(u, G.p), dot(u, G.q)), Math.max(dot(u, G.p), dot(u, G.q))];
          for (let tries = 0; tries < 12; tries++) {
            const L0 = off >= 0 ? smax + off : smin + off;
            if (!levels.some((q) => Math.abs(Math.abs(dot(q.n, n)) - 1) < 1e-6 && Math.abs(q.L * dot(q.n, n) - L0) * v.s < STEP - 2 && q.s0 < span[1] && span[0] < q.s1)) break;
            off += side * STEP / v.s;
          }
        }
        const Lv = off >= 0 ? smax + off : smin + off;                      // level of the dimension line along n
        const P1 = add(G.p, mul(n, Lv - s1)), Q1 = add(G.q, mul(n, Lv - s2));
        const a = S(P1), b = S(Q1), pa = S(G.p), pb = S(G.q);
        // extension lines: gap at the part, overshoot past the dimension line
        for (const [o, d] of [[pa, a], [pb, b]]) { const e = sub(d, o), L = len(e); if (L < GAP + 1) continue; const k = nrm(e); line(g, add(o, mul(k, GAP)), add(d, mul(k, OVER))); }
        const ab = sub(b, a), Lab = len(ab); if (Lab < 1) continue; const k = mul(ab, 1 / Lab);
        const c = add(a, mul(ab, 0.5)), sN = nrm([n[0], -n[1]]), away = mul(sN, off >= 0 ? 1 : -1);   // screen direction away from the part
        const vert = Math.abs(k[1]) > 0.7, room = Lab > 2 * AL + 6 + (vert ? 0 : tw);
        line(g, a, b);                                                        // continuous dimension line
        if (room) { arrow(g, a, mul(k, -1)); arrow(g, b, k); }
        else { line(g, sub(a, mul(k, AL + 8)), a); line(g, b, add(b, mul(k, AL + 8))); arrow(g, a, k); arrow(g, b, mul(k, -1)); }   // no room: arrows outside, pointing in
        if (vert) label(add(c, [(away[0] >= 0 ? 1 : -1) * (tw / 2 + 5), 0]));          // vertical: text beside, read horizontally
        else if (room) label(add(c, mul(away, th / 2 + 2)));                            // text just above (outside) the line
        else label(add(b, mul(k, AL + 10 + tw / 2)));                                   // short: past the second arrow
        levels.push({ n, L: Lv, s0: Math.min(dot(u, G.p), dot(u, G.q)), s1: Math.max(dot(u, G.p), dot(u, G.q)) });
        out.push({ r, box, kind: "lin", n, s: [smin, smax], off });
      } else if (G.kind === "radius" || G.kind === "diameter") {
        // ANSI (as on a drawing): dash-dot centre lines; a leader from outside with its arrow touching the
        // circle / arc and aimed at the centre, a short horizontal landing, then "⌀10" or "R5"
        const C = S(G.c), R = G.r * v.s;
        g.save(); g.setLineDash([12, 3, 2, 3]); g.lineWidth = 0.9; const ext = R + Math.max(6, 0.18 * R);
        const arcOnly = G.e.kind === "arc";
        line(g, [C[0] - ext, C[1]], [C[0] + ext, C[1]]); line(g, [C[0], C[1] - ext], [C[0], C[1] + ext]); g.restore();
        void arcOnly;
        let ang = r.ang;
        if (ang == null) {                     // default leader: up-right (45°) for a diameter, 120° for a radius, moved onto the arc if needed
          ang = G.kind === "diameter" ? Math.PI / 4 : 2 * Math.PI / 3;
          if (G.e.kind === "arc") { const a0 = G.e.a0, sw = G.e.sweep, rel = (((ang - a0) * Math.sign(sw)) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI);
            if (rel > Math.abs(sw)) ang = a0 + sw * (rel - Math.abs(sw) < 2 * Math.PI - rel ? 0.85 : 0.15); }
        }
        const dir = [Math.cos(ang), -Math.sin(ang)];                           // screen, from the centre outwards
        if (r.style === "in") {                                                 // radial: from the centre / across the circle, text along the line
          const tip = add(C, mul(dir, R)), from = G.kind === "diameter" ? sub(C, mul(dir, R)) : C;
          line(g, from, tip); arrow(g, tip, dir); if (G.kind === "diameter") arrow(g, from, mul(dir, -1));
          else { line(g, [C[0] - 4, C[1] - 4], [C[0] + 4, C[1] + 4]); line(g, [C[0] - 4, C[1] + 4], [C[0] + 4, C[1] - 4]); }
          let rot = Math.atan2(dir[1], dir[0]); if (rot > Math.PI / 2) rot -= Math.PI; if (rot < -Math.PI / 2) rot += Math.PI;   // keep the text upright
          const at = G.kind === "diameter" ? add(C, mul(dir, Math.min(R * 0.5, R - tw / 2 - AL))) : add(C, mul(dir, R * 0.55));
          const nn = [Math.sin(rot), -Math.cos(rot)], tc = add(at, mul(nn, th / 2 + 1));
          g.save(); g.translate(tc[0], tc[1]); g.rotate(rot); g.fillStyle = FS.DIM_BACK; pill(-tw / 2, -th / 2, tw, th); g.fillStyle = col; g.fillText(txt, 0, 0.5); g.restore();
          box = [tc[0] - Math.max(tw, th) / 2, tc[1] - Math.max(tw, th) / 2, tc[0] + Math.max(tw, th) / 2, tc[1] + Math.max(tw, th) / 2];
          out.push({ r, box, kind: "rad", c: G.c, R: G.r }); continue;
        }
        const toff = r.loff != null ? r.loff * v.s : DEF + 6;
        const lay = (dd) => { const kn = add(C, mul(dd, R + Math.max(toff, AL + 8))), rt = dd[0] >= 0, ld = add(kn, [rt ? 12 : -12, 0]), cx = ld[0] + (rt ? tw / 2 + 1 : -tw / 2 - 1);
          return { kn, rt, ld, bx: [cx - tw / 2, ld[1] - th / 2, cx + tw / 2, ld[1] + th / 2] }; };
        let dir2 = dir, Lo = lay(dir);
        if (r.ang == null && opt.avoid) {     // default leader: swing away from boundary-condition labels
          const hit = (b) => opt.avoid.some((q) => b[0] < q[2] && q[0] < b[2] && b[1] < q[3] && q[1] < b[3]);
          for (const da of [0, 0.5, -0.5, 1, -1, 1.5, -1.5]) { const d2 = [Math.cos(ang + da), -Math.sin(ang + da)], L2 = lay(d2); if (!hit(L2.bx)) { dir2 = d2; Lo = L2; break; } }
        }
        const tip = add(C, mul(dir2, R)), knee = Lo.kn, right = Lo.rt, land = Lo.ld;
        line(g, knee, tip); arrow(g, tip, mul(dir2, -1)); line(g, knee, land);
        label(add(land, [right ? tw / 2 + 1 : -tw / 2 - 1, 0]));
        out.push({ r, box, kind: "rad", c: G.c, R: G.r });
      } else if (G.kind === "angle") {
        const O = G.O, ua = nrm(sub(G.a, O)), ub0 = nrm(sub(G.b, O));
        const want = r.v * Math.PI / 180, raw = Math.acos(Math.max(-1, Math.min(1, dot(ua, ub0))));
        const ub = Math.abs(raw - want) <= Math.abs(Math.PI - raw - want) ? ub0 : mul(ub0, -1);   // the wedge that shows the dimensioned value
        const rad = r.doff != null ? r.doff : DEF * 1.6 / v.s;
        let t0 = Math.atan2(ua[1], ua[0]), t1 = Math.atan2(ub[1], ub[0]), sw = t1 - t0;
        while (sw > Math.PI) sw -= 2 * Math.PI; while (sw < -Math.PI) sw += 2 * Math.PI;
        const Os = S(O), Rs = rad * v.s;
        g.beginPath(); g.arc(Os[0], Os[1], Rs, -t0, -(t0 + sw), sw > 0); g.stroke();      // screen y is flipped
        const e0 = S(add(O, mul(ua, rad))), e1 = S(add(O, mul(ub, rad)));
        const tan = (t, s) => nrm([-Math.sin(t) * s, -Math.cos(t) * s]);             // screen tangent along increasing sweep
        arrow(g, e0, tan(t0, -Math.sign(sw))); arrow(g, e1, tan(t0 + sw, Math.sign(sw)));
        // extension lines where the edge stops short of the arc
        for (const [pFar, uu, e] of [[G.a, ua, e0], [G.b, ub, e1]]) { const reach = dot(sub(pFar, O), uu); if (reach > 0 && reach < rad) line(g, add(S(add(O, mul(uu, reach))), mul(nrm(sub(e, Os)), GAP)), add(e, mul(nrm(sub(e, Os)), OVER))); else if (reach <= 0) line(g, Os, add(e, mul(nrm(sub(e, Os)), OVER))); }
        const tm = t0 + sw / 2, tc = add(Os, mul([Math.cos(tm), -Math.sin(tm)], Rs + th));
        label(tc);
        out.push({ r, box, kind: "ang", O });
      }
    }
    for (const f of later) f();
    g.restore();
    return out;
  };
})(FS);
/* sketch origin: a point with red x and y axis arrows (fixed size on screen) */
FS.drawOrigin = function (g, v, px) {
  px = px || 1; const X = v.sx(0), Y = v.sy(0), L = 42 * px, hl = 9 * px, hw = 4 * px;
  if (X < -L || Y > v.H + L || X > v.W + L || Y < -L) return;
  g.save(); g.strokeStyle = "#d32f2f"; g.fillStyle = "#d32f2f"; g.lineWidth = 2 * px; g.lineCap = "round";
  for (const [dx, dy, t] of [[1, 0, "x"], [0, -1, "y"]]) {
    const ex = X + dx * L, ey = Y + dy * L;
    g.beginPath(); g.moveTo(X, Y); g.lineTo(ex - dx * hl * 0.8, ey - dy * hl * 0.8); g.stroke();
    g.beginPath(); g.moveTo(ex, ey); g.lineTo(ex - dx * hl - dy * hw, ey - dy * hl + dx * hw); g.lineTo(ex - dx * hl + dy * hw, ey - dy * hl - dx * hw); g.closePath(); g.fill();
    g.font = `700 ${12 * px}px system-ui`; g.textAlign = "center"; g.textBaseline = "middle";
    g.fillText(t, ex + dx * 9 * px + (dy ? 9 * px : 0), ey + dy * 9 * px + (dx ? -8 * px : 0));
  }
  g.beginPath(); g.arc(X, Y, 4 * px, 0, 7); g.fill(); g.fillStyle = "#fff"; g.beginPath(); g.arc(X, Y, 1.6 * px, 0, 7); g.fill();
  g.restore();
};
