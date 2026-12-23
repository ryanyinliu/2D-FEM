/* Copyright (c) 2026 Ryan Liu. All rights reserved. Multiphysics Studio Student - proprietary; see LICENSE.md.
   Copying, redistributing or reselling this file or the app is prohibited without written permission. */
/* units.js - physical quantities, unit systems and conversions.
   Everything is stored and solved in SI (m, kg, s, K, Pa, W). Values are converted only for display
   and input: v_SI = v_display * f + o. Every number shown in the app goes through FS.U.fmt(v, quantity)
   so it always carries its unit. */
var FS = (typeof FS !== "undefined") ? FS : {};
(function (FS) {
  "use strict";
  // unit catalogue per quantity: symbol -> [factor to SI, offset to SI]
  const C = {
    length: { m: [1], cm: [0.01], mm: [1e-3], "µm": [1e-6], in: [0.0254], ft: [0.3048] },
    area: { "m²": [1], "cm²": [1e-4], "mm²": [1e-6], "in²": [6.4516e-4], "ft²": [0.09290304] },
    velocity: { "m/s": [1], "cm/s": [0.01], "mm/s": [1e-3], "km/h": [1 / 3.6], "ft/s": [0.3048], "in/s": [0.0254], mph: [0.44704] },
    pressure: { Pa: [1], kPa: [1e3], MPa: [1e6], bar: [1e5], mbar: [100], atm: [101325], psi: [6894.757293], "inH₂O": [249.08891], mmHg: [133.322387] },
    stress: { Pa: [1], kPa: [1e3], MPa: [1e6], GPa: [1e9], psi: [6894.757293], ksi: [6894757.293] },
    flux: { T: [1], mT: [1e-3], G: [1e-4] }, vecpot: { "Wb/m": [1], "mWb/m": [1e-3] }, curdens: { "A/m²": [1], "A/mm²": [1e6] },
    temperature: { K: [1, 0], "°C": [1, 273.15], "°F": [5 / 9, 273.15 - 32 * 5 / 9], "°R": [5 / 9, 0] },
    dtemp: { K: [1], "°C": [1], "°F": [5 / 9], "°R": [5 / 9] },
    density: { "kg/m³": [1], "g/cm³": [1000], "lb/ft³": [16.0184634] },
    dynvisc: { "Pa·s": [1], "mPa·s": [1e-3], cP: [1e-3], "lb/(ft·s)": [1.48816394] },
    kinvisc: { "m²/s": [1], "mm²/s": [1e-6], cSt: [1e-6], "ft²/s": [0.09290304] },
    diffusivity: { "m²/s": [1], "mm²/s": [1e-6], "ft²/s": [0.09290304] },
    conductivity: { "W/(m·K)": [1], "W/(cm·K)": [100], "BTU/(h·ft·°F)": [1.73073466] },
    cp: { "J/(kg·K)": [1], "kJ/(kg·K)": [1000], "BTU/(lb·°F)": [4186.8] },
    heatflux: { "W/m²": [1], "kW/m²": [1e3], "W/cm²": [1e4], "BTU/(h·ft²)": [3.15459075] },
    htc: { "W/(m²·K)": [1], "kW/(m²·K)": [1e3], "BTU/(h·ft²·°F)": [5.67826334] },
    volheat: { "W/m³": [1], "kW/m³": [1e3], "W/cm³": [1e6], "W/mm³": [1e9], "BTU/(h·ft³)": [10.3497] },
    heatline: { "W/m": [1], "W/mm": [1e3], "BTU/(h·ft)": [0.96151704] },          // heat rate per unit depth (2-D)
    forceline: { "N/m": [1], "N/mm": [1e3], "lbf/ft": [14.5939029], "lbf/in": [175.126835] },   // force per unit depth (2-D)
    flowline: { "m²/s": [1], "L/(s·m)": [1e-3], "cm²/s": [1e-4], "mm²/s": [1e-6], "ft²/s": [0.09290304] }, // volume flow per unit depth
    expansion: { "1/K": [1], "1/°F": [1.8] },
    accel: { "m/s²": [1], "ft/s²": [0.3048], g: [9.80665] },
    rate: { "1/s": [1] },
    angle: { "°": [1], rad: [180 / Math.PI] },
    angvel: { "rad/s": [1], rpm: [2 * Math.PI / 60], "°/s": [Math.PI / 180] },
    time: { s: [1], ms: [1e-3], min: [60], h: [3600] },
    ratio: { "–": [1], "%": [0.01] },                                     // dimensionless (Re, Pr, Nu, fractions)
    count: { "": [1] },
    // chemistry (reaction-diffusion): amount of substance per volume, its rate, flux and amount per unit depth (2-D).
    // ppm is for gases: mole fraction ×10⁶ at 25 °C and 1 atm (c_air = p/(RT) = 40.87 mol/m³)
    conc: { M: [1000], mM: [1], "µM": [1e-3], "mol/m³": [1], ppm: [40.8740e-6], ppb: [40.8740e-9] },
    molrate: { "M/s": [1000], "mM/s": [1], "µM/s": [1e-3], "mol/(m³·s)": [1] },
    molflux: { "mol/(m²·s)": [1], "mmol/(m²·s)": [1e-3], "µmol/(m²·s)": [1e-6] },
    molline: { "mol/m": [1], "mmol/m": [1e-3], "µmol/m": [1e-6] },
    massdiff: { "m²/s": [1], "cm²/s": [1e-4], "mm²/s": [1e-6], "µm²/s": [1e-12] },
    energymol: { "J/mol": [1], "kJ/mol": [1e3], "kcal/mol": [4184] },
  };
  const SYSTEMS = {
    si: { name: "SI (m, K)", u: { conc: "mol/m³", molrate: "mol/(m³·s)", molflux: "mol/(m²·s)", molline: "mol/m", massdiff: "m²/s", energymol: "kJ/mol",  length: "m", area: "m²", velocity: "m/s", pressure: "Pa", stress: "MPa", flux: "T", vecpot: "mWb/m", curdens: "A/mm²", temperature: "K", dtemp: "K", density: "kg/m³", dynvisc: "Pa·s", kinvisc: "m²/s", diffusivity: "m²/s", conductivity: "W/(m·K)", cp: "J/(kg·K)", heatflux: "W/m²", htc: "W/(m²·K)", volheat: "W/m³", heatline: "W/m", forceline: "N/m", flowline: "m²/s", expansion: "1/K", accel: "m/s²", rate: "1/s", angle: "°", time: "s", ratio: "–", count: "", angvel: "rad/s" } },
    mm: { name: "Engineering (mm, °C)", u: { conc: "M", molrate: "M/s", molflux: "mmol/(m²·s)", molline: "mmol/m", massdiff: "cm²/s", energymol: "kJ/mol",  length: "mm", area: "mm²", velocity: "m/s", pressure: "Pa", stress: "MPa", flux: "T", vecpot: "mWb/m", curdens: "A/mm²", temperature: "°C", dtemp: "K", density: "kg/m³", dynvisc: "mPa·s", kinvisc: "mm²/s", diffusivity: "mm²/s", conductivity: "W/(m·K)", cp: "J/(kg·K)", heatflux: "W/m²", htc: "W/(m²·K)", volheat: "W/m³", heatline: "W/m", forceline: "N/m", flowline: "L/(s·m)", expansion: "1/K", accel: "m/s²", rate: "1/s", angle: "°", time: "s", ratio: "–", count: "", angvel: "rpm" } },
    imp: { name: "Imperial (in, °F)", u: { conc: "M", molrate: "M/s", molflux: "mmol/(m²·s)", molline: "mmol/m", massdiff: "cm²/s", energymol: "kJ/mol",  length: "in", area: "in²", velocity: "ft/s", pressure: "psi", stress: "ksi", flux: "T", vecpot: "mWb/m", curdens: "A/mm²", temperature: "°F", dtemp: "°F", density: "lb/ft³", dynvisc: "lb/(ft·s)", kinvisc: "ft²/s", diffusivity: "ft²/s", conductivity: "BTU/(h·ft·°F)", cp: "BTU/(lb·°F)", heatflux: "BTU/(h·ft²)", htc: "BTU/(h·ft²·°F)", volheat: "BTU/(h·ft³)", heatline: "BTU/(h·ft)", forceline: "lbf/ft", flowline: "ft²/s", expansion: "1/°F", accel: "ft/s²", rate: "1/s", angle: "°", time: "s", ratio: "–", count: "", angvel: "rpm" } },
    nd: { name: "Non-dimensional", u: {} },
  };
  const QNAME = { length: "Length", area: "Area", velocity: "Velocity", pressure: "Pressure", temperature: "Temperature", dtemp: "Temperature difference", density: "Density", dynvisc: "Dynamic viscosity", kinvisc: "Kinematic viscosity", diffusivity: "Thermal diffusivity", conductivity: "Thermal conductivity", cp: "Specific heat", heatflux: "Heat flux", htc: "Heat transfer coefficient", volheat: "Volumetric heat source", heatline: "Heat rate per unit depth", forceline: "Force per unit depth", flowline: "Flow rate per unit depth", expansion: "Thermal expansion", accel: "Acceleration", angvel: "Angular velocity", rate: "Rate (vorticity)", angle: "Angle", time: "Time", ratio: "Dimensionless", count: "Count", conc: "Concentration", molrate: "Reaction / source rate", molflux: "Molar flux", molline: "Amount per unit depth", massdiff: "Diffusion coefficient", energymol: "Activation energy" };
  const ND = "–";                      // non-dimensional problems show every value as [–]

  const U = {
    CATALOG: C, SYSTEMS, QNAME,
    state: { system: "mm", over: {} },
    set(units) { this.state = { system: (units && SYSTEMS[units.system]) ? units.system : "mm", over: Object.assign({}, units && units.over) }; },
    nd() { return this.state.system === "nd"; },
    unit(q) {
      if (q === "count") return "";
      if (q === "angle") return "°";
      if (q === "cputime") return "s";            // wall-clock time of a computation: always seconds
      if (!C[q]) (this.unknown = this.unknown || new Set()).add(q);   // a quantity without units (tests report these)
      if (this.nd()) return q === "ratio" ? "–" : ND;
      const o = this.state.over[q];
      if (o && C[q] && C[q][o]) return o;
      return SYSTEMS[this.state.system].u[q] || Object.keys(C[q] || { "": 0 })[0];
    },
    conv(q) { if (this.nd() || q === "count" || q === "cputime") return [1, 0]; const c = (C[q] || {})[this.unit(q)] || [1]; return [c[0], c[1] || 0]; },
    toDisp(v, q) { const [f, o] = this.conv(q); return (v - o) / f; },
    fromDisp(v, q) { const [f, o] = this.conv(q); return v * f + o; },
    // differences (e.g. a temperature range) convert without the offset
    toDispD(v, q) { return v / this.conv(q)[0]; },
    num(x, p) {
      if (!isFinite(x)) return "–";
      const a = Math.abs(x);
      if (a >= 1e4 && a < 1e9) return Math.round(+x.toPrecision(Math.max(p || 4, Math.floor(Math.log10(a)) + 1))).toString().replace(/\B(?=(\d{3})+(?!\d))/g, "\u2009");
      return a >= 1e9 || (a < 1e-3 && x !== 0) ? x.toExponential(Math.max(1, (p || 4) - 2)) : String(+x.toPrecision(p || 4));
    },
    /* formatted value with its unit, e.g. "12.5 mm", "35 °C", "0.25 [–]" */
    fmt(v, q, p) {
      const u = this.unit(q), s = this.num(this.toDisp(v, q), p);
      if (!u) return s;
      return u === ND && q !== "ratio" ? `${s} [–]` : u === "–" ? s : `${s} ${u}`;
    },
    fmtD(v, q, p) { const u = this.unit(q), s = this.num(this.toDispD(v, q), p); return !u ? s : u === ND ? `${s} [–]` : u === "–" ? s : `${s} ${u}`; },
    label(q) { const u = this.unit(q); return !u ? "" : u === ND ? "[–]" : `[${u}]`; },
    choices(q) { return Object.keys(C[q] || {}); },
  };
  FS.U = U;
})(FS);
if (typeof module !== "undefined") module.exports = FS;
