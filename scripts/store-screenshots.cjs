// Generates App Store / Google Play screenshots and graphics into store/.
//
//   npm start                     # in one terminal (serves the app on :8000)
//   node scripts/store-screenshots.cjs             # every set, the icons and the feature graphic
//   node scripts/store-screenshots.cjs graphics    # only the icons and the feature graphic
//   node scripts/store-screenshots.cjs feature     # only the feature graphic
//   STORE_ONLY=android-phone STORE_SHOTS=01-home node scripts/store-screenshots.cjs
//
// STORE_ONLY names the sets (folders) to make and STORE_SHOTS the pictures, several with commas. With STORE_SHOTS the
// other pictures of a set stay as they are; without it a set is made afresh.
//
// Emoji and the letters Inter does not have come from the machine, and a Mac draws Apple's. The workflow "Store
// pictures" makes them on Linux, where they are Android's, as in every set so far: use it for what goes to a store.
//
// Requires Playwright with Chromium (npm i -D playwright && npx playwright install chromium).
// Speech APIs are mocked so the screens show audio, voices and a
// pronunciation score without a microphone.
const fs = require('fs');
const path = require('path');

const BASE = process.env.LISAN_URL || 'http://localhost:8000/';
const OUT = path.join(__dirname, '..', 'store');
// The id of the current “What’s new” list (js/news.js), so the seeded state has already seen it.
const NEWS_ID = (/id: '([^']+)'/.exec(fs.readFileSync(path.join(__dirname, '..', 'js', 'news.js'), 'utf8')) || [])[1] || '';

// The courses in the order the store texts name them, with their colour and greeting on the feature graphic.
// tests/store-assets.test.js compares them with js/languages/meta.js, and with the words of the first shot.
const COURSES = [
  { code: 'en', name: 'English', colour: '#E9A8F2', hello: 'Hello' },
  { code: 'tr', name: 'Turkish', colour: '#F4958B', hello: 'Merhaba' },
  { code: 'uk', name: 'Ukrainian', colour: '#8DBBEE', hello: 'Привіт' },
  { code: 'ja', name: 'Japanese', colour: '#F2B95E', hello: 'こんにちは' },
  { code: 'ar', name: 'Arabic', colour: '#77CFAE', hello: 'مرحبا' },
];

