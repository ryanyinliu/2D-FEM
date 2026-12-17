/* fun.js - "fun mode": simple multiphysics scenes for making visuals, not for validating designs.
   No mesh and no solve: flow & heat scenes run in super vibrant mode (vibrant.js); structures, magnets and
   supersonic flow run live (funsims.js). A start screen asks every launch: Engineering studies or Fun mode. */
var FS = (typeof FS !== "undefined") ? FS : {};
(function (FS) {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
  const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
  const lutOf = (name) => {
    const c = FS.VIBRANT_MAPS[name] || FS.VIBRANT_MAPS.fireice, L = new Uint8ClampedArray(256 * 3);
    for (let i = 0; i < 256; i++) { const t = i / 255 * (c.length - 1), k = Math.min(c.length - 2, Math.floor(t)), f = t - k; for (let j = 0; j < 3; j++) L[3 * i + j] = c[k][j] + f * (c[k + 1][j] - c[k][j]); }
    return L;
  };
  // one-sided maps (low = dark) for magnitudes; the diverging fire & ice map is kept for temperature in vibrant mode
  FS.VIBRANT_MAPS.steel = FS.VIBRANT_MAPS.steel || [[8, 10, 22], [24, 40, 90], [0, 140, 200], [80, 230, 200], [255, 230, 90], [255, 90, 40], [255, 245, 235]];
  FS.VIBRANT_MAPS.schlieren = FS.VIBRANT_MAPS.schlieren || [[250, 244, 226], [196, 186, 160], [120, 108, 88], [40, 34, 28], [8, 6, 6]];

  /* ======================================================== flow & heat scenes (sketches for vibrant mode) */
  // built in flow coordinates (s along the flow, t across, both in metres) and turned so the flow runs along the
  // long side of the screen: upward on a phone held upright, to the right on a landscape screen
  function builder(aspect) {
    const up = aspect > 1, sk = FS.newSketch({ system: "mm", over: {} });
    const P = (s, t) => up ? [t, s] : [s, t];
    const L = (a, b) => sk.add(new FS.Line(P(a[0], a[1]), P(b[0], b[1])));
    const C = (s, t, r) => sk.add(new FS.Circle(P(s, t), r));
    const poly = (pts) => pts.map((p, i) => L(p, pts[(i + 1) % pts.length]));
    const hot = (e, dT) => { (Array.isArray(e) ? e : [e]).forEach((x) => { x.bc.heat = "temperature"; x.bc.heatVal = [293.15 + dT, 0]; }); return e; };
    const inlet = (e, v) => { e.bc.flow = "inlet"; e.bc.flowVal = [v || 0.05, 1]; return e; };
    const outlet = (e) => { e.bc.flow = "outlet"; e.bc.flowVal = [0, 0]; return e; };
    return { sk, L, C, poly, hot, inlet, outlet, long: Math.max(aspect, 1 / aspect) };
  }
  // a rectangular tunnel 0.1 m wide, as long as the screen allows; returns its four sides
  function tunnel(B, opt) {
    const w = 0.1, len = clamp(w * B.long, 0.14, 0.28);
    const sides = [B.L([0, 0], [len, 0]), B.L([len, 0], [len, w]), B.L([len, w], [0, w]), B.L([0, w], [0, 0])];
    if (!opt || opt.flow !== false) { B.inlet(sides[3]); B.outlet(sides[1]); }
    return { w, len, sides };
  }
  const FLOW_SCENES = [
    { id: "cyl", name: "Vortex street", sub: "Wind past a cylinder sheds swirling vortices", S: { field: "vort", particles: "tracers", cmap: "fireice", gravity: false },
      make(a) { const B = builder(a), T = tunnel(B); B.C(0.25 * T.w * 1.2, T.w / 2 + 0.002, 0.009); return B.sk; } },
    { id: "pair", name: "Twin cylinders", sub: "Two wakes interacting", S: { field: "speed", particles: "tracers", cmap: "aurora", gravity: false },
      make(a) { const B = builder(a), T = tunnel(B); B.C(0.035, T.w * 0.33, 0.008); B.C(0.035, T.w * 0.67, 0.008); return B.sk; } },
    { id: "wing", name: "Wing", sub: "Air over a tilted wing: speed and swirl", S: { field: "speed", particles: "tracers", cmap: "aurora", gravity: false },
      make(a) { const B = builder(a), T = tunnel(B), c = 0.045, s0 = 0.04, t0 = T.w * 0.55, al = -12 * Math.PI / 180, pts = [];
        for (let k = 0; k <= 24; k++) { const x = (1 - Math.cos(Math.PI * k / 24)) / 2, y = 0.6 * 0.12 * (0.2969 * Math.sqrt(x) - 0.126 * x - 0.3516 * x * x + 0.2843 * x ** 3 - 0.1036 * x ** 4); pts.push([x, y]); }
        const up = pts.slice(), lo = pts.slice(1, -1).reverse().map(([x, y]) => [x, -y]), all = up.concat(lo).map(([x, y]) => [s0 + c * (x * Math.cos(al) - y * Math.sin(al)), t0 + c * (x * Math.sin(al) + y * Math.cos(al))]);
        B.poly(all); return B.sk; } },
    { id: "step", name: "Backward step", sub: "Flow separates over a step and swirls behind it", S: { field: "vort", particles: "smoke", cmap: "fireice", gravity: false },
      make(a) { const B = builder(a), w = 0.1, len = clamp(w * B.long, 0.14, 0.28), h = 0.04, xs = 0.04;
        B.inlet(B.L([0, w], [0, h])); B.L([0, h], [xs, h]); B.L([xs, h], [xs, 0]); B.L([xs, 0], [len, 0]); B.outlet(B.L([len, 0], [len, w])); B.L([len, w], [0, w]); return B.sk; } },
    { id: "sink", name: "Cooling fins", sub: "Cool air flowing through a hot heat sink", S: { field: "T", particles: "tracers", cmap: "fireice", gravity: false },
      make(a) { const B = builder(a), T = tunnel(B); B.hot(B.C(0.03, T.w / 2, 0.006), 25);
        for (let i = 0; i < 4; i++) { const t = T.w * (0.2 + 0.2 * i); B.hot(B.poly([[0.07, t - 0.004], [0.11, t - 0.004], [0.11, t + 0.004], [0.07, t + 0.004]]), 50); } return B.sk; } },
    { id: "plume", name: "Candle plume", sub: "Hot air rises from a flame and curls", S: { field: "T", particles: "smoke", cmap: "lava", gravity: true, inflow: true },
      make(a) { const B = builder(Math.max(a, 1.01)), w = 0.1, len = clamp(w * B.long, 0.14, 0.28), T = tunnel(B, { flow: false });
        B.outlet(T.sides[1]); B.hot(B.C(0.03, w / 2, 0.006), 120); return B.sk; } },
    { id: "lava", name: "Lava lamp", sub: "Hot floor, cold lid: warm blobs rise and sink", S: { field: "T", particles: "tracers", cmap: "lava", gravity: true },
      make(a) { const B = builder(Math.max(a, 1.01)), T = tunnel(B, { flow: false }); B.hot(T.sides[3], 40); B.hot(T.sides[1], -20); B.hot(B.C(0.025, 0.05, 0.007), 60); return B.sk; } },
    { id: "jet", name: "Jet in a tank", sub: "A narrow jet bursts into still water", S: { field: "speed", particles: "smoke", cmap: "aurora", gravity: false },
      make(a) { const B = builder(Math.max(a, 1.01)), w = 0.1, len = clamp(w * B.long, 0.14, 0.28), g = 0.008;
        B.L([0, 0], [0, w / 2 - g]); B.inlet(B.L([0, w / 2 - g], [0, w / 2 + g]), 0.12); B.L([0, w / 2 + g], [0, w]);
        B.L([0, w], [len, w]); B.outlet(B.L([len, w], [len, 0])); B.L([len, 0], [0, 0]); return B.sk; } },
  ];

  /* ======================================================== structures */
  const inRing = (i, j, cx, cy, r0, r1) => { const d = Math.hypot(i + 0.5 - cx, j + 0.5 - cy); return d >= r0 && d <= r1; };
  const STRUCT_SCENES = [
    { id: "beam", name: "Diving board", sub: "A cantilever: pull the tip and watch the root glow", shape: () => ({ w: 34, h: 4, solid: () => true, fixed: (i) => i === 0, gravity: 0.08 }) },
    { id: "bridge", name: "Truss bridge", sub: "Push on the deck: forces find their way to the supports", shape: () => ({ w: 48, h: 12, gravity: 0.08,
      solid: (i, j) => j < 2 || j >= 10 || i < 2 || i >= 46 || Math.abs(((i - 2) % 11) - j * 11 / 10) < 1.2 || Math.abs(((i - 2) % 11) - (10 - j) * 11 / 10) < 1.2,
      fixed: (i, j) => j === 0 && (i <= 1 || i >= 47) }) },
    { id: "arch", name: "Stone arch", sub: "An arch carries load in compression", shape: () => ({ w: 40, h: 22, gravity: 0.1, solid: (i, j) => j + 0.5 >= 2 && inRing(i, j, 20, 2, 14, 19.5), fixed: (i, j) => j <= 2 }) },
    { id: "hook", name: "Crane hook", sub: "Hang from the hook: bending in a curved bar", shape: () => ({ w: 26, h: 34, gravity: 0.06,
      solid: (i, j) => (i >= 10 && i < 15 && j >= 16) || (j < 18 && inRing(i, j, 12.5, 11, 6, 11) && !(i > 13 && j > 10)), fixed: (i, j) => j >= 34 }) },
    { id: "tower", name: "Tall tower", sub: "Push the top sideways: a tower in the wind", shape: () => ({ w: 6, h: 44, gravity: 0.05, solid: (i, j) => i >= (j > 30 ? 1 : 0) && i < (j > 30 ? 5 : 6), fixed: (i, j) => j === 0 }) },
    { id: "jelly", name: "Jelly block", sub: "Soft and wobbly: throw it on the floor", shape: () => ({ w: 16, h: 16, soft: true, floor: true, gravity: 0.25, solid: () => true, fixed: () => false }) },
  ];

  /* ======================================================== magnets (grid units; NX x NY chosen from the screen) */
  const MAG_SCENES = [
    { id: "bar", name: "Bar magnet", sub: "The classic field lines from N to S", make: (M, w, h) => { M.add({ type: "magnet", x: w / 2, y: h / 2, w: w * 0.3, h: w * 0.1, ang: 0, rot: 0 }); } },
    { id: "attract", name: "Opposites attract", sub: "N facing S: the field lines join up", make: (M, w, h) => { const s = w * 0.22; M.add({ type: "magnet", x: w / 2 - s * 0.75, y: h / 2, w: s, h: s * 0.35, ang: 0, rot: 0 }); M.add({ type: "magnet", x: w / 2 + s * 0.75, y: h / 2, w: s, h: s * 0.35, ang: 0, rot: 0 }); } },
    { id: "repel", name: "Like poles repel", sub: "N facing N: the fields push apart", make: (M, w, h) => { const s = w * 0.22; M.add({ type: "magnet", x: w / 2 - s * 0.75, y: h / 2, w: s, h: s * 0.35, ang: 0, rot: 0 }); M.add({ type: "magnet", x: w / 2 + s * 0.75, y: h / 2, w: s, h: s * 0.35, ang: Math.PI, rot: 0 }); } },
    { id: "horse", name: "Horseshoe", sub: "Steel guides the flux across a gap", make: (M, w, h) => { const s = Math.min(w, h) * 0.32, t = s * 0.22;
      M.add({ type: "steel", x: w / 2, y: h / 2 + s / 2, w: s + t, h: t, rot: 0 }); M.add({ type: "steel", x: w / 2 - s / 2, y: h / 2, w: t, h: s, rot: 0 }); M.add({ type: "magnet", x: w / 2 + s / 2, y: h / 2 + s * 0.12, w: t, h: s * 0.55, ang: -Math.PI / 2, rot: 0 }); M.add({ type: "steel", x: w / 2 + s / 2, y: h / 2 - s * 0.32, w: t, h: s * 0.2, rot: 0 }); } },
    { id: "electro", name: "Electromagnet", sub: "Current in a coil magnetizes a steel core", make: (M, w, h) => { const s = Math.min(w, h) * 0.4;
      M.add({ type: "steel", x: w / 2, y: h / 2, w: s * 0.25, h: s, rot: 0 }); for (let k = -2; k <= 2; k++) { M.add({ type: "coil", x: w / 2 - s * 0.22, y: h / 2 + k * s * 0.16, r: s * 0.06, I: 1 }); M.add({ type: "coil", x: w / 2 + s * 0.22, y: h / 2 + k * s * 0.16, r: s * 0.06, I: -1 }); } } },
    { id: "rotor", name: "Motor rotor", sub: "Eight magnets around a steel core", make: (M, w, h) => { const R = Math.min(w, h) * 0.26; M.add({ type: "steel", x: w / 2, y: h / 2, w: R * 1.1, h: R * 1.1, rot: Math.PI / 8 });
      for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4; M.add({ type: "magnet", x: w / 2 + R * Math.cos(a), y: h / 2 + R * Math.sin(a), w: R * 0.22, h: R * 0.55, rot: a, ang: a + (k % 2 ? Math.PI : 0) }); } } },
  ];

  /* ======================================================== supersonic (flow +x in grid units) */
  const wedge = (L, deg) => { const t = Math.tan(deg * Math.PI / 180) * L; return [[0, 0], [L, t], [L, -t]]; };
  const GAS_SCENES = [
    { id: "wedge", name: "Wedge", sub: "Two straight oblique shocks", mach: 3, make: (G, w, h) => { G.addBody({ x: w * 0.25, y: h / 2, pts: wedge(w * 0.3, 14) }); } },
    { id: "capsule", name: "Space capsule", sub: "A curved bow shock stands off a blunt nose", mach: 5, make: (G, w, h) => { const r = h * 0.17, pts = [];
      for (let k = 0; k <= 16; k++) { const a = Math.PI / 2 + Math.PI * k / 16; pts.push([r * 0.55 * (1 + Math.cos(a)), r * Math.sin(a)]); } pts.push([r * 1.6, -r * 0.45], [r * 1.6, r * 0.45]); G.addBody({ x: w * 0.3, y: h / 2, pts }); } },
    { id: "bullet", name: "Bullet", sub: "Nose shock, expansion and a tail shock", mach: 2.5, make: (G, w, h) => { const L = w * 0.32, R = h * 0.09, pts = [];
      for (let k = 0; k <= 12; k++) { const x = L * 0.55 * k / 12; pts.push([x, R * Math.sqrt(x / (L * 0.55))]); } pts.push([L, R], [L, -R]); for (let k = 12; k >= 1; k--) { const x = L * 0.55 * k / 12; pts.push([x, -R * Math.sqrt(x / (L * 0.55))]); } G.addBody({ x: w * 0.2, y: h / 2, pts }); } },
    { id: "diamond", name: "Diamond wing", sub: "Shocks at the nose, fans at the shoulders", mach: 2.2, make: (G, w, h) => { const L = w * 0.3, t = L * 0.1; G.addBody({ x: w * 0.3, y: h / 2, pts: [[0, 0], [L / 2, t], [L, 0], [L / 2, -t]] }); } },
    { id: "ramp", name: "Ramp", sub: "Flow over a compression ramp on the floor", mach: 3, floor: true, make: (G, w, h) => { G.floor = true; const L = w * 0.4, t = Math.tan(20 * Math.PI / 180) * L * 0.5; G.addBody({ x: w * 0.35, y: 0, pts: [[0, -1], [L * 0.5, t], [L * 2, t], [L * 2, -1]] }); } },
    { id: "pair", name: "Two bodies", sub: "Shock waves reflecting between two wedges", mach: 2.8, make: (G, w, h) => { G.addBody({ x: w * 0.2, y: h * 0.68, pts: wedge(w * 0.22, 12) }); G.addBody({ x: w * 0.42, y: h * 0.3, pts: wedge(w * 0.22, 12) }); } },
  ];

  /* ======================================================== the mode itself */
  const CATS = [["flow", "Flow & heat"], ["struct", "Structures"], ["mag", "Magnets"], ["gas", "Supersonic"]];
  const SCENES = { flow: FLOW_SCENES, struct: STRUCT_SCENES, mag: MAG_SCENES, gas: GAS_SCENES };
  const ICON = { flow: "〰", struct: "▤", mag: "⫶", gas: "➤" };

  function FunMode(H) {
    const F = { on: false, cat: "flow", play: null, raf: 0, draw: null };
    const LS = H.LS;
    const root = el("div", "fun hidden"); root.id = "fun"; document.body.appendChild(root);
    const start = el("div", "funstart hidden"); start.id = "funstart"; document.body.appendChild(start);

    // a short message on the fun screens (the app's own toasts sit underneath them)
    function note(msg) { const h = $("funHint"); if (!h) return; h.textContent = msg; h.classList.remove("gone"); clearTimeout(F.noteT); F.noteT = setTimeout(() => h.classList.add("gone"), 2600); }
    /* ---------- start screen */
    function showStart() {
      start.innerHTML = `<div class="fs-card">
        <div class="fs-logo">FluidSim <span>2D</span></div>
        <div class="fs-sub">Multiphysics simulation · fluid flow · heat · structures · electromagnetics · supersonic</div>
        <button class="fs-big fse" id="fsEng"><b>Engineering studies</b><i>Sketch, mesh and solve: validated finite-element results for your designs</i></button>
        <button class="fs-big fsf" id="fsFun"><b>Fun mode</b><i>Ready scenes and live visuals: play with flow, heat, structures, magnets and shock waves</i></button>
        <label class="fs-remember"><input type="checkbox" id="fsRem"> Remember my choice (change it in Settings)</label></div>`;
      start.classList.remove("hidden");
      const pick = (m) => { if ($("fsRem").checked) LS.set("fsm.startMode", m); start.classList.add("hidden"); if (m === "fun") openHub(); else H.engineering(); };
      $("fsEng").onclick = () => pick("eng"); $("fsFun").onclick = () => pick("fun");
    }
    F.boot = () => { const m = LS.get("fsm.startMode", window.__skipChecks ? "eng" : "ask");   // automated tests skip the chooser
      if (m === "fun") openHub(); else if (m === "eng") H.engineering(); else showStart(); };
    F.showStart = showStart;

    /* ---------- hub: categories and scene cards */
    function openHub() {
      stopPlay(); F.on = true; root.classList.remove("hidden");
      root.innerHTML = `<div class="fun-hub"><header class="fun-top"><div class="fun-title">Fun mode</div><button class="fun-pill" id="funEng">Engineering studies ›</button></header>
        <div class="fun-tabs">${CATS.map(([k, l]) => `<button data-cat="${k}" class="${F.cat === k ? "on" : ""}">${l}</button>`).join("")}</div>
        <div class="fun-note">${{ flow: "Real-time flow and heat. Touch the flow to heat, cool, push or stir it.", struct: "Elastic structures: drag them with your finger. Colour shows how hard the material is working.", mag: "Magnets, coils and steel: drag them around and watch the field lines follow.", gas: "Supersonic wind tunnel: drag the body and change the Mach number to move the shock waves." }[F.cat]}</div>
        <div class="fun-grid" id="funGrid"></div></div>`;
      $("funEng").onclick = () => { closeAll(); H.engineering(); };
      root.querySelectorAll("[data-cat]").forEach((b) => b.onclick = () => { F.cat = b.dataset.cat; openHub(); });
      const g = $("funGrid"), list = SCENES[F.cat];
      if (F.cat === "flow") { const c = el("button", "fun-card draw", `<div class="fc-art">✎</div><b>Draw your own</b><i>Tank, obstacles and simple conditions: inlet, outlet, wall, hot, cold</i>`); c.onclick = openDraw; g.appendChild(c); }
      list.forEach((s, i) => { const c = el("button", "fun-card c" + (i % 6), `<div class="fc-art">${ICON[F.cat]}</div><b>${s.name}</b><i>${s.sub}</i>`); c.onclick = () => playScene(F.cat, s); g.appendChild(c); });
    }
    function closeAll() { stopPlay(); F.on = false; root.classList.add("hidden"); root.innerHTML = ""; }
    F.openHub = openHub; F.close = closeAll;

    /* ---------- playing a scene */
    function playScene(cat, s) {
      if (cat === "flow") return playFlow(s.make(innerHeight / Math.max(1, innerWidth)), s.S);
      const P = { struct: StructPlay, mag: MagPlay, gas: GasPlay }[cat];
      openPlay(new P(s));
    }
    function playFlow(sk, S) {
      root.classList.add("hidden");
      H.vibrant(sk, Object.assign({ particles: "tracers", inflow: true, inlet: 1 }, S), () => { if (F.on) root.classList.remove("hidden"); });
    }
    function openPlay(mod) {
      stopPlay();
      root.innerHTML = `<div class="fun-play"><canvas id="funcv"></canvas><button class="fun-back" id="funBack" aria-label="Back to scenes">‹ Scenes</button>
        <div class="fun-hint" id="funHint">${mod.hint}</div><div class="fun-ctl" id="funCtl"></div></div>`;
      const cv = $("funcv"); F.play = mod; F.cv = cv; F.ctx = cv.getContext("2d");
      $("funBack").onclick = openHub;
      setTimeout(() => { const h = $("funHint"); if (h) h.classList.add("gone"); }, 3200);
      resize(); mod.init(F.W, F.H); buildCtl();
      const pt = (ev) => { const r = cv.getBoundingClientRect(); return [ev.clientX - r.left, ev.clientY - r.top]; };
      cv.onpointerdown = (ev) => { cv.setPointerCapture(ev.pointerId); F.pid = ev.pointerId; mod.down(...pt(ev)); };
      cv.onpointermove = (ev) => { if (ev.pointerId === F.pid) mod.move(...pt(ev)); };
      cv.onpointerup = cv.onpointercancel = (ev) => { if (ev.pointerId === F.pid) { F.pid = null; mod.up(); } };
      let last = performance.now();
      const frame = (now) => { if (F.play !== mod) return; const dt = Math.min(0.05, (now - last) / 1000); last = now; if (!F.paused) mod.step(dt); mod.draw(F.ctx, F.W, F.H, F.dpr); F.raf = requestAnimationFrame(frame); };
      F.paused = false; F.raf = requestAnimationFrame(frame);
    }
    function buildCtl() {
      const mod = F.play, c = $("funCtl"); if (!mod || !c) return;
      c.innerHTML = mod.controls().map((r) => r.type === "chips" ? `<div class="fun-row">${r.label ? `<span class="fl">${r.label}</span>` : ""}${r.items.map(([v, l]) => `<button class="fun-chip ${r.value === v ? "on" : ""}" data-k="${r.key}" data-v="${v}">${l}</button>`).join("")}</div>`
        : r.type === "slider" ? `<div class="fun-row"><span class="fl">${r.label}</span><input type="range" data-k="${r.key}" min="${r.min}" max="${r.max}" step="${r.step}" value="${r.value}"><span class="fv" id="fv_${r.key}">${r.fmt(r.value)}</span></div>`
        : `<div class="fun-row">${r.items.map(([k, l]) => `<button class="fun-chip act" data-a="${k}">${l}</button>`).join("")}<button class="fun-chip act" data-a="_pause">${F.paused ? "Resume" : "Pause"}</button></div>`).join("");
      c.querySelectorAll("[data-v]").forEach((b) => b.onclick = () => { const v = b.dataset.v; mod.set(b.dataset.k, isNaN(+v) ? v : +v); buildCtl(); });
      c.querySelectorAll("input[type=range]").forEach((r) => r.oninput = () => { const row = mod.controls().find((x) => x.key === r.dataset.k); mod.set(r.dataset.k, +r.value); const o = $("fv_" + r.dataset.k); if (o && row) o.textContent = row.fmt(+r.value); });
      c.querySelectorAll("[data-a]").forEach((b) => b.onclick = () => { if (b.dataset.a === "_pause") F.paused = !F.paused; else mod.act(b.dataset.a); buildCtl(); });
    }
    F.buildCtl = buildCtl;
    function resize() {
      const cv = F.cv; if (!cv) return; const dpr = Math.min(2, window.devicePixelRatio || 1), W = cv.clientWidth || innerWidth, Hh = cv.clientHeight || innerHeight;
      cv.width = Math.round(W * dpr); cv.height = Math.round(Hh * dpr); F.W = W; F.H = Hh; F.dpr = dpr; F.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    window.addEventListener("resize", () => { if (F.play && F.cv) { resize(); F.play.resized && F.play.resized(F.W, F.H); } });
    function stopPlay() { cancelAnimationFrame(F.raf); F.play = null; F.cv = null; F.draw = null; }

    /* ---------- Back: scene → hub → start screen */
    F.back = () => {
      if (!start.classList.contains("hidden")) return false;
      if (F.draw || F.play) { openHub(); return true; }
      if (F.on) { closeAll(); showStart(); return true; }
      return false;
    };

    /* ---------- draw your own (flow & heat) */
    function openDraw() {
      stopPlay();
      root.innerHTML = `<div class="fun-play"><canvas id="funcv"></canvas><button class="fun-back" id="funBack">‹ Scenes</button>
        <div class="fun-hint" id="funHint">Pick a tool. Drag to place a circle or box. Edges: tap a side or an obstacle to change its condition.</div><div class="fun-ctl" id="funCtl"></div></div>`;
      const cv = $("funcv"); F.cv = cv; F.ctx = cv.getContext("2d"); $("funBack").onclick = openHub; resize();
      const up = F.H > F.W;
      const D = F.draw = { tool: "circle", objs: [], sides: up ? ["wall", "outlet", "wall", "inlet"] : ["inlet", "wall", "outlet", "wall"], drag: null };
      // sides: 0 left, 1 top, 2 right, 3 bottom (screen); tank fills the screen with a margin
      const m = 18, tank = () => ({ x0: m, y0: m + 44, x1: F.W - m, y1: F.H - m - 150 });
      const COL = { wall: "#9aa7b3", inlet: "#33b5ff", outlet: "#3ddc84", hot: "#ff5a36", cold: "#7fe7ff" };
      const LBL = { wall: "Wall", inlet: "Inlet", outlet: "Outlet", hot: "Hot", cold: "Cold" };
      const SIDE_CYCLE = ["wall", "inlet", "outlet", "hot", "cold"], OBJ_CYCLE = ["wall", "hot", "cold"];
      const render = () => {
        const g = F.ctx, T = tank(); g.clearRect(0, 0, F.W, F.H); g.fillStyle = "#05070d"; g.fillRect(0, 0, F.W, F.H);
        g.fillStyle = "#0d1830"; g.fillRect(T.x0, T.y0, T.x1 - T.x0, T.y1 - T.y0);
        const seg = [[T.x0, T.y1, T.x0, T.y0], [T.x0, T.y0, T.x1, T.y0], [T.x1, T.y0, T.x1, T.y1], [T.x1, T.y1, T.x0, T.y1]];
        seg.forEach((s, i) => { g.strokeStyle = COL[D.sides[i]]; g.lineWidth = 6; g.beginPath(); g.moveTo(s[0], s[1]); g.lineTo(s[2], s[3]); g.stroke();
          g.fillStyle = COL[D.sides[i]]; g.font = "600 13px system-ui"; g.textAlign = "center"; g.fillText(LBL[D.sides[i]], (s[0] + s[2]) / 2 + (i === 0 ? 26 : i === 2 ? -26 : 0), (s[1] + s[3]) / 2 + (i === 1 ? 20 : i === 3 ? -10 : 4)); });
        for (const o of D.objs) { g.fillStyle = "#1d2840"; g.strokeStyle = COL[o.cond]; g.lineWidth = 3; g.beginPath(); if (o.type === "circle") g.arc(o.x, o.y, o.r, 0, 2 * Math.PI); else g.rect(o.x - o.w / 2, o.y - o.h / 2, o.w, o.h); g.fill(); g.stroke();
          if (o.cond !== "wall") { g.fillStyle = COL[o.cond]; g.font = "600 12px system-ui"; g.textAlign = "center"; g.fillText(LBL[o.cond], o.x, o.y + 4); } }
      };
      D.render = render;
      const inTank = (x, y, pad) => { const T = tank(); return x > T.x0 + pad && x < T.x1 - pad && y > T.y0 + pad && y < T.y1 - pad; };
      const hitObj = (x, y) => { for (let i = D.objs.length - 1; i >= 0; i--) { const o = D.objs[i]; if (o.type === "circle" ? Math.hypot(x - o.x, y - o.y) <= o.r + 6 : Math.abs(x - o.x) <= o.w / 2 + 6 && Math.abs(y - o.y) <= o.h / 2 + 6) return i; } return -1; };
      const hitSide = (x, y) => { const T = tank(), d = [Math.abs(x - T.x0), Math.abs(y - T.y0), Math.abs(x - T.x1), Math.abs(y - T.y1)], i = d.indexOf(Math.min(...d)); return d[i] < 28 ? i : -1; };
      const overl = (a) => D.objs.some((o) => o !== a && Math.hypot(o.x - a.x, o.y - a.y) < (o.r || Math.hypot(o.w, o.h) / 2) + (a.r || Math.hypot(a.w, a.h) / 2) + 4);
      const pt = (ev) => { const r = cv.getBoundingClientRect(); return [ev.clientX - r.left, ev.clientY - r.top]; };
      cv.onpointerdown = (ev) => {
        const [x, y] = pt(ev);
        const h = $("funHint"); if (h) h.classList.add("gone");
        if (D.tool === "edge") { const k = hitObj(x, y); if (k >= 0) { const o = D.objs[k]; o.cond = OBJ_CYCLE[(OBJ_CYCLE.indexOf(o.cond) + 1) % OBJ_CYCLE.length]; render(); return; }
          const s = hitSide(x, y); if (s >= 0) { D.sides[s] = SIDE_CYCLE[(SIDE_CYCLE.indexOf(D.sides[s]) + 1) % SIDE_CYCLE.length]; render(); } return; }
        if (D.tool === "erase") { const k = hitObj(x, y); if (k >= 0) { D.objs.splice(k, 1); render(); } return; }
        if (!inTank(x, y, 12)) return;
        cv.setPointerCapture(ev.pointerId);
        D.drag = { x0: x, y0: y, o: D.tool === "circle" ? { type: "circle", x, y, r: 10, cond: "wall" } : { type: "box", x, y, w: 20, h: 20, cond: "wall" } };
        D.objs.push(D.drag.o); render();
      };
      cv.onpointermove = (ev) => { if (!D.drag) return; const [x, y] = pt(ev), o = D.drag.o, T = tank();
        if (o.type === "circle") { o.r = clamp(Math.hypot(x - D.drag.x0, y - D.drag.y0), 8, Math.min(o.x - T.x0, T.x1 - o.x, o.y - T.y0, T.y1 - o.y) - 8); }
        else { o.x = (x + D.drag.x0) / 2; o.y = (y + D.drag.y0) / 2; o.w = Math.max(12, Math.abs(x - D.drag.x0)); o.h = Math.max(12, Math.abs(y - D.drag.y0));
          o.x = clamp(o.x, T.x0 + o.w / 2 + 8, T.x1 - o.w / 2 - 8); o.y = clamp(o.y, T.y0 + o.h / 2 + 8, T.y1 - o.h / 2 - 8); }
        render(); };
      cv.onpointerup = cv.onpointercancel = () => { if (!D.drag) return; const o = D.drag.o; D.drag = null; if (overl(o) || (o.r != null && o.r < 8)) { D.objs.pop(); note("Obstacles must not overlap"); } render(); };
      const ctl = () => {
        const c = $("funCtl"), tools = [["circle", "Circle"], ["box", "Box"], ["edge", "Conditions"], ["erase", "Erase"]];
        c.innerHTML = `<div class="fun-row">${tools.map(([k, l]) => `<button class="fun-chip ${D.tool === k ? "on" : ""}" data-t="${k}">${l}</button>`).join("")}</div>
          <div class="fun-row"><button class="fun-chip act" id="fdClear">Clear</button><button class="fun-chip go" id="fdPlay">Play ▶</button></div>`;
        c.querySelectorAll("[data-t]").forEach((b) => b.onclick = () => { D.tool = b.dataset.t; ctl(); });
        $("fdClear").onclick = () => { D.objs = []; render(); };
        $("fdPlay").onclick = () => { const sk = buildDrawn(); if (!sk) return; const anyHeat = D.sides.concat(D.objs.map((o) => o.cond)).some((c) => c === "hot" || c === "cold");
          const driven = D.sides.includes("inlet") || D.sides.includes("outlet");
          playFlow(sk, { field: anyHeat ? "T" : "vort", particles: driven ? "tracers" : "smoke", cmap: anyHeat ? "fireice" : "neon", gravity: anyHeat }); };
      };
      // the drawing becomes a sketch: 1 px = 0.25 mm, y up
      const buildDrawn = () => {
        const T = tank(), sc = 0.00025, X = (x) => (x - T.x0) * sc, Y = (y) => (T.y1 - y) * sc, sk = FS.newSketch({ system: "mm", over: {} });
        const L = (a, b) => sk.add(new FS.Line(a, b)), cond = (e, c) => { if (c === "inlet") { e.bc.flow = "inlet"; e.bc.flowVal = [0.05, 1]; } else if (c === "outlet") { e.bc.flow = "outlet"; e.bc.flowVal = [0, 0]; } else if (c === "hot" || c === "cold") { e.bc.heat = "temperature"; e.bc.heatVal = [293.15 + (c === "hot" ? 60 : -30), 0]; } return e; };
        const C = [[X(T.x0), Y(T.y1)], [X(T.x0), Y(T.y0)], [X(T.x1), Y(T.y0)], [X(T.x1), Y(T.y1)]];
        // screen sides 0 left, 1 top, 2 right, 3 bottom
        cond(L(C[0], C[1]), D.sides[0]); cond(L(C[1], C[2]), D.sides[1]); cond(L(C[2], C[3]), D.sides[2]); cond(L(C[3], C[0]), D.sides[3]);
        for (const o of D.objs) {
          if (o.type === "circle") cond(sk.add(new FS.Circle([X(o.x), Y(o.y)], o.r * sc)), o.cond);
          else FS.rectangle(sk, X(o.x - o.w / 2), Y(o.y + o.h / 2), X(o.x + o.w / 2), Y(o.y - o.h / 2)).forEach((e) => cond(e, o.cond));
        }
        return sk;
      };
      ctl(); render();
    }

    /* ---------- shared drawing helpers for the live modules */
    function fieldImage(mod, NX, NY, val, lut, lo, hi, nanRGB) {
      if (!mod.off || mod.off.width !== NX || mod.off.height !== NY) { mod.off = document.createElement("canvas"); mod.off.width = NX; mod.off.height = NY; mod.img = mod.off.getContext("2d").createImageData(NX, NY); }
      const d = mod.img.data, s = 255 / Math.max(1e-12, hi - lo);
      for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
        const k = j * NX + i, o = 4 * ((NY - 1 - j) * NX + i), v = val(k);
        if (v !== v) { d[o] = nanRGB[0]; d[o + 1] = nanRGB[1]; d[o + 2] = nanRGB[2]; d[o + 3] = 255; continue; }
        const q = clamp(((v - lo) * s) | 0, 0, 255); d[o] = lut[3 * q]; d[o + 1] = lut[3 * q + 1]; d[o + 2] = lut[3 * q + 2]; d[o + 3] = 255;
      }
      mod.off.getContext("2d").putImageData(mod.img, 0, 0); return mod.off;
    }
    // world (grid) <-> screen for a NX x NY grid fitted to the screen; rot: grid x runs up the screen
    function fitGrid(NX, NY, W, Hh, rot, pad) {
      const gw = rot ? NY : NX, gh = rot ? NX : NY, s = Math.min((W - 2 * pad) / gw, (Hh - 2 * pad) / gh);
      const T = { s, ox: (W - gw * s) / 2, oy: (Hh - gh * s) / 2, rot };      // ox, oy may be shifted afterwards
      T.g2s = (x, y) => rot ? [T.ox + y * T.s, T.oy + (NX - x) * T.s] : [T.ox + x * T.s, T.oy + (NY - y) * T.s];
      T.s2g = (X, Y) => rot ? [NX - (Y - T.oy) / T.s, (X - T.ox) / T.s] : [(X - T.ox) / T.s, NY - (Y - T.oy) / T.s];
      return T;
    }
    function blitGrid(g, off, T, NX, NY) {
      g.save(); g.imageSmoothingEnabled = true;
      if (T.rot) { g.translate(T.ox + NY * T.s, T.oy + NX * T.s); g.rotate(-Math.PI / 2); g.scale(1, -1); g.drawImage(off, 0, 0, NX * T.s, NY * T.s); }   // grid x up the screen, grid y to the right
      else g.drawImage(off, T.ox, T.oy, NX * T.s, NY * T.s);
      g.restore();
    }

    /* ---------- structures */
    function StructPlay(scene) {
      this.scene = scene; this.hint = "Drag the structure with your finger · colour = how hard the material works"; this.cmap = "steel"; this.brk = false; this.grav = 1;
    }
    StructPlay.prototype = {
      init(W, Hh) { this.S = new FS.FunStruct(this.scene.shape()); this.g0 = this.S.gravity; this.S.gravity = this.g0 * this.grav; this.S.breakable = this.brk; this.lut = lutOf(this.cmap); this.fit(W, Hh); },
      fit(W, Hh) {     // the body at rest fills most of the space between the top bar and the controls
        const S = this.S, top = 64, bot = Hh - 175, fw = S.shape.floor ? 3 : 1, s = Math.min(0.86 * W / (S.W * fw), 0.6 * (bot - top) / (S.H * fw));
        this.s = s; this.ox = (W - S.W * s) / 2; this.oy = S.shape.floor ? bot - 10 : (top + bot) / 2 + S.H * s / 2; },
      resized(W, Hh) { this.fit(W, Hh); },
      g2s(x, y) { return [this.ox + x * this.s, this.oy - y * this.s]; }, s2g(X, Y) { return [(X - this.ox) / this.s, (this.oy - Y) / this.s]; },
      step(dt) { this.S.step(dt); },
      down(X, Y) { const [x, y] = this.s2g(X, Y); this.S.grabAt(x, y, Math.max(1.6, 36 / this.s)); }, move(X, Y) { const [x, y] = this.s2g(X, Y); this.S.dragTo(x, y); }, up() { this.S.release(); },
      draw(g, W, Hh) {
        const S = this.S, x = S.x, lut = this.lut;
        const bg = g.createLinearGradient(0, 0, 0, Hh); bg.addColorStop(0, "#0b1020"); bg.addColorStop(1, "#03050a"); g.fillStyle = bg; g.fillRect(0, 0, W, Hh);
        if (S.shape.floor) { const [, fy] = this.g2s(0, 0); g.fillStyle = "#1a2236"; g.fillRect(0, fy, W, Hh - fy); }
        g.lineJoin = "round";
        for (let c = 0; c < S.quad.length; c++) {
          if (!S.cellAlive(c)) continue;
          const Q = S.quad[c], q = clamp((60 + S.cellStrain[c] / 0.05 * 195) | 0, 60, 255);     // unstrained material stays visible (blue)
          g.fillStyle = `rgb(${lut[3 * q]},${lut[3 * q + 1]},${lut[3 * q + 2]})`; g.beginPath();
          for (let m = 0; m < 4; m++) { const [X, Y] = this.g2s(x[2 * Q[m]], x[2 * Q[m] + 1]); if (m) g.lineTo(X, Y); else g.moveTo(X, Y); }
          g.closePath(); g.fill(); g.strokeStyle = g.fillStyle; g.lineWidth = 1; g.stroke();
        }
        // supports
        g.fillStyle = "#cfd8e3"; for (let k = 0; k < S.n; k++) if (S.fix[k]) { const [X, Y] = this.g2s(x[2 * k], x[2 * k + 1]); g.fillRect(X - 2, Y - 2, 4, 4); }
        if (S.grab) { const [X, Y] = this.g2s(S.grab.tx, S.grab.ty); g.strokeStyle = "rgba(255,255,255,.8)"; g.lineWidth = 2; g.beginPath(); g.arc(X, Y, 16, 0, 2 * Math.PI); g.stroke(); }
        legend(g, W, lut, "Strain", "low", "high");
      },
      controls() { return [
        { type: "chips", key: "grav", label: "Gravity", value: this.grav, items: [[0, "Off"], [1, "Normal"], [4, "Heavy"]] },
        { type: "chips", key: "brk", label: "Breakable", value: this.brk ? 1 : 0, items: [[0, "No"], [1, "Yes"]] },
        { type: "chips", key: "cmap", label: "Colours", value: this.cmap, items: [["steel", "Steel"], ["lava", "Lava"], ["neon", "Neon"]] },
        { type: "acts", items: [["reset", "Reset"]] }]; },
      set(k, v) { if (k === "grav") { this.grav = v; this.S.gravity = this.g0 * v; } else if (k === "brk") { this.brk = !!v; this.S.breakable = !!v; } else if (k === "cmap") { this.cmap = v; this.lut = lutOf(v); } },
      act(a) { if (a === "reset") this.S.reset(); },
    };
    function legend(g, W, lut, title, lo, hi) {
      const w = Math.min(160, W * 0.4), x = W - w - 14, y = 22; g.fillStyle = "rgba(255,255,255,.85)"; g.font = "600 11px system-ui"; g.textAlign = "left"; g.fillText(title, x, y - 6);
      for (let i = 0; i < w; i++) { const q = (i / w * 255) | 0; g.fillStyle = `rgb(${lut[3 * q]},${lut[3 * q + 1]},${lut[3 * q + 2]})`; g.fillRect(x + i, y, 1, 8); }
      g.fillStyle = "rgba(255,255,255,.6)"; g.font = "10px system-ui"; g.fillText(lo, x, y + 20); g.textAlign = "right"; g.fillText(hi, x + w, y + 20);
    }

    /* ---------- magnets */
    function MagPlay(scene) { this.scene = scene; this.hint = "Drag magnets, coils and steel · tap Rotate to turn the selected one"; this.cmap = "aurora"; this.lines = true; this.add = null; }
    MagPlay.prototype = {
      init(W, Hh) {
        const avail = Hh - 150, ar = W / avail, n = 16000, NX = Math.round(Math.sqrt(n * ar)), NY = Math.round(n / NX);
        this.M = new FS.FunMag(NX, NY); this.scene.make(this.M, NX, NY); this.lut = lutOf(this.cmap); this.T = fitGrid(NX, NY, W, avail, false, 6); this.T.oy += 50;
        this.bmax = 0.2; this.P = new Float32Array(900 * 3); for (let i = 0; i < 900; i++) this.spawn(i); this.sel = this.M.objs[0] || null;
        for (let k = 0; k < 8; k++) this.M.relax(40);
      },
      resized(W, Hh) { const M = this.M; this.T = fitGrid(M.NX, M.NY, W, Hh - 150, false, 6); this.T.oy += 50; },
      spawn(i) { const M = this.M; this.P[3 * i] = 1 + Math.random() * (M.NX - 2); this.P[3 * i + 1] = 1 + Math.random() * (M.NY - 2); this.P[3 * i + 2] = 0.5 + Math.random() * 2.5; },
      step(dt) {
        const M = this.M; M.relax(this.drag ? 26 : 14);
        let bm = 0; for (let k = 0; k < M.B.length; k++) if (M.B[k] > bm) bm = M.B[k]; this.bmax += (Math.max(0.05, bm) - this.bmax) * 0.1;
        // particles run along B (direction only), slower where the field is weak
        const NX = M.NX, A = M.A, P = this.P;
        for (let i = 0; i < 900; i++) {
          let x = P[3 * i], y = P[3 * i + 1]; const ii = x | 0, jj = y | 0;
          if (ii < 1 || jj < 1 || ii >= NX - 1 || jj >= M.NY - 1) { this.spawn(i); continue; }
          const k = jj * NX + ii, bx = 0.5 * (A[k + NX] - A[k - NX]), by = -0.5 * (A[k + 1] - A[k - 1]), b = Math.hypot(bx, by);
          if (b < 1e-4 * this.bmax) { this.spawn(i); continue; }
          const sp = 14 * dt * Math.min(1, Math.sqrt(b / this.bmax) * 1.6); x += bx / b * sp; y += by / b * sp; P[3 * i] = x; P[3 * i + 1] = y; P[3 * i + 2] -= dt; if (P[3 * i + 2] < 0) this.spawn(i);
        }
      },
      down(X, Y) { const [x, y] = this.T.s2g(X, Y), o = this.M.pick(x, y); if (o) { this.sel = o; this.drag = { o, dx: o.x - x, dy: o.y - y }; } },
      move(X, Y) { if (!this.drag) return; const [x, y] = this.T.s2g(X, Y), o = this.drag.o; o.x = clamp(x + this.drag.dx, 2, this.M.NX - 2); o.y = clamp(y + this.drag.dy, 2, this.M.NY - 2); this.M.dirty = true; },
      up() { this.drag = null; },
      draw(g, W, Hh) {
        const M = this.M, T = this.T, NX = M.NX, NY = M.NY, B = M.B, bm = this.bmax;
        g.fillStyle = "#04060c"; g.fillRect(0, 0, W, Hh);
        const off = fieldImage(this, NX, NY, (k) => Math.pow(B[k] / bm, 0.5), this.lut, 0, 1, [0, 0, 0]); blitGrid(g, off, T, NX, NY);
        if (this.lines) this.contours(g);
        // particles
        g.fillStyle = "rgba(255,255,255,.85)"; const P = this.P;
        for (let i = 0; i < 900; i++) { const [X, Y] = T.g2s(P[3 * i], P[3 * i + 1]); g.fillRect(X - 0.8, Y - 0.8, 1.6, 1.6); }
        for (const o of M.objs) this.drawObj(g, o, o === this.sel);
        legend(g, W, this.lut, "Magnetic field |B|", "weak", "strong");
      },
      contours(g) {   // field lines: contours of Az (marching squares on cell centres)
        const M = this.M, A = M.A, NX = M.NX, NY = M.NY, T = this.T; let lo = Infinity, hi = -Infinity; for (let k = 0; k < A.length; k++) { if (A[k] < lo) lo = A[k]; if (A[k] > hi) hi = A[k]; }
        if (!(hi - lo > 1e-6)) return; const nl = 26, step = (hi - lo) / nl;
        g.strokeStyle = "rgba(255,255,255,.35)"; g.lineWidth = 1; g.beginPath();
        for (let j = 0; j < NY - 1; j++) for (let i = 0; i < NX - 1; i++) {
          const k = j * NX + i, a = A[k], b = A[k + 1], c = A[k + 1 + NX], d = A[k + NX];
          const mn = Math.min(a, b, c, d), mx = Math.max(a, b, c, d); let l0 = Math.ceil((mn - lo) / step), l1 = Math.floor((mx - lo) / step);
          for (let l = l0; l <= l1; l++) {
            const v = lo + l * step, pts = [];
            const e = (p, q, x0, y0, x1, y1) => { if ((p > v) !== (q > v)) { const t = (v - p) / (q - p); pts.push([x0 + t * (x1 - x0), y0 + t * (y1 - y0)]); } };
            e(a, b, i, j, i + 1, j); e(b, c, i + 1, j, i + 1, j + 1); e(c, d, i + 1, j + 1, i, j + 1); e(d, a, i, j + 1, i, j);
            for (let m = 0; m + 1 < pts.length; m += 2) { const [X0, Y0] = T.g2s(pts[m][0] + 0.5, pts[m][1] + 0.5), [X1, Y1] = T.g2s(pts[m + 1][0] + 0.5, pts[m + 1][1] + 0.5); g.moveTo(X0, Y0); g.lineTo(X1, Y1); }
          }
        }
        g.stroke();
      },
      drawObj(g, o, sel) {
        const T = this.T, [X, Y] = T.g2s(o.x, o.y), s = T.s;
        g.save(); g.translate(X, Y);
        if (o.type === "coil") { g.fillStyle = "#c77a2c"; g.strokeStyle = sel ? "#fff" : "#4a2a10"; g.lineWidth = sel ? 2.5 : 1.5; g.beginPath(); g.arc(0, 0, o.r * s, 0, 2 * Math.PI); g.fill(); g.stroke();
          g.strokeStyle = "#fff"; g.fillStyle = "#fff"; const r = o.r * s * 0.45; if ((o.I || 1) > 0) { g.beginPath(); g.arc(0, 0, Math.max(1.5, r * 0.3), 0, 2 * Math.PI); g.fill(); } else { g.lineWidth = 1.6; g.beginPath(); g.moveTo(-r, -r); g.lineTo(r, r); g.moveTo(r, -r); g.lineTo(-r, r); g.stroke(); } }
        else { g.rotate(-(o.rot || 0)); const w = o.w * s, h = o.h * s;
          if (o.type === "steel") { g.fillStyle = "rgba(150,160,172,.75)"; g.fillRect(-w / 2, -h / 2, w, h); }
          else { const a = o.ang - (o.rot || 0), ca = Math.cos(a), sa = -Math.sin(a), gr = g.createLinearGradient(-ca * Math.max(w, h) / 2, -sa * Math.max(w, h) / 2, ca * Math.max(w, h) / 2, sa * Math.max(w, h) / 2);
            gr.addColorStop(0, "#2f6bff"); gr.addColorStop(0.5, "#ddd"); gr.addColorStop(0.5001, "#ddd"); gr.addColorStop(1, "#ff3b3b"); g.fillStyle = gr; g.fillRect(-w / 2, -h / 2, w, h);
            g.fillStyle = "#fff"; g.font = `700 ${Math.max(9, Math.min(w, h) * 0.45)}px system-ui`; g.textAlign = "center"; g.textBaseline = "middle"; const r = Math.max(w, h) * 0.32;
            g.fillText("N", ca * r * (w >= h ? 1 : 0.6), sa * r * (w >= h ? 0.6 : 1)); g.fillText("S", -ca * r * (w >= h ? 1 : 0.6), -sa * r * (w >= h ? 0.6 : 1)); }
          g.strokeStyle = sel ? "#fff" : "rgba(0,0,0,.6)"; g.lineWidth = sel ? 2.5 : 1; g.strokeRect(-w / 2, -h / 2, w, h); }
        g.restore();
      },
      controls() { return [
        { type: "chips", key: "addT", label: "Add", value: "", items: [["magnet", "Magnet"], ["coil", "Coil"], ["steel", "Steel"]] },
        { type: "chips", key: "lines", label: "Field lines", value: this.lines ? 1 : 0, items: [[1, "On"], [0, "Off"]] },
        { type: "chips", key: "cmap", label: "Colours", value: this.cmap, items: [["aurora", "Aurora"], ["neon", "Neon"], ["steel", "Steel"]] },
        { type: "acts", items: [["rot", "Rotate"], ["del", "Delete"], ["reset", "Reset"]] }]; },
      set(k, v) { const M = this.M;
        if (k === "addT") { const s = Math.min(M.NX, M.NY) * 0.16, o = v === "coil" ? { type: "coil", x: M.NX / 2, y: M.NY * 0.25, r: s * 0.22, I: 1 } : { type: v, x: M.NX / 2, y: M.NY * 0.25, w: s, h: s * 0.4, ang: 0, rot: 0 }; M.add(o); this.sel = o; }
        else if (k === "lines") this.lines = !!v; else if (k === "cmap") { this.cmap = v; this.lut = lutOf(v); } },
      act(a) { const M = this.M, o = this.sel;
        if (a === "rot" && o) { if (o.type === "coil") o.I = -(o.I || 1); else if (o.type === "magnet") o.ang += Math.PI / 2; else o.rot = (o.rot || 0) + Math.PI / 2; M.dirty = true; }
        else if (a === "del" && o) { M.objs = M.objs.filter((x) => x !== o); this.sel = M.objs[M.objs.length - 1] || null; M.dirty = true; }
        else if (a === "reset") { M.objs = []; M.A.fill(0); this.scene.make(M, M.NX, M.NY); this.sel = M.objs[0] || null; M.dirty = true; } },
    };

    /* ---------- supersonic */
    function GasPlay(scene) { this.scene = scene; this.hint = "Drag the body · change the Mach number below"; this.view = "schlieren"; this.mach = scene.mach; }
    GasPlay.prototype = {
      init(W, Hh) {
        const avail = Hh - 190, rot = avail > W * 1.15, long = rot ? avail : W, short = rot ? W : avail, n = 9000, NX = Math.round(Math.sqrt(n * long / short)), NY = Math.round(n / NX);
        this.G = new FS.FunGas(NX, NY, this.mach); this.scene.make(this.G, NX, NY); this.T = fitGrid(NX, NY, W, avail, rot, 4); this.T.oy += 50; this.buf = new Float32Array(NX * NY); this.smax = 1;
        this.luts = { schlieren: lutOf("schlieren"), mach: lutOf("neon"), p: lutOf("lava") };
      },
      resized(W, Hh) { const G = this.G; this.T = fitGrid(G.NX, G.NY, W, Hh - 190, Hh - 190 > W * 1.15, 4); this.T.oy += 50; },
      step(dt) { const t0 = performance.now(); let n = 0; while (n < 6 && (n < 1 || performance.now() - t0 < 9)) { this.G.step(); n++; } },
      down(X, Y) { const [x, y] = this.T.s2g(X, Y), b = this.G.pick(x, y); if (b) this.drag = { b, dx: b.x - x, dy: b.y - y }; },
      move(X, Y) { if (!this.drag) return; const [x, y] = this.T.s2g(X, Y), b = this.drag.b, G = this.G; b.x = clamp(x + this.drag.dx, 3, G.NX * 0.8); if (!G.floor) b.y = clamp(y + this.drag.dy, 3, G.NY - 3); G.rasterize(); },
      up() { this.drag = null; },
      draw(g, W, Hh) {
        const G = this.G, T = this.T, f = G.field(this.view, this.buf); let lo = 0, hi = 1;
        if (this.view === "schlieren") { let m = 0; for (let k = 0; k < f.length; k++) if (f[k] > m) m = f[k]; this.smax += (Math.max(0.05, m) - this.smax) * 0.2; hi = this.smax * 0.35; }
        else if (this.view === "mach") { lo = 0; hi = this.mach * 1.05; }
        else { lo = 0.5; hi = 1 + 0.9 * this.mach * this.mach; }
        g.fillStyle = "#05070d"; g.fillRect(0, 0, W, Hh);
        const off = fieldImage(this, G.NX, G.NY, (k) => f[k], this.luts[this.view], lo, hi, [40, 44, 52]); blitGrid(g, off, T, G.NX, G.NY);
        g.fillStyle = "rgba(255,255,255,.9)"; g.font = "700 15px system-ui"; g.textAlign = "left"; g.fillText(`Mach ${this.mach.toFixed(1)}`, 14, 76);
        g.font = "11px system-ui"; g.fillStyle = "rgba(255,255,255,.6)"; g.fillText(T.rot ? "flow ↑" : "flow →", 14, 92);
        legend(g, W, this.luts[this.view], { schlieren: "Schlieren (density gradient)", mach: "Mach number", p: "Pressure" }[this.view], this.view === "schlieren" ? "" : "low", this.view === "schlieren" ? "" : "high");
      },
      controls() { return [
        { type: "slider", key: "mach", label: "Mach", min: 1.2, max: 6, step: 0.1, value: this.mach, fmt: (v) => v.toFixed(1) },
        { type: "chips", key: "view", label: "Show", value: this.view, items: [["schlieren", "Schlieren"], ["mach", "Mach"], ["p", "Pressure"]] },
        { type: "acts", items: [["reset", "Reset"]] }]; },
      set(k, v) { if (k === "mach") { this.mach = v; this.G.setMach(v); } else if (k === "view") this.view = v; },
      act(a) { if (a === "reset") { const G = this.G; G.bodies = []; G.solid.fill(0); G.fill(); this.scene.make(G, G.NX, G.NY); G.setMach(this.mach); } },
    };

    return F;
  }
  FS.FunMode = FunMode;
  FS.FUN_SCENES = SCENES;
})(FS);
