// End-to-end test of the FluidSim 2D GUI (static/index.html) against the fem2d server.
// Sketches with taps and the Type-XY sheet, sets BCs by tapping edges, solves (steady and
// transient) and checks the reported conservation.   python3 app.py &  node tests/gui_e2e.js [outdir]
const { chromium, devices } = require('playwright');
const out = process.argv[2] || '.';
const fail = (m) => { console.error('FAIL:', m); process.exitCode = 1; };
async function session(browser, opts, name, fn) {
  const ctx = await browser.newContext(opts), page = await ctx.newPage(), errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto('http://127.0.0.1:8765/');
  await page.evaluate(() => localStorage.clear()); await page.reload(); await page.waitForTimeout(600);
  if (await page.isVisible('#sheet #bOk')) await page.click('#sheet #bOk');          // first-run help
  await fn(page);
  console.log(`[${name}] JS errors:`, errors.length ? errors : 'none');
  if (errors.length) fail(name + ' had JS errors');
  await ctx.close();
}
const W = (page, x, y) => page.evaluate(([x, y]) => { const a = window.__app, r = document.getElementById('cv').getBoundingClientRect(); return [r.left + a.V.sx(x), r.top + a.V.sy(y)]; }, [x, y]);
const tap = async (page, x, y) => { const [a, b] = await W(page, x, y); await page.mouse.click(a, b); await page.waitForTimeout(60); };
const act = (page, a) => page.click(`#toolbar [data-act="${a}"]`);
const tab = (page, t) => page.click(`#tabs [data-tab="${t}"]`);
async function typeXY(page, x, y) { await act(page, 'xy'); await page.fill('#ax', String(x)); await page.fill('#ay', String(y)); await page.click('#bPlace'); await page.waitForTimeout(80); }
async function waitSolved(page) {
  await page.waitForFunction(() => window.__app.st.solver && window.__app.st.tab === 'results', null, { timeout: 600000 });
  await page.waitForTimeout(700);
}

(async () => {
  const browser = await chromium.launch();
  await session(browser, { viewport: { width: 1280, height: 800 } }, 'desktop', async (page) => {
    await tab(page, 'sketch'); await act(page, 'clear'); await page.click('#bYes');
    await act(page, 'tool:rect'); await typeXY(page, 0, 0); await typeXY(page, 2, 1);
    await act(page, 'tool:circle'); await typeXY(page, 0.6, 0.5);
    await act(page, 'xy'); await page.fill('#rr', '0.15'); await page.click('#bRad');
    await page.click('#btnFit');
    // triangle hole by taps (grid snap), closed on its first point
    await act(page, 'tool:line'); for (const [x, y] of [[0.2, 0.15], [0.4, 0.15], [0.3, 0.3], [0.2, 0.15]]) await tap(page, x, y);
    // slot: line + centre arc; lens: 3-point arc + line
    await act(page, 'tool:line'); await tap(page, 1.3, 0.3); await tap(page, 1.7, 0.3); await page.click('#btnChainDone');
    await act(page, 'tool:carc'); await tap(page, 1.5, 0.3); await tap(page, 1.7, 0.3); await tap(page, 1.3, 0.3);
    await act(page, 'tool:arc3'); await tap(page, 1.2, 0.7); await tap(page, 1.6, 0.7); await tap(page, 1.4, 0.85);
    await act(page, 'tool:line'); await tap(page, 1.2, 0.7); await tap(page, 1.6, 0.7); await page.click('#btnChainDone');
    const sk = await page.evaluate(() => { const s = window.__app.st.sk; return { kinds: s.entities.map((e) => e.kind), errors: s.loops().errors }; });
    console.log('entities:', sk.kinds.join(','), '| loop errors:', sk.errors.length);
    if (sk.errors.length) fail('sketch not closed: ' + sk.errors[0]);
    await page.screenshot({ path: `${out}/fs_sketch.png` });

    await tab(page, 'bc');
    const edge = async (x, y, flow, heat, vals) => {
      await tap(page, x, y); await page.waitForSelector('#sheet:not(.hidden)');
      if (flow) { await page.click(`#sheet [data-flow="${flow}"]`); await page.waitForTimeout(60); }
      if (flow === 'inlet') { await page.click('#sheet [data-prof="1"]'); await page.waitForTimeout(60); }
      if (heat) { await page.click(`#sheet [data-heat="${heat}"]`); await page.waitForTimeout(60); }
      for (const [id, v] of Object.entries(vals || {})) { await page.fill('#' + id, String(v)); await page.dispatchEvent('#' + id, 'change'); await page.waitForTimeout(60); }
      await page.click('#bDone');
    };
    await edge(0, 0.5, 'inlet', 'temperature', { hv0: 0 });
    await edge(2, 0.5, 'outlet');
    await edge(0.6, 0.65, null, 'temperature', { hv0: 1 });
    await edge(1, 1, 'slip'); await edge(1, 0, 'slip');
    await page.screenshot({ path: `${out}/fs_bc.png` });

    await tab(page, 'solve'); await act(page, 'phys'); await page.check('#sh'); await page.check('#sf');
    for (const [id, v] of [['nu', 0.01], ['ka', 0.01], ['h', 0.04]]) { await page.fill('#' + id, String(v)); await page.dispatchEvent('#' + id, 'change'); }
    await page.click('#bClose'); await act(page, 'mesh'); await page.waitForTimeout(1500);
    await page.screenshot({ path: `${out}/fs_mesh.png` });
    await act(page, 'solve'); await waitSolved(page);
    const d = await page.evaluate(() => { const s = window.__app.st.solver; return Object.assign({ nt: s.m.nt }, s.diagnostics()); });
    console.log('steady:', d.nt, 'elements | net outflow', d.netOutflow.toExponential(2), '| inflow', d.inflow.toFixed(4), '| energy rel', d.energyRel.toExponential(2));
    if (!(Math.abs(d.netOutflow) < 1e-8 * d.inflow && d.energyRel < 1e-8)) fail('conservation');
    await page.screenshot({ path: `${out}/fs_result_speed.png` });
    await act(page, 'field:T'); await page.waitForTimeout(300);
    const [px, py] = await W(page, 0.9, 0.5); await page.mouse.click(px, py); await page.waitForTimeout(200);
    await page.screenshot({ path: `${out}/fs_result_T.png` });
    await act(page, 'summary'); await page.waitForTimeout(300);
    await page.screenshot({ path: `${out}/fs_summary.png` });
  });

  await session(browser, { ...devices['iPhone 13'] }, 'phone', async (page) => {
    await page.click('#btnMenu'); await page.click('#sheet [data-ex="2"]');          // cylinder in channel
    await act(page, 'phys'); await page.click('#sheet [data-an="1"]');
    for (const [id, v] of [['dt', 0.05], ['te', 0.5], ['ev', 2]]) { await page.fill('#' + id, String(v)); await page.dispatchEvent('#' + id, 'change'); }
    await page.click('#bSolve'); await waitSolved(page);
    const n = await page.evaluate(() => window.__app.st.solver.nframes);
    await act(page, 'fprev'); await page.waitForTimeout(500);
    const fr = await page.evaluate(() => [window.__app.st.solver.frame, window.__app.st.solver.t]);
    console.log('transient frames:', n, '| stepped back to frame', fr[0], 't =', fr[1]);
    if (!(n > 2 && fr[0] === n - 2)) fail('frame stepping');
    await act(page, 'field:vort'); await page.waitForTimeout(400);
    await page.screenshot({ path: `${out}/fs_phone_transient.png` });
  });
  await browser.close();
})();
