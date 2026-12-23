/* Copyright (c) 2026 Ryan Liu. All rights reserved. Multiphysics Studio Student - proprietary; see LICENSE.md.
   Copying, redistributing or reselling this file or the app is prohibited without written permission. */
/* reaxworker.js - runs ReaxFF molecular dynamics off the page thread for the molecular lab (molui.js).
   Messages in:  {type:"init", spec}  {type:"run", on}  {type:"set", o}  {type:"frames"}
   Messages out: {type:"frame", s, hist}  {type:"frames", frames, el, box}  {type:"error", message} */
self.FS = {};
importScripts("reaxff.js");
let R = null, running = false, sent = 0, gen = 0;
function post() {
  const s = R.snapshot(), hist = R.md.history.slice(sent); sent = R.md.history.length;
  postMessage({ type: "frame", s, hist }, [s.x.buffer, s.q.buffer]);
}
function loop(g) {
  if (!running || !R || g !== gen) return;
  try { R.advance(40); post(); } catch (e) { running = false; postMessage({ type: "error", message: e.message }); return; }
  setTimeout(() => loop(g), 0);
}
onmessage = (e) => {
  const m = e.data;
  try {
    if (m.type === "init") { running = false; gen++; R = new FS.ReaxRunner(m.spec); sent = 0; post(); }
    else if (m.type === "set") { if (R) R.set(m.o); }
    else if (m.type === "run") { const was = running; running = !!m.on; if (running && !was) { gen++; loop(gen); } }
    else if (m.type === "frames") postMessage({ type: "frames", frames: R ? R.frames : [], el: R ? R.sys.el : [], box: R ? R.sys.box : null });
  } catch (err) { postMessage({ type: "error", message: err.message }); }
};
