/* mechanisms.js - twenty engineering mechanisms as ready-to-run models (SI units, laminar regime).
   Each builder returns a sketch; FS.MECHANISMS lists them with a short explanation for the Examples menu.
   Geometry is in metres; every model states its Reynolds number so the user knows the flow is laminar. */
var FS = (typeof FS !== "undefined") ? FS : {};
(function (FS) {
  "use strict";
  const mm = 1e-3, C = 273.15;
  const base = (fluid, inner) => {
    const sk = FS.newSketch({ system: "mm", over: {} });
    sk.regionDefaults.outer = FS.matCopy(FS.matById(fluid));
    sk.regionDefaults.inner = FS.matCopy(FS.matById(inner || "void"));
    return sk;
  };
  const S = (k) => (p) => [p[0] * k, p[1] * k];
  const path = (sk, P) => { const out = []; for (let i = 0; i + 1 < P.length; i++) out.push(sk.add(new FS.Line(P[i], P[i + 1]))); return out; };
  const loop = (sk, P) => path(sk, P.concat([P[0]]));
  const near = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-12;
  const edge = (sk, a, b) => sk.entities.find((e) => e.kind === "line" && ((near(e.p0, a) && near(e.p1, b)) || (near(e.p0, b) && near(e.p1, a))));
  const inlet = (e, U, prof) => { e.bc.flow = "inlet"; e.bc.flowVal = [U, prof == null ? 1 : prof]; return e; };
  const pres = (e, p) => { e.bc.flow = "pressure"; e.bc.flowVal = [p || 0]; return e; };
  const temp = (e, T) => { e.bc.heat = "temperature"; e.bc.heatVal = [T, 0]; return e; };
  const phys = (sk, o) => Object.assign(sk.physics, { g: 9.81, gdir: [0, -1] }, o);
  const isect = (p, d, q, e) => { const den = d[0] * e[1] - d[1] * e[0]; const t = ((q[0] - p[0]) * e[1] - (q[1] - p[1]) * e[0]) / den; return [p[0] + t * d[0], p[1] + t * d[1]]; };

  /* 1. Tesla valve (Nikola Tesla, US patent 1,329,559, 1920): a check valve with no moving parts. Two identical
     four-stage valves in one model with the same pressure across each: the left one forward (upward), the right
     one in reverse (downward). Each stage is the one of Thompson, Paudel, Jamal & Walters, "Numerical
     investigation of multistaged Tesla valves", J. Fluids Eng. 136 (2014) 081102, Fig. 2 (scaled ×10: 1 mm
     channel, 45° leg 12 mm, loop radius 2.28 mm, straight run 12 mm), stages alternately mirrored. Forward flow
     runs along the straight and turns 45° into the next leg, passing the loop. Reverse flow comes up the 45° leg
     and runs straight on into the loop, which turns it round and throws it back across the main stream against
     the oncoming flow: the collision dissipates energy, so less flows. Labels: mean velocity at each end and
     the energy-loss coefficient K = Δp₀ / ½ρŪ².
     Outline from tools/tesla_thompson.py (mirrored so that forward flow runs from x = 0). */
  const TESLA = { outer: [[67.914,-0.5],[56.207,-0.5],[47.722,7.985],[29.914,7.985],[20.052,-1.877],[19.98,-2.327],[19.838,-2.752],[19.503,-3.332],[19.206,-3.667],[18.86,-3.95],[18.472,-4.174],[18.054,-4.332],[17.615,-4.422],[16.945,-4.422],[16.294,-4.261],[15.701,-3.95],[15.354,-3.667],[15.057,-3.332],[14.722,-2.752],[14.536,-2.108],[14.5,-1.672],[14.5,-0.5],[0.0,-0.5],[0.0,0.5],[21.015,0.5],[29.5,8.985],[41.207,8.985],[41.207,10.157],[41.243,10.593],[41.429,11.237],[41.764,11.817],[42.229,12.301],[42.795,12.659],[43.431,12.871],[44.099,12.925],[44.543,12.871],[45.179,12.659],[45.567,12.435],[45.913,12.152],[46.21,11.817],[46.545,11.237],[46.687,10.812],[46.759,10.362],[56.621,0.5],[74.429,0.5],[82.914,8.985],[94.621,8.985],[94.621,10.157],[94.657,10.593],[94.843,11.237],[95.178,11.817],[95.643,12.301],[96.209,12.659],[96.845,12.871],[97.513,12.925],[97.957,12.871],[98.593,12.659],[98.98,12.435],[99.327,12.152],[99.624,11.817],[99.959,11.237],[100.101,10.812],[100.173,10.362],[110.035,0.5],[112.828,0.5],[112.828,-0.5],[109.621,-0.5],[101.136,7.985],[83.328,7.985],[73.466,-1.877],[73.331,-2.542],[73.044,-3.148],[72.62,-3.667],[72.084,-4.07],[71.68,-4.261],[71.25,-4.386],[70.582,-4.44],[69.92,-4.332],[69.304,-4.07],[68.768,-3.667],[68.344,-3.148],[68.057,-2.542],[67.95,-2.108],[67.914,-1.672]],
    holes: [[[73.429,-0.5],[68.914,-0.5],[68.92,-1.805],[68.966,-2.088],[69.057,-2.359],[69.271,-2.731],[69.461,-2.945],[69.804,-3.203],[70.199,-3.371],[70.622,-3.44],[71.05,-3.405],[71.457,-3.269],[71.82,-3.04],[72.117,-2.731],[72.331,-2.359],[72.451,-1.947],[72.482,-1.446]],
      [[20.015,-0.5],[15.5,-0.5],[15.506,-1.805],[15.552,-2.088],[15.643,-2.359],[15.776,-2.613],[16.047,-2.945],[16.39,-3.203],[16.785,-3.371],[17.208,-3.44],[17.636,-3.405],[18.043,-3.269],[18.406,-3.04],[18.703,-2.731],[18.917,-2.359],[19.037,-1.947],[19.068,-1.446]],
      [[100.136,8.985],[99.189,9.932],[99.129,10.573],[99.038,10.845],[98.824,11.216],[98.634,11.43],[98.412,11.612],[98.164,11.755],[97.896,11.856],[97.473,11.925],[97.045,11.891],[96.638,11.755],[96.276,11.525],[95.978,11.216],[95.764,10.845],[95.644,10.432],[95.621,8.985]],
      [[46.722,8.985],[45.775,9.932],[45.715,10.573],[45.563,10.974],[45.41,11.216],[45.22,11.43],[44.998,11.612],[44.75,11.755],[44.482,11.856],[44.059,11.925],[43.631,11.891],[43.224,11.755],[42.862,11.525],[42.564,11.216],[42.35,10.845],[42.231,10.432],[42.207,8.985]]],
    inlet: [[0,-0.5],[0,0.5]], outlet: [[112.828,-0.5],[112.828,0.5]] };
  FS.teslaValve = function (o) {
    o = Object.assign({ dp: 600, U: 0.2, gap: 20 }, o || {});   // the same pressure across both (Pa, default); dp: 0 -> the same flow U through both instead
    const G = o.geom || TESLA;
    // vertical, to fill a phone held upright: the outline is turned 90° (x, y) -> (-y, x); left valve forward
    // (flow upward), right valve reverse (flow downward)
    const sk = base("water"), xs = G.outer.map((p) => p[0]), xe = Math.max(...xs), ends = {};
    const k = (p) => [-p[1] * mm, p[0] * mm];
    for (const [dy, rev] of [[o.gap, false], [0, true]]) {
      const P = G.outer.map((p) => [p[0], p[1] + dy]);
      for (let i = 0; i < P.length; i++) {
        const a = P[i], b = P[(i + 1) % P.length], e = sk.add(new FS.Line(k(a), k(b)));
        if (Math.abs(a[0]) < 1e-9 && Math.abs(b[0]) < 1e-9) ends[rev ? "lr" : "lf"] = e;
        if (Math.abs(a[0] - xe) < 1e-9 && Math.abs(b[0] - xe) < 1e-9) ends[rev ? "rr" : "rf"] = e;
      }
      for (const H of G.holes) loop(sk, H.map((p) => k([p[0], p[1] + dy])));
    }
    const U = o.U;                                                  // peak of the parabolic inflow (0.2 m/s: mean 0.133 m/s, Re 133)
    if (o.dp) { pres(ends.lf, o.dp); pres(ends.rf); pres(ends.rr, o.dp); pres(ends.lr); }   // same pressure across both
    else { inlet(ends.lf, U); pres(ends.rf); inlet(ends.rr, U); pres(ends.lr); }               // same flow through both
    phys(sk, { solveHeat: false, g: 0, h: 0.2 * mm, Tref: 293.15, showField: "speed", display: { overlay: "particles", range: { speed: { mode: "part" }, u: { mode: "part" }, v: { mode: "part" }, p: { mode: "part" }, vort: { mode: "part" }, diss: { mode: "part" } } } });
    // every field on a local scale for each valve (Display, Range, Each part), each from its own min to max; the
    // labels in the inlet pipes give the local value and that valve's scale (reverse: about half the forward speed)
    const yo = (G.outlet[0][1] + G.outlet[1][1]) / 2;
    // each label also gives the valve's mean speed and its energy loss K = Δp₀ / ½ρŪ² between cuts 1 mm inside the ends
    const yi = (G.inlet[0][1] + G.inlet[1][1]) / 2, wi = G.inlet[1][1] - G.inlet[0][1], cutL = (x, y, dy, w) => [k([x, y - (w || 1) / 2 + dy]), k([x, y + (w || 1) / 2 + dy])];
    const fi = cutL(1, yi, o.gap, wi), fo = cutL(xe - 1, yo, o.gap), ri = cutL(xe - 1, yo, 0), ro = cutL(1, yi, 0, wi);
    sk.labels = [{ p: k([1, yi + o.gap]), text: "Forward inlet ↑", meanU: fi, loss: { inlet: fi, outlet: fo } },
      { p: k([xe - 1, yo + o.gap]), text: "Forward outlet", meanU: fo },
      { p: k([xe - 1, yo]), text: "Reverse inlet ↓", meanU: ri, loss: { inlet: ri, outlet: ro } },
      { p: k([1, yi]), text: "Reverse outlet", meanU: ro }];
    return sk;
  };

  /* 2. Venturi meter (Giovanni Venturi, 1797; Clemens Herschel, 1887): the flow speeds up in a throat; the
     pressure drop between the inlet and the throat measures the flow rate (Bernoulli). */
  FS.venturi = function () {
    const sk = base("water"), k = S(mm), H = 10, h = 5, a1 = 10.5 * Math.PI / 180, a2 = 7 * Math.PI / 180;
    const x1 = 40, x2 = x1 + (H - h) / Math.tan(a1), x3 = x2 + 10, x4 = x3 + (H - h) / Math.tan(a2), x5 = x4 + 60;
    const T = [[0, H], [x1, H], [x2, h], [x3, h], [x4, H], [x5, H]];
    path(sk, T.map(k)); path(sk, T.map((p) => [p[0], -p[1]]).map(k));
    inlet(sk.add(new FS.Line(k([0, -H]), k([0, H]))), 0.045); pres(sk.add(new FS.Line(k([x5, -H]), k([x5, H]))));
    phys(sk, { solveHeat: false, h: 1.6 * mm, Tref: 293.15, showField: "p" });
    sk.mesh.zones.push({ type: "rect", a: k([x1 - 5, -H]), b: k([x4 + 10, H]), h: 0.8 * mm });
    return sk;
  };

  /* 3. Orifice plate flow meter: a thin plate with a hole (β = d/D = 0.5). The jet contracts (vena contracta)
     after the plate; the pressure difference across it measures the flow, part of it is lost for good. */
  FS.orifice = function () {
    const sk = base("water"), k = S(mm), H = 10, r = 5, x0 = 40, t = 2, L = 160;
    const T = [[0, H], [x0, H], [x0, r], [x0 + t, r], [x0 + t, H], [L, H]];
    path(sk, T.map(k)); path(sk, T.map((p) => [p[0], -p[1]]).map(k));
    inlet(sk.add(new FS.Line(k([0, -H]), k([0, H]))), 0.015); pres(sk.add(new FS.Line(k([L, -H]), k([L, H]))));
    phys(sk, { solveHeat: false, h: 1.6 * mm, Tref: 293.15, showField: "speed", display: { overlay: "lines" } });
    sk.mesh.zones.push({ type: "rect", a: k([x0 - 3, -H]), b: k([x0 + 40, H]), h: 0.6 * mm });
    return sk;
  };

  /* 4. Feedback fluidic oscillator (sweeping jet, as in windscreen washers and flow-control actuators): the jet
     clings to one wall (Coandă effect); part of it runs back through a feedback loop and pushes it to the other
     wall, and so on: a steady supply makes a jet that sweeps back and forth with no moving parts. */
  FS.fluidicOscillator = function () {
    const sk = base("water"), k = S(mm);
    const T = [[0, 0.5], [0, 4.5], [10.5, 4.5], [10.5, 0.75], [15, 0.75]];
    const bot = T.map((p) => [p[0], -p[1]]);
    path(sk, [[-6, 0.5]].concat(T).map(k)); path(sk, [[-6, -0.5]].concat(bot).map(k));
    inlet(sk.add(new FS.Line(k([-6, -0.5]), k([-6, 0.5]))), 0.45); pres(sk.add(new FS.Line(k([15, -0.75]), k([15, 0.75]))));
    const isl = [[1.2, 1.1], [9.2, 2.9], [9.2, 3.5], [1.2, 3.5]];
    loop(sk, isl.map(k)); loop(sk, isl.map((p) => [p[0], -p[1]]).reverse().map(k));
    phys(sk, { solveHeat: false, h: 0.25 * mm, Tref: 293.15, showField: "vort", display: { overlay: "none" },
      transient: { on: true, mode: "coupled", dt: 0.0006, tEnd: 0.24, every: 4 } });
    sk.mesh.zones.push({ type: "rect", a: k([-1, -2]), b: k([11, 2]), h: 0.15 * mm });
    return sk;
  };

  /* 5. Vortex diode (nuclear and chemical plants: lets coolant out freely, resists flow the other way):
     flow entering tangentially spins up into a strong vortex before it can reach the centre port, which
     takes a large pressure drop; flow from the centre leaves almost freely. */
  FS.vortexDiode = function (reverse) {
    const sk = base("water"), R = 20 * mm, wp = 4 * mm, Lp = 30 * mm, rc = 2.5 * mm;
    const x1 = Math.sqrt(R * R - (R - wp) * (R - wp)), a1 = Math.atan2(R - wp, x1);
    sk.add(new FS.Line([0, R], [Lp, R])); const port = sk.add(new FS.Line([Lp, R], [Lp, R - wp])); sk.add(new FS.Line([Lp, R - wp], [x1, R - wp]));
    sk.add(new FS.Arc([0, 0], R, a1, -(a1 + 1.5 * Math.PI)));
    const c = sk.add(new FS.Circle([0, 0], rc)); c.h = 0.4 * mm;
    if (!reverse) { inlet(port, 0.03, 1); pres(c); } else { inlet(c, 0.03 * (2 / 3) * wp / (2 * Math.PI * rc), 0); pres(port); }
    phys(sk, { solveHeat: false, h: 1.2 * mm, Tref: 293.15, showField: "speed", display: { overlay: "lines" } });
    return sk;
  };

  /* 6. Labyrinth seal (turbines, compressors, pumps): a row of teeth over a shaft. Each tooth throttles the
     leak and each cavity wastes the jet's energy in a vortex, so far less fluid leaks than through a plain gap
     of the same clearance (at high enough Reynolds number; in slow creeping flow the cavities only widen the path). Air, 0.3 mm clearance, 1 kPa across the seal. */
  FS.labyrinth = function (plain) {
    const sk = base("air"), k = S(mm), c = 0.3, D = 3, tw = 0.2, p = 3, n = 5, Lt = (n - 1) * p + tw;
    const top = [[0, c]];
    if (!plain) for (let i = 0; i < n; i++) { const x = i * p; if (i) top.push([x, c + D], [x, c]); top.push([x + tw, c]); if (i < n - 1) top.push([x + tw, c + D]); }
    else top.push([Lt, c]);
    path(sk, top.map(k)); sk.add(new FS.Line([0, 0], k([Lt, 0])));
    pres(sk.add(new FS.Line([0, 0], k([0, c]))), 1000); pres(sk.add(new FS.Line(k([Lt, 0]), k([Lt, c]))), 0);
    phys(sk, { solveHeat: false, h: 0.12 * mm, Tref: 293.15, showField: "speed", display: { overlay: "lines" } });
    return sk;
  };

  /* 7. Hot/cold T-junction mixer (domestic hot water, process lines): 60 °C water enters from a side branch
     into a 15 °C stream; the outlet temperature approaches the energy-balance mix as the streams blend. */
  FS.tMixer = function () {
    const sk = base("water"), k = S(mm), W = 4, b0 = 10, b1 = 12, L = 70, Lb = 10;
    const P = [[0, 0], [b0, 0], [b0, -Lb], [b1, -Lb], [b1, 0], [L, 0], [L, W], [0, W]];
    loop(sk, P.map(k));
    const cold = edge(sk, k([0, W]), k([0, 0])), hot = edge(sk, k([b0, -Lb]), k([b1, -Lb])), out = edge(sk, k([L, 0]), k([L, W]));
    inlet(cold, 0.03); temp(cold, 15 + C); inlet(hot, 0.06); temp(hot, 60 + C); pres(out);
    phys(sk, { solveHeat: true, h: 0.4 * mm, Tref: 30 + C, showField: "T", display: { overlay: "lines" } });
    return sk;
  };

  /* 8. Counter-flow heat exchanger: 70 °C water flows right above a 1 mm stainless steel wall, 20 °C water
     flows left below it. Counter-flow keeps a temperature difference along the whole length, so the cold
     stream can leave hotter than the hot stream leaves (the classic advantage over parallel flow). */
  FS.counterflowHX = function () {
    const sk = base("water"), k = S(mm), L = 80, a = 3, w = 1, b = 7;
    const ys = [0, a, a + w, b];
    loop(sk, [[0, 0], [L, 0], [L, a], [L, a + w], [L, b], [0, b], [0, a + w], [0, a]].map(k));
    sk.add(new FS.Line(k([0, a]), k([L, a]))); sk.add(new FS.Line(k([0, a + w]), k([L, a + w]))); void ys;
    sk.regions.push({ seed: k([L / 2, a + w / 2]), mat: FS.matCopy(FS.matById("ss304")), q: 0, label: "Steel wall" },
      { seed: k([L / 2, a / 2]), mat: FS.matCopy(FS.matById("water")), q: 0, label: "Cold water", Tb: 20 + C },
      { seed: k([L / 2, a + w + (b - a - w) / 2]), mat: FS.matCopy(FS.matById("water")), q: 0, label: "Hot water", Tb: 70 + C });
    const hin = edge(sk, k([0, a + w]), k([0, b])), hout = edge(sk, k([L, a + w]), k([L, b])), cin = edge(sk, k([L, 0]), k([L, a])), cout = edge(sk, k([0, 0]), k([0, a]));
    inlet(hin, 0.006); temp(hin, 70 + C); pres(hout); inlet(cin, 0.006); temp(cin, 20 + C); pres(cout);
    phys(sk, { solveHeat: true, g: 0, h: 0.5 * mm, Tref: 45 + C, showField: "T" });
    return sk;
  };

  /* 9. Jet pump / ejector (steam ejectors, well pumps, aquarium venturis): a fast primary jet drags the
     surrounding fluid along by viscous mixing and lowers the pressure around it, so it sucks in a secondary
     flow with no moving parts. */
  FS.jetPump = function () {
    const sk = base("water"), k = S(mm);
    const top = [[0, 0.5], [18, 0.5], [18, 1], [0, 1]], up = [[0, 6], [14, 6], [20, 3], [80, 3]];
    path(sk, top.map(k)); path(sk, top.map((p) => [p[0], -p[1]]).map(k));
    path(sk, up.map(k)); path(sk, up.map((p) => [p[0], -p[1]]).map(k));
    const s1 = sk.add(new FS.Line(k([0, 1]), k([0, 6]))), s2 = sk.add(new FS.Line(k([0, -6]), k([0, -1])));
    const jet = sk.add(new FS.Line(k([0, -0.5]), k([0, 0.5]))), out = sk.add(new FS.Line(k([80, -3]), k([80, 3])));
    inlet(jet, 0.3); pres(s1); pres(s2); pres(out);
    phys(sk, { solveHeat: false, h: 0.6 * mm, Tref: 293.15, showField: "speed", display: { overlay: "lines" } });
    sk.mesh.zones.push({ type: "rect", a: k([0, -2]), b: k([40, 2]), h: 0.2 * mm });
    return sk;
  };

  /* 10. Hydrodynamic journal bearing (crankshafts, turbines): the spinning shaft drags oil into the narrowing
     side of an off-centre gap; the oil pressure that builds there carries the load with no metal contact.
     Shaft 19.6 mm, clearance 0.2 mm, eccentricity 0.6, 3000 rpm, engine oil at 27 °C. */
  FS.journalBearing = function () {
    const sk = base("oil"), R = 10 * mm, c = 0.2 * mm, eps = 0.6;
    const out = sk.add(new FS.Circle([0, 0], R)), sh = sk.add(new FS.Circle([0, -eps * c], R - c));
    out.h = 0.05 * mm; sh.h = 0.05 * mm;
    sh.bc.flow = "rotating"; sh.bc.flowVal = [3000 * 2 * Math.PI / 60, 0, 0];
    phys(sk, { solveHeat: false, g: 0, h: 0.06 * mm, Tref: 300, showField: "p" });
    return sk;
  };

  /* 11. Bistable fluidic amplifier (fluid logic, 1960s "fluidics"): the power jet locks onto one wall by the
     Coandă effect; a small puff from a control port flips it to the other outlet, where it stays: a fluid
     flip-flop. Here the upper control port blows and the jet takes the lower outlet. */
  FS.fluidicAmplifier = function () {
    const sk = base("water"), k = S(mm), tn = Math.tan(12 * Math.PI / 180), y2 = 1.1 + 9 * tn;
    const T = [[-5, 0.5], [0, 0.5], [0, 4], [1, 4], [1, 1.1], [10, y2], [16, y2], [16, 0.55], [8, 0]];
    path(sk, T.map(k)); path(sk, T.map((p) => [p[0], -p[1]]).map(k));
    const sup = sk.add(new FS.Line(k([-5, -0.5]), k([-5, 0.5])));
    const ctop = edge(sk, k([0, 4]), k([1, 4])), cbot = edge(sk, k([0, -4]), k([1, -4]));
    const otop = edge(sk, k([16, y2]), k([16, 0.55])), obot = edge(sk, k([16, -y2]), k([16, -0.55]));
    inlet(sup, 0.45); inlet(ctop, 0.06); pres(cbot); pres(otop); pres(obot);
    phys(sk, { solveHeat: false, h: 0.3 * mm, Tref: 293.15, showField: "speed", display: { overlay: "lines" } });
    return sk;
  };

  /* 12. Wing section at a small scale (insects, micro-drones): NACA 0012, chord 20 mm, 8° angle of attack in
     air at 0.75 m/s (Re = 1000). At this Reynolds number viscosity dominates: lift is modest and drag high. */
  FS.airfoil = function () {
    const sk = base("air"), c = 20 * mm, al = 8 * Math.PI / 180, N = 40, P = [];
    const yt = (x) => 0.6 * (0.2969 * Math.sqrt(x) - 0.126 * x - 0.3516 * x * x + 0.2843 * x * x * x - 0.1036 * x * x * x * x);   // closed trailing edge
    for (let i = 0; i <= N; i++) { const b = Math.PI * i / N, x = 0.5 * (1 - Math.cos(b)); P.push([x, yt(x)]); }
    for (let i = N - 1; i >= 1; i--) { const b = Math.PI * i / N, x = 0.5 * (1 - Math.cos(b)); P.push([x, -yt(x)]); }
    const rot = P.map(([x, y]) => { const X = (x - 0.25) * c, Y = y * c; return [X * Math.cos(al) + Y * Math.sin(al), -X * Math.sin(al) + Y * Math.cos(al)]; });
    const foil = loop(sk, rot); for (const e of foil) e.h = 0.25 * mm;
    const [b, r, t, l] = FS.rectangle(sk, -3 * c, -3 * c, 7 * c, 3 * c);
    inlet(l, 0.75, 0); b.bc.flow = "slip"; t.bc.flow = "slip"; pres(r);
    phys(sk, { solveHeat: false, h: 4 * mm, Tref: 293.15, showField: "p", display: { overlay: "lines" } });
    sk.mesh.zones.push({ type: "rect", a: [-0.6 * c, -0.6 * c], b: [2.5 * c, 0.6 * c], h: 1 * mm });
    return sk;
  };

  /* 13. Viscous micropump (Sen, Wajerski & Gad-el-Hak, 1996): a cylinder spinning close to one wall of a
     channel. The fluid in the narrow gap is dragged one way much more strongly than the fluid on the far side
     is dragged back, so it pumps, with no valves, gentle enough for cells and drug solutions. */
  FS.microPump = function () {
    const sk = base("water"), k = S(mm), H = 1, L = 12, r = 0.4, gap = 0.08;
    const [b, rr, t, l] = FS.rectangle(sk, 0, 0, L * mm, H * mm);
    const cyl = sk.add(new FS.Circle(k([L / 2, gap + r]), r * mm)); cyl.h = 0.03 * mm;
    cyl.bc.flow = "rotating"; cyl.bc.flowVal = [-150, 0, 0];               // clockwise: the gap side moves +x
    pres(l); pres(rr); void [b, t];
    phys(sk, { solveHeat: false, h: 0.08 * mm, Tref: 293.15, showField: "speed", display: { overlay: "lines" } });
    return sk;
  };

  /* 14. Rayleigh step bearing (Lord Rayleigh, 1918: the best possible slider bearing shape): a moving runner
     drags oil from a wide gap into a narrow one; the oil piles up at the step and the pressure carries the load. */
  FS.stepBearing = function () {
    const sk = base("oil"), k = S(mm), L1 = 8, L2 = 8, h1 = 0.4, h2 = 0.2;
    const run = sk.add(new FS.Line([0, 0], k([L1 + L2, 0]))); run.bc.flow = "moving"; run.bc.flowVal = [2, 0];
    path(sk, [[0, h1], [L1, h1], [L1, h2], [L1 + L2, h2]].map(k));
    pres(sk.add(new FS.Line([0, 0], k([0, h1])))); pres(sk.add(new FS.Line(k([L1 + L2, 0]), k([L1 + L2, h2]))));
    phys(sk, { solveHeat: false, g: 0, h: 0.04 * mm, Tref: 300, showField: "p" });
    return sk;
  };

  /* 15. Staggered tube bank (boilers, radiators, air coolers): 20 °C air flows across hot 80 °C tubes in
     staggered rows; each row sits in the wake gap of the one before, which mixes the flow and raises the
     heat transfer. */
  FS.tubeBank = function () {
    const sk = base("air"), k = S(mm), D = 4, ST = 8, SL = 7, x0 = 12;
    const [b, r, t, l] = FS.rectangle(sk, 0, 0, 52 * mm, 3 * ST * mm);
    for (let j = 0; j < 4; j++) for (const y of j % 2 ? [ST, 2 * ST] : [ST / 2, 1.5 * ST, 2.5 * ST]) {
      const c = sk.add(new FS.Circle(k([x0 + j * SL, y]), D / 2 * mm)); c.h = 0.3 * mm; temp(c, 80 + C);
    }
    inlet(l, 0.25, 0); temp(l, 20 + C); pres(r); b.bc.flow = "slip"; t.bc.flow = "slip";
    phys(sk, { solveHeat: true, h: 1.2 * mm, Tref: 40 + C, showField: "T", display: { overlay: "lines" } });
    return sk;
  };

  /* 16. Wide-angle diffuser (pump outlets, wind tunnels): slowing a flow down recovers pressure, but if the
     walls open too quickly the flow separates from one wall (stall) and the recovery is lost. A 15° half
     angle stalls even in laminar flow; the jet hugs one side. */
  FS.diffuser = function () {
    const sk = base("water"), k = S(mm), h = 5, Ld = 40, Hu = h + Ld * Math.tan(15.5 * Math.PI / 180), Hl = h + Ld * Math.tan(14.5 * Math.PI / 180);
    const H = (Hu + Hl) / 2;                                              // walls at 15.5° and 14.5°: a real diffuser is never perfectly symmetric
    path(sk, [[0, h], [30, h], [30 + Ld, Hu], [190, Hu]].map(k)); path(sk, [[0, -h], [30, -h], [30 + Ld, -Hl], [190, -Hl]].map(k));
    inlet(sk.add(new FS.Line(k([0, -h]), k([0, h]))), 0.06); pres(sk.add(new FS.Line(k([190, -Hl]), k([190, Hu]))));
    phys(sk, { solveHeat: false, h: 1.2 * mm, Tref: 293.15, showField: "speed", display: { overlay: "lines" } });
    sk.mesh.zones.push({ type: "rect", a: k([25, -H]), b: k([110, H]), h: 0.7 * mm });
    return sk;
  };

  /* 17. Thermosiphon loop (solar water heaters, reactor passive cooling): heated on the lower left, cooled on
     the upper right, a closed water loop circulates on its own: warm water rises, cool water sinks. */
  FS.thermosiphon = function () {
    const sk = base("water"), k = S(mm), W = 100, w = 10;
    loop(sk, [[0, 0], [W, 0], [W, 50], [W, 90], [W, W], [0, W], [0, 50], [0, 10]].map(k));
    loop(sk, [[w, w], [W - w, w], [W - w, W - w], [w, W - w]].map(k));
    const heater = edge(sk, k([0, 50]), k([0, 10])), cooler = edge(sk, k([W, 50]), k([W, 90]));
    heater.bc.heat = "flux"; heater.bc.heatVal = [3000, 0]; cooler.bc.heat = "convection"; cooler.bc.heatVal = [800, 20 + C];
    sk.regions.push({ seed: k([5, 50]), mat: FS.matCopy(FS.matById("water")), q: 0, Tb: 30 + C });
    phys(sk, { solveHeat: true, h: 2.5 * mm, Tref: 30 + C, showField: "T", display: { overlay: "lines" } });
    return sk;
  };

  /* 18. Solar chimney (passive ventilation, Trombe walls): the sun heats one wall of a tall narrow channel; the
     warm air rises and draws fresh air in at the bottom, ventilating a building with no fan. */
  FS.solarChimney = function () {
    const sk = base("air"), k = S(mm), Hh = 200, w = 25;
    const P = [[0, 0], [w, 0], [w, 30], [w, 170], [w, Hh], [0, Hh]];
    loop(sk, P.map(k));
    const bot = edge(sk, [0, 0], k([w, 0])), top = edge(sk, k([w, Hh]), k([0, Hh])), hot = edge(sk, k([w, 30]), k([w, 170]));
    pres(bot); temp(bot, 20 + C); pres(top); hot.bc.heat = "flux"; hot.bc.heatVal = [60, 0];
    sk.regions.push({ seed: k([w / 2, Hh / 2]), mat: FS.matCopy(FS.matById("air")), q: 0, Tb: 20 + C });
    phys(sk, { solveHeat: true, h: 2 * mm, Tref: 25 + C, showField: "T", display: { overlay: "lines" } });
    sk.mesh.wallRefine = 0.4;
    return sk;
  };

  /* 19. Pitot-static tube (aircraft airspeed, wind tunnels; Henri Pitot, 1732), here in air at 1.5 m/s: the nose port feels the
     stagnation pressure, the side port the static pressure; their difference ½ρU² gives the speed. */
  FS.pitot = function () {
    const sk = base("air"), k = S(mm), d = 3;
    const [b, r, t, l] = FS.rectangle(sk, 0, -60 * mm, 120 * mm, 60 * mm);     // wide enough that the walls do not speed up the flow past the probe
    const body = FS.slotShape(sk, k([30 + 30, 0]), 60 * mm, d * mm, 0); for (const e of body) e.h = 0.2 * mm;
    inlet(l, 1.5, 0); pres(r); b.bc.flow = "slip"; t.bc.flow = "slip";
    phys(sk, { solveHeat: false, h: 6 * mm, Tref: 293.15, showField: "p", display: { overlay: "lines" } });
    sk.mesh.zones.push({ type: "rect", a: k([25, -5]), b: k([95, 5]), h: 1 * mm });
    return sk;
  };

  /* 20. Micro-channel cold plate (CPU and power-electronics liquid cooling): water runs through a serpentine
     channel milled in a copper plate that carries 50 W of chip heat (plan view, 5 mm thick plate). */
  FS.coldPlate = function () {
    const sk = base("cu", "cu"), k = S(mm), W = 30, Hh = 26;
    const cl = [[0, 3], [25, 3], [25, 8], [5, 8], [5, 13], [25, 13], [25, 18], [5, 18], [5, 23], [30, 23]];
    const L = [], R = [];
    for (let i = 0; i < cl.length; i++) {
      const v = cl[i], a = cl[Math.max(0, i - 1)], b = cl[Math.min(cl.length - 1, i + 1)];
      const nrm = (p, q) => { const dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy) || 1; return [-dy / l, dx / l]; };
      const n1 = i > 0 ? nrm(a, v) : nrm(v, b), n2 = i < cl.length - 1 ? nrm(v, b) : nrm(a, v), m = i === 0 || i === cl.length - 1 ? [n1[0], n1[1]] : [n1[0] + n2[0], n1[1] + n2[1]];
      L.push([v[0] + m[0], v[1] + m[1]]); R.push([v[0] - m[0], v[1] - m[1]]);
    }
    path(sk, L.map(k)); path(sk, R.map(k));
    path(sk, [[0, 4], [0, Hh], [W, Hh], [W, 24]].map(k)); path(sk, [[W, 22], [W, 0], [0, 0], [0, 2]].map(k));
    // short insulated inlet and outlet pipes, so the fixed inlet temperature is not right against the hot copper
    path(sk, [[0, 2], [-6, 2]].map(k)); path(sk, [[0, 4], [-6, 4]].map(k)); path(sk, [[W, 22], [W + 6, 22]].map(k)); path(sk, [[W, 24], [W + 6, 24]].map(k));
    const win = sk.add(new FS.Line(k([-6, 4]), k([-6, 2]))), wout = sk.add(new FS.Line(k([W + 6, 22]), k([W + 6, 24])));
    inlet(win, 0.05); temp(win, 25 + C); pres(wout);
    const q = 30 / ((W * Hh - 260) * 5 * 1e-9);                         // 30 W in the copper of the 30 × 26 × 5 mm plate (channel area 260 mm²)
    const wp = FS.matProps(FS.matById("water"), 303.15, 101325);          // constant properties at 30 °C (the usual design assumption)
    const water = { id: "water30", name: "Water (constant, 30 °C)", cat: "Custom", kind: "fluid", rho: wp.rho, cp: wp.cp, k: wp.k, mu: wp.mu, beta: 0, src: "I" };
    sk.regions.push({ seed: k([12, 3]), mat: water, q: 0, label: "Water", Tb: 25 + C },
      { seed: k([15, 0.6]), mat: FS.matCopy(FS.matById("cu")), q, label: "Copper (heated)" },
      { seed: k([15, 5.5]), mat: FS.matCopy(FS.matById("cu")), q, label: "Copper (heated)" });
    phys(sk, { solveHeat: true, g: 0, h: 1.3 * mm, Tref: 35 + C, showField: "T" });
    for (const e of L.concat(R)) void e;
    sk.entities.forEach((e) => { if (e.kind === "line" && !(e.p0[0] === 0 || e.p0[0] === W * mm || e.p0[1] === 0 || e.p0[1] === Hh * mm)) e.h = 0.35 * mm; });
    return sk;
  };

  const M = (name, about, make) => ({ name, about, make, cat: "Engineering mechanisms" });
  FS.MECHANISMS = [
    M("Tesla valve: forward vs reverse (no moving parts)", "Two identical four-stage Tesla valves (1 mm water channels; stage of Thompson et al., J. Fluids Eng. 2014, Fig. 2) with the same pressure across each (600 Pa). Left valve, forward (upward): the stream runs along each straight and turns 45° into the next leg, passing the loops. Right valve, reverse (downward): the stream comes up each 45° leg straight into the loop, is turned round and thrown back across the main stream against the oncoming flow; the collision wastes energy, so less flows. Labels: mean velocity at each end and the energy-loss coefficient K; tracer particles show the flow.", () => FS.teslaValve()),
    M("Venturi flow meter", "Water at 30 mm/s mean through a 2:1 planar Venturi (21° in, 14° out). The throat pressure drop measures the flow; most of it is recovered downstream.", () => FS.venturi()),
    M("Orifice plate flow meter", "Water through a sharp-edged plate with β = 0.5: jet contraction, recirculation behind the plate and a permanent pressure loss.", () => FS.orifice()),
    M("Fluidic oscillator (sweeping jet, transient)", "A 1 mm water jet with two feedback loops switches from wall to wall by itself (Coandă effect). Shown as swirl; press Play.", () => FS.fluidicOscillator()),
    M("Vortex diode", "Water entering tangentially spins up into a vortex before it can reach the centre port: high resistance. The reverse direction flows freely.", () => FS.vortexDiode()),
    M("Labyrinth seal", "Air leaks through five teeth with 0.3 mm clearance under 1 kPa: each cavity dissipates the jet. Compare with a plain gap in the report.", () => FS.labyrinth()),
    M("Hot/cold T-junction mixer", "60 °C water from a side branch mixes into a 15 °C stream; the outlet approaches the energy-balance mix.", () => FS.tMixer()),
    M("Counter-flow heat exchanger", "70 °C water above, 20 °C water below, flowing opposite ways on each side of a 1 mm steel wall (conjugate heat transfer).", () => FS.counterflowHX()),
    M("Jet pump (ejector)", "A 1 mm water jet entrains the surrounding water and pumps it through a mixing tube with no moving parts.", () => FS.jetPump()),
    M("Journal bearing (oil film)", "Shaft at 3000 rpm in engine oil, 0.2 mm clearance, eccentricity 0.6: the pressure in the converging film carries the load.", () => FS.journalBearing()),
    M("Bistable fluidic amplifier (flip-flop)", "The power jet clings to one wall; a small control flow from the upper port sends it to the lower outlet.", () => FS.fluidicAmplifier()),
    M("Wing section at Re 1000 (NACA 0012)", "A 20 mm wing at 8° in air at 0.75 m/s, the scale of insects and micro-drones: pressure field, lift and drag.", () => FS.airfoil()),
    M("Viscous micropump", "A cylinder spinning near one wall of a 1 mm water channel pumps fluid with no valves.", () => FS.microPump()),
    M("Rayleigh step bearing", "A runner moving at 2 m/s drags oil into a stepped gap (0.4 → 0.2 mm); the pressure peak at the step carries the load.", () => FS.stepBearing()),
    M("Staggered tube bank (cross-flow)", "20 °C air at 0.25 m/s across four staggered rows of 80 °C tubes (4 mm): wakes, mixing and heat transfer.", () => FS.tubeBank()),
    M("Wide-angle diffuser (stall)", "Water slows down in a 15° half-angle diffuser; the flow separates from one wall and the pressure recovery falls short of ideal.", () => FS.diffuser()),
    M("Thermosiphon loop", "A closed water loop heated low on the left (3 kW/m²) and cooled high on the right circulates by buoyancy alone.", () => FS.thermosiphon()),
    M("Solar chimney", "Sun on one wall (60 W/m²) of a 25 mm × 200 mm air channel drives a ventilating draught.", () => FS.solarChimney()),
    M("Pitot-static tube", "A 3 mm probe in air at 1.5 m/s (Re 300): stagnation pressure at the nose, static pressure along the side.", () => FS.pitot()),
    M("Micro-channel cold plate", "Water at 25 °C, 33 mm/s mean, through a serpentine channel in a copper plate carrying 30 W (plan view).", () => FS.coldPlate()),
  ];
})(FS);
