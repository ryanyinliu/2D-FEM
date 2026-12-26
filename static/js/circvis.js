/* Copyright (c) 2026 Ryan Liu. All rights reserved. Multiphysics Studio Student - proprietary; see LICENSE.md.
   Copying, redistributing or reselling this file or the app is prohibited without written permission. */
/* Circuit Lab: what every part shows on the drawing.
     sense(d, p, r)          the physical quantity a part feels right now, as text ("22.0 °C · 45 %RH", "pitch 10°", "target 50 cm")
     lines(d, p, r, sim)     the live text under a part: what it senses, then what it does electrically
     glyph(g, d, p, r, ...)  a small moving picture inside boxed sensors and inputs: thermometer, tilting board, magnet, water, knob...
   Pure text functions work without a canvas (tests). */
(function (FS) {
  "use strict";
  const V = {}; FS.CircVis = V; const D2R = Math.PI / 180;
  const base = (d) => d.gen || d.id, yes = (v) => v === true || v === "true";
  const prop = (d, p, k) => { const q = d.props.find((x) => x.k === k), v = p.props && p.props[k] != null && p.props[k] !== "" ? p.props[k] : q && q.def; return v; };
  const num = (d, p, k, z = 0) => { const v = FS.CircParts.parseSI(String(prop(d, p, k))); return isFinite(v) ? v : z; };
  const has = (d, k) => d.props.some((q) => q.k === k && q.env);
  const fx = (v, n = 1) => String(+v.toFixed(n));
  const yawOf = (d, p, r) => (r && r.heading ? r.heading() : ((num(d, p, "yaw") % 360) + 360) % 360);

  /* ---- text: the physical input */
  const TXT = {
    T: (v) => v.toFixed(1) + " °C", rh: (v) => fx(v) + " %RH", alt: (v) => `altitude ${fx(v)} m`, depth: (v) => `depth ${fx(v)} m`, pitch: (v) => `pitch ${fx(v)}°`, roll: (v) => `roll ${fx(v)}°`,
    wx: (v) => v && `ω_x ${fx(v)}°/s`, wy: (v) => v && `ω_y ${fx(v)}°/s`, wz: (v) => v && `ω_z ${fx(v)}°/s`, shake: (v) => v && `shaking ${fx(v, 2)} g`, B: (v) => `field ${fx(v)} G`, kg: (v) => `${fx(v, 3)} kg on it`, lux: (v) => `${fx(v)} lux`,
    F: (v) => `pressed with ${fx(v, 2)} N`, ppm: (v) => `gas ${fx(v)} ppm`, fl: (v) => `flame ${fx(v)} %`, wet: (v) => `${fx(v)} % wet`, m: (v) => `moisture ${fx(v)} %`, dB: (v) => `sound ${fx(v)} dB`, lvl: (v) => `water ${fx(v)} cm`, load: (v) => v && `load ${fx(v, 3)} N·m`, I: (v) => `pack ${fx(v, 2)} A` };
  V.sense = function (d, p, r) { const id = base(d), out = [], pr = (k) => num(d, p, k), b = (k) => yes(prop(d, p, k));
    if (id === "PIR") return b("motion") ? "someone is moving" : "nobody moving";
    if (id === "JOY") return `X ${fx(pr("x"))} % · Y ${fx(pr("y"))} %${b("sw") ? " · pressed" : ""}`;
    if (id === "BQ76920") return `${[1, 2, 3, 4, 5].map((k) => fx(pr("c" + k), 2)).join(" / ")} V · ${TXT.I(pr("I"))} · ${TXT.T(pr("T"))}`;
    if (id === "VS1838B") { const k = prop(d, p, "key"); return k && k !== "none" ? `remote key ${k}` : "no remote key"; }
    if (id === "MAX6675" && b("open")) return "thermocouple unplugged";
    if (id === "W5500") return b("cable") ? "cable plugged in" : "cable unplugged"; if (id === "CP2102N") return b("usb") ? "USB plugged in" : "USB unplugged";
    if (id === "REED") return b("on") ? "magnet near" : "no magnet"; if (id === "ARMMOTOR") return b("hold") ? "hand holding the arm" : "";
    if (/^(COINGATE|COINPED|PSU|LIPO|POT|KY040|ENC|SLOTENC|LCD_I2C|SW|BTN|SPDT|LIMIT|ACS7)/.test(id)) return "";   // drawn on the part, or already in its live text
    if (has(d, "ang")) return r && r.angle ? "" : `${id === "FLEX" ? "bent" : id === "TILT" ? "tilted" : "magnet at"} ${fx(pr("ang"))}°`;
    if (has(d, "d")) { const u = d.props.find((q) => q.k === "d").unit; return `target ${fx(pr("d"))} ${u}${id === "TCRT5000" ? ", " + prop(d, p, "surf") : ""}`; }
    const imu = has(d, "pitch");
    for (const q of d.props) { if (!q.env || q.bool || q.opts || (imu && q.k === "T")) continue; if (q.k === "yaw") { out.push(`yaw ${fx(yawOf(d, p, r))}°`); continue; } const f = TXT[q.k]; if (f) { const t = f(pr(q.k)); if (t) out.push(t); } else if (d.custom) out.push(`${q.label || q.k} ${fx(pr(q.k), 3)}${q.unit ? " " + q.unit : ""}`); }
    return out.join(" · "); };

  /* ---- text: electrical state of parts that report none themselves: the level of each wired output (or signal) pin */
  const OUTS = /^(\d?Y\d?|Q[A-H]?N?|\dQ|OUT[A-Z0-9]*|HO|LO|G[HL][A-C1-2]|VO|[XYZ]OUT|DRAIN\d|A\d|B\d|VR[XY]|[+])$/;
  V.pinsText = function (d, p, sim) { if (!sim) return ""; const dig = /^(Logic ICs|Gate drivers|Motor drivers|Bus ICs)$/.test(d.cat), t = [];
    let sup = 0; for (const n of Object.values(p.pins || {})) { const v = n ? sim.netV(n) : NaN; if (isFinite(v)) sup = Math.max(sup, v); }
    for (const k of d.pins) { const n = p.pins[k]; if (!n || !OUTS.test(k)) continue; const v = sim.netV(n); if (!isFinite(v)) continue; t.push(dig ? `${k} ${v > sup / 2 && v > 0.5 ? "high" : "low"}` : `${k} ${v.toFixed(2)} V`); if (t.length >= 4) break; }
    return t.join(" · "); };
  /* numbers as people read them: no negative zero, a real minus sign */
  V.neat = (t) => String(t).replace(/(^|[^\w.)-])-(0(?:\.0+)?)(?![\d.])/g, "$1$2").replace(/(^|[\s(=~≈·,])-(?=\d)/g, "$1−");
  V.lines = function (d, p, r, sim) { let ro = []; if (r && r.readout) { try { ro = r.readout().filter(Boolean).map(String); } catch (e) { ro = []; } }
    if (r && !ro.length && d.cat !== "Microcontrollers") { const t = V.pinsText(d, p, sim); if (t) ro = [t]; }
    let s = V.sense(d, p, r); if (s && ro.length) { const a = ro[0]; if (/hPa|mbar/.test(a) && /°C/.test(a)) s = s.split(" · ").filter((q) => !/°C|%RH/.test(q)).join(" · "); if ((/^-?[\d.]+ °C$/.test(s) && /^\S+ °C/.test(a) && !/last/.test(a)) || (/^target/.test(s) && a.startsWith(s))) s = ""; }   // the live text already says it
    return s ? [s, ...ro] : ro; };

  /* ---- pictures */
  const KIND = { TMP117: "temp", DS18B20: "temp", LM35: "temp", MAX6675: "temp", BQ76920: "temp", BME280: "temp", BMP390: "temp", MS5837: "water", ADXL335: "imu", MPU6050: "imu", ICM42688: "imu", BMI270: "imu", LSM6DSOX: "imu", ADXL345: "imu", BNO085: "imu", LIS3MDL: "compass",
    AS5600: "magnet", AS5048A: "magnet", MT6701: "magnet", ENC: "disc", SLOTENC: "disc", KY040: "knob", JOY: "stick", HCSR04: "range", VL53L1X: "range", VL53L5CX: "range", TCRT5000: "range", PIR: "person", A3144: "field", SS49E: "field", LOADCELL: "weight", "ACS712-05B": "amps", "ACS723-05AB": "amps",
    MQ2: "gas", FLAME: "flame", RAIN: "rain", SOIL: "soil", MAX4466: "sound", VS1838B: "remote" };
  V.kind = (d) => KIND[base(d)] || null;
  /* heat colour, -10 °C blue … 25 °C green … 80 °C red */
  V.heat = (T) => { const f = Math.max(0, Math.min(1, (T + 10) / 90)); return `hsl(${Math.round(215 - 215 * f)}, 75%, 45%)`; };
  V.glyph = function (g, d, p, r, x, y, w, h, Z, dark, time) { const kind = KIND[base(d)]; if (!kind || h < 24) return false;
    const n = d.pins.length, nl = Math.ceil(n / 2), len = (a) => 6 + 5.3 * a.reduce((m, s) => Math.max(m, s.length), 0), L = len(d.pins.slice(0, nl)), Rr = len(d.pins.slice(nl)), free = w / Z - L - Rr;
    const top = 14, R = Math.max(8, Math.min(free / 2, (h / Z - top - 4) / 2, 20)), cx = x + (L + free / 2) * Z, cy = y + (top + (h / Z - top - 4) / 2) * Z, pr = (k) => num(d, p, k);
    const ink = dark ? "#cfd8dc" : "#455a64", hot = "#fb8c00", water = "#29b6f6", soft = dark ? "#37474f" : "#dfe6ea";
    g.save(); g.translate(cx, cy); g.scale(R * Z / 16, R * Z / 16); g.lineWidth = 1.6; g.strokeStyle = ink; g.fillStyle = ink; g.lineCap = "round"; g.lineJoin = "round";
    const ln = (...a) => { g.beginPath(); for (let i = 0; i < a.length; i += 2) g[i ? "lineTo" : "moveTo"](a[i], a[i + 1]); g.stroke(); }, disc = (a, b, q, f, s) => { g.beginPath(); g.arc(a, b, q, 0, 7); if (f) { g.fillStyle = f; g.fill(); } if (s) { g.strokeStyle = s; g.stroke(); } };
    const word = (t, a, b, s = 7, c = ink) => { if (s * R * Z / 16 < 5) return;   // too small to read: the picture alone
      g.fillStyle = c; g.font = `600 ${s}px system-ui, sans-serif`; g.textAlign = "center"; g.fillText(t, a, b); };
    const waves = (a, b, dir, k, c) => { g.save(); g.strokeStyle = c; for (let i = 0; i < 3; i++) { const q = ((i + time * 1.5) % 3) / 3; g.globalAlpha = (1 - q) * k; g.beginPath(); g.arc(a, b, 3 + 11 * q, dir - 0.6, dir + 0.6); g.stroke(); } g.restore(); };
    if (kind === "temp") { const open = base(d) === "MAX6675" && yes(prop(d, p, "open")), T = pr("T"), q = d.props.find((s) => s.k === "T") || {}, lo = q.min != null ? q.min : -40, hi = Math.min(q.max != null ? q.max : 125, 125), f = open ? 0 : Math.max(0, Math.min(1, (T - lo) / (hi - lo))), c = V.heat(T);
      g.beginPath(); g.arc(-8, 10, 5, -0.9, Math.PI + 0.9); g.lineTo(-11, -12); g.arc(-8, -12, 3, Math.PI, 0); g.closePath(); g.fillStyle = dark ? "#102027" : "#fff"; g.fill(); g.stroke(); disc(-8, 10, 3.4, c); g.fillStyle = c; g.fillRect(-9.5, 9 - 19 * f, 3, 19 * f);
      const t = open ? "open" : fx(T, Math.abs(T) < 100 ? 1 : 0); word(t, 6, 1, t.length > 4 ? 7 : 8.5, open ? "#e53935" : c); if (!open) word("°C", 6, 9, 6); if (has(d, "rh")) word(fx(pr("rh"), 0) + "%", 6, -8, 6, water); }
    else if (kind === "imu") { const sh = pr("shake") ? Math.sin(time * 31) * Math.min(3, pr("shake") * 2) : 0, P0 = pr("pitch") * D2R, Q = pr("roll") * D2R, Y = has(d, "yaw") ? -yawOf(d, p, r) * D2R : 0;   // a board in 3D: turned by yaw, pitch and roll, seen from above and in front
      const pt = (a, b, c) => { let X = a, Yv = b * Math.cos(Q) - c * Math.sin(Q), z = b * Math.sin(Q) + c * Math.cos(Q); const x1 = X * Math.cos(P0) - z * Math.sin(P0), z1 = X * Math.sin(P0) + z * Math.cos(P0), x2 = x1 * Math.cos(Y) - Yv * Math.sin(Y), y2 = x1 * Math.sin(Y) + Yv * Math.cos(Y); return [y2 * -1 * 0.94 + x2 * 0.34 + sh, -(z1 * 0.8 + x2 * 0.5 + y2 * 0.18)]; };
      const quad = [pt(13, 8, 0), pt(13, -8, 0), pt(-13, -8, 0), pt(-13, 8, 0)]; g.beginPath(); quad.forEach((q, i) => g[i ? "lineTo" : "moveTo"](...q)); g.closePath(); g.fillStyle = Math.cos(P0) * Math.cos(Q) >= 0 ? "#26a69a" : "#8d6e63"; g.globalAlpha = 0.85; g.fill(); g.globalAlpha = 1; g.stroke();
      const o = pt(0, 0, 0), nose = pt(12, 0, 0), up = pt(0, 0, 11); g.strokeStyle = hot; g.lineWidth = 2; ln(...o, ...nose); disc(...nose, 2, hot); g.strokeStyle = "#1e88e5"; ln(...o, ...up); }
    else if (kind === "compass") { const a = -yawOf(d, p, r) * D2R; disc(0, 0, 14, null, ink); g.save(); g.rotate(a); g.fillStyle = "#e53935"; g.beginPath(); g.moveTo(0, -12); g.lineTo(4, 0); g.lineTo(-4, 0); g.fill(); g.fillStyle = "#90a4ae"; g.beginPath(); g.moveTo(0, 12); g.lineTo(4, 0); g.lineTo(-4, 0); g.fill(); g.restore(); }
    else if (kind === "magnet") { const a = r && r.angle ? r.angle() : pr("ang") * D2R; g.save(); g.rotate(-a); g.beginPath(); g.arc(0, 0, 12, -Math.PI / 2, Math.PI / 2); g.fillStyle = "#e53935"; g.fill(); g.beginPath(); g.arc(0, 0, 12, Math.PI / 2, -Math.PI / 2); g.fillStyle = "#1e88e5"; g.fill(); word("N", 6.5, 2.5, 7, "#fff"); word("S", -6.5, 2.5, 7, "#fff"); g.restore(); g.strokeStyle = ink; g.strokeRect(-3, -3, 6, 6); }
    else if (kind === "disc" || kind === "knob") { const det = kind === "knob", a = det ? pr("det") * 18 * D2R : r && r.turned ? r.turned() : 0, m = det ? 20 : 12; disc(0, 0, 13, soft, ink); g.save(); g.rotate(det ? a : -a); g.strokeStyle = det ? hot : ink; for (let k = 0; k < m; k++) { g.save(); g.rotate(k * 2 * Math.PI / m); g.lineWidth = det ? 1 : 2; g.strokeStyle = !k && !det ? hot : ink; ln(0, -12, 0, det ? -10.5 : -8); g.restore(); } g.lineWidth = 2.4; if (det) { g.strokeStyle = hot; ln(0, -2, 0, -9); } g.restore(); disc(0, 0, det ? 5 : 2.5, det ? (r && r.down && r.down() ? hot : dark ? "#78909c" : "#fff") : ink, ink); }
    else if (kind === "stick") { const X = (pr("x") - 50) / 50, Yy = (pr("y") - 50) / 50, on = yes(prop(d, p, "sw")); disc(0, 0, 14, soft, ink); g.lineWidth = 3; g.strokeStyle = "#78909c"; ln(0, 0, X * 8, -Yy * 8); disc(X * 8, -Yy * 8, on ? 5 : 6, on ? hot : ink); }
    else if (kind === "range") { const q = d.props.find((s) => s.k === "d"), v = pr("d"), f = Math.max(0, Math.min(1, Math.sqrt(v / q.max))), tx = -9 + 22 * f; g.fillRect(-16, -7, 4, 14); if (base(d) === "HCSR04" || r) waves(-11, 0, 0, 0.9, kind === "range" && base(d) !== "HCSR04" ? "#e53935" : "#1e88e5"); g.strokeStyle = hot; g.lineWidth = 3; ln(tx, -9, tx, 9); word(fx(v, v < 10 ? 1 : 0) + " " + q.unit, 1, 16, 6.5); }
    else if (kind === "person") { const on = yes(prop(d, p, "motion")), c = on ? hot : dark ? "#546e7a" : "#b0bec5", s = on ? Math.sin(time * 8) : 0, o = on ? Math.sin(time * 1.6) * 7 : 0; g.strokeStyle = c; g.lineWidth = 2.2; disc(o, -10, 3.2, c); ln(o, -6, o, 3); ln(o, 3, o - 4 * (on ? s : 0.6), 12); ln(o, 3, o + 4 * (on ? s : 0.6), 12); ln(o - 5, -2 + 2 * s, o, -4, o + 5, -2 - 2 * s); }
    else if (kind === "field") { const q = d.props.find((s) => s.k === "B"), B = pr("B"), f = Math.min(1, Math.abs(B) / q.max), o = 9 - 9 * f, c = B >= 0 ? "#1e88e5" : "#e53935"; g.fillStyle = B ? c : soft; g.fillRect(-7, -14 - o * 0.2, 14, 9); word(B >= 0 ? "S" : "N", 0, -7 - o * 0.2, 7, B ? "#fff" : ink); g.strokeStyle = c; g.globalAlpha = 0.25 + 0.75 * f; if (B) for (let k = 0; k < Math.ceil(3 * f); k++) { const a = 4 + 3.6 * k; g.beginPath(); g.ellipse(0, 1, a, 9, 0, 0.35, Math.PI - 0.35); g.stroke(); } g.globalAlpha = 1; g.strokeStyle = ink; g.strokeRect(-4, 10, 8, 4); }
    else if (kind === "weight") { const kg = pr("kg"), q = d.props.find((s) => s.k === "kg"), f = Math.min(1, kg / q.max), dy = 6 * f; g.lineWidth = 3; g.beginPath(); g.moveTo(-15, 2); g.quadraticCurveTo(2, 2, 13, 2 + dy); g.stroke(); g.lineWidth = 1.6; ln(-15, -5, -15, 10); if (kg > 0) { const s = 6 + 7 * Math.sqrt(f); g.fillStyle = hot; g.fillRect(9 - s / 2, 1 + dy - s, s, s); } word(fx(kg, 2) + " kg", 0, 15, 6.5); }
    else if (kind === "amps") { const I = r && r.amps ? r.amps() : pr("iext"), f = Math.max(-1, Math.min(1, I / 5)); g.lineWidth = 2; ln(-14, 0, 14, 0); if (Math.abs(I) > 1e-4) { const s = Math.sign(I), a = (time * 14 * s) % 9; g.fillStyle = hot; for (let k = -1; k <= 1; k++) { const o = k * 9 + a, z = 2.5 + 3 * Math.abs(f); if (Math.abs(o) < 15) { g.beginPath(); g.moveTo(o + z * s, 0); g.lineTo(o - z * s, -z); g.lineTo(o - z * s, z); g.fill(); } } } g.beginPath(); g.arc(0, 0, 9, Math.PI * 1.1, Math.PI * 1.9); g.strokeStyle = "#1e88e5"; g.globalAlpha = 0.2 + 0.8 * Math.abs(f); g.stroke(); }
    else if (kind === "gas") { const f = Math.min(1, Math.sqrt(pr("ppm") / 10000)), m = Math.round(12 * f); for (let k = 0; k < m; k++) { const q = (k * 0.37 + time * 0.25) % 1; g.globalAlpha = 0.8 * (1 - q); disc(-10 + (k * 7.3) % 20 + 2 * Math.sin(time * 2 + k), 10 - 24 * q, 2.4 + 2 * q, "#8d6e63"); } g.globalAlpha = 1; g.strokeStyle = ink; g.strokeRect(-9, 11, 18, 4); if (!m) word("clean", 0, 2, 7); }
    else if (kind === "flame") { const f = pr("fl") / 100; if (f > 0) { const s = (0.45 + 0.6 * f) * (1 + 0.06 * Math.sin(time * 13)); for (const [q, c] of [[1, "#fb8c00"], [0.55, "#ffee58"]]) { const a = 15 * s * q; g.fillStyle = c; g.beginPath(); g.moveTo(0, 12 - 1.75 * a); g.bezierCurveTo(a * 0.9, 12 - a * 0.7, a * 0.7, 12, 0, 12); g.bezierCurveTo(-a * 0.7, 12, -a * 0.9, 12 - a * 0.7, 0, 12 - 1.75 * a); g.fill(); } } else word("no flame", 0, 2, 7); ln(-8, 13, 8, 13); }
    else if (kind === "rain") { const f = pr("wet") / 100; g.strokeStyle = ink; g.strokeRect(-13, 3, 26, 10); g.fillStyle = water; g.fillRect(-13, 3, 26 * f, 10); g.strokeStyle = water; for (let k = 0; k < Math.ceil(6 * f); k++) { const q = (k * 0.41 + time * 1.4) % 1; ln(-11 + k * 4.4, -14 + 14 * q, -11 + k * 4.4, -10.5 + 14 * q); } if (!f) word("dry", 0, -3, 7); }
    else if (kind === "soil") { const f = pr("m") / 100; g.fillStyle = `hsl(25, 45%, ${Math.round(52 - 30 * f)}%)`; g.fillRect(-14, 0, 28, 14); g.fillStyle = water; for (let k = 0; k < Math.round(8 * f); k++) disc(-11 + (k * 9.7) % 23, 4 + (k * 5.3) % 8, 1.5, water); g.strokeStyle = "#43a047"; g.lineWidth = 2; const s = 1 - f; ln(0, 0, 0, -8); ln(0, -8, -6, -13 + 6 * s); ln(0, -8, 6, -13 + 6 * s); }
    else if (kind === "sound") { const f = Math.max(0, Math.min(1, (pr("dB") - 30) / 80)); disc(-11, 0, 4, ink); g.strokeStyle = hot; g.beginPath(); for (let k = 0; k <= 40; k++) { const a = -6 + k * 0.52; g[k ? "lineTo" : "moveTo"](a, 12 * f * Math.sin(k * 0.8 - time * 12) * Math.sin(Math.PI * k / 40)); } g.stroke(); }
    else if (kind === "remote") { const k = prop(d, p, "key"), on = k && k !== "none"; g.strokeStyle = ink; g.strokeRect(4, -10, 9, 20); disc(8.5, -5, 2, on ? "#e53935" : soft); if (on) { waves(3, 0, Math.PI, 1, "#e53935"); word(String(k).slice(0, 5), 0, 17, 6.5); } }
    else if (kind === "water") { const f = Math.min(1, Math.sqrt(pr("depth") / 290)), yS = -12; g.save(); g.beginPath(); g.rect(-14, -14, 28, 28); g.clip(); g.fillStyle = water; g.globalAlpha = 0.45; g.beginPath(); g.moveTo(-14, 14); for (let k = -14; k <= 14; k += 2) g.lineTo(k, yS + 1.2 * Math.sin(k * 0.6 + time * 3)); g.lineTo(14, 14); g.fill(); g.restore(); const yy = yS + 3 + 18 * f; g.strokeStyle = ink; ln(-8, -15, -8, yy); g.fillStyle = hot; g.fillRect(-11, yy, 6, 5); word(fx(pr("depth")) + " m", 5, -1, 6.5); word(fx(pr("T")) + "°C", 5, 8, 6.5, V.heat(pr("T"))); }
    g.restore(); return true; };
})(typeof FS !== "undefined" ? FS : (globalThis.FS = globalThis.FS || {}));
if (typeof module !== "undefined") module.exports = FS;
