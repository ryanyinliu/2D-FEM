/* Copyright (c) 2026 Ryan Liu. All rights reserved. Multiphysics Studio Student - proprietary; see LICENSE.md.
   Copying, redistributing or reselling this file or the app is prohibited without written permission. */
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
  const CATS = [["flow", "Flow & heat"], ["struct", "Structures"], ["mag", "Magnets"], ["gas", "Supersonic"], ["comb", "Combustion"], ["lessons", "Lessons"], ["problems", "Problems"], ["class", "Class"]];
  const SCENES = { flow: FLOW_SCENES, struct: STRUCT_SCENES, mag: MAG_SCENES, gas: GAS_SCENES };
  if (FS.COMB_SCENES && FS.CombPlay) SCENES.comb = FS.COMB_SCENES;   // funcomb.js: flames and a rocket engine
  const ICON = { flow: "〰", struct: "▤", mag: "⫶", gas: "➤", comb: "🔥" };

  function FunMode(H) {
    const F = { on: false, cat: "flow", play: null, raf: 0, draw: null };
    const LS = H.LS;
    const root = el("div", "fun hidden"); root.id = "fun"; document.body.appendChild(root);
    const start = el("div", "funstart hidden"); start.id = "funstart"; document.body.appendChild(start);

    // a short message on the fun screens (the app's own toasts sit underneath them)
    const learn = FS.FunLearn ? FS.FunLearn({ root, LS, note: (m) => note(m), openHub: (a) => openHub(typeof a === "string" ? a : undefined),
      stopPlay: () => stopPlay(),
      // teachers: build a study in the Simulation screen, then come back with the solved model
      toSim: H.toSim ? (cb, skj) => { root.classList.add("hidden"); F.on = false; H.toSim((r) => { F.on = true; root.classList.remove("hidden"); cb(r); }, skj); } : null,
      // chemistry problems: open the problem's model in the Chemistry Lab or the molecular lab, then come back
      chemLab: H.chemLab ? (lab, title, cb) => { root.classList.add("hidden"); F.on = false; H.chemLab(lab, title, () => { F.on = true; root.classList.remove("hidden"); if (cb) cb(); }); } : null,
      // circuit and robotics problems: their labs are full-screen screens of their own; the learning screen hides meanwhile
      openLab: (run) => { root.classList.add("hidden"); F.on = false; run(() => { F.on = true; root.classList.remove("hidden"); }); },
      playScene: (cat, id, back) => { const sc = (SCENES[cat] || []).find((x) => x.id === id); if (!sc) return; F.ret = back; playScene(cat, sc); } }) : null;
    F.learn = learn; FS._learn = learn;   // FS._learn: for the browser tests
    function note(msg) { let h = $("funHint"); if (!h) { h = el("div", "fun-hint gone"); h.id = "funHint"; root.appendChild(h); } h.textContent = msg; h.classList.remove("gone"); clearTimeout(F.noteT); F.noteT = setTimeout(() => h.classList.add("gone"), 2600); }
    /* ---------- start screen: Simulation, Play Mode, Learning, Teachers */
    const IC = {
      sim: '<svg viewBox="0 0 24 24"><path d="M3 18h18M5 15l4-5 4 3 6-7"/><circle cx="9" cy="10" r="1.2"/><circle cx="13" cy="13" r="1.2"/></svg>',
      chem: '<svg viewBox="0 0 24 24"><path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-9V3"/><path d="M7.5 15h9"/><circle cx="11" cy="18" r="0.8"/><circle cx="14" cy="17" r="0.6"/></svg>',
      play: '<svg viewBox="0 0 24 24"><path d="M2 8c3-3 6 3 9 0s6-3 9 0M2 13c3-3 6 3 9 0s6-3 9 0M2 18c3-3 6 3 9 0s6-3 9 0"/></svg>',
      learn: '<svg viewBox="0 0 24 24"><path d="M2 9l10-5 10 5-10 5z"/><path d="M6 11v5c3 2.5 9 2.5 12 0v-5M22 9v6"/></svg>',
      teach: '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="12" rx="1.5"/><path d="M7 20l3-4M17 20l-3-4M7 8h7M7 11h10"/></svg>',
      robot: '<svg viewBox="0 0 24 24"><path d="M4 20h8M8 20v-3l3-6 6-3"/><circle cx="8" cy="17" r="1.4"/><circle cx="11" cy="11" r="1.4"/><circle cx="17" cy="8" r="1.4"/><path d="M17 8l3 2M17 8l2-3"/></svg>',
      circ: '<svg viewBox="0 0 24 24"><rect x="7" y="7" width="10" height="10" rx="1"/><path d="M10 7V3M14 7V3M10 21v-4M14 21v-4M7 10H3M7 14H3M21 10h-4M21 14h-4"/></svg>',
      go: '<svg viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg>' };
    function showStart() {
      closeAll();
      const item = (id, cls, ic, t, d) => `<button class="fs-btn ${cls}" id="${id}"><span class="fs-ic">${IC[ic]}</span><span class="fs-tx"><b>${t}</b><i>${d}</i></span><span class="fs-go">${IC.go}</span></button>`;
      start.innerHTML = `<div class="fs-wrap">
        <div class="fs-brand"><div class="fs-emblem"><canvas id="fsLogo"></canvas></div>
          <h1 class="fs-word">Multiphysics Studio<span>Student</span></h1>
          <div class="fs-tag">Multiphysics finite-element simulation</div>
          <div class="fs-phys">Flow · Heat · Structures · Electromagnetics · Supersonic · Chemistry · Combustion · Robotics · Circuits</div></div>
        <nav class="fs-menu">
          ${item("fsEng", "pri", "sim", "Simulation", "Sketch, mesh and solve validated engineering studies")}
          ${item("fsChem", "", "chem", "Chemistry Lab", "Reaction–diffusion with real species and rate data, pH maps, mass balance")}
          ${item("fsRobot", "", "robot", "Robotics Lab", "DH frames, Jacobians and singularities, torque control, PID / LQR and gain tuning")}
          ${item("fsCirc", "", "circ", "Circuit Lab", "Real parts at 3.3 V and 5 V logic, motors, sensors, drivers, code in MicroPython or Arduino C++")}
          ${item("fsPlay", "", "play", "Play Mode", "Live flow, heat, structures, magnets and shock waves")}
          ${item("fsLearn", "", "learn", "Learning", "Interactive lessons and worked problems with live views")}
          ${item("fsTeach", "", "teach", "Teachers", "Build lessons from templates and print handouts")}
        </nav>
        <div class="fs-foot">Version ${FS.VERSION || ""} · Works offline</div></div>`;
      start.classList.remove("hidden");
      logo($("fsLogo"));
      const go = (f) => () => { start.classList.add("hidden"); cancelAnimationFrame(F.logoRaf); f(); };
      $("fsEng").onclick = go(() => H.engineering()); $("fsChem").onclick = go(() => (H.chemistry ? H.chemistry() : H.engineering())); $("fsPlay").onclick = go(() => openHub("play"));
      $("fsRobot").onclick = go(() => (FS.RobotLab ? FS.RobotLab.open(() => showStart()) : showStart()));
      $("fsCirc").onclick = go(() => (FS.CircuitLab ? FS.CircuitLab.open(() => showStart()) : showStart()));
      $("fsLearn").onclick = go(() => openHub("learn")); $("fsTeach").onclick = go(() => openTeach());
    }
    // animated emblem: streamlines of potential flow past a heated cylinder, with its warm wake
    function logo(cv) {
      const reduce = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
      const g = cv.getContext("2d"); let lines = null, W = 0;
      const trace = (S) => {   // unit box [-1,1]², cylinder radius a at (-0.22, 0)
        const a = 0.24, cx = -0.22, out = [];
        for (let k = -6; k <= 6; k++) { const y0 = k * 0.17 + (k ? 0 : 0.0001), pts = []; let x = -1.15, y = y0;
          for (let n = 0; n < 400 && x < 1.15; n++) { const X = x - cx, r2 = X * X + y * y, r4 = r2 * r2; const u = 1 - a * a * (X * X - y * y) / r4, v = -2 * a * a * X * y / r4, sp = Math.hypot(u, v) || 1; x += 0.012 * u / sp; y += 0.012 * v / sp; pts.push([x, y]); }
          out.push({ pts, len: pts.length, k }); }
        return out;
      };
      const frame = (now) => {
        const r = cv.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1), S = Math.max(40, r.width);
        if (cv.width !== Math.round(S * dpr)) { cv.width = cv.height = Math.round(S * dpr); }
        if (!lines || W !== S) { lines = trace(S); W = S; }
        const t = reduce ? 1.2 : now / 1000, P = (x, y) => [(x + 1) * S / 2, (1 - y) * S / 2];
        g.setTransform(dpr, 0, 0, dpr, 0, 0);
        const bg = g.createLinearGradient(0, 0, 0, S); bg.addColorStop(0, "#14304a"); bg.addColorStop(1, "#0b1a2b"); g.fillStyle = bg; g.fillRect(0, 0, S, S);
        // wake: warm plume behind the cylinder, gently breathing
        const [cx, cy] = P(-0.22, 0), R = 0.24 * S / 2;
        for (let i = 0; i < 26; i++) { const f = i / 25, x = cx + f * S * 0.72, w = R * (0.62 + 0.18 * f) * (1 + 0.05 * Math.sin(t * 2.2 - f * 7)), y = cy + R * 0.06 * Math.sin(t * 1.6 - f * 9) * f;
          const gr = g.createRadialGradient(x, y, 0, x, y, w * 1.25); const al = (1 - f) * 0.55;
          gr.addColorStop(0, `rgba(${255},${Math.round(170 - 110 * f)},${Math.round(40 + 60 * f)},${al})`); gr.addColorStop(0.6, `rgba(${Math.round(190 - 80 * f)},40,${Math.round(110 + 40 * f)},${al * 0.6})`); gr.addColorStop(1, "rgba(60,10,90,0)");
          g.fillStyle = gr; g.beginPath(); g.arc(x, y, w * 1.25, 0, 7); g.fill(); }
        const halo = g.createRadialGradient(cx, cy, R * 0.7, cx, cy, R * 1.9); halo.addColorStop(0, "rgba(255,190,80,.55)"); halo.addColorStop(0.5, "rgba(150,40,140,.35)"); halo.addColorStop(1, "rgba(60,10,90,0)");
        g.fillStyle = halo; g.beginPath(); g.arc(cx, cy, R * 1.9, 0, 7); g.fill();
        // streamlines with flowing highlights
        g.lineCap = "round";
        for (const L of lines) { g.beginPath(); L.pts.forEach(([x, y], i) => { const [X, Y] = P(x, y); i ? g.lineTo(X, Y) : g.moveTo(X, Y); });
          g.strokeStyle = "rgba(255,255,255,.82)"; g.lineWidth = S * 0.012; g.setLineDash([]); g.stroke();
          g.strokeStyle = "rgba(160,230,255,.9)"; g.lineWidth = S * 0.016; g.setLineDash([S * 0.05, S * 0.28]); g.lineDashOffset = -t * S * 0.22 + L.k * S * 0.07; g.stroke(); }
        g.setLineDash([]);
        const core = g.createRadialGradient(cx - R * 0.25, cy - R * 0.25, R * 0.1, cx, cy, R); core.addColorStop(0, "#fffbd0"); core.addColorStop(0.7, "#f8f08a"); core.addColorStop(1, "#e9d86a");
        g.fillStyle = core; g.beginPath(); g.arc(cx, cy, R * 0.92, 0, 7); g.fill();
        if (!reduce && !start.classList.contains("hidden") && document.body.contains(cv)) F.logoRaf = requestAnimationFrame(frame);
      };
      cancelAnimationFrame(F.logoRaf); F.logoRaf = requestAnimationFrame(frame);
    }
    F.boot = () => { let m = LS.get("fsm.startMode", window.__skipChecks ? "eng" : "ask");   // automated tests skip the start screen
      if (m === "fun") m = "play";
      if (m === "play" || m === "learn") openHub(m); else if (m === "teach") openTeach(); else if (m === "eng") H.engineering(); else showStart(); };
    F.showStart = showStart;

    /* ---------- hub: categories and scene cards */
    const MODES = { play: { title: "Play Mode", cats: ["flow", "struct", "mag", "gas"].concat(FS.COMB_SCENES && FS.CombPlay ? ["comb"] : []) }, learn: { title: "Learning", cats: ["lessons", "problems", "class"] } };
    F.mode = "play"; F.last = { play: "flow", learn: "lessons" };
    // openHub(), openHub("play"|"learn") or openHub(category): the mode follows the category
    function openHub(arg) {
      if (arg && MODES[arg]) { F.mode = arg; F.cat = F.last[arg]; }
      else if (arg) { F.mode = MODES.learn.cats.includes(arg) ? "learn" : "play"; F.cat = arg; }
      if (!MODES[F.mode].cats.includes(F.cat)) F.cat = F.last[F.mode];
      F.last[F.mode] = F.cat; F.teach = false;
      stopPlay(); F.ret = null; if (learn) { learn.stop(); learn.open = null; } F.on = true; root.classList.remove("hidden");
      const M = MODES[F.mode];
      root.innerHTML = `<div class="fun-hub"><header class="fun-top"><button class="fun-pill" id="funHome">‹ Home</button><div class="fun-title">${M.title}</div></header>
        <div class="fun-tabs">${CATS.filter(([k]) => M.cats.includes(k)).map(([k, l]) => `<button data-cat="${k}" class="${F.cat === k ? "on" : ""}">${l}</button>`).join("")}</div>
        <div class="fun-note">${{ lessons: "Step-through animated lessons with formulas, quick checks and a worked solution. Make your own too.", class: "Lessons and problems your teacher sends you. Your answers are saved as you go and sent back sealed.", problems: "Guided worksheets with all the data you need, hints and full worked solutions.", flow: "Real-time flow and heat. Touch the flow to heat, cool, push or stir it.", struct: "Elastic structures: drag them with your finger. Colour shows how hard the material is working.", mag: "Magnets, coils and steel: drag them around and watch the field lines follow.", gas: "Supersonic wind tunnel: drag the body and change the Mach number to move the shock waves." }[F.cat]}</div>
        <div class="fun-grid" id="funGrid"></div></div>`;
      $("funHome").onclick = () => showStart();
      root.querySelectorAll("[data-cat]").forEach((b) => b.onclick = () => openHub(b.dataset.cat));
      const g = $("funGrid"), list = SCENES[F.cat];
      if (!list) { if (learn) (F.cat === "lessons" ? learn.hubLessons : F.cat === "class" && learn.hubClass ? learn.hubClass : learn.hubProblems)(g); return; }
      if (F.cat === "flow") { const c = el("button", "fun-card draw", `<div class="fc-art">✎</div><b>Draw your own</b><i>Shapes, freehand, inlets, outlets, hot and cold walls</i>`); c.onclick = () => openDraw(); g.appendChild(c);
        LS.get("fsm.funDraws", []).forEach((d, i) => { const c2 = el("div", "fun-card draw saved", `<div class="fc-art">✎</div><b>${d.name.replace(/[<&]/g, "")}</b><i>${d.objs.length} shape${d.objs.length === 1 ? "" : "s"} · my drawing</i><div class="fl-cardbtns"><button data-open>Edit</button><button data-del>Delete</button></div>`);
          c2.onclick = (ev) => { if (ev.target.closest("[data-del]")) { const l = LS.get("fsm.funDraws", []); l.splice(i, 1); LS.set("fsm.funDraws", l); openHub(); return; } openDraw(d); }; g.appendChild(c2); }); }
      else if (F.cat !== "comb") { const c = el("button", "fun-card draw", `<div class="fc-art">✎</div><b>Build your own</b><i>${{ struct: "Paint blocks, pin supports, then play with it", mag: "Place magnets, coils and steel, or draw steel shapes", gas: "Draw bodies in a live supersonic flow" }[F.cat]}</i>`);
        c.onclick = () => F.cat === "struct" ? openStructEditor() : playScene(F.cat, F.cat === "mag" ? { id: "own", name: "My magnets", make: () => {}, own: true } : { id: "own", name: "My tunnel", mach: 2.5, make: () => {}, own: true }); g.appendChild(c); }
      list.forEach((s, i) => { const c = el("button", "fun-card c" + (i % 6), `<div class="fc-art">${ICON[F.cat]}</div><b>${s.name}</b><i>${s.sub}</i>`); c.onclick = () => playScene(F.cat, s); g.appendChild(c); });
    }
    function openTeach() { stopPlay(); F.on = true; F.teach = true; root.classList.remove("hidden"); if (learn) learn.teacherHub(() => showStart()); }
    F.openTeach = openTeach;
    function closeAll() { stopPlay(); F.on = false; root.classList.add("hidden"); root.innerHTML = ""; }
    F.openHub = openHub; F.close = closeAll;

    /* ---------- playing a scene */
    function playScene(cat, s) {
      if (cat === "flow") return playFlow(s.make(innerHeight / Math.max(1, innerWidth)), s.S);
      const P = { struct: StructPlay, mag: MagPlay, gas: GasPlay, comb: FS.CombPlay }[cat];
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
      const ret = F.ret; if (ret) $("funBack").textContent = F.retLabel || "‹ Back"; F.retLabel = null; $("funBack").onclick = () => { F.ret = null; if (ret) { stopPlay(); ret(); } else openHub(); };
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
      let tabs = "", rows;
      if (mod.pages) { const P = mod.pages(); if (!P.some((p) => p.k === mod.page)) mod.page = P[0].k; tabs = `<div class="fun-row fun-pages">${P.map((p) => `<button class="fun-tab ${p.k === mod.page ? "on" : ""}" data-pg="${p.k}">${p.label}</button>`).join("")}</div>`; rows = P.find((p) => p.k === mod.page).rows; }
      else rows = mod.controls();
      F.rows = rows;
      c.innerHTML = tabs + rows.map((r) => r.type === "chips" ? `<div class="fun-row">${r.label ? `<span class="fl">${r.label}</span>` : ""}${r.items.map(([v, l]) => `<button class="fun-chip ${r.value === v ? "on" : ""}" data-k="${r.key}" data-v="${v}">${l}</button>`).join("")}</div>`
        : r.type === "slider" ? `<div class="fun-row"><span class="fl">${r.label}</span><input type="range" data-k="${r.key}" min="${r.min}" max="${r.max}" step="${r.step}" value="${r.value}"><span class="fv" id="fv_${r.key}">${r.fmt(r.value)}</span></div>`
        : r.type === "text" ? `<div class="fun-row"><span class="fl">${r.text}</span></div>`
        : `<div class="fun-row">${r.items.map(([k, l, cls]) => `<button class="fun-chip act ${cls || ""}" data-a="${k}">${l}</button>`).join("")}${r.pause === false ? "" : `<button class="fun-chip act" data-a="_pause">${F.paused ? "Resume" : "Pause"}</button>`}</div>`).join("");
      c.querySelectorAll("[data-pg]").forEach((b) => b.onclick = () => { mod.page = b.dataset.pg; buildCtl(); });
      c.querySelectorAll("[data-v]").forEach((b) => b.onclick = () => { const v = b.dataset.v; mod.set(b.dataset.k, isNaN(+v) ? v : +v); buildCtl(); });
      c.querySelectorAll("input[type=range]").forEach((r) => r.oninput = () => { const row = F.rows.find((x) => x.key === r.dataset.k); mod.set(r.dataset.k, +r.value); const o = $("fv_" + r.dataset.k); if (o && row) o.textContent = row.fmt(+r.value); });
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
      if (F.ret && F.play) { const r = F.ret; F.ret = null; stopPlay(); r(); return true; }
      if (learn && learn.open && !F.play) return learn.back();
      if (F.draw || F.play) { openHub(); return true; }
      if (F.on) { closeAll(); showStart(); return true; }
      return false;
    };

    /* ---------- draw your own (flow & heat): shapes, conditions, scene settings, saved drawings */
    const DRAW_KEY = "fsm.funDraws";
    function openDraw(saved) {
      stopPlay();
      root.innerHTML = `<div class="fun-play"><canvas id="funcv"></canvas><button class="fun-back" id="funBack">‹ Scenes</button>
        <div class="fun-hint" id="funHint">Pick a shape and drag in the tank to place it. Tap the tank sides under Conditions to make inlets, outlets, hot or cold walls.</div><div class="fun-ctl" id="funCtl"></div></div>`;
      const cv = $("funcv"); F.cv = cv; F.ctx = cv.getContext("2d"); $("funBack").onclick = openHub; resize();
      const up = F.H > F.W;
      const D = F.draw = { tool: "circle", page: "draw", objs: [], sel: null, sides: up ? ["wall", "outlet", "wall", "inlet"] : ["inlet", "wall", "outlet", "wall"], drag: null,
        scene: { tank: "full", field: "auto", particles: "auto", cmap: "auto", gravity: "auto" }, name: "" };
      // the tank: full screen, square, or a narrow channel along the long side
      const tank = () => { const m = 18, x0 = m, y0 = m + 44, x1 = F.W - m, y1 = F.H - m - 196, w = x1 - x0, h = y1 - y0, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
        if (D.scene.tank === "square") { const s = Math.min(w, h) / 2; return { x0: cx - s, y0: cy - s, x1: cx + s, y1: cy + s }; }
        if (D.scene.tank === "narrow") return w > h ? { x0, x1, y0: cy - h * 0.28, y1: cy + h * 0.28 } : { y0, y1, x0: cx - w * 0.28, x1: cx + w * 0.28 };
        return { x0, y0, x1, y1 }; };
      const COL = { wall: "#9aa7b3", inlet: "#33b5ff", outlet: "#3ddc84", hot: "#ff5a36", cold: "#7fe7ff" };
      const LBL = { wall: "Wall", inlet: "Inlet", outlet: "Outlet", hot: "Hot", cold: "Cold" };
      const SIDE_CYCLE = ["wall", "inlet", "outlet", "hot", "cold"], OBJ_CYCLE = ["wall", "hot", "cold"];
      // every shape except circles is a polygon: local points (pts) around (x, y), turned by rot and scaled by sc
      const world = (o) => o.pts.map(([px, py]) => { const c = Math.cos(o.rot || 0), s = Math.sin(o.rot || 0), q = o.sc || 1; return [o.x + q * (px * c - py * s), o.y + q * (px * s + py * c)]; });
      const inPoly = (P, x, y) => { let r = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if ((P[i][1] > y) !== (P[j][1] > y) && x < (P[j][0] - P[i][0]) * (y - P[i][1]) / (P[j][1] - P[i][1]) + P[i][0]) r = !r; return r; };
      const radius = (o) => o.type === "circle" ? o.r : Math.max(...world(o).map(([x, y]) => Math.hypot(x - o.x, y - o.y)));
      const segX = (a, b, c, d) => { const o = (p, q, r) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])); return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0; };
      const selfX = (P) => { for (let i = 0; i < P.length; i++) for (let j = i + 2; j < P.length; j++) { if (i === 0 && j === P.length - 1) continue; if (segX(P[i], P[(i + 1) % P.length], P[j], P[(j + 1) % P.length])) return true; } return false; };
      const fits = (o) => { const T = tank(), pts = o.type === "circle" ? [[o.x - o.r, o.y - o.r], [o.x + o.r, o.y + o.r]] : world(o); return pts.every(([x, y]) => x > T.x0 + 6 && x < T.x1 - 6 && y > T.y0 + 6 && y < T.y1 - 6); };
      const overl = (a) => D.objs.some((o) => o !== a && Math.hypot(o.x - a.x, o.y - a.y) < radius(o) + radius(a) + 3 && (a.type === "circle" && o.type === "circle" ? true :
        (o.type === "circle" ? world(a).some(([x, y]) => Math.hypot(x - o.x, y - o.y) < o.r + 3) || inPoly(world(a), o.x, o.y) : a.type === "circle" ? world(o).some(([x, y]) => Math.hypot(x - a.x, y - a.y) < a.r + 3) || inPoly(world(o), a.x, a.y) :
          world(a).some(([x, y]) => inPoly(world(o), x, y)) || world(o).some(([x, y]) => inPoly(world(a), x, y)))));
      const shape = (k, x, y, s) => k === "box" ? { type: "poly", kind: "box", x, y, pts: [[-s, -s * 0.6], [s, -s * 0.6], [s, s * 0.6], [-s, s * 0.6]], rot: 0, sc: 1, cond: "wall" }
        : k === "tri" ? { type: "poly", kind: "tri", x, y, pts: [[-s, s * 0.7], [s, s * 0.7], [0, -s * 0.9]], rot: up ? 0 : -Math.PI / 2, sc: 1, cond: "wall" }
        : k === "plate" ? { type: "poly", kind: "plate", x, y, pts: [[-s * 1.6, -3], [s * 1.6, -3], [s * 1.6, 3], [-s * 1.6, 3]], rot: up ? 0 : Math.PI / 2, sc: 1, cond: "wall" }
        : { type: "circle", x, y, r: s, cond: "wall" };
      if (saved && saved.objs) { const T = tank(), X = (u) => T.x0 + u * (T.x1 - T.x0), Y = (v) => T.y0 + v * (T.y1 - T.y0), S = Math.min(T.x1 - T.x0, T.y1 - T.y0);
        Object.assign(D.scene, saved.scene || {}); D.sides = saved.sides.slice(); D.name = saved.name || "";
        const T2 = tank(), X2 = (u) => T2.x0 + u * (T2.x1 - T2.x0), Y2 = (v) => T2.y0 + v * (T2.y1 - T2.y0), S2 = Math.min(T2.x1 - T2.x0, T2.y1 - T2.y0); void X; void Y; void S;
        D.objs = saved.objs.map((o) => o.type === "circle" ? { type: "circle", x: X2(o.x), y: Y2(o.y), r: o.r * S2, cond: o.cond } : { type: "poly", kind: o.kind, x: X2(o.x), y: Y2(o.y), pts: o.pts.map(([a, b]) => [a * S2, b * S2]), rot: o.rot, sc: o.sc, cond: o.cond }); }
      const render = () => {
        const g = F.ctx, T = tank(); g.clearRect(0, 0, F.W, F.H); g.fillStyle = "#05070d"; g.fillRect(0, 0, F.W, F.H);
        g.fillStyle = "#0d1830"; g.fillRect(T.x0, T.y0, T.x1 - T.x0, T.y1 - T.y0);
        const seg = [[T.x0, T.y1, T.x0, T.y0], [T.x0, T.y0, T.x1, T.y0], [T.x1, T.y0, T.x1, T.y1], [T.x1, T.y1, T.x0, T.y1]];
        seg.forEach((s, i) => { g.strokeStyle = COL[D.sides[i]]; g.lineWidth = 6; g.beginPath(); g.moveTo(s[0], s[1]); g.lineTo(s[2], s[3]); g.stroke();
          g.fillStyle = COL[D.sides[i]]; g.font = "600 13px system-ui"; g.textAlign = "center"; g.fillText(LBL[D.sides[i]], (s[0] + s[2]) / 2 + (i === 0 ? 26 : i === 2 ? -26 : 0), (s[1] + s[3]) / 2 + (i === 1 ? 20 : i === 3 ? -10 : 4)); });
        for (const o of D.objs) { g.fillStyle = "#1d2840"; g.strokeStyle = COL[o.cond]; g.lineWidth = o === D.sel ? 4 : 3; g.beginPath();
          if (o.type === "circle") g.arc(o.x, o.y, o.r, 0, 2 * Math.PI); else world(o).forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.closePath(); g.fill(); g.stroke();
          if (o === D.sel) { g.setLineDash([5, 4]); g.strokeStyle = "#fff"; g.lineWidth = 1.5; g.beginPath(); g.arc(o.x, o.y, radius(o) + 8, 0, 2 * Math.PI); g.stroke(); g.setLineDash([]); }
          if (o.cond !== "wall") { g.fillStyle = COL[o.cond]; g.font = "600 12px system-ui"; g.textAlign = "center"; g.fillText(LBL[o.cond], o.x, o.y + 4); } }
        if (D.path) { g.strokeStyle = "#fff"; g.lineWidth = 2; g.beginPath(); D.path.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.stroke(); }
      };
      D.render = render;
      const hitObj = (x, y) => { for (let i = D.objs.length - 1; i >= 0; i--) { const o = D.objs[i]; if (o.type === "circle" ? Math.hypot(x - o.x, y - o.y) <= o.r + 8 : inPoly(world(o), x, y) || Math.hypot(x - o.x, y - o.y) < 14) return i; } return -1; };
      const hitSide = (x, y) => { const T = tank(), d = [Math.abs(x - T.x0), Math.abs(y - T.y0), Math.abs(x - T.x1), Math.abs(y - T.y1)], i = d.indexOf(Math.min(...d)); return d[i] < 28 ? i : -1; };
      const inTank = (x, y, pad) => { const T = tank(); return x > T.x0 + pad && x < T.x1 - pad && y > T.y0 + pad && y < T.y1 - pad; };
      const pt = (ev) => { const r = cv.getBoundingClientRect(); return [ev.clientX - r.left, ev.clientY - r.top]; };
      cv.onpointerdown = (ev) => {
        const [x, y] = pt(ev), h = $("funHint"); if (h) h.classList.add("gone");
        if (D.tool === "edge") { const k = hitObj(x, y); if (k >= 0) { const o = D.objs[k]; o.cond = OBJ_CYCLE[(OBJ_CYCLE.indexOf(o.cond) + 1) % OBJ_CYCLE.length]; render(); return; }
          const s = hitSide(x, y); if (s >= 0) { D.sides[s] = SIDE_CYCLE[(SIDE_CYCLE.indexOf(D.sides[s]) + 1) % SIDE_CYCLE.length]; render(); } return; }
        if (D.tool === "erase") { const k = hitObj(x, y); if (k >= 0) { if (D.objs[k] === D.sel) D.sel = null; D.objs.splice(k, 1); render(); ctl(); } return; }
        if (D.tool === "move") { const k = hitObj(x, y); D.sel = k >= 0 ? D.objs[k] : null; if (D.sel) { cv.setPointerCapture(ev.pointerId); D.drag = { mv: true, dx: D.sel.x - x, dy: D.sel.y - y, x0: D.sel.x, y0: D.sel.y }; } render(); ctl(); return; }
        if (!inTank(x, y, 12)) return;
        cv.setPointerCapture(ev.pointerId);
        if (D.tool === "free") { D.path = [[x, y]]; return; }
        D.drag = { x0: x, y0: y, o: shape(D.tool, x, y, 10) }; D.objs.push(D.drag.o); render();
      };
      cv.onpointermove = (ev) => { const [x, y] = pt(ev);
        if (D.path) { const l = D.path[D.path.length - 1]; if (Math.hypot(x - l[0], y - l[1]) > 7 && inTank(x, y, 8)) { D.path.push([x, y]); render(); } return; }
        if (!D.drag) return; const o = D.drag.o || D.sel;
        if (D.drag.mv) { o.x = x + D.drag.dx; o.y = y + D.drag.dy; render(); return; }
        const s = Math.max(8, Math.hypot(x - D.drag.x0, y - D.drag.y0)), n = shape(D.tool, D.drag.x0, D.drag.y0, s); n.rot = o.type === "poly" && D.tool !== "box" ? Math.atan2(y - D.drag.y0, x - D.drag.x0) + (D.tool === "tri" ? Math.PI / 2 : 0) : n.rot;
        Object.assign(o, n); render(); };
      cv.onpointerup = cv.onpointercancel = () => {
        if (D.path) { const P = D.path; D.path = null;
          if (P.length >= 4) { const cx = P.reduce((s, p) => s + p[0], 0) / P.length, cy = P.reduce((s, p) => s + p[1], 0) / P.length, o = { type: "poly", kind: "free", x: cx, y: cy, pts: P.map(([a, b]) => [a - cx, b - cy]), rot: 0, sc: 1, cond: "wall" };
            if (selfX(P)) note("The outline crosses itself: draw a simple loop"); else if (overl(o)) note("Shapes must not overlap"); else { D.objs.push(o); D.sel = o; } }
          render(); ctl(); return; }
        if (!D.drag) return; const d = D.drag; D.drag = null;
        if (d.mv) { if (!fits(D.sel) || overl(D.sel)) { D.sel.x = d.x0; D.sel.y = d.y0; note("It must stay inside the tank and not overlap"); } render(); return; }
        const o = d.o; if (!fits(o) || overl(o)) { D.objs.pop(); note("Shapes must fit in the tank and not overlap"); } else D.sel = o; render(); ctl(); };
      const edit = (f) => { const o = D.sel; if (!o) return; const keep = JSON.stringify(o); f(o); if (!fits(o) || overl(o)) { Object.assign(o, JSON.parse(keep)); note("No room for that"); } render(); };
      const ctl = () => {
        const c = $("funCtl"), S = D.scene, ch = (k, v, items) => `<div class="fun-row"><span class="fl">${k}</span>${items.map(([val, l]) => `<button class="fun-chip ${S[v] === val ? "on" : ""}" data-s="${v}" data-v="${val}">${l}</button>`).join("")}</div>`;
        const pages = [["draw", "Draw"], ["sel", "Selected"], ["scene", "Scene"]];
        let body = "";
        if (D.page === "draw") body = `<div class="fun-row">${[["circle", "● Circle"], ["box", "■ Box"], ["tri", "▲ Triangle"], ["plate", "▬ Plate"], ["free", "✎ Freehand"]].map(([k, l]) => `<button class="fun-chip ${D.tool === k ? "on" : ""}" data-t="${k}">${l}</button>`).join("")}</div>
          <div class="fun-row">${[["move", "✥ Move"], ["edge", "Conditions"], ["erase", "Erase"]].map(([k, l]) => `<button class="fun-chip ${D.tool === k ? "on" : ""}" data-t="${k}">${l}</button>`).join("")}</div>`;
        else if (D.page === "sel") body = D.sel ? `<div class="fun-row"><button class="fun-chip" data-e="big">Bigger</button><button class="fun-chip" data-e="small">Smaller</button><button class="fun-chip" data-e="turn" ${D.sel.type === "circle" ? "disabled" : ""}>Turn 15°</button><button class="fun-chip" data-e="cond">Condition: ${LBL[D.sel.cond]}</button><button class="fun-chip" data-e="del">Delete</button></div>` : `<div class="fun-row"><span class="fl">Tap a shape with ✥ Move to select it</span></div>`;
        else body = ch("Tank", "tank", [["full", "Full"], ["square", "Square"], ["narrow", "Channel"]]) + ch("Show", "field", [["auto", "Auto"], ["speed", "Speed"], ["vort", "Swirl"], ["T", "Heat"]]) + ch("Particles", "particles", [["auto", "Auto"], ["tracers", "Tracers"], ["smoke", "Smoke"], ["none", "Off"]])
          + ch("Colours", "cmap", [["auto", "Auto"], ["fireice", "Fire & ice"], ["aurora", "Aurora"], ["neon", "Neon"], ["lava", "Lava"]]) + ch("Gravity", "gravity", [["auto", "Auto"], ["on", "On"], ["off", "Off"]]);
        c.innerHTML = `<div class="fun-row fun-pages">${pages.map(([k, l]) => `<button class="fun-tab ${D.page === k ? "on" : ""}" data-p="${k}">${l}</button>`).join("")}</div>${body}
          <div class="fun-row"><button class="fun-chip act" id="fdClear">Clear</button><button class="fun-chip act" id="fdSave">Save</button><button class="fun-chip go" id="fdPlay">Play ▶</button></div>`;
        c.querySelectorAll("[data-p]").forEach((b) => b.onclick = () => { D.page = b.dataset.p; ctl(); });
        c.querySelectorAll("[data-t]").forEach((b) => b.onclick = () => { D.tool = b.dataset.t; ctl(); });
        c.querySelectorAll("[data-s]").forEach((b) => b.onclick = () => { const old = D.scene.tank; D.scene[b.dataset.s] = b.dataset.v; if (b.dataset.s === "tank" && old !== D.scene.tank) { const bad = D.objs.filter((o) => !fits(o)); if (bad.length) { D.objs = D.objs.filter((o) => fits(o)); note(`${bad.length} shape(s) didn't fit and were removed`); } } render(); ctl(); });
        c.querySelectorAll("[data-e]").forEach((b) => b.onclick = () => { const a = b.dataset.e;
          if (a === "del") { D.objs = D.objs.filter((o) => o !== D.sel); D.sel = null; render(); ctl(); return; }
          if (a === "cond") { D.sel.cond = OBJ_CYCLE[(OBJ_CYCLE.indexOf(D.sel.cond) + 1) % OBJ_CYCLE.length]; render(); ctl(); return; }
          edit((o) => { if (a === "big") { if (o.type === "circle") o.r *= 1.2; else o.sc = (o.sc || 1) * 1.2; } else if (a === "small") { if (o.type === "circle") o.r = Math.max(6, o.r / 1.2); else o.sc = Math.max(0.2, (o.sc || 1) / 1.2); } else if (a === "turn") o.rot = (o.rot || 0) + Math.PI / 12; }); });
        $("fdClear").onclick = () => { D.objs = []; D.sel = null; render(); ctl(); };
        $("fdSave").onclick = () => { const T = tank(), w = T.x1 - T.x0, h = T.y1 - T.y0, S = Math.min(w, h), list = LS.get(DRAW_KEY, []);
          const name = D.name || `Drawing ${list.length + 1}`, rec = { name, t: Date.now(), sides: D.sides.slice(), scene: Object.assign({}, D.scene),
            objs: D.objs.map((o) => o.type === "circle" ? { type: "circle", x: (o.x - T.x0) / w, y: (o.y - T.y0) / h, r: o.r / S, cond: o.cond } : { type: "poly", kind: o.kind, x: (o.x - T.x0) / w, y: (o.y - T.y0) / h, pts: o.pts.map(([a, b]) => [+(a / S).toFixed(4), +(b / S).toFixed(4)]), rot: o.rot, sc: o.sc, cond: o.cond }) };
          const k = list.findIndex((r) => r.name === name); if (k >= 0) list[k] = rec; else list.unshift(rec); D.name = name;
          note(LS.set(DRAW_KEY, list.slice(0, 12)) ? `Saved as "${name}" (in the Flow & heat scenes)` : "Could not save: storage is full"); };
        $("fdPlay").onclick = () => { const sk = buildDrawn(); if (!sk) return; const S = D.scene, anyHeat = D.sides.concat(D.objs.map((o) => o.cond)).some((q) => q === "hot" || q === "cold");
          const driven = D.sides.includes("inlet") || D.sides.includes("outlet");
          playFlow(sk, { field: S.field !== "auto" ? S.field : anyHeat ? "T" : "vort", particles: S.particles !== "auto" ? S.particles : driven ? "tracers" : "smoke", cmap: S.cmap !== "auto" ? S.cmap : anyHeat ? "fireice" : "neon",
            gravity: S.gravity === "auto" ? anyHeat : S.gravity === "on" }); };
      };
      // the drawing becomes a sketch: 1 px = 0.25 mm, y up
      const buildDrawn = () => {
        const T = tank(), sc = 0.00025, X = (x) => (x - T.x0) * sc, Y = (y) => (T.y1 - y) * sc, sk = FS.newSketch({ system: "mm", over: {} });
        const L = (a, b) => sk.add(new FS.Line(a, b)), cond = (e, c) => { if (c === "inlet") { e.bc.flow = "inlet"; e.bc.flowVal = [0.05, 1]; } else if (c === "outlet") { e.bc.flow = "outlet"; e.bc.flowVal = [0, 0]; } else if (c === "hot" || c === "cold") { e.bc.heat = "temperature"; e.bc.heatVal = [293.15 + (c === "hot" ? 60 : -30), 0]; } return e; };
        const C = [[X(T.x0), Y(T.y1)], [X(T.x0), Y(T.y0)], [X(T.x1), Y(T.y0)], [X(T.x1), Y(T.y1)]];
        cond(L(C[0], C[1]), D.sides[0]); cond(L(C[1], C[2]), D.sides[1]); cond(L(C[2], C[3]), D.sides[2]); cond(L(C[3], C[0]), D.sides[3]);
        for (const o of D.objs) {
          if (o.type === "circle") cond(sk.add(new FS.Circle([X(o.x), Y(o.y)], o.r * sc)), o.cond);
          else { let P = world(o); if (o.kind === "free" && P.length > 40) P = P.filter((_, i) => i % Math.ceil(P.length / 40) === 0); P = P.map(([x, y]) => [X(x), Y(y)]); P.forEach((p, i) => cond(L(p, P[(i + 1) % P.length]), o.cond)); }
        }
        return sk;
      };
      ctl(); render();
    }
    F.openDraw = openDraw;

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

    /* ---------- build your own structure: paint blocks on a grid, pin supports, then play */
    function openStructEditor(st) {
      stopPlay();
      root.innerHTML = `<div class="fun-play"><canvas id="funcv"></canvas><button class="fun-back" id="funBack">‹ Scenes</button>
        <div class="fun-hint" id="funHint">Paint blocks with your finger, pin a few supports, then press Play</div><div class="fun-ctl" id="funCtl"></div></div>`;
      const cv = $("funcv"); F.cv = cv; F.ctx = cv.getContext("2d"); $("funBack").onclick = openHub; resize();
      const availH = F.H - 64 - 210, port = availH > F.W;
      const E = F.draw = st || { W: port ? 24 : 40, H: port ? Math.round(24 * availH / F.W) : Math.round(40 * availH / F.W), tool: "paint", brush: 1, mat: 0.6, grav: 1, cells: null, pins: new Set() };
      E.H = Math.max(10, Math.min(48, E.H)); if (!E.cells) { E.cells = new Uint8Array(E.W * E.H); for (let i = 3; i < E.W - 3; i++) for (let j = Math.floor(E.H * 0.45); j < Math.floor(E.H * 0.45) + 3; j++) E.cells[j * E.W + i] = 1; for (let j = Math.floor(E.H * 0.45); j < Math.floor(E.H * 0.45) + 4; j++) E.pins.add(`3,${j}`); }
      const fit = () => { const s = Math.min((F.W - 24) / E.W, availH / E.H); return { s, ox: (F.W - E.W * s) / 2, oy: 64 + (availH - E.H * s) / 2 }; };
      const MATS = [[1, "Stiff"], [0.6, "Normal"], [0.3, "Soft"], [0.12, "Jelly"]];
      const render = () => { const g = F.ctx, { s, ox, oy } = fit(); g.fillStyle = "#05070d"; g.fillRect(0, 0, F.W, F.H);
        g.fillStyle = "#0b1222"; g.fillRect(ox, oy, E.W * s, E.H * s); g.strokeStyle = "rgba(255,255,255,.06)"; g.lineWidth = 1; g.beginPath();
        for (let i = 0; i <= E.W; i++) { g.moveTo(ox + i * s, oy); g.lineTo(ox + i * s, oy + E.H * s); } for (let j = 0; j <= E.H; j++) { g.moveTo(ox, oy + j * s); g.lineTo(ox + E.W * s, oy + j * s); } g.stroke();
        const hue = { 1: "#7f9cff", 0.6: "#3fb8ff", 0.3: "#46e0b0", 0.12: "#ff7ab8" }[E.mat] || "#3fb8ff";
        g.fillStyle = hue; for (let j = 0; j < E.H; j++) for (let i = 0; i < E.W; i++) if (E.cells[j * E.W + i]) g.fillRect(ox + i * s + 0.5, oy + (E.H - 1 - j) * s + 0.5, s - 1, s - 1);
        g.fillStyle = "#fff"; g.strokeStyle = "#000"; for (const k of E.pins) { const [i, j] = k.split(",").map(Number); const x = ox + i * s, y = oy + (E.H - j) * s; g.beginPath(); g.moveTo(x, y); g.lineTo(x - 6, y + 9); g.lineTo(x + 6, y + 9); g.closePath(); g.fill(); g.stroke(); }
        if (!E.pins.size) { g.fillStyle = "#1a2236"; g.fillRect(ox, oy + E.H * s, E.W * s, 6); g.fillStyle = "rgba(255,255,255,.5)"; g.font = "11px system-ui"; g.textAlign = "center"; g.fillText("no pins: it will fall onto the floor", F.W / 2, oy + E.H * s + 18); } };
      const paint = (X, Y) => { const { s, ox, oy } = fit(), gi = (X - ox) / s, gj = E.H - (Y - oy) / s;
        if (E.tool === "pin" || E.tool === "unpin") { const i = Math.round(gi), j = Math.round(gj); if (i < 0 || j < 0 || i > E.W || j > E.H) return; const k = `${i},${j}`; if (E.tool === "pin") E.pins.add(k); else E.pins.delete(k); render(); return; }
        const r = E.brush - 1, i0 = Math.floor(gi), j0 = Math.floor(gj);
        for (let j = j0 - r; j <= j0 + r; j++) for (let i = i0 - r; i <= i0 + r; i++) if (i >= 0 && j >= 0 && i < E.W && j < E.H) E.cells[j * E.W + i] = E.tool === "paint" ? 1 : 0;
        render(); };
      const pt = (ev) => { const r = cv.getBoundingClientRect(); return [ev.clientX - r.left, ev.clientY - r.top]; };
      cv.onpointerdown = (ev) => { cv.setPointerCapture(ev.pointerId); E.down = true; const h = $("funHint"); if (h) h.classList.add("gone"); paint(...pt(ev)); };
      cv.onpointermove = (ev) => { if (E.down && E.tool !== "pin" && E.tool !== "unpin") paint(...pt(ev)); };
      cv.onpointerup = cv.onpointercancel = () => { E.down = false; };
      const ctl = () => { const c = $("funCtl"), chip = (k, v, l) => `<button class="fun-chip ${E[k] === v ? "on" : ""}" data-k="${k}" data-v="${v}">${l}</button>`;
        c.innerHTML = `<div class="fun-row">${chip("tool", "paint", "▦ Paint")}${chip("tool", "erase", "Erase")}${chip("tool", "pin", "▲ Pin")}${chip("tool", "unpin", "Unpin")}</div>
          <div class="fun-row"><span class="fl">Brush</span>${chip("brush", 1, "1")}${chip("brush", 2, "3")}${chip("brush", 3, "5")}<span class="fl">Gravity</span>${chip("grav", 0, "Off")}${chip("grav", 1, "On")}${chip("grav", 4, "Heavy")}</div>
          <div class="fun-row"><span class="fl">Material</span>${MATS.map(([v, l]) => chip("mat", v, l)).join("")}</div>
          <div class="fun-row"><button class="fun-chip act" id="seClear">Clear</button><button class="fun-chip go" id="sePlay">Play ▶</button></div>`;
        c.querySelectorAll("[data-k]").forEach((b) => b.onclick = () => { E[b.dataset.k] = isNaN(+b.dataset.v) ? b.dataset.v : +b.dataset.v; ctl(); render(); });
        $("seClear").onclick = () => { E.cells.fill(0); E.pins.clear(); render(); };
        $("sePlay").onclick = () => { if (!E.cells.some((v) => v)) { note("Paint some blocks first"); return; }
          // keep only the rows and columns that are used (plus pins), so the body fills the play screen
          const cells = E.cells.slice(), W = E.W, H = E.H, pins = new Set(E.pins), floor = !pins.size;
          const scene = { id: "own", name: "My structure", shape: () => ({ w: W, h: H, gravity: 0.08 * E.grav * (floor ? 2 : 1), stiff: E.mat, soft: E.mat < 0.5, floor,
            solid: (i, j) => !!cells[j * W + i], fixed: (i, j) => pins.has(`${i},${j}`) }) };
          F.ret = () => openStructEditor(E); F.retLabel = "‹ Edit"; openPlay(new StructPlay(scene)); };
      };
      ctl(); render();
    }
    F.openStructEditor = openStructEditor;

    /* ---------- structures */
    function StructPlay(scene) {
      this.scene = scene; this.hint = "Drag the structure with your finger · colour = how hard the material works"; this.cmap = "steel"; this.brk = false; this.grav = 1;
    }
    StructPlay.prototype = {
      init(W, Hh) { this.S = new FS.FunStruct(this.scene.shape()); this.g0 = this.S.gravity; this.S.gravity = this.g0 * this.grav; this.S.breakable = this.brk; this.lut = lutOf(this.cmap); this.fit(W, Hh); },
      fit(W, Hh) {     // the body at rest fills most of the space between the top bar and the controls
        const S = this.S, top = 64, bot = Hh - 195, fw = S.shape.floor ? 3 : 1, s = Math.min(0.86 * W / (S.W * fw), 0.6 * (bot - top) / (S.H * fw));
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
    function MagPlay(scene) { this.scene = scene; this.hint = scene.own ? "Add magnets, coils and steel, or draw your own steel shape" : "Drag magnets, coils and steel · Selected: size, strength, angle"; this.cmap = "aurora"; this.lines = true; this.parts = true; this.tool = null; this.page = scene.own ? "add" : "sel"; }
    MagPlay.prototype = {
      init(W, Hh) {
        const avail = Hh - 215, ar = W / avail, n = 16000, NX = Math.round(Math.sqrt(n * ar)), NY = Math.round(n / NX);
        this.M = new FS.FunMag(NX, NY); this.scene.make(this.M, NX, NY); this.lut = lutOf(this.cmap); this.T = fitGrid(NX, NY, W, avail, false, 6); this.T.oy += 50;
        this.bmax = 0.2; this.P = new Float32Array(900 * 3); for (let i = 0; i < 900; i++) this.spawn(i); this.sel = this.M.objs[0] || null;
        for (let k = 0; k < 8; k++) this.M.relax(40);
      },
      resized(W, Hh) { const M = this.M; this.T = fitGrid(M.NX, M.NY, W, Hh - 215, false, 6); this.T.oy += 50; },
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
      down(X, Y) { const [x, y] = this.T.s2g(X, Y);
        if (this.tool === "draw") { this.path = [[x, y]]; return; }
        const o = this.M.pick(x, y); if (o) { const ch = o !== this.sel; this.sel = o; this.drag = { o, dx: o.x - x, dy: o.y - y }; if (ch && this.page === "sel") F.buildCtl(); } },
      move(X, Y) { if (this.path) { const [x, y] = this.T.s2g(X, Y), l = this.path[this.path.length - 1]; if (Math.hypot(x - l[0], y - l[1]) > 0.8) this.path.push([x, y]); return; }
        if (!this.drag) return; const [x, y] = this.T.s2g(X, Y), o = this.drag.o; o.x = clamp(x + this.drag.dx, 2, this.M.NX - 2); o.y = clamp(y + this.drag.dy, 2, this.M.NY - 2); this.M.dirty = true; },
      up() { this.drag = null;
        if (this.path) { const P = this.path; this.path = null; if (P.length < 4) return; const cx = P.reduce((a, p) => a + p[0], 0) / P.length, cy = P.reduce((a, p) => a + p[1], 0) / P.length;
          const o = { type: "steel", x: cx, y: cy, pts: P.map(([a, b]) => [a - cx, b - cy]), rot: 0 }; this.M.add(o); this.sel = o; this.tool = null; this.page = "sel"; F.buildCtl(); } },
      draw(g, W, Hh) {
        const M = this.M, T = this.T, NX = M.NX, NY = M.NY, B = M.B, bm = this.bmax;
        g.fillStyle = "#04060c"; g.fillRect(0, 0, W, Hh);
        const off = fieldImage(this, NX, NY, (k) => Math.pow(B[k] / bm, 0.5), this.lut, 0, 1, [0, 0, 0]); blitGrid(g, off, T, NX, NY);
        if (this.lines) this.contours(g);
        // particles
        g.fillStyle = "rgba(255,255,255,.85)"; const P = this.P;
        if (this.parts) for (let i = 0; i < 900; i++) { const [X, Y] = T.g2s(P[3 * i], P[3 * i + 1]); g.fillRect(X - 0.8, Y - 0.8, 1.6, 1.6); }
        if (this.path) { g.strokeStyle = "#fff"; g.lineWidth = 2; g.beginPath(); this.path.forEach(([x, y], i) => { const [X, Y] = T.g2s(x, y); if (i) g.lineTo(X, Y); else g.moveTo(X, Y); }); g.stroke(); }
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
          if (o.type === "steel" && o.pts) { g.fillStyle = "rgba(150,160,172,.75)"; g.strokeStyle = sel ? "#fff" : "rgba(0,0,0,.6)"; g.lineWidth = sel ? 2.5 : 1; g.beginPath(); o.pts.forEach(([px, py], i) => i ? g.lineTo(px * s, -py * s) : g.moveTo(px * s, -py * s)); g.closePath(); g.fill(); g.stroke(); g.restore(); return; }
          if (o.type === "steel") { g.fillStyle = "rgba(150,160,172,.75)"; g.fillRect(-w / 2, -h / 2, w, h); }
          else { const a = o.ang - (o.rot || 0), ca = Math.cos(a), sa = -Math.sin(a), gr = g.createLinearGradient(-ca * Math.max(w, h) / 2, -sa * Math.max(w, h) / 2, ca * Math.max(w, h) / 2, sa * Math.max(w, h) / 2);
            gr.addColorStop(0, "#2f6bff"); gr.addColorStop(0.5, "#ddd"); gr.addColorStop(0.5001, "#ddd"); gr.addColorStop(1, "#ff3b3b"); g.fillStyle = gr; g.fillRect(-w / 2, -h / 2, w, h);
            // N and S inside the magnet, a quarter of the way from the centre along the magnetisation, when they fit
            const ext = Math.abs(ca) * w + Math.abs(sa) * h, side = Math.abs(sa) * w + Math.abs(ca) * h, fs = Math.min(side * 0.55, ext * 0.32, 22), r = ext * 0.27;
            g.fillStyle = "#fff"; g.font = `700 ${fs}px system-ui`; g.textAlign = "center"; g.textBaseline = "middle";
            if (fs >= 9) { g.fillText("N", ca * r, sa * r); g.fillText("S", -ca * r, -sa * r); } }
          g.strokeStyle = sel ? "#fff" : "rgba(0,0,0,.6)"; g.lineWidth = sel ? 2.5 : 1; g.strokeRect(-w / 2, -h / 2, w, h); }
        g.restore();
      },
      pages() { const o = this.sel, deg = (a) => Math.round(((a || 0) * 180 / Math.PI + 540) % 360 - 180);
        return [
          { k: "add", label: "Add", rows: [{ type: "acts", pause: false, items: [["add_magnet", "+ Magnet"], ["add_coil", "+ Coil"], ["add_steel", "+ Steel"], ["draw", this.tool === "draw" ? "✎ Drawing: drag on the screen" : "✎ Draw steel", this.tool === "draw" ? "on" : ""]] },
            { type: "acts", items: [["reset", this.scene.own ? "Clear all" : "Reset"]] }] },
          { k: "sel", label: "Selected", rows: o ? [
            { type: "slider", key: "size", label: "Size", min: 0.4, max: 2.5, step: 0.05, value: o.k || 1, fmt: (v) => v.toFixed(2) + "×" },
            o.type === "magnet" ? { type: "slider", key: "str", label: "Strength", min: 0.2, max: 2, step: 0.05, value: o.s == null ? 1 : o.s, fmt: (v) => v.toFixed(2) }
              : o.type === "coil" ? { type: "slider", key: "cur", label: "Current", min: -3, max: 3, step: 0.1, value: o.I || 1, fmt: (v) => (v > 0 ? "+" : "") + v.toFixed(1) + (v >= 0 ? " ⊙" : " ⊗") } : { type: "text", text: "Steel guides the field lines" },
            o.type === "coil" ? { type: "text", text: "⊙ current out of the screen · ⊗ into it" } : { type: "slider", key: "ang", label: "Angle", min: -180, max: 180, step: 5, value: deg(o.rot), fmt: (v) => v + "°" },
            { type: "acts", pause: false, items: [["flip", o.type === "coil" ? "Reverse current" : o.type === "magnet" ? "Flip N/S" : "Turn 90°"], ["copy", "Copy"], ["del", "Delete"]] }]
            : [{ type: "text", text: "Tap a magnet, coil or steel piece to select it" }] },
          { k: "view", label: "View", rows: [
            { type: "chips", key: "lines", label: "Field lines", value: this.lines ? 1 : 0, items: [[1, "On"], [0, "Off"]] },
            { type: "chips", key: "parts", label: "Particles", value: this.parts ? 1 : 0, items: [[1, "On"], [0, "Off"]] },
            { type: "chips", key: "cmap", label: "Colours", value: this.cmap, items: [["aurora", "Aurora"], ["neon", "Neon"], ["steel", "Steel"], ["lava", "Lava"]] }] }]; },
      base(o) { if (!o._b) o._b = { w: o.w, h: o.h, r: o.r, pts: o.pts && o.pts.map((p) => p.slice()) }; return o._b; },
      set(k, v) { const M = this.M, o = this.sel;
        if (k === "lines") this.lines = !!v; else if (k === "parts") this.parts = !!v; else if (k === "cmap") { this.cmap = v; this.lut = lutOf(v); }
        else if (o && k === "size") { const b = this.base(o); o.k = v; if (o.type === "coil") o.r = b.r * v; else if (o.pts) o.pts = b.pts.map(([a, c]) => [a * v, c * v]); else { o.w = b.w * v; o.h = b.h * v; } M.dirty = true; }
        else if (o && k === "str") { o.s = v; M.dirty = true; } else if (o && k === "cur") { o.I = Math.abs(v) < 0.05 ? 0.05 : v; M.dirty = true; }
        else if (o && k === "ang") { const a = v * Math.PI / 180; if (o.type === "magnet") o.ang = o.ang - (o.rot || 0) + a; o.rot = a; M.dirty = true; } },
      act(a) { const M = this.M, o = this.sel, s = Math.min(M.NX, M.NY) * 0.16;
        if (a.startsWith("add_")) { const t = a.slice(4), n = t === "coil" ? { type: "coil", x: M.NX / 2, y: M.NY / 2, r: s * 0.22, I: 1 } : { type: t, x: M.NX / 2, y: M.NY / 2, w: s, h: s * 0.4, ang: 0, rot: 0 };
          n.x += (Math.random() - 0.5) * s; n.y += (Math.random() - 0.5) * s; M.add(n); this.sel = n; this.page = "sel"; }
        else if (a === "draw") this.tool = this.tool === "draw" ? null : "draw";
        else if (a === "flip" && o) { if (o.type === "coil") o.I = -(o.I || 1); else if (o.type === "magnet") o.ang += Math.PI; else o.rot = (o.rot || 0) + Math.PI / 2; M.dirty = true; }
        else if (a === "copy" && o) { const c = JSON.parse(JSON.stringify(o)); c.x = clamp(o.x + s * 0.5, 2, M.NX - 2); c.y = clamp(o.y - s * 0.3, 2, M.NY - 2); M.add(c); this.sel = c; }
        else if (a === "del" && o) { M.objs = M.objs.filter((x) => x !== o); this.sel = null; M.dirty = true; }
        else if (a === "reset") { M.objs = []; M.A.fill(0); this.scene.make(M, M.NX, M.NY); this.sel = M.objs[0] || null; M.dirty = true; } },
    };

    /* ---------- supersonic */
    function GasPlay(scene) { this.scene = scene; this.hint = scene.own ? "Pick Draw, Wedge, Ball or Plate and add bodies to the live flow" : "Drag the body · Body: angle of attack and size · Flow: Mach"; this.view = "schlieren"; this.mach = scene.mach; this.tool = scene.own ? "draw" : "move"; this.page = scene.own ? "draw" : "flow"; this.walls = false; }
    GasPlay.prototype = {
      init(W, Hh) {
        const avail = Hh - 215, rot = avail > W * 1.15, long = rot ? avail : W, short = rot ? W : avail, n = 9000, NX = Math.round(Math.sqrt(n * long / short)), NY = Math.round(n / NX);
        this.G = new FS.FunGas(NX, NY, this.mach); this.scene.make(this.G, NX, NY); this.T = fitGrid(NX, NY, W, avail, rot, 4); this.T.oy += 50; this.buf = new Float32Array(NX * NY); this.smax = 1;
        this.luts = { schlieren: lutOf("schlieren"), mach: lutOf("neon"), p: lutOf("lava") };
      },
      resized(W, Hh) { const G = this.G; this.T = fitGrid(G.NX, G.NY, W, Hh - 215, Hh - 215 > W * 1.15, 4); this.T.oy += 50; },
      step(dt) { const t0 = performance.now(); let n = 0; while (n < 6 && (n < 1 || performance.now() - t0 < 9)) { this.G.step(); n++; } },
      // re-rasterise the bodies; cells that stop being solid restart from the free stream
      reras() { const G = this.G, old = G.solid.slice(); G.rasterize(); const q = G.inf(); for (let k = 0; k < old.length; k++) if (old[k] && !G.solid[k]) for (let c = 0; c < 4; c++) G.U[c][k] = q[c]; },
      shape(b) { if (!b.pts0) { b.pts0 = b.pts.map((p) => p.slice()); b.ang = 0; b.k = 1; } const c = Math.cos(-b.ang), sn = Math.sin(-b.ang); b.pts = b.pts0.map(([x, y]) => [b.k * (x * c - y * sn), b.k * (x * sn + y * c)]); this.reras(); },
      newBody(kind, x, y, P) { const G = this.G, L = G.NX * 0.2; let pts;
        if (kind === "wedge") pts = [[0, 0], [L, Math.tan(12 * Math.PI / 180) * L], [L, -Math.tan(12 * Math.PI / 180) * L]];
        else if (kind === "ball") { const r = G.NY * 0.09; pts = []; for (let k = 0; k < 24; k++) pts.push([r * Math.cos(k * Math.PI / 12), r * Math.sin(k * Math.PI / 12)]); }
        else if (kind === "plate") pts = [[-L * 0.5, -1.2], [L * 0.5, -1.2], [L * 0.5, 1.2], [-L * 0.5, 1.2]];
        else { const cx = P.reduce((a, p) => a + p[0], 0) / P.length, cy = P.reduce((a, p) => a + p[1], 0) / P.length; pts = P.map(([a, c]) => [a - cx, c - cy]); x = cx; y = cy; }
        const b = { x: clamp(x, 3, G.NX * 0.85), y: clamp(y, 3, G.NY - 3), pts }; G.bodies.push(b); this.shape(b); this.sel = b; this.page = "body"; F.buildCtl(); },
      down(X, Y) { const [x, y] = this.T.s2g(X, Y), G = this.G;
        if (this.tool === "draw") { this.path = [[x, y]]; return; }
        if (this.tool === "wedge" || this.tool === "ball" || this.tool === "plate") { this.newBody(this.tool, x, y); return; }
        const b = G.pick(x, y);
        if (this.tool === "erase") { if (b) { G.bodies = G.bodies.filter((q) => q !== b); if (this.sel === b) this.sel = null; this.reras(); F.buildCtl(); } return; }
        if (b) { const ch = b !== this.sel; this.sel = b; this.drag = { b, dx: b.x - x, dy: b.y - y }; if (ch && this.page === "body") F.buildCtl(); } },
      move(X, Y) { const [x, y] = this.T.s2g(X, Y);
        if (this.path) { const l = this.path[this.path.length - 1]; if (Math.hypot(x - l[0], y - l[1]) > 1) this.path.push([x, y]); return; }
        if (!this.drag) return; const b = this.drag.b, G = this.G; b.x = clamp(x + this.drag.dx, 3, G.NX * 0.85); if (!G.floor) b.y = clamp(y + this.drag.dy, 3, G.NY - 3); this.reras(); },
      up() { this.drag = null; if (this.path) { const P = this.path; this.path = null; if (P.length >= 4) this.newBody("free", 0, 0, P); } },
      draw(g, W, Hh) {
        const G = this.G, T = this.T, f = G.field(this.view, this.buf); let lo = 0, hi = 1;
        if (this.view === "schlieren") { let m = 0; for (let k = 0; k < f.length; k++) if (f[k] > m) m = f[k]; this.smax += (Math.max(0.05, m) - this.smax) * 0.2; hi = this.smax * 0.35; }
        else if (this.view === "mach") { lo = 0; hi = this.mach * 1.05; }
        else { lo = 0.5; hi = 1 + 0.9 * this.mach * this.mach; }
        g.fillStyle = "#05070d"; g.fillRect(0, 0, W, Hh);
        const off = fieldImage(this, G.NX, G.NY, (k) => f[k], this.luts[this.view], lo, hi, [40, 44, 52]); blitGrid(g, off, T, G.NX, G.NY);
        g.fillStyle = "rgba(255,255,255,.9)"; g.font = "700 15px system-ui"; g.textAlign = "left"; g.fillText(`Mach ${this.mach.toFixed(1)}`, 14, 76);
        g.font = "11px system-ui"; g.fillStyle = "rgba(255,255,255,.6)"; g.fillText(T.rot ? "flow ↑" : "flow →", 14, 92);
        if (this.path) { g.strokeStyle = "#ff3d7f"; g.lineWidth = 2.5; g.beginPath(); this.path.forEach(([x, y], i) => { const [X, Y] = T.g2s(x, y); if (i) g.lineTo(X, Y); else g.moveTo(X, Y); }); g.stroke(); }
        if (this.sel && G.bodies.includes(this.sel)) { const [X, Y] = T.g2s(this.sel.x, this.sel.y); g.strokeStyle = "rgba(255,61,127,.9)"; g.lineWidth = 2; g.beginPath(); g.arc(X, Y, 6, 0, 7); g.stroke(); }
        legend(g, W, this.luts[this.view], { schlieren: "Schlieren (density gradient)", mach: "Mach number", p: "Pressure" }[this.view], this.view === "schlieren" ? "" : "low", this.view === "schlieren" ? "" : "high");
      },
      pages() { const b = this.sel && this.G.bodies.includes(this.sel) ? this.sel : null, tl = (k, l) => [k, l, this.tool === k ? "on" : ""];
        return [
          { k: "draw", label: "Draw", rows: [{ type: "acts", pause: false, items: [tl("move", "✥ Move"), tl("draw", "✎ Draw"), tl("wedge", "◀ Wedge"), tl("ball", "● Ball"), tl("plate", "▬ Plate"), tl("erase", "Erase")] },
            { type: "acts", items: [["clear", "Clear bodies"], ["reset", "Reset flow"]] }] },
          { k: "body", label: "Body", rows: b ? [
            { type: "slider", key: "aoa", label: "Angle of attack", min: -40, max: 40, step: 1, value: Math.round((b.ang || 0) * 180 / Math.PI), fmt: (v) => v + "°" },
            { type: "slider", key: "size", label: "Size", min: 0.4, max: 2.5, step: 0.05, value: b.k || 1, fmt: (v) => v.toFixed(2) + "×" },
            { type: "acts", pause: false, items: [["delbody", "Delete body"]] }] : [{ type: "text", text: "Tap a body (✥ Move) to select it" }] },
          { k: "flow", label: "Flow", rows: [
            { type: "slider", key: "mach", label: "Mach", min: 1.2, max: 6, step: 0.1, value: this.mach, fmt: (v) => v.toFixed(1) },
            { type: "chips", key: "view", label: "Show", value: this.view, items: [["schlieren", "Schlieren"], ["mach", "Mach"], ["p", "Pressure"]] },
            { type: "chips", key: "walls", label: "Tunnel walls", value: this.G.walls ? 1 : 0, items: [[0, "Open"], [1, "Walls"]] },
            { type: "acts", items: [["reset", "Reset flow"]] }] }]; },
      set(k, v) { const b = this.sel;
        if (k === "mach") { this.mach = v; this.G.setMach(v); } else if (k === "view") this.view = v; else if (k === "walls") this.G.walls = !!v;
        else if (b && k === "aoa") { if (!b.pts0) this.shape(b); b.ang = v * Math.PI / 180; this.shape(b); } else if (b && k === "size") { if (!b.pts0) this.shape(b); b.k = v; this.shape(b); } },
      act(a) { const G = this.G;
        if (["move", "draw", "wedge", "ball", "plate", "erase"].includes(a)) this.tool = a;
        else if (a === "clear") { G.bodies = []; this.sel = null; this.reras(); }
        else if (a === "delbody" && this.sel) { G.bodies = G.bodies.filter((q) => q !== this.sel); this.sel = null; this.reras(); }
        else if (a === "reset") { G.fill(); G.setMach(this.mach); } },
    };

    return F;
  }
  FS.FunMode = FunMode;
  FS.FUN_SCENES = SCENES;
})(FS);
