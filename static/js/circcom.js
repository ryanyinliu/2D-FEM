/* Copyright (c) 2026 Ryan Liu. All rights reserved. Multiphysics Studio Student - proprietary; see LICENSE.md.
   Copying, redistributing or reselling this file or the app is prohibited without written permission. */
/* circcom.js - Circuit Lab phase 6 (communication) and the remaining parts of phases 3 and 5:
   CAN (SN65HVD230 transceiver, MCP2515 controller chip and the common MCP2515 + TJA1050 module), RS-485 (MAX3485),
   RS-232 (MAX3232), USB-UART (CP2102N with a terminal), Ethernet (W5500 with a simulated network: echo and HTTP
   servers), the ISO1540 isolated I2C buffer, the BQ76920 3–5 cell battery monitor and the TMC5160 stepper driver with
   its SPI motion controller.
   Buses are modelled at the frame level (see circbus.js): the electrical checks (power, termination, bit rate, levels,
   charge-pump capacitors) decide whether a frame gets through; the register maps follow the datasheets so code written
   for the chip works here. */
var FS = (typeof FS !== "undefined") ? FS : {};
(function (FS) {
  "use strict";
  const C = FS.Circuit, P = FS.CircParts, B = FS.CircBus, def = P.def, fmtSI = P.fmtSI, clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
  const hex = B.hex;
  // a capacitor between two pins of a part? (charge pumps, bootstrap)
  const capBetween = (c, p1, p2, min) => { if (!c.has(p1) || !c.has(p2)) return 0; const a = c.n(p1), b = c.n(p2); let F = 0; for (const e of c.sim.els) if (e instanceof C.Capacitor && ((e.a === a && e.b === b) || (e.a === b && e.b === a))) F += e.C; return F >= (min || 0) ? F : 0; };
  const resBetween = (sim, A, Bn) => { let g = 0; for (const e of sim.els) if (e instanceof C.Resistor && ((A.has(e.a) && Bn.has(e.b)) || (A.has(e.b) && Bn.has(e.a)))) g += 1 / e.R; return g ? 1 / g : Infinity; };

  /* ================================================================ CAN */
  /* recessive bias of a transceiver: CANH and CANL to ~VCC/2 through the receiver input resistance */
  function canBias(c, h, l, S) { const mid = c.sim.node(c.id + ".vmid"); c.add(new C.VSource(mid, S.gn, () => (S.ok ? S.vcc / 2 : 0), { R: 1 })); c.add(new C.Resistor(h, mid, 25e3)); c.add(new C.Resistor(l, mid, 25e3)); }
  def({ id: "SN65HVD230", name: "SN65HVD230 3.3 V CAN transceiver", cat: "Interface", phase: 6, sym: "IC", fid: "V", pins: "D,GND,VCC,R,Vref,CANL,CANH,Rs", ds: "https://www.ti.com/lit/ds/symlink/sn65hvd230.pdf",
    desc: "Turns the controller's TX/RX logic (D in, R out, 3.3 V) into the differential CAN bus: dominant (0) = CANH 2.3 V / CANL 1.0 V or more apart, recessive (1) = both at VCC/2. Up to 1 Mbit/s. Rs to GND = high speed; Rs above 0.75 VCC = listen-only (standby: the transceiver does not drive the bus). The bus needs 120 Ω between CANH and CANL at both ends (60 Ω seen). VCC 3.0–3.6 V. A microcontroller's CAN peripheral (ESP32 TWAI, STM32 FDCAN) or an MCP2515 connects to D and R.",
    build(c) { const S = c.supply("VCC", "GND", { vmin: 3.0, vmax: 4, vop: 3.6, iq: 10e-3, vnom: 3.3 }); const h = c.n("CANH"), l = c.n("CANL"); canBias(c, h, l, S);
      if (c.has("D")) c.din("D", P.FAM.CMOS33, S, { pull: 1, pullR: 100e3 }); const r = c.has("R") ? c.dout("R", "CMOS", S, {}) : null;
      c.rt.S = S; c.rt.cantr = { get txd() { return c.has("D") ? c.n("D") : -1; }, get rxd() { return c.has("R") ? c.n("R") : -1; }, canh: h, canl: l, standby: () => c.has("Rs") && c.v("Rs") > 0.75 * S.vcc };
      if (r) c.logic((x) => { S.read(x); return r.set(S.ok ? 1 : 0); });
      c.rt.readout = () => [S.ok ? (c.rt.cantr.standby() ? "listen-only (Rs high)" : "active") : "no power"]; } });

  /* MCP2515: register model, bit timing from CNF1–3, filters and masks, two receive and three transmit buffers */
  function mcp2515(c, S, txNode, rxNode, fosc) {
    const R = new Uint8Array(128); let rxq = [];
    const reset = () => { R.fill(0); R[0x0f] = 0x87; R[0x0e] = 0x80; R[0x2d] = 0; rxq = []; }; reset();
    const mode = () => R[0x0e] >> 5;   // OPMOD
    const bitrate = () => { const brp = R[0x2a] & 0x3f, ps = R[0x29] & 7, p1 = (R[0x29] >> 3) & 7, p2 = R[0x29] & 0x80 ? R[0x28] & 7 : Math.max(p1, 1); const tq = 1 + (ps + 1) + (p1 + 1) + (p2 + 1); return fosc() / (2 * (brp + 1) * tq); };
    const sidOf = (base) => { const sidh = R[base], sidl = R[base + 1]; const ext = !!(sidl & 0x08); let id = (sidh << 3) | (sidl >> 5); if (ext) id = (id << 18) | ((sidl & 3) << 16) | (R[base + 2] << 8) | R[base + 3]; return { id, ext }; };
    const putId = (base, id, ext) => { if (ext) { const sid = id >>> 18; R[base] = sid >> 3; R[base + 1] = ((sid & 7) << 5) | 0x08 | ((id >> 16) & 3); R[base + 2] = (id >> 8) & 0xff; R[base + 3] = id & 0xff; } else { R[base] = id >> 3; R[base + 1] = (id & 7) << 5; R[base + 2] = 0; R[base + 3] = 0; } };
    const match = (fBase, mBase, id, ext) => { const f = sidOf(fBase), m = sidOf(mBase); const mm = m.ext ? m.id : (m.id << (ext ? 18 : 0)); const fm = f.ext ? f.id : (f.id << (ext ? 18 : 0)); const ii = ext ? id : id; void mm; void fm;
      const mask = ext ? ((R[mBase] << 21) | ((R[mBase + 1] >> 5) << 18) | ((R[mBase + 1] & 3) << 16) | (R[mBase + 2] << 8) | R[mBase + 3]) >>> 0 : ((R[mBase] << 3) | (R[mBase + 1] >> 5));
      const filt = ext ? ((R[fBase] << 21) | ((R[fBase + 1] >> 5) << 18) | ((R[fBase + 1] & 3) << 16) | (R[fBase + 2] << 8) | R[fBase + 3]) >>> 0 : ((R[fBase] << 3) | (R[fBase + 1] >> 5));
      if (!!(R[fBase + 1] & 0x08) !== ext && mask) return false; return ((ii ^ filt) & mask) === 0; };
    const deliver = (fr) => { // acceptance: RXB0 filters 0,1 (mask 0); RXB1 filters 2–5 (mask 1); RXM bits 6:5 = 11: any message
      const acc0 = (R[0x60] & 0x60) === 0x60 || match(0x00, 0x20, fr.id, fr.ext) || match(0x04, 0x20, fr.id, fr.ext), acc1 = (R[0x70] & 0x60) === 0x60 || [0x08, 0x10, 0x14, 0x18].some((f) => match(f, 0x24, fr.id, fr.ext));
      let buf = -1; if (acc0 && !(R[0x2c] & 1)) buf = 0; else if (acc0 && (R[0x60] & 0x04) && !(R[0x2c] & 2)) buf = 1; else if (!acc0 && acc1 && !(R[0x2c] & 2)) buf = 1;
      if (buf < 0) { if (acc0 || acc1) { R[0x2d] |= acc0 ? 0x40 : 0x80; c.warn("rxov", "MCP2515 receive buffer overflow: a frame arrived before the program read the last one (RXnOVR in EFLG)", "warn"); } return; }
      const base = buf ? 0x71 : 0x61; putId(base, fr.id, fr.ext); const d = fr.data || []; R[base + 4] = (fr.rtr ? 0x40 : 0) | d.length; for (let k = 0; k < 8; k++) R[base + 5 + k] = d[k] || 0; R[0x2c] |= buf ? 2 : 1; };
    const sendBuf = (n) => { const base = 0x30 + 0x10 * n; if (!(R[base] & 0x08)) return; const m = mode(); if (m === 4 || m === 1) return; const { id, ext } = sidOf(base + 1); const dlc = R[base + 5] & 0x0f; const fr = { id, ext, rtr: !!(R[base + 5] & 0x40), data: Array.from(R.slice(base + 6, base + 6 + Math.min(8, dlc))), bitrate: bitrate() };
      if (m === 2) { deliver(fr); R[base] &= ~0x08; R[0x2c] |= 4 << n; return; }   // loopback
      if (m === 3) return; const ok = B.canSend(c.sim, c.rt, txNode(), fr);
      if (ok) { R[base] &= ~0x78; R[0x2c] |= 4 << n; R[0x1c] = Math.max(0, R[0x1c] - 1); } else { R[0x1c] = Math.min(255, R[0x1c] + 8); R[base] |= 0x10; if (R[0x1c] > 127) R[0x2d] |= 0x10; if (R[0x1c] >= 255) { R[0x2d] |= 0x20; } if (R[0x0f] & 0x08) R[base] &= ~0x08; } };
    const pending = []; // transmissions requested: sent at the next logic pass (after the SPI transaction ends)
    const reqTx = (n) => pending.push(n);
    const setMode = () => { const req = R[0x0f] >> 5; R[0x0e] = (R[0x0e] & 0x1f) | ((req > 4 ? 4 : req) << 5); };
    const api = { session: B.cmdSpi((ins, io) => {
        if (ins === 0xc0) reset();
        else if (ins === 0x03) io.need(1, ([a]) => io.stream(() => R[a++ & 0x7f]));
        else if (ins === 0x02) io.need(1, ([a]) => io.absorb((v) => wr(a++ & 0x7f, v)));
        else if (ins === 0x05) io.need(3, ([a, m, v]) => wr(a & 0x7f, (R[a & 0x7f] & ~m) | (v & m)));
        else if ((ins & 0xf9) === 0x90) { const n = (ins >> 2) & 1; let a = 0x61 + 0x10 * n + ((ins & 2) ? 5 : 0); io.stream(() => R[a++ & 0x7f]); io.end = () => { R[0x2c] &= ~(1 << n); }; }
        else if ((ins & 0xf8) === 0x40) { const n = (ins >> 1) & 3; let a = 0x31 + 0x10 * Math.min(2, n) + ((ins & 1) ? 5 : 0); io.absorb((v) => { R[a++ & 0x7f] = v; }); }
        else if ((ins & 0xf8) === 0x80) { for (let n = 0; n < 3; n++) if (ins & (1 << n)) { R[0x30 + 0x10 * n] |= 0x08; reqTx(n); } }
        else if (ins === 0xa0) io.stream(() => (R[0x2c] & 1) | (R[0x2c] & 2) | ((R[0x30] & 8) >> 1) | ((R[0x2c] & 4) << 1) | ((R[0x40] & 8) << 1) | ((R[0x2c] & 8) << 2) | ((R[0x50] & 8) << 3) | ((R[0x2c] & 0x10) << 3));
        else if (ins === 0xb0) io.stream(() => ((R[0x2c] & 3) << 6));
        else c.warn("ins", `MCP2515: unknown SPI instruction ${hex(ins)}`, "info"); }, 0xff) };
    function wr(a, v) { if (a === 0x0e || a === 0x1c || a === 0x1d) return; const cfgOnly = a <= 0x0b || (a >= 0x10 && a <= 0x1b) || (a >= 0x20 && a <= 0x2a); if (cfgOnly && mode() !== 4) { c.warn("cfg", `MCP2515: ${a >= 0x28 ? "CNF" : "filter/mask"} register ${hex(a)} can only be written in configuration mode (write CANCTRL = 0x80 first): write ignored`, "warn"); return; }
      R[a] = v; if (a === 0x0f) setMode(); if ((a & 0x0f) === 0 && a >= 0x30 && a <= 0x50 && (v & 0x08)) reqTx((a - 0x30) >> 4); }
    c.rt.canrx = { get rx() { return rxNode(); }, recv(fr) { const m = mode(); if (m === 4 || m === 1 || m === 2) return; if (m === 0 || m === 3) deliver(fr); } };
    c.rt.canBitrate = bitrate; c.rt.S = S;
    return { R, api, mode, bitrate, pending, sendBuf };
  }
  const MCPDESC = "SPI mode 0/3 up to 10 MHz. Instructions: 0xC0 reset (starts in configuration mode), 0x03 read, 0x02 write, 0x05 bit modify, 0x40–0x45 load TX buffer, 0x81/0x82/0x84 request-to-send, 0x90/0x94 read RX buffer (clears its flag), 0xA0 read status, 0xB0 RX status. Bit timing CNF1 0x2A (BRP), CNF2 0x29 (BTLMODE, PHSEG1, PRSEG), CNF3 0x28 (PHSEG2): bit rate = F_osc / (2 (BRP+1) (1 + PRSEG+1 + PHSEG1+1 + PHSEG2+1)); CNF1–3, filters and masks can only be written in configuration mode. CANCTRL 0x0F bits 7:5 request the mode (000 normal, 010 loopback, 011 listen-only, 100 configuration); CANSTAT 0x0E shows it. TX buffers 0x30/0x40/0x50 (CTRL, SIDH, SIDL, EID8, EID0, DLC, D0–D7), RX buffers 0x60/0x70; RXBnCTRL bits 6:5 = 11 receives everything. CANINTE 0x2B, CANINTF 0x2C (RX0IF, RX1IF, TX0IF…); INT is low while an enabled flag is set. TEC 0x1C counts failed transmissions (no ACK when alone on the bus or the bit rate is wrong).";
  def({ id: "MCP2515", name: "MCP2515 CAN controller (SPI)", cat: "Interface", phase: 6, sym: "IC", fid: "V", pins: "TXCAN,RXCAN,CLKOUT,TX0RTS,TX1RTS,TX2RTS,OSC2,OSC1,VSS,RX1BF,RX0BF,INT,SCK,SI,SO,CS,RESET,VDD", props: [{ k: "fosc", label: "Crystal", unit: "MHz", def: "8", opts: ["8", "16", "20"] }], ds: "https://ww1.microchip.com/downloads/en/DeviceDoc/MCP2515-Family-Data-Sheet-DS20001801K.pdf",
    desc: "Stand-alone CAN 2.0B controller: connect TXCAN/RXCAN to a transceiver (SN65HVD230, TJA1050, MCP2551). " + MCPDESC + " VDD 2.7–5.5 V.",
    build(c) { const S = c.supply("VDD", "VSS", { vmin: 2.7, vmax: 6, vop: 5.5, iq: 5e-3, vnom: 5 }); const M = mcp2515(c, S, () => c.n("TXCAN"), () => c.n("RXCAN"), () => c.num("fosc", 8) * 1e6);
      B.spiDev(c, S, { sck: "SCK", mosi: "SI", miso: "SO", cs: "CS", modes: [0, 3], fmax: 10e6, fam: P.FAM.CMOS, api: M.api, tol5: true });
      const tx = c.dout("TXCAN", "CMOS", S, {}), it = c.has("INT") ? c.dout("INT", "CMOS", S, {}) : null; const rst = c.has("RESET") ? c.din("RESET", P.FAM.CMOS, S, { pull: 1 }) : null; let lr = 1;
      c.logic((x) => { S.read(x); while (M.pending.length) M.sendBuf(M.pending.shift()); if (rst) { const v = rst.read(x); if (!v && lr) M.R.fill(0), (M.R[0x0f] = 0x87), (M.R[0x0e] = 0x80); lr = v; } let ch = tx.set(1); if (it) ch = it.set((M.R[0x2c] & M.R[0x2b]) ? 0 : 1) || ch; return ch; });
      c.rt.readout = () => [["normal", "sleep", "loopback", "listen-only", "configuration"][M.mode()] + " mode", `${fmtSI(M.bitrate(), "bit/s")} · TEC ${M.R[0x1c]}`]; } });
  def({ id: "MCP2515MOD", name: "MCP2515 + TJA1050 CAN module (8 MHz)", cat: "Interface", phase: 6, sym: "IC", fid: "V", pins: "VCC,GND,CS,SO,SI,SCK,INT,CANH,CANL", props: [{ k: "fosc", label: "Crystal on the module", unit: "MHz", def: "8", opts: ["8", "16"] }, { k: "term", label: "120 Ω jumper J1 fitted", def: true, bool: true }], ds: "https://ww1.microchip.com/downloads/en/DeviceDoc/MCP2515-Family-Data-Sheet-DS20001801K.pdf",
    desc: "The common blue module: MCP2515 controller, TJA1050 5 V transceiver, 8 MHz crystal (libraries default to 16 MHz: set MCP_8MHZ or the bit rate comes out half) and a 120 Ω terminator on jumper J1. VCC 5 V (the TJA1050 needs 4.75–5.25 V; at 3.3 V the bus does not work although SPI does). " + MCPDESC,
    build(c) { const S = c.supply("VCC", "GND", { vmin: 2.7, vmax: 6, vop: 5.5, iq: 15e-3, vnom: 5 }); const h = c.n("CANH"), l = c.n("CANL"); const tn = c.sim.node(c.id + ".txcan"); canBias(c, h, l, S); if (c.p.term !== false && c.p.term !== "false") c.add(new C.Resistor(h, l, 120, { id: c.id + ".J1" }));
      const M = mcp2515(c, S, () => tn, () => tn, () => c.num("fosc", 8) * 1e6);
      c.rt.cantr = { txd: tn, rxd: tn, canh: h, canl: l, standby: () => S.vcc < 4.5 }; c.add(new C.Resistor(tn, S.gn, 1e6));
      B.spiDev(c, S, { sck: "SCK", mosi: "SI", miso: "SO", cs: "CS", modes: [0, 3], fmax: 10e6, fam: P.FAM.CMOS, api: M.api, tol5: true });
      const it = c.has("INT") ? c.dout("INT", "CMOS", S, {}) : null;
      c.logic((x) => { S.read(x); while (M.pending.length) { if (S.vcc < 4.5) { c.warn("tja", `TJA1050 transceiver at ${S.vcc.toFixed(2)} V: it needs 5 V - nothing reaches the bus`, "warn"); M.pending.length = 0; break; } M.sendBuf(M.pending.shift()); } return it ? it.set((M.R[0x2c] & M.R[0x2b]) ? 0 : 1) : false; });
      c.rt.readout = () => [["normal", "sleep", "loopback", "listen-only", "configuration"][M.mode()] + " mode", `${fmtSI(M.bitrate(), "bit/s")} · TEC ${M.R[0x1c]} · RX flags ${M.R[0x2c] & 3}`]; } });
  /* CAN check on the transceiver side as well: bus termination */
  C.__canTermination = resBetween;

  /* ================================================================ RS-485 */
  def({ id: "MAX3485", name: "MAX3485 3.3 V RS-485 transceiver", cat: "Interface", phase: 6, sym: "IC", fid: "D", pins: "RO,RE,DE,DI,GND,A,B,VCC", ds: "https://www.analog.com/media/en/technical-documentation/data-sheets/MAX3483-MAX3491.pdf",
    desc: "Half duplex, up to 10 Mbit/s, 32 unit loads. DE high: DI drives the A/B pair (A − B > +200 mV = 1). RE low: RO outputs what is on the pair. Only one node may drive at a time: the program sets DE (often tied to RE) high just before sending and low right after the last stop bit - too early cuts the last byte. Long lines need 120 Ω at each end. VCC 3.0–3.6 V. Modbus RTU runs on top of it.",
    build(c) { const S = c.supply("VCC", "GND", { vmin: 3.0, vmax: 4, vop: 3.6, iq: 1e-3, vnom: 3.3 }); const a = c.n("A"), b = c.n("B");
      const de = c.din("DE", P.FAM.CMOS33, S, { pull: -1, pullR: 100e3 }), re = c.din("RE", P.FAM.CMOS33, S, { pull: -1, pullR: 100e3 }); c.din("DI", P.FAM.CMOS33, S, { nc: 1 });
      const ro = c.dout("RO", "CMOS", S, {}); const dA = c.add(new C.Drive(a, S.gn, { Ron: 30, V: 3.0, on: false })), dB = c.add(new C.Drive(b, S.gn, { Ron: 30, V: 0.3, on: false }));
      c.add(new C.Resistor(a, S.vn, 96e3)); c.add(new C.Resistor(b, S.gn, 96e3));   // receiver inputs (1 unit load ≈ 12 kΩ; light fail-safe bias)
      let deOn = false, reOn = false, lastTx = -1;
      c.rt.rs485 = { a, b, get driving() { return deOn; }, get listening() { return reOn; } };
      c.rt.uartList = [{ get rx() { return c.has("DI") ? c.n("DI") : null; }, recv(byte, t, baud, o) { if (o && o.at != null) return; if (!deOn) { c.warn("de", "DI receives data but DE is low: nothing goes onto the RS-485 pair (set DE high before sending)", "warn"); return; }
        lastTx = t; const A = B.reach(c.sim, a), Bb = B.reach(c.sim, b); const others = Object.values(c.sim.parts).filter((r) => r !== c.rt && r.rs485 && A.has(r.rs485.a) && Bb.has(r.rs485.b));
        if (!others.length && !c.sim.parts) return; const drv = others.filter((r) => r.rs485.driving); if (drv.length) c.warn("coll", `bus collision: ${drv.map((r) => r.ref).join(", ")} drives the RS-485 pair at the same time (DE high on two nodes)`, "danger");
        for (const r of others) if (r.rs485.listening && r.ctx.has("RO")) B.uartSend(c.sim, r, r.ctx.n("RO"), [drv.length ? (byte ^ 0x5a) : byte], baud, { at: t }); } }];
      c.logic((x, t) => { S.read(x); deOn = S.ok && de.read(x) === 1; reOn = S.ok && re.read(x) === 0; dA.set(deOn); dB.set(deOn); if (!deOn && lastTx > 0 && t - lastTx < 0 && t > lastTx - 1e-4) c.warn("deearly", "DE went low before the last byte finished: its end is lost", "warn"); return ro.set(reOn ? 1 : "z"); });
      c.check(() => { const A = B.reach(c.sim, a), Bb = B.reach(c.sim, b); const n = Object.values(c.sim.parts).filter((r) => r.rs485 && A.has(r.rs485.a)).length; const Rt = resBetween(c.sim, A, Bb); if (n > 1 && Rt > 1000) c.warn("term", "RS-485 pair without termination: fine on a short bench cable at low baud, but long lines need 120 Ω at each end", "info"); if (Rt < 50) c.warn("term2", `RS-485 termination ${fmtSI(Rt, "Ω")} is too low (only the two ends get 120 Ω)`, "warn"); });
      c.rt.readout = () => [`${deOn ? "driving" : "not driving"} · ${reOn ? "receiving" : "receiver off"}`]; } });

  /* ================================================================ RS-232 */
  def({ id: "MAX3232", name: "MAX3232 RS-232 transceiver (3.3/5 V)", cat: "Interface", phase: 6, sym: "IC", fid: "D", pins: "C1+,V+,C1-,C2+,C2-,V-,T2OUT,R2IN,R2OUT,T2IN,T1IN,R1OUT,R1IN,T1OUT,GND,VCC", ds: "https://www.ti.com/lit/ds/symlink/max3232.pdf",
    desc: "Two drivers (TxIN logic → TxOUT ±5.4 V, inverted: logic 1 = −5.4 V) and two receivers (RxIN ±3…±25 V → RxOUT logic). The charge pump needs four 0.1 µF capacitors: C1+ to C1−, C2+ to C2−, V+ to VCC (or GND) and V− to GND - without them the outputs never reach RS-232 levels. VCC 3.0–5.5 V, up to 250 kbit/s. Never connect an RS-232 line directly to a microcontroller pin: ±12 V destroys it.",
    build(c) { const S = c.supply("VCC", "GND", { vmin: 3.0, vmax: 6, vop: 5.5, iq: 1e-3, vnom: 3.3 }); const pump = () => capBetween(c, "C1+", "C1-", 47e-9) && capBetween(c, "C2+", "C2-", 47e-9);
      const vpN = c.has("V+") ? c.n("V+") : null, vmN = c.has("V-") ? c.n("V-") : null; if (vpN != null) c.add(new C.Drive(vpN, S.gn, { Ron: 300, V: 5.5 })); if (vmN != null) c.add(new C.Drive(vmN, S.gn, { Ron: 300, V: -5.5 }));
      const tOut = ["T1OUT", "T2OUT"].map((p) => (c.has(p) ? c.add(new C.Drive(c.n(p), S.gn, { Ron: 300, V: -5.4 })) : null)), rOut = ["R1OUT", "R2OUT"].map((p) => (c.has(p) ? c.dout(p, "CMOS", S, {}) : null));
      ["T1IN", "T2IN"].forEach((p) => c.has(p) && c.din(p, P.FAM.CMOS33, S, { pull: 1, pullR: 400e3 })); ["R1IN", "R2IN"].forEach((p) => c.has(p) && c.add(new C.Resistor(c.n(p), S.gn, 5e3)));
      const ch = [["T1IN", "T1OUT"], ["T2IN", "T2OUT"], ["R1IN", "R1OUT"], ["R2IN", "R2OUT"]];
      c.rt.uartList = ch.filter(([i, o]) => c.has(i) && c.has(o)).map(([i, o]) => ({ get rx() { return c.n(i); }, tx: c.n(o), recv(byte, t, baud) { if (!S.ok) return; if (i[0] === "T" && !pump()) { c.warn("pump", "MAX3232 charge-pump capacitors missing (0.1 µF C1+–C1− and C2+–C2−): the RS-232 outputs stay near 0 V and the far end receives nothing", "danger"); return; } B.uartSend(c.sim, c.rt, c.n(o), [byte], baud, { at: t, inv: i[0] === "T" }); } }));
      c.accept((x) => { S.read(x); const ok = S.ok && pump(); tOut.forEach((d) => d && (d.V = ok ? -5.4 : -0.3)); });
      c.logic((x) => { S.read(x); let q = false; rOut.forEach((d, k) => { if (d) { const vin = c.has(k ? "R2IN" : "R1IN") ? c.v(k ? "R2IN" : "R1IN") : -5; q = d.set(S.ok ? (vin > 1.5 ? 0 : 1) : 0) || q; } }); return q; });
      c.rt.readout = () => [pump() ? "charge pump OK (±5.5 V)" : "charge-pump capacitors missing"]; } });

  /* ================================================================ USB-UART bridge with a terminal */
  def({ id: "CP2102N", name: "CP2102N USB-UART bridge (with PC terminal)", cat: "Interface", phase: 6, sym: "IC", fid: "V", pins: "5V,3V3,GND,TXD,RXD,DTR,RTS", props: [{ k: "usb", label: "USB cable plugged into the PC", def: true, bool: true, env: true }, { k: "baud", label: "Terminal baud rate", def: "115200", opts: ["9600", "19200", "38400", "57600", "115200", "230400", "460800", "921600"] }, { k: "send", label: "Type in the PC terminal (sent when changed; \\n = newline)", def: "", env: true }],
    ds: "https://www.silabs.com/documents/public/data-sheets/cp2102n-datasheet.pdf",
    desc: "Module with a CP2102N: the PC's serial terminal on one side, 3.3 V UART on the other (TXD → the board's RX, RXD ← the board's TX: cross them). 5V and 3V3 pins supply up to 500 mA / 100 mA from USB. Logic 3.3 V, RXD 5 V tolerant. Both ends must use the same baud rate, 8N1. DTR pulses low when the terminal opens (auto-reset through a 100 nF capacitor on Arduino-style boards).",
    build(c) { const gn = c.n("GND"); const usb = () => c.p.usb !== false && c.p.usb !== "false"; c.add(new C.VSource(c.n("5V"), gn, () => (usb() ? 5 : 0), { R: 0.3, Ilim: 0.5, id: c.id + ".vbus" }));
      const v3 = c.has("3V3") ? c.n("3V3") : c.sim.node(c.id + ".3v3"); c.add(new C.VSource(v3, gn, () => (usb() ? 3.3 : 0), { R: 0.5, Ilim: 0.1, id: c.id + ".ldo" })); const S = { vn: v3, gn, ok: true, vcc: 3.3, read() { this.vcc = usb() ? 3.3 : 0; this.ok = usb(); return this.ok; } };
      const txd = c.dout("TXD", "CMOS", S, {}); if (c.has("RXD")) c.din("RXD", Object.assign({}, P.FAM.CMOS33, { clamp: false }), S, { pull: 1, pullR: 100e3 }); const dtr = c.has("DTR") ? c.dout("DTR", "CMOS", S, {}) : null; let term = "", lastSend = "", tOpen = -1, out = [];
      c.rt.S = S; c.rt.terminal = () => term;
      c.rt.uartList = [{ get rx() { return c.has("RXD") ? c.n("RXD") : null; }, baud: () => +c.p.baud || 115200, recv(b) { if (!usb()) return; term += b === 13 ? "" : String.fromCharCode(b); if (term.length > 4000) term = term.slice(-3000); } }];
      c.rt.env = () => { const s = String(c.p.send || "").replace(/\\n/g, "\n").replace(/\\r/g, "\r"); if (s && s !== lastSend) { out.push(s); } lastSend = s; c.sim.dirty = true; }; c.rt.serialSend = (s) => { out.push(String(s)); c.sim.dirty = true; };   // the lab's terminal box
      c.logic((x, t) => { S.read(); if (usb() && tOpen < 0) tOpen = t; if (!usb()) tOpen = -1; if (out.length && usb()) { const s = out.shift(); B.uartSend(c.sim, c.rt, c.n("TXD"), Array.from(s).map((ch) => ch.charCodeAt(0) & 0xff), +c.p.baud || 115200); }
        let q = txd.set(usb() ? 1 : 0); if (dtr) q = dtr.set(usb() && t - tOpen > 2e-3 ? 1 : 0) || q; return q; });
      c.event((t) => (tOpen >= 0 && t < tOpen + 2e-3 ? tOpen + 2e-3 : out.length ? t + 1e-5 : Infinity));
      c.rt.readout = () => [usb() ? `PC terminal at ${c.p.baud || 115200} baud` : "USB unplugged", ...term.split("\n").slice(-3)]; } });

  /* ================================================================ Ethernet: W5500 with a simulated network */
  def({ id: "W5500", name: "W5500 Ethernet controller with TCP/IP (SPI)", cat: "Interface", phase: 6, sym: "IC", fid: "D", pins: "3V3,GND,MISO,MOSI,SCLK,SCSn,INTn,RSTn", props: [{ k: "cable", label: "Network cable plugged in", def: true, bool: true, env: true }, { k: "peer", label: "Computer on the network", def: "192.168.1.100", }, { k: "gw", label: "Router (gateway)", def: "192.168.1.1" }],
    ds: "https://docs.wiznet.io/img/products/w5500/W5500_ds_v110e.pdf",
    desc: "Hardwired TCP/IP stack with 8 sockets (WIZnet). SPI mode 0/3, frame = 16-bit address, control byte (block select bits 7:3: 0 common registers, 1 + 4n socket n registers, 2 + 4n its TX buffer, 3 + 4n its RX buffer; bit 2 = write), then data. Common: MR 0x00, GAR 0x01, SUBR 0x05, SHAR (MAC) 0x09, SIPR 0x0F, PHYCFGR 0x2E (bit 0 link up), VERSIONR 0x39 = 0x04. Socket: Sn_MR 0x00 (1 TCP, 2 UDP), Sn_CR 0x01 (0x01 OPEN, 0x02 LISTEN, 0x04 CONNECT, 0x08 DISCON, 0x10 CLOSE, 0x20 SEND, 0x40 RECV), Sn_IR 0x02, Sn_SR 0x03 (0x13 INIT, 0x14 LISTEN, 0x17 ESTABLISHED, 0x1C CLOSE_WAIT, 0x22 UDP), Sn_PORT 0x04, Sn_DIPR 0x0C, Sn_DPORT 0x10, Sn_TX_FSR 0x20, Sn_TX_RD 0x22, Sn_TX_WR 0x24, Sn_RX_RSR 0x26, Sn_RX_RD 0x28. Write data at TX_WR, advance TX_WR, then SEND; read RX_RSR bytes from RX_RD, advance RX_RD, then RECV. The simulated computer at the 'peer' address runs a TCP echo server on port 7, an HTTP server on port 80 and a UDP echo on port 7; the board's IP must be in the same subnet (SIPR & SUBR) or the connection times out. 3.3 V, 5 V-tolerant I/O, 132 mA.",
    build(c) { const S = c.supply("3V3", "GND", { vmin: 2.97, vmax: 3.8, vop: 3.63, iq: 0.132, vnom: 3.3 }); const CR = new Uint8Array(0x40); const SK = []; const ip4 = (s) => (String(s).split(".").map((v) => +v & 255).concat([0, 0, 0, 0])).slice(0, 4);
      const resetAll = () => { CR.fill(0); CR[0x39] = 0x04; CR[0x2e] = 0xb8; CR.set([0, 0, 0, 0], 0x01); for (let n = 0; n < 8; n++) SK[n] = { R: new Uint8Array(0x30), tx: new Uint8Array(2048), rx: new Uint8Array(2048), q: [], peer: null }; for (const k of SK) { k.R[0x1e] = 2; k.R[0x1f] = 2; k.R[0x20] = 0x08; k.R[0x21] = 0x00; } }; resetAll();
      const link = () => c.p.cable !== false && c.p.cable !== "false";
      const g16 = (R, a) => (R[a] << 8) | R[a + 1], s16 = (R, a, v) => { R[a] = (v >> 8) & 0xff; R[a + 1] = v & 0xff; };
      const later = []; const at = (dt, fn) => later.push({ t: c.sim.t + dt, fn });
      const myIP = () => Array.from(CR.slice(0x0f, 0x13)), mask = () => Array.from(CR.slice(0x05, 0x09)), same = (a, b) => a.every((v, i) => (v & mask()[i]) === (b[i] & mask()[i]));
      const toRx = (k, bytes, hdr) => { let wrp = g16(k.R, 0x2a); const all = hdr ? [...hdr, ...bytes] : bytes; const free = 2048 - g16(k.R, 0x26); if (all.length > free) { c.warn("rxfull", "W5500 socket RX buffer full: data is dropped (read it faster)", "warn"); return; } for (const b of all) { k.rx[wrp & 2047] = b; wrp = (wrp + 1) & 0xffff; } s16(k.R, 0x2a, wrp); s16(k.R, 0x26, g16(k.R, 0x26) + all.length); k.R[0x02] |= 0x04; };
      const server = (port, data, k) => { const txt = String.fromCharCode(...data); if (port === 7) return data;
        if (port === 80) { if (/\r\n\r\n$/.test(txt) || /\n\n$/.test(txt)) { const body = `Hello from the simulated computer at ${c.p.peer || "192.168.1.100"}.\nYou asked for: ${txt.split(/\r?\n/)[0]}\n`; k.closeAfter = true; return Array.from(`HTTP/1.1 200 OK\r\nContent-Type: text/plain\r\nContent-Length: ${body.length}\r\nConnection: close\r\n\r\n${body}`).map((ch) => ch.charCodeAt(0)); } return null; }
        return null; };
      const cmd = (n, v) => { const k = SK[n], R = k.R; const proto = R[0] & 0x0f; R[0x01] = 0;
        if (v === 0x01) { R[0x03] = proto === 1 ? 0x13 : proto === 2 ? 0x22 : 0x00; s16(R, 0x26, 0); s16(R, 0x28, 0); s16(R, 0x2a, 0); s16(R, 0x22, 0); s16(R, 0x24, 0); s16(R, 0x20, 2048); if (!proto) c.warn("mr", `socket ${n}: OPEN with Sn_MR = 0 (set 1 for TCP or 2 for UDP first)`, "warn"); }
        else if (v === 0x02) { if (R[0x03] === 0x13) { R[0x03] = 0x14; c.warn("listen", `socket ${n} is listening on port ${g16(R, 0x04)}: the simulated computer does not open connections to the board (use CONNECT)`, "info"); } }
        else if (v === 0x04) { if (R[0x03] !== 0x13) return; const dip = Array.from(R.slice(0x0c, 0x10)), dp = g16(R, 0x10); R[0x03] = 0x15;
          const peer = ip4(c.p.peer || "192.168.1.100"); const reach = link() && same(myIP(), dip) && dip.every((x, i) => x === peer[i]) && (dp === 7 || dp === 80);
          if (!link()) c.warn("link", "CONNECT with no network cable: time-out", "warn"); else if (!same(myIP(), dip)) c.warn("subnet", `CONNECT to ${dip.join(".")} from ${myIP().join(".")} / ${mask().join(".")}: different subnet (and no route through the gateway in this model): time-out`, "warn");
          else if (!myIP().some((x) => x)) c.warn("ip", "SIPR (the board's own IP) is 0.0.0.0: set it before connecting", "warn"); else if (CR.slice(0x09, 0x0f).every((x) => !x)) c.warn("mac", "SHAR (MAC address) is all zero: set a MAC address", "warn");
          if (reach && myIP().some((x) => x)) at(0.6e-3, () => { R[0x03] = 0x17; R[0x02] |= 0x01; k.peer = dp; }); else at(0.2, () => { R[0x03] = 0x00; R[0x02] |= 0x08; }); }
        else if (v === 0x20) { const rd = g16(R, 0x22), wrp = g16(R, 0x24), n2 = (wrp - rd) & 0xffff; const data = []; for (let i = 0; i < n2; i++) data.push(k.tx[(rd + i) & 2047]); s16(R, 0x22, wrp); s16(R, 0x20, 2048);
          const dt = n2 * 8 / 100e6 + 50e-6; at(dt, () => { R[0x02] |= 0x10; });
          if (R[0x03] === 0x17 && k.peer != null) { const resp = server(k.peer, data, k); if (resp) at(dt + 0.5e-3, () => { toRx(k, resp); if (k.closeAfter) at(0.2e-3, () => { R[0x03] = 0x1c; R[0x02] |= 0x02; k.closeAfter = false; }); }); }
          else if (R[0x03] === 0x22) { const dip = Array.from(R.slice(0x0c, 0x10)), dp = g16(R, 0x10), peer = ip4(c.p.peer || "192.168.1.100"); if (link() && same(myIP(), dip) && dip.every((x, i) => x === peer[i]) && dp === 7) at(dt + 0.5e-3, () => toRx(k, data, [...dip, dp >> 8, dp & 255, data.length >> 8, data.length & 255])); } }
        else if (v === 0x40) { const used = (g16(R, 0x2a) - g16(R, 0x28)) & 0xffff; s16(R, 0x26, used); }
        else if (v === 0x08) { if (R[0x03] === 0x17 || R[0x03] === 0x1c) { R[0x03] = 0x18; at(0.3e-3, () => { R[0x03] = 0; R[0x02] |= 0x02; }); } }
        else if (v === 0x10) { R[0x03] = 0x00; k.peer = null; } };
      const rdB = (blk, a) => { if (blk === 0) { if (a === 0x2e) return link() ? 0xbf : 0xb8; return a < 0x40 ? CR[a] : 0; } const n = (blk - 1) >> 2, kind = (blk - 1) & 3, k = SK[n]; if (!k) return 0; if (kind === 0) return a < 0x30 ? k.R[a] : 0; if (kind === 1) return k.tx[a & 2047]; if (kind === 2) return k.rx[a & 2047]; return 0; };
      const wrB = (blk, a, v) => { if (blk === 0) { if (a === 0x00 && v & 0x80) { resetAll(); return; } if (a < 0x40 && a !== 0x39) CR[a] = v; return; } const n = (blk - 1) >> 2, kind = (blk - 1) & 3, k = SK[n]; if (!k) return; if (kind === 0) { if (a === 0x01) cmd(n, v); else if (a === 0x02) k.R[2] &= ~v; else if (a !== 0x03 && a < 0x30) k.R[a] = v; } else if (kind === 1) k.tx[a & 2047] = v; };
      B.spiDev(c, S, { sck: "SCLK", mosi: "MOSI", miso: "MISO", cs: "SCSn", modes: [0, 3], fmax: 80e6, tol5: true, api: { session: B.cmdSpi((h0, io) => { io.out(2, 3); io.need(2, ([h1, ctl]) => { let a = (h0 << 8) | h1; const blk = ctl >> 3; if (ctl & 4) io.absorb((v) => { wrB(blk, a, v); a = (a + 1) & 0xffff; }); else io.stream(() => { const v = rdB(blk, a); a = (a + 1) & 0xffff; return v; }); }); }, 1) } });
      const intn = c.has("INTn") ? c.dout("INTn", "CMOS", S, {}) : null; const rst = c.has("RSTn") ? c.din("RSTn", P.FAM.CMOS33, S, { pull: 1 }) : null; let lr = 1;
      c.logic((x, t) => { S.read(x); for (let i = later.length - 1; i >= 0; i--) if (later[i].t <= t + 1e-12) { const f = later[i].fn; later.splice(i, 1); f(); } if (rst) { const v = rst.read(x); if (!v && lr) resetAll(); lr = v; } return intn ? intn.set(SK.some((k) => k.R[2] & k.R[0x2c]) ? 0 : 1) : false; });
      c.event((t) => { let e = Infinity; for (const l of later) e = Math.min(e, Math.max(l.t, t + 1e-7)); return e; });
      c.rt.readout = () => [link() ? `link up · IP ${myIP().join(".")}` : "no cable", SK.map((k, n) => (k.R[3] ? `S${n}:${hex(k.R[3])}` : "")).filter(Boolean).join(" ")]; } });

  /* ================================================================ ISO1540 isolated I2C */
  def({ id: "ISO1540", name: "ISO1540 isolated I2C buffer", cat: "Interface", phase: 5, sym: "IC", fid: "D", pins: "VCC1,SDA1,SCL1,GND1,GND2,SCL2,SDA2,VCC2", ds: "https://www.ti.com/lit/ds/symlink/iso1540.pdf",
    desc: "Passes I2C (both directions on SDA, SCL from side 1 to side 2) across a 2.5 kV isolation barrier, up to 1 MHz. Each side needs its own supply (3.0–5.5 V), its own pull-ups and its own ground: GND1 and GND2 are not connected inside (isolation > 10¹² Ω). Side 1 drives low only to 0.5–0.7 V (so that it can tell its own low from the far side's): a device on side 1 must accept V_IL ≥ 0.7 V. Use for motor-controller, battery-pack or mains-side measurements.",
    build(c) { const S1 = c.supply("VCC1", "GND1", { vmin: 3.0, vmax: 6, vop: 5.5, iq: 3e-3, vnom: 3.3 }), S2 = c.supply("VCC2", "GND2", { vmin: 3.0, vmax: 6, vop: 5.5, iq: 3e-3, vnom: 5 }); c.add(new C.Resistor(c.n("GND1"), c.n("GND2"), 1e12, { id: c.id + ".iso" }));
      ["SDA1", "SCL1"].forEach((p) => c.din(p, P.FAM.CMOS, S1, { nc: 1 })); ["SDA2", "SCL2"].forEach((p) => c.din(p, P.FAM.CMOS, S2, { nc: 1 }));
      c.rt.S = S1; c.rt.bridges = () => (S1.read() && S2.read() ? [[c.n("SDA1"), c.n("SDA2")], [c.n("SCL1"), c.n("SCL2")]] : []);
      c.rt.readout = () => [S1.read() && S2.read() ? "both sides powered: passing I2C" : `side ${S1.read() ? 2 : 1} not powered`]; } });

  /* ================================================================ BQ76920 battery monitor (3–5 cells) */
  def({ id: "BQ76920", name: "BQ76920 3–5 cell battery monitor and protector (I2C)", cat: "Power", phase: 5, sym: "IC", fid: "D", pins: "DSG,CHG,VSS,SDA,SCL,TS1,CAP1,REGOUT,REGSRC,BAT,VC5,VC4,VC3,VC2,VC1,VC0,SRP,SRN,ALERT",
    props: [1, 2, 3, 4, 5].map((i) => ({ k: "c" + i, label: `Cell ${i} voltage`, unit: "V", def: i === 4 ? "3.60" : "3.70", env: true, min: 2.0, max: 4.5, step: 0.01 })).concat([{ k: "I", label: "Pack current (+ = discharge)", unit: "A", def: "1.5", env: true, min: -20, max: 200, step: 0.1 }, { k: "Rs", label: "Sense resistor", unit: "mΩ", def: "1" }, { k: "T", label: "Pack temperature", unit: "°C", def: "25", env: true, min: -20, max: 80 }]),
    ds: "https://www.ti.com/lit/ds/symlink/bq76920.pdf",
    desc: "I2C address 0x08 (BQ7692000; no CRC). Starts in SHIP mode: pulse TS1 above 1 V (the BOOT button) to wake it, then write CC_CFG (0x0B) = 0x19 as the datasheet requires. Cell voltages VC1_HI/LO 0x0C… (14-bit): V = (GAIN · ADC + OFFSET) with GAIN = 365 + ((ADCGAIN1 0x50 bits 3:2) << 3 | ADCGAIN2 0x59 bits 7:5) µV/LSB and OFFSET = ADCOFFSET 0x51 (int8, mV). ADC_EN = SYS_CTRL1 0x04 bit 4 (needed for OV/UV protection). Coulomb counter CC_HI/LO 0x32–0x33: 8.44 µV/LSB across the sense resistor, every 250 ms with CC_EN (SYS_CTRL2 0x05 bit 6). SYS_STAT 0x00: CC_READY, DEVICE_XREADY, OVRD_ALERT, UV, OV, SCD, OCD (write 1 to clear). CHG_ON/DSG_ON (SYS_CTRL2 bits 0/1) switch the FET gate outputs; a fault turns them off. Thresholds: OV_TRIP 0x09, UV_TRIP 0x0A, PROTECT1–3. Cell balancing CELLBAL1 0x01.",
    build(c) { const vss = c.n("VSS"); const R = new Uint8Array(0x60); let ship = true, ccT = 0;
      const reset = () => { R.fill(0); R[0x50] = 0x0c; R[0x51] = 0x30; R[0x59] = 0x60; R[0x00] = 0x20; R[0x09] = 0xac; R[0x0a] = 0x97; }; reset();
      const gain = () => 365 + ((((R[0x50] & 0x0c) << 1) | (R[0x59] >> 5))), off = () => (R[0x51] << 24 >> 24) * 1e-3;
      const cell = (i) => c.num("c" + i, 3.7), code = (v) => clamp(Math.round((v - off()) / (gain() * 1e-6)), 0, 16383);
      const S = { vn: c.has("BAT") ? c.n("BAT") : vss, gn: vss, ok: true, vcc: 3.3, read() { this.ok = !ship; return this.ok; } };
      const ovV = () => ((0b10 << 12) | (R[0x09] << 4) | 0b1000) * gain() * 1e-6 + off(), uvV = () => ((0b01 << 12) | (R[0x0a] << 4)) * gain() * 1e-6 + off();
      const upd = () => { if (ship) return; const t = c.sim.t; for (let i = 1; i <= 5; i++) { const v = code(cell(i)); R[0x0a + 2 * i] = v >> 8; R[0x0b + 2 * i] = v & 0xff; } let sum = 0; for (let i = 1; i <= 5; i++) sum += cell(i); const bc = clamp(Math.round((sum - 4 * off()) / (4 * gain() * 1e-6)), 0, 65535); R[0x2a] = bc >> 8; R[0x2b] = bc & 0xff;
        const tsv = clamp(Math.round(1.6 / (382e-6)), 0, 16383); R[0x2c] = tsv >> 8; R[0x2d] = tsv & 0xff;
        if (R[0x05] & 0x40 && t - ccT >= 0.25) { ccT = t; const cc = clamp(Math.round(-c.num("I", 0) * c.num("Rs", 1) * 1e-3 / 8.44e-6), -32768, 32767) & 0xffff; R[0x32] = cc >> 8; R[0x33] = cc & 0xff; R[0x00] |= 0x80; }
        if (R[0x04] & 0x10) { const cs = [1, 2, 3, 4, 5].map(cell); if (cs.some((v) => v > ovV())) { R[0x00] |= 0x04; R[0x05] &= ~0x01; } if (cs.some((v) => v < uvV())) { R[0x00] |= 0x08; R[0x05] &= ~0x02; } }
        const Isns = c.num("I", 0), vs = Isns * c.num("Rs", 1) * 1e-3; const scdT = [22, 33, 44, 56, 67, 78, 89, 100][R[0x06] & 7] * 1e-3 * (R[0x06] & 0x80 ? 2 : 1), ocdT = [8, 11, 14, 17, 19, 22, 25, 28, 31, 33, 36, 39, 42, 44, 47, 50][R[0x07] & 15] * 1e-3 * (R[0x06] & 0x80 ? 2 : 1);
        if (vs > scdT) { R[0x00] |= 0x02; R[0x05] &= ~0x02; } else if (vs > ocdT) { R[0x00] |= 0x01; R[0x05] &= ~0x02; } };
      B.i2cRegs(c, S, { addr: () => (ship ? -1 : 0x08), fam: P.FAM.CMOS33, fmax: 400e3, size: 0x60, rd: (p) => { upd(); return R[p]; },
        wr: (p, v) => { if (p === 0x00) { R[0] &= ~v; return; } if (p === 0x04) { if ((v & 3) === 2 && (R[0x04] & 3) === 1) { ship = true; return; } R[0x04] = v; return; } if (p === 0x05 && (v & 3) && (R[0] & 0x0f)) { c.warn("flt", `CHG_ON/DSG_ON while SYS_STAT shows a fault (${hex(R[0])}): clear the fault bits first`, "info"); } if (p === 0x0b && v !== 0x19) c.warn("cc", "CC_CFG must be 0x19 (datasheet)", "warn"); if (p < 0x50) R[p] = v; } });
      const chg = c.has("CHG") ? c.add(new C.Drive(c.n("CHG"), vss, { Ron: 2e3, V: 0 })) : null, dsg = c.has("DSG") ? c.add(new C.Drive(c.n("DSG"), vss, { Ron: 2e3, V: 0 })) : null; const al = c.has("ALERT") ? c.dout("ALERT", "CMOS", { vn: vss, gn: vss, ok: true, vcc: 3.3, read() { return true; } }, {}) : null;
      c.accept(() => { upd(); if (chg) chg.V = !ship && R[0x05] & 1 ? 12 : 0; if (dsg) dsg.V = !ship && R[0x05] & 2 ? 12 : 0; });
      c.logic((x) => { if (ship && c.has("TS1") && c.sim.v(c.n("TS1"), x) - c.sim.v(vss, x) > 1.0) { ship = false; reset(); R[0x00] = 0x20; } return al ? al.set(!ship && (R[0] & 0x3f & ~0x20) ? 1 : 0) : false; });
      c.event((t) => (!ship && R[0x05] & 0x40 ? Math.max(t + 1e-4, ccT + 0.25) : Infinity));
      c.rt.readout = () => [ship ? "SHIP mode (pulse TS1 > 1 V to boot)" : `cells ${[1, 2, 3, 4, 5].map((i) => cell(i).toFixed(2)).join(" ")} V`, ship ? "" : `CHG ${R[5] & 1 ? "on" : "off"} · DSG ${R[5] & 2 ? "on" : "off"} · SYS_STAT ${hex(R[0])}`]; } });

  /* ================================================================ TMC5160 stepper driver with motion controller */
  def({ id: "TMC5160", name: "TMC5160 stepper driver + motion controller (SPI)", cat: "Motor drivers", phase: 3, sym: "IC", fid: "D", pins: "VCC_IO,GND,CSN,SCK,SDI,SDO,DRV_ENN,SD_MODE,REFL,REFR,VS,OA1,OA2,OB1,OB2", props: [{ k: "Rs", label: "Sense resistors", unit: "Ω", def: "0.075" }, { k: "fclk", label: "Clock", unit: "MHz", def: "12" }],
    ds: "https://www.analog.com/media/en/technical-documentation/data-sheets/TMC5160A_datasheet_rev1.17.pdf",
    desc: "SPI mode 3, 40-bit datagrams: address byte (bit 7 = write) + 32-bit data MSB first; a read answers in the NEXT datagram (send the read twice), and every answer starts with SPI_STATUS. With SD_MODE low the internal ramp generator moves the motor: RAMPMODE 0x20 (0 position, 1/2 velocity ±, 3 hold), XACTUAL 0x21, VMAX 0x27, AMAX 0x26, DMAX 0x28, XTARGET 0x2D (microsteps, 51200 per turn of a 200-step motor), RAMP_STAT 0x35 (bit 9 position reached). Velocity v[µsteps/s] = VMAX · f_CLK / 2²⁴; acceleration a = AMAX · f_CLK² / 2⁴¹. Current: IHOLD_IRUN 0x10 (IRUN bits 12:8, 0–31), GLOBAL_SCALER 0x0B: I_RMS = GS/256 · (IRUN+1)/32 · 0.325 V / R_sense / √2. The driver stays OFF until CHOPCONF (0x6C) has TOFF ≠ 0 (e.g. 0x000100C3) - the usual first bug. DRV_ENN high disables. VS 8–60 V, up to 4.4 A RMS with external MOSFETs.",
    build(c) { const vm = c.n("VS"), gn = c.n("GND"); const S = c.supply("VCC_IO", "GND", { vmin: 3.0, vmax: 5.5, vop: 5.25, iq: 2e-3, vnom: 3.3 }); const R = new Int32Array(128); let last = 0, x = 0, v = 0, t0 = 0, status = 0;
      R[0x00] = 0x8; R[0x0b] = 0; R[0x10] = 0x00071f03; R[0x6c] = 0x10410150 & ~0xf;
      const fclk = () => c.num("fclk", 12) * 1e6, vel = () => (R[0x27] >>> 0) * fclk() / 16777216, acc = (k) => Math.max(1, (R[k] >>> 0)) * fclk() * fclk() / 2199023255552;
      const enabled = (xx) => (R[0x6c] & 0xf) !== 0 && S.ok && c.sim.v(vm, xx) - c.sim.v(gn, xx) > 8 && !(c.has("DRV_ENN") && c.v("DRV_ENN") > 1.5);
      const ramp = (dt) => { const mode = R[0x20] & 3; if (mode === 3) { v = 0; return; } let tgtV; if (mode === 1) tgtV = vel(); else if (mode === 2) tgtV = -vel(); else { const d = R[0x2d] - x, a = acc(0x28), stopD = v * v / (2 * a); tgtV = Math.abs(d) < 0.5 ? 0 : (Math.sign(d) * (Math.abs(d) <= stopD + Math.abs(v) * dt ? Math.max(0, Math.sqrt(2 * a * Math.abs(d))) : vel())); if (Math.abs(d) < 0.5) { x = R[0x2d]; v = 0; return; } }
        const a = Math.abs(tgtV) < Math.abs(v) ? acc(0x28) : acc(0x26); const dv = clamp(tgtV - v, -a * dt, a * dt); v += dv; x += v * dt; if (mode === 0 && Math.sign(R[0x2d] - x) !== Math.sign(R[0x2d] - (x - v * dt)) ) { x = R[0x2d]; v = 0; } };
      let pend = 0;
      B.spiDev(c, S, { sck: "SCK", mosi: "SDI", miso: "SDO", cs: "CSN", modes: [3], fmax: 4e6, tol5: true, api: { *session() { for (;;) { R[0x21] = Math.round(x); R[0x22] = Math.round(v / (fclk() / 16777216)); R[0x35] = (Math.round(x) === R[0x2d] ? 0x200 : 0) | (v === 0 ? 0x400 : 0); status = (R[0x35] & 0x200 ? 0x20 : 0) | (v === 0 ? 0x08 : 0);
            const val = R[pend & 0x7f] >>> 0, o5 = [status, (val >>> 24) & 0xff, (val >>> 16) & 0xff, (val >>> 8) & 0xff, val & 0xff], b = []; for (let i = 0; i < 5; i++) b.push(yield o5[i]);
            const a = b[0] & 0x7f, d = ((b[1] << 24) | (b[2] << 16) | (b[3] << 8) | b[4]) | 0; if (b[0] & 0x80) { if (a === 0x21) x = d; else if (a === 0x01) R[1] &= ~d; else R[a] = d; if (a === 0x6c && !(d & 0xf)) c.warn("toff", "CHOPCONF TOFF = 0: the driver stage is disabled", "info"); } pend = a; } } } });
      const outs = ["OA1", "OA2", "OB1", "OB2"].map((p) => c.add(new C.Drive(c.n(p), gn, { Ron: 0.1, V: 0, on: false }))); let u = [0, 0], ig = [0, 0], en = false;
      c.accept((xx, dt) => { S.read(xx); en = enabled(xx); if (en && dt > 0) ramp(dt); const Vm = c.sim.v(vm, xx) - c.sim.v(gn, xx), gs = (R[0x0b] & 0xff) || 256, irun = ((R[0x10] >> 8) & 31) + 1, ihold = ((R[0x10]) & 31) + 1; const Ipk = gs / 256 * (v === 0 ? ihold : irun) / 32 * 0.325 / c.num("Rs", 0.075);
        const ang = Math.PI / 4 + x * (Math.PI / 2) / 256, tgt = [Ipk * Math.cos(ang), Ipk * Math.sin(ang)]; c.rt.target = tgt; c.rt.pos = x;
        outs.forEach((d) => d.set(en)); if (!en) { u = [0, 0]; ig = [0, 0]; return; } const kp = 0.5 * Vm / Math.max(Ipk, 0.05), ki = kp * 3000;
        for (let j = 0; j < 2; j++) { const iA = outs[2 * j].cur(c.sim), e = tgt[j] - iA; ig[j] = clamp(ig[j] + ki * e * dt, -Vm, Vm); u[j] = clamp(kp * e + ig[j], -Vm, Vm); outs[2 * j].V = Vm / 2 + u[j] / 2; outs[2 * j + 1].V = Vm / 2 - u[j] / 2; } });
      c.event((t) => (en && (v !== 0 || ((R[0x20] & 3) === 0 && Math.round(x) !== R[0x2d]) || (R[0x20] & 3) === 1 || (R[0x20] & 3) === 2) ? t + Math.min(5e-4, Math.abs(v) > 1 ? 32 / Math.abs(v) : 5e-4) : Infinity));
      c.rt.readout = () => [en ? `XACTUAL ${Math.round(x)} · ${(v / 51200 * 60).toFixed(1)} rpm` : (R[0x6c] & 0xf) ? "driver off (DRV_ENN or VS)" : "driver off (CHOPCONF TOFF = 0)"]; void last; void t0; } });

  FS.CircCom = { capBetween, resBetween };
})(FS);
if (typeof module !== "undefined") module.exports = FS;