// The app's own Inter (css/styles.css), carried along in the page, so that the words around a screen look the same on
// every machine. Until December 2026 they took whatever font the machine had.
const CSS = path.join(__dirname, '..', 'css');
const INTER = (fs.readFileSync(path.join(CSS, 'styles.css'), 'utf8').match(/@font-face \{[^}]*\}/g) || [])
  .map((face) => face.replace(/url\("([^"]+)"\)/, (_, file) => `url(data:font/woff2;base64,${fs.readFileSync(path.join(CSS, file)).toString('base64')})`))
  .join('\n');
const FONT = "Inter,system-ui,-apple-system,'Segoe UI',Roboto,sans-serif";

// The store set, in order. Most people see only the first three, so they carry
// the pitch: the promise, what makes the app different (all of it in the learner's
// own language, shown in Arabic), the main feature in use.
// Headlines stay at six words or fewer (readable as a thumbnail); store text
// never has em or en dashes (tests/store-assets.test.js checks both). At most one dark shot.
const SHOTS = [
  { id: '01-home', lang: 'tr', title: 'Five languages, lessons offline', sub: 'English, Turkish, Ukrainian, Japanese and Arabic. No account needed', go: '#/' },
  { id: '02-your-language', lang: 'tr', title: 'Learn from your own language', sub: 'Buttons, meanings and examples in the language you speak', go: '#/', settings: { from: 'ar' } },
  { id: '03-lesson', lang: 'ja', title: 'Hear it, read it, learn it', sub: 'Every word with its sound, reading and an example', go: 'lesson' },
  { id: '04-speak', lang: 'tr', title: 'See which sounds to fix', sub: 'Say a word and the letters to work on light up', go: 'speak' },
  { id: '05-path', lang: 'tr', title: 'Follow your path, win the day', sub: 'Daily quests, combos, stars and a reward chest', go: '#/learn' },
  { id: '06-phrasebook', lang: 'ar', title: 'Phrases for real situations', sub: 'Standard and Egyptian Arabic, polite and everyday', go: '#/phrases' },
  { id: '07-read', lang: 'uk', title: 'Read and listen, line by line', sub: 'Dialogues and stories with tap a word help', go: '#/read/uk-the-mitten-tale' },
  { id: '08-progress', lang: 'tr', title: 'Reviews come before you forget', sub: 'Spaced repetition, streaks and a daily goal', go: '#/progress' },
];

const TARGETS = [
  // App Store: iPhone (two sizes) and 13" iPad (2064×2752). Google Play: phone 1080×1920.
  // The whole screen fits in the frame (nothing half shown at the bottom); the viewport is the screen without its status bar.
  // Apple requires the 6.3" iPhone size (1206×2622) since December 2026 and calls the 6.9" one optional.
  { dir: 'ios-iphone-6.3', w: 1206, h: 2622, viewport: { width: 402, height: 821 }, scale: 3, frame: 0.74, title: 90, sub: 43 },
  { dir: 'ios-iphone-6.9', w: 1290, h: 2796, viewport: { width: 430, height: 878 }, scale: 3, frame: 0.76, title: 96, sub: 46 },
  { dir: 'ios-ipad-13', w: 2064, h: 2752, viewport: { width: 1032, height: 1340 }, scale: 2, frame: 0.73, title: 120, sub: 56 },
  { dir: 'android-phone', w: 1080, h: 1920, viewport: { width: 412, height: 870 }, scale: 2.625, frame: 0.66, title: 92, sub: 40 },
  // Google Play tablets: 7-inch (1200×1920) and 10-inch (1600×2560).
  { dir: 'android-tablet-7', w: 1200, h: 1920, viewport: { width: 600, height: 900 }, scale: 2, frame: 0.72, title: 96, sub: 42 },
  { dir: 'android-tablet-10', w: 1600, h: 2560, viewport: { width: 640, height: 1000 }, scale: 2.5, frame: 0.74, title: 124, sub: 54 },
];
// Store screenshots show a clean phone status bar: a fixed time, full signal and battery, no notifications.
const STATUS_TIME = '9:41';

function mocks(state) {
  if (location.protocol === 'about:') return;
  localStorage.setItem('lisan:v1', state);
  const s = window.speechSynthesis;
  const voices = [['Samantha', 'en-US'], ['Yelda', 'tr-TR'], ['Lesya', 'uk-UA'], ['Kyoko', 'ja-JP'], ['Maged', 'ar-SA'], ['Salma', 'ar-EG']]
    .map(([name, lang]) => ({ name, lang, voiceURI: name, localService: true, default: false }));
  window.SpeechSynthesisUtterance = class { constructor(t) { this.text = t; } };
  s.getVoices = () => voices;
  s.speak = (u) => setTimeout(() => u.onend && u.onend(), 20);
  s.cancel = () => {};
  window.SpeechRecognition = class {
    start() { setTimeout(() => this.onresult({ results: [[{ transcript: window.__heard || '', confidence: 0.9 }]] }), 50); }
    stop() {} abort() {}
  };
}

function seedState(lang, extra = {}) {
  const now = Date.now();
  const day = 864e5;
  const learned = ['merhaba', 'selam', 'günaydın', 'iyi-akşamlar', 'iyi-geceler', 'hoşça-kal', 'güle-güle', 'görüşürüz', 'nasılsın', 'iyiyim',
    'teşekkürler', 'lütfen', 'evet', 'hayır', 'tamam', 'bir', 'iki', 'üç', 'dört', 'beş', 'altı', 'yedi', 'sekiz', 'dokuz', 'on',
    'su', 'ekmek', 'çay', 'kahve', 'süt', 'peynir', 'zeytin', 'anne', 'baba', 'kardeş', 'arkadaş', 'çocuk', 'aile'];
  const cards = {};
  learned.forEach((id, i) => {
    const interval = [1, 3, 8, 21, 34][i % 5];
    cards[id] = { ease: 2.5, interval, reps: 2 + (i % 4), lapses: 0, due: i % 6 === 0 ? now - 3600e3 : now + interval * day, added: now - 20 * day };
  });
  const days = {};
  for (let k = 0; k < 14; k++) {
    if (k === 9) continue;
    const d = new Date(now - k * day);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    days[key] = { reviews: 8 + ((k * 7) % 13), learned: k % 3 ? 0 : 5, practiced: 4, correct: 8 };
  }
  // (newsSeen: the “New in …” card is not what a store screenshot should show)
  // (motion off: every screen is captured at rest, never half-way through an animation)
  // Some XP and today's quests under way, so Home shows the game as a learner a week in sees it.
  const t = new Date(now);
  const today = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
  const game = { xp: 1240, xpBy: { tr: 1240 }, daily: { day: today, picks: ['learn', 'combo', 'xp'], p: { learned: 5, combo: 6, xp: 95 }, done: { learn: true }, chest: '' } };
  return JSON.stringify({ settings: { autoplay: false, onboarded: true, lang, newsSeen: NEWS_ID, motion: 'off', ...extra }, progress: { tr: { cards, days } }, game });
}

async function capture(browser, t, shot, state) {
  const ctx = await browser.newContext({ viewport: t.viewport, deviceScaleFactor: t.scale, colorScheme: shot.dark ? 'dark' : 'light', serviceWorkers: 'block' });
  await ctx.addInitScript(mocks, state);
  const page = await ctx.newPage();
  if (shot.go === 'speak') {
    await page.goto(`${BASE}#/word/${encodeURIComponent('günaydın')}`);
    await page.waitForSelector('.word-detail');
    await page.evaluate(() => { window.__heard = 'günaydin'; });
    await page.click('.speak .mic-btn');
    await page.waitForSelector('.speak-result:not([hidden])');
  } else if (shot.go === 'lesson') {
    await page.goto(`${BASE}#/learn/essentials`);
    await page.waitForSelector('.intro');
  } else {
    await page.goto(BASE + shot.go);
    await page.waitForSelector('.tabbar');
    await page.waitForTimeout(600);
  }
  // The start screen hands over after about a second: wait until it has gone.
  await page.waitForFunction(() => !document.getElementById('boot'), null, { timeout: 5000 }).catch(() => {});
  await page.waitForTimeout(500);
  // Achievement pop-ups (the seeded progress earns a few) would cover the screen.
  for (let i = 0; i < 8 && await page.$('.celebrate'); i++) {
    await page.keyboard.press('Escape');
    await page.waitForTimeout(350);
  }
  // Bring the interesting part of the screen just below the top bar.
  const focus = { speak: '.speak', '#/phrases': '.chip-scroll', '#/read/uk-the-mitten-tale': '.read-tr', '#/practice': '.study-mode' }[shot.go];
  if (focus) {
    await page.evaluate((sel) => {
      const el = document.querySelector(sel);
      const box = sel === '.speak' ? el.closest('section, .card') : sel === '.study-mode' ? (el.previousElementSibling || el) : el;
      // Below the top bar, and below the reader's sticky player bar where there is one.
      const bar = document.querySelector('.read-bar');
      const covered = document.querySelector('.topbar').offsetHeight + (bar ? bar.offsetHeight + 8 : 0);
      const top = box.getBoundingClientRect().top + window.scrollY - covered - 12;
      window.scrollTo(0, top);
    }, focus);
    await page.waitForTimeout(300);
  }
  // The machine of the workflow has Noto Naskh Arabic by its name, which no phone does, and it stands higher in the line:
  // the hamza of أساسيات lost its top there. On both phones these rows are whole (28 December 2026).
  await page.addStyleTag({ content: '.up-next-name:lang(ar) { padding-block: .35em; margin-block: -.35em; }' });
  const buf = await page.screenshot();
  await ctx.close();
  return buf;
}

/** Signal, Wi-Fi and a full battery, in the text colour: Android's shapes, or an iPhone's (bars, arcs, a solid battery). */
function statusIcons(px, ios) {
  if (ios) {
    const w = (n) => Math.round((px * n) / 12);
    return `<span style="display:flex;gap:${w(5)}px;align-items:center">
    <svg width="${w(18)}" height="${px}" viewBox="0 0 18 12" fill="currentColor"><rect y="8" width="3" height="4" rx="1"/><rect x="5" y="5.5" width="3" height="6.5" rx="1"/><rect x="10" y="3" width="3" height="9" rx="1"/><rect x="15" width="3" height="12" rx="1"/></svg>
    <svg width="${w(17)}" height="${px}" viewBox="0 0 17 12" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 4.4a10.6 10.6 0 0 1 15 0"/><path d="M3.8 7.3a6.7 6.7 0 0 1 9.4 0"/><path d="M8.5 12 6 9.4a3.5 3.5 0 0 1 5 0z" fill="currentColor" stroke="none"/></svg>
    <svg width="${w(27)}" height="${px}" viewBox="0 0 27 12"><rect x=".5" y=".5" width="23" height="11" rx="3.4" fill="none" stroke="currentColor" opacity=".4"/><rect x="2" y="2" width="20" height="8" rx="2" fill="currentColor"/><path d="M25 4v4a2.2 2.2 0 0 0 0-4z" fill="currentColor" opacity=".45"/></svg></span>`;
  }
  return `<span style="display:flex;gap:${Math.round(px * 0.35)}px;align-items:center">
    <svg width="${px}" height="${px}" viewBox="0 0 24 24" fill="currentColor"><path d="M2 22h20V2z"/></svg>
    <svg width="${px}" height="${px}" viewBox="0 0 24 24" fill="currentColor"><path d="M12 21 0 8a17 17 0 0 1 24 0z"/></svg>
    <svg width="${Math.round(px * 1.5)}" height="${px}" viewBox="0 0 36 24"><rect x="1" y="5" width="30" height="14" rx="3" fill="none" stroke="currentColor" stroke-width="2"/><rect x="4" y="8" width="24" height="8" rx="1.5" fill="currentColor"/><rect x="32" y="9" width="3" height="6" rx="1" fill="currentColor"/></svg></span>`;
}

async function compose(browser, t, shot, png) {
  const page = await browser.newPage({ viewport: { width: t.w, height: t.h } });
  const frameW = Math.round(t.w * t.frame);
  const radius = Math.round(frameW * 0.075);
  const ios = t.dir.startsWith('ios-');
  const pad = t.dir.startsWith('ios-ipad');
  // The status bar's height, and its text: an iPad's is small, an iPhone's makes room for the Dynamic Island.
  const bar = Math.round(frameW * (pad ? 0.034 : ios ? 0.115 : 0.075));
  const text = Math.round(ios && !pad ? frameW * 0.04 : bar * 0.5);
  const island = ios && !pad ? `<span style="position:absolute;left:50%;top:${Math.round(bar * 0.2)}px;transform:translateX(-50%);width:${Math.round(frameW * 0.29)}px;height:${Math.round(frameW * 0.083)}px;border-radius:999px;background:#000"></span>` : '';
  await page.setContent(`<!doctype html><html><head><style>${INTER}</style></head><body style="margin:0;width:${t.w}px;height:${t.h}px;overflow:hidden;
      background:radial-gradient(circle at 20% 0%, #6d28d9 0%, #4C1D95 45%, #2e1065 100%);
      font-family:${FONT};display:flex;flex-direction:column;align-items:center">
    <h1 style="color:#fff;font-size:${t.title}px;font-weight:800;line-height:1.08;text-align:center;text-wrap:balance;letter-spacing:-.01em;margin:${Math.round(t.h * 0.055)}px ${Math.round(t.w * 0.07)}px 0">${shot.title}</h1>
    <p style="color:rgba(255,255,255,.86);font-size:${t.sub}px;line-height:1.3;text-align:center;text-wrap:balance;margin:${Math.round(t.sub * 0.6)}px ${Math.round(t.w * (pad ? 0.04 : 0.09))}px 0">${shot.sub}</p>
    <div style="${ios ? 'flex-shrink:0;' : ''}margin-top:${Math.round(t.h * 0.045)}px;width:${frameW}px;border-radius:${radius}px;overflow:hidden;
      border:${Math.round(frameW * 0.022)}px solid #15110e;background:#15110e;box-shadow:0 40px 90px rgba(0,0,0,.35)">
      <div style="position:relative;display:flex;align-items:center;justify-content:space-between;height:${bar}px;padding:0 ${Math.round(pad ? bar * 1.2 : ios ? frameW * 0.085 : bar * 0.9)}px;
        background:${shot.dark ? '#121110' : '#faf7f2'};color:${shot.dark ? '#f3eee6' : '#1f1b16'};font-weight:600;font-size:${text}px;
        border-radius:${Math.round(radius * 0.8)}px ${Math.round(radius * 0.8)}px 0 0">
        <span>${STATUS_TIME}</span>${island}${statusIcons(Math.round(ios ? text * 0.74 : bar * 0.48), ios)}</div>
      <img src="data:image/png;base64,${png.toString('base64')}" style="display:block;width:100%">
    </div></body></html>`);
  const dir = path.join(OUT, 'screenshots', t.dir);
  fs.mkdirSync(dir, { recursive: true });
  await page.evaluate(() => document.fonts.ready);
  // On an iPhone or iPad picture the whole device stands in the picture: one more line of words pushes it over the edge.
  const bottom = await page.evaluate(() => document.querySelector('img').parentElement.getBoundingClientRect().bottom);
  if (ios && bottom > t.h) throw new Error(`${t.dir}/${shot.id}: the device ends at ${Math.round(bottom)} of ${t.h} px`);
  await page.screenshot({ path: path.join(dir, `${shot.id}.png`) });
  await page.close();
}

// The name on the feature graphic.
const APP_NAME = 'Verbuzo';

async function graphics(browser, featureOnly) {
  const dir = path.join(OUT, 'graphics');
  fs.mkdirSync(dir, { recursive: true });
  // The app icon: a glowing yellow V with buzz lines on violet (design/icons/, see its README).
  const logo = fs.readFileSync(path.join(__dirname, '..', 'design', 'icons', 'app-icon-512.svg'), 'utf8');
  const sized = (px) => logo.replace(/<svg ([^>]*?)width="\d+" height="\d+"/, `<svg $1width="${px}" height="${px}"`);

  // Google Play app icon: 512×512, full-bleed square (Play applies its own mask).
  // App Store icon: 1024×1024, no transparency, no rounded corners.
  for (const [px, file] of featureOnly ? [] : [[512, 'play-icon-512.png'], [1024, 'app-store-icon-1024.png']]) {
    const icon = await browser.newPage({ viewport: { width: px, height: px } });
    await icon.setContent(`<body style="margin:0">${sized(px)}</body>`);
    await icon.screenshot({ path: path.join(dir, file) });
    await icon.close();
  }

  // Google Play feature graphic: 1024×500, on the icon's own violet.
  const page = await browser.newPage({ viewport: { width: 1024, height: 500 } });
  await page.setContent(`<style>${INTER}</style><body style="margin:0;width:1024px;height:500px;overflow:hidden;font-family:${FONT};
      background:radial-gradient(circle at 25% 20%, #6d28d9 0%, #4C1D95 50%, #2e1065 100%);display:flex;align-items:center;gap:12px;padding:0 56px 0 20px;box-sizing:border-box">
    <div style="flex-shrink:0;width:300px;height:300px;margin:0 40px 0 30px;border-radius:66px;overflow:hidden;box-shadow:0 24px 60px rgba(0,0,0,.35)">${sized(300)}</div>
    <div style="color:#FEF3C7">
      <div style="font-size:84px;font-weight:800;letter-spacing:-.02em;line-height:1;white-space:nowrap">${APP_NAME}</div>
      <div id="names" style="font-size:25px;font-weight:600;margin-top:18px;white-space:nowrap">
        ${COURSES.map((c) => `<span style="color:${c.colour}">${c.name}</span>`).join(' · ')}</div>
      <div id="hello" style="font-size:25px;margin-top:18px;opacity:.85;white-space:nowrap">${COURSES.map((c) => `<bdi>${c.hello}</bdi>`).join(' · ')}</div>
    </div></body>`);
  await page.evaluate(() => document.fonts.ready);
  // One more course can push a line over the edge: 40 px stay free on the right, for Play's rounded corners too.
  const right = await page.evaluate(() => Math.max(...['names', 'hello'].map((id) => { const r = document.createRange(); r.selectNodeContents(document.getElementById(id)); return r.getBoundingClientRect().right; })));
  if (right > 984) throw new Error(`the feature graphic's words end at ${Math.round(right)} of 1024 px`);
  await page.screenshot({ path: path.join(dir, 'play-feature-graphic-1024x500.png') });
  await page.close();
}

/** The names in STORE_ONLY or STORE_SHOTS, or null for all. A name nobody knows stops the run: it would make nothing, quietly. */
function chosen(variable, known) {
  if (!process.env[variable]) return null;
  const names = process.env[variable].split(',');
  const unknown = names.filter((name) => !known.includes(name));
  if (unknown.length) throw new Error(`${variable}: no ${unknown.join(', ')}. There are ${known.join(', ')}`);
  return names;
}

async function main(what) {
  const only = chosen('STORE_ONLY', TARGETS.map((t) => t.dir));
  const some = chosen('STORE_SHOTS', SHOTS.map((s) => s.id));
  const { chromium } = require('playwright');
  const browser = await chromium.launch();
  for (const t of what ? [] : TARGETS.filter((x) => !only || only.includes(x.dir))) {
    // A fresh folder per target, so a shot that was dropped or renamed does not linger. Not when only some are made.
    if (!some) fs.rmSync(path.join(OUT, 'screenshots', t.dir), { recursive: true, force: true });
    for (const shot of SHOTS.filter((s) => !some || some.includes(s.id))) {
      const state = JSON.parse(seedState(shot.lang, shot.settings));
      // A word not started yet has a shorter page: the word itself and its score fit on one iPad screen.
      if (shot.go === 'speak' && t.dir.startsWith('ios-ipad')) delete state.progress.tr.cards['günaydın'];
      const png = await capture(browser, t, shot, JSON.stringify(state));
      await compose(browser, t, shot, png);
      process.stdout.write('.');
    }
  }
  if (what || (!only && !some)) await graphics(browser, what === 'feature');
  await browser.close();
  console.log(`\nWrote ${what || [only, some].filter(Boolean).map((names) => names.join(', ')).join(': ') || 'screenshots and graphics'} to ${OUT}`);
}

module.exports = { COURSES, SHOTS, TARGETS, chosen, mocks };
if (require.main === module) main(process.argv[2]).catch((e) => { console.error(e); process.exit(1); });
