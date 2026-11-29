/* FEM2D Studio – sketcher, boundary-condition picker, mesher front-end and result viewer. */
'use strict';
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const NS = 'http://www.w3.org/2000/svg', TAU = 2 * Math.PI;
const svg = $('#svg'), canvas = $('#field'), ctx = canvas.getContext('2d');

const FLOW_TYPES = { wall: 'No-slip wall', moving: 'Moving wall', inlet: 'Velocity inlet', outlet: 'Outlet (p = 0)', slip: 'Slip / symmetry' };
const HEAT_TYPES = { insulated: 'Insulated', temperature: 'Fixed temperature', flux: 'Heat flux in', convection: 'Convection' };
const FLOW_COLORS = { wall: '#4a5568', moving: '#8e44ad', inlet: '#1f6fd1', outlet: '#2a9d4b', slip: '#12a5a5' };
const HEAT_COLORS = { insulated: '#8a94a3', temperature: '#d62828', flux: '#f08a00', convection: '#c0398b' };
const TOOL_PROMPTS = {
  select: 'Select: click entities, drag end points. Del deletes.',
  line: ['Line: start point', 'Line: next point (Esc / double-click ends, click start to close)'],
  rect: ['Rectangle: first corner', 'Rectangle: opposite corner'],
  circle: ['Circle: centre', 'Circle: point on circle or radius'],
  carc: ['Center arc: centre', 'Center arc: start point or radius', 'Center arc: end point or sweep (deg)'],
  arc3: ['3-point arc: start point', '3-point arc: end point', '3-point arc: point on arc'],
};

// ------------------------------------------------------------------------------------------ state
const S = {
  mode: 'sketch', tool: 'select', ents: [], nextId: 0, sel: new Set(), hover: null,
  view: { cx: 0.5, cy: 0.5, s: 400 }, W: 800, H: 600,
  pts: [], chainStart: null, cursor: { x: 0, y: 0 }, snap: null, sweep: 0, lastAng: null,
  undo: [], redo: [], drag: null, pan: null, space: false, alt: false,
  mesh: null, meshErr: null, errEnts: new Set(), errPts: [],
  job: null, result: null, frames: {}, frameIdx: 0, playing: null, anType: 'steady',
};

// ---------------------------------------------------------------------------------- geometry
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const P = (x, y) => ({ x, y });
const arr = p => [p.x, p.y], obj = a => P(a[0], a[1]);
const sweepOf = e => { const s = ((e.a1 - e.a0) % TAU + TAU) % TAU; return s < 1e-12 ? TAU : s; };
const onCircle = (c, r, a) => P(c[0] + r * Math.cos(a), c[1] + r * Math.sin(a));
function endpoints(e) {
  if (e.type === 'line') return [obj(e.p1), obj(e.p2)];
  if (e.type === 'arc') return [onCircle(e.c, e.r, e.a0), onCircle(e.c, e.r, e.a1)];
  return [];
}
function midpoint(e) {
  if (e.type === 'line') return P((e.p1[0] + e.p2[0]) / 2, (e.p1[1] + e.p2[1]) / 2);
  if (e.type === 'arc') return onCircle(e.c, e.r, e.a0 + sweepOf(e) / 2);
  return onCircle(e.c, e.r, Math.PI / 2);
}
function tangentAt(e, p) {        // entity direction: line p1->p2, arcs/circles CCW
  if (e.type === 'line') { const d = Math.hypot(e.p2[0] - e.p1[0], e.p2[1] - e.p1[1]); return P((e.p2[0] - e.p1[0]) / d, (e.p2[1] - e.p1[1]) / d); }
  const a = Math.atan2(p.y - e.c[1], p.x - e.c[0]); return P(-Math.sin(a), Math.cos(a));
}
function samplePts(e, n = 48) {
  if (e.type === 'line') return [obj(e.p1), obj(e.p2)];
  const a0 = e.type === 'arc' ? e.a0 : 0, sw = e.type === 'arc' ? sweepOf(e) : TAU;
  const m = Math.max(8, Math.ceil(n * sw / TAU)), out = [];
  for (let i = 0; i <= m; i++) out.push(onCircle(e.c, e.r, a0 + sw * i / m));
  return out;
}
function distToEntity(e, p) {
  if (e.type === 'line') {
    const a = obj(e.p1), b = obj(e.p2), dx = b.x - a.x, dy = b.y - a.y, L2 = dx * dx + dy * dy;
    const t = L2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / L2)) : 0;
    return dist(p, P(a.x + t * dx, a.y + t * dy));
  }
  const d = Math.abs(Math.hypot(p.x - e.c[0], p.y - e.c[1]) - e.r);
  if (e.type === 'circle') return d;
  const ang = ((Math.atan2(p.y - e.c[1], p.x - e.c[0]) - e.a0) % TAU + TAU) % TAU;
  if (ang <= sweepOf(e)) return d;
  const [s, t] = endpoints(e); return Math.min(dist(p, s), dist(p, t));
}
function circumcenter(a, b, c) {
  const d = 2 * (a.x * (b.y - c.y) + b.x * (c.y - a.y) + c.x * (a.y - b.y));
  if (Math.abs(d) < 1e-14) return null;
  const A = a.x * a.x + a.y * a.y, B = b.x * b.x + b.y * b.y, C = c.x * c.x + c.y * c.y;
  return P((A * (b.y - c.y) + B * (c.y - a.y) + C * (a.y - b.y)) / d, (A * (c.x - b.x) + B * (a.x - c.x) + C * (b.x - a.x)) / d);
}
function arcThrough(s, e, m) {     // 3-point arc as {c, r, a0, a1} (CCW a0 -> a1)
  const c = circumcenter(s, e, m); if (!c) return null;
  const r = dist(c, s), ang = p => Math.atan2(p.y - c.y, p.x - c.x);
  const as = ang(s), ae = ang(e), am = ang(m), n = x => ((x % TAU) + TAU) % TAU;
  return n(am - as) < n(ae - as) ? { c: arr(c), r, a0: as, a1: ae } : { c: arr(c), r, a0: ae, a1: as };
}
function extent() {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const e of S.ents) for (const p of samplePts(e, 32)) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
  return isFinite(x0) ? { x0, y0, x1, y1 } : null;
}
function tol() { const b = extent(); return 1e-6 * (b ? Math.max(b.x1 - b.x0, b.y1 - b.y0, 1e-9) : 1); }
function regionSegments() { const segs = []; for (const e of S.ents) { const p = samplePts(e, 96); for (let i = 0; i + 1 < p.length; i++) segs.push([p[i], p[i + 1]]); } return segs; }
function insideRegion(p, segs) {   // even-odd rule (same as the mesher)
  let c = 0;
  for (const [a, b] of segs) if ((a.y > p.y) !== (b.y > p.y) && p.x < a.x + (p.y - a.y) * (b.x - a.x) / (b.y - a.y)) c++;
  return c % 2 === 1;
}
function openEndpoints() {
  const pts = []; for (const e of S.ents) for (const p of endpoints(e)) pts.push(p);
  const t = tol() * 10, out = [];
  for (let i = 0; i < pts.length; i++) { let n = 0; for (let j = 0; j < pts.length; j++) if (dist(pts[i], pts[j]) < t) n++; if (n !== 2) out.push({ p: pts[i], n }); }
  return out;
}

// --------------------------------------------------------------------------------- view transform
const X = x => S.W / 2 + (x - S.view.cx) * S.view.s, Y = y => S.H / 2 - (y - S.view.cy) * S.view.s;
const toWorld = (sx, sy) => P(S.view.cx + (sx - S.W / 2) / S.view.s, S.view.cy - (sy - S.H / 2) / S.view.s);
function fit(margin = 0.12) {
  let b = extent();
  if (S.result) { const n = S.result.mesh.nodes; b = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity }; for (let i = 0; i < n.length; i += 2) { b.x0 = Math.min(b.x0, n[i]); b.x1 = Math.max(b.x1, n[i]); b.y0 = Math.min(b.y0, n[i + 1]); b.y1 = Math.max(b.y1, n[i + 1]); } }
  if (!b) b = { x0: 0, y0: 0, x1: 1, y1: 1 };
  const w = Math.max(b.x1 - b.x0, 1e-6), h = Math.max(b.y1 - b.y0, 1e-6);
  const bottom = 84, right = 120;    // keep geometry clear of the command bar / HUD and colour bar
  S.view.s = Math.min((S.W - right) / (w * (1 + 2 * margin)), (S.H - bottom) / (h * (1 + 2 * margin)));
  S.view.cx = (b.x0 + b.x1) / 2 + (right / 2) / S.view.s; S.view.cy = (b.y0 + b.y1) / 2 - (bottom / 2) / S.view.s;
  renderAll();
}

