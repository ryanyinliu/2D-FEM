/* Copyright (c) 2026 Ryan Liu. All rights reserved. Multiphysics Studio Student - proprietary; see LICENSE.md.
   Copying, redistributing or reselling this file or the app is prohibited without written permission. */
/* circmore.js - more Circuit Lab parts: hobby sensors you actuate by setting what they sense (force, bend, moisture,
   gas, flame, rain, sound, reflection, IR remote keys, thermocouple temperature, tilt, magnet, liquid level), outputs
   and actuators (RGB LED, 7-segment display, active buzzer, solenoid, fan with tachometer, vibration motor, relay
   module) and basic electronics (fuse, bridge rectifier, transformer, LM317, photodiode, CD4017 counter, LM35).
   Every part is a working model in the simulator; tests/circuit.js runs each one. */
var FS = (typeof FS !== "undefined") ? FS : {};
(function (FS) {
  "use strict";
  const C = FS.Circuit, P = FS.CircParts, B = FS.CircBus, def = P.def, fmtSI = P.fmtSI, clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
  const ledIs = (vf) => 0.02 / Math.exp((vf - 0.04) / (2 * C.VT0));
  const on = (v) => v === true || v === "true";

  /* ================================================================ sensors */
  /* two-terminal variable resistors */
  function varR(id, name, prop, Rof, desc, o = {}) {
    def({ id, name, cat: "Sensors", sym: "VR", pins: "1,2", fid: "V", props: [prop], desc,
      build(c) { const r = c.add(new C.Resistor(c.n("1"), c.n("2"), 1e4)), K = {}; for (const [k, [v, label, unit]] of Object.entries(o.k || {})) K[k] = c.g(k, v, label, unit); const env = () => { r.R = clamp(Rof(c.num(prop.k, +prop.def), K), 1, 1e9); c.sim.dirty = true; }; env(); c.rt.env = env;
        c.rt.readout = () => [`R = ${fmtSI(r.R, "Ω")}${o.extra ? " · " + o.extra(c) : ""}`]; } });
  }
  varR("FSR402", "Force-sensing resistor (FSR 402)", { k: "F", label: "Force pressing on it", unit: "N", def: "0", env: true, min: 0, max: 20, step: 0.05 },
    (F, K) => (F < K.F0 ? K.Ro : K.R1 * Math.pow(F, -K.a)), "Polymer film whose resistance falls as you press: above 10 MΩ untouched, ≈ 6 kΩ at 1 N, ≈ 1 kΩ at 10 N (R ∝ F^−0.78). Put it in a divider with 10 kΩ and read it with an ADC.", { k: { R1: [6000, "Resistance at 1 N", "Ω"], a: [0.78, "Slope (R ∝ F^−a)"], F0: [0.05, "Actuation force", "N"], Ro: [10e6, "Resistance when not pressed", "Ω"] } });
  varR("FLEX", "Flex sensor 2.2\"", { k: "ang", label: "Bend angle", unit: "°", def: "0", env: true, min: 0, max: 90, step: 1 },
    (a, K) => K.R0 + (K.R90 - K.R0) / 90 * a, "Resistive strip: 25 kΩ flat, rising ≈ 0.55 kΩ per degree (≈ 75 kΩ at 90°). Use a divider with 47 kΩ.", { k: { R0: [25e3, "Flat resistance", "Ω"], R90: [74500, "Resistance at 90°", "Ω"] } });

  /* comparator modules (LM393 board with a trimmer): AO analog level, DO goes LOW when the threshold is crossed */
  function cmpMod(id, name, prop, frac, desc, o = {}) {
    def({ id, name, cat: "Sensors", sym: "IC", fid: "V", pins: "VCC,GND,DO,AO", props: [prop, { k: "thr", label: "Trimmer threshold (of VCC)", unit: "%", def: String(o.thr || 50), env: true, min: 5, max: 95, step: 1 }], desc: desc + " DO is pulled up by 10 kΩ and goes LOW (and the board's LED lights) when the threshold is crossed. Supply 3.3–5 V.",
      build(c) { const S = c.supply("VCC", "GND", { vmin: 3, vmax: 6, vop: 5.5, iq: o.iq || 0.004, vnom: 5 }); if (o.heater) c.add(new C.Resistor(c.n("VCC"), c.n("GND"), c.g("Rh", o.heater, "Heater resistance", "Ω")));
        const a = c.add(new C.Drive(c.n("AO"), S.gn, { Ron: c.g("Ra", 1000, "AO output resistance", "Ω"), V: 0 })), d = c.dout("DO", "CMOS", S, { ron: 10e3, ronL: 50 }); let act = false; const K = {}; for (const [k, [v, label, unit]] of Object.entries(o.k || {})) K[k] = c.g(k, v, label, unit);
        const f = () => clamp(frac(c.num(prop.k, +prop.def), c, K), 0, 1);
        c.accept((x) => { S.read(x); a.V = S.ok ? S.vcc * f() : 0; });
        c.logic((x) => { S.read(x); const th = c.num("thr", o.thr || 50) / 100; act = o.low ? f() < th : f() > th; return d.set(S.ok ? (act ? 0 : 1) : "z"); });
        c.rt.env = () => { c.sim.dirty = true; }; c.rt.readout = () => [`AO ${(f() * (S.vcc || 0)).toFixed(2)} V · DO ${act ? "LOW (detected)" : "HIGH"}`]; } });
  }
  // MQ-2: Rs/R0 ≈ 1.7 (ppm/200)^-0.47 (LPG), 9.8 in clean air; load 10 kΩ, R0 10 kΩ
  cmpMod("MQ2", "MQ-2 gas / smoke sensor module", { k: "ppm", label: "Gas (LPG / smoke)", unit: "ppm", def: "0", env: true, min: 0, max: 10000, step: 10 },
    (ppm, c, K) => { const rs = K.R0 * clamp(K.r200 * Math.pow(Math.max(ppm, 1) / 200, -K.sl), 0.2, K.air); return K.RL / (rs + K.RL); },
    "Heated tin-oxide sensor: its resistance falls in gas. The heater draws ≈ 150 mA from 5 V (do not feed it from a GPIO pin). AO ≈ 0.45 V in clean air, ≈ 2.8 V at 1000 ppm, ≈ 3.9 V at 10 000 ppm. The model is already warmed up (a real one needs minutes).", { heater: 33, thr: 40, k: { R0: [10e3, "Sensor resistance R0", "Ω"], RL: [10e3, "Load resistor R_L", "Ω"], r200: [1.7, "R_S / R0 at 200 ppm"], sl: [0.47, "Slope of the R_S / R0 curve (log-log)"], air: [9.8, "R_S / R0 in clean air"] } });
  cmpMod("FLAME", "IR flame sensor module", { k: "fl", label: "Flame (IR light) strength", unit: "%", def: "0", env: true, min: 0, max: 100, step: 1 },
    (f, c, K) => 1 - K.d / 100 * f / 100, "Infrared phototransistor (760–1100 nm) facing the flame. AO falls as the flame gets stronger or closer.", { low: true, thr: 50, k: { d: [90, "AO drop at full strength", "% of supply"] } });
  cmpMod("RAIN", "Rain / water drop sensor module", { k: "wet", label: "Wet area on the plate", unit: "%", def: "0", env: true, min: 0, max: 100, step: 1 },
    (w, c, K) => 1 - K.d / 100 * Math.sqrt(w / 100), "Interleaved tracks on a plate: water bridges them and the resistance drops. AO falls as the plate gets wetter.", { low: true, thr: 60, k: { d: [85, "AO drop when fully wet", "% of supply"] } });
  cmpMod("TCRT5000", "TCRT5000 IR line / obstacle sensor module", { k: "d", label: "Distance to the surface", unit: "mm", def: "5", env: true, min: 0, max: 30, step: 0.5 },
    (d, c, K) => { const r = (c.p.surf === "black line" ? K.blk / 100 : 1) * Math.exp(-Math.pow((d - K.pk) / K.w, 2)); return 1 - K.d / 100 * r; },
    "IR LED and phototransistor side by side: light reflected from a white surface pulls AO low; a black line reflects little. Best 1–8 mm from the surface. Set 'Surface' to try a line follower.", { low: true, thr: 50, k: { pk: [2.5, "Distance of strongest reflection", "mm"], w: [9, "Range where it falls to 37 %", "mm"], d: [90, "AO drop on white at that distance", "% of supply"], blk: [12, "Reflection of black against white", "%"] } });
  P.LIB.TCRT5000.props.push({ k: "surf", label: "Surface under it", def: "white", opts: ["white", "black line"], env: true });

  def({ id: "SOIL", name: "Capacitive soil moisture sensor v1.2", cat: "Sensors", sym: "IC", fid: "V", pins: "VCC,GND,AOUT", props: [{ k: "m", label: "Soil moisture", unit: "%", def: "30", env: true, min: 0, max: 100, step: 1 }],
    desc: "A 555 oscillator drives a capacitor formed by the probe and the soil; wetter soil means more capacitance and a lower output: ≈ 2.75 V in dry air, ≈ 1.3 V in water (it has its own 3.3 V regulator, so the levels hold at 3.3 V and 5 V). Calibrate: read it dry and in water, then map between the two.",
    build(c) { const S = c.supply("VCC", "GND", { vmin: 3.3, vmax: 6, vop: 5.5, iq: 0.005, vnom: 5 }); const a = c.add(new C.Drive(c.n("AOUT"), S.gn, { Ron: c.g("Ro", 10e3, "Output resistance", "Ω"), V: 0 })), Vd = c.g("Vd", 2.75, "Output in dry air", "V"), Vw = c.g("Vw", 1.3, "Output in water", "V");
      const v = () => Vd - (Vd - Vw) * clamp(c.num("m", 30), 0, 100) / 100; c.accept((x) => { S.read(x); a.V = S.ok ? Math.min(v(), S.vcc - 0.3) : 0; }); c.rt.env = () => { c.sim.dirty = true; };
      c.rt.readout = () => [`AOUT ${v().toFixed(2)} V`]; } });
  def({ id: "LM35", name: "LM35 analog temperature sensor", cat: "Sensors", sym: "IC", fid: "V", pins: "+VS,VOUT,GND", props: [{ k: "T", label: "Temperature", unit: "°C", def: "25", env: true, min: 0, max: 150, step: 0.1 }],
    desc: "V_OUT = 10 mV/°C × T (250 mV at 25 °C), ±0.5 °C at 25 °C. Supply 4–30 V. Read it with an ADC: T = V / 0.01. Below 2 °C it needs a negative supply.",
    build(c) { const S = c.supply("+VS", "GND", { vmin: 4, vmax: 35, vop: 30, iq: 60e-6, vnom: 5 }); const a = c.add(new C.Drive(c.n("VOUT"), S.gn, { Ron: c.g("Ro", 10, "Output resistance", "Ω"), V: 0 })), Ks = c.g("Ks", 0.01, "Sensitivity", "V/°C"), V0 = c.g("V0", 0, "Output at 0 °C", "V");
      c.accept((x) => { S.read(x); a.V = S.ok ? clamp(V0 + Ks * c.num("T", 25), 0.02, S.vcc - 1) : 0; }); c.rt.env = () => { c.sim.dirty = true; }; c.rt.readout = () => [`VOUT ${(a.V * 1000).toFixed(0)} mV`]; } });
  def({ id: "MAX4466", name: "Electret microphone amplifier (MAX4466)", cat: "Sensors", sym: "IC", fid: "V", pins: "VCC,GND,OUT", props: [{ k: "dB", label: "Sound level", unit: "dB SPL", def: "60", env: true, min: 30, max: 110, step: 1 }, { k: "f", label: "Tone pitch", unit: "Hz", def: "440", env: true, min: 50, max: 5000, step: 10 }, { k: "gain", label: "Gain (trimmer)", unit: "×", def: "50", env: true, min: 25, max: 125, step: 1 }],
    desc: "Microphone (−44 dBV/Pa) plus amplifier: OUT sits at VCC/2 and swings with the sound, amplitude = 6.3 mV × 10^((dB − 94)/20) × gain, clipped at the rails. Sample it fast with an ADC and take the peak-to-peak for loudness. Supply 2.4–5.5 V.",
    build(c) { const S = c.supply("VCC", "GND", { vmin: 2.4, vmax: 6, vop: 5.5, iq: 0.025e-3, vnom: 3.3 }); let vcc = 0; const Vpa = Math.SQRT2 * Math.pow(10, c.g("Sm", 20 * Math.log10(0.0063 / Math.SQRT2), "Microphone sensitivity", "dBV/Pa") / 20), Ro = c.g("Ro", 100, "Output resistance", "Ω");
      const amp = () => Vpa * Math.pow(10, (c.num("dB", 60) - 94) / 20) * c.num("gain", 50);
      c.add(new C.VSource(c.n("OUT"), S.gn, (t) => (vcc < 2 ? 0 : clamp(vcc / 2 + amp() * Math.sin(2 * Math.PI * c.num("f", 440) * t), 0.02, vcc - 0.02)), { R: Ro, id: c.id }));
      c.accept((x) => { const v = S.read(x) ? S.vcc : 0; if (Math.abs(v - vcc) > 0.01) { vcc = v; c.sim.dirty = true; } }); c.event((t) => t + 1 / (32 * c.num("f", 440)));
      c.rt.env = () => { c.sim.dirty = true; }; c.rt.readout = () => [`${(2 * Math.min(amp(), vcc / 2)).toFixed(3)} V peak-to-peak`]; } });

  /* IR receiver: demodulated NEC frames from a remote, active LOW (internal 30 kΩ pull-up) */
  const NEC = { "CH-": 0x45, CH: 0x46, "CH+": 0x47, PREV: 0x44, NEXT: 0x40, PLAY: 0x43, "VOL-": 0x07, "VOL+": 0x15, EQ: 0x09, 0: 0x16, "100+": 0x19, "200+": 0x0d, 1: 0x0c, 2: 0x18, 3: 0x5e, 4: 0x08, 5: 0x1c, 6: 0x5a, 7: 0x42, 8: 0x52, 9: 0x4a };
  def({ id: "VS1838B", name: "IR receiver + 21-key remote (NEC)", cat: "Sensors", sym: "IC", fid: "V", pins: "OUT,GND,VCC", props: [{ k: "key", label: "Key pressed on the remote", def: "none", opts: ["none", ...Object.keys(NEC)], env: true }],
    desc: "38 kHz IR receiver: OUT idles HIGH and goes LOW while it sees the carrier. Choosing a key sends one NEC frame: 9 ms LOW, 4.5 ms HIGH, then 32 bits LSB first (address 0x00, its inverse, the command, its inverse); each bit is 562 µs LOW then 562 µs HIGH for 0 or 1687 µs HIGH for 1. Use 'Send again' to repeat. Supply 2.7–5.5 V.",
    build(c) { const S = c.supply("VCC", "GND", { vmin: 2.7, vmax: 6, vop: 5.5, iq: 0.0005, vnom: 5 }); c.add(new C.Resistor(c.n("OUT"), c.n("VCC"), c.g("Rpu", 30e3, "Internal pull-up", "Ω"))); const lo = c.add(new C.Switch(c.n("OUT"), c.n("GND"), { Ron: c.g("Rol", 50, "Output on-resistance (V_OL / I_OL)", "Ω") }));
      const q = []; let lastKey = "none", sent = 0;
      const send = (k) => { if (!(k in NEC)) return; let t = Math.max(c.sim.t, q.length ? q[q.length - 1][0] : 0) + 1e-4; const ev = (d, s) => { q.push([t, s]); t += d; };
        ev(9e-3, 1); ev(4.5e-3, 0); const bytes = [0x00, 0xff, NEC[k], ~NEC[k] & 0xff]; for (const b of bytes) for (let i = 0; i < 8; i++) { ev(562.5e-6, 1); ev((b >> i) & 1 ? 1687.5e-6 : 562.5e-6, 0); } ev(562.5e-6, 1); q.push([t, 0]); sent++; c.sim.dirty = true; };
      c.event(() => (q.length ? q[0][0] : Infinity)); c.logic((x, t) => { S.read(x); let ch = false; while (q.length && q[0][0] <= t + 1e-12) { const [, s] = q.shift(); ch = lo.set(!!s && S.ok) || ch; } return ch; });
      c.rt.env = () => { const k = c.p.key || "none"; if (k !== lastKey && k !== "none") send(k); lastKey = k; };
      c.rt.actions = [{ label: "Send again", fn: () => send(c.p.key) }];
      c.rt.readout = () => [c.p.key && c.p.key !== "none" ? `key ${c.p.key} = 0x${NEC[c.p.key].toString(16).toUpperCase().padStart(2, "0")} (${sent} sent)` : "no key"]; } });

  /* MAX6675 thermocouple interface (SPI, read only) */
  def({ id: "MAX6675", name: "MAX6675 K-type thermocouple module (SPI)", cat: "Sensors", phase: 2, sym: "IC", fid: "V", pins: "GND,VCC,SCK,CS,SO", props: [{ k: "T", label: "Thermocouple temperature", unit: "°C", def: "25", env: true, min: 0, max: 1024, step: 0.25 }, { k: "open", label: "Thermocouple unplugged", def: false, bool: true, env: true }],
    desc: "Pull CS low and read 16 bits (SPI mode 0 or 1, up to 4.3 MHz): bit 15 is 0, bits 14–3 are the temperature in 0.25 °C steps (T = (word >> 3) × 0.25), bit 2 is 1 when the thermocouple is open. A conversion takes 0.22 s: read at most about 4 times a second. Supply 3.0–5.5 V.",
    build(c) { const S = c.supply("VCC", "GND", { vmin: 3, vmax: 6, vop: 5.5, iq: 0.0015, vnom: 5 }); const Tc = c.g("Tc", 0.22, "Conversion time", "s"); let tConv = -1, word = 0, reads = 0;
      const conv = () => { if (c.sim.t - tConv >= Tc || tConv < 0) { tConv = c.sim.t; word = on(c.p.open) ? 0x0004 : (clamp(Math.round(c.num("T", 25) / 0.25), 0, 4095) << 3); } };
      B.spiDev(c, S, { cs: "CS", sck: "SCK", mosi: null, miso: "SO", fam: P.FAM.CMOS, tol5: true, fmax: 4.3e6, modes: [0, 1], api: { *session() { conv(); reads++; yield (word >> 8) & 0xff; yield word & 0xff; for (;;) yield 0; } } });
      c.accept((x) => { S.read(x); }); c.rt.env = () => { tConv = -1; }; c.rt.readout = () => [on(c.p.open) ? "thermocouple open" : `${c.num("T", 25).toFixed(2)} °C · ${reads} reads`]; } });

  /* switches you actuate */
  def({ id: "REED", name: "Reed switch (magnet)", cat: "Sensors", sym: "SW", pins: "1,2", fid: "V", props: [{ k: "on", label: "Magnet near", def: false, env: true, bool: true }],
    desc: "Two springy contacts in a glass tube close when a magnet comes within ≈ 1 cm. 0.1 Ω closed, 0.5 A max. Door and window sensors.",
    build(c) { const s = c.add(new C.Switch(c.n("1"), c.n("2"), { Ron: c.g("Rk", 0.1, "Contact resistance", "Ω") })); const env = () => { s.set(on(c.p.on)); c.sim.dirty = true; }; env(); c.rt.env = env; c.rt.closed = () => s.on; c.rt.tap = () => { c.p.on = !on(c.p.on); env(); }; c.rt.readout = () => [s.on ? "contacts closed" : "contacts open"]; } });
  def({ id: "TILT", name: "Tilt switch (SW-520D)", cat: "Sensors", sym: "SW", pins: "1,2", fid: "V", props: [{ k: "ang", label: "Tilt from upright", unit: "°", def: "0", env: true, min: 0, max: 180, step: 1 }],
    desc: "A metal ball closes the contacts while the switch stands upright and rolls away when tilted past ≈ 45° (back below ≈ 35°). Debounce it in code: the ball rattles.",
    build(c) { const s = c.add(new C.Switch(c.n("1"), c.n("2"), { Ron: c.g("Rk", 5, "Contact resistance", "Ω"), on: true })), aO = c.g("aO", 45, "Opening angle", "°"), aC = c.g("aC", 35, "Closing angle", "°"); const env = () => { const a = c.num("ang", 0); if (s.on && a > aO) s.set(false); else if (!s.on && a < aC) s.set(true); c.sim.dirty = true; }; env(); c.rt.env = env; c.rt.closed = () => s.on; c.rt.readout = () => [s.on ? "contacts closed" : "contacts open"]; } });
  def({ id: "FLOAT", name: "Float level switch", cat: "Sensors", sym: "SW", pins: "1,2", fid: "V", props: [{ k: "lvl", label: "Water level", unit: "cm", def: "5", env: true, min: 0, max: 30, step: 0.5 }, { k: "set", label: "Switch height", unit: "cm", def: "15" }],
    desc: "A float with a magnet slides on a stem and closes a reed switch inside when the water lifts it to the switch height. 10 W, 0.5 A max.",
    build(c) { const s = c.add(new C.Switch(c.n("1"), c.n("2"), { Ron: c.g("Rk", 0.2, "Contact resistance", "Ω") })); const env = () => { s.set(c.num("lvl", 5) >= c.num("set", 15)); c.sim.dirty = true; }; env(); c.rt.env = env; c.live("set", env); c.rt.closed = () => s.on; c.rt.readout = () => [s.on ? "contacts closed" : "contacts open"]; } });
  def({ id: "LIMIT", name: "Limit switch (lever microswitch)", cat: "Input", sym: "SPDT", pins: "C,NO,NC", fid: "V", props: [{ k: "on", label: "Lever pressed", def: false, env: true, bool: true }],
    desc: "Snap-action microswitch: C connects to NC at rest and to NO when the lever is pressed. 5 A contacts. Use NC to GND with a pull-up for a fail-safe end stop (a broken wire reads as 'hit').",
    build(c) { const Rk = c.g("Rk", 0.03, "Contact resistance", "Ω"), a = c.add(new C.Switch(c.n("C"), c.n("NO"), { Ron: Rk })), b = c.add(new C.Switch(c.n("C"), c.n("NC"), { Ron: Rk, on: true })); const env = () => { const p = on(c.p.on); a.set(p); b.set(!p); c.sim.dirty = true; }; env(); c.rt.env = env; c.rt.tap = () => { c.p.on = !on(c.p.on); env(); }; c.rt.readout = () => [a.on ? "pressed: C joined to NO" : "free: C joined to NC"]; } });

  /* ================================================================ outputs and actuators */
  def({ id: "RGBLED", name: "RGB LED (common cathode)", cat: "Output", sym: "LED", pins: "R,COM,G,B", fid: "V", props: [],
    desc: "Three LEDs in one 5 mm package sharing the cathode (COM to GND): red V_F ≈ 2.0 V, green and blue ≈ 3.0 V at 20 mA. Each anode needs its own resistor; mix colours with PWM.",
    build(c) { const k = c.n("COM"); const Im = c.g("Imax", 0.03, "Max current per LED", "A"), Vr = c.g("Vr", 5, "Reverse voltage V_R", "V"), L = [["R", c.g("VfR", 2.0, "Red V_F at 20 mA", "V")], ["G", c.g("VfG", 3.0, "Green V_F at 20 mA", "V")], ["B", c.g("VfB", 3.05, "Blue V_F at 20 mA", "V")]].map(([p, vf]) => c.add(new C.Diode(c.n(p), k, { Is: ledIs(vf), n: 2, Rs: 2, BV: Vr, IBV: 1e-5 }, { id: c.id + "." + p, Imax: Im })));
      const I = () => L.map((d) => Math.max(0, d.cur(c.sim))); const hex = (v) => Math.round(clamp(v, 0, 1) * 255).toString(16).padStart(2, "0");
      c.rt.draw = { get color() { const i = I(), m = Math.max(...i, 1e-9); return "#" + i.map((x) => hex(x / m)).join(""); } };
      c.rt.bright = () => clamp(Math.max(...I()) / 0.02, 0, 1.5);
      c.check(() => I().forEach((x, j) => { if (x > Im * 4 / 3) c.warn("oc" + j, `${"RGB"[j]} at ${(x * 1000).toFixed(0)} mA: add a resistor (20 mA max)`, "danger"); }));
      c.rt.readout = () => [`R ${fmtSI(I()[0], "A")} G ${fmtSI(I()[1], "A")} B ${fmtSI(I()[2], "A")}`]; } });
  def({ id: "SEG7", name: "7-segment display (common cathode)", cat: "Output", sym: "SEG7", pins: "a,b,c,d,e,f,g,DP,COM", fid: "V", props: [],
    desc: "Eight LEDs (segments a–g and the dot) with a shared cathode: COM to GND, each segment through its own 220–330 Ω resistor (V_F ≈ 2.0 V). Drive it from GPIO pins or a 74HC595. Segment a is the top, then clockwise; g is the middle.",
    build(c) { const k = c.n("COM"); const Im = c.g("Imax", 0.03, "Max current per segment", "A"), Vr = c.g("Vr", 5, "Reverse voltage V_R", "V"), Vf = c.g("Vf", 2.0, "Segment V_F at 20 mA", "V"); const segs = "a,b,c,d,e,f,g,DP".split(",").map((p) => c.add(new C.Diode(c.n(p), k, { Is: ledIs(Vf), n: 2, Rs: 2, BV: Vr, IBV: 1e-5 }, { id: c.id + "." + p, Imax: Im })));
      c.rt.seg = () => segs.map((d) => clamp(d.cur(c.sim) / 0.01, 0, 1.5));
      const DIG = { 0x3f: "0", 0x06: "1", 0x5b: "2", 0x4f: "3", 0x66: "4", 0x6d: "5", 0x7d: "6", 0x07: "7", 0x7f: "8", 0x6f: "9", 0x77: "A", 0x7c: "b", 0x39: "C", 0x5e: "d", 0x79: "E", 0x71: "F", 0: "blank" };
      c.check(() => segs.forEach((d, j) => { if (d.cur(c.sim) > Im * 4 / 3) c.warn("oc" + j, `segment ${"abcdefgP"[j]} at ${(d.cur(c.sim) * 1000).toFixed(0)} mA: add a resistor`, "danger"); }));
      c.rt.readout = () => { const m = c.rt.seg().slice(0, 7).reduce((a, v, i) => a | (v > 0.1 ? 1 << i : 0), 0); return [`shows ${DIG[m] != null ? DIG[m] : "?"}${c.rt.seg()[7] > 0.1 ? "." : ""}`]; }; } });
  def({ id: "ABUZZ", name: "Active buzzer 5 V (built-in oscillator)", cat: "Output", sym: "BUZZ", pins: "+,-", fid: "V", props: [],
    desc: "Beeps at ≈ 2.3 kHz whenever 3–5.5 V is applied the right way round (≈ 30 mA at 5 V): just switch it on and off. Reversed it stays silent.",
    build(c) { const x = c.sim.node(c.id + ".x"); const d = c.add(new C.Diode(c.n("+"), x, { Is: 1e-12, n: 1.5 })); c.add(new C.Resistor(x, c.n("-"), c.g("Rb", 140, "Internal resistance (V / I less the diode)", "Ω"))); const Fb = c.g("Fb", 2300, "Tone frequency", "Hz"), Ib = c.g("Ib", 0.008, "Minimum current to sound", "A");
      c.rt.sound = () => (d.cur(c.sim) > Ib ? Fb : 0); c.rt.readout = () => [d.cur(c.sim) > Ib ? `beeping ${+(Fb / 1000).toFixed(2)} kHz` : "silent", `I = ${fmtSI(d.cur(c.sim), "A")}`]; } });
  def({ id: "SOLENOID", name: "Push-pull solenoid 12 V", cat: "Actuators", sym: "SOL", pins: "+,-", fid: "V", props: [],
    desc: "Coil 40 Ω, 0.05 H (300 mA at 12 V): the plunger pulls in above ≈ 7 V and drops out below ≈ 2.5 V. Switch it with a logic-level MOSFET and put a flyback diode across it, or switching off makes a large voltage spike.",
    build(c) { const Rc = c.g("Rc", 40, "Coil resistance", "Ω"), Ion = c.g("Von", 7, "Pull-in voltage", "V") / Rc, Iof = c.g("Voff", 2.4, "Drop-out voltage", "V") / Rc, str = c.g("str", 10, "Stroke", "mm"); const L = c.add(new C.Inductor(c.n("+"), c.n("-"), c.g("Lc", 0.05, "Coil inductance", "H"), { R: Rc })); let pulled = false, vmin = 0; const pl = c.travel(c.g("tOn", 0.025, "Pull-in time", "s"), c.g("tOff", 0.03, "Return time", "s"));   // 10 mm stroke in ~25 ms, spring return ~30 ms
      c.logic((x, t) => { const i = Math.abs(L.in); if (!pulled && i > Ion) pulled = true; else if (pulled && i < Iof) pulled = false; pl.set(pulled, t); return false; });
      c.check(() => { const v = c.v("+") - c.v("-"); vmin = Math.min(vmin, v); if (v < -40) c.warn("spike", `${v.toFixed(0)} V spike when switched off: add a flyback diode across the coil`, "danger"); });
      c.rt.readout = () => { const ps = pl.pos(); return [ps >= 1 ? "plunger pulled in" : ps <= 0 ? "plunger out" : `plunger moving ${(ps * str).toFixed(1)} mm`, `I = ${fmtSI(L.in, "A")}`]; }; } });
  function motorPart(id, name, pins, mp0, desc, o = {}) {
    def({ id, name, cat: "Actuators", sym: o.sym || "M", pins, fid: "V", props: o.props || [], desc,
      build(c) { const mp = c.gm(mp0, Object.assign({}, P.MOTOR_SPEC, { G: undefined })), ppr = o.tach ? Math.max(1, Math.round(c.g("ppr", 2, "Tachometer pulses per turn"))) : 2, kf = o.fan ? c.g("kf", o.fan, "Air load torque / speed²", "N·m·s²") : 0, qa = Math.PI / ppr; const m = c.add(new C.DCMotor(c.n("+"), c.n("-"), mp, { id: c.id })); c.rt.motor = m; c.rt.angle = () => m.th; c.rt.speed = () => m.w;
        if (o.fan) c.accept(() => { m.tauLoad = kf * m.w * m.w; });
        if (o.tach) { const t = c.add(new C.Switch(c.n("TACH"), c.n("-"), { Ron: 100, Roff: 1e10 })); const q = () => Math.floor(m.th / qa);
          c.logic(() => t.set(((q() % 2) + 2) % 2 === 1)); c.event((tt) => { const w = Math.abs(m.w); if (w < 1e-3) return Infinity; const a = m.th / qa, fr = m.w > 0 ? Math.ceil(a + 1e-9) - a : a - Math.floor(a - 1e-9); return tt + Math.max(fr, 1e-3) * qa / w * 1.0001; }); }
        c.rt.readout = () => [`${(m.w * 60 / 2 / Math.PI).toFixed(0)} rpm · ${fmtSI(m.i, "A")}`]; } });
  }
  motorPart("FAN", "Cooling fan 12 V with tachometer", "+,-,TACH", { R: 20, L: 2e-3, Ke: 0.0287, Kt: 0.0287, J: 2e-5, b: 1e-7, tc: 0.0002, G: 1, Imax: 0.4, Vmax: 13.2 },
    "80 mm fan: ≈ 3000 rpm and 0.15 A at 12 V; the air load grows with speed squared, so lower voltage means slower spin. TACH is open collector (pull it up to 3.3 or 5 V): 2 pulses per turn, rpm = pulses per second × 30.", { fan: 4.36e-8, tach: true, sym: "FAN" });
  motorPart("VIBMOT", "Coin vibration motor 3 V", "+,-", { R: 25, L: 0.1e-3, Ke: 0.0012, Kt: 0.0012, J: 1e-8, b: 5.7e-8, tc: 5e-6, G: 1, Imax: 0.12, Vmax: 3.6 },
    "10 mm eccentric-mass motor: ≈ 12 000 rpm and 60 mA at 3 V. Too much current for a GPIO pin: drive it with a transistor and a flyback diode.", { sym: "VIB" });
  def({ id: "RELAYMOD", name: "Relay module 5 V (1 channel, optocoupler)", cat: "Actuators", sym: "RELAY", pins: "VCC,GND,IN,COM,NO,NC", fid: "V", props: [{ k: "trig", label: "Trigger jumper", def: "low", opts: ["low", "high"] }],
    desc: "Relay with its transistor, flyback diode and optocoupler on the board, so a GPIO pin can drive it directly (≈ 2 mA). Low-trigger: IN pulled LOW switches it on. Coil ≈ 71 mA from VCC. Contacts COM–NO close when on, COM–NC when off (10 A).",
    build(c) { const S = c.supply("VCC", "GND", { vmin: 4.5, vmax: 6, vop: 5.5, iq: 0.001, vnom: 5 }); const hi = c.p.trig === "high"; const x = c.sim.node(c.id + ".x");
      const d = hi ? c.add(new C.Diode(x, c.n("GND"), { Is: 1e-18, n: 1.6 })) : c.add(new C.Diode(c.n("VCC"), x, { Is: 1e-18, n: 1.6 })); const Rin = c.g("Rin", 1000, "Input resistor", "Ω"), Itr = c.g("Itr", 0.4e-3, "Input current that switches it", "A"), Rk = c.g("Rk", 0.05, "Contact resistance", "Ω"); c.add(hi ? new C.Resistor(c.n("IN"), x, Rin) : new C.Resistor(x, c.n("IN"), Rin));
      const coil = c.add(new C.Switch(c.n("VCC"), c.n("GND"), { Ron: c.g("Rc", 70, "Coil resistance", "Ω"), Roff: 1e10 })), no = c.add(new C.Switch(c.n("COM"), c.n("NO"), { Ron: Rk })), nc = c.add(new C.Switch(c.n("COM"), c.n("NC"), { Ron: Rk, on: true })); let st = false; const arm = c.travel(c.g("tOn", 0.01, "Operate time", "s"), c.g("tOff", 0.005, "Release time", "s")), Von = c.g("Von", 3.5, "Pull-in voltage", "V");
      c.logic((xx, t) => { const i = d.cur(c.sim); st = i > Itr && S.vcc > Von; arm.set(st, t); const ps = arm.pos(t); let ch = coil.set(st); ch = no.set(ps >= 1) || ch; ch = nc.set(ps <= 0) || ch; return ch; }); c.accept((xx) => { S.read(xx); });
      c.rt.readout = () => { const ps = arm.pos(); return [ps >= 1 ? "ON (COM–NO closed)" : ps <= 0 ? "off (COM–NC closed)" : `armature moving ${(ps * 100).toFixed(0)} %`, `IN current ${fmtSI(d.cur(c.sim), "A")}`]; }; } });

  /* ================================================================ basic electronics */
  def({ id: "FUSE", name: "Fuse", cat: "Passive", sym: "VR", pins: "1,2", fid: "V", props: [{ k: "I", label: "Rating", unit: "A", def: "1", range: [0.05, 30] }, { k: "type", label: "Type", def: "glass (fast)", opts: ["glass (fast)", "polyfuse (resettable)"] }],
    desc: "A glass fuse melts open when the current stays well above its rating (heats like I²t: 2× the rating blows in ≈ 0.35 s, 10× almost at once) and must be replaced (press Reset). A polyfuse trips to a high resistance and recovers once the fault is removed.",
    build(c) { const Rcold = c.g("Rc", 0.05, "Cold resistance", "Ω"), tq = c.g("t2", 0.5 * Math.LN2, "Time to open at 2 × rating", "s"), kT = c.g("tau", 0.5, "Thermal time constant", "s"), lim = 4 * (1 - Math.exp(-tq / kT)), r = c.add(new C.Resistor(c.n("1"), c.n("2"), Rcold)); let th = 0, st = "ok"; const poly = /poly/.test(c.p.type || "");
      c.accept((x, dt) => { if (!dt) return; const In = Math.max(c.num("I", 1), 1e-3), i = Math.abs(r.cur(c.sim)); th += (i * i / (In * In) - th) * Math.min(1, dt / kT);
        if (st === "ok" && th > lim) { st = poly ? "tripped" : "blown"; r.R = poly ? 200 : 1e9; c.sim.dirty = true; c.warn("blow", poly ? "polyfuse tripped: remove the fault and it recovers" : `fuse blown at ${i.toFixed(2)} A (rating ${In} A): fix the fault, then Reset`, "danger"); }
        else if (st === "tripped" && th < 0.2) { st = "ok"; r.R = Rcold; c.sim.dirty = true; } });
      c.live("I"); c.rt.readout = () => [st === "ok" ? `I = ${fmtSI(r.cur(c.sim), "A")} (${Math.round(Math.sqrt(Math.max(th, 0)) * 100)} % load)` : st]; } });
  def({ id: "DB107", name: "Bridge rectifier 1 A (DB107)", cat: "Semiconductors", sym: "IC", fid: "V", pins: "AC1,AC2,+,-", props: [],
    desc: "Four 1N4007-type diodes: + is always the higher output whichever way the AC swings, two diode drops (≈ 1.4–2 V) below the peak. Add a reservoir capacitor across + and − to smooth it (ripple ≈ I / (2 f C)).",
    build(c) { const m = c.gen || c.rec ? P.genDiode(c, P.DIODES["1N4007"]) : P.DIODES["1N4007"]; const a = c.n("AC1"), b = c.n("AC2"), p = c.n("+"), n = c.n("-");
      [[a, p], [b, p], [n, a], [n, b]].forEach(([x, y], i) => c.add(new C.Diode(x, y, m, { id: c.id + ".D" + (i + 1), Imax: m.Imax }))); } });
  def({ id: "XFMR", name: "Transformer (low voltage)", cat: "Passive", sym: "IC", fid: "V", pins: "P1,P2,S1,S2", props: [{ k: "n", label: "Turns ratio Ns : Np", def: "0.5", range: [0.01, 100] }, { k: "Lm", label: "Primary inductance", unit: "H", def: "1", range: [1e-3, 100] }, { k: "Rs", label: "Secondary winding", unit: "Ω", def: "0.5" }],
    desc: "V_S = n V_P and I_P = n I_S (power in = power out, less the winding loss). The primary inductance draws a magnetising current V/(2π f L), so a transformer passes AC but blocks DC: DC on the primary just ramps the current up. Low voltages only in this lab.",
    build(c) { const p1 = c.n("P1"), p2 = c.n("P2"), s1 = c.n("S1"), s2 = c.n("S2"); const n = () => c.num("n", 0.5);
      const e = c.add(new C.VCVS(s1, s2, p1, p2, n(), { R: Math.max(c.num("Rs", 0.5), 1e-3) })); c.add(new C.Inductor(p1, p2, Math.max(c.num("Lm", 1), 1e-4), { R: 0.01 }));
      c.add({ id: c.id, links: () => [[p1, s1]], lin: (s) => { const k = s.bi(e.br), g = e.k; if (p1) s.a(p1 - 1, k, -g); if (p2) s.a(p2 - 1, k, g); } });
      c.live("n", () => { e.k = n(); }); c.live("Rs", () => { e.R = Math.max(c.num("Rs", 0.5), 1e-3); });
      c.rt.readout = () => [`V_S ${(c.v("S1") - c.v("S2")).toFixed(2)} V · V_P ${(c.v("P1") - c.v("P2")).toFixed(2)} V`]; } });
  def({ id: "LM317", name: "LM317 adjustable regulator", cat: "Power", phase: 5, sym: "IC", fid: "V", pins: "ADJ,OUT,IN", props: [],
    desc: "Keeps 1.25 V between OUT and ADJ: with R1 from OUT to ADJ and R2 from ADJ to GND, V_OUT = 1.25 (1 + R2/R1) (R1 = 240 Ω, R2 = 720 Ω gives 5 V). Needs ≈ 2 V of headroom (V_IN ≥ V_OUT + 2 V), 1.5 A max with current limit, and at least 10 mA of load to stay in regulation.",
    build(c) { const vi = c.n("IN"), vo = c.n("OUT"), ad = c.n("ADJ"); let mode = "reg";
      const Vref = c.g("Vref", 1.25, "Reference voltage V_REF", "V"), Ilim = c.g("Ilim", 1.5, "Current limit", "A"), Vdo = c.g("Vdo", 2, "Dropout voltage at 1 A", "V"), Iadj = c.g("Iq", 0.0035, "Minimum load current", "A");
      const vs = c.add(new C.VSource(vo, ad, () => { const room = c.sim.v(vi) - c.sim.v(ad) - Vdo / 2 * (1.7 + 0.3 * Math.max(0, vs.out ? vs.out(c.sim) : 0)); const v = Math.min(Vref, Math.max(0, room)); mode = v < Vref - 0.001 ? "dropout" : "reg"; return v; }, { R: 0.01, Ilim, id: c.id + ".out" }));
      c.add({ id: c.id, links: () => [[vi, vo]], lin: (s) => { const k = s.bi(vs.br); if (vi) s.a(vi - 1, k, -1); if (ad) s.a(ad - 1, k, 1); } });
      c.check(() => { const i = vs.out(c.sim); if (mode === "dropout") c.warn("do", "input too low: V_IN must be ≈ 2 V above V_OUT", "warn"); else if (i < Iadj && i > -1) c.warn("min", `load ${fmtSI(i, "A")} is below the 3.5–10 mA minimum: a real LM317 lets the output drift up (lower R1 to 240 Ω)`, "info");
        const p = (c.v("IN") - c.v("OUT")) * i; if (p > 2) c.warn("hot", `dissipates ${p.toFixed(1)} W: it needs a heat sink`, "warn"); });
      c.rt.readout = () => [`OUT ${c.v("OUT").toFixed(2)} V · ${fmtSI(vs.out(c.sim), "A")} (${mode})`]; } });
  def({ id: "BPW34", name: "Photodiode (BPW34)", cat: "Semiconductors", sym: "VR", pins: "A,K", fid: "V", props: [{ k: "lux", label: "Light", unit: "lux", def: "300", env: true, min: 0, max: 20000, step: 10 }],
    desc: "Light makes a current from K to A outside the diode (≈ 0.05 µA per lux, 50 µA at 1000 lux), proportional to the light. Reverse-bias it and feed the current into a resistor (V = I R) or an op-amp transimpedance amplifier. Fast (≈ 100 ns) and linear, unlike an LDR.",
    build(c) { const a = c.n("A"), k = c.n("K"); c.add(new C.Diode(a, k, { Is: 2e-9, n: 1.4, BV: c.g("Vr", 32, "Reverse voltage V_R", "V"), IBV: 1e-5 }, { id: c.id })); c.add(new C.Capacitor(a, k, c.g("Cj", 70e-12, "Capacitance", "F"))); const Kl = c.g("I1k", 50e-6, "Photocurrent at 1000 lux", "A") / 1000;
      const Iph = () => Kl * Math.max(c.num("lux", 300), 0); c.add(new C.ISource(k, a, () => Iph(), { id: c.id + ".ph" }));
      c.rt.env = () => { c.sim.dirty = true; }; c.rt.readout = () => [`photocurrent ${fmtSI(Iph(), "A")}`]; } });
  /* CD4017: decade counter with ten decoded outputs (4000-series CMOS, 3–18 V) */
  const F4000 = { name: "CD4000 CMOS", vih: (c) => 0.7 * c, vil: (c) => 0.3 * c, ron: (c) => clamp(500 * 5 / Math.max(c, 3), 100, 2000), clamp: true, vmax: 20, imax: 0.01, vmin: 3, vop: 18 };
  def({ id: "CD4017", name: "CD4017 decade counter (10 outputs)", cat: "Logic ICs", phase: 1, sym: "IC", fid: "V", pins: "Q5,Q1,Q0,Q2,Q6,Q7,Q3,VSS,Q8,Q4,Q9,CO,INH,CLK,RST,VDD", props: [],
    desc: "Each rising edge on CLK (while INH is LOW) moves the single HIGH output to the next of Q0…Q9; RST HIGH returns to Q0. CO is HIGH for counts 0–4. Pair it with a 555 for an LED chaser. Supply 3–18 V; outputs give only a few mA (≈ 1 mA at 5 V into an LED with 1 kΩ).",
    build(c) { const S = c.supply("VDD", "VSS", { vmin: 3, vmax: 20, vop: 18, iq: 1e-5, vnom: 5 }); const ck = c.din("CLK", F4000, S), inh = c.din("INH", F4000, S, { nc: 0 }), rs = c.din("RST", F4000, S, { nc: 0 });
      const Q = []; for (let i = 0; i < 10; i++) Q.push(c.dout("Q" + i, F4000, S)); const co = c.dout("CO", F4000, S); let n = 0, last = null;   // the level at power-on is not an edge
      c.logic((x) => { S.read(x); const k = ck.read(x); if (rs.read(x)) n = 0; else if (k && last === 0 && !inh.read(x)) n = (n + 1) % 10; last = k; let ch = false; Q.forEach((q, i) => { ch = q.retune() || ch; ch = q.set(i === n ? 1 : 0) || ch; }); ch = co.set(n < 5 ? 1 : 0) || ch; return ch; });
      c.rt.readout = () => [`count ${n} (Q${n} HIGH)`]; } });
})(FS);
if (typeof module !== "undefined") module.exports = FS;
