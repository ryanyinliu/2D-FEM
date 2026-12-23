/* Copyright (c) 2026 Ryan Liu. All rights reserved. Multiphysics Studio Student - proprietary; see LICENSE.md.
   Copying, redistributing or reselling this file or the app is prohibited without written permission. */
/* materials.js - material property library (SI) and the optional online search (Wikidata).
   Each material: { id, name, cat, kind: "fluid" | "solid" | "void", rho [kg/m3], cp [J/(kg K)], k [W/(m K)],
                    mu [Pa s] (fluids), beta [1/K] (fluids, thermal expansion), src }.
   Air and water are temperature dependent: their properties are evaluated at the reference
   temperature T_ref of the run (constant-property Boussinesq model). */
var FS = (typeof FS !== "undefined") ? FS : {};
(function (FS) {
  "use strict";
  const SRC = {
    I: "Incropera, DeWitt, Bergman & Lavine, Fundamentals of Heat and Mass Transfer, 7th ed., Appendix A (300 K, 1 atm)",
    N: "NIST Chemistry WebBook, SRD 69, thermophysical properties of fluid systems (300 K, 1 atm unless noted)",
    T: "Typical handbook value (approximate, about ±10 %; check the data sheet of the actual grade)",
    F: "Temperature-dependent correlation evaluated at T_ref (see the engineering documentation)",
    W: "Wikidata (online), retrieved by the user",
    U: "User defined",
  };
  // [id, name, category, rho, cp, k, src]   solids
  const S = [
    ["al", "Aluminium (pure)", "Metals", 2702, 903, 237, "I"],
    ["al6061", "Aluminium 6061-T6", "Metals", 2700, 896, 167, "T"],
    ["al2024", "Aluminium 2024-T6", "Metals", 2770, 875, 177, "I"],
    ["cu", "Copper (pure)", "Metals", 8933, 385, 401, "I"],
    ["brass", "Brass (cartridge, 70Cu-30Zn)", "Metals", 8530, 380, 110, "I"],
    ["bronze", "Bronze (commercial, 90Cu-10Al)", "Metals", 8800, 420, 52, "I"],
    ["fe", "Iron (pure)", "Metals", 7870, 447, 80.2, "I"],
    ["steel1010", "Carbon steel AISI 1010", "Metals", 7832, 434, 63.9, "I"],
    ["steel", "Plain carbon steel", "Metals", 7854, 434, 60.5, "I"],
    ["ss304", "Stainless steel AISI 304", "Metals", 7900, 477, 14.9, "I"],
    ["ss316", "Stainless steel AISI 316", "Metals", 8238, 468, 13.4, "I"],
    ["ti", "Titanium (pure)", "Metals", 4500, 522, 21.9, "I"],
    ["ti64", "Titanium Ti-6Al-4V", "Metals", 4430, 526, 6.7, "T"],
    ["ni", "Nickel (pure)", "Metals", 8900, 444, 90.7, "I"],
    ["inconel", "Inconel X-750", "Metals", 8510, 439, 11.7, "I"],
    ["au", "Gold", "Metals", 19300, 129, 317, "I"],
    ["ag", "Silver", "Metals", 10500, 235, 429, "I"],
    ["pb", "Lead", "Metals", 11340, 129, 35.3, "I"],
    ["zn", "Zinc", "Metals", 7140, 389, 116, "I"],
    ["sn", "Tin", "Metals", 7310, 227, 66.6, "I"],
    ["mg", "Magnesium", "Metals", 1740, 1024, 156, "I"],
    ["w", "Tungsten", "Metals", 19300, 132, 174, "I"],
    ["mo", "Molybdenum", "Metals", 10240, 251, 138, "I"],
    ["pt", "Platinum", "Metals", 21450, 133, 71.6, "I"],
    ["sac305", "Solder SAC305", "Metals", 7400, 230, 58, "T"],
    ["m270", "Electrical steel M270-35A (laminated)", "Magnetic materials", 7650, 460, 30, "T"],
    ["ndfeb", "NdFeB magnet N42 (sintered)", "Magnetic materials", 7500, 440, 9, "T"],
    ["ferrite", "Ferrite magnet Y30 (hard ferrite)", "Magnetic materials", 4900, 800, 4, "T"],
    ["si", "Silicon", "Ceramics & semiconductors", 2330, 712, 148, "I"],
    ["alumina", "Alumina (Al₂O₃, polycrystalline)", "Ceramics & semiconductors", 3970, 765, 36.0, "I"],
    ["aln", "Aluminium nitride", "Ceramics & semiconductors", 3260, 740, 170, "T"],
    ["beo", "Beryllium oxide", "Ceramics & semiconductors", 3000, 1030, 272, "I"],
    ["sic", "Silicon carbide", "Ceramics & semiconductors", 3160, 675, 490, "I"],
    ["fusedsilica", "Fused silica (SiO₂)", "Ceramics & semiconductors", 2220, 745, 1.38, "I"],
    ["diamond", "Diamond (type IIa)", "Ceramics & semiconductors", 3500, 509, 2300, "I"],
    ["glass", "Glass (soda-lime, plate)", "Building & glass", 2500, 750, 1.4, "I"],
    ["pyrex", "Glass (Pyrex)", "Building & glass", 2225, 835, 1.4, "I"],
    ["concrete", "Concrete (stone mix)", "Building & glass", 2300, 880, 1.4, "I"],
    ["brick", "Brick (common)", "Building & glass", 1920, 835, 0.72, "I"],
    ["granite", "Granite", "Building & glass", 2630, 775, 2.79, "I"],
    ["marble", "Marble", "Building & glass", 2680, 830, 2.8, "I"],
    ["gypsum", "Gypsum board", "Building & glass", 800, 1090, 0.17, "I"],
    ["ice", "Ice (273 K)", "Building & glass", 920, 2040, 1.88, "I"],
    ["oak", "Wood, oak (across grain)", "Wood & natural", 545, 2385, 0.17, "I"],
    ["pine", "Wood, pine (across grain)", "Wood & natural", 640, 2805, 0.15, "I"],
    ["plywood", "Plywood", "Wood & natural", 545, 1215, 0.12, "I"],
    ["cork", "Cork", "Wood & natural", 120, 1800, 0.039, "I"],
    ["rubber", "Rubber (soft)", "Polymers", 1100, 2010, 0.13, "I"],
    ["ptfe", "PTFE (Teflon)", "Polymers", 2200, 1000, 0.35, "T"],
    ["nylon", "Nylon 6,6", "Polymers", 1140, 1670, 0.25, "T"],
    ["pc", "Polycarbonate", "Polymers", 1200, 1250, 0.20, "T"],
    ["pmma", "Acrylic (PMMA)", "Polymers", 1180, 1466, 0.19, "T"],
    ["abs", "ABS", "Polymers", 1050, 1400, 0.17, "T"],
    ["hdpe", "Polyethylene (HDPE)", "Polymers", 950, 1900, 0.48, "T"],
    ["pvc", "PVC (rigid)", "Polymers", 1380, 900, 0.19, "T"],
    ["epoxy", "Epoxy (cast)", "Polymers", 1200, 1100, 0.20, "T"],
    ["fr4", "FR-4 circuit board (through-plane)", "Polymers", 1850, 1100, 0.30, "T"],
    ["tim", "Thermal interface paste (typical)", "Polymers", 2600, 800, 4.0, "T"],
    ["glassfibre", "Glass fibre duct liner", "Insulation", 32, 835, 0.038, "I"],
    ["xps", "Polystyrene, extruded (XPS)", "Insulation", 55, 1210, 0.027, "I"],
    ["pufoam", "Polyurethane foam", "Insulation", 70, 1045, 0.026, "I"],
  ];
  // [id, name, category, rho, cp, k, mu, beta, src]   fluids
  const F = [
    ["seawater", "Seawater (3.5 % salt, 20 °C)", "Liquids", 1024, 3993, 0.596, 1.08e-3, 2.6e-4, "T"],
    ["oil", "Engine oil (unused)", "Liquids", 884.1, 1909, 0.145, 0.486, 7.0e-4, "I"],
    ["eg", "Ethylene glycol", "Liquids", 1114.4, 2415, 0.252, 1.57e-2, 6.5e-4, "I"],
    ["eg50", "Water / ethylene glycol 50 %", "Liquids", 1070, 3300, 0.40, 3.9e-3, 5.6e-4, "T"],
    ["glycerin", "Glycerin", "Liquids", 1259.9, 2427, 0.286, 0.799, 4.8e-4, "I"],
    ["hg", "Mercury", "Liquids", 13529, 139.3, 8.54, 1.523e-3, 1.81e-4, "I"],
    ["ethanol", "Ethanol", "Liquids", 785, 2440, 0.167, 1.074e-3, 1.09e-3, "N"],
    ["methanol", "Methanol", "Liquids", 787, 2530, 0.200, 5.44e-4, 1.19e-3, "N"],
    ["acetone", "Acetone", "Liquids", 784, 2160, 0.161, 3.06e-4, 1.43e-3, "N"],
    ["r134aL", "R-134a (saturated liquid)", "Liquids", 1199.7, 1432, 0.0803, 1.98e-4, 2.8e-3, "I"],
    ["ln2", "Liquid nitrogen (77 K)", "Liquids", 807, 2040, 0.14, 1.6e-4, 5.7e-3, "N"],
    ["gasoline", "Gasoline", "Liquids", 737, 2220, 0.12, 6.0e-4, 9.5e-4, "T"],
    ["diesel", "Diesel fuel", "Liquids", 832, 2050, 0.13, 2.5e-3, 8.3e-4, "T"],
    ["olive", "Olive oil", "Liquids", 911, 1970, 0.17, 0.081, 7.2e-4, "T"],
  ];
  /* gases: ideal-gas density rho = p M / (R_u T) at the run's pressure and temperature;
     mu and k scale from their reference values as (T/T0)^n (n: monatomic 0.68, diatomic 0.7/0.8,
     polyatomic 0.9/1.3); cp constant; beta = 1/T.
     [id, name, M kg/kmol, cp J/(kg K), mu0 Pa s, k0 W/(m K), n_mu, n_k, T0 K] */
  const GAS = [
    ["n2", "Nitrogen (N₂)", 28.013, 1041, 1.782e-5, 0.0259, 0.7, 0.8, 300],
    ["o2", "Oxygen (O₂)", 31.999, 920.3, 2.072e-5, 0.0268, 0.7, 0.8, 300],
    ["co2", "Carbon dioxide (CO₂)", 44.010, 851, 1.49e-5, 0.01655, 0.9, 1.3, 300],
    ["co", "Carbon monoxide (CO)", 28.010, 1043, 1.78e-5, 0.0250, 0.7, 0.8, 300],
    ["he", "Helium (He)", 4.0026, 5193, 1.99e-5, 0.152, 0.68, 0.68, 300],
    ["h2", "Hydrogen (H₂)", 2.016, 14310, 8.96e-6, 0.183, 0.7, 0.8, 300],
    ["ar", "Argon (Ar)", 39.948, 520.3, 2.27e-5, 0.0177, 0.68, 0.68, 300],
    ["ne", "Neon (Ne)", 20.180, 1030, 3.17e-5, 0.0493, 0.68, 0.68, 300],
    ["kr", "Krypton (Kr)", 83.798, 248, 2.56e-5, 0.0095, 0.68, 0.68, 300],
    ["xe", "Xenon (Xe)", 131.29, 158, 2.32e-5, 0.0056, 0.68, 0.68, 300],
    ["steam", "Water vapour / steam", 18.015, 2060, 1.271e-5, 0.0246, 1.1, 1.4, 380],
    ["nh3", "Ammonia (NH₃)", 17.031, 2158, 1.015e-5, 0.0247, 0.9, 1.3, 300],
    ["ch4", "Methane (CH₄)", 16.043, 2232, 1.12e-5, 0.0343, 0.9, 1.3, 300],
    ["natgas", "Natural gas (typical, ≈ 95 % CH₄)", 17.4, 2190, 1.1e-5, 0.033, 0.9, 1.3, 300],
    ["c2h6", "Ethane (C₂H₆)", 30.069, 1767, 9.4e-6, 0.0213, 0.9, 1.3, 300],
    ["c2h4", "Ethylene (C₂H₄)", 28.054, 1548, 1.04e-5, 0.0205, 0.9, 1.3, 300],
    ["c2h2", "Acetylene (C₂H₂)", 26.038, 1700, 1.04e-5, 0.0213, 0.9, 1.3, 300],
    ["propane", "Propane (C₃H₈)", 44.097, 1680, 8.2e-6, 0.0183, 0.9, 1.3, 300],
    ["butane", "n-Butane (C₄H₁₀)", 58.122, 1716, 7.5e-6, 0.0163, 0.9, 1.3, 300],
    ["n2o", "Nitrous oxide (N₂O)", 44.013, 880, 1.50e-5, 0.0174, 0.9, 1.3, 300],
    ["no", "Nitric oxide (NO)", 30.006, 995, 1.92e-5, 0.0259, 0.7, 0.8, 300],
    ["cl2", "Chlorine (Cl₂)", 70.906, 479, 1.35e-5, 0.0089, 0.7, 0.8, 300],
    ["sf6", "Sulfur hexafluoride (SF₆)", 146.06, 665, 1.53e-5, 0.0136, 0.9, 1.3, 300],
    ["r134aV", "Refrigerant R-134a (vapour)", 102.03, 860, 1.2e-5, 0.0145, 0.9, 1.3, 300],
    ["r32V", "Refrigerant R-32 (vapour)", 52.024, 840, 1.25e-5, 0.0130, 0.9, 1.3, 300],
    ["r410aV", "Refrigerant R-410A (vapour)", 72.585, 830, 1.38e-5, 0.0136, 0.9, 1.3, 300],
    ["r1234yfV", "Refrigerant R-1234yf (vapour)", 114.04, 890, 1.1e-5, 0.0136, 0.9, 1.3, 300],
  ];
  SRC.G = "NIST Chemistry WebBook reference values (300 K, 1 atm) with ideal-gas density and power-law temperature scaling (±5 % for 250-600 K)";
  const LIB = [];
  LIB.push({ id: "air", name: "Air (temperature dependent)", cat: "Gases", kind: "fluid", fn: "air", src: "F" });
  LIB.push({ id: "water", name: "Water (temperature dependent)", cat: "Liquids", kind: "fluid", fn: "water", src: "F" });
  for (const [id, name, cat, rho, cp, k, src] of S) LIB.push({ id, name, cat, kind: "solid", rho, cp, k, src });
  for (const [id, name, cat, rho, cp, k, mu, beta, src] of F) LIB.push({ id, name, cat, kind: "fluid", rho, cp, k, mu, beta, src });
  for (const [id, name, M, cp, mu, k, nm, nk, T0] of GAS) LIB.push({ id, name, cat: "Gases", kind: "fluid", gas: { M, cp, mu, k, nm, nk, T0 }, src: "G" });
  LIB.push({ id: "void", name: "Empty (cut-out / hole)", cat: "Special", kind: "void", src: "U" });
  FS.MATERIALS = LIB;
  FS.MAT_SOURCES = SRC;
  FS.MAT_CATS = ["Gases", "Liquids", "Metals", "Magnetic materials", "Ceramics & semiconductors", "Polymers", "Insulation", "Building & glass", "Wood & natural", "Special"];

  /* temperature-dependent correlations (T in K) */
  const CORR = {
    air(T, p) {  // ideal gas; Sutherland viscosity and conductivity; cp fit 250-1000 K
      T = Math.min(1500, Math.max(150, T));
      const rho = (p > 0 ? p : 101325) / (287.05 * T);
      const mu = 1.716e-5 * Math.pow(T / 273.15, 1.5) * (273.15 + 110.4) / (T + 110.4);
      const k = 0.0241 * Math.pow(T / 273.15, 1.5) * (273.15 + 194) / (T + 194);
      const cp = 1002.5 + 275e-6 * (T - 200) * (T - 200);
      return { rho, mu, k, cp, beta: 1 / T };
    },
    water(T) {   // liquid water 0-100 °C: Kell density, Vogel viscosity, polynomial k and cp
      T = Math.min(373.15, Math.max(273.16, T));
      const rhoAt = (TK) => { const t = TK - 273.15; return (999.83952 + 16.945176 * t - 7.9870401e-3 * t * t - 46.170461e-6 * t ** 3 + 105.56302e-9 * t ** 4 - 280.54253e-12 * t ** 5) / (1 + 16.879850e-3 * t); };
      const t = T - 273.15, rho = rhoAt(T);
      const mu = 2.414e-5 * Math.pow(10, 247.8 / (T - 140));
      const k = -0.5752 + 6.397e-3 * T - 8.151e-6 * T * T;
      const cp = 4217.4 - 3.720283 * t + 0.1412855 * t * t - 2.654387e-3 * t ** 3 + 2.093236e-5 * t ** 4;
      const beta = -(rhoAt(T + 0.05) - rhoAt(T - 0.05)) / 0.1 / rho;
      return { rho, mu, k, cp, beta };
    },
  };
  FS.MAT_CORR = CORR;
  FS.matById = (id) => LIB.find((m) => m.id === id) || null;
  /* properties used by the solver: material object -> {kind, rho, cp, k, mu, beta} at T_ref [K] */
  FS.R_U = 8314.462618;   // J/(kmol K)
  FS.matProps = function (m, Tref, pref) {
    if (!m) m = FS.matById("air");
    if (m.kind === "void") return { kind: "void" };
    const T = isFinite(+Tref) && +Tref > 0 ? +Tref : 293.15, P = +pref > 0 ? +pref : 101325;
    let p = { rho: +m.rho, cp: +m.cp, k: +m.k, mu: +m.mu, beta: +m.beta };
    if (m.fn && CORR[m.fn]) p = CORR[m.fn](T, P);
    else if (m.gas) { const g = m.gas, r = T / g.T0; p = { rho: P * g.M / (FS.R_U * T), cp: g.cp, mu: g.mu * Math.pow(r, g.nm), k: g.k * Math.pow(r, g.nk), beta: 1 / T }; }
    return Object.assign({ kind: m.kind }, p);
  };
  FS.matCopy = (m) => JSON.parse(JSON.stringify(m));
  FS.MAT_COLORS = { fluid: ["#bfe3ff", "#c9f0e4", "#d9d4ff", "#ffe1c4", "#c4ecf7"], solid: ["#b9c2cc", "#d8b48f", "#c7b2a0", "#a9b8a3", "#c9a7b7"] };

  /* ------------------------------------------------------------ online search (Wikidata)
     SPARQL via the public endpoint (CORS enabled, no key). Values come with their units; unit labels
     are parsed by name so a value is only accepted when its unit is recognised. */
  const UNIT_LABELS = {
    rho: { "kilogram per cubic metre": 1, "kilogram per cubic meter": 1, "gram per cubic centimetre": 1000, "gram per cubic centimeter": 1000, "gram per millilitre": 1000, "gram per milliliter": 1000, "gram per litre": 1, "gram per liter": 1, "kilogram per litre": 1000, "kilogram per liter": 1000, "pound per cubic foot": 16.0184634 },
    k: { "watt per metre kelvin": 1, "watt per meter kelvin": 1, "watt per metre per kelvin": 1, "watt per meter per kelvin": 1, "watt per centimetre kelvin": 100, "watt per centimeter kelvin": 100, "watt per metre degree celsius": 1 },
    cp: { "joule per kilogram kelvin": 1, "joule per kilogram per kelvin": 1, "kilojoule per kilogram kelvin": 1000, "kilojoule per kilogram per kelvin": 1000, "joule per gram kelvin": 1000, "joule per gram per kelvin": 1000, "joule per gram degree celsius": 1000, "calorie per gram kelvin": 4184, "calorie per gram degree celsius": 4184 },
  };
  FS.wikidataQuery = function (term) {
    const t = String(term).replace(/["\\]/g, " ").slice(0, 60);
    return `SELECT ?item ?itemLabel ?itemDescription ?rho ?rhoUL ?k ?kUL ?cp ?cpUL WHERE {
  SERVICE wikibase:mwapi { bd:serviceParam wikibase:endpoint "www.wikidata.org"; wikibase:api "EntitySearch"; mwapi:search "${t}"; mwapi:language "en". ?item wikibase:apiOutputItem mwapi:item. }
  OPTIONAL { ?item p:P2054/psv:P2054 [ wikibase:quantityAmount ?rho; wikibase:quantityUnit ?rhoU ]. ?rhoU rdfs:label ?rhoUL. FILTER(LANG(?rhoUL) = "en") }
  OPTIONAL { ?item p:P2068/psv:P2068 [ wikibase:quantityAmount ?k; wikibase:quantityUnit ?kU ]. ?kU rdfs:label ?kUL. FILTER(LANG(?kUL) = "en") }
  OPTIONAL { ?item p:P2056/psv:P2056 [ wikibase:quantityAmount ?cp; wikibase:quantityUnit ?cpU ]. ?cpU rdfs:label ?cpUL. FILTER(LANG(?cpUL) = "en") }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en". }
} LIMIT 60`;
  };
  /* SPARQL JSON -> [{id, name, description, rho, k, cp, missing:[...]}] (first recognised value per property) */
  FS.parseWikidata = function (json) {
    const by = new Map();
    for (const b of (json && json.results && json.results.bindings) || []) {
      const id = b.item && b.item.value ? b.item.value.split("/").pop() : null; if (!id) continue;
      if (!by.has(id)) by.set(id, { id: "wd:" + id, name: (b.itemLabel && b.itemLabel.value) || id, description: (b.itemDescription && b.itemDescription.value) || "" });
      const r = by.get(id);
      for (const q of ["rho", "k", "cp"]) {
        if (r[q] != null || !b[q] || !b[q + "UL"]) continue;
        const f = UNIT_LABELS[q][String(b[q + "UL"].value).toLowerCase().trim()], v = +b[q].value;
        if (f && isFinite(v) && v > 0) r[q] = v * f;
      }
    }
    const out = [];
    for (const r of by.values()) { r.missing = ["rho", "k", "cp"].filter((q) => r[q] == null); if (r.missing.length < 3) out.push(r); }
    return out;
  };
  FS.searchWikidata = async function (term, fetchImpl) {
    const url = "https://query.wikidata.org/sparql?format=json&query=" + encodeURIComponent(FS.wikidataQuery(term));
    const res = await (fetchImpl || fetch)(url, { headers: { Accept: "application/sparql-results+json" } });
    if (!res.ok) throw new Error("Wikidata answered " + res.status);
    return FS.parseWikidata(await res.json());
  };
})(FS);
if (typeof module !== "undefined") module.exports = FS;
