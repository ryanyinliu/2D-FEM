/* Copyright (c) 2026 Ryan Liu. All rights reserved. Multiphysics Studio Student - proprietary; see LICENSE.md.
   Copying, redistributing or reselling this file or the app is prohibited without written permission. */
/* app.js - mobile UI for Multiphysics Studio Student */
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
    clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3.5 2"/>',
    phys: '<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>',
    mesh: '<path d="M3 20 12 4l9 16zM7.5 12h9M12 20l-4.5-8M12 20l4.5-8"/>',
    play: '<path d="M7 4l13 8-13 8z" fill="currentColor"/>',
    lines: '<path d="M3 7c5-4 9 4 18 0M3 12c5-4 9 4 18 0M3 17c5-4 9 4 18 0"/>',
    sum: '<path d="M5 4h14v16H5z"/><path d="M8 8h8M8 12h8M8 16h5"/>',
    flask: '<path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-9V3"/><path d="M7.5 15h9"/>',
    brush: '<path d="M20 4 10 14"/><path d="M10 14c-3 0-4 2-4 4 0 1-1 2-2 2 4 1 8 0 8-4z"/>',
    x: '<path d="M6 6l12 12M18 6 6 18"/>',
    probe: '<circle cx="12" cy="12" r="6"/><path d="M12 2v5M12 17v5M2 12h5M17 12h5"/>',
    ruler: '<path d="M4 18 18 4M6.5 15.5l1.5 1.5M9.5 12.5l1.5 1.5M12.5 9.5l1.5 1.5M15.5 6.5l1.5 1.5"/><circle cx="4" cy="18" r="1.6"/><circle cx="18" cy="4" r="1.6"/>',
    prev: '<path d="M18 5 8 12l10 7z" fill="currentColor"/><path d="M6 5v14"/>',
    next: '<path d="M6 5l10 7-10 7z" fill="currentColor"/><path d="M18 5v14"/>',
    pause: '<path d="M8 5v14M16 5v14"/>',
    arrows: '<path d="M3 7h11M11 4l3 3-3 3M3 17h15M15 14l3 3-3 3M3 12h6M7 10l2 2-2 2"/>',
    refine: '<path d="M3 21 12 3l9 18z"/><path d="M7.5 12h9M12 21l-2.2-4.5M12 21l2.2-4.5M10 16.5h4"/><circle cx="12" cy="15" r="1.2"/>',
    camera: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.6"/>',
    poly: '<path d="M12 3l8 6-3 10H7L4 9z"/>',
    slot: '<rect x="3" y="8" width="18" height="8" rx="4"/>',
    trim: '<path d="M4 20 20 4M14 4h6v6"/><path d="M7 7l3 3M4 10l3-3" stroke-dasharray="2 2"/>',
    cut: '<rect x="3" y="3" width="13" height="13" rx="1"/><circle cx="15" cy="15" r="6" stroke-dasharray="3 2"/>',
    relate: '<path d="M5 19 19 5"/><path d="M5 12h6M12 5v6"/><circle cx="5" cy="19" r="2"/>',
    dim: '<path d="M4 17h16M4 14v6M20 14v6M7 17l-2 0M17 17h2"/><path d="M8 9h8" /><path d="M12 5v4"/>',
    modify: '<path d="M4 20c0-8 8-16 16-16"/><path d="M4 20h6M4 20v-6"/>',
    ring: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/>',
    tag: '<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8" r="1.6"/>',
    neonflow: '<path d="M3 8c3-3 6 3 9 0s6 3 9 0M3 16c3-3 6 3 9 0s6 3 9 0"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/>',
    pencil: '<path d="M4 20l1-5L16 4l4 4L9 19z"/><path d="M14 6l4 4"/>',
    cline: '<path d="M3 21 21 3" stroke-dasharray="4 3 1 3"/>',
    extend: '<path d="M3 17h11" /><path d="M14 17h6" stroke-dasharray="2 2"/><path d="M20 12v10"/>',
    split: '<path d="M3 12h7M14 12h7"/><path d="M12 6v12" stroke-dasharray="2 2"/>',
    fillet: '<path d="M4 4v8a8 8 0 0 0 8 8h8"/>',
    chamfer: '<path d="M4 4v10l6 6h10"/>',
    offset: '<path d="M4 18 18 4"/><path d="M8 21 21 8" stroke-dasharray="3 2"/>',
    mirror: '<path d="M12 3v18" stroke-dasharray="3 2"/><path d="M9 7 4 17h5zM15 7l5 10h-5z"/>',
    linpat: '<rect x="3" y="9" width="5" height="6"/><rect x="10" y="9" width="5" height="6"/><rect x="17" y="9" width="4" height="6"/>',
    cirpat: '<circle cx="12" cy="12" r="8" stroke-dasharray="2 3"/><circle cx="12" cy="4" r="1.8"/><circle cx="19" cy="16" r="1.8"/><circle cx="5" cy="16" r="1.8"/>',
    move: '<path d="M12 3v18M3 12h18M12 3l-3 3M12 3l3 3M12 21l-3-3M12 21l3-3M3 12l3-3M3 12l3 3M21 12l-3-3M21 12l-3 3"/>',
    copy: '<rect x="8" y="8" width="12" height="12" rx="1"/><path d="M4 16V4h12"/>',
    rotate: '<path d="M20 12a8 8 0 1 1-3-6.3"/><path d="M20 4v5h-5"/>',
    scale: '<rect x="3" y="11" width="10" height="10"/><path d="M13 11l8-8M15 3h6v6"/>',
    lock: '<rect x="5" y="11" width="14" height="10" rx="1"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
    construct: '<path d="M3 20 20 3" stroke-dasharray="3 3"/><circle cx="3" cy="20" r="1.5"/><circle cx="20" cy="3" r="1.5"/>',
    spline: '<path d="M3 19L6.5 4.5M13.5 21.5L21 5" stroke-dasharray="2 2" stroke-width="1.1"/><path d="M3 19C6.5 4.5 13.5 21.5 21 5"/><circle cx="3" cy="19" r="1.7" fill="currentColor"/><circle cx="21" cy="5" r="1.7" fill="currentColor"/><rect x="5.4" y="3.4" width="2.2" height="2.2" stroke-width="1.2"/><rect x="12.4" y="20.4" width="2.2" height="2.2" stroke-width="1.2"/>',
    fx: '<text x="12" y="16.6" text-anchor="middle" font-size="12.5" font-weight="600" font-style="italic" font-family="Georgia, serif" fill="currentColor" stroke="none">f(x)</text>',
    ellipse: '<ellipse cx="12" cy="12" rx="9" ry="5.5"/>',
    parabola: '<path d="M4 4c2 16 14 16 16 0"/>',
    conic: '<path d="M4 20C6 8 14 4 20 4"/><path d="M4 20h16" stroke-dasharray="2 2"/>',
    point: '<circle cx="12" cy="12" r="2.5" fill="currentColor"/><path d="M12 4v3M12 17v3M4 12h3M17 12h3"/>',
    text: '<path d="M5 6h14M12 6v13"/>',
    picture: '<rect x="3" y="5" width="18" height="14" rx="1"/><circle cx="8" cy="10" r="1.6"/><path d="M5 17l5-5 4 4 2-2 3 3"/>',
    sliders: '<path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="18" r="2"/>',
  };
  const svg = (k) => `<svg viewBox="0 0 24 24">${ICON[k]}</svg>`;
  const DRAW_TOOLS = ["line", "rect", "circle", "carc", "arc3", "poly", "slot", "spline"];
  // keyboard shortcuts shown in tooltips and in the shortcuts sheet
  const KEYHINT = { "tool:select": "S", "tool:line": "L", "tool:rect": "R", "tool:circle": "C", "tool:carc": "A", "tool:arc3": "T", "tool:poly": "P", "tool:slot": "O", "tool:spline": "B", "tool:eqcurve": "Shift+F", "tool:trim": "K", cut: "U", "tool:relate": "J", "tool:dim": "D", modify: "M", xy: "X", snap: "G", clear: "Shift+Del",
    edges: "E", multi: "Shift+click", phys: "P", refine: "S", mesh: "Shift+M / Enter", solve: "Enter", "madd:circle": "C", "madd:rect": "B", "madd:poly": "O", "madd:point": "T", marcs: "R", mcorners: "K", msize: "Z", mquality: "Q", probexy: "X", lineprobe: "N", arrows: "W", display: "D", photo: "I", summary: "U", rmesh: "Shift+M" };
  const TOOL_NAMES = { select: "Select", line: "Line", rect: "Rectangle", circle: "Circle", carc: "Center arc", arc3: "3-pt arc", poly: "Polygon", slot: "Slot", spline: "Spline", eqcurve: "f(x) curve", trim: "Trim", relate: "Relations", dim: "Dimension" };
  // simple mode (primitives) or advanced mode (full sketch tools); remembered on the device
  let MODE = (() => { try { return JSON.parse(localStorage.getItem("fsm.mode")) || "advanced"; } catch (e) { return "advanced"; } })();

  const st = {
    sk: null, tab: "sketch", tool: "line", pts: [], chainStart: null, arcCCW: true,
    sel: [], multi: false, mesh: null, solver: null, field: "speed", showLines: true, showMesh: false,
    undo: [], redo: [], snapGrid: "auto", snapPts: true, hv: true, placing: null, probe: null,   // snap settings: restored from fsm.snap below
    raster: null, lines: null, rasterTimer: null, diag: null,
  };

  // ------------------------------------------------------------ storage
  const LS = {
    get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } },   // false: storage full or blocked
  };
  // results display settings, kept between sessions
  const DISP0 = { autoLabels: false, picLabels: "none", overlay: "arrows", arrowKind: "vel", spacing: 30, scale: 1, mode: "length", arrowColor: "auto", cmap: {}, bands: 0, iso: 0, range: {},
    vibrance: 1, background: "dark", quality: "high", picRes: "1080", picAspect: "screen", picBar: true, picTitle: true };
  const BG = { dark: "#0b1220", light: "#ffffff" };
  const QUALITY = { draft: 0.5, standard: 1, high: 0, max: -1 };   // 0 = device pixels, -1 = 1.5 x device (supersampled)
  const qualityDpr = () => { const q = QUALITY[st.disp.quality]; const d = window.devicePixelRatio || 1; return q > 0 ? q : q === 0 ? d : Math.min(4, d * 1.5); };
  st.disp = (() => {     // damaged settings never stop the app: anything of the wrong type falls back to the default
    const v = LS.get("fsm.disp", {}), d = Object.assign({}, DISP0);
    if (v && typeof v === "object") for (const k of Object.keys(DISP0)) if (k in v && typeof v[k] === typeof DISP0[k] && (typeof v[k] !== "object" || (v[k] && !Array.isArray(v[k])))) d[k] = v[k];
    if (v && typeof v === "object") for (const k of ["lastOverlay", "machCone", "deform", "fluxLines"]) if (k in v) d[k] = v[k];
    if (!(d.spacing >= 12 && d.spacing <= 90)) d.spacing = DISP0.spacing;     // (a stored 0.001 px spacing would freeze every launch)
    if (!(d.scale >= 0.3 && d.scale <= 3)) d.scale = DISP0.scale;
    if (d.deform != null && !(isFinite(+d.deform) && +d.deform >= -1 && +d.deform <= 1e6)) d.deform = null;
    return d;
  })();
  { const v = LS.get("fsm.snap", null);
    if (v && typeof v === "object") { if (v.grid === "off" || v.grid === "auto" || +v.grid > 0) st.snapGrid = String(v.grid); if (typeof v.pts === "boolean") st.snapPts = v.pts; if (typeof v.hv === "boolean") st.hv = v.hv; } }
  const saveDisp = () => LS.set("fsm.disp", st.disp);
  /* the open document: its name (null = never saved), and the JSON it was last saved / opened as.
     Every change autosaves to fsm.current; Save (top bar) writes it into the named sketches. */
  const SES = (() => { const v = LS.get("fsm.session", {}); return v && typeof v === "object" ? v : {}; })();
  st.docName = typeof SES.name === "string" && SES.name ? SES.name : null;
  let cleanJSON = null, lastJSON = null;
  function autosave() {
    lastJSON = JSON.stringify(st.sk.toJSON());
    try { localStorage.setItem("fsm.current", lastJSON); } catch (e) { if (!autosave.warned) { autosave.warned = true; toast("Storage is full: autosave failed. Delete old sketches in the ☰ menu.", true, 6000); } }
    docUpdate();
  }
  const isDirty = () => cleanJSON !== null && lastJSON !== null && lastJSON !== cleanJSON;
  function markClean() { lastJSON = JSON.stringify(st.sk.toJSON()); cleanJSON = lastJSON; docUpdate(); sessionSave(); }
  function docUpdate() {
    const b = $("btnSave"); if (!b) return;
    const d = isDirty(); b.classList.toggle("dirty", d);
    const say = st.docName ? (d ? `Save “${st.docName}” (unsaved changes)` : `“${st.docName}” is saved`) : "Save this sketch";
    b.title = say + " · hold for Save as…"; b.setAttribute("aria-label", say);
    const n = $("docName"); if (n) { n.textContent = st.docName ? st.docName + (d ? " •" : "") : ""; n.classList.toggle("hidden", !st.docName); }
  }
  /* session: which sketch, tab and view were open, so the app reopens where it was left */
  function sessionSave() {
    const v = { name: st.docName, tab: st.tab, dirty: isDirty(), view: V && isFinite(V.s) ? { cx: V.cx, cy: V.cy, s: V.s } : null };
    LS.set("fsm.session", v);
  }
  function snapshot() { st.undo.push(JSON.stringify(Object.assign(st.sk.toJSON(), { _doc: st.docName }))); if (st.undo.length > 60) st.undo.shift(); st.redo = []; }
  function restoreDoc(j) { const d = JSON.parse(j); if ("_doc" in d) { st.docName = d._doc || null; delete d._doc; } return FS.Sketch.fromJSON(d); }
  function changed(geom) {
    if (geom !== false) { st.mesh = null; }
    st.solver = null; st.raster = null; st.rasterFull = null; st.iso = null; st.lines = null; st.diag = null;
    autosave(); render(); lampSoon();
  }
  /* top-bar lamp: green when the sketch is fully defined, red with the DOF count when not, red "!" on a conflict */
  let lampT = 0;
  function lampSoon() { clearTimeout(lampT); lampT = setTimeout(lampUpdate, 250); }
  function lampUpdate() {
    const b = document.getElementById("btnLamp"); if (!b) return;
    let S = { state: "empty" }; try { S = FS.sketchStatus(st.sk); } catch (e) { S = { state: "unknown" }; }
    b.classList.toggle("hidden", S.state === "empty"); b.classList.toggle("full", S.state === "full");
    const t = S.state === "full" ? "✓" : S.state === "conflict" ? "!" : S.state === "under" ? (S.dof > 99 ? "99+" : String(S.dof)) : "?";
    const txt = document.getElementById("lampTxt"); txt.textContent = t; txt.setAttribute("font-size", t.length > 2 ? 8 : t.length > 1 ? 10 : 13);
    const say = S.state === "full" ? "Fully defined" : S.state === "conflict" ? "Relations conflict" : S.state === "under" ? `Not fully defined: ${S.dof} degree(s) of freedom left` : "Definition unknown (sketch too large to check)";
    b.title = say; b.setAttribute("aria-label", say); st.defState = S;
    // per-edge definition state and the dimensions that over-define the sketch (sketch-tab colours)
    let D = null; try { D = MODE !== "simple" ? FS.sketchDiagnose(st.sk) : null; } catch (e) { D = null; }
    const key = D ? [...D.ent].join() + "|" + [...D.bad.values()].join() : "";
    if (D && D.state === "over") { txt.textContent = "!"; txt.setAttribute("font-size", 13); const s2 = `Over-defined: ${D.bad.size} dimension(s) or relation(s) repeat what is already set`; b.title = s2; b.setAttribute("aria-label", s2); }
    const old = st.diagKey; st.diag = D; st.diagKey = key; if (old !== key && st.tab === "sketch") { const c = $("coord"), on = !c.classList.contains("hidden"), h = $("hint").classList.contains("hidden"); render(); if (on) { c.classList.remove("hidden"); if (h) $("hint").classList.add("hidden"); } }
  }
  function redo() {
    if (!st.redo.length) return toast("Nothing to redo");
    st.undo.push(JSON.stringify(Object.assign(st.sk.toJSON(), { _doc: st.docName })));
    st.sk = restoreDoc(st.redo.pop());
    st.sel = []; st.relSel = []; st.pts = []; st.chainStart = null; closeSheet(); changed(); toast("Redone");
  }
  function undo() {
    if (!st.undo.length) return toast("Nothing to undo");
    st.redo.push(JSON.stringify(Object.assign(st.sk.toJSON(), { _doc: st.docName })));
    st.sk = restoreDoc(st.undo.pop());
    st.sel = []; st.relSel = []; st.pts = []; st.chainStart = null; closeSheet(); changed(); toast("Undone");
  }

  // -------------------------------------------------------------- toast
  let toastT = null;
  function dismissToast() { clearTimeout(toastT); $("toast").classList.add("hidden"); stage.classList.remove("toasting"); }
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
    PT.cv.width = cv.width; PT.cv.height = cv.height; PT.vkey = null;
    loupe.width = Math.round(132 * dpr); loupe.height = Math.round(132 * dpr);
    st.raster = null; render();
  }
  const landscape = () => window.matchMedia("(orientation: landscape) and (max-height: 560px)").matches;
  function fit() {
    let [lo, hi] = st.sk.entities.length ? st.sk.bbox() : [[0, 0], [1, 1]];
    const res = st.tab === "results" && st.solver;
    if (res && st.sk.airfoil) { const c = st.sk.airfoil.chord; lo = [-0.4 * c, -0.7 * c]; hi = [1.6 * c, 0.7 * c]; }   // results: frame the section, not the 30-chord far field
    // result labels that point at the top or bottom edge of the model get a strip of room there for their bubble,
    // so the bubble does not have to sit on the model
    let eT = 0, eB = 0;
    if (res) { let its = []; try { its = plotLabelItems(); } catch (e) { its = []; } const hgt = hi[1] - lo[1] || 1;
      if (its.some((it) => it.p[1] > hi[1] - 0.12 * hgt)) eT = 58; if (its.some((it) => it.p[1] < lo[1] + 0.12 * hgt)) eB = 58; }
    if (landscape()) {                               // colour bar is a vertical strip on the left
      const left = res ? 74 : 0, W = V.W;
      V.W = W - left; V.fit(lo, hi, 0.05, 40 + eT, (st.tab === "sketch" ? 56 : 10) + eB); V.W = W;
      V.cx -= (left / 2) / V.s;
    } else V.fit(lo, hi, 0.06, 44 + eT, (res ? 60 : (st.tab === "sketch" ? 64 : 14)) + eB);
    if (railOn()) { const rw = 60, W = V.W, cx = V.cx; V.W = W - rw; V.fit(lo, hi, 0.06, 44, 64); V.W = W; V.cx = (lo[0] + hi[0]) / 2 + (LS.get("fsm.rail", "left") === "right" ? 1 : -1) * (rw / 2) / V.s; void cx; }
    st.raster = null; render();
  }
  const gridStep = () => st.snapGrid === "auto" ? U.fromDisp(FS.niceStep(U.toDisp(20 / V.s, "length")), "length") : +st.snapGrid;

  // -------------------------------------------------------------- render
  function render() {
    if (!(V.W >= 2 && V.H >= 2)) return;          // stage not laid out yet (e.g. during rotation / keyboard)
    applyUnits();
    const dpr = V.dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const res = st.tab === "results" && st.solver;
    ctx.fillStyle = res ? BG[st.disp.background] : "#fff"; ctx.fillRect(0, 0, V.W, V.H);
    if (!res) FS.drawGrid(ctx, V, gridStep());
    let Rg = null;
    if (!res && st.showRegions !== false) { Rg = FS.drawRegions(ctx, V, st.sk, { selFace: st.selFace, labels: false }); st.internal = internalIds(Rg); if (st.selFace != null && Rg && Rg.faces[st.selFace]) FS.drawFaceHighlight(ctx, V, Rg.faces[st.selFace]); }   // tint + outline under edges and labels
    if (res) drawResults();
    if (st.tab === "mesh" && st.showSize) drawSizeMap();
    if ((st.tab === "mesh" || st.tab === "solve" || (res && st.showMesh)) && st.mesh) drawMeshFast(st.tab === "mesh");
    const placed = []; st.placedBoxes = placed;
    FS.drawSketch(ctx, V, st.sk, { hl: (st.hl || []).concat(st.hlHover || []), hl2: st.hl2 || [], sel: st.sel, hover: st.hover, labels: st.tab === "bc" || st.tab === "solve" || st.tab === "mesh" || (st.tab === "sketch" && LS.get("fsm.bcArrows", "on") !== "off"), arrows: !res && LS.get("fsm.bcArrows", "on") === "on", thin: !!res, defStyle: !res && st.tab === "sketch" && MODE !== "simple" && st.diag && st.diag.state !== "unknown" ? st.diag.ent : null, internal: st.internal, placed, outline: res && st.disp.background === "dark" ? "rgba(225,235,245,.9)" : null });
    if (Rg && (st.tab !== "sketch" || st.tool === "select")) FS.drawRegionLabels(ctx, V, Rg, placed);
    if (Rg && st.selFace != null && Rg.faces[st.selFace]) FS.drawFaceHighlight(ctx, V, Rg.faces[st.selFace], "Area " + (st.selFace + 1), placed);   // tag on top, dodging labels
    if (!res) FS.drawOrigin(ctx, V);                    // origin: red x / y arrows and a point
    drawPreview();
    if (st.tab === "sketch" && MODE !== "simple") drawSplineEdit();
    if (st.eqPreview) { ctx.save(); ctx.lineWidth = 2.5; ctx.strokeStyle = "#8e24aa"; ctx.setLineDash([7, 5]); ctx.beginPath(); FS.entPath(ctx, V, st.eqPreview); ctx.stroke(); ctx.restore(); }
    if (st.tab === "sketch" && MODE !== "simple") drawRelations();
    if (st.tab === "mesh") drawMeshControls();
    if (res && st.line) drawLineProbe();
    if (res) drawPlotLabels();
    if (res && st.edgeSel) { ctx.strokeStyle = "#ff9800"; ctx.lineWidth = 6; ctx.lineCap = "round"; ctx.beginPath(); FS.entPath(ctx, V, st.edgeSel); ctx.stroke(); }
    if (st.probe && res) { ctx.strokeStyle = "#fff"; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(V.sx(st.probe[0]), V.sy(st.probe[1]), 7, 0, 7); ctx.stroke(); ctx.strokeStyle = "#000"; ctx.lineWidth = 1.5; ctx.stroke(); }
    if (res && st.solver.compressible && st.disp.machCone !== false) FS.drawMachCone(ctx, V, st.solver, 1);
    if (res && st.solver.magnetic && st.disp.fluxLines !== false) drawFluxLines(ctx, V, st.solver, 1);
    if (res && st.solver.structural && st.disp.deform !== 0) FS.drawDeformed(ctx, V, st.solver, st.disp.deform > 0 ? st.disp.deform : st.solver.autoScale(), 1);
    updateOverlays();
    if (st.placing) drawLoupe();
    ptSync();
  }

  const dispCmap = () => { const c = st.disp.cmap[st.field]; return c && c !== "auto" ? c : FS.FIELD_INFO[st.field].cmap; };
  function dispOpts(s) {
    // an example may recommend a colour range (physics.display.range); the user's own choice wins, and it is never saved
    const ex = st.sk.physics.display && st.sk.physics.display.range && st.sk.physics.display.range[st.field];
    const r = st.disp.range[st.field] || ex || { mode: "auto" };
    // Auto: whole-run scale for transient results (tidy limits, the same in every frame), else this result
    const mode = r.mode === "auto" ? (s.frames && s.frames.length > 1 ? "run" : FS.FIELD_INFO[st.field].sym ? "sym" : "auto") : r.mode === "frame" ? (FS.FIELD_INFO[st.field].sym ? "sym" : "auto") : r.mode;
    const part = mode === "part" && FS.meshParts(s.m).n > 1;        // local scale: each separate part from its own min to max
    let range = FS.fieldRange(s, st.field, part ? "auto" : mode === "part" || mode === "view" ? "auto" : mode, [r.lo, r.hi]);
    const cm = dispCmap();
    if (mode === "view") { const vr = FS.viewRange(s, st.field, V); if (vr) range = vr; }      // on screen: what you see, from its own min to max
    // diverging maps across zero: zero is always the middle colour (white for "balance")
    const center = !part && FS.DIVERGING.includes(cm) && st.field !== "T" && st.field !== "speed" && range[0] < 0 && range[1] > 0 ? 0 : null;
    const o = { cmap: cm, bands: st.disp.bands, vibrance: st.disp.vibrance, range, center, view: mode === "view" };
    if (part) { const pk = st.field + "|" + (s.frame || 0); if (!s._pr || s._pr.key !== pk) s._pr = { key: pk, P: FS.partRanges(s, st.field, false) }; o.parts = s._pr.P; o.part = true; }
    // an example may give some parts a colour map of their own (physics.display.partCmap[field] = [{ at: [x, y], cmap }])
    const pc = part && !(st.disp.cmap[st.field] && st.disp.cmap[st.field] !== "auto") && st.sk.physics.display && st.sk.physics.display.partCmap && st.sk.physics.display.partCmap[st.field];
    if (pc) {
      o.partCmaps = []; const P = FS.meshParts(s.m);
      for (const a of pc) { const l = s.locate(a.at[0], a.at[1]); if (l) o.partCmaps[P.of[l[0]]] = a.cmap; }
      if (o.partCmaps.length) o.cmap = pc[0].cmap;
    }
    return o;
  }
  /* airfoil analysis (airfoil.js): section, Reynolds number and angle of attack; lift, drag (pressure and friction),
     pitching moment about c/4, Cp on both surfaces, Cl and Cd at every iteration, and an angle-of-attack sweep with
     the lift curve and the drag polar */
  /* One axis system for every line chart. Ranges and data are SI; ticks fall on round numbers in the units the
     user sees (FS.ticksQ), every axis is titled with its unit, and points are placed by the same linear map the
     ticks use, so a value can be read off the grid exactly.
     o: { xq, yq: unit quantities (null = plain number), xl, yl: axis titles, invert: y grows downward (Cp),
          y0: a value the y range must include, xr / yr: fixed [lo, hi], hlines: [{ y, col, dash, label }] } */
  function chart(cv, series, o) {
    o = o || {};
    const dpr = window.devicePixelRatio || 1, W = cv.clientWidth || 320, H = cv.clientHeight || 200; cv.width = W * dpr; cv.height = H * dpr;
    const g = cv.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.fillStyle = "#fff"; g.fillRect(0, 0, W, H);
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const S of series) for (const [x, y] of S.pts) if (isFinite(x) && isFinite(y)) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    for (const h of o.hlines || []) if (isFinite(h.y)) { y0 = Math.min(y0, h.y); y1 = Math.max(y1, h.y); }
    g.font = "11px system-ui"; g.fillStyle = "#5d6b7a";
    if (!isFinite(x0)) { g.fillText("No data to plot", 10, H / 2); return null; }
    if (o.y0 != null) { y0 = Math.min(y0, o.y0); y1 = Math.max(y1, o.y0); }
    if (o.xr) [x0, x1] = o.xr; if (o.yr) [y0, y1] = o.yr;
    if (!(x1 - x0 > 1e-6 * Math.max(Math.abs(x0), Math.abs(x1)))) { const m = (x0 + x1) / 2, d = Math.abs(m) * 0.05 || 1; x0 = m - d; x1 = m + d; }
    // (near-)constant data: a range below 1e-6 of the values would give ticks finer than the numbers can resolve
    if (!(y1 - y0 > 1e-6 * Math.max(Math.abs(y0), Math.abs(y1)))) { const m = (y0 + y1) / 2, d = Math.abs(m) * 0.05 || 1; y0 = m - d; y1 = m + d; }
    if (!o.yr) { const pad = (y1 - y0) * 0.05; y0 -= pad; y1 += pad; }
    // the user's graph settings (tap the graph): title, axis titles, limits and steps; empty = Auto (as computed above)
    const GP = FS.GP, key = o.key || "ch:" + (cv.id || "") + "|" + GP.key(o.xl) + "|" + GP.key(o.yl), p = GP.get(key), auto = { x0, x1, y0, y1 };
    if (GP.fixed(p, "x")) [x0, x1] = GP.range(x0, x1, p, "x", o.xq); if (GP.fixed(p, "y")) [y0, y1] = GP.range(y0, y1, p, "y", o.yq);
    const xl = p.xl != null ? p.xl : o.xl, yl = p.yl != null ? p.yl : o.yl, title = p.title != null ? p.title : o.title;
    GP.hit(cv, null, key, { title: o.title, xl: o.xl, yl: o.yl, xq: o.xq || null, yq: o.yq || null, auto, redraw: () => chart(cv, series, o) });
    const xt = GP.ticks(x0, x1, p, "x", o.xq || null, (a, b) => FS.ticksQ(a, b, 5, o.xq || null)), yt = GP.ticks(y0, y1, p, "y", o.yq || null, (a, b) => FS.ticksQ(a, b, 5, o.yq || null));
    const lab = (v, q) => U.num(q ? U.toDisp(v, q) : v, 4);
    const ylabs = yt.map((v) => lab(v, o.yq)), ml = Math.max(...ylabs.map((t) => g.measureText(t).width), 10) + (yl ? 24 : 10), mr = 12, mb = xl ? 38 : 22, tH = title ? 20 : 0;
    // legend: series names left to right, wrapping onto more rows when they do not fit the width
    g.font = "600 11px system-ui"; const leg = []; { let lx = ml + 2, row = 0; for (const S of series) if (S.label) { const w = g.measureText(S.label).width + 18; if (lx > ml + 2 && lx + w > W - 4) { lx = ml + 2; row++; } leg.push([S, lx, tH + 13 + row * 16]); lx += w + 12; } }
    const mt = Math.max(tH ? 0 : 17, tH + (leg.length ? 10 + 16 * (1 + Math.max(...leg.map((l) => (l[2] - tH - 13) / 16))) : 10));   // (room for the ⚙ settings mark above the plot) g.font = "11px system-ui";
    const PW = W - ml - mr, PH = H - mt - mb;
    const X = (x) => ml + (x - x0) / (x1 - x0) * PW, Y = (y) => o.invert ? mt + (y - y0) / (y1 - y0) * PH : mt + PH - (y - y0) / (y1 - y0) * PH;
    g.strokeStyle = "#e3e8ee"; g.lineWidth = 1;
    let yPrev = Infinity;   // (a fine user step: every grid line, but only labels that do not touch the one before)
    yt.forEach((v, k) => { const y = Math.round(Y(v)) + 0.5; g.beginPath(); g.moveTo(ml, y); g.lineTo(ml + PW, y); g.stroke(); if (Math.abs(y - yPrev) < 13) return; yPrev = y; g.textAlign = "right"; g.fillText(ylabs[k], ml - 5, y + 4); });
    g.textAlign = "center";
    // x tick labels: kept inside the canvas, and any that would touch the previous one are left out
    let xEnd = -Infinity;
    for (const v of xt) { const x = Math.round(X(v)) + 0.5; g.beginPath(); g.moveTo(x, mt); g.lineTo(x, mt + PH); g.stroke();
      const t = lab(v, o.xq), w = g.measureText(t).width, cx = Math.max(w / 2 + 2, Math.min(W - w / 2 - 2, x)); if (cx - w / 2 < xEnd + 6) continue; g.fillText(t, cx, mt + PH + 14); xEnd = cx + w / 2; }
    g.strokeStyle = "#9aa7b4"; g.strokeRect(ml + 0.5, mt + 0.5, PW, PH);
    if (x0 < 0 && x1 > 0) { g.strokeStyle = "#b0bcc8"; g.beginPath(); g.moveTo(Math.round(X(0)) + 0.5, mt); g.lineTo(Math.round(X(0)) + 0.5, mt + PH); g.stroke(); }
    if (y0 < 0 && y1 > 0) { g.strokeStyle = "#b0bcc8"; g.beginPath(); g.moveTo(ml, Math.round(Y(0)) + 0.5); g.lineTo(ml + PW, Math.round(Y(0)) + 0.5); g.stroke(); }
    const unitOf = (q) => q && U.label(q) ? " " + U.label(q) : "";
    g.fillStyle = "#37474f"; g.font = "600 11px system-ui";
    const fitFont = (t, room) => { g.font = "600 11px system-ui"; const w = g.measureText(t).width; if (w > room) g.font = `600 ${Math.max(7, 11 * room / w)}px system-ui`; };
    if (title) { g.font = "700 13px system-ui"; const w = g.measureText(title).width; if (w > W - 8) g.font = `700 ${Math.max(8, 13 * (W - 8) / w)}px system-ui`; g.fillStyle = "#1c2733"; g.fillText(title, W / 2, 15); g.fillStyle = "#37474f"; }
    if (xl) { const t = xl + unitOf(o.xq); fitFont(t, W - 8); const hw = g.measureText(t).width / 2; g.fillText(t, Math.max(4 + hw, Math.min(ml + PW / 2, W - 4 - hw)), H - 6); }
    if (yl) { let t = yl + unitOf(o.yq) + (o.invert ? " (axis reversed)" : ""); fitFont(t, PH - 4);
      while (t.length > 2 && g.measureText(t).width > PH - 4) t = t.slice(0, -2).trimEnd() + "…";   /* a very short plot: shortened, not spilling onto the x labels */ g.save(); g.translate(11, mt + PH / 2); g.rotate(-Math.PI / 2); g.fillText(t, 0, 0); g.restore(); }
    g.save(); g.beginPath(); g.rect(ml, mt, PW, PH); g.clip();
    for (const h of o.hlines || []) if (isFinite(h.y)) { g.strokeStyle = h.col || "#78909c"; g.lineWidth = 1; g.setLineDash(h.dash || [5, 4]); g.beginPath(); g.moveTo(ml, Y(h.y)); g.lineTo(ml + PW, Y(h.y)); g.stroke(); g.setLineDash([]); }
    for (const S of series) {
      g.strokeStyle = S.col; g.fillStyle = S.col; g.lineWidth = S.width || 2; g.setLineDash(S.dash || []); g.beginPath(); let pen = false;
      for (const [x, y] of S.pts) { if (!isFinite(x) || !isFinite(y)) { pen = false; continue; } if (pen) g.lineTo(X(x), Y(y)); else { g.moveTo(X(x), Y(y)); pen = true; } }
      if (S.line !== false) g.stroke(); g.setLineDash([]);
      if (S.dots) for (const [x, y] of S.pts) if (isFinite(x) && isFinite(y)) { g.beginPath(); g.arc(X(x), Y(y), 3, 0, 7); g.fill(); }
    }
    g.restore();
    g.textAlign = "left";
    GP.mark(g, W - 4, 3);
    for (const [S, lx, ly] of leg) { g.font = "600 11px system-ui"; const room = W - 4 - (lx + 18), w = g.measureText(S.label).width; if (w > room) g.font = `600 ${Math.max(7, 11 * room / w)}px system-ui`; g.fillStyle = S.col; g.fillRect(lx, ly - 6, 14, 3); g.fillText(S.label, lx + 18, ly); }
    return { X, Y, x0, x1, y0, y1, xt, yt, ml, mt, PW, PH };
  }
  function xyPlot(cv, series, o) { return chart(cv, series, o); }
  function airfoilSheet() {
    const A = st.sk.airfoil; if (!A) return toast("Load the airfoil example first", true);
    const s = st.solver && st.solver.sk === st.sk && st.solver.flow ? st.solver : null;
    let L = null, cp = null; try { if (s) { L = FS.airfoilLoads(s); cp = FS.airfoilCp(s); } } catch (e) { L = null; }
    const n = (x, d) => isFinite(x) ? (+x.toPrecision(d || 4)).toString() : "–", sw = A.sweep || [];
    openSheet(`<h2>Airfoil · NACA ${A.code}</h2><div class="sub">Chord ${n(A.chord)} m, free stream ${n(A.U, 3)} m/s, Re = ${n(A.Re, 3)}, far field 10 chords upstream / above / below and 20 downstream. The angle of attack turns the free stream, so one mesh serves the sweep.${FS.airfoilTurb(st.sk) ? ` <b>Turbulent</b> (fully turbulent Spalart–Allmaras RANS): ${st.sk.mesh.layers[0].n} boundary-layer cells over the section, the first ${(st.sk.mesh.layers[0].first / A.chord).toExponential(1)} c thick (y⁺ ≈ 1). This is a heavy solve: roughly half an hour to an hour per angle on a fast tablet, longer above 6° (the solution starts at 4° and the stream turns 2° at a time). A sweep starts each angle from the previous one.` : A.Re > 5000 ? " <b>Above Re ≈ 5000 real airfoil flow is unsteady; above Re ≈ 20 000 the tool switches to a turbulence model (enter a Re above 20 000).</b>" : ""}</div>
      <div class="row"><label>NACA <input id="afC" value="${A.code}" maxlength="4" style="width:5em"></label><label>Re <input id="afR" value="${A.Re}" style="width:7em"></label><label>α (°) <input id="afA" value="${A.alpha}" style="width:4em"></label></div>
      <div class="btnrow"><button class="btn" id="afNew">Rebuild &amp; solve</button><button class="btn" id="afSw">Sweep 0–10°</button></div>
      ${L ? `<h3>At <span style="text-transform:none">α</span> = ${n(A.alpha, 3)}°</h3><table class="kv">
        <tr><td>Lift coefficient C<sub>l</sub></td><td><b>${n(L.Cl)}</b></td></tr>
        <tr><td>Drag coefficient C<sub>d</sub></td><td><b>${n(L.Cd)}</b> = pressure ${n(L.Cdp)} + friction ${n(L.Cdf)} (${n(100 * L.Cdf / L.Cd, 3)} % friction)</td></tr>
        <tr><td>Lift / drag</td><td>${n(L.LD)}</td></tr>
        <tr><td>Pitching moment C<sub>m,c/4</sub> (nose-up +)</td><td>${n(L.Cm)}</td></tr>
        <tr><td>Lift, drag per metre of span</td><td>${n(L.L)} N/m, ${n(L.D)} N/m</td></tr></table>
        <h3>Pressure coefficient (−C<sub>p</sub> up)</h3><canvas id="afCp" style="width:100%;height:220px;border-radius:10px"></canvas>
        ${s.afHist && s.afHist.length ? '<h3>Convergence: C<sub>l</sub> and C<sub>d</sub> per Newton iteration</h3><canvas id="afIt" style="width:100%;height:170px;border-radius:10px"></canvas>' : ""}` : '<div class="sub">Solve to see lift, drag and the pressure distribution.</div>'}
      ${sw.length ? `<h3>Sweep</h3><table class="kv"><tr><td>α</td><td>C<sub>l</sub> · C<sub>d</sub> (pressure + friction) · L/D · C<sub>m</sub></td></tr>${sw.map((r) => `<tr><td>${r.alpha}°</td><td>${n(r.Cl)} · ${n(r.Cd)} (${n(r.Cdp, 3)} + ${n(r.Cdf, 3)}) · ${n(r.LD, 3)} · ${n(r.Cm, 3)}</td></tr>`).join("")}</table>
        <h3>Lift curve C<sub>l</sub>(α)</h3><canvas id="afLc" style="width:100%;height:190px;border-radius:10px"></canvas>
        <h3>Drag polar C<sub>l</sub>(C<sub>d</sub>)</h3><canvas id="afPo" style="width:100%;height:190px;border-radius:10px"></canvas>` : ""}
      <div class="btnrow"><button class="btn primary" id="afOk">Close</button></div>`, (root) => {
      root.querySelector("#afOk").onclick = closeSheet;
      if (L) {
        xyPlot(root.querySelector("#afCp"), [{ pts: cp.up.map(([x, c]) => [x, c]), col: "#1e88e5", label: "upper" }, { pts: cp.lo.map(([x, c]) => [x, c]), col: "#e53935", label: "lower" }], { xl: "x / c", yl: "Cp", invert: true });
        const it = root.querySelector("#afIt"); if (it) xyPlot(it, [{ pts: s.afHist.map((h, k) => [k, h[0]]), col: "#1e88e5", label: "Cl", dots: true }, { pts: s.afHist.map((h, k) => [k, h[1]]), col: "#e53935", label: "Cd", dots: true }], { xl: "iteration", yl: "coefficient" });
      }
      if (sw.length) {
        xyPlot(root.querySelector("#afLc"), [{ pts: sw.map((r) => [r.alpha, r.Cl]), col: "#1e88e5", dots: true, label: "Cl" }, { pts: sw.map((r) => [r.alpha, 2 * Math.PI * r.alpha * Math.PI / 180]), col: "#b0bec5", label: "thin airfoil 2πα" }], { xl: "angle of attack α (°)", yl: "lift coefficient Cl" });
        xyPlot(root.querySelector("#afPo"), [{ pts: sw.map((r) => [r.Cd, r.Cl]), col: "#43a047", dots: true, label: "Cl vs Cd" }], { xl: "drag coefficient Cd", yl: "Cl" });
      }
      const rd = () => ({ code: (root.querySelector("#afC").value || "0012").replace(/\D/g, "").padStart(4, "0").slice(0, 4), Re: num(root.querySelector("#afR").value), alpha: num(root.querySelector("#afA").value) || 0 });
      root.querySelector("#afNew").onclick = async () => {
        const o = rd(); if (!(o.Re > 0)) return toast("Re must be positive", true);
        closeSheet(); loadSketch(exDims(FS.airfoilCase(Object.assign({}, A, o)))); await doSolve(true); airfoilSheet();
      };
      root.querySelector("#afSw").onclick = async () => {
        closeSheet(); if (!st.mesh && !(await doMesh(false))) return;
        const rows = [], keep = A.alpha; let warm = null;
        for (const a of [0, 2, 4, 6, 8, 10]) {
          busy(true, `Sweep: α = ${a}° (${rows.length + 1} of 6)…`); await sleep(30);
          try { FS.airfoilSetAlpha(st.sk, a); const sv = new FS.Solver(st.mesh, st.sk, blog); current = sv; if (FS.airfoilTurb(st.sk)) { await FS.airfoilRANS(sv, { warm }); warm = { U: sv.U, nt: sv.sa.nt.slice(), alpha: a }; } else await sv.solve(); const r = FS.airfoilLoads(sv); rows.push(Object.assign({ alpha: a }, r)); if (a === keep) { st.solver = sv; } }
          catch (e) { busy(false); toast("Sweep stopped at α = " + a + "°: " + e.message, true, 6000); break; }
        }
        busy(false); FS.airfoilSetAlpha(st.sk, keep); A.sweep = rows; st.raster = null; st.rasterFull = null; st.lines = null; render(); airfoilSheet();
      };
    });
  }
  /* motor results: constants, losses and the efficiency map */
  function motorSheet() {
    const s = st.solver; if (!s || !s.magnetic) return toast("Solve a motor first", true);
    let M; try { M = s.motor(); } catch (e) { return toast("Motor data: " + e.message, true); }
    const c = s.c, n = (x, d) => fmtN(+x.toPrecision(d || 4)), erms = Math.sqrt(3 / 2) * M.Ke * 1000 * 2 * Math.PI / 60;
    const rated = M.loss(Math.max(1, M.nBase * 0.9), Math.min(M.Kt * Math.abs(+c.I || M.I), 0.95 * M.Tmax));
    let best = 0, at = [0, 0]; for (let a = 0; a <= M.NT; a++) for (let b = 0; b <= M.NN; b++) { const v = M.map[a][b]; if (v > best) { best = v; at = [M.nmax * b / M.NN, M.Tmax * a / M.NT]; } }
    openSheet(`<h2>Motor</h2><div class="sub">From the field solution: no load (magnets only) for the magnet flux and the rotor position, then ${+c.I ? `${n(Math.abs(c.I))} A peak on the q axis` : "no current"}. Surface-PM dq model (L<sub>d</sub> = L<sub>q</sub>) with field weakening for the map.</div>
      <table class="kv">
        <tr><td>Torque at ${n(Math.abs(+c.I || 0))} A (air-gap, Arkkio)</td><td><b>${s.Tnow != null ? n(s.Tnow) + " N·m" : "set the air gap in Physics"}</b>${s.Tnow != null && +c.I ? ` · dq check 1.5·p·ψ·i = ${n(M.Kt * Math.abs(c.I))} N·m` : ""}</td></tr>
        <tr><td>Cogging torque at this rotor position</td><td>${s.T0 != null ? n(s.T0, 3) + " N·m" : "–"}</td></tr>
        <tr><td>Magnet flux linkage ψ<sub>PM</sub> (per phase, peak)</td><td>${n(M.psi * 1e3)} mWb</td></tr>
        <tr><td>Torque constant K<sub>t</sub></td><td>${n(M.Kt)} N·m/A (peak) · ${n(M.Kt * Math.SQRT2)} N·m/A rms</td></tr>
        <tr><td>Back-EMF constant</td><td>${n(M.Ke)} V·s/rad (phase peak) · ${n(erms)} V line-to-line rms per 1000 rpm</td></tr>
        <tr><td>Phase inductance L<sub>s</sub></td><td>${M.Ls ? n(M.Ls * 1e3) + " mH" : "– (solve with current)"}</td></tr>
        <tr><td>Phase resistance at ${n(+c.Tcu || 80)} °C</td><td>${n(M.R * 1e3)} mΩ (fill ${n(+c.fill || 0.45, 2)}, end turns included)</td></tr>
        <tr><td>Base speed (full torque ${n(M.Tmax)} N·m to here)</td><td>${n(M.nBase)} rpm at ${n(c.Vdc)} V, ${n(M.Imax)} A peak</td></tr>
        <tr><td>Losses near base speed, rated current</td><td>${rated ? `copper ${n(rated.Pcu)} W · iron ${n(rated.Pfe)} W · efficiency ${n(rated.eta * 100, 3)} %` : "–"}</td></tr>
        <tr><td>Best efficiency</td><td><b>${n(best * 100, 3)} %</b> at ${n(at[0])} rpm, ${n(at[1])} N·m</td></tr>
        <tr><td>Steel mass (per stack length)</td><td>${n(M.mFe)} kg</td></tr>
      </table>
      <h3>Efficiency map</h3><canvas id="emap" style="width:100%;height:320px;border-radius:10px"></canvas>
      <div class="sub">Efficiency = output / (output + copper + iron + ${n((+c.mech || 0) * 100, 2)} % mechanical losses). Copper loss 1.5·R·i²; iron loss by Steinmetz (hysteresis ∝ f·B², eddy ∝ f²·B²) from the computed flux density in every steel element. Above base speed the current is turned towards the negative d axis (field weakening) until the voltage or the current limit is reached; blank = not reachable. The map scales torque linearly with current from the solved point (saturation is taken into account at that current only).</div>
      <div class="btnrow"><button class="btn primary" id="mOk">Close</button></div>`, (root) => {
      root.querySelector("#mOk").onclick = closeSheet;
      drawEffMap(root.querySelector("#emap"), M);
    });
  }
  function drawEffMap(cv, M) {
    const dpr = window.devicePixelRatio || 1, W = cv.clientWidth || 600, H = cv.clientHeight || 320; cv.width = W * dpr; cv.height = H * dpr;
    const g = cv.getContext("2d"); g.scale(dpr, dpr); g.fillStyle = "#0e141c"; g.fillRect(0, 0, W, H);
    // the user's graph settings (tap the map): title, axis titles, speed and torque limits and steps
    const GP = FS.GP, p = GP.get("effmap"), title = p.title || "", [xa, xb] = GP.range(0, M.nmax, p, "x", null), [ya, yb] = GP.range(0, M.Tmax, p, "y", null);
    GP.hit(cv, null, "effmap", { xl: "speed", yl: "torque", auto: { x0: 0, x1: M.nmax, y0: 0, y1: M.Tmax }, redraw: () => drawEffMap(cv, M) });
    const ml = 52, mr = 64, mt = title ? 32 : 20, mb = 36, PW = W - ml - mr, PH = H - mt - mb, lut = FS.lut("turbo"), lo = 0.6, hi = 0.98;
    const X = (n) => ml + (n - xa) / (xb - xa) * PW, Y = (t) => mt + PH - (t - ya) / (yb - ya) * PH;
    g.save(); g.beginPath(); g.rect(ml, mt, PW, PH); g.clip();   // (user limits: nothing drawn outside the axes)
    for (let a = 0; a < M.NT; a++) for (let b = 0; b < M.NN; b++) {
      const v = (M.map[a][b] + M.map[a + 1][b] + M.map[a][b + 1] + M.map[a + 1][b + 1]) / 4; if (!isFinite(v)) continue;
      const k = Math.max(0, Math.min(255, Math.round((v - lo) / (hi - lo) * 255))); g.fillStyle = `rgb(${lut[3 * k]},${lut[3 * k + 1]},${lut[3 * k + 2]})`;
      const xa0 = X(M.nmax * b / M.NN), ya0 = Y(M.Tmax * (a + 1) / M.NT); g.fillRect(xa0, ya0, X(M.nmax * (b + 1) / M.NN) - xa0 + 0.6, Y(M.Tmax * a / M.NT) - ya0 + 0.6);
    }
    // contour lines (marching squares on the grid)
    g.strokeStyle = "rgba(255,255,255,.85)"; g.lineWidth = 1; g.font = "10px system-ui"; g.fillStyle = "#fff";
    // each line is labelled at its right-most point whose label box is clear of the other labels; the lines are
    // then drawn with a gap under every label, so no line runs through a number
    const placed = [], lines = [], envPts = [];   // the torque envelope, sampled every couple of pixels
    M.env.forEach((t, b) => { if (!b) return; const x0 = X(M.nmax * (b - 1) / M.NN), y0 = Y(M.env[b - 1]), x1 = X(M.nmax * b / M.NN), y1 = Y(t), n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 2)); for (let i = 0; i <= n; i++) envPts.push([x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n]); });
    for (const lev of [0.8, 0.85, 0.9, 0.93, 0.95]) {
      const segs = [];
      for (let a = 0; a < M.NT; a++) for (let b = 0; b < M.NN; b++) {
        const v = [M.map[a][b], M.map[a][b + 1], M.map[a + 1][b + 1], M.map[a + 1][b]]; if (v.some((x) => !isFinite(x))) continue;
        const P = [[b, a], [b + 1, a], [b + 1, a + 1], [b, a + 1]], pts = [];
        for (let i = 0; i < 4; i++) { const j = (i + 1) % 4, fa = v[i] - lev, fb = v[j] - lev; if ((fa < 0) !== (fb < 0)) { const t = fa / (fa - fb); pts.push([P[i][0] + t * (P[j][0] - P[i][0]), P[i][1] + t * (P[j][1] - P[i][1])]); } }
        if (pts.length >= 2) segs.push(pts.slice(0, 2).map(([bb, aa]) => [X(M.nmax * bb / M.NN), Y(M.Tmax * aa / M.NT)]));
      }
      lines.push(segs);
      const t = Math.round(lev * 100) + " %", w = g.measureText(t).width + 6, cand = segs.map((q) => [(q[0][0] + q[1][0]) / 2, (q[0][1] + q[1][1]) / 2]).sort((p, q) => q[0] - p[0]);
      const box = ([x, y]) => [x - w / 2, y - 7, x + w / 2, y + 7], hit = (A, B) => A[0] < B[2] && B[0] < A[2] && A[1] < B[3] && B[1] < A[3];
      const onEnv = (b) => envPts.some(([x, y]) => x > b[0] - 2 && x < b[2] + 2 && y > b[1] - 2 && y < b[3] + 2);
      const lab = cand.find((c) => { const b = box(c); return b[0] >= ml + 2 && b[2] <= ml + PW - 2 && b[1] >= mt + 2 && b[3] <= mt + PH - 2 && placed.every((o) => !hit(b, o.b)) && !onEnv(b); });
      if (lab) placed.push({ b: box(lab), t, x: lab[0], y: lab[1] });
    }
    const inBox = (q, b) => Math.max(q[0][0], q[1][0]) > b[0] - 1 && Math.min(q[0][0], q[1][0]) < b[2] + 1 && Math.max(q[0][1], q[1][1]) > b[1] - 1 && Math.min(q[0][1], q[1][1]) < b[3] + 1;
    g.beginPath(); for (const segs of lines) for (const q of segs) if (!placed.some((o) => inBox(q, o.b))) { g.moveTo(q[0][0], q[0][1]); g.lineTo(q[1][0], q[1][1]); } g.stroke();
    g.textAlign = "center"; g.textBaseline = "middle"; for (const o of placed) g.fillText(o.t, o.x, o.y); g.textBaseline = "alphabetic";
    // maximum-torque envelope
    g.strokeStyle = "#fff"; g.lineWidth = 2; g.beginPath(); M.env.forEach((t, b) => { const x = X(M.nmax * b / M.NN), y = Y(t); if (b) g.lineTo(x, y); else g.moveTo(x, y); }); g.stroke();
    g.restore();
    // axes
    g.strokeStyle = "rgba(255,255,255,.5)"; g.lineWidth = 1; g.strokeRect(ml, mt, PW, PH); g.fillStyle = "#cfd8e3"; g.font = "11px system-ui"; g.textAlign = "center";
    // ticks on round values (the old ticks sat at fifths of the range: 0, 1234, 2468 … rpm)
    const tk = (n) => (a, b) => FS.ticksQ(a, b, n, null);
    g.strokeStyle = "rgba(255,255,255,.12)"; let xEnd = -Infinity, yPrev = Infinity;
    for (const n of GP.ticks(xa, xb, p, "x", null, tk(5))) { g.beginPath(); g.moveTo(X(n), mt); g.lineTo(X(n), mt + PH); g.stroke(); const t = String(+n.toPrecision(6)), w = g.measureText(t).width; if (X(n) - w / 2 < xEnd + 6) continue; g.fillText(t, X(n), H - mb + 14); xEnd = X(n) + w / 2; }
    g.fillText((p.xl != null ? p.xl : "speed") + " [rpm]", ml + PW / 2, H - 6); g.textAlign = "right";
    for (const t of GP.ticks(ya, yb, p, "y", null, tk(4))) { g.beginPath(); g.moveTo(ml, Y(t)); g.lineTo(ml + PW, Y(t)); g.stroke(); if (Math.abs(Y(t) - yPrev) < 13) continue; yPrev = Y(t); g.fillText(fmtN(t), ml - 5, Y(t) + 4); }
    if (title) { g.textAlign = "center"; g.font = "700 13px system-ui"; g.fillStyle = "#e9eef6"; g.fillText(title, W / 2, 20); g.font = "11px system-ui"; g.fillStyle = "#cfd8e3"; }
    // colour scale: the colours are efficiencies from 60 % to 98 % (below 60 % shown as the 60 % colour)
    const bx = ml + PW + 14, bw = 12;
    for (let i = 0; i < PH; i++) { const k = Math.round(255 * (1 - i / PH)); g.fillStyle = `rgb(${lut[3 * k]},${lut[3 * k + 1]},${lut[3 * k + 2]})`; g.fillRect(bx, mt + i, bw, 1.5); }
    g.strokeStyle = "rgba(255,255,255,.5)"; g.strokeRect(bx, mt, bw, PH); g.textAlign = "left"; g.fillStyle = "#cfd8e3";
    for (const e of [0.6, 0.7, 0.8, 0.9, 0.98]) { const y = mt + PH - (e - lo) / (hi - lo) * PH; g.fillRect(bx + bw, y, 4, 1); g.fillText((e === 0.6 ? "≤" : "") + Math.round(e * 100) + "%", bx + bw + 6, y + 4); }
    g.save(); g.translate(12, mt + PH / 2); g.rotate(-Math.PI / 2); g.textAlign = "center"; g.fillText((p.yl != null ? p.yl : "torque") + " [N·m]", 0, 0); g.restore();
    GP.mark(g, W - 4, 2, "#cfd8e3");
  }
  /* magnetic flux lines = contour lines of A_z (equal flux between neighbouring lines) */
  function drawFluxLines(g, v, s, px) {
    const f = s.field("az"); let lo = Infinity, hi = -Infinity; for (let i = 0; i < f.length; i++) if (isFinite(f[i])) { if (f[i] < lo) lo = f[i]; if (f[i] > hi) hi = f[i]; }
    if (!(hi > lo)) return;
    const key = "fl|" + (s.info.time || 0), L = s._fl && s._fl.key === key ? s._fl.lines : (s._fl = { key, lines: FS.isolines(s, "az", lo, hi, 28) }).lines;
    FS.drawIsolines(g, v, L, "rgba(255,255,255,.62)", px);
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
    if (s.chemical || s.reacting) { const L = s.fieldList(); if (!L.some((q) => q[0] === f)) { st.field = s.reacting && L.some((q) => q[0] === "T") ? "T" : L[0][0]; buildToolbar(); } }
    else if (s.magnetic) { if (!["bmag", "bx", "by", "az", "jz"].includes(f)) { st.field = "bmag"; buildToolbar(); } }
    else if (s.structural ? !FS.FIELD_INFO[f] || !["vm", "disp", "ux", "uy", "sxx", "syy", "sxy", "s1", "s2", "sf", "stt"].includes(f) : !s.compressible && ((f === "T" && !s.heat) || (f !== "T" && !s.flow))) { st.field = s.structural ? "vm" : s.flow ? "speed" : "T"; buildToolbar(); }
    // on-screen scale: the range follows the view, so it is part of the sharp image's key but not of the coarse
    // whole-domain image (which is only shown underneath while moving)
    const opts = dispOpts(s), skey = st.field + "|" + JSON.stringify(Object.assign({}, opts, { parts: undefined, range: opts.view ? null : opts.range, center: opts.view ? null : opts.center })) + "|" + (s.frame || 0) + "|" + st.disp.quality, key = V.key() + skey + (opts.view ? "|" + opts.range.join(",") : "");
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
        st.raster = { key, skey, canvas: c, lo: R.lo, hi: R.hi, center: R.center, part: !!opts.part, view: !!opts.view, cmaps: opts.partCmaps ? [...new Set(opts.partCmaps.filter(Boolean))] : null, v: Object.assign(new FS.View(), V) };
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

  /* tracer particles on their own canvas over the results: advected by the solved (steady or current-frame)
     velocity with RK2, one clock for the whole model, seeded at the inflow in proportion to the flux */
  const PT = { cv: $("pcv"), raf: 0, s: null, P: null, vkey: null };
  PT.g = PT.cv.getContext("2d");
  function ptWanted() { const s = st.solver; return !!(st.tab === "results" && s && s.flow && s.U && !s.compressible && !s.structural && !s.magnetic && st.disp.overlay === "particles" && !document.hidden); }
  function ptSync() {
    if (ptWanted()) { if (!PT.raf) PT.raf = requestAnimationFrame(ptFrame); }
    else { if (PT.raf) cancelAnimationFrame(PT.raf); PT.raf = 0; PT.g.setTransform(1, 0, 0, 1, 0, 0); PT.g.clearRect(0, 0, PT.cv.width, PT.cv.height); PT.s = null; }
  }
  function ptVel(s, x, y, out) {
    const l = s.locate(x, y); if (!l) return false;
    const [e, xi, eta] = l; if (s.E && s.E.fluid && !s.E.fluid[e]) return false;
    const [N] = FS.p2(xi, eta), m = s.m; let u = 0, v = 0;
    for (let i = 0; i < 6; i++) { const n = m.conn[6 * e + i]; u += N[i] * s.U[s.ou + n]; v += N[i] * s.U[s.ov + n]; }
    out[0] = u; out[1] = v; return true;
  }
  function ptInit(s) {
    const m = s.m, X = m.X, w = [0, 0];
    let vmax = 0; for (let i = 0; i < m.n2; i++) vmax = Math.max(vmax, Math.hypot(s.U[s.ou + i], s.U[s.ov + i]));
    // inflow: boundary edges where a small step along the velocity goes into the fluid and one against it leaves
    const src = []; let tot = 0;
    for (let b = 0; b < m.nb; b++) {
      const n0 = m.bNodes[3 * b], n1 = m.bNodes[3 * b + 1], n2 = m.bNodes[3 * b + 2];
      const xs = [X[2 * n0], X[2 * n1], X[2 * n2]], ys = [X[2 * n0 + 1], X[2 * n1 + 1], X[2 * n2 + 1]];
      const cx = (xs[0] + xs[1] + xs[2]) / 3, cy = (ys[0] + ys[1] + ys[2]) / 3;
      const L = Math.max(Math.hypot(xs[0] - xs[1], ys[0] - ys[1]), Math.hypot(xs[1] - xs[2], ys[1] - ys[2]), Math.hypot(xs[0] - xs[2], ys[0] - ys[2]));
      if (!ptVel(s, cx, cy, w)) continue; const sp = Math.hypot(w[0], w[1]); if (sp < 0.02 * vmax) continue;
      const d = 0.3 * L / sp, inA = s.locate(cx + w[0] * d, cy + w[1] * d), inB = s.locate(cx - w[0] * d, cy - w[1] * d);
      if (!inA || inB) continue;
      tot += sp * L; src.push([tot, xs, ys]);
    }
    // count from the fluid area on screen; start spread over the whole fluid so the picture is full at once
    let area = 0; for (let e = 0; e < m.nt; e++) { if (s.E && s.E.fluid && !s.E.fluid[e]) continue; const a = m.conn[6 * e], b = m.conn[6 * e + 1], c = m.conn[6 * e + 2]; area += Math.abs((X[2 * b] - X[2 * a]) * (X[2 * c + 1] - X[2 * a + 1]) - (X[2 * c] - X[2 * a]) * (X[2 * b + 1] - X[2 * a + 1])) / 2; }
    const n = Math.max(120, Math.min(2000, Math.round(area * V.s * V.s / 160)));
    const [lo, hi] = st.sk.bbox(), P = new Float64Array(3 * n);
    for (let k = 0; k < n; k++) { let tries = 0; do { P[3 * k] = lo[0] + Math.random() * (hi[0] - lo[0]); P[3 * k + 1] = lo[1] + Math.random() * (hi[1] - lo[1]); } while (!ptVel(s, P[3 * k], P[3 * k + 1], w) && ++tries < 60); P[3 * k + 2] = Math.random() * 400; }
    Object.assign(PT, { s, P, n, src, tot, vmax: vmax || 1 });
  }
  function ptRespawn(k) {
    const P = PT.P;
    if (!PT.src.length) { P[3 * k + 2] = 1e9; return; }
    const r = Math.random() * PT.tot; let i = 0; while (i < PT.src.length - 1 && PT.src[i][0] < r) i++;
    const [, xs, ys] = PT.src[i], t = Math.random(), a = Math.random() < 0.5 ? 0 : 1;   // a point along the edge
    const bx = xs[2] - xs[a], by = ys[2] - ys[a];
    P[3 * k] = xs[a] + t * bx; P[3 * k + 1] = ys[a] + t * by; P[3 * k + 2] = 0;
  }
  function ptFrame() {
    PT.raf = 0; if (!ptWanted()) return ptSync();
    const s = st.solver; if (PT.s !== s || PT.frame !== (s.frame || 0)) { ptInit(s); PT.frame = s.frame || 0; PT.vkey = null; }
    const g = PT.g, dpr = V.dpr, light = st.disp.background === "light";
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const vk = V.key(); if (PT.vkey !== vk) { g.clearRect(0, 0, V.W, V.H); PT.vkey = vk; }
    else { g.globalCompositeOperation = "destination-out"; g.fillStyle = "rgba(0,0,0,0.09)"; g.fillRect(0, 0, V.W, V.H); g.globalCompositeOperation = "source-over"; }
    // one clock: the fastest fluid moves about 2.5 px a frame
    const dt = 2.5 / V.s / PT.vmax, P = PT.P, a = [0, 0], b = [0, 0];
    g.fillStyle = light ? "rgba(20,30,40,.8)" : "rgba(255,255,255,.85)";
    for (let k = 0; k < PT.n; k++) {
      let x = P[3 * k], y = P[3 * k + 1];
      if (P[3 * k + 2] > 1200 || !ptVel(s, x, y, a)) { ptRespawn(k); continue; }
      const xm = x + 0.5 * dt * a[0], ym = y + 0.5 * dt * a[1];
      if (!ptVel(s, xm, ym, b)) { ptRespawn(k); continue; }
      x += dt * b[0]; y += dt * b[1]; P[3 * k] = x; P[3 * k + 1] = y; P[3 * k + 2]++;
      g.fillRect(V.sx(x) - 1, V.sy(y) - 1, 2, 2);
    }
    PT.raf = requestAnimationFrame(ptFrame);
  }
  document.addEventListener("visibilitychange", () => ptSync());

  function drawColorbar() {
    // parts with colour maps of their own: one strip of the bar for each map
    const info = FS.FIELD_INFO[st.field], c = $("cbcv"), vert = landscape();
    const luts = (st.raster.cmaps && st.raster.cmaps.length ? st.raster.cmaps : [dispCmap()]).map((m) => FS.lutBanded(m, st.disp.bands, st.disp.vibrance));
    c.width = vert ? 10 : 256; c.height = vert ? 256 : 10;
    const g = c.getContext("2d"), im = g.createImageData(c.width, c.height);
    for (let k = 0; k < 256; k++) for (let j = 0; j < 10; j++) {
      const lut = luts[Math.min(luts.length - 1, Math.floor(j * luts.length / 10))];
      const o = vert ? 4 * ((255 - k) * 10 + j) : 4 * (j * 256 + k);
      im.data[o] = lut[3 * k]; im.data[o + 1] = lut[3 * k + 1]; im.data[o + 2] = lut[3 * k + 2]; im.data[o + 3] = 255;
    }
    g.putImageData(im, 0, 0);
    // tick marks at tidy values between the limits
    const lo0 = st.raster.lo, hi0 = st.raster.hi;
    if (!st.raster.part) for (const v of FS.ticksQ(lo0, hi0, 6, FIELD_Q[st.field])) {
      const t = FS.cmapPos(v, lo0, hi0, st.raster.center); if (t < 0.02 || t > 0.98) continue;
      g.fillStyle = "rgba(255,255,255,.9)"; if (vert) g.fillRect(0, Math.round((1 - t) * 255), 10, 1); else g.fillRect(Math.round(t * 255), 0, 1, 10);
    }
    if (st.raster.part) { $("cbmin").textContent = "min"; $("cbmax").textContent = "max"; $("cbname").textContent = info.label + " · scale per part"; return; }
    $("cbmin").textContent = fF(st.raster.lo, st.field); $("cbmax").textContent = fF(st.raster.hi, st.field); $("cbname").textContent = info.label + (st.raster.view ? " · on screen" : "");
  }
  const fmtN = (x) => Math.abs(x) >= 1e4 || (Math.abs(x) < 1e-3 && x !== 0) ? x.toExponential(2) : (+x.toPrecision(4)).toString();
  // every number with a unit is shown through the unit system of the sketch (FS.U)
  const U = FS.U;
  const fU = (v, q, p) => U.fmt(+v, q, p);
  const FIELD_Q = { speed: "velocity", u: "velocity", v: "velocity", p: "pressure", vort: "rate", diss: "volheat", T: "temperature", mach: "ratio", rho: "density", schlieren: "ratio", pt: "pressure", vm: "stress", disp: "length", ux: "length", uy: "length", sxx: "stress", syy: "stress", sxy: "stress", s1: "stress", s2: "stress", stt: "stress", sf: "ratio", bmag: "flux", bx: "flux", by: "flux", az: "vecpot", jz: "curdens" };
  const fF = (v, f, p) => fU(v, FIELD_Q[f] || "ratio", p);
  const pt2 = (p) => `(${fU(p[0], "length")}, ${fU(p[1], "length")})`;
  function describeEnt(e) {
    if (e.kind === "line") return `Line ${pt2(e.p0)} → ${pt2(e.p1)}, L = ${fU(e.length(), "length")}`;
    if (e.kind === "spline") return e.eq ? `f(x) curve ${e.eq.type === "parametric" ? `x(t) = ${e.eq.fx}, y(t) = ${e.eq.fy}` : `y = ${e.eq.fy}`}, L = ${fU(e.length(), "length")}` : `Spline, ${e.pts.length} points${e.closed ? ", closed" : ""}, L = ${fU(e.length(), "length")}`;
    if (e.kind === "arc") return `Arc centre ${pt2(e.c)}, r = ${fU(e.r, "length")}, sweep ${fU(e.sweep * R2D, "angle")}`;
    return `Circle centre ${pt2(e.c)}, r = ${fU(e.r, "length")}`;
  }
  // entities that lie only between two areas (interfaces): they carry no boundary condition
  function internalIds(R) {
    const out = new Set(); if (!R) return out;
    const bnd = new Set(); for (const p of R.pieces) if (p.role === "boundary") bnd.add(p.e.id);
    for (const p of R.pieces) if (p.role !== "boundary" && p.role !== "none" && !bnd.has(p.e.id)) out.add(p.e.id);
    return out;
  }
  function applyUnits() { if (st.sk) { FS.ensureModel(st.sk); U.set(st.sk.units); } }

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
    if (st.tool === "spline" && st.tab === "sketch" && P.length) {
      const Q = P.slice(); if (p && !(Math.hypot(p[0] - Q[Q.length - 1][0], p[1] - Q[Q.length - 1][1]) < 1e-12)) Q.push(p);
      if (Q.length >= 2) { const sp = new FS.Spline(Q); drawCtrlPoly(sp, "rgba(251,140,0,.55)"); ctx.lineWidth = 2; ctx.strokeStyle = "#fb8c00"; ctx.setLineDash([6, 5]); ctx.beginPath(); FS.entPath(ctx, V, sp); ctx.stroke(); ctx.setLineDash([]); }
    }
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
    $("chainbar").classList.toggle("hidden", !(st.tab === "sketch" && ((st.tool === "line" && st.pts.length > 0) || (st.tool === "spline" && st.pts.length > 1))));
    $("btnChainClose").textContent = st.tool === "spline" ? "Close loop" : "Close shape";
    const nsel = (st.tab === "sketch" || st.tab === "bc") ? st.sel.length : 0, pill = $("selPill");
    pill.classList.toggle("hidden", !nsel || !!st.placing || !$("sheet").classList.contains("hidden"));
    if (nsel) pill.textContent = `${nsel} edge${nsel > 1 ? "s" : ""} selected ▸`;
    $("arcdir").classList.toggle("hidden", !(st.tab === "sketch" && st.tool === "carc" && st.pts.length === 2));
    $("btnArcDir").textContent = "Direction: " + (st.arcCCW ? "↺ CCW" : "↻ CW");
    $("colorbar").classList.toggle("hidden", !(st.tab === "results" && st.solver));
    stage.classList.toggle("results-on", !!(st.tab === "results" && st.solver));
    stage.classList.toggle("dark-bg", !!(st.tab === "results" && st.solver && st.disp.background === "dark"));
    if (!(st.tab === "results" && st.probe)) $("probe").classList.add("hidden");
  }
  function hintText() {
    if (st.tab === "sketch") {
      if (MODE === "simple") return "Add shapes with exact sizes (Rectangle, Circle, …). Each shape can add material or cut it out. Tap inside an area for its material.";
      if (st.tool === "select") return st.multi ? "Multi-select: tap edges to add/remove, then Modify." : "Tap a shape to edit it · drag an end point to move it (relations are kept). Drag empty space to pan.";
      if (st.tool === "trim") return "Tap the part of an edge to remove (between its crossings).";
      if (st.tool === "extend") return "Tap a line near the end to extend: it grows to the first edge it meets.";
      if (st.tool === "split") return "Tap an edge where it should be split in two.";
      if (st.tool === "line" && st.constr) return "Centerline: tap points; construction lines guide and mirror, but bound no area.";
      if (st.tool === "relate") return relHint();
      if (st.tool === "dim") return "Tap a line (length), a circle/arc (radius), or two items (distance / angle).";
      const step = { line: ["Tap the start point", "Tap the next point · tap the first point to close"], rect: ["Tap the first corner", "Tap the opposite corner"], circle: ["Tap the centre", "Tap a point on the circle"], carc: ["Tap the centre", "Tap the start point", "Tap the end point"], arc3: ["Tap the start point", "Tap the end point", "Tap a point on the arc"], poly: ["Tap the centre", `Tap a corner (${st.polyN || 6} sides)`], slot: ["Tap the first end centre", "Tap the second end centre", "Tap to set the width"], spline: ["Tap the first point (snaps to ends)", "Tap the next point the curve passes through", "Tap more points · tap the last point again or ✓ Done to finish · tap the first point to close"] }[st.tool];
      return (st.cutting ? "CUT: " : "") + step[Math.min(st.pts.length, step.length - 1)] + ". Hold & drag to aim with the magnifier.";
    }
    if (st.tab === "bc") return st.multi ? "Multi-select: tap edges to add/remove, then edit." : "Tap an edge for its boundary conditions, or inside an area for its material.";
    if (st.tab === "mesh" && st.meshPlace) return st.meshPlace.kind === "poly" ? `Tap the corners of the mesh region (${st.meshPlace.pts.length} so far) · tap the first corner or Finish to close` : { circle: ["Tap the centre of the refinement circle", "Tap a point on its edge (radius)"], rect: ["Tap the first corner of the refinement box", "Tap the opposite corner"], point: ["Tap the point to refine around (snaps to corners)"] }[st.meshPlace.kind][st.meshPlace.pts.length] + " · Esc / Cancel to stop";
    if (st.tab === "mesh" && st.showSize && st.sizeRange) return `Size map: ${fU(st.sizeRange[0], "length")} (dark) … ${fU(st.sizeRange[1], "length")} (light), log scale`;
    if (st.tab === "mesh") return st.mesh ? `Mesh: ${st.mesh.nt.toLocaleString()} elements · min angle ${fU(st.mesh.minAngle, "angle", 3)}` : `Optional step: draw mesh regions, refine radii and corners, then Mesh. Expected ≈ ${estimateNow().toLocaleString()} elements.`;
    if (st.tab === "solve") return st.mesh ? `Mesh: ${st.mesh.nt.toLocaleString()} elements · ${cellText()}` : "Set Physics, then Solve (meshes automatically; refine in the Mesh tab).";
    if (st.tab === "results" && st.edgePick) return "Tap an edge (wall, inlet, interface …) to plot a field along it.";
    if (st.tab === "results" && st.placeLabel) return "Tap the point you want to label.";
    if (st.tab === "results") return st.solver ? (st.solver.nframes > 1 ? `t = ${fU(st.solver.t, "time")} (${st.solver.frame + 1}/${st.solver.nframes}) · ` : "") + "Tap to probe, or use Probe XY / Line." : "No results yet. Go to Solve.";
    return "";
  }
  function cellText() { const c = FS.classCounts(st.mesh); return `middle ${c.middle} · wall ${c.wall} · corner ${c.corner}`; }

  // ---------------------------------------------------------- toolbar
  function buildToolbar() {
    const tb = $("toolbar"); let h = "";
    const btn = (id, icon, label, on, cls) => `<button class="tool ${on ? "on" : ""} ${cls || ""}" data-act="${id}" title="${label}${KEYHINT[id] ? " (" + KEYHINT[id] + ")" : ""}">${svg(icon)}<span>${label}</span></button>`;
    if (st.tab === "sketch" && MODE === "simple") {
      h += btn("tool:select", "select", "Select", st.tool === "select") + btn("prim:rect", "rect", "Rectangle") + btn("prim:circle", "circle", "Circle") + btn("prim:poly", "poly", "Polygon") +
        btn("prim:slot", "slot", "Slot") + btn("prim:ring", "ring", "Ring") + '<div class="sep"></div>' + btn("clear", "trash", "Clear all");
    } else if (st.tab === "sketch") {
      for (const t of ["select", "line", "rect", "circle", "carc", "arc3", "poly", "slot", "spline"]) h += btn("tool:" + t, t === "carc" ? "carc" : t, TOOL_NAMES[t], st.tool === t);
      h += btn("tool:eqcurve", "fx", TOOL_NAMES.eqcurve);
      if (st.tool === "select") h += btn("multi", "multi", "Multi-select", st.multi) + btn("selmenu", "list", st.sel.length ? `Selection (${st.sel.length})` : "Selection");
      h += '<div class="sep"></div>' + btn("tool:trim", "trim", "Trim", st.tool === "trim") + btn("cut", "cut", "Cut", !!st.cutting) + btn("modify", "modify", "Modify") +
        btn("tool:relate", "relate", "Relations", st.tool === "relate") + btn("tool:dim", "dim", "Dimension", st.tool === "dim") +
        '<div class="sep"></div>' + btn("xy", "xy", "Type XY") + btn("snap", "snap", "Snap") + btn("clear", "trash", "Clear all");
    } else if (st.tab === "bc") {
      h += btn("edges", "list", "Edge list") + btn("multi", "multi", "Multi-select", st.multi) + btn("selmenu", "select", st.sel.length ? `Selection (${st.sel.length})` : "Selection");
      if (st.sel.length) h += btn("editsel", "phys", `Edit (${st.sel.length})`) + btn("desel", "x", "Deselect");
    } else if (st.tab === "mesh") {
      if (st.meshPlace) h += btn("mcancel", "x", "Cancel") + (st.meshPlace.kind === "poly" && st.meshPlace.pts.length >= 3 ? btn("mpdone", "line", "Finish") : "");
      else if (MODE === "simple") h += btn("mfine", "refine", "Fineness") + btn("msize", "sliders", "Size map", st.showSize) + btn("mquality", "sum", "Quality") + btn("mesh", "mesh", "Mesh", false, "big green");
      else h += btn("refine", "refine", "Sizes") + btn("madd:circle", "circle", "+ Circle") + btn("madd:rect", "rect", "+ Box") + btn("madd:poly", "line", "+ Polygon") + btn("madd:point", "probe", "+ Point") +
        btn("marcs", "carc", "Radii") + btn("mcorners", "refine", "Corners") + btn("msize", "sliders", "Size map", st.showSize) + btn("mquality", "sum", "Quality") + btn("mesh", "mesh", "Mesh", false, "big green");
    } else if (st.tab === "solve") {
      h += btn("phys", isChem() ? "flask" : "phys", "Physics") + ((st.sk.physics.struct && st.sk.physics.struct.on) || isChem() ? "" : btn("trans", "clock", st.sk.physics.transient && st.sk.physics.transient.on ? "Transient" : "Steady", !!(st.sk.physics.transient && st.sk.physics.transient.on))) + btn("check", "sum", "Check") + (isChem() ? "" : btn("sweep", "linpat", "Design study") + btn("vibrant", "neonflow", "Vibrant")) + btn("solve", "play", "Solve", false, "big green");
    } else {
      const s = st.solver;
      const FL = resultFields(s);
      for (const [f, lab, sub] of FL) {
        h += `<button class="tool ${st.field === f ? "on" : ""}" data-act="field:${f}"><b style="font-size:19px">${lab}</b><span>${{ speed: "speed", u: "x-vel", v: "y-vel", p: "pressure", vort: "vorticity", diss: "energy loss", T: "temp.", mach: "Mach", rho: "density", schlieren: "schlieren", pt: "total p", vm: "von Mises", disp: "displacement", ux: "x-disp.", uy: "y-disp.", sxx: "x-stress", syy: "y-stress", sxy: "shear", s1: "max princ.", s2: "min princ.", stt: "hoop", sf: "safety factor", bmag: "flux density", bx: "Bx", by: "By", az: "flux lines A", jz: "current dens." }[f] || (sub || "")}</span></button>`;
      }
      h += '<div class="sep"></div>' + btn("probexy", "probe", "Probe XY") + btn("lineprobe", "ruler", "Line") + btn("edgeplot", "lines", "Edge plot", !!st.edgePick) +
        (s && s.magnetic ? btn("motor", "phys", "Motor") : "") + (st.sk.airfoil ? btn("airfoil", "sum", "Airfoil") : "") + (s && !s.structural && !s.magnetic && !s.chemical ? btn("arrows", "arrows", "Arrows", st.disp.overlay !== "none") : "") + (s && s.chemical ? "" : btn("vibrant", "neonflow", "Vibrant")) + btn("labels", "tag", "Labels", !!(st.disp.autoLabels || (st.sk.labels || []).length)) + btn("display", "sliders", "Display") + btn("photo", "camera", "Picture") + btn("rmesh", "mesh", "Mesh", st.showMesh) + btn("summary", "sum", "Summary");
      if (s && s.history && s.heat) h += btn("thist", "lines", "T vs time");
      if (s && s.chemical) h += '<div class="sep"></div>' + FS.ChemUI.toolbarButtons(btn, st).replace('data-act="cbrush"', 'data-act="cbrush"');
      if (s && s.nframes > 1) h += '<div class="sep"></div>' + btn("fprev", "prev", "Back") + btn("fplay", st.playing ? "pause" : "play", st.playing ? "Pause" : "Play", st.playing) + btn("fnext", "next", "Step");
    }
    tb.innerHTML = h;
    toolbarCues();
    railUpdate();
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
    if (a === "tool:eqcurve") { eqCurveSheet(null); return; }
    if (a.startsWith("tool:")) {
      st.tool = a.slice(5); st.constr = st.tool === "cline"; if (st.constr) st.tool = "line";      // Centerline = line tool drawing construction lines
      st.railAct = a; st.pts = []; st.chainStart = null; st.sel = []; st.relSel = []; if (!DRAW_TOOLS.includes(st.tool)) st.cutting = false;
      if (st.tool === "poly") polySidesSheet();
      buildToolbar(); render(); return;
    }
    if (a.startsWith("prim:")) { primitiveSheet(a.slice(5)); return; }
    if (a.startsWith("madd:")) { startMeshPlace(a.slice(5)); return; }
    if (a.startsWith("field:")) { st.field = a.slice(6); st.raster = null; buildToolbar(); render(); return; }
    ({
      xy: xySheet, snap: snapSheet, clear: clearSheet, modify: modifySheet, cut: cutSheet, edges: edgeList, phys: physicsSheet, trans: timeSheet, mesh: () => doMesh(true), solve: doSolve, summary: summarySheet,
      multi() { st.multi = !st.multi; if (!st.multi && st.sel.length > 1) st.sel = st.sel.slice(0, 1); buildToolbar(); render(); },
      editsel() { if (st.sel.length) bcSheet(); }, selmenu: selectionSheet, desel() { st.sel = []; closeSheet(); buildToolbar(); render(); },
      lines() { st.showLines = !st.showLines; buildToolbar(); render(); }, rmesh() { st.showMesh = !st.showMesh; buildToolbar(); render(); },
      probexy: probeSheet, lineprobe: lineSheet, thist: historySheet, chist: () => FS.ChemUI.historySheet(chemCtx()), cbal: () => FS.ChemUI.balanceSheet(chemCtx()), ccsv: () => FS.ChemUI.csv(chemCtx()), cbrush: () => (st.chemBrush && st.chemBrush.on ? FS.ChemUI.brushStop(chemCtx()) : FS.ChemUI.brushSheet(chemCtx())), labels: labelsSheet, check: () => runChecks(true), motor: () => motorSheet(), airfoil: () => airfoilSheet(), sweep: () => sweepSheet(), vibrant: () => vibrantSheet(), edgeplot() { st.edgePick = !st.edgePick; buildToolbar(); render(); if (st.edgePick) toast("Tap an edge to plot along it"); }, display: displaySheet, photo: photoSheet, refine: refineSheet,
      mcancel() { st.meshPlace = null; st.placing = null; buildToolbar(); render(); },
      mpdone() { finishPoly(); }, mfine: finenessSheet, marcs: radiiSheet, mcorners: cornersSheet, mquality: qualitySheet,
      msize() { st.showSize = !st.showSize; buildToolbar(); render(); },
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
    // smooth playback: three blended states between saved frames
    const SUB = 3;
    while (st.playing && st.solver && st.tab === "results") {
      const s = st.solver, k = s.frame, n = s.nframes;
      for (let j = 1; j <= SUB && st.playing; j++) {
        if (j < SUB && k + 1 < n) s.blendFrame(k, j / SUB); else await s.loadFrame((k + 1) % n);
        st.raster = null; st.rasterFull = null; st.iso = null; st.lines = null; render(); await sleep(40);
      }
      st.diag = s.diagnostics(); buildToolbar();
    }
    st.playing = false; buildToolbar();
  }

  function setTab(t) {
    st.tab = t; st.placing = null; st.probe = null; st.playing = false; st.meshPlace = null;
    if (t !== "sketch") { st.pts = []; st.chainStart = null; }
    if (t !== "bc" && t !== "sketch") st.sel = [];
    closeSheet();
    document.querySelectorAll("#tabs button").forEach((b) => b.classList.toggle("on", b.dataset.tab === t));
    buildToolbar(); render(); sessionSave();
    if (t === "results" && !st.solver) toast("Solve first (tab 4)");
  }
  document.querySelectorAll("#tabs button").forEach((b) => b.addEventListener("click", () => setTab(b.dataset.tab)));

  // ---------------------------------------------------------- snapping
  function snap(px, py) {
    let p = [V.wx(px), V.wy(py)], kind = "";
    if (st.snapPts) {
      let best = null, bd = 26;
      const cands = [];
      for (const e of st.sk.entities) cands.push(...e.snapPoints());
      if (st.tool === "line" && st.chainStart) cands.push(st.chainStart);
      if (st.tool === "spline") cands.push(...st.pts);          // tap the last point again to finish, the first to close   // never snap back onto the point just placed (zero radius / size)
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

  function pick(px, py, rmax) {
    let best = null, bd = rmax || 28;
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
      if (!P.length) { st.pts = [p]; st.chainStart = p; st.chainEnts = []; }
      else {
        if (same(p, P[P.length - 1])) return;
        snapshot(); { const ln = st.sk.add(new FS.Line(P[P.length - 1], p)); if (st.constr) ln.construction = true; (st.chainEnts = st.chainEnts || []).push(ln); }
        if (same(p, st.chainStart)) { st.pts = []; st.chainStart = null; if (st.cutting) afterShape(st.chainEnts); else toast("Shape closed ✓"); st.chainEnts = []; }
        else st.pts = [p];
        changed();
      }
    } else if (t === "rect") {
      P.push(p);
      if (P.length === 2) {
        const [a, b] = P;
        if (Math.abs(a[0] - b[0]) > 1e-12 && Math.abs(a[1] - b[1]) > 1e-12) { snapshot(); afterShape(FS.rectangle(st.sk, Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1]))); }
        st.pts = [];
      }
    } else if (t === "circle") {
      P.push(p);
      if (P.length === 2) { const r = Math.hypot(P[1][0] - P[0][0], P[1][1] - P[0][1]); if (r > 1e-12) { snapshot(); afterShape([st.sk.add(new FS.Circle(P[0], r))]); } st.pts = []; }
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
    } else if (t === "poly") {
      P.push(p);
      if (P.length === 2) { const R = Math.hypot(P[1][0] - P[0][0], P[1][1] - P[0][1]); if (R > 1e-12) { snapshot(); const rot = Math.atan2(P[1][1] - P[0][1], P[1][0] - P[0][0]) - Math.PI / 2; afterShape(FS.polygonShape(st.sk, P[0], R, st.polyN || 6, rot)); } st.pts = []; }
    } else if (t === "spline") {
      if (P.length && same(p, P[P.length - 1])) { finishSpline(false); return; }       // the last point again (double tap): done
      if (P.length >= 2 && same(p, P[0])) { finishSpline(true); return; }              // the first point again: a closed loop
      P.push(p);
    } else if (t === "slot") {
      P.push(p);
      if (P.length === 3) {
        const [a, b, c] = P, L = Math.hypot(b[0] - a[0], b[1] - a[1]), ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
        const w = 2 * Math.abs((c[0] - a[0]) * Math.sin(ang) - (c[1] - a[1]) * Math.cos(ang));
        if (L > 1e-12 && w > 1e-12) { snapshot(); afterShape(FS.slotShape(st.sk, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], L, w, ang)); }
        st.pts = [];
      }
    }
    render();
  }

  /* Equation driven curve (SolidWorks style): explicit y = f(x) between x1 and x2, or parametric x(t), y(t) between
     t1 and t2. x and y are in the display length unit. The curve stays editable: tap it, Edit equation; edges
     attached to its ends follow. */
  function eqCurveSheet(e, draft) {
    const old = e && e.eq ? e.eq : null;
    const D = draft || (old ? Object.assign({}, old, { a: old.as != null ? old.as : old.a, b: old.bs != null ? old.bs : old.b, fix: (st.sk.rel || []).some((r) => r.type === "fix" && r.a === e.id && !r.pa) })
      : Object.assign({ type: "explicit", fy: "x^2", fx: "t", a: -3, b: 3, fix: false }, st.eqLast || {}));
    const par = D.type === "parametric", ul = U.label("length");
    const esc = (v) => String(v == null ? "" : v).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
    const txt = (id, label, v, ph) => `<div class="field"><label for="${id}">${label}</label><input id="${id}" type="text" value="${esc(v)}" placeholder="${ph}" spellcheck="false" autocapitalize="off" autocomplete="off" inputmode="text"></div>`;
    openSheet(`<h2>Equation driven curve <span style="font:italic 600 0.9em Georgia, serif;color:var(--accent, #1e88e5)">f(x)</span></h2>
      <div class="sub">${par ? "x and y as functions of the parameter t" : "y as a function of x"}, in ${ul.replace(/[\[\]]/g, "") || "display units"}. Use + − * / ^, ( ), pi, e, sin cos tan asin acos atan sinh cosh tanh exp ln log10 sqrt abs. E.g. 2*sin(pi*x/10), x^2/4.</div>
      ${chipRow("eqt", [["explicit", "Explicit  y = f(x)"], ["parametric", "Parametric  x(t), y(t)"]], D.type)}
      ${par ? txt("eqx", "x(t) =", D.fx, "e.g. 10*cos(t)") + txt("eqy", "y(t) =", D.fy, "e.g. 5*sin(t)") : txt("eqy", "y(x) =", D.fy, "e.g. x^2")}
      <div class="row">${txt("eqa", par ? "t₁" : `x₁ ${ul}`, D.a, "start")}${txt("eqb", par ? "t₂" : `x₂ ${ul}`, D.b, "end")}</div>
      <label class="switch">Add relation: Fix (the curve cannot move)<input type="checkbox" id="eqfix" ${D.fix ? "checked" : ""}></label>
      <div class="sub" id="eqmsg" style="min-height:1.3em"></div>
      <div class="btnrow"><button class="btn" id="eqCancel">Cancel</button><button class="btn primary" id="eqOk">${old ? "Apply" : "Add curve"}</button></div>`, (root) => {
      const msg = root.querySelector("#eqmsg");
      const read = () => {
        const g = (id) => { const el = root.querySelector("#" + id); return el ? el.value.trim() : null; };
        D.fy = g("eqy"); if (par) D.fx = g("eqx");
        const num = (v) => { const t = String(v).trim(); if (!t) return NaN; try { return FS.curveExpr(t, [])(); } catch (err) { return NaN; } };   // limits may be expressions: 2*pi
        D.a = g("eqa"); D.b = g("eqb"); D.fix = root.querySelector("#eqfix").checked;
        const q = { type: D.type, fy: D.fy, fx: par ? D.fx : undefined, a: num(D.a), b: num(D.b), k: U.fromDisp(1, "length"), ox: old ? old.ox || 0 : 0, oy: old ? old.oy || 0 : 0 };
        if (!isFinite(q.a) || !isFinite(q.b)) throw new Error(`Enter numbers for ${par ? "t₁ and t₂" : "x₁ and x₂"}`);
        return q;
      };
      const preview = () => {
        try { const q = read(), sp = new FS.Spline([[0, 0], [1, 0]], { eq: q }).rebuild(); st.eqPreview = sp; msg.style.color = ""; msg.textContent = `${sp.closed ? "Closed curve" : "Open curve"} · length ${fU(sp.length(), "length")} · ${sp.pts.length} sample points`; return sp; }
        catch (err) { st.eqPreview = null; msg.style.color = "var(--bad, #c62828)"; msg.textContent = err.message; return null; }
        finally { render(); }
      };
      root.querySelectorAll("[data-eqt]").forEach((b) => b.onclick = () => { try { read(); } catch (err) { } D.type = b.dataset.eqt; if (D.type === "parametric" && !/t/.test(D.fy || "")) { D.fx = "10*cos(t)"; D.fy = "5*sin(t)"; D.a = 0; D.b = "2*pi"; } else if (D.type === "explicit" && !/x/.test(D.fy || "")) { D.fy = "x^2"; D.a = -3; D.b = 3; } eqCurveSheet(e, D); });
      root.querySelectorAll("#eqx, #eqy, #eqa, #eqb").forEach((el) => { el.oninput = preview; });
      root.querySelector("#eqCancel").onclick = () => { st.eqPreview = null; closeSheet(); render(); };
      root.querySelector("#eqOk").onclick = () => {
        const sp = preview(); if (!sp) return;
        const q = sp.eq; st.eqPreview = null;
        st.eqLast = { type: D.type, fy: D.fy, fx: D.fx, a: D.a, b: D.b, fix: D.fix };
        q.as = String(D.a); q.bs = String(D.b);           // the limits as typed (2*pi stays 2*pi)
        snapshot();
        let tgt = e;
        if (e) {
          const before = e.endpoints() ? e.endpoints().map((p) => p.slice()) : null;
          e.eq = q; e.rebuild(); const after = e.endpoints();
          if (before && after) moveAttached(e, before, after);
        } else { tgt = st.sk.add(sp); if (st.constr) tgt.construction = true; }
        st.sk.rel = (st.sk.rel || []).filter((r) => !(r.type === "fix" && r.a === tgt.id && !r.pa));
        let res = D.fix ? FS.addRelation(st.sk, { type: "fix", a: tgt.id }) : FS.solveRelations(st.sk);
        if (res && res.ok === false) toast("The new curve conflicts with relations on attached edges", true, 4000);
        st.sel = [tgt]; closeSheet(); changed(true); buildToolbar();
        toast(e ? "Curve updated · attached edges followed" : `f(x) curve added · ${fU(tgt.length(), "length")} long`);
      };
      preview();
    });
  }
  // ends of other edges that sat on the moved ends of e follow them (lines, splines and arc end points)
  function moveAttached(e, before, after) {
    const tol = 1e-6 * st.sk.scale();
    for (let k = 0; k < 2; k++) {
      const o = before[k], n = after[k];
      for (const x of st.sk.entities) {
        if (x === e) continue;
        const near = (p) => Math.hypot(p[0] - o[0], p[1] - o[1]) < tol;
        if (x.kind === "line") { if (near(x.p0)) x.p0 = n.slice(); if (near(x.p1)) x.p1 = n.slice(); }
        else if (x.kind === "spline" && !x.eq && !x.closed) { const L = x.pts.length - 1; if (near(x.pts[0])) x.pts[0] = n.slice(); if (near(x.pts[L])) x.pts[L] = n.slice(); }
        else if (x.kind === "arc") { const ep = x.endpoints(); if (near(ep[0]) || near(ep[1])) { const s = near(ep[0]) ? n : ep[0], t = near(ep[1]) ? n : ep[1], m = x.point(0.5), a = FS.Arc.from3(s, t, m); if (a) { x.c = a.c; x.r = a.r; x.a0 = a.a0; x.sweep = a.sweep; } } }
      }
    }
    st.sk._reg = null;
  }
  // finish the spline being drawn (closed: the loop joins its first point)
  function finishSpline(closed) {
    const P = st.pts; st.pts = []; st.placing = null;
    if (P.length < 2) { render(); return toast("A spline needs at least two points", true); }
    snapshot(); const sp = st.sk.add(new FS.Spline(P, { closed: closed && P.length >= 3 })); if (st.constr) sp.construction = true;
    if (st.cutting && sp.closed) afterShape([sp]); else { FS.solveRelations(st.sk); changed(); }
    toast(sp.closed ? "Closed spline ✓" : "Spline ✓ · select it to drag its points and handles"); render();
  }
  // a closed shape was just drawn: in cut mode it removes the material inside it
  function afterShape(ents) {
    if (st.cutting) {
      const r = FS.cutWith(st.sk, ents); st.cutting = false;
      toast(r.emptied ? `Cut: ${r.emptied} area(s) removed` : "Nothing to cut there", !r.emptied); buildToolbar();
    }
    FS.solveRelations(st.sk); changed();
  }
  function cutSheet() {
    openSheet(`<h2>Cut (shape subtraction)</h2><div class="sub">Draw a closed shape over the model: every area inside it is removed and the leftover edges are cleaned up. The same as a Cut-Extrude in a CAD sketch.</div>
      <div class="btnrow"><button class="btn" data-cs="rect">Rectangle</button><button class="btn" data-cs="circle">Circle</button></div>
      <div class="btnrow"><button class="btn" data-cs="poly">Polygon</button><button class="btn" data-cs="slot">Slot</button><button class="btn" data-cs="line">Free outline</button></div>
      <div class="btnrow"><button class="btn" id="bNo">Cancel</button></div>`, (root) => {
      root.querySelectorAll("[data-cs]").forEach((b) => b.onclick = () => { st.tool = b.dataset.cs; st.cutting = true; st.pts = []; st.chainStart = null; closeSheet(); buildToolbar(); render(); toast("Cut: draw the shape to remove"); });
      root.querySelector("#bNo").onclick = () => { st.cutting = false; closeSheet(); buildToolbar(); render(); };
    });
  }
  function polySidesSheet() {
    openSheet(`<h2>Polygon</h2><div class="sub">Tap the centre, then a corner.</div>${chipRow("pn", [3, 4, 5, 6, 8, 10, 12].map((n) => [String(n), n + " sides"]), String(st.polyN || 6))}
      <div class="btnrow"><button class="btn primary" id="bOk">Done</button></div>`, (root) => {
      root.querySelectorAll("[data-pn]").forEach((b) => b.onclick = () => { st.polyN = +b.dataset.pn; polySidesSheet(); });
      root.querySelector("#bOk").onclick = closeSheet;
    });
  }

  // ---------------------------------------------------------- pointers
  const ptrs = new Map(); let G = null;
  const isDraw = () => (st.tab === "sketch" && DRAW_TOOLS.includes(st.tool)) || (st.tab === "mesh" && !!st.meshPlace);
  function local(e) { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
  let spaceDown = false;
  const boxMode = () => (st.tab === "sketch" && st.tool === "select") || st.tab === "bc";
  cv.addEventListener("pointerdown", (e) => {
    cv.setPointerCapture(e.pointerId);
    const [x, y] = local(e); ptrs.set(e.pointerId, [x, y]);
    const mouse = e.pointerType === "mouse" || e.pointerType === "pen";
    if (mouse && (e.button === 1 || e.button === 2 || (e.button === 0 && (spaceDown || st.hand)))) {   // pan with any mouse
      G = { type: "pan", x0: x, y0: y, cx0: V.cx, cy0: V.cy, moved: false, button: e.button }; cv.style.cursor = "grabbing"; e.preventDefault(); return;
    }
    if (ptrs.size === 1 && st.tab === "results" && st.chemBrush && st.chemBrush.on && FS.ChemUI.brushPointer(chemCtx(), "down", [V.wx(x), V.wy(y)])) { G = { type: "brush" }; e.preventDefault(); return; }
    if (ptrs.size === 1 && st.tab === "sketch" && MODE !== "simple" && !isDraw()) {
      const h = hitDim(x, y); if (h) { G = { type: "dimdrag", h, x0: x, y0: y, moved: false }; return; }
    }
    if (ptrs.size === 2) {
      const [a, b] = Array.from(ptrs.values());
      const cx = (a[0] + b[0]) / 2, cy = (a[1] + b[1]) / 2;
      G = { type: "pinch", d0: Math.hypot(a[0] - b[0], a[1] - b[1]), s0: V.s, wx: V.wx(cx), wy: V.wy(cy) };
      st.placing = null; render();
    } else if (ptrs.size === 1) {
      G = { type: "single", x0: x, y0: y, moved: false, cx0: V.cx, cy0: V.cy, mouse, shift: e.shiftKey };
      if (st.tab === "sketch" && st.tool === "select" && !st.multi && MODE !== "simple") {
        const hh = pickHandle(x, y, mouse ? 9 : 16), pp = pickPoint(x, y, mouse ? 9 : 16);
        if (hh && (!pp || hh.d < pp.d)) G = { type: "draghandle", h: hh, x0: x, y0: y, moved: false };
        else if (pp) { G = { type: "dragpt", pt: { e: pp.e, k: pp.k }, x0: x, y0: y, moved: false }; }
      }
      if (isDraw()) { const s = snap(x, y); st.placing = { p: s.p, kind: s.kind, sx: x, sy: y }; dismissToast(); render(); }
    }
  });
  cv.addEventListener("pointermove", (e) => {
    const [x, y] = local(e);
    if (!ptrs.has(e.pointerId)) {   // mouse hover (desktop / tablet with mouse)
      if (e.pointerType === "mouse" || e.pointerType === "pen") {
        if (isDraw()) { const s = snap(x, y); st.placing = { p: s.p, kind: s.kind, sx: x, sy: y, hover: true }; render(); loupe.style.display = "none"; cv.style.cursor = "crosshair"; }
        else {
          const dh = st.tab === "sketch" && MODE !== "simple" ? hitDim(x, y) : null, dr = dh ? dh.r : null;
          const h = dh ? null : (boxMode() || (st.tab === "sketch")) ? pick(x, y) : null;
          if (h !== st.hover || dr !== st.dimHover) { st.hover = h; st.dimHover = dr; render(); }
          cv.style.cursor = st.hand ? "grab" : h ? "pointer" : st.tab === "results" && st.solver ? "crosshair" : "default";
          if (st.tab) { const c = $("coord"); c.textContent = `x ${fU(V.wx(x), "length")}  y ${fU(V.wy(y), "length")}`; c.classList.remove("hidden"); $("hint").classList.add("hidden"); }
        }
      }
      return;
    }
    ptrs.set(e.pointerId, [x, y]);
    if (G && G.type === "brush") { FS.ChemUI.brushPointer(chemCtx(), "move", [V.wx(x), V.wy(y)]); return; }
    if (!G) return;
    if (G.type === "dimdrag") {
      if (!G.moved && Math.hypot(x - G.x0, y - G.y0) < 5) return;
      if (!G.moved) { snapshot(); G.moved = true; st.dimActive = G.h.r; }
      dragDim(G.h, x, y); render(); return;
    }
    if (G.type === "draghandle") {
      if (!G.moved && Math.hypot(x - G.x0, y - G.y0) < 4) return;
      if (!G.moved) { snapshot(); G.moved = true; }
      const h = G.h, e = h.e, p = e.pts[h.i], w = [V.wx(x), V.wy(y)];
      e.tans[h.i] = [h.side * (w[0] - p[0]) * 3 / h.L, h.side * (w[1] - p[1]) * 3 / h.L];
      st.sk._reg = null; st.mesh = null; render(); return;
    }
    if (G.type === "dragpt") {
      if (!G.moved && Math.hypot(x - G.x0, y - G.y0) < 4) return;
      if (!G.moved) { snapshot(); G.moved = true; }
      const s = snap(x, y), to = s.kind === "point" ? s.p : [V.wx(x), V.wy(y)];
      if (G.pending) { G.next = to; return; }
      G.pending = true;
      const go = (t) => { const r = FS.solveRelations(st.sk, { drag: { pt: G.pt, to: t } }); G.dof = r.dof; st.mesh = null; render();
        requestAnimationFrame(() => { if (G && G.next) { const n = G.next; G.next = null; go(n); } else if (G) G.pending = false; }); };
      go(to); return;
    }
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
  function setHand(on) {
    st.hand = on; cv.style.cursor = on ? "grab" : ""; $("stage").classList.toggle("hand", on);
    toast(on ? "Hand tool: drag to move the view · middle-click or Esc to stop" : "Hand tool off");
  }
  function escapeAction() {
    if (st.hand) { setHand(false); return; }
    if (!$("sheet").classList.contains("hidden")) { closeSheet(); st.selFace = null; render(); return; }
    if (st.meshPlace) { st.meshPlace = null; st.placing = null; buildToolbar(); render(); return; }
    if (st.pts.length) { st.pts = []; st.chainStart = null; render(); return; }
    if (st.sel.length) { st.sel = []; buildToolbar(); render(); return; }
    if (st.tab === "sketch" && st.tool !== "select") { st.tool = "select"; buildToolbar(); render(); }
  }
  function up(e, cancel) {
    if (!ptrs.has(e.pointerId)) return;
    const [x, y] = local(e);
    ptrs.delete(e.pointerId);
    if (G && G.type === "brush") { FS.ChemUI.brushPointer(chemCtx(), "up"); G = null; return; }
    if (G && G.type === "dimdrag") {
      ptrs.clear(); const h = G.h, mv = G.moved; G = null;
      if (cancel) { render(); return; }
      if (mv) { st.dimActive = null; autosave(); render(); } else dimEditSheet(h.r);
      return;
    }
    if (G && G.type === "draghandle") {
      ptrs.clear();
      if (G.moved) { FS.solveRelations(st.sk); changed(); toast("Handle moved · Reset handles in the spline's sheet"); }
      else { st.sel = [G.h.e]; render(); bcSheet(); }
      G = null; return;
    }
    if (G && G.type === "dragpt") {
      ptrs.clear();
      if (G.moved) { changed(); toast(G.dof === 0 ? "Fully defined" : G.dof != null ? `${G.dof} degree(s) of freedom left` : "Moved"); }
      else { const e = st.sk.byId(G.pt.e); st.sel = e ? [e] : []; render(); if (e) bcSheet(); }
      G = null; return;
    }
    if (G && G.type === "pan") {
      cv.style.cursor = "";
      if (!G.moved && G.button === 2 && !cancel) escapeAction();        // right-click = cancel / back
      if (!G.moved && G.button === 1 && !cancel) setHand(!st.hand);       // middle click toggles the hand (grab) tool
      if (st.hand) cv.style.cursor = "grab";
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
  cv.addEventListener("dblclick", () => { if (st.tab === "sketch" && st.tool === "spline" && st.pts.length) { finishSpline(false); return; } if (st.tab === "sketch" && st.tool === "line" && st.pts.length) { st.pts = []; st.chainStart = null; render(); toast("Line finished"); } });
  // stop the browser's synthesized "ghost" click from landing on a sheet that a tap just opened
  cv.addEventListener("touchend", (e) => { if (e.cancelable) e.preventDefault(); }, { passive: false });
  cv.addEventListener("touchstart", (e) => { if (e.cancelable) e.preventDefault(); }, { passive: false });
  cv.addEventListener("pointercancel", (e) => up(e, true));
  cv.addEventListener("pointerleave", (e) => {
    if (e.pointerType !== "mouse" && e.pointerType !== "pen") return;
    if (st.placing && st.placing.hover) st.placing = null;
    if (st.hover) st.hover = null; st.dimHover = null;
    $("coord").classList.add("hidden"); $("hint").classList.remove("hidden"); render();
  });
  cv.addEventListener("wheel", (e) => {
    e.preventDefault(); const [x, y] = local(e), wx = V.wx(x), wy = V.wy(y);
    const dy = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? V.H : 1);       // lines / pages -> pixels
    V.s *= Math.exp(-Math.max(-300, Math.min(300, dy)) * (e.ctrlKey ? 0.01 : 0.0018));  // any mouse wheel or trackpad
    V.s = Math.max(1e-6, Math.min(1e9, V.s));
    V.cx = wx - (x - V.W / 2) / V.s; V.cy = wy + (y - V.H / 2) / V.s; render();
  }, { passive: false });

  // nearest sketch point (end, centre) within r pixels
  function pickPoint(x, y, r) {
    let best = null, bd = r || 12;
    for (const e of st.sk.entities) for (const k of FS.pointKeys(e)) { const q = FS.pointOf(e, k), d = Math.hypot(V.sx(q[0]) - x, V.sy(q[1]) - y); if (d < bd) { bd = d; best = { e: e.id, k, d }; } }
    return best;
  }
  /* tangent handles of the selected splines: at P_i ± m_i L/3 (the Bézier control points) */
  function splineHandles(e) {
    const out = [], n = e.pts.length;
    if (e.eq) return out;
    for (let i = 0; i < n; i++) {
      const p = e.pts[i], m = e.tangent(i);
      if (e.closed || i < n - 1) { const L = e.chord(i); out.push({ e, i, side: 1, L, q: [p[0] + m[0] * L / 3, p[1] + m[1] * L / 3] }); }
      if (e.closed || i > 0) { const L = e.chord((i - 1 + n) % n); out.push({ e, i, side: -1, L, q: [p[0] - m[0] * L / 3, p[1] - m[1] * L / 3] }); }
    }
    return out;
  }
  function pickHandle(x, y, r) {
    let best = null, bd = r || 12;
    for (const e of st.sel) if (e.kind === "spline") for (const h of splineHandles(e)) { const d = Math.hypot(V.sx(h.q[0]) - x, V.sy(h.q[1]) - y); if (d < bd) { bd = d; best = Object.assign(h, { d }); } }
    return best;
  }
  // the dashed control polygon of a spline (through-point, handle, handle, through-point …)
  function drawCtrlPoly(e, col) {
    ctx.save(); ctx.strokeStyle = col; ctx.lineWidth = 1.2; ctx.setLineDash([4, 4]); ctx.beginPath();
    for (let j = 0; j < e.nseg(); j++) { const C = e.ctrl(j); ctx.moveTo(V.sx(C[0][0]), V.sy(C[0][1])); for (let k = 1; k < 4; k++) ctx.lineTo(V.sx(C[k][0]), V.sy(C[k][1])); }
    ctx.stroke(); ctx.restore();
  }
  function drawSplineEdit() {
    for (const e of st.sel) {
      if (e.kind !== "spline") continue;
      if (!e.eq) drawCtrlPoly(e, "rgba(30,136,229,.6)");
      ctx.save();
      for (const h of splineHandles(e)) {
        const p = e.pts[h.i], X = V.sx(h.q[0]), Y = V.sy(h.q[1]);
        ctx.strokeStyle = "#1e88e5"; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(V.sx(p[0]), V.sy(p[1])); ctx.lineTo(X, Y); ctx.stroke();
        ctx.fillStyle = e.tans[h.i] ? "#1e88e5" : "#fff"; ctx.fillRect(X - 4.5, Y - 4.5, 9, 9); ctx.strokeRect(X - 4.5, Y - 4.5, 9, 9);
      }
      const shown = e.eq ? (e.closed ? [] : [e.pts[0], e.pts[e.pts.length - 1]]) : e.pts;
      for (const p of shown) { ctx.fillStyle = "#fff"; ctx.strokeStyle = "#0d47a1"; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(V.sx(p[0]), V.sy(p[1]), 5, 0, 7); ctx.fill(); ctx.stroke(); }
      ctx.restore();
    }
  }
  function tap(x, y, add) {
    if (st.tab === "sketch" && (st.tool === "extend" || st.tool === "split")) {
      snapshot();
      try {
        const r = st.tool === "extend" ? FS.extendAt(st.sk, V.wx(x), V.wy(y), 24 / V.s) : FS.splitAt(st.sk, V.wx(x), V.wy(y), 24 / V.s);
        if (!r) { st.undo.pop(); return toast("Tap closer to an edge", true); }
        st.sk.rel = (st.sk.rel || []).filter((q) => FS.relationEntities(q).every((id) => st.sk.byId(id)));
        changed(); toast(st.tool === "extend" ? `Extended by ${fU(r.by, "length")}` : "Split into two edges");
      } catch (err) { st.undo.pop(); toast(err.message, true); }
      return;
    }
    if (st.tab === "sketch" && st.tool === "trim") {
      snapshot(); const r = FS.trimAt(st.sk, V.wx(x), V.wy(y), 24 / V.s);
      if (!r) { st.undo.pop(); toast("Tap closer to an edge", true); return; }
      st.sk.rel = (st.sk.rel || []).filter((q) => FS.relationEntities(q).every((id) => st.sk.byId(id)));
      changed(); toast("Trimmed"); return;
    }
    if (st.tab === "sketch" && (st.tool === "relate" || st.tool === "dim")) {
      const pp = pickPoint(x, y, 12), e = pp ? null : pick(x, y);
      const item = pp ? { pt: { e: pp.e, k: pp.k } } : e ? { e: e.id } : null;
      if (!item) { st.relSel = []; closeSheet(); render(); return; }
      st.relSel = (st.relSel || []).concat([item]).slice(-2);
      render(); if (st.tool === "relate") relationSheet(); else dimensionSheet(); return;
    }
    if (st.tab === "sketch" && st.tool === "select" && st.multi) {
      const e = pick(x, y); if (e) { st.sel = st.sel.includes(e) ? st.sel.filter((q) => q !== e) : st.sel.concat([e]); buildToolbar(); render(); } return;
    }
    const area = () => { try { const R = FS.regions(st.sk), f = R.face(V.wx(x), V.wy(y)); return f; } catch (err) { return -1; } };
    // inside an area, a tap must be close to an edge to pick the edge (thin areas on small screens)
    const pickE = () => { const e = pick(x, y); return e && !pick(x, y, 12) && area() >= 0 ? null : e; };
    if (st.tab === "sketch" && st.tool === "select") {
      const e = pickE();
      if (add && e) { st.sel = st.sel.includes(e) ? st.sel.filter((q) => q !== e) : st.sel.concat([e]); buildToolbar(); render(); return; }
      st.sel = e ? [e] : []; st.selFace = null; render();
      if (e) bcSheet(); else { const f = area(); if (f >= 0) regionSheet(f); else closeSheet(); }
    } else if (st.tab === "bc") {
      const e = pickE();
      if (!e && !st.multi && !add) { const f = area(); if (f >= 0) { st.sel = []; buildToolbar(); regionSheet(f); return; } }
      if (e) st.selFace = null;
      if (!e) { if (!st.multi && !add) { st.sel = []; closeSheet(); } }
      else if (st.multi || add) { if (add) st.multi = true; st.sel = st.sel.includes(e) ? st.sel.filter((q) => q !== e) : st.sel.concat([e]); }
      else { st.sel = [e]; bcSheet(); }
      buildToolbar(); render();
    } else if (st.tab === "results" && st.solver && st.edgePick) {
      const e = pick(x, y); if (!e) return toast("Tap on an edge", true);
      st.edgePick = false; st.edgeSel = e; buildToolbar(); render(); edgePlotSheet(e);
    } else if (st.tab === "results" && st.solver && st.placeLabel) {
      const wx = V.wx(x), wy = V.wy(y);
      if (!st.solver.locate(wx, wy)) return toast("Tap inside the model", true);
      st.placeLabel = false; snapshot();
      (st.sk.labels = st.sk.labels || []).push({ p: [wx, wy], text: "", value: true });
      autosave(); buildToolbar(); render(); labelsSheet(st.sk.labels.length - 1);
    } else if (st.tab === "results" && st.solver) {
      const wx = V.wx(x), wy = V.wy(y), s = st.solver;
      if (!s.locate(wx, wy)) { st.probe = null; $("probe").classList.add("hidden"); render(); return; }
      st.probe = [wx, wy];
      let t = `x ${fU(wx, "length")}  y ${fU(wy, "length")}`;
      const fi = st.sk._reg ? st.sk._reg.face(wx, wy) : -1, fc = fi >= 0 ? st.sk._reg.faces[fi] : null;
      if (fc) t += `\n${fc.mat.name}`;
      if (s.flow) { const u = s.evaluate(wx, wy, "u"), v = s.evaluate(wx, wy, "v"), p = s.evaluate(wx, wy, "p"); t += `\nu  ${fU(u, "velocity")}\nv  ${fU(v, "velocity")}\n|u| ${fU(Math.hypot(u, v), "velocity")}` + (isFinite(p) ? `\np  ${fU(p, "pressure")}` : ""); }
      if (s.heat) t += `\nT  ${fU(s.evaluate(wx, wy, "T"), "temperature")}`;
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

  // while the probe box is open it replaces the hint line (they would otherwise compete for space)
  new MutationObserver(() => stage.classList.toggle("probing", !$("probe").classList.contains("hidden"))).observe($("probe"), { attributes: true, attributeFilter: ["class"] });
  $("btnChainDone").onclick = () => { if (st.tool === "spline") return finishSpline(false); st.pts = []; st.chainStart = null; render(); };
  $("btnChainClose").onclick = () => { if (st.tool === "spline") return finishSpline(true); if (st.chainStart && st.pts.length) addPoint(st.chainStart); };
  $("btnArcDir").onclick = () => { st.arcCCW = !st.arcCCW; render(); };
  $("btnFit").onclick = fit;
  $("btnUndo").onclick = undo;
  $("btnLamp").onclick = () => { if (st.defState && st.defState.state === "conflict") return toast("Some relations or dimensions conflict: open Define → Display / delete relations", true, 4000); fullyDefineSheet(); };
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
    const nh = st.nextHL; st.nextHL = null; st.hlHover = null;
    st.selFace = st.nextFace != null ? st.nextFace : null; st.nextFace = null;          // area menus highlight their area
    if (mount) mount($("sheetBody"));
    { const dv = $("sheetBody").querySelector("#devOn"); if (dv && !dv.onchange) bindDevSection($("sheetBody"), physicsSheet); }   // the Physics menus' mesh section
    bindSliders($("sheetBody"));
    bindHLRows($("sheetBody"));
    setHL(nh ? nh.a : [], nh ? nh.b : []);
    if (st.selFace != null) { document.body.classList.add("hl-on"); const fi = st.selFace; requestAnimationFrame(() => revealFace(fi)); setTimeout(() => revealFace(fi), 260); }
  }
  function closeSheet() {
    if (st.eqPreview) { st.eqPreview = null; render(); }
    $("sheet").classList.add("hidden"); $("scrim").classList.add("hidden"); document.body.classList.remove("side-open");
    const b = st.viewBeforeHL, a = st.viewAfterHL; st.viewBeforeHL = st.viewAfterHL = null;
    if (b && a && V.cx === a.cx && V.cy === a.cy && V.s === a.s) { V.cx = b.cx; V.cy = b.cy; V.s = b.s; st.raster = null; }   // back to your view, unless you moved it
    const hadFace = st.selFace != null; st.selFace = null;
    if ((st.hl && st.hl.length) || (st.hl2 && st.hl2.length) || st.hlHover || hadFace) setHL([], []); else if (b) render();
  }
  /* ---- highlighting: every menu that is about edges shows them on the drawing (lime green; a partner in pink) */
  const entsOf = (ids) => ids.map((id) => st.sk.byId(+id)).filter(Boolean);
  function setHL(a, b) {
    st.hl = (a || []).filter(Boolean); st.hl2 = (b || []).filter(Boolean);
    document.body.classList.toggle("hl-on", st.hl.length + st.hl2.length > 0 || !!(st.hlHover && st.hlHover.length));
    render();
    if (st.hl.length || st.hl2.length) { const es = st.hl.concat(st.hl2); requestAnimationFrame(() => revealHL(es)); setTimeout(() => revealHL(es), 260); }   // again after the sheet's slide-in
  }
  // rows that name edges (data-hl="id,id"): pressing or hovering a row highlights its edges
  function bindHLRows(root) {
    root.querySelectorAll("[data-hl]").forEach((el) => {
      el.classList.add("hlrow");
      const on = () => { const es = entsOf(el.dataset.hl.split(",").filter(Boolean)); st.hlHover = es; root.querySelectorAll(".hlrow.on").forEach((x) => x.classList.remove("on")); el.classList.add("on"); document.body.classList.add("hl-on"); render(); revealHL(es); };
      const off = () => { if (st.hlHover) { st.hlHover = null; el.classList.remove("on"); document.body.classList.toggle("hl-on", (st.hl || []).length + (st.hl2 || []).length > 0); render(); } };
      el.addEventListener("pointerenter", (e) => { if (e.pointerType === "mouse" || e.pointerType === "pen") on(); });
      el.addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse" || e.pointerType === "pen") off(); });
      el.addEventListener("pointerdown", on); el.addEventListener("focus", on);
    });
  }
  // keep highlighted edges in view: pan (and if needed zoom out) so they are not hidden behind a bottom sheet
  function revealFace(fi) { let R = null; try { R = FS.regions(st.sk); } catch (e) { return; } const f = R && R.faces[fi]; if (f) revealPts(f.outer.concat(...f.holes)); }
  function revealHL(ents) {
    if (!ents || !ents.length) return;
    const pts = []; for (const e of ents) for (let k = 0; k <= 16; k++) pts.push(e.point(k / 16));
    revealPts(pts);
  }
  function revealPts(pts) {
    if (!pts || !pts.length || $("sheet").classList.contains("hidden")) return;
    const cv = $("cv").getBoundingClientRect(), sh = $("sheet").getBoundingClientRect();
    const bottomSheet = sh.left <= cv.left + 10 && sh.top > cv.top + 40;
    const visTop = cv.top + 44, visBot = bottomSheet ? Math.min(cv.bottom, sh.top) - 16 : cv.bottom - 16, visL = cv.left + 16, visR = (bottomSheet ? cv.right : Math.min(cv.right, sh.left)) - 16;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const p of pts) { const X = cv.left + V.sx(p[0]), Y = cv.top + V.sy(p[1]); x0 = Math.min(x0, X); x1 = Math.max(x1, X); y0 = Math.min(y0, Y); y1 = Math.max(y1, Y); }
    if (x0 >= visL && x1 <= visR && y0 >= visTop && y1 <= visBot) return;
    if (visBot - visTop < 40 || visR - visL < 40) return;
    if (!st.viewBeforeHL) st.viewBeforeHL = { cx: V.cx, cy: V.cy, s: V.s };          // restored when the sheet closes
    const k = Math.min(1, 0.9 * (visBot - visTop) / Math.max(y1 - y0, 1), 0.9 * (visR - visL) / Math.max(x1 - x0, 1));
    const wc = [V.wx((x0 + x1) / 2 - cv.left), V.wy((y0 + y1) / 2 - cv.top)];
    V.s *= k;
    const tx = (visL + visR) / 2 - cv.left, ty = (visTop + visBot) / 2 - cv.top;
    V.cx += wc[0] - V.wx(tx); V.cy += wc[1] - V.wy(ty);
    st.viewAfterHL = { cx: V.cx, cy: V.cy, s: V.s };
    st.raster = null; render();
  }
  /* ---- the Selection menu: which edges are selected */
  function selectionSheet() {
    const es = st.sel.slice();
    let tot = 0; for (const e of es) tot += e.length();
    const rows = es.map((e) => `<button data-hl="${e.id}" data-sid="${e.id}"><span class="swatch" style="background:${FS.FLOW_COLOR[e.bc.flow]}"></span><span><b>#${e.id}</b> ${e.kind} · ${fU(e.length(), "length")}<br><small>${describeEnt(e)}</small><br><small>${e.bc.flow}${e.bc.heat !== "insulated" ? " · " + e.bc.heat : ""}</small></span><span class="chip xbtn" data-unsel="${e.id}">Deselect</span></button>`).join("");
    st.nextHL = { a: es };
    openSheet(`<h2>Selection</h2><div class="sub">${es.length ? `${es.length} edge${es.length > 1 ? "s" : ""} selected (highlighted in lime green), total length ${fU(tot, "length")}. Tap a row to show that edge alone.` : "Nothing is selected. Tap edges in the Sketch or Setup tab (Multi-select adds more)."}</div>
      <div class="list">${rows}</div>
      <div class="btnrow grid2">${es.length && st.tab === "bc" ? '<button class="btn primary" id="bEditSel">Edit BCs</button>' : ""}${es.length && st.tab === "sketch" ? '<button class="btn" id="bModSel">Modify…</button>' : ""}<button class="btn" id="bAllSel">Select all</button>${es.length ? '<button class="btn" id="bNoSel">Clear</button>' : ""}<button class="btn" id="bOkSel">Done</button></div>`, (root) => {
      root.querySelectorAll("[data-unsel]").forEach((b) => b.onclick = (ev) => { ev.stopPropagation(); st.sel = st.sel.filter((e) => e.id !== +b.dataset.unsel); buildToolbar(); selectionSheet(); });
      root.querySelectorAll("[data-sid]").forEach((b) => b.onclick = () => { setHL(entsOf([b.dataset.sid]), []); });
      const g = (id) => root.querySelector("#" + id);
      if (g("bEditSel")) g("bEditSel").onclick = bcSheet;
      if (g("bModSel")) g("bModSel").onclick = modifySheet;
      g("bAllSel").onclick = () => { st.sel = st.sk.entities.filter((e) => !(st.internal && st.internal.has(e.id) && st.tab === "bc")); st.multi = true; buildToolbar(); selectionSheet(); };
      if (g("bNoSel")) g("bNoSel").onclick = () => { st.sel = []; buildToolbar(); selectionSheet(); };
      g("bOkSel").onclick = closeSheet;
    });
  }
  $("selPill").onclick = () => selectionSheet();
  $("scrim").onclick = () => { closeSheet(); };
  const num = (v) => { const x = parseFloat(String(v).replace(",", ".")); return isFinite(x) ? x : null; };
  const fmtIn = (v) => (v === "" || v == null || !isFinite(+v)) ? "" : String(+(+v).toPrecision(8));
  const inp = (id, label, val, help) => `<div class="field"><label for="${id}">${label}</label><input id="${id}" type="number" step="any" inputmode="decimal" value="${fmtIn(val)}">${help ? `<small>${help}</small>` : ""}</div>`;
  // input in display units: label carries the unit, the value is converted from SI; numU converts back
  const inpU = (id, label, si, q, help) => inp(id, `${label} ${U.label(q)}`.trim(), (si === "" || si == null || !isFinite(+si)) ? "" : U.toDisp(+si, q), help);
  const numU = (v, q) => { const x = num(v); return x == null ? null : U.fromDisp(x, q); };
  /* numeric slider: a number field (the value, in units) + a range bar between two editable limits.
     Limits are remembered per field on the device (in SI). The number field keeps its id, so the sheet's
     own change handler commits the value; the bar moves the field and fires "change" when released. */
  const LIMS = () => LS.get("fsm.lims", {});
  /* ---- phone mesh limit: the phone model (detected, or picked from the table) sets the largest mesh (FS.DEVICES in devices.js) */
  const IS_ANDROID = /Android/i.test(navigator.userAgent || "");
  let devDetected = null, devModel = "";
  (function detectDevice() {
    devModel = FS.uaModel(navigator.userAgent); devDetected = FS.matchDevice(devModel);
    try { if (navigator.userAgentData && navigator.userAgentData.getHighEntropyValues) navigator.userAgentData.getHighEntropyValues(["model"]).then((v) => { if (v && v.model && !devDetected) { devModel = v.model; devDetected = FS.matchDevice(v.model); } }).catch(() => { }); } catch (e) { }
  })();
  function devState() { const s = LS.get("fsm.dev", null) || {}; return { on: s.on != null ? !!s.on : IS_ANDROID, id: s.id || null }; }
  function devSet(patch) { LS.set("fsm.dev", Object.assign(devState(), patch)); }
  function devCurrent() { const s = devState(); return (s.id && FS.deviceById(s.id)) || devDetected || FS.genericDevice(navigator.deviceMemory || 4); }
  function devLimit() { const s = devState(); if (!s.on) return null; const d = devCurrent(); return { d, max: d.cells }; }
  /* smallest global element size h whose estimated mesh fits the limit (two secant steps on N ~ 1/h^2) */
  function devHFloor() {
    const L = devLimit(); if (!L || !st.sk || !st.sk.entities.length) return null;
    try {
      FS.ensureModel(st.sk); let h = st.sk.physics.h;
      for (let k = 0; k < 3; k++) { const n = FS.estimateElements(st.sk, h); if (!(n > 0)) return null; const hn = h * Math.sqrt(n / L.max); if (Math.abs(hn - h) < 0.02 * h) { h = hn; break; } h = hn; }
      return isFinite(h) && h > 0 ? h : null;
    } catch (e) { return null; }
  }
  /* the phone section of the mesh-size menus: toggle, current phone, searchable table */
  function devSection(open) {
    const s = devState(), cur = devCurrent(), L = devLimit(), hf = L ? devHFloor() : null, c = FS.deviceCells(cur);
    const how = s.id ? "chosen from the table" : devDetected ? `detected (${devModel})` : `not recognised${devModel ? ` (${devModel})` : ""}: generic row from the reported memory`;
    const rows = FS.DEVICES.map((d) => `<tr data-dev="${d.id}" class="${d.id === cur.id ? "on" : ""}" data-q="${(d.brand + " " + d.name + " " + d.chip + " " + d.codes.join(" ")).toLowerCase()}"><td><span class="brand">${d.brand}</span>${d.name}</td><td>${d.chip}</td><td class="num">${d.ram} GB</td><td class="num">${d.cells.toLocaleString()}</td></tr>`).join("");
    return `<h3>Phone mesh limit</h3>
      <label class="switch">Limit mesh to my phone<input type="checkbox" id="devOn" ${s.on ? "checked" : ""}></label>
      <div class="sub">Phone: <b>${cur.brand === "Other" ? "" : cur.brand + " "}${cur.name}</b> — ${how}. Up to <b>${cur.cells.toLocaleString()}</b> elements (set by ${c.by === "time" ? "solve time" : "memory"}).${L ? (hf ? ` Smallest global element size here ≈ <b>${fU(hf, "length", 3)}</b>; the size sliders stop there and a mesh that comes out larger is coarsened automatically.` : " A mesh that comes out larger is coarsened automatically.") : " <b>Off:</b> no limit (big meshes may be slow or run out of memory)."}</div>
      <details id="devDet" ${open ? "open" : ""}><summary>Phone model table (${FS.DEVICES.length} models) — tap a row to choose</summary>
      <div class="row"><input id="devQ" type="search" placeholder="Search: S24, Pixel 8, Tab S8, OnePlus…" style="flex:1"></div>
      <div class="btnrow" style="margin-top:4px"><button class="btn" id="devAuto"${s.id ? "" : " disabled"}>Use detected phone${devDetected ? ` (${devDetected.name})` : ""}</button></div>
      <div class="devbox"><table class="dev"><thead><tr><th>Model</th><th>Chip</th><th>RAM</th><th>Max elements</th></tr></thead><tbody>${rows}</tbody></table></div>
      <div class="sub">Max elements: a normal steady flow + heat solve finishes in about 5 minutes on that phone and fits in the memory the app may use. Transient and turbulent (airfoil RANS) solves take much longer on the same mesh.</div></details>`;
  }
  function bindDevSection(root, reopen0) {
    const on = root.querySelector("#devOn"); if (!on) return;
    const reopen = () => { const y = $("sheet").scrollTop; reopen0(); $("sheet").scrollTop = y; };   // keep the menu where it was
    on.onchange = () => { devSet({ on: on.checked }); reopen(); };
    const q = root.querySelector("#devQ");
    if (q) q.oninput = () => { const t = q.value.trim().toLowerCase(); root.querySelectorAll("tr[data-dev]").forEach((r) => { r.style.display = !t || t.split(/\s+/).every((w) => r.dataset.q.includes(w)) ? "" : "none"; }); };
    root.querySelectorAll("tr[data-dev]").forEach((r) => r.onclick = () => { devSet({ id: r.dataset.dev, on: true }); const d = FS.deviceById(r.dataset.dev); toast(`${d.name}: up to ${d.cells.toLocaleString()} elements`); reopen(); });
    const au = root.querySelector("#devAuto"); if (au) au.onclick = () => { devSet({ id: null }); reopen(); };
    const sel = root.querySelector("tr.on"); const box = root.querySelector(".devbox");
    if (sel && box) requestAnimationFrame(() => { box.scrollTop = Math.max(0, sel.offsetTop - 60); });
  }
  function phoneSheet() {
    openSheet(`<h2>Phone & mesh size limit</h2><div class="sub">The phone model sets the largest mesh this app builds, so solves stay quick and never run out of memory. The element-size sliders in the Mesh and Physics menus follow the limit.</div>${devSection(true)}
      <div class="btnrow"><button class="btn primary" id="pOk">Done</button></div>`, (root) => { bindDevSection(root, phoneSheet); root.querySelector("#pOk").onclick = () => settingsSheet(); });
  }
  function sliderU(id, label, si, q, lo, hi, help, log) {
    const L = LIMS()[id] || {}; let a = L.lo != null ? L.lo : lo; const b = L.hi != null ? L.hi : hi;
    // element-size sliders: the phone limit sets the lower end
    const floor = (id === "h" || id === "mh") && q === "length" ? devHFloor() : null;
    if (floor && a < floor) a = Math.min(floor, 0.999 * b);
    const d = (v) => q === "count" ? v : U.toDisp(v, q), lg = log && a > 0 && b > 0;
    const pos = (v) => { if (!(isFinite(v) && isFinite(a) && isFinite(b))) return 0; const t = lg ? (Math.log(v) - Math.log(a)) / (Math.log(b) - Math.log(a)) : (v - a) / (b - a); return Math.max(0, Math.min(1000, Math.round(1000 * t))); };
    const field = q === "count" ? inp(id, label, si, help) : inpU(id, label, si, q, help);
    return `<div class="slider" data-sl="${id}" data-q="${q}" data-lo="${a}" data-hi="${b}" data-log="${lg ? 1 : 0}"${floor ? ` data-floor="${a}"` : ""}>${field}
      <div class="sl-row"><input class="lim" id="${id}_lo" type="number" step="any" inputmode="decimal" value="${fmtIn(d(a))}" aria-label="lower limit"><input type="range" id="${id}_r" min="0" max="1000" step="1" value="${pos(+si)}" aria-label="${label}"><input class="lim" id="${id}_hi" type="number" step="any" inputmode="decimal" value="${fmtIn(d(b))}" aria-label="upper limit"></div></div>`;
  }
  function bindSliders(root) {
    root.querySelectorAll("[data-sl]").forEach((box) => {
      const id = box.dataset.sl, q = box.dataset.q, f = box.querySelector("#" + id), r = box.querySelector("#" + id + "_r");
      const lo = box.querySelector("#" + id + "_lo"), hi = box.querySelector("#" + id + "_hi");
      const toSI = (v) => q === "count" ? v : U.fromDisp(v, q), toD = (v) => q === "count" ? v : U.toDisp(v, q);
      const lims = () => [+box.dataset.lo, +box.dataset.hi], lg = box.dataset.log === "1";
      const val = (t) => { const [a, b] = lims(); return lg ? Math.exp(Math.log(a) + t * (Math.log(b) - Math.log(a))) : a + t * (b - a); };
      const place = () => { const v = numU(f.value, q === "count" ? "ratio" : q), [a, b] = lims(); if (v == null) return; const t = lg ? (Math.log(v) - Math.log(a)) / (Math.log(b) - Math.log(a)) : (v - a) / (b - a); r.value = Math.max(0, Math.min(1000, Math.round(1000 * t))); };
      r.oninput = () => { f.value = fmtIn(+toD(val(r.value / 1000)).toPrecision(4)); f.dispatchEvent(new Event("live")); };
      r.onchange = () => { r.oninput(); f.dispatchEvent(new Event("change")); };
      f.addEventListener("change", place);
      const setLim = () => {
        const a = toSI(num(lo.value)), b = toSI(num(hi.value));
        if (!(isFinite(a) && isFinite(b) && b > a) || (lg && !(a > 0))) { toast("Limits: lower < upper" + (lg ? ", both > 0" : ""), true); lo.value = fmtIn(toD(lims()[0])); hi.value = fmtIn(toD(lims()[1])); return; }
        box.dataset.lo = a; box.dataset.hi = b; const all = LIMS(); all[id] = { lo: a, hi: b }; LS.set("fsm.lims", all); place();
      };
      lo.onchange = setLim; hi.onchange = setLim;
      if (box.dataset.floor) {
        const fl = +box.dataset.floor, dv = devCurrent();
        box.addEventListener("change", (ev) => {
          if (ev.target === f) { const v = numU(f.value, q); if (v != null && v < fl * 0.999) { f.value = fmtIn(+toD(fl).toPrecision(4)); toast(`${dv.name} limit: smallest element size ${fU(fl, "length", 3)} (turn the phone limit off in Settings for finer meshes)`, false, 3500); } }
          else if (ev.target === lo) { const v = toSI(num(lo.value)); if (isFinite(v) && v < fl * 0.999) lo.value = fmtIn(toD(fl)); }
        }, true);
      }
    });
  }
  const D2R = Math.PI / 180, R2D = 180 / Math.PI;
  const chipRow = (grp, opts, cur) => `<div class="chips">${opts.map(([k, lab]) => `<button class="chip ${k === cur ? "on" : ""}" data-${grp}="${k}">${lab}</button>`).join("")}</div>`;

  function bcSheet() {
    const es = st.sel; if (!es.length) return;
    const e = es[0], bc = e.bc;
    st.nextHL = { a: es, b: bc.flow === "periodic" && bc.per && bc.per.with != null ? entsOf([bc.per.with]) : [] };
    const chips = (list, cur, grp, names) => `<div class="chips">${list.map((k) => `<button class="chip ${k === cur ? "on" : ""}" data-${grp}="${k}">${names[k]}</button>`).join("")}</div>`;
    const FN = { wall: "Wall", moving: "Moving wall", rotating: "Rotating wall", inlet: "Velocity inlet", flowrate: "Flow-rate inlet", pressure: "Pressure in/out", outlet: "Outlet", slip: "Symmetry / slip", periodic: "Periodic" };
    const HN = { insulated: "Insulated", temperature: "Temperature", flux: "Heat flux", convection: "Convection", radiation: "Radiation", convrad: "Conv. + radiation" };
    let flowIn = "";
    const polar = st.vecMode === "polar";
    if (bc.flow === "moving") {
      const ux = +bc.flowVal[0] || 0, uy = +bc.flowVal[1] || 0;
      flowIn = `<div class="sub" style="margin-top:8px">Wall velocity vector</div>${chipRow("vmode", [["xy", "Components Ux, Uy"], ["polar", "Magnitude & direction"]], polar ? "polar" : "xy")}` +
        (polar ? `<div class="row">${inpU("vm", "Speed |U|", Math.hypot(ux, uy), "velocity")}${inpU("va", "Direction θ", Math.atan2(uy, ux) * R2D, "angle", "from +x, counter-clockwise")}</div>`
          : `<div class="row">${inpU("fv0", "Ux", ux, "velocity")}${inpU("fv1", "Uy", uy, "velocity")}</div>`);
    }
    if (bc.flow === "inlet") {
      const ang = bc.flowVal[2], hasAng = ang !== undefined && ang !== null && ang !== "" && isFinite(+ang);
      const pr = Math.round(+bc.flowVal[1] || 0);
      flowIn = `<div class="chips"><button class="chip ${pr === 0 ? "on" : ""}" data-prof="0">Uniform</button><button class="chip ${pr === 1 ? "on" : ""}" data-prof="1">Parabolic</button><button class="chip ${pr === 2 ? "on" : ""}" data-prof="2">Expression</button></div>` +
        (pr === 2 ? `<div class="field" style="margin-top:8px"><label for="fx">Speed u_n(x, y, s) in m/s (SI: x, y in m; s = 0…1 along the edge)</label><input id="fx" type="text" value="${(bc.expr || "").replace(/"/g, "&quot;")}" placeholder="e.g. 0.3*4*s*(1-s)" spellcheck="false" autocapitalize="off"></div>`
          : sliderU("fv0", "Speed U (into domain)", bc.flowVal[0], "velocity", 0, U.nd() ? 10 : 5, (pr === 1 ? "peak of parabola" : "uniform"))) +
        `<div class="sub" style="margin-top:8px">Inflow direction</div>${chipRow("idir", [["n", "Normal to edge"], ["a", "At angle θ"]], hasAng ? "a" : "n")}` +
        (hasAng ? `<div class="row">${inpU("ia", "Direction θ", ang, "angle", "from +x, counter-clockwise")}</div>` : "");
    }
    if (bc.flow === "rotating") flowIn = sliderU("fv0", "Angular velocity ω (counter-clockwise +)", bc.flowVal[0], "angvel", -1e3, 1e3) +
      (e.kind === "line" || e.kind === "spline" ? `<div class="row">${inpU("fv1", "Centre x", bc.flowVal[1] || 0, "length")}${inpU("fv2", "Centre y", bc.flowVal[2] || 0, "length")}</div>` : `<div class="sub">Rotates about its centre ${pt2(e.c)}.</div>`);
    if (bc.flow === "flowrate") flowIn = sliderU("fv0", "Flow rate Q (per unit depth)", bc.flowVal[0], "flowline", 0, U.nd() ? 10 : 0.01) + `<div class="chips"><button class="chip ${+bc.flowVal[1] !== 1 ? "on" : ""}" data-prof="0">Uniform</button><button class="chip ${+bc.flowVal[1] === 1 ? "on" : ""}" data-prof="1">Parabolic</button></div>`;
    if (bc.flow === "pressure") flowIn = sliderU("fv0", "Pressure p₀ (gauge)", bc.flowVal[0], "pressure", U.nd() ? -10 : -1e4, U.nd() ? 10 : 1e4, "flow goes from high to low pressure");
    if (bc.flow === "periodic") {
      const per = bc.per || {}, others = st.sk.entities.filter((x) => x !== e);
      flowIn = per.partner ? `<div class="sub">Partner of edge #${per.with} (set the pressure jump there).</div>` :
        `<div class="field"><label for="pw">Partner edge (same length, parallel)</label><select id="pw"><option value="">— choose —</option>${others.map((x) => `<option value="${x.id}" ${+per.with === x.id ? "selected" : ""}>#${x.id} ${describeEnt(x)}</option>`).join("")}</select></div>` +
        sliderU("pdp", "Pressure drop Δp from this edge to its partner", per.dp || 0, "pressure", U.nd() ? -10 : -1e4, U.nd() ? 10 : 1e4, "drives a periodic flow; 0 = none");
    }
    const fdesc = { wall: "No-slip: u = 0", moving: "Wall moving with (Ux, Uy)", rotating: "u = ω × (x − c): a spinning cylinder, shaft or belt", inlet: "Velocity −U·f(s)·n into the domain", flowrate: "Volume flow per unit depth; the speed follows from the edge length", pressure: "Traction −p₀ n: pressure inlet or outlet (gauge)", outlet: "Do-nothing outflow: μ∂u/∂n − p n = 0", slip: "Symmetry plane: u·n = 0, no shear", periodic: "u, v, T repeat on the partner edge (translational periodicity); the partner is highlighted dashed pink" }[bc.flow];
    let heatIn = "";
    if (bc.heat === "temperature") heatIn = chipRow("tmode", [["val", "Value"], ["expr", "Expression"]], bc.texpr ? "expr" : "val") + (bc.texpr != null ? `<div class="field" style="margin-top:8px"><label for="tx">T(x, y, s) in K (SI: x, y in m; s = 0…1 along the edge)</label><input id="tx" type="text" value="${(bc.texpr || "").replace(/"/g, "&quot;")}" placeholder="e.g. 300 + 50*s" spellcheck="false" autocapitalize="off"></div>` : sliderU("hv0", "Temperature T", bc.heatVal[0], "temperature", U.nd() ? 0 : 250, U.nd() ? 1 : 450));
    if (bc.heat === "flux") heatIn = sliderU("hv0", "Heat flux into the domain q″", bc.heatVal[0], "heatflux", U.nd() ? -10 : -1e5, U.nd() ? 10 : 1e5);
    if (bc.heat === "convection" && bc.hcorr) heatIn = `<div class="sub"><b>Natural convection between vertical fins</b> (Bar-Cohen &amp; Rohsenow): h follows the gap S = <code>${escA(bc.hcorr.S)}</code>${bc.hcorr.Sv ? " = " + fU(bc.hcorr.Sv, "length", 3) : ""}, the fin length L = <code>${escA(bc.hcorr.L)}</code>${bc.hcorr.Lv ? " = " + fU(bc.hcorr.Lv, "length", 3) : ""} and the surface temperature, and is updated during the solve${bc.hcorr.h ? `; last solve: h = <b>${fU(bc.hcorr.h, "htc", 3)}</b>` : ""}.${bc.hcorr.err ? ` <b style="color:var(--bad)">${escA(bc.hcorr.err)}</b>` : ""}</div>
      <div class="row">${inpU("hv1", "T∞", bc.heatVal[1], "temperature")}</div><button class="btn block" id="bFixH" style="margin-top:8px">Use a fixed h instead</button>`;
    else if (bc.heat === "convection") heatIn = `<div class="row">${inpU("hv0", "h", bc.heatVal[0], "htc")}${inpU("hv1", "T∞", bc.heatVal[1], "temperature")}</div>${bc.corr ? `<div class="sub">From ${bc.corr.name}: Nu = ${fU(bc.corr.Nu, "ratio", 4)}</div>` : ""}<button class="btn block" id="bCorr" style="margin-top:8px">h from a correlation…</button>`;
    if (bc.heat === "radiation") heatIn = `<div class="row">${inpU("hv0", "Emissivity ε", bc.heatVal[0], "ratio", "0…1, grey surface")}${inpU("hv1", "Surroundings T_sur", bc.heatVal[1], "temperature")}</div><div class="sub">q″ = εσ(T⁴ − T_sur⁴) leaves the surface (absolute temperatures).</div>`;
    if (bc.heat === "convrad") heatIn = `<div class="row">${inpU("hv0", "h", bc.heatVal[0], "htc")}${inpU("hv1", "T∞ = T_sur", bc.heatVal[1], "temperature")}${inpU("hv2", "Emissivity ε", bc.heatVal[2] == null ? 0.9 : bc.heatVal[2], "ratio")}</div>`;
    const pq = (i) => /°$/.test(e.paramNames()[i]) ? "angle" : "length";
    const spBtns = es.length === 1 && e.kind === "spline" ? (e.eq ? `<div class="btnrow"><button class="btn primary" id="bEq"><i style="font-family:Georgia, serif">f(x)</i> · Edit equation…</button></div>`
      : `<div class="sub">Drag the round points and the square handles (filled = set by you). Points can be dimensioned or fixed (Define).</div><div class="btnrow"><button class="btn" id="bSpClose">${e.closed ? "Open the loop" : "Close the loop"}</button><button class="btn" id="bSpReset">Reset handles</button></div>`) : "";
    const geom = es.length === 1 && e.kind === "spline" && !e.eq && e.pts.length > 24 ? `<h3>Spline</h3>${spBtns}` : es.length === 1 ? `<h3>Geometry (exact values)</h3>${spBtns}<div class="row" style="flex-wrap:wrap">${e.params().map((v, i) => `<div style="flex:1 1 30%">${inpU("g" + i, e.paramNames()[i].replace("°", ""), v, pq(i))}</div>`).join("")}</div><button class="btn block" id="bGeom">Apply geometry</button>` : "";
    // pieces of this edge that lie between two areas (interfaces) instead of on the outer boundary
    let R = null; try { R = FS.regions(st.sk); } catch (err) { }
    const pcs = R ? R.pieces.filter((q) => es.includes(q.e)) : [];
    const roles = new Set(pcs.map((q) => q.role)), onlyInternal = pcs.length && !roles.has("boundary");
    const ffAny = pcs.some((q) => q.role === "ff" || q.role === "same" || (q.role === "ff"));
    const fluidPair = pcs.some((q) => q.role === "ff") || (pcs.some((q) => q.role === "same") && st.sk.ifaces[e.id]);
    const RN = { fs: "solid | fluid: no-slip wall, heat conducts across", ss: "solid | solid: perfect thermal contact", same: "same fluid on both sides: an open line (flow crosses it)", ff: "two fluid areas" };
    const ifc = st.sk.ifaces[e.id] || null;
    const ifaceHtml = isChem() ? (pcs.some((q) => q.role !== "boundary") ? '<h3>Between two areas</h3><div class="sub">Open for chemistry: species diffuse across. (A solid area beside it acts as a wall.)</div>' : "") : pcs.some((q) => q.role !== "boundary") ? `<h3>Interface between areas</h3><div class="sub">${Array.from(roles).filter((r) => r !== "boundary" && r !== "none").map((r) => RN[r]).join(" · ")}</div>` +
      ((ffAny || fluidPair) ? `${chipRow("ifc", [["wall", "Thin wall (no flow across)"], ["open", "Open (flow crosses)"]], ifc || (pcs.some((q) => q.role === "same") ? "open" : ""))}<div class="sub">${ifc ? "" : "<b>Choose one</b>: the solver asks before it runs. "}Heat always conducts across.</div>` : "") : "";
    // structural analysis: supports and loads instead of flow and heat conditions
    const stc = !!(st.sk.physics.struct && st.sk.physics.struct.on), sb = bc.sbc || "free", sv = bc.sval || [0, 0], axiS = stc && st.sk.physics.struct.model === "axisym";
    const SN = { free: "Free", fixed: "Fixed", roller: "Roller (slides)", disp: "Displacement", pressure: "Pressure", traction: "Traction", force: "Force" };
    const SD = { free: "No support and no load.", fixed: "Held completely: no movement in x or y (a weld, a clamp, a bolted face).", roller: "Slides freely along the edge but cannot move through it: symmetry lines, rollers, smooth contact.", disp: "Moves by a given displacement (x, y).", pressure: "A pressure acting on the surface (positive pushes on it, like a fluid; negative pulls).", traction: "A force per area in x and y (shear or tension on the surface).", force: `A total force (x, y) spread evenly over the edge${axiS ? ", summed round the axis" : st.sk.physics.struct && st.sk.physics.struct.model === "strain" ? ", per metre of length" : ""}.` };
    const structHtml = !stc ? "" : `<h3>Support or load</h3>${chips(["free", "fixed", "roller", "disp", "pressure", "traction", "force"], sb, "sbc", SN)}<div class="sub" style="margin-top:8px">${SD[sb]}</div>
      ${sb === "disp" ? `<div class="row">${inpU("sv0", "u<sub>x</sub>", sv[0], "length")}${inpU("sv1", "u<sub>y</sub>", sv[1], "length")}</div>` : ""}
      ${sb === "pressure" ? `<div class="row">${inpU("sv0", "Pressure p", sv[0], "stress")}</div>` : ""}
      ${sb === "traction" ? `<div class="row">${inpU("sv0", "t<sub>x</sub>", sv[0], "stress")}${inpU("sv1", "t<sub>y</sub>", sv[1], "stress")}</div>` : ""}
      ${sb === "force" ? `<div class="row">${inp("sv0", "F<sub>x</sub> [N]", sv[0])}${inp("sv1", "F<sub>y</sub> [N]", sv[1])}</div>` : ""}`;
    openSheet(`
      <h2>${es.length > 1 ? es.length + " edges selected" : "Edge #" + e.id}</h2>
      <div class="sub">${es.length > 1 ? `Changes apply to all selected edges (${es.map((x) => "#" + x.id).join(", ")}), highlighted in lime green` : describeEnt(e) + " · highlighted in lime green"}</div>
      ${ifaceHtml}
      ${stc ? structHtml : ""}
      ${isChem() && !onlyInternal ? FS.ChemUI.edgeHtml(chemCtx(), es) : ""}
      ${stc || onlyInternal || isChem() ? "" : `<h3>Flow boundary condition</h3>${chips(FS.FLOW_TYPES, bc.flow, "flow", FN)}<div class="sub" style="margin-top:8px">${fdesc}</div>${flowIn}
      <h3>Heat boundary condition</h3>${chips(FS.HEAT_TYPES, bc.heat, "heat", HN)}${heatIn}`}
      <h3>Mesh</h3><div class="row">${inpU("eh", "Edge element size (blank = global)", e.h == null ? "" : e.h, "length")}</div>
      ${geom}
      <div class="btnrow"><button class="btn danger" id="bDel">Delete</button><button class="btn primary" id="bDone">Done</button></div>`, (root) => {
      const apply = (fn, geomChange) => { snapshot(); for (const x of st.sel) fn(x); changed(geomChange === true); bcSheet(); };
      if (isChem() && !onlyInternal) FS.ChemUI.edgeBind(chemCtx(), root, es.slice(), bcSheet);
      root.querySelectorAll("[data-sbc]").forEach((b) => b.onclick = () => apply((x) => { x.bc.sbc = b.dataset.sbc; if (!x.bc.sval) x.bc.sval = [0, 0]; }));
      for (const [id, k] of [["sv0", 0], ["sv1", 1]]) { const el = root.querySelector("#" + id); if (el) el.onchange = () => { const q = sb === "disp" ? "length" : sb === "force" ? null : "stress"; const v = q ? numU(el.value, q) : num(el.value); if (v == null || !isFinite(v)) return; apply((x) => { x.bc.sval = (x.bc.sval || [0, 0]).slice(); x.bc.sval[k] = v; }); }; }
      const Tdef = U.nd() ? 0 : (+st.sk.physics.Tref || 293.15);
      root.querySelectorAll("[data-flow]").forEach((b) => b.onclick = () => apply((x) => {
        const f = b.dataset.flow, was = x.bc.flow; x.bc.flow = f;
        if (f === "moving" && !x.bc.flowVal[0] && !x.bc.flowVal[1]) x.bc.flowVal = [1, 0];
        if (f === "inlet" && !x.bc.flowVal[0]) x.bc.flowVal = [1, 0];
        if (f !== was && ["rotating", "flowrate", "pressure"].includes(f)) x.bc.flowVal = f === "rotating" ? [U.nd() ? 1 : 10, 0, 0] : f === "flowrate" ? [U.nd() ? 1 : 1e-3, 0] : [0, 0];
        if (f === "periodic" && !x.bc.per) x.bc.per = { with: null, dp: 0 };
        if (was === "periodic" && f !== "periodic" && x.bc.per) { const pB = st.sk.byId(+x.bc.per.with); if (pB && pB.bc.per && +pB.bc.per.with === x.id) { pB.bc.flow = "wall"; pB.bc.per = null; } x.bc.per = null; }
      }, false));
      root.querySelectorAll("[data-heat]").forEach((b) => b.onclick = () => apply((x) => {
        const h = b.dataset.heat; if (h !== x.bc.heat) { if (h === "radiation") x.bc.heatVal = [0.9, Tdef]; if (h === "convrad") x.bc.heatVal = [10, Tdef, 0.9]; if (h === "convection") x.bc.heatVal = [10, Tdef]; if (h === "temperature") x.bc.heatVal = [Tdef, 0]; }
        x.bc.heat = h; x.bc.corr = null; delete x.bc.hcorr;
      }, false));
      root.querySelectorAll("[data-tmode]").forEach((b) => b.onclick = () => apply((x) => { x.bc.texpr = b.dataset.tmode === "expr" ? (x.bc.texpr || `${+x.bc.heatVal[0] || 0}`) : null; }, false));
      const exprIn = (id, key, label) => { const el = root.querySelector("#" + id); if (el) el.onchange = () => { try { FS.compileExpr(el.value); } catch (err) { return toast(`${label}: ${err.message}`, true, 5000); } snapshot(); for (const x of st.sel) x.bc[key] = el.value.trim(); changed(false); toast(`${label} set`); }; };
      exprIn("fx", "expr", "Inlet profile"); exprIn("tx", "texpr", "Temperature profile");
      const pw = root.querySelector("#pw"); if (pw) pw.onchange = () => {
        const B = st.sk.byId(+pw.value); if (!B) return; snapshot();
        e.bc.per = Object.assign({}, e.bc.per, { with: B.id, partner: false }); B.bc.flow = "periodic"; B.bc.per = { with: e.id, partner: true };
        changed(false); toast(`Edge #${e.id} ↔ #${B.id} periodic`); bcSheet();
      };
      const pdp = root.querySelector("#pdp"); if (pdp) pdp.onchange = () => { const v = numU(pdp.value, "pressure"); if (v == null) return; snapshot(); e.bc.per = Object.assign({}, e.bc.per, { dp: v }); changed(false); };
      const bco = root.querySelector("#bCorr"); if (bco) bco.onclick = () => corrSheet(e);
      root.querySelectorAll("[data-prof]").forEach((b) => b.onclick = () => apply((x) => { x.bc.flowVal = [x.bc.flowVal[0], +b.dataset.prof]; }, false));
      const bind = (id, q, fn) => { const el = root.querySelector("#" + id); if (!el) return; let live = false;
        el.addEventListener("live", () => { const v = numU(el.value, q); if (v == null) return; if (!live) { snapshot(); live = true; } for (const x of st.sel) fn(x, v); render(); });   // arrows follow the slider
        el.onchange = () => { const v = numU(el.value, q); if (v != null) { if (!live) snapshot(); live = false; for (const x of st.sel) fn(x, v); changed(false); } }; };
      const fq = { rotating: "angvel", flowrate: "flowline", pressure: "pressure" }[bc.flow] || "velocity";
      bind("fv0", fq, (x, v) => { x.bc.flowVal[0] = v; }); bind("fv1", bc.flow === "rotating" ? "length" : "velocity", (x, v) => { x.bc.flowVal[1] = v; }); bind("fv2", "length", (x, v) => { x.bc.flowVal[2] = v; });
      root.querySelectorAll("[data-ifc]").forEach((b) => b.onclick = () => { snapshot(); for (const x of st.sel) st.sk.ifaces[x.id] = b.dataset.ifc; changed(false); bcSheet(); });
      const vm = root.querySelector("#vm"), va = root.querySelector("#va");
      const setPolar = () => { const m = numU(vm.value, "velocity"), a = num(va.value); if (m == null || a == null) return; snapshot(); for (const x of st.sel) x.bc.flowVal = [m * Math.cos(a * D2R), m * Math.sin(a * D2R)]; changed(false); };
      if (vm) { vm.onchange = setPolar; va.onchange = setPolar; }
      root.querySelectorAll("[data-vmode]").forEach((b) => b.onclick = () => { st.vecMode = b.dataset.vmode; bcSheet(); });
      root.querySelectorAll("[data-idir]").forEach((b) => b.onclick = () => apply((x) => { x.bc.flowVal[2] = b.dataset.idir === "a" ? Math.round(Math.atan2(-edgeNormal(x)[1], -edgeNormal(x)[0]) * R2D) : null; }, false));
      bind("ia", "angle", (x, v) => { x.bc.flowVal[2] = v; });
      const hq = { temperature: "temperature", flux: "heatflux", convection: "htc", radiation: "ratio", convrad: "htc" }[bc.heat] || "temperature";
      bind("hv0", hq, (x, v) => { x.bc.heatVal[0] = v; delete x.bc.hcorr; });
      { const fx = root.querySelector("#bFixH"); if (fx) fx.onclick = () => { snapshot(); for (const x of st.sel) if (x.bc.hcorr) { if (x.bc.hcorr.h) x.bc.heatVal[0] = +x.bc.hcorr.h.toPrecision(4); delete x.bc.hcorr; } changed(false); bcSheet(); toast("Fixed h: set its value"); }; } bind("hv1", "temperature", (x, v) => { x.bc.heatVal[1] = v; }); bind("hv2", "ratio", (x, v) => { x.bc.heatVal[2] = v; });
      const eh = root.querySelector("#eh");
      eh.onchange = () => { const v = numU(eh.value, "length"); snapshot(); for (const x of st.sel) x.h = v != null && v > 0 ? v : null; changed(true); };
      const bEq = root.querySelector("#bEq"); if (bEq) bEq.onclick = () => eqCurveSheet(e);
      const bSc = root.querySelector("#bSpClose"); if (bSc) bSc.onclick = () => { if (!e.closed && e.pts.length < 3) return toast("A closed spline needs at least three points", true); snapshot(); e.closed = !e.closed; FS.solveRelations(st.sk); changed(true); bcSheet(); };
      const bSr = root.querySelector("#bSpReset"); if (bSr) bSr.onclick = () => { snapshot(); e.tans = e.pts.map(() => null); FS.solveRelations(st.sk); changed(true); bcSheet(); toast("Handles back to automatic (smooth)"); };
      const bg = root.querySelector("#bGeom");
      if (bg) bg.onclick = () => {
        const vals = e.params().map((_, i) => numU(root.querySelector("#g" + i).value, pq(i)));
        if (vals.some((v) => v == null)) return toast("Enter all geometry values", true);
        snapshot();
        const old = e.endpoints(); e.setParams(vals); const nw = e.endpoints();
        if (st.sk.rel && st.sk.rel.length) { const r = FS.solveRelations(st.sk); if (!r.ok) toast("These values conflict with the relations; relations not enforced", true); }
        if (old) { const tol = 1e-6 * st.sk.scale(); for (let k = 0; k < 2; k++) for (const x of st.sk.entities) if (x !== e && x.kind === "line") { if (Math.hypot(x.p0[0] - old[k][0], x.p0[1] - old[k][1]) < tol) x.p0 = nw[k].slice(); if (Math.hypot(x.p1[0] - old[k][0], x.p1[1] - old[k][1]) < tol) x.p1 = nw[k].slice(); } }
        changed(true); bcSheet(); toast("Geometry updated");
      };
      root.querySelector("#bDel").onclick = () => { snapshot(); for (const x of st.sel) st.sk.remove(x); st.sk.rel = (st.sk.rel || []).filter((q) => FS.relationEntities(q).every((id) => st.sk.byId(id))); st.sel = []; closeSheet(); buildToolbar(); changed(true); };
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
      return `<button data-id="${e.id}" data-hl="${e.id}"><span class="swatch" style="background:${FS.FLOW_COLOR[b.flow]}"></span><span>#${e.id} ${e.kind}</span><span class="meta">${s}</span></button>`;
    }).join("");
    st.nextHL = { a: st.sel };
    openSheet(`<h2>Edges</h2><div class="sub">Tap an edge to edit it; pressing a row highlights its edge on the drawing.</div><div class="list">${rows || "<p>No edges yet.</p>"}</div>`, (root) => {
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
    const L = last ? pt2(last) : "";
    const body = {
      abs: `<div class="row">${inpU("ax", "x", "", "length")}${inpU("ay", "y", "", "length")}</div>`,
      polar: `<div class="row">${inpU("pr", "Radius r", "", "length")}${inpU("pt", "Angle θ", 0, "angle", "from +x, counter-clockwise")}</div>`,
      rel: `<div class="sub">From the last point ${L}</div><div class="row">${inpU("rl", "Length", "", "length")}${inpU("ra", "Angle θ", 0, "angle", "from +x, counter-clockwise")}</div>`,
      delta: `<div class="sub">From the last point ${L}</div><div class="row">${inpU("dx", "Δx", "", "length")}${inpU("dy", "Δy", "", "length")}</div>`,
      interp: `<div class="sub">Point P = A + t·(B − A); t = 0.5 gives the midpoint</div><div class="row">${inpU("ix0", "A x", last ? last[0] : "", "length")}${inpU("iy0", "A y", last ? last[1] : "", "length")}</div><div class="row">${inpU("ix1", "B x", "", "length")}${inpU("iy1", "B y", "", "length")}</div><div class="row">${inpU("it", "Fraction t", 0.5, "ratio", "0 = A, 1 = B")}</div>`,
    }[m];
    openSheet(`<h2>Type a point</h2><div class="sub">Tool: ${TOOL_NAMES[st.tool]} · step ${st.pts.length + 1}</div>
      <h3>Enter as</h3>${chipRow("xm", modes, m)}${body}<button class="btn primary block" id="bPlace" style="margin-top:8px">Place point</button>
      ${circR ? `<h3>Circle radius</h3><div class="row">${inpU("rr", "r", "", "length")}</div><button class="btn primary block" id="bRad">Create circle</button>` : ""}`, (root) => {
      root.querySelectorAll("[data-xm]").forEach((b) => b.onclick = () => { st.xyMode = b.dataset.xm; xySheet(); });
      const QX = { pt: "angle", ra: "angle", it: "ratio" };
      const g = (id) => numU(root.querySelector("#" + id).value, QX[id] || "length");
      const go = (p) => { p = p.map((v) => +v.toPrecision(12)); closeSheet(); st.lastPlaced = p; addPoint(p); toast(`Point ${pt2(p)} placed`); };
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
  /* the fields a probe / line / edge plot can sample for this solver (structural and magnetic results have no flow fields) */
  function probeFieldList(s) {
    if (!s) return [];
    if (s.structural) return [["vm", "σ<sub>vM</sub> (von Mises)"], ["disp", "|u| (displacement)"], ["ux", "u<sub>x</sub>"], ["uy", "u<sub>y</sub>"], ["sxx", "σ<sub>x</sub>"], ["syy", "σ<sub>y</sub>"], ["sxy", "τ<sub>xy</sub>"], ["s1", "σ<sub>1</sub>"], ["s2", "σ<sub>2</sub>"], ["sf", "safety factor"]];
    if (s.chemical || s.reacting) return s.fieldList().map(([f, lab]) => [f, lab]);   // reacting flow: T, p, Mach, fuel, heat release, phi, NO, ...
    if (s.magnetic) return [["bmag", "|B|"], ["bx", "B<sub>x</sub>"], ["by", "B<sub>y</sub>"], ["az", "A<sub>z</sub>"], ["jz", "J<sub>z</sub>"]];
    const f = PROBE_FIELDS.filter(([k]) => !((k === "T" && !s.heat) || (k !== "T" && !s.flow)));
    return s.compressible ? f.concat([["mach", "Mach"], ["rho", "ρ"]]) : f;
  }
  FIELD_Q.qn = "heatflux"; FIELD_Q.tau = "pressure";
  /* values along a sketch entity: field f at N points; for qn (heat flux into the area, -k dT/dn) and tau (wall shear,
     mu du_t/dn) a one-sided second-order normal derivative on the chosen side */
  function sampleEdge(e, f, side, N) {
    const s = st.solver, sc = st.sk.scale(), rows = [];
    let len = 0, prev = null;
    for (let i = 0; i < N; i++) {
      const t = (i + 0.5) / N, P = e.point(t), Q = e.point(Math.min(1, t + 1e-4)), Pm = e.point(Math.max(0, t - 1e-4));
      const tx = Q[0] - Pm[0], ty = Q[1] - Pm[1], tl = Math.hypot(tx, ty) || 1, n0 = [-ty / tl, tx / tl];
      len += prev ? Math.hypot(P[0] - prev[0], P[1] - prev[1]) : 0; prev = P;
      const tryS = (sg) => { const n = [n0[0] * sg, n0[1] * sg], el = s.elemAt(P[0] + 1e-6 * sc * n[0], P[1] + 1e-6 * sc * n[1]); return el >= 0 ? { n, el } : null; };
      const S = side === "right" ? tryS(-1) || tryS(1) : tryS(1) || tryS(-1);
      let v = NaN;
      if (S) {
        const m = s.m, A = (() => { let a = 0; for (let q = 0; q < 7; q++) a += m.wdet[S.el * 7 + q]; return a; })(), dl = 0.25 * Math.sqrt(4 * A / Math.sqrt(3));
        const at = (k, name) => s.evaluate(P[0] + (k * dl + 1e-9 * sc) * S.n[0], P[1] + (k * dl + 1e-9 * sc) * S.n[1], name);
        const dn = (name) => (-3 * at(0, name) + 4 * at(1, name) - at(2, name)) / (2 * dl);
        if (f === "qn") v = -(s.E ? s.E.k[S.el] : (+s.ph.kappa || 1)) * dn("T");
        else if (f === "tau") { const tt = [tx / tl, ty / tl], du = (-3 * (at(0, "u") * tt[0] + at(0, "v") * tt[1]) + 4 * (at(1, "u") * tt[0] + at(1, "v") * tt[1]) - (at(2, "u") * tt[0] + at(2, "v") * tt[1])) / (2 * dl); v = (s.E ? s.E.mu[S.el] : (+s.ph.nu || 1)) * du; }
        else v = at(0, f);
      }
      rows.push([0, P[0], P[1], v]); rows[rows.length - 1][0] = len + (i === 0 ? 0 : 0);
    }
    // arc length of every sample (from the entity start, at the sample positions)
    const L = e.length(); rows.forEach((r, i) => { r[0] = L * (i + 0.5) / N; });
    return { rows, len: L };
  }
  function edgePlotSheet(e) {
    const s = st.solver; if (!s) return;
    const E = st.edgePlot = Object.assign({ f: s.heat ? "T" : "speed", side: "left", n: 120 }, st.edgePlot || {});
    const inc = !s.compressible && !s.structural && !s.magnetic;
    const fields = probeFieldList(s).concat(inc && s.heat ? [["qn", "q″ (wall heat flux)"]] : []).concat(inc && s.flow ? [["tau", "τ (wall shear)"]] : []);
    if (!fields.length) return toast("This result has no fields to plot along an edge", true);
    if (!fields.some(([f]) => f === E.f)) E.f = fields[0][0];
    const r = sampleEdge(e, E.f, E.side, E.n), ok = r.rows.filter((q) => isFinite(q[3]));
    st.nextHL = { a: [e] };
    let mn = Infinity, mx = -Infinity, I = 0; for (const q of ok) { mn = Math.min(mn, q[3]); mx = Math.max(mx, q[3]); I += q[3] * r.len / E.n; }
    const lab = (fields.find(([f]) => f === E.f) || [0, E.f])[1];
    const integ = E.f === "qn" ? `<tr><td>Heat into the area through this edge (∫q″ ds, per unit depth)</td><td>${fU(I, "heatline")}</td></tr>` : E.f === "tau" ? `<tr><td>Shear force on the fluid (∫τ ds, per unit depth)</td><td>${fU(I, "forceline")}</td></tr>` : `<tr><td>Mean along the edge</td><td>${fF(I / r.len, E.f)}</td></tr>`;
    const csv = "s,x,y," + E.f + "\n" + r.rows.map((q) => [q[0], q[1], q[2], q[3]].map((v) => isFinite(v) ? +v.toPrecision(8) : "").join(",")).join("\n");
    openSheet(`<h2>Plot along an edge</h2><div class="sub">${describeEnt(e)} · ${E.n} points · s from the start of the edge</div>
      <h3>Field</h3>${chipRow("ef", fields, E.f)}
      ${E.f === "qn" || E.f === "tau" ? `<h3>Side</h3>${chipRow("es", [["left", "Left of the edge"], ["right", "Right of the edge"]], E.side)}<div class="sub">Normal derivatives use the area on this side (a boundary edge has only one).</div>` : ""}
      <canvas id="lplot" style="width:100%;height:180px;border:1px solid var(--line);border-radius:10px"></canvas>
      <table class="kv"><tr><td>min / max</td><td>${fF(mn, E.f)} / ${fF(mx, E.f)}</td></tr>${integ}<tr><td>Edge length</td><td>${fU(r.len, "length")}</td></tr></table>
      <div class="btnrow"><button class="btn" id="bCopy">Copy CSV</button><button class="btn" id="bAgain">Another edge</button><button class="btn primary" id="bOk">Close</button></div>`, (root) => {
      root.querySelectorAll("[data-ef]").forEach((b) => b.onclick = () => { E.f = b.dataset.ef; edgePlotSheet(e); });
      root.querySelectorAll("[data-es]").forEach((b) => b.onclick = () => { E.side = b.dataset.es; edgePlotSheet(e); });
      root.querySelector("#bCopy").onclick = () => copyText(csv);
      root.querySelector("#bAgain").onclick = () => { closeSheet(); st.edgePick = true; buildToolbar(); render(); };
      root.querySelector("#bOk").onclick = () => { st.edgeSel = null; closeSheet(); render(); };
      plotLine(root.querySelector("#lplot"), { rows: r.rows, f: E.f, min: mn, max: mx, len: r.len });
    });
    st.edgeResult = { f: E.f, min: mn, max: mx, integral: I, len: r.len, n: ok.length };
  }
  function probeValues(x, y) {
    const s = st.solver; if (!s || !s.locate(x, y)) return null;
    const out = {};
    for (const [f] of probeFieldList(s)) out[f] = s.evaluate(x, y, f);
    return out;
  }
  function probeSheet(res) {
    const s = st.solver; if (!s) return toast("Solve first", true);
    const mode = st.probeMode || "abs", lp = st.probe;
    const modes = [["abs", "x, y"], ["polar", "r, θ from origin"]].concat(lp ? [["rel", "Length & angle from last"]] : []);
    const body = {
      abs: `<div class="row">${inpU("qx", "x", lp ? lp[0] : "", "length")}${inpU("qy", "y", lp ? lp[1] : "", "length")}</div>`,
      polar: `<div class="row">${inpU("qr", "Radius r", "", "length")}${inpU("qt", "Angle θ", 0, "angle", "from +x, counter-clockwise")}</div>`,
      rel: `<div class="sub">From ${lp ? pt2(lp) : ""}</div><div class="row">${inpU("ql", "Length", "", "length")}${inpU("qa", "Angle θ", 0, "angle")}</div>`,
    }[modes.some(([k]) => k === mode) ? mode : "abs"];
    let table = "";
    if (res) {
      const r = res.v, vel = s.flow && isFinite(r.u) ? `<tr><td>Velocity direction</td><td>${fU(Math.atan2(r.v, r.u) * R2D, "angle")}</td></tr>` : "";
      const fi = st.sk._reg ? st.sk._reg.face(res.p[0], res.p[1]) : -1, mat = fi >= 0 ? st.sk._reg.faces[fi].mat.name : "";
      table = `<h3>Interpolated at ${pt2(res.p)}</h3><table class="kv">${mat ? `<tr><td>Material</td><td style="font-family:inherit">${mat}</td></tr>` : ""}${probeFieldList(s).filter(([f]) => f in r && isFinite(r[f])).map(([f, l]) => `<tr><td>${l}</td><td>${fF(r[f], f)}</td></tr>`).join("")}${vel}</table>`;
    }
    openSheet(`<h2>Probe XY</h2><div class="sub">Values are interpolated with the element shape functions.</div>
      <h3>Point</h3>${chipRow("pm", modes, mode)}${body}<button class="btn primary block" id="bProbe" style="margin-top:8px">Interpolate</button>${table}
      <div class="btnrow"><button class="btn" id="bClose">Close</button></div>`, (root) => {
      root.querySelectorAll("[data-pm]").forEach((b) => b.onclick = () => { st.probeMode = b.dataset.pm; probeSheet(res); });
      const g = (id) => { const e = root.querySelector("#" + id); return e ? numU(e.value, id === "qt" || id === "qa" ? "angle" : "length") : null; };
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
    const fields = probeFieldList(s);
    const L = st.line || { a: ["", ""], b: ["", ""], n: 50, mode: "end", f: fields.length ? fields[0][0] : "speed" };
    if (fields.length && !fields.some(([f]) => f === L.f)) L.f = fields[0][0];
    const dl = Math.hypot(L.b[0] - L.a[0], L.b[1] - L.a[1]) || "", da = isFinite(L.b[0] - L.a[0]) && L.b[0] !== "" ? Math.atan2(L.b[1] - L.a[1], L.b[0] - L.a[0]) * R2D : 0;
    let out = "";
    if (res) {
      const ok = res.rows.filter((r) => isFinite(r[3]));
      const lab = (fields.find(([f]) => f === res.f) || [0, res.f])[1];
      out = `<h3>${lab} along A → B (${ok.length}/${res.rows.length} points inside)</h3><canvas id="lplot" style="width:100%;height:170px;border:1px solid #e3e8ee;border-radius:10px"></canvas>
        <table class="kv"><tr><td>min / max</td><td>${fF(res.min, res.f)} / ${fF(res.max, res.f)}</td></tr><tr><td>mean along line</td><td>${fF(res.mean, res.f)}</td></tr>
        ${res.flux != null ? `<tr><td>Flow rate ∫u·n ds per unit depth (n to the left of A→B)</td><td>${fU(res.flux, "flowline")}</td></tr>` : ""}<tr><td>Line length</td><td>${fU(res.len, "length")}</td></tr></table>
        <details style="margin-top:8px"><summary>Sample table (s, x, y, value)</summary><pre id="lcsv" style="font-size:11.5px;max-height:180px;overflow:auto;background:#f3f6f9;border-radius:8px;padding:8px">${res.csv}</pre></details>
        <div class="btnrow"><button class="btn" id="bCopy">Copy CSV</button></div>`;
    }
    openSheet(`<h2>Line probe</h2><div class="sub">Interpolate a field at evenly spaced points from A to B.</div>
      <h3>Start point A</h3><div class="row">${inpU("la0", "A x", L.a[0], "length")}${inpU("la1", "A y", L.a[1], "length")}</div>
      <h3>End point B</h3>${chipRow("lm", [["end", "B as x, y"], ["vec", "Length & direction"]], L.mode)}
      ${L.mode === "vec" ? `<div class="row">${inpU("ll", "Length", dl, "length")}${inpU("lt", "Direction θ", da, "angle", "from +x, counter-clockwise")}</div>` : `<div class="row">${inpU("lb0", "B x", L.b[0], "length")}${inpU("lb1", "B y", L.b[1], "length")}</div>`}
      <div class="row">${inp("ln", "Number of points", L.n)}</div>
      <h3>Field</h3>${chipRow("lf", fields, L.f)}
      <button class="btn primary block" id="bLine" style="margin-top:16px">Sample line</button>${out}
      <div class="btnrow"><button class="btn" id="bClr">Clear line</button><button class="btn" id="bClose">Close</button></div>`, (root) => {
      const g = (id) => { const e = root.querySelector("#" + id); return e ? (id === "ln" ? num(e.value) : numU(e.value, id === "lt" ? "angle" : "length")) : null; };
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
    const D = st.disp, f = st.field, info = FS.FIELD_INFO[f], r = D.range[f] || (st.sk.physics.display && st.sk.physics.display.range && st.sk.physics.display.range[f]) || { mode: "auto" };     // shows an example's recommended range
    const chips = (grp, opts, cur) => `<div class="chips">${opts.map(([k, l]) => `<button class="chip ${String(k) === String(cur) ? "on" : ""}" data-${grp}="${k}">${l}</button>`).join("")}</div>`;
    const kinds = [["vel", "Velocity u"]].concat(s.heat ? [["heat", "Heat flux −κ∇T"]] : []);
    const kindNow = (D.arrowKind === "heat" && s.heat) || !s.flow ? "heat" : "vel";
    const [lo, hi] = dispOpts(s).range;
    openSheet(`<h2>Display</h2><div class="sub">Arrows and colours for the results view. Settings are remembered.</div>
      ${s.magnetic ? `<h3>Flux lines</h3>${chips("fln", [["on", "Show"], ["off", "Hide"]], D.fluxLines === false ? "off" : "on")}` : ""}
      ${s.structural ? `<h3>Deformed shape</h3>${chips("dfm", [["-1", `Auto (×${fmtN(s.autoScale())})`], ["1", "True scale ×1"], ["10", "×10"], ["100", "×100"], ["1000", "×1000"], ["0", "Hide"]], String(D.deform == null ? -1 : D.deform))}<div class="sub">The outline of the loaded part, with the displacement magnified so you can see how it bends.</div>` : ""}
      ${s.compressible && +((s.c || {}).M) > 1 ? `<h3>Mach cone</h3>${chips("mcn", [["on", "Show (μ = arcsin 1/M∞ from the leading point)"], ["off", "Hide"]], D.machCone === false ? "off" : "on")}` : ""}
      <h3>Overlay</h3>${chips("ov", (s.flow ? [["arrows", "Arrows"], ["lines", "Streamlines"], ["both", "Both"]].concat(s.compressible ? [] : [["particles", "Particles"]]) : [["arrows", "Arrows"]]).concat([["none", "None"]]), D.overlay)}
      ${D.overlay === "particles" && s.flow ? '<div class="sub">Tracer particles carried by the computed velocity, all on the same clock: fast flow races, slow flow crawls, and particles caught in a recirculation keep circling. They enter where the fluid flows in.</div>' : ""}
      <h3>Arrows show</h3>${chips("ak", s.flow ? kinds : [["heat", "Heat flux −κ∇T"]], kindNow)}
      <div class="sub">Length, thickness and opacity grow with the magnitude; slow regions get small, faint arrows.</div>
      <h3>Arrow density</h3>${chips("sp", [[56, "Sparse"], [40, "Medium"], [30, "Dense"], [22, "Very dense"], [16, "Max"]], D.spacing)}
      ${sliderU("dsp", "Arrow spacing [px]", D.spacing, "count", 12, 90)}
      <h3>Arrow size</h3>${chips("sc", [[0.7, "Small"], [1, "Medium"], [1.4, "Large"], [1.9, "Extra large"]], D.scale)}${sliderU("dsc", "Arrow size factor", D.scale, "ratio", 0.3, 3)}
      <h3>Arrow length</h3>${chips("am", [["length", "∝ magnitude"], ["equal", "Equal (direction only)"]], D.mode)}
      <h3>Arrow colour</h3>${chips("ac", [["auto", "Auto"], ["light", "Light"], ["dark", "Dark"]], D.arrowColor)}
      <h3>Colour gradient · ${info.label}</h3>${chips("cm", [["auto", "Default"]].concat(FS.CMAPS.map((c) => [c, c[0].toUpperCase() + c.slice(1)])), D.cmap[f] || "auto")}
      <h3>Vibrance</h3>${chips("vb", [[0, "Natural"], [1, "Vivid"], [2, "Neon"]], D.vibrance)}
      <h3>Background</h3>${chips("bg", [["dark", "Dark"], ["light", "Light"]], D.background)}
      <h3>Render quality</h3>${chips("q", [["draft", "Draft (fast)"], ["standard", "Standard"], ["high", "High (screen)"], ["max", "Max (smoothest)"]], D.quality)}
      <h3>Colour bands</h3>${chips("bd", [[0, "Smooth"], [8, "8"], [12, "12"], [16, "16"], [24, "24"]], D.bands)}
      <h3>${f === "T" ? "Isotherms" : "Contour lines"}</h3>${chips("is", [[0, "Off"], [6, "6"], [10, "10"], [16, "16"]], D.iso)}
      <h3>Range</h3>${chips("rg", [["auto", st.solver && st.solver.nframes > 1 ? "Whole run (fixed)" : "Auto"]].concat(st.solver && st.solver.nframes > 1 ? [["frame", "This frame only"]] : []).concat([["sym", "Symmetric ±"]]).concat(FS.meshParts(s.m).n > 1 ? [["part", "Each part"]] : []).concat([["view", "On screen"], ["custom", "Custom"]]), r.mode)}
      ${r.mode === "view" ? '<div class="sub">On screen: the colour scale runs from the smallest to the largest value you can see, and follows you as you zoom and pan; the colour bar always shows the current limits. Zoom into a region to see its detail in full colour.</div>' : ""}
      ${r.mode === "part" ? '<div class="sub">Local scale: each separate part (for example each of two valves) is coloured from its own minimum to its own maximum. Colours then compare places within a part, not between parts; the labels give the values.</div>' : ""}
      ${st.solver && st.solver.nframes > 1 && r.mode === "auto" ? '<div class="sub">One colour scale for the whole transient, with tidy limits: a colour means the same value in every frame, so you see things heat up, cool down and speed up.</div>' : ""}
      ${r.mode === "custom" ? `<div class="row">${inpU("rlo", "Min", lo, FIELD_Q[f])}${inpU("rhi", "Max", hi, FIELD_Q[f])}</div>` : `<div class="sub">Now ${fF(lo, f)} … ${fF(hi, f)}</div>`}
      <div class="btnrow"><button class="btn" id="bReset">Reset</button><button class="btn primary" id="bOk">Done</button></div>`, (root) => {
      const set = (fn, redraw) => { fn(); saveDisp(); st.raster = null; st.rasterFull = null; st.iso = null; buildToolbar(); render(); displaySheet(); };
      const on = (grp, fn) => root.querySelectorAll(`[data-${grp}]`).forEach((b) => b.onclick = () => set(() => fn(b.dataset[grp])));
      on("mcn", (v) => { D.machCone = v === "on"; }); on("dfm", (v) => { D.deform = +v; }); on("fln", (v) => { D.fluxLines = v === "on"; }); on("ov", (v) => { D.overlay = v; }); on("ak", (v) => { D.arrowKind = v; }); on("sp", (v) => { D.spacing = +v; });
      on("sc", (v) => { D.scale = +v; }); on("am", (v) => { D.mode = v; }); on("ac", (v) => { D.arrowColor = v; });
      for (const [id, key] of [["dsp", "spacing"], ["dsc", "scale"]]) { const el = root.querySelector("#" + id); el.onchange = () => { const v = num(el.value), [a, b] = key === "spacing" ? [12, 90] : [0.3, 3]; if (v >= a && v <= b) set(() => { D[key] = v; }); else toast(`Enter a value from ${a} to ${b}`, true); }; }
      on("cm", (v) => { D.cmap[f] = v; }); on("vb", (v) => { D.vibrance = +v; }); on("bg", (v) => { D.background = v; }); on("q", (v) => { D.quality = v; }); on("bd", (v) => { D.bands = +v; }); on("is", (v) => { D.iso = +v; });
      on("rg", (v) => { D.range[f] = Object.assign({}, D.range[f], { mode: v, lo: lo, hi: hi }); });
      for (const id of ["rlo", "rhi"]) { const el = root.querySelector("#" + id); if (el) el.onchange = () => { const a = numU(root.querySelector("#rlo").value, FIELD_Q[f]), b = numU(root.querySelector("#rhi").value, FIELD_Q[f]); if (a == null || b == null || !(b > a)) return toast("Max must be larger than min", true); set(() => { D.range[f] = { mode: "custom", lo: a, hi: b }; }); }; }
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
    const labItems = (D.picLabels === "plot" || D.picLabels === "beside") ? plotLabelItems() : [], beside = D.picLabels === "beside" && labItems.length;
    const margin = beside ? Math.round(0.27 * W) : 0;
    const [lo, hi] = st.sk.bbox();
    if (beside) { vv.W = W - 2 * margin; vv.fit(lo, hi, 0.04, top, bot); vv.W = W; } else vv.fit(lo, hi, 0.04, top, bot);
    g.fillStyle = BG[D.background]; g.fillRect(0, 0, W, H);
    const R = FS.rasterField(vv, s, st.field, opts), tmp = document.createElement("canvas");
    tmp.width = R.W; tmp.height = R.H; tmp.getContext("2d").putImageData(R.img, 0, 0); g.drawImage(tmp, 0, 0);
    if (D.iso > 0) FS.drawIsolines(g, vv, FS.isolines(s, st.field, opts.range[0], opts.range[1], D.iso), light ? "rgba(255,255,255,.55)" : "rgba(20,30,40,.55)", k);
    if ((D.overlay === "lines" || D.overlay === "both") && s.flow && !s.structural) FS.drawStreamlines(g, vv, st.lines || (st.lines = FS.streamlines(s, 26)), light ? "rgba(255,255,255,.75)" : "rgba(20,30,40,.55)", k);
    if ((D.overlay === "arrows" || D.overlay === "both") && !s.structural) {
      const kind = (D.arrowKind === "heat" && s.heat) || !s.flow ? "heat" : "vel";
      FS.drawArrows(g, vv, s, { kind, spacing: D.spacing * k, scale: D.scale, mode: D.mode, color: D.arrowColor === "auto" ? (light ? "light" : "dark") : D.arrowColor, px: k });
    }
    FS.drawSketch(g, vv, st.sk, { thin: true, px: k, outline: D.background === "dark" ? "rgba(225,235,245,.9)" : null });
    if (s.compressible && D.machCone !== false) FS.drawMachCone(g, vv, s, k);
    if (s.structural && D.deform !== 0) FS.drawDeformed(g, vv, s, D.deform > 0 ? D.deform : s.autoScale(), k);
    if (s.magnetic && D.fluxLines !== false) drawFluxLines(g, vv, s, k);
    const ink = D.background === "dark" ? "#e8eef5" : "#1a2330", fs = Math.round(0.03 * Math.min(W, H));
    if (labItems.length) {
      const kl = Math.max(1, Math.min(W, H) / 700);
      const L = beside ? FS.layoutLabelsMargins(g, labItems, vv, { left: [fs * 0.6, margin - fs * 0.6], right: [W - margin + fs * 0.6, W - fs * 0.6] }, [top + fs * 0.3, H - bot - fs * 0.3], kl, W / 2)
        : FS.layoutLabelsNear(g, labItems, vv, [fs * 0.5, top, W - fs * 0.5, H - bot], [], kl, [vv.sx(lo[0]), vv.sy(hi[1]), vv.sx(hi[0]), vv.sy(lo[1])]);
      FS.drawLabelBubbles(g, L.placed, kl); st.picLabelLayout = L;
    }
    if (D.picTitle) {
      g.fillStyle = ink; g.font = `700 ${Math.round(fs * 1.25)}px system-ui, sans-serif`; g.textBaseline = "middle";
      const name = { speed: "Speed |u|", u: "Velocity u", v: "Velocity v", p: "Pressure p", vort: "Vorticity ω", diss: "Viscous dissipation Φ (energy loss)", T: "Temperature T", mach: "Mach number M", rho: "Density ρ", schlieren: "Numerical schlieren", pt: "Total pressure p₀", vm: "von Mises stress", disp: "Displacement |u|", ux: "Displacement uₓ", uy: "Displacement u_y", sxx: "Stress σₓ", syy: "Stress σ_y", sxy: "Shear stress τ_xy", s1: "Max. principal stress σ₁", s2: "Min. principal stress σ₂", stt: "Hoop stress σ_θ", sf: "Safety factor", bmag: "Flux density |B|", bx: "Flux density Bₓ", by: "Flux density B_y", az: "Vector potential A_z (flux lines)", jz: "Current density J_z" }[st.field];
      g.fillText(`${name} ${U.label(FIELD_Q[st.field])}${s.nframes > 1 ? `  ·  t = ${fU(s.t, "time")}` : ""}`, fs, top / 2);
      g.font = `400 ${Math.round(fs * 0.75)}px system-ui, sans-serif`; g.textAlign = "right"; g.globalAlpha = 0.7;
      g.fillText("Multiphysics Studio Student", W - fs, top / 2); g.globalAlpha = 1; g.textAlign = "left";
    }
    if (D.picBar) {
      // bar across the bottom; min / field name / max underneath (never clipped)
      const cms = opts.partCmaps ? [...new Set(opts.partCmaps.filter(Boolean))] : [opts.cmap], x0 = fs * 1.5, x1 = W - fs * 1.5, y = H - bot + fs * 0.6, bh = Math.max(6, fs * 0.65);
      cms.forEach((cm, n) => {           // parts with colour maps of their own: one strip of the bar for each map
        const lut = FS.lutBanded(cm, D.bands, D.vibrance), yb = y + n * bh / cms.length;
        for (let x = Math.floor(x0); x < x1; x++) { const i = Math.round((x - x0) / (x1 - x0) * 255); g.fillStyle = `rgb(${lut[3 * i]},${lut[3 * i + 1]},${lut[3 * i + 2]})`; g.fillRect(x, yb, 1.5, bh / cms.length + 0.5); }
      });
      g.fillStyle = ink; g.textBaseline = "top"; const ty = y + bh + fs * 0.35;
      g.font = `500 ${Math.round(fs * 0.8)}px ui-monospace, monospace`;
      // tick marks with values at tidy steps (labels only where they do not collide)
      const [rl, rh] = opts.range, used = [];
      g.font = `500 ${Math.round(fs * 0.8)}px ui-monospace, monospace`;
      const wMin = g.measureText(fF(rl, st.field)).width, wMax = g.measureText(fF(rh, st.field)).width;
      g.font = `700 ${Math.round(fs * 0.85)}px system-ui, sans-serif`; const wName = g.measureText(info.label).width; g.font = `500 ${Math.round(fs * 0.8)}px ui-monospace, monospace`;
      used.push([x0, x0 + wMin + fs * 0.6], [x1 - wMax - fs * 0.6, x1], [(x0 + x1) / 2 - wName / 2, (x0 + x1) / 2 + wName / 2]);
      if (!opts.part) for (const v of FS.ticksQ(rl, rh, 6, FIELD_Q[st.field])) {
        const t = FS.cmapPos(v, rl, rh, opts.center); if (t < 0.01 || t > 0.99) continue;
        const x = x0 + t * (x1 - x0); g.fillStyle = ink; g.fillRect(Math.round(x), y + bh, Math.max(1, Math.round(fs * 0.08)), Math.round(fs * 0.25));
        const lab = fF(v, st.field, 4), w = g.measureText(lab).width, a = x - w / 2, b = x + w / 2;
        if (used.some(([p, q]) => a < q + fs * 0.4 && p < b + fs * 0.4)) continue;
        used.push([a, b]); g.textAlign = "center"; g.fillText(lab, x, ty);
      }
      g.textAlign = "left"; g.fillText(opts.part ? "min" : fF(opts.range[0], st.field), x0, ty);
      g.textAlign = "right"; g.fillText(opts.part ? "max" : fF(opts.range[1], st.field), x1, ty);
      g.textAlign = "center"; g.font = `700 ${Math.round(fs * 0.85)}px system-ui, sans-serif`; g.fillText(info.label + (opts.part ? " · scale per part" : ""), (x0 + x1) / 2, ty); g.textAlign = "left";
    }
    return c;
  }
  async function exportPicture(c) {
    const name = `MultiphysicsStudio_${st.field}_${new Date().toISOString().slice(0, 19).replace(/[-:T]/g, "")}.png`;
    const P = window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform() && window.Capacitor.Plugins;
    if (P && P.Filesystem && P.Share) {                       // Android: write to cache, then the share sheet (Save to device / Photos / Drive …)
      const b64 = c.toDataURL("image/png").split(",")[1];
      const w = await P.Filesystem.writeFile({ path: name, data: b64, directory: "CACHE" });
      await P.Share.share({ title: "Multiphysics Studio Student picture", files: [w.uri], dialogTitle: "Save or share the picture" });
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
      <h3>Labels</h3>${chips("pl", [["none", "None"], ["plot", "On the plot"], ["beside", "Beside the plot"]], D.picLabels || "none")}
      <div class="sub">${(D.picLabels || "none") === "none" ? "Turn on to include the labels (Results → Labels: auto and your own)." : (plotLabelItems().length ? plotLabelItems().length + " labels: " : "No labels yet: switch on Auto labels or add your own in Results → Labels. ") + ((D.picLabels === "beside") ? "bubbles in columns left and right of the model, arrows to each point." : "bubbles next to their points, without overlaps.")}</div>
      <div class="btnrow"><button class="btn" id="bClose">Close</button><button class="btn primary" id="bSave">Save image</button></div>`, (root) => {
      const set = (fn) => { fn(); saveDisp(); photoSheet(); };
      root.querySelectorAll("[data-pr]").forEach((b) => b.onclick = () => set(() => { D.picRes = b.dataset.pr; }));
      root.querySelectorAll("[data-pa]").forEach((b) => b.onclick = () => set(() => { D.picAspect = b.dataset.pa; }));
      root.querySelector("#ptitle").onchange = (e) => { D.picTitle = e.target.checked; saveDisp(); };
      root.querySelector("#pbar").onchange = (e) => { D.picBar = e.target.checked; saveDisp(); };
      root.querySelectorAll("[data-pl]").forEach((b) => b.onclick = () => set(() => { D.picLabels = b.dataset.pl; }));
      root.querySelector("#bClose").onclick = closeSheet;
      root.querySelector("#bSave").onclick = async () => {
        busy(true, `Rendering ${W} × ${H} image…`); await sleep(40);
        try { const c = renderPicture(W, H); const how = await exportPicture(c); busy(false); closeSheet(); toast(how === "shared" ? "Choose where to save the picture" : "Image saved to Downloads"); }
        catch (e) { busy(false); toast("Could not save the image: " + e.message, true, 5000); }
      };
    });
  }

  // ---------------------------------------------------------- mesh controls (refinement)
  // mesh controls of the sketch, completed with defaults IN PLACE (sheets keep a reference to this object)
  const MC = () => { const d = FS.defaultMeshControls(); if (!st.sk.mesh) st.sk.mesh = d; else for (const k in d) if (st.sk.mesh[k] === undefined) st.sk.mesh[k] = d[k]; return st.sk.mesh; };
  function drawMeshControls() {
    const mc = MC(), hg = st.sk.physics.h, col = "#ef6c00";
    ctx.save(); ctx.lineWidth = 2; ctx.font = "600 12px system-ui"; ctx.textBaseline = "middle";
    const label = (x, y, t) => { const w = ctx.measureText(t).width + 10; ctx.fillStyle = "rgba(255,255,255,.9)"; ctx.fillRect(x - 5, y - 9, w, 18); ctx.fillStyle = col; ctx.fillText(t, x, y); };
    mc.zones.forEach((z, i) => {
      ctx.strokeStyle = col; ctx.setLineDash([7, 5]); ctx.fillStyle = "rgba(239,108,0,.10)"; ctx.beginPath();
      if (z.type === "circle") ctx.arc(V.sx(z.c[0]), V.sy(z.c[1]), z.r * V.s, 0, 7);
      else if (z.type === "poly") { z.pts.forEach((q, k) => ctx[k ? "lineTo" : "moveTo"](V.sx(q[0]), V.sy(q[1]))); ctx.closePath(); }
      else ctx.rect(V.sx(Math.min(z.a[0], z.b[0])), V.sy(Math.max(z.a[1], z.b[1])), Math.abs(z.b[0] - z.a[0]) * V.s, Math.abs(z.b[1] - z.a[1]) * V.s);
      ctx.fill(); ctx.stroke(); ctx.setLineDash([]);
      const lx = z.type === "circle" ? V.sx(z.c[0]) + z.r * V.s * 0.72 : z.type === "poly" ? V.sx(Math.max(...z.pts.map((q) => q[0]))) + 4 : V.sx(Math.max(z.a[0], z.b[0])) + 4;
      const ly = z.type === "circle" ? V.sy(z.c[1]) - z.r * V.s * 0.72 : z.type === "poly" ? V.sy(Math.max(...z.pts.map((q) => q[1]))) : V.sy(Math.max(z.a[1], z.b[1]));
      label(lx, ly, `R${i + 1} h=${fU(z.h, "length", 3)}`);
    });
    const pt = (p, h0, g, tag) => {
      const X = V.sx(p[0]), Y = V.sy(p[1]); ctx.strokeStyle = col; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(X - 7, Y - 7); ctx.lineTo(X + 7, Y + 7); ctx.moveTo(X + 7, Y - 7); ctx.lineTo(X - 7, Y + 7); ctx.stroke();
      const rg = (hg - h0) / Math.max(g, 1e-6);                 // radius where the grading reaches the global size
      if (rg > 0) { ctx.setLineDash([3, 4]); ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(X, Y, rg * V.s, 0, 7); ctx.stroke(); ctx.setLineDash([]); }
      if (tag) label(X + 9, Y - 12, tag);
    };
    mc.points.forEach((q, i) => pt(q.p, +q.h0, +(q.g == null ? mc.growth : q.g), `P${i + 1} h0=${fU(q.h0, "length", 3)}`));
    if (mc.autoCorners && st.sk.entities.length) {
      try {
        const cs = FS.singularCorners(st.sk), h0 = hg * mc.cornerRatio;
        cs.forEach((c) => pt(c, h0, mc.cornerGrowth, ""));
      } catch (e) { /* open sketch: no corners */ }
    }
    // placement preview
    const P = st.meshPlace, q = st.placing && st.placing.p;
    if (P && P.kind === "poly" && P.pts.length) {
      ctx.strokeStyle = col; ctx.setLineDash([6, 5]); ctx.beginPath();
      P.pts.forEach((a, k) => ctx[k ? "lineTo" : "moveTo"](V.sx(a[0]), V.sy(a[1]))); if (q) ctx.lineTo(V.sx(q[0]), V.sy(q[1]));
      ctx.stroke(); ctx.setLineDash([]);
      for (const a of P.pts) { ctx.fillStyle = col; ctx.beginPath(); ctx.arc(V.sx(a[0]), V.sy(a[1]), 4, 0, 7); ctx.fill(); }
    } else if (P && P.pts.length && q) {
      ctx.strokeStyle = col; ctx.setLineDash([6, 5]); ctx.beginPath();
      const a = P.pts[0];
      if (P.kind === "circle") ctx.arc(V.sx(a[0]), V.sy(a[1]), Math.hypot(q[0] - a[0], q[1] - a[1]) * V.s, 0, 7);
      else ctx.rect(Math.min(V.sx(a[0]), V.sx(q[0])), Math.min(V.sy(a[1]), V.sy(q[1])), Math.abs(V.sx(q[0]) - V.sx(a[0])), Math.abs(V.sy(q[1]) - V.sy(a[1])));
      ctx.stroke(); ctx.setLineDash([]);
    }
    ctx.restore();
  }
  function startMeshPlace(kind) { if (st.tab !== "mesh") setTab("mesh"); st.meshPlace = { kind, pts: [] }; closeSheet(); buildToolbar(); render(); }
  function finishPoly() {
    const P = st.meshPlace; if (!P || P.kind !== "poly") return;
    if (P.pts.length < 3) return toast("A polygon region needs at least 3 corners", true);
    const mc = MC(), hg = st.sk.physics.h;
    st.meshPlace = null; buildToolbar();
    snapshot(); mc.zones.push({ type: "poly", pts: P.pts.map((q) => q.slice()), h: +(hg / 4).toPrecision(3) }); changed(true);
    zoneSheet("zones", mc.zones.length - 1); render();
  }
  function meshPlacePoint(p) {
    const P = st.meshPlace; if (!P) return;
    P.pts.push(p);
    const mc = MC(), hg = st.sk.physics.h;
    let item = null;
    if (P.kind === "poly") {
      if (P.pts.length > 3 && Math.hypot(V.sx(p[0]) - V.sx(P.pts[0][0]), V.sy(p[1]) - V.sy(P.pts[0][1])) < 14) { P.pts.pop(); finishPoly(); return; }
      buildToolbar(); render(); return;
    }
    if (P.kind === "point") item = ["points", { p: p.slice(), h0: +(hg / 8).toPrecision(3), g: 0.25, R: null }];
    else if (P.kind === "circle" && P.pts.length === 2) { const r = Math.hypot(p[0] - P.pts[0][0], p[1] - P.pts[0][1]); if (r > 0) item = ["zones", { type: "circle", c: P.pts[0].slice(), r: +r.toPrecision(6), h: +(hg / 4).toPrecision(3) }]; }
    else if (P.kind === "rect" && P.pts.length === 2) { const [a, b] = P.pts; if (a[0] !== b[0] && a[1] !== b[1]) item = ["zones", { type: "rect", a: [Math.min(a[0], b[0]), Math.min(a[1], b[1])], b: [Math.max(a[0], b[0]), Math.max(a[1], b[1])], h: +(hg / 4).toPrecision(3) }]; }
    if (item || (P.kind !== "point" && P.pts.length >= 2)) {
      st.meshPlace = null; buildToolbar();
      if (item) { snapshot(); mc[item[0]].push(item[1]); changed(true); zoneSheet(item[0], mc[item[0]].length - 1); }
    }
    render();
  }
  function estimateNow() { try { FS.ensureModel(st.sk); return FS.estimateElements(st.sk, st.sk.physics.h); } catch (e) { return 0; } }
  // big meshes: draw the full wireframe only when the view is still, outline while panning/zooming
  function drawMeshFast(cells) {
    const m = st.mesh;
    if (m.nt < 40000) { FS.drawMesh(ctx, V, m, cells); return; }
    const key = V.key() + "|" + m.nt;
    if (st.meshImg && st.meshImg.key === key) { ctx.drawImage(st.meshImg.c, 0, 0, V.W, V.H); return; }
    clearTimeout(st.meshTimer);
    st.meshTimer = setTimeout(() => {
      const c = document.createElement("canvas"); c.width = cv.width; c.height = cv.height;
      const g = c.getContext("2d"); g.setTransform(V.dpr, 0, 0, V.dpr, 0, 0); FS.drawMesh(g, V, m, cells);
      st.meshImg = { key, c }; render();
    }, 160);
  }
  // element-size map (size field) with a log colour scale and the range in length units
  function drawSizeMap() {
    let F; try { FS.ensureModel(st.sk); F = FS.sizeField(st.sk, st.sk.physics.h); } catch (e) { return; }
    let R; try { R = FS.regions(st.sk); } catch (e) { return; }
    const step = 7, lut = FS.lutBanded("viridis", 0, 0), lo = Math.log(F.hmin), hi = Math.log(st.sk.physics.h);
    for (let y = 0; y < V.H; y += step) for (let x = 0; x < V.W; x += step) {
      const wx = V.wx(x + step / 2), wy = V.wy(y + step / 2), f = R.face(wx, wy);
      if (f < 0 || R.faces[f].kind === "void") continue;
      const t = hi > lo ? (Math.log(F.at(wx, wy)) - lo) / (hi - lo) : 1, i = Math.max(0, Math.min(255, Math.round(t * 255)));
      ctx.fillStyle = `rgba(${lut[3 * i]},${lut[3 * i + 1]},${lut[3 * i + 2]},.55)`; ctx.fillRect(x, y, step, step);
    }
    st.sizeRange = [F.hmin, st.sk.physics.h];
  }
  /* refine by radius: arcs and circles with r <= limit get an edge size h = r x factor */
  function radiiSheet() {
    const curved = st.sk.entities.filter((e) => e.kind === "arc" || e.kind === "circle");
    const fac = st.radFac || 0.125, lim = st.radLim == null ? Infinity : st.radLim;
    st.nextHL = { a: curved };
    openSheet(`<h2>Refine by radius</h2><div class="sub">Arcs and circles get an edge size proportional to their radius, h = r × factor, so small radii (fillets, holes, wires) are resolved. The mesh grows away from them at the growth rate.</div>
      <h3>Factor</h3>${chipRow("rf", [["0.25", "r/4"], ["0.125", "r/8"], ["0.0625", "r/16"], ["0.03125", "r/32"]], String(fac))}
      <div class="row">${inpU("rl", "Only radii up to (blank = all)", isFinite(lim) ? lim : "", "length")}</div>
      <div class="list">${curved.map((e) => `<div data-hl="${e.id}" style="display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px solid var(--line)"><span>#${e.id} ${e.kind} r = ${fU(e.r, "length")}</span><span class="meta">${e.h ? "h = " + fU(e.h, "length") : "global"}</span></div>`).join("") || '<p class="sub">No arcs or circles in this sketch.</p>'}</div>
      <div class="btnrow"><button class="btn" id="bClr">Clear radius sizes</button><button class="btn primary" id="bApply">Apply to ${curved.length} curve(s)</button></div>`, (root) => {
      root.querySelectorAll("[data-rf]").forEach((b) => b.onclick = () => { st.radFac = +b.dataset.rf; radiiSheet(); });
      root.querySelector("#rl").onchange = (e) => { const v = numU(e.target.value, "length"); st.radLim = v > 0 ? v : null; };
      root.querySelector("#bApply").onclick = () => {
        const L = st.radLim == null ? Infinity : st.radLim, hit = curved.filter((e) => e.r <= L);
        snapshot(); for (const e of hit) e.h = +(e.r * (st.radFac || 0.125)).toPrecision(4); changed(true);
        toast(`${hit.length} curve(s): h = r × ${st.radFac || 0.125}`); radiiSheet();
      };
      root.querySelector("#bClr").onclick = () => { snapshot(); for (const e of curved) e.h = null; changed(true); radiiSheet(); };
    });
  }
  /* refine at corners: every vertex where the outline turns by more than 15 degrees */
  function sketchCorners() {
    let R; try { R = FS.regions(st.sk); } catch (e) { return []; }
    const out = [];
    R.verts.forEach((v, i) => {
      const inc = R.pieces.filter((p) => p.a === i || p.b === i); if (inc.length < 2) return;
      const dirs = inc.map((p) => { const t = p.a === i ? p.t0 + 1e-4 * (p.t1 - p.t0) : p.t1 - 1e-4 * (p.t1 - p.t0), q = p.e.point(t); return Math.atan2(q[1] - v[1], q[0] - v[0]); });
      if (inc.length === 2) { let d = Math.abs(dirs[0] - dirs[1]); d = Math.min(d, 2 * Math.PI - d); if (Math.abs(d - Math.PI) < 15 * D2R) return; }
      out.push(v);
    });
    return out;
  }
  function cornersSheet() {
    const mc = MC(), cs = sketchCorners(), have = mc.points.filter((q) => q.tag === "corner").length, ratio = st.cornerRatio || 0.125;
    openSheet(`<h2>Refine corners</h2><div class="sub">Corners concentrate gradients (and are singular when re-entrant). A corner point grades the mesh radially, h(r) = h0 + g·r.</div>
      <label class="switch">Re-entrant corners automatically (${FS.singularCorners(st.sk).length} found)<input type="checkbox" id="mac" ${mc.autoCorners ? "checked" : ""}></label>
      <h3>All ${cs.length} corners of the sketch</h3>${chipRow("cr", [["0.25", "h0 = h/4"], ["0.125", "h/8"], ["0.0625", "h/16"], ["0.03125", "h/32"]], String(ratio))}
      <div class="sub">${have ? `${have} corner points set.` : "None set yet."} Size at each corner: ${fU(st.sk.physics.h * ratio, "length")}.</div>
      <div class="btnrow"><button class="btn" id="bClr">Remove corner points</button><button class="btn primary" id="bAdd">Refine all corners</button></div>`, (root) => {
      root.querySelector("#mac").onchange = (e) => { snapshot(); mc.autoCorners = e.target.checked; changed(true); cornersSheet(); };
      root.querySelectorAll("[data-cr]").forEach((b) => b.onclick = () => { st.cornerRatio = +b.dataset.cr; cornersSheet(); });
      root.querySelector("#bAdd").onclick = () => {
        snapshot(); mc.points = mc.points.filter((q) => q.tag !== "corner");
        for (const c of cs) mc.points.push({ p: c.slice(), h0: +(st.sk.physics.h * (st.cornerRatio || 0.125)).toPrecision(4), g: mc.cornerGrowth || 0.25, R: null, tag: "corner" });
        changed(true); toast(`${cs.length} corners refined`); cornersSheet();
      };
      root.querySelector("#bClr").onclick = () => { snapshot(); mc.points = mc.points.filter((q) => q.tag !== "corner"); changed(true); cornersSheet(); };
    });
  }
  function qualitySheet() {
    const m = st.mesh; if (!m) return toast("Generate the mesh first (Mesh)", true);
    const X = m.X, c = m.conn, ang = [], size = [];
    let a30 = 0;
    for (let e = 0; e < m.nt; e++) {
      const P = [0, 1, 2].map((k) => [X[2 * c[6 * e + k]], X[2 * c[6 * e + k] + 1]]);
      let mn = 180, L = 0;
      for (let k = 0; k < 3; k++) {
        const A = P[k], B = P[(k + 1) % 3], C = P[(k + 2) % 3], u = [B[0] - A[0], B[1] - A[1]], w = [C[0] - A[0], C[1] - A[1]];
        mn = Math.min(mn, Math.acos(Math.max(-1, Math.min(1, (u[0] * w[0] + u[1] * w[1]) / (Math.hypot(...u) * Math.hypot(...w))))) * R2D); L += Math.hypot(...u) / 3;
      }
      ang.push(mn); size.push(L); if (mn < 30) a30++;
    }
    const n2 = m.n2, dof = 3 * n2 + m.nv, meanA = ang.reduce((a, b) => a + b, 0) / ang.length;
    const smin = Math.min(...size), smax = Math.max(...size);
    let per = ""; try { const R = FS.regions(st.sk), cnt = new Map(); for (let e = 0; e < m.nt; e++) cnt.set(m.reg[e], (cnt.get(m.reg[e]) || 0) + 1); per = Array.from(cnt).map(([f, n]) => `<tr><td>Area ${f + 1}: ${R.faces[f] ? R.faces[f].mat.name : "?"}</td><td>${n.toLocaleString()}</td></tr>`).join(""); } catch (e) { }
    openSheet(`<h2>Mesh quality</h2><div class="sub">P2 (6-node) triangles. Minimum angles above 20 ° are good; the solver accepts any valid mesh.</div>
      <table class="kv"><tr><td>Elements</td><td>${m.nt.toLocaleString()}</td></tr><tr><td>Vertices / P2 nodes</td><td>${m.nv.toLocaleString()} / ${n2.toLocaleString()}</td></tr>
      <tr><td>Unknowns (flow + heat)</td><td>${dof.toLocaleString()}</td></tr><tr><td>Smallest / mean minimum angle</td><td>${fU(Math.min(...ang), "angle", 3)} / ${fU(meanA, "angle", 3)}</td></tr>
      <tr><td>Elements with an angle below 30 °</td><td>${fU(100 * a30 / m.nt, "ratio", 3)} %</td></tr><tr><td>Element size (mean edge) min / max</td><td>${fU(smin, "length")} / ${fU(smax, "length")}</td></tr>${per}</table>
      <h3>Element sizes (log scale)</h3><canvas id="qh" style="width:100%;height:120px"></canvas>
      <div class="btnrow"><button class="btn primary" id="bOk">Close</button></div>`, (root) => {
      root.querySelector("#bOk").onclick = closeSheet;
      const cvh = root.querySelector("#qh"), dpr = window.devicePixelRatio || 1, W = cvh.clientWidth, H = cvh.clientHeight; cvh.width = W * dpr; cvh.height = H * dpr;
      const g = cvh.getContext("2d"); g.scale(dpr, dpr);
      const nb = 24, lo = Math.log(smin), hi = Math.log(smax) + 1e-12, bins = new Array(nb).fill(0);
      for (const v of size) bins[Math.min(nb - 1, Math.floor((Math.log(v) - lo) / (hi - lo) * nb))]++;
      const bm = Math.max(...bins), bw = (W - 10) / nb;
      g.fillStyle = "#1e88e5"; bins.forEach((b, i) => { const h = (H - 26) * b / bm; g.fillRect(5 + i * bw + 1, H - 20 - h, bw - 2, h); });
      g.fillStyle = "#5d6b7a"; g.font = "11px system-ui"; g.fillText(fU(smin, "length"), 5, H - 6); g.textAlign = "right"; g.fillText(fU(smax, "length"), W - 5, H - 6);
    });
  }
  function refineSheet() {
    const mc = MC(), p = st.sk.physics, hg = p.h;
    const chips = (grp, opts, cur) => `<div class="chips">${opts.map(([k, l]) => `<button class="chip ${String(k) === String(cur) ? "on" : ""}" data-${grp}="${k}">${l}</button>`).join("")}</div>`;
    const rows = mc.zones.map((z, i) => `<button data-zone="${i}"><span class="swatch" style="background:#ef6c00"></span><span>R${i + 1} · ${{ circle: "circle", rect: "box", poly: "polygon" }[z.type]}</span><span class="meta">h = ${fU(z.h, "length")}</span></button>`).join("") +
      mc.points.map((q, i) => `<button data-pt="${i}"><span class="swatch" style="background:#ef6c00"></span><span>P${i + 1} · singularity point</span><span class="meta">h0 = ${fU(q.h0, "length")}, g = ${fU(q.g == null ? mc.growth : q.g, "ratio")}</span></button>`).join("");
    const edges = st.sk.entities.filter((e) => e.h);
    let corners = 0; try { corners = FS.singularCorners(st.sk).length; } catch (e) { }
    const est = estimateNow();
    st.nextHL = { a: edges };
    openSheet(`<h2>Mesh refinement</h2><div class="sub">Element size everywhere is the smallest of the rules below; sizes grow smoothly at the growth rate.</div>
      <h3>Global</h3>${sliderU("mh", "Element size h", hg, "length", st.sk.scale() / 2000, st.sk.scale() / 5, "largest elements", true)}${sliderU("mg", "Growth rate", mc.growth, "ratio", 0.05, 2, "size gain per unit distance")}
      ${chips("mgc", [[0.15, "Gentle 0.15"], [0.3, "Normal 0.3"], [0.5, "Fast 0.5"]], mc.growth)}
      <h3>Singular corners (automatic)</h3>
      <label class="switch">Refine re-entrant corners radially (${corners} found)<input type="checkbox" id="mac" ${mc.autoCorners ? "checked" : ""}></label>
      <div class="sub">Size at the corner = ratio × h, growing as h0 + g·r with the distance r.</div>
      ${chips("mcr", [[0.5, "½ h"], [0.25, "¼ h"], [0.125, "⅛ h"], [0.0625, "1⁄16 h"]], mc.cornerRatio)}
      <div class="row">${inpU("mcg", "Corner growth g", mc.cornerGrowth, "ratio")}</div>
      <h3>Refinement regions & points</h3>
      <div class="btnrow" style="margin-top:4px"><button class="btn" id="addC">+ Circle</button><button class="btn" id="addR">+ Box</button><button class="btn" id="addP">+ Point</button></div>
      <div class="sub">Tap the canvas to place it (snaps to corners and points), then set its size. A point grades the mesh with the radius: h(r) = h0 + g·r.</div>
      <div class="list">${rows || '<p class="sub">None yet.</p>'}</div>
      <h3>Near walls (boundary layers)</h3>${chipRow("mwr", [["0", "Off"], ["0.5", "h/2"], ["0.25", "h/4"], ["0.125", "h/8"]], String(mc.wallRefine || 0))}
      <div class="sub">Smaller elements along every no-slip wall, growing back to the global size: resolves velocity and thermal boundary layers (wall shear, heat flux).</div>
      <h3>Edge sizes</h3><div class="sub">${edges.length ? '<div class="list">' + edges.map((e) => `<div data-hl="${e.id}" style="padding:8px 0;border-bottom:1px solid var(--line)">#${e.id} ${e.kind}: h = ${fU(e.h, "length")}</div>`).join("") + "</div>" : "None. Set an edge size in the Setup tab (tap an edge → Mesh)."}</div>
      ${devSection(true)}
      <h3>Mesh</h3><div class="sub">${st.mesh ? `Current mesh: ${st.mesh.nt} elements · min angle ${fU(st.mesh.minAngle, "angle", 3)} · ${cellText()}` : "Not meshed yet."} With these sizes expect ≈ ${est.toLocaleString()} elements (≈ ${(est * 6.5).toLocaleString()} unknowns for flow + heat)${est > 60000 ? ". <b>Very fine:</b> meshing works up to about 2.5 million elements; solving more than about 50 000 elements is slow on a phone." : "."}</div>
      <div class="btnrow"><button class="btn" id="bClose">Close</button><button class="btn primary" id="bMesh">Mesh now</button></div>`, (root) => {
      const set = (fn) => { snapshot(); fn(); changed(true); refineSheet(); };
      bindDevSection(root, refineSheet);
      root.querySelector("#mh").onchange = (e) => { const v = numU(e.target.value, "length"); if (v > 0) set(() => { p.h = v; }); };
      root.querySelector("#mg").onchange = (e) => { const v = num(e.target.value); if (v > 0) set(() => { mc.growth = Math.min(2, Math.max(0.05, v)); }); };
      root.querySelectorAll("[data-mgc]").forEach((b) => b.onclick = () => set(() => { mc.growth = +b.dataset.mgc; }));
      root.querySelector("#mac").onchange = (e) => set(() => { mc.autoCorners = e.target.checked; });
      root.querySelectorAll("[data-mwr]").forEach((b) => b.onclick = () => set(() => { mc.wallRefine = +b.dataset.mwr; }));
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
    const blend = `${inpU("zb", "Blend rate", z.blend == null ? "" : z.blend, "ratio", "blank = global growth")}`;
    if (kind === "points") { body = `<div class="row">${inpU("zx", "x", z.p[0], "length")}${inpU("zy", "y", z.p[1], "length")}</div><div class="row">${inpU("zh0", "Size at point h0", z.h0, "length")}${inpU("zg", "Growth g", z.g == null ? mc.growth : z.g, "ratio")}${inpU("zR", "Radius R", z.R == null ? "" : z.R, "length", "blank = unlimited")}</div>`; fields = ["zx", "zy", "zh0", "zg", "zR"]; }
    else if (z.type === "circle") { body = `<div class="row">${inpU("zx", "Centre x", z.c[0], "length")}${inpU("zy", "Centre y", z.c[1], "length")}${inpU("zr", "Radius", z.r, "length")}</div>${sliderU("zh", "Element size inside", z.h, "length", st.sk.scale() / 5000, st.sk.physics.h, "", true)}<div class="row">${blend}</div>`; fields = ["zx", "zy", "zr", "zh", "zb"]; }
    else if (z.type === "poly") { body = `<div class="sub">${z.pts.length} corners: ${z.pts.map(pt2).join(", ")}</div><div class="row">${inpU("zh", "Element size inside", z.h, "length")}${blend}</div>`; fields = ["zh", "zb"]; }
    else { body = `<div class="row">${inpU("zx0", "x min", z.a[0], "length")}${inpU("zy0", "y min", z.a[1], "length")}</div><div class="row">${inpU("zx1", "x max", z.b[0], "length")}${inpU("zy1", "y max", z.b[1], "length")}</div><div class="row">${inpU("zh", "Element size inside", z.h, "length")}${blend}</div>`; fields = ["zx0", "zy0", "zx1", "zy1", "zh", "zb"]; }
    const title = kind === "points" ? `Refinement point P${i + 1}` : `Mesh region R${i + 1} (${{ circle: "circle", rect: "box", poly: "polygon" }[z.type]})`;
    openSheet(`<h2>${title}</h2><div class="sub">${kind === "points" ? "Elements grow with the distance r from the point: h(r) = h0 + g·r, up to the global size; R limits the reach." : "Inside: the given size. Outside it blends to the surrounding size at the blend rate (size gain per unit distance; blank = global growth)."}</div>${body}
      <div class="btnrow"><button class="btn danger" id="bDel">Delete</button><button class="btn" id="bBack">Back</button><button class="btn primary" id="bOk">Done</button></div>`, (root) => {
      const g = (id) => { const el = root.querySelector("#" + id); return el ? numU(el.value, id === "zg" || id === "zb" ? "ratio" : "length") : null; };
      fields.forEach((id) => root.querySelector("#" + id).onchange = () => {
        snapshot();
        if (fields.includes("zb")) { const b = g("zb"); z.blend = b > 0 ? Math.min(2, b) : null; }
        if (kind === "points") { z.p = [g("zx"), g("zy")]; if (g("zh0") > 0) z.h0 = g("zh0"); if (g("zg") > 0) z.g = g("zg"); const R = g("zR"); z.R = R > 0 ? R : null; }
        else if (z.type === "poly") { if (g("zh") > 0) z.h = g("zh"); }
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
  /* ---- labels on the result plot: automatic labels and your own, drawn as bubbles with leader arrows */
  const labelFmt = (v, q) => fU(v, q, 3);
  function labelValue(p) {          // the shown field's value at a point, for "show the value" labels
    const s = st.solver, f = st.field; if (!s || !s.locate(p[0], p[1])) return "";
    if (f === "speed") { const u = s.evaluate(p[0], p[1], "u"), v = s.evaluate(p[0], p[1], "v"); return "|u| = " + fU(Math.hypot(u, v), "velocity"); }
    const val = s.evaluate(p[0], p[1], f); if (!isFinite(val)) return "";
    return ({ T: "T = ", p: "p = ", u: "u = ", v: "v = ", vort: "ω = ", diss: "Φ = " })[f] + fU(val, FIELD_Q[f], 3);
  }
  /* energy loss of a duct between two cuts: mean speed through the inlet cut and the loss coefficient
     K = Δp₀ / (½ρŪ²), the drop in total pressure p + ½ρ|u|² in units of the inlet's dynamic pressure */
  function lossText(L) {
    const A = cutStats(L.inlet[0], L.inlet[1]), B = cutStats(L.outlet[0], L.outlet[1]), K = (A.p0 - B.p0) / (0.5 * A.rho * A.U * A.U);
    return `loss K = ${isFinite(K) ? K.toFixed(1) : "–"}`;
  }
  /* mean speed through a cut across a duct (flow rate / width) and the flux-weighted total pressure */
  function cutStats(a, b) {
    const s = st.solver, n = 24, cut = (a, b) => {
      let q = 0, p0 = 0, w = 0, rho = 0; const tx = b[0] - a[0], ty = b[1] - a[1], len = Math.hypot(tx, ty), nx = ty / len, ny = -tx / len;
      for (let i = 0; i < n; i++) {
        const x = a[0] + (i + 0.5) / n * tx, y = a[1] + (i + 0.5) / n * ty, u = s.evaluate(x, y, "u"), v = s.evaluate(x, y, "v"), p = s.evaluate(x, y, "p"), e = s.elemAt(x, y);
        if (!isFinite(u) || !isFinite(p) || e < 0) continue; const r = s.E.rho[e];
        q += (u * nx + v * ny) * len / n; p0 += (p + 0.5 * r * (u * u + v * v)) * (u * nx + v * ny); w += u * nx + v * ny; rho = r;
      }
      let ps = 0, m = 0; for (let i = 0; i < n; i++) { const p = s.evaluate(a[0] + (i + 0.5) / n * tx, a[1] + (i + 0.5) / n * ty, "p"); if (isFinite(p)) { ps += p; m++; } }
      return { U: Math.abs(q) / len, p0: w ? p0 / w : 0, p: m ? ps / m : 0, rho };   // flux-weighted total pressure; mean static pressure
    };
    return cut(a, b);
  }
  function plotLabelItems() {
    const s = st.solver, items = [];
    if (st.disp.autoLabels) {
      const key = [s.frame || 0, s.info && s.info.time, st.sk.units && st.sk.units.system, JSON.stringify(st.sk.units && st.sk.units.over)].join("|");
      if (!st.autoLab || st.autoLab.s !== s || st.autoLab.key !== key) { let L = []; try { L = FS.autoLabels(st.sk, s, labelFmt); } catch (e) { L = []; } st.autoLab = { s, key, L }; }
      items.push(...st.autoLab.L);
    }
    for (const l of st.sk.labels || []) {
      let v = l.value ? labelValue(l.p) : "";
      if (l.meanU) v = "Ū = " + fU(cutStats(l.meanU[0], l.meanU[1]).U, "velocity", 3) + (v ? " · " + v : "");
      if (l.loss) v += (v ? " · " : "") + lossText(l.loss);
      if (l.dp) {      // pressure drop between two cuts, and as a multiple of another label's drop (ref: its index)
        const D = (d) => cutStats(d.inlet[0], d.inlet[1]).p - cutStats(d.outlet[0], d.outlet[1]).p, dp = D(l.dp), R = l.dp.ref != null && st.sk.labels[l.dp.ref] && st.sk.labels[l.dp.ref].dp;
        v += (v ? " · " : "") + "Δp = " + fU(dp, "pressure", 3) + (R ? " = " + (dp / D(R)).toFixed(1) + " × " + (l.dp.refName || "pipe") : "");
      }
      if (l.value && st.raster && st.raster.part) { const o = dispOpts(s), L = s.locate(l.p[0], l.p[1]); if (L && o.parts) { const r = o.parts.R[o.parts.of[L[0]]]; v += (v ? " · " : "") + "scale " + fF(Math.abs(r[0]) < 1e-3 * Math.abs(r[1]) ? 0 : r[0], st.field, 3) + " … " + fF(r[1], st.field, 3); } }
      items.push({ p: l.p, title: l.text || (v ? "" : "Label"), body: l.text ? v : "", kind: "custom" });
      if (!l.text && v) items[items.length - 1].title = v;
    }
    return items;
  }
  function drawPlotLabels() {
    const items = plotLabelItems(); st.labelLayout = null; if (!items.length) return;
    const sr = $("cv").getBoundingClientRect(), rel = (id) => { const e = $(id); if (!e || e.classList.contains("hidden")) return null; const r = e.getBoundingClientRect(); return r.width ? [r.left - sr.left, r.top - sr.top, r.right - sr.left, r.bottom - sr.top] : null; };
    const avoid = ["colorbar", "btnFit", "hint", "probe"].map(rel).filter(Boolean);
    const [lo, hi] = st.sk.bbox(), soft = [V.sx(lo[0]), V.sy(hi[1]), V.sx(hi[0]), V.sy(lo[1])];
    const kk = Math.min(V.W, V.H) < 500 ? 0.88 : 1;                 // phones: slightly smaller bubbles
    const L = FS.layoutLabelsNear(ctx, items, V, [6, 6, V.W - 6, V.H - 6], avoid, kk, soft);
    FS.drawLabelBubbles(ctx, L.placed, kk); st.labelLayout = L;
  }
  function labelsSheet(edit) {
    const s = st.solver; if (!s) return toast("Solve first", true);
    const Ls = st.sk.labels || [], hid = st.labelLayout ? st.labelLayout.hidden : 0;
    openSheet(`<h2>Labels</h2><div class="sub">Explanation bubbles with arrows on the result plot. They are kept with the sketch and can be included when you save a picture (Picture → Labels).</div>
      <label class="switch">Auto labels: hottest and coldest point, fastest flow, each heated or solid part, inlets and outlets<input type="checkbox" id="lauto" ${st.disp.autoLabels ? "checked" : ""}></label>
      <h3>Your labels</h3>
      ${Ls.length ? `<div class="list">${Ls.map((l, i) => `<div class="field" style="border-bottom:1px solid var(--line);padding-bottom:8px"><label for="lt${i}">Label ${i + 1} at ${pt2(l.p)}</label><input id="lt${i}" type="text" maxlength="80" placeholder="Text (blank = the value only)" value="${(l.text || "").replace(/"/g, "&quot;")}">
        <label class="switch">Add the value of the shown field (${labelValue(l.p) || "–"})<input type="checkbox" data-lval="${i}" ${l.value ? "checked" : ""}></label><button class="chip" data-ldel="${i}">Delete</button></div>`).join("")}</div>` : '<p class="sub">None yet.</p>'}
      ${hid ? `<div class="sub">${hid} label${hid > 1 ? "s" : ""} did not fit on screen: zoom in, or save a picture with the labels beside the plot.</div>` : ""}
      <div class="btnrow grid2"><button class="btn primary" id="lAdd">Add label: tap the plot</button><button class="btn" id="lClr" ${Ls.length ? "" : "disabled"}>Delete all mine</button><button class="btn" id="lPic">Picture with labels</button><button class="btn" id="lOk">Done</button></div>`, (root) => {
      root.querySelector("#lauto").onchange = (e) => { st.disp.autoLabels = e.target.checked; saveDisp(); buildToolbar(); render(); labelsSheet(); };
      Ls.forEach((l, i) => {
        const t = root.querySelector("#lt" + i); t.onchange = () => { snapshot(); l.text = t.value.trim(); autosave(); render(); };
        t.oninput = () => { l.text = t.value.trim(); render(); };
      });
      root.querySelectorAll("[data-lval]").forEach((b) => b.onchange = () => { const l = Ls[+b.dataset.lval]; l.value = b.checked; autosave(); render(); });
      root.querySelectorAll("[data-ldel]").forEach((b) => b.onclick = () => { snapshot(); Ls.splice(+b.dataset.ldel, 1); autosave(); buildToolbar(); render(); labelsSheet(); });
      root.querySelector("#lAdd").onclick = () => { st.placeLabel = true; closeSheet(); buildToolbar(); render(); toast("Tap the point you want to label"); };
      root.querySelector("#lClr").onclick = () => { snapshot(); st.sk.labels = []; autosave(); buildToolbar(); render(); labelsSheet(); };
      root.querySelector("#lPic").onclick = () => { if (st.disp.picLabels === "none" || !st.disp.picLabels) { st.disp.picLabels = "beside"; saveDisp(); } photoSheet(); };
      root.querySelector("#lOk").onclick = closeSheet;
      if (edit != null) { const t = root.querySelector("#lt" + edit); if (t) { t.scrollIntoView({ block: "center" }); t.focus(); } }
    });
  }

  /* temperature against time for every heated / solid area (transient analysis) */
  const SERIES_COL = ["#e53935", "#1e88e5", "#43a047", "#fb8c00", "#8e24aa", "#00897b", "#6d4c41", "#3949ab", "#c0ca33", "#d81b60", "#546e7a", "#00acc1"];
  function historySheet() {
    const s = st.solver, H = s && s.history; if (!H || !s.heat) return toast("Run a transient analysis first (Solve tab → Physics → Analysis)", true);
    const last = H.t.length - 1, A = H.areas;
    const t63 = (a) => { if (a.steady == null) return null; const T0 = a.T[0], tgt = T0 + 0.632 * (a.steady - T0); for (let k = 1; k <= last; k++) if (a.T[k] >= tgt) return H.t[k - 1] + (H.t[k] - H.t[k - 1]) * (tgt - a.T[k - 1]) / (a.T[k] - a.T[k - 1] || 1); return null; };
    const rows = A.map((a, k) => `<tr><td><span class="swatch" style="display:inline-block;background:${SERIES_COL[k % 12]}"></span> ${a.name}</td><td>${fU(a.T[last], "temperature")}</td><td>${a.steady != null ? fU(a.steady, "temperature") : "–"}</td><td>${t63(a) != null ? fU(t63(a), "time") : "–"}</td></tr>`).join("");
    const csv = "t," + A.map((a) => a.name.replace(/,/g, " ")).join(",") + "\n" + H.t.map((t, k) => [t].concat(A.map((a) => a.T[k])).map((v) => +(+v).toPrecision(8)).join(",")).join("\n");
    openSheet(`<h2>Temperature vs time</h2><div class="sub">Highest temperature in each area, ${H.t.length - 1} time steps to t = ${fU(H.t[last], "time")}${s.info.transient === "thermal" ? "; flow frozen at the steady state" : ""}. Dashed: steady state.</div>
      <canvas id="hplot" style="width:100%;height:220px;border:1px solid var(--line);border-radius:10px"></canvas>
      <table class="kv"><tr><td><b>Area</b></td><td><b>T at end</b></td><td><b>Steady</b></td><td><b>τ (63 %)</b></td></tr>${rows}</table>
      <div class="btnrow"><button class="btn" id="bCopy">Copy CSV</button><button class="btn primary" id="bOk">Close</button></div>`, (root) => {
      root.querySelector("#bCopy").onclick = () => copyText(csv);
      root.querySelector("#bOk").onclick = closeSheet;
      plotSeries(root.querySelector("#hplot"), H.t, A.map((a, k) => ({ v: a.T, steady: a.steady, col: SERIES_COL[k % 12] })), "temperature");
    });
  }
  function plotSeries(c, t, S, q) {      // temperature (or any quantity q) against time, one line per area; dashed = steady state
    const ser = S.map((x) => ({ pts: x.v.map((v, k) => [t[k], v]), col: x.col }));
    chart(c, ser, { xq: "time", yq: q, xl: "time t", yl: q === "temperature" ? "T" : (U.QNAME[q] || ""), xr: [Math.min(0, t[0] || 0), t[t.length - 1] || 1],
      hlines: S.filter((x) => isFinite(x.steady)).map((x) => ({ y: x.steady, col: x.col })) });
  }
  function plotLine(c, res) {           // a field along a probe line against the distance s from its start
    const q = FIELD_Q[res.f] || "ratio", info = FS.FIELD_INFO[res.f];
    chart(c, [{ pts: res.rows.map((r) => [r[0], r[3]]), col: "#1e88e5" }], { xq: "length", yq: q, xl: "distance along the line s", yl: info ? info.label : ({ qn: "wall heat flux q″", tau: "wall shear stress τ" })[res.f] || res.f, xr: [0, res.len] });
  }

  // round grid steps in the current length unit, scaled to the drawing
  function gridChoices() {
    const sc = U.toDisp(st.sk.entities.length ? st.sk.scale() : 1 / V.s * 300, "length"), base = FS.niceStep(sc / 200);
    return [1, 2, 5, 10, 20, 50].map((k) => +U.fromDisp(+(base * k).toPrecision(6), "length").toPrecision(12));
  }
  function snapSave() { LS.set("fsm.snap", { grid: st.snapGrid, pts: st.snapPts, hv: st.hv }); }
  function snapSheet() {
    const g = st.snapGrid;
    openSheet(`<h2>Snapping</h2>
      <label class="switch">Snap to end / mid / centre points<input type="checkbox" id="sp" ${st.snapPts ? "checked" : ""}></label>
      <label class="switch">Lock horizontal / vertical lines<input type="checkbox" id="hv" ${st.hv ? "checked" : ""}></label>
      <h3>Grid snap</h3><div class="chips">${["off", "auto"].concat(gridChoices()).map((k) => `<button class="chip ${String(g) === String(k) ? "on" : ""}" data-g="${k}">${k === "auto" ? "Auto (zoom)" : k === "off" ? "Off" : fU(+k, "length")}</button>`).join("")}</div>
      <div class="row">${inpU("gc", "Custom grid step", "", "length")}</div>
      <div class="btnrow"><button class="btn primary" id="bOk">Done</button></div>`, (root) => {
      root.querySelector("#sp").onchange = (e) => { st.snapPts = e.target.checked; snapSave(); };
      root.querySelector("#hv").onchange = (e) => { st.hv = e.target.checked; snapSave(); };
      root.querySelectorAll("[data-g]").forEach((b) => b.onclick = () => { st.snapGrid = b.dataset.g; snapSave(); render(); snapSheet(); });
      root.querySelector("#gc").onchange = (e) => { const v = numU(e.target.value, "length"); if (v > 0) { st.snapGrid = String(v); snapSave(); render(); snapSheet(); } };
      root.querySelector("#bOk").onclick = closeSheet;
    });
  }

  function clearSheet() {
    openSheet(`<h2>Clear the sketch?</h2><div class="sub">All edges and boundary conditions are removed. Undo can bring them back.</div>
      <div class="btnrow"><button class="btn" id="bNo">Cancel</button><button class="btn danger" id="bYes">Clear all</button></div>`, (root) => {
      root.querySelector("#bNo").onclick = closeSheet;
      root.querySelector("#bYes").onclick = () => { snapshot(); const ph = st.sk.physics; st.sk = new FS.Sketch(); st.sk.physics = ph; st.sel = []; st.relSel = []; st.pts = []; closeSheet(); changed(); };
    });
  }

  const ANALYSIS = [["flow", "Flow & heat"], ["struct", "Structure (stress)"], ["mag", "Magnetic (motor)"], ["chem", "Chemistry (reaction–diffusion)"]];
  const setAnalysis = (k) => { snapshot(); const p = st.sk.physics; p.struct = Object.assign({ model: "stress", thickness: 0.01, gravity: false }, p.struct || {}, { on: k === "struct" }); p.mag = Object.assign({ L: 0.05, I: 0, mode: "q", poles: 10, slots: 12, turns: 20, Vdc: 48, nmax: 6000, fill: 0.45, Tcu: 80, center: [0, 0] }, p.mag || {}, { on: k === "mag" }); p.chem = Object.assign({ species: [], reactions: [], T: 298.15, tEnd: 60, dt: 0.5, every: 1, theta: 1 }, p.chem || {}, { on: k === "chem" }); st.solver = null; changed(false); buildToolbar(); physicsSheet(); };
  const isMag = () => !!(st.sk.physics.mag && st.sk.physics.mag.on), isStruct = () => !!(st.sk.physics.struct && st.sk.physics.struct.on), isChem = () => !!(st.sk.physics.chem && st.sk.physics.chem.on) && !isMag() && !isStruct();
  /* what the Chemistry Lab screens (chemui.js) use of the app */
  const chemCtx = () => ({ st, U, ANALYSIS, openSheet, closeSheet, snapshot, changed, toast, chipRow, inp, inpU, num, numU, fU, sliderU, devSection, doSolve, setAnalysis, applyUnits, buildToolbar, render, chart, copyText,
    setAreaKey, liveRefresh: () => { st.diag = st.solver.diagnostics(); render(); } });
  /* magnetic (motor) settings */
  function magPhysicsSheet() {
    const p = st.sk.physics, c = p.mag, g = c.gap || [0, 0];
    openSheet(`<h2>Physics</h2>
      <h3>Analysis</h3>${chipRow("anl", ANALYSIS, "mag")}
      <div class="sub">2D magnetostatics (vector potential A<sub>z</sub>) with nonlinear electrical steel, permanent magnets and coils. In Setup, tap an area to make it a <b>magnet</b> (radial or along an angle) or a <b>coil side</b> (phase A, B or C, direction, turns). The outer boundary is a flux line.</div>
      <h3>Machine</h3><div class="row">${inpU("mL", "Stack length", c.L, "length")}${inp("mP", "Poles", c.poles)}${inp("mQ", "Slots", c.slots)}</div>
      <h3>Current</h3>${chipRow("mmode", [["zero", "No load (magnets only)"], ["q", "q-axis (max torque per amp)"], ["angle", "At an angle"]], +c.I ? c.mode : "zero")}
      ${+c.I || c.mode !== "zero" ? `<div class="row">${inp("mI", "Phase current, peak [A]", c.I)}${c.mode === "angle" ? inpU("mA", "Current angle from q (electrical)", c.angle || 0, "angle") : ""}</div>` : ""}
      <h3>Air gap (for the torque)</h3><div class="row">${inpU("mg1", "Inner radius", g[0], "length")}${inpU("mg2", "Outer radius", g[1], "length")}</div><div class="sub">A ring inside the air gap, around the rotor centre (${fU(c.center[0], "length")}, ${fU(c.center[1], "length")}); torque by Arkkio's method.</div>
      <h3>Drive and efficiency map</h3><div class="row">${inp("mV", "DC bus [V]", c.Vdc)}${inp("mIm", "Max. current, peak [A]", c.Imax || 2 * (+c.I || 10))}${inp("mN", "Top speed [rpm]", c.nmax)}</div>
      <div class="row">${inp("mF", "Slot fill factor", c.fill)}${inpU("mT", "Copper temperature", 273.15 + (+c.Tcu || 80), "temperature")}</div>
      <h3>Mesh</h3>${sliderU("h", "Element size h", p.h, "length", st.sk.scale() / 2000, st.sk.scale() / 5, "the air gap needs several elements across: refine it in the Mesh tab", true)}${devSection(true)}
      <div class="btnrow"><button class="btn" id="bClose">Close</button><button class="btn primary" id="bSolve">Solve ▶</button></div>`, (root) => {
      root.querySelectorAll("[data-anl]").forEach((b) => b.onclick = () => setAnalysis(b.dataset.anl));
      root.querySelectorAll("[data-mmode]").forEach((b) => b.onclick = () => { snapshot(); c.mode = b.dataset.mmode; if (c.mode === "zero") c.I = 0; else if (!+c.I) c.I = 10; changed(false); magPhysicsSheet(); });
      const set = (id, fn) => { const el = root.querySelector("#" + id); if (el) el.onchange = () => { snapshot(); fn(el.value); changed(false); }; };
      set("mL", (v) => { const x = numU(v, "length"); if (x > 0) c.L = x; }); set("mP", (v) => { const x = Math.round(num(v)); if (x >= 2 && x <= 200) c.poles = x; else toast("Poles: 2 to 200", true); }); set("mQ", (v) => { const x = Math.round(num(v)); if (x >= 3 && x <= 600) c.slots = x; else toast("Slots: 3 to 600", true); });
      set("mI", (v) => { const x = num(v); if (x != null) c.I = x; }); set("mA", (v) => { const x = numU(v, "angle"); if (x != null) c.angle = x; });
      set("mg1", (v) => { const x = numU(v, "length"); if (x > 0) c.gap = [x, (c.gap || [0, 0])[1]]; }); set("mg2", (v) => { const x = numU(v, "length"); if (x > 0) c.gap = [(c.gap || [0, 0])[0], x]; });
      set("mV", (v) => { const x = num(v); if (x > 0) c.Vdc = x; }); set("mIm", (v) => { const x = num(v); if (x > 0) c.Imax = x; }); set("mN", (v) => { const x = num(v); if (x > 0) c.nmax = x; });
      set("mF", (v) => { const x = num(v); if (x > 0 && x < 1) c.fill = x; }); set("mT", (v) => { const x = numU(v, "temperature"); if (x > 0) c.Tcu = x - 273.15; });
      const hh = root.querySelector("#h"); if (hh) hh.onchange = () => { const v = numU(hh.value, "length"); if (v > 0) { snapshot(); p.h = v; changed(true); } };
      root.querySelector("#bClose").onclick = closeSheet; root.querySelector("#bSolve").onclick = () => { closeSheet(); doSolve(); };
    });
  }
  /* structural analysis settings: model, thickness, self weight */
  function structPhysicsSheet() {
    const p = st.sk.physics, c = p.struct;
    let R = null; try { R = FS.regions(st.sk); } catch (e) { }
    const solids = R ? Array.from(new Map(R.faces.filter((f) => f.kind === "solid").map((f) => [f.mat.name, f.mat])).values()) : [];
    const mrow = (m) => { const q = FS.mechProps(m); return `<tr><td><span class="swatch" style="display:inline-block;background:${FS.matColor(m)}"></span> ${m.name}</td><td>${q ? `E ${fU(q.E / 1e9, "ratio", 3)} GPa · ν ${q.nu} · σ<sub>y</sub> ${fU(q.sy / 1e6, "ratio", 3)} MPa` : "<b>no elastic data: edit its properties</b>"}</td></tr>`; };
    openSheet(`<h2>Physics</h2>
      <h3>Analysis</h3>${chipRow("anl", ANALYSIS, "struct")}
      <div class="sub">Linear-elastic static stress analysis of the solid areas (fluid areas are ignored). Supports and loads are set per edge in Setup: Fixed, Roller (slides along the edge), Displacement, Pressure, Traction, Force.</div>
      <h3>Model</h3>${chipRow("smod", [["stress", "Plane stress (thin plate)"], ["strain", "Plane strain (long part)"], ["axisym", "Axisymmetric (about x)"]], c.model)}
      <div class="sub">${{ stress: "A plate of the thickness below, loaded in its own plane: brackets, gussets, spanners.", strain: "A long prism with no axial strain: dams, tunnels, retaining walls, long pipes (per metre of length).", axisym: "A body of revolution about the x axis (y = radius): pressure vessels, shafts, discs, bolts; forces are totals round the axis." }[c.model]}</div>
      ${c.model === "stress" ? `<div class="row">${inpU("sth", "Thickness", c.thickness, "length")}</div>` : ""}
      <label class="switch">Self weight (gravity on the material)<input type="checkbox" id="sgr" ${c.gravity ? "checked" : ""}></label>
      ${solids.length ? `<h3>Solid materials</h3><table class="kv">${solids.map(mrow).join("")}</table><div class="sub">Typical handbook values for the grade; tap inside an area → Edit properties to change E, ν or the yield strength.</div>` : '<p class="sub"><b>No solid area yet</b>: tap inside an area in Setup and choose a metal, polymer or ceramic.</p>'}
      <h3>Mesh</h3>${sliderU("h", "Element size h", p.h, "length", st.sk.scale() / 2000, st.sk.scale() / 5, "smaller = finer & slower; refine at holes and fillets in the Mesh tab", true)}${devSection(true)}
      <div class="btnrow"><button class="btn" id="bClose">Close</button><button class="btn primary" id="bSolve">Solve ▶</button></div>`, (root) => {
      root.querySelectorAll("[data-anl]").forEach((b) => b.onclick = () => setAnalysis(b.dataset.anl));
      root.querySelectorAll("[data-smod]").forEach((b) => b.onclick = () => { snapshot(); c.model = b.dataset.smod; changed(false); structPhysicsSheet(); });
      const th = root.querySelector("#sth"); if (th) th.onchange = () => { const v = numU(th.value, "length"); if (v > 0) { snapshot(); c.thickness = v; changed(false); } };
      root.querySelector("#sgr").onchange = (e) => { snapshot(); c.gravity = e.target.checked; changed(false); };
      const hh = root.querySelector("#h"); if (hh) hh.onchange = () => { const v = numU(hh.value, "length"); if (v > 0) { snapshot(); p.h = v; changed(true); } };
      root.querySelector("#bClose").onclick = closeSheet; root.querySelector("#bSolve").onclick = () => { closeSheet(); doSolve(); };
    });
  }
  function physicsSheet() {
    if (st.sk.physics.mag && st.sk.physics.mag.on) return magPhysicsSheet();
    if (st.sk.physics.struct && st.sk.physics.struct.on) return structPhysicsSheet();
    if (isChem()) return FS.ChemUI.physicsSheet(chemCtx());
    const p = st.sk.physics, nd = st.sk.units && st.sk.units.system === "nd";
    const tr = p.transient = Object.assign(nd ? { on: false, dt: 0.02, tEnd: 2, every: 5 } : { on: false, dt: 10, tEnd: 1200, every: 3, mode: "thermal", T0: p.Tref || 293.15 }, p.transient || {});
    const local = !FS.CAPS.server;
    let R = null; try { R = FS.regions(st.sk); } catch (e) { }
    const mats = R ? Array.from(new Map(R.faces.filter((f) => f.kind !== "void").map((f) => [f.mat.name, f.mat])).values()) : [];
    const mrow = (m) => { const q = FS.matProps(m, p.Tref, p.pref); return `<tr><td><span class="swatch" style="display:inline-block;background:${FS.matColor(m)}"></span> ${m.name}</td><td>${q.kind === "fluid" ? `ν ${fU(q.mu / q.rho, "kinvisc", 3)}<br>Pr ${fU(q.mu * q.cp / q.k, "ratio", 3)}` : `k ${fU(q.k, "conductivity", 3)}`}</td></tr>`; };
    openSheet(`<h2>Physics</h2>${nd ? "" : `<h3>Analysis</h3>${chipRow("anl", ANALYSIS, "flow")}`}<div class="sub">Materials are set per area: tap inside an area in the Setup tab. ${nd ? "This benchmark is non-dimensional: all values are [–]." : "All values in the units chosen under ☰ → Units."}</div>
      ${FS.COMP_READY || (p.comp && p.comp.on) || (p.react && p.react.on) ? `<h3>Flow model</h3>${chipRow("cmpm", [["0", "Incompressible (liquids, slow gas)"], ["1", "Compressible gas (shocks, Mach > 0.3)"]].concat(FS.ReactSolver ? [["2", "Reacting gas (combustion)"]] : []), p.react && p.react.on ? "2" : p.comp && p.comp.on ? "1" : "0")}
      ${p.react && p.react.on && FS.Comb ? (() => { const R = p.react; return `<div class="sub">Burning gas: fuel + oxygen → products with one-step global kinetics fitted to measured flame speeds; heat release follows chemical equilibrium (flame temperatures within about 1 K). Finite volumes with shock capturing, so flames, detonations and supersonic combustion all work. <b>Inlet</b> edges carry their own stream (set below for the selected edge, or the whole inlet in the examples), <b>Outlet</b> = pressure outlet, <b>Slip</b> = symmetry, other edges = walls.</div>
        <div class="row"><label>Fuel<select id="rF">${Object.keys(FS.Comb.GLOBAL).map((k) => `<option value="${k}" ${R.fuel === k ? "selected" : ""}>${FS.Comb.FUELS[k].name}</option>`).join("")}</select></label><label>Oxidiser<select id="rO">${["air", "O2"].map((k) => `<option value="${k}" ${(R.oxid || "air") === k ? "selected" : ""}>${FS.Comb.OXIDIZERS[k].name}</option>`).join("")}</select></label></div>
        <div class="row">${inpU("rP", "Ambient pressure", R.p || 101325, "pressure")}${inpU("rT", "Ambient temperature", R.T || 298.15, "temperature")}</div>
        <div class="row">${inp("rPhi", "Inlet equivalence ratio φ (premixed inlets)", R.phiIn != null ? R.phiIn : 1)}${inpU("rV", "Inlet speed", R.Vin != null ? R.Vin : 20, "velocity")}</div>
        <label class="switch">Viscous (laminar transport)<input type="checkbox" id="rVi" ${R.viscous !== false ? "checked" : ""}></label>
        <label class="switch">Turbulent mixing (mixing length + eddy break-up)<input type="checkbox" id="rTu" ${R.turb ? "checked" : ""}></label>
        <label class="switch">Axisymmetric about the x axis<input type="checkbox" id="rX" ${R.axisym ? "checked" : ""}></label>
        <div class="row">${inp("rC", "CFL number", R.cfl || 0.7)}${inp("rI", "Max. iterations", R.maxIter || 4000)}</div>
        <div class="sub">To light it, the solver holds a spark (2000 K) in the first part of the model for the first iterations; the examples place it where a real igniter would be.</div>`; })() : ""}
      ${p.comp && p.comp.on ? `<div class="sub">Ideal-gas air (γ = 1.4, Sutherland viscosity, Pr 0.72), finite volumes with shock capturing (HLLC). Edges: <b>Inlet</b> = free stream, <b>Outlet/Pressure</b> = outflow, <b>Slip</b> = inviscid wall or symmetry, other edges = walls (no-slip when viscous; fixed temperature = isothermal).</div>
        <div class="row">${inp("cM", "Free-stream Mach number", p.comp.M)}${inpU("cA", "Angle of attack", p.comp.angle || 0, "angle")}</div>
        <div class="row">${inpU("cP", "Free-stream pressure", p.comp.p, "pressure")}${inpU("cT", "Free-stream temperature", p.comp.T, "temperature")}</div>
        <label class="switch">Viscous (Navier–Stokes: boundary layers, heating)<input type="checkbox" id="cV" ${p.comp.viscous ? "checked" : ""}></label>
        <label class="switch">Axisymmetric about the x axis (bullets, capsules, nozzles)<input type="checkbox" id="cX" ${p.comp.axisym ? "checked" : ""}></label>
        <div class="row">${inp("cC", "CFL number", p.comp.cfl || 0.8)}${inp("cI", "Max. iterations", p.comp.maxIter || 20000)}</div>` : ""}` : ""}
      <label class="switch">Solve flow (Navier–Stokes)<input type="checkbox" id="sf" ${p.solveFlow ? "checked" : ""}></label>
      <label class="switch">Solve heat (energy equation, conjugate)<input type="checkbox" id="sh" ${p.solveHeat ? "checked" : ""}></label>
      ${p.comp && p.comp.on ? "" : `<h3>Turbulence</h3>${chipRow("tb", [["auto", "Automatic"], ["laminar", "Laminar"], ["sa", "Turbulent (Spalart–Allmaras)"]], p.turb || "auto")}<div class="sub">Automatic switches the Spalart–Allmaras RANS model on above Re ≈ ${FS.TURB_RE || 2300} (speed × channel width ÷ ν), with log-law wall functions for friction and heat transfer. Results are time-averaged; view the eddy viscosity as ν<sub>t</sub>.</div>${(p.turb || "auto") !== "laminar" ? `<div class="row">${inp("tI", "Inflow turbulence intensity [%]", +((p.turbI || 0.05) * 100).toPrecision(3))}</div>` : ""}`}
      <h3>Channel depth (out of the screen)</h3>${chipRow("dep", [["0", "Deep (true 2D)"], ["1", "Shallow channel of depth d"]], +p.depth > 0 ? "1" : "0")}
      ${+p.depth > 0 ? `<div class="row">${inpU("dd", "Depth d", p.depth, "length", "top and bottom walls add friction −12μu/d²")}</div>` : ""}<div class="sub">Shallow: micro-fluidic chips and thin gaps whose depth is small compared with their width. The flow is depth-averaged (exact for slow flow; the extra friction of the top and bottom walls is included).</div>
      <h3>Gravity & buoyancy</h3>
      ${sliderU("gg", "Gravity g", p.g == null ? 9.81 : p.g, "accel", 0, nd ? 1e6 : 30, nd ? "ρβg of the custom fluid = β × g" : "0 = no buoyancy")}
      ${sliderU("ga", "Direction θ", Math.atan2(p.gdir[1], p.gdir[0]) * R2D, "angle", -180, 180, "−90° = down")}
      <h3>Reference state</h3>
      ${sliderU("tr", "Reference temperature T_ref", p.Tref || 0, "temperature", nd ? -1 : 250, nd ? 2 : 400, "properties of air, water and gases are evaluated here")}
      ${nd ? "" : sliderU("pa", "Pressure (gases)", p.pref || 101325, "pressure", 1e4, 1e7, "ideal-gas density", true)}
      <h3>Mesh</h3>${sliderU("h", "Element size h", p.h, "length", st.sk.scale() / 2000, st.sk.scale() / 5, "smaller = finer & slower; more control in the Mesh tab", true)}${devSection(true)}
      ${FS.ENGINES ? `<h3>Solver engine</h3>${chipRow("eng", [["local", "In-browser P2 (all features)"], ["server", "Server P1 (adds transient)"]], FS.engine)}<div class="sub">The server engine solves one non-dimensional fluid without solid areas.</div>` : ""}
      ${FS.CAPS.transient ? `<h3>Analysis</h3>${chipRow("an", [["0", "Steady"], ["1", "Transient (BDF2)"]], tr.on ? "1" : "0")}${tr.on ? `${local ? `${chipRow("tm", [["thermal", "Thermal (flow frozen)"], ["coupled", "Flow + heat coupled"]], tr.mode || "thermal")}<div class="sub">${(tr.mode || "thermal") === "thermal" ? "Solves the steady state first, then marches the temperature from the initial temperature with the steady flow frozen: right when the flow settles much faster than the solids heat up (heat sinks, electronics)." : "Marches velocity, pressure and temperature together from rest: for start-up flows and unsteady wakes."}</div><div class="row">${inpU("t0", "Initial temperature T₀", tr.T0 != null ? tr.T0 : p.Tref, "temperature")}</div>` : ""}<div class="row">${inpU("dt", "Time step Δt", tr.dt, "time")}${inpU("te", "End time", tr.tEnd, "time")}${inp("ev", "Save every (steps)", tr.every)}</div>` : ""}` : ""}
      ${mats.length ? `<h3>Materials in this model</h3><table class="kv">${mats.map(mrow).join("")}</table>` : ""}
      <div class="btnrow"><button class="btn" id="bClose">Close</button><button class="btn primary" id="bSolve">Solve ▶</button></div>`, (root) => {
      const setv = (id, key, q, geom) => { const el = root.querySelector("#" + id); if (el) el.onchange = () => { const v = numU(el.value, q); if (v == null) return; snapshot(); p[key] = v; changed(!!geom); }; };
      setv("gg", "g", "accel"); setv("tr", "Tref", "temperature"); setv("pa", "pref", "pressure"); setv("h", "h", "length", true);
      root.querySelector("#ga").onchange = (e) => { const a = num(e.target.value); if (a == null) return; snapshot(); p.gdir = [Math.cos(a * D2R), Math.sin(a * D2R)].map((v) => +v.toPrecision(12)); changed(false); };
      root.querySelectorAll("[data-dep]").forEach((b) => b.onclick = () => { snapshot(); p.depth = b.dataset.dep === "1" ? (+p.depth > 0 ? p.depth : +(st.sk.scale() / 20).toPrecision(2)) : 0; if (b.dataset.dep !== "1") p.depth = 0; changed(false); physicsSheet(); });
      setv("dd", "depth", "length");
      root.querySelectorAll("[data-anl]").forEach((b) => b.onclick = () => setAnalysis(b.dataset.anl));
      root.querySelectorAll("[data-cmpm]").forEach((b) => b.onclick = () => { snapshot(); const m = b.dataset.cmpm;
        p.comp = Object.assign({ M: 2, p: 101325, T: 288.15, angle: 0, viscous: false, axisym: false, cfl: 0.8, maxIter: 20000 }, p.comp || {}, { on: m === "1" });
        if (m === "2") { p.react = Object.assign({ fuel: "CH4", oxid: "air", p: 101325, T: 298.15, viscous: true, cfl: 0.7, maxIter: 4000, thicken: "auto", phiIn: 1, Vin: 20 }, p.react || {}, { on: true }); FS.applyReactDefaults && FS.applyReactDefaults(st.sk); p.showField = "T"; }
        else if (p.react) p.react.on = false;
        changed(false); physicsSheet(); });
      { const R = p.react; if (R && R.on) {
        const rs = (id, key, q, int) => { const el = root.querySelector("#" + id); if (el) el.onchange = () => { const v = q ? numU(el.value, q) : num(el.value); if (v == null || !isFinite(v)) return; snapshot(); R[key] = int ? Math.round(v) : v; FS.applyReactDefaults && FS.applyReactDefaults(st.sk); changed(false); }; };
        rs("rP", "p", "pressure"); rs("rT", "T", "temperature"); rs("rPhi", "phiIn"); rs("rV", "Vin", "velocity"); rs("rC", "cfl"); rs("rI", "maxIter", null, true);
        for (const [id, key] of [["rF", "fuel"], ["rO", "oxid"]]) { const el = root.querySelector("#" + id); if (el) el.onchange = () => { snapshot(); R[key] = el.value; changed(false); }; }
        for (const [id, key] of [["rVi", "viscous"], ["rX", "axisym"]]) { const el = root.querySelector("#" + id); if (el) el.onchange = () => { snapshot(); R[key] = el.checked; changed(false); }; }
        { const el = root.querySelector("#rTu"); if (el) el.onchange = () => { snapshot(); R.turb = el.checked ? { l: +(st.sk.scale() / 40).toPrecision(2) } : null; R.thicken = el.checked ? 1 : "auto"; changed(false); }; }
      } }
      const cset = (id, key, q, int) => { const el = root.querySelector("#" + id); if (el) el.onchange = () => { const v = q ? numU(el.value, q) : num(el.value); if (v == null || !isFinite(v)) return; snapshot(); p.comp[key] = int ? Math.round(v) : v; changed(false); }; };
      cset("cM", "M"); cset("cA", "angle", "angle"); cset("cP", "p", "pressure"); cset("cT", "T", "temperature"); cset("cC", "cfl"); cset("cI", "maxIter", null, true);
      for (const [id, key] of [["cV", "viscous"], ["cX", "axisym"]]) { const el = root.querySelector("#" + id); if (el) el.onchange = () => { snapshot(); p.comp[key] = el.checked; changed(false); }; }
      root.querySelectorAll("[data-tb]").forEach((b) => b.onclick = () => { snapshot(); p.turb = b.dataset.tb; changed(false); physicsSheet(); });
      { const el = root.querySelector("#tI"); if (el) el.onchange = () => { const v = num(el.value); if (v == null || !(v > 0)) return; snapshot(); p.turbI = Math.min(v, 30) / 100; changed(false); }; }
      root.querySelector("#sf").onchange = (e) => { p.solveFlow = e.target.checked; changed(false); };
      root.querySelector("#sh").onchange = (e) => { p.solveHeat = e.target.checked; changed(false); };
      root.querySelectorAll("[data-an]").forEach((b) => b.onclick = () => { if (b.dataset.an === "1" && !tr.on) return timeSheet(true); tr.on = b.dataset.an === "1"; changed(false); physicsSheet(); });
      root.querySelectorAll("[data-eng]").forEach((b) => b.onclick = () => { FS.useEngine(b.dataset.eng); LS.set("fsm.engine", b.dataset.eng); try { localStorage.setItem("fsm.engine", b.dataset.eng); } catch (e) { } st.mesh = null; changed(false); buildToolbar(); physicsSheet(); });
      root.querySelectorAll("[data-tm]").forEach((b) => b.onclick = () => { tr.mode = b.dataset.tm; changed(false); physicsSheet(); });
      const t0e = root.querySelector("#t0"); if (t0e) t0e.onchange = (e) => { const v = numU(e.target.value, "temperature"); if (v != null) { tr.T0 = v; changed(false); } };
      for (const [id, key, q] of [["dt", "dt", "time"], ["te", "tEnd", "time"], ["ev", "every", "count"]]) { const el = root.querySelector("#" + id); if (el) el.onchange = (e) => { const v = q === "count" ? num(e.target.value) : numU(e.target.value, q); if (v > 0) { tr[key] = v; changed(false); } }; }
      root.querySelector("#bClose").onclick = closeSheet;
      root.querySelector("#bSolve").onclick = () => { closeSheet(); doSolve(); };
    });
  }

  /* steady or transient, one tap from the Solve toolbar: any model can be run in time. Switching to transient
     fills in a time step, an end time and the mode from the model (FS.suggestTransient); every value stays editable. */
  function timeSheet(turnOn) {
    const p = st.sk.physics, tr = p.transient = Object.assign({ on: false }, p.transient || {});
    const flowOK = p.solveFlow !== false, heatOK = !!p.solveHeat;
    const apply = (mode) => { const g = FS.suggestTransient(st.sk, mode); Object.assign(tr, { mode: g.mode, dt: g.dt, tEnd: g.tEnd, every: g.every, T0: tr.T0 != null ? tr.T0 : g.T0 }, g.frames ? { frames: g.frames } : {}); return g; };
    if (turnOn === true || (turnOn !== false && !tr.on && turnOn !== undefined)) { snapshot(); tr.on = true; if (!(tr.dt > 0 && tr.tEnd > 0)) apply(); changed(false); }
    if (tr.on && !heatOK && !(p.comp && p.comp.on)) tr.mode = "coupled"; if (tr.on && !flowOK) tr.mode = "thermal";
    const comp = !!(p.comp && p.comp.on) || !!(p.react && p.react.on);
    const g = p.react && p.react.on ? { tEnd: tr.tEnd || 1e-3, why: "about one pass of the flame or wave through the model" } : FS.suggestTransient(st.sk, tr.mode), n = tr.on && tr.dt > 0 ? Math.round(tr.tEnd / tr.dt) : 0;
    const modes = [["thermal", "Heat only (flow frozen at steady state)"], ["coupled", "Flow + heat together (unsteady flow)"]].filter(([k]) => (k === "thermal" ? heatOK && flowOK : flowOK) || !flowOK && k === "thermal");
    openSheet(`<h2>Steady or transient</h2><div class="sub">Any model can be solved in time. A steady solve finds the final state; a transient run marches from the start and saves frames to play back.</div>
      ${chipRow("tson", [["0", "Steady"], ["1", "Transient (in time)"]], tr.on ? "1" : "0")}
      ${tr.on && comp ? `<div class="sub">Compressible gas: marches the flow in time from its initial state with the largest stable time step (CFL ${((p.react && p.react.on ? p.react : p.comp) || {}).cfl || 0.8}).</div>
        <div class="row">${inpU("tte", "End time", tr.tEnd, "time")}${inp("tfr", "Frames to save", tr.frames || 60)}</div>
        <div class="sub">Suggested end time ${fU(g.tEnd, "time")} (${g.why}).</div><button class="btn block" id="tSug">Use suggested values</button>` : ""}
      ${tr.on && !comp ? `${modes.length > 1 ? `<h3>What changes in time</h3>${chipRow("tmode", modes, tr.mode)}` : `<div class="sub">${flowOK ? "Unsteady flow from rest" + (heatOK ? " with heat" : "") : "Heat conduction in time"}.</div>`}
        <div class="sub">${tr.mode === "thermal" ? "Solves the steady flow first, then warms the solids and fluid from the initial temperature: fast, and right when the flow settles much quicker than things heat up." : "Starts from rest and marches " + (heatOK ? "velocity, pressure and temperature" : "velocity and pressure") + " together: start-up flows, vortex shedding, plumes, oscillators."}</div>
        <div class="row">${inpU("tdt", "Time step Δt", tr.dt, "time")}${inpU("tte", "End time", tr.tEnd, "time")}</div>
        <div class="row">${inp("tev", "Save every (steps)", tr.every)}${heatOK ? inpU("tt0", "Initial temperature T₀", tr.T0 != null ? tr.T0 : p.Tref, "temperature") : ""}</div>
        <div class="sub">${n.toLocaleString()} time steps, about ${Math.floor(n / Math.max(1, tr.every)) + 1} frames.${n > 1500 ? " <b>That is a long run on a phone.</b>" : ""}</div>
        <div class="sub">Suggested for this model: Δt = ${fU(g.dt, "time")}, end ${fU(g.tEnd, "time")} (${g.why}).</div>
        <button class="btn block" id="tSug">Use suggested values</button>` : ""}
      <div class="btnrow"><button class="btn" id="tClose">Close</button><button class="btn primary" id="tSolve">Solve ▶</button></div>`, (root) => {
      root.querySelectorAll("[data-tson]").forEach((b) => b.onclick = () => { const on = b.dataset.tson === "1"; if (on === !!tr.on) return; if (on) return timeSheet(true); snapshot(); tr.on = false; changed(false); buildToolbar(); timeSheet(false); });
      root.querySelectorAll("[data-tmode]").forEach((b) => b.onclick = () => { snapshot(); apply(b.dataset.tmode); changed(false); timeSheet(false); });
      const set = (id, key, q) => { const el = root.querySelector("#" + id); if (el) el.onchange = () => { const v = q ? numU(el.value, q) : Math.round(num(el.value)); if (!(v > 0) && key !== "T0") return toast("Enter a value > 0", true); if (v == null) return; snapshot(); tr[key] = v; changed(false); timeSheet(false); }; };
      set("tdt", "dt", "time"); set("tte", "tEnd", "time"); set("tev", "every", null); set("tt0", "T0", "temperature"); set("tfr", "frames", null);
      const sg = root.querySelector("#tSug"); if (sg) sg.onclick = () => { snapshot(); apply(tr.mode); changed(false); timeSheet(false); toast("Suggested time stepping applied"); };
      root.querySelector("#tClose").onclick = () => { closeSheet(); buildToolbar(); };
      root.querySelector("#tSolve").onclick = () => { closeSheet(); buildToolbar(); doSolve(); };
    });
    buildToolbar();
  }

  // ---------------------------------------------------------- relations & dimensions
  const itemName = (it) => { if (!it) return ""; if (it.pt) { const e = st.sk.byId(it.pt.e); return `${{ p0: "start", p1: "end", s: "start", t: "end", c: "centre" }[it.pt.k]} of #${it.pt.e} ${e ? e.kind : ""}`; } const e = st.sk.byId(it.e); return e ? `#${e.id} ${e.kind}` : "?"; };
  function relHint() { const n = (st.relSel || []).length; return n ? `Selected: ${st.relSel.map(itemName).join(" + ")} · tap one more item or choose a relation` : "Tap an edge or an end point, then a second one; choose the relation to keep."; }
  function relOptions(sel) {
    const K = (it) => it.pt ? "point" : st.sk.byId(it.e).kind;
    const [a, b] = sel, ka = a && K(a), kb = b && K(b), out = [];
    const line = (k) => k === "line", curve = (k) => k === "circle" || k === "arc";
    if (sel.length === 1) {
      if (line(ka)) out.push(["horizontal", { a: a.e }], ["vertical", { a: a.e }], ["fix", { a: a.e }]);
      if (curve(ka)) out.push(["fix", { a: a.e }]);
      if (ka === "point") out.push(["fix", { pa: a.pt }]);
    } else if (sel.length === 2) {
      if (line(ka) && line(kb)) out.push(["parallel", { a: a.e, b: b.e }], ["perpendicular", { a: a.e, b: b.e }], ["collinear", { a: a.e, b: b.e }], ["equal", { a: a.e, b: b.e }]);
      if (curve(ka) && curve(kb)) out.push(["concentric", { a: a.e, b: b.e }], ["equal", { a: a.e, b: b.e }], ["tangent", { a: a.e, b: b.e }]);
      if (line(ka) && curve(kb)) out.push(["tangent", { a: a.e, b: b.e }]);
      if (curve(ka) && line(kb)) out.push(["tangent", { a: b.e, b: a.e }]);
      if (ka === "point" && kb === "point") out.push(["coincident", { pa: a.pt, pb: b.pt }], ["horizontal", { pa: a.pt, pb: b.pt }], ["vertical", { pa: a.pt, pb: b.pt }]);
      const pe = ka === "point" && kb !== "point" ? [a, b] : kb === "point" && ka !== "point" ? [b, a] : null;
      if (pe) { out.push(["onEntity", { pa: pe[0].pt, b: pe[1].e }]); if (line(K(pe[1]))) out.push(["midpoint", { pa: pe[0].pt, b: pe[1].e }]); }
    }
    return out;
  }
  function relationsList() {
    const rs = st.sk.rel || [];
    return rs.length ? `<div class="rlist">${rs.map((r, i) => `<div class="rrow" data-hl="${FS.relationEntities(r).join(",")}"><span>${FS.REL_NAMES[r.type]}${FS.isDimension(r) ? (r.ref ? " (reference) = " + dimText(r) : " = " + (r.type === "angle" ? fU(r.v, "angle") : fU(r.v, "length"))) : ""} · ${FS.relationEntities(r).map((id) => "#" + id).join(", ")}</span><button class="chip" data-rdel="${i}">Delete</button></div>`).join("")}</div>` : '<p class="sub">None yet.</p>';
  }
  function bindRelList(root, again) {
    root.querySelectorAll("[data-rdel]").forEach((b) => b.onclick = () => { snapshot(); st.sk.rel.splice(+b.dataset.rdel, 1); FS.solveRelations(st.sk); changed(); again(); });
  }
  function applyRel(type, args, label) {
    snapshot();
    const r = FS.addRelation(st.sk, Object.assign({ type }, args));
    if (!r.ok && FS.isDimension({ type })) {        // over-defines: keep it as a read-only reference dimension (measured value)
      const d = Object.assign({ type }, args, { ref: true }); d.v = FS.measureDim(st.sk, d);
      if (isFinite(d.v)) { st.sk.rel.push(d); st.relSel = []; changed(); toast(`${FS.REL_NAMES[type]} would over-define the sketch: added as a reference dimension ${dimText(d)}`, false, 4500); return true; }
    }
    if (!r.ok) { st.undo.pop(); toast(`${label || FS.REL_NAMES[type]} conflicts with the existing relations`, true, 4000); return false; }
    st.relSel = []; changed();
    toast(`${label || FS.REL_NAMES[type]} added · ${r.dof === 0 ? "fully defined" : r.dof != null ? r.dof + " degree(s) of freedom left" : ""}`);
    return true;
  }
  const relEnts = (sel) => entsOf(sel.map((it) => it.pt ? it.pt.e : it.e));
  function relationSheet() {
    const sel = st.relSel || [], opts = relOptions(sel);
    st.nextHL = { a: relEnts(sel) };
    openSheet(`<h2>Relations</h2><div class="sub">${sel.length ? "Selected: " + sel.map(itemName).join(" + ") : "Tap an edge or an end point (and a second one)."} Relations are kept when you edit or drag the geometry.</div>
      ${opts.length ? `<div class="chips">${opts.map(([t], i) => `<button class="chip" data-ro="${i}">${FS.REL_GLYPH[t] || ""} ${FS.REL_NAMES[t]}</button>`).join("")}</div>` : `<p class="sub">${sel.length ? "No relation applies to this selection." : ""}</p>`}
      <h3>Relations in this sketch</h3>${relationsList()}
      <div class="btnrow"><button class="btn" id="bClr">Clear selection</button><button class="btn primary" id="bOk">Done</button></div>`, (root) => {
      root.querySelectorAll("[data-ro]").forEach((b) => b.onclick = () => { const [t, args] = opts[+b.dataset.ro]; if (applyRel(t, args)) relationSheet(); });
      bindRelList(root, relationSheet);
      root.querySelector("#bClr").onclick = () => { st.relSel = []; render(); relationSheet(); };
      root.querySelector("#bOk").onclick = () => { st.relSel = []; closeSheet(); render(); };
    });
  }
  function dimensionSheet() {
    const sel = st.relSel || [], K = (it) => it.pt ? "point" : st.sk.byId(it.e).kind;
    const [a, b] = sel, opts = [];
    if (sel.length === 1 && K(a) === "line") { const e = st.sk.byId(a.e), dx = Math.abs(e.p1[0] - e.p0[0]), dy = Math.abs(e.p1[1] - e.p0[1]), tl = 1e-9 * st.sk.scale();
      opts.push(["length", { a: a.e }, e.length(), "length"]);
      if (dx > tl && dy > tl) opts.push(["hdist", { pa: { e: a.e, k: "p0" }, pb: { e: a.e, k: "p1" } }, dx, "length"], ["vdist", { pa: { e: a.e, k: "p0" }, pb: { e: a.e, k: "p1" } }, dy, "length"]); }
    if (sel.length === 1 && (K(a) === "circle" || K(a) === "arc")) { const e = st.sk.byId(a.e); opts.push(["radius", { a: a.e }, e.r, "length"], ["diameter", { a: a.e }, 2 * e.r, "length"]); }
    if (sel.length === 2) {
      if (K(a) === "point" && K(b) === "point") { const p = FS.pointOf(st.sk.byId(a.pt.e), a.pt.k), q = FS.pointOf(st.sk.byId(b.pt.e), b.pt.k), tl = 1e-9 * st.sk.scale();
        if (Math.abs(p[0] - q[0]) > tl) opts.push(["hdist", { pa: a.pt, pb: b.pt }, Math.abs(p[0] - q[0]), "length"]);
        if (Math.abs(p[1] - q[1]) > tl) opts.push(["vdist", { pa: a.pt, pb: b.pt }, Math.abs(p[1] - q[1]), "length"]);
        if (Math.abs(p[0] - q[0]) > tl && Math.abs(p[1] - q[1]) > tl) opts.push(["distance", { pa: a.pt, pb: b.pt }, Math.hypot(p[0] - q[0], p[1] - q[1]), "length"]); }
      const pl = K(a) === "point" && K(b) === "line" ? [a, b] : K(b) === "point" && K(a) === "line" ? [b, a] : null;
      if (pl) { const e = st.sk.byId(pl[1].e), p = FS.pointOf(st.sk.byId(pl[0].pt.e), pl[0].pt.k), d = Math.abs((p[0] - e.p0[0]) * (e.p1[1] - e.p0[1]) - (p[1] - e.p0[1]) * (e.p1[0] - e.p0[0])) / e.length(); opts.push(["distance", { pa: pl[0].pt, b: pl[1].e }, d, "length"]); }
      if (K(a) === "line" && K(b) === "line") {
        const A = st.sk.byId(a.e), B = st.sk.byId(b.e), ua = [A.p1[0] - A.p0[0], A.p1[1] - A.p0[1]], ub = [B.p1[0] - B.p0[0], B.p1[1] - B.p0[1]];
        const cr = Math.abs(ua[0] * ub[1] - ua[1] * ub[0]) / (A.length() * B.length()), ang = Math.acos(Math.min(1, Math.abs(ua[0] * ub[0] + ua[1] * ub[1]) / (A.length() * B.length()))) * R2D;
        if (cr < 1e-6) { const d = Math.abs((B.p0[0] - A.p0[0]) * ua[1] - (B.p0[1] - A.p0[1]) * ua[0]) / A.length(); opts.push(["distance", { a: a.e, b: b.e }, d, "length"]); }
        else opts.push(["angle", { a: a.e, b: b.e }, ang, "angle"]);
      }
    }
    st.nextHL = { a: relEnts(sel) };
    openSheet(`<h2>Dimension</h2><div class="sub">${sel.length ? "Selected: " + sel.map(itemName).join(" + ") : "Tap a line, a circle or two items."} A dimension drives the geometry and is kept.</div>
      ${opts.map(([t, , v, q], i) => `<div class="row" style="align-items:flex-end">${inpU("dv" + i, FS.REL_NAMES[t], v, q)}<button class="btn primary" data-dm="${i}" style="flex:0 0 auto">Set</button></div>`).join("") || '<p class="sub">Select one more item.</p>'}
      <h3>Relations and dimensions</h3>${relationsList()}
      <div class="btnrow"><button class="btn" id="bClr">Clear selection</button><button class="btn primary" id="bOk">Done</button></div>`, (root) => {
      root.querySelectorAll("[data-dm]").forEach((b) => b.onclick = () => {
        const [t, args, , q] = opts[+b.dataset.dm], v = numU(root.querySelector("#dv" + b.dataset.dm).value, q);
        if (!(v > 0)) return toast("Enter a positive value", true);
        if (applyRel(t, Object.assign({ v }, args), `${FS.REL_NAMES[t]} ${fU(v, q)}`)) dimensionSheet();
      });
      bindRelList(root, dimensionSheet);
      root.querySelector("#bClr").onclick = () => { st.relSel = []; render(); dimensionSheet(); };
      root.querySelector("#bOk").onclick = () => { st.relSel = []; closeSheet(); render(); };
    });
  }
  // glyphs for relations and labels for dimensions, drawn next to their entities
  // dimension text as on a drawing: the number in the display unit (the unit is on the grid label), ⌀ / R / °
  // driving: "120 mm", "R25", "Ø50", "45°"; reference (read-only, measured): the same in parentheses, "(85.0)"
  function dimText(r) {
    const v = r.ref ? FS.measureDim(st.sk, r) : r.v; if (!isFinite(v)) return r.ref ? "(–)" : "–";
    let t;
    if (r.type === "angle") t = (+(+v).toPrecision(4)) + "°";
    else {
      const raw = +U.toDisp(v, "length"), n = r.ref ? (Math.abs(raw) >= 1 && Math.abs(raw) < 1000 ? raw.toFixed(1) : String(+raw.toPrecision(4))) : String(+raw.toPrecision(4));
      const u = U.unit("length"), unit = u && u !== "–" && u !== "-" && !U.nd() ? " " + u : "";
      t = r.type === "diameter" || r.dia ? "Ø" + n : r.type === "radius" ? "R" + n : n + unit;
    }
    if (r.expr && !r.ref) { const e = r.expr.trim(); t = (r.exprErr ? "⚠ " : "") + (/^[A-Za-z_][A-Za-z_0-9]*$/.test(e) ? e + " = " : "Σ ") + t; }   // driven by a variable / an expression
    return r.ref ? "(" + t + ")" : t;
  }
  function hitDim(x, y) { for (const h of st.dimHits || []) if (h.box && x >= h.box[0] - 4 && x <= h.box[2] + 4 && y >= h.box[1] - 4 && y <= h.box[3] + 4) return h; return null; }
  function dragDim(h, x, y) {             // move a dimension: offset of the dimension line, leader angle, or arc radius
    const W = [V.wx(x), V.wy(y)], r = h.r;
    if (h.kind === "lin") { const L = h.n[0] * W[0] + h.n[1] * W[1], [lo, hi] = h.s; r.doff = L >= hi ? L - hi : L <= lo ? L - lo : (L - lo < hi - L ? -1e-12 : 1e-12); }
    else if (h.kind === "rad") { r.ang = Math.atan2(W[1] - h.c[1], W[0] - h.c[0]); r.loff = Math.max(0, Math.hypot(W[0] - h.c[0], W[1] - h.c[1]) - h.R); }
    else if (h.kind === "ang") r.doff = Math.max(1e-12, Math.hypot(W[0] - h.O[0], W[1] - h.O[1]));
    else if (h.kind === "ord") r.doff = h.hz ? h.top - W[1] : W[0] - h.top;
  }
  /* ---- design variables (constraints.js): named values that drive dimensions and pattern features through expressions */
  const isPlainNum = (t) => /^[-+]?(\d+[.,]?\d*|[.,]\d+)([eE][-+]?\d+)?$/.test(String(t).trim());
  const escA = (v) => String(v).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
  const fVar = (v) => v.q === "count" ? String(Math.round(v.v)) : fU(v.v, v.q, 4);
  function suggestVarName(q) { const b = q === "angle" ? "a" : q === "count" ? "n" : "d"; for (let i = 1; ; i++) if (!FS.varNameError(st.sk, b + i)) return b + i; }
  function dimValueRow(r, q) {
    const vs = (st.sk.vars || []).filter((v) => v.q === q || v.q === "count"), cur = r.expr || fmtIn(U.toDisp(r.v, q));
    return `<div class="row" style="align-items:flex-end"><div class="field"><label for="deV">${FS.REL_NAMES[r.type]} ${U.label(q)}</label>
        <input id="deV" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" value="${escA(cur)}">
        <small>${r.exprErr ? `<b style="color:var(--bad)">${escA(r.exprErr)}</b> · ` : r.expr ? `= <b>${fU(r.v, q, 4)}</b> · ` : ""}A number, a variable or an expression such as <code>2*gap + 1</code> (in ${U.unit(q)})</small></div>
        <button class="btn primary" id="deSet" style="flex:0 0 auto">Set</button></div>
      <h3>Variables</h3>
      ${vs.length ? `<div class="chips">${vs.map((v) => `<button class="chip" data-devar="${escA(v.name)}">${escA(v.name)} = ${fVar(v)}</button>`).join("")}</div>` : ""}
      <div class="field"><label for="deVn">New variable from this value (name)</label><input id="deVn" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="${suggestVarName(q)}"></div>
      <div class="btnrow"><button class="btn" id="deMkVar">Make variable</button><button class="btn" id="deVars">All variables…</button></div>
      <div class="sub">A variable can drive several dimensions, and a design study can vary it: the geometry is rebuilt and meshed again for each run.</div>`;
  }
  // applies a change to variables / patterns; rebuilds the sketch, or undoes the change with a message
  function applyGeomChange(fn, what) {
    snapshot(); fn();
    const res = FS.regionsFollow(st.sk, () => FS.solveRelations(st.sk)), bad = FS.applyVars(st.sk);
    if (!res.ok || bad.length) { st.sk = restoreDoc(st.undo.pop()); FS.solveRelations(st.sk); render(); toast(`${what}: ${bad.length ? bad[0].err : "conflicts with the other relations"}`, true, 4500); return false; }
    changed(); return true;
  }
  function varsSheet(back) {
    st.sk.vars = st.sk.vars || []; const vs = st.sk.vars, pats = st.sk.patterns || [];
    const again = () => varsSheet(back), V0 = st.varNew = Object.assign({ q: "length" }, st.varNew || {});
    st.nextHL = { a: [] };
    openSheet(`<h2>Variables</h2><div class="sub">Named values that drive dimensions and patterns. In a dimension, type a variable's name or an expression such as <code>2*gap + 1</code>; change the variable here and everything that uses it follows. Values are in the display units; counts are whole numbers.</div>
      ${vs.length ? vs.map((v, i) => { const n = FS.varUseCount(st.sk, v.name); return `<div class="vcard"><div class="row">
          <div class="field"><label for="vn${i}">Name</label><input id="vn${i}" data-vn="${i}" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" value="${escA(v.name)}"></div>
          ${v.q === "count" ? inp("vv" + i, "Count", Math.round(v.v)) : inpU("vv" + i, v.q === "angle" ? "Angle" : "Length", v.v, v.q)}</div>
          <div class="vfoot"><span class="sub">${n ? `Drives ${n} item${n > 1 ? "s" : ""}` : "Not used yet"}</span><button class="btn" data-vhl="${i}">Show</button><button class="btn danger" data-vdel="${i}" aria-label="Delete ${escA(v.name)}">Delete</button></div></div>`; }).join("")
        : '<p class="sub">No variables yet. Tap a dimension on the sketch and choose <b>Make variable</b>, or add one here.</p>'}
      <h3>Add a variable</h3>
      ${chipRow("vq", [["length", "Length"], ["angle", "Angle"], ["count", "Count (whole number)"]], V0.q)}
      <div class="row" style="align-items:flex-end"><div class="field"><label for="vNew">Name</label><input id="vNew" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="${suggestVarName(V0.q)}"></div>
        ${V0.q === "count" ? inp("vNewV", "Value", "") : inpU("vNewV", "Value", "", V0.q)}<button class="btn" id="vAdd" style="flex:0 0 auto">Add</button></div>
      ${pats.length ? `<h3>Pattern features</h3><div class="sub">Live linear patterns: the copies are rebuilt from the source edges. Count and spacing take a number, a variable or an expression such as <code>(W - t)/(n - 1)</code>.</div>` + pats.map((P, i) => `<div class="vcard"><div class="row">
          <div class="field"><label for="pn${i}">Count</label><input id="pn${i}" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" value="${escA(P.nExpr || P.n)}"><small>${P.nExpr ? "= " + P.n : P.src.length + " edge(s) repeated"}</small></div>
          <div class="field"><label for="pd${i}">Spacing ${U.label("length")}</label><input id="pd${i}" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" value="${escA(P.dExpr || fmtIn(U.toDisp(P.d, "length")))}"><small>${P.err ? `<b style="color:var(--bad)">${escA(P.err)}</b>` : P.dExpr ? "= " + fU(P.d, "length", 4) : ""}</small></div>
          </div><div class="vfoot"><button class="btn primary" data-pset="${i}">Set</button><button class="btn" data-pdis="${i}">Make plain edges</button><button class="btn danger" data-pdel="${i}">Delete copies</button></div></div>`).join("") : ""}
      <div class="btnrow">${back ? '<button class="btn" id="vBack">Back</button>' : ""}<button class="btn" id="vStudy">Design study…</button><button class="btn primary" id="vOk">Done</button></div>`, (root) => {
      root.querySelectorAll("[data-vq]").forEach((b) => b.onclick = () => { V0.q = b.dataset.vq; again(); });
      root.querySelectorAll("[data-vn]").forEach((el) => el.onchange = () => {
        const v = vs[+el.dataset.vn], name = el.value.trim(); if (name === v.name) return;
        const bad = FS.varNameError(st.sk, name, v); if (bad) { el.value = v.name; return toast(bad, true, 4000); }
        snapshot(); FS.renameVar(st.sk, v, name); autosave(); render(); again();
      });
      vs.forEach((v, i) => { const el = root.querySelector("#vv" + i); if (el) el.onchange = () => {
        let x = v.q === "count" ? Math.round(num(el.value)) : numU(el.value, v.q); if (!(x > 0)) { toast(v.q === "count" ? "Enter a whole number of 1 or more" : "Enter a positive value", true); return again(); }
        const k = vs.indexOf(v);
        if (applyGeomChange(() => { st.sk.vars[k].v = x; }, `${v.name} = ${v.q === "count" ? x : fU(x, v.q, 4)}`)) toast(`${v.name} = ${v.q === "count" ? x : fU(x, v.q, 4)}`);
        varsSheet(back);
      }; });
      root.querySelectorAll("[data-vhl]").forEach((b) => b.onclick = () => { const v = vs[+b.dataset.vhl]; const ids = [].concat(...FS.varUses(st.sk, v.name).map((r) => FS.relationEntities(r)), ...FS.varPatterns(st.sk, v.name).map((P) => st.sk.entities.filter((e) => e.pat === P.id || P.src.includes(e.id)).map((e) => e.id))); st.nextHL = { a: entsOf(ids) }; render(); });
      root.querySelectorAll("[data-vdel]").forEach((b) => b.onclick = () => { const v = vs[+b.dataset.vdel]; snapshot(); FS.deleteVar(st.sk, v); autosave(); render(); toast(`${v.name} deleted; what it drove keeps its value`); again(); });
      root.querySelector("#vAdd").onclick = () => {
        const name = root.querySelector("#vNew").value.trim() || suggestVarName(V0.q), bad = FS.varNameError(st.sk, name); if (bad) return toast(bad, true, 4000);
        const x = V0.q === "count" ? Math.round(num(root.querySelector("#vNewV").value)) : numU(root.querySelector("#vNewV").value, V0.q); if (!(x > 0)) return toast("Enter a positive value", true);
        snapshot(); st.sk.vars.push({ name, v: x, q: V0.q }); autosave(); again();
      };
      root.querySelectorAll("[data-pset]").forEach((b) => b.onclick = () => {
        const i = +b.dataset.pset, nt = root.querySelector("#pn" + i).value.trim(), dt = root.querySelector("#pd" + i).value.trim(), ef = U.conv("length")[0];
        try { if (!isPlainNum(nt)) FS.evalExpr(st.sk, nt, "count"); if (!isPlainNum(dt)) FS.evalExpr(st.sk, dt, "length", ef); } catch (e) { return toast(e.message, true, 4500); }
        const n = isPlainNum(nt) ? Math.round(num(nt)) : null, d = isPlainNum(dt) ? numU(dt, "length") : null;
        if ((n != null && !(n >= 1 && n <= FS.MAX_COUNT)) || (d != null && !(d > 0))) return toast(`Count: a whole number from 1 to ${FS.MAX_COUNT}; spacing: positive`, true, 4000);
        if (applyGeomChange(() => { const P = st.sk.patterns[i]; if (n != null) { P.n = n; delete P.nExpr; } else P.nExpr = nt; if (d != null) { P.d = d; delete P.dExpr; } else { P.dExpr = dt; P.def = ef; } }, "Pattern")) toast("Pattern updated");
        varsSheet(back);
      });
      root.querySelectorAll("[data-pdis]").forEach((b) => b.onclick = () => { snapshot(); FS.dissolvePattern(st.sk, st.sk.patterns[+b.dataset.pdis]); changed(); toast("The copies are plain edges now"); again(); });
      root.querySelectorAll("[data-pdel]").forEach((b) => b.onclick = () => { snapshot(); FS.deletePattern(st.sk, st.sk.patterns[+b.dataset.pdel]); changed(); toast("Pattern and its copies deleted"); again(); });
      if (root.querySelector("#vBack")) root.querySelector("#vBack").onclick = back;
      root.querySelector("#vStudy").onclick = () => sweepSheet();
      root.querySelector("#vOk").onclick = () => { closeSheet(); render(); };
    });
  }
  function dimEditSheet(r) {
    const ang = r.type === "angle", q = ang ? "angle" : "length", lin = ["length", "distance", "hdist", "vdist"].includes(r.type);
    const STY = { hdist: [["", "Linear (baseline / continuous)"], ["ord", "Basepoint (ordinate from the first point)"]], vdist: [["", "Linear (baseline / continuous)"], ["ord", "Basepoint (ordinate from the first point)"]],
      radius: [["", "Leader from outside"], ["in", "Radial (from the centre)"]], diameter: [["", "Leader from outside"], ["in", "Across the circle"]] };
    st.dimActive = r; st.nextHL = { a: entsOf(FS.relationEntities(r)) }; render();
    if (r.ref) r.v = FS.measureDim(st.sk, r);
    openSheet(`<h2>${FS.REL_NAMES[r.type]}</h2><div class="sub">${r.ref ? "Reference dimension: it measures the geometry and cannot be edited. Make it driving to set the value." : "Driving dimension: changing the value moves the geometry."} Drag the dimension text on the drawing to place it.</div>
      ${chipRow("deKind", [["", "Driving"], ["ref", "Reference (read-only)"]], r.ref ? "ref" : "")}
      ${r.ref ? `<p class="sub">Measured: <b>${dimText(r)}</b></p>` : dimValueRow(r, q)}
      ${lin ? `<h3>Shown as</h3>${chipRow("deDia", [["", "Length"], ["1", "⌀ Diameter (solid part)"]], r.dia ? "1" : "")}` : ""}
      ${STY[r.type] ? `<h3>Style</h3>${chipRow("deSty", STY[r.type], r.style || "")}` : ""}
      <div class="btnrow"><button class="btn" id="dePlace">Default placement</button><button class="btn danger" id="deDel">Delete</button><button class="btn primary" id="deOk">Done</button></div>`, (root) => {
      const done = () => { st.dimActive = null; closeSheet(); render(); };
      root.querySelectorAll("[data-deKind]").forEach((b) => b.onclick = () => {
        const toRef = b.dataset.dekind === "ref"; if (!!r.ref === toRef) return;
        snapshot();
        if (toRef) { r.v = FS.measureDim(st.sk, r); r.ref = true; delete r.expr; delete r.ef; delete r.exprErr; FS.solveRelations(st.sk); changed(); toast("Reference dimension: it only measures"); return dimEditSheet(r); }
        const at = st.sk.rel.indexOf(r); r.v = FS.measureDim(st.sk, r); delete r.ref;
        const res = FS.solveRelations(st.sk);
        if (!res.ok) { st.sk = restoreDoc(st.undo.pop()); const r2 = st.sk.rel[at]; st.dimActive = r2; render(); toast("A driving value here would over-define the sketch: it stays a reference dimension", true, 4500); return r2 ? dimEditSheet(r2) : null; }
        changed(); toast("Driving dimension: edit the value to change the geometry"); dimEditSheet(r);
      });
      if (root.querySelector("#deSet")) root.querySelector("#deSet").onclick = () => {
        const txt = root.querySelector("#deV").value.trim(), ef = U.conv(q)[0];
        let v, expr = null;
        if (isPlainNum(txt)) v = numU(txt, q);
        else { try { v = FS.evalDimExpr(st.sk, r, txt, ef); expr = txt; } catch (e) { return toast(e.message, true, 4500); } }
        if (!(v > 0)) return toast("Enter a positive value", true);
        snapshot(); const at = st.sk.rel.indexOf(r);
        r.v = v; if (expr) { r.expr = expr; r.ef = ef; } else { delete r.expr; delete r.ef; } delete r.exprErr;
        const res = FS.regionsFollow(st.sk, () => FS.solveRelations(st.sk));
        if (!res.ok) { st.sk = restoreDoc(st.undo.pop()); FS.solveRelations(st.sk); const r2 = st.sk.rel[at]; st.dimActive = r2; render(); toast("That value conflicts with the other relations", true, 4000); return r2 ? dimEditSheet(r2) : null; }
        changed(); toast(`${FS.REL_NAMES[r.type]} ${expr ? expr + " = " : ""}${ang ? fU(v, "angle") : fU(v, "length")}`); dimEditSheet(r);
      };
      root.querySelectorAll("[data-devar]").forEach((b) => b.onclick = () => { const el = root.querySelector("#deV"); const t = el.value.trim(); el.value = !t || isPlainNum(t) ? b.dataset.devar : t + " " + b.dataset.devar; el.focus(); });
      if (root.querySelector("#deMkVar")) root.querySelector("#deMkVar").onclick = () => {
        const name = root.querySelector("#deVn").value.trim() || suggestVarName(q), bad = FS.varNameError(st.sk, name);
        if (bad) return toast(bad, true, 4000);
        snapshot(); st.sk.vars = st.sk.vars || []; st.sk.vars.push({ name, v: r.v, q }); r.expr = name; r.ef = U.conv(q)[0]; delete r.exprErr;
        autosave(); render(); toast(`Variable ${name} = ${fU(r.v, q, 4)} now drives this dimension`); dimEditSheet(r);
      };
      if (root.querySelector("#deVars")) root.querySelector("#deVars").onclick = () => varsSheet(() => dimEditSheet(r));
      root.querySelectorAll("[data-deDia]").forEach((b) => b.onclick = () => { snapshot(); r.dia = b.dataset.dedia === "1"; autosave(); dimEditSheet(r); });
      root.querySelectorAll("[data-deSty]").forEach((b) => b.onclick = () => { snapshot(); if (b.dataset.desty) r.style = b.dataset.desty; else delete r.style; delete r.doff; autosave(); dimEditSheet(r); });
      root.querySelector("#dePlace").onclick = () => { snapshot(); delete r.doff; delete r.ang; delete r.loff; autosave(); render(); };
      root.querySelector("#deDel").onclick = () => { snapshot(); st.sk.rel.splice(st.sk.rel.indexOf(r), 1); FS.solveRelations(st.sk); changed(); done(); };
      root.querySelector("#deOk").onclick = done;
    });
  }
  function drawRelations() {
    const rs = st.sk.rel || []; if (!rs.length && !(st.relSel || []).length) { st.dimHits = []; return; }
    ctx.save(); ctx.font = "600 11px system-ui"; ctx.textBaseline = "middle"; ctx.textAlign = "center";
    const count = new Map(), tot = new Map();
    for (const r of rs) { if (FS.isDimension(r) && FS.dimGeom(st.sk, r)) continue; const id = r.a != null ? r.a : r.pa ? r.pa.e : null; if (id != null) tot.set(id, (tot.get(id) || 0) + 1); }
    st.dimHits = FS.drawDimensions(ctx, V, st.sk, { text: dimText, active: st.dimActive, hover: st.dimHover, bad: st.diag ? st.diag.bad : null, avoid: st.placedBoxes });   // ANSI dimensions (Y14.5 style)
    for (const r of rs) {
      if (FS.isDimension(r) && FS.dimGeom(st.sk, r)) continue;
      const id = r.a != null ? r.a : r.pa ? r.pa.e : null, e = id != null ? st.sk.byId(id) : null; if (!e) continue;
      const k = count.get(id) || 0; count.set(id, k + 1);
      if (k > 3) continue;                                   // at most three tags per edge, then "+N"
      const base = r.pa ? FS.pointOf(st.sk.byId(r.pa.e), r.pa.k) : e.point(0.5);
      const X = V.sx(base[0]) + 14 + 18 * k, Y = V.sy(base[1]) + 14;
      const more = k === 3 ? (tot.get(id) || 0) - 3 : 0; if (k === 3 && more < 2) { if (more < 1) continue; }
      const txt = k === 3 && more >= 2 ? "+" + more : FS.isDimension(r) ? dimText(r) : FS.REL_GLYPH[r.type];
      const w = Math.max(16, ctx.measureText(txt).width + 8);
      ctx.fillStyle = FS.isDimension(r) ? FS.DIM_BACK : "rgba(46,125,50,.9)"; ctx.fillRect(X - w / 2, Y - 8, w, 16);
      ctx.fillStyle = FS.isDimension(r) ? FS.dimStyle(r, { active: st.dimActive, hover: st.dimHover, bad: st.diag ? st.diag.bad : null }).c : "#fff"; ctx.fillText(txt, X, Y);
    }
    for (const it of st.relSel || []) {
      ctx.strokeStyle = "#ff9800"; ctx.lineWidth = 6; ctx.lineCap = "round";
      if (it.pt) { const pe = st.sk.byId(it.pt.e); if (!pe) continue; const q = FS.pointOf(pe, it.pt.k); ctx.beginPath(); ctx.arc(V.sx(q[0]), V.sy(q[1]), 7, 0, 7); ctx.stroke(); }
      else { const e = st.sk.byId(it.e); if (e) { ctx.beginPath(); FS.entPath(ctx, V, e); ctx.stroke(); } }
    }
    ctx.restore();
  }
  function modifySheet(focus) {
    const sel = st.sel, n = sel.length, lines = sel.filter((e) => e.kind === "line");
    const axis = lines[lines.length - 1];
    st.nextHL = { a: st.sel };
    openSheet(`<h2>Modify</h2><div class="sub">${n ? `${n} edge(s) selected` : "Select edges first: Select tool → Multi-select (or Shift+click / box select)."} </div>
      <h3 id="msFil">Corners (two lines that meet)</h3><div class="row">${inpU("fr", "Fillet radius", st.lastFillet || "", "length")}${inpU("cd", "Chamfer length", st.lastChamfer || "", "length")}</div>
      <div class="btnrow"><button class="btn" id="bFil" ${lines.length === 2 ? "" : "disabled"}>Fillet</button><button class="btn" id="bCha" ${lines.length === 2 ? "" : "disabled"}>Chamfer</button></div>
      <h3 id="msOff">Offset (one edge)</h3><div class="row">${inpU("od", "Offset distance", st.lastOffset || "", "length", "lines: to the left of start → end; arcs: outwards")}</div><div class="btnrow"><button class="btn" id="bOff" ${n === 1 ? "" : "disabled"}>Offset copy</button></div>
      <h3 id="msMir">Mirror</h3><div class="sub">Mirrors the other selected edges about the last selected line.</div><div class="btnrow"><button class="btn" id="bMir" ${n >= 2 && axis ? "" : "disabled"}>Mirror</button></div>
      <h3 id="msLin">Linear pattern</h3>${chipRow("lLive", [["1", "Live pattern (count and spacing can use variables)"], ["0", "Plain copies"]], st.patLive === false ? "0" : "1")}<div class="row">${inp("ln", "Count (incl. original)", st.patN || 3)}${inpU("ldx", "Spacing Δx", st.patDx || 0, "length")}${inpU("ldy", "Spacing Δy", st.patDy || 0, "length")}</div><div class="btnrow"><button class="btn" id="bLin" ${n ? "" : "disabled"}>Linear pattern</button></div>
      <h3 id="msCir">Circular pattern</h3><div class="row">${inp("cn", "Count (incl. original)", st.patCn || 6)}${inpU("ca", "Total angle", st.patCa || 360, "angle")}</div><div class="row">${inpU("ccx", "Centre x", st.patC ? st.patC[0] : 0, "length")}${inpU("ccy", "Centre y", st.patC ? st.patC[1] : 0, "length")}</div><div class="btnrow"><button class="btn" id="bCir" ${n ? "" : "disabled"}>Circular pattern</button></div>
      <h3>Other</h3><div class="btnrow"><button class="btn" id="bCon" ${n ? "" : "disabled"}>Toggle construction</button><button class="btn danger" id="bDel" ${n ? "" : "disabled"}>Delete</button></div>
      <div class="btnrow"><button class="btn primary" id="bOk">Done</button></div>`, (root) => {
      const g = (id, q) => q ? numU(root.querySelector("#" + id).value, q) : num(root.querySelector("#" + id).value);
      const run = (fn, msg) => { snapshot(); try { const r = fn(); FS.solveRelations(st.sk); changed(); toast(msg(r)); modifySheet(); } catch (err) { st.undo.pop(); toast(err.message, true, 4000); } };
      root.querySelector("#bFil").onclick = () => { const r = g("fr", "length"); if (!(r > 0)) return toast("Enter a fillet radius", true); st.lastFillet = r; run(() => FS.fillet(st.sk, lines[0], lines[1], r), () => `Fillet ${fU(r, "length")}`); };
      root.querySelector("#bCha").onclick = () => { const d = g("cd", "length"); if (!(d > 0)) return toast("Enter a chamfer length", true); st.lastChamfer = d; run(() => FS.chamfer(st.sk, lines[0], lines[1], d), () => `Chamfer ${fU(d, "length")}`); };
      root.querySelector("#bOff").onclick = () => { const d = g("od", "length"); if (!d) return toast("Enter an offset distance", true); st.lastOffset = d; run(() => FS.offset(st.sk, sel[0], d), () => "Offset copy added"); };
      root.querySelector("#bMir").onclick = () => run(() => FS.mirror(st.sk, sel.filter((e) => e !== axis), axis), (r) => `${r.length} edge(s) mirrored`);
      root.querySelector("#bLin").onclick = () => { st.patN = Math.max(2, Math.round(g("ln") || 2)); st.patDx = g("ldx", "length") || 0; st.patDy = g("ldy", "length") || 0; run(() => st.patLive === false ? FS.linearPattern(st.sk, sel, st.patN, st.patDx, st.patDy) : FS.addPatternFeature(st.sk, sel, st.patN, st.patDx, st.patDy), (r) => st.patLive === false ? `${r.length} edge(s) added` : `Live pattern: ${r.length} edge(s) · set its count from a variable in Variables`); };
      root.querySelectorAll("[data-lLive]").forEach((b) => b.onclick = () => { st.patLive = b.dataset.llive === "1"; modifySheet(); });
      root.querySelector("#bCir").onclick = () => { st.patCn = Math.max(2, Math.round(g("cn") || 2)); st.patCa = g("ca", "angle") || 360; st.patC = [g("ccx", "length") || 0, g("ccy", "length") || 0]; run(() => FS.circularPattern(st.sk, sel, st.patCn, st.patC, st.patCa * D2R), (r) => `${r.length} edge(s) added`); };
      root.querySelector("#bCon").onclick = () => run(() => { for (const e of sel) e.construction = !e.construction; }, () => "Construction toggled (construction edges bound no area)");
      if (focus) { const h = root.querySelector("#" + focus); if (h) { h.scrollIntoView({ block: "start" }); h.style.color = "var(--acc)"; } }
      root.querySelector("#bDel").onclick = () => run(() => { for (const e of sel) st.sk.remove(e); st.sk.rel = (st.sk.rel || []).filter((q) => FS.relationEntities(q).every((id) => st.sk.byId(id))); st.sel = []; }, () => "Deleted");
      root.querySelector("#bOk").onclick = closeSheet;
    });
  }

  // ---------------------------------------------------------- simple mode: primitives with exact sizes
  function primitiveSheet(kind, cutMode) {
    const [lo, hi] = st.sk.entities.length ? st.sk.bbox() : [[0, 0], [V.wx(V.W * 0.6) - V.wx(V.W * 0.4), V.wx(V.W * 0.6) - V.wx(V.W * 0.4)]];
    const S = Math.max(hi[0] - lo[0], hi[1] - lo[1]) || 0.05, c0 = st.sk.entities.length ? [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2] : [0, 0];
    const d = st.primLast && st.primLast[kind] || {};
    const val = (k, v) => d[k] != null ? d[k] : +(+v).toPrecision(3);
    const F = {
      rect: [["x", "Left x", val("x", c0[0] - S / 4), "length"], ["y", "Bottom y", val("y", c0[1] - S / 8), "length"], ["w", "Width", val("w", S / 2), "length"], ["h", "Height", val("h", S / 4), "length"], ["r", "Corner radius", val("r", 0), "length"]],
      circle: [["x", "Centre x", val("x", c0[0]), "length"], ["y", "Centre y", val("y", c0[1]), "length"], ["r", "Radius", val("r", S / 8), "length"]],
      poly: [["x", "Centre x", val("x", c0[0]), "length"], ["y", "Centre y", val("y", c0[1]), "length"], ["r", "Corner radius (circumradius)", val("r", S / 6), "length"], ["n", "Sides", val("n", 6), "count"], ["a", "Rotation", val("a", 0), "angle"]],
      slot: [["x", "Centre x", val("x", c0[0]), "length"], ["y", "Centre y", val("y", c0[1]), "length"], ["l", "Length (between end centres)", val("l", S / 3), "length"], ["w", "Width", val("w", S / 8), "length"], ["a", "Angle", val("a", 0), "angle"]],
      ring: [["x", "Centre x", val("x", c0[0]), "length"], ["y", "Centre y", val("y", c0[1]), "length"], ["r", "Outer radius", val("r", S / 6), "length"], ["ri", "Inner radius", val("ri", S / 12), "length"]],
    }[kind];
    const title = { rect: "Rectangle", circle: "Circle", poly: "Regular polygon", slot: "Slot", ring: "Ring (hollow)" }[kind];
    openSheet(`<h2>${title}</h2><div class="sub">Exact sizes in ${U.label("length")}. <b>Add</b> creates a new area (it takes the default material and can be changed in Setup); <b>Cut out</b> removes material where the shape is.</div>
      ${F.map(([k, l, v, q]) => `<div class="row">${q === "count" ? inp("pv_" + k, l, v) : inpU("pv_" + k, l, v, q)}</div>`).join("")}
      <div class="btnrow"><button class="btn" id="bBack">Cancel</button><button class="btn danger" id="bCut">Cut out</button><button class="btn primary" id="bAdd">Add</button></div>`, (root) => {
      const read = () => { const o = {}; for (const [k, , , q] of F) { const el = root.querySelector("#pv_" + k); o[k] = q === "count" ? num(el.value) : numU(el.value, q); } return o; };
      const make = (cut) => {
        const o = read(); if (Object.values(o).some((v) => v == null)) return toast("Fill in every size", true);
        st.primLast = Object.assign({}, st.primLast, { [kind]: o });
        snapshot(); let ents;
        try {
          if (kind === "rect") { if (!(o.w > 0 && o.h > 0)) throw new Error("Width and height must be > 0"); ents = o.r > 0 ? FS.roundedRect(st.sk, o.x, o.y, o.x + o.w, o.y + o.h, o.r) : FS.rectangle(st.sk, o.x, o.y, o.x + o.w, o.y + o.h); if (o.r > 0) ents = st.sk.entities.slice(-8); }
          else if (kind === "circle") { if (!(o.r > 0)) throw new Error("Radius must be > 0"); ents = [st.sk.add(new FS.Circle([o.x, o.y], o.r))]; }
          else if (kind === "poly") { if (!(o.r > 0 && o.n >= 3 && o.n <= FS.MAX_COUNT)) throw new Error(`Radius > 0 and 3 to ${FS.MAX_COUNT} sides`); ents = FS.polygonShape(st.sk, [o.x, o.y], o.r, Math.round(o.n), o.a * D2R); }
          else if (kind === "slot") { if (!(o.l > 0 && o.w > 0)) throw new Error("Length and width must be > 0"); ents = FS.slotShape(st.sk, [o.x, o.y], o.l, o.w, o.a * D2R); }
          else { if (!(o.r > o.ri && o.ri > 0)) throw new Error("Outer radius must exceed the inner radius"); const out = st.sk.add(new FS.Circle([o.x, o.y], o.r)), inn = st.sk.add(new FS.Circle([o.x, o.y], o.ri)); ents = [out, inn]; if (!cut) { st.sk._reg = null; FS.cutWith(st.sk, [inn]); } }
        } catch (err) { st.undo.pop(); return toast(err.message, true); }
        st.sk._reg = null;
        if (cut) { const r = FS.cutWith(st.sk, ents); toast(r.emptied ? `Cut out: ${r.emptied} area(s) removed` : "Nothing to cut there", !r.emptied); }
        else toast(`${title} added`);
        changed(); closeSheet(); fit();
      };
      root.querySelector("#bAdd").onclick = () => make(false);
      root.querySelector("#bCut").onclick = () => make(true);
      root.querySelector("#bBack").onclick = closeSheet;
    });
  }
  function setMode(m) {
    MODE = m; try { localStorage.setItem("fsm.mode", JSON.stringify(m)); } catch (e) { }
    if (m === "simple") st.tool = "select";
    buildToolbar(); render(); toast(m === "simple" ? "Simple mode: shapes with exact sizes" : "Advanced mode: full sketch tools");
  }
  // simple mode, Mesh tab: one choice of fineness
  function finenessSheet() {
    const sc = st.sk.scale(), cur = st.sk.physics.h, opts = [["Coarse", 30], ["Medium", 60], ["Fine", 120], ["Very fine", 240]];
    openSheet(`<h2>Mesh fineness</h2><div class="sub">Element size relative to the model (${fU(sc, "length")} across). Advanced mode has regions, radii and corner controls.</div>
      <div class="chips">${opts.map(([l, k]) => `<button class="chip ${Math.abs(cur - sc / k) < 1e-9 * sc ? "on" : ""}" data-fn="${k}">${l} · ${fU(sc / k, "length", 3)}</button>`).join("")}</div>
      <div class="btnrow"><button class="btn primary" id="bOk">Done</button></div>`, (root) => {
      root.querySelectorAll("[data-fn]").forEach((b) => b.onclick = () => { snapshot(); st.sk.physics.h = +(sc / +b.dataset.fn).toPrecision(3); changed(true); finenessSheet(); });
      root.querySelector("#bOk").onclick = closeSheet;
    });
  }

  // h from textbook correlations for the edge (sets a convection condition)
  function corrSheet(e) {
    const C = st.corr = Object.assign({ id: "plate", mat: "air", U: 1, dT: 20, L: e.kind === "circle" ? 2 * e.r : e.length(), Tinf: +e.bc.heatVal[1] || +st.sk.physics.Tref || 293.15 }, st.corr || {});
    const cor = FS.CORRELATIONS.find((c) => c.id === C.id), fluids = FS.MATERIALS.filter((m) => m.kind === "fluid");
    let r = null, err = ""; try { r = FS.correlationH(C.id, FS.matById(C.mat), C.Tinf + (cor.needs === "dT" ? C.dT / 2 : 0), st.sk.physics.pref, C.U, C.dT, C.L, st.sk.physics.g); } catch (x) { err = x.message; }
    st.nextHL = { a: [e] };
    openSheet(`<h2>h from a correlation</h2><div class="sub">Average heat transfer coefficient h = Nu·k/L for this edge (Incropera, ch. 7 and 9), fluid properties at the film temperature.</div>
      <h3>Configuration</h3>${chipRow("co", FS.CORRELATIONS.map((c) => [c.id, c.name]), C.id)}
      <div class="field"><label for="cf">Fluid</label><select id="cf">${fluids.map((m) => `<option value="${m.id}" ${m.id === C.mat ? "selected" : ""}>${m.name}</option>`).join("")}</select></div>
      <div class="row">${cor.needs === "U" ? inpU("cu", "Free-stream speed U∞", C.U, "velocity") : inpU("cd", "Surface − fluid ΔT", C.dT, "dtemp")}${inpU("cl", e.kind === "circle" || C.id.includes("cyl") ? "Diameter D" : "Length L", C.L, "length")}${inpU("ct", "Fluid T∞", C.Tinf, "temperature")}</div>
      ${r ? `<table class="kv">${r.Re != null ? `<tr><td>Reynolds Re</td><td>${fU(r.Re, "ratio", 4)}</td></tr>` : ""}${r.Ra != null ? `<tr><td>Rayleigh Ra</td><td>${fU(r.Ra, "ratio", 4)}</td></tr>` : ""}<tr><td>Prandtl Pr</td><td>${fU(r.Pr, "ratio", 3)}</td></tr><tr><td>Nusselt Nu</td><td>${fU(r.Nu, "ratio", 4)}</td></tr><tr><td><b>h</b></td><td><b>${fU(r.h, "htc", 4)}</b></td></tr></table><div class="sub">${r.note}</div>` : `<p class="sub">${err}</p>`}
      <div class="btnrow"><button class="btn" id="bBack">Back</button><button class="btn primary" id="bUse" ${r ? "" : "disabled"}>Use this h</button></div>`, (root) => {
      const upd = (k, q) => (ev) => { const v = q ? numU(ev.target.value, q) : ev.target.value; if (v == null || v === "") return; C[k] = v; corrSheet(e); };
      root.querySelectorAll("[data-co]").forEach((b) => b.onclick = () => { C.id = b.dataset.co; corrSheet(e); });
      root.querySelector("#cf").onchange = upd("mat");
      for (const [id, k, q] of [["cu", "U", "velocity"], ["cd", "dT", "dtemp"], ["cl", "L", "length"], ["ct", "Tinf", "temperature"]]) { const el = root.querySelector("#" + id); if (el) el.onchange = upd(k, q); }
      root.querySelector("#bBack").onclick = bcSheet;
      root.querySelector("#bUse").onclick = () => { snapshot(); for (const x of st.sel) { x.bc.heat = "convection"; x.bc.heatVal = [+r.h.toPrecision(5), C.Tinf]; x.bc.corr = { name: cor.name, Nu: r.Nu }; } changed(false); toast(`h = ${fU(r.h, "htc")}`); bcSheet(); };
    });
  }
  function setAreaMag(fi, mag) {
    const R = FS.regions(st.sk), f = R.faces[fi]; if (!f) return;
    snapshot();
    if (f.assigned < 0) st.sk.regions.push({ seed: f.pt.slice(), mat: FS.matCopy(f.mat), q: +f.q || 0 });
    const R2 = FS.regions(st.sk); st.sk.regions[R2.faces[fi].assigned >= 0 ? R2.faces[fi].assigned : st.sk.regions.length - 1].mag = mag;
    changed(false);
  }
  /* any per-area setting (chemistry: { C0, S, T }) on the area's region entry */
  function setAreaKey(fi, key, val) {
    const R = FS.regions(st.sk), f = R.faces[fi]; if (!f) return;
    snapshot();
    if (f.assigned < 0) st.sk.regions.push({ seed: f.pt.slice(), mat: FS.matCopy(f.mat), q: +f.q || 0 });
    const R2 = FS.regions(st.sk); st.sk.regions[R2.faces[fi].assigned >= 0 ? R2.faces[fi].assigned : st.sk.regions.length - 1][key] = val;
    changed(false);
  }
  function setAreaPorous(fi, porous) {
    const R = FS.regions(st.sk), f = R.faces[fi]; if (!f) return;
    snapshot();
    if (f.assigned < 0) st.sk.regions.push({ seed: f.pt.slice(), mat: FS.matCopy(f.mat), q: +f.q || 0 });
    const R2 = FS.regions(st.sk); st.sk.regions[R2.faces[fi].assigned >= 0 ? R2.faces[fi].assigned : st.sk.regions.length - 1].porous = porous;
    changed(false);
  }

  // ---------------------------------------------------------- areas & materials
  const MY_MATS = () => LS.get("fsm.mats", []);
  function setAreaMaterial(fi, mat, q) {
    const R = FS.regions(st.sk), f = R.faces[fi]; if (!f) return;
    snapshot();
    const entry = { seed: f.pt.slice(), mat: FS.matCopy(mat), q: q == null ? (+f.q || 0) : q };
    if (f.assigned >= 0) { entry.seed = st.sk.regions[f.assigned].seed; if (st.sk.regions[f.assigned].porous && mat.kind === "fluid") entry.porous = st.sk.regions[f.assigned].porous; if (st.sk.regions[f.assigned].chem) entry.chem = st.sk.regions[f.assigned].chem; st.sk.regions[f.assigned] = entry; } else st.sk.regions.push(entry);
    changed(false); st.mesh && (st.mesh.regions = FS.regions(st.sk));
  }
  function matPropsRows(m) {
    if (m.kind === "void") return `<tr><td>Empty</td><td>not meshed (cut-out)</td></tr>`;
    const q = FS.matProps(m, st.sk.physics.Tref, st.sk.physics.pref), r = [];
    r.push(["Density ρ", fU(q.rho, "density")], ["Specific heat c_p", fU(q.cp, "cp")], ["Conductivity k", fU(q.k, "conductivity")], ["Diffusivity α = k/(ρc_p)", fU(q.k / (q.rho * q.cp), "diffusivity")]);
    if (q.kind === "fluid") r.push(["Viscosity μ", fU(q.mu, "dynvisc")], ["Kinematic ν = μ/ρ", fU(q.mu / q.rho, "kinvisc")], ["Expansion β", fU(q.beta, "expansion")], ["Prandtl Pr", fU(q.mu * q.cp / q.k, "ratio", 3)]);
    return r.map(([a, b]) => `<tr><td>${a}</td><td>${b}</td></tr>`).join("");
  }
  function regionSheet(fi) {
    const R = FS.regions(st.sk), f = R.faces[fi]; if (!f) return;
    st.nextFace = fi;
    const m = f.mat, src = FS.MAT_SOURCES[m.src] || m.src || "";
    const fluidish = m.kind === "fluid";
    openSheet(`<h2>Area ${fi + 1}: ${m.name}</h2><div class="sub">Highlighted in lime green · ${m.kind === "void" ? "Empty: cut out of the model" : (fluidish ? (isChem() ? "Fluid: species diffuse and react" : "Fluid: flow + heat") : (isChem() ? "Solid: a wall for chemistry" : "Solid: heat conduction only"))} · ${fU(Math.abs(f.area), "area")}${(m.fn || m.gas) && !(st.sk.units.system === "nd") ? ` · properties at ${fU(st.sk.physics.Tref, "temperature")}${m.gas || m.fn === "air" ? `, ${fU(st.sk.physics.pref || 101325, "pressure")}` : ""}` : ""}</div>
      <table class="kv">${matPropsRows(m)}</table>${src ? `<div class="sub" style="margin-top:8px">Source: ${src}</div>` : ""}
      ${m.kind === "void" ? "" : `<h3>Heat generated in this area</h3>${sliderU("aq", "Volumetric heat source q‴", f.q || 0, "volheat", 0, st.sk.units.system === "nd" ? 10 : 1e7, "0 = none; e.g. a chip or a resistor")}`}
      ${fluidish ? (() => { const por = f.assigned >= 0 && st.sk.regions[f.assigned] ? st.sk.regions[f.assigned].porous : null; return `<h3>Porous zone (Darcy–Forchheimer)</h3><label class="switch">Packed bed, foam, filter or fin array as a porous medium<input type="checkbox" id="apo" ${por ? "checked" : ""}></label>${por ? `<div class="row">${inpU("aK", "Permeability K", por.K, "area")}${inpU("aC", "Forchheimer C_F", por.CF || 0, "ratio", "≈ 0.55 for packed beds")}</div><div class="sub">Momentum sink −(μ/K)u − (C_F ρ/√K)|u|u.</div>` : ""}`; })() : ""}
      ${isChem() ? FS.ChemUI.areaHtml(chemCtx(), fi, f) : ""}
      ${isMag() && m.kind !== "void" ? (() => { const mg = (f.assigned >= 0 && st.sk.regions[f.assigned] && st.sk.regions[f.assigned].mag) || { role: FS.magProps(m).type === "magnet" ? "magnet" : "none" }, mp = FS.magProps(m);
        return `<h3>Magnetic role</h3>${chipRow("mrole", [["none", mp.type === "steel" ? "Iron (nonlinear B–H)" : "Passive (μr = " + (mp.mur || 1) + ")"], ["magnet", "Permanent magnet"], ["coil", "Coil side"]], mg.role || "none")}
        ${mg.role === "magnet" ? `<div class="sub">Remanence B<sub>r</sub> ${mp.type === "magnet" ? mp.Br + " T, μ<sub>r</sub> " + mp.mur : "1.2 T (choose an NdFeB or ferrite material for exact values)"}.</div>${chipRow("mdir", [["radial", "Radial"], ["angle", "Along an angle"]], mg.dir || "radial")}${chipRow("msgn", [["1", mg.dir === "angle" ? "Along" : "North out"], ["-1", mg.dir === "angle" ? "Reversed" : "North in"]], String(mg.sign || 1))}${mg.dir === "angle" ? `<div class="row">${inpU("mang", "Magnetisation angle", mg.angle || 0, "angle")}</div>` : ""}` : ""}
        ${mg.role === "coil" ? `<div class="sub">Current density J = N i / area (${fU(Math.abs(f.area), "area")}).</div>${chipRow("mph", [["A", "Phase A"], ["B", "Phase B"], ["C", "Phase C"]], mg.phase || "A")}${chipRow("msgn", [["1", "Out of the screen (+)"], ["-1", "Into the screen (−)"]], String(mg.sign || 1))}<div class="row">${inp("mturns", "Turns in this coil side", mg.turns || st.sk.physics.mag.turns || 20)}</div>` : ""}`; })() : ""}
      <div class="btnrow"><button class="btn" id="bVoid">Make empty (cut out)</button><button class="btn" id="bCustom">Edit properties</button></div>
      <div class="btnrow"><button class="btn" id="bDone">Done</button><button class="btn primary" id="bPick">Change material</button></div>`, (root) => {
      if (isChem()) FS.ChemUI.areaBind(chemCtx(), root, fi, () => regionSheet(fi));
      const mgNow = () => Object.assign({}, (f.assigned >= 0 && st.sk.regions[f.assigned] && st.sk.regions[f.assigned].mag) || {});
      root.querySelectorAll("[data-mrole]").forEach((b) => b.onclick = () => { const r = b.dataset.mrole; setAreaMag(fi, r === "none" ? null : Object.assign(mgNow(), { role: r }, r === "coil" ? { phase: mgNow().phase || "A", sign: mgNow().sign || 1, turns: mgNow().turns || st.sk.physics.mag.turns || 20 } : { dir: mgNow().dir || "radial", sign: mgNow().sign || 1 })); regionSheet(fi); });
      root.querySelectorAll("[data-mdir]").forEach((b) => b.onclick = () => { setAreaMag(fi, Object.assign(mgNow(), { dir: b.dataset.mdir })); regionSheet(fi); });
      root.querySelectorAll("[data-msgn]").forEach((b) => b.onclick = () => { setAreaMag(fi, Object.assign(mgNow(), { sign: +b.dataset.msgn })); regionSheet(fi); });
      root.querySelectorAll("[data-mph]").forEach((b) => b.onclick = () => { setAreaMag(fi, Object.assign(mgNow(), { phase: b.dataset.mph })); regionSheet(fi); });
      const mang = root.querySelector("#mang"); if (mang) mang.onchange = () => { const v = numU(mang.value, "angle"); if (v != null) { setAreaMag(fi, Object.assign(mgNow(), { angle: v })); regionSheet(fi); } };
      const mt = root.querySelector("#mturns"); if (mt) mt.onchange = () => { const v = Math.round(num(mt.value)); if (v > 0) { setAreaMag(fi, Object.assign(mgNow(), { turns: v })); regionSheet(fi); } };
      const aq = root.querySelector("#aq"); if (aq) aq.onchange = () => { const v = numU(aq.value, "volheat"); if (v == null) return; setAreaMaterial(fi, m, v); regionSheet(fi); };
      root.querySelector("#bPick").onclick = () => matPicker(fi);
      const apo = root.querySelector("#apo"); if (apo) apo.onchange = () => { setAreaPorous(fi, apo.checked ? { K: U.nd() ? 0.01 : 1e-8, CF: 0.55 } : null); regionSheet(fi); };
      const porIn = (id, key, q) => { const el = root.querySelector("#" + id); if (el) el.onchange = () => { const v = numU(el.value, q); if (v == null || v < 0) return; const cur = Object.assign({}, st.sk.regions[FS.regions(st.sk).faces[fi].assigned].porous); cur[key] = v; setAreaPorous(fi, cur); }; };
      porIn("aK", "K", "area"); porIn("aC", "CF", "ratio");
      root.querySelector("#bCustom").onclick = () => { st.customKind = null; customMatSheet(fi, m); };
      root.querySelector("#bVoid").onclick = () => { setAreaMaterial(fi, FS.matById("void")); regionSheet(fi); };
      root.querySelector("#bDone").onclick = () => { st.selFace = null; closeSheet(); render(); };
    });
  }
  function matPicker(fi, cat, query) {
    cat = cat || st.matCat || "All"; st.matCat = cat;
    const mine = MY_MATS().map((m) => Object.assign({}, m, { cat: "My materials" }));
    const all = FS.MATERIALS.concat(mine);
    const cats = ["All"].concat(mine.length ? ["My materials"] : []).concat(FS.MAT_CATS);
    const rowsFor = (qs) => {
      const q = (qs || "").toLowerCase().trim();
      const list = all.filter((m) => (cat === "All" || m.cat === cat) && (!q || m.name.toLowerCase().includes(q) || (m.cat || "").toLowerCase().includes(q)));
      return list.map((m) => { const pr = m.kind === "void" ? null : FS.matProps(m, st.sk.physics.Tref, st.sk.physics.pref); return `<button data-mid="${encodeURIComponent(m.id)}" data-mine="${m.cat === "My materials" ? 1 : 0}"><span class="swatch" style="background:${FS.matColor(m) || "#fff"}"></span><span>${m.name}</span><span class="meta">${pr ? (pr.kind === "fluid" ? fU(pr.mu / pr.rho, "kinvisc", 3) : fU(pr.k, "conductivity", 3)) : "cut-out"}</span></button>`; }).join("") || '<p class="sub">No match. Try the online search.</p>';
    };
    st.nextFace = fi;
    openSheet(`<h2>Choose a material</h2><div class="sub">For area ${fi + 1} (highlighted in lime green). ${all.length} materials: handbook values with sources; air, water and gases depend on the reference temperature and pressure (Physics).</div>
      <div class="field"><label for="ms">Search</label><input id="ms" type="search" placeholder="e.g. copper, glycol, helium" value="${query || ""}"></div>
      <div class="chips" style="margin-top:8px">${cats.map((c) => `<button class="chip ${c === cat ? "on" : ""}" data-mcat="${c}">${c}</button>`).join("")}</div>
      <div class="list" id="mlist">${rowsFor(query)}</div>
      <div class="btnrow"><button class="btn" id="bBack">Back</button><button class="btn" id="bCustom">Custom…</button><button class="btn" id="bOnline">Search online</button></div>`, (root) => {
      const bindRows = () => root.querySelectorAll("[data-mid]").forEach((b) => b.onclick = () => {
        const id = decodeURIComponent(b.dataset.mid), m = all.find((x) => x.id === id && ((x.cat === "My materials") === (b.dataset.mine === "1")));
        setAreaMaterial(fi, m); toast(`Area ${fi + 1}: ${m.name}`);
        if (m.kind === "void") regionSheet(fi); else { st.customKind = null; customMatSheet(fi, m); }   // properties pop up, ready to edit
      });
      bindRows();
      const ms = root.querySelector("#ms");
      ms.oninput = () => { root.querySelector("#mlist").innerHTML = rowsFor(ms.value); bindRows(); };
      root.querySelectorAll("[data-mcat]").forEach((b) => b.onclick = () => matPicker(fi, b.dataset.mcat, ms.value));
      root.querySelector("#bBack").onclick = () => regionSheet(fi);
      root.querySelector("#bCustom").onclick = () => customMatSheet(fi, null);
      root.querySelector("#bOnline").onclick = () => onlineSheet(fi, ms.value);
    });
  }
  /* material properties: shown when a material is chosen (or Custom…), every value editable; Apply uses the
     values for this area (an edited copy if anything changed), Save also keeps it in My materials */
  function customMatSheet(fi, base, note) {
    const b = base && base.kind !== "void" ? FS.matProps(base, st.sk.physics.Tref, st.sk.physics.pref) : { kind: "solid", rho: "", cp: "", k: "", mu: "", beta: "" };
    const kind = st.customKind || b.kind || "solid";
    const tdep = base && (base.fn || base.gas);
    st.nextFace = fi;
    const sub = note || (base && base.kind !== "void" ? `Area ${fi + 1} (highlighted). Type any value to change it.${tdep ? ` Air, water and gases depend on temperature: these are the values at T_ref = ${fU(st.sk.physics.Tref, "temperature")}; editing one makes a constant-property copy.` : ""} Source: ${FS.MAT_SOURCES[base.src] || base.src || "user"}.` : "Constant properties. Saved to “My materials” on this device and stored in the sketch.");
    openSheet(`<h2>${base && base.kind !== "void" ? "Material properties" : "Custom material"}</h2><div class="sub">${sub}</div>
      <div class="field"><label for="cn">Name</label><input id="cn" type="text" value="${base && base.kind !== "void" ? (base.name || "").replace(/"/g, "") : "My material"}"></div>
      ${chipRow("ck", [["solid", "Solid"], ["fluid", "Fluid (liquid or gas)"]], kind)}
      <div class="row">${inpU("cr", "Density ρ", b.rho, "density")}${inpU("cc", "Specific heat c_p", b.cp, "cp")}</div>
      <div class="row">${inpU("ckk", "Conductivity k", b.k, "conductivity")}</div>
      ${kind === "fluid" ? `<div class="row">${inpU("cm", "Viscosity μ", b.mu, "dynvisc")}${inpU("cb", "Expansion β", b.beta, "expansion", "0 = no buoyancy")}</div>` : ""}
      ${kind === "solid" ? (() => { const mp = base && base.kind !== "void" ? FS.mechProps(base) : null; return `<div class="sub" style="margin-top:8px">Elastic properties (for structural analysis)</div><div class="row">${inp("cE", "Young's modulus E [GPa]", mp ? +(mp.E / 1e9).toPrecision(4) : "")}${inp("cnu", "Poisson's ratio ν", mp ? mp.nu : "")}${inp("csy", "Yield strength [MPa]", mp && isFinite(mp.sy) ? +(mp.sy / 1e6).toPrecision(4) : "")}</div>`; })() : ""}
      <div class="btnrow grid2"><button class="btn" id="bBack">Back</button><button class="btn" id="bApply">Apply to area</button><button class="btn primary" id="bSave">Save to My materials</button>${base && base.kind !== "void" ? '<button class="btn" id="bLib">Reset values</button>' : ""}</div>`, (root) => {
      root.querySelectorAll("[data-ck]").forEach((x) => x.onclick = () => { st.customKind = x.dataset.ck; customMatSheet(fi, readM() || base, note); });
      const g = (id, q) => { const el = root.querySelector("#" + id); return el ? numU(el.value, q) : null; };
      const gv = (id, k) => { const el = root.querySelector("#" + id); const v = el ? num(el.value) : null; return v != null && isFinite(v) && v > 0 ? v * k : undefined; };
      const readM = () => ({ id: "my-" + Date.now().toString(36), name: root.querySelector("#cn").value.trim() || "My material", cat: "Custom", kind, rho: g("cr", "density"), cp: g("cc", "cp"), k: g("ckk", "conductivity"), mu: kind === "fluid" ? g("cm", "dynvisc") : undefined, beta: kind === "fluid" ? (g("cb", "expansion") || 0) : undefined, E: kind === "solid" ? gv("cE", 1e9) : undefined, nu: kind === "solid" ? gv("cnu", 1) : undefined, sy: kind === "solid" ? gv("csy", 1e6) : undefined, src: base && base.src === "W" ? "W" : "U" });
      root.querySelector("#bBack").onclick = () => { st.customKind = null; regionSheet(fi); };
      const mb = base && base.kind !== "void" ? FS.mechProps(base) : null;
      const changedMech = (m) => kind === "solid" && mb && [["E", mb.E], ["nu", mb.nu], ["sy", mb.sy]].some(([q, v]) => m[q] != null && isFinite(v) && Math.abs(m[q] - v) > 1e-6 * Math.abs(v));
      const changed0 = (m) => !base || base.kind === "void" || kind !== b.kind || changedMech(m) || ["rho", "cp", "k"].concat(kind === "fluid" ? ["mu", "beta"] : []).some((q) => !(Math.abs((+m[q] || 0) - (+b[q] || 0)) <= 1e-9 * Math.max(Math.abs(+b[q] || 0), 1e-30)));
      const valid = (m) => (m.rho > 0 && m.cp > 0 && m.k > 0) && (kind !== "fluid" || m.mu > 0);
      root.querySelector("#bApply").onclick = () => {
        const m = readM(); if (!valid(m)) return toast(`Enter ρ, c_p, k${kind === "fluid" ? " and μ" : ""} (all > 0)`, true);
        st.customKind = null;
        if (!changed0(m)) { setAreaMaterial(fi, base); toast(`Area ${fi + 1}: ${base.name}`); return regionSheet(fi); }
        if (base && base.kind !== "void" && m.name === base.name) m.name = base.name.replace(/ \(.*\)$/, "") + " (edited)";
        snapshot(); setAreaMaterial(fi, m); toast(`Area ${fi + 1}: ${m.name}`); regionSheet(fi);
      };
      const lib = root.querySelector("#bLib"); if (lib) lib.onclick = () => { st.customKind = null; customMatSheet(fi, base, note); };
      root.querySelector("#bLegal").onclick = legalSheet; root.querySelector("#bNotices").onclick = () => noticesSheet(menuSheet);
      root.querySelector("#bSave").onclick = () => {
        const m = readM();
        if (!valid(m)) return toast(`Enter ρ, c_p, k${kind === "fluid" ? " and μ" : ""} (all > 0)`, true);
        const mine = MY_MATS().filter((x) => x.name !== m.name); mine.push(m); LS.set("fsm.mats", mine);
        st.customKind = null; setAreaMaterial(fi, m); toast(`Saved “${m.name}”`); regionSheet(fi);
      };
    });
  }
  function onlineSheet(fi, term, results, err) {
    st.nextFace = fi;
    openSheet(`<h2>Search online</h2><div class="sub">Looks up density, conductivity and specific heat in Wikidata (query.wikidata.org). Only your search word is sent, and only when you tap Search. Fluids also need a viscosity, which you enter.</div>
      <div class="field"><label for="ot">Material</label><input id="ot" type="search" value="${(term || "").replace(/"/g, "")}" placeholder="e.g. tungsten carbide"></div>
      <button class="btn primary block" id="bGo" style="margin-top:8px">Search</button>
      ${err ? `<p class="sub" style="color:#c62828">${err}</p>` : ""}
      ${results ? `<div class="list">${results.map((r, i) => `<button data-wr="${i}"><span>${r.name}</span><span class="meta">${[r.rho != null ? fU(r.rho, "density", 3) : "", r.k != null ? fU(r.k, "conductivity", 3) : "", r.cp != null ? fU(r.cp, "cp", 3) : ""].filter(Boolean).join(" · ")}${r.missing.length ? " · missing " + r.missing.join(", ") : ""}</span></button>`).join("") || '<p class="sub">Nothing with thermal properties found.</p>'}</div>` : ""}
      <div class="btnrow"><button class="btn" id="bBack">Back</button></div>`, (root) => {
      root.querySelector("#bBack").onclick = () => matPicker(fi);
      root.querySelector("#bGo").onclick = async () => {
        const t = root.querySelector("#ot").value.trim(); if (!t) return toast("Enter a material name", true);
        busy(true, "Searching Wikidata…");
        try { const r = await FS.searchWikidata(t); busy(false); onlineSheet(fi, t, r); }
        catch (e) { busy(false); onlineSheet(fi, t, null, "Online search failed: " + (e.message || "no connection") + ". The built-in library works offline."); }
      };
      root.querySelectorAll("[data-wr]").forEach((b) => b.onclick = () => {
        const r = results[+b.dataset.wr];
        customMatSheet(fi, { id: r.id, name: r.name, kind: "solid", rho: r.rho, cp: r.cp, k: r.k, src: "W" }, `From Wikidata (${r.id.replace("wd:", "")})${r.missing.length ? ": fill in " + r.missing.join(", ") : ""}. Check the values before using them.`);
      });
    });
  }

  // ---------------------------------------------------------- appearance (menu colours, text size)
  const ACCENTS = { blue: ["#1e88e5", "#e8f1fc"], teal: ["#00897b", "#e0f2f1"], purple: ["#7e57c2", "#ede7f6"], orange: ["#ef6c00", "#fff3e0"], green: ["#2e7d32", "#e8f5e9"], red: ["#c62828", "#ffebee"], graphite: ["#546e7a", "#eceff1"] };
  const BARS = { navy: ["#123047", "#1c4566", "#cfe0ef", "#64b5f6"], accent: null, graphite: ["#263238", "#37474f", "#cfd8dc", "#90a4ae"], black: ["#0f1418", "#1a2127", "#c6ced6", "#8fb7da"] };
  const THEME0 = { mode: "light", accent: "blue", bar: "navy", text: "m" };
  function applyTheme() {
    const T = Object.assign({}, THEME0, LS.get("fsm.theme", {})), b = document.body, r = document.documentElement.style;
    const dark = T.mode === "dark" || (T.mode === "system" && window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches);
    b.classList.toggle("theme-dark", dark);
    for (const k of ["s", "m", "l", "xl"]) b.classList.toggle("text-" + k, T.text === k);
    const [acc, acc2] = ACCENTS[T.accent] || ACCENTS.blue;
    r.setProperty("--acc", acc); r.setProperty("--acc2", dark ? "rgba(255,255,255,.08)" : acc2);
    const bar = BARS[T.bar] || [shade(acc, -0.55), shade(acc, -0.4), "#e3ecf5", shade(acc, 0.45)];
    r.setProperty("--bar", bar[0]); r.setProperty("--bar2", bar[1]); r.setProperty("--tabtext", bar[2]); r.setProperty("--tabon", bar[3]);
    const meta = document.querySelector('meta[name="theme-color"]'); if (meta) meta.setAttribute("content", bar[0]);
  }
  function shade(hex, f) {      // f < 0 darker, f > 0 lighter
    const n = parseInt(hex.slice(1), 16), c = [n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.round(f < 0 ? v * (1 + f) : v + (255 - v) * f));
    return "#" + c.map((v) => v.toString(16).padStart(2, "0")).join("");
  }
  function appearanceSheet() {
    const T = Object.assign({}, THEME0, LS.get("fsm.theme", {}));
    openSheet(`<h2>Appearance</h2><div class="sub">Colours of the menus, bars and sheets, and the text size. The drawing itself keeps its own colours (see Display for results).</div>
      <h3>Theme</h3>${chipRow("tm", [["light", "Light"], ["dark", "Dark"], ["system", "Follow the device"]], T.mode)}
      <h3>Accent colour</h3><div class="swatches">${Object.entries(ACCENTS).map(([k, [c]]) => `<button data-ta="${k}" class="${T.accent === k ? "on" : ""}" style="background:${c}" aria-label="${k}" title="${k}"></button>`).join("")}</div>
      <h3>Top bar</h3>${chipRow("tb", [["navy", "Navy"], ["accent", "Accent"], ["graphite", "Graphite"], ["black", "Black"]], T.bar)}
      <h3>Text size</h3>${chipRow("tt", [["s", "Small"], ["m", "Medium"], ["l", "Large"], ["xl", "Extra large"]], T.text)}
      <div class="btnrow"><button class="btn" id="bReset">Reset</button><button class="btn primary" id="bOk">Done</button></div>`, (root) => {
      const set = (k, v) => { const t = Object.assign({}, THEME0, LS.get("fsm.theme", {}), { [k]: v }); LS.set("fsm.theme", t); applyTheme(); toolbarCues(); appearanceSheet(); };
      root.querySelectorAll("[data-tm]").forEach((b) => b.onclick = () => set("mode", b.dataset.tm));
      root.querySelectorAll("[data-ta]").forEach((b) => b.onclick = () => set("accent", b.dataset.ta));
      root.querySelectorAll("[data-tb]").forEach((b) => b.onclick = () => set("bar", b.dataset.tb));
      root.querySelectorAll("[data-tt]").forEach((b) => b.onclick = () => set("text", b.dataset.tt));
      root.querySelector("#bReset").onclick = () => { LS.set("fsm.theme", THEME0); applyTheme(); appearanceSheet(); };
      root.querySelector("#bOk").onclick = closeSheet;
    });
  }
  applyTheme();
  if (window.matchMedia) try { window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", applyTheme); } catch (e) { }

  // ---------------------------------------------------------- units
  function unitsSheet() {
    const u = st.sk.units, nd = u.system === "nd";
    const QS = ["length", "area", "velocity", "pressure", "stress", "temperature", "dtemp", "density", "dynvisc", "kinvisc", "diffusivity", "conductivity", "cp", "heatflux", "htc", "volheat", "heatline", "forceline", "flowline", "expansion", "accel", "angvel", "flux", "curdens", "time"];
    openSheet(`<h2>Units</h2><div class="sub">Values are stored in SI; units only change how numbers are shown and typed. Every number is shown with its unit.</div>
      ${nd ? `<p class="sub"><b>This sketch is a non-dimensional benchmark</b>: all values are [–]. Start a new sketch (☰ → New blank) for real units.</p>` :
      `<h3>System</h3>${chipRow("us", [["mm", "Engineering (mm, °C)"], ["si", "SI (m, K)"], ["imp", "Imperial (in, °F)"]], u.system)}
      <h3>Per quantity</h3>${QS.map((q) => `<div class="row" style="align-items:center"><div style="flex:1">${U.QNAME[q]}</div><select data-uq="${q}" style="flex:1;min-height:40px">${U.choices(q).map((c) => `<option ${c === U.unit(q) ? "selected" : ""}>${c}</option>`).join("")}</select></div>`).join("")}`}
      <div class="btnrow"><button class="btn primary" id="bOk">Done</button></div>`, (root) => {
      root.querySelectorAll("[data-us]").forEach((b) => b.onclick = () => { st.sk.units = { system: b.dataset.us, over: {} }; LS.set("fsm.units", st.sk.units); autosave(); applyUnits(); buildToolbar(); render(); unitsSheet(); });
      root.querySelectorAll("[data-uq]").forEach((sel) => sel.onchange = () => { st.sk.units.over = Object.assign({}, st.sk.units.over, { [sel.dataset.uq]: sel.value }); LS.set("fsm.units", st.sk.units); autosave(); applyUnits(); render(); });
      root.querySelector("#bOk").onclick = closeSheet;
    });
  }

  // fluid|fluid interfaces need a decision (thin wall or open) before solving
  function unsetInterfaces() {
    if (isChem()) return [];                // chemistry: lines between fluid areas are open (species cross them)
    let R; try { R = FS.regions(st.sk); } catch (e) { return []; }
    const ids = new Set(); for (const p of R.pieces) if (p.role === "ff" && !p.iface) ids.add(p.e.id);
    return st.sk.entities.filter((e) => ids.has(e.id));
  }
  function interfaceAsk(then) {
    const es = unsetInterfaces(); if (!es.length) return then();
    st.sel = es.slice(); render();
    st.nextHL = { a: es };
    openSheet(`<h2>Interfaces between fluids</h2><div class="sub">These edges separate two different fluids (highlighted). Choose for each one: a <b>thin wall</b> (no flow across, heat conducts) or <b>open</b> (flow crosses; for similar densities only).</div>
      <div class="list">${es.map((e) => `<div data-hl="${e.id}" style="padding:8px 0;border-bottom:1px solid var(--line)"><div><b>#${e.id}</b> ${describeEnt(e)}</div>${chipRow("fi" + e.id, [["wall", "Thin wall"], ["open", "Open"]], st.sk.ifaces[e.id] || "")}</div>`).join("")}</div>
      <div class="btnrow"><button class="btn" id="bAllW">All thin walls</button><button class="btn primary" id="bGo">Solve ▶</button></div>`, (root) => {
      for (const e of es) root.querySelectorAll(`[data-fi${e.id}]`).forEach((b) => b.onclick = () => { st.sk.ifaces[e.id] = b.dataset["fi" + e.id]; root.querySelectorAll(`[data-fi${e.id}]`).forEach((x) => x.classList.toggle("on", x === b)); });
      root.querySelector("#bAllW").onclick = () => { for (const e of es) st.sk.ifaces[e.id] = "wall"; changed(false); closeSheet(); st.sel = []; then(); };
      root.querySelector("#bGo").onclick = () => { if (es.some((e) => !st.sk.ifaces[e.id])) return toast("Choose thin wall or open for every interface", true); changed(false); closeSheet(); st.sel = []; then(); };
    });
  }

  function summarySheet() {
    const s = st.solver; if (!s) return toast("Solve first", true);
    const d = st.diag || (st.diag = s.diagnostics()), cc = FS.classCounts(s.m);
    const ok = (x, lim) => `<span class="${Math.abs(x) <= lim ? "good" : "bad"}">${fmtN(x)}</span>`;
    const okU = (x, lim, q) => `<span class="${Math.abs(x) <= lim ? "good" : "bad"}">${fU(x, q)}</span>`;
    let rows = `<tr><td>Unknowns (DOF)</td><td>${s.ndof}</td></tr><tr><td>Solve time</td><td>${fU(s.info.time, "cputime", 3)}</td></tr>
      <tr><td>Elements (${FS.ELEMENT} triangles)</td><td>${s.m.nt}</td></tr>${s.nframes > 1 ? `<tr><td>Time shown</td><td>t = ${fU(s.t, "time")} (${s.frame + 1}/${s.nframes})</td></tr>` : ""}<tr><td>middle / wall / corner cells</td><td>${cc.middle} / ${cc.wall} / ${cc.corner}</td></tr>
      <tr><td>Min. mesh angle</td><td>${fU(s.m.minAngle, "angle", 3)}</td></tr>`;
    if (s.flow) rows += `<tr><td>Net mass outflow ∮u·n (per unit depth)</td><td>${okU(d.netOutflow, 1e-8 * Math.max(1e-12, d.inflow) + 1e-14, "flowline")}</td></tr><tr><td>Inflow rate (per unit depth)</td><td>${fU(d.inflow, "flowline")}</td></tr><tr><td>‖∇·u‖ / ‖∇u‖ (weak)</td><td>${fU(d.divRel, "ratio")}</td></tr>`;
    if (s.heat) rows += `<tr><td>Energy balance error</td><td>${okU(d.energyRel * 100, 1, "ratio")} %</td></tr><tr><td>Heat advected out (per unit depth)</td><td>${fU(d.advOut || 0, "heatline")}</td></tr>${d.heatSource ? `<tr><td>Heat generated in areas</td><td>${fU(d.heatSource, "heatline")}</td></tr>` : ""}`;
    if (s.magnetic) rows += `<tr><td>Peak flux density |B|</td><td>${fmtN(d.Bmax)} T</td></tr><tr><td>Torque (air gap)</td><td>${d.torque != null ? fmtN(d.torque) + " N·m" : "–"}</td></tr><tr><td>Magnet flux linkage per phase</td><td>${fmtN(s.psiPM * 1e3)} mWb</td></tr><tr><td>Newton iterations (nonlinear steel)</td><td>${s.info.newton}</td></tr>`;
    if (s.structural) {
      rows += `<tr><td>Peak von Mises stress</td><td>${fU(d.vmMax, "stress")}${d.vmAt ? ` at (${fU(d.vmAt[0], "length")}, ${fU(d.vmAt[1], "length")})` : ""}</td></tr><tr><td>Largest displacement</td><td>${fU(d.dispMax, "length")}</td></tr><tr><td>Lowest safety factor (yield / von Mises)</td><td><span class="${d.sfMin >= 1.5 ? "good" : "bad"}">${fmtN(d.sfMin)}</span></td></tr>`;
      for (const e of st.sk.entities) if (["fixed", "roller", "disp"].includes(e.bc.sbc)) { const [fx, fy] = s.force(e.id); rows += `<tr><td>Reaction at #${e.id} (${e.bc.sbc})</td><td>(${fmtN(fx)}, ${fmtN(fy)}) N${s.model === "strain" ? "/m" : ""}</td></tr>`; }
    }
    let ent = "";
    for (const e of st.sk.entities) {
      const parts = [];
      if (s.flow && (e.bc.flow === "wall" || e.bc.flow === "moving")) { const [fx, fy] = s.force(e.id); if (fx || fy) parts.push(`F = (${fU(fx, "forceline")}, ${fU(fy, "forceline")})`); }
      if (s.heat && e.bc.heat !== "insulated") parts.push(`heat in ${fU(d.heatPer[e.id], "heatline")}`);
      if (parts.length) ent += `<tr><td><span class="swatch" style="display:inline-block;background:${FS.FLOW_COLOR[e.bc.flow]}"></span> #${e.id} ${e.kind}</td><td>${parts.join("<br>")}</td></tr>`;
    }
    let areas = ""; try { const R = st.sk._reg || FS.regions(st.sk); areas = R.faces.map((f, i) => `<tr><td><span class="swatch" style="display:inline-block;background:${FS.matColor(f.mat) || "#fff"}"></span> Area ${i + 1}: ${f.mat.name}</td><td>${fU(Math.abs(f.area), "area")}${f.q ? "<br>" + fU(f.q, "volheat") : ""}</td></tr>`).join(""); } catch (e) { }
    openSheet(`<h2>Results summary</h2><div class="sub">Conservation checks verify the physics of this run. Forces and heat rates are per unit depth (2-D).</div>
      <h3>Run & checks</h3><table class="kv">${rows}</table>${areas ? `<h3>Areas & materials</h3><table class="kv">${areas}</table>` : ""}
      ${ent ? `<h3>Per edge (force by fluid, heat into fluid)</h3><table class="kv">${ent}</table>` : ""}
      <div class="btnrow"><button class="btn primary" id="bOk">Close</button></div>`, (root) => { root.querySelector("#bOk").onclick = closeSheet; });
  }

  /* ---- sketch tool panel (side rail): SolidWorks-style groups; a group opens its flyout when you hover over it
     with a mouse or an S Pen / EMR pen (pointer events report pen hover), or when you tap it */
  const NA = "not available yet";
  const RAIL = [
    { id: "select", icon: "select", label: "Select", act: "tool:select" },
    { id: "draw", icon: "pencil", label: "Draw", items: [
      ["tool:line", "line", "Line"], ["tool:cline", "cline", "Centerline", "construction line"], ["tool:rect", "rect", "Rectangle"], ["tool:slot", "slot", "Slot"],
      ["tool:circle", "circle", "Circle"], ["tool:carc", "carc", "Centre-point arc"], ["tool:arc3", "arc3", "3-point arc"], ["tool:poly", "poly", "Polygon"],
      ["tool:spline", "spline", "Spline", "tap points · handles shape it"], ["tool:eqcurve", "fx", "Equation driven curve", "y = f(x) or x(t), y(t)"], [null, "ellipse", "Ellipse", NA], [null, "parabola", "Parabola", NA], [null, "conic", "Conic", NA], [null, "point", "Point", NA], [null, "text", "Text", NA]] },
    { id: "modify", icon: "trim", label: "Modify", items: [
      ["tool:trim", "trim", "Trim", "power trim: tap a piece"], ["tool:extend", "extend", "Extend", "to the next edge"], ["tool:split", "split", "Split", "at a tapped point"],
      ["mod:msFil", "fillet", "Sketch fillet", "two selected lines"], ["mod:msFil", "chamfer", "Sketch chamfer", "two selected lines"], ["mod:msOff", "offset", "Offset entities", "one selected edge"],
      ["cut", "cut", "Cut (shape subtraction)"], [null, "copy", "Convert entities", NA], [null, "cline", "Intersection curve", NA]] },
    { id: "copy", icon: "move", label: "Copy & arrange", items: [
      ["mod:msMir", "mirror", "Mirror entities", "about the last selected line"], ["mod:msLin", "linpat", "Linear sketch pattern"], ["mod:msCir", "cirpat", "Circular sketch pattern"],
      ["xf:move", "move", "Move entities"], ["xf:copy", "copy", "Copy entities"], ["xf:rotate", "rotate", "Rotate entities"], ["xf:scale", "scale", "Scale entities"],
      [null, "mirror", "Dynamic mirror", NA], [null, "scale", "Stretch entities", NA]] },
    { id: "define", icon: "dim", label: "Define", items: [
      ["tool:dim", "dim", "Smart dimension"], ["tool:relate", "relate", "Add relations"], ["rel:list", "list", "Display / delete relations"], ["rel:full", "lock", "Fully define sketch"]] },
    { id: "help", icon: "construct", label: "Helpers", items: [
      ["constr", "construct", "Construction geometry", "toggle on the selection"], ["xy", "xy", "Type XY"], ["snap", "snap", "Snapping"], ["clear", "trash", "Clear all"], [null, "picture", "Sketch picture", NA]] },
  ];
  const railOn = () => st.tab === "sketch" && MODE !== "simple" && LS.get("fsm.rail", "left") !== "off";
  const actGroup = () => { const a = st.railAct || "tool:" + st.tool; for (const g of RAIL) if (g.act === a || (g.items || []).some((it) => it[0] === a)) return g.id; return null; };
  let railOpen = null, railTimer = null;
  function runAct(a) {                     // the same actions as the toolbar (one code path)
    if (a.startsWith("mod:")) { st.railAct = null; return modifySheet(a.slice(4)); }
    if (a.startsWith("xf:")) return transformSheet(a.slice(3));
    if (a === "rel:list") return relListSheet();
    if (a === "rel:full") return fullyDefineSheet();
    if (a === "constr") {
      if (!st.sel.length) return toast("Select edges first (Select tool), then toggle construction", true);
      snapshot(); for (const e of st.sel) e.construction = !e.construction; changed(); return toast("Construction toggled: construction edges bound no area");
    }
    const b = document.createElement("button"); b.dataset.act = a; b.style.display = "none"; $("toolbar").appendChild(b); b.click(); b.remove();
  }
  function railUpdate() {
    const r = $("rail"), on = railOn(), side = LS.get("fsm.rail", "left");
    r.classList.toggle("hidden", !on); r.classList.toggle("right", side === "right");
    if (!on) { closeFly(); return; }
    const cur = actGroup();
    r.innerHTML = RAIL.map((g, i) => `${i === 1 ? '<div class="rsep"></div>' : ""}<button class="rgrp ${g.act ? "plain" : ""} ${cur === g.id ? "on" : ""} ${railOpen === g.id ? "open" : ""}" data-rg="${g.id}" title="${g.label}" aria-label="${g.label}" ${g.items ? 'aria-haspopup="true"' : ""}>${svg(g.icon)}</button>`).join("");
    r.querySelectorAll("[data-rg]").forEach((b) => {
      const g = RAIL.find((x) => x.id === b.dataset.rg);
      b.addEventListener("pointerenter", (e) => { if (e.pointerType === "mouse" || e.pointerType === "pen") { clearTimeout(railTimer); if (g.items) openFly(g, b); else closeFly(); } });
      b.addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse" || e.pointerType === "pen") railTimer = setTimeout(closeFly, 380); });
      b.addEventListener("click", () => { if (g.act) { closeFly(); runAct(g.act); return; } if (railOpen === g.id) closeFly(); else openFly(g, b); });
    });
  }
  function openFly(g, btn) {
    railOpen = g.id; const f = $("flyout"), cur = st.railAct || "tool:" + st.tool;
    f.innerHTML = `<h4>${g.label}</h4>` + g.items.map(([a, ic, lab, note]) => `<button class="fitem ${a && a === cur ? "on" : ""}" role="menuitem" ${a ? `data-fa="${a}"` : "disabled"}>${svg(ic)}<span>${lab}${note ? `<small>${note}</small>` : ""}</span></button>`).join("");
    f.classList.remove("hidden");
    const sr = stage.getBoundingClientRect(), br = btn.getBoundingClientRect(), rr = $("rail").getBoundingClientRect(), right = $("rail").classList.contains("right");
    f.style.left = right ? "auto" : (rr.right - sr.left + 6) + "px"; f.style.right = right ? (sr.right - rr.left + 6) + "px" : "auto";
    const h = Math.min(f.scrollHeight, sr.height - 16); f.style.maxHeight = (sr.height - 16) + "px";
    f.style.top = Math.max(8, Math.min(br.top - sr.top - 6, sr.height - h - 8)) + "px";
    f.querySelectorAll("[data-fa]").forEach((b) => b.addEventListener("click", () => { const a = b.dataset.fa; closeFly(); runAct(a); railUpdate(); }));
    $("rail").querySelectorAll("[data-rg]").forEach((b) => b.classList.toggle("open", b.dataset.rg === g.id));
  }
  function closeFly() { railOpen = null; $("flyout").classList.add("hidden"); $("rail").querySelectorAll(".rgrp.open").forEach((b) => b.classList.remove("open")); }
  $("flyout").addEventListener("pointerenter", () => clearTimeout(railTimer));
  $("flyout").addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse" || e.pointerType === "pen") railTimer = setTimeout(closeFly, 380); });
  document.addEventListener("pointerdown", (e) => { if (railOpen && !e.target.closest("#flyout") && !e.target.closest("#rail")) closeFly(); }, true);
  window.__rail = { update: () => { railUpdate(); fit(); } };

  /* Move / Copy / Rotate / Scale the selected edges */
  function transformSheet(kind) {
    const sel = st.sel; let c = [0, 0];
    if (sel.length) { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const e of sel) for (let k = 0; k <= 8; k++) { const p = e.point(k / 8); x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); } c = [(x0 + x1) / 2, (y0 + y1) / 2]; }
    const T = st.xf = Object.assign({ dx: 0, dy: 0, n: 1, angle: 90, factor: 2 }, st.xf || {});
    const title = { move: "Move entities", copy: "Copy entities", rotate: "Rotate entities", scale: "Scale entities" }[kind];
    st.nextHL = { a: sel };
    openSheet(`<h2>${title}</h2><div class="sub">${sel.length ? `${sel.length} selected edge(s), highlighted.` : "Select edges first (Select tool; Multi-select or box select for several)."} Relations are re-applied afterwards.</div>
      ${chipRow("xk", [["move", "Move"], ["copy", "Copy"], ["rotate", "Rotate"], ["scale", "Scale"]], kind)}
      ${kind === "move" || kind === "copy" ? `<div class="row">${inpU("xdx", "Δx", T.dx, "length")}${inpU("xdy", "Δy", T.dy, "length")}</div>${kind === "copy" ? `<div class="row">${inp("xn", "Number of copies", T.n)}</div>` : ""}` : ""}
      ${kind === "rotate" ? `<div class="row">${inpU("xa", "Angle (counter-clockwise)", T.angle, "angle")}</div>` : ""}
      ${kind === "scale" ? `<div class="row">${inp("xs", "Scale factor [–]", T.factor)}</div>` : ""}
      ${kind === "rotate" || kind === "scale" ? `<div class="row">${inpU("xcx", "Centre x", c[0], "length")}${inpU("xcy", "Centre y", c[1], "length")}</div><div class="sub">Default centre: the middle of the selection.</div>` : ""}
      <div class="btnrow"><button class="btn" id="xBack">Close</button><button class="btn primary" id="xGo" ${sel.length ? "" : "disabled"}>${title.split(" ")[0]}</button></div>`, (root) => {
      root.querySelectorAll("[data-xk]").forEach((b) => b.onclick = () => transformSheet(b.dataset.xk));
      const g = (id, q) => { const el = root.querySelector("#" + id); return el ? (q ? numU(el.value, q) : num(el.value)) : null; };
      root.querySelector("#xBack").onclick = closeSheet;
      root.querySelector("#xGo").onclick = () => {
        const prm = { dx: g("xdx", "length") || 0, dy: g("xdy", "length") || 0, n: Math.max(1, Math.round(g("xn") || 1)), angle: (g("xa", "angle") || 0) * D2R, factor: g("xs") || 1, c: [g("xcx", "length") ?? c[0], g("xcy", "length") ?? c[1]] };
        if (kind === "scale" && !(prm.factor > 0)) return toast("Scale factor must be > 0", true);
        Object.assign(T, { dx: prm.dx, dy: prm.dy, n: prm.n, angle: prm.angle * R2D, factor: prm.factor });
        snapshot();
        try { const out = FS.transformEntities(st.sk, sel, kind, prm); FS.solveRelations(st.sk); if (kind === "copy") st.sel = sel.concat(out); changed(); toast(kind === "copy" ? `${out.length} edge(s) copied` : `${sel.length} edge(s) ${kind === "move" ? "moved" : kind === "rotate" ? "rotated" : "scaled"}`); transformSheet(kind); }
        catch (err) { st.undo.pop(); toast(err.message, true); }
      };
    });
  }
  /* Display / delete relations */
  function relListSheet() {
    st.nextHL = { a: [] };
    openSheet(`<h2>Relations and dimensions</h2><div class="sub">Every relation kept in this sketch. Press a row to highlight its edges; Delete removes it.</div>${relationsList()}
      <div class="btnrow"><button class="btn primary" id="rOk">Done</button></div>`, (root) => {
      bindRelList(root, relListSheet); root.querySelector("#rOk").onclick = closeSheet;
    });
  }
  /* Fully define: how many degrees of freedom are left, and fix everything in place if wanted */
  // examples open fully dimensioned (driving dimensions measured from the geometry, so nothing moves)
  /* Chemistry Lab: the opening screen's button. The same guided steps as every simulation, with chemistry menus */
  function chemStartSheet(mode) {
    const L = FS.CHEMISTRY || [], hasMol = !!FS.MolUI;
    mode = hasMol ? (mode || st.chemMode || "field") : "field"; st.chemMode = mode;
    const first = (t) => { const m = /^(.{20,170}?[.!?])(\s|$)/.exec(t || ""); return m ? m[1] : (t || "").slice(0, 160); };
    const card = (k, icon, title, line, scale) => `<button class="chmode${mode === k ? " on" : ""}" data-chm="${k}" role="tab" aria-selected="${mode === k}"><span class="chi" aria-hidden="true">${icon}</span><b>${title}</b><span>${line}</span><small>${scale}</small></button>`;
    openSheet(`<h2>Chemistry Lab</h2>
      <div class="sub">Two labs. Pick the scale you want to see.</div>
      <div class="chmodes" role="tablist">${card("field", "⧉", "Concentrations in a space", "How chemicals spread and react through a vessel, channel or slice of air: concentration and pH maps.", "mm to m · seconds to hours · finite elements")}
        ${hasMol ? card("mol", "⚛", "Atoms and molecules", "Watch individual bonds break and form in a box of a few hundred atoms; pick from ~2 400 real molecules.", "nanometres · picoseconds · ReaxFF") : ""}</div>
      ${mode === "field" ? `<h3>Start from an example</h3><div class="list chex">${L.map((x, i) => `<button data-chx="${i}"><span><b>${x.name}</b><small>${first(x.about)}</small></span><span class="meta">open ›</span></button>`).join("")}</div>
        <details class="chhow"><summary>How the continuum lab works</summary>
        <div class="sub">Species diffuse and react: ∂C/∂t = ∇·(D∇C) + R(C, T), with diffusion coefficients (CRC Handbook, Massman) and rate constants (Pinsent, Eigen, JPL) from their sources. The steps along the top are the same as for any simulation:</div>
        <ol class="sub" style="margin:8px 0 4px 16px;padding:0">
        <li><b>Sketch</b> the vessel, channel or slice of air (or start from an example).</li>
        <li><b>Setup</b>: tap an area for its liquid or gas and its starting concentrations or a source; tap an edge for a fixed concentration, a flux or mass transfer (edges are walls otherwise).</li>
        <li><b>Mesh</b>, then <b>Solve → Physics</b>: species, reactions (from the library or typed, checked for balance), temperature, run time and time step, units (M, mM, mol/m³, ppm).</li>
        <li><b>Results</b>: concentration and pH maps, probe, line and edge plots, amounts against time, the mass balance, CSV, and a live brush to add chemicals.</li></ol></details>`
      : `<h3>Ready-made reactions</h3><div class="list chex">${FS.REAX_PRESETS.map((p) => `<button data-mlp="${p.id}"><span><b>${p.name}</b><small>${first(p.about)}</small></span><span class="meta">${p.T} K ›</span></button>`).join("")}</div>
        <h3>Your own</h3><div class="list chex"><button data-mlp="" data-tab="pick"><span><b>Pick molecules…</b><small>Common gases and liquids, or ~2 400 drugs and chemicals from the ChEMBL database, in any mixture, density and temperature.</small></span><span class="meta">open ›</span></button>
        <button data-mlp="" data-tab="file"><span><b>Open an XYZ file…</b><small>Atoms saved by Avogadro, VMD, OVITO or any chemistry program.</small></span><span class="meta">open ›</span></button></div>`}
      <div class="btnrow"><button class="btn" id="bLater">Close</button></div>`, (root) => {
      root.querySelectorAll("[data-chm]").forEach((b) => b.onclick = () => chemStartSheet(b.dataset.chm));
      root.querySelectorAll("[data-chx]").forEach((b) => b.onclick = () => openChemExample(+b.dataset.chx));
      root.querySelectorAll("[data-mlp]").forEach((b) => b.onclick = () => { closeSheet(); molOpen(b.dataset.mlp || null, b.dataset.tab); });
      root.querySelector("#bLater").onclick = closeSheet;
    });
  }
  function molOpen(preset, tab) { FS.MolUI.open({ chart, toast }, preset, tab); }
  function openChemExample(i) {
    const X = FS.CHEMISTRY[i]; if (!X) return; snapshot(); loadSketch(exDims(X.make())); closeSheet(); setTab("solve");
    exInfo(X.name, X.about, "Next: tap <b>Solve ▶</b>. Then open <b>Results</b> for the concentration and pH maps, amounts against time and the mass balance.");
  }
  /* "About this example": a one-line pill over the top of the canvas that opens to the full description; it never hides the model for long */
  function exInfo(title, text, next) {
    const el = $("exInfo"); if (!el) return;
    if (!title) { el.classList.add("hidden"); el.innerHTML = ""; return; }
    const first = (/^(.{20,140}?[.!?])(\s|$)/.exec(text || "") || [0, (text || "").slice(0, 120)])[1];
    const draw = (open) => {
      el.className = "exinfo" + (open ? " open" : "");
      el.innerHTML = `<button class="exhead" aria-expanded="${open}"><span class="exi" aria-hidden="true">ⓘ</span><span class="ext"><b>${title}</b>${open ? "" : `<small>${first}</small>`}</span><span class="exc" aria-hidden="true">${open ? "▴" : "▾"}</span></button>
        <button class="exx" aria-label="Close the description">✕</button>${open ? `<div class="exbody">${text}${next ? `<div class="exnext">${next}</div>` : ""}</div>` : ""}`;
      el.querySelector(".exhead").onclick = () => draw(!open);
      el.querySelector(".exx").onclick = () => exInfo(null);
    };
    draw(false);
  }
  function exDims(sk) { try { FS.autoDimension(sk.sk || sk); } catch (e) { /* the example still opens */ } return sk; }
  function fullyDefineSheet() {
    const r = FS.solveRelations(st.sk), used = new Set((st.sk.rel || []).flatMap((q) => FS.relationEntities(q)));
    const free = st.sk.entities.filter((e) => !used.has(e.id) && !e.construction);
    st.nextHL = { a: free };
    const dof = r.dof;
    openSheet(`<h2>Fully define sketch</h2>
      <div class="sub">${dof === 0 ? "The sketch is fully defined: every point is fixed by relations and dimensions." : dof != null ? `<b>${dof}</b> degree(s) of freedom left: the geometry can still move without breaking a relation.` : "The sketch is too large to count degrees of freedom."}
      ${free.length ? ` ${free.length} edge(s) carry no relation at all (highlighted).` : ""}</div>
      <div class="sub">To define it the usual CAD way, add dimensions and relations (Define → Smart dimension / Add relations). Or fix everything where it is now:</div>
      <div class="btnrow"><button class="btn" id="fClose">Close</button><button class="btn" id="fFix" ${dof === 0 ? "disabled" : ""}>Fix all edges in place</button><button class="btn primary" id="fDim" ${dof === 0 ? "disabled" : ""}>Add dimensions</button></div>`, (root) => {
      root.querySelector("#fClose").onclick = closeSheet;
      root.querySelector("#fDim").onclick = () => {          // every size and position, measured as drawn; never over-defines
        snapshot(); const r2 = FS.autoDimension(st.sk); if (!r2.added) { st.undo.pop(); return toast("Nothing left to dimension"); }
        changed(); toast(`${r2.added} dimension(s) and relation(s) added${r2.dof === 0 ? ": fully defined" : ""}`); fullyDefineSheet();
      };
      root.querySelector("#fFix").onclick = () => {
        snapshot(); st.sk.rel = st.sk.rel || [];
        for (const e of st.sk.entities) if (!e.construction && !st.sk.rel.some((q) => q.type === "fix" && q.a === e.id)) st.sk.rel.push({ type: "fix", a: e.id });
        const r2 = FS.solveRelations(st.sk); changed(); toast(r2.dof === 0 ? "Fully defined" : `${r2.dof} degree(s) of freedom left`); fullyDefineSheet();
      };
    });
  }

  /* Legal (Settings → Legal, Menu → About): the end-user licence agreement and the third-party licences (full texts in notices.js) */
  function legalSheet() {
    const y = new Date().getFullYear();
    openSheet(`<h2>License agreement</h2>
      <p class="sub">Multiphysics Studio Student, including its software, examples, lessons, problems, documentation and images, is © ${y} Ryan Liu. All rights reserved, except for the third-party components and data listed under <i>Third-party licences</i>, which stay under their own licences. By installing or using the app you agree to these terms.</p>
      <p><b>1. Licence.</b> You get a personal, non-exclusive, non-transferable licence to install and use the app on devices you own or control, for study, teaching, personal or professional work, under the terms of the store you obtained it from (for Google Play, its Terms of Service, including Family Library where offered). Results, pictures, sketches, lessons and data you create with the app are yours.</p>
      <p><b>2. Ownership.</b> The app is licensed, not sold. Ryan Liu owns the app and all copyright and other rights in it: its source code, its solvers, its examples, lessons, problems, figures, texts, designs and screens. The app is protected by copyright law and international treaties (the Berne Convention and the WIPO Copyright Treaty). Buying it gives you only the licence in section 1.</p>
      <p><b>3. No copying or resale.</b> Unless Ryan Liu agrees in writing, you may not: (a) copy the app, its installation files or any part of its code or content, except the automatic copies your device and the store make to install and back it up; (b) sell, resell, rent, lend, sublicense, share, publish or distribute the app or a copy of it, in whole or in part, for money or for free, including on other app stores, websites and file-sharing services; (c) modify, translate, decompile, disassemble or reverse-engineer it, or extract its code, solvers, examples, lessons, problems or images to use in another product; (d) publish a modified, renamed or re-signed version; (e) remove or change any copyright notice; or (f) get around any licence check or other technical protection. These limits apply except where the law expressly allows an act regardless of an agreement (for example, decompiling to make an independent program work with this one, where the law permits it). They do not apply to the open-source components and the open data in the app: you keep every right their licences give you (for example to copy, adapt and share the ChEMBL molecule data under CC BY-SA 3.0). Teachers may share lessons, problems and handouts they made themselves, and printed handouts from the app, with their own students.</p>
      <p><b>4. Enforcement.</b> Copying or reselling the app without permission is copyright infringement. Ryan Liu may report infringing copies to Google Play, other stores and hosting services for removal, and may claim damages and other remedies the law provides. Any use outside this licence ends it at once (section 11).</p>
      <p><b>5. Education and estimates only.</b> The app is a learning and estimating tool. Simulation results are approximations: check them independently (hand calculation, testing, certified software or a qualified engineer) before relying on them for design, safety, legal or financial decisions. It is not certified for any regulated use. The molecule library describes drugs and chemicals for education only: it is <b>not medical advice</b>; never use it to choose, dose or take a medicine. Reactions shown are simulated at extreme conditions and are not instructions for handling chemicals.</p>
      <p><b>6. No warranty.</b> To the extent permitted by law, the app is provided “as is”, without warranty of any kind, express or implied, including merchantability, fitness for a particular purpose and non-infringement.</p>
      <p><b>7. Limitation of liability.</b> To the extent permitted by law, Ryan Liu is not liable for indirect, incidental, special or consequential loss (including lost data, profit or business) arising from the use of the app, and total liability is limited to the price you paid for it. Nothing in this agreement excludes or limits liability for death or personal injury caused by negligence, for fraud, or any other liability that cannot be limited by law, and nothing affects your statutory rights as a consumer (for example, in the EU and UK, the right to a product that conforms to its description).</p>
      <p><b>8. Refunds and updates.</b> Purchases and refunds are handled by the store under its refund policy. Updates may change or add features; this agreement applies to them.</p>
      <p><b>9. Privacy.</b> The app runs on your device, needs no account, shows no ads and collects no personal data. Two optional features use the internet: the material search sends only the word you type to Wikidata, and the molecular lab downloads its force-field files from GitHub (LAMMPS) the first time you use it. See the privacy policy on the store page.</p>
      <p><b>10. Trademarks.</b> “Multiphysics Studio Student” and its logo identify Ryan Liu's app; do not use them for other products. Names of other products, companies and drugs mentioned in the app belong to their owners and are used only to identify them; no endorsement is implied.</p>
      <p><b>11. Ending.</b> This licence ends at once if you break these terms; you must then stop using the app and delete every copy. Sections 2 to 7, 10 and 12 continue.</p>
      <p><b>12. Governing law.</b> This agreement is governed by the laws of the United States and of the U.S. state where Ryan Liu lives, without regard to conflict-of-law rules. If you are a consumer, you also keep the protection of the mandatory laws of the country where you live, and you may bring a claim there.</p>
      <p><b>13. Contact and permission requests.</b> To ask for permission (for example, a site licence for a school), or to report a copy sold or shared without permission: Ryan Liu, ryanyinliu@gmail.com.</p>
      <div class="btnrow"><button class="btn" id="lgTp">Third-party licences</button><button class="btn primary" id="lgOk">Close</button></div>`, (root) => { root.querySelector("#lgOk").onclick = closeSheet; root.querySelector("#lgTp").onclick = () => noticesSheet(legalSheet); });
  }
  /* every third-party component and dataset, with its full licence text (notices.js) */
  function noticesSheet(back) {
    const N = FS.NOTICES || { software: [], data: [] }, e = (t) => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;");
    const item = (x, i, k) => `<details class="notice"><summary><b>${e(x.name)}</b><span class="meta">${e(x.license)}</span></summary><pre class="lictext" id="lic${k}${i}">${e(x.text)}</pre></details>`;
    openSheet(`<h2>Third-party licences</h2>
      <p class="sub">Multiphysics Studio Student is built with the open-source software and open data below. Each stays under its own licence; tap one to read it in full.</p>
      <h3>Software</h3>${N.software.map((x, i) => item(x, i, "s")).join("")}
      <h3>Data</h3>${N.data.map((x, i) => item(x, i, "d")).join("")}
      <div class="btnrow"><button class="btn primary" id="ntBack">Back</button></div>`, (root) => { root.querySelector("#ntBack").onclick = () => (back ? back() : closeSheet()); });
  }
  /* Settings (gear in the top bar): everything that changes how the app looks and behaves */
  function settingsSheet() {
    openSheet(`<h2>Settings</h2>
      <h3>Mode</h3>${chipRow("smode", [["simple", "Simple (shapes)"], ["advanced", "Advanced (sketch tools)"]], MODE)}
      <h3>Boundary conditions on the drawing</h3>${chipRow("sbca", [["on", "Arrows + values"], ["labels", "Values only"], ["off", "Hide"]], LS.get("fsm.bcArrows", "on"))}
      <div class="sub">Arrows show inlets, moving walls, pressure, heat flux and structural loads; their length follows the value.</div>
      <h3>Sketch tool panel</h3>${chipRow("srail", [["left", "Left side"], ["right", "Right side"], ["off", "Off (toolbar only)"]], LS.get("fsm.rail", "left"))}
      <div class="sub">The side panel groups the sketch tools (Draw, Modify, Copy & arrange, Define, Helpers); a group opens when you hover over it with a mouse or an S Pen / EMR pen, or when you tap it.</div>
      <div class="list">
        <button id="sUnits"><span>Units</span><span class="meta">${({ mm: "Engineering (mm, °C)", si: "SI (m, K)", imp: "Imperial", nd: "Non-dimensional" })[(st.sk.units || {}).system] || ""}</span></button>
        <button id="sLook"><span>Appearance: colours, dark menus, text size</span><span class="meta">›</span></button>
        <button id="sPhone"><span>Phone & mesh size limit</span><span class="meta">${devState().on ? devCurrent().name + " · " + devCurrent().cells.toLocaleString() + " elements" : "Off"} ›</span></button>
        <button id="sBg"><span>Background solving and the progress bubble</span><span class="meta">›</span></button>
        <button id="sKeys"><span>Keyboard, mouse and pen shortcuts</span><span class="meta">›</span></button>
        <button id="sLegal"><span>Legal</span><span class="meta">›</span></button>
      </div>
      <h3>When the app starts</h3>${chipRow("sstart", [["ask", "Home screen"], ["eng", "Simulation"], ["play", "Play Mode"], ["learn", "Learning"], ["teach", "Teachers"]], ({ fun: "play" })[LS.get("fsm.startMode", "ask")] || LS.get("fsm.startMode", "ask"))}
      <div class="btnrow"><button class="btn primary" id="sOk">Done</button></div>`, (root) => {
      root.querySelectorAll("[data-smode]").forEach((b) => b.onclick = () => { setMode(b.dataset.smode); settingsSheet(); });
      root.querySelectorAll("[data-sbca]").forEach((b) => b.onclick = () => { LS.set("fsm.bcArrows", b.dataset.sbca); render(); settingsSheet(); });
      root.querySelectorAll("[data-srail]").forEach((b) => b.onclick = () => { LS.set("fsm.rail", b.dataset.srail); if (window.__rail) window.__rail.update(); settingsSheet(); });
      root.querySelector("#sUnits").onclick = unitsSheet; root.querySelector("#sLook").onclick = appearanceSheet;
      root.querySelector("#sPhone").onclick = phoneSheet; root.querySelector("#sBg").onclick = backgroundSheet; root.querySelector("#sKeys").onclick = shortcutsSheet; root.querySelector("#sLegal").onclick = legalSheet;
      root.querySelectorAll("[data-sstart]").forEach((b) => b.onclick = () => { LS.set("fsm.startMode", b.dataset.sstart); settingsSheet(); });
      root.querySelector("#sOk").onclick = closeSheet;
    });
  }
  function menuSheet() {
    const saved = savedAll();
    const names = Object.keys(saved).sort();
    openSheet(`<h2>Menu</h2>
      <button class="btn block" id="bHelpM">? Help: how to use the app</button>
      <h3>Your sketches</h3>
      <div class="row"><div class="field"><label for="sname">Save current sketch as</label><input id="sname" type="text" maxlength="80" placeholder="name" value="${(st.docName || "").replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;")}"></div></div>
      <button class="btn primary block" id="bSave">Save</button>
      <div class="list">${names.map((n) => `<button data-open="${encodeURIComponent(n)}">${n.replace(/&/g, "&amp;").replace(/</g, "&lt;")}${n === st.docName ? " (open)" : ""}<span class="meta">open · <span data-del="${encodeURIComponent(n)}" style="color:#d84315">delete</span></span></button>`).join("") || '<p class="sub">Nothing saved yet.</p>'}</div>
      ${window.__fun ? '<button class="btn block funbtn" id="bFun">⌂ Home: Play Mode, Learning, Teachers</button>' : ""}
      <h3>Examples</h3><div class="list">${FS.EXAMPLES.map((x, i) => `<button data-ex="${i}">${x.name}<span class="meta">open</span></button>`).join("")}</div>
      ${FS.MOTORS ? `<h3>Electric motors (magnetic)</h3><div class="list">${FS.MOTORS.map((x, i) => `<button data-mot="${i}">${x.name}<span class="meta">open</span></button>`).join("")}</div>` : ""}
      ${FS.CHEMISTRY ? `<h3>Chemistry (reaction–diffusion)</h3><div class="list">${FS.CHEMISTRY.map((x, i) => `<button data-chx="${i}">${x.name}<span class="meta">open</span></button>`).join("")}</div>` : ""}
      ${FS.STRUCTURAL ? `<h3>Structural (stress)</h3><div class="list">${FS.STRUCTURAL.map((x, i) => `<button data-st="${i}">${x.name}<span class="meta">open</span></button>`).join("")}</div>` : ""}
      ${FS.SUPERSONIC && FS.COMP_READY ? Array.from(new Set(FS.SUPERSONIC.map((x) => x.cat))).map((cat) => `<h3>Supersonic: ${cat}</h3><div class="list">${FS.SUPERSONIC.map((x, i) => x.cat === cat ? `<button data-ss="${i}">${x.name}<span class="meta">open</span></button>` : "").join("")}</div>`).join("") : ""}
      ${FS.COMBUSTION && FS.ReactSolver ? Array.from(new Set(FS.COMBUSTION.map((x) => x.cat))).map((cat) => `<h3>Combustion: ${cat}</h3><div class="list">${FS.COMBUSTION.map((x, i) => x.cat === cat ? `<button data-cb="${i}">${x.name}<span class="meta">open</span></button>` : "").join("")}</div>`).join("") : ""}
      ${FS.MECHANISMS ? `<h3>Engineering mechanisms</h3><div class="list">${FS.MECHANISMS.map((x, i) => `<button data-mech="${i}">${x.name}<span class="meta">open</span></button>`).join("")}</div>` : ""}
      <h3>Sketch</h3><div class="btnrow"><button class="btn" id="bNew">New blank</button><button class="btn" id="bJson">Import / export</button>${LS.get("fsm.current.bak", null) ? '<button class="btn" id="bRecover">Recover last sketch</button>' : ""}</div>
      <h3>Settings</h3>${chipRow("mode", [["simple", "Simple mode (shapes)"], ["advanced", "Advanced mode (sketch tools)"]], MODE)}<div class="btnrow"><button class="btn" id="bUnits">Units</button><button class="btn" id="bLook">Appearance</button><button class="btn" id="bKeys2">Keys</button><button class="btn" id="bBg">Background solving</button></div>
      <h3>About</h3>
      <p class="sub">Multiphysics Studio Student v${FS.VERSION} · P2–P1 Taylor–Hood Galerkin finite elements · steady incompressible Navier–Stokes + conjugate heat transfer (fluids and solids, Boussinesq), Newton–Raphson with continuation. Runs entirely on your device: works offline, no account, no ads, collects no data. The optional online material search sends only your search word to Wikidata.</p>
      <p class="sub">Validated against Ghia et al. (1982), de Vahl Davis (1983) and Schäfer &amp; Turek (1996) benchmarks; every run reports its own mass and energy balance.</p>
      <p class="sub">© ${new Date().getFullYear()} Ryan Liu. <b>Molecule data:</b> ChEMBL data is from http://www.ebi.ac.uk/chembl - the version of ChEMBL is chembl_37 (CC BY-SA 3.0; Mendez et al., Nucleic Acids Res. 47, D930–D940, 2019). Education only, not medical advice.</p>
      <div class="btnrow"><button class="btn" id="bLegal">License agreement</button><button class="btn" id="bNotices">Third-party licences</button></div>`, (root) => {
      root.querySelectorAll("[data-mot]").forEach((b) => b.onclick = () => { const X = FS.MOTORS[+b.dataset.mot]; snapshot(); loadSketch(exDims(X.make())); closeSheet(); setTab("solve"); toast(X.about + " Tap Solve ▶", false, 5000); });
      root.querySelectorAll("[data-chx]").forEach((b) => b.onclick = () => openChemExample(+b.dataset.chx));
      root.querySelectorAll("[data-st]").forEach((b) => b.onclick = () => { const X = FS.STRUCTURAL[+b.dataset.st]; snapshot(); loadSketch(exDims(X.make())); closeSheet(); setTab("solve"); toast(X.about + " Tap Solve ▶", false, 5000); });
      root.querySelectorAll("[data-ss]").forEach((b) => b.onclick = () => { const X = FS.SUPERSONIC[+b.dataset.ss]; snapshot(); loadSketch(exDims(X.make())); closeSheet(); setTab("solve"); toast(X.about + " Tap Solve ▶", false, 5000); });
      root.querySelectorAll("[data-cb]").forEach((b) => b.onclick = () => { const X = FS.COMBUSTION[+b.dataset.cb]; snapshot(); loadSketch(exDims(X.make())); closeSheet(); setTab("solve"); toast(X.about + " Tap Solve ▶", false, 5000); });
      root.querySelectorAll("[data-mech]").forEach((b) => b.onclick = () => { const X = FS.MECHANISMS[+b.dataset.mech]; snapshot(); loadSketch(exDims(X.make())); closeSheet(); setTab("solve"); toast(X.about + " Tap Solve ▶", false, 5000); });
      root.querySelectorAll("[data-ex]").forEach((b) => b.onclick = () => { snapshot(); loadSketch(exDims(FS.EXAMPLES[+b.dataset.ex].make())); closeSheet(); setTab("solve"); const X = FS.EXAMPLES[+b.dataset.ex]; toast((X.about || X.name + " loaded") + " Tap Solve ▶", false, 4500); });
      root.querySelector("#bSave").onclick = () => { if (saveDoc(root.querySelector("#sname").value)) menuSheet(); };
      const bf = root.querySelector("#bFun"); if (bf) bf.onclick = () => { closeSheet(); window.__fun.showStart(); };
      root.querySelector("#bHelpM").onclick = () => helpSheet();
      root.querySelectorAll("[data-open]").forEach((b) => b.onclick = (ev) => {
        const n = decodeURIComponent(b.dataset.open);
        if (ev.target.dataset.del) {      // two taps: the first asks, the second deletes
          const el = ev.target;
          if (el.dataset.armed !== "1") { el.dataset.armed = "1"; el.textContent = "tap again to delete"; setTimeout(() => { if (el.isConnected) { el.dataset.armed = ""; el.textContent = "delete"; } }, 3000); return; }
          delete saved[n]; LS.set("fsm.saved", saved); if (st.docName === n) { cleanJSON = ""; docUpdate(); } menuSheet(); return;
        }
        let sk; try { sk = FS.Sketch.fromJSON(saved[n]); } catch (err) { return toast(`“${n}” could not be opened: ${err.message}`, true, 5000); }
        snapshot(); loadSketch(sk, n); closeSheet(); toast("Opened “" + n + "”");
      });
      root.querySelector("#bNew").onclick = () => { snapshot(); loadSketch(FS.newSketch(LS.get("fsm.units", null))); closeSheet(); setTab("sketch"); };
      const rb = root.querySelector("#bRecover");
      if (rb) rb.onclick = () => { const d = LS.get("fsm.current.bak", null); let sk; try { sk = FS.Sketch.fromJSON(d); } catch (err) { return toast("The set-aside sketch is damaged and cannot be opened: " + err.message, true, 5000); }
        snapshot(); try { loadSketch(sk); } catch (err) { return toast("It still cannot be opened: " + err.message, true, 5000); } try { localStorage.removeItem("fsm.current.bak"); } catch (e) { } closeSheet(); toast("Recovered the last sketch"); };
      root.querySelector("#bUnits").onclick = unitsSheet;
      root.querySelector("#bBg").onclick = backgroundSheet;
      root.querySelector("#bLook").onclick = appearanceSheet;
      root.querySelectorAll("[data-mode]").forEach((b) => b.onclick = () => { setMode(b.dataset.mode); menuSheet(); });
      root.querySelector("#bKeys2").onclick = () => shortcutsSheet();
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
    openSheet(`<div class="help"><h2>How to use Multiphysics Studio Student</h2><ol>
      <li><b>Sketch</b>: pick Line, Rectangle, Circle or an arc tool and tap. Press and drag to aim with the magnifier; points snap to corners, mid/centre points and the grid. Lines chain: tap the first point (or <i>Close shape</i>) to close. <b>Type XY</b> enters exact points: x, y · polar r, θ · length & angle · Δx, Δy · between two points. Red rings mark open ends.</li>
      <li><b>Setup</b>: every closed area is detected automatically and filled with a material (outer areas air, enclosed areas aluminium). Tap inside an area to pick its material from the library (solids, liquids, gases) or make it empty (a hole). Tap an edge for its flow BC (wall, moving wall, inlet, outlet, slip) and heat BC (insulated, temperature, flux, convection). A line across an area splits it into two areas.</li>
      <li><b>Solve</b>: set gravity, reference temperature and mesh size in <i>Physics</i>; refine the mesh in <i>Refine</i>; then tap <i>Solve</i>. Solids conduct heat, fluids flow (conjugate heat transfer).</li>
      <li><b>Results</b>: switch fields, toggle streamlines, tap to probe values. <i>Probe XY</i> interpolates at typed coordinates; <i>Line</i> plots a field along A→B with its flow rate. <i>Summary</i> shows forces, heat flows and conservation checks.</li>
      <li><b>Chemistry Lab</b> (opening screen, or Physics → Analysis → Chemistry): species diffuse and react in liquids and gases. Add species and reactions (library or typed, checked for balance) in Physics; tap an area for starting concentrations, an edge for a fixed value or a flux. Results: concentration and pH maps, amounts vs time, mass balance, CSV and a live brush.</li>
      <li><b>Graphs</b>: tap any graph (or focus it and press Enter) to set its title, axis titles, and each axis's min, max and step. Empty boxes are Auto and follow the data; <i>All Auto</i> resets. A live graph keeps the limits you set while it updates.</li></ol>
      <p>Two fingers: pan &amp; zoom. ↶ undoes, ↷ redoes. ☰ has examples and saved sketches. With a keyboard and mouse, press <b>?</b> for all shortcuts.</p>
      <p><b>Start here:</b> the vented electronics enclosure is loaded — tap the green <b>Solve ▶</b> button (steady state, then a 1 h warm-up), then explore the Results tab and <b>T vs time</b>.</p>
      <div class="legend"><span><i class="swatch" style="background:#1a2330"></i>wall</span><span><i class="swatch" style="background:#2e7d32"></i>moving</span><span><i class="swatch" style="background:#1565c0"></i>inlet</span><span><i class="swatch" style="background:#c62828"></i>outlet</span><span><i class="swatch" style="background:#7b1fa2"></i>slip</span><span><i class="swatch" style="background:#ff7043;height:8px"></i>T fixed</span><span><i class="swatch" style="background:#fbc02d;height:8px"></i>flux</span><span><i class="swatch" style="background:#26c6da;height:8px"></i>convection</span></div>
      <div class="btnrow"><button class="btn" id="bKeys">Keyboard & mouse</button><button class="btn primary" id="bOk">Got it</button></div></div>`, (root) => { root.querySelector("#bOk").onclick = closeSheet; root.querySelector("#bKeys").onclick = shortcutsSheet; });
  }
  $("btnMenu").onclick = menuSheet;

  // ---------------------------------------------------------- keyboard (tablet / desktop)
  const SHORTCUTS = [
    ["General", [["1 – 5", "Sketch / Setup / Mesh / Solve / Results tab"], ["Ctrl+Z / Ctrl+Y", "Undo / redo (also Ctrl+Shift+Z)"], ["Esc · right-click", "Cancel, close sheet, deselect"], ["Enter", "Confirm the open sheet · finish a line · Solve (Solve tab)"], ["F", "Fit view"], ["+ / −", "Zoom in / out"], ["Arrow keys", "Pan (Shift = faster)"], ["Space + drag · middle/right drag", "Pan with any mouse"], ["Wheel · pinch", "Zoom at the cursor"], ["Ctrl+S / Ctrl+O", "Save sketch / open menu"], ["? or F1", "This list"]]],
    ["Sketch", [["S L R C A T", "Select, Line, Rectangle, Circle, Centre arc, 3-point arc"], ["P O", "Polygon, Slot"], ["K U", "Trim, Cut"], ["J D M", "Relations, Dimension, Modify (fillet, chamfer, offset, mirror, patterns)"], ["Drag an end point", "Move it; relations are kept"], ["X", "Type exact point"], ["G", "Snapping options"], ["Del / Backspace", "Delete selection"], ["Ctrl+A", "Select all"], ["Shift+click · drag box", "Add to selection · window (→) / crossing (←) select"], ["Double-click", "Finish a line chain"]]],
    ["Setup", [["Click edge", "Edit its conditions (Shift+click: several)"], ["Click inside an area", "Choose its material"], ["Middle click", "Hand tool on/off (drag to move)"], ["E", "Edit selection / edge list"], ["Ctrl+A", "Select all edges"]]],
    ["Mesh", [["S", "Sizes (global, growth, corners)"], ["C B O T", "+ Circle, + Box, + Polygon region, + Point"], ["R / K", "Refine radii / corners"], ["Z", "Size map"], ["Q", "Quality report"], ["Shift+M · Enter", "Generate the mesh"]]],
    ["Solve", [["P", "Physics"], ["Enter", "Solve"]]],
    ["Results", [["[ / ]", "Previous / next field"], ["W", "Arrows on/off"], ["D", "Display settings"], ["I", "Save picture"], ["X / N", "Probe XY / Line probe"], ["U", "Summary"], ["Shift+M", "Mesh overlay"]]],
  ];
  function shortcutsSheet() {
    openSheet(`<h2>Keyboard & mouse</h2><div class="sub">Works with any mouse, trackpad or pen; touch gestures keep working too.</div>` +
      SHORTCUTS.map(([g, rows]) => `<h3>${g}</h3><div class="keys">${rows.map(([k, d]) => `<div class="kk">${k.split(/ · | \/ /).map((x) => `<kbd>${x}</kbd>`).join(" ")}</div><div class="kd">${d}</div>`).join("")}</div>`).join("") +
      `<div class="btnrow"><button class="btn primary" id="bOk">Close</button></div>`, (root) => { root.querySelector("#bOk").onclick = closeSheet; });
  }
  const zoomBy = (k) => { V.s *= k; render(); };
  const panBy = (dx, dy) => { V.cx += dx * V.W / V.s; V.cy += dy * V.H / V.s; render(); };
  /* the result fields of a solver, as the Results toolbar lists them: [name, label] (the [ and ] keys cycle these) */
  function resultFields(s) {
    if (s && s.reacting) return s.fieldList().map(([f, lab]) => [f, lab]);
    if (s && s.chemical) return s.fieldList().map(([f, lab, q]) => [f, lab.replace(/^\[|\]$/g, ""), f === "pH" ? "pH" : f.startsWith("r:") ? "rate" : "conc."]);
    const FL = s && s.magnetic ? [["bmag", "|B|"], ["bx", "B<sub>x</sub>"], ["by", "B<sub>y</sub>"], ["az", "A<sub>z</sub>"], ["jz", "J"]] : s && s.structural ? [["vm", "σ<sub>vM</sub>"], ["disp", "|u|"], ["ux", "u<sub>x</sub>"], ["uy", "u<sub>y</sub>"], ["sxx", "σ<sub>x</sub>"], ["syy", "σ<sub>y</sub>"], ["sxy", "τ<sub>xy</sub>"], ["s1", "σ<sub>1</sub>"], ["s2", "σ<sub>2</sub>"]].concat(s.model === "axisym" ? [["stt", "σ<sub>θ</sub>"]] : []).concat([["sf", "SF"]]) : s && s.compressible ? [["mach", "M"], ["p", "p"], ["rho", "ρ"], ["T", "T"], ["schlieren", "≋"], ["speed", "|u|"], ["vort", "ω"], ["pt", "p₀"]] : [["speed", "|u|"], ["u", "u"], ["v", "v"], ["p", "p"], ["vort", "ω"], ["diss", "Φ"], ["T", "T"]].concat(s && s.sa ? [["nut", "ν<sub>t</sub>"]] : []);
    return FL.filter(([f]) => !(s && !s.compressible && !s.structural && !s.magnetic && ((f === "T" && !s.heat) || (f !== "T" && !s.flow))));
  }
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
      if (st.tab === "sketch" && st.tool === "spline" && st.pts.length) { finishSpline(false); return; }
      if (st.tab === "sketch" && st.pts.length) { st.pts = []; st.chainStart = null; render(); return; }
      if (st.tab === "solve") { doSolve(); return; }
      if (st.tab === "mesh") { if (st.meshPlace && st.meshPlace.kind === "poly") finishPoly(); else doMesh(true); return; }
      return;
    }
    if (["1", "2", "3", "4", "5"].includes(k)) { setTab(["sketch", "bc", "mesh", "solve", "results"][+k - 1]); return; }
    if (k === "f" || (k === "F" && st.tab !== "sketch")) { fit(); return; }
    if (k === "+" || k === "=") { zoomBy(1.25); return; }
    if (k === "-" || k === "_") { zoomBy(0.8); return; }
    const pan = ev.shiftKey ? 0.4 : 0.1;
    if (k === "ArrowLeft") { panBy(-pan, 0); ev.preventDefault(); return; }
    if (k === "ArrowRight") { panBy(pan, 0); ev.preventDefault(); return; }
    if (k === "ArrowUp") { panBy(0, pan); ev.preventDefault(); return; }
    if (k === "ArrowDown") { panBy(0, -pan); ev.preventDefault(); return; }
    const kl = k.toLowerCase(), run = (a) => { const b = $("toolbar").querySelector(`[data-act="${a}"]`); if (b) b.click(); };
    if (st.tab === "sketch") {
      const tools = { s: "select", l: "line", r: "rect", c: "circle", a: "carc", t: "arc3", p: "poly", o: "slot", b: "spline", k: "trim", j: "relate", d: "dim" };
      if (k === "F") { eqCurveSheet(null); return; }
      if (kl === "u" && !ev.shiftKey) { run("cut"); return; }
      if (kl === "m" && !ev.shiftKey) { run("modify"); return; }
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
    } else if (st.tab === "mesh") {
      const mk = { s: "refine", c: "madd:circle", b: "madd:rect", o: "madd:poly", t: "madd:point", r: "marcs", k: "mcorners", z: "msize", q: "mquality" };
      if (k === "M") { run("mesh"); return; }
      if (mk[kl]) { run(mk[kl]); return; }
    } else if (st.tab === "solve") {
      if (kl === "p") { run("phys"); return; }
    } else if (st.tab === "results" && st.solver) {
      if (k === "[" || k === "]") {
        const s = st.solver, avail = resultFields(s).map((f) => f[0]); if (!avail.length) return;
        const i = (avail.indexOf(st.field) + (k === "]" ? 1 : avail.length - 1)) % avail.length; run("field:" + avail[i]); return;
      }
      const map = { w: "arrows", d: "display", i: "photo", x: "probexy", n: "lineprobe", u: "summary" };
      if (k === "M") { run("rmesh"); return; }
      if (map[kl]) { run(map[kl]); return; }
    }
  });
  document.addEventListener("keyup", (ev) => { if (ev.key === " ") { spaceDown = false; cv.style.cursor = ""; } });
  $("btnHelp").onclick = helpSheet;
  $("btnSettings").onclick = () => settingsSheet();

  // ------------------------------------------------------- mesh / solve
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  function busy(on, title) { $("busy").classList.toggle("hidden", !on); if (title) $("busyTitle").textContent = title; if (on) { $("busyLog").textContent = ""; $("busyEta").classList.add("hidden"); $("busyRes").classList.add("hidden"); $("btnPause").classList.add("hidden"); $("btnStopKeep").classList.add("hidden"); } }
  // live residual history (Newton): log10 |R| per iteration, newest on the right
  function drawResiduals() {
    const s = current, H = s && s.liveHist; if (!H || H.length < 2) return;
    const c = $("busyRes"); c.classList.remove("hidden");
    const n0 = Math.max(0, H.length - 240), pts = H.slice(n0).map((r, i) => [n0 + i + 1, Math.log10(Math.max(r, 1e-300))]);
    chart(c, [{ pts, col: "#1e88e5", width: 1.6 }], { key: "residuals", xl: "Newton iteration", yl: "log₁₀ |R|" });
  }
  // ---------------------------------------------------------- solve progress, time left, background solving
  const fmtEta = (s) => s == null ? "estimating time left…" : s < 60 ? `about ${Math.max(1, Math.round(s))} s left` :
    s < 600 ? `about ${Math.floor(s / 60)} min ${String(Math.round(s % 60)).padStart(2, "0")} s left` : s < 7200 ? `about ${Math.round(s / 60)} min left` : `about ${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min left`;
  const solveNative = () => { const C = window.Capacitor; return C && C.isNativePlatform && C.isNativePlatform() && C.Plugins && C.Plugins.SolveProgress || null; };
  const overlayOn = () => LS.get("fsm.overlay", true) !== false;
  const baseTitle = document.title;
  let lastNative = 0;
  function onSolveProgress(p) {
    st.progress = p;
    $("busyEta").classList.remove("hidden");
    $("busyBar").style.width = (100 * p.f).toFixed(1) + "%";
    const phase = p.phase === "transient" ? "time stepping" : "steady state";
    $("busyEtaText").textContent = `${Math.round(100 * p.f)} % · ${fmtEta(p.eta)} · ${phase}`;
    drawResiduals();
    document.title = `${Math.round(100 * p.f)} % · ${p.eta == null ? "…" : Math.ceil(p.eta / 60) + " min"} — ${baseTitle}`;
    const N = solveNative(), now = Date.now();
    if (N && now - lastNative > 1000) { lastNative = now; N.update({ f: p.f, eta: p.eta == null ? -1 : p.eta, text: phase }).catch(() => {}); }
  }
  async function solveStarted() {
    st.progress = null; lastNative = 0;
    const N = solveNative(); if (!N) return;
    try {
      const r = await N.start({ title: "Multiphysics Studio Student is solving", overlay: overlayOn() });
      if (overlayOn() && r && !r.overlayPermission && !LS.get("fsm.overlayHint", false)) { LS.set("fsm.overlayHint", true); toast("Tip: ☰ → Background solving → allow the floating progress bubble over other apps", false, 6000); }
    } catch (e) { /* solving works without the service; it just may pause in the background */ }
  }
  function solveEnded(ok, msg) {
    document.title = baseTitle;
    const N = solveNative(); if (N) N.stop({ ok, message: msg || "" }).catch(() => {});
  }
  async function backgroundSheet() {
    const N = solveNative(); let stt = null;
    if (N) { try { stt = await N.status(); } catch (e) { stt = null; } }
    const on = overlayOn();
    openSheet(`<h2>Background solving</h2>
      <div class="sub">${N ? "A solve keeps running when you switch to another app or turn the screen off: a notification shows its progress and the time left." : "In the browser a solve keeps running while this tab stays open; the tab title shows the progress and the time left."}</div>
      ${N ? `<label class="switch">Floating progress bubble over other apps<input type="checkbox" id="ov" ${on ? "checked" : ""}></label>
      <div class="sub">While the app is in the background: a small bubble with the minutes left and a green ring that closes as the solve progresses. Tap it to come back; drag it to move it.</div>
      <table class="kv"><tr><td>“Display over other apps”</td><td>${stt && stt.overlayPermission ? "allowed ✓" : "not allowed"}</td></tr><tr><td>Notifications</td><td>${stt && stt.notifications ? "allowed ✓" : "not allowed"}</td></tr></table>
      ${on && stt && !stt.overlayPermission ? '<button class="btn primary block" id="bPerm">Allow display over other apps</button>' : ""}` : ""}
      <div class="btnrow"><button class="btn primary" id="bOk">Done</button></div>`, (root) => {
      const ov = root.querySelector("#ov");
      if (ov) ov.onchange = async (e) => { LS.set("fsm.overlay", e.target.checked); try { await N.setOverlayEnabled({ enabled: e.target.checked }); } catch (er) { } backgroundSheet(); };
      const bp = root.querySelector("#bPerm"); if (bp) bp.onclick = async () => { try { await N.requestOverlayPermission(); } catch (er) { toast(er.message, true); } };
      root.querySelector("#bOk").onclick = closeSheet;
    });
  }
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && $("sheet") && !$("sheet").classList.contains("hidden") && $("sheet").querySelector("#bPerm")) backgroundSheet(); });
  function blog(s) { const L = $("busyLog"); L.textContent += s + "\n"; L.scrollTop = L.scrollHeight; }
  let current = null;
  $("btnCancel").onclick = () => { if (current) { current.paused = false; current.cancel = true; } };
  $("btnPause").onclick = () => { if (!current) return; current.paused = !current.paused; $("btnPause").textContent = current.paused ? "Resume" : "Pause"; $("busyTitle").textContent = current.paused ? "Paused (nothing is lost)" : "Solving…"; };
  $("btnStopKeep").onclick = () => { if (current) { current.paused = false; current.stopKeep = true; $("busyTitle").textContent = "Stopping after this time step…"; } };

  function engineOK() {
    if (FS.engine !== "server") return true;
    let R = null; try { R = FS.regions(st.sk); } catch (e) { }
    const live = R ? R.faces.filter((f) => f.kind !== "void") : [];
    if (live.length === 1 && live[0].kind === "fluid" && st.sk.units && st.sk.units.system === "nd") return true;
    toast("The server engine handles one non-dimensional fluid only: switch Physics → Solver engine to In-browser", true, 6000);
    return false;
  }
  /* scale every element-size rule by f (phone-limit coarsening); boundary-layer first cells keep their height */
  function coarsenSizes(sk, f) {
    sk.physics.h = Math.min(sk.physics.h * f, sk.scale() / 5);
    const mc = sk.mesh || {};
    // boundary layers: fewer, faster-growing layers over the same total thickness (first cell kept, at least 10 layers)
    (mc.layers || []).forEach((L) => {
      const y1 = +L.first, r = +L.ratio || 1.2, n = Math.round(+L.n || 20); if (!(y1 > 0) || n <= 10) return;
      const T = y1 * (Math.pow(r, n) - 1) / (r - 1), nn = Math.max(10, Math.round(n / f)); if (nn >= n) return;
      let lo = r, hi = 10; for (let k = 0; k < 60; k++) { const m = 0.5 * (lo + hi); if (y1 * (Math.pow(m, nn) - 1) / (m - 1) < T) lo = m; else hi = m; }
      L.n = nn; L.ratio = 0.5 * (lo + hi);
    });
    (mc.zones || []).forEach((z) => { if (+z.h > 0) z.h *= f; });
    (mc.points || []).forEach((q) => { if (+q.h0 > 0) q.h0 *= f; });
    sk.entities.forEach((e) => { if (+e.h > 0) e.h *= f; });
  }
  async function doMesh(show) {
    if (!st.sk.entities.length) { toast("Draw a closed shape first", true); return false; }
    if (!engineOK()) return false;
    busy(true, "Meshing…"); await sleep(30);
    try {
      const t0 = performance.now();
      let msh = await FS.meshSketch(st.sk, st.sk.physics.h);   // sync on the phone, async with a server
      st.mesh = FS.buildFEMesh(st.sk, msh);
      // phone limit: too many elements -> scale every element size up and mesh again (undo restores the sizes)
      const DL = devLimit();
      if (DL && st.mesh.nt > DL.max) {
        const n0 = st.mesh.nt; snapshot(); let tries = 0, fAll = 1;
        while (st.mesh.nt > DL.max && tries++ < 6) {
          const f = Math.sqrt(st.mesh.nt / DL.max) * 1.04, before = st.mesh.nt; fAll *= f; coarsenSizes(st.sk, f);
          busy(true, `Fitting the mesh to ${DL.d.name} (${DL.max.toLocaleString()} elements)…`); await sleep(20);
          msh = await FS.meshSketch(st.sk, st.sk.physics.h); st.mesh = FS.buildFEMesh(st.sk, msh);
          if (st.mesh.nt > 0.97 * before) break;            // the geometry itself sets the floor (fixed boundary points, boundary-layer columns)
        }
        if (st.mesh.nt > DL.max) setTimeout(() => toast(`This model cannot be coarsened below ${st.mesh.nt.toLocaleString()} elements (its geometry fixes the boundary points). It will solve, but slowly on ${DL.d.name}.`, true, 7000), 5600);
        changed(false);
        blog(`phone limit (${DL.d.name}, ${DL.max} elements): ${n0} -> ${st.mesh.nt} elements, sizes x${fAll.toFixed(2)}`);
        setTimeout(() => toast(`Mesh coarsened to fit ${DL.d.name}: ${n0.toLocaleString()} → ${st.mesh.nt.toLocaleString()} elements (sizes ×${fAll.toFixed(2)}; Undo restores them)`, false, 5000), 300);
      }
      blog(`${st.mesh.nt} elements, min angle ${fU(msh.minAngle, "angle", 3)}, ${fU((performance.now() - t0) / 1000, "cputime", 3)}`);
      if (msh.warnings && msh.warnings.length) setTimeout(() => toast(msh.warnings[0], true, 4500), 2400);
      st.solver = null;
      if (show) { busy(false); st.meshImg = null; if (st.tab !== "mesh") setTab("mesh"); else { buildToolbar(); render(); } toast(`Mesh: ${st.mesh.nt} elements · ${cellText()}`); }
      return true;
    } catch (e) {
      busy(false); toast("Mesh failed: " + e.message, true, 5000);
      const pts = e.data && e.data.points; if (pts && pts.length) { setTab("sketch"); V.cx = pts[0][0]; V.cy = pts[0][1]; render(); }
      return false;
    }
  }

  /* ---- parameter sweeps: one input varied over a range, steady solves, outputs compared in a table and a plot */
  function sweepParams() {
    const P = [], ents = st.sk.entities.filter((e) => !e.construction && !e.pat);   // (pattern copies take their source's values)
    for (const e of ents) {
      const b = e.bc, nm = `edge #${e.id}`;
      if (b.flow === "inlet" || b.flow === "flowrate") P.push({ id: "fv" + e.id, label: `Inlet ${b.flow === "flowrate" ? "flow rate" : "speed"} · ${nm}`, q: b.flow === "flowrate" ? "flowline" : "velocity", get: () => +b.flowVal[0], set: (v) => { b.flowVal[0] = v; }, e });
      if (b.flow === "pressure") P.push({ id: "fp" + e.id, label: `Pressure · ${nm}`, q: "pressure", get: () => +b.flowVal[0], set: (v) => { b.flowVal[0] = v; }, e });
      if (b.flow === "moving") P.push({ id: "fm" + e.id, label: `Wall speed · ${nm}`, q: "velocity", get: () => +b.flowVal[0], set: (v) => { b.flowVal[0] = v; }, e });
      if (b.heat === "temperature") P.push({ id: "ht" + e.id, label: `Temperature · ${nm}`, q: "temperature", get: () => +b.heatVal[0], set: (v) => { b.heatVal[0] = v; }, e });
      if (b.heat === "flux") P.push({ id: "hq" + e.id, label: `Heat flux · ${nm}`, q: "heatflux", get: () => +b.heatVal[0], set: (v) => { b.heatVal[0] = v; }, e });
      if ((b.heat === "convection" && !b.hcorr) || b.heat === "convrad") P.push({ id: "hh" + e.id, label: `Heat transfer coeff. h · ${nm}`, q: "htc", get: () => +b.heatVal[0], set: (v) => { b.heatVal[0] = v; }, e });
    }
    for (const v of (st.sk.vars || []).slice().reverse()) { const n = FS.varUseCount(st.sk, v.name); if (n) P.unshift({ id: "var:" + v.name, label: `Variable ${v.name} · drives ${n} item${n > 1 ? "s" : ""}`, q: v.q, geo: true, get: () => v.v, set: (x) => { v.v = x; } }); }
    (st.sk.regions || []).forEach((r, i) => { if (+r.q) P.push({ id: "aq" + i, label: `Heat source · ${r.label || r.mat.name}`, q: "volheat", get: () => +r.q, set: (v) => { r.q = v; } }); });
    return P;
  }
  function sweepOutputs(s) {
    const o = {}, m = s.m, n2 = m.n2, d = s.diagnostics();
    if (s.heat) { let T = -Infinity; for (let i = 0; i < n2; i++) T = Math.max(T, s.U[s.oT + i]); o.Tmax = T; }
    if (s.flow) {
      let v = 0; for (let i = 0; i < n2; i++) v = Math.max(v, Math.hypot(s.U[i], s.U[n2 + i])); o.vmax = v; o.Q = d.inflow;
      let plo = Infinity, phi = -Infinity; const f = s.field("p"); for (let i = 0; i < f.length; i++) { plo = Math.min(plo, f[i]); phi = Math.max(phi, f[i]); } o.dp = phi - plo;
    }
    return o;
  }
  /* a run whose answer is physically impossible (not a number, or below absolute zero) diverged: report it, never plot it */
  function sweepImpossible(s) {
    const U = s.U; for (let i = 0; i < U.length; i++) if (!isFinite(U[i])) return "the solver diverged (not a number)";
    if (s.heat) { let lo = Infinity; for (let i = 0; i < s.m.n2; i++) lo = Math.min(lo, U[s.oT + i]); if (lo < 0) return "the solver diverged (temperature below absolute zero)"; }
    return null;
  }
  const SWEEP_OUT = [["Tmax", "Peak temperature", "temperature"], ["vmax", "Maximum speed", "velocity"], ["Q", "Flow rate (per unit depth)", "flowline"], ["dp", "Pressure difference (max − min)", "pressure"]];
  function sweepSheet() {
    const P = sweepParams(), studies = (st.sk.studies || []).filter((x) => P.some((p) => p.id === x.id));
    if (st.sweep && st.sweep.sk !== st.sk) st.sweep = null;                 // a new model: start from its own set-ups
    const S = st.sweep = st.sweep || Object.assign({ pid: P[0] && P[0].id, n: 5, sk: st.sk }, studies[0] ? { pid: studies[0].id, lo: studies[0].lo, hi: studies[0].hi, n: studies[0].n, out: studies[0].out, pidUsed: studies[0].id } : {});
    const par = P.find((x) => x.id === S.pid) || P[0];
    if (par && (S.lo == null || S.pidUsed !== par.id)) { const v = par.get(); S.lo = v * 0.5 || 0; S.hi = v * 1.5 || 1; S.pidUsed = par.id; }
    st.nextHL = { a: par && par.e ? [par.e] : [] };
    if (par && par.geo) { const nm = par.id.slice(4); st.nextHL = { a: entsOf([].concat(...FS.varUses(st.sk, nm).map((r) => FS.relationEntities(r)), ...FS.varPatterns(st.sk, nm).map((Q) => st.sk.entities.filter((e) => e.pat === Q.id || Q.src.includes(e.id)).map((e) => e.id)))) }; }
    openSheet(`<h2>Design study</h2><div class="sub">Solve the model several times with one input changed, then compare the results. Each run is a steady solve. ${par && par.geo ? "This variable changes the geometry, so each run rebuilds the sketch and meshes it again." : "Inputs can be boundary values, heat sources, or variables that drive dimensions and patterns."}</div>
      ${studies.length ? `<h3>Studies set up in this model</h3><div class="chips">${studies.map((x, i) => `<button class="chip ${S.pid === x.id && S.lo === x.lo && S.hi === x.hi ? "on" : ""}" data-swst="${i}">${escA(x.name)}</button>`).join("")}</div>` : ""}
      ${P.length ? `<div class="field"><label for="swp">Input to vary</label><select id="swp">${P.map((x) => `<option value="${escA(x.id)}" ${par && x.id === par.id ? "selected" : ""}>${x.label} (now ${fU(x.get(), x.q, 3)})</option>`).join("")}</select></div>
      <div class="row">${inpU("swlo", "From", S.lo, par.q)}${inpU("swhi", "To", S.hi, par.q)}${inp("swn", "Runs", S.n)}</div>` : '<p class="sub">Nothing to vary yet: make a dimension a variable, or set an inlet, pressure, temperature, heat flux or heat source first.</p>'}
      ${S.res && S.res.pid === (par && par.id) ? sweepTable(S.res) : ""}
      ${(st.sk.vars || []).some((v) => FS.varUseCount(st.sk, v.name)) ? "" : '<p class="sub">To vary a size, make its dimension a variable: tap the dimension on the sketch and choose <b>Make variable</b>.</p>'}
      <div class="btnrow"><button class="btn" id="swClose">Close</button><button class="btn" id="swVars">Variables…</button>${P.length ? '<button class="btn primary" id="swGo">Run study ▶</button>' : ""}</div>`, (root) => {
      root.querySelector("#swClose").onclick = closeSheet;
      root.querySelector("#swVars").onclick = () => varsSheet(sweepSheet);
      root.querySelectorAll("[data-swst]").forEach((b) => b.onclick = () => { const x = studies[+b.dataset.swst]; Object.assign(S, { pid: x.id, lo: x.lo, hi: x.hi, n: x.n, out: x.out || S.out, pidUsed: x.id }); sweepSheet(); });
      const sel = root.querySelector("#swp"); if (sel) sel.onchange = () => { S.pid = sel.value; S.lo = null; sweepSheet(); };
      const go = root.querySelector("#swGo"); if (go) go.onclick = () => {
        S.lo = numU(root.querySelector("#swlo").value, par.q); S.hi = numU(root.querySelector("#swhi").value, par.q); S.n = Math.max(2, Math.min(25, Math.round(num(root.querySelector("#swn").value) || 5)));
        if (S.lo == null || S.hi == null) return toast("Enter both ends of the range", true);
        runSweep(par, S);
      };
      const cp = root.querySelector("#swCsv"); if (cp) cp.onclick = () => copyText(S.res.csv);
      root.querySelectorAll("[data-swrun]").forEach((b) => b.onclick = () => { const v = S.res.rows[+b.dataset.swrun].v; snapshot(); par.set(v); if (par.geo) { FS.regionsFollow(st.sk, () => FS.solveRelations(st.sk)); changed(); } else changed(false); closeSheet(); toast(`${par.label} = ${fU(v, par.q, 4)}: solving`); doSolve(true); });
      const c = root.querySelector("#swPlot"); if (c && S.res) plotSweep(c, S.res, S.out || "Tmax");
      const gb = root.querySelector("#swGraph"); if (gb) gb.onclick = () => { const h = c && c._gp && c._gp.slice().sort((a, b) => b.t - a.t)[0];
        if (h) FS.GP.open(h.key, h.info); else toast("Run the study first: the graph has no data yet", true); };
      root.querySelectorAll("[data-swo]").forEach((b) => b.onclick = () => { S.out = b.dataset.swo; sweepSheet(); });
    });
  }
  function sweepTable(res) {
    const cols = SWEEP_OUT.filter(([k]) => res.rows.some((r) => r.o[k] != null && isFinite(r.o[k])));
    const S = st.sweep; if (!cols.some(([k]) => k === S.out)) S.out = cols[0] && cols[0][0];
    return `<h3>Results</h3>${chipRow("swo", cols.map(([k, l]) => [k, l]), S.out)}<canvas id="swPlot" aria-label="Design study graph" style="width:100%;height:210px;border:1px solid var(--line);border-radius:10px"></canvas>
      <div class="btnrow"><button class="btn" id="swGraph">Graph settings…</button></div><p class="sub">Titles, axis limits and steps: tap the graph or use Graph settings. Auto follows the data.</p>
      <table class="kv"><tr><td><b>${res.label}</b></td>${cols.map(([, l]) => `<td><b>${l}</b></td>`).join("")}<td></td></tr>
      ${res.rows.map((r, i) => `<tr><td>${fU(r.v, res.q, 4)}</td>${cols.map(([k, , q]) => `<td>${r.err ? "–" : fU(r.o[k], q, 4)}</td>`).join("")}<td><button class="chip" data-swrun="${i}">Show</button></td></tr>`).join("")}</table>
      <div class="btnrow"><button class="btn" id="swCsv">Copy CSV</button></div>`;
  }
  function plotSweep(c, res, key) {
    const def = SWEEP_OUT.find(([k]) => k === key); if (!def) return;
    const pts = res.rows.filter((r) => !r.err && isFinite(r.o[key])).map((r) => [r.v, r.o[key]]);
    chart(c, [{ pts, col: "#1e88e5", dots: true }], { xq: res.q || null, yq: def[2], xl: (res.label || "swept value").replace(/\s*\[[^\]]*\]$/, ""), yl: def[1] });
  }
  async function runSweep(par, S) {
    if (unsetInterfaces().length) return toast("Choose thin wall / open for the fluid interfaces first (Solve once)", true);
    if (!st.mesh) { if (!(await doMesh(false))) return; }
    let vals = Array.from({ length: S.n }, (_, i) => S.lo + (S.hi - S.lo) * i / (S.n - 1));
    if (par.q === "count") vals = [...new Set(vals.map((v) => Math.max(1, Math.round(v))))];   // whole numbers, each once
    const v0 = par.get(), rows = [];
    const geo = !!par.geo, mesh0 = st.mesh, saveDoc0 = geo ? JSON.stringify(st.sk.toJSON()) : null;
    const tr = st.sk.physics.transient, trOn = tr && tr.on; if (trOn) tr.on = false;
    busy(true, `Study: run 1 of ${vals.length}…`); await sleep(30);
    let cancelled = false;
    try {
      for (let i = 0; i < vals.length; i++) {
        $("busyTitle").textContent = `Study: run ${i + 1} of ${vals.length} · ${fU(vals[i], par.q, 3)}`;
        par.set(vals[i]); st.sk._reg = null;
        let mesh = st.mesh;
        if (geo) {                                   // a variable that drives dimensions / patterns: rebuild the sketch, then mesh it
          const res = FS.regionsFollow(st.sk, () => FS.solveRelations(st.sk)), bad = FS.applyVars(st.sk);
          if (!res.ok || bad.length) { rows.push({ v: vals[i], o: {}, err: bad.length ? bad[0].err : "the sketch cannot take this value" }); continue; }
          $("busyTitle").textContent = `Study: run ${i + 1} of ${vals.length} · ${fU(vals[i], par.q, 3)} · meshing`; await sleep(15);
          try { mesh = FS.buildFEMesh(st.sk, await FS.meshSketch(st.sk, st.sk.physics.h)); }
          catch (e) { rows.push({ v: vals[i], o: {}, err: "mesh failed: " + e.message }); continue; }
          $("busyTitle").textContent = `Study: run ${i + 1} of ${vals.length} · ${fU(vals[i], par.q, 3)} · ${mesh.nt.toLocaleString()} elements`;
        }
        const s = new FS.Solver(mesh, st.sk, blog); current = s; s.onProgress = onSolveProgress;
        try { await s.solve(); const bad = sweepImpossible(s);
          rows.push(bad ? { v: vals[i], o: {}, err: bad } : { v: vals[i], o: sweepOutputs(s) }); }
        catch (e) { if (e.message === "cancelled") { cancelled = true; break; } rows.push({ v: vals[i], o: {}, err: e.message }); }
      }
    } finally {
      if (geo) { const keep = st.sweep; st.sk = FS.Sketch.fromJSON(JSON.parse(saveDoc0)); st.mesh = mesh0; if (keep) keep.sk = st.sk; par = sweepParams().find((x) => x.id === par.id) || par; render(); }   // the model exactly as it was
      else par.set(v0);
      if (trOn) { const t2 = st.sk.physics.transient; if (t2) t2.on = true; } current = null; busy(false);
    }
    const cols = SWEEP_OUT.filter(([k]) => rows.some((r) => r.o[k] != null && isFinite(r.o[k])));
    S.res = { pid: par.id, label: par.label.split(" · ")[0] + (U.label(par.q) ? " [" + U.label(par.q).replace(/[\[\]]/g, "") + "]" : ""), q: par.q, rows,
      csv: [par.label].concat(cols.map(([, l, q]) => `${l} ${U.label(q)}`)).join(",") + "\n" + rows.map((r) => [U.toDisp(r.v, par.q)].concat(cols.map(([k, , q]) => r.o[k] != null ? U.toDisp(r.o[k], q) : "")).join(",")).join("\n") };
    toast(cancelled ? "Study cancelled" : `Study done: ${rows.length} runs${rows.some((r) => r.err) ? ` (${rows.filter((r) => r.err).length} could not run)` : ""}`); sweepSheet();
  }

  /* ======== super vibrant mode: full screen, interactive, no annotations ========
     Exits (all always active): swipe up from the bottom edge → Exit; Esc; Android Back / browser Back;
     any error or a device that cannot keep up also ends it. Nothing else can capture the screen. */
  const VIB_TOOLS = [["heat", "Heat"], ["cold", "Cold"], ["suction", "Suction (−p)"], ["push", "Push (+p)"], ["stir", "Stir"]];
  const VIB_FIELDS = [["T", "Temperature"], ["speed", "Speed"], ["vort", "Swirl"], ["p", "Pressure"]];
  const vibSet = () => Object.assign({ tool: "heat", field: "T", strength: 1, brush: 0.06, cmap: "fireice", glow: true, gravity: true, inflow: true, res: 140, speed: 1, inlet: 1, particles: "off", pcount: 3000, trail: "medium" }, LS.get("fsm.vib", {}));
  const VIB_PARTS = [["off", "Off"], ["tracers", "Tracers (everywhere)"], ["smoke", "Smoke (inlets & finger)"]];
  // after a solve, vibrant mode follows the solved flow (steady result or the frame on screen)
  // fields shown with a colour scale per part in the Results view (the user's choice, else the example's)
  const vsk = () => VIB.sk || st.sk;     // the model in vibrant mode: a fun-mode scene, else the open sketch
  const vibSave = () => { if (!VIB.sk) LS.set("fsm.vib", VIB.S); };   // fun-mode scenes do not change the saved settings
  const vibGuide = () => { const s = st.solver; return !VIB.sk && s && s.flow && s.U && !s.compressible && !s.structural && !s.magnetic && s.sk === st.sk ? s : null; };
  const vibNewSim = () => { const S = VIB.S, sim = new FS.VibrantSim(vsk(), { res: S.res, gravity: S.gravity, inflow: S.inflow, inlet: S.inlet, guide: vibGuide() }); sim.setParticles(S.particles, S.pcount); return sim; };
  function vibrantSheet() {
    const V0 = vibSet(), save = () => LS.set("fsm.vib", V0);
    openSheet(`<h2>Super vibrant mode</h2><div class="sub">Full screen and interactive: touch the flow to add heat or cold, suck or push fluid, or stir it. A fast real-time solver runs on this model's geometry: for exploring and showing, not for engineering numbers.<br><b>To leave:</b> swipe up from the bottom edge and tap Exit, or press Back, or Esc on a keyboard.</div>
      <h3>Your finger</h3>${chipRow("vt", VIB_TOOLS, V0.tool)}
      <h3>Strength</h3>${chipRow("vs", [[0.5, "Gentle"], [1, "Medium"], [2, "Strong"]], V0.strength)}
      <h3>Brush size</h3>${chipRow("vbz", [[0.035, "Small"], [0.06, "Medium"], [0.1, "Large"]], V0.brush)}
      <h3>Show</h3>${chipRow("vf", VIB_FIELDS, V0.field)}
      <h3>Particles</h3>${chipRow("vpt", VIB_PARTS, V0.particles)}
      <div class="sub">Tracers: glowing dots carried by the flow everywhere. Smoke: streaks released from the inlets and wherever you touch, like smoke in a wind tunnel.</div>
      <h3>Particle count</h3>${chipRow("vpn", [[1000, "1 000"], [3000, "3 000"], [8000, "8 000"]], V0.pcount)}
      <h3>Trails</h3>${chipRow("vtr", [["short", "Short"], ["medium", "Medium"], ["long", "Long"]], V0.trail)}
      <h3>Colours</h3>${chipRow("vc", [["fireice", "Fire & ice"], ["neon", "Neon"], ["aurora", "Aurora"], ["lava", "Lava"]], V0.cmap)}
      <h3>Physics</h3>
      <label class="switch">Gravity (warm fluid rises)<input type="checkbox" id="vg" ${V0.gravity ? "checked" : ""}></label>
      <label class="switch">Inlets and moving walls drive the flow<input type="checkbox" id="vin" ${V0.inflow ? "checked" : ""}></label>
      <h3>Inlet velocity</h3>${chipRow("vil", [[0.25, "¼×"], [0.5, "½×"], [1, "1× (model)"], [2, "2×"], [3, "3×"]], V0.inlet)}
      <div class="sub">How fast fluid enters through the model's inlets, moving walls and pressure-driven openings, relative to the model's own settings. Also adjustable live from the menu inside vibrant mode.</div>
      <label class="switch">Glow<input type="checkbox" id="vgl" ${V0.glow ? "checked" : ""}></label>
      <h3>Speed of time</h3>${chipRow("vsp", [[0.5, "Slow"], [1, "Normal"], [2, "Fast"]], V0.speed)}
      <h3>Detail</h3>${chipRow("vr", [[90, "Fast (older phones)"], [140, "Balanced"], [200, "Fine"]], V0.res)}
      <div class="btnrow"><button class="btn" id="vClose">Close</button><button class="btn primary" id="vGo">Launch ▶</button></div>`, (root) => {
      const chip = (grp, key, numeric) => root.querySelectorAll(`[data-${grp}]`).forEach((b) => b.onclick = () => { V0[key] = numeric ? +b.dataset[grp] : b.dataset[grp]; save(); root.querySelectorAll(`[data-${grp}]`).forEach((x) => x.classList.toggle("on", x === b)); });
      chip("vpt", "particles"); chip("vpn", "pcount", true); chip("vtr", "trail"); chip("vt", "tool"); chip("vs", "strength", true); chip("vbz", "brush", true); chip("vf", "field"); chip("vc", "cmap"); chip("vsp", "speed", true); chip("vr", "res", true); chip("vil", "inlet", true);
      root.querySelector("#vg").onchange = (e) => { V0.gravity = e.target.checked; save(); };
      root.querySelector("#vin").onchange = (e) => { V0.inflow = e.target.checked; save(); };
      root.querySelector("#vgl").onchange = (e) => { V0.glow = e.target.checked; save(); };
      root.querySelector("#vClose").onclick = closeSheet;
      root.querySelector("#vGo").onclick = () => { closeSheet(); vibEnter(); };
    });
  }
  const VIB = { on: false };
  function vibEnter(skOver, Sover, onExit) {
    if (VIB.on) return;
    VIB.sk = skOver && skOver.entities ? skOver : null; VIB.onExit = typeof onExit === "function" ? onExit : null;
    if (!vsk().entities.length) return toast("Draw or open a model first", true);
    const S = Object.assign(vibSet(), VIB.sk && Sover ? Sover : {});
    let sim;
    try { sim = new FS.VibrantSim(vsk(), { res: S.res, gravity: S.gravity, inflow: S.inflow, inlet: S.inlet, guide: vibGuide() }); sim.setParticles(S.particles, S.pcount); }
    catch (e) { return toast("Vibrant mode cannot start: " + e.message, true); }
    if (!sim.kind.some((k) => k === 1)) return toast("Vibrant mode needs a fluid area", true);
    Object.assign(VIB, { on: true, S, sim, paused: false, raf: 0, slow: 0, lastT: 0, range: 1, pointers: new Map(), swipe: null, histPushed: false });
    const el = $("vib"); el.classList.remove("hidden"); $("vibpanel").classList.add("hidden");
    const hint = $("vibhint"); hint.classList.remove("gone"); clearTimeout(VIB.hintT); VIB.hintT = setTimeout(() => hint.classList.add("gone"), 2600);
    try { history.pushState({ vib: 1 }, ""); VIB.histPushed = true; } catch (e) { VIB.histPushed = false; }
    vibResize(); vibPanelBuild();
    VIB.lastT = performance.now(); VIB.raf = requestAnimationFrame(vibFrame);
  }
  function vibExit(fromPop) {
    if (!VIB.on) return;
    VIB.on = false; cancelAnimationFrame(VIB.raf); clearTimeout(VIB.hintT);
    VIB.pointers.clear(); VIB.sim = null;
    $("vib").classList.add("hidden"); $("vibpanel").classList.add("hidden");
    if (VIB.histPushed && !fromPop) { VIB.ignorePop = true; try { history.back(); } catch (e) { } }
    VIB.histPushed = false;
    const cb = VIB.onExit; VIB.onExit = null; VIB.sk = null;
    render();
    if (cb) cb();
  }
  window.addEventListener("popstate", () => { if (VIB.ignorePop) { VIB.ignorePop = false; return; } if (VIB.on) vibExit(true); });
  window.addEventListener("keydown", (ev) => {
    if (!VIB.on) return;
    if (ev.key === "Escape" || ev.key === "Esc") { ev.preventDefault(); vibExit(); }
    else if (ev.key === " ") { VIB.paused = !VIB.paused; vibPanelBuild(); ev.preventDefault(); }
    ev.stopImmediatePropagation();                                      // no app shortcuts behind the full screen
  }, true);
  document.addEventListener("visibilitychange", () => { if (VIB.on && document.visibilityState === "hidden") VIB.paused = true, vibPanelBuild(); });
  function vibResize() {
    const c = $("vibcv"), dpr = Math.min(2, window.devicePixelRatio || 1), W = c.clientWidth || innerWidth, H = c.clientHeight || innerHeight;
    c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); VIB.dpr = dpr; VIB.W = W; VIB.H = H;
    const [lo, hi] = vsk().bbox(), m = 0.04, s = Math.min(W * (1 - 2 * m) / (hi[0] - lo[0]), H * (1 - 2 * m) / (hi[1] - lo[1]));
    VIB.view = { s, cx: (lo[0] + hi[0]) / 2, cy: (lo[1] + hi[1]) / 2 };
    // crisp domain edge: clip to the non-empty areas, outlines of the sketch
    VIB.clip = new Path2D(); let R = null; try { R = FS.regions(vsk()); } catch (e) { R = null; }
    const P = (q) => [W / 2 + (q[0] - VIB.view.cx) * s, H / 2 - (q[1] - VIB.view.cy) * s];
    if (R) for (const f of R.faces) { if (f.kind === "void") continue; for (const poly of [f.outer].concat(f.holes)) { poly.forEach((q, i) => { const [x, y] = P(q); if (i) VIB.clip.lineTo(x, y); else VIB.clip.moveTo(x, y); }); VIB.clip.closePath(); } }
    VIB.off = document.createElement("canvas"); VIB.off.width = VIB.sim.NX; VIB.off.height = VIB.sim.NY;
    VIB.img = VIB.off.getContext("2d").createImageData(VIB.sim.NX, VIB.sim.NY); VIB.fld = new Float32Array(VIB.sim.NX * VIB.sim.NY);
  }
  window.addEventListener("resize", () => { if (VIB.on) vibResize(); });
  function vibLut(name) {
    if (VIB.lutName === name) return VIB.lut;
    const c = FS.VIBRANT_MAPS[name] || FS.VIBRANT_MAPS.fireice, L = new Uint8ClampedArray(256 * 3);
    for (let i = 0; i < 256; i++) { const t = i / 255 * (c.length - 1), k = Math.min(c.length - 2, Math.floor(t)), f = t - k; for (let j = 0; j < 3; j++) L[3 * i + j] = c[k][j] + f * (c[k + 1][j] - c[k][j]); }
    VIB.lutName = name; VIB.lut = L; return L;
  }
  function vibFrame(now) {
    if (!VIB.on) return;
    try {
      const sim = VIB.sim, S = VIB.S, dtReal = Math.min(0.05, Math.max(0.001, (now - VIB.lastT) / 1000)); VIB.lastT = now;
      const t0 = performance.now();
      if (!VIB.paused) { const n = dtReal > 0.025 ? 2 : 1; for (let k = 0; k < n; k++) sim.step((S.speed || 1) * dtReal / n); }
      const cost = performance.now() - t0;
      // a phone that cannot keep up: lower the detail; if even that is too slow, leave rather than freeze
      VIB.slow = cost > 45 ? VIB.slow + 1 : Math.max(0, VIB.slow - 1);
      if (VIB.slow > 25) {
        if (S.res > 70) { S.res = Math.round(S.res * 0.7); VIB.sim = vibNewSim(); vibResize(); VIB.slow = 0; }
        else if (VIB.sim.P && VIB.sim.P.n > 600) { VIB.sim.setParticles(S.particles, Math.round(VIB.sim.P.n / 2)); VIB.slow = 0; }
        else { vibExit(); toast("Vibrant mode closed: this device is too slow for it", true, 5000); return; }
      }
      vibDraw();
    } catch (e) { vibExit(); toast("Vibrant mode stopped: " + e.message, true, 6000); return; }
    VIB.raf = requestAnimationFrame(vibFrame);
  }
  /* the Results view's colour scale for a field of a sim that follows the solved flow: values -> 0 … 1 in place */
  function vibResultsScale(sim, name, f) {
    const s = st.solver, fld = { speed: "speed", p: "p", vort: "vort" }[name]; if (!s || !fld || !FS.FIELD_INFO[fld]) return null;
    const keep = st.field; let o; try { st.field = fld; o = dispOpts(s); } finally { st.field = keep; }
    const L = FS.lutBanded(o.cmap, o.bands, o.vibrance), pt = sim.part, Ls = [];
    // on-screen scale: the smallest and largest value among the cells in view (follows zoom and pan)
    let VR = null;
    if (o.view) {
      const v = VIB.view, W = VIB.W, H = VIB.H, NX = sim.NX, i0 = Math.max(0, Math.floor((v.cx - W / 2 / v.s - sim.x0) / sim.dx)), i1 = Math.min(NX - 1, Math.ceil((v.cx + W / 2 / v.s - sim.x0) / sim.dx));
      const j0 = Math.max(0, Math.floor((v.cy - H / 2 / v.s - sim.y0) / sim.dx)), j1 = Math.min(sim.NY - 1, Math.ceil((v.cy + H / 2 / v.s - sim.y0) / sim.dx));
      let a = Infinity, b = -Infinity; for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const x = f[j * NX + i]; if (isFinite(x)) { if (x < a) a = x; if (x > b) b = x; } }
      if (isFinite(a)) { if (!(b > a)) b = a + Math.max(Math.abs(a) * 1e-6, 1e-30); VR = VIB.vr = VIB.vr ? [VIB.vr[0] + 0.15 * (a - VIB.vr[0]), VIB.vr[1] + 0.15 * (b - VIB.vr[1])] : [a, b]; }     // eased, so the colours do not flicker
    } else VIB.vr = null;
    if (o.part && o.partCmaps && pt) o.partCmaps.forEach((c, q) => { if (c) Ls[q] = FS.lutBanded(c, o.bands, o.vibrance); });
    for (let k = 0; k < f.length; k++) {
      const v = f[k]; if (!isFinite(v)) continue; let lo = o.range[0], hi = o.range[1], c = o.center;
      if (o.view && VR) { lo = VR[0]; hi = VR[1]; c = FS.DIVERGING.includes(o.cmap) && fld !== "speed" && lo < 0 && hi > 0 ? 0 : null; }
      if (o.part && pt) { const q = pt[k]; if (q < 0) { f[k] = NaN; continue; } const r = o.parts.R[q]; lo = r[0]; hi = r[1]; c = null; }
      const t = FS.cmapPos(v, lo, hi, c); f[k] = t < 0 ? 0 : t > 1 ? 1 : t;
    }
    return { L, Ls: Ls.length ? Ls : null, pt, view: VR, center: o.view ? null : o.center, cmap: o.cmap, bands: o.bands, vibrance: o.vibrance, fld };
  }
  /* on-screen scale in vibrant mode: a slim colour bar at the top with the current limits (they follow zoom and pan) */
  function vibScaleBar(g, R, W) {
    const bw = Math.min(280, W - 140), x0 = (W - bw) / 2, y = 14, bh = 8, info = FS.FIELD_INFO[R.fld];
    g.save();         // no backing panel (it would dim the model under it, e.g. outlets at the top): outlined text instead
    const lut = R.L; for (let x = 0; x < bw; x++) { const i = Math.round(x / (bw - 1) * 255); g.fillStyle = `rgb(${lut[3 * i]},${lut[3 * i + 1]},${lut[3 * i + 2]})`; g.fillRect(x0 + x, y, 1.5, bh); }
    g.strokeStyle = "rgba(235,242,255,.6)"; g.lineWidth = 1; g.strokeRect(x0 - 0.5, y - 0.5, bw + 1, bh + 1);
    const txt = (t, x, yy) => { g.strokeStyle = "rgba(5,6,10,.9)"; g.lineWidth = 3; g.lineJoin = "round"; g.strokeText(t, x, yy); g.fillText(t, x, yy); };
    g.fillStyle = "#e8eef8"; g.font = "600 11px ui-monospace, monospace"; g.textBaseline = "middle";
    g.textAlign = "right"; txt(fF(R.view[0], R.fld), x0 - 6, y + bh / 2); g.textAlign = "left"; txt(fF(R.view[1], R.fld), x0 + bw + 6, y + bh / 2);
    g.textAlign = "center"; g.font = "600 11px system-ui, sans-serif"; txt(info.label + " · on screen", W / 2, y + bh + 11);
    g.restore();
  }
  function vibDraw() {
    const sim = VIB.sim, S = VIB.S, c = $("vibcv"), g = c.getContext("2d"), dpr = VIB.dpr, W = VIB.W, H = VIB.H, f = sim.field(S.field, VIB.fld);
    // following a solved flow: exactly the Results view's colours and scale for this field (map, bands, range,
    // centre, a scale per part), each cell turned into its colour position 0 … 1
    const R = sim.uG && S.field !== "T" ? vibResultsScale(sim, S.field, f) : null;
    let lo, hi, L;
    if (R) { lo = 0; hi = 1; L = R.L; }
    else if (S.field === "T") {           // adaptive: the hottest (or coldest) fluid near the top of the colour scale
      let m = 0; for (let k = 0; k < f.length; k++) { const a = Math.abs(f[k]); if (a > m && isFinite(a)) m = a; }
      VIB.rangeT = Math.max(0.25, 0.92 * (VIB.rangeT || 1) + 0.08 * m * 0.85); lo = -VIB.rangeT; hi = VIB.rangeT;
    } else {
      let m = 0; for (let k = 0; k < f.length; k++) { const a = Math.abs(f[k]); if (a > m && isFinite(a)) m = a; }
      VIB.range = Math.max(1e-6, 0.9 * VIB.range + 0.1 * Math.max(m * 0.7, 1e-6));
      lo = S.field === "speed" ? 0 : -VIB.range; hi = VIB.range;
    }
    if (!L) L = vibLut(S.field === "speed" && S.cmap === "fireice" ? "neon" : S.cmap);
    const d = VIB.img.data, NX = sim.NX, NY = sim.NY, sc = 255 / (hi - lo);
    for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
      const k = j * NX + i, o = 4 * ((NY - 1 - j) * NX + i), v = f[k];
      if (!isFinite(v)) { d[o + 3] = 0; continue; }
      let q = (v - lo) * sc; q = q < 0 ? 0 : q > 255 ? 255 : q; q |= 0;
      const Lc = R && R.Ls && R.pt[k] >= 0 ? R.Ls[R.pt[k]] || L : L;
      d[o] = Lc[3 * q]; d[o + 1] = Lc[3 * q + 1]; d[o + 2] = Lc[3 * q + 2]; d[o + 3] = 255;
    }
    VIB.off.getContext("2d").putImageData(VIB.img, 0, 0);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = "#05060a"; g.fillRect(0, 0, W, H);
    const v = VIB.view, X = W / 2 + (sim.x0 - v.cx) * v.s, Y = H / 2 - (sim.y0 + NY * sim.dx - v.cy) * v.s, Wd = NX * sim.dx * v.s, Hd = NY * sim.dx * v.s;
    g.save(); g.clip(VIB.clip, "evenodd");
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = "high"; g.drawImage(VIB.off, X, Y, Wd, Hd);
    if (S.glow) { g.globalCompositeOperation = "lighter"; g.globalAlpha = 0.35; g.filter = `blur(${Math.max(4, Math.round(sim.dx * v.s * 1.4))}px)`; g.drawImage(VIB.off, X, Y, Wd, Hd); g.filter = "none"; g.globalAlpha = 1; g.globalCompositeOperation = "source-over"; }
    if (sim.P) vibParticles(g, sim, f, lo, hi, L);
    g.restore();
    // clean outlines
    g.strokeStyle = "rgba(235,242,255,.55)"; g.lineWidth = 1.2; g.lineJoin = "round"; g.lineCap = "round"; g.beginPath();
    const vv = { sx: (x) => W / 2 + (x - v.cx) * v.s, sy: (y) => H / 2 - (y - v.cy) * v.s };
    for (const e of vsk().entities) if (!e.construction) FS.entPath(g, vv, e);
    g.stroke();
    if (R && R.view) vibScaleBar(g, R, W);
    // your fingers: a soft ring where you touch
    for (const t of VIB.pointers.values()) { if (t.swipe) continue; g.strokeStyle = "rgba(255,255,255,.5)"; g.lineWidth = 1.5; g.beginPath(); g.arc(t.sx, t.sy, Math.max(10, S.brush * Math.min(W, H) * 0.6), 0, 7); g.stroke(); }
  }
  /* particles on their own layer that fades a little every frame: smooth trails at the cost of one fill */
  function vibParticles(g, sim, f, lo, hi, L) {
    const S = VIB.S, c = $("vibcv"), dpr = VIB.dpr, W = VIB.W, H = VIB.H, v = VIB.view, P = sim.P;
    if (!VIB.trail || VIB.trail.width !== c.width || VIB.trail.height !== c.height) { VIB.trail = document.createElement("canvas"); VIB.trail.width = c.width; VIB.trail.height = c.height; VIB.trailCtx = VIB.trail.getContext("2d"); }
    // trails are streaks along each particle's path: they fade over about half a second (medium); a pan or a zoom
    // starts them afresh, so they never smear across the screen
    const t = VIB.trailCtx, fade = { short: 0.22, medium: 0.09, long: 0.04 }[S.trail] || 0.09, vk = [v.cx, v.cy, v.s, W, H].join(",");
    t.setTransform(1, 0, 0, 1, 0, 0);
    if (VIB.trailKey !== vk) { t.clearRect(0, 0, VIB.trail.width, VIB.trail.height); VIB.trailKey = vk; P.fresh.fill(1); }
    t.globalCompositeOperation = "destination-out"; t.fillStyle = `rgba(0,0,0,${fade})`; t.fillRect(0, 0, VIB.trail.width, VIB.trail.height);
    t.setTransform(dpr, 0, 0, dpr, 0, 0); t.globalCompositeOperation = "source-over";
    // how densely the particles cover the fluid on screen: keep it airy on small models and phones
    const fluidPx = (sim.fluidCells ? sim.fluidCells.length : 1) * (sim.dx * v.s) ** 2, smoke = sim.pmode === "smoke";
    let r = smoke ? 1.6 : 0.55;      // tracers: thin white threads
    const cover = P.n * (2 * r) ** 2 * 4 / Math.max(fluidPx, 1);
    const dens = cover > 0.35 ? 0.35 / cover : 1; if (dens < 0.5) r = Math.max(smoke ? 0.6 : 0.4, r * Math.sqrt(dens * 2));
    const sc = 255 / (hi - lo), x0 = sim.x0, y0 = sim.y0, dx = sim.dx, scr = (gx, gy) => [W / 2 + (x0 + (gx + 0.5) * dx - v.cx) * v.s, H / 2 - (y0 + (gy + 0.5) * dx - v.cy) * v.s];
    // butt caps: consecutive segments meet without overlapping, so a streak has an even tone (no darker beads at the joints)
    t.lineCap = smoke ? "round" : "butt";
    for (let i = 0; i < P.n; i++) {
      if (!P.alive[i]) continue;
      const [sx, sy] = scr(P.x[i], P.y[i]);
      const a = Math.min(1, P.age[i] / 0.3) * Math.min(1, (P.life[i] - P.age[i]) / 0.8);          // fade in and out
      const al = a * Math.max(0.25, dens);
      if (smoke) t.fillStyle = `rgba(235,240,255,${(0.6 * al).toFixed(3)})`;
      else t.fillStyle = `rgba(255,255,255,${(0.75 * al).toFixed(3)})`;      // tracers: always white, never dark
      // a segment from where it was at the last frame: continuous streaks along the streamlines. A new or jumping tracer
      // only records its position (its streak starts next frame); smoke puffs in as a dot
      if (P.fresh[i] || Math.hypot(P.x[i] - P.px[i], P.y[i] - P.py[i]) > 6) { P.fresh[i] = 0; if (smoke) t.fillRect(sx - r, sy - r, 2 * r, 2 * r); }
      else {
        const [qx, qy] = scr(P.px[i], P.py[i]);
        t.strokeStyle = t.fillStyle; t.lineWidth = 2 * r; t.beginPath(); t.moveTo(qx, qy); t.lineTo(sx, sy); t.stroke(); }
      P.px[i] = P.x[i]; P.py[i] = P.y[i];
    }
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 0.9; g.drawImage(VIB.trail, 0, 0); g.restore();
  }
  // touch / pen / mouse on the full-screen canvas
  const vibWorld = (x, y) => [VIB.view.cx + (x - VIB.W / 2) / VIB.view.s, VIB.view.cy - (y - VIB.H / 2) / VIB.view.s];
  function vibPointer(ev, phase) {
    if (!VIB.on) return;
    const r = $("vibcv").getBoundingClientRect(), x = ev.clientX - r.left, y = ev.clientY - r.top, id = ev.pointerId;
    if (phase === "down") {
      if (!$("vibpanel").classList.contains("hidden")) { $("vibpanel").classList.add("hidden"); return; }
      const edge = y > VIB.H - 44;
      const t = { sx: x, sy: y, x0: x, y0: y, t: performance.now(), swipe: edge };
      VIB.pointers.set(id, t); try { $("vibcv").setPointerCapture(id); } catch (e) { }
      if (!edge) vibApply(id, t, 0, 0);
      return;
    }
    const t = VIB.pointers.get(id); if (!t) return;
    if (phase === "move") {
      const dtm = Math.max(1, performance.now() - t.t) / 1000, vx = (x - t.sx) / dtm, vy = (y - t.sy) / dtm;
      t.sx = x; t.sy = y; t.t = performance.now();
      if (t.swipe) { if (t.y0 - y > 50) { vibOpenPanel(); VIB.pointers.delete(id); VIB.sim && VIB.sim.setTouch(id, null); } return; }
      vibApply(id, t, vx, vy);
    } else {
      VIB.pointers.delete(id); if (VIB.sim) VIB.sim.setTouch(id, null);
    }
  }
  function vibApply(id, t, vx, vy) {
    const [wx, wy] = vibWorld(t.sx, t.sy), s = VIB.view.s, [lo, hi] = vsk().bbox();
    VIB.sim.setTouch(id, { x: wx, y: wy, vx: vx / s, vy: -vy / s, tool: VIB.S.tool, strength: VIB.S.strength, radius: VIB.S.brush * Math.max(hi[0] - lo[0], hi[1] - lo[1]) });
  }
  for (const [ev, ph] of [["pointerdown", "down"], ["pointermove", "move"], ["pointerup", "up"], ["pointercancel", "up"], ["lostpointercapture", "up"]]) $("vibcv").addEventListener(ev, (e) => { e.preventDefault(); vibPointer(e, ph); }, { passive: false });
  // the bottom-edge strip also starts the swipe (above the canvas so it always catches the gesture)
  $("vibedge").addEventListener("pointerdown", (e) => { e.preventDefault(); const r = $("vibcv").getBoundingClientRect(); VIB.edgeY = e.clientY - r.top; VIB.edgeId = e.pointerId; try { $("vibedge").setPointerCapture(e.pointerId); } catch (er) { } }, { passive: false });
  $("vibedge").addEventListener("pointermove", (e) => { if (VIB.edgeId !== e.pointerId) return; const r = $("vibcv").getBoundingClientRect(); if (VIB.edgeY - (e.clientY - r.top) > 40) { VIB.edgeId = null; vibOpenPanel(); } }, { passive: false });
  $("vibedge").addEventListener("pointerup", () => { VIB.edgeId = null; });
  $("vibedge").addEventListener("click", () => vibOpenPanel());              // a tap on the very bottom edge opens it too
  function vibOpenPanel() { if (!VIB.on) return; vibPanelBuild(); $("vibpanel").classList.remove("hidden"); $("vibhint").classList.add("gone"); }
  function vibPanelBuild() {
    if (!VIB.S) return;
    $("vtools").innerHTML = VIB_TOOLS.map(([k, l]) => `<button class="vb ${VIB.S.tool === k ? "on" : ""}" data-vtool="${k}">${l}</button>`).join("");
    $("vfields").innerHTML = VIB_FIELDS.map(([k, l]) => `<button class="vb ${VIB.S.field === k ? "on" : ""}" data-vfield="${k}">${l}</button>`).join("");
    $("vparts").innerHTML = VIB_PARTS.map(([k, l]) => `<button class="vb ${VIB.S.particles === k ? "on" : ""}" data-vpart="${k}">${k === "off" ? "No particles" : l.split(" (")[0]}</button>`).join("");
    $("vparts").querySelectorAll("[data-vpart]").forEach((b) => b.onclick = () => { VIB.S.particles = b.dataset.vpart; vibSave(); VIB.sim.setParticles(VIB.S.particles, VIB.S.pcount); if (VIB.trailCtx) VIB.trailCtx.clearRect(0, 0, VIB.trail.width, VIB.trail.height); vibPanelBuild(); });
    // inlet velocity: a live slider, ×0 (inlets closed) to ×3 the model's inlet speed
    const il = $("vinlet");
    if (il) {
      const on = VIB.S.inflow !== false && VIB.sim && (VIB.sim.inl.some((x) => x) || (VIB.sim.pFix && VIB.sim.pFix.some((x) => x !== 0 && !isNaN(x)))), m = VIB.sim ? VIB.sim.inScale : 1;
      il.innerHTML = on ? `<span class="vlab">Inlet velocity</span><input type="range" id="vinR" min="0" max="3" step="0.05" value="${m}" aria-label="Inlet velocity"><span class="vval" id="vinV">${m.toFixed(2)}×</span>` : "";
      il.classList.toggle("hidden", !on);
      const r = $("vinR");
      if (r) r.oninput = () => { const x = Math.max(0, Math.min(3, +r.value)); VIB.sim.inScale = x; VIB.S.inlet = x; $("vinV").textContent = x.toFixed(2) + "×"; VIB.range = 1; vibSave(); };
    }
    $("vPause").textContent = VIB.paused ? "Resume" : "Pause";
    $("vtools").querySelectorAll("[data-vtool]").forEach((b) => b.onclick = () => { VIB.S.tool = b.dataset.vtool; vibSave(); vibPanelBuild(); });
    $("vfields").querySelectorAll("[data-vfield]").forEach((b) => b.onclick = () => { VIB.S.field = b.dataset.vfield; VIB.range = 1; vibSave(); vibPanelBuild(); });
  }
  $("vPause").onclick = () => { VIB.paused = !VIB.paused; vibPanelBuild(); };
  $("vReset").onclick = () => { if (!VIB.on) return; VIB.sim = vibNewSim(); vibResize(); $("vibpanel").classList.add("hidden"); };
  $("vExit").onclick = () => vibExit();

  /* pre-solve checks: errors block the run, warnings can be accepted; tapping a row highlights its edges */
  function checkSheet(issues, then) {
    const errs = issues.filter((i) => i.level === "error").length, warns = issues.filter((i) => i.level === "warn").length;
    openSheet(`<h2>Check before solving</h2><div class="sub">${!issues.length ? "No problems found: boundary conditions, materials, units and time step look consistent." : `${errs ? `<b>${errs} error${errs > 1 ? "s" : ""}</b> must be fixed before solving. ` : ""}${warns ? `${warns} warning${warns > 1 ? "s" : ""}: you can solve anyway.` : ""}`}</div>
      <div>${issues.map((i, k) => `<button class="chk ${i.level}" ${i.ents.length ? `data-hl="${i.ents.join(",")}"` : ""} data-ck="${k}"><b class="lv">${i.level === "error" ? "!" : i.level === "warn" ? "▲" : "i"}</b><span>${i.msg}</span></button>`).join("")}</div>
      <div class="btnrow"><button class="btn" id="kClose">${then ? "Fix first" : "Close"}</button>${then && !errs ? '<button class="btn primary" id="kGo">Solve anyway ▶</button>' : ""}</div>`, (root) => {
      root.querySelector("#kClose").onclick = closeSheet;
      const go = root.querySelector("#kGo"); if (go) go.onclick = () => { closeSheet(); then(); };
    });
  }
  function runChecks(show) {
    let issues = []; try { issues = FS.preflight(st.sk, st.mesh); } catch (e) { issues = [{ level: "warn", msg: "The checks could not run: " + e.message, ents: [] }]; }
    if (show) checkSheet(issues, null);
    return issues;
  }
  async function doSolve(skipCheck) {
    if (unsetInterfaces().length) return interfaceAsk(doSolve);
    if (skipCheck !== true && !window.__skipChecks) {             // (test drivers set __skipChecks; the checks have their own test)
      const issues = runChecks(false).filter((i) => i.level !== "info");
      if (issues.length) return checkSheet(issues, () => doSolve(true));
    }
    if (!st.mesh) { if (!(await doMesh(false))) return; }
    busy(true, "Solving…");
    await sleep(30);
    try {
      const magn = isMag(), strc = isStruct() && !magn, rct = !!(st.sk.physics.react && st.sk.physics.react.on) && !isStruct() && !magn && !!FS.ReactSolver;
      const comp = (rct || !!(st.sk.physics.comp && st.sk.physics.comp.on)) && !isStruct() && !magn;
      const chm = isChem();
      const s = chm ? new FS.ChemSolver(st.mesh, st.sk, blog) : magn ? new FS.MagSolver(st.mesh, st.sk, blog) : strc ? new FS.StructSolver(st.mesh, st.sk, blog) : rct ? new FS.ReactSolver(st.mesh, st.sk, blog) : comp ? new FS.CompSolver(st.mesh, st.sk, blog) : new FS.Solver(st.mesh, st.sk, blog);
      current = s;
      blog(chm ? "Chemistry: reaction–diffusion" : magn ? "Magnetostatics (motor)" : strc ? "Structural analysis (linear elastic)" : comp ? `${s.nc} gas cells (compressible ${s.mu0 ? "Navier–Stokes" : "Euler"}${s.axi ? ", axisymmetric" : ""})` : `${s.ndof} unknowns (${s.flow ? "flow" : ""}${s.flow && s.heat ? " + " : ""}${s.heat ? "heat" : ""})`);
      if (s.ndof > 60000) blog("Large problem — this may take a while on a phone.");
      const trn = st.sk.physics.transient;
      $("btnPause").classList.remove("hidden"); $("btnPause").textContent = "Pause";
      $("btnStopKeep").classList.toggle("hidden", !(chm || (trn && trn.on && s.transient)));
      s.onProgress = onSolveProgress; await solveStarted();
      if (st.sk.airfoil && !comp && !strc && !magn) { const hist = s.afHist = []; s.onIter = (U) => { const L = FS.airfoilLoads(s, U); hist.push([L.Cl, L.Cd]); }; }   // lift and drag at every iteration
      if (chm) await s.solve(); else if (trn && trn.on && s.transient && !strc && !magn) await s.transient(); else if (FS.airfoilTurb(st.sk) && s.flow && !comp && !strc && !magn) await FS.airfoilRANS(s); else await s.solve();
      solveEnded(true, `Finished in ${fU(s.info.time, "cputime", 3)}`);
      st.solver = s; st.raster = null; st.rasterFull = null; st.iso = null; st.lines = null; st.diag = s.diagnostics();
      busy(false);
      const sf = st.sk.physics.showField;
      if (st.sk.physics.display && st.sk.physics.display.overlay && !st.sk._displayApplied) { st.disp.overlay = st.sk.physics.display.overlay; st.sk._displayApplied = true; saveDisp(); }   // an example's recommended overlay, once
      if (s.chemical || s.reacting) { for (const [f, , q] of s.fieldList()) FIELD_Q[f] = q; if (st.chemBrush) st.chemBrush.on = false; }
      st.field = s.reacting ? (s.fieldList().some((f) => f[0] === sf) ? sf : "T") : s.chemical ? (s.fieldList().some((f) => f[0] === sf) ? sf : "c:" + Math.max(0, s.sp.length - 1)) : s.magnetic ? (["bmag", "bx", "by", "az", "jz"].includes(sf) ? sf : "bmag") : s.structural ? (["vm", "disp", "ux", "uy", "sxx", "syy", "sxy", "s1", "s2", "sf", "stt"].includes(sf) ? sf : "vm") : s.compressible ? (["mach", "p", "rho", "T", "schlieren", "speed", "vort", "pt"].includes(sf) ? sf : "mach") : !s.flow ? "T" : sf === "T" && s.heat ? "T" : ["speed", "p", "vort", "diss", "u", "v"].includes(sf) ? sf : "speed";
      setTab("results"); fit();
      const d = st.diag;
      let msg = (s.info.stoppedAt != null ? `Stopped at t = ${fU(s.t, "time")}: ${s.info.stoppedAt} steps kept` : `Solved in ${fU(s.info.time, "cputime", 3)}`) + (s.history && s.info.stoppedAt == null ? ` · ${s.info.steps} time steps` : "");
      if (s.chemical) msg = FS.ChemUI.solvedMessage(chemCtx(), s);
      else if (s.magnetic) msg = `Solved in ${fU(s.info.time, "cputime", 3)}${d.torque != null ? ` · torque ${fmtN(d.torque)} N·m` : ""} · magnet flux ${fmtN(s.psiPM * 1e3)} mWb · peak |B| ${fmtN(d.Bmax)} T`;
      else if (s.structural) msg = `Solved in ${fU(s.info.time, "cputime", 3)} · peak von Mises ${fU(d.vmMax, "stress", 3)} · max displacement ${fU(d.dispMax, "length", 3)} · safety factor ${fmtN(d.sfMin)}`;
      else if (s.reacting) msg = `Solved in ${fU(s.info.time, "cputime", 3)} · ${s.info.steps ? s.info.steps + " time steps" : s.info.iterations + " iterations" + (s.info.converged ? " ✓" : "")} · ${s.summaryText(fmtN)}`;
      else if (s.compressible) msg = `Solved in ${fU(s.info.time, "cputime", 3)} · ${s.info.steps ? s.info.steps + " time steps" : s.info.iterations + " iterations" + (s.info.converged ? " ✓" : " (not fully converged)")} · peak Mach ${d.Mmax.toFixed(2)} · mass ${Math.abs(d.massRel) < 5e-3 ? "✓" : "⚠"}`;
      else if (s.heat && !s.chemical) msg += ` · energy balance ${d.energyRel < 1e-2 ? "✓" : "⚠"}`;
      if (st.sk.airfoil && s.flow && !s.compressible) { try { const L = FS.airfoilLoads(s); msg += ` · Cl ${L.Cl.toFixed(3)} · Cd ${L.Cd.toFixed(4)}`; } catch (e) { /* no loads */ } }
      if (s.flow && !s.compressible && !s.structural && !s.magnetic) msg += ` · mass ${Math.abs(d.netOutflow) <= 1e-8 * Math.max(1e-12, d.inflow) + 1e-14 ? "✓" : "⚠"}`;
      toast(msg, false, 3500);
      if (s.warnings && s.warnings.length) setTimeout(() => toast(s.warnings[0], true, 5000), 3600);
    } catch (e) {
      busy(false); solveEnded(false, e.message === "cancelled" ? "Cancelled" : "Solve failed: " + e.message);
      toast(e.message === "cancelled" ? "Cancelled" : "Solve failed: " + e.message, e.message !== "cancelled", 6000);
    }
    current = null;
  }

  // ---------------------------------------------------------- start up
  /* open a sketch as the current document: name = its saved name, or none for an example / new / import */
  function loadSketch(sk, name) {
    st.sk = sk; st.sel = []; st.relSel = []; st.pts = []; st.chainStart = null; st.mesh = null; st.solver = null; st.raster = null; st.lines = null; st.line = null; st.probe = null; st.edgeSel = null; st.edgePick = false;
    st.docName = name || null; exInfo(null);
    autosave(); markClean(); fit(); buildToolbar(); render(); lampSoon();
  }
  /* Save: into the named sketches (fsm.saved). Returns false (with a message) if storage is full. */
  function savedAll() { const v = LS.get("fsm.saved", {}); return v && typeof v === "object" && !Array.isArray(v) ? v : {}; }
  function saveDoc(name) {
    name = String(name || "").trim().slice(0, 80); if (!name) { toast("Enter a name", true); return false; }
    const saved = savedAll(); saved[name] = st.sk.toJSON();
    if (!LS.set("fsm.saved", saved)) { toast("Could not save: the phone's app storage is full. Delete old sketches in the ☰ menu.", true, 6000); return false; }
    st.docName = name; markClean(); toast(`Saved “${name}”`); return true;
  }
  function saveSheet() {
    const saved = savedAll(), names = Object.keys(saved).sort();
    openSheet(`<h2>Save sketch</h2><div class="sub">${st.docName ? `Currently “${st.docName}”. Type a new name to keep a separate copy.` : "Give this sketch a name. It is kept on this phone and opened from the ☰ menu."}</div>
      <div class="row"><div class="field"><label for="svName">Name</label><input id="svName" type="text" maxlength="80" placeholder="e.g. Heat sink v2" value="${(st.docName || "").replace(/"/g, "&quot;")}"></div></div>
      <div class="sub" id="svWarn"></div>
      ${names.length ? `<h3>Saved sketches</h3><div class="list">${names.map((n) => `<button data-svn="${encodeURIComponent(n)}">${n.replace(/</g, "&lt;")}<span class="meta">use name</span></button>`).join("")}</div>` : ""}
      <div class="btnrow"><button class="btn" id="svCancel">Cancel</button><button class="btn primary" id="svOk">Save</button></div>`, (root) => {
      const inp = root.querySelector("#svName"), warn = root.querySelector("#svWarn"), ok = root.querySelector("#svOk");
      const upd = () => { const n = inp.value.trim(), clash = n && n !== st.docName && saved[n]; warn.textContent = clash ? `A sketch called “${n}” exists: saving replaces it.` : ""; ok.textContent = clash ? "Replace" : "Save"; };
      inp.oninput = upd; upd();
      inp.onkeydown = (e) => { if (e.key === "Enter") ok.click(); };
      root.querySelectorAll("[data-svn]").forEach((b) => b.onclick = () => { inp.value = decodeURIComponent(b.dataset.svn); upd(); });
      ok.onclick = () => { if (saveDoc(inp.value)) closeSheet(); };
      root.querySelector("#svCancel").onclick = closeSheet;
      setTimeout(() => { try { inp.focus(); inp.select(); } catch (e) { } }, 60);
    });
  }
  { // top-bar Save: tap saves (asks for a name the first time); hold for Save as…
    const b = $("btnSave"); let holdT = 0, held = false;
    b.addEventListener("pointerdown", () => { held = false; clearTimeout(holdT); holdT = setTimeout(() => { held = true; saveSheet(); }, 550); });
    for (const ev of ["pointerup", "pointerleave", "pointercancel"]) b.addEventListener(ev, () => clearTimeout(holdT));
    b.addEventListener("contextmenu", (e) => { e.preventDefault(); });
    b.addEventListener("click", () => { if (held) { held = false; return; } if (st.docName) saveDoc(st.docName); else saveSheet(); });
  }
  window.addEventListener("resize", () => { const flip = (innerWidth > innerHeight) !== (V.W > V.H); resize(); if (flip) { fit(); drawColorbarIfAny(); } toolbarCues(); });
  function drawColorbarIfAny() { if (st.raster) drawColorbar(); }
  /* Start-up. The last sketch, tab and view come back (resume where the app was left). Two start-ups in a
     row that did not finish (fsm.boot), or a sketch that throws while opening, set the sketch aside
     (fsm.current.bak) and start on a blank one, so the app can always be opened. */
  const boots = +LS.get("fsm.boot", 0) || 0; LS.set("fsm.boot", boots + 1);
  const saved = LS.get("fsm.current", null);
  let sk0 = null, setAside = false;
  if (saved && boots >= 2) { LS.set("fsm.current.bak", saved); setAside = true; }
  else try { if (saved && saved.entities) sk0 = FS.Sketch.fromJSON(saved); } catch (e) { sk0 = null; LS.set("fsm.current.bak", saved); setAside = true; }
  const firstRun = !LS.get("fsm.seenHelp", false);
  st.sk = sk0 || (firstRun ? exDims(FS.EXAMPLES[0].make()) : FS.newSketch(LS.get("fsm.units", null))); setTimeout(lampSoon, 0);
  if (firstRun) st.tab = "solve";            // open on the showcase, one tap from a result
  else if (sk0 && ["sketch", "bc", "mesh", "solve", "results"].includes(SES.tab)) st.tab = SES.tab === "results" ? "solve" : SES.tab;   // results are not kept: re-solve
  if (!sk0) st.docName = null;
  document.querySelectorAll("#tabs button").forEach((b) => b.classList.toggle("on", b.dataset.tab === st.tab));
  try { buildToolbar(); resize(); fit(); render(); }  // toolbar first: it sets the stage height
  catch (e) {     // the restored sketch cannot be drawn: set it aside, start blank
    console.error(e); if (saved) LS.set("fsm.current.bak", saved); setAside = true;
    st.sk = FS.newSketch(LS.get("fsm.units", null)); st.docName = null; st.tab = "sketch"; st.mesh = null; st.solver = null;
    document.querySelectorAll("#tabs button").forEach((b) => b.classList.toggle("on", b.dataset.tab === st.tab));
    buildToolbar(); resize(); fit(); render();
  }
  // the document's saved state: compare with its saved copy, else trust the session's flag
  { const sv = savedAll(); lastJSON = JSON.stringify(st.sk.toJSON());
    if (st.docName && sv[st.docName]) { try { cleanJSON = JSON.stringify(FS.Sketch.fromJSON(sv[st.docName]).toJSON()); } catch (e) { cleanJSON = ""; } }
    else cleanJSON = sk0 && SES.dirty ? "" : lastJSON;
    docUpdate(); }
  if (!firstRun && sk0 && SES.view && [SES.view.cx, SES.view.cy, SES.view.s].every((x) => typeof x === "number" && isFinite(x)) && SES.view.s > 0) { V.cx = SES.view.cx; V.cy = SES.view.cy; V.s = SES.view.s; render(); }
  if (sk0 && SES.tab === "results") setTimeout(() => toast("Results are not kept after the app closes: tap Solve ▶ to compute them again", false, 4500), 600);
  if (setAside) setTimeout(() => toast("The last sketch could not be opened, so a blank one was started. It is kept: ☰ → Recover last sketch", true, 7000), 700);
  setTimeout(() => LS.set("fsm.boot", 0), 2500);     // start-up finished
  // remember everything when the app goes to the background or closes (Android may stop it there)
  const persistNow = () => { try { autosave(); sessionSave(); } catch (e) { } };
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") persistNow(); });
  window.addEventListener("pagehide", persistNow);
  try { const A = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.App; if (A) A.addListener("pause", persistNow); } catch (e) { }
  // keep the canvas buffer equal to the stage whenever the layout changes (toolbar, rotation, insets)
  if (window.ResizeObserver) new ResizeObserver(() => {
    const r = stage.getBoundingClientRect();
    if (Math.abs(r.height - V.H) > 0.5 || Math.abs(r.width - V.W) > 0.5) resize();
  }).observe(stage);
  // home screen (every launch unless chosen in Settings): Simulation, Play Mode, Learning, Teachers
  let helpDue = firstRun;
  const FUN = FS.FunMode ? FS.FunMode({ LS, toast, vibrant: (sk, S, cb) => vibEnter(sk, S, cb),
    engineering: () => { render(); if (helpDue) { helpDue = false; LS.set("fsm.seenHelp", true); setTimeout(helpSheet, 300); } },
    chemistry: () => { render(); chemStartSheet(); },
    toSim: (cb, skj) => teachBridge(cb, skj), chemLab: (lab, title, done) => chemLabBridge(lab, title, done) }) : null;
  if (FUN) FUN.boot(); else if (firstRun) { LS.set("fsm.seenHelp", true); setTimeout(helpSheet, 300); }
  window.__fun = FUN;

  // Android hardware back: close sheet -> stop drawing -> previous tab -> leave the app
  const capApp = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.App;
  /* Teachers: build and solve a model here, then send the result back to the lesson being edited */
  function teachBridge(cb, skj) {
    let bar = $("teachBar"); if (bar) bar.remove();
    // a lesson model to edit here: the user's own sketch is put back afterwards
    let prev = null;
    if (skj) { try { const sk = FS.Sketch.fromJSON(JSON.parse(JSON.stringify(skj))); prev = { j: st.sk.toJSON(), name: st.docName }; loadSketch(sk, null); } catch (e) { prev = null; toast("That lesson model could not be opened here: " + e.message, true, 5000); } }
    bar = document.createElement("div"); bar.id = "teachBar"; document.body.appendChild(bar);
    bar.innerHTML = `<span class="tb-t"><b>For your lesson</b><i id="tbMsg"></i></span><button id="tbUse" class="tb-go">Use this result</button><button id="tbCancel">Cancel</button>`;
    const upd = () => { const t = $("tabs"), r = t && t.getBoundingClientRect(); if (r && r.height) bar.style.top = Math.round(r.bottom + 8) + "px";   // just under the step tabs, so they stay usable
      const ok = !!(st.solver && st.mesh && !current); $("tbUse").disabled = !ok; $("tbMsg").textContent = ok ? "Solved. Use it, or change the model and solve again." : "Open an example or sketch a model, then solve it."; };
    const iv = setInterval(() => { if (!document.body.contains(bar)) { clearInterval(iv); return; } upd(); }, 400); upd();
    const end = (r) => { clearInterval(iv); bar.remove(); window.__teachBridge = null;
      if (prev) { const p0 = prev; prev = null; setTimeout(() => { try { loadSketch(FS.Sketch.fromJSON(p0.j), p0.name); } catch (e) { /* keep the lesson model */ } }, 0); }
      cb(r); };
    $("tbUse").onclick = () => { if (!st.solver) return; end({ fe: st.mesh, s: st.solver, sk: st.sk, field: st.field, title: st.docName || (st.sk.meta && st.sk.meta.title) || "My study" }); };
    $("tbCancel").onclick = () => end(null);
    window.__teachBridge = { cancel: () => end(null) };
    render();
  }
  /* Learning: a chemistry problem's own model in the Chemistry Lab (field) or the molecular lab (mol); a bar leads back */
  function chemLabBridge(lab, title, done) {
    if (lab && lab.mol) { FS.MolUI.openLab({ chart, toast, onClose: done }, lab.mol, title); return; }
    // combustion problems: the reacting-flow example the problem is about (matched by the start of its name)
    const cbX = lab && lab.comb && FS.COMBUSTION && FS.ReactSolver ? FS.COMBUSTION.find((x) => x.name.startsWith(lab.comb)) : null;
    const make = cbX ? () => ({ sk: cbX.make(), name: cbX.name, about: cbX.about, next: "Tap <b>Solve ▶</b> (transient examples: then <b>Play</b>), then compare the reported numbers with the problem." })
      : lab && FS.CHEM_PROBLEM_LABS && FS.CHEM_PROBLEM_LABS[lab.field]; if (!make) { done(); return; }
    let bar = $("teachBar"); if (bar) bar.remove();
    const prev = { j: st.sk.toJSON(), name: st.docName }, X = make();
    snapshot(); loadSketch(exDims(X.sk), null); setTab("solve");
    exInfo(X.name, X.about, X.next || "Tap <b>Solve ▶</b>, then <b>Results</b>: the amounts against time answer the problem.");
    bar = document.createElement("div"); bar.id = "teachBar"; bar.className = "chembar"; document.body.appendChild(bar);
    bar.innerHTML = `<span class="tb-t"><b>Problem: ${String(title || "").replace(/</g, "&lt;")}</b><i>Solve the model, then compare with your answer.</i></span><button id="tbCancel" class="tb-go">Back to the problem</button>`;
    const upd = () => { const t = $("tabs"), r = t && t.getBoundingClientRect(); if (r && r.height) bar.style.top = Math.round(r.bottom + 8) + "px"; };
    upd(); const iv = setInterval(() => { if (!document.body.contains(bar)) { clearInterval(iv); return; } upd(); }, 400);
    const end = () => { clearInterval(iv); bar.remove(); window.__teachBridge = null;
      setTimeout(() => { try { loadSketch(FS.Sketch.fromJSON(prev.j), prev.name); } catch (e) { /* keep the lab model */ } }, 0); done(); };
    $("tbCancel").onclick = end; window.__teachBridge = { cancel: end }; render();
  }
  function onBack() {
    if (VIB.on) { vibExit(); return; }                       // Back always leaves vibrant mode
    if (FS.MolUI && FS.MolUI.back()) return;                 // molecular lab: its sheet, then the lab
    if (window.__fun && window.__fun.back()) return;         // fun mode: scene -> scenes -> start screen
    if (!$("busy").classList.contains("hidden")) { if (current) current.cancel = true; return; }
    if (!$("sheet").classList.contains("hidden")) { closeSheet(); return; }
    if (st.pts.length) { st.pts = []; st.chainStart = null; render(); return; }
    if (st.meshPlace) { st.meshPlace = null; buildToolbar(); render(); return; }
    const order = ["sketch", "bc", "mesh", "solve", "results"], i = order.indexOf(st.tab);
    if (i > 0) { setTab(order[i - 1]); return; }
    if (window.__teachBridge) { window.__teachBridge.cancel(); return; }   // back to the lesson editor
    if (window.__fun && window.__fun.showStart && !window.__skipChecks) { window.__fun.showStart(); return; }   // Simulation -> home screen
    if (capApp) capApp.exitApp();
  }
  if (capApp) capApp.addListener("backButton", onBack);
  window.__app = { chemStartSheet, molOpen, openChemExample, regionSheet, bcSheet, teachBridge, airfoilSheet, dimEditSheet, varsSheet, legalSheet, chart, drawEffMap, changed, saveDoc, saveSheet, timeSheet, onBack, vibEnter, vibExit, fun: () => window.__fun, vibrantSheet, VIB, runChecks, sweepSheet, settingsSheet, customMatSheet, closeSheet, selectionSheet, labelsSheet, renderPicture, plotLabelItems, onSolveProgress, backgroundSheet,  st, V, setTab, doSolve, doMesh, render, fit, loadSketch, addPoint, setMode, applyTheme, edgePlotSheet };
})();

