/* Copyright (c) 2026 Ryan Liu. All rights reserved. Multiphysics Studio Student - proprietary; see LICENSE.md.
   Copying, redistributing or reselling this file or the app is prohibited without written permission. */
/* engprob.js - problems, figures, live views and lessons for three topics:
     circ   Circuits and microcontrollers (LED resistor, dividers for 5 V → 3.3 V, RC timing, 555, I2C rise time,
            MOSFET junction temperature, DC motor speed under load), and field-oriented control of a brushless motor
            (electrical angle, torque from i_q, Clarke/Park, space-vector PWM limit, top speed, braking, sensor delay)
            built around the ESP32-S3 + DRV8313 + AS5600 example                → "Open in Circuit Lab"
     robot  Robotics (forward / inverse kinematics, DH, Jacobian and singularities, holding torque and motor current,
            PD pole placement, LQR, Ziegler-Nichols)                      → "Open in Robotics Lab"
     comb   Combustion and propulsion (air-fuel ratio, burner power, flame temperature, flame speed, Brayton
            efficiency, rocket I_sp, choked nozzle flow, detonation speed); the live views use the app's own
            equilibrium solver (thermochem.js, NASA CEA method) to compare simple estimates with full chemistry.
   Every answer comes from the same function the live view uses (ans), at the problem's given values. */
