// Browser smoke test: opens the real app in Chromium or WebKit for every language and
// walks its screens - every topic, a word page per topic, the phrasebook,
// Read & Listen (a long text, its practice modes, filling the gaps, adding your own text),
// hands-free listening, dictation and a lesson - and fails on any script
// error, error screen or sideways scroll at phone width.
//
//   npm run smoke              # all five languages
//   MOBILE_BROWSER=webkit npm run smoke   # with Playwright WebKit installed
//   npm run smoke -- tr ja     # only these
//
// Install the selected engine with npx playwright install chromium webkit.
// Speech is stubbed: a fake voice per language that "speaks" instantly.
const { spawn } = require('node:child_process');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const PORT = Number(process.env.SMOKE_PORT) || 8177;
const BASE = `http://localhost:${PORT}/`;
// SMOKE_WIDTH=320 SMOKE_TEXT=xl walks the app as a small phone with extra-large text.
const WIDTH = Number(process.env.SMOKE_WIDTH) || 360;
const TEXT = ['l', 'xl'].includes(process.env.SMOKE_TEXT) ? process.env.SMOKE_TEXT : 'm';
const SAMPLE = {
  tr: 'Merhaba! Benim adım Alex. Türkçe öğreniyorum.',
  uk: 'Добрий день! Мене звати Алекс. Я вчу українську.',
  ja: '皆さん、こんにちは。アレックスです。日本語を勉強しています。',
  ar: 'مرحبا! اسمي أليكس. أتعلم العربية.',
  en: 'Hello! My name is Alex. I am learning English.',
};

function stubs([lang, textSize, from = 'en']) {
  if (location.protocol === 'about:') return;
  if (!localStorage.getItem('lisan:v1')) {
    localStorage.setItem('lisan:v1', JSON.stringify({ settings: { onboarded: true, autoplay: false, lang, from, gameOn: false, textSize }, progress: {}, game: {} }));
  }
  window.SpeechSynthesisUtterance = class { constructor(t) { this.text = t; } };
  const voices = ['tr-TR', 'uk-UA', 'ja-JP', 'ar-SA', 'ar-EG', 'en-US'].map((l) => ({ name: `Test ${l}`, lang: l, localService: true, voiceURI: l, default: l === 'ar-EG' }));
  voices.push({ name: 'Second Egyptian', lang: 'ar-EG', localService: true, voiceURI: 'eg2' });
  // WebKit can release its native wrapper between this init script and
  // the first lesson. Give the document its own stable synthetic voice list.
  Object.defineProperty(window, 'speechSynthesis', {
    configurable: true,
    value: Object.assign(new EventTarget(), {
      getVoices: () => voices,
      speak(u) {
        window.lastSpeech = [u.voice?.voiceURI, u.text, u.rate];
        setTimeout(() => u.onend?.(), 5);
      },
      cancel() {},
    }),
  });
}

// Playwright presses faster than any hand, often on a spot that it has only just scrolled to, and noStrayTouch()
// (js/boot.js) takes that for a second touch. Here each touch gets a second of its own. checkSecondTouch() touches quickly.
function patientHand() {
  const own = Object.getOwnPropertyDescriptor(Event.prototype, 'timeStamp').get;
  let at = 0;
  Object.defineProperty(PointerEvent.prototype, 'timeStamp', {
    configurable: true, get() { return /^pointer(down|up)$/.test(this.type) ? (at += 1000) : own.call(this); },
  });
}

