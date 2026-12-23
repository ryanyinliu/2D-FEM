/* Copyright (c) 2026 Ryan Liu. All rights reserved. Multiphysics Studio Student - proprietary; see LICENSE.md.
   Copying, redistributing or reselling this file or the app is prohibited without written permission. */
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

  /* 1. Tesla valve (Nikola Tesla, US patent 1,329,559, 1920): a check valve with no moving parts. Three channels
     of the same width (1.6 mm, water) and length side by side, the same inflow into each: a straight pipe for
     reference, a six-stage Tesla valve forward (upward) and the same valve in reverse (downward). At every bend a
     loop leaves straight ahead of the reverse flow (Coandă), turns it through 180° around a teardrop island and
     shoots it back across the main stream against the oncoming flow, where the collision dissipates energy.
     Forward flow would have to turn back by 140° to enter a loop, so it passes by. Each channel's pressure is
     pressure is drawn on one scale for all three (the reverse valve's far larger drop shows as deep red; other fields have a scale per channel); the labels give Δp and Δp / Δp_pipe: about 1.0 forward and 3.8 reverse at
     Re 150 (diodicity 3.7), steady.
     Outline from tools/tesla_geometry.py (mm): TW=1.6 TTH=20 TNB=6 TLS=9 TLC=6.5 TLW=2 TB=5.8. */
  const TESLA = { outer: [[19.84,0.997],[20.078,0.984],[19.749,1.226],[19.437,1.56],[19.206,1.993],[19.129,2.326],[19.123,2.584],[19.206,2.99],[19.343,3.282],[19.537,3.55],[19.82,3.82],[20.132,4.039],[20.474,4.222],[21.008,4.437],[21.91,4.674],[23.159,4.837],[24.276,4.862],[25.455,4.782],[26.723,4.581],[27.727,4.336],[28.702,4.022],[28.935,3.904],[29.13,3.731],[29.196,3.63],[31.078,2.945],[31.455,2.981],[31.711,2.927],[31.944,2.809],[32.138,2.635],[32.203,2.535],[36.547,0.954],[36.754,0.997],[36.993,0.984],[36.573,1.308],[36.293,1.644],[36.094,2.077],[36.034,2.5],[36.058,2.754],[36.151,3.071],[36.257,3.282],[36.452,3.55],[36.673,3.769],[36.995,4.007],[37.345,4.201],[37.723,4.364],[38.596,4.625],[39.786,4.813],[40.902,4.865],[42.085,4.811],[43.338,4.639],[44.642,4.336],[45.616,4.022],[45.849,3.904],[46.044,3.731],[46.11,3.63],[47.992,2.945],[48.37,2.981],[48.625,2.927],[48.858,2.809],[49.052,2.635],[49.117,2.535],[53.461,0.954],[53.669,0.997],[54.021,0.952],[62.06,3.878],[65.201,3.878],[65.201,2.278],[62.342,2.278],[54.567,-0.551],[54.501,-0.652],[54.307,-0.826],[53.74,-1.06],[53.076,-1.265],[52.094,-1.503],[51.161,-1.662],[50.239,-1.757],[49.625,-1.784],[48.778,-1.773],[48.01,-1.71],[47.281,-1.596],[46.62,-1.434],[46.18,-1.286],[45.671,-1.056],[45.288,-0.816],[44.98,-0.549],[44.714,-0.203],[44.577,0.089],[44.495,0.494],[44.501,0.753],[44.551,1.002],[44.751,1.434],[45.03,1.77],[45.45,2.094],[45.212,2.081],[45.004,2.124],[40.66,0.543],[40.595,0.444],[40.401,0.269],[40.168,0.151],[39.912,0.097],[39.535,0.133],[37.653,-0.551],[37.587,-0.652],[37.392,-0.826],[36.825,-1.06],[36.161,-1.265],[35.18,-1.503],[34.246,-1.662],[33.302,-1.758],[31.863,-1.773],[31.096,-1.71],[30.367,-1.596],[29.705,-1.434],[29.266,-1.286],[28.757,-1.056],[28.373,-0.816],[28.066,-0.549],[27.8,-0.203],[27.663,0.089],[27.58,0.494],[27.586,0.753],[27.636,1.002],[27.836,1.434],[28.116,1.77],[28.536,2.094],[28.297,2.081],[28.09,2.124],[23.746,0.543],[23.681,0.444],[23.486,0.269],[23.253,0.151],[22.998,0.097],[22.62,0.133],[20.738,-0.551],[20.672,-0.652],[20.478,-0.826],[19.934,-1.052],[18.59,-1.432],[17.944,-1.565],[16.998,-1.704],[16.112,-1.773],[15.508,-1.787],[14.702,-1.759],[13.931,-1.677],[13.224,-1.547],[12.585,-1.37],[12.017,-1.144],[11.624,-0.929],[11.301,-0.691],[11.011,-0.388],[10.78,0.007],[10.686,0.324],[10.663,0.578],[10.684,0.836],[10.749,1.086],[10.85,1.314],[10.98,1.518],[11.201,1.77],[11.621,2.094],[11.383,2.081],[11.175,2.124],[6.831,0.543],[6.766,0.444],[6.572,0.269],[6.339,0.151],[6.084,0.097],[5.706,0.133],[3.141,-0.8],[0.0,-0.8],[0.0,0.8],[2.859,0.8],[3.238,0.938],[2.835,1.226],[2.523,1.56],[2.351,1.848],[2.227,2.242],[2.208,2.584],[2.291,2.99],[2.496,3.387],[2.76,3.693],[3.002,3.894],[3.338,4.108],[4.094,4.437],[4.968,4.668],[5.981,4.815],[7.074,4.865],[8.256,4.811],[9.509,4.639],[10.79,4.343],[11.787,4.022],[12.02,3.904],[12.215,3.731],[12.281,3.63],[14.163,2.945],[14.541,2.981],[14.796,2.927],[15.029,2.809],[15.223,2.635],[15.288,2.535],[19.632,0.954]],
    holes: [[[13.057,0.586],[14.014,0.334],[14.831,0.237],[15.763,0.216],[16.791,0.286],[14.742,1.031],[13.825,0.828]],
      [[30.26,0.487],[30.929,0.334],[31.745,0.237],[32.678,0.216],[33.705,0.286],[31.656,1.031],[30.739,0.828],[29.971,0.586]],
      [[47.174,0.487],[47.843,0.334],[48.659,0.237],[49.592,0.216],[50.62,0.286],[48.571,1.031],[47.654,0.828],[46.886,0.586]],
      [[25.243,2.793],[24.221,2.862],[23.288,2.841],[22.289,2.71],[21.514,2.493],[22.282,2.251],[23.199,2.047]],
      [[8.329,2.793],[7.306,2.862],[6.373,2.841],[5.375,2.71],[4.6,2.493],[5.368,2.251],[6.285,2.047]],
      [[42.162,2.793],[40.893,2.865],[39.986,2.823],[39.204,2.71],[38.429,2.493],[39.197,2.251],[40.113,2.047]]],
    inlet: [[0,-0.8],[0,0.8]], outlet: [[65.201,2.278],[65.201,3.878]] };
  FS.teslaValve = function (o) {
    o = Object.assign({ U: 0.14, gap: 12 }, o || {});   // U: peak of the parabolic inflow, the same in all three channels (m/s)
    const G = o.geom || TESLA;
    // upright, to fill a phone: the outline is turned 90° (x, y) -> (-y, x). Left to right: a straight pipe of the
    // same width and length (reference), the valve forward (flow upward) and the valve in reverse (flow downward)
    const sk = base("water"), xe = Math.max(...G.outer.map((p) => p[0])), ends = {};
    const k = (p) => [-p[1] * mm, p[0] * mm];
    const yi = (G.inlet[0][1] + G.inlet[1][1]) / 2, w = G.inlet[1][1] - G.inlet[0][1], yo = (G.outlet[0][1] + G.outlet[1][1]) / 2;
    const add = (P, tag) => {         // curved walls as splines (the outline is split at its sharp corners)
      for (const e of FS.smoothPath(sk, P.map(k), { closed: true, tol: 0.02 * mm })) {
        if (e.kind !== "line") continue; const a = e.p0[1] / mm, b = e.p1[1] / mm;     // k() turns (x, y) into (-y, x)
        if (Math.abs(a) < 1e-9 && Math.abs(b) < 1e-9) ends[tag + "0"] = e;
        if (Math.abs(a - xe) < 1e-9 && Math.abs(b - xe) < 1e-9) ends[tag + "1"] = e;
      }
    };
    const dP = 2 * o.gap, dF = o.gap;
    add([[0, yi - w / 2 + dP], [xe, yi - w / 2 + dP], [xe, yi + w / 2 + dP], [0, yi + w / 2 + dP]], "p");
    for (const [dy, tag] of [[dF, "f"], [0, "r"]]) { add(G.outer.map((p) => [p[0], p[1] + dy]), tag); for (const H of G.holes) FS.smoothPath(sk, H.map((p) => k([p[0], p[1] + dy])), { closed: true, tol: 0.02 * mm }); }
    // the same inflow everywhere, outlets at 0 Pa: the inlet pressure is each channel's pressure drop
    inlet(ends.p0, o.U); pres(ends.p1); inlet(ends.f0, o.U); pres(ends.f1); inlet(ends.r1, o.U); pres(ends.r0);
    const part = { mode: "part" };
    phys(sk, { solveHeat: false, g: 0, h: 0.25 * mm, Tref: 293.15, showField: "p", display: { overlay: "particles", range: { speed: part, p: part, u: part, v: part, vort: part, diss: part },
      partCmap: { p: [{ at: k([1, yi + dP]), cmap: "ice" }, { at: k([1, yi + dF]), cmap: "ice" }, { at: k([1, yi]), cmap: "inferno" }] } } });
    // labels at the inlets: pressure drop (inlet minus outlet, averaged across the channel) and its ratio to the pipe's
    const cut = (x, y, dy) => [k([x, y - w / 2 + dy]), k([x, y + w / 2 + dy])];
    const lp = { p: k([1, yi + dP]), text: "Pipe ↑", dp: { inlet: cut(1, yi, dP), outlet: cut(xe - 1, yi, dP) } };
    sk.labels = [lp,
      { p: k([1, yi + dF]), text: "Forward ↑", dp: { inlet: cut(1, yi, dF), outlet: cut(xe - 1, yo, dF), ref: 0 } },
      { p: k([xe - 1, yo]), text: "Reverse ↓", dp: { inlet: cut(xe - 1, yo, 0), outlet: cut(1, yi, 0), ref: 0 } }];
    return sk;
  };

  /* 2. Venturi meter (Giovanni Venturi, 1797; Clemens Herschel, 1887): the flow speeds up in a throat; the
     pressure drop between the inlet and the throat measures the flow rate (Bernoulli). */
  FS.venturi = function () {
    const sk = base("water"), k = S(mm), H = 10, h = 5, a1 = 10.5 * Math.PI / 180, a2 = 7 * Math.PI / 180;
    const x1 = 40, x2 = x1 + (H - h) / Math.tan(a1), x3 = x2 + 10, x4 = x3 + (H - h) / Math.tan(a2), x5 = x4 + 60;
    const T = [[0, H], [x1, H], [x2, h], [x3, h], [x4, H], [x5, H]];
    path(sk, T.map(k)); path(sk, T.map((p) => [p[0], -p[1]]).map(k));
    inlet(sk.add(new FS.Line(k([0, -H]), k([0, H]))), 0.5); pres(sk.add(new FS.Line(k([x5, -H]), k([x5, H]))));
    phys(sk, { solveHeat: false, h: 2.4 * mm, Tref: 293.15, showField: "p" });
    sk.mesh.zones.push({ type: "rect", a: k([x1 - 5, -H]), b: k([x4 + 10, H]), h: 1.2 * mm });
    return sk;
  };

  /* 3. Orifice plate flow meter: a thin plate with a hole (β = d/D = 0.5). The jet contracts (vena contracta)
     after the plate; the pressure difference across it measures the flow, part of it is lost for good. */
  FS.orifice = function () {
    const sk = base("water"), k = S(mm), H = 10, r = 5, x0 = 40, t = 2, L = 160;
    const T = [[0, H], [x0, H], [x0, r], [x0 + t, r], [x0 + t, H], [L, H]];
    path(sk, T.map(k)); path(sk, T.map((p) => [p[0], -p[1]]).map(k));
    inlet(sk.add(new FS.Line(k([0, -H]), k([0, H]))), 0.5); pres(sk.add(new FS.Line(k([L, -H]), k([L, H]))));
    phys(sk, { solveHeat: false, h: 2.4 * mm, Tref: 293.15, showField: "speed", display: { overlay: "lines" } });
    sk.mesh.zones.push({ type: "rect", a: k([x0 - 3, -H]), b: k([x0 + 40, H]), h: 0.9 * mm });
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
    phys(sk, { solveHeat: false, h: 0.33 * mm, Tref: 293.15, showField: "vort", display: { overlay: "none" },
      transient: { on: true, mode: "coupled", dt: 0.0006, tEnd: 0.24, every: 4 } });
    sk.mesh.zones.push({ type: "rect", a: k([-1, -2]), b: k([11, 2]), h: 0.2 * mm });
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
  /* both directions side by side with the same flow rate: forward (left: in at the tangential port, out at the
     centre) and reverse (right: in at the centre, out at the port). Labels give each pressure drop; each diode
     has its own pressure scale, hot colours for the lossy forward direction and cool ones for reverse */
  FS.vortexDiodePair = function () {
    const sk = base("water"), R = 20 * mm, wp = 4 * mm, Lp = 30 * mm, rc = 2.5 * mm, dx = 62 * mm, U = 0.3;
    const x1 = Math.sqrt(R * R - (R - wp) * (R - wp)), a1 = Math.atan2(R - wp, x1), ports = [], cs = [];
    for (const ox of [0, dx]) {
      sk.add(new FS.Line([ox, R], [ox + Lp, R])); ports.push(sk.add(new FS.Line([ox + Lp, R], [ox + Lp, R - wp]))); sk.add(new FS.Line([ox + Lp, R - wp], [ox + x1, R - wp]));
      sk.add(new FS.Arc([ox, 0], R, a1, -(a1 + 1.5 * Math.PI)));
      const c = sk.add(new FS.Circle([ox, 0], rc)); c.h = 0.64 * mm; cs.push(c);
    }
    inlet(ports[0], U, 1); pres(cs[0]);
    inlet(cs[1], U * (2 / 3) * wp / (2 * Math.PI * rc), 0); pres(ports[1]);
    const part = { mode: "part" };
    phys(sk, { solveHeat: false, h: 1.92 * mm, turb: "sa", Tref: 293.15, showField: "p", display: { overlay: "particles", range: { p: part },
      partCmap: { p: [{ at: [Lp - 1 * mm, R - wp / 2], cmap: "inferno" }, { at: [dx + Lp - 1 * mm, R - wp / 2], cmap: "ice" }] } } });
    const port = (ox) => [[ox + Lp - 0.5 * mm, R - wp], [ox + Lp - 0.5 * mm, R]], ctr = (ox) => [[ox + rc + 0.1 * mm, 0], [ox + rc + 0.6 * mm, 0]];
    sk.labels = [{ p: [0, R + 2 * mm], text: "Forward: in at the port", dp: { inlet: port(0), outlet: ctr(0), ref: 1, refName: "reverse" } },
      { p: [dx, R + 2 * mm], text: "Reverse: in at the centre", dp: { inlet: ctr(dx), outlet: port(dx) } }];
    return sk;
  };

  /* 6. Labyrinth seal (turbines, compressors, pumps): a row of teeth over a shaft. Each tooth throttles the
     leak and each cavity wastes the jet's energy in a vortex, so far less fluid leaks than through a plain gap
     of the same clearance (at high enough Reynolds number; in slow creeping flow the cavities only widen the path). Air, 0.3 mm clearance, 3 kPa across the seal. */
  FS.labyrinth = function (plain, dp, sk0, dy) {
    const sk = sk0 || base("air"), k = S(mm), c = 0.3, D = 3, tw = 0.2, p = 3, n = 5, Lt = (n - 1) * p + tw, o = dy || 0;
    const top = [[0, c]];
    if (!plain) for (let i = 0; i < n; i++) { const x = i * p; if (i) top.push([x, c + D], [x, c]); top.push([x + tw, c]); if (i < n - 1) top.push([x + tw, c + D]); }
    else top.push([Lt, c]);
    path(sk, top.map((q) => k([q[0], q[1] + o]))); sk.add(new FS.Line(k([0, o]), k([Lt, o])));
    pres(sk.add(new FS.Line(k([0, o]), k([0, c + o]))), dp || 1000); pres(sk.add(new FS.Line(k([Lt, o]), k([Lt, c + o]))), 0);
    if (!sk0) phys(sk, { solveHeat: false, h: 0.12 * mm, Tref: 293.15, showField: "speed", display: { overlay: "lines" } });
    return sk;
  };
  /* the labyrinth above a plain gap of the same clearance and length, the same pressure across both: the labels
     give each leak's mean speed through the clearance, so the two leaks compare directly */
  FS.labyrinthPair = function (dp) {
    const sk = base("air"), k = S(mm), c = 0.3, Lt = 12.2, dy = -2;
    dp = dp || 3000; FS.labyrinth(false, dp, sk, 0); FS.labyrinth(true, dp, sk, dy);
    phys(sk, { solveHeat: false, h: 0.12 * mm, Tref: 293.15, showField: "speed", display: { overlay: "particles" } });
    sk.labels = [{ p: k([Lt - 0.3, c / 2]), text: "Labyrinth leak", meanU: [k([Lt - 0.05, 0]), k([Lt - 0.05, c])] },
      { p: k([Lt - 0.3, dy + c / 2]), text: "Plain gap leak", meanU: [k([Lt - 0.05, dy]), k([Lt - 0.05, dy + c])] }];
    return sk;
  };

  /* 7. Hot/cold T-junction mixer (domestic hot water, process lines): 60 °C water enters from a side branch
     into a 15 °C stream; the outlet temperature approaches the energy-balance mix as the streams blend. */
  FS.tMixer = function () {
    const sk = base("water"), k = S(mm), W = 4, b0 = 10, b1 = 12, L = 70, Lb = 10;
    const P = [[0, 0], [b0, 0], [b0, -Lb], [b1, -Lb], [b1, 0], [L, 0], [L, W], [0, W]];
    loop(sk, P.map(k));
    const cold = edge(sk, k([0, W]), k([0, 0])), hot = edge(sk, k([b0, -Lb]), k([b1, -Lb])), out = edge(sk, k([L, 0]), k([L, W]));
    inlet(cold, 0.5); temp(cold, 15 + C); inlet(hot, 1); temp(hot, 60 + C); pres(out);
    phys(sk, { solveHeat: true, h: 0.72 * mm, Tref: 30 + C, showField: "T", display: { overlay: "lines" } });
    // fine elements where the hot and cold streams first meet: the thin mixing layer there is resolved, so the
    // temperature stays between 15 and 60 °C
    sk.mesh = Object.assign(sk.mesh || {}, { zones: [{ type: "rect", a: k([b0 - 0.5, -1]), b: k([b1 + 5, W]), h: 0.27 * mm, blend: 0.3 }] });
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
    inlet(hin, 1); temp(hin, 70 + C); pres(hout); inlet(cin, 1); temp(cin, 20 + C); pres(cout);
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
    inlet(jet, 1); pres(s1); pres(s2); pres(out);
    phys(sk, { solveHeat: false, h: 0.9 * mm, Tref: 293.15, showField: "speed", display: { overlay: "lines" } });
    sk.mesh.zones.push({ type: "rect", a: k([0, -2]), b: k([40, 2]), h: 0.3 * mm });
    return sk;
  };

  /* 10. Hydrodynamic journal bearing (crankshafts, turbines): the spinning shaft drags oil into the narrowing
     side of an off-centre gap; the oil pressure that builds there carries the load with no metal contact.
     Shaft 19.6 mm, clearance 0.2 mm, eccentricity 0.6, 3000 rpm, engine oil at 27 °C. */
  FS.journalBearing = function () {
    const sk = base("oil"), R = 10 * mm, c = 0.2 * mm, eps = 0.6;
    const out = sk.add(new FS.Circle([0, 0], R)), sh = sk.add(new FS.Circle([0, -eps * c], R - c));
    out.h = 0.05 * mm; sh.h = 0.05 * mm;
    sh.bc.flow = "rotating"; sh.bc.flowVal = [6000 * 2 * Math.PI / 60, 0, 0];
    phys(sk, { solveHeat: false, g: 0, h: 0.06 * mm, Tref: 300, showField: "p" });
    // the film is 0.08 to 0.32 mm thick on a 20 mm shaft, too thin to see whole: labels at the pressure peak and
    // trough (full Sommerfeld: cos θ = -3ε/(2+ε²) from the widest gap, in the direction of rotation) give the values
    const th = Math.acos(-3 * eps / (2 + eps * eps)), at = (t) => { const a = Math.PI / 2 + t, h = c * (1 + eps * Math.cos(t)); return [(R - h / 2) * Math.cos(a), (R - h / 2) * Math.sin(a)]; };
    const Rs = R - c, W = 12 * Math.PI * 0.486 * (Rs * 6000 * 2 * Math.PI / 60) * Rs * Rs * eps / (c * c * (2 + eps * eps) * Math.sqrt(1 - eps * eps));
    sk.labels = [{ p: at(th), text: "Peak (oil dragged into the narrowing gap)", value: true }, { p: at(2 * Math.PI - th), text: "Trough (widening gap)", value: true },
      { p: [0, R * 0.25], text: `Load carried ≈ ${(W / 1000).toFixed(1)} kN per metre of length (lubrication theory)` }];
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
    inlet(sup, 3); inlet(ctop, 0.4); pres(cbot); pres(otop); pres(obot);
    // h 0.3 mm: 2 elements across the 0.6 mm jet-to-wall gap, which the wall attachment needs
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
    const lt = [Math.sin(al), Math.cos(al)], tn = (k) => { const t = new Array(k).fill(null); return t; };
    const tu = tn(N + 1); tu[0] = lt; const tl = tn(N + 1); tl[N] = lt;            // smooth through the leading edge
    const foil = [sk.add(new FS.Spline(rot.slice(0, N + 1), { tans: tu })), sk.add(new FS.Spline(rot.slice(N).concat([rot[0]]), { tans: tl }))];
    for (const e of foil) e.h = 0.25 * mm;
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
    cyl.bc.flow = "rotating"; cyl.bc.flowVal = [-450, 0, 0];               // clockwise: the gap side moves +x
    pres(l); pres(rr); void [b, t];
    // the net flow is about 2 % of the cylinder's surface speed: shown as x-velocity on a ±10 mm/s scale (the fast
    // ring round the cylinder saturates; the steady drift to the right everywhere else is the pumping), with
    // particles drifting downstream and the net mean speed across the outlet
    phys(sk, { solveHeat: false, h: 0.08 * mm, Tref: 293.15, showField: "u", display: { overlay: "particles", range: { u: { mode: "custom", lo: -0.01, hi: 0.01 } } } });
    sk.labels = [{ p: k([L - 1.5, H * 0.75]), text: "Net pumped flow →", meanU: [k([L - 0.5, 0]), k([L - 0.5, H])] }];
    return sk;
  };

  /* 14. Rayleigh step bearing (Lord Rayleigh, 1918: the best possible slider bearing shape): a moving runner
     drags oil from a wide gap into a narrow one; the oil piles up at the step and the pressure carries the load. */
  FS.stepBearing = function () {
    const sk = base("oil"), k = S(mm), L1 = 8, L2 = 8, h1 = 0.4, h2 = 0.2;
    const run = sk.add(new FS.Line([0, 0], k([L1 + L2, 0]))); run.bc.flow = "moving"; run.bc.flowVal = [10, 0];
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
      const c = sk.add(new FS.Circle(k([x0 + j * SL, y]), D / 2 * mm)); c.h = 0.6 * mm; temp(c, 80 + C);
    }
    inlet(l, 0.5, 0); temp(l, 20 + C); pres(r); b.bc.flow = "slip"; t.bc.flow = "slip";
    phys(sk, { solveHeat: true, h: 2.4 * mm, Tref: 40 + C, showField: "T", display: { overlay: "lines" } });
    return sk;
  };

  /* 16. Wide-angle diffuser (pump outlets, wind tunnels): slowing a flow down recovers pressure, but if the
     walls open too quickly the flow separates from one wall (stall) and the recovery is lost. A 15° half
     angle stalls, in laminar and in turbulent flow; the jet hugs one side. */
  FS.diffuser = function () {
    const sk = base("water"), k = S(mm), h = 5, Ld = 40, Hu = h + Ld * Math.tan(15.5 * Math.PI / 180), Hl = h + Ld * Math.tan(14.5 * Math.PI / 180);
    const H = (Hu + Hl) / 2;                                              // walls at 15.5° and 14.5°: a real diffuser is never perfectly symmetric
    path(sk, [[0, h], [30, h], [30 + Ld, Hu], [190, Hu]].map(k)); path(sk, [[0, -h], [30, -h], [30 + Ld, -Hl], [190, -Hl]].map(k));
    inlet(sk.add(new FS.Line(k([0, -h]), k([0, h]))), 1); pres(sk.add(new FS.Line(k([190, -Hl]), k([190, Hu]))));
    phys(sk, { solveHeat: false, h: 2.4 * mm, Tref: 293.15, showField: "speed", display: { overlay: "lines" } });
    sk.mesh.zones.push({ type: "rect", a: k([25, -H]), b: k([110, H]), h: 1.4 * mm });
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

  /* 19. Pitot-static tube (aircraft airspeed, wind tunnels; Henri Pitot, 1732), here in air at 30 m/s: the nose port feels the
     stagnation pressure, the side port the static pressure; their difference ½ρU² gives the speed. */
  FS.pitot = function () {
    const sk = base("air"), k = S(mm), d = 3;
    const [b, r, t, l] = FS.rectangle(sk, 0, -60 * mm, 120 * mm, 60 * mm);     // wide enough that the walls do not speed up the flow past the probe
    const body = FS.slotShape(sk, k([30 + 30, 0]), 60 * mm, d * mm, 0); for (const e of body) e.h = 0.26 * mm;
    inlet(l, 30, 0); pres(r); b.bc.flow = "slip"; t.bc.flow = "slip";
    phys(sk, { solveHeat: false, h: 8 * mm, Tref: 293.15, showField: "p", display: { overlay: "lines" } });
    sk.mesh.zones.push({ type: "rect", a: k([25, -5]), b: k([95, 5]), h: 1.3 * mm });
    sk.labels = [{ p: k([28.5 - 0.02, 0]), text: "Nose port: stagnation p₀", value: true }, { p: k([54, 1.5 + 0.02]), text: "Static port (8 d back)", value: true }];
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
    // the 2 mm channel needs a few elements across it (heat is carried much faster than it conducts in water):
    // with fewer, the temperature dips below the 25 °C inlet. Finer still where the insulated inlet pipe meets the
    // hot copper (the wall temperature jumps there)
    sk.mesh = Object.assign(sk.mesh || {}, { zones: [{ type: "poly", pts: L.concat(R.slice().reverse()).map(k), h: 0.5 * mm, blend: 0.4 }, { type: "rect", a: k([-2, 1.5]), b: k([1.5, 4.5]), h: 0.15 * mm, blend: 0.3 }] });
    for (const e of L.concat(R)) void e;
    sk.entities.forEach((e) => { if (e.kind === "line" && !(e.p0[0] === 0 || e.p0[0] === W * mm || e.p0[1] === 0 || e.p0[1] === Hh * mm)) e.h = 0.35 * mm; });
    return sk;
  };

  const M = (name, about, make) => ({ name, about, make, cat: "Engineering mechanisms" });
  FS.MECHANISMS = [
    M("Tesla valve: forward vs reverse (no moving parts)", "A straight pipe, a six-stage Tesla valve forward and the same valve in reverse, all the same width and length with the same inflow (1.6 mm water channels, Re 150). All three share one pressure scale: the reverse valve shows deep red. Forward, the stream follows the zig-zag and passes the loops: about the pressure drop of the plain pipe. Reverse, the stream runs straight into every loop, is turned round and shot back against the oncoming flow: about 4× the pipe\u2019s pressure drop for the same flow. Labels: Δp and Δp / Δp_pipe.", () => FS.teslaValve()),
    M("Venturi flow meter", "Water at 0.33 m/s mean (Re ≈ 13 000, turbulent: Spalart–Allmaras) through a 2:1 planar Venturi (21° in, 14° out). The throat pressure drop measures the flow; most of it is recovered downstream.", () => FS.venturi()),
    M("Orifice plate flow meter", "Water at 0.33 m/s mean (turbulent) through a sharp-edged plate with β = 0.5: jet contraction, recirculation behind the plate and a permanent pressure loss.", () => FS.orifice()),
    M("Fluidic oscillator (sweeping jet, transient)", "A 1 mm water jet with two feedback loops switches from wall to wall by itself (Coandă effect). Shown as swirl; press Play.", () => FS.fluidicOscillator()),
    M("Vortex diode", "Water entering tangentially at 0.3 m/s (turbulent) spins up into a vortex before it can reach the centre port: high resistance. Left: forward; right: reverse, with the same flow rate. Reverse flows freely.", () => FS.vortexDiodePair()),
    M("Labyrinth seal vs plain gap", "Air under 3 kPa through five teeth with 0.3 mm clearance (top) and a plain gap of the same clearance (bottom). At this speed (about 50 m/s, Re ≈ 2000) the cavities destroy each jet's energy, so the labyrinth leaks about 30 % less.", () => FS.labyrinthPair()),
    M("Hot/cold T-junction mixer", "60 °C water from a side branch (0.67 m/s) mixes into a 15 °C stream (0.33 m/s), turbulent; the outlet approaches the energy-balance mix.", () => FS.tMixer()),
    M("Counter-flow heat exchanger", "70 °C water above, 20 °C water below, 0.67 m/s mean each (turbulent), flowing opposite ways on each side of a 1 mm steel wall (conjugate heat transfer).", () => FS.counterflowHX()),
    M("Jet pump (ejector)", "A 1 mm water jet at 1 m/s (Re 1000) entrains the surrounding water and pumps it through a mixing tube with no moving parts.", () => FS.jetPump()),
    M("Journal bearing (oil film)", "Shaft at 6000 rpm in engine oil, 0.2 mm clearance, eccentricity 0.6: the pressure in the converging film carries the load.", () => FS.journalBearing()),
    M("Bistable fluidic amplifier (flip-flop)", "The 3 m/s power jet clings to one wall; a small control flow from the upper port sends it to the lower outlet.", () => FS.fluidicAmplifier()),
    M("Wing section at Re 1000 (NACA 0012)", "A 20 mm wing at 8° in air at 0.75 m/s, the scale of insects and micro-drones: pressure field, lift and drag.", () => FS.airfoil()),
    M("Viscous micropump", "A cylinder spinning near one wall of a 1 mm water channel pumps fluid with no valves: x-velocity on a ±10 mm/s scale shows the slow net drift (about 2 % of the surface speed).", () => FS.microPump()),
    M("Rayleigh step bearing", "A runner moving at 10 m/s drags oil into a stepped gap (0.4 → 0.2 mm); the pressure peak at the step carries the load.", () => FS.stepBearing()),
    M("Staggered tube bank (cross-flow)", "20 °C air at 0.5 m/s across four staggered rows of 80 °C tubes (4 mm): wakes, mixing and heat transfer.", () => FS.tubeBank()),
    M("Wide-angle diffuser (stall)", "Water at 0.67 m/s mean (turbulent) slows down in a 15° half-angle diffuser; the flow separates from one wall and the pressure recovery falls short of ideal.", () => FS.diffuser()),
    M("Thermosiphon loop", "A closed water loop heated low on the left (3 kW/m²) and cooled high on the right circulates by buoyancy alone.", () => FS.thermosiphon()),
    M("Solar chimney", "Sun on one wall (60 W/m²) of a 25 mm × 200 mm air channel drives a ventilating draught.", () => FS.solarChimney()),
    M("Pitot-static tube", "A 3 mm probe in air at 30 m/s (Re 6000, turbulent): stagnation pressure at the nose, static pressure along the side.", () => FS.pitot()),
    M("Micro-channel cold plate", "Water at 25 °C, 33 mm/s mean, through a serpentine channel in a copper plate carrying 30 W (plan view).", () => FS.coldPlate()),
  ];
})(FS);
