// End-to-end GUI test: draws a geometry with the sketch tools (typed coordinates + mouse clicks
// with snapping), assigns boundary conditions by clicking edges, meshes, solves and checks the
// report.  Usage:  python3 app.py &  node tests/gui_e2e.js [outdir]
const { chromium } = require('playwright');
const out = process.argv[2] || '.';
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 860 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto('http://127.0.0.1:8765/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.waitForTimeout(400);
  const scr = async (x, y) => page.evaluate(([x, y]) => { const f = window.fem2d, r = f.svg.getBoundingClientRect(); return [r.left + f.X(x), r.top + f.Y(y)]; }, [x, y]);
  const click = async (x, y, opts) => { const [a, b] = await scr(x, y); await page.mouse.move(a, b); await page.mouse.click(a, b, opts); };
  const typed = async pts => { for (const p of pts) { await page.keyboard.type(p); await page.keyboard.press('Enter'); } };
  const ents = () => page.evaluate(() => fem2d.S.ents.map(e => e.type));

  // outer rectangle by typed coordinates, then zoom to fit
  await page.click('#svg'); await page.keyboard.press('r'); await typed(['0,0', '2,1']);
  await page.keyboard.press('Escape'); await page.keyboard.press('f');
  // circle hole: centre typed, radius typed
  await page.keyboard.press('c'); await typed(['0.6,0.5', '0.15']);
  // slot hole: line + centerpoint arc (sweep typed in degrees)
  await page.keyboard.press('l'); await typed(['1.3,0.3', '@0.4,0']); await page.keyboard.press('Escape');
  await page.keyboard.press('a'); await typed(['1.5,0.3', '1.7,0.3', '180']);
  // triangle hole with mouse clicks (grid snap) closing on the first point
  await page.keyboard.press('Escape'); await page.keyboard.press('l');
  await click(0.2, 0.15); await click(0.4, 0.15); await click(0.3, 0.3); await click(0.2, 0.15);
  // 3-point arc + line: a lens-shaped hole drawn with the mouse
  await page.keyboard.press('Escape'); await page.keyboard.press('t');
  await click(1.2, 0.7); await click(1.6, 0.7); await click(1.4, 0.85);
  await page.keyboard.press('l'); await click(1.2, 0.7); await click(1.6, 0.7); await page.keyboard.press('Escape');
  await page.keyboard.press('s');
  const types = await ents();
  const open = await page.evaluate(() => fem2d.openEndpoints().length);
  console.log('entities:', types.join(','), '| open end points:', open);
  await page.screenshot({ path: `${out}/gui_sketch.png` });

  // boundary conditions by clicking edges
  await page.keyboard.press('2');
  const setSel = async (sel, val) => { await page.selectOption(sel, val); await page.waitForTimeout(50); };
  await click(0, 0.5);                                            // left edge -> inlet, T = 0
  await setSel('#bc-editor .card label:nth-of-type(1) select', 'inlet');
  await setSel('#bc-editor select >> nth=1', 'parabolic');
  await setSel('#bc-editor select >> nth=2', 'temperature');
  await click(2, 0.5);                                            // right edge -> outlet
  await setSel('#bc-editor select >> nth=0', 'outlet');
  await click(0.6, 0.65);                                         // circle -> hot wall T = 1
  await setSel('#bc-editor select >> nth=1', 'temperature');
  await page.fill('#bc-editor input[type=number] >> nth=0', '1'); await page.keyboard.press('Enter');
  await click(1, 0); console.log('sel after bottom click', await page.evaluate(() => [...fem2d.S.sel]));
  await page.keyboard.down('Shift'); await click(1, 1); await page.keyboard.up('Shift');  // + top -> slip
  console.log('sel after shift click', await page.evaluate(() => [...fem2d.S.sel]));
  await setSel('#bc-editor select >> nth=0', 'slip');
  const bcs = await page.evaluate(() => fem2d.S.ents.map(e => `${e.id}:${(e.flow || {}).type || 'wall'}/${(e.heat || {}).type || 'insulated'}`));
  console.log('BCs:', bcs.join(' '));
  await page.screenshot({ path: `${out}/gui_bc.png` });

  // mesh
  await page.keyboard.press('3'); await page.fill('#mesh-h', '0.04'); await page.click('#btn-mesh');
  await page.waitForSelector('#mesh-info .card', { timeout: 30000 });
  console.log('mesh:', (await page.textContent('#mesh-info')).replace(/\s+/g, ' ').trim());
  await page.screenshot({ path: `${out}/gui_mesh.png` });

  // solve
  await page.keyboard.press('4');
  await page.fill('#ph-nu', '0.01'); await page.fill('#ph-alpha', '0.01');
  await page.click('#btn-run');
  await page.waitForSelector('#results:not([hidden])', { timeout: 300000 });
  await page.waitForTimeout(800);
  const rep = await page.evaluate(() => fem2d.S.result.report);
  console.log('report: nodes', rep.nodes, 'Re', rep.Re.toFixed(1), 'mass imbalance', rep.mass_imbalance.toExponential(2),
    'energy imbalance', rep.energy_imbalance.toExponential(2));
  await page.screenshot({ path: `${out}/gui_result_speed.png` });
  await page.selectOption('#r-field', 'T'); await page.selectOption('#r-cmap', 'inferno');
  await page.check('#r-contours'); await page.waitForTimeout(300);
  await page.screenshot({ path: `${out}/gui_result_T.png` });

  // transient example from the preset list
  await page.selectOption('#preset', 'shedding');
  await page.click('#modes button[data-mode=solve]'); await page.fill('#an-tend', '0.4');
  await page.click('#btn-run');
  await page.waitForSelector('#results:not([hidden])', { timeout: 600000 });
  const nfr = await page.evaluate(() => fem2d.S.result.nframes);
  await page.selectOption('#r-field', 'vorticity'); await page.selectOption('#r-cmap', 'coolwarm');
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${out}/gui_transient.png` });
  console.log('transient frames:', nfr);
  console.log('JS errors:', errors.length ? errors : 'none');
  await browser.close();
  process.exit(errors.length || open ? 1 : 0);
})();
