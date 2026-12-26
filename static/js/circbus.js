/* Copyright (c) 2026 Ryan Liu. All rights reserved. Multiphysics Studio Student - proprietary; see LICENSE.md.
   Copying, redistributing or reselling this file or the app is prohibited without written permission. */
/* circbus.js - Circuit Lab buses (I2C, SPI, UART, 1-Wire, CAN) and the phase-2 bus ICs (I/O expanders, PWM, ADCs,
   DAC, current monitors, load-cell ADCs, counter, RTC, flash).
   Buses are simulated at the transaction level: a microcontroller's I2C/SPI/UART call becomes a list of bytes that the
   addressed device answers through its register model, with the time on the wire added to the program's clock. Before
   each transaction the electrical side is checked from the circuit: is the device powered, are there pull-ups on SDA
   and SCL (and are they strong enough for the clock), does the bus high level reach the device's V_IH, would the bus
   voltage damage a 3.3 V part. A device that fails a check does not answer (NACK) and the warning says why.
   Every transaction is logged with its decode (address, R/W, data, ACK) for the logic analyzer. */
var FS = (typeof FS !== "undefined") ? FS : {};
(function (FS) {
  "use strict";
  const C = FS.Circuit, P = FS.CircParts, def = P.def, fmtSI = P.fmtSI, clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
  const hex = (v, n = 2) => "0x" + (v >>> 0).toString(16).toUpperCase().padStart(n, "0");
  const B = FS.CircBus = { hex };

  /* ---------------------------------------------------------------- nets reachable through pass-through parts */
  /* a part may declare rt.bridges() -> [[nodeA, nodeB], ...] (level shifters, I2C muxes, transceivers when enabled) */
  B.reach = function (sim, n) { const out = new Set([n]), st = [n]; const br = []; if (!sim.__brParts) sim.__brParts = Object.values(sim.parts).filter((r) => r.bridges); for (const r of sim.__brParts) for (const p of r.bridges()) br.push(p);
    if (!br.length) return out;
    while (st.length) { const a = st.pop(); for (const [x, y] of br) { if (x === a && !out.has(y)) { out.add(y); st.push(y); } if (y === a && !out.has(x)) { out.add(x); st.push(x); } } } return out; };
  /* resistance of the pull-ups on a node: resistors from it to a node above 1.5 V (parallel), plus internal pull-ups */
  B.pullup = function (sim, n, extra) { let g = 0, vhi = 0; const rc = sim.__puRes || (sim.__puRes = new Map()); let rs = rc.get(n);   // the resistors on a node do not change after the build (their values can)
    if (!rs) { rs = sim.els.filter((e) => e instanceof C.Resistor && !(e.id || "").endsWith(".nc") && (e.a === n || e.b === n)); rc.set(n, rs); }
    for (const e of rs) { if (e.R > 2e6) continue; const o = e.a === n ? e.b : e.a; const vo = sim.v(o); if (vo > 1.5 && (!sim.drv[o] || true)) { g += 1 / e.R; vhi = Math.max(vhi, vo); } }
    if (!sim.__puParts) sim.__puParts = Object.values(sim.parts || {}).filter((r) => r.pullups); for (const r of sim.__puParts) for (const k of r.pullups()) if (k.n === n) { g += 1 / k.R; vhi = Math.max(vhi, k.V); }   // pull-ups inside parts (level shifters, breakouts)
    if (extra) for (const k of extra) { g += 1 / k.R; vhi = Math.max(vhi, k.V); } return { R: g > 0 ? 1 / g : Infinity, V: vhi }; };
  /* every device runtime with a given bus interface whose pin node is in a set */
  B.find = function (sim, kind, pin, nodes) { const out = []; for (const r of Object.values(sim.parts)) { const k = r[kind]; if (!k) continue; const pn = typeof pin === "function" ? pin(k) : k[pin]; if (pn != null && nodes.has(pn)) out.push(r); } return out; };
  B.log = function (sim, e) { e.t = e.t != null ? e.t : sim.t; sim.busLog.push(e); if (sim.busLog.length > 4000) sim.busLog.splice(0, 1000); return e; };
  /* electrical check of a device on a bus: returns null if fine or a reason string; may kill the device */
  B.devCheck = function (sim, r, vbus, what) { const k = r.ctx, S = r.S; if (r.dead) return `${r.ref} was damaged earlier (${r.dead})`;
    if (S && !S.read()) return `${r.ref} is not powered (VCC ${S.vcc.toFixed(2)} V)`;
    const F = r.fam || P.FAM.CMOS, vcc = S ? S.vcc : 3.3;
    if (F.clamp && vbus > vcc + 0.6 && !r.tol5) { r.dead = `${what} at ${vbus.toFixed(1)} V on a ${vcc.toFixed(1)} V part`; k.warn("dead", `${what} is pulled up to ${vbus.toFixed(1)} V but ${r.ref} runs at ${vcc.toFixed(1)} V: current flows through its ESD diodes and the chip is damaged (use a level shifter or pull up to ${vcc.toFixed(1)} V)`, "danger"); return r.dead; }
    if (r.tol && vbus > r.tol + 0.3) { r.dead = `${what} at ${vbus.toFixed(1)} V`; k.warn("dead", `${what} at ${vbus.toFixed(1)} V exceeds the ${r.tol} V the pin can take`, "danger"); return r.dead; }
    if (vbus < F.vih(vcc)) return `${what} high level ${vbus.toFixed(2)} V is below ${r.ref}'s V_IH ${F.vih(vcc).toFixed(2)} V`;
    return null; };

  /* ---------------------------------------------------------------- I2C */
  /* master call: bus = { sda, scl, freq, master: rt (the MCU), internalPull: [{R,V}] }; returns { ack, data, err } */
  B.i2c = function (sim, bus, addr, wr, rlen, o = {}) {
    const sda = B.reach(sim, bus.sda), scl = B.reach(sim, bus.scl), f = bus.freq || 100e3;
    const nBytes = 1 + (wr ? wr.length : 0) + (rlen ? 1 + rlen : 0), dur = (nBytes * 9 + 3) / f;
    const ent = B.log(sim, { bus: "I2C", sda: bus.sda, scl: bus.scl, f, addr, wr: wr ? Array.from(wr) : [], rd: [], ack: false, dur, who: bus.master ? bus.master.ref : "" });
    const pu = B.pullup(sim, bus.sda, bus.internalPull), pc = B.pullup(sim, bus.scl, bus.internalPull);
    const fail = (why) => { ent.err = why; ent.text = `${hex(addr)} NACK: ${why}`; if (bus.master) bus.master.ctx.warn("i2c" + addr, `I2C ${hex(addr)}: ${why}`, o.quiet ? "info" : "warn"); return { ack: false, data: null, err: why, dur }; };
    if (!isFinite(pu.R) || !isFinite(pc.R)) return fail(`no pull-up resistor on ${!isFinite(pu.R) ? "SDA" : "SCL"}: an I2C bus needs pull-ups (4.7 kΩ to the logic supply) because devices only pull low`);
    const Cb = 30e-12 + 10e-12 * 4, tr = 0.8473 * Math.max(pu.R, pc.R) * Cb, trMax = f > 400e3 ? 120e-9 : f > 100e3 ? 300e-9 : 1000e-9;
    if (tr > trMax) { if (tr > 3 * trMax) return fail(`pull-ups of ${fmtSI(Math.max(pu.R, pc.R), "Ω")} are too weak for ${fmtSI(f, "Hz")}: rise time ≈ ${fmtSI(tr, "s")} (limit ${fmtSI(trMax, "s")}); use 4.7 kΩ (100 kHz) or 2.2 kΩ (400 kHz)`);
      bus.master && bus.master.ctx.warn("i2crise", `I2C rise time ≈ ${fmtSI(tr, "s")} with ${fmtSI(Math.max(pu.R, pc.R), "Ω")} pull-ups is above the ${fmtSI(trMax, "s")} limit for ${fmtSI(f, "Hz")}: works on the bench, fails with more devices or longer wires`, "warn"); }
    const devs = B.find(sim, "i2c", "sda", sda).filter((r) => scl.has(r.i2c.scl));
    const hits = devs.filter((r) => r.i2c.addr() === addr); const vbus = Math.min(pu.V, pc.V);
    if (bus.masterFam && vbus > (bus.masterTol || 99) + 0.3) { bus.master.ctx.warn("i2cov", `the I2C bus is pulled up to ${vbus.toFixed(1)} V but the microcontroller pins are not ${vbus.toFixed(0)} V tolerant: pull up to 3.3 V and use a level shifter for 5 V devices`, "danger"); }
    if (!hits.length) { const near = devs.map((r) => `${r.ref} at ${hex(r.i2c.addr())}`).join(", "); return fail(near ? `no device at this address (on the bus: ${near})` : "no device answers (none on these SDA/SCL nets: check the wiring)"); }
    if (hits.length > 1) return fail(`address conflict: ${hits.map((r) => r.ref).join(" and ")} both answer at ${hex(addr)} (change an address pin or use a TCA9548A)`);
    const r = hits[0]; let vdev = vbus; if (r.i2c.sda !== bus.sda) { const q1 = B.pullup(sim, r.i2c.sda), q2 = B.pullup(sim, r.i2c.scl); if (isFinite(q1.R) && isFinite(q2.R)) vdev = Math.min(q1.V, q2.V); }   // behind a level shifter or isolator: the device sees its own side
    const why = B.devCheck(sim, r, vdev, "the I2C bus"); if (why) return fail(why);
    if (f > (r.i2c.fmax || 400e3) * 1.05) return fail(`${r.ref} supports up to ${fmtSI(r.i2c.fmax || 400e3, "Hz")}, the bus runs at ${fmtSI(f, "Hz")}`);
    try { if (wr && wr.length) r.i2c.write(Array.from(wr), !!rlen); const data = rlen ? r.i2c.read(rlen) : [];
      ent.ack = true; ent.rd = data; ent.dev = r.ref; ent.text = `${hex(addr)} ${wr && wr.length ? "W " + Array.from(wr).map((b) => hex(b)).join(" ") : ""}${rlen ? (wr && wr.length ? " Sr " : "") + "R " + data.map((b) => hex(b)).join(" ") : ""}`; return { ack: true, data, dur }; }
    catch (e) { return fail(e.message); } };
  B.i2cScan = function (sim, bus) { const sda = B.reach(sim, bus.sda), scl = B.reach(sim, bus.scl); const out = []; for (const r of B.find(sim, "i2c", "sda", sda)) if (scl.has(r.i2c.scl)) { const why = B.devCheck(sim, r, B.pullup(sim, bus.sda, bus.internalPull).V, "the I2C bus"); if (!why && isFinite(B.pullup(sim, bus.sda, bus.internalPull).R)) out.push(r.i2c.addr()); } return out.sort((a, b) => a - b); };

  /* register-map I2C device: 8-bit register pointer (or 16-bit with a16), byte registers with auto-increment
     (or 16-bit big-endian words with words: true, each read returning the word at the pointer) */
  B.i2cRegs = function (c, S, o) { const regs = o.regs || new Uint8Array(o.size || 256), D = { ptr: 0, regs };
    const pin = (p) => c.n(p);
    c.rt.S = S; c.rt.fam = o.fam || P.FAM.CMOS33; c.rt.tol5 = !!o.tol5; c.rt.tol = o.tol;
    if (c.has(o.sda || "SDA")) c.din(o.sda || "SDA", c.rt.fam, S, { nc: 1 }); if (c.has(o.scl || "SCL")) c.din(o.scl || "SCL", c.rt.fam, S, { nc: 1 });
    c.rt.i2c = { sda: pin(o.sda || "SDA"), scl: pin(o.scl || "SCL"), fmax: c.g("fi2c", o.fmax || 400e3, "Max I2C clock", "Hz"), addr: typeof o.addr === "function" ? o.addr : () => o.addr,
      write(b, restart) { let i = 0; if (o.raw) return o.raw.write(b, restart); if (o.a16) { D.ptr = (b[0] << 8) | b[1]; i = 2; } else { D.ptr = b[0]; i = 1; } if (o.ptr) o.ptr(D.ptr);
        if (o.words) { for (; i + 1 < b.length; i += 2) { const v = (b[i] << 8) | b[i + 1]; if (o.wr) o.wr(D.ptr, v); else D.w[D.ptr] = v; } return; }
        for (; i < b.length; i++) { const p = o.msbInc ? D.ptr & 0x7f : D.ptr; if (o.wr) o.wr(p, b[i]); else regs[p] = b[i]; D.ptr = o.msbInc ? (D.ptr & 0x80 ? (D.ptr & 0x80) | ((p + 1) & 0x7f) : p) : (o.a16 ? (D.ptr + 1) & 0xffff : (D.ptr + 1) & 0xff); } },
      read(n) { if (o.raw) return o.raw.read(n); if (o.refresh) o.refresh(D.ptr); const out = [];
        if (o.words) { const v = o.rd ? o.rd(D.ptr) : D.w[D.ptr] || 0; for (let k = 0; k < n; k++) out.push(k % 2 ? v & 0xff : (v >> 8) & 0xff); return out; }
        for (let k = 0; k < n; k++) { const p = o.msbInc ? D.ptr & 0x7f : D.ptr; out.push((o.rd ? o.rd(p) : regs[p]) & 0xff); if (!o.msbInc || D.ptr & 0x80) D.ptr = o.msbInc ? (D.ptr & 0x80) | ((p + 1) & 0x7f) : (o.a16 ? (D.ptr + 1) & 0xffff : (D.ptr + 1) & 0xff); if (o.wrap) D.ptr = o.wrap(D.ptr); } return out; } };
    D.w = {}; return D; };
  /* address from address pins (A0, A1, A2 read from the circuit at the time of the transaction) */
  B.addrPins = (c, base, pins) => () => { let a = base; pins.forEach((p, i) => { if (c.has(p) && c.v(p) > 1.2) a |= 1 << i; }); return a; };

  /* ---------------------------------------------------------------- SPI */
  /* master call: bus = { sck, mosi, miso, mode, freq, master }, cs = the node of the chip-select line (a GPIO the program drives);
     bytes out -> bytes in. The device answers if its CS pin is on that net and the net is low. */
  B.spi = function (sim, bus, out, o = {}) { const sck = B.reach(sim, bus.sck), mosi = bus.mosi != null ? B.reach(sim, bus.mosi) : new Set(); const f = bus.freq || 1e6, dur = out.length * 8 / f;
    const devs = B.find(sim, "spi", "sck", sck).filter((r) => mosi.has(r.spi.mosi) || r.spi.mosi == null);
    const sel = devs.filter((r) => { const cs = r.spi.cs; return cs != null && sim.v(cs) < 0.8; });
    const ent = B.log(sim, { bus: "SPI", sck: bus.sck, f, mode: bus.mode | 0, mosi: Array.from(out), miso: [], dur, who: bus.master ? bus.master.ref : "" });
    if (!sel.length) { ent.text = `no chip selected: ${Array.from(out).map((b) => hex(b)).join(" ")}`; ent.miso = out.map(() => 0xff); if (!devs.length) bus.master && bus.master.ctx.warn("spinone", "SPI: no device on these SCK/MOSI nets", "info"); return { data: ent.miso, dur }; }
    if (sel.length > 1) { bus.master && bus.master.ctx.warn("spimulti", `SPI: ${sel.map((r) => r.ref).join(" and ")} are selected at the same time: their MISO outputs fight`, "danger"); }
    const r = sel[0], why = B.devCheck(sim, r, bus.vhi || 3.3, "SPI"); if (why) { ent.text = `${r.ref}: ${why}`; bus.master && bus.master.ctx.warn("spi" + r.ref, `SPI ${r.ref}: ${why}`, "warn"); ent.miso = out.map(() => 0xff); return { data: ent.miso, dur }; }
    if (r.spi.modes && !r.spi.modes.includes(bus.mode | 0)) bus.master && bus.master.ctx.warn("spimode" + r.ref, `${r.ref} needs SPI mode ${r.spi.modes.join(" or ")}, the bus is in mode ${bus.mode | 0}: data is shifted by one bit (garbage)`, "danger");
    if (f > (r.spi.fmax || 10e6) * 1.05) bus.master && bus.master.ctx.warn("spif" + r.ref, `${r.ref} is rated to ${fmtSI(r.spi.fmax, "Hz")}, the clock is ${fmtSI(f, "Hz")}`, "warn");
    const bad = r.spi.modes && !r.spi.modes.includes(bus.mode | 0), inB = bad ? out.map((b) => (b >> 1) | 0) : Array.from(out); let res;
    if (r.spi.session || r.spi.bitSession) { const sp = r.spi; if (!sp._g) { sp._g = sp.session ? sp.session() : sp.bitSession(); const n0 = sp._g.next(); sp._v = n0.done ? 0xff : n0.value; }
      res = []; for (const b of inB) { if (sp.session) { res.push((sp._v == null ? 0xff : sp._v) & 0xff); const n = sp._g.next(b & 0xff); sp._v = n.done ? 0xff : n.value; }
        else { let rb = 0; for (let k = 7; k >= 0; k--) { rb = (rb << 1) | ((sp._v | 0) & 1); const n = sp._g.next((b >> k) & 1); sp._v = n.done ? 0 : n.value; } res.push(rb); } } }
    else res = r.spi.xfer(inB, o);
    if (bad) res = res.map((b) => ((b << 1) & 0xff) | 1);
    ent.miso = res; ent.dev = r.ref; ent.text = `${r.ref}: → ${out.map((b) => hex(b)).join(" ")} ← ${res.map((b) => hex(b)).join(" ")}`; return { data: res, dur }; };
  /* a SPI device sees CS rising (end of a frame): parts that need it set spi.end */
  B.spiDev = (c, S, o) => { c.rt.S = S; c.rt.fam = o.fam || P.FAM.CMOS33; c.rt.tol5 = !!o.tol5; ["SCK", "SDI", "SDO", "CS"].forEach(() => 0);
    const pin = (p) => (p && c.has(p) ? c.n(p) : null); const csn = o.cs || "CS";
    if (c.has(csn)) { const d = c.din(csn, c.rt.fam, S, { nc: 1 }); let last = 1; c.logic((x) => { const v = d.read(x); if (v && !last) { const sp = c.rt.spi; if (sp._g) { try { sp._g.return(); } catch (e) { void e; } sp._g = null; } if (sp.end) sp.end(); } last = v; return false; }); }
    c.rt.spi = Object.assign({ sck: pin(o.sck || "SCK"), mosi: pin(o.mosi || "SDI"), miso: pin(o.miso || "SDO"), cs: pin(csn), modes: o.modes || [0, 3], fmax: c.g("fspi", o.fmax || 10e6, "Max SPI clock", "Hz") }, o.api); return c.rt.spi; };
  /* streaming SPI devices. A device's spi.session is a generator started when CS falls and closed when CS rises:
     each `yield v` puts v on MISO for the next byte and returns the MOSI byte clocked in with it, so code that sends one
     byte per SPI.transfer() call and code that sends a whole buffer behave the same, as on the real chip.
     B.cmdSpi builds one from a command handler: onCmd(byte, io) may io.out(bytes…) (reply bytes), io.stream(fn) (reply
     produced byte by byte until CS rises), io.need(n, cb) (collect the next n MOSI bytes), io.absorb(fn) (every further
     MOSI byte), io.end = fn (run at CS rising). */
  B.cmdSpi = (onCmd, idle = 0xff, init) => function* () { const io = { q: [], src: null, take: null, sink: null, end: null, out(...b) { this.q.push(...b); }, stream(f) { this.src = f; }, need(n, cb) { this.take = { n, got: [], cb }; }, absorb(f) { this.sink = f; } };
    if (init) init(io);
    try { for (;;) { let v = idle; if (io.q.length) v = io.q.shift(); else if (io.src) v = io.src(); const b = yield v & 0xff;
        if (io.take) { io.take.got.push(b); if (io.take.got.length >= io.take.n) { const t = io.take; io.take = null; t.cb(t.got); } continue; }
        if (io.sink) { io.sink(b); continue; } if (io.q.length || io.src) continue; onCmd(b, io); } }
    finally { if (io.end) io.end(); } };
  /* the common register protocol: first byte = address with a read flag, then data with auto-increment */
  B.regSpi = (o) => B.cmdSpi((h, io) => { const rd = o.isRead(h); let a = o.addr(h); const inc = () => { const q = a; a = o.inc ? o.inc(a, h) : a + 1; return q; };
    if (rd) { for (let k = 0; k < (o.dummy || 0); k++) io.out(0); io.stream(() => o.rd(inc()) & 0xff); } else if (o.pairs) io.need(1, ([v]) => o.wr(a, v)); else io.absorb((v) => o.wr(inc(), v)); }, o.idle == null ? 0 : o.idle);

  /* ---------------------------------------------------------------- UART */
  /* a transmitter sends bytes on its TX node; every receiver (rt.uart.rx) on a reachable net gets them after the frame time */
  B.uartSend = function (sim, from, txNode, bytes, baud, o = {}) { const nodes = B.reach(sim, txNode); const T = 10 / baud;
    const rx = B.find(sim, "uart", "rx", nodes).filter((r) => r !== from).map((r) => ({ r, u: r.uart }));
    for (const r of Object.values(sim.parts)) if (r.uartList) for (const u of r.uartList) if (u.rx != null && nodes.has(u.rx) && !(r === from && u.tx === txNode)) rx.push({ r, u });   // parts with several receivers (transceivers, bridges)
    const t0 = o.at != null ? o.at - T : Math.max(sim.t, from && from.uartBusy || 0);   // o.at: a relay (transceiver) passes a byte on at the time it arrived
    if (from && o.at == null) from.uartBusy = t0 + bytes.length * T;
    B.log(sim, { bus: "UART", tx: txNode, baud, data: Array.from(bytes), t: t0, dur: bytes.length * T, who: from ? from.ref : "", text: `${from ? from.ref : ""} → ${rx.map((q) => q.r.ref).join(", ") || "(no receiver)"}: ${JSON.stringify(String.fromCharCode(...bytes))}` });
    for (const { r, u } of rx) { if (u.inv !== !!o.inv) { /* RS-232 levels into a TTL receiver or the reverse */ } const ok = Math.abs((u.baud ? u.baud() : baud) - baud) / baud < 0.03;
      const why = r.S && !r.S.read() ? "not powered" : null; if (why) continue;
      bytes.forEach((b, i) => u.recv(ok ? b : (b * 7 + 0x55) & 0xff, t0 + (i + 1) * T, baud, o)); if (!ok && from) from.ctx.warn("baud" + r.ref, `baud rate mismatch: ${from.ref} sends ${baud} baud, ${r.ref} listens at ${u.baud ? u.baud() : "?"} baud: received bytes are garbage`, "danger"); }
    return bytes.length * T; };

  /* ---------------------------------------------------------------- 1-Wire */
  B.ow = function (sim, node) { const nodes = B.reach(sim, node); const devs = B.find(sim, "ow", "dq", nodes); const pu = B.pullup(sim, node);
    return { devs: devs.filter((r) => !r.S || r.S.read()), pull: pu }; };

  /* ---------------------------------------------------------------- CAN */
  /* a controller sends a frame on its TX node; through a transceiver (rt.can: { txd, rxd, canh, canl }) it reaches every
     transceiver on the same CANH net and every controller on their RXD nets. Termination is checked. */
  B.canSend = function (sim, from, txNode, fr) { const txTr = B.find(sim, "cantr", "txd", B.reach(sim, txNode));
    if (!txTr.length) { from.ctx.warn("cantr", "CAN: TX goes to no transceiver (an SN65HVD230 or MCP2551 is needed between the controller and the CANH/CANL bus)", "warn"); return false; }
    const tr = txTr[0]; if (tr.S && !tr.S.read()) { from.ctx.warn("cantrp", `CAN: transceiver ${tr.ref} not powered`, "warn"); return false; }
    const bus = B.reach(sim, tr.cantr.canh), busL = B.reach(sim, tr.cantr.canl);
    let g = 0; for (const e of sim.els) if (e instanceof C.Resistor && ((bus.has(e.a) && busL.has(e.b)) || (bus.has(e.b) && busL.has(e.a)))) g += 1 / e.R; const Rt = g ? 1 / g : Infinity;
    const trs = B.find(sim, "cantr", "canh", bus).filter((r) => busL.has(r.cantr.canl));
    if (!isFinite(Rt) || Rt > 200) { from.ctx.warn("canterm", `CAN bus has ${isFinite(Rt) ? fmtSI(Rt, "Ω") : "no"} termination between CANH and CANL: put 120 Ω at each end (60 Ω total). Without it the recessive level never settles: no frame gets an ACK`, "danger"); if (!isFinite(Rt) || Rt > 1000) return false; }
    else if (Rt < 40) from.ctx.warn("canterm2", `CAN termination ${fmtSI(Rt, "Ω")} is too low (more than two 120 Ω resistors?)`, "warn");
    const rxs = []; for (const t of trs) { if (t.S && !t.S.read()) continue; for (const r of B.find(sim, "canrx", "rx", B.reach(sim, t.cantr.rxd))) if (r !== from) rxs.push(r); }
    const bad = rxs.filter((r) => r.canBitrate && Math.abs(r.canBitrate() - fr.bitrate) / fr.bitrate > 0.02);
    for (const r of bad) from.ctx.warn("canbr" + r.ref, `CAN bit rate mismatch: ${from.ref} sends at ${fmtSI(fr.bitrate, "bit/s")}, ${r.ref} is set to ${fmtSI(r.canBitrate(), "bit/s")}: error frames, nobody receives`, "danger");
    const ok = rxs.filter((r) => !bad.includes(r)); const bits = 47 + 8 * (fr.data || []).length + (fr.ext ? 20 : 0), dur = bits * 1.2 / fr.bitrate;
    B.log(sim, { bus: "CAN", tx: txNode, data: fr.data, id: fr.id, ext: !!fr.ext, dur, who: from.ref, text: `${from.ref} id ${hex(fr.id, fr.ext ? 8 : 3)} [${(fr.data || []).length}] ${(fr.data || []).map((b) => hex(b)).join(" ")} → ${ok.map((r) => r.ref).join(", ") || "no ACK"}` });
    for (const r of ok) r.canrx.recv(Object.assign({}, fr), sim.t + dur); return ok.length > 0; };

  /* ================================================================ Phase 2 devices */
  const supply33 = (c, o = {}) => c.supply(o.vcc || "VCC", o.gnd || "GND", { vmin: o.vmin || 2.3, vmax: o.vmax || 6, vop: o.vop || 5.5, iq: o.iq || 1e-3, vnom: 3.3 });
  /* --- PCA9685 16-channel 12-bit PWM (servo driver) */
  def({ id: "PCA9685", name: "PCA9685 16-channel PWM / servo driver", cat: "Bus ICs", phase: 2, sym: "IC", fid: "V", pins: "VCC,GND,SDA,SCL,OE,A0,A1,A2,A3,A4,A5,V+," + Array.from({ length: 16 }, (_, i) => "PWM" + i).join(","),
    desc: "I2C address 0x40 + A5…A0. Internal 25 MHz oscillator: f_PWM = 25 MHz / (4096 (PRE_SCALE + 1)) (PRE_SCALE 0xFE: 121 for 50 Hz servos; writable only while MODE1 SLEEP = 1). Each channel has 12-bit ON and OFF counts (LEDn_ON_L 0x06 + 4n). MODE1 starts with SLEEP set (0x11): clear it and wait 500 µs. AI (auto-increment) bit 5. Outputs totem-pole 25 mA (MODE2 OUTDRV) or open-drain; OE low enables. Breakout boards add 220 Ω series resistors and a V+ servo rail.",
    build(c) { const S = supply33(c, { vmin: 2.3, vmax: 6, iq: 6e-3 }); const regs = new Uint8Array(256); regs[0] = 0x11; regs[1] = 0x04; regs[0xfe] = 0x1e; for (let i = 0; i < 16; i++) regs[0x09 + 4 * i] = 0x10;   // full OFF at reset
      const D = B.i2cRegs(c, S, { addr: B.addrPins(c, 0x40, ["A0", "A1", "A2", "A3", "A4", "A5"]), regs, fam: Object.assign({}, P.FAM.CMOS, { tol: 5.5, clamp: false }), tol: 5.5, fmax: 1e6,
        wr: (p, v) => { if (p === 0xfe && !(regs[0] & 0x10)) return; if (p === 0) { if ((regs[0] & 0x10) && !(v & 0x10)) wake = c.sim.t + 500e-6; if (v & 0x80) { v &= 0x7f; } }
          if (p >= 0xfa && p <= 0xfd) { for (let i = 0; i < 16; i++) regs[0x06 + 4 * i + (p - 0xfa)] = v; } regs[p] = v; }, wrap: (q) => q, ptr: () => 0 });
      void D; let wake = 0; const oe = c.has("OE") ? c.din("OE", "CMOS", S, { pull: -1 }) : null;
      const outs = Array.from({ length: 16 }, (_, i) => c.dout("PWM" + i, "CMOS", S, { ron: 25 + 220, imax: 0.025 }));
      // I2C auto-increment: the AI bit (MODE1 bit 5) - without it the pointer stays
      const base = c.rt.i2c.write; c.rt.i2c.write = (b, rs) => { if (!(regs[0] & 0x20)) { D.ptr = b[0]; for (let i = 1; i < b.length; i++) { const p = D.ptr; if (p === 0xfe && !(regs[0] & 0x10)) continue; regs[p] = b[i]; } return; } base(b, rs); };
      const period = () => 4096 * (regs[0xfe] + 1) / 25e6;
      const chan = (i) => { const on = ((regs[0x07 + 4 * i] & 0x0f) << 8) | regs[0x06 + 4 * i], off = ((regs[0x09 + 4 * i] & 0x0f) << 8) | regs[0x08 + 4 * i], fullOn = regs[0x07 + 4 * i] & 0x10, fullOff = regs[0x09 + 4 * i] & 0x10; return { on, off, fullOn, fullOff }; };
      const level = (i, t) => { const k = chan(i); if (k.fullOff) return 0; if (k.fullOn) return 1; const T = period(), n = t / T * 4096 + 1e-6, ph = n - Math.floor(n / 4096) * 4096; return k.on <= k.off ? (ph >= k.on && ph < k.off ? 1 : 0) : (ph >= k.on || ph < k.off ? 1 : 0); };
      const awake = (t) => !(regs[0] & 0x10) && t >= wake;
      c.logic((x, t) => { S.read(x); const en = !oe || !oe.read(x), inv = regs[1] & 0x10, od = !(regs[1] & 0x04); let ch = false;
        for (let i = 0; i < 16; i++) { let v = awake(t) ? level(i, t) : 0; if (inv) v ^= 1; ch = outs[i].set(!en ? "z" : od && v ? "z" : v) || ch; } return ch; });
      c.event((t) => { if (!awake(t)) return wake > t ? wake : Infinity; const T = period(), n = t / T * 4096; let best = Infinity; for (let i = 0; i < 16; i++) { const k = chan(i); if (k.fullOn || k.fullOff) continue; for (const cnt of [k.on, k.off]) { const j = Math.floor((n + 1e-6 - cnt) / 4096) + 1, te = (j * 4096 + cnt) / 4096 * T; best = Math.min(best, te); } } return best; });   // next count edge strictly after now, in absolute counts
      c.rt.readout = () => [`${(1 / period()).toFixed(1)} Hz · ${regs[0] & 0x10 ? "SLEEP" : "running"}`, Array.from({ length: 16 }, (_, i) => chan(i)).map((k, i) => (k.fullOff ? "" : `${i}:${((((k.off - k.on) + 4096) % 4096) / 4096 * period() * 1e6).toFixed(0)}µs`)).filter(Boolean).slice(0, 6).join(" ")]; } });
  /* --- MCP23017 16-bit I/O expander (IOCON.BANK = 0 register map) */
  def({ id: "MCP23017", name: "MCP23017 16-bit I/O expander", cat: "Bus ICs", phase: 2, sym: "IC", fid: "V", pins: "GPB0,GPB1,GPB2,GPB3,GPB4,GPB5,GPB6,GPB7,VDD,VSS,NC,SCK,SDA,NC2,A0,A1,A2,RESET,INTB,INTA,GPA0,GPA1,GPA2,GPA3,GPA4,GPA5,GPA6,GPA7",
    desc: "Address 0x20 + A2 A1 A0 (the pins must be tied: they are not pulled internally). Registers (BANK 0): IODIRA/B 0x00/0x01 (1 = input, reset 0xFF), IPOLA/B, GPINTENA/B 0x04/05, DEFVAL, INTCON, IOCON 0x0A, GPPUA/B 0x0C/0x0D (100 kΩ pull-ups), INTFA/B 0x0E/0F, INTCAPA/B, GPIOA/B 0x12/0x13, OLATA/B 0x14/0x15. Outputs 25 mA. VDD 1.8–5.5 V. RESET active low (tie high).",
    build(c) { const S = c.supply("VDD", "VSS", { vmin: 1.8, vmax: 6, vop: 5.5, iq: 1e-3, vnom: 3.3 }); const regs = new Uint8Array(0x16); regs[0] = regs[1] = 0xff; let intcap = [0, 0], intf = [0, 0], prev = [0, 0];
      const pins = ["A", "B"].map((p) => Array.from({ length: 8 }, (_, i) => "GP" + p + i)); const ins = pins.map((pp) => pp.map((p) => c.din(p, "CMOS", S, { nc: 0 }))), outs = pins.map((pp) => pp.map((p) => c.dout(p, "CMOS", S, { imax: 0.025 }))), pulls = pins.map((pp) => pp.map((p) => c.add(new C.Switch(c.n(p), S.vn, { Ron: c.g("Rpu", 1e5, "Internal pull-up", "Ω"), Roff: 1e12 }))));
      const rst = c.has("RESET") ? c.din("RESET", "CMOS", S) : null; const ints = [c.dout("INTA", "CMOS", S), c.dout("INTB", "CMOS", S)];
      const port = (k) => { let v = 0; for (let i = 0; i < 8; i++) if (ins[k][i].st) v |= 1 << i; return v; };
      B.i2cRegs(c, S, { addr: B.addrPins(c, 0x20, ["A0", "A1", "A2"]), regs, fam: P.FAM.CMOS, tol5: true, fmax: 1.7e6, scl: "SCK",
        rd: (p) => { if (p === 0x12 || p === 0x13) { const k = p - 0x12; intf[k] = 0; return (port(k) ^ regs[0x02 + k]) & 0xff; } if (p === 0x0e || p === 0x0f) return intf[p - 0x0e]; if (p === 0x10 || p === 0x11) { const k = p - 0x10; intf[k] = 0; return intcap[k]; } return regs[p] || 0; },
        wr: (p, v) => { if (p === 0x12 || p === 0x13) regs[p + 2] = v; else if (p < 0x16) regs[p] = v; c.sim.dirty = true; }, wrap: (q) => (q >= 0x16 ? 0 : q) });
      c.logic((x) => { S.read(x); if (rst && !rst.read(x)) { regs.fill(0); regs[0] = regs[1] = 0xff; } let ch = false;
        for (let k = 0; k < 2; k++) { for (let i = 0; i < 8; i++) { const isIn = (regs[k] >> i) & 1; ch = outs[k][i].set(isIn ? "z" : (regs[0x14 + k] >> i) & 1) || ch; ch = pulls[k][i].set(!!(isIn && (regs[0x0c + k] >> i) & 1) && S.ok) || ch; ins[k][i].read(x); }
          const now = port(k), en = regs[0x04 + k], cmp = regs[0x08 + k], dv = regs[0x06 + k]; const trig = en & (cmp ? (now ^ dv) & cmp | (now ^ prev[k]) & ~cmp : now ^ prev[k]) & 0xff; if (trig) { intf[k] |= trig; intcap[k] = now; } prev[k] = now;
          const odr = regs[0x0a] & 0x04, pol = regs[0x0a] & 0x02, act = intf[k] !== 0; ch = ints[k].set(odr ? (act ? 0 : "z") : act ? (pol ? 1 : 0) : pol ? 0 : 1) || ch; } return ch; });
      c.rt.readout = () => [`A dir ${regs[0].toString(2).padStart(8, "0")} out ${regs[0x14].toString(2).padStart(8, "0")} in ${port(0).toString(2).padStart(8, "0")}`, `B dir ${regs[1].toString(2).padStart(8, "0")} out ${regs[0x15].toString(2).padStart(8, "0")} in ${port(1).toString(2).padStart(8, "0")}`]; } });
  /* --- TCA9548A 8-channel I2C mux */
  def({ id: "TCA9548A", name: "TCA9548A 1-to-8 I2C multiplexer", cat: "Bus ICs", phase: 2, sym: "IC", fid: "V", pins: "A0,A1,RESET,SD0,SC0,SD1,SC1,SD2,SC2,SD3,SC3,GND,SD4,SC4,SD5,SC5,SD6,SC6,SD7,SC7,A2,SCL,SDA,VCC",
    desc: "Address 0x70 + A2 A1 A0. One control byte: bit n connects downstream channel n (SDn/SCn) to the upstream SDA/SCL (several bits = several channels at once). Used to talk to several sensors with the same fixed address. Every downstream channel needs its own pull-ups; channels may be pulled up to a different voltage (it is also a level translator). Pass-gate: 5 V tolerant.",
    build(c) { const S = c.supply("VCC", "GND", { vmin: 1.65, vmax: 6, vop: 5.5, iq: 20e-6, vnom: 3.3 }); let ctl = 0; const rst = c.has("RESET") ? c.din("RESET", "CMOS", S) : null;
      B.i2cRegs(c, S, { addr: B.addrPins(c, 0x70, ["A0", "A1", "A2"]), fam: Object.assign({}, P.FAM.CMOS, { clamp: false, tol: 5.5 }), tol: 5.5, raw: { write: (b) => { ctl = b[b.length - 1] & 0xff; }, read: (n) => Array(n).fill(ctl) } });
      c.logic((x) => { S.read(x); if (rst && !rst.read(x)) ctl = 0; return false; });
      c.rt.bridges = () => { const out = []; if (!S.read()) return out; for (let i = 0; i < 8; i++) if ((ctl >> i) & 1) out.push([c.n("SDA"), c.n("SD" + i)], [c.n("SCL"), c.n("SC" + i)]); return out; };
      c.rt.readout = () => [`channels ${ctl.toString(2).padStart(8, "0")}`]; } });
  /* --- ADS1115 16-bit delta-sigma ADC with PGA */
  def({ id: "ADS1115", name: "ADS1115 16-bit ADC (4 ch, PGA)", cat: "Bus ICs", phase: 2, sym: "IC", fid: "V", pins: "ADDR,ALERT,GND,AIN0,AIN1,AIN2,AIN3,VDD,SDA,SCL",
    desc: "Address 0x48 (ADDR to GND), 0x49 VDD, 0x4A SDA, 0x4B SCL. Pointer register: 0 conversion, 1 config (reset 0x8583: single-shot, AIN0−AIN1, ±2.048 V), 2/3 thresholds. Config bits: OS (start), MUX[14:12], PGA[11:9] (±6.144, 4.096, 2.048, 1.024, 0.512, 0.256 V), MODE, DR[7:5] (8–860 SPS). Result = 32768 × V/FS, 16-bit two's complement. Conversion takes 1/DR. Inputs must stay within GND − 0.3 V and VDD + 0.3 V even when the FS range is larger. Words are big-endian.",
    build(c) { const S = c.supply("VDD", "GND", { vmin: 2, vmax: 5.5, vop: 5.5, iq: 150e-6, vnom: 3.3 }); let cfg = 0x8583, conv = 0, lo = 0x8000, hi = 0x7fff, busyUntil = 0, pend = false;
      const addr = () => { const a = c.sim.v(c.n("ADDR")), vd = S.vcc; if (!c.has("ADDR")) return 0x48; const n = c.n("ADDR"); if (n === c.n("SDA")) return 0x4a; if (n === c.n("SCL")) return 0x4b; return a > vd / 2 ? 0x49 : 0x48; };
      const FS_ = [6.144, 4.096, 2.048, 1.024, 0.512, 0.256, 0.256, 0.256], DR = [8, 16, 32, 64, 128, 250, 475, 860];
      const MUX = [["AIN0", "AIN1"], ["AIN0", "AIN3"], ["AIN1", "AIN3"], ["AIN2", "AIN3"], ["AIN0", null], ["AIN1", null], ["AIN2", null], ["AIN3", null]];
      ["AIN0", "AIN1", "AIN2", "AIN3"].forEach((p) => c.add(new C.Resistor(c.n(p), S.gn, c.g("Rin", 10e6, "Analog input resistance", "Ω"))));
      const measure = () => { const [p, n] = MUX[(cfg >> 12) & 7], fs = FS_[(cfg >> 9) & 7]; const v = c.v(p) - (n ? c.v(n) : c.v("GND")); conv = clamp(Math.round(v / fs * 32768), -32768, 32767) & 0xffff; };
      const al = c.dout("ALERT", "CMOS", S, { od: true });
      B.i2cRegs(c, S, { addr, words: true, fam: P.FAM.CMOS, fmax: 3.4e6, rd: (p) => (p & 3) === 0 ? (c.sim.t >= busyUntil && pend ? (measure(), pend = false, conv) : conv) : (p & 3) === 1 ? (cfg & 0x7fff) | (c.sim.t >= busyUntil ? 0x8000 : 0) : (p & 3) === 2 ? lo : hi,
        wr: (p, v) => { if ((p & 3) === 1) { cfg = v; if (v & 0x8000 || !(v & 0x100)) { busyUntil = c.sim.t + 1 / DR[(v >> 5) & 7]; pend = true; } } else if ((p & 3) === 2) lo = v; else if ((p & 3) === 3) hi = v; } });
      c.logic(() => { if (!(cfg & 0x100) && c.sim.t >= busyUntil) { measure(); busyUntil = c.sim.t + 1 / DR[(cfg >> 5) & 7]; } return al.set(S.ok ? "z" : "z"); });
      c.event((t) => (busyUntil > t ? busyUntil : Infinity));
      c.check(() => { for (const p of ["AIN0", "AIN1", "AIN2", "AIN3"]) { const v = c.v(p) - c.v("GND"); if (c.has(p) && (v > c.v("VDD") - c.v("GND") + 0.3 || v < -0.3)) c.warn("rng" + p, `${p} at ${v.toFixed(2)} V is outside GND − 0.3 V … VDD + 0.3 V: the input clamps conduct`, "danger"); } });
      c.rt.readout = () => [`last ${((conv << 16) >> 16)} = ${(((conv << 16) >> 16) / 32768 * FS_[(cfg >> 9) & 7]).toFixed(5)} V`]; } });
  /* --- MCP3008 10-bit SPI ADC */
  def({ id: "MCP3008", name: "MCP3008 10-bit ADC (8 ch, SPI)", cat: "Bus ICs", phase: 2, sym: "IC", fid: "V", pins: "CH0,CH1,CH2,CH3,CH4,CH5,CH6,CH7,DGND,CS,DIN,DOUT,CLK,AGND,VREF,VDD",
    desc: "SPI mode 0 or 3. The usual 3-byte frame: send 0x01 (start), then (SGL/DIFF << 7 | channel << 4), then 0x00; the reply's last 10 bits are the result: N = 1024 V_IN / V_REF. Clock 1.35 MHz at 2.7 V, 3.6 MHz at 5 V. VDD 2.7–5.5 V. The input has a 20 pF sample capacitor: a source impedance above ~1 kΩ needs a slower clock.",
    build(c) { const S = c.supply("VDD", "DGND", { vmin: 2.7, vmax: 7, vop: 5.5, iq: 0.5e-3, vnom: 3.3 }); c.add(new C.Resistor(c.n("AGND"), c.n("DGND"), 0.01)); for (let i = 0; i < 8; i++) c.add(new C.Resistor(c.n("CH" + i), S.gn, c.g("Rin", 1e9, "Analog input resistance", "Ω")));
      let last = 0; B.spiDev(c, S, { cs: "CS", sck: "CLK", mosi: "DIN", miso: "DOUT", fam: P.FAM.CMOS, tol5: false, fmax: 3.6e6, api: { *bitSession() { // bit by bit: start bit, SGL/DIFF, D2 D1 D0, sample, null bit, B9 … B0
          for (;;) { let b; do { b = yield 0; } while (!b); const sgl = yield 0, d2 = yield 0, d1 = yield 0, d0 = yield 0; const ch = (d2 << 2) | (d1 << 1) | d0; const vref = c.v("VREF") - c.v("AGND");
            const v = sgl ? c.v("CH" + ch) - c.v("AGND") : c.v("CH" + (ch & 6 | (ch & 1))) - c.v("CH" + (ch & 6 | (1 - (ch & 1)))); last = clamp(Math.floor(1024 * v / Math.max(vref, 0.25)), 0, 1023);
            yield 0; for (let k = 9; k >= 0; k--) yield (last >> k) & 1; for (;;) yield 0; } } } });
      c.rt.readout = () => [`last result ${last}`]; } });
  /* --- ADS1256 24-bit ADC */
  def({ id: "ADS1256", name: "ADS1256 24-bit ADC (8 ch, PGA, SPI)", cat: "Bus ICs", phase: 2, sym: "IC", fid: "D", pins: "AVDD,AGND,VREFN,VREFP,AINCOM,AIN0,AIN1,AIN2,AIN3,AIN4,AIN5,AIN6,AIN7,SYNC,CLKIN,CS,DRDY,DOUT,DIN,SCLK,DVDD,DGND",
    desc: "SPI mode 1, ≤ f_CLKIN/4 (1.92 MHz with 7.68 MHz). Commands: WAKEUP 0x00, RDATA 0x01, RDATAC 0x03, SDATAC 0x0F, RREG 0x1r + count−1, WREG 0x5r + count−1, SELFCAL 0xF0, SYNC 0xFC, RESET 0xFE. Registers: STATUS 0 (ID 3 in bits 7:4), MUX 1 (PSEL << 4 | NSEL, 8 = AINCOM), ADCON 2 (PGA 1–64), DRATE 3 (0xF0 = 30 kSPS … 0x03 = 2.5 SPS). Result = 2^23 × V_IN · PGA / (2 V_REF), 24-bit two's complement, MSB first. DRDY goes low when data is ready. AVDD 5 V, DVDD 1.8–3.6 V.",
    build(c) { const S = c.supply("AVDD", "AGND", { vmin: 4.75, vmax: 5.5, vop: 5.25, iq: 38e-3, vnom: 5 }), SD = c.supply("DVDD", "DGND", { vmin: 1.8, vmax: 3.6, vop: 3.6, iq: 1e-3, vnom: 3.3 });
      const regs = [0x30, 0x01, 0x20, 0xf0, 0, 0, 0, 0, 0, 0, 0]; let data = 0, nextRdy = 0, rdy = false, cont = false; const RATES = { 0xf0: 30000, 0xe0: 15000, 0xd0: 7500, 0xc0: 3750, 0xb0: 2000, 0xa1: 1000, 0x92: 500, 0x82: 100, 0x72: 60, 0x63: 50, 0x53: 30, 0x43: 25, 0x33: 15, 0x23: 10, 0x13: 5, 0x03: 2.5 };
      const conv = () => { const ps = regs[1] >> 4, ns = regs[1] & 15, pin = (k) => (k >= 8 ? "AINCOM" : "AIN" + k), pga = 1 << (regs[2] & 7), vref = c.v("VREFP") - c.v("VREFN"); const v = c.v(pin(ps)) - c.v(pin(ns));
        data = clamp(Math.round(v * pga / (2 * Math.max(vref, 0.5)) * 8388608), -8388608, 8388607) & 0xffffff; };
      const drdy = c.dout("DRDY", "CMOS", SD); c.rt.readout = () => { const pin = (k) => (k >= 8 ? "AINCOM" : "AIN" + k), a = pin(regs[1] >> 4), b = pin(regs[1] & 15); return [`${a} − ${b} = ${(c.v(a) - c.v(b)).toFixed(5)} V`, `last result ${data << 8 >> 8}`]; };
      B.spiDev(c, SD, { cs: "CS", sck: "SCLK", mosi: "DIN", miso: "DOUT", modes: [1], fmax: 1.92e6, api: { session: B.cmdSpi((b, io) => { if (b === 0x01) { conv(); rdy = false; io.out((data >> 16) & 0xff, (data >> 8) & 0xff, data & 0xff); }
          else if (b === 0x03) cont = true; else if (b === 0x0f) cont = false; else if ((b & 0xf0) === 0x10) { const r = b & 15; io.need(1, ([n]) => { for (let k = 0; k <= (n & 15); k++) io.out(regs[r + k] || 0); }); }
          else if ((b & 0xf0) === 0x50) { const r = b & 15; io.need(1, ([n]) => io.need((n & 15) + 1, (d) => d.forEach((v, k) => { if (r + k > 0) regs[r + k] = v; }))); } else if (b === 0xfe) { regs.splice(0, 4, 0x30, 0x01, 0x20, 0xf0); cont = false; } }, 0,
          (io) => { if (cont) { conv(); rdy = false; io.out((data >> 16) & 0xff, (data >> 8) & 0xff, data & 0xff); } }) } });
      c.logic((x, t) => { SD.read(x); if (t >= nextRdy) { nextRdy = t + 1 / (RATES[regs[3]] || 30000); rdy = true; } return drdy.set(rdy ? 0 : 1); }); c.event((t) => (nextRdy > t ? nextRdy : t + 1e-3)); } });
  /* --- MCP4725 12-bit DAC */
  def({ id: "MCP4725", name: "MCP4725 12-bit DAC (I2C)", cat: "Bus ICs", phase: 2, sym: "IC", fid: "V", pins: "VOUT,VSS,VDD,SDA,SCL,A0",
    desc: "Address 0x60 + A0 (Adafruit/SparkFun boards: 0x62 or 0x60). V_OUT = VDD × D / 4096 (rail-to-rail, 25 mA short-circuit limited, settling 6 µs). Fast write: 2 bytes (PD1 PD0 D11–D8, D7–D0). Write DAC register: 0x40, D11–D4, D3–D0 << 4; 0x60 also stores it in EEPROM (powers up with that value, 50 ms write). Read returns 5 bytes: status, DAC, EEPROM.",
    build(c) { const S = c.supply("VDD", "VSS", { vmin: 2.7, vmax: 6, vop: 5.5, iq: 0.4e-3, vnom: 3.3 }); let d = 0, ee = c.num("ee", 0) | 0, pd = 0, eeBusy = 0; d = ee; const o = c.add(new C.Drive(c.n("VOUT"), S.gn, { Ron: 1, V: 0 })), Rop = c.g("Ro", 1, "Output resistance", "Ω"), tEe = c.g("tEe", 0.05, "EEPROM write time", "s");
      B.i2cRegs(c, S, { addr: B.addrPins(c, 0x60, ["A0"]), fam: P.FAM.CMOS, tol5: true, fmax: 3.4e6, raw: { write: (b) => { if (!b.length) return; const t = b[0] >> 5;
            if ((b[0] & 0xc0) === 0x00) { pd = (b[0] >> 4) & 3; d = ((b[0] & 15) << 8) | (b[1] || 0); } else if (t === 2 || t === 3) { pd = (b[0] >> 1) & 3; d = ((b[1] || 0) << 4) | ((b[2] || 0) >> 4); if (t === 3) { ee = d; eeBusy = c.sim.t + tEe; } } },
          read: (n) => [((c.sim.t >= eeBusy) << 7) | (pd << 1), d >> 4, (d & 15) << 4, (pd << 5) | (ee >> 8), ee & 0xff].slice(0, n) } });
      c.accept(() => { S.read(); o.V = pd ? 0 : S.vcc * d / 4096; o.Ron = pd === 1 ? 1000 : pd ? 1e5 : Rop; });
      c.rt.readout = () => [`D = ${d} → ${(S.vcc * d / 4096).toFixed(4)} V`]; } });
  /* --- INA219 / INA226 / INA228 current-power monitors (the breakouts include a shunt between VIN+ and VIN-) */
  function inaDev(id, name, o0) { const o = o0;
    def({ id, name, cat: "Bus ICs", phase: 2, sym: "IC", fid: o.fid || "V", pins: "VIN+,VIN-,VS,GND,SDA,SCL,A0,A1,ALERT", props: [{ k: "Rsh", label: "Shunt on the board", unit: "Ω", def: o.rsh }], desc: o.desc,
      build(c) { const o = c.gm(o0, { vshMax: ["Shunt voltage range (±)", "V"], vbusMax: ["Max bus voltage", "V"] }); const S = c.supply("VS", "GND", { vmin: o.vmin, vmax: 6, vop: 5.5, iq: 1e-3, vnom: 3.3 }); const sh = c.add(new C.Resistor(c.n("VIN+"), c.n("VIN-"), c.num("Rsh", +o.rsh), { P: 2, id: c.id + ".shunt" }));
        const st = { cfg: o.cfg0, cal: 0, alert: 0, lim: 0 }; const meas = () => ({ vsh: c.v("VIN+") - c.v("VIN-"), vbus: c.v("VIN-") - c.v("GND") });
        B.i2cRegs(c, S, Object.assign({ addr: B.addrPins(c, 0x40, ["A0", "A1"]), fam: Object.assign({}, P.FAM.CMOS, { clamp: false, tol: 6 }), tol: 6, fmax: 2.56e6 }, o.map(st, meas, c)));
        c.check(() => { const m = meas(); if (Math.abs(m.vsh) > o.vshMax) c.warn("rng", `shunt voltage ${(m.vsh * 1000).toFixed(1)} mV beyond ±${o.vshMax * 1000} mV: the reading saturates (use a smaller shunt)`, "warn"); if (m.vbus > o.vbusMax) c.warn("ovb", `bus voltage ${m.vbus.toFixed(1)} V above ${o.vbusMax} V`, "danger"); });
        c.rt.readout = () => { const m = meas(); return [`I = ${fmtSI(m.vsh / sh.R, "A")} · V_bus = ${m.vbus.toFixed(3)} V`]; }; } });
  }
  inaDev("INA219", "INA219 current / power monitor (breakout)", { rsh: "0.1", vmin: 3, vshMax: 0.32, vbusMax: 26, cfg0: 0x399f,
    desc: "Address 0x40 + A1 A0. 12-bit ADC. Registers (16-bit, MSB first): 0 config (reset 0x399F: 32 V range, ±320 mV PGA /8, 12-bit, continuous), 1 shunt voltage (10 µV/LSB, signed), 2 bus voltage (bits 15:3 × 4 mV; bit 1 CNVR, bit 0 OVF), 3 power, 4 current, 5 calibration. Current and power read 0 until the calibration register is written: Cal = trunc(0.04096/(Current_LSB · R_shunt)); Current = Shunt × Cal / 4096; Power LSB = 20 × Current_LSB. Breakout shunt 0.1 Ω: ±3.2 A.",
    map: (st, meas) => ({ words: true, rd: (p) => { const m = meas(); const sh = clamp(Math.round(m.vsh / 10e-6), -32000, 32000), bus = clamp(Math.round(m.vbus / 4e-3), 0, 8191); const cur = st.cal ? Math.trunc(sh * st.cal / 4096) : 0, pw = st.cal ? Math.trunc(Math.abs(cur) * bus / 5000) : 0;
      return [st.cfg, sh & 0xffff, (bus << 3) | 2, pw & 0xffff, cur & 0xffff, st.cal][p] != null ? [st.cfg, sh & 0xffff, (bus << 3) | 2, pw & 0xffff, cur & 0xffff, st.cal][p] : 0; }, wr: (p, v) => { if (p === 0) st.cfg = v & 0x8000 ? 0x399f : v; if (p === 5) st.cal = v & 0xfffe; } }) });
  inaDev("INA226", "INA226 current / power monitor (16-bit)", { rsh: "0.1", vmin: 2.7, vshMax: 0.08192, vbusMax: 36, cfg0: 0x4127,
    desc: "16-bit, shunt LSB 2.5 µV (±81.92 mV), bus LSB 1.25 mV (0–36 V). Registers: 0 config (0x4127), 1 shunt, 2 bus, 3 power (25 × Current_LSB), 4 current, 5 calibration (CAL = 0.00512/(Current_LSB · R)), 6 mask/enable, 7 alert limit, 0xFE manufacturer ID 0x5449 ('TI'), 0xFF die ID 0x2260.",
    map: (st, meas) => ({ words: true, rd: (p) => { const m = meas(), sh = clamp(Math.round(m.vsh / 2.5e-6), -32768, 32767), bus = clamp(Math.round(m.vbus / 1.25e-3), 0, 32767); const cur = st.cal ? Math.trunc(sh * st.cal / 2048) : 0, pw = st.cal ? Math.trunc(Math.abs(cur) * bus / 20000) : 0;
      return p === 0 ? st.cfg : p === 1 ? sh & 0xffff : p === 2 ? bus : p === 3 ? pw & 0xffff : p === 4 ? cur & 0xffff : p === 5 ? st.cal : p === 6 ? st.alert | 0x08 : p === 7 ? st.lim : p === 0xfe ? 0x5449 : p === 0xff ? 0x2260 : 0; },
      wr: (p, v) => { if (p === 0) st.cfg = v & 0x8000 ? 0x4127 : v; if (p === 5) st.cal = v & 0x7fff; if (p === 6) st.alert = v; if (p === 7) st.lim = v; } }) });
  inaDev("INA228", "INA228 85 V 20-bit current / power / energy monitor", { rsh: "0.015", vmin: 2.7, vshMax: 0.16384, vbusMax: 85, cfg0: 0, fid: "D",
    desc: "20-bit delta-sigma. Shunt LSB 312.5 nV (ADCRANGE 0, ±163.84 mV) or 78.125 nV; VBUS LSB 195.3125 µV (0–85 V); DIETEMP 7.8125 m°C. 24-bit registers (left-aligned, value << 4): 0x04 VSHUNT, 0x05 VBUS, 0x07 CURRENT, 0x08 POWER (40 bits? 24-bit, 3.2 × Current_LSB), 0x09 ENERGY (40-bit), 0x02 SHUNT_CAL = 13107.2e6 · Current_LSB · R_shunt, 0x3E MANUFACTURER_ID 0x5449, 0x3F DEVICE_ID 0x2281.",
    map: (st, meas, cc) => { let E = 0, tl = 0; const regBytes = { 0x00: 2, 0x01: 2, 0x02: 2, 0x03: 2, 0x04: 3, 0x05: 3, 0x06: 2, 0x07: 3, 0x08: 3, 0x09: 5, 0x0a: 5, 0x0b: 2, 0x3e: 2, 0x3f: 2 };
      const val = (p) => { const m = meas(), lsb = st.cfg & 0x10 ? 78.125e-9 : 312.5e-9, sh = clamp(Math.round(m.vsh / lsb), -524288, 524287), vb = clamp(Math.round(m.vbus / 195.3125e-6), 0, 524287), cl = st.cal ? st.cal / (13107.2e6 * 1) : 0;
        const cur = st.cal ? Math.trunc(sh * st.cal / 4096 / 4) : 0; void cl;
        if (c_t() > tl) { E += Math.abs(cur * vb) * (c_t() - tl); tl = c_t(); }
        return { 0: st.cfg, 1: 0xfb68, 2: st.cal, 3: 0, 4: (sh & 0xfffff) << 4, 5: vb << 4, 6: Math.round(25 / 7.8125e-3) << 4 & 0xffff, 7: (cur & 0xfffff) << 4, 8: Math.min(0xffffff, Math.abs(Math.trunc(cur * vb / 10000))), 9: Math.floor(E) & 0xffffffff, 0x0b: 0x0001, 0x3e: 0x5449, 0x3f: 0x2281 }[p] || 0; };
      const c_t = () => cc.sim.t; let ptr = 0;
      return { raw: { write: (b) => { ptr = b[0]; if (b.length >= 3) { const v = (b[1] << 8) | b[2]; if (ptr === 0) st.cfg = v; if (ptr === 2) st.cal = v & 0x7fff; } }, read: (n) => { const v = val(ptr), nb = regBytes[ptr] || 2, out = []; for (let k = 0; k < n; k++) out.push(k < nb ? Math.floor(v / Math.pow(256, nb - 1 - k)) & 0xff : 0); return out; } }, ptr: () => 0 }; } });
  /* --- HX711 load-cell ADC: bit-banged over PD_SCK / DOUT (works with digitalWrite / Pin.value toggling) */
  def({ id: "HX711", name: "HX711 24-bit load-cell ADC", cat: "Bus ICs", phase: 2, sym: "IC", fid: "V", pins: "VCC,GND,E+,E-,A+,A-,B+,B-,DT,SCK",
    desc: "Module pins: E+/E− excitation (≈ 4.3 V from its regulator with VCC 5 V; ratiometric), A+/A− channel A (gain 128: ±20 mV full scale, or 64), B+/B− channel B (gain 32). DT (DOUT) goes low when a conversion is ready (10 SPS, or 80 SPS with RATE high). Then 24 clock pulses on SCK shift out the result MSB first (two's complement), and 1–3 more pulses pick the next channel/gain: 25 = A/128, 26 = B/32, 27 = A/64. Each SCK high must be < 50 µs; SCK held high > 60 µs powers the chip down.",
    build(c) { const S = c.supply("VCC", "GND", { vmin: 2.6, vmax: 5.5, vop: 5.5, iq: 1.5e-3, vnom: 5 }); const Vex = c.g("Vex", 4.3, "Bridge excitation voltage", "V"), Iex = c.g("Iex", 0.03, "Max excitation current", "A"); const ex = c.add(new C.VSource(c.n("E+"), c.n("E-"), () => (S.vcc > 2.6 ? Math.min(Vex, S.vcc - 0.1) : 0), { R: 2, Ilim: Iex }));
      c.add(new C.Resistor(c.n("E-"), S.gn, 0.1)); void ex; const sck = c.din("SCK", "CMOS", S, { nc: 0 }), dt = c.dout("DT", "CMOS", S);
      let pulses = 0, gainSel = 1, word = 0, ready = false, nextConv = 0.1, last = 0, hiSince = -1, down = false, bit = 1, val = 0;
      const sample = () => { const exv = c.v("E+") - c.v("E-"), g = gainSel === 2 ? 32 : gainSel === 3 ? 64 : 128; const v = gainSel === 2 ? c.v("B+") - c.v("B-") : c.v("A+") - c.v("A-");
        val = clamp(Math.round(v * g / (0.5 * Math.max(exv, 1)) * 8388608), -8388608, 8388607); word = val & 0xffffff; };
      c.logic((x, t) => { S.read(x); const k = sck.read(x); let ch = false;
        if (k && !last) { hiSince = t; if (ready) { pulses++; if (pulses <= 24) bit = (word >> (24 - pulses)) & 1; else { bit = 1; } } }
        if (!k && last) { hiSince = -1; if (pulses >= 25) { gainSel = pulses - 24; ready = false; pulses = 0; nextConv = t + 1 / 10; } }
        if (k && hiSince >= 0 && t - hiSince > 60e-6) { down = true; ready = false; pulses = 0; }
        if (!k && down) { down = false; gainSel = 1; nextConv = t + 0.4; }
        last = k; if (!ready && !down && t >= nextConv && !pulses) { sample(); ready = true; bit = 0; }
        ch = dt.set(!S.ok ? "z" : ready ? (pulses === 0 ? 0 : bit) : 1) || ch; return ch; });
      c.event((t) => { const e = []; if (!ready && nextConv > t) e.push(nextConv); if (hiSince >= 0) e.push(hiSince + 60.5e-6); return e.length ? Math.min(...e) : Infinity; });
      c.rt.readout = () => [`last ${val} (gain ${gainSel === 2 ? 32 : gainSel === 3 ? 64 : 128})`, ready ? "data ready (DT low)" : "converting"]; } });
  /* --- NAU7802 24-bit I2C load-cell ADC */
  def({ id: "NAU7802", name: "NAU7802 24-bit load-cell ADC (I2C)", cat: "Bus ICs", phase: 2, sym: "IC", fid: "D", pins: "REFP,VIN1N,VIN1P,VIN2N,VIN2P,VBG,REFN,AVDD,DVDD,SDIO,SCLK,DRDY,AVSS,DVSS",
    desc: "Fixed address 0x2A. Start-up: write PU_CTRL (0x00) RR = 1 then 0, PUD = 1 (bit 1), wait for PUR (bit 3), PUA = 1 (bit 2); CTRL1 0x01: gain (bits 2:0, 1–128) and VLDO (bits 5:3, 2.4–4.5 V on AVDD); CTRL2 0x02: conversion rate (10–320 SPS) and CALS; result ADCO_B2..B0 at 0x12–0x14 (24-bit two's complement, full scale ±0.5 V_REF / gain), CR (bit 5 of PU_CTRL) = data ready. REVISION_ID 0x1F reads 0x0F.",
    build(c) { const S = c.supply("DVDD", "DVSS", { vmin: 2.7, vmax: 5.5, vop: 5.5, iq: 1e-3, vnom: 3.3 }); const regs = new Uint8Array(0x20); regs[0x1f] = 0x0f; let next = 0, ready = false, pur = 0;
      const vldo = () => [4.5, 4.2, 3.9, 3.6, 3.3, 3.0, 2.7, 2.4][(regs[1] >> 3) & 7]; const ldo = c.add(new C.VSource(c.n("AVDD"), c.n("AVSS"), () => (regs[0] & 0x84) ? vldo() : 0, { R: 1, Ilim: 0.01 })); void ldo;
      const drdy = c.dout("DRDY", "CMOS", S); const sample = () => { const g = 1 << (regs[1] & 7), vref = (regs[0] & 0x80) ? vldo() : Math.max(0.1, c.v("REFP") - c.v("REFN")); const v = c.v("VIN1P") - c.v("VIN1N"); const raw = clamp(Math.round(v * g / (0.5 * vref) * 8388608), -8388608, 8388607) & 0xffffff; regs[0x12] = raw >> 16; regs[0x13] = (raw >> 8) & 0xff; regs[0x14] = raw & 0xff; ready = true; };
      B.i2cRegs(c, S, { addr: 0x2a, regs, sda: "SDIO", scl: "SCLK", fam: P.FAM.CMOS, fmax: 400e3, rd: (p) => (p === 0 ? (regs[0] & ~0x28) | (c.sim.t >= pur && (regs[0] & 2) ? 0x08 : 0) | (ready ? 0x20 : 0) : p === 0x14 ? (ready = false, regs[0x14]) : regs[p]),
        wr: (p, v) => { if (p === 0) { if (v & 1) regs.fill(0, 0, 0x1f); if ((v & 2) && !(regs[0] & 2)) pur = c.sim.t + 200e-6; } if (p === 2 && (v & 4)) v &= ~4; regs[p] = v; } });
      c.rt.readout = () => [`V_IN = ${((c.v("VIN1P") - c.v("VIN1N")) * 1000).toFixed(3)} mV`, (regs[0] & 0x16) === 0x16 ? `last result ${((regs[0x12] << 16) | (regs[0x13] << 8) | regs[0x14]) << 8 >> 8}` : "not started (PU_CTRL 0x00)"];
      const rate = () => [10, 20, 40, 80, 80, 80, 80, 320][(regs[2] >> 4) & 7];
      c.logic((x, t) => { S.read(x); if ((regs[0] & 0x16) === 0x16 && t >= next) { sample(); next = t + 1 / rate(); } return drdy.set(ready ? 1 : 0); }); c.event((t) => (next > t ? next : t + 0.01)); } });
  /* --- LS7366R 32-bit quadrature counter */
  def({ id: "LS7366R", name: "LS7366R 32-bit quadrature counter (SPI)", cat: "Bus ICs", phase: 2, sym: "IC", fid: "V", pins: "fCKO,fCKi,VSS,SS,SCK,MISO,MOSI,DFLAG,LFLAG,INDEX,B,A,CNT_EN,VDD",
    desc: "Counts quadrature A/B edges in hardware (×1, ×2 or ×4 by MDR0 bits 1:0) up to 40 MHz, so the microcontroller does not miss counts. SPI mode 0, IR byte = operation (bits 7:6: 00 CLR, 01 RD, 10 WR, 11 LOAD) | register (bits 5:3: 001 MDR0, 010 MDR1, 011 DTR, 100 CNTR, 101 OTR, 110 STR). E.g. 0x88 write MDR0 (0x03 = ×4), 0x90 write MDR1 (0x00 = 4-byte), 0x20 clear CNTR, 0x60 read CNTR (then 4 bytes), 0xE8 load CNTR into OTR. VDD 3–5.5 V.",
    build(c) { const S = c.supply("VDD", "VSS", { vmin: 3, vmax: 6, vop: 5.5, iq: 1e-3, vnom: 5 }); let mdr0 = 0, mdr1 = 0, dtr = 0, cntr = 0, otr = 0, str = 0, enc = null, base = 0, A = 0, Bq = 0;
      const a = c.din("A", "CMOS", S, { nc: 0 }), b = c.din("B", "CMOS", S, { nc: 0 });
      c.rt.link = (rts) => { for (const r of Object.values(rts)) if (r.count && r.ctx && [r.ctx.n("A")].includes(c.n("A"))) { enc = r; base = r.count(); } };
      const mult = () => [0, 1, 2, 4][mdr0 & 3] || 0, nB = () => 4 - (mdr1 & 3);
      const count = () => { if (enc && mult()) { const q = enc.count(); return cntr + Math.trunc((q - base) * mult() / 4); } return cntr; };
      c.logic((x) => { S.read(x); if (enc) return false; const na = a.read(x), nb = b.read(x); if (na !== A || nb !== Bq) { const st = (A << 1) | Bq, ns = (na << 1) | nb, tbl = [0, -1, 1, 0, 1, 0, 0, -1, -1, 0, 0, 1, 0, 1, -1, 0]; const d = tbl[(st << 2) | ns]; if (mult() === 4) cntr += d; else if (mult() && na && !A) cntr += nb ? -1 : 1; A = na; Bq = nb; } return false; });
      B.spiDev(c, S, { cs: "SS", sck: "SCK", mosi: "MOSI", miso: "MISO", fam: P.FAM.CMOS, tol5: true, fmax: 4e6, api: { session: B.cmdSpi((ir, io) => { const op = ir >> 6, rg = (ir >> 3) & 7, n = nB();
          const snap = () => { const v = count(); if (enc) { cntr = v; base = enc.count(); } return v; };
          if (op === 0) { if (rg === 4) { cntr = 0; if (enc) base = enc.count(); } if (rg === 6) str = 0; if (rg === 1) mdr0 = 0; if (rg === 2) mdr1 = 0; }
          else if (op === 1) { const v = rg === 1 ? mdr0 : rg === 2 ? mdr1 : rg === 4 ? (otr = snap()) : rg === 5 ? otr : rg === 6 ? str : dtr; const bytes = rg <= 2 || rg === 6 ? 1 : n; for (let k = 0; k < bytes; k++) io.out((v >>> (8 * (bytes - 1 - k))) & 0xff); }
          else if (op === 2) { io.need(rg <= 2 ? 1 : n, (d) => { let v = 0; for (const x of d) v = (v << 8) | x; if (rg === 1) mdr0 = d[0]; else if (rg === 2) mdr1 = d[0]; else if (rg === 3) dtr = v; }); }
          else if (op === 3) { if (rg === 4) { cntr = dtr; if (enc) base = enc.count(); } if (rg === 5) otr = snap(); } }, 0) } });
      c.rt.readout = () => [`CNTR ${count()} (×${mult()})`]; } });
  /* --- DS3231 RTC */
  def({ id: "DS3231", name: "DS3231 precision RTC (I2C)", cat: "Bus ICs", phase: 2, sym: "IC", fid: "V", pins: "32KHZ,VCC,INT/SQW,RST,GND,VBAT,SDA,SCL", props: [{ k: "start", label: "Time at simulation start", def: "2026-12-24 09:00:00" }],
    desc: "Fixed address 0x68. BCD registers: 0 seconds, 1 minutes, 2 hours (bit 6 = 12 h mode), 3 day (1–7), 4 date, 5 month (bit 7 century), 6 year; alarms 7–0xD; 0xE control (INTCN, RS, EOSC), 0xF status (OSF set at first power-up: clear it after setting the time), 0x11–0x12 temperature (°C, 0.25 °C steps, two's complement). Keeps time from VBAT when VCC is off. ±2 ppm.",
    build(c) { const S = c.supply("VCC", "GND", { vmin: 2.3, vmax: 6, vop: 5.5, iq: 0.2e-3, vnom: 3.3 }); const p0 = Date.parse((c.p.start || "2026-12-24 09:00:00").replace(" ", "T") + "Z") || 0; let off = 0, ctl = 0x1c, stat = 0x88, a1 = [0, 0, 0, 0], tset = 0;
      const now = () => new Date(p0 + (c.sim.t + off) * 1000), bcd = (v) => ((v / 10) | 0) << 4 | v % 10, unb = (b) => (b >> 4) * 10 + (b & 15);
      const sqw = c.dout("INT/SQW", "CMOS", S, { od: true });
      B.i2cRegs(c, S, { addr: 0x68, fam: P.FAM.CMOS, tol5: true, fmax: 400e3, size: 0x13, rd: (p) => { const d = now(); switch (p) { case 0: return bcd(d.getUTCSeconds()); case 1: return bcd(d.getUTCMinutes()); case 2: return bcd(d.getUTCHours()); case 3: return d.getUTCDay() + 1; case 4: return bcd(d.getUTCDate()); case 5: return bcd(d.getUTCMonth() + 1); case 6: return bcd(d.getUTCFullYear() % 100);
          case 0x0e: return ctl; case 0x0f: return stat; case 0x11: return Math.floor(c.sim.TA) & 0xff; case 0x12: return (Math.round((c.sim.TA % 1) * 4) & 3) << 6; default: return p >= 7 && p <= 10 ? a1[p - 7] : 0; } },
        wr: (p, v) => { const d = now(); const set = (fn) => { const nd = new Date(d.getTime()); fn(nd); off += (nd.getTime() - d.getTime()) / 1000; tset = c.sim.t; };
          if (p === 0) set((n) => n.setUTCSeconds(unb(v & 0x7f))); else if (p === 1) set((n) => n.setUTCMinutes(unb(v & 0x7f))); else if (p === 2) set((n) => n.setUTCHours(unb(v & 0x3f))); else if (p === 4) set((n) => n.setUTCDate(unb(v & 0x3f))); else if (p === 5) set((n) => n.setUTCMonth(unb(v & 0x1f) - 1)); else if (p === 6) set((n) => n.setUTCFullYear(2000 + unb(v)));
          else if (p === 0x0e) ctl = v; else if (p === 0x0f) stat = (stat & v) | (v & 0x08); else if (p >= 7 && p <= 10) a1[p - 7] = v; } });
      c.logic((x, t) => { S.read(x); const e = (ctl & 0x04) === 0, ph = (t % 1) < 0.5; return sqw.set(e ? (ph ? "z" : 0) : "z"); }); c.event((t) => ((ctl & 4) ? Infinity : Math.floor(t * 2 + 1) / 2));
      c.rt.readout = () => [now().toISOString().replace("T", " ").slice(0, 19)]; void tset; } });
  /* --- W25Q128 16 MB SPI flash */
  def({ id: "W25Q128", name: "W25Q128JV 128 Mbit SPI flash", cat: "Bus ICs", phase: 2, sym: "IC", fid: "V", pins: "CS,DO,WP,GND,DI,CLK,HOLD,VCC",
    desc: "SPI mode 0/3, 133 MHz. 0x9F JEDEC ID → EF 40 18. 0x06 write enable (WEL) before every program or erase. 0x03 read (24-bit address), 0x0B fast read (+1 dummy), 0x02 page program (≤ 256 bytes, wraps within the page, 0.7 ms), 0x20 sector erase 4 kB (45 ms), 0xD8 block erase 64 kB (150 ms), 0xC7 chip erase (40 s), 0x05 status register 1 (bit 0 BUSY, bit 1 WEL). Programming can only change 1s into 0s: erase first. Erased bytes read 0xFF. VCC 2.7–3.6 V.",
    build(c) { const S = c.supply("VCC", "GND", { vmin: 2.7, vmax: 4, vop: 3.6, iq: 10e-6, vnom: 3.3 }); const tPP = c.g("tPP", 0.7e-3, "Page program time", "s"), tSE = c.g("tSE", 0.045, "4 kB sector erase time", "s"), tBE = c.g("tBE", 0.15, "64 kB block erase time", "s"), tCE = c.g("tCE", 40, "Chip erase time", "s"); const mem = new Map(); let wel = false, busy = 0; const rd = (a) => (mem.has(a >>> 12) ? mem.get(a >>> 12)[a & 4095] : 0xff);
      const page = (a) => { const k = a >>> 12; if (!mem.has(k)) mem.set(k, new Uint8Array(4096).fill(0xff)); return mem.get(k); };
      B.spiDev(c, S, { cs: "CS", sck: "CLK", mosi: "DI", miso: "DO", fmax: 133e6, api: { session: B.cmdSpi((op, io) => { const t = c.sim.t;
          if (t < busy && op !== 0x05) { c.warn("busy", "command sent while the flash is busy (poll status register BUSY first): ignored", "warn"); io.absorb(() => 0); return; }
          if (op === 0x9f) io.out(0xef, 0x40, 0x18); else if (op === 0x05) io.stream(() => (c.sim.t < busy ? 1 : 0) | (wel ? 2 : 0)); else if (op === 0x06) wel = true; else if (op === 0x04) wel = false;
          else if (op === 0x03 || op === 0x0b) io.need(op === 0x0b ? 4 : 3, (d) => { let A = ((d[0] << 16) | (d[1] << 8) | d[2]) & 0xffffff; io.stream(() => rd(A++ & 0xffffff)); });
          else if (op === 0x02) io.need(3, (d) => { const A = ((d[0] << 16) | (d[1] << 8) | d[2]) & 0xffffff; if (!wel) { c.warn("wel", "page program without write enable (0x06): ignored", "warn"); io.absorb(() => 0); return; } let i = 0; io.absorb((v) => { const a = (A & ~0xff) | ((A + i++) & 0xff); page(a)[a & 4095] &= v; }); io.end = () => { wel = false; busy = c.sim.t + tPP; }; });
          else if (op === 0x20 || op === 0xd8) io.need(3, (d) => { const A = ((d[0] << 16) | (d[1] << 8) | d[2]) & 0xffffff; if (!wel) { c.warn("wel", "erase without write enable (0x06): ignored", "warn"); return; } if (op === 0x20) mem.delete(A >>> 12); else for (let k = 0; k < 16; k++) mem.delete(((A >>> 16) << 4) + k); wel = false; busy = c.sim.t + (op === 0x20 ? tSE : tBE); });
          else if (op === 0xc7 || op === 0x60) { if (!wel) { c.warn("wel", "erase without write enable (0x06): ignored", "warn"); return; } mem.clear(); wel = false; busy = t + tCE; }
          else if (op === 0x4b) { io.out(0, 0, 0, 0); let i = 0; io.stream(() => [0xd2, 0x63, 0x1a, 0x54, 0x7b, 0x2f, 0x11, 0x08][i++ & 7]); } }, 0xff) } });
      c.rt.readout = () => [`${mem.size} sectors written · ${c.sim.t < busy ? "BUSY" : "ready"}`]; } });
})(FS);
if (typeof module !== "undefined") module.exports = FS;
