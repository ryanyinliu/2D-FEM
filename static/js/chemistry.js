/* Copyright (c) 2026 Ryan Liu. All rights reserved. Multiphysics Studio Student - proprietary; see LICENSE.md.
   Copying, redistributing or reselling this file or the app is prohibited without written permission. */
/* chemistry.js - 2-D reaction-diffusion of several chemical species (Multiphysics Studio Student Chemistry Lab).

   For every species i, in the liquid and gas areas of the sketch:
       dC_i/dt = div(D_i grad C_i) + R_i(C_1..C_n, T) + S_i(x, y)
   C_i [mol/m³] concentration, D_i [m²/s] diffusion coefficient (from the area's solvent and temperature),
   R_i = sum_r nu_ir (r_f - r_r) net reaction rate (mass action, Arrhenius k(T)), S_i [mol/(m³·s)] area source.

   Discretisation (FEM): the app's P2 triangle mesh is split into four linear (P1) triangles per element, so every
   mesh node carries a concentration. Lumped (diagonal) mass, so
     - the total amount sum_i M_i C_i is conserved exactly by diffusion with zero-flux walls,
     - reactions are local to a node: the per-node problem is small and is solved exactly in its reaction
       extents (C = C_old + N xi), which keeps every linear invariant (atoms, charge) to round-off,
     - backward Euler diffusion with a lumped mass is positivity preserving on non-obtuse triangles.
   Time integration (cfg.scheme):
     "bdf2" (default) - fully coupled implicit: diffusion and reactions together, variable-step BDF2 (second
       order, L-stable; the first step and any step after a change by the brush is backward Euler). Newton's
       method on all species at all nodes at once; each linear solve is GMRES preconditioned by a sparse LU of
       the coupled Jacobian, kept for as many Newton iterations and time steps as it still works. A step that
       does not converge is halved; where BDF2 would dip below zero by more than a millionth of the largest
       concentration, the step is redone with backward Euler.
     "be" - the same coupled solve with backward Euler (first order, positivity preserving).
     "split" - Strang operator splitting: half a step of reactions (implicit at every node, Newton on the
       reaction extents, which keeps every element and the charge to round-off), a full step of diffusion,
       half a step of reactions. Cheap, and exact in the limit of one very fast reaction (acid meets base),
       but first-order wrong where several reactions of very different speed meet a sharp front
       (CO2 + caustic: +54 % HCO3- after 10 s at a 1 s step, see the verification report).
   Stiff reactions (H+ + OH-, k = 1.4e8 m³/(mol·s)) are stable at any time step with every scheme.

   Boundary conditions per edge and species (edge.bc.chem): zero flux (default: walls, solids), fixed
   concentration (Dirichlet), inward flux, mass transfer km (C_inf - C) (Robin), and periodic edge pairs.
   Areas: initial concentration and a constant source per species (sk.regions[k].chem), and a temperature.
   Solids and empty areas are impermeable.

   Bookkeeping: per species, moles in through edges, made by reactions, added by sources and injections,
   and any amount removed by clipping a negative value; the balance error is reported for every run.

   Public API (works on its own, without the app's UI):
     const s = new FS.ChemSolver(mesh, sketch)                        // sketch.physics.chem holds the set-up
     s.addSpecies(name, diffusivity, initialField)                    // number | {water, air} | library id
     s.addReaction(reactantsMap, productsMap, kForward, kReverse, activationEnergy, opts)
     s.setBoundaryCondition(edgeOrNodes, type, value, species)        // "zero" | "fixed" | "flux" | "transfer" | "periodic"
     s.injectSource(x, y, radius, speciesIndex, amount)               // amount in mol per metre of depth
     s.init(); s.step(dt); s.getConcentrationBuffer(i)                // node values (Float64Array, NaN outside)
     await s.solve()                                                  // the whole transient run, saving frames
*/
var FS = (typeof FS !== "undefined") ? FS : {};
(function (FS) {
  "use strict";
  const RGAS = 8.314462618, NA = 6.02214076e23, LMOL = 1e-3;   // L/mol -> m³/mol
  const yieldNow = () => new Promise((r) => (typeof setImmediate !== "undefined" ? setImmediate(r) : setTimeout(r, 0)));

  /* ------------------------------------------------------------------ data library (real values) */
  FS.CHEM_SRC = {
    CRC: "CRC Handbook of Chemistry and Physics, 97th ed.: diffusion coefficients at infinite dilution in water, 25 °C",
    CUS: "E. L. Cussler, Diffusion: Mass Transfer in Fluid Systems, 3rd ed. (Cambridge, 2009): gases dissolved in water, 25 °C",
    MAS: "W. J. Massman, Atmos. Environ. 32 (1998) 1111: gases in air at 1 atm, 0 °C, scaled to 25 °C with (T/273.15)^1.81",
    CUL: "C. T. Culbertson, S. C. Jacobson, J. M. Ramsey, Talanta 56 (2002) 365: fluorescein in water, 25 °C",
    PIN: "B. R. W. Pinsent, L. Pearson, F. J. W. Roughton, Trans. Faraday Soc. 52 (1956) 1512: log10 k = 13.635 - 2895/T (L/(mol·s))",
    EIG: "M. Eigen, L. De Maeyer (1955); M. Eigen, Angew. Chem. Int. Ed. 3 (1964) 1: H+ + OH- recombination, k = 1.4e11 L/(mol·s); Kw = 1.0e-14 M², ΔH = 55.8 kJ/mol",
    JPL: "J. B. Burkholder et al., Chemical Kinetics and Photochemical Data for Use in Atmospheric Studies, JPL Publ. 19-5 (2019): k = 3.0e-12 exp(-1500/T) cm³/(molecule·s)",
    CO3: "Eigen et al. (fast HCO3- + OH-, ~6e9 L/(mol·s)); reverse from Ka2 = 4.69e-11 M and Kw = 1.0e-14 M² at 25 °C",
    HYD: "K. S. Johnson, Limnol. Oceanogr. 27 (1982) 849: CO2 hydration k ≈ 0.037 1/s at 25 °C; reverse from K1 = 4.45e-7 M",
    SAP: "Typical teaching-laboratory value for ethyl acetate saponification (k ≈ 0.11 L/(mol·s) at 25 °C, Ea ≈ 41 kJ/mol; ±15 %)",
    USR: "User defined",
  };
  const G25 = Math.pow(298.15 / 273.15, 1.81);   // Massman's 0 °C values -> 25 °C
  // id, formula (display), name, D in water [m²/s], D in air [m²/s], source
  const SP = [
    ["H+", "H+", "Hydrogen ion", 9.311e-9, null, "CRC"], ["OH-", "OH-", "Hydroxide ion", 5.273e-9, null, "CRC"],
    ["Na+", "Na+", "Sodium ion", 1.334e-9, null, "CRC"], ["K+", "K+", "Potassium ion", 1.957e-9, null, "CRC"],
    ["Cl-", "Cl-", "Chloride ion", 2.032e-9, null, "CRC"], ["Ca2+", "Ca2+", "Calcium ion", 0.792e-9, null, "CRC"],
    ["Mg2+", "Mg2+", "Magnesium ion", 0.706e-9, null, "CRC"], ["NH4+", "NH4+", "Ammonium ion", 1.957e-9, null, "CRC"],
    ["HCO3-", "HCO3-", "Bicarbonate ion", 1.185e-9, null, "CRC"], ["CO32-", "CO3 2-", "Carbonate ion", 0.923e-9, null, "CRC"],
    ["NO3-", "NO3-", "Nitrate ion", 1.902e-9, null, "CRC"], ["SO42-", "SO4 2-", "Sulfate ion", 1.065e-9, null, "CRC"],
    ["I-", "I-", "Iodide ion", 2.045e-9, null, "CRC"], ["CH3COO-", "CH3COO-", "Acetate ion", 1.089e-9, null, "CRC"],
    ["CO2", "CO2", "Carbon dioxide", 1.92e-9, 0.1381e-4 * G25, "CUS|MAS"], ["O2", "O2", "Oxygen", 2.10e-9, 0.1820e-4 * G25, "CUS|MAS"],
    ["N2", "N2", "Nitrogen", 1.88e-9, null, "CUS"], ["H2", "H2", "Hydrogen", 4.50e-9, null, "CUS"],
    ["NH3", "NH3", "Ammonia", 1.64e-9, 0.1978e-4 * G25, "CUS|MAS"], ["H2O", "H2O", "Water vapour", null, 0.2178e-4 * G25, "MAS"],
    ["O3", "O3", "Ozone", null, 0.1444e-4 * G25, "MAS"], ["NO", "NO", "Nitric oxide", null, 0.1802e-4 * G25, "MAS"],
    ["NO2", "NO2", "Nitrogen dioxide", null, 0.1361e-4 * G25, "MAS"], ["SO2", "SO2", "Sulfur dioxide", null, 0.1089e-4 * G25, "MAS"],
    ["CO", "CO", "Carbon monoxide", null, 0.1807e-4 * G25, "MAS"], ["CH4", "CH4", "Methane", null, 0.1952e-4 * G25, "MAS"],
    ["glucose", "C6H12O6", "Glucose", 0.673e-9, null, "CRC"], ["sucrose", "C12H22O11", "Sucrose", 0.5226e-9, null, "CRC"],
    ["urea", "CH4N2O", "Urea", 1.382e-9, null, "CRC"], ["ethanol", "C2H5OH", "Ethanol", 1.24e-9, null, "CRC"],
    ["EtOAc", "CH3COOC2H5", "Ethyl acetate", 1.00e-9, null, "CRC"], ["fluorescein", "C20H12O5", "Fluorescein (dye)", 0.425e-9, null, "CUL"],
  ];
  FS.CHEM_SPECIES = SP.map(([id, f, name, Dw, Da, src]) => ({ id, formula: f, name, Dw, Da, src }));
  FS.chemSpecies = (id) => FS.CHEM_SPECIES.find((s) => s.id === id || s.formula === id) || null;

  // reactions: k at Tref = 298.15 K in L/mol and s (converted to SI on use); Ea [J/mol]; kr: reverse
  FS.CHEM_REACTIONS = [
    { id: "co2_oh", eq: "CO2 + OH- -> HCO3-", name: "CO₂ absorbed by hydroxide", kf: 8.42e3, Ea: 55.4e3, src: "PIN",
      note: "The fast step of CO₂ capture in caustic (NaOH) solution; the classic A + B → C." },
    { id: "hco3_oh", eq: "HCO3- + OH- <=> CO32-", name: "Bicarbonate + hydroxide ⇌ carbonate (+ water)", kf: 6.0e9, kr: 6.0e9 / 4690, Ea: 0, src: "CO3",
      note: "Water is the solvent and is left out; equilibrium constant Ka2/Kw = 4.69e3 L/mol." },
    { id: "neut", eq: "H+ + OH- <=> ", name: "Neutralisation H⁺ + OH⁻ ⇌ H₂O", kf: 1.4e11, kr: 1.4e11 * 1e-14, Ea: 0, EaR: 55.8e3, src: "EIG",
      note: "One of the fastest reactions known (diffusion controlled). The reverse is water's self-ionisation, k_r = k_f·Kw (zero order)." },
    { id: "co2_hyd", eq: "CO2 <=> HCO3- + H+", name: "CO₂ hydration ⇌ HCO₃⁻ + H⁺ (slow, in neutral water)", kf: 0.037, kr: 0.037 / 4.45e-7, Ea: 0, src: "HYD",
      note: "CO₂ + H₂O → H₂CO₃ → HCO₃⁻ + H⁺ lumped (water left out): why carbonated water turns acidic in seconds." },
    { id: "no_o3", eq: "NO + O3 -> NO2 + O2", name: "Ozone titration NO + O₃ → NO₂ + O₂ (air)", kf: 3.0e-12 * 1e-3 * NA * Math.exp(-1500 / 298.15), Ea: 1500 * RGAS, src: "JPL",
      note: "Why ozone is low next to busy roads: exhaust NO eats O₃." },
    { id: "sapon", eq: "EtOAc + OH- -> CH3COO- + ethanol", name: "Saponification of ethyl acetate", kf: 0.112, Ea: 41.4e3, src: "SAP",
      note: "The standard reactor-engineering teaching reaction (second order)." },
  ];

  /* ------------------------------------------------------------------ formulas and equations */
  const SUB = "₀₁₂₃₄₅₆₇₈₉", SUP = { "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹", "+": "⁺", "-": "⁻" };
  // charge: a trailing sign with an optional magnitude ("Ca2+", "CO3 2-", "CO3^2-", "SO4--")
  function splitCharge(f) {
    const s = String(f).trim();
    let m = s.match(/^(.*?)(?:\s+|\^)(\d*)([+-])$/);                      // "CO3 2-", "CO3^2-", "Na +"
    if (m && m[1]) return { body: m[1], z: (m[3] === "+" ? 1 : -1) * (m[2] ? +m[2] : 1) };
    m = s.match(/^(.*?)(\d)([+-])$/);                                      // "Ca2+", "SO42-" (but "HCO3-", "NH4+": a count)
    if (m && (/^[A-Z][a-z]?$/.test(m[1]) || /\d$/.test(m[1]))) return { body: m[1], z: (m[3] === "+" ? 1 : -1) * +m[2] };
    m = s.match(/^(.*?)([+-]+)$/);                                         // "OH-", "SO4--"
    if (m && m[1]) return { body: m[1], z: (m[2][0] === "+" ? 1 : -1) * m[2].length };
    return { body: s, z: 0 };
  }
  FS.chemPretty = function (f) {
    const { body, z } = splitCharge(f); if (!/^[A-Z(]/.test(body) || /\s/.test(body)) return String(f);
    const b = body.replace(/(\d+)/g, (d) => d.split("").map((c) => SUB[+c]).join(""));
    return b + (z ? (Math.abs(z) > 1 ? String(Math.abs(z)).split("").map((c) => SUP[c]).join("") : "") + (z > 0 ? "⁺" : "⁻") : "");
  };
  // element counts of a formula (with parentheses) and its charge; null if it is not a formula (a name such as "glucose")
  FS.chemAtoms = function (f) {
    const sp = FS.chemSpecies(f); const src = sp ? sp.formula : f; const { body, z } = splitCharge(src);
    if (!/^[A-Z(][A-Za-z0-9()]*$/.test(body)) return null;
    const stack = [{}]; let i = 0;
    while (i < body.length) {
      const c = body[i];
      if (c === "(") { stack.push({}); i++; continue; }
      if (c === ")") { i++; let n = ""; while (/\d/.test(body[i] || "")) n += body[i++]; const top = stack.pop(), k = n ? +n : 1; for (const el in top) stack[stack.length - 1][el] = (stack[stack.length - 1][el] || 0) + top[el] * k; continue; }
      const m = body.slice(i).match(/^([A-Z][a-z]?)(\d*)/); if (!m) return null;
      stack[stack.length - 1][m[1]] = (stack[stack.length - 1][m[1]] || 0) + (m[2] ? +m[2] : 1); i += m[0].length;
    }
    if (stack.length !== 1) return null;
    return { el: stack[0], z };
  };
  /* "2 H2 + O2 -> 2 H2O", "A + B <=> C", "H+ + OH- <=> " (nothing: the solvent) -> { r: {name: nu}, p: {name: nu}, rev } */
  FS.chemParse = function (eq) {
    const s = String(eq || "").replace(/→/g, "->").replace(/⇌|↔|⇄/g, "<=>").replace(/⟶/g, "->");
    const m = s.match(/^(.*?)(<=>|<->|->|=>|=)(.*)$/); if (!m) throw new Error("Write the reaction with an arrow, e.g. CO2 + OH- -> HCO3-  (use <=> for a reversible reaction)");
    const side = (t) => { const out = {}; const parts = t.trim() ? t.split(/\s+\+\s+/) : [];
      for (let p of parts) { p = p.trim(); if (!p) continue; const mm = p.match(/^(\d+(?:\.\d+)?)\s*(\S.*)$/) && !/^\d+[+-]$/.test(p) ? p.match(/^(\d+(?:\.\d+)?)\s*(\S.*)$/) : null;
        const nu = mm ? +mm[1] : 1, name = (mm ? mm[2] : p).trim(); if (!name) throw new Error(`Missing species after "${p}"`); if (!(nu > 0)) throw new Error(`Bad coefficient in "${p}"`);
        out[name] = (out[name] || 0) + nu; }
      return out; };
    const r = side(m[1]), p = side(m[3]), rev = m[2] === "<=>" || m[2] === "<->" || m[2] === "=";
    if (!Object.keys(r).length) throw new Error("A reaction needs at least one reactant");
    return { r, p, rev };
  };
  // atom and charge balance (species that are not formulas are skipped; water may be the solvent and left out)
  FS.chemBalance = function (R) {
    const tot = {}; let unknown = [];
    for (const [side, sg] of [[R.r, -1], [R.p, 1]]) for (const [nm, nu] of Object.entries(side)) {
      const a = FS.chemAtoms(nm); if (!a) { unknown.push(nm); continue; }
      for (const [el, n] of Object.entries(a.el)) tot[el] = (tot[el] || 0) + sg * nu * n; tot["charge"] = (tot["charge"] || 0) + sg * nu * a.z;
    }
    const off = Object.entries(tot).filter(([, v]) => Math.abs(v) > 1e-9);
    // a missing water (solvent) explains an imbalance of exactly 2 H : 1 O
    const water = off.length && off.every(([el]) => el === "H" || el === "O") && Math.abs((tot.H || 0) - 2 * (tot.O || 0)) < 1e-9;
    return { ok: !off.length || water, water: !!water && off.length > 0, off, unknown };
  };
  // k for a reaction of overall order n: from L, mol, s to SI (m³, mol, s)
  FS.chemKtoSI = (k, order) => k * Math.pow(LMOL, order - 1);   // order 0: M/s -> mol/(m³ s) is x1000
  FS.chemKunit = (order) => order === 1 ? "1/s" : order === 0 ? "M/s" : order === 2 ? "L/(mol·s)" : `(L/mol)^${+(order - 1).toFixed(2)}/s`;

  /* temperature dependence of D: liquids by Stokes-Einstein, D ~ T/mu(T) with water's viscosity (Vogel);
     gases by D ~ T^1.81 (Massman) */
  const muW = (T) => 2.414e-5 * Math.pow(10, 247.8 / (T - 140));
  FS.chemD = function (sp, solvent, T) {
    const D25 = solvent === "air" ? (sp.Da != null ? sp.Da : sp.D) : (sp.Dw != null ? sp.Dw : sp.D);
    if (!(D25 > 0)) return null;
    return solvent === "air" ? D25 * Math.pow(T / 298.15, 1.81) : D25 * (T / 298.15) * muW(298.15) / muW(T);
  };
  // which solvent an area is: gases -> air-like, liquids -> water-like
  FS.chemSolventOf = (mat) => (mat && (mat.cat === "Gases" || (mat.kind === "fluid" && +mat.rho > 0 && +mat.rho < 30))) ? "air" : "water";

  /* the model's chemistry set-up, filled with defaults: sk.physics.chem =
     { on, species: [{ name, lib?, Dw?, Da?, C0 }], reactions: [{ eq, kf, kr, Ea, EaR, Tref, orders?, lib? }],
       T, tEnd, dt, every, scheme: "bdf2" | "be" | "split", theta (split only) } */
  FS.chemConfig = function (sk) {
    const c = Object.assign({ on: false, species: [], reactions: [], T: 298.15, tEnd: 60, dt: 0.5, every: 1, theta: 1 }, (sk.physics && sk.physics.chem) || {});
    return c;
  };

  /* ------------------------------------------------------------------ the solver */
  class ChemSolver {
    constructor(mesh, sk, log) {
      this.m = mesh; this.sk = sk; this.log = log || (() => {});
      this.chemical = true; this.history = true; this.cancel = false; this.flow = false; this.heat = false; this.info = {}; this.warnings = []; this.nframes = 1; this.t = 0; this.frame = 0;
      this.cfg = FS.chemConfig(sk); this.sp = []; this.rx = []; this.bcs = []; this.pending = [];
      for (const s of this.cfg.species) this.addSpecies(s.name, s, s.C0 || 0, true);
      for (const r of this.cfg.reactions) { const P = FS.chemParse(r.eq); this.addReaction(P.r, P.p, r.kf, P.rev ? (r.kr || 0) : 0, r.Ea || 0, { EaR: r.EaR || 0, Tref: r.Tref || 298.15, orders: r.orders, ordersR: r.ordersR, unitsL: true, eq: r.eq }); }
    }
    /* ---- API */
    // diffusivity: m²/s (any solvent), { water, air } in m²/s, or a library species (then "name" may be its id)
    addSpecies(name, diffusivity, initialField, fromCfg) {
      const lib = FS.chemSpecies(diffusivity && diffusivity.lib || name);
      let Dw = null, Da = null;
      if (typeof diffusivity === "number") Dw = Da = diffusivity;
      else if (diffusivity && typeof diffusivity === "object") { Dw = diffusivity.Dw != null ? +diffusivity.Dw : diffusivity.water != null ? +diffusivity.water : null; Da = diffusivity.Da != null ? +diffusivity.Da : diffusivity.air != null ? +diffusivity.air : null; }
      if (Dw == null && lib) Dw = lib.Dw; if (Da == null && lib) Da = lib.Da;
      if (!(Dw > 0) && !(Da > 0)) throw new Error(`Species ${name}: no diffusion coefficient (choose a library species or enter D)`);
      this.sp.push({ name: String(name), Dw, Da, init: initialField == null ? 0 : initialField, lib: lib ? lib.id : null });
      if (!fromCfg) this.built = false;
      return this.sp.length - 1;
    }
    index(name) { const k = this.sp.findIndex((s) => s.name === name || s.lib === name || (FS.chemSpecies(name) && s.lib === FS.chemSpecies(name).id)); return k; }
    /* reactantsMap / productsMap: { name or index: stoichiometric coefficient }. kForward, kReverse in SI (m³, mol, s)
       unless opts.unitsL (L, mol, s). With opts.Tref the k values are at Tref: k(T) = k_ref exp(-Ea/R (1/T - 1/Tref));
       without it kForward is the pre-exponential factor A of k = A exp(-Ea/(R T)). Species named "H2O" that are
       not defined are the solvent: left out of the rate law. opts.orders: rate-law orders (default = coefficients). */
    addReaction(reactantsMap, productsMap, kForward, kReverse, activationEnergy, opts) {
      opts = opts || {};
      const side = (M, what) => { const out = []; for (const [k, nu] of Object.entries(M || {})) { const j = /^\d+$/.test(k) && this.sp[+k] ? +k : this.index(k);
          if (j < 0) { if (/^H2O$/.test(k)) continue; throw new Error(`Reaction ${opts.eq || ""}: ${what} "${k}" is not one of the species (add it first)`); } out.push([j, +nu]); } return out; };
      const R = side(reactantsMap, "reactant"), P = side(productsMap, "product");
      if (!R.length && !P.length) throw new Error("A reaction needs species");
      const ordF = R.map(([j, nu]) => [j, opts.orders && opts.orders[this.sp[j].name] != null ? +opts.orders[this.sp[j].name] : nu]);
      const ordR = P.map(([j, nu]) => [j, opts.ordersR && opts.ordersR[this.sp[j].name] != null ? +opts.ordersR[this.sp[j].name] : nu]);
      const nF = ordF.reduce((a, b) => a + b[1], 0), nR = ordR.reduce((a, b) => a + b[1], 0);
      const kf = opts.unitsL ? FS.chemKtoSI(+kForward || 0, nF) : +kForward || 0, kr = opts.unitsL ? FS.chemKtoSI(+kReverse || 0, nR) : +kReverse || 0;
      this.rx.push({ R, P, ordF, ordR, kf, kr, Ea: +activationEnergy || 0, EaR: +opts.EaR || 0, Tref: opts.Tref || null, eq: opts.eq || "" });
      this.built = false; return this.rx.length - 1;
    }
    // edgeOrNodes: a sketch entity id, an entity, or an array of node indices; type: zero | fixed | flux | transfer | periodic
    setBoundaryCondition(edgeOrNodes, type, value, species) { this.bcs.push({ where: edgeOrNodes, type, value, species }); this.built = false; }
    // amount [mol per metre of depth] spread evenly over the nodes within the radius (or the nearest node)
    injectSource(x, y, radius, i, amount) { this.pending.push({ x, y, r: radius, i, amount }); }
    getConcentrationBuffer(i) { this.ensure(); const out = new Float64Array(this.m.n2).fill(NaN), C = this.C[i]; for (let v = 0; v < this.m.n2; v++) { const d = this.dmap[v]; if (d >= 0) out[v] = C[d]; } return out; }
    area() { if (this._area == null) { let a = 0; for (let k = 0; k < this.nn; k++) a += this.Ml[k]; this._area = a; } return this._area; }
    totals() { this.ensure(); return this.C.map((C) => { let s = 0; for (let k = 0; k < this.nn; k++) s += this.Ml[k] * C[k]; return s; }); }

    /* ---- set-up */
    rateK(r, T, rev) {
      const k = rev ? r.kr : r.kf, Ea = rev ? r.EaR : r.Ea; if (!k) return 0; if (!Ea) return k;
      return r.Tref ? k * Math.exp(-Ea / RGAS * (1 / T - 1 / r.Tref)) : k * Math.exp(-Ea / (RGAS * T));
    }
    ensure() { if (!this.built) this.build(); }
    build() {
      const m = this.m, sk = this.sk, cfg = this.cfg; let R = null; try { R = FS.regions(sk); } catch (e) { R = null; }
      if (!this.sp.length) throw new Error("Add at least one species (Physics → Species)");
      const nt = m.nt, act = new Int8Array(nt), solv = new Array(nt), Te = new Float64Array(nt), areaChem = new Array(nt);
      let na = 0;
      for (let e = 0; e < nt; e++) {
        const f = R ? R.faces[m.reg[e]] : null; if (R && (!f || f.kind !== "fluid")) continue;
        act[e] = 1; na++; solv[e] = f ? FS.chemSolventOf(f.mat) : "water";
        const ra = f && f.assigned >= 0 && sk.regions && sk.regions[f.assigned] ? sk.regions[f.assigned].chem || null : null;
        areaChem[e] = ra; Te[e] = ra && +ra.T > 0 ? +ra.T : +cfg.T || 298.15;
      }
      if (!na) throw new Error("No liquid or gas area: chemistry needs a fluid area (tap inside an area in Setup and choose water, air or another fluid)");
      // node numbering (periodic pairs share a number)
      const par = new Int32Array(m.n2); for (let v = 0; v < m.n2; v++) par[v] = v;
      const find = (v) => { while (par[v] !== v) { par[v] = par[par[v]]; v = par[v]; } return v; };
      const used = new Int8Array(m.n2); for (let e = 0; e < nt; e++) if (act[e]) for (let k = 0; k < 6; k++) used[m.conn[6 * e + k]] = 1;
      const edgeNodes = (id) => { const s = new Set(); for (let b = 0; b < m.nb; b++) if (m.bTag[b] === id) for (let a = 0; a < 3; a++) s.add(m.bNodes[3 * b + a]); return Array.from(s).filter((v) => used[v]); };
      const bcList = [];   // { nodes, type, val per species | null, species (index or -1 = all) }
      for (const e of sk.entities) { const c = e.bc && e.bc.chem; if (!c) continue;
        if (c.per && c.per.with != null && !c.per.partner) bcList.push({ ent: e, type: "periodic", with: +c.per.with });
        for (const [nm, q] of Object.entries(c.sp || {})) { const j = this.index(nm); if (j < 0 || !q || !q.t || q.t === "zero") continue; bcList.push({ ent: e, type: q.t, species: j, v: +q.v || 0, km: +q.km || 0 }); } }
      for (const b of this.bcs) { const ent = typeof b.where === "number" ? sk.byId(b.where) : b.where && b.where.id != null ? b.where : null;
        const sps = b.species == null ? this.sp.map((_, j) => j) : [typeof b.species === "number" ? b.species : this.index(b.species)];
        if (b.type === "periodic") { bcList.push({ ent, type: "periodic", with: b.value && b.value.id != null ? b.value.id : +b.value }); continue; }
        for (const j of sps) bcList.push({ ent, nodes: Array.isArray(b.where) ? b.where : null, type: b.type, species: j, v: typeof b.value === "object" && b.value ? +b.value.v || 0 : +b.value || 0, km: b.value && b.value.km ? +b.value.km : 0 }); }
      for (const b of bcList) if (b.type === "periodic") {
        const A = b.ent, B = sk.byId(b.with); if (!A || !B) continue;
        const na2 = edgeNodes(A.id), nb2 = edgeNodes(B.id), mid = (ns) => ns.reduce((a, v) => [a[0] + m.X[2 * v] / ns.length, a[1] + m.X[2 * v + 1] / ns.length], [0, 0]);
        const ca = mid(na2), cb = mid(nb2), tx = cb[0] - ca[0], ty = cb[1] - ca[1], L = Math.max(A.length ? A.length() : 1, 1e-12);
        if (na2.length !== nb2.length) throw new Error(`Periodic edges #${A.id} and #${B.id} have different meshes (${na2.length} and ${nb2.length} nodes): give both the same element size`);
        for (const v of nb2) { let best = -1, bd = Infinity; for (const u of na2) { const d = Math.hypot(m.X[2 * u] + tx - m.X[2 * v], m.X[2 * u + 1] + ty - m.X[2 * v + 1]); if (d < bd) { bd = d; best = u; } }
          if (bd > 1e-6 * L) throw new Error(`Periodic edges #${A.id} and #${B.id} do not line up (node ${(bd / L * 100).toFixed(2)} % of the length off): they must be parallel, equally long and meshed alike`);
          const ra = find(best), rb = find(v); if (ra !== rb) par[rb] = ra; }
      }
      const dmap = new Int32Array(m.n2).fill(-1); let nn = 0;
      for (let v = 0; v < m.n2; v++) if (used[v] && find(v) === v) dmap[v] = nn++;
      for (let v = 0; v < m.n2; v++) if (used[v] && dmap[v] < 0) dmap[v] = dmap[find(v)];
      // P1 sub-triangles: (v0, m01, m20), (m01, v1, m12), (m20, m12, v2), (m01, m12, m20); conn: v0 v1 v2 m01 m12 m20
      const SUBT = [[0, 3, 5], [3, 1, 4], [5, 4, 2], [3, 4, 5]], Ml = new Float64Array(nn), Tn = new Float64Array(nn), Tw = new Float64Array(nn);
      const tri = [], triE = []; let negArea = 0;
      for (let e = 0; e < nt; e++) { if (!act[e]) continue; for (const s of SUBT) { const a = m.conn[6 * e + s[0]], b = m.conn[6 * e + s[1]], c = m.conn[6 * e + s[2]];
        const ar = 0.5 * ((m.X[2 * b] - m.X[2 * a]) * (m.X[2 * c + 1] - m.X[2 * a + 1]) - (m.X[2 * c] - m.X[2 * a]) * (m.X[2 * b + 1] - m.X[2 * a + 1]));
        if (!(Math.abs(ar) > 0)) { negArea++; continue; }
        tri.push(a, b, c); triE.push(e); for (const v of [a, b, c]) { Ml[dmap[v]] += Math.abs(ar) / 3; Tn[dmap[v]] += Te[e] * Math.abs(ar); Tw[dmap[v]] += Math.abs(ar); } } }
      for (let k = 0; k < nn; k++) Tn[k] /= Tw[k] || 1;
      Object.assign(this, { act, solv, Te, areaChem, dmap, nn, Ml, Tn, tri: Int32Array.from(tri), triE: Int32Array.from(triE), R, bcList });
      // sparsity (shared by all species)
      const adj = Array.from({ length: nn }, () => new Set());
      for (let t = 0; t < tri.length; t += 3) for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) adj[dmap[tri[t + i]]].add(dmap[tri[t + j]]);
      const p = new Int32Array(nn + 1); for (let k = 0; k < nn; k++) p[k + 1] = p[k] + adj[k].size;
      const ii = new Int32Array(p[nn]); for (let k = 0; k < nn; k++) { const a = Array.from(adj[k]).sort((x, y) => x - y); ii.set(a, p[k]); }
      this.csc = { p, i: ii };
      // fill-reducing order: nested dissection on node coordinates
      const xy = new Float64Array(2 * nn); for (let v = 0; v < m.n2; v++) { const d = dmap[v]; if (d >= 0) { xy[2 * d] = m.X[2 * v]; xy[2 * d + 1] = m.X[2 * v + 1]; } }
      this.q = Int32Array.from(FS.nestedDissection ? FS.nestedDissection(xy, adj.map((s, k) => Int32Array.from(Array.from(s).filter((x) => x !== k))), 4) : Array.from({ length: nn }, (_, k) => k));
      // per species: stiffness K (CSC values), boundary terms, fixed nodes, sources
      const pos = (col, row) => { let lo = p[col], hi = p[col + 1] - 1; while (lo <= hi) { const mid = (lo + hi) >> 1; if (ii[mid] === row) return mid; if (ii[mid] < row) lo = mid + 1; else hi = mid - 1; } return -1; };
      this.S = []; this.K = []; this.fix = []; this.fixV = []; this.Rb = []; this.Rc = []; this.Bq = []; this.Dmax = 0;
      const missingD = new Set();
      for (let j = 0; j < this.sp.length; j++) {
        const sp = this.sp[j], Kx = new Float64Array(ii.length), Dcache = new Map();
        const Dof = (e) => { const key = this.solv[e] + "|" + this.Te[e]; if (Dcache.has(key)) return Dcache.get(key);
          let D = FS.chemD(sp, this.solv[e], this.Te[e]); if (D == null) { missingD.add(`${sp.name} in ${this.solv[e] === "air" ? "gas" : "liquid"}`); D = FS.chemD(sp, this.solv[e] === "air" ? "water" : "air", this.Te[e]) || 1e-9; }
          Dcache.set(key, D); return D; };
        for (let t = 0, n = 0; t < this.tri.length; t += 3, n++) {
          const e = this.triE[n], a = this.tri[t], b = this.tri[t + 1], c = this.tri[t + 2], D = Dof(e); this.Dmax = Math.max(this.Dmax, D);
          const x1 = m.X[2 * a], y1 = m.X[2 * a + 1], x2 = m.X[2 * b], y2 = m.X[2 * b + 1], x3 = m.X[2 * c], y3 = m.X[2 * c + 1];
          const ar2 = (x2 - x1) * (y3 - y1) - (x3 - x1) * (y2 - y1), A = Math.abs(ar2) / 2;
          const bx = [y2 - y3, y3 - y1, y1 - y2], by = [x3 - x2, x1 - x3, x2 - x1], nd = [a, b, c];
          for (let r = 0; r < 3; r++) for (let s2 = 0; s2 < 3; s2++) { const k = pos(dmap[nd[s2]], dmap[nd[r]]); Kx[k] += D * (bx[r] * bx[s2] + by[r] * by[s2]) / (4 * A); }
        }
        this.K.push(Kx);
        const fix = new Int8Array(nn), fixV = new Float64Array(nn), Rb = new Float64Array(nn), Rc = new Float64Array(nn), Bq = new Float64Array(nn);
        for (const b of bcList) { if (b.species !== j || b.type === "periodic") continue;
          if (b.nodes) { for (const v of b.nodes) { const d = dmap[v]; if (d >= 0 && b.type === "fixed") { fix[d] = 1; fixV[d] = b.v; } } continue; }
          if (!b.ent) continue;
          for (let q = 0; q < m.nb; q++) { if (m.bTag[q] !== b.ent.id) continue; const nd3 = [m.bNodes[3 * q], m.bNodes[3 * q + 1], m.bNodes[3 * q + 2]]; if (!nd3.every((v) => used[v])) continue;
            for (const [u, w] of [[nd3[0], nd3[1]], [nd3[1], nd3[2]]]) { const L = Math.hypot(m.X[2 * u] - m.X[2 * w], m.X[2 * u + 1] - m.X[2 * w + 1]);
              for (const v of [u, w]) { const d = dmap[v];
                if (b.type === "fixed") { fix[d] = 1; fixV[d] = b.v; }
                else if (b.type === "flux") Bq[d] += b.v * L / 2;
                else if (b.type === "transfer") { Rb[d] += b.km * L / 2; Rc[d] += b.km * b.v * L / 2; } } } } }
        this.fix.push(fix); this.fixV.push(fixV); this.Rb.push(Rb); this.Rc.push(Rc); this.Bq.push(Bq);
        // area sources [mol/(m³ s)] -> lumped nodal rates [mol/(m s)]
        const Sn = new Float64Array(nn);
        for (let t = 0, n = 0; t < this.tri.length; t += 3, n++) { const ac = this.areaChem[this.triE[n]], sv = ac && ac.S ? +ac.S[sp.name] || 0 : 0; if (!sv) continue;
          const a = this.tri[t], b = this.tri[t + 1], c = this.tri[t + 2], A = Math.abs((m.X[2 * b] - m.X[2 * a]) * (m.X[2 * c + 1] - m.X[2 * a + 1]) - (m.X[2 * c] - m.X[2 * a]) * (m.X[2 * b + 1] - m.X[2 * a + 1])) / 2;
          for (const v of [a, b, c]) Sn[dmap[v]] += sv * A / 3; }
        this.S.push(Sn);
      }
      if (missingD.size) this.warn(`No diffusion coefficient for ${Array.from(missingD).join(", ")}: the value in the other solvent is used`);
      if (negArea) this.warn(`${negArea} degenerate sub-triangles skipped`);
      // obtuse angles: the lumped scheme is positivity preserving only on non-obtuse meshes; count positive off-diagonals
      let pos2 = 0; const K0 = this.K[0]; for (let col = 0; col < nn; col++) for (let k = p[col]; k < p[col + 1]; k++) if (ii[k] !== col && K0[k] > 1e-12 * Math.abs(K0[p[col]] || 1)) pos2++;
      this.info.obtuse = pos2 / 2;
      // reactions per node: rate constants at the node temperature
      this.kf = this.rx.map((r) => { const a = new Float64Array(nn); for (let k = 0; k < nn; k++) a[k] = this.rateK(r, this.Tn[k], false); return a; });
      this.kr = this.rx.map((r) => { const a = new Float64Array(nn); for (let k = 0; k < nn; k++) a[k] = this.rateK(r, this.Tn[k], true); return a; });
      // net stoichiometry N[species][reaction]
      this.N = this.sp.map(() => new Float64Array(this.rx.length));
      this.rx.forEach((r, k) => { for (const [j, nu] of r.R) this.N[j][k] -= nu; for (const [j, nu] of r.P) this.N[j][k] += nu; });
      this.built = true; this.F = []; this.Fkey = [];
      if (!this.C) this.initial();
    }
    // initial concentrations: area values (sk.regions[k].chem.C0), else the species' initial field
    initial() {
      const m = this.m, nn = this.nn; this.C = this.sp.map(() => new Float64Array(nn));
      for (let j = 0; j < this.sp.length; j++) {
        const sp = this.sp[j], C = this.C[j], w = new Float64Array(nn);
        for (let t = 0, n = 0; t < this.tri.length; t += 3, n++) {
          const e = this.triE[n], ac = this.areaChem[e]; let val = null;
          if (ac && ac.C0 && ac.C0[sp.name] != null && ac.C0[sp.name] !== "") val = +ac.C0[sp.name];
          for (const v of [this.tri[t], this.tri[t + 1], this.tri[t + 2]]) {
            const d = this.dmap[v], x = m.X[2 * v], y = m.X[2 * v + 1];
            const f = val != null ? val : typeof sp.init === "function" ? +sp.init(x, y) || 0 : sp.init && sp.init.length === m.n2 ? +sp.init[v] || 0 : +sp.init || 0;
            C[d] += f; w[d] += 1;
          }
        }
        for (let k = 0; k < nn; k++) C[k] = w[k] ? C[k] / w[k] : 0;
        const fx = this.fix[j]; for (let k = 0; k < nn; k++) if (fx[k]) C[k] = this.fixV[j][k];
      }
      this._area = null; this.t = 0; this.bal = this.sp.map(() => ({ start: 0, edges: 0, react: 0, src: 0, inj: 0, clip: 0 }));
      const T0 = this.totals(); T0.forEach((v, j) => { this.bal[j].start = v; });
      this.clipped = 0; this.stepCount = 0;
    }
    warn(msg) { if (!this.warnings.includes(msg)) { this.warnings.push(msg); this.log("  ⚠ " + msg); } }

    /* ---- time stepping */
    step(dt) {
      this.ensure();
      if (!(dt > 0)) return;
      const hmax = +this.cfg.dtMax > 0 ? +this.cfg.dtMax : dt, n = Math.max(1, Math.ceil(dt / hmax - 1e-9)), h = dt / n;
      const scheme = this.scheme();
      for (let s = 0; s < n; s++) {
        if (this.pending.length) this.hist2 = null;      // the state jumps: the two-step history no longer applies
        this.applyInjections();
        if (scheme === "split") {
          if (this.rx.length) this.react(h / 2);
          this.diffuse(h);
          if (this.rx.length) this.react(h / 2);
        } else this.stepCoupled(h, scheme === "bdf2", 0);
        this.t += h; this.stepCount++;
      }
      this.cache = {}; this.view = null;   // fields derived from C (pH, rates, evaluate) are recomputed from the new state
      this.checkBalance();
    }
    applyInjections() {
      if (!this.pending.length) return; const m = this.m;
      for (const q of this.pending.splice(0)) {
        const j = typeof q.i === "number" ? q.i : this.index(q.i); if (j < 0 || !(q.amount)) continue;
        let nodes = []; for (let v = 0; v < m.n2; v++) { const d = this.dmap[v]; if (d < 0) continue; if (Math.hypot(m.X[2 * v] - q.x, m.X[2 * v + 1] - q.y) <= q.r) nodes.push(d); }
        nodes = Array.from(new Set(nodes)).filter((d) => !this.fix[j][d]);
        if (!nodes.length) { let best = -1, bd = Infinity; for (let v = 0; v < m.n2; v++) { const d = this.dmap[v]; if (d < 0 || this.fix[j][d]) continue; const dd = Math.hypot(m.X[2 * v] - q.x, m.X[2 * v + 1] - q.y); if (dd < bd) { bd = dd; best = d; } } if (best < 0) continue; nodes = [best]; }
        let area = 0; for (const d of nodes) area += this.Ml[d];
        let amt = q.amount; if (amt < 0) { let have = 0; for (const d of nodes) have += this.Ml[d] * this.C[j][d]; amt = Math.max(amt, -have); }   // removing: no more than is there
        if (amt < 0) { let have = 0; for (const d of nodes) have += this.Ml[d] * this.C[j][d]; const f = have > 0 ? 1 + amt / have : 1; for (const d of nodes) this.C[j][d] *= f; }
        else for (const d of nodes) this.C[j][d] += amt / area;
        this.bal[j].inj += amt;
      }
    }
    // node-local implicit reactions over h; exact conservation of every linear invariant (C = C0 + N xi)
    react(h) {
      const ns = this.sp.length, nr = this.rx.length, c0 = new Float64Array(ns), out = new Float64Array(ns), made = new Float64Array(ns);
      // absolute tolerance: a millionth of the largest concentration in the model (tiny traces need no accuracy of their own)
      let cg = 0; for (let j = 0; j < ns; j++) { const C = this.C[j]; for (let k = 0; k < this.nn; k++) if (C[k] > cg) cg = C[k]; }
      this.atol = Math.max(cg, 1e-30) * (this.cfg.atol || 1e-6);
      for (let k = 0; k < this.nn; k++) {
        let any = false; for (let j = 0; j < ns; j++) { c0[j] = this.C[j][k]; }
        for (let r = 0; r < nr; r++) if (this.kf[r][k] || this.kr[r][k]) { any = true; break; }
        if (!any) continue;
        if (this.fixAll && this.fixAll[k]) continue;
        this.reactAdaptive(c0, h, k, out, 0);
        for (let j = 0; j < ns; j++) { if (this.fix[j][k]) continue; made[j] += this.Ml[k] * (out[j] - c0[j]); this.C[j][k] = out[j]; }
      }
      for (let j = 0; j < ns; j++) this.bal[j].react += made[j];
    }
    rates(c, k, rf, rr) {
      for (let r = 0; r < this.rx.length; r++) { const R = this.rx[r]; let a = this.kf[r][k], b = this.kr[r][k];
        if (a) for (const [j, o] of R.ordF) a *= o === 1 ? Math.max(c[j], 0) : Math.pow(Math.max(c[j], 0), o);
        if (b) for (const [j, o] of R.ordR) b *= o === 1 ? Math.max(c[j], 0) : Math.pow(Math.max(c[j], 0), o);
        rf[r] = a; rr[r] = b; }
    }
    /* accuracy: one backward-Euler step against two half steps; their difference estimates the error. Too large:
       halve. Otherwise Richardson extrapolation 2 y(h/2) - y(h) (second order; a linear combination, so the atom
       and charge invariants still hold exactly), unless it would make a concentration negative. */
    reactAdaptive(c0, h, k, out, depth) {
      const ns = this.sp.length, P = (this._pa || (this._pa = []))[depth] || (this._pa[depth] = { full: new Float64Array(ns), mid: new Float64Array(ns), half: new Float64Array(ns) }), full = P.full, mid = P.mid, half = P.half;   // scratch per depth (no garbage)
      // negligible change (below the absolute tolerance): one explicit step in the extents, if it stays positive
      if (depth === 0) {
        const nr = this.rx.length, rf = this.rfB || (this.rfB = new Float64Array(nr)), rr = this.rrB || (this.rrB = new Float64Array(nr));
        this.rates(c0, k, rf, rr); let mx = 0, ok = true;
        for (let j = 0; j < ns; j++) { let d = 0; for (let r = 0; r < nr; r++) d += this.N[j][r] * (rf[r] - rr[r]); d *= h; full[j] = c0[j] + d; if (Math.abs(d) > mx) mx = Math.abs(d); if (full[j] < 0) ok = false; }
        if (mx < 1e-3 * this.atol && ok) { out.set(full); return; }
      }
      this.reactNode(c0, h, k, full, 0);
      let same = true; for (let j = 0; j < ns; j++) if (full[j] !== c0[j]) { same = false; break; }
      if (same) { out.set(full); return; }
      this.reactNode(c0, h / 2, k, mid, 0); this.reactNode(mid, h / 2, k, half, 0);
      let scale = 1e-30, err = 0; for (let j = 0; j < ns; j++) { scale = Math.max(scale, Math.abs(c0[j]), Math.abs(half[j])); err = Math.max(err, Math.abs(half[j] - full[j])); }
      if (err > (this.cfg.rtol || 1e-4) * scale + (this.atol || 0) && depth < (this.cfg.maxSub || 3)) { this.reactAdaptive(c0, h / 2, k, mid, depth + 1); this.reactAdaptive(mid, h / 2, k, out, depth + 1); return; }
      let neg = false; for (let j = 0; j < ns; j++) { out[j] = 2 * half[j] - full[j]; if (out[j] < 0) neg = true; }
      if (neg) out.set(half);
    }
    reactNode(c0, h, k, out, depth) {
      const ns = this.sp.length, nr = this.rx.length, N = this.N;
      const W = (this._pn || (this._pn = []))[depth] || (this._pn[depth] = { xi: new Float64Array(nr), c: new Float64Array(ns), rf: new Float64Array(nr), rr: new Float64Array(nr), J: new Float64Array(nr * nr), F: new Float64Array(nr), dxi: new Float64Array(nr), dc: new Float64Array(ns), A: new Float64Array(nr * nr), b: new Float64Array(nr) });
      const xi = W.xi, c = W.c, rf = W.rf, rr = W.rr; xi.fill(0);
      let scale = 1e-30; for (let j = 0; j < ns; j++) scale = Math.max(scale, Math.abs(c0[j]));
      const setC = () => { for (let j = 0; j < ns; j++) { let s = c0[j]; for (let r = 0; r < nr; r++) s += N[j][r] * xi[r]; c[j] = s; } };
      // quick exit: nothing reacts appreciably over h
      setC(); this.rates(c, k, rf, rr); let mx = 0; for (let r = 0; r < nr; r++) mx = Math.max(mx, Math.abs(rf[r] - rr[r]));
      if (mx * h < 1e-16 * scale) { out.set(c0); return true; }
      const J = W.J, F = W.F, dxi = W.dxi, dc = W.dc;
      let ok = false;
      for (let it = 0; it < 60; it++) {
        setC(); this.rates(c, k, rf, rr);
        for (let r = 0; r < nr; r++) F[r] = xi[r] - h * (rf[r] - rr[r]);
        // Jacobian dF_r/dxi_q = delta_rq - h * sum_j (d(rf_r - rr_r)/dc_j) N_jq
        J.fill(0);
        for (let r = 0; r < nr; r++) { J[r * nr + r] = 1; const R = this.rx[r];
          for (const [jj, o] of R.ordF) { if (!rf[r] && !(o > 0 && this.kf[r][k])) continue; const cj = Math.max(c[jj], 1e-300); let d;
            if (rf[r] > 0) d = o * rf[r] / cj; else { d = this.kf[r][k] * (o === 1 ? 1 : 0); for (const [j2, o2] of R.ordF) if (j2 !== jj) d *= Math.pow(Math.max(c[j2], 0), o2); }
            for (let q = 0; q < nr; q++) J[r * nr + q] -= h * d * N[jj][q]; }
          for (const [jj, o] of R.ordR) { if (!rr[r] && !(o > 0 && this.kr[r][k])) continue; const cj = Math.max(c[jj], 1e-300); let d;
            if (rr[r] > 0) d = o * rr[r] / cj; else { d = this.kr[r][k] * (o === 1 ? 1 : 0); for (const [j2, o2] of R.ordR) if (j2 !== jj) d *= Math.pow(Math.max(c[j2], 0), o2); }
            for (let q = 0; q < nr; q++) J[r * nr + q] += h * d * N[jj][q]; } }
        // solve J dxi = -F (Gaussian elimination with partial pivoting; nr is small)
        const A = W.A, b = W.b; A.set(J); for (let r = 0; r < nr; r++) b[r] = -F[r];
        for (let col = 0; col < nr; col++) { let pv = col, bv = Math.abs(A[col * nr + col]); for (let r2 = col + 1; r2 < nr; r2++) if (Math.abs(A[r2 * nr + col]) > bv) { bv = Math.abs(A[r2 * nr + col]); pv = r2; }
          if (!(bv > 0)) { A[col * nr + col] = 1e-300; continue; }
          if (pv !== col) { for (let q = 0; q < nr; q++) { const t = A[col * nr + q]; A[col * nr + q] = A[pv * nr + q]; A[pv * nr + q] = t; } const t = b[col]; b[col] = b[pv]; b[pv] = t; }
          for (let r2 = col + 1; r2 < nr; r2++) { const f = A[r2 * nr + col] / A[col * nr + col]; if (!f) continue; for (let q = col; q < nr; q++) A[r2 * nr + q] -= f * A[col * nr + q]; b[r2] -= f * b[col]; } }
        for (let r2 = nr - 1; r2 >= 0; r2--) { let s = b[r2]; for (let q = r2 + 1; q < nr; q++) s -= A[r2 * nr + q] * dxi[q]; dxi[r2] = s / A[r2 * nr + r2]; }
        // fraction to the boundary: no concentration may go below zero
        let alpha = 1;
        for (let j = 0; j < ns; j++) { let s = 0; for (let r = 0; r < nr; r++) s += N[j][r] * dxi[r]; dc[j] = s; if (s < 0 && c[j] + s < 0) alpha = Math.min(alpha, 0.995 * Math.max(c[j], 0) / -s); }
        let stepMax = 0; for (let r = 0; r < nr; r++) { xi[r] += alpha * dxi[r]; } for (let j = 0; j < ns; j++) stepMax = Math.max(stepMax, Math.abs(alpha * dc[j]));
        if (stepMax <= 1e-13 * scale + 1e-300 && alpha === 1) { ok = true; break; }
        if (it > 3 && stepMax <= 1e-11 * scale) { ok = true; break; }
      }
      if (!ok && depth < 10) {   // stiff start: two half steps
        const mid = new Float64Array(ns); this.reactNode(c0, h / 2, k, mid, depth + 1); return this.reactNode(mid, h / 2, k, out, depth + 1);
      }
      setC(); for (let j = 0; j < ns; j++) out[j] = c[j] < 0 && c[j] > -1e-12 * scale ? 0 : c[j];
      if (!ok) this.warn("A reaction step did not fully converge: use a smaller time step");
      return ok;
    }
    // theta scheme: (M + th h A) Cn = (M - (1-th) h A) Co + h (M S + Bq + Rc),  A = K + diag(Rb); fixed nodes held
    diffuse(h) {
      const nn = this.nn, th = this.cfg.theta === 0.5 ? 0.5 : 1, { p, i: ii } = this.csc;
      for (let j = 0; j < this.sp.length; j++) {
        const Kx = this.K[j], fix = this.fix[j], fixV = this.fixV[j], Rb = this.Rb[j], Rc = this.Rc[j], Bq = this.Bq[j], S = this.S[j], Co = this.C[j];
        const key = h + "|" + th;
        if (this.Fkey[j] !== key) {
          const Ax = new Float64Array(Kx.length);
          for (let col = 0; col < nn; col++) for (let k = p[col]; k < p[col + 1]; k++) { const row = ii[k];
            if (fix[row]) { Ax[k] = row === col ? 1 : 0; continue; }
            Ax[k] = th * h * Kx[k] + (row === col ? this.Ml[row] + th * h * Rb[row] : 0); }
          const A = { n: nn, p, i: ii, x: Ax }; this.F[j] = { A, F: FS.luFactor(A, this.q, 0.001) }; this.Fkey[j] = key;
        }
        // right-hand side
        const KCo = th < 1 ? this.mulK(Kx, Co) : null, rhs = new Float64Array(nn);
        for (let k = 0; k < nn; k++) {
          if (fix[k]) { rhs[k] = fixV[k]; continue; }
          rhs[k] = this.Ml[k] * Co[k] + h * (S[k] + Bq[k] + Rc[k]);
          if (th < 1) rhs[k] -= (1 - th) * h * (KCo[k] + Rb[k] * Co[k]);
        }
        const Cn = FS.luSolveRefined(this.F[j].A, this.F[j].F, rhs);
        // bookkeeping: what the fixed nodes supplied, what came through flux / transfer edges, sources
        const KCn = this.mulK(Kx, Cn); let edges = 0, src = 0;
        for (let k = 0; k < nn; k++) {
          const Kth = th * (KCn[k] + Rb[k] * Cn[k]) + (1 - th) * (th < 1 ? KCo[k] + Rb[k] * Co[k] : 0);
          if (fix[k]) edges += this.Ml[k] * (Cn[k] - Co[k]) + h * Kth - h * (S[k] + Bq[k] + Rc[k]);
          edges += h * (Bq[k] + Rc[k]) - h * (th * Rb[k] * Cn[k] + (1 - th) * Rb[k] * Co[k]);
          src += h * S[k];
        }
        this.bal[j].edges += edges; this.bal[j].src += src;
        // negative values: only from non-obtuse-violating meshes or Crank-Nicolson; removed and counted
        let clip = 0, scale = 0; for (let k = 0; k < nn; k++) scale = Math.max(scale, Math.abs(Cn[k]));
        for (let k = 0; k < nn; k++) if (Cn[k] < 0) { if (Cn[k] < -1e-10 * scale) clip += this.Ml[k] * -Cn[k]; Cn[k] = 0; }
        if (clip > 0) { this.bal[j].clip += clip; this.clipped += clip; this.warn(`Negative concentrations of ${this.sp[j].name} were set to zero (${(clip).toExponential(2)} mol/m): use a finer mesh, backward Euler or a smaller time step`); }
        else { /* tiny negatives are round-off: their amount is far below the balance tolerance */ }
        this.C[j] = Cn;
      }
    }
    /* time scheme: "bdf2" (default) and "be" solve diffusion and reactions together (no splitting error);
       "split" is Strang splitting R(h/2) D(h) R(h/2), cheaper but only first-order accurate where fast reactions meet fronts */
    scheme() { const s = this.cfg.scheme; return s === "be" || s === "split" ? s : "bdf2"; }
    /* coupled pattern: unknowns interleaved by node (u[k ns + j]); per species the diffusion stencil, per node a full
       species block for the reaction Jacobian; columns ordered by the nodes' nested dissection */
    cpat() {
      if (this._cp && this._cp.csc === this.csc && this._cp.ns === this.sp.length) return this._cp;
      const ns = this.sp.length, nn = this.nn, { p, i: ii } = this.csc, N = nn * ns;
      let nnz = 0; for (let c = 0; c < nn; c++) nnz += ns * (ns + (p[c + 1] - p[c] - 1));
      const P = new Int32Array(N + 1), I = new Int32Array(nnz), posK = this.sp.map(() => new Int32Array(ii.length)), posB = new Int32Array(nn * ns * ns);
      let ptr = 0;
      for (let c = 0; c < nn; c++) for (let m = 0; m < ns; m++) {
        const col = c * ns + m; P[col] = ptr;
        for (let i = 0; i < ns; i++) { posB[(c * ns + m) * ns + i] = ptr; I[ptr++] = c * ns + i; }
        for (let k = p[c]; k < p[c + 1]; k++) { const r = ii[k]; if (r === c) posK[m][k] = posB[(c * ns + m) * ns + m]; else { posK[m][k] = ptr; I[ptr++] = r * ns + m; } }
      }
      P[N] = ptr;
      const q = new Int32Array(N); for (let t = 0; t < nn; t++) for (let m = 0; m < ns; m++) q[t * ns + m] = this.q[t] * ns + m;
      const fixD = new Uint8Array(N); for (let k = 0; k < nn; k++) for (let j = 0; j < ns; j++) if (this.fix[j][k]) fixD[k * ns + j] = 1;
      return (this._cp = { csc: this.csc, ns, N, P, I, posK, posB, q, fixD });
    }
    // net production rate of every species at node k (and its Jacobian dR_j/dc_m into Jb[j ns + m] when asked)
    nodeR(c, k, R, Jb) {
      const ns = this.sp.length, nr = this.rx.length, N = this.N; R.fill(0); if (Jb) Jb.fill(0);
      for (let r = 0; r < nr; r++) { const X = this.rx[r];
        for (let side = 0; side < 2; side++) {
          const k0 = side ? this.kr[r][k] : this.kf[r][k]; if (!k0) continue;
          const ords = side ? X.ordR : X.ordF, sg = side ? -1 : 1;
          // integer orders: plain mass action (smooth through zero, so Newton converges cleanly; values stay >= 0 up to round-off)
          const cv = (j, o) => (o === 1 ? c[j] : Number.isInteger(o) ? Math.pow(c[j], o) : Math.pow(Math.max(c[j], 0), o));
          let rate = k0; for (const [j, o] of ords) rate *= cv(j, o);
          for (let j = 0; j < ns; j++) if (N[j][r]) R[j] += sg * N[j][r] * rate;
          if (!Jb) continue;
          for (const [m, om] of ords) { let d = k0 * om; for (const [j, o] of ords) { d *= j === m ? (o === 1 ? 1 : cv(j, o - 1)) : cv(j, o); }
            if (d) for (let j = 0; j < ns; j++) if (N[j][r]) Jb[j * ns + m] += sg * N[j][r] * d; }
        }
      }
    }
    /* one coupled implicit step (BDF2 with variable step, or backward Euler), Newton on all nodes and species:
         a M u - b M u0 + c M u_1 + h (K u + Rb u - Bq - Rc - S) - h M R(u) = 0,   fixed nodes: u = value
       Conservation comes from the converged equations, so intermediate Newton iterates may be cut back to stay
       positive. The balance is kept in the scheme's own conservation form (exact to round-off). */
    stepCoupled(h, bdf2, depth) {
      const ns = this.sp.length, nn = this.nn, cp = this.cpat(), N = cp.N, Ml = this.Ml, { p, i: ii } = this.csc;
      const H = bdf2 && this.hist2 && this.hist2.C && this.hist2.ref === this.C[0] ? this.hist2 : null, w = H ? h / H.h : 0;
      const a = H ? (1 + 2 * w) / (1 + w) : 1, b = H ? 1 + w : 1, c = H ? w * w / (1 + w) : 0;
      const u0 = new Float64Array(N), um = new Float64Array(N);
      for (let k = 0; k < nn; k++) for (let j = 0; j < ns; j++) { u0[k * ns + j] = this.C[j][k]; if (H) um[k * ns + j] = H.C[j][k]; }
      const base = new Float64Array(N);   // b M u0 - c M u_1 + h (Bq + Rc + S): the parts that do not depend on u
      let cmax = 1e-30;
      for (let k = 0; k < nn; k++) for (let j = 0; j < ns; j++) { const d = k * ns + j; base[d] = Ml[k] * (b * u0[d] - c * um[d]) + h * (this.Bq[j][k] + this.Rc[j][k] + this.S[j][k]); cmax = Math.max(cmax, Math.abs(u0[d])); }
      for (let j = 0; j < ns; j++) for (let k = 0; k < nn; k++) if (this.fix[j][k]) cmax = Math.max(cmax, Math.abs(this.fixV[j][k]));
      const u = Float64Array.from(u0); for (let k = 0; k < nn; k++) for (let j = 0; j < ns; j++) if (this.fix[j][k]) u[k * ns + j] = this.fixV[j][k];
      // predictor: one cheap split step (positive, conservative, close to the answer) as Newton's starting point
      if (this.rx.length && this.cfg.predictor !== false) {
        const Corig = this.C.slice(), Csave = this.C.map((x) => Float64Array.from(x)), balSave = this.bal.map((b) => Object.assign({}, b)), clipSave = this.clipped, wl = this.warnings.length;
        try { this.react(h / 2); this.diffuse(h); this.react(h / 2);
          for (let k = 0; k < nn; k++) for (let j = 0; j < ns; j++) if (!this.fix[j][k]) u[k * ns + j] = Math.max(this.C[j][k], 0); } catch (e) { /* keep u0 */ }
        this.C = Corig; for (let j = 0; j < ns; j++) this.C[j].set(Csave[j]); this.bal = balSave; this.clipped = clipSave; this.warnings.length = wl;
      }
      const Rn = new Float64Array(ns), cn = new Float64Array(ns), F = new Float64Array(N), JB = new Float64Array(nn * ns * ns);
      // tolerances relative to the model's largest concentration (traces such as H+ in caustic need no relative
      // accuracy of their own: the pH is taken from whichever of H+ and OH- is larger)
      const hasR = this.rx.length > 0, atol = cmax * 1e-8;
      const reacts = (k) => hasR && !(this.fixAll && this.fixAll[k]);
      // residual F(u); with withJ the node reaction Jacobians are stored in JB
      const residual = (withJ) => {
        F.fill(0);
        for (let j = 0; j < ns; j++) { const Kx = this.K[j];
          for (let col = 0; col < nn; col++) { const uc = u[col * ns + j]; if (!uc) continue; for (let k = p[col]; k < p[col + 1]; k++) F[ii[k] * ns + j] += h * Kx[k] * uc; } }
        for (let k = 0; k < nn; k++) {
          for (let j = 0; j < ns; j++) cn[j] = u[k * ns + j];
          const re = reacts(k); if (re) this.nodeR(cn, k, Rn, withJ ? JB.subarray(k * ns * ns, (k + 1) * ns * ns) : null);
          for (let j = 0; j < ns; j++) { const d = k * ns + j; F[d] += (a * Ml[k] + h * this.Rb[j][k]) * u[d] - base[d] - (re ? h * Ml[k] * Rn[j] : 0); }
        }
        for (let d = 0; d < N; d++) if (cp.fixD[d]) F[d] = 0;
      };
      // J v (fixed rows: identity)
      const Jv = (v, y) => {
        y.fill(0);
        for (let j = 0; j < ns; j++) { const Kx = this.K[j];
          for (let col = 0; col < nn; col++) { const vc = v[col * ns + j]; if (!vc) continue; for (let k = p[col]; k < p[col + 1]; k++) y[ii[k] * ns + j] += h * Kx[k] * vc; } }
        for (let k = 0; k < nn; k++) { const o = k * ns * ns, re = reacts(k);
          for (let j = 0; j < ns; j++) { const d = k * ns + j; let s2 = (a * Ml[k] + h * this.Rb[j][k]) * v[d];
            if (re) for (let m = 0; m < ns; m++) s2 -= h * Ml[k] * JB[o + j * ns + m] * v[k * ns + m];
            y[d] += s2; } }
        for (let d = 0; d < N; d++) if (cp.fixD[d]) y[d] = v[d];
      };
      /* preconditioner: an LU of the full coupled Jacobian, rebuilt only when GMRES starts needing many iterations
         (an older Jacobian is still an excellent preconditioner; GMRES makes up the difference, so the Newton
         steps stay exact) */
      const assemble = () => {
        const Ax = new Float64Array(cp.I.length);
        for (let j = 0; j < ns; j++) { const Kx = this.K[j], pk = cp.posK[j]; for (let k = 0; k < Kx.length; k++) Ax[pk[k]] += h * Kx[k]; }
        for (let k = 0; k < nn; k++) { const o = k * ns * ns, re = reacts(k);
          for (let m = 0; m < ns; m++) { const pb = (k * ns + m) * ns; Ax[cp.posB[pb + m]] += a * Ml[k] + h * this.Rb[m][k];
            if (re) for (let j = 0; j < ns; j++) Ax[cp.posB[pb + j]] -= h * Ml[k] * JB[o + j * ns + m]; } }
        for (let col = 0; col < N; col++) for (let k = cp.P[col]; k < cp.P[col + 1]; k++) if (cp.fixD[cp.I[k]]) Ax[k] = cp.I[k] === col ? 1 : 0;
        return Ax;
      };
      const refactor = () => {
        this._pc = { cp, F: FS.luFactor({ n: N, p: cp.P, i: cp.I, x: assemble() }, cp.q, this.cfg.pivTol || 0.001) };
        this.nFactor = (this.nFactor || 0) + 1;
      };
      const prec = (r, x) => { x.set(FS.luSolve(this._pc.F, r)); };
      // scaled, right-preconditioned GMRES: unknowns in units of their own size, so traces are solved as well as majors
      const sc = new Float64Array(N), rs = new Float64Array(N);
      const gmres = (rhs, x, maxIt) => {
        for (let d = 0; d < N; d++) { sc[d] = Math.abs(u[d]) + 100 * atol; rs[d] = 1 / sc[d]; }   // with P ~ J the operator is ~ identity
        const m = maxIt || 30, V = [], Hh = new Float64Array((m + 1) * m), cs = new Float64Array(m), sn = new Float64Array(m), g = new Float64Array(m + 1);
        const w = new Float64Array(N), z = new Float64Array(N), t1 = new Float64Array(N);
        x.fill(0); let beta = 0; const v0 = new Float64Array(N); for (let d = 0; d < N; d++) { v0[d] = rs[d] * rhs[d]; beta += v0[d] * v0[d]; } beta = Math.sqrt(beta);
        if (!(beta > 0)) return 0; for (let d = 0; d < N; d++) v0[d] /= beta; V.push(v0); g.fill(0); g[0] = beta;
        let kk = 0, res = beta;
        for (; kk < m; kk++) {
          for (let d = 0; d < N; d++) t1[d] = sc[d] * V[kk][d];   // unscale
          prec(t1, z); Jv(z, w); for (let d = 0; d < N; d++) w[d] *= rs[d];
          for (let i2 = 0; i2 <= kk; i2++) { let hv = 0; const Vi = V[i2]; for (let d = 0; d < N; d++) hv += w[d] * Vi[d]; Hh[i2 * m + kk] = hv; for (let d = 0; d < N; d++) w[d] -= hv * Vi[d]; }
          let nw = 0; for (let d = 0; d < N; d++) nw += w[d] * w[d]; nw = Math.sqrt(nw); Hh[(kk + 1) * m + kk] = nw;
          for (let i2 = 0; i2 < kk; i2++) { const t = cs[i2] * Hh[i2 * m + kk] + sn[i2] * Hh[(i2 + 1) * m + kk]; Hh[(i2 + 1) * m + kk] = -sn[i2] * Hh[i2 * m + kk] + cs[i2] * Hh[(i2 + 1) * m + kk]; Hh[i2 * m + kk] = t; }
          const den = Math.hypot(Hh[kk * m + kk], Hh[(kk + 1) * m + kk]) || 1e-300; cs[kk] = Hh[kk * m + kk] / den; sn[kk] = Hh[(kk + 1) * m + kk] / den;
          Hh[kk * m + kk] = den; Hh[(kk + 1) * m + kk] = 0; g[kk + 1] = -sn[kk] * g[kk]; g[kk] = cs[kk] * g[kk]; res = Math.abs(g[kk + 1]);
          this.nKrylov = (this.nKrylov || 0) + 1;
          if (res <= 1e-5 * beta || nw === 0) { kk++; break; }
          const vn = new Float64Array(N); for (let d = 0; d < N; d++) vn[d] = w[d] / nw; V.push(vn);
        }
        const yv = new Float64Array(kk); for (let i2 = kk - 1; i2 >= 0; i2--) { let s2 = g[i2]; for (let q = i2 + 1; q < kk; q++) s2 -= Hh[i2 * m + q] * yv[q]; yv[i2] = s2 / Hh[i2 * m + i2]; }
        t1.fill(0); for (let i2 = 0; i2 < kk; i2++) { const Vi = V[i2]; for (let d = 0; d < N; d++) t1[d] += yv[i2] * Vi[d]; }
        for (let d = 0; d < N; d++) t1[d] *= sc[d];
        prec(t1, x);
        return res / beta;
      };
      // convergence: relative change; values far below their own species' largest value count in absolute terms
      const ctolJ = new Float64Array(ns);
      for (let j = 0; j < ns; j++) { let m = 0; for (let k = 0; k < nn; k++) m = Math.max(m, Math.abs(u0[k * ns + j]), this.fix[j][k] ? Math.abs(this.fixV[j][k]) : 0); ctolJ[j] = Math.max(m * 1e-6, cmax * 1e-14); }
      let ok = false, polish = false, bigStep = false; const du = new Float64Array(N), rhs = new Float64Array(N);
      if (!this._pc || this._pc.cp !== cp) this._pc = null;
      for (let it = 0; it < 25; it++) {
        residual(true);
        // a stale factorisation gets a few Krylov iterations; while Newton still takes big steps it is refreshed at once
        let refreshed = false;
        if (!this._pc || bigStep) { refactor(); refreshed = true; }
        for (let d = 0; d < N; d++) rhs[d] = -F[d];
        const k0 = this.nKrylov || 0; let rel = gmres(rhs, du, refreshed ? 30 : (this.cfg.staleIt || 20));
        if (rel > 1e-5 && !refreshed) { refactor(); refreshed = true; rel = gmres(rhs, du, 30); }
        let mx = 0, cut = 0;
        for (let d = 0; d < N; d++) { if (cp.fixD[d]) continue; const v = u[d] + du[d];
          const nv = v >= 0 || polish ? v : u[d] < atol ? 0 : 0.1 * u[d];   // iterates kept positive until close (then exact: BDF2 may dip a hair below zero; counted on storing)
          if (nv !== v) cut++;
          const ch = Math.abs(nv - u[d]) / (Math.abs(nv) + ctolJ[d % ns]); if (ch > mx) mx = ch; u[d] = nv; }
        this.nNewton = (this.nNewton || 0) + 1;
        if (!(mx === mx)) break;
        if (mx < 1e-7 && !cut) { ok = true; break; }   // converged, on an exact (uncut) Newton step
        if (mx < 1e-5) polish = true;
        bigStep = refreshed && this.cfg.bigStep != null && mx > this.cfg.bigStep;   // (default: refactor only when GMRES on the old factors fails)
      }
      // BDF2 is not positivity-preserving: where it dips below zero by more than a millionth of the largest value
      // (sharp fronts meeting fast reactions, mostly in the first steps), the step is redone with backward Euler
      if (ok && H) { let neg = 0; for (let d = 0; d < N; d++) if (u[d] < -1e-6 * cmax) { neg++; break; }
        if (neg) { this.nFallback = (this.nFallback || 0) + 1; this.hist2 = null; this.stepCoupled(h, false, depth); return; } }
      if (!ok) {
        if (depth < 8) { this.hist2 = null; this.stepCoupled(h / 2, false, depth + 1); this.stepCoupled(h / 2, false, depth + 1); return; }
        this.warn("A coupled time step did not converge: use a smaller time step");
      }
      /* bookkeeping. Edges and sources are kept in the scheme's own conservation form (BDF2: change =
         (h Phi + c * previous change) / a); what the reactions did is the rest of each species' stored change. That
         the reaction column is a combination of the reaction equations (every element and the charge conserved) is
         checked separately (reactionConsistency). */
      const prevD = H && H.d ? H.d : null, dNow = [];
      for (let j = 0; j < ns; j++) {
        let edge = 0, src = 0, dU = 0;
        for (let k = 0; k < nn; k++) { const d = k * ns + j; src += h * this.S[j][k]; edge += h * (this.Bq[j][k] + this.Rc[j][k] - this.Rb[j][k] * u[d]); dU += Ml[k] * (u[d] - u0[d]); }
        if (this.fix[j].some((v) => v)) {   // what the fixed nodes supplied: their residual (storage change + diffusion out - reaction - sources)
          const Ku = this.mulK(this.K[j], Float64Array.from({ length: nn }, (_, k) => u[k * ns + j]));
          for (let k = 0; k < nn; k++) if (this.fix[j][k]) { const d = k * ns + j;
            for (let m = 0; m < ns; m++) cn[m] = u[k * ns + m]; let Rj = 0; if (reacts(k)) { this.nodeR(cn, k, Rn, null); Rj = Rn[j]; }
            edge += a * Ml[k] * u[d] - Ml[k] * (b * u0[d] - c * um[d]) + h * (Ku[k] + this.Rb[j][k] * u[d] - this.Bq[j][k] - this.Rc[j][k] - this.S[j][k]) - h * Ml[k] * Rj; }
        }
        const P0 = prevD ? prevD[j] : [0, 0], dd = [(edge + c * P0[0]) / a, (src + c * P0[1]) / a]; dNow.push(dd);
        this.bal[j].edges += dd[0]; this.bal[j].src += dd[1]; this.bal[j].react += dU - dd[0] - dd[1];
      }
      // store, removing any negative left at convergence (counted)
      const Cold = this.C.map((x) => Float64Array.from(x));
      for (let j = 0; j < ns; j++) { const C = this.C[j]; let clip = 0;
        for (let k = 0; k < nn; k++) { let v = u[k * ns + j]; if (v < 0) { clip += Ml[k] * -v; v = 0; } C[k] = v; }
        this.bal[j].clip += clip; clip = clip > 1e-9 * cmax * this.area() ? clip : 0; if (!clip) continue;   // round-off sized: counted, no warning
        this.clipped += clip; this.warn(`Negative concentrations of ${this.sp[j].name} were set to zero (${clip.toExponential(2)} mol/m): use a finer mesh or a smaller time step`); }
      this.hist2 = { C: Cold, h, d: dNow, ref: this.C[0] };
    }
    mulK(Kx, x) { const { p, i: ii } = this.csc, y = new Float64Array(this.nn); for (let col = 0; col < this.nn; col++) { const xc = x[col]; if (!xc) continue; for (let k = p[col]; k < p[col + 1]; k++) y[ii[k]] += Kx[k] * xc; } return y; }
    // per species: stored change vs. what came in, was made, added or removed; relative error
    balance() {
      const tot = this.totals();
      return this.sp.map((sp, j) => { const b = this.bal[j], expect = b.start + b.edges + b.react + b.src + b.inj + b.clip;
        const sc = Math.max(Math.abs(b.start), Math.abs(tot[j]), Math.abs(b.edges), Math.abs(b.react), Math.abs(b.src), Math.abs(b.inj), 1e-300);
        return { name: sp.name, start: b.start, now: tot[j], edges: b.edges, react: b.react, src: b.src, inj: b.inj, clip: b.clip, err: tot[j] - expect, rel: (tot[j] - expect) / sc }; });
    }
    /* the amounts the reactions made must be a combination of the reaction equations (N xi): then every element and
       the charge are conserved. Least squares for xi; returns the relative size of what is left over. */
    reactionConsistency() {
      const ns = this.sp.length, nr = this.rx.length; if (!nr) return 0;
      const v = this.bal.map((b) => b.react), N = this.N; let vmax = 0; for (const x of v) vmax = Math.max(vmax, Math.abs(x)); if (!(vmax > 0)) return 0;
      const A = new Float64Array(nr * nr), g = new Float64Array(nr);
      for (let r = 0; r < nr; r++) { for (let q = 0; q < nr; q++) { let t = 0; for (let j = 0; j < ns; j++) t += N[j][r] * N[j][q]; A[r * nr + q] = t; } let t = 0; for (let j = 0; j < ns; j++) t += N[j][r] * v[j]; g[r] = t; }
      let tr = 0; for (let r = 0; r < nr; r++) tr += A[r * nr + r]; for (let r = 0; r < nr; r++) A[r * nr + r] += 1e-13 * tr;   // dependent reactions: tiny regularisation
      for (let col = 0; col < nr; col++) { let pv = col; for (let r = col + 1; r < nr; r++) if (Math.abs(A[r * nr + col]) > Math.abs(A[pv * nr + col])) pv = r;
        if (pv !== col) { for (let q = 0; q < nr; q++) { const t = A[col * nr + q]; A[col * nr + q] = A[pv * nr + q]; A[pv * nr + q] = t; } const t = g[col]; g[col] = g[pv]; g[pv] = t; }
        for (let r = col + 1; r < nr; r++) { const f = A[r * nr + col] / A[col * nr + col]; for (let q = col; q < nr; q++) A[r * nr + q] -= f * A[col * nr + q]; g[r] -= f * g[col]; } }
      const xi = new Float64Array(nr); for (let r = nr - 1; r >= 0; r--) { let t = g[r]; for (let q = r + 1; q < nr; q++) t -= A[r * nr + q] * xi[q]; xi[r] = t / A[r * nr + r]; }
      // each species' leftover against the larger of the reaction amounts and its own inventory (as the balance:
      // 1e-8 of a large background such as O2 in air is round-off, not a lost atom)
      const tot = this.totals(); let res = 0;
      for (let j = 0; j < ns; j++) { let t = v[j]; for (let r = 0; r < nr; r++) t -= N[j][r] * xi[r]; res = Math.max(res, Math.abs(t) / Math.max(vmax, Math.abs(tot[j]), Math.abs(this.bal[j].start))); }
      return res;
    }
    checkBalance() {
      const B = this.balance(); let worst = 0; for (const b of B) worst = Math.max(worst, Math.abs(b.rel));
      const rc = this.reactionConsistency(); this.info.rxErr = rc; worst = Math.max(worst, rc);
      this.info.balErr = worst;
      if (worst > 1e-8) this.warn(`Mass balance drifts by ${(worst * 100).toExponential(2)} % (tolerance 1e-6 %): check the time step and the mesh`);
    }
    explicitLimit() { this.ensure(); let hmin = Infinity; const m = this.m; for (let t = 0; t < this.tri.length; t += 3) { const a = this.tri[t], b = this.tri[t + 1]; hmin = Math.min(hmin, Math.hypot(m.X[2 * a] - m.X[2 * b], m.X[2 * a + 1] - m.X[2 * b + 1])); } return hmin * hmin / (4 * Math.max(this.Dmax, 1e-30)); }

    /* ---- a whole run, as the app's other transient solvers: frames to play back, history, balance */
    async solve() {
      const t0 = Date.now(); this.ensure();
      const cfg = this.cfg, tEnd = Math.max(+cfg.tEnd || 0, 0), dt = Math.max(+cfg.dt || tEnd / 100, 1e-12), nstep = Math.max(1, Math.round(tEnd / dt));
      const every = Math.max(1, Math.round(+cfg.every || 1), Math.ceil(nstep / 120));
      const dtE = this.explicitLimit();
      this.log(`Chemistry: ${this.sp.length} species, ${this.rx.length} reactions, ${this.nn} nodes (P1 on the refined mesh), ${nstep} steps of ${dt} s (implicit; an explicit scheme would need dt ≤ ${dtE.toExponential(2)} s)`);
      if (this.info.obtuse) this.log(`  ${this.info.obtuse} element pairs with obtuse angles: positivity is not guaranteed there (any negative value is removed and counted)`);
      const frames = [], hist = { t: [], tot: this.sp.map(() => []) };
      const save = () => { frames.push({ t: this.t, C: this.C.map((c) => Float32Array.from(c)) }); };
      const rec = () => { const T = this.totals(); hist.t.push(this.t); T.forEach((v, j) => hist.tot[j].push(v)); };
      save(); rec();
      let last = Date.now();
      for (let s = 1; s <= nstep; s++) {
        while (this.paused && !this.cancel && !this.stopKeep) await new Promise((r) => setTimeout(r, 200));   // Pause: nothing is lost
        if (this.cancel) throw new Error("cancelled");
        if (this.stop || this.stopKeep) { this.info.stoppedAt = s - 1; break; }
        this.step(dt); rec();
        if (s % every === 0 || s === nstep) save();
        if (Date.now() - last > 60) { last = Date.now(); if (this.onProgress) this.onProgress({ f: s / nstep, phase: "transient", elapsed: (Date.now() - t0) / 1000, eta: (Date.now() - t0) / 1000 * (nstep - s) / s }); await yieldNow(); }
      }
      this.frames = frames; this.nframes = frames.length; this.times = frames.map((f) => f.t); this.hist = hist;
      this.info = Object.assign(this.info, { time: (Date.now() - t0) / 1000, ndof: this.nn * this.sp.length, steps: this.stepCount, dt, dtExplicit: dtE, transient: true });
      const B = this.balance(); this.info.balance = B;
      this.log(`  done in ${this.info.time.toFixed(2)} s; mass balance error ${(this.info.balErr || 0).toExponential(1)} (relative)`);
      this.loadFrame(frames.length - 1);
      if (this.onProgress) this.onProgress({ f: 1, phase: "transient", elapsed: this.info.time, eta: 0 });
      return this.C;
    }
    transient() { return this.solve(); }
    loadFrame(k) { const f = this.frames ? this.frames[k] : null; this.frame = k; this.cache = {}; if (f) { this.view = f.C; this.t = f.t; } }
    blendFrame(k, a) {
      const A = this.frames[k], B = this.frames[Math.min(k + 1, this.frames.length - 1)];
      if (!(a > 0) || A === B) return this.loadFrame(k);
      this.view = A.C.map((c, j) => { const o = new Float32Array(c.length); for (let i = 0; i < c.length; i++) o[i] = c[i] + a * (B.C[j][i] - c[i]); return o; });
      this.frame = k; this.t = A.t + a * (B.t - A.t); this.cache = {};
    }

    /* ---- results */
    fieldList() {
      const L = this.sp.map((s, j) => ["c:" + j, "[" + FS.chemPretty(s.lib ? FS.chemSpecies(s.lib).formula : s.name) + "]", "conc", "viridis"]);
      if (this.index("H+") >= 0 || this.index("OH-") >= 0) L.push(["pH", "pH", "ratio", "spectral"]);
      this.rx.forEach((r, k) => L.push(["r:" + k, "rate " + (k + 1), "molrate", "inferno"]));
      if (FS.FIELD_INFO) for (const [f, lab, q, cm] of L) FS.FIELD_INFO[f] = { label: lab.replace(/^\[|\]$/g, ""), cmap: f === "pH" ? "phind" : f.startsWith("r:") ? "inferno" : "viridis", q, sym: false };
      return L;
    }
    nodeC(j) { const V = this.view || this.C; return V[j]; }
    field(name) {
      if (!this.cache) this.cache = {}; if (this.cache[name]) return this.cache[name];
      const m = this.m, out = new Float64Array(m.n2).fill(NaN);
      if (name.startsWith("c:")) { const C = this.nodeC(+name.slice(2)); if (C) for (let v = 0; v < m.n2; v++) { const d = this.dmap[v]; if (d >= 0) out[v] = C[d]; } }
      else if (name === "pH") {
        const jH = this.index("H+"), jO = this.index("OH-"), H = jH >= 0 ? this.nodeC(jH) : null, O = jO >= 0 ? this.nodeC(jO) : null;
        for (let v = 0; v < m.n2; v++) { const d = this.dmap[v]; if (d < 0) continue; const T = this.Tn[d], Kw = 1e-8 * Math.exp(-55.8e3 / RGAS * (1 / T - 1 / 298.15));   // (mol/m³)²
          const h = H ? H[d] : 0, o = O ? O[d] : 0;
          // from whichever ion is larger (it is the one known accurately); without H+, from OH- alone, at most neutral
          const hh = H && h >= o ? Math.max(h, 1e-12) : O && o > 0 ? (H ? Kw / o : Math.min(Kw / o, 1e-4)) : Math.max(h, 1e-12);
          out[v] = -Math.log10(hh / 1000); }
      } else if (name.startsWith("r:")) {
        const r = +name.slice(2), c = new Float64Array(this.sp.length), rf = new Float64Array(this.rx.length), rr = new Float64Array(this.rx.length);
        for (let v = 0; v < m.n2; v++) { const d = this.dmap[v]; if (d < 0) continue; for (let j = 0; j < this.sp.length; j++) c[j] = this.nodeC(j)[d]; this.rates(c, d, rf, rr); out[v] = rf[r] - rr[r]; }
      }
      return (this.cache[name] = out);
    }
    // P1 value inside the parent P2 element: the sub-triangle that holds (xi, eta)
    evaluate(x, y, name) {
      this.ensure(); const loc = this.locate(x, y); if (!loc) return NaN; const [e, xi, eta] = loc; if (!this.act[e]) return NaN;
      const f = this.field(name), c = this.m.conn, n = (k) => f[c[6 * e + k]];
      if (xi >= 0.5) { const a = 2 * xi - 1, b = 2 * eta; return n(3) * (1 - a - b) + n(1) * a + n(4) * b; }
      if (eta >= 0.5) { const a = 2 * xi, b = 2 * eta - 1; return n(5) * (1 - a - b) + n(4) * a + n(2) * b; }
      if (xi + eta <= 0.5) { const a = 2 * xi, b = 2 * eta; return n(0) * (1 - a - b) + n(3) * a + n(5) * b; }
      // centre triangle (m01, m12, m20): barycentric
      return n(3) * (1 - 2 * eta) + n(5) * (1 - 2 * xi) + n(4) * (2 * xi + 2 * eta - 1);
    }
    elemAt(x, y) { const l = this.locate(x, y); return l ? l[0] : -1; }
    force() { return [0, 0]; }
    heatIn() { return 0; }
    diagnostics() {
      const out = { chem: true, t: this.t, balErr: this.info.balErr || 0, max: [], total: [] }; const tot = this.view ? this.view.map((C) => { let s = 0; for (let k = 0; k < this.nn; k++) s += this.Ml[k] * C[k]; return s; }) : this.totals();
      for (let j = 0; j < this.sp.length; j++) { let mx = 0; const C = this.nodeC(j); for (let k = 0; k < C.length; k++) if (C[k] > mx) mx = C[k]; out.max.push(mx); out.total.push(tot[j]); }
      return out;
    }
  }
  FS.ChemSolver = ChemSolver;
  if (FS.Solver) { ChemSolver.prototype.locator = FS.Solver.prototype.locator; ChemSolver.prototype.locate = FS.Solver.prototype.locate; }

  /* ------------------------------------------------------------------ Chemistry Lab examples (real data) */
  (function () {
    const mm = 1e-3, PPB = 40.874e-9;       // mol/m³ per ppb of a gas in air at 1 atm, 25 °C
    const box = (W, H, mat, h, units) => {
      const sk = FS.newSketch(units || { system: "mm", over: { conc: "M", molrate: "M/s" } }), L = (a, b) => sk.add(new FS.Line(a, b));
      const e = [L([0, 0], [W, 0]), L([W, 0], [W, H]), L([W, H], [0, H]), L([0, H], [0, 0])];
      Object.assign(sk.physics, { h, solveFlow: false, solveHeat: false });
      sk.physics.chem = { on: true, species: [], reactions: [], T: 298.15, tEnd: 60, dt: 0.5, every: 1, theta: 1 };
      sk.mat = (id) => FS.matCopy(FS.matById(id || mat));
      return { sk, e, L };
    };
    const rx = (id) => { const r = FS.CHEM_REACTIONS.find((q) => q.id === id), P = FS.chemParse(r.eq); return { eq: r.eq, kf: r.kf, kr: P.rev ? r.kr : 0, Ea: r.Ea || 0, EaR: r.EaR || 0, Tref: 298.15, lib: r.id }; };
    const sp = (name, C0) => ({ name, lib: FS.chemSpecies(name) ? FS.chemSpecies(name).id : undefined, C0: C0 || 0 });
    const split = (b, x, H) => { const l = b.L([x, 0], [x, H]); b.sk.ifaces = b.sk.ifaces || {}; b.sk.ifaces[l.id] = "open"; return l; };
    const done = (sk, show, c) => { Object.assign(sk.physics.chem, c); sk.physics.showField = show; delete sk.mat; return sk; };

    /* A + B -> C: CO2 dissolved in water meets caustic soda; HCO3- forms in a thin reaction zone, then CO3 2- */
    FS.chCO2 = function () {
      const W = 2 * mm, H = 1 * mm, b = box(W, H, "water", 0.1 * mm); split(b, W / 2, H);
      // CO2-saturated water starts at its own equilibrium: [H+] = [HCO3-] = sqrt(K1 [CO2]) = 0.12 mM (pH 3.9)
      const hc = Math.sqrt(4.45e-7 * 0.033) * 1000;
      b.sk.regions.push({ seed: [W / 4, H / 2], mat: b.sk.mat(), q: 0, chem: { C0: { "OH-": 100, "H+": 1e-10 } }, label: "0.1 M NaOH" });
      b.sk.regions.push({ seed: [3 * W / 4, H / 2], mat: b.sk.mat(), q: 0, chem: { C0: { CO2: 33, "H+": hc, "HCO3-": hc, "OH-": 1e-8 / hc } }, label: "CO₂-saturated water (33 mM)" });
      b.sk.physics.chem.species = [sp("OH-"), sp("CO2"), sp("HCO3-"), sp("CO32-"), sp("H+")];
      b.sk.physics.chem.reactions = [rx("co2_oh"), rx("hco3_oh"), rx("co2_hyd"), rx("neut")];
      return done(b.sk, "c:2", { tEnd: 60, dt: 0.5, every: 2, scheme: "bdf2" });
    };
    /* a drop of fluorescein dye spreading in still water (pure diffusion: compare the spread with sqrt(4 D t)) */
    FS.chDye = function () {
      const W = 2 * mm, b = box(W, W, "water", 0.06 * mm);
      b.sk.add(new FS.Circle([W / 2, W / 2], 0.2 * mm));
      b.sk.regions.push({ seed: [0.1 * mm, 0.1 * mm], mat: b.sk.mat(), q: 0 });
      b.sk.regions.push({ seed: [W / 2, W / 2], mat: b.sk.mat(), q: 0, chem: { C0: { fluorescein: 1 } }, label: "Drop: 1 mM fluorescein" });
      b.sk.physics.chem.species = [sp("fluorescein")];
      return done(b.sk, "c:0", { tEnd: 300, dt: 2, every: 3 });
    };
    /* acid meets base: H+ + OH- <=> H2O, the fastest reaction known; the pH map shows a sharp neutral front */
    FS.chNeut = function () {
      const W = 3 * mm, H = 0.6 * mm, b = box(W, H, "water", 0.04 * mm); split(b, W / 2, H);
      b.sk.regions.push({ seed: [W / 4, H / 2], mat: b.sk.mat(), q: 0, chem: { C0: { "H+": 10 } }, label: "0.01 M HCl" });
      b.sk.regions.push({ seed: [3 * W / 4, H / 2], mat: b.sk.mat(), q: 0, chem: { C0: { "OH-": 10 } }, label: "0.01 M NaOH" });
      b.sk.physics.chem.species = [sp("H+", 1e-4), sp("OH-", 1e-4)];
      b.sk.physics.chem.reactions = [rx("neut")];
      // a single reaction at the diffusion limit: operator splitting is exact for it to within the time step and
      // much cheaper than a coupled solve (see the verification report)
      return done(b.sk, "pH", { tEnd: 120, dt: 0.5, every: 4, scheme: "split" });
    };
    /* ozone titration beside a road: car exhaust NO (left edge, 200 ppb) eats the background ozone (50 ppb) */
    FS.chNOx = function () {
      const W = 0.05, b = box(W, W / 2, "air", 1.25 * mm, { system: "mm", over: { conc: "ppb", molrate: "mol/(m³·s)" } });
      b.sk.regions.push({ seed: [W / 2, W / 4], mat: b.sk.mat(), q: 0 });
      b.sk.physics.chem.species = [sp("NO"), sp("O3", 50 * PPB), sp("NO2"), sp("O2")];
      b.sk.physics.chem.reactions = [rx("no_o3")];
      b.e[3].bc.chem = { sp: { NO: { t: "fixed", v: 200 * PPB } } };
      b.e[1].bc.chem = { sp: { O3: { t: "fixed", v: 50 * PPB } } };
      return done(b.sk, "c:1", { tEnd: 120, dt: 1, every: 2 });
    };
    /* a reactor wall feeding ethyl acetate into caustic: saponification front (fixed-concentration edge) */
    FS.chSapon = function () {
      const W = 2 * mm, H = 1 * mm, b = box(W, H, "water", 0.05 * mm);
      b.sk.regions.push({ seed: [W / 2, H / 2], mat: b.sk.mat(), q: 0, chem: { C0: { "OH-": 50 } }, label: "0.05 M NaOH" });
      b.sk.physics.chem.species = [sp("EtOAc"), sp("OH-"), sp("CH3COO-"), sp("ethanol")];
      b.sk.physics.chem.reactions = [rx("sapon")];
      b.e[3].bc.chem = { sp: { EtOAc: { t: "fixed", v: 50 } } };
      return done(b.sk, "c:2", { tEnd: 900, dt: 5, every: 2 });
    };
    /* an empty model to start from: one water-filled box */
    FS.chBlank = function () {
      const W = 2 * mm, b = box(W, W, "water", 0.08 * mm);
      b.sk.regions.push({ seed: [W / 2, W / 2], mat: b.sk.mat(), q: 0 });
      return done(b.sk, "c:0", { tEnd: 60, dt: 0.5 });
    };
    const X = (name, about, make) => ({ name, about, make });
    FS.CHEMISTRY = [
      X("CO₂ absorbed by caustic soda (A + B → C)", "Water saturated with CO₂ (33 mM) meets 0.1 M NaOH. CO₂ + OH⁻ → HCO₃⁻ (k = 8.4·10³ L/(mol·s), Pinsent 1956) happens in a thin zone where they meet; HCO₃⁻ + OH⁻ ⇌ CO₃²⁻ follows. The CO₂ water starts at pH 3.9 (carbonic acid: CO₂ ⇌ HCO₃⁻ + H⁺) and H⁺ + OH⁻ ⇌ H₂O neutralises where they meet. Look at the maps of each species, the pH and the mass balance.", () => FS.chCO2()),
      X("Acid meets base: neutralisation front (pH)", "0.01 M HCl beside 0.01 M NaOH. H⁺ + OH⁻ ⇌ H₂O (k = 1.4·10¹¹ L/(mol·s), Eigen) is so fast that the neutral zone is a sharp front; H⁺ diffuses 1.8× faster than OH⁻, so the front moves into the base. pH map in indicator colours.", () => FS.chNeut()),
      X("Dye drop spreading in water (diffusion)", "A 0.4 mm drop of 1 mM fluorescein (D = 4.25·10⁻¹⁰ m²/s, Culbertson 2002) in still water. It spreads by about √(4Dt): 0.32 mm after 1 min, 0.71 mm after 5 min; the centre value follows 1 − exp(−a²/4Dt) (a = drop radius). Use Line to plot the profile.", () => FS.chDye()),
      X("Ozone eaten by traffic NO (air, ppb)", "A 5 × 2.5 cm slice of street air: exhaust NO held at 200 ppb on the left, clean air with 50 ppb ozone on the right. NO + O₃ → NO₂ + O₂ (JPL 2019) removes ozone near the road. Gases diffuse 10 000× faster than ions in water.", () => FS.chNOx()),
      X("Saponification at a feed wall (fixed concentration)", "Ethyl acetate (0.05 M) enters through the left wall into 0.05 M NaOH: EtOAc + OH⁻ → acetate + ethanol (k ≈ 0.11 L/(mol·s), Ea ≈ 41 kJ/mol). A reaction–diffusion front: compare its depth with √(D/(k C)).", () => FS.chSapon()),
      X("New chemistry model (water box)", "A 2 × 2 mm box of water to build your own: add species and reactions in Solve → Physics, starting values by tapping the area, edge conditions by tapping an edge.", () => FS.chBlank()),
    ];

    /* ---- the reaction problems' own lab models (problems-chem.js, "Open in Chemistry Lab"): each is the
       problem's set-up with its given numbers, small enough to solve in a few seconds on a phone. Uniform
       boxes are well mixed (no gradients form), so they behave exactly as the problem's batch reactor. */
    const own = (name, Dw, C0) => ({ name, Dw: Dw || 1e-9, C0: C0 || 0 });
    const rxo = (eq, kf, kr, Ea) => ({ eq, kf, kr: kr || 0, Ea: Ea || 0, EaR: 0, Tref: 298.15 });
    // two sealed cups side by side (separate boxes: nothing passes between them), e.g. at two temperatures
    const two = (W, H, h, A, B) => { const b = box(W, H, "water", h), g = W * 0.2, Q = (x0, x1) => { b.L([x0, 0], [x1, 0]); b.L([x1, 0], [x1, H]); b.L([x1, H], [x0, H]); b.L([x0, H], [x0, 0]); };
      Q(W + g, 2 * W + g);
      b.sk.regions.push(Object.assign({ seed: [W / 2, H / 2], mat: b.sk.mat(), q: 0 }, A)); b.sk.regions.push(Object.assign({ seed: [1.5 * W + g, H / 2], mat: b.sk.mat(), q: 0 }, B)); return b; };
    const one = (W, H, h, A) => { const b = box(W, H, "water", h); b.sk.regions.push(Object.assign({ seed: [W / 2, H / 2], mat: b.sk.mat(), q: 0 }, A)); return b; };
    const L = (name, about, make, next) => () => Object.assign({ name, about, next }, { sk: make() });
    FS.CHEM_PROBLEM_LABS = {
      "rx-hs-fade": L("Dye fading (first order)", "1 mM of dye breaks down by itself, dye → products, k = 2.0·10⁻³ s⁻¹. Play the run and read the time when the dye total is a quarter of the start.",
        () => { const b = one(1 * mm, 1 * mm, 0.25 * mm, { chem: { C0: { dye: 1 } }, label: "1 mM dye" }); b.sk.physics.chem.species = [own("dye", 4.25e-10)]; b.sk.physics.chem.reactions = [rxo("dye -> ", 2e-3)];
          return done(b.sk, "c:0", { tEnd: 1200, dt: 10, every: 2 }); }),
      "rx-hs-fridge": L("Milk at 5 °C and 25 °C (Arrhenius)", "The same first-order spoiling reaction, Ea = 50 kJ/mol, in two sealed cups: left at 5 °C (fridge), right at 25 °C (room). Compare how fast each loses its 'fresh' substance: the ratio of the rate constants is the answer.",
        () => { const b = two(1 * mm, 1 * mm, 0.25 * mm, { chem: { C0: { fresh: 1 }, T: 278.15 }, label: "Fridge 5 °C" }, { chem: { C0: { fresh: 1 }, T: 298.15 }, label: "Room 25 °C" });
          b.sk.physics.chem.species = [own("fresh", 5e-10)]; b.sk.physics.chem.reactions = [rxo("fresh -> ", 1e-3, 0, 50e3)];
          return done(b.sk, "c:0", { tEnd: 1500, dt: 10, every: 2 }); }),
      "rx-hs-equilibrium": L("A ⇌ B reaching equilibrium", "1 M of A turns into B (k_f = 0.03 s⁻¹) and B back into A (k_r = 0.01 s⁻¹). The amounts stop changing when both rates are equal: read [B] at the end.",
        () => { const b = one(1 * mm, 1 * mm, 0.25 * mm, { chem: { C0: { A: 1000 } }, label: "1 M A" }); b.sk.physics.chem.species = [own("A"), own("B")]; b.sk.physics.chem.reactions = [rxo("A <=> B", 0.03, 0.01)];
          return done(b.sk, "c:1", { tEnd: 250, dt: 1, every: 2 }); }),
      "rx-hs-rate": L("Saponification in a beaker", "0.05 M ethyl acetate with 0.05 M NaOH at 25 °C: EtOAc + OH⁻ → acetate + ethanol, k = 0.112 L/(mol·s). The first seconds give the starting rate k[A][B].",
        () => { const b = one(1 * mm, 1 * mm, 0.25 * mm, { chem: { C0: { EtOAc: 50, "OH-": 50 } }, label: "0.05 M each" }); b.sk.physics.chem.species = [sp("EtOAc"), sp("OH-"), sp("CH3COO-"), sp("ethanol")]; b.sk.physics.chem.reactions = [rx("sapon")];
          return done(b.sk, "c:2", { tEnd: 60, dt: 0.5, every: 2 }); }),
      "rx-uni-batch": L("Batch reactor: 90 % conversion", "The same saponification, 0.05 M of each, run until 90 % of the ester is gone: read the time when the ester total is 10 % of the start.",
        () => { const b = one(1 * mm, 1 * mm, 0.25 * mm, { chem: { C0: { EtOAc: 50, "OH-": 50 } }, label: "0.05 M each" }); b.sk.physics.chem.species = [sp("EtOAc"), sp("OH-"), sp("CH3COO-"), sp("ethanol")]; b.sk.physics.chem.reactions = [rx("sapon")];
          return done(b.sk, "c:0", { tEnd: 2400, dt: 10, every: 2 }); }),
      "rx-uni-cstr": L("Continuous stirred tank, V = 100 L", "A well-mixed 100 L tank fed with 1 M of A at 0.5 L/s. The feed is an area source q·C₀/V, the outflow a first-order washout q/V (both written as reactions), and A → B with k = 0.02 s⁻¹. At steady state [A] = 0.2 M: 80 % conversion.",
        () => { const b = one(1 * mm, 1 * mm, 0.25 * mm, { chem: { C0: {}, S: { A: 5 } }, label: "Tank (feed 1 M A at 0.5 L/s)" }); b.sk.physics.chem.species = [own("A"), own("B")];
          b.sk.physics.chem.reactions = [rxo("A -> B", 0.02), rxo("A -> ", 0.005), rxo("B -> ", 0.005)];
          return done(b.sk, "c:0", { tEnd: 400, dt: 2, every: 2 }); }),
      "rx-uni-arrhenius": L("Saponification at 25 °C and 45 °C", "Two sealed cups of 0.05 M ethyl acetate + 0.05 M NaOH, left at 25 °C, right at 45 °C (library Ea = 41.4 kJ/mol). The 45 °C cup reacts about 2.9 times faster: that ratio gives Ea.",
        () => { const b = two(1 * mm, 1 * mm, 0.25 * mm, { chem: { C0: { EtOAc: 50, "OH-": 50 }, T: 298.15 }, label: "25 °C" }, { chem: { C0: { EtOAc: 50, "OH-": 50 }, T: 318.15 }, label: "45 °C" });
          b.sk.physics.chem.species = [sp("EtOAc"), sp("OH-"), sp("CH3COO-"), sp("ethanol")]; b.sk.physics.chem.reactions = [rx("sapon")];
          return done(b.sk, "c:2", { tEnd: 300, dt: 2, every: 2 }); }),
      "rx-uni-penetration": L("CO₂ entering 0.1 M caustic soda", "CO₂ held at 33 mM on the left edge (the gas side) of an 8 µm slice of caustic soda. With the hydroxide kept at 0.1 M the reaction is pseudo-first order, CO₂ → HCO₃⁻ with k₁ = k₂[OH⁻] = 842 s⁻¹, and CO₂ diffuses with D = 1.91·10⁻⁹ m²/s: the profile falls by e every √(D/k₁) ≈ 1.5 µm.",
        () => { const W = 8e-6, b = box(W, 1e-6, "water", 0.2e-6); b.sk.regions.push({ seed: [W / 2, 0.5e-6], mat: b.sk.mat(), q: 0, label: "0.1 M NaOH (kept constant)" });
          b.sk.physics.chem.species = [own("CO2", 1.91e-9), own("HCO3-", 1.185e-9)]; b.sk.physics.chem.reactions = [rxo("CO2 -> HCO3-", 842)]; b.e[3].bc.chem = { sp: { CO2: { t: "fixed", v: 33 } } };
          return done(b.sk, "c:0", { tEnd: 0.02, dt: 2e-4, every: 2 }); }, "Tap <b>Solve ▶</b>, then <b>Results</b>: plot CO₂ along the slice and find where it falls to 1/e (37 %) of the edge value."),
    };
  })();
})(FS);
