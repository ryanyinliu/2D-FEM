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
  FS.simExtreme = function (snap, key, which) {   // [x, y, value] of the largest (or smallest) vertex value
    const F = snap.f[key], vw = snap.view, V = snap.V; let bi = -1;   // (only where the picture shows it)
    for (let i = 0; i < F.length; i++) if (F[i] != null && isFinite(F[i]) && (!vw || (V[2 * i] >= vw[0] && V[2 * i] <= vw[2] && V[2 * i + 1] >= vw[1] && V[2 * i + 1] <= vw[3])) && (bi < 0 || (which === "min" ? F[i] < F[bi] : F[i] > F[bi]))) bi = i;
    return bi < 0 ? null : [snap.V[2 * bi], snap.V[2 * bi + 1], F[bi]];
  };
  // range of a field (vertex values)
  FS.simRange = function (snap, key) { let lo = Infinity, hi = -Infinity; for (const v of snap.f[key] || []) if (v != null && isFinite(v)) { if (v < lo) lo = v; if (v > hi) hi = v; } return [lo, hi]; };

  /* ------------------------------------------------------------------ ready-made studies for lessons */
  const mat = (id) => FS.matCopy(FS.matById(id));
  const newSk = (outer, inner) => { const sk = FS.newSketch({ system: "si", over: {} }); sk.regionDefaults.outer = outer; sk.regionDefaults.inner = inner || mat("void"); return sk; };
  const hoop = (n, v, x, y) => { const r = Math.hypot(x, y) || 1, c = x / r, s = y / r, sx = n.at("sxx", v), sy = n.at("syy", v), t = n.at("sxy", v); return (sx * s * s + sy * c * c - 2 * t * s * c) / MPa; };
  const mkMag = () => { const sk = FS.newSketch({ system: "si", over: {} }); sk.regionDefaults.outer = mat("air"); sk.regionDefaults.inner = mat("air"); sk.physics.solveFlow = false; sk.physics.solveHeat = false; return sk; };

  FS.LESSON_SIMS = {
    beam: { name: "Cantilever beam", cat: "struct", about: "A board clamped at one end with a load at the tip: bending stress, tension on top, compression below.",
      params: [{ k: "F", label: "Tip load F", min: 50, max: 3000, step: 10, def: 700, unit: "N" }, { k: "L", label: "Length L", min: 0.5, max: 3, step: 0.1, def: 2, unit: "m" }, { k: "h", label: "Thickness h", min: 20, max: 100, step: 1, def: 40, unit: "mm" }],
      build(P) { const m = Object.assign(mat("steel"), { id: "glass", name: "Fibreglass", E: 10e9, nu: 0.3, rho: 1900 }), sk = newSk(m), h = P.h / 1000, [, r, , l] = FS.rectangle(sk, 0, -h / 2, P.L, h / 2);
        l.bc.sbc = "fixed"; r.bc.sbc = "force"; r.bc.sval = [0, -P.F]; sk.physics.struct = { on: true, model: "stress", thickness: 0.5 }; return { sk, h: Math.max(h / 3, P.L / 90) }; },
      fields: ["sxx", "vm", "disp"], lu: "m", sy: (P) => Math.max(1, Math.round(0.12 * P.L / (P.h / 1000))),
      probes: (P) => ({ "clamp, top surface": [0.03 * P.L, 0.97 * P.h / 2000], "tip": [0.995 * P.L, 0], "middle, top surface": [P.L / 2, 0.97 * P.h / 2000] }),
      hand: (P) => ({ probe: "clamp, top surface", field: "sxx", value: 6 * P.F * P.L / (0.5 * (P.h / 1000) ** 2) / MPa, unit: "MPa", tex: "\\sigma = \\frac{6FL}{bh^2}" }),
      model: (P) => `Plane stress, ${P.L} m × ${P.h} mm fibreglass board (E = 10 GPa), 0.5 m wide, clamped at the left, ${P.F} N at the tip. Drawn thicker so it can be seen.` },
    pipe: { name: "Pipe under pressure", cat: "struct", about: "A quarter of a pipe wall with gas pressure inside: hoop stress around the circumference.",
      params: [{ k: "p", label: "Pressure p", min: 0.5, max: 20, step: 0.1, def: 2, unit: "MPa" }, { k: "r", label: "Mean radius r", min: 20, max: 200, step: 1, def: 50, unit: "mm" }, { k: "t", label: "Wall thickness t", min: 1, max: 30, step: 0.5, def: 4, unit: "mm" }],
      build(P) { const sk = newSk(mat("steel")), ri = (P.r - P.t / 2) / 1000, ro = (P.r + P.t / 2) / 1000, Lx = (a, b) => sk.add(new FS.Line(a, b));
        sk.add(new FS.Arc([0, 0], ro, 0, Math.PI / 2)); const inner = sk.add(new FS.Arc([0, 0], ri, 0, Math.PI / 2));
        Lx([ri, 0], [ro, 0]).bc.sbc = "roller"; Lx([0, ri], [0, ro]).bc.sbc = "roller"; inner.bc.sbc = "pressure"; inner.bc.sval = [P.p * MPa, 0];
        sk.physics.struct = { on: true, model: "strain" }; return { sk, h: Math.max((ro - ri) / 3, ro / 60) }; },
      fields: [{ key: "hoop", label: "Hoop stress σθ", unit: "MPa", f: hoop }, "vm", "disp"], lu: "mm",
      probes: (P) => ({ "mid-wall": [P.r * Math.SQRT1_2, P.r * Math.SQRT1_2], "bore": [(P.r - P.t / 2) * Math.SQRT1_2 + 0.01, (P.r - P.t / 2) * Math.SQRT1_2 + 0.01] }),
      hand: (P) => ({ probe: "mid-wall", field: "hoop", value: P.p * P.r / P.t, unit: "MPa", tex: "\\sigma_h = \\frac{p\\,r}{t}" }),
      model: (P) => `Plane strain, quarter of a steel pipe wall (symmetry rollers), mean radius ${P.r} mm, wall ${P.t} mm, ${P.p} MPa inside.` },
    hole: { name: "Plate with a hole", cat: "struct", about: "A plate pulled at its ends: the stress piles up beside the hole (stress concentration).",
      params: [{ k: "s", label: "Applied stress σ", min: 5, max: 300, step: 1, def: 50, unit: "MPa" }, { k: "a", label: "Hole radius a", min: 2, max: 20, step: 0.5, def: 5, unit: "mm" }],
      build(P) { const sk = newSk(mat("steel")), a = P.a / 1000, W = 0.06, H = 0.04, Lx = (p, q) => sk.add(new FS.Line(p, q));
        Lx([a, 0], [W, 0]).bc.sbc = "roller"; const rt = Lx([W, 0], [W, H]); Lx([W, H], [0, H]); Lx([0, H], [0, a]).bc.sbc = "roller"; sk.add(new FS.Arc([0, 0], a, 0, Math.PI / 2));
        rt.bc.sbc = "traction"; rt.bc.sval = [P.s * MPa, 0]; sk.physics.struct = { on: true, model: "stress", thickness: 0.01 }; return { sk, h: 0.0025 }; },
      fields: ["sxx", "vm", "disp"], lu: "mm",
      probes: (P) => ({ "edge of the hole": [0.001, P.a], "far from the hole": [55, 35] }),
      hand: (P) => ({ probe: "edge of the hole", field: "sxx", value: 3 * P.s, unit: "MPa", tex: "\\sigma_\\text{max} = K_t\\,\\sigma,\\ K_t \\approx 3" }),
      model: (P) => `Plane stress, quarter of a steel plate (symmetry rollers) with a ${P.a} mm hole, pulled with ${P.s} MPa.` },
    channel: { name: "Flow in a channel", cat: "flow", about: "Water entering a channel: the flat inflow develops into the parabolic profile; fastest in the middle.",
      params: [{ k: "U", label: "Mean speed Ū", min: 0.002, max: 0.03, step: 0.001, def: 0.01, unit: "m/s" }, { k: "H", label: "Channel height H", min: 4, max: 20, step: 1, def: 10, unit: "mm" }],
      build(P) { const sk = FS.newSketch({ system: "si", over: {} }), H = P.H / 1000, Lc = 12 * H, [, r, , l] = FS.rectangle(sk, 0, 0, Lc, H);
        l.bc.flow = "inlet"; l.bc.flowVal = [P.U, 0]; r.bc.flow = "pressure"; r.bc.flowVal = [0]; sk.regionDefaults.outer = mat("water");
        Object.assign(sk.physics, { solveHeat: false, solveFlow: true, Tref: 293.15 }); return { sk, h: H / 9 }; },
      fields: ["speed", "p", "u"], lu: "mm",
      probes: (P) => ({ "centre, far down the channel": [11 * P.H, P.H / 2], "near the wall": [11 * P.H, P.H * 0.06], "inlet": [0.2 * P.H, P.H / 2] }),
      hand: (P) => ({ probe: "centre, far down the channel", field: "speed", value: 1.5 * P.U, unit: "m/s", tex: "u_\\text{max} = \\tfrac32\\,\\bar u" }),
      model: (P) => `Steady laminar flow of water, ${P.H} mm channel, ${P.U} m/s mean inflow (Re ≈ ${Math.round(1000 * P.U * P.H / 1000 / 1e-3)}).` },
    cylinder: { name: "Flow past a cylinder", cat: "flow", about: "Slow flow round a cylinder: it speeds up over the top and bottom and slows to a stop at the front.",
      params: [{ k: "U", label: "Inflow speed U", min: 0.0005, max: 0.004, step: 0.0001, def: 0.002, unit: "m/s" }, { k: "D", label: "Diameter D", min: 4, max: 12, step: 1, def: 8, unit: "mm" }],
      build(P) { const sk = FS.newSketch({ system: "si", over: {} }), D = P.D / 1000, [b, r, t, l] = FS.rectangle(sk, 0, 0, 8 * D, 4 * D), c = sk.add(new FS.Circle([2.2 * D, 2 * D], D / 2));
        l.bc.flow = "inlet"; l.bc.flowVal = [P.U, 0]; r.bc.flow = "pressure"; r.bc.flowVal = [0]; b.bc.flow = t.bc.flow = "slip"; c.h = D / 10; sk.regionDefaults.outer = mat("water");
        Object.assign(sk.physics, { solveHeat: false, solveFlow: true, Tref: 293.15 }); return { sk, h: D / 4 }; },
      fields: ["speed", "p", "vort"], lu: "mm",
      probes: (P) => ({ "over the top": [2.2 * P.D, 2 * P.D + P.D * 0.8], "front (stagnation)": [2.2 * P.D - P.D * 0.56, 2 * P.D], "wake": [4 * P.D, 2 * P.D] }),
      model: (P) => `Steady laminar flow of water past a ${P.D} mm cylinder at ${P.U} m/s (slip side walls).` },
    bar: { name: "Heat through a bar", cat: "heat", about: "One end hot, one end cold, sides insulated: the temperature falls in a straight line along the bar.",
      params: [{ k: "Th", label: "Hot end", min: 30, max: 300, step: 1, def: 70, unit: "°C" }, { k: "Tc", label: "Cold end", min: 0, max: 100, step: 1, def: 20, unit: "°C" }, { k: "L", label: "Length L", min: 20, max: 200, step: 5, def: 50, unit: "mm" }],
      build(P) { const al = Object.assign(mat("al"), { k: 205 }), sk = FS.newSketch({ system: "si", over: {} }); sk.regionDefaults.outer = al; sk.regionDefaults.inner = al;
        Object.assign(sk.physics, { solveFlow: false, solveHeat: true }); const L = P.L / 1000, [b, r, t, l] = FS.rectangle(sk, 0, 0, L, 0.02);
        l.bc.heat = "temperature"; l.bc.heatVal = [P.Th + 273.15, 0]; r.bc.heat = "temperature"; r.bc.heatVal = [P.Tc + 273.15, 0]; b.bc.heat = t.bc.heat = "insulated"; return { sk, h: Math.max(0.0015, L / 40) }; },
      fields: ["T"], lu: "mm",
      probes: (P) => ({ "middle": [P.L / 2, 10], "hot end": [0.5, 10], "cold end": [P.L - 0.5, 10] }),
      hand: (P) => ({ probe: "middle", field: "T", value: (P.Th + P.Tc) / 2, unit: "°C", tex: "T_\\text{mid} = \\tfrac12 (T_h + T_c)" }),
      model: (P) => `Steady conduction in a ${P.L} mm × 20 mm aluminium bar (k = 205 W/(m K)), ${P.Th} °C and ${P.Tc} °C at the ends, insulated sides.` },
    gap: { name: "Electromagnet with a gap", cat: "mag", about: "A coil drives flux round a steel core and across a small air gap; the gap needs most of the coil's effort.",
      params: [{ k: "NI", label: "Ampere-turns N I", min: 50, max: 2000, step: 10, def: 200, unit: "A" }, { k: "g", label: "Gap g", min: 0.5, max: 4, step: 0.1, def: 1, unit: "mm" }],
      build(P) { const sk = mkMag(), m = 0.025, w = 0.005, g = P.g / 2000, out = m + w, inn = m - w, Lx = (a, b) => sk.add(new FS.Line(a, b)); sk.add(new FS.Circle([0, 0], 0.2));
        Lx([-out, -out], [out, -out]); Lx([out, -out], [out, -g]); Lx([out, -g], [inn, -g]); Lx([inn, -g], [inn, -inn]); Lx([inn, -inn], [-inn, -inn]); Lx([-inn, -inn], [-inn, inn]);
        Lx([-inn, inn], [inn, inn]); Lx([inn, inn], [inn, g]); Lx([inn, g], [out, g]); Lx([out, g], [out, out]); Lx([out, out], [-out, out]); Lx([-out, out], [-out, -out]);
        sk.regions.push({ seed: [-m, 0], mat: { id: "corex", name: "Core steel", cat: "Custom", kind: "solid", rho: 7800, cp: 450, k: 40, mui: 2000, Js: 2.0 }, q: 0 });
        FS.rectangle(sk, -out - 0.004, -0.015, -out - 0.0005, 0.015); FS.rectangle(sk, -inn + 0.0005, -0.015, -inn + 0.004, 0.015);
        sk.regions.push({ seed: [-out - 0.002, 0], mat: mat("cu"), q: 0, mag: { role: "coil", phase: "A", sign: 1, turns: 100 } }, { seed: [-inn + 0.002, 0], mat: mat("cu"), q: 0, mag: { role: "coil", phase: "A", sign: -1, turns: 100 } });
        const I = P.NI / 100; sk.physics.mag = { on: true, I, mode: "abc", iA: I, L: 1 };
        sk.mesh.zones.push({ type: "box", a: [inn - 0.004, -0.006], b: [out + 0.004, 0.006], h: Math.max(0.0008, g * 1.5) }, { type: "box", a: [-0.04, -0.04], b: [0.04, 0.04], h: 0.004 }); return { sk, h: 0.045 }; },
      fields: ["bmag", "bx", "by"], lu: "mm", view: [-45, -40, 45, 40],
      probes: () => ({ "gap centre": [25, 0], "core, left leg": [-25, 0] }),
      hand: (P) => ({ probe: "gap centre", field: "bmag", value: MU0 * P.NI / (P.g / 1000 + 0.2 / 2000), unit: "T", tex: "B = \\frac{\\mu_0 N I}{g + \\ell/\\mu_r}" }),
      model: (P) => `2D magnetostatics: square steel core (μr = 2000), mean path 0.2 m, ${P.g} mm gap, ${P.NI} ampere-turns on the left leg.` },
    wire: { name: "Field round a wire", cat: "mag", about: "Current in a straight wire makes circles of magnetic field that weaken with distance.",
      params: [{ k: "I", label: "Current I", min: 1, max: 100, step: 1, def: 10, unit: "A" }],
      build(P) { const sk = mkMag(), a = 0.003; sk.add(new FS.Circle([0, 0], 0.08)); const w = sk.add(new FS.Circle([0, 0], a)); w.h = a / 3;
        sk.regions.push({ seed: [0, 0], mat: mat("cu"), q: 0, mag: { role: "coil", phase: "A", sign: 1, turns: 1 } }); sk.physics.mag = { on: true, I: P.I, mode: "abc", iA: P.I, L: 1 };
        sk.mesh.zones.push({ type: "circle", c: [0, 0], r: 0.035, h: 0.003 }); return { sk, h: 0.012 }; },
      fields: ["bmag", "bx", "by"], lu: "cm", view: [-4, -4, 4, 4],
      probes: () => ({ "r = 2 cm": [2, 0], "r = 1 cm": [0, 1] }),
      hand: (P) => ({ probe: "r = 2 cm", field: "bmag", value: MU0 * P.I / (2 * Math.PI * 0.02), unit: "T", tex: "B = \\frac{\\mu_0 I}{2\\pi r}" }),
      model: (P) => `2D magnetostatics, copper wire of radius 3 mm carrying ${P.I} A, air around it.` },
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
  };
  FS.simDefaults = (id) => Object.fromEntries((FS.LESSON_SIMS[id] ? FS.LESSON_SIMS[id].params : []).map((p) => [p.k, p.def]));

  /* solve a ready-made study and return its snapshot */
  FS.runLessonSim = async function (id, P, log) {
    const T = FS.LESSON_SIMS[id]; if (!T) throw new Error("Unknown study " + id);
    P = Object.assign(FS.simDefaults(id), P || {});
    const { sk, h } = T.build(P), { s, fe, kind } = await FS.quickSolve(sk, h, log);
    const snap = FS.simSnapshot(fe, s, sk, kind, { fields: T.fields, title: T.name, lu: T.lu, view: T.view, sy: typeof T.sy === "function" ? T.sy(P) : T.sy, probes: T.probes(P), model: T.model(P) });
    if (T.view) snap.view = T.view;
    const hd = T.hand && T.hand(P); if (hd) snap.hand = hd;
    snap.tpl = id; snap.P = P; return snap;
  };
})();

