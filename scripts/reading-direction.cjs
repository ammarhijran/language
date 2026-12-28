// node scripts/reading-direction.cjs [course:reader ...]     (or: npm run direction)
// Arabic runs from right to left, the other four languages from left to right, and a course sentence keeps
// its own direction whatever the language of the screen around it. This walk opens the app as a learner who
// reads Arabic (every other course) and as a reader of each other language in the Arabic course, and lists
// every line that the browser lays out the wrong way: there the words of a sentence change places
// ("?kaç kişisiniz ,Hoş geldiniz") and its full stop moves to the front. It also looks at what lies on what:
// the menu beside the screen in a wide window, and the close button of a sheet.
// And it lists what is still English by mistake: Latin words that claim to be in a reader's own language, for
// the readers whose language has other letters. What is English on purpose says so (IN_ENGLISH).
//   READING_ALL=1     every line, not one for each place that draws them
//   READING_MIXED=1   also the lines that hold both scripts, to look at by eye (they are not counted)
//   READING_AGAIN=10  only the screens that pick a letter, a word or a sentence at random, ten times each: the usual
//                     walk opens them once, and one letter of 29 without its language passed it for a day
const { BASE, runBrowser, stubs } = require('./smoke.cjs');

const PHONE = { width: 390, height: 844 };
const WIDE = { width: 1180, height: 820 };
const PAIRS = ['tr:ar', 'uk:ar', 'ja:ar', 'en:ar', 'ar:en', 'ar:tr', 'ar:uk', 'ar:ja'];