async function serve() {
  const child = spawn(process.execPath, [path.join(ROOT, 'scripts', 'serve.js')], { env: { ...process.env, PORT: String(PORT) }, stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((resolve, reject) => {
    child.stdout.on('data', (d) => { if (String(d).includes('running')) resolve(); });
    child.on('exit', (code) => reject(new Error(`server exited (${code}) - is port ${PORT} in use? Set SMOKE_PORT.`)));
    setTimeout(() => reject(new Error('server did not start')), 8000);
  });
  return child;
}

// A file from another course must change both the saved setting and the
// running lesson. Check the new voice through the real Settings control.
async function checkCourseRestore(browser) {
  const page = await browser.newPage({ viewport: { width: WIDTH, height: 844 } });
  try {
    await page.addInitScript(stubs, ['tr', 'm']);
    await page.goto(BASE + '#/settings/data');
    await page.waitForSelector('.lang-pill [lang="tr"]', { state: 'attached' });
    const backup = await page.evaluate(async () => JSON.parse((await import('/js/store.js')).exportData()));
    backup.settings.lang = 'ja';
    // One unreadable card must not stop the rest from coming back.
    const card = { ease: 2.5, interval: 1, reps: 1, due: 100, last: null };
    backup.progress.ja = { cards: { kept: card, broken: null }, days: {} };
    const input = page.locator('input[type=file][accept*="json"]');
    const select = () => input.setInputFiles({ name: 'test.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup)) });
    for (const accepted of [false, true]) {
      await select();
      const message = await page.locator('#ask-question').innerText({ timeout: 5000 });
      await page.locator(accepted ? '#ask-yes' : '#ask-no').click();
      if (!message.includes('Course: Japanese')) throw new Error('Restore omitted the course.');
      if (!message.includes('Review cards: 1 ') || !message.includes('Damaged in this file: 1 review card. ')) throw new Error('Restore hid a damaged card: ' + message);
      if (!accepted && await page.locator('.lang-pill [lang="tr"]').count() !== 1) throw new Error('Cancelled restore changed course.');
    }
    await page.waitForSelector('.lang-pill [lang="ja"]', { state: 'attached' });
    const cards = await page.evaluate(async () => Object.keys((await import('/js/store.js')).getCards('ja')).join());
    if (cards !== 'kept') throw new Error('Restore kept the wrong cards: ' + cards);
    await page.evaluate(() => { location.hash = '#/settings/audio'; });
    await page.locator('#voice-test').click();
    if (await page.evaluate(() => window.lastSpeech?.[0]) !== 'ja-JP') throw new Error('Restore retained the previous voice.');
  } finally { await page.close(); }
}

// The button that asks first can stand right where its question puts "yes". A second tap on the same spot must not
// answer it: with "Erase all data" everything a learner has is gone, without a way back.
async function checkDoubleTap(browser) {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true, serviceWorkers: 'block' });
  try {
    await ctx.addInitScript(stubs, ['tr', 'm']);
    const page = await ctx.newPage();
    await page.goto(BASE + '#/settings/delete');
    const opener = page.locator('button.btn.danger').filter({ hasText: 'Erase all data' });
    const yes = page.locator('#ask-yes');
    await opener.tap();
    await yes.click({ trial: true }); // until it can be pressed
    await page.waitForTimeout(600);
    const at = await yes.boundingBox();
    await page.locator('#ask-no').tap();
    // Scroll the panel until the button stands at the height of its "yes". They share a strip about 20 pixels wide.
    const spot = await opener.evaluate((el, at) => {
      let panel = el.parentElement;
      while (panel && !(panel.scrollHeight > panel.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(panel).overflowY))) panel = panel.parentElement;
      const y = at.y + at.height / 2;
      let now = el.getBoundingClientRect();
      (panel || document.scrollingElement).scrollTop += now.top + now.height / 2 - y;
      now = el.getBoundingClientRect();
      const x = (Math.max(now.left, at.x) + Math.min(now.right, at.x + at.width)) / 2;
      return x > at.x && x < at.x + at.width && el.contains(document.elementFromPoint(x, y)) ? { x, y } : null;
    }, at);
    if (!spot) throw new Error('“Erase all data” does not reach the place of its “yes” any more: this check needs another button.');
    for (const gap of [120, 250, 400]) {
      await page.touchscreen.tap(spot.x, spot.y);
      await page.waitForTimeout(gap);
      await page.touchscreen.tap(spot.x, spot.y);
      await page.waitForTimeout(1300);
      if (!page.url().endsWith('#/settings/delete')) throw new Error(`A double tap (${gap} ms) on “Erase all data” erased everything.`);
      if (!await yes.count()) throw new Error(`A double tap (${gap} ms) closed the question before it could be read.`);
      await page.locator('#ask-no').tap();
    }
    await page.touchscreen.tap(spot.x, spot.y);
    await yes.tap(); // waits until it can be pressed
    await page.waitForURL('**/#/welcome', { timeout: 10000 });
  } finally { await ctx.close(); }
}

// People touch twice. The second touch must not reach a button that has only just come up under the finger
// (noStrayTouch() in js/boot.js), and someone who leafs quickly through words they know must not be held up.
async function checkSecondTouch(browser) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, serviceWorkers: 'block' });
  try {
    await ctx.addInitScript(stubs, ['tr', 'm']);
    const page = await ctx.newPage();
    const count = async () => Number.parseInt(await page.locator('.session-count').innerText(), 10);
    const taps = async (button, gaps) => {
      const at = await button.boundingBox();
      const spot = [at.x + at.width / 2, at.y + at.height / 2];
      await page.touchscreen.tap(...spot);
      for (const gap of gaps) { await page.waitForTimeout(gap); await page.touchscreen.tap(...spot); }
      await page.waitForTimeout(700);
    };
    await page.goto(BASE + '#/learn/essentials');
    const next = page.locator('.exercise .continue');
    await next.waitFor();
    await page.locator('#boot').waitFor({ state: 'detached' });
    await taps(next, [120]);
    if (await count() !== 2) throw new Error(`“Next word” touched twice went from word 1 to word ${await count()}.`);
    await taps(next, [350, 350]);
    if (await count() !== 5) throw new Error(`Three calm touches on “Next word” went from word 2 to word ${await count()}, not to 5.`);
    await page.goto(BASE + '#/practice/flashcard/all');
    const show = page.getByRole('button', { name: 'Show answer' });
    await show.waitFor();
    await taps(show, [120]);
    const read = async () => await count() === 1 && await page.getByRole('button', { name: /^Good/ }).count() > 0;
    if (!await read()) throw new Error('A second touch on “Show answer” rated the card before its answer could be read.');
    // A slow, heavy press, and down again at once.
    await page.goto(BASE + '#/');
    await page.goto(BASE + '#/practice/flashcard/all');
    await show.waitFor();
    const at = await show.boundingBox();
    if (at.y < 700) throw new Error(`“Show answer” stands at ${Math.round(at.y)} when a round opens, and jumps to the bottom later.`);
    await page.waitForTimeout(450);
    await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(400);
    await page.mouse.up();
    await page.waitForTimeout(90);
    await page.mouse.down();
    await page.mouse.up();
    await page.waitForTimeout(700);
    if (!await read()) throw new Error('A second touch after a slow press on “Show answer” rated the card before its answer could be read.');
    // One button that shows and then goes on: each touch gets a new one, or the second takes away what the first has shown.
    await page.evaluate(async () => {
      const { setCard } = await import('/js/store.js');
      for (const id of ['merhaba', 'evet']) setCard('tr', id, { ease: 2.5, interval: 3, reps: 2, lapses: 0, due: Date.now() + 1e8, added: Date.now(), last: Date.now() });
    });
    await page.goto(BASE + '#/me');
    await page.goto(BASE + '#/');
    const recall = page.locator('.recall-card button');
    await recall.scrollIntoViewIfNeeded();
    await page.waitForTimeout(450);
    await taps(recall, [90]);
    if (!await page.locator('.recall-answer').count()) throw new Error('A second touch on “Reveal meaning” took the meaning away again.');
    await page.goto(BASE + '#/numbers');
    await page.locator('#view button.btn, #view .link-list a, #view .choice').first().click();
    const typed = page.locator('#number-answer');
    await typed.waitFor();
    await typed.fill('5');
    await page.waitForTimeout(450);
    await taps(page.locator('.numbers-card button[type=submit]'), [90]);
    if (!await page.locator('.numbers-answer').count()) throw new Error('A second touch on “Check” went past the answer in Numbers by ear.');
    await page.goto(BASE + '#/');
    const gear = page.locator('.topbar a[href="#/settings"]');
    await gear.waitFor();
    await taps(gear, [120]);
    if (!await page.locator('.panel').count()) throw new Error('Settings, touched twice, opened and closed again.');
  } finally { await ctx.close(); }
}