/* ---------------------------------------------------------------------------------------------- animated view
   A lesson step (or problem) holds   anim = { type: "sim", snap, field, labels: [...], adjust: { label, answer }, slider }
   labels: { probe: "name" | at: [x, y] | ext: "max"|"min", name, text (optional, "{v}" = value), dx, dy (box offset as
   a fraction of the picture, set by dragging; absent = placed automatically) }
   adjust: the field is scaled so labels[adjust.label] shows adjust.answer (k = answer / simulated value). */
(function () {
  const COLORS = { struct: "steel", flow: "steel", flowheat: "steel", heat: "fireice", mag: "aurora", gas: "lava" };
  const cache = new WeakMap();   // per anim spec: raster, particles, contour lines, live re-solve
  const C = (spec) => { let c = cache.get(spec); if (!c) { c = {}; cache.set(spec, c); } return c; };
  const fmtV = (v) => { if (!isFinite(v)) return "–"; v = +v.toPrecision(3); const a = Math.abs(v); if (a !== 0 && (a >= 1e5 || a < 1e-3)) return v.toExponential(2).replace("e", "×10^").replace(/\^\+?(-?)0*(\d+)/, (m, s, d) => "^" + s + d).replace(/\^(-?\d+)/, (m, e) => [...e].map((ch) => "⁻⁰¹²³⁴⁵⁶⁷⁸⁹"["-0123456789".indexOf(ch)]).join("")); return (+v.toPrecision(3)).toString(); };
  FS.simFmt = fmtV;
  FS.simSnapOf = (spec) => (C(spec).live && C(spec).live.snap) || spec.snap;
  const fieldOf = (spec, snap) => (snap.f[spec.field] ? spec.field : snap.main);
  // where a label points (snapshot length units)
  FS.simLabelPoint = function (snap, L, field) {
    if (L.probe && snap.probes[L.probe]) return snap.probes[L.probe];
    if (L.ext) { const e = FS.simExtreme(snap, field, L.ext); return e ? [e[0], e[1]] : null; }
    return L.at || null;
  };
  FS.simLabelName = (L) => L.name || (L.probe ? L.probe : L.ext === "max" ? "maximum" : L.ext === "min" ? "minimum" : "here");
  // scale for the teacher's answer: shown = base + k (sim - base); base = lowest value for temperatures, else 0
  // (k is always taken from the teacher's own snapshot, so a student's slider changes the values the labels show)
  FS.simScale = function (spec, snap) {
    snap = spec.snap || snap || FS.simSnapOf(spec); const fk = fieldOf(spec, snap), unit = snap.fl[fk].unit, base = unit === "°C" ? FS.simRange(snap, fk)[0] : 0;
    let k = 1, raw = NaN; const a = spec.adjust;
    if (a && a.answer != null && isFinite(+a.answer) && spec.labels && spec.labels[a.label]) {
      const p = FS.simLabelPoint(snap, spec.labels[a.label], fk); raw = p ? FS.simValue(snap, fk, p[0], p[1]) : NaN;
      if (isFinite(raw) && Math.abs(raw - base) > 1e-30) k = (+a.answer - base) / (raw - base);
    }
    return { k, base, raw, show: (v) => base + k * (v - base) };
  };
  FS.simLabelText = function (spec, snap, L, sc) {
    const fk = fieldOf(spec, snap), p = FS.simLabelPoint(snap, L, fk), u = snap.fl[fk].unit, [lo, hi] = FS.simRange(snap, fk);
    let v = p ? sc.show(FS.simValue(snap, fk, p[0], p[1])) : NaN; if (Math.abs(v) < 1e-4 * Math.max(Math.abs(sc.show(lo)), Math.abs(sc.show(hi)))) v = 0;   // numerical noise on a zero
    const val = `${fmtV(v)}${u ? " " + u : ""}`;
    return L.text ? (L.text.includes("{v}") ? L.text.replace("{v}", val) : L.text) : `${FS.simLabelName(L)}: ${val}`;
  };

  function mapper(snap, W, H, top, bot) {
    const vb = snap.view || FS.simLocator(snap).box, sy = snap.sy || 1, pad = 10;
    const bw = (vb[2] - vb[0]) || 1, bh = ((vb[3] - vb[1]) || 1) * sy, aw = W - 2 * pad, ah = H - top - bot, s = Math.min(aw / bw, ah / bh);
    const ox = pad + (aw - s * bw) / 2, oy = top + (ah - s * bh) / 2;
    return { s, sy, X: (x) => ox + (x - vb[0]) * s, Y: (y) => oy + (vb[3] * sy - y * sy) * s, ix: (X) => vb[0] + (X - ox) / s, iy: (Y) => (vb[3] * sy - (Y - oy) / s) / sy, box: [ox, oy, ox + s * bw, oy + s * bh] };
  }
  function colorFn(snap, fk) {
    let [lo, hi] = FS.simRange(snap, fk); const signed = lo < 0 && hi > 0; if (signed) { const m = Math.max(-lo, hi); lo = -m; hi = m; }
    const name = signed ? "fireice" : COLORS[snap.kind] || "steel", c = (FS.VIBRANT_MAPS && FS.VIBRANT_MAPS[name]) || [[8, 10, 40], [0, 140, 220], [80, 230, 200], [255, 230, 90], [255, 90, 40]];
    const col = (v) => { let t = (v - lo) / ((hi - lo) || 1); t = Math.max(0, Math.min(1, t)) * (c.length - 1); const k = Math.min(c.length - 2, Math.floor(t)), f = t - k; return [0, 1, 2].map((j) => c[k][j] + f * (c[k + 1][j] - c[k][j])); };
    return { col, lo, hi };
  }
  // the coloured field at device resolution, plus which 4-px cells the model covers (for placing labels off it)
  function raster(spec, snap, fk, M, pw, ph, dpr) {
    const c = C(spec), key = [pw, ph, fk, snap === spec.snap ? 0 : 1, M.s].join("|");
    if (c.rkey === key) return c.r;
    const cv = document.createElement("canvas"); cv.width = pw; cv.height = ph; const g = cv.getContext("2d"), img = g.createImageData(pw, ph), d = img.data, V = snap.V, T = snap.T, F = snap.f[fk], cf = colorFn(snap, fk);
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

  /* place the label boxes: kept where the teacher dragged them, otherwise the nearest spot off the model, clear of
     the other boxes and with a leader that crosses no other box */
  FS.simPlaceLabels = function (spec, snap, g, W, H, M, R, reserved) {
    const fk = fieldOf(spec, snap), sc = FS.simScale(spec, snap), fs = W < 360 ? 11 : 12, items = [];
    const pts = (spec.labels || []).map((L) => { const p = FS.simLabelPoint(snap, L, fk); return p ? [M.X(p[0]), M.Y(p[1])] : null; });
    g.font = `600 ${fs}px system-ui`;
    (spec.labels || []).forEach((L, i) => {
      if (!pts[i]) return;
      const [px, py] = pts[i], text = FS.simLabelText(spec, snap, L, sc); let w = g.measureText(text).width + 12, size = fs;
      if (w > W - 8) { size = Math.max(8, fs * (W - 20) / (w - 12)); g.font = `600 ${size}px system-ui`; w = g.measureText(text).width + 12; g.font = `600 ${fs}px system-ui`; }
      items.push({ i, L, px, py, text, size, w, h: size + 10, b: null, lead: null, col: i === (spec.adjust && spec.adjust.label) && spec.adjust.answer != null ? "#ffd27f" : "#fff" });
    });
    const fit = (q, x, y) => [Math.max(3, Math.min(W - q.w - 3, x)), Math.max(3, Math.min(H - q.h - 3, y))];
    const leadOf = (b, px, py) => [Math.max(b[0], Math.min(b[2], px)), Math.max(b[1], Math.min(b[3], py)), px, py];
    const crosses = (A, B) => { const [ax, ay, px, py] = A, [qx, qy, rx, ry] = B, den = (rx - qx) * (py - ay) - (ry - qy) * (px - ax); if (!den) return false; const u = ((ax - qx) * (py - ay) - (ay - qy) * (px - ax)) / den, v = ((ax - qx) * (ry - qy) - (ay - qy) * (rx - qx)) / den; return u > 0 && u < 1 && v > 0 && v < 1; };
    // cost of box q at (x, y) against every other label already placed
    const cost = (q, x, y, d) => {
      const b = [x, y, x + q.w, y + q.h], others = items.filter((o) => o !== q && o.b), boxes = others.map((o) => o.b).concat(reserved), lead = leadOf(b, q.px, q.py);
      let cov = 0, n = 0; for (let yy = y; yy < y + q.h; yy += R.G) for (let xx = x; xx < x + q.w; xx += R.G) { n++; cov += R.cover[Math.min(R.gh - 1, Math.floor(yy / R.G)) * R.gw + Math.min(R.gw - 1, Math.floor(xx / R.G))]; }
      const ov = boxes.some((o) => b[0] < o[2] + 4 && o[0] < b[2] + 4 && b[1] < o[3] + 4 && o[1] < b[3] + 4);
      const cross = boxes.some((o) => segHitsBox(lead[0], lead[1], lead[2], lead[3], o)) || others.some((o) => crosses(lead, o.lead));
      const onLead = others.some((o) => segHitsBox(o.lead[0], o.lead[1], o.lead[2], o.lead[3], b));
      const onPoint = pts.some((p) => p && p[0] > x - 6 && p[0] < x + q.w + 6 && p[1] > y - 6 && p[1] < y + q.h + 6);
      return (cov / Math.max(1, n)) * 8 + (ov ? 100 : 0) + (cross ? 40 : 0) + (onLead ? 40 : 0) + (onPoint ? 60 : 0) + d / 120;
    };
    const place = (q) => {
      let bc = Infinity, best = null;
      const tryAt = (x, y, d) => { const c = cost(q, x, y, d); if (c < bc) { bc = c; best = [x, y]; } };
      for (const d of [22, 36, 54, 78, 110, 150, 200]) for (let a = 0; a < 16; a++) { const an = a / 16 * 2 * Math.PI, [x, y] = fit(q, q.px + Math.cos(an) * (d + q.w / 2) - q.w / 2, q.py + Math.sin(an) * (d + q.h / 2) - q.h / 2); tryAt(x, y, d); }
      if (bc >= 30) for (let y = 3; y <= H - q.h - 3; y += 8) for (let x = 3; x <= W - q.w - 3; x += 10) tryAt(x, y, Math.hypot(x + q.w / 2 - q.px, y + q.h / 2 - q.py));   // nothing clean near the point: anywhere
      q.b = [best[0], best[1], best[0] + q.w, best[1] + q.h]; q.lead = leadOf(q.b, q.px, q.py); q.c = bc;
    };
    // teacher-placed boxes stay where they were dragged; the rest are placed in turn, then any that ended up in
    // conflict is placed again now that it can see every other label
    for (const q of items) if (q.L.dx != null && q.L.dy != null) { const [x, y] = fit(q, q.px + q.L.dx * W - q.w / 2, q.py + q.L.dy * H - q.h / 2); q.b = [x, y, x + q.w, y + q.h]; q.lead = leadOf(q.b, q.px, q.py); q.fixed = true; }
    for (const q of items) if (!q.fixed) place(q);
    for (let pass = 0; pass < 2; pass++) for (const q of items) if (!q.fixed && cost(q, q.b[0], q.b[1], 0) >= 30) place(q);
    // a small picture that still cannot fit a label cleanly leaves it out (never the answer or a dragged one)
    if (W < 360) for (const q of items.slice()) if (!q.fixed && q.col === "#fff" && cost(q, q.b[0], q.b[1], 0) >= 30) items.splice(items.indexOf(q), 1);
    return items.map((q) => ({ i: q.i, b: q.b, text: q.text, size: q.size, px: q.px, py: q.py, lead: q.lead, col: q.col }));
  };

  /* draw one frame */
  FS.simDraw = function (spec, g, W, H, t, P) {
    const snap = FS.simSnapOf(spec), c = C(spec); if (!snap) return;
    const fk = fieldOf(spec, snap), dpr = Math.hypot(g.getTransform().a, g.getTransform().b) || 1, top = 24, bot = 34;
    const M = mapper(snap, W, H, top, bot), pw = Math.round(W * dpr), ph = Math.round(H * dpr);
    g.fillStyle = "#04060c"; g.fillRect(0, 0, W, H);
    const R = typeof document !== "undefined" ? raster(spec, snap, fk, M, pw, ph, dpr) : null;
    if (R) { g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(R.cv, 0, 0); g.restore(); }
    // title, colour bar
    const sc = FS.simScale(spec, snap), unit = snap.fl[fk].unit, cf = R ? R.cf : colorFn(snap, fk);
    const busy = c.live && c.live.busy, title = (spec.title || snap.title) + (busy ? "" : "");
    g.font = "700 12px system-ui"; g.textBaseline = "middle"; g.textAlign = "left"; g.fillStyle = "rgba(255,255,255,.92)";
    const roomT = W - 16 - (busy ? 70 : 0); let tw = g.measureText(title).width; if (tw > roomT) g.font = `700 ${Math.max(8, 12 * roomT / tw)}px system-ui`; g.fillText(title, 8, 12);
    if (busy) { g.font = "600 11px system-ui"; g.textAlign = "right"; g.fillStyle = "#ffd27f"; g.fillText("solving…", W - 8, 12); g.textAlign = "left"; }
    const lw = Math.min(W * 0.5, 220), lx = (W - lw) / 2, ly = H - 26;
    if (R) for (let i = 0; i < lw; i++) { const v = cf.lo + (cf.hi - cf.lo) * i / lw, cc = cf.col(v); g.fillStyle = `rgb(${cc[0] | 0},${cc[1] | 0},${cc[2] | 0})`; g.fillRect(lx + i, ly, 1.2, 8); }
    g.font = "600 11px system-ui"; g.fillStyle = "#fff"; g.textAlign = "right"; g.fillText(fmtV(sc.show(cf.lo)), lx - 5, ly + 4); g.textAlign = "left"; g.fillText(fmtV(sc.show(cf.hi)), lx + lw + 5, ly + 4);
    g.textAlign = "center"; g.font = "500 10px system-ui"; g.fillStyle = "rgba(255,255,255,.75)"; const fl = `${snap.fl[fk].label}${unit ? " [" + unit + "]" : ""}`; g.fillText(fl, W / 2, ly + 17);
    const reserved = [[0, 0, W, top - 2], [lx - 60, ly - 3, lx + lw + 60, H]];
    // labels first (their boxes are kept clear of the moving overlay)
    // (placement is kept until the picture, the labels or the values change)
    const pk = R ? [W, H, R === c.r ? 1 : 0, snap === spec.snap ? 0 : snap.P && JSON.stringify(snap.P), JSON.stringify(spec.labels), JSON.stringify(spec.adjust), spec.field, spec.title].join("|") : "";
    if (R && c.pr !== R) { c.pr = R; c.pkey = null; }
    const labs = !R ? [] : c.pkey === pk ? c.placed : FS.simPlaceLabels(spec, snap, g, W, H, M, R, reserved); c.pkey = pk; c.placed = labs; c.M = M;
    const boxes = labs.map((q) => q.b);
    // moving overlay, kept inside the picture (clear of the title and the colour bar)
    g.save(); g.beginPath(); g.rect(0, top, W, ly - 4 - top); g.clip();
    const dt = c.lastT == null ? 0 : Math.max(0, Math.min(0.1, t - c.lastT)); c.lastT = t;
    if (snap.vec === "uv" || snap.vec === "grad") {
      const vb = snap.view || FS.simLocator(snap).box;
      if (!c.parts || c.parts.snap !== snap) { c.parts = { snap, p: [], vmax: 0 }; const F = snap.vec === "uv" ? snap.f._u.map((u, i) => Math.hypot(u, snap.f._v[i])) : null; c.parts.vmax = F ? Math.max(...F.filter(isFinite)) : 0;
        if (snap.vec === "grad") { let m = 0; for (let k = 0; k < 60; k++) { const q = gradAt(snap, snap.f[snap.main], vb[0] + Math.random() * (vb[2] - vb[0]), vb[1] + Math.random() * (vb[3] - vb[1])); if (q) m = Math.max(m, Math.hypot(q[0], q[1])); } c.parts.vmax = m; } }
      const PS = c.parts, N = Math.round(Math.min(320, 90 + (M.box[2] - M.box[0]) * (M.box[3] - M.box[1]) / 900)), seed = () => [vb[0] + Math.random() * (vb[2] - vb[0]), vb[1] + Math.random() * (vb[3] - vb[1]), Math.random() * 3];
      while (PS.p.length < N) PS.p.push(seed());
      g.fillStyle = "rgba(255,255,255,.85)";
      for (const q of PS.p) {
        const w = vel(snap, q[0], q[1]); q[2] += dt;
        if (!w || q[2] > 4) { Object.assign(q, seed()); q[2] = 0; continue; }
        const sp = Math.hypot(w[0], w[1]) / (PS.vmax || 1), pxs = 70 * sp; // pixels per second at this speed
        const len = Math.hypot(w[0], w[1]) || 1; q[0] += w[0] / len * pxs * dt / M.s; q[1] += w[1] / len * pxs * dt / M.s / (M.sy || 1);
        const X = M.X(q[0]), Y = M.Y(q[1]); if (hitBox(X, Y, boxes)) continue; g.fillRect(X - 1, Y - 1, 2, 2);
      }
    } else if (snap.vec === "disp" && R) {
      let um = 0; for (let i = 0; i < snap.f._u.length; i++) um = Math.max(um, Math.hypot(snap.f._u[i] || 0, snap.f._v[i] || 0));
      const vb = FS.simLocator(snap).box, A = um > 0 ? 0.07 * Math.max(vb[2] - vb[0], (vb[3] - vb[1]) * (snap.sy || 1)) / um : 0, w = A * (0.55 + 0.45 * Math.sin(t * 2.2)), V = snap.V;
      g.strokeStyle = "rgba(255,255,255,.92)"; g.lineWidth = 1.6; g.beginPath();
      for (const [a, b] of R.edges) { const x0 = M.X(V[2 * a] + w * (snap.f._u[a] || 0)), y0 = M.Y(V[2 * a + 1] + w * (snap.f._v[a] || 0) / (snap.sy || 1)), x1 = M.X(V[2 * b] + w * (snap.f._u[b] || 0)), y1 = M.Y(V[2 * b + 1] + w * (snap.f._v[b] || 0) / (snap.sy || 1));
        if (boxes.some((bx) => segHitsBox(x0, y0, x1, y1, bx))) continue; g.moveTo(x0, y0); g.lineTo(x1, y1); }
      g.stroke();
    } else if (snap.vec === "az") {
      if (!c.lines || c.lines.snap !== snap) c.lines = { snap, segs: contours(snap, snap.f._a, 18) };
      g.strokeStyle = "rgba(255,255,255,.6)"; g.lineWidth = 1.1; g.setLineDash([5, 5]); g.lineDashOffset = -t * 14; g.beginPath();
      for (const [p, q] of c.lines.segs) { const x0 = M.X(p[0]), y0 = M.Y(p[1]), x1 = M.X(q[0]), y1 = M.Y(q[1]); if (boxes.some((bx) => segHitsBox(x0, y0, x1, y1, bx))) continue; g.moveTo(x0, y0); g.lineTo(x1, y1); }
      g.stroke(); g.setLineDash([]);
    }
    g.restore();
    // labels: leaders and points, then the boxes on top
    for (const q of labs) {
      const [ax, ay, px, py] = q.lead;
      if (Math.hypot(px - ax, py - ay) > 3) { g.strokeStyle = "rgba(255,255,255,.85)"; g.lineWidth = 1.2; g.beginPath(); g.moveTo(ax, ay); g.lineTo(px, py); g.stroke(); }
      g.fillStyle = "#fff"; g.beginPath(); g.arc(px, py, 3.2, 0, 7); g.fill(); g.fillStyle = "#04060c"; g.beginPath(); g.arc(px, py, 1.4, 0, 7); g.fill();
    }
    for (const q of labs) {
      g.fillStyle = "rgba(5,9,18,.88)"; g.beginPath(); if (g.roundRect) g.roundRect(q.b[0], q.b[1], q.b[2] - q.b[0], q.b[3] - q.b[1], 6); else g.rect(q.b[0], q.b[1], q.b[2] - q.b[0], q.b[3] - q.b[1]); g.fill();
      g.fillStyle = q.col; g.font = `600 ${q.size}px system-ui`; g.textAlign = "left"; g.textBaseline = "middle"; g.fillText(q.text, q.b[0] + 6, (q.b[1] + q.b[3]) / 2 + 0.5);
    }
    // live re-solve when a student moves the study's slider
    if (spec.slider && snap.tpl && P && P[spec.slider] != null && +P[spec.slider] !== +((c.live && c.live.want) || snap.P)[spec.slider]) FS.simResolve(spec, P);
  };
  FS.simResolve = function (spec, P) {
    const c = C(spec), base = spec.snap; if (!base || !base.tpl) return;
    const want = Object.assign({}, base.P, { [spec.slider]: +P[spec.slider] }); c.live = c.live || {}; c.live.want = want;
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
    const T = spec.snap && spec.snap.tpl && FS.LESSON_SIMS[spec.snap.tpl], par = T && spec.slider ? T.params.filter((p) => p.k === spec.slider) : [];
    const esc = (s) => String(s).replace(/[\\{}$&#^_%~]/g, (m) => ({ "\\": "\\backslash ", "~": "\\sim " }[m] || "\\" + m));
    a = { name: spec.title || (spec.snap && spec.snap.title) || "Simulation", cat: T ? T.cat : "flow", params: par, sim: true,
      draw: (g, W, H, t, P) => FS.simDraw(spec, g, W, H, t, P),
      readout: () => { const snap = FS.simSnapOf(spec); if (!snap) return ""; const sc = FS.simScale(spec, snap), fk = fieldOf(spec, snap), i = spec.adjust && spec.adjust.answer != null ? spec.adjust.label : 0, L = (spec.labels || [])[i];
        if (!L) { const [lo, hi] = FS.simRange(snap, fk); return `\\text{${esc(snap.fl[fk].label)}: ${esc(fmtV(sc.show(lo)))} to ${esc(fmtV(sc.show(hi)))}${snap.fl[fk].unit ? " " + esc(snap.fl[fk].unit) : ""}}`; }
        return `\\text{${esc(FS.simLabelText(spec, snap, L, sc))}}`; } };
    animCache.set(spec, a); return a;
  };
  // any lesson animation: a built-in one by type, or a simulation
  FS.animOf = (an) => !an ? null : an.type === "sim" ? (an.snap ? FS.simAnim(an) : null) : FS.LESSON_ANIMS[an.type] || null;
  FS.animParamsOf = (an) => { if (!an) return {}; if (an.type === "sim") { const s = an.snap; return s && an.slider && s.P ? { [an.slider]: s.P[an.slider] } : {}; } return Object.assign(FS.animDefaults(an.type), an.params || {}); };
})();
