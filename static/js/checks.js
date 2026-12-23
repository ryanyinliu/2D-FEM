/* Copyright (c) 2026 Ryan Liu. All rights reserved. Multiphysics Studio Student - proprietary; see LICENSE.md.
   Copying, redistributing or reselling this file or the app is prohibited without written permission. */
/* checks.js - pre-solve checks: problems that would make a run fail or give nonsense, found before it starts.
   FS.preflight(sk, mesh?) returns [{ level: "error" | "warn" | "info", msg, ents?: [ids] }]. Errors block the
   run (the solve would fail or the answer is undefined); warnings let you run anyway. */
var FS = (typeof FS !== "undefined") ? FS : {};
(function (FS) {
  "use strict";
  FS.FLOW_RE = new WeakMap();
  FS.preflight = function (sk, mesh) {
    FS.FLOW_RE.delete(sk);
    if (FS.ensureModel) FS.ensureModel(sk);                         // legacy / bare sketches: units and materials as the app sets them
    const out = [], add = (level, msg, ents) => out.push({ level, msg, ents: ents || [] }), ph = sk.physics, U = FS.U;
    const fmt = (v, q) => (U && U.fmt ? U.fmt(v, q, 3) : String(+v.toPrecision(3)));
    let R = null; try { R = FS.regions(sk); } catch (e) { add("error", "The sketch cannot be split into areas: " + e.message); return out; }
    const live = R.faces.filter((f) => f.kind !== "void");
    if (!live.length) { add("error", "There is no closed area to simulate: draw a closed shape (or close the open ends marked with red circles)."); return out; }
    if (R.dangling.length) add("warn", `${R.dangling.length} line piece(s) do not close an area and are ignored (red circles mark open ends).`);
    const nd = sk.units && sk.units.system === "nd";
    const ents = sk.entities.filter((e) => !e.construction);
    const fluids = live.filter((f) => f.kind === "fluid"), flowOn = ph.solveFlow !== false && fluids.length > 0, heatOn = !!ph.solveHeat;
    if (ph.chem && ph.chem.on && !(ph.mag && ph.mag.on) && !(ph.struct && ph.struct.on)) {   // chemistry: its own checks
      const c = ph.chem, sp = c.species || [], names = new Set(sp.map((q) => q.name)), Cn = FS.U && FS.U.fmt ? (v) => FS.U.fmt(v, "conc", 3) : String;
      if (!fluids.length) add("error", "Chemistry happens in liquids and gases: tap inside an area in Setup and choose water, air or another fluid.");
      if (!sp.length) add("error", "No species: add at least one in Solve → Physics (library or your own).");
      for (const r of c.reactions || []) {
        let P = null; try { P = FS.chemParse(r.eq); } catch (e) { add("error", `Reaction "${r.eq}": ${e.message}`); continue; }
        const miss = Object.keys(P.r).concat(Object.keys(P.p)).filter((n) => !names.has(n) && n !== "H2O"); if (miss.length) add("error", `Reaction ${r.eq}: ${miss.join(", ")} not among the species (Physics → + Species).`);
        const B = FS.chemBalance(P); if (!B.ok) add("warn", `Reaction ${r.eq} is not balanced (${B.off.map(([el, v]) => el + " " + (v > 0 ? "+" : "") + v).join(", ")}): mass will not be conserved.`);
        if (!(+r.kf >= 0) || (P.rev && !(+r.kr >= 0))) add("error", `Reaction ${r.eq}: rate constants must be 0 or more.`);
      }
      const solvents = new Set(fluids.map((f) => FS.chemSolventOf(f.mat)));
      for (const q of sp) { const lib = FS.chemSpecies(q.lib || q.name); for (const sv of solvents) { const D = sv === "air" ? (q.Da != null ? q.Da : lib && lib.Da) : (q.Dw != null ? q.Dw : lib && lib.Dw);
        if (!(D > 0)) add("warn", `${q.name} has no diffusion coefficient in ${sv === "air" ? "gases" : "liquids"}: its value in the other solvent is used. Set it under Physics → Own species.`); } }
      if (!(+c.tEnd > 0) || !(+c.dt > 0)) add("error", "Set a run time and a time step (Physics → Time).");
      else if (+c.tEnd / +c.dt > 20000) add("warn", `${Math.round(+c.tEnd / +c.dt)} time steps: this will take long on a phone. A larger time step is stable (implicit scheme).`);
      else if (+c.tEnd / +c.dt < 10) add("info", "Fewer than 10 time steps: the history will be coarse.");
      const any = sp.some((q) => +q.C0 > 0) || (sk.regions || []).some((r) => r.chem && (Object.values(r.chem.C0 || {}).some((v) => +v > 0) || Object.values(r.chem.S || {}).some((v) => +v)))
        || ents.some((e) => e.bc && e.bc.chem && Object.values(e.bc.chem.sp || {}).some((q) => q && q.t && q.t !== "zero" && (+q.v || +q.km)));
      if (sp.length && !any) add("warn", "Every concentration starts at zero and nothing enters: nothing will happen. Give a starting value (Physics or tap an area), a source, or an edge condition.");
      for (const e of ents) { const pr = e.bc && e.bc.chem && e.bc.chem.per; if (pr && pr.with == null) add("error", `Edge #${e.id}: periodic without a partner edge.`, [e.id]); }
      if (sp.length > 12) add("warn", `${sp.length} species: every one is a full field; expect a slower solve.`);
      return out;
    }
    if (ph.mag && ph.mag.on) {                                           // magnetics: its own checks
      const roles = sk.regions.map((r) => r.mag).filter(Boolean), coils = roles.filter((r) => r.role === "coil"), mags = live.filter((f) => (FS.magProps ? FS.magProps(f.mat).type : "") === "magnet" || (f.assigned >= 0 && sk.regions[f.assigned].mag && sk.regions[f.assigned].mag.role === "magnet"));
      if (!coils.length && !mags.length) add("error", "No magnet and no coil: there is no source of magnetic field. In Setup, tap an area and give it a magnetic role (magnet or coil side).");
      if (+ph.mag.I && !coils.length) add("warn", "A current is set but no area is a coil side: the current has nowhere to flow.");
      const ph3 = new Set(coils.map((c) => c.phase)); if (coils.length && ph.mag.mode === "q" && ph3.size < 3) add("warn", `Only phase${ph3.size > 1 ? "s" : ""} ${Array.from(ph3).join(", ")} have coils: q-axis current needs all three phases A, B and C.`);
      if (!ph.mag.gap) add("info", "No air-gap ring set (Physics): the field is solved but there is no torque.");
      return out;
    }
    if (ph.struct && ph.struct.on) {                                     // structural analysis: its own checks
      const solids = live.filter((f) => f.kind === "solid");
      if (!solids.length) { add("error", "Structural analysis needs a solid area: tap inside an area in Setup and choose a metal, polymer or ceramic."); return out; }
      for (const f of solids) if (!FS.mechProps || !FS.mechProps(f.mat)) add("error", `Area “${f.mat.name}” has no elastic properties: edit its properties and enter E, ν and the yield strength.`);
      const sup = ents.filter((e) => ["fixed", "roller", "disp"].includes(e.bc.sbc)), load = ents.filter((e) => ["pressure", "traction", "force", "disp"].includes(e.bc.sbc) && (e.bc.sval || []).some((v) => +v));
      if (!sup.length) add("error", "The part is not held: give at least one edge a Fixed or Roller support.");
      else if (!sup.some((e) => e.bc.sbc === "fixed" || e.bc.sbc === "disp") && sup.length < 2 && ph.struct.model !== "axisym") add("warn", "Only one roller support: the part may slide or turn freely (add a Fixed support or a second roller at an angle).");
      if (!load.length && !ph.struct.gravity) add("warn", "Nothing loads the part (no pressure, traction, force, displacement or self weight): every stress will be zero.");
      if (ph.struct.model === "stress" && !(+ph.struct.thickness > 0)) add("error", "Plane stress needs a thickness > 0 (Physics).");
      return out;
    }
    if (!flowOn && !heatOn) add("error", "Neither flow nor heat is switched on (Physics).");
    const tr = ph.transient && ph.transient.on ? ph.transient : null;
    if (ph.comp && ph.comp.on) {                                         // compressible gas: its own checks
      const c = ph.comp, ins = ents.filter((e) => e.bc.flow === "inlet"), outs = ents.filter((e) => e.bc.flow === "outlet" || e.bc.flow === "pressure");
      if (!fluids.length) add("error", "The compressible solver needs a gas area (a fluid area).");
      if (!(+c.M >= 0)) add("error", "Free-stream Mach number must be ≥ 0.");
      if (!(+c.p > 0) || !(+c.T > 0)) add("error", "Free-stream pressure and temperature must be > 0.");
      if (+c.M > 0 && !ins.length) add("error", "Set at least one edge to Inlet: it carries the free stream into the model.");
      if (+c.M > 0 && !outs.length && !ins.some((e) => true)) add("warn", "No outlet: the flow has nowhere to leave.");
      if (+c.M > 0 && +c.M < 0.3) add("warn", `Mach ${c.M} is nearly incompressible: the incompressible model is faster and more accurate here.`);
      if (+c.M > 8) add("warn", `Mach ${c.M}: real air dissociates above about Mach 8; this ideal-gas model overestimates the temperature.`);
      if (c.viscous) { const [lo, hi] = sk.bbox(), L = Math.max(hi[0] - lo[0], hi[1] - lo[1]), a = Math.sqrt(1.4 * 287.05 * c.T), rho = c.p / (287.05 * c.T), Re = rho * c.M * a * L / FS.sutherland(c.T); if (Re > 5e5) add("warn", `Reynolds number ≈ ${Re.toExponential(1)}: the boundary layers are far thinner than the mesh can resolve (and real ones turbulent). Use inviscid (Euler) for the shock pattern, or a smaller model.`); }
      if (mesh && mesh.nt > 60000) add("warn", `The mesh has ${mesh.nt.toLocaleString()} cells: the explicit compressible solver will take long on a phone.`);
      return out;
    }
    // materials
    for (const f of live) {
      const p = FS.matProps(f.mat, ph.Tref, ph.pref);
      if (!(p.k > 0) || !(p.rho > 0) || !(p.cp > 0) || (f.kind === "fluid" && !(p.mu > 0))) add("error", `Area “${f.mat.name}”: a material property is missing or not positive (ρ, c_p, k${f.kind === "fluid" ? ", μ" : ""}).`);
    }
    // flow: something must drive it, and mass must be able to leave
    const by = (pred) => ents.filter(pred);
    const inl = by((e) => e.bc.flow === "inlet" || e.bc.flow === "flowrate"), outl = by((e) => e.bc.flow === "outlet" || e.bc.flow === "pressure" || e.bc.flow === "periodic");
    const movers = by((e) => e.bc.flow === "moving" || e.bc.flow === "rotating"), pDrive = by((e) => e.bc.flow === "pressure" && +(e.bc.flowVal || [0])[0] !== 0);
    if (flowOn) {
      const buoy = heatOn && (+ph.g || 0) > 0;
      if (!inl.length && !movers.length && !pDrive.length && !buoy && !by((e) => e.bc.flow === "periodic").length) add("warn", "Nothing drives the flow (no inlet, moving wall, pressure difference or buoyancy): the fluid will stay at rest.");
      if (inl.length && !outl.length) add("error", "There is an inlet but no outlet or pressure boundary: the fluid has nowhere to go (mass cannot be conserved).", inl.map((e) => e.id));
      for (const e of inl) { const v = Math.abs(+(e.bc.flowVal || [0])[0]); if (!nd && v > 70) add("warn", `Edge #${e.id}: inlet speed ${fmt(v, "velocity")} is high for incompressible flow (above about Mach 0.2 in air; use the compressible model for gases).`, [e.id]); }
      for (const e of pDrive) { const p = Math.abs(+e.bc.flowVal[0]); if (!nd && p > 1e5) add("warn", `Edge #${e.id}: ${fmt(p, "pressure")} is a very large pressure difference (check the unit).`, [e.id]); }
      // Reynolds number estimate
      if (!nd) {
        // Re from each inlet's own width (jets, ducts) and from the model size for moving walls (cavities)
        const [lo, hi] = sk.bbox(), Lm = Math.min(hi[0] - lo[0], hi[1] - lo[1]) || sk.scale();
        let Re = 0, Umax = 0, L = Lm, ext = false;
        const fl = fluids[0], p = FS.matProps(fl.mat, ph.Tref, ph.pref), nu = p.mu / p.rho;
        // flow around a body (wing, probe, cylinder) in a wide stream: the body size sets Re, not the inlet width
        let Lb = 0; for (const f of R.faces) if (f.depth >= 1 && f.kind !== "fluid" && f.outer && f.outer.length) { let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; for (const [x, y] of f.outer) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } Lb = Math.max(Lb, x1 - x0, y1 - y0); }
        for (const e of inl) { const U = Math.abs(+(e.bc.flowVal || [0])[0]) * (e.bc.flow === "flowrate" ? 1 / Math.max(e.length(), 1e-12) : 1), Le = Lb > 0 && e.length() > 3 * Lb ? Lb : e.length(), r = U * Le / nu; if (r > Re) { Re = r; Umax = U; L = Le; ext = Le === Lb; } }
        for (const e of movers) { const U = Math.hypot(+e.bc.flowVal[0] || 0, +e.bc.flowVal[1] || 0) * (e.bc.flow === "rotating" ? (e.r || 0) : 1), Le = Lb > 0 && e.bc.flow !== "rotating" ? Lb : Lm, r = U * Le / nu; if (r > Re) { Re = r; Umax = U; L = Le; ext = Le === Lb; } }   // a moving far field around a body: the body sets Re
        const Rc = ext ? FS.TURB_RE_EXT : FS.TURB_RE, turb = ph.turb || "auto";
        FS.FLOW_RE.set(sk, { Re, ext, U: Umax, L });
        if (Umax > 0 && Re > Rc && turb === "laminar") add("warn", `Reynolds number ≈ ${Math.round(Re).toLocaleString()} (speed ${fmt(Umax, "velocity")}, size ${fmt(L, "length")}): real flow is turbulent, but the turbulence model is switched off (Physics → Turbulence).`);
        else if (Umax > 0 && (Re > Rc || turb === "sa")) add("info", `Reynolds number ≈ ${Math.round(Re).toLocaleString()} (speed ${fmt(Umax, "velocity")}, size ${fmt(L, "length")}): turbulent; solved with the Spalart–Allmaras RANS model and wall functions (time-averaged flow).`);
        else if (Umax > 0 && Re > (ext ? 47 : 300) && !tr) add("info", `Reynolds number ≈ ${Math.round(Re)}: a steady laminar state may not exist; if the steady solve struggles, run a coupled transient.`);
      }
    }
    // heat: something must heat or cool, and heat must be able to leave for a steady state
    if (heatOn) {
      const temp = by((e) => e.bc.heat === "temperature"), loss = by((e) => ["convection", "radiation", "convrad"].includes(e.bc.heat)), flux = by((e) => e.bc.heat === "flux" && +e.bc.heatVal[0] !== 0);
      const src = live.some((f) => +f.q), advOut = flowOn && outl.length > 0;
      const Ts = new Set(temp.map((e) => +e.bc.heatVal[0]));
      if (!src && !flux.length && Ts.size < 2 && !(temp.length && loss.length) && !(loss.length && Ts.size >= 1) && !(inl.length && temp.length)) add("warn", "Nothing heats or cools the model (no heat source, heat flux or temperature difference): the temperature will be uniform.");
      if ((src || flux.length) && !temp.length && !loss.length && !advOut && !tr) add("error", "Heat is added but can never leave (no fixed temperature, convection, radiation or outflow): there is no steady state. Add a cooling condition, or run a transient.");
      else if ((src || flux.length) && !temp.length && !loss.length && advOut && !tr) add("error", "Nothing sets the temperature level: heat leaves with the outflow, but the incoming fluid has no temperature, so the steady temperature is undetermined. Set the inlet's heat condition to Temperature (e.g. the reference temperature).", inl.map((e) => e.id));
      for (const e of temp) { const T = +e.bc.heatVal[0]; if (!nd && (T < 0 || T > 3000)) add("error", `Edge #${e.id}: temperature ${fmt(T, "temperature")} is outside 0 … 3000 K (check the unit).`, [e.id]); }
      for (const e of by((e) => e.bc.heat === "convection" || e.bc.heat === "convrad")) if (!(+e.bc.heatVal[0] >= 0)) add("error", `Edge #${e.id}: the heat transfer coefficient must be ≥ 0.`, [e.id]);
      for (const e of flux) { const q = Math.abs(+e.bc.heatVal[0]); if (!nd && q > 1e7) add("warn", `Edge #${e.id}: heat flux ${fmt(q, "heatflux")} is extreme (check the unit).`, [e.id]); }
    }
    // time stepping
    if (tr) {
      const dt = +tr.dt, tEnd = +tr.tEnd, n = Math.round(tEnd / dt);
      if (!(dt > 0) || !(tEnd > 0)) add("error", "Transient: the time step and the end time must be > 0.");
      else {
        if (n < 5) add("warn", `Transient: only ${n} time step(s); use a smaller Δt to see the evolution.`);
        if (n > 3000) add("warn", `Transient: ${n.toLocaleString()} time steps; this will take long on a phone. A larger Δt or a shorter end time is faster.`);
        if (flowOn && tr.mode === "coupled" && !nd) {
          let Umax = 0; for (const e of inl) Umax = Math.max(Umax, Math.abs(+(e.bc.flowVal || [0])[0])); for (const e of movers) Umax = Math.max(Umax, Math.hypot(+e.bc.flowVal[0] || 0, +e.bc.flowVal[1] || 0));
          const h = +ph.h || sk.scale() / 30, cfl = Umax * dt / h;
          if (cfl > 4) add("warn", `Transient: Courant number U·Δt/h ≈ ${cfl.toFixed(1)} (speed ${fmt(Umax, "velocity")}, Δt ${fmt(dt, "time")}, element ${fmt(h, "length")}): fast features will be smeared or the run may fail; Δt ≤ ${fmt(2 * h / Umax, "time")} is safer.`);
        }
      }
    }
    // mesh size
    if (mesh && mesh.nt > 150000) add("warn", `The mesh has ${mesh.nt.toLocaleString()} elements: the solve may take long and use a lot of memory on a phone.`);
    return out;
  };
  /* sensible time stepping for any model: FS.suggestTransient(sk, mode?) -> { mode, dt, tEnd, every, T0, why }
     flow: ${through ? "about three flow-through times" : "about ten turnover times"} L/U, Courant number U dt/h near 1, at most ~400 steps;
     heat (flow frozen): about a third of the diffusion time L^2/alpha of the slowest area. */
  FS.suggestTransient = function (sk, mode) {
    if (FS.ensureModel) FS.ensureModel(sk);
    if (sk.physics.comp && sk.physics.comp.on) {                       // compressible: the time step follows from the CFL number
      const c = sk.physics.comp, [lo, hi] = sk.bbox(), L = Math.max(hi[0] - lo[0], hi[1] - lo[1]) || 1, a = Math.sqrt(1.4 * 287.05 * c.T), V = (+c.M || 0) * a + a;
      const tEnd = +(3 * L / V).toPrecision(2);
      return { mode: "compressible", dt: tEnd / 300, tEnd, every: 1, frames: 60, T0: c.T, why: `about three times the time a sound wave or the flow (${Math.round(V)} m/s) needs to cross the ${+L.toPrecision(2)} m model; the time step is set by the CFL number` };
    }
    const ph = sk.physics, ents = sk.entities.filter((e) => !e.construction);
    let R = null; try { R = FS.regions(sk); } catch (e) { R = null; }
    const live = R ? R.faces.filter((f) => f.kind !== "void") : [];
    const fluids = live.filter((f) => f.kind === "fluid"), flowOn = ph.solveFlow !== false && fluids.length > 0, heatOn = !!ph.solveHeat;
    const [lo, hi] = sk.bbox(), L = Math.max(hi[0] - lo[0], hi[1] - lo[1]) || 1, Lmin = Math.min(hi[0] - lo[0], hi[1] - lo[1]) || L;
    const h = +ph.h || L / 30, Tref = +ph.Tref || 0;
    const nice = (x) => { const p = Math.pow(10, Math.floor(Math.log10(x))), m = x / p; return +((m < 1.5 ? 1 : m < 2.25 ? 2 : m < 3.5 ? 2.5 : m < 7.5 ? 5 : 10) * p).toPrecision(3); };
    // flow speed scale
    let U = 0, why = "", through = false, buoyant = false;
    const fp = fluids.length ? FS.matProps(fluids[0].mat, Tref, ph.pref) : null, nu = fp ? fp.mu / fp.rho : 1;
    for (const e of ents) {
      const b = e.bc, v = b.flowVal || [];
      if (b.flow === "inlet" || b.flow === "flowrate" || (b.flow === "pressure" && +v[0])) through = true;
      if (b.flow === "inlet") U = Math.max(U, Math.abs(+v[0] || 0));
      else if (b.flow === "flowrate") U = Math.max(U, Math.abs(+v[0] || 0) / Math.max(e.length(), 1e-12));
      else if (b.flow === "moving") U = Math.max(U, Math.hypot(+v[0] || 0, +v[1] || 0));
      else if (b.flow === "rotating") U = Math.max(U, Math.abs(+v[0] || 0) * (e.r || 0));
      else if (b.flow === "pressure" && fp && +v[0]) { const dp = Math.abs(+v[0]); U = Math.max(U, Math.min(Math.sqrt(2 * dp / fp.rho), dp * Lmin * Lmin / (12 * fp.mu * L))); }
    }
    if (!U && heatOn && flowOn && fp && (+ph.g || 0) > 0) {
      let Tlo = Infinity, Thi = -Infinity; for (const e of ents) if (e.bc.heat === "temperature") { Tlo = Math.min(Tlo, +e.bc.heatVal[0]); Thi = Math.max(Thi, +e.bc.heatVal[0]); }
      const dT = isFinite(Thi - Tlo) && Thi > Tlo ? Thi - Tlo : 10; U = Math.sqrt((+ph.g) * (fp.beta || 0) * dT * L) * 0.3; buoyant = U > 0;
    }
    if (!U && flowOn) U = 10 * nu / L;
    // diffusion time of the slowest area
    let alpha = Infinity; for (const f of live) { const p = FS.matProps(f.mat, Tref, ph.pref); if (p.k > 0 && p.rho > 0 && p.cp > 0) alpha = Math.min(alpha, p.k / (p.rho * p.cp)); }
    const tDiff = isFinite(alpha) ? Lmin * Lmin / alpha : 1;
    if (!mode) mode = flowOn ? (heatOn && !buoyant ? "thermal" : "coupled") : "thermal";   // buoyancy-driven flow develops with the heat
    if (!heatOn) mode = "coupled"; if (!flowOn) mode = "thermal";
    let tEnd, dt;
    if (mode === "coupled") {
      const tFlow = L / Math.max(U, 1e-30);                             // closed, recirculating flows need several turnovers
      tEnd = nice((through ? 3 : 10) * tFlow); dt = nice(Math.max(h / U, tEnd / 300)); if (heatOn) tEnd = nice(Math.max(tEnd, Math.min(0.3 * tDiff, 300 * dt)));
      why = `flow speed ≈ ${+U.toPrecision(2)} m/s over ${+L.toPrecision(2)} m: ${through ? "about three flow-through times" : "about ten turnover times"}, Courant number ≈ ${+(U * dt / h).toPrecision(2)}`;
    } else {
      tEnd = nice(0.3 * tDiff); dt = nice(tEnd / 120);
      why = `diffusion time L²/α of the slowest area ≈ ${+tDiff.toPrecision(2)} s: the warm-up is well under way after a third of it`;
    }
    const n = Math.round(tEnd / dt), every = Math.max(1, Math.round(n / 60));
    let T0 = Tref; for (const e of ents) if (e.bc.flow === "inlet" && e.bc.heat === "temperature") { T0 = +e.bc.heatVal[0]; break; }
    return { mode, dt, tEnd, every, T0, why };
  };
})(FS);
