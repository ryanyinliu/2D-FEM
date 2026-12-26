/* Copyright (c) 2026 Ryan Liu. All rights reserved. Multiphysics Studio Student - proprietary; see LICENSE.md.
   Copying, redistributing or reselling this file or the app is prohibited without written permission. */
/* circmech.js - electromechanical props for Circuit Lab builds (game machines, kiosks, robots).
   Coin light gate: a red LED and a GL5528 face each other across a coin slot; the LDR sees the LED's light (lux follows
     the LED current), a falling coin blocks it. CdS is slow: R follows the light with a 20 ms (brighter) / 30 ms (darker)
     lag, which is why a fast coin gives a shallow dip that a 5 ms sampling loop can still catch.
   Coin pedestal: a GL5528 under a coin in a keyhole opening; room light reaches it only when the coin is lifted.
   Arm motor: N20 6 V 100:1 gear motor sharing its shaft with a 10 kΩ pot (coupler), driving a swinging arm with gravity
     and hard stops at the ends of the pot's 300° travel.
   Magnetic buzzer: 12085-type passive buzzer, a 42 Ω coil (needs a transistor and a flyback diode). */
var FS = (typeof FS !== "undefined") ? FS : {};
(function (FS) {
  "use strict";
  const C = FS.Circuit, P = FS.CircParts, fmtSI = P.fmtSI, def = P.def;
  const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
  const ldrK = (c) => { const R10 = c.g("R10", 15e3, "LDR resistance at 10 lux", "Ω"), gam = c.g("gam", 0.7, "LDR slope γ"), Rdk = c.g("Rdk", 2e6, "LDR dark resistance", "Ω"); return (lux) => Math.min(Rdk, R10 * Math.pow(Math.max(lux, 1e-3) / 10, -gam)); };   // GL5528: 10–20 kΩ at 10 lux, γ = 0.7
  /* first-order CdS lag on log R; updates the resistor only when it moved by > 0.3 % */
  function lagLDR(c, r, target, tauUp = c.g("tr", 0.02, "LDR rise time (light)", "s"), tauDown = c.g("tf", 0.03, "LDR decay time (dark)", "s")) { let lr = null;
    c.accept((x, dt) => { const lt = Math.log(target()); if (lr == null || !dt) { lr = lt; r.R = Math.exp(lt); c.sim.dirty = true; return; } if (lt === lr) return; const tau = lt < lr ? tauUp : tauDown; lr = Math.abs(lt - lr) < 1e-4 ? lt : lt + (lr - lt) * Math.exp(-dt / tau); const R = Math.exp(lr); if (Math.abs(R / r.R - 1) > 0.003) { r.R = R; c.sim.dirty = true; } }); }

  def({ id: "COINGATE", name: "Coin light gate (red LED + GL5528 across a slot)", cat: "Sensors", sym: "GATE", pins: "A,K,L1,L2", fid: "D",
    props: [{ k: "coin", label: "Coin in the beam", def: false, env: true, bool: true }, { k: "pass", label: "Coin time in the beam (sliding down the slot)", unit: "ms", def: "70" }, { k: "auto", label: "First coin drops by itself after (blank: never)", unit: "s", def: "" }, { k: "amb", label: "Stray light inside the slot", unit: "lux", def: "2" }],
    desc: "Tap the part (or use its action) to drop a coin: it breaks the beam for the fall time. The LED (A, K) needs a series resistor; the LDR (L1, L2) goes in a divider with 10 kΩ. About 35 lux per mA reaches the LDR: 13.6 mA → ≈ 1 kΩ lit, ≈ 50 kΩ with the coin in the way. The LDR responds in 20–30 ms, so a fast coin may only dip the reading part way: sample often and keep the minimum.",
    build(c) { const ldrR = ldrK(c), Kl = c.g("Kl", 35000, "Light on the LDR per ampere of LED current", "lux/A"), leak = c.g("leak", 0.4, "Light past the coin", "%") / 100; const led = c.add(new C.Diode(c.n("A"), c.n("K"), { Is: 0.02 / Math.exp((c.g("Vf", 2.0, "LED V_F at 20 mA", "V") - 0.04) / (2 * C.VT0)), n: 2, Rs: 2 }, { id: c.id + ".led" })); const r = c.add(new C.Resistor(c.n("L1"), c.n("L2"), 1e4, { id: c.id + ".ldr" }));
      let until = -1, held = false; const blocked = () => held || c.p.coin === true || c.p.coin === "true" || c.sim.t < until;
      const ledI = () => { try { return Math.max(0, led.cur(c.sim)); } catch (e) { return 0; } };
      const lux = () => { const L = Kl * Math.min(ledI(), 0.03); return (blocked() ? leak * L : L) + Math.max(0, c.num("amb", 2)); };
      lagLDR(c, r, () => ldrR(lux()));
      let t0 = -1; const drop = () => { t0 = c.sim.t; until = t0 + Math.max(5, c.num("pass", 70)) / 1000; c.sim.dirty = true; };
      let auto = c.num("auto", 0); if (!(auto > 0)) auto = Infinity; c.accept(() => { if (c.sim.t >= auto - 1e-9) { auto = Infinity; drop(); } });
      c.event((t) => Math.min(auto, t0 >= 0 && t < until + 0.15 ? t + 0.002 : Infinity));   // small steps while the coin passes and the LDR recovers
      c.rt.actions = [{ label: "Drop a coin", fn: drop }]; c.rt.isBtn = true; c.rt.press = (on) => { held = on; if (on) drop(); c.sim.dirty = true; };   // a quick tap still drops a whole coin: the LDR is too slow for less
      c.rt.bright = () => clamp(lux() / 500, 0, 1); c.rt.blocked = blocked;
      c.rt.readout = () => [blocked() ? "coin in the beam" : "beam clear", `LDR ${fmtSI(r.R, "Ω")}`]; } });

  def({ id: "COINPED", name: "Coin pedestal (coin over a GL5528)", cat: "Sensors", sym: "PED", pins: "1,2", fid: "D",
    props: [{ k: "coin", label: "Coin on the pedestal", def: true, env: true, bool: true }, { k: "lux", label: "Room light at the keyhole", unit: "lux", def: "48", env: true, min: 1, max: 2000, log: true }],
    desc: "The prize coin covers an LDR. Hold the pedestal (or untick 'Coin on the pedestal') to lift the coin. Uncovered ≈ 5 kΩ at 48 lux, covered ≈ 200 kΩ (about 0.5 % of the light leaks round the coin). In a divider with 10 kΩ to GND the reading drops when the coin is put back.",
    build(c) { const ldrR = ldrK(c), leak = c.g("leak", 0.5, "Light past the coin", "%") / 100; const r = c.add(new C.Resistor(c.n("1"), c.n("2"), 1e4, { id: c.id + ".ldr" })); let lifted = false;
      const on = () => !lifted && (c.p.coin === true || c.p.coin === "true"); const lux = () => c.num("lux", 48) * (on() ? leak : 1);
      lagLDR(c, r, () => ldrR(lux())); c.rt.env = () => { c.sim.dirty = true; };
      c.rt.isBtn = true; c.rt.press = (p) => { lifted = p; c.sim.dirty = true; }; c.rt.coin = on;
      c.rt.actions = [{ label: "Lift the coin", fn: () => { c.p.coin = false; } }, { label: "Put the coin back", fn: () => { c.p.coin = true; lifted = false; } }];
      c.rt.readout = () => [on() ? "coin on the pedestal" : "coin lifted!", `LDR ${fmtSI(r.R, "Ω")}`]; } });

  def({ id: "ARMMOTOR", name: "Gear motor arm with feedback pot (N20 + 10 kΩ)", cat: "Actuators", sym: "ARM", pins: "+,-,P1,W,P3", fid: "V",
    props: [{ k: "home", label: "Pot reading with the arm forward", def: "900", range: [0, 1023] }, { k: "m", label: "Arm mass", unit: "g", def: "40" }, { k: "r", label: "Arm centre of mass from the pivot", unit: "mm", def: "70" },
      { k: "hold", label: "Hand holding the arm", def: false, env: true, bool: true }],
    desc: "An N20 6 V 100:1 gear motor turns the arm; a 10 kΩ pot (300° travel) on the same shaft reads the true arm angle: 0.293° per count of a 10-bit ADC. Positive motor voltage (+ above −) lifts the arm and raises the reading. Arm gravity: τ = m g r cos θ. The pot's end stops (0 and 300°) stop the arm. With P1 at 5 V and P3 at GND the wiper reads home at the 'arm forward' angle.",
    build(c) { const p = c.gm(Object.assign({}, P.MOTORS["N20 gear motor 6 V 100:1"]), P.MOTOR_SPEC), Tf = c.g("Tf", 0.01, "Running friction at the output", "N·m"), Tb = c.g("Tb", 0.05, "Breakaway torque at the output", "N·m"); const m = c.add(new C.DCMotor(c.n("+"), c.n("-"), p, { id: c.id }));
      const a = c.add(new C.Resistor(c.n("P1"), c.n("W"), 1, { id: c.id + ".pa" })), b = c.add(new C.Resistor(c.n("W"), c.n("P3"), 1, { id: c.id + ".pb" }));
      const RT = c.g("RT", 1e4, "Pot resistance", "Ω"), home = clamp(c.num("home", 900), 0, 1023) / 1023, span = c.g("span", 300, "Pot travel", "°") * Math.PI / 180;
      const frac = () => clamp(home + m.shaft / span, 0, 1); let fNow = -1;
      const setPot = () => { const f = clamp(frac(), 0.002, 0.998); if (Math.abs(f - fNow) < 2e-4) return; fNow = f; a.R = RT * (1 - f); b.R = RT * f; c.sim.dirty = true; }; setPot();
      const theta = () => (frac() - home) * span;   // + up, 0 = forward (horizontal)
      const g = () => { const M = c.num("m", 40) / 1000, R = c.num("r", 70) / 1000; m.Jext = M * R * R / (p.G * p.G); m.tauActive = M * 9.81 * R * Math.cos(theta()) / p.G; m.tauLoad = (Tf + ((c.p.hold === true || c.p.hold === "true") ? 0.3 : 0)) / p.G; };   // 0.01 N·m running gear friction at the output (static breakaway 0.05 N·m, below)
      g(); c.rt.env = g;
      let thHold = null, tI = 0; c.accept(() => { g(); const t = c.sim.t; if (Math.abs(m.i) > 5e-3) tI = t;   // static friction of the 100:1 gearbox: undriven for 5 ms (longer than any PWM off-time) and gravity below the breakaway torque → the arm stays put
        if (t - tI > 5e-3 && Math.abs(m.tauActive) * p.G < Tb) { if (thHold == null) thHold = m.th; m.th = thHold; m.w = 0; } else thHold = null; const lo = -home * span * p.G, hi = (1 - home) * span * p.G; if (m.th < lo) { m.th = lo; if (m.w < 0) m.w = 0; } else if (m.th > hi) { m.th = hi; if (m.w > 0) m.w = 0; } setPot(); });
      c.rt.motor = m; c.rt.angle = () => theta(); c.rt.speed = () => m.shaftW; c.rt.armDeg = () => theta() * 180 / Math.PI;
      c.rt.readout = () => [`arm ${(theta() * 180 / Math.PI).toFixed(1)}° (pot ≈ ${Math.round(frac() * 1023)})`, `I = ${fmtSI(m.i, "A")}`]; } });

  def({ id: "MAGBUZZ", name: "Magnetic buzzer 5 V (12085, passive)", cat: "Output", sym: "BUZZ", pins: "+,-", fid: "D",
    desc: "A small coil (≈ 42 Ω, 4 mH) pulls a steel disc: it plays the frequency of the square wave you drive it with (tone()). Too much current for a pin: switch it with an NPN transistor and put a diode across it (cathode to +) for the coil's kick when the transistor turns off.",
    build(c) { const L = c.add(new C.Inductor(c.n("+"), c.n("-"), c.g("Lc", 4e-3, "Coil inductance", "H"), { R: c.g("Rc", 42, "Coil resistance", "Ω"), id: c.id + ".coil" })); let last = 0, tl = -1, f = 0;
      c.logic((x, t) => { const on = Math.abs(L.in) > 0.01 ? 1 : 0; if (on && !last) { if (tl > 0) f = 0.8 * f + 0.2 / (t - tl); tl = t; } last = on; return false; });
      c.rt.sound = () => (f > 20 && c.sim.t - tl < 0.05 ? f : 0); c.rt.readout = () => [f > 20 && c.sim.t - tl < 0.05 ? `${f.toFixed(0)} Hz tone` : "silent", `coil ${fmtSI(Math.abs(L.in), "A")}`]; } });
})(FS);
if (typeof module !== "undefined") module.exports = FS;
