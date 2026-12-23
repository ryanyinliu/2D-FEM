/* Copyright (c) 2026 Ryan Liu. All rights reserved. Multiphysics Studio Student - proprietary; see LICENSE.md.
   Copying, redistributing or reselling this file or the app is prohibited without written permission. */
/* examples.js - ready-made cases */
var FS = (typeof FS !== "undefined") ? FS : {};
(function (FS) {
  "use strict";
  /* Showcase: forced-air cooling of a finned heat sink in a duct.
     Air (Pr = 0.71), Re = U_mean H / nu = 100 (laminar), parabolic inflow U_max = 1.5.
     Five rounded fins (height 0.3 H) on a base plate held at T = 1 (isothermal aluminium approximation,
     fin efficiency ~ 1), an upstream cylindrical power resistor at T = 0.5 (Re_D = 20,
     steady wake), cold inflow T = 0.  The duct (4.8 H) extends > 1 H past the reattachment
     of the separated flow behind the sink, so the outlet sees no backflow.  Mesh-converged: heat-sink heat flow and cylinder drag
     agree with a 105k-unknown reference to 0.02 % and 0.2 % (tests/validate.js). */
  FS.heatSink = function () {
    // built along a horizontal duct (x streamwise), then mirrored about y = x so the duct stands
    // upright and fills a phone screen: flow goes up, the fins sit on the left wall.
    const P = (p) => [p[1], p[0]];
    const sk = new FS.Sketch(), L = (a, b) => sk.add(new FS.Line(P(a), P(b)));
    const A = (c, r, a0, sw) => sk.add(new FS.Arc(P(c), r, Math.PI / 2 - a0, -sw));
    const hot = (e, T, h) => { e.bc.heat = "temperature"; e.bc.heatVal = [T, 0]; e.h = h; return e; };
    const sink = [], hf = 0.022, w = 0.06, top = 0.30, Ld = 4.8;
    L([0, 0], [1.6, 0]);
    sink.push(L([1.6, 0], [1.6, 0.08]));
    let x = 1.6;
    for (let i = 0; i < 5; i++) {
      const xl = 1.65 + 0.2 * i;
      sink.push(L([x, 0.08], [xl, 0.08]), L([xl, 0.08], [xl, top]), A([xl + w / 2, top], w / 2, Math.PI, -Math.PI), L([xl + w, top], [xl + w, 0.08]));
      x = xl + w;
    }
    sink.push(L([x, 0.08], [2.6, 0.08]), L([2.6, 0.08], [2.6, 0]));
    L([2.6, 0], [Ld, 0]);
    L([Ld, 0], [Ld, 1]).bc.flow = "outlet";
    L([Ld, 1], [0, 1]);
    const inl = L([0, 1], [0, 0]); inl.bc.flow = "inlet"; inl.bc.flowVal = [1.5, 1]; hot(inl, 0, null);
    const cyl = hot(sk.add(new FS.Circle(P([0.8, 0.45]), 0.1)), 0.5, 0.033);
    for (const e of sink) hot(e, 1, hf);
    Object.assign(sk.physics, { nu: 0.01, kappa: 0.01 / 0.71, beta: 0, solveFlow: true, solveHeat: true, h: 0.08, showField: "T" });
    return { sk, sink, cyl };
  };

  /* Showcase: electronics-cooling duct.  Cold air (T = 0) enters a horizontal channel, passes a
     rounded chip package (T = 0.8), turns through a 90-degree bend (inner/outer radii 0.5/1.5 H),
     flows past two capacitors (T = 0.6) and over a 5-fin heat sink (T = 1) on the riser wall, and
     leaves at the top.  Air, Pr = 0.71, Re = U_mean H / nu = 100, laminar and steady.  The flow
     separated behind the sink reattaches at y = 4.40, 1.2 H before the outlet (no backflow).
     Validated in tests/validate.js against a 3x finer reference solution. */
  FS.coolingDuct = function () {
    const sk = new FS.Sketch(), L = (a, b) => sk.add(new FS.Line(a, b)), A = (c, r, a0, sw) => sk.add(new FS.Arc(c, r, a0, sw));
    const hot = (e, T, h) => { e.bc.heat = "temperature"; e.bc.heatVal = [T, 0]; if (h) e.h = h; return e; };
    const hf = 0.025, chip = [], sink = [], Ytop = 5.6;
    L([-1, 0], [0, 0]);
    chip.push(L([0, 0], [0, 0.09]), A([0.05, 0.09], 0.05, Math.PI, -Math.PI / 2), L([0.05, 0.14], [0.45, 0.14]),
      A([0.45, 0.09], 0.05, Math.PI / 2, -Math.PI / 2), L([0.5, 0.09], [0.5, 0]));
    L([0.5, 0], [1, 0]);
    A([1, 1.5], 1.5, -Math.PI / 2, Math.PI / 2);                       // outer wall of the bend
    const y0 = 2.4, nf = 5, pitch = 0.2, w = 0.06, tip = 2.42 - 0.2;
    L([2.5, 1.5], [2.5, y0]);
    sink.push(L([2.5, y0], [2.42, y0]));
    let y = y0;
    for (let i = 0; i < nf; i++) {
      const yb = y0 + 0.05 + pitch * i;
      sink.push(L([2.42, y], [2.42, yb]), L([2.42, yb], [tip, yb]), A([tip, yb + w / 2], w / 2, -Math.PI / 2, -Math.PI), L([tip, yb + w], [2.42, yb + w]));
      y = yb + w;
    }
    const yt = y0 + 0.05 + pitch * nf;
    sink.push(L([2.42, y], [2.42, yt]), L([2.42, yt], [2.5, yt]));
    L([2.5, yt], [2.5, Ytop]);
    L([2.5, Ytop], [1.5, Ytop]).bc.flow = "outlet";
    L([1.5, Ytop], [1.5, 1.5]);
    A([1, 1.5], 0.5, 0, -Math.PI / 2);                                 // inner wall of the bend
    L([1, 1], [-1, 1]);
    const inl = L([-1, 1], [-1, 0]); inl.bc.flow = "inlet"; inl.bc.flowVal = [1.5, 1]; hot(inl, 0);
    const caps = [hot(sk.add(new FS.Circle([1.75, 1.95], 0.09)), 0.6, hf * 1.5), hot(sk.add(new FS.Circle([2.05, 2.25], 0.09)), 0.6, hf * 1.5)];
    for (const e of chip) hot(e, 0.8, hf);
    for (const e of sink) hot(e, 1, hf);
    Object.assign(sk.physics, { nu: 0.01, kappa: 0.01 / 0.71, beta: 0, solveFlow: true, solveHeat: true, h: 0.1, showField: "T" });
    return { sk, chip, sink, caps };
  };

  /* Heat sink in a fan duct, seen from above (SI units, conjugate heat transfer). A 12 mm slice of a plate-fin
     heat sink: four aluminium fins (1 mm thick, 3 mm pitch, 40 mm long) between symmetry planes, at the end of a
     60 mm duct; the air leaves the fins straight into the room (0 Pa), as in a tower CPU cooler or a power-supply
     heat sink. A fan blows 20 °C air at 3 m/s, a typical PC-fan speed. In the 2 mm gaps the air (4.5 m/s) is laminar,
     Re = u D_h / nu ≈ 1200 with D_h = 4 mm, so the model is solved laminar, as heat-sink makers do. The fin noses
     are rounded as on extruded heat sinks; square noses shed eddies above about 3 m/s and have no steady state. The power module under the fins (out of the plane) feeds each fin
     evenly: 20 W for a 40 mm tall heat sink, 500 W per metre of fin height, as heat generated inside the fins.
     Checks: Shah & London's developing-flow friction between the fins and Stephan's mean Nusselt number. */
  FS.chipCooling = function () {
    const sk = FS.newSketch({ system: "mm", over: {} }), L = (a, b) => sk.add(new FS.Line(a, b)), m = (id) => FS.matCopy(FS.matById(id));
    const Ld = 0.1, W = 0.012, x0 = 0.06, x1 = 0.10, Ta = 293.15;
    const bot = L([0, 0], [Ld, 0]), outlet = L([Ld, 0], [Ld, W]), top = L([Ld, W], [0, W]), inlet = L([0, W], [0, 0]);
    inlet.bc.flow = "inlet"; inlet.bc.flowVal = [3, 0]; inlet.bc.heat = "temperature"; inlet.bc.heatVal = [Ta, 0];
    outlet.bc.flow = "pressure"; outlet.bc.flowVal = [0];             // open outflow: heat leaves with the air
    bot.bc.flow = "slip"; top.bc.flow = "slip";                         // symmetry planes of the slice
    const fins = [1, 4, 7, 10].map((y) => y * 0.001);     // (they end on the outlet: no wake, no shedding behind the ends)
    for (const y of fins) { L([x0, y], [x1, y]); L([x0, y + 0.001], [x1, y + 0.001]); sk.add(new FS.Arc([x0, y + 0.0005], 0.0005, Math.PI / 2, Math.PI)).h = 0.0001; }   // rounded noses, as extruded
    sk.regions.push({ seed: [0.02, 0.006], mat: m("air"), q: 0, Tb: Ta });
    fins.forEach((y, i) => sk.regions.push({ seed: [0.08, y + 0.0005], mat: m("al"), q: 500 / 4 / (0.04 * 0.001), label: i ? undefined : "Fin, 125 W/m each" }));
    Object.assign(sk.physics, { h: 0.002, Tref: 303.15, g: 0, turb: "laminar", showField: "T", transient: { on: true, mode: "thermal", dt: 0.5, tEnd: 60, every: 4, T0: Ta } });
    sk.mesh.zones.push({ type: "rect", a: [x0 - 0.003, 0], b: [x1, W], h: 0.0005 });   // 0.5 mm, and 0.1 mm on the noses: resolves the thin thermal layers (no undershoot below the inlet temperature)
    return sk;
  };

  /* Showcase: an upright, vented electronics enclosure (SI units, conjugate heat transfer).
     A fan plenum holds the bottom vent at +1 Pa (gauge); the top vent is open to the room
     (0 Pa), so the air flow rate is a result of the fan pressure, the chimney effect of the warm air and
     the losses through a dust filter (porous zone) and past the components. Air at 25 °C cools a CPU
     under a finned aluminium heat sink, two electrolytic capacitors and a power resistor on an FR-4
     board. A copper cold plate carries heat into a water channel driven by 2 Pa (15 °C supply).
     Real speeds: a 120 mm case fan blows 3-5 m/s at its face, but spread over the case cross-section
     the air moves at 0.3-1 m/s; here it reaches about 0.9 m/s past the parts (laminar, Re ≈ 3000
     on the 56 mm gap). The water runs at about 4 cm/s.
     The sheet-metal side wall facing the sun absorbs 300 W/m² (heat flux); the board's back and the
     water channel lose heat to the 25 °C room by natural convection. All values per metre of depth. */
  FS.enclosure = function () {
    const S = (p) => [p[1], p[0]];   // laid out along the flow (x), then stood upright: air rises
    const sk = FS.newSketch({ system: "mm", over: {} }), L = (a, b) => sk.add(new FS.Line(S(a), S(b))), m = (id) => FS.matCopy(FS.matById(id));
    const H = 0.2, y0 = 0.002, yt = 0.058, yc = 0.061, yw = 0.069, xw = 0.06, Tr = 298.15;
    // outline: board, air gap, cold plate and water channel
    const back = L([0, 0], [H, 0]), bTop = L([H, 0], [H, y0]), vTop = L([H, y0], [H, yt]);
    const cpTop = L([H, yt], [H, yc]), wOut = L([H, yc], [H, yw]), wWall = L([H, yw], [xw, yw]), wIn = L([xw, yw], [xw, yc]), cpBot = L([xw, yc], [xw, yt]);
    const sun = L([xw, yt], [0, yt]), vBot = L([0, yt], [0, y0]), bBot = L([0, y0], [0, 0]);
    L([0, y0], [H, y0]); L([xw, yt], [H, yt]); L([xw, yc], [H, yc]);          // board face, cold plate faces
    L([0.008, y0], [0.008, yt]); L([0.014, y0], [0.014, yt]);                 // dust filter
    // CPU, heat sink (base + 4 fins), capacitors, power resistor
    FS.polylineShape(sk, [[0.09, y0], [0.11, y0], [0.11, 0.004], [0.09, 0.004]].map(S));
    const P = [[0.085, 0.004], [0.115, 0.004], [0.115, 0.007]];
    for (let i = 3; i >= 0; i--) { const x0 = 0.0858 + 0.0076 * i, x1 = x0 + 0.002; P.push([x1, 0.007], [x1, 0.022], [x0, 0.022], [x0, 0.007]); }
    P.push([0.085, 0.007]); FS.polylineShape(sk, P.map(S));
    sk.add(new FS.Circle(S([0.142, 0.0125]), 0.0055)); sk.add(new FS.Circle(S([0.165, 0.03]), 0.0045));
    FS.polylineShape(sk, [[0.045, 0.004], [0.061, 0.004], [0.061, 0.010], [0.045, 0.010]].map(S));
    FS.polylineShape(sk, [[0.045, y0], [0.047, y0], [0.047, 0.004], [0.045, 0.004]].map(S));
    FS.polylineShape(sk, [[0.059, y0], [0.061, y0], [0.061, 0.004], [0.059, 0.004]].map(S));
    // boundary conditions
    vBot.bc.flow = "pressure"; vBot.bc.flowVal = [1]; vBot.bc.heat = "temperature"; vBot.bc.heatVal = [Tr, 0];
    vTop.bc.flow = "pressure"; vTop.bc.flowVal = [0];                 // open outflow: heat leaves with the air (no conduction)
    wIn.bc.flow = "pressure"; wIn.bc.flowVal = [2]; wIn.bc.heat = "temperature"; wIn.bc.heatVal = [288.15, 0];
    wOut.bc.flow = "pressure"; wOut.bc.flowVal = [0];
    sun.bc.heat = "flux"; sun.bc.heatVal = [300, 0];
    back.bc.heat = "convection"; back.bc.heatVal = [8, Tr];
    wWall.bc.heat = "convection"; wWall.bc.heatVal = [5, Tr];
    void [bTop, cpTop, cpBot, bBot];
    // materials and heat sources (W per metre of depth / cross-section area)
    sk.regions.push(
      { seed: S([0.03, 0.04]), mat: m("air"), q: 0, Tb: Tr },
      { seed: S([0.011, 0.03]), mat: m("air"), q: 0, Tb: Tr, porous: { K: 1e-6, CF: 0.55 } },
      { seed: S([0.05, 0.001]), mat: m("fr4"), q: 0, label: "Circuit board" },
      { seed: S([0.1, 0.003]), mat: m("si"), q: 40 / (0.02 * 0.002), label: "CPU, 40 W/m" },
      { seed: S([0.1, 0.0055]), mat: m("al"), q: 0, label: "Heat sink" },
      { seed: S([0.142, 0.0125]), mat: m("al"), q: 5 / (Math.PI * 0.0055 ** 2), label: "Capacitor C1, 5 W/m" },
      { seed: S([0.165, 0.03]), mat: m("al"), q: 3 / (Math.PI * 0.0045 ** 2), label: "Capacitor C2, 3 W/m" },
      { seed: S([0.053, 0.007]), mat: m("alumina"), q: 12 / (0.016 * 0.006), label: "Power resistor, 12 W/m" },
      { seed: S([0.046, 0.003]), mat: m("cu"), q: 0, label: "Resistor lead" },
      { seed: S([0.06, 0.003]), mat: m("cu"), q: 0, label: "Resistor lead" },
      { seed: S([0.13, 0.0595]), mat: m("cu"), q: 0, label: "Cold plate" },
      { seed: S([0.13, 0.065]), mat: m("water"), q: 0, Tb: 288.15 });
    Object.assign(sk.physics, { h: 0.005, Tref: 308.15, showField: "T", transient: { on: true, mode: "thermal", dt: 10, tEnd: 1200, every: 4, T0: Tr } });
    sk.mesh.zones.push({ type: "rect", a: S([0.082, y0]), b: S([0.118, 0.024]), h: 0.0012 });
    return sk;
  };


  /* Classic benchmarks in non-dimensional form (unit length, velocity and temperature difference).
     tests/validate.js checks them against published reference data. The example menu shows the same
     flows in SI units with real fluids (see toSI below). */
  FS.BENCHMARKS = [
    {
      name: "Lid-driven cavity (Re 100)", make() {
        const sk = new FS.Sketch(); const [b, r, t, l] = FS.rectangle(sk, 0, 0, 1, 1);
        t.bc.flow = "moving"; t.bc.flowVal = [1, 0];
        Object.assign(sk.physics, { nu: 0.01, solveHeat: false, h: 0.05 }); void [b, r, l]; return sk;
      }
    },
    {
      name: "Heated cavity (Ra 1e5)", make() {
        const sk = new FS.Sketch(); const [b, r, t, l] = FS.rectangle(sk, 0, 0, 1, 1);
        l.bc.heat = "temperature"; l.bc.heatVal = [1, 0]; r.bc.heat = "temperature"; r.bc.heatVal = [0, 0];
        [b, r, t, l].forEach((e) => (e.h = 0.025));
        Object.assign(sk.physics, { nu: 0.71, kappa: 1, beta: 71000, gdir: [0, -1], solveHeat: true, h: 0.06 }); return sk;
      }
    },
    {
      name: "Cylinder in channel (Re 20)", make() {
        const sk = new FS.Sketch(); const [b, r, t, l] = FS.rectangle(sk, 0, 0, 2.2, 0.41);
        const c = sk.add(new FS.Circle([0.2, 0.2], 0.05)); c.h = 0.008;
        l.bc.flow = "inlet"; l.bc.flowVal = [0.3, 1]; r.bc.flow = "outlet";
        Object.assign(sk.physics, { nu: 0.001, solveHeat: false, h: 0.04 }); void [b, t]; return sk;
      }
    },
    {
      name: "Heated cylinder in cross-flow (Re 30)", make() {
        const sk = new FS.Sketch(); const [b, r, t, l] = FS.rectangle(sk, 0, 0, 2, 1);
        const c = sk.add(new FS.Circle([0.6, 0.5], 0.15)); c.h = 0.03;
        l.bc.flow = "inlet"; l.bc.flowVal = [1, 0]; l.bc.heat = "temperature"; l.bc.heatVal = [0, 0];
        r.bc.flow = "outlet"; t.bc.flow = "slip"; b.bc.flow = "slip";
        c.bc.heat = "temperature"; c.bc.heatVal = [1, 0];
        Object.assign(sk.physics, { nu: 0.01, kappa: 0.01 / 0.71, beta: 0, solveHeat: true, h: 0.07 }); return sk;
      }
    },
    {
      name: "Backward-facing step", make() {
        const sk = new FS.Sketch(); const P = [[0, 0.5], [1, 0.5], [1, 0], [5, 0], [5, 1], [0, 1]];
        const es = P.map((p, i) => sk.add(new FS.Line(p, P[(i + 1) % 6])));
        es[5].bc.flow = "inlet"; es[5].bc.flowVal = [1, 1]; es[3].bc.flow = "outlet";
        Object.assign(sk.physics, { nu: 1 / 150, solveHeat: false, h: 0.08 }); return sk;
      }
    },
    {
      name: "Rounded enclosure, convective arc", make() {
        const sk = new FS.Sketch();
        sk.add(new FS.Line([0, 0], [1, 0]));
        const a = sk.add(new FS.Arc([1, 0.3], 0.3, -Math.PI / 2, Math.PI));
        sk.add(new FS.Line([1, 0.6], [0, 0.6]));
        const l = sk.add(new FS.Line([0, 0.6], [0, 0]));
        l.bc.heat = "temperature"; l.bc.heatVal = [1, 0];
        a.bc.heat = "convection"; a.bc.heatVal = [2, 0];
        Object.assign(sk.physics, { nu: 0.02, kappa: 0.02, beta: 50, solveHeat: true, h: 0.05 }); return sk;
      }
    },
  ];
  const bench = (name) => FS.BENCHMARKS.find((b) => b.name.startsWith(name)).make();

  /* The same flow in SI units. Lengths are multiplied by L [m]; the fluid comes from the material
     library; velocities are scaled by U = nu_fluid / (nu_nd L) so the Reynolds number is unchanged (o.speed
     multiplies them: the same shape at a higher Reynolds number);
     a non-dimensional temperature theta becomes T0 + theta dT [K]. Convective edges get the real
     heat-transfer coefficient and room temperature given in o.conv = [h W/(m^2 K), T_inf K].
     Inner closed areas (cylinders) are holes, as in the benchmarks. */
  FS.toSI = function (nd, o) {
    const sk = FS.newSketch({ system: "mm", over: {} }), fl = FS.matCopy(FS.matById(o.fluid));
    sk.regionDefaults = { outer: fl, inner: FS.matCopy(FS.matById("void")) };
    const P = FS.matProps(fl, o.T0 + 0.5 * (o.dT || 0), 101325), U = (P.mu / P.rho) / (nd.physics.nu * o.L);
    const v = (x) => +(x * U * (o.speed || 1)).toPrecision(3), L = o.L, s = (p) => [p[0] * L, p[1] * L];
    for (const e of nd.entities) {
      const d = JSON.parse(JSON.stringify(e.toJSON()));
      if (d.p0) { d.p0 = s(d.p0); d.p1 = s(d.p1); }
      if (d.c) { d.c = s(d.c); d.r *= L; }
      if (d.h) d.h *= L;
      const b = d.bc;
      if (b.flow === "inlet") b.flowVal[0] = v(+b.flowVal[0]);
      if (b.flow === "moving") b.flowVal = [v(+b.flowVal[0]), v(+b.flowVal[1])];
      if (b.heat === "temperature") {
        const th = +b.heatVal[0];
        if (o.flux && o.flux[th] != null) { b.heat = "flux"; b.heatVal = [o.flux[th], 0]; }    // heated part: given heat flux [W/m²]
        else b.heatVal = [o.T0 + th * o.dT, 0];
      }
      if (b.flow === "outlet") { b.flow = "pressure"; b.flowVal = [0]; }                         // open to the room: 0 Pa gauge
      if (b.heat === "convection") b.heatVal = o.conv.slice();
      sk.add(FS.entityFromJSON(d));
    }
    const p = nd.physics;
    if (o.transient) sk.physics.transient = Object.assign({ on: true, every: 4, T0: o.T0 }, o.transient);
    Object.assign(sk.physics, { solveFlow: p.solveFlow !== false, solveHeat: !!p.solveHeat, h: p.h * L, Tref: o.Tref || o.T0 + 0.5 * (o.dT || 0), showField: p.showField || (p.solveHeat ? "T" : "speed") });
    if (!p.solveHeat) sk.physics.Tref = o.T0;
    if (o.show) sk.physics.showField = o.show;
    return sk;
  };

  /* ---- starter templates ---- */
  /* channel flow: water enters a 10 mm × 150 mm channel with a flat profile at 1 m/s (Re_H ≈ 10 000, a typical
     pipe speed): turbulent, solved with Spalart–Allmaras RANS and wall functions; outlet open at 0 Pa */
  FS.channelFlow = function () {
    const sk = FS.newSketch({ system: "mm", over: {} }), [b, r, t, l] = FS.rectangle(sk, 0, 0, 0.15, 0.01);
    l.bc.flow = "inlet"; l.bc.flowVal = [1, 0]; r.bc.flow = "pressure"; r.bc.flowVal = [0]; void [b, t];
    sk.regionDefaults.outer = FS.matCopy(FS.matById("water"));
    Object.assign(sk.physics, { solveHeat: false, h: 0.001, showField: "speed", Tref: 293.15 });
    return sk;
  };
  /* heated plate: water at 20 °C flows at 1 m/s mean (1.5 m/s parabolic peak; turbulent, Re_Dh ≈ 10 000, a
     typical liquid cold-plate speed) over a 2 mm aluminium plate heated from below with 50 kW/m² (2.5 kW per
     metre over 50 mm, a liquid-cooled power module): conjugate heat transfer with a turbulent thermal boundary
     layer; transient warm-up included. Only the water inlet, 10 mm upstream, is held at 20 °C: the plate's end
     faces are insulated, so the heat leaves with the water */
  FS.heatedPlate = function () {
    const sk = FS.newSketch({ system: "mm", over: {} }), L = (a, b) => sk.add(new FS.Line(a, b)), X = 0.05, H = 0.005, t = 0.002;
    // a 10 mm unheated run-in ahead of the plate: with the 20 °C inlet right at the plate's leading edge, an eighth
    // of the heat would conduct upstream out of the inlet
    const x0 = -0.01, bot = L([0, -t], [X, -t]), endR = L([X, -t], [X, 0]), right = L([X, 0], [X, H]); L([X, H], [x0, H]); const left = L([x0, H], [x0, 0]);
    L([x0, 0], [0, 0]); const endL = L([0, 0], [0, -t]); L([0, 0], [X, 0]); void [endR, endL];
    sk.regions.push({ seed: [0.025, 0.0025], mat: FS.matCopy(FS.matById("water")), q: 0, Tb: 293.15 }, { seed: [0.025, -0.001], mat: FS.matCopy(FS.matById("al")), q: 0, label: "Aluminium plate" });
    left.bc.flow = "inlet"; left.bc.flowVal = [1.5, 1]; left.bc.heat = "temperature"; left.bc.heatVal = [293.15, 0];
    right.bc.flow = "pressure"; right.bc.flowVal = [0]; bot.bc.heat = "flux"; bot.bc.heatVal = [50000, 0];
    Object.assign(sk.physics, { h: 0.0008, Tref: 298.15, g: 0, showField: "T", transient: { on: true, mode: "thermal", dt: 0.1, tEnd: 10, every: 2, T0: 293.15 } });
    sk.mesh.wallRefine = 0.4;
    return sk;
  };

  /* hot wire: a 1 mm wire heated with 8 kW/m² (25 W per metre) across a 3 m/s stream of 20 °C air (Re ≈ 200)
     in a 10 mm tall slot with slip walls (10 % blockage): forced convection from a cylinder, as in a hot-wire
     probe or a heater element; the thermal transient runs on the steady flow */
  FS.hotWire = function () {
    const sk = FS.newSketch({ system: "mm", over: {} }), [b, r, t, l] = FS.rectangle(sk, 0, 0, 0.025, 0.01);
    const w = sk.add(new FS.Circle([0.006, 0.005], 0.0005)); w.bc.heat = "flux"; w.bc.heatVal = [8000, 0]; w.h = 0.00008;
    l.bc.flow = "inlet"; l.bc.flowVal = [3, 0]; l.bc.heat = "temperature"; l.bc.heatVal = [293.15, 0];
    r.bc.flow = "pressure"; r.bc.flowVal = [0]; b.bc.flow = "slip"; t.bc.flow = "slip";
    sk.regions.push({ seed: [0.002, 0.002], mat: FS.matCopy(FS.matById("air")), q: 0, Tb: 293.15 }, { seed: [0.006, 0.005], mat: FS.matCopy(FS.matById("void")), q: 0 });
    Object.assign(sk.physics, { solveFlow: true, solveHeat: true, h: 0.0008, Tref: 313.15, g: 0, showField: "T", transient: { on: true, mode: "thermal", dt: 0.002, tEnd: 0.3, every: 3, T0: 293.15 } });
    sk.mesh.zones.push({ type: "rect", a: [0.0045, 0.0035], b: [0.016, 0.0065], h: 0.00025 });
    return sk;
  };

  /* ---- transient flow showcases ---- */
  /* Kármán vortex street: air at 3.8 m/s (a cooling-fan speed) past a 0.4 mm pin in a 1.64 mm channel, Re = 100
     (the DFG 2D-2 benchmark geometry). The flow starts from rest; the wake becomes unstable and sheds vortices
     alternately from each side, about 2 800 times a second (Strouhal number ≈ 0.3): the whistle of a fine pin
     or wire in a fan stream. */
  FS.vortexStreet = function () {
    const nd = bench("Cylinder"); nd.entities.find((e) => e.bc.flow === "inlet").bc.flowVal = [1.5, 1];
    const sk = FS.toSI(nd, { L: 0.004, fluid: "air", T0: 293.15, show: "p", transient: { mode: "coupled", dt: 2.5e-5, tEnd: 0.006, every: 4 } });
    sk.physics.h = 0.0002; sk.entities.find((e) => e.kind === "circle").h = 0.00003;
    sk.mesh.zones.push({ type: "rect", a: [0.0004, 0], b: [0.0044, 0.00164], h: 0.00015 });       // the near wake, where the vortices form
    sk.physics.display = { overlay: "none" };
    return sk;
  };
  /* starting jet: a puff of air enters a 60 × 120 mm box through a 4 mm slot at 1 m/s peak (Re ≈ 180 on the
     mean speed) and rolls up into a mushroom-shaped vortex pair that travels up the box; the top is open (0 Pa). */
  FS.startingJet = function () {
    const sk = FS.newSketch({ system: "mm", over: {} }), L = (a, b) => sk.add(new FS.Line(a, b));
    const W = 0.06, H = 0.12, s0 = 0.028, s1 = 0.032;
    L([0, 0], [s0, 0]); const jet = L([s0, 0], [s1, 0]); L([s1, 0], [W, 0]); L([W, 0], [W, H]); const top = L([W, H], [0, H]); L([0, H], [0, 0]);
    jet.bc.flow = "inlet"; jet.bc.flowVal = [1, 1]; top.bc.flow = "pressure"; top.bc.flowVal = [0];
    sk.regionDefaults.outer = FS.matCopy(FS.matById("air"));
    Object.assign(sk.physics, { display: { overlay: "lines" }, solveHeat: false, h: 0.004, Tref: 293.15, showField: "speed", transient: { on: true, mode: "coupled", dt: 0.00125, tEnd: 0.15, every: 3 } });
    sk.mesh.zones.push({ type: "rect", a: [0.018, 0], b: [0.042, 0.085], h: 0.002 });
    return sk;
  };
  /* rising thermal plume: a 4 mm wire dissipating 600 W/m² (7.5 W per metre) near the floor of an
     80 × 100 mm box of 20 °C air; the warm air rises as a plume with a mushroom cap that spreads
     under the lid (natural convection, from rest). */
  FS.risingPlume = function () {
    const sk = FS.newSketch({ system: "mm", over: {} }), [b, r, t, l] = FS.rectangle(sk, 0, 0, 0.08, 0.1);
    const wire = sk.add(new FS.Circle([0.04, 0.015], 0.002)); wire.bc.heat = "flux"; wire.bc.heatVal = [600, 0];
    t.bc.heat = "convection"; t.bc.heatVal = [10, 293.15]; void [b, r, l];
    sk.regions.push({ seed: [0.01, 0.05], mat: FS.matCopy(FS.matById("air")), q: 0, Tb: 293.15 }, { seed: [0.04, 0.015], mat: FS.matCopy(FS.matById("void")), q: 0 });
    Object.assign(sk.physics, { display: { overlay: "lines" }, solveHeat: true, h: 0.006, Tref: 293.15, showField: "T", transient: { on: true, mode: "coupled", dt: 0.03, tEnd: 3.6, every: 3, T0: 293.15 } });
    sk.mesh.zones.push({ type: "rect", a: [0.029, 0], b: [0.051, 0.1], h: 0.0025 });
    return sk;
  };
  /* Heat-sink design study (natural convection, as in the classic fin-count studies): a plate-fin aluminium heat sink
     (side view) on a 100 mm base heated with 1500 W/m² from below (150 W per metre of depth: 6 W for a 40 mm deep
     sink) and cooled by room air at 20 °C rising between the fins. The aluminium is solved for conduction; every
     air-side surface has the natural-convection coefficient of a vertical fin channel (Bar-Cohen & Rohsenow), worked
     out from the gap S, the fin length L and the surface temperature, and iterated with the solution.
     The fins are one fin repeated by a live linear pattern: the variable n sets how many, and the spacing (W − t)/(n − 1)
     spreads them across the base. Too few fins give too little area; too many choke the air between them, so the
     peak temperature has a minimum at some n. Two design studies are set up: n from 5 to 25 and L from 30 to 50 mm. */
  FS.heatSinkStudy = function (o) {
    o = Object.assign({ n: 9, L: 0.04, t: 0.0015, W: 0.1, q: 1500 }, o || {});
    const sk = FS.newSketch({ system: "mm", over: {} }), Ln = (a, b) => sk.add(new FS.Line(a, b));
    const W = o.W, tb = 0.005, x0 = -W / 2;
    const base = Ln([x0, 0], [-x0, 0]), bR = Ln([-x0, 0], [-x0, tb]), bT = Ln([-x0, tb], [x0, tb]), bL = Ln([x0, tb], [x0, 0]);
    const f1 = Ln([x0, tb], [x0, tb + o.L]), f2 = Ln([x0, tb + o.L], [x0 + o.t, tb + o.L]), f3 = Ln([x0 + o.t, tb + o.L], [x0 + o.t, tb]);
    base.bc.heat = "flux"; base.bc.heatVal = [o.q, 0];
    const hc = { S: "(W - t)/(n - 1) - t", L: "L", ef: 1e-3 };
    for (const e of [bR, bT, bL, f1, f2, f3]) { e.bc.heat = "convection"; e.bc.heatVal = [5, 293.15]; e.bc.hcorr = Object.assign({}, hc); }
    for (const e of [f1, f2, f3]) e.h = 0.0005;
    sk.regionDefaults = { outer: FS.matCopy(FS.matById("al")), inner: FS.matCopy(FS.matById("al")) };
    sk.vars = [{ name: "n", v: o.n, q: "count" }, { name: "L", v: o.L, q: "length" }, { name: "t", v: o.t, q: "length" }, { name: "W", v: W, q: "length" }];
    const H_ = (a) => ({ type: "horizontal", a: a.id }), V_ = (a) => ({ type: "vertical", a: a.id });
    sk.rel.push(H_(base), V_(bR), H_(bT), V_(bL), V_(f1), H_(f2), V_(f3),
      { type: "length", a: base.id, v: W, expr: "W", ef: 1e-3 }, { type: "length", a: f1.id, v: o.L, expr: "L", ef: 1e-3 },
      { type: "length", a: f3.id, v: o.L, expr: "L", ef: 1e-3 }, { type: "length", a: f2.id, v: o.t, expr: "t", ef: 1e-3 });
    sk.patterns = [{ id: 1, src: [f1.id, f2.id, f3.id], n: o.n, dir: [1, 0], d: (W - o.t) / (o.n - 1), nExpr: "n", dExpr: "(W - t)/(n - 1)", def: 1e-3 }];
    sk.studies = [{ name: "Number of fins n = 5 … 25", id: "var:n", lo: 5, hi: 25, n: 11, out: "Tmax" }, { name: "Fin length L = 30 … 50 mm", id: "var:L", lo: 0.03, hi: 0.05, n: 5, out: "Tmax" }];
    Object.assign(sk.physics, { solveFlow: false, solveHeat: true, h: 0.002, Tref: 293.15, g: 9.81, gdir: [0, -1], showField: "T" });
    FS.solveRelations(sk);
    return sk;
  };
  const C = 273.15;

  FS.EXAMPLES = [
    {
      name: "Vented electronics enclosure (showcase)",
      about: "A fan plenum at +1 Pa blows 25 °C air through a dust filter past a 40 W/m CPU with a finned heat sink, capacitors and a resistor. Inside a PC case the fans' 3–5 m/s spreads out to 0.3–1 m/s; here up to 0.9 m/s. A copper cold plate drains heat into 15 °C water (2 Pa, about 4 cm/s); the side wall absorbs 300 W/m² of sun. Steady state plus 20 min warm-up. Check: energy balance.",
      make() { return FS.enclosure(); }
    },
    {
      name: "Heat sink in a fan duct (3 m/s, top view)",
      about: "A fan blows 20 °C air at 3 m/s (a typical PC-fan speed) through a plate-fin aluminium heat sink taking 500 W per metre of fin height (20 W for a 40 mm heat sink). Seen from above: four 1 mm fins with rounded noses, 2 mm gaps. The air in the gaps (4.5 m/s) is laminar, Re ≈ 1200. Steady state, then the 1-minute warm-up. Checks: Shah & London friction and Stephan's Nusselt number between the fins.",
      make() { return FS.chipCooling(); }
    },
    {
      name: "Template: channel flow (water)",
      about: "A 10 mm water channel at 1 m/s (Re ≈ 10 000): turbulent pipe-speed flow, solved with the Spalart–Allmaras model and wall functions; the flat inflow develops into the blunt turbulent profile. Check: friction vs Dean's correlation.",
      make() { return FS.channelFlow(); }
    },
    {
      name: "Template: heated plate (water over aluminium)",
      about: "Water at 1 m/s mean (a liquid cold-plate speed; Re ≈ 10 000, turbulent) over an aluminium plate heated with 50 kW/m² from below (a liquid-cooled power module): conjugate heat transfer; steady state and warm-up. Checks: energy balance and Gnielinski's Nusselt number.",
      make() { return FS.heatedPlate(); }
    },
    {
      name: "Kármán vortex street (air, 0.4 mm pin, Re 100)",
      about: "Air at 3.8 m/s mean (a cooling-fan speed) past a 0.4 mm pin in a 1.6 mm channel: from rest the wake starts shedding vortices from alternate sides, about 2 800 per second. The DFG 2D-2 benchmark (St ≈ 0.30). Shown as pressure; press Play.",
      make() { return FS.vortexStreet(); }
    },
    {
      name: "Starting jet (air puff, transient)",
      about: "Air puffs through a 4 mm slot at 1 m/s and rolls up into a mushroom-shaped vortex pair that rises through the box at about half the jet speed. Shown as speed; press Play.",
      make() { return FS.startingJet(); }
    },
    {
      name: "Rising thermal plume (transient)",
      about: "A hot wire (600 W/m², 7.5 W per metre) near the floor of a box of 20 °C air starts a plume with a mushroom cap that spreads under the lid. Shown as temperature; press Play.",
      make() { return FS.risingPlume(); }
    },
    {
      name: "Electronics cooling duct (air, 5 mm)",
      about: "20 °C air at 1.75 m/s mean (a fan-fed duct; Re 500, laminar in 5 mm) cools a chip (750 W/m²), two capacitors (450 W/m²) and a finned heat sink (300 W/m²) through a curved duct; outlet open at 0 Pa. Check: energy balance.",
      make() { return FS.toSI(FS.coolingDuct().sk, { L: 0.005, fluid: "air", speed: 5, T0: 20 + C, dT: 50, flux: { 0.8: 750, 0.6: 450, 1: 300 }, transient: { mode: "thermal", dt: 0.001, tEnd: 0.06, every: 2 } }); }
    },
    {
      name: "Heat-sink duct (air, 5 mm)",
      about: "20 °C air at 3.5 m/s mean (a PC-fan speed; Re 1000, laminar in a 5 mm duct) blows past a 45 °C resistor and a five-fin heat sink taking 280 W/m² through its walls; outlet open at 0 Pa. Check: energy balance.",
      make() { return FS.toSI(FS.heatSink().sk, { L: 0.005, fluid: "air", speed: 10, T0: 20 + C, dT: 50, flux: { 1: 280 }, transient: { mode: "thermal", dt: 0.0005, tEnd: 0.03, every: 2 } }); }
    },
    {
      name: "Lid-driven cavity (glycerin, Re 1000)",
      about: "A belt sliding at 6.3 m/s over a 100 mm square cavity of glycerin at 20 °C (Re 1000): the main vortex and two corner eddies spin up from rest. Check: the centre-line profile against Botella & Peyret (1998) and Ghia et al. (1982).",
      make() { const sk = FS.toSI(bench("Lid"), { L: 0.1, fluid: "glycerin", T0: 20 + C, speed: 10, show: "speed", transient: { mode: "coupled", dt: 0.001, tEnd: 0.25, every: 4 } }); sk.physics.h *= 0.75; return sk; }
    },
    {
      name: "Heated cavity (air, Ra ≈ 1e5)",
      about: "A 50 mm square air cavity, left wall 26 °C, right wall 18 °C, top and bottom insulated: natural convection, Ra ≈ 1e5.",
      make() { return FS.toSI(bench("Heated cavity"), { L: 0.05, fluid: "air", T0: 18 + C, dT: 8, transient: { mode: "coupled", dt: 0.25, tEnd: 40, every: 4, T0: 22 + C } }); }
    },
    {
      name: "Pin in a channel (air, Re 20)",
      about: "Air at 0.76 m/s mean past a 0.4 mm pin in a 1.64 mm channel, as between the pins of a pin-fin heat sink (the DFG 2D-1 benchmark geometry, Re 20): a steady pair of eddies behind the pin.",
      make() { return FS.toSI(bench("Cylinder"), { L: 0.004, fluid: "air", T0: 20 + C }); }
    },
    {
      name: "Heated wire in a fan stream (air, 1 mm)",
      about: "A 1 mm wire dissipating 8 kW/m² (25 W per metre, like a hot-wire probe or a heater element) in 20 °C air at 3 m/s (Re ≈ 200): its surface settles about 50 K above the air on average, hottest at the back. Check: Churchill–Bernstein.",
      make() { return FS.hotWire(); }
    },
    {
      name: "Backward-facing step (water, 1 m/s)",
      about: "Water at 20 °C enters a 5 mm channel at 1 m/s with a flat, turbulent profile, separates over a 5 mm step and reattaches about 5.6 step heights downstream (experiments: 6–8); turbulent (Re ≈ 5000), solved with the Spalart–Allmaras model. Check: reattachment length against experiments (7 ± 1 step heights).",
      make() {     // the channel behind the step is 18 step heights long, so the flow reattaches well before the outlet
        const sk = FS.toSI(bench("Backward"), { L: 0.01, fluid: "water", T0: 20 + C, speed: 66, show: "speed" }); delete sk.physics.transient;
        for (const e of sk.entities) if (e.p0) for (const p of [e.p0, e.p1]) if (Math.abs(p[0] - 0.05) < 1e-9) p[0] = 0.1;
        // a turbulent channel feeds the step: the 1/7-power-law profile (mean 1 m/s), not the laminar parabola,
        // which keeps the shear layer laminar and makes the bubble about 40 % too long
        const inl = sk.entities.find((e) => e.bc.flow === "inlet"); inl.bc.flowVal = [1.14, 2]; inl.bc.expr = "1.143*(1-abs(2*s-1))^(1/7)";
        sk.physics.h = 0.001; return sk;
      }
    },
    {
      name: "Rounded enclosure, convective arc (air)",
      about: "Air in a 30 mm tall enclosure heated by a 45 °C wall; the rounded end loses heat to 20 °C surroundings (h = 10 W/(m²·K)).",
      make() { return FS.toSI(bench("Rounded"), { L: 0.05, fluid: "air", T0: 20 + C, dT: 25, conv: [10, 20 + C], transient: { mode: "coupled", dt: 0.25, tEnd: 40, every: 4 } }); }
    },
    {
      name: "Airfoil analysis (NACA, angle-of-attack sweep)",
      about: "NACA 0012, chord 1 m in air at Re = 1000, α = 4°, far field 10 chords upstream and 20 downstream. Results → Airfoil: lift, drag (pressure + friction), pitching moment about c/4, Cp on both surfaces, convergence, and a 0–10° sweep with the lift curve and drag polar. Change the section (any NACA 4-digit), Re and α there.",
      make() { return FS.airfoilCase({ code: "0012", Re: 1000, alpha: 4 }); }
    },
    {
      name: "Heat-sink design study: fin count and length",
      about: "A passive plate-fin aluminium heat sink on a 100 mm base heated with 1500 W/m² (150 W per metre of depth: 6 W for a 40 mm deep sink), cooled by 20 °C room air rising between the fins (natural convection; h from the Bar-Cohen–Rohsenow fin-channel correlation, updated with the gap, the fin length and the temperature). The fins are a live linear pattern: the variable n sets the number of fins, L their length. Too few fins give too little area, too many choke the flow. Two design studies are set up (Design study button): n from 5 to 25, and L from 30 to 50 mm; each run rebuilds the sketch, meshes it and solves for the steady temperature.",
      make() { return FS.heatSinkStudy(); }
    }
  ];
})(FS);
