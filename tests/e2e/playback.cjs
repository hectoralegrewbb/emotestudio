const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const url = process.env.APP_URL || `http://localhost:${process.env.PORT || 5174}/`;
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'],
    proxy: process.env.APP_URL && process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY } : undefined,
  });
  try {
    for (const mobile of [false, true]) {
      const context = await browser.newContext({ viewport: mobile ? { width: 390, height: 844 } : { width: 1280, height: 900 }, hasTouch: mobile, isMobile: mobile, ignoreHTTPSErrors: true });
      const page = await context.newPage(), errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await page.goto(url, { waitUntil: 'networkidle' });
      await page.waitForFunction(() => window.emoteStudio);
      await page.evaluate(async () => {
        const { createDocument, createImageLayer, addLayer, setKeyframe } = await import(new URL('src/core/docModel.js', location.href));
        const asset = { width: 24, height: 24, data: new Uint8ClampedArray(24 * 24 * 4) };
        for (let i = 0; i < asset.data.length; i += 4) asset.data.set([240, 60, 140, 255], i);
        let doc = createDocument({ name: 'Playback regression', width: 128, height: 128, duration: 24, fps: 24 });
        doc.assets.sprite = asset;
        const layer = createImageLayer(doc, { name: 'Moving square', assetId: 'sprite', asset, x: 24, y: 40 });
        doc = addLayer(doc, layer);
        for (const [t, v] of [[0, 0], [8, 48], [16, 0]]) doc = setKeyframe(doc, layer.id, 'tx', t, v, 'linear');
        const { store, viewport } = emoteStudio;
        store.replace(doc); store.select(layer.id); store.setOption('wire', false); store.setOption('onion', false); viewport.fit();
        const original = viewport.poseClient.evaluate.bind(viewport.poseClient);
        window.playbackProbe = { delay: 80, fail: false, active: 0, maxActive: 0, draws: 0, frames: [], pixels: [] };
        viewport.poseClient.evaluate = async (...args) => {
          const p = playbackProbe; p.active++; p.maxActive = Math.max(p.maxActive, p.active);
          try {
            const items = p.fail ? null : await original(...args);
            await new Promise((r) => setTimeout(r, p.delay));
            if (p.fail) throw new Error('simulated worker failure');
            return items;
          } finally { p.active--; }
        };
        const draw = viewport.renderer.draw.bind(viewport.renderer);
        viewport.renderer.draw = (...args) => {
          const result = draw(...args), p = playbackProbe;
          p.draws++; p.frames.push(viewport.renderedTime); p.pixels.push(viewport.glCanvas.toDataURL());
          return result;
        };
      });
      await page.waitForFunction(() => window.playbackProbe.draws > 0);
      const play = page.getByTitle('Reproducir / pausar (Espacio)', { exact: true });
      await page.evaluate(() => { playbackProbe.draws = 0; playbackProbe.pixels = []; playbackProbe.frames = []; });
      await play.click();
      // Debe dibujar DURANTE playback aunque el reloj adelante cada ~16 ms y el worker tarde 80 ms.
      await page.waitForFunction(() => playbackProbe.draws >= 5, null, { timeout: 6000 });
      const slow = await page.evaluate(() => ({ playing: emoteStudio.store.playing, draws: playbackProbe.draws, pixelStates: new Set(playbackProbe.pixels).size, times: new Set(playbackProbe.frames).size, max: playbackProbe.maxActive }));
      assert.equal(slow.playing, true); assert.ok(slow.pixelStates >= 3, 'el canvas cambia, no solo el reloj');
      assert.ok(slow.times >= 3); assert.equal(slow.max, 1, 'solo una pose en vuelo');
      await play.click();
      await page.waitForFunction(() => !emoteStudio.viewport.posePending && emoteStudio.viewport.renderedTime === emoteStudio.store.time);
      const paused = await page.evaluate(() => emoteStudio.store.time); await delay(180);
      assert.equal(await page.evaluate(() => emoteStudio.store.time), paused);
      // Scrubbing rápido y una respuesta en vuelo no pueden restaurar un cuadro anterior.
      await page.evaluate(() => { emoteStudio.store.setTime(2); emoteStudio.viewport._doRender(); emoteStudio.store.setTime(15); });
      await page.waitForFunction(() => emoteStudio.viewport.renderedTime === 15 && !emoteStudio.viewport.posePending);
      // Overlay del pivote coincide con la pose dibujada, no con el reloj adelantado.
      await page.evaluate(() => { playbackProbe.overlayTimes = []; const v = emoteStudio.viewport, arc = v.ctx.arc.bind(v.ctx); v.ctx.arc = (x, y, ...a) => { playbackProbe.overlayTimes.push({ x, time: v.renderedTime }); return arc(x, y, ...a); }; });
      await play.click(); await page.waitForFunction(() => playbackProbe.overlayTimes.length >= 4);
      const overlays = await page.evaluate(async () => {
        const { pivotInDocument } = await import(new URL('src/core/pick.js', location.href));
        const { store, viewport } = emoteStudio;
        return playbackProbe.overlayTimes.every(({ x, time }) => Math.abs(x - viewport.toScreen(...pivotInDocument(store.doc, store.layer, time))[0]) < 0.001);
      });
      assert.equal(overlays, true);
      // Abrir exportación pausa y fija el cuadro a exportar.
      await page.click('#exportBtn'); assert.equal(await page.evaluate(() => emoteStudio.store.playing), false);
      await page.keyboard.press('Escape');
      // Worker fallido: el fallback también debe mostrar movimiento, sin cola infinita.
      await page.evaluate(() => { playbackProbe.fail = true; playbackProbe.draws = 0; playbackProbe.pixels = []; });
      await play.click(); await page.waitForFunction(() => playbackProbe.draws >= 4);
      assert.ok(await page.evaluate(() => new Set(playbackProbe.pixels).size >= 2));
      await play.click();
      // Reducir duración limita el reloj y permite exportar PNG; fin sin loop/reinicio.
      await page.evaluate(() => { const s = emoteStudio.store; s.setTime(23); s.commit({ ...s.doc, duration: 12, loop: false }); });
      assert.equal(await page.evaluate(() => emoteStudio.store.time), 12);
      const png = await page.evaluate(async () => (await emoteStudio.runExport({ format: 'png', size: 28, supersample: 1, currentFrame: emoteStudio.store.time })).frames);
      assert.equal(png, 1);
      await play.click(); await page.waitForFunction(() => emoteStudio.store.time > 0 && emoteStudio.store.time < 12);
      await page.waitForFunction(() => !emoteStudio.store.playing && emoteStudio.store.time === 12);
      await page.waitForFunction(() => emoteStudio.viewport.renderedTime === 12);
      // Space sostenido no alterna reproducción por autorepeat.
      await page.locator('#overlay').focus(); await page.keyboard.down('Space'); await page.keyboard.down('Space');
      assert.equal(await page.evaluate(() => emoteStudio.store.playing), true); await page.keyboard.up('Space');
      await page.keyboard.press('Space'); assert.equal(await page.evaluate(() => emoteStudio.store.playing), false);
      assert.deepEqual(errors, []);
      console.log(`${mobile ? 'mobile' : 'desktop'} playback ok: ${slow.draws} draws, ${slow.pixelStates} canvas states, slow/failing worker, pause/scrub/overlay/export/end/restart`);
      await context.close();
    }
  } finally { await browser.close(); }
})().catch((e) => { console.error(e); process.exitCode = 1; });