// ---------------------------------------------------------------------------------- svg helpers
function el(tag, attrs = {}, parent) { const n = document.createElementNS(NS, tag); for (const k in attrs) n.setAttribute(k, attrs[k]); if (parent) parent.appendChild(n); return n; }
const layers = {};
for (const id of ['grid', 'mesh', 'flow', 'ents', 'labels', 'points', 'preview']) layers[id] = el('g', { id: 'g-' + id }, svg);
const clear = g => { while (g.firstChild) g.removeChild(g.firstChild); };
function entPath(e) {
  if (e.type === 'line') return `M${X(e.p1[0])},${Y(e.p1[1])}L${X(e.p2[0])},${Y(e.p2[1])}`;
  const R = e.r * S.view.s;
  if (e.type === 'circle' || sweepOf(e) >= TAU - 1e-9) {
    const cx = X(e.c[0]), cy = Y(e.c[1]); return `M${cx + R},${cy}A${R},${R} 0 1 0 ${cx - R},${cy}A${R},${R} 0 1 0 ${cx + R},${cy}`;
  }
  const [a, b] = endpoints(e);
  return `M${X(a.x)},${Y(a.y)}A${R},${R} 0 ${sweepOf(e) > Math.PI ? 1 : 0} 0 ${X(b.x)},${Y(b.y)}`;
}

// -------------------------------------------------------------------------------------- render
function renderAll() { renderGrid(); renderMesh(); renderField(); renderFlow(); renderEnts(); renderPreview(); }
function renderGrid() {
  const g = layers.grid; clear(g);
  if (S.mode === 'solve' && S.result) return;
  const gs = parseFloat($('#grid-size').value) || 0.1;
  let step = gs; while (step * S.view.s < 8) step *= 5; while (step * S.view.s > 80) step /= 5;
  const a = toWorld(0, S.H), b = toWorld(S.W, 0);
  let d = '', D = '';
  for (let x = Math.floor(a.x / step) * step; x <= b.x; x += step) { const major = Math.abs(Math.round(x / step) % 5) === 0; (major ? (D += `M${X(x)},0V${S.H}`) : (d += `M${X(x)},0V${S.H}`)); }
  for (let y = Math.floor(a.y / step) * step; y <= b.y; y += step) { const major = Math.abs(Math.round(y / step) % 5) === 0; (major ? (D += `M0,${Y(y)}H${S.W}`) : (d += `M0,${Y(y)}H${S.W}`)); }
  el('path', { d, class: 'grid-minor' }, g); el('path', { d: D, class: 'grid-major' }, g);
  el('path', { d: `M${X(0)},0V${S.H}M0,${Y(0)}H${S.W}`, class: 'axis' }, g);
}
function meshData() { return S.mode === 'solve' && S.result ? S.result.mesh : (S.mode === 'mesh' || S.mode === 'bc') ? S.mesh : null; }
function renderMesh() {
  const g = layers.mesh; clear(g);
  const m = meshData(); if (!m) return;
  if (S.mode === 'solve' && !$('#r-mesh').checked) return;
  if (S.mode === 'bc') return;
  const n = m.nodes, t = m.tris; let d = '';
  for (let k = 0; k < t.length; k += 3) {
    const a = t[k] * 2, b = t[k + 1] * 2, c = t[k + 2] * 2;
    d += `M${X(n[a]).toFixed(1)},${Y(n[a + 1]).toFixed(1)}L${X(n[b]).toFixed(1)},${Y(n[b + 1]).toFixed(1)}L${X(n[c]).toFixed(1)},${Y(n[c + 1]).toFixed(1)}Z`;
  }
  el('path', { d, class: 'meshline' }, g);
}
function renderEnts() {
  const g = layers.ents, gl = layers.labels, gp = layers.points; clear(g); clear(gl); clear(gp);
  const bcMode = S.mode === 'bc', res = S.mode === 'solve' && S.result;
  const segs = bcMode ? regionSegments() : null;
  for (const e of S.ents) {
    const d = entPath(e);
    const cls = ['ent'];
    if (S.sel.has(e.id)) cls.push('sel'); else if (S.hover === e.id) cls.push('hover');
    if (S.errEnts.has(e.id)) cls.push('err');
    const p = el('path', { d, class: cls.join(' ') }, g);
    if (bcMode && !S.sel.has(e.id) && S.hover !== e.id && !S.errEnts.has(e.id)) { p.style.stroke = FLOW_COLORS[(e.flow || {}).type || 'wall']; p.style.strokeWidth = 3; }
    if (res) { p.style.stroke = '#222'; p.style.strokeWidth = 1.5; }
    el('path', { d, class: 'hit', 'data-id': e.id }, g);
    if (bcMode) bcLabel(e, gl, segs);
    if (!res && e.type !== 'line' && (S.mode === 'sketch')) { el('circle', { cx: X(e.c[0]), cy: Y(e.c[1]), r: 2.5, class: 'ctr' }, gp); }
  }
  if (S.mode === 'sketch') {
    for (const e of S.ents) for (const p of endpoints(e)) el('circle', { cx: X(p.x), cy: Y(p.y), r: 2.6, class: 'pt' }, gp);
    for (const o of openEndpoints()) el('circle', { cx: X(o.p.x), cy: Y(o.p.y), r: 4.5, class: 'pt open' }, gp);
  }
  for (const p of S.errPts) el('circle', { cx: X(p[0]), cy: Y(p[1]), r: 7, class: 'snapmark', style: 'stroke:#d62828' }, gp);
  updateSketchStatus();
}
function bcLabel(e, g, segs) {
  const f = e.flow || { type: 'wall' }, h = e.heat || { type: 'insulated' };
  const m = midpoint(e), t = tangentAt(e, m), n0 = P(-t.y, t.x);
  const eps = 6 / S.view.s, inward = insideRegion(P(m.x + n0.x * eps, m.y + n0.y * eps), segs) ? n0 : P(-n0.x, -n0.y);
  const L = 26 / S.view.s;
  const arrow = (dx, dy, col) => {
    const x1 = X(m.x), y1 = Y(m.y), x2 = X(m.x + dx * L), y2 = Y(m.y + dy * L);
    el('line', { x1, y1, x2, y2, stroke: col, 'stroke-width': 2 }, g);
    const ang = Math.atan2(y2 - y1, x2 - x1), hl = 7;
    el('path', { d: `M${x2},${y2}L${x2 - hl * Math.cos(ang - 0.45)},${y2 - hl * Math.sin(ang - 0.45)}L${x2 - hl * Math.cos(ang + 0.45)},${y2 - hl * Math.sin(ang + 0.45)}Z`, fill: col }, g);
  };
  if (f.type === 'moving') { const sgn = (f.reverse ? -1 : 1) * (Math.sign(f.speed ?? 1) || 1); arrow(t.x * sgn, t.y * sgn, FLOW_COLORS.moving); }
  if (f.type === 'inlet') arrow(inward.x, inward.y, FLOW_COLORS.inlet);
  if (f.type === 'outlet') arrow(-inward.x, -inward.y, FLOW_COLORS.outlet);
  const fl = { wall: 'Wall', moving: `Moving ${fmt(f.speed ?? 1)}`, inlet: `Inlet ${fmt(f.speed ?? 1)}${f.profile === 'parabolic' ? ' ∩' : ''}`, outlet: 'Outlet', slip: 'Slip' }[f.type];
  const hl = { insulated: '', temperature: `T=${fmt(h.T ?? 0)}`, flux: `q=${fmt(h.q ?? 0)}`, convection: `h=${fmt(h.h ?? 1)}, T∞=${fmt(h.Tinf ?? 0)}` }[h.type];
  const off = 16, lx = X(m.x) - inward.x * off, ly = Y(m.y) + inward.y * off;
  const tx = el('text', { x: lx, y: ly, class: 'bclabel', 'text-anchor': 'middle', 'dominant-baseline': 'middle' }, g);
  const t1 = el('tspan', { fill: FLOW_COLORS[f.type] }, tx); t1.textContent = `#${e.id} ${fl}`;
  if (hl) { const t2 = el('tspan', { fill: HEAT_COLORS[h.type], dx: 4 }, tx); t2.textContent = hl; }
  if (e.h) { const t3 = el('tspan', { fill: '#666', dx: 4 }, tx); t3.textContent = `h=${fmt(e.h)}`; }
}
function updateSketchStatus() {
  const st = $('#sketch-status'); if (!st) return;
  if (!S.ents.length) { st.textContent = 'Empty sketch. Pick a tool on the left or load an example.'; st.className = 'hint'; return; }
  const open = openEndpoints();
  if (open.length) { st.textContent = `${S.ents.length} entities · ${open.length} open/branching end point(s) shown in red: contours must be closed.`; st.className = 'hint err'; }
  else { st.textContent = `${S.ents.length} entities · all contours closed ✓`; st.className = 'hint ok'; }
}
function renderPreview() {
  const g = layers.preview; clear(g);
  const c = S.cursor, sn = S.snap;
  if (sn && sn.kind && S.mode === 'sketch' && S.tool !== 'select' || (S.drag && sn && sn.kind)) {
    const x = X(c.x), y = Y(c.y);
    if (sn.kind === 'grid') el('rect', { x: x - 3, y: y - 3, width: 6, height: 6, class: 'snapmark', style: 'stroke-width:1' }, g);
    else el('circle', { cx: x, cy: y, r: 6, class: 'snapmark' }, g);
    if (sn.infer) { const a = sn.infer; el('line', { x1: X(a.x), y1: Y(a.y), x2: x, y2: y, class: 'infer' }, g); }
  }
  $('#snapinfo').textContent = sn && sn.kind && sn.kind !== 'grid' ? sn.kind + (sn.infer ? '' : '') : '';
  if (S.mode !== 'sketch' || !S.pts.length) return;
  const p = S.pts, dimText = (txt, at) => { const t = el('text', { x: X(at.x) + 10, y: Y(at.y) - 10, class: 'dim' }, g); t.textContent = txt; };
  if (S.tool === 'line') {
    const a = p[p.length - 1]; el('path', { d: `M${X(a.x)},${Y(a.y)}L${X(c.x)},${Y(c.y)}`, class: 'preview' }, g);
    dimText(`L ${fmt(dist(a, c))}  ∠ ${fmt(Math.atan2(c.y - a.y, c.x - a.x) * 180 / Math.PI)}°`, c);
  } else if (S.tool === 'rect') {
    const a = p[0]; el('rect', { x: Math.min(X(a.x), X(c.x)), y: Math.min(Y(a.y), Y(c.y)), width: Math.abs(X(c.x) - X(a.x)), height: Math.abs(Y(c.y) - Y(a.y)), class: 'preview' }, g);
    dimText(`${fmt(Math.abs(c.x - a.x))} × ${fmt(Math.abs(c.y - a.y))}`, c);
  } else if (S.tool === 'circle') {
    const r = dist(p[0], c); el('circle', { cx: X(p[0].x), cy: Y(p[0].y), r: r * S.view.s, class: 'preview' }, g);
    el('line', { x1: X(p[0].x), y1: Y(p[0].y), x2: X(c.x), y2: Y(c.y), class: 'constr' }, g); dimText(`R ${fmt(r)}`, c);
  } else if (S.tool === 'carc') {
    if (p.length === 1) { el('line', { x1: X(p[0].x), y1: Y(p[0].y), x2: X(c.x), y2: Y(c.y), class: 'constr' }, g); dimText(`R ${fmt(dist(p[0], c))}`, c); }
    else { const a = pendingCenterArc(); if (a) { el('path', { d: entPath(a), class: 'preview' }, g); dimText(`R ${fmt(a.r)}  sweep ${fmt(S.sweep * 180 / Math.PI)}°`, c); }
      el('circle', { cx: X(p[0].x), cy: Y(p[0].y), r: dist(p[0], p[1]) * S.view.s, class: 'constr' }, g); }
  } else if (S.tool === 'arc3') {
    if (p.length === 1) el('path', { d: `M${X(p[0].x)},${Y(p[0].y)}L${X(c.x)},${Y(c.y)}`, class: 'constr' }, g);
    else { const a = arcThrough(p[0], p[1], c); if (a) { el('path', { d: entPath({ type: 'arc', ...a }), class: 'preview' }, g); dimText(`R ${fmt(a.r)}`, c); } }
  }
}
function fmt(v) { if (v === undefined || v === null || !isFinite(v)) return '–'; const a = Math.abs(v); return a !== 0 && (a < 1e-3 || a >= 1e5) ? v.toExponential(3) : (+v.toFixed(4)).toString(); }

