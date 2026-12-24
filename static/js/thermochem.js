/* Copyright (c) 2026 Ryan Liu. All rights reserved. Multiphysics Studio Student - proprietary; see LICENSE.md.
   Copying, redistributing or reselling this file or the app is prohibited without written permission. */
/* thermochem.js - combustion thermochemistry for Multiphysics Studio Student:
   - ideal-gas properties of 22 species from the NASA 7-coefficient polynomials
   - chemical equilibrium by Gibbs-energy minimisation (the element-potential method of NASA CEA, Gordon & McBride,
     NASA RP-1311), at fixed T and p, fixed h and p (adiabatic flame temperature) or fixed s and p (nozzle expansion)
   - rocket performance (infinite-area chamber, shifting or frozen expansion): T_c, c*, C_F, I_sp
   - Chapman-Jouguet detonation speed (equilibrium products, minimum wave speed on the Rayleigh line)
   - one-dimensional laminar premixed flame speed with the same global (one-step) kinetics that the reacting
     flow solver uses, and the effective gas model (gamma, R, heat release) that the 2D solver needs
   FS.Comb: species, mix, eqTP, eqHP, eqSP, flame, rocket, cj, flameSpeed, gasModel, FUELS, OXIDIZERS, GLOBAL. */
var FS = (typeof FS !== "undefined") ? FS : {};
(function (FS) {
  "use strict";
  const RU = 8.314462618, P0 = 1e5, G0 = 9.80665;
/* NASA 7-coefficient polynomials (McBride, Gordon & Reno, NASA TM-4513, 1993; US Government work, public domain),
   as distributed with Cantera (nasa_gas.yaml). [name, elements, [Tlow, Tmid, Thigh], [low coefficients, high coefficients]] */
  const NASA = [
    ["N2",{"N":2},[200.0,1000.0,6000.0],[[3.53100528,-0.000123660987,-5.02999437e-07,2.43530612e-09,-1.40881235e-12,-1046.97628,2.96747468],[2.95257626,0.00139690057,-4.92631691e-07,7.86010367e-11,-4.60755321e-15,-923.948645,5.87189252]]],
    ["O2",{"O":2},[200.0,1000.0,6000.0],[[3.78245636,-0.00299673415,9.847302e-06,-9.68129508e-09,3.24372836e-12,-1063.94356,3.65767573],[3.66096083,0.000656365523,-1.41149485e-07,2.05797658e-11,-1.29913248e-15,-1215.97725,3.41536184]]],
    ["H2",{"H":2},[200.0,1000.0,6000.0],[[2.34433112,0.00798052075,-1.9478151e-05,2.01572094e-08,-7.37611761e-12,-917.935173,0.683010238],[2.93286579,0.000826607967,-1.46402335e-07,1.54100359e-11,-6.88804432e-16,-813.065597,-1.02432887]]],
    ["H2O",{"H":2,"O":1},[200.0,1000.0,6000.0],[[4.19864056,-0.0020364341,6.52040211e-06,-5.48797062e-09,1.77197817e-12,-30293.7267,-0.849032208],[2.67703787,0.00297318329,-7.7376969e-07,9.44336689e-11,-4.26900959e-15,-29885.8938,6.88255571]]],
    ["CO2",{"C":1,"O":2},[200.0,1000.0,6000.0],[[2.35677352,0.00898459677,-7.12356269e-06,2.45919022e-09,-1.43699548e-13,-48371.9697,9.90105222],[4.63659493,0.00274131991,-9.95828531e-07,1.60373011e-10,-9.16103468e-15,-49024.9341,-1.93534855]]],
    ["CO",{"C":1,"O":1},[200.0,1000.0,6000.0],[[3.57953347,-0.00061035368,1.01681433e-06,9.07005884e-10,-9.04424499e-13,-14344.086,3.50840928],[3.04848583,0.00135172818,-4.85794075e-07,7.88536486e-11,-4.69807489e-15,-14266.1171,6.0170979]]],
    ["OH",{"H":1,"O":1},[200.0,1000.0,6000.0],[[3.99201543,-0.00240131752,4.61793841e-06,-3.88113333e-09,1.3641147e-12,3615.08056,-0.103925458],[2.83864607,0.00110725586,-2.93914978e-07,4.20524247e-11,-2.42169092e-15,3943.95852,5.84452662]]],
    ["H",{"H":1},[200.0,1000.0,6000.0],[[2.5,0.0,0.0,0.0,0.0,25473.6599,-0.446682853],[2.50000286,-5.65334214e-09,3.63251723e-12,-9.1994972e-16,7.95260746e-20,25473.6589,-0.446698494]]],
    ["O",{"O":1},[200.0,1000.0,6000.0],[[3.1682671,-0.00327931884,6.64306396e-06,-6.12806624e-09,2.11265971e-12,29122.2592,2.05193346],[2.54363697,-2.73162486e-05,-4.1902952e-09,4.95481845e-12,-4.79553694e-16,29226.012,4.92229457]]],
    ["NO",{"N":1,"O":1},[200.0,1000.0,6000.0],[[4.21859896,-0.00463988124,1.10443049e-05,-9.34055507e-09,2.80554874e-12,9845.09964,2.28061001],[3.26071234,0.00119101135,-4.29122646e-07,6.94481463e-11,-4.03295681e-15,9921.43132,6.36900518]]],
    ["N",{"N":1},[200.0,1000.0,6000.0],[[2.5,0.0,0.0,0.0,0.0,56104.6378,4.19390932],[2.41594293,0.0001748906,-1.19023667e-07,3.02262387e-11,-2.0360979e-15,56133.7748,4.64960986]]],
    ["HO2",{"H":1,"O":2},[200.0,1000.0,6000.0],[[4.30179801,-0.00474912051,2.11582891e-05,-2.42763894e-08,9.29225124e-12,294.80804,3.71666245],[4.17228728,0.00188117647,-3.46277408e-07,1.94657853e-11,1.76254294e-16,61.8102964,2.95767746]]],
    ["Ar",{"Ar":1},[200.0,6000.0,6000.0],[[2.5,0.0,0.0,0.0,0.0,-745.375,4.37967491],[2.5,0.0,0.0,0.0,0.0,-745.375,4.37967491]]],
    ["NO2",{"N":1,"O":2},[200.0,1000.0,6000.0],[[3.94403907,-0.00158547444,1.66578984e-05,-2.04754478e-08,7.83503265e-12,2896.59865,6.31196225],[4.88474429,0.00217241639,-8.2807902e-07,1.57477293e-10,-1.05110549e-14,2316.48462,-0.117357075]]],
    ["N2O",{"N":2,"O":1},[200.0,1000.0,6000.0],[[2.2571686,0.0113046338,-1.3671035e-05,9.68162098e-09,-2.93055583e-12,8741.77146,10.7579154],[4.82318873,0.00262685279,-9.58426058e-07,1.59991296e-10,-9.77416939e-15,8073.35662,-2.202366]]],
    ["CH4",{"C":1,"H":4},[200.0,1000.0,6000.0],[[5.14987613,-0.0136709788,4.91800599e-05,-4.84743026e-08,1.66693956e-11,-10246.6476,-4.64130376],[1.63552643,0.0100842795,-3.36916254e-06,5.34958667e-10,-3.15518833e-14,-10005.6455,9.99313326]]],
    ["C3H8",{"C":3,"H":8},[200.0,1000.0,6000.0],[[4.2110262,0.00171599803,7.06183472e-05,-9.19594116e-08,3.64421372e-11,-14381.2106,5.60930491],[6.66789363,0.0206120214,-7.36553027e-06,1.18440761e-09,-7.0695321e-14,-16274.8521,-13.1859503]]],
    ["C8H18",{"C":8,"H":18},[200.0,1000.0,6000.0],[[0.815737338,0.0732643959,1.78300688e-05,-6.9358962e-08,3.21629382e-11,-30477.2862,24.1509994],[15.9899273,0.055318479,-1.95267072e-05,3.11779172e-09,-1.85312577e-13,-35875.7973,-60.1161414]]],
    ["C12H23",{"C":12,"H":23},[273.15,1000.0,5000.0],[[2.0869217,0.13314965,-8.1157452e-05,2.9409286e-08,-6.5195213e-12,-35912.814,27.3552972],[24.880201,0.078250048,-3.1550973e-05,5.78789e-09,-3.9827968e-13,-43110.684,-93.6552468]]],
    ["NH3",{"H":3,"N":1},[200.0,1000.0,6000.0],[[4.30177808,-0.0047712733,2.19341619e-05,-2.29856489e-08,8.28992268e-12,-6748.06394,-0.690644393],[2.71709692,0.00556856338,-1.76886396e-06,2.6741726e-10,-1.52731419e-14,-6584.51989,6.09289837]]],
    ["N2H4",{"H":4,"N":2},[200.0,1000.0,6000.0],[[3.83472149,-0.000649129555,3.76848463e-05,-5.00709182e-08,2.03362064e-11,10089.3925,5.7527203],[4.93957357,0.00875017187,-2.99399058e-06,4.67278418e-10,-2.73068599e-14,9282.65548,-2.69439772]]],
    ["C2H5OH",{"C":2,"H":6,"O":1},[200.0,1000.0,6000.0],[[4.85868178,-0.0037400674,6.95550267e-05,-8.86541147e-08,3.5168443e-11,-29996.1309,4.80192294],[6.5628977,0.0152034264,-5.38922247e-06,8.62150224e-10,-5.12824683e-14,-31525.7984,-9.47557644]]]];
  const EL = ["C", "H", "O", "N", "Ar"];
  const ATW = { C: 12.011, H: 1.008, O: 15.999, N: 14.007, Ar: 39.948 };          // g/mol
  const SP = NASA.map(([name, el, Tr, c]) => ({ name, el, Tr, lo: c[0], hi: c.length > 1 ? c[1] : c[0], a: EL.map((e) => el[e] || 0), M: EL.reduce((s, e) => s + (el[e] || 0) * ATW[e], 0) / 1000 }));
  const IDX = Object.fromEntries(SP.map((s, i) => [s.name, i]));
  const coef = (s, T) => (T < s.Tr[1] ? s.lo : s.hi);
  // dimensionless cp/R, h/RT, s/R of one species (T clipped to the fitted range; beyond it the slope is held)
  const cpR = (s, T) => { T = Math.min(Math.max(T, s.Tr[0]), s.Tr[2]); const a = coef(s, T); return a[0] + T * (a[1] + T * (a[2] + T * (a[3] + T * a[4]))); };
  const hRT = (s, T) => { const Tc = Math.min(Math.max(T, s.Tr[0]), s.Tr[2]), a = coef(s, Tc); const h = a[0] + Tc * (a[1] / 2 + Tc * (a[2] / 3 + Tc * (a[3] / 4 + Tc * a[4] / 5))) + a[5] / Tc; return (h * Tc + cpR(s, Tc) * (T - Tc)) / T; };
  const sR = (s, T) => { const Tc = Math.min(Math.max(T, s.Tr[0]), s.Tr[2]), a = coef(s, Tc); return a[0] * Math.log(Tc) + Tc * (a[1] + Tc * (a[2] / 2 + Tc * (a[3] / 3 + Tc * a[4] / 4))) + a[6] + cpR(s, Tc) * Math.log(T / Tc); };
  const C = { RU, P0, G0, species: SP, idx: IDX, cpR, hRT, sR };

  /* ---------- fuels and oxidisers. Gas ones use the NASA species at their temperature; liquids carry a heat of formation
     (J/mol, CEA thermo.inp values at the stated temperature). formula: element moles per mole. */
  C.FUELS = {
    CH4: { name: "Methane (natural gas)", sp: "CH4", LHV: 50.0e6 },
    H2: { name: "Hydrogen", sp: "H2", LHV: 120.0e6 },
    C3H8: { name: "Propane", sp: "C3H8", LHV: 46.35e6 },
    JetA: { name: "Jet-A (kerosene vapour)", sp: "C12H23", LHV: 43.2e6 },
    NH3: { name: "Ammonia", sp: "NH3", LHV: 18.6e6 },
    C8H18: { name: "Iso-octane (gasoline)", sp: "C8H18", LHV: 44.3e6 },
    // rocket propellants (liquids)
    LH2: { name: "Liquid hydrogen (20 K)", formula: { H: 2 }, hf: -9012, rocket: true },
    RP1: { name: "RP-1 kerosene", formula: { C: 1, H: 1.9423 }, hf: -24717.7, rocket: true },
    LCH4: { name: "Liquid methane (112 K)", formula: { C: 1, H: 4 }, hf: -89233, rocket: true },
    N2H4: { name: "Hydrazine (liquid)", formula: { N: 2, H: 4 }, hf: 50630, rocket: true },
    JetAL: { name: "Jet-A (liquid)", formula: { C: 12, H: 23 }, hf: -303467, rocket: true },
  };
  C.OXIDIZERS = {
    air: { name: "Air", mix: { O2: 0.20946, N2: 0.78102, Ar: 0.00952 } },
    O2: { name: "Oxygen gas", mix: { O2: 1 } },
    LOX: { name: "Liquid oxygen (90 K)", formula: { O: 2 }, hf: -12979, rocket: true },
    N2O4: { name: "Nitrogen tetroxide (liquid)", formula: { N: 2, O: 4 }, hf: -19564, rocket: true },
  };
  const molarMass = (f) => Object.entries(f).reduce((s, [e, n]) => s + n * ATW[e], 0) / 1000;
  /* one kg of a substance: element moles b (per kg) and enthalpy h (J/kg) */
  function substance(o, T) {
    if (o.sp) { const s = SP[IDX[o.sp]]; return { b: s.a.map((x) => x / s.M), h: hRT(s, T) * RU * T / s.M, M: s.M, sp: { [o.sp]: 1 / s.M } }; }
    if (o.mix) { let M = 0; for (const [k, x] of Object.entries(o.mix)) M += x * SP[IDX[k]].M; const b = EL.map(() => 0), sp = {}; let h = 0;
      for (const [k, x] of Object.entries(o.mix)) { const s = SP[IDX[k]], n = x / M; s.a.forEach((a, i) => { b[i] += a * n; }); h += n * hRT(s, T) * RU * T; sp[k] = n; } return { b, h, M, sp }; }
    const M = molarMass(o.formula); return { b: EL.map((e) => (o.formula[e] || 0) / M), h: o.hf / M, M, liquid: true };
  }
  C.substance = substance;
  // stoichiometric oxidiser / fuel mass ratio (products CO2, H2O, N2)
  function stoich(fu, ox) {
    const need = (b) => 2 * b[0] + 0.5 * b[1] - b[2];        // O atoms needed per kg (C -> CO2, H -> H2O), minus O carried
    return need(fu.b) / -need(ox.b);
  }
  C.stoich = (fuel, oxid) => stoich(substance(C.FUELS[fuel], 298.15), substance(C.OXIDIZERS[oxid || "air"], 298.15));
  /* a reactant mixture: { fuel, oxid, phi | OF, Tf, To } -> per kg of mixture: b, h, Yf (fuel mass fraction), OF */
  C.mix = function (o) {
    const fu = substance(C.FUELS[o.fuel], o.Tf || o.T || 298.15), ox = substance(C.OXIDIZERS[o.oxid || "air"], o.To || o.T || 298.15);
    const st = stoich(fu, ox), OF = o.OF != null ? +o.OF : st / (o.phi != null ? +o.phi : 1), Yf = 1 / (1 + OF);
    return { b: fu.b.map((x, i) => Yf * x + (1 - Yf) * ox.b[i]), h: Yf * fu.h + (1 - Yf) * ox.h, Yf, OF, phi: st / OF, OFst: st, fu, ox,
      M: 1 / (Yf / fu.M + (1 - Yf) / ox.M) };
  };

  /* ---------- equilibrium at (T, p) for element moles b (per kg): CEA's Newton iteration on ln n_j and ln n, with the
     element potentials pi as Lagrange multipliers. Only species whose elements are present take part. */
  const PROD = ["N2", "O2", "H2", "H2O", "CO2", "CO", "OH", "H", "O", "NO", "N", "HO2", "Ar", "NO2", "N2O"].map((n) => IDX[n]);
  function solveLin(A, y) {
    const n = y.length;
    for (let k = 0; k < n; k++) { let p = k; for (let i = k + 1; i < n; i++) if (Math.abs(A[i][k]) > Math.abs(A[p][k])) p = i;
      [A[k], A[p]] = [A[p], A[k]]; [y[k], y[p]] = [y[p], y[k]]; const d = A[k][k] || 1e-300;
      for (let i = k + 1; i < n; i++) { const f = A[i][k] / d; if (!f) continue; for (let j = k; j < n; j++) A[i][j] -= f * A[k][j]; y[i] -= f * y[k]; } }
    for (let k = n - 1; k >= 0; k--) { let s = y[k]; for (let j = k + 1; j < n; j++) s -= A[k][j] * y[j]; y[k] = s / (A[k][k] || 1e-300); }
    return y;
  }
  function eqTP(b, T, p, warm) {
    const act = EL.map((e, i) => b[i] > 1e-12), els = EL.map((e, i) => i).filter((i) => act[i]);
    const sp = PROD.filter((j) => SP[j].a.every((a, i) => !a || act[i]));
    const ns = sp.length, ne = els.length, g = sp.map((j) => hRT(SP[j], T) - sR(SP[j], T)), lp = Math.log(p / P0);
    let ln = new Float64Array(ns), lnN;
    if (warm && warm.sp && warm.sp.length === ns && warm.sp.every((j, k) => j === sp[k])) { ln = Float64Array.from(warm.ln); lnN = warm.lnN; }
    else { const n0 = 0.1 * Object.values(b).reduce((s, x) => s + x, 0) * 2 + 1e-3; lnN = Math.log(n0); ln.fill(Math.log(n0 / ns)); }
    let ok = false;
    for (let it = 0; it < 300; it++) {
      const n = ln.map(Math.exp), N = Math.exp(lnN), mu = sp.map((j, k) => g[k] + ln[k] - lnN + lp);
      const A = Array.from({ length: ne + 1 }, () => new Float64Array(ne + 1)), y = new Float64Array(ne + 1);
      let sn = 0, snm = 0; for (let k = 0; k < ns; k++) { sn += n[k]; snm += n[k] * mu[k]; }
      els.forEach((ek, r) => {
        let bk = 0, bmu = 0;
        for (let k = 0; k < ns; k++) { const akj = SP[sp[k]].a[ek]; if (!akj) continue; bk += akj * n[k]; bmu += akj * n[k] * mu[k];
          els.forEach((ei, c) => { const aij = SP[sp[k]].a[ei]; if (aij) A[r][c] += akj * aij * n[k]; }); }
        A[r][ne] = bk; y[r] = b[ek] - bk + bmu;
      });
      els.forEach((ei, c) => { let s = 0; for (let k = 0; k < ns; k++) s += SP[sp[k]].a[ei] * n[k]; A[ne][c] = s; });
      A[ne][ne] = sn - N; y[ne] = N - sn + snm;
      const x = solveLin(A, y), dlnN = x[ne];
      const d = sp.map((j, k) => -mu[k] + els.reduce((s, ei, c) => s + SP[j].a[ei] * x[c], 0) + dlnN);
      let l1 = 5 * Math.abs(dlnN), l2 = 1;
      for (let k = 0; k < ns; k++) { const lx = ln[k] - lnN; if (lx > -18.420681) { if (d[k] > 0) l1 = Math.max(l1, Math.abs(d[k])); }
        else if (d[k] >= 0 && d[k] - dlnN > 0) l2 = Math.min(l2, Math.abs((-lx - 9.2103404) / (d[k] - dlnN))); }
      const lam = Math.min(1, l1 > 2 ? 2 / l1 : 1, l2);
      for (let k = 0; k < ns; k++) ln[k] = Math.max(ln[k] + lam * d[k], -700);
      lnN += lam * dlnN;
      let conv = Math.abs(dlnN) < 5e-7; for (let k = 0; k < ns && conv; k++) if (n[k] * Math.abs(d[k]) / sn > 5e-7) conv = false;
      if (conv && it > 1) { ok = true; break; }
    }
    return state(sp, ln, lnN, T, p, ok);
  }
  function state(sp, ln, lnN, T, p, ok) {
    const n = Array.from(ln, Math.exp), N = n.reduce((s, x) => s + x, 0);
    let h = 0, s = 0, cp = 0; const X = {};
    sp.forEach((j, k) => { const S = SP[j]; h += n[k] * hRT(S, T) * RU * T; cp += n[k] * cpR(S, T) * RU; const xk = n[k] / N; if (xk > 0) s += n[k] * RU * (sR(S, T) - Math.log(xk) - Math.log(p / P0)); X[S.name] = xk; });
    const M = 1 / N, R = RU * N;
    return { T, p, h, s, cp, M, R, rho: p / (R * T), X, n, N, gammaF: cp / (cp - R), sp, ln: Float64Array.from(ln), lnN, ok };
  }
  // the same mixture with its composition held fixed (frozen) at another T and p
  function frozenAt(st, T, p) { return state(st.sp, st.ln, st.lnN, T, p, true); }
  /* T from a target (h or s) by safeguarded secant iteration; f(T) returns the state */
  function solveT(target, key, f, T0) {
    let lo = 200, hi = 6000, T = T0 || 2000, st = f(T), r = st[key] - target, Tp = T * 1.05, sp = f(Tp), rp = sp[key] - target;
    for (let it = 0; it < 60; it++) {
      if (r > 0) hi = Math.min(hi, T); else lo = Math.max(lo, T);
      let Tn = Math.abs(r - rp) > 1e-30 ? T - r * (T - Tp) / (r - rp) : 0.5 * (lo + hi);
      if (!(Tn > lo && Tn < hi)) Tn = 0.5 * (lo + hi);
      Tp = T; rp = r; T = Tn; st = f(T, st); r = st[key] - target;
      if (Math.abs(T - Tp) < 1e-4 * T) break;
    }
    return st;
  }
  C.eqTP = (b, T, p) => eqTP(b, T, p);
  C.eqHP = (b, h, p, T0) => { let w = null; return solveT(h, "h", (T) => (w = eqTP(b, T, p, w)), T0); };
  C.eqSP = (b, s, p, T0) => { let w = null; return solveT(s, "s", (T) => (w = eqTP(b, T, p, w)), T0); };
  /* adiabatic flame: { fuel, oxid, phi, T (reactants), p } */
  C.flame = (o) => { const m = C.mix(o), st = C.eqHP(m.b, m.h, o.p || 101325, 2000); st.mix = m; return st; };

  /* ---------- rocket: infinite-area chamber at pc; shifting (equilibrium) or frozen expansion through the throat to an
     exit of area ratio eps (or to exit pressure pe). Throat = maximum mass flux; I_sp = (u_e + (p_e - p_a) A_e / mdot) / g0. */
  C.rocket = function (o) {
    const m = C.mix({ fuel: o.fuel, oxid: o.oxid || "LOX", OF: o.OF, phi: o.phi, Tf: o.Tf, To: o.To }), pc = o.pc || 7e6, pa = o.pa != null ? o.pa : 101325;
    const ch = C.eqHP(m.b, m.h, pc, 3000), frozen = !!o.frozen;
    const at = (p, T0) => frozen ? solveT(ch.s, "s", (T) => frozenAt(ch, T, p), T0) : C.eqSP(m.b, ch.s, p, T0);
    const G = (st) => st.rho * Math.sqrt(Math.max(0, 2 * (ch.h - st.h)));
    // throat: golden-section on p / pc
    let a = 0.4, c = 0.8; const gr = 0.618034; let x1 = c - gr * (c - a), x2 = a + gr * (c - a), s1 = at(x1 * pc, ch.T * 0.9), s2 = at(x2 * pc, ch.T * 0.9);
    for (let it = 0; it < 40; it++) { if (G(s1) > G(s2)) { c = x2; x2 = x1; s2 = s1; x1 = c - gr * (c - a); s1 = at(x1 * pc, s2.T); } else { a = x1; x1 = x2; s1 = s2; x2 = a + gr * (c - a); s2 = at(x2 * pc, s1.T); } }
    const th = G(s1) > G(s2) ? s1 : s2, Gt = G(th), cstar = pc / Gt;
    // exit
    let ex;
    if (o.pe) ex = at(o.pe, th.T * 0.6);
    else { const eps = o.eps || 40; let lo = Math.log(th.p * 1e-6), hi = Math.log(th.p * 0.999), e = null;
      for (let it = 0; it < 60; it++) { const mid = 0.5 * (lo + hi); e = at(Math.exp(mid), e ? e.T : th.T * 0.6); const r = Gt / G(e); if (r > eps) lo = mid; else hi = mid; } ex = e; }
    const ue = Math.sqrt(2 * (ch.h - ex.h)), eps = Gt / G(ex), Isp = (p) => (ue + (ex.p - p) * eps / Gt) / G0;
    const g = ch.gammaF;
    return { mix: m, chamber: ch, throat: th, exit: ex, Tc: ch.T, Mc: ch.M, gamma: g, cstar, eps, pe: ex.p, Te: ex.T, ue, Me: ue / Math.sqrt(ex.gammaF * ex.R * ex.T),
      IspVac: Isp(0), IspSL: Isp(pa), Cf: (Gt * ue + (ex.p - pa) * eps) / pc, CfVac: (ue + ex.p * eps / Gt) / cstar, frozen };
  };

  /* ---------- Chapman-Jouguet detonation: equilibrium burnt gas on the Hugoniot; the CJ speed is the minimum wave speed
     D = v1 sqrt((p2 - p1) / (v1 - v2)) over the burnt density. */
  C.cj = function (o) {
    const m = C.mix(o), p1 = o.p || 101325, T1 = o.T || 298.15;
    const s1 = (() => { const fu = m.fu, ox = m.ox; let N = 0; const nsp = {}; for (const [k, v] of Object.entries(fu.sp || {})) nsp[k] = (nsp[k] || 0) + m.Yf * v; for (const [k, v] of Object.entries(ox.sp || {})) nsp[k] = (nsp[k] || 0) + (1 - m.Yf) * v; for (const v of Object.values(nsp)) N += v; let cp = 0; for (const [k, v] of Object.entries(nsp)) cp += v / N * cpR(SP[IDX[k]], T1); return { rho: p1 / (RU * N * T1), h: m.h, g: cp / (cp - 1) }; })();
    const v1 = 1 / s1.rho;
    const post = (rr) => {                          // burnt gas at density rr * rho1 on the Hugoniot
      const v2 = v1 / rr; let w = null, p2 = p1 * 15;
      const f = (T) => { for (let k = 0; k < 8; k++) { w = eqTP(m.b, T, p2, w); const pn = RU * w.N * T / v2; if (Math.abs(pn - p2) < 1e-7 * p2) break; p2 = pn; } return w; };
      const st = solveT(0, "hug", (T) => { const z = f(T); z.hug = z.h - s1.h - 0.5 * (z.p - p1) * (v1 + v2); return z; }, 2800);
      return { st, D: v1 * Math.sqrt((st.p - p1) / (v1 - v2)) };
    };
    let a = 1.4, c = 2.4; const gr = 0.618034; let x1 = c - gr * (c - a), x2 = a + gr * (c - a), f1 = post(x1), f2 = post(x2);
    for (let it = 0; it < 30; it++) { if (f1.D < f2.D) { c = x2; x2 = x1; f2 = f1; x1 = c - gr * (c - a); f1 = post(x1); } else { a = x1; x1 = x2; f1 = f2; x2 = a + gr * (c - a); f2 = post(x2); } }
    const r = f1.D < f2.D ? f1 : f2;
    return { D: r.D, p2: r.st.p, T2: r.st.T, rho1: s1.rho, rho2: r.st.rho, M1: r.D / Math.sqrt(s1.g * RU / m.M * T1) };
  };

  /* ---------- global (one-step) kinetics F + s O2 -> products, rate in mol/(m3 s) = A [F]^a [O2]^b exp(-Ta/T)
     (concentrations in mol/m3). Exponents and activation energies: Westbrook & Dryer (1981) for the hydrocarbons,
     Marinov et al. (1996) for hydrogen; A is calibrated so that the 1D flame below (and so the 2D solver, which uses
     the same transport and gas model) gives the measured laminar flame speed of the stoichiometric mixture
     (sl, at Tu and 1 atm). The calibration is done once, offline (tests/comb.js), and stored here. */
  C.GLOBAL = {
    CH4: { a: 0.5, b: 0.5, Ea: 108750, A: 5.6171e+07, sl: 0.3777, Tu: 298.15, phiLean: 0.7, slLean: 0.1935,
      fPhi: [[0.6,0.3958],[0.7,0.591],[0.8,0.7375],[0.9,0.8629],[1,1],[1.1,0.8911],[1.2,0.7009],[1.3,0.4068],[1.4,0.1706]],
      ref: [[0.6,0.1143],[0.7,0.1935],[0.8,0.2721],[0.9,0.3366],[1,0.3777],[1.1,0.3804],[1.2,0.3332],[1.3,0.2359],[1.4,0.1396]] },
    C3H8: { a: 0.5, b: 0.5, Ea: 157500, A: 9.7589e+08, sl: 0.40, Tu: 298.15, phiLean: 0.7, slLean: 0.2049,
      fPhi: [[0.6,0.8011],[0.7,0.8713],[0.8,0.8717],[0.9,0.8939],[1,1],[1.1,0.8207],[1.2,0.644],[1.3,0.3941],[1.4,0.1781]],
      ref: [[0.6,0.121],[0.7,0.2049],[0.8,0.2882],[0.9,0.3565],[1,0.4],[1.1,0.4029],[1.2,0.3529],[1.3,0.2498],[1.4,0.1478]] },
    JetA: { a: 0.5, b: 0.5, Ea: 204727, A: 8.1217e+09, sl: 0.58, Tu: 400, phiLean: 0.7, slLean: 0.2971,
      fPhi: [[0.6,1.092],[0.7,1.002],[0.8,0.9058],[0.9,0.8833],[1,1],[1.1,0.7506],[1.2,0.5732],[1.3,0.3559],[1.4,0.1704]],
      ref: [[0.6,0.1755],[0.7,0.2971],[0.8,0.4178],[0.9,0.5169],[1,0.58],[1.1,0.5841],[1.2,0.5117],[1.3,0.3623],[1.4,0.2144]] },
    C8H18: { a: 0.5, b: 0.5, Ea: 172734, A: 1.1153e+09, sl: 0.33, Tu: 298.15, phiLean: 0.7, slLean: 0.1691,
      fPhi: [[0.6,1.02],[0.7,0.9978],[0.8,0.9255],[0.9,0.9072],[1,1],[1.1,0.8041],[1.2,0.6345],[1.3,0.3974],[1.4,0.1863]],
      ref: [[0.6,0.0999],[0.7,0.1691],[0.8,0.2377],[0.9,0.2941],[1,0.33],[1.1,0.3324],[1.2,0.2911],[1.3,0.2061],[1.4,0.122]] },
    H2: { a: 0.5, b: 0.5, Ea: 205488, A: 9.5799e+11, sl: 2.3152, Tu: 298.15, phiLean: 0.7, slLean: 1.2104,
      fPhi: [[0.6,1.162],[0.7,1.002],[0.8,0.8666],[0.9,0.8415],[1,1],[1.1,0.8662],[1.2,0.9024],[1.3,1.042],[1.4,1.233]],
      ref: [[0.6,0.7625],[0.7,1.2104],[0.8,1.6364],[0.9,2.0062],[1,2.3152],[1.1,2.5658],[1.2,2.7631],[1.3,2.9093],[1.4,3.0184]] },
    NH3: { a: 0.5, b: 0.5, Ea: 210820, A: 5.9892e+09, sl: 0.070, Tu: 298.15, phiLean: 0.7, slLean: 0.028,
      fPhi: [[0.7,1.003],[0.8,1.058],[0.9,0.9677],[1,1],[1.1,1.087],[1.2,1.04],[1.3,0.7839],[1.4,0.514]],
      ref: [[0.7,0.028],[0.8,0.045],[0.9,0.058],[1,0.068],[1.1,0.071],[1.2,0.062],[1.3,0.045],[1.4,0.03]] },
  };
  /* the effective gas of the 2D solver for a fuel / oxidiser pair: constant gamma and R, heat release Q per kg of fuel
     chosen so that the stoichiometric adiabatic flame temperature equals the equilibrium one (dissociation included) */
  C.gasModel = function (fuel, oxid, o) {
    o = o || {}; const Tu = o.Tu || 298.15, p = o.p || 101325, phi = o.phi || 1;
    const fl = C.flame({ fuel, oxid: oxid || "air", phi, T: Tu, p }), m = fl.mix;
    const Rr = RU / m.M, Rp = fl.R, R = 0.5 * (Rr + Rp);
    // reactant frozen cp at Tu and burnt (frozen) cp at T_ad: the mean of the two
    let cpr = 0; for (const [k, n] of Object.entries(Object.assign({}, ...[m.fu.sp || {}, m.ox.sp || {}].map((d, i) => Object.fromEntries(Object.entries(d).map(([kk, v]) => [kk, v * (i ? 1 - m.Yf : m.Yf)])))))) cpr += n * cpR(SP[IDX[k]], Tu) * RU;
    const cp = 0.5 * (cpr + fl.cp), gamma = cp / (cp - R);
    const s = m.OFst * (m.ox.sp && m.ox.sp.O2 ? m.ox.sp.O2 * 0.031998 : 1), YO = (1 - m.Yf) * (m.ox.sp && m.ox.sp.O2 ? m.ox.sp.O2 * 0.031998 : 1);   // s: kg O2 per kg fuel
    const defic = Math.min(m.Yf, YO / s), Q = cp * (fl.T - Tu) / defic;
    const G = C.GLOBAL[fuel] || C.GLOBAL.CH4;
    // heat release per kg of fuel burnt at each equivalence ratio, so that T_ad(phi) follows equilibrium (rich mixtures make
    // CO and H2 instead of CO2 and H2O: a one-step model with a fixed Q would burn rich mixtures far too hot)
    const qPhi = [0.25, 0.4, 0.55, 0.7, 0.85, 1, 1.15, 1.3, 1.5, 1.75, 2, 2.5, 3, 4], qTab = qPhi.map((ph) => {
      const f2 = C.flame({ fuel, oxid: oxid || "air", phi: ph, T: Tu, p }), Y = f2.mix.Yf, Yo2 = (1 - Y) * (m.ox.sp && m.ox.sp.O2 ? m.ox.sp.O2 * 0.031998 : 1);
      return cp * (f2.T - Tu) / Math.min(Y, Yo2 / s) / Q; });
    return { fuel, qPhi, qTab, oxid: oxid || "air", gamma, R, cp, Q, s, Yf: m.Yf, Yo: YO, YoAir: (m.ox.sp && m.ox.sp.O2 ? m.ox.sp.O2 * 0.031998 : 1), Tad: fl.T, Tu, p, phi,
      MF: SP[IDX[C.FUELS[fuel].sp]] ? SP[IDX[C.FUELS[fuel].sp]].M : 0.016, a: G.a, b: G.b, Ta: G.Ea / RU, A: G.A, fPhi: G.fPhi || null, OFst: m.OFst };
  };
  /* reaction rate of the global step, kg of fuel per m3 per s (regularised so a negative fuel exponent stays finite) */
  // Q multiplier at equivalence ratio phi (1 at phi = 1)
  C.qOf = (gm, phi) => { const P = gm.qPhi, q = gm.qTab; if (!P || !(phi > 0)) return 1; if (phi <= P[0]) return q[0]; if (phi >= P[P.length - 1]) return q[q.length - 1];
    let k = 1; while (P[k] < phi) k++; const w = (phi - P[k - 1]) / (P[k] - P[k - 1]); return q[k - 1] + w * (q[k] - q[k - 1]); };
  // pre-exponential adjustment f(phi) (the PEA method of Franzelli et al., Combust. Flame 2010): the one-step rate times
  // a smooth function of the local equivalence ratio, fitted so the flame speed follows the reference curve at every phi
  C.fOf = (gm, phi) => { const T = gm.fPhi; if (!T || !(phi > 0)) return 1; if (phi <= T[0][0]) return T[0][1]; if (phi >= T[T.length - 1][0]) return T[T.length - 1][1];
    let k = 1; while (T[k][0] < phi) k++; const w = (phi - T[k - 1][0]) / (T[k][0] - T[k - 1][0]); return Math.exp((1 - w) * Math.log(T[k - 1][1]) + w * Math.log(T[k][1])); };
  C.rate = (gm, rho, T, Yf, Yo, phi) => {
    if (!(Yf > 0 && Yo > 0)) return 0;
    const cf = rho * Yf / gm.MF, co = rho * Yo / 0.031998, cf0 = 0.01 * rho * gm.Yf / gm.MF;
    const fa = gm.a < 1 ? cf * Math.pow(cf + cf0, gm.a - 1) : Math.pow(cf, gm.a);
    return gm.MF * gm.A * (phi != null ? C.fOf(gm, phi) : 1) * fa * Math.pow(co, gm.b) * Math.exp(-gm.Ta / T);
  };
  /* ---------- 1D premixed flame (steady, flame frame), Lewis number 1, the 2D solver's transport (Sutherland mu,
     Pr = 0.72): m cp dT/dx = d/dx(k dT/dx) + Q w(T). Newton on T and the eigenvalue m with T pinned mid-flame. */
  const sutherland = (T) => 1.716e-5 * Math.pow(T / 273.15, 1.5) * (273.15 + 110.4) / (T + 110.4);
  C.flameSpeed = function (gm, o) {
    o = o || {}; const phi = o.phi != null ? o.phi : gm.phi, Tu = o.Tu || gm.Tu, p = o.p || gm.p, PR = 0.72, cp = gm.cp, R = gm.R;
    const Yf0 = 1 / (1 + gm.OFst / phi), Yo0 = (1 - Yf0) * gm.YoAir, Qp = gm.Q * C.qOf(gm, phi), Tb = Tu + Qp * Math.min(Yf0, Yo0 / gm.s) / cp;
    const N = o.N || 600, al = sutherland(Tu) / PR / (p / (R * Tu)), S0 = o.S0 || 0.4, Lx = o.L || 60 * al / S0, dx = Lx / (N - 1);
    const T = new Float64Array(N), kf = new Float64Array(N);
    for (let i = 0; i < N; i++) T[i] = Tu + (Tb - Tu) * 0.5 * (1 + Math.tanh((i * dx - 0.35 * Lx) / (4 * al / S0)));
    let m = (p / (R * Tu)) * S0;
    const ifix = Math.round(0.35 * (N - 1)), Tfix = Tu + 0.5 * (Tb - Tu);
    const src = (Ti) => { const c = cp * (Ti - Tu) / Qp, rho = p / (R * Ti); return Qp * C.rate(gm, rho, Ti, Yf0 - c, Yo0 - gm.s * c, phi); };
    let dtau = 0.2 * al / (S0 * S0);           // pseudo time step (s): implicit time marching that becomes Newton as it grows
    const lo = new Float64Array(N), di = new Float64Array(N), up = new Float64Array(N), rh = new Float64Array(N), cm = new Float64Array(N);
    const tri = (r) => { const c2 = new Float64Array(N), d2 = new Float64Array(N), x = new Float64Array(N); c2[0] = up[0] / di[0]; d2[0] = r[0] / di[0];
      for (let i = 1; i < N; i++) { const w = di[i] - lo[i] * c2[i - 1]; c2[i] = up[i] / w; d2[i] = (r[i] - lo[i] * d2[i - 1]) / w; }
      x[N - 1] = d2[N - 1]; for (let i = N - 2; i >= 0; i--) x[i] = d2[i] - c2[i] * x[i + 1]; return x; };
    let res = 0, it = 0;
    for (it = 0; it < 400; it++) {
      for (let i = 0; i < N - 1; i++) { const Tm = 0.5 * (T[i] + T[i + 1]); kf[i] = cp * sutherland(Tm) / PR; }
      res = 0;
      for (let i = 0; i < N; i++) {
        if (i === 0) { lo[i] = 0; di[i] = 1; up[i] = 0; rh[i] = -(T[0] - Tu); cm[i] = 0; continue; }
        if (i === N - 1) { lo[i] = -1; di[i] = 1; up[i] = 0; rh[i] = -(T[i] - T[i - 1]); cm[i] = 0; continue; }
        const w = src(T[i]), dw = (src(T[i] + 0.01) - w) / 0.01;
        const Ri = m * cp * (T[i + 1] - T[i - 1]) / (2 * dx) - (kf[i] * (T[i + 1] - T[i]) - kf[i - 1] * (T[i] - T[i - 1])) / (dx * dx) - w;
        lo[i] = -m * cp / (2 * dx) - kf[i - 1] / (dx * dx); up[i] = m * cp / (2 * dx) - kf[i] / (dx * dx); di[i] = (kf[i] + kf[i - 1]) / (dx * dx) - dw + p / (R * T[i]) * cp / dtau;
        rh[i] = -Ri; cm[i] = cp * (T[i + 1] - T[i - 1]) / (2 * dx); res = Math.max(res, Math.abs(Ri));
      }
      // bordered system: J dT + cm dm = rh, with dT[ifix] = Tfix - T[ifix] replacing nothing (extra equation)
      const y = tri(rh), z = tri(cm), dm = (y[ifix] - (Tfix - T[ifix])) / z[ifix];
      let mx = 0; for (let i = 0; i < N; i++) { const d = y[i] - z[i] * dm; mx = Math.max(mx, Math.abs(d)); }
      const lam = Math.min(1, 200 / Math.max(mx, 1e-30));
      for (let i = 0; i < N; i++) T[i] = Math.min(Math.max(T[i] + lam * (y[i] - z[i] * dm), Tu), Tb * 1.02);
      m = Math.max(m + lam * dm, 1e-6);
      dtau = Math.min(dtau * (lam === 1 ? 2 : 0.7), 1e6);
      if (mx < 1e-2 && dtau > 1e3 && it > 3) break;
    }
    const SL = m / (p / (R * Tu));
    let gmax = 0; for (let i = 1; i < N; i++) gmax = Math.max(gmax, (T[i] - T[i - 1]) / dx);
    return { SL, Tb, delta: (Tb - Tu) / gmax, iterations: it, T, dx, ok: it < 400 };
  };
  /* calibrate A (offline): the flame speed scales with sqrt(A) */
  C.calibrate = function (fuel, A0) {
    const G = C.GLOBAL[fuel]; G.A = A0 || G.A || 1e10;
    for (let k = 0; k < 8; k++) { const gm = C.gasModel(fuel, "air", { Tu: G.Tu }); const f = C.flameSpeed(gm, { S0: G.sl });
      const r = G.sl / f.SL; G.A *= r * r; if (Math.abs(r - 1) < 1e-4) break; }
    return G.A;
  };
  /* calibrate A and Ea (offline) to two flame speeds: sl at phi = 1 and slLean at phiLean */
  C.calibrate2 = function (fuel) {
    const G = C.GLOBAL[fuel], want = G.slLean / G.sl;
    const ratio = (Ea) => { G.Ea = Ea; C.calibrate(fuel, G.A); const gm = C.gasModel(fuel, "air", { Tu: G.Tu }); return C.flameSpeed(gm, { phi: G.phiLean, S0: G.slLean }).SL / G.sl; };
    let lo = 60e3, hi = 450e3;
    for (let it = 0; it < 30; it++) { const mid = 0.5 * (lo + hi), r = ratio(mid); if (r > want) lo = mid; else hi = mid; if (Math.abs(r / want - 1) < 2e-3) break; }
    return { A: G.A, Ea: G.Ea };
  };
  /* fit the f(phi) table (offline) to a reference curve [[phi, sl], ...] */
  C.fitPEA = function (fuel, curve) {
    const G = C.GLOBAL[fuel]; G.fPhi = curve.map(([ph]) => [ph, 1]);
    for (let pass = 0; pass < 6; pass++) {
      const gm = C.gasModel(fuel, "air", { Tu: G.Tu }); let worst = 0;
      curve.forEach(([ph, sl], i) => { const r = C.flameSpeed(gm, { phi: ph, S0: sl }); const k = sl / r.SL; G.fPhi[i][1] *= k * k; worst = Math.max(worst, Math.abs(k - 1)); gm.fPhi = G.fPhi; });
      if (worst < 2e-3) break;
    }
    G.fPhi = G.fPhi.map(([a, b]) => [a, +b.toPrecision(4)]);
    return G.fPhi;
  };
  FS.Comb = C;
})(FS);
if (typeof module !== "undefined") module.exports = FS;
