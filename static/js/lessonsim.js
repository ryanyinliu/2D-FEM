/* Copyright (c) 2026 Ryan Liu. All rights reserved. Multiphysics Studio Student - proprietary; see LICENSE.md.
   Copying, redistributing or reselling this file or the app is prohibited without written permission. */
/* Lesson simulations: the light simulation package for the education side.
   A teacher picks a ready-made study (or sends one over from the Simulation screen), sets its values, solves it on a
   coarse "lesson" mesh with the app's own solvers (a second or two), reviews the result and drops it into a lesson
   step, a problem statement or a solution. What goes into the lesson is a small snapshot (triangles + a few fields at
   the vertices, in display units), so students open it instantly and offline; a template can also be re-solved live
   when the student moves its slider.
   Teachers can pin labels taken from the result (a value at a point, the maximum, the minimum) and set "the answer"
   for one label: the field is then scaled so that label shows the teacher's value, and every label and the colour
   scale follow (k = answer / simulation value, shown to the teacher).
   Core (this part): FS.LESSON_SIMS, FS.runLessonSim, FS.simSnapshot, FS.simValue - no DOM. */
var FS = (typeof FS !== "undefined") ? FS : {};
(function () {
  const MPa = 1e6, MU0 = 4e-7 * Math.PI, D2R = Math.PI / 180;
  const sig = (v, n) => (v === 0 || !isFinite(v)) ? (isFinite(v) ? 0 : null) : +v.toPrecision(n || 4);

  // how each solver field is shown: label, unit, conversion from SI
  const DISP = {
    vm: ["von Mises stress", "MPa", (v) => v / MPa], sxx: ["Stress σx", "MPa", (v) => v / MPa], syy: ["Stress σy", "MPa", (v) => v / MPa], sxy: ["Shear stress τxy", "MPa", (v) => v / MPa],
    s1: ["Max principal stress", "MPa", (v) => v / MPa], s2: ["Min principal stress", "MPa", (v) => v / MPa], stt: ["Out-of-plane stress", "MPa", (v) => v / MPa], sf: ["Safety factor", "", (v) => v],
    disp: ["Displacement", "mm", (v) => v * 1e3], ux: ["x-displacement", "mm", (v) => v * 1e3], uy: ["y-displacement", "mm", (v) => v * 1e3],
    speed: ["Flow speed", "m/s", (v) => v], u: ["x-velocity", "m/s", (v) => v], v: ["y-velocity", "m/s", (v) => v], p: ["Pressure", "Pa", (v) => v], vort: ["Vorticity", "1/s", (v) => v], diss: ["Energy loss", "W/m³", (v) => v],
    T: ["Temperature", "°C", (v) => v - 273.15], mach: ["Mach number", "", (v) => v], rho: ["Density", "kg/m³", (v) => v], pt: ["Total pressure", "Pa", (v) => v], schlieren: ["Schlieren", "", (v) => v],
    bmag: ["Magnetic field |B|", "T", (v) => v], bx: ["Bx", "T", (v) => v], by: ["By", "T", (v) => v], az: ["Flux potential A", "Wb/m", (v) => v], jz: ["Current density", "A/mm²", (v) => v / 1e6],
  };
  FS.SIM_DISP = DISP;
  const KIND_FIELDS = {
    struct: ["vm", "sxx", "syy", "sxy", "s1", "disp"], flow: ["speed", "p", "u", "v", "vort"], heat: ["T"], flowheat: ["speed", "T", "p"],
    mag: ["bmag", "bx", "by"], gas: ["mach", "p", "rho", "T", "speed"],
  };
  FS.simKindOf = (sk) => (sk.physics.mag && sk.physics.mag.on) ? "mag" : (sk.physics.struct && sk.physics.struct.on) ? "struct" : (sk.physics.comp && sk.physics.comp.on) ? "gas" : sk.physics.solveFlow === false ? "heat" : sk.physics.solveHeat ? "flowheat" : "flow";
  FS.simFieldsFor = (kind) => KIND_FIELDS[kind] || [];

  /* solve a sketch with the right solver; h = target element size (coarse for lessons) */
  FS.quickSolve = async function (sk, h, log) {
    const msh = await FS.meshSketch(sk, h || sk.physics.h), fe = FS.buildFEMesh(sk, msh), kind = FS.simKindOf(sk), L = log || (() => {});
    const s = kind === "mag" ? new FS.MagSolver(fe, sk, L) : kind === "struct" ? new FS.StructSolver(fe, sk, L) : kind === "gas" ? new FS.CompSolver(fe, sk, L) : new FS.Solver(fe, sk, L);
    await s.solve(); return { s, fe, kind };
  };

  /* snapshot of a solved model: vertices, triangles of the solved region, chosen fields at the vertices (display units)
     opts: { fields: [key | {key, label, unit, f(nodal, i)}], main, title, lu: "mm"|"cm"|"m", sy: stretch in y, probes, model, extra } */
  FS.simSnapshot = function (fe, s, sk, kind, opts) {
    opts = opts || {}; const nv = fe.nv, X = fe.X, conn = fe.conn, nt = fe.nt;
    const raw = {}; const get = (k) => raw[k] || (raw[k] = s.field(k));
    // which triangles are part of the solved region: a finite main-field value at all three corners
    const want = (opts.fields || FS.simFieldsFor(kind)).map((f) => typeof f === "string" ? { key: f } : f);
    const mainKey = opts.main || want[0].key, mainF = want.find((f) => f.key === mainKey) || want[0];
    const mainVals = mainF.f ? null : get(mainF.key), keep = [];
    const lsv = { mm: 1000, cm: 100, m: 1 }[opts.lu || "m"] || 1, vw = opts.view && opts.view.map((v) => v / lsv), mx = vw ? 0.12 * (vw[2] - vw[0]) : 0, my = vw ? 0.12 * (vw[3] - vw[1]) : 0;
    const inView = (n) => !vw || (X[2 * n] > vw[0] - mx && X[2 * n] < vw[2] + mx && X[2 * n + 1] > vw[1] - my && X[2 * n + 1] < vw[3] + my);
    for (let e = 0; e < nt; e++) { let ok = true, seen = false; for (let k = 0; k < 3; k++) { const n = conn[6 * e + k]; if (mainVals && !isFinite(mainVals[n])) ok = false; if (inView(n)) seen = true; } if (ok && seen) keep.push(e); }
    const map = new Int32Array(nv).fill(-1), Vi = []; let n = 0;
    for (const e of keep) for (let k = 0; k < 3; k++) { const v = conn[6 * e + k]; if (map[v] < 0) { map[v] = n++; Vi.push(v); } }
    const lu = opts.lu || "m", ls = { mm: 1000, cm: 100, m: 1 }[lu] || 1;
    const V = []; for (const v of Vi) V.push(sig(X[2 * v] * ls, 5), sig(X[2 * v + 1] * ls, 5));
    const T = []; for (const e of keep) for (let k = 0; k < 3; k++) T.push(map[conn[6 * e + k]]);
    const f = {}, fl = {};
    const nodal = { get, at: (k, v) => get(k)[v] };
    for (const F of want) {
      const d = DISP[F.key] || [F.key, "", (x) => x], conv = F.f ? (x) => x : d[2];
      f[F.key] = Vi.map((v) => sig(conv(F.f ? F.f(nodal, v, X[2 * v], X[2 * v + 1]) : get(F.key)[v]), 4));
      fl[F.key] = { label: F.label || d[0], unit: F.unit != null ? F.unit : d[1] };
    }
    // motion for the animation: velocity (flow, gas), displacement (structures), flux potential (magnets), none (heat)
    let vec = null;
    if (kind === "flow" || kind === "flowheat" || kind === "gas") { vec = "uv"; f._u = Vi.map((v) => sig(get("u")[v], 3)); f._v = Vi.map((v) => sig(get("v")[v], 3)); }
    else if (kind === "struct") { vec = "disp"; f._u = Vi.map((v) => sig(get("ux")[v] * ls, 3)); f._v = Vi.map((v) => sig(get("uy")[v] * ls, 3)); }
    else if (kind === "mag") { vec = "az"; f._a = Vi.map((v) => sig(get("az")[v], 4)); }
    else if (kind === "heat") { vec = "grad"; }
    return Object.assign({ v: 1, kind, title: opts.title || "Simulation", lu, sy: opts.sy || 1, V, T, f, fl, main: mainKey, vec, nv: n, nt: keep.length,
      probes: opts.probes || {}, model: opts.model || "" }, opts.extra || {});
  };

  /* value of field key at (x, y) in snapshot units (x, y in the snapshot's length unit); NaN outside */
  FS.simLocator = function (snap) {
    if (snap._loc) return snap._loc;
    const V = snap.V, T = snap.T, nt = T.length / 3; let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < V.length; i += 2) { x0 = Math.min(x0, V[i]); x1 = Math.max(x1, V[i]); y0 = Math.min(y0, V[i + 1]); y1 = Math.max(y1, V[i + 1]); }
    const G = Math.max(8, Math.min(120, Math.round(Math.sqrt(nt / 2)))), cw = (x1 - x0) / G || 1, ch = (y1 - y0) / G || 1, cells = Array.from({ length: G * G }, () => []);
    for (let t = 0; t < nt; t++) {
      const a = T[3 * t], b = T[3 * t + 1], c = T[3 * t + 2], xs = [V[2 * a], V[2 * b], V[2 * c]], ys = [V[2 * a + 1], V[2 * b + 1], V[2 * c + 1]];
      const i0 = Math.max(0, Math.floor((Math.min(...xs) - x0) / cw)), i1 = Math.min(G - 1, Math.floor((Math.max(...xs) - x0) / cw)), j0 = Math.max(0, Math.floor((Math.min(...ys) - y0) / ch)), j1 = Math.min(G - 1, Math.floor((Math.max(...ys) - y0) / ch));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) cells[j * G + i].push(t);
    }
    const find = (x, y) => {
      const i = Math.min(G - 1, Math.floor((x - x0) / cw)), j = Math.min(G - 1, Math.floor((y - y0) / ch)); if (i < 0 || j < 0 || x > x1 + 1e-9 * (x1 - x0 + 1) || y > y1 + 1e-9 * (y1 - y0 + 1)) return null;
      for (const t of cells[j * G + i]) { const a = T[3 * t], b = T[3 * t + 1], c = T[3 * t + 2], ax = V[2 * a], ay = V[2 * a + 1], bx = V[2 * b], by = V[2 * b + 1], cx = V[2 * c], cy = V[2 * c + 1];
        const det = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy); if (!det) continue;
        const l1 = ((by - cy) * (x - cx) + (cx - bx) * (y - cy)) / det, l2 = ((cy - ay) * (x - cx) + (ax - cx) * (y - cy)) / det, l3 = 1 - l1 - l2;
        if (l1 >= -1e-6 && l2 >= -1e-6 && l3 >= -1e-6) return [a, b, c, l1, l2, l3]; }
      return null; };
    Object.defineProperty(snap, "_loc", { value: { find, box: [x0, y0, x1, y1] }, enumerable: false, configurable: true });
    return snap._loc;
  };
  FS.simValue = function (snap, key, x, y) {
    const L = FS.simLocator(snap).find(x, y), F = snap.f[key]; if (!L || !F) return NaN;
    const v = L[3] * F[L[0]] + L[4] * F[L[1]] + L[5] * F[L[2]]; return v;
  };
  FS.simExtreme = function (snap, key, which, view) {   // [x, y, value] of the largest (or smallest) vertex value
    const F = snap.f[key], vw = view || snap.view, V = snap.V; let bi = -1;   // (only where the picture shows it)
    for (let i = 0; i < F.length; i++) if (F[i] != null && isFinite(F[i]) && (!vw || (V[2 * i] >= vw[0] && V[2 * i] <= vw[2] && V[2 * i + 1] >= vw[1] && V[2 * i + 1] <= vw[3])) && (bi < 0 || (which === "min" ? F[i] < F[bi] : F[i] > F[bi]))) bi = i;
    return bi < 0 ? null : [snap.V[2 * bi], snap.V[2 * bi + 1], F[bi]];
  };
  // range of a field (vertex values)
  FS.simRange = function (snap, key) { let lo = Infinity, hi = -Infinity; for (const v of snap.f[key] || []) if (v != null && isFinite(v)) { if (v < lo) lo = v; if (v > hi) hi = v; } return [lo, hi]; };

  /* ------------------------------------------------------------------ ready-made studies for lessons */
  const mat = (id) => FS.matCopy(FS.matById(id));
  const newSk = (outer, inner) => { const sk = FS.newSketch({ system: "si", over: {} }); sk.regionDefaults.outer = outer; sk.regionDefaults.inner = inner || mat("void"); return sk; };
  const hoop = (n, v, x, y) => { const r = Math.hypot(x, y) || 1, c = x / r, s = y / r, sx = n.at("sxx", v), sy = n.at("syy", v), t = n.at("sxy", v); return (sx * s * s + sy * c * c - 2 * t * s * c) / MPa; };
  // choices a teacher can make in a study's setup (shown as chips, not sliders)
  const SOLIDS = [["glass", "Fibreglass"], ["steel", "Steel"], ["al6061", "Aluminium"], ["ti", "Titanium"], ["pmma", "Acrylic"]];
  const solid = (id) => id === "glass" ? Object.assign(mat("steel"), { id: "glass", name: "Fibreglass", E: 10e9, nu: 0.3, rho: 1900 }) : mat(id);
  const solidName = (id) => (SOLIDS.find((x) => x[0] === id) || [, id])[1];
  const FLUIDS = [["water", "Water"], ["oil", "Engine oil"], ["air", "Air"]];
  const fluidName = (id) => (FLUIDS.find((x) => x[0] === id) || [, id])[1];
  const nuOf = (id) => { try { const p = FS.matProps(mat(id), 293.15); return p.mu / p.rho; } catch (e) { return 1e-6; } };
  const mkMag = () => { const sk = FS.newSketch({ system: "si", over: {} }); sk.regionDefaults.outer = mat("air"); sk.regionDefaults.inner = mat("air"); sk.physics.solveFlow = false; sk.physics.solveHeat = false; return sk; };

  FS.LESSON_SIMS = {
    beam: { name: "Cantilever beam", cat: "struct", about: "A board clamped at one end with a load at the tip: bending stress, tension on top, compression below.",
      params: [{ k: "F", label: "Load F", min: 50, max: 3000, step: 10, def: 700, unit: "N" }, { k: "L", label: "Length L", min: 0.5, max: 3, step: 0.1, def: 2, unit: "m" }, { k: "h", label: "Thickness h", min: 20, max: 100, step: 1, def: 40, unit: "mm" },
        { k: "b", label: "Width b", min: 0.05, max: 1, step: 0.01, def: 0.5, unit: "m" },
        { k: "mat", label: "Material", choice: SOLIDS, def: "glass" }, { k: "load", label: "Load", choice: [["tip", "At the tip"], ["spread", "Spread along the top"]], def: "tip" }],
      build(P) { const sk = newSk(solid(P.mat)), h = P.h / 1000, [, r, t, l] = FS.rectangle(sk, 0, -h / 2, P.L, h / 2);
        l.bc.sbc = "fixed"; if (P.load === "spread") { t.bc.sbc = "pressure"; t.bc.sval = [P.F / (P.L * P.b), 0]; } else { r.bc.sbc = "force"; r.bc.sval = [0, -P.F]; }
        sk.physics.struct = { on: true, model: "stress", thickness: P.b }; return { sk, h: Math.max(h / 3, P.L / 90) }; },
      fields: ["sxx", "vm", "disp"], lu: "m", sy: (P) => Math.max(1, Math.round(0.12 * P.L / (P.h / 1000))),
      probes: (P) => ({ "clamp, top surface": [0.03 * P.L, 0.97 * P.h / 2000], "tip": [0.995 * P.L, 0], "middle, top surface": [P.L / 2, 0.97 * P.h / 2000] }),
      hand: (P) => P.load === "spread" ? { probe: "clamp, top surface", field: "sxx", value: 3 * P.F * P.L / (P.b * (P.h / 1000) ** 2) / MPa, unit: "MPa", tex: "\\sigma = \\frac{6M}{bh^2},\\ M = \\frac{FL}{2}" }
        : { probe: "clamp, top surface", field: "sxx", value: 6 * P.F * P.L / (P.b * (P.h / 1000) ** 2) / MPa, unit: "MPa", tex: "\\sigma = \\frac{6FL}{bh^2}" },
      model: (P) => `Plane stress, ${P.L} m × ${P.h} mm ${solidName(P.mat).toLowerCase()} board, ${P.b} m wide, clamped at the left, ${P.F} N ${P.load === "spread" ? "spread evenly along the top" : "at the tip"}. Drawn thicker so it can be seen.` },
    pipe: { name: "Pipe under pressure", cat: "struct", about: "A quarter of a pipe wall with gas pressure inside: hoop stress around the circumference.",
      params: [{ k: "p", label: "Pressure p", min: 0.5, max: 20, step: 0.1, def: 2, unit: "MPa" }, { k: "r", label: "Mean radius r", min: 20, max: 200, step: 1, def: 50, unit: "mm" }, { k: "t", label: "Wall thickness t", min: 1, max: 30, step: 0.5, def: 4, unit: "mm" },
        { k: "mat", label: "Material", choice: SOLIDS.slice(1), def: "steel" }],
      build(P) { const sk = newSk(solid(P.mat)), ri = (P.r - P.t / 2) / 1000, ro = (P.r + P.t / 2) / 1000, Lx = (a, b) => sk.add(new FS.Line(a, b));
        sk.add(new FS.Arc([0, 0], ro, 0, Math.PI / 2)); const inner = sk.add(new FS.Arc([0, 0], ri, 0, Math.PI / 2));
        Lx([ri, 0], [ro, 0]).bc.sbc = "roller"; Lx([0, ri], [0, ro]).bc.sbc = "roller"; inner.bc.sbc = "pressure"; inner.bc.sval = [P.p * MPa, 0];
        sk.physics.struct = { on: true, model: "strain" }; return { sk, h: P.hw ? (ro - ri) / P.hw : Math.max((ro - ri) / 3, ro / 60) }; },
      fields: [{ key: "hoop", label: "Hoop stress σθ", unit: "MPa", f: hoop }, "vm", "disp"], lu: "mm",
      probes: (P) => ({ "mid-wall": [P.r * Math.SQRT1_2, P.r * Math.SQRT1_2], "bore": [(P.r - P.t / 2) * Math.SQRT1_2 + 0.01, (P.r - P.t / 2) * Math.SQRT1_2 + 0.01] }),
      hand: (P) => ({ probe: "mid-wall", field: "hoop", value: P.p * P.r / P.t, unit: "MPa", tex: "\\sigma_h = \\frac{p\\,r}{t}" }),
      model: (P) => `Plane strain, quarter of a ${solidName(P.mat).toLowerCase()} pipe wall (symmetry rollers), mean radius ${P.r} mm, wall ${P.t} mm, ${P.p} MPa inside.` },
    vessel: { name: "Closed pressure vessel", cat: "struct", about: "A closed cylinder with round ends (or a sphere) under internal pressure: hoop stress, axial stress and the end caps.",
      params: [{ k: "p", label: "Pressure p", min: 0.2, max: 20, step: 0.1, def: 2, unit: "MPa" }, { k: "r", label: "Mean radius r", min: 10, max: 200, step: 1, def: 50, unit: "mm" }, { k: "t", label: "Wall thickness t", min: 0.5, max: 20, step: 0.1, def: 2, unit: "mm" },
        { k: "shape", label: "Shape", choice: [["cyl", "Cylinder with round ends"], ["sph", "Sphere"]], def: "cyl" }, { k: "mat", label: "Material", choice: SOLIDS.slice(1), def: "steel" }],
      // axisymmetric about the x axis (y = radius): half of the vessel, cut at its middle plane (symmetry: roller)
      build(P) { const sk = newSk(solid(P.mat)), ri = (P.r - P.t / 2) / 1000, ro = (P.r + P.t / 2) / 1000, Lc = P.shape === "sph" ? 0 : 1.5 * P.r / 1000, Lx = (a, b) => sk.add(new FS.Line(a, b)), pr = (e) => { e.bc.sbc = "pressure"; e.bc.sval = [P.p * MPa, 0]; };
        Lx([0, ri], [0, ro]).bc.sbc = "roller"; if (Lc > 0) { Lx([0, ro], [Lc, ro]); pr(Lx([Lc, ri], [0, ri])); }
        sk.add(new FS.Arc([Lc, 0], ro, 0, Math.PI / 2)); pr(sk.add(new FS.Arc([Lc, 0], ri, 0, Math.PI / 2))); Lx([Lc + ri, 0], [Lc + ro, 0]);
        sk.physics.struct = { on: true, model: "axisym" }; return { sk, h: P.hw ? (ro - ri) / P.hw : Math.max((ro - ri) / 2, ro / 45) }; },
      fields: [{ key: "hoop", label: "Hoop stress σθ", unit: "MPa", f: (n, v) => n.at("stt", v) / MPa }, { key: "sxx", label: "Axial stress σx" }, "vm", "disp"], lu: "mm",
      probes: (P) => P.shape === "sph" ? { "wall": [P.r * Math.SQRT1_2, P.r * Math.SQRT1_2] } : { "cylinder wall": [0.25 * P.r, P.r], "end cap": [1.5 * P.r + P.r * Math.SQRT1_2, P.r * Math.SQRT1_2] },
      hand: (P) => P.shape === "sph" ? { probe: "wall", field: "hoop", value: P.p * P.r / (2 * P.t), unit: "MPa", tex: "\\sigma = \\frac{p\\,r}{2t}" } : { probe: "cylinder wall", field: "hoop", value: P.p * P.r / P.t, unit: "MPa", tex: "\\sigma_h = \\frac{p\\,r}{t}" },
      model: (P) => `Axisymmetric, ${solidName(P.mat).toLowerCase()} ${P.shape === "sph" ? "sphere" : "cylinder with hemispherical ends"}, mean radius ${P.r} mm, wall ${P.t} mm, ${P.p} MPa inside. Half is shown, cut at the middle (symmetry).` },
    offset: { name: "Bar with an offset load", cat: "struct", about: "A hanger loaded through a bracket to one side: it is stretched and bent at the same time (combined stress).",
      params: [{ k: "F", label: "Load F", min: 0.2, max: 20, step: 0.1, def: 4, unit: "kN" }, { k: "e", label: "Offset e", min: 0, max: 100, step: 1, def: 50, unit: "mm" }, { k: "h", label: "Section depth h", min: 10, max: 80, step: 1, def: 40, unit: "mm" },
        { k: "b", label: "Section width b", min: 5, max: 60, step: 1, def: 20, unit: "mm" }, { k: "mat", label: "Material", choice: SOLIDS.slice(1), def: "steel" }],
      // a vertical bar held at the top; at the bottom a bracket carries the load on a short pad centred at the offset e
      build(P) { const sk = newSk(solid(P.mat)), h = P.h / 1000, e = P.e / 1000, w = h / 2, a = h, Lb = Math.max(0.2, 5 * h, 2.5 * e);
        const pts = e + w / 2 > h / 2 + 1e-9 ? [[-h / 2, 0], [e - w / 2, 0], [e + w / 2, 0], [e + w / 2, a], [h / 2, a], [h / 2, Lb], [-h / 2, Lb]] : [[-h / 2, 0], [e - w / 2, 0], [e + w / 2, 0], [h / 2, 0], [h / 2, Lb], [-h / 2, Lb]];
        const P2 = pts.filter((q, i) => { const r = pts[(i + pts.length - 1) % pts.length]; return Math.hypot(q[0] - r[0], q[1] - r[1]) > 1e-9; });
        P2.forEach((q, i) => { const r = P2[(i + 1) % P2.length], ln = sk.add(new FS.Line(q, r));
          if (Math.abs(q[1]) < 1e-12 && Math.abs(r[1]) < 1e-12 && Math.abs((q[0] + r[0]) / 2 - e) < 1e-9 && Math.abs(Math.abs(r[0] - q[0]) - w) < 1e-9) { ln.bc.sbc = "force"; ln.bc.sval = [0, -P.F * 1000]; }
          if (Math.abs(q[1] - Lb) < 1e-12 && Math.abs(r[1] - Lb) < 1e-12) ln.bc.sbc = "fixed"; });
        sk.physics.struct = { on: true, model: "stress", thickness: P.b / 1000 }; return { sk, h: Math.max(h / 4, Lb / 50) }; },
      fields: [{ key: "syy", label: "Stress along the bar σ" }, "vm", "disp"], lu: "mm",
      probes: (P) => { const Lb = Math.max(200, 5 * P.h, 2.5 * P.e); return { "load side, mid-height": [0.999 * P.h / 2, Lb / 2], "far side, mid-height": [-0.999 * P.h / 2, Lb / 2], "load pad": [P.e, 0.5] }; },
      hand: (P) => ({ probe: "load side, mid-height", field: "syy", value: P.F * 1000 / (P.b * P.h) + P.F * 1000 * P.e * (P.h / 2) / (P.b * P.h ** 3 / 12), unit: "MPa", tex: "\\sigma_\\text{max} = \\frac{F}{A} + \\frac{F e\\,c}{I}" }),
      model: (P) => `Plane stress, ${solidName(P.mat).toLowerCase()} bar ${P.b} × ${P.h} mm held at the top, ${P.F} kN hung ${P.e} mm off its centre line through a bracket.` },
    hole: { name: "Plate with a hole", cat: "struct", about: "A plate pulled at its ends: the stress piles up beside the hole (stress concentration).",
      params: [{ k: "s", label: "Applied stress σ", min: 5, max: 300, step: 1, def: 50, unit: "MPa" }, { k: "a", label: "Hole radius a", min: 2, max: 20, step: 0.5, def: 5, unit: "mm" },
        { k: "mat", label: "Material", choice: SOLIDS.slice(1), def: "steel" }, { k: "load", label: "Load", choice: [["pull", "Pulled (tension)"], ["push", "Pushed (compression)"]], def: "pull" }],
      build(P) { const sk = newSk(solid(P.mat)), a = P.a / 1000, W = 0.06, H = 0.04, Lx = (p, q) => sk.add(new FS.Line(p, q));
        Lx([a, 0], [W, 0]).bc.sbc = "roller"; const rt = Lx([W, 0], [W, H]); Lx([W, H], [0, H]); Lx([0, H], [0, a]).bc.sbc = "roller"; sk.add(new FS.Arc([0, 0], a, 0, Math.PI / 2));
        rt.bc.sbc = "traction"; rt.bc.sval = [(P.load === "push" ? -1 : 1) * P.s * MPa, 0]; sk.physics.struct = { on: true, model: "stress", thickness: 0.01 }; return { sk, h: 0.0025 }; },
      fields: ["sxx", "vm", "disp"], lu: "mm",
      probes: (P) => ({ "edge of the hole": [0.001, P.a], "far from the hole": [55, 35] }),
      hand: (P) => ({ probe: "edge of the hole", field: "sxx", value: (P.load === "push" ? -3 : 3) * P.s, unit: "MPa", tex: "\\sigma_\\text{max} = K_t\\,\\sigma,\\ K_t \\approx 3" }),
      model: (P) => `Plane stress, quarter of a ${solidName(P.mat).toLowerCase()} plate (symmetry rollers) with a ${P.a} mm hole, ${P.load === "push" ? "pushed" : "pulled"} with ${P.s} MPa.` },
    channel: { name: "Flow in a channel", cat: "flow", about: "Water entering a channel: the flat inflow develops into the parabolic profile; fastest in the middle.",
      params: [{ k: "U", label: "Mean speed Ū", min: 0.002, max: 0.03, step: 0.001, def: 0.01, unit: "m/s" }, { k: "H", label: "Channel height H", min: 4, max: 20, step: 1, def: 10, unit: "mm" },
        { k: "fluid", label: "Fluid", choice: FLUIDS, def: "water" }],
      build(P) { const sk = FS.newSketch({ system: "si", over: {} }), H = P.H / 1000, Lc = 12 * H, [, r, , l] = FS.rectangle(sk, 0, 0, Lc, H);
        l.bc.flow = "inlet"; l.bc.flowVal = [P.U, 0]; r.bc.flow = "pressure"; r.bc.flowVal = [0]; sk.regionDefaults.outer = mat(P.fluid);
        Object.assign(sk.physics, { solveHeat: false, solveFlow: true, Tref: 293.15 }); return { sk, h: H / 9 }; },
      fields: ["speed", "p", "u"], lu: "mm",
      probes: (P) => ({ "centre, far down the channel": [11 * P.H, P.H / 2], "near the wall": [11 * P.H, P.H * 0.06], "inlet": [0.2 * P.H, P.H / 2] }),
      hand: (P) => ({ probe: "centre, far down the channel", field: "speed", value: 1.5 * P.U, unit: "m/s", tex: "u_\\text{max} = \\tfrac32\\,\\bar u" }),
      model: (P) => `Steady laminar flow of ${fluidName(P.fluid).toLowerCase()}, ${P.H} mm channel, ${P.U} m/s mean inflow (Re ≈ ${+(P.U * P.H / 1000 / nuOf(P.fluid)).toPrecision(2)}).` },
    cylinder: { name: "Flow past a cylinder", cat: "flow", about: "Slow flow round a cylinder: it speeds up over the top and bottom and slows to a stop at the front.",
      params: [{ k: "U", label: "Inflow speed U", min: 0.0005, max: 0.004, step: 0.0001, def: 0.002, unit: "m/s" }, { k: "D", label: "Diameter D", min: 4, max: 12, step: 1, def: 8, unit: "mm" },
        { k: "fluid", label: "Fluid", choice: FLUIDS, def: "water" }],
      build(P) { const sk = FS.newSketch({ system: "si", over: {} }), D = P.D / 1000, [b, r, t, l] = FS.rectangle(sk, 0, 0, 8 * D, 4 * D), c = sk.add(new FS.Circle([2.2 * D, 2 * D], D / 2));
        l.bc.flow = "inlet"; l.bc.flowVal = [P.U, 0]; r.bc.flow = "pressure"; r.bc.flowVal = [0]; b.bc.flow = t.bc.flow = "slip"; c.h = D / 10; sk.regionDefaults.outer = mat(P.fluid);
        Object.assign(sk.physics, { solveHeat: false, solveFlow: true, Tref: 293.15 }); return { sk, h: D / 4 }; },
      fields: ["speed", "p", "vort"], lu: "mm",
      probes: (P) => ({ "over the top": [2.2 * P.D, 2 * P.D + P.D * 0.8], "front (stagnation)": [2.2 * P.D - P.D * 0.56, 2 * P.D], "wake": [4 * P.D, 2 * P.D] }),
      model: (P) => `Steady laminar flow of ${fluidName(P.fluid).toLowerCase()} past a ${P.D} mm cylinder at ${P.U} m/s (Re ≈ ${+(P.U * P.D / 1000 / nuOf(P.fluid)).toPrecision(2)}, slip side walls).` },
    bar: { name: "Heat through a bar", cat: "heat", about: "One end hot, one end cold, sides insulated: the temperature falls in a straight line along the bar.",
      params: [{ k: "Th", label: "Hot end", min: 30, max: 300, step: 1, def: 70, unit: "°C" }, { k: "Tc", label: "Cold end", min: 0, max: 100, step: 1, def: 20, unit: "°C" }, { k: "L", label: "Length L", min: 20, max: 200, step: 5, def: 50, unit: "mm" },
        { k: "mat", label: "Material", choice: [["al", "Aluminium"], ["cu", "Copper"], ["steel", "Steel"], ["ss304", "Stainless steel"], ["glass", "Glass"]], def: "al" },
        { k: "sides", label: "Sides", choice: [["insulated", "Insulated"], ["cooled", "Cooled by air (h = 25 W/m²K, 20 °C)"]], def: "insulated" }],
      build(P) { const al = P.mat === "al" ? Object.assign(mat("al"), { k: 205 }) : mat(P.mat), sk = FS.newSketch({ system: "si", over: {} }); sk.regionDefaults.outer = al; sk.regionDefaults.inner = al;
        Object.assign(sk.physics, { solveFlow: false, solveHeat: true }); const L = P.L / 1000, [b, r, t, l] = FS.rectangle(sk, 0, 0, L, 0.02);
        l.bc.heat = "temperature"; l.bc.heatVal = [P.Th + 273.15, 0]; r.bc.heat = "temperature"; r.bc.heatVal = [P.Tc + 273.15, 0]; if (P.sides === "cooled") { b.bc.heat = t.bc.heat = "convection"; b.bc.heatVal = [25, 293.15]; t.bc.heatVal = [25, 293.15]; } else b.bc.heat = t.bc.heat = "insulated"; return { sk, h: Math.max(0.0015, L / 40) }; },
      fields: ["T"], lu: "mm",
      probes: (P) => ({ "middle": [P.L / 2, 10], "hot end": [0.5, 10], "cold end": [P.L - 0.5, 10] }),
      hand: (P) => P.sides === "cooled" ? null : { probe: "middle", field: "T", value: (P.Th + P.Tc) / 2, unit: "°C", tex: "T_\\text{mid} = \\tfrac12 (T_h + T_c)" },
      model: (P) => `Steady conduction in a ${P.L} mm × 20 mm ${(({ al: "aluminium", cu: "copper", steel: "steel", ss304: "stainless steel", glass: "glass" })[P.mat] || P.mat)} bar, ${P.Th} °C and ${P.Tc} °C at the ends, ${P.sides === "cooled" ? "sides cooled by air" : "insulated sides"}.` },
    gap: { name: "Electromagnet with a gap", cat: "mag", about: "A coil drives flux round a steel core and across a small air gap; the gap needs most of the coil's effort.",
      params: [{ k: "NI", label: "Ampere-turns N I", min: 50, max: 2000, step: 10, def: 200, unit: "A" }, { k: "g", label: "Gap g", min: 0.5, max: 4, step: 0.1, def: 1, unit: "mm" },
        { k: "mur", label: "Core permeability μr", min: 100, max: 5000, step: 50, def: 2000, unit: "" }],
      build(P) { const sk = mkMag(), m = 0.025, w = 0.005, g = P.g / 2000, out = m + w, inn = m - w, Lx = (a, b) => sk.add(new FS.Line(a, b)); sk.add(new FS.Circle([0, 0], 0.2));
        Lx([-out, -out], [out, -out]); Lx([out, -out], [out, -g]); Lx([out, -g], [inn, -g]); Lx([inn, -g], [inn, -inn]); Lx([inn, -inn], [-inn, -inn]); Lx([-inn, -inn], [-inn, inn]);
        Lx([-inn, inn], [inn, inn]); Lx([inn, inn], [inn, g]); Lx([inn, g], [out, g]); Lx([out, g], [out, out]); Lx([out, out], [-out, out]); Lx([-out, out], [-out, -out]);
        sk.regions.push({ seed: [-m, 0], mat: { id: "corex", name: "Core steel", cat: "Custom", kind: "solid", rho: 7800, cp: 450, k: 40, mui: P.mur, Js: 2.0 }, q: 0 });
        FS.rectangle(sk, -out - 0.004, -0.015, -out - 0.0005, 0.015); FS.rectangle(sk, -inn + 0.0005, -0.015, -inn + 0.004, 0.015);
        sk.regions.push({ seed: [-out - 0.002, 0], mat: mat("cu"), q: 0, mag: { role: "coil", phase: "A", sign: 1, turns: 100 } }, { seed: [-inn + 0.002, 0], mat: mat("cu"), q: 0, mag: { role: "coil", phase: "A", sign: -1, turns: 100 } });
        const I = P.NI / 100; sk.physics.mag = { on: true, I, mode: "abc", iA: I, L: 1 };
        sk.mesh.zones.push({ type: "box", a: [inn - 0.004, -0.006], b: [out + 0.004, 0.006], h: Math.max(0.0008, g * 1.5) }, { type: "box", a: [-0.04, -0.04], b: [0.04, 0.04], h: 0.004 }); return { sk, h: 0.045 }; },
      fields: ["bmag", "bx", "by"], lu: "mm", view: [-45, -40, 45, 40],
      probes: () => ({ "gap centre": [25, 0], "core, left leg": [-25, 0] }),
      hand: (P) => ({ probe: "gap centre", field: "bmag", value: MU0 * P.NI / (P.g / 1000 + 0.2 / P.mur), unit: "T", tex: "B = \\frac{\\mu_0 N I}{g + \\ell/\\mu_r}" }),
      model: (P) => `2D magnetostatics: square steel core (μr = ${P.mur}), mean path 0.2 m, ${P.g} mm gap, ${P.NI} ampere-turns on the left leg.` },
    wire: { name: "Field round a wire", cat: "mag", about: "Current in a straight wire makes circles of magnetic field that weaken with distance.",
      params: [{ k: "I", label: "Current I", min: 1, max: 100, step: 1, def: 10, unit: "A" }, { k: "a", label: "Wire radius a", min: 1, max: 8, step: 0.5, def: 3, unit: "mm" }],
      build(P) { const sk = mkMag(), a = P.a / 1000; sk.add(new FS.Circle([0, 0], 0.08)); const w = sk.add(new FS.Circle([0, 0], a)); w.h = a / 3;
        sk.regions.push({ seed: [0, 0], mat: mat("cu"), q: 0, mag: { role: "coil", phase: "A", sign: 1, turns: 1 } }); sk.physics.mag = { on: true, I: P.I, mode: "abc", iA: P.I, L: 1 };
        sk.mesh.zones.push({ type: "circle", c: [0, 0], r: 0.035, h: 0.003 }); return { sk, h: 0.012 }; },
      fields: ["bmag", "bx", "by"], lu: "cm", view: [-4, -4, 4, 4],
      probes: () => ({ "r = 2 cm": [2, 0], "r = 1 cm": [0, 1] }),
      hand: (P) => ({ probe: "r = 2 cm", field: "bmag", value: MU0 * P.I / (2 * Math.PI * 0.02), unit: "T", tex: "B = \\frac{\\mu_0 I}{2\\pi r}" }),
      model: (P) => `2D magnetostatics, copper wire of radius ${P.a} mm carrying ${P.I} A, air around it.` },
    wedge: { name: "Supersonic wedge", cat: "gas", about: "Supersonic air meets a wedge: an oblique shock wave turns the flow, and pressure jumps across it.",
      params: [{ k: "M", label: "Mach number M", min: 1.6, max: 4, step: 0.1, def: 3, unit: "" }, { k: "th", label: "Wedge angle θ", min: 5, max: 20, step: 1, def: 14, unit: "°" }],
      build(P) { const sk = FS.ssWedge(), th = P.th * D2R, x1 = 0.3, x2 = 1.0, y2 = (x2 - x1) * Math.tan(th); sk.entities.length = 0;
        const L = (a, b, f) => { const e = sk.add(new FS.Line(a, b)); e.bc.flow = f; return e; };
        L([0, 0], [x1, 0], "slip"); L([x1, 0], [x2, y2], "slip"); L([x2, y2], [x2, 0.8], "outlet"); L([x2, 0.8], [0, 0.8], "inlet"); L([0, 0.8], [0, 0], "inlet");
        sk.physics.comp.M = P.M; sk.physics.h = 0.03; return { sk, h: 0.03 }; },
      fields: ["mach", "p"], lu: "m",
      probes: (P) => ({ "behind the shock": [0.8, (0.5) * Math.tan(P.th * D2R) + 0.04], "ahead of the wedge": [0.1, 0.4] }),
      hand: (P) => { const o = FS.obliqueShock ? FS.obliqueShock(P.M, P.th * D2R) : null; return o && isFinite(o.M2) ? { probe: "behind the shock", field: "mach", value: o.M2, unit: "", tex: "M_2 \\text{ from the } \\theta\\text{–}\\beta\\text{–}M \\text{ relation}" } : null; },
      model: (P) => `2D Euler equations (finite volumes), Mach ${P.M} air over a ${P.th}° wedge.` },
    diamond: { name: "Diamond airfoil", cat: "gas", about: "A thin diamond-shaped wing section at supersonic speed: a shock at the nose squeezes the air on the front faces, an expansion fan at the ridge relaxes it on the rear faces.",
      params: [{ k: "M", label: "Mach number M", min: 1.6, max: 4, step: 0.1, def: 2, unit: "" }, { k: "th", label: "Half-angle δ", min: 3, max: 10, step: 0.5, def: 5, unit: "°" }],
      // the upper half (the section is symmetric at zero incidence): chord 0.6 from x = 0.25
      build(P) { const sk = FS.ssWedge(), th = P.th * D2R, x1 = 0.25, c = 0.6, xm = x1 + c / 2, ym = c / 2 * Math.tan(th), x2 = x1 + c; sk.entities.length = 0;
        const L = (a, b, f) => { const e = sk.add(new FS.Line(a, b)); e.bc.flow = f; return e; };
        L([0, 0], [x1, 0], "slip"); L([x1, 0], [xm, ym], "slip"); L([xm, ym], [x2, 0], "slip"); L([x2, 0], [1.3, 0], "slip"); L([1.3, 0], [1.3, 0.6], "outlet"); L([1.3, 0.6], [0, 0.6], "inlet"); L([0, 0.6], [0, 0], "inlet");
        sk.mesh.zones.push({ type: "box", a: [0.2, 0], b: [0.95, 0.12], h: 0.014 }); sk.physics.comp.M = P.M; sk.physics.h = 0.03; return { sk, h: 0.03 }; },
      fields: ["p", "mach"], lu: "m", view: [0.1, 0, 1.3, 0.55],
      probes: (P) => ({ "front face": [0.25 + 0.15, 0.15 * Math.tan(P.th * D2R) + 0.03], "rear face": [0.55 + 0.15, 0.15 * Math.tan(P.th * D2R) + 0.03], "ahead": [0.1, 0.4] }),
      hand: (P) => { const o = FS.obliqueShock ? FS.obliqueShock(P.M, P.th * D2R) : null; return o && isFinite(o.M2) ? { probe: "front face", field: "mach", value: o.M2, unit: "", tex: "M_2 \\text{ from the } \\theta\\text{–}\\beta\\text{–}M \\text{ relation}" } : null; },
      model: (P) => `2D Euler equations (finite volumes), Mach ${P.M} air over a diamond section of half-angle ${P.th}°, upper half.` },
    // ---- studies made for the problem bank (probviz.js)
    rod: { name: "Rod in tension", cat: "struct", about: "A round rod pulled along its length: the same stress F/A everywhere away from the ends.",
      params: [{ k: "F", label: "Pull F", min: 0.1, max: 50, step: 0.1, def: 5, unit: "kN" }, { k: "d", label: "Diameter d", min: 2, max: 40, step: 0.5, def: 10, unit: "mm" }, { k: "mat", label: "Material", choice: SOLIDS.slice(1), def: "steel" }],
      // axisymmetric about the x axis (y = radius): the rod lies along x, held at the left, pulled at the right
      build(P) { const sk = newSk(solid(P.mat)), R = P.d / 2000, Lr = 10 * P.d / 1000, [, r, , l] = FS.rectangle(sk, 0, 0, Lr, R);
        l.bc.sbc = "fixed"; r.bc.sbc = "traction"; r.bc.sval = [P.F * 1000 / (Math.PI * R * R), 0]; sk.physics.struct = { on: true, model: "axisym" }; return { sk, h: R / 3 }; },
      fields: ["sxx", "vm", "disp"], lu: "mm",
      probes: (P) => ({ "middle of the rod": [5 * P.d, P.d / 4], "pulled end": [10 * P.d, 0] }),
      hand: (P) => ({ probe: "middle of the rod", field: "sxx", value: P.F * 1000 / (Math.PI * P.d * P.d / 4), unit: "MPa", tex: "\\sigma = \\frac{F}{A} = \\frac{4F}{\\pi d^2}" }),
      model: (P) => `Axisymmetric, ${solidName(P.mat).toLowerCase()} rod ${P.d} mm across and ${10 * P.d} mm long, held at one end, pulled with ${P.F} kN at the other.` },
    tack: { name: "Thumbtack", cat: "struct", about: "A thumb pushes a drawing pin: the same force spread over the wide head is gentle, squeezed into the thin pin it is a high stress.",
      params: [{ k: "F", label: "Thumb force F", min: 5, max: 60, step: 1, def: 20, unit: "N" }, { k: "d", label: "Pin diameter d", min: 0.6, max: 2, step: 0.05, def: 1, unit: "mm" }],
      // axisymmetric about the x axis (y = radius): the pin from its point (x = 0, held by the board) to the 10 mm head; the thumb presses on the head
      build(P) { const sk = newSk(solid("steel")), r = P.d / 2000, R = 0.005, Lp = 0.008, th = 0.001, Lx = (p, q, bc, v) => { const e = sk.add(new FS.Line(p, q)); if (bc) { e.bc.sbc = bc; if (v) e.bc.sval = v; } return e; };
        Lx([0, 0], [0, r], "fixed"); Lx([0, r], [Lp, r]); Lx([Lp, r], [Lp, R]); Lx([Lp, R], [Lp + th, R]); Lx([Lp + th, R], [Lp + th, 0], "pressure", [P.F / (Math.PI * R * R), 0]); Lx([Lp + th, 0], [0, 0]);
        sk.mesh.zones.push({ type: "box", a: [0, 0], b: [Lp + th, R], h: Math.min(r / 3, 0.0003) }); sk.physics.struct = { on: true, model: "axisym" }; return { sk, h: 0.0006 }; },
      fields: ["sxx", "vm", "disp"], lu: "mm",
      probes: (P) => ({ "pin": [4, P.d / 4], "head": [8.5, 3.5] }),
      hand: (P) => ({ probe: "pin", field: "sxx", value: -P.F / (Math.PI * (P.d / 2000) ** 2) / MPa, unit: "MPa", tex: "\\sigma = \\frac{F}{\\pi d^2 / 4}" }),
      model: (P) => `Axisymmetric steel drawing pin, ${P.d} mm pin and 10 mm head, ${P.F} N on the head, the point held.` },
    column: { name: "Reinforced concrete column", cat: "struct", about: "A concrete column with steel bars cast in: squeezed together, the stiffer steel carries far more stress than the concrete around it.",
      params: [{ k: "F", label: "Load F", min: 200, max: 4000, step: 50, def: 2000, unit: "kN" }, { k: "As", label: "Steel area A_s", min: 1500, max: 8000, step: 100, def: 3927, unit: "mm²" }],
      // plane stress slice through a 300 mm square column (half of it: symmetry roller on the centre line), the bars as one strip of
      // the same share of the area; the load spread over the top, the bottom on rollers with one point held
      build(P) { const sk = newSk(mat("concrete")), b = 0.15, Hc = 0.15, ws = P.As / 90000 * b, x0 = 0.05, x1 = x0 + ws, Lx = (p, q, bc, v) => { const e = sk.add(new FS.Line(p, q)); if (bc) { e.bc.sbc = bc; if (v) e.bc.sval = v; } return e; };
        const Fh = P.F * 1000 / 2, be = b - ws + 8 * ws;   // a stiff loading plate: each material takes load in proportion to its stiffness (n = 8)
        Lx([0, 0], [0.002, 0], "fixed"); Lx([0.002, 0], [x0, 0], "roller"); Lx([x0, 0], [x1, 0], "roller"); Lx([x1, 0], [b, 0], "roller"); Lx([b, 0], [b, Hc]); Lx([b, Hc], [x1, Hc], "force", [0, -Fh * (b - x1) / be]); Lx([x1, Hc], [x0, Hc], "force", [0, -Fh * 8 * ws / be]); Lx([x0, Hc], [0, Hc], "force", [0, -Fh * x0 / be]); Lx([0, Hc], [0, 0], "roller");
        Lx([x0, 0], [x0, Hc]); Lx([x1, 0], [x1, Hc]); const conc = Object.assign(mat("concrete"), { E: 25e9, nu: 0.2 }), steel = solid("steel");
        sk.regions.push({ seed: [x0 / 2, Hc / 2], mat: conc, q: 0 }, { seed: [(x0 + x1) / 2, Hc / 2], mat: steel, q: 0 }, { seed: [(x1 + b) / 2, Hc / 2], mat: conc, q: 0 });
        sk.mesh.zones.push({ type: "box", a: [x0 - ws, 0], b: [x1 + ws, Hc], h: Math.max(ws / 2.5, 0.0014) }); sk.physics.struct = { on: true, model: "stress", thickness: 0.3 }; return { sk, h: 0.014 }; },
      fields: ["syy", "vm", "disp"], lu: "mm",
      probes: (P) => ({ "steel bar": [50 + P.As / 90000 * 75, 75], "concrete": [110, 75] }),
      hand: (P) => { const n = 8, At = 90000 - P.As + n * P.As; return { probe: "steel bar", field: "syy", value: -n * P.F * 1000 / At, unit: "MPa", tex: "\\sigma_s = n\\,\\frac{F}{A_c + n A_s}" }; },
      model: (P) => `Plane stress, a 150 mm tall slice of half of a 300 mm square concrete column (E = 25 GPa) with ${P.As} mm² of steel bars (E = 200 GPa), ${P.F} kN on top.` },
    block: { name: "Soft block under a weight", cat: "struct", about: "A soft block (jelly) squashed by a weight on top: it shortens by F/k.",
      params: [{ k: "F", label: "Weight F", min: 0.5, max: 15, step: 0.1, def: 4.905, unit: "N" }, { k: "k", label: "Stiffness k", min: 50, max: 1000, step: 5, def: 200, unit: "N/m" }],
      // a 5 cm cube of jelly (Poisson 0.45) on a slippery plate, its left side against a slippery wall; E chosen so k = E A / L
      build(P) { const a = 0.05, m = Object.assign(mat("pmma"), { id: "jelly", name: "Jelly", E: P.k * a / (a * a), nu: 0.45, rho: 1050 }), sk = newSk(m), [b, , t, l] = FS.rectangle(sk, 0, 0, a, a);
        b.bc.sbc = "roller"; l.bc.sbc = "roller"; t.bc.sbc = "force"; t.bc.sval = [0, -P.F]; sk.physics.struct = { on: true, model: "stress", thickness: a }; return { sk, h: a / 10 }; },
      fields: ["uy", "syy", "vm"], lu: "cm",
      probes: () => ({ "top": [2.5, 5], "middle": [2.5, 2.5] }),
      hand: (P) => ({ probe: "top", field: "uy", value: -P.F / P.k * 1000, unit: "mm", tex: "x = \\frac{F}{k}" }),
      model: (P) => `Plane stress, a 5 cm jelly cube (stiffness ${P.k} N/m, Poisson's ratio 0.45) with ${P.F} N on top, on a slippery plate.` },
    ssbeam: { name: "Beam on two supports", cat: "struct", about: "A bridge beam resting on a pin and a roller, with a load part-way along: the supports share the load.",
      params: [{ k: "W", label: "Load W", min: 1, max: 100, step: 1, def: 30, unit: "kN" }, { k: "L", label: "Span L", min: 4, max: 20, step: 0.5, def: 12, unit: "m" }, { k: "a", label: "Load position a", min: 0.5, max: 19.5, step: 0.1, def: 4, unit: "m" }],
      // a steel beam 0.6 m deep and 0.3 m wide; very short pads at each end (near-points, free to rotate): pinned at the left (held), roller at the right (rests)
      build(P) { const sk = newSk(solid("steel")), h = 0.6, s = 0.01, sl = 0.1, L = P.L, a = Math.max(sl, Math.min(L - sl, P.a)), Lx = (p, q, bc, v) => { const e = sk.add(new FS.Line(p, q)); if (bc) { e.bc.sbc = bc; if (v) e.bc.sval = v; } return e; };
        Lx([0, 0], [s, 0], "fixed"); Lx([s, 0], [L - s, 0]); Lx([L - s, 0], [L, 0], "roller"); Lx([L, 0], [L, h]); Lx([L, h], [a + sl / 2, h]); Lx([a + sl / 2, h], [a - sl / 2, h], "force", [0, -P.W * 1000]); Lx([a - sl / 2, h], [0, h]); Lx([0, h], [0, 0]);
        sk.physics.struct = { on: true, model: "stress", thickness: 0.3 }; return { sk, h: h / 5 }; },
      fields: ["sxx", "vm", "disp"], lu: "m",
      probes: (P) => ({ "left support": [0.005, 0.005], "right support": [P.L - 0.005, 0.005], "under the load, bottom": [Math.max(0.3, Math.min(P.L - 0.3, P.a)), 0.01], "under the load, top": [Math.max(0.6, Math.min(P.L - 0.6, P.a + 0.45)), 0.59] }),
      hand: (P) => ({ probe: "under the load, bottom", field: "sxx", value: 6 * P.W * 1000 * P.a * (P.L - P.a) / P.L / (0.3 * 0.36) / MPa, unit: "MPa", tex: "\\sigma = \\frac{6 M}{b h^2},\\ M = \\frac{W a (L-a)}{L}" }),
      model: (P) => `Plane stress, steel beam ${P.L} m long, 0.6 m deep and 0.3 m wide, pinned at the left and on a roller at the right, ${P.W} kN at ${P.a} m from the left.` },
    arch: { name: "Parabolic arch", cat: "struct", about: "A parabolic arch carrying a load spread evenly along its span: it works almost purely in compression.",
      params: [{ k: "w", label: "Load w", min: 1, max: 50, step: 0.5, def: 10, unit: "kN/m" }, { k: "L", label: "Span L", min: 8, max: 40, step: 1, def: 20, unit: "m" }, { k: "f", label: "Rise f", min: 2, max: 12, step: 0.5, def: 5, unit: "m" }],
      // a steel rib 0.4 m deep and 0.5 m wide, feet held; the load is spread on the top in strips (w per metre of span)
      build(P) { const sk = newSk(solid("steel")), d = 0.4, n = 32, L = P.L, y = (x) => 4 * P.f * x * (L - x) / (L * L), Lx = (p, q, bc, v) => { const e = sk.add(new FS.Line(p, q)); if (bc) { e.bc.sbc = bc; if (v) e.bc.sval = v; } return e; };
        for (let i = 0; i < n; i++) { const x0 = L * i / n, x1 = L * (i + 1) / n; Lx([x0, y(x0) - d / 2], [x1, y(x1) - d / 2]); }
        Lx([L, -d / 2], [L, d / 2], "fixed");
        for (let i = n; i > 0; i--) { const x0 = L * i / n, x1 = L * (i - 1) / n; Lx([x0, y(x0) + d / 2], [x1, y(x1) + d / 2], "force", [0, -P.w * 1000 * L / n]); }
        Lx([0, d / 2], [0, -d / 2], "fixed"); sk.physics.struct = { on: true, model: "stress", thickness: 0.5 }; return { sk, h: d / 3 }; },
      fields: ["sxx", "vm", "disp"], lu: "m",
      probes: (P) => ({ "crown": [P.L / 2, P.f], "quarter span": [P.L / 4, 0.75 * P.f] }),
      hand: (P) => ({ probe: "crown", field: "sxx", value: -(P.w * P.L * P.L / (8 * P.f)) * 1000 / (0.4 * 0.5) / MPa, unit: "MPa", tex: "\\sigma = -\\frac{H}{A},\\ H = \\frac{w L^2}{8 f}" }),
      model: (P) => `Plane stress, steel parabolic arch: span ${P.L} m, rise ${P.f} m, rib 0.4 m deep and 0.5 m wide, feet held, ${P.w} kN/m spread along the span.` },
    // ---- more studies for the problem bank: each a different real object
    spanner: { name: "Spanner on a wheel nut", cat: "struct", about: "A spanner turning a stuck nut: the handle bends, most of all next to the jaw.",
      params: [{ k: "F", label: "Hand force F", min: 50, max: 600, step: 10, def: 300, unit: "N" }, { k: "L", label: "Reach L", min: 0.15, max: 0.5, step: 0.01, def: 0.35, unit: "m" }],
      // plane stress, 6 mm thick steel: a ring round the nut (held) and a 24 mm deep handle; the hand pushes down on the end
      build(P) { const sk = newSk(solid("steel")), Ro = 0.024, ri = 0.012, c = 0.012, xj = Math.sqrt(Ro * Ro - c * c), a = Math.asin(c / Ro), L = P.L, Lx = (p, q) => sk.add(new FS.Line(p, q));
        Lx([xj, c], [L - 0.03, c]); Lx([L - 0.03, c], [L, c]).bc.sbc = "force"; sk.entities[sk.entities.length - 1].bc.sval = [0, -P.F]; Lx([L, c], [L, -c]); Lx([L, -c], [xj, -c]);
        sk.add(new FS.Arc([0, 0], Ro, -a, -(2 * Math.PI - 2 * a))); const hole = sk.add(new FS.Circle([0, 0], ri)); hole.bc.sbc = "fixed";
        sk.physics.struct = { on: true, model: "stress", thickness: 0.006 }; return { sk, h: 0.004 }; },
      fields: ["sxx", "vm", "disp"], lu: "mm",
      probes: (P) => ({ "handle root, top": [40, 11.6], "nut": [0, 18], "hand": [P.L * 1000 - 15, 0] }),
      hand: (P) => ({ probe: "handle root, top", field: "sxx", value: 6 * P.F * (P.L - 0.04) / (0.006 * 0.024 ** 2) / MPa, unit: "MPa", tex: "\\sigma = \\frac{6 F (L - x)}{b h^2}" }),
      model: (P) => `Plane stress, 6 mm steel spanner, reach ${P.L} m, ${P.F} N pushed down at the end; the nut holds the ring.` },
    shelf: { name: "Bookshelf", cat: "struct", about: "A wooden shelf resting on two brackets with books spread along it: it sags most in the middle.",
      params: [{ k: "w", label: "Book load w", min: 50, max: 1000, step: 10, def: 400, unit: "N/m" }, { k: "L", label: "Span L", min: 0.4, max: 1.5, step: 0.05, def: 1, unit: "m" }, { k: "h", label: "Thickness h", min: 12, max: 40, step: 1, def: 18, unit: "mm" }],
      // plane stress pine board (E = 10 GPa), 0.25 m deep. Half is modelled: it rests on a short pad at its end and the
      // middle is a symmetry plane (held from moving along the shelf). The pad is tiny: any real width would grip a thin board
      build(P) { const m = Object.assign(mat("plywood"), { id: "pine", name: "Pine", E: 10e9, nu: 0.3, rho: 500 }), sk = newSk(m), h = P.h / 1000, L = P.L / 2, s = h / 200, Lx = (p, q, bc, v) => { const e = sk.add(new FS.Line(p, q)); if (bc) { e.bc.sbc = bc; if (v) e.bc.sval = v; } return e; };
        Lx([0, 0], [s, 0], "roller"); Lx([s, 0], [L, 0]); Lx([L, 0], [L, h], "roller"); Lx([L, h], [0, h], "pressure", [P.w / 0.25, 0]); Lx([0, h], [0, 0]);
        sk.physics.struct = { on: true, model: "stress", thickness: 0.25 }; return { sk, h: h / 5 }; },
      fields: ["uy", "sxx", "vm"], lu: "mm", sy: (P) => Math.max(1, Math.round(0.1 * P.L / (P.h / 1000))),
      probes: (P) => ({ "middle": [P.L * 500 - 0.5, 0.5], "bracket": [1, 0.5] }),
      hand: (P) => ({ probe: "middle", field: "uy", value: -5 * P.w * P.L ** 4 / (384 * 10e9 * 0.25 * (P.h / 1000) ** 3 / 12) * 1000, unit: "mm", tex: "\\delta = \\frac{5 w L^4}{384 E I}" }),
      model: (P) => `Plane stress, pine shelf ${P.L} m × ${P.h} mm, 0.25 m deep, on two brackets, ${P.w} N/m of books. The left half is shown (the right half is its mirror image).` },
    dam: { name: "Concrete gravity dam", cat: "struct", about: "A triangular concrete dam holding back a lake: its weight presses on the rock while the water pushes it sideways.",
      params: [{ k: "H", label: "Height H (water to the top)", min: 10, max: 60, step: 1, def: 30, unit: "m" }, { k: "b", label: "Base width b", min: 0.6, max: 1.2, step: 0.05, def: 0.8, unit: "× H" }],
      // plane strain, own weight on: the concrete dam sits on a block of rock (held at its bottom, rollers at its sides);
      // water pressure, stepped with depth, on the dam's upstream face
      build(P) { const sk = newSk(mat("concrete")), H = P.H, B = P.b * H, D = H, n = 12, Lx = (p, q, bc, v) => { const e = sk.add(new FS.Line(p, q)); if (bc) { e.bc.sbc = bc; if (v) e.bc.sval = v; } return e; };
        Lx([-H, -D], [B + H, -D], "fixed"); Lx([B + H, -D], [B + H, 0], "roller"); Lx([B + H, 0], [B, 0]); Lx([B, 0], [0, H]); for (let i = n; i > 0; i--) { const y1 = H * i / n, y0 = H * (i - 1) / n; Lx([0, y1], [0, y0], "pressure", [1000 * 9.81 * (H - (y0 + y1) / 2), 0]); }
        Lx([0, 0], [-H, 0]); Lx([-H, 0], [-H, -D], "roller"); Lx([0, 0], [B, 0]);
        const rock = Object.assign(mat("concrete"), { id: "rock", name: "Rock", E: 30e9, nu: 0.25, rho: 2600 }); sk.regions.push({ seed: [B / 2, -D / 2], mat: rock, q: 0 }, { seed: [B / 3, H / 4], mat: mat("concrete"), q: 0 });
        sk.mesh.zones.push({ type: "box", a: [-H * 0.1, -H * 0.15], b: [B * 1.1, H], h: H / 18 }); sk.physics.struct = { on: true, model: "strain", gravity: true }; return { sk, h: H / 6 }; },
      fields: ["syy", "vm", "disp"], lu: "m", view: null,
      probes: (P) => ({ "base, middle": [P.b * P.H / 2, P.H * 0.02], "heel (upstream)": [P.H * 0.04, P.H * 0.02], "toe (downstream)": [P.b * P.H * 0.95, P.H * 0.01] }),
      hand: (P) => ({ probe: "base, middle", field: "syy", value: -2400 * 9.81 * P.H / 2 / MPa, unit: "MPa", tex: "\\bar\\sigma = \\frac{W}{b} = \\frac{\\rho_c g H}{2}" }),
      model: (P) => `Plane strain, triangular concrete dam ${P.H} m high, base ${+(P.b * P.H).toFixed(1)} m, on a block of rock; own weight, and water to the top on the upstream face.` },
    tower: { name: "Brick chimney", cat: "struct", about: "A tall brick chimney carrying only its own weight: the bricks at the bottom are squeezed hardest.",
      params: [{ k: "H", label: "Height H", min: 20, max: 300, step: 5, def: 100, unit: "m" }],
      build(P) { const m = Object.assign(mat("brick"), { rho: 1900 }), sk = newSk(m), H = P.H, w = 6, [b] = FS.rectangle(sk, -w / 2, 0, w / 2, H); b.bc.sbc = "fixed";
        sk.physics.struct = { on: true, model: "strain", gravity: true }; return { sk, h: Math.max(0.5, H / 40) }; },
      fields: ["syy", "vm"], lu: "m",
      probes: (P) => ({ "base": [0, P.H * 0.03], "half way up": [0, P.H / 2] }),
      hand: (P) => ({ probe: "base", field: "syy", value: -1900 * 9.81 * P.H * 0.97 / MPa, unit: "MPa", tex: "\\sigma = \\rho g H" }),
      model: (P) => `Plane strain, a 6 m wide brick chimney ${P.H} m tall (brick 1900 kg/m³) under its own weight, resting on a level base.` },
    mount: { name: "Rubber engine mount", cat: "struct", about: "A rubber pad bonded between two steel plates: the engine's sideways push shears the rubber.",
      params: [{ k: "F", label: "Sideways force F", min: 50, max: 2000, step: 10, def: 600, unit: "N" }, { k: "h", label: "Rubber height h", min: 10, max: 40, step: 1, def: 20, unit: "mm" }, { k: "G", label: "Shear modulus G", min: 0.3, max: 3, step: 0.05, def: 1, unit: "MPa" }],
      // plane stress rubber pad 150 mm long and 50 mm deep (ν 0.45); bonded to the base (held) and to a stiff top plate that
      // is pushed sideways (the plate is modelled as a thin steel layer)
      build(P) { const r = Object.assign(mat("rubber"), { id: "rub", name: "Rubber", E: 2 * P.G * 1e6 * 1.45, nu: 0.45, rho: 1100 }), sk = newSk(r), a = 0.15, h = P.h / 1000, tp = 0.006, Lx = (p, q, bc, v) => { const e = sk.add(new FS.Line(p, q)); if (bc) { e.bc.sbc = bc; if (v) e.bc.sval = v; } return e; };
        Lx([0, 0], [a, 0], "fixed"); Lx([a, 0], [a, h]); Lx([a, h], [a, h + tp]); Lx([a, h + tp], [0, h + tp]); Lx([0, h + tp], [0, h], "force", [P.F, 0]); Lx([0, h], [0, 0]); Lx([0, h], [a, h]);
        sk.regions.push({ seed: [a / 2, h + tp / 2], mat: mat("steel"), q: 0 }, { seed: [a / 2, h / 2], mat: r, q: 0 }); sk.physics.struct = { on: true, model: "stress", thickness: 0.05 }; return { sk, h: Math.min(h / 5, 0.003) }; },
      fields: ["disp", { key: "sxy", label: "Shear stress τ" }, "vm"], lu: "mm",
      probes: (P) => ({ "top plate": [75, P.h + 3], "rubber, middle": [75, P.h / 2] }),
      hand: (P) => ({ probe: "top plate", field: "disp", value: P.F * P.h / 1000 / (P.G * 1e6 * 0.15 * 0.05) * 1000, unit: "mm", tex: "x = \\frac{F h}{G A}" }),
      model: (P) => `Plane stress, rubber pad 150 × 50 mm, ${P.h} mm high (G = ${P.G} MPa), bonded to a held base and a steel top plate pushed sideways with ${P.F} N.` },
    footing: { name: "Strip footing on soil", cat: "struct", about: "A wall's long strip footing presses on the ground: the pressure spreads out and fades with depth.",
      params: [{ k: "q", label: "Footing pressure q", min: 50, max: 500, step: 10, def: 200, unit: "kPa" }, { k: "B", label: "Footing width B", min: 0.5, max: 4, step: 0.1, def: 2, unit: "m" }, { k: "z", label: "Depth z", min: 0.5, max: 6, step: 0.1, def: 2, unit: "m" }],
      // plane strain soil (E 30 MPa, ν 0.3), half modelled (symmetry), 12 m deep and 12 m wide: bottom held, sides on rollers
      build(P) { const m = Object.assign(mat("concrete"), { id: "soil", name: "Soil", E: 30e6, nu: 0.3, rho: 1800 }), sk = newSk(m), D = 12, b = P.B / 2, Lx = (p, q, bc, v) => { const e = sk.add(new FS.Line(p, q)); if (bc) { e.bc.sbc = bc; if (v) e.bc.sval = v; } return e; };
        Lx([0, -D], [D, -D], "fixed"); Lx([D, -D], [D, 0], "roller"); Lx([D, 0], [b, 0]); Lx([b, 0], [0, 0], "pressure", [P.q * 1000, 0]); Lx([0, 0], [0, -D], "roller");
        sk.mesh.zones.push({ type: "box", a: [0, -Math.max(3, P.z * 1.5)], b: [Math.max(2, 2 * b), 0], h: Math.max(0.08, b / 6) }); sk.physics.struct = { on: true, model: "strain" }; return { sk, h: 0.8 }; },
      fields: ["syy", "vm", "disp"], lu: "m",
      probes: (P) => ({ "below the centre, depth z": [0.02, -P.z], "edge of the footing": [P.B / 2, -0.05] }),
      hand: (P) => { const al = 2 * Math.atan(P.B / (2 * P.z)); return { probe: "below the centre, depth z", field: "syy", value: -P.q / Math.PI * (al + Math.sin(al)) / 1000, unit: "MPa", tex: "\\sigma_z = \\frac{q}{\\pi}(\\alpha + \\sin\\alpha)" }; },
      model: (P) => `Plane strain, soil (E 30 MPa, ν 0.3) under a ${P.B} m strip footing pressing ${P.q} kPa; half shown (symmetry).` },
    hook: { name: "Crane hook", cat: "struct", about: "A crane hook is a curved beam: the load pulls and bends its bowl, and the inside of the curve carries the highest stress.",
      params: [{ k: "F", label: "Load F", min: 2, max: 60, step: 1, def: 20, unit: "kN" }],
      // plane stress, 30 mm thick steel: a half ring (inner radius 40 mm, outer 80 mm) with a straight shank held at its top; the sling presses on the bottom of the bowl
      build(P) { const sk = newSk(solid("steel")), ri = 0.04, ro = 0.08, Ls = 0.14, ph = 20 * Math.PI / 180, t = 0.03, Lx = (p, q, bc) => { const e = sk.add(new FS.Line(p, q)); if (bc) e.bc.sbc = bc; return e; };
        sk.add(new FS.Arc([0, 0], ro, Math.PI, Math.PI)); Lx([ro, 0], [ri, 0]);
        sk.add(new FS.Arc([0, 0], ri, 0, -(Math.PI / 2 - ph))); const sl = sk.add(new FS.Arc([0, 0], ri, -(Math.PI / 2 - ph), -2 * ph)); sl.bc.sbc = "pressure"; sl.bc.sval = [P.F * 1000 / (2 * ri * t * Math.sin(ph)), 0];
        sk.add(new FS.Arc([0, 0], ri, -(Math.PI / 2 + ph), -(Math.PI / 2 - ph)));
        Lx([-ri, 0], [-ri, Ls]); Lx([-ri, Ls], [-ro, Ls], "fixed"); Lx([-ro, Ls], [-ro, 0]);
        sk.physics.struct = { on: true, model: "stress", thickness: t }; return { sk, h: 0.006 }; },
      fields: ["syy", "vm", "disp"], lu: "mm",
      probes: () => ({ "inside of the bend": [-40.3, -5], "outside of the bend": [-79.5, -1], "shank": [-60, 100] }),
      hand: (P) => { const ri = 0.04, ro = 0.08, h = 0.04, A = h * 0.03, R = 0.06, rn = h / Math.log(ro / ri), e = R - rn, F = P.F * 1000; return { probe: "inside of the bend", field: "syy", value: (F / A + F * R * (rn - ri) / (A * e * ri)) / MPa, unit: "MPa", tex: "\\sigma_i = \\frac{F}{A} + \\frac{M (r_n - r_i)}{A\\,e\\,r_i}" }; },
      model: (P) => `Plane stress, 30 mm thick steel hook (bowl radii 40 and 80 mm) held at the top of its shank, ${P.F} kN in the sling.` },
    lug: { name: "Lifting lug", cat: "struct", about: "A steel plate with a hole, welded to a load and lifted by a pin through the hole: the strips beside the hole carry the load.",
      params: [{ k: "F", label: "Lift F", min: 5, max: 200, step: 5, def: 50, unit: "kN" }, { k: "d", label: "Hole diameter d", min: 10, max: 40, step: 1, def: 25, unit: "mm" }],
      // plane stress, 20 mm thick, 80 mm wide plate; the pin pulls up on the top half of the hole; the bottom (weld) is held
      build(P) { const sk = newSk(solid("steel")), w = 0.04, Hh = 0.16, yc = 0.12, a = P.d / 2000, [b] = FS.rectangle(sk, -w, 0, w, Hh); b.bc.sbc = "fixed";
        const top = sk.add(new FS.Arc([0, yc], a, 0, Math.PI)); top.bc.sbc = "pressure"; top.bc.sval = [P.F * 1000 / (2 * a * 0.02), 0]; sk.add(new FS.Arc([0, yc], a, Math.PI, Math.PI));
        sk.physics.struct = { on: true, model: "stress", thickness: 0.02 }; return { sk, h: 0.005 }; },
      fields: ["syy", "vm", "disp"], lu: "mm",
      probes: (P) => ({ "beside the hole": [(P.d / 2 + 40) / 2, 120], "edge of the hole": [P.d / 2 + 0.3, 120] }),
      hand: (P) => ({ probe: "beside the hole", field: "syy", value: P.F * 1000 / ((0.08 - P.d / 1000) * 0.02) / MPa, unit: "MPa", tex: "\\sigma = \\frac{F}{(w - d)\\,t}" }),
      model: (P) => `Plane stress, steel lug 80 mm wide and 20 mm thick with a ${P.d} mm hole, lifted with ${P.F} kN through a pin, welded at the bottom.` },
    scarf: { name: "Glued scarf joint", cat: "struct", about: "Two bars glued along a long sloping cut and pulled: the glue carries mostly shear, much less than the bar's stress.",
      params: [{ k: "F", label: "Pull F", min: 1, max: 40, step: 0.5, def: 10, unit: "kN" }, { k: "th", label: "Scarf angle θ", min: 5, max: 60, step: 1, def: 15, unit: "°" }],
      // plane stress bar 20 mm × 40 mm (thickness 20 mm), 240 mm long, two parts meeting along a line at θ to the bar's length
      build(P) { const sk = newSk(solid("al6061")), Lb = 0.24, h = 0.04, th = P.th * Math.PI / 180, dx = h / Math.tan(th) / 2, xm = Lb / 2, Lx = (p, q, bc, v) => { const e = sk.add(new FS.Line(p, q)); if (bc) { e.bc.sbc = bc; if (v) e.bc.sval = v; } return e; };
        const xa = xm - Math.min(dx, 0.11), xb = xm + Math.min(dx, 0.11); Lx([0, 0], [xa, 0]); Lx([xa, 0], [Lb, 0]); Lx([Lb, 0], [Lb, h], "traction", [P.F * 1000 / (h * 0.02), 0]); Lx([Lb, h], [xb, h]); Lx([xb, h], [0, h]); Lx([0, h], [0, 0.002], "roller"); Lx([0, 0.002], [0, 0], "fixed"); Lx([xa, 0], [xb, h]);
        sk.physics.struct = { on: true, model: "stress", thickness: 0.02 }; return { sk, h: 0.004 }; },
      fields: ["sxx", "vm"], lu: "mm",
      probes: () => ({ "glue line": [120, 20], "bar": [40, 20] }),
      hand: (P) => ({ probe: "glue line", field: "sxx", value: P.F * 1000 / (0.04 * 0.02) / MPa, unit: "MPa", tex: "\\sigma = \\frac{F}{A}" }),
      model: (P) => `Plane stress, aluminium bar 20 × 40 mm pulled with ${P.F} kN, glued across a ${P.th}° scarf.` },
  };
  /* ------------------------------------------------------------------ a teacher's own drawn model ("custom")
     P.m = { phys: "struct"|"heat"|"flow", unit: "mm"|"cm"|"m", thick (mm, structures), nid,
             shapes: [{ id, t: "rect", x0, y0, x1, y1 | t: "circle", cx, cy, r | t: "poly", pts: [[x, y]...], hole }],
             bcs: { "<shape id>_<edge>": { kind, v, v2, dir } } }   (the first shape that is not a hole is the part;
     holes are cut out of it). Edge values can be changed by students: parameter "e<id>_<edge>" (and "e..b" for v2). */
  const CUSTOM_MATS = { struct: SOLIDS, heat: [["al", "Aluminium"], ["cu", "Copper"], ["steel", "Steel"], ["ss304", "Stainless steel"], ["glass", "Glass"]], flow: FLUIDS };
  FS.SIM_CUSTOM_MATS = CUSTOM_MATS;
  // the conditions an edge can have: [kind, label, value label, unit, default, second value label, unit, default]
  FS.SIM_EDGE_KINDS = {
    struct: [["free", "Free"], ["fixed", "Fixed"], ["roller", "Roller (slides along)"], ["force", "Force", "Force F", "N", 1000], ["pressure", "Pressure", "Pressure p", "MPa", 10]],
    heat: [["insulated", "Insulated"], ["temperature", "Temperature", "Temperature T", "°C", 80], ["convection", "Cooled by air", "Heat transfer coefficient h", "W/m²K", 25, "Air temperature T∞", "°C", 20], ["flux", "Heat flux in", "Heat flux q", "W/m²", 5000]],
    flow: [["wall", "Wall"], ["inlet", "Inlet", "Inflow speed U", "m/s", 0.01], ["outlet", "Outlet"], ["slip", "Slip wall (no friction)"]],
  };
  const ULEN = { mm: 1e-3, cm: 1e-2, m: 1 };
  FS.simEdges = function (sh) {   // [[edge index, a, b, name]] of a shape, in drawing units
    if (sh.t === "rect") { const P = [[sh.x0, sh.y0], [sh.x1, sh.y0], [sh.x1, sh.y1], [sh.x0, sh.y1]], N = ["bottom", "right", "top", "left"]; return [0, 1, 2, 3].map((i) => [i, P[i], P[(i + 1) % 4], N[i]]); }
    if (sh.t === "circle") return [[0, null, null, "rim"]];
    return (sh.pts || []).map((p, i, a) => [i, p, a[(i + 1) % a.length], "edge " + (i + 1)]);
  };
  FS.simShapeName = (m, sh) => { const holes = m.shapes.filter((x) => x.hole), part = m.shapes.find((x) => !x.hole); return sh === part ? "the part" : sh.hole ? "hole " + (holes.indexOf(sh) + 1) : "shape " + (m.shapes.indexOf(sh) + 1); };
  FS.simEdgeName = (m, key) => { const [id, e] = key.split("_"), sh = m.shapes.find((x) => String(x.id) === id); if (!sh) return key; const ed = FS.simEdges(sh)[+e]; return `${FS.simShapeName(m, sh)}${sh.t === "circle" ? "" : ", " + (ed ? ed[3] : "edge")}`; };
  FS.simCustomDefault = () => ({ phys: "struct", unit: "mm", thick: 10, nid: 3, shapes: [{ id: 1, t: "rect", x0: 0, y0: 0, x1: 120, y1: 40 }, { id: 2, t: "circle", cx: 60, cy: 20, r: 8, hole: true }],
    bcs: { "1_3": { kind: "fixed" }, "1_1": { kind: "force", v: 4000, dir: "right" } } });
  const kindOf = (m, k) => (FS.SIM_EDGE_KINDS[m.phys] || []).find((x) => x[0] === k);
  const inside = (sh, x, y) => sh.t === "rect" ? x > Math.min(sh.x0, sh.x1) && x < Math.max(sh.x0, sh.x1) && y > Math.min(sh.y0, sh.y1) && y < Math.max(sh.y0, sh.y1)
      : sh.t === "circle" ? Math.hypot(x - sh.cx, y - sh.cy) < sh.r : (() => { let c = false; const P = sh.pts; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if ((P[i][1] > y) !== (P[j][1] > y) && x < (P[j][0] - P[i][0]) * (y - P[i][1]) / (P[j][1] - P[i][1]) + P[i][0]) c = !c; return c; })();
    const ptsOf = (sh) => sh.t === "circle" ? [0, 1, 2, 3, 4, 5, 6, 7].map((k) => [sh.cx + sh.r * 0.999 * Math.cos(k * Math.PI / 4), sh.cy + sh.r * 0.999 * Math.sin(k * Math.PI / 4)]) : FS.simEdges(sh).map((e) => e[1]).map((p, i, a) => [p[0] + (a[(i + 2) % a.length][0] - p[0]) * 0.001, p[1] + (a[(i + 2) % a.length][1] - p[1]) * 0.001]);
  FS.simInShape = inside;
  FS.simCustomCheck = function (m) {   // a plain-language problem with the drawing, or ""
    const part = m.shapes.find((x) => !x.hole); if (!part) return "Draw the part first (a shape that is not a hole).";
    if (part.t === "poly" && (part.pts || []).length < 3) return "A shape needs at least 3 corners.";
    for (const sh of m.shapes) if (sh !== part) { if (!sh.hole) return "Only one part can be drawn: make the other shapes holes, or delete them."; if (!ptsOf(sh).every(([x, y]) => inside(part, x, y))) return `${FS.simShapeName(m, sh)[0].toUpperCase() + FS.simShapeName(m, sh).slice(1)} must lie fully inside the part.`; }
    const kinds = Object.values(m.bcs || {}).map((b) => b.kind);
    if (m.phys === "struct" && !kinds.some((k) => k === "fixed" || k === "roller")) return "Fix or support at least one edge (tap an edge, then Fixed).";
    if (m.phys === "struct" && !kinds.some((k) => k === "force" || k === "pressure")) return "Load at least one edge (tap an edge, then Force or Pressure).";
    if (m.phys === "heat" && !kinds.some((k) => k === "temperature" || k === "convection")) return "Give at least one edge a temperature or air cooling.";
    if (m.phys === "flow" && !(kinds.includes("inlet") && kinds.includes("outlet"))) return "A flow needs an inlet edge and an outlet edge.";
    return "";
  };
  function customTpl(P) {
    const m = (P && P.m) || FS.simCustomDefault(), mats = CUSTOM_MATS[m.phys] || SOLIDS, u = ULEN[m.unit] || 1e-3;
    const params = [{ k: "mat", label: m.phys === "flow" ? "Fluid" : "Material", choice: mats, def: mats[0][0] }];
    for (const [key, bc] of Object.entries(m.bcs || {})) { const K = kindOf(m, bc.kind); if (!K || !K[2]) continue; const nm = FS.simEdgeName(m, key);
      const rng = (v, unit) => unit === "°C" ? [Math.min(0, v - 100), Math.max(100, v + 100)] : v > 0 ? [+(v / 5).toPrecision(2), +(v * 3).toPrecision(2)] : v < 0 ? [+(v * 3).toPrecision(2), +(v / 5).toPrecision(2)] : [0, 1];
      const mk = (k, lab, unit, v) => { const [lo, hi] = rng(+v, unit); return { k, label: `${lab} (${nm})`, min: lo, max: hi, step: +((hi - lo) / 100).toPrecision(2), def: +v, unit }; };
      params.push(mk("e" + key, K[2], K[3], bc.v ?? K[4])); if (K[5]) params.push(mk("e" + key + "b", K[5], K[6], bc.v2 ?? K[7])); }
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const sh of m.shapes) { const pts = sh.t === "circle" ? [[sh.cx - sh.r, sh.cy - sh.r], [sh.cx + sh.r, sh.cy + sh.r]] : sh.t === "rect" ? [[sh.x0, sh.y0], [sh.x1, sh.y1]] : sh.pts || []; for (const [x, y] of pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } }
    const span = Math.max(x1 - x0, y1 - y0) || 1;
    const PH = { struct: "Plane stress", heat: "Steady heat conduction", flow: "Steady laminar flow" };
    return { name: "My drawn model", cat: m.phys === "struct" ? "struct" : m.phys === "heat" ? "heat" : "flow", custom: true,
      about: "Your own shape: draw the part and any holes, then tap each edge to fix it, load it, heat it or let fluid in and out.",
      params,
      build(P) {
        const sk = FS.newSketch({ system: "si", over: {} }), mt = m.phys === "struct" ? solid(P.mat) : m.phys === "heat" ? (P.mat === "al" ? Object.assign(mat("al"), { k: 205 }) : mat(P.mat)) : mat(P.mat);
        sk.regionDefaults.outer = mt; sk.regionDefaults.inner = mat("void");
        if (m.phys === "struct") sk.physics.struct = { on: true, model: "stress", thickness: (+m.thick || 10) / 1000 };
        else if (m.phys === "heat") Object.assign(sk.physics, { solveFlow: false, solveHeat: true });
        else Object.assign(sk.physics, { solveHeat: false, solveFlow: true, Tref: 293.15 });
        for (const sh of m.shapes) {
          const ents = sh.t === "rect" ? FS.rectangle(sk, sh.x0 * u, sh.y0 * u, sh.x1 * u, sh.y1 * u)
            : sh.t === "circle" ? [sk.add(new FS.Circle([sh.cx * u, sh.cy * u], sh.r * u))] : sh.pts.map((p, i, a) => sk.add(new FS.Line([p[0] * u, p[1] * u], [a[(i + 1) % a.length][0] * u, a[(i + 1) % a.length][1] * u])));
          if (sh.t === "circle") ents[0].h = Math.max(sh.r * u / 6, span * u / 80);
          ents.forEach((e, i) => {
            const key = sh.id + "_" + i, bc = m.bcs[key]; if (!bc) return;
            const v = +(P["e" + key] ?? bc.v ?? (kindOf(m, bc.kind) || [])[4]), v2 = +(P["e" + key + "b"] ?? bc.v2 ?? (kindOf(m, bc.kind) || [])[7]);
            if (m.phys === "struct") {
              if (bc.kind === "fixed" || bc.kind === "roller") e.bc.sbc = bc.kind;
              else if (bc.kind === "force") { const d = { down: [0, -1], up: [0, 1], left: [-1, 0], right: [1, 0] }[bc.dir || "down"]; e.bc.sbc = "force"; e.bc.sval = [d[0] * v, d[1] * v]; }
              else if (bc.kind === "pressure") { e.bc.sbc = "pressure"; e.bc.sval = [v * MPa, 0]; }
            } else if (m.phys === "heat") {
              if (bc.kind === "temperature") { e.bc.heat = "temperature"; e.bc.heatVal = [v + 273.15, 0]; }
              else if (bc.kind === "convection") { e.bc.heat = "convection"; e.bc.heatVal = [v, v2 + 273.15]; }
              else if (bc.kind === "flux") { e.bc.heat = "flux"; e.bc.heatVal = [v, 0]; }
              else e.bc.heat = "insulated";
            } else {
              if (bc.kind === "inlet") { e.bc.flow = "inlet"; e.bc.flowVal = [v, 0]; }
              else if (bc.kind === "outlet") { e.bc.flow = "pressure"; e.bc.flowVal = [0]; }
              else if (bc.kind === "slip") e.bc.flow = "slip";
            }
          });
        }
        if (m.phys === "heat") for (const e of sk.entities) if (!e.bc.heat || e.bc.heat === "none") e.bc.heat = "insulated";
        return { sk, h: span * u / 28 };
      },
      fields: m.phys === "struct" ? ["vm", "sxx", "syy", "disp"] : m.phys === "heat" ? ["T"] : ["speed", "p", "u"], lu: m.unit,
      probes: () => ({}), hand: null,
      model: (P) => `${PH[m.phys]} in your own ${span} ${m.unit} model: ${((mats.find((x) => x[0] === P.mat) || [, P.mat])[1] || "").toLowerCase()}${m.phys === "struct" ? `, ${m.thick || 10} mm thick` : ""}, ${m.shapes.filter((x) => x.hole).length} hole(s).` };
  }
  FS.simTpl = (id, P) => id === "custom" ? customTpl(P) : FS.LESSON_SIMS[id] || null;

  // every study also has a mesh setting: coarse is fastest (best for students' sliders), fine is smoother
  FS.SIM_MESH = { k: "mesh", label: "Mesh", choice: [["coarse", "Coarse (fastest)"], ["std", "Standard"], ["fine", "Fine (smoother, bigger file)"]], def: "std" };
  const MESHF = { coarse: 1.5, std: 1, fine: 0.65 };
  FS.simParams = (id, P) => { const T = FS.simTpl(id, P); return T ? T.params.concat([FS.SIM_MESH]) : []; };
  FS.simDefaults = (id, P) => Object.fromEntries(FS.simParams(id, P).map((p) => [p.k, p.def]));

  /* solve a ready-made study and return its snapshot */
  FS.runLessonSim = async function (id, P, log) {
    const T = FS.simTpl(id, P); if (!T) throw new Error("Unknown study " + id);
    if (T.custom) { const bad = FS.simCustomCheck(P.m); if (bad) throw new Error(bad); }
    P = Object.assign(FS.simDefaults(id, P), P || {});
    const { sk, h } = T.build(P), f = MESHF[P.mesh] || 1;
    if (f !== 1) { for (const z of sk.mesh.zones || []) z.h *= f; for (const e of sk.entities) if (e.h) e.h *= f; }
    const { s, fe, kind } = await FS.quickSolve(sk, h * f, log);
    const snap = FS.simSnapshot(fe, s, sk, kind, { fields: T.fields, title: T.name, lu: T.lu, view: T.view, sy: typeof T.sy === "function" ? T.sy(P) : T.sy, probes: T.probes(P), model: T.model(P) });
    if (T.view) snap.view = T.view;
    const hd = T.hand && T.hand(P); if (hd) snap.hand = hd;
    snap.tpl = id; snap.P = JSON.parse(JSON.stringify(P)); return snap;
  };
})();

