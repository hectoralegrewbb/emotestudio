const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 900 }, acceptDownloads: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('PAGE ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('CONSOLE ' + m.text()); });
  page.on('dialog', (d) => d.accept());
  await page.goto('http://localhost:' + (process.env.PORT || 5174) + '/');
  await page.click('#welcomeDemo');
  await page.waitForTimeout(500);
  const S = () => page.evaluate(() => { const { store } = window.emoteStudio; return { sel: store.layer?.name, t: store.time }; });

  // --- jaula: activar en Mejillas y arrastrar un nodo
  await page.click('.layer-row:has-text("Mejillas")');
  await page.waitForTimeout(300);
  console.log('lattice antes', await page.evaluate(() => !!window.emoteStudio.store.layer.lattice));
  // jaula de Ojos abiertos: botón Activar jaula
  await page.click('.layer-row:has-text("Ojos abie")');
  await page.waitForTimeout(300);
  await page.click('button:has-text("Activar jaula")');
  await page.waitForTimeout(300);
  console.log('herramienta', await page.evaluate(() => window.emoteStudio.store.tool));
  await page.evaluate(() => window.emoteStudio.store.setTime(8));
  const node = await page.evaluate(() => { const { viewport, store } = window.emoteStudio; const l = store.layer; const [x, y] = viewport.latticeNodeDoc(l, 7, 8); const [px, py] = viewport.toScreen(x, y); const r = viewport.overlay.getBoundingClientRect(); return [r.left + px, r.top + py]; });
  await page.mouse.move(node[0], node[1]); await page.mouse.down(); await page.mouse.move(node[0] + 10, node[1] - 14, { steps: 5 }); await page.mouse.up();
  console.log('keys jaula', await page.evaluate(() => Object.keys(window.emoteStudio.store.layer.tracks).filter((k) => k.startsWith('lat.')).join(',')));

  // --- rotar y escalar con auto-key
  await page.click('.layer-row:has-text("Boca")');
  await page.keyboard.press('r');
  const pv = await page.evaluate(() => { const { viewport, store } = window.emoteStudio; const l = store.layer; const [px, py] = viewport.toScreen(...l.pivot); const r = viewport.overlay.getBoundingClientRect(); return [r.left + px, r.top + py]; });
  await page.mouse.move(pv[0] + 60, pv[1]); await page.mouse.down(); await page.mouse.move(pv[0], pv[1] + 60, { steps: 6 }); await page.mouse.up();
  const rot = await page.evaluate(() => window.emoteStudio.store.layer.tracks.rot);
  console.log('rot keys', JSON.stringify(rot));

  // --- timeline: seleccionar un key de la fila de rotación y moverlo, cambiar easing y borrar
  const tl = await page.evaluate(() => { const c = document.querySelector('.tl-canvas canvas'); const r = c.getBoundingClientRect(); const { store } = window.emoteStudio; return { left: r.left, top: r.top, w: r.width, t: store.time }; });
  const xOf = (t) => tl.left + 150 + 12 + (t / 48) * (tl.w - 150 - 28);
  const rowY = (i) => tl.top + 24 + i * 22 + 11;
  await page.mouse.click(xOf(8), rowY(2)); // fila Rotación, key en t=8
  console.log('key elegido', JSON.stringify(await page.evaluate(() => window.emoteStudio.store.selectedKey)));
  await page.selectOption('.tl-bar select', 'overshoot');
  console.log('easing', JSON.stringify(await page.evaluate(() => window.emoteStudio.store.layer.tracks.rot.map((k) => [k.t, k.e]))));
  await page.mouse.move(xOf(8), rowY(2)); await page.mouse.down(); await page.mouse.move(xOf(20), rowY(2), { steps: 6 }); await page.mouse.up();
  console.log('key movido', JSON.stringify(await page.evaluate(() => window.emoteStudio.store.layer.tracks.rot.map((k) => k.t))));
  await page.keyboard.press('Delete');
  console.log('tras borrar', JSON.stringify(await page.evaluate(() => window.emoteStudio.store.layer.tracks.rot?.map((k) => k.t))));
  await page.dblclick('.tl-canvas canvas', { position: { x: 150 + 12 + 0.5 * (tl.w - 178), y: 24 + 4 * 22 + 11 } });
  console.log('dblclick key', JSON.stringify(await page.evaluate(() => window.emoteStudio.store.layer.tracks.sy?.map((k) => k.t))));

  // --- modificador onda y padre desde el inspector
  await page.click('button:has-text("+ Onda")');
  await page.waitForTimeout(300);
  console.log('mods', await page.evaluate(() => window.emoteStudio.store.layer.modifiers.map((m) => m.type).join(',')));

  // --- reproducir 0.6 s
  await page.keyboard.press('Space');
  await page.waitForTimeout(600);
  const playing = await page.evaluate(() => ({ p: window.emoteStudio.store.playing, t: window.emoteStudio.store.time }));
  await page.keyboard.press('Space');
  console.log('reproducción', JSON.stringify(playing));

  // --- diálogo de exportación por UI
  await page.click('#exportBtn');
  await page.waitForSelector('.modal');
  await page.selectOption('.modal select >> nth=0', 'apng');
  await page.screenshot({ path: require('path').join(require('os').tmpdir(), 'emote5.png') });
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.click('button:has-text("Exportar y descargar")')]);
  console.log('descarga', dl.suggestedFilename());
  await page.waitForSelector('.modal img', { timeout: 20000 });
  await page.screenshot({ path: require('path').join(require('os').tmpdir(), 'emote6.png') });
  console.log('errors', errors);
  await browser.close();
})();
