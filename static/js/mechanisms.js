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
     slender 8-stage valves in one model with the same pressure across each (220 Pa in, 0 Pa out): the left one
     forward (upward), the right one in reverse (downward). The channel zig-zags; at every bend a loop leaves
     straight ahead of the reverse flow (Coandă: the stream keeps going straight and follows the loop wall),
     turns it through 180° around a teardrop island and shoots it back across the main stream, where it collides
     with the oncoming flow and spins up vortices that dissipate pressure. Forward flow would have to turn back
     by 140° to enter a loop, so it mostly passes by. Result: the reverse valve passes about half the flow
     (Q_rev/Q_fwd = 0.47 at 0.2 mm mesh; mean speeds 0.22 and 0.10 m/s in 1 mm water channels, Re 220 forward).
     At the same flow (dp: 0) the diodicity Δp_rev/Δp_fwd is 4.0 at Re 133.
     Outline from tools/tesla_geometry.py (mm): TTH=20 TNB=8 TLS=7 TLC=5 TLW=1.3 TB=4.5. */
  const TESLA = { outer: [[15.941,0.614],[16.107,0.648],[16.367,0.609],[16.664,0.717],[16.313,0.918],[16.077,1.112],[15.88,1.353],[15.745,1.657],[15.708,1.943],[15.74,2.181],[15.87,2.488],[16.06,2.73],[16.282,2.921],[16.56,3.093],[17.25,3.371],[18.119,3.56],[18.928,3.637],[19.796,3.638],[20.712,3.556],[21.688,3.379],[22.441,3.178],[23.1,2.931],[23.287,2.725],[24.848,2.156],[25.132,2.187],[25.299,2.152],[25.45,2.076],[25.637,1.87],[29.092,0.612],[29.263,0.648],[29.523,0.609],[29.819,0.717],[29.469,0.918],[29.233,1.112],[29.036,1.353],[28.92,1.592],[28.869,1.83],[28.896,2.181],[28.99,2.426],[29.16,2.67],[29.363,2.864],[29.592,3.023],[30.249,3.321],[31.089,3.53],[31.878,3.625],[32.729,3.645],[33.63,3.585],[34.596,3.433],[35.359,3.247],[36.104,3.008],[36.255,2.931],[36.443,2.725],[38.004,2.156],[38.288,2.187],[38.454,2.152],[38.606,2.076],[38.792,1.87],[42.248,0.612],[42.419,0.648],[42.678,0.609],[42.975,0.717],[42.625,0.918],[42.388,1.112],[42.192,1.353],[42.076,1.592],[42.024,1.83],[42.051,2.181],[42.146,2.426],[42.315,2.67],[42.714,3.003],[43.279,3.276],[44.065,3.496],[44.817,3.607],[45.665,3.647],[46.566,3.607],[47.522,3.478],[48.515,3.247],[49.26,3.008],[49.411,2.931],[49.599,2.725],[51.16,2.156],[51.444,2.187],[51.61,2.152],[51.761,2.076],[51.948,1.87],[55.403,0.612],[55.574,0.648],[55.834,0.609],[62.112,2.894],[65.201,2.894],[65.201,1.894],[62.289,1.894],[56.177,-0.33],[55.989,-0.537],[55.583,-0.702],[54.842,-0.921],[54.099,-1.083],[53.378,-1.189],[52.686,-1.244],[51.596,-1.23],[51.025,-1.168],[50.488,-1.069],[49.689,-0.814],[49.325,-0.629],[49.057,-0.437],[48.849,-0.223],[48.684,0.051],[48.615,0.277],[48.602,0.564],[48.692,0.897],[48.862,1.169],[49.162,1.447],[49.553,1.677],[49.256,1.785],[48.996,1.746],[48.826,1.782],[45.37,0.525],[45.183,0.319],[45.032,0.242],[44.866,0.207],[44.582,0.238],[43.021,-0.33],[42.833,-0.537],[42.19,-0.779],[40.929,-1.086],[40.223,-1.189],[39.53,-1.244],[38.44,-1.23],[37.869,-1.168],[37.332,-1.069],[36.533,-0.814],[36.17,-0.629],[35.901,-0.437],[35.693,-0.223],[35.528,0.051],[35.459,0.277],[35.446,0.564],[35.536,0.897],[35.707,1.169],[36.006,1.447],[36.397,1.677],[36.1,1.785],[35.841,1.746],[35.67,1.782],[32.214,0.525],[32.028,0.319],[31.876,0.242],[31.71,0.207],[31.426,0.238],[29.865,-0.33],[29.677,-0.537],[29.034,-0.779],[27.788,-1.083],[26.587,-1.232],[25.491,-1.242],[24.904,-1.193],[24.35,-1.106],[23.848,-0.983],[23.403,-0.825],[23.107,-0.683],[22.785,-0.469],[22.538,-0.223],[22.373,0.051],[22.304,0.277],[22.291,0.564],[22.38,0.897],[22.551,1.169],[22.851,1.447],[23.242,1.677],[22.945,1.785],[22.685,1.746],[22.514,1.782],[19.059,0.525],[18.872,0.319],[18.721,0.242],[18.555,0.207],[18.271,0.238],[16.71,-0.33],[16.522,-0.537],[16.116,-0.702],[14.878,-1.036],[13.677,-1.213],[12.546,-1.25],[11.928,-1.213],[11.356,-1.136],[10.834,-1.022],[10.366,-0.873],[9.951,-0.683],[9.629,-0.469],[9.382,-0.223],[9.217,0.051],[9.148,0.277],[9.135,0.564],[9.225,0.897],[9.395,1.169],[9.695,1.447],[10.086,1.677],[9.789,1.785],[9.529,1.746],[9.359,1.782],[5.903,0.525],[5.716,0.319],[5.565,0.242],[5.399,0.207],[5.115,0.238],[3.088,-0.5],[0.0,-0.5],[0.0,0.5],[2.912,0.5],[3.508,0.717],[3.253,0.856],[2.991,1.048],[2.769,1.288],[2.647,1.497],[2.566,1.765],[2.556,2.008],[2.614,2.28],[2.758,2.555],[2.947,2.772],[3.163,2.947],[3.404,3.093],[3.788,3.267],[4.616,3.5],[5.566,3.625],[6.417,3.645],[7.319,3.585],[8.285,3.433],[9.048,3.247],[9.792,3.008],[9.944,2.931],[10.132,2.725],[11.693,2.156],[11.977,2.187],[12.143,2.152],[12.294,2.076],[12.481,1.87]],
    holes: [[[10.744,0.376],[11.442,0.17],[12.229,0.066],[13.155,0.055],[14.234,0.167],[12.138,0.93],[11.23,0.718],[10.567,0.463]],
      [[37.055,0.376],[37.753,0.17],[38.541,0.066],[39.467,0.055],[40.545,0.167],[38.45,0.93],[37.541,0.718],[36.879,0.463]],
      [[50.211,0.376],[50.909,0.17],[51.696,0.066],[52.622,0.055],[53.701,0.167],[51.605,0.93],[50.697,0.718],[50.034,0.463]],
      [[23.9,0.376],[24.597,0.17],[25.385,0.066],[26.311,0.055],[27.39,0.167],[25.294,0.93],[24.385,0.718],[23.723,0.463]],
      [[20.812,2.227],[19.733,2.339],[18.637,2.314],[17.753,2.162],[17.416,2.056],[17.145,1.931],[17.807,1.676],[18.716,1.464]],
      [[33.967,2.227],[32.889,2.339],[31.793,2.314],[30.909,2.162],[30.571,2.056],[30.301,1.931],[30.963,1.676],[31.872,1.464]],
      [[47.123,2.227],[46.044,2.339],[44.949,2.314],[44.064,2.162],[43.727,2.056],[43.457,1.931],[44.119,1.676],[45.028,1.464]],
      [[7.656,2.227],[6.383,2.345],[5.482,2.314],[4.597,2.162],[4.26,2.056],[3.989,1.931],[4.652,1.676],[5.56,1.464]]],
    inlet: [[0,-0.5],[0,0.5]], outlet: [[65.201,1.894],[65.201,2.894]] };
  FS.teslaValve = function (o) {
    o = Object.assign({ dp: 220, U: 0.2, gap: 10 }, o || {});   // the same pressure across both (Pa, default); dp: 0 -> the same flow U through both instead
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
    phys(sk, { solveHeat: false, g: 0, h: 0.2 * mm, Tref: 293.15, showField: "speed", display: { overlay: "lines", range: { speed: { mode: "part" }, u: { mode: "part" }, v: { mode: "part" }, p: { mode: "part" }, vort: { mode: "part" } } } });
    // every field on a local scale for each valve (Display, Range, Each part), each from its own min to max; the
    // labels in the inlet pipes give the local value and that valve's scale (reverse: about half the forward speed)
    const yo = (G.outlet[0][1] + G.outlet[1][1]) / 2;
    sk.labels = [{ p: k([1.5, o.gap]), text: "Forward ↑", value: true }, { p: k([xe - 1.5, yo]), text: "Reverse ↓", value: true }];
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
    M("Tesla valve: forward vs reverse (no moving parts)", "Two identical slender 8-stage Tesla valves (1 mm water channels) with the same pressure across each (220 Pa). Left valve, forward (upward): the stream follows the zig-zag and passes the loops. Right valve, reverse (downward): at every bend the stream runs straight into a loop, is turned through 180° around the teardrop island and shot back against the oncoming flow, and the collision makes vortices that dissipate pressure. The reverse valve passes only about half the flow: compare the speed in the two inlet pipes (each valve has its own colour scale; the labels give the values and each scale).", () => FS.teslaValve()),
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
