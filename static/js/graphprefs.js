/* Copyright (c) 2026 Ryan Liu. All rights reserved. Multiphysics Studio Student - proprietary; see LICENSE.md.
   Copying, redistributing or reselling this file or the app is prohibited without written permission. */
/* Graph settings: every graph in the app can be given its own title, axis titles, axis limits and tick step.
   Tap (or click) a graph to open them. Anything left empty is Auto: the axis follows the data, as before.

   Settings are kept per graph (a key) for the session, so a live graph keeps the limits you set while it updates.
   A graph can also have a store (an object saved with a teacher's animation): settings made in the animation
   editor are written there and become that graph's defaults for everyone who plays it.

   p = { title, xl, yl: strings (undefined = Auto); x0, x1, xs, y0, y1, ys: numbers in the units shown on that axis }

   API
     FS.GP.get(key, store)                 merged settings (store defaults, then this session's)
     FS.GP.range(lo, hi, p, "x", q)        [lo, hi] in SI with the user's limits (q = unit quantity or null)
     FS.GP.ticks(lo, hi, p, "x", q, auto)  tick values (SI): the user's step, else auto(lo, hi)
     FS.GP.hit(canvas, rect, key, info)    make a drawn graph tappable; rect in canvas pixels, or null = whole canvas
     FS.GP.open(key, info)                 the settings dialog
   info = { title, xl, yl: the graph's own (Auto) titles, xq, yq: unit quantities, auto: { x0, x1, y0, y1 } (SI),
            store, redraw: () => {} , logx: true when x is logarithmic (its step is in decades) } */