/** Runs in the page. `wrong`: lines set the wrong way; `mixed`: lines with both scripts and loose punctuation. */
function lookAtLines(reader) {
  const LTR = /[A-Za-z\u00c0-\u02af\u0400-\u04ff\u3040-\u30ff\u4e00-\u9fff]/; // up to \u02af: the letters of a pronunciation
  const RTL = /[\u0590-\u08ff\ufb50-\ufeff]/;
  // Signs without a direction of their own: at the edge of a line they follow the box. The slash and the stress
  // mark of a pronunciation are such signs: "/ˈna.sɯl/" stood as "/na.sɯlˈ/", the stress on the wrong syllable.
  const MARK = '.…!?,:;()«»“”"\'\\-\u060c\u061b\u061f\u2013\u2014\u3002\u300c-\u300f\uff01\uff1f/\\[\\]~=+*\u02c2-\u02cf\u2190-\u21ff';
  const EDGE = new RegExp(`^\\s*[${MARK}]|[${MARK}]\\s*$`);
  // A mark that ends a run of the other script, before the line goes on: it may belong to either.
  const LOOSE = { rtl: /[A-Za-z\u00c0-\u024f\u0400-\u04ff\u3040-\u30ff\u4e00-\u9fff][.?!)»”"](\s|$)/, ltr: /[\u0590-\u08ff][.!)»”"](\s|$)/ };
  const wrong = new Set();
  const mixed = new Set();
  const shown = (el) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
  const outside = (el) => /^inline/.test(getComputedStyle(el).display) || getComputedStyle(el).display === 'contents';
  const check = (nodes, el, dir) => {
    let text = '';
    const boxes = []; // buttons and the like inside the line: each is laid out by itself, but they change places
    for (const node of nodes) {
      if (node.nodeType === Node.TEXT_NODE) { text += node.textContent; continue; }
      const style = getComputedStyle(node);
      if (!shown(node) || !node.textContent.trim()) continue;
      if (style.display !== 'inline') { boxes.push(node.textContent); text += ' '; continue; }
      // Text with a direction of its own is laid out by itself.
      if (style.direction !== dir || style.unicodeBidi !== 'normal') { text += ' '; continue; }
      text += node.textContent;
    }
    const all = `${text} ${boxes.join(' ')}`.replace(/\s+/g, ' ').trim();
    const [other, own] = dir === 'rtl' ? [LTR, RTL] : [RTL, LTR];
    // "+15" on its own: the sign goes to the other side of the number.
    if (dir === 'rtl' && /^\s*[+\-\u2212]\s?\d/.test(text) && !RTL.test(text)) wrong.add(`${el.tagName.toLowerCase()}.${String(el.className).trim().replace(/\s+/g, '.')}: ${all.slice(0, 80)}`);
    if (!other.test(all)) return;
    const line = `${el.tagName.toLowerCase()}.${String(el.className).trim().replace(/\s+/g, '.')}: ${all.slice(0, 80)}`;
    if (own.test(all)) { if (other.test(text) && LOOSE[dir].test(text)) mixed.add(line); return; }
    if ((other.test(text) && EDGE.test(text)) || boxes.length > 1 || (boxes.length && text.trim())) wrong.add(line);
  };
  for (const el of document.body.querySelectorAll('*')) {
    const style = getComputedStyle(el);
    if (style.display === 'none' || style.display === 'inline' || style.display === 'contents' || !shown(el)) continue;
    const boxed = /flex|grid/.test(style.display); // every child is a box of its own
    let run = [];
    for (const node of el.childNodes) {
      const inline = node.nodeType === Node.TEXT_NODE ? Boolean(node.textContent.trim()) : node.nodeType === Node.ELEMENT_NODE && !boxed && outside(node);
      if (inline) run.push(node);
      else if (node.nodeType === Node.ELEMENT_NODE) { if (run.length) check(run, el, style.direction); run = []; }
    }
    if (run.length) check(run, el, style.direction);
  }
  // The close button of a sheet or a panel, and the text beside it.
  for (const close of document.querySelectorAll('.sheet-close')) {
    const c = close.getBoundingClientRect();
    const words = document.createTreeWalker(close.parentElement, NodeFilter.SHOW_TEXT);
    while (words.nextNode()) {
      const node = words.currentNode;
      if (!node.textContent.trim() || close.contains(node)) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      for (const r of range.getClientRects()) {
        if (r.right > c.left + 8 && r.left < c.right - 8 && r.bottom > c.top + 8 && r.top < c.bottom - 8) { wrong.add(`under the close button: ${node.textContent.trim().slice(0, 60)}`); break; }
      }
    }
  }
  // Latin words where the nearest language is the reader's own: a text that nobody translated.
  const OWN = { ar: RTL, uk: /[\u0400-\u04ff]/, ja: /[\u3040-\u30ff\u4e00-\u9fff]/ }[reader];
  if (OWN) {
    const NAMES = /^(Verbuzo|IPA|CSV|LISAN|Test|AirDrop|Nearby|Share|iCloud|Google|Drive|Android|iOS|iPhone|iPad|WhatsApp|Premium|Enhanced|Apple|JSON)$/;
    const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (texts.nextNode()) {
      const node = texts.currentNode;
      const el = node.parentElement;
      const text = node.textContent.trim();
      if (!/[A-Za-z]{3,}/.test(text) || OWN.test(text) || el.closest('[lang]')?.lang !== reader || !shown(el)) continue;
      // A pronunciation, a transliteration, a name (translate: 'no'), the page a back link names and what the
      // learner typed are no words to translate.
      if (el.closest('.ipa, .respell, [class*="reading"], .rd-part, .syl, .kbd, .read-speaker, .spk-btn, .back-link, [translate="no"], option, input, textarea, script, style')) continue;
      if (text.match(/[A-Za-z]{3,}/g).every((w) => NAMES.test(w))) continue;
      wrong.add(`still English in ${el.tagName.toLowerCase()}.${String(el.className).trim().replace(/\s+/g, '.')}: ${text.slice(0, 80)}`);
    }
  }
  return { wrong: [...wrong], mixed: [...mixed] };
}

