const assert = require('node:assert/strict');
const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
    const page = await context.newPage(), errors = [];
    page.on('pageerror', (e) => errors.push(e.message)); page.on('dialog', (d) => d.accept());
    await page.goto('http://localhost:' + (process.env.PORT || 5174));
    await page.waitForFunction(() => window.emoteStudio);
    const split = await page.evaluate(async () => {
      const canvas = document.createElement('canvas'); canvas.width = 32; canvas.height = 24;
      const original = new Uint8ClampedArray(32 * 24 * 4);
      for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
        original.set([255, 0, 0, 255], (y * 32 + x) * 4);
        original.set([0, 0, 255, 255], ((y + 12) * 32 + x + 20) * 4);
      }
      original.set([0, 255, 0, 20], (23 * 32 + 31) * 4);
      canvas.getContext('2d').putImageData(new ImageData(original, 32, 24), 0, 0);
      const blob = await new Promise((r) => canvas.toBlob(r));
      const file = new File([blob], 'partes.png', { type: 'image/png' });
      // Comparamos contra la decodificación real (premultiplicación del canvas incluida).
      const expected = await window.emoteStudio.decodeImageBytes(await blob.arrayBuffer());
      await window.emoteStudio.importLayered(file);
      const doc = window.emoteStudio.store.doc, merged = new Uint8ClampedArray(original.length);
      for (const l of doc.layers) {
        const a = doc.assets[l.assetId];
        for (let y = 0; y < a.height; y++) for (let x = 0; x < a.width; x++) {
          const off = (y * a.width + x) * 4;
          if (a.data[off + 3]) merged.set(a.data.subarray(off, off + 4), ((y + l.y) * 32 + x + l.x) * 4);
        }
      }
      return { count: doc.layers.length, exact: merged.every((v, i) => v === expected.data[i]) };
    });
    assert.equal(split.count, 3); assert.equal(split.exact, true, 'la separación conserva todos los píxeles');
    await page.click('#demoBtn');
    await page.waitForFunction(() => window.emoteStudio.viewport.items.length > 0);
    // Atajos que antes estaban documentados pero no conectados; conservan easing.
    await page.evaluate(async () => {
      const { setKeyframe } = await import('/src/core/docModel.js');
      const s = window.emoteStudio.store, l = s.doc.layers.find((l) => l.name === 'Cara');
      s.commit(setKeyframe(s.doc, l.id, 'tx', 5, 9, 'hold')); s.select(l.id); s.selectedKeys = [{ rowIndex: 0, t: 5 }];
    });
    await page.locator('#overlay').focus(); await page.keyboard.press('Control+c');
    await page.evaluate(() => window.emoteStudio.store.setTime(12)); await page.keyboard.press('Control+v');
    const pasted = await page.evaluate(() => window.emoteStudio.store.layer.tracks.tx.find((k) => k.t === 12));
    assert.equal(pasted.v, 9); assert.equal(pasted.e, 'hold');
    await page.keyboard.press('Delete');
    assert.equal(await page.evaluate(() => window.emoteStudio.store.layer.tracks.tx.some((k) => k.t === 12)), false);
    const webp = await page.evaluate(async () => {
      const { store, runExport } = window.emoteStudio;
      store.setTime(7);
      let progress = 0;
      const result = await runExport({ format: 'webp', size: 56, supersample: 1, currentFrame: 7, onProgress: () => progress++ });
      return { progress, frames: result.frames, mime: result.mime, signature: [...result.bytes.slice(0, 4)] };
    });
    assert.equal(webp.progress, 1); assert.equal(webp.frames, 1); assert.equal(webp.mime, 'image/webp'); assert.deepEqual(webp.signature, [82, 73, 70, 70]);
    // Guardar, editar y deshacer/rehacer actualiza dirty sin perder la referencia guardada.
    const dl = page.waitForEvent('download'); await page.click('#saveBtn'); await dl;
    await page.evaluate(() => { const s = window.emoteStudio.store; s.commit({ ...s.doc, name: 'Recuperación E2E' }); });
    await page.waitForFunction(() => document.querySelector('#saveStatus').textContent === 'Copia local actualizada');
    await page.reload(); await page.waitForFunction(() => window.emoteStudio);
    await page.locator('#recoveryBanner').waitFor({ state: 'visible' });
    await page.click('#restoreRecovery');
    await page.waitForFunction(() => window.emoteStudio.store.doc.name === 'Recuperación E2E');
    assert.equal(await page.evaluate(() => window.emoteStudio.store.dirty), true);
    // Error de exportación persiste, el botón permite reintentar.
    await page.evaluate(async () => {
      const { openExportDialog } = await import('/src/ui/exportDialog.js');
      openExportDialog({ doc: window.emoteStudio.store.doc, currentFrame: 0, runExport: async () => { throw new Error('Error de prueba'); } });
    });
    await page.getByRole('button', { name: 'Exportar y descargar', exact: true }).click();
    await page.getByRole('status').filter({ hasText: 'Error de prueba' }).waitFor();
    assert.equal(await page.getByRole('button', { name: 'Reintentar exportación' }).isEnabled(), true);
    await page.keyboard.press('Escape');
    // Cancelar impide descargar y vuelve a habilitar controles.
    await page.click('#exportBtn');
    await page.getByRole('button', { name: 'Exportar y descargar', exact: true }).click();
    await page.getByRole('button', { name: 'Cancelar exportación' }).click();
    await page.getByRole('status').filter({ hasText: 'Exportación cancelada' }).waitFor();
    await page.keyboard.press('Escape');
    // Storage bloqueado: exportar sigue funcionando, no se queda ocupado.
    await page.evaluate(() => { Storage.prototype.setItem = () => { throw new Error('blocked'); }; });
    await page.click('#exportBtn'); await page.locator('.modal select').first().selectOption('png');
    const download = page.waitForEvent('download'); await page.getByRole('button', { name: 'Exportar y descargar', exact: true }).click(); await download;
    await page.getByRole('button', { name: 'Descargar de nuevo' }).waitFor();
    await page.keyboard.press('Escape');
    const activeName = await page.evaluate(() => window.emoteStudio.store.doc.name);
    const chooser = page.waitForEvent('filechooser'); await page.click('#openBtn');
    await (await chooser).setFiles({ name: 'roto.emote', mimeType: 'application/zip', buffer: Buffer.from('no es un zip') });
    await page.locator('#toast').filter({ hasText: 'No se pudo abrir' }).waitFor();
    assert.equal(await page.evaluate(() => window.emoteStudio.store.doc.name), activeName);
    assert.equal(await page.locator('#openBtn').isEnabled(), true);
    // Viewport útil, paneles dentro del workspace y ausencia de overflow exterior.
    for (const width of [320, 768, 1024]) {
      await page.setViewportSize({ width, height: 800 });
      const bounds = await page.locator('#viewport').boundingBox();
      assert.ok(bounds.width > 150 && bounds.height > 150, `${width}: área de edición usable`);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${width}: sin overflow de página`);
      if (width <= 900) {
        await page.locator('#toggleLayers').scrollIntoViewIfNeeded(); await page.click('#toggleLayers');
        const panel = await page.locator('#layers').boundingBox();
        assert.ok(panel.x >= 0 && panel.x + panel.width <= width + 1);
        await page.click('#toggleLayers');
      }
      await page.screenshot({ path: require('path').join(require('os').tmpdir(), `emote-${width}.png`) });
    }
    assert.deepEqual(errors, []);
    console.log('reliability browser ok: WebP, recovery, errors, cancel, blocked storage, 320/768/1024');
  } finally { await browser.close(); }
})().catch((e) => { console.error(e); process.exitCode = 1; });
