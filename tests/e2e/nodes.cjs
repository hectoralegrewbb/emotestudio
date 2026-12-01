// Nodos de animación: ejemplo, entrar/salir, efectos en WebGL (píxeles), guardado y recarga (requiere el servidor: PORT=5174 node serve.mjs).
const { chromium } = require('playwright');
let failed = 0;
const check = (name, ok, extra = '') => { console.log(`${ok ? 'OK ' : 'FALLA'} ${name} ${extra}`); if (!ok) failed += 1; };
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await (await browser.newContext({ viewport: { width: 1500, height: 900 } })).newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('PAGE ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !m.text().includes('404')) errors.push('CONSOLE ' + m.text()); });
  page.on('dialog', (d) => d.accept());
  await page.goto('http://localhost:' + (process.env.PORT || 5174) + '/');
  await page.click('#demoNodesBtn');
  await page.waitForTimeout(600);

  const info = await page.evaluate(() => { const { store } = window.emoteStudio; return { nodes: Object.keys(store.doc.nodes ?? {}).length, inst: store.doc.layers.filter((l) => l.kind === 'node').length }; });
  check('ejemplo: 1 nodo, 2 instancias', info.nodes === 1 && info.inst === 2, JSON.stringify(info));
  check('biblioteca muestra el nodo', (await page.locator('#nodeLibrary .node-row').count()) === 1);

  // render por píxeles: con y sin efectos
  const pixels = (fxOn) => page.evaluate(async (fxOn) => {
    const { store, viewport } = window.emoteStudio;
    const { evaluateFrame } = await import('/src/core/pose.js');
    let doc = store.rootDoc;
    if (!fxOn) doc = { ...doc, layers: doc.layers.map((l) => (l.kind === 'node' ? { ...l, fx: [] } : l)) };
    const { data } = viewport.renderer.renderFrame(doc, evaluateFrame(doc, 12), 320, 320);
    // región alrededor de la primera estrella (60,60), radio 60
    let count = 0;
    for (let y = 0; y < 120; y += 1) for (let x = 0; x < 120; x += 1) if (data[((y) * 320 + x) * 4 + 3] > 8) count += 1;
    return count;
  }, fxOn);
  const plain = await pixels(false); const glow = await pixels(true);
  check('el resplandor agrega píxeles visibles', glow > plain, `${plain} → ${glow}`);

  // entrar al nodo por doble clic en la fila, editar, salir
  await page.dblclick('.layer-row:has-text("Destello 60") .name');
  await page.waitForTimeout(300);
  check('ámbito activo', await page.evaluate(() => Boolean(window.emoteStudio.store.scope)));
  check('barra de ámbito visible', await page.isVisible('#scopeBar'));
  const inner = await page.evaluate(() => window.emoteStudio.store.doc.layers.length);
  check('dentro del nodo hay 1 capa', inner === 1, String(inner));
  await page.click('.layer-row:has-text("Estrella") .name');
  await page.evaluate(() => { const { store } = window.emoteStudio; store.setTime(6); });
  await page.click('#scopeBar button');
  await page.waitForTimeout(200);
  check('salió del nodo', await page.evaluate(() => !window.emoteStudio.store.scope));
  check('doc raíz intacto tras salir', await page.evaluate(() => window.emoteStudio.store.doc.layers.filter((l) => l.kind === 'node').length === 2));

  // capa → nodo
  await page.click('.layer-row:has-text("Boca") .name');
  await page.click('button:has-text("Capa → nodo")');
  await page.waitForTimeout(200);
  check('capa convertida en nodo', await page.evaluate(() => Object.keys(window.emoteStudio.store.doc.nodes).length === 2));

  // guardar y recargar (ida y vuelta por validateProject)
  const roundTrip = await page.evaluate(async () => {
    const { store } = window.emoteStudio;
    const { saveProject, loadProject } = await import('/src/io/project.js');
    const back = loadProject(saveProject(store.rootDoc));
    return { nodes: Object.keys(back.nodes).length, layers: back.layers.length };
  });
  check('guardar/abrir conserva nodos', roundTrip.nodes === 2, JSON.stringify(roundTrip));

  // undo/redo
  await page.keyboard.press('Control+z');
  check('undo revierte capa→nodo', await page.evaluate(() => Object.keys(window.emoteStudio.store.doc.nodes).length === 1));

  // reproducción sin errores
  await page.keyboard.press('Space'); await page.waitForTimeout(700); await page.keyboard.press('Space');
  check('sin errores de consola', errors.length === 0, errors.slice(0, 3).join(' | '));
  await browser.close();
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
