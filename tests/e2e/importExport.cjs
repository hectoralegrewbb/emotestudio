const { chromium } = require('playwright');
const fs = require('fs');
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 900 }, acceptDownloads: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('PAGE ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('CONSOLE ' + m.text()); });
  page.on('dialog', (d) => d.accept());
  await page.goto('http://localhost:' + (process.env.PORT || 5174) + '/');

  // 1) importar PSD real
  await page.setInputFiles('#fileInput', require('path').join(require('os').tmpdir(), 'fixture.psd')).catch(() => {});
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('#importBtn')]);
  await chooser.setFiles(require('path').join(require('os').tmpdir(), 'fixture.psd'));
  await page.waitForFunction(() => window.emoteStudio.store.doc.layers.length > 0, null, { timeout: 30000 });
  const imported = await page.evaluate(() => window.emoteStudio.store.doc.layers.map((l) => `${l.kind}:${l.name}${l.blend ? ':' + l.blend : ''}${l.parent ? '^' : ''}`));
  console.log('PSD', imported.join(' | '));
  // 2) importar ORA
  const [chooser2] = await Promise.all([page.waitForEvent('filechooser'), page.click('#importBtn')]);
  await chooser2.setFiles(require('path').join(require('os').tmpdir(), 'fixture.ora'));
  await page.waitForFunction(() => window.emoteStudio.store.doc.name === 'fixture' && window.emoteStudio.store.doc.layers.some((l) => l.name === 'cara' && window.emoteStudio.store.doc.width === 200), null, { timeout: 30000 });
  console.log('ORA', await page.evaluate(() => window.emoteStudio.store.doc.layers.map((l) => l.name).join(',')));

  // 3) ejemplo + dibujar un pin con el mouse y arrastrarlo
  await page.click('#demoBtn');
  await page.waitForTimeout(400);
  await page.click('.layer-row:has-text("Flequillo")');
  await page.keyboard.press('n');
  const pt = await page.evaluate(() => { const { viewport, store } = window.emoteStudio; const l = store.layer; const [px, py] = viewport.toScreen(l.x + 110, l.y + 40); const r = viewport.overlay.getBoundingClientRect(); return [r.left + px, r.top + py]; });
  const before = await page.evaluate(() => window.emoteStudio.store.layer.pins.length);
  await page.mouse.click(pt[0], pt[1]);
  const after = await page.evaluate(() => window.emoteStudio.store.layer.pins.length);
  console.log('pines', before, '→', after);
  // mover tiempo y arrastrar el pin nuevo
  await page.evaluate(() => window.emoteStudio.store.setTime(10));
  await page.mouse.move(pt[0], pt[1]);
  await page.mouse.down();
  await page.mouse.move(pt[0] + 40, pt[1] + 5, { steps: 6 });
  await page.mouse.up();
  const tracks = await page.evaluate(() => { const l = window.emoteStudio.store.layer; const p = l.pins[l.pins.length - 1]; return { x: l.tracks[`pin.${p.id}.x`], y: l.tracks[`pin.${p.id}.y`] }; });
  console.log('pistas pin', JSON.stringify(tracks.x));
  // deshacer: debe quitar el arrastre y el pin (un solo paso → vuelve a 0 keys)
  await page.keyboard.press('Control+z');
  const afterUndo = await page.evaluate(() => { const l = window.emoteStudio.store.layer; return { pins: l.pins.length, keys: Object.keys(l.tracks).filter((k) => k.startsWith('pin.')) }; });
  console.log('tras undo', JSON.stringify(afterUndo));
  await page.keyboard.press('Control+y');

  // 4) mover capa con la herramienta mover (auto-key) sobre la cara
  await page.click('.layer-row:has-text("Cara")');
  await page.keyboard.press('v');
  const c = await page.evaluate(() => { const { viewport } = window.emoteStudio; const [px, py] = viewport.toScreen(160, 190); const r = viewport.overlay.getBoundingClientRect(); return [r.left + px, r.top + py]; });
  await page.evaluate(() => window.emoteStudio.store.setTime(6));
  await page.mouse.move(c[0], c[1]); await page.mouse.down(); await page.mouse.move(c[0] + 30, c[1] + 10, { steps: 5 }); await page.mouse.up();
  console.log('tx tras mover', JSON.stringify(await page.evaluate(() => window.emoteStudio.store.doc.layers.find((l) => l.name === 'Cara').tracks.tx)));

  // 5) guardar/abrir proyecto
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#saveBtn')]);
  const savedPath = require('path').join(require('os').tmpdir(), 'saved.emote');
  await dl.saveAs(savedPath);
  console.log('guardado', fs.statSync(savedPath).size, 'bytes');
  const [chooser3] = await Promise.all([page.waitForEvent('filechooser'), page.click('#openBtn')]);
  await chooser3.setFiles(savedPath);
  await page.waitForTimeout(800);
  console.log('reabierto', await page.evaluate(() => window.emoteStudio.store.doc.layers.length));

  // 6) exportar GIF, APNG, PNG, ZIP
  for (const format of ['gif', 'apng', 'png', 'zip', 'sheet']) {
    const result = await page.evaluate(async (format) => {
      const r = await window.emoteStudio.runExport({ format, size: 112, supersample: 2, currentFrame: 5, matte: [255, 255, 255], threshold: 128, dither: 0, start: 0, end: 47, columns: 8 });
      window.__last = r;
      return { name: r.name, frames: r.frames, w: r.width, h: r.height, bytes: Array.from(r.bytes) };
    }, format);
    fs.writeFileSync(require('path').join(require('os').tmpdir(), 'out_') + result.name.replace(/[^\w.]/g, '_'), Buffer.from(result.bytes));
    console.log(format, result.name, result.frames, result.w + 'x' + result.h, result.bytes.length, 'bytes');
  }
  await page.screenshot({ path: require('path').join(require('os').tmpdir(), 'emote4.png') });
  console.log('errors', errors);
  await browser.close();
})();