// ---------------------------------------------------------------------------------- snapping
function snapPoints() {
  const out = [];
  for (const e of S.ents) {
    if (S.drag && S.drag.ids.has(e.id)) continue;
    for (const p of endpoints(e)) out.push({ p, kind: 'endpoint' });
    if (e.type !== 'circle') out.push({ p: midpoint(e), kind: 'midpoint' });
    if (e.type !== 'line') out.push({ p: obj(e.c), kind: 'center' });
    if (e.type === 'circle') for (let k = 0; k < 4; k++) out.push({ p: onCircle(e.c, e.r, k * Math.PI / 2), kind: 'quadrant' });
  }
  for (const p of S.pts) out.push({ p, kind: 'endpoint' });
  return out;
}
function computeSnap(raw) {
  if (S.alt) return { p: raw, kind: null };
  if ($('#snap-obj').checked) {
    let best = null, bd = 10 / S.view.s;
    for (const c of snapPoints()) { const d = dist(c.p, raw); if (d < bd) { bd = d; best = c; } }
    if (best) return { p: { ...best.p }, kind: best.kind };
  }
  let p = { ...raw }, kind = null;
  const g = parseFloat($('#grid-size').value);
  if ($('#snap-grid').checked && g > 0) { p = P(Math.round(p.x / g) * g, Math.round(p.y / g) * g); if (dist(p, raw) * S.view.s < 12) kind = 'grid'; else p = { ...raw }; }
  const last = S.tool === 'line' && S.pts.length ? S.pts[S.pts.length - 1] : (S.tool === 'rect' && S.pts.length ? null : null);
  if (last && $('#snap-hv').checked) {
    const dx = p.x - last.x, dy = p.y - last.y, t = Math.tan(3 * Math.PI / 180);
    if (Math.abs(dy) < Math.abs(dx) * t) return { p: P(p.x, last.y), kind: 'horizontal', infer: last };
    if (Math.abs(dx) < Math.abs(dy) * t) return { p: P(last.x, p.y), kind: 'vertical', infer: last };
  }
  return { p, kind };
}

// ------------------------------------------------------------------------------- undo / redo
const snapshot = () => JSON.stringify({ ents: S.ents, nextId: S.nextId });
function pushUndo() { S.undo.push(snapshot()); if (S.undo.length > 200) S.undo.shift(); S.redo = []; }
function restore(js) { const o = JSON.parse(js); S.ents = o.ents; S.nextId = o.nextId; S.sel.clear(); geometryChanged(false); }
function undo() { if (!S.undo.length) return; S.redo.push(snapshot()); restore(S.undo.pop()); }
function redo() { if (!S.redo.length) return; S.undo.push(snapshot()); restore(S.redo.pop()); }
function geometryChanged(meshOnly = true) {
  S.mesh = null; S.errEnts.clear(); S.errPts = [];
  if (S.result) { S.result = null; S.frames = {}; $('#results').hidden = true; $('#colorbar').hidden = true; status('Geometry changed: mesh and results cleared.'); }
  autosave(); renderAll(); renderProps(); renderBCEditor();
}
function bcChanged() { if (S.result) status('Boundary conditions changed – press Run to update the results.'); autosave(); renderEnts(); }

// ------------------------------------------------------------------------------ entity creation
function addEnt(e) { e.id = S.nextId++; S.ents.push(e); return e; }
function placePoint(p) {
  const t = S.tool, pts = S.pts;
  if (t === 'line') {
    if (!pts.length) { pushUndo(); S.pts = [p]; S.chainStart = p; }
    else {
      const a = pts[pts.length - 1];
      if (dist(a, p) < tol()) return;
      addEnt({ type: 'line', p1: arr(a), p2: arr(p) });
      if (S.chainStart && dist(p, S.chainStart) < tol() * 10 && S.ents.length) { S.pts = []; S.chainStart = null; }
      else S.pts = [p];
      geometryChanged();
    }
  } else if (t === 'rect') {
    if (!pts.length) S.pts = [p];
    else {
      const a = pts[0]; if (Math.abs(a.x - p.x) < tol() || Math.abs(a.y - p.y) < tol()) return;
      pushUndo();
      const q = [a, P(p.x, a.y), p, P(a.x, p.y)];
      for (let i = 0; i < 4; i++) addEnt({ type: 'line', p1: arr(q[i]), p2: arr(q[(i + 1) % 4]) });
      S.pts = []; geometryChanged();
    }
  } else if (t === 'circle') {
    if (!pts.length) S.pts = [p];
    else { const r = dist(pts[0], p); if (r < tol()) return; pushUndo(); addEnt({ type: 'circle', c: arr(pts[0]), r }); S.pts = []; geometryChanged(); }
  } else if (t === 'carc') {
    if (!pts.length) S.pts = [p];
    else if (pts.length === 1) { if (dist(pts[0], p) < tol()) return; S.pts = [pts[0], p]; S.sweep = 0; S.lastAng = Math.atan2(p.y - pts[0].y, p.x - pts[0].x); }
    else { updateSweep(p); const a = pendingCenterArc(); if (!a || Math.abs(S.sweep) < 1e-6) return; pushUndo(); addEnt(a); S.pts = []; geometryChanged(); }
  } else if (t === 'arc3') {
    if (pts.length < 2) { if (pts.length === 1 && dist(pts[0], p) < tol()) return; S.pts = [...pts, p]; }
    else { const a = arcThrough(pts[0], pts[1], p); if (!a) return; pushUndo(); addEnt({ type: 'arc', ...a }); S.pts = []; geometryChanged(); }
  }
  updatePrompt(); renderPreview();
}
function updateSweep(p) {
  const c = S.pts[0], a = Math.atan2(p.y - c.y, p.x - c.x);
  if (S.lastAng === null) S.lastAng = a;
  let d = a - S.lastAng; d = ((d + Math.PI) % TAU + TAU) % TAU - Math.PI;
  S.sweep = Math.max(-TAU + 1e-6, Math.min(TAU - 1e-6, S.sweep + d)); S.lastAng = a;
}
function pendingCenterArc() {
  if (S.pts.length < 2) return null;
  const c = S.pts[0], s = S.pts[1], r = dist(c, s), as = Math.atan2(s.y - c.y, s.x - c.x);
  if (Math.abs(S.sweep) < 1e-9) return null;
  return S.sweep > 0 ? { type: 'arc', c: arr(c), r, a0: as, a1: as + S.sweep } : { type: 'arc', c: arr(c), r, a0: as + S.sweep, a1: as };
}
function endChain() { S.pts = []; S.chainStart = null; S.sweep = 0; S.lastAng = null; updatePrompt(); renderPreview(); }
function setTool(t) {
  if (S.mode !== 'sketch' && t !== 'select') setMode('sketch');
  S.tool = t; endChain();
  $$('#sketch-tools [data-tool]').forEach(b => b.classList.toggle('active', b.dataset.tool === t));
  svg.style.cursor = t === 'select' ? 'default' : 'crosshair';
  updatePrompt();
}
function updatePrompt() {
  let p = TOOL_PROMPTS[S.tool];
  if (S.mode === 'bc') p = 'Click an edge (Shift+click for more) to edit its boundary conditions';
  else if (S.mode === 'mesh') p = 'Set the element size and press Generate mesh';
  else if (S.mode === 'solve') p = 'Move the mouse over the result to probe values';
  else if (Array.isArray(p)) p = p[Math.min(S.pts.length, p.length - 1)];
  $('#cmd-prompt').textContent = p + (S.mode === 'sketch' && S.tool !== 'select' ? ' ›' : '');
  $('#cmd-input').disabled = !(S.mode === 'sketch' && S.tool !== 'select');
  status(p);
}