(function (FS) {
  "use strict";
  if (!FS.probVizKit || !FS.FUN_PROBLEMS) return;
  const K = FS.animKit, { C, bg, label, graph, fmt, nf, qz, rnd, T } = K, arrow = K.arrow,
    { V, par, fsz, bp, line, poly, circ, dimH, dimV, ask, shown, roTex, gauge, txt, GIV, ASK, LINE } = FS.probVizKit;
  const PI = Math.PI, D2R = PI / 180, G0 = 9.80665, cl = (x, a, b) => Math.max(a, Math.min(b, x));
  const loop = (t, per) => cl((t % (per + 1.5)) / per, 0, 1);
  const PROBS = FS.FUN_PROBLEMS, add = (o) => { const d = V[o.id]; const P0 = {}; d.params.forEach((p) => (P0[p.k] = p.def)); o.answer = +d.ans(P0).toPrecision(5); PROBS.push(o); };

  /* ---------------------------------------------------------------- circuit drawing helpers */
  const res = (g, x0, y0, x1, y1, col) => { const n = 6, dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy), ux = dx / L, uy = dy / L, a = 0.25, b = 0.75; const pts = [[x0, y0], [x0 + dx * a, y0 + dy * a]];
    for (let i = 0; i < n; i++) { const f = a + (b - a) * (i + 0.5) / n, s = (i % 2 ? 1 : -1) * 7; pts.push([x0 + dx * f - uy * s, y0 + dy * f + ux * s]); } pts.push([x0 + dx * b, y0 + dy * b], [x1, y1]); line(g, pts, col || LINE, 2); };
  const bat = (g, x, y0, y1, lab, col) => { const ym = (y0 + y1) / 2; line(g, [[x, y0], [x, ym - 6]], LINE, 2); line(g, [[x, ym + 6], [x, y1]], LINE, 2); line(g, [[x - 14, ym - 6], [x + 14, ym - 6]], col || GIV, 3); line(g, [[x - 8, ym + 6], [x + 8, ym + 6]], col || GIV, 3); if (lab) label(g, lab, x - 22, ym, col || GIV, 13, "right"); };
  const gnd = (g, x, y) => { for (let i = 0; i < 3; i++) line(g, [[x - 12 + i * 4, y + i * 5], [x + 12 - i * 4, y + i * 5]], LINE, 2); };
  const led = (g, x, y0, y1, on, col) => { const ym = (y0 + y1) / 2; line(g, [[x, y0], [x, ym - 8]], LINE, 2); line(g, [[x, ym + 8], [x, y1]], LINE, 2); if (on > 0.02) { const gr = g.createRadialGradient(x, ym, 2, x, ym, 30); gr.addColorStop(0, col || "#ff4d4d"); gr.addColorStop(1, "rgba(0,0,0,0)"); g.globalAlpha = cl(on, 0, 1); g.fillStyle = gr; g.beginPath(); g.arc(x, ym, 30, 0, 7); g.fill(); g.globalAlpha = 1; }
    poly(g, [[x - 10, ym - 8], [x + 10, ym - 8], [x, ym + 8]], col || "#ff4d4d"); line(g, [[x - 10, ym + 8], [x + 10, ym + 8]], col || "#ff4d4d", 2.5); };
  const cap = (g, x, y0, y1) => { const ym = (y0 + y1) / 2; line(g, [[x, y0], [x, ym - 4]], LINE, 2); line(g, [[x, ym + 4], [x, y1]], LINE, 2); line(g, [[x - 13, ym - 4], [x + 13, ym - 4]], GIV, 3); line(g, [[x - 13, ym + 4], [x + 13, ym + 4]], GIV, 3); };
  const chip = (g, x, y, w, h, name, col) => { poly(g, [[x, y], [x + w, y], [x + w, y + h], [x, y + h]], "rgba(30,50,80,.9)", col || LINE, 2); label(g, name, x + w / 2, y + h / 2, col || INKc, 12); };
  const INKc = "#d6e6ff";
  const dots = (g, pts, t, col, n) => { let L = 0; const seg = []; for (let i = 1; i < pts.length; i++) { const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); seg.push(d); L += d; }
    for (let k = 0; k < (n || 10); k++) { let s = ((k / (n || 10) + t) % 1) * L, i = 0; while (i < seg.length - 1 && s > seg[i]) { s -= seg[i]; i++; } const f = seg[i] ? s / seg[i] : 0; circ(g, pts[i][0] + (pts[i + 1][0] - pts[i][0]) * f, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * f, 3, col || C.warm); } };

  /* ================================================================ CIRCUITS */
  const ledR = (P) => (P.Vs - P.Vf) / (P.I / 1000);
  V["circ-hs-led"] = { params: [par("Vs", "Supply (logic high) V", "V", 5, 3, 12, 0.1), par("Vf", "LED forward voltage V_F", "V", 2.0, 1.6, 3.3, 0.05), par("I", "LED current I", "mA", 10, 1, 25, 0.5)], ans: ledR,
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), x0 = W * 0.18, x1 = W * 0.62, y0 = H * 0.22, y1 = H * 0.8; bat(g, x0, y0, y1, `${nf(P.Vs)} V`); line(g, [[x0, y0], [x0 + 30, y0]], LINE, 2); res(g, x0 + 30, y0, x1, y0); line(g, [[x1, y0], [x1, y0 + 20]], LINE, 2);
      led(g, x1, y0 + 20, y1 - 20, 0.4); line(g, [[x1, y1 - 20], [x1, y1], [x0, y1]], LINE, 2); label(g, ask("R"), (x0 + x1) / 2 + 15, y0 - 18, ASK, fs + 1); label(g, `V_F = ${nf(P.Vf)} V`, x1 + 18, (y0 + y1) / 2, GIV, fs, "left"); label(g, `I = ${nf(P.I)} mA`, x1 + 18, (y0 + y1) / 2 + 22, GIV, fs, "left"); },
    draw(g, W, H, t, P) { bg(g, W, H); const fs = fsz(W), R = ledR(P), x0 = W * 0.14, x1 = W * 0.5, y0 = H * 0.2, y1 = H * 0.82; bat(g, x0, y0, y1, `${nf(P.Vs)} V`); line(g, [[x0, y0], [x0 + 30, y0]], LINE, 2); res(g, x0 + 30, y0, x1, y0, C.warm); line(g, [[x1, y0], [x1, y0 + 20]], LINE, 2);
      led(g, x1, y0 + 20, y1 - 20, P.I / 20); line(g, [[x1, y1 - 20], [x1, y1], [x0, y1]], LINE, 2); dots(g, [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], t * P.I / 20, C.warm, 12);
      label(g, `V_R = ${nf(P.Vs - P.Vf)} V across R`, W * 0.75, H * 0.28, C.dim, fs - 1); label(g, shown(P, "R", nf(R, 3), "Ω"), W * 0.75, H * 0.46, C.good, fs + 1); label(g, `P_R = ${qz(P, nf((P.Vs - P.Vf) * P.I, 3))} mW`, W * 0.75, H * 0.62, C.ice, fs - 1);
      label(g, P.I > 20 ? "above 20 mA: shorter LED life" : "nearest standard value: " + qz(P, nf(e12(R), 3) + " Ω"), W * 0.75, H * 0.78, P.I > 20 ? C.hot : C.dim, fs - 1); },
    readout: (P) => roTex(P, T`R = \frac{V_s - V_F}{I} = \frac{${fmt(P.Vs)} - ${fmt(P.Vf)}}{${fmt(P.I / 1000, 4)}}`, fmt(ledR(P), 0), T`\Omega`) };
  const E12 = [1, 1.2, 1.5, 1.8, 2.2, 2.7, 3.3, 3.9, 4.7, 5.6, 6.8, 8.2]; function e12(R) { const d = Math.pow(10, Math.floor(Math.log10(R))); let best = 0, bd = Infinity; for (const k of [...E12.map((x) => x * d), 10 * d]) if (k >= R * 0.999 && k - R < bd) { bd = k - R; best = k; } return best || R; }
  add({ id: "circ-hs-led", cat: "circ", level: "hs", title: "The resistor that saves an LED", lab: { circuit: "blink" },
    story: "An Arduino pin gives 5 V when it is HIGH. A red LED drops about 2.0 V when it lights and should carry about 10 mA. Without a resistor in series the current is limited only by the pin and the LED burns out.",
    given: [["Conditions", "Pin voltage (HIGH)", T`V_s`, "5.0", T`\mathrm{V}`], ["Material properties", "LED forward voltage", T`V_F`, "2.0", T`\mathrm{V}`], ["Conditions", "Wanted LED current", "I", "10", T`\mathrm{mA}`]],
    ask: T`What series resistance $R$ is needed?`, unit: "Ω", tol: 0.02,
    formulas: [{ name: "Ohm's law across the resistor", tex: T`R = \frac{V_s - V_F}{I}`, vars: [[T`V_s`, "supply", T`\mathrm{V}`], [T`V_F`, "LED forward voltage", T`\mathrm{V}`], ["I", "current", T`\mathrm{A}`]] }],
    steps: [T`The resistor takes what the LED does not: $V_R = 5.0 - 2.0 = 3.0\ \mathrm{V}$.`, T`$R = 3.0\ \mathrm{V} / 0.010\ \mathrm{A}$.`], result: T`R = 300\ \Omega\ (\text{use } 330\ \Omega)`,
    explain: "The LED's voltage hardly changes with current (it is a diode), so the resistor sets the current. The next standard value up, 330 Ω, gives 9.1 mA: a little dimmer and safe. The resistor dissipates 3 V × 10 mA = 30 mW, far below a 0.25 W rating." });

  const divV = (P) => P.Vin * P.R2 / (P.R1 + P.R2);
  V["circ-hs-divider"] = { params: [par("Vin", "Signal from the 5 V sensor", "V", 5, 3, 6, 0.1), par("R1", "Top resistor R₁", "kΩ", 1, 0.1, 10, 0.1), par("R2", "Bottom resistor R₂", "kΩ", 2, 0.1, 20, 0.1)], ans: divV,
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), x = W * 0.38, y0 = H * 0.14, y1 = H * 0.86, ym = (y0 + y1) / 2; chip(g, W * 0.05, y0 - 4, W * 0.2, H * 0.16, "HC-SR04 ECHO", GIV); line(g, [[W * 0.25, y0 + 10], [x, y0 + 10]], LINE, 2);
      res(g, x, y0 + 10, x, ym); res(g, x, ym, x, y1 - 14); gnd(g, x, y1 - 14); line(g, [[x, ym], [W * 0.66, ym]], LINE, 2); chip(g, W * 0.66, ym - H * 0.08, W * 0.27, H * 0.16, "3.3 V board pin", GIV);
      label(g, `R₁ = ${nf(P.R1)} kΩ`, x + 14, (y0 + ym) / 2, GIV, fs, "left"); label(g, `R₂ = ${nf(P.R2)} kΩ`, x + 14, (ym + y1) / 2, GIV, fs, "left"); label(g, `${nf(P.Vin)} V`, W * 0.15, y0 + H * 0.2, GIV, fs); label(g, ask("V_out"), W * 0.52, ym - 14, ASK, fs + 1); },
    draw(g, W, H, t, P) { bg(g, W, H); const fs = fsz(W), vo = divV(P), x = W * 0.3, y0 = H * 0.12, y1 = H * 0.88, ym = y0 + (y1 - y0) * P.R1 / (P.R1 + P.R2); const on = Math.sin(t * 3) > 0;
      line(g, [[W * 0.08, y0], [x, y0]], on ? C.hot : C.cold, 3); res(g, x, y0, x, ym, C.warm); res(g, x, ym, x, y1 - 10, C.warm); gnd(g, x, y1 - 10); line(g, [[x, ym], [W * 0.52, ym]], on ? C.warm : C.cold, 3);
      label(g, on ? `${nf(P.Vin)} V` : "0 V", W * 0.12, y0 - 12, on ? C.hot : C.cold, fs); label(g, on ? shown(P, "V_out", nf(vo, 3), "V") : "0 V", W * 0.55, ym, on ? C.good : C.cold, fs + 1, "left");
      const ok = vo <= 3.6 && vo >= 2.0; label(g, ok ? "safe for 3.3 V and above V_IH = 2.0 V" : vo > 3.6 ? "too high: damages a 3.3 V pin" : "too low to read as HIGH", W * 0.72, H * 0.8, ok ? C.good : C.hot, fs - 1);
      label(g, `divider current ${qz(P, nf(P.Vin / (P.R1 + P.R2), 3))} mA`, W * 0.72, H * 0.9, C.dim, fs - 2); },
    readout: (P) => roTex(P, T`V_{out} = V_{in}\frac{R_2}{R_1 + R_2} = ${fmt(P.Vin)} \times \frac{${fmt(P.R2)}}{${fmt(P.R1)} + ${fmt(P.R2)}}`, fmt(divV(P), 3), T`\mathrm{V}`) };
  add({ id: "circ-hs-divider", cat: "circ", level: "hs", title: "A 5 V sensor on a 3.3 V board", lab: { circuit: "sonar" },
    story: "An HC-SR04 ultrasonic sensor needs 5 V and its ECHO pin goes up to 5 V. A Raspberry Pi Pico or ESP32 pin must never see more than about 3.6 V. Two resistors in series divide the voltage down.",
    given: [["Conditions", "ECHO voltage when high", T`V_{in}`, "5.0", T`\mathrm{V}`], ["Dimensions", "Top resistor", T`R_1`, "1.0", T`\mathrm{k\Omega}`], ["Dimensions", "Bottom resistor", T`R_2`, "2.0", T`\mathrm{k\Omega}`]],
    ask: T`What voltage $V_{out}$ reaches the board's pin?`, unit: "V", tol: 0.01,
    formulas: [{ name: "Voltage divider", tex: T`V_{out} = V_{in}\,\frac{R_2}{R_1 + R_2}`, vars: [[T`R_1, R_2`, "the two resistors", T`\Omega`]] }],
    steps: [T`The same current flows through both: $I = 5.0 / (1.0 + 2.0)\ \mathrm{k\Omega} = 1.67\ \mathrm{mA}$.`, T`$V_{out} = I R_2 = 1.67\ \mathrm{mA} \times 2.0\ \mathrm{k\Omega}$.`], result: T`V_{out} \approx 3.33\ \mathrm{V}`,
    explain: "3.33 V is below the 3.6 V limit and well above the 2.0 V needed to read as HIGH (V_IH). A level-shifter chip (TXS0108E, 74AHCT125) does the same for fast or two-way signals such as I2C." });

  const rcT = (P) => -P.R * 1e3 * P.C * 1e-9 * Math.log(1 - P.f / 100) * 1e3;
  V["circ-hs-rc"] = { params: [par("R", "Resistor R", "kΩ", 10, 1, 100, 1), par("C", "Capacitor C", "nF", 100, 10, 1000, 10), par("f", "Threshold (share of V_cc)", "%", 70, 30, 95, 1)], ans: rcT,
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), x0 = W * 0.12, x1 = W * 0.45, y0 = H * 0.22, y1 = H * 0.8; bat(g, x0, y0, y1, "3.3 V"); res(g, x0, y0, x1, y0); cap(g, x1, y0, y1); line(g, [[x0, y1], [x1, y1]], LINE, 2); line(g, [[x1, y0], [x1 + 40, y0]], LINE, 2);
      label(g, `R = ${nf(P.R)} kΩ`, (x0 + x1) / 2, y0 - 18, GIV, fs); label(g, `C = ${nf(P.C)} nF`, x1 + 20, (y0 + y1) / 2, GIV, fs, "left"); const gx = W * 0.62, gy = H * 0.2, gw = W * 0.32, gh = H * 0.55;
      line(g, [[gx, gy], [gx, gy + gh], [gx + gw, gy + gh]], LINE, 1.5); line(g, Array.from({ length: 41 }, (_, i) => [gx + gw * i / 40, gy + gh * Math.exp(-4 * i / 40)]), GIV, 2); line(g, [[gx, gy + gh * (1 - P.f / 100)], [gx + gw, gy + gh * (1 - P.f / 100)]], ASK, 1, [4, 4]); label(g, ask("t"), gx + gw / 2, gy - 10, ASK, fs + 1); },
    draw(g, W, H, t, P) { bg(g, W, H); const fs = fsz(W), tau = P.R * P.C * 1e-3, tt = rcT(P), tm = Math.max(5 * tau, tt * 1.4), u = loop(t, 6), v = 1 - Math.exp(-u * tm / tau);
      const gx = W * 0.08, gy = H * 0.14, gw = W * 0.56, gh = H * 0.66; graph(g, gx, gy, gw, gh, (q) => 2 * (1 - Math.exp(-q * tm / tau)) - 1, 0, 1, u, C.ice, "capacitor voltage (charging through R)");
      // (the graph panel is placed by the layout pass, so the threshold is given in words rather than drawn over it)
      label(g, `V_IH = ${nf(P.f)} % of 3.3 V`, W * 0.82, H * 0.14, C.warm, fs - 2); label(g, `τ = RC = ${nf(tau, 3)} ms`, W * 0.82, H * 0.3, C.ice, fs - 1); label(g, `V = ${nf(3.3 * v, 3)} V`, W * 0.82, H * 0.46, C.ink, fs);
      label(g, v >= P.f / 100 ? shown(P, "t", nf(tt, 3), "ms") : "below V_IH: reads LOW", W * 0.82, H * 0.62, v >= P.f / 100 ? C.good : C.dim, fs); },
    readout: (P) => roTex(P, T`t = -RC\ln\!\left(1 - \frac{V_{IH}}{V_{cc}}\right) = -${fmt(P.R * P.C * 1e-3, 3)}\,\mathrm{ms}\times\ln(1 - ${fmt(P.f / 100)})`, fmt(rcT(P), 3), T`\mathrm{ms}`) };
  add({ id: "circ-hs-rc", cat: "circ", level: "hs", title: "Debouncing a button with R and C", lab: { circuit: "button" },
    story: "A push button's metal contacts bounce for a few milliseconds. A resistor and a capacitor smooth the bounces: after the button is released, the input voltage rises slowly towards 3.3 V. The microcontroller reads HIGH once it passes 70 % of 3.3 V.",
    given: [["Dimensions", "Resistor", "R", "10", T`\mathrm{k\Omega}`], ["Dimensions", "Capacitor", "C", "100", T`\mathrm{nF}`], ["Conditions", "Input HIGH threshold", T`V_{IH}`, T`0.70\,V_{cc}`, ""]],
    ask: T`How long after release does the pin read HIGH, $t$?`, unit: "ms", tol: 0.02,
    formulas: [{ name: "Charging capacitor", tex: T`V(t) = V_{cc}\left(1 - e^{-t/RC}\right)\ \Rightarrow\ t = -RC\,\ln\!\left(1 - \frac{V}{V_{cc}}\right)`, vars: [[T`RC`, "time constant τ", T`\mathrm{s}`]] }],
    steps: [T`$\tau = RC = 10\,000 \times 100\times10^{-9} = 1.0\ \mathrm{ms}$.`, T`$t = -1.0\ \mathrm{ms}\times\ln(1 - 0.70) = 1.0 \times 1.204$.`], result: T`t \approx 1.20\ \mathrm{ms}`,
    explain: "Bounces shorter than about a millisecond never get the voltage over the threshold, so the pin sees one clean edge. Many microcontroller inputs (and a 74HC14 Schmitt trigger) add hysteresis so that noise near the threshold cannot make it flicker." });

  const f555 = (P) => 1 / (Math.LN2 * (P.R1 + 2 * P.R2) * 1e3 * P.C * 1e-9);
  V["circ-uni-555"] = { params: [par("R1", "R₁ (V_cc to DIS)", "kΩ", 1, 0.5, 20, 0.1), par("R2", "R₂ (DIS to CT)", "kΩ", 6.8, 0.5, 50, 0.1), par("C", "Timing capacitor C", "nF", 100, 1, 1000, 1)], ans: f555,
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W); chip(g, W * 0.42, H * 0.25, W * 0.2, H * 0.45, "NE555", GIV); const x = W * 0.26; res(g, x, H * 0.08, x, H * 0.36); res(g, x, H * 0.36, x, H * 0.62); cap(g, x, H * 0.62, H * 0.86);
      line(g, [[x, H * 0.36], [W * 0.42, H * 0.36]], LINE, 2); line(g, [[x, H * 0.62], [W * 0.42, H * 0.62]], LINE, 2); line(g, [[W * 0.62, H * 0.47], [W * 0.8, H * 0.47]], LINE, 2);
      label(g, `R₁ ${nf(P.R1)} k`, x - 12, H * 0.22, GIV, fs, "right"); label(g, `R₂ ${nf(P.R2)} k`, x - 12, H * 0.49, GIV, fs, "right"); label(g, `C ${nf(P.C)} n`, x - 16, H * 0.74, GIV, fs, "right"); label(g, ask("f"), W * 0.86, H * 0.47, ASK, fs + 1); },
    draw(g, W, H, t, P) { bg(g, W, H); const fs = fsz(W), f = f555(P), th = Math.LN2 * (P.R1 + P.R2) * P.C * 1e-6, tl = Math.LN2 * P.R2 * P.C * 1e-6, Tp = th + tl, gx = W * 0.06, gw = W * 0.6;
      const span = 3 * Tp, off = (t * 0.4) % 1, tc = (P.R1 + P.R2) * P.C * 1e-6, td = P.R2 * P.C * 1e-6;
      // capacitor (share of V_cc): charges from 1/3 towards 1 through R1 + R2, discharges from 2/3 towards 0 through R2
      const ct = (tt) => { const k = ((tt % Tp) + Tp) % Tp; return k < th ? 1 - (2 / 3) * Math.exp(-k / tc) : (2 / 3) * Math.exp(-(k - th) / td); };
       const yC = H * 0.42, hC = H * 0.28, yO = H * 0.82, hO = H * 0.2; line(g, [[gx, yC], [gx + gw, yC]], C.dim, 1, [4, 4]); line(g, [[gx, yC - hC], [gx + gw, yC - hC]], C.dim, 1, [4, 4]);
      const pts = [], po = []; for (let i = 0; i <= 200; i++) { const tt = (i / 200 + off) * span, v = ct(tt), hi = ((tt % Tp) + Tp) % Tp < th; pts.push([gx + gw * i / 200, yC - hC * (v - 1 / 3) * 3]); po.push([gx + gw * i / 200, yO - (hi ? hO : 0)]); }
      line(g, pts, C.ice, 2); line(g, po, C.warm, 2); label(g, "capacitor (1/3 ↔ 2/3 V_cc)", gx, yC - hC - 10, C.ice, fs - 2, "left"); label(g, "OUT", gx, yO - hO - 10, C.warm, fs - 2, "left");
      label(g, shown(P, "f", nf(f, 4), "Hz"), W * 0.83, H * 0.3, C.good, fs + 1); label(g, `duty ${qz(P, nf(100 * th / Tp, 3))} %`, W * 0.83, H * 0.46, C.ink, fs); label(g, `t_H = ${nf(th * 1e3, 3)} ms, t_L = ${nf(tl * 1e3, 3)} ms`, W * 0.83, H * 0.62, C.dim, fs - 2); },
    readout: (P) => roTex(P, T`f = \frac{1}{\ln 2\,(R_1 + 2R_2)\,C} = \frac{1}{0.693 \times ${fmt((P.R1 + 2 * P.R2) * 1e3, 0)}\,\Omega \times ${fmt(P.C * 1e-9)}\,\mathrm{F}}`, fmt(f555(P), 1), T`\mathrm{Hz}`) };
  add({ id: "circ-uni-555", cat: "circ", level: "uni", title: "Tuning a 555 oscillator", lab: { circuit: "ne555" },
    story: "In the 555's astable circuit the capacitor charges through R₁ + R₂ from 1/3 to 2/3 of the supply, then discharges through R₂ alone. Each half takes ln 2 times its RC time constant.",
    given: [["Dimensions", "Resistor R₁", T`R_1`, "1.0", T`\mathrm{k\Omega}`], ["Dimensions", "Resistor R₂", T`R_2`, "6.8", T`\mathrm{k\Omega}`], ["Dimensions", "Timing capacitor", "C", "100", T`\mathrm{nF}`]],
    ask: T`What is the output frequency $f$?`, unit: "Hz", tol: 0.02,
    formulas: [{ name: "555 astable", tex: T`t_H = \ln 2\,(R_1 + R_2)C,\quad t_L = \ln 2\,R_2 C,\quad f = \frac{1}{t_H + t_L} = \frac{1}{\ln 2\,(R_1 + 2R_2)\,C}`, vars: [[T`t_H, t_L`, "high and low times", T`\mathrm{s}`]] }],
    steps: [T`$t_H = 0.693 \times 7.8\ \mathrm{k\Omega} \times 100\ \mathrm{nF} = 0.541\ \mathrm{ms}$, $t_L = 0.693 \times 6.8\ \mathrm{k\Omega} \times 100\ \mathrm{nF} = 0.471\ \mathrm{ms}$.`, T`$f = 1 / 1.012\ \mathrm{ms}$.`], result: T`f \approx 988\ \mathrm{Hz},\ \text{duty} \approx 53\,\%`,
    explain: "ln(2) appears because each half charges or discharges halfway between its start and its target (from 1/3 to 2/3 towards V_cc, or from 2/3 to 1/3 towards 0). The usual 1.44 factor is 1/ln 2. The duty can never reach 50 % with this circuit because R₁ only charges." });

  const i2cTr = (P) => 0.8473 * P.R * 1e3 * P.Cb * 1e-12 * 1e9;
  V["circ-uni-i2c"] = { params: [par("R", "Pull-up resistor R_p", "kΩ", 4.7, 1, 20, 0.1), par("Cb", "Bus capacitance C_b", "pF", 100, 20, 400, 5), par("lim", "Rise-time limit (400 kHz = 300)", "ns", 300, 120, 1000, 10)], ans: i2cTr,
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), y = H * 0.62; line(g, [[W * 0.08, y], [W * 0.92, y]], LINE, 3); res(g, W * 0.2, H * 0.14, W * 0.2, y); label(g, "3.3 V", W * 0.2, H * 0.1, GIV, fs);
      for (const x of [0.42, 0.62, 0.82]) { chip(g, W * x - 30, y + 14, 60, 34, x === 0.42 ? "MCU" : "sensor"); line(g, [[W * x, y], [W * x, y + 14]], LINE, 2); }
      label(g, `R_p = ${nf(P.R)} kΩ`, W * 0.2 + 14, H * 0.38, GIV, fs, "left"); label(g, `C_b = ${nf(P.Cb)} pF (wires + pins)`, W * 0.55, y - 16, GIV, fs); label(g, ask("t_r"), W * 0.7, H * 0.25, ASK, fs + 1); },
    draw(g, W, H, t, P) { bg(g, W, H); const fs = fsz(W), tr = i2cTr(P), tau = tr / 0.8473, Tb = 2500, gx = W * 0.06, gy = H * 0.16, gw = W * 0.58, gh = H * 0.56, u = (t * 0.25) % 1;
      const v = (tt) => { const k = tt % Tb; return k < Tb / 2 ? Math.exp(-k / 15) * (1 - Math.exp(-(k + Tb / 2) / tau)) : 1 - Math.exp(-(k - Tb / 2) / tau); };
      line(g, [[gx, gy + gh], [gx + gw, gy + gh]], LINE, 1); const pts = []; for (let i = 0; i <= 240; i++) { const tt = (i / 240 + u) * Tb; pts.push([gx + gw * i / 240, gy + gh * (1 - v(tt))]); } line(g, pts, C.ice, 2);
      for (const [f, n] of [[0.3, "30 %"], [0.7, "70 %"]]) { line(g, [[gx, gy + gh * (1 - f)], [gx + gw, gy + gh * (1 - f)]], C.dim, 1, [4, 4]); label(g, n, gx + gw + 4, gy + gh * (1 - f), C.dim, fs - 3, "left"); }
      label(g, "SDA during one 400 kHz bit (2.5 µs)", gx, gy - 10, C.dim, fs - 2, "left"); const okk = tr <= P.lim;
      label(g, shown(P, "t_r", nf(tr, 3), "ns"), W * 0.84, H * 0.3, okk ? C.good : C.hot, fs + 1); label(g, okk ? `≤ ${nf(P.lim)} ns: in spec` : `> ${nf(P.lim)} ns: too slow`, W * 0.84, H * 0.46, okk ? C.good : C.hot, fs - 1);
      label(g, `R_p for the limit: ≤ ${nf(P.lim / (0.8473 * P.Cb * 1e-3), 3)} kΩ`, W * 0.84, H * 0.62, C.dim, fs - 2); },
    readout: (P) => roTex(P, T`t_r = 0.8473\,R_p C_b = 0.8473 \times ${fmt(P.R * 1e3, 0)}\,\Omega \times ${fmt(P.Cb * 1e-12)}\,\mathrm{F}`, fmt(i2cTr(P), 0), T`\mathrm{ns}`) };
  add({ id: "circ-uni-i2c", cat: "circ", level: "uni", title: "I2C pull-ups and the rise time", lab: { circuit: "imu" },
    story: "I2C devices only pull the lines low; a pull-up resistor brings each line back high by charging the bus capacitance. The I2C standard measures the rise time from 30 % to 70 % of the supply and allows at most 300 ns in fast mode (400 kHz).",
    given: [["Dimensions", "Pull-up resistor", T`R_p`, "4.7", T`\mathrm{k\Omega}`], ["Conditions", "Bus capacitance", T`C_b`, "100", T`\mathrm{pF}`], ["Conditions", "Fast-mode limit", "", "300", T`\mathrm{ns}`]],
    ask: T`What is the rise time $t_r$ (30 % to 70 %)?`, unit: "ns", tol: 0.02,
    formulas: [{ name: "RC rise between 30 % and 70 %", tex: T`t_r = RC\left[\ln\frac{1}{1 - 0.7} - \ln\frac{1}{1 - 0.3}\right] = 0.8473\,R_p C_b`, vars: [[T`C_b`, "bus capacitance", T`\mathrm{F}`]] }],
    steps: [T`$R_p C_b = 4700 \times 100\times10^{-12} = 470\ \mathrm{ns}$.`, T`$t_r = 0.8473 \times 470\ \mathrm{ns}$.`], result: T`t_r \approx 398\ \mathrm{ns}\ (> 300\ \mathrm{ns})`,
    explain: "4.7 kΩ is fine at 100 kHz (1000 ns limit) but too weak at 400 kHz with this much capacitance: the edges are slow and bits can be misread. Use about 2.2 kΩ (186 ns), but no lower than V_cc / 3 mA ≈ 1.1 kΩ so the chips can still pull the line low." });

  const tjF = (P) => P.TA + P.I * P.I * P.Rds * 1e-3 * P.th;
  V["circ-uni-mosfet"] = { params: [par("I", "Load current I_D", "A", 5, 0.5, 15, 0.1), par("Rds", "R_DS(on) at V_GS = 5 V", "mΩ", 35, 5, 200, 1), par("th", "Thermal resistance θ_JA", "°C/W", 62, 10, 120, 1), par("TA", "Ambient T_A", "°C", 25, 0, 60, 1)], ans: tjF,
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W); poly(g, [[W * 0.18, H * 0.2], [W * 0.34, H * 0.2], [W * 0.34, H * 0.62], [W * 0.18, H * 0.62]], "rgba(40,60,90,.9)", LINE, 2); circ(g, W * 0.26, H * 0.3, 7, null, LINE, 2);
      for (const k of [0, 1, 2]) line(g, [[W * (0.21 + k * 0.05), H * 0.62], [W * (0.21 + k * 0.05), H * 0.82]], LINE, 3); label(g, "IRLZ44N, TO-220, no heatsink", W * 0.26, H * 0.9, GIV, fs - 1);
      label(g, `I_D = ${nf(P.I)} A`, W * 0.48, H * 0.25, GIV, fs, "left"); label(g, `R_DS(on) = ${nf(P.Rds)} mΩ`, W * 0.48, H * 0.37, GIV, fs, "left"); label(g, `θ_JA = ${nf(P.th)} °C/W`, W * 0.48, H * 0.49, GIV, fs, "left"); label(g, `T_A = ${nf(P.TA)} °C`, W * 0.48, H * 0.61, GIV, fs, "left"); label(g, ask("T_J"), W * 0.48, H * 0.76, ASK, fs + 1, "left"); },
    draw(g, W, H, t, P) { bg(g, W, H); const fs = fsz(W), Pd = P.I * P.I * P.Rds * 1e-3, Tj = tjF(P), u = loop(t, 5), Tn = P.TA + (Tj - P.TA) * (1 - Math.exp(-4 * u)), hot = cl((Tn - 25) / 150, 0, 1);
      poly(g, [[W * 0.12, H * 0.2], [W * 0.3, H * 0.2], [W * 0.3, H * 0.66], [W * 0.12, H * 0.66]], `rgb(${(60 + 190 * hot) | 0},${(70 - 30 * hot) | 0},${(100 - 70 * hot) | 0})`, LINE, 2);
      for (let k = 0; k < 6; k++) { const y = H * 0.18 - ((t * 20 + k * 13) % 60) * hot; if (hot > 0.15) line(g, [[W * (0.15 + k * 0.025), y], [W * (0.16 + k * 0.025), y - 12]], `rgba(255,140,60,${0.5 * hot})`, 2); }
      gauge(g, W * 0.52, H * 0.6, Math.min(W, H) * 0.18, cl(Tn / 175, 0, 1), Tn > 150 ? C.hot : Tn > 100 ? C.warm : C.good, `${nf(Tn, 3)} °C`, fs);
      label(g, `P_D = I²R = ${qz(P, nf(Pd, 3))} W`, W * 0.8, H * 0.3, C.ice, fs - 1); label(g, shown(P, "T_J", nf(Tj, 4), "°C"), W * 0.8, H * 0.46, Tj > 175 ? C.hot : C.good, fs + 1); label(g, Tj > 175 ? "above 175 °C: destroyed" : Tj > 125 ? "hot: add a heatsink" : "OK", W * 0.8, H * 0.62, Tj > 125 ? C.hot : C.good, fs - 1); },
    readout: (P) => roTex(P, T`T_J = T_A + I_D^2 R_{DS(on)}\,\theta_{JA} = ${fmt(P.TA)} + ${fmt(P.I)}^2 \times ${fmt(P.Rds * 1e-3, 3)} \times ${fmt(P.th)}`, fmt(tjF(P), 1), T`^\circ\mathrm{C}`) };
  add({ id: "circ-uni-mosfet", cat: "circ", level: "uni", title: "How hot does the MOSFET get?", lab: { circuit: "hbridge" },
    story: "A logic-level MOSFET switches a 5 A load from a 3.3 V microcontroller pin. Fully on it behaves like a small resistor R_DS(on), so it turns I²R into heat; with no heatsink the heat must leave through the package to the air.",
    given: [["Conditions", "Drain current", T`I_D`, "5.0", T`\mathrm{A}`], ["Material properties", "On-resistance at the gate voltage", T`R_{DS(on)}`, "35", T`\mathrm{m\Omega}`], ["Material properties", "Junction-to-air thermal resistance", T`\theta_{JA}`, "62", T`^\circ\mathrm{C/W}`], ["Conditions", "Ambient temperature", T`T_A`, "25", T`^\circ\mathrm{C}`]],
    ask: T`What is the junction temperature $T_J$?`, unit: "°C", tol: 0.02,
    formulas: [{ name: "Conduction loss and thermal resistance", tex: T`P_D = I_D^2 R_{DS(on)},\qquad T_J = T_A + P_D\,\theta_{JA}`, vars: [[T`P_D`, "power dissipated", T`\mathrm{W}`], [T`\theta_{JA}`, "thermal resistance", T`^\circ\mathrm{C/W}`]] }],
    steps: [T`$P_D = 5.0^2 \times 0.035 = 0.875\ \mathrm{W}$.`, T`$T_J = 25 + 0.875 \times 62$.`], result: T`T_J \approx 79\ ^\circ\mathrm{C}`,
    explain: "Well below the 175 °C maximum. R_DS(on) depends on the gate voltage: driven from 3.3 V instead of 5 V the IRLZ44N's resistance roughly doubles, and R_DS(on) also rises about 1.5× when the die is hot, so check R_DS(on) at your real gate voltage and temperature, not just the headline figure." });

  const motW = (P) => { const i = P.tau * 1e-3 / P.Ke; return (P.V - i * P.R) / P.Ke * 60 / (2 * PI); };
  V["circ-uni-motor"] = { params: [par("V", "Supply V", "V", 12, 3, 24, 0.5), par("R", "Winding resistance R", "Ω", 2.2, 0.3, 10, 0.1), par("Ke", "Motor constant K_e = K_t", "V·s/rad", 0.0115, 0.004, 0.05, 0.0005), par("tau", "Load torque τ", "mN·m", 5, 0, 40, 0.5)], ans: motW,
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), cx = W * 0.32, cy = H * 0.5, r = Math.min(W, H) * 0.2; circ(g, cx, cy, r, "rgba(40,60,90,.9)", LINE, 3); label(g, "M", cx, cy, GIV, fs + 4); line(g, [[cx + r, cy], [cx + r + 60, cy]], LINE, 4);
      label(g, `V = ${nf(P.V)} V`, W * 0.62, H * 0.2, GIV, fs, "left"); label(g, `R = ${nf(P.R)} Ω`, W * 0.62, H * 0.32, GIV, fs, "left"); label(g, `K_e = K_t = ${nf(P.Ke)}`, W * 0.62, H * 0.44, GIV, fs, "left"); label(g, `τ_load = ${nf(P.tau)} mN·m`, W * 0.62, H * 0.56, GIV, fs, "left"); label(g, ask("n (rpm)"), W * 0.62, H * 0.72, ASK, fs + 1, "left"); },
    draw(g, W, H, t, P) { bg(g, W, H); const fs = fsz(W), n = motW(P), i = P.tau * 1e-3 / P.Ke, cx = W * 0.25, cy = H * 0.5, r = Math.min(W, H) * 0.22, a = t * Math.max(0, n) / 60 * 2 * PI * 0.02;
      circ(g, cx, cy, r, "rgba(40,60,90,.9)", LINE, 3); for (let k = 0; k < 3; k++) { const b = a + k * 2 * PI / 3; line(g, [[cx, cy], [cx + r * 0.85 * Math.cos(b), cy + r * 0.85 * Math.sin(b)]], C.warm, 4); }
      const gx = W * 0.52, gy = H * 0.16, gw = W * 0.42, gh = H * 0.5, n0 = P.V / P.Ke * 60 / (2 * PI), ts = P.V / P.R * P.Ke * 1e3; line(g, [[gx, gy], [gx, gy + gh], [gx + gw, gy + gh]], LINE, 1.5); line(g, [[gx, gy], [gx + gw, gy + gh]], C.ice, 2);
      const fx = cl(P.tau / ts, 0, 1); circ(g, gx + gw * fx, gy + gh * fx, 5, C.good); label(g, "speed vs torque", gx + gw / 2, gy - 10, C.dim, fs - 2); txt(g, `no load ${nf(n0, 3)} rpm`, gx + gw, gy + 12, C.dim, 10, "right"); txt(g, `stall ${nf(ts, 3)} mN·m`, gx + gw, gy + gh + 12, C.dim, 10, "right");   // inside the plot's right edge
      label(g, `I = τ/K_t = ${qz(P, nf(i, 3))} A`, W * 0.73, H * 0.76, C.ice, fs - 1); label(g, shown(P, "n", nf(n, 4), "rpm"), W * 0.73, H * 0.9, C.good, fs + 1); },
    readout: (P) => roTex(P, T`\omega = \frac{V - R\,\tau/K_t}{K_e} = \frac{${fmt(P.V)} - ${fmt(P.R)} \times ${fmt(P.tau * 1e-3 / P.Ke, 3)}}{${fmt(P.Ke, 4)}}\ \mathrm{rad/s}\ \to\ n`, fmt(motW(P), 0), T`\mathrm{rpm}`) };
  add({ id: "circ-uni-motor", cat: "circ", level: "uni", title: "A DC motor under load", lab: { circuit: "pid" },
    story: "A brushed DC motor obeys two equations: the voltage drives current through the winding against the back-EMF, V = R i + K_e ω, and the current makes torque, τ = K_t i. In steady state the motor torque equals the load torque. (In SI units K_t = K_e.)",
    given: [["Conditions", "Supply voltage", "V", "12", T`\mathrm{V}`], ["Material properties", "Winding resistance", "R", "2.2", T`\Omega`], ["Material properties", "Motor constant", T`K_e = K_t`, "0.0115", T`\mathrm{V\,s/rad}`], ["Conditions", "Load torque", T`\tau`, "5.0", T`\mathrm{mN\,m}`]],
    ask: T`At what speed $n$ does it run, in rpm?`, unit: "rpm", tol: 0.02,
    formulas: [{ name: "DC motor in steady state", tex: T`i = \frac{\tau}{K_t},\qquad \omega = \frac{V - R\,i}{K_e},\qquad n = \frac{60\,\omega}{2\pi}`, vars: [[T`K_e`, "back-EMF constant", T`\mathrm{V\,s/rad}`], [T`K_t`, "torque constant", T`\mathrm{N\,m/A}`]] }],
    steps: [T`$i = 0.005 / 0.0115 = 0.435\ \mathrm{A}$.`, T`$\omega = (12 - 2.2 \times 0.435) / 0.0115 = 960\ \mathrm{rad/s}$.`, T`$n = 960 \times 60 / 2\pi$.`], result: T`n \approx 9170\ \mathrm{rpm}`,
    explain: "Without load it would run at V/K_e = 1043 rad/s (9960 rpm); each mN·m of load costs a fixed drop in speed, so the speed-torque line is straight. At stall the current is V/R = 5.5 A: this is the current a driver must survive when the motor starts or jams." });

  /* ================================================================ FOC: brushless motor control (ESP32-S3 + DRV8313 + 42BSB81 + AS5600) */
  const SQ3 = Math.sqrt(3), UVW = ["#ef5350", "#66bb6a", "#42a5f5"];
  // stator ring with the U, V, W coil axes, rotor with 2p magnet poles at mechanical angle am
  const motorDraw = (g, cx, cy, r, am, p, o = {}) => { circ(g, cx, cy, r * 1.32, "rgba(40,55,80,.55)", LINE, 2); circ(g, cx, cy, r * 1.04, "#0f1724", LINE, 1.5);
    for (let k = 0; k < 3; k++) { const a = -k * 2 * PI / 3; const x = cx + r * 1.18 * Math.cos(a), y = cy - r * 1.18 * Math.sin(a); circ(g, x, y, r * 0.1, o.coil ? `rgba(255,170,60,${cl(Math.abs(o.coil[k]), 0, 1)})` : "rgba(255,170,60,.25)", UVW[k], 2); const rl = r * 1.32 + 11; txt(g, "UVW"[k], cx + rl * Math.cos(a), cy - rl * Math.sin(a) + 4, UVW[k], 12, "center"); }
    for (let k = 0; k < 2 * p; k++) { const a0 = am + k * PI / p, a1 = a0 + PI / p; g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, r, -a1, -a0); g.closePath(); g.fillStyle = k % 2 ? "rgba(66,165,245,.85)" : "rgba(239,83,80,.85)"; g.fill(); }
    circ(g, cx, cy, r * 0.42, "#263238", LINE, 1.5); circ(g, cx, cy, r * 0.08, "#b0bec5"); line(g, [[cx, cy], [cx + r * 0.4 * Math.cos(am + PI / (2 * p)), cy - r * 0.4 * Math.sin(am + PI / (2 * p))]], "#eceff1", 2); };
  const vec = (g, x0, y0, len, a, col, lw, lab, fs) => { const x1 = x0 + len * Math.cos(a), y1 = y0 - len * Math.sin(a); if (Math.abs(len) > 2) arrow(g, x0, y0, x1, y1, col, lw || 3); if (lab) label(g, lab, x1 + 14 * Math.cos(a), y1 - 14 * Math.sin(a), col, fs || 12); };
  const wave = (g, x, y, w, h, f, col, lw) => { const pts = []; for (let i = 0; i <= 80; i++) pts.push([x + w * i / 80, y - h * f(i / 80)]); line(g, pts, col, lw || 2); };

  const feF = (P) => P.p * P.n / 60;
  V["foc-hs-elec"] = { params: [par("p", "Pole pairs p", "", 4, 1, 14, 1), par("n", "Shaft speed n", "rpm", 3000, 0, 6000, 50)], ans: feF,
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), r = Math.min(W, H) * 0.24; motorDraw(g, W * 0.3, H * 0.5, r, 0.3, P.p); label(g, `${2 * P.p} magnets = ${nf(P.p)} pole pairs`, W * 0.3, H * 0.93, GIV, fs - 1);
      label(g, `n = ${nf(P.n)} rpm`, W * 0.62, H * 0.3, GIV, fs, "left"); label(g, `p = ${nf(P.p)}`, W * 0.62, H * 0.44, GIV, fs, "left"); label(g, ask("f_e (Hz)"), W * 0.62, H * 0.62, ASK, fs + 1, "left"); },
    draw(g, W, H, t, P) { bg(g, W, H); const fs = fsz(W), r = Math.min(W, H) * 0.18, slow = 0.01, am = t * P.n / 60 * 2 * PI * slow, ae = P.p * am;
      motorDraw(g, W * 0.22, H * 0.48, r, am, P.p, { coil: [0, 1, 2].map((k) => Math.cos(ae - k * 2 * PI / 3)) }); txt(g, "shown at 1/100 speed", W * 0.22, H * 0.93, C.dim, 10, "center");
      const gx = W * 0.56, gy = H * 0.42, gw = W * 0.4, gh = H * 0.16; line(g, [[gx, gy], [gx + gw, gy]], LINE, 1); for (let k = 0; k < 3; k++) wave(g, gx, gy, gw, gh, (u) => Math.cos(2 * PI * P.p * u + 0 * ae - k * 2 * PI / 3), UVW[k], 1.6);
      line(g, [[gx, gy + gh + 8], [gx + gw, gy + gh + 8]], C.dim, 1); txt(g, "one mechanical turn →", gx + gw, gy + gh + 22, C.dim, 10, "right"); label(g, "phase currents U V W", gx + gw / 2, gy - gh - 14, C.dim, fs - 2);
      label(g, `${nf(P.p)} electrical cycles per turn`, gx + gw / 2, H * 0.72, C.ice, fs - 1); label(g, shown(P, "f_e", nf(feF(P), 4), "Hz"), gx + gw / 2, H * 0.86, C.good, fs + 1); },
    readout: (P) => roTex(P, T`f_e = \frac{p\,n}{60} = \frac{${fmt(P.p)} \times ${fmt(P.n)}}{60}`, fmt(feF(P), 1), T`\mathrm{Hz}`) };
  add({ id: "foc-hs-elec", cat: "circ", level: "hs", title: "Electrical and mechanical turns", lab: { circuit: "foc" },
    story: "A brushless motor has magnets on the rotor and three coils (U, V, W) on the stator. The controller must make the coil currents swing through one full cycle each time a north-south magnet pair passes a coil. The 42BSB81-48-01 has 8 magnets (4 pole pairs), so the currents cycle 4 times per shaft turn.",
    given: [["Material properties", "Pole pairs", "p", "4", ""], ["Conditions", "Shaft speed", "n", "3000", T`\mathrm{rpm}`]],
    ask: T`How often must the coil currents cycle (the electrical frequency $f_e$)?`, unit: "Hz", tol: 0.01,
    formulas: [{ name: "Electrical angle and frequency", tex: T`\theta_e = p\,\theta_m,\qquad f_e = \frac{p\,n}{60}`, vars: [["p", "pole pairs (magnets ÷ 2)", ""], ["n", "shaft speed", T`\mathrm{rpm}`]] }],
    steps: [T`$n/60 = 3000/60 = 50$ turns per second.`, T`$f_e = 4 \times 50$.`], result: T`f_e = 200\ \mathrm{Hz}`,
    explain: "The controller works in electrical angle θ_e = p θ_m. That is why the firmware multiplies the AS5600 reading by POLE_PAIRS, and why the sensor's 4096 counts per turn become 1024 counts per electrical cycle. At the 4100 rpm top speed the currents cycle 273 times a second, so the control loop must update the angle many times faster than that." });

  const tqF = (P) => 1.5 * P.Ke * P.iq;
  V["foc-hs-torque"] = { params: [par("Ke", "Back-EMF constant K_e (phase peak)", "V·s/rad", 0.0645, 0.01, 0.2, 0.0005), par("iq", "Torque current i_q", "A", 1.5, 0, 3, 0.05), par("dl", "Current angle error δ", "°", 0, -90, 90, 1)], ans: tqF,
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), cx = W * 0.3, cy = H * 0.52, r = Math.min(W, H) * 0.22; motorDraw(g, cx, cy, r, PI / 2 - PI / 8, 4); vec(g, cx, cy, r * 1.5, PI / 2, C.ice, 3, "magnet (d)", fs - 2); vec(g, cx, cy, r * 1.5, PI, C.warm, 4, "i_q (q)", fs - 2);
      label(g, `K_e = ${nf(P.Ke)} V·s/rad`, W * 0.6, H * 0.3, GIV, fs, "left"); label(g, `i_q = ${nf(P.iq)} A`, W * 0.6, H * 0.44, GIV, fs, "left"); label(g, ask("τ (N·m)"), W * 0.6, H * 0.62, ASK, fs + 1, "left"); },
    draw(g, W, H, t, P) { bg(g, W, H); const fs = fsz(W), cx = W * 0.27, cy = H * 0.5, r = Math.min(W, H) * 0.22, ad = PI / 2, aq = ad + PI / 2 + P.dl * D2R, tq = tqF(P) * Math.cos(P.dl * D2R);
      motorDraw(g, cx, cy, r, ad - PI / 8, 4); vec(g, cx, cy, r * 1.3, ad, C.ice, 3, "d", fs - 1); vec(g, cx, cy, r * (1.0 + 0.3 * cl(P.iq / 3, 0, 1)), aq, C.warm, 4, "i", fs - 1);
      for (let k = 0; k < 8; k++) { const a = ad + k * PI / 4 + t * tq * 3; circ(g, cx + r * 1.75 * Math.cos(a), cy - r * 1.75 * Math.sin(a), 2, C.warm); }
      gauge(g, W * 0.66, H * 0.52, Math.min(W, H) * 0.17, cl(tq / 0.3, 0, 1), tq > 0.19 ? C.hot : C.good, `${nf(tq, 3)} N·m`, fs);
      txt(g, `i at ${nf(90 + P.dl)}° from the magnet`, W * 0.66, H * 0.8, C.ice, 11, "center"); txt(g, `cos δ = ${nf(Math.cos(P.dl * D2R), 3)} of it makes torque`, W * 0.66, H * 0.89, C.ice, 11, "center"); label(g, shown(P, "τ", nf(tqF(P), 4), "N·m"), W * 0.66, H * 0.16, C.good, fs + 1); },
    readout: (P) => roTex(P, T`\tau = \tfrac32 K_e\,i_q = 1.5 \times ${fmt(P.Ke, 4)} \times ${fmt(P.iq)}`, fmt(tqF(P), 4), T`\mathrm{N\,m}`) };
  add({ id: "foc-hs-torque", cat: "circ", level: "hs", title: "Torque from a current at 90°", lab: { circuit: "foc" },
    story: "Field-oriented control points the stator's magnetic field 90 electrical degrees ahead of the rotor's magnets, like holding a carrot just ahead of a donkey. Then every amp pulls sideways on the magnets and makes the most torque. The current along that direction is called i_q. For a three-phase motor whose phase back-EMF peaks at K_e ω, the torque is 3/2 K_e i_q.",
    given: [["Material properties", "Back-EMF constant (phase peak, per mechanical rad/s)", T`K_e`, "0.0645", T`\mathrm{V\,s/rad}`], ["Conditions", "Torque current (phase peak)", T`i_q`, "1.5", T`\mathrm{A}`]],
    ask: T`What torque $\tau$ does the motor make?`, unit: "N·m", tol: 0.02,
    formulas: [{ name: "Torque of a 3-phase PM motor", tex: T`\tau = \tfrac32\,K_e\,i_q = K_t\,i_q`, vars: [[T`K_t`, "torque constant", T`\mathrm{N\,m/A}`]] }],
    steps: [T`$K_t = 1.5 \times 0.0645 = 0.0968\ \mathrm{N\,m/A}$.`, T`$\tau = 0.0968 \times 1.5$.`], result: T`\tau \approx 0.145\ \mathrm{N\,m}`,
    explain: "The 3/2 is there because all three phases push at once. The datasheet's 0.19 N·m rating needs about 1.96 A (peak), and the firmware limits i_q to 1.5 A to stay well clear of the DRV8313's 3 A over-current trip. If the angle is wrong by δ, only cos δ of the current makes torque and the rest heats the winding. That is why the sensor alignment matters." });

  const clkF = (P) => { const a = P.th * D2R, al = P.ia, be = (P.ia + 2 * P.ib) / SQ3; return -al * Math.sin(a) + be * Math.cos(a); };
  V["foc-uni-clarke"] = { params: [par("ia", "Phase current i_a", "A", -0.6, -3, 3, 0.01), par("ib", "Phase current i_b", "A", 1.2, -3, 3, 0.01), par("th", "Rotor electrical angle θ_e", "°", 30, 0, 360, 1)], ans: clkF,
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), cx = W * 0.3, cy = H * 0.52, R = Math.min(W, H) * 0.32; for (let k = 0; k < 3; k++) vec(g, cx, cy, R, -k * 2 * PI / 3, UVW[k], 1.5, "abc"[k], fs - 2);
      vec(g, cx, cy, R * 0.8, P.th * D2R, C.ice, 2, "d", fs - 1); vec(g, cx, cy, R * 0.8, P.th * D2R + PI / 2, C.warm, 2, "q", fs - 1);
      label(g, `i_a = ${nf(P.ia)} A`, W * 0.62, H * 0.24, GIV, fs, "left"); label(g, `i_b = ${nf(P.ib)} A`, W * 0.62, H * 0.36, GIV, fs, "left"); label(g, `θ_e = ${nf(P.th)}°`, W * 0.62, H * 0.48, GIV, fs, "left"); label(g, ask("i_q"), W * 0.62, H * 0.66, ASK, fs + 1, "left"); },
    draw(g, W, H, t, P) { bg(g, W, H); const fs = fsz(W), cx = W * 0.25, cy = H * 0.5, R = Math.min(W, H) * 0.3, a0 = P.th * D2R, al0 = P.ia, be0 = (P.ia + 2 * P.ib) / SQ3, mag = Math.hypot(al0, be0), ph0 = Math.atan2(be0, al0), w = 0.6, a = a0 + w * t, ph = ph0 + w * t, sc = R / Math.max(1.5, mag * 1.2);
      for (let k = 0; k < 3; k++) { vec(g, cx, cy, R * 1.05, -k * 2 * PI / 3 + 0 * PI, UVW[k], 1, "abc"[k], fs - 3); const ik = mag * Math.cos(ph - k * 2 * PI / 3); vec(g, cx, cy, sc * ik, k * 2 * PI / 3, UVW[k], 3); }
      vec(g, cx, cy, R * 0.95, a, C.ice, 1.5, "d", fs - 2); vec(g, cx, cy, R * 0.95, a + PI / 2, "#ffb74d", 1.5, "q", fs - 2); vec(g, cx, cy, sc * mag, ph, "#fff", 4, "i", fs - 1);
      const gx = W * 0.52, gy = H * 0.2, gw = W * 0.44, gh = H * 0.42, ym = gy + gh / 2, s2 = gh / 2 / Math.max(1.5, mag * 1.15); line(g, [[gx, ym], [gx + gw * 0.72, ym]], LINE, 1);
      const gl = gw * 0.72; for (let k = 0; k < 3; k++) { const pts = []; for (let i = 0; i <= 80; i++) { const tt = t - 8 + 8 * i / 80; pts.push([gx + gl * i / 80, ym - s2 * mag * Math.cos(ph0 + w * tt - k * 2 * PI / 3)]); } line(g, pts, UVW[k], 1.6); }
      const iq = mag * Math.sin(ph0 - a0), id = mag * Math.cos(ph0 - a0); line(g, [[gx, ym - s2 * iq], [gx + gl, ym - s2 * iq]], "#ffb74d", 2.5); line(g, [[gx, ym - s2 * id], [gx + gl, ym - s2 * id]], C.ice, 1.5);
      const yq = ym - s2 * iq, yd0 = ym - s2 * id, yd = Math.abs(yd0 - yq) < 14 ? yq + (yd0 >= yq ? 14 : -14) : yd0; txt(g, "i_q", gx + gl + 6, yq + 4, "#ffb74d", 11, "left"); txt(g, "i_d", gx + gl + 6, yd + 4, C.ice, 11, "left"); label(g, "i_a i_b i_c swing; in rotor axes they stand still", gx + gw / 2, gy - 12, C.dim, fs - 3);
      label(g, `i_α = ${qz(P, nf(al0, 3))} A, i_β = ${qz(P, nf(be0, 3))} A`, gx + gw / 2, H * 0.74, C.ice, fs - 2); label(g, shown(P, "i_q", nf(clkF(P), 3), "A"), gx + gw / 2, H * 0.88, C.good, fs + 1); },
    readout: (P) => roTex(P, T`i_q = -i_\alpha\sin\theta_e + i_\beta\cos\theta_e,\ \ i_\beta = \frac{${fmt(P.ia)} + 2 \times ${fmt(P.ib)}}{\sqrt3}`, fmt(clkF(P), 3), T`\mathrm{A}`) };
  add({ id: "foc-uni-clarke", cat: "circ", level: "uni", title: "Clarke and Park: three currents become two", lab: { circuit: "foc" },
    story: "The three phase currents add to zero (i_a + i_b + i_c = 0), so two numbers describe them. The Clarke transform turns them into a vector (i_α, i_β) fixed to the stator. The Park transform turns that vector into rotor axes: i_d along the magnet, i_q at 90° to it. In rotor axes a steady torque is a constant i_q, even though i_a, i_b and i_c swing as sine waves. The firmware runs the same transforms backwards to get the three PWM duties.",
    given: [["Conditions", "Phase current a", T`i_a`, "−0.60", T`\mathrm{A}`], ["Conditions", "Phase current b", T`i_b`, "1.20", T`\mathrm{A}`], ["Conditions", "Rotor electrical angle", T`\theta_e`, "30", "°"]],
    ask: T`What is the torque current $i_q$?`, unit: "A", tol: 0.02,
    formulas: [{ name: "Clarke (amplitude-invariant) and Park", tex: T`i_\alpha = i_a,\quad i_\beta = \frac{i_a + 2 i_b}{\sqrt3},\qquad i_d = i_\alpha\cos\theta_e + i_\beta\sin\theta_e,\quad i_q = -i_\alpha\sin\theta_e + i_\beta\cos\theta_e`, vars: [] }],
    steps: [T`$i_\alpha = -0.60\ \mathrm{A}$, $i_\beta = (-0.60 + 2.40)/\sqrt3 = 1.039\ \mathrm{A}$.`, T`$i_q = 0.60 \times 0.5 + 1.039 \times 0.866$.`], result: T`i_q = 1.20\ \mathrm{A}\ (i_d = 0)`,
    explain: "i_d = 0 here: all of the current makes torque. In the firmware the inverse transforms run in setPhaseVoltage(): u_α = u_d cos θ − u_q sin θ, u_β = u_d sin θ + u_q cos θ, then u_a = u_α, u_b = −u_α/2 + (√3/2) u_β, u_c = −u_α/2 − (√3/2) u_β. A board with current sensors would run the forward transforms here and close a PI loop on i_d and i_q." });

  const svF = (P) => P.Vb / SQ3;
  V["foc-uni-svpwm"] = { params: [par("Vb", "Bus voltage V_bus", "V", 48, 12, 60, 1)], ans: svF,
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), cx = W * 0.3, cy = H * 0.52, R = Math.min(W, H) * 0.34; const hx = []; for (let k = 0; k < 6; k++) hx.push([cx + R * Math.cos(k * PI / 3), cy - R * Math.sin(k * PI / 3)]); poly(g, hx, "rgba(66,165,245,.12)", C.ice, 2); circ(g, cx, cy, R * SQ3 / 2, null, ASK, 2);
      label(g, "6 switch states → hexagon", cx, cy + R + 18, GIV, fs - 2); label(g, `V_bus = ${nf(P.Vb)} V`, W * 0.64, H * 0.32, GIV, fs, "left"); label(g, ask("largest phase-peak sine"), W * 0.64, H * 0.5, ASK, fs, "left"); },
    draw(g, W, H, t, P) { bg(g, W, H); const fs = fsz(W), cx = W * 0.24, cy = H * 0.5, R = Math.min(W, H) * 0.32, um = svF(P), sc = R / (2 * P.Vb / 3), a = t * 1.2;
      const hx = []; for (let k = 0; k < 6; k++) hx.push([cx + R * Math.cos(k * PI / 3), cy - R * Math.sin(k * PI / 3)]); poly(g, hx, "rgba(66,165,245,.12)", C.ice, 2); circ(g, cx, cy, um * sc, null, C.good, 2); circ(g, cx, cy, P.Vb / 2 * sc, null, C.dim, 1);
      vec(g, cx, cy, um * sc, a, "#fff", 3); txt(g, "green SVPWM · grey sine", cx, cy + R * 0.87 + 16, C.dim, 10, "center");
      const gx = W * 0.52, gy = H * 0.18, gw = W * 0.44, gh = H * 0.5, duty = (u, k) => { const va = um * Math.cos(2 * PI * u - k * 2 * PI / 3); const vv = [0, 1, 2].map((j) => um * Math.cos(2 * PI * u - j * 2 * PI / 3)); const mid = (Math.max(...vv) + Math.min(...vv)) / 2; return 0.5 + (va - mid) / P.Vb; };
      poly(g, [[gx, gy], [gx + gw, gy], [gx + gw, gy + gh], [gx, gy + gh]], null, LINE, 1); for (let k = 0; k < 3; k++) { const pts = []; for (let i = 0; i <= 90; i++) pts.push([gx + gw * i / 90, gy + gh * (1 - duty(i / 90 + a / (2 * PI), k))]); line(g, pts, UVW[k], 2); }
      txt(g, "duty 100 %", gx - 4, gy + 4, C.dim, 10, "right"); txt(g, "0 %", gx - 4, gy + gh, C.dim, 10, "right"); label(g, "three duties after min-max injection", gx + gw / 2, gy - 12, C.dim, fs - 3);
      label(g, `sine PWM: V_bus/2 = ${nf(P.Vb / 2, 3)} V`, gx + gw / 2, H * 0.78, C.dim, fs - 2); label(g, shown(P, "u_max", nf(um, 4), "V"), gx + gw / 2, H * 0.9, C.good, fs + 1); },
    readout: (P) => roTex(P, T`u_{max} = \frac{V_{bus}}{\sqrt3} = \frac{${fmt(P.Vb)}}{1.732}`, fmt(svF(P), 2), T`\mathrm{V}`) };
  add({ id: "foc-uni-svpwm", cat: "circ", level: "uni", title: "How much voltage can space-vector PWM make?", lab: { circuit: "foc" },
    story: "Each DRV8313 output switches between 0 V and V_bus, so its average (its duty × V_bus) can be anywhere from 0 to V_bus. The motor only feels the differences between phases. Adding the same offset to all three duties changes nothing for the motor. Min-max injection uses this freedom to centre the three duties, and the largest round (rotating) voltage vector grows from V_bus/2 to V_bus/√3.",
    given: [["Conditions", "DC bus voltage", T`V_{bus}`, "48", T`\mathrm{V}`]],
    ask: T`What is the largest phase-peak sine voltage $u_{max}$ the inverter can make with SVPWM?`, unit: "V", tol: 0.01,
    formulas: [{ name: "Linear limit of SVPWM", tex: T`u_{max} = \frac{V_{bus}}{\sqrt3}\quad\text{(inscribed circle of the hexagon of radius } \tfrac23 V_{bus})`, vars: [] }],
    steps: [T`The hexagon's corners are at $\tfrac23 V_{bus} = 32\ \mathrm{V}$; its inscribed circle has radius $\tfrac23 V_{bus}\cos 30^\circ = V_{bus}/\sqrt3$.`, T`$u_{max} = 48/1.732$.`], result: T`u_{max} \approx 27.7\ \mathrm{V}\ (\text{vs } 24\ \mathrm{V}\ \text{for sine PWM})`,
    explain: "15.5 % more voltage for free. The firmware stays at 96 % of it (0.96 V_bus/√3 = 26.6 V) so that the duties never quite reach 0 % or 100 %: the DRV8313 needs short off-times to refresh its high-side gate drive. Above this limit the voltage vector is clipped and the speed stops rising." });

  const spdF = (P) => { const u = P.Vb / SQ3, a = P.Ke * P.Ke + (4 * P.L * 1e-3 * P.iq) ** 2, b = 2 * P.R * P.iq * P.Ke, c = (P.R * P.iq) ** 2 - u * u; return (-b + Math.sqrt(b * b - 4 * a * c)) / (2 * a) * 60 / (2 * PI); };
  V["foc-uni-speed"] = { params: [par("Vb", "Bus voltage V_bus", "V", 48, 20, 60, 1), par("iq", "Torque current i_q", "A", 1.5, 0, 2.5, 0.05), par("R", "Phase resistance R", "Ω", 4.03, 1, 8, 0.01), par("Ke", "K_e (phase peak)", "V·s/rad", 0.0645, 0.03, 0.12, 0.0005), par("L", "Phase inductance L", "mH", 3, 0, 8, 0.1)], ans: spdF,
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), x0 = W * 0.12, y0 = H * 0.78, s = Math.min(W, H) * 0.012; arrow(g, x0, y0, x0 + 6.045 * s * 1.5, y0, GIV, 3); label(g, "R i_q", x0 + 4.5 * s, y0 + 16, GIV, fs - 2); arrow(g, x0 + 9.07 * s, y0, x0 + 9.07 * s, y0 - 21 * s * 1.5, C.warm, 3); label(g, "K_e ω", x0 + 9.07 * s + 30, y0 - 15 * s, C.warm, fs - 2);
      label(g, `V_bus = ${nf(P.Vb)} V, i_q = ${nf(P.iq)} A`, W * 0.5, H * 0.2, GIV, fs - 1, "left"); label(g, `R = ${nf(P.R)} Ω, K_e = ${nf(P.Ke)}`, W * 0.5, H * 0.32, GIV, fs - 1, "left"); label(g, `L = ${nf(P.L)} mH, p = 4`, W * 0.5, H * 0.44, GIV, fs - 1, "left"); label(g, ask("top speed (rpm)"), W * 0.5, H * 0.62, ASK, fs + 1, "left"); },
    draw(g, W, H, t, P) { bg(g, W, H); const fs = fsz(W), nmax = spdF(P), u = P.Vb / SQ3, n = nmax * (0.5 + 0.5 * Math.sin(t * 0.7)), w = n * 2 * PI / 60, uq = P.R * P.iq + P.Ke * w, ud = -4 * w * P.L * 1e-3 * P.iq, cx = W * 0.28, cy = H * 0.84, s = Math.min(W * 0.22, H * 0.66) / u;
      g.beginPath(); g.arc(cx, cy, u * s, PI, 2 * PI); g.strokeStyle = C.good; g.lineWidth = 2; g.stroke(); line(g, [[cx - u * s * 1.05, cy], [cx + u * s * 1.05, cy]], LINE, 1); line(g, [[cx, cy + 10], [cx, cy - u * s * 1.05]], LINE, 1); 
      arrow(g, cx, cy, cx, cy - P.R * P.iq * s, GIV, 4); arrow(g, cx, cy - P.R * P.iq * s, cx, cy - uq * s, C.warm, 4); arrow(g, cx, cy - uq * s, cx + ud * s, cy - uq * s, C.ice, 3); arrow(g, cx, cy, cx + ud * s, cy - uq * s, "#fff", 2);
      [["R i_q", GIV], ["K_e ω", C.warm], ["u_d = −ω_e L i_q", C.ice], [`limit V_bus/√3 = ${nf(u, 3)} V`, C.good]].forEach(([s_, c_], k) => txt(g, s_, 6, 14 + 15 * k, c_, 11, "left"));
      const gx = W * 0.56, gy = H * 0.16, gw = W * 0.38, gh = H * 0.46; gauge(g, gx + gw / 2, gy + gh * 0.8, Math.min(W, H) * 0.17, cl(n / 5000, 0, 1), C.ice, `${nf(n, 3)} rpm`, fs);
      label(g, `voltage used ${nf(100 * Math.hypot(uq, ud) / u, 3)} %`, gx + gw / 2, H * 0.74, C.ice, fs - 2); label(g, shown(P, "n_max", nf(nmax, 4), "rpm"), gx + gw / 2, H * 0.88, C.good, fs + 1); },
    readout: (P) => roTex(P, T`(R i_q + K_e\omega)^2 + (p\,\omega L i_q)^2 = \left(\tfrac{${fmt(P.Vb)}}{\sqrt3}\right)^2\ \to\ n`, fmt(spdF(P), 0), T`\mathrm{rpm}`) };
  add({ id: "foc-uni-speed", cat: "circ", level: "uni", title: "Top speed at 48 V (and why not 60 V)", lab: { circuit: "foc" },
    story: "The example runs without current sensors: it sets the voltage and lets the winding's resistance set the current. In rotor axes the voltage must cover the resistor drop and the back-EMF on the q axis, u_q = R i_q + K_e ω. On the d axis it cancels the inductance's cross-coupling, u_d = −ω_e L i_q. The speed stops rising when this vector reaches the SVPWM limit V_bus/√3.",
    given: [["Conditions", "Bus voltage", T`V_{bus}`, "48", T`\mathrm{V}`], ["Conditions", "Torque current", T`i_q`, "1.5", T`\mathrm{A}`], ["Material properties", "Phase resistance", "R", "4.03", T`\Omega`], ["Material properties", "Back-EMF constant", T`K_e`, "0.0645", T`\mathrm{V\,s/rad}`], ["Material properties", "Phase inductance, pole pairs", "L, p", "3 mH, 4", ""]],
    ask: T`What is the highest speed $n_{max}$ at full torque current?`, unit: "rpm", tol: 0.02,
    formulas: [{ name: "Voltage limit in rotor axes", tex: T`(R i_q + K_e\omega)^2 + (p\,\omega L i_q)^2 = \left(\frac{V_{bus}}{\sqrt3}\right)^2`, vars: [[T`\omega`, "mechanical speed", T`\mathrm{rad/s}`]] }],
    steps: [T`$u_{max} = 27.71\ \mathrm{V}$, $R i_q = 6.045\ \mathrm{V}$, $p L i_q = 0.018\ \mathrm{V\,s/rad}$.`, T`$0.004484\,\omega^2 + 0.7798\,\omega - 731.5 = 0 \Rightarrow \omega = 326.2\ \mathrm{rad/s}$.`, T`$n = 326.2 \times 60/2\pi$.`], result: T`n_{max} \approx 3110\ \mathrm{rpm}`,
    explain: "With no current (no load) the same formula gives 4103 rpm, which is the datasheet's 4100 rpm no-load speed: K_e was worked out from it. At 60 V the motor would reach 4100 rpm at full current, but 60 V is the DRV8313's absolute operating limit (65 V destroys it), and braking pushes energy back into the bus. 48 V leaves room for that. The rated 3000 rpm at 0.19 N·m fits inside 48 V." });

  const rgF = (P) => { const w = P.n * 2 * PI / 60; return Math.sqrt(P.V0 * P.V0 + P.J * 1e-6 * w * w / (P.C * 1e-6)); };
  V["foc-uni-regen"] = { params: [par("J", "Rotor + load inertia J", "×10⁻⁶ kg·m²", 14.8, 1, 60, 0.1), par("n", "Speed before braking", "rpm", 2500, 0, 4000, 50), par("C", "Bus capacitor C", "µF", 470, 47, 4700, 1), par("V0", "Bus voltage V₀", "V", 48, 12, 60, 1)], ans: rgF,
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), r = Math.min(W, H) * 0.18; motorDraw(g, W * 0.22, H * 0.5, r, 0.4, 4); arrow(g, W * 0.38, H * 0.5, W * 0.5, H * 0.5, C.warm, 3); cap(g, W * 0.56, H * 0.3, H * 0.7); label(g, `${nf(P.C)} µF`, W * 0.6, H * 0.5, GIV, fs, "left");
      label(g, `n = ${nf(P.n)} rpm, J = ${nf(P.J)}×10⁻⁶ kg·m²`, W * 0.5, H * 0.12, GIV, fs - 1); label(g, ask("V after braking"), W * 0.75, H * 0.8, ASK, fs + 1); },
    draw(g, W, H, t, P) { bg(g, W, H); const fs = fsz(W), u = loop(t, 4), w0 = P.n * 2 * PI / 60, w = w0 * (1 - u), r = Math.min(W, H) * 0.2, Vf = rgF(P), Vn = Math.sqrt(P.V0 * P.V0 + P.J * 1e-6 * (w0 * w0 - w * w) / (P.C * 1e-6)), am = t * w * 0.02;
      motorDraw(g, W * 0.22, H * 0.5, r, am, 4); dots(g, [[W * 0.4, H * 0.5], [W * 0.52, H * 0.5]], t * 0.8 * (1 - u), C.warm, 5); txt(g, `${nf(P.n * (1 - u), 3)} rpm`, W * 0.22, H * 0.9, C.ice, 12, "center");
      const bx = W * 0.56, by = H * 0.18, bw = W * 0.07, bh = H * 0.6, fr = cl((Vn - P.V0) / Math.max(1, 70 - P.V0), 0, 1); poly(g, [[bx, by], [bx + bw, by], [bx + bw, by + bh], [bx, by + bh]], null, LINE, 2); poly(g, [[bx, by + bh * (1 - fr)], [bx + bw, by + bh * (1 - fr)], [bx + bw, by + bh], [bx, by + bh]], Vn > 65 ? C.hot : Vn > 60 ? C.warm : C.good);
      txt(g, "capacitor", bx + bw / 2, by + bh + 16, C.dim, 10, "center"); gauge(g, W * 0.82, H * 0.48, Math.min(W, H) * 0.16, cl(Vn / 80, 0, 1), Vn > 65 ? C.hot : Vn > 60 ? C.warm : C.good, `${nf(Vn, 3)} V`, fs);
      label(g, Vf > 65 ? "above 65 V: the DRV8313 is destroyed" : Vf > 60 ? "above the 60 V rating" : "safe", W * 0.82, H * 0.76, Vf > 60 ? C.hot : C.good, fs - 2); label(g, shown(P, "V_f", nf(Vf, 4), "V"), W * 0.82, H * 0.9, Vf > 60 ? C.hot : C.good, fs + 1); },
    readout: (P) => roTex(P, T`V_f = \sqrt{V_0^2 + \frac{J\omega^2}{C}} = \sqrt{${fmt(P.V0)}^2 + \frac{${fmt(P.J, 3)}\times10^{-6}\,\omega^2}{${fmt(P.C)}\times10^{-6}}}`, fmt(rgF(P), 2), T`\mathrm{V}`) };
  add({ id: "foc-uni-regen", cat: "circ", level: "uni", title: "Braking pumps up the supply", lab: { circuit: "foc" },
    story: "To slow down quickly the controller makes negative i_q, and the motor works as a generator. Its kinetic energy flows back through the DRV8313 into the 48 V bus. A bench supply or a power brick cannot absorb current, so the energy can only charge the bus capacitor, and the bus voltage rises.",
    given: [["Material properties", "Rotor inertia + flywheel", "J", "14.8 × 10⁻⁶", T`\mathrm{kg\,m^2}`], ["Conditions", "Speed before braking", "n", "2500", T`\mathrm{rpm}`], ["Material properties", "Bus capacitor", "C", "470", T`\mu\mathrm{F}`], ["Conditions", "Bus voltage before braking", T`V_0`, "48", T`\mathrm{V}`]],
    ask: T`If all of the kinetic energy went into the capacitor, what would the bus voltage become?`, unit: "V", tol: 0.02,
    formulas: [{ name: "Energy balance", tex: T`\tfrac12 J\omega^2 = \tfrac12 C\,(V_f^2 - V_0^2)\ \Rightarrow\ V_f = \sqrt{V_0^2 + J\omega^2/C}`, vars: [] }],
    steps: [T`$\omega = 2500 \times 2\pi/60 = 261.8\ \mathrm{rad/s}$, $\tfrac12 J\omega^2 = 0.507\ \mathrm{J}$.`, T`$J\omega^2/C = 1.014/470\times10^{-6} = 2158\ \mathrm{V^2}$.`, T`$V_f = \sqrt{2304 + 2158}$.`], result: T`V_f \approx 66.8\ \mathrm{V}`,
    explain: "66.8 V is above the DRV8313's 65 V absolute maximum: a hard stop would destroy the driver. In reality some energy is lost as I²R heat in the winding, but you cannot count on that. The firmware limits braking to 0.3 A and stops braking above 52 V, and it trips the driver off at 57 V. For harder braking, add capacitance, a braking resistor switched on above about 52 V, or a supply that can sink current." });

  const lagF = (P) => P.p * P.n * 2 * PI / 60 * P.dt * 1e-6 / D2R;
  V["foc-uni-lag"] = { params: [par("p", "Pole pairs p", "", 4, 1, 14, 1), par("n", "Speed n", "rpm", 2500, 0, 6000, 50), par("dt", "Delay: angle read → middle of its PWM", "µs", 300, 0, 2000, 10)], ans: lagF,
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), x0 = W * 0.06, y0 = H * 0.45, w = W * 0.54; [[0, 0.22, GIV, "I2C read", -1], [0.22, 0.3, C.dim, "math", 1], [0.3, 1, C.warm, "PWM held one loop", -1]].forEach(([a, b, c, s, up]) => { poly(g, [[x0 + w * a, y0 - 6], [x0 + w * b, y0 - 6], [x0 + w * b, y0 + 6], [x0 + w * a, y0 + 6]], c); txt(g, s, x0 + w * (a + b) / 2, y0 + up * 18 + (up > 0 ? 6 : 0), c, 11, "center"); });
      arrow(g, x0 + w * 0.11, y0 + 40, x0 + w * 0.65, y0 + 40, C.ice, 2); txt(g, "Δt", x0 + w * 0.38, y0 + 56, C.ice, 12, "center");
      label(g, `p = ${nf(P.p)}, n = ${nf(P.n)} rpm`, W * 0.66, H * 0.3, GIV, fs, "left"); label(g, `Δt = ${nf(P.dt)} µs`, W * 0.66, H * 0.42, GIV, fs, "left"); label(g, ask("angle lag (°)"), W * 0.66, H * 0.6, ASK, fs + 1, "left"); },
    draw(g, W, H, t, P) { bg(g, W, H); const fs = fsz(W), lag = lagF(P), cx = W * 0.26, cy = H * 0.52, r = Math.min(W, H) * 0.22, ae = t * 0.9, am = ae / 4;
      motorDraw(g, cx, cy, r, am - PI / 8, 4); vec(g, cx, cy, r * 1.3, ae + PI / 2, C.good, 2); vec(g, cx, cy, r * 1.15, ae + PI / 2 - lag * D2R, C.warm, 4);
      const fk = Math.cos(lag * D2R); gauge(g, W * 0.72, H * 0.5, Math.min(W, H) * 0.17, cl(fk, 0, 1), fk < 0.8 ? C.hot : C.good, `${nf(100 * fk, 3)} % torque`, fs);
      label(g, `predict: θ_e + ω_e(Δt) cancels it`, W * 0.72, H * 0.78, C.ice, fs - 2); txt(g, "green: q now · orange: current", W * 0.72, H * 0.92, C.dim, 10, "center"); label(g, shown(P, "lag", nf(lag, 3), "°"), W * 0.72, H * 0.14, C.good, fs + 1); },
    readout: (P) => roTex(P, T`\Delta\theta_e = p\,\omega\,\Delta t = ${fmt(P.p)} \times ${fmt(P.n * 2 * PI / 60, 4)} \times ${fmt(P.dt)}\times10^{-6}\ \mathrm{rad}`, fmt(lagF(P), 1), "°") };
  add({ id: "foc-uni-lag", cat: "circ", level: "uni", title: "The sensor is always a little late", lab: { circuit: "foc" },
    story: "Reading the AS5600 over I2C at 400 kHz takes about 0.1 ms. The voltage computed from that reading is then held until the next loop, so on average it acts a further half loop later. While all this happens the rotor keeps turning, so the current points behind the q axis by the electrical angle the rotor moved.",
    given: [["Material properties", "Pole pairs", "p", "4", ""], ["Conditions", "Speed", "n", "2500", T`\mathrm{rpm}`], ["Conditions", "Delay from reading to the middle of the PWM that uses it", T`\Delta t`, "300", T`\mu\mathrm{s}`]],
    ask: T`By how many electrical degrees does the current lag?`, unit: "°", tol: 0.02,
    formulas: [{ name: "Angle moved during a delay", tex: T`\Delta\theta_e = p\,\omega\,\Delta t,\qquad \tau \propto \cos\Delta\theta_e`, vars: [] }],
    steps: [T`$\omega = 2500 \times 2\pi/60 = 261.8\ \mathrm{rad/s}$, $\omega_e = 4\omega = 1047\ \mathrm{rad/s}$.`, T`$\Delta\theta_e = 1047 \times 300\times10^{-6} = 0.314\ \mathrm{rad}$, in degrees.`], result: T`\Delta\theta_e \approx 18^\circ\ (\cos = 0.95)`,
    explain: "18° costs 5 % of the torque, and the speed loop makes up for it with more current. At 600 µs (the example's loop time, including the 1 ms housekeeping) it would be 36°, costing 19 %, and it grows with speed. The firmware predicts the angle forward instead: el = θ_e + ω_e (dt/2 + 0.1 ms). In the simulator that cut the current needed at 2500 rpm from 0.26 A to 0.08 A." });

  /* ================================================================ ROBOTICS */
  const armDraw = (g, x0, y0, s, q, L, col, w) => { let x = x0, y = y0, a = 0; const pts = [[x, y]]; for (let i = 0; i < q.length; i++) { a += q[i]; x += s * L[i] * Math.cos(a); y -= s * L[i] * Math.sin(a); pts.push([x, y]); }
    for (let i = 0; i + 1 < pts.length; i++) line(g, [pts[i], pts[i + 1]], col || C.steel, w || 9); pts.forEach((p, i) => circ(g, p[0], p[1], i === pts.length - 1 ? 5 : 7, i === pts.length - 1 ? C.warm : "#37474f", LINE, 2)); return pts; };
  const baseDraw = (g, x, y) => { poly(g, [[x - 22, y + 16], [x + 22, y + 16], [x + 12, y], [x - 12, y]], "rgba(120,140,160,.6)", LINE, 2); for (let k = -2; k <= 2; k++) line(g, [[x + k * 9, y + 16], [x + k * 9 - 7, y + 24]], LINE, 1); };
  const fkX = (P) => P.l1 * Math.cos(P.q1 * D2R) + P.l2 * Math.cos((P.q1 + P.q2) * D2R), fkY = (P) => P.l1 * Math.sin(P.q1 * D2R) + P.l2 * Math.sin((P.q1 + P.q2) * D2R);
  V["rob-hs-reach"] = { params: [par("l1", "Upper arm l₁", "m", 0.3, 0.1, 0.5, 0.01), par("l2", "Forearm l₂", "m", 0.2, 0.1, 0.5, 0.01), par("q1", "Shoulder angle θ₁", "°", 30, -90, 180, 1), par("q2", "Elbow angle θ₂", "°", 45, -170, 170, 1)], ans: fkX,
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), s = Math.min(W, H) * 1.1, x0 = W * 0.22, y0 = H * 0.8; line(g, [[x0 - 20, y0], [W * 0.95, y0]], LINE, 1); line(g, [[x0, y0 + 10], [x0, H * 0.06]], LINE, 1); baseDraw(g, x0, y0);
      const p = armDraw(g, x0, y0, s, [P.q1 * D2R, P.q2 * D2R], [P.l1, P.l2], GIV); dimH(g, x0, p[2][0], y0 + 30, ask("x"), ASK, fs + 1, true); label(g, `θ₁ = ${nf(P.q1)}°`, x0 + 40, y0 - 14, GIV, fs, "left"); label(g, `θ₂ = ${nf(P.q2)}°`, p[1][0] + 14, p[1][1], GIV, fs, "left");
      label(g, `l₁ = ${nf(P.l1)} m, l₂ = ${nf(P.l2)} m`, W * 0.72, H * 0.12, GIV, fs); },
    draw(g, W, H, t, P) { bg(g, W, H); const fs = fsz(W), s = Math.min(W * 0.75, H * 0.9) / (P.l1 + P.l2), x0 = W * 0.3, y0 = H * 0.55, u = 0.5 - 0.5 * Math.cos(t * 0.8), q = [P.q1 * D2R * u, P.q2 * D2R * u];
      circ(g, x0, y0, s * (P.l1 + P.l2), null, "rgba(127,231,255,.15)", 1); circ(g, x0, y0, s * Math.abs(P.l1 - P.l2), null, "rgba(127,231,255,.15)", 1); line(g, [[x0 - s * 0.6, y0], [x0 + s * 0.7, y0]], C.dim, 1); line(g, [[x0, y0 + s * 0.3], [x0, y0 - s * 0.7]], C.dim, 1);
      const p = armDraw(g, x0, y0, s, q, [P.l1, P.l2]); line(g, [[p[2][0], p[2][1]], [p[2][0], y0]], C.warm, 1, [4, 4]); line(g, [[x0, p[2][1]], [p[2][0], p[2][1]]], C.warm, 1, [4, 4]);
      label(g, shown(P, "x", nf(fkX(P), 4), "m"), W * 0.8, H * 0.3, C.good, fs + 1); label(g, `y = ${qz(P, nf(fkY(P), 4))} m`, W * 0.8, H * 0.45, C.ice, fs); label(g, "reach: |l₁ − l₂| ≤ r ≤ l₁ + l₂", W * 0.8, H * 0.62, C.dim, fs - 2); },
    readout: (P) => roTex(P, T`x = l_1\cos\theta_1 + l_2\cos(\theta_1 + \theta_2) = ${fmt(P.l1)}\cos ${fmt(P.q1)}^\circ + ${fmt(P.l2)}\cos ${fmt(P.q1 + P.q2)}^\circ`, fmt(fkX(P), 4), T`\mathrm{m}`) };
  add({ id: "rob-hs-reach", cat: "robot", level: "hs", title: "Where is the gripper?", lab: { robot: "twoLink", tab: "arm" },
    story: "A two-joint robot arm moves in a vertical plane. The shoulder angle θ₁ is measured from the horizontal, the elbow angle θ₂ from the line of the upper arm. Adding each link as a little arrow gives the gripper's position: this is forward kinematics.",
    given: [["Dimensions", "Upper arm", T`l_1`, "0.30", T`\mathrm{m}`], ["Dimensions", "Forearm", T`l_2`, "0.20", T`\mathrm{m}`], ["Conditions", "Shoulder angle", T`\theta_1`, "30", T`^\circ`], ["Conditions", "Elbow angle", T`\theta_2`, "45", T`^\circ`]],
    ask: T`How far in front of the shoulder is the gripper, $x$?`, unit: "m", tol: 0.01,
    formulas: [{ name: "Forward kinematics of a 2-link arm", tex: T`x = l_1\cos\theta_1 + l_2\cos(\theta_1 + \theta_2),\quad y = l_1\sin\theta_1 + l_2\sin(\theta_1 + \theta_2)`, vars: [[T`\theta_1 + \theta_2`, "forearm angle from horizontal", T`^\circ`]] }],
    steps: [T`Upper arm: $0.30\cos 30^\circ = 0.260\ \mathrm{m}$.`, T`Forearm points at $30 + 45 = 75^\circ$: $0.20\cos 75^\circ = 0.052\ \mathrm{m}$.`], result: T`x \approx 0.312\ \mathrm{m}\ (y \approx 0.343\ \mathrm{m})`,
    explain: "Each joint angle adds to all the links after it, so the forearm's direction is θ₁ + θ₂. Industrial robots do the same with 4×4 matrices, one per joint (the Denavit-Hartenberg convention), multiplied in a chain." });

  const ikQ2 = (P) => { const c = (P.x * P.x + P.y * P.y - P.l1 * P.l1 - P.l2 * P.l2) / (2 * P.l1 * P.l2); return Math.acos(cl(c, -1, 1)) / D2R; };
  const ikQ1 = (P) => { const q2 = ikQ2(P) * D2R; return (Math.atan2(P.y, P.x) - Math.atan2(P.l2 * Math.sin(q2), P.l1 + P.l2 * Math.cos(q2))) / D2R; };
  V["rob-uni-ik"] = { params: [par("x", "Target x", "m", 0.3, -0.45, 0.5, 0.01), par("y", "Target y", "m", 0.2, -0.45, 0.5, 0.01), par("l1", "Link l₁", "m", 0.25, 0.1, 0.4, 0.01), par("l2", "Link l₂", "m", 0.25, 0.1, 0.4, 0.01)], ans: ikQ2,
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), s = Math.min(W, H) * 1.3, x0 = W * 0.25, y0 = H * 0.78; baseDraw(g, x0, y0); line(g, [[x0 - 20, y0], [W * 0.95, y0]], LINE, 1);
      const tx = x0 + s * P.x, ty = y0 - s * P.y; circ(g, tx, ty, 8, null, C.warm, 2.5); line(g, [[tx - 12, ty], [tx + 12, ty]], C.warm, 1.5); line(g, [[tx, ty - 12], [tx, ty + 12]], C.warm, 1.5); label(g, `target (${nf(P.x)}, ${nf(P.y)}) m`, tx + 14, ty - 14, GIV, fs, "left");
      armDraw(g, x0, y0, s, [ikQ1(P) * D2R, ikQ2(P) * D2R], [P.l1, P.l2], "rgba(159,211,255,.35)"); label(g, ask("θ₂"), W * 0.75, H * 0.2, ASK, fs + 1); label(g, `l₁ = l₂ = ${nf(P.l1)} m`, W * 0.75, H * 0.32, GIV, fs); },
    draw(g, W, H, t, P) { bg(g, W, H); const fs = fsz(W), s = Math.min(W * 0.7, H * 0.8) / (P.l1 + P.l2), x0 = W * 0.32, y0 = H * 0.55, r = Math.hypot(P.x, P.y), reach = r <= P.l1 + P.l2 && r >= Math.abs(P.l1 - P.l2);
      circ(g, x0, y0, s * (P.l1 + P.l2), null, "rgba(127,231,255,.18)", 1); const tx = x0 + s * P.x, ty = y0 - s * P.y; circ(g, tx, ty, 7, null, reach ? C.good : C.hot, 2.5);
      if (reach) { const q2 = ikQ2(P) * D2R, q1 = ikQ1(P) * D2R, q1b = (Math.atan2(P.y, P.x) + Math.atan2(P.l2 * Math.sin(q2), P.l1 + P.l2 * Math.cos(q2))); const u = 0.5 - 0.5 * Math.cos(t);
        armDraw(g, x0, y0, s, [q1b, -q2], [P.l1, P.l2], "rgba(154,167,179,.35)", 6); armDraw(g, x0, y0, s, [q1 * u, q2 * u], [P.l1, P.l2]);
        label(g, shown(P, "θ₂", nf(ikQ2(P), 4), "°"), W * 0.82, H * 0.3, C.good, fs + 1); label(g, `θ₁ = ${qz(P, nf(ikQ1(P), 4))}°`, W * 0.82, H * 0.45, C.ice, fs); label(g, "grey: the other (elbow-up) solution", W * 0.82, H * 0.62, C.dim, fs - 2); }
      else label(g, "out of reach: no solution", W * 0.8, H * 0.4, C.hot, fs); },
    readout: (P) => roTex(P, T`\cos\theta_2 = \frac{x^2 + y^2 - l_1^2 - l_2^2}{2 l_1 l_2} = ${fmt((P.x * P.x + P.y * P.y - P.l1 * P.l1 - P.l2 * P.l2) / (2 * P.l1 * P.l2), 4)}\ \Rightarrow\ \theta_2`, fmt(ikQ2(P), 2), T`^\circ`) };
  add({ id: "rob-uni-ik", cat: "robot", level: "uni", title: "Inverse kinematics: which elbow angle?", lab: { robot: "twoLink", tab: "arm" },
    story: "The robot must put its gripper on a part at (0.30, 0.20) m. Inverse kinematics finds the joint angles from the position. For two links the law of cosines on the triangle shoulder-elbow-gripper gives the elbow angle directly.",
    given: [["Conditions", "Target position", T`(x, y)`, "(0.30, 0.20)", T`\mathrm{m}`], ["Dimensions", "Link lengths", T`l_1 = l_2`, "0.25", T`\mathrm{m}`]],
    ask: T`What elbow angle $\theta_2$ (elbow-down, positive) reaches it?`, unit: "°", tol: 0.01,
    formulas: [{ name: "Law of cosines (2-link IK)", tex: T`\cos\theta_2 = \frac{x^2 + y^2 - l_1^2 - l_2^2}{2\,l_1 l_2},\quad \theta_1 = \operatorname{atan2}(y, x) - \operatorname{atan2}(l_2\sin\theta_2,\ l_1 + l_2\cos\theta_2)`, vars: [] }],
    steps: [T`$x^2 + y^2 = 0.09 + 0.04 = 0.13\ \mathrm{m^2}$; $l_1^2 + l_2^2 = 0.125$.`, T`$\cos\theta_2 = (0.13 - 0.125) / (2 \times 0.0625) = 0.04$.`], result: T`\theta_2 \approx 87.7^\circ\ (\theta_1 \approx -10.2^\circ)`,
    explain: "±θ₂ both work: elbow-down and elbow-up reach the same point. When |cos θ₂| > 1 the target is out of reach; when θ₂ = 0 or 180° the arm is at a singularity (fully stretched or folded) and the two solutions merge." });

  const detJ = (P) => P.l1 * P.l2 * Math.abs(Math.sin(P.q2 * D2R)) * 1e4;
  V["rob-uni-sing"] = { params: [par("l1", "Link l₁", "m", 0.3, 0.1, 0.5, 0.01), par("l2", "Link l₂", "m", 0.2, 0.1, 0.5, 0.01), par("q2", "Elbow angle θ₂", "°", 10, -179, 179, 1), par("v", "Wanted tip speed (along the arm)", "m/s", 0.1, 0.01, 0.5, 0.01)], ans: detJ,
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), s = Math.min(W, H) * 1.2, x0 = W * 0.15, y0 = H * 0.6; baseDraw(g, x0, y0); const p = armDraw(g, x0, y0, s, [0.1, P.q2 * D2R], [P.l1, P.l2], GIV);
      arrow(g, p[2][0], p[2][1], p[2][0] + 50, p[2][1] - 5, C.warm, 2.5, 9); label(g, `v = ${nf(P.v)} m/s outward`, p[2][0] + 56, p[2][1] - 18, GIV, fs - 1, "left"); label(g, `θ₂ = ${nf(P.q2)}° (nearly straight)`, W * 0.5, H * 0.85, GIV, fs); label(g, ask("det J (cm²)"), W * 0.72, H * 0.2, ASK, fs + 1); },
    draw(g, W, H, t, P) { bg(g, W, H); const fs = fsz(W), s = Math.min(W * 0.45, H * 0.8) / (P.l1 + P.l2), x0 = W * 0.08, y0 = H * 0.6, q2 = P.q2 * D2R, q1 = 0.2, p = armDraw(g, x0, y0, s, [q1, q2], [P.l1, P.l2]);
      const J = [[-P.l1 * Math.sin(q1) - P.l2 * Math.sin(q1 + q2), -P.l2 * Math.sin(q1 + q2)], [P.l1 * Math.cos(q1) + P.l2 * Math.cos(q1 + q2), P.l2 * Math.cos(q1 + q2)]];
      const A = J[0][0] ** 2 + J[0][1] ** 2, B = J[0][0] * J[1][0] + J[0][1] * J[1][1], Cc = J[1][0] ** 2 + J[1][1] ** 2, tr = A + Cc, dd = Math.sqrt(Math.max(0, tr * tr / 4 - (A * Cc - B * B))), s1 = Math.sqrt(tr / 2 + dd), s2 = Math.sqrt(Math.max(0, tr / 2 - dd)), ang = 0.5 * Math.atan2(2 * B, A - Cc);
      g.save(); g.translate(p[2][0], p[2][1]); g.rotate(-ang); g.strokeStyle = C.good; g.lineWidth = 2; g.beginPath(); g.ellipse(0, 0, Math.max(2, s1 * s * 0.5), Math.max(1, s2 * s * 0.5), 0, 0, 7); g.stroke(); g.restore();
      const dj = detJ(P) * 1e-4, ux = Math.cos(q1 + q2), uy = Math.sin(q1 + q2), qd = dj > 1e-12 ? P.v * Math.hypot(J[1][1] * ux - J[0][1] * uy, -J[1][0] * ux + J[0][0] * uy) / dj : Infinity;   // |J⁻¹ v| for a tip velocity v along the forearm
      label(g, "green: velocity ellipse (speeds the tip can reach for unit joint speeds)", W * 0.62, H * 0.08, C.dim, fs - 3); label(g, shown(P, "det J", nf(detJ(P), 3), "cm²"), W * 0.78, H * 0.32, C.good, fs + 1);
      label(g, `σ_min = ${nf(s2, 3)} m/rad`, W * 0.78, H * 0.48, C.ice, fs - 1); label(g, `joint speed needed ≈ ${nf(qd, 3)} rad/s`, W * 0.78, H * 0.62, qd > 5 ? C.hot : C.ink, fs - 1); label(g, Math.abs(P.q2) < 5 || Math.abs(P.q2) > 175 ? "singular: the arm cannot move along itself" : "", W * 0.78, H * 0.78, C.hot, fs - 2); void t; },
    readout: (P) => roTex(P, T`\det J = l_1 l_2 \sin\theta_2 = ${fmt(P.l1)} \times ${fmt(P.l2)} \times \sin ${fmt(P.q2)}^\circ`, fmt(detJ(P), 3), T`\mathrm{cm^2}`) };
  add({ id: "rob-uni-sing", cat: "robot", level: "uni", title: "Near a singularity", lab: { robot: "twoLink", tab: "jac" },
    story: "The Jacobian J maps joint speeds to the gripper's velocity, v = J q̇. When the arm is almost straight, moving the gripper further outward needs enormous joint speeds: the determinant of J goes to zero and the arm loses a direction of motion.",
    given: [["Dimensions", "Link lengths", T`l_1, l_2`, "0.30, 0.20", T`\mathrm{m}`], ["Conditions", "Elbow angle", T`\theta_2`, "10", T`^\circ`]],
    ask: T`What is $\det J$, in $\mathrm{cm^2}$?`, unit: "cm²", tol: 0.02,
    formulas: [{ name: "Jacobian of the 2-link arm", tex: T`J = \begin{pmatrix} -l_1 s_1 - l_2 s_{12} & -l_2 s_{12} \\ l_1 c_1 + l_2 c_{12} & l_2 c_{12}\end{pmatrix},\qquad \det J = l_1 l_2 \sin\theta_2`, vars: [[T`s_{12}`, T`\sin(\theta_1 + \theta_2)`, ""]] }],
    steps: [T`$\det J = 0.30 \times 0.20 \times \sin 10^\circ = 0.06 \times 0.1736\ \mathrm{m^2}$.`, T`$= 0.0104\ \mathrm{m^2} = 104\ \mathrm{cm^2}$.`], result: T`\det J \approx 104\ \mathrm{cm^2}\ (\text{vs } 600\ \mathrm{cm^2}\text{ at } 90^\circ)`,
    explain: "det J does not depend on θ₁: only the elbow decides. At θ₂ = 0 the arm is straight and det J = 0 (a boundary singularity). Controllers slow down, switch to damped least squares, or plan paths that keep away from det J ≈ 0." });

  const dhZ = (P) => P.d1 + P.a2 * Math.sin(P.q2 * D2R) + P.a3 * Math.sin((P.q2 + P.q3) * D2R);
  V["rob-uni-dh"] = { params: [par("d1", "d₁ (base height)", "m", 0.2, 0.05, 0.5, 0.01), par("a2", "a₂ (upper arm)", "m", 0.3, 0.1, 0.5, 0.01), par("a3", "a₃ (forearm)", "m", 0.25, 0.1, 0.5, 0.01), par("q2", "θ₂", "°", 30, -90, 180, 1), par("q3", "θ₃", "°", -60, -170, 170, 1)], ans: dhZ,
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W); const rows = [["i", "θᵢ", "dᵢ", "aᵢ", "αᵢ"], ["1", "θ₁", `${nf(P.d1)}`, "0", "90°"], ["2", `${nf(P.q2)}°`, "0", `${nf(P.a2)}`, "0"], ["3", `${nf(P.q3)}°`, "0", `${nf(P.a3)}`, "0"]];
      rows.forEach((r, i) => r.forEach((c, j) => txt(g, c, W * (0.08 + j * 0.09), H * (0.2 + i * 0.13), i ? GIV : C.dim, 13))); label(g, "standard DH table", W * 0.26, H * 0.1, C.dim, fs - 1);
      const s = Math.min(W, H) * 0.9, x0 = W * 0.65, y0 = H * 0.85; line(g, [[x0, y0], [x0, y0 - s * P.d1]], C.steel, 9); const p = armDraw(g, x0, y0 - s * P.d1, s, [P.q2 * D2R, P.q3 * D2R], [P.a2, P.a3], GIV); line(g, [[x0 - 40, y0], [x0 + 140, y0]], LINE, 1);
      label(g, ask("z"), p[2][0] + 12, p[2][1] - 12, ASK, fs + 1, "left"); },
    draw(g, W, H, t, P) { bg(g, W, H); const fs = fsz(W), s = Math.min(W * 0.5, H * 0.75) / (P.d1 + P.a2 + P.a3) * 1.3, x0 = W * 0.3, y0 = H * 0.88, yaw = t * 0.5, cs = Math.cos(yaw);
      const pr = (r, z) => [x0 + s * r * cs, y0 - s * z]; line(g, [[x0 - 60, y0], [x0 + 160, y0]], C.dim, 1); line(g, [pr(0, 0), pr(0, P.d1)], C.steel, 10); const e = [P.a2 * Math.cos(P.q2 * D2R), P.d1 + P.a2 * Math.sin(P.q2 * D2R)], w = [e[0] + P.a3 * Math.cos((P.q2 + P.q3) * D2R), dhZ(P)];
      line(g, [pr(0, P.d1), pr(e[0], e[1])], C.steel, 8); line(g, [pr(e[0], e[1]), pr(w[0], w[1])], C.steel, 7); for (const q of [[0, P.d1], e]) circ(g, ...pr(q[0], q[1]), 6, "#37474f", LINE, 2); circ(g, ...pr(w[0], w[1]), 5, C.warm);
      line(g, [pr(w[0], w[1]), pr(w[0], 0)], C.warm, 1, [4, 4]); label(g, "θ₁ turns the whole arm about the base axis (z is unchanged)", W * 0.62, H * 0.08, C.dim, fs - 3);
      label(g, shown(P, "z", nf(dhZ(P), 4), "m"), W * 0.8, H * 0.32, C.good, fs + 1); label(g, `r = ${qz(P, nf(w[0], 4))} m from the axis`, W * 0.8, H * 0.48, C.ice, fs - 1); },
    readout: (P) => roTex(P, T`z = d_1 + a_2\sin\theta_2 + a_3\sin(\theta_2 + \theta_3) = ${fmt(P.d1)} + ${fmt(P.a2)}\sin ${fmt(P.q2)}^\circ + ${fmt(P.a3)}\sin(${fmt(P.q2 + P.q3)}^\circ)`, fmt(dhZ(P), 4), T`\mathrm{m}`) };
  add({ id: "rob-uni-dh", cat: "robot", level: "uni", title: "Reading a DH table", lab: { robot: "puma560", tab: "arm" },
    story: "An 'elbow' arm has a waist joint (θ₁) about a vertical axis, then shoulder (θ₂) and elbow (θ₃) joints that swing in a vertical plane. Its standard Denavit-Hartenberg table is shown. Multiplying the three joint matrices A₁A₂A₃ gives the tool frame; its z-entry is the tool's height.",
    given: [["Dimensions", "Base height", T`d_1`, "0.20", T`\mathrm{m}`], ["Dimensions", "Link lengths", T`a_2, a_3`, "0.30, 0.25", T`\mathrm{m}`], ["Conditions", "Joint angles", T`\theta_2, \theta_3`, T`30^\circ, -60^\circ`, ""], ["Conditions", "Twist", T`\alpha_1`, T`90^\circ`, ""]],
    ask: T`How high above the floor is the tool, $z$?`, unit: "m", tol: 0.01,
    formulas: [{ name: "DH joint transform", tex: T`A_i = \begin{pmatrix} c_{\theta_i} & -s_{\theta_i} c_{\alpha_i} & s_{\theta_i} s_{\alpha_i} & a_i c_{\theta_i} \\ s_{\theta_i} & c_{\theta_i} c_{\alpha_i} & -c_{\theta_i} s_{\alpha_i} & a_i s_{\theta_i} \\ 0 & s_{\alpha_i} & c_{\alpha_i} & d_i \\ 0 & 0 & 0 & 1 \end{pmatrix}`, vars: [] }],
    steps: [T`$\alpha_1 = 90^\circ$ tips joints 2 and 3 into a vertical plane, so their links rise by $a\sin(\text{angle})$.`, T`$z = 0.20 + 0.30\sin 30^\circ + 0.25\sin(-30^\circ) = 0.20 + 0.15 - 0.125$.`], result: T`z = 0.225\ \mathrm{m}`,
    explain: "Each DH row is four numbers: rotate θ about z, slide d along z, slide a along the new x, twist α about x. The waist angle θ₁ spins everything about the vertical axis, so it never changes the height. Open the Robotics Lab to edit the DH table and see the frames." });

  const holdT = (P) => G0 * (P.m1 * P.l / 2 + P.mp * P.l);
  const holdI = (P) => holdT(P) / (P.N * P.eta * P.Kt);
  V["rob-hs-torque"] = { params: [par("m1", "Link mass m", "kg", 1.5, 0.2, 5, 0.1), par("l", "Link length l", "m", 0.5, 0.2, 1, 0.01), par("mp", "Payload m_p", "kg", 0.5, 0, 3, 0.1), par("N", "Gear ratio N", "", 50, 5, 200, 1), par("eta", "Gearbox efficiency η", "", 0.8, 0.5, 1, 0.01), par("Kt", "Motor torque constant K_t", "N·m/A", 0.05, 0.01, 0.2, 0.005)], ans: holdT,
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), x0 = W * 0.15, y0 = H * 0.45, L = W * 0.6; baseDraw(g, x0, y0 + 8); line(g, [[x0, y0], [x0 + L, y0]], C.steel, 12); circ(g, x0, y0, 9, "#37474f", LINE, 2); poly(g, [[x0 + L - 4, y0 - 14], [x0 + L + 26, y0 - 14], [x0 + L + 26, y0 + 22], [x0 + L - 4, y0 + 22]], "rgba(255,179,64,.5)", LINE, 2);
      arrow(g, x0 + L / 2, y0 + 8, x0 + L / 2, y0 + 60, GIV, 2, 8); label(g, `m g, m = ${nf(P.m1)} kg`, x0 + L / 2, y0 + 74, GIV, fs); arrow(g, x0 + L + 11, y0 + 24, x0 + L + 11, y0 + 70, GIV, 2, 8); label(g, `m_p = ${nf(P.mp)} kg`, x0 + L + 11, y0 + 84, GIV, fs);
      dimH(g, x0, x0 + L, y0 - 32, `l = ${nf(P.l)} m`, GIV, fs); label(g, ask("τ"), x0 - 6, y0 - 40, ASK, fs + 1, "right"); },
    draw(g, W, H, t, P) { bg(g, W, H); const fs = fsz(W), tq = holdT(P), I = holdI(P), x0 = W * 0.12, y0 = H * 0.42, L = W * 0.46, sag = 0.02 * Math.sin(t * 2) * 0;
      line(g, [[x0, y0], [x0 + L, y0 + sag]], C.steel, 12); circ(g, x0, y0, 12, "#37474f", LINE, 2); poly(g, [[x0 + L - 4, y0 - 14], [x0 + L + 26, y0 - 14], [x0 + L + 26, y0 + 22], [x0 + L - 4, y0 + 22]], "rgba(255,179,64,.5)", LINE, 2);
      g.strokeStyle = C.warm; g.lineWidth = 3; g.beginPath(); g.arc(x0, y0, 28, -2.4, -0.3); g.stroke(); arrow(g, x0 + 28 * Math.cos(-0.3), y0 + 28 * Math.sin(-0.3), x0 + 28 * Math.cos(-0.2) + 2, y0 + 28 * Math.sin(-0.2) + 4, C.warm, 3, 8);
      const gm = (x, m, c) => { const h = 20 + 14 * m; arrow(g, x, y0 + 10, x, y0 + 10 + h, c, 2.5, 8); }; gm(x0 + L / 2, P.m1, C.ice); gm(x0 + L + 11, P.mp, C.ice);
      label(g, shown(P, "τ", nf(tq, 4), "N·m"), W * 0.8, H * 0.22, C.good, fs + 1); label(g, `motor: τ / (N η) = ${qz(P, nf(tq / (P.N * P.eta), 3))} N·m`, W * 0.8, H * 0.4, C.ice, fs - 1); label(g, `current = ${qz(P, nf(I, 3))} A`, W * 0.8, H * 0.56, C.ink, fs);
      label(g, `held still: P = I²R heats the motor, no work done`, W * 0.8, H * 0.74, C.dim, fs - 3); },
    readout: (P) => roTex(P, T`\tau = g\left(m\frac{l}{2} + m_p l\right) = 9.81 \times (${fmt(P.m1)} \times ${fmt(P.l / 2, 3)} + ${fmt(P.mp)} \times ${fmt(P.l)})`, fmt(holdT(P), 3), T`\mathrm{N\,m}`) };
  add({ id: "rob-hs-torque", cat: "robot", level: "hs", title: "Holding an arm out straight", lab: { robot: "pendulum", tab: "dyn" },
    story: "A robot holds its arm horizontal with a parcel at the end. Gravity pulls on the arm's own mass (acting at its middle) and on the parcel (at the tip). The shoulder motor must supply the same torque to keep it still.",
    given: [["Material properties", "Arm mass", "m", "1.5", T`\mathrm{kg}`], ["Dimensions", "Arm length", "l", "0.50", T`\mathrm{m}`], ["Conditions", "Payload at the tip", T`m_p`, "0.5", T`\mathrm{kg}`]],
    ask: T`What torque $\tau$ must the shoulder supply?`, unit: "N·m", tol: 0.02,
    formulas: [{ name: "Torque = force × lever arm", tex: T`\tau = m g\,\frac{l}{2} + m_p g\,l`, vars: [["g", "9.81", T`\mathrm{m/s^2}`]] }],
    steps: [T`Arm: $1.5 \times 9.81 \times 0.25 = 3.68\ \mathrm{N\,m}$.`, T`Payload: $0.5 \times 9.81 \times 0.50 = 2.45\ \mathrm{N\,m}$.`], result: T`\tau \approx 6.13\ \mathrm{N\,m}`,
    explain: "Through a 50:1 gearbox with 80 % efficiency the motor itself only needs 6.13 / 40 = 0.153 N·m, which a motor with K_t = 0.05 N·m/A makes with 3.1 A. The torque is largest when the arm is horizontal: raised to 60° it drops by half (cos 60°)." });

  const pdKd = (P) => 2 * P.z * P.wn * P.J;
  V["rob-uni-pd"] = { params: [par("J", "Joint inertia J", "kg·m²", 0.02, 0.002, 0.2, 0.001), par("wn", "Wanted natural frequency ω_n", "rad/s", 10, 2, 40, 0.5), par("z", "Wanted damping ratio ζ", "", 0.7, 0.2, 1.5, 0.05)], ans: pdKd,
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W); const bx = (x, s) => { poly(g, [[x, H * 0.4], [x + W * 0.16, H * 0.4], [x + W * 0.16, H * 0.6], [x, H * 0.6]], "rgba(40,60,90,.9)", LINE, 2); label(g, s, x + W * 0.08, H * 0.5, GIV, fs - 1); };
      line(g, [[W * 0.04, H * 0.5], [W * 0.14, H * 0.5]], LINE, 2); circ(g, W * 0.16, H * 0.5, 10, null, LINE, 2); bx(W * 0.24, "K_p + K_d s"); line(g, [[W * 0.18, H * 0.5], [W * 0.24, H * 0.5]], LINE, 2); line(g, [[W * 0.4, H * 0.5], [W * 0.5, H * 0.5]], LINE, 2); bx(W * 0.5, "1 / (J s²)");
      line(g, [[W * 0.66, H * 0.5], [W * 0.84, H * 0.5]], LINE, 2); line(g, [[W * 0.76, H * 0.5], [W * 0.76, H * 0.78], [W * 0.16, H * 0.78], [W * 0.16, H * 0.52 + 10]], LINE, 2);
      label(g, "θ_ref", W * 0.06, H * 0.42, GIV, fs); label(g, "θ", W * 0.86, H * 0.42, GIV, fs); label(g, `J = ${nf(P.J)} kg·m², ω_n = ${nf(P.wn)} rad/s, ζ = ${nf(P.z)}`, W * 0.5, H * 0.16, GIV, fs); label(g, ask("K_d"), W * 0.32, H * 0.3, ASK, fs + 1); },
    draw(g, W, H, t, P) { bg(g, W, H); const fs = fsz(W), wn = P.wn, z = P.z, Tm = 8 / (z * wn), u = loop(t, 5), y = (tt) => { if (z < 1) { const wd = wn * Math.sqrt(1 - z * z); return 1 - Math.exp(-z * wn * tt) * (Math.cos(wd * tt) + z / Math.sqrt(1 - z * z) * Math.sin(wd * tt)); } const a = wn * (z - Math.sqrt(z * z - 1)), b = wn * (z + Math.sqrt(z * z - 1)); return Math.abs(b - a) < 1e-9 ? 1 - Math.exp(-wn * tt) * (1 + wn * tt) : 1 - (b * Math.exp(-a * tt) - a * Math.exp(-b * tt)) / (b - a); };
      graph(g, W * 0.06, H * 0.14, W * 0.56, H * 0.64, (q) => y(q * Tm) - 1 + 0.3 * 0, 0, 1, u, C.ice, "joint angle after a step (1 = target)"); const os = z < 1 ? 100 * Math.exp(-PI * z / Math.sqrt(1 - z * z)) : 0;
      label(g, `K_p = J ω_n² = ${qz(P, nf(P.J * wn * wn, 3))} N·m/rad`, W * 0.82, H * 0.24, C.ice, fs - 1); label(g, shown(P, "K_d", nf(pdKd(P), 3), "N·m·s/rad"), W * 0.82, H * 0.42, C.good, fs); label(g, `overshoot ${nf(os, 2)} %`, W * 0.82, H * 0.6, C.ink, fs - 1); label(g, `settles in ≈ ${nf(4 / (z * wn), 3)} s`, W * 0.82, H * 0.74, C.dim, fs - 2); },
    readout: (P) => roTex(P, T`J s^2 + K_d s + K_p = J(s^2 + 2\zeta\omega_n s + \omega_n^2)\ \Rightarrow\ K_d = 2\zeta\omega_n J = 2 \times ${fmt(P.z)} \times ${fmt(P.wn)} \times ${fmt(P.J, 3)}`, fmt(pdKd(P), 3), T`\mathrm{N\,m\,s/rad}`) };
  add({ id: "rob-uni-pd", cat: "robot", level: "uni", title: "Choosing PD gains by pole placement", lab: { robot: "pendulum", tab: "tune" },
    story: "A robot joint with inertia J (gravity compensated) is driven by a PD controller, τ = K_p(θ_ref − θ) − K_d θ̇. The closed loop is a mass-spring-damper. Matching its characteristic equation to s² + 2ζω_n s + ω_n² places the poles where you want them.",
    given: [["Material properties", "Joint inertia", "J", "0.020", T`\mathrm{kg\,m^2}`], ["Conditions", "Wanted natural frequency", T`\omega_n`, "10", T`\mathrm{rad/s}`], ["Conditions", "Wanted damping ratio", T`\zeta`, "0.70", ""]],
    ask: T`What derivative gain $K_d$ is needed?`, unit: "N·m·s/rad", tol: 0.02,
    formulas: [{ name: "Closed loop of a PD-controlled inertia", tex: T`J\ddot\theta + K_d\dot\theta + K_p\theta = K_p\theta_{ref}\ \Rightarrow\ K_p = J\omega_n^2,\quad K_d = 2\zeta\omega_n J`, vars: [[T`\omega_n`, "natural frequency", T`\mathrm{rad/s}`], [T`\zeta`, "damping ratio", ""]] }],
    steps: [T`$K_p = 0.02 \times 10^2 = 2.0\ \mathrm{N\,m/rad}$.`, T`$K_d = 2 \times 0.7 \times 10 \times 0.02$.`], result: T`K_d = 0.28\ \mathrm{N\,m\,s/rad}`,
    explain: "ζ = 0.7 gives about 4.6 % overshoot and a fast settle (≈ 4/(ζω_n) = 0.57 s). Doubling ω_n quadruples K_p: the real limits are motor torque saturation, sensor noise amplified by K_d, and the structure's own resonances." });

  const lqrK = (P) => { const a = P.a, b = P.b, q = P.q, r = P.r, Pp = r * (a + Math.sqrt(a * a + q * b * b / r)) / (b * b); return b * Pp / r; };
  V["rob-uni-lqr"] = { params: [par("a", "Plant a (ẋ = a x + b u)", "1/s", 1, -2, 5, 0.1), par("b", "Input gain b", "", 1, 0.2, 5, 0.1), par("q", "State weight Q", "", 100, 1, 1000, 1), par("r", "Effort weight R", "", 1, 0.05, 20, 0.05)], ans: lqrK,
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W); label(g, `ẋ = a x + b u,  a = ${nf(P.a)} (unstable), b = ${nf(P.b)}`, W * 0.5, H * 0.18, GIV, fs); label(g, `J = ∫ (Q x² + R u²) dt,  Q = ${nf(P.q)}, R = ${nf(P.r)}`, W * 0.5, H * 0.34, GIV, fs); label(g, "u = −K x", W * 0.5, H * 0.5, GIV, fs + 1); label(g, ask("K"), W * 0.5, H * 0.7, ASK, fs + 3); },
    draw(g, W, H, t, P) { bg(g, W, H); const fs = fsz(W), Kk = lqrK(P), pc = P.a - P.b * Kk, Tm = Math.min(10, 6 / Math.max(0.05, -pc)), u = loop(t, 5);
      graph(g, W * 0.06, H * 0.12, W * 0.56, H * 0.34, (q) => 2 * Math.exp(pc * q * Tm) - 1, 0, 1, u, C.ice, "state x (starts at 1)"); graph(g, W * 0.06, H * 0.56, W * 0.56, H * 0.34, (q) => cl(-Kk * Math.exp(pc * q * Tm) / Math.max(1, Kk), -1, 1), 0, 1, u, C.warm, "control effort u");
      label(g, shown(P, "K", nf(Kk, 4), ""), W * 0.82, H * 0.24, C.good, fs + 1); label(g, `closed-loop pole a − bK = ${qz(P, nf(pc, 3))}`, W * 0.82, H * 0.42, C.ice, fs - 1); label(g, "raise Q: faster, more effort", W * 0.82, H * 0.6, C.dim, fs - 2); label(g, "raise R: gentler, slower", W * 0.82, H * 0.72, C.dim, fs - 2); },
    readout: (P) => roTex(P, T`2aP - \frac{b^2}{R}P^2 + Q = 0,\ \ K = \frac{bP}{R} = \frac{a + \sqrt{a^2 + Q b^2/R}}{b}`, fmt(lqrK(P), 3), "") };
  add({ id: "rob-uni-lqr", cat: "robot", level: "uni", title: "LQR for an unstable joint", lab: { robot: "twoLink", tab: "bal" },
    story: "Linear-quadratic regulation chooses the gain that minimises J = ∫(Q x² + R u²) dt: Q penalises error, R penalises effort. For one state the Riccati equation is a quadratic you can solve by hand. Here the open loop ẋ = x is unstable (it doubles every 0.7 s).",
    given: [["Conditions", "Plant", T`\dot x = a x + b u`, T`a = 1,\ b = 1`, ""], ["Conditions", "Weights", T`Q,\ R`, "100, 1", ""]],
    ask: T`What is the optimal feedback gain $K$ in $u = -Kx$?`, unit: "", tol: 0.01,
    formulas: [{ name: "Scalar algebraic Riccati equation", tex: T`2aP - \frac{b^2 P^2}{R} + Q = 0,\qquad K = \frac{bP}{R}`, vars: [["P", "Riccati solution (positive root)", ""]] }],
    steps: [T`$-P^2 + 2P + 100 = 0 \Rightarrow P = 1 + \sqrt{101} = 11.05$.`, T`$K = bP/R = 11.05$; the closed loop is $\dot x = (1 - 11.05)x = -10.05\,x$.`], result: T`K \approx 11.05`,
    explain: "As Q/R grows, K → √(Q/R) + a: LQR moves the pole far to the left (fast) but asks for more effort. The same recipe with matrices balances the cart-pole in the Robotics Lab: there the 4×4 Riccati equation is solved numerically." });

  const znKi = (P) => 1.2 * P.Ku / P.Tu;
  V["rob-uni-zn"] = { params: [par("Ku", "Ultimate gain K_u", "", 8, 1, 50, 0.5), par("Tu", "Oscillation period T_u", "s", 0.5, 0.05, 5, 0.05)], ans: znKi,
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), gx = W * 0.08, gy = H * 0.3, gw = W * 0.56, gh = H * 0.4; line(g, [[gx, gy + gh / 2], [gx + gw, gy + gh / 2]], LINE, 1); line(g, Array.from({ length: 200 }, (_, i) => [gx + gw * i / 199, gy + gh / 2 - gh * 0.45 * Math.sin(2 * PI * 3.2 * i / 199)]), GIV, 2);
      dimH(g, gx + gw * 0.078, gx + gw * 0.39, gy - 8, `T_u = ${nf(P.Tu)} s`, GIV, fs); label(g, `P-only gain raised until steady oscillation: K_u = ${nf(P.Ku)}`, W * 0.5, H * 0.12, GIV, fs - 1); label(g, ask("K_i"), W * 0.82, H * 0.5, ASK, fs + 2); },
    draw(g, W, H, t, P) { bg(g, W, H); const fs = fsz(W), Kp = 0.6 * P.Ku, Ki = znKi(P), Kd = 0.075 * P.Ku * P.Tu, u = loop(t, 6), Tm = 6 * P.Tu, wu = 2 * PI / P.Tu;
      const resp = (tt) => 1 - Math.exp(-0.9 * wu * tt / 2.2) * Math.cos(0.75 * wu * tt) ;
      graph(g, W * 0.06, H * 0.14, W * 0.56, H * 0.6, (q) => cl(resp(q * Tm) - 0.5, -1, 1), 0, 1, u, C.ice, "closed-loop step with the Z-N PID (typical ~25 % overshoot)");
      label(g, `K_p = 0.6 K_u = ${qz(P, nf(Kp, 3))}`, W * 0.82, H * 0.22, C.ice, fs - 1); label(g, shown(P, "K_i", nf(Ki, 4), "1/s"), W * 0.82, H * 0.38, C.good, fs + 1); label(g, `K_d = 0.075 K_u T_u = ${qz(P, nf(Kd, 3))} s`, W * 0.82, H * 0.54, C.ice, fs - 1);
      label(g, "a starting point: then detune", W * 0.82, H * 0.72, C.dim, fs - 2); },
    readout: (P) => roTex(P, T`K_i = \frac{K_p}{T_i} = \frac{0.6K_u}{T_u/2} = \frac{1.2 \times ${fmt(P.Ku)}}{${fmt(P.Tu)}}`, fmt(znKi(P), 3), T`\mathrm{s^{-1}}`) };
  add({ id: "rob-uni-zn", cat: "robot", level: "uni", title: "Ziegler-Nichols: gains from an experiment", lab: { robot: "pendulum", tab: "tune" },
    story: "With integral and derivative action off, the proportional gain is raised until the joint oscillates steadily. That ultimate gain K_u and the period T_u of the oscillation are all the classic Ziegler-Nichols rules need: K_p = 0.6 K_u, T_i = T_u/2, T_d = T_u/8.",
    given: [["Conditions", "Ultimate gain", T`K_u`, "8.0", ""], ["Conditions", "Oscillation period", T`T_u`, "0.50", T`\mathrm{s}`]],
    ask: T`What is the integral gain $K_i = K_p / T_i$?`, unit: "1/s", tol: 0.01,
    formulas: [{ name: "Ziegler-Nichols (closed-loop) PID", tex: T`K_p = 0.6K_u,\quad T_i = \frac{T_u}{2},\quad T_d = \frac{T_u}{8},\quad K_i = \frac{K_p}{T_i},\ K_d = K_p T_d`, vars: [] }],
    steps: [T`$K_p = 0.6 \times 8 = 4.8$, $T_i = 0.25\ \mathrm{s}$.`, T`$K_i = 4.8 / 0.25$.`], result: T`K_i = 19.2\ \mathrm{s^{-1}}\ (K_d = 0.3\ \mathrm{s})`,
    explain: "Ziegler-Nichols tunes for quarter-amplitude decay: fast, but with large overshoot. The relay auto-tune in the Robotics Lab finds K_u and T_u without risky oscillation; SIMC or Cohen-Coon from a step test, LQR and pole placement are the alternatives it compares." });

  /* ================================================================ COMBUSTION */
  const CB = () => FS.Comb, MEMO = new Map();
  // equilibrium solves are slow: compute once per input and keep the result (null when the solver is missing or fails)
  const memo = (key, f) => { if (!MEMO.has(key)) { let v = null; try { v = FS.Comb ? f(FS.Comb) : null; } catch (e) { v = null; } MEMO.set(key, v); } return MEMO.get(key); };
  const flame = (g, x, y, w, h, t, k, col) => { for (let i = 0; i < 9; i++) { const ph = t * 6 + i * 1.7, hh = h * (0.6 + 0.4 * Math.sin(ph) * 0.3 + 0.15 * rnd(i + k)), xx = x + (i - 4) * w / 10;
      const gr = g.createLinearGradient(xx, y, xx, y - hh); gr.addColorStop(0, col ? col[0] : "rgba(80,140,255,.85)"); gr.addColorStop(0.35, col ? col[1] : "rgba(255,180,60,.75)"); gr.addColorStop(1, "rgba(255,80,30,0)"); g.fillStyle = gr; g.beginPath(); g.moveTo(xx - w / 12, y); g.quadraticCurveTo(xx + 3 * Math.sin(ph), y - hh * 0.6, xx, y - hh); g.quadraticCurveTo(xx + 3 * Math.cos(ph), y - hh * 0.6, xx + w / 12, y); g.fill(); } };
  const afrF = (P) => { const n = P.c + P.h / 4; return n * 4.76 * 28.97 / (12.011 * P.c + 1.008 * P.h); };
  V["comb-hs-afr"] = { params: [par("c", "Carbon atoms in the fuel (C_x)", "", 1, 1, 12, 1), par("h", "Hydrogen atoms (H_y)", "", 4, 0, 26, 1)], ans: afrF,
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W); label(g, `C${P.c > 1 ? P.c : ""}H${P.h} + ${nf(P.c + P.h / 4)} (O₂ + 3.76 N₂)  →  ${P.c > 1 ? P.c : ""} CO₂ + ${nf(P.h / 2)} H₂O + ${nf(3.76 * (P.c + P.h / 4), 3)} N₂`, W * 0.5, H * 0.3, GIV, fs);
      label(g, "air: 21 % O₂ + 79 % N₂ by moles, M_air = 28.97 g/mol", W * 0.5, H * 0.48, GIV, fs - 1); label(g, ask("AFR (kg air / kg fuel)"), W * 0.5, H * 0.7, ASK, fs + 1); },
    draw(g, W, H, t, P) { bg(g, W, H); const fs = fsz(W), a = afrF(P), n = P.c + P.h / 4; const by = H * 0.8, bw = W * 0.07;
      const bar = (x, v, vmax, col, lab) => { const hh = H * 0.55 * v / vmax; poly(g, [[x, by], [x + bw, by], [x + bw, by - hh], [x, by - hh]], col); label(g, lab, x + bw / 2, by + 14, C.dim, fs - 3); };
      bar(W * 0.1, 1, a + 1, C.warm, "1 kg fuel"); bar(W * 0.22, a, a + 1, C.cold, `${nf(a, 3)} kg air`); flame(g, W * 0.45, by, W * 0.16, H * 0.4, t, 3);
      label(g, shown(P, "AFR", nf(a, 4), ""), W * 0.78, H * 0.25, C.good, fs + 1); label(g, `O₂ needed: ${nf(n, 3)} mol per mol fuel`, W * 0.78, H * 0.4, C.ice, fs - 1); label(g, `fuel share Y_f = ${qz(P, nf(1 / (1 + a), 3))}`, W * 0.78, H * 0.55, C.ink, fs - 1);
      const st0 = P.c === 1 && P.h === 4 ? memo("afr", (Cb) => Cb.stoich("CH4", "air")) : null; label(g, st0 ? `app's thermo data: ${nf(st0, 4)}` : "", W * 0.78, H * 0.72, C.dim, fs - 2); },
    readout: (P) => roTex(P, T`AFR = \frac{(x + y/4)\times 4.76 \times 28.97}{12.011x + 1.008y} = \frac{${fmt(P.c + P.h / 4)} \times 137.9}{${fmt(12.011 * P.c + 1.008 * P.h, 4)}}`, fmt(afrF(P), 3), "") };
  add({ id: "comb-hs-afr", cat: "comb", level: "hs", title: "How much air does methane need?", lab: null,
    story: "Natural gas (methane, CH₄) burns completely to carbon dioxide and water. Each CH₄ needs 2 O₂, and air brings 3.76 molecules of nitrogen with every O₂. Burners and engines are set by this air-fuel ratio.",
    given: [["Conditions", "Fuel", "", T`\mathrm{CH_4}\ (16.04\ \mathrm{g/mol})`, ""], ["Material properties", "Air", "", T`\mathrm{O_2 + 3.76\,N_2}\ (28.97\ \mathrm{g/mol})`, ""]],
    ask: T`What is the stoichiometric air-fuel ratio by mass?`, unit: "", tol: 0.01,
    formulas: [{ name: "Complete combustion of a hydrocarbon in air", tex: T`\mathrm{C_xH_y} + \left(x + \tfrac{y}{4}\right)(\mathrm{O_2} + 3.76\,\mathrm{N_2}) \to x\,\mathrm{CO_2} + \tfrac{y}{2}\mathrm{H_2O} + 3.76\left(x + \tfrac{y}{4}\right)\mathrm{N_2}`, vars: [] }],
    steps: [T`Air per mole of CH₄: $2 \times 4.76 = 9.52\ \mathrm{mol}$, i.e. $9.52 \times 28.97 = 275.8\ \mathrm{g}$.`, T`$AFR = 275.8 / 16.04$.`], result: T`AFR \approx 17.2`,
    explain: "So a kilogram of methane needs 17.2 kg (about 14 m³) of air. Less air (rich, φ > 1) leaves CO and soot; more (lean) runs cooler and cleaner. Petrol's AFR is about 14.7, hydrogen's 34.3." });

  const powF = (P) => P.m * 1e-3 * P.LHV;
  V["comb-hs-power"] = { params: [par("m", "Gas flow ṁ", "g/s", 0.2, 0.02, 2, 0.01), par("LHV", "Lower heating value", "MJ/kg", 50, 10, 120, 0.5)], ans: (P) => powF(P) * 1e3,
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), x = W * 0.35, y = H * 0.7; poly(g, [[x - 60, y], [x + 60, y], [x + 50, y + 20], [x - 50, y + 20]], "rgba(120,140,160,.6)", LINE, 2); flame(g, x, y, 110, H * 0.35, 0, 1); line(g, [[W * 0.05, y + 10], [x - 55, y + 10]], LINE, 3);
      label(g, `ṁ = ${nf(P.m)} g/s methane`, W * 0.15, y + 34, GIV, fs); label(g, `LHV = ${nf(P.LHV)} MJ/kg`, W * 0.72, H * 0.3, GIV, fs); label(g, ask("P (kW)"), W * 0.72, H * 0.5, ASK, fs + 1); },
    draw(g, W, H, t, P) { bg(g, W, H); const fs = fsz(W), Pw = powF(P) * 1e3, x = W * 0.3, y = H * 0.72; poly(g, [[x - 60, y], [x + 60, y], [x + 50, y + 20], [x - 50, y + 20]], "rgba(120,140,160,.6)", LINE, 2); flame(g, x, y, 110, H * 0.25 + H * 0.3 * cl(Pw / 20, 0, 1), t, 1);
      poly(g, [[x - 70, y - H * 0.6], [x + 70, y - H * 0.6], [x + 60, y - H * 0.45], [x - 60, y - H * 0.45]], "rgba(150,160,175,.8)", LINE, 2);
      label(g, shown(P, "P", nf(Pw, 4), "kW"), W * 0.75, H * 0.3, C.good, fs + 1); label(g, `boils 1 L of water in ≈ ${qz(P, nf(4186 * 80 / (Pw * 1e3 * 0.4), 3))} s (40 % to the pot)`, W * 0.75, H * 0.48, C.ice, fs - 2); label(g, `CO₂ made: ${nf(P.m * 44 / 16, 3)} g/s`, W * 0.75, H * 0.64, C.dim, fs - 2); },
    readout: (P) => roTex(P, T`P = \dot m\,\mathrm{LHV} = ${fmt(P.m * 1e-3, 4)}\ \mathrm{kg/s} \times ${fmt(P.LHV)}\times10^6\ \mathrm{J/kg}`, fmt(powF(P), 3), T`\mathrm{kW}`) };
  add({ id: "comb-hs-power", cat: "comb", level: "hs", title: "The power of a gas burner", lab: null,
    story: "A large gas burner on a cooker burns 0.2 grams of methane every second. Burning releases the fuel's heating value; the lower heating value (LHV) counts the water in the exhaust as vapour, as it leaves a flame.",
    given: [["Conditions", "Methane flow", T`\dot m`, "0.20", T`\mathrm{g/s}`], ["Material properties", "Lower heating value of methane", "LHV", "50.0", T`\mathrm{MJ/kg}`]],
    ask: T`What heat output $P$ does the burner give?`, unit: "kW", tol: 0.01,
    formulas: [{ name: "Heat release rate", tex: T`P = \dot m\,\mathrm{LHV}`, vars: [[T`\dot m`, "fuel mass flow", T`\mathrm{kg/s}`]] }],
    steps: [T`$\dot m = 0.20\ \mathrm{g/s} = 2.0\times10^{-4}\ \mathrm{kg/s}$.`, T`$P = 2.0\times10^{-4} \times 50.0\times10^6\ \mathrm{W}$.`], result: T`P = 10\ \mathrm{kW}`,
    explain: "10 kW is a big wok burner; a normal ring is 2-3 kW. Methane has a high heating value per kilogram (petrol 43, hydrogen 120 MJ/kg) because hydrogen atoms release a lot of energy when they become water." });

  const tadF = (P) => P.T0 + (1 / (1 + 17.24 / P.phi)) * P.LHV * 1e6 / (P.cp * 1e3);   // lean or stoichiometric: all the fuel burns
  V["comb-uni-tad"] = { params: [par("phi", "Equivalence ratio φ", "", 1, 0.5, 1, 0.01), par("LHV", "LHV of methane", "MJ/kg", 50, 45, 55, 0.5), par("cp", "Mean c_p of the products", "kJ/(kg·K)", 1.4, 1.1, 1.7, 0.01), par("T0", "Inlet temperature", "K", 298, 250, 800, 1)], ans: tadF,
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), x = W * 0.3, y = H * 0.75; poly(g, [[x - 70, y], [x + 70, y], [x + 70, y + 12], [x - 70, y + 12]], "rgba(120,140,160,.6)", LINE, 2); flame(g, x, y, 130, H * 0.45, 0, 2);
      label(g, `CH₄ + air at φ = ${nf(P.phi)}, T₀ = ${nf(P.T0)} K`, W * 0.7, H * 0.2, GIV, fs); label(g, "no heat lost (adiabatic)", W * 0.7, H * 0.34, GIV, fs); label(g, `c_p ≈ ${nf(P.cp)} kJ/(kg·K)`, W * 0.7, H * 0.48, GIV, fs); label(g, ask("T_ad"), W * 0.7, H * 0.66, ASK, fs + 1); },
    draw(g, W, H, t, P) { bg(g, W, H); const fs = fsz(W), Ts = tadF(P); const eq = memo(`tad${P.phi}:${P.T0}`, (Cb) => { const m = Cb.mix({ fuel: "CH4", phi: P.phi, T: P.T0 }); return Cb.eqHP(m.b, m.h, 101325, 2000).T; }), Te = eq == null ? NaN : eq;
      const gx = Math.max(W * 0.08, 48), gy = H * 0.12, gw = W * 0.58 - gx, gh = H * 0.7, Tmin = 250, Tmax = 3000, Y = (T) => gy + gh * (1 - (T - Tmin) / (Tmax - Tmin)); line(g, [[gx, gy], [gx, gy + gh], [gx + gw, gy + gh]], LINE, 1.5);
      for (const T of [500, 1000, 1500, 2000, 2500]) { line(g, [[gx, Y(T)], [gx + gw, Y(T)]], "rgba(255,255,255,.06)", 1); txt(g, `${T} K`, gx - 4, Y(T), C.dim, 10, "right"); }
      const bar = (x, T, col, lab) => { if (!isFinite(T)) return; poly(g, [[x, gy + gh], [x + gw * 0.2, gy + gh], [x + gw * 0.2, Y(T)], [x, Y(T)]], col); label(g, lab, x + gw * 0.1, gy + gh + 14, C.dim, fs - 3); label(g, nf(T, 4) + " K", x + gw * 0.1, Y(T) - 10, col, fs - 2); };
      bar(gx + gw * 0.12, Ts, C.warm, "constant c_p"); if (isFinite(Te)) bar(gx + gw * 0.55, Te, C.ice, "equilibrium (CEA)"); flame(g, W * 0.78, H * 0.88, 90, H * 0.22 * (Ts / 2300), t, 2);
      label(g, shown(P, "T_ad", nf(Ts, 4), "K"), W * 0.78, H * 0.22, C.good, fs + 1); label(g, isFinite(Te) ? `full chemistry: ${nf(Te, 4)} K (dissociation)` : "", W * 0.78, H * 0.38, C.ice, fs - 2); },
    readout: (P) => roTex(P, T`T_{ad} \approx T_0 + \frac{Y_f\,\mathrm{LHV}}{\bar c_p} = ${fmt(P.T0)} + \frac{${fmt(1 / (1 + 17.24 / P.phi), 4)} \times ${fmt(P.LHV)}\times10^6}{${fmt(P.cp * 1e3)}}`, fmt(tadF(P), 0), T`\mathrm{K}`) };
  add({ id: "comb-uni-tad", cat: "comb", level: "uni", title: "Adiabatic flame temperature", lab: null,
    story: "If no heat escapes, all the heat released by burning warms the products. With a mean heat capacity this is one line of algebra. The real answer is a little lower because at 2000+ K some CO₂ and H₂O split back (dissociate), which absorbs heat; the live view compares with the full equilibrium (NASA CEA method) computed by the app.",
    given: [["Conditions", "Methane-air, stoichiometric", T`\varphi`, "1.0", ""], ["Material properties", "Fuel mass fraction", T`Y_f = 1/(1 + 17.24)`, "0.0548", ""], ["Material properties", "Lower heating value", "LHV", "50.0", T`\mathrm{MJ/kg}`], ["Material properties", "Mean c_p of products", T`\bar c_p`, "1.40", T`\mathrm{kJ/(kg\,K)}`], ["Conditions", "Inlet temperature", T`T_0`, "298", T`\mathrm{K}`]],
    ask: T`Estimate the adiabatic flame temperature $T_{ad}$.`, unit: "K", tol: 0.02,
    formulas: [{ name: "Energy balance (constant c_p)", tex: T`Y_f\,\mathrm{LHV} = \bar c_p\,(T_{ad} - T_0)`, vars: [[T`Y_f`, "fuel mass fraction", ""], [T`\bar c_p`, "mean specific heat", T`\mathrm{J/(kg\,K)}`]] }],
    steps: [T`Heat per kg of mixture: $0.0548 \times 50.0\ \mathrm{MJ} = 2.74\ \mathrm{MJ/kg}$.`, T`$\Delta T = 2.74\times10^6 / 1400 = 1958\ \mathrm{K}$, so $T_{ad} = 298 + 1958$.`], result: T`T_{ad} \approx 2256\ \mathrm{K}\ (\text{equilibrium: } 2226\ \mathrm{K})`,
    explain: "The estimate is within 1.5 % of the equilibrium value (2226 K, the same as NASA CEA). Lean mixtures burn cooler (φ = 0.6: about 1665 K), which is how gas turbines keep NOx low." });

  const sfF = (P) => P.er * P.SL;
  V["comb-hs-flame"] = { params: [par("SL", "Laminar burning velocity S_L", "m/s", 0.378, 0.1, 3, 0.005), par("er", "Expansion ratio ρ_u/ρ_b", "", 7.4, 2, 9, 0.1)], ans: sfF,
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), y0 = H * 0.36, y1 = H * 0.6, x0 = W * 0.08, x1 = W * 0.92, xf = W * 0.38; line(g, [[x0, y0], [x1, y0]], LINE, 3); line(g, [[x0, y1], [x1, y1]], LINE, 3); line(g, [[x0, y0], [x0, y1]], LINE, 4);
      poly(g, [[x0, y0], [xf, y0], [xf, y1], [x0, y1]], "rgba(255,120,40,.35)"); poly(g, [[xf, y0], [x1, y0], [x1, y1], [xf, y1]], "rgba(80,160,255,.15)"); line(g, [[xf, y0], [xf, y1]], C.warm, 3);
      label(g, "closed end", x0, y0 - 14, GIV, fs - 1, "left"); label(g, "burnt", (x0 + xf) / 2, (y0 + y1) / 2, GIV, fs); label(g, "fresh CH₄-air", (xf + x1) / 2, (y0 + y1) / 2, GIV, fs); label(g, ask("flame speed in the tube"), W * 0.5, H * 0.8, ASK, fs + 1); },
    draw(g, W, H, t, P) { bg(g, W, H); const fs = fsz(W), Vf = sfF(P), y0 = H * 0.3, y1 = H * 0.54, x0 = W * 0.06, x1 = W * 0.94, u = loop(t, 5), xf = x0 + (x1 - x0) * u;
      line(g, [[x0, y0], [x1, y0]], LINE, 3); line(g, [[x0, y1], [x1, y1]], LINE, 3); line(g, [[x0, y0], [x0, y1]], LINE, 4); poly(g, [[x0, y0], [xf, y0], [xf, y1], [x0, y1]], "rgba(255,120,40,.35)");
      for (let k = 0; k < 7; k++) { const yy = y0 + (y1 - y0) * (k + 0.5) / 7; flame(g, xf, yy + 4, 8, 14, t, k); }
      for (let k = 0; k < 14; k++) { const xx = xf + ((k * 0.07 + u * (P.er - 1) / P.er) % 1) * (x1 - xf); if (xx > xf + 6) circ(g, xx, y0 + (y1 - y0) * rnd(k), 2.5, C.cold); }
      arrow(g, xf + 20, H * 0.66, xf + 70, H * 0.66, C.warm, 2.5, 8); label(g, shown(P, "flame", nf(Vf, 4), "m/s"), W * 0.5, H * 0.76, C.good, fs + 1); label(g, `= ${nf(P.er)} × S_L: the burnt gas pushes the fresh gas ahead`, W * 0.5, H * 0.88, C.dim, fs - 2); },
    readout: (P) => roTex(P, T`V_f = \frac{\rho_u}{\rho_b}S_L = ${fmt(P.er)} \times ${fmt(P.SL, 3)}`, fmt(sfF(P), 3), T`\mathrm{m/s}`) };
  add({ id: "comb-hs-flame", cat: "comb", level: "hs", title: "A flame running down a tube", lab: { comb: "Flame in a closed tube" },
    story: "A tube full of methane-air is lit at its closed end. The flame eats into the fresh gas at the laminar burning velocity S_L, but the hot gas behind it expands about 7.4 times and, with nowhere to go at the closed end, pushes the flame and the fresh gas forward.",
    given: [["Material properties", "Laminar burning velocity (CH₄-air, φ = 1)", T`S_L`, "0.378", T`\mathrm{m/s}`], ["Material properties", "Expansion ratio", T`\rho_u/\rho_b`, "7.4", ""]],
    ask: T`How fast does the flame move along the tube?`, unit: "m/s", tol: 0.01,
    formulas: [{ name: "Mass balance across the flame", tex: T`\rho_u S_L = \rho_b u_b\ \Rightarrow\ V_f = \frac{\rho_u}{\rho_b}S_L\ (\text{burnt gas at rest at the closed end})`, vars: [] }],
    steps: [T`The burnt gas stays at rest against the closed end, so all its expansion moves the flame.`, T`$V_f = 7.4 \times 0.378$.`], result: T`V_f \approx 2.80\ \mathrm{m/s}`,
    explain: "This is why flames in pipes and mines accelerate dangerously; with obstacles they wrinkle, burn faster still, and can turn into a detonation. The app's reacting-flow solver runs exactly this tube in the Combustion examples." });

  const brayF = (P) => 100 * (1 - Math.pow(P.pr, -(P.g - 1) / P.g));
  V["comb-uni-brayton"] = { params: [par("pr", "Overall pressure ratio π", "", 30, 2, 60, 0.5), par("g", "γ of air", "", 1.4, 1.25, 1.4, 0.005)], ans: brayF,
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), y = H * 0.5; poly(g, [[W * 0.1, y - 50], [W * 0.38, y - 26], [W * 0.38, y + 26], [W * 0.1, y + 50]], "rgba(80,140,220,.35)", LINE, 2); poly(g, [[W * 0.38, y - 30], [W * 0.56, y - 30], [W * 0.56, y + 30], [W * 0.38, y + 30]], "rgba(255,120,40,.35)", LINE, 2);
      poly(g, [[W * 0.56, y - 26], [W * 0.8, y - 46], [W * 0.8, y + 46], [W * 0.56, y + 26]], "rgba(150,160,175,.35)", LINE, 2); label(g, "compressor", W * 0.24, y + 66, GIV, fs - 1); label(g, "combustor", W * 0.47, y + 66, GIV, fs - 1); label(g, "turbine", W * 0.68, y + 66, GIV, fs - 1);
      label(g, `π = ${nf(P.pr)}`, W * 0.24, y - 64, GIV, fs); label(g, ask("η_th"), W * 0.9, y, ASK, fs + 1); },
    draw(g, W, H, t, P) { bg(g, W, H); const fs = fsz(W), eta = brayF(P), gx = W * 0.08, gy = H * 0.14, gw = W * 0.5, gh = H * 0.66; line(g, [[gx, gy], [gx, gy + gh], [gx + gw, gy + gh]], LINE, 1.5);
      line(g, Array.from({ length: 60 }, (_, i) => { const p = 1 + 59 * i / 59; return [gx + gw * (p - 1) / 59, gy + gh * (1 - (1 - Math.pow(p, -(P.g - 1) / P.g)) / 0.75)]; }), C.ice, 2); circ(g, gx + gw * (P.pr - 1) / 59, gy + gh * (1 - eta / 100 / 0.75), 6, C.good);
      label(g, "η_th vs pressure ratio", gx + gw / 2, gy - 10, C.dim, fs - 2); txt(g, "60", gx + gw, gy + gh + 12, C.dim, 10); txt(g, "1", gx, gy + gh + 12, C.dim, 10); flame(g, W * 0.75, H * 0.88, 60, H * 0.16, t, 4);
      label(g, shown(P, "η_th", nf(eta, 4), "%"), W * 0.8, H * 0.3, C.good, fs + 1); label(g, `T rises ${qz(P, nf(Math.pow(P.pr, (P.g - 1) / P.g), 3))}× in the compressor`, W * 0.8, H * 0.46, C.ice, fs - 2); label(g, "ideal cycle; real engines ~40 %", W * 0.8, H * 0.6, C.dim, fs - 2); },
    readout: (P) => roTex(P, T`\eta_{th} = 1 - \pi^{-(\gamma - 1)/\gamma} = 1 - ${fmt(P.pr)}^{-${fmt((P.g - 1) / P.g, 4)}}`, fmt(brayF(P), 1), T`\%`) };
  add({ id: "comb-uni-brayton", cat: "comb", level: "uni", title: "Efficiency of a jet engine's core", lab: { comb: "Gas-turbine combustor" },
    story: "A jet engine's core follows the Brayton cycle: compress air, burn fuel at constant pressure, expand through the turbine. In the ideal cycle the thermal efficiency depends only on how much the air is compressed.",
    given: [["Conditions", "Overall pressure ratio", T`\pi`, "30", ""], ["Material properties", "Ratio of specific heats (air)", T`\gamma`, "1.40", ""]],
    ask: T`What is the ideal thermal efficiency $\eta_{th}$?`, unit: "%", tol: 0.01,
    formulas: [{ name: "Ideal Brayton cycle", tex: T`\eta_{th} = 1 - \frac{T_1}{T_2} = 1 - \pi^{-(\gamma - 1)/\gamma}`, vars: [[T`\pi`, "pressure ratio", ""]] }],
    steps: [T`$(\gamma - 1)/\gamma = 0.4/1.4 = 0.2857$; $30^{0.2857} = 2.642$.`, T`$\eta = 1 - 1/2.642$.`], result: T`\eta_{th} \approx 62.2\ \%`,
    explain: "Higher pressure ratios are why modern engines (π ≈ 40-60) beat the 1950s (π ≈ 10, 48 % ideal). Losses in the compressor and turbine, and the turbine-inlet temperature limit of the blades, bring real cores to about 40-50 %." });

  const ispF = (P) => P.ue / G0;
  V["comb-uni-isp"] = { params: [par("ue", "Effective exhaust velocity u_e", "m/s", 3000, 1500, 4600, 10), par("m", "Propellant flow ṁ", "kg/s", 100, 1, 600, 1)], ans: ispF,
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), y = H * 0.48, x0 = W * 0.12; poly(g, [[x0, y - 40], [x0 + W * 0.2, y - 40], [x0 + W * 0.28, y - 12], [x0 + W * 0.42, y - 52], [x0 + W * 0.42, y + 52], [x0 + W * 0.28, y + 12], [x0 + W * 0.2, y + 40], [x0, y + 40]], "rgba(120,140,160,.5)", LINE, 2);
      arrow(g, x0 + W * 0.45, y, x0 + W * 0.65, y, GIV, 3, 10); label(g, `u_e = ${nf(P.ue)} m/s`, x0 + W * 0.56, y - 22, GIV, fs); label(g, `ṁ = ${nf(P.m)} kg/s`, x0 + W * 0.1, y + 62, GIV, fs); label(g, ask("I_sp"), W * 0.86, y, ASK, fs + 1); },
    draw(g, W, H, t, P) { bg(g, W, H); const fs = fsz(W), Isp = ispF(P), F = P.m * P.ue, y = H * 0.48, x0 = W * 0.08, xe = x0 + W * 0.34;
      poly(g, [[x0, y - 34], [x0 + W * 0.16, y - 34], [x0 + W * 0.22, y - 10], [xe, y - 44], [xe, y + 44], [x0 + W * 0.22, y + 10], [x0 + W * 0.16, y + 34], [x0, y + 34]], "rgba(120,140,160,.6)", LINE, 2);
      for (let k = 0; k < 30; k++) { const q = (rnd(k) + t * P.ue / 2000) % 1, xx = xe + q * W * 0.32, yy = y + (rnd(k + 9) - 0.5) * (88 + q * 60); circ(g, xx, yy, 3 - 2 * q, `rgba(255,${(200 - 120 * q) | 0},80,${1 - q})`); }
      for (let i = 0; i < 6; i++) { const xx = xe + W * (0.04 + i * 0.045); g.strokeStyle = "rgba(255,255,255,.25)"; g.lineWidth = 1.5; g.beginPath(); g.ellipse(xx, y, 6, 40 + i * 6, 0, 0, 7); g.stroke(); }
      label(g, shown(P, "I_sp", nf(Isp, 4), "s"), W * 0.84, H * 0.24, C.good, fs + 1); label(g, `thrust F = ṁ u_e = ${qz(P, nf(F / 1e3, 4))} kN`, W * 0.84, H * 0.42, C.ice, fs - 1);
      const r = memo("isp", (Cb) => Cb.rocket({ fuel: "H2", oxid: "LOX", OF: 6, pc: 7e6, eps: 40 })); label(g, r ? `H₂/LOX (app's CEA): ${nf(r.IspVac, 4)} s vacuum` : "", W * 0.84, H * 0.6, C.dim, fs - 2); },
    readout: (P) => roTex(P, T`I_{sp} = \frac{F}{\dot m g_0} = \frac{u_e}{g_0} = \frac{${fmt(P.ue)}}{9.807}`, fmt(ispF(P), 1), T`\mathrm{s}`) };
  add({ id: "comb-uni-isp", cat: "comb", level: "uni", title: "Specific impulse of a rocket", lab: { comb: "Rocket engine" },
    story: "A rocket engine throws 100 kg of exhaust out every second at an effective 3000 m/s (exit pressure matched to the outside air). Specific impulse, thrust per weight-flow of propellant, is the rocket's 'miles per gallon' and is quoted in seconds.",
    given: [["Conditions", "Effective exhaust velocity", T`u_e`, "3000", T`\mathrm{m/s}`], ["Conditions", "Propellant mass flow", T`\dot m`, "100", T`\mathrm{kg/s}`], ["Material properties", "Standard gravity", T`g_0`, "9.807", T`\mathrm{m/s^2}`]],
    ask: T`What is the specific impulse $I_{sp}$?`, unit: "s", tol: 0.01,
    formulas: [{ name: "Thrust and specific impulse", tex: T`F = \dot m\,u_e + (p_e - p_a)A_e,\qquad I_{sp} = \frac{F}{\dot m\,g_0}`, vars: [[T`p_e = p_a`, "matched nozzle: no pressure term", ""]] }],
    steps: [T`Thrust $F = 100 \times 3000 = 300\ \mathrm{kN}$.`, T`$I_{sp} = 300\,000 / (100 \times 9.807) = 3000 / 9.807$.`], result: T`I_{sp} \approx 306\ \mathrm{s}`,
    explain: "306 s is typical of kerosene-oxygen at sea level. Hydrogen-oxygen reaches about 450 s in vacuum (the app's equilibrium solver gives 461 s at O/F = 6, ε = 40) because its light, hot exhaust leaves faster." });

  const chokeF = (P) => { const R = 8314.46 / P.M, gm = P.g; return P.pc * 1e6 * P.At * 1e-4 * Math.sqrt(gm / (R * P.Tc)) * Math.pow(2 / (gm + 1), (gm + 1) / (2 * (gm - 1))); };
  V["comb-uni-choke"] = { params: [par("pc", "Chamber pressure p_c", "MPa", 7, 0.5, 25, 0.1), par("At", "Throat area A_t", "cm²", 100, 5, 1000, 5), par("Tc", "Chamber temperature T_c", "K", 3500, 1500, 3800, 10), par("M", "Molar mass of the gas", "g/mol", 22, 10, 30, 0.1), par("g", "γ", "", 1.2, 1.1, 1.4, 0.005)], ans: chokeF,
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), y = H * 0.5, xt = W * 0.42; poly(g, [[W * 0.06, y - 60], [W * 0.28, y - 60], [xt, y - 18], [W * 0.75, y - 66], [W * 0.75, y + 66], [xt, y + 18], [W * 0.28, y + 60], [W * 0.06, y + 60]], "rgba(120,140,160,.4)", LINE, 2);
      dimV(g, xt, y - 18, y + 18, `A_t = ${nf(P.At)} cm²`, GIV, fs - 1); label(g, `p_c = ${nf(P.pc)} MPa, T_c = ${nf(P.Tc)} K`, W * 0.18, y - 78, GIV, fs - 1); label(g, `γ = ${nf(P.g)}, M = ${nf(P.M)} g/mol`, W * 0.18, y + 82, GIV, fs - 1); label(g, ask("ṁ"), W * 0.88, y, ASK, fs + 1); },
    draw(g, W, H, t, P) { bg(g, W, H); const fs = fsz(W), md = chokeF(P), y = H * 0.48, xt = W * 0.36, prof = (x) => x < W * 0.22 ? 56 : x < xt ? 56 - 40 * (x - W * 0.22) / (xt - W * 0.22) : 16 + 46 * (x - xt) / (W * 0.62 - xt);
      for (let x = W * 0.04; x < W * 0.62; x += 3) { const M = x < xt ? 0.2 + 0.8 * Math.pow((x - W * 0.04) / (xt - W * 0.04), 3) : 1 + 2.2 * (x - xt) / (W * 0.62 - xt), hue = 220 - 200 * cl(M / 3.2, 0, 1); line(g, [[x, y - prof(x)], [x, y + prof(x)]], `hsla(${hue},80%,55%,.55)`, 3); }
      line(g, Array.from({ length: 60 }, (_, i) => { const x = W * 0.04 + W * 0.58 * i / 59; return [x, y - prof(x)]; }), LINE, 2); line(g, Array.from({ length: 60 }, (_, i) => { const x = W * 0.04 + W * 0.58 * i / 59; return [x, y + prof(x)]; }), LINE, 2);
      line(g, [[xt, y - 20], [xt, y + 20]], C.warm, 2, [3, 3]); label(g, "M = 1 at the throat", xt, y + 76, C.warm, fs - 2); void t;
      label(g, shown(P, "ṁ", nf(md, 4), "kg/s"), W * 0.82, H * 0.26, C.good, fs + 1); label(g, `c* = p_c A_t / ṁ = ${qz(P, nf(P.pc * 1e6 * P.At * 1e-4 / md, 4))} m/s`, W * 0.82, H * 0.42, C.ice, fs - 2); label(g, "double p_c: double ṁ (and thrust)", W * 0.82, H * 0.58, C.dim, fs - 2); },
    readout: (P) => roTex(P, T`\dot m = p_c A_t\sqrt{\frac{\gamma}{R T_c}}\left(\frac{2}{\gamma + 1}\right)^{\frac{\gamma + 1}{2(\gamma - 1)}},\ R = \frac{8314}{${fmt(P.M)}}`, fmt(chokeF(P), 1), T`\mathrm{kg/s}`) };
  add({ id: "comb-uni-choke", cat: "comb", level: "uni", title: "How much gas a rocket throat passes", lab: { comb: "Rocket engine" },
    story: "In a rocket nozzle the flow speeds up to exactly the speed of sound at the narrowest point, the throat. Once the throat is choked, the mass flow depends only on the chamber pressure and temperature and on the throat area.",
    given: [["Conditions", "Chamber pressure", T`p_c`, "7.0", T`\mathrm{MPa}`], ["Dimensions", "Throat area", T`A_t`, "100", T`\mathrm{cm^2}`], ["Conditions", "Chamber temperature", T`T_c`, "3500", T`\mathrm{K}`], ["Material properties", "Gas", T`\gamma,\ M`, T`1.20,\ 22\ \mathrm{g/mol}`, ""]],
    ask: T`What mass flow $\dot m$ passes the throat?`, unit: "kg/s", tol: 0.02,
    formulas: [{ name: "Choked mass flow", tex: T`\dot m = p_c A_t\sqrt{\frac{\gamma}{R T_c}}\left(\frac{2}{\gamma + 1}\right)^{\frac{\gamma + 1}{2(\gamma - 1)}}`, vars: [["R", T`R_u / M = 8314 / M`, T`\mathrm{J/(kg\,K)}`]] }],
    steps: [T`$R = 8314/22 = 377.9\ \mathrm{J/(kg\,K)}$; $\sqrt{1.2/(377.9 \times 3500)} = 9.525\times10^{-4}$.`, T`$(2/2.2)^{5.5} = 0.5913$; $\dot m = 7\times10^6 \times 0.01 \times 9.525\times10^{-4} \times 0.5913$.`], result: T`\dot m \approx 39.4\ \mathrm{kg/s}`,
    explain: "The characteristic velocity c* = p_c A_t / ṁ ≈ 1777 m/s measures how well the propellants burn, independent of the nozzle. Engineers size the throat from the thrust they want, then the nozzle's area ratio from the altitude they fly at." });

  const cjF = (P) => Math.sqrt(2 * (P.g * P.g - 1) * P.Yf * P.LHV * 1e6);
  V["comb-uni-cj"] = { params: [par("Yf", "Fuel mass fraction Y_f", "", 0.0283, 0.01, 0.06, 0.0005), par("LHV", "Fuel LHV", "MJ/kg", 120, 40, 130, 1), par("g", "γ of the burnt gas", "", 1.2, 1.1, 1.35, 0.005)], ans: cjF,
    fig(g, W, H, P) { bp(g, W, H); const fs = fsz(W), y0 = H * 0.3, y1 = H * 0.62, xs = W * 0.5; line(g, [[W * 0.05, y0], [W * 0.95, y0]], LINE, 3); line(g, [[W * 0.05, y1], [W * 0.95, y1]], LINE, 3); poly(g, [[W * 0.05, y0], [xs, y0], [xs, y1], [W * 0.05, y1]], "rgba(255,120,40,.35)");
      line(g, [[xs, y0], [xs, y1]], C.hot, 4); arrow(g, xs + 10, (y0 + y1) / 2, xs + 70, (y0 + y1) / 2, ASK, 3, 9); label(g, "detonation front: shock + flame", xs, y0 - 14, GIV, fs - 1); label(g, "H₂-air at 1 atm", W * 0.75, y1 + 20, GIV, fs - 1); label(g, ask("D"), xs + 90, (y0 + y1) / 2, ASK, fs + 1, "left"); },
    draw(g, W, H, t, P) { bg(g, W, H); const fs = fsz(W), D = cjF(P), y0 = H * 0.26, y1 = H * 0.54, u = loop(t, 3), xs = W * 0.05 + W * 0.9 * u; const cj = memo("cj", (Cb) => Cb.cj({ fuel: "H2", phi: 1 }));
      line(g, [[W * 0.05, y0], [W * 0.95, y0]], LINE, 3); line(g, [[W * 0.05, y1], [W * 0.95, y1]], LINE, 3); poly(g, [[W * 0.05, y0], [xs, y0], [xs, y1], [W * 0.05, y1]], "rgba(255,120,40,.4)");
      for (let k = 0; k < 8; k++) { const yy = y0 + (y1 - y0) * (k + 0.5) / 8; line(g, [[xs - 10 - 8 * Math.sin(t * 20 + k), yy - 6], [xs, yy], [xs - 10 - 8 * Math.cos(t * 20 + k), yy + 6]], C.hot, 2); }
      label(g, shown(P, "D", nf(D, 4), "m/s"), W * 0.3, H * 0.7, C.good, fs + 1); label(g, cj ? `full CJ equilibrium (app): ${nf(cj.D, 4)} m/s, p₂/p₁ = ${nf(cj.p2 / 101325, 3)}` : "", W * 0.66, H * 0.7, C.ice, fs - 2);
      label(g, "a deflagration (normal flame) moves at a few m/s; a detonation at Mach ~5", W * 0.5, H * 0.86, C.dim, fs - 2); },
    readout: (P) => roTex(P, T`D \approx \sqrt{2(\gamma^2 - 1)\,q},\quad q = Y_f\,\mathrm{LHV} = ${fmt(P.Yf, 4)} \times ${fmt(P.LHV)}\times10^6`, fmt(cjF(P), 0), T`\mathrm{m/s}`) };
  add({ id: "comb-uni-cj", cat: "comb", level: "uni", title: "Speed of a hydrogen detonation", lab: { comb: "Detonation tube" },
    story: "In a detonation the flame is driven by its own shock wave, which heats the gas so much that it burns almost instantly behind it. The Chapman-Jouguet theory gives its speed; for a strong detonation a short formula needs only the heat released per kilogram of mixture and γ.",
    given: [["Material properties", "Hydrogen in stoichiometric H₂-air", T`Y_f`, "0.0283", ""], ["Material properties", "Lower heating value of H₂", "LHV", "120", T`\mathrm{MJ/kg}`], ["Material properties", "γ of the burnt gas", T`\gamma`, "1.20", ""]],
    ask: T`Estimate the detonation speed $D$.`, unit: "m/s", tol: 0.02,
    formulas: [{ name: "Strong CJ detonation", tex: T`D_{CJ} \approx \sqrt{2(\gamma^2 - 1)\,q}`, vars: [["q", "heat release per kg of mixture", T`\mathrm{J/kg}`]] }],
    steps: [T`$q = 0.0283 \times 120\times10^6 = 3.40\ \mathrm{MJ/kg}$.`, T`$D = \sqrt{2 \times 0.44 \times 3.40\times10^6}$.`], result: T`D \approx 1730\ \mathrm{m/s}\ (\text{measured} \approx 1970)`,
    explain: "The short formula ignores the fresh gas's own sound speed and the dissociation of the products, so it is about 12 % low; the app's equilibrium CJ solver gives 1966 m/s, within 0.2 % of the measured 1968 m/s. Rotating-detonation engines and pulse-detonation engines use this wave." });

  /* ---------------------------------------------------------------- register the views as animations (pv-<id>) */
  FS.probVizRegister();

  /* ================================================================ lessons */
  const L = FS.LESSONS, st = (title, text, anim, extra) => Object.assign({ title, text, anim }, extra || {}), an = (type, params, slider) => ({ type, params: Object.assign(FS.animDefaults(type), params || {}), slider: slider || null });
  L.push({ id: "L-circ-basics", cat: "circ", level: "hs", title: "Volts, amps and the LED resistor", summary: "Ohm's law, why every LED needs a resistor, and how two resistors turn 5 V into 3.3 V.",
    steps: [
      st("Current needs a push and a path", "A battery or a microcontroller pin pushes charge (voltage); it flows around a closed loop (current). A resistor sets how much flows for a given push.", an("pv-circ-hs-led", {}, "I"), { formula: { tex: T`V = I R`, vars: [["V", "voltage", T`\mathrm{V}`], ["I", "current", T`\mathrm{A}`], ["R", "resistance", T`\Omega`]] } }),
      st("A diode takes a fixed share", "An LED needs about 2 V (red) to 3 V (blue) to light, almost whatever the current. Whatever voltage is left over sits across the resistor, and that sets the current.", an("pv-circ-hs-led", {}, "Vf")),
      st("Quick check", "Find the resistor.", an("pv-circ-hs-led", { Vs: 3.3, Vf: 2.0, I: 5 }), { check: { q: T`A 3.3 V pin drives a red LED ($V_F = 2.0\ \mathrm{V}$) at 5 mA. What resistor, in ohms?`, answer: 260, unit: "Ω", tol: 0.02 } }),
      st("3.3 V and 5 V logic", "Modern boards (Pico, ESP32) run at 3.3 V and their pins are damaged by 5 V. Two resistors in series divide a 5 V signal down to a safe level.", an("pv-circ-hs-divider", {}, "R2"), { formula: { tex: T`V_{out} = V_{in}\frac{R_2}{R_1 + R_2}`, vars: [] } }),
      { title: "Solution", solution: { problem: "circ-hs-led" } }] });
  L.push({ id: "L-circ-timing", cat: "circ", level: "uni", title: "Timing, buses and heat", summary: "RC time constants, the 555 oscillator, I2C pull-ups, and how hot a MOSFET gets.",
    steps: [
      st("The RC time constant", "A capacitor charging through a resistor gets 63 % of the way in one time constant τ = RC, and is practically full after 5τ.", an("pv-circ-hs-rc", {}, "C"), { formula: { tex: T`V(t) = V_{cc}(1 - e^{-t/RC})`, vars: [] } }),
      st("An oscillator from two thresholds", "The 555 lets the capacitor swing between 1/3 and 2/3 of the supply: each half takes ln 2 · RC.", an("pv-circ-uni-555", {}, "R2")),
      st("Pull-ups are RC circuits too", "An I2C line is pulled high by a resistor charging the wiring's capacitance. Too large a resistor and the edges are too slow for 400 kHz.", an("pv-circ-uni-i2c", {}, "R"), { check: { q: T`With 2.2 kΩ pull-ups and 100 pF, what is the 30-70 % rise time, in ns?`, answer: 186.4, unit: "ns", tol: 0.02 } }),
      st("Power becomes heat", "A switch that is fully on is a small resistor: P = I²R. The heat must leave through a thermal resistance, so the chip runs θ·P hotter than the air.", an("pv-circ-uni-mosfet", {}, "I"), { formula: { tex: T`T_J = T_A + P_D\,\theta_{JA}`, vars: [] } }),
      { title: "Solution", solution: { problem: "circ-uni-555" } }] });
  L.push({ id: "L-foc-basics", cat: "circ", level: "hs", title: "Brushless motors: chasing the magnets", summary: "Why a BLDC needs a controller, electrical vs mechanical angle, and how pushing at 90° makes the most torque.",
    steps: [
      st("Magnets chase a rotating field", "A brushless motor has no brushes to switch its coils. A controller drives the three coils U, V, W so that their field turns, and the rotor's magnets follow it. With p pole pairs the field must cycle p times for every turn of the shaft.", an("pv-foc-hs-elec", {}, "n"), { formula: { tex: T`f_e = \frac{p\,n}{60}`, vars: [["p", "pole pairs", ""], ["n", "speed", T`\mathrm{rpm}`]] } }),
      st("Quick check", "A drone motor has 14 magnets.", an("pv-foc-hs-elec", { p: 7, n: 6000 }), { check: { q: T`A 7-pole-pair motor spins at 6000 rpm. What is the electrical frequency, in Hz?`, answer: 700, unit: "Hz", tol: 0.01 } }),
      st("Push at 90°", "The pull on a magnet is strongest when the field points 90 electrical degrees ahead of it, the q axis. Current along the magnet (d axis) makes no torque, only heat. Field-oriented control keeps the current on the q axis at every instant.", an("pv-foc-hs-torque", {}, "dl"), { formula: { tex: T`\tau = \tfrac32 K_e\,i_q\cos\delta`, vars: [] } }),
      st("Knowing where the rotor is", "To point the field 90° ahead, the controller must know the rotor angle. The AS5600 reads a magnet glued to the shaft end: 4096 counts per turn. At start-up the firmware holds the field still, lets the rotor settle, and stores that reading as electrical angle 0.", an("pv-foc-hs-elec", { p: 4, n: 600 }, "p"), { check: { q: T`The AS5600 gives 4096 counts per turn. How many counts is one electrical cycle on a 4-pole-pair motor?`, answer: 1024, unit: "counts", tol: 0.01 } }),
      { title: "Solution", solution: { problem: "foc-hs-torque" } }] });
  L.push({ id: "L-foc-ctrl", cat: "circ", level: "uni", title: "Field-oriented control step by step", summary: "Clarke and Park, voltage-mode current control, space-vector PWM, the top speed at 48 V, sensor delay and braking: the maths inside the ESP32-S3 + DRV8313 example.",
    steps: [
      st("Rotor axes make AC into DC", "Clarke turns the three phase quantities into one vector (α, β). Park turns that vector into rotor axes (d, q). A steady torque is then a constant i_q. The firmware does the inverse: from (u_d, u_q) back to three phase voltages.", an("pv-foc-uni-clarke", {}, "th"), { formula: { tex: T`i_q = -i_\alpha\sin\theta_e + i_\beta\cos\theta_e`, vars: [] } }),
      st("Space-vector PWM", "Three half-bridges give 8 switch states, and their averages fill a hexagon. Centring the duties (min-max injection) gives the largest circle, V_bus/√3 instead of V_bus/2.", an("pv-foc-uni-svpwm", {}, "Vb"), { check: { q: T`What is the largest phase-peak voltage SVPWM makes from a 60 V bus?`, answer: 34.64, unit: "V", tol: 0.01 } }),
      st("Current without a current sensor", "With a 4 Ω winding the resistor term dominates: set u_q = R i_q + K_e ω and the current follows. u_d = −ω_e L i_q cancels the inductance. The speed tops out when the vector reaches the circle.", an("pv-foc-uni-speed", {}, "Vb"), { formula: { tex: T`(R i_q + K_e\omega)^2 + (p\omega L i_q)^2 \le \left(\tfrac{V_{bus}}{\sqrt3}\right)^2`, vars: [] } }),
      st("The sensor is late", "The angle is read, used and then held for a whole loop. Meanwhile the rotor moves, so the firmware adds ω_e (dt/2 + 0.1 ms) to the angle.", an("pv-foc-uni-lag", {}, "dt"), { check: { q: T`4 pole pairs, 2500 rpm, 600 µs from reading to the middle of the PWM: lag in electrical degrees?`, answer: 36, unit: "°", tol: 0.02 } }),
      st("Braking fills the capacitor", "Negative i_q turns the motor into a generator. A supply that cannot sink current leaves the energy in the bus capacitor, and the voltage climbs towards the driver's 65 V limit.", an("pv-foc-uni-regen", {}, "n"), { check: { q: T`Same motor (J = 14.8×10⁻⁶ kg·m², 470 µF, 48 V) braking from 1500 rpm: final bus voltage?`, answer: 55.51, unit: "V", tol: 0.02 } }),
      { title: "Solution", solution: { problem: "foc-uni-speed" } }] });
  L.push({ id: "L-rob-kin", cat: "robot", level: "hs", title: "Robot arms: where the gripper goes", summary: "Forward kinematics, inverse kinematics, DH tables and the torque to hold a load.",
    steps: [
      st("Add up the links", "Each link is an arrow whose direction is the sum of the joint angles before it. Adding the arrows gives the gripper's position.", an("pv-rob-hs-reach", {}, "q2"), { formula: { tex: T`x = l_1\cos\theta_1 + l_2\cos(\theta_1 + \theta_2)`, vars: [] } }),
      st("Going backwards: inverse kinematics", "Given a target, the law of cosines gives the elbow angle. There are usually two answers (elbow up or down), and none if the target is too far.", an("pv-rob-uni-ik", {}, "x")),
      st("A table that describes any arm", "The Denavit-Hartenberg convention describes each joint with four numbers (θ, d, a, α). The tool's pose is the product of one 4×4 matrix per joint.", an("pv-rob-uni-dh", {}, "q3")),
      st("Holding still costs torque", "Gravity pulls on every link and on the payload. The motor must cancel that torque, even when the arm does not move.", an("pv-rob-hs-torque", {}, "mp"), { check: { q: T`A 1.0 kg arm, 0.4 m long, holds 0.25 kg at its tip, horizontal. Shoulder torque in N·m?`, answer: 2.943, unit: "N·m", tol: 0.02 } }),
      { title: "Solution", solution: { problem: "rob-hs-reach" } }] });
  L.push({ id: "L-rob-ctrl", cat: "robot", level: "uni", title: "Singularities and control gains", summary: "The Jacobian, singular poses, PD pole placement, LQR and Ziegler-Nichols tuning.",
    steps: [
      st("The Jacobian maps speeds", "v = J q̇: joint speeds in, gripper velocity out. Where det J → 0 (arm straight or folded) the arm loses a direction and needs huge joint speeds.", an("pv-rob-uni-sing", {}, "q2"), { formula: { tex: T`\det J = l_1 l_2\sin\theta_2`, vars: [] } }),
      st("Pole placement", "A PD-controlled joint is a mass-spring-damper. Choose ω_n (speed) and ζ (damping) and the gains follow.", an("pv-rob-uni-pd", {}, "z"), { check: { q: T`$J = 0.05\ \mathrm{kg\,m^2}$, $\omega_n = 8\ \mathrm{rad/s}$: what $K_p$ (N·m/rad)?`, answer: 3.2, unit: "N·m/rad", tol: 0.02 } }),
      st("LQR: weigh error against effort", "Instead of picking poles, pick how much you care about error (Q) and effort (R); the Riccati equation gives the best gain.", an("pv-rob-uni-lqr", {}, "q")),
      st("Gains from an experiment", "Ziegler-Nichols raises a P gain until the loop oscillates, then reads K_u and T_u off the oscillation.", an("pv-rob-uni-zn", {}, "Ku")),
      { title: "Solution", solution: { problem: "rob-uni-pd" } }] });
  L.push({ id: "L-comb-basics", cat: "comb", level: "hs", title: "Fuel, air and flames", summary: "How much air a fuel needs, how much heat it gives, and how fast a flame travels.",
    steps: [
      st("Balancing the burn", "Every carbon atom needs one O₂, every four hydrogen atoms another; air carries 3.76 N₂ with each O₂, so a lot of air goes in.", an("pv-comb-hs-afr", {}, "h"), { formula: { tex: T`\mathrm{CH_4 + 2(O_2 + 3.76N_2) \to CO_2 + 2H_2O + 7.52N_2}`, vars: [] } }),
      st("Heat out = fuel flow × heating value", "Each kilogram of fuel releases its heating value. Multiply by the flow to get the power.", an("pv-comb-hs-power", {}, "m"), { check: { q: T`A burner uses 0.06 g/s of methane (LHV 50 MJ/kg). Power in kW?`, answer: 3, unit: "kW", tol: 0.02 } }),
      st("Flames expand", "Burnt gas is about 7 times less dense, so in a closed tube the flame is pushed along much faster than it burns.", an("pv-comb-hs-flame", {}, "SL")),
      { title: "Solution", solution: { problem: "comb-hs-afr" } }] });
  L.push({ id: "L-comb-prop", cat: "comb", level: "uni", title: "Propulsion: turbines, rockets, detonations", summary: "Flame temperature, the Brayton cycle, specific impulse, choked nozzles and detonations.",
    steps: [
      st("How hot a flame gets", "All the heat released warms the products. A constant-c_p estimate lands within 2 % of full equilibrium chemistry; dissociation takes the rest.", an("pv-comb-uni-tad", {}, "phi")),
      st("Gas turbines", "Compress, burn, expand: the ideal efficiency depends only on the pressure ratio.", an("pv-comb-uni-brayton", {}, "pr"), { formula: { tex: T`\eta = 1 - \pi^{-(\gamma - 1)/\gamma}`, vars: [] } }),
      st("Rockets", "Thrust is mass flow times exhaust speed; specific impulse is exhaust speed divided by g₀. The choked throat fixes the mass flow.", an("pv-comb-uni-choke", {}, "pc"), { check: { q: T`An engine has $u_e = 4400\ \mathrm{m/s}$. What is its $I_{sp}$ in seconds?`, answer: 448.7, unit: "s", tol: 0.02 } }),
      st("Detonations", "A shock that carries its own flame: thousands of metres per second instead of a few.", an("pv-comb-uni-cj", {}, "Yf")),
      { title: "Solution", solution: { problem: "comb-uni-isp" } }] });
  for (const c of [["circ", "Circuits & electronics"], ["robot", "Robotics & control"], ["comb", "Combustion & propulsion"]]) if (FS.LESSON_CATS && !FS.LESSON_CATS.some((x) => x[0] === c[0])) FS.LESSON_CATS.push(c);
})(FS);
