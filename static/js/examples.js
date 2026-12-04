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

  /* Heat sink on a power module (SI units, conjugate heat transfer).
     A finned aluminium heat sink (36 mm base, five 2 mm fins, 18 mm long) is mounted on the wall of
     a vertical 30 mm air duct, so the warmed air rises along the fins as buoyancy wants it to.
     The power module behind the base is a heat-flux boundary condition: 750 W/m² over the 36 mm
     base = 27 W per metre of depth. A fan holds the duct inlet (bottom) at +0.15 Pa gauge with
     20 °C air; the outlet (top) is open to the room at 0 Pa, so the air flow rate is a result of the
     fan pressure, the chimney effect and the duct losses. The opposite duct wall loses heat to the
     20 °C room (h = 5 W/(m²·K)); the rest of the mounting wall is insulated. The analysis solves
     the steady state and then the warm-up after the module is switched on at t = 0. */
  FS.chipCooling = function () {
    const S = (p) => [p[1], p[0]];   // laid out along the flow (x), then stood upright
    const sk = FS.newSketch({ system: "mm", over: {} }), L = (a, b) => sk.add(new FS.Line(S(a), S(b)));
    const W = 0.16, H = 0.03, x0 = 0.062, x1 = 0.098, tb = 0.003, ft = 0.018, Ta = 293.15;
    const wallIn = L([0, 0], [x0, 0]), pad = L([x0, 0], [x1, 0]), wallOut = L([x1, 0], [W, 0]);
    const outlet = L([W, 0], [W, H]), lid = L([W, H], [0, H]), inlet = L([0, H], [0, 0]);
    const P = [[x1, 0], [x1, tb]];
    for (let i = 4; i >= 0; i--) { const a = x0 + 0.001 + 0.0075 * i, b = a + 0.002; P.push([b, tb], [b, ft], [a, ft], [a, tb]); }
    P.push([x0, tb], [x0, 0]);
    for (let i = 0; i + 1 < P.length; i++) L(P[i], P[i + 1]);
    inlet.bc.flow = "pressure"; inlet.bc.flowVal = [0.15]; inlet.bc.heat = "temperature"; inlet.bc.heatVal = [Ta, 0];
    outlet.bc.flow = "pressure"; outlet.bc.flowVal = [0];             // open outflow: heat leaves with the air
    pad.bc.heat = "flux"; pad.bc.heatVal = [750, 0];
    lid.bc.heat = "convection"; lid.bc.heatVal = [5, Ta];
    void [wallIn, wallOut];
    const m = (id) => FS.matCopy(FS.matById(id));
    sk.regions.push({ seed: S([0.02, 0.015]), mat: m("air"), q: 0, Tb: Ta }, { seed: S([0.08, 0.0015]), mat: m("al"), q: 0, label: "Heat sink" });
    Object.assign(sk.physics, { h: 0.004, Tref: 303.15, showField: "T", transient: { on: true, mode: "thermal", dt: 30, tEnd: 3600, every: 4, T0: Ta } });
    sk.mesh.zones.push({ type: "rect", a: S([0.058, 0]), b: S([0.102, 0.021]), h: 0.0013 });
    return sk;
  };

  /* Showcase: an upright, vented electronics enclosure (SI units, conjugate heat transfer).
     A small fan plenum holds the bottom vent at +0.1 Pa (gauge); the top vent is open to the room
     (0 Pa), so the air flow rate is a result of the fan pressure, the chimney effect of the warm air and
     the losses through a dust filter (porous zone) and past the components. Air at 25 °C cools a CPU
     under a finned aluminium heat sink, two electrolytic capacitors and a power resistor on an FR-4
     board. A copper cold plate carries heat into a water channel driven by 0.5 Pa (15 °C supply).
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
    vBot.bc.flow = "pressure"; vBot.bc.flowVal = [0.3]; vBot.bc.heat = "temperature"; vBot.bc.heatVal = [Tr, 0];
    vTop.bc.flow = "pressure"; vTop.bc.flowVal = [0];                 // open outflow: heat leaves with the air (no conduction)
    wIn.bc.flow = "pressure"; wIn.bc.flowVal = [0.5]; wIn.bc.heat = "temperature"; wIn.bc.heatVal = [288.15, 0];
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
      { seed: S([0.1, 0.003]), mat: m("si"), q: 12 / (0.02 * 0.002), label: "CPU, 12 W/m" },
      { seed: S([0.1, 0.0055]), mat: m("al"), q: 0, label: "Heat sink" },
      { seed: S([0.142, 0.0125]), mat: m("al"), q: 1.5 / (Math.PI * 0.0055 ** 2), label: "Capacitor C1, 1.5 W/m" },
      { seed: S([0.165, 0.03]), mat: m("al"), q: 1 / (Math.PI * 0.0045 ** 2), label: "Capacitor C2, 1 W/m" },
      { seed: S([0.053, 0.007]), mat: m("alumina"), q: 4 / (0.016 * 0.006), label: "Power resistor, 4 W/m" },
      { seed: S([0.046, 0.003]), mat: m("cu"), q: 0, label: "Resistor lead" },
      { seed: S([0.06, 0.003]), mat: m("cu"), q: 0, label: "Resistor lead" },
      { seed: S([0.13, 0.0595]), mat: m("cu"), q: 0, label: "Cold plate" },
      { seed: S([0.13, 0.065]), mat: m("water"), q: 0, Tb: 288.15 });
    Object.assign(sk.physics, { h: 0.005, Tref: 308.15, showField: "T", transient: { on: true, mode: "thermal", dt: 30, tEnd: 3600, every: 4, T0: Tr } });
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
     library; velocities are scaled by U = nu_fluid / (nu_nd L) so the Reynolds number is unchanged;
     a non-dimensional temperature theta becomes T0 + theta dT [K]. Convective edges get the real
     heat-transfer coefficient and room temperature given in o.conv = [h W/(m^2 K), T_inf K].
     Inner closed areas (cylinders) are holes, as in the benchmarks. */
  FS.toSI = function (nd, o) {
    const sk = FS.newSketch({ system: "mm", over: {} }), fl = FS.matCopy(FS.matById(o.fluid));
    sk.regionDefaults = { outer: fl, inner: FS.matCopy(FS.matById("void")) };
    const P = FS.matProps(fl, o.T0 + 0.5 * (o.dT || 0), 101325), U = (P.mu / P.rho) / (nd.physics.nu * o.L);
    const v = (x) => +(x * U).toPrecision(3), L = o.L, s = (p) => [p[0] * L, p[1] * L];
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
  /* channel flow: water enters a 10 mm × 150 mm channel with a flat profile at 1 cm/s (Re = 100) and develops
     into the parabolic Poiseuille profile within about 6 mm (entrance length ≈ 0.06 Re H); outlet open at 0 Pa */
  FS.channelFlow = function () {
    const sk = FS.newSketch({ system: "mm", over: {} }), [b, r, t, l] = FS.rectangle(sk, 0, 0, 0.15, 0.01);
    l.bc.flow = "inlet"; l.bc.flowVal = [0.01, 0]; r.bc.flow = "pressure"; r.bc.flowVal = [0]; void [b, t];
    sk.regionDefaults.outer = FS.matCopy(FS.matById("water"));
    Object.assign(sk.physics, { solveHeat: false, h: 0.001, showField: "speed", Tref: 293.15 });
    return sk;
  };
  /* heated plate: water at 20 °C flows at 2 cm/s (parabolic peak) over a 2 mm aluminium plate that is heated
     from below with 2000 W/m² (100 W per metre over 50 mm): conjugate heat transfer, a thermal boundary layer
     grows along the plate; transient warm-up included */
  FS.heatedPlate = function () {
    const sk = FS.newSketch({ system: "mm", over: {} }), [bot, right, top, left] = FS.rectangle(sk, 0, -0.002, 0.05, 0.005);
    sk.add(new FS.Line([0, 0], [0.05, 0]));
    sk.regions.push({ seed: [0.025, 0.0025], mat: FS.matCopy(FS.matById("water")), q: 0, Tb: 293.15 }, { seed: [0.025, -0.001], mat: FS.matCopy(FS.matById("al")), q: 0, label: "Aluminium plate" });
    left.bc.flow = "inlet"; left.bc.flowVal = [0.02, 1]; left.bc.heat = "temperature"; left.bc.heatVal = [293.15, 0];
    right.bc.flow = "pressure"; right.bc.flowVal = [0]; bot.bc.heat = "flux"; bot.bc.heatVal = [2000, 0]; void top;
    Object.assign(sk.physics, { h: 0.0008, Tref: 298.15, g: 0, showField: "T", transient: { on: true, mode: "thermal", dt: 0.1, tEnd: 10, every: 2, T0: 293.15 } });
    sk.mesh.wallRefine = 0.4;
    return sk;
  };

  /* ---- transient flow showcases ---- */
  /* Kármán vortex street: olive oil past a 10 mm cylinder in a 41 mm channel at Re = 100 (the DFG 2D-2
     benchmark geometry). The flow starts from rest; the wake becomes unstable and sheds vortices
     alternately from each side, about 27 times a second (Strouhal number ≈ 0.3). */
  FS.vortexStreet = function () {
    const nd = bench("Cylinder"); nd.entities.find((e) => e.bc.flow === "inlet").bc.flowVal = [1.5, 1];
    const sk = FS.toSI(nd, { L: 0.1, fluid: "olive", T0: 293.15, show: "p", transient: { mode: "coupled", dt: 0.0025, tEnd: 0.8, every: 4 } });
    sk.physics.h = 0.005; sk.entities.find((e) => e.kind === "circle").h = 0.001;
    sk.physics.display = { overlay: "none" };
    return sk;
  };
  /* starting jet: water enters a 60 × 120 mm tank through a 4 mm slot at 5 cm/s peak (Re ≈ 130) and rolls
     up into a mushroom-shaped vortex pair that travels up the tank; the top is open (0 Pa). */
  FS.startingJet = function () {
    const sk = FS.newSketch({ system: "mm", over: {} }), L = (a, b) => sk.add(new FS.Line(a, b));
    const W = 0.06, H = 0.12, s0 = 0.028, s1 = 0.032;
    L([0, 0], [s0, 0]); const jet = L([s0, 0], [s1, 0]); L([s1, 0], [W, 0]); L([W, 0], [W, H]); const top = L([W, H], [0, H]); L([0, H], [0, 0]);
    jet.bc.flow = "inlet"; jet.bc.flowVal = [0.05, 1]; top.bc.flow = "pressure"; top.bc.flowVal = [0];
    sk.regionDefaults.outer = FS.matCopy(FS.matById("water"));
    Object.assign(sk.physics, { display: { overlay: "lines" }, solveHeat: false, h: 0.004, showField: "speed", transient: { on: true, mode: "coupled", dt: 0.025, tEnd: 3, every: 3 } });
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
  const C = 273.15;

  FS.EXAMPLES = [
    {
      name: "Vented electronics enclosure (showcase)",
      about: "Fan plenum at +0.3 Pa, top vent open (0 Pa): 25 °C air through a dust filter cools a CPU with a finned heat sink, capacitors and a resistor; a copper cold plate drains heat into 15 °C water (0.5 Pa); the side wall absorbs 300 W/m² of sun. Steady state plus 1 h warm-up.",
      make() { return FS.enclosure(); }
    },
    {
      name: "Heat sink on a power module (heat flux, transient)",
      about: "2000 W/m² heat flux into a finned aluminium heat sink; a fan holds the duct inlet at 0.05 Pa, 20 °C air. Solves the steady state, then the warm-up over 30 min.",
      make() { return FS.chipCooling(); }
    },
    {
      name: "Template: channel flow (water)",
      about: "A 10 mm water channel: 1 cm/s flat inflow develops into the parabolic Poiseuille profile. A clean start for your own flow cases.",
      make() { return FS.channelFlow(); }
    },
    {
      name: "Template: heated plate (water over aluminium)",
      about: "Water at 20 °C over an aluminium plate heated with 2000 W/m² from below: conjugate heat transfer and a growing thermal boundary layer; steady state and warm-up.",
      make() { return FS.heatedPlate(); }
    },
    {
      name: "Kármán vortex street (transient, Re 100)",
      about: "Olive oil past a 10 mm cylinder at 0.89 m/s mean: from rest the wake starts shedding vortices from alternate sides, about 27 per second. Shown as pressure; press Play.",
      make() { return FS.vortexStreet(); }
    },
    {
      name: "Starting jet in a water tank (transient)",
      about: "Water enters through a 4 mm slot at 5 cm/s and rolls up into a mushroom-shaped vortex pair that rises through the tank. Shown as speed; press Play.",
      make() { return FS.startingJet(); }
    },
    {
      name: "Rising thermal plume (transient)",
      about: "A hot wire (600 W/m², 7.5 W per metre) near the floor of a box of 20 °C air starts a plume with a mushroom cap that spreads under the lid. Shown as temperature; press Play.",
      make() { return FS.risingPlume(); }
    },
    {
      name: "Electronics cooling duct (air, 5 mm)",
      about: "20 °C air at 0.35 m/s mean (Re 100) cools a chip (500 W/m²), two capacitors (300 W/m²) and a finned heat sink (200 W/m²) through a curved 5 mm duct; outlet open at 0 Pa.",
      make() { return FS.toSI(FS.coolingDuct().sk, { L: 0.005, fluid: "air", T0: 20 + C, dT: 50, flux: { 0.8: 500, 0.6: 300, 1: 200 }, transient: { mode: "thermal", dt: 0.005, tEnd: 0.3, every: 2 } }); }
    },
    {
      name: "Heat-sink duct (air, 5 mm)",
      about: "20 °C air at 0.35 m/s mean (Re 100) rises past a 45 °C resistor and a five-fin heat sink taking 200 W/m² through its walls; outlet open at 0 Pa.",
      make() { return FS.toSI(FS.heatSink().sk, { L: 0.005, fluid: "air", T0: 20 + C, dT: 50, flux: { 1: 200 }, transient: { mode: "thermal", dt: 0.005, tEnd: 0.3, every: 2 } }); }
    },
    {
      name: "Lid-driven cavity (glycerin, Re 100)",
      about: "A lid sliding at 0.63 m/s over a 100 mm square cavity of glycerin at 20 °C (Re 100).",
      make() { return FS.toSI(bench("Lid"), { L: 0.1, fluid: "glycerin", T0: 20 + C, show: "speed", transient: { mode: "coupled", dt: 0.02, tEnd: 2, every: 2 } }); }
    },
    {
      name: "Heated cavity (air, Ra ≈ 1e5)",
      about: "A 50 mm square air cavity, left wall 26 °C, right wall 18 °C, top and bottom insulated: natural convection, Ra ≈ 1e5.",
      make() { return FS.toSI(bench("Heated cavity"), { L: 0.05, fluid: "air", T0: 18 + C, dT: 8, transient: { mode: "coupled", dt: 0.25, tEnd: 40, every: 4, T0: 22 + C } }); }
    },
    {
      name: "Cylinder in channel (olive oil, Re 20)",
      about: "Olive oil at 0.18 m/s mean past a 10 mm cylinder in a 41 mm channel (the DFG benchmark geometry, Re 20).",
      make() { return FS.toSI(bench("Cylinder"), { L: 0.1, fluid: "olive", T0: 20 + C }); }
    },
    {
      name: "Heated cylinder in cross-flow (air, 3 mm wire)",
      about: "A 3 mm wire dissipating 700 W/m² (6.6 W per metre) in 20 °C air at 0.17 m/s (Re 30), with gravity: it settles near 60 °C.",
      make() { return FS.toSI(bench("Heated cylinder"), { L: 0.01, fluid: "air", T0: 20 + C, dT: 40, flux: { 1: 700 }, transient: { mode: "thermal", dt: 0.05, tEnd: 6, every: 3 } }); }
    },
    {
      name: "Backward-facing step (water)",
      about: "Water at 20 °C enters a 5 mm channel at 15 mm/s peak, separates over a 5 mm step and leaves through an opening at 0 Pa.",
      make() { return FS.toSI(bench("Backward"), { L: 0.01, fluid: "water", T0: 20 + C, show: "speed", transient: { mode: "coupled", dt: 0.05, tEnd: 4, every: 2 } }); }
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
  ];
})(FS);