/** Runs in the page: rows whose order is the order of a word or a sentence, and the direction they need. */
function wrongRows(dir) {
  const out = [];
  const need = { '.build-line': dir, '.letter-grid': dir, '.options.syllables': 'ltr', '.read-stepper': 'ltr' };
  for (const [selector, want] of Object.entries(need)) {
    for (const row of document.querySelectorAll(selector)) if (getComputedStyle(row).direction !== want) out.push(`${selector} runs ${getComputedStyle(row).direction}`);
  }
  // An arrow points along the lines of the place it stands in. The groups of Settings turn theirs up and down.
  for (const svg of document.querySelectorAll('.icon.flips > svg')) {
    if (!svg.getClientRects().length || svg.closest('.set-group > summary')) continue;
    const turned = new DOMMatrix(getComputedStyle(svg).transform).a < 0;
    if (turned !== (getComputedStyle(svg.parentElement).direction === 'rtl')) out.push(`an arrow points against the lines: ${svg.closest('button, a')?.className || 'no button'}`);
  }
  return out;
}

async function walk(browser, course, reader) {
  const { loadCourse } = await import('../js/languages/index.js');
  const { loadTexts } = await import('../js/reader.js');
  const { letterSets } = await import('../js/letterquiz.js');
  const pack = await loadCourse(course, reader);
  const texts = await loadTexts(course, reader);
  const enc = encodeURIComponent;
  const sentence = pack.words.filter((w) => /[.?!؟。？！]$/.test(w.tr) && w.ex);
  const phrase = sentence.find((w) => w.pair) || sentence[0] || pack.words[0];
  const noted = pack.words.find((w) => w.note && w.pair) || phrase;
  const topic = pack.categories.find((c) => c.group === 'phrases') || pack.categories[0];
  const dialogue = texts.find((t) => t.kind === 'dialogue') || texts[0];
  const speech = texts.find((t) => t.kind === 'speech');
  const rules = { tr: ['harmony'], uk: ['iotated'], ja: ['particles'], ar: ['sun'] }[course] || [];
  const rounds = ['mixed', 'listen', 'meaning', 'type', 'flashcard', 'build', 'dictation', 'script', 'cloze', 'stress', 'beats'].map((m) => `practice/${m}/all`);
  const picks = [...letterSets(pack).map((s) => `speak/alphabet/quiz/${s.id}`), ...rules.map((r) => `speak/alphabet/${r}`), 'speak/drill', 'numbers/years', 'placement/go', ...rounds];
  const again = Number(process.env.READING_AGAIN) || 0;
  const routes = again ? Array.from({ length: again }, () => picks).flat() : ['', 'learn', 'learn/g/phrases', 'learn/g/talk', 'learn/g/grammar', 'learn/g/read', 'practice', 'phrases', `phrases/${enc(topic.id)}`, `topic/${enc(topic.id)}`, `word/${enc(phrase.id)}`, `word/${enc(noted.id)}`,
    'search', `search/${enc(phrase.tr.slice(0, 3))}`, 'known', 'mywords', 'progress', 'journey', 'sync', 'help', 'language',
    'settings', 'settings/audio', 'settings/display', 'speak', 'speak/alphabet', 'speak/sounds', 'speak/drill', 'speak/ear', 'speak/alphabet/quiz', ...rules.map((r) => `speak/alphabet/${r}`), 'numbers', 'numbers/100', 'numbers/years', 'numbers/phone',
    'grammar', `grammar/${enc(pack.grammar[0].id)}`, `grammar/${enc(pack.grammar.at(-1).id)}`, 'read',
    ...(dialogue ? [`read/${enc(dialogue.id)}`, `read/${enc(dialogue.id)}/gaps`, `read/${enc(dialogue.id)}/roleplay/0`, `practice/build/${enc(`text:${dialogue.id}`)}`] : []),
    ...(speech ? ['repeat', 'shadow', 'record'].map((m) => `read/${enc(speech.id)}/practice/${m}`) : []),
    `learn/${enc(topic.id)}`, 'learn/kit', 'placement', 'practice/handsfree/all', ...rounds];
  const ctx = await browser.newContext({ viewport: PHONE, hasTouch: true, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  await page.addInitScript(stubs, [course, 'm', reader]);
  const found = new Map();
  const mixed = new Map();
  let screens = 0;
  const look = async (where) => {
    screens++;
    const lines = await page.evaluate(lookAtLines, reader);
    for (const line of [...lines.wrong, ...await page.evaluate(wrongRows, pack.dir)]) if (!found.has(line)) found.set(line, where);
    for (const line of lines.mixed) if (!mixed.has(line)) mixed.set(line, where);
  };
  for (const route of routes) {
    await page.goto(`${BASE}#/${route}`);
    await page.reload();
    await page.waitForTimeout(260);
    await look(route || 'home');
    // A sheet, an answer or the back of a card shows more of the course.
    for (const selector of ['.gloss', '.read-gloss-item', '.medal', '.letter', '.flashcard', '.option', '.intro-actions .btn', '#show-answer', '.show-btn']) {
      const el = page.locator(selector).first();
      if (await el.count() && await el.isVisible().catch(() => false) && await el.isEnabled().catch(() => false)) {
        await el.click({ timeout: 1500 }).catch(() => {});
        await page.waitForTimeout(180);
        await look(`${route} after ${selector}`);
        break;
      }
    }
    // A sentence put together, right or wrong: the answer shows it with its meaning.
    if (/^practice\/(build|dictation)\//.test(route)) {
      for (let n = 0; n < 12 && await page.locator('.build-bank .tile:not(:disabled)').count(); n++) await page.locator('.build-bank .tile:not(:disabled)').first().click({ timeout: 1500 }).catch(() => {});
      await page.locator('.session .btn.primary, .exercise-bar .btn.primary, .btn.primary').last().click({ timeout: 1500 }).catch(() => {});
      await page.waitForTimeout(180);
      if (await page.locator('.reveal').count()) await look(`${route} after an answer`);
    }
  }
  // A wide window has the menu beside the screen, on the side where the reader's lines begin.
  await page.setViewportSize(WIDE);
  for (const route of ['', 'learn']) {
    await page.goto(`${BASE}#/${route}`);
    await page.reload();
    await page.waitForTimeout(260);
    screens++;
    const over = await page.evaluate(() => {
      const menu = document.querySelector('.tabbar').getBoundingClientRect();
      const view = document.querySelector('#view > *').getBoundingClientRect();
      return Math.round(Math.min(menu.right, view.right) - Math.max(menu.left, view.left));
    });
    if (over > 0) found.set(`the menu covers ${over} px of the screen in a wide window`, route || 'home');
  }
  await ctx.close();
  return { screens, found, mixed };
}

if (require.main === module) {
  runBrowser(async (browser) => {
    const pairs = process.argv.slice(2);
    let bad = 0;
    for (const pair of pairs.length ? pairs : PAIRS) {
      const [course, reader] = pair.split(':');
      const { screens, found, mixed } = await walk(browser, course, reader);
      console.log(`${course} read in ${reader}: ${screens} screens, ${found.size} faults`);
      const places = new Map();
      for (const [line, where] of found) {
        const box = process.env.READING_ALL || !line.includes(': ') ? line : line.slice(0, line.indexOf(': '));
        if (!places.has(box)) places.set(box, { n: 0, line, where });
        places.get(box).n++;
      }
      for (const { n, line, where } of places.values()) console.log(`  ${n} x  #/${where}: ${line}`);
      if (process.env.READING_MIXED) for (const [line, where] of mixed) console.log(`  look: #/${where}: ${line}`);
      bad += found.size;
    }
    if (bad) process.exitCode = 1;
    else console.log('Every line runs the way its language is written, and none is English by mistake.');
  }).catch((error) => { console.error(error); process.exitCode = 1; });
}