// A phone keeps the app in memory overnight. What says "today" has to be new in the morning (in 1.0.0 Home still said
// "Daily goal met"), and at midnight on the open screen, without taking anything from the learner. A round goes on.
async function checkNewDay(browser) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, serviceWorkers: 'block', timezoneId: 'Europe/Istanbul' });
  try {
    await ctx.addInitScript(stubs, ['tr', 'm']);
    await ctx.addInitScript(patientHand);
    await ctx.addInitScript(() => Object.defineProperty(document, 'hidden', { configurable: true, get: () => !!window.away }));
    const page = await ctx.newPage();
    const go = async (path) => { await page.evaluate((to) => { location.hash = to; }, path); await page.clock.runFor(600); };
    const practise = (n) => page.evaluate(async (reviews) => (await import('/js/store.js')).logActivity('tr', { reviews, correct: reviews }), n);
    const time = (day, clock) => new Date(`2026-11-${day}T${clock}+03:00`);
    const sleepUntil = async (day, clock) => page.clock.fastForward(time(day, clock) - await page.evaluate(() => Date.now()));
    const done = (day) => page.evaluate(async (noon) => { const s = await import('/js/store.js'); return s.dayTotal(s.getDay('tr', new Date(noon))); }, +time(day, '12:00:00'));
    const ring = async (now, when) => {
      const text = (await page.locator('#view .goal-ring').innerText()).replace(/\s+/g, ' ');
      if (!text.startsWith(now)) throw new Error(`${when}, the daily goal says “${text}”, not “${now}”.`);
    };
    await page.clock.install({ time: time(18, '23:40:00') });
    await page.goto(BASE + '#/');
    await page.locator('#boot').waitFor({ state: 'detached' });
    await page.evaluate(async () => (await import('/js/store.js')).updateSettings({ dailyGoal: 10 }));
    await practise(10);
    await go('#/me');
    await go('#/');
    const met = (await page.locator('#view .goal-ring').innerText()).replace(/\s+/g, ' ');
    if (/^\d/.test(met)) throw new Error(`Ten of ten done, and the daily goal says “${met}”.`);

    // Asleep until the morning.
    const away = (is) => page.evaluate((now) => { window.away = now; document.dispatchEvent(new Event('visibilitychange')); }, is);
    const stands = () => page.evaluate(() => Math.round(window.scrollY));
    await page.evaluate(() => window.scrollTo(0, 150));
    const before = await stands();
    await away(true);
    await sleepUntil(19, '07:30:00');
    await ring(met, 'Behind the scenes');
    await away(false);
    await ring('0', 'The next morning');
    if (!before || await stands() !== before) throw new Error(`The new day moved Home from ${before} to ${await stands()}.`);

    // Just before midnight, a word looked up in Progress: that stays until the learner is done with it.
    await practise(10);
    await go('#/progress');
    await sleepUntil(19, '23:59:30');
    const today = page.locator('.chart-note').first();
    const search = page.locator('#view input[type=search]');
    await search.fill('su');
    await page.clock.runFor(60000);
    if (await search.inputValue() !== 'su') throw new Error('Midnight took away what was typed into the search.');
    await search.fill('');
    await search.blur();
    await page.clock.runFor(2000);
    if (!/Nothing yet today/.test(await today.innerText())) throw new Error(`After midnight Progress still says “${await today.innerText()}”.`);

    // Midnight on the open Home.
    await practise(10);
    await go('#/');
    await ring(met, 'Before midnight');
    await sleepUntil(20, '23:59:30');
    await page.clock.runFor(60000);
    await ring('0', 'After midnight on the open Home');

    // The same under the window that praises the learner for it: that is closed by the learner.
    const games = (gameOn) => page.evaluate(async (on) => (await import('/js/store.js')).updateSettings({ gameOn: on }), gameOn);
    await games(true);
    await practise(10);
    await page.clock.runFor(1000);
    const praise = page.locator('.celebrate:not(.leaving)');
    if (!await praise.count()) throw new Error('No window came up for the daily goal: this check needs another one.');
    await sleepUntil(21, '23:59:30');
    await page.clock.runFor(60000);
    if (!await praise.count()) throw new Error('Midnight closed the window about the daily goal.');
    while (await praise.count()) { await praise.locator('.btn.primary').click(); await page.clock.runFor(1000); }
    await page.clock.runFor(2000);
    await ring('0', 'After midnight under a window');
    await games(false);

    // Midnight in the middle of a round.
    await go('#/practice/flashcard/all');
    await sleepUntil(22, '23:59:30');
    const rate = async () => {
      await page.getByRole('button', { name: 'Show answer' }).click();
      await page.clock.runFor(600);
      await page.getByRole('button', { name: /^Good/ }).click();
      await page.clock.runFor(600);
    };
    await rate();
    await page.locator('.exercise').evaluate((el) => { el.dataset.before = 'midnight'; });
    await page.clock.runFor(60000);
    if (!await page.locator('.exercise[data-before]').count()) throw new Error('Midnight took a question away in the middle of a round.');
    await rate();
    const days = [await done(22), await done(23)];
    if (days.join() !== '1,1') throw new Error(`One answer before midnight and one after: ${days.join(' and ')} are counted.`);
    await go('#/');
    await ring('1', 'After a round over midnight');
  } finally { await ctx.close(); }
}

