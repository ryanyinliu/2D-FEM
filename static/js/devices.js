/* Copyright (c) 2026 Ryan Liu. All rights reserved. Multiphysics Studio Student - proprietary; see LICENSE.md.
   Copying, redistributing or reselling this file or the app is prohibited without written permission. */
/* Phone and tablet models -> mesh size limit.
   Each row: brand, model, chip, RAM (GB, base variant), relative speed s (Snapdragon 8 Gen 1 = 1, single-core JavaScript),
   and model codes for auto-detection (Android reports e.g. "SM-S928B" or "Pixel 8 Pro" in the WebView user agent).
   A code is a prefix of the reported model; "=" means the whole name must match, "~" means it appears anywhere.

   Limit = the smaller of
     time:   a normal steady flow + heat solve should finish in about 5 minutes. Measured: 6 094 elements take 72 s
             on the reference machine (s = 1.8); sparse-direct cost grows as N^1.5, so N_time = 6094 (300/72 · s/1.8)^(2/3)
             = 10 690 s^(2/3);
     memory: about 45 kB per element (matrix, LU fill, fields) within 12 % of the RAM (the WebView's share):
             N_mem = 0.12 RAM / 45 kB = 2 667 per GB. */
(function (FS) {
  "use strict";
  const D = [
    // brand, model, chip, RAM, speed, codes
    ["Samsung", "Galaxy S25 Ultra", "Snapdragon 8 Elite", 12, 1.9, ["SM-S938"]],
    ["Samsung", "Galaxy S25 Edge", "Snapdragon 8 Elite", 12, 1.9, ["SM-S937"]],
    ["Samsung", "Galaxy S25+", "Snapdragon 8 Elite", 12, 1.9, ["SM-S936"]],
    ["Samsung", "Galaxy S25", "Snapdragon 8 Elite", 12, 1.9, ["SM-S931"]],
    ["Samsung", "Galaxy S25 FE", "Exynos 2400", 8, 1.35, ["SM-S731"]],
    ["Samsung", "Galaxy S24 Ultra", "Snapdragon 8 Gen 3", 12, 1.5, ["SM-S928"]],
    ["Samsung", "Galaxy S24+", "Exynos 2400 / SD 8 Gen 3", 12, 1.4, ["SM-S926"]],
    ["Samsung", "Galaxy S24", "Exynos 2400 / SD 8 Gen 3", 8, 1.4, ["SM-S921"]],
    ["Samsung", "Galaxy S24 FE", "Exynos 2400e", 8, 1.3, ["SM-S721"]],
    ["Samsung", "Galaxy S23 Ultra", "Snapdragon 8 Gen 2", 12, 1.3, ["SM-S918"]],
    ["Samsung", "Galaxy S23+", "Snapdragon 8 Gen 2", 8, 1.3, ["SM-S916"]],
    ["Samsung", "Galaxy S23", "Snapdragon 8 Gen 2", 8, 1.3, ["SM-S911"]],
    ["Samsung", "Galaxy S23 FE", "Exynos 2200 / SD 8 Gen 1", 8, 1.0, ["SM-S711"]],
    ["Samsung", "Galaxy S22 Ultra", "Snapdragon 8 Gen 1 / Exynos 2200", 12, 1.0, ["SM-S908"]],
    ["Samsung", "Galaxy S22+", "Snapdragon 8 Gen 1 / Exynos 2200", 8, 1.0, ["SM-S906"]],
    ["Samsung", "Galaxy S22", "Snapdragon 8 Gen 1 / Exynos 2200", 8, 1.0, ["SM-S901"]],
    ["Samsung", "Galaxy S21 Ultra", "Exynos 2100 / SD 888", 12, 0.85, ["SM-G998"]],
    ["Samsung", "Galaxy S21+", "Exynos 2100 / SD 888", 8, 0.85, ["SM-G996"]],
    ["Samsung", "Galaxy S21", "Exynos 2100 / SD 888", 8, 0.85, ["SM-G991"]],
    ["Samsung", "Galaxy S21 FE", "Snapdragon 888", 6, 0.85, ["SM-G990"]],
    ["Samsung", "Galaxy S20 Ultra", "Exynos 990 / SD 865", 12, 0.7, ["SM-G988"]],
    ["Samsung", "Galaxy S20+", "Exynos 990 / SD 865", 8, 0.7, ["SM-G985", "SM-G986"]],
    ["Samsung", "Galaxy S20", "Exynos 990 / SD 865", 8, 0.7, ["SM-G980", "SM-G981"]],
    ["Samsung", "Galaxy S20 FE", "SD 865 / Exynos 990", 6, 0.7, ["SM-G780", "SM-G781"]],
    ["Samsung", "Galaxy Note20 Ultra", "Exynos 990 / SD 865+", 12, 0.75, ["SM-N985", "SM-N986"]],
    ["Samsung", "Galaxy Note20", "Exynos 990 / SD 865+", 8, 0.75, ["SM-N980", "SM-N981"]],
    ["Samsung", "Galaxy Z Fold7", "Snapdragon 8 Elite", 12, 1.9, ["SM-F966"]],
    ["Samsung", "Galaxy Z Flip7", "Exynos 2500", 12, 1.6, ["SM-F766"]],
    ["Samsung", "Galaxy Z Fold6", "Snapdragon 8 Gen 3", 12, 1.5, ["SM-F956"]],
    ["Samsung", "Galaxy Z Flip6", "Snapdragon 8 Gen 3", 12, 1.5, ["SM-F741"]],
    ["Samsung", "Galaxy Z Fold5", "Snapdragon 8 Gen 2", 12, 1.3, ["SM-F946"]],
    ["Samsung", "Galaxy Z Flip5", "Snapdragon 8 Gen 2", 8, 1.3, ["SM-F731"]],
    ["Samsung", "Galaxy Z Fold4", "Snapdragon 8+ Gen 1", 12, 1.1, ["SM-F936"]],
    ["Samsung", "Galaxy Z Flip4", "Snapdragon 8+ Gen 1", 8, 1.1, ["SM-F721"]],
    ["Samsung", "Galaxy Z Fold3", "Snapdragon 888", 12, 0.85, ["SM-F926"]],
    ["Samsung", "Galaxy Z Flip3", "Snapdragon 888", 8, 0.85, ["SM-F711"]],
    ["Samsung", "Galaxy A56", "Exynos 1580", 8, 0.75, ["SM-A566"]],
    ["Samsung", "Galaxy A55", "Exynos 1480", 8, 0.65, ["SM-A556"]],
    ["Samsung", "Galaxy A54", "Exynos 1380", 6, 0.55, ["SM-A546"]],
    ["Samsung", "Galaxy A53", "Exynos 1280", 6, 0.45, ["SM-A536"]],
    ["Samsung", "Galaxy A52 / A52s", "SD 720G / 778G", 6, 0.5, ["SM-A525", "SM-A526", "SM-A528"]],
    ["Samsung", "Galaxy A36", "Snapdragon 6 Gen 3", 6, 0.55, ["SM-A366"]],
    ["Samsung", "Galaxy A35", "Exynos 1380", 6, 0.55, ["SM-A356"]],
    ["Samsung", "Galaxy A34", "Dimensity 1080", 6, 0.55, ["SM-A346"]],
    ["Samsung", "Galaxy A25", "Exynos 1280", 6, 0.45, ["SM-A256"]],
    ["Samsung", "Galaxy A24", "Helio G99", 6, 0.4, ["SM-A245"]],
    ["Samsung", "Galaxy A16", "Helio G99 / Dimensity 6300", 4, 0.4, ["SM-A165", "SM-A166"]],
    ["Samsung", "Galaxy A15", "Helio G99 / Dimensity 6100+", 4, 0.38, ["SM-A155", "SM-A156"]],
    ["Samsung", "Galaxy A14", "Helio G80 / Exynos 850", 4, 0.25, ["SM-A145", "SM-A146"]],
    ["Samsung", "Galaxy A13", "Exynos 850", 4, 0.2, ["SM-A135", "SM-A137"]],
    ["Samsung", "Galaxy A12", "Helio P35", 3, 0.15, ["SM-A125", "SM-A127"]],
    ["Samsung", "Galaxy Tab S10 Ultra", "Dimensity 9300+", 12, 1.5, ["SM-X920", "SM-X926"]],
    ["Samsung", "Galaxy Tab S10+", "Dimensity 9300+", 12, 1.5, ["SM-X820", "SM-X826"]],
    ["Samsung", "Galaxy Tab S9 Ultra", "Snapdragon 8 Gen 2", 12, 1.3, ["SM-X910", "SM-X916"]],
    ["Samsung", "Galaxy Tab S9+", "Snapdragon 8 Gen 2", 12, 1.3, ["SM-X810", "SM-X816"]],
    ["Samsung", "Galaxy Tab S9", "Snapdragon 8 Gen 2", 8, 1.3, ["SM-X710", "SM-X716"]],
    ["Samsung", "Galaxy Tab S9 FE", "Exynos 1380", 6, 0.55, ["SM-X510", "SM-X516"]],
    ["Samsung", "Galaxy Tab S8 Ultra", "Snapdragon 8 Gen 1", 12, 1.0, ["SM-X900", "SM-X906"]],
    ["Samsung", "Galaxy Tab S8+", "Snapdragon 8 Gen 1", 8, 1.0, ["SM-X800", "SM-X806"]],
    ["Samsung", "Galaxy Tab S8", "Snapdragon 8 Gen 1", 8, 1.0, ["SM-X700", "SM-X706"]],
    ["Samsung", "Galaxy Tab S7+", "Snapdragon 865+", 6, 0.75, ["SM-T970", "SM-T975", "SM-T976"]],
    ["Samsung", "Galaxy Tab S7", "Snapdragon 865+", 6, 0.75, ["SM-T870", "SM-T875"]],
    ["Samsung", "Galaxy Tab S7 FE", "Snapdragon 750G", 4, 0.45, ["SM-T730", "SM-T733", "SM-T736"]],
    ["Samsung", "Galaxy Tab S6 Lite", "Exynos 9611 / SD 720G", 4, 0.3, ["SM-P610", "SM-P613", "SM-P615", "SM-P620", "SM-P625"]],
    ["Samsung", "Galaxy Tab A9+", "Snapdragon 695", 4, 0.45, ["SM-X210", "SM-X216"]],
    ["Google", "Pixel 10 Pro Fold", "Tensor G5", 16, 1.2, ["=PIXEL 10 PRO FOLD"]],
    ["Google", "Pixel 10 Pro XL", "Tensor G5", 16, 1.2, ["=PIXEL 10 PRO XL"]],
    ["Google", "Pixel 10 Pro", "Tensor G5", 16, 1.2, ["=PIXEL 10 PRO"]],
    ["Google", "Pixel 10", "Tensor G5", 12, 1.2, ["=PIXEL 10"]],
    ["Google", "Pixel 9 Pro Fold", "Tensor G4", 16, 1.05, ["=PIXEL 9 PRO FOLD"]],
    ["Google", "Pixel 9 Pro XL", "Tensor G4", 16, 1.05, ["=PIXEL 9 PRO XL"]],
    ["Google", "Pixel 9 Pro", "Tensor G4", 16, 1.05, ["=PIXEL 9 PRO"]],
    ["Google", "Pixel 9", "Tensor G4", 12, 1.05, ["=PIXEL 9"]],
    ["Google", "Pixel 9a", "Tensor G4", 8, 1.05, ["=PIXEL 9A"]],
    ["Google", "Pixel 8 Pro", "Tensor G3", 12, 0.95, ["=PIXEL 8 PRO"]],
    ["Google", "Pixel 8", "Tensor G3", 8, 0.95, ["=PIXEL 8"]],
    ["Google", "Pixel 8a", "Tensor G3", 8, 0.95, ["=PIXEL 8A"]],
    ["Google", "Pixel Fold", "Tensor G2", 12, 0.9, ["=PIXEL FOLD"]],
    ["Google", "Pixel Tablet", "Tensor G2", 8, 0.9, ["=PIXEL TABLET"]],
    ["Google", "Pixel 7 Pro", "Tensor G2", 12, 0.9, ["=PIXEL 7 PRO"]],
    ["Google", "Pixel 7", "Tensor G2", 8, 0.9, ["=PIXEL 7"]],
    ["Google", "Pixel 7a", "Tensor G2", 8, 0.9, ["=PIXEL 7A"]],
    ["Google", "Pixel 6 Pro", "Tensor", 12, 0.85, ["=PIXEL 6 PRO"]],
    ["Google", "Pixel 6", "Tensor", 8, 0.85, ["=PIXEL 6"]],
    ["Google", "Pixel 6a", "Tensor", 6, 0.85, ["=PIXEL 6A"]],
    ["Google", "Pixel 5a", "Snapdragon 765G", 6, 0.5, ["=PIXEL 5A"]],
    ["Google", "Pixel 5", "Snapdragon 765G", 8, 0.5, ["=PIXEL 5"]],
    ["Google", "Pixel 4a", "Snapdragon 730G", 6, 0.45, ["=PIXEL 4A", "=PIXEL 4A (5G)"]],
    ["OnePlus", "OnePlus 13", "Snapdragon 8 Elite", 12, 1.9, ["CPH2653", "CPH2655"]],
    ["OnePlus", "OnePlus 12", "Snapdragon 8 Gen 3", 12, 1.5, ["CPH2573", "CPH2581", "CPH2583"]],
    ["OnePlus", "OnePlus 12R", "Snapdragon 8 Gen 2", 8, 1.3, ["CPH2585", "CPH2609"]],
    ["OnePlus", "OnePlus 11", "Snapdragon 8 Gen 2", 8, 1.3, ["CPH2447", "CPH2449", "CPH2451"]],
    ["OnePlus", "OnePlus 10 Pro", "Snapdragon 8 Gen 1", 8, 1.0, ["NE2210", "NE2211", "NE2213", "NE2215"]],
    ["OnePlus", "OnePlus 9 Pro", "Snapdragon 888", 8, 0.85, ["LE2120", "LE2121", "LE2123", "LE2125", "LE2127"]],
    ["OnePlus", "OnePlus 9", "Snapdragon 888", 8, 0.85, ["LE2110", "LE2111", "LE2113", "LE2115", "LE2117"]],
    ["OnePlus", "OnePlus Nord 3", "Dimensity 9000", 8, 1.0, ["CPH2491", "CPH2493"]],
    ["Xiaomi", "Xiaomi 15 / 15 Pro", "Snapdragon 8 Elite", 12, 1.9, ["~XIAOMI 15"]],
    ["Xiaomi", "Xiaomi 14 / 14 Ultra", "Snapdragon 8 Gen 3", 12, 1.5, ["~XIAOMI 14"]],
    ["Xiaomi", "Xiaomi 13 / 13 Pro", "Snapdragon 8 Gen 2", 8, 1.3, ["~XIAOMI 13"]],
    ["Xiaomi", "Xiaomi 12 / 12 Pro", "Snapdragon 8 Gen 1", 8, 1.0, ["~XIAOMI 12"]],
    ["Xiaomi", "POCO F6 / F6 Pro", "SD 8s Gen 3 / 8 Gen 2", 8, 1.3, ["~POCO F6"]],
    ["Xiaomi", "POCO F5", "Snapdragon 7+ Gen 2", 8, 0.95, ["~POCO F5"]],
    ["Xiaomi", "POCO X6 Pro", "Dimensity 8300 Ultra", 8, 0.95, ["~POCO X6"]],
    ["Xiaomi", "Redmi Note 13 Pro", "SD 7s Gen 2 / Helio G99", 8, 0.5, ["~REDMI NOTE 13 PRO"]],
    ["Xiaomi", "Redmi Note 13", "Snapdragon 685", 6, 0.35, ["~REDMI NOTE 13"]],
    ["Xiaomi", "Redmi Note 12", "Snapdragon 685", 4, 0.35, ["~REDMI NOTE 12"]],
    ["Motorola", "Edge 50 Pro / Ultra", "SD 7 Gen 3 / 8s Gen 3", 12, 0.9, ["~EDGE 50"]],
    ["Motorola", "Edge 40 / 40 Pro", "Dimensity 8020 / SD 8 Gen 2", 8, 0.95, ["~EDGE 40"]],
    ["Motorola", "Razr 50 / 50 Ultra", "Dimensity 7300X / SD 8s Gen 3", 8, 0.9, ["~RAZR 50"]],
    ["Motorola", "Moto G84", "Snapdragon 695", 8, 0.45, ["~MOTO G84"]],
    ["Motorola", "Moto G Power 5G", "Dimensity 7020", 8, 0.45, ["~MOTO G POWER"]],
    ["Motorola", "Moto G54", "Dimensity 7020", 8, 0.45, ["~MOTO G54"]],
    ["Sony", "Xperia 1 VI", "Snapdragon 8 Gen 3", 12, 1.5, ["XQ-EC"]],
    ["Sony", "Xperia 1 V", "Snapdragon 8 Gen 2", 12, 1.3, ["XQ-DQ"]],
    ["Sony", "Xperia 5 V", "Snapdragon 8 Gen 2", 8, 1.3, ["XQ-DE"]],
    ["Sony", "Xperia 10 V", "Snapdragon 695", 6, 0.45, ["XQ-DC"]],
    ["Nothing", "Phone (2)", "Snapdragon 8+ Gen 1", 8, 1.1, ["=A065"]],
    ["Nothing", "Phone (2a)", "Dimensity 7200 Pro", 8, 0.65, ["=A142"]],
    ["Nothing", "Phone (1)", "Snapdragon 778G+", 8, 0.55, ["=A063"]],
    ["Oppo", "Find X8 / X8 Pro", "Dimensity 9400", 12, 1.8, ["~FIND X8"]],
    ["Vivo", "X200 / X200 Pro", "Dimensity 9400", 12, 1.8, ["~VIVO X200"]],
    ["Other", "Generic 16 GB (flagship 2024+)", "—", 16, 1.5, []],
    ["Other", "Generic 12 GB (flagship)", "—", 12, 1.2, []],
    ["Other", "Generic 8 GB (upper mid-range)", "—", 8, 0.8, []],
    ["Other", "Generic 6 GB (mid-range)", "—", 6, 0.5, []],
    ["Other", "Generic 4 GB (budget)", "—", 4, 0.35, []],
    ["Other", "Generic 3 GB (entry)", "—", 3, 0.25, []],
    ["Other", "Generic 2 GB (low end)", "—", 2, 0.2, []]
  ];
  const r500 = (v) => Math.max(1000, Math.round(v / 500) * 500);
  FS.deviceCells = (d) => {
    const time = 10690 * Math.pow(d.speed, 2 / 3), mem = 2667 * d.ram;
    return { max: r500(Math.min(time, mem)), time: r500(time), mem: r500(mem), by: time <= mem ? "time" : "memory" };
  };
  FS.DEVICES = D.map(([brand, name, chip, ram, speed, codes]) => {
    const d = { id: (brand + " " + name).toLowerCase().replace(/[^a-z0-9]+/g, "-"), brand, name, chip, ram, speed, codes };
    d.cells = FS.deviceCells(d).max; return d;
  });
  FS.deviceById = (id) => FS.DEVICES.find((d) => d.id === id) || null;
  /* model string from the user agent: "Mozilla/5.0 (Linux; Android 14; SM-S928B Build/UP1A...)" -> "SM-S928B" */
  FS.uaModel = (ua) => {
    const m = /Android [\d.]+;\s*([^;)]+?)(?:\s+Build\/|\)|;)/i.exec(ua || "");
    const s = m ? m[1].trim() : "";
    return s && s !== "K" && !/^wv$/i.test(s) ? s : "";
  };
  /* best device for a reported model string; null if unknown */
  FS.matchDevice = (model) => {
    const M = String(model || "").toUpperCase().replace(/\s+/g, " ").trim(); if (!M) return null;
    let best = null, bestLen = 0;
    for (const d of FS.DEVICES) for (const c of d.codes) {
      let ok = false;
      if (c[0] === "=") ok = M === c.slice(1);
      else if (c[0] === "~") ok = M.includes(c.slice(1));
      else ok = M.startsWith(c);
      if (ok && c.length > bestLen) { best = d; bestLen = c.length; }
    }
    return best;
  };
  /* a generic row from the RAM the browser reports (navigator.deviceMemory is capped at 8) */
  FS.genericDevice = (ramGB) => {
    const g = FS.DEVICES.filter((d) => d.brand === "Other").sort((a, b) => a.ram - b.ram);
    let pick = g[0]; for (const d of g) if (d.ram <= (ramGB || 4)) pick = d; return pick;
  };
})(FS);
if (typeof module !== "undefined") module.exports = FS;
