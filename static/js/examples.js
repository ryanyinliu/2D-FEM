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

  /* Real-unit conjugate showcase: a silicon chip (15 W per metre depth) under a finned aluminium heat
     sink, cooled by air flowing through a 30 mm duct over an FR-4 circuit board. Laminar mixed
     convection: Re = U_mean H / nu ~ 330, gravity on. Heat conducts through chip, sink and board
     (solids) and is carried away by the air (fluid); board and duct lid lose heat to the room. */
  FS.chipCooling = function () {
    const sk = FS.newSketch({ system: "mm", over: {} }), L = (a, b) => sk.add(new FS.Line(a, b));
    const W = 0.16, H = 0.03, tb = 0.0016;
    const bottom = L([0, 0], [W, 0]), right = L([W, 0], [W, H]), top = L([W, H], [0, H]), left = L([0, H], [0, 0]);
    const bl = L([0, 0], [0, -tb]), bb = L([0, -tb], [W, -tb]), br = L([W, -tb], [W, 0]);      // circuit board below the duct
    // chip on the board
    const c1 = L([0.07, 0], [0.07, 0.002]), c2 = L([0.07, 0.002], [0.09, 0.002]), c3 = L([0.09, 0.002], [0.09, 0]);
    // heat sink: base 36 mm x 3 mm on the chip, five 2 mm fins, 15 mm tall
    const P = [[0.062, 0.002], [0.098, 0.002], [0.098, 0.005]];
    for (let i = 4; i >= 0; i--) { const x0 = 0.063 + 0.008 * i, x1 = x0 + 0.002; P.push([x1, 0.005], [x1, 0.020], [x0, 0.020], [x0, 0.005]); }
    P.push([0.062, 0.005]);
    const sinkEdges = P.map((p, i) => L(p, P[(i + 1) % P.length]));
    left.bc.flow = "inlet"; left.bc.flowVal = [0.25, 1]; left.bc.heat = "temperature"; left.bc.heatVal = [293.15, 0];
    right.bc.flow = "outlet";
    for (const e of [top, bb]) { e.bc.heat = "convection"; e.bc.heatVal = [5, 293.15]; }
    const m = (id) => FS.matCopy(FS.matById(id));
    sk.regions.push({ seed: [0.02, 0.015], mat: m("air"), q: 0 }, { seed: [0.02, -0.0008], mat: m("fr4"), q: 0 },
      { seed: [0.08, 0.001], mat: m("si"), q: 15 / (0.02 * 0.002) }, { seed: [0.08, 0.0035], mat: m("al"), q: 0 });
    Object.assign(sk.physics, { h: 0.003, Tref: 303.15, showField: "T" });
    sk.mesh.zones.push({ type: "rect", a: [0.06, 0], b: [0.1, 0.021], h: 0.001 });
    void c1; void c2; void c3; void sinkEdges; void bl; void br; void bottom;
    return sk;
  };

  FS.EXAMPLES = [
    {
      name: "Chip + heat sink, air cooling (real units, conjugate)",
      about: "15 W/m silicon chip under an aluminium heat sink on an FR-4 board, air at 0.17 m/s in a 30 mm duct.",
      make() { return FS.chipCooling(); }
    },
    {
      name: "Electronics cooling duct (non-dimensional)",
      about: "Air cools a chip, two capacitors and a finned heat sink through a curved duct (Re 100, Pr 0.71).",
      make() { return FS.coolingDuct().sk; }
    },
    {
      name: "Heat-sink duct (validated)",
      about: "Air flows up a duct past a hot resistor and a 5-fin heat sink (Re 100, Pr 0.71).",
      make() { return FS.heatSink().sk; }
    },
    {
      name: "Lid-driven cavity (Re 100)", make() {
        const sk = new FS.Sketch(); const [b, r, t, l] = FS.rectangle(sk, 0, 0, 1, 1);
        t.bc.flow = "moving"; t.bc.flowVal = [1, 0];
        Object.assign(sk.physics, { nu: 0.01, solveHeat: false, h: 0.05 }); return sk;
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
        Object.assign(sk.physics, { nu: 0.001, solveHeat: false, h: 0.04 }); return sk;
      }
    },
    {
      name: "Heated cylinder in cross-flow", make() {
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
})(FS);

