/* simedit.js - the teacher's simulation editor (Teachers > lesson builder > a step's animation > Simulation result).
   Pick a ready-made study (or bring one over from the Simulation screen), set its values, solve it on a coarse lesson
   mesh, review the coloured result, pin labels taken from it (a point, the maximum, the minimum, a named probe), drag
   them where they read best, set the answer one label must show (the field is scaled to match), choose what students
   may change, and drop it into the lesson step, problem statement or solution.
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
    return { type: "sim", snap, field: fk, title: snap.title, labels, adjust: hd && labels[0].probe ? { label: 0, answer: r3(hd.value), auto: true } : null, slider: null };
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
    return FS.simSnapshot(fe, s, sk, kind, { fields, main, title: title || "My study", lu, model: "Solved in the Simulation screen of this app." });
  };

  FS.simEditor = function (env, spec0, done) {
    const S = spec0 ? JSON.parse(JSON.stringify(spec0)) : { type: "sim", snap: null, field: null, title: "", labels: [], adjust: null, slider: null };
    let tpl = S.snap && S.snap.tpl ? S.snap.tpl : (S.snap ? null : "beam"), P = S.snap && S.snap.P ? Object.assign({}, S.snap.P) : FS.simDefaults(tpl || "beam");
    let tapMode = false, solving = false, info = "", raf = 0, drag = null;
    FS.simEditor.cur = S;   // (for test drivers)
    const quit = (v) => { cancelAnimationFrame(raf); if (v) FS.simForget(v); done(v); };

    async function solve() {
      if (!tpl || solving) return; solving = true; info = "Solving on a coarse lesson mesh…"; paint();
      const t0 = performance.now();
      try {
        const snap = await FS.runLessonSim(tpl, P), keep = S.snap && S.snap.tpl === tpl;
        FS.simForget(S); S.snap = snap;
        if (!keep || !S.labels.length) Object.assign(S, FS.simDefaultSpec(snap), { slider: S.slider && FS.LESSON_SIMS[tpl].params.some((p) => p.k === S.slider) ? S.slider : null });
        else { if (!snap.f[S.field]) S.field = snap.main; S.labels = S.labels.filter((L) => !L.probe || snap.probes[L.probe]); if (S.adjust && !S.labels[S.adjust.label]) S.adjust = null;
          // an answer taken from the hand calculation follows the new values
          if (S.adjust && S.adjust.auto && snap.hand && S.labels[S.adjust.label].probe === snap.hand.probe) S.adjust.answer = r3(snap.hand.value); }
        info = `Solved in ${Math.round(performance.now() - t0)} ms · ${snap.nt} triangles · ${(JSON.stringify(snap).length / 1024).toFixed(0)} kB in the lesson`;
      } catch (e) { info = "Could not solve: " + e.message; }
      solving = false; paint();
    }

    function paint() {
      cancelAnimationFrame(raf);
      const b = env.page("Simulation", { label: "Cancel", fn: () => quit(null) }, `<button class="fun-pill go" id="seDone" ${S.snap ? "" : "disabled"}>Use it ✓</button>`);
      const T = tpl && FS.LESSON_SIMS[tpl], snap = S.snap, fk = snap && (snap.f[S.field] ? S.field : snap.main);
      const sc = snap ? FS.simScale(S, snap) : null, unit = snap ? snap.fl[fk].unit : "";
      const adjL = S.adjust && S.labels[S.adjust.label];
      b.innerHTML = `<div class="se">
        <div class="se-view"><div class="se-stage"><canvas id="seCv"></canvas>${snap ? "" : `<div class="se-empty">${solving ? "Solving…" : "Choose a study and press Solve"}</div>`}</div>
          <div class="se-info">${esc(info || (snap ? snap.model : ""))}</div>
          ${snap ? `<div class="se-tip">${tapMode ? "<b>Tap the model</b> to pin a label there." : "Drag a label to move it. Tap <b>+ Point</b>, then the model, to pin a new one."}</div>` : ""}</div>
        <div class="se-side">
          <section class="fe-sec"><h4>1 · The study</h4>
            <div class="se-tpls">${Object.entries(FS.LESSON_SIMS).map(([k, t]) => `<button class="se-tpl ${tpl === k ? "on" : ""}" data-tpl="${k}"><b>${esc(t.name)}</b><i>${esc(CATN[t.cat] || "")}</i></button>`).join("")}
              ${env.toSim ? `<button class="se-tpl app ${!tpl && snap ? "on" : ""}" id="seApp"><b>${!tpl && snap ? esc(snap.title) : "My own model"}</b><i>From the Simulation screen</i></button>` : ""}</div>
            ${T ? `<p class="fl-dim">${esc(T.about)}</p><div class="se-pars">${T.params.map((p) => `<label class="se-par"><span>${esc(p.label)}</span><input type="number" data-pk="${p.k}" value="${P[p.k]}" min="${p.min}" max="${p.max}" step="${p.step}" inputmode="decimal"><em>${esc(p.unit || "")}</em></label>`).join("")}</div>
              <button class="fun-chip go se-solve" id="seSolve" ${solving ? "disabled" : ""}>${solving ? "Solving…" : snap && snap.tpl === tpl ? "Solve again" : "Solve"}</button>` : ""}</section>
          ${snap ? `<section class="fe-sec"><h4>2 · What to show</h4>
            <div class="fun-row l">${Object.keys(snap.fl).map((k) => `<button class="fun-chip ${k === fk ? "on" : ""}" data-fk="${k}">${esc(snap.fl[k].label)}</button>`).join("")}</div>
            <div class="fe-field"><label>Title on the picture</label><input id="seTitle" value="${esc(S.title || "")}" placeholder="${esc(snap.title)}"></div></section>
          <section class="fe-sec"><h4>3 · Labels <span class="fe-help">{v} = the value there</span></h4>
            <div class="se-labs">${S.labels.map((L, i) => `<div class="se-lab ${S.adjust && S.adjust.label === i ? "ans" : ""}"><span class="se-what">${esc(L.probe ? "Point: " + L.probe : L.ext === "max" ? "Maximum" : L.ext === "min" ? "Minimum" : "Pinned point")}</span>
              <input data-ln="${i}" value="${esc(L.name || "")}" placeholder="${esc(FS.simLabelName(L))}" aria-label="Label name">
              <input data-lt="${i}" value="${esc(L.text || "")}" placeholder="${esc(FS.simLabelName(L))}: {v}" aria-label="Label text">
              <span class="se-lv">${esc(FS.simLabelText(S, snap, { probe: L.probe, ext: L.ext, at: L.at, name: "v" }, sc).slice(3))}</span>
              <span class="se-la"><button data-la="${i}" title="This label shows the answer">${S.adjust && S.adjust.label === i ? "★ answer" : "☆ answer"}</button>${L.dx != null ? `<button data-lr="${i}" title="Place automatically">⟲</button>` : ""}<button data-lx="${i}" aria-label="Remove label">✕</button></span></div>`).join("") || `<div class="fl-dim">No labels yet.</div>`}</div>
            <div class="te-add"><button class="fun-chip ${tapMode ? "on" : ""}" id="seTap">+ Point</button><button class="fun-chip" data-add="max">+ Maximum</button><button class="fun-chip" data-add="min">+ Minimum</button>
              ${Object.keys(snap.probes).filter((p) => !S.labels.some((L) => L.probe === p)).map((p) => `<button class="fun-chip" data-addp="${esc(p)}">+ ${esc(p)}</button>`).join("")}</div></section>
          <section class="fe-sec"><h4>4 · The answer <span class="fe-help">optional</span></h4>
            ${adjL ? `<div class="se-adj"><label>“${esc(FS.simLabelName(adjL))}” must show</label><input id="seAns" inputmode="decimal" value="${S.adjust.answer == null ? "" : S.adjust.answer}"><em>${esc(unit)}</em></div>
              <div class="se-k ${Math.abs(sc.k - 1) > 0.25 ? "warn" : ""}">The simulation gives <b>${esc(FS.simFmt(sc.raw))} ${esc(unit)}</b> there.${S.adjust.answer != null && isFinite(sc.raw) ? ` Every value is scaled by <b>k = ${sc.k.toFixed(3)}</b> (${sc.k >= 1 ? "+" : ""}${((sc.k - 1) * 100).toFixed(1)} %)${sc.base ? `, measured from ${esc(FS.simFmt(sc.base))} ${esc(unit)}` : ""} so the labels and colour scale match your answer.${Math.abs(sc.k - 1) > 0.25 ? " That is a big change: check the study's values." : ""}` : " Type your answer to scale the picture to it."}</div>
              ${snap.hand && snap.hand.field === fk && adjL.probe === snap.hand.probe ? `<div class="se-hand">Hand calculation: ${FS.texHTML(snap.hand.tex)} = <b>${esc(FS.simFmt(snap.hand.value))} ${esc(snap.hand.unit)}</b> <button class="fun-chip" id="seHand">Use it</button></div>` : ""}
              <div class="te-add"><button class="fun-chip" id="seNoAdj">Show the simulation's own values</button></div>`
            : `<p class="fl-dim">Mark one label with ☆ answer, then type the value it should show (for example your worked answer). The whole picture is scaled to match.</p>`}</section>
          <section class="fe-sec"><h4>5 · Students can change</h4>
            ${snap.tpl && FS.LESSON_SIMS[snap.tpl] ? `<div class="fun-row l">${[["", "Nothing"]].concat(FS.LESSON_SIMS[snap.tpl].params.map((p) => [p.k, p.label])).map(([k, l]) => `<button class="fun-chip ${String(S.slider || "") === k ? "on" : ""}" data-sl="${k}">${esc(l)}</button>`).join("")}</div>
              <p class="fl-dim">With a slider, the study is solved again on the student's device (about a second) whenever they move it. The answer scaling is kept.</p>` : `<p class="fl-dim">Studies from the Simulation screen are shown as solved.</p>`}</section>` : ""}
        </div></div>`;
      // ----- bindings
      b.querySelectorAll("[data-tpl]").forEach((x) => x.onclick = () => { if (tpl === x.dataset.tpl) return; tpl = x.dataset.tpl; P = FS.simDefaults(tpl); solve(); });
      if ($("seApp")) $("seApp").onclick = () => env.toSim(async (r) => {
        if (!r) { paint(); return; }
        info = "Preparing your study…"; solving = true; paint();
        try { const snap = await FS.simFromApp(r.fe, r.s, r.sk, r.field, r.title); FS.simForget(S); tpl = null; Object.assign(S, FS.simDefaultSpec(snap)); info = `${snap.nt} triangles · ${(JSON.stringify(snap).length / 1024).toFixed(0)} kB in the lesson`; }
        catch (e) { info = "Could not use that study: " + e.message; }
        solving = false; paint(); });
      b.querySelectorAll("[data-pk]").forEach((x) => x.onchange = () => { const p = FS.LESSON_SIMS[tpl].params.find((q) => q.k === x.dataset.pk), v = FS.parseAnswer ? FS.parseAnswer(x.value) : +x.value; P[p.k] = isFinite(v) ? Math.max(p.min, Math.min(p.max, v)) : p.def; x.value = P[p.k]; });
      if ($("seSolve")) $("seSolve").onclick = solve;
      if ($("seDone")) $("seDone").onclick = () => { if (!S.snap) return; const out = { type: "sim", snap: S.snap, field: S.field, title: S.title || S.snap.title, labels: S.labels, adjust: S.adjust, slider: S.slider || null }; quit(JSON.parse(JSON.stringify(out))); };
      if (snap) {
        b.querySelectorAll("[data-fk]").forEach((x) => x.onclick = () => { S.field = x.dataset.fk; if (S.adjust) S.adjust.answer = null; FS.simForget(S); paint(); });
        $("seTitle").oninput = (e) => { S.title = e.target.value; FS.simForget(S); };
        b.querySelectorAll("[data-ln]").forEach((x) => x.oninput = () => { S.labels[+x.dataset.ln].name = x.value || undefined; });
        b.querySelectorAll("[data-lt]").forEach((x) => x.oninput = () => { S.labels[+x.dataset.lt].text = x.value || undefined; });
        b.querySelectorAll("[data-la]").forEach((x) => x.onclick = () => { const i = +x.dataset.la; S.adjust = S.adjust && S.adjust.label === i ? null : { label: i, answer: null }; paint(); });
        b.querySelectorAll("[data-lr]").forEach((x) => x.onclick = () => { const L = S.labels[+x.dataset.lr]; delete L.dx; delete L.dy; paint(); });
        b.querySelectorAll("[data-lx]").forEach((x) => x.onclick = () => { const i = +x.dataset.lx; S.labels.splice(i, 1); if (S.adjust) { if (S.adjust.label === i) S.adjust = null; else if (S.adjust.label > i) S.adjust.label--; } paint(); });
        b.querySelectorAll("[data-add]").forEach((x) => x.onclick = () => { S.labels.push({ ext: x.dataset.add }); paint(); });
        b.querySelectorAll("[data-addp]").forEach((x) => x.onclick = () => { S.labels.push({ probe: x.dataset.addp }); paint(); });
        $("seTap").onclick = () => { tapMode = !tapMode; paint(); };
        if ($("seAns")) $("seAns").oninput = (e) => { const v = FS.parseAnswer(e.target.value); S.adjust.answer = e.target.value.trim() === "" || !isFinite(v) ? null : v; delete S.adjust.auto; refreshK(); };
        if ($("seHand")) $("seHand").onclick = () => { S.adjust.answer = r3(snap.hand.value); S.adjust.auto = true; paint(); };
        if ($("seNoAdj")) $("seNoAdj").onclick = () => { S.adjust = null; paint(); };
        b.querySelectorAll("[data-sl]").forEach((x) => x.onclick = () => { S.slider = x.dataset.sl || null; paint(); });
      }
      // the scale note and label values follow the answer as it is typed (without rebuilding the page)
      function refreshK() { const y = $("flBody").scrollTop, a = document.activeElement && document.activeElement.id; paint(); $("flBody").scrollTop = y; if (a && $(a)) { const e = $(a); e.focus(); if (e.setSelectionRange) { const n = e.value.length; e.setSelectionRange(n, n); } } }
      // ----- the live preview
      const cv = $("seCv"), g = cv.getContext("2d"), t0 = performance.now();
      const size = () => { const r = cv.getBoundingClientRect(); return [Math.max(10, r.width), Math.max(10, r.height)]; };
      const frame = (now) => {
        const [W, H] = size(), dpr = Math.min(2, devicePixelRatio || 1);
        if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
        g.setTransform(dpr, 0, 0, dpr, 0, 0);
        if (S.snap) { try { FS.simDraw(S, g, W, H, (now - t0) / 1000, null); } catch (e) { /* keep the editor usable */ } }
        else { g.fillStyle = "#04060c"; g.fillRect(0, 0, W, H); }
        if (document.body.contains(cv)) raf = requestAnimationFrame(frame);
      };
      raf = requestAnimationFrame(frame);
      const at = (e) => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
      cv.onpointerdown = (e) => {
        if (!S.snap) return; const [x, y] = at(e), labs = FS.simLabelsAt(S), M = FS.simMapper(S); if (!M) return;
        const hit = labs.slice().reverse().find((q) => x >= q.b[0] && x <= q.b[2] && y >= q.b[1] && y <= q.b[3]);
        if (hit) { drag = { i: hit.i, ox: x - (hit.b[0] + hit.b[2]) / 2, oy: y - (hit.b[1] + hit.b[3]) / 2, px: hit.px, py: hit.py }; cv.setPointerCapture(e.pointerId); e.preventDefault(); return; }
        if (tapMode) {
          const X = M.ix(x), Y = M.iy(y), v = FS.simValue(S.snap, fk, X, Y);
          if (!isFinite(v)) { env.note("Tap on the coloured model"); return; }
          const n = S.labels.filter((L) => L.at).length + 1;
          S.labels.push({ at: [+X.toPrecision(5), +Y.toPrecision(5)], name: "point " + n }); tapMode = false; paint();
        }
      };
      cv.onpointermove = (e) => { if (!drag) return; const [x, y] = at(e), [W, H] = size(), L = S.labels[drag.i]; L.dx = +((x - drag.ox - drag.px) / W).toFixed(4); L.dy = +((y - drag.oy - drag.py) / H).toFixed(4); };
      cv.onpointerup = cv.onpointercancel = () => { if (drag) { drag = null; const y = $("flBody").scrollTop; paint(); $("flBody").scrollTop = y; } };
    }
    if (!S.snap && tpl) solve(); else paint();
  };
})();