// ------------------------------------------------------------------------------- command line
const NUM = '([-+]?(?:\\d+\\.?\\d*|\\.\\d+)(?:[eE][-+]?\\d+)?)';
function runCommand(txt) {
  txt = txt.trim(); if (!txt) return;
  const last = S.pts.length ? S.pts[S.pts.length - 1] : null;
  let m;
  if ((m = txt.match(new RegExp(`^@\\s*${NUM}\\s*<\\s*${NUM}$`)))) {
    if (!last) return status('Relative input needs a previous point', true);
    const L = +m[1], a = +m[2] * Math.PI / 180; return placePoint(P(last.x + L * Math.cos(a), last.y + L * Math.sin(a)));
  }
  if ((m = txt.match(new RegExp(`^@\\s*${NUM}\\s*[, ]\\s*${NUM}$`)))) {
    if (!last) return status('Relative input needs a previous point', true);
    return placePoint(P(last.x + +m[1], last.y + +m[2]));
  }
  if ((m = txt.match(new RegExp(`^${NUM}\\s*[, ]\\s*${NUM}$`)))) return placePoint(P(+m[1], +m[2]));
  if ((m = txt.match(new RegExp(`^${NUM}$`)))) {
    const v = +m[1], c = S.cursor;
    const dir = a => { const d = dist(a, c); return d > 1e-12 ? P((c.x - a.x) / d, (c.y - a.y) / d) : P(1, 0); };
    if (S.tool === 'circle' && S.pts.length === 1) { const a = S.pts[0]; return placePoint(P(a.x + Math.abs(v), a.y)); }
    if (S.tool === 'line' && S.pts.length) { const a = last, u = dir(a); return placePoint(P(a.x + v * u.x, a.y + v * u.y)); }
    if (S.tool === 'carc' && S.pts.length === 1) { const a = S.pts[0], u = dir(a); return placePoint(P(a.x + Math.abs(v) * u.x, a.y + Math.abs(v) * u.y)); }
    if (S.tool === 'carc' && S.pts.length === 2) {
      const ctr = S.pts[0], s = S.pts[1], r = dist(ctr, s), as = Math.atan2(s.y - ctr.y, s.x - ctr.x), sw = v * Math.PI / 180;
      S.sweep = Math.max(-TAU + 1e-6, Math.min(TAU - 1e-6, sw)); S.lastAng = as + S.sweep;
      const a = pendingCenterArc(); if (!a) return; pushUndo(); addEnt(a); S.pts = []; geometryChanged(); updatePrompt(); return;
    }
    return status('A single number is used as radius, length or sweep angle; give a point as x, y here.', true);
  }
  status(`Could not parse "${txt}". Use x, y  ·  @dx, dy  ·  @L<deg  ·  number`, true);
}

// ------------------------------------------------------------------------------ pointer events
function hitEntity(p) { let best = null, bd = 8 / S.view.s; for (const e of S.ents) { const d = distToEntity(e, p); if (d < bd) { bd = d; best = e.id; } } return best; }
function lineEndsNear(p) {
  const t = 8 / S.view.s, out = [];
  let anchor = null;
  for (const e of S.ents) if (e.type === 'line') for (const k of ['p1', 'p2']) { const q = obj(e[k]); if (dist(q, p) < t && (!anchor || dist(q, p) < dist(anchor, p))) anchor = q; }
  if (!anchor) return null;
  for (const e of S.ents) if (e.type === 'line') for (const k of ['p1', 'p2']) if (dist(obj(e[k]), anchor) < tol() * 10) out.push([e, k]);
  return out;
}
function eventPoint(ev) { const r = svg.getBoundingClientRect(); return [ev.clientX - r.left, ev.clientY - r.top]; }
svg.addEventListener('pointerdown', ev => {
  svg.focus(); const [sx, sy] = eventPoint(ev); const raw = toWorld(sx, sy);
  if (ev.button === 1 || (ev.button === 0 && S.space)) { S.pan = { sx, sy, cx: S.view.cx, cy: S.view.cy }; svg.setPointerCapture(ev.pointerId); svg.classList.add('pan'); return; }
  if (ev.button !== 0) return;
  if (S.mode === 'sketch') {
    if (S.tool === 'select') {
      const ends = lineEndsNear(raw);
      if (ends && ends.length) { pushUndo(); S.drag = { ends, ids: new Set(ends.map(x => x[0].id)), moved: false }; svg.setPointerCapture(ev.pointerId); return; }
      const id = hitEntity(raw);
      if (!ev.shiftKey) S.sel.clear();
      if (id !== null) S.sel.has(id) && ev.shiftKey ? S.sel.delete(id) : S.sel.add(id);
      renderEnts(); renderProps(); return;
    }
    placePoint(S.snap ? S.snap.p : raw);
  } else if (S.mode === 'bc') {
    const id = hitEntity(raw);
    if (!ev.shiftKey) S.sel.clear();
    if (id !== null) S.sel.has(id) && ev.shiftKey ? S.sel.delete(id) : S.sel.add(id);
    renderEnts(); renderBCEditor();
  }
});
svg.addEventListener('pointermove', ev => {
  const [sx, sy] = eventPoint(ev); const raw = toWorld(sx, sy);
  if (S.pan) { S.view.cx = S.pan.cx - (sx - S.pan.sx) / S.view.s; S.view.cy = S.pan.cy + (sy - S.pan.sy) / S.view.s; scheduleRender(); return; }
  if (S.mode === 'sketch' && (S.tool !== 'select' || S.drag)) S.snap = computeSnap(raw); else S.snap = { p: raw, kind: null };
  S.cursor = S.snap.p;
  $('#coords').textContent = `x ${fmt(S.cursor.x)}, y ${fmt(S.cursor.y)}`;
  if (S.drag) { for (const [e, k] of S.drag.ends) e[k] = arr(S.cursor); S.drag.moved = true; renderEnts(); renderPreview(); renderProps(); return; }
  if (S.tool === 'carc' && S.pts.length === 2) updateSweep(S.cursor);
  if ((S.mode === 'sketch' && S.tool === 'select') || S.mode === 'bc') { const h = hitEntity(raw); if (h !== S.hover) { S.hover = h; renderEnts(); } }
  if (S.mode === 'solve') probe(raw);
  renderPreview();
});
svg.addEventListener('pointerup', ev => {
  if (S.pan) { S.pan = null; svg.classList.remove('pan'); return; }
  if (S.drag) { const moved = S.drag.moved; S.drag = null; if (moved) geometryChanged(); else S.undo.pop(); renderPreview(); }
});
svg.addEventListener('dblclick', () => { if (S.tool === 'line') endChain(); });
svg.addEventListener('contextmenu', ev => { ev.preventDefault(); if (S.pts.length) endChain(); else if (S.tool !== 'select') setTool('select'); });
svg.addEventListener('wheel', ev => {
  ev.preventDefault(); const [sx, sy] = eventPoint(ev); const before = toWorld(sx, sy);
  S.view.s *= Math.exp(-ev.deltaY * 0.0015); S.view.s = Math.min(Math.max(S.view.s, 1e-3), 1e8);
  const after = toWorld(sx, sy); S.view.cx += before.x - after.x; S.view.cy += before.y - after.y; scheduleRender();
}, { passive: false });
let rq = null; function scheduleRender() { if (!rq) rq = requestAnimationFrame(() => { rq = null; renderAll(); }); }

