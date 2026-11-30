/* app.js - mobile UI for FluidSim 2D */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const cv = $("cv"), ctx = cv.getContext("2d"), stage = $("stage"), loupe = $("loupe"), lctx = loupe.getContext("2d");
  const V = new FS.View();
  const ICON = {
    select: '<path d="M5 3l14 8-6 1.5L10 19z"/>',
    line: '<path d="M4 19 20 5"/><circle cx="4" cy="19" r="2"/><circle cx="20" cy="5" r="2"/>',
    rect: '<rect x="4" y="6" width="16" height="12" rx="1"/>',
    circle: '<circle cx="12" cy="12" r="8"/><path d="M12 12h8"/>',
    carc: '<path d="M4 16a8 8 0 0 1 16 0"/><circle cx="12" cy="16" r="1.5"/>',
    arc3: '<path d="M4 17C6 7 18 7 20 17"/><circle cx="4" cy="17" r="1.6"/><circle cx="12" cy="9.6" r="1.6"/><circle cx="20" cy="17" r="1.6"/>',
    xy: '<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M7 10h2M11 10h2M15 10h2M7 14h10"/>',
    snap: '<path d="M6 4v7a6 6 0 0 0 12 0V4"/><path d="M6 8h4M14 8h4"/>',
    trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
    list: '<path d="M8 6h12M8 12h12M8 18h12"/><circle cx="4" cy="6" r="1"/><circle cx="4" cy="12" r="1"/><circle cx="4" cy="18" r="1"/>',
    multi: '<rect x="3" y="3" width="8" height="8" rx="1"/><rect x="13" y="13" width="8" height="8" rx="1"/><path d="M13 7h4v4"/>',
    phys: '<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>',
    mesh: '<path d="M3 20 12 4l9 16zM7.5 12h9M12 20l-4.5-8M12 20l4.5-8"/>',
    play: '<path d="M7 4l13 8-13 8z" fill="currentColor"/>',
    lines: '<path d="M3 7c5-4 9 4 18 0M3 12c5-4 9 4 18 0M3 17c5-4 9 4 18 0"/>',
    sum: '<path d="M5 4h14v16H5z"/><path d="M8 8h8M8 12h8M8 16h5"/>',
    x: '<path d="M6 6l12 12M18 6 6 18"/>',
    probe: '<circle cx="12" cy="12" r="6"/><path d="M12 2v5M12 17v5M2 12h5M17 12h5"/>',
    ruler: '<path d="M4 18 18 4M6.5 15.5l1.5 1.5M9.5 12.5l1.5 1.5M12.5 9.5l1.5 1.5M15.5 6.5l1.5 1.5"/><circle cx="4" cy="18" r="1.6"/><circle cx="18" cy="4" r="1.6"/>',
    prev: '<path d="M18 5 8 12l10 7z" fill="currentColor"/><path d="M6 5v14"/>',
    next: '<path d="M6 5l10 7-10 7z" fill="currentColor"/><path d="M18 5v14"/>',
    pause: '<path d="M8 5v14M16 5v14"/>',
    arrows: '<path d="M3 7h11M11 4l3 3-3 3M3 17h15M15 14l3 3-3 3M3 12h6M7 10l2 2-2 2"/>',
    refine: '<path d="M3 21 12 3l9 18z"/><path d="M7.5 12h9M12 21l-2.2-4.5M12 21l2.2-4.5M10 16.5h4"/><circle cx="12" cy="15" r="1.2"/>',
    camera: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.6"/>',
    sliders: '<path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="18" r="2"/>',
  };
  const svg = (k) => `<svg viewBox="0 0 24 24">${ICON[k]}</svg>`;
  const DRAW_TOOLS = ["line", "rect", "circle", "carc", "arc3"];
  // keyboard shortcuts shown in tooltips and in the shortcuts sheet
  const KEYHINT = { "tool:select": "S", "tool:line": "L", "tool:rect": "R", "tool:circle": "C", "tool:carc": "A", "tool:arc3": "T", xy: "X", snap: "G", clear: "Shift+Del",
    edges: "E", multi: "Shift+click", phys: "P", refine: "M", mesh: "Shift+M", solve: "Enter", probexy: "X", lineprobe: "N", arrows: "W", display: "D", photo: "I", summary: "U", rmesh: "Shift+M" };
  const TOOL_NAMES = { select: "Select", line: "Line", rect: "Rectangle", circle: "Circle", carc: "Center arc", arc3: "3-pt arc" };

  const st = {
    sk: null, tab: "sketch", tool: "line", pts: [], chainStart: null, arcCCW: true,
    sel: [], multi: false, mesh: null, solver: null, field: "speed", showLines: true, showMesh: false,
    undo: [], redo: [], snapGrid: "auto", snapPts: true, hv: true, placing: null, probe: null,
    raster: null, lines: null, rasterTimer: null, diag: null,
  };

  // ------------------------------------------------------------ storage
  const LS = {
    get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } },
  };
  // results display settings, kept between sessions
  const DISP0 = { overlay: "arrows", arrowKind: "vel", spacing: 30, scale: 1, mode: "length", arrowColor: "auto", cmap: {}, bands: 0, iso: 0, range: {},
    vibrance: 1, background: "dark", quality: "high", picRes: "1080", picAspect: "screen", picBar: true, picTitle: true };
  const BG = { dark: "#0b1220", light: "#ffffff" };
  const QUALITY = { draft: 0.5, standard: 1, high: 0, max: -1 };   // 0 = device pixels, -1 = 1.5 x device (supersampled)
  const qualityDpr = () => { const q = QUALITY[st.disp.quality]; const d = window.devicePixelRatio || 1; return q > 0 ? q : q === 0 ? d : Math.min(4, d * 1.5); };
  st.disp = Object.assign({}, DISP0, LS.get("fsm.disp", {}));
  const saveDisp = () => LS.set("fsm.disp", st.disp);
  function autosave() { LS.set("fsm.current", st.sk.toJSON()); }
  function snapshot() { st.undo.push(JSON.stringify(st.sk.toJSON())); if (st.undo.length > 60) st.undo.shift(); st.redo = []; }
  function changed(geom) {
    if (geom !== false) { st.mesh = null; }
    st.solver = null; st.raster = null; st.rasterFull = null; st.iso = null; st.lines = null; st.diag = null;
    autosave(); render();
  }
  function redo() {
    if (!st.redo.length) return toast("Nothing to redo");
    st.undo.push(JSON.stringify(st.sk.toJSON()));
    st.sk = FS.Sketch.fromJSON(JSON.parse(st.redo.pop()));
    st.sel = []; st.pts = []; st.chainStart = null; closeSheet(); changed(); toast("Redone");
  }
  function undo() {
    if (!st.undo.length) return toast("Nothing to undo");
    st.redo.push(JSON.stringify(st.sk.toJSON()));
    st.sk = FS.Sketch.fromJSON(JSON.parse(st.undo.pop()));
    st.sel = []; st.pts = []; st.chainStart = null; closeSheet(); changed(); toast("Undone");
  }

  // -------------------------------------------------------------- toast
  let toastT = null;
  function toast(msg, err, ms) {
    const t = $("toast"); t.textContent = msg; t.className = err ? "err" : "";
    stage.classList.add("toasting");                 // the toast sits where the hint line is
    clearTimeout(toastT); toastT = setTimeout(() => { t.classList.add("hidden"); stage.classList.remove("toasting"); }, ms || (err ? 4500 : 2200));
  }

  // ------------------------------------------------------------- layout
  function resize() {
    const r = stage.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
    // keep the top-left of the drawing fixed, so docking the side panel never shifts what is under the mouse
    let wasVisible = false;
    if (V.W > 1 && V.H > 1 && st.sk && st.sk.entities.length) {
      const [lo, hi] = st.sk.bbox();
      wasVisible = V.sx(lo[0]) >= -1 && V.sx(hi[0]) <= V.W + 1 && V.sy(hi[1]) >= -1 && V.sy(lo[1]) <= V.H + 1;
    }
    if (V.W > 1 && V.H > 1) { V.cx += (r.width - V.W) / (2 * V.s); V.cy -= (r.height - V.H) / (2 * V.s); }
    V.W = r.width; V.H = r.height; V.dpr = dpr;
    // a docked panel must not hide what was just selected: bring the selection's midpoint back into view
    if (st.sel && st.sel.length) {
      const m = st.sel[st.sel.length - 1].point(0.5), X = V.sx(m[0]), Y = V.sy(m[1]), pad = 40;
      if (X < pad || X > V.W - pad) V.cx = m[0];
      if (Y < pad || Y > V.H - pad) V.cy = m[1];
    }
    // the whole drawing fitted before the layout changed but no longer does: fit it again
    else if (wasVisible) {
      const [lo, hi] = st.sk.bbox();
      if (!(V.sx(lo[0]) >= -1 && V.sx(hi[0]) <= V.W + 1 && V.sy(hi[1]) >= -1 && V.sy(lo[1]) <= V.H + 1)) fit();
    }
    cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.height * dpr);
    loupe.width = Math.round(132 * dpr); loupe.height = Math.round(132 * dpr);
    st.raster = null; render();
  }
  const landscape = () => window.matchMedia("(orientation: landscape) and (max-height: 560px)").matches;
  function fit() {
    const [lo, hi] = st.sk.entities.length ? st.sk.bbox() : [[0, 0], [1, 1]];
    const res = st.tab === "results" && st.solver;
    if (landscape()) {                               // colour bar is a vertical strip on the left
      const left = res ? 74 : 0, W = V.W;
      V.W = W - left; V.fit(lo, hi, 0.05, 40, st.tab === "sketch" ? 56 : 10); V.W = W;
      V.cx -= (left / 2) / V.s;
    } else V.fit(lo, hi, 0.06, 44, res ? 60 : (st.tab === "sketch" ? 64 : 14));
    st.raster = null; render();
  }
  const gridStep = () => st.snapGrid === "auto" ? FS.niceStep(20 / V.s) : +st.snapGrid;

  // -------------------------------------------------------------- render
  function render() {
    if (!(V.W >= 2 && V.H >= 2)) return;          // stage not laid out yet (e.g. during rotation / keyboard)
    const dpr = V.dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const res = st.tab === "results" && st.solver;
    ctx.fillStyle = res ? BG[st.disp.background] : "#fff"; ctx.fillRect(0, 0, V.W, V.H);
    if (!res) FS.drawGrid(ctx, V, gridStep());
    if (res) drawResults();
    if ((st.tab === "solve" || (res && st.showMesh)) && st.mesh) FS.drawMesh(ctx, V, st.mesh, st.tab === "solve");
    FS.drawSketch(ctx, V, st.sk, { sel: st.sel, hover: st.hover, labels: st.tab === "bc" || st.tab === "solve", thin: !!res, outline: res && st.disp.background === "dark" ? "rgba(225,235,245,.9)" : null });
    drawPreview();
    if (st.tab === "solve") drawMeshControls();
    if (res && st.line) drawLineProbe();
    if (st.probe && res) { ctx.strokeStyle = "#fff"; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(V.sx(st.probe[0]), V.sy(st.probe[1]), 7, 0, 7); ctx.stroke(); ctx.strokeStyle = "#000"; ctx.lineWidth = 1.5; ctx.stroke(); }
    updateOverlays();
    if (st.placing) drawLoupe();
  }

  const dispCmap = () => { const c = st.disp.cmap[st.field]; return c && c !== "auto" ? c : FS.FIELD_INFO[st.field].cmap; };
  function dispOpts(s) {
    const r = st.disp.range[st.field] || { mode: "auto" };
    const mode = r.mode === "auto" ? (FS.FIELD_INFO[st.field].sym ? "sym" : "auto") : r.mode;
    return { cmap: dispCmap(), bands: st.disp.bands, vibrance: st.disp.vibrance, range: FS.fieldRange(s, st.field, mode, [r.lo, r.hi]) };
  }
  const darkMap = (c) => !["coolwarm", "gray", "spectral"].includes(c);
  // low-resolution raster of the WHOLE domain: drawn underneath while you pan/zoom so nothing goes blank
  function fullRaster(s, opts, key) {
    const m = s.m; let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < m.nv; i++) { x0 = Math.min(x0, m.X[2 * i]); x1 = Math.max(x1, m.X[2 * i]); y0 = Math.min(y0, m.X[2 * i + 1]); y1 = Math.max(y1, m.X[2 * i + 1]); }
    const vf = new FS.View(), sc = 720 / Math.max(x1 - x0, y1 - y0, 1e-12);
    vf.s = sc; vf.dpr = 1; vf.W = Math.ceil((x1 - x0) * sc) + 6; vf.H = Math.ceil((y1 - y0) * sc) + 6; vf.cx = (x0 + x1) / 2; vf.cy = (y0 + y1) / 2;
    const R = FS.rasterField(vf, s, st.field, opts), c = document.createElement("canvas");
    c.width = R.W; c.height = R.H; c.getContext("2d").putImageData(R.img, 0, 0);
    return { key, canvas: c, v: vf };
  }
  function blit(r) {
    const k = V.s / r.v.s;
    ctx.drawImage(r.canvas, V.sx(r.v.wx(0)), V.sy(r.v.wy(0)), r.v.W * k, r.v.H * k);
  }
  function drawResults() {
    const s = st.solver, f = st.field;
    if ((f === "T" && !s.heat) || (f !== "T" && !s.flow)) { st.field = s.flow ? "speed" : "T"; buildToolbar(); }
    const opts = dispOpts(s), skey = st.field + "|" + JSON.stringify(opts) + "|" + (s.frame || 0) + "|" + st.disp.quality, key = V.key() + skey;
    if (!st.rasterFull || st.rasterFull.key !== skey) st.rasterFull = fullRaster(s, opts, skey);
    ctx.imageSmoothingEnabled = true;
    if (st.raster && st.raster.key !== key) {
      // moving: whole domain (coarse) underneath, the last sharp image on top; sharpen when idle
      blit(st.rasterFull);
      if (st.raster.skey === skey) blit(st.raster);
      clearTimeout(st.rasterTimer);
      st.rasterTimer = setTimeout(() => { st.raster = null; render(); }, 140);
    } else {
      if (!st.raster) {
        const vq = Object.assign(new FS.View(), V); vq.dpr = qualityDpr();      // render-quality setting
        const R = FS.rasterField(vq, s, st.field, opts);
        const c = document.createElement("canvas"); c.width = R.W; c.height = R.H;
        c.getContext("2d").putImageData(R.img, 0, 0);
        st.raster = { key, skey, canvas: c, lo: R.lo, hi: R.hi, v: Object.assign(new FS.View(), V) };
        drawColorbar();
      }
      ctx.drawImage(st.raster.canvas, 0, 0, V.W, V.H);
    }
    const light = darkMap(opts.cmap);
    if (st.disp.iso > 0) {
      const ik = skey + "|" + st.disp.iso;
      if (!st.iso || st.iso.key !== ik) st.iso = { key: ik, segs: FS.isolines(s, st.field, opts.range[0], opts.range[1], st.disp.iso) };
      FS.drawIsolines(ctx, V, st.iso.segs, light ? "rgba(255,255,255,.55)" : "rgba(20,30,40,.55)");
    }
    const ov = st.disp.overlay;
    if ((ov === "lines" || ov === "both") && s.flow) {
      if (!st.lines) st.lines = FS.streamlines(s, 26);
      FS.drawStreamlines(ctx, V, st.lines, light ? "rgba(255,255,255,.75)" : "rgba(20,30,40,.55)");
    }
    if (ov === "arrows" || ov === "both") {
      const kind = (st.disp.arrowKind === "heat" && s.heat) || !s.flow ? "heat" : "vel";
      const col = st.disp.arrowColor === "auto" ? (light ? "light" : "dark") : st.disp.arrowColor;
      FS.drawArrows(ctx, V, s, { kind, spacing: st.disp.spacing, scale: st.disp.scale, mode: st.disp.mode, color: col });
    }
  }

  function drawColorbar() {
    const info = FS.FIELD_INFO[st.field], lut = FS.lutBanded(dispCmap(), st.disp.bands, st.disp.vibrance), c = $("cbcv"), vert = landscape();
    c.width = vert ? 10 : 256; c.height = vert ? 256 : 10;
    const g = c.getContext("2d"), im = g.createImageData(c.width, c.height);
    for (let k = 0; k < 256; k++) for (let j = 0; j < 10; j++) {
      const o = vert ? 4 * ((255 - k) * 10 + j) : 4 * (j * 256 + k);
      im.data[o] = lut[3 * k]; im.data[o + 1] = lut[3 * k + 1]; im.data[o + 2] = lut[3 * k + 2]; im.data[o + 3] = 255;
    }
    g.putImageData(im, 0, 0);
    $("cbmin").textContent = fmtN(st.raster.lo); $("cbmax").textContent = fmtN(st.raster.hi); $("cbname").textContent = info.label;
  }
  const fmtN = (x) => Math.abs(x) >= 1e4 || (Math.abs(x) < 1e-3 && x !== 0) ? x.toExponential(2) : (+x.toPrecision(4)).toString();

  function drawLineProbe() {
    const L = st.line, ax = V.sx(L.a[0]), ay = V.sy(L.a[1]), bx = V.sx(L.b[0]), by = V.sy(L.b[1]);
    ctx.lineWidth = 4; ctx.strokeStyle = "#fff"; ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
    ctx.lineWidth = 2; ctx.strokeStyle = "#e65100"; ctx.setLineDash([7, 5]); ctx.stroke(); ctx.setLineDash([]);
    ctx.font = "700 13px system-ui"; ctx.textBaseline = "middle";
    for (const [x, y, t] of [[ax, ay, "A"], [bx, by, "B"]]) {
      ctx.fillStyle = "#e65100"; ctx.beginPath(); ctx.arc(x, y, 9, 0, 7); ctx.fill();
      ctx.fillStyle = "#fff"; ctx.fillText(t, x - 4.5, y + 0.5);
    }
    ctx.textBaseline = "alphabetic";
  }

  function drawPreview() {
    const P = st.pts, p = st.placing ? st.placing.p : null;
    ctx.lineWidth = 2; ctx.strokeStyle = "#fb8c00"; ctx.setLineDash([6, 5]);
    const t = st.tool;
    if (p && P.length) {
      ctx.beginPath();
      if (t === "line") { ctx.moveTo(V.sx(P[P.length - 1][0]), V.sy(P[P.length - 1][1])); ctx.lineTo(V.sx(p[0]), V.sy(p[1])); }
      else if (t === "rect") { const a = P[0]; ctx.rect(Math.min(V.sx(a[0]), V.sx(p[0])), Math.min(V.sy(a[1]), V.sy(p[1])), Math.abs(V.sx(p[0]) - V.sx(a[0])), Math.abs(V.sy(p[1]) - V.sy(a[1]))); }
      else if (t === "circle") { ctx.arc(V.sx(P[0][0]), V.sy(P[0][1]), Math.hypot(p[0] - P[0][0], p[1] - P[0][1]) * V.s, 0, 7); }
      else if (t === "carc") {
        if (P.length === 1) { ctx.moveTo(V.sx(P[0][0]), V.sy(P[0][1])); ctx.lineTo(V.sx(p[0]), V.sy(p[1])); }
        else { const r = Math.hypot(P[1][0] - P[0][0], P[1][1] - P[0][1]); const a1 = Math.atan2(p[1] - P[0][1], p[0] - P[0][0]); const end = [P[0][0] + r * Math.cos(a1), P[0][1] + r * Math.sin(a1)]; FS.entPath(ctx, V, FS.Arc.fromCenter(P[0], P[1], end, st.arcCCW)); }
      } else if (t === "arc3") {
        if (P.length === 1) { ctx.moveTo(V.sx(P[0][0]), V.sy(P[0][1])); ctx.lineTo(V.sx(p[0]), V.sy(p[1])); }
        else { const a = FS.Arc.from3(P[0], P[1], p); if (a) FS.entPath(ctx, V, a); }
      }
      ctx.stroke();
    }
    ctx.setLineDash([]);
    for (const q of P) { ctx.fillStyle = "#fb8c00"; ctx.beginPath(); ctx.arc(V.sx(q[0]), V.sy(q[1]), 5, 0, 7); ctx.fill(); }
    if (p) {
      const X = V.sx(p[0]), Y = V.sy(p[1]);
      ctx.strokeStyle = st.placing.kind === "point" ? "#e65100" : "#1e88e5"; ctx.lineWidth = 2;
      if (st.placing.kind === "point") ctx.strokeRect(X - 8, Y - 8, 16, 16);
      ctx.beginPath(); ctx.moveTo(X - 14, Y); ctx.lineTo(X + 14, Y); ctx.moveTo(X, Y - 14); ctx.lineTo(X, Y + 14); ctx.stroke();
    }
  }

  // Magnifier: placed in the screen corner farthest from the finger, the snapped point and the
  // line being drawn, so the loupe never sits on top of what it is magnifying.
  const LOUPE = 132;
  function loupeRect(px, py, seg) {
    const m = 10, top = 44, bot = st.pts.length ? 76 : 14;   // keep clear of the coordinate pill and chips
    const C = [[m, top], [V.W - LOUPE - m, top], [m, V.H - LOUPE - bot], [V.W - LOUPE - m, V.H - LOUPE - bot]];
    const segDist = (x, y) => {
      if (!seg) return Infinity;
      const [ax, ay, bx, by] = seg, dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy;
      let t = L2 ? ((x - ax) * dx + (y - ay) * dy) / L2 : 0; t = Math.max(0, Math.min(1, t));
      return Math.hypot(ax + t * dx - x, ay + t * dy - y);
    };
    let best = C[0], score = -Infinity;
    for (const [x, y] of C) {
      const cx = x + LOUPE / 2, cy = y + LOUPE / 2;
      const s = Math.min(Math.hypot(cx - px, cy - py), segDist(cx, cy) + 30);
      if (s > score) { score = s; best = [x, y]; }
    }
    return best;
  }
  function drawLoupe() {
    const { p, sx, sy } = st.placing, dpr = V.dpr, Lw = loupe.width, zoom = 2.4;
    const X = V.sx(p[0]) * dpr, Y = V.sy(p[1]) * dpr, R = Lw / (2 * zoom);
    lctx.fillStyle = "#fff"; lctx.fillRect(0, 0, Lw, Lw);
    lctx.imageSmoothingEnabled = false;
    lctx.drawImage(cv, X - R, Y - R, 2 * R, 2 * R, 0, 0, Lw, Lw);
    const c = Lw / 2;   // crisp target ring at the loupe centre
    lctx.strokeStyle = "rgba(230,81,0,.9)"; lctx.lineWidth = 2 * dpr;
    lctx.beginPath(); lctx.arc(c, c, 12 * dpr, 0, 7); lctx.stroke();
    let seg = null;
    if (st.pts.length) { const q = st.pts[st.pts.length - 1]; seg = [V.sx(q[0]), V.sy(q[1]), V.sx(p[0]), V.sy(p[1])]; }
    const [left, top] = loupeRect(V.sx(p[0]), V.sy(p[1]), seg);
    // also keep away from the finger itself
    loupe.style.left = left + "px"; loupe.style.top = top + "px"; loupe.style.display = "block";
    $("btnFit").style.visibility = "hidden";
    st.loupeAt = [left, top, LOUPE, sx, sy];
  }

  function updateOverlays() {
    const c = $("coord"), h = $("hint");
    if (st.placing) {
      const p = st.placing.p, P = st.pts;
      let s = `x ${fmtN(p[0])}  y ${fmtN(p[1])}`;
      if (P.length && (st.tool === "line" || st.tool === "circle")) { const q = P[P.length - 1]; const L = Math.hypot(p[0] - q[0], p[1] - q[1]); s += st.tool === "circle" ? `  r ${fmtN(L)}` : `  L ${fmtN(L)} ∠${(Math.atan2(p[1] - q[1], p[0] - q[0]) * 180 / Math.PI).toFixed(1)}°`; }
      if (st.placing.kind) s += `  [${st.placing.kind}]`;
      c.textContent = s; c.classList.remove("hidden"); h.classList.add("hidden");
    } else {
      c.classList.add("hidden"); h.classList.remove("hidden"); loupe.style.display = "none"; $("btnFit").style.visibility = "";
      h.textContent = hintText();
    }
    $("chainbar").classList.toggle("hidden", !(st.tab === "sketch" && st.tool === "line" && st.pts.length > 0));
    $("arcdir").classList.toggle("hidden", !(st.tab === "sketch" && st.tool === "carc" && st.pts.length === 2));
    $("btnArcDir").textContent = "Direction: " + (st.arcCCW ? "↺ CCW" : "↻ CW");
    $("colorbar").classList.toggle("hidden", !(st.tab === "results" && st.solver));
    stage.classList.toggle("results-on", !!(st.tab === "results" && st.solver));
    stage.classList.toggle("dark-bg", !!(st.tab === "results" && st.solver && st.disp.background === "dark"));
    if (!(st.tab === "results" && st.probe)) $("probe").classList.add("hidden");
  }
  function hintText() {
    if (st.tab === "sketch") {
      if (st.tool === "select") return "Tap a shape to edit or delete it. Drag to pan, pinch to zoom.";
      const step = { line: ["Tap the start point", "Tap the next point · tap the first point to close"], rect: ["Tap the first corner", "Tap the opposite corner"], circle: ["Tap the centre", "Tap a point on the circle"], carc: ["Tap the centre", "Tap the start point", "Tap the end point"], arc3: ["Tap the start point", "Tap the end point", "Tap a point on the arc"] }[st.tool];
      return step[Math.min(st.pts.length, step.length - 1)] + ". Hold & drag to aim with the magnifier.";
    }
    if (st.tab === "bc") return st.multi ? "Multi-select: tap edges to add/remove, then edit." : "Tap an edge to set its flow & heat boundary conditions.";
    if (st.tab === "solve" && st.meshPlace) return { circle: ["Tap the centre of the refinement circle", "Tap a point on its edge (radius)"], rect: ["Tap the first corner of the refinement rectangle", "Tap the opposite corner"], point: ["Tap the singular point (snaps to corners)"] }[st.meshPlace.kind][st.meshPlace.pts.length] + " · Esc / Cancel to stop";
    if (st.tab === "solve") return st.mesh ? `Mesh: ${st.mesh.nt} elements · ${cellText()}` : "Set Physics and Refine, then tap Solve (meshes automatically).";
    if (st.tab === "results") return st.solver ? (st.solver.nframes > 1 ? `t = ${fmtN(st.solver.t)} (${st.solver.frame + 1}/${st.solver.nframes}) · ` : "") + "Tap to probe, or use Probe XY / Line." : "No results yet. Go to Solve.";
    return "";
  }
  function cellText() { const c = FS.classCounts(st.mesh); return `middle ${c.middle} · wall ${c.wall} · corner ${c.corner}`; }

  // ---------------------------------------------------------- toolbar
  function buildToolbar() {
    const tb = $("toolbar"); let h = "";
    const btn = (id, icon, label, on, cls) => `<button class="tool ${on ? "on" : ""} ${cls || ""}" data-act="${id}" title="${label}${KEYHINT[id] ? " (" + KEYHINT[id] + ")" : ""}">${svg(icon)}<span>${label}</span></button>`;
    if (st.tab === "sketch") {
      for (const t of ["select", "line", "rect", "circle", "carc", "arc3"]) h += btn("tool:" + t, t === "carc" ? "carc" : t, TOOL_NAMES[t], st.tool === t);
      h += '<div class="sep"></div>' + btn("xy", "xy", "Type XY") + btn("snap", "snap", "Snap") + btn("clear", "trash", "Clear all");
    } else if (st.tab === "bc") {
      h += btn("edges", "list", "Edge list") + btn("multi", "multi", "Multi-select", st.multi);
      if (st.sel.length) h += btn("editsel", "phys", `Edit (${st.sel.length})`) + btn("desel", "x", "Deselect");
    } else if (st.tab === "solve") {
      if (st.meshPlace) h += btn("mcancel", "x", "Cancel");
      else h += btn("phys", "phys", "Physics") + btn("refine", "refine", "Refine") + btn("mesh", "mesh", "Mesh") + btn("solve", "play", "Solve", false, "big green");
    } else {
      const s = st.solver;
      for (const [f, lab] of [["speed", "|u|"], ["u", "u"], ["v", "v"], ["p", "p"], ["vort", "ω"], ["T", "T"]]) {
        if (s && ((f === "T" && !s.heat) || (f !== "T" && !s.flow))) continue;
        h += `<button class="tool ${st.field === f ? "on" : ""}" data-act="field:${f}"><b style="font-size:19px">${lab}</b><span>${{ speed: "speed", u: "x-vel", v: "y-vel", p: "pressure", vort: "vorticity", T: "temp." }[f]}</span></button>`;
      }
      h += '<div class="sep"></div>' + btn("probexy", "probe", "Probe XY") + btn("lineprobe", "ruler", "Line") +
        (s ? btn("arrows", "arrows", "Arrows", st.disp.overlay !== "none") : "") + btn("display", "sliders", "Display") + btn("photo", "camera", "Picture") + btn("rmesh", "mesh", "Mesh", st.showMesh) + btn("summary", "sum", "Summary");
      if (s && s.nframes > 1) h += '<div class="sep"></div>' + btn("fprev", "prev", "Back") + btn("fplay", st.playing ? "pause" : "play", st.playing ? "Pause" : "Play", st.playing) + btn("fnext", "next", "Step");
    }
    tb.innerHTML = h;
    toolbarCues();
  }
  // fade + arrow cues when tools are scrolled out of view (horizontal strip, or vertical in landscape)
  function toolbarCues() {
    const tb = $("toolbar"), vert = landscape();
    const pos = vert ? tb.scrollTop : tb.scrollLeft, size = vert ? tb.clientHeight : tb.clientWidth, full = vert ? tb.scrollHeight : tb.scrollWidth;
    $("tbwrap").classList.toggle("more-end", pos + size < full - 4);
    $("tbwrap").classList.toggle("more-start", pos > 4);
  }
  $("toolbar").addEventListener("scroll", toolbarCues, { passive: true });
  for (const [id, dir] of [["tbMore", 1], ["tbLess", -1]]) $(id).addEventListener("click", () => {
    const tb = $("toolbar"), vert = landscape(), d = dir * 0.7 * (vert ? tb.clientHeight : tb.clientWidth);
    tb.scrollBy({ left: vert ? 0 : d, top: vert ? d : 0, behavior: "smooth" });
  });
  $("toolbar").addEventListener("click", (ev) => {
    const b = ev.target.closest("[data-act]"); if (!b) return;
    const a = b.dataset.act;
    if (a.startsWith("tool:")) { st.tool = a.slice(5); st.pts = []; st.chainStart = null; st.sel = []; buildToolbar(); render(); return; }
    if (a.startsWith("field:")) { st.field = a.slice(6); st.raster = null; buildToolbar(); render(); return; }
    ({
      xy: xySheet, snap: snapSheet, clear: clearSheet, edges: edgeList, phys: physicsSheet, mesh: () => doMesh(true), solve: doSolve, summary: summarySheet,
      multi() { st.multi = !st.multi; if (!st.multi && st.sel.length > 1) st.sel = st.sel.slice(0, 1); buildToolbar(); render(); },
      editsel() { if (st.sel.length) bcSheet(); }, desel() { st.sel = []; closeSheet(); buildToolbar(); render(); },
      lines() { st.showLines = !st.showLines; buildToolbar(); render(); }, rmesh() { st.showMesh = !st.showMesh; buildToolbar(); render(); },
      probexy: probeSheet, lineprobe: lineSheet, display: displaySheet, photo: photoSheet, refine: refineSheet,
      mcancel() { st.meshPlace = null; st.placing = null; buildToolbar(); render(); },
      arrows() { st.disp.overlay = st.disp.overlay === "none" ? (st.disp.lastOverlay || "arrows") : (st.disp.lastOverlay = st.disp.overlay, "none"); saveDisp(); buildToolbar(); render(); },
      fprev() { stopPlay(); showFrame(st.solver.frame - 1); }, fnext() { stopPlay(); showFrame(st.solver.frame + 1); },
      fplay() { if (st.playing) { stopPlay(); buildToolbar(); return; } st.playing = true; buildToolbar(); playLoop(); },
    })[a]();
  });

  // ------------------------------------------------------- transient frames (when the solver has them)
  async function showFrame(k) {
    const s = st.solver; if (!s || !(s.nframes > 1)) return;
    k = ((k % s.nframes) + s.nframes) % s.nframes;
    await s.loadFrame(k); st.raster = null; st.rasterFull = null; st.iso = null; st.lines = null; st.diag = s.diagnostics(); render();
  }
  function stopPlay() { st.playing = false; }
  async function playLoop() {
    while (st.playing && st.solver && st.tab === "results") { await showFrame(st.solver.frame + 1); await sleep(90); }
    st.playing = false; buildToolbar();
  }

  function setTab(t) {
    st.tab = t; st.placing = null; st.probe = null; st.playing = false; st.meshPlace = null;
    if (t !== "sketch") { st.pts = []; st.chainStart = null; }
    if (t !== "bc" && t !== "sketch") st.sel = [];
    closeSheet();
    document.querySelectorAll("#tabs button").forEach((b) => b.classList.toggle("on", b.dataset.tab === t));
    buildToolbar(); render();
    if (t === "results" && !st.solver) toast("Solve first (tab 3)");
  }
  document.querySelectorAll("#tabs button").forEach((b) => b.addEventListener("click", () => setTab(b.dataset.tab)));

  // ---------------------------------------------------------- snapping
  function snap(px, py) {
    let p = [V.wx(px), V.wy(py)], kind = "";
    if (st.snapPts) {
      let best = null, bd = 26;
      const cands = [];
      for (const e of st.sk.entities) cands.push(...e.snapPoints());
      if (st.tool === "line" && st.chainStart) cands.push(st.chainStart);   // never snap back onto the point just placed (zero radius / size)
      for (const q of cands) { const d = Math.hypot(V.sx(q[0]) - px, V.sy(q[1]) - py); if (d < bd) { bd = d; best = q; } }
      if (best) return { p: [best[0], best[1]], kind: "point" };
    }
    if (st.snapGrid !== "off") { const g = gridStep(); p = [Math.round(p[0] / g) * g, Math.round(p[1] / g) * g]; p = p.map((x) => +x.toPrecision(12)); kind = "grid"; }
    if (st.hv && st.tool === "line" && st.pts.length) {
      const a = st.pts[st.pts.length - 1], dx = V.sx(p[0]) - V.sx(a[0]), dy = V.sy(p[1]) - V.sy(a[1]);
      if (Math.abs(dy) < 14 && Math.abs(dx) > 14) { p = [p[0], a[1]]; kind = "horizontal"; }
      else if (Math.abs(dx) < 14 && Math.abs(dy) > 14) { p = [a[0], p[1]]; kind = "vertical"; }
    }
    return { p, kind };
  }

  function pick(px, py) {
    let best = null, bd = 28;
    for (const e of st.sk.entities) {
      const n = e.curved() ? 96 : 1;
      let prev = e.point(0);
      for (let k = 1; k <= n; k++) {
        const q = e.point(k / n);
        const ax = V.sx(prev[0]), ay = V.sy(prev[1]), bx = V.sx(q[0]), by = V.sy(q[1]);
        const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy;
        let t = L2 ? ((px - ax) * dx + (py - ay) * dy) / L2 : 0; t = Math.max(0, Math.min(1, t));
        const d = Math.hypot(ax + t * dx - px, ay + t * dy - py);
        if (d < bd) { bd = d; best = e; }
        prev = q;
      }
    }
    return best;
  }

  // ---------------------------------------------------------- drawing
  function addPoint(p) {
    st.lastPlaced = p;
    const t = st.tool, P = st.pts;
    const same = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-12;
    if (t === "line") {
      if (!P.length) { st.pts = [p]; st.chainStart = p; }
      else {
        if (same(p, P[P.length - 1])) return;
        snapshot(); st.sk.add(new FS.Line(P[P.length - 1], p));
        if (same(p, st.chainStart)) { st.pts = []; st.chainStart = null; toast("Shape closed ✓"); }
        else st.pts = [p];
        changed();
      }
    } else if (t === "rect") {
      P.push(p);
      if (P.length === 2) {
        const [a, b] = P;
        if (Math.abs(a[0] - b[0]) > 1e-12 && Math.abs(a[1] - b[1]) > 1e-12) { snapshot(); FS.rectangle(st.sk, Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])); changed(); }
        st.pts = [];
      }
    } else if (t === "circle") {
      P.push(p);
      if (P.length === 2) { const r = Math.hypot(P[1][0] - P[0][0], P[1][1] - P[0][1]); if (r > 1e-12) { snapshot(); st.sk.add(new FS.Circle(P[0], r)); changed(); } st.pts = []; }
    } else if (t === "carc") {
      P.push(p);
      if (P.length === 3) {
        const [c, s, e] = P, r = Math.hypot(s[0] - c[0], s[1] - c[1]);
        if (r > 1e-12) { const a1 = Math.atan2(e[1] - c[1], e[0] - c[0]); snapshot(); st.sk.add(FS.Arc.fromCenter(c, s, [c[0] + r * Math.cos(a1), c[1] + r * Math.sin(a1)], st.arcCCW)); changed(); }
        st.pts = [];
      }
    } else if (t === "arc3") {
      P.push(p);
      if (P.length === 3) { const a = FS.Arc.from3(...P); if (a) { snapshot(); st.sk.add(a); changed(); } else toast("Points are collinear", true); st.pts = []; }
    }
    render();
  }

  // ---------------------------------------------------------- pointers
  const ptrs = new Map(); let G = null;
  const isDraw = () => (st.tab === "sketch" && DRAW_TOOLS.includes(st.tool)) || (st.tab === "solve" && !!st.meshPlace);
  function local(e) { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
  let spaceDown = false;
  const boxMode = () => (st.tab === "sketch" && st.tool === "select") || st.tab === "bc";
  cv.addEventListener("pointerdown", (e) => {
    cv.setPointerCapture(e.pointerId);
    const [x, y] = local(e); ptrs.set(e.pointerId, [x, y]);
    const mouse = e.pointerType === "mouse";
    if (mouse && (e.button === 1 || e.button === 2 || (e.button === 0 && spaceDown))) {   // pan with any mouse
      G = { type: "pan", x0: x, y0: y, cx0: V.cx, cy0: V.cy, moved: false, button: e.button }; cv.style.cursor = "grabbing"; e.preventDefault(); return;
    }
    if (ptrs.size === 2) {
      const [a, b] = Array.from(ptrs.values());
      const cx = (a[0] + b[0]) / 2, cy = (a[1] + b[1]) / 2;
      G = { type: "pinch", d0: Math.hypot(a[0] - b[0], a[1] - b[1]), s0: V.s, wx: V.wx(cx), wy: V.wy(cy) };
      st.placing = null; render();
    } else if (ptrs.size === 1) {
      G = { type: "single", x0: x, y0: y, moved: false, cx0: V.cx, cy0: V.cy, mouse, shift: e.shiftKey };
      if (isDraw()) { const s = snap(x, y); st.placing = { p: s.p, kind: s.kind, sx: x, sy: y }; render(); }
    }
  });
  cv.addEventListener("pointermove", (e) => {
    const [x, y] = local(e);
    if (!ptrs.has(e.pointerId)) {   // mouse hover (desktop / tablet with mouse)
      if (e.pointerType === "mouse") {
        if (isDraw()) { const s = snap(x, y); st.placing = { p: s.p, kind: s.kind, sx: x, sy: y, hover: true }; render(); loupe.style.display = "none"; cv.style.cursor = "crosshair"; }
        else {
          const h = (boxMode() || (st.tab === "sketch")) ? pick(x, y) : null;
          if (h !== st.hover) { st.hover = h; render(); }
          cv.style.cursor = h ? "pointer" : st.tab === "results" && st.solver ? "crosshair" : "default";
          if (st.tab === "results" || st.tab === "solve" || st.tab === "bc" || st.tab === "sketch") { const c = $("coord"); c.textContent = `x ${fmtN(V.wx(x))}  y ${fmtN(V.wy(y))}`; c.classList.remove("hidden"); $("hint").classList.add("hidden"); }
        }
      }
      return;
    }
    ptrs.set(e.pointerId, [x, y]);
    if (!G) return;
    if (G.type === "pan") {
      if (Math.hypot(x - G.x0, y - G.y0) > 3) G.moved = true;
      V.cx = G.cx0 - (x - G.x0) / V.s; V.cy = G.cy0 + (y - G.y0) / V.s; render(); return;
    }
    if (G.type === "pinch" && ptrs.size >= 2) {
      const [a, b] = Array.from(ptrs.values());
      const cx = (a[0] + b[0]) / 2, cy = (a[1] + b[1]) / 2, d = Math.hypot(a[0] - b[0], a[1] - b[1]);
      V.s = Math.max(1e-3, G.s0 * d / Math.max(G.d0, 1));
      V.cx = G.wx - (cx - V.W / 2) / V.s; V.cy = G.wy + (cy - V.H / 2) / V.s;
      render();
    } else if (G.type === "single") {
      if (Math.hypot(x - G.x0, y - G.y0) > 8) G.moved = true;
      if (isDraw()) { const s = snap(x, y); st.placing = { p: s.p, kind: s.kind, sx: x, sy: y }; render(); }
      else if (G.moved && G.mouse && boxMode()) { G.box = [G.x0, G.y0, x, y]; render(); drawBox(G.box); }    // mouse drag: box select
      else if (G.moved) { V.cx = G.cx0 - (x - G.x0) / V.s; V.cy = G.cy0 + (y - G.y0) / V.s; render(); }
    }
  });
  // selection box: left->right = window (fully inside), right->left = crossing (touching), like CAD
  function drawBox(b) {
    const [x0, y0, x1, y1] = b, cross = x1 < x0;
    ctx.save(); ctx.lineWidth = 1.5; ctx.setLineDash(cross ? [6, 4] : []);
    ctx.strokeStyle = cross ? "#2e7d32" : "#1e88e5"; ctx.fillStyle = cross ? "rgba(46,125,50,.08)" : "rgba(30,136,229,.08)";
    ctx.beginPath(); ctx.rect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0)); ctx.fill(); ctx.stroke(); ctx.restore();
  }
  function boxSelect(b, add) {
    const [x0, y0, x1, y1] = b, cross = x1 < x0, L = Math.min(x0, x1), R = Math.max(x0, x1), T = Math.min(y0, y1), B = Math.max(y0, y1);
    const inBox = (p) => { const X = V.sx(p[0]), Y = V.sy(p[1]); return X >= L && X <= R && Y >= T && Y <= B; };
    const hits = st.sk.entities.filter((e) => { const n = e.curved() ? 48 : 8, pts = []; for (let k = 0; k <= n; k++) pts.push(e.point(k / n)); return cross ? pts.some(inBox) : pts.every(inBox); });
    st.sel = add ? Array.from(new Set(st.sel.concat(hits))) : hits;
    if (st.tab === "bc" && st.sel.length > 1) st.multi = true;
    buildToolbar(); render();
    toast(`${st.sel.length} selected${st.sel.length ? (st.tab === "bc" ? " · E to edit" : " · Del to delete") : ""}`);
  }
  function escapeAction() {
    if (!$("sheet").classList.contains("hidden")) { closeSheet(); return; }
    if (st.meshPlace) { st.meshPlace = null; st.placing = null; buildToolbar(); render(); return; }
    if (st.pts.length) { st.pts = []; st.chainStart = null; render(); return; }
    if (st.sel.length) { st.sel = []; buildToolbar(); render(); return; }
    if (st.tab === "sketch" && st.tool !== "select") { st.tool = "select"; buildToolbar(); render(); }
  }
  function up(e, cancel) {
    if (!ptrs.has(e.pointerId)) return;
    const [x, y] = local(e);
    ptrs.delete(e.pointerId);
    if (G && G.type === "pan") {
      cv.style.cursor = "";
      if (!G.moved && G.button === 2 && !cancel) escapeAction();        // right-click = cancel / back
      G = null; render(); return;
    }
    if (G && G.type === "single" && ptrs.size === 0 && !cancel) {
      if (isDraw() && st.placing) { const p = st.placing.p; st.placing = null; if (st.meshPlace) meshPlacePoint(p); else addPoint(p); }
      else if (G.box) boxSelect(G.box, G.shift || e.shiftKey);
      else if (!G.moved) tap(x, y, e.shiftKey && G.mouse);
    }
    if (ptrs.size === 0) { G = null; if (st.placing && !st.placing.hover) { st.placing = null; } render(); }
    else if (G && G.type === "pinch") G = { type: "none" };
  }
  cv.addEventListener("pointerup", (e) => up(e, false));
  cv.addEventListener("contextmenu", (e) => e.preventDefault());
  cv.addEventListener("dblclick", () => { if (st.tab === "sketch" && st.tool === "line" && st.pts.length) { st.pts = []; st.chainStart = null; render(); toast("Line finished"); } });
  // stop the browser's synthesized "ghost" click from landing on a sheet that a tap just opened
  cv.addEventListener("touchend", (e) => { if (e.cancelable) e.preventDefault(); }, { passive: false });
  cv.addEventListener("touchstart", (e) => { if (e.cancelable) e.preventDefault(); }, { passive: false });
  cv.addEventListener("pointercancel", (e) => up(e, true));
  cv.addEventListener("pointerleave", (e) => {
    if (e.pointerType !== "mouse") return;
    if (st.placing && st.placing.hover) st.placing = null;
    if (st.hover) st.hover = null;
    $("coord").classList.add("hidden"); $("hint").classList.remove("hidden"); render();
  });
  cv.addEventListener("wheel", (e) => {
    e.preventDefault(); const [x, y] = local(e), wx = V.wx(x), wy = V.wy(y);
    const dy = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? V.H : 1);       // lines / pages -> pixels
    V.s *= Math.exp(-Math.max(-300, Math.min(300, dy)) * (e.ctrlKey ? 0.01 : 0.0018));  // any mouse wheel or trackpad
    V.s = Math.max(1e-6, Math.min(1e9, V.s));
    V.cx = wx - (x - V.W / 2) / V.s; V.cy = wy + (y - V.H / 2) / V.s; render();
  }, { passive: false });

  function tap(x, y, add) {
    if (st.tab === "sketch" && st.tool === "select") {
      const e = pick(x, y);
      if (add && e) { st.sel = st.sel.includes(e) ? st.sel.filter((q) => q !== e) : st.sel.concat([e]); buildToolbar(); render(); return; }
      st.sel = e ? [e] : []; render();
      if (e) bcSheet(); else closeSheet();
    } else if (st.tab === "bc") {
      const e = pick(x, y);
      if (!e) { if (!st.multi && !add) { st.sel = []; closeSheet(); } }
      else if (st.multi || add) { if (add) st.multi = true; st.sel = st.sel.includes(e) ? st.sel.filter((q) => q !== e) : st.sel.concat([e]); }
      else { st.sel = [e]; bcSheet(); }
      buildToolbar(); render();
    } else if (st.tab === "results" && st.solver) {
      const wx = V.wx(x), wy = V.wy(y), s = st.solver;
      if (!s.locate(wx, wy)) { st.probe = null; $("probe").classList.add("hidden"); render(); return; }
      st.probe = [wx, wy];
      let t = `x ${fmtN(wx)}  y ${fmtN(wy)}`;
      if (s.flow) { const u = s.evaluate(wx, wy, "u"), v = s.evaluate(wx, wy, "v"); t += `\nu  ${fmtN(u)}\nv  ${fmtN(v)}\n|u| ${fmtN(Math.hypot(u, v))}\np  ${fmtN(s.evaluate(wx, wy, "p"))}`; }
      if (s.heat) t += `\nT  ${fmtN(s.evaluate(wx, wy, "T"))}`;
      const pr = $("probe"); pr.textContent = t; pr.classList.remove("hidden");
      placeFloat(pr, x, y);
      render();
    }
  }

  // place a floating box near (x, y) without covering the hint, the Fit button or the colour bar
  function placeFloat(el, x, y) {
    const sr = stage.getBoundingClientRect(), w = el.offsetWidth, h = el.offsetHeight, pad = 6;
    const rel = (id) => { const e = $(id); if (!e || e.classList.contains("hidden") || e.style.visibility === "hidden") return null; const r = e.getBoundingClientRect(); return r.width ? [r.left - sr.left, r.top - sr.top, r.right - sr.left, r.bottom - sr.top] : null; };
    const avoid = ["hint", "btnFit", "colorbar"].map(rel).filter(Boolean);
    const hit = (L, T) => avoid.some((b) => L < b[2] + pad && b[0] < L + w + pad && T < b[3] + pad && b[1] < T + h + pad);
    const cands = [[x + 16, y - h / 2], [x - w - 16, y - h / 2], [x - w / 2, y + 18], [x - w / 2, y - h - 18], [x + 16, y - h - 10], [x - w - 16, y + 10]];
    const clamp = ([L, T]) => [Math.max(pad, Math.min(V.W - w - pad, L)), Math.max(pad, Math.min(V.H - h - pad, T))];
    let best = clamp(cands[0]);
    for (const c of cands) { const q = clamp(c); if (!hit(q[0], q[1])) { best = q; break; } }
    if (hit(best[0], best[1])) {                     // scan for any free spot
      outer: for (let T = pad; T < V.H - h; T += 12) for (let L = pad; L < V.W - w; L += 12) if (!hit(L, T)) { best = [L, T]; break outer; }
    }
    el.style.left = best[0] + "px"; el.style.top = best[1] + "px";
  }

  $("btnChainDone").onclick = () => { st.pts = []; st.chainStart = null; render(); };
  $("btnChainClose").onclick = () => { if (st.chainStart && st.pts.length) addPoint(st.chainStart); };
  $("btnArcDir").onclick = () => { st.arcCCW = !st.arcCCW; render(); };
  $("btnFit").onclick = fit;
  $("btnUndo").onclick = undo;
  $("btnRedo").onclick = redo;

  // ------------------------------------------------------------ sheets
  let sheetOpened = 0;
  document.getElementById("sheet").addEventListener("click", (e) => { if (performance.now() - sheetOpened < 200) { e.stopPropagation(); e.preventDefault(); } }, true);
  function openSheet(html, mount) {
    if ($("sheet").classList.contains("hidden")) sheetOpened = performance.now();
    $("sheetBody").innerHTML = html; $("sheet").classList.remove("hidden"); $("scrim").classList.remove("hidden");
    document.body.classList.add("side-open");           // wide screens: sheet docks as a side panel
    $("probe").classList.add("hidden");
    $("sheet").scrollTop = 0;
    if (mount) mount($("sheetBody"));
  }
  function closeSheet() { $("sheet").classList.add("hidden"); $("scrim").classList.add("hidden"); document.body.classList.remove("side-open"); }
  $("scrim").onclick = () => { closeSheet(); };
  const num = (v) => { const x = parseFloat(String(v).replace(",", ".")); return isFinite(x) ? x : null; };
  const fmtIn = (v) => (v === "" || v == null || !isFinite(+v)) ? "" : String(+(+v).toPrecision(8));
  const inp = (id, label, val, help) => `<div class="field"><label for="${id}">${label}</label><input id="${id}" type="number" step="any" inputmode="decimal" value="${fmtIn(val)}">${help ? `<small>${help}</small>` : ""}</div>`;
  const D2R = Math.PI / 180, R2D = 180 / Math.PI;
  const chipRow = (grp, opts, cur) => `<div class="chips">${opts.map(([k, lab]) => `<button class="chip ${k === cur ? "on" : ""}" data-${grp}="${k}">${lab}</button>`).join("")}</div>`;

  function bcSheet() {
    const es = st.sel; if (!es.length) return;
    const e = es[0], bc = e.bc;
    const chips = (list, cur, grp, names) => `<div class="chips">${list.map((k) => `<button class="chip ${k === cur ? "on" : ""}" data-${grp}="${k}">${names[k]}</button>`).join("")}</div>`;
    const FN = { wall: "Wall", moving: "Moving wall", inlet: "Inlet", outlet: "Outlet", slip: "Slip / symmetry" };
    const HN = { insulated: "Insulated", temperature: "Temperature", flux: "Heat flux", convection: "Convection" };
    let flowIn = "";
    const polar = st.vecMode === "polar";
    if (bc.flow === "moving") {
      const ux = +bc.flowVal[0] || 0, uy = +bc.flowVal[1] || 0;
      flowIn = `<div class="sub" style="margin-top:8px">Wall velocity vector</div>${chipRow("vmode", [["xy", "Components Ux, Uy"], ["polar", "Magnitude & direction"]], polar ? "polar" : "xy")}` +
        (polar ? `<div class="row">${inp("vm", "Speed |U|", Math.hypot(ux, uy))}${inp("va", "Direction θ°", Math.atan2(uy, ux) * R2D, "from +x, counter-clockwise")}</div>`
          : `<div class="row">${inp("fv0", "Ux", ux)}${inp("fv1", "Uy", uy)}</div>`);
    }
    if (bc.flow === "inlet") {
      const ang = bc.flowVal[2], hasAng = ang !== undefined && ang !== null && ang !== "" && isFinite(+ang);
      flowIn = `<div class="row">${inp("fv0", "Speed U (into domain)", bc.flowVal[0], (+bc.flowVal[1] === 1 ? "peak of parabola" : "uniform"))}</div><div class="chips"><button class="chip ${+bc.flowVal[1] !== 1 ? "on" : ""}" data-prof="0">Uniform</button><button class="chip ${+bc.flowVal[1] === 1 ? "on" : ""}" data-prof="1">Parabolic</button></div>` +
        `<div class="sub" style="margin-top:8px">Inflow direction</div>${chipRow("idir", [["n", "Normal to edge"], ["a", "At angle θ"]], hasAng ? "a" : "n")}` +
        (hasAng ? `<div class="row">${inp("ia", "Direction θ°", ang, "from +x, counter-clockwise")}</div>` : "");
    }
    const fdesc = { wall: "No-slip: u = 0", moving: "Wall moving with (Ux, Uy)", inlet: "Velocity −U·f(s)·n into the domain", outlet: "Do-nothing outflow: ν∂u/∂n − p n = 0", slip: "u·n = 0, zero shear" }[bc.flow];
    let heatIn = "";
    if (bc.heat === "temperature") heatIn = `<div class="row">${inp("hv0", "Temperature T", bc.heatVal[0])}</div>`;
    if (bc.heat === "flux") heatIn = `<div class="row">${inp("hv0", "Heat flux into fluid q", bc.heatVal[0], "q = q″/(ρc_p)")}</div>`;
    if (bc.heat === "convection") heatIn = `<div class="row">${inp("hv0", "h", bc.heatVal[0], "h/(ρc_p)")}${inp("hv1", "T∞", bc.heatVal[1])}</div>`;
    const geom = es.length === 1 ? `<h3>Geometry (exact values)</h3><div class="row" style="flex-wrap:wrap">${e.params().map((v, i) => `<div style="flex:1 1 30%">${inp("g" + i, e.paramNames()[i], +v.toPrecision(8))}</div>`).join("")}</div><button class="btn block" id="bGeom">Apply geometry</button>` : "";
    openSheet(`
      <h2>${es.length > 1 ? es.length + " edges selected" : "Edge #" + e.id}</h2>
      <div class="sub">${es.length > 1 ? "Changes apply to all selected edges" : e.describe()}</div>
      <h3>Flow boundary condition</h3>${chips(FS.FLOW_TYPES, bc.flow, "flow", FN)}<div class="sub" style="margin-top:6px">${fdesc}</div>${flowIn}
      <h3>Heat boundary condition</h3>${chips(FS.HEAT_TYPES, bc.heat, "heat", HN)}${heatIn}
      <h3>Mesh</h3><div class="row">${inp("eh", "Edge element size (blank = global)", e.h == null ? "" : e.h)}</div>
      ${geom}
      <div class="btnrow"><button class="btn danger" id="bDel">Delete</button><button class="btn primary" id="bDone">Done</button></div>`, (root) => {
      const apply = (fn, geomChange) => { snapshot(); for (const x of st.sel) fn(x); changed(geomChange === true); bcSheet(); };
      root.querySelectorAll("[data-flow]").forEach((b) => b.onclick = () => apply((x) => { x.bc.flow = b.dataset.flow; if (b.dataset.flow === "moving" && !x.bc.flowVal[0] && !x.bc.flowVal[1]) x.bc.flowVal = [1, 0]; if (b.dataset.flow === "inlet" && !x.bc.flowVal[0]) x.bc.flowVal = [1, 0]; }, false));
      root.querySelectorAll("[data-heat]").forEach((b) => b.onclick = () => apply((x) => { x.bc.heat = b.dataset.heat; }, false));
      root.querySelectorAll("[data-prof]").forEach((b) => b.onclick = () => apply((x) => { x.bc.flowVal = [x.bc.flowVal[0], +b.dataset.prof]; }, false));
      const bind = (id, fn) => { const el = root.querySelector("#" + id); if (el) el.onchange = () => { const v = num(el.value); if (v != null) { snapshot(); for (const x of st.sel) fn(x, v); changed(false); } }; };
      bind("fv0", (x, v) => { x.bc.flowVal[0] = v; }); bind("fv1", (x, v) => { x.bc.flowVal[1] = v; });
      const vm = root.querySelector("#vm"), va = root.querySelector("#va");
      const setPolar = () => { const m = num(vm.value), a = num(va.value); if (m == null || a == null) return; snapshot(); for (const x of st.sel) x.bc.flowVal = [m * Math.cos(a * D2R), m * Math.sin(a * D2R)]; changed(false); };
      if (vm) { vm.onchange = setPolar; va.onchange = setPolar; }
      root.querySelectorAll("[data-vmode]").forEach((b) => b.onclick = () => { st.vecMode = b.dataset.vmode; bcSheet(); });
      root.querySelectorAll("[data-idir]").forEach((b) => b.onclick = () => apply((x) => { x.bc.flowVal[2] = b.dataset.idir === "a" ? Math.round(Math.atan2(-edgeNormal(x)[1], -edgeNormal(x)[0]) * R2D) : null; }, false));
      bind("ia", (x, v) => { x.bc.flowVal[2] = v; });
      bind("hv0", (x, v) => (x.bc.heatVal = [v, x.bc.heatVal[1]])); bind("hv1", (x, v) => (x.bc.heatVal = [x.bc.heatVal[0], v]));
      const eh = root.querySelector("#eh");
      eh.onchange = () => { const v = num(eh.value); snapshot(); for (const x of st.sel) x.h = v != null && v > 0 ? v : null; changed(true); };
      const bg = root.querySelector("#bGeom");
      if (bg) bg.onclick = () => {
        const vals = e.params().map((_, i) => num(root.querySelector("#g" + i).value));
        if (vals.some((v) => v == null)) return toast("Enter all geometry values", true);
        snapshot();
        const old = e.endpoints(); e.setParams(vals); const nw = e.endpoints();
        if (old) { const tol = 1e-6 * st.sk.scale(); for (let k = 0; k < 2; k++) for (const x of st.sk.entities) if (x !== e && x.kind === "line") { if (Math.hypot(x.p0[0] - old[k][0], x.p0[1] - old[k][1]) < tol) x.p0 = nw[k].slice(); if (Math.hypot(x.p1[0] - old[k][0], x.p1[1] - old[k][1]) < tol) x.p1 = nw[k].slice(); } }
        changed(true); bcSheet(); toast("Geometry updated");
      };
      root.querySelector("#bDel").onclick = () => { snapshot(); for (const x of st.sel) st.sk.remove(x); st.sel = []; closeSheet(); buildToolbar(); changed(true); };
      root.querySelector("#bDone").onclick = () => { closeSheet(); if (!st.multi) st.sel = []; buildToolbar(); render(); };
    });
  }

  // outward unit normal at the middle of an edge (used to pre-fill a custom inflow angle)
  function edgeNormal(e) {
    const p = e.point(0.5), q = e.point(0.51), t = [q[0] - p[0], q[1] - p[1]], L = Math.hypot(t[0], t[1]) || 1;
    let n = [t[1] / L, -t[0] / L];
    const segs = []; for (const x of st.sk.entities) { const N = x.curved() ? 64 : 1; for (let k = 0; k < N; k++) { const a = x.point(k / N), b = x.point((k + 1) / N); segs.push([a[0], a[1], b[0], b[1]]); } }
    const d = 1e-4 * st.sk.scale(), dom = new FS.Domain(null, segs);
    if (dom.inside(p[0] + n[0] * d, p[1] + n[1] * d)) n = [-n[0], -n[1]];
    return n;
  }

  function edgeList() {
    const rows = st.sk.entities.map((e) => {
      const b = e.bc; let s = b.flow + (b.heat !== "insulated" ? " · " + b.heat : "");
      return `<button data-id="${e.id}"><span class="swatch" style="background:${FS.FLOW_COLOR[b.flow]}"></span><span>#${e.id} ${e.kind}</span><span class="meta">${s}</span></button>`;
    }).join("");
    openSheet(`<h2>Edges</h2><div class="sub">Tap an edge to edit it</div><div class="list">${rows || "<p>No edges yet.</p>"}</div>`, (root) => {
      root.querySelectorAll("[data-id]").forEach((b) => b.onclick = () => { st.sel = [st.sk.byId(+b.dataset.id)]; buildToolbar(); render(); bcSheet(); });
    });
  }

  function lastPoint() { return st.pts.length ? st.pts[st.pts.length - 1] : st.lastPlaced || null; }
  function xySheet() {
    if (!isDraw()) { st.tool = "line"; buildToolbar(); }
    const last = lastPoint();
    const circR = st.tool === "circle" && st.pts.length === 1;
    const mode = st.xyMode || "abs";
    const modes = [["abs", "x, y"], ["polar", "r, θ from origin"]].concat(last ? [["rel", "Length & angle"], ["delta", "Δx, Δy"]] : []).concat([["interp", "Between 2 points"]]);
    const m = modes.some(([k]) => k === mode) ? mode : "abs";
    const L = last ? `(${fmtN(last[0])}, ${fmtN(last[1])})` : "";
    const body = {
      abs: `<div class="row">${inp("ax", "x", "")}${inp("ay", "y", "")}</div>`,
      polar: `<div class="row">${inp("pr", "Radius r", "")}${inp("pt", "Angle θ°", "0", "from +x, counter-clockwise")}</div>`,
      rel: `<div class="sub">From the last point ${L}</div><div class="row">${inp("rl", "Length", "")}${inp("ra", "Angle θ°", "0", "from +x, counter-clockwise")}</div>`,
      delta: `<div class="sub">From the last point ${L}</div><div class="row">${inp("dx", "Δx", "")}${inp("dy", "Δy", "")}</div>`,
      interp: `<div class="sub">Point P = A + t·(B − A); t = 0.5 gives the midpoint</div><div class="row">${inp("ix0", "A x", last ? last[0] : "")}${inp("iy0", "A y", last ? last[1] : "")}</div><div class="row">${inp("ix1", "B x", "")}${inp("iy1", "B y", "")}</div><div class="row">${inp("it", "Fraction t", "0.5", "0 = A, 1 = B")}</div>`,
    }[m];
    openSheet(`<h2>Type a point</h2><div class="sub">Tool: ${TOOL_NAMES[st.tool]} · step ${st.pts.length + 1}</div>
      <h3>Enter as</h3>${chipRow("xm", modes, m)}${body}<button class="btn primary block" id="bPlace" style="margin-top:10px">Place point</button>
      ${circR ? `<h3>Circle radius</h3><div class="row">${inp("rr", "r", "")}</div><button class="btn primary block" id="bRad">Create circle</button>` : ""}`, (root) => {
      root.querySelectorAll("[data-xm]").forEach((b) => b.onclick = () => { st.xyMode = b.dataset.xm; xySheet(); });
      const g = (id) => num(root.querySelector("#" + id).value);
      const go = (p) => { p = p.map((v) => +v.toPrecision(12)); closeSheet(); st.lastPlaced = p; addPoint(p); toast(`Point (${fmtN(p[0])}, ${fmtN(p[1])}) placed`); };
      root.querySelector("#bPlace").onclick = () => {
        if (m === "abs") { const x = g("ax"), y = g("ay"); if (x == null || y == null) return toast("Enter x and y", true); go([x, y]); }
        else if (m === "polar") { const r = g("pr"), t = g("pt") || 0; if (r == null) return toast("Enter a radius", true); go([r * Math.cos(t * D2R), r * Math.sin(t * D2R)]); }
        else if (m === "rel") { const l = g("rl"), a = g("ra") || 0; if (l == null) return toast("Enter a length", true); go([last[0] + l * Math.cos(a * D2R), last[1] + l * Math.sin(a * D2R)]); }
        else if (m === "delta") { go([last[0] + (g("dx") || 0), last[1] + (g("dy") || 0)]); }
        else { const v = ["ix0", "iy0", "ix1", "iy1", "it"].map(g); if (v.some((q) => q == null)) return toast("Enter A, B and t", true); go([v[0] + v[4] * (v[2] - v[0]), v[1] + v[4] * (v[3] - v[1])]); }
      };
      const bra = root.querySelector("#bRad"); if (bra) bra.onclick = () => { const r = g("rr"); if (!(r > 0)) return toast("Enter a radius", true); go([last[0] + r, last[1]]); };
    });
  }

  // ---------------------------------------------------------- interpolation (results)
  const PROBE_FIELDS = [["u", "u"], ["v", "v"], ["speed", "|u|"], ["p", "p"], ["T", "T"], ["vort", "ω"]];
  function probeValues(x, y) {
    const s = st.solver; if (!s || !s.locate(x, y)) return null;
    const out = {};
    for (const [f] of PROBE_FIELDS) { if ((f === "T" && !s.heat) || (f !== "T" && !s.flow)) continue; out[f] = s.evaluate(x, y, f); }
    return out;
  }
  function probeSheet(res) {
    const s = st.solver; if (!s) return toast("Solve first", true);
    const mode = st.probeMode || "abs", lp = st.probe;
    const modes = [["abs", "x, y"], ["polar", "r, θ from origin"]].concat(lp ? [["rel", "Length & angle from last"]] : []);
    const body = {
      abs: `<div class="row">${inp("qx", "x", lp ? +lp[0].toPrecision(6) : "")}${inp("qy", "y", lp ? +lp[1].toPrecision(6) : "")}</div>`,
      polar: `<div class="row">${inp("qr", "Radius r", "")}${inp("qt", "Angle θ°", "0", "from +x, counter-clockwise")}</div>`,
      rel: `<div class="sub">From (${lp ? fmtN(lp[0]) + ", " + fmtN(lp[1]) : ""})</div><div class="row">${inp("ql", "Length", "")}${inp("qa", "Angle θ°", "0")}</div>`,
    }[modes.some(([k]) => k === mode) ? mode : "abs"];
    let table = "";
    if (res) {
      const r = res.v, vel = s.flow ? `<tr><td>Velocity direction</td><td>${fmtN(Math.atan2(r.v, r.u) * R2D)}°</td></tr>` : "";
      table = `<h3>Interpolated at (${fmtN(res.p[0])}, ${fmtN(res.p[1])})</h3><table class="kv">${PROBE_FIELDS.filter(([f]) => f in r).map(([f, l]) => `<tr><td>${l}</td><td>${fmtN(r[f])}</td></tr>`).join("")}${vel}</table>`;
    }
    openSheet(`<h2>Probe XY</h2><div class="sub">Values are interpolated with the element shape functions.</div>
      <h3>Point</h3>${chipRow("pm", modes, mode)}${body}<button class="btn primary block" id="bProbe" style="margin-top:10px">Interpolate</button>${table}
      <div class="btnrow"><button class="btn" id="bClose">Close</button></div>`, (root) => {
      root.querySelectorAll("[data-pm]").forEach((b) => b.onclick = () => { st.probeMode = b.dataset.pm; probeSheet(res); });
      const g = (id) => { const e = root.querySelector("#" + id); return e ? num(e.value) : null; };
      root.querySelector("#bProbe").onclick = () => {
        let p;
        if (root.querySelector("#qx")) { const x = g("qx"), y = g("qy"); if (x == null || y == null) return toast("Enter x and y", true); p = [x, y]; }
        else if (root.querySelector("#qr")) { const r = g("qr"), t = g("qt") || 0; if (r == null) return toast("Enter a radius", true); p = [r * Math.cos(t * D2R), r * Math.sin(t * D2R)]; }
        else { const l = g("ql"), a = g("qa") || 0; if (l == null) return toast("Enter a length", true); p = [lp[0] + l * Math.cos(a * D2R), lp[1] + l * Math.sin(a * D2R)]; }
        const v = probeValues(p[0], p[1]);
        if (!v) return toast("That point is outside the flow domain", true);
        st.probe = p; render(); probeSheet({ p, v });
      };
      root.querySelector("#bClose").onclick = closeSheet;
    });
  }

  function lineSheet(res) {
    const s = st.solver; if (!s) return toast("Solve first", true);
    const L = st.line || { a: ["", ""], b: ["", ""], n: 50, mode: "end", f: s.flow ? "speed" : "T" };
    const fields = PROBE_FIELDS.filter(([f]) => !((f === "T" && !s.heat) || (f !== "T" && !s.flow)));
    const dl = Math.hypot(L.b[0] - L.a[0], L.b[1] - L.a[1]) || "", da = isFinite(L.b[0] - L.a[0]) && L.b[0] !== "" ? Math.atan2(L.b[1] - L.a[1], L.b[0] - L.a[0]) * R2D : 0;
    let out = "";
    if (res) {
      const ok = res.rows.filter((r) => isFinite(r[3]));
      const lab = (fields.find(([f]) => f === res.f) || [0, res.f])[1];
      out = `<h3>${lab} along A → B (${ok.length}/${res.rows.length} points inside)</h3><canvas id="lplot" style="width:100%;height:170px;border:1px solid #e3e8ee;border-radius:10px"></canvas>
        <table class="kv"><tr><td>min / max</td><td>${fmtN(res.min)} / ${fmtN(res.max)}</td></tr><tr><td>mean along line</td><td>${fmtN(res.mean)}</td></tr>
        ${res.flux != null ? `<tr><td>Flow rate ∫u·n ds (n to the left of A→B)</td><td>${fmtN(res.flux)}</td></tr>` : ""}<tr><td>Line length</td><td>${fmtN(res.len)}</td></tr></table>
        <details style="margin-top:8px"><summary>Sample table (s, x, y, value)</summary><pre id="lcsv" style="font-size:11.5px;max-height:180px;overflow:auto;background:#f3f6f9;border-radius:8px;padding:8px">${res.csv}</pre></details>
        <div class="btnrow"><button class="btn" id="bCopy">Copy CSV</button></div>`;
    }
    openSheet(`<h2>Line probe</h2><div class="sub">Interpolate a field at evenly spaced points from A to B.</div>
      <h3>Start point A</h3><div class="row">${inp("la0", "A x", L.a[0])}${inp("la1", "A y", L.a[1])}</div>
      <h3>End point B</h3>${chipRow("lm", [["end", "B as x, y"], ["vec", "Length & direction"]], L.mode)}
      ${L.mode === "vec" ? `<div class="row">${inp("ll", "Length", dl)}${inp("lt", "Direction θ°", da, "from +x, counter-clockwise")}</div>` : `<div class="row">${inp("lb0", "B x", L.b[0])}${inp("lb1", "B y", L.b[1])}</div>`}
      <div class="row">${inp("ln", "Number of points", L.n)}</div>
      <h3>Field</h3>${chipRow("lf", fields, L.f)}
      <button class="btn primary block" id="bLine" style="margin-top:12px">Sample line</button>${out}
      <div class="btnrow"><button class="btn" id="bClr">Clear line</button><button class="btn" id="bClose">Close</button></div>`, (root) => {
      const g = (id) => { const e = root.querySelector("#" + id); return e ? num(e.value) : null; };
      const keep = () => {
        const a = [g("la0"), g("la1")]; let b;
        if (L.mode === "vec") { const l = g("ll"), t = g("lt") || 0; b = (a[0] != null && l != null) ? [a[0] + l * Math.cos(t * D2R), a[1] + l * Math.sin(t * D2R)] : L.b; }
        else b = [g("lb0"), g("lb1")];
        st.line = Object.assign({}, L, { a: a.map((v) => v == null ? "" : v), b: b.map((v) => v == null ? "" : v), n: Math.max(2, Math.min(2000, Math.round(g("ln") || 50))) });
      };
      root.querySelectorAll("[data-lm]").forEach((x) => x.onclick = () => { keep(); st.line.mode = x.dataset.lm; lineSheet(); });
      root.querySelectorAll("[data-lf]").forEach((x) => x.onclick = () => { keep(); st.line.f = x.dataset.lf; lineSheet(); });
      root.querySelector("#bLine").onclick = () => {
        keep(); const P = st.line;
        if ([...P.a, ...P.b].some((v) => v === "" || !isFinite(v))) return toast("Enter both points", true);
        const len = Math.hypot(P.b[0] - P.a[0], P.b[1] - P.a[1]); if (!(len > 0)) return toast("A and B must differ", true);
        const nx = -(P.b[1] - P.a[1]) / len, ny = (P.b[0] - P.a[0]) / len;      // unit normal, left of A→B
        const rows = []; let fl = 0, mean = 0, ws = 0, mn = Infinity, mx = -Infinity, csv = "s,x,y," + P.f + "\n";
        for (let k = 0; k < P.n; k++) {
          const t = k / (P.n - 1), x = P.a[0] + t * (P.b[0] - P.a[0]), y = P.a[1] + t * (P.b[1] - P.a[1]);
          const inside = !!s.locate(x, y), val = inside ? s.evaluate(x, y, P.f) : NaN, w = (k === 0 || k === P.n - 1 ? 0.5 : 1) * len / (P.n - 1);
          rows.push([t * len, x, y, val]);
          csv += `${+(t * len).toPrecision(8)},${+x.toPrecision(8)},${+y.toPrecision(8)},${isFinite(val) ? +val.toPrecision(8) : ""}\n`;
          if (isFinite(val)) { mn = Math.min(mn, val); mx = Math.max(mx, val); mean += w * val; ws += w; }
          if (inside && s.flow) fl += w * (s.evaluate(x, y, "u") * nx + s.evaluate(x, y, "v") * ny);
        }
        if (!ws) return toast("The line does not pass through the flow domain", true);
        render(); lineSheet({ rows, f: P.f, min: mn, max: mx, mean: mean / ws, flux: s.flow ? fl : null, len, csv });
      };
      root.querySelector("#bClr").onclick = () => { st.line = null; closeSheet(); render(); };
      root.querySelector("#bClose").onclick = closeSheet;
      const bc = root.querySelector("#bCopy");
      if (bc) bc.onclick = () => { copyText(res.csv); };
      const c = root.querySelector("#lplot"); if (c && res) plotLine(c, res);
    });
  }
  function displaySheet() {
    const s = st.solver; if (!s) return toast("Solve first", true);
    const D = st.disp, f = st.field, info = FS.FIELD_INFO[f], r = D.range[f] || { mode: "auto" };
    const chips = (grp, opts, cur) => `<div class="chips">${opts.map(([k, l]) => `<button class="chip ${String(k) === String(cur) ? "on" : ""}" data-${grp}="${k}">${l}</button>`).join("")}</div>`;
    const kinds = [["vel", "Velocity u"]].concat(s.heat ? [["heat", "Heat flux −κ∇T"]] : []);
    const kindNow = (D.arrowKind === "heat" && s.heat) || !s.flow ? "heat" : "vel";
    const [lo, hi] = dispOpts(s).range;
    openSheet(`<h2>Display</h2><div class="sub">Arrows and colours for the results view. Settings are remembered.</div>
      <h3>Overlay</h3>${chips("ov", (s.flow ? [["arrows", "Arrows"], ["lines", "Streamlines"], ["both", "Both"]] : [["arrows", "Arrows"]]).concat([["none", "None"]]), D.overlay)}
      <h3>Arrows show</h3>${chips("ak", s.flow ? kinds : [["heat", "Heat flux −κ∇T"]], kindNow)}
      <div class="sub">Length, thickness and opacity grow with the magnitude; slow regions get small, faint arrows.</div>
      <h3>Arrow density</h3>${chips("sp", [[56, "Sparse"], [40, "Medium"], [30, "Dense"], [22, "Very dense"], [16, "Max"]], D.spacing)}
      <h3>Arrow size</h3>${chips("sc", [[0.7, "Small"], [1, "Medium"], [1.4, "Large"], [1.9, "Extra large"]], D.scale)}
      <h3>Arrow length</h3>${chips("am", [["length", "∝ magnitude"], ["equal", "Equal (direction only)"]], D.mode)}
      <h3>Arrow colour</h3>${chips("ac", [["auto", "Auto"], ["light", "Light"], ["dark", "Dark"]], D.arrowColor)}
      <h3>Colour gradient · ${info.label}</h3>${chips("cm", [["auto", "Default"]].concat(FS.CMAPS.map((c) => [c, c[0].toUpperCase() + c.slice(1)])), D.cmap[f] || "auto")}
      <h3>Vibrance</h3>${chips("vb", [[0, "Natural"], [1, "Vivid"], [2, "Neon"]], D.vibrance)}
      <h3>Background</h3>${chips("bg", [["dark", "Dark"], ["light", "Light"]], D.background)}
      <h3>Render quality</h3>${chips("q", [["draft", "Draft (fast)"], ["standard", "Standard"], ["high", "High (screen)"], ["max", "Max (smoothest)"]], D.quality)}
      <h3>Colour bands</h3>${chips("bd", [[0, "Smooth"], [8, "8"], [12, "12"], [16, "16"], [24, "24"]], D.bands)}
      <h3>${f === "T" ? "Isotherms" : "Contour lines"}</h3>${chips("is", [[0, "Off"], [6, "6"], [10, "10"], [16, "16"]], D.iso)}
      <h3>Range</h3>${chips("rg", [["auto", "Auto"], ["sym", "Symmetric ±"], ["custom", "Custom"]], r.mode)}
      ${r.mode === "custom" ? `<div class="row">${inp("rlo", "Min", lo)}${inp("rhi", "Max", hi)}</div>` : `<div class="sub">Now ${fmtN(lo)} … ${fmtN(hi)}</div>`}
      <div class="btnrow"><button class="btn" id="bReset">Reset</button><button class="btn primary" id="bOk">Done</button></div>`, (root) => {
      const set = (fn, redraw) => { fn(); saveDisp(); st.raster = null; st.rasterFull = null; st.iso = null; buildToolbar(); render(); displaySheet(); };
      const on = (grp, fn) => root.querySelectorAll(`[data-${grp}]`).forEach((b) => b.onclick = () => set(() => fn(b.dataset[grp])));
      on("ov", (v) => { D.overlay = v; }); on("ak", (v) => { D.arrowKind = v; }); on("sp", (v) => { D.spacing = +v; });
      on("sc", (v) => { D.scale = +v; }); on("am", (v) => { D.mode = v; }); on("ac", (v) => { D.arrowColor = v; });
      on("cm", (v) => { D.cmap[f] = v; }); on("vb", (v) => { D.vibrance = +v; }); on("bg", (v) => { D.background = v; }); on("q", (v) => { D.quality = v; }); on("bd", (v) => { D.bands = +v; }); on("is", (v) => { D.iso = +v; });
      on("rg", (v) => { D.range[f] = Object.assign({}, D.range[f], { mode: v, lo: lo, hi: hi }); });
      for (const id of ["rlo", "rhi"]) { const el = root.querySelector("#" + id); if (el) el.onchange = () => { const a = num(root.querySelector("#rlo").value), b = num(root.querySelector("#rhi").value); if (a == null || b == null || !(b > a)) return toast("Max must be larger than min", true); set(() => { D.range[f] = { mode: "custom", lo: a, hi: b }; }); }; }
      root.querySelector("#bReset").onclick = () => set(() => { st.disp = Object.assign({}, DISP0, { cmap: {}, range: {} }); });
      root.querySelector("#bOk").onclick = closeSheet;
    });
  }
  // ---------------------------------------------------------- picture export
  const PIC_RES = { screen: 0, "1080": 1080, "1440": 1440, "2160": 2160, "4320": 4320 };
  function pictureSize() {
    const D = st.disp, dpr = window.devicePixelRatio || 1;
    if (D.picRes === "screen") return [Math.round(V.W * dpr), Math.round(V.H * dpr)];
    const short = PIC_RES[D.picRes], asp = D.picAspect;
    const ratio = asp === "landscape" ? 16 / 9 : asp === "portrait" ? 9 / 16 : asp === "square" ? 1 : V.W / V.H;
    return ratio >= 1 ? [Math.round(short * ratio), short] : [short, Math.round(short / ratio)];
  }
  function renderPicture(W, H) {
    const s = st.solver, D = st.disp, opts = dispOpts(s), k = Math.min(W, H) / Math.min(V.W, V.H);
    const c = document.createElement("canvas"); c.width = W; c.height = H;
    const g = c.getContext("2d"), info = FS.FIELD_INFO[st.field], light = darkMap(opts.cmap);
    const top = D.picTitle ? Math.round(0.075 * Math.min(W, H)) : Math.round(0.02 * Math.min(W, H)), bot = D.picBar ? Math.round(0.11 * Math.min(W, H)) : Math.round(0.02 * Math.min(W, H));
    const vv = new FS.View(); vv.W = W; vv.H = H; vv.dpr = 1;
    const [lo, hi] = st.sk.bbox(); vv.fit(lo, hi, 0.04, top, bot);
    g.fillStyle = BG[D.background]; g.fillRect(0, 0, W, H);
    const R = FS.rasterField(vv, s, st.field, opts), tmp = document.createElement("canvas");
    tmp.width = R.W; tmp.height = R.H; tmp.getContext("2d").putImageData(R.img, 0, 0); g.drawImage(tmp, 0, 0);
    if (D.iso > 0) FS.drawIsolines(g, vv, FS.isolines(s, st.field, opts.range[0], opts.range[1], D.iso), light ? "rgba(255,255,255,.55)" : "rgba(20,30,40,.55)", k);
    if ((D.overlay === "lines" || D.overlay === "both") && s.flow) FS.drawStreamlines(g, vv, st.lines || (st.lines = FS.streamlines(s, 26)), light ? "rgba(255,255,255,.75)" : "rgba(20,30,40,.55)", k);
    if (D.overlay === "arrows" || D.overlay === "both") {
      const kind = (D.arrowKind === "heat" && s.heat) || !s.flow ? "heat" : "vel";
      FS.drawArrows(g, vv, s, { kind, spacing: D.spacing * k, scale: D.scale, mode: D.mode, color: D.arrowColor === "auto" ? (light ? "light" : "dark") : D.arrowColor, px: k });
    }
    FS.drawSketch(g, vv, st.sk, { thin: true, px: k, outline: D.background === "dark" ? "rgba(225,235,245,.9)" : null });
    const ink = D.background === "dark" ? "#e8eef5" : "#1a2330", fs = Math.round(0.03 * Math.min(W, H));
    if (D.picTitle) {
      g.fillStyle = ink; g.font = `700 ${Math.round(fs * 1.25)}px system-ui, sans-serif`; g.textBaseline = "middle";
      const name = { speed: "Speed |u|", u: "Velocity u", v: "Velocity v", p: "Pressure p", vort: "Vorticity ω", T: "Temperature T" }[st.field];
      g.fillText(`${name}${s.nframes > 1 ? `  ·  t = ${fmtN(s.t)}` : ""}`, fs, top / 2);
      g.font = `400 ${Math.round(fs * 0.75)}px system-ui, sans-serif`; g.textAlign = "right"; g.globalAlpha = 0.7;
      g.fillText("FluidSim 2D", W - fs, top / 2); g.globalAlpha = 1; g.textAlign = "left";
    }
    if (D.picBar) {
      // bar across the bottom; min / field name / max underneath (never clipped)
      const lut = FS.lutBanded(opts.cmap, D.bands, D.vibrance), x0 = fs * 1.5, x1 = W - fs * 1.5, y = H - bot + fs * 0.6, bh = Math.max(6, fs * 0.65);
      for (let x = Math.floor(x0); x < x1; x++) { const i = Math.round((x - x0) / (x1 - x0) * 255); g.fillStyle = `rgb(${lut[3 * i]},${lut[3 * i + 1]},${lut[3 * i + 2]})`; g.fillRect(x, y, 1.5, bh); }
      g.fillStyle = ink; g.textBaseline = "top"; const ty = y + bh + fs * 0.35;
      g.font = `500 ${Math.round(fs * 0.8)}px ui-monospace, monospace`;
      g.textAlign = "left"; g.fillText(fmtN(opts.range[0]), x0, ty);
      g.textAlign = "right"; g.fillText(fmtN(opts.range[1]), x1, ty);
      g.textAlign = "center"; g.font = `700 ${Math.round(fs * 0.85)}px system-ui, sans-serif`; g.fillText(info.label, (x0 + x1) / 2, ty); g.textAlign = "left";
    }
    return c;
  }
  async function exportPicture(c) {
    const name = `FluidSim2D_${st.field}_${new Date().toISOString().slice(0, 19).replace(/[-:T]/g, "")}.png`;
    const P = window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform() && window.Capacitor.Plugins;
    if (P && P.Filesystem && P.Share) {                       // Android: write to cache, then the share sheet (Save to device / Photos / Drive …)
      const b64 = c.toDataURL("image/png").split(",")[1];
      const w = await P.Filesystem.writeFile({ path: name, data: b64, directory: "CACHE" });
      await P.Share.share({ title: "FluidSim 2D picture", files: [w.uri], dialogTitle: "Save or share the picture" });
      return "shared";
    }
    const blob = await new Promise((r) => c.toBlob(r, "image/png"));
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    return "downloaded";
  }
  function photoSheet() {
    const s = st.solver; if (!s) return toast("Solve first", true);
    const D = st.disp, [W, H] = pictureSize(), mp = (W * H / 1e6).toFixed(1);
    const chips = (grp, opts, cur) => `<div class="chips">${opts.map(([k, l]) => `<button class="chip ${String(k) === String(cur) ? "on" : ""}" data-${grp}="${k}">${l}</button>`).join("")}</div>`;
    openSheet(`<h2>Save image</h2><div class="sub">Exports the current result with your Display settings (colours, arrows, contours).</div>
      <h3>Resolution</h3>${chips("pr", [["screen", "Screen"], ["1080", "1080p"], ["1440", "1440p (2K)"], ["2160", "2160p (4K)"], ["4320", "4320p (8K)"]], D.picRes)}
      ${D.picRes !== "screen" ? `<h3>Shape</h3>${chips("pa", [["screen", "Like the screen"], ["landscape", "16:9"], ["portrait", "9:16"], ["square", "Square"]], D.picAspect)}` : ""}
      <div class="sub">Image: <b>${W} × ${H}</b> px (${mp} MP)${W * H > 20e6 ? " · large: may take a few seconds" : ""}</div>
      <h3>Include</h3>
      <label class="switch">Title (field name)<input type="checkbox" id="ptitle" ${D.picTitle ? "checked" : ""}></label>
      <label class="switch">Colour bar with range<input type="checkbox" id="pbar" ${D.picBar ? "checked" : ""}></label>
      <div class="btnrow"><button class="btn" id="bClose">Close</button><button class="btn primary" id="bSave">Save image</button></div>`, (root) => {
      const set = (fn) => { fn(); saveDisp(); photoSheet(); };
      root.querySelectorAll("[data-pr]").forEach((b) => b.onclick = () => set(() => { D.picRes = b.dataset.pr; }));
      root.querySelectorAll("[data-pa]").forEach((b) => b.onclick = () => set(() => { D.picAspect = b.dataset.pa; }));
      root.querySelector("#ptitle").onchange = (e) => { D.picTitle = e.target.checked; saveDisp(); };
      root.querySelector("#pbar").onchange = (e) => { D.picBar = e.target.checked; saveDisp(); };
      root.querySelector("#bClose").onclick = closeSheet;
      root.querySelector("#bSave").onclick = async () => {
        busy(true, `Rendering ${W} × ${H} image…`); await sleep(40);
        try { const c = renderPicture(W, H); const how = await exportPicture(c); busy(false); closeSheet(); toast(how === "shared" ? "Choose where to save the picture" : "Image saved to Downloads"); }
        catch (e) { busy(false); toast("Could not save the image: " + e.message, true, 5000); }
      };
    });
  }

  // ---------------------------------------------------------- mesh controls (refinement)
  const MC = () => (st.sk.mesh = Object.assign(FS.defaultMeshControls(), st.sk.mesh || {}));
  function drawMeshControls() {
    const mc = MC(), hg = st.sk.physics.h, col = "#ef6c00";
    ctx.save(); ctx.lineWidth = 2; ctx.font = "600 12px system-ui"; ctx.textBaseline = "middle";
    const label = (x, y, t) => { const w = ctx.measureText(t).width + 10; ctx.fillStyle = "rgba(255,255,255,.9)"; ctx.fillRect(x - 5, y - 9, w, 18); ctx.fillStyle = col; ctx.fillText(t, x, y); };
    mc.zones.forEach((z, i) => {
      ctx.strokeStyle = col; ctx.setLineDash([7, 5]); ctx.fillStyle = "rgba(239,108,0,.10)"; ctx.beginPath();
      if (z.type === "circle") ctx.arc(V.sx(z.c[0]), V.sy(z.c[1]), z.r * V.s, 0, 7);
      else ctx.rect(V.sx(Math.min(z.a[0], z.b[0])), V.sy(Math.max(z.a[1], z.b[1])), Math.abs(z.b[0] - z.a[0]) * V.s, Math.abs(z.b[1] - z.a[1]) * V.s);
      ctx.fill(); ctx.stroke(); ctx.setLineDash([]);
      const lx = z.type === "circle" ? V.sx(z.c[0]) + z.r * V.s * 0.72 : V.sx(Math.max(z.a[0], z.b[0])) + 4, ly = z.type === "circle" ? V.sy(z.c[1]) - z.r * V.s * 0.72 : V.sy(Math.max(z.a[1], z.b[1]));
      label(lx, ly, `R${i + 1} h=${fmtN(z.h)}`);
    });
    const pt = (p, h0, g, tag) => {
      const X = V.sx(p[0]), Y = V.sy(p[1]); ctx.strokeStyle = col; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(X - 7, Y - 7); ctx.lineTo(X + 7, Y + 7); ctx.moveTo(X + 7, Y - 7); ctx.lineTo(X - 7, Y + 7); ctx.stroke();
      const rg = (hg - h0) / Math.max(g, 1e-6);                 // radius where the grading reaches the global size
      if (rg > 0) { ctx.setLineDash([3, 4]); ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(X, Y, rg * V.s, 0, 7); ctx.stroke(); ctx.setLineDash([]); }
      if (tag) label(X + 9, Y - 12, tag);
    };
    mc.points.forEach((q, i) => pt(q.p, +q.h0, +(q.g == null ? mc.growth : q.g), `P${i + 1} h0=${fmtN(q.h0)}`));
    if (mc.autoCorners && st.sk.entities.length) {
      try {
        const cs = FS.singularCorners(st.sk, st.sk.loops().loops), h0 = hg * mc.cornerRatio;
        cs.forEach((c) => pt(c, h0, mc.cornerGrowth, ""));
      } catch (e) { /* open sketch: no corners */ }
    }
    // placement preview
    const P = st.meshPlace, q = st.placing && st.placing.p;
    if (P && P.pts.length && q) {
      ctx.strokeStyle = col; ctx.setLineDash([6, 5]); ctx.beginPath();
      const a = P.pts[0];
      if (P.kind === "circle") ctx.arc(V.sx(a[0]), V.sy(a[1]), Math.hypot(q[0] - a[0], q[1] - a[1]) * V.s, 0, 7);
      else ctx.rect(Math.min(V.sx(a[0]), V.sx(q[0])), Math.min(V.sy(a[1]), V.sy(q[1])), Math.abs(V.sx(q[0]) - V.sx(a[0])), Math.abs(V.sy(q[1]) - V.sy(a[1])));
      ctx.stroke(); ctx.setLineDash([]);
    }
    ctx.restore();
  }
  function startMeshPlace(kind) { st.meshPlace = { kind, pts: [] }; closeSheet(); buildToolbar(); render(); }
  function meshPlacePoint(p) {
    const P = st.meshPlace; if (!P) return;
    P.pts.push(p);
    const mc = MC(), hg = st.sk.physics.h;
    let item = null;
    if (P.kind === "point") item = ["points", { p: p.slice(), h0: +(hg / 8).toPrecision(3), g: 0.25, R: null }];
    else if (P.kind === "circle" && P.pts.length === 2) { const r = Math.hypot(p[0] - P.pts[0][0], p[1] - P.pts[0][1]); if (r > 0) item = ["zones", { type: "circle", c: P.pts[0].slice(), r: +r.toPrecision(6), h: +(hg / 4).toPrecision(3) }]; }
    else if (P.kind === "rect" && P.pts.length === 2) { const [a, b] = P.pts; if (a[0] !== b[0] && a[1] !== b[1]) item = ["zones", { type: "rect", a: [Math.min(a[0], b[0]), Math.min(a[1], b[1])], b: [Math.max(a[0], b[0]), Math.max(a[1], b[1])], h: +(hg / 4).toPrecision(3) }]; }
    if (item || (P.kind !== "point" && P.pts.length >= 2)) {
      st.meshPlace = null; buildToolbar();
      if (item) { snapshot(); mc[item[0]].push(item[1]); changed(true); zoneSheet(item[0], mc[item[0]].length - 1); }
    }
    render();
  }
  function refineSheet() {
    const mc = MC(), p = st.sk.physics, hg = p.h;
    const chips = (grp, opts, cur) => `<div class="chips">${opts.map(([k, l]) => `<button class="chip ${String(k) === String(cur) ? "on" : ""}" data-${grp}="${k}">${l}</button>`).join("")}</div>`;
    const rows = mc.zones.map((z, i) => `<button data-zone="${i}"><span class="swatch" style="background:#ef6c00"></span><span>R${i + 1} · ${z.type === "circle" ? "circle" : "rectangle"}</span><span class="meta">h = ${fmtN(z.h)}</span></button>`).join("") +
      mc.points.map((q, i) => `<button data-pt="${i}"><span class="swatch" style="background:#ef6c00"></span><span>P${i + 1} · singularity point</span><span class="meta">h0 = ${fmtN(q.h0)}, g = ${fmtN(q.g == null ? mc.growth : q.g)}</span></button>`).join("");
    const edges = st.sk.entities.filter((e) => e.h);
    let corners = 0; try { corners = FS.singularCorners(st.sk, st.sk.loops().loops).length; } catch (e) { }
    const est = (() => { try { const [lo, hi] = st.sk.bbox(); return Math.round(1.2 * (hi[0] - lo[0]) * (hi[1] - lo[1]) / (0.433 * hg * hg)); } catch (e) { return 0; } })();
    openSheet(`<h2>Mesh refinement</h2><div class="sub">Element size everywhere is the smallest of the rules below; sizes grow smoothly at the growth rate.</div>
      <h3>Global</h3><div class="row">${inp("mh", "Element size h", hg, "largest elements")}${inp("mg", "Growth rate", mc.growth, "size gain per unit distance")}</div>
      ${chips("mgc", [[0.15, "Gentle 0.15"], [0.3, "Normal 0.3"], [0.5, "Fast 0.5"]], mc.growth)}
      <h3>Singular corners (automatic)</h3>
      <label class="switch">Refine re-entrant corners radially (${corners} found)<input type="checkbox" id="mac" ${mc.autoCorners ? "checked" : ""}></label>
      <div class="sub">Size at the corner = ratio × h, growing as h0 + g·r with the distance r.</div>
      ${chips("mcr", [[0.5, "½ h"], [0.25, "¼ h"], [0.125, "⅛ h"], [0.0625, "1⁄16 h"]], mc.cornerRatio)}
      <div class="row">${inp("mcg", "Corner growth g", mc.cornerGrowth)}</div>
      <h3>Refinement regions & points</h3>
      <div class="btnrow" style="margin-top:4px"><button class="btn" id="addC">+ Circle</button><button class="btn" id="addR">+ Box</button><button class="btn" id="addP">+ Point</button></div>
      <div class="sub">Tap the canvas to place it (snaps to corners and points), then set its size. A point grades the mesh with the radius: h(r) = h0 + g·r.</div>
      <div class="list">${rows || '<p class="sub">None yet.</p>'}</div>
      <h3>Edge sizes</h3><div class="sub">${edges.length ? edges.map((e) => `#${e.id} ${e.kind}: h = ${fmtN(e.h)}`).join(" · ") : "None. Set an edge size in the Boundary tab (tap an edge → Mesh)."}</div>
      <h3>Mesh</h3><div class="sub">${st.mesh ? `Current mesh: ${st.mesh.nt} elements · min angle ${st.mesh.minAngle.toFixed(1)}° · ${cellText()}` : "Not meshed yet."} Uniform h alone would give ≈ ${est.toLocaleString()} elements.</div>
      <div class="btnrow"><button class="btn" id="bClose">Close</button><button class="btn primary" id="bMesh">Mesh now</button></div>`, (root) => {
      const set = (fn) => { snapshot(); fn(); changed(true); refineSheet(); };
      root.querySelector("#mh").onchange = (e) => { const v = num(e.target.value); if (v > 0) set(() => { p.h = v; }); };
      root.querySelector("#mg").onchange = (e) => { const v = num(e.target.value); if (v > 0) set(() => { mc.growth = Math.min(2, Math.max(0.05, v)); }); };
      root.querySelectorAll("[data-mgc]").forEach((b) => b.onclick = () => set(() => { mc.growth = +b.dataset.mgc; }));
      root.querySelector("#mac").onchange = (e) => set(() => { mc.autoCorners = e.target.checked; });
      root.querySelectorAll("[data-mcr]").forEach((b) => b.onclick = () => set(() => { mc.cornerRatio = +b.dataset.mcr; }));
      root.querySelector("#mcg").onchange = (e) => { const v = num(e.target.value); if (v > 0) set(() => { mc.cornerGrowth = v; }); };
      root.querySelector("#addC").onclick = () => startMeshPlace("circle");
      root.querySelector("#addR").onclick = () => startMeshPlace("rect");
      root.querySelector("#addP").onclick = () => startMeshPlace("point");
      root.querySelectorAll("[data-zone]").forEach((b) => b.onclick = () => zoneSheet("zones", +b.dataset.zone));
      root.querySelectorAll("[data-pt]").forEach((b) => b.onclick = () => zoneSheet("points", +b.dataset.pt));
      root.querySelector("#bClose").onclick = closeSheet;
      root.querySelector("#bMesh").onclick = () => { closeSheet(); doMesh(true); };
    });
  }
  function zoneSheet(kind, i) {
    const mc = MC(), z = mc[kind][i]; if (!z) return refineSheet();
    let body, fields;
    if (kind === "points") { body = `<div class="row">${inp("zx", "x", z.p[0])}${inp("zy", "y", z.p[1])}</div><div class="row">${inp("zh0", "Size at point h0", z.h0)}${inp("zg", "Growth g", z.g == null ? mc.growth : z.g)}${inp("zR", "Radius R", z.R == null ? "" : z.R, "blank = unlimited")}</div>`; fields = ["zx", "zy", "zh0", "zg", "zR"]; }
    else if (z.type === "circle") { body = `<div class="row">${inp("zx", "Centre x", z.c[0])}${inp("zy", "Centre y", z.c[1])}${inp("zr", "Radius", z.r)}</div><div class="row">${inp("zh", "Element size inside", z.h)}</div>`; fields = ["zx", "zy", "zr", "zh"]; }
    else { body = `<div class="row">${inp("zx0", "x min", z.a[0])}${inp("zy0", "y min", z.a[1])}</div><div class="row">${inp("zx1", "x max", z.b[0])}${inp("zy1", "y max", z.b[1])}</div><div class="row">${inp("zh", "Element size inside", z.h)}</div>`; fields = ["zx0", "zy0", "zx1", "zy1", "zh"]; }
    const title = kind === "points" ? `Singularity point P${i + 1}` : `Refinement region R${i + 1} (${z.type === "circle" ? "circle" : "rectangle"})`;
    openSheet(`<h2>${title}</h2><div class="sub">${kind === "points" ? "Elements grow with the distance r from the point: h(r) = h0 + g·r, up to the global size; R limits the reach." : "Inside: the given size. Outside: the size grows at the global growth rate."}</div>${body}
      <div class="btnrow"><button class="btn danger" id="bDel">Delete</button><button class="btn" id="bBack">Back</button><button class="btn primary" id="bOk">Done</button></div>`, (root) => {
      const g = (id) => num(root.querySelector("#" + id).value);
      fields.forEach((id) => root.querySelector("#" + id).onchange = () => {
        snapshot();
        if (kind === "points") { z.p = [g("zx"), g("zy")]; if (g("zh0") > 0) z.h0 = g("zh0"); if (g("zg") > 0) z.g = g("zg"); const R = g("zR"); z.R = R > 0 ? R : null; }
        else if (z.type === "circle") { z.c = [g("zx"), g("zy")]; if (g("zr") > 0) z.r = g("zr"); if (g("zh") > 0) z.h = g("zh"); }
        else { const v = ["zx0", "zy0", "zx1", "zy1"].map(g); z.a = [Math.min(v[0], v[2]), Math.min(v[1], v[3])]; z.b = [Math.max(v[0], v[2]), Math.max(v[1], v[3])]; if (g("zh") > 0) z.h = g("zh"); }
        changed(true);
      });
      root.querySelector("#bDel").onclick = () => { snapshot(); mc[kind].splice(i, 1); changed(true); refineSheet(); };
      root.querySelector("#bBack").onclick = refineSheet;
      root.querySelector("#bOk").onclick = closeSheet;
    });
  }

  function copyText(t) {
    const done = () => toast("Copied to clipboard");
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(done, () => fallback());
    else fallback();
    function fallback() { const ta = document.createElement("textarea"); ta.value = t; document.body.appendChild(ta); ta.select(); try { document.execCommand("copy"); done(); } catch (e) { toast("Select the table text to copy", true); } ta.remove(); }
  }
  function plotLine(c, res) {
    const dpr = window.devicePixelRatio || 1, W = c.clientWidth, H = c.clientHeight;
    c.width = W * dpr; c.height = H * dpr; const g = c.getContext("2d"); g.scale(dpr, dpr);
    const ok = res.rows.filter((r) => isFinite(r[3])); if (!ok.length) return;
    const ml = 46, mr = 10, mt = 10, mb = 26, s0 = 0, s1 = res.len, lo = res.min, hi = res.max === res.min ? res.min + 1 : res.max;
    const X = (v) => ml + (v - s0) / (s1 - s0) * (W - ml - mr), Y = (v) => H - mb - (v - lo) / (hi - lo) * (H - mt - mb);
    g.fillStyle = "#fff"; g.fillRect(0, 0, W, H);
    g.strokeStyle = "#e3e8ee"; g.lineWidth = 1; g.fillStyle = "#5d6b7a"; g.font = "11px system-ui";
    for (let k = 0; k <= 4; k++) { const v = lo + (hi - lo) * k / 4, y = Y(v); g.beginPath(); g.moveTo(ml, y); g.lineTo(W - mr, y); g.stroke(); g.fillText(fmtN(v), 2, y + 4); }
    g.fillText("s = 0", ml, H - 8); g.textAlign = "right"; g.fillText("s = " + fmtN(s1), W - mr, H - 8); g.textAlign = "left";
    g.strokeStyle = "#1e88e5"; g.lineWidth = 2; g.beginPath(); let pen = false;
    for (const r of res.rows) { if (!isFinite(r[3])) { pen = false; continue; } const x = X(r[0]), y = Y(r[3]); if (pen) g.lineTo(x, y); else { g.moveTo(x, y); pen = true; } }
    g.stroke();
  }

  function snapSheet() {
    const g = st.snapGrid;
    openSheet(`<h2>Snapping</h2>
      <label class="switch">Snap to end / mid / centre points<input type="checkbox" id="sp" ${st.snapPts ? "checked" : ""}></label>
      <label class="switch">Lock horizontal / vertical lines<input type="checkbox" id="hv" ${st.hv ? "checked" : ""}></label>
      <h3>Grid snap</h3><div class="chips">${["off", "auto", "0.01", "0.05", "0.1", "0.25", "0.5", "1"].map((k) => `<button class="chip ${String(g) === k ? "on" : ""}" data-g="${k}">${k === "auto" ? "Auto (zoom)" : k === "off" ? "Off" : k}</button>`).join("")}</div>
      <div class="row">${inp("gc", "Custom grid step", "")}</div>
      <div class="btnrow"><button class="btn primary" id="bOk">Done</button></div>`, (root) => {
      root.querySelector("#sp").onchange = (e) => (st.snapPts = e.target.checked);
      root.querySelector("#hv").onchange = (e) => (st.hv = e.target.checked);
      root.querySelectorAll("[data-g]").forEach((b) => b.onclick = () => { st.snapGrid = b.dataset.g; render(); snapSheet(); });
      root.querySelector("#gc").onchange = (e) => { const v = num(e.target.value); if (v > 0) { st.snapGrid = String(v); render(); snapSheet(); } };
      root.querySelector("#bOk").onclick = closeSheet;
    });
  }

  function clearSheet() {
    openSheet(`<h2>Clear the sketch?</h2><div class="sub">All edges and boundary conditions are removed. Undo can bring them back.</div>
      <div class="btnrow"><button class="btn" id="bNo">Cancel</button><button class="btn danger" id="bYes">Clear all</button></div>`, (root) => {
      root.querySelector("#bNo").onclick = closeSheet;
      root.querySelector("#bYes").onclick = () => { snapshot(); const ph = st.sk.physics; st.sk = new FS.Sketch(); st.sk.physics = ph; st.sel = []; st.pts = []; closeSheet(); changed(); };
    });
  }

  function physicsSheet() {
    const p = st.sk.physics;
    const tr = p.transient = Object.assign({ on: false, dt: 0.02, tEnd: 2, every: 5 }, p.transient || {});
    const Pr = p.nu / p.kappa;
    openSheet(`<h2>Physics</h2><div class="sub">Use any consistent units (e.g. non-dimensional: ν = 1/Re).</div>
      <label class="switch">Solve flow (Navier–Stokes)<input type="checkbox" id="sf" ${p.solveFlow ? "checked" : ""}></label>
      <label class="switch">Solve heat (energy equation)<input type="checkbox" id="sh" ${p.solveHeat ? "checked" : ""}></label>
      <div class="row">${inp("nu", "Viscosity ν", p.nu, "kinematic, μ/ρ")}${inp("ka", "Diffusivity κ", p.kappa, "k/(ρc_p)")}</div>
      <div class="row">${inp("be", "Buoyancy β", p.beta, "g·β_T (0 = off)")}${inp("Q", "Heat source Q", p.Q, "q‴/(ρc_p)")}</div>
      <div class="row">${inp("gx", "Gravity dir x", p.gdir[0])}${inp("gy", "Gravity dir y", p.gdir[1])}${inp("ga", "or angle θ°", Math.atan2(p.gdir[1], p.gdir[0]) * R2D, "−90 = down")}</div>
      <div class="row">${inp("h", "Mesh element size h", p.h, "smaller = finer & slower")}</div>
      ${FS.CAPS.transient ? `<h3>Analysis</h3>${chipRow("an", [["0", "Steady"], ["1", "Transient (BDF2)"]], tr.on ? "1" : "0")}${tr.on ? `<div class="row">${inp("dt", "Time step Δt", tr.dt)}${inp("te", "End time", tr.tEnd)}${inp("ev", "Save every", tr.every, "steps")}</div>` : ""}` : ""}
      <div class="sub">Pr = ν/κ = ${isFinite(Pr) ? fmtN(Pr) : "–"} · Natural convection (L=1, ΔT=1): ν = Pr, κ = 1, β = Ra·Pr</div>
      <div class="btnrow"><button class="btn" id="bClose">Close</button><button class="btn primary" id="bSolve">Solve ▶</button></div>`, (root) => {
      const setv = (id, key) => { root.querySelector("#" + id).onchange = (e) => { const v = num(e.target.value); if (v == null) return; p[key] = v; changed(key === "h"); }; };
      setv("nu", "nu"); setv("ka", "kappa"); setv("be", "beta"); setv("Q", "Q"); setv("h", "h");
      const gset = () => { const gx = num(root.querySelector("#gx").value) || 0, gy = num(root.querySelector("#gy").value) || 0, n = Math.hypot(gx, gy); p.gdir = n ? [gx / n, gy / n] : [0, -1]; changed(false); root.querySelector("#ga").value = fmtIn(Math.atan2(p.gdir[1], p.gdir[0]) * R2D); };
      root.querySelector("#gx").onchange = gset; root.querySelector("#gy").onchange = gset;
      root.querySelector("#ga").onchange = () => { const a = num(root.querySelector("#ga").value); if (a == null) return; p.gdir = [Math.cos(a * D2R), Math.sin(a * D2R)].map((v) => +v.toPrecision(12)); changed(false); root.querySelector("#gx").value = fmtIn(p.gdir[0]); root.querySelector("#gy").value = fmtIn(p.gdir[1]); };
      root.querySelector("#sf").onchange = (e) => { p.solveFlow = e.target.checked; changed(false); };
      root.querySelector("#sh").onchange = (e) => { p.solveHeat = e.target.checked; changed(false); };
      root.querySelectorAll("[data-an]").forEach((b) => b.onclick = () => { tr.on = b.dataset.an === "1"; changed(false); physicsSheet(); });
      for (const [id, key] of [["dt", "dt"], ["te", "tEnd"], ["ev", "every"]]) { const el = root.querySelector("#" + id); if (el) el.onchange = (e) => { const v = num(e.target.value); if (v > 0) { tr[key] = v; changed(false); } }; }
      root.querySelector("#bClose").onclick = closeSheet;
      root.querySelector("#bSolve").onclick = () => { closeSheet(); doSolve(); };
    });
  }

  function summarySheet() {
    const s = st.solver; if (!s) return toast("Solve first", true);
    const d = st.diag || (st.diag = s.diagnostics()), cc = FS.classCounts(s.m);
    const ok = (x, lim) => `<span class="${Math.abs(x) <= lim ? "good" : "bad"}">${fmtN(x)}</span>`;
    let rows = `<tr><td>Unknowns (DOF)</td><td>${s.ndof}</td></tr><tr><td>Solve time</td><td>${s.info.time.toFixed(2)} s</td></tr>
      <tr><td>Elements (${FS.ELEMENT} triangles)</td><td>${s.m.nt}</td></tr>${s.nframes > 1 ? `<tr><td>Time shown</td><td>t = ${fmtN(s.t)} (${s.frame + 1}/${s.nframes})</td></tr>` : ""}<tr><td>middle / wall / corner cells</td><td>${cc.middle} / ${cc.wall} / ${cc.corner}</td></tr>
      <tr><td>Min. mesh angle</td><td>${s.m.minAngle.toFixed(1)}°</td></tr>`;
    if (s.flow) rows += `<tr><td>Net mass outflow ∮u·n</td><td>${ok(d.netOutflow, 1e-8 * Math.max(1, d.inflow))}</td></tr><tr><td>Inflow rate</td><td>${fmtN(d.inflow)}</td></tr><tr><td>‖∇·u‖ / ‖∇u‖ (weak)</td><td>${fmtN(d.divRel)}</td></tr>`;
    if (s.heat) rows += `<tr><td>Energy balance error</td><td>${ok(d.energyRel, 1e-2)}</td></tr><tr><td>Heat advected out</td><td>${fmtN(d.advOut || 0)}</td></tr>`;
    let ent = "";
    for (const e of st.sk.entities) {
      const parts = [];
      if (s.flow && (e.bc.flow === "wall" || e.bc.flow === "moving")) { const [fx, fy] = s.force(e.id); parts.push(`F = (${fmtN(fx)}, ${fmtN(fy)})`); }
      if (s.heat && e.bc.heat !== "insulated") parts.push(`heat in ${fmtN(d.heatPer[e.id])}`);
      if (parts.length) ent += `<tr><td><span class="swatch" style="display:inline-block;background:${FS.FLOW_COLOR[e.bc.flow]}"></span> #${e.id} ${e.kind}</td><td>${parts.join("<br>")}</td></tr>`;
    }
    openSheet(`<h2>Results summary</h2><div class="sub">Conservation checks verify the physics of this run.</div>
      <h3>Run & checks</h3><table class="kv">${rows}</table>
      ${ent ? `<h3>Per edge (force by fluid, heat into fluid)</h3><table class="kv">${ent}</table>` : ""}
      <div class="btnrow"><button class="btn primary" id="bOk">Close</button></div>`, (root) => { root.querySelector("#bOk").onclick = closeSheet; });
  }

  function menuSheet() {
    const saved = LS.get("fsm.saved", {});
    const names = Object.keys(saved).sort();
    openSheet(`<h2>Menu</h2>
      <h3>Examples</h3><div class="list">${FS.EXAMPLES.map((x, i) => `<button data-ex="${i}">${x.name}<span class="meta">open</span></button>`).join("")}</div>
      <h3>Your sketches</h3>
      <div class="row">${'<div class="field"><label for="sname">Save current sketch as</label><input id="sname" type="text" placeholder="name"></div>'}</div>
      <button class="btn primary block" id="bSave">Save</button>
      <div class="list">${names.map((n) => `<button data-open="${encodeURIComponent(n)}">${n}<span class="meta">open · <span data-del="${encodeURIComponent(n)}" style="color:#d84315">delete</span></span></button>`).join("") || '<p class="sub">Nothing saved yet.</p>'}</div>
      <h3>Sketch</h3><div class="btnrow"><button class="btn" id="bNew">New blank</button><button class="btn" id="bJson">Import / export</button></div>
      <h3>About</h3>
      <p class="sub">FluidSim 2D v${FS.VERSION} · P2–P1 Taylor–Hood Galerkin finite elements · steady incompressible Navier–Stokes + energy (Boussinesq), Newton–Raphson with continuation. Runs entirely on your phone: works offline, no account, no ads, collects no data.</p>
      <p class="sub">Validated against Ghia et al. (1982), de Vahl Davis (1983) and Schäfer &amp; Turek (1996) benchmarks; every run reports its own mass and energy balance.</p>
      <p class="sub"><b>Open-source notice.</b> Includes Delaunator (github.com/mapbox/delaunator), which bundles robust-predicates (Unlicense).<br><br>ISC License<br><br>Copyright (c) 2026, Mapbox<br><br>Permission to use, copy, modify, and/or distribute this software for any purpose with or without fee is hereby granted, provided that the above copyright notice and this permission notice appear in all copies.<br><br>THE SOFTWARE IS PROVIDED &quot;AS IS&quot; AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.</p>`, (root) => {
      root.querySelectorAll("[data-ex]").forEach((b) => b.onclick = () => { snapshot(); loadSketch(FS.EXAMPLES[+b.dataset.ex].make()); closeSheet(); setTab("solve"); const X = FS.EXAMPLES[+b.dataset.ex]; toast((X.about || X.name + " loaded") + " Tap Solve ▶", false, 4500); });
      root.querySelector("#bSave").onclick = () => { const n = root.querySelector("#sname").value.trim(); if (!n) return toast("Enter a name", true); saved[n] = st.sk.toJSON(); LS.set("fsm.saved", saved); toast("Saved “" + n + "”"); menuSheet(); };
      root.querySelectorAll("[data-open]").forEach((b) => b.onclick = (ev) => {
        const n = decodeURIComponent(b.dataset.open);
        if (ev.target.dataset.del) { delete saved[n]; LS.set("fsm.saved", saved); menuSheet(); return; }
        snapshot(); loadSketch(FS.Sketch.fromJSON(saved[n])); closeSheet(); toast("Opened “" + n + "”");
      });
      root.querySelector("#bNew").onclick = () => { snapshot(); loadSketch(new FS.Sketch()); closeSheet(); setTab("sketch"); };
      root.querySelector("#bJson").onclick = jsonSheet;
    });
  }

  function jsonSheet() {
    openSheet(`<h2>Import / export</h2><div class="sub">Copy this JSON to keep or share a sketch, or paste one (also accepts files from the desktop app).</div>
      <textarea id="js" style="width:100%;height:200px;font:12px monospace;border:1px solid #c9d3dc;border-radius:10px;padding:8px">${JSON.stringify(st.sk.toJSON())}</textarea>
      <div class="btnrow"><button class="btn" id="bCopy">Copy</button><button class="btn primary" id="bImp">Import pasted</button></div>`, (root) => {
      const ta = root.querySelector("#js");
      root.querySelector("#bCopy").onclick = () => { ta.select(); try { document.execCommand("copy"); toast("Copied"); } catch (e) { toast("Select and copy manually"); } };
      root.querySelector("#bImp").onclick = () => {
        try {
          const d = JSON.parse(ta.value);
          for (const e of d.entities || []) if (e.bc) { if (e.bc.flow_val) e.bc.flowVal = e.bc.flow_val; if (e.bc.heat_val) e.bc.heatVal = e.bc.heat_val; }
          if (d.physics) { const p = d.physics; if ("solve_flow" in p) p.solveFlow = p.solve_flow; if ("solve_heat" in p) p.solveHeat = p.solve_heat; }
          snapshot(); loadSketch(FS.Sketch.fromJSON(d)); closeSheet(); toast("Imported");
        } catch (e) { toast("Invalid JSON: " + e.message, true); }
      };
    });
  }

  function helpSheet() {
    openSheet(`<div class="help"><h2>How to use FluidSim</h2><ol>
      <li><b>Sketch</b>: pick Line, Rectangle, Circle or an arc tool and tap. Press and drag to aim with the magnifier; points snap to corners, mid/centre points and the grid. Lines chain: tap the first point (or <i>Close shape</i>) to close. <b>Type XY</b> enters exact points: x, y · polar r, θ · length & angle · Δx, Δy · between two points. Red rings mark open ends.</li>
      <li><b>Boundary</b>: tap an edge and choose its flow BC (wall, moving wall, inlet, outlet, slip) and heat BC (insulated, temperature, flux, convection). Use <i>Edge list</i> if an edge is hard to tap.</li>
      <li><b>Solve</b>: set ν, κ, buoyancy and mesh size in <i>Physics</i>, then tap <i>Solve</i>. The mesh view colours wall cells orange and corner cells red.</li>
      <li><b>Results</b>: switch fields, toggle streamlines, tap to probe values. <i>Probe XY</i> interpolates at typed coordinates; <i>Line</i> plots a field along A→B with its flow rate. <i>Summary</i> shows forces, heat flows and conservation checks.</li></ol>
      <p>Two fingers: pan &amp; zoom. ↶ undoes, ↷ redoes. ☰ has examples and saved sketches. With a keyboard and mouse, press <b>?</b> for all shortcuts.</p>
      <p><b>Start here:</b> the electronics-cooling duct example is loaded — tap the green <b>Solve ▶</b> button, then explore the Results tab.</p>
      <div class="legend"><span><i class="swatch" style="background:#1a2330"></i>wall</span><span><i class="swatch" style="background:#2e7d32"></i>moving</span><span><i class="swatch" style="background:#1565c0"></i>inlet</span><span><i class="swatch" style="background:#c62828"></i>outlet</span><span><i class="swatch" style="background:#7b1fa2"></i>slip</span><span><i class="swatch" style="background:#ff7043;height:8px"></i>T fixed</span><span><i class="swatch" style="background:#fbc02d;height:8px"></i>flux</span><span><i class="swatch" style="background:#26c6da;height:8px"></i>convection</span></div>
      <div class="btnrow"><button class="btn" id="bKeys">Keyboard & mouse</button><button class="btn primary" id="bOk">Got it</button></div></div>`, (root) => { root.querySelector("#bOk").onclick = closeSheet; root.querySelector("#bKeys").onclick = shortcutsSheet; });
  }
  $("btnMenu").onclick = menuSheet;

  // ---------------------------------------------------------- keyboard (tablet / desktop)
  const SHORTCUTS = [
    ["General", [["1 – 4", "Sketch / Boundary / Solve / Results tab"], ["Ctrl+Z / Ctrl+Y", "Undo / redo (also Ctrl+Shift+Z)"], ["Esc · right-click", "Cancel, close sheet, deselect"], ["Enter", "Confirm the open sheet · finish a line · Solve (Solve tab)"], ["F", "Fit view"], ["+ / −", "Zoom in / out"], ["Arrow keys", "Pan (Shift = faster)"], ["Space + drag · middle/right drag", "Pan with any mouse"], ["Wheel · pinch", "Zoom at the cursor"], ["Ctrl+S / Ctrl+O", "Save sketch / open menu"], ["? or F1", "This list"]]],
    ["Sketch", [["S L R C A T", "Select, Line, Rectangle, Circle, Centre arc, 3-point arc"], ["X", "Type exact point"], ["G", "Snapping options"], ["Del / Backspace", "Delete selection"], ["Ctrl+A", "Select all"], ["Shift+click · drag box", "Add to selection · window (→) / crossing (←) select"], ["Double-click", "Finish a line chain"]]],
    ["Boundary", [["Click edge", "Edit its conditions (Shift+click: several)"], ["E", "Edit selection / edge list"], ["Ctrl+A", "Select all edges"]]],
    ["Solve", [["P", "Physics"], ["M", "Mesh refinement"], ["Shift+M", "Generate mesh"], ["Enter", "Solve"]]],
    ["Results", [["[ / ]", "Previous / next field"], ["W", "Arrows on/off"], ["D", "Display settings"], ["I", "Save picture"], ["X / N", "Probe XY / Line probe"], ["U", "Summary"], ["Shift+M", "Mesh overlay"]]],
  ];
  function shortcutsSheet() {
    openSheet(`<h2>Keyboard & mouse</h2><div class="sub">Works with any mouse, trackpad or pen; touch gestures keep working too.</div>` +
      SHORTCUTS.map(([g, rows]) => `<h3>${g}</h3><div class="keys">${rows.map(([k, d]) => `<div class="kk">${k.split(/ · | \/ /).map((x) => `<kbd>${x}</kbd>`).join(" ")}</div><div class="kd">${d}</div>`).join("")}</div>`).join("") +
      `<div class="btnrow"><button class="btn primary" id="bOk">Close</button></div>`, (root) => { root.querySelector("#bOk").onclick = closeSheet; });
  }
  const zoomBy = (k) => { V.s *= k; render(); };
  const panBy = (dx, dy) => { V.cx += dx * V.W / V.s; V.cy += dy * V.H / V.s; render(); };
  const FIELDS_ORDER = ["speed", "u", "v", "p", "vort", "T"];
  document.addEventListener("keydown", (ev) => {
    const t = ev.target, typing = t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT");
    const k = ev.key, sheetOpen = !$("sheet").classList.contains("hidden"), busyOn = !$("busy").classList.contains("hidden");
    if (k === "Escape") { if (typing) t.blur(); if (busyOn) { if (current) current.cancel = true; } else escapeAction(); ev.preventDefault(); return; }
    if (typing) { if (k === "Enter" && t.tagName === "INPUT") { t.blur(); ev.preventDefault(); } return; }
    if (busyOn) return;
    const ctrl = ev.ctrlKey || ev.metaKey;
    if (ctrl) {
      const kk = k.toLowerCase();
      if (kk === "z" && !ev.shiftKey) { undo(); ev.preventDefault(); }
      else if (kk === "y" || (kk === "z" && ev.shiftKey)) { redo(); ev.preventDefault(); }
      else if (kk === "s") { menuSheet(); setTimeout(() => { const n = $("sname"); if (n) n.focus(); }, 50); ev.preventDefault(); }
      else if (kk === "o") { menuSheet(); ev.preventDefault(); }
      else if (kk === "a" && (st.tab === "sketch" || st.tab === "bc")) { st.sel = st.sk.entities.slice(); if (st.tab === "bc") st.multi = true; buildToolbar(); render(); toast(`${st.sel.length} selected`); ev.preventDefault(); }
      return;
    }
    if (ev.altKey) return;
    if (k === " ") { spaceDown = true; cv.style.cursor = "grab"; ev.preventDefault(); return; }
    if (k === "?" || k === "F1") { shortcutsSheet(); ev.preventDefault(); return; }
    if (k === "Enter") {
      ev.preventDefault();
      if (sheetOpen) { const b = $("sheetBody").querySelector(".btn.primary"); if (b) b.click(); return; }
      if (st.tab === "sketch" && st.pts.length) { st.pts = []; st.chainStart = null; render(); return; }
      if (st.tab === "solve") { doSolve(); return; }
      return;
    }
    if (["1", "2", "3", "4"].includes(k)) { setTab(["sketch", "bc", "solve", "results"][+k - 1]); return; }
    if (k === "f" || k === "F") { fit(); return; }
    if (k === "+" || k === "=") { zoomBy(1.25); return; }
    if (k === "-" || k === "_") { zoomBy(0.8); return; }
    const pan = ev.shiftKey ? 0.4 : 0.1;
    if (k === "ArrowLeft") { panBy(-pan, 0); ev.preventDefault(); return; }
    if (k === "ArrowRight") { panBy(pan, 0); ev.preventDefault(); return; }
    if (k === "ArrowUp") { panBy(0, pan); ev.preventDefault(); return; }
    if (k === "ArrowDown") { panBy(0, -pan); ev.preventDefault(); return; }
    const kl = k.toLowerCase(), run = (a) => { const b = $("toolbar").querySelector(`[data-act="${a}"]`); if (b) b.click(); };
    if (st.tab === "sketch") {
      const tools = { s: "select", l: "line", r: "rect", c: "circle", a: "carc", t: "arc3" };
      if (tools[kl] && !ev.shiftKey) { run("tool:" + tools[kl]); return; }
      if (kl === "x") { run("xy"); return; }
      if (kl === "g") { run("snap"); return; }
      if (k === "Delete" || k === "Backspace") {
        ev.preventDefault();
        if (ev.shiftKey) { run("clear"); return; }
        if (st.sel.length) { snapshot(); for (const x of st.sel) st.sk.remove(x); toast(`Deleted ${st.sel.length}`); st.sel = []; closeSheet(); buildToolbar(); changed(true); }
        return;
      }
    } else if (st.tab === "bc") {
      if (kl === "e") { if (st.sel.length) bcSheet(); else run("edges"); return; }
    } else if (st.tab === "solve") {
      if (kl === "p") { run("phys"); return; }
      if (k === "M") { run("mesh"); return; }
      if (kl === "m") { run("refine"); return; }
    } else if (st.tab === "results" && st.solver) {
      if (k === "[" || k === "]") {
        const s = st.solver, avail = FIELDS_ORDER.filter((f) => !((f === "T" && !s.heat) || (f !== "T" && !s.flow)));
        const i = (avail.indexOf(st.field) + (k === "]" ? 1 : avail.length - 1)) % avail.length; run("field:" + avail[i]); return;
      }
      const map = { w: "arrows", d: "display", i: "photo", x: "probexy", n: "lineprobe", u: "summary" };
      if (k === "M") { run("rmesh"); return; }
      if (map[kl]) { run(map[kl]); return; }
    }
  });
  document.addEventListener("keyup", (ev) => { if (ev.key === " ") { spaceDown = false; cv.style.cursor = ""; } });
  $("btnHelp").onclick = helpSheet;

  // ------------------------------------------------------- mesh / solve
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  function busy(on, title) { $("busy").classList.toggle("hidden", !on); if (title) $("busyTitle").textContent = title; if (on) $("busyLog").textContent = ""; }
  function blog(s) { const L = $("busyLog"); L.textContent += s + "\n"; L.scrollTop = L.scrollHeight; }
  let current = null;
  $("btnCancel").onclick = () => { if (current) current.cancel = true; };

  async function doMesh(show) {
    if (!st.sk.entities.length) { toast("Draw a closed shape first", true); return false; }
    const { errors, bad } = st.sk.loops();
    if (errors.length) { toast("Shape not closed: " + errors[0] + ". Red rings show open ends.", true, 5000); setTab("sketch"); if (bad.length) { V.cx = bad[0][0]; V.cy = bad[0][1]; render(); } return false; }
    busy(true, "Meshing…"); await sleep(30);
    try {
      const t0 = performance.now();
      const msh = await FS.meshSketch(st.sk, st.sk.physics.h);   // sync on the phone, async with a server
      st.mesh = FS.buildFEMesh(st.sk, msh);
      blog(`${st.mesh.nt} elements, min angle ${msh.minAngle.toFixed(1)}°, ${((performance.now() - t0) / 1000).toFixed(2)} s`);
      st.solver = null;
      if (show) { busy(false); if (st.tab !== "solve") setTab("solve"); else render(); toast(`Mesh: ${st.mesh.nt} elements · ${cellText()}`); }
      return true;
    } catch (e) {
      busy(false); toast("Mesh failed: " + e.message, true, 5000);
      const pts = e.data && e.data.points; if (pts && pts.length) { setTab("sketch"); V.cx = pts[0][0]; V.cy = pts[0][1]; render(); }
      return false;
    }
  }

  async function doSolve() {
    if (!st.mesh) { if (!(await doMesh(false))) return; }
    busy(true, "Solving…");
    await sleep(30);
    try {
      const s = new FS.Solver(st.mesh, st.sk, blog);
      current = s;
      blog(`${s.ndof} unknowns (${s.flow ? "flow" : ""}${s.flow && s.heat ? " + " : ""}${s.heat ? "heat" : ""})`);
      if (s.ndof > 60000) blog("Large problem — this may take a while on a phone.");
      await s.solve();
      st.solver = s; st.raster = null; st.rasterFull = null; st.iso = null; st.lines = null; st.diag = s.diagnostics();
      busy(false);
      st.field = s.flow ? (s.heat && st.sk.physics.showField === "T" ? "T" : "speed") : "T";
      setTab("results"); fit();
      const d = st.diag;
      let msg = `Solved in ${s.info.time.toFixed(1)} s`;
      if (s.heat) msg += ` · energy balance ${d.energyRel < 1e-2 ? "✓" : "⚠"}`;
      if (s.flow) msg += ` · mass ${Math.abs(d.netOutflow) < 1e-8 * Math.max(1, d.inflow) ? "✓" : "⚠"}`;
      toast(msg, false, 3500);
      if (s.warnings.length) setTimeout(() => toast(s.warnings[0], true, 5000), 3600);
    } catch (e) {
      busy(false); toast(e.message === "cancelled" ? "Cancelled" : "Solve failed: " + e.message, e.message !== "cancelled", 6000);
    }
    current = null;
  }

  // ---------------------------------------------------------- start up
  function loadSketch(sk) {
    st.sk = sk; st.sel = []; st.pts = []; st.chainStart = null; st.mesh = null; st.solver = null; st.raster = null; st.lines = null; st.line = null; st.probe = null;
    autosave(); fit(); buildToolbar(); render();
  }
  window.addEventListener("resize", () => { const flip = (innerWidth > innerHeight) !== (V.W > V.H); resize(); if (flip) { fit(); drawColorbarIfAny(); } toolbarCues(); });
  function drawColorbarIfAny() { if (st.raster) drawColorbar(); }
  const saved = LS.get("fsm.current", null);
  let sk0 = null;
  try { if (saved && saved.entities) sk0 = FS.Sketch.fromJSON(saved); } catch (e) { sk0 = null; }
  st.sk = sk0 || FS.EXAMPLES[0].make();
  const firstRun = !LS.get("fsm.seenHelp", false);
  if (firstRun) st.tab = "solve";            // open on the showcase, one tap from a result
  document.querySelectorAll("#tabs button").forEach((b) => b.classList.toggle("on", b.dataset.tab === st.tab));
  buildToolbar(); resize(); fit(); render();  // toolbar first: it sets the stage height
  // keep the canvas buffer equal to the stage whenever the layout changes (toolbar, rotation, insets)
  if (window.ResizeObserver) new ResizeObserver(() => {
    const r = stage.getBoundingClientRect();
    if (Math.abs(r.height - V.H) > 0.5 || Math.abs(r.width - V.W) > 0.5) resize();
  }).observe(stage);
  if (firstRun) { LS.set("fsm.seenHelp", true); setTimeout(helpSheet, 300); }

  // Android hardware back: close sheet -> stop drawing -> previous tab -> leave the app
  const capApp = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.App;
  if (capApp) capApp.addListener("backButton", () => {
    if (!$("busy").classList.contains("hidden")) { if (current) current.cancel = true; return; }
    if (!$("sheet").classList.contains("hidden")) { closeSheet(); return; }
    if (st.pts.length) { st.pts = []; st.chainStart = null; render(); return; }
    if (st.meshPlace) { st.meshPlace = null; buildToolbar(); render(); return; }
    const order = ["sketch", "bc", "solve", "results"], i = order.indexOf(st.tab);
    if (i > 0) { setTab(order[i - 1]); return; }
    capApp.exitApp();
  });
  window.__app = { st, V, setTab, doSolve, doMesh, render, fit, loadSketch, addPoint };
})();

