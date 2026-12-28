// Contact sheets of the store pictures: each set as it is in the upper row, the new one in the lower, and under each pair
// how much of the picture changed. For looking at a whole set before it replaces the old one.
//
//   node scripts/store-sheet.cjs <before> <after> <out>     two folders like store/, and the folder for the sheets
//
// Requires Playwright with Chromium, like scripts/store-screenshots.cjs.
const fs = require('fs');
const path = require('path');

const WIDTH = 300; // of one picture on the sheet

const data = (file) => (fs.existsSync(file) ? `data:image/png;base64,${fs.readFileSync(file).toString('base64')}` : '');
const pngs = (dir) => (fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.png')) : []);

/** In the page: the share of a pair's pixels that differ by more than a shade, at the size of the sheet. */
function compare() {
  for (const pair of document.querySelectorAll('.pair')) {
    const [a, b] = ['before', 'after'].map((side) => pair.querySelector(`img.${side}`));
    const note = pair.querySelector('.note');
    if (!a || !b) { note.textContent = a ? 'gone' : 'new'; continue; }
    const read = (img) => {
      const canvas = Object.assign(document.createElement('canvas'), { width: b.clientWidth, height: b.clientHeight });
      const context = canvas.getContext('2d');
      context.drawImage(img, 0, 0, canvas.width, canvas.height);
      return context.getImageData(0, 0, canvas.width, canvas.height).data;
    };
    const [x, y] = [read(a), read(b)];
    let changed = 0;
    for (let i = 0; i < x.length; i += 4) {
      if (Math.max(Math.abs(x[i] - y[i]), Math.abs(x[i + 1] - y[i + 1]), Math.abs(x[i + 2] - y[i + 2])) > 32) changed += 1;
    }
    note.textContent = `${((changed / (x.length / 4)) * 100).toFixed(1)} % changed`;
  }
}

async function sheet(browser, name, before, after, out) {
  const files = [...new Set([...pngs(before), ...pngs(after)])].sort();
  if (!files.length) return;
  const image = (side, file) => { const src = data(file); return src ? `<img class="${side}" src="${src}">` : '<i></i>'; };
  const page = await browser.newPage({ viewport: { width: files.length * (WIDTH + 16) + 16, height: 800 } });
  await page.setContent(`<!doctype html><style>body{margin:0;padding:8px;display:flex;background:#fff;font:15px sans-serif}
      .pair{width:${WIDTH}px;margin:8px}img{width:100%;display:block;margin:6px 0}i{display:block;height:40px}</style>
    ${files.map((f) => `<div class="pair"><b>${f.replace('.png', '')}</b>${image('before', path.join(before, f))}${image('after', path.join(after, f))}<span class="note"></span></div>`).join('')}`);
  await page.evaluate(compare);
  await page.screenshot({ path: path.join(out, `${name}.png`), fullPage: true });
  const notes = await page.$$eval('.pair', (pairs) => pairs.map((p) => `  ${p.querySelector('b').textContent}: ${p.querySelector('.note').textContent}`));
  console.log([name, ...notes].join('\n'));
  await page.close();
}

(async () => {
  const [before, after, out] = process.argv.slice(2);
  if (!out) throw new Error('usage: node scripts/store-sheet.cjs <before> <after> <out>');
  fs.mkdirSync(out, { recursive: true });
  const { chromium } = require('playwright');
  const browser = await chromium.launch();
  for (const set of fs.readdirSync(path.join(after, 'screenshots')).sort()) {
    await sheet(browser, set, path.join(before, 'screenshots', set), path.join(after, 'screenshots', set), out);
  }
  await sheet(browser, 'graphics', path.join(before, 'graphics'), path.join(after, 'graphics'), out);
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
