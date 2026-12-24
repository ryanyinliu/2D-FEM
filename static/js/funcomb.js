/* Copyright (c) 2026 Ryan Liu. All rights reserved. Multiphysics Studio Student - proprietary; see LICENSE.md.
   Copying, redistributing or reselling this file or the app is prohibited without written permission. */
/* funcomb.js - Play Mode: combustion. Three live scenes:
     bunsen  a premixed jet flame on a burner tube. Fresh mixture (fuel share Y) and temperature (theta, 0 cold .. 1 burnt)
             are carried by the gas and diffuse; reaction r = k Y theta (a Fisher-KPP front, speed 2 sqrt(D k)) is set so
             the front eats into the fresh gas at the laminar burning velocity S_L of the chosen fuel and mixture. Cold
             walls (theta = 0) quench it. The cone angle (sin a = S_L / U), flashback (U < S_L) and the anchoring at the rim
             come out of the model by themselves.
     tube    a closed tube full of mixture: the burnt gas expands (rho_u / rho_b from the equilibrium flame temperature)
             and pushes the fresh gas ahead, so the flame runs at (rho_u / rho_b) S_L.
     rocket  a rocket engine: chamber temperature, c*, I_sp and thrust from the app's equilibrium solver (thermochem.js,
             the NASA CEA method) at the chosen propellants, O/F, chamber pressure and altitude; the plume shows under-
             and over-expansion.
   S_L: typical measured laminar burning velocities at 298 K, 1 atm (methane, propane, hydrogen with air). */