/* ---------------------------------------------------------------------------------------------- animated view
   A lesson step (or problem) holds   anim = { type: "sim", snap, field, labels: [...], adjust: { label, answer }, slider }
   labels: { probe: "name" | at: [x, y] | ext: "max"|"min", name, text (optional, "{v}" = value), dx, dy (box offset as
   a fraction of the picture, set by dragging; absent = placed automatically) }
   adjust: the field is scaled so labels[adjust.label] shows adjust.answer (k = answer / simulated value); the answer
   is in the display unit.
   sliders: [{ k, min, max, step }] values students may change (each re-solves the study); the older single `slider`
   key still works.
   style: { cmap, range: [lo, hi] (display units) | null, contours: n, mesh, bar, title, motion, speed, deform,
   crop: [x0, y0, x1, y1] (snapshot units) | null, fs: text size factor }
   units: { "MPa": "psi", "°C": "°F", ... } display unit for each snapshot unit
   notes: [{ type: "text"|"arrow"|"dim"|"box", a: [x, y], b: [x, y], text, col }] annotations in snapshot units */
(function () {
  const COLORS = { struct: "steel", flow: "steel", flowheat: "steel", heat: "fireice", mag: "aurora", gas: "lava" };
  const cache = new WeakMap();   // per anim spec: raster, particles, contour lines, live re-solve
  const C = (spec) => { let c = cache.get(spec); if (!c) { c = {}; cache.set(spec, c); } return c; };
  const fmtV = (v) => { if (!isFinite(v)) return "–"; v = +v.toPrecision(3); const a = Math.abs(v); if (a !== 0 && (a >= 1e5 || a < 1e-3)) return v.toExponential(2).replace("e", "×10^").replace(/\^\+?(-?)0*(\d+)/, (m, s, d) => "^" + s + d).replace(/\^(-?\d+)/, (m, e) => [...e].map((ch) => "⁻⁰¹²³⁴⁵⁶⁷⁸⁹"["-0123456789".indexOf(ch)]).join("")); return (+v.toPrecision(3)).toString(); };
  FS.simFmt = fmtV;
  FS.simSnapOf = (spec) => (C(spec).live && C(spec).live.snap) || spec.snap;
  const fieldOf = (spec, snap) => (snap.f[spec.field] ? spec.field : snap.main);
  // picture style (teacher's choices over the defaults)
  const STYLE0 = { cmap: "auto", range: null, contours: 0, mesh: false, bar: true, title: true, motion: true, speed: 1, deform: 1, crop: null, fs: 1 };
  FS.simStyle = (spec) => Object.assign({}, STYLE0, spec.style || {});
  const MAPS = { classic: [[8, 10, 40], [0, 140, 220], [80, 230, 200], [255, 230, 90], [255, 90, 40]], rainbow: [[40, 30, 150], [0, 120, 255], [0, 210, 200], [90, 230, 80], [255, 220, 30], [240, 60, 30]],
    grey: [[18, 18, 22], [120, 122, 130], [240, 240, 245]], heat: [[10, 0, 0], [150, 0, 0], [255, 90, 0], [255, 220, 60], [255, 255, 230]] };
  FS.SIM_MAP_NAMES = { auto: "Automatic", classic: "Classic", rainbow: "Rainbow", fireice: "Fire & ice", aurora: "Aurora", neon: "Neon", lava: "Lava", heat: "Heat", grey: "Greyscale" };
  FS.simMap = (name) => MAPS[name] || (FS.VIBRANT_MAPS && FS.VIBRANT_MAPS[name]) || MAPS.classic;
  // display units: [factor, offset] from the snapshot's unit
  const UCONV = {
    MPa: { MPa: [1, 0], kPa: [1e3, 0], GPa: [1e-3, 0], psi: [145.0377, 0], ksi: [0.1450377, 0] },
    mm: { mm: [1, 0], "µm": [1e3, 0], m: [1e-3, 0], in: [1 / 25.4, 0] },
    "°C": { "°C": [1, 0], K: [1, 273.15], "°F": [1.8, 32] },
    "m/s": { "m/s": [1, 0], "mm/s": [1e3, 0], "cm/s": [100, 0], "km/h": [3.6, 0], "ft/s": [3.28084, 0] },
    Pa: { Pa: [1, 0], kPa: [1e-3, 0], bar: [1e-5, 0], psi: [1.450377e-4, 0], atm: [1 / 101325, 0] },
    T: { T: [1, 0], mT: [1e3, 0], G: [1e4, 0] },
    "A/mm²": { "A/mm²": [1, 0], "A/m²": [1e6, 0] },
    "kg/m³": { "kg/m³": [1, 0], "g/cm³": [1e-3, 0] },
  };
  FS.SIM_UNITS = UCONV;
  FS.simUnit = (spec, u) => { const to = spec.units && spec.units[u]; return to && UCONV[u] && UCONV[u][to] ? to : u; };
  const convOf = (spec, u) => (UCONV[u] && UCONV[u][FS.simUnit(spec, u)]) || [1, 0];
  // change the display units, keeping the teacher's answer the same quantity
  FS.simSetUnits = (spec, units) => {
    const snap = spec.snap, u0 = snap && snap.fl[fieldOf(spec, snap)].unit, a = spec.adjust;
    const [c0, o0] = convOf(spec, u0); spec.units = Object.assign({}, units);
    const [c1, o1] = convOf(spec, u0);
    if (a && a.answer != null && isFinite(+a.answer)) a.answer = +(((+a.answer - o0) / c0) * c1 + o1).toPrecision(4);
    return spec;
  };
  const viewOf = (spec) => (spec.style && spec.style.crop) || null;
  // where a label points (snapshot length units); view limits where the maximum / minimum are searched
  FS.simLabelPoint = function (snap, L, field, view) {
    if (L.probe && snap.probes[L.probe]) return snap.probes[L.probe];
    if (L.ext) { const e = FS.simExtreme(snap, field, L.ext, view); return e ? [e[0], e[1]] : null; }
    return L.at || null;
  };
  const ptOf = (spec, snap, L, fk) => FS.simLabelPoint(snap, L, fk, viewOf(spec));
  FS.simLabelName = (L) => L.name || (L.probe ? L.probe : L.ext === "max" ? "maximum" : L.ext === "min" ? "minimum" : "here");
  // scale for the teacher's answer: shown = base + k (sim - base); base = lowest value for temperatures, else 0
  // (k is always taken from the teacher's own snapshot, so a student's slider changes the values the labels show)
  // then converted to the display unit: displayed = cf (base + k (sim - base)) + co
  FS.simScale = function (spec, snap) {
    snap = spec.snap || snap || FS.simSnapOf(spec); const fk = fieldOf(spec, snap), u0 = snap.fl[fk].unit, base = u0 === "°C" ? FS.simRange(snap, fk)[0] : 0, [cf, co] = convOf(spec, u0);
    let k = 1, raw = NaN; const a = spec.adjust;
    if (spec.labels && a && spec.labels[a.label]) { const p = ptOf(spec, snap, spec.labels[a.label], fk); raw = p ? FS.simValue(snap, fk, p[0], p[1]) : NaN; }
    if (a && a.answer != null && isFinite(+a.answer) && isFinite(raw) && Math.abs(raw - base) > 1e-30) k = ((+a.answer - co) / cf - base) / (raw - base);
    const show = (v) => cf * (base + k * (v - base)) + co;
    return { k, base, raw, rawShow: cf * raw + co, unit: FS.simUnit(spec, u0), show, inv: (d) => base + ((d - co) / cf - base) / k };
  };
  FS.simLabelText = function (spec, snap, L, sc) {
    // (a label may read another field of the result, e.g. the tip deflection on a stress picture: plain values, no answer scaling)
    if (L.field && L.field !== fieldOf(spec, snap) && snap.f[L.field]) { const u0 = snap.fl[L.field].unit, [cf, co] = convOf(spec, u0); sc = { unit: FS.simUnit(spec, u0), show: (v) => cf * v + co }; }
    const fk = L.field && snap.f[L.field] ? L.field : fieldOf(spec, snap), p = ptOf(spec, snap, L, fk), u = sc.unit, [lo, hi] = FS.simRange(snap, fk);
    let v = p ? sc.show(FS.simValue(snap, fk, p[0], p[1])) : NaN; if (Math.abs(v) < 1e-4 * Math.max(Math.abs(sc.show(lo)), Math.abs(sc.show(hi)))) v = 0;   // numerical noise on a zero
    const val = `${fmtV(v)}${u ? " " + u : ""}`;
    if (typeof L.fx === "function") return L.fx(v);
    return L.text ? (L.text.includes("{v}") ? L.text.replace("{v}", val) : L.text) : `${FS.simLabelName(L)}: ${val}`;
  };

  function mapper(snap, W, H, top, bot, crop) {
    const vb = crop || snap.view || FS.simLocator(snap).box, sy = snap.sy || 1, pad = 10;
    const bw = (vb[2] - vb[0]) || 1, bh = ((vb[3] - vb[1]) || 1) * sy, aw = W - 2 * pad, ah = H - top - bot, s = Math.min(aw / bw, ah / bh);
    const ox = pad + (aw - s * bw) / 2, oy = top + (ah - s * bh) / 2;
    return { s, sy, X: (x) => ox + (x - vb[0]) * s, Y: (y) => oy + (vb[3] * sy - y * sy) * s, ix: (X) => vb[0] + (X - ox) / s, iy: (Y) => (vb[3] * sy - (Y - oy) / s) / sy, box: [ox, oy, ox + s * bw, oy + s * bh] };
  }
  function colorFn(snap, fk, spec) {
    let [lo, hi] = FS.simRange(snap, fk); const signed = lo < 0 && hi > 0; if (signed) { const m = Math.max(-lo, hi); lo = -m; hi = m; }
    const st = spec ? FS.simStyle(spec) : STYLE0;
    if (st.range && isFinite(st.range[0]) && isFinite(st.range[1]) && st.range[1] !== st.range[0]) { const sc = FS.simScale(spec, snap); lo = sc.inv(+st.range[0]); hi = sc.inv(+st.range[1]); if (hi < lo) [lo, hi] = [hi, lo]; }
    const name = st.cmap && st.cmap !== "auto" ? st.cmap : signed ? "fireice" : COLORS[snap.kind] || "classic", c = FS.simMap(name);
    const col = (v) => { let t = (v - lo) / ((hi - lo) || 1); t = Math.max(0, Math.min(1, t)) * (c.length - 1); const k = Math.min(c.length - 2, Math.floor(t)), f = t - k; return [0, 1, 2].map((j) => c[k][j] + f * (c[k + 1][j] - c[k][j])); };
    return { col, lo, hi };
  }
  // the coloured field at device resolution, plus which 4-px cells the model covers (for placing labels off it)
  function raster(spec, snap, fk, M, pw, ph, dpr) {
    const st = FS.simStyle(spec), c = C(spec), key = [pw, ph, fk, snap === spec.snap ? 0 : snap.P && JSON.stringify(snap.P), M.s, M.box[0], M.box[1], st.cmap, JSON.stringify(st.range), st.mesh, JSON.stringify(spec.adjust), JSON.stringify(spec.units)].join("|");
    if (c.rkey === key) return c.r;
    const cv = document.createElement("canvas"); cv.width = pw; cv.height = ph; const g = cv.getContext("2d"), img = g.createImageData(pw, ph), d = img.data, V = snap.V, T = snap.T, F = snap.f[fk], cf = colorFn(snap, fk, spec);
    const G = 4, gw = Math.ceil(pw / dpr / G), gh = Math.ceil(ph / dpr / G), cover = new Uint8Array(gw * gh);
    const cols = F.map((v) => v == null ? null : cf.col(v));
    for (let t = 0; t < T.length; t += 3) {
      const a = T[t], b = T[t + 1], cc = T[t + 2]; if (!cols[a] || !cols[b] || !cols[cc]) continue;
      const ax = M.X(V[2 * a]) * dpr, ay = M.Y(V[2 * a + 1]) * dpr, bx = M.X(V[2 * b]) * dpr, by = M.Y(V[2 * b + 1]) * dpr, cx = M.X(V[2 * cc]) * dpr, cy = M.Y(V[2 * cc + 1]) * dpr;
      const det = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy); if (Math.abs(det) < 1e-9) continue;
      const i0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), i1 = Math.min(pw - 1, Math.ceil(Math.max(ax, bx, cx))), j0 = Math.max(0, Math.floor(Math.min(ay, by, cy))), j1 = Math.min(ph - 1, Math.ceil(Math.max(ay, by, cy)));
      const A = cols[a], B = cols[b], Cc = cols[cc];
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const px = i + 0.5, py = j + 0.5, l1 = ((by - cy) * (px - cx) + (cx - bx) * (py - cy)) / det, l2 = ((cy - ay) * (px - cx) + (ax - cx) * (py - cy)) / det, l3 = 1 - l1 - l2;
        if (l1 < -1e-4 || l2 < -1e-4 || l3 < -1e-4) continue; const o = 4 * (j * pw + i);
        d[o] = l1 * A[0] + l2 * B[0] + l3 * Cc[0]; d[o + 1] = l1 * A[1] + l2 * B[1] + l3 * Cc[1]; d[o + 2] = l1 * A[2] + l2 * B[2] + l3 * Cc[2]; d[o + 3] = 255;
        cover[Math.min(gh - 1, Math.floor(j / dpr / G)) * gw + Math.min(gw - 1, Math.floor(i / dpr / G))] = 1;
      }
    }
    g.putImageData(img, 0, 0);
    if (st.mesh) { g.strokeStyle = "rgba(255,255,255,.18)"; g.lineWidth = 0.6 * dpr; g.beginPath();   // the mesh, faint
      for (let t = 0; t < T.length; t += 3) { const P3 = [T[t], T[t + 1], T[t + 2]].map((i) => [M.X(V[2 * i]) * dpr, M.Y(V[2 * i + 1]) * dpr]); g.moveTo(P3[0][0], P3[0][1]); g.lineTo(P3[1][0], P3[1][1]); g.lineTo(P3[2][0], P3[2][1]); g.closePath(); }
      g.stroke(); }
    // outline of the model: edges used by one triangle only
    const cnt = new Map(); for (let t = 0; t < T.length; t += 3) for (let k = 0; k < 3; k++) { const a = T[t + k], b = T[t + (k + 1) % 3], kk = a < b ? a + "," + b : b + "," + a; cnt.set(kk, (cnt.get(kk) || 0) + 1); }
    const edges = []; for (const [kk, n] of cnt) if (n === 1) edges.push(kk.split(",").map(Number));
    c.rkey = key; c.r = { cv, cover, G, gw, gh, cf, edges }; return c.r;
  }
  // flux lines (magnets): contour segments of A, computed once per snapshot
  function contours(snap, F, n) {
    const V = snap.V, T = snap.T; let lo = Infinity, hi = -Infinity; for (const v of F) if (v != null) { if (v < lo) lo = v; if (v > hi) hi = v; }
    const out = []; if (!(hi > lo)) return out; const step = (hi - lo) / n;
    for (let t = 0; t < T.length; t += 3) { const id = [T[t], T[t + 1], T[t + 2]], vv = id.map((i) => F[i]); if (vv.some((x) => x == null)) continue;
      for (let l = 1; l < n; l++) { const lev = lo + l * step, pts = [];
        for (let k = 0; k < 3; k++) { const a = id[k], b = id[(k + 1) % 3], fa = F[a] - lev, fb = F[b] - lev; if ((fa < 0) !== (fb < 0)) { const s = fa / (fa - fb); pts.push([V[2 * a] + s * (V[2 * b] - V[2 * a]), V[2 * a + 1] + s * (V[2 * b + 1] - V[2 * a + 1])]); } }
        if (pts.length === 2) out.push(pts); } }
    return out;
  }
  // per-triangle gradient (for heat: dots drift from hot to cold)
  function gradAt(snap, F, x, y) {
    const L = FS.simLocator(snap).find(x, y); if (!L) return null; const V = snap.V, [a, b, c] = L;
    const x1 = V[2 * a], y1 = V[2 * a + 1], x2 = V[2 * b], y2 = V[2 * b + 1], x3 = V[2 * c], y3 = V[2 * c + 1], det = (x2 - x1) * (y3 - y1) - (x3 - x1) * (y2 - y1); if (!det) return null;
    const gx = ((F[b] - F[a]) * (y3 - y1) - (F[c] - F[a]) * (y2 - y1)) / det, gy = ((F[c] - F[a]) * (x2 - x1) - (F[b] - F[a]) * (x3 - x1)) / det; return [-gx, -gy];
  }
  const vel = (snap, x, y) => { if (snap.vec === "uv") { const u = FS.simValue(snap, "_u", x, y), v = FS.simValue(snap, "_v", x, y); return isFinite(u) && isFinite(v) ? [u, v] : null; } if (snap.vec === "grad") return gradAt(snap, snap.f[snap.main], x, y); return null; };
  const hitBox = (x, y, B) => B.some((b) => x > b[0] - 2 && x < b[2] + 2 && y > b[1] - 2 && y < b[3] + 2);
  const segHitsBox = (x0, y0, x1, y1, b) => { // Liang-Barsky against a slightly larger box
    let t0 = 0, t1 = 1; const dx = x1 - x0, dy = y1 - y0, L = b[0] - 3, Tt = b[1] - 3, R = b[2] + 3, Bt = b[3] + 3;
    for (const [p, q] of [[-dx, x0 - L], [dx, R - x0], [-dy, y0 - Tt], [dy, Bt - y0]]) { if (p === 0) { if (q < 0) return false; } else { const r = q / p; if (p < 0) { if (r > t1) return false; if (r > t0) t0 = r; } else { if (r < t0) return false; if (r < t1) t1 = r; } } }
    return t1 >= t0; };

  /* annotations: text, arrows, dimension lines and boxes, in snapshot units so they stay on the model */
  const NOTE_COL = { w: "#ffffff", y: "#ffd27f", c: "#7fe3ff", p: "#ff9ad5", g: "#9dffa8" };
  FS.SIM_NOTE_COLS = NOTE_COL;
  const clipOut = (x0, y0, x1, y1, b) => {   // the parts of a segment outside a box
    if (!b) return [[x0, y0, x1, y1]];
    let t0 = 0, t1 = 1; const dx = x1 - x0, dy = y1 - y0, L = b[0] - 3, T = b[1] - 3, R = b[2] + 3, B = b[3] + 3;
    for (const [p, q] of [[-dx, x0 - L], [dx, R - x0], [-dy, y0 - T], [dy, B - y0]]) { if (p === 0) { if (q < 0) return [[x0, y0, x1, y1]]; } else { const r = q / p; if (p < 0) { if (r > t1) return [[x0, y0, x1, y1]]; if (r > t0) t0 = r; } else { if (r < t0) return [[x0, y0, x1, y1]]; if (r < t1) t1 = r; } } }
    const out = []; if (t0 > 0.002) out.push([x0, y0, x0 + dx * t0, y0 + dy * t0]); if (t1 < 0.998) out.push([x0 + dx * t1, y0 + dy * t1, x1, y1]); return out;
  };
  FS.simNoteText = (n, snap) => { const d = n.b ? Math.hypot(n.b[0] - n.a[0], n.b[1] - n.a[1]) : 0, dv = `${fmtV(d)} ${snap.lu}`; return n.type === "dim" ? (n.text ? n.text.replace("{d}", dv) : dv) : (n.text || ""); };
  function noteLayout(spec, snap, g, W, H, M, fs, y0, y1) {   // text boxes kept inside the picture (between y0 and y1)
    const out = [], fit = (x, y, w, h) => [Math.max(3, Math.min(W - w - 3, x)), Math.max(y0 + 2, Math.min(y1 - h - 2, y))];
    (spec.notes || []).forEach((n, i) => {
      if (!n || !n.a) return;
      const col = NOTE_COL[n.col] || NOTE_COL.w, text = FS.simNoteText(n, snap), A = [M.X(n.a[0]), M.Y(n.a[1])], B = n.b ? [M.X(n.b[0]), M.Y(n.b[1])] : A;
      g.font = `600 ${fs}px system-ui`; const w = text ? g.measureText(text).width + 12 : 0, h = fs + 10;
      let box = null; const segs = [], heads = [];
      const boxAt = (cx, cy) => { const [x, y] = fit(cx - w / 2, cy - h / 2, w, h); return [x, y, x + w, y + h]; };
      if (n.type === "text") box = text ? boxAt(A[0], A[1]) : null;
      else if (n.type === "arrow") { const L = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1, ux = (B[0] - A[0]) / L, uy = (B[1] - A[1]) / L;
        if (text) box = boxAt(A[0] - ux * (w / 2 + 2), A[1] - uy * (h / 2 + 2));
        segs.push(...clipOut(A[0], A[1], B[0] - ux * 6, B[1] - uy * 6, box)); heads.push([B[0], B[1], Math.atan2(uy, ux)]); }
      else if (n.type === "dim") { const L = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1, ux = (B[0] - A[0]) / L, uy = (B[1] - A[1]) / L, nx = -uy * 6, ny = ux * 6;
        // (text in a gap of the line; a short dimension gets its text beside the line instead)
        const along = Math.abs(ux) * w + Math.abs(uy) * h, off = along > L - 28 ? Math.abs(uy) * w / 2 + Math.abs(ux) * h / 2 + 8 : 0;
        if (text) box = boxAt((A[0] + B[0]) / 2 - nx / 6 * off, (A[1] + B[1]) / 2 - ny / 6 * off);
        segs.push(...clipOut(A[0] + ux * 6, A[1] + uy * 6, B[0] - ux * 6, B[1] - uy * 6, box), [A[0] - nx, A[1] - ny, A[0] + nx, A[1] + ny], [B[0] - nx, B[1] - ny, B[0] + nx, B[1] + ny]);
        heads.push([B[0], B[1], Math.atan2(uy, ux)], [A[0], A[1], Math.atan2(-uy, -ux)]); }
      else if (n.type === "box") { const x0 = Math.min(A[0], B[0]), x1 = Math.max(A[0], B[0]), y0 = Math.min(A[1], B[1]), y1 = Math.max(A[1], B[1]);
        if (text) { const [x, y] = fit(x0, y0 - h - 3, w, h); box = [x, y, x + w, y + h]; }
        for (const sg of [[x0, y0, x1, y0], [x1, y0, x1, y1], [x1, y1, x0, y1], [x0, y1, x0, y0]]) segs.push(...clipOut(...sg, box)); }
      out.push({ i, n, col, text, size: fs, box, segs, heads });
    });
    return out;
  }
  function drawNotes(g, notes, labBoxes, W, y0, y1) {
    // lines never run under any text: each note's lines get a gap round every other text box
    const tb = notes.filter((q) => q.box).map((q) => q.box).concat(labBoxes || []);
    for (const q of notes) {
      let sg = q.segs; for (const b of tb) if (b !== q.box) sg = [].concat(...sg.map((s) => clipOut(s[0], s[1], s[2], s[3], b)));
      g.save(); g.beginPath(); g.rect(0, y0, W, y1 - y0); g.clip();
      g.strokeStyle = q.col; g.fillStyle = q.col; g.lineWidth = 1.7; g.setLineDash(q.n.type === "box" ? [6, 4] : []);
      if (sg.length) { g.beginPath(); for (const s of sg) { g.moveTo(s[0], s[1]); g.lineTo(s[2], s[3]); } g.stroke(); }
      g.setLineDash([]);
      for (const [x, y, an] of q.heads) { if (hitBox(x, y, tb)) continue; g.beginPath(); g.moveTo(x, y); g.lineTo(x - 10 * Math.cos(an - 0.38), y - 10 * Math.sin(an - 0.38)); g.lineTo(x - 10 * Math.cos(an + 0.38), y - 10 * Math.sin(an + 0.38)); g.closePath(); g.fill(); }
      if (q.box) { const b = q.box; g.fillStyle = "rgba(5,9,18,.88)"; g.beginPath(); if (g.roundRect) g.roundRect(b[0], b[1], b[2] - b[0], b[3] - b[1], 6); else g.rect(b[0], b[1], b[2] - b[0], b[3] - b[1]); g.fill();
        g.fillStyle = q.col; g.font = `600 ${q.size}px system-ui`; g.textAlign = "left"; g.textBaseline = "middle"; g.fillText(q.text, b[0] + 6, (b[1] + b[3]) / 2 + 0.5); }
      g.restore();
    }
  }
  FS.simNotesAt = (spec) => C(spec).notes || [];

  /* place the label boxes: kept where the teacher dragged them, otherwise the nearest spot off the model, clear of
     the other boxes and with a leader that crosses no other box; segs = lines already drawn (annotations) */
  FS.simPlaceLabels = function (spec, snap, g, W, H, M, R, reserved, segs) {
    const fk = fieldOf(spec, snap), sc = FS.simScale(spec, snap), st = FS.simStyle(spec), fs = Math.round(W < 360 ? 11 * Math.min(1, st.fs || 1) : 12 * (st.fs || 1)), items = [];
    segs = segs || [];
    const pts = (spec.labels || []).map((L) => { const p = ptOf(spec, snap, L, L.field && snap.f[L.field] ? L.field : fk); if (!p) return null; const x = M.X(p[0]), y = M.Y(p[1]); return x >= M.box[0] - 2 && x <= M.box[2] + 2 && y >= M.box[1] - 2 && y <= M.box[3] + 2 ? [x, y] : null; });
    g.font = `600 ${fs}px system-ui`;
    (spec.labels || []).forEach((L, i) => {
      if (!pts[i]) return;
      const [px, py] = pts[i], text = FS.simLabelText(spec, snap, L, sc); let w = g.measureText(text).width + 12, size = fs;
      if (w > W - 8) { size = Math.max(8, fs * (W - 20) / (w - 12)); g.font = `600 ${size}px system-ui`; w = g.measureText(text).width + 12; g.font = `600 ${fs}px system-ui`; }
      const ans = i === (spec.adjust && spec.adjust.label) && spec.adjust.answer != null;
      items.push({ i, L, px, py, text, size, w, h: size + 10, b: null, lead: null, ans, col: L.col && NOTE_COL[L.col] ? NOTE_COL[L.col] : ans ? "#ffd27f" : "#fff" });
    });
    const yTop = st.title ? 24 : 3, fit = (q, x, y) => [Math.max(3, Math.min(W - q.w - 3, x)), Math.max(yTop, Math.min(H - q.h - 3, y))];
    const leadOf = (b, px, py) => [Math.max(b[0], Math.min(b[2], px)), Math.max(b[1], Math.min(b[3], py)), px, py];
    const crosses = (A, B) => { const [ax, ay, px, py] = A, [qx, qy, rx, ry] = B, den = (rx - qx) * (py - ay) - (ry - qy) * (px - ax); if (!den) return false; const u = ((ax - qx) * (py - ay) - (ay - qy) * (px - ax)) / den, v = ((ax - qx) * (ry - qy) - (ay - qy) * (rx - qx)) / den; return u > 0 && u < 1 && v > 0 && v < 1; };
    // cost of box q at (x, y) against every other label already placed and the annotations
    const cost = (q, x, y, d) => {
      const b = [x, y, x + q.w, y + q.h], others = items.filter((o) => o !== q && o.b), boxes = others.map((o) => o.b).concat(reserved), lead = leadOf(b, q.px, q.py);
      let cov = 0, n = 0; for (let yy = y; yy < y + q.h; yy += R.G) for (let xx = x; xx < x + q.w; xx += R.G) { n++; cov += R.cover[Math.min(R.gh - 1, Math.floor(yy / R.G)) * R.gw + Math.min(R.gw - 1, Math.floor(xx / R.G))]; }
      const ov = boxes.some((o) => b[0] < o[2] + 4 && o[0] < b[2] + 4 && b[1] < o[3] + 4 && o[1] < b[3] + 4);
      const cross = boxes.some((o) => segHitsBox(lead[0], lead[1], lead[2], lead[3], o)) || others.some((o) => crosses(lead, o.lead)) || segs.some((sg) => crosses(lead, sg));
      const onLead = others.some((o) => segHitsBox(o.lead[0], o.lead[1], o.lead[2], o.lead[3], b)) || segs.some((sg) => segHitsBox(sg[0], sg[1], sg[2], sg[3], b));
      const onPoint = pts.some((p) => p && p[0] > x - 6 && p[0] < x + q.w + 6 && p[1] > y - 6 && p[1] < y + q.h + 6);
      return (cov / Math.max(1, n)) * 8 + (ov ? 100 : 0) + (cross ? 40 : 0) + (onLead ? 40 : 0) + (onPoint ? 60 : 0) + d / 120;
    };
    const place = (q) => {
      let bc = Infinity, best = null;
      const tryAt = (x, y, d) => { const c = cost(q, x, y, d); if (c < bc) { bc = c; best = [x, y]; } };
      for (const d of [22, 36, 54, 78, 110, 150, 200]) for (let a = 0; a < 16; a++) { const an = a / 16 * 2 * Math.PI, [x, y] = fit(q, q.px + Math.cos(an) * (d + q.w / 2) - q.w / 2, q.py + Math.sin(an) * (d + q.h / 2) - q.h / 2); tryAt(x, y, d); }
      if (bc >= 30) for (let y = yTop; y <= H - q.h - 3; y += 8) for (let x = 3; x <= W - q.w - 3; x += 10) tryAt(x, y, Math.hypot(x + q.w / 2 - q.px, y + q.h / 2 - q.py));   // nothing clean near the point: anywhere
      q.b = [best[0], best[1], best[0] + q.w, best[1] + q.h]; q.lead = leadOf(q.b, q.px, q.py); q.c = bc;
    };
    // teacher-placed boxes stay where they were dragged; the rest are placed in turn, then any that ended up in
    // conflict is placed again now that it can see every other label
    for (const q of items) if (q.L.dx != null && q.L.dy != null) { const [x, y] = fit(q, q.px + q.L.dx * W - q.w / 2, q.py + q.L.dy * H - q.h / 2); q.b = [x, y, x + q.w, y + q.h]; q.lead = leadOf(q.b, q.px, q.py); q.fixed = true; }
    for (const q of items) if (!q.fixed) place(q);
    for (let pass = 0; pass < 2; pass++) for (const q of items) if (!q.fixed && cost(q, q.b[0], q.b[1], 0) >= 30) place(q);
    // a label that must stay (the answer) and still sits on something: smaller text until it fits
    for (const q of items) while (!q.fixed && q.ans && q.size > 8 && cost(q, q.b[0], q.b[1], 0) >= 100) { const k = Math.max(8, q.size * 0.85) / q.size; q.size *= k; q.w = (q.w - 12) * k + 12; q.h = q.size + 10; place(q); }
    // any other label still on top of something (e.g. bigger text and wide tabular digits): somewhat smaller, at most to 75 %
    for (const q of items) { const floor = Math.max(9, q.size * 0.75);
      while (!q.fixed && !q.ans && q.size > floor && cost(q, q.b[0], q.b[1], 0) >= 100) { const k = Math.max(floor, q.size * 0.9) / q.size; q.size *= k; q.w = (q.w - 12) * k + 12; q.h = q.size + 10; place(q); } }
    // a small picture that still cannot fit a label cleanly leaves it out (never the answer or a dragged one)
    if (W < 360) for (const q of items.slice()) if (!q.fixed && !q.ans && cost(q, q.b[0], q.b[1], 0) >= 30) items.splice(items.indexOf(q), 1);
    return items.map((q) => ({ i: q.i, b: q.b, text: q.text, size: q.size, px: q.px, py: q.py, lead: q.lead, col: q.col }));
  };

  // the values students may change: [{ k, label, unit, min, max, step }] (template parameter with the teacher's range)
  FS.simSliders = function (spec) {
    const T = spec.snap && spec.snap.tpl && FS.simTpl(spec.snap.tpl, spec.snap.P); if (!T) return [];
    const list = spec.sliders || (spec.slider ? [{ k: spec.slider }] : []);
    return list.map((x) => { const p = T.params.find((q) => q.k === x.k && !q.choice); if (!p) return null; const o = Object.assign({}, p, x.min != null ? { min: +x.min } : {}, x.max != null ? { max: +x.max } : {}, x.step != null ? { step: +x.step } : {}); o.def = spec.snap.P[p.k]; return o; }).filter(Boolean);
  };

  /* draw one frame */
  FS.simDraw = function (spec, g, W, H, t, P) {
    const snap = FS.simSnapOf(spec), c = C(spec); if (!snap) return;
    const st = FS.simStyle(spec), fk = fieldOf(spec, snap), dpr = Math.hypot(g.getTransform().a, g.getTransform().b) || 1, top = st.title ? 24 : 6, bot = st.bar ? 34 : 6;
    const M = mapper(snap, W, H, top, bot, st.crop), pw = Math.round(W * dpr), ph = Math.round(H * dpr), fs = Math.round(W < 360 ? 11 * Math.min(1, st.fs || 1) : 12 * (st.fs || 1));
    g.fillStyle = "#04060c"; g.fillRect(0, 0, W, H);
    const R = typeof document !== "undefined" ? raster(spec, snap, fk, M, pw, ph, dpr) : null;
    if (R) { g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(R.cv, 0, 0); g.restore(); }
    // title, colour bar
    const sc = FS.simScale(spec, snap), unit = sc.unit, cf = R ? R.cf : colorFn(snap, fk, spec), busy = c.live && c.live.busy;
    const reserved = [];
    if (st.title) {
      const title = spec.title || snap.title;
      g.font = "700 12px system-ui"; g.textBaseline = "middle"; g.textAlign = "left"; g.fillStyle = "rgba(255,255,255,.92)";
      const roomT = W - 16 - (busy ? 70 : 0); const tw = g.measureText(title).width; if (tw > roomT) g.font = `700 ${Math.max(8, 12 * roomT / tw)}px system-ui`; g.fillText(title, 8, 12);
      reserved.push([0, 0, W, top - 2]);
    }
    if (busy) { g.font = "600 11px system-ui"; g.textBaseline = "middle"; g.textAlign = "right"; g.fillStyle = "#ffd27f"; g.fillText("solving…", W - 8, 12); g.textAlign = "left"; if (!st.title) reserved.push([W - 80, 0, W, 22]); }
    const lw = Math.min(W * 0.5, 220), lx = (W - lw) / 2, ly = H - 26;
    if (st.bar) {
      if (R) for (let i = 0; i < lw; i++) { const v = cf.lo + (cf.hi - cf.lo) * i / lw, cc = cf.col(v); g.fillStyle = `rgb(${cc[0] | 0},${cc[1] | 0},${cc[2] | 0})`; g.fillRect(lx + i, ly, 1.2, 8); }
      g.font = "600 11px system-ui"; g.textBaseline = "middle"; g.fillStyle = "#fff"; const tLo = fmtV(sc.show(cf.lo)), tHi = fmtV(sc.show(cf.hi)), wLo = g.measureText(tLo).width, wHi = g.measureText(tHi).width;
      g.textAlign = "right"; g.fillText(tLo, lx - 5, ly + 4); g.textAlign = "left"; g.fillText(tHi, lx + lw + 5, ly + 4);
      g.textAlign = "center"; g.font = "500 10px system-ui"; g.fillStyle = "rgba(255,255,255,.75)"; const fl = `${snap.fl[fk].label}${unit ? " [" + unit + "]" : ""}`, wFl = g.measureText(fl).width; g.fillText(fl, W / 2, ly + 17);
      // the strip the bar, its end values and its title take (measured: tabular digits are wider than proportional ones)
      reserved.push([Math.min(lx - 8 - wLo, W / 2 - wFl / 2 - 4), ly - 4, Math.max(lx + lw + 8 + wHi, W / 2 + wFl / 2 + 4), H]);
    }
    const clipB = st.bar ? ly - 4 : H - 2;
    // annotations, then the labels (their boxes are kept clear of the annotations and of the moving overlay)
    if (typeof spec.over === "function") { g.save(); try { spec.over(g, M, snap); } catch (e) { /* only a picture */ } g.restore(); }   // (a live view's own marks, e.g. a glue line)
    const notes = noteLayout(spec, snap, g, W, H, M, fs, top, clipB); c.notes = notes;
    const nBoxes = notes.filter((q) => q.box).map((q) => q.box), nSegs = [].concat(...notes.map((q) => q.segs));
    // (placement is kept until the picture, the labels or the values change)
    const pk = R ? [W, H, snap === spec.snap ? 0 : snap.P && JSON.stringify(snap.P), JSON.stringify(spec.labels), JSON.stringify(spec.adjust), JSON.stringify(spec.notes), JSON.stringify(spec.style), JSON.stringify(spec.units), spec.field, spec.title, busy ? 1 : 0].join("|") : "";
    if (R && c.pr !== R) { c.pr = R; c.pkey = null; }
    const labs = !R ? [] : c.pkey === pk ? c.placed : FS.simPlaceLabels(spec, snap, g, W, H, M, R, reserved.concat(nBoxes), nSegs); c.pkey = pk; c.placed = labs; c.M = M;
    const boxes = labs.map((q) => q.b).concat(nBoxes);
    // contour lines of the shown field
    if (st.contours > 0 && R) {
      if (!c.iso || c.iso.snap !== snap || c.iso.fk !== fk || c.iso.n !== st.contours) c.iso = { snap, fk, n: st.contours, segs: contours(snap, snap.f[fk], st.contours + 1) };
      g.save(); g.beginPath(); g.rect(0, top, W, clipB - top); g.clip();
      g.strokeStyle = "rgba(255,255,255,.5)"; g.lineWidth = 0.9; g.beginPath();
      for (const [p, q] of c.iso.segs) { const x0 = M.X(p[0]), y0 = M.Y(p[1]), x1 = M.X(q[0]), y1 = M.Y(q[1]); if (boxes.some((bx) => segHitsBox(x0, y0, x1, y1, bx))) continue; g.moveTo(x0, y0); g.lineTo(x1, y1); }
      g.stroke(); g.restore();
    }
    // moving overlay, kept inside the picture (clear of the title and the colour bar)
    g.save(); g.beginPath(); g.rect(0, top, W, clipB - top); g.clip();
    const sp = st.motion ? +st.speed || 1 : 0, dt = c.lastT == null ? 0 : Math.max(0, Math.min(0.1, t - c.lastT)) * sp; c.lastT = t; c.tt = (c.tt || 0) + dt;
    const tt = c.tt;
    if ((snap.vec === "uv" || snap.vec === "grad") && st.motion) {
      const vb = st.crop || snap.view || FS.simLocator(snap).box;
      if (!c.parts || c.parts.snap !== snap || c.parts.vb !== vb) { c.parts = { snap, vb, p: [], vmax: 0 }; const F = snap.vec === "uv" ? snap.f._u.map((u, i) => Math.hypot(u, snap.f._v[i])) : null; c.parts.vmax = F ? Math.max(...F.filter(isFinite)) : 0;
        if (snap.vec === "grad") { let m = 0; for (let k = 0; k < 60; k++) { const q = gradAt(snap, snap.f[snap.main], vb[0] + Math.random() * (vb[2] - vb[0]), vb[1] + Math.random() * (vb[3] - vb[1])); if (q) m = Math.max(m, Math.hypot(q[0], q[1])); } c.parts.vmax = m; } }
      const PS = c.parts, N = Math.round(Math.min(320, 90 + (M.box[2] - M.box[0]) * (M.box[3] - M.box[1]) / 900)), seed = () => [vb[0] + Math.random() * (vb[2] - vb[0]), vb[1] + Math.random() * (vb[3] - vb[1]), Math.random() * 3];
      while (PS.p.length < N) PS.p.push(seed());
      g.fillStyle = "rgba(255,255,255,.85)";
      for (const q of PS.p) {
        const w = vel(snap, q[0], q[1]); q[2] += dt;
        if (!w || q[2] > 4) { Object.assign(q, seed()); q[2] = 0; continue; }
        const spd = Math.hypot(w[0], w[1]) / (PS.vmax || 1), pxs = 70 * spd; // pixels per second at this speed
        const len = Math.hypot(w[0], w[1]) || 1; q[0] += w[0] / len * pxs * dt / M.s; q[1] += w[1] / len * pxs * dt / M.s / (M.sy || 1);
        const X = M.X(q[0]), Y = M.Y(q[1]); if (hitBox(X, Y, boxes)) continue; g.fillRect(X - 1, Y - 1, 2, 2);
      }
    } else if (snap.vec === "disp" && R && st.deform > 0) {
      let um = 0; for (let i = 0; i < snap.f._u.length; i++) um = Math.max(um, Math.hypot(snap.f._u[i] || 0, snap.f._v[i] || 0));
      const vb = FS.simLocator(snap).box, A = um > 0 ? 0.07 * st.deform * Math.max(vb[2] - vb[0], (vb[3] - vb[1]) * (snap.sy || 1)) / um : 0, w = A * (st.motion ? 0.55 + 0.45 * Math.sin(tt * 2.2) : 1), V = snap.V;
      g.strokeStyle = "rgba(255,255,255,.92)"; g.lineWidth = 1.6; g.beginPath();
      for (const [a, b] of R.edges) { const x0 = M.X(V[2 * a] + w * (snap.f._u[a] || 0)), y0 = M.Y(V[2 * a + 1] + w * (snap.f._v[a] || 0) / (snap.sy || 1)), x1 = M.X(V[2 * b] + w * (snap.f._u[b] || 0)), y1 = M.Y(V[2 * b + 1] + w * (snap.f._v[b] || 0) / (snap.sy || 1));
        if (boxes.some((bx) => segHitsBox(x0, y0, x1, y1, bx))) continue; g.moveTo(x0, y0); g.lineTo(x1, y1); }
      g.stroke();
    } else if (snap.vec === "az") {
      if (!c.lines || c.lines.snap !== snap) c.lines = { snap, segs: contours(snap, snap.f._a, 18) };
      g.strokeStyle = "rgba(255,255,255,.6)"; g.lineWidth = 1.1; g.setLineDash([5, 5]); g.lineDashOffset = -tt * 14; g.beginPath();
      for (const [p, q] of c.lines.segs) { const x0 = M.X(p[0]), y0 = M.Y(p[1]), x1 = M.X(q[0]), y1 = M.Y(q[1]); if (boxes.some((bx) => segHitsBox(x0, y0, x1, y1, bx))) continue; g.moveTo(x0, y0); g.lineTo(x1, y1); }
      g.stroke(); g.setLineDash([]);
    }
    g.restore();
    drawNotes(g, notes, labs.map((q) => q.b), W, top, clipB);
    // labels: leaders and points, then the boxes on top
    for (const q of labs) {
      const [ax, ay, px, py] = q.lead;
      if (Math.hypot(px - ax, py - ay) > 3) {   // (with a gap wherever a leader has to pass another text box)
        let sg = [[ax, ay, px, py]]; for (const b of boxes) if (b !== q.b) sg = [].concat(...sg.map((s) => clipOut(s[0], s[1], s[2], s[3], b)));
        g.strokeStyle = "rgba(255,255,255,.85)"; g.lineWidth = 1.2; g.beginPath(); for (const s of sg) { g.moveTo(s[0], s[1]); g.lineTo(s[2], s[3]); } g.stroke(); }
      g.fillStyle = "#fff"; g.beginPath(); g.arc(px, py, 3.2, 0, 7); g.fill(); g.fillStyle = "#04060c"; g.beginPath(); g.arc(px, py, 1.4, 0, 7); g.fill();
    }
    for (const q of labs) {
      g.fillStyle = "rgba(5,9,18,.88)"; g.beginPath(); if (g.roundRect) g.roundRect(q.b[0], q.b[1], q.b[2] - q.b[0], q.b[3] - q.b[1], 6); else g.rect(q.b[0], q.b[1], q.b[2] - q.b[0], q.b[3] - q.b[1]); g.fill();
      g.fillStyle = q.col; g.font = `600 ${q.size}px system-ui`; g.textAlign = "left"; g.textBaseline = "middle"; g.fillText(q.text, q.b[0] + 6, (q.b[1] + q.b[3]) / 2 + 0.5);
    }
    // live re-solve when a student moves one of the study's sliders
    if (P && snap.tpl) { const want = (c.live && c.live.want) || spec.snap.P; if (FS.simSliders(spec).some((x) => P[x.k] != null && +P[x.k] !== +want[x.k])) FS.simResolve(spec, P); }
  };
  FS.simResolve = function (spec, P) {
    const c = C(spec), base = spec.snap; if (!base || !base.tpl) return;
    const want = Object.assign({}, base.P); for (const x of FS.simSliders(spec)) if (P[x.k] != null) want[x.k] = +P[x.k];
    c.live = c.live || {}; c.live.want = want;
    if (c.live.busy) { c.live.again = true; return; }
    clearTimeout(c.live.timer); c.live.timer = setTimeout(async () => {
      c.live.busy = true;
      try { do { c.live.again = false; const w = c.live.want, s = await FS.runLessonSim(base.tpl, w); if (w === c.live.want) c.live.snap = s; } while (c.live.again); }
      catch (e) { /* keep the last picture */ } finally { c.live.busy = false; }
    }, 250);
  };
  FS.simLabelsAt = (spec) => C(spec).placed || [];
  FS.simMapper = (spec) => C(spec).M;
  FS.simForget = (spec) => { cache.delete(spec); animCache.delete(spec); };

  // the lesson-animation object for a sim spec: same shape as FS.LESSON_ANIMS entries
  const animCache = new WeakMap();
  FS.simAnim = function (spec) {
    let a = animCache.get(spec); if (a) return a;
    const T = spec.snap && spec.snap.tpl && FS.simTpl(spec.snap.tpl, spec.snap.P), par = FS.simSliders(spec);
    const esc = (s) => String(s).replace(/[\\{}$&#^_%~]/g, (m) => ({ "\\": "\\backslash ", "~": "\\sim " }[m] || "\\" + m));
    a = { name: spec.title || (spec.snap && spec.snap.title) || "Simulation", cat: T ? T.cat : "flow", params: par, sim: true,
      draw: (g, W, H, t, P) => FS.simDraw(spec, g, W, H, t, P),
      readout: () => { const snap = FS.simSnapOf(spec); if (!snap) return ""; const sc = FS.simScale(spec, snap), fk = fieldOf(spec, snap), i = spec.adjust && spec.adjust.answer != null ? spec.adjust.label : 0, L = (spec.labels || [])[i];
        if (!L) { const [lo, hi] = FS.simRange(snap, fk); return `\\text{${esc(snap.fl[fk].label)}: ${esc(fmtV(sc.show(lo)))} to ${esc(fmtV(sc.show(hi)))}${sc.unit ? " " + esc(sc.unit) : ""}}`; }
        return `\\text{${esc(FS.simLabelText(spec, snap, L, sc))}}`; } };
    animCache.set(spec, a); return a;
  };
  /* built-in lesson animations that show a simulation result (the structural ones): the animation's values are turned
     into a ready-made study (A.fem.P), solved on a lesson mesh and drawn like a teacher's simulation, with the
     animation's own labels. Each set of values is solved once (newest request first) and kept for a while; while a
     new result is on its way the last one stays on screen with "solving…". */
  const femDone = new Map(), femQ = []; let femBusy = false;
  const femKey = (A, P) => A.fem.tpl + "|" + A.fem.field + "|" + JSON.stringify(A.fem.style || {}) + JSON.stringify(A.fem.P(P));   // (one result per picture: the same study can be shown as different fields)
  const femSpec = (A, P, snap) => ({ type: "sim", snap, field: A.fem.field, labels: A.fem.labels(P), style: Object.assign({ title: false }, A.fem.style || {}) });
  async function femRun() {
    if (femBusy) return; femBusy = true;
    try { while (femQ.length) { const q = femQ.pop(); femQ.splice(0, femQ.length, ...femQ.filter((x) => x.wait)); if (femDone.has(q.key)) { for (const f of q.wait || []) f(); continue; }   // (the newest request first; older ones only if someone waits for them)
      try { const snap = await FS.runLessonSim(q.A.fem.tpl, q.A.fem.P(q.P)); femDone.set(q.key, { spec: femSpec(q.A, q.P, snap) }); }
      catch (e) { femDone.set(q.key, { err: e.message }); }
      if (femDone.size > 40) femDone.delete(femDone.keys().next().value);
      for (const f of q.wait || []) f(); } }
    finally { femBusy = false; }
  }
  const femGet = (A, P) => { const key = femKey(A, P), d = femDone.get(key); if (d) return d; if (!femQ.some((q) => q.key === key)) { femQ.push({ key, A, P: Object.assign({}, P) }); setTimeout(femRun, 0); } return null; };
  FS.femAnimReady = (A, P) => new Promise((res) => { const key = femKey(A, P); if (femDone.has(key)) return res(); femQ.push({ key, A, P: Object.assign({}, P), wait: [res] }); femRun(); });
  FS.femAnimValue = (A, P, i) => { const d = femDone.get(femKey(A, P)); if (!d || !d.spec) return null; const sp = d.spec, L = sp.labels[i || 0]; return L ? FS.simLabelText(sp, sp.snap, L, FS.simScale(sp, sp.snap)) : null; };
  const femWait = new WeakMap();   // canvas -> the result it is waiting for (a picture drawn once, e.g. a thumbnail, is redrawn when it lands)
  FS.femAnimDraw = function (A, g, W, H, t, P) {
    const d = femGet(A, P);
    if (!d && g.canvas && femWait.get(g.canvas) !== femKey(A, P)) { const key = femKey(A, P), m = g.getTransform(), Pc = Object.assign({}, P); femWait.set(g.canvas, key);
      FS.femAnimReady(A, Pc).then(() => { if (femWait.get(g.canvas) !== key) return; femWait.delete(g.canvas); g.save(); g.setTransform(m); try { FS.femAnimDraw(A, g, W, H, t, Pc); } catch (e) { /* only a picture */ } g.restore(); }); }
    if (d && d.spec) A._last = d.spec;
    const sp = d && d.spec ? d.spec : A._last;
    if (sp) { let labs = A.fem.labels(P); if (P && P._quiz) labs = labs.map((L) => L.text && !L.keep ? Object.assign({}, L, { text: L.text.replace("{v}", "?") }) : L);   // (a quick check: values hidden until answered)
      const lk = JSON.stringify(labs); if (sp._lk !== lk) { sp.labels = labs; sp._lk = lk; }
      sp.over = A.fem.over ? (g2, M, snap) => A.fem.over(g2, M, P, snap) : null;
      FS.simDraw(sp, g, W, H, t, null);
      if (!d) { g.font = "600 11px system-ui"; g.textAlign = "right"; g.textBaseline = "middle"; g.fillStyle = "#ffd27f"; g.fillText("solving…", W - 8, 12); } return; }
    g.fillStyle = "#04060c"; g.fillRect(0, 0, W, H); g.textAlign = "center"; g.textBaseline = "middle"; g.font = `600 ${Math.max(10, Math.min(14, W / 26))}px system-ui`;
    g.fillStyle = d && d.err ? "#ff8a7a" : "rgba(255,255,255,.75)"; g.fillText(d && d.err ? "This case can't be solved: " + d.err : "Solving the simulation…", W / 2, H / 2);
  };
  // any lesson animation: a built-in one by type, or a simulation
  FS.animOf = (an) => !an ? null : an.type === "sim" ? (an.snap ? FS.simAnim(an) : null) : FS.LESSON_ANIMS[an.type] || null;
  FS.animParamsOf = (an) => { if (!an) return {}; if (an.type === "sim") return Object.fromEntries(FS.simSliders(an).map((x) => [x.k, x.def])); return Object.assign(FS.animDefaults(an.type), an.params || {}); };
})();
