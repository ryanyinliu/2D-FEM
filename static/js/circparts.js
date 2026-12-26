/* Copyright (c) 2026 Ryan Liu. All rights reserved. Multiphysics Studio Student - proprietary; see LICENSE.md.
   Copying, redistributing or reselling this file or the app is prohibited without written permission. */
/* circparts.js - the Circuit Lab part library (models over circuit.js).
   Every part: pins in package order, properties, ratings and build(c), which creates its working elements in the
   simulator (every part is exercised by tests/circuit.js).
   Logic families set the input thresholds (VIL/VIH), output resistance, ESD clamp diodes and absolute maximum ratings.
   Results are simulations: they do not replace checks on real hardware.
   Bus devices (I2C, SPI, 1-Wire, CAN, UART) are in circdevs.js; microcontrollers in mcu.js. */
var FS = (typeof FS !== "undefined") ? FS : {};
(function (FS) {
  "use strict";
  const C = FS.Circuit, clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
  const LIB = {}, ORDER = [];
  const P = FS.CircParts = { LIB, ORDER, FAM: null, def, parseSI, fmtSI };
  function def(d) { d.fid = d.fid === "V" ? "Verified" : "Model"; d.pins = typeof d.pins === "string" ? d.pins.split(",").map((s) => s.trim()) : d.pins; d.props = d.props || []; LIB[d.id] = d; ORDER.push(d.id); return d; }
  /* "4.7k" -> 4700, "100n" -> 1e-7, "2M2" -> 2.2e6 */
  /* engineering values: 4.7k, 4k7, 4R7 (4.7), 100n, 10µ / 10u, 2.2mH, 1meg, 3.3e-6, with or without the unit;
     m is milli and M (or meg) mega, as in SPICE and on parts lists. Anything else gives NaN. */
  function parseSI(s) { if (typeof s === "number") return s; s = String(s).trim().replace(/\s+/g, "").replace(/ohms?|Ω|Hz|[VAFHsWz]$/gi, "").replace(/[µμ]/g, "u").replace(/meg/i, "M");
    const r = s.match(/^(\d+)[rR](\d*)$/); if (r) return parseFloat(r[1] + "." + (r[2] || "0"));
    const m = s.match(/^([-+]?\d*\.?\d+(?:e[-+]?\d+)?)([pnumkKMG]?)(\d*)$/); if (!m || (m[3] && (!m[2] || /[.e]/i.test(m[1])))) return NaN;
    const k = { p: 1e-12, n: 1e-9, u: 1e-6, m: 1e-3, k: 1e3, K: 1e3, M: 1e6, G: 1e9, "": 1 }[m[2]]; return (parseFloat(m[1]) + (m[3] ? parseFloat("0." + m[3]) : 0)) * k; }
  function fmtSI(v, u = "", d = 3) { if (!isFinite(v)) return "–"; const a = Math.abs(v); if (a < 1e-13) return "0 " + u; /* leakage below 0.1 pA reads as zero */ const P = [[1e9, "G"], [1e6, "M"], [1e3, "k"], [1, ""], [1e-3, "m"], [1e-6, "µ"], [1e-9, "n"], [1e-12, "p"]]; for (const [s, p] of P) if (a >= s * 0.9995) return +(v / s).toPrecision(d) + " " + p + u; return v.toExponential(2) + " " + u; }

  /* ================================================================ logic families (input thresholds) */
  const FAM = P.FAM = {
    HC: { name: "74HC CMOS", vih: (c) => 0.7 * c, vil: (c) => 0.3 * c, ron: (c) => clamp(45 * Math.pow(5 / Math.max(c, 1.2), 1.3), 15, 2000), clamp: true, vmax: 7, imax: 0.025, vmin: 2, vop: 6 },
    HCT: { name: "74HCT (TTL inputs)", vih: () => 2.0, vil: () => 0.8, ron: (c) => clamp(45 * Math.pow(5 / Math.max(c, 1.2), 1.3), 15, 2000), clamp: true, vmax: 7, imax: 0.025, vmin: 4.5, vop: 5.5 },
    AHCT: { name: "74AHCT (TTL inputs)", vih: () => 2.0, vil: () => 0.8, ron: () => 25, clamp: true, vmax: 7, imax: 0.025, vmin: 4.5, vop: 5.5 },
    LVC: { name: "74LVC (5 V tolerant inputs)", vih: (c) => (c >= 2.7 ? 2.0 : 0.65 * c), vil: (c) => (c >= 2.7 ? 0.8 : 0.35 * c), ron: (c) => clamp(12 * Math.pow(3.3 / Math.max(c, 1.2), 1.3), 6, 500), clamp: false, tol: 5.5, vmax: 6.5, imax: 0.05, vmin: 1.65, vop: 3.6 },
    TTL: { name: "bipolar TTL-level inputs", vih: () => 2.3, vil: () => 1.5, ron: () => 50, clamp: false, tol: 7, vmax: 7, imax: 0.01, vmin: 4.5, vop: 7 },
    CMOS: { name: "CMOS 0.7 / 0.3 VDD", vih: (c) => 0.7 * c, vil: (c) => 0.3 * c, ron: () => 50, clamp: true, vmax: 6, imax: 0.02, vmin: 1.8, vop: 5.5 },
    CMOS33: { name: "3.3 V CMOS, not 5 V tolerant", vih: (c) => 0.7 * c, vil: (c) => 0.3 * c, ron: () => 40, clamp: true, vmax: 3.6, imax: 0.02, vmin: 1.8, vop: 3.6 },
    GD: { name: "gate driver input (TTL)", vih: () => 2.4, vil: () => 0.8, ron: () => 10, clamp: false, tol: 20, vmax: 20, imax: 2, vmin: 4.5, vop: 18 },
  };

  /* ================================================================ build helpers */
  const SIGNED = new Set(["g_cmH", "g_V0", "g_Sm"]);   // fields that may be zero or negative although the typical value is not
  P.ctx = function (sim, part, nodeOf, env, def) {
    const c = { sim, part, id: part.ref, p: part.props || {}, env, rt: { readout: [], draw: {} } };
    const priv = {}; c.n = (pin) => { const n = nodeOf(pin); if (n != null) return n; if (priv[pin] == null) { priv[pin] = sim.node(c.id + "." + pin + "(nc)"); sim.add(new C.Resistor(priv[pin], 0, 1e8, { id: c.id + "." + pin + ".nc" })); } return priv[pin]; };
    c.has = (pin) => nodeOf(pin) != null;
    c.add = (e) => { e.id = e.id || c.id; e.part = c.id; return sim.add(e); };
    c.v = (pin, x) => sim.v(typeof pin === "number" ? pin : c.n(pin), x);
    const numMemo = {}; c.num = (k, d) => { const v = c.p[k]; if (v == null || v === "") return d; const m = numMemo[k]; let x; if (m && m[0] === v) x = m[1]; else { x = parseSI(v); numMemo[k] = [v, x]; } return isFinite(x) ? x : d; };   // parse once per value (parts read their settings every step)
    /* g(k, v, label, unit): a constant of the model. A named part uses v; a generic part (c.gen) uses what the user typed for it.
       Call it only while building: the calls define the fields of the generic form (see P.genProps). gm does it for the fields of a table row */
    c.gen = !!(def && def.gen); c.rec = def && def.rec; c.g = (k, v, label, unit) => { if (c.built) throw new Error("c.g(" + k + ") after the build"); if (c.rec) { const q = c.rec.find((r) => r.k === "g_" + k); if (q) q.uses++; else c.rec.push({ k: "g_" + k, v, label, unit: unit || "", uses: 1 }); } if (!c.gen) return v; const x = c.num("g_" + k, NaN); return !isFinite(x) ? v : v > 0 && x <= 0 && !SIGNED.has("g_" + k) ? v * 1e-4 : x; };
    c.gm = (m, spec) => { if (!c.gen && !c.rec) return m; const o = Object.assign({}, m); for (const [k, q] of Object.entries(spec)) if (q && m[k] != null) o[k] = c.g(k, m[k], q[0], q[1]); return o; };
    c.dins = []; c.douts = [];
    /* logic thresholds of a generic part: one V_IH / V_IL pair per group of inputs that share them; "2.0" is volts, "70%" a share of the supply */
    c.genLogic = () => { if (!c.gen && !c.rec) return; const L = c.dins.slice(); if (!L.length && (c.rt.i2c || c.rt.spi || c.rt.fam)) L.push({ pin: "bus pins", fam: c.rt.fam || FAM.CMOS, bus: true }); const G = new Map(), t = (q) => { const a = q(5), b = q(3.3); return Math.abs(a / 5 - b / 3.3) < 1e-6 ? +(a / 5 * 100).toFixed(3) + "%" : String(+b.toFixed(4)); };
      for (const D of L) { if (D.schmitt) continue; const f = D.fam, key = t(f.vih) + "|" + t(f.vil); if (!G.has(key)) G.set(key, []); G.get(key).push(D); }
      let i = 0; for (const [key, Ds] of G) { const [ih, il] = key.split("|"), sfx = i ? i + 1 : "", who = G.size > 1 ? ` (${Ds.slice(0, 4).map((d) => d.pin).join(", ")}${Ds.length > 4 ? "…" : ""})` : ""; i++;
        if (c.rec) { c.rec.push({ k: "g_vih" + sfx, typ: ih, label: "V_IH input high" + who, unit: "V or % of supply", uses: 1, pct: true }, { k: "g_vil" + sfx, typ: il, label: "V_IL input low" + who, unit: "V or % of supply", uses: 1, pct: true }); }
        if (c.gen) { const get = (k, d) => { const x = P.parsePct(c.p[k]) || P.parsePct(d); return (v) => (x.pct ? x.v * v : x.v); }; const o = { vih: get("g_vih" + sfx, ih), vil: get("g_vil" + sfx, il), name: "your values" }; for (const D of Ds) { const f = Object.assign({}, D.fam, o); if (D.bus) c.rt.fam = f; else D.fam = f; } if (!Ds[0].bus && c.rt.fam && t(c.rt.fam.vih) + "|" + t(c.rt.fam.vil) === key) c.rt.fam = Object.assign({}, c.rt.fam, o); } } };
    /* live(k, fn): the value of setting k can change while the simulation runs; fn(value) updates the element
       (the solver re-stamps its matrix and takes a backward-Euler step, so stored charge and current carry over) */
    c.live = (k, fn) => { (c.rt.live || (c.rt.live = {}))[k] = (v) => { if (fn) fn(v); sim.dirty = true; }; };
    /* a logic element: fn(x, t) returns true when outputs changed */
    c.logic = (fn) => c.add({ logic: (s, x, t) => !!fn(x, t), id: c.id });
    c.event = (fn) => c.add({ nextEvent: (t) => fn(t), id: c.id });
    /* mechanical travel (relay armature, solenoid plunger): position 0..1 that moves at a steady rate in simulated time
       (tIn to pull in, tOut to fall back); an event lands a step on each arrival so contacts switch on time */
    c.travel = (tIn, tOut) => { let tgt = 0, p0 = 0, t0 = 0; const pos = (t) => (tgt ? Math.min(1, p0 + (t - t0) / tIn) : Math.max(0, p0 - (t - t0) / tOut));
      const T = { pos: (t = c.sim.t) => pos(t), set(on, t) { if (!!on === !!tgt) return; p0 = pos(t); t0 = t; tgt = on ? 1 : 0; }, get on() { return !!tgt; },
        arrive: () => t0 + (tgt ? (1 - p0) * tIn : p0 * tOut) }; c.event((t) => { const ta = T.arrive(); return ta > t + 1e-12 ? ta : Infinity; }); c.rt.pos = () => pos(c.sim.t); return T; };
    c.check = (fn) => c.add({ check: (s, x, dt) => fn(x, dt), id: c.id });
    c.accept = (fn) => c.add({ accept: (s, x, dt) => fn(x, dt), acceptDC: (s, x) => fn(x, 0), id: c.id });   // the DC operating point takes no time
    c.pre = (fn) => c.add({ pre: (s, t) => fn(t), id: c.id });
    c.warn = (k, txt, lvl) => sim.warn(c.id + ":" + k, `${c.id}: ${txt}`, lvl || "warn", c.id);
    /* supply pins: tracks whether the IC is powered and checks ratings */
    c.supply = (vccPin, gndPin, o0 = {}) => { const o = Object.assign({}, o0), K = vccPin + "_"; if (!o.board) { o.vmin = c.g(K + "min", o.vmin || 1.5, `${vccPin} minimum supply`, "V"); if (o.vop) o.vop = c.g(K + "op", o.vop, `${vccPin} recommended maximum`, "V"); o.vmax = c.g(K + "max", o.vmax || 7, `${vccPin} absolute maximum`, "V"); if (o.iq) o.iq = c.g(K + "iq", o.iq, `${vccPin} supply current`, "A"); }
      const vn = c.n(vccPin), gn = gndPin ? c.n(gndPin) : 0, S = { vn, gn, ok: false, vcc: 0 };
      if (o.iq) c.add(new C.Resistor(vn, gn, (o.vnom || 5) / o.iq, { id: c.id + ".iq" }));
      S.read = (x) => { S.vcc = sim.v(vn, x) - sim.v(gn, x); S.ok = S.vcc >= (o.vmin || 1.5); return S.ok; };
      c.check(() => { const v = sim.v(vn) - sim.v(gn); if (!c.has(vccPin)) c.warn("nc", `${vccPin} is not connected: the chip has no power`, "warn"); else if (v < (o.vmin || 1.5) && v > 0.3) c.warn("lowv", `supply ${v.toFixed(2)} V is below its ${o.vmin} V minimum: it may not work`, "warn");
        if (v > (o.vmax || 7)) c.warn("ov", `supply ${v.toFixed(2)} V is above its ${o.vmax} V absolute maximum: the chip would be destroyed`, "danger");
        else if (o.vop && v > o.vop + 0.05) c.warn("vop", `supply ${v.toFixed(2)} V is above the recommended ${o.vop} V`, "warn"); });
      return S; };
    /* digital input with the family thresholds, ESD clamps, optional pull resistor and Schmitt trigger */
    c.din = (pin, fam, S, o = {}) => { const F = typeof fam === "object" ? fam : (FAM[fam] || FAM.CMOS), n = c.n(pin), D = { n, pin, st: 0, fam: F, schmitt: !!o.schmitt }; c.dins.push(D);
      if (F.clamp && c.has(pin)) { c.add(new C.Diode(n, S.vn, { Is: 1e-15, n: 1 }, { id: c.id + "." + pin + ".esd+", noLink: true })); c.add(new C.Diode(S.gn, n, { Is: 1e-15, n: 1 }, { id: c.id + "." + pin + ".esd-", noLink: true })); }
      if (o.pull) c.add(new C.Resistor(n, o.pull > 0 ? S.vn : S.gn, Math.abs(o.pullR || 50e3), { id: c.id + "." + pin + ".pull" }));
      D.read = (x) => { const v = sim.v(n, x) - sim.v(S.gn, x), vcc = S.vcc || 5; if (!c.has(pin)) return o.nc != null ? o.nc : o.pull ? (D.st = o.pull > 0 ? 1 : 0) : (sim.t >= (D.nT || 0) ? (D.nT = sim.t + 0.01, D.st = Math.random() < 0.5 ? 1 : 0) : D.st);   // not wired: picks up slow hum (a new random level every 10 ms), not a new level at every solver step
        if (o.schmitt) { const hi = o.vtp ? o.vtp(vcc) : 0.56 * vcc, lo = o.vtn ? o.vtn(vcc) : 0.36 * vcc; if (v > hi) D.st = 1; else if (v < lo) D.st = 0; return D.st; }
        const ih = D.fam.vih(vcc), il = D.fam.vil(vcc); if (v >= ih) D.st = 1; else if (v <= il) D.st = 0; else D.mid = true; return D.st; };
      c.check(() => { if (!c.has(pin)) return; const v = sim.v(n) - sim.v(S.gn), vcc = S.vcc;
        // floating for more than 20 ms (a microcontroller pin is an input until the program sets it up)
        if (!sim.anchored(n) && !(o.quiet && o.quiet())) { if (D.flT == null) D.flT = sim.t; if (sim.t - D.flT > 0.02) c.warn("fl" + pin, `input ${pin} is floating (not connected to a driver or a pull resistor): it reads randomly`, "warn"); } else D.flT = null;
        if (sim.anchored(n) && !o.schmitt && !(o.quiet && o.quiet()) && vcc > 1 && v > D.fam.vil(vcc) + 0.02 && v < D.fam.vih(vcc) - 0.02) c.warn("mid" + pin, `input ${pin} at ${v.toFixed(2)} V is between VIL ${D.fam.vil(vcc).toFixed(2)} V and VIH ${D.fam.vih(vcc).toFixed(2)} V (${D.fam.name}): undefined logic level`, "warn");
        if (!F.clamp && D.fam.tol && v > D.fam.tol + 0.05) c.warn("ovi" + pin, `input ${pin} at ${v.toFixed(2)} V exceeds its ${D.fam.tol} V tolerance`, "danger");
        if (F.clamp && vcc > 1 && v > vcc + 0.5) c.warn("ovi" + pin, `input ${pin} at ${v.toFixed(2)} V is above VCC + 0.5 V: the ESD diode conducts into VCC (use a level shifter)`, "danger");
        if (F.clamp && v < -0.5) c.warn("uvi" + pin, `input ${pin} at ${v.toFixed(2)} V is below GND − 0.5 V`, "danger"); });
      return D; };
    /* digital output: switches to VCC and to GND (push-pull), open drain, or tri-state; set(1|0|"z") */
    c.dout = (pin, fam, S, o = {}) => { const F = typeof fam === "object" ? fam : (FAM[fam] || FAM.CMOS), n = c.n(pin); let R0 = o.ron || F.ron(5), RL = o.ronL, Im = o.imax || F.imax;
      if (c.gen || c.rec) { const sig = [R0, RL, Im].join("|"); let q = c.douts.find((e) => e.sig === sig); if (!q) c.douts.push((q = { sig, i: c.douts.length ? c.douts.length + 1 : "", pins: [] })); q.pins.push(pin); const w = c.douts.length > 1 || RL ? ` (${q.pins[0]}…)` : "", r00 = R0;
        R0 = c.g("ro" + q.i, R0, (o.od ? "Output resistance, low" : "Output resistance") + w, "Ω"); if (RL) RL = c.g("rl" + q.i, RL, "Output resistance, sinking" + w, "Ω"); Im = c.g("io" + q.i, Im, "Output current limit" + w, "A"); o.kR = R0 / r00; }
      const up = o.od ? null : c.add(new C.Switch(n, S.vn, { Ron: R0, Roff: 1e12, id: c.id + "." + pin + ".p" })), dn = c.add(new C.Switch(n, S.gn, { Ron: RL || R0, Roff: 1e12, id: c.id + "." + pin + ".n" }));
      const O = { n, pin, state: "z", up, dn, lastV: 5 };
      O.set = (v) => { if (!S.ok) v = "z"; let ch = false; if (up) ch = up.set(v === 1) || ch; ch = dn.set(v === 0) || ch; O.state = v; sim.drv[n] = O; return ch; };
      O.retune = () => { if (o.ron) return false; if (Math.abs(S.vcc - O.lastV) > 0.25 && S.vcc > 0.5) { O.lastV = S.vcc; const r = F.ron(S.vcc) * (o.kR || 1); if (up) up.Ron = r; dn.Ron = RL || r; sim.dirty = true; return true; } return false; };
      O.level = () => (O.state === 1 ? 1 : O.state === 0 ? 0 : null);
      O.cur = () => (up && up.on ? up.cur(sim) : 0) + (dn.on ? dn.cur(sim) : 0);
      c.check(() => { const i = Math.abs(O.cur()), lim = Im; if (i > lim) c.warn("oc" + pin, `output ${pin} sources/sinks ${(i * 1000).toFixed(0)} mA, above its ${(lim * 1000).toFixed(0)} mA rating (add a resistor or a driver)`, "danger"); });
      return O; };
    /* level of a net seen by a bus: the driving output if there is one, else the voltage threshold */
    c.levelOf = (n, vth = 1.4) => { const d = sim.drv[n]; if (d && d.state !== "z") return d.state; return sim.v(n) > vth ? 1 : 0; };
    /* predicted time when node n crosses a threshold (for comparators / Schmitt / 555): an event so the solver lands on it */
    c.cross = (n, thr) => { const h = { last: null, tl: 0, pred: Infinity };
      c.accept((x) => { const v = sim.v(n, x); if (h.last != null && sim.t > h.tl) { const sl = (v - h.last) / (sim.t - h.tl); const ths = typeof thr === "function" ? thr() : [thr]; let best = Infinity; for (const th of ths) { if (!isFinite(th)) continue; const dt = (th - v) / sl; if (dt > 0 && isFinite(dt)) best = Math.min(best, dt); } h.pred = sim.t + Math.max(best * 1.001, 2e-9); } h.last = v; h.tl = sim.t; });
      c.event(() => h.pred); return h; };
    return c;
  };

  /* ================================================================ SPICE-style models for discretes */
  const DIODES = {
    "1N4148": { Is: 2.52e-9, n: 1.752, Rs: 0.568, BV: 100, IBV: 1e-4, Imax: 0.3, Vr: 100, P: 0.5, note: "small-signal switching, 300 mA, 100 V, t_rr 4 ns" },
    "1N4007": { Is: 7.02767e-9, n: 1.80803, Rs: 0.0341512, BV: 1000, IBV: 5e-6, Imax: 1, Vr: 1000, P: 3, note: "1 A, 1000 V rectifier (slow: not for fast PWM flyback)" },
    "1N5819": { Is: 31.7e-6, n: 1.373, Rs: 0.051, BV: 40, IBV: 1e-3, Imax: 1, Vr: 40, P: 1.25, note: "1 A, 40 V Schottky, V_F ≈ 0.45 V" },
    "1N5822": { Is: 2e-4, n: 1.4, Rs: 0.02, BV: 40, IBV: 1e-3, Imax: 3, Vr: 40, P: 3, note: "3 A, 40 V Schottky" },
    "1N4728A": { Is: 1e-14, n: 1, Rs: 1, BV: 3.3, IBV: 0.076, nBV: 2.2, Imax: 0.276, Vr: 1e9, P: 1, note: "3.3 V zener at 76 mA test current, 1 W" },
    "1N4733A": { Is: 1e-14, n: 1, Rs: 1, BV: 5.1, IBV: 0.049, nBV: 2.5, Imax: 0.178, Vr: 1e9, P: 1, note: "5.1 V zener at 49 mA test current, 1 W" },
  };
  /* LEDs: Vf at 20 mA per colour (typical 5 mm parts); Is from Vf = n Vt ln(I/Is) with n = 2 and a 2 ohm series R */
  const LEDS = { red: [2.0, "#ff2a2a", 625], yellow: [2.05, "#ffd400", 590], green: [2.1, "#20d040", 570], "true green": [3.0, "#00ff70", 525], blue: [3.1, "#2a6bff", 470], white: [3.1, "#fff6e0", 0], infrared: [1.25, "#a04060", 940] };
  const ledIs = (vf) => 0.02 / Math.exp((vf - 0.04) / (2 * C.VT0));
  const BJTS = {
    "2N2222A": { type: "npn", Is: 14.34e-15, Bf: 255.9, Br: 6.092, Vaf: 74.03, Icmax: 0.6, Vceo: 40, thetaJA: 200 },
    "2N3904": { type: "npn", Is: 6.734e-15, Bf: 416.4, Br: 0.7371, Vaf: 74.03, Icmax: 0.2, Vceo: 40, thetaJA: 200 },
    "2N3906": { type: "pnp", Is: 1.41e-15, Bf: 180.7, Br: 4.977, Vaf: 18.7, Icmax: 0.2, Vceo: 40, thetaJA: 200 },
    "BC547B": { type: "npn", Is: 7.049e-15, Bf: 374, Br: 1, Vaf: 62.79, Icmax: 0.1, Vceo: 45, thetaJA: 250 },
    "BC557B": { type: "pnp", Is: 3.83e-15, Bf: 344, Br: 1, Vaf: 21.5, Icmax: 0.1, Vceo: 45, thetaJA: 250 },
    "TIP31C": { type: "npn", Is: 1e-12, Bf: 50, Br: 2, Vaf: 100, Icmax: 3, Vceo: 100, thetaJA: 62.5, tauTh: 20 },
    "TIP32C": { type: "pnp", Is: 1e-12, Bf: 50, Br: 2, Vaf: 100, Icmax: 3, Vceo: 100, thetaJA: 62.5, tauTh: 20 },
  };
  /* MOSFETs: K fitted so that R_DS(on) = 1/(K (Vgs - Vth)) matches the datasheet at the quoted gate voltage */
  const kOf = (rds, vgs, vth) => 1 / (rds * Math.max(vgs - vth, 0.3));
  const MOSFETS = {
    "2N7000": { type: "n", Vth: 2.1, K: kOf(1.8, 4.5, 2.1), lambda: 0.02, Ciss: 20e-12, Crss: 5e-12, Idmax: 0.2, Vdsmax: 60, Vgsmax: 20, thetaJA: 312, note: "R_DS(on) 1.8 Ω at 4.5 V; V_GS(th) 0.8–3 V" },
    "BSS138": { type: "n", Vth: 1.3, K: kOf(1.4, 10, 1.3) * 0.55, lambda: 0.02, Ciss: 27e-12, Crss: 6e-12, Idmax: 0.22, Vdsmax: 50, Vgsmax: 20, thetaJA: 350, note: "logic level; the classic bidirectional I2C level shifter" },
    "AO3400A": { type: "n", Vth: 1.05, K: kOf(0.028, 4.5, 1.05), lambda: 0.01, Ciss: 630e-12, Crss: 50e-12, Idmax: 5.7, Vdsmax: 30, Vgsmax: 12, thetaJA: 125, note: "28 mΩ at 4.5 V, 33 mΩ at 2.5 V: fully on from 3.3 V logic" },
    "IRLZ44N": { type: "n", Vth: 1.5, K: kOf(0.022, 5, 1.5), lambda: 0.002, Ciss: 1700e-12, Crss: 140e-12, Idmax: 47, Vdsmax: 55, Vgsmax: 16, thetaJA: 62, tauTh: 30, note: "logic level, 22 mΩ at 5 V; TO-220 without heat sink 62 °C/W" },
    "IRF540N": { type: "n", Vth: 3.0, K: kOf(0.044, 10, 3.0), lambda: 0.002, Ciss: 1960e-12, Crss: 250e-12, Idmax: 33, Vdsmax: 100, Vgsmax: 20, thetaJA: 62, tauTh: 30, note: "NOT logic level: 44 mΩ at 10 V, barely conducts at 3.3 V" },
    "IRF9540N": { type: "p", Vth: 3.0, K: kOf(0.117, 10, 3.0), lambda: 0.002, Ciss: 1300e-12, Crss: 170e-12, Idmax: 23, Vdsmax: 100, Vgsmax: 20, thetaJA: 62, tauTh: 30, note: "P-channel, 117 mΩ at −10 V" },
    "AO3401A": { type: "p", Vth: 0.9, K: kOf(0.044, 4.5, 0.9), lambda: 0.01, Ciss: 645e-12, Crss: 60e-12, Idmax: 4, Vdsmax: 30, Vgsmax: 12, thetaJA: 125, note: "P-channel logic level, 44 mΩ at −4.5 V (high-side switch)" },
  };
  P.DIODES = DIODES; P.LEDS = LEDS; P.BJTS = BJTS; P.MOSFETS = MOSFETS;

  /* ================================================================ passives and sources */
  def({ id: "R", name: "Resistor", cat: "Passive", sym: "R", pins: "1,2", fid: "V", props: [{ k: "R", label: "Resistance", unit: "Ω", def: "1k", range: [1, 10e6] }, { k: "P", label: "Power rating", unit: "W", def: "0.25", range: [0.0625, 50] }], desc: "Ohm's law, V = I·R. Warns above its power rating.",
    build(c) { const r = c.add(new C.Resistor(c.n("1"), c.n("2"), c.num("R", 1000), { P: c.num("P", 0.25), id: c.id })); c.live("R", (v) => (r.R = Math.max(v, 1e-6))); c.live("P", (v) => (r.Pmax = v)); c.rt.readout = () => { const i = r.cur(c.sim); return [`I = ${fmtSI(i, "A")}`, `P = ${fmtSI(i * i * r.R, "W")}`]; }; c.rt.cur = () => r.cur(c.sim); } });
  def({ id: "POT", name: "Potentiometer", cat: "Passive", sym: "POT", pins: "1,W,3", fid: "V", props: [{ k: "R", label: "Total", unit: "Ω", def: "10k", range: [100, 1e6] }, { k: "pos", label: "Wiper position", unit: "%", def: 50, env: true, min: 0, max: 100 }], desc: "A three-terminal resistor; the wiper divides it. Drag the slider while running.",
    build(c) { const R = c.num("R", 1e4), a = c.add(new C.Resistor(c.n("1"), c.n("W"), 1)), b = c.add(new C.Resistor(c.n("W"), c.n("3"), 1)); let Rt = R; const set = () => { const f = clamp(+c.p.pos / 100, 0.001, 0.999); a.R = Rt * f; b.R = Rt * (1 - f); c.sim.dirty = true; }; set(); c.rt.env = set; c.rt.readout = () => [`wiper ${c.v("W").toFixed(2)} V`]; c.live("R", (v) => { Rt = Math.max(v, 1e-3); set(); }); } });
  def({ id: "C", name: "Capacitor", cat: "Passive", sym: "C", pins: "1,2", fid: "V", props: [{ k: "C", label: "Capacitance", unit: "F", def: "100n", range: [1e-12, 1e-3] }, { k: "V", label: "Voltage rating", unit: "V", def: "50" }], desc: "i = C dv/dt (trapezoidal companion model).",
    build(c) { const cp = c.add(new C.Capacitor(c.n("1"), c.n("2"), c.num("C", 1e-7), { Vmax: c.num("V", 50), id: c.id })); c.live("C", (v) => (cp.C = v)); c.live("V", (v) => (cp.Vmax = v)); c.rt.readout = () => [`V = ${fmtSI(cp.vn, "V")}`]; } });
  def({ id: "CE", name: "Electrolytic capacitor", cat: "Passive", sym: "CE", pins: "+,-", fid: "V", props: [{ k: "C", label: "Capacitance", unit: "F", def: "100u", range: [1e-7, 0.1] }, { k: "V", label: "Voltage rating", unit: "V", def: "16" }, { k: "esr", label: "ESR", unit: "Ω", def: "0.1", range: [0.001, 10] }], desc: "Polarised: warns when reverse biased or over its voltage.",
    build(c) { const mid = c.sim.node(c.id + ".esr"), er = c.add(new C.Resistor(c.n("+"), mid, c.num("esr", 0.1))); const cp = c.add(new C.Capacitor(mid, c.n("-"), c.num("C", 1e-4), { Vmax: c.num("V", 16), polar: true, id: c.id }));
      c.live("C", (v) => (cp.C = v)); c.live("V", (v) => (cp.Vmax = v)); c.live("esr", (v) => (er.R = Math.max(v, 1e-6))); c.rt.readout = () => [`V = ${fmtSI(cp.vn, "V")}`]; } });
  def({ id: "L", name: "Inductor", cat: "Passive", sym: "L", pins: "1,2", fid: "V", props: [{ k: "L", label: "Inductance", unit: "H", def: "10m", range: [1e-7, 10] }, { k: "R", label: "Winding resistance", unit: "Ω", def: "0.1", range: [0.001, 100] }], desc: "v = L di/dt. Interrupting its current makes a voltage spike: use a flyback diode.",
    build(c) { const l = c.add(new C.Inductor(c.n("1"), c.n("2"), c.num("L", 0.01), { R: c.num("R", 0.1), id: c.id })); c.live("L", (v) => (l.L = v)); c.live("R", (v) => (l.R = v)); c.rt.readout = () => [`I = ${fmtSI(l.cur(c.sim), "A")}`]; } });
  def({ id: "GND", name: "Ground", cat: "Sources", sym: "GND", pins: "G", fid: "V", desc: "0 V reference. Every circuit needs one.", build() {} });
  def({ id: "BAT", name: "Battery", cat: "Sources", sym: "BAT", pins: "+,-", fid: "V", props: [{ k: "V", label: "Voltage", unit: "V", def: "9" }, { k: "R", label: "Internal resistance", unit: "Ω", def: "1.5" }, { k: "Imax", label: "Max current", unit: "A", def: "1" }], desc: "EMF behind its internal resistance (9 V PP3 ≈ 1.5 Ω, AA ≈ 0.15 Ω, Li-ion 18650 ≈ 0.05 Ω).",
    build(c) { const v = c.add(new C.VSource(c.n("+"), c.n("-"), c.num("V", 9), { R: c.num("R", 1.5), Imax: c.num("Imax", 1), id: c.id })); c.rt.readout = () => [`I = ${fmtSI(v.out(c.sim), "A")}`]; c.rt.src = v;
      c.live("V", (x) => (v.V = x)); c.live("R", (x) => (v.R = x)); c.live("Imax", (x) => (v.Imax = x)); } });
  def({ id: "PSU", name: "Bench supply (CV/CC)", cat: "Sources", sym: "PSU", pins: "+,-", fid: "V", props: [{ k: "V", label: "Voltage", unit: "V", def: "5", env: true, min: 0, max: 60 }, { k: "I", label: "Current limit", unit: "A", def: "1" }, { k: "sink", label: "Can absorb current (sink)", def: "yes", opts: ["yes", "no"] }], desc: "Constant voltage until the current limit, then constant current (protects your circuit). Most bench supplies and power adapters cannot absorb current: set 'Can absorb current' to no and energy pushed back (a motor braking) charges the capacitors and raises the voltage.",
    build(c) { const v = c.add(new C.VSource(c.n("+"), c.n("-"), () => c.num("V", 5), { R: 0.001, Ilim: c.num("I", 1), id: c.id, sink: c.p.sink === "no" ? 0 : undefined })); c.rt.readout = () => [`${v.cc ? "CC" : "CV"} · ${fmtSI(v.out(c.sim), "A")}`]; c.rt.src = v; c.rt.env = () => { c.sim.dirty = true; }; c.live("V"); c.live("I", (x) => (v.Ilim = x)); } });
  def({ id: "USB5", name: "USB 5 V supply", cat: "Sources", sym: "PSU", pins: "VBUS,GND", fid: "V", props: [{ k: "I", label: "Port limit", unit: "A", def: "0.5" }], desc: "A USB 2.0 port: 5 V, 0.5 A (polyfuse). Laptops cut the port above the limit.",
    build(c) { const v = c.add(new C.VSource(c.n("VBUS"), c.n("GND"), c.g("V", 5, "Output voltage", "V"), { R: c.g("R", 0.15, "Output resistance", "Ω"), Ilim: c.num("I", 0.5), id: c.id })); c.rt.readout = () => [fmtSI(v.out(c.sim), "A")]; c.rt.src = v; c.live("I", (x) => (v.Ilim = x)); } });
  def({ id: "LIPO", name: "Li-ion cell (18650)", cat: "Sources", sym: "BAT", pins: "+,-", fid: "D", props: [{ k: "mAh", label: "Capacity", unit: "mAh", def: "2500" }, { k: "soc", label: "Charge", unit: "%", def: "60", env: true, min: 0, max: 100 }, { k: "R", label: "Internal resistance", unit: "Ω", def: "0.05" }], desc: "Open-circuit voltage from state of charge (3.0 V empty → 4.2 V full), internal resistance, charge counting.",
    build(c) { const ocv = (s) => 3.0 + 1.2 * s - 0.35 * Math.exp(-12 * s) + 0.12 * Math.sin(Math.PI * s) * 0.5; let soc = c.num("soc", 60) / 100; const Q = c.num("mAh", 2500) * 3.6;
      const v = c.add(new C.VSource(c.n("+"), c.n("-"), () => ocv(soc), { R: c.num("R", 0.05), Imax: 10, id: c.id })); c.live("R", (x) => (v.R = x));
      c.accept((x, dt) => { soc = clamp(soc - v.out(c.sim) * dt / Q, 0, 1); c.p.soc = +(soc * 100).toFixed(2); });
      c.check(() => { if (soc <= 0.001) c.warn("empty", "cell empty (below 3.0 V): the protection circuit would cut it off", "warn"); if (c.v("+") - c.v("-") > 4.25 && v.out(c.sim) < -0.05) c.warn("full", "charging above 4.25 V: lithium plating and fire risk (use a CC/CV charger such as the TP4056)", "danger"); });
      c.rt.env = () => { soc = c.num("soc", 60) / 100; }; c.rt.readout = () => [`${(soc * 100).toFixed(1)} % · ${ocv(soc).toFixed(3)} V OCV · ${fmtSI(v.out(c.sim), "A")}`]; } });
  def({ id: "VSIG", name: "Signal generator", cat: "Sources", sym: "SIG", pins: "OUT,GND", fid: "V", props: [{ k: "wave", label: "Wave", def: "square", opts: ["sine", "square", "triangle", "dc"] }, { k: "f", label: "Frequency", unit: "Hz", def: "1k", range: [0.1, 1e6] }, { k: "amp", label: "Amplitude (peak)", unit: "V", def: "1.65" }, { k: "off", label: "Offset", unit: "V", def: "1.65" }, { k: "duty", label: "Duty", unit: "%", def: "50" }], desc: "Function generator with 50 Ω output.",
    build(c) { const f = () => c.num("f", 1000), wave = () => c.p.wave || "square";
      const V = (t) => { const a = c.num("amp", 1), o = c.num("off", 0), ph = (t * f()) % 1, w = wave(); if (w === "sine") return o + a * Math.sin(2 * Math.PI * ph); if (w === "square") return o + (ph < c.num("duty", 50) / 100 ? a : -a); if (w === "triangle") return o + a * (ph < 0.5 ? 4 * ph - 1 : 3 - 4 * ph); return o; };
      c.add(new C.VSource(c.n("OUT"), c.n("GND"), V, { R: c.g("Ro", 50, "Output resistance", "Ω"), id: c.id })); for (const k of ["wave", "f", "amp", "off", "duty"]) c.live(k);   // read on every step
      c.rt.readout = () => [`${c.v("OUT").toFixed(2)} V now · ${wave()}${wave() === "dc" ? "" : " " + fmtSI(f(), "Hz")}`];
      c.event((t) => { const w = wave(); if (w === "dc") return Infinity; const T = 1 / f(), k = Math.floor(t / T + 1e-9), d = c.num("duty", 50) / 100; if (w === "square") { const e1 = (k + d) * T; return e1 > t + 1e-12 ? e1 : (k + 1) * T; } return t + T / 40; }); } });
  def({ id: "SW", name: "Switch (toggle)", cat: "Input", sym: "SW", pins: "1,2", fid: "V", props: [{ k: "on", label: "Closed", def: false, env: true, bool: true }], desc: "Tap it while running. 50 mΩ contact.",
    build(c) { const s = c.add(new C.Switch(c.n("1"), c.n("2"), { Ron: c.g("Rk", 0.05, "Contact resistance", "Ω"), on: !!c.p.on })); c.rt.env = () => s.set(!!c.p.on); c.rt.tap = () => { c.p.on = !c.p.on; s.set(!!c.p.on); }; c.rt.closed = () => s.on; c.rt.readout = () => [s.on ? `closed · ${fmtSI(s.cur(c.sim), "A")}` : "open"]; } });
  def({ id: "BTN", name: "Push button", cat: "Input", sym: "BTN", pins: "1,2", fid: "V", props: [{ k: "bounce", label: "Contact bounce", unit: "ms", def: "2" }, { k: "held", label: "Held down", def: false, env: true, bool: true }], desc: "Momentary: closed while pressed (tap and hold it, or tick 'Held down' to keep it pressed). Real contacts bounce for a few milliseconds: debounce in code or with RC.",
    build(c) { const s = c.add(new C.Switch(c.n("1"), c.n("2"), { Ron: c.g("Rk", 0.05, "Contact resistance", "Ω"), on: false })); let want = false, until = 0, seed = 1;
      const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
      c.event((t) => (t < until ? t + 1e-4 * (0.5 + rnd()) : Infinity));
      c.logic((x, t) => { if (t < until) return s.set(rnd() < 0.5 ? want : !want); return s.set(want); });
      c.rt.closed = () => want; c.rt.readout = () => [want ? `pressed · ${fmtSI(s.cur(c.sim), "A")}` : "released"];
      c.rt.press = (on) => { want = on; until = c.sim.t + c.num("bounce", 2) / 1000; c.sim.dirty = true; }; c.rt.isBtn = true;
      const held = () => c.p.held === true || c.p.held === "true"; if (held()) { want = true; s.set(true); } c.rt.env = () => c.rt.press(held()); } });
  def({ id: "SPDT", name: "Switch (SPDT)", cat: "Input", sym: "SPDT", pins: "C,A,B", fid: "V", props: [{ k: "pos", label: "To B", def: false, env: true, bool: true }], desc: "Common C to A or to B.",
    build(c) { const Rk = c.g("Rk", 0.01, "Contact resistance", "Ω"), a = c.add(new C.Switch(c.n("C"), c.n("A"), { Ron: Rk, on: !c.p.pos })), b = c.add(new C.Switch(c.n("C"), c.n("B"), { Ron: Rk, on: !!c.p.pos })); c.rt.env = () => { a.set(!c.p.pos); b.set(!!c.p.pos); }; c.rt.tap = () => { c.p.pos = !c.p.pos; c.rt.env(); }; c.rt.readout = () => [`C joined to ${c.p.pos ? "B" : "A"}`]; } });

  /* ---------------- diodes, LEDs, transistors */
  /* a diode from datasheet numbers: I_S follows from one point (V_F at I_F) of V_F = n V_T ln(I_F / I_S) + I_F R_S */
  const genDiode = (c, m) => { const zen = m.BV < 10, If = c.g("If", zen ? 0.2 : m.Imax, "Test current I_F for V_F", "A"), n = c.g("n", m.n, "Ideality factor n (1 to 2)"), Rs = c.g("Rs", m.Rs, "Series resistance", "Ω"), i0 = zen ? 0.2 : m.Imax, Vf = c.g("Vf", m.n * C.VT0 * Math.log(i0 / m.Is) + i0 * m.Rs, "Forward voltage V_F at I_F", "V");
    const o = Object.assign({}, m, { n, Rs, Is: If / Math.exp(clamp((Vf - If * Rs) / (n * C.VT0), 1, 80)) }); if (zen) { o.BV = c.g("BV", m.BV, "Zener voltage V_Z", "V"); o.IBV = c.g("IBV", m.IBV, "Zener test current I_ZT", "A"); o.Imax = c.g("Imax", m.Imax, "Max current", "A"); } else { o.BV = o.Vr = c.g("BV", m.BV, "Reverse voltage V_R", "V"); o.IBV = m.IBV; o.Imax = c.g("Imax", m.Imax, "Max average current", "A"); }
    o.P = c.g("P", m.P, "Power rating", "W"); return o; };
  P.genDiode = genDiode;
  for (const [k, m0] of Object.entries(DIODES)) { const m = m0; def({ id: k, name: k + (m.BV < 10 ? " zener" : m.n < 1.5 && m.Is > 1e-6 ? " Schottky" : " diode"), cat: "Semiconductors", sym: m.BV < 10 ? "ZD" : "D", pins: "A,K", fid: "V", ds: m.ds, desc: m.note,
    build(c) { const m = c.gen || c.rec ? genDiode(c, m0) : m0, d = c.add(new C.Diode(c.n("A"), c.n("K"), m, { id: c.id, Imax: m.Imax, Vr: m.Vr, P: m.P })); c.rt.readout = () => [`I = ${fmtSI(d.cur(c.sim), "A")}`, `V = ${(c.v("A") - c.v("K")).toFixed(3)} V`]; } }); }
  def({ id: "LED", name: "LED", cat: "Output", sym: "LED", pins: "A,K", fid: "V", props: [{ k: "color", label: "Colour", def: "red", opts: Object.keys(LEDS) }, { k: "Imax", label: "Max current", unit: "A", def: "0.03" }],
    desc: "Typical 5 mm LED: V_F ≈ 2.0 V red, 2.1 V green, 3.1 V blue/white at 20 mA; 20 mA continuous, 30 mA absolute maximum. Always use a series resistor: R = (V − V_F)/I.",
    build(c) { const L = LEDS[c.p.color] || LEDS.red, d = c.add(new C.Diode(c.n("A"), c.n("K"), { Is: ledIs(c.g("Vf", L[0], "Forward voltage V_F at 20 mA", "V")), n: 2, Rs: 2, BV: c.g("Vr", 5, "Reverse voltage V_R", "V"), IBV: 1e-5 }, { id: c.id, Imax: c.num("Imax", 0.03) })); let burnt = false;
      c.check(() => { const i = d.cur(c.sim); if (i > 2 * c.num("Imax", 0.03) && !burnt) { burnt = true; c.warn("burn", `burned out at ${(i * 1000).toFixed(0)} mA (no current-limiting resistor?)`, "danger"); d.m.Is = 1e-40; c.sim.dirty = true; }
        if (c.v("K") - c.v("A") > 5) c.warn("rev", "reverse voltage above 5 V", "danger"); });
      c.rt.draw = { color: L[1] }; c.rt.current = () => d.cur(c.sim); c.rt.bright = () => (burnt ? -1 : clamp(d.cur(c.sim) / 0.02, 0, 1.5)); c.rt.readout = () => [burnt ? "burned out" : `I = ${fmtSI(d.cur(c.sim), "A")}`, `V_F = ${(c.v("A") - c.v("K")).toFixed(2)} V`]; } });
  const genBjt = (c, m) => { const o = c.gm(m, { Bf: ["Current gain h_FE", ""], Vaf: ["Early voltage V_A", "V"], Icmax: ["Max collector current I_C", "A"], Vceo: ["Max V_CEO", "V"], thetaJA: ["Thermal resistance θ_JA", "°C/W"] }); const ic = c.g("Ic", 0.01, "Test current I_C for V_BE", "A"), vbe = c.g("Vbe", C.VT0 * Math.log(0.01 / m.Is), "V_BE at that current", "V"); o.Is = ic / Math.exp(clamp(vbe / C.VT0, 1, 60)); return o; };
  for (const [k, m0] of Object.entries(BJTS)) { const m = m0; def({ id: k, name: `${k} ${m.type.toUpperCase()} transistor`, cat: "Semiconductors", sym: m.type === "pnp" ? "PNP" : "NPN", pins: "C,B,E", fid: "V", ds: m.ds, desc: `Ebers–Moll model with Early effect (β_F ${m.Bf}, V_A ${m.Vaf} V); I_C max ${m.Icmax} A, V_CEO ${m.Vceo} V, θ_JA ${m.thetaJA} °C/W.`,
    build(c) { const m = c.gen || c.rec ? genBjt(c, m0) : m0, q = c.add(new C.BJT(c.n("C"), c.n("B"), c.n("E"), m, Object.assign({ id: c.id }, m))); c.rt.readout = () => { const r = q.currents(c.sim); return [`I_C = ${fmtSI(r.ic, "A")}`, `I_B = ${fmtSI(r.ib, "A")}`, `V_CE = ${r.vce.toFixed(2)} V`].concat(q.Tj != null ? [`T_J ≈ ${q.Tj.toFixed(0)} °C`] : []); }; } }); }
  def({ id: "TIP120", name: "TIP120 Darlington NPN", cat: "Semiconductors", sym: "NPN", pins: "B,C,E", fid: "D", desc: "Two transistors (h_FE ≈ 1000, V_BE(on) ≈ 2.5 V max at 3 A, V_CE(sat) ≈ 2 V): a lossy but easy motor switch. Internal 8 kΩ and 120 Ω base resistors; flyback diode C–E.",
    build(c) { const mid = c.sim.node(c.id + ".e1"); const q1 = c.add(new C.BJT(c.n("C"), c.n("B"), mid, { Is: 1e-13, Bf: c.g("hfe", 3000, "Current gain h_FE (both transistors)") / 30, Vaf: 100 }, { id: c.id + ".Q1" })), q2 = c.add(new C.BJT(c.n("C"), mid, c.n("E"), { Is: 1e-12, Bf: 30, Vaf: 100 }, { id: c.id, Icmax: c.g("Icmax", 5, "Max collector current I_C", "A"), Vceo: c.g("Vceo", 60, "Max V_CEO", "V"), thetaJA: c.g("thetaJA", 62.5, "Thermal resistance θ_JA", "°C/W"), tauTh: 20 }));
      c.add(new C.Resistor(c.n("B"), mid, c.g("R1", 8000, "Base resistor R1", "Ω"))); c.add(new C.Resistor(mid, c.n("E"), c.g("R2", 120, "Base resistor R2", "Ω"))); c.add(new C.Diode(c.n("E"), c.n("C"), DIODES["1N4007"])); c.rt.readout = () => { const r = q2.currents(c.sim), r1 = q1.currents(c.sim); return [`I_C = ${fmtSI(r.ic + r1.ic, "A")}`, `V_CE = ${r.vce.toFixed(2)} V`, q2.Tj != null ? `T_J ≈ ${q2.Tj.toFixed(0)} °C` : ""]; }; } });
  const genMos = (c, m) => { const o = c.gm(m, { Vth: ["Threshold V_GS(th)", "V"], Ciss: ["Input capacitance C_iss", "F"], Crss: ["Reverse transfer capacitance C_rss", "F"], Idmax: ["Max drain current I_D", "A"], Vdsmax: ["Max V_DS", "V"], Vgsmax: ["Max V_GS", "V"], thetaJA: ["Thermal resistance θ_JA", "°C/W"] });
    const vg0 = m.Vth > 2.5 ? 10 : 4.5, vg = c.g("Vgs", vg0, "Gate voltage V_GS for R_DS(on)", "V"), r = c.g("Rds", 1 / (m.K * (vg0 - m.Vth)), "On-resistance R_DS(on) at that V_GS", "Ω"); o.K = 1 / (r * Math.max(vg - o.Vth, 0.3)); o.Ciss = Math.max(o.Ciss, o.Crss * 1.01); return o; };
  for (const [k, m0] of Object.entries(MOSFETS)) { const m = m0; def({ id: k, name: `${k} ${m.type === "n" ? "N" : "P"}-channel MOSFET`, cat: "Semiconductors", sym: m.type === "n" ? "NMOS" : "PMOS", pins: "G,D,S", fid: "V", ds: m.ds, desc: `${m.note}. V_DS max ${m.Vdsmax} V, I_D ${m.Idmax} A, V_GS max ±${m.Vgsmax} V, C_iss ${fmtSI(m.Ciss, "F")}. Body diode included.`,
    build(c) { const m = c.gen || c.rec ? genMos(c, m0) : m0, d = c.n("D"), g = c.n("G"), s = c.n("S"), q = c.add(new C.MOSFET(d, g, s, m, Object.assign({ id: c.id }, m)));
      c.add(new C.Capacitor(g, s, m.Ciss - m.Crss, { id: c.id + ".cgs" })); c.add(new C.Capacitor(g, d, m.Crss, { id: c.id + ".cgd" }));
      if (m.type === "n") c.add(new C.Diode(s, d, { Is: 1e-12, n: 1.2, Rs: 0.01 }, { id: c.id + ".body" })); else c.add(new C.Diode(d, s, { Is: 1e-12, n: 1.2, Rs: 0.01 }, { id: c.id + ".body" }));
      c.add(new C.Resistor(g, s, 1e9));
      c.rt.readout = () => { const i = q.current(c.sim); return [`I_D = ${fmtSI(i, "A")}`, `V_GS = ${(c.v("G") - c.v("S")).toFixed(2)} V`, `V_DS = ${(c.v("D") - c.v("S")).toFixed(3)} V`].concat(q.Tj != null ? [`P = ${fmtSI(q.P || 0, "W")} · T_J ≈ ${q.Tj.toFixed(0)} °C`] : []); }; } }); }

  /* ---------------- actuators: DC motor, servo, stepper, BLDC, buzzer, relay */
  const MOTORS = { "130 hobby motor (3–6 V)": { R: 2.5, L: 0.5e-3, Ke: 0.0042, Kt: 0.0042, J: 6e-7, b: 2e-7, tc: 0.0008, G: 1, Imax: 2, Vmax: 6 },
    "N20 gear motor 6 V 100:1": { R: 15, L: 1.5e-3, Ke: 0.0042, Kt: 0.0042, J: 5e-8, b: 1e-8, tc: 0.00015, G: 100, Imax: 0.6, Vmax: 6 },
    "TT gear motor 3–6 V 48:1": { R: 6, L: 1e-3, Ke: 0.0046, Kt: 0.0046, J: 8e-7, b: 5e-7, tc: 0.0005, G: 48, Imax: 1.5, Vmax: 6 },
    "775 motor 12 V": { R: 0.35, L: 0.2e-3, Ke: 0.0095, Kt: 0.0095, J: 3e-5, b: 5e-6, tc: 0.01, G: 1, Imax: 30, Vmax: 12 },
    "Pololu 37D 12 V 30:1 (encoder)": { R: 2.2, L: 1.6e-3, Ke: 0.0115, Kt: 0.0115, J: 4e-6, b: 1e-6, tc: 0.0016, G: 30, Imax: 5.5, Vmax: 12 } };
  P.MOTORS = MOTORS; P.MOTOR_SPEC = { R: ["Winding resistance", "Ω"], L: ["Winding inductance", "H"], Ke: ["Back-EMF constant K_e (motor shaft)", "V·s/rad"], Kt: ["Torque constant K_t (motor shaft)", "N·m/A"], J: ["Rotor inertia", "kg·m²"], b: ["Viscous friction", "N·m·s/rad"], tc: ["Friction torque", "N·m"], G: ["Gear ratio (1 = none)", ""], Imax: ["Max current", "A"], Vmax: ["Rated voltage", "V"] };
  def({ id: "MOTOR", name: "DC motor", cat: "Actuators", sym: "M", pins: "+,-", fid: "V", props: [{ k: "model", label: "Motor", def: "130 hobby motor (3–6 V)", opts: Object.keys(MOTORS) }, { k: "load", label: "Load torque at the output", unit: "N·m", def: "0", env: true, min: 0, max: 0.5, step: 0.001 }, { k: "Jl", label: "Load inertia at the output", unit: "kg·m²", def: "0" }],
    desc: "Brushed DC motor: V = R i + L di/dt + K_e ω, J dω/dt = K_t i − b ω − (τ_c + τ_load) sgn ω (gearbox G: load torque and inertia reflected by 1/G and 1/G²). The load torque opposes the rotation, like friction or a driven machine. Stall current = V/R; stall torque K_t V/R.",
    build(c) { const p = c.gm(Object.assign({}, MOTORS[c.p.model] || MOTORS[Object.keys(MOTORS)[0]]), P.MOTOR_SPEC); const m = c.add(new C.DCMotor(c.n("+"), c.n("-"), p, { id: c.id }));
      const env = () => { m.tauLoad = c.num("load", 0) / p.G; m.Jext = c.num("Jl", 0) / (p.G * p.G); }; env(); c.rt.env = env; c.rt.motor = m;
      c.rt.readout = () => [`${m.rpm.toFixed(0)} rpm at the output`, `I = ${fmtSI(m.i, "A")}`, `τ = ${fmtSI(p.Kt * m.i * p.G, "N·m")}`]; c.rt.angle = () => m.shaft; c.rt.speed = () => m.shaftW; } });
  const SERVOS = { SG90: { Vmin: 4.0, Vmax: 6.0, spd: 0.1 / 60, stall: 0.176, Istall: 0.65, Iidle: 0.006, Imove: 0.22, pw: [500, 2400], range: 180 }, MG996R: { Vmin: 4.8, Vmax: 7.2, spd: 0.17 / 60, stall: 0.92, Istall: 2.5, Iidle: 0.01, Imove: 0.6, pw: [500, 2500], range: 180 }, "DS3218 (20 kg)": { Vmin: 4.8, Vmax: 6.8, spd: 0.16 / 60, stall: 1.96, Istall: 3, Iidle: 0.005, Imove: 0.8, pw: [500, 2500], range: 270 } };
  def({ id: "SERVO", name: "Hobby servo", cat: "Actuators", sym: "SERVO", pins: "GND,V+,SIG", fid: "D", props: [{ k: "model", label: "Servo", def: "SG90", opts: Object.keys(SERVOS) }, { k: "load", label: "Load torque", unit: "N·m", def: "0", env: true, min: 0, max: 2, step: 0.01 }],
    desc: "50 Hz pulses: 0.5–2.4 ms (SG90) sets the angle. Internal position loop with the rated speed (SG90 0.1 s/60° at 4.8 V) and stall torque (1.8 kg·cm). Draws up to its stall current from V+: power servos from their own 5 V supply, not the 3.3 V pin.",
    build(c) { const S = c.gm(SERVOS[c.p.model] || SERVOS.SG90, { Vmin: ["Minimum supply", "V"], Vmax: ["Maximum supply", "V"], stall: ["Stall torque at 4.8 V", "N·m"], Istall: ["Stall current", "A"], Iidle: ["Idle current", "A"], Imove: ["Running current", "A"], range: ["Travel", "°"] }); if (c.gen || c.rec) { S.spd = c.g("t60", S.spd * 60, "Time for 60° at 4.8 V", "s") / 60; S.pw = [c.g("pw0", S.pw[0], "Pulse width at 0°", "µs"), c.g("pw1", S.pw[1], "Pulse width at full travel", "µs")]; } const sig = c.n("SIG"), vp = c.n("V+"), gn = c.n("GND"); let ang = S.range / 2, tgt = ang, tr = null, pw = 0, lastEdge = -1, vth = 1.3, cur = S.Iidle;
      c.add(new C.Resistor(sig, gn, 50e3)); const load = c.add(new C.ISource(vp, gn, () => cur));
      c.logic((x, t) => { const v = c.sim.v(sig, x) - c.sim.v(gn, x), hi = v > vth; if (hi && tr == null) tr = t; else if (!hi && tr != null) { pw = (t - tr) * 1e6; tr = null; lastEdge = t; if (pw > 300 && pw < 3000) tgt = clamp((pw - S.pw[0]) / (S.pw[1] - S.pw[0]), 0, 1) * S.range; } return false; });
      c.accept((x, dt) => { const vs = c.sim.v(vp, x) - c.sim.v(gn, x), ok = vs > S.Vmin * 0.8, active = c.sim.t - lastEdge < 0.05; const tq = c.num("load", 0), sp = (60 / S.spd) * clamp(vs / 4.8, 0, 1.4) * clamp(1 - tq / (S.stall * clamp(vs / 4.8, 0, 1.4) + 1e-9), 0, 1);
        if (ok && active) { const d = tgt - ang; ang += clamp(d, -sp * dt, sp * dt); cur = Math.abs(d) > 0.5 ? S.Imove + (S.Istall - S.Imove) * clamp(tq / S.stall, 0, 1) : S.Iidle + 0.3 * S.Imove * clamp(tq / S.stall, 0, 1); } else cur = S.Iidle; });
      c.check(() => { const vs = c.v("V+") - c.v("GND"); if (vs < S.Vmin && vs > 0.5) c.warn("lowv", `supply ${vs.toFixed(2)} V below ${S.Vmin} V: weak and jittery`, "warn"); if (vs > S.Vmax + 0.3) c.warn("ov", `supply ${vs.toFixed(2)} V above ${S.Vmax} V`, "danger"); if (c.sim.t - lastEdge > 0.1 && c.sim.t > 0.2) c.warn("nosig", "no control pulses (needs ~50 Hz, 0.5–2.5 ms)", "info"); });
      c.rt.angle = () => ang * Math.PI / 180; c.rt.readout = () => [`${ang.toFixed(1)}° (target ${tgt.toFixed(1)}°)`, `pulse ${pw.toFixed(0)} µs`, `I ≈ ${fmtSI(cur, "A")}`]; } });
  /* hybrid stepper: two coils with back-EMF; torque from the coil currents and the rotor position (50 teeth = 1.8 deg/step) */
  const STEPPERS = { "NEMA 17 (1.8°, 1.5 A)": { R: 1.65, L: 2.8e-3, Km: 0.28, Nr: 50, J: 5.4e-6 + 2e-6, b: 1e-4, det: 0.012, Imax: 1.7, G: 1, uni: false }, "28BYJ-48 5 V (unipolar, 64:1)": { R: 50, L: 30e-3, Km: 0.012, Nr: 8, J: 2e-7, b: 2e-6, det: 0.0004, Imax: 0.2, G: 63.68, uni: true } };
  def({ id: "STEPPER", name: "Stepper motor", cat: "Actuators", sym: "STEP", pins: "A+,A-,B+,B-,COM", fid: "D", props: [{ k: "model", label: "Motor", def: "NEMA 17 (1.8°, 1.5 A)", opts: Object.keys(STEPPERS) }, { k: "load", label: "Load torque", unit: "N·m", def: "0", env: true, min: 0, max: 0.5, step: 0.001 }],
    desc: "Two phases: τ = K_m (−i_A sin N_rθ + i_B cos N_rθ) − τ_detent sin 4N_rθ − bω − τ_load. It misses steps when the step rate or load is too high (its back-EMF eats the supply). 28BYJ-48: unipolar with centre tap COM (red wire).",
    build(c) { const S = c.gm(STEPPERS[c.p.model] || STEPPERS[Object.keys(STEPPERS)[0]], { R: ["Resistance per phase", "Ω"], L: ["Inductance per phase", "H"], Km: ["Torque constant per phase", "N·m/A"], Nr: ["Rotor teeth (50 = 1.8° per step)", ""], J: ["Rotor inertia", "kg·m²"], b: ["Viscous friction", "N·m·s/rad"], det: ["Detent torque", "N·m"], Imax: ["Rated current per phase", "A"], G: ["Gear ratio (1 = none)", ""] }); let th = 0, w = 0; const uni = S.uni;
      const A = uni ? [c.add(new C.Coil(c.n("COM"), c.n("A+"), S.R, S.L)), c.add(new C.Coil(c.n("COM"), c.n("A-"), S.R, S.L))] : [c.add(new C.Coil(c.n("A+"), c.n("A-"), S.R, S.L))];
      const B = uni ? [c.add(new C.Coil(c.n("COM"), c.n("B+"), S.R, S.L)), c.add(new C.Coil(c.n("COM"), c.n("B-"), S.R, S.L))] : [c.add(new C.Coil(c.n("B+"), c.n("B-"), S.R, S.L))];
      const iA = () => (uni ? A[0].i - A[1].i : A[0].i), iB = () => (uni ? B[0].i - B[1].i : B[0].i);
      c.accept((x, dt) => { const N = S.Nr, ta = -S.Km * iA() * Math.sin(N * th) + S.Km * iB() * Math.cos(N * th) - S.det * Math.sin(4 * N * th), tl = c.num("load", 0) / S.G;
        const sub = Math.max(1, Math.ceil(dt / 2e-5)), h = dt / sub; for (let k = 0; k < sub; k++) { const tq = ta - S.b * w - tl * Math.tanh(w / 0.5); w += h * tq / S.J; th += h * w; }
        const eA = -S.Km * w * Math.sin(N * th), eB = S.Km * w * Math.cos(N * th); if (uni) { A[0].e = eA / 2; A[1].e = -eA / 2; B[0].e = eB / 2; B[1].e = -eB / 2; } else { A[0].e = eA; B[0].e = eB; } });
      c.check(() => { if (Math.abs(iA()) > S.Imax * 1.3 || Math.abs(iB()) > S.Imax * 1.3) c.warn("oc", `coil current ${Math.max(Math.abs(iA()), Math.abs(iB())).toFixed(2)} A above ${S.Imax} A: set the driver current limit (VREF)`, "danger"); });
      c.rt.angle = () => th / S.G; c.rt.speed = () => w / S.G; c.rt.readout = () => [`${(th / S.G * 180 / Math.PI).toFixed(1)}° · ${(w / S.G * 60 / 2 / Math.PI).toFixed(1)} rpm`, `i_A ${iA().toFixed(2)} A, i_B ${iB().toFixed(2)} A`]; } });
  /* BLDC models. K_e: peak phase back-EMF per mechanical rad/s, so the torque with sinusoidal currents of peak I in phase with it is 1.5 K_e I.
     42BSB81-48-01 (StepperOnline, 42 mm, 48 V, 60 W): 8 poles, 4.03 Ω per phase, 0.19 N·m and 1.8 A rated, 3000 rpm rated and 4100 rpm no-load (published).
     K_e from the no-load speed: the line-line back-EMF peak (√3 K_e ω) reaches the 48 V bus at 429 rad/s → K_e = 48 / (√3 · 429) = 0.0645.
     L, J and friction are not published: 3 mH per phase, 4.8e-6 kg·m² and 4 mN·m are typical of this frame size (measure yours). */
  const BLDCS = { "Generic hobby BLDC (Halls)": { p: 4, R: 0.5, L: 2e-4, Ke: 0.02, J: 2e-5, b: 2e-5, tc: 0, Imax: 20, note: "4 pole pairs, R 0.5 Ω, L 0.2 mH, K_e 0.02 V·s/rad per phase" },
    "42BSB81-48-01 (48 V, 60 W, 4 pole pairs)": { p: 4, R: 4.03, L: 3e-3, Ke: 0.0645, J: 4.8e-6, b: 1e-5, tc: 0.004, Imax: 3, note: "StepperOnline 42 mm 48 V 60 W: 4 pole pairs, R 4.03 Ω per phase, K_e 0.0645 V·s/rad (from the 4100 rpm no-load speed), rated 0.19 N·m / 1.8 A / 3000 rpm; L 3 mH and J 4.8 g·cm² typical (not published)" } };
  P.BLDCS = BLDCS;
  def({ id: "BLDC", name: "BLDC motor with Hall sensors", cat: "Actuators", sym: "BLDC", pins: "U,V,W,H1,H2,H3,5V,GND", fid: "D", props: [{ k: "model", label: "Motor", def: "Generic hobby BLDC (Halls)", opts: Object.keys(BLDCS) }, { k: "load", label: "Load torque", unit: "N·m", def: "0", env: true, min: 0, max: 0.3, step: 0.001 }, { k: "Jl", label: "Load inertia on the shaft", unit: "kg·m²", def: "0" }],
    desc: "Star-connected 3-phase motor with sinusoidal back-EMF: v = R i + L di/dt + e, e = K_e ω sin(p θ − k·120°), torque = Σ K_e i sin(…). Three open-collector Hall sensors (10 kΩ pull-ups to 5V) for six-step commutation. Choose the motor: the generic hobby motor or the 42BSB81-48-01 (48 V, 4.03 Ω per phase) used by the FOC example.",
    build(c) { const M = c.gm(BLDCS[c.p.model] || BLDCS[Object.keys(BLDCS)[0]], { p: ["Pole pairs", ""], R: ["Resistance per phase (half of line-to-line)", "Ω"], L: ["Inductance per phase", "H"], Ke: ["Peak back-EMF per phase K_e", "V·s/rad"], J: ["Rotor inertia", "kg·m²"], b: ["Viscous friction", "N·m·s/rad"], tc: ["Friction torque", "N·m"], Imax: ["Max winding current", "A"] }), p = M.p, R = M.R, L = M.L, Ke = M.Ke, b = M.b; let th = 0, w = 0; const J = () => M.J + c.num("Jl", 0); const nn = c.sim.node(c.id + ".star"); const ph = ["U", "V", "W"].map((k) => c.add(new C.Coil(c.n(k), nn, R, L)));
      const vcc = c.n("5V"), gn = c.n("GND"); const hs = ["H1", "H2", "H3"].map((k) => { c.add(new C.Resistor(c.n(k), vcc, 1e4)); return c.add(new C.Switch(c.n(k), gn, { Ron: 20, Roff: 1e12 })); });
      c.accept((x, dt) => { const sub = Math.max(1, Math.ceil(dt / 2e-5)), h = dt / sub; for (let k = 0; k < sub; k++) { let tq = 0; ph.forEach((co, i) => (tq += Ke * co.i * Math.sin(p * th - 2 * Math.PI * i / 3) * -1)); tq -= b * w + (c.num("load", 0) + M.tc) * Math.tanh(w / 1); w += h * tq / J(); th += h * w; }
        ph.forEach((co, i) => (co.e = -Ke * w * Math.sin(p * th - 2 * Math.PI * i / 3))); });
      c.logic(() => { let ch = false; const e = ((p * th) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI); hs.forEach((s, i) => { const on = Math.sin(e - 2 * Math.PI * i / 3) > 0; ch = s.set(!on) || ch; }); return ch; });
      c.event((t) => { if (Math.abs(w) < 1e-3) return Infinity; return t + Math.PI / 3 / (p * Math.abs(w)) / 4; });
      c.check(() => { const ip = Math.max(...ph.map((q) => Math.abs(q.i))); if (ip > M.Imax) c.warn("ovI", `${ip.toFixed(2)} A in a winding, above the ${M.Imax} A this motor takes`, "warn"); });
      c.rt.angle = () => th; c.rt.speed = () => w; c.rt.readout = () => [`${(w * 60 / 2 / Math.PI).toFixed(0)} rpm`, `i = ${ph.map((q) => q.i.toFixed(2)).join(", ")} A`]; } });
  def({ id: "BUZZ", name: "Piezo buzzer (passive)", cat: "Output", sym: "BUZZ", pins: "+,-", fid: "D", desc: "Capacitive piezo element (20 nF ∥ 2 kΩ): drive it with tone(). Shows the frequency it hears.",
    build(c) { c.add(new C.Capacitor(c.n("+"), c.n("-"), c.g("C", 20e-9, "Capacitance", "F"))); c.add(new C.Resistor(c.n("+"), c.n("-"), c.g("R", 2000, "Parallel resistance", "Ω"))); let last = 0, tl = -1, f = 0; c.logic((x, t) => { const v = c.sim.v(c.n("+"), x) - c.sim.v(c.n("-"), x) > 1.5; if (v && !last) { if (tl > 0) f = 0.8 * f + 0.2 / (t - tl); tl = t; } last = v; return false; }); c.rt.sound = () => (f > 20 && c.sim.t - tl < 0.05 ? f : 0); c.rt.readout = () => [f > 20 && c.sim.t - tl < 0.05 ? `${f.toFixed(0)} Hz tone` : "silent"]; } });
  def({ id: "RELAY", name: "Relay 5 V (SRD-05VDC)", cat: "Actuators", sym: "RELAY", pins: "COIL+,COIL-,COM,NO,NC", fid: "D", desc: "Coil 70 Ω (71 mA at 5 V), pulls in above 3.75 V, drops out below 0.5 V. Contacts 10 A. Needs a transistor and a flyback diode: an MCU pin cannot drive 71 mA.",
    build(c) { const Rc = c.g("Rc", 70, "Coil resistance", "Ω"), Von = c.g("Von", 3.75, "Pull-in voltage", "V"), Voff = c.g("Voff", 0.5, "Drop-out voltage", "V"), Rk = c.g("Rk", 0.05, "Contact resistance", "Ω"); const co = c.add(new C.Inductor(c.n("COIL+"), c.n("COIL-"), c.g("Lc", 0.2, "Coil inductance", "H"), { R: Rc })); const no = c.add(new C.Switch(c.n("COM"), c.n("NO"), { Ron: Rk })), nc = c.add(new C.Switch(c.n("COM"), c.n("NC"), { Ron: Rk, on: true })); let on = false; const arm = c.travel(c.g("tOn", 0.01, "Operate time", "s"), c.g("tOff", 0.005, "Release time", "s"));   // armature: ~10 ms to pull in, ~5 ms to drop out; contacts break before make
      c.logic((x, t) => { const v = Math.abs(co.in) * Rc; if (!on && v > Von) on = true; else if (on && v < Voff) on = false; arm.set(on, t); const ps = arm.pos(t); return no.set(ps >= 1) | nc.set(ps <= 0); });
      c.rt.readout = () => { const ps = arm.pos(); return [ps >= 1 ? "energised (NO closed)" : ps <= 0 ? "released (NC closed)" : `armature moving ${(ps * 100).toFixed(0)} %`, `coil ${fmtSI(co.in, "A")}`]; }; } });

  /* ================================================================ Phase 1: logic ICs */
  const powerIC = (c, fam, o = {}) => c.supply(o.vcc || "VCC", o.gnd || "GND", { vmin: FAM[fam].vmin, vmax: FAM[fam].vmax, vop: FAM[fam].vop, iq: o.iq });
  /* combinational gates: groups [[inputs..., output]], f(inputs) -> 0/1 */
  function gateIC(id, name, fam, pins, groups, f, desc, o = {}) {
    def({ id, name, cat: "Logic ICs", phase: 1, pins, fid: o.fid || "V", sym: "IC", desc: desc + ` Family ${FAM[fam].name}: V_IH ${fam === "HC" ? "0.7·VCC" : "2.0 V"}, V_IL ${fam === "HC" ? "0.3·VCC" : "0.8 V"}, VCC ${FAM[fam].vmin}–${FAM[fam].vop} V (abs max ${FAM[fam].vmax} V), ±${FAM[fam].imax * 1000} mA per output.`, fam,
      build(c) { const S = powerIC(c, fam), kp = o.schmitt ? c.g("vtp", 56, "Rising threshold V_T+", "% of supply") / 100 : 0, kn = o.schmitt ? c.g("vtn", 36, "Falling threshold V_T−", "% of supply") / 100 : 0; const G = groups.map((g) => ({ ins: g.slice(0, -1).map((p) => c.din(p, fam, S, o.schmitt ? { schmitt: true, vtp: (v) => kp * v, vtn: (v) => kn * v } : {})), out: c.dout(g[g.length - 1], fam, S) }));
        c.logic((x) => { S.read(x); let ch = false; for (const g of G) { ch = g.out.retune() || ch; const v = f(g.ins.map((i) => i.read(x))); ch = g.out.set(S.ok ? v : "z") || ch; } return ch; });
        if (o.schmitt) G.forEach((g) => c.cross(g.ins[0].n, () => [kp * S.vcc, kn * S.vcc])); } });
  }
  const QUAD = [["1A", "1B", "1Y"], ["2A", "2B", "2Y"], ["3A", "3B", "3Y"], ["4A", "4B", "4Y"]], QP = "1A,1B,1Y,2A,2B,2Y,GND,3Y,3A,3B,4Y,4A,4B,VCC";
  gateIC("74HC00", "74HC00 quad 2-input NAND", "HC", QP, QUAD, (i) => (i[0] && i[1] ? 0 : 1), "Y = NOT(A AND B). t_pd ≈ 8 ns at 5 V.");
  gateIC("74HC08", "74HC08 quad 2-input AND", "HC", QP, QUAD, (i) => (i[0] && i[1] ? 1 : 0), "Y = A AND B.");
  gateIC("74HC32", "74HC32 quad 2-input OR", "HC", QP, QUAD, (i) => (i[0] || i[1] ? 1 : 0), "Y = A OR B.");
  gateIC("74HC86", "74HC86 quad 2-input XOR", "HC", QP, QUAD, (i) => (i[0] ^ i[1] ? 1 : 0), "Y = A XOR B.");
  gateIC("74HC04", "74HC04 hex inverter (NOT)", "HC", "1A,1Y,2A,2Y,3A,3Y,GND,4Y,4A,5Y,5A,6Y,6A,VCC", [["1A", "1Y"], ["2A", "2Y"], ["3A", "3Y"], ["4A", "4Y"], ["5A", "5Y"], ["6A", "6Y"]], (i) => (i[0] ? 0 : 1), "Y = NOT A. Six inverters; for slow or noisy inputs use the 74HC14 (Schmitt trigger).");
  gateIC("74HC02", "74HC02 quad 2-input NOR", "HC", "1Y,1A,1B,2Y,2A,2B,GND,3A,3B,3Y,4A,4B,4Y,VCC", [["1A", "1B", "1Y"], ["2A", "2B", "2Y"], ["3A", "3B", "3Y"], ["4A", "4B", "4Y"]], (i) => (i[0] || i[1] ? 0 : 1), "Y = NOT(A OR B). Note the pinout: the outputs come first on this chip. Two NOR gates cross-coupled make an SR latch."),
  gateIC("74HC14", "74HC14 hex Schmitt-trigger inverter", "HC", "1A,1Y,2A,2Y,3A,3Y,GND,4Y,4A,5Y,5A,6Y,6A,VCC", [["1A", "1Y"], ["2A", "2Y"], ["3A", "3Y"], ["4A", "4Y"], ["5A", "5Y"], ["6A", "6Y"]], (i) => (i[0] ? 0 : 1),
    "Hysteresis: switches high above V_T+ ≈ 0.56·VCC and low below V_T− ≈ 0.36·VCC (2.5 V / 1.6 V at 4.5 V): cleans slow or noisy edges, makes RC oscillators.", { schmitt: true });
  gateIC("74AHCT125", "74AHCT125 quad buffer, 3-state (3.3 → 5 V shifter)", "AHCT", "1OE,1A,1Y,2OE,2A,2Y,GND,3Y,3A,3OE,4Y,4A,4OE,VCC", [["1OE", "1A", "1Y"], ["2OE", "2A", "2Y"], ["3OE", "3A", "3Y"], ["4OE", "4A", "4Y"]], (i) => (i[0] ? "z" : i[1]),
    "TTL-level inputs (V_IH 2.0 V) at VCC = 5 V: a 3.3 V signal comes out as a full 5 V one (e.g. for WS2812 LEDs). OE active low.");
  /* 74HC74: dual D flip-flop, rising edge, active-low preset and clear */
  def({ id: "74HC74", name: "74HC74 dual D flip-flop", cat: "Logic ICs", phase: 1, sym: "IC", fid: "V", fam: "HC", pins: "1CLR,1D,1CLK,1PRE,1Q,1QN,GND,2QN,2Q,2PRE,2CLK,2D,2CLR,VCC",
    desc: "Q takes D on the rising edge of CLK. PRE and CLR are active low and asynchronous (both low: Q = QN = high). Set-up 20 ns, f_max ≈ 50 MHz at 5 V. Connect QN to D to divide by two.",
    build(c) { const S = powerIC(c, "HC"); const ff = [1, 2].map((k) => ({ d: c.din(k + "D", "HC", S), ck: c.din(k + "CLK", "HC", S), pr: c.din(k + "PRE", "HC", S), cl: c.din(k + "CLR", "HC", S), q: c.dout(k + "Q", "HC", S), qn: c.dout(k + "QN", "HC", S), Q: 0, lc: 0 }));
      c.logic((x) => { S.read(x); let ch = false; for (const f of ff) { ch = f.q.retune() | f.qn.retune() || ch; const ck = f.ck.read(x), pr = f.pr.read(x), cl = f.cl.read(x); let q = f.Q, qn;
        if (!pr && !cl) { q = 1; qn = 1; } else if (!pr) { q = 1; } else if (!cl) { q = 0; } else if (ck && !f.lc) q = f.d.read(x);
        f.lc = ck; f.Q = q; if (qn == null) qn = q ? 0 : 1; ch = f.q.set(S.ok ? q : "z") || ch; ch = f.qn.set(S.ok ? qn : "z") || ch; } return ch; });
      c.rt.readout = () => ff.map((f, i) => `FF${i + 1}: Q = ${f.Q}`); } });
  /* 74HC595: serial in, 8-bit shift register + output latch */
  def({ id: "74HC595", name: "74HC595 8-bit shift register with latch", cat: "Logic ICs", phase: 1, sym: "IC", fid: "V", fam: "HC", pins: "QB,QC,QD,QE,QF,QG,QH,GND,QH',SRCLR,SRCLK,RCLK,OE,SER,QA,VCC",
    desc: "SER shifts in on each SRCLK rising edge (QA first … QH); RCLK rising copies the shift register to the outputs. SRCLR active low clears; OE active low enables QA–QH. QH' chains to the next chip. Outputs ±6 mA (VOH 4.3 V at 6 mA, 5 V); 70 mA total per chip.",
    build(c) { const S = powerIC(c, "HC"); const ser = c.din("SER", "HC", S), sck = c.din("SRCLK", "HC", S), rck = c.din("RCLK", "HC", S), clr = c.din("SRCLR", "HC", S), oe = c.din("OE", "HC", S);
      const Q = ["QA", "QB", "QC", "QD", "QE", "QF", "QG", "QH"].map((p) => c.dout(p, "HC", S)), q7 = c.dout("QH'", "HC", S); let sr = 0, lat = 0, ls = 0, lr = 0;
      c.logic((x) => { S.read(x); let ch = false; const k = sck.read(x), r = rck.read(x); if (!clr.read(x)) sr = 0; else if (k && !ls) sr = ((sr << 1) | ser.read(x)) & 0xff; if (r && !lr) lat = sr; ls = k; lr = r;
        const en = !oe.read(x); Q.forEach((o, i) => { ch = o.retune() || ch; ch = o.set(!S.ok ? "z" : en ? (lat >> i) & 1 : "z") || ch; }); ch = q7.set(S.ok ? (sr >> 7) & 1 : "z") || ch; return ch; });
      // bit order: the first bit shifted in ends at QH after 8 clocks; the register is kept LSB = QA
      c.rt.readout = () => [`shift ${sr.toString(2).padStart(8, "0")} · out ${lat.toString(2).padStart(8, "0")} (QH…QA)`]; } });
  def({ id: "74HC165", name: "74HC165 8-bit parallel-in serial-out", cat: "Logic ICs", phase: 1, sym: "IC", fid: "V", fam: "HC", pins: "SH/LD,CLK,E,F,G,H,QHN,GND,QH,SER,A,B,C,D,CLKINH,VCC",
    desc: "SH/LD low loads A–H; with SH/LD high each CLK rising edge (CLKINH low) shifts towards QH (H first out, SER fills A). Reads 8 buttons with 3 pins.",
    build(c) { const S = powerIC(c, "HC"); const ld = c.din("SH/LD", "HC", S), ck = c.din("CLK", "HC", S), inh = c.din("CLKINH", "HC", S), ser = c.din("SER", "HC", S), D = ["A", "B", "C", "D", "E", "F", "G", "H"].map((p) => c.din(p, "HC", S));
      const qh = c.dout("QH", "HC", S), qhn = c.dout("QHN", "HC", S); let sr = 0, lc = 0;
      c.logic((x) => { S.read(x); const k = ck.read(x) || inh.read(x); if (!ld.read(x)) { sr = 0; D.forEach((d, i) => (sr |= d.read(x) << i)); } else if (k && !lc) sr = ((sr << 1) & 0xff) | ser.read(x); lc = k;
        const h = (sr >> 7) & 1; return qh.retune() | qhn.retune() | qh.set(S.ok ? h : "z") | qhn.set(S.ok ? 1 - h : "z"); }); } });
  /* CD74HC4067: 16-channel analog multiplexer, R_on ~ 70 ohm at 4.5 V */
  def({ id: "CD74HC4067", name: "CD74HC4067 16-channel analog mux", cat: "Logic ICs", phase: 1, sym: "IC", fid: "V", fam: "HC", pins: "COM,I7,I6,I5,I4,I3,I2,I1,I0,S0,S1,GND,S3,S2,EN,I15,I14,I13,I12,I11,I10,I9,I8,VCC",
    desc: "Connects COM to channel S3..S0 (bidirectional, analog or digital). R_on ≈ 70 Ω at 4.5 V (≈ 120 Ω at 3.3 V). EN active low. Signals must stay between GND and VCC.",
    build(c) { const S = powerIC(c, "HC"); const sel = ["S0", "S1", "S2", "S3"].map((p) => c.din(p, "HC", S)), en = c.din("EN", "HC", S); const sw = [], Rn = c.g("ron", 70, "On-resistance at 4.5 V", "Ω"); for (let i = 0; i < 16; i++) sw.push(c.add(new C.Switch(c.n("COM"), c.n("I" + i), { Ron: Rn, Roff: 1e11 }))); let ch0 = -1;
      c.logic((x) => { S.read(x); let k = -1; if (S.ok && !en.read(x)) k = sel.reduce((a, s, i) => a | (s.read(x) << i), 0); const ron = clamp(Rn * Math.pow(4.5 / Math.max(S.vcc, 2), 1.5), Rn * 5 / 7, Rn * 50 / 7); let ch = false; sw.forEach((s, i) => { s.Ron = ron; ch = s.set(i === k) || ch; }); ch0 = k; return ch; });
      c.rt.readout = () => [ch0 >= 0 ? `COM ↔ I${ch0}` : "all off"]; } });
  /* NE555: internal 5k divider, comparators, flip-flop, discharge transistor, bipolar output stage */
  def({ id: "NE555", name: "NE555 timer", cat: "Analog ICs", phase: 1, sym: "IC", fid: "V", pins: "GND,TRIG,OUT,RESET,CTRL,THRES,DISCH,VCC",
    desc: "Internal 3 × 5 kΩ divider: TRIG < VCC/3 sets, THRES > 2VCC/3 resets, RESET < 0.7 V forces low. Astable: f = 1.44/((R1 + 2R2) C), high time 0.693(R1+R2)C, low 0.693 R2 C. Output: bipolar, ≈ VCC − 1.4 V high at light load (3.3 V at 100 mA from 5 V), ±200 mA: marginal for 5 V CMOS inputs (use the CMOS TLC555 for logic). VCC 4.5–16 V.",
    build(c) { const S = c.supply("VCC", "GND", { vmin: 4.5, vmax: 18, vop: 16, iq: 0.006, vnom: 5 }); const vcc = S.vn, gn = S.gn, ctl = c.n("CTRL"), n13 = c.sim.node(c.id + ".third");
      const Rd = c.g("Rd", 5000, "Internal divider resistor (each of 3)", "Ω"), Vrs = c.g("Vrs", 0.7, "RESET threshold", "V"), Vdr = c.g("Vdr", 1.4, "Output drop below VCC when high", "V");
      c.add(new C.Resistor(vcc, ctl, Rd)); c.add(new C.Resistor(ctl, n13, Rd)); c.add(new C.Resistor(n13, gn, Rd));
      const tr = c.n("TRIG"), th = c.n("THRES"), rs = c.n("RESET"), out = c.n("OUT"), dis = c.n("DISCH"); c.add(new C.Resistor(tr, gn, 1e8)); c.add(new C.Resistor(th, gn, 1e8));
      const hi = c.add(new C.Drive(out, gn, { Ron: c.g("rh", 3.5, "Output resistance, high", "Ω"), on: false })), lo = c.add(new C.Switch(out, gn, { Ron: c.g("rlo", 5, "Output resistance, low", "Ω"), Roff: 1e12 })), dq = c.add(new C.Switch(dis, gn, { Ron: c.g("rdis", 8, "Discharge transistor on-resistance", "Ω"), Roff: 1e12 })); let q = 0;
      c.logic((x) => { S.read(x); const V = (n) => c.sim.v(n, x) - c.sim.v(gn, x), vc = V(ctl), v13 = V(n13); if (V(rs) < Vrs || !S.ok) q = 0; else { if (V(tr) < v13) q = 1; else if (V(th) > vc) q = 0; }
        hi.V = Math.max(0, S.vcc - Vdr); let ch = hi.set(q === 1); ch = lo.set(q === 0 && S.ok) || ch; ch = dq.set(q === 0 && S.ok) || ch; return ch; });
      c.cross(th, () => [c.sim.v(ctl) - c.sim.v(gn)]); c.cross(tr, () => [c.sim.v(n13) - c.sim.v(gn)]);
      c.rt.readout = () => [`output ${q ? "high" : "low"}`]; } });
  /* SN74LVC245: octal bus transceiver, DIR, OE (active low), 5 V tolerant I/O */
  def({ id: "SN74LVC245", name: "SN74LVC245 octal bus transceiver", cat: "Logic ICs", phase: 1, sym: "IC", fid: "V", fam: "LVC", pins: "DIR,A1,A2,A3,A4,A5,A6,A7,A8,GND,B8,B7,B6,B5,B4,B3,B2,B1,OE,VCC",
    desc: "DIR high: A → B; low: B → A. OE active low. VCC 1.65–3.6 V with 5 V-tolerant inputs: at VCC = 3.3 V it safely turns 5 V signals into 3.3 V ones. ±24 mA outputs.",
    build(c) { const S = powerIC(c, "LVC"); const dir = c.din("DIR", "LVC", S), oe = c.din("OE", "LVC", S); const ch8 = []; for (let i = 1; i <= 8; i++) ch8.push({ ai: c.din("A" + i, "LVC", S, { nc: 0 }), bi: c.din("B" + i, "LVC", S, { nc: 0 }), ao: c.dout("A" + i, "LVC", S, { imax: 0.05 }), bo: c.dout("B" + i, "LVC", S, { imax: 0.05 }) });
      let lvEn = false; c.rt.bridges = () => (lvEn ? Array.from({ length: 8 }, (_, i) => [c.n("A" + (i + 1)), c.n("B" + (i + 1))]) : []);
      c.logic((x) => { S.read(x); const en = (lvEn = S.ok && !oe.read(x)), d = dir.read(x); let ch = false; for (const k of ch8) { ch = k.ao.retune() | k.bo.retune() || ch; if (!en) { ch = k.ao.set("z") || ch; ch = k.bo.set("z") || ch; } else if (d) { ch = k.ao.set("z") || ch; ch = k.bo.set(k.ai.read(x)) || ch; } else { ch = k.bo.set("z") || ch; ch = k.ao.set(k.bi.read(x)) || ch; } } return ch; }); } });
  /* TXS0108E: 8-bit bidirectional auto-direction level translator (pass FET + 10k pull-ups per side) */
  def({ id: "TXS0108E", name: "TXS0108E 8-bit bidirectional level shifter", cat: "Logic ICs", phase: 1, sym: "IC", fid: "D", pins: "A1,VCCA,A2,A3,A4,A5,A6,A7,A8,OE,GND,B8,B7,B6,B5,B4,B3,B2,VCCB,B1",
    desc: "VCCA 1.2–3.6 V ≤ VCCB 1.65–5.5 V. Each channel: pass transistor plus 10 kΩ pull-ups (when driven high) on both sides, so either side can drive. Edge accelerators are not modelled. Not for loads below 50 kΩ (pull-downs, LEDs): the 10 kΩ pull-up loses.",
    build(c) { const SA = c.supply("VCCA", "GND", { vmin: 1.2, vmax: 4.6, vop: 3.6 }), SB = c.supply("VCCB", "GND", { vmin: 1.65, vmax: 6.5, vop: 5.5 }); const oe = c.n("OE"); const chs = [], Rp = c.g("Rp", 1e4, "Internal pull-up on each side", "Ω"), Rps = c.g("Rps", 50, "Pass switch on-resistance", "Ω");
      for (let i = 1; i <= 8; i++) { const a = c.n("A" + i), b = c.n("B" + i), pa = c.add(new C.Switch(a, SA.vn, { Ron: Rp, Roff: 1e12 })), pb = c.add(new C.Switch(b, SB.vn, { Ron: Rp, Roff: 1e12 })), pass = c.add(new C.Switch(a, b, { Ron: 1e12, Roff: 1e12 })); chs.push({ a, b, pa, pb, pass }); }
      let txEn = false; c.rt.bridges = () => (txEn ? chs.map((k) => [k.a, k.b]) : []); c.rt.pullups = () => (txEn ? chs.flatMap((k) => [{ n: k.a, R: Rp, V: SA.vcc }, { n: k.b, R: Rp, V: SB.vcc }]) : []);   // I2C/SPI/UART bus models pass through when enabled
      c.logic((x) => { SA.read(x); SB.read(x); const en = (txEn = SA.ok && SB.ok && c.sim.v(oe, x) > 0.65 * SA.vcc); let ch = false;
        for (const k of chs) { const va = c.sim.v(k.a, x), vb = c.sim.v(k.b, x), low = va < 0.35 * SA.vcc || vb < 0.35 * SB.vcc; k.pass.Ron = Rps; ch = k.pass.set(en && low) || ch; ch = k.pa.set(en) || ch; ch = k.pb.set(en) || ch; } return ch; }); } });
  P.powerIC = powerIC;
  /* ================================================================ generic parts: the same model with blank values to fill in from a datasheet
     generic(id, name): twin "G_" + id of a named part. Its fields (P.genProps) are the numeric settings of the part plus every constant its
     model reads through c.g; they are found by building the named part once, the first time they are needed. typ = the named part's value */
  P.parsePct = (s) => { s = String(s == null ? "" : s).trim(); if (!s) return null; const p = s.match(/^(\d*\.?\d+)\s*%$/); if (p) return { v: +p[1] / 100, pct: true }; const v = parseSI(s); return isFinite(v) ? { v, pct: false } : null; };
  const siText = (v) => { if (typeof v === "string") return v; if (v === 0) return "0"; const r = +v.toPrecision(6); for (const [k, s] of [[1, ""], [1e-3, "m"], [1e-6, "u"], [1e-9, "n"], [1e-12, "p"], [1e3, "k"], [1e6, "M"], [1e9, "G"]]) { const q = +(r / k).toPrecision(6), a = Math.abs(q); if (a >= 1 && a < 1000) return String(q) + s; } return Math.abs(r) >= 0.001 && Math.abs(r) < 1 ? String(r) : r.toExponential().replace("+", ""); };
  P.siText = siText; const KEEP = new Set(["Jl", "hold", "warm", "patm", "p0", "rho", "incl", "start", "home", "bounce", "duty", "f", "amp", "off"]);   // settings of your experiment, not datasheet values
  P.genProps = (base) => { const out = [], rec = []; for (const p of base.props) { if (p.k === "model") continue; const num = !p.env && !p.opts && !p.bool && !p.code && !KEEP.has(p.k) && p.def !== "" && p.def != null && isFinite(parseSI(p.def)); out.push(num ? Object.assign({}, p, { def: "", typ: String(p.def), blank: true }) : p); }
    const s = P.build({ parts: [{ ref: "X", type: base.id, props: {}, pins: Object.fromEntries(base.pins.map((q, i) => [q, "n" + i])) }] }, { rec }); void s;
    for (const r of rec) out.push({ k: r.k, label: r.label, unit: r.unit, def: "", typ: r.typ != null ? r.typ : siText(r.v), blank: true, pct: r.pct }); return out; };
  P.GENERIC = {}; P.generic = (id, name, o = {}) => { const b = LIB[id]; if (!b) throw new Error("generic(): no part " + id); const gid = "G_" + id; let pr = null;
    const d = Object.assign({}, b, { id: gid, name, gen: id, desc: `Blank form: type the values of your own part. It works like ${o.like || b.name}${/registers|protocol/.test(name) ? ", with the same pins and registers" : ", with the same pins"}; only the values are yours.`, build: b.build }, o.set || {}); d.fid = b.fid; delete d.props; Object.defineProperty(d, "props", { get: () => pr || (pr = P.genProps(b)), enumerable: true });
    LIB[gid] = d; ORDER.push(gid); for (const m of [id].concat(o.also || [])) P.GENERIC[m] = gid; return d; };
  /* what is wrong with the text v typed into field p of a generic part ("" = fine) */
  P.fieldErr = (p, v) => { v = String(v == null ? "" : v).trim(); if (!v) return "blank"; if (p.pct) return P.parsePct(v) ? "" : `“${v}” is not a level: type volts (2.0) or a share of the supply (70%)`; const x = parseSI(v), t = parseSI(p.typ);
    if (!isFinite(x)) return `“${v}” is not a value: try 4.7k, 100n, 10µ or 2.2m`; if (t > 0 && x <= 0 && !SIGNED.has(p.k)) return "must be above zero"; if (t === 0 && x < 0 && !SIGNED.has(p.k)) return "cannot be negative"; return ""; };
  P.blanksOf = (pt) => { const d = LIB[pt.type]; if (!d || !d.gen) return []; const pp = pt.props || {}; return d.props.filter((p) => p.blank && P.fieldErr(p, pp[p.k])); };
  P.blanks = (project) => project.parts.map((p) => ({ part: p, fields: P.blanksOf(p) })).filter((b) => b.fields.length);
  P.fillTypical = (pt) => { let n = 0; pt.props = pt.props || {}; for (const p of P.blanksOf(pt)) { pt.props[p.k] = p.typ; n++; } return n; };
  /* ================================================================ project -> simulator
     project: { parts: [{ ref, type, props, pins: { pinName: netName } }], settings: { TA, dtMax } }
     A net named GND (or touching a ground symbol) is node 0. Unconnected pins get no node. */
  /* current flowing INTO each part at each of its nodes, from the elements the part is made of (KCL per part):
     Map(partRef -> Map(node -> amps)). Used to animate current flow and heating on the schematic. */
  P.pinCurrents = function (sim) { const m = new Map(), add = (part, n, I) => { if (n == null || !isFinite(I)) return; let pm = m.get(part); if (!pm) m.set(part, (pm = new Map())); pm.set(n, (pm.get(n) || 0) + I); };
    for (const e of sim.els) { if (!e.part) continue; let pr = null;
      try { if (e instanceof C.Resistor || e instanceof C.Switch || e instanceof C.DropSwitch) { const I = e.cur(sim); pr = [[e.a, I], [e.b, -I]]; }
        else if (e instanceof C.Diode) { const I = e.cur(sim); pr = [[e.A != null ? e.A : e.a, I], [e.k, -I]]; }
        else if (e instanceof C.Capacitor || e instanceof C.Inductor) pr = [[e.a, e.in], [e.b, -e.in]];
        else if (e instanceof C.DCMotor || e instanceof C.Coil) pr = [[e.a, e.i], [e.b, -e.i]];
        else if (e instanceof C.VSource) { const o = e.out(sim); pr = [[e.a, -o], [e.b, o]]; }
        else if (e instanceof C.ISource) { const I = typeof e.Iv === "function" ? e.Iv(sim.t) : e.Iv; pr = [[e.a, I], [e.b, -I]]; }
        else if (e instanceof C.Drive) { if (e.on) { const I = e.cur(sim); pr = [[e.a, -I], [e.ref, I]]; } }
        else if (e instanceof C.BJT) { const r = e.currents(sim); pr = [[e.c, r.ic], [e.b, r.ib], [e.e, -(r.ic + r.ib)]]; }
        else if (e instanceof C.MOSFET) { const I = e.current(sim); pr = [[e.d, I], [e.s, -I]]; } } catch (err) { pr = null; }
      if (pr) for (const [n, I] of pr) add(e.part, n, I); }
    return m; };
  P.build = function (project, o = {}) {
    const st = project.settings || {}, sim = new C.Sim({ TA: st.TA != null ? +st.TA : 25, dtMax: st.dtMax ? parseSI(st.dtMax) : 1e-3, pwmAvg: st.pwm === "avg", keep: st.reuse === true });
    const net = new Map(); net.set("GND", 0);
    for (const pt of project.parts) if (pt.type === "GND") for (const nn of Object.values(pt.pins || {})) if (nn) net.set(nn, 0);
    const nodeOfNet = (nn) => { if (nn == null || nn === "") return null; if (!net.has(nn)) net.set(nn, sim.node(nn)); return net.get(nn); };
    const rts = {}, env = o.env || {};
    sim.parts = rts; sim.project = project; sim.netNode = net; sim.log = []; sim.busLog = [];
    for (const pt of project.parts) { let d = LIB[pt.type]; if (d && o.rec) d = Object.assign({}, d, { rec: o.rec }); if (!d) { sim.warn("unk" + pt.ref, `${pt.ref}: unknown part ${pt.type}`, "warn"); continue; }
      pt.props = pt.props || {}; for (const pr of d.props) if (pt.props[pr.k] == null) pt.props[pr.k] = pr.def;
      const c = P.ctx(sim, pt, (pin) => nodeOfNet((pt.pins || {})[pin]), env, d); c.def = d;
      if (d.gen && P.blanksOf(pt).length) c.warn("blank", "some values are blank: typical values are used for them", "warn");
      try { d.build(c); c.genLogic(); c.built = true; } catch (e) { sim.warn("bld" + pt.ref, `${pt.ref}: ${e.message}`, "danger"); if (o.throw) throw e; }
      c.rt.def = d; c.rt.ctx = c; c.rt.ref = pt.ref; rts[pt.ref] = c.rt; }
    sim.finalize();
    for (const r of Object.values(rts)) if (r.link) r.link(rts);
    sim.nodeName = []; for (const [k, v] of net) sim.nodeName[v] = sim.nodeName[v] || k;
    sim.netV = (nn, x) => (net.has(nn) ? sim.v(net.get(nn), x) : NaN);
    sim.pinI = () => P.pinCurrents(sim);
    return sim;
  };
})(FS);
if (typeof module !== "undefined") module.exports = FS;