var FS = (typeof FS !== "undefined") ? FS : {};
(function (FS) {
  "use strict";
  const cl = (x, a, b) => Math.max(a, Math.min(b, x)), PHI = [0.6, 0.7, 0.8, 0.9, 1.0, 1.1, 1.2, 1.3, 1.4];
  const SL = { CH4: [0.11, 0.19, 0.26, 0.32, 0.36, 0.37, 0.31, 0.21, 0.13], C3H8: [0.13, 0.22, 0.30, 0.36, 0.39, 0.40, 0.36, 0.27, 0.17], H2: [0.95, 1.3, 1.65, 1.95, 2.15, 2.35, 2.5, 2.65, 2.75] };
  const FUELN = { CH4: "Methane", C3H8: "Propane", H2: "Hydrogen" };
  const slOf = (fuel, phi) => { const t = SL[fuel], x = cl((phi - 0.6) / 0.1, 0, 8), i = Math.min(7, Math.floor(x)), f = x - i; return t[i] * (1 - f) + t[i + 1] * f; };
  const MEMO = new Map();
  const memo = (k, f) => { if (!MEMO.has(k)) { let v = null; try { v = FS.Comb ? f(FS.Comb) : null; } catch (e) { v = null; } MEMO.set(k, v); } return MEMO.get(k); };
  // burnt gas at equilibrium: temperature and expansion ratio rho_u / rho_b = (M_u / M_b)(T_b / T_u)
  const burnt = (fuel, phi) => memo(`b${fuel}${phi.toFixed(2)}`, (C) => { const m = C.mix({ fuel, phi }), e = C.eqHP(m.b, m.h, 101325, 2200); return { T: e.T, er: m.M / e.M * e.T / 298.15 }; })
    || { T: 2200, er: 7.4 };

  // flame colours: fresh gas faint blue, the reaction zone bright blue (CH* glow; hydrogen: pale), hot products orange
  function paint(img, NX, NY, Y, Th, R, rmax, flip, h2, solid) {
    const d = img.data;
    for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
      const k = j * NX + i, o = ((flip ? NY - 1 - j : j) * NX + i) * 4;
      if (solid && solid[k]) { d[o] = 120; d[o + 1] = 132; d[o + 2] = 148; d[o + 3] = 255; continue; }
      const t = Th[k], y = Y[k], r = cl(R[k] / rmax, 0, 1);
      let rr = 6 + 40 * y * (1 - t), gg = 10 + 50 * y * (1 - t), bb = 22 + 90 * y * (1 - t);
      rr += 255 * Math.pow(t, 1.4) * 0.85; gg += 140 * Math.pow(t, 2.2); bb += 30 * t;
      if (h2) { rr += 120 * r; gg += 150 * r; bb += 255 * r; } else { rr += 60 * r; gg += 140 * r; bb += 255 * r; }
      d[o] = cl(rr, 0, 255); d[o + 1] = cl(gg, 0, 255); d[o + 2] = cl(bb, 0, 255); d[o + 3] = 255;
    }
  }

  /* ---------------------------------------------------------------- the flame grid
     G-equation (level set, the flamelet model): phi < 0 is burnt, the front phi = 0 moves into the fresh gas at the
     local burning speed S normal to itself and is carried by the gas: phi_t + u.grad phi = -S |grad phi|
     (Osher-Sethian upwind). S = S_L where there is mixture (m > 0.5) and 0 next to cold walls (quenching).
     m (mixture share) and T (hot products, for the colours) are carried and diffuse; phi is kept to a band of +-4 cells. */
  class Grid {
    constructor(NX, NY, dx) { this.NX = NX; this.NY = NY; this.dx = dx; const n = NX * NY;
      this.phi = new Float32Array(n).fill(4); this.m = new Float32Array(n); this.T = new Float32Array(n); this.R = new Float32Array(n); this.Y = new Float32Array(n);
      this.u = new Float32Array(n); this.v = new Float32Array(n); this.solid = new Uint8Array(n); this.quench = new Uint8Array(n); this.a = new Float32Array(n); this.b = new Float32Array(n); this.c2 = new Float32Array(n); this.t = 0; }
    walls() { const { NX, NY, solid, quench } = this; quench.fill(0); for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) { if (solid[j * NX + i]) continue; let q = 0;
      for (let dj = -2; dj <= 2 && !q; dj++) for (let di = -2; di <= 2; di++) { const ii = i + di, jj = j + dj; if (ii >= 0 && jj >= 0 && ii < NX && jj < NY && solid[jj * NX + ii] && di * di + dj * dj <= 4) { q = 1; break; } } quench[j * NX + i] = q; } }
    step(dt, S, D, bc) {
      const { NX, NY, phi, m, T, u, v, solid, quench, a, b, c2 } = this;
      for (let j = 0; j < NY; j++) {
        const jS = j > 0 ? -NX : 0, jN = j < NY - 1 ? NX : 0;
        for (let i = 0; i < NX; i++) {
          const c = j * NX + i; if (solid[c]) { a[c] = 4; b[c] = 0; c2[c] = 0; continue; }
          // neighbours (a wall or the domain edge mirrors the cell itself; for T a wall is cold)
          const w = i > 0 && !solid[c - 1] ? c - 1 : c, e = i < NX - 1 && !solid[c + 1] ? c + 1 : c, so = !solid[c + jS] ? c + jS : c, no = !solid[c + jN] ? c + jN : c;
          const uc = u[c], vc = v[c], p = phi[c], dmx = p - phi[w], dpx = phi[e] - p, dmy = p - phi[so], dpy = phi[no] - p;
          const ax = uc > 0 ? uc * dmx : uc * dpx, ay = vc > 0 ? vc * dmy : vc * dpy;
          const q = quench[c] ? 0 : (m[c] - 0.35) / 0.3, sp = q <= 0 ? 0 : S * (q > 1 ? 1 : q);
          const gp = sp ? Math.sqrt((dmx > 0 ? dmx * dmx : 0) + (dpx < 0 ? dpx * dpx : 0) + (dmy > 0 ? dmy * dmy : 0) + (dpy < 0 ? dpy * dpy : 0)) : 0;
          let pn = p - dt * (ax + ay + sp * gp); a[c] = pn < -4 ? -4 : pn > 4 ? 4 : pn;
          const mc = m[c], mw = m[w], me = m[e], ms = m[so], mn = m[no];
          let mm = mc - dt * ((uc > 0 ? uc * (mc - mw) : uc * (me - mc)) + (vc > 0 ? vc * (mc - ms) : vc * (mn - mc)) - D * (mw + me + ms + mn - 4 * mc)); b[c] = mm < 0 ? 0 : mm > 1 ? 1 : mm;
          const tc = T[c], tw = w === c && i > 0 ? 0 : T[w], te = e === c && i < NX - 1 ? 0 : T[e], ts = so === c && j > 0 ? 0 : T[so], tn = no === c && j < NY - 1 ? 0 : T[no];
          let tt = tc - dt * ((uc > 0 ? uc * (tc - tw) : uc * (te - tc)) + (vc > 0 ? vc * (tc - ts) : vc * (tn - tc)) - D * (tw + te + ts + tn - 4 * tc)); c2[c] = tt < 0 ? 0 : tt > 1 ? 1 : tt;
        }
      }
      this.phi = a; this.a = phi; this.m = b; this.b = m; this.T = c2; this.c2 = T;
      if (bc) bc(this);
      const P = this.phi, M = this.m, TT = this.T, R = this.R, Y = this.Y;
      for (let c = 0; c < NX * NY; c++) { const burn = P[c] < 0 && M[c] > 0.2; if (burn) TT[c] = Math.max(TT[c], cl(M[c] * 1.4, 0, 1)); R[c] = M[c] > 0.3 && !quench[c] ? Math.exp(-(P[c] * P[c]) / 1.4) * M[c] : 0; Y[c] = P[c] < 0 ? 0 : M[c] * cl(P[c] / 1.5, 0, 1); }
      this.t += dt;
    }
    ignite(x, y, r) { for (let j = Math.max(0, Math.floor(y - r - 3)); j <= Math.min(this.NY - 1, Math.ceil(y + r + 3)); j++) for (let i = Math.max(0, Math.floor(x - r - 3)); i <= Math.min(this.NX - 1, Math.ceil(x + r + 3)); i++) { const c = j * this.NX + i; if (!this.solid[c]) this.phi[c] = Math.min(this.phi[c], cl(Math.hypot(i - x, j - y) - r, -4, 4)); } }
  }
  FS.CombGrid = Grid;   // (for the tests)

  /* ---------------------------------------------------------------- Play module */
  function CombPlay(scene) {
    this.scene = scene; this.kind = scene.kind; this.fuel = scene.fuel || "CH4"; this.phi = 1; this.U = scene.U || 1.0; this.page = "main";
    this.prop = "CH4"; this.OF = 3.4; this.pc = 10; this.alt = 0; this.thr = 1; this.view = "flame";
    this.hint = { bunsen: "Raise the gas speed until the cone stretches; slow it below the flame speed and watch the flame flash back into the tube. Tap to relight.",
      tube: "Tap anywhere in the tube to light it. The flame runs faster than it burns: the hot gas behind it expands.", rocket: "Change propellants, mixture ratio, chamber pressure and altitude: watch I_sp, thrust and the plume",
      pulse: "Each explosion shuts the reed valves and blows gas down the tailpipe; its inertia overshoots and sucks the chamber below ambient, the valves open and a new charge comes in. A longer tailpipe pulses slower." }[this.kind];
  }
  CombPlay.prototype = {
    init(W, Hh) { this.W = W; this.Hh = Hh; this.reset(); window.__combPlay = this; },   // (__combPlay: for the browser tests)
    resized(W, Hh) { this.W = W; this.Hh = Hh; },
    reset() {
      this.msg = ""; this.hist = []; this.front0 = null;
      if (this.kind === "bunsen") {
        const NX = 72, NY = 100, G = this.G = new Grid(NX, NY, 0.5e-3); this.cx = NX / 2; this.Rn = 8; this.ytube = 26;
        for (let j = 0; j < this.ytube; j++) for (const s of [-1, 1]) { const i = Math.round(this.cx + s * (this.Rn + 1)); G.solid[j * NX + i] = 1; G.solid[j * NX + i + s] = 1; }
        for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) if (Math.abs(i - this.cx) <= this.Rn && j < this.ytube) G.m[j * NX + i] = 1;
        G.walls(); this.flow(); this.light();
      } else if (this.kind === "tube") {
        const NX = 200, NY = 34, G = this.G = new Grid(NX, NY, 0.25e-3);
        for (let i = 0; i < NX; i++) { G.solid[i] = 1; G.solid[(NY - 1) * NX + i] = 1; } for (let j = 0; j < NY; j++) G.solid[j * NX] = 1;
        for (let c = 0; c < NX * NY; c++) if (!G.solid[c]) G.m[c] = 1; G.walls(); this.lit = false;
      } else { this.rk = null; this.solve(); this.parts = []; }
    },
    // light the burner: a match held across the whole exit
    light() { const G = this.G; for (let k = -this.Rn - 2; k <= this.Rn + 2; k += 3) G.ignite(this.cx + k, this.ytube + 6, 4); },
    // model constants: the front speed in cells/s matches S_L (slow motion: 1 cell/s = V0 m/s / 30)
    scale() { const s = slOf(this.fuel, this.phi), V0 = this.kind === "tube" ? 2 * (this.fuel === "H2" ? 5 : 1) : 0.4 * (this.fuel === "H2" ? 4 : 1); const sc = s / V0 * 30; return { s, V0, sc, D: 3 }; },
    flow() { // burner: a blunt profile in the tube, spreading slowly above it, and a gentle co-flow of air around
      const G = this.G, { NX, NY } = G, { V0 } = this.scale(), U = this.U / V0 * 30;
      for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) { const c = j * NX + i, h = Math.max(0, j - this.ytube), w = this.Rn + 0.5 + h * 0.06, r = Math.abs(i - this.cx) / w;
        // the tube's profile carries on above the exit (slow next to the lip, where the flame anchors), slowly spreading; a weak air co-flow outside
        G.v[c] = (r < 1 ? U * ((this.Rn + 0.5) / w) * (1 - Math.pow(r, 6)) : 0) + (j >= this.ytube ? 0.1 * U * cl((r - 1.15) / 0.5, 0, 1) * cl(h / 12, 0, 1) : 0); G.u[c] = 0; } },
    step(dt) {
      if (this.kind === "rocket") { this.tick = (this.tick || 0) + dt; return; }
      const G = this.G, P = this.scale(), umax = this.kind === "bunsen" ? this.U / P.V0 * 30 * 1.15 : P.sc * (burnt(this.fuel, this.phi).er + 0.2);
      const h = Math.min(0.22 / P.D, 0.45 / Math.max(1, umax + P.sc)); let n = Math.ceil(dt / h); if (n > 40) n = 40; const hh = Math.min(h, dt / n);
      for (let s = 0; s < n; s++) {
        if (this.kind === "tube") this.push(P);
        G.step(hh, P.sc, P.D, this.kind === "bunsen" ? (g) => { for (let i = 0; i < g.NX; i++) { if (Math.abs(i - this.cx) <= this.Rn) { g.m[i] = 1; g.phi[i] = 4; g.T[i] = 0; } } } : null);
      }
      this.measure(P);
    },
    // tube: each row's fresh gas, ahead of the flame, moves at (rho_u / rho_b - 1) S_L; the burnt gas rests on the closed end
    push(P) { const G = this.G, { NX, NY } = G, er = burnt(this.fuel, this.phi).er, uf = (er - 1) * P.sc;
      for (let j = 1; j < NY - 1; j++) { let xf = -1; for (let i = NX - 1; i > 0; i--) if (G.phi[j * NX + i] < 0) { xf = i; break; } for (let i = 0; i < NX; i++) G.u[j * NX + i] = xf >= 0 && i > xf - 4 ? uf : 0; } },
    measure(P) {
      const G = this.G, { NX, NY } = G;
      if (this.kind === "bunsen") {
        // the cone: where the front crosses each row (phi = 0, right half); its slope between 25 % and 75 % of the height
        const ic = Math.round(this.cx), xs = []; let tipF = -1;
        for (let j = this.ytube; j < NY - 2; j++) { let xf = NaN; for (let i = ic; i < ic + this.Rn + 6 && i < NX - 1; i++) { const p0 = G.phi[j * NX + i], p1 = G.phi[j * NX + i + 1]; if (p0 >= 0 && p1 < 0) { xf = i + p0 / (p0 - p1); break; } } if (G.phi[j * NX + ic] >= 0 && G.m[j * NX + ic] > 0.5) tipF = j; xs.push([j, xf]); }
        const flash = G.phi[(this.ytube - 8) * NX + ic] < 0, out = !G.phi.some((p, c) => p < 0 && G.m[c] > 0.3 && (c / NX | 0) >= this.ytube && (c / NX | 0) < NY - 3);
        this.flash = flash; this.out = out && !flash;
        const hgt = tipF > this.ytube ? tipF - this.ytube : NaN; let ang = NaN;
        if (isFinite(hgt) && hgt > 6) { const pts = xs.filter(([j, x]) => isFinite(x) && j >= this.ytube + 0.2 * hgt && j <= this.ytube + 0.8 * hgt); if (pts.length >= 3) { const n = pts.length, sx = pts.reduce((q, p) => q + p[0], 0) / n, sy = pts.reduce((q, p) => q + p[1], 0) / n; let num = 0, den = 0; for (const [j, x] of pts) { num += (j - sx) * (x - sy); den += (j - sx) ** 2; } ang = Math.atan(Math.abs(num / den)) * 180 / Math.PI; } }
        this.cone = ang;
        this.theory = this.U > P.s ? Math.asin(P.s / this.U) * 180 / Math.PI : NaN;
      } else {
        let xf = -1; const j = NY >> 1; for (let i = NX - 1; i > 0; i--) if (G.phi[j * NX + i] < 0) { xf = i; break; }
        if (xf > 0) { this.hist.push([G.t, xf]); if (this.hist.length > 400) this.hist.shift(); }
        const H = this.hist.filter((h) => h[1] > 25 && h[1] < NX - 25);
        if (H.length > 10) { const a = H[Math.floor(H.length * 0.4)], b = H[H.length - 1]; /* the recent part: past the ignition burst */ this.vf = b[1] > a[1] ? (b[1] - a[1]) / (b[0] - a[0]) / 30 * P.V0 : NaN; }
        this.xf = xf;
      }
    },
    solve() { const k = `${this.prop}|${this.OF}|${this.pc}`; this.rk = memo("r" + k, (C) => C.rocket({ fuel: this.prop, oxid: "LOX", OF: this.OF, pc: this.pc * 1e6, eps: 30 })); },
    toGrid(X, Y) { const T = this.T; if (!T) return null; return [(X - T.ox) / T.s, this.kind === "bunsen" ? (T.oy + T.h - Y) / T.s : (Y - T.oy) / T.s]; },
    down(X, Y) { if (this.kind === "rocket") return; const p = this.toGrid(X, Y); if (!p) return; let [x, y] = p; if (this.kind === "tube" && x >= 0 && x < this.G.NX && y > -40 / this.T.s && y < this.G.NY + 40 / this.T.s) y = cl(y, 3, this.G.NY - 4);   // a tap near the thin tube lights it
      if (x < 0 || y < 0 || x >= this.G.NX || y >= this.G.NY) return; this.G.ignite(x, y, this.kind === "tube" ? 3 : 4); if (this.kind === "tube") { this.hist = []; this.lit = true; } },
    move() {}, up() {},
    draw(g, W, Hh, dpr) {
      g.fillStyle = "#05070d"; g.fillRect(0, 0, W, Hh); const top = 64, avail = Hh - 215 - 10, fs = 13;
      const txt = (s, x, y, col, size, al) => { g.fillStyle = col || "rgba(255,255,255,.85)"; g.font = `${size >= 15 ? 700 : 600} ${size || fs}px system-ui`; g.textAlign = al || "left"; g.fillText(s, x, y); };
      if (this.kind === "rocket") return this.drawRocket(g, W, Hh, top, avail, txt);
      const G = this.G, { NX, NY } = G, s = Math.min((W - 20) / NX, (avail - 70) / NY), w = NX * s, h = NY * s, ox = (W - w) / 2, oy = top + 66 + (avail - 70 - h) / 2;
      this.T = { ox, oy, s, h };
      if (!this.img || this.img.width !== NX || this.img.height !== NY) { this.cv = document.createElement("canvas"); this.cv.width = NX; this.cv.height = NY; this.cx2 = this.cv.getContext("2d"); this.img = this.cx2.createImageData(NX, NY); }
      let rmax = 1e-9; for (let c = 0; c < G.R.length; c++) if (G.R[c] > rmax) rmax = G.R[c];
      paint(this.img, NX, NY, G.Y, G.T, G.R, rmax, this.kind === "bunsen", this.fuel === "H2", G.solid); this.cx2.putImageData(this.img, 0, 0);
      g.imageSmoothingEnabled = true; g.drawImage(this.cv, ox, oy, w, h);
      const P = this.scale(), b = burnt(this.fuel, this.phi);
      txt(`${FUELN[this.fuel]}-air, φ = ${this.phi.toFixed(2)}`, 14, top + 12, "#fff", 15);
      txt(`S_L = ${P.s.toFixed(2)} m/s · T_ad = ${Math.round(b.T)} K · ρu/ρb = ${b.er.toFixed(1)}`, 14, top + 30, "rgba(127,231,255,.9)", 12);
      if (this.kind === "bunsen") {
        txt(`gas speed U = ${this.U.toFixed(2)} m/s`, W - 14, top + 12, "#ffb340", 13, "right");
        const msg = this.flash ? "FLASHBACK: U < S_L near the wall, the flame runs into the tube" : this.out ? "Flame out: tap above the tube to relight" : isFinite(this.cone) ? `cone half-angle ${this.cone.toFixed(0)}°  (theory asin(S_L/U) = ${isFinite(this.theory) ? this.theory.toFixed(0) + "°" : "—"})` : "";
        txt(msg, 14, top + 48, this.flash || this.out ? "#ff5a36" : "#3ddc84", 12);
      } else {
        txt(this.xf > 0 ? `flame speed ${isFinite(this.vf) ? this.vf.toFixed(2) : "…"} m/s   (theory (ρu/ρb) S_L = ${(b.er * P.s).toFixed(2)} m/s)` : "tap the tube to light it", 14, top + 48, "#3ddc84", 12);
        txt("closed end", ox, oy - 6, "rgba(255,255,255,.6)", 11); txt("open end →", ox + w, oy - 6, "rgba(255,255,255,.6)", 11, "right");
        if (this.xf >= NX - 3) { this.msg = "done"; }
      }
    },
    drawRocket(g, W, Hh, top, avail, txt) {
      const r = this.rk, pa = 101325 * Math.exp(-this.alt / 7.2), t = this.tick || 0;
      const y0 = top + 60 + (avail - 60) * 0.42, sc = Math.min(W / 420, (avail - 60) / 260), x0 = 14 + 10 * sc, Lc = 60 * sc, Rc = 26 * sc, Rt = 11 * sc, Re = Rt * Math.sqrt(30) * 0.62, Ln = 70 * sc, xe = x0 + Lc + 16 * sc + Ln;
      if (r) {
        const Gt = this.pc * 1e6 / r.cstar, At = 0.01 * this.thr, md = this.pc * 1e6 * At / r.cstar, Isp = (r.ue + (r.pe - pa) * r.eps / Gt) / 9.80665, F = md * Isp * 9.80665, ratio = r.pe / pa;
        // plume: width grows when under-expanded (p_e > p_a), pinches when over-expanded; shock diamonds when the outside pressure is high
        const Lp = W - xe - 6, hot = cl((r.Tc - 3000) / 900, 0, 1), col = this.prop === "H2" ? [150, 190, 255] : this.prop === "RP1" ? [255, 150, 60] : [120, 160, 255];
        for (let k = 0; k < 140; k++) { const q = ((k * 0.0071 + t * (0.6 + 0.4 * ((k * 7) % 5) / 5)) % 1), x = xe + q * Lp, spread = ratio > 1 ? Re * (1 + Math.min(4, Math.log(ratio + 1)) * q) : Re * (1 - 0.35 * Math.min(1, 1 - ratio) * Math.sin(Math.PI * Math.min(1, q * 2))), yy = y0 + spread * Math.sin(k * 2.39) * 0.95;
          const a = (1 - q) * 0.55; g.fillStyle = `rgba(${col[0]},${col[1]},${col[2]},${a})`; g.beginPath(); g.arc(x, yy, (2 + 3 * q) * sc, 0, 7); g.fill(); }
        if (pa > 3000) { const Me = r.Me, L = 1.3 * 2 * Re * Math.sqrt(Math.max(0.2, Me * Me - 1)) * Math.min(1.4, Math.sqrt(ratio)); for (let d = 0; d < 6; d++) { const xd = xe + L * (d + 0.6); if (xd > W - 10) break; const al = 0.6 * Math.pow(0.75, d) * (0.6 + 0.4 * Math.sin(t * 30 + d)); g.fillStyle = `rgba(255,${200 + 40 * hot | 0},170,${al})`; g.beginPath(); g.ellipse(xd, y0, 5 * sc, Re * 0.55, 0, 0, 7); g.fill(); } }
        txt(`${{ H2: "Hydrogen", CH4: "Methane", RP1: "Kerosene (RP-1)" }[this.prop]} / liquid oxygen`, 14, top + 12, "#fff", 15);
        txt(`chamber ${Math.round(r.Tc)} K · c* = ${Math.round(r.cstar)} m/s · exit Mach ${r.Me.toFixed(1)}`, 14, top + 30, "rgba(127,231,255,.9)", 12);
        const yb = y0 + Math.max(Rc, Re) + 30;
        txt(`I_sp = ${Math.round(Isp)} s at ${this.alt.toFixed(0)} km   (vacuum ${Math.round(r.IspVac)} s)`, 14, yb, "#3ddc84", 14);
        txt(`thrust ${(F / 1e3).toFixed(0)} kN · ṁ = ${md.toFixed(1)} kg/s (throat ${(At * 1e4).toFixed(0)} cm²)`, 14, yb + 20, "#ffb340", 12);
        txt(ratio > 1.15 ? `under-expanded: p_e = ${(r.pe / 1e3).toFixed(0)} kPa > p_a = ${(pa / 1e3).toFixed(1)} kPa, the plume balloons` : ratio < 0.85 ? `over-expanded: p_e = ${(r.pe / 1e3).toFixed(0)} kPa < p_a = ${(pa / 1e3).toFixed(0)} kPa, the plume pinches (thrust lost)` : "matched: p_e ≈ p_a, the best nozzle for this altitude", 14, yb + 38, ratio > 0.85 && ratio < 1.15 ? "#3ddc84" : "rgba(255,255,255,.7)", 11);
      } else txt("rocket solver not available", 14, top + 12, "#ff5a36", 14);
      // engine
      g.fillStyle = "#8a97a6"; g.strokeStyle = "#d6e6ff"; g.lineWidth = 2; g.beginPath(); g.moveTo(x0, y0 - Rc); g.lineTo(x0 + Lc, y0 - Rc); g.quadraticCurveTo(x0 + Lc + 10 * sc, y0 - Rt, x0 + Lc + 16 * sc, y0 - Rt);
      g.quadraticCurveTo(x0 + Lc + 16 * sc + Ln * 0.3, y0 - Rt, xe, y0 - Re); g.lineTo(xe, y0 + Re); g.quadraticCurveTo(x0 + Lc + 16 * sc + Ln * 0.3, y0 + Rt, x0 + Lc + 16 * sc, y0 + Rt);
      g.quadraticCurveTo(x0 + Lc + 10 * sc, y0 + Rt, x0 + Lc, y0 + Rc); g.lineTo(x0, y0 + Rc); g.closePath(); g.fill(); g.stroke();
      const gr = g.createLinearGradient(x0, 0, x0 + Lc, 0); gr.addColorStop(0, "rgba(255,240,200,.9)"); gr.addColorStop(1, "rgba(255,140,40,.9)"); g.fillStyle = gr; g.fillRect(x0 + 4, y0 - Rc + 4, Lc - 4, 2 * Rc - 8);
    },
    controls() {
      if (this.kind === "rocket") return [
        { type: "chips", key: "prop", value: this.prop, items: [["H2", "H₂/LOX"], ["CH4", "CH₄/LOX"], ["RP1", "RP-1/LOX"]] },
        { type: "slider", key: "OF", label: "O/F", min: 1.5, max: 8, step: 0.1, value: this.OF, fmt: (v) => v.toFixed(1) },
        { type: "slider", key: "pc", label: "Chamber", min: 2, max: 25, step: 0.5, value: this.pc, fmt: (v) => v.toFixed(1) + " MPa" },
        { type: "slider", key: "alt", label: "Altitude", min: 0, max: 60, step: 1, value: this.alt, fmt: (v) => v.toFixed(0) + " km" }];
      const rows = [{ type: "chips", key: "fuel", value: this.fuel, items: [["CH4", "Methane"], ["C3H8", "Propane"], ["H2", "Hydrogen"]] },
        { type: "slider", key: "phi", label: "Mixture φ", min: 0.6, max: 1.4, step: 0.05, value: this.phi, fmt: (v) => v.toFixed(2) + (v < 0.97 ? " lean" : v > 1.03 ? " rich" : "") }];
      if (this.kind === "bunsen") rows.push({ type: "slider", key: "U", label: "Gas speed", min: 0.1, max: this.fuel === "H2" ? 8 : 2, step: 0.05, value: this.U, fmt: (v) => v.toFixed(2) + " m/s" });
      rows.push({ type: "actions", items: [["reset", this.kind === "tube" ? "Refill" : "Relight"]] });
      return rows;
    },
    set(k, v) {
      if (k === "prop") { this.prop = v; this.OF = { H2: 6, CH4: 3.4, RP1: 2.6 }[v]; this.solve(); return; }
      if (k === "OF" || k === "pc") { this[k] = v; this.solve(); return; }
      if (k === "alt") { this.alt = v; return; }
      this[k] = v;
      if (k === "fuel") { if (v === "H2" && this.U < 2) this.U = 3; if (v !== "H2" && this.U > 2) this.U = 1; }
      if (this.kind === "bunsen") this.flow(); else if (k === "fuel" || k === "phi") this.reset();
    },
    act(a) { if (a === "reset") { if (this.kind === "bunsen" && this.G) this.light(); else this.reset(); } },
    pages: null,
  };
  delete CombPlay.prototype.pages;

  /* ---------------------------------------------------------------- valved pulse jet: a lumped (0D + slug) model
     chamber (volume V, well mixed: mass m, temperature T, unburnt charge mu) + tailpipe gas slug (length Lt, area At,
     velocity u) + reed valve (area Av, opens when p < pa). Equations:
       slug:      rho_t Lt du/dt = p - pa - K rho_t u|u| / 2          (inertia of the tailpipe gas, exit loss K = 1)
       mass:      dm/dt = mdot_in - mdot_out,   mdot_in = Cd Av sqrt(2 rho_a (pa - p)) when p < pa
       charge:    dmu/dt = mdot_in - wb - (mu / m) max(mdot_out, 0),   wb = mu / tau_b once T > T_ign and the valves
                  have shut (p >= pa): the hot residual gas and the recompression by the returning tailpipe gas relight
                  each new charge, so the cycle needs no spark once it runs
       energy:    d(m cv T)/dt = mdot_in cp Ta - mdot_out cp T_out + wb q
     mdot_out = rho A u leaves at the chamber state when u > 0 and returns hot tailpipe gas (T_t) when u < 0.
     Small oscillations: Helmholtz resonator, f = (a_t / 2 pi) sqrt(At / (V Lt)). Thrust = rho_t At u^2 (both
     directions of tailpipe flow push the engine forward). */
  function Pulse(o) { Object.assign(this, { fuel: "C3H8", Lt: 0.32, Dt: 0.022, Dc: 0.05, Lc: 0.08, Av: 1.2e-4, slow: 200 }, o || {}); this.reset(); }
  Pulse.prototype = {
    G: 1.3, R: 287, Ta: 298.15, pa: 101325, Tt: 900, Cd: 0.6, K: 1.0, tauB: 4e-4, Tign: 750,
    geo() { this.V = Math.PI * this.Dc * this.Dc / 4 * this.Lc; this.At = Math.PI * this.Dt * this.Dt / 4; const b = burnt(this.fuel, 1); this.q = (this.G * this.R / (this.G - 1)) * ((b ? b.T : 2250) - this.Ta); },
    reset() { this.geo(); const rho = this.pa / (this.R * this.Ta); this.m = rho * this.V; this.mu = this.m; this.T = this.Ta; this.u = 0; this.t = 0; this.spark = 0; this.hist = []; this.ups = []; this.Fsum = 0; this.mfSum = 0; this.tSum = 0; this.pmax = this.pa; this.pmin = this.pa; this.min = 0; this.pLast = null; },
    p() { return this.m * this.R * this.T / this.V; },
    deriv(s) {
      const [m, mu, T, u] = s, p = m * this.R * T / this.V, cp = this.G * this.R / (this.G - 1), cv = cp / this.G, rt = this.pa / (this.R * this.Tt), rc = p / (this.R * T), ra = this.pa / (this.R * this.Ta);
      const min = p < this.pa ? this.Cd * this.Av * Math.sqrt(2 * ra * (this.pa - p)) : 0;
      const mout = u > 0 ? rc * this.At * u : rt * this.At * u, Tout = u > 0 ? T : this.Tt;
      const burn = ((T > this.Tign && p >= this.pa) || this.spark > 0) ? Math.max(0, mu) / this.tauB : 0;   // the charge burns once the valves have shut (recompression by the returning tailpipe gas)
      const du = (p - this.pa - 0.5 * this.K * rt * u * Math.abs(u)) / (rt * this.Lt);
      const dm = min - mout, dmu = min - burn - (mout > 0 ? mu / m * mout : 0);
      const dE = min * cp * this.Ta - mout * cp * Tout + burn * this.q, dT = (dE - cv * T * dm) / (m * cv);
      return [dm, dmu, dT, du, min];
    },
    step(dtReal) {
      const tEnd = dtReal / this.slow, h = 2e-6; let t = 0;
      while (t < tEnd - 1e-15) { const k = Math.min(h, tEnd - t), s = [this.m, this.mu, this.T, this.u];
        const a = this.deriv(s), b = this.deriv(s.map((x, i) => x + 0.5 * k * a[i])), c = this.deriv(s.map((x, i) => x + 0.5 * k * b[i])), d = this.deriv(s.map((x, i) => x + k * c[i]));
        const n = s.map((x, i) => x + k / 6 * (a[i] + 2 * b[i] + 2 * c[i] + d[i])); this.m = Math.max(1e-9, n[0]); this.mu = Math.max(0, Math.min(this.m, n[1])); this.T = Math.max(200, n[2]); this.u = n[3];
        const p = this.p(), pPrev = this.pLast != null ? this.pLast : this.pa; this.pLast = p;
        this.t += k; t += k; this.spark = Math.max(0, this.spark - k); this.min = a[4];
        if (pPrev < this.pa && p >= this.pa && (!this.ups.length || this.t - this.ups[this.ups.length - 1] > 1e-3)) { this.ups.push(this.t); if (this.ups.length > 12) this.ups.shift(); }
        if (this.t > 0.008) { const rt = this.pa / (this.R * this.Tt); this.Fsum += rt * this.At * this.u * this.u * k; this.mfSum += a[4] * this.fuelFrac() * k; this.tSum += k; this.pmax = Math.max(this.pmax, p); this.pmin = Math.min(this.pmin, p); }
        if (!this.hist.length || this.t - this.hist[this.hist.length - 1][0] > 2e-5) { this.hist.push([this.t, p, this.u, this.T, this.min]); if (this.hist.length > 900) this.hist.shift(); }
      }
    },
    fuelFrac() { const C = FS.Comb; const st = { C3H8: 15.67, CH4: 17.19, H2: 34.3 }[this.fuel]; return 1 / (1 + st); },
    freq() { const u = this.ups; if (u.length < 4) return NaN; return (u.length - 2) / (u[u.length - 1] - u[1]); },
    helmholtz() { const at = Math.sqrt(this.G * this.R * this.Tt); return at / (2 * Math.PI) * Math.sqrt(this.At / (this.V * this.Lt)); },
  };
  FS.PulseJet = Pulse;
  const pulseScene = {
    reset() { const keep = this.pj ? { fuel: this.pj.fuel, Lt: this.pj.Lt, Av: this.pj.Av, slow: this.pj.slow } : {}; this.pj = new Pulse(keep); this.pj.spark = 3e-3; this.parts = []; },
    stepPulse(dt) { this.pj.step(dt); this.tick = (this.tick || 0) + dt; },
    drawPulse(g, W, Hh, top, avail, txt) {
      const P = this.pj, p = P.p(), sc = Math.min((W - 30) / (P.Lc + 0.03 + 0.03 + P.Lt + 0.05), (avail * 0.5) / (P.Dc * 3.2)), y0 = top + 70 + P.Dc * sc * 1.2, x0 = 16 + 0.03 * sc;
      const xc = x0 + 0.03 * sc, xcE = xc + P.Lc * sc, xt = xcE + 0.03 * sc, xe = xt + P.Lt * sc, Rc = P.Dc / 2 * sc, Rt = P.Dt / 2 * sc, Ri = Math.max(Rt * 0.8, Rc * 0.45);
      const glow = cl((P.T - 300) / 2000, 0, 1), unb = P.mu / P.m;
      // intake and reed valves
      g.fillStyle = "#3a4250"; g.fillRect(x0 - 0.03 * sc, y0 - Ri - 3, 0.03 * sc + 2, 3); g.fillRect(x0 - 0.03 * sc, y0 + Ri, 0.03 * sc + 2, 3);
      const open = cl(P.min / 0.05, 0, 1); g.strokeStyle = "#ffd166"; g.lineWidth = 3; for (const s of [-1, 1]) { g.beginPath(); g.moveTo(xc, y0 + s * Ri); g.lineTo(xc + Math.cos(open * 0.9) * Ri * 0.95, y0 + s * Ri - s * Math.sin(Math.PI / 2 - open * 0.9) * Ri * 0.95); g.stroke(); }
      // chamber: colour by temperature, blue tint for fresh charge
      const col = `rgb(${Math.round(40 + 215 * glow)},${Math.round(40 + 120 * glow * glow + 80 * unb * (1 - glow))},${Math.round(60 + 140 * unb * (1 - glow))})`;
      g.fillStyle = col; g.strokeStyle = "#c9d6e8"; g.lineWidth = 2; g.beginPath(); g.moveTo(xc, y0 - Ri); g.lineTo(xc, y0 - Rc); g.lineTo(xcE, y0 - Rc); g.lineTo(xt, y0 - Rt); g.lineTo(xe, y0 - Rt); g.lineTo(xe, y0 + Rt); g.lineTo(xt, y0 + Rt); g.lineTo(xcE, y0 + Rc); g.lineTo(xc, y0 + Rc); g.lineTo(xc, y0 + Ri); g.stroke();
      g.fill(); g.fillStyle = `rgba(255,${Math.round(120 + 100 * glow)},40,${0.15 + 0.3 * glow})`; g.fillRect(xt, y0 - Rt + 1, xe - xt, 2 * Rt - 2);
      // tailpipe gas parcels move with the slug velocity; exhaust puffs
      const t = this.tick || 0; this.parts = this.parts || []; const vis = P.u * sc / P.slow * 1.0;
      if (this.parts.length < 40) for (let i = 0; i < 40; i++) this.parts.push({ x: xt + (xe - xt) * i / 40, y: (Math.random() * 2 - 1) * Rt * 0.8 });
      for (const q of this.parts) { q.x += vis / 60; if (q.x > xe + 60) { q.x = xt; } if (q.x < xt) q.x = xe; const out = q.x > xe; const a = out ? Math.max(0, 1 - (q.x - xe) / 60) : 0.8;
        g.fillStyle = `rgba(255,${Math.round(150 + 80 * glow)},90,${a})`; g.beginPath(); g.arc(q.x, y0 + q.y * (out ? 1 + (q.x - xe) / 25 : 1), out ? 3 : 2, 0, 7); g.fill(); }
      // readouts
      const f = P.freq(), fh = P.helmholtz(), F = P.tSum > 0 ? P.Fsum / P.tSum : 0, mf = P.tSum > 0 ? P.mfSum / P.tSum : 0;
      txt(`Valved pulse jet, ${FUELN[P.fuel].toLowerCase()}-air · slow motion ×1/${P.slow}`, 14, top + 12, "#fff", 15);
      txt(`chamber ${(p / 1e3).toFixed(0)} kPa · ${Math.round(P.T)} K · valves ${P.min > 0 ? "OPEN" : "shut"} · tailpipe gas ${P.u.toFixed(0)} m/s`, 14, top + 30, "rgba(127,231,255,.9)", 12);
      txt(isFinite(f) ? `${f.toFixed(0)} pulses per second   (Helmholtz a/2π·√(A/VL) = ${fh.toFixed(0)} Hz)` : P.t > 0.03 ? "the engine has stopped: press Spark" : "starting…", 14, top + 48, isFinite(f) ? "#3ddc84" : "#ffb340", 12);
      // pressure trace
      const gy = y0 + Rc + 26, gh = Math.max(50, Math.min(120, top + avail - gy - 30)), gx = 14, gw = W - 28, H = P.hist; if (H.length > 2) {
        const t1 = H[H.length - 1][0], t0 = Math.max(H[0][0], t1 - 0.015), pl = 0.5 * P.pa, ph = 2.6 * P.pa;
        g.strokeStyle = "rgba(255,255,255,.18)"; g.strokeRect(gx, gy, gw, gh); const ya = gy + gh * (1 - (P.pa - pl) / (ph - pl)); g.setLineDash([4, 4]); g.beginPath(); g.moveTo(gx, ya); g.lineTo(gx + gw, ya); g.stroke(); g.setLineDash([]);
        g.strokeStyle = "#ff9f43"; g.lineWidth = 1.6; g.beginPath(); let first = true; for (const [tt, pp] of H) { if (tt < t0) continue; const x = gx + gw * (tt - t0) / 0.015, y = gy + gh * (1 - cl((pp - pl) / (ph - pl), 0, 1)); if (first) { g.moveTo(x, y); first = false; } else g.lineTo(x, y); } g.stroke();
        txt("chamber pressure, last 15 ms", gx + 4, gy + 13, "rgba(255,255,255,.6)", 11); txt("ambient", gx + gw - 4, ya - 4, "rgba(255,255,255,.5)", 10, "right");
        const l1 = `peak ${(P.pmax / 1e3).toFixed(0)} kPa · low ${(P.pmin / 1e3).toFixed(0)} kPa · thrust ${F.toFixed(1)} N`, l2 = `fuel ${(mf * 1e3).toFixed(2)} g/s` + (F > 0.05 && mf > 0 ? ` · ${(mf * 3600 / F).toFixed(2)} kg/(N·h)` : "");
        if (W < 640) { txt(l1, gx, gy + gh + 16, "#ffb340", 12); txt(l2, gx, gy + gh + 32, "#ffb340", 12); } else txt(l1 + " · " + l2, gx, gy + gh + 16, "#ffb340", 12);
      }
    },
  };
  const _reset = CombPlay.prototype.reset, _step = CombPlay.prototype.step, _draw = CombPlay.prototype.draw, _controls = CombPlay.prototype.controls, _set = CombPlay.prototype.set, _act = CombPlay.prototype.act;
  Object.assign(CombPlay.prototype, {
    reset() { if (this.kind === "pulse") { this.msg = ""; return pulseScene.reset.call(this); } return _reset.call(this); },
    step(dt) { if (this.kind === "pulse") return pulseScene.stepPulse.call(this, dt); return _step.call(this, dt); },
    draw(g, W, Hh, dpr) { if (this.kind === "pulse") { g.fillStyle = "#05070d"; g.fillRect(0, 0, W, Hh); const top = 64, avail = Hh - 215 - 10;
      const txt = (s, x, y, col, size, al) => { g.fillStyle = col || "rgba(255,255,255,.85)"; g.font = `${size >= 15 ? 700 : 600} ${size || 13}px system-ui`; g.textAlign = al || "left"; g.fillText(s, x, y); };
      return pulseScene.drawPulse.call(this, g, W, Hh, top, avail, txt); } return _draw.call(this, g, W, Hh, dpr); },
    controls() { if (this.kind === "pulse") { const P = this.pj; return [
      { type: "chips", key: "fuel", value: P.fuel, items: [["C3H8", "Propane"], ["CH4", "Methane"], ["H2", "Hydrogen"]] },
      { type: "slider", key: "Lt", label: "Tailpipe", min: 0.15, max: 0.55, step: 0.01, value: P.Lt, fmt: (v) => (v * 100).toFixed(0) + " cm" },
      { type: "slider", key: "Av", label: "Valve area", min: 0.3e-4, max: 1.8e-4, step: 0.1e-4, value: P.Av, fmt: (v) => (v * 1e4).toFixed(1) + " cm²" },
      { type: "slider", key: "slow", label: "Slow motion", min: 50, max: 600, step: 10, value: P.slow, fmt: (v) => "×1/" + v },
      { type: "actions", items: [["reset", "Spark"]] }]; } return _controls.call(this); },
    set(k, v) { if (this.kind === "pulse") { const P = this.pj; P[k] = v; if (k === "fuel" || k === "Lt") { P.geo(); P.ups = []; P.Fsum = P.mfSum = P.tSum = 0; P.pmax = P.pmin = P.pa; } if (k === "Av") { P.Fsum = P.mfSum = P.tSum = 0; } return; } return _set.call(this, k, v); },
    act(a) { if (this.kind === "pulse") { if (a === "reset") { this.pj.reset(); this.pj.spark = 3e-3; } return; } return _act.call(this, a); },
  });
  FS.CombPlay = CombPlay;
  FS.COMB_SCENES = [
    { id: "bunsen", kind: "bunsen", name: "Bunsen burner", sub: "A premixed flame cone: speed it up, slow it down, flash it back", U: 1.0 },
    { id: "tube", kind: "tube", name: "Flame in a tube", sub: "Light a closed tube: expanding gas drives the flame", fuel: "CH4" },
    { id: "rocket", kind: "rocket", name: "Rocket engine", sub: "Propellants, mixture, pressure and altitude: I_sp and the plume" },
    { id: "pulse", kind: "pulse", name: "Pulse jet", sub: "Explosion, exhaust, suction, refill: a valved pulse jet in slow motion" },
  ];
  FS.combSL = slOf;
})(FS);
