// Bloqueo de capas, carpetas y color de fondo (requiere el servidor andando: PORT=5174 npm start).
const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await (await browser.newContext({ viewport: { width: 1500, height: 900 } })).newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('PAGE ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('CONSOLE ' + m.text()); });
  page.on('dialog', (d) => d.accept());
  await page.goto('http://localhost:' + (process.env.PORT || 5174) + '/');
  await page.click('#welcomeDemo');
  await page.waitForTimeout(500);
  const state = () => page.evaluate(() => { const d = window.emoteStudio.store.doc; return { sel: window.emoteStudio.store.layer?.name, locks: d.layers.filter((l) => l.locked).map((l) => l.name), folders: (d.folders ?? []).map((f) => `${f.name}:${f.locked ? 'L' : '-'}:${f.visible === false ? 'H' : 'V'}:${d.layers.filter((l) => l.folder === f.id).map((l) => l.name).join('+')}`) }; });
  const screenOf = (x, y) => page.evaluate(([x, y]) => { const { viewport } = window.emoteStudio; const [px, py] = viewport.toScreen(x, y); const r = viewport.overlay.getBoundingClientRect(); return [r.left + px, r.top + py]; }, [x, y]);

  // 1) bloquear la cara por el candado y verificar que el clic la «atraviesa»
  await page.click('.layer-row:has-text("Cara") .lock');
  console.log('1 bloqueadas', JSON.stringify((await state()).locks));
  const [cx, cy] = await screenOf(160, 190);
  await page.keyboard.press('v');
  await page.mouse.click(cx, cy);
  console.log('  clic sobre la cara bloqueada elige:', (await state()).sel);
  // seleccionarla desde el panel y probar rotar: no debe crear keyframes
  await page.click('.layer-row:has-text("Cara") .name');
  await page.keyboard.press('r');
  const pv = await page.evaluate(() => { const { viewport, store } = window.emoteStudio; const [px, py] = viewport.toScreen(...store.layer.pivot); const r = viewport.overlay.getBoundingClientRect(); return [r.left + px, r.top + py]; });
  await page.mouse.move(pv[0] + 60, pv[1]); await page.mouse.down(); await page.mouse.move(pv[0], pv[1] + 60, { steps: 5 }); await page.mouse.up();
  console.log('2 keys de rotación en capa bloqueada:', await page.evaluate(() => Object.keys(window.emoteStudio.store.layer.tracks).length));
  console.log('  inspector bloqueado:', await page.evaluate(() => !!document.querySelector('#inspector .locked-body') && !!document.querySelector('#inspector .lock-banner')));
  await page.click('.layer-row:has-text("Cara") .lock'); // desbloquear
  console.log('  tras desbloquear:', JSON.stringify((await state()).locks));

  // 3) carpeta: crear con la capa elegida adentro, bloquear la carpeta y comprobar que bloquea el contenido
  await page.click('.layer-row:has-text("Boca") .name');
  await page.click('button:has-text("+ Carpeta")');
  console.log('3 carpeta', JSON.stringify((await state()).folders));
  await page.click('.layer-row.folder .lock');
  const locked = await page.evaluate(() => { const { store } = window.emoteStudio; return window.emoteStudio.isLocked?.(store.doc, store.layer?.id) ?? document.querySelector('#inspector .lock-banner')?.textContent; });
  console.log('  carpeta bloqueada → capa de adentro:', String(locked).slice(0, 60));
  // arrastrar otra capa a la carpeta (drag & drop)
  await page.click('.layer-row.folder .lock'); // desbloquear
  await page.dragAndDrop('.layer-row:has-text("Mejillas")', '.layer-row.folder');
  console.log('  tras arrastrar:', JSON.stringify((await state()).folders));
  // ocultar la carpeta: las capas desaparecen del render
  const before = await page.evaluate(() => window.emoteStudio.viewport.items.length);
  await page.click('.layer-row.folder .eye:nth-child(2)');
  await page.waitForTimeout(200);
  const after = await page.evaluate(() => window.emoteStudio.viewport.items.length);
  console.log('  ítems dibujados con carpeta oculta:', before, '→', after);
  // 4) aislar capa
  await page.click('.layer-row:has-text("Flequillo") .name');
  await page.click('button:has-text("Aislar")');
  const iso = await state();
  console.log('4 aislar: bloqueadas =', iso.locks.length, 'de', await page.evaluate(() => window.emoteStudio.store.doc.layers.length), 'sin bloquear:', await page.evaluate(() => window.emoteStudio.store.doc.layers.filter((l) => !l.locked).map((l) => l.name).join(',')));
  await page.click('button:has-text("Soltar todo")');
  console.log('  soltar todo:', JSON.stringify((await state()).locks));

  // 5) color de fondo personalizado
  await page.evaluate(() => { const i = document.getElementById('bgColor'); i.value = '#e8d84a'; i.dispatchEvent(new Event('input', { bubbles: true })); });
  console.log('5 fondo', await page.evaluate(() => ({ bg: document.getElementById('viewport').style.background, sel: document.getElementById('bgSelect').value, saved: localStorage.getItem('emotestudio.bg') })));
  await page.screenshot({ path: require('path').join(require('os').tmpdir(), 'emote_locks.png') });
  await page.reload();
  await page.waitForTimeout(500);
  console.log('  tras recargar', await page.evaluate(() => document.getElementById('viewport').style.background));
  console.log('errors', errors);
  await browser.close();
})();
