/* Copyright (c) 2026 Ryan Liu. All rights reserved. Multiphysics Studio Student - proprietary; see LICENSE.md.
   Copying, redistributing or reselling this file or the app is prohibited without written permission. */
/* circpy.js - custom Circuit Lab components written in Python (the MicroPython subset of mpy.js).
   A component file declares NAME, PINS, optional SETTINGS / INPUTS / GROUND / STEP / DESC / I2C_ADDRESS, and an
   update(p) function that runs after every accepted time step: it reads pin voltages and sets what the part does
   (drive a pin to a voltage through a resistance, sink a current, put a resistor or switch between two pins), shows a
   readout and raises warnings. Optional i2c_read / i2c_write or spi_begin / spi_transfer make it a bus device that
   microcontroller programs talk to. Parts are kept in the device's "My parts" library and copied into every circuit
   that uses them, so shared circuits and class packs carry their parts along. */
var FS = (typeof FS !== "undefined") ? FS : {};
(function (FS) {
  "use strict";
  const C = FS.Circuit, P = FS.CircParts, B = FS.CircBus, fmtSI = P.fmtSI;
  const STORE = "fsm.circ.myparts", CAT = "My parts", MAXPINS = 24;
  const T = () => FS.MPy._t;
  const store = { get() { try { return JSON.parse(localStorage.getItem(STORE) || "[]"); } catch (e) { return []; } }, set(v) { try { localStorage.setItem(STORE, JSON.stringify(v)); } catch (e) { /* storage full */ } } };

  /* ---------------------------------------------------------------- running Python without a board */
  function machine(o = {}) { return { clock: 0, lim: o.budget || 300000, irq: [], cost: { py: 1, dw: { py: 1 }, ar: { py: 1 } }, sync: () => false, usbWrite: (s) => { if (o.out) o.out(String(s)); }, serialIn: [], sim: o.sim || { TA: 25 }, bd: {}, mods: o.mods || {}, key: "PART", name: "component",
    pin: () => { throw new Error("OSError: a component has no machine pins: use p.v(), p.read() and p.drive()"); }, rand: Math.random }; }
  class PyError extends Error { constructor(msg, line) { super(msg); this.line = line; } }
  function pyMsg(e, rt) { if (e instanceof PyError) return e; const t = T(); let msg = e && (e.pyMsg || e.message) ? String(e.pyMsg || e.message) : String(e), line = (e && e.line) || (rt && rt.ln ? rt.ln() : 0);
    if (e instanceof t.PyExc) { const m = /\n([^\n]+)$/.exec(msg); msg = m ? m[1] : msg || (e.cls && e.cls.name) || "error"; }
    msg = msg.replace(/^Traceback[\s\S]*?\n(?=\w+Error)/, "").replace(/^line \d+: /, ""); return new PyError(line ? `line ${line}: ${msg}` : msg, line); }
  function drain(gen, m, rt, what) { m.clock = 0; try { let r = gen.next(); while (!r.done) { if (m.clock > m.lim) throw new PyError(`${what} took too long: is there an endless loop? (update() must return quickly)`, rt && rt.ln ? rt.ln() : 0); r = gen.next(); } return r.value; } catch (e) { throw pyMsg(e, rt); } }
  const callPy = (fn, args, m, rt, what) => drain(T().call(fn, args, null), m, rt, what);
  /* run the file's top level: returns { rt, m, g } with the module's globals */
  function load(code, o = {}) { let prog; try { prog = FS.MPy.compile(code); } catch (e) { throw pyMsg(e); } const m = machine(o), gen = prog.start(m); drain(gen, m, gen.rt, "the file"); return { rt: gen.rt, m, g: gen.rt.$g }; }
  const pyNum = (x) => (typeof x === "number" ? x : T().num(x));
  const toJS = (x) => { const t = T(); if (x == null) return null; if (typeof x === "number" || typeof x === "string" || typeof x === "boolean") return x; if (t.isF(x)) return x.v; if (typeof x === "bigint") return Number(x);
    if (x instanceof t.Dict) { const o = {}; for (const [, [k, v]] of x.m) o[String(k)] = toJS(v); return o; } if (Array.isArray(x)) return x.map(toJS); return x; };
  const toPy = (v) => (typeof v === "number" ? (Number.isInteger(v) ? v : T().F(v)) : v);

  /* ---------------------------------------------------------------- reading a component file */
  const slug = (s) => String(s).toUpperCase().replace(/[^A-Z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 24) || "PART";
  function parseDef(code) {
    const L = load(code), g = L.g, get = (k) => (k in g ? toJS(g[k]) : undefined), errs = [];
    const name = String(get("NAME") || "").trim(); if (!name) errs.push("set NAME = \"…\" (the part's name)");
    let pins = get("PINS"); if (!Array.isArray(pins) || !pins.length) { errs.push("set PINS = [\"IN\", \"OUT\", …] (a list of pin names)"); pins = []; }
    pins = pins.map((p) => String(p).trim()); const bad = pins.filter((p) => !/^[A-Za-z0-9+\-_.]{1,10}$/.test(p)); if (bad.length) errs.push(`pin names must be 1–10 letters, digits, + - _ or . (${bad.join(", ")})`);
    if (new Set(pins).size !== pins.length) errs.push("two pins have the same name"); if (pins.length > MAXPINS) errs.push(`at most ${MAXPINS} pins`);
    const ground = get("GROUND"); if (ground != null && !pins.includes(String(ground))) errs.push(`GROUND = "${ground}" is not one of the PINS`);
    const settings = [], inputs = []; const S = get("SETTINGS"), I = get("INPUTS");
    if (S != null) { if (typeof S !== "object" || Array.isArray(S)) errs.push("SETTINGS must be a dict, e.g. {\"gain\": 2.0}"); else for (const [k, v] of Object.entries(S)) { const val = Array.isArray(v) ? v[0] : v, unit = Array.isArray(v) && v[1] != null ? String(v[1]) : ""; if (typeof val !== "number") errs.push(`SETTINGS["${k}"] must be a number`); else settings.push({ k, label: k.replace(/_/g, " "), unit, def: String(val) }); } }
    if (I != null) { if (typeof I !== "object" || Array.isArray(I)) errs.push("INPUTS must be a dict, e.g. {\"temp\": (25, -40, 125, \"°C\")}"); else for (const [k, v] of Object.entries(I)) { if (!Array.isArray(v) || v.length < 3 || v.slice(0, 3).some((x) => typeof x !== "number") || !(v[2] > v[1])) { errs.push(`INPUTS["${k}"] must be (start, min, max) or (start, min, max, "unit") with max > min`); continue; }
      inputs.push({ k, label: k.replace(/_/g, " "), unit: v[3] != null ? String(v[3]) : "", def: String(v[0]), env: true, min: v[1], max: v[2], step: Math.abs(v[2] - v[1]) <= 2 ? 0.001 : Math.abs(v[2] - v[1]) <= 200 ? 0.01 : 1 }); } }
    if (settings.some((s) => inputs.some((i) => i.k === s.k))) errs.push("a SETTINGS name is also used in INPUTS");
    const fn = (k) => k in g && typeof g[k] === "function" || (g[k] && typeof g[k] === "object" && g[k].py);
    if (!("update" in g)) errs.push("define update(p): it runs every time step");
    const i2c = get("I2C_ADDRESS"); const vccPin = pins.find((p) => /^(VCC|VDD|V\+|3V3|5V|VIN)$/i.test(p));
    if (i2c != null) { if (typeof i2c !== "number" || i2c < 0x08 || i2c > 0x77) errs.push("I2C_ADDRESS must be 0x08…0x77"); if (!pins.includes("SDA") || !pins.includes("SCL")) errs.push("an I2C part needs pins named SDA and SCL"); if (!vccPin) errs.push("an I2C part needs a supply pin named VCC (or VDD, 3V3, 5V)"); if (!("i2c_read" in g)) errs.push("an I2C part needs i2c_read(register)"); }
    const spi = "spi_transfer" in g; if (spi) { for (const q of ["SCK", "MOSI", "MISO", "CS"]) if (!pins.includes(q)) errs.push(`an SPI part needs a pin named ${q}`); if (!vccPin) errs.push("an SPI part needs a supply pin named VCC (or VDD, 3V3, 5V)"); }
    const step = get("STEP"); if (step != null && !(typeof step === "number" && step >= 1e-7 && step <= 1)) errs.push("STEP must be between 1e-7 and 1 second");
    void fn; if (errs.length) throw new PyError(errs.join("\n"), 0);
    return { name, id: "MY_" + slug(name), pins, ground: ground != null ? String(ground) : null, settings, inputs, i2c: i2c != null ? i2c : null, spi, vccPin, step: step || 1e-3, desc: String(get("DESC") || "Custom part written in Python.") };
  }

  /* ---------------------------------------------------------------- building a component in a circuit */
  function build(c, code) {
    const prints = [], D = parseDef(code), sim = c.sim, ref = D.ground ? c.n(D.ground) : 0, L = load(code, { sim, out: (s) => { const t = s.replace(/\n$/, ""); if (t) prints.push(t); if (prints.length > 3) prints.shift(); } }), g = L.g;
    let readout = [], err = null, dt = 0, x0 = null; const warned = new Set();
    const pinNode = (name) => { name = String(name); if (!D.pins.includes(name)) throw new PyError(`ValueError: "${name}" is not one of the PINS ${JSON.stringify(D.pins)}`, L.rt.ln()); return c.n(name); };
    const out = {}, src = {}, pair = {};
    for (const p of D.pins) { if (p === D.ground) continue; const n = c.n(p); out[p] = c.add(new C.Drive(n, ref, { Ron: 10, V: 0, on: false, id: c.id + "." + p + ".drv" })); src[p] = { I: 0 }; const s = src[p]; c.add(new C.ISource(n, ref, () => s.I, { id: c.id + "." + p + ".i" })); c.add(new C.Resistor(n, ref, 1e9, { id: c.id + "." + p + ".in" })); }
    const pairOf = (a, b) => { const na = pinNode(a), nb = pinNode(b); if (a === b) throw new PyError("ValueError: the two pins must differ", L.rt.ln()); const k = [a, b].sort().join("|"); if (!pair[k]) throw new PyError(`ValueError: no element between ${a} and ${b}`, L.rt.ln()); void na; void nb; return pair[k]; };
    for (let i = 0; i < D.pins.length; i++) for (let j = i + 1; j < D.pins.length; j++) { const a = D.pins[i], b = D.pins[j]; pair[[a, b].sort().join("|")] = c.add(new C.Switch(c.n(a), c.n(b), { Ron: 1, Roff: 1e12, id: c.id + "." + a + "-" + b })); }
    let xNow = null; const v = (pin) => (c.sim.v(pinNode(pin), xNow) - (ref ? c.sim.v(ref, xNow) : 0));
    const fnum = (x, what) => { const y = pyNum(x); if (!isFinite(y)) throw new PyError(`ValueError: ${what} is not a finite number`, L.rt.ln()); return y; };
    const api = {
      get t() { return T().F(c.sim.t); }, get dt() { return T().F(dt); }, get ref() { return c.id; },
      v: (a, b) => T().F(v(a) - (b != null ? v(b) : 0)),
      read: (pin, th) => (v(pin) > (th != null ? fnum(th, "threshold") : 1.5) ? 1 : 0),
      drive: Object.assign((pin, volts, kw) => { kw = kw || {}; let ohms = kw.ohms != null ? kw.ohms : null; if (volts && typeof volts === "object" && !T().isF(volts)) volts = undefined; const d = out[String(pin)]; pinNode(pin); if (!d) throw new PyError(`ValueError: ${pin} is the GROUND pin`, L.rt.ln());
        const V = fnum(volts, "volts"), R = ohms != null ? Math.max(fnum(ohms, "ohms"), 1e-3) : 10; if (d.Ron !== R) { d.Ron = R; c.sim.dirty = true; } d.set(true, V); return null; }, { kw: true }),
      release: (pin) => { const d = out[String(pin)]; pinNode(pin); if (d) d.set(false); return null; },
      sink: (pin, amps) => { pinNode(pin); const s = src[String(pin)]; if (!s) throw new PyError(`ValueError: ${pin} is the GROUND pin`, L.rt.ln()); s.I = fnum(amps, "amps"); return null; },
      current: (pin) => { const d = out[String(pin)]; pinNode(pin); return T().F(d && d.on ? d.cur(c.sim) : 0); },
      resistor: (a, b, ohms) => { const s = pairOf(a, b); if (ohms == null || pyNum(ohms) <= 0 || pyNum(ohms) >= 1e12) { if (s.on) s.set(false); } else { const R = Math.max(fnum(ohms, "ohms"), 1e-3); if (s.Ron !== R) { s.Ron = R; c.sim.dirty = true; } s.set(true); } return null; },
      switch: (a, b, closed) => { const s = pairOf(a, b); const on = !!(T().isF(closed) ? closed.v : closed); if (on && s.Ron !== 0.05) { s.Ron = 0.05; c.sim.dirty = true; } s.set(on); return null; },
      setting: (k) => { k = String(k); if (!D.settings.some((s) => s.k === k)) throw new PyError(`KeyError: no setting "${k}" in SETTINGS`, L.rt.ln()); return toPy(c.num(k, +D.settings.find((s) => s.k === k).def)); },
      input: (k) => { k = String(k); if (!D.inputs.some((s) => s.k === k)) throw new PyError(`KeyError: no input "${k}" in INPUTS`, L.rt.ln()); return toPy(c.num(k, +D.inputs.find((s) => s.k === k).def)); },
      readout: (...a) => { readout = a.map((x) => T().str(x)); return null; },
      warn: (text, level) => { const k = "u" + T().str(text).slice(0, 40); const lv = level === "danger" || level === "info" ? level : "warn"; c.warn(k, T().str(text), lv); return null; },
    };
    const P_ = { $mod: api, $native: "module", $repr: () => `<part ${c.id}>`, name: c.id };
    const fail = (e) => { if (err) return; err = e instanceof PyError ? e : pyMsg(e, L.rt); c.warn("py", `Python error, the part stopped: ${err.message}`, "danger"); };
    const run = (fname, args, what) => { if (err || !(fname in g)) return null; try { return callPy(g[fname], args, L.m, L.rt, what); } catch (e) { fail(e); return null; } };
    c.accept((x, h) => { if (err) return; xNow = x; dt = h || 0; run("update", [P_], "update()"); xNow = null; });
    c.event((t) => t + D.step);
    if ("setup" in g) c.pre(() => { if (!c.rt.didSetup) { c.rt.didSetup = true; run("setup", [P_], "setup()"); } });
    c.rt.env = () => { c.sim.dirty = true; }; for (const s of D.settings) c.live(s.k);
    // bus devices
    if (D.i2c != null || D.spi) { const S = c.supply(D.vccPin, D.ground || null, { vmin: 1.6, vmax: 6, vop: 5.5, vnom: 3.3 }); c.accept((x) => { S.read(x); });
      const byte = (r) => { const y = r == null ? 0xff : Math.round(pyNum(r)); return ((y % 256) + 256) % 256; };
      if (D.i2c != null) B.i2cRegs(c, S, { addr: D.i2c, fam: P.FAM.CMOS, tol5: true, fmax: 1e6, rd: (reg) => byte(run("i2c_read", [reg], "i2c_read()")), wr: (reg, val) => { run("i2c_write", [reg, val], "i2c_write()"); } });
      if (D.spi) B.spiDev(c, S, { cs: "CS", sck: "SCK", mosi: "MOSI", miso: "MISO", fam: P.FAM.CMOS, tol5: true, fmax: 10e6, modes: [0, 1, 2, 3], api: { *session() { let o = "spi_begin" in g ? byte(run("spi_begin", [], "spi_begin()")) : 0; for (;;) { const b = yield o; o = byte(run("spi_transfer", [b], "spi_transfer()")); } } } }); }
    c.rt.pyError = () => (err ? err.message : null);
    c.rt.readout = () => (err ? ["⚠ " + err.message.split("\n")[0]] : readout.length ? readout : prints.length ? prints.slice(-2) : []);
    void x0; void warned; void fmtSI;
  }

  /* ---------------------------------------------------------------- library of custom parts */
  const CODE = {};   // id -> code of the registered definition
  function register(code, o = {}) { const D = parseDef(code);
    if (P.LIB[D.id] && !P.LIB[D.id].custom && !o.force) throw new PyError(`the name "${D.name}" clashes with a built-in part: choose another NAME`, 0);
    const i = P.ORDER.indexOf(D.id); if (i >= 0) P.ORDER.splice(i, 1); CODE[D.id] = code;
    P.def({ id: D.id, name: D.name, cat: CAT, sym: "IC", fid: "Model", custom: true, pins: D.pins.slice(), desc: D.desc + (D.i2c != null ? ` I2C address 0x${D.i2c.toString(16).toUpperCase()}.` : "") + (D.spi ? " SPI device (CS, SCK, MOSI, MISO)." : ""),
      props: [...D.settings, ...D.inputs], build(c) { build(c, CODE[D.id]); } });
    return D; }
  function unregister(id) { if (!P.LIB[id] || !P.LIB[id].custom) return; delete P.LIB[id]; delete CODE[id]; const i = P.ORDER.indexOf(id); if (i >= 0) P.ORDER.splice(i, 1); }
  const CP = FS.CircPy = {
    CAT, PyError, parseDef, register, unregister, code: (id) => CODE[id], isCustom: (id) => !!(P.LIB[id] && P.LIB[id].custom),
    /* the device library */
    list: () => store.get(),
    save(code, oldId) { const D = parseDef(code); const L = store.get().filter((q) => q.id !== D.id && q.id !== oldId); if (oldId && oldId !== D.id) unregister(oldId); L.push({ id: D.id, name: D.name, code, saved: Date.now() }); store.set(L); register(code); return D; },
    remove(id) { store.set(store.get().filter((q) => q.id !== id)); unregister(id); },
    loadStore() { const bad = []; for (const q of store.get()) { try { register(q.code); } catch (e) { bad.push(q.name + ": " + e.message); } } return bad; },
    /* circuits carry the code of the custom parts they use */
    embed(proj) { if (!proj || !proj.parts) return proj; const m = {}; for (const p of proj.parts) if (CODE[p.type]) m[p.type] = CODE[p.type]; if (Object.keys(m).length) proj.myParts = m; else delete proj.myParts; return proj; },
    adopt(proj) { const bad = []; if (proj && proj.myParts && typeof proj.myParts === "object") for (const [id, code] of Object.entries(proj.myParts)) { if (typeof code !== "string" || code.length > 200000) continue; if (CODE[id] === code) continue; try { register(code); } catch (e) { bad.push(id + ": " + e.message); } } return bad; },
    TEMPLATES: {
      comparator: { title: "Window comparator (analog)", code: `# Window comparator: OUT is high while IN is between two levels
NAME = "Window comparator"
DESC = "OUT goes to VCC while IN is between the low and high levels."
PINS = ["VCC", "GND", "IN", "OUT"]      # left side, then right side
GROUND = "GND"                          # voltages are measured from this pin
SETTINGS = {"low": (1.0, "V"), "high": (2.0, "V")}

def update(p):
    vin = p.v("IN")
    inside = p.setting("low") < vin < p.setting("high")
    p.drive("OUT", p.v("VCC") if inside else 0, ohms=50)
    p.readout("IN %.2f V -> %s" % (vin, "inside" if inside else "outside"))
    if vin > p.v("VCC") + 0.3:
        p.warn("IN is above VCC")
` },
      sensor: { title: "Temperature sensor with I2C", code: `# A digital thermometer that a microcontroller reads over I2C
NAME = "My I2C thermometer"
PINS = ["VCC", "GND", "SDA", "SCL"]
GROUND = "GND"
I2C_ADDRESS = 0x48
INPUTS = {"temp": (25, -40, 125, "°C")}  # slider: (start, min, max, unit)

def update(p):
    p.readout("%.1f °C" % p.input("temp"))
    global reading
    reading = int(round(p.input("temp") * 16))   # 1/16 °C per count

reading = 400
config = 0

def i2c_read(reg):
    # register 0: temperature high byte, 1: low byte, 2: config
    if reg == 0:
        return (reading >> 8) & 0xFF
    if reg == 1:
        return reading & 0xFF
    if reg == 2:
        return config
    return 0xFF

def i2c_write(reg, value):
    global config
    if reg == 2:
        config = value
` },
      ledDriver: { title: "Constant-current LED driver", code: `# Sinks a set current from the LED pin while EN is high
NAME = "CC LED driver"
PINS = ["EN", "GND", "LED"]
GROUND = "GND"
SETTINGS = {"current": (0.02, "A")}

def update(p):
    on = p.read("EN", 1.5)
    room = p.v("LED")                  # it needs about 0.4 V to regulate
    i = p.setting("current") * min(1, max(0, room / 0.4)) if on else 0
    p.sink("LED", i)
    p.readout("%.1f mA" % (i * 1000))
` },
      blank: { title: "Blank part", code: `NAME = "My part"
PINS = ["IN", "GND", "OUT"]
GROUND = "GND"
SETTINGS = {}          # e.g. {"gain": 2.0} or {"gain": (2.0, "×")}
INPUTS = {}            # e.g. {"light": (100, 0, 1000, "lux")}

def update(p):
    # p.v(pin)  p.read(pin)  p.drive(pin, volts, ohms=10)  p.release(pin)
    # p.sink(pin, amps)  p.resistor(a, b, ohms)  p.switch(a, b, closed)
    # p.setting(name)  p.input(name)  p.readout(text)  p.warn(text)  p.t  p.dt
    p.drive("OUT", p.v("IN") * 2)
` },
    },
  };
})(FS);
if (typeof module !== "undefined") module.exports = FS;