// A round outside a lesson that is left in the middle (ear training, the questions after a text or a grammar lesson, a
// practised text): the day and the points have the answers that were given. Up to 1.1.2 they had nothing of it. The window
// about the daily goal waits until the round is left, and a whole round is worth what it was worth before.
async function checkRoundsLeft(browser) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, serviceWorkers: 'block' });
  try {
    await ctx.addInitScript(stubs, ['tr', 'm']);
    await ctx.addInitScript(patientHand);
    await ctx.addInitScript(() => {
      // Hears the line that stands on the screen, said without a mistake.
      window.SpeechRecognition = class {
        start() {
          setTimeout(() => {
            const line = document.querySelector('.your-turn .read-tr, .read-repeat .read-big').textContent;
            this.onresult?.({ resultIndex: 0, results: [[{ transcript: line, confidence: 0.9 }]] });
            this.onend?.();
          }, 20);
        }
        stop() {}
        abort() {}
      };
    });
    const page = await ctx.newPage();
    page.setDefaultTimeout(15000);
    await page.goto(BASE + '#/');
    await page.locator('#boot').waitFor({ state: 'detached' });
    // Two lessons done (the mixed review needs them), the texts at hand, and every payment written down.
    const at = await page.evaluate(async () => {
      const [store, game, { loadTexts, canPractise }] = await Promise.all(['store', 'game', 'reader'].map((name) => import(`/js/${name}.js`)));
      const pack = (await import('/js/languages/tr/index.js')).default;
      const texts = await loadTexts('tr', 'en');
      for (const { id } of pack.grammar.slice(1, 3)) game.grammarDone({ lang: 'tr', id, correct: 4, total: 4 });
      window.paid = [];
      game.onReward((r) => { if (r.kind === 'xp' && ['ear', 'ear-perfect', 'text', 'grammar', 'text-practice'].includes(r.reason)) window.paid.push(r.reason + r.amount); });
      window.practised = () => store.getDay('tr').practiced;
      window.settings = (s) => store.updateSettings(s);
      window.goalNext = () => { delete store.getDays('tr')[store.dayKey()].goalMet; store.updateSettings({ gameOn: true, dailyGoal: store.dayTotal(store.getDay('tr')) + 1 }); };
      const text = texts.find((t) => t.questions?.length === 4 && t.kind !== 'dialogue');
      return {
        text: text.id,
        right: text.questions.map((q) => q.answer),
        lesson: pack.grammar[0].id,
        ruled: pack.grammar[0].quiz[0].answer,
        dialogue: texts.find((t) => t.kind === 'dialogue').id,
        saying: texts.filter(canPractise).sort((a, b) => a.lines.length - b.lines.length)[0].id,
      };
    });
    const go = async (path) => { await page.evaluate((to) => { location.hash = to; }, path); await page.waitForTimeout(250); };
    const now = () => page.evaluate(() => ({ day: window.practised(), paid: window.paid.splice(0).join(' ') }));
    const windows = page.locator('.celebrate:not(.leaving)');
    const option = (n) => page.locator('.exercise .option:not([disabled])').nth(n);
    const hear = async () => {
      await option(0).click();
      return await page.locator('.exercise .option').first().evaluate((b) => b.classList.contains('correct')) ? 'ear4' : '';
    };

    // The first answer reaches the daily goal. Its window comes when the round is left, not over the question.
    await page.evaluate(() => window.settings({ gameOn: true, dailyGoal: 1 }));
    await go('#/speak/ear');
    await page.getByRole('button', { name: /Quiz me/ }).click();
    let due = await hear();
    await page.waitForTimeout(400);
    if (await windows.count()) throw new Error('Ear training: the window about the daily goal came over the question.');
    let is = await now();
    if (is.day !== 1 || is.paid !== due) throw new Error(`Ear training, one answer given: ${is.day} in the day and “${is.paid}” paid, not 1 and “${due}”.`);
    await go('#/practice');
    await windows.waitFor().catch(() => { throw new Error('Ear training left: no window about the daily goal.'); });
    const close = async () => { while (await windows.count()) { await windows.locator('.btn.primary').click(); await page.waitForTimeout(400); } };
    await close();

    // The small quizzes have counted each answer from the start, and up to 1.1.2 the window lay over the answer.
    await page.evaluate(() => window.goalNext());
    await go('#/numbers/10');
    for (let n = 1; n <= 10; n++) {
      await page.locator('.answer-input').fill('5');
      await page.locator('.numbers-card button[type=submit]').click();
      await page.locator('.numbers-answer').waitFor();
      if (n === 1) await page.waitForTimeout(400);
      if (await windows.count()) throw new Error(`Numbers by ear, answer ${n}: the window about the daily goal came over it.`);
      await page.locator('.numbers-card button[type=submit]').click();
    }
    await page.locator('.summary').waitFor();
    await windows.waitFor().catch(() => { throw new Error('Numbers by ear to its end: no window about the daily goal.'); });
    await page.evaluate(() => window.settings({ gameOn: false }));
    await close();
    await now();

    // Every kind of round: one or more answers, left, and what stays.
    const say = async () => { await page.locator('.mic-btn').click(); await page.locator('.speak-result .score-ring').waitFor(); };
    const rounds = [
      ['ear training', '#/speak/ear', 1, async () => { await page.getByRole('button', { name: /Quiz me/ }).click(); return hear(); }],
      ['the questions after a text', `#/read/${at.text}`, 3, async () => {
        for (const n of [0, 1, 2]) await page.locator('.read-quiz .g-q').nth(n).locator('.option').nth(at.right[n]).click();
        return 'text5 text5 text5';
      }],
      ['a wrong answer after a lesson', `#/grammar/${at.lesson}`, 1, async () => { await page.locator('.g-quiz .option').nth(at.ruled ? 0 : 1).click(); return ''; }],
      ['the same question, right', `#/grammar/${at.lesson}`, 1, async () => { await page.locator('.g-quiz .option').nth(at.ruled).click(); return 'grammar5'; }],
      ['and once more', `#/grammar/${at.lesson}`, 1, async () => { await page.locator('.g-quiz .option').nth(at.ruled).click(); return ''; }],
      ['the mixed review', '#/grammar/review', 1, async () => { await page.locator('.g-quiz .option').first().click(); return ''; }],
      ['the gaps of a text', `#/read/${at.text}/gaps`, 1, async () => { await page.locator('.read-gaps .option').first().click(); return ''; }],
      ['a line repeated', `#/read/${at.saying}/practice/repeat`, 1, async () => { await say(); await say(); return ''; }], // twice, and counted once
      ['a line of a role-play', `#/read/${at.dialogue}/roleplay/0`, 1, async () => { await page.locator('.read-rp-bar .btn.primary').click(); await say(); return ''; }],
      ['one round of shadowing', `#/read/${at.saying}/practice/shadow`, 1, async () => {
        await page.locator('.read-shadow-controls .btn.primary').click();
        await page.locator('.read-shadow-controls .btn:not(.primary):not([hidden])').filter({ hasText: 'Next:' }).waitFor();
        return '';
      }],
    ];
    for (const [name, path, answers, give] of rounds) {
      await go(path);
      const { day } = await now();
      due = await give();
      await go('#/practice');
      is = await now();
      if (is.day !== day + answers || is.paid !== due) throw new Error(`Left in the middle, ${name}: ${is.day - day} in the day and “${is.paid}” paid, not ${answers} and “${due}”.`);
    }

    // The same text once more that day, to its end: only the fourth question is still to be paid, and the text itself.
    await go(`#/read/${at.text}`);
    const { day } = await now();
    for (const [n, right] of at.right.entries()) await page.locator('.read-quiz .g-q').nth(n).locator('.option').nth(right).click();
    is = await now();
    const says = (await page.locator('.read-quiz .g-result').innerText()).replace(/\s+/g, ' ');
    if (is.day !== day + 4 || is.paid !== 'text5 text40' || !/4 \/ 4 correct \+45 XP/.test(says)) throw new Error(`A text finished after it was left: ${is.day - day} in the day, “${is.paid}” paid, and its end says “${says}”.`);

    // A whole round of ear training: ten in the day, four points for each right answer, and its end adds them up.
    await go('#/speak/ear');
    await page.evaluate(() => window.settings({ gameOn: true }));
    const before = (await now()).day;
    await page.getByRole('button', { name: /Quiz me/ }).click();
    let right = 0;
    for (let n = 0; n < 10; n++) { if (await hear()) right++; await page.locator('.exercise .btn.primary:not([hidden])').click(); }
    is = await now();
    due = [...new Array(right).fill('ear4'), ...(right === 10 ? ['ear-perfect20'] : [])].join(' ');
    const end = (await page.locator('.summary').innerText()).replace(/\s+/g, ' ');
    const sum = right * 4 + (right === 10 ? 20 : 0);
    if (is.day !== before + 10 || is.paid !== due || !end.includes(`${right}/10`) || (sum && !end.includes(`+${sum} XP`))) throw new Error(`Ear training to its end, ${right} right: ${is.day - before} in the day, “${is.paid}” paid, and its end says “${end}”.`);
  } finally { await ctx.close(); }
}

