/* Copyright (c) 2026 Ryan Liu. All rights reserved. Multiphysics Studio Student - proprietary; see LICENSE.md.
   Copying, redistributing or reselling this file or the app is prohibited without written permission. */
/* circsens.js - Circuit Lab phase 4: digital sensors with their real register maps.
   IMUs (MPU-6050, ICM-42688-P, BMI270, LSM6DSOX, BNO085, ADXL345), magnetometer (LIS3MDL), magnetic angle encoders
   (AS5600, AS5048A, MT6701), time-of-flight distance (VL53L1X, VL53L5CX), pressure (MS5837-30BA, BMP390, BME280) and
   temperature (TMP117, DS18B20 on 1-Wire).
   Each sensor reads its physical input from properties you can change while the simulation runs (tilt, turn rate, shake,
   heading, magnet angle, distance, depth, pressure, temperature, humidity) or, for the angle encoders, from the shaft of
   a motor in the circuit. Raw values are produced the way the chip produces them - scale factors, byte order, power-up
   state, conversion times, calibration constants and the datasheet compensation formulas - so code written for the real
   chip reads correct numbers here, and code with the usual mistakes (forgot to wake the MPU-6050, read the BMP390 before
   the conversion ended, swapped bytes, wrong full-scale) shows the same wrong numbers as on the bench. Each sensor has
   a small fixed bias and white noise at its datasheet density (repeatable: the same run gives the same numbers). */