document.addEventListener('keydown', ev => {
  S.alt = ev.altKey;
  const inInput = ['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement.tagName);
  if (ev.key === 'Escape') { if (S.pts.length) endChain(); else if (S.tool !== 'select') setTool('select'); else { S.sel.clear(); renderEnts(); renderProps(); renderBCEditor(); } document.activeElement.blur(); svg.focus(); return; }
  if (inInput) return;
  if (ev.key === ' ') { S.space = true; svg.classList.add('pan'); ev.preventDefault(); return; }
  if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'z') { ev.preventDefault(); ev.shiftKey ? redo() : undo(); return; }
  if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'y') { ev.preventDefault(); redo(); return; }
  if (ev.ctrlKey || ev.metaKey) return;
  if (S.mode === 'sketch' && S.tool !== 'select' && /^[-0-9.@+]$/.test(ev.key)) { $('#cmd-input').focus(); return; }
  if (ev.key === 'Delete' || ev.key === 'Backspace') { deleteSelection(); return; }
  const k = ev.key.toLowerCase();
  const tools = { s: 'select', l: 'line', r: 'rect', c: 'circle', a: 'carc', t: 'arc3' };
  if (tools[k]) return setTool(tools[k]);
  if (k === 'f') return fit();
  if (['1', '2', '3', '4'].includes(k)) return setMode(['sketch', 'bc', 'mesh', 'solve'][+k - 1]);
});
document.addEventListener('keyup', ev => { S.alt = ev.altKey; if (ev.key === ' ') { S.space = false; svg.classList.remove('pan'); } });
$('#cmd-input').addEventListener('keydown', ev => {
  if (ev.key === 'Enter') { runCommand(ev.target.value); ev.target.value = ''; ev.target.blur(); svg.focus(); }  // back to shortcuts; digits re-focus
});

function deleteSelection() {
  if (!S.sel.size || S.mode !== 'sketch') return;
  pushUndo(); S.ents = S.ents.filter(e => !S.sel.has(e.id)); S.sel.clear(); geometryChanged();
}

// ----------------------------------------------------------------------------- property panel
function numInput(label, value, onchange, step = 'any') {
  const l = document.createElement('label'); l.className = 'row'; l.textContent = label;
  const i = document.createElement('input'); i.type = 'number'; i.step = step; i.value = +(+value).toPrecision(10);
  i.addEventListener('change', () => { const v = parseFloat(i.value); if (isFinite(v)) onchange(v); }); l.appendChild(i); return l;
}
function renderProps() {
  const box = $('#props'); box.innerHTML = '';
  if (S.mode !== 'sketch' || !S.sel.size) return;
  const card = document.createElement('div'); card.className = 'card'; box.appendChild(card);
  if (S.sel.size > 1) { card.innerHTML = `<h3>${S.sel.size} entities selected</h3><p class="hint">Press Del to delete.</p>`; return; }
  const e = S.ents.find(x => x.id === [...S.sel][0]); if (!e) return;
  const h = document.createElement('h3'); h.textContent = `#${e.id} ${e.type}`; card.appendChild(h);
  const edit = fn => v => { pushUndo(); fn(v); geometryChanged(); };
  if (e.type === 'line') {
    const moveEnd = (k, idx) => v => {          // keep coincident line end points attached
      const old = obj(e[k]); for (const o of S.ents) if (o.type === 'line') for (const kk of ['p1', 'p2']) if (o !== e && dist(obj(o[kk]), old) < tol() * 10) o[kk][idx] = v;
      e[k][idx] = v;
    };
    card.append(numInput('x₁', e.p1[0], edit(moveEnd('p1', 0))), numInput('y₁', e.p1[1], edit(moveEnd('p1', 1))),
      numInput('x₂', e.p2[0], edit(moveEnd('p2', 0))), numInput('y₂', e.p2[1], edit(moveEnd('p2', 1))));
    const L = Math.hypot(e.p2[0] - e.p1[0], e.p2[1] - e.p1[1]), ang = Math.atan2(e.p2[1] - e.p1[1], e.p2[0] - e.p1[0]);
    card.append(numInput('Length', L, edit(v => { if (v > 0) { const nx = e.p1[0] + v * Math.cos(ang), ny = e.p1[1] + v * Math.sin(ang); moveEnd('p2', 0)(nx); moveEnd('p2', 1)(ny); } })),
      numInput('Angle (deg)', ang * 180 / Math.PI, edit(v => { const a = v * Math.PI / 180; moveEnd('p2', 0)(e.p1[0] + L * Math.cos(a)); moveEnd('p2', 1)(e.p1[1] + L * Math.sin(a)); })));
  } else {
    card.append(numInput('Centre x', e.c[0], edit(v => e.c[0] = v)), numInput('Centre y', e.c[1], edit(v => e.c[1] = v)), numInput('Radius', e.r, edit(v => { if (v > 0) e.r = v; })));
    if (e.type === 'arc') card.append(numInput('Start angle (deg)', e.a0 * 180 / Math.PI, edit(v => e.a0 = v * Math.PI / 180)), numInput('End angle (deg)', e.a1 * 180 / Math.PI, edit(v => e.a1 = v * Math.PI / 180)));
  }
  const hint = document.createElement('p'); hint.className = 'hint'; hint.textContent = 'Values are exact; editing a line end point also moves line end points attached to it.'; card.appendChild(hint);
}

// ------------------------------------------------------------------------------------ BC editor
function renderBCEditor() {
  const box = $('#bc-editor'); box.innerHTML = '';
  const legend = $('#bc-legend');
  legend.innerHTML = Object.entries(FLOW_TYPES).map(([k, v]) => `<span class="badge" style="background:${FLOW_COLORS[k]}">${v}</span>`).join('') +
    Object.entries(HEAT_TYPES).filter(([k]) => k !== 'insulated').map(([k, v]) => `<span class="badge" style="background:${HEAT_COLORS[k]}">${v}</span>`).join('');
  const sel = S.ents.filter(e => S.sel.has(e.id));
  if (!sel.length) { box.innerHTML = '<div class="card"><p class="hint">No edge selected.</p></div>'; return; }
  const e0 = sel[0], f = { type: 'wall', speed: 1, profile: 'uniform', reverse: false, ...(e0.flow || {}) }, h = { type: 'insulated', T: 0, q: 0, h: 1, Tinf: 0, ...(e0.heat || {}) };
  const card = document.createElement('div'); card.className = 'card'; box.appendChild(card);
  card.innerHTML = `<h3>${sel.length === 1 ? `Edge #${e0.id} (${e0.type})` : `${sel.length} edges: ` + sel.map(e => '#' + e.id).join(', ')}</h3>`;
  const apply = fn => { for (const e of sel) fn(e); bcChanged(); renderBCEditor(); };
  const select = (label, opts, value, onchange) => {
    const l = document.createElement('label'); l.className = 'row'; l.textContent = label;
    const s = document.createElement('select'); for (const [k, v] of Object.entries(opts)) { const o = document.createElement('option'); o.value = k; o.textContent = v; s.appendChild(o); }
    s.value = value; s.addEventListener('change', () => onchange(s.value)); l.appendChild(s); return l;
  };
  const setF = (k, v) => apply(e => { e.flow = { ...(e.flow || { type: 'wall' }), [k]: v }; });
  const setH = (k, v) => apply(e => { e.heat = { ...(e.heat || { type: 'insulated' }), [k]: v }; });
  const h3 = t => { const x = document.createElement('h3'); x.textContent = t; x.style.marginTop = '10px'; return x; };
  card.append(h3('Flow'), select('Type', FLOW_TYPES, f.type, v => setF('type', v)));
  if (f.type === 'moving') {
    card.append(numInput('Wall speed', f.speed, v => setF('speed', v)));
    const l = document.createElement('label'); l.className = 'row'; l.textContent = 'Reverse direction'; const c = document.createElement('input'); c.type = 'checkbox'; c.checked = !!f.reverse; c.onchange = () => setF('reverse', c.checked); l.appendChild(c); card.append(l);
  }
  if (f.type === 'inlet') card.append(numInput(f.profile === 'parabolic' ? 'Peak velocity' : 'Velocity', f.speed, v => setF('speed', v)), select('Profile', { uniform: 'Uniform (plug)', parabolic: 'Parabolic' }, f.profile, v => setF('profile', v)));
  const fh = { wall: 'u = 0 (no slip).', moving: 'u = U·t along the edge; the arrow shows the direction.', inlet: 'u = −U f(s) n into the domain.', outlet: 'Traction-free: ν∂u/∂n − p n = 0 (sets the pressure level).', slip: 'u·n = 0, zero shear (symmetry plane or frictionless wall).' }[f.type];
  const p1 = document.createElement('p'); p1.className = 'hint'; p1.textContent = fh; card.append(p1);
  card.append(h3('Heat'), select('Type', HEAT_TYPES, h.type, v => setH('type', v)));
  if (h.type === 'temperature') card.append(numInput('T wall', h.T, v => setH('T', v)));
  if (h.type === 'flux') card.append(numInput('q (into domain)', h.q, v => setH('q', v)));
  if (h.type === 'convection') card.append(numInput('h coefficient', h.h, v => setH('h', v)), numInput('T∞ ambient', h.Tinf, v => setH('Tinf', v)));
  const hh = { insulated: 'α∂T/∂n = 0 (no conduction; heat still leaves with the flow).', temperature: 'T = T_w; the heat flow through it is reported.', flux: 'α∂T/∂n = q (positive heats the domain).', convection: 'α∂T/∂n = h (T∞ − T).' }[h.type];
  const p2 = document.createElement('p'); p2.className = 'hint'; p2.textContent = hh; card.append(p2);
  card.append(h3('Mesh control'));
  const lm = numInput('Local element size', e0.h || '', v => apply(e => { if (v > 0) e.h = v; else delete e.h; }));
  lm.querySelector('input').placeholder = 'global'; if (!e0.h) lm.querySelector('input').value = ''; card.append(lm);
}

