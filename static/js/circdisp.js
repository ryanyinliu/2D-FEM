/* Copyright (c) 2026 Ryan Liu. All rights reserved. Multiphysics Studio Student - proprietary; see LICENSE.md.
   Copying, redistributing or reselling this file or the app is prohibited without written permission. */
/* circdisp.js - displays for Circuit Lab.
   I2C character LCD: an HD44780-compatible controller behind a PCF8574 I/O expander backpack, as sold everywhere.
   The program's I2C bytes set the expander's eight outputs (P0 RS, P1 RW, P2 E, P3 backlight, P4-P7 = D4-D7); a
   falling edge on E latches a nibble into the controller, which runs the real 4-bit protocol (power-on 8-bit mode,
   the 0x3 0x3 0x3 0x2 wake-up, function set, display control, entry mode, cursor and display shift, DDRAM and CGRAM
   addresses, custom characters, busy times). The backpack's contrast pot and its I2C pull-ups to VCC are modelled.
   WS2812B strip: the microcontroller's NeoPixel library hands the GRB bytes to the strip on its DIN net; each LED
   keeps 3 bytes and passes the rest on (DOUT to the next strip's DIN). Current follows the colours (about 20 mA per
   channel at full brightness, 1 mA idle per LED). */
var FS = (typeof FS !== "undefined") ? FS : {};
(function (FS) {
  "use strict";
  const C = FS.Circuit, P = FS.CircParts, B = FS.CircBus, fmtSI = P.fmtSI, def = P.def;
  const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

  /* ---------------------------------------------------------------- HD44780 controller */
  function hd44780(cols, rows) {
    const H = { ddram: new Uint8Array(128).fill(0x20), cgram: new Uint8Array(64), ac: 0, cg: false, inc: true, shiftOnWrite: false, disp: false, cursor: false, blink: false, shift: 0,
      eight: true, lines2: false, nib: null, inited: false, busy: 0, cols, rows, log: [] };
    const RB = rows === 4 ? [0x00, 0x40, cols, 0x40 + cols] : [0x00, 0x40, 0x14, 0x54];
    H.rowBase = RB;
    const step = () => { if (H.cg) H.ac = (H.ac + (H.inc ? 1 : -1)) & 0x3f; else { let a = H.ac; if (H.lines2) { const line = a >= 0x40 ? 0x40 : 0, x = (a - line + (H.inc ? 1 : -1) + 40) % 40; a = line + x; if (H.inc && x === 0) a = line === 0 ? 0x40 : 0; if (!H.inc && x === 39) a = line === 0x40 ? 39 : 0x40 + 39; } else a = (a + (H.inc ? 1 : -1) + 80) % 80; H.ac = a; }
      if (H.shiftOnWrite && !H.cg) H.shift = (H.shift + (H.inc ? 1 : -1) + 40) % 40; };
    H.cmd = (b, t) => { H.log.push(["c", b]); let busy = 37e-6;
      if (b & 0x80) { H.cg = false; H.ac = b & 0x7f; }
      else if (b & 0x40) { H.cg = true; H.ac = b & 0x3f; }
      else if (b & 0x20) { H.eight = !!(b & 0x10); H.lines2 = !!(b & 0x08); H.inited = true; }
      else if (b & 0x10) { if (b & 0x08) H.shift = (H.shift + (b & 0x04 ? -1 : 1) + 40) % 40; else { H.cg = false; H.ac = (H.ac + (b & 0x04 ? 1 : -1) + 128) & 0x7f; } }
      else if (b & 0x08) { H.disp = !!(b & 0x04); H.cursor = !!(b & 0x02); H.blink = !!(b & 0x01); }
      else if (b & 0x04) { H.inc = !!(b & 0x02); H.shiftOnWrite = !!(b & 0x01); }
      else if (b & 0x02) { H.cg = false; H.ac = 0; H.shift = 0; busy = 1.52e-3; }
      else if (b & 0x01) { H.ddram.fill(0x20); H.cg = false; H.ac = 0; H.shift = 0; H.inc = true; busy = 1.52e-3; }
      H.busy = t + busy; };
    H.data = (b, t) => { H.log.push(["d", b]); if (H.cg) H.cgram[H.ac & 0x3f] = b & 0x1f; else H.ddram[H.ac & 0x7f] = b; step(); H.busy = t + 41e-6; };
    /* a nibble latched on the falling edge of E: D7..D4 = n, rs = register select */
    H.nibble = (n, rs, t, warn) => { if (t < H.busy - 1e-9) warn(); if (H.eight) { const b = n << 4; H.nib = null; if (rs) H.data(b, t); else H.cmd(b, t); return; }
      if (H.nib == null) { H.nib = n; return; } const b = (H.nib << 4) | n; H.nib = null; if (rs) H.data(b, t); else H.cmd(b, t); };
    /* what the glass shows: rows of character codes (the controller in 1-line mode drives only the top row) */
    const addrOf = (r, c) => { const base = RB[r], line = base >= 0x40 ? 0x40 : 0; return line + ((base - line + c + H.shift) % 40); };
    H.view = () => { const out = []; for (let r = 0; r < rows; r++) { const line = []; for (let c = 0; c < cols; c++) line.push(H.ddram[addrOf(r, c)]); out.push(line); } return out; };
    H.text = () => H.view().map((l) => l.map((ch) => (ch >= 0x20 && ch < 0x7f ? String.fromCharCode(ch) : ch < 8 ? "▒" : "·")).join(""));
    H.cursorPos = () => { if (H.cg) return null; for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) if (addrOf(r, c) === H.ac) return [r, c]; return null; };
    return H; }

  def({ id: "LCD_I2C", name: "Character LCD with I2C backpack (HD44780 + PCF8574)", cat: "Output", sym: "LCD", pins: "GND,VCC,SDA,SCL", fid: "V",
    props: [{ k: "size", label: "Size", def: "16×2", opts: ["16×2", "20×4"] }, { k: "addr", label: "I2C address", def: "0x27", opts: ["0x27", "0x26", "0x25", "0x24", "0x23", "0x22", "0x21", "0x20", "0x3F", "0x3E", "0x3D", "0x3C", "0x3B", "0x3A", "0x39", "0x38"] },
      { k: "contrast", label: "Contrast pot", unit: "%", def: 60, env: true, min: 0, max: 100 }],
    desc: "5 V text display. The blue backpack turns the LCD's 16 wires into I2C: address 0x27 (PCF8574T) or 0x3F (PCF8574AT), set by the A0–A2 jumpers. It has 4.7 kΩ pull-ups to VCC, so with a 3.3 V board SDA and SCL sit at 5 V: fine for the Uno, but use a level shifter (or remove the pull-ups) for the Pico, ESP32-S3 and STM32. Turn the contrast pot if you see nothing, or a row of solid blocks (that row of blocks also means the display was never initialised). Arduino: LiquidCrystal_I2C. MicroPython: from pico_i2c_lcd import I2cLcd (or i2c_lcd).",
    build(c) { const S = c.supply("VCC", "GND", { vmin: 4.5, vmax: 6, vop: 5.5, iq: 0.0015, vnom: 5 }); const [cols, rows] = c.p.size === "20×4" ? [20, 4] : [16, 2];
      const H = hd44780(cols, rows); let port = 0xff, warnBusy = false; const addr = parseInt(c.p.addr, 16) || 0x27;
      // backpack pull-ups and the backlight LED (about 20 mA through its resistor) from VCC
      const Rpu = c.g("Rpu", 4700, "Backpack pull-ups", "Ω"); c.add(new C.Resistor(c.n("VCC"), c.n("SDA"), Rpu, { id: c.id + ".pus" })); c.add(new C.Resistor(c.n("VCC"), c.n("SCL"), Rpu, { id: c.id + ".puc" }));
      const bl = c.add(new C.Switch(c.n("VCC"), c.n("GND"), { Ron: 5 / c.g("Ibl", 5 / 230, "Backlight current at 5 V", "A"), Roff: 1e9, on: true, id: c.id + ".bl" }));   // backlight on at power-up (P3 high)
      const latch = (v) => { const old = port; port = v & 0xff; const t = c.sim.t; if (((port >> 3) & 1) !== ((old >> 3) & 1)) { if (bl.set(!!(port & 8))) c.sim.dirty = true; }
        if ((old & 0x04) && !(port & 0x04) && !(port & 0x02)) H.nibble((port >> 4) & 0x0f, port & 1, t, () => { if (!warnBusy) { warnBusy = true; c.warn("busy", "a command reached the LCD while it was still busy with the previous one (clear() and home() take 1.5 ms): it can be lost", "info"); } }); };
      B.i2cRegs(c, S, { addr, fam: P.FAM.TTL, tol5: true, fmax: 100e3, raw: { write(bytes) { for (const b of bytes) latch(b); }, read(n) { return Array(n).fill(port); } } });
      c.accept((x) => { S.read(x); });
      c.check(() => { if (S.ok && S.vcc > 4.2) { const lo = Math.min(c.sim.v(c.n("SDA")), c.sim.v(c.n("SCL"))); if (c.has("SDA") && lo > 2.5 && lo < S.vcc - 0.4) c.warn("clamp", `the backpack pulls SDA/SCL up to ${S.vcc.toFixed(1)} V, but the board holds them at ${lo.toFixed(1)} V through its input protection: those pins are 3.3 V only. Use a level shifter, or take the two 4.7 kΩ pull-ups off the backpack (the board's own pull-ups to 3.3 V then do the job)`, "warn"); }
        if (S.ok && S.vcc < 4.3 && S.vcc > 2.5) c.warn("lowv", `VCC is ${S.vcc.toFixed(2)} V: this 5 V LCD shows little or nothing below about 4.5 V (turn up the contrast, or power it from 5 V)`, "warn"); });
      c.rt.lcd = H; c.rt.lcdOn = () => S.ok && S.vcc > 2.7; c.rt.backlight = () => !!(port & 8) && S.ok; c.rt.contrast = () => { const k = clamp(+c.p.contrast || 0, 0, 100) / 100, v = S.vcc || 0; return clamp(k * clamp((v - 2.7) / 2.0, 0, 1.2), 0, 1); };
      c.rt.readout = () => { if (!S.ok) return ["no power"]; if (!H.inited) return ["not initialised (row of blocks)"]; if (!H.disp) return ["display off"]; return H.text().map((s) => `“${s}”`); }; } });

  /* ---------------------------------------------------------------- WS2812B strip */
  def({ id: "NEOSTRIP", name: "NeoPixel strip (WS2812B)", cat: "Output", sym: "NEO", pins: "5V,DIN,GND,DOUT", fid: "V",
    props: [{ k: "n", label: "LEDs", def: "8", range: [1, 144] }],
    desc: "Addressable RGB LEDs, 24 bits each in G-R-B order, sent at 800 kHz on DIN. Every LED keeps the first 3 bytes and passes the rest on, so strips chain DOUT → DIN. Up to 60 mA per LED at full white: power long strips from their own 5 V supply (with a shared ground), put a 300–500 Ω resistor in the data line and 1000 µF across 5 V. DIN needs 0.7 × 5 V = 3.5 V for a high: a 3.3 V board is just below that, which usually works but can flicker; a 74AHCT125 level shifter fixes it. Arduino: Adafruit_NeoPixel. MicroPython: import neopixel.",
    build(c) { const n = clamp(Math.round(c.num("n", 8)), 1, 144); const S = c.supply("5V", "GND", { vmin: 3.5, vmax: 6, vop: 5.5, iq: 0, vnom: 5 }); const px = new Uint8Array(n * 3);   // stored as received: G, R, B
      const I0 = c.g("I0", 1e-3, "Idle current per LED", "A"), Ich = c.g("Ich", 0.02, "Current per colour at full brightness", "A"), kih = c.g("kih", 70, "DIN input high", "% of supply") / 100; const load = { I: n * I0 }; const RL = c.add(new C.Resistor(c.n("5V"), c.n("GND"), 5 / load.I, { id: c.id + ".load" })); c.accept((x) => { S.read(x); }); c.add(new C.Resistor(c.n("DIN"), c.n("GND"), 1e6, { id: c.id + ".din" }));
      let frames = 0, lastV = null;
      c.rt.np = { din: c.n("DIN"), dout: c.n("DOUT"), n,
        receive(bytes, vhi) { const k = Math.min(bytes.length, n * 3); for (let i = 0; i < k; i++) px[i] = bytes[i]; frames++; lastV = vhi; let sum = 0; for (let i = 0; i < n * 3; i++) sum += px[i]; load.I = n * I0 + sum / 255 * Ich; RL.R = 5 / load.I; c.sim.dirty = true;
          const vdd = S.vcc || 5; if (vhi != null && vhi < kih * vdd) c.warn("lvl", `DIN high is ${vhi.toFixed(1)} V, below ${+kih.toFixed(2)} × ${vdd.toFixed(1)} V = ${(kih * vdd).toFixed(2)} V: the first LED may misread bits (flicker). Use a 74AHCT125 level shifter, or run the strip at about 4.5 V`, "info");
          return bytes.slice(k); } };
      c.rt.pixels = () => { const out = []; for (let i = 0; i < n; i++) out.push(S.ok ? [px[i * 3 + 1], px[i * 3], px[i * 3 + 2]] : [0, 0, 0]); return out; };   // R, G, B for drawing
      c.check(() => { if (S.ok && S.vcc < 4.2) c.warn("brown", `5V droops to ${S.vcc.toFixed(2)} V with ${fmtSI(load.I, "A")} drawn: colours shift towards red and the far end dims. Use a bigger supply or inject power at both ends`, "warn"); });
      c.rt.readout = () => { if (!S.ok) return ["no power"]; if (!frames) return [`${n} LEDs, waiting for data`]; const lit = c.rt.pixels().filter((q) => q[0] + q[1] + q[2] > 0).length; return [`${lit}/${n} lit · ${fmtSI(load.I, "A")}`]; }; } });
  P.hd44780 = hd44780;
})(FS);
if (typeof module !== "undefined") module.exports = FS;