var FS = (typeof FS !== "undefined") ? FS : {};
(function (FS) {
  "use strict";
  const C = FS.Circuit, P = FS.CircParts, B = FS.CircBus, def = P.def, fmtSI = P.fmtSI, clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
  const D2R = Math.PI / 180, G0 = 9.80665;
  /* ---------------------------------------------------------------- helpers */
  // repeatable gaussian noise per part
  const rng = (seed) => { let s = 0; for (const ch of String(seed)) s = (s * 31 + ch.charCodeAt(0)) >>> 0; s = s || 1; const u = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
    return () => { let a = u() || 1e-9, b = u(); return Math.sqrt(-2 * Math.log(a)) * Math.cos(2 * Math.PI * b); }; };
  const i16 = (v) => clamp(Math.round(v), -32768, 32767);
  const be16 = (v) => [(v >> 8) & 0xff, v & 0xff], le16 = (v) => [v & 0xff, (v >> 8) & 0xff];
  const TEMP = (c) => (c.p.T != null && c.p.T !== "" ? c.num("T", 25) : c.sim.TA != null ? c.sim.TA : 25);
  // motion properties shared by the IMUs: orientation (pitch, roll, yaw), turn rates, vibration
  const MOTION = [{ k: "pitch", label: "Pitch (nose up)", unit: "°", def: "0", env: true, min: -90, max: 90 }, { k: "roll", label: "Roll (right side down)", unit: "°", def: "0", env: true, min: -180, max: 180 },
    { k: "yaw", label: "Heading (yaw)", unit: "°", def: "0", env: true, min: 0, max: 360 }, { k: "wz", label: "Turn rate about Z", unit: "°/s", def: "0", env: true, min: -500, max: 500 },
    { k: "wx", label: "Turn rate about X", unit: "°/s", def: "0", env: true, min: -500, max: 500 }, { k: "wy", label: "Turn rate about Y", unit: "°/s", def: "0", env: true, min: -500, max: 500 },
    { k: "shake", label: "Vibration (5 Hz, X)", unit: "g", def: "0", env: true, min: 0, max: 4, step: 0.05 }, { k: "T", label: "Chip temperature", unit: "°C", def: "25", env: true, min: -40, max: 85 }];
  const BRK = { k: "brk", label: "On a breakout board (regulator + 10 kΩ pull-ups to 3.3 V)", def: false, bool: true };
  /* the state of motion: body-frame acceleration in g and turn rate in °/s (sliders moved while running count as rotation) */
  function motion(c) { const st = { last: null, rate: [0, 0, 0], yawInt: 0, t: 0 };
    c.accept(() => { const t = c.sim.t, ang = [c.num("roll", 0), c.num("pitch", 0), c.num("yaw", 0)];
      if (st.last && t > st.t) { const dt = t - st.t; for (let k = 0; k < 3; k++) { let d = ang[k] - st.last[k]; if (d > 180) d -= 360; if (d < -180) d += 360; st.rate[k] += (d / dt - st.rate[k]) * Math.min(1, dt / 0.02); } }
      st.yawInt += c.num("wz", 0) * (t - st.t); st.last = ang; st.t = t; });
    return { acc() { const pi = c.num("pitch", 0) * D2R, ro = c.num("roll", 0) * D2R, sh = c.num("shake", 0) * Math.sin(2 * Math.PI * 5 * c.sim.t);
        return [-Math.sin(pi) + sh, Math.sin(ro) * Math.cos(pi), Math.cos(ro) * Math.cos(pi)]; },
      gyro() { return [c.num("wx", 0) + st.rate[0], c.num("wy", 0) + st.rate[1], c.num("wz", 0) + st.rate[2]]; },
      yaw() { return ((c.num("yaw", 0) + st.yawInt) % 360 + 360) % 360; },
      quat() { const r = c.num("roll", 0) * D2R / 2, p = c.num("pitch", 0) * D2R / 2, y = this.yaw() * D2R / 2; const cr = Math.cos(r), sr = Math.sin(r), cp = Math.cos(p), sp = Math.sin(p), cy = Math.cos(y), sy = Math.sin(y);
        return [cr * cp * cy + sr * sp * sy, sr * cp * cy - cr * sp * sy, cr * sp * cy + sr * cp * sy, cr * cp * sy - sr * sp * cy]; } }; }
  /* earth magnetic field in the body frame (gauss): 0.5 G total, 60° inclination, heading from yaw */
  function magField(c, mo) { const y = mo.yaw() * D2R, inc = c.num("incl", 60) * D2R, Bt = c.num("Bearth", 0.5); const n = [Bt * Math.cos(inc) * Math.cos(-y), Bt * Math.cos(inc) * Math.sin(-y), Bt * Math.sin(inc)];
    const pi = c.num("pitch", 0) * D2R, ro = c.num("roll", 0) * D2R; // tilt: rotate the level-frame vector into the body frame
    const x1 = n[0] * Math.cos(pi) - n[2] * Math.sin(pi), z1 = n[0] * Math.sin(pi) + n[2] * Math.cos(pi); const y2 = n[1] * Math.cos(ro) + z1 * Math.sin(ro), z2 = -n[1] * Math.sin(ro) + z1 * Math.cos(ro);
    return [x1 + c.num("hx", 0), y2 + c.num("hy", 0), z2 + c.num("hz", 0)]; }
  /* supply: bare chip, or a breakout board (LDO from VIN, pull-ups to its 3.3 V) */
  function power(c, o) { const brk = c.p.brk === true || c.p.brk === "true"; if (!brk) return { S: c.supply(o.vcc || "VCC", "GND", { vmin: o.vmin, vmax: o.vmax, vop: o.vop, iq: o.iq, vnom: 3.3 }), brk };
    const S = c.supply(o.vcc || "VCC", "GND", { vmin: 3.0, vmax: 6, vop: 5.5, iq: (o.iq || 1e-3) + 0.1e-3, vnom: 5 }); const v3 = c.sim.node(c.id + ".3v3"), gn = c.n("GND");
    c.add(new C.VSource(v3, gn, () => { const v = c.v(o.vcc || "VCC") - c.v("GND"); return v > 3.5 ? 3.3 : Math.max(0, v - 0.2); }, { R: 0.5, id: c.id + ".ldo" }));
    for (const p of o.pulls || ["SDA", "SCL"]) if (c.has(p)) c.add(new C.Resistor(c.n(p), v3, 10e3, { id: c.id + "." + p + ".pu" }));
    return { S: Object.assign(S, { brk3v3: v3 }), brk }; }
  const noiseOf = (c) => rng(c.id + ":" + (c.p.model || ""));
  // a readout line for IMUs
  const imuReadout = (mo) => { const a = mo.acc(), g = mo.gyro(); return [`a = (${a.map((v) => v.toFixed(2)).join(", ")}) g`, `ω = (${g.map((v) => v.toFixed(1)).join(", ")}) °/s`]; };

  /* ================================================================ MPU-6050 */
  def({ id: "MPU6050", name: "MPU-6050 6-axis IMU (I2C)", cat: "Sensors", phase: 4, sym: "IC", fid: "V", pins: "VCC,GND,SCL,SDA,XDA,XCL,AD0,INT", props: [...MOTION, BRK],
    ds: "https://invensense.tdk.com/wp-content/uploads/2015/02/MPU-6000-Register-Map1.pdf",
    desc: "I2C address 0x68 (AD0 low) or 0x69. Wakes up ASLEEP: write 0 to PWR_MGMT_1 (0x6B) or every reading stays 0. WHO_AM_I (0x75) = 0x68. Data 0x3B–0x48, big-endian int16: ACCEL X Y Z, TEMP, GYRO X Y Z. ACCEL_CONFIG 0x1C bits 4:3 = ±2/4/8/16 g (16384/8192/4096/2048 LSB/g); GYRO_CONFIG 0x1B bits 4:3 = ±250/500/1000/2000 °/s (131/65.5/32.8/16.4 LSB per °/s). Temperature = raw/340 + 36.53 °C. Zero offsets of a few tens of mg and a few °/s: calibrate at rest. VDD 2.375–3.46 V (the GY-521 breakout has a 3.3 V regulator).",
    build(c) { const { S } = power(c, { vmin: 2.375, vmax: 6, vop: 3.46, iq: 3.9e-3 }); const mo = motion(c), nz = noiseOf(c); const R = new Uint8Array(128); R[0x6b] = 0x40; R[0x75] = 0x68;
      const bias = [0.03, -0.02, 0.04].map((b, i) => b * (1 + 0.3 * nz())), gb = [1.8, -2.4, 0.9].map((b) => b * (1 + 0.3 * nz()));
      const sample = () => { if (R[0x6b] & 0x40 || !S.ok) return; const fsA = [16384, 8192, 4096, 2048][(R[0x1c] >> 3) & 3], fsG = [131, 65.5, 32.8, 16.4][(R[0x1b] >> 3) & 3]; const a = mo.acc(), g = mo.gyro();
        const w = (k, v) => { const x = i16(v) & 0xffff; R[k] = x >> 8; R[k + 1] = x & 0xff; };
        for (let k = 0; k < 3; k++) { w(0x3b + 2 * k, (a[k] + bias[k] + nz() * 0.004) * fsA); w(0x43 + 2 * k, (g[k] + gb[k] + nz() * 0.05) * fsG); } w(0x41, (TEMP(c) - 36.53) * 340); R[0x3a] |= 1; };
      B.i2cRegs(c, S, { addr: B.addrPins(c, 0x68, ["AD0"]), fam: P.FAM.CMOS33, fmax: 400e3, size: 128, rd: (p) => { if (p === 0x3b) sample(); const v = R[p]; if (p === 0x3a) R[0x3a] &= ~1; return v; },
        wr: (p, v) => { if (p === 0x6b && v & 0x80) { R.fill(0); R[0x6b] = 0x40; R[0x75] = 0x68; return; } if (p !== 0x75) R[p] = v; } });
      const int = c.has("INT") ? c.dout("INT", "CMOS", S, {}) : null; let last = 0;
      if (int) { c.logic((x, t) => { S.read(x); const en = R[0x38] & 1, div = R[0x19] + 1, rate = ((R[0x1a] & 7) === 0 || (R[0x1a] & 7) === 7 ? 8000 : 1000) / div; const ph = en && !(R[0x6b] & 0x40) ? Math.floor(t * rate) : 0; if (ph !== last) { last = ph; R[0x3a] |= 1; } return int.set(en && (R[0x3a] & 1) ? ((R[0x37] & 0x80) ? 0 : 1) : (R[0x37] & 0x80) ? 1 : 0); }); c.event((t) => (R[0x38] & 1 ? t + 1 / (((R[0x1a] & 7) === 0 ? 8000 : 1000) / (R[0x19] + 1)) : Infinity)); }
      c.rt.readout = () => [R[0x6b] & 0x40 ? "SLEEP (write 0 to 0x6B)" : "running", ...imuReadout(mo)]; } });

  /* ================================================================ ICM-42688-P (I2C or SPI) */
  def({ id: "ICM42688", name: "ICM-42688-P 6-axis IMU (I2C/SPI)", cat: "Sensors", phase: 4, sym: "IC", fid: "V", pins: "VDD,VDDIO,GND,SCL/SCLK,SDA/SDI,AD0/SDO,CS,INT1", props: [...MOTION],
    ds: "https://invensense.tdk.com/wp-content/uploads/2020/04/ds-000347_icm-42688-p-datasheet.pdf",
    desc: "WHO_AM_I (0x75) = 0x47. Powers up with the sensors OFF: write PWR_MGMT0 (0x4E) = 0x0F (accel + gyro low-noise) and wait 45 ms for the gyro. Data big-endian int16 from TEMP_DATA1 0x1D, ACCEL_DATA_X1 0x1F … GYRO_DATA_Z0 0x2A. GYRO_CONFIG0 0x4F bits 7:5 FS_SEL 0 = ±2000 °/s (16.4 LSB/(°/s)) … 3 = ±250 (131); ACCEL_CONFIG0 0x50 bits 7:5: 0 = ±16 g (2048 LSB/g), 1 = ±8, 2 = ±4, 3 = ±2 (16384). Temperature = raw/132.48 + 25 °C. I2C 0x68/0x69 (AD0); SPI mode 0 or 3 up to 24 MHz, bit 7 of the register address = read. Noise 70 µg/√Hz, 2.8 m°/s/√Hz. VDD 1.71–3.6 V.",
    build(c) { const S = c.supply("VDD", "GND", { vmin: 1.71, vmax: 4.1, vop: 3.6, iq: 0.88e-3, vnom: 3.3 }); const mo = motion(c), nz = noiseOf(c); const R = new Uint8Array(128); R[0x75] = 0x47; R[0x4f] = 0x06; R[0x50] = 0x06; let tOn = 1e9;
      const bias = [0.012, -0.008, 0.015], gb = [0.4, -0.6, 0.25];
      const sample = () => { const am = R[0x4e] & 3, gm = (R[0x4e] >> 2) & 3; const fsA = [2048, 4096, 8192, 16384][(R[0x50] >> 5) & 3], fsG = [16.4, 32.8, 65.5, 131, 262, 524.3, 1048.6, 2097.2][(R[0x4f] >> 5) & 7]; const a = mo.acc(), g = mo.gyro();
        const w = (k, v) => { const x = i16(v) & 0xffff; R[k] = x >> 8; R[k + 1] = x & 0xff; }; w(0x1d, (TEMP(c) - 25) * 132.48);
        for (let k = 0; k < 3; k++) { w(0x1f + 2 * k, am >= 2 ? (a[k] + bias[k] + nz() * 0.0012) * fsA : -32768); w(0x25 + 2 * k, gm === 3 && c.sim.t - tOn > 0.045 ? (g[k] + gb[k] + nz() * 0.02) * fsG : -32768); } };
      const wr = (p, v) => { if (p === 0x11 && v & 1) { R.fill(0); R[0x75] = 0x47; R[0x4f] = 0x06; R[0x50] = 0x06; return; } if (p === 0x4e && ((v >> 2) & 3) === 3 && ((R[0x4e] >> 2) & 3) !== 3) tOn = c.sim.t; if (p !== 0x75) R[p] = v; };
      const rd = (p) => { if (p === 0x1d || p === 0x1f || p === 0x25) sample(); if (p === 0x2d) return 0x08; return R[p]; };
      B.i2cRegs(c, S, { addr: B.addrPins(c, 0x68, ["AD0/SDO"]), sda: "SDA/SDI", scl: "SCL/SCLK", fam: P.FAM.CMOS33, fmax: 1e6, size: 128, rd, wr });
      B.spiDev(c, S, { sck: "SCL/SCLK", mosi: "SDA/SDI", miso: "AD0/SDO", cs: "CS", modes: [0, 3], fmax: 24e6, api: { session: B.regSpi({ isRead: (h) => h & 0x80, addr: (h) => h & 0x7f, rd: (a) => rd(a & 0x7f), wr: (a, v) => wr(a & 0x7f, v) }) } });
      c.rt.readout = () => [((R[0x4e] >> 2) & 3) === 3 ? "gyro on" : "gyro off (PWR_MGMT0 0x4E)", ...imuReadout(mo)]; } });

  /* ================================================================ BMI270 (needs its configuration file) */
  def({ id: "BMI270", name: "BMI270 6-axis IMU (I2C)", cat: "Sensors", phase: 4, sym: "IC", fid: "V", pins: "VDD,VDDIO,GND,SCX,SDX,SDO,CSB,INT1", props: [...MOTION],
    ds: "https://www.bosch-sensortec.com/media/boschsensortec/downloads/datasheets/bst-bmi270-ds000.pdf",
    desc: "CHIP_ID (0x00) = 0x24. The BMI270 has no working firmware at power-up: the host must upload the 8 kB configuration file (Bosch's bmi270_config_file) - PWR_CONF (0x7C) = 0 (advanced power save off), INIT_CTRL (0x59) = 0, burst-write the file to INIT_DATA (0x5E), INIT_CTRL = 1, then INTERNAL_STATUS (0x21) reads 0x01 after ≤ 20 ms. Without it the outputs stay 0. Then PWR_CTRL (0x7D) = 0x0E (acc, gyr, temp on). Data little-endian int16: ACC_X 0x0C … ACC_Z 0x11, GYR_X 0x12 … GYR_Z 0x17; ACC_RANGE 0x41: 0 = ±2 g (16384 LSB/g) … 3 = ±16 g; GYR_RANGE 0x43: 0 = ±2000 °/s (16.4) … 4 = ±125 (262.1). Temperature 0x22–0x23: 23 °C + raw/512. I2C 0x68 (SDO low) or 0x69. VDD 1.71–3.6 V.",
    build(c) { const S = c.supply("VDD", "GND", { vmin: 1.71, vmax: 4, vop: 3.6, iq: 0.7e-3, vnom: 3.3 }); const mo = motion(c), nz = noiseOf(c); const R = new Uint8Array(128); R[0] = 0x24; R[0x7c] = 0x03; R[0x41] = 0x02; R[0x43] = 0x00; let loaded = 0, initT = null;
      const ready = () => R[0x21] === 1;
      const sample = () => { if (!ready()) return; const fsA = [16384, 8192, 4096, 2048][R[0x41] & 3], fsG = [16.4, 32.8, 65.6, 131.2, 262.1][Math.min(4, R[0x43] & 7)]; const a = mo.acc(), g = mo.gyro();
        const w = (k, v) => { const x = i16(v) & 0xffff; R[k] = x & 0xff; R[k + 1] = x >> 8; }; for (let k = 0; k < 3; k++) { w(0x0c + 2 * k, R[0x7d] & 4 ? (a[k] + nz() * 0.0016) * fsA : 0); w(0x12 + 2 * k, R[0x7d] & 2 ? (g[k] + 0.3 + nz() * 0.015) * fsG : 0); } w(0x22, R[0x7d] & 8 ? (TEMP(c) - 23) * 512 : 0x8000); };
      const rd = (p) => { if (initT != null && c.sim.t - initT > 0.02 && R[0x59] === 1) { R[0x21] = loaded >= 8000 ? 1 : 2; initT = null; } if (p === 0x0c || p === 0x12 || p === 0x22) sample(); return p === 0x5e ? 0 : R[p]; };
      B.i2cRegs(c, S, { addr: B.addrPins(c, 0x68, ["SDO"]), sda: "SDX", scl: "SCX", fam: P.FAM.CMOS33, fmax: 1e6, size: 128, rd,
        wr: (p, v) => { if (p === 0x5e) { if (R[0x7c] & 1) c.warn("aps", "INIT_DATA written with advanced power save on (PWR_CONF bit 0): bytes are lost - write PWR_CONF = 0 and wait 450 µs first", "warn"); else loaded++; return; } if (p === 0x7e && v === 0xb6) { R.fill(0); R[0] = 0x24; R[0x7c] = 3; R[0x41] = 2; loaded = 0; return; } if (p === 0x59) { R[0x59] = v; if (v === 1) initT = c.sim.t; else loaded = 0; return; } if (p !== 0) R[p] = v; }, wrap: (ptr) => (ptr === 0x5f ? 0x5e : ptr) });
      c.rt.readout = () => [ready() ? "configured" : R[0x21] === 2 ? `INIT ERROR (config file ${loaded} of 8192 bytes)` : "not initialised (upload the config file)", ...imuReadout(mo)]; } });

  /* ================================================================ LSM6DSOX */
  def({ id: "LSM6DSOX", name: "LSM6DSOX 6-axis IMU (I2C/SPI)", cat: "Sensors", phase: 4, sym: "IC", fid: "V", pins: "VDD,VDDIO,GND,SCL,SDA,SDO/SA0,CS,INT1", props: [...MOTION, BRK],
    ds: "https://www.st.com/resource/en/datasheet/lsm6dsox.pdf",
    desc: "WHO_AM_I (0x0F) = 0x6C. Both sensors start in power-down (ODR = 0): CTRL1_XL (0x10) bits 7:4 set the accelerometer ODR (4 = 104 Hz), bits 3:2 its full scale (00 ±2 g 0.061 mg/LSB, 10 ±4 g, 11 ±8 g, 01 ±16 g); CTRL2_G (0x11) bits 7:4 gyro ODR, bits 3:2 FS (00 250 °/s 8.75 m°/s/LSB, 01 500, 10 1000, 11 2000; bit 1 = 125 °/s). Little-endian int16: OUT_TEMP 0x20 (256 LSB/°C, 0 = 25 °C), OUTX_L_G 0x22 … OUTZ_H_G 0x27, OUTX_L_A 0x28 … OUTZ_H_A 0x2D. STATUS_REG 0x1E: XLDA bit 0, GDA bit 1. Address auto-increments (IF_INC). I2C 0x6A (SA0 low) or 0x6B. VDD 1.71–3.6 V.",
    build(c) { const { S } = power(c, { vcc: "VDD", vmin: 1.71, vmax: 4.3, vop: 3.6, iq: 0.55e-3 }); const mo = motion(c), nz = noiseOf(c); const R = new Uint8Array(128); R[0x0f] = 0x6c; R[0x12] = 0x04;
      const sample = () => { const xlOn = R[0x10] >> 4, gOn = R[0x11] >> 4; const sA = [0.061, 0.488, 0.122, 0.244][(R[0x10] >> 2) & 3] / 1000, sG = (R[0x11] & 2 ? 4.375 : [8.75, 17.5, 35, 70][(R[0x11] >> 2) & 3]) / 1000; const a = mo.acc(), g = mo.gyro();
        const w = (k, v) => { const x = i16(v) & 0xffff; R[k] = x & 0xff; R[k + 1] = x >> 8; }; w(0x20, (TEMP(c) - 25) * 256);
        for (let k = 0; k < 3; k++) { if (gOn) w(0x22 + 2 * k, (g[k] + 0.5 + nz() * 0.04) / sG); if (xlOn) w(0x28 + 2 * k, (a[k] + 0.01 + nz() * 0.0015) / sA); } R[0x1e] = (xlOn ? 1 : 0) | (gOn ? 2 : 0) | 4; };
      const rd = (p) => { if (p === 0x1e || p === 0x20 || p === 0x22 || p === 0x28) sample(); return R[p]; }, wr = (p, v) => { if (p === 0x12 && v & 1) { R.fill(0); R[0x0f] = 0x6c; R[0x12] = 4; return; } if (p !== 0x0f) R[p] = v; };
      B.i2cRegs(c, S, { addr: B.addrPins(c, 0x6a, ["SDO/SA0"]), fam: P.FAM.CMOS33, fmax: 1e6, size: 128, rd, wr });
      B.spiDev(c, S, { sck: "SCL", mosi: "SDA", miso: "SDO/SA0", cs: "CS", modes: [0, 3], fmax: 10e6, api: { session: B.regSpi({ isRead: (h) => h & 0x80, addr: (h) => h & 0x7f, rd: (a) => rd(a & 0x7f), wr: (a, v) => wr(a & 0x7f, v) }) } });
      c.rt.readout = () => [R[0x10] >> 4 ? "accel on" : "accel power-down (CTRL1_XL)", ...imuReadout(mo)]; } });

  /* ================================================================ ADXL345 */
  def({ id: "ADXL345", name: "ADXL345 3-axis accelerometer (I2C/SPI)", cat: "Sensors", phase: 4, sym: "IC", fid: "V", pins: "VS,VDDIO,GND,CS,SCL/SCLK,SDA/SDI,SDO/ALT,INT1", props: [...MOTION.filter((q) => !/^w|yaw/.test(q.k)), BRK],
    ds: "https://www.analog.com/media/en/technical-documentation/data-sheets/ADXL345.pdf",
    desc: "DEVID (0x00) = 0xE5. Starts in standby: set the Measure bit (POWER_CTL 0x2D = 0x08) or the data stay 0. DATA_FORMAT (0x31): bits 1:0 range ±2/4/8/16 g, bit 3 FULL_RES (3.9 mg/LSB at any range; otherwise 10 bits over the range). DATAX0 0x32 … DATAZ1 0x37, little-endian int16. BW_RATE 0x2C (default 100 Hz). I2C 0x53 with SDO/ALT low, 0x1D high. SPI mode 3, address bit 7 = read, bit 6 = multi-byte. Offsets ±40 mg. VS 2.0–3.6 V.",
    build(c) { const { S } = power(c, { vcc: "VS", vmin: 2.0, vmax: 3.9, vop: 3.6, iq: 140e-6 }); const mo = motion(c), nz = noiseOf(c); const R = new Uint8Array(64); R[0] = 0xe5; R[0x2c] = 0x0a;
      const sample = () => { if (!(R[0x2d] & 8)) { for (let k = 0x32; k < 0x38; k++) R[k] = 0; return; } const rg = R[0x31] & 3, full = R[0x31] & 8, lsb = full ? 0.0039 : (4 << rg) / 1024; const a = mo.acc();
        for (let k = 0; k < 3; k++) { let v = Math.round((a[k] + [0.02, -0.03, 0.04][k] + nz() * 0.004) / lsb); const lim = full ? (512 << rg) - 1 : 511; v = clamp(v, -lim - 1, lim) & 0xffff; R[0x32 + 2 * k] = v & 0xff; R[0x33 + 2 * k] = v >> 8; } R[0x30] = 0x83; };
      const rd = (p) => { if (p === 0x32) sample(); return R[p]; }, wr = (p, v) => { if (p > 0x1c) R[p] = v; };
      B.i2cRegs(c, S, { addr: () => (c.has("SDO/ALT") && c.v("SDO/ALT") > 1.2 ? 0x1d : 0x53), sda: "SDA/SDI", scl: "SCL/SCLK", fam: P.FAM.CMOS33, fmax: 400e3, size: 64, rd, wr });
      B.spiDev(c, S, { sck: "SCL/SCLK", mosi: "SDA/SDI", miso: "SDO/ALT", cs: "CS", modes: [3], fmax: 5e6, api: { session: B.regSpi({ isRead: (h) => h & 0x80, addr: (h) => h & 0x3f, inc: (a, h) => (h & 0x40 ? (a + 1) & 0x3f : a), rd, wr }) } });
      c.rt.readout = () => [R[0x2d] & 8 ? "measuring" : "standby (POWER_CTL 0x2D bit 3)", imuReadout(mo)[0]]; } });

  /* ================================================================ BNO085 (SH-2 over SHTP) */
  def({ id: "BNO085", name: "BNO085 9-axis IMU with sensor fusion (I2C)", cat: "Sensors", phase: 4, sym: "IC", fid: "D", pins: "VCC,GND,SCL,SDA,INT,RST,PS0,PS1,DI/ADR", props: [...MOTION, BRK],
    ds: "https://www.ceva-ip.com/wp-content/uploads/2019/10/BNO080_085-Datasheet.pdf",
    desc: "Runs its own fusion firmware and speaks SH-2 over SHTP packets. I2C 0x4A (DI/ADR low) or 0x4B. Every packet starts with a 4-byte header: length LSB, length MSB (bit 15 = continuation), channel, sequence. After reset it sends an advertisement on channel 0 and a reset message on channel 1. Enable a report with a Set Feature command (report 0xFD) on channel 2: FD, report ID, 0, 0, 0, interval µs (4 bytes LE), 0,0,0,0, 0,0,0,0. Reports arrive on channel 3 after a timestamp (FB + 4 bytes): 0x05 rotation vector (i, j, k, real as Q14 int16, accuracy Q12), 0x08 game rotation vector, 0x01 accelerometer (Q8 m/s²), 0x02 calibrated gyroscope (Q9 rad/s), 0x04 linear acceleration. INT goes low when a packet is waiting. Read the header, then the whole packet. VCC 2.4–3.6 V.",
    build(c) { const { S } = power(c, { vmin: 2.4, vmax: 3.9, vop: 3.6, iq: 12e-3 }); const mo = motion(c), nz = noiseOf(c); const q = [], feat = {}; let seq = [0, 0, 0, 0, 0, 0], cur = null, pos = 0, tReset = 0;
      const pkt = (ch, payload) => { const n = payload.length + 4; q.push([n & 0xff, n >> 8, ch, seq[ch]++ & 0xff, ...payload]); };
      const boot = () => { q.length = 0; cur = null; tReset = c.sim.t; pkt(0, [0, 1, 4, 0, 0, 0, 0x80, 6, 0x31, 0x2e, 0x30, 0x2e, 0x30, 0]); pkt(1, [1]); for (const k in feat) delete feat[k]; }; boot();
      const Q = (v, n) => { const x = i16(v * (1 << n)) & 0xffff; return [x & 0xff, x >> 8]; };
      const report = (id, sq) => { const a = mo.acc(), g = mo.gyro(), qu = mo.quat(); const st = 3; // accuracy: high
        switch (id) { case 0x05: case 0x08: return [id, sq, st, 0, ...Q(qu[1], 14), ...Q(qu[2], 14), ...Q(qu[3], 14), ...Q(qu[0], 14), ...(id === 5 ? Q(0.0349, 12) : [])];
          case 0x01: return [id, sq, st, 0, ...Q(a[0] * G0 + nz() * 0.02, 8), ...Q(a[1] * G0 + nz() * 0.02, 8), ...Q(a[2] * G0 + nz() * 0.02, 8)];
          case 0x04: return [id, sq, st, 0, ...Q(nz() * 0.02, 8), ...Q(nz() * 0.02, 8), ...Q(nz() * 0.02, 8)];
          case 0x02: return [id, sq, st, 0, ...Q(g[0] * D2R, 9), ...Q(g[1] * D2R, 9), ...Q(g[2] * D2R, 9)]; default: return null; } };
      const pump = () => { const t = c.sim.t; if (t - tReset < 0.09) return; for (const [id, f] of Object.entries(feat)) { if (t >= f.next) { f.next = t + f.dt; f.sq = (f.sq + 1) & 0xff; const r = report(+id, f.sq); if (r) pkt(3, [0xfb, 0, 0, 0, 0, ...r]); if (q.length > 40) q.splice(0, q.length - 40); } } };
      B.i2cRegs(c, S, { addr: B.addrPins(c, 0x4a, ["DI/ADR"]), fam: P.FAM.CMOS33, fmax: 400e3, raw: {
        write(b) { if (b.length < 4) return; const ch = b[2], pl = b.slice(4); if (ch === 2 && pl[0] === 0xfd) { const id = pl[1], us = pl[5] | (pl[6] << 8) | (pl[7] << 16) | (pl[8] << 24); if (us > 0) feat[id] = { dt: Math.max(us, 2500) * 1e-6, next: c.sim.t + Math.max(us, 2500) * 1e-6, sq: 0 }; else delete feat[id]; pkt(2, [0xfc, id, 0, 0, 0, ...pl.slice(5, 9), 0, 0, 0, 0, 0, 0, 0, 0]); }
          else if (ch === 1 && pl[0] === 1) boot(); else if (ch === 2 && pl[0] === 0xf9) pkt(2, [0xf8, 0, 3, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]); },
        read(n) { pump(); if (!cur || pos >= cur.length) { cur = q.shift() || [0, 0, 0, 0]; pos = 0; } const out = []; for (let k = 0; k < n; k++) out.push(pos < cur.length ? cur[pos++] : 0); if (n === 4 && cur.length > 4) { /* header-only read: the next read starts the packet again (the host re-reads it whole) */ pos = 0; q.unshift(cur); cur = null; } return out; } } });
      const int = c.has("INT") ? c.dout("INT", "CMOS", S, { od: false }) : null; if (int) { c.logic((x) => { S.read(x); pump(); return int.set(q.length ? 0 : 1); }); c.event((t) => { let e = Infinity; for (const f of Object.values(feat)) e = Math.min(e, Math.max(f.next, t + 1e-4)); return e; }); }
      const rst = c.has("RST") ? c.din("RST", P.FAM.CMOS33, S, { pull: 1 }) : null; let lr = 1; if (rst) c.logic((x) => { const v = rst.read(x); if (v && !lr) boot(); lr = v; return false; });
      c.rt.readout = () => { const qu = mo.quat(); return [`q = (${qu.map((v) => v.toFixed(3)).join(", ")})`, `reports: ${Object.keys(feat).map((k) => "0x" + (+k).toString(16)).join(" ") || "none enabled"}`]; }; } });

  /* ================================================================ LIS3MDL magnetometer */
  def({ id: "LIS3MDL", name: "LIS3MDL 3-axis magnetometer (I2C/SPI)", cat: "Sensors", phase: 4, sym: "IC", fid: "V", pins: "VDD,VDDIO,GND,SCL,SDA,SDO/SA1,CS,DRDY,INT", props: [...MOTION.filter((q) => /pitch|roll|yaw|wz|T/.test(q.k)), { k: "hx", label: "Hard-iron offset X", unit: "G", def: "0.12", env: true, min: -1, max: 1, step: 0.01 }, { k: "hy", label: "Hard-iron offset Y", unit: "G", def: "-0.05", env: true, min: -1, max: 1, step: 0.01 }, { k: "hz", label: "Hard-iron offset Z", unit: "G", def: "0", env: true, min: -1, max: 1, step: 0.01 }, { k: "incl", label: "Field inclination", unit: "°", def: "60" }, BRK],
    ds: "https://www.st.com/resource/en/datasheet/lis3mdl.pdf",
    desc: "WHO_AM_I (0x0F) = 0x3D. Powers up in power-down: CTRL_REG3 (0x22) = 0 for continuous conversion. CTRL_REG2 (0x21) bits 6:5 full scale ±4/8/12/16 gauss (6842/3421/2281/1711 LSB/gauss). OUT_X_L 0x28 … OUT_Z_H 0x2D little-endian int16; TEMP_OUT 0x2E (8 LSB/°C, 0 = 25 °C). For multi-byte I2C reads set bit 7 of the register address (0xA8). Earth field ≈ 0.5 G; heading = atan2(−Y, X) when level. Board magnets and steel add a hard-iron offset: calibrate (min/max per axis). I2C 0x1C (SA1 low) or 0x1E. VDD 1.9–3.6 V.",
    build(c) { const { S } = power(c, { vcc: "VDD", vmin: 1.9, vmax: 4.8, vop: 3.6, iq: 0.27e-3 }); const mo = motion(c), nz = noiseOf(c); const R = new Uint8Array(64); R[0x0f] = 0x3d; R[0x20] = 0x10; R[0x22] = 0x03;
      const sample = () => { if ((R[0x22] & 3) === 3 || (R[0x22] & 3) === 2) return; const sens = [6842, 3421, 2281, 1711][(R[0x21] >> 5) & 3]; const m = magField(c, mo);
        for (let k = 0; k < 3; k++) { const v = i16((m[k] + nz() * 0.003) * sens) & 0xffff; R[0x28 + 2 * k] = v & 0xff; R[0x29 + 2 * k] = v >> 8; } const tv = i16((TEMP(c) - 25) * 8) & 0xffff; R[0x2e] = tv & 0xff; R[0x2f] = tv >> 8; R[0x27] = 0x0f; if ((R[0x22] & 3) === 1) R[0x22] |= 3; };
      const rd = (p) => { if (p === 0x27 || p === 0x28) sample(); return R[p]; }, wr = (p, v) => { if (p === 0x21 && v & 4) { R.fill(0); R[0x0f] = 0x3d; R[0x20] = 0x10; R[0x22] = 3; return; } if (p !== 0x0f) R[p] = v; };
      B.i2cRegs(c, S, { addr: B.addrPins(c, 0x1c, ["", "SDO/SA1"]), fam: P.FAM.CMOS33, fmax: 400e3, size: 64, rd, wr, msbInc: true });
      B.spiDev(c, S, { sck: "SCL", mosi: "SDA", miso: "SDO/SA1", cs: "CS", modes: [0, 3], fmax: 10e6, api: { session: B.regSpi({ isRead: (h) => h & 0x80, addr: (h) => h & 0x3f, inc: (a, h) => (h & 0x40 ? (a + 1) & 0x3f : a), rd, wr }) } });
      c.rt.readout = () => { const m = magField(c, mo); return [(R[0x22] & 3) === 3 ? "power-down (CTRL_REG3 0x22 = 0)" : "continuous", `B = (${m.map((v) => v.toFixed(3)).join(", ")}) G · heading ${mo.yaw().toFixed(0)}°`]; }; } });

  /* ================================================================ magnetic angle encoders */
  // the magnet angle: from a motor in the circuit ("on the shaft of") or the angle property
  function shaftAngle(c) { let m = null; c.rt.link = (rts) => { const ref = (c.p.shaft || "").trim(); m = ref && rts[ref] ? rts[ref] : null; };
    const f = () => { if (m && m.angle) return ((m.angle() % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI); return ((c.num("ang", 0) % 360 + 360) % 360) * D2R; }; f.speed = () => (m && m.speed ? m.speed() : 0); return f; }
  const ENCP = [{ k: "ang", label: "Magnet angle", unit: "°", def: "0", env: true, min: 0, max: 360 }, { k: "shaft", label: "Or: on the shaft of (part ref)", def: "" }, { k: "gap", label: "Magnet to chip distance", unit: "mm", def: "1.5", env: true, min: 0.2, max: 6, step: 0.1 }];
  const fieldMT = (gap) => 150 * Math.exp(-(gap - 0.5) / 1.3);   // mT at the die for a 6×2.5 mm diametric magnet (approx.)
  def({ id: "AS5600", name: "AS5600 12-bit magnetic angle sensor (I2C)", cat: "Sensors", phase: 4, sym: "IC", fid: "V", pins: "VDD5V,VDD3V3,OUT,GND,PGO,SDA,SCL,DIR", props: ENCP,
    ds: "https://ams-osram.com/products/sensor-solutions/position-sensors/ams-as5600-position-sensor",
    desc: "Fixed address 0x36. RAW ANGLE 0x0C–0x0D (12 bits, big-endian), ANGLE 0x0E–0x0F (scaled between ZPOS 0x01–0x02 and MPOS 0x03–0x04). STATUS 0x0B: MD bit 5 magnet detected, ML bit 4 too weak (gap too large), MH bit 3 too strong. AGC 0x1A, MAGNITUDE 0x1B–0x1C. OUT gives the angle as an analog voltage 0–VDD (default) - read it with an ADC. DIR low = clockwise increases. 5 V on VDD5V (internal LDO) or 3.3 V with VDD5V and VDD3V3 tied together. Needs 30–90 mT (magnet 0.5–3 mm away).",
    build(c) { const S5 = c.supply("VDD5V", "GND", { vmin: 3.0, vmax: 6.5, vop: 5.5, iq: 6.5e-3, vnom: 5 }); const S = { get ok() { return S5.ok; }, get vcc() { return S5.vcc; }, read: (x) => S5.read(x), vn: S5.vn, gn: S5.gn }; const th = shaftAngle(c), nz = noiseOf(c); const R = new Uint8Array(256);
      const raw = () => { let a = th() / (2 * Math.PI) * 4096; if (c.has("DIR") && c.v("DIR") > 1.5) a = 4096 - a; return (Math.round(a + nz() * 0.6) % 4096 + 4096) % 4096; };
      const st = () => { const B_ = fieldMT(c.num("gap", 1.5)); return (B_ > 30 && B_ < 90 ? 0x20 : B_ <= 30 ? (B_ > 10 ? 0x30 : 0x10) : 0x28); };
      const scaled = () => { const z = ((R[1] & 15) << 8) | R[2], mp = ((R[3] & 15) << 8) | R[4]; const r = raw(); if (!z && !mp) return r; const span = ((mp - z) % 4096 + 4096) % 4096 || 4096; const d = ((r - z) % 4096 + 4096) % 4096; return Math.min(4095, Math.round(d * 4095 / span)); };
      B.i2cRegs(c, S, { addr: 0x36, fam: P.FAM.CMOS33, tol5: true, fmax: 1e6, size: 256, rd: (p) => { const B_ = fieldMT(c.num("gap", 1.5)); switch (p) { case 0x0b: return st(); case 0x0c: return raw() >> 8; case 0x0d: return raw() & 0xff; case 0x0e: return scaled() >> 8; case 0x0f: return scaled() & 0xff; case 0x1a: return clamp(Math.round(128 - (B_ - 60) * 1.5), 0, 255); case 0x1b: return (clamp(Math.round(B_ * 40), 0, 4095)) >> 8; case 0x1c: return clamp(Math.round(B_ * 40), 0, 4095) & 0xff; default: return R[p]; } },
        wr: (p, v) => { if (p <= 0x09) R[p] = v; } });
      const out = c.has("OUT") ? c.add(new C.Drive(c.n("OUT"), S5.gn, { Ron: 50, V: 0 })) : null; if (out) c.accept((x) => { S5.read(x); out.V = S5.ok && (st() & 0x20) ? S5.vcc * scaled() / 4096 : 0; });
      c.rt.readout = () => [`${(th() / D2R).toFixed(1)}° · raw ${raw()}`, (st() & 0x20) && !(st() & 0x18) ? "magnet OK" : st() & 0x10 ? "magnet too weak (closer)" : "magnet too strong (farther)"]; c.rt.angle = () => th(); } });

  def({ id: "AS5048A", name: "AS5048A 14-bit magnetic angle sensor (SPI)", cat: "Sensors", phase: 4, sym: "IC", fid: "V", pins: "VDD5V,VDD3V,GND,CSN,CLK,MOSI,MISO,PWM", props: ENCP,
    ds: "https://ams-osram.com/products/sensor-solutions/position-sensors/ams-as5048a-high-resolution-position-sensor",
    desc: "SPI mode 1 (CPOL 0, CPHA 1), 16-bit frames, up to 10 MHz. Command: bit 15 even parity, bit 14 = 1 read, bits 13:0 address; the answer comes in the NEXT frame (send 0xFFFF = read angle 0x3FFF twice, or a NOP 0x0000 after). Answer: bit 15 parity, bit 14 error flag, bits 13:0 data. 0x3FFF angle (14 bits), 0x3FFE magnitude, 0x3FFD diagnostics + AGC (bit 8 OCF, 9 COF, 10 COMP low = field too strong, 11 COMP high = too weak), 0x0001 clear error flag. A wrong parity sets the error flag. PWM output 1 kHz. VDD 3.3 V (VDD5V and VDD3V tied) or 5 V on VDD5V.",
    build(c) { const S = c.supply("VDD5V", "GND", { vmin: 3.0, vmax: 7, vop: 5.5, iq: 15e-3, vnom: 5 }); const th = shaftAngle(c), nz = noiseOf(c); let pend = 0, ef = 0;
      const par = (v) => { let p = 0; for (let k = 0; k < 15; k++) p ^= (v >> k) & 1; return p; };
      const val = (a) => { const B_ = fieldMT(c.num("gap", 1.5)); if (a === 0x3fff) return (Math.round(th() / (2 * Math.PI) * 16384 + nz() * 1.5) % 16384 + 16384) % 16384; if (a === 0x3ffe) return clamp(Math.round(B_ * 60), 0, 16383); if (a === 0x3ffd) return 0x100 | (B_ > 90 ? 0x400 : 0) | (B_ < 30 ? 0x800 : 0) | clamp(Math.round(255 - B_ * 2), 0, 255); if (a === 0x0001) { const e = ef; ef = 0; return e; } return 0; };
      B.spiDev(c, S, { sck: "CLK", mosi: "MOSI", miso: "MISO", cs: "CSN", modes: [1], fmax: 10e6, api: { *session() { for (;;) { let ans = val(pend) & 0x3fff; if (ef) ans |= 0x4000; ans |= par(ans) << 15; const hi = yield ans >> 8, lo = yield ans & 0xff; const cmd = (hi << 8) | lo; if (par(cmd & 0x7fff) !== (cmd >> 15)) ef = 1; pend = cmd & 0x4000 ? cmd & 0x3fff : 0; } } } });
      const pw = c.has("PWM") ? c.dout("PWM", "CMOS", S, {}) : null; if (pw) { c.logic((x, t) => { S.read(x); const d = (16 + 4095 * th() / (2 * Math.PI)) / 4119; return pw.set(((t * 1000) % 1) < d ? 1 : 0); }); c.event((t) => { const d = (16 + 4095 * th() / (2 * Math.PI)) / 4119, ph = (t * 1000) % 1; return t + ((ph < d ? d : 1) - ph) / 1000 + 1e-9; }); }
      c.rt.readout = () => [`${(th() / D2R).toFixed(2)}° · ${val(0x3fff)} of 16384`]; c.rt.angle = () => th(); } });

  def({ id: "MT6701", name: "MT6701 14-bit magnetic angle sensor (I2C/ABZ/analog)", cat: "Sensors", phase: 4, sym: "IC", fid: "V", pins: "VDD,GND,SDA,SCL,A,B,Z,OUT,MODE", props: [...ENCP, { k: "ppr", label: "ABZ resolution (pulses per turn)", def: "1024" }],
    ds: "https://www.magntek.com.cn/upload/MT6701_Rev.1.8.pdf",
    desc: "Fixed I2C address 0x06. Angle: register 0x03 holds bits 13:6, register 0x04 bits 7:2 hold bits 5:0 (angle = ((r3 << 6) | (r4 >> 2)) × 360 / 16384). Incremental A/B/Z outputs at the programmed resolution (here a property, 1–1024 pulses per turn) and an analog OUT 0–VDD. VDD 3.3 or 5 V. Needs 30–120 mT.",
    build(c) { const S = c.supply("VDD", "GND", { vmin: 3.0, vmax: 6, vop: 5.5, iq: 12e-3, vnom: 3.3 }); const th = shaftAngle(c), nz = noiseOf(c); const code = () => (Math.round(th() / (2 * Math.PI) * 16384 + nz() * 1.2) % 16384 + 16384) % 16384;
      B.i2cRegs(c, S, { addr: 0x06, fam: P.FAM.CMOS33, tol5: true, fmax: 1e6, size: 256, rd: (p) => (p === 3 ? code() >> 6 : p === 4 ? (code() & 0x3f) << 2 : 0), wr: () => {} });
      const O = ["A", "B", "Z"].filter((p) => c.has(p)).map((p) => [p, c.dout(p, "CMOS", S, {})]); const ppr = () => clamp(Math.round(c.num("ppr", 1024)), 1, 1024);
      if (O.length) { c.logic((x, t) => { S.read(x); const q = Math.floor(th() / (2 * Math.PI) * ppr() * 4), ph = ((q % 4) + 4) % 4; let ch = false; for (const [p, d] of O) ch = d.set(p === "A" ? (ph === 1 || ph === 2 ? 1 : 0) : p === "B" ? (ph >= 2 ? 1 : 0) : ((q % (4 * ppr())) + 4 * ppr()) % (4 * ppr()) === 0 ? 1 : 0) || ch; return ch; }); c.event((t) => { const w = Math.abs(th.speed()); return w > 1e-6 ? t + Math.min(1e-3, 0.25 * 2 * Math.PI / (ppr() * 4) / w) : Infinity; }); }
      const out = c.has("OUT") ? c.add(new C.Drive(c.n("OUT"), S.gn, { Ron: 100, V: 0 })) : null; if (out) c.accept((x) => { S.read(x); out.V = S.ok ? S.vcc * code() / 16384 : 0; });
      c.rt.readout = () => [`${(th() / D2R).toFixed(2)}° · ${code()} of 16384`]; c.rt.angle = () => th(); } });

  /* ================================================================ time-of-flight distance */
  const TOFP = [{ k: "d", label: "Distance to target", unit: "mm", def: "500", env: true, min: 0, max: 5000 }, { k: "refl", label: "Target reflectance", unit: "%", def: "50", env: true, min: 3, max: 90 }, { k: "amb", label: "Ambient light (sunlight = 100)", unit: "%", def: "5", env: true, min: 0, max: 100 }];
  def({ id: "VL53L1X", name: "VL53L1X time-of-flight distance sensor (I2C)", cat: "Sensors", phase: 4, sym: "IC", fid: "V", pins: "VIN,GND,SDA,SCL,XSHUT,GPIO1", props: [...TOFP, BRK],
    ds: "https://www.st.com/resource/en/datasheet/vl53l1x.pdf",
    desc: "I2C 0x29 (8-bit 0x52), 16-bit register addresses, big-endian. Model ID 0x010F = 0xEA, module type 0x0110 = 0xCC. Boot: wait for FIRMWARE__SYSTEM_STATUS (0x00E5) = 1. ST's ULD driver writes its default configuration (0x2D–0x87) and starts ranging with SYSTEM__MODE_START (0x0087) = 0x40. Data ready: GPIO__TIO_HV_STATUS (0x0031) bit 0 = 0 (active-low by default) and GPIO1 goes low. Distance in mm: 0x0096–0x0097; range status 0x0089 (9 = valid in this model, 4/2 = out of range / signal fail; the ULD driver maps it to 0); clear with SYSTEM__INTERRUPT_CLEAR (0x0086) = 1. Timing budget 20–1000 ms (default 100 ms in this model, set by 0x005E/0x0061 as in the ULD driver's tables, approximated), range 40 mm–4 m in long mode (less in bright light and on dark targets); ±5 mm noise. The address can be changed (0x0001 = new 7-bit address) - hold the other sensors in reset with XSHUT to give each one its own. XSHUT low = off. VIN 2.6–3.5 V (breakouts 2.6–5.5 V).",
    build(c) { const { S } = power(c, { vcc: "VIN", vmin: 2.6, vmax: 3.6, vop: 3.5, iq: 18e-3 }); const nz = noiseOf(c); const R = new Uint8Array(0x10000); R[0x010f] = 0xea; R[0x0110] = 0xcc; R[0x0111] = 0x10; R[0x00e5] = 0; R[0x0031] = 0x03; R[0x0030] = 0x01;
      let addr = 0x29, t0 = -1, ranging = false, tb = 0.1, nextT = 0, dist = 0, stat = 0, on = false; const xs = c.has("XSHUT") ? c.din("XSHUT", P.FAM.CMOS33, S, { pull: 1 }) : null;
      const measure = () => { const d = c.num("d", 500), refl = c.num("refl", 50), amb = c.num("amb", 5); const max = 4000 * Math.sqrt(refl / 50) * (1 - 0.7 * amb / 100); if (d > max || d < 30) { stat = 2; dist = d < 30 ? 0 : 8191; } else { stat = 9; dist = Math.round(d + nz() * (1 + d / 400) * Math.sqrt(0.1 / tb)); } R[0x0096] = dist >> 8; R[0x0097] = dist & 0xff; R[0x0089] = stat; R[0x0031] = 0x02; };
      const update = () => { const t = c.sim.t; if (on && t0 >= 0 && t - t0 > 0.0012) R[0x00e5] = 1; if (ranging && t >= nextT && R[0x0031] & 1) { measure(); nextT = t + tb; } };
      B.i2cRegs(c, S, { addr: () => addr, fam: P.FAM.CMOS33, tol5: false, fmax: 400e3, a16: true, regs: R, rd: (p) => { update(); return R[p]; },
        wr: (p, v) => { R[p] = v; if (p === 0x0001) { addr = v & 0x7f; } else if (p === 0x0087) { ranging = v === 0x40 || v === 0x10; nextT = c.sim.t + tb; } else if (p === 0x0086 && v & 1) { R[0x0031] = 0x03; } else if (p === 0x005e || p === 0x0061) { const v5 = (R[0x005e] << 8) | R[0x005f]; tb = clamp(v5 ? (v5 & 0xff) * 2 ** (v5 >> 8) * 1.65e-6 * 4 : 0.1, 0.02, 1); } } });
      const g1 = c.has("GPIO1") ? c.dout("GPIO1", "CMOS", S, { od: true }) : null;
      c.logic((x) => { S.read(x); const en = S.ok && (!xs || xs.read(x)); if (en && !on) { on = true; t0 = c.sim.t; addr = 0x29; ranging = false; R[0x00e5] = 0; } else if (!en && on) { on = false; } if (!on) R[0x00e5] = 0; update(); return g1 ? g1.set(on && ranging && !(R[0x0031] & 1) ? 0 : "z") : false; });
      c.event((t) => (ranging && R[0x0031] & 1 && nextT > t ? nextT : on && R[0x00e5] === 0 && t0 + 0.0013 > t ? t0 + 0.0013 : Infinity));
      const _ac = c.rt.i2c.addr; c.rt.i2c.addr = () => (on ? _ac() : -1);
      c.rt.readout = () => [on ? (R[0x00e5] ? (ranging ? `ranging · ${dist} mm` : "booted, idle") : "booting") : "off (XSHUT low)", `address 0x${addr.toString(16)}`]; } });

  def({ id: "VL53L5CX", name: "VL53L5CX 8×8 multizone time-of-flight sensor (I2C)", cat: "Sensors", phase: 4, sym: "IC", fid: "D", pins: "AVDD,IOVDD,GND,SDA,SCL,LPN,INT,I2C_RST", props: [...TOFP, { k: "wall", label: "Scene", def: "flat wall", opts: ["flat wall", "box in front of a wall", "slope (floor)"] }],
    ds: "https://www.st.com/resource/en/datasheet/vl53l5cx.pdf",
    desc: "I2C 0x29 (8-bit 0x52), 16-bit addresses. The sensor runs ST firmware that the host uploads at every power-up (≈ 86 kB through the ULD driver's vl53l5cx_init(); about 2 s at 400 kHz) - nothing works until it is loaded. Device ID: write 0x7FFF = 0, read 0x0000 = 0xF0 and 0x0001 = 0x02, write 0x7FFF = 2. This model keeps the identity, the upload and the start/stop handshake and gives the 4×4 or 8×8 distances in a simplified block at 0x2C00 (16 or 64 big-endian uint16 mm, after a ready flag at 0x2BFF = 1; write 0x2BFF = 0 to acknowledge). Resolution at 0x2BFE (16 or 64), frequency 0x2BFD (Hz, 1–15 at 8×8, 1–60 at 4×4), start 0x2BFC = 1. Field of view 45° × 45°, 4 m max. AVDD 3.3 V, IOVDD 1.8 or 3.3 V.",
    build(c) { const S = c.supply("AVDD", "GND", { vmin: 2.8, vmax: 3.6, vop: 3.5, iq: 50e-3, vnom: 3.3 }); const nz = noiseOf(c); const R = new Uint8Array(0x10000); let page = 0, up = 0, run = false, nextT = 0, res = 16, hz = 10;
      const frame = () => { const n = Math.sqrt(res), d0 = c.num("d", 500), sc = c.p.wall || "flat wall"; for (let i = 0; i < res; i++) { const r = Math.floor(i / n), q = i % n, ax = (q - (n - 1) / 2) / n * 0.8, ay = (r - (n - 1) / 2) / n * 0.8;
          let d = d0 / Math.cos(Math.hypot(ax, ay)); if (sc === "box in front of a wall" && Math.abs(q - (n - 1) / 2) < n / 4 && Math.abs(r - (n - 1) / 2) < n / 4) d = d0 * 0.5; if (sc === "slope (floor)") d = d0 / Math.max(0.15, 0.5 + ay * 1.5); d = clamp(Math.round(d + nz() * 3), 0, 4000); R[0x2c00 + 2 * i] = d >> 8; R[0x2c01 + 2 * i] = d & 0xff; } R[0x2bff] = 1; };
      B.i2cRegs(c, S, { addr: 0x29, fam: P.FAM.CMOS33, fmax: 1e6, a16: true, regs: R, rd: (p) => { if (page === 0 && p === 0) return 0xf0; if (page === 0 && p === 1) return 0x02; if (run && c.sim.t >= nextT && !R[0x2bff]) { frame(); nextT = c.sim.t + 1 / hz; } return R[p]; },
        wr: (p, v) => { if (p === 0x7fff) { page = v; return; } if (p < 0x2bf0 || p > 0x2bff) { up++; R[p] = v; return; } R[p] = v; if (p === 0x2bfe) res = v === 64 ? 64 : 16; if (p === 0x2bfd) hz = clamp(v, 1, res === 64 ? 15 : 60); if (p === 0x2bfc) { if (v && up < 80000) { c.warn("fw", `ranging started but only ${up} bytes of the ≈ 86 kB firmware were uploaded: run the ULD init first (no data)`, "warn"); run = false; } else { run = !!v; nextT = c.sim.t + 1 / hz; } } } });
      const int = c.has("INT") ? c.dout("INT", "CMOS", S, { od: true }) : null; if (int) { c.logic((x) => { S.read(x); return int.set(R[0x2bff] ? 0 : "z"); }); c.event((t) => (run && !R[0x2bff] && nextT > t ? nextT : Infinity)); }
      c.rt.readout = () => [up < 80000 ? `firmware ${Math.round(up / 860)} % uploaded` : run ? `ranging ${Math.sqrt(res)}×${Math.sqrt(res)} at ${hz} Hz` : "ready"]; } });

  /* ================================================================ pressure */
  /* MS5837-30BA: PROM coefficients and the datasheet first + second order compensation; raw D1/D2 found by inverting it */
  def({ id: "MS5837", name: "MS5837-30BA water pressure sensor (I2C)", cat: "Sensors", phase: 4, sym: "IC", fid: "V", pins: "VDD,GND,SDA,SCL", props: [{ k: "depth", label: "Depth in water", unit: "m", def: "0", env: true, min: 0, max: 290, step: 0.1 }, { k: "patm", label: "Air pressure", unit: "mbar", def: "1013.25" }, { k: "rho", label: "Water density", unit: "kg/m³", def: "1029" }, { k: "T", label: "Water temperature", unit: "°C", def: "18", env: true, min: -20, max: 85 }],
    ds: "https://www.te.com/commerce/DocumentDelivery/DDEController?Action=showdoc&DocId=Data+Sheet%7FMS5837-30BA%7FB1%7Fpdf%7FEnglish%7FENG_DS_MS5837-30BA_B1.pdf",
    desc: "Fixed address 0x76. Commands (no registers): 0x1E reset (wait 10 ms), 0xA0–0xAC read PROM words C0–C6 (C0 bits 15:12 = CRC-4), 0x40–0x4A start pressure conversion D1 (OSR 256–8192: 0.6–18 ms), 0x50–0x5A start temperature D2, 0x00 read the 24-bit result (reads 0 if the conversion is not finished or none was started). Compute: dT = D2 − C5·2⁸, TEMP = 2000 + dT·C6/2²³ (0.01 °C), OFF = C2·2¹⁶ + C4·dT/2⁷, SENS = C1·2¹⁵ + C3·dT/2⁸, P = (D1·SENS/2²¹ − OFF)/2¹³ in 0.1 mbar; then the second-order correction. 0–30 bar (≈ 290 m of sea water). VDD 1.5–3.6 V.",
    build(c) { const S = c.supply("VDD", "GND", { vmin: 1.5, vmax: 4, vop: 3.6, iq: 0.6e-6, vnom: 3.3 }); const nz = noiseOf(c); const Cc = [0, 34982, 36352, 20328, 22354, 26646, 26146, 0];
      const crc4 = (n) => { const w = n.slice(); w[0] &= 0x0fff; w[7] = 0; let r = 0; for (let k = 0; k < 16; k++) { r ^= k & 1 ? w[k >> 1] & 0xff : w[k >> 1] >> 8; for (let b = 8; b > 0; b--) r = r & 0x8000 ? (r << 1) ^ 0x3000 : r << 1; r &= 0xffff; } return (r >> 12) & 0xf; }; Cc[0] = crc4(Cc) << 12 | 0x0a1;
      const comp = (D1, D2) => { const dT = D2 - Cc[5] * 256; let TEMP = 2000 + dT * Cc[6] / 8388608; let OFF = Cc[2] * 65536 + Cc[4] * dT / 128, SENS = Cc[1] * 32768 + Cc[3] * dT / 256; let Ti, OFFi, SENSi;
        if (TEMP < 2000) { Ti = 3 * dT * dT / 8589934592; OFFi = 3 * (TEMP - 2000) ** 2 / 2; SENSi = 5 * (TEMP - 2000) ** 2 / 8; if (TEMP < -1500) { OFFi += 7 * (TEMP + 1500) ** 2; SENSi += 4 * (TEMP + 1500) ** 2; } } else { Ti = 2 * dT * dT / 137438953472; OFFi = (TEMP - 2000) ** 2 / 16; SENSi = 0; }
        OFF -= OFFi; SENS -= SENSi; TEMP -= Ti; return { T: TEMP / 100, P: ((D1 * SENS / 2097152 - OFF) / 8192) / 10 }; };
      const inv = (Pmb, Tc) => { let lo = 0, hi = 16777215; for (let k = 0; k < 40; k++) { const m = (lo + hi) / 2; if (comp(1e7, m).T < Tc) lo = m; else hi = m; } const D2 = Math.round(lo); lo = 0; hi = 16777215; for (let k = 0; k < 40; k++) { const m = (lo + hi) / 2; if (comp(m, D2).P < Pmb) lo = m; else hi = m; } return [clamp(Math.round(lo), 0, 16777215), D2]; };
      let conv = null, res = 0, prom = false;
      const target = () => [c.num("patm", 1013.25) + c.num("rho", 1029) * G0 * c.num("depth", 0) / 100 + nz() * 0.2, c.num("T", 18) + nz() * 0.01];
      B.i2cRegs(c, S, { addr: 0x76, fam: P.FAM.CMOS33, fmax: 400e3, raw: { write(b) { const cmd = b[0]; if (cmd === 0x1e) { conv = null; prom = true; } else if ((cmd & 0xf0) === 0x40 || (cmd & 0xf0) === 0x50) { const osr = (cmd >> 1) & 7; conv = { what: cmd & 0x10 ? 2 : 1, done: c.sim.t + [0.56, 1.1, 2.17, 4.32, 8.61, 17.2][Math.min(5, osr)] * 1e-3 }; } else if (cmd >= 0xa0 && cmd <= 0xae) conv = { prom: (cmd - 0xa0) >> 1 }; else if (cmd === 0) conv = conv || { none: true }; this.last = cmd; },
        read(n) { if (conv && conv.prom != null) { const w = Cc[conv.prom] || 0; return [w >> 8, w & 0xff].slice(0, n); } if (conv && conv.what) { if (c.sim.t < conv.done) { c.warn("early", "ADC read before the conversion finished: the result is 0 (wait ≥ the conversion time for the OSR)", "info"); return [0, 0, 0]; } const [Pm, Tc] = target(); const r = inv(Pm, Tc)[conv.what === 1 ? 0 : 1]; conv = null; res = r; return [(r >> 16) & 0xff, (r >> 8) & 0xff, r & 0xff].slice(0, n); } return [0, 0, 0].slice(0, n); } } });
      c.rt.readout = () => { const [Pm, Tc] = target(); return [`${Pm.toFixed(1)} mbar · ${Tc.toFixed(2)} °C`, prom ? "" : "send reset 0x1E first"]; }; void res; } });

  /* Bosch BMP390: calibration in NVM, the datasheet's floating-point compensation; the raw values are found by inverting it */
  const ALT = [{ k: "alt", label: "Altitude", unit: "m", def: "0", env: true, min: -400, max: 9000 }, { k: "p0", label: "Sea-level pressure", unit: "hPa", def: "1013.25" }, { k: "T", label: "Air temperature", unit: "°C", def: "22", env: true, min: -40, max: 85 }];
  const pAlt = (c) => c.num("p0", 1013.25) * Math.pow(1 - 2.25577e-5 * c.num("alt", 0), 5.25588);
  def({ id: "BMP390", name: "BMP390 barometric pressure sensor (I2C/SPI)", cat: "Sensors", phase: 4, sym: "IC", fid: "V", pins: "VDD,VDDIO,GND,SCK,SDI,SDO,CSB,INT", props: [...ALT, BRK],
    ds: "https://www.bosch-sensortec.com/media/boschsensortec/downloads/datasheets/bst-bmp390-ds002.pdf",
    desc: "CHIP_ID (0x00) = 0x60. Starts in sleep mode: PWR_CTRL (0x1B) = 0x33 (pressure + temperature on, normal mode) or 0x13 for one forced measurement. Data little-endian 24-bit: pressure 0x04–0x06, temperature 0x07–0x09; STATUS 0x03: bit 5 pressure ready, bit 6 temperature ready. Calibration NVM_PAR_T1 … NVM_PAR_P11 at 0x31–0x45: apply the compensation from the datasheet (section 9). OSR 0x1C, ODR 0x1D, IIR 0x1F. CMD 0x7E = 0xB6 soft reset. Resolution 0.016 Pa (≈ 0.25 cm at OSR ×32). I2C 0x76 (SDO low) or 0x77; SPI mode 0/3. VDD 1.65–3.6 V.",
    build(c) { const { S } = power(c, { vcc: "VDD", vmin: 1.65, vmax: 4.25, vop: 3.6, iq: 3.4e-6, pulls: ["SDI", "SCK"] }); const nz = noiseOf(c); const R = new Uint8Array(128); R[0] = 0x60; R[1] = 0x01; R[3] = 0x10;
      // NVM coefficients (a real part's values)
      const NV = { T1: 27620, T2: 18934, T3: -7, P1: 2152, P2: 3092, P3: 33, P4: 0, P5: 24994, P6: 30580, P7: 3, P8: -6, P9: 16127, P10: 2, P11: -60 };
      const put = (a, v, n, sgn) => { v = sgn && v < 0 ? v + (1 << (8 * n)) : v; for (let k = 0; k < n; k++) R[a + k] = (v >> (8 * k)) & 0xff; };
      put(0x31, NV.T1, 2); put(0x33, NV.T2, 2); put(0x35, NV.T3, 1, 1); put(0x36, NV.P1, 2, 1); put(0x38, NV.P2, 2, 1); put(0x3a, NV.P3, 1, 1); put(0x3b, NV.P4, 1, 1); put(0x3c, NV.P5, 2); put(0x3e, NV.P6, 2); put(0x40, NV.P7, 1, 1); put(0x41, NV.P8, 1, 1); put(0x42, NV.P9, 2, 1); put(0x44, NV.P10, 1, 1); put(0x45, NV.P11, 1, 1);
      const q = { T1: NV.T1 / 2 ** -8, T2: NV.T2 / 2 ** 30, T3: NV.T3 / 2 ** 48, P1: (NV.P1 - 2 ** 14) / 2 ** 20, P2: (NV.P2 - 2 ** 14) / 2 ** 29, P3: NV.P3 / 2 ** 32, P4: NV.P4 / 2 ** 37, P5: NV.P5 / 2 ** -3, P6: NV.P6 / 2 ** 6, P7: NV.P7 / 2 ** 8, P8: NV.P8 / 2 ** 15, P9: NV.P9 / 2 ** 48, P10: NV.P10 / 2 ** 48, P11: NV.P11 / 2 ** 65 };
      const compT = (ut) => { const d1 = ut - q.T1, d2 = d1 * q.T2; return d2 + d1 * d1 * q.T3; };
      const compP = (up, t) => { const o1 = q.P6 * t, o2 = q.P7 * t * t, o3 = q.P8 * t * t * t, out1 = q.P5 + o1 + o2 + o3; const s1 = q.P2 * t, s2 = q.P3 * t * t, s3 = q.P4 * t * t * t, out2 = up * (q.P1 + s1 + s2 + s3); const d1 = up * up, d2 = q.P9 + q.P10 * t, d3 = d1 * d2, d4 = d3 + up * up * up * q.P11; return out1 + out2 + d4; };
      const bis = (f, y, lo, hi) => { const up = f(hi) > f(lo); for (let k = 0; k < 50; k++) { const m = (lo + hi) / 2; if ((f(m) < y) === up) lo = m; else hi = m; } return Math.round((lo + hi) / 2); };
      const sample = () => { const mode = (R[0x1b] >> 4) & 3; if (!mode) return; const T = c.num("T", 22) + nz() * 0.005, Pa = pAlt(c) * 100 + nz() * 0.6; const ut = bis(compT, T, 0, 16777215), tc = compT(ut), up = bis((u) => compP(u, tc), Pa, 0, 16777215);
        if (R[0x1b] & 1) put(0x04, up, 3); if (R[0x1b] & 2) put(0x07, ut, 3); R[3] = 0x10 | (R[0x1b] & 1 ? 0x20 : 0) | (R[0x1b] & 2 ? 0x40 : 0); if (mode !== 3) R[0x1b] &= 0xcf; };
      const rd = (p) => { if (p === 0x03 || p === 0x04 || p === 0x07) sample(); return R[p]; }, wr = (p, v) => { if (p === 0x7e && v === 0xb6) { const keep = R.slice(0x31, 0x46); R.fill(0); R[0] = 0x60; R[1] = 1; R[3] = 0x10; R.set(keep, 0x31); return; } if (p >= 0x15 && p !== 0x7e) R[p] = v; };
      B.i2cRegs(c, S, { addr: B.addrPins(c, 0x76, ["SDO"]), sda: "SDI", scl: "SCK", fam: P.FAM.CMOS33, fmax: 3.4e6, size: 128, rd, wr });
      B.spiDev(c, S, { sck: "SCK", mosi: "SDI", miso: "SDO", cs: "CSB", modes: [0, 3], fmax: 10e6, api: { session: B.regSpi({ isRead: (h) => h & 0x80, addr: (h) => h & 0x7f, dummy: 1, rd: (a) => rd(a & 0x7f), wr: (a, v) => wr(a & 0x7f, v) }) } });
      c.rt.readout = () => [`${pAlt(c).toFixed(2)} hPa · ${c.num("T", 22).toFixed(1)} °C`, (R[0x1b] >> 4) & 3 ? "measuring" : "sleep (PWR_CTRL 0x1B)"]; } });

  def({ id: "BME280", name: "BME280 humidity, pressure and temperature sensor (I2C/SPI)", cat: "Sensors", phase: 4, sym: "IC", fid: "V", pins: "VDD,VDDIO,GND,SCK,SDI,SDO,CSB", props: [...ALT, { k: "rh", label: "Relative humidity", unit: "%", def: "45", env: true, min: 0, max: 100 }, BRK],
    ds: "https://www.bosch-sensortec.com/media/boschsensortec/downloads/datasheets/bst-bme280-ds002.pdf",
    desc: "CHIP_ID (0xD0) = 0x60 (a BMP280 reads 0x58 and has no humidity). Starts in sleep: write ctrl_hum (0xF2, osrs_h) BEFORE ctrl_meas (0xF4: osrs_t bits 7:5, osrs_p 4:2, mode 1:0 = 11 normal / 01 forced) - ctrl_hum only takes effect after a write to ctrl_meas. Data burst 0xF7–0xFE: press msb, lsb, xlsb[7:4], temp msb, lsb, xlsb[7:4], hum msb, lsb. Calibration dig_T1–dig_P9 at 0x88–0x9F (little-endian), dig_H1 0xA1, dig_H2–H6 0xE1–0xE7: use the datasheet's integer compensation (BME280_compensate_T_int32 …). A channel that is off reads 0x80000 (0x8000 humidity). Reset 0xE0 = 0xB6. I2C 0x76 (SDO low) or 0x77; SPI mode 0/3. VDD 1.71–3.6 V.",
    build(c) { const { S } = power(c, { vcc: "VDD", vmin: 1.71, vmax: 4.25, vop: 3.6, iq: 3.6e-6, pulls: ["SDI", "SCK"] }); const nz = noiseOf(c); const R = new Uint8Array(256); R[0xd0] = 0x60; let hum = 0, humPend = 0;
      const K = { T1: 27504, T2: 26435, T3: -1000, P1: 36477, P2: -10685, P3: 3024, P4: 2855, P5: 140, P6: -7, P7: 15500, P8: -14600, P9: 6000, H1: 75, H2: 362, H3: 0, H4: 313, H5: 50, H6: 30 };
      const p16 = (a, v) => { v &= 0xffff; R[a] = v & 0xff; R[a + 1] = v >> 8; }; p16(0x88, K.T1); p16(0x8a, K.T2); p16(0x8c, K.T3); ["P1", "P2", "P3", "P4", "P5", "P6", "P7", "P8", "P9"].forEach((k, i) => p16(0x8e + 2 * i, K[k])); R[0xa1] = K.H1; p16(0xe1, K.H2); R[0xe3] = K.H3; R[0xe4] = K.H4 >> 4; R[0xe5] = (K.H4 & 15) | ((K.H5 & 15) << 4); R[0xe6] = K.H5 >> 4; R[0xe7] = K.H6;
      // datasheet integer compensation (section 4.2.3 / 8.2)
      const tf = (adc) => { const v1 = (((adc >> 3) - (K.T1 << 1)) * K.T2) >> 11; const v2 = (((((adc >> 4) - K.T1) * ((adc >> 4) - K.T1)) >> 12) * K.T3) >> 14; return v1 + v2; };
      const TC = (adc) => ((tf(adc) * 5 + 128) >> 8) / 100;
      const PC = (adc, tfine) => { let v1 = BigInt(tfine) - 128000n, v2 = v1 * v1 * BigInt(K.P6); v2 = v2 + ((v1 * BigInt(K.P5)) << 17n); v2 = v2 + (BigInt(K.P4) << 35n); v1 = ((v1 * v1 * BigInt(K.P3)) >> 8n) + ((v1 * BigInt(K.P2)) << 12n); v1 = (((1n << 47n) + v1) * BigInt(K.P1)) >> 33n; if (v1 === 0n) return 0; let p = 1048576n - BigInt(adc); p = (((p << 31n) - v2) * 3125n) / v1; v1 = (BigInt(K.P9) * (p >> 13n) * (p >> 13n)) >> 25n; v2 = (BigInt(K.P8) * p) >> 19n; p = ((p + v1 + v2) >> 8n) + (BigInt(K.P7) << 4n); return Number(p) / 256; };
      const HC = (adc, tfine) => { let v = tfine - 76800; v = (((((adc << 14) - (K.H4 << 20) - (K.H5 * v)) + 16384) >> 15) * (((((((v * K.H6) >> 10) * (((v * K.H3) >> 11) + 32768)) >> 10) + 2097152) * K.H2 + 8192) >> 14)); v = v - (((((v >> 15) * (v >> 15)) >> 7) * K.H1) >> 4); v = v < 0 ? 0 : v > 419430400 ? 419430400 : v; return (v >> 12) / 1024; };
      const bis = (f, y, lo, hi, dec) => { for (let k = 0; k < 40; k++) { const m = Math.floor((lo + hi) / 2); if (dec ? f(m) > y : f(m) < y) lo = m; else hi = m; if (hi - lo <= 1) break; } return lo; };
      const sample = () => { const mode = R[0xf4] & 3; if (!mode) return; const ot = R[0xf4] >> 5, op = (R[0xf4] >> 2) & 7, oh = hum & 7;
        const T = c.num("T", 22) + nz() * 0.005, Pa = pAlt(c) * 100 + nz() * 1.5, RH = clamp(c.num("rh", 45) + nz() * 0.05, 0, 100);
        const at = bis(TC, T, 0, 1048575), tfine = tf(at), ap = bis((a) => PC(a, tfine), Pa, 0, 1048575, true), ah = bis((a) => HC(a, tfine), RH, 0, 65535);
        const w20 = (a, v) => { R[a] = (v >> 12) & 0xff; R[a + 1] = (v >> 4) & 0xff; R[a + 2] = (v & 15) << 4; };
        w20(0xf7, op ? ap : 0x80000); w20(0xfa, ot ? at : 0x80000); const hv = oh ? ah : 0x8000; R[0xfd] = hv >> 8; R[0xfe] = hv & 0xff; if (mode !== 3) R[0xf4] &= 0xfc; };
      const rd = (p) => { if (p === 0xf3) return 0; if (p === 0xf7 || p === 0xfa || p === 0xfd) sample(); return R[p]; };
      const wr = (p, v) => { if (p === 0xe0 && v === 0xb6) { R[0xf2] = R[0xf4] = R[0xf5] = 0; hum = humPend = 0; return; } if (p === 0xf2) { humPend = v & 7; R[0xf2] = v; } else if (p === 0xf4) { R[0xf4] = v; hum = humPend; } else if (p === 0xf5) R[0xf5] = v; };
      B.i2cRegs(c, S, { addr: B.addrPins(c, 0x76, ["SDO"]), sda: "SDI", scl: "SCK", fam: P.FAM.CMOS33, fmax: 3.4e6, size: 256, rd, wr });
      B.spiDev(c, S, { sck: "SCK", mosi: "SDI", miso: "SDO", cs: "CSB", modes: [0, 3], fmax: 10e6, api: { session: B.regSpi({ isRead: (h) => h & 0x80, addr: (h) => h | 0x80, pairs: true, rd: (a) => rd(a & 0xff), wr: (a, v) => wr(a, v) }) } });
      c.rt.readout = () => [`${pAlt(c).toFixed(2)} hPa · ${c.num("T", 22).toFixed(1)} °C · ${c.num("rh", 45).toFixed(0)} %RH`, R[0xf4] & 3 ? (hum ? "measuring" : "measuring (humidity off: write ctrl_hum before ctrl_meas)") : "sleep (ctrl_meas 0xF4)"]; } });

  /* ================================================================ temperature */
  def({ id: "TMP117", name: "TMP117 ±0.1 °C digital temperature sensor (I2C)", cat: "Sensors", phase: 4, sym: "IC", fid: "V", pins: "V+,GND,SDA,SCL,ADD0,ALERT", props: [{ k: "T", label: "Temperature", unit: "°C", def: "25", env: true, min: -55, max: 150, step: 0.01 }],
    ds: "https://www.ti.com/lit/ds/symlink/tmp117.pdf",
    desc: "16-bit big-endian registers: 0x00 temperature (int16, 7.8125 m°C per LSB), 0x01 configuration (bit 13 data ready, bits 11:10 mode: 00 continuous, 01 shutdown, 11 one-shot; bits 9:7 conversion cycle, bits 6:5 averaging, default 8 averages → 1 s cycle), 0x02 high limit, 0x03 low limit, 0x0F device ID = 0x0117. Address 0x48 + ADD0 (GND 0x48, V+ 0x49, SDA 0x4A, SCL 0x4B). Accuracy ±0.1 °C from −20 to 50 °C. ALERT is open-drain (active low). V+ 1.7–5.5 V.",
    build(c) { const S = c.supply("V+", "GND", { vmin: 1.7, vmax: 6, vop: 5.5, iq: 3.5e-6, vnom: 3.3 }); const nz = noiseOf(c); const W = { 0: 0x8000, 1: 0x0220, 2: 0x6000, 3: 0x8000, 0x0f: 0x0117 }; let tLast = 0, flagH = 0, flagL = 0;
      const cycle = () => { const cv = (W[1] >> 7) & 7, av = (W[1] >> 5) & 3; const base = [0.0155, 0.125, 0.25, 0.5, 1, 4, 8, 16][cv]; const minAv = [0.0155, 0.125, 0.5, 1][av]; return Math.max(base, minAv); };
      const upd = () => { const t = c.sim.t, md = (W[1] >> 10) & 3; if (md === 1) return; if (t - tLast >= cycle()) { tLast = t; const v = i16((c.num("T", 25) + 0.02 + nz() * 0.004) / 0.0078125); W[0] = v & 0xffff; W[1] |= 0x2000; if (v > (W[2] << 16 >> 16)) flagH = 1; if (v < (W[3] << 16 >> 16)) flagL = 1; if (md === 3) W[1] = (W[1] & ~0x0c00) | 0x0400; } };
      const ad = () => { if (!c.has("ADD0")) return 0x48; const n = c.n("ADD0"); const v = c.v("ADD0"); if (c.has("SDA") && n === c.n("SDA")) return 0x4a; if (c.has("SCL") && n === c.n("SCL")) return 0x4b; return v > 1 ? 0x49 : 0x48; };
      B.i2cRegs(c, S, { addr: ad, fam: P.FAM.CMOS, tol5: true, fmax: 400e3, words: true, rd: (p) => { upd(); const v = W[p] != null ? W[p] : 0; if (p === 1) { const r = v | (flagH << 15) | (flagL << 14); W[1] &= ~0x2000; flagH = flagL = 0; return r; } return v; }, wr: (p, v) => { if (p === 1) { W[1] = (v & 0x0ffc) | (W[1] & 0x2000); if (v & 2) { W[1] = 0x0220; } } else if (p === 2 || p === 3) W[p] = v; } });
      const al = c.has("ALERT") ? c.dout("ALERT", "CMOS", S, { od: true }) : null; if (al) { c.logic((x) => { S.read(x); upd(); return al.set(flagH || flagL ? 0 : "z"); }); c.event((t) => (((W[1] >> 10) & 3) === 1 ? Infinity : Math.max(t + 1e-4, tLast + cycle()))); }
      c.rt.readout = () => [`${((W[0] << 16 >> 16) * 0.0078125).toFixed(3)} °C (last conversion)`]; } });

  /* DS18B20 on 1-Wire: ROM, scratchpad, 85 °C at power-up, conversion time by resolution, parasite power */
  const crc8 = (a) => { let crc = 0; for (const b0 of a) { let b = b0; for (let i = 0; i < 8; i++) { const mix = (crc ^ b) & 1; crc >>= 1; if (mix) crc ^= 0x8c; b >>= 1; } } return crc; }; B.crc8 = crc8;
  def({ id: "DS18B20", name: "DS18B20 1-Wire temperature sensor", cat: "Sensors", phase: 4, sym: "IC", fid: "V", pins: "GND,DQ,VDD", props: [{ k: "T", label: "Temperature", unit: "°C", def: "21.5", env: true, min: -55, max: 125, step: 0.0625 }, { k: "serial", label: "Serial number (48-bit, hex)", def: "" }],
    ds: "https://www.analog.com/media/en/technical-documentation/data-sheets/DS18B20.pdf",
    desc: "1-Wire: needs a 4.7 kΩ pull-up from DQ to VDD. ROM: family 0x28, 48-bit serial, CRC-8. Reset, then 0xCC (skip ROM) or 0x55 + 8 ROM bytes (match), then 0x44 to convert (93.75 / 187.5 / 375 / 750 ms at 9 / 10 / 11 / 12 bits; the bus reads 0 until done) and 0xBE to read the 9-byte scratchpad: temperature LSB, MSB (1/16 °C, two's complement), TH, TL, configuration (bits 6:5 resolution), FF, 0C, 10, CRC. 0x4E writes TH, TL, config. Reads 85.0 °C (0x0550) until the first conversion after power-up - a classic first bug. Parasite power (VDD to GND): the pull-up must supply ~1.5 mA during the conversion (strong pull-up), otherwise the result is wrong. VDD 3.0–5.5 V.",
    build(c) { const dq = c.n("DQ"), vdd = c.has("VDD") ? c.n("VDD") : null; const S = { ok: true, vcc: 3.3, read() { const v = vdd != null ? c.v("VDD") - c.v("GND") : 0; this.para = v < 2.5; this.vcc = this.para ? c.v("DQ") - c.v("GND") : v; this.ok = this.vcc > 2.8 || (this.para && c.v("DQ") > 2.8); return this.ok; } };
      if (c.has("DQ")) c.add(new C.Resistor(dq, c.n("GND"), 2e6, { id: c.id + ".leak" }));
      let ser = (c.p.serial || "").replace(/[^0-9a-f]/gi, ""); if (!ser) { let h = 0; for (const ch of c.id) h = (h * 131 + ch.charCodeAt(0)) >>> 0; ser = (h.toString(16) + "a5b6c7d8e9f0").slice(0, 12); }
      const sn = []; for (let k = 0; k < 6; k++) sn.push(parseInt(ser.slice(10 - 2 * k, 12 - 2 * k) || "0", 16) & 0xff); const rom = [0x28, ...sn]; rom.push(crc8(rom));
      const sp = [0x50, 0x05, 0x4b, 0x46, 0x7f, 0xff, 0x0c, 0x10, 0]; const fix = () => { sp[8] = crc8(sp.slice(0, 8)); }; fix();
      let st = "idle", out = [], inBuf = [], cmd = 0, convEnd = -1, selected = false;
      const conv = () => { const res = ((sp[4] >> 5) & 3) + 9, dt = [0.09375, 0.1875, 0.375, 0.75][res - 9]; convEnd = c.sim.t + dt; S.read(); if (S.para) { const pu = B.pullup(c.sim, dq); if (pu.R > 1500) { c.warn("para", `parasite power: the ${fmtSI(pu.R, "Ω")} pull-up cannot supply the conversion current (needs a strong pull-up, e.g. a MOSFET to VDD, or power VDD): the reading is wrong`, "warn"); convEnd = -2; return; } }
        const T = c.num("T", 21.5); const q = Math.round(T * 16) & ~((1 << (12 - res)) - 1); const v = q & 0xffff; sp[0] = v & 0xff; sp[1] = v >> 8; fix(); };
      c.rt.ow = { dq, rom, reset() { S.read(); if (!S.ok) return false; st = "rom"; out = []; inBuf = []; selected = false; return true; },
        write(b) { if (st === "rom") { if (b === 0xcc) { selected = true; st = "fn"; } else if (b === 0x33) { out = rom.slice(); st = "fn"; selected = true; } else if (b === 0x55) { st = "match"; inBuf = []; } else if (b === 0xec) { st = "fn"; selected = false; } return; }
          if (st === "match") { inBuf.push(b); if (inBuf.length === 8) { selected = inBuf.every((x, i) => x === rom[i]); st = "fn"; } return; }
          if (!selected) return;
          if (st === "fn") { cmd = b; if (b === 0x44) { conv(); st = "idle"; } else if (b === 0xbe) { out = convEnd === -2 ? [0xff, 0x07, sp[2], sp[3], sp[4], 0xff, 0x0c, 0x10, 0] : sp.slice(); if (convEnd === -2) out[8] = crc8(out.slice(0, 8)); st = "out"; } else if (b === 0x4e) { st = "wsp"; inBuf = []; } else if (b === 0xb4) { S.read(); out = [S.para ? 0 : 0xff]; st = "out"; } else if (b === 0x48 || b === 0xb8) st = "idle"; return; }
          if (st === "wsp") { inBuf.push(b); if (inBuf.length <= 3) { sp[2 + inBuf.length - 1] = inBuf.length === 3 ? (b & 0x60) | 0x1f : b; fix(); } } },
        read() { if (cmd === 0x44 && c.sim.t < convEnd) return 0x00; if (cmd === 0x44) return 0xff; return out.length ? out.shift() : 0xff; } };
      c.rt.S = S; c.rt.readout = () => [`${c.num("T", 21.5).toFixed(2)} °C`, `ROM ${rom.map((b) => b.toString(16).padStart(2, "0")).join("")}`, sp[0] === 0x50 && sp[1] === 0x05 ? "not converted yet (reads 85 °C)" : ""];
      c.check(() => { if (!c.has("DQ")) return; const pu = B.pullup(c.sim, dq); if (!isFinite(pu.R)) c.warn("pu", "DQ has no pull-up: 1-Wire needs 4.7 kΩ from DQ to VDD", "warn"); }); } });

  FS.CircSens = { motion, magField, crc8 };
})(FS);
if (typeof module !== "undefined") module.exports = FS;