// A grey hint that is longer than its field loses its end without a sign: up to 1.1.2 on narrow phones, in each of the five
// languages. No element tells, the browser draws the hint, so its text is measured in its own font. The narrowest iPhone
// that the app takes, the first SE, has 320 points.
// The room is the width of the hint's own box. Not clientWidth: that of a field holds its padding in Chromium 148 and not in
// Chrome 158, and on 2 January 2027 this check called a hint cut there that was whole.
const SCREENS_WITH_HINTS = ['phrases', 'search', 'mywords', 'progress', 'sync', 'practice/type/all', 'read/new'];
async function checkHints(browser, lang, from, size = 'm', screens = SCREENS_WITH_HINTS) {
  const ctx = await browser.newContext({ viewport: { width: 320, height: 568 }, hasTouch: true, isMobile: true, serviceWorkers: 'block', reducedMotion: 'reduce' });
  try {
    await ctx.addInitScript(stubs, [lang, size, from]);
    const page = await ctx.newPage();
    await page.goto(BASE + '#/');
    await page.locator('#boot').waitFor({ state: 'detached' });
    const seen = new Set(), cut = [];
    for (const to of screens) {
      await page.evaluate((hash) => { location.hash = hash; }, `#/${to}`);
      await page.waitForTimeout(300);
      const hints = await page.evaluate(() => {
        const pen = document.createElement('canvas').getContext('2d');
        return [...document.querySelectorAll('input[placeholder]')].filter((f) => f.offsetParent && f.placeholder).map((f) => {
          const hint = getComputedStyle(f, '::placeholder');
          pen.font = `${hint.fontStyle} ${hint.fontWeight} ${hint.fontSize} ${hint.fontFamily}`;
          return [f.placeholder, Math.round(pen.measureText(f.placeholder).width), Math.round(parseFloat(hint.width))];
        });
      });
      if (to === 'sync') {
        // The button beside the passphrase stands at the height of its field: until 1.1.2 a margin meant for other forms lifted it 4 px.
        const off = await page.evaluate(() => {
          const [f, b] = ['.pass-box', '.btn'].map((part) => document.querySelector(`.pass-row ${part}`).getBoundingClientRect());
          return b.top >= f.bottom ? 0 : Math.abs((f.top + f.bottom - b.top - b.bottom) / 2);
        });
        if (!(off <= 1)) throw new Error(`Sync, text size ${size}, ${lang} read in ${from}: the button stands ${off} px off the middle of the passphrase field.`);
      }
      for (const [hint, need, room] of hints) { seen.add(hint); if (!(need <= room + 1)) cut.push(`#/${to}: “${hint}” needs ${need}, has ${room}`); }
    }
    if (seen.size < (screens === SCREENS_WITH_HINTS ? 5 : 1)) throw new Error(`Hints, ${lang} read in ${from}: only ${seen.size} seen (${[...seen].join(', ')}), so this check looks past them.`);
    if (cut.length) throw new Error(`Hints cut off at 320 pixels, text size ${size}, ${lang} read in ${from}: ${cut.join(' | ')}`);
  } finally { await ctx.close(); }
}

// A phone is turned to show a phrase in big letters. Every entry of the course has to be whole there: above the edge of a
// box that scrolls nobody can get to it, and most Arabic phrases had their first line there in 1.0.0.
async function checkBigLetters(browser, lang, from) {
  const ctx = await browser.newContext({ viewport: { width: 740, height: 360 }, hasTouch: true, isMobile: true, serviceWorkers: 'block', reducedMotion: 'reduce' });
  try {
    await ctx.addInitScript(stubs, [lang, 'm', from]);
    const page = await ctx.newPage();
    await page.goto(BASE + '#/phrases');
    await page.locator('#boot').waitFor({ state: 'detached' });
    const cut = await page.evaluate(async ([code, reader]) => {
      const { loadCourse } = await import('/js/languages/index.js');
      const { showMode } = await import('/js/components.js');
      await document.fonts.ready;
      const { words } = await loadCourse(code, reader), wrong = [];
      showMode({ lang: await loadCourse(code, reader), say() {}, onCleanup() {} }, words);
      for (const w of words) {
        const body = document.querySelector('.show-body');
        const above = body.getBoundingClientRect().top - body.firstElementChild.getBoundingClientRect().top;
        if (above > 1 || body.scrollHeight > body.clientHeight + 1) wrong.push(w.tr);
        document.querySelector('.show-step:last-child').click();
      }
      return wrong;
    }, [lang, from]);
    if (cut.length) throw new Error(`${lang}: ${cut.length} entries in big letters do not fit a turned phone, for example “${cut[0]}”.`);
  } finally { await ctx.close(); }
}

// The website in two tabs: after one erases everything, the other loads again
// as new instead of writing the old lessons back.
async function checkTwoTabs(browser) {
  const ctx = await browser.newContext({ serviceWorkers: 'block' });
  try {
    await ctx.addInitScript(stubs, ['tr', 'm']);
    const open = async () => {
      const page = await ctx.newPage();
      await page.goto(BASE);
      await page.locator('#boot').waitFor({ state: 'detached' });
      return page;
    };
    const eraser = await open();
    await eraser.evaluate(async () => {
      const store = await import('/js/store.js');
      store.setFav('tr', 'merhaba', true);
      store.flush();
    });
    const old = await open();
    await old.evaluate(async () => {
      // An edit made as the old page goes away is the hardest case.
      const store = await import('/js/store.js');
      window.addEventListener('pagehide', () => { store.setCard('tr', 'merhaba', { last: Date.now() }); store.flush(); });
    });
    await ctx.addInitScript(() => { window.reopened = true; });
    const again = old.waitForFunction(() => window.reopened, null, { timeout: 10000 });
    // The word is among the screens this tab has been on: that list must not outlive the erase either.
    await eraser.evaluate(() => { location.hash = '#/word/merhaba'; });
    await eraser.waitForFunction(() => sessionStorage.getItem('lisan:navstack')?.includes('merhaba'));
    await eraser.evaluate(() => { location.hash = '#/'; });
    await eraser.locator('#view .hero-card, #view section').first().waitFor();
    await eraser.evaluate(async () => (await import('/js/store.js')).deleteAllData());
    await again;
    await eraser.waitForTimeout(500);
    await eraser.reload();
    if (await eraser.evaluate(() => Object.values(sessionStorage).some((v) => v.includes('merhaba')))) throw new Error('The erased word is still in the list of screens.');
    if (await eraser.evaluate(() => Object.values(localStorage).some((v) => v.includes('merhaba')))) throw new Error('An old tab brought erased lessons back.');
  } finally {
    await ctx.close();
  }
}

// Japanese adds a reading toggle. With XL text its wrapped player used to
// cover the glossary even after the browser scrolled a word into view.
async function checkReaderFocus(browser) {
  const ctx = await browser.newContext({ viewport: { width: 320, height: 780 }, hasTouch: true, serviceWorkers: 'block' });
  try {
    await ctx.addInitScript(stubs, ['ja', 'xl']);
    const page = await ctx.newPage();
    await page.goto(BASE + '#/read/ja-new-neighbour');
    const words = page.locator('.read-gloss-item');
    const sheet = page.locator('.sheet');
    await words.first().tap();
    await sheet.waitFor();
    await page.keyboard.press('Escape');
    await sheet.waitFor({ state: 'detached' });
    await page.keyboard.press('Tab'); // next Listen button
    await page.keyboard.press('Tab'); // next word
    const visible = await words.nth(1).evaluate(el => {
      const r = el.getBoundingClientRect();
      return el === document.activeElement && el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
    });
    if (!visible) throw new Error('The second Japanese glossary word lost focus or is behind a pinned control.');
    await page.keyboard.press('Enter');
    await sheet.waitFor();
  } finally { await ctx.close(); }
}

