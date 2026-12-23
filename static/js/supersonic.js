/* Copyright (c) 2026 Ryan Liu. All rights reserved. Multiphysics Studio Student - proprietary; see LICENSE.md.
   Copying, redistributing or reselling this file or the app is prohibited without written permission. */
/* supersonic.js - compressible-flow examples: projectiles and re-entry bodies, aircraft parts, and the classic
   validation cases (shock tube, oblique shock, expansion fan, Mach 3 step, shock diffraction). All in air as an
   ideal gas; geometry in metres. Axisymmetric models are drawn in the upper half plane with the axis on y = 0. */
var FS = (typeof FS !== "undefined") ? FS : {};
(function (FS) {
  "use strict";
  const mm = 1e-3, D2R = Math.PI / 180;
  const base = () => { const sk = FS.newSketch({ system: "si", over: {} }); sk.regionDefaults.outer = FS.matCopy(FS.matById("air")); sk.regionDefaults.inner = FS.matCopy(FS.matById("void")); return sk; };
  const path = (sk, P) => { const out = []; for (let i = 0; i + 1 < P.length; i++) out.push(sk.add(new FS.Line(P[i], P[i + 1]))); return out; };
  const L = (sk, a, b) => sk.add(new FS.Line(a, b));
  const set = (e, f, v) => { e.bc.flow = f; if (v != null) e.bc.flowVal = [v, 0]; return e; };
  const gas = (sk, comp, extra) => { Object.assign(sk.physics, { solveHeat: false, solveFlow: true, g: 0, comp: Object.assign({ on: true, p: 101325, T: 288.15, angle: 0, viscous: false, axisym: false, cfl: 0.8, maxIter: 12000 }, comp), showField: "mach", display: { overlay: "none" } }, extra || {}); return sk; };
  /* standard atmosphere (troposphere / lower stratosphere / upper stratosphere), for flight conditions */
  FS.atmosphere = function (z) {
    if (z < 11000) { const T = 288.15 - 0.0065 * z; return { T, p: 101325 * Math.pow(T / 288.15, 5.2559) }; }
    if (z < 20000) return { T: 216.65, p: 22632 * Math.exp(-(z - 11000) / 6341.6) };
    if (z < 32000) { const T = 216.65 + 0.001 * (z - 20000); return { T, p: 5474.9 * Math.pow(T / 216.65, -34.163) }; }
    const T = 228.65 + 0.0028 * (z - 32000); return { T, p: 868.02 * Math.pow(T / 228.65, -12.201) };
  };
  /* outer box for an axisymmetric body: inflow on the left and top, outflow on the right, the axis on y = 0 split
     around the body (xs, xe: where the body meets the axis) */
  const axiBox = (sk, x0, x1, H, xs, xe) => {
    set(L(sk, [x0, 0], [x0, H]), "inlet"); set(L(sk, [x0, H], [x1, H]), "inlet"); set(L(sk, [x1, H], [x1, 0]), "outlet");
    L(sk, [x0, 0], [xs, 0]); if (xe < x1) L(sk, [xe, 0], [x1, 0]);
  };

  /* 1. Rifle bullet (7.62 mm spitzer with a boat tail) at Mach 2.5 at sea level: an attached conical bow shock
     at the sharp tip, expansion over the ogive, a recompression shock at the boat tail and the base wake. */
  FS.ssBullet = function () {
    const sk = base(), R = 3.91, Ln = 17, Lc = 23, Lt = 28.5, Rb = 3.2, rho = (R * R + Ln * Ln) / (2 * R), P = [];
    for (let i = 0; i <= 16; i++) { const x = Ln * i / 16; P.push([x, Math.sqrt(Math.max(0, rho * rho - (Ln - x) * (Ln - x))) + R - rho]); }
    P[0] = [0, 0];
    const tg = P.map(([x]) => { const m = (Ln - x) / Math.sqrt(rho * rho - (Ln - x) * (Ln - x)), L = Math.hypot(1, m); return [1 / L, m / L]; });   // exact ogive slope at every point (tangent to the cylinder at the end)                            // tangent ogive: meets the cylinder smoothly
    const body = [sk.add(new FS.Spline(P.map((p) => [p[0] * mm, p[1] * mm]), { tans: tg }))].concat(path(sk, [[Ln, R], [Lc, R], [Lt, Rb], [Lt, 0]].map((p) => [p[0] * mm, p[1] * mm])));
    for (const e of body) e.h = 0.3 * mm;
    axiBox(sk, -12 * mm, 70 * mm, 36 * mm, 0, Lt * mm);
    sk.mesh.zones.push({ type: "rect", a: [-2 * mm, 0], b: [45 * mm, 12 * mm], h: 0.6 * mm });
    return gas(sk, { M: 2.5, axisym: true }, { h: 2 * mm });
  };
  /* 2. Apollo-shaped re-entry capsule (3.9 m, heat shield first) at Mach 5, 50 km altitude: a detached bow
     shock stands off the blunt heat shield; behind it the gas is slowed, compressed and heated. */
  FS.ssCapsule = function () {
    const sk = base(), Rn = 4.69, Rmax = 1.955, a = Math.asin(Rmax / Rn), xs = Rn * (1 - Math.cos(a)), cone = 33 * D2R, Lb = 3.0;
    const heat = sk.add(new FS.Arc([Rn, 0], Rn, Math.PI, -a)); heat.h = 0.03;
    // forebody: the heat shield and the start of the conical afterbody; the outlet is just behind the shoulder
    // forebody only: the outlet starts at the rim of the heat shield, where the flow turns sonic
    const xo = xs, yo = Rmax; void cone; void Lb;
    set(L(sk, [-3, 0], [-3, 7]), "inlet"); set(L(sk, [-3, 7], [xo, 7]), "inlet"); set(L(sk, [xo, 7], [xo, yo]), "outlet"); L(sk, [-3, 0], [0, 0]);
    sk.mesh.zones.push({ type: "rect", a: [-1.2, 0], b: [0.4, 2.6], h: 0.04 });
    const at = FS.atmosphere(50000);
    return gas(sk, { M: 5, axisym: true, p: +at.p.toPrecision(4), T: +at.T.toPrecision(5), cfl: 0.45, maxIter: 15000 }, { h: 0.25 });
  };
  /* 3. Sphere at Mach 3 (10 mm radius): the classic bow-shock stand-off case (Billig's correlation). */
  FS.ssSphere = function () {
    const sk = base(), R = 10 * mm;
    const arc = sk.add(new FS.Arc([0, 0], R, Math.PI, -Math.PI / 2)); arc.h = 0.25 * mm;          // front hemisphere: the stand-off region
    const xo = 3 * mm; L(sk, [0, R], [xo, R]);
    set(L(sk, [-25 * mm, 0], [-25 * mm, 50 * mm]), "inlet"); set(L(sk, [-25 * mm, 50 * mm], [xo, 50 * mm]), "inlet"); set(L(sk, [xo, 50 * mm], [xo, R]), "outlet"); L(sk, [-25 * mm, 0], [-R, 0]);
    sk.mesh.zones.push({ type: "rect", a: [-18 * mm, 0], b: [2 * mm, 16 * mm], h: 0.35 * mm });
    return gas(sk, { M: 3, axisym: true, p: 10000, T: 220 }, { h: 2 * mm });
  };
  /* 4. Blunted 15-degree sphere-cone (re-entry vehicles, missile noses) at Mach 4: a bow shock wraps the blunt
     nose and bends back towards the weaker conical shock of a sharp cone. */
  FS.ssSphereCone = function () {
    const sk = base(), rn = 5 * mm, th = 15 * D2R, Rb = 20 * mm;
    const xt = rn * (1 - Math.sin(th)), yt = rn * Math.cos(th), xb = xt + (Rb - yt) / Math.tan(th);
    const nose = sk.add(new FS.Arc([rn, 0], rn, Math.PI, -(Math.PI / 2 - th))); nose.h = 0.2 * mm;
    const cone = L(sk, [xt, yt], [xb, Rb]); cone.h = 0.5 * mm;
    set(L(sk, [-15 * mm, 0], [-15 * mm, 60 * mm]), "inlet"); set(L(sk, [-15 * mm, 60 * mm], [xb, 60 * mm]), "inlet"); set(L(sk, [xb, 60 * mm], [xb, Rb]), "outlet"); L(sk, [-15 * mm, 0], [0, 0]);
    sk.mesh.zones.push({ type: "rect", a: [-6 * mm, 0], b: [8 * mm, 10 * mm], h: 0.3 * mm });
    return gas(sk, { M: 4, axisym: true, p: 5000, T: 220, cfl: 0.5 }, { h: 2.5 * mm });
  };
  /* 5. Diamond (double-wedge) airfoil at Mach 2 and 2 degrees: oblique shocks at the leading edge, expansion
     fans at the ridge, shocks at the trailing edge. Shock-expansion theory gives the exact inviscid lift and
     wave drag for comparison. */
  FS.ssDiamond = function () {
    const sk = base(), c = 1, t = 0.06;
    const foil = path(sk, [[0, 0], [c / 2, t / 2], [c, 0], [c / 2, -t / 2], [0, 0]]); for (const e of foil) e.h = 0.004;
    const [b, r, tp, l] = FS.rectangle(sk, -0.8, -1.2, 2.4, 1.2); set(l, "inlet"); set(tp, "inlet"); set(b, "inlet"); set(r, "outlet");
    sk.mesh.zones.push({ type: "rect", a: [-0.15, -0.25], b: [1.6, 0.25], h: 0.012 });
    return gas(sk, { M: 2, angle: 2, p: 26500, T: 223.25 }, { h: 0.08 });
  };
  /* 6. Biconvex (circular-arc) airfoil, 5 % thick, at Mach 2.5 and 3 degrees: curved surfaces turn the flow
     continuously, so the expansion is spread along the whole chord (Ackeret's linear theory for comparison). */
  FS.ssBiconvex = function () {
    const sk = base(), c = 1, t = 0.05, Rr = (c * c / 4 + t * t / 4) / t, N = 24, up = [], lo = [];
    for (let i = 0; i <= N; i++) { const x = c * i / N, y = Math.sqrt(Rr * Rr - (x - c / 2) ** 2) - (Rr - t / 2); up.push([x, y]); lo.push([x, -y]); }
    const sl = (x) => -(x - c / 2) / Math.sqrt(Rr * Rr - (x - c / 2) ** 2), dir = (m, s) => { const L = Math.hypot(1, m); return [s / L, s * m / L]; };
    const tu = new Array(N + 1).fill(null), tl = new Array(N + 1).fill(null);    // exact circular-arc end tangents
    tu[0] = dir(sl(0), 1); tu[N] = dir(sl(c), 1); tl[0] = dir(-sl(c), -1); tl[N] = dir(-sl(0), -1);
    const foil = [sk.add(new FS.Spline(up, { tans: tu })), sk.add(new FS.Spline(lo.slice().reverse(), { tans: tl }))]; for (const e of foil) e.h = 0.006;
    const [b, r, tp, l] = FS.rectangle(sk, -0.8, -1.2, 2.4, 1.2); set(l, "inlet"); set(tp, "inlet"); set(b, "inlet"); set(r, "outlet");
    sk.mesh.zones.push({ type: "rect", a: [-0.15, -0.25], b: [1.6, 0.25], h: 0.012 });
    return gas(sk, { M: 2.5, angle: 3, p: 19400, T: 216.65 }, { h: 0.08 });
  };
  /* 7. Two-ramp compression surface (supersonic intake forebody) at Mach 2.5: two 7-degree ramps make two oblique
     shocks that merge, slowing the air with far less loss than one strong shock. */
  FS.ssRamp = function () {
    const sk = base(), a = 7 * D2R, x1 = 0.3, x2 = 0.7, x3 = 1.4, y2 = (x2 - x1) * Math.tan(a), y3 = y2 + (x3 - x2) * Math.tan(2 * a);
    set(L(sk, [0, 0], [x1, 0]), "slip"); set(L(sk, [x1, 0], [x2, y2]), "slip"); set(L(sk, [x2, y2], [x3, y3]), "slip");
    set(L(sk, [x3, y3], [x3, 0.9]), "outlet"); set(L(sk, [x3, 0.9], [0, 0.9]), "inlet"); set(L(sk, [0, 0.9], [0, 0]), "inlet");
    return gas(sk, { M: 2.5, p: 19400, T: 216.65 }, { h: 0.01 });
  };
  /* 8. Laminar compression corner (control surfaces, intake ramps) at Mach 3: the ramp's shock is strong enough
     to separate the laminar boundary layer; a separation shock forms ahead of the corner and a bubble sits in it
     (shock / boundary-layer interaction). Low density (30 km), 50 mm plate: Re = 50 000. Viscous. */
  FS.ssCompressionCorner = function () {
    const sk = base(), a = 10 * D2R, Lp = 0.05, Lr = 0.04, H = 0.035, xe = Lp + Lr * Math.cos(a), ye = Lr * Math.sin(a);
    set(L(sk, [-0.005, 0], [0, 0]), "slip"); L(sk, [0, 0], [Lp, 0]); L(sk, [Lp, 0], [xe, ye]);
    set(L(sk, [xe, ye], [xe, H]), "outlet"); set(L(sk, [xe, H], [-0.005, H]), "inlet"); set(L(sk, [-0.005, H], [-0.005, 0]), "inlet");
    sk.mesh.wallRefine = 0.08;
    return gas(sk, { M: 3, p: 1000, T: 220, viscous: true, cfl: 0.7, maxIter: 20000 }, { h: 1.5 * mm });
  };
  /* 9. Supersonic flat plate at Mach 2 (laminar, viscous): the boundary layer heats up by friction; the wall
     reaches the adiabatic recovery temperature T_aw = T(1 + sqrt(Pr)(gamma-1)/2 M^2). Validation case. */
  FS.ssFlatPlate = function () {
    const sk = base(), Lp = 0.05, H = 0.02;
    set(L(sk, [-0.005, 0], [0, 0]), "slip"); L(sk, [0, 0], [Lp, 0]);
    set(L(sk, [Lp, 0], [Lp, H]), "outlet"); set(L(sk, [Lp, H], [-0.005, H]), "inlet"); set(L(sk, [-0.005, H], [-0.005, 0]), "inlet");
    sk.mesh.wallRefine = 0.1;
    return gas(sk, { M: 2, p: 1000, T: 220, viscous: true, cfl: 0.7, maxIter: 20000 }, { h: 1.2 * mm });
  };
  /* 10. Sod's shock tube (time-accurate): a diaphragm at the middle of a tube bursts; a shock runs into the low
     pressure gas, an expansion fan into the high pressure gas, with a contact surface between. Exact solution known. */
  FS.ssSod = function () {
    const sk = base(), [b, r, t, l] = FS.rectangle(sk, 0, 0, 1, 0.04); for (const e of [b, r, t, l]) set(e, "slip");
    gas(sk, { M: 0, p: 10000, T: 10000 / (0.125 * 287.05), init: { type: "riemann", x0: 0.5, left: { rho: 1, u: 0, v: 0, p: 1e5 }, right: { rho: 0.125, u: 0, v: 0, p: 1e4 } } },
      { h: 0.004, showField: "rho", transient: { on: true, tEnd: 0.2 / Math.sqrt(1e5), frames: 60 } });
    return sk;
  };
  /* 11. Oblique shock on a 10-degree wedge at Mach 2 (exact theta-beta-M solution). */
  FS.ssWedge = function () {
    const sk = base(), th = 10 * D2R, x1 = 0.3, x2 = 1.0, y2 = (x2 - x1) * Math.tan(th);
    set(L(sk, [0, 0], [x1, 0]), "slip"); set(L(sk, [x1, 0], [x2, y2]), "slip");
    set(L(sk, [x2, y2], [x2, 0.8]), "outlet"); set(L(sk, [x2, 0.8], [0, 0.8]), "inlet"); set(L(sk, [0, 0.8], [0, 0]), "inlet");
    return gas(sk, { M: 2, p: 1e5, T: 300 }, { h: 0.014, showField: "p" });
  };
  /* 12. Prandtl-Meyer expansion round a 10-degree corner at Mach 2 (exact). */
  FS.ssExpansion = function () {
    const sk = base(), th = 10 * D2R;
    set(L(sk, [0, 0], [0.3, 0]), "slip"); set(L(sk, [0.3, 0], [1.0, -0.7 * Math.tan(th)]), "slip");
    set(L(sk, [1.0, -0.7 * Math.tan(th)], [1.0, 0.6]), "outlet"); set(L(sk, [1.0, 0.6], [0, 0.6]), "inlet"); set(L(sk, [0, 0.6], [0, 0]), "inlet");
    return gas(sk, { M: 2, p: 1e5, T: 300 }, { h: 0.014, showField: "mach" });
  };
  /* 13. Mach 3 wind tunnel with a forward-facing step (Woodward & Colella, 1984), time-accurate: a bow shock forms
     ahead of the step, reflects off the walls and a Mach stem and slip line develop. */
  FS.ssStep = function () {
    const sk = base();
    set(L(sk, [0, 0], [0.6, 0]), "slip"); set(L(sk, [0.6, 0], [0.6, 0.2]), "slip"); set(L(sk, [0.6, 0.2], [3, 0.2]), "slip");
    set(L(sk, [3, 0.2], [3, 1]), "outlet"); set(L(sk, [3, 1], [0, 1]), "slip"); set(L(sk, [0, 1], [0, 0]), "inlet");
    const a = Math.sqrt(1.4 * 287.05 * 300);
    return gas(sk, { M: 3, p: 1e5, T: 300 }, { h: 0.028, showField: "rho", transient: { on: true, tEnd: +(4 / a).toPrecision(4), frames: 50 } });
  };
  /* 14. A Mach 2 shock diffracting over a backward step (time-accurate): the shock bends round the corner, the
     flow separates and rolls up into a vortex. */
  FS.ssDiffraction = function () {
    const sk = base();
    set(L(sk, [0, 0.5], [0.5, 0.5]), "slip"); set(L(sk, [0.5, 0.5], [0.5, 0]), "slip"); set(L(sk, [0.5, 0], [1.5, 0]), "slip");
    set(L(sk, [1.5, 0], [1.5, 1]), "outlet"); set(L(sk, [1.5, 1], [0, 1]), "slip"); set(L(sk, [0, 1], [0, 0.5]), "inlet");
    const a = Math.sqrt(1.4 * 287.05 * 300);
    return gas(sk, { M: 0, p: 1e5, T: 300, init: { type: "shock", Ms: 2, x0: 0.4 } }, { h: 0.01, showField: "schlieren", transient: { on: true, tEnd: +(0.9 / (2 * a)).toPrecision(4), frames: 60 } });
  };

  const X = (name, about, make, cat) => ({ name, about, make, cat });
  FS.SUPERSONIC = [
    X("Rifle bullet at Mach 2.5", "7.62 mm spitzer with a boat tail, sea level, axisymmetric (inviscid): attached bow shock, expansion, boat-tail shock, base wake.", () => FS.ssBullet(), "Projectiles & re-entry"),
    X("Re-entry capsule at Mach 5", "Apollo-shaped 3.9 m capsule, heat shield first, 50 km altitude, axisymmetric (forebody): detached bow shock and the hot shock layer.", () => FS.ssCapsule(), "Projectiles & re-entry"),
    X("Sphere at Mach 3", "10 mm sphere (front half), axisymmetric: bow-shock stand-off (compare with Billig's correlation).", () => FS.ssSphere(), "Projectiles & re-entry"),
    X("Blunted sphere-cone at Mach 4", "15° cone with a 5 mm nose radius, axisymmetric: the bow shock bends back towards a conical shock.", () => FS.ssSphereCone(), "Projectiles & re-entry"),
    X("Diamond airfoil at Mach 2", "Double-wedge wing section, 6 % thick, 2° angle of attack: shocks and expansion fans (compare with shock-expansion theory).", () => FS.ssDiamond(), "Aircraft parts"),
    X("Biconvex airfoil at Mach 2.5", "Circular-arc wing section, 5 % thick, 3°: continuous expansion along the chord (compare with Ackeret theory).", () => FS.ssBiconvex(), "Aircraft parts"),
    X("Two-ramp intake surface at Mach 2.5", "Two 7° ramps: two oblique shocks merge ahead of the intake.", () => FS.ssRamp(), "Aircraft parts"),
    X("Laminar compression corner at Mach 3 (viscous)", "10° ramp at 30 km: the shock separates the laminar boundary layer (shock / boundary-layer interaction).", () => FS.ssCompressionCorner(), "Aircraft parts"),
    X("Supersonic flat plate at Mach 2 (viscous)", "Laminar boundary layer heated by friction: skin friction and adiabatic wall temperature.", () => FS.ssFlatPlate(), "Aircraft parts"),
    X("Sod shock tube (transient)", "The diaphragm bursts: shock, contact surface and expansion fan (exact solution known). Press Play.", () => FS.ssSod(), "Classic validation cases"),
    X("Oblique shock on a wedge, Mach 2", "10° wedge: shock angle and pressure ratio (exact θ-β-M relation).", () => FS.ssWedge(), "Classic validation cases"),
    X("Prandtl–Meyer expansion, Mach 2", "Flow turning round a 10° corner (exact).", () => FS.ssExpansion(), "Classic validation cases"),
    X("Mach 3 forward-facing step (transient)", "Woodward–Colella wind tunnel: bow shock, reflections, Mach stem. Press Play.", () => FS.ssStep(), "Classic validation cases"),
    X("Shock diffraction over a step (transient)", "A Mach 2 shock bends round a corner and rolls up a vortex. Shown as schlieren; press Play.", () => FS.ssDiffraction(), "Classic validation cases"),
  ];
})(FS);
