/* Copyright (c) 2026 Ryan Liu. All rights reserved. Multiphysics Studio Student - proprietary; see LICENSE.md.
   Copying, redistributing or reselling this file or the app is prohibited without written permission. */
/* funlearn.js - the learning side of fun mode: step-through lessons (player), guided problem worksheets,
   pre-solved FEM checks and a lesson editor for teachers and students. Lessons made in the editor use the
   same format, animations and player as the built-in ones (lessons.js), so they look the same.
   FS.FunLearn(ctx) with ctx = { root, LS, note, openHub, playScene(cat, id, back), stopPlay }. */
var FS = (typeof FS !== "undefined") ? FS : {};
(function (FS) {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const M = (t) => FS.mathHTML(t), X = (t, d) => FS.texHTML(t, d);
  const CATN = { flow: "Flow & heat", struct: "Structures", mag: "Magnets", gas: "Supersonic", mech: "Mechanics & dynamics", statics: "Statics & trusses", thermo: "Thermodynamics", chem: "Chemistry", circ: "Circuits & electronics", robot: "Robotics & control", comb: "Combustion & propulsion" };
  const LEVN = { hs: "High school", uni: "University" };
  const ICON = { flow: "〰", struct: "▤", mag: "⫶", gas: "➤", mech: "◉", statics: "△", thermo: "♨", chem: "⚗", circ: "⏚", robot: "🦾", comb: "🔥" };
  const clone = (o) => JSON.parse(JSON.stringify(o));

  /* answers: accepts 1.5e3, 1,5 (comma decimal), 1.5×10^3, 1.5x10^-3, 1.5*10^3, spaces and thousands spaces */
  FS.parseAnswer = (s) => {
    s = String(s || "").trim().replace(/\s+/g, "").replace(/−/g, "-");
    s = (s.match(/,/g) || []).length === 1 && s.indexOf(".") < 0 ? s.replace(",", ".") : s.replace(/,/g, "");
    const m = s.match(/^([-+]?(?:\d+\.?\d*|\.\d+))(?:(?:[x×*·]10\^?\(?|e|E)([-+]?\d+)\)?)?$/); if (!m) return NaN;
    return +m[1] * (m[2] != null ? Math.pow(10, +m[2]) : 1);
  };
  FS.judgeAnswer = (v, ans, tol) => {
    if (!isFinite(v)) return { ok: false, msg: "Type a number, for example 42, 3.5e-3 or 2.1×10^5." };
    const r = v / ans; if (Math.abs(r - 1) <= tol) return { ok: true, msg: "Correct!" };
    if (r < 0) return { ok: false, msg: "Check the sign." };
    const e = Math.round(Math.log10(r)); if (e !== 0 && Math.abs(r / Math.pow(10, e) - 1) <= tol * 1.5) return { ok: false, msg: `Close: the digits are right but you're off by a factor of $10^{${e}}$. Check your unit conversions.` };
    return { ok: false, msg: r > 1 ? "Too high. Check your working." : "Too low. Check your working." };
  };

  // wide display maths shrinks to fit its box (down to 60 %); anything still wider scrolls inside the box
  FS.fitMath = (host) => {
    host.querySelectorAll(".katex-display").forEach((d) => {
      const k = d.firstElementChild; if (!k) return;
      k.style.fontSize = ""; const cw = d.clientWidth, sw = k.scrollWidth;
      if (cw > 0 && sw > cw + 1) k.style.fontSize = (parseFloat(getComputedStyle(k).fontSize) * Math.max(0.6, (cw - 2) / sw)).toFixed(2) + "px";
    });
  };
  FS.FunLearn = function (ctx) {
    const LS = ctx.LS, root = ctx.root, L = { raf: 0, open: null };
    // re-fit the maths whenever a learn page changes or the screen turns
    let fitQ = 0; const fitSoon = () => { if (!fitQ) fitQ = requestAnimationFrame(() => { fitQ = 0; if (root.querySelector(".fl-page")) FS.fitMath(root); }); };
    if (window.MutationObserver) new MutationObserver(fitSoon).observe(root, { childList: true, subtree: true });
    window.addEventListener("resize", fitSoon);
    const probs = () => FS.FUN_PROBLEMS || [];
    const probById = (id) => probs().find((p) => p.id === id);
    const mine = () => LS.get("fsm.myLessons", []);
    const saveMine = (a) => { if (!LS.set("fsm.myLessons", a)) ctx.note("Could not save: storage is full"); };
    const solved = () => LS.get("fsm.funSolved", {});
    const markSolved = (id) => { const s = solved(); s[id] = 1; LS.set("fsm.funSolved", s); };
    // a problem's lab: Chemistry Lab / molecular lab (through the app), Circuit Lab or Robotics Lab (standalone screens)
    const labName = (lab) => lab.circuit ? (FS.CircuitLab && ctx.openLab ? "Open in Circuit Lab" : "") : lab.robot ? (FS.RobotLab && ctx.openLab ? "Open in Robotics Lab" : "") : ctx.chemLab ? (lab.mol ? "Open in the molecular lab" : lab.comb ? "Open the combustion example" : "Open in Chemistry Lab") : "";
    const openLab = (lab, title) => { if (lab.circuit) ctx.openLab((done) => FS.CircuitLab.open(done, { example: lab.circuit }));
      else if (lab.robot) ctx.openLab((done) => FS.RobotLab.open(done, { robot: lab.robot, tab: lab.tab }));
      else ctx.chemLab(lab, title, () => {}); };
    const lessonFor = (pid) => (FS.LESSONS || []).find((l) => { const s = l.steps[l.steps.length - 1]; return s.solution && s.solution.problem === pid; });
    const stopAnim = () => { cancelAnimationFrame(L.raf); L.raf = 0; };
    L.stop = stopAnim;
    // simulation results in lessons and problems (simedit.js / lessonsim.js)
    const editSim = (an, done) => FS.simEditor({ page, note: ctx.note, toSim: ctx.toSim }, an && an.type === "sim" ? an : null, done);
    L.editSim = editSim;
    // the teacher's own animations (customanim.js / animedit.js)
    const editCustom = (an, done) => FS.animEditor({ page, note: ctx.note }, an && an.type === "custom" ? an : null, done);
    L.editCustom = editCustom;
    const animName = (an) => { const A = FS.animOf(an); return A ? (an.type === "sim" ? "Simulation: " + A.name : an.type === "custom" ? "My animation: " + A.name : A.name) : "No animation"; };
    // an animation inside a page (problem statement or solution): canvas, optional slider, readout; runs until the page closes
    // the values a student may change: a simulation can have several, a built-in animation one
    const slidersOf = (an, A) => { if (!an || !A) return []; if (an.type === "sim") return FS.simSliders(an);
      return anSliders(an).map((x) => { const sp = A.params.find((q) => q.k === x.k); return sp ? Object.assign({}, sp, x.min != null ? { min: +x.min } : {}, x.max != null ? { max: +x.max } : {}) : null; }).filter(Boolean); };
    // a built-in animation's student sliders: the teacher ticks several values and gives each its range
    // (an.sliders = [{ k, min, max }]; the older single an.slider (+ an.range) still reads)
    const anSliders = (an) => an.sliders || (an.slider ? [Object.assign({ k: an.slider }, an.range || {})] : []);
    const setSliders = (an, list) => { an.sliders = list; an.slider = list[0] ? list[0].k : null; delete an.range; };
    const slPickHTML = (an, A, tag) => { const list = anSliders(an);
      return `<div class="fun-row l">${A.params.map((p) => { const on = list.some((x) => x.k === p.k); return `<button class="fun-chip ${on ? "on" : ""}" data-asl="${tag}:${p.k}">${on ? "✓ " : ""}${esc(p.label)}</button>`; }).join("")}</div>` +
        list.map((x) => { const p = A.params.find((q) => q.k === x.k); return p ? `<div class="se-slr"><b>${esc(p.label)}</b><span>from</span><input data-asmin="${tag}:${p.k}" inputmode="decimal" value="${x.min ?? p.min}" aria-label="Lowest ${esc(p.label)}"><span>to</span><input data-asmax="${tag}:${p.k}" inputmode="decimal" value="${x.max ?? p.max}" aria-label="Highest ${esc(p.label)}"><em>${esc(p.unit || "")}</em></div>` : ""; }).join(""); };
    const bindSlPick = (host, anOf, changed) => {
      const at = (x, a) => { const [tag, k] = x.dataset[a].split(":"), an = anOf(tag); return { an, k, A: an && FS.LESSON_ANIMS[an.type] }; };
      host.querySelectorAll("[data-asl]").forEach((x) => x.onclick = () => { const { an, k } = at(x, "asl"); if (!an) return; const list = anSliders(an).slice(), i = list.findIndex((q) => q.k === k); if (i >= 0) list.splice(i, 1); else list.push({ k }); setSliders(an, list); changed(); });
      for (const w of ["min", "max"]) host.querySelectorAll(`[data-as${w}]`).forEach((x) => x.onchange = () => { const { an, k, A } = at(x, "as" + w); if (!an || !A) return; const list = anSliders(an).map((q) => Object.assign({}, q)), s0 = list.find((q) => q.k === k), p = A.params.find((q) => q.k === k), v = FS.parseAnswer(x.value);
        if (!s0 || !p) return; if (!isFinite(v)) delete s0[w]; else s0[w] = Math.max(p.min, Math.min(p.max, v)); if (s0.min != null && s0.max != null && s0.min > s0.max) [s0.min, s0.max] = [s0.max, s0.min];
        setSliders(an, list); setTimeout(changed); });   // (change fires on blur, while the page may be rebuilt)
    };
    const fmtSl = (x, v) => `${+(+v).toFixed(4)} ${x.unit || ""}`;
    const slidersHTML = (list, P, ids) => list.map((x, j) => `<div class="fl-slider"><label>${esc(x.label)}</label><input type="range" ${ids ? `id="flSl${j || ""}"` : ""} data-k="${esc(x.k)}" min="${x.min}" max="${x.max}" step="${x.step}" value="${P ? P[x.k] : x.def}"><output ${ids ? `id="flSv${j || ""}"` : ""}></output></div>`).join("");
    const bindSliders = (host, list, P, ro) => host.querySelectorAll(".fl-slider input[type=range]").forEach((el, j) => { const x = list[j]; if (!x) return; el.value = P[x.k]; const out = el.parentNode.querySelector("output"); out.textContent = fmtSl(x, P[x.k]); el.oninput = () => { P[x.k] = +el.value; out.textContent = fmtSl(x, P[x.k]); ro(); }; });
    const animHTML = (an, id, cls) => { const A = FS.animOf(an); if (!A) return "";
      return `<div class="fl-anim ${cls || ""}" id="${id}"><div class="fl-stage"><canvas></canvas></div>${playHTML(an)}${slidersHTML(slidersOf(an, A))}<div class="fl-readout"></div></div>`; };
    // playback for teachers' own animations: pause, step, slow motion, replay, scrub
    const playHTML = (an) => an && an.type === "custom" ? `<div class="fl-play"><button class="fun-chip" data-pb="play" aria-label="Pause">❚❚</button><button class="fun-chip" data-pb="step" aria-label="Step forward one frame">⏭</button><button class="fun-chip" data-pb="speed" aria-label="Playback speed">1×</button><button class="fun-chip" data-pb="replay" aria-label="Replay from the start">⟲</button><input type="range" data-pb="t" min="0" max="${Math.max(0.5, +an.dur || 4)}" step="0.01" value="0" aria-label="Time"><output>0.00 s</output></div>` : "";
    function clockFor(host, an) {
      const ck = { t: 0, last: null, on: true, sp: 1 }, dur = Math.max(0.5, +an.dur || 4), pbx = (k) => host.querySelector(`.fl-play [data-pb="${k}"]`);
      const showT = () => { const r = pbx("t"); if (!r) return; const tt = an.loop === false ? Math.min(ck.t, dur) : ck.t % dur; r.value = tt; r.nextElementSibling.textContent = tt.toFixed(2) + " s"; const b = pbx("play"); b.textContent = ck.on ? "❚❚" : "▶"; b.setAttribute("aria-label", ck.on ? "Pause" : "Play"); };
      if (pbx("play")) { pbx("play").onclick = () => { ck.on = !ck.on; showT(); }; pbx("step").onclick = () => { ck.on = false; ck.t += 1 / 30; showT(); };
        pbx("speed").onclick = () => { ck.sp = ck.sp === 1 ? 0.5 : ck.sp === 0.5 ? 0.25 : 1; pbx("speed").textContent = (ck.sp === 1 ? "1" : ck.sp === 0.5 ? "½" : "¼") + "×"; };
        pbx("replay").onclick = () => { ck.t = 0; ck.on = true; showT(); }; pbx("t").oninput = (e) => { ck.on = false; ck.t = +e.target.value; showT(); }; }
      ck.tick = (now) => { if (ck.on && ck.last != null) { ck.t += Math.min(0.1, (now - ck.last) / 1000) * ck.sp; if (pbx("t") && now - (ck.s || 0) > 120) { ck.s = now; showT(); } } ck.last = now; return ck.t; };
      return ck;
    }
    function runAnim(host, an, o) {
      const A = FS.animOf(an); if (!A || !host) return; const P = FS.animParamsOf(an), cv = host.querySelector("canvas"), g = cv.getContext("2d");
      const ck = clockFor(host, an);
      if (o && o.quiz) P._quiz = true;
      const ro = () => { host.querySelector(".fl-readout").innerHTML = X(A.readout(P), true); };
      bindSliders(host, slidersOf(an, A), P, ro);
      ro();
      const frame = (now) => { if (!document.body.contains(cv)) return; const r = cv.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1), W = Math.max(10, r.width), Hh = Math.max(10, r.height);
        if (r.width > 0) { if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(Hh * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(Hh * dpr); }
          g.setTransform(dpr, 0, 0, dpr, 0, 0); try { A.draw(g, W, Hh, ck.t, P); } catch (e) { /* keep the page usable */ } }
        ck.tick(now);
        if ((A.sim || A.fem) && now - (frame.t || 0) > 400) { frame.t = now; const t = A.readout(P); if (t !== frame.last) { frame.last = t; ro(); } }
        requestAnimationFrame(frame); };
      requestAnimationFrame(frame);
      return { P, ro, clock: ck };
    }
    // a still figure that redraws at its own size (phone, tablet, rotation)
    function drawFig(cv, A, P) {
      const draw = () => { if (!document.body.contains(cv)) { removeEventListener("resize", draw); return; } const r = cv.getBoundingClientRect(); if (!r.width) return; const dpr = Math.min(2, devicePixelRatio || 1);
        cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.height * dpr); const g = cv.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0); try { A.fig(g, r.width, r.height, P); } catch (e) { /* keep the page usable */ } };
      addEventListener("resize", draw); requestAnimationFrame(draw); if (typeof ResizeObserver !== "undefined") new ResizeObserver(() => requestAnimationFrame(draw)).observe(cv);
    }
    // picker for a problem's pictures: built-in animations of the topic, a simulation, or none
    const animChoice = (an, cat) => `<option value="none" ${!an || an.type === "none" ? "selected" : ""}>None</option><option value="sim" ${an && an.type === "sim" ? "selected" : ""}>${an && an.type === "sim" ? esc(animName(an)) + " (edit…)" : "Simulation result…"}</option><option value="custom" ${an && an.type === "custom" ? "selected" : ""}>${an && an.type === "custom" ? esc(animName(an)) + " (edit…)" : "My own animation…"}</option>` +
      Object.entries(CATN).map(([c, n]) => `<optgroup label="${esc(n)}">${Object.entries(FS.LESSON_ANIMS).filter(([, a]) => a.cat === c).map(([k, a]) => `<option value="${k}" ${an && an.type === k ? "selected" : ""}>${esc(a.name)}</option>`).join("")}</optgroup>`).join("");

    // an answer taken from a teacher's own animation ("anim|o1:T": that animation's object o1, its period T), so it follows its numbers
    const autoOpts = (list) => list.filter(([, an]) => an && an.type === "custom" && FS.customOutputs).flatMap(([key, an, lab]) => FS.customOutputs(an).filter((q) => isFinite(q.value)).map((q) => [key + "|" + q.id, `${lab}${q.label} = ${+q.value.toPrecision(4)} ${q.unit}`, q.unit]));
    const autoHTML = (opts, cur, attr) => opts.length ? `<div class="fe-field"><label>Answer from my animation <span class="fe-help">it follows the animation's numbers</span></label><select ${attr}><option value="">No: I type the answer</option>${opts.map(([k, l]) => `<option value="${esc(k)}" ${cur === k ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></div>` : "";
    const ansOf = (owner, h) => { if (h && h.auto && FS.customAnswer) { const i = h.auto.indexOf("|"), x = FS.customAnswer(owner[h.auto.slice(0, i)], h.auto.slice(i + 1)); if (isFinite(x)) return x; } return h ? h.answer : NaN; };
    const syncAuto = (owner, h) => { if (h && h.auto) { const x = ansOf(owner, h); if (isFinite(x)) h.answer = x; else delete h.auto; } };
    const pickAuto = (owner, h, val, opts) => { if (!val) { delete h.auto; return; } h.auto = val; const o = opts.find((q) => q[0] === val); h.answer = ansOf(owner, h); if (o && !h.unit) h.unit = o[2]; };
    L.ansOf = ansOf;

    /* ======================================================= hub sections (rendered into the fun hub) */
    L.hubLessons = (g) => {
      const lv = LS.get("fsm.funLevel", "all");
      g.className = "fun-learn";
      const card = (l, i, isMine) => `<div class="fl-card c${i % 6}" data-l="${esc(l.id)}" data-mine="${isMine ? 1 : 0}"><div class="fc-art">${ICON[l.cat] || "✦"}</div>
          <b>${esc(l.title)}</b><i>${esc(l.summary || "")}</i><span class="fl-meta">${CATN[l.cat] || ""} · ${LEVN[l.level] || ""} · ${l.steps.length} steps</span>
          <div class="fl-cardbtns">${isMine ? `<button data-ed="${esc(l.id)}">Edit</button><button data-dup="${esc(l.id)}">Copy</button><button data-exp="${esc(l.id)}">Share</button><button data-del="${esc(l.id)}">Delete</button>` : `<button data-cust="${esc(l.id)}">Customize</button>`}</div></div>`;
      const my = mine();
      const built = (FS.LESSONS || []).filter((l) => lv === "all" || l.level === lv);
      g.innerHTML = `${levelChips(lv)}
        <h3 class="fl-h">Make your own</h3>
        <div class="fun-grid"><button class="fun-card draw" id="flNew"><div class="fc-art">✎</div><b>New lesson</b><i>Steps with animations, LaTeX formulas, data tables, quick checks and a worked solution</i></button>
          <button class="fun-card draw" id="flImp"><div class="fc-art">⤓</div><b>Import a lesson</b><i>Open a lesson file (.json) shared by a teacher or friend</i></button>
          ${my.map((l, i) => card(l, i + 3, true)).join("")}</div>
        <h3 class="fl-h">Interactive lessons</h3><div class="fun-grid">${built.map((l, i) => card(l, i, false)).join("")}</div>`;
      bindLevel(g, () => L.hubLessons(g));
      $("flNew").onclick = () => editLesson(FS.newLesson(), true);
      $("flImp").onclick = importLesson;
      g.querySelectorAll(".fl-card").forEach((c) => c.onclick = (ev) => { if (ev.target.closest("button")) return; const l = c.dataset.mine === "1" ? mine().find((x) => x.id === c.dataset.l) : FS.LESSONS.find((x) => x.id === c.dataset.l); if (l) playLesson(l, 0); });
      g.querySelectorAll("[data-ed]").forEach((b) => b.onclick = () => { const l = mine().find((x) => x.id === b.dataset.ed); if (l) editLesson(clone(l), false); });
      g.querySelectorAll("[data-dup]").forEach((b) => b.onclick = () => { const a = mine(), l = a.find((x) => x.id === b.dataset.dup); if (!l) return; const c = clone(l); c.id = "my-" + Date.now().toString(36); c.title += " (copy)"; a.push(c); saveMine(a); L.hubLessons(g); });
      g.querySelectorAll("[data-del]").forEach((b) => b.onclick = () => { if (!confirm("Delete this lesson? This can't be undone.")) return; saveMine(mine().filter((x) => x.id !== b.dataset.del)); L.hubLessons(g); });
      g.querySelectorAll("[data-exp]").forEach((b) => b.onclick = () => { const l = mine().find((x) => x.id === b.dataset.exp); if (l) exportLesson(l); });
      g.querySelectorAll("[data-cust]").forEach((b) => b.onclick = () => { const l = FS.LESSONS.find((x) => x.id === b.dataset.cust); if (!l) return; const c = clone(l); c.id = "my-" + Date.now().toString(36); c.mine = true; c.title += " (my version)";
        const last = c.steps[c.steps.length - 1]; if (last.solution && last.solution.problem) { const p = probById(last.solution.problem); if (p) last.solution = Object.assign(clone(p), { fromBank: p.id }); }
        editLesson(c, true); });
    };
    const levelChips = (lv) => `<div class="fun-row fl-lv"><span class="fl">Level</span>${[["all", "All"], ["hs", "High school"], ["uni", "University"]].map(([k, l]) => `<button class="fun-chip ${lv === k ? "on" : ""}" data-lv="${k}">${l}</button>`).join("")}</div>`;
    const bindLevel = (g, re) => g.querySelectorAll("[data-lv]").forEach((b) => b.onclick = () => { LS.set("fsm.funLevel", b.dataset.lv); re(); });

    L.hubProblems = (g) => {
      const lv = LS.get("fsm.funLevel", "all"), done = solved(), area = LS.get("fsm.funProbCat", "all");
      g.className = "fun-learn";
      const list = probs().filter((p) => (lv === "all" || p.level === lv) && (area === "all" || p.cat === area));
      const n = probs().filter((p) => done[p.id]).length;
      g.innerHTML = `${levelChips(lv)}<div class="fun-row fl-lv"><span class="fl">Topic</span>${[["all", "All"]].concat(Object.entries(CATN)).map(([k, l]) => `<button class="fun-chip ${area === k ? "on" : ""}" data-pc="${k}">${l}</button>`).join("")}</div>
        <div class="fl-progress"><div style="width:${(100 * n / Math.max(1, probs().length)).toFixed(1)}%"></div><span>${n} of ${probs().length} solved</span></div>
        <div class="fl-plist">${list.map((p) => `<button class="fl-prow" data-p="${p.id}"><span class="fl-ico c-${p.cat}">${ICON[p.cat]}</span><span class="fl-pt"><b>${esc(p.title)}</b><i>${CATN[p.cat]} · ${LEVN[p.level]}${FS.PRESOLVED && FS.PRESOLVED[p.id] ? " · FEM check" : ""}</i></span><span class="fl-ok">${done[p.id] ? "✓" : "›"}</span></button>`).join("")}</div>`;
      bindLevel(g, () => L.hubProblems(g));
      g.querySelectorAll("[data-pc]").forEach((b) => b.onclick = () => { LS.set("fsm.funProbCat", b.dataset.pc); L.hubProblems(g); });
      g.querySelectorAll("[data-p]").forEach((b) => b.onclick = () => openProblem(probById(b.dataset.p)));
    };

    /* ======================================================= a full-screen page inside the fun root */
    function page(title, back, extra) {
      stopAnim(); ctx.stopPlay();
      root.innerHTML = `<div class="fl-page"><header class="fl-bar"><button class="fun-pill" id="flBack">‹ ${esc(back.label || "Back")}</button><div class="fl-ttl">${esc(title)}</div>${extra || ""}</header><div class="fl-body" id="flBody"></div></div>`;
      $("flBack").onclick = back.fn; L.open = back.fn; return $("flBody");
    }
    L.back = () => { if (!L.open) return false; const f = L.open; L.open = null; f(); return true; };

    /* ======================================================= problem worksheet */
    // renders a problem (bank or user-written) into host; opts: { embedded, onSolved }
    function worksheet(host, p, opts) {
      opts = opts || {};
      const groups = (FS.PROBLEM_GROUPS || []).concat(p.given.map((r) => r[0])).filter((v, i, a) => a.indexOf(v) === i);
      const table = groups.filter((gname) => p.given.some((r) => r[0] === gname)).map((gname) => `<tr class="fl-grp"><th colspan="3">${esc(gname)}</th></tr>` +
        p.given.filter((r) => r[0] === gname).map((r) => `<tr><td>${M(r[1])}</td><td class="fl-sym">${r[2] ? X(r[2]) : ""}</td><td class="fl-val">${X(r[3])}${r[4] ? X("\\ " + r[4]) : ""}</td></tr>`).join("")).join("");
      const formulas = (p.formulas || []).map((f) => `<div class="fl-formula"><div class="fl-fname">${esc(f.name || "")}</div>${X(f.tex, true)}${(f.vars && f.vars.length) ? `<div class="fl-where">where</div><table class="fl-vars">${f.vars.map((v) => `<tr><td>${X(v[0])}</td><td>${M(v[1])}</td><td>${v[2] ? X(v[2]) : "<span class='fl-dim'>dimensionless</span>"}</td></tr>`).join("")}</table>` : ""}</div>`).join("");
      const sol = `${p.solAnim && FS.animOf(p.solAnim) ? `<h4>${p.solAnim.type === "sim" ? "What the simulation shows" : "Picture it"}</h4>${animHTML(p.solAnim, "flSAnim", "sol")}` : ""}<h4>Formulas used</h4>${formulas}<h4>Working</h4><ol class="fl-steps">${(p.steps || []).map((s) => `<li>${M(s)}</li>`).join("")}</ol>
        <div class="fl-result">${X(p.result || "", true)}</div>${p.explain ? `<div class="fl-explain">${M(p.explain)}</div>` : ""}`;
      const isSolved = p.id && solved()[p.id];
      // a bank problem's own textbook figure and live view (probviz*.js); a teacher's problem can pick one too (p.viz)
      const pvId = p.viz || (p.id && FS.LESSON_ANIMS["pv-" + p.id] ? "pv-" + p.id : null), pv = pvId ? FS.LESSON_ANIMS[pvId] : null;
      host.innerHTML = `<div class="fl-ws">
        ${opts.embedded ? `<h3 class="fl-wsT">${esc(p.title || "Solution")}</h3>` : ""}<div class="fl-badges"><span>${CATN[p.cat] || ""}</span><span>${LEVN[p.level] || ""}</span>${isSolved ? "<span class='ok'>✓ solved</span>" : ""}</div>
        ${p.story ? `<div class="fl-story">${M(p.story)}</div>` : ""}
        ${pv && !p.anim ? `<div class="fl-fig"><canvas id="flFig" role="img" aria-label="${esc("Figure: " + (p.title || ""))}"></canvas></div>` : ""}
        ${animHTML(p.anim, "flPAnim", "stmt")}
        ${p.given && p.given.length ? `<h4>Given</h4><table class="fl-given"><tr><th>Quantity</th><th>Symbol</th><th>Value</th></tr>${table}</table>` : ""}
        ${p.ask ? `<div class="fl-ask"><b>Find:</b> ${M(p.ask)}</div>` : ""}
        <div class="fl-answer"><input id="flAns" inputmode="decimal" autocomplete="off" placeholder="Your answer" aria-label="Your answer"><span class="fl-unit">${esc(p.unit || "")}</span><button class="fun-chip go" id="flCheck">Check</button></div>
        <div class="fl-fb" id="flFb"></div>
        <div class="fun-row fl-acts">${opts.hideSol ? `<span class="fl-dim">Your teacher has hidden hints and worked solutions for this problem.</span>` : `<button class="fun-chip" id="flHint">Hint</button><button class="fun-chip" id="flShow">Show full solution</button>`}
          ${pv ? `<button class="fun-chip" id="flLive">Live view ▶</button>` : ""}
          ${!opts.embedded && p.id && lessonFor(p.id) ? `<button class="fun-chip" id="flLes">Lesson</button>` : ""}
          ${p.lab && labName(p.lab) ? `<button class="fun-chip" id="flLab">${labName(p.lab)}</button>` : ""}</div>
        <div class="fl-live hidden" id="flLiveBox"></div><div class="fl-hints" id="flHints"></div><div class="fl-sol hidden" id="flSol">${opts.hideSol ? "" : sol}</div></div>`;
      const q = (id) => host.querySelector("#" + id);
      runAnim(q("flPAnim"), p.anim); runAnim(q("flSAnim"), p.solAnim);
      let hints = 0;
      const hintList = [].concat((p.formulas || []).map((f) => `Use ${f.name ? `the <b>${esc(f.name)}</b>` : "this formula"}: ${X(f.tex)}`), (p.steps || []).slice(0, -1).map((s) => M(s)));
      const log = opts.log || (() => {});
      if (q("flHint")) q("flHint").onclick = () => { if (hints >= hintList.length) { ctx.note("No more hints: open the full solution"); return; } q("flHints").insertAdjacentHTML("beforeend", `<div class="fl-hint"><span class="fl-hl">Hint ${hints + 1}</span>${hintList[hints]}</div>`); hints++; log("hint", null); };
      if (q("flShow")) q("flShow").onclick = () => { const s = q("flSol"); if (s.classList.contains("hidden")) log("sol", null); s.classList.toggle("hidden"); q("flShow").textContent = s.classList.contains("hidden") ? "Show full solution" : "Hide solution"; if (!s.classList.contains("hidden")) s.scrollIntoView({ behavior: "smooth", block: "start" }); };
      const check = () => { const v = FS.parseAnswer(q("flAns").value), j = FS.judgeAnswer(v, ansOf(p, p), p.tol || 0.02); if (isFinite(v)) log("try", v); q("flFb").className = "fl-fb " + (j.ok ? "ok" : "no"); q("flFb").innerHTML = M(j.msg) + (j.ok ? ` ${X(p.result || "")}` : "");
        if (j.ok) { if (p.id) markSolved(p.id); if (live && live.h) { live.h.P._quiz = false; live.h.ro(); } if (opts.onSolved) opts.onSolved(); } };
      q("flCheck").onclick = check; q("flAns").onkeydown = (e) => { if (e.key === "Enter") check(); };
      let live = null;
      if (pv && q("flFig")) drawFig(q("flFig"), pv, Object.assign(FS.animDefaults(pvId), p.vizParams || {}));
      if (q("flLive")) q("flLive").onclick = () => { const box = q("flLiveBox"), open = box.classList.toggle("hidden") === false; q("flLive").textContent = open ? "Hide live view" : "Live view ▶";
        if (open && !live) { live = { type: pvId, params: Object.assign(FS.animDefaults(pvId), p.vizParams || {}), sliders: pv.params.map((x) => ({ k: x.k })) };
          box.innerHTML = `<h4>Live view</h4><p class="fl-dim">Every given is a slider. ${solved()[p.id] ? "" : "The answer shows once you have solved the problem."}</p>` + animHTML(live, "flLiveAnim", "live"); live.h = runAnim(q("flLiveAnim"), live, { quiz: !(p.id && solved()[p.id]) }); }
        if (open) requestAnimationFrame(() => box.scrollIntoView({ behavior: "smooth", block: "start" })); };
      if (q("flLab")) q("flLab").onclick = () => { if (live && live.h && live.h.stop) live.h.stop(); openLab(p.lab, p.title); };
      if (q("flLes")) q("flLes").onclick = () => playLesson(lessonFor(p.id), 0);
    }
    function openProblem(p) { if (!p) return; const b = page(p.title, { label: "Problems", fn: ctx.openHub }); worksheet(b, p); }
    L.openProblem = openProblem; L.worksheet = worksheet;

    /* ======================================================= pre-solved FEM check (viewer) */
    function openFem(p, back) {
      const b = page("FEM check: " + p.title, back || { label: "Problem", fn: () => openProblem(p) });
      b.innerHTML = `<div class="fl-ws"><div class="fl-fem-wrap"><canvas id="flFemCv"></canvas></div><div id="flFemInfo" class="fl-dim">Loading the pre-solved finite-element result…</div></div>`;
      const show = (R) => FS.drawPresolved ? FS.drawPresolved($("flFemCv"), $("flFemInfo"), R, p) : null;
      const cached = FS.PRESOLVED_DATA && FS.PRESOLVED_DATA[p.id]; if (cached) { show(cached); return; }
      fetch("presolved/" + FS.PRESOLVED[p.id].file + ".json").then((r) => r.json()).then((R) => { (FS.PRESOLVED_DATA = FS.PRESOLVED_DATA || {})[p.id] = R; show(R); })
        .catch(() => { $("flFemInfo").textContent = "This FEM result could not be loaded."; });
    }

    /* draws a pre-solved result: smooth colour field (software rasterised), probes, legend; tap to read a value */
    FS.drawPresolved = (cv, info, R, p) => {
      const sy = R.stretchY || 1, V = R.V, T = R.T, F = R.F, n = R.nv;
      let lo = Infinity, hi = -Infinity; for (const v of F) if (isFinite(v)) { if (v < lo) lo = v; if (v > hi) hi = v; }
      const signed = lo < 0 && hi > 0, mapName = signed ? "fireice" : (p.cat === "mag" ? "aurora" : p.cat === "gas" ? "lava" : "steel");
      if (signed) { const m = Math.max(-lo, hi); lo = -m; hi = m; }
      const tf = R.log && lo > 0 ? (v) => Math.log(v) : (v) => v, tlo = tf(Math.max(lo, R.log ? hi * 1e-3 : lo)), thi = tf(hi);
      const c = (FS.VIBRANT_MAPS && FS.VIBRANT_MAPS[mapName]) || [[0, 0, 80], [0, 200, 255], [255, 255, 0], [255, 0, 0]];
      const col = (v) => { let t = (tf(Math.max(v, R.log ? hi * 1e-3 : -Infinity)) - tlo) / ((thi - tlo) || 1); t = Math.max(0, Math.min(1, t)) * (c.length - 1); const k = Math.min(c.length - 2, Math.floor(t)), f = t - k; return [0, 1, 2].map((j) => c[k][j] + f * (c[k + 1][j] - c[k][j])); };
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; for (let i = 0; i < n; i++) { x0 = Math.min(x0, V[2 * i]); x1 = Math.max(x1, V[2 * i]); y0 = Math.min(y0, V[2 * i + 1] * sy); y1 = Math.max(y1, V[2 * i + 1] * sy); }
      if (R.view) [x0, y0, x1, y1] = [R.view[0], R.view[1] * sy, R.view[2], R.view[3] * sy];
      const draw = () => {
        const r = cv.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1), W = Math.max(50, r.width), Hh = Math.max(50, r.height), pw = Math.round(W * dpr), ph = Math.round(Hh * dpr);
        cv.width = pw; cv.height = ph; const g = cv.getContext("2d"), pad = 18 * dpr, top = 46 * dpr, bot = 46 * dpr;
        const s = Math.min((pw - 2 * pad) / (x1 - x0 || 1), (ph - top - bot) / (y1 - y0 || 1)), ox = (pw - s * (x1 - x0)) / 2, oy = top + (ph - top - bot - s * (y1 - y0)) / 2;
        const X = (x) => ox + (x - x0) * s, Y = (y) => oy + (y1 - y * sy) * s;
        g.fillStyle = "#04060c"; g.fillRect(0, 0, pw, ph);
        const img = g.getImageData(0, 0, pw, ph), d = img.data, cols = new Array(n); for (let i = 0; i < n; i++) cols[i] = col(F[i]);
        for (let t = 0; t < T.length; t += 3) {
          const a = T[t], b = T[t + 1], cc = T[t + 2], ax = X(V[2 * a]), ay = Y(V[2 * a + 1]), bx = X(V[2 * b]), by = Y(V[2 * b + 1]), cx = X(V[2 * cc]), cy = Y(V[2 * cc + 1]);
          const det = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy); if (Math.abs(det) < 1e-9) continue;
          const ia = Math.max(0, Math.floor(Math.min(ax, bx, cx))), ib = Math.min(pw - 1, Math.ceil(Math.max(ax, bx, cx))), ja = Math.max(0, Math.floor(Math.min(ay, by, cy))), jb = Math.min(ph - 1, Math.ceil(Math.max(ay, by, cy)));
          const A = cols[a], B = cols[b], Cc = cols[cc];
          for (let j = ja; j <= jb; j++) for (let i = ia; i <= ib; i++) {
            const px = i + 0.5, py = j + 0.5, l1 = ((by - cy) * (px - cx) + (cx - bx) * (py - cy)) / det, l2 = ((cy - ay) * (px - cx) + (ax - cx) * (py - cy)) / det, l3 = 1 - l1 - l2;
            if (l1 < -1e-4 || l2 < -1e-4 || l3 < -1e-4) continue; const o = 4 * (j * pw + i);
            d[o] = l1 * A[0] + l2 * B[0] + l3 * Cc[0]; d[o + 1] = l1 * A[1] + l2 * B[1] + l3 * Cc[1]; d[o + 2] = l1 * A[2] + l2 * B[2] + l3 * Cc[2]; d[o + 3] = 255;
          }
        }
        g.putImageData(img, 0, 0);
        g.font = `600 ${12 * dpr}px system-ui`; g.textBaseline = "middle";
        // probes: markers first, then each label at the first corner around its marker that is clear of the
        // markers, the other labels and the canvas edge
        const probes = (R.probes || []).map((pr) => ({ pr, px: X(pr.x), py: Y(pr.y) })), taken = probes.map((q) => [q.px - 8 * dpr, q.py - 8 * dpr, q.px + 8 * dpr, q.py + 8 * dpr]);
        for (const q of probes) { g.strokeStyle = "#fff"; g.lineWidth = 2 * dpr; g.beginPath(); g.arc(q.px, q.py, 6 * dpr, 0, 7); g.stroke(); g.fillStyle = "#000"; g.beginPath(); g.arc(q.px, q.py, 2.5 * dpr, 0, 7); g.fill(); }
        const hit = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
        for (const q of probes) { const tw = g.measureText(q.pr.label).width, bw = tw + 8 * dpr, bh = 16 * dpr, o = 10 * dpr;
          const cands = [[q.px + o, q.py - o - bh], [q.px - o - bw, q.py - o - bh], [q.px + o, q.py + o], [q.px - o - bw, q.py + o], [q.px - bw / 2, q.py - o - bh - 4 * dpr], [q.px - bw / 2, q.py + o + 4 * dpr]]
            .map(([x, y]) => [Math.max(2 * dpr, Math.min(pw - bw - 2 * dpr, x)), Math.max(top - 6 * dpr, Math.min(ph - bot - bh, y))]);
          let best = cands[0], bc = Infinity; for (const [x, y] of cands) { const r = [x, y, x + bw, y + bh], c = taken.filter((t) => hit(r, t)).length * 10 + Math.hypot(x + bw / 2 - q.px, y + bh / 2 - q.py) / (40 * dpr); if (c < bc) { bc = c; best = [x, y]; } }
          taken.push([best[0], best[1], best[0] + bw, best[1] + bh]); g.fillStyle = "rgba(4,6,12,.8)"; g.fillRect(best[0], best[1], bw, bh); g.fillStyle = "#fff"; g.textAlign = "left"; g.fillText(q.pr.label, best[0] + 4 * dpr, best[1] + bh / 2); }
        // legend
        const lw = Math.min(pw * 0.6, 260 * dpr), lx = (pw - lw) / 2, ly = ph - 30 * dpr;
        for (let i = 0; i < lw; i++) { const v = R.log && lo > 0 ? Math.exp(tlo + (thi - tlo) * i / lw) : lo + (hi - lo) * i / lw, cc = col(v); g.fillStyle = `rgb(${cc[0] | 0},${cc[1] | 0},${cc[2] | 0})`; g.fillRect(lx + i, ly, 1, 10 * dpr); }
        const fm = (v) => Math.abs(v) >= 1000 || (Math.abs(v) < 0.01 && v !== 0) ? v.toExponential(2) : +v.toPrecision(3);
        g.fillStyle = "#fff"; g.textAlign = "right"; g.fillText(String(fm(R.log && lo > 0 ? Math.exp(tlo) : lo)), lx - 6 * dpr, ly + 5 * dpr); g.textAlign = "left"; g.fillText(String(fm(hi)), lx + lw + 6 * dpr, ly + 5 * dpr);
        g.textAlign = "center"; g.fillText(`${R.field}${R.unit ? " [" + R.unit + "]" : ""}${R.log ? " · log scale" : ""}`, pw / 2, ly + 22 * dpr);
        // title on two lines, each shrunk to fit the width
        const fitText = (t, x, y, px, col, wt) => { g.font = `${wt} ${px * dpr}px system-ui`; const w = g.measureText(t).width, room = pw - 20 * dpr; if (w > room) g.font = `${wt} ${Math.max(7, px * room / w) * dpr}px system-ui`; g.fillStyle = col; g.fillText(t, x, y); };
        g.textAlign = "left"; fitText(R.title, 10 * dpr, 14 * dpr, 13, "rgba(255,255,255,.92)", 700);
        fitText(`${R.nt} elements · dimensions in ${R.units}${sy !== 1 ? ` · thickness drawn ${sy}×` : ""}`, 10 * dpr, 31 * dpr, 11, "rgba(255,255,255,.6)", 500); g.font = `600 ${12 * dpr}px system-ui`;
        if (cv._tap) { const [tx, ty, v] = cv._tap; g.fillStyle = "#fff"; g.beginPath(); g.arc(tx * dpr, ty * dpr, 4 * dpr, 0, 7); g.fill(); const lab = `${fm(v)} ${R.unit}`, w = g.measureText(lab).width; g.fillStyle = "rgba(0,0,0,.8)"; g.fillRect(tx * dpr + 8 * dpr, ty * dpr - 10 * dpr, w + 10 * dpr, 20 * dpr); g.fillStyle = "#ffd27f"; g.fillText(lab, tx * dpr + 13 * dpr, ty * dpr); }
        cv._map = { X, Y, s, ox, oy, dpr };
      };
      draw();
      // tap to read the value (linear interpolation in the triangle under the finger)
      cv.onpointerdown = (ev) => { const r = cv.getBoundingClientRect(), m = cv._map, px = (ev.clientX - r.left) * m.dpr, py = (ev.clientY - r.top) * m.dpr;
        for (let t = 0; t < T.length; t += 3) { const a = T[t], b = T[t + 1], c3 = T[t + 2], ax = m.X(V[2 * a]), ay = m.Y(V[2 * a + 1]), bx = m.X(V[2 * b]), by = m.Y(V[2 * b + 1]), cx = m.X(V[2 * c3]), cy = m.Y(V[2 * c3 + 1]);
          const det = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy); if (Math.abs(det) < 1e-9) continue; const l1 = ((by - cy) * (px - cx) + (cx - bx) * (py - cy)) / det, l2 = ((cy - ay) * (px - cx) + (ax - cx) * (py - cy)) / det, l3 = 1 - l1 - l2;
          if (l1 >= -1e-3 && l2 >= -1e-3 && l3 >= -1e-3) { cv._tap = [px / m.dpr, py / m.dpr, l1 * F[a] + l2 * F[b] + l3 * F[c3]]; draw(); return; } } };
      if (info) info.innerHTML = `<table class="fl-given fl-fem"><tr><th>Quantity</th><th>FEM</th><th>Hand calculation</th><th>Difference</th></tr>${R.compare.map((q) => `<tr><td>${esc(q.label)}</td><td class="fl-val">${q.fem} ${esc(q.unit)}</td><td class="fl-val">${q.hand} ${esc(q.unit)}</td><td class="fl-val ${Math.abs(q.err) <= 1 ? "ok" : ""}">${q.err > 0 ? "+" : ""}${q.err} %</td></tr>${q.note ? `<tr class="fl-note"><td colspan="4">${esc(q.note)}</td></tr>` : ""}`).join("")}</table>
        <p class="fl-dim">Tap the picture to read the value anywhere.</p><h4>The model</h4><p>${esc(R.model)}</p>
        <p class="fl-dim">Solved in advance with this app's own finite-element solvers (the same ones as Engineering studies), so you can check the hand calculation against a full 2D simulation.</p>`;
      if (window.ResizeObserver) { const ro = new ResizeObserver(() => { if (!document.body.contains(cv)) { ro.disconnect(); return; } draw(); }); ro.observe(cv); }
    };

    /* ======================================================= lesson player */
    // po (class packs): { back, hideSol, log(kind, step, value) }
    L.playLesson = (lesson, i) => playLesson(lesson, i || 0);   // (for the browser tests)
    function playLesson(lesson, i, fromEditor, po) {
      if (!lesson) return;
      const back = po && po.back ? po.back : fromEditor ? { label: "Editor", fn: fromEditor } : { label: "Lessons", fn: ctx.openHub };
      const n = lesson.steps.length; i = Math.max(0, Math.min(n - 1, i));
      const s = lesson.steps[i];
      const dots = `<div class="fl-dots">${lesson.steps.map((x, k) => `<button data-k="${k}" class="${k === i ? "on" : k < i ? "done" : ""}" aria-label="Step ${k + 1}"></button>`).join("")}</div>`;
      const b = page(lesson.title, back, dots);
      root.querySelectorAll(".fl-dots button").forEach((d) => d.onclick = () => playLesson(lesson, +d.dataset.k, fromEditor, po));
      const nav = `<div class="fl-nav"><button class="fun-chip" id="flPrev" ${i ? "" : "disabled"}>‹ Back</button><span>${i + 1} / ${n}</span>${i < n - 1 ? `<button class="fun-chip go" id="flNext">Next ›</button>` : `<button class="fun-chip go" id="flDone">Finish</button>`}</div>`;
      if (s.solution) {
        const p = s.solution.problem ? probById(s.solution.problem) : s.solution;
        b.innerHTML = `<div class="fl-lesson sol"><div class="fl-card2"><div class="fl-stepT">${esc(s.title || "Solution")}</div><div id="flWs"></div></div>${nav}</div>`;
        if (p) worksheet($("flWs"), Object.assign({ cat: lesson.cat, level: lesson.level }, p), { embedded: true, back: { label: "Lesson", fn: () => playLesson(lesson, i, fromEditor, po) },
          hideSol: po && po.hideSol, log: po && po.log ? (k, v) => po.log(k, i, v) : null }); else $("flWs").textContent = "The linked problem is missing.";
      } else {
        const A = FS.animOf(s.anim), P = A ? FS.animParamsOf(s.anim) : null;
        const sls = slidersOf(s.anim, A);
        b.innerHTML = `<div class="fl-lesson ${A ? "" : "noanim"}">${A ? `<div class="fl-stage"><canvas id="flCv"></canvas></div>` : ""}
          <div class="fl-card2"><div class="fl-stepT">${esc(s.title || "")}</div><div class="fl-text">${M(s.text || "")}</div>
          ${A ? playHTML(s.anim) : ""}${slidersHTML(sls, P, true)}
          ${A ? `<div class="fl-readout" id="flRo"></div>` : ""}
          ${s.formula && s.formula.tex ? `<div class="fl-formula">${X(s.formula.tex, true)}${(s.formula.vars || []).length ? `<div class="fl-where">where</div><table class="fl-vars">${s.formula.vars.map((v) => `<tr><td>${X(v[0])}</td><td>${M(v[1])}</td><td>${v[2] ? X(v[2]) : "<span class='fl-dim'>dimensionless</span>"}</td></tr>`).join("")}</table>` : ""}</div>` : ""}
          ${s.table && s.table.length ? `<table class="fl-given">${s.table.map((r) => `<tr><td>${M(r[0])}</td><td class="fl-sym">${r[1] ? X(r[1]) : ""}</td><td class="fl-val">${X(r[2] || "")}${r[3] ? X("\\ " + r[3]) : ""}</td></tr>`).join("")}</table>` : ""}
          ${s.check && s.check.q ? `<div class="fl-check"><div class="fl-cq"><b>Quick check.</b> ${M(s.check.q)}</div><div class="fl-answer"><input id="flAns" inputmode="decimal" autocomplete="off" placeholder="Answer" aria-label="Answer">${s.check.unit ? `<span class="fl-unit">${esc(s.check.unit)}</span>` : ""}<button class="fun-chip go" id="flCheck">Check</button></div><div class="fl-fb" id="flFb"></div></div>` : ""}
          </div>${nav}</div>`;
        if (A) {
          const cv = $("flCv"), g = cv.getContext("2d");
          if (s.check && s.check.q && !A.sim) P._quiz = true;   // a quick check: the picture and the working keep the result back until it is answered
          const ro = () => { $("flRo").innerHTML = P._quiz ? `<span class="fl-dim">The working appears here once you have checked your answer.</span>` : X(A.readout(P), true); };
          L.quizDone = () => { P._quiz = false; ro(); };
          ro(); bindSliders(b, sls, P, ro);
          const ck = clockFor(b, s.anim);
          const frame = (now) => { ck.tick(now); const r = cv.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1), W = Math.max(10, r.width), Hh = Math.max(10, r.height);
            if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(Hh * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(Hh * dpr); }
            g.setTransform(dpr, 0, 0, dpr, 0, 0); try { A.draw(g, W, Hh, ck.t, P); } catch (e) { /* keep the lesson usable */ }
            if ((A.sim || A.fem) && now - (frame.t || 0) > 400) { frame.t = now; const t = A.readout(P); if (t !== frame.last) { frame.last = t; ro(); } }   // a live re-solve lands later
            if (root.contains(cv)) L.raf = requestAnimationFrame(frame); };
          L.raf = requestAnimationFrame(frame);
        }
        if (s.check && s.check.q) { const chk = () => { const j = FS.judgeAnswer(FS.parseAnswer($("flAns").value), ansOf(s, s.check), s.check.tol || 0.02); $("flFb").className = "fl-fb " + (j.ok ? "ok" : "no"); $("flFb").innerHTML = M(j.msg); if (j.ok && L.quizDone) L.quizDone(); const v = FS.parseAnswer($("flAns").value); if (po && po.log && isFinite(v)) po.log("try", i, v); };
          $("flCheck").onclick = chk; $("flAns").onkeydown = (e) => { if (e.key === "Enter") chk(); }; }
      }
      if ($("flPrev")) $("flPrev").onclick = () => playLesson(lesson, i - 1, fromEditor, po);
      if ($("flNext")) $("flNext").onclick = () => playLesson(lesson, i + 1, fromEditor, po);
      if ($("flDone")) $("flDone").onclick = () => { if (po && po.log) po.log("done", null, null); back.fn(); };
    }
    L.playLesson = playLesson;

    /* ======================================================= sharing lessons as files */
    const nativeP = () => window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform() && window.Capacitor.Plugins;
    const fileName = (t, ext) => (t || "file").replace(/[^\w\- ]+/g, "").trim().replace(/ +/g, "_").slice(0, 48) + ext;
    // share a text file (Android share sheet) or download it (web); L.lastShared lets the tests read it back
    async function shareText(name, text, title, dlg) {
      L.lastShared = { name, text };
      const P = nativeP();
      if (P && P.Filesystem && P.Share) { const w = await P.Filesystem.writeFile({ path: name, data: text, directory: "CACHE", encoding: "utf8" }); await P.Share.share({ title, files: [w.uri], dialogTitle: dlg }); return; }
      const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type: "application/json" })); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); ctx.note("Saved as " + name);
    }
    function pickFiles(multiple, cb) {
      const inp = document.createElement("input"); inp.type = "file"; inp.accept = ".json,application/json,text/plain"; inp.multiple = !!multiple;
      inp.onchange = async () => { const fl = [...(inp.files || [])]; if (fl.length) cb(await Promise.all(fl.map((f) => f.text()))); }; inp.click();
    }
    async function exportLesson(l) {
      const name = (l.title || "lesson").replace(/[^\w\- ]+/g, "").trim().replace(/ +/g, "_").slice(0, 40) + ".fslesson.json", text = JSON.stringify(Object.assign({ format: "fluidsim2d-lesson", version: 1 }, l), null, 1);
      const P = window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform() && window.Capacitor.Plugins;
      try {
        if (P && P.Filesystem && P.Share) { const w = await P.Filesystem.writeFile({ path: name, data: text, directory: "CACHE", encoding: "utf8" }); await P.Share.share({ title: l.title, files: [w.uri], dialogTitle: "Share the lesson" }); return; }
        const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type: "application/json" })); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); ctx.note("Lesson saved as " + name);
      } catch (e) { ctx.note("Could not share the lesson"); }
    }
    FS.validLesson = (o) => o && typeof o === "object" && typeof o.title === "string" && Array.isArray(o.steps) && o.steps.length > 0 && o.steps.every((s) => s && typeof s === "object");
    function importLesson() {
      const inp = document.createElement("input"); inp.type = "file"; inp.accept = ".json,application/json,text/plain";
      inp.onchange = () => { const f = inp.files && inp.files[0]; if (!f) return; f.text().then((t) => { if (routeFile(t)) return; let o; try { o = JSON.parse(t); } catch (e) { ctx.note("That file is not a lesson"); return; }
        if (!FS.validLesson(o)) { ctx.note("That file is not a lesson"); return; }
        delete o.format; delete o.version; o.id = "my-" + Date.now().toString(36); o.mine = true; if (!CATN[o.cat]) o.cat = "struct"; if (!LEVN[o.level]) o.level = "hs";
        if (!o.steps[o.steps.length - 1].solution) o.steps.push({ title: "Solution", solution: FS.newLesson().steps[1].solution });
        const a = mine(); a.push(o); saveMine(a); ctx.note("Imported: " + o.title); if (L.teachBack) L.teacherHub(L.teachBack); else ctx.openHub(); }); };
      inp.click();
    }
    FS.importLessonText = (t) => { const o = JSON.parse(t); if (!FS.validLesson(o)) throw new Error("not a lesson"); return o; };
    // a pack or results file opened from a lesson import button goes to the right place
    function routeFile(t) {
      if (!CP) return false;
      if (CP.isPackText(t)) { importPack(t); return true; }
      if (CP.isResultsText(t)) { if (L.teach) importResults([t]); else ctx.note("This is a results file. Your teacher opens it on the Teachers page."); return true; }
      return false;
    }

    /* ======================================================= class packs: teacher → students, results: students → teacher */
    const CP = FS.ClassPack;
    const myProbs = () => LS.get("fsm.myProblems", []);
    const saveProbs = (a) => { if (!LS.set("fsm.myProblems", a)) ctx.note("Could not save: storage is full"); };
    const myPacks = () => LS.get("fsm.myPacks", []);
    const savePacks = (a) => { if (!LS.set("fsm.myPacks", a)) ctx.note("Could not save: storage is full"); };
    const allRes = () => LS.get("fsm.classResults", {});
    const packIn = () => LS.get("fsm.classPacks", []);
    const savePackIn = (a) => { if (!LS.set("fsm.classPacks", a)) ctx.note("Could not save: storage is full"); };
    const logsIn = () => LS.get("fsm.classLogs", {});
    const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;

    // ---------- teacher: standalone problems
    function newProb(cat, level) { return Object.assign(clone(FS.newLesson().steps[1].solution), { id: "mp-" + Date.now().toString(36), cat: CATN[cat] ? cat : "struct", level: LEVN[level] ? level : "hs", title: "" }); }
    function editProb(P, isNew) {
      const wrap = { id: P.id, title: P.title, cat: P.cat, level: P.level, steps: [{ title: "Problem", solution: P }] };
      editLesson(wrap, isNew, () => L.teacherHub(L.teachBack), { problemOnly: true, save: (w) => { const q = w.steps[0].solution; q.id = P.id; const a = myProbs(), k = a.findIndex((x) => x.id === q.id); if (k >= 0) a[k] = q; else a.push(q); saveProbs(a); } });
    }
    L.editProb = editProb;

    // ---------- teacher: the pack's contents as sent (lessons carry their final problem with them)
    const itemKey = (it) => ({ lesson: "L:", own: "P:", bank: "B:" }[it.t] || "?:") + it.id;
    function packContent(pk) {
      const out = [];
      pk.items.forEach((it) => {
        if (it.t === "lesson") { const l = mine().find((x) => x.id === it.id); if (!l) return; const c = clone(l), f = c.steps[c.steps.length - 1];
          if (f && f.solution && f.solution.problem) { const p = probById(f.solution.problem); if (p) f.solution = Object.assign(clone(p), { fromBank: p.id }); }
          c.steps.forEach((st) => { if (st.check) syncAuto(st, st.check); }); if (f && f.solution) syncAuto(f.solution, f.solution);
          out.push({ t: "lesson", key: itemKey(it), lesson: c }); return; }
        const p = it.t === "bank" ? probById(it.id) : myProbs().find((x) => x.id === it.id); if (!p) return;
        const c = clone(p); syncAuto(c, c); out.push({ t: "prob", key: itemKey(it), bank: it.t === "bank", prob: c });
      });
      return out;
    }
    const itemTitle = (it) => it.t === "lesson" ? it.lesson.title : it.prob.title;
    L.packContent = packContent;

    function teachPacksHTML() {
      const ps = myProbs(), pks = myPacks(), res = allRes();
      return `<h3 class="fl-h">Your problems</h3>
        <div class="fun-grid"><button class="fun-card draw" id="teNewP"><div class="fc-art">✎</div><b>New problem</b><i>A story, the given data, the answer and a worked solution</i></button></div>
        ${ps.length ? `<div class="te-list">${ps.map((p) => `<div class="te-row" data-pid="${esc(p.id)}"><span class="fl-ico c-${p.cat}">${ICON[p.cat] || "✦"}</span><span class="fl-pt"><b>${esc(p.title || "Untitled")}</b><i>${CATN[p.cat] || ""} · ${LEVN[p.level] || ""}</i></span>
          <span class="te-acts"><button data-pa="edit">Edit</button><button data-pa="play">Preview</button><button data-pa="del" aria-label="Delete">✕</button></span></div>`).join("")}</div>` : ""}
        <h3 class="fl-h">Class packs</h3>
        <div class="fun-grid"><button class="fun-card draw" id="teNewPk"><div class="fc-art">⧉</div><b>New class pack</b><i>Lessons and problems in one sealed file for your students</i></button>
          <button class="fun-card draw" id="teResImp"><div class="fc-art">⤓</div><b>Import results</b><i>Results files your students send back</i></button></div>
        ${pks.length ? `<div class="te-list">${pks.map((k) => `<div class="te-row" data-pk="${esc(k.id)}"><span class="fl-ico">⧉</span><span class="fl-pt"><b>${esc(k.title || "Untitled pack")}</b><i>${plural(k.items.length, "item")}${k.hideSol ? " · solutions hidden" : ""} · ${plural((res[k.id] || []).length, "result")}</i></span>
          <span class="te-acts"><button data-ka="edit">Edit</button><button data-ka="share">Share</button><button data-ka="res">Results</button><button data-ka="del" aria-label="Delete">✕</button></span></div>`).join("")}</div>`
          : `<div class="fl-dim te-empty">Put lessons and problems in a pack and share one file. Students import it in Learning › Class and send a sealed results file back.</div>`}`;
    }
    function bindTeachPacks(b, re, lv) {
      $("teNewP").onclick = () => editProb(newProb("struct", lv), true);
      $("teNewPk").onclick = () => packEdit(Object.assign(CP.newPack(), { teacher: LS.get("fsm.teachName", "") }), true);
      $("teResImp").onclick = () => pickFiles(true, importResults);
      b.querySelectorAll(".te-row[data-pid] [data-pa]").forEach((x) => x.onclick = () => {
        const id = x.closest(".te-row").dataset.pid, p = myProbs().find((y) => y.id === id); if (!p) return;
        if (x.dataset.pa === "edit") editProb(clone(p), false);
        else if (x.dataset.pa === "play") { const b2 = page("Preview: " + (p.title || "Untitled"), { label: "Teachers", fn: re }); worksheet(b2, clone(p)); }
        else if (confirm("Delete this problem? Packs that use it will leave it out.")) { saveProbs(myProbs().filter((y) => y.id !== id)); re(); } });
      b.querySelectorAll(".te-row[data-pk] [data-ka]").forEach((x) => x.onclick = () => {
        const id = x.closest(".te-row").dataset.pk, k = myPacks().find((y) => y.id === id); if (!k) return;
        const a = x.dataset.ka;
        if (a === "edit") packEdit(clone(k), false); else if (a === "share") sharePack(k); else if (a === "res") packResults(k);
        else if (confirm("Delete this pack? Results from it can no longer be opened.")) { savePacks(myPacks().filter((y) => y.id !== id)); const r = allRes(); delete r[id]; LS.set("fsm.classResults", r); re(); } });
    }

    // ---------- teacher: build a pack
    function packEdit(pk, isNew) {
      let dirty = isNew;
      const back = () => L.teacherHub(L.teachBack);
      const keep = () => { const y = $("flBody").scrollTop; render(); $("flBody").scrollTop = y; };
      const save = (quiet) => { if (pk.teacher) LS.set("fsm.teachName", pk.teacher); const a = myPacks(), k = a.findIndex((x) => x.id === pk.id); if (k >= 0) a[k] = pk; else a.push(pk); savePacks(a); dirty = false; if (!quiet) ctx.note("Pack saved"); };
      const has = (t, id) => pk.items.some((x) => x.t === t && x.id === id);
      const toggle = (t, id) => { if (has(t, id)) pk.items = pk.items.filter((x) => !(x.t === t && x.id === id)); else pk.items.push({ t, id }); dirty = true; keep(); };
      const nameOf = (it) => { const o = it.t === "lesson" ? mine().find((x) => x.id === it.id) : it.t === "own" ? myProbs().find((x) => x.id === it.id) : probById(it.id); return o ? o.title || "Untitled" : null; };
      const tick = (t, id, title, meta, icoCat) => `<button class="fl-prow ${has(t, id) ? "on" : ""}" data-tk="${t}|${esc(id)}" aria-pressed="${has(t, id)}"><span class="fl-ico c-${icoCat}">${has(t, id) ? "✓" : ICON[icoCat] || "✦"}</span><span class="fl-pt"><b>${esc(title || "Untitled")}</b><i>${meta}</i></span></button>`;
      function render() {
        const b = page(isNew ? "New class pack" : "Class pack", { label: "Teachers", fn: () => { if (dirty && !confirm("Leave without saving your changes?")) return; back(); } }, `<button class="fun-pill go" id="pkSave">Save</button>`);
        const ls = mine(), ps = myProbs(), bankBy = Object.keys(CATN).map((c) => [c, probs().filter((p) => p.cat === c)]).filter(([, a]) => a.length);
        const inPack = pk.items.map((it, i) => { const n = nameOf(it); return `<div class="te-row cp-item"><span class="fe-n">${i + 1}</span><span class="fl-pt"><b>${esc(n || "(deleted)")}</b><i>${{ lesson: "Your lesson", own: "Your problem", bank: "Problem from the bank" }[it.t]}</i></span>
          <span class="fe-sb"><button data-iu="${i}" ${i ? "" : "disabled"} aria-label="Move up">▲</button><button data-idn="${i}" ${i < pk.items.length - 1 ? "" : "disabled"} aria-label="Move down">▼</button><button data-ix="${i}" aria-label="Remove">✕</button></span></div>`; }).join("");
        b.innerHTML = `<div class="te">
          <section class="fe-sec"><div class="te-grid2">${txt("Pack title", pk.title, "e.g. Week 3 homework", 'id="pkT"')}${txt("Your name, as students see it", pk.teacher, "e.g. Ms Chen", 'id="pkN"')}</div>
            <div class="fe-field"><label>Note to students <span class="fe-help">optional</span></label><textarea id="pkNote" rows="2" placeholder="Due Friday. Show your working on paper.">${esc(pk.note || "")}</textarea></div>
            <div class="fe-field"><label>Hints and worked solutions</label><div class="fun-row l"><button class="fun-chip ${pk.hideSol ? "" : "on"}" data-hs="0">Students can open them</button><button class="fun-chip ${pk.hideSol ? "on" : ""}" data-hs="1">Hide them: answers are only marked right or wrong</button></div>
              ${pk.hideSol && pk.items.some((x) => x.t === "bank") ? `<p class="fl-dim">Problems from the bank are also in every student's Problems tab, where their solutions stay visible. Write your own problem to keep a solution private.</p>` : ""}</div></section>
          <section class="fe-sec"><h4>In this pack <span class="fe-help">${plural(pk.items.length, "item")}, in this order</span></h4>${inPack ? `<div class="te-list">${inPack}</div>` : `<div class="fl-dim">Nothing yet. Tick lessons and problems below.</div>`}</section>
          <section class="fe-sec"><h4>Your lessons</h4>${ls.length ? `<div class="fl-plist">${ls.map((l) => tick("lesson", l.id, l.title, `${CATN[l.cat] || ""} · ${l.steps.length} steps`, l.cat)).join("")}</div>` : `<div class="fl-dim">You have no lessons yet.</div>`}</section>
          <section class="fe-sec"><h4>Your problems</h4>${ps.length ? `<div class="fl-plist">${ps.map((p) => tick("own", p.id, p.title, `${CATN[p.cat] || ""} · ${LEVN[p.level] || ""}`, p.cat)).join("")}</div>` : `<div class="fl-dim">You have no problems yet. Make one with “New problem” on the Teachers page.</div>`}</section>
          <section class="fe-sec"><h4>Problems from the bank</h4>${bankBy.map(([c, a]) => `<details class="cp-bank" ${a.some((p) => has("bank", p.id)) ? "open" : ""}><summary>${ICON[c]} ${esc(CATN[c])} <span class="fl-dim">${a.filter((p) => has("bank", p.id)).length} of ${a.length} picked</span></summary><div class="fl-plist">${a.map((p) => tick("bank", p.id, p.title, LEVN[p.level] || "", p.cat)).join("")}</div></details>`).join("")}</section>
          <div class="te-bar"><button class="fun-chip" id="pkRes">Results</button><button class="fun-chip" id="pkShare">Share pack</button><button class="fun-chip go" id="pkSave2">Save</button></div></div>`;
        $("pkT").oninput = (e) => { pk.title = e.target.value; dirty = true; };
        $("pkN").oninput = (e) => { pk.teacher = e.target.value; dirty = true; };
        $("pkNote").oninput = (e) => { pk.note = e.target.value; dirty = true; };
        b.querySelectorAll("[data-hs]").forEach((x) => x.onclick = () => { pk.hideSol = x.dataset.hs === "1"; dirty = true; keep(); });
        b.querySelectorAll("[data-tk]").forEach((x) => x.onclick = () => { const [t, id] = x.dataset.tk.split("|"); toggle(t, id); });
        b.querySelectorAll("[data-iu]").forEach((x) => x.onclick = () => { const i = +x.dataset.iu; [pk.items[i - 1], pk.items[i]] = [pk.items[i], pk.items[i - 1]]; dirty = true; keep(); });
        b.querySelectorAll("[data-idn]").forEach((x) => x.onclick = () => { const i = +x.dataset.idn; [pk.items[i + 1], pk.items[i]] = [pk.items[i], pk.items[i + 1]]; dirty = true; keep(); });
        b.querySelectorAll("[data-ix]").forEach((x) => x.onclick = () => { pk.items.splice(+x.dataset.ix, 1); dirty = true; keep(); });
        $("pkSave").onclick = $("pkSave2").onclick = () => save();
        $("pkShare").onclick = () => { save(true); sharePack(pk); };
        $("pkRes").onclick = () => { if (dirty && !confirm("Leave without saving your changes?")) return; packResults(pk); };
      }
      render();
    }
    L.packEdit = packEdit;
    async function sharePack(pk) {
      if (!(pk.title || "").trim()) { ctx.note("Give the pack a title first"); return; }
      const content = packContent(pk); if (!content.length) { ctx.note("Add at least one lesson or problem first"); return; }
      try { const text = await CP.sealPack(pk, content); await shareText(fileName(pk.title, ".fspack.json"), text, pk.title, "Share the class pack"); }
      catch (e) { ctx.note("Could not share the pack"); }
    }

    // ---------- teacher: results
    async function importResults(texts) {
      const all = allRes(); let ok = 0, last = null; const bad = [];
      for (const t of texts) {
        try {
          const { pack, res } = await CP.openResults(t, (id) => myPacks().find((p) => p.id === id));
          res.imported = Date.now();
          const list = (all[pack.id] = all[pack.id] || []);
          if (list.some((r) => r.fp === res.fp)) { ok++; last = pack; continue; }   // the same file twice
          const k = list.findIndex((r) => r.device === res.device && r.student.trim().toLowerCase() === res.student.trim().toLowerCase());
          if (k >= 0) { if (list[k].sent < res.sent) list[k] = res; } else list.push(res);
          ok++; last = pack;
        } catch (e) { bad.push(e.message); }
      }
      if (!LS.set("fsm.classResults", all)) ctx.note("Could not save: storage is full");
      if (bad.length) alert(bad.join("\n\n"));
      if (ok) { ctx.note(`Imported ${plural(ok, "results file")}`); packResults(last); }
    }
    L.importResults = importResults;
    function packResults(pk) {
      const back = () => L.teacherHub(L.teachBack);
      const b = page("Results: " + (pk.title || "Class pack"), { label: "Teachers", fn: back }, `<button class="fun-pill go" id="rsImp">Import results</button>`);
      $("rsImp").onclick = () => pickFiles(true, importResults);
      const content = packContent(pk), body = { items: content, hideSol: pk.hideSol }, list = (allRes()[pk.id] || []).slice().sort((a, c) => a.student.localeCompare(c.student));
      if (!list.length) { b.innerHTML = `<div class="te"><div class="fl-dim te-empty">No results yet. Students tap “Send results to teacher” in Learning › Class, then share the file with you (email, Drive, Classroom…). Import it here.</div></div>`; return; }
      const G = list.map((r, i) => ({ r, g: CP.grade(body, r, list.filter((o, j) => j !== i)) }));
      const avg = G.reduce((sum, x) => sum + (x.g.tot ? x.g.ok / x.g.tot : 0), 0) / G.length;
      const perItem = content.map((it) => { const n = G.filter((x) => x.g.prog[it.key] && x.g.prog[it.key].complete).length; return `<div class="te-row"><span class="fl-pt"><b>${esc(itemTitle(it))}</b><i>${n} of ${G.length} students finished</i></span><div class="fl-progress cp-mini"><div style="width:${(100 * n / G.length).toFixed(0)}%"></div></div></div>`; }).join("");
      const when = (t) => t ? new Date(t).toLocaleString() : "";
      b.innerHTML = `<div class="te">
        <div class="te-hero"><b>${plural(G.length, "student")} · class average ${(100 * avg).toFixed(0)} %</b><span>Every answer below was re-marked on this device against your copy of the pack. Files are sealed: a file edited by hand does not import, and a changed answer log is flagged.</span></div>
        <h3 class="fl-h">Students</h3><div class="te-list">${G.map(({ r, g }, i) => `<details class="cp-stu ${g.flags.length ? "flag" : ""}"><summary><span class="fl-pt"><b>${esc(r.student || "(no name)")}</b><i>${g.ok} of ${g.tot} answers right · ${g.complete} of ${content.length} items finished${g.solFirst ? ` · ${plural(g.solFirst, "solution")} opened before answering` : ""}</i></span>
            ${g.flags.length ? `<span class="cp-flags">${g.flags.map((f) => `<span>⚠ ${esc(f)}</span>`).join("")}</span>` : ""}<span class="cp-score">${g.tot ? Math.round(100 * g.ok / g.tot) : 0} %</span></summary>
            <div class="cp-detail"><table class="cp-tab"><tr><th>Item</th><th>Right</th><th>Tries</th><th>Notes</th></tr>${content.map((it) => { const q = g.prog[it.key]; return `<tr><td>${esc(itemTitle(it))}</td><td class="tn">${q.nOk} / ${q.n}</td><td class="tn">${q.qs.reduce((s2, x) => s2 + x.tries, 0)}</td><td>${[q.complete ? "finished" : q.opened ? "started" : "not opened", q.qs.some((x) => x.solFirst) ? "looked at the solution first" : "", q.qs.reduce((s2, x) => s2 + x.hints, 0) ? plural(q.qs.reduce((s2, x) => s2 + x.hints, 0), "hint") : ""].filter(Boolean).join(" · ")}</td></tr>`; }).join("")}</table>
            <p class="fl-dim">Sent ${esc(when(r.sent))} · started ${esc(when(r.started))} · device ${esc(String(r.device || "").slice(-6))}</p><button class="fun-chip" data-rx="${i}">Remove these results</button></div></details>`).join("")}</div>
        <h3 class="fl-h">Items</h3><div class="te-list">${perItem}</div>
        <div class="te-bar"><button class="fun-chip" id="rsCsv">Share as a spreadsheet (CSV)</button></div></div>`;
      b.querySelectorAll("[data-rx]").forEach((x) => x.onclick = () => { if (!confirm("Remove these results?")) return; const r = G[+x.dataset.rx].r, all = allRes(); all[pk.id] = (all[pk.id] || []).filter((o) => o.fp !== r.fp); LS.set("fsm.classResults", all); packResults(pk); });
      $("rsCsv").onclick = () => { const q = (v) => `"${String(v).replace(/"/g, '""')}"`;
        const rows = [["Student", "Score %", "Right", "Questions", "Finished items"].concat(content.map(itemTitle), ["Flags", "Sent"]).map(q).join(",")].concat(G.map(({ r, g }) => [r.student, g.tot ? Math.round(100 * g.ok / g.tot) : 0, g.ok, g.tot, g.complete].concat(content.map((it) => `${g.prog[it.key].nOk}/${g.prog[it.key].n}`), [g.flags.join("; "), when(r.sent)]).map(q).join(",")));
        shareText(fileName((pk.title || "pack") + " results", ".csv"), rows.join("\n"), pk.title, "Share the results").catch(() => ctx.note("Could not share the spreadsheet")); };
    }
    L.packResults = packResults;

    // ---------- student: the Class tab
    const opened = {};   // pack id -> { body, log, q } once unsealed this session
    async function openPackData(id) {
      if (opened[id]) return opened[id];
      const rec = packIn().find((x) => x.id === id); if (!rec) throw new Error("This pack is not on this device");
      const body = await CP.openPack(rec.text), dev = CP.deviceId(LS), name = LS.get("fsm.studentName", "");
      let log = null, reset = false; const sealed = logsIn()[id];
      if (sealed) { try { log = await CP.openLog(body, sealed); if (!(await CP.verifyChain(log))) { log = null; reset = true; } } catch (e) { reset = true; } }
      if (!log) { log = CP.newLog(body, name, dev); if (reset) await CP.addEvent(log, "reset", null); }
      const o = opened[id] = { body, log, q: Promise.resolve() };
      if (reset) { await persistLog(id); ctx.note("Your saved progress for this pack was changed outside the app, so it starts again"); }
      return o;
    }
    async function persistLog(id) { const o = opened[id]; const t = await CP.sealLog(o.body, o.log), m = logsIn(); m[id] = t; LS.set("fsm.classLogs", m); }
    // events are chained in order, one at a time
    const logEv = (id, k, key, st, v) => { const o = opened[id]; if (!o) return Promise.resolve(); o.q = o.q.then(async () => { await CP.addEvent(o.log, k, key, st, v); await persistLog(id); }).catch(() => {}); return o.q; };
    L.flushLog = (id) => opened[id] ? opened[id].q : Promise.resolve();
    async function importPack(text) {
      let body; try { body = await CP.openPack(text); } catch (e) { ctx.note(e.message); return; }
      const a = packIn(), k = a.findIndex((x) => x.id === body.id), rec = { id: body.id, title: body.title, teacher: body.teacher, count: body.items.length, text, added: k >= 0 ? a[k].added : Date.now() };
      if (k >= 0) a[k] = rec; else a.push(rec); savePackIn(a); delete opened[body.id];
      ctx.note((k >= 0 ? "Updated: " : "Imported: ") + body.title); openPackPage(body.id);
    }
    L.importPack = importPack;
    L.hubClass = (g) => {
      g.className = "fun-learn";
      const list = packIn(), name = LS.get("fsm.studentName", "");
      g.innerHTML = `<div class="fe-field cp-name"><label for="cpName">Your name <span class="fe-help">your teacher sees it on your results</span></label><input id="cpName" value="${esc(name)}" placeholder="First and last name" autocomplete="name"></div>
        <div class="fun-grid"><button class="fun-card draw" id="cpImp"><div class="fc-art">⤓</div><b>Import a class pack</b><i>Open the pack file (.fspack.json) your teacher shared</i></button>
          ${list.map((r, i) => `<button class="fl-card c${i % 6} cp-card" data-cp="${esc(r.id)}"><div class="fc-art">⧉</div><b>${esc(r.title)}</b><i>${r.teacher ? "From " + esc(r.teacher) + " · " : ""}${plural(r.count, "item")}</i><span class="fl-meta" data-cpp="${esc(r.id)}">…</span></button>`).join("")}</div>
        ${list.length ? "" : `<div class="fl-dim te-empty">When your teacher shares a class pack, open it here. Your answers are saved as you go; send them back with “Send results to teacher”.</div>`}`;
      $("cpName").oninput = (e) => LS.set("fsm.studentName", e.target.value.trim());
      $("cpImp").onclick = () => pickFiles(false, ([t]) => { if (CP.isPackText(t)) importPack(t); else if (!routeFile(t)) ctx.note("That file is not a class pack"); });
      g.querySelectorAll("[data-cp]").forEach((c) => c.onclick = () => openPackPage(c.dataset.cp));
      list.forEach((r) => openPackData(r.id).then((o) => { const pr = CP.progress(o.body.items, o.log.events), n = o.body.items.filter((it) => pr[it.key].complete).length, el = g.querySelector(`[data-cpp="${CSS.escape(r.id)}"]`); if (el) el.textContent = `${n} of ${o.body.items.length} finished`; })
        .catch(() => { const el = g.querySelector(`[data-cpp="${CSS.escape(r.id)}"]`); if (el) el.textContent = "Cannot open this pack"; }));
    };
    async function openPackPage(id) {
      const b = page("Class pack", { label: "Class", fn: () => ctx.openHub("class") });
      b.innerHTML = `<div class="fl-dim te-empty">Opening…</div>`;
      let o; try { o = await openPackData(id); } catch (e) { b.innerHTML = `<div class="fl-dim te-empty">${esc(e.message)}</div>`; return; }
      const { body } = o, pr = CP.progress(body.items, o.log.events), re = () => openPackPage(id);
      const done = body.items.filter((it) => pr[it.key].complete).length;
      b.innerHTML = `<div class="te">
        <div class="te-hero"><b>${esc(body.title)}</b><span>${[body.teacher ? "From " + esc(body.teacher) + "." : "", body.note ? esc(body.note.trim()) + (/[.!?]$/.test(body.note.trim()) ? "" : ".") : "", body.hideSol ? "Hints and worked solutions are hidden: your answers are marked right or wrong." : ""].filter(Boolean).join(" ")}</span></div>
        <div class="fl-progress"><div style="width:${(100 * done / Math.max(1, body.items.length)).toFixed(1)}%"></div><span>${done} of ${body.items.length} finished</span></div>
        <div class="fl-plist">${body.items.map((it) => { const p = pr[it.key], cat = it.t === "lesson" ? it.lesson.cat : it.prob.cat;
          return `<button class="fl-prow" data-it="${esc(it.key)}"><span class="fl-ico c-${cat}">${ICON[cat] || "✦"}</span><span class="fl-pt"><b>${esc(itemTitle(it))}</b><i>${it.t === "lesson" ? "Lesson" : "Problem"} · ${CATN[cat] || ""}${p.n ? ` · ${p.nOk} of ${p.n} answered` : ""}</i></span><span class="fl-ok">${p.complete ? "✓" : "›"}</span></button>`; }).join("")}</div>
        <div class="te-bar"><button class="fun-chip" id="cpDel">Remove pack</button><button class="fun-chip go" id="cpSend">Send results to teacher</button></div></div>`;
      b.querySelectorAll("[data-it]").forEach((x) => x.onclick = () => {
        const it = body.items.find((y) => y.key === x.dataset.it); if (!it) return;
        logEv(id, "open", it.key);
        const log = (k, st, v) => logEv(id, k, it.key, st, v);
        if (it.t === "lesson") playLesson(it.lesson, 0, null, { back: { label: "Class pack", fn: re }, hideSol: body.hideSol, log });
        else { const b2 = page(it.prob.title || "Problem", { label: "Class pack", fn: re }); worksheet(b2, Object.assign({}, it.prob), { hideSol: body.hideSol, log: (k, v) => log(k, null, v) }); }
      });
      $("cpDel").onclick = () => { if (!confirm("Remove this pack and your saved answers? Send your results first if your teacher needs them.")) return; savePackIn(packIn().filter((x) => x.id !== id)); const m = logsIn(); delete m[id]; LS.set("fsm.classLogs", m); delete opened[id]; ctx.openHub("class"); };
      $("cpSend").onclick = () => sendResults(id);
    }
    L.openPackPage = openPackPage;
    async function sendResults(id) {
      let name = LS.get("fsm.studentName", "");
      if (!name) { name = (prompt("Your name, as your teacher will see it:") || "").trim(); if (!name) return; LS.set("fsm.studentName", name); }
      const o = await openPackData(id); await o.q;
      o.log.student = name;
      try { const text = await CP.sealResults(o.body, o.log, { app: FS.VERSION || "" }); await shareText(fileName(name + " " + o.body.title, ".fsresults.json"), text, o.body.title + " results", "Send results to your teacher"); }
      catch (e) { ctx.note("Could not make the results file"); }
    }
    L.sendResults = sendResults;

    /* ======================================================= lesson editor */
    const SNIP = [["a/b", T("\\frac{a}{b}")], ["√", "\\sqrt{x}"], ["x²", "^{2}"], ["x₁", "_{1}"], ["×", "\\times"], ["·", "\\cdot"], ["±", "\\pm"], ["≈", "\\approx"], ["→", "\\Rightarrow"], ["°", "^\\circ"],
      ["π", "\\pi"], ["Δ", "\\Delta"], ["σ", "\\sigma"], ["τ", "\\tau"], ["ρ", "\\rho"], ["μ", "\\mu"], ["θ", "\\theta"], ["ω", "\\omega"], ["γ", "\\gamma"], ["ν", "\\nu"], ["ε", "\\varepsilon"], ["Σ", "\\sum"], ["∫", "\\int"],
      ["unit", "\\ \\mathrm{m/s}"], ["text", "\\text{ }"], ["( )", "\\left( \\right)"], ["10ⁿ", "\\times10^{3}"]];
    function T(s) { return s; }
    // a text or LaTeX field with a snippet bar (shown while focused) and a live preview
    function mathField(label, value, opt) {
      opt = opt || {}; const id = "mf" + Math.random().toString(36).slice(2, 8);
      return { id, html: `<div class="fe-field mf ${opt.tex ? "tex" : ""}" data-mf="${id}"><label>${esc(label)}${opt.help ? `<span class="fe-help">${esc(opt.help)}</span>` : ""}</label>
        <div class="fe-snips">${opt.tex ? "" : `<button type="button" data-wrap="$">$ math $</button><button type="button" data-wrap="$$">$$ display $$</button><button type="button" data-wrap="**">bold</button>`}${SNIP.map(([l, s], k) => `<button type="button" data-sn="${k}">${esc(l)}</button>`).join("")}</div>
        ${opt.rows > 1 ? `<textarea id="${id}" rows="${opt.rows}" placeholder="${esc(opt.ph || "")}">${esc(value || "")}</textarea>` : `<input id="${id}" value="${esc(value || "")}" placeholder="${esc(opt.ph || "")}" autocomplete="off" autocapitalize="off" spellcheck="false">`}
        <div class="fe-prev" id="${id}_p"></div></div>`, opt };
    }
    function bindMath(host, f, onchange) {
      const inp = host.querySelector("#" + f.id), prev = host.querySelector("#" + f.id + "_p"), box = host.querySelector(`[data-mf="${f.id}"]`);
      const upd = () => { const v = inp.value; if (f.opt.tex) { const err = v.trim() ? FS.texError(v) : null; prev.innerHTML = err ? `<span class="fe-err">⚠ ${esc(err)}</span>` : (v.trim() ? X(v, !!f.opt.display) : ""); }
        else { const n = (v.replace(/\$\$/g, "").match(/\$/g) || []).length; prev.innerHTML = v.trim() ? (n % 2 ? `<span class="fe-err">⚠ A $ is missing: math goes between two $ signs</span>` : M(v)) : ""; } onchange(v); };
      inp.oninput = upd;
      const insert = (pre, post) => { const a = inp.selectionStart ?? inp.value.length, b = inp.selectionEnd ?? a, v = inp.value, sel = v.slice(a, b); inp.value = v.slice(0, a) + pre + sel + post + v.slice(b); const c = a + pre.length + sel.length; inp.focus(); inp.setSelectionRange(c, c); upd(); };
      box.querySelectorAll("[data-sn]").forEach((bt) => { bt.onmousedown = (e) => e.preventDefault(); bt.onclick = () => { let s = SNIP[+bt.dataset.sn][1]; if (!f.opt.tex) { const before = inp.value.slice(0, inp.selectionStart ?? 0).replace(/\$\$/g, ""); if ((before.match(/\$/g) || []).length % 2 === 0) s = "$" + s + "$"; } insert(s, ""); }; });
      box.querySelectorAll("[data-wrap]").forEach((bt) => { bt.onmousedown = (e) => e.preventDefault(); bt.onclick = () => insert(bt.dataset.wrap, bt.dataset.wrap); });
      upd();
    }
    const txt = (label, value, ph, attrs) => `<div class="fe-field"><label>${esc(label)}</label><input ${attrs || ""} value="${esc(value == null ? "" : value)}" placeholder="${esc(ph || "")}"></div>`;

    // rows of small LaTeX/text inputs with previews; cols: [label, isTex, placeholder]
    function rowsEditor(host, get, cols, changed) {
      const rows = get();
      host.innerHTML = rows.map((r, i) => `<div class="fe-row">${cols.map(([l, tex, ph], j) => `<div class="fe-cell"><input data-r="${i}" data-c="${j}" value="${esc(r[j] || "")}" placeholder="${esc(ph)}" aria-label="${esc(l)}" autocapitalize="off" spellcheck="false"><div class="fe-cp" id="${host.id}_${i}_${j}"></div></div>`).join("")}<button class="fe-x" data-x="${i}" aria-label="Remove row">✕</button></div>`).join("") || `<div class="fl-dim">None yet.</div>`;
      const pv = (i, j) => { const v = rows[i][j] || "", o = $(`${host.id}_${i}_${j}`); if (!o) return; if (!v.trim()) { o.innerHTML = ""; return; } if (cols[j][1]) { const e = FS.texError(v); o.innerHTML = e ? `<span class="fe-err">⚠</span>` : X(v); } else o.innerHTML = M(v); };
      rows.forEach((r, i) => cols.forEach((c, j) => pv(i, j)));
      host.querySelectorAll("input").forEach((x) => x.oninput = () => { rows[+x.dataset.r][+x.dataset.c] = x.value; pv(+x.dataset.r, +x.dataset.c); changed(); });
      host.querySelectorAll("[data-x]").forEach((x) => x.onclick = () => { rows.splice(+x.dataset.x, 1); changed(); rowsEditor(host, get, cols, changed); });
    }
    // opts.problemOnly: edit a teacher's standalone problem (lesson = a one-step wrapper); opts.save(lesson) stores it
    function editLesson(lesson, isNew, exit, opts) {
      opts = opts || {}; const po = !!opts.problemOnly;
      let dirty = isNew && (!exit || po);
      const save = po ? () => { const P = lesson.steps[0].solution; lesson.title = P.title; opts.save(lesson); dirty = false; ctx.note("Problem saved"); } : () => { const a = mine(), k = a.findIndex((x) => x.id === lesson.id); lesson.mine = true; if (k >= 0) a[k] = lesson; else a.push(lesson); saveMine(a); dirty = false; ctx.note("Lesson saved"); };
      const leave = () => { if (exit) { exit(); return; } if (dirty && !confirm("Leave without saving your changes?")) return; ctx.openHub(); };
      const render = () => {
        const b = page(isNew ? "New lesson" : "Edit lesson", { label: exit ? "Simple editor" : "Lessons", fn: leave }, `<button class="fun-pill" id="fePrev">Preview ▶</button><button class="fun-pill go" id="feSave">Save</button>`);
        const steps = lesson.steps, last = steps.length - 1;
        b.innerHTML = `<div class="fe">
          <section class="fe-sec"><h4>1 · About the lesson</h4>${txt("Title", lesson.title, "e.g. Why pipes burst", 'id="feTitle"')}
            <div class="fe-field"><label>Topic</label><div class="fun-row l">${Object.entries(CATN).map(([k, l]) => `<button class="fun-chip ${lesson.cat === k ? "on" : ""}" data-cat="${k}">${l}</button>`).join("")}</div></div>
            <div class="fe-field"><label>Level</label><div class="fun-row l">${Object.entries(LEVN).map(([k, l]) => `<button class="fun-chip ${lesson.level === k ? "on" : ""}" data-lev="${k}">${l}</button>`).join("")}</div></div>
            ${txt("One-line summary", lesson.summary, "Shown on the lesson card", 'id="feSum"')}</section>
          <section class="fe-sec"><h4>2 · Steps <span class="fe-help">tap a step to edit it</span></h4><div class="fe-steps">
            ${steps.map((s, k) => `<div class="fe-step ${s.solution ? "sol" : ""}" data-k="${k}"><span class="fe-n">${k + 1}</span><span class="fe-st"><b>${esc(s.title || (s.solution ? "Solution" : "Untitled step"))}</b><i>${s.solution ? (s.solution.problem ? "Worked problem from the bank: " + esc((probById(s.solution.problem) || {}).title || s.solution.problem) : "Your worked solution") : esc(animName(s.anim)) + (s.check && s.check.q ? " · quick check" : "") + (s.formula && s.formula.tex ? " · formula" : "")}</i></span>
              ${s.solution ? "" : `<span class="fe-sb"><button data-up="${k}" ${k ? "" : "disabled"} aria-label="Move up">▲</button><button data-dn="${k}" ${k < last - 1 ? "" : "disabled"} aria-label="Move down">▼</button><button data-cp="${k}" aria-label="Duplicate">⧉</button><button data-rm="${k}" aria-label="Delete">✕</button></span>`}</div>`).join("")}
            </div><button class="fun-chip fe-add" id="feAdd">+ Add a step</button></section>
          <section class="fe-sec fe-tipbox"><b>Writing math:</b> put LaTeX between dollar signs, e.g. <code>$\\sigma = F/A$</code> → ${X("\\sigma = F/A")}. Use <code>$$ … $$</code> for a formula on its own line. The buttons above each box insert symbols for you, and the preview shows exactly what students will see.</section></div>`;
        $("feTitle").oninput = (e) => { lesson.title = e.target.value; dirty = true; };
        $("feSum").oninput = (e) => { lesson.summary = e.target.value; dirty = true; };
        b.querySelectorAll("[data-cat]").forEach((x) => x.onclick = () => { lesson.cat = x.dataset.cat; dirty = true; render(); });
        b.querySelectorAll("[data-lev]").forEach((x) => x.onclick = () => { lesson.level = x.dataset.lev; dirty = true; render(); });
        b.querySelectorAll(".fe-step").forEach((x) => x.onclick = (ev) => { if (ev.target.closest("button")) return; const k = +x.dataset.k; if (steps[k].solution) editSolution(k); else editStep(k); });
        b.querySelectorAll("[data-up]").forEach((x) => x.onclick = () => { const k = +x.dataset.up; [steps[k - 1], steps[k]] = [steps[k], steps[k - 1]]; dirty = true; render(); });
        b.querySelectorAll("[data-dn]").forEach((x) => x.onclick = () => { const k = +x.dataset.dn; [steps[k + 1], steps[k]] = [steps[k], steps[k + 1]]; dirty = true; render(); });
        b.querySelectorAll("[data-cp]").forEach((x) => x.onclick = () => { const k = +x.dataset.cp; steps.splice(k + 1, 0, clone(steps[k])); dirty = true; render(); });
        b.querySelectorAll("[data-rm]").forEach((x) => x.onclick = () => { if (steps.length <= 2) { ctx.note("A lesson needs at least one step before the solution"); return; } if (!confirm("Delete this step?")) return; steps.splice(+x.dataset.rm, 1); dirty = true; render(); });
        $("feAdd").onclick = () => { const prev = steps[last - 1], type = prev && prev.anim && FS.LESSON_ANIMS[prev.anim.type] ? prev.anim.type : Object.keys(FS.LESSON_ANIMS).find((k) => FS.LESSON_ANIMS[k].cat === lesson.cat);
          steps.splice(last, 0, { title: "New step", text: "", anim: { type, params: FS.animDefaults(type), slider: FS.LESSON_ANIMS[type].params[0].k } }); dirty = true; editStep(last); };
        $("feSave").onclick = save;
        $("fePrev").onclick = () => playLesson(clone(lesson), 0, render);
      };
      // ---------- one step
      function editStep(k) {
        const s = lesson.steps[k]; s.anim = s.anim || { type: "none", params: {}, slider: null };
        const b = page(`Step ${k + 1}`, { label: "All steps", fn: render }, `<button class="fun-pill" id="fePrev">Preview ▶</button>`);
        const fText = mathField("Explanation", s.text, { rows: 5, ph: "What should students notice? Inline math: $F = m a$" });
        const fTex = mathField("Formula (LaTeX)", s.formula && s.formula.tex, { tex: true, display: true, ph: "e.g. \\sigma_h = \\frac{p r}{t}" });
        syncAuto(s, s.check); const cAuto = autoOpts([["anim", s.anim, ""]]);
        const fQ = mathField("Question", s.check && s.check.q, { rows: 2, ph: "e.g. Find $\\sigma_h$ in MPa when $p = 4$ MPa." });
        const isSim = s.anim.type === "sim", isCus = s.anim.type === "custom", A = isSim || isCus ? null : FS.LESSON_ANIMS[s.anim.type], AS = isSim || isCus ? FS.animOf(s.anim) : null;
        b.innerHTML = `<div class="fe">
          <section class="fe-sec">${txt("Step title", s.title, "", 'id="feST"')}${fText.html}</section>
          <section class="fe-sec"><h4>Animation</h4><div class="fe-simrow"><button class="fun-chip ${isSim ? "on" : ""}" id="feSim">${isSim ? "Edit the simulation…" : "＋ Simulation result…"}</button><span class="fl-dim">Solve a study, label it and set the answer it shows.</span></div><div class="fe-simrow"><button class="fun-chip ${isCus ? "on" : ""}" id="feCus">${isCus ? "Edit my animation…" : "＋ My own animation…"}</button><span class="fl-dim">Draw shapes on a timeline, add springs, pendulums, pulleys, waves…</span></div>${AS ? `<div class="fe-live"><canvas id="feCvS"></canvas><div class="fl-readout" id="feRoS"></div></div>` : ""}<div class="fe-anims" id="feAnims">${[["none", { name: "No animation", cat: "" }]].concat(Object.entries(FS.LESSON_ANIMS)).map(([key, a]) => `<button class="fe-anim ${s.anim.type === key ? "on" : ""}" data-an="${key}">${key === "none" ? `<div class="fe-thumb none">—</div>` : `<canvas class="fe-thumb" data-th="${key}" width="160" height="100"></canvas>`}<span>${esc(a.name)}</span></button>`).join("")}</div>
            ${A ? `<div class="fe-live"><canvas id="feCv"></canvas><div class="fl-readout" id="feRo"></div></div>
              <div class="fe-params"><label class="fe-sub">Starting values</label>${A.params.map((p) => `<div class="fl-slider"><label>${esc(p.label)}</label><input type="range" data-pk="${p.k}" min="${p.min}" max="${p.max}" step="${p.step}" value="${s.anim.params[p.k] ?? p.def}"><output id="fePv_${p.k}"></output></div>`).join("")}</div>
              <div class="fe-field"><label>Sliders for students <span class="fe-help">tick the values students may change, then set each range</span></label>${slPickHTML(s.anim, A, "s")}</div>` : ""}</section>
          <section class="fe-sec"><h4>Formula <span class="fe-help">optional</span></h4>${fTex.html}<label class="fe-sub">Variables: what each symbol means</label><div id="feVars"></div><button class="fun-chip fe-add" id="feVarAdd">+ Add a variable</button></section>
          <section class="fe-sec"><h4>Data table <span class="fe-help">optional: material properties, constants…</span></h4><div id="feTab"></div><button class="fun-chip fe-add" id="feTabAdd">+ Add a row</button></section>
          <section class="fe-sec"><h4>Quick check <span class="fe-help">optional</span></h4>${fQ.html}${autoHTML(cAuto, s.check && s.check.auto, 'id="feCAuto"')}<div class="fe-grid3">${txt("Answer", s.check && s.check.answer, "number", 'id="feCA" inputmode="decimal"')}${txt("Unit", s.check && s.check.unit, "e.g. MPa", 'id="feCU"')}${txt("Tolerance %", s.check ? +((s.check.tol || 0.02) * 100).toFixed(2) : 2, "", 'id="feCT" inputmode="decimal"')}</div></section></div>`;
        $("feST").oninput = (e) => { s.title = e.target.value; dirty = true; };
        bindMath(b, fText, (v) => { s.text = v; dirty = true; });
        bindMath(b, fTex, (v) => { s.formula = s.formula || { tex: "", vars: [] }; s.formula.tex = v; dirty = true; });
        bindMath(b, fQ, (v) => { s.check = s.check || { q: "", answer: 0, unit: "", tol: 0.02 }; s.check.q = v; dirty = true; });
        const num = (id, f) => { $(id).oninput = (e) => { s.check = s.check || { q: "", answer: 0, unit: "", tol: 0.02 }; f(e.target.value); dirty = true; }; };
        if ($("feCAuto")) $("feCAuto").onchange = (e) => { s.check = s.check || { q: "", answer: 0, unit: "", tol: 0.02 }; pickAuto(s, s.check, e.target.value, cAuto); dirty = true; $("feCA").value = s.check.answer; $("feCU").value = s.check.unit || ""; };
        num("feCA", (v) => { s.check.answer = FS.parseAnswer(v); delete s.check.auto; if ($("feCAuto")) $("feCAuto").value = ""; }); num("feCU", (v) => { s.check.unit = v; }); num("feCT", (v) => { s.check.tol = Math.max(0.001, (FS.parseAnswer(v) || 2) / 100); });
        // animation picker with thumbnails
        b.querySelectorAll("[data-th]").forEach((c) => { const a = FS.LESSON_ANIMS[c.dataset.th], g = c.getContext("2d"); try { a.draw(g, 160, 100, 1.2, FS.animDefaults(c.dataset.th)); } catch (e) { /* thumbnail only */ } });
        b.querySelectorAll("[data-an]").forEach((x) => x.onclick = () => { const t = x.dataset.an; if (t === s.anim.type) return; s.anim = t === "none" ? { type: "none", params: {}, slider: null } : { type: t, params: FS.animDefaults(t), slider: FS.LESSON_ANIMS[t].params[0].k }; dirty = true; editStep(k); });
        $("feSim").onclick = () => editSim(s.anim, (sp) => { if (sp) { s.anim = sp; dirty = true; } editStep(k); });
        $("feCus").onclick = () => editCustom(s.anim, (sp) => { if (sp) { s.anim = sp; dirty = true; } editStep(k); });
        if (AS) runAnim($("feCvS").parentNode, s.anim);
        if (A) {
          const P = s.anim.params, cv = $("feCv"), g = cv.getContext("2d"), t0 = performance.now();
          const ro = () => { $("feRo").innerHTML = X(A.readout(Object.assign(FS.animDefaults(s.anim.type), P)), true); A.params.forEach((p) => { const o = $("fePv_" + p.k); if (o) o.textContent = `${+(+(P[p.k] ?? p.def)).toFixed(4)} ${p.unit || ""}`; }); };
          b.querySelectorAll("[data-pk]").forEach((r) => r.oninput = () => { P[r.dataset.pk] = +r.value; dirty = true; ro(); });
          bindSlPick(b, () => s.anim, () => { dirty = true; const y = $("flBody").scrollTop; editStep(k); $("flBody").scrollTop = y; });
          ro();
          const frame = (now) => { const r = cv.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1), W = Math.max(10, r.width), Hh = Math.max(10, r.height);
            if (cv.width !== Math.round(W * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(Hh * dpr); } g.setTransform(dpr, 0, 0, dpr, 0, 0);
            try { A.draw(g, W, Hh, (now - t0) / 1000, Object.assign(FS.animDefaults(s.anim.type), P)); } catch (e) { /* ignore */ } if (root.contains(cv)) L.raf = requestAnimationFrame(frame); };
          L.raf = requestAnimationFrame(frame);
        }
        // variables and data rows
        rowsEditor($("feVars"), () => (s.formula = s.formula || { tex: "", vars: [] }).vars, [["Symbol (LaTeX)", true, "\\sigma_h"], ["Meaning", false, "hoop stress"], ["Unit (LaTeX)", true, "\\mathrm{MPa}"]], () => { dirty = true; });
        $("feVarAdd").onclick = () => { (s.formula = s.formula || { tex: "", vars: [] }).vars.push(["", "", ""]); dirty = true; editStepKeep(); };
        rowsEditor($("feTab"), () => (s.table = s.table || []), [["Quantity", false, "Young's modulus"], ["Symbol", true, "E"], ["Value (LaTeX)", true, "200"], ["Unit", true, "\\mathrm{GPa}"]], () => { dirty = true; });
        $("feTabAdd").onclick = () => { (s.table = s.table || []).push(["", "", "", ""]); dirty = true; editStepKeep(); };
        function editStepKeep() { const y = $("flBody").scrollTop; editStep(k); $("flBody").scrollTop = y; }
        $("fePrev").onclick = () => playLesson(clone(lesson), k, () => editStep(k));
      }
      // ---------- the final solution step
      function editSolution(k) {
        const s = lesson.steps[k];
        const b = po ? page(isNew ? "New problem" : "Edit problem", { label: "Teachers", fn: () => { if (dirty && !confirm("Leave without saving your changes?")) return; exit(); } }, `<button class="fun-pill" id="fePrev">Preview ▶</button><button class="fun-pill go" id="feSave">Save</button>`)
          : page("Solution step", { label: "All steps", fn: render }, `<button class="fun-pill" id="fePrev">Preview ▶</button>`);
        const useBank = !!s.solution.problem;
        if (useBank) {
          const lv = lesson.level;
          b.innerHTML = `<div class="fe"><section class="fe-sec"><h4>How should the lesson end?</h4><div class="fun-row l"><button class="fun-chip on">A problem from the bank</button><button class="fun-chip" id="feOwn">Write my own problem</button></div></section>
            <section class="fe-sec">${txt("Step title", s.title, "Solution", 'id="feST"')}<label class="fe-sub">Choose a problem</label><div class="fl-plist">${probs().filter((p) => p.cat === lesson.cat).sort((a, c) => (a.level === lv ? 0 : 1) - (c.level === lv ? 0 : 1)).map((p) => `<button class="fl-prow ${s.solution.problem === p.id ? "on" : ""}" data-pp="${p.id}"><span class="fl-ico c-${p.cat}">${ICON[p.cat]}</span><span class="fl-pt"><b>${esc(p.title)}</b><i>${LEVN[p.level]}</i></span><span class="fl-ok">${s.solution.problem === p.id ? "✓" : ""}</span></button>`).join("")}</div></section></div>`;
          b.querySelectorAll("[data-pp]").forEach((x) => x.onclick = () => { s.solution = { problem: x.dataset.pp }; dirty = true; editSolution(k); });
          $("feOwn").onclick = () => { const p = probById(s.solution.problem); s.solution = p ? Object.assign(clone(p), { fromBank: p.id }) : FS.newLesson().steps[1].solution; delete s.solution.id; dirty = true; editSolution(k); };
        } else {
          const P = s.solution; P.given = P.given || []; P.formulas = P.formulas || []; P.steps = P.steps || [];
          syncAuto(P, P); const pAuto = autoOpts([["anim", P.anim, "Statement: "], ["solAnim", P.solAnim, "Solution: "]]);
          const fStory = mathField("The problem (story)", P.story, { rows: 4, ph: "A gas cylinder of radius $r = 0.15$ m holds…" });
          const fAsk = mathField("What students must find", P.ask, { rows: 2, ph: "the hoop stress $\\sigma_h$ in MPa" });
          const fRes = mathField("Final result (LaTeX)", P.result, { tex: true, display: true, ph: "\\sigma_h = 50\\ \\mathrm{MPa}" });
          const fExp = mathField("Why it works (optional)", P.explain, { rows: 3, ph: "Explain the physics behind the answer" });
          const groups = FS.PROBLEM_GROUPS || ["Geometry", "Conditions", "Loads", "Material properties", "Constants"];
          b.innerHTML = `<div class="fe">${po ? `<section class="fe-sec">${txt("Problem title", P.title, "e.g. Scuba tank", 'id="fePT"')}
              <div class="fe-field"><label>Topic</label><div class="fun-row l">${Object.entries(CATN).map(([c, l]) => `<button class="fun-chip ${P.cat === c ? "on" : ""}" data-pcat="${c}">${l}</button>`).join("")}</div></div>
              <div class="fe-field"><label>Level</label><div class="fun-row l">${Object.entries(LEVN).map(([c, l]) => `<button class="fun-chip ${P.level === c ? "on" : ""}" data-plev="${c}">${l}</button>`).join("")}</div></div>${fStory.html}</section>`
            : `<section class="fe-sec"><h4>How should the lesson end?</h4><div class="fun-row l"><button class="fun-chip" id="feBank">A problem from the bank</button><button class="fun-chip on">Write my own problem</button></div></section>
            <section class="fe-sec">${txt("Step title", s.title, "Solution", 'id="feST"')}${txt("Problem title", P.title, "e.g. Scuba tank", 'id="fePT"')}${fStory.html}</section>`}
            <section class="fe-sec"><h4>Pictures <span class="fe-help">optional: an animation or a simulation result, live for students</span></h4><div class="te-grid2">
              <div class="fe-field"><label>With the problem statement</label><select id="fePA">${animChoice(P.anim)}</select></div>
              <div class="fe-field"><label>With the solution (a check)</label><select id="fePS">${animChoice(P.solAnim)}</select></div></div>
              <div class="te-grid2">${animHTML(P.anim, "fePAv", "mini")}${animHTML(P.solAnim, "fePSv", "mini")}</div>
              <div class="te-grid2">${["anim", "solAnim"].map((key) => { const an = P[key], A = an && FS.LESSON_ANIMS[an.type]; return A ? `<div class="fe-field"><label>Sliders for students</label>${slPickHTML(an, A, key)}</div>` : "<div></div>"; }).join("")}</div></section>
            <section class="fe-sec"><h4>Given data <span class="fe-help">everything needed to solve it: geometry, loads, material properties, constants</span></h4><div id="feGiven"></div><button class="fun-chip fe-add" id="feGAdd">+ Add a row</button></section>
            <section class="fe-sec"><h4>The question</h4>${fAsk.html}${autoHTML(pAuto, P.auto, 'id="feAuto"')}<div class="fe-grid3">${txt("Answer", P.answer, "number", 'id="feA" inputmode="decimal"')}${txt("Unit", P.unit, "e.g. MPa", 'id="feU"')}${txt("Tolerance %", +((P.tol || 0.02) * 100).toFixed(2), "", 'id="feT" inputmode="decimal"')}</div></section>
            <section class="fe-sec"><h4>Formulas used</h4><div id="feForms"></div><button class="fun-chip fe-add" id="feFAdd">+ Add a formula</button></section>
            <section class="fe-sec"><h4>Worked solution, step by step</h4><div id="feWork"></div><button class="fun-chip fe-add" id="feWAdd">+ Add a working step</button></section>
            <section class="fe-sec">${fRes.html}${fExp.html}</section></div>`;
          bindMath(b, fStory, (v) => { P.story = v; dirty = true; }); bindMath(b, fAsk, (v) => { P.ask = v; dirty = true; }); bindMath(b, fRes, (v) => { P.result = v; dirty = true; }); bindMath(b, fExp, (v) => { P.explain = v; dirty = true; });
          $("fePT").oninput = (e) => { P.title = e.target.value; dirty = true; };
          const pick = (key, x) => { const t = x.value;
            if (t === "sim") { editSim(P[key], (sp) => { if (sp) { P[key] = sp; dirty = true; } keep(); }); return; }
            if (t === "custom") { editCustom(P[key], (sp) => { if (sp) { P[key] = sp; dirty = true; } keep(); }); return; }
            if (t === "none") delete P[key]; else P[key] = { type: t, params: FS.animDefaults(t), slider: FS.LESSON_ANIMS[t].params[0].k };
            dirty = true; keep(); };
          $("fePA").onchange = () => pick("anim", $("fePA")); $("fePS").onchange = () => pick("solAnim", $("fePS"));
          runAnim($("fePAv"), P.anim); runAnim($("fePSv"), P.solAnim);
          bindSlPick(b, (key) => P[key], () => { dirty = true; keep(); });
          $("feA").oninput = (e) => { P.answer = FS.parseAnswer(e.target.value); delete P.auto; if ($("feAuto")) $("feAuto").value = ""; dirty = true; };
          if ($("feAuto")) $("feAuto").onchange = (e) => { pickAuto(P, P, e.target.value, pAuto); $("feA").value = P.answer; $("feU").value = P.unit || ""; dirty = true; }; $("feU").oninput = (e) => { P.unit = e.target.value; dirty = true; }; $("feT").oninput = (e) => { P.tol = Math.max(0.001, (FS.parseAnswer(e.target.value) || 2) / 100); dirty = true; };
          b.querySelectorAll("[data-pcat]").forEach((x) => x.onclick = () => { P.cat = lesson.cat = x.dataset.pcat; dirty = true; keep(); });
          b.querySelectorAll("[data-plev]").forEach((x) => x.onclick = () => { P.level = lesson.level = x.dataset.plev; dirty = true; keep(); });
          if ($("feBank")) $("feBank").onclick = () => { if (!confirm("Replace your problem with one from the bank?")) return; const p = probs().find((x) => x.cat === lesson.cat); s.solution = { problem: (p || probs()[0]).id }; dirty = true; editSolution(k); };
          const keep = () => { const y = $("flBody").scrollTop; editSolution(k); $("flBody").scrollTop = y; };
          // given rows: group chips + 4 inputs
          const gHost = $("feGiven");
          gHost.innerHTML = P.given.map((r, i) => `<div class="fe-gr"><select data-gi="${i}">${groups.concat(groups.includes(r[0]) ? [] : [r[0]]).map((gname) => `<option ${gname === r[0] ? "selected" : ""}>${esc(gname)}</option>`).join("")}</select><div class="fe-row" id="feGR${i}"></div></div>`).join("") || `<div class="fl-dim">None yet.</div>`;
          P.given.forEach((r, i) => { const h = $("feGR" + i); h.id = "feGR" + i; const proxy = [r.slice(1)];
            rowsEditor(h, () => proxy, [["Quantity", false, "Wall thickness"], ["Symbol", true, "t"], ["Value", true, "3"], ["Unit", true, "\\mathrm{mm}"]], () => { r.splice(1, 4, ...(proxy[0] || ["", "", "", ""])); if (!proxy.length) { P.given.splice(i, 1); keep(); } dirty = true; }); });
          gHost.querySelectorAll("[data-gi]").forEach((x) => x.onchange = () => { P.given[+x.dataset.gi][0] = x.value; dirty = true; });
          $("feGAdd").onclick = () => { P.given.push([groups[0], "", "", "", ""]); dirty = true; keep(); };
          // formulas
          const fh = $("feForms");
          fh.innerHTML = P.formulas.map((f, i) => `<div class="fe-form"><div class="fe-row1">${txt("Name", f.name, "e.g. Hoop stress", `data-fn="${i}"`)}<button class="fe-x" data-fx="${i}" aria-label="Remove formula">✕</button></div><div id="feFT${i}"></div><label class="fe-sub">Variables</label><div id="feFV${i}"></div><button class="fun-chip fe-add" data-fva="${i}">+ Add a variable</button></div>`).join("") || `<div class="fl-dim">None yet.</div>`;
          P.formulas.forEach((f, i) => { const mf = mathField("Formula (LaTeX)", f.tex, { tex: true, display: true, ph: "\\sigma_h = \\frac{p r}{t}" }); $("feFT" + i).innerHTML = mf.html; bindMath(fh, mf, (v) => { f.tex = v; dirty = true; });
            f.vars = f.vars || []; rowsEditor($("feFV" + i), () => f.vars, [["Symbol", true, "p"], ["Meaning", false, "internal pressure"], ["Unit", true, "\\mathrm{MPa}"]], () => { dirty = true; }); });
          fh.querySelectorAll("[data-fn]").forEach((x) => x.oninput = () => { P.formulas[+x.dataset.fn].name = x.value; dirty = true; });
          fh.querySelectorAll("[data-fx]").forEach((x) => x.onclick = () => { P.formulas.splice(+x.dataset.fx, 1); dirty = true; keep(); });
          fh.querySelectorAll("[data-fva]").forEach((x) => x.onclick = () => { P.formulas[+x.dataset.fva].vars.push(["", "", ""]); dirty = true; keep(); });
          $("feFAdd").onclick = () => { P.formulas.push({ name: "", tex: "", vars: [] }); dirty = true; keep(); };
          // working steps
          const wh = $("feWork");
          wh.innerHTML = P.steps.map((w, i) => `<div class="fe-work"><span class="fe-n">${i + 1}</span><div id="feW${i}"></div><span class="fe-sb v"><button data-wu="${i}" ${i ? "" : "disabled"}>▲</button><button data-wx="${i}">✕</button></span></div>`).join("") || `<div class="fl-dim">None yet.</div>`;
          P.steps.forEach((w, i) => { const mf = mathField(`Step ${i + 1}`, w, { rows: 2, ph: "Substitute: $\\sigma_h = \\frac{(2)(50)}{2} = 50$ MPa" }); $("feW" + i).innerHTML = mf.html; bindMath(wh, mf, (v) => { P.steps[i] = v; dirty = true; }); });
          wh.querySelectorAll("[data-wu]").forEach((x) => x.onclick = () => { const i = +x.dataset.wu; [P.steps[i - 1], P.steps[i]] = [P.steps[i], P.steps[i - 1]]; dirty = true; keep(); });
          wh.querySelectorAll("[data-wx]").forEach((x) => x.onclick = () => { P.steps.splice(+x.dataset.wx, 1); dirty = true; keep(); });
          $("feWAdd").onclick = () => { P.steps.push(""); dirty = true; keep(); };
        }
        if ($("feST")) $("feST").oninput = (e) => { s.title = e.target.value; dirty = true; };
        if (po) { $("feSave").onclick = save; $("fePrev").onclick = () => { const P = s.solution, b2 = page("Preview: " + (P.title || "Untitled"), { label: "Editor", fn: () => editSolution(k) }); worksheet(b2, clone(P)); }; }
        else $("fePrev").onclick = () => playLesson(clone(lesson), k, () => editSolution(k));
      }
      if (po) editSolution(0); else render();
    }
    L.editLesson = editLesson;
    /* ======================================================= teachers: templates, one-page builder, printable handout */
    // a ready lesson per topic: an idea step, a formula step, a worked "try it" step and a problem from the bank
    const TEMPLATES = {
      flow: { title: "Flow through a narrowing pipe", summary: "Continuity: what goes in must come out", a1: "pipe", a2: "venturi",
        t1: "Water fills the pipe completely. Every second the same volume passes every cross-section, so where the pipe narrows the water **must** speed up.",
        t2: "The volume flow rate $Q = A\\,v$ is the same at every section of the pipe.",
        f: "A_1 v_1 = A_2 v_2", vars: [["A_1, A_2", "cross-section areas", "\\mathrm{m^2}"], ["v_1, v_2", "mean flow speeds", "\\mathrm{m/s}"]],
        q: "Water flows at $v_1 = 2$ m/s in a pipe of diameter 4 cm that narrows to 2 cm. Find $v_2$.", ans: 8, unit: "m/s" },
      struct: { title: "Stress in a pressure vessel", summary: "Hoop stress in a thin-walled tank", a1: "vessel", a2: "vesselcut",
        t1: "Pressure pushes the wall of a tank outwards in every direction. The wall resists by stretching around its circumference: this is the **hoop stress**.",
        t2: "Cut the tank in half: the pressure force on the cut must be carried by the two wall sections.",
        f: "\\sigma_h = \\frac{p\\,r}{t}", vars: [["\\sigma_h", "hoop stress", "\\mathrm{MPa}"], ["p", "internal pressure", "\\mathrm{MPa}"], ["r", "mean radius", "\\mathrm{m}"], ["t", "wall thickness", "\\mathrm{m}"]],
        q: "A tank of radius $r = 0.5$ m with a 10 mm wall holds $p = 2$ MPa. Find $\\sigma_h$.", ans: 100, unit: "MPa" },
      mag: { title: "The magnetic field of a wire", summary: "Current makes a magnetic field", a1: "wirefield", a2: "solenoid",
        t1: "An electric current makes a magnetic field that circles around the wire. The field gets weaker the further you go from the wire.",
        t2: "Wind the wire into a coil and the fields of the turns add up inside it.",
        f: "B = \\frac{\\mu_0 I}{2\\pi r}", vars: [["B", "magnetic flux density", "\\mathrm{T}"], ["\\mu_0", "permeability of free space, $4\\pi\\times10^{-7}$", "\\mathrm{T\\,m/A}"], ["I", "current", "\\mathrm{A}"], ["r", "distance from the wire", "\\mathrm{m}"]],
        q: "A wire carries $I = 10$ A. Find $B$ at $r = 2$ cm, in mT.", ans: 0.1, unit: "mT" },
      gas: { title: "Faster than sound", summary: "Mach cones and the Mach angle", a1: "machcone", a2: "oblique",
        t1: "A body moving faster than sound outruns its own pressure waves. The waves pile up on a cone: the **Mach cone**.",
        t2: "The faster the body, the narrower the cone. The half-angle of the cone is the Mach angle $\\mu$.",
        f: "\\sin\\mu = \\frac{1}{M}", vars: [["\\mu", "Mach angle", "^\\circ"], ["M", "Mach number, speed divided by the speed of sound", ""]],
        q: "A jet flies at Mach 2. Find the Mach angle $\\mu$ in degrees.", ans: 30, unit: "°"  },
      mech: { title: "Momentum in a collision", summary: "What is kept when two bodies hit", a1: "ramp", a2: "gliders",
        t1: "A force changes how a body moves: on a ramp, gravity pulls the crate down the slope and friction holds it back. The net force sets the acceleration.",
        t2: "When two bodies collide, the forces between them are equal and opposite, so the total momentum $m v$ is the same before and after.",
        f: "m_1 u_1 + m_2 u_2 = m_1 v_1 + m_2 v_2", vars: [["m_1, m_2", "masses", "\\mathrm{kg}"], ["u_1, u_2", "speeds before", "\\mathrm{m/s}"], ["v_1, v_2", "speeds after", "\\mathrm{m/s}"]],
        q: "A 2 kg glider at 3 m/s hits and sticks to a resting 1 kg glider. Find their common speed.", ans: 2, unit: "m/s" },
      statics: { title: "Balancing forces and moments", summary: "Why things stay still", a1: "mobile", a2: "pinjoint",
        t1: "A body that stays still has no net force and no net turning effect on it. A hanging mobile balances when the moments on each side are equal.",
        t2: "At a pin joint the forces must close into a triangle: that fixes the force in every member.",
        f: "\\sum F = 0, \\qquad \\sum M = 0", vars: [["F", "forces", "\\mathrm{N}"], ["M", "moments (force times lever arm)", "\\mathrm{N\\,m}"]],
        q: "A 2 N toy hangs 30 cm from the pivot of a mobile. How far on the other side must a 3 N toy hang, in cm?", ans: 20, unit: "cm" },
      circ: { title: "Ohm's law and the LED resistor", summary: "Voltage, current and resistance in a simple circuit", a1: "pv-circ-hs-led", a2: "pv-circ-hs-divider",
        t1: "A voltage pushes current round a closed loop; a resistor sets how much flows. An LED takes a nearly fixed voltage, the resistor takes the rest.",
        t2: "Two resistors in series share the voltage in proportion to their size: a divider turns a 5 V signal into a safe 3.3 V one.",
        f: "V = I R", vars: [["V", "voltage", "\\mathrm{V}"], ["I", "current", "\\mathrm{A}"], ["R", "resistance", "\\Omega"]],
        q: "A 5 V pin drives an LED (2.0 V) through 150 Ω. What current flows, in mA?", ans: 20, unit: "mA" },
      robot: { title: "Robot arm kinematics", summary: "Where a jointed arm puts its gripper", a1: "pv-rob-hs-reach", a2: "pv-rob-hs-torque",
        t1: "Each link is an arrow; its direction is the sum of the joint angles before it. Adding the arrows gives the gripper's position.",
        t2: "Gravity on the links and the payload makes a torque the shoulder must cancel, even when nothing moves.",
        f: "x = l_1\\cos\\theta_1 + l_2\\cos(\\theta_1 + \\theta_2)", vars: [["l_1, l_2", "link lengths", "\\mathrm{m}"], ["\\theta_1, \\theta_2", "joint angles", "^\\circ"]],
        q: "A single 0.5 m link at 60° from horizontal: how far forward is its tip, in m?", ans: 0.25, unit: "m" },
      comb: { title: "Burning fuel", summary: "Air, fuel and the heat a flame gives", a1: "pv-comb-hs-afr", a2: "pv-comb-hs-power",
        t1: "Every carbon atom needs an O₂ and every four hydrogens another; air brings 3.76 N₂ with each O₂, so fuels need a lot of air.",
        t2: "The heat out of a burner is the fuel flow times the fuel's heating value.",
        f: "P = \\dot m\\,\\mathrm{LHV}", vars: [["\\dot m", "fuel flow", "\\mathrm{kg/s}"], ["\\mathrm{LHV}", "lower heating value", "\\mathrm{J/kg}"]],
        q: "A heater burns 0.1 g/s of propane (LHV 46 MJ/kg). Power in kW?", ans: 4.6, unit: "kW" },
      chem: { title: "Reaction rates", summary: "How concentration and temperature set the speed of a reaction", a1: "decay", a2: "barrier",
        t1: "In a first-order reaction the same fraction of what is left reacts every second, so the amount falls by halves.",
        t2: "Only collisions with enough energy get over the activation barrier. Heat the mixture and many more of them do.",
        f: "[A] = [A]_0\\,e^{-k t}", vars: [["[A]", "concentration", "\\mathrm{mol/L}"], ["k", "rate constant", "\\mathrm{s^{-1}}"], ["t", "time", "\\mathrm{s}"]],
        q: "A dye fades with k = 0.01 per second. What fraction is left after 100 s?", ans: 0.3679, unit: "" },
      thermo: { title: "Gas pressure and temperature", summary: "Molecules, pressure and the ideal gas law", a1: "molecules", a2: "engine",
        t1: "A gas is a crowd of molecules flying about. Their hits on the walls make the pressure; hotter means faster molecules and harder hits.",
        t2: "A heat engine takes heat from something hot, turns part of it into work and must reject the rest to something cold.",
        f: "\\frac{p_1}{T_1} = \\frac{p_2}{T_2}", vars: [["p", "absolute pressure", "\\mathrm{Pa}"], ["T", "absolute temperature", "\\mathrm{K}"]],
        q: "A sealed can of air at 300 K and 100 kPa is heated to 450 K. Find the new pressure in kPa.", ans: 150, unit: "kPa" } };
    const animStep = (title, text, type, extra) => Object.assign({ title, text, anim: FS.LESSON_ANIMS[type] ? { type, params: FS.animDefaults(type), slider: FS.LESSON_ANIMS[type].params[0].k } : { type: "none", params: {}, slider: null } }, extra || {});
    function fromTemplate(cat, level) {
      const T0 = TEMPLATES[cat], p = probs().find((x) => x.cat === cat && x.level === level) || probs().find((x) => x.cat === cat);
      return { id: "my-" + Date.now().toString(36), mine: true, cat, level, title: T0.title, summary: T0.summary, steps: [
        animStep("The idea", T0.t1, T0.a1),
        animStep("The formula", T0.t2, T0.a2, { formula: { tex: T0.f, vars: clone(T0.vars) } }),
        animStep("Try it", "Use the formula on a real case.", T0.a2, { check: { q: T0.q, answer: T0.ans, unit: T0.unit, tol: 0.03 } }),
        { title: "Solution", solution: { problem: p ? p.id : null } }] };
    }
    const solutionOf = (l) => { const s = l.steps[l.steps.length - 1]; return s && s.solution ? (s.solution.problem ? probById(s.solution.problem) : s.solution) : null; };

    L.teacherHub = (back) => {
      L.teach = true; L.teachBack = back;
      const b = page("Teachers", { label: "Home", fn: () => { L.teach = false; L.teachBack = null; back(); } });
      const lv = LS.get("fsm.teachLevel", "hs"), my = mine();
      b.innerHTML = `<div class="te">
        <div class="te-hero"><b>Build a lesson in minutes</b><span>Pick a template, edit everything on one page, add live simulation results with your own labels, preview it as students see it, then print a handout or share the lesson file.</span></div>
        <h3 class="fl-h">Start from a template</h3>
        <div class="fun-row fl-lv"><span class="fl">Level</span>${Object.entries(LEVN).map(([k, l]) => `<button class="fun-chip ${lv === k ? "on" : ""}" data-tl="${k}">${l}</button>`).join("")}</div>
        <div class="fun-grid">${Object.keys(TEMPLATES).map((c, i) => `<button class="fl-card c${[2, 0, 1, 4, 3, 5, 0][i % 7]} te-tpl" data-tpl="${c}"><div class="fc-art">${ICON[c]}</div><b>${esc(CATN[c])}</b><i>${esc(TEMPLATES[c].title)}: idea, formula, worked example and a problem</i></button>`).join("")}
          <button class="fun-card draw" id="teBlank"><div class="fc-art">＋</div><b>Blank lesson</b><i>Start with one empty step</i></button>
          <button class="fun-card draw" id="teImp"><div class="fc-art">⤓</div><b>Import</b><i>Open a lesson file (.json)</i></button></div>
        <h3 class="fl-h">Your lessons</h3>
        ${my.length ? `<div class="te-list">${my.map((l) => `<div class="te-row" data-id="${esc(l.id)}"><span class="fl-ico c-${l.cat}">${ICON[l.cat] || "✦"}</span><span class="fl-pt"><b>${esc(l.title || "Untitled")}</b><i>${CATN[l.cat] || ""} · ${LEVN[l.level] || ""} · ${l.steps.length} steps</i></span>
          <span class="te-acts"><button data-a="edit">Edit</button><button data-a="play">Preview</button><button data-a="print">Handout</button><button data-a="share">Share</button><button data-a="del" aria-label="Delete">✕</button></span></div>`).join("")}</div>` : `<div class="fl-dim te-empty">Lessons you build appear here. Students open them in Learning after you share the file.</div>`}
        ${teachPacksHTML()}
        <h3 class="fl-h">Adapt a built-in lesson</h3>
        <div class="te-list">${(FS.LESSONS || []).map((l) => `<div class="te-row" data-bi="${esc(l.id)}"><span class="fl-ico c-${l.cat}">${ICON[l.cat]}</span><span class="fl-pt"><b>${esc(l.title)}</b><i>${CATN[l.cat]} · ${LEVN[l.level]} · ${l.steps.length} steps</i></span><span class="te-acts"><button data-a="adapt">Adapt</button><button data-a="print">Handout</button></span></div>`).join("")}</div></div>`;
      const re = () => L.teacherHub(back);
      b.querySelectorAll("[data-tl]").forEach((x) => x.onclick = () => { LS.set("fsm.teachLevel", x.dataset.tl); re(); });
      b.querySelectorAll("[data-tpl]").forEach((x) => x.onclick = () => teachEdit(fromTemplate(x.dataset.tpl, lv), true));
      $("teBlank").onclick = () => { const l = FS.newLesson(); l.level = lv; teachEdit(l, true); };
      $("teImp").onclick = importLesson;
      bindTeachPacks(b, re, lv);
      b.querySelectorAll(".te-row[data-id] [data-a]").forEach((x) => x.onclick = () => {
        const id = x.closest(".te-row").dataset.id, l = mine().find((y) => y.id === id); if (!l) return;
        const a = x.dataset.a;
        if (a === "edit") teachEdit(clone(l), false); else if (a === "play") playLesson(l, 0, re); else if (a === "print") handoutPage(l, re); else if (a === "share") exportLesson(l);
        else if (a === "del" && confirm("Delete this lesson? This can't be undone.")) { saveMine(mine().filter((y) => y.id !== id)); re(); } });
      b.querySelectorAll(".te-row[data-bi] [data-a]").forEach((x) => x.onclick = () => {
        const l = FS.LESSONS.find((y) => y.id === x.closest(".te-row").dataset.bi); if (!l) return;
        if (x.dataset.a === "print") { handoutPage(l, re); return; }
        const c = clone(l); c.id = "my-" + Date.now().toString(36); c.mine = true; c.title += " (my version)"; teachEdit(c, true); });
    };

    // one page: every step open at once, big add buttons, preview and handout one tap away
    function teachEdit(lesson, isNew) {
      let dirty = isNew;
      const back = () => L.teacherHub(L.teachBack);
      const save = (quiet) => { const a = mine(), k = a.findIndex((x) => x.id === lesson.id); lesson.mine = true; if (k >= 0) a[k] = lesson; else a.push(lesson); saveMine(a); dirty = false; if (!quiet) ctx.note("Lesson saved"); };
      const keep = () => { const y = $("flBody").scrollTop; render(); $("flBody").scrollTop = y; };
      const animOpts = (sel, an) => `<option value="none" ${sel === "none" ? "selected" : ""}>No animation</option><option value="sim" ${sel === "sim" ? "selected" : ""}>${sel === "sim" ? esc(animName(an)) : "Simulation result…"}</option><option value="custom" ${sel === "custom" ? "selected" : ""}>${sel === "custom" ? esc(animName(an)) : "My own animation…"}</option>` + Object.entries(CATN).map(([c, n]) => `<optgroup label="${esc(n)}">${Object.entries(FS.LESSON_ANIMS).filter(([, a]) => a.cat === c).map(([k, a]) => `<option value="${k}" ${sel === k ? "selected" : ""}>${esc(a.name)}</option>`).join("")}</optgroup>`).join("");
      function render() {
        const b = page(isNew ? "New lesson" : "Lesson builder", { label: "Teachers", fn: () => { if (dirty && !confirm("Leave without saving your changes?")) return; back(); } },
          `<button class="fun-pill" id="tePrev">Preview ▶</button><button class="fun-pill go" id="teSave">Save</button>`);
        const steps = lesson.steps, last = steps.length - 1, fin = steps[last], fields = [];
        const mf = (label, val, opt, on) => { const f = mathField(label, val, opt); fields.push([f, on]); return f.html; };
        const bank = probs().filter((p) => p.cat === lesson.cat).sort((a, c) => (a.level === lesson.level ? 0 : 1) - (c.level === lesson.level ? 0 : 1));
        const own = fin.solution && !fin.solution.problem;
        b.innerHTML = `<div class="te">
          <section class="fe-sec te-about"><div class="te-grid2">${txt("Lesson title", lesson.title, "e.g. Why pipes burst", 'id="teTitle"')}${txt("One-line summary", lesson.summary, "Shown on the lesson card", 'id="teSum"')}</div>
            <div class="te-grid2"><div class="fe-field"><label>Topic</label><div class="fun-row l">${Object.entries(CATN).map(([k, l]) => `<button class="fun-chip ${lesson.cat === k ? "on" : ""}" data-cat="${k}">${l}</button>`).join("")}</div></div>
            <div class="fe-field"><label>Level</label><div class="fun-row l">${Object.entries(LEVN).map(([k, l]) => `<button class="fun-chip ${lesson.level === k ? "on" : ""}" data-lev="${k}">${l}</button>`).join("")}</div></div></div></section>
          ${steps.slice(0, last).map((s, k) => { const A = s.anim && s.anim.type !== "sim" && FS.LESSON_ANIMS[s.anim.type], isSim = s.anim && s.anim.type === "sim";
            return `<section class="fe-sec te-step" data-k="${k}"><div class="te-head"><span class="fe-n">${k + 1}</span><input class="te-st" data-st="${k}" value="${esc(s.title || "")}" placeholder="Step title" aria-label="Step ${k + 1} title">
              <span class="fe-sb"><button data-up="${k}" ${k ? "" : "disabled"} aria-label="Move up">▲</button><button data-dn="${k}" ${k < last - 1 ? "" : "disabled"} aria-label="Move down">▼</button><button data-cp="${k}" aria-label="Duplicate">⧉</button><button data-rm="${k}" aria-label="Delete">✕</button></span></div>
              <div class="te-body"><div class="te-anim"><canvas class="te-thumb" data-th="${k}" width="320" height="180"></canvas>
                <div class="fe-field"><label>Animation</label><select data-an="${k}">${animOpts(s.anim ? s.anim.type : "none", s.anim)}</select></div>
                ${isSim ? `<button class="fun-chip" data-se="${k}">Edit the simulation…</button>` : `<button class="fun-chip te-simbtn" data-se="${k}">＋ Use a simulation</button>`}
                ${s.anim && s.anim.type === "custom" ? `<button class="fun-chip" data-ce="${k}">Edit my animation…</button>` : `<button class="fun-chip te-simbtn" data-ce="${k}">＋ My own animation</button>`}
                ${A ? `<div class="fe-field"><label>Students move</label>${slPickHTML(s.anim, A, k)}</div>` : ""}</div>
                <div class="te-main">${mf("Explanation", s.text, { rows: 3, ph: "What should students notice? Math between $ signs: $F = m a$" }, (v) => { s.text = v; })}
                  ${s.formula ? `${mf("Formula (LaTeX)", s.formula.tex, { tex: true, display: true, ph: "\\sigma = \\frac{F}{A}" }, (v) => { s.formula.tex = v; })}<label class="fe-sub">What each symbol means</label><div id="teV${k}"></div><div class="te-add"><button class="fun-chip" data-va="${k}">+ Symbol</button><button class="fun-chip" data-fx="${k}">Remove formula</button></div>` : ""}
                  ${s.table ? `<label class="fe-sub">Data table</label><div id="teT${k}"></div><div class="te-add"><button class="fun-chip" data-ta="${k}">+ Row</button><button class="fun-chip" data-tx="${k}">Remove table</button></div>` : ""}
                  ${s.check ? `${mf("Quick check question", s.check.q, { rows: 2, ph: "Find $v_2$ when …" }, (v) => { s.check.q = v; })}${(syncAuto(s, s.check), autoHTML(autoOpts([["anim", s.anim, ""]]), s.check.auto, `data-cauto="${k}"`))}<div class="fe-grid3">${txt("Answer", s.check.answer, "number", `data-ca="${k}" inputmode="decimal"`)}${txt("Unit", s.check.unit, "e.g. MPa", `data-cu="${k}"`)}<div class="fe-field"><label>&nbsp;</label><button class="fun-chip" data-cx="${k}">Remove check</button></div></div>` : ""}
                  <div class="te-add">${s.formula ? "" : `<button class="fun-chip" data-fa="${k}">+ Formula</button>`}${s.table ? "" : `<button class="fun-chip" data-tb="${k}">+ Data table</button>`}${s.check ? "" : `<button class="fun-chip" data-ck="${k}">+ Quick check</button>`}</div></div></div></section>`; }).join("")}
          <button class="te-big" id="teAdd">＋ Add a step</button>
          <section class="fe-sec te-end"><h4>Finish with a worked problem</h4>
            ${own ? `<p>Your own problem: <b>${esc(fin.solution.title || "Untitled")}</b></p>` : `<div class="fe-field"><label>Problem from the bank (${esc(CATN[lesson.cat])})</label><select id="teProb">${bank.map((p) => `<option value="${p.id}" ${fin.solution && fin.solution.problem === p.id ? "selected" : ""}>${esc(p.title)} · ${LEVN[p.level]}</option>`).join("")}</select></div><div class="te-pp" id="tePP"></div>`}
            <div class="te-add"><button class="fun-chip" id="teAdv">${own ? "Edit my problem" : "Write my own problem"} (advanced editor)</button>${own ? `<button class="fun-chip" id="teUseBank">Use a bank problem</button>` : ""}</div></section>
          <div class="te-bar"><button class="fun-chip" id="tePrev2">Preview ▶</button><button class="fun-chip" id="tePrint">Print handout</button><button class="fun-chip" id="teShare">Share file</button><button class="fun-chip go" id="teSave2">Save</button></div></div>`;
        fields.forEach(([f, on]) => bindMath(b, f, (v) => { on(v); dirty = true; }));
        const set = (sel, f) => b.querySelectorAll(sel).forEach((x) => { const k = +Object.values(x.dataset)[0]; x[x.tagName === "BUTTON" ? "onclick" : x.tagName === "SELECT" ? "onchange" : "oninput"] = () => { f(steps[k], x, k); dirty = true; }; });
        $("teTitle").oninput = (e) => { lesson.title = e.target.value; dirty = true; };
        $("teSum").oninput = (e) => { lesson.summary = e.target.value; dirty = true; };
        b.querySelectorAll("[data-cat]").forEach((x) => x.onclick = () => { lesson.cat = x.dataset.cat; if (fin.solution && fin.solution.problem) { const p = probs().find((q) => q.cat === lesson.cat && q.level === lesson.level) || probs().find((q) => q.cat === lesson.cat); fin.solution = { problem: p && p.id }; } dirty = true; keep(); });
        b.querySelectorAll("[data-lev]").forEach((x) => x.onclick = () => { lesson.level = x.dataset.lev; dirty = true; keep(); });
        set("[data-st]", (s, x) => { s.title = x.value; });
        const simFor = (s) => editSim(s.anim, (sp) => { if (sp) { s.anim = sp; dirty = true; } const y0 = scrollY0; render(); $("flBody").scrollTop = y0; });
        let scrollY0 = 0;
        set("[data-se]", (s) => { scrollY0 = $("flBody").scrollTop; simFor(s); });
        const cusFor = (s) => editCustom(s.anim, (sp) => { if (sp) { s.anim = sp; dirty = true; } const y0 = scrollY0; render(); $("flBody").scrollTop = y0; });
        set("[data-ce]", (s) => { scrollY0 = $("flBody").scrollTop; cusFor(s); });
        set("[data-an]", (s, x) => { const t = x.value; if (t === "sim") { scrollY0 = $("flBody").scrollTop; simFor(s); return; } if (t === "custom") { scrollY0 = $("flBody").scrollTop; cusFor(s); return; } s.anim = t === "none" ? { type: "none", params: {}, slider: null } : { type: t, params: FS.animDefaults(t), slider: FS.LESSON_ANIMS[t].params[0].k }; keep(); });
        bindSlPick(b, (k) => steps[+k] && steps[+k].anim, () => { dirty = true; keep(); });
        set("[data-fa]", (s) => { s.formula = { tex: "", vars: [] }; keep(); }); set("[data-fx]", (s) => { delete s.formula; keep(); });
        set("[data-va]", (s) => { s.formula.vars.push(["", "", ""]); keep(); });
        set("[data-tb]", (s) => { s.table = [["", "", "", ""]]; keep(); }); set("[data-tx]", (s) => { delete s.table; keep(); }); set("[data-ta]", (s) => { s.table.push(["", "", "", ""]); keep(); });
        set("[data-ck]", (s) => { s.check = { q: "", answer: 0, unit: "", tol: 0.02 }; keep(); }); set("[data-cx]", (s) => { delete s.check; keep(); });
        set("[data-ca]", (s, x) => { s.check.answer = FS.parseAnswer(x.value); delete s.check.auto; });
        set("[data-cauto]", (s, x) => { pickAuto(s, s.check, x.value, autoOpts([["anim", s.anim, ""]])); keep(); }); set("[data-cu]", (s, x) => { s.check.unit = x.value; });
        set("[data-up]", (s, x, k) => { [steps[k - 1], steps[k]] = [steps[k], steps[k - 1]]; keep(); });
        set("[data-dn]", (s, x, k) => { [steps[k + 1], steps[k]] = [steps[k], steps[k + 1]]; keep(); });
        set("[data-cp]", (s, x, k) => { steps.splice(k + 1, 0, clone(s)); keep(); });
        set("[data-rm]", (s, x, k) => { if (steps.length <= 2) { ctx.note("A lesson needs at least one step before the solution"); return; } if (!confirm("Delete this step?")) return; steps.splice(k, 1); keep(); });
        steps.slice(0, last).forEach((s, k) => {
          if (s.formula) rowsEditor($("teV" + k), () => s.formula.vars, [["Symbol (LaTeX)", true, "\\sigma"], ["Meaning", false, "stress"], ["Unit (LaTeX)", true, "\\mathrm{MPa}"]], () => { dirty = true; });
          if (s.table) rowsEditor($("teT" + k), () => s.table, [["Quantity", false, "Young's modulus"], ["Symbol", true, "E"], ["Value", true, "200"], ["Unit", true, "\\mathrm{GPa}"]], () => { dirty = true; });
        });
        b.querySelectorAll("[data-th]").forEach((c) => { const s = steps[+c.dataset.th], A = FS.animOf(s.anim), g = c.getContext("2d");
          if (!A) { c.classList.add("none"); return; } try { A.draw(g, 320, 180, 1.4, FS.animParamsOf(s.anim)); } catch (e) { /* thumbnail only */ } });
        $("teAdd").onclick = () => { const prev = steps[last - 1], type = prev && prev.anim && prev.anim.type !== "none" && prev.anim.type !== "sim" ? prev.anim.type : Object.keys(FS.LESSON_ANIMS).find((k) => FS.LESSON_ANIMS[k].cat === lesson.cat);
          steps.splice(last, 0, animStep("", "", type)); dirty = true; keep(); setTimeout(() => { const i = b.querySelector(`[data-st="${last}"]`); if (i) { i.scrollIntoView({ block: "center" }); i.focus(); } }, 30); };
        const pp = () => { const p = probById($("teProb").value); $("tePP").innerHTML = p ? `<div class="fl-dim">${M(p.ask || "")}</div>` : ""; };
        if ($("teProb")) { $("teProb").onchange = () => { fin.solution = { problem: $("teProb").value }; dirty = true; pp(); }; if (!fin.solution.problem && bank[0]) fin.solution = { problem: bank[0].id }; pp(); }
        $("teAdv").onclick = () => editLesson(lesson, false, () => { dirty = true; render(); });
        if ($("teUseBank")) $("teUseBank").onclick = () => { if (!confirm("Replace your problem with one from the bank?")) return; fin.solution = { problem: (bank[0] || probs()[0]).id }; dirty = true; keep(); };
        $("tePrev").onclick = $("tePrev2").onclick = () => playLesson(clone(lesson), 0, render);
        $("teSave").onclick = $("teSave2").onclick = () => save();
        $("tePrint").onclick = () => handoutPage(lesson, render);
        $("teShare").onclick = () => { save(true); exportLesson(lesson); };
      }
      render();
    }
    L.teachEdit = teachEdit;

    // ---------- printable handout: student sheet (pictures, formulas, data, questions, room to work) + answer key
    let katexCSS = null;
    async function inlineKatexCSS() {   // KaTeX styles with the fonts embedded, so the handout file stands alone
      if (katexCSS) return katexCSS;
      try {
        let css = await (await fetch("vendor/katex/katex.min.css")).text();
        const urls = [...new Set((css.match(/url\(fonts\/[^)]+\.woff2\)/g) || []))];
        for (const u of urls) { const f = u.slice(4, -1), buf = new Uint8Array(await (await fetch("vendor/katex/" + f)).arrayBuffer()); let bin = ""; for (let i = 0; i < buf.length; i += 32768) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 32768)); css = css.split(u).join(`url(data:font/woff2;base64,${btoa(bin)})`); }
        css = css.replace(/,url\(fonts\/[^)]+\.(woff|ttf)\) format\("(woff|truetype)"\)/g, "");
        katexCSS = css;
      } catch (e) { katexCSS = ""; }
      return katexCSS;
    }
    function snapshot(s) {
      const A = FS.animOf(s.anim); if (!A) return "";
      const c = document.createElement("canvas"); c.width = 960; c.height = 540; const g = c.getContext("2d"); g.scale(2, 2);
      try { A.draw(g, 480, 270, 1.6, FS.animParamsOf(s.anim)); return c.toDataURL("image/jpeg", 0.86); } catch (e) { return ""; }
    }
    const varsTable = (vars) => vars && vars.length ? `<table class="vars"><tr><td colspan="3" class="wh">where</td></tr>${vars.map((v) => `<tr><td>${X(v[0] || "")}</td><td>${M(v[1] || "")}</td><td>${v[2] ? X(v[2]) : ""}</td></tr>`).join("")}</table>` : "";
    FS.handoutHTML = async (l) => {
      const css = await inlineKatexCSS(), steps = l.steps.slice(0, -1), P = solutionOf(l), groups = P && P.given ? [...new Set(P.given.map((r) => r[0]))] : [];
      for (const s of steps) { const A = FS.animOf(s.anim); if (A && A.fem && FS.femAnimReady) await FS.femAnimReady(A, FS.animParamsOf(s.anim)); }   // (simulation pictures solved first)
      let q = 0; const checks = [];
      const body = steps.map((s, k) => { const img = snapshot(s); let h = `<section class="step"><h2><span>${k + 1}</span>${esc(s.title || "")}</h2>`;
        if (img) h += `<figure><img src="${img}" alt=""></figure>`;
        if (s.text) h += `<div class="txt">${M(s.text)}</div>`;
        if (s.formula && s.formula.tex) h += `<div class="formula">${X(s.formula.tex, true)}${varsTable(s.formula.vars)}</div>`;
        if (s.table && s.table.length) h += `<table class="data">${s.table.map((r) => `<tr><td>${M(r[0] || "")}</td><td>${r[1] ? X(r[1]) : ""}</td><td class="r">${X(r[2] || "")}${r[3] ? X("\\ " + r[3]) : ""}</td></tr>`).join("")}</table>`;
        if (s.check && s.check.q) { q++; checks.push([q, s.check]); h += `<div class="check"><b>Question ${q}.</b> ${M(s.check.q)}<div class="line">Answer: <span></span> ${esc(s.check.unit || "")}</div></div>`; }
        return h + "</section>"; }).join("");
      const pimg = P && P.anim ? snapshot({ anim: P.anim }) : "", simg = P && P.solAnim ? snapshot({ anim: P.solAnim }) : "";
      const prob = P ? `<section class="step prob"><h2><span>✎</span>Problem: ${esc(P.title || "")}</h2>${pimg ? `<figure><img src="${pimg}" alt=""></figure>` : ""}${P.story ? `<div class="txt">${M(P.story)}</div>` : ""}
        ${P.given && P.given.length ? `<table class="data"><tr><th>Quantity</th><th>Symbol</th><th class="r">Value</th></tr>${groups.map((gname) => `<tr class="grp"><th colspan="3">${esc(gname)}</th></tr>` + P.given.filter((r) => r[0] === gname).map((r) => `<tr><td>${M(r[1])}</td><td>${r[2] ? X(r[2]) : ""}</td><td class="r">${X(r[3])}${r[4] ? X("\\ " + r[4]) : ""}</td></tr>`).join("")).join("")}</table>` : ""}
        ${P.ask ? `<p><b>Find:</b> ${M(P.ask)}</p>` : ""}<div class="work">Working</div><div class="line">Answer: <span></span> ${esc(P.unit || "")}</div></section>` : "";
      const key = `<section class="key"><h1>Answer key</h1><p class="meta">${esc(l.title || "")}</p>
        ${checks.map(([n, c]) => `<p><b>Question ${n}:</b> ${esc(String(c.answer))} ${esc(c.unit || "")}</p>`).join("")}
        ${P ? `<h2>Problem: ${esc(P.title || "")}</h2>${(P.formulas || []).map((f) => `<div class="formula"><div class="fn">${esc(f.name || "")}</div>${X(f.tex || "", true)}${varsTable(f.vars)}</div>`).join("")}
          ${(P.steps || []).length ? `<ol>${P.steps.map((w) => `<li>${M(w)}</li>`).join("")}</ol>` : ""}<div class="result">${X(P.result || "", true)}</div>${simg ? `<figure class="wide"><img src="${simg}" alt=""></figure>` : ""}${P.explain ? `<div class="txt">${M(P.explain)}</div>` : ""}` : ""}</section>`;
      return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(l.title || "Lesson")}</title><style>${css}
        @page { size: A4; margin: 16mm 15mm; } * { box-sizing: border-box; }
        body { margin: 0 auto; max-width: 780px; padding: 16px; font: 15px/1.55 Georgia, "Times New Roman", serif; color: #14181f; background: #fff; }
        header { border-bottom: 2px solid #1b4f8a; padding-bottom: 8px; margin-bottom: 16px; } h1 { font: 700 26px system-ui, sans-serif; margin: 0; color: #0f2f57; }
        .meta { font: 13px system-ui, sans-serif; color: #5a6575; margin: 4px 0 0; } .name { display: flex; gap: 24px; font: 13px system-ui, sans-serif; margin-top: 8px; } .name span { flex: 1; border-bottom: 1px solid #9aa3ad; }
        .step { break-inside: avoid; page-break-inside: avoid; margin: 0 0 16px; } h2 { font: 700 17px system-ui, sans-serif; color: #0f2f57; margin: 16px 0 8px; display: flex; gap: 8px; align-items: center; }
        h2 span { display: inline-grid; place-items: center; min-width: 26px; height: 26px; border-radius: 13px; background: #1b4f8a; color: #fff; font-size: 13px; }
        figure { float: right; width: 42%; margin: 4px 0 8px 16px; } figure img { width: 100%; display: block; border-radius: 6px; } figure.wide { float: none; width: 70%; margin: 8px auto; } .step::after { content: ""; display: block; clear: both; }
        .step .check, .step .data { clear: both; } @media (max-width: 520px) { figure { float: none; width: 100%; margin: 8px 0 8px; } }
        .txt p { margin: 0 0 8px; } .formula { margin: 8px 0; padding: 8px 16px; border-left: 3px solid #1b4f8a; background: #f2f6fb; border-radius: 0 8px 8px 0; overflow-x: auto; }
        .fn { font: 600 12px system-ui, sans-serif; color: #5a6575; text-transform: uppercase; letter-spacing: .04em; }
        table { border-collapse: collapse; } .vars td { padding: 4px 8px 4px 0; font-size: 14px; vertical-align: baseline; } .vars .wh { font-style: italic; color: #5a6575; } .vars p, .data p { margin: 0; }
        .data { width: 100%; margin: 8px 0; font-size: 14px; } .data th, .data td { border-bottom: 1px solid #d9dee5; padding: 4px 8px; text-align: left; } .data .r { text-align: right; white-space: nowrap; }
        .data .grp th { background: #f2f6fb; color: #1b4f8a; font: 600 11px system-ui, sans-serif; text-transform: uppercase; letter-spacing: .05em; }
        .check { margin: 8px 0; padding: 8px 16px; border: 1px solid #c9d3df; border-radius: 8px; } .check p { display: inline; }
        .line { margin-top: 16px; font: 14px system-ui, sans-serif; } .line span { display: inline-block; width: 150px; border-bottom: 1px solid #333; margin: 0 4px; }
        .work { height: 180px; margin: 8px 0; border: 1px solid #c9d3df; border-radius: 8px; padding: 8px 8px; font: 12px system-ui, sans-serif; color: #8a93a0;
          background-image: repeating-linear-gradient(#fff 0 27px, #e8edf3 27px 28px); }
        .key { page-break-before: always; break-before: page; padding-top: 8px; } .key h1 { font-size: 22px; } .key ol li { margin: 4px 0; } .key li p { margin: 0; }
        .result { margin: 8px 0; padding: 8px 16px; border: 1px solid #3a9d6a; background: #effaf3; border-radius: 8px; } footer { margin-top: 16px; font: 11px system-ui, sans-serif; color: #8a93a0; text-align: center; }
        @media print { body { padding: 0; max-width: none; } }</style></head><body>
        <header><h1>${esc(l.title || "Lesson")}</h1><p class="meta">${esc(CATN[l.cat] || "")} · ${esc(LEVN[l.level] || "")}${l.summary ? " · " + esc(l.summary) : ""}</p><div class="name">Name <span></span> Date <span></span></div></header>
        ${body}${prob}${key}<footer>Made with Multiphysics Studio Student</footer></body></html>`;
    };
    async function handoutPage(l, back) {
      const native = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
      const b = page("Handout", { label: "Back", fn: back }, `<button class="fun-pill go" id="hoGo">${native ? "Share to print" : "Print"}</button>`);
      b.innerHTML = `<div class="ho"><p class="fl-dim">${native ? (window.Capacitor.getPlatform && window.Capacitor.getPlatform() === "ios" ? "Share the handout, then choose Print, or save it to Files." : "Share the handout to Chrome, Drive or a printer app, then print or save it as a PDF.") : "Print it, or choose “Save as PDF” in the print dialog."} The answer key starts on a new page.</p><div class="ho-sheet"><iframe id="hoFrame" title="Handout preview"></iframe></div></div>`;
      const html = await FS.handoutHTML(l), fr = $("hoFrame"); if (!fr) return;
      fr.srcdoc = html; fr.onload = () => { try { fr.style.height = fr.contentDocument.documentElement.scrollHeight + 20 + "px"; } catch (e) { /* preview height */ } };
      const name = (l.title || "lesson").replace(/[^\w\- ]+/g, "").trim().replace(/ +/g, "_").slice(0, 40) + "_handout.html";
      $("hoGo").onclick = async () => {
        const P = native && window.Capacitor.Plugins;
        try {
          if (P && P.Filesystem && P.Share) { const w = await P.Filesystem.writeFile({ path: name, data: html, directory: "CACHE", encoding: "utf8" }); await P.Share.share({ title: l.title, files: [w.uri], dialogTitle: "Print or save the handout" }); return; }
          fr.contentWindow.focus(); fr.contentWindow.print();
        } catch (e) { ctx.note("Could not open the print dialog"); }
      };
    }
    return L;
  };
})(FS);
if (typeof module !== "undefined") module.exports = FS;
