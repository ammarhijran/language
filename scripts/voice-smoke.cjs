// Optional. Run node scripts/voice-smoke.cjs with Playwright and Chromium installed.
// Render offline in memory so even a previous Azure trial can't change this check.
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

async function check(page) {
  const { reviewPage } = await import('./voice-trial.mjs');
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('request', request => errors.push('Unexpected request ' + request.url().slice(0, 100)));
  await page.route('**/*', route => route.abort());
  await page.evaluate(() => Object.defineProperty(window, 'speechSynthesis', { value: undefined }));
  await page.setContent(await reviewPage());
  page.setDefaultTimeout(25000);

  const tabs = page.locator('nav button');
  const pair = page.locator('#pair');
  const clips = page.locator('.clip');
  const audio = page.locator('audio');
  assert.equal(await tabs.count(), 5);

  // Keep a reference to the original player. A language change replaces its DOM node.
  const oldPlayer = await audio.first().elementHandle();
  await pair.tap();
  await page.waitForFunction(() => document.querySelector('audio').currentTime > 0);
  await tabs.nth(1).tap();
  assert.ok(await oldPlayer.evaluate(player => player.paused));
  assert.equal(await pair.textContent(), 'Play both');
  await pair.tap();
  assert.equal(await pair.textContent(), 'Stop');
  await pair.tap();
  assert.ok(await audio.evaluateAll(players => players.every(player => player.paused)));

  // A single clip must interrupt the previous one, and stop on a second tap.
  await clips.first().tap();
  await clips.last().tap();
  assert.deepEqual(await audio.evaluateAll(players => players.map(player => player.paused)), [true, false]);
  await clips.last().tap();
  assert.ok(await audio.last().evaluate(player => player.paused));

  // A user switches players while the old clip is still loading. An error
  // for the detached source must not interrupt the newly selected clip.
  await audio.first().evaluate(player => {
    player.play = () => new Promise((_, reject) => { window.failOld = reject; });
  });
  await clips.first().tap();
  await tabs.nth(2).tap();
  await clips.last().tap();
  await page.evaluate(() => window.failOld(new DOMException('old source', 'NotSupportedError')));
  assert.equal(await page.locator('#status').innerText(), '');
  assert.ok(await audio.last().evaluate(player => !player.paused));
  await clips.last().tap();

  // A system pause or a hidden document must retire the whole sequence.
  for (const reason of ['pause', 'hide']) {
    await pair.tap();
    await page.waitForFunction(() => document.querySelector('audio').currentTime > 0);
    await page.evaluate(reason => {
      if (reason === 'pause') document.querySelector('audio').pause();
      else {
        Object.defineProperty(document, 'hidden', { configurable: true, value: true });
        document.dispatchEvent(new Event('visibilitychange'));
        delete document.hidden;
      }
    }, reason);
    await page.waitForFunction(() => document.querySelector('#pair').textContent === 'Play both', undefined,
      { timeout: 1000 });
    assert.ok(await audio.evaluateAll(players => players.every(player => player.paused)));
    assert.equal(await page.locator('.clip[aria-pressed=true]').count(), 0);
  }

  for (const tab of await tabs.all()) {
    await tab.tap();
    const course = await tab.textContent();
    const details = page.locator('#credits summary');
    if (await details.count()) {
      await details.tap();
      assert.match(await page.locator('#credits').innerText(), /\.wav/);
    }
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 320, course);
    assert.equal(await audio.count(), 2);
    // Observe real playback order, including any overlap, without timing short clips.
    await page.evaluate(() => {
      const [a, b] = document.querySelectorAll('audio');
      window.playback = [];
      a.onplaying = () => window.playback.push('A');
      b.onplaying = () => window.playback.push(a.ended ? 'B' : 'overlap');
    });
    await pair.tap();
    await page.waitForFunction(() => document.querySelectorAll('audio')[1].ended);
    await page.waitForFunction(() => document.querySelector('#pair').textContent === 'Play both');
    assert.deepEqual(await page.evaluate(() => window.playback), ['A', 'B'], course);
    assert.equal(await page.locator('.clip[aria-pressed=true]').count(), 0, course);
    assert.equal(await page.locator('#status').innerText(), '', course);
    assert.deepEqual(errors, [], course);
    console.log(course + ' played both clips offline.');
  }
}

async function main() {
  const browser = await chromium.launch({ executablePath: process.env.SMOKE_CHROMIUM });
  try {
    const page = await browser.newPage({
      offline: true, isMobile: true, hasTouch: true, viewport: { width: 320, height: 812 },
    });
    await check(page);
  } finally {
    await browser.close();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
