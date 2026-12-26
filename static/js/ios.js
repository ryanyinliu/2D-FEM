/* Copyright (c) 2026 Ryan Liu. All rights reserved. Multiphysics Studio Student - proprietary; see LICENSE.md.
   Copying, redistributing or reselling this file or the app is prohibited without written permission. */
/* ios.js - what differs on iPhone and iPad. Does nothing on Android or in a browser.
   1. Texts that name the store or Android features are replaced when a sheet opens.
   2. The full-screen view gets a visible Exit button (its swipe-up exit is the iPhone's own home gesture, and there is no Back button).
   3. The screen stays on while a solve runs (iOS pauses the app when the screen locks or the user switches apps). */
(function () {
  "use strict";
  const C = window.Capacitor; if (!(C && C.getPlatform && C.getPlatform() === "ios")) return;
  document.documentElement.classList.add("ios");
  /* each pair: text as the app has it, text on iOS */
  const T = [
    ["(for Google Play, its Terms of Service, including Family Library where offered)", "(for the App Store, Apple's Media Services Terms and Conditions and Apple's standard Licensed Application End User License Agreement, including Family Sharing where offered; where that agreement and this one differ, Apple's applies)"],
    ["infringing copies to Google Play, other stores", "infringing copies to Apple, other stores"],
    ["Background solving and the progress bubble", "Solving while you do something else"],
    ["In the browser a solve keeps running while this tab stays open; the tab title shows the progress and the time left.", "The screen stays on while a solve runs. If you switch to another app or lock the device, iOS pauses the solve; it continues when you come back."]
  ];
  const fix = (root) => { const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); for (let n = w.nextNode(); n; n = w.nextNode()) { const s = n.nodeValue; if (s.length < 20) continue; let t = s; for (const [a, b] of T) if (t.includes(a)) t = t.replace(a, b); if (t !== s) n.nodeValue = t; } };
  const start = () => {
    const sheet = document.getElementById("sheet"), busy = document.getElementById("busy");
    if (sheet) { new MutationObserver((L) => { for (const m of L) for (const n of m.addedNodes) if (n.nodeType === 1) fix(n); }).observe(sheet, { childList: true, subtree: true }); fix(sheet); }
    const exitBtn = () => { const v = document.getElementById("vib"); if (!v || v.querySelector(".ios-exit")) return; const b = document.createElement("button"); b.className = "ios-exit"; b.type = "button"; b.textContent = "✕ Exit";
      for (const e of ["pointerdown", "pointerup", "touchstart", "touchend"]) b.addEventListener(e, (x) => x.stopPropagation());
      b.onclick = (e) => { e.stopPropagation(); document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true })); }; v.appendChild(b); };
    new MutationObserver(exitBtn).observe(document.body, { childList: true, subtree: false }); exitBtn();
    if (!busy || !navigator.wakeLock) return;
    let lock = null, want = false;
    const sync = async () => { want = !busy.classList.contains("hidden") && document.visibilityState === "visible";
      try { if (want && !lock) { const l = await navigator.wakeLock.request("screen"); if (!want) { l.release(); return; } lock = l; l.addEventListener("release", () => { if (lock === l) lock = null; }); } else if (!want && lock) { const l = lock; lock = null; await l.release(); } } catch (e) { /* low-power mode can refuse it: the solve still runs */ } };
    new MutationObserver(sync).observe(busy, { attributes: true, attributeFilter: ["class"] }); document.addEventListener("visibilitychange", sync); sync();
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