(function () {
  const root = typeof window !== "undefined" ? window : globalThis, FS = root.FS = root.FS || {};
  const U = () => FS.U;
  const session = new Map();
  const NUMK = ["x0", "x1", "xs", "y0", "y1", "ys"], TXTK = ["title", "xl", "yl"];
  const clean = (p) => { const o = {}; for (const k of TXTK) if (typeof p[k] === "string" && p[k].trim() !== "") o[k] = p[k]; for (const k of NUMK) if (p[k] != null && isFinite(+p[k])) o[k] = +p[k]; return o; };
  const toD = (v, q) => (q && U() ? U().toDisp(v, q) : v), frD = (v, q) => (q && U() ? U().fromDisp(v, q) : v);
  const unit = (q) => ((q && U() && U().label(q)) || "").replace(/^\[(.*)\]$/, "$1");
  const fmt = (v) => { if (!isFinite(v)) return ""; const a = Math.abs(v); if (a !== 0 && (a >= 1e6 || a < 1e-4)) return v.toExponential(3).replace(/\.?0+e/, "e"); return String(+v.toPrecision(5)); };

  const GP = FS.GP = {
    key: (s) => String(s || "").replace(/-?\d[\d.,]*(e[-+]?\d+)?/gi, "#").replace(/\s+/g, " ").trim().slice(0, 120),
    get(key, store) {
      const base = store && store.ax && store.ax[key] ? store.ax[key] : store && store.axAll ? store.axAll : {};
      return Object.assign({}, base, session.get(key) || {});
    },
    set(key, p, store, edit) {
      const c = clean(p);
      if (store && edit) { store.ax = store.ax || {}; if (Object.keys(c).length) store.ax[key] = c; else delete store.ax[key]; session.delete(key); }
      else if (Object.keys(c).length) session.set(key, c); else session.delete(key);
      try { window.dispatchEvent(new CustomEvent("fs-graphprefs", { detail: { key } })); } catch (e) { /* old browsers */ }
    },
    clearSession() { session.clear(); },
    // the axis range with the user's limits (each end on its own; the other end stays Auto)
    range(lo, hi, p, ax, q) {
      const a = p[ax + "0"], b = p[ax + "1"];
      if (a != null) lo = frD(a, q); if (b != null) hi = frD(b, q);
      if (!(hi > lo)) { if (a != null && b == null) hi = lo + Math.abs(lo || 1); else if (b != null && a == null) lo = hi - Math.abs(hi || 1); }
      return [lo, hi];
    },
    fixed: (p, ax) => p[ax + "0"] != null || p[ax + "1"] != null,
    // ticks: the user's step (in the units shown) from the first multiple of it inside the range; else Auto
    ticks(lo, hi, p, ax, q, auto) {
      const s = p[ax + "s"];
      if (s > 0) { const a = Math.min(toD(lo, q), toD(hi, q)), b = Math.max(toD(lo, q), toD(hi, q)), n = (b - a) / s;
        if (n <= 200) { const out = []; for (let v = Math.ceil(a / s - 1e-9) * s; v <= b + s * 1e-9; v += s) out.push(frD(+v.toPrecision(12), q)); if (out.length) return out; } }
      return auto ? auto(lo, hi) : [];
    },
    // tappable graphs: canvas._gp = [{ x, y, w, h, key, info, t }] in canvas pixels; the newest frame's entries win
    hit(cv, rect, key, info) {
      if (!cv || !cv.getContext) return;
      const r = rect || { x: 0, y: 0, w: cv.width, h: cv.height }, now = performance.now();
      cv._gp = (cv._gp || []).filter((e) => e.key !== key && now - e.t < 1500);
      cv._gp.push(Object.assign({ key, info, t: now }, r));
      if (!cv.hasAttribute("data-graph")) { cv.setAttribute("data-graph", "1"); if (!cv.title) cv.title = "Tap the graph to set its titles, limits and steps";
        if (!rect && !cv.hasAttribute("tabindex")) { cv.tabIndex = 0; cv.setAttribute("role", "button"); cv.setAttribute("aria-label", (cv.getAttribute("aria-label") || "Graph") + ": press Enter for its titles, limits and steps"); } }
    },
    // a rect drawn under the canvas's current transform (x, y, w, h in drawing units) -> canvas pixels
    rectOf(g, x, y, w, h) {
      const m = g.getTransform(), P = [[x, y], [x + w, y], [x, y + h], [x + w, y + h]].map(([a, b]) => [m.a * a + m.c * b + m.e, m.b * a + m.d * b + m.f]);
      const xs = P.map((q) => q[0]), ys = P.map((q) => q[1]);
      return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
    },
    find(cv, cx, cy) {
      const L = cv && cv._gp; if (!L || !L.length) return null;
      const r = cv.getBoundingClientRect(); if (!r.width || !r.height) return null;
      const px = (cx - r.left) * cv.width / r.width, py = (cy - r.top) * cv.height / r.height, newest = Math.max(...L.map((e) => e.t));
      const hits = L.filter((e) => newest - e.t < 1500 && px >= e.x && px <= e.x + e.w && py >= e.y && py <= e.y + e.h);
      return hits.length ? hits.sort((a, b) => a.w * a.h - b.w * b.h)[0] : null;   // the smallest (an inset graph over a big one)
    },
    open(key, info) { dialog(key, info || {}); },
    isOpen: () => !!document.getElementById("gpModal"),
    edit: false   // set by the animation editor while it draws: settings go into the animation (store)
  };

  // ------------------------------------------------------------------ the settings dialog
  function css() {
    if (document.getElementById("gpCss")) return;
    const s = document.createElement("style"); s.id = "gpCss";
    s.textContent = `.gp-back{position:fixed;inset:0;z-index:100000;background:rgba(6,10,18,.55);display:flex;align-items:center;justify-content:center;padding:16px}
.gp-card{background:#fff;color:#1c2733;border-radius:14px;box-shadow:0 12px 40px rgba(0,0,0,.35);width:min(520px,100%);max-height:calc(100% - 24px);overflow:auto;padding:16px 16px;font:15px system-ui}
.gp-card h3{margin:0 0 4px;font-size:18px}.gp-card .gp-sub{color:#5d6b7a;font-size:13px;margin:0 0 8px}
.gp-card label{display:block;font-size:13px;color:#46525e;margin:8px 0 4px}
.gp-card input{width:100%;box-sizing:border-box;font:16px system-ui;padding:8px 8px;border:1px solid #c5cfd9;border-radius:9px;min-height:44px;background:#fff;color:#1c2733}
.gp-card input:focus{outline:2px solid #1e88e5;border-color:#1e88e5}
.gp-grid{display:grid;grid-template-columns:auto 1fr 1fr 1fr;gap:8px 8px;align-items:center;margin-top:8px}
.gp-grid .gp-h{font-size:12px;color:#5d6b7a;font-weight:600}.gp-grid .gp-ax{font-weight:600;font-size:14px;padding-right:4px}
.gp-err{color:#c62828;font-size:13px;min-height:18px;margin-top:8px}
.gp-btns{display:flex;gap:8px;flex-wrap:wrap;margin-top:8px}.gp-btns button{flex:1 1 auto;min-height:46px;border-radius:10px;border:1px solid #c5cfd9;background:#f4f7fa;color:#1c2733;font:600 15px system-ui;padding:0 16px;cursor:pointer}
.gp-btns button.gp-pri{background:#1e88e5;border-color:#1e88e5;color:#fff}`;
    document.head.appendChild(s);
  }
  function dialog(key, info) {
    css(); const old = document.getElementById("gpModal"); if (old) old.remove();
    const p = GP.get(key, info.store), A = info.auto || {}, esc = (s) => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
    const ux = unit(info.xq), uy = unit(info.yq), xlog = !!info.logx;
    const ph = (v, q, log) => isFinite(v) ? "Auto (" + fmt(log ? v : toD(v, q)) + ")" : "Auto";
    const val = (k) => p[k] != null ? fmt(p[k]) : "";
    const box = document.createElement("div"); box.id = "gpModal"; box.className = "gp-back";
    box.innerHTML = `<div class="gp-card" role="dialog" aria-modal="true" aria-label="Graph settings">
      <h3>Graph settings</h3><p class="gp-sub">Leave a box empty for Auto: it follows the data.${info.store && (info.edit != null ? info.edit : GP.edit) ? " Saved with this animation: students see these axes." : ""}</p>
      <label for="gpT">Title</label><input id="gpT" type="text" value="${esc(p.title)}" placeholder="${esc(info.title ? "Auto: " + info.title : "Auto (no title)")}">
      <label for="gpXl">X-axis title${ux ? " (unit " + esc(ux) + " is added)" : ""}</label><input id="gpXl" type="text" value="${esc(p.xl)}" placeholder="${esc(info.xl ? "Auto: " + info.xl : "Auto (none)")}">
      <label for="gpYl">Y-axis title${uy ? " (unit " + esc(uy) + " is added)" : ""}</label><input id="gpYl" type="text" value="${esc(p.yl)}" placeholder="${esc(info.yl ? "Auto: " + info.yl : "Auto (none)")}">
      <div class="gp-grid" role="group" aria-label="Axis limits and steps">
        <span></span><span class="gp-h">Min</span><span class="gp-h">Max</span><span class="gp-h">Step${xlog ? " (x: decades)" : ""}</span>
        <span class="gp-ax">X${ux ? " [" + esc(ux) + "]" : ""}</span>
        <input id="gpX0" inputmode="decimal" aria-label="X minimum" value="${val("x0")}" placeholder="${ph(A.x0, info.xq, xlog)}">
        <input id="gpX1" inputmode="decimal" aria-label="X maximum" value="${val("x1")}" placeholder="${ph(A.x1, info.xq, xlog)}">
        <input id="gpXs" inputmode="decimal" aria-label="X step" value="${val("xs")}" placeholder="Auto">
        <span class="gp-ax">Y${uy ? " [" + esc(uy) + "]" : ""}</span>
        <input id="gpY0" inputmode="decimal" aria-label="Y minimum" value="${val("y0")}" placeholder="${ph(A.y0, info.yq)}">
        <input id="gpY1" inputmode="decimal" aria-label="Y maximum" value="${val("y1")}" placeholder="${ph(A.y1, info.yq)}">
        <input id="gpYs" inputmode="decimal" aria-label="Y step" value="${val("ys")}" placeholder="Auto">
      </div>
      <div class="gp-err" id="gpErr" role="alert"></div>
      <div class="gp-btns"><button id="gpReset">All Auto</button><button id="gpCancel">Cancel</button><button id="gpOk" class="gp-pri">Apply</button></div></div>`;
    document.body.appendChild(box);
    const $ = (id) => box.querySelector("#" + id), close = () => { box.remove(); document.removeEventListener("keydown", onKey, true); };
    const onKey = (e) => { if (e.key === "Escape") { e.stopPropagation(); close(); } else if (e.key === "Enter" && e.target.tagName === "INPUT") { e.preventDefault(); apply(); } };
    document.addEventListener("keydown", onKey, true);
    box.addEventListener("click", (e) => { if (e.target === box) close(); });
    const num = (id, name) => { const s = $(id).value.trim().replace(",", "."); if (s === "") return null; const v = Number(s); if (!isFinite(v)) throw new Error(name + " must be a number"); return v; };
    function apply() {
      const err = $("gpErr");
      try {
        const q = { title: $("gpT").value, xl: $("gpXl").value, yl: $("gpYl").value,
          x0: num("gpX0", "X min"), x1: num("gpX1", "X max"), xs: num("gpXs", "X step"), y0: num("gpY0", "Y min"), y1: num("gpY1", "Y max"), ys: num("gpYs", "Y step") };
        for (const a of ["x", "y"]) {
          const A0 = q[a + "0"], A1 = q[a + "1"], S = q[a + "s"], N = a.toUpperCase();
          if (A0 != null && A1 != null && !(A1 > A0)) throw new Error(`${N} max must be larger than ${N} min`);
          if (a === "x" && xlog && ((A0 != null && A0 <= 0) || (A1 != null && A1 <= 0))) throw new Error("X is logarithmic: its limits must be above zero");
          if (S != null) { if (!(S > 0)) throw new Error(`${N} step must be above zero`);
            const lo = A0 != null ? A0 : (a === "x" && xlog ? Math.log10(A.x0) : toD(A[a + "0"], a === "x" ? info.xq : info.yq)), hi = A1 != null ? A1 : (a === "x" && xlog ? Math.log10(A.x1) : toD(A[a + "1"], a === "x" ? info.xq : info.yq));
            if (isFinite(lo) && isFinite(hi) && Math.abs(hi - lo) / S > 200) throw new Error(`${N} step gives more than 200 ticks: make it larger`); }
        }
        GP.set(key, q, info.store, (info.edit != null ? info.edit : GP.edit) && !!info.store); close(); if (info.redraw) info.redraw();
      } catch (e) { err.textContent = e.message; }
    }
    $("gpOk").onclick = apply; $("gpCancel").onclick = close;
    $("gpReset").onclick = () => { GP.set(key, {}, info.store, (info.edit != null ? info.edit : GP.edit) && !!info.store); close(); if (info.redraw) info.redraw(); };
    setTimeout(() => { try { $("gpT").focus({ preventScroll: true }); } catch (e) { /* */ } }, 30);
  }

  // ------------------------------------------------------------------ tap a graph to open its settings
  // a tap: pointer down and up on the same graph, moved less than 10 px, within 0.7 s (drags and pinches never open it)
  if (typeof module !== "undefined" && module.exports) module.exports = GP;
  if (typeof document === "undefined") return;   // (Node tests load the numerical core only)
  let down = null;
  document.addEventListener("pointerdown", (e) => { const h = GP.find(e.target, e.clientX, e.clientY); down = h ? { h, x: e.clientX, y: e.clientY, t: Date.now(), cv: e.target, id: e.pointerId } : null; }, true);
  document.addEventListener("pointerup", (e) => {
    const d = down; down = null; if (!d || e.target !== d.cv || e.pointerId !== d.id) return;
    if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 10 || Date.now() - d.t > 700) return;
    const h = GP.find(d.cv, e.clientX, e.clientY); if (!h || h.key !== d.h.key) return;
    e.stopPropagation(); e.preventDefault();
    // the click the browser sends after the tap lands where the finger was: on the canvas, or on the dialog that
    // has just opened under the finger (its Cancel button closed it at once): swallow it there, whatever it hits
    const tx = e.clientX, ty = e.clientY, swallow = (ev) => { if (Math.hypot(ev.clientX - tx, ev.clientY - ty) < 24) { ev.stopPropagation(); ev.preventDefault(); document.removeEventListener("click", swallow, true); } };
    document.addEventListener("click", swallow, true); setTimeout(() => document.removeEventListener("click", swallow, true), 400);
    GP.open(h.key, h.info);
  }, true);
  document.addEventListener("pointercancel", () => { down = null; }, true);
  // keyboard: Enter or Space on a focused graph canvas
  document.addEventListener("keydown", (e) => { const cv = e.target; if ((e.key !== "Enter" && e.key !== " ") || !cv || cv.tagName !== "CANVAS" || !cv._gp || !cv._gp.length || GP.isOpen()) return;
    e.preventDefault(); const h = cv._gp.slice().sort((a, b) => b.t - a.t)[0]; GP.open(h.key, h.info); });
  // a small mark so people can tell a graph can be set: drawn by the graphs that fill a canvas
  GP.mark = (g, x, y, col) => { g.save(); g.font = "13px system-ui"; g.textAlign = "right"; g.textBaseline = "top"; g.fillStyle = col || "#90a0b0"; g.fillText("⚙", x, y); g.restore(); };
})();