// ------------------------------------------------------------------------------------- modes
function setMode(m) {
  S.mode = m; endChain();
  $$('#modes button').forEach(b => b.classList.toggle('active', b.dataset.mode === m));
  $$('.pane').forEach(p => p.hidden = p.dataset.pane !== m);
  $('#toolbar').classList.toggle('disabled', m !== 'sketch');
  if (m !== 'sketch' && S.tool !== 'select') { S.tool = 'select'; $$('#sketch-tools [data-tool]').forEach(b => b.classList.toggle('active', b.dataset.tool === 'select')); }
  if (m === 'bc') S.sel = new Set([...S.sel].filter(id => S.ents.some(e => e.id === id)));
  if (m === 'solve') { $('#an-h').value = $('#mesh-h').value; derived(); }
  if (m === 'mesh') $('#mesh-h').value = $('#an-h').value || $('#mesh-h').value;
  $('#colorbar').hidden = !(m === 'solve' && S.result);
  svg.style.cursor = m === 'sketch' && S.tool !== 'select' ? 'crosshair' : 'default';
  updatePrompt(); renderAll(); renderProps(); renderBCEditor();
}
$$('#modes button').forEach(b => b.addEventListener('click', () => setMode(b.dataset.mode)));
$$('#sketch-tools [data-tool]').forEach(b => b.addEventListener('click', () => setTool(b.dataset.tool)));
$('#sketch-tools [data-action=delete]').addEventListener('click', deleteSelection);
$('#sketch-tools [data-action=fit]').addEventListener('click', () => fit());

// ------------------------------------------------------------------------------------- server
const sketchJSON = () => ({ entities: S.ents });
async function api(path, body) {
  const r = await fetch(path, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {});
  let data = null; try { data = await r.json(); } catch (e) { data = { message: r.statusText }; }
  if (!r.ok) { const err = new Error(data.message || data.error || r.statusText); err.data = data; throw err; }
  return data;
}
function showSketchError(err) {
  const d = err.data || {}; S.errEnts = new Set(d.entities || []); S.errPts = d.points || [];
  status(err.message, true); renderEnts();
}
async function generateMesh() {
  const h = parseFloat($('#mesh-h').value);
  $('#mesh-info').innerHTML = '<p class="hint">Meshing…</p>';
  try {
    S.errEnts.clear(); S.errPts = [];
    const m = await api('/api/mesh', { sketch: sketchJSON(), h }); S.mesh = m; $('#an-h').value = h;
    $('#mesh-info').innerHTML = `<div class="card"><h3>Mesh</h3><div class="kv"><span>Nodes</span><span>${m.nn}</span><span>Triangles</span><span>${m.ne}</span>
      <span>middle_cell</span><span>${m.cells.middle_cells}</span><span>wall_cell</span><span>${m.cells.wall_cells}</span><span>corner_cell</span><span>${m.cells.corner_cells}</span>
      <span>Min / mean quality</span><span>${m.quality.min.toFixed(2)} / ${m.quality.mean.toFixed(2)}</span></div><p class="hint">Quality = 4√3·A / Σℓ² (1 = equilateral).</p></div>`;
    status(`Mesh: ${m.nn} nodes, ${m.ne} triangles`); renderAll();
  } catch (err) { $('#mesh-info').innerHTML = `<p class="hint err">${err.message}</p>`; showSketchError(err); }
}
$('#btn-mesh').addEventListener('click', generateMesh);

function physicsJSON() {
  return { nu: +$('#ph-nu').value, alpha: +$('#ph-alpha').value, beta: +$('#ph-beta').value, gravity: $('#ph-grav').value.split(',').map(Number),
    Q: +$('#ph-Q').value, T0: +$('#ph-T0').value, solve_flow: $('#ph-flow').checked };
}
function analysisJSON() { return S.anType === 'steady' ? { type: 'steady' } : { type: 'transient', dt: +$('#an-dt').value, t_end: +$('#an-tend').value, save_every: +$('#an-every').value }; }
function derived() {
  const nu = +$('#ph-nu').value, al = +$('#ph-alpha').value;
  $('#ph-derived').textContent = nu > 0 && al > 0 ? `Pr = ν/α = ${fmt(nu / al)}` : '';
}
['#ph-nu', '#ph-alpha'].forEach(s => $(s).addEventListener('input', derived));
$$('#an-type button').forEach(b => b.addEventListener('click', () => { S.anType = b.dataset.v; $$('#an-type button').forEach(x => x.classList.toggle('active', x === b)); $('#an-transient').hidden = S.anType !== 'transient'; autosave(); }));

async function runSolve() {
  if (openEndpoints().length) { setMode('sketch'); return status('The sketch has open end points (red). Close all contours first.', true); }
  $('#btn-run').disabled = true; $('#btn-cancel').disabled = false; $('#run-log').textContent = ''; $('#run-progress').hidden = false; $('#run-progress').value = 0;
  S.errEnts.clear(); S.errPts = [];
  try {
    const { job } = await api('/api/solve', { sketch: sketchJSON(), h: +$('#an-h').value, physics: physicsJSON(), analysis: analysisJSON() });
    S.job = job; status('Solving…');
    while (true) {
      await new Promise(r => setTimeout(r, 350));
      const js = await api('/api/job?job=' + job);
      $('#run-log').textContent = js.log.join('\n'); $('#run-log').scrollTop = 1e9; $('#run-progress').value = js.progress;
      if (js.status === 'done') { await loadResult(js); break; }
      if (js.status === 'error') { const e = new Error(js.error.message); e.data = js.error; throw e; }
    }
  } catch (err) { showSketchError(err); $('#run-log').textContent += '\n' + err.message; }
  finally { $('#btn-run').disabled = false; $('#btn-cancel').disabled = true; $('#run-progress').hidden = true; }
}
$('#btn-run').addEventListener('click', runSolve);
$('#btn-cancel').addEventListener('click', () => S.job && api('/api/cancel', { job: S.job }));

async function loadResult(js) {
  S.result = js; S.frames = {}; S.frameIdx = js.nframes - 1;
  // cache mesh data as typed arrays for rasterising
  const m = js.mesh; m.N = new Float64Array(m.nodes); m.T = new Int32Array(m.tris);
  $('#results').hidden = false; $('#colorbar').hidden = false;
  const anim = js.nframes > 1; $('#r-anim').hidden = !anim;
  $('#r-frame').max = js.nframes - 1; $('#r-frame').value = S.frameIdx;
  $('#r-field').value = physicsJSON().solve_flow ? 'speed' : 'T';
  $('#r-vtk').href = `/api/vtk?job=${js.id}&k=-1`;
  renderReport(js.report);
  await showFrame(S.frameIdx);
  status(`Solved: ${m.nn} nodes, ${m.ne} triangles in ${js.report.wall_time.toFixed(1)} s`);
}
async function getFrame(k, stream) {
  const key = k + (stream ? 's' : '');
  if (!S.frames[key]) S.frames[key] = await api(`/api/frame?job=${S.result.id}&k=${k}&stream=${stream ? 1 : 0}`);
  return S.frames[key];
}
async function showFrame(k) {
  if (!S.result) return;
  S.frameIdx = k;
  const fr = await getFrame(k, $('#r-stream').checked && !S.playing);
  S.frame = fr; $('#r-time').textContent = fr.t === null ? '' : `t = ${fmt(fr.t)}`;
  $('#r-vtk').href = `/api/vtk?job=${S.result.id}&k=${k}`;
  renderAll();
}
['#r-field', '#r-cmap', '#r-min', '#r-max'].forEach(s => $(s).addEventListener('change', () => { renderField(); renderFlow(); }));
['#r-arrows', '#r-contours'].forEach(s => $(s).addEventListener('change', () => renderFlow()));
$('#r-mesh').addEventListener('change', () => renderMesh());
$('#r-stream').addEventListener('change', () => showFrame(S.frameIdx));
$('#r-frame').addEventListener('input', ev => showFrame(+ev.target.value));
$('#r-play').addEventListener('click', () => {
  if (S.playing) { clearInterval(S.playing); S.playing = null; $('#r-play').textContent = '▶'; return showFrame(S.frameIdx); }
  $('#r-play').textContent = '❚❚';
  let busy = false;
  S.playing = setInterval(async () => { if (busy) return; busy = true; const k = (S.frameIdx + 1) % S.result.nframes; $('#r-frame').value = k; await showFrame(k); busy = false; }, 120);
});

