/* Copyright (c) 2026 Ryan Liu. All rights reserved. Multiphysics Studio Student - proprietary; see LICENSE.md.
   Copying, redistributing or reselling this file or the app is prohibited without written permission. */
/* mcu.js - microcontroller boards for the Circuit Lab (phase 7): Raspberry Pi Pico 2 (RP2350), ESP32-S3-DevKitC-1,
   NUCLEO-G431KB (STM32G431) and Arduino Uno R3 (ATmega328P), and the runtime that runs the user's program.
   Each board: pin map (5 V tolerance, drive strength, ADC channels, which pins can be I2C/SPI/UART), on-board regulators,
   brown-out reset. The program (MicroPython in mpy.js, Arduino C++ / C SDK in cpp.js) is compiled to a JavaScript
   generator; it runs on its own clock that is charged a time per statement (and per library call, from measured costs
   on the real boards), and it synchronises with the circuit before every pin operation, so a pin changes at the moment
   the program changes it. Interrupts, timers and PWM are events in the circuit solver. */
var FS = (typeof FS !== "undefined") ? FS : {};
(function (FS) {
  "use strict";
  const C = FS.Circuit, P = FS.CircParts, B = FS.CircBus, def = P.def, fmtSI = P.fmtSI, clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
  const SYNC = 1, SLICE = 0;
  const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);

  /* ---------------------------------------------------------------- boards */
  const F33 = (tol) => ({ name: tol ? "3.3 V CMOS, 5 V tolerant" : "3.3 V CMOS (NOT 5 V tolerant)", vih: () => 2.0, vil: () => 0.8, ron: () => 60, clamp: !tol, tol: tol ? 5.5 : 0, vmax: 3.6, imax: 0.012 });
  const BOARDS = {
    PICO2: { name: "Raspberry Pi Pico 2 (RP2350)", mcu: "RP2350", f: 150e6, vdd: 3.3, logic: 3.3, adcBits: 12, adcRef: 3.3, langs: ["py", "ino", "c"], bod: 2.7, iq: 0.025,
      pins: [...range(0, 22).map((i) => "GP" + i), "GP26", "GP27", "GP28", "VBUS", "VSYS", "3V3", "3V3_EN", "RUN", "ADC_VREF", "AGND", "GND"],
      gpio: (n) => { const m = /^GP(\d+)$/.exec(n); return m ? +m[1] : null; }, num: (i) => "GP" + i, led: 25, ft: () => true, adc: { 26: 0, 27: 1, 28: 2 }, drive: 60, imax: 0.012,
      i2c: { 0: { sda: [0, 4, 8, 12, 16, 20], scl: [1, 5, 9, 13, 17, 21] }, 1: { sda: [2, 6, 10, 14, 18, 26], scl: [3, 7, 11, 15, 19, 27] } },
      spi: { 0: { sck: [2, 6, 18, 22], mosi: [3, 7, 19], miso: [0, 4, 16, 20] }, 1: { sck: [10, 14, 26], mosi: [11, 15, 27], miso: [8, 12, 28] } },
      uart: { 0: { tx: [0, 12, 16, 28], rx: [1, 13, 17] }, 1: { tx: [4, 8, 20], rx: [5, 9, 21] } },
      desc: "RP2350 dual Cortex-M33 at 150 MHz, 520 kB RAM. GPIO 3.3 V, 5 V tolerant while IOVDD is powered (V_IH 2.0 V); default drive 4 mA (up to 12 mA), 50 mA total. ADC: 12-bit on GP26–28 (ADC0–2), reference 3.3 V; read_u16() scales to 16 bits. Power: USB 5 V on VBUS → Schottky → VSYS (1.8–5.5 V) → buck → 3V3 (≤ 300 mA for your circuits). The on-board LED is GP25 (Pin('LED'))." },
    ESP32S3: { name: "ESP32-S3-DevKitC-1", mcu: "ESP32-S3", f: 240e6, vdd: 3.3, logic: 3.3, adcBits: 12, adcRef: 3.1, langs: ["py", "ino", "c"], bod: 2.45, iq: 0.08,
      pins: [...range(0, 21).map((i) => "IO" + i), ...range(35, 48).map((i) => "IO" + i), "5V", "3V3", "GND", "EN", "TX", "RX"],
      gpio: (n) => { if (n === "TX") return 43; if (n === "RX") return 44; const m = /^IO(\d+)$/.exec(n); return m ? +m[1] : null; }, num: (i) => (i === 43 ? "TX" : i === 44 ? "RX" : "IO" + i), led: 48, ft: () => false,
      adc: Object.fromEntries(range(1, 20).map((i) => [i, i <= 10 ? i - 1 : 10 + i - 11])), drive: 30, imax: 0.04, matrix: true, wire: [8, 9], uart0: [43, 44],
      desc: "Dual-core Xtensa LX7 at 240 MHz. GPIO 3.3 V and NOT 5 V tolerant (V_IH 0.75 VDD = 2.48 V; a 5 V signal drives current into the chip through the ESD diodes: use a divider or level shifter). Default drive 20 mA (up to 40 mA). GPIO matrix: I2C, SPI, UART on any pins (Arduino Wire default SDA 8, SCL 9). ADC1 on GPIO1–10, ADC2 on 11–20 (ADC2 is unavailable while Wi-Fi runs); with 11 dB attenuation the useful range is about 0.1–3.1 V and the curve is nonlinear near both ends. Strapping pins 0, 3, 45, 46." },
    G431: { name: "NUCLEO-G431KB (STM32G431)", mcu: "STM32G431KB", f: 170e6, vdd: 3.3, logic: 3.3, adcBits: 12, adcRef: 3.3, langs: ["py", "ino", "c"], bod: 2.0, iq: 0.03,
      pins: ["PA0", "PA1", "PA2", "PA3", "PA4", "PA5", "PA6", "PA7", "PA8", "PA9", "PA10", "PA11", "PA12", "PA15", "PB0", "PB3", "PB4", "PB5", "PB6", "PB7", "PB8", "PF0", "PF1", "5V", "3V3", "VIN", "GND", "NRST"],
      gpio: (n) => { const m = /^P([ABF])(\d+)$/.exec(n); return m ? { A: 0, B: 16, F: 80 }[m[1]] + +m[2] : null; }, num: (i) => "P" + (i >= 80 ? "F" : i >= 16 ? "B" : "A") + (i % 16), led: 24, ft: (i) => ![4, 5].includes(i), matrix: true,
      adc: { 0: 0, 1: 1, 2: 2, 3: 3, 4: 4, 5: 5, 6: 6, 7: 7, 16: 8, 80: 9, 81: 10 }, drive: 30, imax: 0.02, wire: [23, 22],
      desc: "Cortex-M4F at 170 MHz with maths accelerators, 5 V tolerant (FT) pins except PA4/PA5 (analog TT pins), 20 mA per pin. 12-bit ADCs (0–3.3 V), DACs, comparators, op-amps, FDCAN. The board's LED LD2 is PB8. 5 V from USB; 3V3 from the on-board LDO (500 mA)." },
    UNO: { name: "Arduino Uno R3 (ATmega328P)", mcu: "ATmega328P", f: 16e6, vdd: 5, logic: 5, adcBits: 10, adcRef: 5, langs: ["ino", "c"], bod: 2.7, iq: 0.045, int16: true,
      pins: [...range(0, 13).map((i) => "D" + i), ...range(0, 5).map((i) => "A" + i), "5V", "3V3", "VIN", "GND", "AREF", "IOREF", "RESET"],
      gpio: (n) => { let m = /^D(\d+)$/.exec(n); if (m) return +m[1]; m = /^A(\d)$/.exec(n); return m ? 14 + +m[1] : null; }, num: (i) => (i >= 14 ? "A" + (i - 14) : "D" + i), led: 13, ft: () => true,
      adc: { 14: 0, 15: 1, 16: 2, 17: 3, 18: 4, 19: 5 }, drive: 30, imax: 0.02, imaxAbs: 0.04, pwm: { 3: 490, 5: 980, 6: 980, 9: 490, 10: 490, 11: 490 }, ints: { 2: 0, 3: 1 },
      i2c: { 0: { sda: [18], scl: [19] } }, spi: { 0: { sck: [13], mosi: [11], miso: [12] } }, uart: { 0: { tx: [1], rx: [0] } },
      desc: "8-bit AVR at 16 MHz, 2 kB RAM, 5 V logic (V_IH 0.6 VCC = 3.0 V: a 3.3 V sensor output is read as high, but the Uno's 5 V output must not go into a 3.3 V part). 20 mA per pin recommended (40 mA absolute), 200 mA total. 10-bit ADC (0–5 V, AREF). PWM (analogWrite) only on 3, 5, 6, 9, 10, 11 (490 / 980 Hz). External interrupts on 2 and 3. I2C on A4 (SDA) / A5 (SCL). The 3V3 pin gives at most 150 mA. int is 16 bits: 32767 + 1 = −32768. MicroPython does not run on it (too little RAM)." },
    UNOR4: { name: "Arduino UNO R4 WiFi (RA4M1)", mcu: "R7FA4M1AB3", f: 48e6, vdd: 5, logic: 5, adcBits: 10, adcRef: 5, langs: ["ino"], bod: 2.7, iq: 0.09,
      pins: [...range(0, 13).map((i) => "D" + i), ...range(0, 5).map((i) => "A" + i), "5V", "3V3", "VIN", "GND", "AREF", "IOREF", "RESET"],
      gpio: (n) => { let m = /^D(\d+)$/.exec(n); if (m) return +m[1]; m = /^A(\d)$/.exec(n); return m ? 14 + +m[1] : null; }, num: (i) => (i >= 14 ? "A" + (i - 14) : "D" + i), led: 13, ft: () => true,
      adc: { 14: 0, 15: 1, 16: 2, 17: 3, 18: 4, 19: 5 }, drive: 60, imax: 0.008, imaxAbs: 0.008, pwm: { 3: 490, 5: 980, 6: 490, 9: 490, 10: 490, 11: 490 }, ints: { 2: 0, 3: 1 },
      i2c: { 0: { sda: [18], scl: [19] } }, spi: { 0: { sck: [13], mosi: [11], miso: [12] } }, uart: { 0: { tx: [1], rx: [0] } },
      desc: "Renesas RA4M1 (Cortex-M4F) at 48 MHz, 32 kB RAM, with an ESP32-S3 for Wi-Fi. 5 V logic with CMOS input levels: V_IH = 0.8 VCC = 4.0 V, V_IL = 0.2 VCC = 1.0 V, so a 3.3 V sensor output is NOT a reliable high (read it with analogRead). Only 8 mA per pin. 10-bit ADC by default (analogReadResolution up to 14), 0–5 V. int is 32 bits. VIN 6–24 V through a buck converter to the 5 V rail (1.2 A); USB-C also feeds 5 V. PWM on 3, 5, 6, 9, 10, 11; Serial is the USB port, Serial1 is D0/D1." },
  };
  /* time a library call takes on each board (seconds), measured on real hardware; statement cost from the clock */
  const PWM_SIM = 2000, PWM_AVG_MIN = 5000, PWM_LATCH = 10e-6;   // averaged PWM: a new duty applies within 10 us of its write (the LEDC latches it at the end of the 40 us period)
  const COST = { PICO2: { py: 4e-6, c: 25 / 150e6, dw: { py: 6e-6, c: 0.06e-6 }, ar: { py: 15e-6, c: 2e-6 } }, ESP32S3: { py: 3e-6, c: 25 / 240e6, dw: { py: 4e-6, c: 0.05e-6 }, ar: { py: 40e-6, c: 20e-6 } },
    G431: { py: 3.5e-6, c: 25 / 170e6, dw: { py: 5e-6, c: 0.05e-6 }, ar: { py: 12e-6, c: 1.5e-6 } }, UNO: { py: 1, c: 25 / 16e6, dw: { c: 3.4e-6 }, ar: { c: 112e-6 } }, UNOR4: { py: 1, c: 25 / 48e6, dw: { c: 1.2e-6 }, ar: { c: 21e-6 } } };

  /* ---------------------------------------------------------------- the runtime */
  class Runtime {
    constructor(c, bd, key) { this.c = c; this.sim = c.sim; this.bd = bd; this.key = key; this.clock = 0; this.lim = 0; this.pins = {}; this.out = ""; this.lines = []; this.irq = []; this.irqs = []; this.timers = []; this.uarts = {}; this.serialIn = [];
      this.halted = true; this.err = null; this.pwmQ = []; this.PWM_AVG_MIN = PWM_AVG_MIN; this.gens = []; this.waitFn = null; this.waitUntil = 0; this.rng = 12345; this.pwmFast = c.p.pwmAvg !== false && c.p.pwmAvg !== "false"; this.cost = COST[key]; this.inIsr = false; this.stats = { stmts: 0 }; }
    rand() { this.rng = (this.rng * 1103515245 + 12345) & 0x7fffffff; return this.rng / 0x7fffffff; }
    log(s) { this.out += s; const parts = this.out.split("\n"); this.out = parts.pop(); for (const p of parts) this.lines.push(p); if (this.lines.length > 2000) this.lines.splice(0, 500); if (this.onOut) this.onOut(); }
    error(e) { this.err = e; this.halted = true; this.log(`\n${e}\n`); this.c.warn("err", `program stopped: ${String(e).split("\n")[0]}`, "danger"); }
    /* pin lookup by number or name */
    pin(id) { const bd = this.bd; let num = typeof id === "number" ? id : null, name = null;
      if (num == null) { const s = String(id); if (/^(LED|LED_BUILTIN)$/i.test(s)) num = bd.led; else if (bd.gpio(s) != null) num = bd.gpio(s); else if (/^\d+$/.test(s)) num = +s; else { const g = bd.gpio(s.toUpperCase()); if (g != null) num = g; } }
      if (num == null) throw new Error(`ValueError: invalid pin ${id}`); name = bd.num(num); let p = this.pins[num];
      if (!p) { if (num === bd.led && !bd.pins.includes(name)) p = this.pins[num] = { num, name: "LED", led: true, mode: "out", level: 0, node: null }; else if (!bd.pins.includes(name)) throw new Error(`ValueError: pin ${id} does not exist on ${bd.name}`); else p = this.pins[num] = { num, name, mode: "in", level: 0, node: null, virt: true }; }
      return p; }
    sync() { return this.clock > this.sim.t + 1e-10; }
    /* the program's view of a pin's voltage */
    v(p) { return p.node != null ? this.sim.v(p.node) - this.sim.v(this.gnd) : 0; }
    mode(p, m, pull) { p.mode = m; p.pull = pull || 0; this.apply(p); }
    apply(p) { if (p.led) return; if (!p.e) return; const e = p.e, on = this.powered && !this.inReset; let ch = false;
      const lvl = p.pwm && this.pwmFast && p.pwm.avg ? null : p.level;
      if (p.mode === "out" || p.mode === "alt") { if (p.pwm && p.pwm.avg) { ch = e.dout.set("z") || ch; ch = e.avg.set(on, this.vdd() * p.pwm.duty) || ch; } else { ch = e.avg.set(false) || ch; ch = e.dout.set(on ? lvl : "z") || ch; } }
      else if (p.mode === "od") { ch = e.avg.set(false) || ch; ch = e.dout.set(on && !p.level ? 0 : "z") || ch; } else { ch = e.avg.set(false) || ch; ch = e.dout.set("z") || ch; }
      ch = e.pu.set(on && p.pull > 0 && p.mode !== "analog") || ch; ch = e.pd.set(on && p.pull < 0 && p.mode !== "analog") || ch; if (ch) this.sim.dirty = true; }
    write(p, v) { p.level = v ? 1 : 0; if (p.mode === "in") { /* writing an input on AVR turns the pull-up on */ if (this.key === "UNO") { p.pull = p.level ? 1 : 0; } } this.apply(p); }
    read(p) { p.used = true; if (p.led) return p.level; if (!p.e) return p.pull > 0 ? 1 : p.pull < 0 ? 0 : (this.rand() < 0.5 ? 1 : 0); return p.e.din.read(); }
    adc(p) { if (p.led) throw new Error("ValueError: not an ADC pin"); const ch = this.bd.adc[p.num]; if (ch == null) throw new Error(`ValueError: ${p.name} has no ADC channel on ${this.bd.mcu}`); p.mode = "analog"; this.apply(p);
      let v = this.v(p), ref = this.bd.adcRef; if (this.key === "UNO" && this.c.has("AREF") && this.aref === "EXTERNAL") ref = this.c.v("AREF") - this.c.v("GND");
      if (this.key === "PICO2" && this.c.has("ADC_VREF")) ref = this.c.v("ADC_VREF") - this.c.v("AGND") || ref;
      const N = 1 << this.bd.adcBits; let x;
      if (this.key === "ESP32S3") { const a = this.atten && this.atten[p.num] != null ? this.atten[p.num] : 3, top = [0.95, 1.25, 1.75, 3.1][a], lo = [0, 0, 0, 0.075][a]; x = v <= lo ? 0 : v >= top ? N - 1 : Math.round((v - lo) / (top - lo) * (N - 1) * (1 - 0.04 * Math.sin(Math.PI * (v - lo) / (top - lo)))); }
      else x = Math.floor(clamp(v / ref, 0, 0.99999) * N);
      x = clamp(x + Math.round((this.rand() - 0.5) * 1.6), 0, N - 1); if (v > this.vdd() + 0.3) this.c.warn("adcov" + p.num, `${p.name} at ${v.toFixed(2)} V is above the ${this.vdd().toFixed(1)} V supply: the ADC clamps (and a non-5 V-tolerant pin is damaged)`, "danger"); return x; }
    vdd() { return this.bd.vdd; }
    /* PWM: exact edges (events), or averaged (an RC-filtered DC level) for fast PWM when "fast PWM averaging" is on */
    avgOk(p, f) { return !!(p && this.sim.pwmAvg && f >= PWM_AVG_MIN && p.node != null && this.sim.avgSinks.has(p.node)); }   // other loads (LEDs, MOSFETs) keep real edges: their average is not the response to the average voltage
    pwmLater(p, f, duty) { this.pwmQ.push({ t: this.clock, p, f, duty }); }
    flushPwm(t) { if (!this.pwmQ.length || this.pwmQ[0].t > t + PWM_LATCH) return; const keep = []; for (const q of this.pwmQ) { if (q.t <= t + PWM_LATCH) { const c0 = this.clock; this.clock = Math.min(this.clock, Math.max(t, q.t)); this.pwm(q.p, q.f, q.duty); this.clock = c0; } else keep.push(q); } this.pwmQ = keep; }   // writes within 5 us of each other act together (one circuit step for three phases)
    pwm(p, f, duty) { if (!f || duty == null) { p.pwm = null; if (p.node != null) this.sim.pwmDuty.delete(p.node); this.apply(p); return; } p.mode = "out"; // fast PWM keeps its duty but switches at most PWM_SIM Hz (real edges, so MOSFETs, H-bridges and LEDs switch fully: averages are right, ripple is larger); "exact PWM" switches at f
      const fs = this.pwmFast && f > PWM_SIM ? PWM_SIM : f; if (fs < f) this.c.warn("pwmslow" + p.num, `${p.name}: ${f >= 1000 ? (f / 1000).toFixed(f % 1000 ? 1 : 0) + " kHz" : f + " Hz"} PWM is simulated at ${PWM_SIM / 1000} kHz with the same duty (faster). Turn off "Fast PWM" on the board for exact edges.`, "info");
      const old = p.pwm && !p.pwm.avg ? { f: p.pwm.f, fs: p.pwm.fs, duty: p.pwm.duty, t0: p.pwm.t0 } : { f, fs, duty: p.level ? 1 : 0, t0: -1 }; let t0 = this.clock; if (old.t0 >= 0 && old.t0 <= this.clock && (old.fs || old.f) > 0) { const x = (this.clock - old.t0) * (old.fs || old.f); t0 = this.clock - (x - Math.floor(x)) / fs; }
      else { const q = Object.values(this.pins).find((o) => o !== p && o.pwm && !o.pwm.avg && o.pwm.fs === fs && o.pwm.t0 >= 0 && o.pwm.t0 <= this.clock); if (q) { const x = (this.clock - q.pwm.t0) * fs; t0 = this.clock - (x - Math.floor(x)) / fs; } }   // a new channel at a frequency already running shares that timer (ESP32 LEDC, AVR/RP2040 timers): the periods start together
      // a running timer keeps counting: a new frequency or duty takes effect without restarting the period (so tone() called every loop still sweeps)
      const avg = this.avgOk(p, f);   // real-time mode: a fast PWM into a driver that models averaging becomes its average (the driver switches VM x duty)
      const was = !!(p.pwm && p.pwm.avg); p.pwm = { f, fs, duty: clamp(duty, 0, 1), t0, avg, prev: old }; if (p.node != null) { if (avg) this.sim.pwmDuty.set(p.node, p.pwm.duty); else this.sim.pwmDuty.delete(p.node); } this.apply(p); if (!(avg && was)) this.sim.dirty = true; }   // a new averaged duty changes only right-hand sides
    pwmLevel(p, t) { let w = p.pwm; if (!w) return p.level; if (t < w.t0 - 1e-12 && w.prev) w = w.prev;   // the program runs ahead of circuit time: the old setting holds until the write happens
      if (w.duty <= 0) return 0; if (w.duty >= 1) return 1; const x = (t - w.t0) * (w.fs || w.f); let ph = x - Math.floor(x); if (ph > 1 - 1e-7) ph = 0; return ph < w.duty - 1e-7 ? 1 : 0; }   // tolerance: the event lands on the edge itself, rounding must not put it a hair before
    pwmNext(p, t) { let w = p.pwm; if (w && !w.avg && t < w.t0 - 1e-12) { const q = w.prev; const e0 = q && q.duty > 0 && q.duty < 1 ? this.pwmNext({ pwm: q }, t) : Infinity; return Math.min(w.t0, e0); } if (!w || w.avg || w.duty <= 0 || w.duty >= 1) return Infinity; const fq = w.fs || w.f, x = (t - w.t0) * fq; let ph = x - Math.floor(x); if (ph > 1 - 1e-7) ph = 0; return t + (ph < w.duty - 1e-7 ? w.duty - ph : 1 - ph) / fq; }   // same tolerance as pwmLevel
    /* buses */
    i2cBus(id, sda, scl, freq) { const ps = this.pin(sda), pc = this.pin(scl), cf = this.bd.i2c;
      if (cf && !this.bd.matrix) { const k = id != null && cf[id] ? cf[id] : null; const okS = k ? k.sda.includes(ps.num) : Object.values(cf).some((q) => q.sda.includes(ps.num)), okC = k ? k.scl.includes(pc.num) : Object.values(cf).some((q) => q.scl.includes(pc.num)); if (!okS || !okC) throw new Error(`ValueError: ${ps.name}/${pc.name} are not SDA/SCL pins of I2C${id != null ? id : ""} on ${this.bd.mcu}`); }
      ps.mode = "alt"; pc.mode = "alt"; ps.bus = pc.bus = "I2C"; [ps, pc].forEach((p) => { p.mode = "od"; p.level = 1; this.apply(p); });
      const self = this; return { sda: ps.node, scl: pc.node, freq: freq || 100e3, master: this.c.rt, masterFam: true, masterTol: this.bd.ft(ps.num) ? 5.5 : this.vdd() + 0.3, internalPull: (ps.pull > 0 ? [{ R: 50e3, V: this.vdd() }] : []), ps, pc,
        get ok() { return ps.node != null && pc.node != null; },
        * xfer(addr, wr, rlen) { if (!this.ok) throw new Error("OSError: [Errno 19] ENODEV (SDA/SCL pin not connected)"); while (self.sync()) yield SYNC; const r = B.i2c(self.sim, this, addr, wr, rlen); self.clock += r.dur; if (!r.ack) { const e = new Error(r.err ? `OSError: [Errno 19] ENODEV: ${r.err}` : "OSError: [Errno 5] EIO"); e.nack = true; e.why = r.err; throw e; } return r.data; },
        scan() { return this.ok ? B.i2cScan(self.sim, this) : []; } }; }
    /* NeoPixel (WS2812B) output: the library has filled the GRB bytes; send them out of pin p at 800 kHz. The strip parts on
       the pin's net (also through a series resistor or a level shifter) take their share and pass the rest down the chain. */
    * neopixel(p, bytes) { while (this.sync()) yield SYNC; if (p.led) throw new Error("ValueError: this pin is not a GPIO pin"); if (p.mode !== "out") { p.mode = "out"; } p.level = 0; this.apply(p);
      const sim = this.sim, strips = Object.values(sim.parts).filter((r) => r.np); const via = (n0) => { const out = new Set([n0]), st = [n0];
        while (st.length) { const a = st.pop(); for (const e of sim.els) { let x = null, y = null; if (e instanceof C.Resistor && e.R <= 2200 && !(e.id && /\.(load|pus|puc)$/.test(e.id))) { x = e.a; y = e.b; } if (x == null) continue; if (x === a && !out.has(y) && y !== 0) { out.add(y); st.push(y); } if (y === a && !out.has(x) && x !== 0) { out.add(x); st.push(x); } }
          for (const r of Object.values(sim.parts)) if (r.bridges) for (const [x, y] of r.bridges()) { if (x === a && !out.has(y)) { out.add(y); st.push(y); } if (y === a && !out.has(x)) { out.add(x); st.push(x); } } } return out; };
      let got = 0; const send = (node, data, vhi, depth) => { if (node == null || !data.length || depth > 32) return; const net = via(node); for (const r of strips) if (net.has(r.np.din)) { got++; const rest = r.np.receive(data, vhi); if (rest.length) send(r.np.dout, rest, null, depth + 1); } };
      if (p.node == null) this.c.warn("np" + p.num, `${p.name}: NeoPixel data pin is not connected to anything`, "info"); else { send(p.node, Array.from(bytes), this.powered ? this.vdd() : 0, 0); if (!got) this.c.warn("np" + p.num, `${p.name}: no NeoPixel strip's DIN is on this pin (check the wiring and the pin number in the program)`, "info"); }
      this.clock += bytes.length * 8 * 1.25e-6 + 80e-6; return got; }
    spiBus(id, sck, mosi, miso, freq, mode) { const k = this.pin(sck), o = this.pin(mosi), i = miso != null ? this.pin(miso) : null; [k, o].forEach((p) => { p.mode = "out"; p.level = mode >= 2 ? 1 : 0; this.apply(p); }); if (i) { i.mode = "in"; this.apply(i); }
      const self = this; return { sck: k.node, mosi: o.node, miso: i ? i.node : null, freq: freq || 1e6, mode: mode | 0, master: this.c.rt, vhi: this.vdd(),
        * xfer(bytes) { if (k.node == null) return bytes.map(() => 0xff); /* MOSI may stay unwired for read-only chips */ while (self.sync()) yield SYNC; const r = B.spi(self.sim, this, Array.from(bytes)); self.clock += r.dur + 1e-6; return r.data; } }; }
    uart(id, tx, rx, baud) { const key = id + ":" + tx; let u = this.uarts[key]; const self = this;
      if (!u) { const pt = tx != null ? this.pin(tx) : null, pr = rx != null ? this.pin(rx) : null; if (pt) { pt.mode = "out"; pt.level = 1; this.apply(pt); } if (pr) { pr.mode = "in"; pr.pull = 1; this.apply(pr); }
        u = this.uarts[key] = { baud: baud || 9600, rx: pr ? pr.node : null, tx: pt ? pt.node : null, q: [], pt, pr,
          * write(bytes) { if (this.tx == null) return; while (self.sync()) yield SYNC; const dur = B.uartSend(self.sim, self.c.rt, this.tx, Array.from(bytes), this.baud); self.clock += this.blocking ? dur : 1e-6; },
          avail() { return this.q.filter((b) => b[1] <= self.clock).length; }, readByte() { if (this.q.length && this.q[0][1] <= self.clock) return this.q.shift()[0]; return -1; } }; }
      else if (baud) u.baud = baud; return u; }
    /* every UART receiver on the board (rt.uart is the first; others are found by node) */
    recv(node, b, t) { for (const u of Object.values(this.uarts)) if (u.rx === node) u.q.push([b, t]); }
    usbWrite(s) { this.log(s); this.clock += s.length * 10 / 115200 * 0.1; }
    attachIrq(p, edge, fn) { this.irqs = this.irqs.filter((q) => q.p !== p); if (fn) { p.mode = p.mode === "out" ? "out" : "in"; this.irqs.push({ p, edge, fn, last: this.read(p) }); } }
    timer(period, fn, oneShot) { const T = { period, fn, next: this.clock + period, one: !!oneShot }; this.timers.push(T); return T; }
    /* run the program up to sim time t */
    run(t) { if (this.halted || !this.gens.length) return; this.lim = t + 0.01; let n = 0; const t0 = Date.now();
      while (this.gens.length) {
        // a pending interrupt or timer pre-empts the program at its own time, even while the program sleeps or waits
        if (!this.inIsr && !this.cli && this.irq.length) { const q = this.irq.shift(); const ti = q.t != null ? q.t : t; const save = { clock: this.clock, waitFn: this.waitFn, waitUntil: this.waitUntil }; if (this.clock > ti) this.clock = ti; const cl = this.clock; this.waitFn = null;
          let g; try { g = q.fn(); } catch (e) { this.error(e && e.pyMsg ? e.pyMsg : e && e.message ? e.message : String(e)); return; }
          if (g && g.next) { this.gens.push(g); this.inIsr = true; this.isrDepth = this.gens.length; this.isrSave = save; } else { this.clock = Math.max(save.clock, cl + (this.isrCost || 2e-6)); this.waitFn = save.waitFn; this.waitUntil = save.waitUntil; } continue; }
        if (this.waitFn) { if (!this.waitFn()) { if (this.waitUntil && t >= this.waitUntil) { this.waitFn = null; } else break; } else { this.waitFn = null; this.waitT = t; this.clock = Math.max(this.clock, t); } }
        if (this.clock > t + 1e-10) break;
        const g = this.gens[this.gens.length - 1]; let r;
        try { r = g.next(); } catch (e) { this.error(e && e.pyMsg ? e.pyMsg : e && e.message ? (e.trace ? e.trace + "\n" : "") + e.message : String(e)); return; }
        if (r.done) { this.gens.pop(); if (this.inIsr && this.gens.length < this.isrDepth) { this.inIsr = false; const sv = this.isrSave; if (sv) { this.clock = Math.max(this.clock, sv.clock); this.waitFn = sv.waitFn; this.waitUntil = sv.waitUntil; this.isrSave = null; } } if (!this.gens.length) { this.halted = true; this.done = true; } continue; }
        if (++n > 400000 || Date.now() - t0 > 40) { break; } }
      this.stats.n = n; }
    event(t) { const e0 = this.event0(t); if (this.pwmQ.length && this.pwmQ[0].t < e0 - PWM_LATCH) return Math.max(this.pwmQ[0].t, t + 1e-9); return e0; }   // a duty due within PWM_LATCH of the next sync waits for it
    event0(t) { if (this.halted) return Infinity; let e = Infinity; if (this.waitFn) e = this.waitUntil || Infinity; else e = Math.max(this.clock, t + 1e-9);
      for (const T of this.timers) if (T.period > 0) e = Math.min(e, Math.max(T.next, t + 1e-9));
      for (const p of Object.values(this.pins)) if (p.pwm) e = Math.min(e, this.pwmNext(p, t)); if (this.servoNext) e = Math.min(e, this.servoNext(t)); return e; }
  }

  /* ---------------------------------------------------------------- board part definitions */
  for (const [key, bd] of Object.entries(BOARDS)) {
    def({ id: key, name: bd.name, cat: "Microcontrollers", phase: 7, sym: "MCU", fid: "D", pins: bd.pins, ds: bd.ds, desc: bd.desc + " The program runs on a simulated clock (time per statement and per library call from the real board), synchronised with the circuit at every pin operation.",
      props: [{ k: "lang", label: "Language", def: bd.langs[0], opts: bd.langs }, { k: "code", label: "Program", def: "", code: true }, { k: "usb", label: "USB cable plugged in", def: true, bool: true, env: true }, { k: "pwmAvg", label: "Fast PWM (simulate PWM above 2 kHz at 2 kHz, same duty)", def: true, bool: true }],
      build(c) { const m = new Runtime(c, bd, key); c.rt.mcu = m; const gn = c.n("GND"); m.gnd = gn; const usb = () => c.p.usb !== false && c.p.usb !== "false";
        // power tree: USB 5 V → (diode) → 5 V rail / VSYS → regulator → 3V3 rail; the core draws iq from the logic rail
        let v5n, v3n; if (key === "PICO2") { v5n = c.n("VSYS"); v3n = c.n("3V3"); const vb = c.n("VBUS"); c.add(new C.VSource(vb, gn, () => (usb() ? 5 : 0), { R: 0.3, Ilim: 0.5, id: c.id + ".usb" })); c.add(new C.Diode(vb, v5n, P.DIODES["1N5819"], { noLink: true }));
          c.add(new C.VSource(v3n, gn, () => { const v = c.sim.v(v5n) - c.sim.v(gn); return v > 1.9 ? 3.3 : Math.max(0, v - 0.3); }, { R: 0.05, Ilim: 0.8, id: c.id + ".buck" })); }
        else if (key === "UNO") { v5n = c.n("5V"); v3n = v5n; const vin = c.n("VIN"); const usbN = c.sim.node(c.id + ".usb"); c.add(new C.VSource(usbN, gn, () => (usb() ? 5 : 0), { R: 0.4, Ilim: 0.5, id: c.id + ".usb" })); c.add(new C.Switch(usbN, v5n, { Ron: 0.1, on: true }));
          c.add(new C.VSource(c.n("3V3"), gn, () => { const v = c.sim.v(v5n) - c.sim.v(gn); return v > 3.6 ? 3.3 : Math.max(0, v - 0.3); }, { R: 0.3, Ilim: 0.15, id: c.id + ".ldo33" }));
          const reg = c.sim.node(c.id + ".reg"); c.add(new C.VSource(reg, gn, () => { const v = c.sim.v(vin) - c.sim.v(gn); return v > 6.5 ? 5 : Math.max(0, v - 1.2); }, { R: 0.2, Ilim: 0.8, id: c.id + ".ncp1117" })); c.add(new C.Diode(reg, v5n, P.DIODES["1N5819"], { noLink: true }));
          if (c.has("IOREF")) c.add(new C.Resistor(c.n("IOREF"), v5n, 1)); }
        else if (key === "UNOR4") { v5n = c.n("5V"); v3n = v5n; const vin = c.n("VIN"); const usbN = c.sim.node(c.id + ".usb"); c.add(new C.VSource(usbN, gn, () => (usb() ? 5 : 0), { R: 0.4, Ilim: 0.5, id: c.id + ".usb" })); c.add(new C.Diode(usbN, v5n, P.DIODES["1N5819"], { noLink: true }));
          c.add(new C.VSource(c.n("3V3"), gn, () => { const v = c.sim.v(v5n) - c.sim.v(gn); return v > 3.6 ? 3.3 : Math.max(0, v - 0.3); }, { R: 0.3, Ilim: 0.3, id: c.id + ".ldo33" }));
          const reg = c.sim.node(c.id + ".reg"); c.add(new C.VSource(reg, gn, () => { const v = c.sim.v(vin) - c.sim.v(gn); return v > 6 ? 5.3 : Math.max(0, v - 0.7); }, { R: 0.05, Ilim: 1.2, id: c.id + ".buck" })); c.add(new C.Diode(reg, v5n, P.DIODES["1N5819"], { noLink: true }));
          if (c.has("IOREF")) c.add(new C.Resistor(c.n("IOREF"), v5n, 1)); }
        else { v5n = c.n("5V"); v3n = c.n("3V3"); const usbN = c.sim.node(c.id + ".usb"); c.add(new C.VSource(usbN, gn, () => (usb() ? 5 : 0), { R: 0.3, Ilim: 0.5, id: c.id + ".usb" })); c.add(new C.Diode(usbN, v5n, P.DIODES["1N5819"], { noLink: true }));
          if (key === "G431" && c.has("VIN")) c.add(new C.Diode(c.n("VIN"), v5n, P.DIODES["1N5819"], { noLink: true }));
          c.add(new C.VSource(v3n, gn, () => { const v = c.sim.v(v5n) - c.sim.v(gn); return v > 3.7 ? 3.3 : Math.max(0, v - 0.4); }, { R: 0.1, Ilim: key === "ESP32S3" ? 0.8 : 0.5, id: c.id + ".ldo" })); }
        c.add(new C.Resistor(v3n, gn, bd.vdd / bd.iq, { id: c.id + ".core" }));
        const S = { vn: v3n, gn, ok: false, vcc: 0, read(x) { this.vcc = c.sim.v(v3n, x) - c.sim.v(gn, x); this.ok = this.vcc > bd.bod; return this.ok; } }; m.S = S; c.rt.S = S;
        const fam = key === "UNO" ? Object.assign({}, P.FAM.CMOS, { name: "ATmega328P 5 V CMOS", vih: (v) => 0.6 * v, vil: (v) => 0.3 * v, imax: bd.imaxAbs }) : key === "UNOR4" ? Object.assign({}, P.FAM.CMOS, { name: "RA4M1 5 V CMOS", vih: (v) => 0.8 * v, vil: (v) => 0.2 * v, imax: bd.imaxAbs }) : null;
        // electrical pins only for connected GPIOs
        for (const pn of bd.pins) { const num = bd.gpio(pn); if (num == null || !c.has(pn)) continue; const n = c.n(pn); const F = fam || F33(bd.ft(num));
          const din = c.din(pn, F, S, { nc: 0, quiet: () => { const q = m.pins && m.pins[num]; return !(q && q.e && q.e.din === din && q.used && q.mode === "in"); } }), dout = c.dout(pn, F, S, { ron: bd.drive, imax: key === "UNO" ? 0.04 : key === "UNOR4" ? 0.012 : bd.imax }), pu = c.add(new C.Switch(n, v3n, { Ron: key === "UNO" || key === "UNOR4" ? 35e3 : 50e3, Roff: 1e12 })), pd = c.add(new C.Switch(n, gn, { Ron: 50e3, Roff: 1e12 }));
          const avg = c.add(new C.Drive(n, gn, { Ron: bd.drive + 30, V: 0, on: false }));
          const p = m.pin(num); p.node = n; p.e = { din, dout, pu, pd, avg }; p.virt = false; }
        m.powered = false; m.inReset = false; let boots = 0;
        const boot = () => { boots++; m.clock = c.sim.t; m.halted = false; m.done = false; m.err = null; m.irq = []; m.irqs = []; m.timers = []; m.waitFn = null; m.gens = []; m.uarts = {}; for (const p of Object.values(m.pins)) { p.mode = "in"; p.used = false; p.pull = key === "PICO2" && p.num != null && p.num < 48 ? -1 : 0; p.pwm = null; if (p.node != null) c.sim.pwmDuty.delete(p.node); m.pwmQ = [];   /* RP2350 pads reset with the pull-down on; AVR, ESP32 and STM32 pins float (STM32: analog mode) */ p.level = 0; m.apply(p); }
          if (boots > 1) m.log(`\n--- reset (${m.resetWhy || "power"}) ---\n`);
          const code = c.p.code || "", lang = c.p.lang || bd.langs[0]; if (!code.trim()) { m.halted = true; return; }
          if (!bd.langs.includes(lang)) { m.error(lang === "py" ? `MicroPython does not run on the ${bd.mcu} (it needs ≥ 256 kB flash and 32 kB RAM): use Arduino C++` : `${lang} is not available for ${bd.mcu}`); return; }
          try { const L = lang === "py" ? FS.MPy : FS.CPP; if (!L) throw new Error("language runtime not loaded"); const prog = L.compile(code, { board: key, bd, lang }); m.prog = prog; m.gens = [prog.start(m)]; }
          catch (e) { m.error(e.pyMsg || e.message || String(e)); } };
        m.reboot = (why) => { m.resetWhy = why; boot(); };
        c.pre((t) => { m.flushPwm(t); const was = m.powered; S.read(); const rst = c.has("RUN") ? c.v("RUN") - c.v("GND") < 0.8 && c.sim.anchored(c.n("RUN")) : c.has("RESET") ? c.v("RESET") - c.v("GND") < 1.5 && c.sim.anchored(c.n("RESET")) : c.has("EN") ? c.v("EN") - c.v("GND") < 0.8 && c.sim.anchored(c.n("EN")) : c.has("NRST") ? c.v("NRST") < 0.8 && c.sim.anchored(c.n("NRST")) : false;
          m.powered = S.ok && !rst; if (m.powered && !was) { m.resetWhy = rst ? "reset pin" : "power on"; boot(); } if (!m.powered && was) { m.halted = true; m.log(S.ok ? "\n[reset held]\n" : `\n[brown-out: ${S.vcc.toFixed(2)} V < ${bd.bod} V]\n`); for (const p of Object.values(m.pins)) m.apply(p); }
          if (!m.powered) return;
          // timers due, then run the program up to now
          for (const T of m.timers) if (T.period > 0 && T.next <= t + 1e-12) { m.irq.push({ fn: T.fn, t: T.next }); T.next = T.one ? Infinity : T.next + T.period; if (T.one) T.period = 0; }
          m.run(t); m.flushPwm(t); });   // duty written within 10 us of now: the LEDC latches it at the next PWM period anyway, so it applies to this step (no extra step)
        c.logic((x, t) => { if (!m.powered) return false; let ch = false; for (const p of Object.values(m.pins)) if (p.pwm && !p.pwm.avg && p.e) { const lv = m.pwmLevel(p, t); if (lv !== p.level) { p.level = lv; } ch = p.e.dout.set(m.powered ? lv : "z") || ch; } return ch; });
        c.accept((x) => { if (!m.powered) return; for (const q of m.irqs) { if (!q.p.e) continue; const lv = q.p.e.din.read(x); if (lv !== q.last) { if ((lv && q.edge & 1) || (!lv && q.edge & 2)) m.irq.push({ fn: () => q.fn(q.p, lv), t: c.sim.t }); q.last = lv; } } });
        c.event((t) => m.event(t));
        // UART receive: bytes sent by other parts to a node that is one of this board's RX pins
        c.rt.uart = { get rx() { for (const u of Object.values(m.uarts)) if (u.rx != null) return u.rx; return -1; }, baud: () => { for (const u of Object.values(m.uarts)) if (u.rx != null) return u.baud; return 115200; }, recv: (b, t) => { for (const u of Object.values(m.uarts)) if (u.rx != null) u.q.push([b, t]); } };
        c.check(() => { if (m.powered && !m.halted && m.stats.n > 390000) c.warn("busy", "the program runs a long loop without waiting: the simulation slows down (add a sleep/delay)", "info");
          const v5 = c.sim.v(v5n) - c.sim.v(gn), v3 = c.sim.v(v3n) - c.sim.v(gn); if (key !== "UNO" && key !== "UNOR4" && v3 > 3.65) c.warn("v3ov", `3V3 rail at ${v3.toFixed(2)} V: something drives it above 3.6 V (never connect 5 V to 3V3)`, "danger"); if (v5 > 5.6 && key !== "UNO") c.warn("v5ov", `5 V rail at ${v5.toFixed(2)} V`, "warn"); });
        c.rt.readout = () => [m.err ? "stopped: " + String(m.err).split("\n")[0].slice(0, 60) : m.halted ? (m.done ? "program finished" : m.powered ? "no program" : "off") : `running · t = ${m.clock.toFixed(4)} s`, m.lines.length ? m.lines[m.lines.length - 1].slice(0, 60) : ""];
        c.rt.serialSend = (s) => { for (const ch of s) m.serialIn.push([ch.charCodeAt(0) & 0xff, m.clock]); }; } });
  }
  FS.MCU = { BOARDS, COST, Runtime, SYNC, SLICE };
})(FS);
if (typeof module !== "undefined") module.exports = FS;
