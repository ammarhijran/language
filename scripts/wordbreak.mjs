// Word-break check: no word is cut in two by the layout (the shared design
// system's rule: let things grow taller, never cut a word). Opens the main
// screens in every language at phone and tablet widths and text sizes, walks
// every visible text node word by word, and lists each word whose letters land
// on two lines, and each screen that scrolls sideways. Japanese is skipped (it
// breaks between any two characters), and so are breaks at a hyphen
// (bi-l-ʿarabiyya), which are allowed.
//
//   npm run words              # all five languages
//   npm run words -- tr        # only these
//   npm run words -- ja:uk     # Japanese as a Ukrainian speaker reads it (course:learner's language)
//
// By default every course is read in English (English in Turkish), and then each of the four
// other learner languages once, on a course of another script. The words of a screen come from the
// learner's language, so a check that only knew English passed while "Тренування" was cut in two.
//
// Starts its own server (WORDS_PORT, default 8178). Exits 1 if a word is cut.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { meta } from '../js/languages/index.js';

const { chromium } = createRequire(import.meta.url)('playwright');
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.WORDS_PORT) || 8178;
const BASE = `http://localhost:${PORT}/`;
const LANGS = process.argv.slice(2);
const LIST = (LANGS.length ? LANGS : [...Object.keys(meta), 'en:uk', 'uk:ja', 'tr:ar', 'ar:tr']).map((arg) => {
  const [lang, from = lang === 'en' ? 'tr' : 'en'] = arg.split(':');
  if (!Object.hasOwn(meta, lang) || !Object.hasOwn(meta, from) || lang === from) throw new Error('Unknown course or learner language: ' + arg);
  return { lang, from, name: `${lang} (read in ${from})` };
});
// [width, text size]: small phones with larger text, a phone, the 7-inch and 10-inch tablets, a desktop.
const WIDTHS = [[320, 'm'], [320, 'xl'], [345, 'm'], [360, 'l'], [360, 'xl'], [375, 'm'], [375, 'l'], [375, 'xl'], [390, 'm'], [390, 'l'], [390, 'xl'], [600, 'm'], [640, 'm'], [640, 'xl'], [800, 'm'], [800, 'xl'], [1000, 'm'], [1000, 'l']];
const SCREENS = ['#/', '#/learn', '#/practice', '#/phrases', '#/progress', '#/me', '#/journey', '#/speak', '#/read', '#/language'];

function serve() {
  const child = spawn(process.execPath, [path.join(ROOT, 'scripts', 'serve.js')], { env: { ...process.env, PORT: String(PORT) }, stdio: ['ignore', 'pipe', 'inherit'] });
  return new Promise((resolve, reject) => {
    child.stdout.on('data', () => resolve(child));
    child.on('exit', (code) => reject(new Error(`server exited (${code}) - is port ${PORT} in use? Set WORDS_PORT.`)));
    setTimeout(() => reject(new Error('server did not start')), 8000);
  });
}

const server = await serve();
const browser = await chromium.launch({ executablePath: process.env.SMOKE_CHROMIUM }).catch(error => {
  server.kill();
  throw error;
});
const found = [];
try {
  for (const { lang, from, name } of LIST) {
    for (const [w, size] of WIDTHS) {
      const phone = w < 700;
      const ctx = await browser.newContext({ serviceWorkers: 'block', viewport: { width: w, height: 900 }, isMobile: phone, hasTouch: phone });
      await ctx.addInitScript(([l, t, from]) => {
        if (!localStorage.getItem('lisan:v1')) localStorage.setItem('lisan:v1', JSON.stringify({ settings: { onboarded: true, lang: l, from, newsSeen: 'zzz', autoplay: false, motion: 'off', textSize: t } }));
      }, [lang, size, from]);
      const page = await ctx.newPage();
      for (const hash of SCREENS) {
        await page.goto(BASE + hash);
        await page.waitForFunction(() => !document.getElementById('boot'));
        await page.waitForTimeout(300);
        const cut = await page.evaluate(() => {
          const out = [];
          const walker = document.createTreeWalker(document.querySelector('main') || document.body, NodeFilter.SHOW_TEXT);
          for (let n = walker.nextNode(); n; n = walker.nextNode()) {
            const el = n.parentElement;
            if (!el || !el.offsetParent || el.closest('[aria-hidden="true"], .tabbar')) continue;
            const s = n.textContent;
            if (/[぀-ヿ一-鿿]/.test(s)) continue;
            for (const m of s.matchAll(/[\p{L}\p{N}’'\u2060]{4,}/gu)) {
              const r = document.createRange();
              r.setStart(n, m.index);
              r.setEnd(n, m.index + m[0].length);
              const lines = new Set([...r.getClientRects()].filter((x) => x.width > 0).map((x) => Math.round(x.top)));
              if (lines.size > 1) out.push(`"${m[0]}" in .${[...el.classList].join('.') || el.tagName.toLowerCase()}`);
            }
          }
          const root = document.documentElement;
          if (root.scrollWidth > root.clientWidth + 1) out.push(`the screen scrolls sideways by ${root.scrollWidth - root.clientWidth}px`);
          return [...new Set(out)];
        });
        for (const c of cut) found.push(`${name} ${w}px ${size} ${hash}: ${c}`);
      }
      await ctx.close();
    }
    console.log(`${name}: ${found.filter((f) => f.startsWith(name)).length ? 'problems found' : 'ok'}`);
  }
} finally {
  await browser.close();
  server.kill();
}
if (found.length) {
  console.log(found.join('\n'));
  console.log(`\n${found.length} word(s) cut in two or screen(s) that scroll sideways.`);
  process.exit(1);
}
console.log('No word is cut in two and no screen scrolls sideways.');
