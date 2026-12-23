/* Copyright (c) 2026 Ryan Liu. All rights reserved. Multiphysics Studio Student - proprietary; see LICENSE.md.
   Copying, redistributing or reselling this file or the app is prohibited without written permission. */
/* chemui.js - the Chemistry Lab screens (Multiphysics Studio Student): the same guided steps as every simulation
   (Sketch → Setup → Mesh → Solve → Results), with chemistry in the menus:
     Solve → Physics        species (library or your own), reactions (library or typed, checked for balance,
                            units of k shown), temperature, run time and time step, scheme, concentration units
     Setup → tap an area    starting concentrations, a constant source, the area's temperature
     Setup → tap an edge    per species: no flux (wall), fixed concentration, flux, mass transfer; periodic edges
     Results                concentration and pH maps, probe / line / edge plots (as for every result),
                            amounts vs time, mass balance report, CSV, and a live brush to add chemicals
   The app passes its own helpers in ctx (sheets, inputs, units, snapshot / undo). */
var FS = (typeof FS !== "undefined") ? FS : {};
(function (FS) {
  "use strict";
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const pretty = (n) => { const sp = FS.chemSpecies(n); return FS.chemPretty(sp ? sp.formula : n); };
  const prettyEq = (eq) => { try { const P = FS.chemParse(eq), side = (M) => Object.entries(M).map(([k, v]) => (v !== 1 ? v + " " : "") + pretty(k)).join(" + ");
    return side(P.r) + (P.rev ? " ⇌ " : " → ") + (Object.keys(P.p).length ? side(P.p) : "H₂O"); } catch (e) { return esc(eq); } };
  const cfgOf = (sk) => { const p = sk.physics; p.chem = Object.assign({ on: true, species: [], reactions: [], T: 298.15, tEnd: 60, dt: 0.5, every: 1, theta: 1 }, p.chem || {}); return p.chem; };
  const fmtSci = (v) => { if (!isFinite(v)) return "–"; const a = Math.abs(v); return a !== 0 && (a >= 1e5 || a < 1e-3) ? v.toExponential(3).replace(/\.?0+e/, "e") : String(+v.toPrecision(4)); };
  // overall order of a reaction side, leaving out water when it is the solvent (not a species of the model)
  const orderOf = (M, names) => Object.entries(M).reduce((a, [k, v]) => a + (names.has(k) || !/^H2O$/.test(k) ? v : 0), 0);
  const D25 = (s, solv) => { const lib = FS.chemSpecies(s.lib || s.name); const w = s.Dw != null ? s.Dw : lib ? lib.Dw : null, a = s.Da != null ? s.Da : lib ? lib.Da : null; return solv === "air" ? a : w; };

  const UI = FS.ChemUI = {};
  UI.pretty = pretty; UI.prettyEq = prettyEq;

  /* the species of the model as the solver will name them */
  UI.speciesNames = (sk) => new Set(cfgOf(sk).species.map((s) => s.name));

  /* check a reaction: parse, balance, missing species; -> { ok, P, msg, missing[], orderF, orderR } */
  UI.checkReaction = function (sk, eq) {
    let P; try { P = FS.chemParse(eq); } catch (e) { return { ok: false, msg: e.message, missing: [] }; }
    const names = UI.speciesNames(sk), B = FS.chemBalance(P);
    const missing = Object.keys(P.r).concat(Object.keys(P.p)).filter((n) => !names.has(n) && !/^H2O$/.test(n));
    const off = B.off.map(([el, v]) => `${el === "charge" ? "charge" : el} ${v > 0 ? "+" : ""}${+v.toFixed(3)}`).join(", ");
    const msg = B.ok ? (B.water ? "Balanced with water as the solvent ✓" : "Balanced ✓ (atoms and charge)") + (B.unknown.length ? ` · ${B.unknown.map(pretty).join(", ")}: not a formula, not checked` : "")
      : `⚠ Not balanced: products minus reactants = ${off}`;
    return { ok: true, balanced: B.ok, P, msg, missing, orderF: orderOf(P.r, names), orderR: orderOf(P.p, names) };
  };

  /* ============================================================ Solve → Physics */
  UI.physicsSheet = function (ctx) {
    const { st, openSheet, closeSheet, snapshot, changed, chipRow, inp, inpU, numU, num, fU, U } = ctx;
    const sk = st.sk, c = cfgOf(sk), names = UI.speciesNames(sk);
    let R = null; try { R = FS.regions(sk); } catch (e) { }
    const fl = R ? R.faces.filter((f) => f.kind === "fluid") : [], solvents = new Set(fl.map((f) => FS.chemSolventOf(f.mat)));
    const solv = solvents.has("air") && !solvents.has("water") ? "air" : "water";
    const cu = U.unit("conc");
    const spRows = c.species.map((s, k) => { const d = D25(s, solv), dT = FS.chemD({ Dw: D25(s, "water"), Da: D25(s, "air") }, solv, +c.T || 298.15), lib = FS.chemSpecies(s.lib || s.name);
      return `<tr><td><b>${pretty(s.name)}</b><br><small>${esc(lib ? lib.name : "your species")}</small></td><td>${d ? fU(dT, "massdiff", 3) : "<b>no D in " + (solv === "air" ? "gas" : "liquid") + "</b>"}<br><small>${lib ? (FS.CHEM_SRC[lib.src.split("|")[solv === "air" ? 1 : 0] || lib.src] || "").split(":")[0] : "your value"}</small></td>
        <td>${inpU("c0_" + k, "", s.C0 || 0, "conc").replace('class="field"', 'class="field" style="margin:0;min-width:90px"')}</td><td><button class="btn small" data-spdel="${k}" aria-label="Remove ${esc(s.name)}">✕</button></td></tr>`; }).join("");
    const rxRows = c.reactions.map((r, k) => { const ch = UI.checkReaction(sk, r.eq), oF = ch.ok ? ch.orderF : 2, oR = ch.ok ? ch.orderR : 1, rev = ch.ok && ch.P.rev;
      return `<tr><td><b>${prettyEq(r.eq)}</b><br><small style="color:${ch.ok && ch.balanced && !ch.missing.length ? "#2e7d32" : "#c62828"}">${ch.ok ? (ch.missing.length ? "⚠ Add species: " + ch.missing.map(pretty).join(", ") : esc(ch.msg)) : "⚠ " + esc(ch.msg)}</small></td>
        <td>k<sub>f</sub> ${fmtSci(+r.kf)} ${FS.chemKunit(oF)}${rev ? `<br>k<sub>r</sub> ${fmtSci(+r.kr || 0)} ${FS.chemKunit(oR)}` : ""}<br><small>E<sub>a</sub> ${fU(+r.Ea || 0, "energymol", 3)} · at ${fU(r.Tref || 298.15, "temperature", 4)}</small></td>
        <td><button class="btn small" data-rxed="${k}">Edit</button> <button class="btn small" data-rxdel="${k}" aria-label="Remove reaction ${k + 1}">✕</button></td></tr>`; }).join("");
    const Dmax = Math.max(1e-30, ...c.species.map((s) => D25(s, solv) || 0)), hh = +sk.physics.h || sk.scale() / 30, L = sk.scale();
    const dtExp = hh * hh / 4 / 4 / Dmax, tDiff = L * L / Math.max(Dmax, 1e-30) / 4;
    const rxOk = c.reactions.every((r) => { const q = UI.checkReaction(sk, r.eq); return q.ok && q.balanced && !q.missing.length; });
    const ready = [["Fluid area (liquid or gas)", fl.length > 0, "Sketch a closed shape and set it to a liquid or gas in Setup", null],
      ["Species", c.species.length > 0, "Add at least one", "chS"], ["Reactions balanced", rxOk, "Fix the reaction marked ⚠", "chR"],
      ["Run time and time step", +c.tEnd > 0 && +c.dt > 0 && +c.dt <= +c.tEnd, "Set both, time step shorter than the run", "chT"]];
    const allReady = ready.every((r) => r[1]);
    openSheet(`<h2>Physics: Chemistry</h2>
      <h3>Analysis</h3>${chipRow("anl", ctx.ANALYSIS, "chem")}
      <div class="chready ${allReady ? "ok" : ""}" role="status"><b>${allReady ? "✓ Ready to solve" : "Before you solve"}</b>
        ${ready.map(([t, okk, fix, sec]) => `<button class="chri${okk ? " ok" : ""}" ${sec ? `data-go="${sec}"` : "disabled"}><span aria-hidden="true">${okk ? "✓" : "○"}</span>${t}${okk ? "" : `<small>${fix}</small>`}</button>`).join("")}</div>
      <h3 id="chS">1 · Species (${c.species.length})</h3>
      ${c.species.length ? `<table class="kv chemt"><tr><th>Species</th><th>D at ${fU(+c.T || 298.15, "temperature", 4)}</th><th>Start ${esc(U.label("conc"))}</th><th></th></tr>${spRows}</table><div class="sub">The starting value applies to every area; tap an area in Setup to give it its own value or a source.</div>` : '<p class="sub"><b>No species yet.</b> Add them from the library (real diffusion coefficients with sources) or define your own.</p>'}
      <div class="btnrow"><button class="btn" id="bSpLib">+ Species from library</button><button class="btn" id="bSpOwn">+ Own species</button></div>
      <h3 id="chR">2 · Reactions (${c.reactions.length})</h3>
      ${c.reactions.length ? `<table class="kv chemt">${rxRows}</table>` : '<p class="sub">No reactions: pure diffusion. Add one from the library or type your own, e.g. <code>CO2 + OH- -> HCO3-</code> (use <code>&lt;=&gt;</code> for a reversible one).</p>'}
      <div class="btnrow"><button class="btn" id="bRxLib">+ Reaction from library</button><button class="btn" id="bRxOwn">+ Type a reaction</button></div>
      <h3 id="chT">3 · Temperature and time</h3>
      <div class="row">${inpU("cT", "Temperature (all areas)", c.T, "temperature")}</div>
      <div class="row">${inpU("ctE", "Run time", c.tEnd, "time")}${inpU("cdt", "Time step", c.dt, "time")}${inp("cfr", "Frames to keep", Math.max(2, Math.round((+c.tEnd || 1) / (+c.dt || 1) / Math.max(1, +c.every || 1)) + 1))}</div>
      ${chipRow("csch", [["bdf2", "Coupled BDF2 (accurate, 2nd order)"], ["be", "Coupled backward Euler (robust)"], ["split", "Split (fast; one fast reaction)"]], c.scheme === "be" || c.scheme === "split" ? c.scheme : "bdf2")}
      <div class="sub">Implicit diffusion and implicit reactions (Strang splitting, adaptive reaction sub-steps): stable at any time step. For reference, an explicit scheme would need Δt ≤ ${fU(dtExp, "time", 2)} on this mesh. Diffusion across the model takes about <b>${fU(tDiff, "time", 2)}</b> (L²/4D).${+c.dt > (+c.tEnd || 1) / 5 ? " <b>Few steps: shorten the time step for an accurate history.</b>" : ""}</div>
      <div class="btnrow"><button class="btn small" id="bTd">Run that long (${fU(tDiff, "time", 2)}, 50 steps)</button></div>
      <h3>4 · Units</h3>${chipRow("cu", [["M", "M (mol/L)"], ["mM", "mM"], ["mol/m³", "mol/m³ (SI)"], ["ppm", "ppm (gas, 25 °C)"]], cu)}
      <div class="sub">How concentrations are shown and typed. Everything is computed in SI (mol/m³ = mM). ppm is a mole fraction in air at 1 atm, 25 °C (1 ppm = 40.9 µmol/m³).</div>
      <h3>5 · Mesh</h3>${ctx.sliderU("h", "Element size h", sk.physics.h, "length", sk.scale() / 2000, sk.scale() / 5, "smaller = finer & slower; reacting fronts need several elements across", true)}${ctx.devSection(true)}
      <details class="chhow"><summary>The equations</summary><div class="sub">Reaction–diffusion: ∂C<sub>i</sub>/∂t = ∇·(D<sub>i</sub>∇C<sub>i</sub>) + R<sub>i</sub>(C, T) + S<sub>i</sub> in the liquid and gas areas (solids and empty areas are walls). Mass-action rates with Arrhenius k(T) = k<sub>ref</sub>·exp(−E<sub>a</sub>/R·(1/T − 1/T<sub>ref</sub>)). Diffusion coefficients follow the area's solvent (water-like liquids or air-like gases) and its temperature.</div></details>
      <div class="btnrow"><button class="btn" id="bClose">Close</button><button class="btn primary" id="bSolve" ${allReady ? "" : 'title="Not ready yet: see the list at the top"'}>Solve ▶</button></div>`, (root) => {
      const re = () => UI.physicsSheet(ctx);
      root.querySelectorAll("[data-go]").forEach((b) => b.onclick = () => { const t = root.querySelector("#" + b.dataset.go); if (t) t.scrollIntoView({ behavior: "smooth", block: "start" }); });
      const td = root.querySelector("#bTd"); if (td) td.onclick = () => { if (!(tDiff > 0 && isFinite(tDiff))) return; snapshot(); const r2 = (v) => +v.toPrecision(2); c.tEnd = r2(tDiff); c.dt = r2(tDiff / 50); c.every = 1; changed(false); re(); };
      root.querySelectorAll("[data-anl]").forEach((b) => b.onclick = () => ctx.setAnalysis(b.dataset.anl));
      root.querySelectorAll("[data-cu]").forEach((b) => b.onclick = () => { const u = b.dataset.cu, rate = { M: "M/s", mM: "mM/s", "mol/m³": "mol/(m³·s)", ppm: "mol/(m³·s)" }[u];
        sk.units.over = Object.assign({}, sk.units.over, { conc: u, molrate: rate }); ctx.applyUnits(); changed(false); re(); });
      c.species.forEach((s, k) => { const el = root.querySelector("#c0_" + k); if (el) el.onchange = () => { const v = numU(el.value, "conc"); if (v == null || v < 0) return ctx.toast("Concentration: 0 or more", true); snapshot(); s.C0 = v; changed(false); }; });
      root.querySelectorAll("[data-spdel]").forEach((b) => b.onclick = () => { const s = c.species[+b.dataset.spdel]; const used = c.reactions.filter((r) => { try { const P = FS.chemParse(r.eq); return s.name in P.r || s.name in P.p; } catch (e) { return false; } });
        if (used.length) return ctx.toast(`${s.name} is in ${used.length} reaction${used.length > 1 ? "s" : ""}: remove ${used.length > 1 ? "them" : "it"} first`, true, 4000);
        snapshot(); c.species.splice(+b.dataset.spdel, 1); changed(false); re(); });
      root.querySelectorAll("[data-rxdel]").forEach((b) => b.onclick = () => { snapshot(); c.reactions.splice(+b.dataset.rxdel, 1); changed(false); re(); });
      root.querySelectorAll("[data-rxed]").forEach((b) => b.onclick = () => UI.reactionSheet(ctx, +b.dataset.rxed));
      root.querySelector("#bSpLib").onclick = () => UI.speciesLibSheet(ctx);
      root.querySelector("#bSpOwn").onclick = () => UI.ownSpeciesSheet(ctx);
      root.querySelector("#bRxLib").onclick = () => UI.reactionLibSheet(ctx);
      root.querySelector("#bRxOwn").onclick = () => UI.reactionSheet(ctx, -1);
      const set = (id, fn) => { const el = root.querySelector("#" + id); if (el) el.onchange = () => { snapshot(); fn(el.value); changed(false); re(); }; };
      set("cT", (v) => { const x = numU(v, "temperature"); if (x > 200 && x < 2000) c.T = x; else ctx.toast("Temperature: 200 to 2000 K", true); });
      set("ctE", (v) => { const x = numU(v, "time"); if (x > 0) c.tEnd = x; });
      set("cdt", (v) => { const x = numU(v, "time"); if (x > 0) c.dt = x; });
      set("cfr", (v) => { const n = Math.round(num(v)); if (n >= 2) c.every = Math.max(1, Math.round((+c.tEnd || 1) / (+c.dt || 1) / (n - 1))); });
      root.querySelectorAll("[data-csch]").forEach((b) => b.onclick = () => { snapshot(); c.scheme = b.dataset.csch; changed(false); re(); });
      const h = root.querySelector("#h"); if (h) h.onchange = () => { const v = numU(h.value, "length"); if (v > 0) { snapshot(); sk.physics.h = v; changed(true); } };
      root.querySelector("#bClose").onclick = closeSheet; root.querySelector("#bSolve").onclick = () => { closeSheet(); ctx.doSolve(); };
    });
  };
  // add a species (library entry or own); returns its name
  UI.addSpecies = function (ctx, sp) {
    const c = cfgOf(ctx.st.sk); if (c.species.some((s) => s.name === sp.name)) return sp.name;
    c.species.push(Object.assign({ C0: 0 }, sp)); return sp.name;
  };
  UI.speciesLibSheet = function (ctx, query) {
    const { st, openSheet, fU } = ctx, names = UI.speciesNames(st.sk);
    const rows = (q) => FS.CHEM_SPECIES.filter((s) => !q || (s.name + " " + s.id + " " + s.formula).toLowerCase().includes(q.toLowerCase())).map((s) => `<button data-spid="${encodeURIComponent(s.id)}" ${names.has(s.id) ? "disabled" : ""}>
      <b>${FS.chemPretty(s.formula)}</b> ${esc(s.name)}${names.has(s.id) ? " (added)" : ""}<br><small>${s.Dw ? "in water " + fU(s.Dw, "massdiff", 3) : ""}${s.Dw && s.Da ? " · " : ""}${s.Da ? "in air " + fU(s.Da, "massdiff", 3) : ""} · 25 °C · ${s.src.split("|").join(", ")}</small></button>`).join("");
    openSheet(`<h2>Species library</h2><div class="sub">${FS.CHEM_SPECIES.length} species with measured diffusion coefficients at 25 °C (infinite dilution). Sources: ${Object.entries(FS.CHEM_SRC).filter(([k]) => ["CRC", "CUS", "MAS", "CUL"].includes(k)).map(([k, v]) => `<b>${k}</b> ${esc(v)}`).join("; ")}.</div>
      <div class="field"><label for="sps">Search</label><input id="sps" type="search" placeholder="e.g. glucose, CO2, ion" value="${esc(query || "")}"></div>
      <div class="list" id="splist">${rows(query)}</div>
      <div class="btnrow"><button class="btn" id="bBack">Back</button><button class="btn" id="bOwn">Own species…</button></div>`, (root) => {
      const bind = () => root.querySelectorAll("[data-spid]").forEach((b) => b.onclick = () => { const id = decodeURIComponent(b.dataset.spid); ctx.snapshot(); UI.addSpecies(ctx, { name: id, lib: id }); ctx.changed(false); ctx.toast(`Added ${FS.chemPretty(FS.chemSpecies(id).formula)}`); UI.physicsSheet(ctx); });
      bind(); const s = root.querySelector("#sps"); s.oninput = () => { root.querySelector("#splist").innerHTML = rows(s.value); bind(); };
      root.querySelector("#bBack").onclick = () => UI.physicsSheet(ctx); root.querySelector("#bOwn").onclick = () => UI.ownSpeciesSheet(ctx);
    });
  };
  UI.ownSpeciesSheet = function (ctx, name) {
    const { openSheet, inpU, numU } = ctx;
    openSheet(`<h2>Own species</h2><div class="sub">A name (a formula such as <code>Fe3+</code> or <code>C6H12O6</code> is checked in reaction balances; any other name, e.g. <code>dye</code> or <code>A</code>, is not) and its diffusion coefficient. Typical values: small ions and molecules in water 1–2·10⁻⁹ m²/s, proteins 10⁻¹¹–10⁻¹⁰ m²/s, gases in air 1–2·10⁻⁵ m²/s.</div>
      <div class="field"><label for="osn">Name</label><input id="osn" type="text" value="${esc(name || "")}" autocomplete="off" spellcheck="false"></div>
      <div class="row">${inpU("osw", "D in liquids (water)", 1e-9, "massdiff")}${inpU("osa", "D in gases (air)", "", "massdiff", "blank = not volatile")}</div>
      <div class="sub" id="osWarn"></div>
      <div class="btnrow"><button class="btn" id="bBack">Back</button><button class="btn primary" id="bAdd">Add</button></div>`, (root) => {
      root.querySelector("#bBack").onclick = () => UI.physicsSheet(ctx);
      root.querySelector("#bAdd").onclick = () => {
        const n = root.querySelector("#osn").value.trim(), w = numU(root.querySelector("#osw").value, "massdiff"), a = numU(root.querySelector("#osa").value, "massdiff"), warn = root.querySelector("#osWarn");
        if (!n || /[\s,]/.test(n) && !/ \d?[+-]$/.test(n)) { warn.innerHTML = "<b>Give a name without spaces or commas.</b>"; return; }
        if (UI.speciesNames(ctx.st.sk).has(n)) { warn.innerHTML = "<b>That species is already in the model.</b>"; return; }
        if (!(w > 0) && !(a > 0)) { warn.innerHTML = "<b>Give a diffusion coefficient (liquid, gas or both).</b>"; return; }
        if ((w > 0 && (w > 1e-7 || w < 1e-13)) || (a > 0 && (a > 1e-3 || a < 1e-7))) ctx.toast("Unusual diffusion coefficient: check the units", true, 4000);
        ctx.snapshot(); const lib = FS.chemSpecies(n); UI.addSpecies(ctx, { name: n, lib: lib ? lib.id : undefined, Dw: w > 0 ? w : null, Da: a > 0 ? a : null }); ctx.changed(false); UI.physicsSheet(ctx);
      };
    });
  };
  UI.reactionLibSheet = function (ctx) {
    const { openSheet, fU } = ctx;
    openSheet(`<h2>Reaction library</h2><div class="sub">Measured rate constants at 25 °C with activation energies. Adding a reaction also adds its species (with library diffusion coefficients).</div>
      <div class="list">${FS.CHEM_REACTIONS.map((r) => { const P = FS.chemParse(r.eq), oF = Object.values(P.r).reduce((a, b) => a + b, 0), oR = Object.values(P.p).reduce((a, b) => a + b, 0);
        return `<button data-rxid="${r.id}"><b>${prettyEq(r.eq)}</b> ${esc(r.name)}<br><small>k<sub>f</sub> = ${fmtSci(r.kf)} ${FS.chemKunit(oF)}${P.rev ? `, k<sub>r</sub> = ${fmtSci(r.kr)} ${FS.chemKunit(oR)}` : ""}${r.Ea ? ` · E<sub>a</sub> ${fU(r.Ea, "energymol", 3)}` : ""}<br>${esc(r.note)}<br><i>${esc((FS.CHEM_SRC[r.src] || "").split(":")[0])}</i></small></button>`; }).join("")}</div>
      <div class="btnrow"><button class="btn" id="bBack">Back</button><button class="btn" id="bOwn">Type a reaction…</button></div>`, (root) => {
      root.querySelectorAll("[data-rxid]").forEach((b) => b.onclick = () => UI.addLibReaction(ctx, b.dataset.rxid, true));
      root.querySelector("#bBack").onclick = () => UI.physicsSheet(ctx); root.querySelector("#bOwn").onclick = () => UI.reactionSheet(ctx, -1);
    });
  };
  UI.addLibReaction = function (ctx, id, show) {
    const r = FS.CHEM_REACTIONS.find((q) => q.id === id); if (!r) return; const c = cfgOf(ctx.st.sk), P = FS.chemParse(r.eq);
    if (show) ctx.snapshot();
    for (const n of Object.keys(P.r).concat(Object.keys(P.p))) { const lib = FS.chemSpecies(n); if (lib) UI.addSpecies(ctx, { name: n, lib: lib.id }); }
    c.reactions.push({ eq: r.eq, kf: r.kf, kr: P.rev ? r.kr : 0, Ea: r.Ea || 0, EaR: r.EaR || 0, Tref: 298.15, lib: r.id });
    if (show) { ctx.changed(false); ctx.toast(`Added ${prettyEq(r.eq)}`); UI.physicsSheet(ctx); }
  };
  /* type or edit a reaction: live balance check, k units for its order */
  UI.reactionSheet = function (ctx, k, draft) {
    const { st, openSheet, inp, inpU, numU, num } = ctx, c = cfgOf(st.sk);
    const r = draft || (k >= 0 ? Object.assign({}, c.reactions[k]) : { eq: "", kf: 1, kr: 0, Ea: 0, EaR: 0, Tref: 298.15 });
    const ch = r.eq ? UI.checkReaction(st.sk, r.eq) : null, rev = ch && ch.ok && ch.P.rev, oF = ch && ch.ok ? ch.orderF : null, oR = ch && ch.ok ? ch.orderR : null;
    openSheet(`<h2>${k >= 0 ? "Edit reaction" : "Type a reaction"}</h2>
      <div class="field"><label for="req">Equation</label><input id="req" type="text" value="${esc(r.eq)}" placeholder="CO2 + OH- -> HCO3-" autocomplete="off" spellcheck="false" autocapitalize="off"></div>
      <div class="sub">Coefficients before a species (<code>2 H2 + O2 -> 2 H2O</code>); charges at the end (<code>Na+</code>, <code>Ca2+</code>, <code>CO3 2-</code>); <code>-></code> one way, <code>&lt;=&gt;</code> both ways. Water may be left out as the solvent. Rate = k<sub>f</sub>·Π[reactant]<sup>ν</sup> − k<sub>r</sub>·Π[product]<sup>ν</sup> (elementary mass action).</div>
      <div id="rxChk" class="sub" style="margin-top:8px">${ch ? `<b>${prettyEq(r.eq)}</b><br>${esc(ch.msg)}${ch.missing && ch.missing.length ? `<br><b>Not in the model yet: ${ch.missing.map(pretty).join(", ")}</b> (added on Save${ch.missing.some((n) => !FS.chemSpecies(n)) ? "; species not in the library get D = 1·10⁻⁹ m²/s, change it in Physics" : " from the library"})` : ""}` : "Type an equation and tap outside the box to check it."}</div>
      <div class="row">${inp("rkf", `k<sub>f</sub> ${oF != null ? "[" + FS.chemKunit(oF) + "]" : ""}`, r.kf)}${rev ? inp("rkr", `k<sub>r</sub> [${FS.chemKunit(oR)}]`, r.kr || 0) : ""}</div>
      <div class="row">${inpU("rEa", "Activation energy E<sub>a</sub>", r.Ea || 0, "energymol")}${rev ? inpU("rEr", "Reverse E<sub>a</sub>", r.EaR || 0, "energymol") : ""}${inpU("rTr", "k given at", r.Tref || 298.15, "temperature")}</div>
      <div class="sub">Units of k follow the order: 1/s (first order), L/(mol·s) (second order), M/s (zero order); concentrations in mol/L.</div>
      <div class="btnrow"><button class="btn" id="bBack">Back</button><button class="btn primary" id="bSave">Save</button></div>`, (root) => {
      const read = () => { const o = Object.assign({}, r); o.eq = root.querySelector("#req").value.trim(); const v = (id) => { const el = root.querySelector("#" + id); return el ? el.value : null; };
        const kf = num(v("rkf")), kr = v("rkr") != null ? num(v("rkr")) : null, Ea = numU(v("rEa"), "energymol"), Er = v("rEr") != null ? numU(v("rEr"), "energymol") : null, Tr = numU(v("rTr"), "temperature");
        if (kf != null) o.kf = kf; if (kr != null) o.kr = kr; if (Ea != null) o.Ea = Ea; if (Er != null) o.EaR = Er; if (Tr > 0) o.Tref = Tr; return o; };
      root.querySelector("#req").onchange = () => UI.reactionSheet(ctx, k, read());
      root.querySelector("#bBack").onclick = () => UI.physicsSheet(ctx);
      root.querySelector("#bSave").onclick = () => {
        const o = read(), q = UI.checkReaction(st.sk, o.eq);
        if (!q.ok) return ctx.toast(q.msg, true, 5000);
        if (!(o.kf >= 0) || (q.P.rev && !(o.kr >= 0))) return ctx.toast("Rate constants must be 0 or more", true);
        if (!q.balanced && !confirm("This reaction is not balanced (" + q.msg.replace(/^⚠ /, "") + "). Mass will not be conserved. Save anyway?")) return;
        ctx.snapshot();
        for (const n of q.missing) { const lib = FS.chemSpecies(n); UI.addSpecies(ctx, lib ? { name: n, lib: lib.id } : { name: n, Dw: 1e-9, Da: 1e-5 }); }
        if (!q.P.rev) o.kr = 0; delete o.lib;
        if (k >= 0) c.reactions[k] = o; else c.reactions.push(o);
        ctx.changed(false); UI.physicsSheet(ctx);
      };
    });
  };

  /* ============================================================ Setup → edge */
  const BCN = { zero: "No flux (wall)", fixed: "Fixed concentration", flux: "Inward flux", transfer: "Mass transfer" };
  const BCD = { zero: "Nothing crosses: walls, symmetry lines, sealed edges (the default).", fixed: "Held at a value: a reservoir, a gas in equilibrium with the surface, a dissolving solid.", flux: "A set amount enters per unit area and time (negative leaves): an electrode, a membrane pump.", transfer: "Flux = k<sub>m</sub>·(C<sub>outside</sub> − C): a stirred bath or a gas film beyond the edge." };
  UI.edgeHtml = function (ctx, es) {
    const { st, inpU, U } = ctx, c = cfgOf(st.sk), e = es[0], ch = (e.bc.chem = e.bc.chem || {}), sp = ch.sp || {};
    if (!c.species.length) return `<h3>Chemistry on this edge</h3><p class="sub">Add species first (Solve → Physics). Edges are walls (no flux) by default.</p>`;
    const lines = st.sk.entities.filter((x) => x.id !== e.id && x.kind === "line");
    const per = ch.per && ch.per.with != null ? +ch.per.with : null;
    return `<h3>Chemistry on this edge</h3><div class="sub">Per species. A fixed value or a flux set here also applies to the other selected edges.</div>
      <label class="switch">Periodic: what leaves here enters the partner edge<input type="checkbox" id="chPer" ${per != null ? "checked" : ""}></label>
      ${per != null || ch.per ? `<div class="field"><label for="chPw">Partner edge (parallel, same length and mesh)</label><select id="chPw"><option value="">choose…</option>${lines.map((x) => `<option value="${x.id}" ${x.id === per ? "selected" : ""}>#${x.id}</option>`).join("")}</select></div>` : ""}
      ${per != null ? "" : c.species.map((s, k) => { const q = sp[s.name] || { t: "zero" }; const t = q.t || "zero";
        return `<div class="chemedge"><b>${pretty(s.name)}</b>${ctx.chipRow("cb" + k, Object.entries(BCN), t)}<div class="sub">${BCD[t]}</div>
          ${t === "fixed" ? `<div class="row">${inpU("cbv" + k, "C", q.v || 0, "conc")}</div>` : ""}
          ${t === "flux" ? `<div class="row">${inpU("cbv" + k, "Flux in", q.v || 0, "molflux")}</div>` : ""}
          ${t === "transfer" ? `<div class="row">${inpU("cbk" + k, "k<sub>m</sub>", q.km || 1e-5, "velocity")}${inpU("cbv" + k, "C outside", q.v || 0, "conc")}</div>` : ""}</div>`; }).join("")}`;
  };
  UI.edgeBind = function (ctx, root, es, again) {
    const { st, numU, snapshot, changed } = ctx, c = cfgOf(st.sk);
    const each = (fn) => { snapshot(); for (const x of es) { x.bc.chem = x.bc.chem || {}; x.bc.chem.sp = x.bc.chem.sp || {}; fn(x.bc.chem); } changed(false); again(); };
    c.species.forEach((s, k) => {
      root.querySelectorAll(`[data-cb${k}]`).forEach((b) => b.onclick = () => each((ch) => { const old = ch.sp[s.name] || {}; ch.sp[s.name] = { t: b.dataset["cb" + k], v: old.v || 0, km: old.km || 1e-5 }; }));
      const v = root.querySelector("#cbv" + k), km = root.querySelector("#cbk" + k), t = ((es[0].bc.chem.sp || {})[s.name] || {}).t;
      if (v) v.onchange = () => { const x = numU(v.value, t === "flux" ? "molflux" : "conc"); if (x == null || (t !== "flux" && x < 0)) return ctx.toast("Concentration: 0 or more", true); each((ch) => { ch.sp[s.name] = Object.assign({}, ch.sp[s.name], { v: x }); }); };
      if (km) km.onchange = () => { const x = numU(km.value, "velocity"); if (!(x > 0)) return ctx.toast("k_m must be positive", true); each((ch) => { ch.sp[s.name] = Object.assign({}, ch.sp[s.name], { km: x }); }); };
    });
    const e = es[0], pe = root.querySelector("#chPer"), pw = root.querySelector("#chPw");
    const unpair = (x) => { const w = x.bc.chem && x.bc.chem.per; if (w && w.with != null) { const B = st.sk.byId(+w.with); if (B && B.bc.chem && B.bc.chem.per && +B.bc.chem.per.with === x.id) B.bc.chem.per = null; } if (x.bc.chem) x.bc.chem.per = null; };
    if (pe) pe.onchange = () => { snapshot(); if (pe.checked) e.bc.chem.per = { with: null, partner: false }; else unpair(e); changed(false); again(); };
    if (pw) pw.onchange = () => { const B = st.sk.byId(+pw.value); if (!B) return; snapshot(); unpair(e); e.bc.chem = e.bc.chem || {}; B.bc.chem = B.bc.chem || {};
      e.bc.chem.per = { with: B.id, partner: false }; B.bc.chem.per = { with: e.id, partner: true }; changed(false); ctx.toast(`Edge #${e.id} ↔ #${B.id} periodic (chemistry)`); again(); };
  };
  UI.edgeLabel = function (sk, e) {
    const ch = e.bc && e.bc.chem; if (!ch) return "";
    if (ch.per && ch.per.with != null) return "periodic ↔ #" + ch.per.with;
    const U = FS.U, parts = Object.entries(ch.sp || {}).filter(([, q]) => q && q.t && q.t !== "zero").map(([n, q]) => q.t === "fixed" ? `${pretty(n)} = ${U.fmt(q.v || 0, "conc", 3)}` : q.t === "flux" ? `${pretty(n)} in ${U.fmt(q.v || 0, "molflux", 3)}` : `${pretty(n)} k_m ${U.fmt(q.km || 0, "velocity", 2)}`);
    return parts.join(" · ");
  };

  /* ============================================================ Setup → area */
  UI.areaHtml = function (ctx, fi, f) {
    const { st, inpU, fU, U } = ctx, c = cfgOf(st.sk);
    if (f.mat.kind !== "fluid") return `<h3>Chemistry</h3><div class="sub">${f.mat.kind === "void" ? "Empty" : "Solid"}: nothing diffuses here (its edges act as walls). Choose a liquid or a gas for chemistry.</div>`;
    const reg = f.assigned >= 0 && st.sk.regions[f.assigned] ? st.sk.regions[f.assigned].chem || {} : {}, solv = FS.chemSolventOf(f.mat);
    return `<h3>Chemistry in this area</h3><div class="sub">Solvent: <b>${solv === "air" ? "gas (air-like D values)" : "liquid (water-like D values)"}</b>. Blank start = the species' starting value in Physics. Source = a constant production rate (negative = removal).</div>
      ${c.species.length ? `<table class="kv chemt"><tr><th></th><th>Start ${esc(U.label("conc"))}</th><th>Source ${esc(U.label("molrate"))}</th></tr>${c.species.map((s, k) => `<tr><td><b>${pretty(s.name)}</b></td>
        <td>${inpU("ac0_" + k, "", reg.C0 && reg.C0[s.name] != null ? reg.C0[s.name] : "", "conc").replace('class="field"', 'class="field" style="margin:0"').replace("<input", `<input placeholder="${fU(s.C0 || 0, "conc", 3)}"`)}</td>
        <td>${inpU("as_" + k, "", reg.S && reg.S[s.name] ? reg.S[s.name] : "", "molrate").replace('class="field"', 'class="field" style="margin:0"').replace("<input", '<input placeholder="0"')}</td></tr>`).join("")}</table>` : '<p class="sub">Add species in Solve → Physics first.</p>'}
      <div class="row">${inpU("aT", "Temperature of this area (blank = Physics)", reg.T || "", "temperature")}</div>`;
  };
  UI.areaBind = function (ctx, root, fi, again) {
    const { st, numU } = ctx, c = cfgOf(st.sk);
    const upd = (fn) => { const R = FS.regions(st.sk), f = R.faces[fi]; const cur = Object.assign({ C0: {}, S: {} }, f.assigned >= 0 && st.sk.regions[f.assigned] ? st.sk.regions[f.assigned].chem || {} : {});
      cur.C0 = Object.assign({}, cur.C0); cur.S = Object.assign({}, cur.S); fn(cur); ctx.setAreaKey(fi, "chem", cur); again(); };
    c.species.forEach((s, k) => {
      const a = root.querySelector("#ac0_" + k), b = root.querySelector("#as_" + k);
      if (a) a.onchange = () => { const v = a.value.trim() === "" ? null : numU(a.value, "conc"); if (v != null && v < 0) return ctx.toast("Concentration: 0 or more", true); upd((cur) => { if (v == null) delete cur.C0[s.name]; else cur.C0[s.name] = v; }); };
      if (b) b.onchange = () => { const v = b.value.trim() === "" ? 0 : numU(b.value, "molrate"); if (v == null) return; upd((cur) => { if (!v) delete cur.S[s.name]; else cur.S[s.name] = v; }); };
    });
    const t = root.querySelector("#aT"); if (t) t.onchange = () => { const v = t.value.trim() === "" ? null : numU(t.value, "temperature"); if (v != null && !(v > 200 && v < 2000)) return ctx.toast("Temperature: 200 to 2000 K", true); upd((cur) => { if (v == null) delete cur.T; else cur.T = v; }); };
  };

  /* ============================================================ Results */
  UI.solvedMessage = function (ctx, s) {
    const { fU } = ctx, B = s.balance(), worst = Math.max(0, ...B.map((b) => Math.abs(b.rel)));
    const top = B.map((b, j) => [b, j]).sort((a, b) => b[0].now - a[0].now)[0];
    return `${s.info.stoppedAt != null ? `Stopped at t = ${fU(s.t, "time")}` : `Solved in ${fU(s.info.time, "cputime", 3)}`} · ${s.info.steps} steps · mass balance ${worst < 1e-6 ? "✓" : "⚠"} (${worst.toExponential(1)})${top ? "" : ""}`;
  };
  UI.toolbarButtons = (btn, st) => btn("chist", "lines", "Amounts vs t") + btn("cbal", "sum", "Mass balance") + btn("ccsv", "copy", "CSV") + btn("cbrush", "probe", "Brush", !!(st.chemBrush && st.chemBrush.on));
  // amount (moles per metre of depth) of every species against time
  UI.historySheet = function (ctx) {
    const { st, openSheet, closeSheet, U } = ctx, s = st.solver; if (!s || !s.hist) return;
    const H = s.hist, cols = ["#1e88e5", "#e53935", "#43a047", "#fb8c00", "#8e24aa", "#00897b", "#6d4c41", "#3949ab"];
    const csv = "t [s]," + s.sp.map((p) => p.name.replace(/,/g, " ") + " [mol/m]").join(",") + "\n" + H.t.map((t, k) => [t].concat(H.tot.map((a) => a[k])).map((v) => +(+v).toPrecision(8)).join(",")).join("\n");
    openSheet(`<h2>Amounts vs time</h2><div class="sub">Moles of each species in the whole model, per metre of depth (${esc(U.label("molline"))}). Tap the graph to set its limits, steps and titles.</div>
      <canvas id="chH" style="width:100%;height:260px" aria-label="Amounts against time"></canvas>
      <div class="btnrow"><button class="btn" id="bCopy">Copy CSV</button><button class="btn primary" id="bOk">Close</button></div>`, (root) => {
      ctx.chart(root.querySelector("#chH"), s.sp.map((p, j) => ({ pts: H.t.map((t, k) => [t, H.tot[j][k]]), col: cols[j % cols.length], label: FS.chemPretty(FS.chemSpecies(p.lib || p.name) ? FS.chemSpecies(p.lib || p.name).formula : p.name) })),
        { key: "chem:hist", xl: "time", yl: "amount", xq: "time", yq: "molline", title: "Amount of each species" });
      root.querySelector("#bCopy").onclick = () => ctx.copyText(csv); root.querySelector("#bOk").onclick = closeSheet;
    });
  };
  // where every mole came from: start, edges, reactions, sources, injections, clipping; the error that is left
  UI.balanceSheet = function (ctx) {
    const { st, openSheet, closeSheet, fU, U } = ctx, s = st.solver; if (!s) return;
    const B = s.balance(), f = (v) => { const d = U.toDisp(v, "molline"); return Math.abs(d) < 1e-14 ? "0" : String(+(+d).toPrecision(4)); };
    const good = B.every((b) => Math.abs(b.rel) < 1e-6);
    const rx = s.rx.length ? s.rx.map((r, k) => { let net = 0; return `<li>${prettyEq(r.eq || st.sk.physics.chem.reactions[k].eq)}</li>`; }).join("") : "";
    openSheet(`<h2>Mass balance</h2>
      <div class="chverdict ${good ? "ok" : "bad"}">${good ? "✓ Every species balances: nothing is lost or created by the numerics (error below 10⁻⁶)." : "⚠ Some species do not balance to 10⁻⁶: try a smaller time step or a finer mesh."}</div>
      <div class="sub"><b>Now = Start + Edges in + Reactions + Sources.</b> Reactions are negative where a species is used up. Error is what is left over, relative to the largest amount.</div>
      <div class="chtwrap"><table class="kv chemt"><caption>Amounts per metre of depth, in ${esc(U.label("molline"))}</caption><tr><th>Species</th><th>Start</th><th>Edges in</th><th>Reactions</th><th>Sources + brush</th><th>Now</th><th>Error</th></tr>
      ${B.map((b) => `<tr><td><b>${pretty(b.name)}</b></td><td>${f(b.start)}</td><td>${f(b.edges)}</td><td>${f(b.react)}</td><td>${f(b.src + b.inj)}</td><td>${f(b.now)}</td><td style="color:${Math.abs(b.rel) < 1e-6 ? "#2e7d32" : "#c62828"}">${b.rel.toExponential(1)}${b.clip ? `<br><small>clipped ${f(b.clip)}</small>` : ""}</td></tr>`).join("")}</table></div>
      ${rx ? `<h3>Reactions</h3><ol class="sub">${rx}</ol>` : ""}
      <details class="chhow"><summary>Why it balances</summary><div class="sub">Reactions conserve every element and the charge exactly (each node is solved in its reaction extents), and zero-flux walls let nothing through. So only the edges, the area sources and the brush change the total; the error column measures the time stepping and the linear solver.</div></details>
      ${s.warnings.length ? `<h3>Warnings</h3><ul class="sub">${s.warnings.map((w) => `<li>${esc(w)}</li>`).join("")}</ul>` : '<div class="sub">No warnings: no negative concentrations were removed, every reaction step converged.</div>'}
      <div class="sub">Units: ${esc(U.label("molline"))}. Time steps ${s.info.steps}, Δt ${fU(s.info.dt, "time", 3)}; ${s.nn} nodes × ${s.sp.length} species.</div>
      <div class="btnrow"><button class="btn primary" id="bOk">Close</button></div>`, (root) => { root.querySelector("#bOk").onclick = closeSheet; });
  };
  // every node: x, y and each species (display units) at the frame shown
  UI.csv = function (ctx) {
    const { st, U } = ctx, s = st.solver, m = s.m, L = s.fieldList().filter(([f]) => f.startsWith("c:") || f === "pH"), F = L.map(([f]) => s.field(f));
    let out = `x ${U.label("length")},y ${U.label("length")},` + L.map(([f, lab]) => lab.replace(/<[^>]+>/g, "").replace(/,/g, " ") + (f === "pH" ? "" : " " + U.label("conc"))).join(",") + `\n`;
    for (let v = 0; v < m.n2; v++) { if (!isFinite(F[0][v])) continue; out += [U.toDisp(m.X[2 * v], "length"), U.toDisp(m.X[2 * v + 1], "length")].concat(F.map((a, k) => L[k][0] === "pH" ? a[v] : U.toDisp(a[v], "conc"))).map((x) => +(+x).toPrecision(7)).join(",") + "\n"; }
    ctx.copyText(out); ctx.toast(`CSV of ${s.nn} nodes at t = ${ctx.fU(s.t, "time")} copied`);
  };

  /* ============================================================ live brush: drag to add a chemical, the model keeps running */
  UI.brushSheet = function (ctx) {
    const { st, openSheet, closeSheet, inpU, numU, U } = ctx, s = st.solver; if (!s || !s.chemical) return;
    const b = st.chemBrush = Object.assign({ on: false, sp: 0, r: s.m.sketch.scale() / 20, rate: null, speed: 1 }, st.chemBrush || {});
    if (b.rate == null) { let mx = 0; for (const c of s.C) for (const v of c) mx = Math.max(mx, v); b.rate = Math.max(mx, 1); }   // a stroke adds about the largest concentration, per second
    openSheet(`<h2>Brush: add chemicals</h2><div class="sub">Drag on the model to add a species where you touch; the run continues live from the frame shown, with the reactions and diffusion. Each touch is counted in the mass balance (Sources + brush).</div>
      ${ctx.chipRow("bsp", s.sp.map((p, j) => [String(j), pretty(p.name)]), String(b.sp))}
      <div class="row">${inpU("bR", "Brush radius", b.r, "length")}${inpU("bA", "Concentration added per second", b.rate, "conc")}</div>
      ${ctx.chipRow("bsg", [["1", "Add"], ["-1", "Remove (soak up)"]], String(b.sign || 1))}
      ${ctx.chipRow("bspd", [["0.25", "¼× speed"], ["1", "Real time"], ["10", "10×"], ["100", "100×"]], String(b.speed))}
      <div class="btnrow"><button class="btn" id="bOff">Stop brush</button><button class="btn primary" id="bOn">${b.on ? "Keep painting" : "Start painting"}</button></div>`, (root) => {
      root.querySelectorAll("[data-bsp]").forEach((x) => x.onclick = () => { b.sp = +x.dataset.bsp; UI.brushSheet(ctx); });
      root.querySelectorAll("[data-bsg]").forEach((x) => x.onclick = () => { b.sign = +x.dataset.bsg; UI.brushSheet(ctx); });
      root.querySelectorAll("[data-bspd]").forEach((x) => x.onclick = () => { b.speed = +x.dataset.bspd; UI.brushSheet(ctx); });
      const r = root.querySelector("#bR"), a = root.querySelector("#bA");
      r.onchange = () => { const v = numU(r.value, "length"); if (v > 0) b.r = v; }; a.onchange = () => { const v = numU(a.value, "conc"); if (v > 0) b.rate = v; };
      root.querySelector("#bOn").onclick = () => { UI.brushStart(ctx); closeSheet(); ctx.toast(`Drag to add ${pretty(s.sp[b.sp].name)} · tap Brush again to stop`); };
      root.querySelector("#bOff").onclick = () => { UI.brushStop(ctx); closeSheet(); };
    });
  };
  UI.brushStart = function (ctx) {
    const { st } = ctx, s = st.solver, b = st.chemBrush; if (!s || !b) return;
    if (b.on) return;
    b.on = true; st.playing = false;
    // continue from the frame shown: its values become the live state
    if (s.view) {
      if (s.frames && s.frame < s.frames.length - 1) {   // an earlier frame: its values become the live state, and the balance counts from here
        s.C = s.view.map((c) => Float64Array.from(c)); const T = s.totals(); s.bal = T.map((v) => ({ start: v, edges: 0, react: 0, src: 0, inj: 0, clip: 0 }));
        ctx.toast(`Painting from t = ${ctx.fU(s.t, "time")}: the mass balance now counts from here`, false, 3500);
      }
      s.view = null; s.cache = {};
    }
    let last = performance.now();
    const tick = (now) => {
      if (!b.on || st.solver !== s) { b.on = false; return; }
      const wall = Math.min(0.1, (now - last) / 1000); last = now;
      const dtSim = wall * b.speed, dt = Math.min(dtSim, Math.max(+s.cfg.dt || dtSim, 1e-9));
      if (b.down && b.pt) { const area = Math.PI * b.r * b.r; s.injectSource(b.pt[0], b.pt[1], b.r, b.sp, (b.sign || 1) * b.rate * area * dtSim); }
      try { const n = Math.max(1, Math.ceil(dtSim / dt - 1e-9)); for (let k = 0; k < Math.min(n, 20); k++) s.step(dtSim / Math.min(n, 20)); } catch (e) { b.on = false; ctx.toast("Brush stopped: " + e.message, true); return; }
      s.cache = {}; st.raster = null; st.rasterFull = null; st.iso = null; st.lines = null; ctx.liveRefresh();
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick); ctx.buildToolbar();
  };
  UI.brushStop = function (ctx) { const b = ctx.st.chemBrush; if (b) { b.on = false; b.down = false; } ctx.buildToolbar(); };
  // pointer from the canvas (model coordinates); returns true when the brush used it
  UI.brushPointer = function (ctx, type, pt) {
    const b = ctx.st.chemBrush; if (!b || !b.on) return false;
    if (type === "down") { b.down = true; b.pt = pt; } else if (type === "move") { if (b.down) b.pt = pt; } else { b.down = false; }
    return true;
  };
})(FS);