async function walk(browser, lang, pack, texts) {
  // The English target has a non-English teaching language. Use the same
  // accessible names a learner sees, including the glossary and text editor.
  const { useLabels } = await import('../js/labels.js');
  const { readingLabel } = await import('../js/readingLabels.js');
  const { shelfLabels } = await import('../js/shelfLabels.js');
  useLabels(pack.from);
  const setting = shelfLabels(pack.from);
  const problems = [];
  const ctx = await browser.newContext({ viewport: { width: WIDTH, height: 780 }, serviceWorkers: 'block' });
  await ctx.addInitScript(stubs, [lang, TEXT, pack.from]);
  await ctx.addInitScript(patientHand);
  const page = await ctx.newPage();
  const where = () => decodeURIComponent(page.url().split('#')[1] || '/');
  page.on('pageerror', (e) => problems.push(`${lang} ${where()}: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') problems.push(`${lang} ${where()}: ${m.text()}`); });
  page.on('dialog', (d) => { problems.push(`${lang} ${where()}: the phone's own question box, with English buttons: ${d.message()}`); d.accept(); });

  let pages = 0;
  const open = async (route, { wait = 160, selector = null } = {}) => {
    await page.goto(`${BASE}#/${route}`);
    // The side panel takes up to 400 ms to slide away. Opened again before that, the page holds two
    // for a moment, and a control looked up by its name is found twice (seen on a fast Mac).
    await page.waitForFunction(() => !document.querySelector('.panel-wrap.leaving'), null, { timeout: 2000 }).catch(() => {});
    if (selector) await page.waitForSelector(selector, { timeout: 8000 }).catch(() => problems.push(`${lang} /${route}: “${selector}” never appeared`));
    else await page.waitForTimeout(wait);
    pages++;
    const text = await page.$eval('#view', (v) => v.innerText.slice(0, 80)).catch(() => 'NO VIEW');
    if (/went wrong|NO VIEW|not found/i.test(text)) problems.push(`${lang} /${route}: ${text.replace(/\n+/g, ' ')}`);
    if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)) problems.push(`${lang} /${route}: scrolls sideways at ${WIDTH}px`);
  };
  const enc = encodeURIComponent;

  // The main screens.
  await open('language', { selector: '.lang-card.selected' });
  if (await page.locator('[data-language-from]').inputValue() !== pack.from ||
      await page.locator('.lang-card.selected').getAttribute('data-lang') !== lang) {
    problems.push(lang + ': unexpected source or course');
  }
  for (const r of ['', 'learn', 'learn/g/phrases', 'learn/g/talk', 'learn/g/grammar', 'learn/g/read', 'review', 'practice', 'phrases', 'phrases/kit', 'phrases/mine', 'me', 'help',
    'progress', 'journey', 'settings', 'sync', 'search', 'known', 'speak', 'speak/drill', 'speak/ear', 'speak/alphabet', 'speak/sounds', 'grammar', 'read']) await open(r, { wait: 220 });

  // Back opens a long list where it was left, with the topic the learner went to in view and in focus.
  await open('learn/g/words', { selector: '#view a[href^="#/topic/"]' });
  const away = await page.evaluate(() => {
    const links = [...document.querySelectorAll('#view a[href^="#/topic/"]')];
    const link = links[Math.floor(links.length * .8)];
    link.scrollIntoView({ block: 'center' });
    return { href: link.getAttribute('href'), y: Math.round(scrollY) };
  });
  const topicLink = page.locator(`#view a[href="${away.href}"]`).first();
  await topicLink.click();
  await page.waitForSelector('#view .back-link', { timeout: 8000 });
  await page.locator('#view .back-link').click();
  await topicLink.waitFor({ timeout: 8000 });
  const back = await topicLink.evaluate((link) => {
    const r = link.getBoundingClientRect();
    return { y: Math.round(scrollY), seen: r.top > 0 && r.bottom < innerHeight, focus: document.activeElement === link };
  });
  if (!away.y || !back.seen || Math.abs(back.y - away.y) > 2) problems.push(`${lang}: Back opened Learn at ${back.y}px, it was left at ${away.y}px`);
  if (!back.focus) problems.push(`${lang}: Back did not return to the topic's link`);

  // A choice that draws its page again leaves the page where it stands.
  await open('journey', { selector: '#view .daily-card select' });
  const goalList = page.locator('#view .daily-card select');
  const goalStood = await goalList.evaluate((list) => { list.scrollIntoView({ block: 'center' }); scrollBy(0, 40); return { y: Math.round(scrollY), goal: list.value }; });
  const other = goalStood.goal === '60' ? '20' : '60';
  await goalList.selectOption(other);
  const goalStands = await goalList.evaluate((list) => ({ y: Math.round(scrollY), goal: list.value }));
  if (!goalStood.y || goalStands.goal !== other || Math.abs(goalStands.y - goalStood.y) > 2) problems.push(`${lang}: Journey stood at ${goalStood.y}px, after the daily goal was chosen (${goalStands.goal}) at ${goalStands.y}px`);
  await goalList.selectOption(goalStood.goal);

  // The letter quiz, where the script is new (a language without one shows its own message).
  await open('speak/alphabet/quiz', { selector: '.letter-quiz' });
  await open('speak/alphabet/sun', { selector: '.letter-quiz' });
  await open('speak/alphabet/harmony', { selector: '.letter-quiz' });
  await open('speak/alphabet/iotated', { selector: '.letter-quiz' });
  await open('speak/alphabet/particles', { selector: '.letter-quiz' });
  // Speak → Sounds: "Practise this sound" opens the speaking drill with its words.
  await open('speak/sounds', { selector: '.tip-drill' });
  await page.click('.tip-drill');
  await page.waitForSelector('.drill-card', { timeout: 8000 }).catch(() => problems.push(`${lang}: the sound drill did not open`));

  await open('settings/audio', { selector: '#voice-test' });
  await page.locator('#voice-test').click();
  if ((await page.evaluate(() => window.lastSpeech?.[0]))?.split('-')[0] !== lang) problems.push(lang + ' wrong sample voice');
  await page.locator('#rate').evaluate((slider) => {
    slider.value = '0.75';
    slider.dispatchEvent(new Event('change', { bubbles: true }));
  });
  if (await page.evaluate(() => window.lastSpeech?.[2]) !== 0.75) problems.push(lang + ' wrong sample speed');
  if (lang === 'ar') {
    await page.locator('#voice-eg-compare summary').click();
    await page.locator('#voice-eg-compare').getByRole('button', { name: 'Use Second Egyptian (ar-EG)', exact: true }).click();
    if (await page.locator('#voice-eg').inputValue() !== 'eg2') problems.push('ar Egyptian voice was not saved');
    const egypt = await page.evaluate(() => window.lastSpeech);
    if (egypt[0] !== 'eg2' || egypt[1] !== pack.speech(pack.byId('عاملايه')).text) problems.push('ar Egyptian preview');
    await page.locator('#voice-test').click();
    if (await page.evaluate(() => window.lastSpeech[0]) !== 'ar-SA') problems.push('ar Standard voice changed');
  }
  // Settings → Display: dark theme, another colour and background apply at once, and go back.
  await open('settings/display', { selector: '#set-theme' });
  const look = () => page.evaluate(() => {
    const cs = getComputedStyle(document.documentElement);
    return [document.getElementById('dark-css').media, cs.getPropertyValue('--bg').trim(), cs.getPropertyValue('--action').trim(), getComputedStyle(document.body).backgroundColor].join(' ');
  });
  const before = await look();
  await page.selectOption('#set-theme', 'dark');
  await page.locator('.swatch').and(page.getByRole('button', { name: setting('Teal'), exact: true })).click();
  await page.locator('.swatch').and(page.getByRole('button', { name: setting('Black'), exact: true })).click();
  const after = await look();
  if (after !== 'all #000000 #54d0bd rgb(0, 0, 0)') problems.push(`${lang} settings: dark / teal / black gave “${after}”`);
  await page.locator('.swatch').and(page.getByRole('button', { name: setting('Your own colour'), exact: true })).click();
  if (!(await page.isVisible('#set-accentHue'))) problems.push(`${lang} settings: no slider for your own colour`);
  await open('', { wait: 200 }); // Home in that look
  await open('settings/display', { selector: '#set-theme' });
  await page.selectOption('#set-theme', 'system');
  await page.locator('.swatch').and(page.getByRole('button', { name: setting('Violet'), exact: true })).click(); // the standard colour
  await page.locator('.swatch').and(page.getByRole('button', { name: setting('Warm'), exact: true })).click();
  if ((await look()) !== before) problems.push(`${lang} settings: the standard look did not come back (“${await look()}” for “${before}”)`);

  // My words: add one, see it as a topic and a word page, learn it, delete it.
  await open('mywords', { selector: '#mw-tr' });
  const mine = { tr: ['zzqa kelime', ''], uk: ['ззюа слово', ''], ja: ['図書館員', 'としょかんいん'], ar: ['ززقا كلمة', 'zazqa kalima'], en: ['zzqa word', ''] }[lang];
  await page.fill('#mw-tr', mine[0]);
  await page.fill('#mw-en', lang === 'en' ? 'deneme kelimesi' : 'smoke-test word');
  if (mine[1]) await page.fill('#mw-read', mine[1]);
  await page.click('form button[type=submit]');
  if ((await page.locator('.own-words li').count()) !== 1) problems.push(`${lang} my words: the word was not added (${await page.locator('.form-message').innerText()})`);
  await open('topic/my-words', { selector: '.topic-head' });
  await page.click('.phrase-row a.pr-main');
  await page.waitForSelector('.word-detail', { timeout: 8000 }).catch(() => problems.push(`${lang} my words: its word page did not open`));
  await open('learn/my-words', { selector: '.exercise' });
  await open('learn/g/words', { selector: '.own-link' });
  await open('mywords', { selector: '.own-words li' });
  // The button that deletes the word: found by its place, since its label is in the reader's language. (The first
  // icon button of the row plays the word.)
  await page.click('.own-words .pr-tools button.icon-btn');
  await page.click('#ask-yes');
  if (await page.locator('.own-words li').count()) problems.push(`${lang} my words: the word was not deleted`);

  // Read & Listen: a glossary word that is not in the course can be added to My words.
  const withGloss = texts.find((t) => t.glossary?.length >= 3);
  if (withGloss) {
    await open(`read/${enc(withGloss.id)}`, { selector: '.read-gloss-item' });
    let kept = false;
    for (let i = 0; i < withGloss.glossary.length && !kept; i++) {
      await page.locator('.read-gloss-item').nth(i).click();
      await page.waitForSelector('.sheet', { timeout: 8000 });
      const add = page.locator('.sheet').getByRole('button', { name: readingLabel('＋ Add to My words'), exact: true });
      if (await add.count()) {
        await add.click();
        kept = await page.locator('.sheet .sheet-word-info').filter({ hasText: readingLabel('In My words:') }).count() > 0;
      }
      await page.keyboard.press('Escape');
      await page.waitForSelector('.sheet', { state: 'detached', timeout: 8000 }).catch(() => {});
    }
    if (!kept) problems.push(`${lang} ${withGloss.id}: no glossary word could be added to My words`);
    await open('topic/my-words', { selector: '.phrase-row' });
    await open('phrases/mine', { selector: '.phrase-row' }); // the phrasebook lists own entries too
    // The text's lines as sentences to build, and by ear.
    await open(`practice/build/${enc(`text:${withGloss.id}`)}`, { wait: 500 });
    await open(`practice/dictation/${enc(`text:${withGloss.id}`)}`, { wait: 500 });
  }

  // Every topic: its page, the first and last entry, and the phrasebook page of phrase topics.
  for (const c of pack.categories) {
    const words = pack.wordsIn(c.id);
    await open(`topic/${enc(c.id)}`);
    if (!(await page.evaluate((en) => document.body.innerText.includes(en), words[0].en))) problems.push(`${lang} topic ${c.id}: its first entry is not shown`);
    for (const w of [words[0], words[words.length - 1]]) await open(`word/${enc(w.id)}`, { wait: 110 });
    if ((c.group || 'words') !== 'words') await open(`phrases/${enc(c.id)}`);
  }

  // Grammar lessons.
  for (const l of pack.grammar || []) await open(`grammar/${enc(l.id)}`, { wait: 140 });

  // Read & Listen: every text opens; a long speech in every practice mode; a dialogue's role-play.
  for (const t of texts) await open(`read/${enc(t.id)}`, { wait: 140 });
  const speech = texts.filter((t) => t.kind === 'speech').sort((a, b) => b.lines.length - a.lines.length)[0];
  if (speech) for (const m of ['repeat', 'shadow', 'record']) await open(`read/${enc(speech.id)}/practice/${m}`, { wait: 300 });
  for (const t of texts.filter((x) => x.kind === 'twister' || x.kind === 'saying')) await open(`read/${enc(t.id)}/practice/repeat`, { wait: 300 });
  // Fill the gaps: the first text, answered to the end.
  await open(`read/${enc(texts[0].id)}/gaps`, { selector: '.read-gaps .option' });
  for (let k = 0; k < 12 && await page.$('.read-gaps .option'); k++) {
    await page.locator('.read-gaps .option').first().click();
    await page.locator('.read-gaps > .btn.primary').click();
  }
  if (!(await page.$('.read-summary-box'))) problems.push(`${lang}: the gap exercise did not finish`);
  const dialogue = texts.find((t) => t.kind === 'dialogue');
  if (dialogue) await open(`read/${enc(dialogue.id)}/roleplay/0`, { wait: 300 });

  // My texts: add, open, edit, delete.
  await open('read/new', { selector: '#own-body' });
  await page.fill('#own-body', SAMPLE[lang]);
  await page.locator('.btn.primary').filter({ hasText: readingLabel('Save') }).click();
  await page.waitForSelector('.read-tr', { timeout: 8000 }).catch(() => problems.push(`${lang}: saving my own text did not open it`));
  const own = where();
  if (await page.$$eval('.read-tr', (e) => e.length) !== 3) problems.push(`${lang}: my text should have 3 lines`);
  await open(`${own.slice(1)}/practice/repeat`, { wait: 300 });
  await open(`${own.slice(1)}/edit`, { selector: '#own-body' });
  await page.click('.btn.danger');
  await page.click('#ask-yes');
  await page.waitForTimeout(300);
  if (await page.$$eval('.read-own .read-card', (e) => e.length)) problems.push(`${lang}: my text was not deleted`);

  // Practice modes start; a lesson starts; the trip-essentials course starts.
  for (const m of ['mixed', 'listen', 'meaning', 'type', 'flashcard', 'build', 'dictation', 'script']) await open(`practice/${m}/all`, { wait: 350 });
  // In context: the example sentence with a gap; the answer shows the whole sentence.
  await open('practice/cloze/all', { selector: '.cloze-sentence .gap-blank' });
  await page.click('.option');
  await page.waitForSelector('.answer-sheet .example', { timeout: 8000 }).catch(() => problems.push(`${lang}: the in-context answer did not show its sentence`));
  if (lang === 'tr') {
    await open('practice/letters/all', { selector: '.option' });
    await page.click('.option');
    await page.waitForSelector('.continue', { timeout: 8000 }).catch(() => problems.push('tr: the tricky-letters answer did not show'));
  }
  if (lang === 'ja') {
    await open('practice/beats/all', { selector: '.options.syllables .option' });
    await page.click('.options.syllables .option');
    await page.waitForSelector('.beats-line', { timeout: 8000 }).catch(() => problems.push('ja: the beats answer did not show'));
  }
  if (lang === 'uk' || lang === 'ar') {
    await open('practice/stress/all', { selector: '.options.syllables .option' });
    await page.click('.options.syllables .option');
    await page.waitForSelector('.continue', { timeout: 8000 }).catch(() => problems.push(`${lang}: the word-stress answer did not show`));
  }
  await open('practice/handsfree/all', { selector: '.hf-card' });
  await page.click('.hf-play');
  await page.waitForTimeout(400);
  await page.click('.hf-play');
  await open(`learn/${enc(pack.categories[0].id)}`, { selector: '.intro' });
  await open('learn/kit', { selector: '.intro' });
  await open('numbers', { selector: '.choice' });
  await open('placement', { selector: 'a[href="#/placement/go"]' });
  await open('placement/go', { selector: '.exercise' });
  await open('numbers/100', { selector: '#number-answer' });
  await open('numbers/years', { selector: '#number-answer' });
  await open('numbers/phone', { selector: '#number-answer' });

  // Recall must never move a card's next scheduled review.
  await open('', { selector: '.wotd' });
  const schedule = await page.evaluate(async lang => {
    const store = await import('/js/store.js');
    const pack = (await import('/js/languages/' + lang + '/index.js')).default;
    for (const word of pack.words.slice(0, 2)) {
      store.setCard(lang, word.id, { last: Date.now(), due: Date.now() + 86400000, interval: 1, streak: 1 });
    }
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    return JSON.stringify(store.getCards(lang));
  }, lang);
  const recall = page.locator('.recall-card');
  await recall.getByText(pack.from === 'tr' ? 'Anlamı göster' : 'Reveal meaning').click({ timeout: 5000 });
  if (!await recall.locator('.recall-answer').isVisible()) problems.push(lang + ': no meaning');
  await recall.getByText(pack.from === 'tr' ? 'Sonraki kelime' : 'Next word').click({ timeout: 5000 });
  if (await recall.locator('.recall-answer').count()) problems.push(lang + ': next meaning exposed');
  const current = await page.evaluate(async lang => JSON.stringify((await import('/js/store.js')).getCards(lang)), lang);
  if (schedule !== current) problems.push(lang + ': recall changed the review schedule');

  await ctx.close();
  return { pages, problems };
}