// ------------------------------------------------------------------------------------ colormaps
const CMAPS = {
  viridis: ['#440154', '#482878', '#3e4989', '#31688e', '#26828e', '#1f9e89', '#35b779', '#6ece58', '#b5de2b', '#fde725'],
  inferno: ['#000004', '#1b0c41', '#4a0c6b', '#781c6d', '#a52c60', '#cf4446', '#ed6925', '#fb9b06', '#f7d13d', '#fcffa4'],
  coolwarm: ['#3b4cc0', '#5977e3', '#7b9ff9', '#9ebeff', '#c0d4f5', '#dddcdc', '#f2cbb7', '#f7ac8e', '#ee8468', '#d65244', '#b40426'],
  turbo: ['#30123b', '#4662d7', '#36aaf9', '#1ae4b6', '#72fe5e', '#c8ef34', '#faba39', '#f66b19', '#ca2a04', '#7a0403'],
  gray: ['#111111', '#eeeeee'],
};
function lut(name) {
  const stops = CMAPS[name].map(h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16))), out = new Uint8Array(256 * 3);
  for (let i = 0; i < 256; i++) { const t = i / 255 * (stops.length - 1), k = Math.min(Math.floor(t), stops.length - 2), f = t - k; for (let c = 0; c < 3; c++) out[i * 3 + c] = stops[k][c] * (1 - f) + stops[k + 1][c] * f; }
  return out;
}
function fieldRange() {
  const name = $('#r-field').value, r = S.frame.ranges[name];
  let lo = parseFloat($('#r-min').value), hi = parseFloat($('#r-max').value);
  if (!isFinite(lo)) lo = r[0]; if (!isFinite(hi)) hi = r[1];
  if (name === 'vorticity' && !isFinite(parseFloat($('#r-min').value)) && !isFinite(parseFloat($('#r-max').value))) { const v = S.frame.fields.vorticity.map(Math.abs).sort((a, b) => a - b); const q = v[Math.floor(v.length * 0.98)] || 1; lo = -q; hi = q; }
  if (hi - lo < 1e-14) { hi = lo + 1e-14; }
  return [lo, hi];
}
function renderField() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2), W = Math.round(S.W * dpr), H = Math.round(S.H * dpr);
  if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
  ctx.clearRect(0, 0, W, H);
  if (!(S.mode === 'solve' && S.result && S.frame)) return;
  const name = $('#r-field').value, f = S.frame.fields[name], [lo, hi] = fieldRange(), L = lut($('#r-cmap').value);
  const m = S.result.mesh, N = m.N, T = m.T, img = ctx.createImageData(W, H), d = img.data, sc = S.view.s * dpr;
  const ox = W / 2 - S.view.cx * sc, oy = H / 2 + S.view.cy * sc, inv = 255 / (hi - lo);
  for (let k = 0; k < T.length; k += 3) {
    const a = T[k], b = T[k + 1], c = T[k + 2];
    const x0 = ox + N[2 * a] * sc, y0 = oy - N[2 * a + 1] * sc, x1 = ox + N[2 * b] * sc, y1 = oy - N[2 * b + 1] * sc, x2 = ox + N[2 * c] * sc, y2 = oy - N[2 * c + 1] * sc;
    const minx = Math.max(0, Math.floor(Math.min(x0, x1, x2))), maxx = Math.min(W - 1, Math.ceil(Math.max(x0, x1, x2)));
    const miny = Math.max(0, Math.floor(Math.min(y0, y1, y2))), maxy = Math.min(H - 1, Math.ceil(Math.max(y0, y1, y2)));
    if (minx > maxx || miny > maxy) continue;
    const det = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2); if (Math.abs(det) < 1e-12) continue;
    const fa = f[a], fb = f[b], fc = f[c], e = -1e-4;
    for (let py = miny; py <= maxy; py++) {
      const yy = py + 0.5;
      for (let px = minx; px <= maxx; px++) {
        const xx = px + 0.5;
        const l0 = ((y1 - y2) * (xx - x2) + (x2 - x1) * (yy - y2)) / det, l1 = ((y2 - y0) * (xx - x2) + (x0 - x2) * (yy - y2)) / det, l2 = 1 - l0 - l1;
        if (l0 < e || l1 < e || l2 < e) continue;
        let i = Math.round(((l0 * fa + l1 * fb + l2 * fc) - lo) * inv); i = i < 0 ? 0 : i > 255 ? 255 : i;
        const o = (py * W + px) * 4; d[o] = L[i * 3]; d[o + 1] = L[i * 3 + 1]; d[o + 2] = L[i * 3 + 2]; d[o + 3] = 255;
      }
    }
  }
  ctx.putImageData(img, 0, 0);
  $('#colorbar .bar').style.background = `linear-gradient(to top, ${CMAPS[$('#r-cmap').value].join(',')})`;
  $('#cb-min').textContent = fmt(lo); $('#cb-max').textContent = fmt(hi); $('#cb-name').textContent = $('#r-field').selectedOptions[0].textContent;
}
function renderFlow() {
  const g = layers.flow; clear(g);
  if (!(S.mode === 'solve' && S.result && S.frame)) return;
  const fr = S.frame, light = ['viridis', 'inferno', 'turbo'].includes($('#r-cmap').value);
  if ($('#r-stream').checked && fr.streamlines) {
    let d = ''; for (const L of fr.streamlines) { d += `M${X(L[0]).toFixed(1)},${Y(L[1]).toFixed(1)}`; for (let i = 2; i < L.length; i += 2) d += `L${X(L[i]).toFixed(1)},${Y(L[i + 1]).toFixed(1)}`; }
    el('path', { d, class: 'stream' + (light ? '' : ' dark') }, g);
  }
  if ($('#r-arrows').checked && fr.arrows) {
    const a = fr.arrows; let vmax = 1e-30; for (let i = 0; i < a.u.length; i++) vmax = Math.max(vmax, Math.hypot(a.u[i], a.v[i]));
    const span = Math.max(...a.x) - Math.min(...a.x) || 1, Lmax = span / 28 * 0.9 * S.view.s;
    for (let i = 0; i < a.x.length; i++) {
      const sp = Math.hypot(a.u[i], a.v[i]); if (sp < vmax * 0.02) continue;
      const len = Lmax * sp / vmax, x1 = X(a.x[i]), y1 = Y(a.y[i]), ang = Math.atan2(-a.v[i], a.u[i]), x2 = x1 + len * Math.cos(ang), y2 = y1 + len * Math.sin(ang), hl = Math.min(6, len * 0.4);
      el('path', { d: `M${x1},${y1}L${x2},${y2}M${x2},${y2}L${x2 - hl * Math.cos(ang - 0.5)},${y2 - hl * Math.sin(ang - 0.5)}M${x2},${y2}L${x2 - hl * Math.cos(ang + 0.5)},${y2 - hl * Math.sin(ang + 0.5)}`, class: 'arrow', fill: 'none' }, g);
    }
  }
  if ($('#r-contours').checked) {      // marching triangles
    const name = $('#r-field').value, f = fr.fields[name], [lo, hi] = fieldRange(), m = S.result.mesh, N = m.N, T = m.T;
    let d = '';
    for (let l = 1; l < 12; l++) {
      const v = lo + (hi - lo) * l / 12;
      for (let k = 0; k < T.length; k += 3) {
        const id = [T[k], T[k + 1], T[k + 2]], pts = [];
        for (let i = 0; i < 3; i++) { const a = id[i], b = id[(i + 1) % 3], fa = f[a], fb = f[b]; if ((fa - v) * (fb - v) < 0) { const t = (v - fa) / (fb - fa); pts.push([N[2 * a] + t * (N[2 * b] - N[2 * a]), N[2 * a + 1] + t * (N[2 * b + 1] - N[2 * a + 1])]); } }
        if (pts.length === 2) d += `M${X(pts[0][0]).toFixed(1)},${Y(pts[0][1]).toFixed(1)}L${X(pts[1][0]).toFixed(1)},${Y(pts[1][1]).toFixed(1)}`;
      }
    }
    el('path', { d, class: 'iso' }, g);
  }
}
function probe(p) {
  if (!(S.result && S.frame)) return;
  const m = S.result.mesh, N = m.N, T = m.T, name = $('#r-field').value, f = S.frame.fields[name];
  for (let k = 0; k < T.length; k += 3) {
    const a = T[k], b = T[k + 1], c = T[k + 2], x0 = N[2 * a], y0 = N[2 * a + 1], x1 = N[2 * b], y1 = N[2 * b + 1], x2 = N[2 * c], y2 = N[2 * c + 1];
    const det = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2);
    const l0 = ((y1 - y2) * (p.x - x2) + (x2 - x1) * (p.y - y2)) / det, l1 = ((y2 - y0) * (p.x - x2) + (x0 - x2) * (p.y - y2)) / det, l2 = 1 - l0 - l1;
    if (l0 >= -1e-9 && l1 >= -1e-9 && l2 >= -1e-9) {
      const val = q => l0 * q[a] + l1 * q[b] + l2 * q[c], F = S.frame.fields;
      $('#probe').textContent = `${name} = ${fmt(val(f))}   (u, v) = (${fmt(val(F.u))}, ${fmt(val(F.v))})   T = ${fmt(val(F.T))}   p = ${fmt(val(F.p))}`; return;
    }
  }
  $('#probe').textContent = '';
}

