/* remote.js - FluidSim 2D numerics backed by the fem2d Python server.
 *
 * Implements the interface the GUI (geometry.js / render.js / app.js) expects from the
 * mesher and solver -- FS.meshSketch, FS.buildFEMesh, FS.classCounts, FS.Solver, FS.p2 --
 * by calling app.py:
 *   POST /api/mesh  {gui}             -> constrained-Delaunay P1 triangle mesh
 *   POST /api/solve {gui, analysis}   -> job id (stabilised P1 Navier-Stokes + energy)
 *   GET  /api/job, /api/frame         -> progress, report, nodal fields
 * The P1 mesh is presented to the renderer as 6-node triangles whose mid-edge nodes carry
 * the average of the two vertices, so P2 interpolation reproduces the linear FE field exactly.
 * Cell classes: 0 middle_cell, 1 wall_cell, 2 corner_cell (per element, as in the GUI).
 */
var FS = (typeof FS !== "undefined") ? FS : {};
(function (FS) {
  "use strict";
  // the in-browser engine (same as the phone) is loaded first; keep it and register this one beside it
  const LOCAL = { meshSketch: FS.meshSketch, buildFEMesh: FS.buildFEMesh, classCounts: FS.classCounts, Solver: FS.Solver, p2: FS.p2, ELEMENT: FS.ELEMENT || "P2", CAPS: { transient: false } };

  // ----------------------------------------------------------- P2 basis (used by render.js)
  function p2(xi, eta) {
    const L = [1 - xi - eta, xi, eta], dL = [[-1, -1], [1, 0], [0, 1]];
    const N = [L[0] * (2 * L[0] - 1), L[1] * (2 * L[1] - 1), L[2] * (2 * L[2] - 1), 4 * L[0] * L[1], 4 * L[1] * L[2], 4 * L[2] * L[0]];
    const dN = [];
    for (let i = 0; i < 3; i++) dN.push([(4 * L[i] - 1) * dL[i][0], (4 * L[i] - 1) * dL[i][1]]);
    for (const [i, j] of [[0, 1], [1, 2], [2, 0]]) dN.push([4 * (L[i] * dL[j][0] + L[j] * dL[i][0]), 4 * (L[i] * dL[j][1] + L[j] * dL[i][1])]);
    return [N, dN];
  }
  FS.p2 = p2;
  FS.CAPS = { transient: true };     // the server also runs BDF2 transient analyses (frames)
  FS.ELEMENT = "P1";

  // ----------------------------------------------------------------- server I/O
  FS.guiDoc = function (sk, h) {
    const physics = Object.assign({}, FS.DEFAULT_PHYSICS, sk.physics);
    if (h != null) physics.h = h;
    return { physics, mesh: sk.mesh || null, entities: sk.entities.map((e) => Object.assign({ id: e.id }, e.toJSON())) };
  };
  async function api(path, body) {
    let r;
    try {
      r = await fetch(path, body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {});
    } catch (e) { throw new Error("solver server not reachable (start it with: python3 app.py)"); }
    let d = null; try { d = await r.json(); } catch (e) { d = { message: r.statusText }; }
    if (!r.ok) { const err = new Error(d.message || d.error || r.statusText); err.data = d; throw err; }
    return d;
  }
  FS.api = api;

  function minAngle(nodes, tris) {
    let mn = 180;
    for (let e = 0; e < tris.length; e += 3) for (let k = 0; k < 3; k++) {
      const a = tris[e + k], b = tris[e + (k + 1) % 3], c = tris[e + (k + 2) % 3];
      const ux = nodes[2 * b] - nodes[2 * a], uy = nodes[2 * b + 1] - nodes[2 * a + 1], vx = nodes[2 * c] - nodes[2 * a], vy = nodes[2 * c + 1] - nodes[2 * a + 1];
      mn = Math.min(mn, Math.abs(Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy)) * 180 / Math.PI);
    }
    return mn;
  }

  /* async: returns {payload, minAngle} (the GUI awaits it) */
  FS.meshSketch = async function (sk, h) {
    const payload = await api("/api/mesh", { gui: FS.guiDoc(sk, h) });
    return { payload, minAngle: minAngle(payload.nodes, payload.tris) };
  };

  FS.buildFEMesh = function (sk, msh) {
    const P = msh.payload, nv = P.nn, nt = P.ne, T = P.tris;
    const emap = new Map(), mids = [], conn = new Int32Array(6 * nt);
    for (let e = 0; e < nt; e++) for (let k = 0; k < 3; k++) {
      const a = T[3 * e + k], b = T[3 * e + (k + 1) % 3], key = a < b ? a * nv + b : b * nv + a;
      let id = emap.get(key);
      if (id === undefined) { id = nv + mids.length; mids.push([a, b]); emap.set(key, id); }
      conn[6 * e + k] = a; conn[6 * e + 3 + k] = id;
    }
    const n2 = nv + mids.length, X = new Float64Array(2 * n2);
    X.set(P.nodes);
    mids.forEach(([a, b], k) => { X[2 * (nv + k)] = 0.5 * (P.nodes[2 * a] + P.nodes[2 * b]); X[2 * (nv + k) + 1] = 0.5 * (P.nodes[2 * a + 1] + P.nodes[2 * b + 1]); });
    // boundary tags -> wall / corner nodes -> per-element cell class
    const tags = new Map(), isB = new Uint8Array(nv), isC = new Uint8Array(nv);
    for (let b = 0; b < P.bmarks.length; b++) for (const n of [P.bedges[2 * b], P.bedges[2 * b + 1]]) {
      isB[n] = 1; if (!tags.has(n)) tags.set(n, new Set()); tags.get(n).add(P.bmarks[b]);
    }
    const cornerNodes = [];
    for (const [n, s] of tags) if (s.size > 1) { isC[n] = 1; cornerNodes.push(n); }
    const cls = new Uint8Array(nt), curvedCell = new Uint8Array(nt);
    for (let e = 0; e < nt; e++) { let b = 0, c = 0; for (let i = 0; i < 3; i++) { b |= isB[T[3 * e + i]]; c |= isC[T[3 * e + i]]; } cls[e] = c ? 2 : b ? 1 : 0; }
    const curvedIds = new Set(sk.entities.filter((x) => x.curved()).map((x) => x.id));
    const vertElem = new Map();
    for (let e = 0; e < nt; e++) for (let i = 0; i < 3; i++) { const n = T[3 * e + i]; if (!vertElem.has(n)) vertElem.set(n, []); vertElem.get(n).push(e); }
    for (let b = 0; b < P.bmarks.length; b++) if (curvedIds.has(P.bmarks[b])) {
      const a = P.bedges[2 * b], c = P.bedges[2 * b + 1];
      for (const e of vertElem.get(a) || []) if ([0, 1, 2].some((i) => T[3 * e + i] === c)) curvedCell[e] = 1;
    }
    return { nv, nt, n2, X, conn, cls, curvedCell, cornerNodes, minAngle: msh.minAngle, sketch: sk, p1: P, mids };
  };

  FS.classCounts = function (m) {
    const c = [0, 0, 0]; for (const k of m.cls) c[k]++;
    let cv = 0; for (const k of m.curvedCell) cv += k;
    return { middle: c[0], wall: c[1], corner: c[2], curved: cv };
  };

  // ------------------------------------------------------------------------- solver
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  class Solver {
    constructor(mesh, sk, log) {
      this.m = mesh; this.sk = sk; this.ph = Object.assign({}, FS.DEFAULT_PHYSICS, sk.physics);
      this.log = log || (() => {});
      this.flow = !!this.ph.solveFlow; this.heat = !!this.ph.solveHeat;
      if (!this.flow && !this.heat) throw new Error("Nothing to solve: enable flow and/or heat");
      this.ndof = (this.flow ? 3 : 0) * mesh.nv + (this.heat ? mesh.nv : 0);
      this.info = {}; this.cancel = false; this.warnings = []; this.U = new Float64Array(0);
      this.ou = this.ov = this.oT = this.op = -1; this.frame = 0; this.nframes = 1; this.times = [null];
    }

    async solve() {
      const tr = this.ph.transient || {};
      const analysis = tr.on ? { type: "transient", dt: +tr.dt, t_end: +tr.tEnd, save_every: Math.max(1, +tr.every | 0) } : { type: "steady" };
      const { job } = await api("/api/solve", { gui: FS.guiDoc(this.sk), analysis });
      this.job = job;
      let shown = 0, cancelSent = false;
      for (;;) {
        await sleep(300);
        if (this.cancel && !cancelSent) { cancelSent = true; api("/api/cancel", { job }).catch(() => {}); }
        const js = await api("/api/job?job=" + job);
        for (const line of js.log.slice(shown)) this.log(line);
        shown = js.log.length;
        if (js.status === "done") { this.result = js; break; }
        if (js.status === "error") throw new Error(js.error.message);
      }
      const js = this.result, rep = js.report;
      this.m = FS.buildFEMesh(this.sk, { payload: js.mesh, minAngle: minAngle(js.mesh.nodes, js.mesh.tris) });
      this.ndof = (this.flow ? 3 : 0) * this.m.nv + (this.heat ? this.m.nv : 0);
      this.report = rep; this.warnings = rep.warnings || [];
      this.info.time = rep.wall_time; this.nframes = js.nframes; this.times = js.times;
      await this.loadFrame(js.nframes - 1);
    }

    async loadFrame(k) {
      const fr = await api(`/api/frame?job=${this.job}&k=${k}&stream=0`);
      const m = this.m, n2 = m.n2, nv = m.nv;
      const ex = (a) => {                         // P1 nodal values -> 6-node layout
        const out = new Float64Array(n2); out.set(a.slice(0, nv));
        m.mids.forEach(([p, q], j) => { out[nv + j] = 0.5 * (a[p] + a[q]); });
        return out;
      };
      this.U = new Float64Array(3 * n2 + nv);
      this.ou = 0; this.ov = n2; this.oT = 2 * n2; this.op = 3 * n2;
      this.U.set(ex(fr.fields.u), 0); this.U.set(ex(fr.fields.v), n2); this.U.set(ex(fr.fields.T), 2 * n2);
      this.U.set(fr.fields.p.slice(0, nv), 3 * n2);
      this.vort2 = ex(fr.fields.vorticity);
      this.frame = k; this.t = fr.t; this.cache = {};
    }

    field(name) {
      if (!this.cache) this.cache = {};
      if (this.cache[name]) return this.cache[name];
      const m = this.m, n2 = m.n2, U = this.U, out = new Float64Array(n2);
      if (name === "u") out.set(U.subarray(this.ou, this.ou + n2));
      else if (name === "v") out.set(U.subarray(this.ov, this.ov + n2));
      else if (name === "T") out.set(U.subarray(this.oT, this.oT + n2));
      else if (name === "speed") { for (let i = 0; i < n2; i++) out[i] = Math.hypot(U[this.ou + i], U[this.ov + i]); }
      else if (name === "p") {
        for (let i = 0; i < m.nv; i++) out[i] = U[this.op + i];
        m.mids.forEach(([a, b], j) => { out[m.nv + j] = 0.5 * (U[this.op + a] + U[this.op + b]); });
      } else if (name === "vort") out.set(this.vort2);
      this.cache[name] = out;
      return out;
    }

    locator() {
      if (this._loc) return this._loc;
      const m = this.m, X = m.X;
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (let i = 0; i < m.nv; i++) { x0 = Math.min(x0, X[2 * i]); x1 = Math.max(x1, X[2 * i]); y0 = Math.min(y0, X[2 * i + 1]); y1 = Math.max(y1, X[2 * i + 1]); }
      const nc = Math.max(4, Math.ceil(Math.sqrt(m.nt))), cx = (x1 - x0) / nc || 1, cy = (y1 - y0) / nc || 1;
      const cells = Array.from({ length: nc * nc }, () => []);
      for (let e = 0; e < m.nt; e++) {
        let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
        for (let k = 0; k < 3; k++) { const n = m.conn[6 * e + k]; a0 = Math.min(a0, X[2 * n]); a1 = Math.max(a1, X[2 * n]); b0 = Math.min(b0, X[2 * n + 1]); b1 = Math.max(b1, X[2 * n + 1]); }
        const i0 = Math.max(0, Math.floor((a0 - x0) / cx)), i1 = Math.min(nc - 1, Math.floor((a1 - x0) / cx));
        const j0 = Math.max(0, Math.floor((b0 - y0) / cy)), j1 = Math.min(nc - 1, Math.floor((b1 - y0) / cy));
        for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) cells[j * nc + i].push(e);
      }
      this._loc = { x0, y0, cx, cy, nc, cells };
      return this._loc;
    }
    locate(x, y) {   // -> [e, xi, eta] or null
      const L = this.locator(), m = this.m, X = m.X;
      const fi = (x - L.x0) / L.cx, fj = (y - L.y0) / L.cy, eps = 1e-9;
      if (fi < -eps || fj < -eps || fi > L.nc + eps || fj > L.nc + eps) return null;
      const i = Math.min(L.nc - 1, Math.max(0, Math.floor(fi))), j = Math.min(L.nc - 1, Math.max(0, Math.floor(fj)));
      for (const e of L.cells[j * L.nc + i]) {
        const a = m.conn[6 * e], b = m.conn[6 * e + 1], c = m.conn[6 * e + 2];
        const ax = X[2 * a], ay = X[2 * a + 1], bx = X[2 * b] - ax, by = X[2 * b + 1] - ay, cx = X[2 * c] - ax, cy = X[2 * c + 1] - ay;
        const d = bx * cy - cx * by, px = x - ax, py = y - ay;
        const xi = (px * cy - cx * py) / d, eta = (bx * py - px * by) / d;
        if (Math.min(xi, eta, 1 - xi - eta) >= -1e-9) return [e, xi, eta];
      }
      return null;
    }
    evaluate(x, y, name) {
      const loc = this.locate(x, y); if (!loc) return NaN;
      const [e, xi, eta] = loc, m = this.m;
      if (name === "p") { const L = [1 - xi - eta, xi, eta]; let s = 0; for (let k = 0; k < 3; k++) s += L[k] * this.U[this.op + m.conn[6 * e + k]]; return s; }
      const f = this.field(name), [N] = p2(xi, eta);
      let s = 0; for (let i = 0; i < 6; i++) s += N[i] * f[m.conn[6 * e + i]];
      return s;
    }
    edge(eid) { return (this.report.edges || []).find((r) => r.id === eid) || {}; }
    force(eid) { const r = this.edge(eid); return [r.Fx || 0, r.Fy || 0]; }
    heatIn(eid) { return this.edge(eid).heat_in_conduction || 0; }
    diagnostics() {
      const r = this.report, d = {};
      if (this.flow) {
        let inflow = 0; for (const e of r.edges) if (e.volume_out < 0) inflow -= e.volume_out;
        Object.assign(d, { netOutflow: r.mass_imbalance, inflow, divRel: r.div_rel });
      }
      if (this.heat) {
        const per = {}; let adv = 0;
        for (const e of r.edges) { per[e.id] = e.heat_in_conduction; adv -= e.heat_in_advection; }
        Object.assign(d, { heatPer: per, advOut: adv, heatSource: r.heat_source,
          energyRel: Math.abs(r.energy_imbalance) / Math.max(r.energy_scale, 1e-30) });
      }
      return d;
    }
  }
  FS.Solver = Solver;
  /* engines: "local" = in-browser P2-P1 (materials, conjugate heat transfer, all features);
     "server" = fem2d Python (stabilised P1, adds transient BDF2; one fluid, no solid areas) */
  const SERVER = { meshSketch: FS.meshSketch, buildFEMesh: FS.buildFEMesh, classCounts: FS.classCounts, Solver: FS.Solver, p2: FS.p2, ELEMENT: "P1", CAPS: { transient: true, server: true } };
  FS.ENGINES = { local: LOCAL, server: SERVER };
  FS.useEngine = function (name) {
    const E = FS.ENGINES[name] || LOCAL;
    Object.assign(FS, { meshSketch: E.meshSketch, buildFEMesh: E.buildFEMesh, classCounts: E.classCounts, Solver: E.Solver, p2: E.p2, ELEMENT: E.ELEMENT });
    FS.CAPS = Object.assign({ engines: true }, E.CAPS); FS.engine = name in FS.ENGINES ? name : "local";
  };
  let saved = "local"; try { saved = localStorage.getItem("fsm.engine") || "local"; } catch (e) { }
  FS.useEngine(saved === "server" ? "server" : "local");
})(FS);