async function runBrowser(check) {
  const engine = process.env.MOBILE_BROWSER || 'chromium';
  if (!['chromium', 'webkit'].includes(engine)) throw new Error('Choose chromium or webkit for MOBILE_BROWSER.');
  let playwright;
  try { playwright = require('playwright'); }
  catch {
    console.error(`Install Playwright with npm i -D playwright && npx playwright install ${engine}`);
    process.exit(2);
  }
  const server = await serve();
  const executablePath = engine === 'webkit' ? process.env.SMOKE_WEBKIT : process.env.SMOKE_CHROMIUM;
  const browser = await playwright[engine].launch({ executablePath }).catch(error => {
    server.kill();
    throw error;
  });
  try { await check(browser); }
  finally {
    await browser.close();
    server.kill();
  }
}

module.exports = { BASE, runBrowser, stubs, patientHand, checkBigLetters, checkHints, checkDoubleTap, checkNewDay, checkRoundsLeft, checkSecondTouch };

if (require.main === module) runBrowser(async browser => {
  const { loadCourse, meta } = await import(path.join(ROOT, 'js', 'languages', 'index.js'));
  const { loadTexts } = await import(path.join(ROOT, 'js', 'reader.js'));
  const codes = process.argv.length > 2 ? process.argv.slice(2) : Object.keys(meta);
  const all = [];
  for (const code of codes) {
    if (!Object.hasOwn(meta, code)) throw new Error('Unknown course: ' + code);
    const started = Date.now();
    if (code === 'ja') await checkReaderFocus(browser);
    if (code === 'tr') { await checkSecondTouch(browser); await checkDoubleTap(browser); await checkNewDay(browser); await checkRoundsLeft(browser); await checkTwoTabs(browser); await checkCourseRestore(browser); }
    const from = code === 'en' ? 'tr' : 'en';
    await checkBigLetters(browser, code, from);
    for (const reader of [from, { tr: 'uk', uk: 'ja', ja: 'uk', ar: 'tr', en: 'ar' }[code]]) {
      await checkHints(browser, code, reader);
      await checkHints(browser, code, reader, 'xl', ['sync']); // the button beside the field goes under it there
    } // all five readers, and the two courses with letters of their own twice
    const pack = await loadCourse(code, from);
    if (pack.from !== from || pack.code !== code) throw new Error(`Wrong course for ${from} to ${code}`);
    const { pages, problems } = await walk(browser, code, pack, await loadTexts(code, from));
    console.log(`${code}: ${pages} screens in ${Math.round((Date.now() - started) / 1000)} s - ${problems.length ? `${problems.length} problem(s)` : 'ok'}`);
    all.push(...problems);
  }
  if (all.length) {
    console.error(`\n${all.length} problem(s):\n${[...new Set(all)].slice(0, 60).join('\n')}`);
    process.exit(1);
  }
  console.log('Smoke test passed.');
}).catch((e) => { console.error(e); process.exit(1); });
