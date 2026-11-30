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

  FS.EXAMPLES = [
    {
      name: "Heat-sink cooling (showcase)",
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

