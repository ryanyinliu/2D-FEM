/* Copyright (c) 2026 Ryan Liu. All rights reserved. Multiphysics Studio Student - proprietary; see LICENSE.md.
   Copying, redistributing or reselling this file or the app is prohibited without written permission. */
/* classpack.js - class packs (a teacher's lessons and problems in one file) and the results file a student
   sends back. Both files are sealed with AES-256-GCM, so they cannot be read or edited in a text editor:
   any change to a sealed file makes it fail to open. Inside a results file every event (an answer tried,
   a hint or solution opened, a lesson finished) is linked to the one before by a SHA-256 hash chain, and
   the teacher's app re-marks every answer against its own copy of the pack instead of trusting a
   "solved" flag. The student's progress on the device is sealed the same way.
   Limits: the app works offline, so the keys live in the app. A student who takes the app apart could in
   principle forge a file; the seal stops editing by hand, copying a classmate's file and changing a log.
   FS.ClassPack: newPack, sealPack, openPack, newLog, addEvent, sealLog, openLog, sealResults,
   openResults, verifyChain, grade, deviceId. Every crypto call returns a promise. */
var FS = (typeof FS !== "undefined") ? FS : {};
(function (FS) {
  "use strict";
  const C = (typeof globalThis !== "undefined" && globalThis.crypto) || (typeof window !== "undefined" && window.crypto);
  const S = () => { if (!C || !C.subtle) throw new Error("This device cannot open sealed files (no Web Crypto)"); return C.subtle; };
  const enc = new TextEncoder(), dec = new TextDecoder();
  const b64 = (u) => { let s = ""; const a = new Uint8Array(u); for (let i = 0; i < a.length; i += 0x8000) s += String.fromCharCode.apply(null, a.subarray(i, i + 0x8000)); return btoa(s); };
  const unb64 = (s) => { const t = atob(String(s || "")), a = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) a[i] = t.charCodeAt(i); return a; };
  const rnd = (n) => { const a = new Uint8Array(n); C.getRandomValues(a); return a; };
  const hex = (u) => [...new Uint8Array(u)].map((x) => x.toString(16).padStart(2, "0")).join("");
  // the app's part of every key (stored scrambled so it is not one plain string in the code)
  const AK = [151, 245, 153, 143, 204, 29, 102, 129, 4, 204, 77, 205, 57, 171, 105, 168, 195, 154, 159, 92, 20, 33, 65, 8, 72, 209, 22, 191, 214, 130, 203, 211];
  const appKey = () => Uint8Array.from(AK, (c, i) => c ^ ((i * 29 + 71) & 255));
  const cat = (...parts) => { const n = parts.reduce((s, p) => s + p.length, 0), o = new Uint8Array(n); let k = 0; parts.forEach((p) => { o.set(p, k); k += p.length; }); return o; };
  async function keyFor(secret, salt, info) {
    const base = await S().importKey("raw", cat(appKey(), secret || new Uint8Array(0)), "HKDF", false, ["deriveKey"]);
    return S().deriveKey({ name: "HKDF", hash: "SHA-256", salt: enc.encode(salt), info: enc.encode(info) }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  }
  async function seal(key, obj, aad) {
    const iv = rnd(12), ct = await S().encrypt({ name: "AES-GCM", iv, additionalData: enc.encode(aad) }, key, enc.encode(JSON.stringify(obj)));
    return { iv: b64(iv), data: b64(ct) };
  }
  async function unseal(key, env, aad) {
    let pt; try { pt = await S().decrypt({ name: "AES-GCM", iv: unb64(env.iv), additionalData: enc.encode(aad) }, key, unb64(env.data)); } catch (e) { throw new Error("sealed"); }
    return JSON.parse(dec.decode(pt));
  }
  const sha = async (s) => hex(await S().digest("SHA-256", enc.encode(s)));
  const uid = (p) => p + Date.now().toString(36) + hex(rnd(4));

  const CP = {};
  CP.FORMAT_PACK = "fluidsim2d-pack"; CP.FORMAT_RESULTS = "fluidsim2d-results";
  CP.newPack = () => ({ id: uid("pk-"), secret: b64(rnd(32)), title: "", teacher: "", note: "", hideSol: false, items: [] });

  /* ---- the pack file: plain label outside (title, teacher, item count), everything else sealed. The
     outer label is bound to the seal, so changing it also stops the file opening. */
  const packAAD = (o) => [CP.FORMAT_PACK, 1, o.id, o.title, o.teacher, o.count].join("|");
  CP.sealPack = async (pack, content) => {
    const outer = { format: CP.FORMAT_PACK, version: 1, id: pack.id, title: pack.title || "Class pack", teacher: pack.teacher || "", count: content.length };
    const body = { id: pack.id, secret: pack.secret, title: outer.title, teacher: outer.teacher, note: pack.note || "", hideSol: !!pack.hideSol, made: Date.now(), items: content };
    return JSON.stringify(Object.assign(outer, await seal(await keyFor(null, pack.id, "fsm-pack-v1"), body, packAAD(outer))));
  };
  CP.isPackText = (t) => { try { const o = JSON.parse(t); return !!o && o.format === CP.FORMAT_PACK; } catch (e) { return false; } };
  CP.openPack = async (text) => {
    let o; try { o = JSON.parse(text); } catch (e) { throw new Error("That file is not a class pack"); }
    if (!o || o.format !== CP.FORMAT_PACK || !o.data) throw new Error("That file is not a class pack");
    let b; try { b = await unseal(await keyFor(null, o.id, "fsm-pack-v1"), o, packAAD(o)); } catch (e) { throw new Error("This class pack was changed after the teacher made it, so it cannot be opened"); }
    if (b.id !== o.id || !Array.isArray(b.items)) throw new Error("This class pack is damaged");
    return b;
  };

  /* ---- the student's log: events linked by a hash chain, kept sealed on the device */
  const devKey = (pack) => keyFor(unb64(pack.secret), pack.id, "fsm-log-v1");
  const resKey = (pack) => keyFor(unb64(pack.secret), pack.id, "fsm-results-v1");
  CP.newLog = (pack, student, device) => ({ pack: pack.id, student: student || "", device: device || "", started: Date.now(), head: "0", events: [] });
  const link = (prev, e) => JSON.stringify([prev, e.k, e.i, e.s == null ? null : e.s, e.v == null ? null : e.v, e.t]);
  // k: "open" | "try" | "hint" | "sol" | "done"; i: item key; s: step (lessons); v: the answer typed
  CP.addEvent = async (log, k, i, s, v) => {
    const e = { k, i, s: s == null ? null : s, v: v == null ? null : v, t: Date.now() };
    if (log.events.length && e.t < log.events[log.events.length - 1].t) e.t = log.events[log.events.length - 1].t;
    e.h = await sha(link(log.head, e)); log.events.push(e); log.head = e.h; return e;
  };
  CP.verifyChain = async (log) => { let h = "0"; for (const e of log.events || []) { const x = await sha(link(h, e)); if (x !== e.h) return false; h = x; } return h === (log.head || "0"); };
  CP.sealLog = async (pack, log) => JSON.stringify(await seal(await devKey(pack), log, "log|" + pack.id));
  CP.openLog = async (pack, text) => { const o = JSON.parse(text); return unseal(await devKey(pack), o, "log|" + pack.id); };

  /* ---- the results file a student sends back */
  const resAAD = (o) => [CP.FORMAT_RESULTS, 1, o.pack, o.student].join("|");
  CP.sealResults = async (pack, log, extra) => {
    const outer = { format: CP.FORMAT_RESULTS, version: 1, pack: pack.id, packTitle: pack.title, student: log.student };
    const body = Object.assign({ pack: pack.id, student: log.student, device: log.device, started: log.started, sent: Date.now(), head: log.head, events: log.events }, extra || {});
    return JSON.stringify(Object.assign(outer, await seal(await resKey(pack), body, resAAD(outer))));
  };
  CP.isResultsText = (t) => { try { const o = JSON.parse(t); return !!o && o.format === CP.FORMAT_RESULTS; } catch (e) { return false; } };
  // packOf(id) -> the teacher's own pack (with its secret), or null
  CP.openResults = async (text, packOf) => {
    let o; try { o = JSON.parse(text); } catch (e) { throw new Error("That file is not a results file"); }
    if (!o || o.format !== CP.FORMAT_RESULTS || !o.data) throw new Error("That file is not a results file");
    const pack = packOf(o.pack); if (!pack) throw new Error(`These results are for “${o.packTitle || "a class pack"}”, which is not one of your packs on this device`);
    let b; try { b = await unseal(await resKey(pack), o, resAAD(o)); } catch (e) { throw new Error(`The results file from ${o.student || "a student"} was changed after it was made, so it was not imported`); }
    if (b.pack !== o.pack || b.student !== o.student) throw new Error("This results file is damaged");
    b.chainOK = await CP.verifyChain(b); b.fp = (await sha(o.data)).slice(0, 16);
    return { pack, res: b };
  };

  CP.deviceId = (LS) => { let d = LS.get("fsm.deviceId", ""); if (!d) { d = "d-" + hex(rnd(8)); LS.set("fsm.deviceId", d); } return d; };

  /* ---- marking: every answer is re-marked here against the pack's own answers */
  const judge = (v, ans, tol) => FS.judgeAnswer ? FS.judgeAnswer(+v, +ans, tol || 0.02).ok : Math.abs(+v / +ans - 1) <= (tol || 0.02);
  const lastStep = (l) => l.steps[l.steps.length - 1];
  // the questions inside an item: [{ s, answer, tol }]; s = step index (lessons) or null (problems)
  CP.questions = (item) => {
    if (item.t === "prob") return [{ s: null, answer: item.prob.answer, tol: item.prob.tol }];
    const q = []; item.lesson.steps.forEach((st, s) => { if (st.check && st.check.q && isFinite(st.check.answer)) q.push({ s, answer: st.check.answer, tol: st.check.tol }); });
    const f = lastStep(item.lesson); if (f && f.solution && isFinite(f.solution.answer)) q.push({ s: item.lesson.steps.length - 1, answer: f.solution.answer, tol: f.solution.tol });
    return q;
  };
  // progress from a log (the student's own view and the teacher's marking use the same code)
  CP.progress = (items, events) => {
    const out = {};
    items.forEach((it) => {
      const qs = CP.questions(it), ev = events.filter((e) => e.i === it.key);
      const per = qs.map((q) => { const tries = ev.filter((e) => e.k === "try" && (e.s == null ? null : e.s) === q.s), okAt = tries.find((e) => judge(e.v, q.answer, q.tol));
        const sol = ev.find((e) => (e.k === "sol") && (e.s == null ? null : e.s) === q.s);
        return { s: q.s, tries: tries.length, ok: !!okAt, okAt: okAt ? okAt.t : null, solFirst: !!(sol && (!okAt || sol.t < okAt.t)), hints: ev.filter((e) => e.k === "hint" && (e.s == null ? null : e.s) === q.s).length }; });
      const open = ev.find((e) => e.k === "open"), done = ev.find((e) => e.k === "done");
      out[it.key] = { qs: per, nOk: per.filter((p) => p.ok).length, n: per.length, opened: open ? open.t : null, done: done ? done.t : null,
        complete: per.length ? per.every((p) => p.ok) && (it.t === "prob" || !!done) : !!done };
    });
    return out;
  };
  // grade one results file; others = earlier results for the same pack (to spot shared devices and copies)
  CP.grade = (packBody, res, others) => {
    const prog = CP.progress(packBody.items, res.events || []), flags = [];
    if (!res.chainOK) flags.push("The answer log was altered");
    const ev = res.events || [];
    for (let k = 1; k < ev.length; k++) if (ev[k].t < ev[k - 1].t) { flags.push("Times in the log go backwards"); break; }
    if (ev.length && (ev[0].t < (res.started || 0) - 60e3 || ev[ev.length - 1].t > (res.sent || 0) + 60e3)) flags.push("Log times fall outside the work period");
    if (res.sent > Date.now() + 10 * 60e3) flags.push("Sent from a device with a wrong clock");
    if (ev.some((e) => e.k === "reset")) flags.push("Saved progress was changed outside the app and had to restart");
    if (packBody.hideSol && ev.some((e) => e.k === "sol" || e.k === "hint")) flags.push("Opened solutions that this pack hides");
    (others || []).forEach((o) => {
      if (o.device === res.device && o.student.trim().toLowerCase() !== res.student.trim().toLowerCase()) flags.push(`Same device as ${o.student}`);
      if (o.head === res.head && ev.length && o.student.trim().toLowerCase() !== res.student.trim().toLowerCase()) flags.push(`Identical answer log to ${o.student}`);
    });
    const tot = packBody.items.reduce((s, it) => s + prog[it.key].n, 0), ok = packBody.items.reduce((s, it) => s + prog[it.key].nOk, 0);
    const solFirst = packBody.items.reduce((s, it) => s + prog[it.key].qs.filter((q) => q.solFirst).length, 0);
    return { prog, flags: flags.filter((f, i, a) => a.indexOf(f) === i), ok, tot, solFirst, complete: packBody.items.filter((it) => prog[it.key].complete).length };
  };
  FS.ClassPack = CP;
})(FS);
if (typeof module !== "undefined") module.exports = FS;
