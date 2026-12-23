/* Copyright (c) 2026 Ryan Liu. All rights reserved. Multiphysics Studio Student - proprietary; see LICENSE.md.
   Copying, redistributing or reselling this file or the app is prohibited without written permission. */
/* animedit.js - the teacher's editor for their own animations (customanim.js).
   FS.animEditor(env, spec, done): env = { page(title, back, extra) -> body, note(msg) }; done(spec | null).
   The stage shows the animation at the time on the timeline. Tap an object to select it and drag it; dragging a drawn
   object at a time other than its keyframes adds a keyframe there, so "scrub to a time, drag it where it should be"
   animates it. Physics objects take their quantities as fixed numbers or tied to values that students may change. */
var FS = (typeof FS !== "undefined") ? FS : {};
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const num = (v, d) => { const x = FS.parseAnswer ? FS.parseAnswer(String(v)) : parseFloat(v); return isFinite(x) ? x : d; };
  const SHAPES = { rect: ["▭", "Box"], circle: ["●", "Ball"], line: ["╱", "Line"], arrow: ["➜", "Arrow"], text: ["T", "Text"] };
  const SIZEF = { rect: [["w", "Width"], ["h", "Height"]], circle: [["r", "Radius"]], line: [["dx", "Run (x)"], ["dy", "Rise (y)"]], arrow: [["dx", "Run (x)"], ["dy", "Rise (y)"]], text: [["size", "Text size"]] };
  const SHAPE0 = { rect: { w: 1.6, h: 1 }, circle: { r: 0.5 }, line: { dx: 2.5, dy: 0 }, arrow: { dx: 2.5, dy: 0 }, text: { text: "Label", size: 0.5 } };

  FS.animEditor = function (env, spec0, done) {
    const S = spec0 ? JSON.parse(JSON.stringify(spec0)) : FS.customStarter();
    S.objs = S.objs || []; S.vars = S.vars || []; S.params = S.params || {}; S.sliders = S.sliders || [];
    let sel = S.objs.length ? S.objs[0].id : null, tNow = 0, playing = true, t0 = performance.now(), raf = 0, drag = null;
    FS.animEditor.cur = S;   // (for test drivers)
    const nid = () => "o" + (1 + Math.max(0, ...S.objs.map((o) => +String(o.id).slice(1) || 0)));
    const selObj = () => S.objs.find((o) => o.id === sel) || null;
    const dur = () => Math.max(0.5, +S.dur || 4);
    const quit = (v) => { cancelAnimationFrame(raf); done(v); };
    const keepScroll = (f) => { const y = $("flBody") ? $("flBody").scrollTop : 0; f(); if ($("flBody")) $("flBody").scrollTop = y; };
    const later = () => setTimeout(() => keepScroll(paint));   // (change events fire on blur, while the page may be rebuilt)
    const varOpts = (cur) => S.vars.map((v) => `<option value="$${esc(v.k)}" ${cur === "$" + v.k ? "selected" : ""}>${esc(v.label || v.k)}</option>`).join("");
    const newKey = (base) => { let k = (base || "v").replace(/[^A-Za-z0-9]/g, "") || "v", i = 1, kk = k; while (S.vars.some((v) => v.k === kk)) kk = k + (++i); return kk; };

    function paint() {
      cancelAnimationFrame(raf);
      const b = env.page("Animation", { label: "Cancel", fn: () => quit(null) }, `<button class="fun-pill go" id="aeDone">Use it ✓</button>`);
      const o = selObj(), A = FS.customAnim(S);
      const chips = (attr, list, on) => `<div class="fun-row l">${list.map(([k, l]) => `<button class="fun-chip ${on === k ? "on" : ""}" ${attr}="${esc(k)}">${l}</button>`).join("")}</div>`;
      const section = (title, help, html) => `<section class="fe-sec"><h4>${title}${help ? ` <span class="fe-help">${help}</span>` : ""}</h4>${html}</section>`;
      const sAdd = `<label class="fe-sub">Drawn objects (move between keyframes)</label><div class="fun-row l">${Object.entries(SHAPES).map(([k, [ic, l]]) => `<button class="fun-chip" data-add="${k}">${ic} ${l}</button>`).join("")}</div>
        <label class="fe-sub">Physics objects (move by real physics)</label>${(FS.CUSTOM_SETS || [["classic", ""]]).map(([set, sn]) => `${sn ? `<div class="ae-set">${esc(sn)}</div>` : ""}<div class="fun-row l">${Object.entries(FS.CUSTOM_PHYS).filter(([, p]) => (p.set || "classic") === set).map(([k, p]) => `<button class="fun-chip" data-addp="${k}">${esc(p.name)}</button>`).join("")}</div>`).join("")}`;
      let sSel = `<p class="fl-dim">Tap an object on the stage to change it.</p>`;
      if (o) {
        const cols = `<div class="ae-cols">${FS.CUSTOM_COLS.map((c) => `<button class="ae-col ${o.col === c ? "on" : ""}" data-col="${c}" style="background:${c}" aria-label="Colour ${c}"></button>`).join("")}</div>`;
        if (o.kind === "phys") {
          const PHo = FS.CUSTOM_PHYS[o.ph];
          const qRow = ([k, l, u, d]) => { const cur = o.v && o.v[k], bound = typeof cur === "string" && cur[0] === "$";
            return `<div class="ae-q"><label>${esc(l)}${u ? ` <em>${esc(u)}</em>` : ""}</label><select data-pb="${k}"><option value="" ${bound ? "" : "selected"}>A fixed number</option>${varOpts(cur)}<option value="+">＋ A new value students can change</option></select>${bound ? "" : `<input data-pv="${k}" inputmode="decimal" value="${cur != null ? esc(cur) : d}" aria-label="${esc(l)}">`}</div>`; };
          const stv = PHo.v.filter((q) => q[7] === "st"), corner = (attr, on) => chips(attr, [["tl", "↖ Top left"], ["tr", "↗ Top right"], ["bl", "↙ Bottom left"], ["br", "↘ Bottom right"]], on);
          const outs = FS.customOutputs ? FS.customOutputs(S).filter((q) => q.id.startsWith(o.id + ":")) : [];
          sSel = `<p class="ae-what"><b>${esc(PHo.name)}</b></p><label class="fe-sub">Quantities</label>${PHo.v.filter((q) => q[7] !== "st").map(qRow).join("")}
            ${stv.length ? `<label class="fe-sub">Start conditions <span class="fe-help">how it starts moving</span></label>${stv.map(qRow).join("")}` : ""}
            <label class="fe-sub">Show</label><div class="fun-row l"><button class="fun-chip ${o.arr ? "on" : ""}" id="aeArr">${o.arr ? "✓ " : ""}Force and speed arrows</button>${PHo.en ? `<button class="fun-chip ${o.eb ? "on" : ""}" id="aeEb">${o.eb ? "✓ " : ""}Energy bars</button>` : ""}<button class="fun-chip ${o.lab !== false ? "on" : ""}" id="aeLabs">${o.lab !== false ? "✓ " : ""}Labels</button></div>
            ${o.eb && PHo.en ? `<label class="fe-sub">Energy bars go in the</label>${corner("data-ebc", o.eb)}` : ""}
            ${PHo.ser ? `<div class="ae-q"><label>Live graph <em>plotted against time as it moves</em></label><select id="aeGr"><option value="">No graph</option>${PHo.ser.map(([k, l, un]) => `<option value="${esc(k)}" ${o.gr && o.gr.q === k ? "selected" : ""}>${esc(l)}${un ? ` (${esc(un)})` : ""}</option>`).join("")}</select></div>${o.gr && o.gr.q ? `<label class="fe-sub">Graph goes in the</label>${corner("data-grc", o.gr.c || "tr")}<div class="fun-row l"><button class="fun-chip" id="aeGrAx">Graph titles, limits and steps…</button></div><div class="fe-help">Tip: tap any graph on the stage to set its titles, limits and steps; they are saved with the animation.</div>` : ""}` : ""}
            <label class="fe-sub">Look and size</label>${chips("data-fz", [["0.85", "Small text"], ["1", "Medium text"], ["1.25", "Large text"]], String(o.fz || 1))}
            <div class="ae-q"><label>Drawing scale <em>stage units per metre (0 = fit)</em></label><input data-f="s" inputmode="decimal" value="${o.s ?? PHo.s}"></div>${cols}
            ${outs.length ? `<label class="fe-sub">It works out <span class="fe-help">use any as a problem's answer</span></label><table class="ae-outs">${outs.map((q) => `<tr><td>${esc(q.label.split(": ").slice(1).join(": "))}</td><td>${isFinite(q.value) ? esc(String(+q.value.toPrecision(4))) : "–"} ${esc(q.unit)}</td></tr>`).join("")}</table>` : ""}`;
        } else {
          const ks = (o.keys || []).slice().sort((a, c) => a.t - c.t), at = ks.find((k) => Math.abs(k.t - tNow) < 0.051);
          sSel = `<p class="ae-what"><b>${SHAPES[o.kind][1]}</b> · ${ks.length} keyframe${ks.length === 1 ? "" : "s"}</p>
            ${o.kind === "text" ? `<div class="fe-field"><label>Text</label><input id="aeText" value="${esc(o.text || "")}"></div>` : `<div class="fe-field"><label>Label next to it (optional)</label><input id="aeLab" value="${esc(o.label || "")}" placeholder="e.g. m = 2 kg"></div>`}
            <div class="ae-grid">${SIZEF[o.kind].map(([k, l]) => `<div class="ae-q"><label>${l}</label><input data-f="${k}" inputmode="decimal" value="${o[k] ?? SHAPE0[o.kind][k]}"></div>`).join("")}</div>${cols}
            <label class="fe-sub">Keyframes <span class="fe-help">tap one to jump to it</span></label><div class="fun-row l">${ks.map((k) => `<button class="fun-chip ${at === k ? "on" : ""}" data-kt="${k.t}">◆ ${(+k.t).toFixed(2)} s</button>`).join("")}</div>
            ${at ? `<div class="ae-grid"><div class="ae-q"><label>Turn (°)</label><input data-kf="rot" inputmode="decimal" value="${at.rot || 0}"></div><div class="ae-q"><label>Size ×</label><input data-kf="sc" inputmode="decimal" value="${at.sc ?? 1}"></div><div class="ae-q"><label>Opacity 0–1</label><input data-kf="a" inputmode="decimal" value="${at.a ?? 1}"></div></div>` : ""}
            <div class="fun-row l"><button class="fun-chip" id="aeKey">◆ Keyframe at ${tNow.toFixed(2)} s</button>${at && ks.length > 1 ? `<button class="fun-chip" id="aeKeyX">Remove this keyframe</button>` : ""}</div>`;
        }
        sSel += `<div class="fun-row l"><button class="fun-chip" id="aeUp">Bring to front</button><button class="fun-chip" id="aeDup">Duplicate</button><button class="fun-chip" id="aeDel">Delete</button></div>`;
      }
      const sVars = `${S.vars.map((v, i) => `<div class="ae-var"><div class="ae-grid"><div class="ae-q wide"><label>Name</label><input data-vf="${i}:label" value="${esc(v.label || "")}"></div><div class="ae-q"><label>Unit</label><input data-vf="${i}:unit" value="${esc(v.unit || "")}"></div>
          <div class="ae-q"><label>Start value</label><input data-vf="${i}:def" inputmode="decimal" value="${v.def}"></div><div class="ae-q"><label>Lowest</label><input data-vf="${i}:min" inputmode="decimal" value="${v.min}"></div><div class="ae-q"><label>Highest</label><input data-vf="${i}:max" inputmode="decimal" value="${v.max}"></div></div>
          <div class="fun-row l"><button class="fun-chip ${S.sliders.some((q) => q.k === v.k) ? "on" : ""}" data-vsl="${esc(v.k)}">${S.sliders.some((q) => q.k === v.k) ? "✓ Students can move it" : "Students can move it"}</button><button class="fun-chip" data-vx="${i}">Remove</button></div></div>`).join("") || `<p class="fl-dim">No values yet. Tie a physics object's quantity to “a new value students can change”, or add one here.</p>`}
        <button class="fun-chip fe-add" id="aeVAdd">+ Add a value</button>`;
      const sSet = `<div class="ae-grid"><div class="ae-q wide"><label>Title</label><input id="aeTitle" value="${esc(S.title || "")}"></div><div class="ae-q"><label>Length (s)</label><input id="aeDur" inputmode="decimal" value="${dur()}"></div></div>
        ${chips("data-loop", [["1", "Loop"], ["0", "Play once"]], S.loop === false ? "0" : "1")}
        <div class="fe-field"><label>Note under the picture <span class="fe-help">{name} = a value, e.g. {k}</span></label><input id="aeNote" value="${esc(S.note || "")}" placeholder="e.g. Stiffer spring, k = {k} N/m"></div>`;
      b.innerHTML = `<div class="se ae">
        <div class="se-view"><div class="se-stage"><canvas id="aeCv"></canvas></div>
          <div class="ae-tl"><button class="fun-chip" id="aePlay">${playing ? "❚❚ Pause" : "▶ Play"}</button><input type="range" id="aeT" min="0" max="${dur()}" step="0.05" value="${tNow}" aria-label="Time"><output id="aeTv">${tNow.toFixed(2)} s</output></div>
          <div class="se-tip">${o && o.kind !== "phys" ? "<b>Drag</b> the selected object. At a new time on the timeline that adds a keyframe: that is how it moves." : "<b>Tap</b> an object to select it, <b>drag</b> to move it."}</div>
          <div class="fl-readout" id="aeRo"></div></div>
        <div class="se-side">${section("1 · Add", "", sAdd)}${section("2 · Selected", "", sSel)}${section("3 · Values", "what the physics uses; tick those students may change", sVars)}${section("4 · Settings", "", sSet)}</div></div>`;
      bind(b); run();
    }

    function bind(b) {
      const on = (sel_, ev, f) => b.querySelectorAll(sel_).forEach((x) => { x[ev] = () => f(x); });
      $("aeDone").onclick = () => quit(JSON.parse(JSON.stringify(S)));
      $("aePlay").onclick = () => { playing = !playing; if (playing) t0 = performance.now() - tNow * 1000; keepScroll(paint); };
      $("aeT").oninput = (e) => { playing = false; tNow = +e.target.value; $("aeTv").textContent = tNow.toFixed(2) + " s"; $("aePlay").textContent = "▶ Play"; };
      $("aeT").onchange = () => later();
      on("[data-add]", "onclick", (x) => { const k = x.dataset.add, id = nid(); S.objs.push(Object.assign({ id, kind: k, col: FS.CUSTOM_COLS[S.objs.length % FS.CUSTOM_COLS.length], keys: [{ t: +tNow.toFixed(2), x: 8, y: 4.5 }] }, JSON.parse(JSON.stringify(SHAPE0[k])))); sel = id; keepScroll(paint); });
      on("[data-addp]", "onclick", (x) => { const k = x.dataset.addp, id = nid(), at = FS.CUSTOM_PHYS[k].pos || [8, 4.5];
        S.objs.push({ id, kind: "phys", ph: k, x: at[0], y: at[1], s: FS.CUSTOM_PHYS[k].s, col: FS.CUSTOM_COLS[S.objs.length % FS.CUSTOM_COLS.length], v: {}, arr: true }); sel = id; keepScroll(paint); });
      const o = selObj();
      if (o) {
        on("[data-col]", "onclick", (x) => { o.col = x.dataset.col; keepScroll(paint); });
        on("[data-f]", "onchange", (x) => { const v = num(x.value, null); if (v != null) o[x.dataset.f] = v; later(); });
        if ($("aeLab")) $("aeLab").oninput = (e) => { o.label = e.target.value; };
        if ($("aeText")) $("aeText").oninput = (e) => { o.text = e.target.value; };
        on("[data-kt]", "onclick", (x) => { tNow = +x.dataset.kt; playing = false; keepScroll(paint); });
        const atKey = () => (o.keys || []).find((k) => Math.abs(k.t - tNow) < 0.051);
        on("[data-kf]", "onchange", (x) => { const k = atKey(), v = num(x.value, null); if (k && v != null) k[x.dataset.kf] = x.dataset.kf === "a" ? Math.max(0, Math.min(1, v)) : v; later(); });
        if ($("aeKey")) $("aeKey").onclick = () => { setKey(o, tNow, FS.customPose(o, tNow)); playing = false; keepScroll(paint); };
        if ($("aeKeyX")) $("aeKeyX").onclick = () => { const k = atKey(); if (k) o.keys.splice(o.keys.indexOf(k), 1); keepScroll(paint); };
        if ($("aeArr")) $("aeArr").onclick = () => { o.arr = !o.arr; keepScroll(paint); };
        if ($("aeEb")) $("aeEb").onclick = () => { if (o.eb) delete o.eb; else o.eb = o.gr && o.gr.c === "tl" ? "tr" : "tl"; keepScroll(paint); };
        if ($("aeLabs")) $("aeLabs").onclick = () => { if (o.lab === false) delete o.lab; else o.lab = false; keepScroll(paint); };
        on("[data-ebc]", "onclick", (x) => { o.eb = x.dataset.ebc; keepScroll(paint); });
        if ($("aeGr")) $("aeGr").onchange = (e) => { if (e.target.value) o.gr = { q: e.target.value, c: (o.gr && o.gr.c) || (o.eb === "tr" ? "tl" : "tr") }; else delete o.gr; later(); };
        if ($("aeGrAx")) $("aeGrAx").onclick = () => { const q = ((FS.CUSTOM_PHYS[o.ph] || {}).ser || []).find((z) => z[0] === o.gr.q) || [o.gr.q, o.gr.q, ""];
          FS.GP.open("gr:" + o.gr.q, { title: `${q[1]}${q[2] ? ` (${q[2]})` : ""} = …`, xl: "t (s)", yl: "", store: o, edit: true, redraw: () => keepScroll(paint) }); };
        on("[data-grc]", "onclick", (x) => { o.gr = Object.assign({}, o.gr, { c: x.dataset.grc }); keepScroll(paint); });
        on("[data-fz]", "onclick", (x) => { if (x.dataset.fz === "1") delete o.fz; else o.fz = +x.dataset.fz; keepScroll(paint); });
        on("[data-pv]", "onchange", (x) => { const v = num(x.value, null); if (v != null) { o.v = o.v || {}; o.v[x.dataset.pv] = v; } later(); });
        on("[data-pb]", "onchange", (x) => { const k = x.dataset.pb, q = FS.CUSTOM_PHYS[o.ph].v.find((r) => r[0] === k); o.v = o.v || {};
          if (x.value === "+") { const kk = newKey(k), cur = FS.customVal(o, k, FS.customDefaults(S)); S.vars.push({ k: kk, label: q[1], unit: q[2], min: q[4], max: q[5], step: q[6], def: cur }); S.sliders.push({ k: kk }); o.v[k] = "$" + kk; }
          else if (x.value) o.v[k] = x.value; else o.v[k] = FS.customVal(o, k, FS.customDefaults(S));
          later(); });
        $("aeUp").onclick = () => { S.objs.splice(S.objs.indexOf(o), 1); S.objs.push(o); keepScroll(paint); };
        $("aeDup").onclick = () => { const c = JSON.parse(JSON.stringify(o)); c.id = nid(); if (c.kind === "phys") { c.x += 0.6; c.y += 0.6; } else c.keys.forEach((k) => { k.x += 0.6; k.y += 0.6; }); S.objs.push(c); sel = c.id; keepScroll(paint); };
        $("aeDel").onclick = () => { S.objs.splice(S.objs.indexOf(o), 1); sel = null; keepScroll(paint); };
      }
      on("[data-vf]", "onchange", (x) => { const [i, f] = x.dataset.vf.split(":"), v = S.vars[+i]; if (!v) return;
        if (f === "label" || f === "unit") v[f] = x.value; else { const n = num(x.value, null); if (n != null) v[f] = n; if (v.min > v.max) [v.min, v.max] = [v.max, v.min]; v.def = Math.max(v.min, Math.min(v.max, v.def)); v.step = +((v.max - v.min) / 100).toPrecision(1) || 0.01; }
        later(); });
      on("[data-vsl]", "onclick", (x) => { const k = x.dataset.vsl, i = S.sliders.findIndex((q) => q.k === k); if (i >= 0) S.sliders.splice(i, 1); else S.sliders.push({ k }); keepScroll(paint); });
      on("[data-vx]", "onclick", (x) => { const v = S.vars[+x.dataset.vx]; if (!v) return; const vk = v.k, d = +v.def;   // objects tied to it keep its start value as a number
        S.vars.splice(+x.dataset.vx, 1); S.sliders = S.sliders.filter((q) => q.k !== vk); delete S.params[vk];
        for (const ob of S.objs) if (ob.v) for (const kk of Object.keys(ob.v)) if (ob.v[kk] === "$" + vk) ob.v[kk] = d;
        keepScroll(paint); });
      $("aeVAdd").onclick = () => { const kk = newKey("v"); S.vars.push({ k: kk, label: "New value", unit: "", min: 0, max: 10, step: 0.1, def: 5 }); keepScroll(paint); };
      $("aeTitle").oninput = (e) => { S.title = e.target.value; };
      $("aeDur").onchange = (e) => { S.dur = Math.max(0.5, Math.min(60, num(e.target.value, 4))); tNow = Math.min(tNow, S.dur); later(); };
      on("[data-loop]", "onclick", (x) => { S.loop = x.dataset.loop === "1"; keepScroll(paint); });
      $("aeNote").oninput = (e) => { S.note = e.target.value; ro(); };
      // the stage: pick, drag (dragging a drawn object at a new time adds a keyframe there)
      const cv = $("aeCv");
      const pt = (e) => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
      cv.onpointerdown = (e) => { const [x, y] = pt(e), r = cv.getBoundingClientRect(), St = FS.customStage(r.width, r.height), tt = curT();
        const hit = S.objs.slice().reverse().find((q) => { const bx = FS.customBox(q, tt, St); return bx && x >= bx[0] - 6 && x <= bx[2] + 6 && y >= bx[1] - 6 && y <= bx[3] + 6; });
        if (!hit) { if (sel) { sel = null; keepScroll(paint); } return; }
        if (playing) { playing = false; tNow = +tt.toFixed(2); }
        const p0 = hit.kind === "phys" ? { x: +hit.x || 0, y: +hit.y || 0 } : FS.customPose(hit, tNow);
        drag = { o: hit, x, y, p0, St, moved: false, was: sel }; sel = hit.id; try { cv.setPointerCapture(e.pointerId); } catch (er) { /* fine */ } };
      cv.onpointermove = (e) => { if (!drag) return; const [x, y] = pt(e), dx = (x - drag.x) / drag.St.u, dy = (y - drag.y) / drag.St.u; if (!drag.moved && Math.hypot(x - drag.x, y - drag.y) < 4) return; drag.moved = true;
        const snap = (v) => Math.round(v * 4) / 4, nx = snap(drag.p0.x + dx), ny = snap(drag.p0.y + dy);
        if (drag.o.kind === "phys") { drag.o.x = nx; drag.o.y = ny; } else setKey(drag.o, tNow, Object.assign({}, drag.p0, { x: nx, y: ny })); };
      cv.onpointerup = () => { if (!drag) return; drag = null; keepScroll(paint); };
      cv.onpointercancel = () => { drag = null; };
    }
    // set (or add) the keyframe of o at time t
    function setKey(o, t, pose) {
      o.keys = o.keys || []; t = +(+t).toFixed(2); let k = o.keys.find((q) => Math.abs(q.t - t) < 0.051);
      if (!k) { k = { t }; o.keys.push(k); o.keys.sort((a, c) => a.t - c.t); }
      k.x = +(+pose.x).toFixed(3); k.y = +(+pose.y).toFixed(3); if (pose.rot) k.rot = +pose.rot; if (pose.sc != null && pose.sc !== 1) k.sc = pose.sc; if (pose.a != null && pose.a !== 1) k.a = pose.a;
    }
    const curT = () => playing ? ((performance.now() - t0) / 1000) % dur() : tNow;
    const ro = () => { const e = $("aeRo"); if (e) try { e.innerHTML = FS.texHTML(FS.customAnim(S).readout(FS.customDefaults(S)), true); } catch (er) { e.textContent = ""; } };
    function run() {
      ro();
      const cv = $("aeCv"), g = cv.getContext("2d");
      const frame = (now) => { if (!document.body.contains(cv)) return; const r = cv.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1), W = Math.max(10, r.width), H = Math.max(10, r.height);
        if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
        g.setTransform(dpr, 0, 0, dpr, 0, 0);
        const t = playing ? (now - t0) / 1000 : tNow;
        if (W > 40 && H > 40) FS.customDraw(S, g, W, H, t, FS.customDefaults(S), { grid: true, sel, at: playing ? null : tNow });
        if (playing) { const tt = S.loop === false ? Math.min(t, dur()) : t % dur(), el = $("aeT"); if (el) { el.value = tt; $("aeTv").textContent = tt.toFixed(2) + " s"; } }
        raf = requestAnimationFrame(frame); };
      raf = requestAnimationFrame(frame);
    }
    paint();
  };
})();
