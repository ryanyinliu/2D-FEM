/* geometry.js - sketch entities, closed loops, even-odd domain, JSON */
var FS = (typeof FS !== "undefined") ? FS : {};
(function (FS) {
  "use strict";
  const TAU = 2 * Math.PI;
  FS.VERSION = "1.12.0";
  FS.CAPS = FS.CAPS || { transient: true };    // the in-browser solver runs transient analyses (BDF2)
  FS.ELEMENT = FS.ELEMENT || "P2";
  FS.FLOW_TYPES = ["wall", "moving", "rotating", "inlet", "flowrate", "pressure", "outlet", "slip", "periodic"];
  FS.HEAT_TYPES = ["insulated", "temperature", "flux", "convection", "radiation", "convrad"];
  const wrap = (a) => { a %= TAU; return a < 0 ? a + TAU : a; };
  const defaultBC = () => ({ flow: "wall", flowVal: [0, 0], heat: "insulated", heatVal: [0, 0] });
  FS.defaultBC = defaultBC;
  const hyp = (x, y) => Math.sqrt(x * x + y * y);

  class Line {
    constructor(p0, p1) { this.kind = "line"; this.p0 = [p0[0], p0[1]]; this.p1 = [p1[0], p1[1]]; this.bc = defaultBC(); this.h = null; this.id = -1; }
    point(t) { return [this.p0[0] + t * (this.p1[0] - this.p0[0]), this.p0[1] + t * (this.p1[1] - this.p0[1])]; }
    length() { return hyp(this.p1[0] - this.p0[0], this.p1[1] - this.p0[1]); }
    endpoints() { return [this.p0, this.p1]; }
    curved() { return false; }
    nseg(h) { return Math.max(1, Math.ceil(this.length() / h - 1e-9)); }
    project(p) {
      const dx = this.p1[0] - this.p0[0], dy = this.p1[1] - this.p0[1], L2 = dx * dx + dy * dy;
      let t = L2 > 0 ? ((p[0] - this.p0[0]) * dx + (p[1] - this.p0[1]) * dy) / L2 : 0;
      t = Math.min(1, Math.max(0, t));
      return { pt: this.point(t), t };
    }
    snapPoints() { return [this.p0, this.p1, this.point(0.5)]; }
    params() { return [this.p0[0], this.p0[1], this.p1[0], this.p1[1]]; }
    paramNames() { return ["x1", "y1", "x2", "y2"]; }
    setParams(v) { this.p0 = [v[0], v[1]]; this.p1 = [v[2], v[3]]; }
    describe() { return `Line (${f(this.p0[0])}, ${f(this.p0[1])}) → (${f(this.p1[0])}, ${f(this.p1[1])}), L = ${f(this.length())}`; }
    toJSON() { return { kind: "line", p0: this.p0, p1: this.p1, bc: this.bc, h: this.h }; }
  }

  class Arc {
    constructor(c, r, a0, sweep) { this.kind = "arc"; this.c = [c[0], c[1]]; this.r = r; this.a0 = a0; this.sweep = sweep; this.bc = defaultBC(); this.h = null; this.id = -1; }
    static fromCenter(c, ps, pe, ccw) {
      const r = hyp(ps[0] - c[0], ps[1] - c[1]);
      const a0 = Math.atan2(ps[1] - c[1], ps[0] - c[0]), a1 = Math.atan2(pe[1] - c[1], pe[0] - c[0]);
      let sw = wrap(a1 - a0); if (sw < 1e-12) sw = TAU;
      if (!ccw) sw -= TAU;
      return new Arc(c, r, a0, sw);
    }
    static from3(p0, p1, pm) {
      const cc = FS.circle3(p0, p1, pm); if (!cc) return null;
      const [c, r] = cc;
      const a0 = Math.atan2(p0[1] - c[1], p0[0] - c[0]), a1 = Math.atan2(p1[1] - c[1], p1[0] - c[0]), am = Math.atan2(pm[1] - c[1], pm[0] - c[0]);
      const sw = wrap(a1 - a0);
      return wrap(am - a0) <= sw ? new Arc(c, r, a0, sw) : new Arc(c, r, a0, sw - TAU);
    }
    point(t) { const a = this.a0 + t * this.sweep; return [this.c[0] + this.r * Math.cos(a), this.c[1] + this.r * Math.sin(a)]; }
    length() { return Math.abs(this.sweep) * this.r; }
    endpoints() { return [this.point(0), this.point(1)]; }
    curved() { return true; }
    nseg(h) { return Math.max(1, Math.ceil(this.length() / h - 1e-9), Math.ceil(Math.abs(this.sweep) / (Math.PI / 12))); }
    project(p) {
      const th = Math.atan2(p[1] - this.c[1], p[0] - this.c[0]);
      const rel = this.sweep >= 0 ? wrap(th - this.a0) : wrap(this.a0 - th);
      const t = rel / Math.abs(this.sweep);
      if (t <= 1) return { pt: this.point(t), t };
      const e0 = this.point(0), e1 = this.point(1);
      return hyp(p[0] - e0[0], p[1] - e0[1]) < hyp(p[0] - e1[0], p[1] - e1[1]) ? { pt: e0, t: 0 } : { pt: e1, t: 1 };
    }
    snapPoints() { return [this.point(0), this.point(1), this.c, this.point(0.5)]; }
    params() { return [this.c[0], this.c[1], this.r, this.a0 * 180 / Math.PI, this.sweep * 180 / Math.PI]; }
    paramNames() { return ["cx", "cy", "r", "start°", "sweep°"]; }
    setParams(v) { this.c = [v[0], v[1]]; this.r = v[2]; this.a0 = v[3] * Math.PI / 180; this.sweep = v[4] * Math.PI / 180; }
    describe() { return `Arc c=(${f(this.c[0])}, ${f(this.c[1])}) r=${f(this.r)} sweep ${f(this.sweep * 180 / Math.PI)}°`; }
    toJSON() { return { kind: "arc", c: this.c, r: this.r, a0: this.a0, sweep: this.sweep, bc: this.bc, h: this.h }; }
  }

  class Circle {
    constructor(c, r) { this.kind = "circle"; this.c = [c[0], c[1]]; this.r = r; this.bc = defaultBC(); this.h = null; this.id = -1; }
    point(t) { const a = TAU * t; return [this.c[0] + this.r * Math.cos(a), this.c[1] + this.r * Math.sin(a)]; }
    length() { return TAU * this.r; }
    endpoints() { return null; }
    curved() { return true; }
    nseg(h) { return Math.max(12, Math.ceil(this.length() / h - 1e-9)); }
    project(p) { const th = wrap(Math.atan2(p[1] - this.c[1], p[0] - this.c[0])); return { pt: this.point(th / TAU), t: th / TAU }; }
    snapPoints() { return [this.c, this.point(0), this.point(0.25), this.point(0.5), this.point(0.75)]; }
    params() { return [this.c[0], this.c[1], this.r]; }
    paramNames() { return ["cx", "cy", "r"]; }
    setParams(v) { this.c = [v[0], v[1]]; this.r = v[2]; }
    describe() { return `Circle c=(${f(this.c[0])}, ${f(this.c[1])}) r=${f(this.r)}`; }
    toJSON() { return { kind: "circle", c: this.c, r: this.r, bc: this.bc, h: this.h }; }
  }

  function f(x) { return (+x).toPrecision(4).replace(/\.?0+$/, "").replace(/\.?0+e/, "e"); }
  FS.fmt = f;
  FS.Line = Line; FS.Arc = Arc; FS.Circle = Circle;

  FS.circle3 = function (a, b, c) {
    const d = 2 * (a[0] * (b[1] - c[1]) + b[0] * (c[1] - a[1]) + c[0] * (a[1] - b[1]));
    if (Math.abs(d) < 1e-14) return null;
    const A = a[0] * a[0] + a[1] * a[1], B = b[0] * b[0] + b[1] * b[1], C = c[0] * c[0] + c[1] * c[1];
    const ux = (A * (b[1] - c[1]) + B * (c[1] - a[1]) + C * (a[1] - b[1])) / d;
    const uy = (A * (c[0] - b[0]) + B * (a[0] - c[0]) + C * (b[0] - a[0])) / d;
    return [[ux, uy], hyp(a[0] - ux, a[1] - uy)];
  };

  FS.entityFromJSON = function (d) {
    let e;
    if (d.kind === "line") e = new Line(d.p0, d.p1);
    else if (d.kind === "arc") e = new Arc(d.c, d.r, d.a0, d.sweep);
    else e = new Circle(d.c, d.r);
    e.bc = Object.assign(defaultBC(), d.bc || {});
    e.h = d.h == null ? null : d.h;
    return e;
  };

  /* mesh controls: growth = how fast elements grow away from fine regions (size gain per unit
     distance); zones = refinement regions {type:"circle",c,r,h} / {type:"rect",a,b,h};
     points = singularity refinement {p,h0,g,R}: h(r) = h0 + g r for r < R;
     autoCorners = radial refinement at re-entrant (singular) corners, h0 = cornerRatio * h */
  FS.defaultMeshControls = () => ({ growth: 0.3, zones: [], points: [], autoCorners: true, cornerRatio: 0.25, cornerGrowth: 0.25, wallRefine: 0 });
  FS.DEFAULT_PHYSICS = { nu: 0.01, kappa: 0.01, beta: 0, gdir: [0, -1], Tref: 0, Q: 0, g: 1, solveFlow: true, solveHeat: true, h: 0.05 };
  /* real-unit physics for new sketches: gravity g [m/s2], reference temperature Tref [K], mesh size h [m] */
  FS.REAL_PHYSICS = { gdir: [0, -1], g: 9.81, Tref: 293.15, pref: 101325, Q: 0, solveFlow: true, solveHeat: true, h: 0.002 };

  class Sketch {
    constructor() {
      this.entities = []; this.physics = JSON.parse(JSON.stringify(FS.DEFAULT_PHYSICS)); this.nextId = 0; this.mesh = FS.defaultMeshControls();
      this.regions = [];        // material assignments: {seed:[x,y], mat:{...}, q: W/m3}
      this.ifaces = {};         // entity id -> "wall" | "open" for fluid|fluid interfaces
      this.regionDefaults = null; this.units = null;   // null: legacy non-dimensional model (see FS.ensureModel)
      this.rel = [];            // persistent relations and dimensions (constraints.js)
    }
    add(e) { e.id = this.nextId++; this.entities.push(e); return e; }
    remove(e) { this.entities = this.entities.filter((x) => x !== e); }
    byId(i) { return this.entities.find((e) => e.id === i) || null; }
    bbox() {
      let lo = [Infinity, Infinity], hi = [-Infinity, -Infinity];
      for (const e of this.entities) for (let k = 0; k <= 32; k++) {
        const p = e.point(k / 32);
        lo = [Math.min(lo[0], p[0]), Math.min(lo[1], p[1])]; hi = [Math.max(hi[0], p[0]), Math.max(hi[1], p[1])];
      }
      if (!this.entities.length) return [[0, 0], [1, 1]];
      return [lo, hi];
    }
    scale() { const [lo, hi] = this.bbox(); return hyp(hi[0] - lo[0], hi[1] - lo[1]) || 1; }
    /* returns {loops:[[{e,rev}]], errors:[], bad:[[x,y]]} */
    loops() {
      const tol = 1e-6 * this.scale();
      const verts = [];
      const vid = (p) => {
        for (let i = 0; i < verts.length; i++) if (hyp(p[0] - verts[i][0], p[1] - verts[i][1]) <= tol) return i;
        verts.push(p); return verts.length - 1;
      };
      const loops = [], errors = [], bad = [];
      const inc = new Map(), ends = new Map();
      for (const e of this.entities) {
        const ep = e.endpoints();
        if (!ep) { loops.push([{ e, rev: false }]); continue; }
        const a = vid(ep[0]), b = vid(ep[1]);
        if (a === b) { loops.push([{ e, rev: false }]); continue; }
        ends.set(e.id, [a, b]);
        for (const v of [a, b]) { if (!inc.has(v)) inc.set(v, []); inc.get(v).push(e); }
      }
      for (const [v, es] of inc) if (es.length !== 2) { bad.push(verts[v]); errors.push(`point (${f(verts[v][0])}, ${f(verts[v][1])}) joins ${es.length} edge(s)`); }
      if (errors.length) return { loops, errors, bad };
      const used = new Set();
      for (const e of this.entities) {
        if (!ends.has(e.id) || used.has(e.id)) continue;
        const loop = []; let cur = e, rev = false; const start = ends.get(e.id)[0];
        for (let guard = 0; guard < 100000; guard++) {
          used.add(cur.id); loop.push({ e: cur, rev });
          const [a, b] = ends.get(cur.id); const tip = rev ? a : b;
          if (tip === start) break;
          const nxt = inc.get(tip).find((x) => x.id !== cur.id);
          const [na, nb] = ends.get(nxt.id);
          cur = nxt; rev = nb === tip;
        }
        loops.push(loop);
      }
      return { loops, errors, bad };
    }
    toJSON() { return { physics: this.physics, mesh: this.mesh, regions: this.regions, ifaces: this.ifaces, regionDefaults: this.regionDefaults, units: this.units, rel: this.rel || [], labels: this.labels || [], airfoil: this.airfoil || undefined, entities: this.entities.map((e) => e.construction ? Object.assign(e.toJSON(), { construction: true }) : e.toJSON()) }; }
    static fromJSON(d) {
      const s = new Sketch();
      Object.assign(s.physics, d.physics || {});
      s.mesh = Object.assign(FS.defaultMeshControls(), d.mesh || {});
      s.regions = (d.regions || []).map((r) => ({ seed: r.seed.slice(), mat: Object.assign({}, r.mat), q: +r.q || 0 }));
      s.ifaces = Object.assign({}, d.ifaces || {});
      s.regionDefaults = d.regionDefaults ? JSON.parse(JSON.stringify(d.regionDefaults)) : null;
      s.labels = Array.isArray(d.labels) ? JSON.parse(JSON.stringify(d.labels)) : [];
      if (d.airfoil) s.airfoil = JSON.parse(JSON.stringify(d.airfoil));      // an airfoil analysis model (airfoil.js)      // the user's labels on result plots
      s.units = d.units ? Object.assign({}, d.units) : null;
      s.rel = (d.rel || []).map((r) => JSON.parse(JSON.stringify(r)));
      for (const ed of d.entities || []) { const e = s.add(FS.entityFromJSON(ed)); if (ed.construction) e.construction = true; }
      return s;
    }
    clone() { return Sketch.fromJSON(JSON.parse(JSON.stringify(this.toJSON()))); }
  }
  FS.Sketch = Sketch;
  /* Sketches without a material model (older files, the benchmark examples) are non-dimensional:
     one custom fluid with rho = cp = 1, mu = nu, k = kappa, rho*beta*g = beta, holes for inner areas,
     and the heat source Q applied in every fluid area. */
  FS.ensureModel = function (sk) {
    if (sk.regionDefaults) { if (!sk.units) sk.units = { system: "mm", over: {} }; return sk; }
    const p = sk.physics;
    sk.regionDefaults = {
      outer: { id: "custom", name: "Custom fluid (ν, κ)", cat: "Custom", kind: "fluid", rho: 1, cp: 1, k: +p.kappa, mu: +p.nu, beta: +p.beta || 0, src: "U" },
      inner: { id: "void", name: "Empty (cut-out / hole)", cat: "Special", kind: "void", src: "U" },
    };
    p.g = 1; if (p.Tref == null) p.Tref = 0;
    if (!sk.units) sk.units = { system: "nd", over: {} };
    return sk;
  };
  /* a new, empty real-unit sketch */
  FS.newSketch = function (units) {
    const sk = new Sketch();
    sk.physics = JSON.parse(JSON.stringify(FS.REAL_PHYSICS));
    sk.regionDefaults = FS.defaultRegionDefaults();
    sk.units = units ? JSON.parse(JSON.stringify(units)) : { system: "mm", over: {} };
    return sk;
  };

  FS.rectangle = function (sk, x0, y0, x1, y1) {
    const P = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
    return [0, 1, 2, 3].map((i) => sk.add(new Line(P[i], P[(i + 1) % 4])));
  };

  /* even-odd point in polygons with y-band acceleration */
  class Domain {
    constructor(polys, edges) {
      this.edges = edges ? edges.slice() : [];
      if (!edges) for (const P of polys) for (let i = 0; i < P.length; i++) {
        const a = P[i], b = P[(i + 1) % P.length];
        this.edges.push([a[0], a[1], b[0], b[1]]);
      }
      let ylo = Infinity, yhi = -Infinity;
      for (const ed of this.edges) { ylo = Math.min(ylo, ed[1], ed[3]); yhi = Math.max(yhi, ed[1], ed[3]); }
      this.ylo = ylo; this.yhi = yhi;
      this.nb = Math.max(1, Math.min(512, Math.ceil(this.edges.length / 4)));
      this.bands = Array.from({ length: this.nb }, () => []);
      const H = (yhi - ylo) || 1;
      this.bh = H / this.nb;
      for (const ed of this.edges) {
        const y0 = Math.min(ed[1], ed[3]), y1 = Math.max(ed[1], ed[3]);
        const i0 = Math.max(0, Math.floor((y0 - ylo) / this.bh)), i1 = Math.min(this.nb - 1, Math.floor((y1 - ylo) / this.bh));
        for (let i = i0; i <= i1; i++) this.bands[i].push(ed);
      }
    }
    inside(x, y) {
      if (y < this.ylo || y > this.yhi) return false;
      const i = Math.min(this.nb - 1, Math.max(0, Math.floor((y - this.ylo) / this.bh)));
      let c = false;
      for (const [x0, y0, x1, y1] of this.bands[i]) {
        if ((y0 > y) !== (y1 > y)) {
          const xc = x0 + (y - y0) * (x1 - x0) / (y1 - y0);
          if (xc > x) c = !c;
        }
      }
      return c;
    }
  }
  FS.Domain = Domain;
})(FS);
if (typeof module !== "undefined") module.exports = FS;

