// Captures the screenshots for docs/guide/fluidsim_setup_guide.pdf by driving the real GUI.
// For every step it records the boxes (CSS px) of what the user must click/fill in steps.json;
// annotate.py then draws the red highlights.   python3 app.py &  node docs/guide/capture.js
const { chromium } = require('playwright');
const fs = require('fs');
const OUT = __dirname + '/shots';
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 });
  await page.goto('http://127.0.0.1:8765/');
  await page.evaluate(() => localStorage.clear()); await page.reload(); await page.waitForTimeout(800);
  const steps = [];
  const box = async (sel) => { await page.waitForTimeout(250); /* let sheet slide-in animations finish */ const b = await page.locator(sel).first().boundingBox(); return { x: b.x, y: b.y, w: b.width, h: b.height }; };
  const pt = async (x, y) => { const p = await page.evaluate(([x, y]) => { const a = window.__app, r = document.getElementById('cv').getBoundingClientRect(); return [r.left + a.V.sx(x), r.top + a.V.sy(y)]; }, [x, y]); return { x: p[0] - 16, y: p[1] - 16, w: 32, h: 32, round: true, at: p }; };
  const H = 800;
  const shot = async (name, targets, sels) => {
    await page.waitForTimeout(350);
    // targets that are below the fold of a scrolling sheet get their own follow-up screenshot
    const fits = (t) => t.y + t.h <= H + 1;
    const vis = targets.filter(fits), hidden = (sels || []).filter((_, i) => !fits(targets[i]));
    if (!sels && vis.length < targets.length) throw new Error(name + ': target off-screen and no selector');
    await page.screenshot({ path: `${OUT}/${name}.png` }); steps.push({ name, targets: vis });
    if (hidden.length) {
      await page.locator(hidden[0]).scrollIntoViewIfNeeded(); await page.waitForTimeout(300);
      const tb = []; for (const s of hidden) tb.push(await box(s));
      await page.screenshot({ path: `${OUT}/${name}b.png` }); steps.push({ name: name + 'b', targets: tb });
    }
  };
  const shotSel = async (name, sels) => { const t = []; for (const s of sels) t.push(await box(s)); await shot(name, t, sels); };
  const act = (a) => `#toolbar [data-act="${a}"]`;
  const fill = async (sel, v) => { await page.fill(sel, String(v)); await page.dispatchEvent(sel, 'change'); };

  // 1 help sheet
  await shot('01_help', [await box('#sheet #bOk')]); await page.click('#sheet #bOk');
  // 2 clear the default example
  await page.click('#tabs [data-tab="sketch"]');
  await shot('02_clear', [await box('#tabs [data-tab="sketch"]'), await box(act('clear'))]); await page.click(act('clear'));
  await shot('03_confirm', [await box('#bYes')]); await page.click('#bYes');
  // 3 rectangle with typed corners
  await shot('04_rect_tool', [await box(act('tool:rect'))]); await page.click(act('tool:rect'));
  await shot('05_typexy', [await box(act('xy'))]); await page.click(act('xy'));
  await fill('#ax', 0); await fill('#ay', 0);
  await shot('06_corner1', [await box('#ax'), await box('#ay'), await box('#bPlace')]); await page.click('#bPlace');
  await page.click(act('xy')); await fill('#ax', 2); await fill('#ay', 1);
  await shot('07_corner2', [await box('#ax'), await box('#ay'), await box('#bPlace')]); await page.click('#bPlace');
  await page.waitForTimeout(300);
  await shot('08_fit', [await box('#btnFit')]); await page.click('#btnFit');
  // 4 circle
  await shot('09_circle_tool', [await box(act('tool:circle')), await box(act('xy'))]);
  await page.click(act('tool:circle')); await page.click(act('xy')); await fill('#ax', 0.6); await fill('#ay', 0.5);
  await shot('10_centre', [await box('#ax'), await box('#ay'), await box('#bPlace')]); await page.click('#bPlace');
  await page.click(act('xy')); await page.waitForTimeout(200); await fill('#rr', 0.15);
  await page.locator('#bRad').scrollIntoViewIfNeeded(); await shotSel('11_radius', ['#rr', '#bRad']); await page.click('#bRad');
  await page.click(act('tool:select')); await page.waitForTimeout(300);
  // 5 boundary conditions
  await shot('12_bc_tab', [await box('#tabs [data-tab="bc"]')]); await page.click('#tabs [data-tab="bc"]');
  const edgeShot = async (name, x, y) => { const p = await pt(x, y); await shot(name, [p]); await page.mouse.click(p.at[0], p.at[1]); await page.waitForTimeout(400); };
  await edgeShot('13_tap_left', 0, 0.5);
  await page.click('#sheet [data-flow="inlet"]'); await page.waitForTimeout(150);
  await page.click('#sheet [data-heat="temperature"]'); await page.waitForTimeout(150);
  await fill('#fv0', 1); await fill('#hv0', 0); await page.waitForTimeout(150);
  await shotSel('14_inlet', ['#sheet [data-flow="inlet"]', '#fv0', '#sheet [data-heat="temperature"]', '#hv0', '#bDone']);
  await page.click('#bDone');
  await edgeShot('15_tap_right', 2, 0.5);
  await page.click('#sheet [data-flow="outlet"]'); await page.waitForTimeout(150);
  await shotSel('16_outlet', ['#sheet [data-flow="outlet"]', '#bDone']); await page.click('#bDone');
  await shot('17_multi', [await box(act('multi'))]); await page.click(act('multi'));
  let p1 = await pt(1, 1), p2 = await pt(1, 0);
  await page.mouse.click(p1.at[0], p1.at[1]); await page.mouse.click(p2.at[0], p2.at[1]); await page.waitForTimeout(250);
  await shot('18_top_bottom', [p1, p2, await box(act('editsel'))]); await page.click(act('editsel')); await page.waitForTimeout(300);
  await page.click('#sheet [data-flow="slip"]'); await page.waitForTimeout(150);
  await shotSel('19_slip', ['#sheet [data-flow="slip"]', '#bDone']); await page.click('#bDone');
  await page.click(act('multi')); await page.click(act('desel')).catch(() => {});
  await edgeShot('20_tap_circle', 0.6, 0.65);
  await page.click('#sheet [data-heat="temperature"]'); await page.waitForTimeout(150);
  await fill('#hv0', 1); await fill('#eh', 0.02); await page.waitForTimeout(150);
  await shotSel('21_hot_cylinder', ['#sheet [data-heat="temperature"]', '#hv0', '#eh', '#bDone']);
  await page.click('#bDone'); await page.waitForTimeout(300);
  await shot('22_bc_done', []);
  // 6 physics, mesh, solve
  await shot('23_solve_tab', [await box('#tabs [data-tab="solve"]')]); await page.click('#tabs [data-tab="solve"]');
  await shot('24_physics', [await box(act('phys'))]); await page.click(act('phys')); await page.waitForTimeout(300);
  await page.check('#sf'); await page.check('#sh');
  await fill('#nu', 0.01); await fill('#ka', 0.0141); await fill('#be', 0); await fill('#h', 0.05); await page.waitForTimeout(200);
  await shotSel('25_physics_values', ['#sf', '#sh', '#nu', '#ka', '#be', '#h', '#sheet [data-an="0"]', '#bClose']);
  await page.click('#bClose');
  await shot('26_mesh', [await box(act('mesh'))]); await page.click(act('mesh')); await page.waitForTimeout(2500);
  await shot('27_mesh_view', [await box(act('solve'))]);
  await page.click(act('solve'));
  await page.waitForSelector('#busy:not(.hidden)'); await page.waitForTimeout(150);
  { const b = await box('#btnCancel'); await page.screenshot({ path: `${OUT}/28_solving.png` }); steps.push({ name: '28_solving', targets: [b] }); }
  await page.waitForFunction(() => window.__app.st.solver && window.__app.st.tab === 'results', null, { timeout: 300000 });
  await page.waitForTimeout(1500);
  // 7 results
  await shot('29_results', [await box(act('field:speed')), await box(act('field:T')), await box(act('arrows')), await box(act('display'))]);
  await page.click(act('field:T')); await page.waitForTimeout(500);
  const pr = await pt(1.1, 0.5); await page.mouse.click(pr.at[0], pr.at[1]); await page.waitForTimeout(400);
  await shot('30_probe', [pr, await box('#probe')]);
  // interpolation: Probe XY at a typed point, then a line probe across the channel
  await shot('30b_probexy_btn', [await box(act('probexy'))]); await page.click(act('probexy')); await page.waitForTimeout(300);
  await fill('#qx', 1.2); await fill('#qy', 0.5);
  await shotSel('30c_probexy', ['#qx', '#qy', '#bProbe']); await page.click('#bProbe'); await page.waitForTimeout(400);
  await shotSel('30d_probexy_result', ['#sheetBody table.kv']); await page.click('#sheet #bClose');
  await shot('30e_line_btn', [await box(act('lineprobe'))]); await page.click(act('lineprobe')); await page.waitForTimeout(300);
  await page.click('#sheet [data-lf="u"]'); await page.waitForTimeout(200);
  await fill('#la0', 1.2); await fill('#la1', 0); await fill('#lb0', 1.2); await fill('#lb1', 1); await fill('#ln', 101);
  await shotSel('30f_line', ['#la0', '#la1', '#lb0', '#lb1', '#ln', '#sheet [data-lf="u"]', '#bLine']);
  await page.click('#bLine'); await page.waitForTimeout(600);
  await page.locator('#lplot').scrollIntoViewIfNeeded(); await page.waitForTimeout(300);
  await shot('30g_line_result', [await box('#lplot')]); await page.click('#sheet #bClose'); await page.waitForTimeout(300);
  await page.evaluate(() => { const t = document.getElementById('toolbar'); t.scrollLeft = t.scrollWidth; }); await page.waitForTimeout(300);
  await shot('30h_picture_btn', [await box(act('photo'))]); await page.click(act('photo')); await page.waitForTimeout(400);
  await page.click('#sheet [data-pr="2160"]'); await page.waitForTimeout(300);
  await shotSel('30i_picture', ['#sheet [data-pr="2160"]', '#sheet [data-pa="screen"]', '#bSave']); await page.click('#sheet #bClose'); await page.waitForTimeout(300);
  await shot('31_summary_btn', [await box(act('summary'))]); await page.click(act('summary')); await page.waitForTimeout(400);
  await shot('32_summary', [await box('#sheetBody table.kv')]);
  await page.click('#sheet #bOk');
  // 8 save
  await shot('33_menu', [await box('#btnMenu')]); await page.click('#btnMenu'); await page.waitForTimeout(300);
  await page.fill('#sname', 'heated cylinder');
  await page.locator('#bSave').scrollIntoViewIfNeeded(); await shotSel('34_save', ['#sname', '#bSave']); await page.click('#bSave');
  fs.writeFileSync(__dirname + '/steps.json', JSON.stringify(steps, null, 1));
  console.log(steps.length, 'screenshots');
  await browser.close();
})();
