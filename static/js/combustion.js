/* Copyright (c) 2026 Ryan Liu. All rights reserved. Multiphysics Studio Student - proprietary; see LICENSE.md.
   Copying, redistributing or reselling this file or the app is prohibited without written permission. */
/* combustion.js - combustion and propulsion examples for the reacting-flow solver (reacting.js): flames for energy,
   jet engines, rockets, scramjets, detonations and pulse jets. Geometry in metres; axisymmetric models are drawn in
   the upper half plane with the axis on y = 0. Each example carries the numbers the solver reports and the
   reference values it is checked against (docs/combustion). */
var FS = (typeof FS !== "undefined") ? FS : {};
(function (FS) {
  "use strict";
  const mm = 1e-3;
  const base = () => { const sk = FS.newSketch({ system: "si", over: {} }); sk.regionDefaults.outer = FS.matCopy(FS.matById("air")); sk.regionDefaults.inner = FS.matCopy(FS.matById("void")); return sk; };
  const L = (sk, a, b) => sk.add(new FS.Line(a, b));
  const path = (sk, P) => { const out = []; for (let i = 0; i + 1 < P.length; i++) out.push(L(sk, P[i], P[i + 1])); return out; };
  const inlet = (e, stream) => { e.bc.flow = "inlet"; e.bc.stream = stream; e.bc.flowVal = [stream.V || 0, 0]; return e; };
  const outlet = (e) => { e.bc.flow = "outlet"; return e; };
  const slip = (e) => { e.bc.flow = "slip"; return e; };
  const react = (sk, rc, extra) => { Object.assign(sk.physics, { solveHeat: false, solveFlow: true, g: 0, react: Object.assign({ on: true, p: 101325, T: 298.15, viscous: true, axisym: false, cfl: 0.7, maxIter: 4000, thicken: rc.turb ? 1 : "auto" }, rc), showField: "T", display: { overlay: "none" } }, extra || {}); return sk; };
  const zone = (sk, a, b, h) => sk.mesh.zones.push({ type: "rect", a, b, h });

  /* 1. A flame in a closed tube: methane-air at phi = 1 is lit at the closed end. The burnt gas expands about 7.4 times
     and pushes the fresh gas ahead, so the flame runs down the tube at (rho_u / rho_b) S_L, about 2.8 m/s, for a
     laminar burning velocity S_L = 0.378 m/s (the speed it eats into the fresh gas). */
  FS.cbTube = function () {
    const sk = base(), Lx = 20 * mm, H = 1.6 * mm;
    L(sk, [0, 0], [0, H]); slip(L(sk, [0, 0], [Lx, 0])); slip(L(sk, [0, H], [Lx, H])); outlet(L(sk, [Lx, 0], [Lx, H]));
    return react(sk, { fuel: "CH4", fill: { phi: 1, T: 298.15 }, init: [{ a: [0, 0], b: [3 * mm, H], mix: "burnt", T: 2225 }], report: ["front"], probe: [15 * mm, 0.8 * mm] },
      { h: 0.8 * mm, transient: { on: true, tEnd: 0.005, frames: 50 } });
  };
  /* 2. V-gutter flame holder (afterburners, ramjets, industrial duct burners): Jet-A / air at phi = 0.8 and 400 K enters
     at 60 m/s, far faster than any flame can travel. The wake behind the gutter recirculates hot products, which keep
     relighting the mixture; the flame spreads out from the gutter edges in a turbulent shear layer. Symmetric half. */
  FS.cbGutter = function (fuel) {
    const sk = base(), H = 40 * mm, Lx = 200 * mm, xa = 40 * mm, xb = 58 * mm, w = 10 * mm, Tu = fuel === "NH3" || fuel === "CH4" ? 298.15 : 400;
    inlet(L(sk, [0, 0], [0, H]), { V: 60, phi: fuel === "NH3" ? 1 : 0.8, T: Tu, mix: fuel === "NH3" ? 1 : 0.8 });
    L(sk, [0, H], [Lx, H]); outlet(L(sk, [Lx, H], [Lx, 0]));
    slip(L(sk, [0, 0], [xa, 0])); path(sk, [[xa, 0], [xb, w], [xb, 0]]); slip(L(sk, [xb, 0], [Lx, 0]));
    zone(sk, [xa - 5 * mm, 0], [Lx, 22 * mm], 2 * mm);
    const phi = fuel === "NH3" ? 1 : 0.8;
    return react(sk, { fuel: fuel || "JetA", T: Tu, Tgas: Tu, turb: { l: 2.5 * mm }, ebu: 4, fill: { phi, T: Tu, u: 60 }, init: [{ a: [xb, 0], b: [Lx, 12 * mm], mix: "burnt", phi, T: 1900, u: 30 }], ign: { a: [xb, 0], b: [xb + 25 * mm, 8 * mm], T: 2000 }, ignIter: 500, report: ["dpt"] }, { h: 4 * mm });
  };
  /* 3. Gas-turbine can combustor (aero engine), planar slice: compressor air at 700 K and 1 MPa. The primary zone burns
     Jet-A near stoichiometric behind a dump step; wall holes downstream add dilution air, which cools the gas to a
     temperature the turbine blades can survive. Reports burnt fraction, exit temperature, pattern factor
     (T_max - T_mean) / (T_mean - T_in), total-pressure loss and the thermal-NO emission index. */
  FS.cbCombustor = function () {
    const sk = base(), Hi = 12 * mm, H = 40 * mm, xs = 20 * mm, xh = 90 * mm, dh = 6 * mm, xc = 190 * mm, xt = 225 * mm, ht = 4.2 * mm;
    inlet(L(sk, [0, 0], [0, Hi]), { G: 200, phi: 0.9, T: 700 });                       // primary air + fuel from the swirler
    L(sk, [0, Hi], [xs, Hi]); L(sk, [xs, Hi], [xs, H]);                                   // dump step (dome)
    L(sk, [xs, H], [xh, H]); inlet(L(sk, [xh, H], [xh + dh, H]), { G: 224, mix: "air", T: 700, dir: [0, -1] });   // dilution hole
    L(sk, [xh + dh, H], [xc, H]);
    const P = []; for (let i = 0; i <= 10; i++) { const t = i / 10; P.push([xc + t * (xt - xc), ht + (H - ht) * 0.5 * (1 + Math.cos(Math.PI * t))]); } path(sk, P);   // into the turbine nozzle
    outlet(L(sk, [xt, ht], [xt, 0])); slip(L(sk, [0, 0], [xt, 0]));                     // centre line of the can
    zone(sk, [xs - 5 * mm, 0], [150 * mm, H], 2.4 * mm);
    return react(sk, { fuel: "JetA", p: 1e6, T: 700, Tgas: 700, pGas: 1e6, fill: { phi: 0.9, mix: "burnt", T: 1900, p: 1e6 }, init: [{ a: [0, 0], b: [xs, Hi], phi: 0.9, T: 700, u: 40 }], turb: { l: 3 * mm }, ebu: 4, ign: { a: [xs, Hi], b: [xs + 30 * mm, H - 4 * mm], T: 2200 }, ignIter: 500, report: ["pattern", "dpt", "no"] }, { h: 5 * mm });
  };
  /* 4. Rocket engine, methane / oxygen (methalox): a coaxial injector feeds gaseous oxygen in the core and methane in the
     annulus at O/F = 3.4. They mix and burn in the chamber; the converging-diverging nozzle chokes at the throat, which
     sets the chamber pressure, and expands the gas to Mach 3 or so. Axisymmetric. Reports thrust, specific impulse
     and characteristic velocity c* = p_c A_t / mdot (compare with the equilibrium rocket calculation). */
  FS.cbRocket = function () {
    const sk = base(), Rc = 20 * mm, Lc = 60 * mm, Rt = 9 * mm, xt = 85 * mm, Re = 12 * mm, xe = 115 * mm;
    // injector face: rings of oxygen and methane separated by thin posts (a multi-element coaxial injector, cut in half)
    const rings = [[0, 4, "oxid"], [4.5, 6, "fuel"], [7, 11, "oxid"], [11.5, 13, "fuel"], [14, 18, "oxid"]];
    let y = 0; for (const [a, b, m] of rings) { if (a > y) L(sk, [0, y * mm], [0, a * mm]); inlet(L(sk, [0, a * mm], [0, b * mm]), { G: m === "oxid" ? 122 : 136, mix: m, T: 300 }); y = b; }
    L(sk, [0, y * mm], [0, Rc]);
    const P = [[0, Rc], [Lc, Rc]]; for (let i = 1; i <= 12; i++) { const t = i / 12; P.push([Lc + t * (xt - Lc), Rt + (Rc - Rt) * 0.5 * (1 + Math.cos(Math.PI * t))]); }
    for (let i = 1; i <= 14; i++) { const t = i / 14; P.push([xt + t * (xe - xt), Rt + (Re - Rt) * Math.sin(0.5 * Math.PI * t) ** 0.8]); }
    path(sk, P); outlet(L(sk, [xe, Re], [xe, 0])); L(sk, [0, 0], [xe, 0]);
    zone(sk, [0, 0], [xt + 10 * mm, Rc], 1.3 * mm);
    return react(sk, { fuel: "CH4", oxid: "O2", axisym: true, p: 101325, T: 300, Tgas: 300, pGas: 7e5, fill: { mix: "burnt", phi: 1.08, T: 3250, p: 7.1e5 }, turb: { l: 1.5 * mm, xmax: Lc }, ebu: 4, ign: { a: [5 * mm, 0], b: [Lc, Rc], T: 3000 }, ignIter: 400, maxIter: 2500, cfl: 0.6, report: ["thrust", "cstar"], rocket: { OF: 3.7, At: Math.PI * Rt * Rt, eps: (Re / Rt) ** 2, pcAt: [Lc * 0.7, 2 * mm] } }, { h: 2.5 * mm, showField: "mach" });
  };
  /* 5. Scramjet combustor: air from the inlet arrives at Mach 2.5, 1100 K and 1 bar (flight at about Mach 7). Hydrogen
     is injected through a wall slot at sonic speed and burns while the flow stays supersonic; a cavity behind the
     injector holds a pocket of hot gas that anchors the flame. Planar. */
  FS.cbScramjet = function () {
    const sk = base(), H = 25 * mm, Lx = 300 * mm, xi = 40 * mm, wi = 2 * mm, xc = 70 * mm, Lcv = 40 * mm, D = 10 * mm, ang = 3 * Math.PI / 180;
    inlet(L(sk, [0, 0], [0, H]), { V: 2.5 * Math.sqrt(1.4 * 287 * 1100), mix: "air", T: 1100, p: 1e5 });
    L(sk, [0, H], [Lx, H + (Lx) * Math.tan(ang)]); outlet(L(sk, [Lx, H + Lx * Math.tan(ang)], [Lx, 0]));
    L(sk, [0, 0], [xi, 0]); inlet(L(sk, [xi, 0], [xi + wi, 0]), { u: 0, v: 1200, mix: "fuel", T: 300, p: 3e5 });
    path(sk, [[xi + wi, 0], [xc, 0], [xc, -D], [xc + Lcv, -D], [xc + Lcv + D, 0], [Lx, 0]]);
    zone(sk, [xi - 5 * mm, -D], [200 * mm, 14 * mm], 1.4 * mm);
    return react(sk, { fuel: "H2", p: 1e5, T: 1100, Tgas: 1100, turb: { l: 1.5 * mm }, ebu: 4, ign: { a: [xc, -D], b: [xc + Lcv, 0], T: 2000 }, ignIter: 300, cfl: 0.6, maxIter: 3500 }, { h: 3.5 * mm, showField: "mach" });
  };
  /* 6. Detonation tube: hydrogen-air at phi = 1, 1 atm, 298 K. A strong spark at the closed end starts a shock; the
     shock heats the gas enough to burn it within microseconds, and the burning drives the shock: a detonation running
     at the Chapman-Jouguet speed, about 1970 m/s (pulse-detonation and rotating-detonation engines use this). */
  FS.cbDetonation = function () {
    const sk = base(), Lx = 0.4, H = 4 * mm;
    L(sk, [0, 0], [0, H]); slip(L(sk, [0, 0], [Lx, 0])); slip(L(sk, [0, H], [Lx, H])); L(sk, [Lx, 0], [Lx, H]);
    return react(sk, { fuel: "H2", viscous: false, thicken: 1, qScale: "cj", fill: { phi: 1, T: 298.15 }, init: [{ a: [0, 0], b: [10 * mm, H], mix: "burnt", T: 3000, p: 4e6 }], probe: [0.3, 2 * mm], report: ["front"], cfl: 0.5 },
      { h: 1.4 * mm, showField: "p", transient: { on: true, tEnd: 1.7e-4, frames: 60 } });
  };
  /* 7. Valved pulse jet (not in the example list: with one global step and no wall heat loss the coarse transient
     overshoots the relight temperature; Play Mode's lumped pulse jet, funcomb.js, shows the cycle instead).
     Propane-air enters through reed valves from the intake; each explosion closes the valves and
     blows gas out of the long tail pipe, whose inertia then pulls the chamber pressure below ambient: the valves open,
     fresh charge comes in, meets hot gas left inside and ignites. The cycle repeats at a frequency set by the tail-pipe
     acoustics (close to a / 4L of the hot gas). Axisymmetric. */
  FS.cbPulsejet = function () {
    const sk = base(), Rc = 25 * mm, Lc = 80 * mm, Rp = 11 * mm, Lp = 320 * mm, xc = Lc + 25 * mm;
    inlet(L(sk, [0, 0], [0, 14 * mm]), { valve: true, p0: 101325 * 1.0, T0: 298.15, phi: 1.0, T: 298.15 });
    path(sk, [[0, 14 * mm], [0, Rc], [Lc, Rc], [xc, Rp], [xc + Lp, Rp]]); outlet(L(sk, [xc + Lp, Rp], [xc + Lp, 0])); L(sk, [0, 0], [xc + Lp, 0]);
    return react(sk, { fuel: "C3H8", axisym: true, viscous: false, thicken: 1, turb: null, fill: { mix: "burnt", T: 1500 }, init: [{ a: [0, 0], b: [Lc, Rc], phi: 1, T: 700, p: 101325 }], probe: [Lc / 2, 5 * mm], report: ["thrust"], cfl: 0.7 },
      { h: 4.5 * mm, showField: "T", transient: { on: true, tEnd: 0.024, frames: 80 } });
  };
  /* 8. Hydrogen jet burner (clean energy): hydrogen from a 4 mm slot at 50 m/s mixes with a slow air co-flow and
     burns as a lifted diffusion flame. Hydrogen makes no CO2; its flame is hot, so thermal NO forms where the gas
     stays above about 1800 K (field "NO formation"). Planar, symmetric half. CFL 0.4: the light, fast hydrogen jet
     and the ignition pressure pulse need the smaller pseudo-time step. */
  FS.cbH2Burner = function () {
    const sk = base(), b = 2 * mm, H = 30 * mm, Lx = 200 * mm, lip = 1 * mm;
    inlet(L(sk, [0, 0], [0, b]), { V: 50, mix: "fuel", T: 300 }); L(sk, [0, b], [0, b + lip]); inlet(L(sk, [0, b + lip], [0, H]), { V: 8, mix: "air", T: 300 });
    slip(L(sk, [0, H], [Lx, H])); outlet(L(sk, [Lx, H], [Lx, 0])); slip(L(sk, [0, 0], [Lx, 0]));
    zone(sk, [0, 0], [150 * mm, 12 * mm], 1.2 * mm);
    return react(sk, { fuel: "H2", T: 300, Tgas: 300, turb: { l: 1 * mm }, ebu: 4, cfl: 0.4, ign: { a: [3 * mm, 0], b: [20 * mm, 5 * mm], T: 1800 }, ignIter: 400, report: ["no"] }, { h: 4 * mm });
  };

  const X = (name, about, make, cat) => ({ name, about, make, cat });
  FS.COMBUSTION = [
    X("Flame in a closed tube (transient)", "Methane-air lit at the closed end: the burnt gas expands 7.4 times and pushes the flame down the tube at about 2.8 m/s (laminar burning velocity 0.378 m/s). Press Play.", () => FS.cbTube(), "Flames for energy"),
    X("V-gutter flame holder (afterburner)", "Jet-A / air at 60 m/s: the wake of a V-shaped bluff body recirculates hot gas and holds a turbulent flame. Symmetric half.", () => FS.cbGutter("JetA"), "Jet engines"),
    X("Gas-turbine combustor", "Aero-engine can at 1 MPa, 700 K: primary zone behind a dump step, dilution jets, exit temperature, pattern factor and thermal NO.", () => FS.cbCombustor(), "Jet engines"),
    X("Rocket engine (methalox)", "Coaxial methane / oxygen injector, chamber and bell nozzle: chamber pressure, c*, thrust and specific impulse. Axisymmetric.", () => FS.cbRocket(), "Rockets"),
    X("Scramjet combustor", "Mach 2.5 air at 1100 K, sonic hydrogen injection and a cavity flame holder: supersonic combustion.", () => FS.cbScramjet(), "Scramjets & detonations"),
    X("Detonation tube (transient)", "Hydrogen-air: a strong spark starts a detonation running at the Chapman-Jouguet speed, about 1970 m/s. Press Play.", () => FS.cbDetonation(), "Scramjets & detonations"),
    X("Hydrogen jet burner and NO", "A hydrogen slot jet in an air co-flow: carbon-free flame; see where thermal NO forms. Symmetric half.", () => FS.cbH2Burner(), "Flames for energy"),
    X("Ammonia flame holder", "The V-gutter burner on ammonia (a carbon-free fuel): it burns five times slower than methane, so the flame is long and close to blowing off.", () => FS.cbGutter("NH3"), "Flames for energy"),
  ];
})(FS);
if (typeof module !== "undefined") module.exports = FS;