// --------------------------------------------------------------------------------------- report
function renderReport(r) {
  const flowOn = physicsJSON().solve_flow;
  const rel = (a, s) => s > 0 ? (Math.abs(a) / s * 100) : 0;
  let html = `<div class="card"><h3>Summary</h3><div class="kv">
    <span>Mesh</span><span>${r.nodes} nodes · ${r.elements} triangles</span>
    ${flowOn ? `<span>Max speed</span><span>${fmt(r.max_speed)}</span><span>Re (|u|max·L/ν)</span><span>${fmt(r.Re)}</span><span>Pe (|u|max·L/α)</span><span>${fmt(r.Pe)}</span>` : ''}
    ${r.Ra ? `<span>Ra (gβΔT L³/να)</span><span>${fmt(r.Ra)}</span>` : ''}
    <span>T range</span><span>${fmt(r.T_min)} … ${fmt(r.T_max)}</span><span>L ref</span><span>${fmt(r.L_ref)}</span>
    <span>Wall time</span><span>${r.wall_time.toFixed(2)} s</span></div></div>`;
  html += `<div class="card"><h3>Conservation checks${r.steady ? '' : ' (last step, includes storage)'}</h3><div class="kv">
    ${flowOn ? `<span>Mass: Σ outflow</span><span>${fmt(r.mass_imbalance)} (${rel(r.mass_imbalance, r.mass_scale).toExponential(1)} % of throughput)</span>` : ''}
    <span>Energy: Σ heat in</span><span>${fmt(r.energy_imbalance)} (${rel(r.energy_imbalance, r.energy_scale).toExponential(1)} %)</span>
    ${r.heat_source ? `<span>Volumetric source</span><span>${fmt(r.heat_source)}</span>` : ''}</div>
    <p class="hint">Steady state: total heat in = 0 and Σ outflow = 0 are physical laws; the discrete energy balance is exact by construction.</p></div>`;
  html += `<div class="card"><h3>Per edge</h3><table class="rep"><tr><th>#</th><th>BC</th>${flowOn ? '<th>V̇ out</th>' : ''}<th>Heat in</th>${flowOn ? '<th>Fx</th><th>Fy</th>' : ''}</tr>`;
  for (const e of r.edges) {
    html += `<tr><td>${e.id}</td><td><span style="color:${FLOW_COLORS[e.flow]}">${e.flow}</span>/<span style="color:${HEAT_COLORS[e.heat]}">${e.heat}</span></td>${flowOn ? `<td>${fmt(e.volume_out)}</td>` : ''}<td>${fmt(e.heat_in_conduction + e.heat_in_advection)}</td>${flowOn ? `<td>${fmt(e.Fx)}</td><td>${fmt(e.Fy)}</td>` : ''}</tr>`;
  }
  html += `</table><p class="hint">V̇ out: volume flow leaving · Heat in: conduction + advection into the domain · F: force of the fluid on the edge (per unit density).</p></div>`;
  for (const w of r.warnings || []) html += `<p class="hint err">${w}</p>`;
  $('#report').innerHTML = html;
}
$('#r-csv').addEventListener('click', () => {
  if (!S.result) return;
  const r = S.result.report, rows = [['id', 'type', 'length', 'flow', 'heat', 'volume_out', 'heat_in_conduction', 'heat_in_advection', 'Fx', 'Fy', 'mean_T']];
  for (const e of r.edges) rows.push(rows[0].map(k => e[k]));
  download('fem2d_report.csv', rows.map(r => r.join(',')).join('\n'), 'text/csv');
});

// -------------------------------------------------------------------------------- file handling
function download(name, text, type = 'application/json') { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); }
function studyJSON() { return { version: 1, entities: S.ents, nextId: S.nextId, physics: physicsJSON(), analysis: analysisJSON(), h: +$('#an-h').value, grid: +$('#grid-size').value }; }
function loadStudy(o, doFit = true) {
  S.ents = o.entities || (o.sketch && o.sketch.entities) || []; S.nextId = o.nextId ?? (S.ents.reduce((m, e) => Math.max(m, e.id), -1) + 1);
  const ph = o.physics || {};
  if (ph.nu !== undefined) $('#ph-nu').value = ph.nu; if (ph.alpha !== undefined) $('#ph-alpha').value = ph.alpha;
  $('#ph-beta').value = ph.beta ?? 0; $('#ph-Q').value = ph.Q ?? 0; $('#ph-T0').value = ph.T0 ?? 0; $('#ph-flow').checked = ph.solve_flow ?? true;
  $('#ph-grav').value = (ph.gravity || [0, -1]).join(',');
  const an = o.analysis || { type: 'steady' }; S.anType = an.type;
  $$('#an-type button').forEach(x => x.classList.toggle('active', x.dataset.v === an.type)); $('#an-transient').hidden = an.type !== 'transient';
  if (an.dt) $('#an-dt').value = an.dt; if (an.t_end) $('#an-tend').value = an.t_end; if (an.save_every) $('#an-every').value = an.save_every;
  if (o.h) { $('#an-h').value = o.h; $('#mesh-h').value = o.h; }
  if (o.grid) $('#grid-size').value = o.grid;
  S.sel.clear(); S.undo = []; S.redo = []; derived(); geometryChanged(); if (doFit) fit();
}
$('#btn-save').addEventListener('click', () => download('fem2d_study.json', JSON.stringify(studyJSON(), null, 1)));
$('#btn-open').addEventListener('click', () => $('#file-open').click());
$('#file-open').addEventListener('change', async ev => { const f = ev.target.files[0]; if (!f) return; try { loadStudy(JSON.parse(await f.text())); status(`Opened ${f.name}`); } catch (e) { status('Could not read file: ' + e.message, true); } ev.target.value = ''; });
$('#btn-new').addEventListener('click', () => { pushUndo(); S.ents = []; S.nextId = 0; S.sel.clear(); geometryChanged(); });
$('#btn-undo').addEventListener('click', undo); $('#btn-redo').addEventListener('click', redo);
$('#grid-size').addEventListener('change', () => { renderGrid(); autosave(); });
function autosave() { try { localStorage.setItem('fem2d-study', JSON.stringify(studyJSON())); } catch (e) { /* storage unavailable */ } }
['#ph-nu', '#ph-alpha', '#ph-beta', '#ph-Q', '#ph-T0', '#ph-flow', '#ph-grav', '#an-dt', '#an-tend', '#an-every', '#an-h'].forEach(s => $(s).addEventListener('change', autosave));

let PRESETS = {};
$('#preset').addEventListener('change', ev => {
  const p = PRESETS[ev.target.value]; ev.target.value = ''; ev.target.blur(); if (!p) return;
  pushUndo(); loadStudy({ entities: p.sketch.entities, physics: p.physics, analysis: p.analysis, h: p.h });
  status(`${p.name}: ${p.description}`); setMode('bc');
});

function status(msg, err = false) { const s = $('#status'); s.textContent = msg; s.style.color = err ? '#ff9a9a' : ''; }

// ------------------------------------------------------------------------------------------ init
function resize() { const r = svg.getBoundingClientRect(); S.W = r.width; S.H = r.height; renderAll(); }
window.addEventListener('resize', resize);
(async function init() {
  resize();
  try { PRESETS = await api('/api/presets'); for (const [k, p] of Object.entries(PRESETS)) { const o = document.createElement('option'); o.value = k; o.textContent = p.name; $('#preset').appendChild(o); } }
  catch (e) { status('Server not reachable: ' + e.message, true); }
  let saved = null; try { saved = JSON.parse(localStorage.getItem('fem2d-study') || 'null'); } catch (e) { saved = null; }
  if (saved && saved.entities && saved.entities.length) { loadStudy(saved); status('Restored your last sketch.'); }
  else fit();
  setTool('select'); renderBCEditor(); derived();
})();
// handle for automated tests / console debugging
window.fem2d = { S, X, Y, toWorld, openEndpoints, svg, fit };
