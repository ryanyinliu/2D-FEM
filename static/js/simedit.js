/* Copyright (c) 2026 Ryan Liu. All rights reserved. Multiphysics Studio Student - proprietary; see LICENSE.md.
   Copying, redistributing or reselling this file or the app is prohibited without written permission. */
/* simedit.js - the teacher's simulation editor (Teachers > lesson builder > a step's animation > Simulation result).
   Pick a ready-made study (or bring one over from the Simulation screen), set its values, solve it on a coarse lesson
   mesh, review the coloured result, pin labels taken from it (a point, the maximum, the minimum, a named probe), drag
   them where they read best, set the answer one label must show (the field is scaled to match), choose what students
   may change, and drop it into the lesson step, problem statement or solution. Also: the study's setup (material, load,
   mesh...), the picture's style (colours, range, contour lines, mesh, motion, zoom, text size), display units,
   annotations (text, arrows, dimensions, boxes), several student sliders with their ranges, and "my studies" presets.
   FS.simEditor(env, spec, done): env = { page(title, back, extra) -> body, note(msg), toSim(cb) (optional) };
   spec = an existing { type: "sim", ... } or null; done(spec) with the finished spec, or done(null) to cancel. */
var FS = (typeof FS !== "undefined") ? FS : {};
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const CATN = { flow: "Flow & heat", heat: "Heat", struct: "Structures", mag: "Magnets", gas: "Supersonic" };
  const r3 = (v) => +(+v).toPrecision(3);

  // default labels for a fresh study: the hand-calculation point (with the answer set to the hand value) and the maximum
  FS.simDefaultSpec = function (snap) {
    const hd = snap.hand, fk = hd && snap.f[hd.field] ? hd.field : snap.main, labels = [];
    if (hd && snap.probes[hd.probe]) labels.push({ probe: hd.probe });
    labels.push({ ext: "max" });
    return { type: "sim", snap, field: fk, title: snap.title, labels, adjust: hd && labels[0].probe ? { label: 0, answer: r3(hd.value), auto: true } : null, sliders: [], style: {}, units: {}, notes: [] };
  };

  // a solved model from the Simulation screen -> snapshot (re-solved on a coarser mesh when the model is large)
  FS.simFromApp = async function (fe, s, sk, field, title, log) {
    const kind = FS.simKindOf(sk), fields = FS.simFieldsFor(kind).slice();
    if (field && FS.SIM_DISP[field] && !fields.includes(field)) fields.unshift(field);
    const main = fields.includes(field) ? field : fields[0];
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; for (let i = 0; i < fe.nv; i++) { const x = fe.X[2 * i], y = fe.X[2 * i + 1]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    const span = Math.max(x1 - x0, y1 - y0) || 1;
    const lu = span < 1 ? "mm" : "m";
    if (fe.nt > 6000) {   // too big to store in a lesson: solve again on a coarser mesh
      const sk2 = FS.Sketch.fromJSON(JSON.parse(JSON.stringify(sk.toJSON()))), h = (sk.physics.h || span / 40) * Math.sqrt(fe.nt / 3500);
      if (sk2.physics.transient) sk2.physics.transient.on = false;
      const r = await FS.quickSolve(sk2, h, log); fe = r.fe; s = r.s;
    }
    const snap = FS.simSnapshot(fe, s, sk, kind, { fields, main, title: title || "My study", lu, model: "Solved in the Simulation screen of this app." });
    try { const j = sk.toJSON(); if (JSON.stringify(j).length < 80000) snap.skj = j; } catch (e) { /* shown as solved, not editable */ }   // so it can be opened and changed again
    return snap;
  };

  // "my studies": saved setups (values, labels, style, student options) shown first in the study list
  const MY = "fsm.mySims";
  FS.mySims = () => { try { return JSON.parse(localStorage.getItem(MY) || "[]"); } catch (e) { return []; } };
  FS.saveMySims = (a) => { try { localStorage.setItem(MY, JSON.stringify(a)); return true; } catch (e) { return false; } };
  const swatch = (name) => { const c = FS.simMap(name === "auto" ? "classic" : name); return `linear-gradient(90deg,${c.map((q, i) => `rgb(${q.join(",")}) ${(i / (c.length - 1) * 100).toFixed(0)}%`).join(",")})`; };
  const NOTE_T = { text: "Text", arrow: "Arrow", dim: "Dimension", box: "Box" };

  FS.simEditor = function (env, spec0, done) {
    const S = spec0 ? JSON.parse(JSON.stringify(spec0)) : { type: "sim", snap: null, field: null, title: "", labels: [], adjust: null };
    if (!S.sliders) S.sliders = S.slider ? [{ k: S.slider }] : []; delete S.slider;
    S.style = S.style || {}; S.units = S.units || {}; S.notes = S.notes || [];
    let tpl = S.snap && S.snap.tpl ? S.snap.tpl : (S.snap ? null : "beam"), P = JSON.parse(JSON.stringify(Object.assign(FS.simDefaults(tpl || "beam", S.snap && S.snap.P), S.snap && S.snap.P || {})));
    // the quick sketcher for a teacher's own drawn model (simdraw.js); draw = showing the drawing instead of the result
    let draw = false;
    const SK = FS.simSketcher ? FS.simSketcher({ model: () => P.m, changed: (rebuild, why) => {
      for (const k of Object.keys(P)) if (/^e\d/.test(k)) delete P[k];   // edge values follow the drawing
      if (why === "phys") { P.mat = FS.SIM_CUSTOM_MATS[P.m.phys][0][0]; }
      if (rebuild) setTimeout(() => keepScroll(paint)); } }) : null;   // (a change event fires on blur, while the page may be rebuilt)
    let tapMode = false, noteMode = null, zoomMode = false, solving = false, info = "", raf = 0, drag = null, mine = null;
    const open = new Set(["study", "show", "labels", "answer", "students"]);
    FS.simEditor.cur = S;   // (for test drivers)
    const quit = (v) => { cancelAnimationFrame(raf); if (v) FS.simForget(v); done(v); };
    const redraw = () => FS.simForget(S);
    const keepScroll = (f) => { const y = $("flBody") ? $("flBody").scrollTop : 0; f(); if ($("flBody")) $("flBody").scrollTop = y; };

    async function solve() {
      if (!tpl || solving) return; solving = true; info = "Solving on a lesson mesh…"; keepScroll(paint);
      const t0 = performance.now();
      try {
        const snap = await FS.runLessonSim(tpl, P), keep = S.snap && S.snap.tpl === tpl;
        FS.simForget(S); S.snap = snap;
        if (!keep || !S.labels.length) { const d = FS.simDefaultSpec(snap); Object.assign(S, { field: d.field, title: d.title, labels: d.labels, adjust: d.adjust, notes: keep ? S.notes : [], style: keep ? S.style : {}, units: keep ? S.units : {} }); if (S.adjust && S.units && Object.keys(S.units).length) { const u = S.units; S.units = {}; FS.simSetUnits(S, u); } }
        else { if (!snap.f[S.field]) S.field = snap.main; S.labels = S.labels.filter((L) => !L.probe || snap.probes[L.probe]); if (S.adjust && !S.labels[S.adjust.label]) S.adjust = null;
          // an answer taken from the hand calculation follows the new values
          if (S.adjust && S.adjust.auto && snap.hand && S.labels[S.adjust.label].probe === snap.hand.probe) { const u = S.units; S.units = {}; S.adjust.answer = r3(snap.hand.value); FS.simSetUnits(S, u); } }
        const nums = FS.simParams(tpl, P).filter((p) => !p.choice).map((p) => p.k); S.sliders = S.sliders.filter((x) => nums.includes(x.k)); draw = false;
        info = `Solved in ${Math.round(performance.now() - t0)} ms · ${snap.nt} triangles · ${(JSON.stringify(snap).length / 1024).toFixed(0)} kB in the lesson`;
      } catch (e) { info = "Could not solve: " + e.message; if (tpl === "custom") draw = true; }
      solving = false; keepScroll(paint);
    }
    const out = () => JSON.parse(JSON.stringify({ type: "sim", snap: S.snap, field: S.field, title: S.title || S.snap.title, labels: S.labels, adjust: S.adjust, sliders: S.sliders, style: S.style, units: S.units, notes: S.notes }));
    const section = (id, title, help, html) => `<details class="fe-sec se-sec" data-sec="${id}" ${open.has(id) ? "open" : ""}><summary><h4>${title}${help ? ` <span class="fe-help">${help}</span>` : ""}</h4></summary>${html}</details>`;
    const chips = (attr, list, on) => `<div class="fun-row l">${list.map(([v, l]) => `<button class="fun-chip ${String(on) === String(v) ? "on" : ""}" ${attr}="${esc(v)}">${esc(l)}</button>`).join("")}</div>`;

    function paint() {
      cancelAnimationFrame(raf);
      const b = env.page("Simulation", { label: "Cancel", fn: () => quit(null) }, `<button class="fun-pill go" id="seDone" ${S.snap ? "" : "disabled"}>Use it ✓</button>`);
      const T = tpl && FS.simTpl(tpl, P), snap = S.snap, fk = snap && (snap.f[S.field] ? S.field : snap.main), st = FS.simStyle(S);
      const sc = snap ? FS.simScale(S, snap) : null, unit = sc ? sc.unit : "";
      const adjL = S.adjust && S.labels[S.adjust.label], my = FS.mySims();
      const pars = T ? FS.simParams(tpl, P).filter((p) => !(T.custom && !p.choice)) : [];
      const drawing = draw && T && T.custom && SK;
      const tip = drawing ? SK.tip() : !snap ? "" : noteMode ? (noteMode === "text" ? "<b>Tap the picture</b> where the text goes." : `<b>Drag on the picture</b> from start to end of the ${NOTE_T[noteMode].toLowerCase()}.`) : zoomMode ? "<b>Drag a box</b> round the part to show." : tapMode ? "<b>Tap the model</b> to pin a label there." : "Drag a label or a note to move it. Tap <b>+ Point</b>, then the model, to pin a new one.";
      // ----- sections
      const sStudy = `${my.length ? `<label class="fe-sub">My studies</label><div class="se-tpls">${my.map((m) => `<span class="se-my"><button class="se-tpl mine ${S.myId === m.id ? "on" : ""}" data-my="${esc(m.id)}"><b>${esc(m.name)}</b><i>${esc((FS.LESSON_SIMS[m.spec.snap && m.spec.snap.tpl] || {}).name || "My model")}</i></button><button class="se-myx" data-myx="${esc(m.id)}" aria-label="Delete ${esc(m.name)}">✕</button></span>`).join("")}</div><label class="fe-sub">Ready-made studies</label>` : ""}
        <div class="se-tpls">${SK ? `<button class="se-tpl draw ${tpl === "custom" && !S.myId ? "on" : ""}" data-tpl="custom"><b>✎ Draw my own</b><i>Any shape, holes, loads</i></button>` : ""}${Object.entries(FS.LESSON_SIMS).map(([k, t]) => `<button class="se-tpl ${tpl === k && !S.myId ? "on" : ""}" data-tpl="${k}"><b>${esc(t.name)}</b><i>${esc(CATN[t.cat] || "")}</i></button>`).join("")}
          ${env.toSim ? `<button class="se-tpl app ${!tpl && snap ? "on" : ""}" id="seApp"><b>${!tpl && snap ? esc(snap.title) : "My own model"}</b><i>From the Simulation screen</i></button>` : ""}</div>
        ${!tpl && snap && snap.skj && env.toSim ? `<div class="te-add"><button class="fun-chip" id="seAppEd">Change this model in the Simulation screen…</button></div>` : ""}
        ${T && T.custom && SK ? `${snap && snap.tpl === "custom" ? `<div class="fun-row l se-view2"><button class="fun-chip ${draw ? "on" : ""}" id="seDrawV">✎ Drawing</button><button class="fun-chip ${draw ? "" : "on"}" id="seResV">Result</button></div>` : ""}
          ${draw ? SK.panel() : `<p class="fl-dim">Press <b>✎ Drawing</b> to change the shape or the edges.</p>`}` : ""}
        ${T ? `${T.custom ? "" : `<p class="fl-dim">${esc(T.about)}</p>`}
          ${pars.filter((p) => p.choice).map((p) => `<div class="fe-field"><label>${esc(p.label)}</label><div class="fun-row l">${p.choice.map(([v, l]) => `<button class="fun-chip ${String(P[p.k]) === String(v) ? "on" : ""}" data-pc="${p.k}" data-pv="${esc(v)}">${esc(l)}</button>`).join("")}</div></div>`).join("")}
          <div class="se-pars">${pars.filter((p) => !p.choice).map((p) => `<label class="se-par"><span>${esc(p.label)}</span><input type="number" data-pk="${p.k}" value="${P[p.k]}" min="${p.min}" max="${p.max}" step="${p.step}" inputmode="decimal"><em>${esc(p.unit || "")}</em></label>`).join("")}</div>
          <button class="fun-chip go se-solve" id="seSolve" ${solving ? "disabled" : ""}>${solving ? "Solving…" : snap && snap.tpl === tpl ? "Solve again" : "Solve"}</button>
          ${T.custom && env.toSim ? `<div class="te-add"><button class="fun-chip" id="seFull">Open in the full Simulation screen…</button></div>` : ""}` : ""}
        ${snap ? `<div class="se-save"><input id="seSaveName" placeholder="Name, e.g. Week 3 beam" value="${esc(mine || "")}" aria-label="Name for this study"><button class="fun-chip" id="seSave">Save as my study</button></div>` : ""}`;
      let sRest = "";
      if (snap) {
        const units = [...new Set(Object.values(snap.fl).map((f) => f.unit).filter((u) => FS.SIM_UNITS[u]))];
        const [alo, ahi] = FS.simRange(snap, fk), lo0 = FS.simFmt(sc.show(alo)), hi0 = FS.simFmt(sc.show(ahi));
        const sShow = `<div class="fun-row l">${Object.keys(snap.fl).map((k) => `<button class="fun-chip ${k === fk ? "on" : ""}" data-fk="${k}">${esc(snap.fl[k].label)}</button>`).join("")}</div>
          <div class="fe-field"><label>Title on the picture</label><input id="seTitle" value="${esc(S.title || "")}" placeholder="${esc(snap.title)}"></div>`;
        const sStyle = `<div class="fe-field"><label>Colours</label><div class="se-maps">${Object.entries(FS.SIM_MAP_NAMES).map(([k, n]) => `<button class="se-map ${st.cmap === k ? "on" : ""}" data-cm="${k}"><span style="background:${swatch(k)}"></span>${esc(n)}</button>`).join("")}</div></div>
          <div class="fe-field"><label>Colour range <span class="fe-help">${esc(unit)}</span></label><div class="se-range"><button class="fun-chip ${st.range ? "" : "on"}" id="seRAuto">Automatic</button><input id="seLo" inputmode="decimal" placeholder="${esc(lo0)}" value="${st.range ? st.range[0] : ""}" aria-label="Lowest value"><span>to</span><input id="seHi" inputmode="decimal" placeholder="${esc(hi0)}" value="${st.range ? st.range[1] : ""}" aria-label="Highest value"></div></div>
          <div class="fe-field"><label>Contour lines</label>${chips("data-ct", [[0, "None"], [5, "5"], [10, "10"], [20, "20"]], st.contours)}</div>
          <div class="fe-field"><label>Show</label><div class="fun-row l">${[["title", "Title"], ["bar", "Colour bar"], ["mesh", "Mesh lines"], ["motion", "Motion"]].map(([k, l]) => `<button class="fun-chip ${st[k] ? "on" : ""}" data-tg="${k}">${st[k] ? "✓ " : ""}${l}</button>`).join("")}</div></div>
          ${st.motion ? `<div class="fe-field"><label>Motion speed</label>${chips("data-sp", [[0.5, "Slow"], [1, "Normal"], [2, "Fast"]], st.speed)}</div>` : ""}
          ${snap.vec === "disp" ? `<div class="fe-field"><label>Shape change (exaggerated)</label>${chips("data-df", [[0, "Hidden"], [0.5, "Small"], [1, "Normal"], [2, "Large"]], st.deform)}</div>` : ""}
          <div class="fe-field"><label>Zoom</label><div class="fun-row l"><button class="fun-chip ${zoomMode ? "on" : ""}" id="seZoom">Drag a box to zoom</button>${st.crop ? `<button class="fun-chip" id="seZoomX">Show all</button>` : ""}</div></div>
          <div class="fe-field"><label>Text size</label>${chips("data-fs", [[0.85, "Small"], [1, "Normal"], [1.25, "Large"]], st.fs)}</div>`;
        const sUnits = units.length ? units.map((u) => `<div class="fe-field"><label>${esc(Object.values(snap.fl).filter((f) => f.unit === u).map((f) => f.label).slice(0, 2).join(", "))}</label>${chips(`data-uu="${esc(u)}" data-uv`, Object.keys(FS.SIM_UNITS[u]).map((x) => [x, x]), FS.simUnit(S, u))}</div>`).join("") : `<p class="fl-dim">This study has no units to change.</p>`;
        const colRow = (attr, i, cur) => `<span class="se-cols">${Object.entries(FS.SIM_NOTE_COLS).map(([k, c]) => `<button class="se-col ${cur === k ? "on" : ""}" ${attr}="${i}" data-cv="${k}" style="background:${c}" aria-label="Colour ${k}"></button>`).join("")}</span>`;
        const sLabels = `<div class="se-labs">${S.labels.map((L, i) => `<div class="se-lab ${S.adjust && S.adjust.label === i ? "ans" : ""}"><span class="se-what">${esc(L.probe ? "Point: " + L.probe : L.ext === "max" ? "Maximum" : L.ext === "min" ? "Minimum" : "Pinned point")}</span>
            <input data-ln="${i}" value="${esc(L.name || "")}" placeholder="${esc(FS.simLabelName(L))}" aria-label="Label name">
            <input data-lt="${i}" value="${esc(L.text || "")}" placeholder="${esc(FS.simLabelName(L))}: {v}" aria-label="Label text">
            <span class="se-lv">${esc(FS.simLabelText(S, snap, { probe: L.probe, ext: L.ext, at: L.at, name: "v" }, sc).slice(3))}</span>
            <span class="se-la">${colRow("data-lc", i, L.col)}<button data-la="${i}" title="This label shows the answer">${S.adjust && S.adjust.label === i ? "★ answer" : "☆ answer"}</button>${L.dx != null ? `<button data-lr="${i}" title="Place automatically">⟲</button>` : ""}<button data-lx="${i}" aria-label="Remove label">✕</button></span></div>`).join("") || `<div class="fl-dim">No labels yet.</div>`}</div>
          <div class="te-add"><button class="fun-chip ${tapMode ? "on" : ""}" id="seTap">+ Point</button><button class="fun-chip" data-add="max">+ Maximum</button><button class="fun-chip" data-add="min">+ Minimum</button>
            ${Object.keys(snap.probes).filter((p) => !S.labels.some((L) => L.probe === p)).map((p) => `<button class="fun-chip" data-addp="${esc(p)}">+ ${esc(p)}</button>`).join("")}</div>`;
        const sNotes = `<div class="se-labs">${S.notes.map((n, i) => `<div class="se-lab se-note"><span class="se-what">${NOTE_T[n.type] || n.type}${n.type === "dim" ? ` · ${esc(FS.simNoteText({ type: "dim", a: n.a, b: n.b }, snap))}` : ""}</span>
            <input data-nt="${i}" value="${esc(n.text || "")}" placeholder="${n.type === "dim" ? "{d}  (the length)" : "Text"}" aria-label="Note text">
            <span class="se-la">${colRow("data-nc", i, n.col || "w")}<button data-nx="${i}" aria-label="Remove note">✕</button></span></div>`).join("") || `<div class="fl-dim">No notes yet.</div>`}</div>
          <div class="te-add">${Object.entries(NOTE_T).map(([k, l]) => `<button class="fun-chip ${noteMode === k ? "on" : ""}" data-nadd="${k}">+ ${l}</button>`).join("")}</div>`;
        const sAns = adjL ? `<div class="se-adj"><label>“${esc(FS.simLabelName(adjL))}” must show</label><input id="seAns" inputmode="decimal" value="${S.adjust.answer == null ? "" : S.adjust.answer}"><em>${esc(unit)}</em></div>
            <div class="se-k ${Math.abs(sc.k - 1) > 0.25 ? "warn" : ""}">The simulation gives <b>${esc(FS.simFmt(sc.rawShow))} ${esc(unit)}</b> there.${S.adjust.answer != null && isFinite(sc.raw) ? ` Every value is scaled by <b>k = ${sc.k.toFixed(3)}</b> (${sc.k >= 1 ? "+" : ""}${((sc.k - 1) * 100).toFixed(1)} %)${sc.base ? `, measured from the lowest value` : ""} so the labels and colour scale match your answer.${Math.abs(sc.k - 1) > 0.25 ? " That is a big change: check the study's values." : ""}` : " Type your answer to scale the picture to it."}</div>
            ${snap.hand && snap.hand.field === fk && adjL.probe === snap.hand.probe ? `<div class="se-hand">Hand calculation: ${FS.texHTML(snap.hand.tex)} = <b>${esc(FS.simFmt(snap.hand.value))} ${esc(snap.hand.unit)}</b> <button class="fun-chip" id="seHand">Use it</button></div>` : ""}
            <div class="te-add"><button class="fun-chip" id="seNoAdj">Show the simulation's own values</button></div>`
          : `<p class="fl-dim">Mark one label with ☆ answer, then type the value it should show (for example your worked answer). The whole picture is scaled to match.</p>`;
        const nums = snap.tpl ? FS.simParams(snap.tpl, snap.P).filter((p) => !p.choice) : [];
        const sStud = nums.length ? `<div class="fun-row l">${nums.map((p) => { const on = S.sliders.some((x) => x.k === p.k); return `<button class="fun-chip ${on ? "on" : ""}" data-sl="${p.k}">${on ? "✓ " : ""}${esc(p.label)}</button>`; }).join("")}</div>
            ${S.sliders.map((x) => { const p = nums.find((q) => q.k === x.k); return p ? `<div class="se-slr"><b>${esc(p.label)}</b><span>from</span><input data-smin="${p.k}" inputmode="decimal" value="${x.min ?? p.min}" aria-label="Lowest ${esc(p.label)}"><span>to</span><input data-smax="${p.k}" inputmode="decimal" value="${x.max ?? p.max}" aria-label="Highest ${esc(p.label)}"><em>${esc(p.unit || "")}</em></div>` : ""; }).join("")}
            <p class="fl-dim">Each slider solves the study again on the student's device (about a second) when they move it. The answer scaling is kept.</p>` : `<p class="fl-dim">Studies from the Simulation screen are shown as solved.</p>`;
        sRest = section("show", "2 · What to show", "", sShow) + section("style", "3 · Picture style", "", sStyle) + section("units", "4 · Units", "", sUnits) + section("labels", "5 · Labels", "{v} = the value there", sLabels)
          + section("notes", "6 · Notes and dimensions", "", sNotes) + section("answer", "7 · The answer", "optional", sAns) + section("students", "8 · Students can change", "", sStud);
      }
      b.innerHTML = `<div class="se">
        <div class="se-view"><div class="se-stage"><canvas id="seCv"></canvas>${snap || drawing ? "" : `<div class="se-empty">${solving ? "Solving…" : "Choose a study and press Solve"}</div>`}</div>
          <div class="se-info">${esc(info || (snap ? snap.model : ""))}</div>${snap || drawing ? `<div class="se-tip">${tip}</div>` : ""}</div>
        <div class="se-side">${section("study", "1 · The study", "", sStudy)}${sRest}</div></div>`;
      // ----- bindings
      const on = (sel, ev, f) => b.querySelectorAll(sel).forEach((x) => x[ev] = (e) => f(x, e));
      const re = () => keepScroll(paint);
      const toPic = () => { re(); const st = document.querySelector(".se-stage"); if (st && (tapMode || noteMode || zoomMode)) st.scrollIntoView({ block: "nearest" }); };   // (the picture is where the next tap goes)
      on("details[data-sec]", "ontoggle", (x) => { if (x.open) open.add(x.dataset.sec); else open.delete(x.dataset.sec); });
      on("[data-tpl]", "onclick", (x) => { if (tpl === x.dataset.tpl && !S.myId) { if (tpl === "custom" && !draw) { draw = true; re(); } return; } tpl = x.dataset.tpl; delete S.myId; S.labels = [];
        if (tpl === "custom") { const m = FS.simCustomDefault(); P = Object.assign(FS.simDefaults("custom", { m }), { m }); draw = true; FS.simForget(S); S.snap = null; info = "Draw your part, then tap each edge to fix, load or heat it."; re(); return; }
        P = FS.simDefaults(tpl); draw = false; solve(); });
      if (drawing) SK.bind(b);
      if ($("seDrawV")) $("seDrawV").onclick = () => { draw = true; re(); };
      if ($("seResV")) $("seResV").onclick = () => { draw = false; re(); };
      // the full Simulation screen: open the drawn model there, or change a model that came from there
      const viaApp = (skj) => env.toSim(async (r) => {
        if (!r) { paint(); return; }
        info = "Preparing your study…"; solving = true; paint();
        try { const snap = await FS.simFromApp(r.fe, r.s, r.sk, r.field, r.title); FS.simForget(S); tpl = null; draw = false; delete S.myId; Object.assign(S, FS.simDefaultSpec(snap)); info = `${snap.nt} triangles · ${(JSON.stringify(snap).length / 1024).toFixed(0)} kB in the lesson`; }
        catch (e) { info = "Could not use that study: " + e.message; }
        solving = false; paint(); }, skj);
      if ($("seFull")) $("seFull").onclick = () => { const bad = FS.simCustomCheck(P.m); if (bad) { env.note(bad); return; } try { viaApp(FS.simTpl("custom", P).build(Object.assign(FS.simDefaults("custom", P), P)).sk.toJSON()); } catch (e) { env.note("Could not open it: " + e.message); } };
      if ($("seAppEd")) $("seAppEd").onclick = () => viaApp(S.snap.skj);
      on("[data-my]", "onclick", (x) => { const m = FS.mySims().find((q) => q.id === x.dataset.my); if (!m) return; FS.simForget(S); const c = JSON.parse(JSON.stringify(m.spec));
        Object.keys(S).forEach((k) => delete S[k]); Object.assign(S, { sliders: [], style: {}, units: {}, notes: [] }, c, { myId: m.id }); tpl = S.snap.tpl || null; draw = false; P = JSON.parse(JSON.stringify(Object.assign(FS.simDefaults(tpl || "beam", S.snap.P), S.snap.P || {}))); mine = m.name; info = `“${m.name}” loaded`; re(); });
      on("[data-myx]", "onclick", (x) => { const a = FS.mySims(), m = a.find((q) => q.id === x.dataset.myx); if (!m || !confirm(`Delete “${m.name}” from your studies?`)) return; FS.saveMySims(a.filter((q) => q !== m)); if (S.myId === m.id) delete S.myId; re(); });
      if ($("seApp")) $("seApp").onclick = () => viaApp(null);
      on("[data-pc]", "onclick", (x) => { P[x.dataset.pc] = x.dataset.pv; if (drawing) re(); else solve(); });
      on("[data-pk]", "onchange", (x) => { const p = FS.simParams(tpl, P).find((q) => q.k === x.dataset.pk), v = FS.parseAnswer ? FS.parseAnswer(x.value) : +x.value; P[p.k] = isFinite(v) ? Math.max(p.min, Math.min(p.max, v)) : p.def; x.value = P[p.k]; });
      if ($("seSolve")) $("seSolve").onclick = solve;
      if ($("seSave")) $("seSave").onclick = () => { const name = ($("seSaveName").value || "").trim() || S.title || S.snap.title, a = FS.mySims(), old = a.find((q) => q.name === name), id = old ? old.id : "my" + Date.now().toString(36);
        const m = { id, name, spec: out() }; if (old) a[a.indexOf(old)] = m; else a.unshift(m);
        if (!FS.saveMySims(a)) { env.note("Could not save: storage is full. Delete an old study first."); return; }
        S.myId = id; mine = name; env.note(`Saved “${name}” in My studies`); re(); };
      if ($("seDone")) $("seDone").onclick = () => { if (!S.snap) return; quit(out()); };
      if (snap) {
        on("[data-fk]", "onclick", (x) => { S.field = x.dataset.fk; if (S.adjust) S.adjust.answer = null; S.style.range = null; redraw(); re(); });
        $("seTitle").oninput = (e) => { S.title = e.target.value; redraw(); };
        // style
        on("[data-cm]", "onclick", (x) => { S.style.cmap = x.dataset.cm; redraw(); re(); });
        const setRange = () => { const lo = FS.parseAnswer($("seLo").value), hi = FS.parseAnswer($("seHi").value); S.style.range = isFinite(lo) && isFinite(hi) && lo !== hi && $("seLo").value.trim() && $("seHi").value.trim() ? [lo, hi] : null; redraw(); $("seRAuto").classList.toggle("on", !S.style.range); };
        $("seLo").oninput = $("seHi").oninput = setRange;
        $("seRAuto").onclick = () => { S.style.range = null; redraw(); re(); };
        on("[data-ct]", "onclick", (x) => { S.style.contours = +x.dataset.ct; redraw(); re(); });
        on("[data-tg]", "onclick", (x) => { const k = x.dataset.tg; S.style[k] = !st[k]; redraw(); re(); });
        on("[data-sp]", "onclick", (x) => { S.style.speed = +x.dataset.sp; re(); });
        on("[data-df]", "onclick", (x) => { S.style.deform = +x.dataset.df; re(); });
        on("[data-fs]", "onclick", (x) => { S.style.fs = +x.dataset.fs; redraw(); re(); });
        $("seZoom").onclick = () => { zoomMode = !zoomMode; noteMode = null; tapMode = false; toPic(); };
        if ($("seZoomX")) $("seZoomX").onclick = () => { S.style.crop = null; redraw(); re(); };
        // units
        on("[data-uu]", "onclick", (x) => { const u = x.dataset.uu, was = FS.simUnit(S, u); if (was === x.dataset.uv) return; FS.simSetUnits(S, Object.assign({}, S.units, { [u]: x.dataset.uv }));
          if (snap.fl[fk].unit === u) S.style.range = null; redraw(); re(); });
        // labels
        on("[data-ln]", "oninput", (x) => { S.labels[+x.dataset.ln].name = x.value || undefined; redraw(); });
        on("[data-lt]", "oninput", (x) => { S.labels[+x.dataset.lt].text = x.value || undefined; redraw(); });
        on("[data-lc]", "onclick", (x) => { const L = S.labels[+x.dataset.lc]; L.col = L.col === x.dataset.cv ? undefined : x.dataset.cv; redraw(); re(); });
        on("[data-la]", "onclick", (x) => { const i = +x.dataset.la; S.adjust = S.adjust && S.adjust.label === i ? null : { label: i, answer: null }; re(); });
        on("[data-lr]", "onclick", (x) => { const L = S.labels[+x.dataset.lr]; delete L.dx; delete L.dy; re(); });
        on("[data-lx]", "onclick", (x) => { const i = +x.dataset.lx; S.labels.splice(i, 1); if (S.adjust) { if (S.adjust.label === i) S.adjust = null; else if (S.adjust.label > i) S.adjust.label--; } re(); });
        on("[data-add]", "onclick", (x) => { S.labels.push({ ext: x.dataset.add }); re(); });
        on("[data-addp]", "onclick", (x) => { S.labels.push({ probe: x.dataset.addp }); re(); });
        $("seTap").onclick = () => { tapMode = !tapMode; noteMode = null; zoomMode = false; toPic(); };
        // notes
        on("[data-nadd]", "onclick", (x) => { noteMode = noteMode === x.dataset.nadd ? null : x.dataset.nadd; tapMode = zoomMode = false; toPic(); });
        on("[data-nt]", "oninput", (x) => { S.notes[+x.dataset.nt].text = x.value; redraw(); });
        on("[data-nc]", "onclick", (x) => { S.notes[+x.dataset.nc].col = x.dataset.cv; redraw(); re(); });
        on("[data-nx]", "onclick", (x) => { S.notes.splice(+x.dataset.nx, 1); redraw(); re(); });
        // answer
        if ($("seAns")) $("seAns").oninput = (e) => { const v = FS.parseAnswer(e.target.value); S.adjust.answer = e.target.value.trim() === "" || !isFinite(v) ? null : v; delete S.adjust.auto; refreshK(); };
        if ($("seHand")) $("seHand").onclick = () => { const u = S.units; S.units = {}; S.adjust.answer = r3(snap.hand.value); FS.simSetUnits(S, u); S.adjust.auto = true; re(); };
        if ($("seNoAdj")) $("seNoAdj").onclick = () => { S.adjust = null; re(); };
        // students
        on("[data-sl]", "onclick", (x) => { const k = x.dataset.sl, i = S.sliders.findIndex((q) => q.k === k); if (i >= 0) S.sliders.splice(i, 1); else S.sliders.push({ k }); re(); });
        const lim = (x, w) => { const s0 = S.sliders.find((q) => q.k === x.dataset[w === "min" ? "smin" : "smax"]), p = FS.simParams(snap.tpl, snap.P).find((q) => q.k === s0.k), v = FS.parseAnswer(x.value);
          if (!isFinite(v)) { delete s0[w]; return; } s0[w] = Math.max(p.min, Math.min(p.max, v)); if (s0.min != null && s0.max != null && s0.min > s0.max) [s0.min, s0.max] = [s0.max, s0.min]; };
        on("[data-smin]", "onchange", (x) => { lim(x, "min"); setTimeout(re); });   // (change fires on blur, while the page may be rebuilt)
        on("[data-smax]", "onchange", (x) => { lim(x, "max"); setTimeout(re); });
      }
      // the scale note and label values follow the answer as it is typed (without rebuilding the page)
      function refreshK() { const a = document.activeElement && document.activeElement.id; keepScroll(paint); if (a && $(a)) { const e = $(a); e.focus(); if (e.setSelectionRange) { const n = e.value.length; e.setSelectionRange(n, n); } } }
      // ----- the live preview
      const cv = $("seCv"), g = cv.getContext("2d"), t0 = performance.now();
      const size = () => { const r = cv.getBoundingClientRect(); return [Math.max(10, r.width), Math.max(10, r.height)]; };
      const frame = (now) => {
        const [W, H] = size(), dpr = Math.min(2, devicePixelRatio || 1);
        if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
        g.setTransform(dpr, 0, 0, dpr, 0, 0);
        if (drawing) { try { SK.draw(g, W, H); } catch (e) { /* keep the editor usable */ } }
        else if (S.snap) { try { FS.simDraw(S, g, W, H, (now - t0) / 1000, null);
          if (drag && drag.zoom) { const [x0, y0, x1, y1] = drag.r; g.strokeStyle = "#7cc4ff"; g.lineWidth = 1.5; g.setLineDash([5, 4]); g.strokeRect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0)); g.setLineDash([]); } } catch (e) { /* keep the editor usable */ } }
        else { g.fillStyle = "#04060c"; g.fillRect(0, 0, W, H); }
        if (document.body.contains(cv)) raf = requestAnimationFrame(frame);
      };
      raf = requestAnimationFrame(frame);
      const at = (e) => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
      const sig5 = (v) => +(+v).toPrecision(5);
      cv.onpointerdown = (e) => {
        if (drawing) { const [x, y] = at(e); if (SK.down(x, y)) { try { cv.setPointerCapture(e.pointerId); } catch (er) { /* synthetic */ } e.preventDefault(); } return; }
        if (!S.snap) return; const [x, y] = at(e), labs = FS.simLabelsAt(S), M = FS.simMapper(S); if (!M) return;
        const cap = () => { try { cv.setPointerCapture(e.pointerId); } catch (er) { /* synthetic events */ } e.preventDefault(); };
        if (zoomMode) { drag = { zoom: true, r: [x, y, x, y] }; cap(); return; }
        if (noteMode) {
          const A = [sig5(M.ix(x)), sig5(M.iy(y))];
          if (noteMode === "text") { S.notes.push({ type: "text", a: A, text: "Note", col: "w" }); noteMode = null; open.add("notes"); redraw(); re(); return; }
          S.notes.push({ type: noteMode, a: A, b: A.slice(), text: noteMode === "dim" ? "{d}" : "", col: noteMode === "box" ? "g" : "y" }); drag = { note: S.notes.length - 1, x0: x, y0: y, make: true }; cap(); return; }
        const hit = labs.slice().reverse().find((q) => x >= q.b[0] && x <= q.b[2] && y >= q.b[1] && y <= q.b[3]);
        if (hit) { drag = { i: hit.i, ox: x - (hit.b[0] + hit.b[2]) / 2, oy: y - (hit.b[1] + hit.b[3]) / 2, px: hit.px, py: hit.py }; cap(); return; }
        const nh = FS.simNotesAt(S).slice().reverse().find((q) => q.box && x >= q.box[0] && x <= q.box[2] && y >= q.box[1] && y <= q.box[3]);
        if (nh) { const n = S.notes[nh.i]; drag = { note: nh.i, x0: x, y0: y, a: n.a.slice(), b: n.b && n.b.slice() }; cap(); return; }
        if (tapMode) {
          const X = M.ix(x), Y = M.iy(y), v = FS.simValue(S.snap, fk, X, Y);
          if (!isFinite(v)) { env.note("Tap on the coloured model"); return; }
          const n = S.labels.filter((L) => L.at).length + 1;
          S.labels.push({ at: [sig5(X), sig5(Y)], name: "point " + n }); tapMode = false; re();
        }
      };
      cv.onpointermove = (e) => { if (drawing) { const [x, y] = at(e); SK.move(x, y); return; } if (!drag) return; const [x, y] = at(e), [W, H] = size(), M = FS.simMapper(S); if (!M) return;
        if (drag.zoom) { drag.r[2] = x; drag.r[3] = y; return; }
        if (drag.note != null) { const n = S.notes[drag.note];
          if (drag.make) n.b = [sig5(M.ix(x)), sig5(M.iy(y))];
          else { const dx = M.ix(x) - M.ix(drag.x0), dy = M.iy(y) - M.iy(drag.y0); n.a = [sig5(drag.a[0] + dx), sig5(drag.a[1] + dy)]; if (drag.b) n.b = [sig5(drag.b[0] + dx), sig5(drag.b[1] + dy)]; }
          redraw(); return; }
        const L = S.labels[drag.i]; L.dx = +((x - drag.ox - drag.px) / W).toFixed(4); L.dy = +((y - drag.oy - drag.py) / H).toFixed(4); };
      cv.onpointerup = cv.onpointercancel = (e) => { if (drawing) { const [x, y] = at(e); SK.up(x, y); return; } if (!drag) return; const d = drag, M = FS.simMapper(S); drag = null;
        if (d.zoom) { const [x0, y0, x1, y1] = d.r; zoomMode = false;
          if (Math.abs(x1 - x0) > 12 && Math.abs(y1 - y0) > 12 && M) { const X0 = M.ix(Math.min(x0, x1)), X1 = M.ix(Math.max(x0, x1)), Y0 = M.iy(Math.max(y0, y1)), Y1 = M.iy(Math.min(y0, y1)); S.style.crop = [X0, Y0, X1, Y1].map(sig5); redraw(); } }
        if (d.make) { const n = S.notes[d.note], [x, y] = at(e); if (Math.hypot(x - d.x0, y - d.y0) < 10 && M) n.b = [sig5(M.ix(d.x0 + 60)), sig5(M.iy(d.y0 - (n.type === "box" ? 40 : 0)))]; noteMode = null; open.add("notes"); redraw(); }
        re(); };
    }
    if (!S.snap && tpl) solve(); else paint();
    FS.simEditor.sk = SK;   // (for test drivers)
  };
})();
