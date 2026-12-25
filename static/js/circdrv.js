/* Copyright (c) 2026 Ryan Liu. All rights reserved. Multiphysics Studio Student - proprietary; see LICENSE.md.
   Copying, redistributing or reselling this file or the app is prohibited without written permission. */
/* circdrv.js - Circuit Lab parts: motor drivers and gate drivers (phase 3), power and analog parts (phase 5:
   regulators, converters, charger, op-amps, comparator, in-amp, current sensors, optocouplers) and sensors without a
   bus (encoders, Hall, PIR, ultrasonic, analog accelerometer, load cell, LDR, thermistor, joystick, rotary encoder).
   Switching converters and current-chopping drivers use averaged (behavioural) models: the switching ripple itself is
   not simulated; the description of each part says what is modelled. */
var FS = (typeof FS !== "undefined") ? FS : {};
(function (FS) {
  "use strict";
  const C = FS.Circuit, P = FS.CircParts, def = P.def, fmtSI = P.fmtSI, clamp = (x, a, b) => (x < a ? a : x > b ? b : x), FAM = P.FAM;
  const D1N4007 = P.DIODES["1N4007"];
  /* driver logic inputs: thresholds set per part, no clamp diode to the motor supply, tolerant to 7 V */
  const NC = { name: "driver logic input", vih: () => 2, vil: () => 0.8, ron: () => 50, clamp: false, tol: 7, vmax: 7, imax: 0.02 };

  /* ---------------------------------------------------------------- half bridges */
  /* MOSFET half bridge: switches to VM and to GND (Ron each), body diodes; set("H"|"L"|"Z") */
  function hbMOS(c, out, vm, gn, ron, o = {}) { const hi = c.add(new C.Switch(out, vm, { Ron: ron, Roff: 1e10 })), lo = c.add(new C.Switch(out, gn, { Ron: o.ronL || ron, Roff: 1e10 }));
    c.add(new C.Diode(out, vm, { Is: 1e-11, n: 1.3, Rs: 0.02 }, { noLink: true })); c.add(new C.Diode(gn, out, { Is: 1e-11, n: 1.3, Rs: 0.02 }, { noLink: true }));
    const H = { st: "Z", set(s) { this.st = s; return hi.set(s === "H") | lo.set(s === "L"); }, cur() { return (hi.on ? -hi.cur(c.sim) : 0) + (lo.on ? lo.cur(c.sim) : 0); }, hi, lo }; return H; }
  /* bipolar half bridge (L298, L293): one-way switches with saturation drops; flyback diodes external or internal */
  function hbBJT(c, out, vm, gn, o) { const hi = c.add(new C.DropSwitch(vm, out, { Vd: o.vdH, Ron: o.ronH })), lo = c.add(new C.DropSwitch(out, gn, { Vd: o.vdL, Ron: o.ronL }));
    if (o.diodes) { c.add(new C.Diode(out, vm, o.diodes, { noLink: true })); c.add(new C.Diode(gn, out, o.diodes, { noLink: true })); }
    return { st: "Z", set(s) { this.st = s; hi.set(s === "H"); lo.set(s === "L"); return false; }, cur() { return hi.cur(c.sim) - lo.cur(c.sim); }, hi, lo }; }
  const thermal = (c, name, theta, Tmax, Pf, tau = 10) => { let T = null, tl = 0, off = false; c.check(() => { const Pw = Pf(), dt = c.sim.t - tl; tl = c.sim.t; T = T == null ? c.sim.TA : T + (c.sim.TA + Pw * theta - T) * Math.min(1, dt / tau); c.rt.Tj = T;
      if (T > Tmax) { off = true; c.warn("tsd", `${name}: T_J ≈ ${T.toFixed(0)} °C above ${Tmax} °C: thermal shutdown (restarts below ${Tmax - 15} °C)`, "danger"); } else if (T < Tmax - 15) off = false; }); return () => off; };
  /* a 2-input H-bridge truth table helper: returns [s1, s2] for OUT1, OUT2 */
  const ttIN = (a, b, coastOn00) => (a && b ? ["L", "L"] : a ? ["H", "L"] : b ? ["L", "H"] : coastOn00 ? ["Z", "Z"] : ["L", "L"]);

  /* ================================================================ Phase 3: motor drivers */
  def({ id: "L298N", name: "L298N dual H-bridge module", cat: "Motor drivers", phase: 3, sym: "IC", fid: "V", pins: "IN1,IN2,IN3,IN4,ENA,ENB,OUT1,OUT2,OUT3,OUT4,VS,GND,5V",
    props: [{ k: "jumper", label: "5 V regulator jumper on", def: true, bool: true }],
    desc: "Bipolar (Darlington) bridges: total drop 1.8–3.2 V at 1 A (V_CEsat H 0.95–1.35 V + L 0.85–1.2 V), 2 A per channel. EN high: IN1 ≠ IN2 drives, IN1 = IN2 brakes; EN low: free run. Inputs TTL (V_IH 2.3 V): works from 3.3 V logic. Module: flyback diodes, and with the jumper an onboard 78M05 makes 5 V from VS (keep VS ≤ 12 V); without it feed 5 V to the 5V pin.",
    build(c) { const vs = c.n("VS"), gn = c.n("GND"), v5 = c.n("5V"); const jmp = c.p.jumper !== false && c.p.jumper !== "false";
      if (jmp) { const r = c.add(new C.VSource(v5, gn, () => Math.max(0, Math.min(5, c.sim.v(vs) - c.sim.v(gn) - 2)), { R: 0.5, Ilim: 0.5, id: c.id + ".78M05" })); void r; }
      const S5 = { vn: v5, gn, ok: true, vcc: 5, read(x) { this.vcc = c.sim.v(v5, x) - c.sim.v(gn, x); this.ok = this.vcc > 4; return this.ok; } };
      const I = ["IN1", "IN2", "IN3", "IN4", "ENA", "ENB"].reduce((m, p) => ((m[p] = c.din(p, "TTL", S5)), m), {});
      const hb = ["OUT1", "OUT2", "OUT3", "OUT4"].map((p) => hbBJT(c, c.n(p), vs, gn, { vdH: 0.85, ronH: 0.42, vdL: 0.75, ronL: 0.36, diodes: D1N4007 }));
      const off = thermal(c, "L298", 13, 150, () => hb.reduce((a, h) => a + Math.abs(h.cur()) * 1.6, 0) + 0.07 * 13);
      c.logic((x) => { S5.read(x); const r = (k) => I[k].read(x); const ok = S5.ok && !off(); const A = r("ENA") && ok ? (r("IN1") === r("IN2") ? [r("IN1") ? "H" : "L", r("IN2") ? "H" : "L"] : [r("IN1") ? "H" : "L", r("IN2") ? "H" : "L"]) : ["Z", "Z"];
        const B = r("ENB") && ok ? [r("IN3") ? "H" : "L", r("IN4") ? "H" : "L"] : ["Z", "Z"]; hb[0].set(A[0]); hb[1].set(A[1]); hb[2].set(B[0]); hb[3].set(B[1]); return false; });
      // datasheet: 2 A DC per channel, 2.5 A repetitive peak, 3 A non-repetitive peak (100 µs): judge the RMS over ~0.5 s, and the instant current against 3 A
      const ms = [0, 0, 0, 0]; let tl = null;
      c.check(() => { const t = c.sim.t, dtc = tl == null ? 0 : t - tl; tl = t; const a = Math.min(1, dtc / 0.5);
        hb.forEach((h, i) => { const I = Math.abs(h.cur()); ms[i] += (I * I - ms[i]) * a; const rms = Math.sqrt(ms[i]);
          if (I > 3) c.warn("pk" + i, `OUT${i + 1} ${I.toFixed(2)} A above the 3 A peak rating (stall or short circuit)`, "danger"); else if (rms > 2) c.warn("oc" + i, `OUT${i + 1} ${rms.toFixed(2)} A RMS above 2 A continuous (it overheats; use a bigger driver or limit the current)`, "danger"); }); const v = c.v("VS") - c.v("GND"); if (v > 46) c.warn("ov", `VS ${v.toFixed(1)} V above 46 V`, "danger"); if (jmp && v > 12.5) c.warn("j", "with the 5 V jumper on, VS above 12 V overheats the 78M05: remove the jumper and feed 5 V", "danger"); });
      c.rt.readout = () => [`A: ${hb[0].st}${hb[1].st} · B: ${hb[2].st}${hb[3].st}`, `I_A ${fmtSI(hb[0].cur(), "A")} · I_B ${fmtSI(hb[2].cur(), "A")}`, c.rt.Tj ? `T_J ≈ ${c.rt.Tj.toFixed(0)} °C` : ""]; } });
  def({ id: "L293D", name: "L293D quadruple half-H driver", cat: "Motor drivers", phase: 3, sym: "IC", fid: "D", pins: "EN12,1A,1Y,GND,GND2,2Y,2A,VCC2,EN34,3A,3Y,GND3,GND4,4Y,4A,VCC1",
    desc: "Four half-H outputs, 600 mA each (1.2 A peak), internal clamp diodes. Bipolar output stage: V_OH ≈ VCC2 − 1.4 V, V_OL ≈ 1.2 V at 600 mA. VCC1 (logic) 4.5–7 V, VCC2 (motor) 4.5–36 V, inputs V_IH 2.3 V.",
    build(c) { const S = c.supply("VCC1", "GND", { vmin: 4.5, vmax: 7, vop: 7, iq: 0.024, vnom: 5 }), vm = c.n("VCC2"), gn = c.n("GND"); ["GND2", "GND3", "GND4"].forEach((g) => c.add(new C.Resistor(c.n(g), gn, 0.01)));
      const ins = ["1A", "2A", "3A", "4A"].map((p) => c.din(p, "TTL", S)), en = [c.din("EN12", "TTL", S), c.din("EN34", "TTL", S)];
      const hb = ["1Y", "2Y", "3Y", "4Y"].map((p) => hbBJT(c, c.n(p), vm, gn, { vdH: 1.0, ronH: 0.65, vdL: 0.75, ronL: 0.75, diodes: { Is: 1e-12, n: 1.5 } }));
      c.logic((x) => { S.read(x); hb.forEach((h, i) => h.set(S.ok && en[i >> 1].read(x) ? (ins[i].read(x) ? "H" : "L") : "Z")); return false; });
      c.check(() => hb.forEach((h, i) => { if (Math.abs(h.cur()) > 0.6) c.warn("oc" + i, `output ${i + 1}: ${Math.abs(h.cur()).toFixed(2)} A above 600 mA`, "danger"); })); } });
  def({ id: "TB6612FNG", name: "TB6612FNG dual MOSFET H-bridge module", cat: "Motor drivers", phase: 3, sym: "IC", fid: "V", pins: "PWMA,AIN2,AIN1,STBY,BIN1,BIN2,PWMB,GND,VM,VCC,AO1,AO2,BO2,BO1,GND2",
    desc: "MOSFET bridges: R_on (high + low) ≈ 0.5 Ω, 1.2 A average (3.2 A peak), VM 2.5–13.5 V, VCC 2.7–5.5 V. IN1 IN2 PWM: H L H = CW, L H H = CCW, PWM low or IN1 = IN2 = H → short brake, L L → stop (outputs off). STBY low: everything off.",
    build(c) { const S = c.supply("VCC", "GND", { vmin: 2.7, vmax: 6, vop: 5.5, iq: 0.0011, vnom: 3.3 }), vm = c.n("VM"), gn = c.n("GND"); c.add(new C.Resistor(c.n("GND2"), gn, 0.01));
      const r = ["PWMA", "AIN1", "AIN2", "STBY", "PWMB", "BIN1", "BIN2"].reduce((m, p) => ((m[p] = c.din(p, "CMOS", S, { pull: -1, pullR: 200e3 })), m), {});
      const hb = ["AO1", "AO2", "BO1", "BO2"].map((p) => hbMOS(c, c.n(p), vm, gn, 0.25));
      const tt = (i1, i2, pw) => (i1 && i2 ? ["L", "L"] : !i1 && !i2 ? ["Z", "Z"] : !pw ? ["L", "L"] : i1 ? ["H", "L"] : ["L", "H"]);
      c.logic((x) => { S.read(x); const R = (k) => r[k].read(x), on = S.ok && R("STBY"); const A = on ? tt(R("AIN1"), R("AIN2"), R("PWMA")) : ["Z", "Z"], B = on ? tt(R("BIN1"), R("BIN2"), R("PWMB")) : ["Z", "Z"]; let ch = hb[0].set(A[0]) | hb[1].set(A[1]); ch = hb[2].set(B[0]) | hb[3].set(B[1]) || ch; return ch; });
      c.check(() => { hb.forEach((h, i) => { if (Math.abs(h.cur()) > 3.2) c.warn("oc" + i, `${["AO1", "AO2", "BO1", "BO2"][i]} ${Math.abs(h.cur()).toFixed(2)} A above 3.2 A peak`, "danger"); }); const v = c.v("VM") - c.v("GND"); if (v > 15) c.warn("ov", `VM ${v.toFixed(1)} V above 15 V absolute max`, "danger"); });
      c.rt.readout = () => [`A ${fmtSI(hb[0].cur(), "A")} · B ${fmtSI(hb[2].cur(), "A")}`]; } });
  def({ id: "DRV8833", name: "DRV8833 dual H-bridge", cat: "Motor drivers", phase: 3, sym: "IC", fid: "V", pins: "AIN1,AIN2,BIN1,BIN2,AOUT1,AOUT2,BOUT1,BOUT2,VM,GND,nSLEEP,nFAULT",
    desc: "VM 2.7–10.8 V, R_DS(on) high + low 360 mΩ, 1.5 A rms per bridge. IN1 IN2: 0 0 coast, 0 1 reverse, 1 0 forward, 1 1 brake (slow decay). nSLEEP has an internal pull-down: pull it high or nothing moves. nFAULT open-drain (over-current, over-temperature, under-voltage).",
    build(c) { const vm = c.n("VM"), gn = c.n("GND"); const S = { vn: vm, gn, ok: false, vcc: 0, read(x) { this.vcc = c.sim.v(vm, x) - c.sim.v(gn, x); this.ok = this.vcc > 2.7; return this.ok; } };
      const L = { vn: vm, gn, ok: true, vcc: 3.3, read() { return true; } }; const r = ["AIN1", "AIN2", "BIN1", "BIN2"].reduce((m, p) => ((m[p] = c.din(p, NC, L, { pull: -1, pullR: 100e3 })), m), {}); r.nSLEEP = c.din("nSLEEP", NC, L, { pull: -1, pullR: 500e3 });
      Object.values(r).forEach((d) => (d.fam = Object.assign({}, NC, Object.assign({}, NC, { vih: () => 2, vil: () => 0.7, name: "V_IH 2 V" })))); const flt = c.dout("nFAULT", "CMOS", { vn: vm, gn, ok: true, vcc: 5 }, { od: true });
      const hb = ["AOUT1", "AOUT2", "BOUT1", "BOUT2"].map((p) => hbMOS(c, c.n(p), vm, gn, 0.18)); let fault = false;
      c.logic((x) => { S.read(x); const R = (k) => r[k].read(x), on = S.ok && R("nSLEEP") && !fault; const A = on ? ttIN(R("AIN1"), R("AIN2"), true) : ["Z", "Z"], B = on ? ttIN(R("BIN1"), R("BIN2"), true) : ["Z", "Z"];
        let ch = hb[0].set(A[0]) | hb[1].set(A[1]); ch = hb[2].set(B[0]) | hb[3].set(B[1]) || ch; ch = flt.set(fault ? 0 : "z") || ch; return ch; });
      c.check(() => { hb.forEach((h) => { if (Math.abs(h.cur()) > 2.0) { fault = true; c.warn("ocp", "over-current (> 2 A): outputs disabled (nFAULT low)", "danger"); } }); if (c.v("VM") - c.v("GND") > 11.8) c.warn("ov", "VM above 11.8 V absolute maximum", "danger"); });
      c.rt.readout = () => [`A ${fmtSI(hb[0].cur(), "A")} · B ${fmtSI(hb[2].cur(), "A")}`, fault ? "FAULT" : ""]; } });
  /* DRV8871 / DRV8876 / DRV8874: single brushed DC drivers with current regulation (fixed off-time chopping) */
  function singleDrv(id, name, o) {
    def({ id, name, cat: "Motor drivers", phase: 3, sym: "IC", fid: o.fid || "D", pins: o.pins, props: o.props, desc: o.desc,
      build(c) { const vm = c.n("VM"), gn = c.n("GND"); const L = { vn: vm, gn, ok: true, vcc: 3.3, read() { return true; } }; const ins = {};
        for (const p of o.ins) { ins[p] = c.din(p, NC, L, { pull: -1, pullR: 100e3 }); ins[p].fam = Object.assign({}, NC, { vih: () => 1.5, vil: () => 0.5, name: "V_IH 1.5 V" }); }
        const h1 = hbMOS(c, c.n("OUT1"), vm, gn, o.ron / 2), h2 = hbMOS(c, c.n("OUT2"), vm, gn, o.ron / 2); let chopUntil = -1, i = 0;
        const itrip = () => o.itrip(c); const ip = o.ipropi && c.has("IPROPI") ? c.add(new C.ISource(0, c.n("IPROPI"), () => Math.abs(i) * o.ipropi)) : null; void ip;
        c.logic((x, t) => { const R = (k) => ins[k].read(x), V = c.sim.v(vm, x) - c.sim.v(gn, x), on = V > o.vmin && (!ins.nSLEEP || R("nSLEEP")); let st = on ? o.tt(R) : ["Z", "Z"];
          i = h1.cur(); if (on && Math.abs(i) > itrip() && t >= chopUntil) chopUntil = t + 25e-6; if (t < chopUntil && st[0] !== st[1]) st = ["L", "L"]; return h1.set(st[0]) | h2.set(st[1]); });
        c.event((t) => (chopUntil > t ? chopUntil : Math.abs(i) > 0.3 * itrip() ? t + 4e-6 : Infinity));
        c.check(() => { if (c.v("VM") - c.v("GND") > o.vmax) c.warn("ov", `VM above ${o.vmax} V`, "danger"); if (c.sim.t < chopUntil) c.warn("ilim", `current regulation at ${itrip().toFixed(2)} A (chopping)`, "info"); });
        c.rt.readout = () => [`I = ${fmtSI(h1.cur(), "A")}`, c.sim.t < chopUntil ? "current limiting" : ""]; } });
  }
  singleDrv("DRV8871", "DRV8871 brushed DC driver (3.6 A, current limit)", { pins: "IN1,IN2,OUT1,OUT2,VM,GND", ins: ["IN1", "IN2"], ron: 0.565, vmin: 6.5, vmax: 50, props: [{ k: "Rilim", label: "R_ILIM", unit: "Ω", def: "30k" }],
    itrip: (c) => 64 / (c.num("Rilim", 3e4) / 1000), tt: (R) => ttIN(R("IN1"), R("IN2"), true), desc: "VM 6.5–45 V, R_DS(on) high + low 565 mΩ, 3.6 A peak. IN1 IN2: 0 0 coast, 1 0 forward, 0 1 reverse, 1 1 brake. Current regulation I_TRIP = 64 / R_ILIM(kΩ) A (25 µs off-time chopping). Sleeps when both inputs stay low." });
  singleDrv("DRV8876", "DRV8876 brushed DC driver (PH/EN or PWM, IPROPI)", { pins: "EN/IN1,PH/IN2,PMODE,nSLEEP,OUT1,OUT2,VM,GND,IPROPI,VREF,nFAULT", ins: ["EN/IN1", "PH/IN2", "PMODE", "nSLEEP"], ron: 0.7, vmin: 4.5, vmax: 40, ipropi: 1100e-6,
    props: [{ k: "Rip", label: "R_IPROPI", unit: "Ω", def: "1.5k" }, { k: "Vref", label: "VREF", unit: "V", def: "3.3" }], itrip: (c) => c.num("Vref", 3.3) / (1100e-6 * c.num("Rip", 1500)),
    tt: (R) => (R("PMODE") ? ttIN(R("EN/IN1"), R("PH/IN2"), true) : !R("EN/IN1") ? ["L", "L"] : R("PH/IN2") ? ["H", "L"] : ["L", "H"]), desc: "VM 4.5–37 V, R_DS(on) (HS + LS) 700 mΩ, 3.5 A peak. PMODE low: PH/EN (EN = 0 brake, PH sets direction); PMODE high: IN1/IN2 PWM. IPROPI sources 1100 µA per A of load current: a resistor makes it a current-sense voltage; I_TRIP = VREF/(A_IPROPI · R_IPROPI)." });
  singleDrv("DRV8874", "DRV8874 brushed DC driver (6 A, IPROPI)", { pins: "EN/IN1,PH/IN2,PMODE,nSLEEP,OUT1,OUT2,VM,GND,IPROPI,VREF,nFAULT", ins: ["EN/IN1", "PH/IN2", "PMODE", "nSLEEP"], ron: 0.2, vmin: 4.5, vmax: 40, ipropi: 450e-6,
    props: [{ k: "Rip", label: "R_IPROPI", unit: "Ω", def: "2.5k" }, { k: "Vref", label: "VREF", unit: "V", def: "3.3" }], itrip: (c) => c.num("Vref", 3.3) / (450e-6 * c.num("Rip", 2500)),
    tt: (R) => (R("PMODE") ? ttIN(R("EN/IN1"), R("PH/IN2"), true) : !R("EN/IN1") ? ["L", "L"] : R("PH/IN2") ? ["H", "L"] : ["L", "H"]), desc: "Like DRV8876 with R_DS(on) (HS + LS) 200 mΩ, 6 A peak, IPROPI 450 µA/A." });
  def({ id: "VNH5019", name: "VNH5019 motor driver carrier (12 A)", cat: "Motor drivers", phase: 3, sym: "IC", fid: "D", pins: "INA,INB,ENA,ENB,PWM,CS,VIN,GND,OUTA,OUTB",
    desc: "R_ON 18 mΩ per switch, 12 A continuous (30 A limit), VIN 5.5–24 V, PWM to 20 kHz, inputs V_IH 2.1 V (3.3 V OK). INA INB: 1 0 → OUTA high (CW), 0 1 → CCW, 1 1 brake to VIN, 0 0 brake to GND; PWM low → both low (brake). CS: 140 mV/A on the Pololu carrier (1 kΩ, K ≈ 7000).",
    build(c) { const vm = c.n("VIN"), gn = c.n("GND"); const L = { vn: vm, gn, ok: true, vcc: 3.3, read() { return true; } }; const r = {}; for (const p of ["INA", "INB", "ENA", "ENB", "PWM"]) { r[p] = c.din(p, NC, L, p.startsWith("EN") ? { pull: 1, pullR: 10e3 } : { pull: -1, pullR: 100e3 }); r[p].fam = Object.assign({}, NC, { vih: () => 2.1, vil: () => 0.9, name: "V_IH 2.1 V" }); }
      const ha = hbMOS(c, c.n("OUTA"), vm, gn, 0.018), hb = hbMOS(c, c.n("OUTB"), vm, gn, 0.018); const cs = c.add(new C.Drive(c.n("CS"), gn, { Ron: 1000, V: 0 }));
      c.logic((x) => { const R = (k) => r[k].read(x), V = c.sim.v(vm, x) - c.sim.v(gn, x), on = V > 5.5 && R("ENA") && R("ENB"); let A = "Z", B = "Z"; if (on) { const a = R("INA"), b = R("INB"); if (!R("PWM")) { A = "L"; B = "L"; } else { A = a ? "H" : "L"; B = b ? "H" : "L"; } }
        cs.V = Math.abs(ha.cur()) / 7000 * 1000; return ha.set(A) | hb.set(B); });
      c.rt.readout = () => [`I = ${fmtSI(ha.cur(), "A")} · CS ${(Math.abs(ha.cur()) * 0.143).toFixed(3)} V`]; } });
  /* stepper drivers: behavioural current regulation of two coils towards the microstep table */
  function stepDrv(id, name, o) {
    def({ id, name, cat: "Motor drivers", phase: 3, sym: "IC", fid: o.fid || "D", pins: o.pins, props: o.props, desc: o.desc,
      build(c) { const vm = c.n("VMOT"), gn = c.n("GND"); c.add(new C.Resistor(c.n("GND2"), gn, 0.01)); let S;
        if (o.vdd === null) { const vi = c.sim.node(c.id + ".v3p3"); c.add(new C.VSource(vi, gn, () => (c.sim.v(vm) - c.sim.v(gn) > 6 ? 3.3 : 0), { R: 1 })); S = { vn: vi, gn, ok: true, vcc: 3.3, read(x) { this.vcc = c.sim.v(vi, x) - c.sim.v(gn, x); this.ok = this.vcc > 3; return this.ok; } }; }
        else S = c.supply(o.vdd || "VDD", "GND", { vmin: o.vddMin || 3, vmax: 7, vop: 5.5 }); const R = {};
        for (const p of o.ins) { R[p] = c.din(p, "CMOS", S, o.pulls[p] ? { pull: o.pulls[p], pullR: 100e3 } : {}); if (o.vih) R[p].fam = { vih: o.vih, vil: o.vil, name: o.famName }; }
        const outs = o.outs.map((p) => c.add(new C.Drive(c.n(p), gn, { Ron: 0.3, V: 0, on: false }))); let k = 0, last = 0, u = [0, 0], ig = [0, 0], en = false, Iset = 0;
        const flt = o.fault ? c.dout(o.fault, "CMOS", S, { od: true }) : null;
        c.logic((x, t) => { S.read(x); const r = (p) => R[p].read(x), Vm = c.sim.v(vm, x) - c.sim.v(gn, x); const m = o.micro(r), st = r("STEP");
          en = S.ok && Vm > o.vmMin && o.enabled(r); if (o.home && !o.home(r)) k = 0;
          if (st && !last && en) k += r("DIR") ? 1 : -1; last = st; Iset = o.iset(c); const ang = m === 1 ? Math.PI / 4 + k * Math.PI / 2 : Math.PI / 4 + k * (Math.PI / 2) / m; c.rt.target = [Iset * Math.cos(ang), Iset * Math.sin(ang)]; c.rt.micro = m; c.rt.pos = k; let ch = false;
          outs.forEach((d) => (ch = d.set(en) || ch)); if (flt) ch = flt.set(Vm < o.vmMin && Vm > 1 ? 0 : "z") || ch; return ch; });
        // current loop: PI on each coil (coil current = current out of the A pin)
        c.accept((x, dt) => { if (!en) { u = [0, 0]; ig = [0, 0]; return; } const Vm = c.sim.v(vm, x) - c.sim.v(gn, x), kp = 0.5 * Vm / Math.max(Iset, 0.05), ki = kp * 3000;
          for (let j = 0; j < 2; j++) { const iA = outs[2 * j].cur(c.sim), e = c.rt.target[j] - iA; ig[j] = clamp(ig[j] + ki * e * dt, -Vm, Vm); u[j] = clamp(kp * e + ig[j], -Vm, Vm); outs[2 * j].V = Vm / 2 + u[j] / 2; outs[2 * j + 1].V = Vm / 2 - u[j] / 2; } });
        c.check(() => { const Vm = c.v("VMOT") - c.v("GND"); if (Vm > o.vmMax) c.warn("ov", `VMOT ${Vm.toFixed(1)} V above ${o.vmMax} V`, "danger"); if (Iset > o.imax) c.warn("iset", `current setting ${Iset.toFixed(2)} A above the ${o.imax} A the chip can take without heavy cooling`, "warn"); });
        c.rt.readout = () => [`1/${c.rt.micro || 1} step · position ${k}`, `I set ${Iset.toFixed(2)} A`, en ? "enabled" : "disabled"]; } });
  }
  stepDrv("A4988", "A4988 stepper driver (Pololu carrier)", { pins: "ENABLE,MS1,MS2,MS3,RESET,SLEEP,STEP,DIR,GND,VDD,1B,1A,2A,2B,GND2,VMOT", outs: ["1A", "1B", "2A", "2B"], ins: ["ENABLE", "MS1", "MS2", "MS3", "RESET", "SLEEP", "STEP", "DIR"], pulls: { MS1: -1, MS2: -1, MS3: -1, ENABLE: -1 }, vmMin: 8, vmMax: 35, imax: 1.5,
    props: [{ k: "Vref", label: "VREF (trimmer)", unit: "V", def: "0.5" }], iset: (c) => c.num("Vref", 0.5) / (8 * 0.068), enabled: (r) => !r("ENABLE") && r("SLEEP") && r("RESET"), home: (r) => r("RESET"),
    micro: (r) => [1, 2, 4, 8, 1, 1, 1, 16][r("MS1") | (r("MS2") << 1) | (r("MS3") << 2)] || 1, desc: "STEP/DIR, MS1–MS3: full, 1/2, 1/4, 1/8, 1/16 (MS all high). Current limit I = VREF/(8 · 0.068 Ω) on the Pololu board. VMOT 8–35 V, 2 A with cooling. SLEEP and RESET must be high (tie them together). The chopping current regulation is modelled as an ideal current loop limited by VMOT." });
  stepDrv("DRV8825", "DRV8825 stepper driver (Pololu carrier)", { pins: "EN,M0,M1,M2,RST,SLP,STEP,DIR,GND,FAULT,B2,B1,A1,A2,GND2,VMOT", outs: ["A1", "A2", "B1", "B2"], ins: ["EN", "M0", "M1", "M2", "RST", "SLP", "STEP", "DIR"], pulls: { M0: -1, M1: -1, M2: -1, EN: -1, SLP: 1 }, vdd: null, vmMin: 8.2, vmMax: 45, imax: 2.2, fault: "FAULT",
    props: [{ k: "Vref", label: "VREF (trimmer)", unit: "V", def: "0.5" }], iset: (c) => 2 * c.num("Vref", 0.5), enabled: (r) => !r("EN") && r("RST") && r("SLP"), home: (r) => r("RST"), vih: () => 2.2, vil: () => 0.8, famName: "V_IH 2.2 V",
    micro: (r) => [1, 2, 4, 8, 16, 32, 32, 32][r("M0") | (r("M1") << 1) | (r("M2") << 2)], desc: "MODE0–2: full … 1/32. Current limit I = 2 · VREF (R_sense 0.1 Ω). VMOT 8.2–45 V, 2.2 A with cooling. FAULT open-drain. The logic side is powered internally (no VDD pin on the carrier)." });
  stepDrv("TMC2209", "TMC2209 silent stepper driver (STEP/DIR + UART)", { pins: "EN,MS1,MS2,PDN_UART,STEP,DIR,GND,VIO,M1A,M1B,M2A,M2B,GND2,VMOT,DIAG,INDEX", outs: ["M1A", "M1B", "M2A", "M2B"], ins: ["EN", "MS1", "MS2", "STEP", "DIR"], pulls: { MS1: -1, MS2: -1, EN: -1 }, vdd: "VIO", vmMin: 4.75, vmMax: 29, imax: 2.0,
    props: [{ k: "Vref", label: "VREF", unit: "V", def: "1.0" }], iset: (c) => (c.rt.irun != null ? c.rt.irun : 1) * Math.SQRT2 * c.num("Vref", 1) / 2.5 * 0.325 / (0.11 + 0.02) / Math.SQRT2, enabled: (r) => !r("EN"),
    micro: (r) => [8, 32, 64, 16][r("MS1") | (r("MS2") << 1)], desc: "MS2 MS1: 00 = 1/8, 01 = 1/32, 10 = 1/64, 11 = 1/16 (interpolated to 1/256 in the chip). I_RMS ≈ VREF/2.5 · 0.325 V/(R_sense + 20 mΩ)/√2 (R_sense 0.11 Ω). VM 4.75–29 V, 2 A RMS. The UART (PDN_UART) registers GCONF, IHOLD_IRUN, CHOPCONF, IFCNT, DRV_STATUS, SG_RESULT are answered by the bus model (see Circuit Lab help)." });

  /* gate drivers */
  function gateDrv(id, name, o) {
    def({ id, name, cat: "Gate drivers", phase: 3, sym: "IC", fid: o.fid || "D", pins: o.pins, desc: o.desc,
      build(c) { const S = c.supply("VDD", "GND", { vmin: 4.5, vmax: 20, vop: 18, iq: 0.001, vnom: 12 }); const ch = o.ch.map(([inp, out, inv, en]) => ({ i: c.din(inp, "GD", S, { pull: -1, pullR: 300e3 }), e: en ? c.din(en, "GD", S, { pull: 1, pullR: 200e3 }) : null, o: c.dout(out, "GD", S, { ron: o.roh, ronL: o.rol, imax: o.ipk }), inv }));
        ch.forEach((k) => { k.i.fam = { vih: () => o.vih || 2.4, vil: () => o.vil || 0.8, name: `TTL-level input (V_IH ${o.vih || 2.4} V)` }; if (k.e) k.e.fam = k.i.fam; });
        c.logic((x) => { S.read(x); let chg = false; for (const k of ch) { const v = k.i.read(x) ^ (k.inv ? 1 : 0), en = k.e ? k.e.read(x) : 1; chg = k.o.set(S.ok && S.vcc > (o.uvlo || 4) ? (en ? v : 0) : 0) || chg; } return chg; }); } });
  }
  gateDrv("TC4427", "TC4427 dual non-inverting MOSFET driver (1.5 A)", { pins: "NC1,INA,GND,INB,OUTB,VDD,OUTA,NC2", ch: [["INA", "OUTA", 0], ["INB", "OUTB", 0]], roh: 7, rol: 7, ipk: 1.5, desc: "VDD 4.5–18 V, 1.5 A peak, output resistance ≈ 7 Ω, TTL/CMOS inputs (V_IH 2.4 V): drives a power MOSFET gate fast from 3.3 V or 5 V logic." });
  gateDrv("TC4428", "TC4428 dual complementary MOSFET driver (1.5 A)", { pins: "NC1,INA,GND,INB,OUTB,VDD,OUTA,NC2", ch: [["INA", "OUTA", 1], ["INB", "OUTB", 0]], roh: 7, rol: 7, ipk: 1.5, desc: "As TC4427 with channel A inverting and channel B non-inverting." });
  gateDrv("UCC27524", "UCC27524 dual 5 A low-side gate driver", { pins: "ENA,INA,GND,INB,OUTB,VDD,OUTA,ENB", ch: [["INA", "OUTA", 0, "ENA"], ["INB", "OUTB", 0, "ENB"]], roh: 2.5, rol: 0.4, ipk: 5, vih: 2.2, vil: 1.2, desc: "5 A peak source and sink, VDD 4.5–18 V, inputs V_IH 2.2 V, enables pulled high internally. Sink 0.375 Ω, source ≈ 2.5 Ω effective." });
  def({ id: "IR2104", name: "IR2104 half-bridge gate driver", cat: "Gate drivers", phase: 3, sym: "IC", fid: "D", pins: "VCC,IN,SD,COM,LO,VS,HO,VB",
    desc: "HO in phase with IN, LO opposite (520 ns dead time, not modelled); SD low turns both off. VCC 10–20 V (UVLO 8.9 V). HO is powered from the bootstrap capacitor between VB and VS: it needs a diode from VCC to VB and a capacitor VB–VS, and cannot stay on at 100 % duty (55 µA I_QBS drains the capacitor). Logic V_IH 3 V.",
    build(c) { const S = c.supply("VCC", "COM", { vmin: 8.9, vmax: 25, vop: 20, iq: 0.0003, vnom: 12 }); const inp = c.din("IN", "GD", S), sd = c.din("SD", "GD", S); inp.fam = sd.fam = Object.assign({}, NC, { vih: () => 3, vil: () => 0.8, name: "V_IH 3 V" });
      const lo = c.dout("LO", "GD", S, { ron: 75, ronL: 37, imax: 0.4 }); const B = { vn: c.n("VB"), gn: c.n("VS"), ok: false, vcc: 0, read(x) { this.vcc = c.sim.v(this.vn, x) - c.sim.v(this.gn, x); this.ok = this.vcc > 8.9; return this.ok; } };
      const ho = c.dout("HO", "GD", B, { ron: 75, ronL: 37, imax: 0.4 }); c.add(new C.Resistor(c.n("VB"), c.n("VS"), 12 / 55e-6));
      c.logic((x) => { S.read(x); B.read(x); const on = S.ok && sd.read(x), v = inp.read(x); let ch = lo.set(on ? (v ? 0 : 1) : 0); ch = ho.set(on && B.ok ? v : 0) || ch; return ch; });
      c.check(() => { if (B.vcc < 8.9 && inp.st && S.ok) c.warn("boot", `bootstrap supply VB − VS = ${B.vcc.toFixed(1)} V is below 8.9 V: HO stays off (check the bootstrap diode and capacitor)`, "warn"); }); } });
  def({ id: "DRV8701", name: "DRV8701 brushed DC gate driver (external MOSFETs)", cat: "Gate drivers", phase: 3, sym: "IC", fid: "D", pins: "VM,GND,IN1,IN2,nSLEEP,MODE,GH1,SH1,GL1,GH2,SH2,GL2,SO,nFAULT", props: [{ k: "idrive", label: "Gate source current", unit: "A", def: "0.05" }],
    desc: "Drives four N-channel MOSFETs (H-bridge): charge pump keeps GH at SH + 9.5 V for 100 % duty, GL at 9.5 V. MODE low: PH/EN (IN1 = EN, IN2 = PH); MODE high: PWM (IN1/IN2). VM 5.9–45 V. Gate strength set by IDRIVE (here a property). Shunt amplifier SO modelled as 0 V.",
    build(c) { const vm = c.n("VM"), gn = c.n("GND"); const L = { vn: vm, gn, ok: true, vcc: 3.3, read() { return true; } }; const r = ["IN1", "IN2", "nSLEEP", "MODE"].reduce((m, p) => ((m[p] = c.din(p, NC, L, { pull: -1, pullR: 100e3 })), m), {}); Object.values(r).forEach((d) => (d.fam = Object.assign({}, NC, { vih: () => 1.5, vil: () => 0.8, name: "V_IH 1.5 V" })));
      const Rg = 9.5 / Math.max(c.num("idrive", 0.05), 1e-3); const G = ["1", "2"].map((k) => ({ gh: c.add(new C.Drive(c.n("GH" + k), c.n("SH" + k), { Ron: Rg, V: 0 })), gl: c.add(new C.Drive(c.n("GL" + k), gn, { Ron: Rg, V: 0 })) }));
      c.logic((x) => { const R = (k) => r[k].read(x), on = c.sim.v(vm, x) - c.sim.v(gn, x) > 5.9 && R("nSLEEP"); let st = ["Z", "Z"]; if (on) st = R("MODE") ? ttIN(R("IN1"), R("IN2"), true) : !R("IN1") ? ["L", "L"] : R("IN2") ? ["H", "L"] : ["L", "H"];
        st.forEach((s, i) => { G[i].gh.V = s === "H" ? 9.5 : 0; G[i].gl.V = s === "L" ? 9.5 : 0; }); return false; }); } });
  /* 3-phase */
  def({ id: "DRV8313", name: "DRV8313 3-phase BLDC driver", cat: "Motor drivers", phase: 3, sym: "IC", fid: "D", avgPwm: true,   /* real-time mode can average its PWM inputs */ pins: "EN1,IN1,EN2,IN2,EN3,IN3,nRESET,nSLEEP,nFAULT,OUT1,OUT2,OUT3,VM,GND,V3P3",
    desc: "Three half bridges, R_DS(on) 0.24 Ω per switch, 2.5 A peak (1.75 A rms), VM 8–60 V (65 V absolute maximum). ENx high: OUTx follows INx (high = high side on); ENx low: OUTx off. nSLEEP and nRESET high to run. V3P3: 3.3 V, 10 mA LDO. Over-current (above 3 A in any switch): all outputs off and nFAULT (open drain) low until nRESET or nSLEEP is pulsed low. Use with Hall sensors for six-step commutation, or with three PWMs for FOC.",
    build(c) { const vm = c.n("VM"), gn = c.n("GND"); c.add(new C.VSource(c.n("V3P3"), gn, () => (c.sim.v(vm) - c.sim.v(gn) > 6 ? 3.3 : 0), { R: 2, Ilim: 0.02 })); const L = { vn: vm, gn, ok: true, vcc: 3.3, read() { return true; } };
      ["IN1", "IN2", "IN3"].forEach((p) => c.has(p) && c.sim.avgSinks.add(c.n(p)));   // the inputs this part can take as an averaged PWM
      const avgIn = (p) => c.sim.pwmAvg && c.sim.pwmDuty.has(c.n(p));   // real-time mode: this input carries an averaged PWM (its level is the duty, not a logic level)
      const r = ["EN1", "IN1", "EN2", "IN2", "EN3", "IN3", "nRESET", "nSLEEP"].reduce((m, p) => ((m[p] = c.din(p, NC, L, { pull: -1, pullR: 100e3, quiet: /^IN/.test(p) ? () => avgIn(p) : null })), m), {}); Object.values(r).forEach((d) => (d.fam = Object.assign({}, NC, { vih: () => 2.2, vil: () => 0.8, name: "V_IH 2.2 V" })));
      const hb = ["OUT1", "OUT2", "OUT3"].map((p, i) => { const h = hbMOS(c, c.n(p), vm, gn, 0.24), av = c.add(new C.AvgBridge(c.n(p), vm, gn, 0.24, c.n("IN" + (i + 1)))), cur0 = h.cur; h.av = av; h.cur = () => cur0.call(h) + av.cur(c.sim); return h; }); let ocp = false, ocpN = 0;
      const nf = c.has("nFAULT") ? c.add(new C.Switch(c.n("nFAULT"), gn, { Ron: 50, Roff: 1e12 })) : null;
      c.accept(() => { if (ocp) return; const ip = Math.max(...hb.map((h) => Math.abs(h.cur()))); ocpN = ip > 3.0 ? ocpN + 1 : 0; if (ocpN >= 2) { ocp = true; ocpN = 0; c.sim.dirty = true; c.warn("ocp", `over-current (${ip.toFixed(2)} A > 3 A): outputs off, nFAULT low. Pulse nRESET low to restart`, "warn"); } });
      c.logic((x) => { const R = (k) => r[k].read(x), vok = c.sim.v(vm, x) - c.sim.v(gn, x) > 8; if (ocp && (!R("nRESET") || !R("nSLEEP"))) ocp = false; const on = vok && R("nSLEEP") && R("nRESET") && !ocp; let ch = false; hb.forEach((h, i) => { const en = on && R("EN" + (i + 1)), a = en && avgIn("IN" + (i + 1)); ch = h.set(en && !a ? (R("IN" + (i + 1)) ? "H" : "L") : "Z") || ch; ch = h.av.set(a) || ch; if (a) h.st = "~"; }); if (nf) ch = nf.set(ocp) || ch; return ch; });
      c.check(() => { const v = c.sim.v(vm) - c.sim.v(gn); if (v > 65) c.warn("vabs", `VM ${v.toFixed(1)} V is above the 65 V absolute maximum: the chip would be destroyed`, "danger"); else if (v > 60) c.warn("vmax", `VM ${v.toFixed(1)} V is above the 60 V operating limit`, "warn"); });
      c.rt.readout = () => [ocp ? "FAULT: over-current (pulse nRESET)" : hb.map((h) => h.st).join(" "), hb.map((h) => fmtSI(h.cur(), "A")).join(", ")]; } });
  def({ id: "DRV8323", name: "DRV8323 3-phase smart gate driver (6x PWM, CSA)", cat: "Gate drivers", phase: 3, sym: "IC", fid: "D", pins: "VM,GND,ENABLE,INHA,INLA,INHB,INLB,INHC,INLC,GHA,SHA,GLA,GHB,SHB,GLB,GHC,SHC,GLC,SPA,SNA,SOA,VREF,nFAULT,nSCS,SCLK,SDI,SDO",
    desc: "Drives six external N-MOSFETs. 6x PWM mode: GHx follows INHx, GLx follows INLx (both high → both off, shoot-through protection); 3x mode (DRIVER CONTROL PWM_MODE = 01): INHx is PWM, INLx enables, complementary outputs. Gates at +10 V (VGS), charge pump for 100 % duty. Current-sense amplifier: SOA = VREF/2 − G·(SPA − SNA), G = 5/10/20/40 V/V (CSA CONTROL, default 20). SPI registers (16-bit frames, bit 15 read) answer via the bus model.",
    build(c) { const vm = c.n("VM"), gn = c.n("GND"); const L = { vn: vm, gn, ok: true, vcc: 3.3, read() { return true; } }; const r = ["ENABLE", "INHA", "INLA", "INHB", "INLB", "INHC", "INLC"].reduce((m, p) => ((m[p] = c.din(p, NC, L, { pull: -1, pullR: 100e3 })), m), {}); Object.values(r).forEach((d) => (d.fam = Object.assign({}, NC, { vih: () => 1.5, vil: () => 0.8, name: "V_IH 1.5 V" })));
      c.rt.regs = { 0: 0, 1: 0, 2: 0, 3: 0x3ff, 4: 0x7ff, 5: 0x159, 6: 0x283 }; const G = ["A", "B", "C"].map((k) => ({ gh: c.add(new C.Drive(c.n("GH" + k), c.n("SH" + k), { Ron: 10, V: 0 })), gl: c.add(new C.Drive(c.n("GL" + k), gn, { Ron: 5, V: 0 })), k }));
      const so = c.add(new C.Drive(c.n("SOA"), gn, { Ron: 10, V: 1.65 }));
      c.logic((x) => { const R = (p) => r[p].read(x), on = c.sim.v(vm, x) - c.sim.v(gn, x) > 6 && R("ENABLE"), mode = (c.rt.regs[2] >> 5) & 3;
        for (const g of G) { let h = R("INH" + g.k), l = R("INL" + g.k); if (mode === 1) { const pw = h, e = l; h = e && pw; l = e && !pw; } if (h && l) { h = 0; l = 0; } g.gh.V = on && h ? 10 : 0; g.gl.V = on && l ? 10 : 0; }
        const gain = [5, 10, 20, 40][(c.rt.regs[6] >> 6) & 3], vref = c.has("VREF") ? c.sim.v(c.n("VREF"), x) : 3.3; so.V = clamp(vref / 2 - gain * (c.sim.v(c.n("SPA"), x) - c.sim.v(c.n("SNA"), x)), 0.25, vref - 0.25); return false; });
      c.rt.spi = { cs: "nSCS", sck: "SCLK", mosi: "SDI", miso: "SDO", mode: 1, bits: 16, xfer16: (w) => { const rd = (w >> 15) & 1, a = (w >> 11) & 15; if (rd) return c.rt.regs[a] || 0; c.rt.regs[a] = w & 0x7ff; return 0; } }; } });
  def({ id: "ULN2003A", name: "ULN2003A 7-channel Darlington array", cat: "Motor drivers", phase: 3, sym: "IC", fid: "V", pins: "1B,2B,3B,4B,5B,6B,7B,E,COM,7C,6C,5C,4C,3C,2C,1C", desc: "Each input through 2.7 kΩ to a Darlington pair (internal 7.2 kΩ and 3 kΩ base-emitter resistors), open collector to 50 V, 500 mA per channel, V_CE(sat) ≈ 0.9 V at 100 mA, 1.1 V at 200 mA. Clamp diodes to COM: connect COM to the load supply for relays, solenoids and steppers (28BYJ-48).",
    build(c) { darl(c, 7); } });
  def({ id: "ULN2803A", name: "ULN2803A 8-channel Darlington array", cat: "Motor drivers", phase: 3, sym: "IC", fid: "V", pins: "1B,2B,3B,4B,5B,6B,7B,8B,E,COM,8C,7C,6C,5C,4C,3C,2C,1C", desc: "Eight channels, as ULN2003A (2.7 kΩ input resistors, 500 mA, 50 V, clamp diodes to COM).",
    build(c) { darl(c, 8); } });
  function darl(c, n) { const e = c.n("E"), com = c.n("COM"); const Qs = [];
    for (let i = 1; i <= n; i++) { const b = c.n(i + "B"), col = c.n(i + "C"), b1 = c.sim.node(c.id + ".b" + i), e1 = c.sim.node(c.id + ".e" + i);
      c.add(new C.Resistor(b, b1, 2700)); c.add(new C.Resistor(b1, e, 7200)); c.add(new C.Resistor(e1, e, 3000)); c.add(new C.BJT(col, b1, e1, { Is: 5e-14, Bf: 60, Br: 1, Vaf: 100 }, { id: c.id + ".Q" + i + "a" })); Qs.push(c.add(new C.BJT(col, e1, e, { Is: 2e-13, Bf: 60, Br: 1, Vaf: 100 }, { id: c.id + ".Q" + i, Icmax: 0.5, Vceo: 50 })));
      c.add(new C.Diode(col, com, { Is: 1e-12, n: 1.2 }, { noLink: true })); }
    c.rt.readout = () => [Qs.map((q, i) => `${i + 1}:${q.currents(c.sim).ic > 0.002 ? "on" : "off"}`).join(" ")]; }
  def({ id: "TPIC6B595", name: "TPIC6B595 power shift register (open drain)", cat: "Motor drivers", phase: 3, sym: "IC", fid: "D", pins: "NC1,VCC,SERIN,DRAIN0,DRAIN1,DRAIN2,DRAIN3,SRCLR,G,GND,GND2,RCK,SRCK,DRAIN4,DRAIN5,DRAIN6,DRAIN7,SEROUT,GND3,NC2",
    desc: "Like a 74HC595 but each output is a DMOS low-side switch: 150 mA continuous, 50 V, R_DS(on) 5 Ω. VCC 4.5–5.5 V. Logic V_IH = 0.85·VCC (4.25 V at 5 V): 3.3 V logic is NOT enough (use a level shifter). G active low enables the drains.",
    build(c) { const S = c.supply("VCC", "GND", { vmin: 4.5, vmax: 7, vop: 5.5 }); ["GND2", "GND3"].forEach((g) => c.add(new C.Resistor(c.n(g), S.gn, 0.01)));
      const F = { vih: (v) => 0.85 * v, vil: (v) => 0.15 * v, name: "V_IH 0.85·VCC" }; const I = ["SERIN", "SRCK", "RCK", "SRCLR", "G"].reduce((m, p) => ((m[p] = c.din(p, "CMOS", S)), (m[p].fam = F), m), {});
      const D = []; for (let i = 0; i < 8; i++) D.push(c.add(new C.Switch(c.n("DRAIN" + i), S.gn, { Ron: 5, Roff: 1e10 }))); const so = c.dout("SEROUT", "CMOS", S); let sr = 0, lat = 0, a = 0, b = 0;
      c.logic((x) => { S.read(x); const r = (p) => I[p].read(x), k = r("SRCK"), l = r("RCK"); if (!r("SRCLR")) sr = 0; else if (k && !a) sr = ((sr << 1) | r("SERIN")) & 0xff; if (l && !b) lat = sr; a = k; b = l;
        let ch = false; const en = S.ok && !r("G"); D.forEach((d, i) => (ch = d.set(en && ((lat >> i) & 1) === 1) || ch)); ch = so.set(S.ok ? (sr >> 7) & 1 : "z") || ch; return ch; });
      c.check(() => D.forEach((d, i) => { if (d.on && Math.abs(d.cur(c.sim)) > 0.15) c.warn("oc" + i, `DRAIN${i} ${(Math.abs(d.cur(c.sim)) * 1000).toFixed(0)} mA above 150 mA`, "danger"); })); } });

  /* ================================================================ Phase 5: power */
  /* linear regulator: Vout = min(Vset, Vin - dropout), current limit, thermal shutdown */
  function ldo(id, name, o) {
    def({ id, name, cat: "Power", phase: 5, sym: "IC", fid: o.fid || "V", pins: o.pins, desc: o.desc, props: o.props,
      build(c) { const vi = c.n(o.vin || "IN"), vo = c.n(o.vout || "OUT"), gn = c.n("GND"); let mode = "reg", tsd = false; const Vset = () => (o.vset ? o.vset(c) : o.V);
        const vs = c.add(new C.VSource(vo, gn, () => (tsd ? 0 : Vset()), { R: o.rout || 0.02, Ilim: o.ilim, id: c.id + ".out" }));
        // input current = output current + Iq: a VCCS on the branch current (stamped into the linear matrix)
        c.add({ lin: (s) => { const k = s.bi(vs.br); if (vi) s.a(vi - 1, k, -1); if (gn) s.a(gn - 1, k, 1); }, links: () => [[vi, vo]], id: c.id });
        c.add(new C.Resistor(vi, gn, (o.vinNom || 5) / o.iq));
        // dropout: when Vin - Vout < Vdo the output follows Vin - Vdo (the voltage source value tracks it)
        vs.V = () => { if (tsd) return 0; const v = c.sim.v(vi) - c.sim.v(gn) - o.vdo(Math.max(0, vs.out ? vs.out(c.sim) : 0)); if (o.en && c.has(o.en) && c.v(o.en) < 1.0) return 0; const vv = Math.min(Vset(), Math.max(0, v)); mode = vv < Vset() - 1e-3 ? "dropout" : "reg"; return vv; };
        const off = thermal(c, id, o.theta, o.tsd, () => Math.max(0, (c.v(o.vin || "IN") - c.v(o.vout || "OUT")) * vs.out(c.sim)) + c.v(o.vin || "IN") * o.iq, o.tauTh || 20);
        c.logic(() => { const t = off(); if (t !== tsd) { tsd = t; return true; } return false; });
        c.check(() => { const vin = c.v(o.vin || "IN") - c.v("GND"); if (vin > o.vinMax) c.warn("ov", `input ${vin.toFixed(1)} V above ${o.vinMax} V`, "danger"); if (mode === "dropout" && vin > 0.5) c.warn("do", `in dropout: input ${vin.toFixed(2)} V is less than ${Vset()} V + ${o.vdo(vs.out(c.sim)).toFixed(2)} V dropout`, "warn"); if (vs.cc) c.warn("il", `current limit ${o.ilim} A`, "danger"); });
        c.rt.readout = () => [`${(c.v(o.vout || "OUT") - c.v("GND")).toFixed(3)} V · ${fmtSI(vs.out(c.sim), "A")}`, `P = ${fmtSI(Math.max(0, (c.v(o.vin || "IN") - c.v(o.vout || "OUT")) * vs.out(c.sim)), "W")}${c.rt.Tj ? ` · T_J ≈ ${c.rt.Tj.toFixed(0)} °C` : ""}`, tsd ? "THERMAL SHUTDOWN" : mode]; } });
  }
  ldo("LM7805", "LM7805 5 V linear regulator (TO-220)", { pins: "IN,GND,OUT", V: 5, vdo: (i) => 1.7 + 0.3 * i, ilim: 2.2, iq: 0.005, vinNom: 12, theta: 65, tsd: 150, vinMax: 35, desc: "5 V ± 4 %, 1.5 A, dropout ≈ 2 V, quiescent 5 mA, input up to 35 V. Dissipation (V_in − 5 V)·I: TO-220 without a heat sink θ_JA ≈ 65 °C/W, so 12 V → 5 V at 0.5 A (3.5 W) reaches ≈ 250 °C and shuts down. Add a heat sink or use a buck converter." });
  ldo("AMS1117-3.3", "AMS1117-3.3 LDO (SOT-223)", { pins: "GND,OUT,IN", V: 3.3, vdo: (i) => 1.0 + 0.25 * i, ilim: 1.1, iq: 0.005, vinNom: 5, theta: 90, tsd: 155, vinMax: 15, desc: "3.3 V, 1 A, dropout 1.1 V at 800 mA (so 5 V in is fine, a 3.7 V Li-ion is not), quiescent 5 mA, θ_JA ≈ 90 °C/W on a small copper area." });
  ldo("AP2112K-3.3", "AP2112K-3.3 LDO (600 mA, SOT-23-5)", { pins: "VIN,GND,EN,NC,VOUT", vin: "VIN", vout: "VOUT", en: "EN", V: 3.3, vdo: (i) => 0.4 * i, ilim: 0.8, iq: 55e-6, vinNom: 5, theta: 250, tsd: 160, vinMax: 6.5, desc: "3.3 V, 600 mA, dropout 250 mV at 600 mA, quiescent 55 µA, input 2.5–6 V. EN high (≥ 1.5 V) turns it on. Small package: θ_JA ≈ 250 °C/W limits it to ≈ 0.5 W." });
  /* averaged switching converters */
  function smps(id, name, o) {
    def({ id, name, cat: "Power", phase: 5, sym: "IC", fid: o.fid || "D", pins: o.pins, desc: o.desc, props: o.props,
      build(c) { const vi = c.n(o.vin), vo = c.n(o.vout), gi = c.n(o.gin), go = c.n(o.gout || o.gin); if (go !== gi) c.add(new C.Resistor(go, gi, 0.005));
        const vs = c.add(new C.VSource(vo, go, () => 0, { R: 0.02, Ilim: o.ilim, id: c.id + ".out" })); let Iin = 0, mode = "";
        vs.V = () => { const vin = c.sim.v(vi) - c.sim.v(gi), V = o.vset(c); if (vin < o.vinMin || (o.en && c.has(o.en) && c.v(o.en) < 1.2)) { mode = "off (input too low or disabled)"; return 0; } const vmax = o.vmax(vin, Math.max(0, vs.out(c.sim))); mode = V > vmax ? "dropout" : "regulating"; return Math.min(V, vmax); };
        const iin = c.add(new C.ISource(vi, gi, () => Iin));
        c.accept(() => { const vin = Math.max(c.v(o.vin) - c.v(o.gin), 0.5), Po = Math.max(0, (c.v(o.vout) - c.v(o.gout || o.gin)) * vs.out(c.sim)), Ploss = o.loss(Po, vs.out(c.sim), vin); Iin = (Po + Ploss) / vin; c.rt.eta = Po / (Po + Ploss + 1e-12); }); void iin;
        c.check(() => { const vin = c.v(o.vin) - c.v(o.gin); if (vin > o.vinMax) c.warn("ov", `input ${vin.toFixed(1)} V above ${o.vinMax} V`, "danger"); if (vs.cc) c.warn("il", `output current limit ${o.ilim} A`, "danger"); });
        c.rt.readout = () => [`${(c.v(o.vout) - c.v(o.gout || o.gin)).toFixed(3)} V · ${fmtSI(vs.out(c.sim), "A")}`, `input ${fmtSI(Iin, "A")} · η ${((c.rt.eta || 0) * 100).toFixed(0)} %`, mode]; } });
  }
  smps("LM2596", "LM2596 buck converter module (adjustable)", { pins: "IN+,IN-,OUT+,OUT-", vin: "IN+", gin: "IN-", vout: "OUT+", gout: "OUT-", props: [{ k: "Vout", label: "Output (trimmer)", unit: "V", def: "5" }], vset: (c) => clamp(c.num("Vout", 5), 1.23, 37), vmax: (vin, i) => vin - 1.2 - 0.25 * i, ilim: 3, vinMin: 4.5, vinMax: 40,
    loss: (Po, i, vin) => 0.12 + 0.16 * i * i + 0.45 * i * (1.2 / Math.max(vin, 1)) + 0.02 * vin, desc: "Averaged model of the 150 kHz buck: V_out = 1.23 V (1 + R2/R1) set by the trimmer, input 4.5–40 V, 3 A, needs ≈ 1.5 V headroom. Input current = P_out/(η V_in): efficiency 75–90 %. Ripple not simulated." });
  smps("TPS54331", "TPS54331 3 A buck (570 kHz)", { pins: "VIN,GND,EN,VOUT,R1,R2", vin: "VIN", gin: "GND", vout: "VOUT", en: "EN", props: [{ k: "R1", label: "R1 (top)", unit: "Ω", def: "10.2k" }, { k: "R2", label: "R2 (bottom)", unit: "Ω", def: "1.96k" }], vset: (c) => 0.8 * (1 + c.num("R1", 10200) / c.num("R2", 1960)), vmax: (vin, i) => 0.98 * vin - 0.08 * i, ilim: 3.5, vinMin: 3.5, vinMax: 28,
    loss: (Po, i, vin) => 0.05 + 0.08 * i * i + 0.01 * vin, desc: "Averaged model: V_out = 0.8 V (1 + R1/R2), V_in 3.5–28 V, 3 A, η ≈ 85–92 %. EN floats high (internal pull-up)." });
  smps("TPS63020", "TPS63020 buck-boost (1.8–5.5 V in)", { pins: "VIN,GND,EN,VOUT,R1,R2", vin: "VIN", gin: "GND", vout: "VOUT", en: "EN", props: [{ k: "R1", label: "R1 (top)", unit: "Ω", def: "560k" }, { k: "R2", label: "R2 (bottom)", unit: "Ω", def: "100k" }], vset: (c) => 0.5 * (1 + c.num("R1", 560e3) / c.num("R2", 1e5)), vmax: () => 5.5, ilim: 2, vinMin: 1.8, vinMax: 5.5,
    loss: (Po, i, vin) => 0.02 + Po * 0.08 * (vin < 2.5 ? 1.5 : 1), desc: "Regulates above or below the input (a Li-ion cell 3.0–4.2 V to a steady 3.3 V). V_out = 0.5 V (1 + R1/R2). 4 A switches: about 2 A out at 3.3 V from a cell, less from 1.8 V. η ≈ 90 %." });
  def({ id: "TP4056", name: "TP4056 Li-ion charger module", cat: "Power", phase: 5, sym: "IC", fid: "V", pins: "IN+,IN-,BAT+,BAT-", props: [{ k: "Rprog", label: "R_PROG", unit: "Ω", def: "1.2k" }],
    desc: "Constant current I = 1200 V / R_PROG (1.2 kΩ → 1 A) then constant voltage 4.2 V ± 1 %; stops at I/10. Trickle (I/10) below 2.9 V. Input 4.5–8 V (USB). Linear charger: the input current equals the charge current, so it dissipates (V_in − V_bat)·I.",
    build(c) { const vi = c.n("IN+"), gi = c.n("IN-"), vb = c.n("BAT+"), gb = c.n("BAT-"); c.add(new C.Resistor(gb, gi, 0.01)); const Ip = () => 1200 / c.num("Rprog", 1200); let done = false, st = "standby", Ie = 0, I = 0;
      const w = 0.002, sg = (z) => 1 / (1 + Math.exp(-z));
      c.add({ nl: true, id: c.id + ".chg", links: () => [], nlStamp: (s, x) => { const v = s.v(vb, x) - s.v(gb, x), z = (4.2 - v) / w, q = sg(z), i0 = Ie * q, d = -Ie * q * (1 - q) / w;
          s.NLs([vi, vb, gb], [i0, -i0, 0], [[0, d, -d], [0, -d, d], [0, 0, 0]], [s.v(vi, x), s.v(vb, x), s.v(gb, x)]); this.limited = false; } });
      c.accept((x) => { const vin = c.sim.v(vi, x) - c.sim.v(gi, x), vbat = c.sim.v(vb, x) - c.sim.v(gb, x); I = Ie * sg((4.2 - vbat) / w);
        if (vin < 4.3 || vin < vbat + 0.08) { Ie = 0; st = "no input"; return; } if (done) { st = "charged"; if (vbat < 4.05) done = false; } else if (vbat > 4.17 && I < Ip() / 10 && c.sim.t > 1e-3) { done = true; st = "charged"; }
        const want = done ? 0 : vbat < 2.9 ? Ip() / 10 : Ip(); if (want !== Ie) { Ie = want; } if (!done) st = vbat < 2.9 ? "trickle" : I > 0.97 * Ie ? "constant current" : "constant voltage"; });
      c.check(() => { const P = Math.max(0, (c.v("IN+") - c.v("BAT+")) * I); if (P > 1.6) c.warn("hot", `dissipating ${P.toFixed(2)} W: the TP4056 reduces the current above 120 °C (thermal regulation)`, "warn"); });
      c.rt.readout = () => [`${st} · ${fmtSI(I, "A")} into the cell`, `CHRG LED ${st.startsWith("const") || st === "trickle" ? "on" : "off"} · STDBY LED ${st === "charged" ? "on" : "off"}`]; } });
  def({ id: "LM74700", name: "LM74700-Q1 ideal diode controller", cat: "Power", phase: 5, sym: "IC", fid: "D", pins: "ANODE,CATHODE,GATE,EN,GND",
    desc: "Drives an external N-MOSFET (source at ANODE, drain at CATHODE) as a diode with only 20 mV forward drop: reverse-polarity protection without the 0.7 V loss. Regulates the gate (charge pump up to ANODE + 11 V) to hold 20 mV; turns off fast when current reverses. EN high to enable.",
    build(c) { const a = c.n("ANODE"), k = c.n("CATHODE"), gt = c.add(new C.Drive(c.n("GATE"), a, { Ron: 2000, V: 0 })); let vg = 0;
      c.accept((x, dt) => { const vf = c.sim.v(a, x) - c.sim.v(k, x), en = !c.has("EN") || c.sim.v(c.n("EN"), x) - c.sim.v(c.n("GND"), x) > 1.2; if (!en || vf < -0.011) vg = 0; else vg = clamp(vg + dt * 2e5 * (vf - 0.02) * 50, 0, 11); gt.V = vg; });
      c.rt.readout = () => [`V_GS ${gt.V.toFixed(1)} V · forward drop ${((c.v("ANODE") - c.v("CATHODE")) * 1000).toFixed(0)} mV`]; } });

  /* ---------------- op-amps, comparator, instrumentation amp */
  /* op-amp: one pole (A0, GBW) integrated implicitly inside the MNA solve, output limited (smoothly) to the swing
     between the rails and to the slew rate per step; output resistance rout */
  class OpAmpCore { constructor(y, p, n, S, o) { this.y = y; this.p = p; this.n = n; this.S = S; this.o = o; this.yn = 0; this.nl = true; this.lo = 0; this.hi = 5; }
    init(s) { this.br = s.branch(); } links() { return [[this.y, this.S.gn]]; }
    bounds(s) { const o = this.o, vcc = s.v(this.S.vn) - s.v(this.S.gn), sr = o.sr * s.h; let lo = o.swL, hi = vcc - o.swH; if (vcc < 1) { lo = 0; hi = 0.001; }
      return [Math.max(lo, this.yn - sr), Math.min(hi, this.yn + sr)]; }
    nlStamp(s, x) { const o = this.o, wp = 2 * Math.PI * o.gbw / o.A0, h = s.h, a = h * wp * o.A0 / (1 + h * wp), b = this.yn / (1 + h * wp);
      const [lo, hi] = this.bounds(s), w = 2e-3, vd = s.v(this.p, x) - s.v(this.n, x), u = a * vd + b;
      const sp = (z) => (z > 30 ? z : Math.log1p(Math.exp(z))), sg = (z) => 1 / (1 + Math.exp(-z));
      let f, f1; if (hi <= lo) { f = lo; f1 = 0; } else { f = lo + w * (sp((u - lo) / w) - sp((u - hi) / w)); f1 = sg((u - lo) / w) - sg((u - hi) / w); }
      const k = s.bi(this.br); s.VB(this.y, this.S.gn, this.br, 0); if (this.p) s.a(k, this.p - 1, -f1 * a); if (this.n) s.a(k, this.n - 1, f1 * a); s.rr(k, f - f1 * u + f1 * b);
      this.limited = false; }
    accept(s, x) { this.yn = s.v(this.y, x) - s.v(this.S.gn, x); }
    acceptDC(s, x) { this.accept(s, x); } }
  function opamp(id, name, o) {
    def({ id, name, cat: "Analog ICs", phase: 5, sym: "IC", fid: o.fid || "V", pins: o.pins, desc: o.desc,
      build(c) { const S = c.supply("V+", "V-", { vmin: o.vmin, vmax: o.vmax, vop: o.vop, iq: o.iq * o.n, vnom: 5 }); const amps = [];
        for (let k = 1; k <= o.n; k++) { const sfx = o.n > 1 ? k : "", inp = c.n("IN" + sfx + "+"), inn = c.n("IN" + sfx + "-"), out = c.n("OUT" + sfx), y = c.sim.node(c.id + ".y" + k);
          c.add(new C.Resistor(inp, inn, 1e12)); c.add(new C.Resistor(inp, S.gn, 1e11)); c.add(new C.Resistor(inn, S.gn, 1e11));
          const core = c.add(new OpAmpCore(y, inp, inn, S, o)); c.add(new C.Resistor(y, out, o.rout)); amps.push({ inp, inn, out, core }); }
        c.check(() => { for (const a of amps) { const vcm = (c.sim.v(a.inp) + c.sim.v(a.inn)) / 2 - c.sim.v(S.gn), vcc = c.sim.v(S.vn) - c.sim.v(S.gn); if (o.cmH != null && vcc > 1 && vcm > vcc - o.cmH + 0.02) c.warn("cm", `input common-mode ${vcm.toFixed(2)} V above V+ − ${o.cmH} V: outside the input range`, "warn"); } });
        c.rt.readout = () => amps.map((a, i) => `OUT${o.n > 1 ? i + 1 : ""} ${(c.sim.v(a.out) - c.sim.v(S.gn)).toFixed(3)} V`); } });
  }
  opamp("LM358", "LM358 dual op-amp (single supply)", { n: 2, pins: "OUT1,IN1-,IN1+,V-,IN2+,IN2-,OUT2,V+", A0: 1e5, gbw: 0.7e6, sr: 0.3e6, rout: 50, swL: 0.005, swH: 1.5, cmH: 1.5, iq: 0.35e-3, vmin: 3, vmax: 32, vop: 30, desc: "Supply 3–32 V. GBW 0.7 MHz, slew 0.3 V/µs, A_VOL 100 dB. Input range and output reach down to the negative rail but only to V+ − 1.5 V: not rail-to-rail (at 5 V the output tops out near 3.5 V)." });
  opamp("MCP6002", "MCP6002 dual rail-to-rail op-amp", { n: 2, pins: "OUT1,IN1-,IN1+,V-,IN2+,IN2-,OUT2,V+", A0: 1.1e5, gbw: 1e6, sr: 0.6e6, rout: 100, swL: 0.025, swH: 0.025, cmH: -0.3, iq: 0.1e-3, vmin: 1.8, vmax: 7, vop: 6, desc: "1.8–6 V, GBW 1 MHz, slew 0.6 V/µs, rail-to-rail input and output (within 25 mV): a good match for 3.3 V ADCs." });
  opamp("TL072", "TL072 dual JFET op-amp (±15 V audio)", { n: 2, pins: "OUT1,IN1-,IN1+,V-,IN2+,IN2-,OUT2,V+", A0: 2e5, gbw: 3e6, sr: 13e6, rout: 50, swL: 1.5, swH: 1.5, cmH: 0.5, iq: 1.4e-3, vmin: 7, vmax: 36, vop: 36, desc: "Split supply ±3.5 to ±18 V (V+ to +15 V, V− to −15 V, GND in the middle). GBW 3 MHz, slew 13 V/µs, tiny input current (JFET). The output stays ≈ 1.5 V from each rail, and the input must stay ≥ 4 V above V−: not for 5 V single-supply use." });
  opamp("LM324", "LM324 quad op-amp (single supply)", { n: 4, pins: "OUT1,IN1-,IN1+,V+,IN2+,IN2-,OUT2,OUT3,IN3-,IN3+,V-,IN4+,IN4-,OUT4", A0: 1e5, gbw: 1.2e6, sr: 0.5e6, rout: 50, swL: 0.005, swH: 1.5, cmH: 1.5, iq: 0.18e-3, vmin: 3, vmax: 32, vop: 30, desc: "Four LM358-type amplifiers in one package (V− is GND for single supply). Supply 3–32 V, input and output down to GND, output up to V+ − 1.5 V." });
  def({ id: "LM393", name: "LM393 dual comparator (open collector)", cat: "Analog ICs", phase: 5, sym: "IC", fid: "V", pins: "OUT1,IN1-,IN1+,GND,IN2+,IN2-,OUT2,VCC",
    desc: "Output transistor pulls low when IN− > IN+; otherwise open: it needs a pull-up resistor (to any voltage up to 36 V, so it also level-shifts). Supply 2–36 V, input range to VCC − 1.5 V, sinks 6 mA (V_OL 0.25 V at 4 mA). Response ≈ 1.3 µs.",
    build(c) { const S = c.supply("VCC", "GND", { vmin: 2, vmax: 36, vop: 36, iq: 0.4e-3, vnom: 5 }); const k = [1, 2].map((i) => ({ p: c.n("IN" + i + "+"), m: c.n("IN" + i + "-"), o: c.add(new C.Switch(c.n("OUT" + i), S.gn, { Ron: 60, Roff: 1e11 })) }));
      k.forEach((q) => { c.add(new C.Resistor(q.p, S.gn, 1e11)); c.add(new C.Resistor(q.m, S.gn, 1e11)); c.cross(q.p, () => [c.sim.v(q.m)]); });
      c.logic((x) => { S.read(x); let ch = false; for (const q of k) ch = q.o.set(S.ok && c.sim.v(q.m, x) > c.sim.v(q.p, x)) || ch; return ch; }); } });
  def({ id: "INA826", name: "INA826 instrumentation amplifier", cat: "Analog ICs", phase: 5, sym: "IC", fid: "V", pins: "-IN,RG1,RG2,+IN,V-,REF,OUT,V+",
    desc: "Three-op-amp in-amp: gain G = 1 + 49.4 kΩ/R_G (resistor between RG1 and RG2; none = gain 1). Output = G (V+IN − V−IN) + V_REF, rail-to-rail output (within 0.1 V), supply 2.7–36 V. For bridges, thermocouples, current shunts.",
    build(c) { const S = c.supply("V+", "V-", { vmin: 2.7, vmax: 40, vop: 36, iq: 0.2e-3, vnom: 5 }); const ip = c.n("+IN"), im = c.n("-IN"), g1 = c.n("RG1"), g2 = c.n("RG2"), ref = c.n("REF"), out = c.n("OUT");
      const a1 = c.sim.node(c.id + ".a1"), a2 = c.sim.node(c.id + ".a2"), x1 = c.sim.node(c.id + ".x1"), x2 = c.sim.node(c.id + ".x2"), y = c.sim.node(c.id + ".y");
      c.add(new C.Resistor(ip, S.gn, 1e10)); c.add(new C.Resistor(im, S.gn, 1e10));
      c.add(new C.Nullor(a1, ip, g1)); c.add(new C.Nullor(a2, im, g2)); c.add(new C.Resistor(a1, g1, 24.7e3)); c.add(new C.Resistor(a2, g2, 24.7e3));
      // difference stage (gain 1): y = a1 - a2 + ref
      c.add(new C.Resistor(a2, x2, 1e4)); c.add(new C.Resistor(x2, y, 1e4)); c.add(new C.Resistor(a1, x1, 1e4)); c.add(new C.Resistor(x1, ref, 1e4)); c.add(new C.Nullor(y, x1, x2));
      const d = c.add(new C.Drive(out, S.gn, { Ron: 20, V: 0 })); c.accept((x) => { S.read(x); d.V = clamp(c.sim.v(y, x) - c.sim.v(S.gn, x), 0.1, S.vcc - 0.1); });
      c.rt.readout = () => [`OUT ${(c.sim.v(out) - c.sim.v(S.gn)).toFixed(4)} V`]; } });
  /* ---------------- current sensors and optocouplers */
  function hallI(id, name, o) {
    def({ id, name, cat: "Sensors", phase: 5, sym: "IC", fid: o.fid || "V", pins: "IP+,IP-,VCC,GND,VIOUT", desc: o.desc + " Set 'External current' to test it without wiring a load.",
      props: [{ k: "iext", label: "External current", unit: "A", def: "0", env: true, min: -1.2 * o.ipk, max: 1.2 * o.ipk, step: 0.01 }],
      build(c) { const S = c.supply("VCC", "GND", { vmin: 4.5, vmax: 8, vop: 5.5, iq: 0.01, vnom: 5 }); const sh = c.add(new C.Resistor(c.n("IP+"), c.n("IP-"), o.rp)); const d = c.add(new C.Drive(c.n("VIOUT"), S.gn, { Ron: 100, V: 2.5 }));
        const iT = () => sh.cur(c.sim) + c.num("iext", 0); c.rt.env = () => { c.sim.dirty = true; };
        c.accept((x) => { S.read(x); const i = iT(); d.V = S.ok ? clamp(S.vcc / 2 + o.sens * i * S.vcc / 5, 0.05, S.vcc - 0.05) : 0; });
        c.check(() => { const i = iT(); if (Math.abs(i) > o.ipk) c.warn("rng", `${i.toFixed(1)} A beyond the ±${o.ipk} A range: the output saturates`, "warn"); });
        c.rt.readout = () => [`I = ${fmtSI(iT(), "A")}${c.num("iext", 0) ? ` (${fmtSI(c.num("iext", 0), "A")} external)` : ""} → ${d.V.toFixed(3)} V`]; } });
  }
  hallI("ACS712-05B", "ACS712 ±5 A Hall current sensor", { rp: 1.2e-3, sens: 0.185, ipk: 5, desc: "Isolated (2.1 kV) Hall sensor in the current path (1.2 mΩ). V_OUT = VCC/2 + 185 mV/A (ratiometric, 5 V supply). Read it with an ADC: at 3.3 V ADCs, divide the output." });
  hallI("ACS723-05AB", "ACS723 ±5 A Hall current sensor", { rp: 0.65e-3, sens: 0.4, ipk: 5, desc: "0.65 mΩ conductor, 400 mV/A at 5 V around VCC/2, 80 kHz bandwidth, 2.4 kV isolation." });
  def({ id: "PC817", name: "PC817 optocoupler", cat: "Analog ICs", phase: 5, sym: "IC", fid: "V", pins: "A,K,E,C", props: [{ k: "ctr", label: "Current transfer ratio", unit: "%", def: "100" }],
    desc: "Infrared LED (V_F ≈ 1.2 V at 20 mA, 50 mA max) lights a phototransistor: I_C ≈ CTR × I_F (CTR 50–600 %, rank dependent) until it saturates (V_CE(sat) 0.1–0.2 V). 5 kV isolation, ≈ 4 µs response.",
    build(c) { const d = c.add(new C.Diode(c.n("A"), c.n("K"), { Is: 1e-16, n: 1.6, Rs: 1 }, { id: c.id, Imax: 0.05 })); const col = c.n("C"), em = c.n("E"); let ic = 0;
      const g = c.add({ nl: true, id: c.id + ".pt", links: () => [[col, em]], nlStamp: (s, x) => { const v = s.v(col, x) - s.v(em, x), I = v >= 0 ? ic * (1 - Math.exp(-v / 0.08)) : ic * v / 0.08, gd = (v >= 0 ? ic * Math.exp(-v / 0.08) / 0.08 : ic / 0.08) + 1e-9; s.G(col, em, gd); s.I(col, em, I - gd * v); } });
      c.accept(() => { ic = Math.max(0, d.cur(c.sim)) * c.num("ctr", 100) / 100; }); void g; c.rt.readout = () => [`I_F ${fmtSI(d.cur(c.sim), "A")} → I_C up to ${fmtSI(ic, "A")}`]; } });
  def({ id: "6N137", name: "6N137 high-speed optocoupler (10 Mbit/s)", cat: "Analog ICs", phase: 5, sym: "IC", fid: "D", pins: "NC,A,K,NC2,GND,VO,VE,VCC",
    desc: "LED input (threshold I_F ≈ 5 mA, use 7.5–10 mA) switches an open-collector output low (pull-up needed, 350 Ω–4 kΩ). VE high (or open) enables. VCC 4.5–5.5 V. For isolated UART, CAN, PWM.",
    build(c) { const S = c.supply("VCC", "GND", { vmin: 4.5, vmax: 7, vop: 5.5, iq: 0.007, vnom: 5 }); const d = c.add(new C.Diode(c.n("A"), c.n("K"), { Is: 1e-16, n: 1.6, Rs: 2 }, { id: c.id })); const o = c.add(new C.Switch(c.n("VO"), S.gn, { Ron: 25, Roff: 1e11 }));
      c.add(new C.Resistor(c.n("VE"), S.vn, 20e3));
      c.logic((x) => { S.read(x); const on = S.ok && d.cur(c.sim) > 0.005 && c.sim.v(c.n("VE"), x) - c.sim.v(S.gn, x) > 2; return o.set(on); }); } });

  /* ================================================================ sensors without a bus */
  const motorOf = (c, rts) => { const want = c.p.shaft; const all = Object.values(rts).filter((r) => r.angle && r.ref !== c.id); return (want && rts[want]) || all[0] || null; };
  def({ id: "ENC", name: "Quadrature encoder (A/B/Z)", cat: "Sensors", sym: "IC", fid: "V", pins: "A,B,Z,VCC,GND", props: [{ k: "ppr", label: "Lines per revolution (PPR)", def: "12" }, { k: "shaft", label: "On the shaft of (part ref)", def: "" }, { k: "pos", label: "Motor shaft (before gearbox)", def: true, bool: true }, { k: "oc", label: "Open collector (needs pull-ups)", def: false, bool: true }, { k: "rpm", label: "Hand spin (no motor)", unit: "rpm", def: "0", env: true, min: -600, max: 600, step: 1 }],
    desc: "Set 'On the shaft of' to a motor, or leave it empty and turn it yourself: the Hand spin slider, or ⟲ / ⟳ for one line at a time. Two channels 90° apart: A leads B in one direction, lags in the other; 4 × PPR counts per turn with ×4 decoding; Z once per turn. Magnetic motor encoders are ≈ 12 PPR on the motor shaft (× gear ratio at the output); optical encoders 100–2500 PPR. Fast edges are counted exactly even when the solver takes larger steps.",
    build(c) { const S = c.supply("VCC", "GND", { vmin: 2.7, vmax: 6, vop: 5.5, iq: 0.005, vnom: 5 }); const oc = c.p.oc === true || c.p.oc === "true"; const O = ["A", "B", "Z"].map((p) => c.dout(p, "CMOS", S, { od: oc, imax: 0.02 })); let m = null, last = 0, cnt0 = null, thH = 0;
      const ppr = () => Math.max(1, Math.round(c.num("ppr", 12))), ang = () => { if (!m) return thH; const a = m.angle(); const mo = m.motor; return c.p.pos !== false && c.p.pos !== "false" && mo ? mo.th : a; }, wsp = () => { if (!m) return c.num("rpm", 0) * 2 * Math.PI / 60; const mo = m.motor; return c.p.pos !== false && c.p.pos !== "false" && mo ? mo.w : m.speed ? m.speed() : 0; };
      c.rt.link = (rts) => { m = motorOf(c, rts); };
      c.rt.count = () => Math.floor(ang() / (2 * Math.PI) * ppr() * 4);   // exact x4 count (hardware counters read this)
      // outputs at the time being solved (the shaft angle is advanced from the last accepted step, so an edge appears in the step it happens in)
      c.logic((x, t) => { S.read(); const th = ang() + wsp() * Math.max(0, (t != null ? t : c.sim.t) - c.sim.t), q = Math.floor(th / (2 * Math.PI) * ppr() * 4), ph = ((q % 4) + 4) % 4, A = ph === 1 || ph === 2 ? 1 : 0, B = ph >= 2 ? 1 : 0, Z = ((q % (4 * ppr())) + 4 * ppr()) % (4 * ppr()) === 0 ? 1 : 0;
        let ch = O[0].set(A) | O[1].set(B); ch = O[2].set(Z) || ch; O.forEach((o) => (o.enc = c.rt)); return ch; });
      c.event((t) => { const w = Math.abs(wsp()); if (w < 1e-6) return Infinity; const dth = 2 * Math.PI / (4 * ppr()), rate = w / dth; if (rate > 2e4) return t + 1 / 2e4; const a = ang() / dth, frac = wsp() > 0 ? Math.ceil(a + 1e-9) - a : a - Math.floor(a - 1e-9); return t + Math.max(frac, 1e-3) / rate * 1.0001; });
      c.accept((x, dt) => { if (!m) thH += wsp() * dt; });
      c.rt.env = () => { c.sim.dirty = true; }; c.rt.turn = (dir) => { if (m) return; thH += dir * 2 * Math.PI / ppr(); c.sim.dirty = true; };
      c.rt.readout = () => [`count ${c.rt.count()} (×4) · ${(wsp() * 60 / 2 / Math.PI).toFixed(0)} rpm ${m ? "at the encoder" : "by hand (no motor)"}`]; void last; void cnt0; } });
  def({ id: "SLOTENC", name: "Optical slot sensor + 20-slot disc (LM393 module)", cat: "Sensors", sym: "IC", fid: "D", pins: "VCC,GND,DO,AO", props: [{ k: "slots", label: "Slots", def: "20" }, { k: "shaft", label: "On the shaft of (part ref)", def: "" }, { k: "rpm", label: "Hand spin (no motor)", unit: "rpm", def: "0", env: true, min: -600, max: 600, step: 1 }],
    desc: "Infrared beam through a slotted disc (HC-020K / FC-03 style): DO goes high while a vane blocks the beam (comparator with pull-up), AO is the analog phototransistor level. Count pulses per second ÷ slots = revolutions per second. Single channel: no direction.",
    build(c) { const S = c.supply("VCC", "GND", { vmin: 3.3, vmax: 6, vop: 5.5, iq: 0.015, vnom: 5 }); const d = c.dout("DO", "CMOS", S, { ron: 1000, ronL: 50 }), a = c.add(new C.Drive(c.n("AO"), S.gn, { Ron: 10e3, V: 0 })); let m = null;
      c.rt.link = (rts) => { m = motorOf(c, rts); }; let thH = 0; const angle = () => (m ? m.angle() : thH), speed = () => (m ? (m.speed ? m.speed() : 0) : c.num("rpm", 0) * 2 * Math.PI / 60);
      const n = () => Math.max(1, Math.round(c.num("slots", 20))), ph = () => ((angle() / (2 * Math.PI) * n()) % 1 + 1) % 1 + (m || thH || c.num("rpm", 0) ? 0 : 0.25);
      c.rt.count = () => Math.floor(angle() / (2 * Math.PI) * n() * 2);
      c.accept((x, dt) => { if (!m) thH += speed() * dt; }); c.rt.env = () => { c.sim.dirty = true; }; c.rt.turn = (dir) => { if (m) return; thH += dir * Math.PI / n(); c.sim.dirty = true; };
      c.rt.readout = () => [`${c.rt.count()} edges · ${(speed() * 60 / 2 / Math.PI).toFixed(0)} rpm ${m ? "" : "by hand"}`];
      c.logic(() => { S.read(); const blk = ph() > 0.5 ? 1 : 0; a.V = S.vcc * (blk ? 0.9 : 0.1); return d.set(blk); });
      c.event((t) => { const w = Math.abs(speed()); if (w < 1e-6) return Infinity; return t + Math.min(0.5 / n() * 2 * Math.PI / w, 1); }); } });
  def({ id: "A3144", name: "A3144 Hall switch (unipolar)", cat: "Sensors", sym: "IC", fid: "D", pins: "VCC,GND,OUT", props: [{ k: "B", label: "Magnetic field (south +)", unit: "G", def: "0", env: true, min: -600, max: 600 }],
    desc: "Open-collector output pulls low when a south pole gives B > B_OP (≈ 350 G max, typ. 250 G), releases below B_RP (≈ 50 G min). Needs a pull-up (10 kΩ). Supply 4.5–24 V.",
    build(c) { const S = c.supply("VCC", "GND", { vmin: 4.5, vmax: 28, vop: 24, iq: 0.004, vnom: 5 }); const o = c.add(new C.Switch(c.n("OUT"), S.gn, { Ron: 40, Roff: 1e11 })); let on = false;
      c.logic((x) => { S.read(x); const B = c.num("B", 0); if (!on && B > 250) on = true; else if (on && B < 150) on = false; return o.set(on && S.ok); }); c.rt.env = () => { c.sim.dirty = true; }; c.rt.readout = () => [on ? "magnet detected (OUT low)" : "no magnet (OUT open)"]; } });
  def({ id: "SS49E", name: "SS49E linear Hall sensor", cat: "Sensors", sym: "IC", fid: "D", pins: "VCC,GND,OUT", props: [{ k: "B", label: "Magnetic field", unit: "G", def: "0", env: true, min: -1000, max: 1000 }],
    desc: "V_OUT = VCC/2 + 1.4 mV/G × B (at 5 V, ratiometric), range ±1000 G, supply 2.7–6.5 V. For current, position and magnet-strength measurement.",
    build(c) { const S = c.supply("VCC", "GND", { vmin: 2.7, vmax: 7, vop: 6.5, iq: 0.006, vnom: 5 }); const d = c.add(new C.Drive(c.n("OUT"), S.gn, { Ron: 50, V: 0 })); c.accept((x) => { S.read(x); d.V = S.ok ? clamp(S.vcc / 2 + 0.0014 * c.num("B", 0) * S.vcc / 5, 0.86 * S.vcc / 5, S.vcc - 0.86 * S.vcc / 5) : 0; }); } });
  def({ id: "PIR", name: "HC-SR501 PIR motion sensor", cat: "Sensors", sym: "IC", fid: "D", pins: "VCC,OUT,GND", props: [{ k: "motion", label: "Someone moving", def: false, env: true, bool: true }, { k: "hold", label: "Hold time (Tx pot)", unit: "s", def: "3" }, { k: "warm", label: "Warm-up after power-on", unit: "s", def: "1" }],
    desc: "Pyroelectric sensor with a BISS0001 controller: OUT goes to 3.3 V for the hold time (5–300 s on the real pot) after motion; retriggers in H mode. Supply 4.5–20 V (onboard 3.3 V regulator), so its 3.3 V output suits both 3.3 V and 5 V boards. Real modules need ≈ 60 s to settle after power-on.",
    build(c) { const S = c.supply("VCC", "GND", { vmin: 4.5, vmax: 20, vop: 20, iq: 65e-6, vnom: 5 }); const d = c.add(new C.Drive(c.n("OUT"), S.gn, { Ron: 1000, V: 0 })); let until = -1, on0 = null;
      c.logic((x, t) => { S.read(x); if (S.ok && on0 == null) on0 = t; if (!S.ok) on0 = null; if (S.ok && t - on0 > c.num("warm", 1) && (c.p.motion === true || c.p.motion === "true")) until = t + c.num("hold", 3); const v = S.ok && t < until ? 3.3 : 0; const ch = v !== d.V; d.V = v; return ch; });
      c.event((t) => (until > t ? until : t + 0.05)); c.rt.readout = () => [c.sim.t < until ? "OUT high (motion)" : "OUT low"]; } });
  def({ id: "HCSR04", name: "HC-SR04 ultrasonic distance sensor", cat: "Sensors", sym: "IC", fid: "V", pins: "VCC,TRIG,ECHO,GND", props: [{ k: "d", label: "Distance to target", unit: "cm", def: "50", env: true, min: 2, max: 400 }],
    desc: "A ≥ 10 µs pulse on TRIG sends eight 40 kHz cycles; ECHO then goes high for the round trip: t = 2d / 343 m/s (58 µs per cm). Range 2–400 cm. VCC 5 V and ECHO is a 5 V signal: use a divider (1 k / 2 k) on 3.3 V boards (or the 3–5.5 V HC-SR04P).",
    build(c) { const S = c.supply("VCC", "GND", { vmin: 4.5, vmax: 5.5, vop: 5.5, iq: 0.002, vnom: 5 }); const tr = c.din("TRIG", "TTL", S), ec = c.dout("ECHO", "CMOS", S, { imax: 0.02 }); let tHi = null, t1 = -1, t2 = -1, lt = 0;
      c.logic((x, t) => { S.read(x); const v = tr.read(x); if (v && !lt) tHi = t; if (!v && lt && tHi != null && t - tHi >= 9e-6 && t > t2) { t1 = t + 460e-6; t2 = t1 + 2 * c.num("d", 50) / 100 / 343; } lt = v; return ec.set(S.ok ? (t >= t1 && t < t2 ? 1 : 0) : "z"); });
      c.event((t) => (t < t1 ? t1 : t < t2 ? t2 : Infinity)); c.rt.readout = () => [`target ${c.num("d", 50)} cm → echo ${(2 * c.num("d", 50) / 100 / 343 * 1e6).toFixed(0)} µs`]; } });
  def({ id: "ADXL335", name: "ADXL335 analog 3-axis accelerometer", cat: "Sensors", sym: "IC", fid: "D", pins: "VCC,GND,XOUT,YOUT,ZOUT", props: [{ k: "pitch", label: "Pitch", unit: "°", def: "0", env: true, min: -180, max: 180 }, { k: "roll", label: "Roll", unit: "°", def: "0", env: true, min: -180, max: 180 }, { k: "shake", label: "Shake amplitude", unit: "g", def: "0", env: true, min: 0, max: 3, step: 0.05 }],
    desc: "Ratiometric outputs: 0 g = VCC/2, sensitivity 0.1·VCC per g (300 mV/g at 3 V), ±3 g, supply 1.8–3.6 V. Each output has 32 kΩ inside: a capacitor to ground sets the bandwidth (f = 5 µF / C Hz). Tilt from gravity: a_x = −sin(pitch), a_y = sin(roll)cos(pitch), a_z = cos(roll)cos(pitch).",
    build(c) { const S = c.supply("VCC", "GND", { vmin: 1.8, vmax: 3.6, vop: 3.6, iq: 350e-6, vnom: 3 }); const ax = ["XOUT", "YOUT", "ZOUT"].map((p) => c.add(new C.Drive(c.n(p), S.gn, { Ron: 32e3, V: 0 })));
      c.accept((x) => { S.read(x); const D = Math.PI / 180, pi = c.num("pitch", 0) * D, ro = c.num("roll", 0) * D, sh = c.num("shake", 0) * Math.sin(2 * Math.PI * 5 * c.sim.t); const g = [-Math.sin(pi) + sh, Math.sin(ro) * Math.cos(pi), Math.cos(ro) * Math.cos(pi)];
        ax.forEach((d, i) => (d.V = S.ok ? clamp(S.vcc / 2 + 0.1 * S.vcc * g[i], 0.05, S.vcc - 0.05) : 0)); }); c.event((t) => (c.num("shake", 0) > 0 ? t + 0.005 : Infinity)); } });
  def({ id: "LOADCELL", name: "Load cell (full bridge)", cat: "Sensors", sym: "IC", fid: "V", pins: "E+,E-,A+,A-", props: [{ k: "cap", label: "Capacity", unit: "kg", def: "5" }, { k: "mvv", label: "Rated output", unit: "mV/V", def: "1.0" }, { k: "kg", label: "Load", unit: "kg", def: "0", env: true, min: 0, max: 10, step: 0.01 }],
    desc: "Four 1 kΩ strain gauges: differential output (A+ − A−) = (rated mV/V) × excitation × load/capacity (≈ 1 mV/V at full load: 5 mV with 5 V excitation). Too small for an MCU ADC: use the HX711 (gain 128) or an in-amp.",
    build(c) { const R = 1000, ep = c.n("E+"), em = c.n("E-"), ap = c.n("A+"), am = c.n("A-"); const r = [c.add(new C.Resistor(ep, ap, R)), c.add(new C.Resistor(ap, em, R)), c.add(new C.Resistor(ep, am, R)), c.add(new C.Resistor(am, em, R))];
      const env = () => { const e = 2 * c.num("mvv", 1) / 1000 * c.num("kg", 0) / c.num("cap", 5); r[0].R = R * (1 - e); r[3].R = R * (1 - e); r[1].R = R * (1 + e); r[2].R = R * (1 + e); c.sim.dirty = true; }; env(); c.rt.env = env;
      c.rt.readout = () => [`A+ − A− = ${((c.v("A+") - c.v("A-")) * 1000).toFixed(3)} mV`]; } });
  def({ id: "LDR", name: "Light-dependent resistor (GL5528)", cat: "Sensors", sym: "LDR", pins: "1,2", fid: "D", props: [{ k: "lux", label: "Light", unit: "lux", def: "100", env: true, min: 0.1, max: 10000, log: true }],
    desc: "CdS photoresistor: ≈ 10–20 kΩ at 10 lux, ≈ 1 MΩ in the dark, R ≈ R₁₀ (E/10 lux)^−0.7. Use it in a divider with 10 kΩ.",
    build(c) { const r = c.add(new C.Resistor(c.n("1"), c.n("2"), 1e4)); const env = () => { r.R = Math.min(1e6, 15e3 * Math.pow(Math.max(c.num("lux", 100), 0.01) / 10, -0.7)); c.sim.dirty = true; }; env(); c.rt.env = env; c.rt.readout = () => [`R = ${fmtSI(r.R, "Ω")}`]; } });
  def({ id: "NTC", name: "NTC thermistor 10 kΩ (B 3950)", cat: "Sensors", sym: "NTC", pins: "1,2", fid: "V", props: [{ k: "T", label: "Temperature", unit: "°C", def: "25", env: true, min: -40, max: 125 }],
    desc: "R = 10 kΩ · exp(B (1/T − 1/298.15 K)), B = 3950 K. In a divider with 10 kΩ: invert with the B-equation (or Steinhart–Hart) in code.",
    build(c) { const r = c.add(new C.Resistor(c.n("1"), c.n("2"), 1e4)); const env = () => { const T = c.num("T", 25) + 273.15; r.R = 1e4 * Math.exp(3950 * (1 / T - 1 / 298.15)); c.sim.dirty = true; }; env(); c.rt.env = env; c.rt.readout = () => [`R = ${fmtSI(r.R, "Ω")}`]; } });
  def({ id: "JOY", name: "Joystick module (2 pots + button)", cat: "Input", sym: "IC", fid: "V", pins: "GND,+5V,VRX,VRY,SW", props: [{ k: "x", label: "X", unit: "%", def: "50", env: true, min: 0, max: 100 }, { k: "y", label: "Y", unit: "%", def: "50", env: true, min: 0, max: 100 }, { k: "sw", label: "Pressed", def: false, env: true, bool: true }],
    desc: "Two 10 kΩ potentiometers (centre = half supply) and a push switch to GND (use a pull-up). Power it from 3.3 V on 3.3 V boards so the outputs stay within the ADC range.",
    build(c) { const v = c.n("+5V"), g = c.n("GND"); const mk = (p) => [c.add(new C.Resistor(v, c.n(p), 5e3)), c.add(new C.Resistor(c.n(p), g, 5e3))]; const X = mk("VRX"), Y = mk("VRY"); const s = c.add(new C.Switch(c.n("SW"), g, { Ron: 1 }));
      const env = () => { const f = (q, k) => { const a = clamp(c.num(k, 50) / 100, 0.002, 0.998); q[0].R = 1e4 * (1 - a); q[1].R = 1e4 * a; }; f(X, "x"); f(Y, "y"); s.set(c.p.sw === true || c.p.sw === "true"); c.sim.dirty = true; }; env(); c.rt.env = env; } });
  def({ id: "KY040", name: "KY-040 rotary encoder (detents + push)", cat: "Input", sym: "IC", fid: "D", pins: "GND,+,SW,DT,CLK", props: [{ k: "det", label: "Knob position", unit: "detents", def: "0", env: true, min: -40, max: 40, step: 1 }], desc: "Mechanical encoder, 20 detents per turn: each detent makes a full quadrature cycle on CLK/DT (with 10 kΩ pull-ups on the module, contact bounce ≈ 1 ms). SW to GND when pressed. Use the ↻ / ↺ buttons while running.",
    build(c) { const v = c.n("+"), g = c.n("GND"); ["CLK", "DT"].forEach((p) => c.add(new C.Resistor(c.n(p), v, 1e4))); const a = c.add(new C.Switch(c.n("CLK"), g, { Ron: 1 })), b = c.add(new C.Switch(c.n("DT"), g, { Ron: 1 })), sw = c.add(new C.Switch(c.n("SW"), g, { Ron: 1 }));
      const q = []; let pos = 0; const seq = [[0, 0], [1, 0], [1, 1], [0, 1]];   // [CLK closed, DT closed]
      c.rt.turn = (dir) => { const t0 = Math.max(c.sim.t, q.length ? q[q.length - 1][0] : 0); for (let k = 1; k <= 4; k++) { const s = dir > 0 ? seq[k % 4] : seq[(4 - k) % 4]; q.push([t0 + k * 2e-3, s]); } pos += dir; };
      c.rt.press = (on) => { sw.set(on); };
      c.event(() => (q.length ? q[0][0] : Infinity)); c.logic((x, t) => { let ch = false; while (q.length && q[0][0] <= t + 1e-12) { const [, s] = q.shift(); ch = a.set(!!s[0]) || ch; ch = b.set(!!s[1]) || ch; } return ch; });
      // the slider turns the knob one detent at a time to the position set (2 ms per quadrature step, as a quick hand)
      c.rt.env = () => { let k = Math.round(c.num("det", 0)) - pos; while (k) { c.rt.turn(Math.sign(k)); k -= Math.sign(k); } c.sim.dirty = true; };
      const turn0 = c.rt.turn; c.rt.turn = (dir) => { turn0(dir); c.p.det = String(pos); };
      c.rt.isKnob = true; c.rt.readout = () => [`${pos} detents`]; } });
})(FS);
if (typeof module !== "undefined") module.exports = FS;
